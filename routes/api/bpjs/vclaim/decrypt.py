# routes/api/bpjs/vclaim/decrypt.py

import json
import base64
import hashlib

from Crypto.Cipher import AES
from Crypto.Util.Padding import unpad
from lzstring import LZString


# ==========================================================
# DECRYPT RESPONSE BPJS VCLAIM
# ==========================================================
def decrypt_response(response_text, cons_id, secret_key, timestamp):

    if not response_text:
        return response_text

    key = f"{cons_id}{secret_key}{timestamp}"

    key_hash = hashlib.sha256(
        key.encode("utf-8")
    ).digest()

    cipher = AES.new(
        key_hash[:32],
        AES.MODE_CBC,
        key_hash[:16]
    )

    decrypted = cipher.decrypt(
        base64.b64decode(response_text)
    )

    decrypted = unpad(
        decrypted,
        AES.block_size
    ).decode("utf-8")

    hasil = LZString().decompressFromEncodedURIComponent(
        decrypted
    )

    # ======================================================
    # Ubah JSON String menjadi Object Python
    # ======================================================
    try:
        return json.loads(hasil)
    except Exception:
        return hasil