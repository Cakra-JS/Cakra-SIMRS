
import secrets

from cryptography.fernet import Fernet

from flask import Blueprint, jsonify, request, session, current_app

from extensions.db import get_db
from extensions.api_security import require_api_signature


secure_api = Blueprint(
    "secure_api",
    __name__,
    url_prefix="/api/integrasi"
)


# ============================================================
# HELPER ENKRIPSI API SECRET
# ============================================================

def encrypt_api_secret(api_secret):

    encryption_key = current_app.config.get("API_ENCRYPTION_KEY")

    if not encryption_key:
        raise RuntimeError("API_ENCRYPTION_KEY belum dikonfigurasi")

    fernet = Fernet(encryption_key.encode("utf-8"))

    return fernet.encrypt(
        api_secret.encode("utf-8")
    ).decode("utf-8")


# ============================================================
# VALIDASI ADMIN
# ============================================================

def check_admin():

    if not session.get("users_id") or not session.get("role_id"):
        return jsonify({
            "success": False,
            "message": "Session login tidak ditemukan"
        }), 401

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT LOWER(TRIM(role_nama))
            FROM role_mst
            WHERE role_id = %s
        """, (session["role_id"],))

        row = cur.fetchone()

        if not row or row[0] != "admin":
            return jsonify({
                "success": False,
                "message": "Akses hanya untuk Administrator"
            }), 403

        return None

    except Exception:
        current_app.logger.exception(
            "Validasi admin API Client gagal"
        )

        return jsonify({
            "success": False,
            "message": "Gagal memvalidasi hak akses"
        }), 500

    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()


# ============================================================
# AKSES SERVER EKSTERNAL
# ============================================================

@secure_api.route("/akses", methods=["GET"])
@require_api_signature
def akses_integrasi():

    return jsonify({
        "success": True,
        "message": "Autentikasi server eksternal berhasil",
        "application": "DSmartHealth"
    }), 200


# ============================================================
# LIST API CLIENT
# GET /api/integrasi/clients
# ============================================================

@secure_api.route("/clients", methods=["GET"])
def list_api_clients():

    auth = check_admin()
    if auth:
        return auth

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                api_client_id,
                client_name,
                api_key,
                is_active,
                created_at,
                updated_at
            FROM api_client_mst
            ORDER BY api_client_id DESC
        """)

        rows = cur.fetchall()

        data = [{
            "api_client_id": row[0],
            "client_name": row[1],
            "api_key": row[2],
            "is_active": row[3],
            "created_at": row[4].isoformat() if row[4] else None,
            "updated_at": row[5].isoformat() if row[5] else None
        } for row in rows]

        return jsonify({
            "success": True,
            "data": data
        }), 200

    except Exception:
        current_app.logger.exception(
            "Gagal mengambil API Client"
        )

        return jsonify({
            "success": False,
            "message": "Gagal mengambil daftar API Client"
        }), 500

    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()


# ============================================================
# TAMBAH API CLIENT
# POST /api/integrasi/clients
# ============================================================

@secure_api.route("/clients", methods=["POST"])
def add_api_client():

    auth = check_admin()
    if auth:
        return auth

    data = request.get_json(silent=True) or {}

    client_name = (data.get("client_name") or "").strip()

    if not client_name:
        return jsonify({
            "success": False,
            "message": "Nama server eksternal wajib diisi"
        }), 400

    if len(client_name) > 150:
        return jsonify({
            "success": False,
            "message": "Nama server maksimal 150 karakter"
        }), 400

    # Generate credential baru
    api_key = "dsh_" + secrets.token_hex(24)
    api_secret = secrets.token_urlsafe(48)

    try:
        encrypted_secret = encrypt_api_secret(api_secret)
    except Exception:
        current_app.logger.exception(
            "Gagal mengenkripsi API Secret"
        )

        return jsonify({
            "success": False,
            "message": "Gagal mengamankan API Secret"
        }), 500

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            INSERT INTO api_client_mst (
                client_name,
                api_key,
                api_secret_hash,
                is_active
            )
            VALUES (%s, %s, %s, TRUE)
            RETURNING api_client_id
        """, (
            client_name,
            api_key,
            encrypted_secret
        ))

        api_client_id = cur.fetchone()[0]

        conn.commit()

        return jsonify({
            "success": True,
            "message": "API Client berhasil ditambahkan",
            "data": {
                "api_client_id": api_client_id,
                "client_name": client_name,
                "api_key": api_key,
                "api_secret": api_secret
            }
        }), 201

    except Exception:
        if conn:
            conn.rollback()

        current_app.logger.exception(
            "Gagal menambahkan API Client"
        )

        return jsonify({
            "success": False,
            "message": "Gagal menambahkan API Client"
        }), 500

    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()


# ============================================================
# AKTIF / NONAKTIF API CLIENT
# POST /api/integrasi/clients/<id>/status
# ============================================================

@secure_api.route(
    "/clients/<int:api_client_id>/status",
    methods=["POST"]
)
def update_api_client_status(api_client_id):

    auth = check_admin()
    if auth:
        return auth

    data = request.get_json(silent=True) or {}
    is_active = data.get("is_active")

    if not isinstance(is_active, bool):
        return jsonify({
            "success": False,
            "message": "Status is_active harus boolean"
        }), 400

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            UPDATE api_client_mst
            SET
                is_active = %s,
                updated_at = CURRENT_TIMESTAMP
            WHERE api_client_id = %s
            RETURNING api_client_id
        """, (is_active, api_client_id))

        if not cur.fetchone():
            conn.rollback()

            return jsonify({
                "success": False,
                "message": "API Client tidak ditemukan"
            }), 404

        conn.commit()

        return jsonify({
            "success": True,
            "message": (
                "API Client berhasil diaktifkan"
                if is_active
                else "API Client berhasil dinonaktifkan"
            )
        }), 200

    except Exception:
        if conn:
            conn.rollback()

        current_app.logger.exception(
            "Gagal mengubah status API Client"
        )

        return jsonify({
            "success": False,
            "message": "Gagal mengubah status API Client"
        }), 500

    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()


# ============================================================
# REGENERATE API KEY DAN SECRET
# POST /api/integrasi/clients/<id>/regenerate
# ============================================================

@secure_api.route(
    "/clients/<int:api_client_id>/regenerate",
    methods=["POST"]
)
def regenerate_api_client(api_client_id):

    auth = check_admin()
    if auth:
        return auth

    api_key = "dsh_" + secrets.token_hex(24)
    api_secret = secrets.token_urlsafe(48)

    try:
        encrypted_secret = encrypt_api_secret(api_secret)
    except Exception:
        current_app.logger.exception(
            "Gagal mengenkripsi API Secret saat regenerate"
        )

        return jsonify({
            "success": False,
            "message": "Gagal mengamankan API Secret"
        }), 500

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            UPDATE api_client_mst
            SET
                api_key = %s,
                api_secret_hash = %s,
                updated_at = CURRENT_TIMESTAMP
            WHERE api_client_id = %s
            RETURNING api_client_id, client_name
        """, (
            api_key,
            encrypted_secret,
            api_client_id
        ))

        row = cur.fetchone()

        if not row:
            conn.rollback()

            return jsonify({
                "success": False,
                "message": "API Client tidak ditemukan"
            }), 404

        conn.commit()

        return jsonify({
            "success": True,
            "message": "API Key dan Secret berhasil diperbarui",
            "data": {
                "api_client_id": row[0],
                "client_name": row[1],
                "api_key": api_key,
                "api_secret": api_secret
            }
        }), 200

    except Exception:
        if conn:
            conn.rollback()

        current_app.logger.exception(
            "Regenerasi API Client gagal"
        )

        return jsonify({
            "success": False,
            "message": "Gagal memperbarui API Client"
        }), 500

    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()
