import json
import math
import secrets
import time
from collections import defaultdict
from flask import Blueprint, jsonify, request, session, url_for
from extensions.db import get_db

face_auth_api = Blueprint("face_auth_api", __name__)

_FACE_SCHEMA_READY = False
_IP_FAIL_TRACKER = defaultdict(list)

FACE_DISTANCE_THRESHOLD = 0.45
LIVENESS_CHALLENGES = (
    ("BLINK", "Kedipkan kedua mata Anda 1 kali"),
    ("TURN_LEFT", "Tengok wajah sedikit ke kiri"),
    ("TURN_RIGHT", "Tengok wajah sedikit ke kanan"),
)


def _to_int(val):
    if val in (None, "", "null", "undefined"):
        return None
    try:
        return int(val)
    except Exception:
        return None


def _validate_descriptor(raw):
    if not isinstance(raw, list) or len(raw) != 128:
        return None
    vec = []
    norm_sq = 0.0
    for v in raw:
        try:
            fv = float(v)
        except Exception:
            return None
        if not math.isfinite(fv) or abs(fv) > 10.0:
            return None
        vec.append(fv)
        norm_sq += fv * fv
    if norm_sq < 0.01:
        return None
    return vec


def _euclidean_dist(v1, v2):
    return math.sqrt(sum((a - b) * (a - b) for a, b in zip(v1, v2)))


def ensure_face_biometric_schema(cur):
    """Create normalized face descriptor storage & ERM biometric audit tables."""
    global _FACE_SCHEMA_READY
    if _FACE_SCHEMA_READY:
        return

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS users_face_biometric (
            face_id SERIAL PRIMARY KEY,
            users_id INTEGER NOT NULL UNIQUE,
            descriptor_json TEXT NOT NULL,
            consent_given BOOLEAN NOT NULL DEFAULT TRUE,
            consent_at TIMESTAMP NOT NULL DEFAULT NOW(),
            consent_ip VARCHAR(64) DEFAULT '',
            registered_by INTEGER,
            is_active BOOLEAN NOT NULL DEFAULT TRUE,
            last_login_at TIMESTAMP,
            failed_attempts INTEGER DEFAULT 0,
            locked_until TIMESTAMP,
            created_at TIMESTAMP DEFAULT NOW(),
            updated_at TIMESTAMP DEFAULT NOW()
        )
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS users_face_audit_log (
            log_id SERIAL PRIMARY KEY,
            users_id INTEGER,
            action VARCHAR(30) NOT NULL,
            challenge_type VARCHAR(30) DEFAULT '',
            distance DOUBLE PRECISION,
            ip_address VARCHAR(64) DEFAULT '',
            success BOOLEAN NOT NULL DEFAULT FALSE,
            detail TEXT DEFAULT '',
            created_at TIMESTAMP DEFAULT NOW()
        )
        """
    )

    _FACE_SCHEMA_READY = True


def _client_ip():
    fwd = (request.headers.get("X-Forwarded-For") or "").split(",")[0].strip()
    return fwd or request.remote_addr or "127.0.0.1"


def _is_ip_rate_limited(ip):
    now = time.time()
    recent = [t for t in _IP_FAIL_TRACKER[ip] if now - t < 120.0]
    _IP_FAIL_TRACKER[ip] = recent
    return len(recent) >= 10


def _record_ip_failure(ip):
    _IP_FAIL_TRACKER[ip].append(time.time())


# ============================================================
# 1. PUBLIC LIVENESS CHALLENGE & FACE LOGIN
# ============================================================
@face_auth_api.route("/api/auth/face/challenge", methods=["GET"])
def face_liveness_challenge():
    challenge_code, instruction = secrets.choice(LIVENESS_CHALLENGES)
    token = secrets.token_urlsafe(24)
    session["_face_challenge"] = {
        "token": token,
        "challenge": challenge_code,
        "expires_at": time.time() + 120.0,
    }
    return jsonify({
        "success": True,
        "token": token,
        "challenge": challenge_code,
        "instruction": instruction,
    })


@face_auth_api.route("/api/auth/face/login", methods=["POST"])
def face_login():
    ip = _client_ip()
    if _is_ip_rate_limited(ip):
        return jsonify({
            "success": False,
            "msg": "Terlalu banyak percobaan gagal dari perangkat ini. Silakan tunggu 2 menit atau login dengan Password.",
        }), 429

    data = request.get_json() or {}
    token = (data.get("token") or "").strip()
    liveness_verified = bool(data.get("liveness_verified"))
    liveness_type = (data.get("liveness_type") or "").strip().upper()
    username_hint = (data.get("username") or "").strip()

    saved_ch = session.pop("_face_challenge", None)
    if not saved_ch or saved_ch.get("token") != token or time.time() > float(saved_ch.get("expires_at", 0)):
        return jsonify({
            "success": False,
            "msg": "Sesi pemindaian wajah kedaluwarsa. Silakan ulangi verifikasi liveness.",
        }), 400

    if not liveness_verified or liveness_type != saved_ch.get("challenge"):
        _record_ip_failure(ip)
        return jsonify({
            "success": False,
            "msg": "Verifikasi keaktifan wajah (liveness) belum terpenuhi.",
        }), 400

    probe_vec = _validate_descriptor(data.get("descriptor"))
    if not probe_vec:
        return jsonify({
            "success": False,
            "msg": "Vektor wajah tidak valid. Pastikan pencahayaan cukup dan wajah terlihat penuh.",
        }), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_face_biometric_schema(cur)

        where_user = ""
        params = []
        if username_hint:
            where_user = " AND LOWER(TRIM(u.username)) = LOWER(TRIM(%s))"
            params.append(username_hint)

        cur.execute(
            f"""
            SELECT
                u.users_id,
                u.username,
                u.role_id,
                u.pegawai_id,
                u.menu_mode,
                COALESCE(p.nama_lengkap, u.username),
                fb.descriptor_json,
                fb.locked_until
            FROM users_face_biometric fb
            JOIN users_mst u ON u.users_id = fb.users_id
            LEFT JOIN pegawai_mst p ON p.pegawai_id = u.pegawai_id
            WHERE fb.is_active = TRUE
              AND fb.consent_given = TRUE
              AND u.status = TRUE
              {where_user}
            """,
            tuple(params),
        )
        candidates = cur.fetchall()
        if not candidates:
            conn.commit()
            return jsonify({
                "success": False,
                "msg": "Belum ada akun dengan Face ID aktif" + (f" untuk username '{username_hint}'" if username_hint else "") + ". Silakan login dengan Username/Password lalu daftarkan Face ID Anda.",
            }), 404

        scored = []
        for row in candidates:
            try:
                stored_vec = _validate_descriptor(json.loads(row[6]))
            except Exception:
                stored_vec = None
            if not stored_vec:
                continue
            dist = _euclidean_dist(probe_vec, stored_vec)
            scored.append((dist, row))

        scored.sort(key=lambda x: x[0])
        if not scored:
            conn.commit()
            return jsonify({"success": False, "msg": "Data biometrik tidak valid."}), 400

        best_dist, best_row = scored[0]
        second_dist = scored[1][0] if len(scored) > 1 else 9.9

        matched = best_dist <= FACE_DISTANCE_THRESHOLD
        # Ambiguity guard for 1:N mode when multiple users are close
        if matched and len(scored) > 1 and best_dist > 0.36 and (second_dist - best_dist) < 0.04:
            matched = False

        if not matched:
            _record_ip_failure(ip)
            cur.execute(
                """
                INSERT INTO users_face_audit_log (users_id, action, challenge_type, distance, ip_address, success, detail)
                VALUES (%s, 'LOGIN_FACE', %s, %s, %s, FALSE, %s)
                """,
                (None, liveness_type, best_dist, ip, f"Tidak cocok (best_dist={best_dist:.4f})"),
            )
            conn.commit()
            return jsonify({
                "success": False,
                "msg": "Wajah belum dikenali atau kemiripan belum memenuhi ambang aman ERM. Coba lepas masker / perbaiki pencahayaan atau gunakan Password.",
                "distance": round(best_dist, 4),
            }), 401

        uid, uname, role_id, peg_id, menu_mode, display_name, _, locked_until = best_row
        if locked_until and locked_until > datetime_now_placeholder(cur):
            conn.commit()
            return jsonify({
                "success": False,
                "msg": "Face ID untuk akun ini sedang dikunci sementara.",
            }), 423

        cur.execute(
            """
            UPDATE users_face_biometric
            SET last_login_at = NOW(),
                failed_attempts = 0,
                locked_until = NULL
            WHERE users_id = %s
            """,
            (uid,),
        )
        cur.execute(
            """
            INSERT INTO users_face_audit_log (users_id, action, challenge_type, distance, ip_address, success, detail)
            VALUES (%s, 'LOGIN_FACE', %s, %s, %s, TRUE, 'Login berhasil via Face Recognition')
            """,
            (uid, liveness_type, best_dist, ip),
        )
        conn.commit()

        session["users_id"] = uid
        session["username"] = uname
        session["role_id"] = role_id
        session["pegawai_id"] = peg_id
        session["menu_mode"] = menu_mode
        session["display_name"] = display_name
        if not session.get("_api_csrf_token"):
            session["_api_csrf_token"] = secrets.token_urlsafe(32)

        redirect_url = url_for("auth.base_modul") if menu_mode == "SINGLE" else url_for("auth.after_login")
        confidence = max(0, min(99.9, round((1.0 - min(best_dist, 1.0)) * 100.0, 1)))
        return jsonify({
            "success": True,
            "redirect_url": redirect_url,
            "user_nama": display_name,
            "username": uname,
            "confidence": confidence,
            "distance": round(best_dist, 4),
            "msg": f"Selamat datang, {display_name}!",
        })
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "msg": str(e)}), 500
    finally:
        cur.close()
        conn.close()


def datetime_now_placeholder(cur):
    cur.execute("SELECT NOW()")
    return cur.fetchone()[0]


# ============================================================
# 2. AUTHENTICATED BIOMETRIC ENROLLMENT & CONSENT
# ============================================================
@face_auth_api.route("/api/auth/face/status", methods=["GET"])
def face_status():
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    req_uid = _to_int(request.args.get("users_id"))
    target_uid = req_uid if (req_uid and session.get("role_id") == 1) else session["users_id"]

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_face_biometric_schema(cur)
        conn.commit()

        cur.execute(
            """
            SELECT fb.is_active, fb.consent_at, fb.updated_at, fb.last_login_at,
                   u.username, COALESCE(p.nama_lengkap, u.username)
            FROM users_mst u
            LEFT JOIN pegawai_mst p ON p.pegawai_id = u.pegawai_id
            LEFT JOIN users_face_biometric fb ON fb.users_id = u.users_id
            WHERE u.users_id = %s
            """,
            (target_uid,),
        )
        r = cur.fetchone()
        if not r:
            return jsonify({"success": False, "msg": "User tidak ditemukan"}), 404

        enrolled = bool(r[0])
        return jsonify({
            "success": True,
            "users_id": target_uid,
            "username": r[4],
            "nama": r[5],
            "enrolled": enrolled,
            "consent_at": r[1].strftime("%Y-%m-%d %H:%M") if r[1] else None,
            "updated_at": r[2].strftime("%Y-%m-%d %H:%M") if r[2] else None,
            "last_login_at": r[3].strftime("%Y-%m-%d %H:%M") if r[3] else None,
        })
    except Exception as e:
        return jsonify({"success": False, "msg": str(e)}), 500
    finally:
        cur.close()
        conn.close()


@face_auth_api.route("/api/auth/face/enroll", methods=["POST"])
def face_enroll():
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    data = request.get_json() or {}
    req_uid = _to_int(data.get("target_users_id"))
    if req_uid and req_uid != session["users_id"] and session.get("role_id") != 1:
        return jsonify({"success": False, "msg": "Hanya Admin yang dapat mendaftarkan wajah pegawai lain."}), 403
    target_uid = req_uid or session["users_id"]

    if not bool(data.get("consent_accepted")):
        return jsonify({
            "success": False,
            "msg": "Persetujuan penggunaan data vektor biometrik wajib dicentang terlebih dahulu.",
        }), 400

    vec = _validate_descriptor(data.get("descriptor"))
    if not vec:
        return jsonify({"success": False, "msg": "Data vektor wajah tidak valid."}), 400

    ip = _client_ip()
    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_face_biometric_schema(cur)
        cur.execute("SELECT 1 FROM users_mst WHERE users_id = %s AND status = TRUE", (target_uid,))
        if not cur.fetchone():
            conn.rollback()
            return jsonify({"success": False, "msg": "User target tidak aktif atau tidak ditemukan."}), 404

        cur.execute(
            """
            INSERT INTO users_face_biometric (
                users_id, descriptor_json, consent_given, consent_at, consent_ip, registered_by, is_active, updated_at
            )
            VALUES (%s, %s, TRUE, NOW(), %s, %s, TRUE, NOW())
            ON CONFLICT (users_id)
            DO UPDATE SET
                descriptor_json = EXCLUDED.descriptor_json,
                consent_given = TRUE,
                consent_at = NOW(),
                consent_ip = EXCLUDED.consent_ip,
                registered_by = EXCLUDED.registered_by,
                is_active = TRUE,
                failed_attempts = 0,
                locked_until = NULL,
                updated_at = NOW()
            """,
            (target_uid, json.dumps(vec), ip, session["users_id"]),
        )
        cur.execute(
            """
            INSERT INTO users_face_audit_log (users_id, action, challenge_type, ip_address, success, detail)
            VALUES (%s, 'ENROLL', 'MULTI_FRAME', %s, TRUE, %s)
            """,
            (target_uid, ip, f"Didaftarkan oleh user_id={session['users_id']}"),
        )
        conn.commit()
        return jsonify({
            "success": True,
            "msg": "Vektor wajah berhasil didaftarkan untuk Face ID (tanpa menyimpan foto mentah).",
        })
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "msg": str(e)}), 400
    finally:
        cur.close()
        conn.close()


@face_auth_api.route("/api/auth/face/enroll", methods=["DELETE"])
def face_revoke():
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    req_uid = _to_int(request.args.get("users_id"))
    if req_uid and req_uid != session["users_id"] and session.get("role_id") != 1:
        return jsonify({"success": False, "msg": "Hanya Admin yang dapat menghapus Face ID pegawai lain."}), 403
    target_uid = req_uid or session["users_id"]

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_face_biometric_schema(cur)
        cur.execute("DELETE FROM users_face_biometric WHERE users_id = %s", (target_uid,))
        cur.execute(
            """
            INSERT INTO users_face_audit_log (users_id, action, ip_address, success, detail)
            VALUES (%s, 'REVOKE', %s, TRUE, %s)
            """,
            (target_uid, _client_ip(), f"Dihapus oleh user_id={session['users_id']}"),
        )
        conn.commit()
        return jsonify({"success": True, "msg": "Data Face ID berhasil dihapus."})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "msg": str(e)}), 400
    finally:
        cur.close()
        conn.close()


@face_auth_api.route("/api/admin/users/face-statuses", methods=["GET"])
def admin_face_statuses():
    if "users_id" not in session or session.get("role_id") != 1:
        return jsonify({"success": False, "msg": "Forbidden"}), 403

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_face_biometric_schema(cur)
        conn.commit()
        cur.execute(
            "SELECT users_id, is_active, consent_at FROM users_face_biometric WHERE is_active = TRUE"
        )
        statuses = {
            str(r[0]): {"enrolled": bool(r[1]), "consent_at": r[2].strftime("%Y-%m-%d %H:%M") if r[2] else None}
            for r in cur.fetchall()
        }
        return jsonify({"success": True, "statuses": statuses})
    except Exception as e:
        return jsonify({"success": False, "msg": str(e)}), 500
    finally:
        cur.close()
        conn.close()
