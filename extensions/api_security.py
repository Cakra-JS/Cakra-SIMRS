
import hashlib
import hmac
import time

from functools import wraps

from cryptography.fernet import Fernet, InvalidToken

from flask import request, jsonify, current_app

from extensions.db import get_db


SIGNATURE_TOLERANCE = 300


def api_security_error(message, status_code=401):
    return jsonify({
        "success": False,
        "message": message
    }), status_code


def require_api_signature(view_func):

    @wraps(view_func)
    def decorated(*args, **kwargs):

        api_key = request.headers.get("X-API-KEY")
        timestamp = request.headers.get("X-TIMESTAMP")
        nonce = request.headers.get("X-NONCE")
        signature = request.headers.get("X-SIGNATURE")

        # =========================================
        # 1. VALIDASI HEADER
        # =========================================

        if not all([api_key, timestamp, nonce, signature]):
            return api_security_error(
                "Header autentikasi tidak lengkap"
            )

        if len(nonce) > 150:
            return api_security_error("Nonce tidak valid")

        # =========================================
        # 2. VALIDASI TIMESTAMP
        # =========================================

        try:
            request_timestamp = int(timestamp)

        except (ValueError, TypeError):
            return api_security_error("Timestamp tidak valid")

        if abs(int(time.time()) - request_timestamp) > SIGNATURE_TOLERANCE:
            return api_security_error("Request sudah kedaluwarsa")

        # =========================================
        # 3. AMBIL API CLIENT DARI DATABASE
        # =========================================

        conn = None
        cur = None

        try:

            conn = get_db()
            cur = conn.cursor()

            cur.execute("""
                SELECT
                    api_client_id,
                    api_secret_hash,
                    is_active
                FROM api_client_mst
                WHERE api_key = %s
                LIMIT 1
            """, (api_key,))

            client = cur.fetchone()

            if not client:
                return api_security_error(
                    "API Key tidak terdaftar"
                )

            api_client_id = client[0]
            encrypted_secret = client[1]
            is_active = client[2]

            if not is_active:
                return api_security_error(
                    "API Client tidak aktif"
                )

            if not encrypted_secret:
                return api_security_error(
                    "API Secret belum dikonfigurasi"
                )

            # =========================================
            # 4. DEKRIPSI API SECRET
            # =========================================

            encryption_key = current_app.config.get(
                "API_ENCRYPTION_KEY"
            )

            if not encryption_key:
                current_app.logger.error(
                    "API_ENCRYPTION_KEY belum dikonfigurasi"
                )

                return api_security_error(
                    "Konfigurasi keamanan API belum tersedia",
                    503
                )

            try:

                fernet = Fernet(
                    encryption_key.encode("utf-8")
                )

                api_secret = fernet.decrypt(
                    encrypted_secret.encode("utf-8")
                ).decode("utf-8")

            except (InvalidToken, ValueError, TypeError):

                current_app.logger.exception(
                    "Gagal mendekripsi API Secret untuk client ID %s",
                    api_client_id
                )

                return api_security_error(
                    "API Secret tidak dapat diverifikasi"
                )

            # =========================================
            # 5. BENTUK SIGNED MESSAGE
            # =========================================

            body = request.get_data(cache=True)

            body_hash = hashlib.sha256(body).hexdigest()

            request_path = request.path

            if request.query_string:
                request_path += "?" + request.query_string.decode("latin-1")

            method = request.method.upper()

            signed_message = "\n".join([
                method,
                request_path,
                timestamp,
                nonce,
                body_hash
            ])

            # =========================================
            # 6. HITUNG HMAC SHA256
            # =========================================

            signing_key = api_secret.encode("utf-8")

            expected_signature = hmac.new(
                signing_key,
                signed_message.encode("utf-8"),
                hashlib.sha256
            ).hexdigest()

            # =========================================
            # 7. VALIDASI SIGNATURE
            # =========================================

            if not hmac.compare_digest(
                expected_signature,
                signature.strip()
            ):

                current_app.logger.warning(
                    "\n"
                    "========== HMAC SIGNATURE MISMATCH ==========\n"
                    "CLIENT ID : %s\n"
                    "METHOD    : %s\n"
                    "PATH      : %r\n"
                    "TIMESTAMP : %s\n"
                    "NONCE     : %s\n"
                    "BODY HASH : %s\n"
                    "SIGNED MESSAGE:\n%s\n"
                    "==============================================",
                    api_client_id,
                    method,
                    request_path,
                    timestamp,
                    nonce,
                    body_hash,
                    signed_message
                )

                return api_security_error(
                    "Signature tidak valid"
                )

            # =========================================
            # 8. CEGAH REPLAY ATTACK
            # =========================================

            cur.execute("""
                INSERT INTO api_request_nonce (
                    api_key,
                    nonce
                )
                VALUES (%s, %s)
                ON CONFLICT (api_key, nonce)
                DO NOTHING
                RETURNING nonce_id
            """, (api_key, nonce))

            inserted = cur.fetchone()

            if not inserted:

                conn.rollback()

                return api_security_error(
                    "Request duplikat terdeteksi"
                )

            conn.commit()

        except Exception:

            if conn:
                conn.rollback()

            current_app.logger.exception(
                "API authentication error"
            )

            return jsonify({
                "success": False,
                "message": "Gagal memvalidasi autentikasi API"
            }), 503

        finally:

            if cur:
                cur.close()

            if conn:
                conn.close()

        # =========================================
        # 9. REQUEST LOLOS
        # =========================================

        return view_func(*args, **kwargs)

    return decorated
