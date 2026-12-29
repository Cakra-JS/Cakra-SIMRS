from flask import Blueprint, jsonify
import requests
from extensions.db import get_db
from routes.api.satu_sehat.oauth_satusehat import get_headers, get_satusehat_config

def create_org_ruangan(ruangan_id):

    from datetime import datetime
    import json

    try:
        print("=== START CREATE RUANGAN (LOCATION) ===")

        if not ruangan_id:
            return False, "ruangan_id kosong"

        cfg = get_satusehat_config()
        if not cfg:
            return False, "Config SATUSEHAT tidak ditemukan"

        conn = get_db()
        cur = conn.cursor()

        # =========================
        # AMBIL DATA RUANGAN
        # =========================
        cur.execute("""
            SELECT ruangan_id, ruangan_nama, instalasi_id, satusehat_id
            FROM ruangan_mst
            WHERE ruangan_id = %s
        """, (ruangan_id,))
        row = cur.fetchone()

        if not row:
            return False, "Ruangan tidak ditemukan"

        ruangan_id, ruangan_nama, instalasi_id, existing_id = row

        if existing_id:
            return True, {
                "location_id": existing_id,
                "message": "Sudah pernah dibuat"
            }

        # =========================
        # AMBIL LOCATION INSTALASI
        # =========================
        cur.execute("""
            SELECT satusehat_organization_id
            FROM instalasi_mst
            WHERE instalasi_id = %s
        """, (instalasi_id,))
        row_inst = cur.fetchone()

        if not row_inst or not row_inst[0]:
            return False, "Instalasi belum punya Location SATUSEHAT"

        parent_location = row_inst[0]

        # =========================
        # AMBIL ORG RS
        # =========================
        cur.execute("""
            SELECT satusehat_organization_id
            FROM profil_rs
            LIMIT 1
        """)
        row_rs = cur.fetchone()

        if not row_rs or not row_rs[0]:
            return False, "Organization RS belum dibuat"

        org_rs = row_rs[0]

        # =========================
        # PAYLOAD
        # =========================
        payload = {
            "resourceType": "Location",
            "status": "active",
            "name": ruangan_nama,
            "mode": "instance",
            "physicalType": {
                "coding": [{
                    "system": "http://terminology.hl7.org/CodeSystem/location-physical-type",
                    "code": "ro",
                    "display": "Room"
                }]
            },
            "managingOrganization": {
                "reference": f"Organization/{org_rs}"
            },
            "partOf": {
                "reference": f"Location/{parent_location}"
            }
        }

        url = f"{cfg['fhir_base_url']}/Location"
        headers = get_headers()

        print("URL:", url)
        print("PAYLOAD:", payload)

        res = requests.post(url, json=payload, headers=headers)

        print("STATUS:", res.status_code)
        print("RESP:", res.text)

        # =========================
        # GAGAL
        # =========================
        if res.status_code not in (200, 201):

            cur.execute("""
                INSERT INTO satusehat_log (
                    kunjungan_id,
                    jenis_data,
                    status,
                    request_payload,
                    response,
                    error_message,
                    created_at
                ) VALUES (%s, %s, %s, %s, %s, %s, %s)
            """, (
                None,
                'location_ruangan',
                'failed',
                json.dumps(payload),
                json.dumps({"raw": res.text}),
                res.text,
                datetime.now()
            ))

            conn.commit()
            cur.close()
            conn.close()

            return False, res.text

        result = res.json()
        location_id = result.get("id")

        if not location_id:
            return False, "Location ID tidak ditemukan"

        # =========================
        # UPDATE DB
        # =========================
        cur.execute("""
            UPDATE ruangan_mst
            SET satusehat_id = %s
            WHERE ruangan_id = %s
        """, (location_id, ruangan_id))

        # =========================
        # LOG SUCCESS
        # =========================
        cur.execute("""
            INSERT INTO satusehat_log (
                kunjungan_id,
                jenis_data,
                status,
                satusehat_id,
                request_payload,
                response,
                created_at
            ) VALUES (%s, %s, %s, %s, %s, %s, %s)
        """, (
            None,
            'location_ruangan',
            'success',
            location_id,
            json.dumps(payload),
            json.dumps(result),
            datetime.now()
        ))

        conn.commit()
        cur.close()
        conn.close()

        print("=== SUCCESS CREATE LOCATION RUANGAN ===")

        return True, {"location_id": location_id}

    except Exception as e:
        print("ERROR:", str(e))

        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            INSERT INTO satusehat_log (
                kunjungan_id,
                jenis_data,
                status,
                response,
                error_message,
                created_at
            ) VALUES (%s, %s, %s, %s, %s, %s)
        """, (
            None,
            'location_ruangan',
            'failed',
            json.dumps({"error": str(e)}),
            str(e),
            datetime.now()
        ))

        conn.commit()
        cur.close()
        conn.close()

        return False, str(e)

# =========================
# BLUEPRINT
# =========================
create_org_ruangan_api = Blueprint(
    "create_org_ruangan_api",
    __name__,
    url_prefix="/api/satu-sehat/organization-ruangan"
)


@create_org_ruangan_api.route("/create/<int:ruangan_id>", methods=["POST"])
def api_create_org_ruangan(ruangan_id):

    success, result = create_org_ruangan(ruangan_id)

    if not success:
        return jsonify({
            "success": False,
            "message": result
        }), 500

    return jsonify({
        "success": True,
        "data": result
    })