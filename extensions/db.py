
import atexit
import threading

import psycopg2
from psycopg2.pool import ThreadedConnectionPool

from config import Config

try:
    from flask import g, has_app_context
except ImportError:  # Memungkinkan modul dipakai oleh script di luar Flask
    g = None
    has_app_context = lambda: False


# =====================================================
# POSTGRESQL CONNECTION POOL
# =====================================================

_pool = None
_pool_lock = threading.Lock()

MIN_CONNECTIONS = 1
MAX_CONNECTIONS = 50


def get_pool():
    global _pool

    if _pool is None:
        with _pool_lock:
            if _pool is None:
                _pool = ThreadedConnectionPool(
                    MIN_CONNECTIONS,
                    MAX_CONNECTIONS,
                    host=Config.DB_HOST,
                    port=Config.DB_PORT,
                    database=Config.DB_NAME,
                    user=Config.DB_USER,
                    password=Config.DB_PASS,
                    connect_timeout=10,
                    keepalives=1,
                    keepalives_idle=30,
                    keepalives_interval=10,
                    keepalives_count=3,
                )

    return _pool


# =====================================================
# WRAPPER AGAR conn.close() MENGEMBALIKAN KE POOL
# =====================================================

class PooledConnection:

    def __init__(self, connection, pool):
        self._connection = connection
        self._pool = pool
        self._returned = False
        self._request_registry = None

    def __getattr__(self, name):
        return getattr(self._connection, name)

    def close(self):
        if self._returned:
            return

        self._returned = True

        # Lepaskan dari registry request jika koneksi ditutup manual.
        if self._request_registry is not None:
            try:
                self._request_registry.discard(self)
            except Exception:
                pass
            self._request_registry = None

        close_connection = False

        try:
            if self._connection.closed:
                close_connection = True
            else:
                # Pastikan transaksi sebelumnya tidak tertinggal
                self._connection.rollback()

        except Exception:
            close_connection = True

        try:
            self._pool.putconn(
                self._connection,
                close=close_connection
            )
        except Exception:
            try:
                self._connection.close()
            except Exception:
                pass

    def __enter__(self):
        self._connection.__enter__()
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        try:
            return self._connection.__exit__(
                exc_type,
                exc_value,
                traceback
            )
        finally:
            self.close()


# =====================================================
# GET DATABASE CONNECTION
# =====================================================

def _is_connection_alive(conn):
    """Verify pooled connection is still open and clean up ping transaction."""
    if conn is None or conn.closed:
        return False
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT 1")
        if not conn.autocommit:
            conn.rollback()
        return True
    except (psycopg2.OperationalError, psycopg2.InterfaceError):
        return False


def get_db():
    pool = get_pool()
    conn = None
    last_error = None

    for _ in range(MAX_CONNECTIONS + 1):
        candidate = pool.getconn()
        if _is_connection_alive(candidate):
            conn = candidate
            break
        last_error = psycopg2.OperationalError("Stale PostgreSQL connection discarded")
        try:
            pool.putconn(candidate, close=True)
        except Exception:
            pass

    if conn is None:
        raise last_error or psycopg2.OperationalError("Unable to obtain healthy PostgreSQL connection")

    pooled_conn = PooledConnection(conn, pool)

    # Pengaman untuk endpoint Flask: koneksi yang lupa di-close akan
    # dikembalikan ke pool saat application context/request selesai.
    if has_app_context():
        registry = getattr(g, "_pooled_db_connections", None)
        if registry is None:
            registry = set()
            g._pooled_db_connections = registry
        registry.add(pooled_conn)
        pooled_conn._request_registry = registry

    return pooled_conn


def close_request_db_connections(exception=None):
    """Kembalikan semua koneksi request yang belum ditutup oleh kode route."""
    if not has_app_context():
        return

    registry = getattr(g, "_pooled_db_connections", None)
    if not registry:
        return

    # Salin dahulu karena close() menghapus dirinya dari registry.
    for conn in list(registry):
        try:
            conn.close()
        except Exception:
            pass

    registry.clear()


def register_db_teardown(app):
    """Pasang cleanup otomatis satu kali pada Flask application."""
    if not app.extensions.get("pooled_db_teardown_registered"):
        app.teardown_appcontext(close_request_db_connections)
        app.extensions["pooled_db_teardown_registered"] = True


# =====================================================
# SHUTDOWN
# =====================================================

def close_pool():
    global _pool

    if _pool is not None:
        with _pool_lock:
            if _pool is not None:
                _pool.closeall()
                _pool = None


atexit.register(close_pool)
