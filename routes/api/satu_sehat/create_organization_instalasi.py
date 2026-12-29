from flask import Blueprint, jsonify
import requests
from extensions.db import get_db
from routes.api.satu_sehat.oauth_satusehat import get_headers, get_satusehat_config

def create_location_instalasi(instalasi_id):
    import json
    from datetime import datetime

    try:
        print("=== START CREATE INSTALASI (LOCATION) ===")

        if not instalasi_id:
            return False, "instalasi_id kosong"

        cfg = get_satusehat_config()
        if not cfg:
            return False, "Config SATUSEHAT tidak ditemukan"

        conn = get_db()
        cur = conn.cursor()

        # =========================
        # CEK SUDAH ADA BELUM
        # =========================
        cur.execute("""
            SELECT satusehat_organization_id
            FROM instalasi_mst
            WHERE instalasi_id = %s
        """, (instalasi_id,))
        existing = cur.fetchone()

        if existing and existing[0]:
            return True, {
                "location_id": existing[0],
                "message": "Sudah pernah dibuat"
            }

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
        # AMBIL DATA INSTALASI
        # =========================
        cur.execute("""
            SELECT instalasi_id, instalasi_nama
            FROM instalasi_mst
            WHERE instalasi_id = %s
        """, (instalasi_id,))

        row = cur.fetchone()

        if not row:
            return False, "Instalasi tidak ditemukan"

        instalasi_id, instalasi_nama = row

        if not instalasi_nama:
            return False, "Nama instalasi kosong"

        # =========================
        # PAYLOAD
        # =========================
        payload = {
            "resourceType": "Location",
            "status": "active",
            "name": instalasi_nama,
            "mode": "instance",
            "physicalType": {
                "coding": [{
                    "system": "http://terminology.hl7.org/CodeSystem/location-physical-type",
                    "code": "bu",
                    "display": "Building"
                }]
            },
            "managingOrganization": {
                "reference": f"Organization/{org_rs}"
            }
        }

        url = f"{cfg['fhir_base_url']}/Location"
        headers = get_headers()

        print("URL:", url)
        print("PAYLOAD:", payload)

        res = requests.post(url, json=payload, headers=headers)

        print("STATUS:", res.status_code)
        print("RESP:", res.text)

        response_text = res.text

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
                'location_instalasi',
                'failed',
                json.dumps(payload),
                json.dumps({"raw": response_text}),
                response_text,
                datetime.now()
            ))

            conn.commit()

            return False, response_text

        result = res.json()
        location_id = result.get("id")

        if not location_id:
            return False, "Location ID tidak ditemukan"

        # =========================
        # UPDATE DB
        # =========================
        cur.execute("""
            UPDATE instalasi_mst
            SET satusehat_organization_id = %s
            WHERE instalasi_id = %s
        """, (location_id, instalasi_id))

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
            'location_instalasi',
            'success',
            location_id,
            json.dumps(payload),
            json.dumps(result),
            datetime.now()
        ))

        conn.commit()

        print("=== SUCCESS SIMPAN LOCATION ===")

        return True, {"location_id": location_id}

    except Exception as e:
        print("ERROR:", str(e))

        try:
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
                'location_instalasi',
                'failed',
                json.dumps({"error": str(e)}),
                str(e),
                datetime.now()
            ))
            conn.commit()
        except:
            pass

        return False, str(e)

    finally:
        try:
            cur.close()
            conn.close()
        except:
            pass


# =========================
# BLUEPRINT
# =========================
create_location_inst_api = Blueprint(
    "create_location_inst_api",
    __name__,
    url_prefix="/api/satu-sehat/location-instalasi"
)


@create_location_inst_api.route("/create/<int:instalasi_id>", methods=["POST"])
def api_create_location_instalasi(instalasi_id):

    success, result = create_location_instalasi(instalasi_id)

    if not success:
        return jsonify({
            "success": False,
            "message": result
        }), 500

    return jsonify({
        "success": True,
        "data": result
    })