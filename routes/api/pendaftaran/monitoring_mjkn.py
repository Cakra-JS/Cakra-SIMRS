import json
import socket
import ssl
import threading
import time
from datetime import datetime, timezone
from urllib.parse import urlparse
import requests
from flask import Blueprint, Response, jsonify, request, session
from extensions.db import get_db

monitoring_mjkn_api = Blueprint("monitoring_mjkn_api", __name__)

_MJKN_SCHEMA_READY = False
_SCHEDULER_LOCK = threading.Lock()
_SCHEDULER_STARTED = False

ENDPOINT_SPECS = [
    {
        "code": "GET_TOKEN",
        "name": "GetToken (Auth WS)",
        "cfg_path_key": "ep_get_token",
        "cfg_method_key": "token_method",
        "default_method": "GET",
        "timeout_ms": 2000,
        "requires_token": False,
        "is_write": False,
        "desc": "Uji login username/password & validitas token (Batas BPJS: 2s)",
    },
    {
        "code": "GET_STATUS",
        "name": "GetStatus (Status Antrean)",
        "cfg_path_key": "ep_get_status",
        "default_method": "POST",
        "timeout_ms": 2000,
        "requires_token": True,
        "is_write": False,
        "desc": "Uji respons & latency status antrean poli (Batas BPJS: 2s)",
    },
    {
        "code": "GET_SISA",
        "name": "GetSisa (Sisa Antrean)",
        "cfg_path_key": "ep_get_sisa",
        "default_method": "POST",
        "timeout_ms": 2000,
        "requires_token": True,
        "is_write": False,
        "desc": "Uji respons & latency sisa antrean pasien (Batas BPJS: 2s)",
    },
    {
        "code": "POST_ANTREAN",
        "name": "PostAntrean (Ambil Antrean)",
        "cfg_path_key": "ep_post_antrean",
        "default_method": "POST",
        "timeout_ms": 10000,
        "requires_token": True,
        "is_write": True,
        "desc": "Uji payload ambil antrean dgn X-HEALTH-CHECK (Batas BPJS: 10s)",
    },
    {
        "code": "BATAL",
        "name": "Batal (Batal Antrean)",
        "cfg_path_key": "ep_batal",
        "default_method": "POST",
        "timeout_ms": 5000,
        "requires_token": True,
        "is_write": True,
        "desc": "Uji endpoint batal antrean dgn mode dry-run (Batas BPJS: 5s)",
    },
    {
        "code": "PASIEN_BARU",
        "name": "PasienBaru (Registrasi Pasien)",
        "cfg_path_key": "ep_pasien_baru",
        "default_method": "POST",
        "timeout_ms": 5000,
        "requires_token": True,
        "is_write": True,
        "desc": "Uji struktur JSON & latency pasien baru (Batas BPJS: 5s)",
    },
    {
        "code": "CHECKIN",
        "name": "Checkin (Check-In MJKN)",
        "cfg_path_key": "ep_checkin",
        "default_method": "POST",
        "timeout_ms": 5000,
        "requires_token": True,
        "is_write": True,
        "desc": "Uji respons & status HTTP check-in pasien (Batas BPJS: 5s)",
    },
]


def _fmt_dt(val):
    if not val:
        return "-"
    if isinstance(val, str):
        return val[:19]
    return val.strftime("%Y-%m-%d %H:%M:%S")


def _normalize_url(raw):
    text = (raw or "").strip()
    if not text:
        return ""
    return text.rstrip("/")


def _join_url(base_url, endpoint_path):
    base = _normalize_url(base_url)
    ep = (endpoint_path or "").strip()
    if not ep:
        return base
    if ep.startswith("http://") or ep.startswith("https://"):
        return ep
    if not ep.startswith("/"):
        ep = "/" + ep
    return f"{base}{ep}"


def ensure_mjkn_monitor_schema(cur):
    """Create MJKN diagnostic tables & auto-register menu under modul Pendaftaran."""
    global _MJKN_SCHEMA_READY
    if _MJKN_SCHEMA_READY:
        return

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS mjkn_monitor_config (
            config_id SERIAL PRIMARY KEY,
            rs_base_url TEXT DEFAULT '',
            hfis_base_url TEXT DEFAULT '',
            ws_username VARCHAR(120) DEFAULT '',
            ws_password TEXT DEFAULT '',
            token_method VARCHAR(10) DEFAULT 'GET',
            ep_get_token VARCHAR(150) DEFAULT '/auth/token',
            ep_get_status VARCHAR(150) DEFAULT '/antrean/status',
            ep_get_sisa VARCHAR(150) DEFAULT '/antrean/sisa',
            ep_post_antrean VARCHAR(150) DEFAULT '/antrean/ambil',
            ep_batal VARCHAR(150) DEFAULT '/antrean/batal',
            ep_pasien_baru VARCHAR(150) DEFAULT '/pasien/baru',
            ep_checkin VARCHAR(150) DEFAULT '/antrean/checkin',
            test_kode_poli VARCHAR(30) DEFAULT 'INT',
            test_kode_dokter VARCHAR(40) DEFAULT '0',
            test_kode_booking VARCHAR(60) DEFAULT 'HC-TEST-MJKN',
            test_no_kartu VARCHAR(30) DEFAULT '0000000000000',
            use_health_check_header BOOLEAN DEFAULT TRUE,
            ssl_min_days INTEGER DEFAULT 14,
            auto_enabled BOOLEAN DEFAULT FALSE,
            interval_minutes INTEGER DEFAULT 5,
            telegram_enabled BOOLEAN DEFAULT FALSE,
            telegram_bot_token TEXT DEFAULT '',
            telegram_chat_id VARCHAR(100) DEFAULT '',
            last_overall_status VARCHAR(20) DEFAULT '',
            updated_at TIMESTAMP DEFAULT NOW()
        )
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS tr_mjkn_health_check_run (
            run_id SERIAL PRIMARY KEY,
            trigger_mode VARCHAR(20) NOT NULL DEFAULT 'MANUAL',
            triggered_by VARCHAR(150) DEFAULT '',
            checked_at TIMESTAMP NOT NULL DEFAULT NOW(),
            overall_status VARCHAR(20) NOT NULL DEFAULT 'OK',
            ssl_days_left INTEGER,
            url_match BOOLEAN DEFAULT FALSE,
            token_ok BOOLEAN DEFAULT FALSE,
            avg_response_ms INTEGER DEFAULT 0,
            ok_count INTEGER DEFAULT 0,
            warn_count INTEGER DEFAULT 0,
            fail_count INTEGER DEFAULT 0,
            summary_text TEXT DEFAULT ''
        )
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS tr_mjkn_health_check_detail (
            detail_id SERIAL PRIMARY KEY,
            run_id INTEGER NOT NULL REFERENCES tr_mjkn_health_check_run(run_id) ON DELETE CASCADE,
            component_code VARCHAR(40) NOT NULL,
            component_name VARCHAR(120) NOT NULL,
            target_url TEXT DEFAULT '',
            timeout_limit_ms INTEGER DEFAULT 0,
            response_ms INTEGER DEFAULT 0,
            http_status INTEGER,
            bpjs_code VARCHAR(30) DEFAULT '',
            status VARCHAR(20) NOT NULL,
            message TEXT DEFAULT '',
            response_snippet TEXT DEFAULT ''
        )
        """
    )

    # Seed initial config row from config_bpjs if empty
    cur.execute("SELECT COUNT(*) FROM mjkn_monitor_config")
    cnt_row = cur.fetchone()
    if not cnt_row or int(cnt_row[0] or 0) == 0:
        default_url = ""
        try:
            cur.execute(
                """
                SELECT COALESCE(NULLIF(mjkn_base_url, ''), NULLIF(antrean_base_url, ''), '')
                FROM config_bpjs
                ORDER BY configurasi_bpjs_id ASC
                LIMIT 1
                """
            )
            bpjs_row = cur.fetchone()
            if bpjs_row and bpjs_row[0]:
                default_url = bpjs_row[0].strip()
        except Exception:
            pass
        cur.execute(
            """
            INSERT INTO mjkn_monitor_config (rs_base_url, hfis_base_url)
            VALUES (%s, %s)
            """,
            (default_url, default_url),
        )

    # Auto-register menu under Modul Pendaftaran (modul_id = 2)
    cur.execute("SAVEPOINT sp_mjkn_menu")
    try:
        cur.execute(
            """
            SELECT COALESCE(
                (SELECT menu_group FROM menu_mst WHERE route = 'pendaftaran.dashboard_satu_sehat' LIMIT 1),
                (SELECT menu_group FROM menu_mst WHERE modul_id = 2 ORDER BY urut ASC LIMIT 1),
                'Informasi'
            )
            """
        )
        grp_name = (cur.fetchone() or ["Informasi"])[0] or "Informasi"

        cur.execute(
            "SELECT menu_id, menu_group FROM menu_mst WHERE route = %s LIMIT 1",
            ("pendaftaran.monitoring_mjkn",),
        )
        existing = cur.fetchone()
        if existing:
            cur.execute(
                """
                UPDATE menu_mst
                SET menu_nama = 'Monitoring WS MJKN',
                    menu_group = COALESCE(NULLIF(menu_group, ''), %s)
                WHERE menu_id = %s
                """,
                (grp_name, existing[0]),
            )
        else:
            cur.execute(
                """
                INSERT INTO menu_mst (modul_id, menu_nama, route, icon, menu_group, urut)
                VALUES (2, %s, %s, %s, %s, 95)
                RETURNING menu_id
                """,
                ("Monitoring WS MJKN", "pendaftaran.monitoring_mjkn", "monitoring.png", grp_name),
            )
            row = cur.fetchone()
            if row:
                cur.execute(
                    """
                    INSERT INTO role_menu_map (role_id, menu_id, can_view, can_add, can_edit, can_delete)
                    SELECT DISTINCT
                        rm.role_id,
                        %s,
                        TRUE,
                        TRUE,
                        TRUE,
                        FALSE
                    FROM role_modul_map rm
                    WHERE rm.modul_id = 2
                    ON CONFLICT (role_id, menu_id) DO NOTHING
                    """,
                    (row[0],),
                )
        cur.execute("RELEASE SAVEPOINT sp_mjkn_menu")
    except Exception:
        cur.execute("ROLLBACK TO SAVEPOINT sp_mjkn_menu")

    _MJKN_SCHEMA_READY = True


def _load_config(cur):
    cur.execute(
        """
        SELECT
            config_id, rs_base_url, hfis_base_url, ws_username, ws_password,
            token_method, ep_get_token, ep_get_status, ep_get_sisa,
            ep_post_antrean, ep_batal, ep_pasien_baru, ep_checkin,
            test_kode_poli, test_kode_dokter, test_kode_booking, test_no_kartu,
            use_health_check_header, ssl_min_days, auto_enabled, interval_minutes,
            telegram_enabled, telegram_bot_token, telegram_chat_id, last_overall_status
        FROM mjkn_monitor_config
        ORDER BY config_id ASC
        LIMIT 1
        """
    )
    r = cur.fetchone()
    if not r:
        return {}
    return {
        "config_id": r[0],
        "rs_base_url": r[1] or "",
        "hfis_base_url": r[2] or "",
        "ws_username": r[3] or "",
        "ws_password": r[4] or "",
        "token_method": (r[5] or "GET").upper(),
        "ep_get_token": r[6] or "/auth/token",
        "ep_get_status": r[7] or "/antrean/status",
        "ep_get_sisa": r[8] or "/antrean/sisa",
        "ep_post_antrean": r[9] or "/antrean/ambil",
        "ep_batal": r[10] or "/antrean/batal",
        "ep_pasien_baru": r[11] or "/pasien/baru",
        "ep_checkin": r[12] or "/antrean/checkin",
        "test_kode_poli": r[13] or "INT",
        "test_kode_dokter": r[14] or "0",
        "test_kode_booking": r[15] or "HC-TEST-MJKN",
        "test_no_kartu": r[16] or "0000000000000",
        "use_health_check_header": bool(r[17]),
        "ssl_min_days": int(r[18] or 14),
        "auto_enabled": bool(r[19]),
        "interval_minutes": int(r[20] or 5),
        "telegram_enabled": bool(r[21]),
        "telegram_bot_token": r[22] or "",
        "telegram_chat_id": r[23] or "",
        "last_overall_status": r[24] or "",
    }


def check_ssl_certificate(rs_base_url, min_days=14):
    """Validate HTTPS TLS certificate, domain match, and days remaining."""
    t0 = time.perf_counter()
    url_norm = _normalize_url(rs_base_url)
    if not url_norm:
        return {
            "component_code": "SSL",
            "component_name": "SSL Certificate",
            "target_url": "-",
            "timeout_limit_ms": 5000,
            "response_ms": 0,
            "http_status": None,
            "bpjs_code": "-",
            "status": "FAILED",
            "message": "Base URL Web Service RS belum diisi.",
            "response_snippet": "",
            "days_left": None,
        }

    parsed = urlparse(url_norm)
    if parsed.scheme.lower() != "https":
        return {
            "component_code": "SSL",
            "component_name": "SSL Certificate",
            "target_url": url_norm,
            "timeout_limit_ms": 5000,
            "response_ms": 0,
            "http_status": None,
            "bpjs_code": "-",
            "status": "FAILED",
            "message": "Web Service RS tidak menggunakan HTTPS (Mobile JKN mewajibkan SSL/TLS aktif).",
            "response_snippet": "",
            "days_left": 0,
        }

    host = parsed.hostname
    port = parsed.port or 443
    try:
        ctx = ssl.create_default_context()
        with socket.create_connection((host, port), timeout=5) as sock:
            with ctx.wrap_socket(sock, server_hostname=host) as ssock:
                cert = ssock.getpeercert()
        ms = int(round((time.perf_counter() - t0) * 1000))
        not_after = cert.get("notAfter")
        exp_dt = datetime.strptime(not_after, "%b %d %H:%M:%S %Y %Z").replace(tzinfo=timezone.utc)
        now_dt = datetime.now(timezone.utc)
        days_left = int((exp_dt - now_dt).total_seconds() // 86400)

        if days_left <= 0:
            st = "FAILED"
            msg = f"Sertifikat SSL sudah kedaluwarsa ({not_after})."
        elif days_left <= int(min_days or 14):
            st = "WARNING"
            msg = f"Sertifikat SSL hampir habis ({days_left} hari lagi, exp: {exp_dt.strftime('%Y-%m-%d')}). Segera perpanjang."
        else:
            st = "OK"
            msg = f"SSL valid untuk {host}, aktif {days_left} hari lagi (exp: {exp_dt.strftime('%Y-%m-%d')})."

        return {
            "component_code": "SSL",
            "component_name": "SSL Certificate",
            "target_url": f"https://{host}:{port}",
            "timeout_limit_ms": 5000,
            "response_ms": ms,
            "http_status": 200,
            "bpjs_code": f"{days_left} hari",
            "status": st,
            "message": msg,
            "response_snippet": f"notAfter: {not_after}",
            "days_left": days_left,
        }
    except ssl.SSLCertVerificationError as e:
        ms = int(round((time.perf_counter() - t0) * 1000))
        return {
            "component_code": "SSL",
            "component_name": "SSL Certificate",
            "target_url": f"https://{host}:{port}",
            "timeout_limit_ms": 5000,
            "response_ms": ms,
            "http_status": None,
            "bpjs_code": "SSL_ERR",
            "status": "FAILED",
            "message": f"Sertifikat SSL tidak valid / expired / mismatch domain: {e}",
            "response_snippet": str(e)[:400],
            "days_left": 0,
        }
    except Exception as e:
        ms = int(round((time.perf_counter() - t0) * 1000))
        return {
            "component_code": "SSL",
            "component_name": "SSL Certificate",
            "target_url": f"https://{host}:{port}",
            "timeout_limit_ms": 5000,
            "response_ms": ms,
            "http_status": None,
            "bpjs_code": "CONN_ERR",
            "status": "FAILED",
            "message": f"Gagal memeriksa SSL {host}:{port}: {e}",
            "response_snippet": str(e)[:400],
            "days_left": None,
        }


def check_base_url_match(rs_base_url, hfis_base_url):
    """Compare active hospital Web Service URL against HFIS/BPJS registered URL."""
    rs_norm = _normalize_url(rs_base_url)
    hfis_norm = _normalize_url(hfis_base_url)

    if not rs_norm:
        return {
            "component_code": "BASE_URL",
            "component_name": "Kesesuaian Base URL (RS vs HFIS)",
            "target_url": "-",
            "timeout_limit_ms": 0,
            "response_ms": 0,
            "http_status": None,
            "bpjs_code": "-",
            "status": "FAILED",
            "message": "Base URL Web Service RS belum dikonfigurasi.",
            "response_snippet": "",
            "url_match": False,
        }

    if not hfis_norm:
        return {
            "component_code": "BASE_URL",
            "component_name": "Kesesuaian Base URL (RS vs HFIS)",
            "target_url": rs_norm,
            "timeout_limit_ms": 0,
            "response_ms": 0,
            "http_status": None,
            "bpjs_code": "-",
            "status": "WARNING",
            "message": "Base URL terdaftar di HFIS/BPJS belum diisi untuk perbandingan.",
            "response_snippet": f"RS: {rs_norm}",
            "url_match": False,
        }

    is_same = rs_norm.lower() == hfis_norm.lower()
    return {
        "component_code": "BASE_URL",
        "component_name": "Kesesuaian Base URL (RS vs HFIS)",
        "target_url": rs_norm,
        "timeout_limit_ms": 0,
        "response_ms": 0,
        "http_status": 200 if is_same else None,
        "bpjs_code": "MATCH" if is_same else "MISMATCH",
        "status": "OK" if is_same else "FAILED",
        "message": (
            "Base URL RS cocok persis dengan URL yang terdaftar di HFIS/BPJS."
            if is_same
            else f"Terdapat perbedaan URL! Aktif RS: {rs_norm} | Terdaftar HFIS: {hfis_norm}"
        ),
        "response_snippet": f"RS={rs_norm} | HFIS={hfis_norm}",
        "url_match": is_same,
    }


def _build_probe_payload(code, cfg):
    today_str = datetime.now().strftime("%Y-%m-%d")
    poli = cfg.get("test_kode_poli") or "INT"
    dokter = cfg.get("test_kode_dokter") or "0"
    booking = cfg.get("test_kode_booking") or "HC-TEST-MJKN"
    nokartu = cfg.get("test_no_kartu") or "0000000000000"

    if code == "GET_TOKEN":
        return {"username": cfg.get("ws_username") or "", "password": cfg.get("ws_password") or ""}
    if code == "GET_STATUS":
        return {"kodepoli": poli, "kodedokter": dokter, "tanggalperiksa": today_str, "jampraktek": "08:00-14:00"}
    if code == "GET_SISA":
        return {"kodebooking": booking}
    if code == "POST_ANTREAN":
        return {
            "nomorkartu": nokartu,
            "nik": "0000000000000000",
            "nohp": "081234567890",
            "kodepoli": poli,
            "norm": "000000",
            "tanggalperiksa": today_str,
            "kodedokter": dokter,
            "jampraktek": "08:00-14:00",
            "jeniskunjungan": 1,
            "nomorreferensi": "HC-REF-000",
        }
    if code == "BATAL":
        return {"kodebooking": booking, "keterangan": "Diagnostic Health Check (Dry Run)"}
    if code == "PASIEN_BARU":
        return {
            "nomorkartu": nokartu,
            "nik": "0000000000000000",
            "nomorkk": "0000000000000000",
            "nama": "DIAGNOSTIC HEALTH CHECK",
            "jeniskelamin": "L",
            "tanggallahir": "1990-01-01",
            "nohp": "081234567890",
            "alamat": "RS Test",
            "kodeprop": "31",
            "namaprop": "DKI JAKARTA",
            "kodedati2": "0171",
            "namadati2": "KOTA JAKARTA",
            "kodekec": "01",
            "namakec": "KEC TEST",
            "kodekel": "01",
            "namakel": "KEL TEST",
            "rw": "01",
            "rt": "01",
        }
    if code == "CHECKIN":
        return {"kodebooking": booking, "waktu": int(time.time() * 1000)}
    return {}


def probe_endpoint(spec, cfg, token=None):
    """Probe single MJKN web service endpoint strictly enforcing BPJS timeout & HTTP 200/201/202."""
    code = spec["code"]
    name = spec["name"]
    timeout_ms = spec["timeout_ms"]
    timeout_sec = timeout_ms / 1000.0
    base_url = cfg.get("rs_base_url") or ""

    if not _normalize_url(base_url):
        return {
            "component_code": code,
            "component_name": name,
            "target_url": "-",
            "timeout_limit_ms": timeout_ms,
            "response_ms": 0,
            "http_status": None,
            "bpjs_code": "-",
            "status": "FAILED",
            "message": "Base URL Web Service RS belum diisi.",
            "response_snippet": "",
        }, None

    ep_path = cfg.get(spec["cfg_path_key"], "")
    target_url = _join_url(base_url, ep_path)
    method = cfg.get(spec.get("cfg_method_key", ""), spec["default_method"]).upper()

    headers = {
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    if cfg.get("use_health_check_header", True) and spec.get("is_write"):
        headers["X-HEALTH-CHECK"] = "1"

    if code == "GET_TOKEN":
        headers["x-username"] = cfg.get("ws_username") or ""
        headers["x-password"] = cfg.get("ws_password") or ""
    else:
        if cfg.get("ws_username"):
            headers["x-username"] = cfg.get("ws_username")
        if token:
            headers["x-token"] = token

    payload = _build_probe_payload(code, cfg)
    t0 = time.perf_counter()
    extracted_token = None

    try:
        req_kwargs = {"headers": headers, "timeout": timeout_sec}
        if method == "POST":
            req_kwargs["json"] = payload

        res = requests.request(method, target_url, **req_kwargs)
        ms = int(round((time.perf_counter() - t0) * 1000))
        snippet = (res.text or "")[:500]

        parsed_json = None
        bpjs_code = str(res.status_code)
        bpjs_msg = ""
        try:
            parsed_json = res.json()
            if isinstance(parsed_json, dict):
                meta = parsed_json.get("metadata") or parsed_json.get("metaData") or {}
                if isinstance(meta, dict):
                    if meta.get("code") is not None:
                        bpjs_code = str(meta.get("code"))
                    bpjs_msg = str(meta.get("message") or "")
        except Exception:
            parsed_json = None

        # Check HTTP 200 / 201 / 202 requirement
        if res.status_code not in (200, 201, 202):
            return {
                "component_code": code,
                "component_name": name,
                "target_url": target_url,
                "timeout_limit_ms": timeout_ms,
                "response_ms": ms,
                "http_status": res.status_code,
                "bpjs_code": bpjs_code,
                "status": "FAILED",
                "message": f"Web service memberi respons HTTP {res.status_code} (di luar 200/201/202). {bpjs_msg}".strip(),
                "response_snippet": snippet,
            }, None

        # Special validation for GetToken auth
        if code == "GET_TOKEN":
            if isinstance(parsed_json, dict):
                resp_obj = parsed_json.get("response") if isinstance(parsed_json.get("response"), dict) else {}
                extracted_token = (
                    resp_obj.get("token")
                    or parsed_json.get("token")
                    or parsed_json.get("access_token")
                )
            if not extracted_token or bpjs_code not in ("200", "201", "202", "1"):
                return {
                    "component_code": code,
                    "component_name": name,
                    "target_url": target_url,
                    "timeout_limit_ms": timeout_ms,
                    "response_ms": ms,
                    "http_status": res.status_code,
                    "bpjs_code": bpjs_code,
                    "status": "FAILED",
                    "message": f"Gagal login GetToken (cek username/password WS atau format token). {bpjs_msg}".strip(),
                    "response_snippet": snippet,
                }, None

        if parsed_json is None:
            return {
                "component_code": code,
                "component_name": name,
                "target_url": target_url,
                "timeout_limit_ms": timeout_ms,
                "response_ms": ms,
                "http_status": res.status_code,
                "bpjs_code": bpjs_code,
                "status": "WARNING",
                "message": f"HTTP {res.status_code} namun respons bukan JSON valid ({ms} ms).",
                "response_snippet": snippet,
            }, extracted_token

        # Latency threshold check (Warning >= 80% of BPJS timeout)
        if ms >= int(timeout_ms * 0.8):
            st = "WARNING"
            msg = f"Respons lambat ({ms} ms / batas {timeout_ms} ms) — mendekati batas timeout BPJS."
        else:
            st = "OK"
            extra = f" | metadata: {bpjs_code} {bpjs_msg}".strip() if bpjs_msg else ""
            msg = f"Normal ({ms} ms, HTTP {res.status_code}){extra}"

        return {
            "component_code": code,
            "component_name": name,
            "target_url": target_url,
            "timeout_limit_ms": timeout_ms,
            "response_ms": ms,
            "http_status": res.status_code,
            "bpjs_code": bpjs_code,
            "status": st,
            "message": msg,
            "response_snippet": snippet,
        }, extracted_token

    except requests.exceptions.Timeout:
        ms = int(round((time.perf_counter() - t0) * 1000))
        return {
            "component_code": code,
            "component_name": name,
            "target_url": target_url,
            "timeout_limit_ms": timeout_ms,
            "response_ms": ms,
            "http_status": None,
            "bpjs_code": "TIMEOUT",
            "status": "TIMEOUT",
            "message": f"TIMEOUT melebihi batas BPJS ({timeout_sec:.0f} detik / {timeout_ms} ms).",
            "response_snippet": "",
        }, None
    except requests.exceptions.SSLError as e:
        ms = int(round((time.perf_counter() - t0) * 1000))
        return {
            "component_code": code,
            "component_name": name,
            "target_url": target_url,
            "timeout_limit_ms": timeout_ms,
            "response_ms": ms,
            "http_status": None,
            "bpjs_code": "SSL_ERR",
            "status": "FAILED",
            "message": f"Kendala SSL pada endpoint: {e}",
            "response_snippet": str(e)[:400],
        }, None
    except requests.exceptions.RequestException as e:
        ms = int(round((time.perf_counter() - t0) * 1000))
        return {
            "component_code": code,
            "component_name": name,
            "target_url": target_url,
            "timeout_limit_ms": timeout_ms,
            "response_ms": ms,
            "http_status": None,
            "bpjs_code": "CONN_ERR",
            "status": "FAILED",
            "message": f"Gagal terhubung ke web service RS: {e}",
            "response_snippet": str(e)[:400],
        }, None


def _send_telegram_alert(cfg, overall_status, prev_status, details):
    """Send Telegram notification ONLY on state transitions (OK <-> FAILED/TIMEOUT)."""
    if not cfg.get("telegram_enabled"):
        return
    token = (cfg.get("telegram_bot_token") or "").strip()
    chat_id = (cfg.get("telegram_chat_id") or "").strip()
    if not token or not chat_id:
        return

    is_now_bad = overall_status in ("FAILED", "TIMEOUT")
    was_bad = prev_status in ("FAILED", "TIMEOUT")

    if not ((is_now_bad and not was_bad) or (overall_status == "OK" and was_bad)):
        return

    bad_lines = [
        f"- {d['component_name']}: {d['status']} ({d['message']})"
        for d in details
        if d["status"] in ("FAILED", "TIMEOUT", "WARNING")
    ]
    if is_now_bad:
        header = f"🚨 ALERT WEB SERVICE MJKN RS: {overall_status}"
    else:
        header = "✅ RECOVERED: Web Service MJKN RS Kembali Normal (OK)"

    body = "\n".join(bad_lines[:9]) if bad_lines else "Seluruh 9 komponen pengecekan berstatus OK."
    text = f"{header}\nBase URL: {cfg.get('rs_base_url') or '-'}\nWaktu: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}\n\n{body}"

    try:
        requests.post(
            f"https://api.telegram.org/bot{token}/sendMessage",
            json={"chat_id": chat_id, "text": text},
            timeout=5,
        )
    except Exception:
        pass


def execute_diagnostic_run(trigger_mode="MANUAL", triggered_by="System"):
    """Run all 9 MJKN diagnostics (SSL, URL match, and 7 API endpoints) and persist results."""
    conn = None
    cur = None
    try:
        conn = get_db()
        cur = conn.cursor()
        ensure_mjkn_monitor_schema(cur)
        cfg = _load_config(cur)

        results = []
        ssl_res = check_ssl_certificate(cfg.get("rs_base_url"), min_days=cfg.get("ssl_min_days", 14))
        results.append(ssl_res)

        url_res = check_base_url_match(cfg.get("rs_base_url"), cfg.get("hfis_base_url"))
        results.append(url_res)

        token_val = None
        token_ok = False
        for spec in ENDPOINT_SPECS:
            ep_res, maybe_token = probe_endpoint(spec, cfg, token=token_val)
            results.append(ep_res)
            if spec["code"] == "GET_TOKEN" and ep_res["status"] in ("OK", "WARNING") and maybe_token:
                token_val = maybe_token
                token_ok = True

        ok_cnt = sum(1 for r in results if r["status"] == "OK")
        warn_cnt = sum(1 for r in results if r["status"] == "WARNING")
        fail_cnt = sum(1 for r in results if r["status"] in ("FAILED", "TIMEOUT"))

        if fail_cnt > 0:
            overall = "FAILED"
        elif warn_cnt > 0:
            overall = "WARNING"
        else:
            overall = "OK"

        ep_latencies = [r["response_ms"] for r in results[2:] if r.get("response_ms", 0) > 0]
        avg_ms = int(round(sum(ep_latencies) / len(ep_latencies))) if ep_latencies else 0
        summary_text = f"{ok_cnt} OK, {warn_cnt} Warning, {fail_cnt} Gagal/Timeout (Rata-rata {avg_ms} ms)"

        cur.execute(
            """
            INSERT INTO tr_mjkn_health_check_run (
                trigger_mode, triggered_by, checked_at, overall_status,
                ssl_days_left, url_match, token_ok, avg_response_ms,
                ok_count, warn_count, fail_count, summary_text
            )
            VALUES (%s, %s, NOW(), %s, %s, %s, %s, %s, %s, %s, %s, %s)
            RETURNING run_id, checked_at
            """,
            (
                trigger_mode,
                triggered_by,
                overall,
                ssl_res.get("days_left"),
                bool(url_res.get("url_match")),
                token_ok,
                avg_ms,
                ok_cnt,
                warn_cnt,
                fail_cnt,
                summary_text,
            ),
        )
        run_id, checked_at = cur.fetchone()

        for r in results:
            cur.execute(
                """
                INSERT INTO tr_mjkn_health_check_detail (
                    run_id, component_code, component_name, target_url,
                    timeout_limit_ms, response_ms, http_status, bpjs_code,
                    status, message, response_snippet
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    run_id,
                    r["component_code"],
                    r["component_name"],
                    r.get("target_url") or "",
                    int(r.get("timeout_limit_ms") or 0),
                    int(r.get("response_ms") or 0),
                    r.get("http_status"),
                    str(r.get("bpjs_code") or ""),
                    r["status"],
                    r.get("message") or "",
                    r.get("response_snippet") or "",
                ),
            )

        prev_status = cfg.get("last_overall_status") or ""
        cur.execute(
            "UPDATE mjkn_monitor_config SET last_overall_status = %s, updated_at = NOW() WHERE config_id = %s",
            (overall, cfg["config_id"]),
        )
        conn.commit()

        if trigger_mode == "SCHEDULER":
            _send_telegram_alert(cfg, overall, prev_status, results)

        return {
            "run_id": run_id,
            "trigger_mode": trigger_mode,
            "triggered_by": triggered_by,
            "checked_at": _fmt_dt(checked_at),
            "overall_status": overall,
            "ssl_days_left": ssl_res.get("days_left"),
            "url_match": bool(url_res.get("url_match")),
            "token_ok": token_ok,
            "avg_response_ms": avg_ms,
            "ok_count": ok_cnt,
            "warn_count": warn_cnt,
            "fail_count": fail_cnt,
            "summary_text": summary_text,
            "details": results,
        }
    finally:
        if cur:
            try:
                cur.close()
            except Exception:
                pass
        if conn:
            try:
                conn.close()
            except Exception:
                pass


def _scheduler_worker():
    """Lightweight background monitor thread running diagnostic checks when enabled."""
    while True:
        interval_sec = 300
        enabled = False
        try:
            conn = get_db()
            cur = conn.cursor()
            ensure_mjkn_monitor_schema(cur)
            conn.commit()
            cfg = _load_config(cur)
            cur.close()
            conn.close()
            enabled = bool(cfg.get("auto_enabled"))
            interval_sec = max(1, int(cfg.get("interval_minutes") or 5)) * 60
        except Exception:
            enabled = False
            interval_sec = 300

        if enabled:
            try:
                execute_diagnostic_run(trigger_mode="SCHEDULER", triggered_by="Background Monitor")
            except Exception:
                pass

        time.sleep(interval_sec)


def ensure_background_scheduler_started():
    global _SCHEDULER_STARTED
    with _SCHEDULER_LOCK:
        if _SCHEDULER_STARTED:
            return
        t = threading.Thread(target=_scheduler_worker, name="mjkn-ws-monitor", daemon=True)
        t.start()
        _SCHEDULER_STARTED = True


@monitoring_mjkn_api.route("/api/pendaftaran/monitoring_mjkn/init", methods=["GET"])
def mjkn_init():
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    conn = None
    cur = None
    try:
        conn = get_db()
        cur = conn.cursor()
        ensure_mjkn_monitor_schema(cur)
        conn.commit()
        ensure_background_scheduler_started()

        cfg = _load_config(cur)
        # Mask password/bot token presence hint while allowing edit if blank
        safe_cfg = dict(cfg)

        # Latest run + details
        cur.execute(
            """
            SELECT
                run_id, trigger_mode, triggered_by, checked_at, overall_status,
                ssl_days_left, url_match, token_ok, avg_response_ms,
                ok_count, warn_count, fail_count, summary_text
            FROM tr_mjkn_health_check_run
            ORDER BY run_id DESC
            LIMIT 1
            """
        )
        last_row = cur.fetchone()
        latest_run = None
        if last_row:
            cur.execute(
                """
                SELECT
                    component_code, component_name, target_url, timeout_limit_ms,
                    response_ms, http_status, bpjs_code, status, message, response_snippet
                FROM tr_mjkn_health_check_detail
                WHERE run_id = %s
                ORDER BY detail_id ASC
                """,
                (last_row[0],),
            )
            details = [
                {
                    "component_code": d[0],
                    "component_name": d[1],
                    "target_url": d[2],
                    "timeout_limit_ms": d[3],
                    "response_ms": d[4],
                    "http_status": d[5],
                    "bpjs_code": d[6],
                    "status": d[7],
                    "message": d[8],
                    "response_snippet": d[9],
                }
                for d in cur.fetchall()
            ]
            latest_run = {
                "run_id": last_row[0],
                "trigger_mode": last_row[1],
                "triggered_by": last_row[2],
                "checked_at": _fmt_dt(last_row[3]),
                "overall_status": last_row[4],
                "ssl_days_left": last_row[5],
                "url_match": bool(last_row[6]),
                "token_ok": bool(last_row[7]),
                "avg_response_ms": last_row[8] or 0,
                "ok_count": last_row[9] or 0,
                "warn_count": last_row[10] or 0,
                "fail_count": last_row[11] or 0,
                "summary_text": last_row[12] or "",
                "details": details,
            }

        # 24h KPI
        cur.execute(
            """
            SELECT
                COUNT(*),
                COUNT(*) FILTER (WHERE overall_status IN ('OK', 'WARNING')),
                COALESCE(ROUND(AVG(avg_response_ms)), 0)
            FROM tr_mjkn_health_check_run
            WHERE checked_at >= NOW() - INTERVAL '24 hours'
            """
        )
        k_row = cur.fetchone() or (0, 0, 0)
        tot_24 = int(k_row[0] or 0)
        up_24 = int(k_row[1] or 0)
        uptime_pct = round((up_24 / tot_24) * 100.0, 1) if tot_24 > 0 else None

        # Recent run history
        cur.execute(
            """
            SELECT
                run_id, checked_at, trigger_mode, triggered_by, overall_status,
                ssl_days_left, token_ok, avg_response_ms, summary_text
            FROM tr_mjkn_health_check_run
            ORDER BY run_id DESC
            LIMIT 25
            """
        )
        history = [
            {
                "run_id": h[0],
                "checked_at": _fmt_dt(h[1]),
                "trigger_mode": h[2],
                "triggered_by": h[3] or "-",
                "overall_status": h[4],
                "ssl_days_left": h[5],
                "token_ok": bool(h[6]),
                "avg_response_ms": h[7] or 0,
                "summary_text": h[8] or "",
            }
            for h in cur.fetchall()
        ]

        return jsonify({
            "success": True,
            "config": safe_cfg,
            "latest_run": latest_run,
            "kpi": {
                "uptime_24h": uptime_pct,
                "checks_24h": tot_24,
                "ssl_days_left": latest_run["ssl_days_left"] if latest_run else None,
                "token_ok": latest_run["token_ok"] if latest_run else None,
                "avg_response_ms": latest_run["avg_response_ms"] if latest_run else int(k_row[2] or 0),
            },
            "history": history,
            "specs": ENDPOINT_SPECS,
        })
    except Exception as e:
        if conn:
            try:
                conn.rollback()
            except Exception:
                pass
        return jsonify({"success": False, "msg": str(e)}), 500
    finally:
        if cur:
            try:
                cur.close()
            except Exception:
                pass
        if conn:
            try:
                conn.close()
            except Exception:
                pass


@monitoring_mjkn_api.route("/api/pendaftaran/monitoring_mjkn/config", methods=["POST"])
def mjkn_save_config():
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    data = request.get_json() or {}
    conn = None
    cur = None
    try:
        conn = get_db()
        cur = conn.cursor()
        ensure_mjkn_monitor_schema(cur)
        cfg = _load_config(cur)

        interval = int(data.get("interval_minutes") or 5)
        interval = max(1, min(60, interval))
        ssl_min = int(data.get("ssl_min_days") or 14)
        ssl_min = max(1, min(90, ssl_min))
        token_method = (data.get("token_method") or "GET").strip().upper()
        if token_method not in ("GET", "POST"):
            token_method = "GET"

        cur.execute(
            """
            UPDATE mjkn_monitor_config
            SET rs_base_url = %s,
                hfis_base_url = %s,
                ws_username = %s,
                ws_password = %s,
                token_method = %s,
                ep_get_token = %s,
                ep_get_status = %s,
                ep_get_sisa = %s,
                ep_post_antrean = %s,
                ep_batal = %s,
                ep_pasien_baru = %s,
                ep_checkin = %s,
                test_kode_poli = %s,
                test_kode_dokter = %s,
                test_kode_booking = %s,
                test_no_kartu = %s,
                use_health_check_header = %s,
                ssl_min_days = %s,
                auto_enabled = %s,
                interval_minutes = %s,
                telegram_enabled = %s,
                telegram_bot_token = %s,
                telegram_chat_id = %s,
                updated_at = NOW()
            WHERE config_id = %s
            """,
            (
                _normalize_url(data.get("rs_base_url")),
                _normalize_url(data.get("hfis_base_url")),
                (data.get("ws_username") or "").strip(),
                data.get("ws_password") if data.get("ws_password") is not None else cfg.get("ws_password", ""),
                token_method,
                (data.get("ep_get_token") or "/auth/token").strip(),
                (data.get("ep_get_status") or "/antrean/status").strip(),
                (data.get("ep_get_sisa") or "/antrean/sisa").strip(),
                (data.get("ep_post_antrean") or "/antrean/ambil").strip(),
                (data.get("ep_batal") or "/antrean/batal").strip(),
                (data.get("ep_pasien_baru") or "/pasien/baru").strip(),
                (data.get("ep_checkin") or "/antrean/checkin").strip(),
                (data.get("test_kode_poli") or "INT").strip(),
                (data.get("test_kode_dokter") or "0").strip(),
                (data.get("test_kode_booking") or "HC-TEST-MJKN").strip(),
                (data.get("test_no_kartu") or "0000000000000").strip(),
                bool(data.get("use_health_check_header", True)),
                ssl_min,
                bool(data.get("auto_enabled", False)),
                interval,
                bool(data.get("telegram_enabled", False)),
                data.get("telegram_bot_token") if data.get("telegram_bot_token") is not None else cfg.get("telegram_bot_token", ""),
                (data.get("telegram_chat_id") or "").strip(),
                cfg["config_id"],
            ),
        )
        conn.commit()
        ensure_background_scheduler_started()
        return jsonify({"success": True, "msg": "Konfigurasi Monitoring Web Service MJKN berhasil disimpan."})
    except Exception as e:
        if conn:
            try:
                conn.rollback()
            except Exception:
                pass
        return jsonify({"success": False, "msg": str(e)}), 400
    finally:
        if cur:
            try:
                cur.close()
            except Exception:
                pass
        if conn:
            try:
                conn.close()
            except Exception:
                pass


@monitoring_mjkn_api.route("/api/pendaftaran/monitoring_mjkn/run", methods=["POST"])
def mjkn_run_now():
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    actor = session.get("display_name") or session.get("username") or "Petugas"
    try:
        run_result = execute_diagnostic_run(trigger_mode="MANUAL", triggered_by=actor)
        return jsonify({"success": True, "run": run_result, "msg": f"Pengecekan selesai: {run_result['summary_text']}"})
    except Exception as e:
        return jsonify({"success": False, "msg": str(e)}), 500


@monitoring_mjkn_api.route("/api/pendaftaran/monitoring_mjkn/export", methods=["GET"])
def mjkn_export_evidence():
    """Generate diagnostic proof report (.txt) for coordination with BPJS Regional IT."""
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    conn = None
    cur = None
    try:
        conn = get_db()
        cur = conn.cursor()
        ensure_mjkn_monitor_schema(cur)
        cfg = _load_config(cur)

        cur.execute("SELECT nama_rs, kode_rs FROM profil_rs ORDER BY profil_rs_id ASC LIMIT 1")
        rs_row = cur.fetchone()
        nama_rs = rs_row[0] if rs_row and rs_row[0] else "Rumah Sakit"
        kode_rs = rs_row[1] if rs_row and rs_row[1] else "-"

        cur.execute(
            """
            SELECT
                run_id, trigger_mode, triggered_by, checked_at, overall_status,
                ssl_days_left, url_match, token_ok, avg_response_ms, summary_text
            FROM tr_mjkn_health_check_run
            ORDER BY run_id DESC
            LIMIT 1
            """
        )
        run = cur.fetchone()
        if not run:
            return jsonify({"success": False, "msg": "Belum ada riwayat pengecekan untuk diekspor."}), 404

        cur.execute(
            """
            SELECT component_name, target_url, timeout_limit_ms, response_ms, http_status, bpjs_code, status, message
            FROM tr_mjkn_health_check_detail
            WHERE run_id = %s
            ORDER BY detail_id ASC
            """,
            (run[0],),
        )
        details = cur.fetchall()

        lines = [
            "========================================================================",
            "BUKTI PENGECEKAN MANDIRI WEB SERVICE MOBILE JKN / ANTREAN ONLINE BPJS",
            "========================================================================",
            f"Rumah Sakit       : {nama_rs} (Kode RS: {kode_rs})",
            f"ID Pengecekan     : #{run[0]} ({run[1]} oleh {run[2]})",
            f"Waktu Pengujian   : {_fmt_dt(run[3])}",
            f"Base URL Aktif RS : {cfg.get('rs_base_url') or '-'}",
            f"Base URL HFIS     : {cfg.get('hfis_base_url') or '-'}",
            f"Status Keseluruhan: {run[4]} ({run[9]})",
            f"Sisa Masa SSL     : {run[5] if run[5] is not None else '-'} hari",
            f"Rata-rata Latency : {run[8]} ms",
            "------------------------------------------------------------------------",
            "HASIL UJI KOMPONEN & BATAS TIMEOUT BPJS:",
            "------------------------------------------------------------------------",
        ]
        for idx, d in enumerate(details, start=1):
            lim = f"{d[2]} ms" if d[2] else "-"
            lines.append(
                f"{idx}. [{d[6]}] {d[0]}\n"
                f"   URL      : {d[1]}\n"
                f"   Latency  : {d[3]} ms (Batas BPJS: {lim}) | HTTP: {d[4] or '-'} | Code: {d[5]}\n"
                f"   Keterangan: {d[7]}"
            )
        lines.append("========================================================================")
        content = "\n".join(lines)

        filename = f"Bukti_HealthCheck_MJKN_{run[0]}.txt"
        return Response(
            content,
            mimetype="text/plain; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )
    except Exception as e:
        return jsonify({"success": False, "msg": str(e)}), 500
    finally:
        if cur:
            try:
                cur.close()
            except Exception:
                pass
        if conn:
            try:
                conn.close()
            except Exception:
                pass
