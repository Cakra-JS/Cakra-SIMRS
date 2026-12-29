from flask import Blueprint, jsonify, request
from extensions.db import get_db

konfigurasi_satu_sehat_api = Blueprint(
    "konfigurasi_satu_sehat_api",
    __name__,
    url_prefix="/api/admin/konfigurasi_satu_sehat"
)

# =====================================================
# GET KONFIGURASI (HANYA 1 DATA)
# =====================================================
@konfigurasi_satu_sehat_api.route("/get", methods=["GET"])
def get_konfigurasi():

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            config_satusehat_id,
            environment,
            client_id,
            client_secret,
            oauth_url,
            fhir_base_url,
            organization_id,
            is_active
        FROM config_satusehat
        ORDER BY config_satusehat_id ASC
        LIMIT 1
    """)

    row = cur.fetchone()

    cur.close()
    conn.close()

    if not row:
        return jsonify({
            "success": True,
            "data": None
        })

    data = {
        "config_satusehat_id": row[0],
        "environment": row[1],
        "client_id": row[2],
        "client_secret": row[3],
        "oauth_url": row[4],
        "fhir_base_url": row[5],
        "organization_id": row[6],
        "is_active": bool(row[7])
    }

    return jsonify({
        "success": True,
        "data": data
    })


# =====================================================
# UPDATE / INSERT KONFIGURASI
# =====================================================
@konfigurasi_satu_sehat_api.route("/update", methods=["POST"])
def update_konfigurasi():

    conn = get_db()
    cur = conn.cursor()

    # Ambil existing (karena hanya 1 data)
    cur.execute("""
        SELECT config_satusehat_id
        FROM config_satusehat
        ORDER BY config_satusehat_id ASC
        LIMIT 1
    """)

    existing = cur.fetchone()

    environment = request.form.get("environment")
    client_id = request.form.get("client_id")
    client_secret = request.form.get("client_secret")
    oauth_url = request.form.get("oauth_url")
    fhir_base_url = request.form.get("fhir_base_url")
    organization_id = request.form.get("organization_id")
    is_active = request.form.get("is_active")

    is_active_value = True if is_active == "on" else False

    if existing:
        cur.execute("""
            UPDATE config_satusehat SET
                environment = %s,
                client_id = %s,
                client_secret = %s,
                oauth_url = %s,
                fhir_base_url = %s,
                organization_id = %s,
                is_active = %s
            WHERE config_satusehat_id = %s
        """, (
            environment,
            client_id,
            client_secret,
            oauth_url,
            fhir_base_url,
            organization_id,
            is_active_value,
            existing[0]
        ))
    else:
        cur.execute("""
            INSERT INTO config_satusehat (
                environment,
                client_id,
                client_secret,
                oauth_url,
                fhir_base_url,
                organization_id,
                is_active
            ) VALUES (%s,%s,%s,%s,%s,%s,%s)
        """, (
            environment,
            client_id,
            client_secret,
            oauth_url,
            fhir_base_url,
            organization_id,
            is_active_value
        ))

    conn.commit()
    cur.close()
    conn.close()

    return jsonify({
        "success": True,
        "message": "Konfigurasi Satu Sehat berhasil disimpan"
    })

import requests

# =====================================================
# TEST CONNECTION SATUSEHAT
# =====================================================
@konfigurasi_satu_sehat_api.route("/test-connection", methods=["GET"])
def test_connection():

    import requests

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            environment,
            client_id,
            client_secret,
            oauth_url,
            fhir_base_url,
            organization_id,
            is_active
        FROM config_satusehat
        ORDER BY config_satusehat_id ASC
        LIMIT 1
    """)

    row = cur.fetchone()
    cur.close()
    conn.close()

    if not row:
        return jsonify({
            "success": False,
            "message": "Konfigurasi belum tersedia"
        }), 400

    environment, client_id, client_secret, oauth_url, fhir_base_url, organization_id, is_active = row

    if not is_active:
        return jsonify({
            "success": False,
            "message": "Integrasi sedang nonaktif"
        }), 400

    try:
        # =====================================================
        # STEP 1: Ambil Token OAuth (FORMAT SESUAI POSTMAN)
        # =====================================================

        token_url = f"{oauth_url}?grant_type=client_credentials"

        token_response = requests.post(
            token_url,
            headers={
                "Content-Type": "application/x-www-form-urlencoded"
            },
            data={
                "client_id": client_id,
                "client_secret": client_secret
            },
            timeout=10
        )

        if token_response.status_code != 200:
            return jsonify({
                "success": False,
                "message": "Gagal mendapatkan access token",
                "detail": token_response.text
            }), 400

        token_json = token_response.json()
        access_token = token_json.get("access_token")

        if not access_token:
            return jsonify({
                "success": False,
                "message": "Access token tidak ditemukan",
                "detail": token_json
            }), 400

        # =====================================================
        # STEP 2: Test akses FHIR (/metadata)
        # =====================================================

        headers = {
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json"
        }

        test_url = f"{fhir_base_url}/metadata"

        fhir_response = requests.get(
            test_url,
            headers=headers,
            timeout=10
        )

        if fhir_response.status_code == 200:
            return jsonify({
                "success": True,
                "message": "Koneksi ke SATUSEHAT berhasil"
            })

        return jsonify({
            "success": False,
            "message": f"Gagal akses FHIR ({fhir_response.status_code})",
            "detail": fhir_response.text
        }), 400

    except Exception as e:
        return jsonify({
            "success": False,
            "message": str(e)
        }), 500
