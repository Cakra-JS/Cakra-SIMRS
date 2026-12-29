# routes/api/bpjs/vclaim/auth.py

import time
import hmac
import base64
import hashlib
import requests

from extensions.db import get_db


# =====================================================
# GET CONFIG VCLAIM
# =====================================================
def get_vclaim_config():

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            vclaim_aktif,
            vclaim_cons_id,
            vclaim_secret_key,
            vclaim_user_key,
            vclaim_base_url
        FROM config_bpjs
        LIMIT 1
    """)

    row = cur.fetchone()

    cur.close()
    conn.close()

    if not row:
        raise Exception("Konfigurasi BPJS tidak ditemukan.")

    if not row[0]:
        raise Exception(
            "Bridging BPJS (VClaim) sedang tidak aktif. "
            "Silakan input data secara manual atau hubungi Administrator."
        )

    return {
        "cons_id": row[1],
        "secret_key": row[2],
        "user_key": row[3],
        "base_url": row[4].rstrip("/")
    }


# =====================================================
# GENERATE TIMESTAMP
# =====================================================
def generate_timestamp():

    return str(int(time.time()))


# =====================================================
# GENERATE SIGNATURE
# =====================================================
def generate_signature(cons_id, secret_key, timestamp):

    message = f"{cons_id}&{timestamp}"

    signature = base64.b64encode(
        hmac.new(
            secret_key.encode("utf-8"),
            message.encode("utf-8"),
            hashlib.sha256
        ).digest()
    ).decode("utf-8")

    return signature


# =====================================================
# GET HEADER
# =====================================================
def get_headers():

    cfg = get_vclaim_config()

    timestamp = generate_timestamp()

    signature = generate_signature(
        cfg["cons_id"],
        cfg["secret_key"],
        timestamp
    )

    return {
        "X-cons-id": cfg["cons_id"],
        "X-timestamp": timestamp,
        "X-signature": signature,
        "user_key": cfg["user_key"],
        "Accept": "application/json",
        "Content-Type": "application/json"
    }


# =====================================================
# GET CONFIG + HEADER
# =====================================================
def get_vclaim_session():

    cfg = get_vclaim_config()

    timestamp = generate_timestamp()

    signature = generate_signature(
        cfg["cons_id"],
        cfg["secret_key"],
        timestamp
    )

    headers = {
        "X-cons-id": cfg["cons_id"],
        "X-timestamp": timestamp,
        "X-signature": signature,
        "user_key": cfg["user_key"],
        "Accept": "application/json",
        "Content-Type": "application/json"
    }

    return {
        "base_url": cfg["base_url"],
        "headers": headers,
        "timestamp": timestamp,
        "cons_id": cfg["cons_id"],
        "secret_key": cfg["secret_key"],
        "user_key": cfg["user_key"]
    }


# =====================================================
# TEST CONNECTION
# =====================================================
def test_connection():

    session = get_vclaim_session()

    response = requests.get(
        session["base_url"],
        headers=session["headers"],
        timeout=30
    )

    return response