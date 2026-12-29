
import base64
import hashlib
import hmac
import json
import re
import requests
from flask import session, has_request_context
from psycopg2.extras import Json
from Crypto.Cipher import AES
from Crypto.Random import get_random_bytes

from extensions.db import get_db


# ============================================================
# KONFIGURASI DASAR
# ============================================================

BLOCK_SIZE = 16
TIMEOUT_CONNECT = 10
TIMEOUT_READ = 60


class InacbgError(Exception):
    """Error komunikasi Web Service E-Klaim."""
    pass

# ============================================================
# SIMPAN LOG WEB SERVICE E-KLAIM
# ============================================================

def simpan_log_eklaim(
    method,
    request_data=None,
    response_data=None,
    http_status=None,
    status="FAILED",
    error_message=None
):

    conn = None
    cur = None

    try:
        users_id = None

        if has_request_context():
            users_id = session.get("users_id")

        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            INSERT INTO casemix_eklaim_log (
                users_id,
                method,
                request_data,
                response_data,
                http_status,
                status,
                error_message
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s)
        """, (
            users_id,
            method,
            Json(request_data) if request_data is not None else None,
            Json(response_data) if response_data is not None else None,
            http_status,
            status,
            error_message
        ))

        conn.commit()

    except Exception as e:
        if conn:
            conn.rollback()

        print(f"[EKLAIM LOG ERROR] {str(e)}")

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()

# ============================================================
# AMBIL KONFIGURASI EKLAIM AKTIF
# ============================================================

def get_config_eklaim_aktif():

    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT
                config_eklaim_id,
                server_url,
                encryption_key,
                status
            FROM config_eklaim
            WHERE status = TRUE
            ORDER BY config_eklaim_id DESC
            LIMIT 1
        """)

        row = cur.fetchone()

        if not row:
            raise InacbgError(
                "Bridging E-Klaim tidak aktif atau konfigurasi belum tersedia."
            )

        config = {
            "config_eklaim_id": row[0],
            "server_url": row[1],
            "encryption_key": row[2],
            "status": row[3]
        }

        if not config["server_url"]:
            raise InacbgError("URL server E-Klaim belum diisi.")

        if not config["encryption_key"]:
            raise InacbgError("Encryption Key E-Klaim belum diisi.")

        return config

    finally:
        cur.close()
        conn.close()


# ============================================================
# VALIDASI ENCRYPTION KEY
# ============================================================

def get_binary_key(encryption_key):

    key = re.sub(r"\s+", "", str(encryption_key or ""))

    if not re.fullmatch(r"[0-9a-fA-F]{64}", key):
        raise InacbgError(
            "Encryption Key harus berupa 64 karakter hexadecimal "
            "(256-bit / 32 byte)."
        )

    return bytes.fromhex(key)


# ============================================================
# PADDING PKCS7
# ============================================================

def pad_data(data):

    padding_length = BLOCK_SIZE - (len(data) % BLOCK_SIZE)

    return data + bytes([padding_length]) * padding_length


def unpad_data(data):

    if not data:
        raise InacbgError("Data hasil dekripsi kosong.")

    padding_length = data[-1]

    if padding_length < 1 or padding_length > BLOCK_SIZE:
        raise InacbgError("Padding hasil dekripsi tidak valid.")

    if data[-padding_length:] != bytes([padding_length]) * padding_length:
        raise InacbgError("Padding hasil dekripsi tidak cocok.")

    return data[:-padding_length]


# ============================================================
# SIGNATURE HMAC SHA256
# ============================================================

def inacbg_signature(data, key):

    return hmac.new(
        key,
        data,
        hashlib.sha256
    ).digest()[:10]


# ============================================================
# ENKRIPSI E-KLAIM
# AES-256-CBC + HMAC SHA256
# ============================================================

def inacbg_encrypt(data, encryption_key):

    key = get_binary_key(encryption_key)

    if isinstance(data, dict):
        data = json.dumps(
            data,
            ensure_ascii=False,
            separators=(",", ":")
        )

    if isinstance(data, str):
        data = data.encode("utf-8")

    if not isinstance(data, bytes):
        raise InacbgError("Data enkripsi harus berupa JSON, string, atau bytes.")

    iv = get_random_bytes(AES.block_size)

    padded_data = pad_data(data)

    cipher = AES.new(
        key,
        AES.MODE_CBC,
        iv
    )

    encrypted = cipher.encrypt(padded_data)

    signature = inacbg_signature(encrypted, key)

    combined = signature + iv + encrypted

    return base64.b64encode(combined).decode("ascii")


# ============================================================
# DEKRIPSI E-KLAIM
# ============================================================

def inacbg_decrypt(encrypted_data, encryption_key):

    key = get_binary_key(encryption_key)

    try:
        if isinstance(encrypted_data, str):
            encrypted_data = encrypted_data.encode("ascii")

        decoded = base64.b64decode(
            encrypted_data,
            validate=True
        )

    except Exception as e:
        raise InacbgError(
            f"Format Base64 response E-Klaim tidak valid: {str(e)}"
        )

    if len(decoded) < 10 + AES.block_size + AES.block_size:
        raise InacbgError("Response terenkripsi E-Klaim terlalu pendek.")

    signature = decoded[:10]
    iv = decoded[10:26]
    encrypted = decoded[26:]

    if len(encrypted) % BLOCK_SIZE != 0:
        raise InacbgError("Panjang data terenkripsi tidak valid.")

    calculated_signature = inacbg_signature(
        encrypted,
        key
    )

    if not hmac.compare_digest(signature, calculated_signature):
        raise InacbgError(
            "SIGNATURE_NOT_MATCH: Encryption Key tidak cocok "
            "atau response mengalami perubahan."
        )

    cipher = AES.new(
        key,
        AES.MODE_CBC,
        iv
    )

    decrypted = cipher.decrypt(encrypted)

    decrypted = unpad_data(decrypted)

    try:
        return decrypted.decode("utf-8")

    except UnicodeDecodeError:
        raise InacbgError("Hasil dekripsi bukan teks UTF-8 yang valid.")


# ============================================================
# AMBIL ISI RESPONSE TERENKRIPSI
# ============================================================

def extract_encrypted_response(response_text):

    text = (response_text or "").strip()

    begin_marker = "----BEGIN ENCRYPTED DATA----"
    end_marker = "----END ENCRYPTED DATA----"

    if begin_marker in text and end_marker in text:

        start = text.find(begin_marker) + len(begin_marker)
        end = text.find(end_marker)

        if end <= start:
            raise InacbgError("Format pembungkus response E-Klaim tidak valid.")

        text = text[start:end].strip()

    return re.sub(r"\s+", "", text)


# ============================================================
# KIRIM REQUEST KE WEB SERVICE E-KLAIM
# ============================================================

# ============================================================
# KIRIM REQUEST KE WEB SERVICE E-KLAIM + LOG
# ============================================================

def inacbg_request(
    method,
    data=None,
    metadata_extra=None,
    config=None
):

    if not method:
        raise InacbgError("Method E-Klaim belum ditentukan.")

    request_json = None
    response_result = None
    http_status = None

    try:

        # Ambil konfigurasi aktif
        if config is None:
            config = get_config_eklaim_aktif()

        if not config.get("status"):
            raise InacbgError(
                "Bridging E-Klaim sedang nonaktif."
            )

        server_url = config["server_url"].strip()
        encryption_key = config["encryption_key"]

        # Susun metadata
        metadata = {
            "method": method
        }

        if metadata_extra:
            metadata.update(metadata_extra)

        # Susun payload asli
        request_json = {
            "metadata": metadata,
            "data": data or {}
        }

        # Enkripsi payload
        encrypted_payload = inacbg_encrypt(
            request_json,
            encryption_key
        )

        headers = {
            "Content-Type": "application/x-www-form-urlencoded"
        }

        # Kirim request
        response = requests.post(
            server_url,
            data=encrypted_payload.encode("ascii"),
            headers=headers,
            timeout=(TIMEOUT_CONNECT, TIMEOUT_READ)
        )

        http_status = response.status_code

        response.raise_for_status()

        # Ambil response terenkripsi
        encrypted_response = extract_encrypted_response(
            response.text
        )

        if not encrypted_response:
            raise InacbgError(
                "Server E-Klaim memberikan response kosong."
            )

        # Dekripsi response
        decrypted_response = inacbg_decrypt(
            encrypted_response,
            encryption_key
        )

        # Parse JSON
        try:
            response_result = json.loads(decrypted_response)

        except json.JSONDecodeError:
            raise InacbgError(
                "Response E-Klaim berhasil didekripsi, "
                "tetapi format JSON tidak valid."
            )

        # Validasi format response
        if (
            not isinstance(response_result, dict)
            or "metadata" not in response_result
        ):
            raise InacbgError(
                "Format response E-Klaim tidak sesuai standar."
            )

        # Cek status dari E-Klaim
        metadata_response = response_result.get("metadata", {})

        if not inacbg_response_sukses(response_result):

            error_message = (
                metadata_response.get("message")
                or metadata_response.get("error")
                or "E-Klaim mengembalikan status gagal."
            )

            simpan_log_eklaim(
                method=method,
                request_data=request_json,
                response_data=response_result,
                http_status=http_status,
                status="FAILED",
                error_message=str(error_message)
            )

            return response_result

        # Simpan log sukses
        simpan_log_eklaim(
            method=method,
            request_data=request_json,
            response_data=response_result,
            http_status=http_status,
            status="SUCCESS"
        )

        return response_result

    except requests.exceptions.Timeout:
        error_message = (
            "Koneksi ke E-Klaim timeout. "
            "Periksa server dan jaringan."
        )

    except requests.exceptions.ConnectionError:
        error_message = (
            "Tidak dapat terhubung ke server E-Klaim. "
            "Periksa IP, port, Apache, dan URL Web Service."
        )

    except requests.exceptions.HTTPError as e:
        error_message = f"HTTP Error dari server E-Klaim: {str(e)}"

        if e.response is not None:
            http_status = e.response.status_code

    except requests.exceptions.RequestException as e:
        error_message = f"Kesalahan request E-Klaim: {str(e)}"

    except Exception as e:
        error_message = str(e)

    # Catat semua kegagalan
    simpan_log_eklaim(
        method=method,
        request_data=request_json,
        response_data=response_result,
        http_status=http_status,
        status="FAILED",
        error_message=error_message
    )

    raise InacbgError(error_message)


# ============================================================
# HELPER CEK HASIL RESPONSE
# ============================================================

def inacbg_response_sukses(result):

    metadata = result.get("metadata", {})

    try:
        return int(metadata.get("code", 0)) == 200

    except (TypeError, ValueError):
        return False
