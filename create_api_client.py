
import secrets

from cryptography.fernet import Fernet
from config import Config
from extensions.db import get_db


def create_api_client():

    client_name = input("Nama Server Eksternal: ").strip()

    if not client_name:
        print("Nama server wajib diisi.")
        return

    # ========================================================
    # VALIDASI ENCRYPTION KEY
    # ========================================================

    try:
        fernet = Fernet(
            Config.API_ENCRYPTION_KEY.encode("utf-8")
        )
    except Exception:
        print("API_ENCRYPTION_KEY tidak valid.")
        return

    # ========================================================
    # GENERATE CREDENTIAL
    # ========================================================

    api_key = "dsh_" + secrets.token_hex(24)
    api_secret = secrets.token_urlsafe(48)

    # Enkripsi API Secret sebelum disimpan
    api_secret_encrypted = fernet.encrypt(
        api_secret.encode("utf-8")
    ).decode("utf-8")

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
            api_secret_encrypted
        ))

        result = cur.fetchone()
        conn.commit()

        print("\n====================================")
        print("API CLIENT BERHASIL DIDAFTARKAN")
        print("====================================")
        print("Client ID :", result[0])
        print("Nama      :", client_name)
        print("API KEY   :", api_key)
        print("API SECRET:", api_secret)
        print("====================================")
        print("Simpan API SECRET dengan aman.")
        print("Secret tidak dapat ditampilkan kembali.")
        print("====================================")

    except Exception as e:

        if conn:
            conn.rollback()

        print("Gagal mendaftarkan API Client:", str(e))

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()


if __name__ == "__main__":
    create_api_client()
