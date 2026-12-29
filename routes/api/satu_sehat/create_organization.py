from flask import Blueprint, jsonify
import requests
from extensions.db import get_db
from routes.api.satu_sehat.oauth_satusehat import get_headers, get_satusehat_config
# ==========================================================
# FUNCTION: CREATE ORGANIZATION KE SATUSEHAT
# ==========================================================
def create_organization_satusehat():

    try:
        # =========================
        # 1. ambil config SATUSEHAT
        # =========================
        cfg = get_satusehat_config()

        if not cfg:
            return False, "Config SATUSEHAT tidak ditemukan"

        parent_org_id = cfg.get("organization_id")

        if not parent_org_id:
            return False, "Organization ID (parent) belum diset di config_satusehat"

        # =========================
        # 2. ambil profil + wilayah
        # =========================
        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT 
                p.profil_rs_id,
                p.nama_rs,
                p.kode_rs,
                p.alamat,
                p.no_telp,
                p.email,

                k.kode_kelurahan,
                kc.kode_kecamatan,
                kb.kode_kota,
                kb.nama_kotakabupaten,
                pv.kode_provinsi,
                k.kode_pos

            FROM profil_rs p
            LEFT JOIN kelurahan_mst k ON p.kelurahan_id = k.kelurahan_id
            LEFT JOIN kecamatan_mst kc ON k.kecamatan_id = kc.kecamatan_id
            LEFT JOIN kotakabupaten_mst kb ON kc.kotakabupaten_id = kb.kotakabupaten_id
            LEFT JOIN provinsi_mst pv ON kb.provinsi_id = pv.provinsi_id
            LIMIT 1
        """)

        row = cur.fetchone()
        cur.close()
        conn.close()

        if not row:
            return False, "Profil RS tidak ditemukan"

        (
            profil_id,
            nama_rs,
            kode_rs,
            alamat,
            no_telp,
            email,
            kode_kelurahan,
            kode_kecamatan,
            kode_kota,
            nama_kota,
            kode_provinsi,
            kode_pos
        ) = row

        # =========================
        # 🔥 3. GABUNG KODE WILAYAH (FIX UTAMA)
        # =========================
        kode_provinsi = str(kode_provinsi)
        kode_kota = str(kode_kota)
        kode_kecamatan = str(kode_kecamatan)
        kode_kelurahan = str(kode_kelurahan)

        city_code = kode_provinsi + kode_kota
        district_code = city_code + kode_kecamatan
        village_code = district_code + kode_kelurahan

        # =========================
        # 4. payload SATUSEHAT
        # =========================
        payload = {
            "resourceType": "Organization",
            "active": True,

            "identifier": [{
                "use": "official",
                "system": f"http://sys-ids.kemkes.go.id/organization/{parent_org_id}",
                "value": nama_rs
            }],

            "type": [{
                "coding": [{
                    "system": "http://terminology.hl7.org/CodeSystem/organization-type",
                    "code": "dept",
                    "display": "Hospital Department"
                }]
            }],

            "name": nama_rs,

            "telecom": [],

            "address": [{
                "use": "work",
                "type": "both",
                "line": [alamat],
                "city": nama_kota if nama_kota else "",
                "postalCode": kode_pos if kode_pos else "",
                "country": "ID",

                "extension": [{
                    "url": "https://fhir.kemkes.go.id/r4/StructureDefinition/administrativeCode",
                    "extension": [
                        {"url": "province", "valueCode": kode_provinsi},
                        {"url": "city", "valueCode": city_code},
                        {"url": "district", "valueCode": district_code},
                        {"url": "village", "valueCode": village_code}
                    ]
                }]
            }],

            "partOf": {
                "reference": f"Organization/{parent_org_id}"
            }
        }

        # =========================
        # 5. telecom
        # =========================
        if no_telp:
            payload["telecom"].append({
                "system": "phone",
                "value": no_telp,
                "use": "work"
            })

        if email:
            payload["telecom"].append({
                "system": "email",
                "value": email,
                "use": "work"
            })

        # =========================
        # 6. HIT API
        # =========================
        url = f"{cfg['fhir_base_url']}/Organization"
        headers = get_headers()

        response = requests.post(url, json=payload, headers=headers)

        print("=== CREATE ORGANIZATION SATUSEHAT ===")
        print("URL:", url)
        print("PAYLOAD:", payload)
        print("STATUS:", response.status_code)
        print("RESP:", response.text)

        if response.status_code not in (200, 201):
            return False, response.text

        result = response.json()

        org_id = result.get("id")
        version_id = result.get("meta", {}).get("versionId")

        # =========================
        # 7. simpan ke DB
        # =========================
        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            UPDATE profil_rs
            SET
                satusehat_organization_id = %s,
                satusehat_version_id = %s
            WHERE profil_rs_id = %s
        """, (org_id, version_id, profil_id))

        conn.commit()
        cur.close()
        conn.close()

        return True, {
            "organization_id": org_id,
            "version_id": version_id
        }

    except Exception as e:
        print("ERROR CREATE ORG:", str(e))
        return False, str(e)

# ==========================================================
# BLUEPRINT
# ==========================================================
create_organization_api = Blueprint(
    "create_organization_api",
    __name__,
    url_prefix="/api/satu-sehat/organization"
)


# ==========================================================
# ENDPOINT
# ==========================================================
@create_organization_api.route("/create", methods=["POST"])
def api_create_organization():

    success, result = create_organization_satusehat()

    if not success:
        return jsonify({
            "success": False,
            "message": result
        }), 500

    return jsonify({
        "success": True,
        "data": result
    })