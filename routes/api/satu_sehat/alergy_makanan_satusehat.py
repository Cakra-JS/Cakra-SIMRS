# ==========================================================
# routes/api/satu_sehat/alergy_makanan_satusehat.py
# ==========================================================

import requests
from datetime import datetime, timezone

from extensions.db import get_db
from routes.api.satu_sehat.oauth_satusehat import (
    get_headers,
    get_satusehat_config
)


# ==========================================================
# BUILD PAYLOAD ALLERGY - MAKANAN
# ==========================================================
def create_allergy_makanan_payload(
    patient_id,
    patient_name,
    encounter_id,
    practitioner_id,
    practitioner_name,
    alergi_text,
    recorded_time
):
    return {
        "resourceType": "AllergyIntolerance",

        "clinicalStatus": {
            "coding": [{
                "system": "http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical",
                "code": "active",
                "display": "Active"
            }]
        },

        "verificationStatus": {
            "coding": [{
                "system": "http://terminology.hl7.org/CodeSystem/allergyintolerance-verification",
                "code": "confirmed",
                "display": "Confirmed"
            }]
        },

        "category": ["food"],

        "code": {
            "coding": [{
                "system": "http://snomed.info/sct",
                "code": "235719002",  # general food allergy
                "display": "Food allergy"
            }],
            "text": alergi_text
        },

        "patient": {
            "reference": f"Patient/{patient_id}",
            "display": patient_name
        },

        "encounter": {
            "reference": f"Encounter/{encounter_id}"
        },

        "recordedDate": recorded_time,

        "recorder": {
            "reference": f"Practitioner/{practitioner_id}",
            "display": practitioner_name
        },

        "note": [{
            "text": alergi_text
        }]
    }


# ==========================================================
# POST ALLERGY KE SATUSEHAT
# ==========================================================
def post_allergy_makanan_to_satusehat(payload):
    cfg = get_satusehat_config()
    url = f"{cfg['fhir_base_url']}/AllergyIntolerance"
    headers = get_headers()

    resp = requests.post(url, json=payload, headers=headers)

    print("=== POST ALLERGY MAKANAN ===")
    print("URL    :", url)
    print("STATUS :", resp.status_code)
    print("RESP   :", resp.text)

    if resp.status_code not in (200, 201):
        return False, resp.text

    return True, resp.json().get("id")


# ==========================================================
# MAIN FUNCTION
# ==========================================================
def send_allergy_makanan_from_db(soap_id):
    """
    RULE:
    - kirim hanya jika:
        - encounter ada
        - alergi_makanan tidak kosong
        - belum pernah dikirim
    """

    conn = get_db()
    cur = conn.cursor()

    try:
        # ======================================================
        # AMBIL DATA
        # ======================================================
        cur.execute("""
            SELECT
                sa.alergi_makanan,
                sa.satusehat_allergy_makanan_id,

                kt.satusehat_encounter_id,

                p.satusehat_id      AS patient_satusehat_id,
                p.nama_lengkap     AS patient_name,

                d.satusehat_id     AS practitioner_satusehat_id,
                d.nama_dokter      AS practitioner_name

            FROM soap_anamnesa_trx sa
            JOIN soap_trx s       ON s.soap_id = sa.soap_id
            JOIN kunjungan_trx kt ON kt.kunjungan_id = s.kunjungan_id
            JOIN pasien_mst p     ON p.pasien_id = kt.pasien_id
            JOIN dokter_mst d     ON d.dokter_id = s.dokter_id
            WHERE sa.soap_id = %s
            LIMIT 1
        """, (soap_id,))

        row = cur.fetchone()

        if not row:
            return False, {
                "error": "Data alergi makanan tidak ditemukan",
                "payload": None
            }

        (
            alergi_makanan,
            satusehat_allergy_id,
            encounter_id,
            patient_id,
            patient_name,
            practitioner_id,
            practitioner_name
        ) = row

        # ======================================================
        # VALIDASI
        # ======================================================
        if not encounter_id:
            return False, {"error": "Encounter belum ada", "payload": None}

        if not alergi_makanan:
            return False, {"error": "Alergi makanan kosong", "payload": None}

        if satusehat_allergy_id:
            return True, {
                "id": satusehat_allergy_id,
                "payload": None,
                "message": "Sudah pernah dikirim"
            }

        if not patient_id or not practitioner_id:
            return False, {"error": "Patient/Practitioner belum mapping", "payload": None}

        # ======================================================
        # BUILD PAYLOAD
        # ======================================================
        recorded_time = datetime.now(timezone.utc).isoformat()

        payload = create_allergy_makanan_payload(
            patient_id,
            patient_name,
            encounter_id,
            practitioner_id,
            practitioner_name,
            alergi_makanan,
            recorded_time
        )

        # ======================================================
        # KIRIM
        # ======================================================
        ok, result = post_allergy_makanan_to_satusehat(payload)

        if not ok:
            return False, {
                "error": result,
                "payload": payload
            }

        allergy_id = result

        # ======================================================
        # SIMPAN ID
        # ======================================================
        cur.execute("""
            UPDATE soap_anamnesa_trx
            SET satusehat_allergy_makanan_id = %s
            WHERE soap_id = %s
        """, (allergy_id, soap_id))

        conn.commit()

        return True, {
            "id": allergy_id,
            "payload": payload
        }

    except Exception as e:
        return False, {
            "error": str(e),
            "payload": None
        }

    finally:
        cur.close()
        conn.close()