# ==========================================================
# routes/api/satu_sehat/condition_keluhan_utama_satusehat.py
# FINAL - SERAGAM DENGAN ENCOUNTER
# ==========================================================

import requests
from datetime import datetime, timezone

from extensions.db import get_db
from routes.api.satu_sehat.oauth_satusehat import (
    get_headers,
    get_satusehat_config
)


# ==========================================================
# BUILD PAYLOAD CONDITION - KELUHAN UTAMA
# ==========================================================
def create_condition_keluhan_payload(
    patient_id,
    patient_name,
    encounter_id,
    practitioner_id,
    practitioner_name,
    keluhan_text,
    recorded_time
):
    return {
        "resourceType": "Condition",

        "clinicalStatus": {
            "coding": [
                {
                    "system": "http://terminology.hl7.org/CodeSystem/condition-clinical",
                    "code": "active",
                    "display": "Active"
                }
            ]
        },

        "category": [
            {
                "coding": [
                    {
                        "system": "http://terminology.kemkes.go.id",
                        "code": "chief-complaint",
                        "display": "Chief Complaint"
                    }
                ]
            }
        ],

        "code": {
            "coding": [
                {
                    # Placeholder SNOMED utk keluhan bebas
                    "system": "http://snomed.info/sct",
                    "code": "404684003",
                    "display": "Clinical finding"
                }
            ],
            "text": keluhan_text
        },

        "subject": {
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

        "note": [
            {
                "text": keluhan_text
            }
        ]
    }


# ==========================================================
# POST CONDITION KE SATUSEHAT
# ==========================================================
def post_condition_to_satusehat(payload):
    cfg = get_satusehat_config()
    url = f"{cfg['fhir_base_url']}/Condition"
    headers = get_headers()

    resp = requests.post(url, json=payload, headers=headers)

    print("=== POST CONDITION - KELUHAN UTAMA ===")
    print("URL    :", url)
    print("STATUS :", resp.status_code)
    print("RESP   :", resp.text)

    if resp.status_code not in (200, 201):
        return False, resp.text

    return True, resp.json().get("id")


def send_condition_keluhan_utama_from_db(soap_id):
    """
    RULE:
    - kirim hanya jika:
        - kunjungan_trx.satusehat_encounter_id NOT NULL
        - anamnesa NOT EMPTY
        - soap_anamnesa_trx.satusehat_condition_id IS NULL
    """

    from datetime import datetime, timezone

    conn = get_db()
    cur = conn.cursor()

    try:
        # ======================================================
        # AMBIL DATA DARI DATABASE
        # ======================================================
        cur.execute("""
            SELECT
                sa.anamnesa,
                sa.satusehat_condition_id,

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
                "error": "Data SOAP / Anamnesa tidak ditemukan",
                "payload": None
            }

        (
            anamnesa,
            satusehat_condition_id,
            satusehat_encounter_id,
            patient_satusehat_id,
            patient_name,
            practitioner_satusehat_id,
            practitioner_name
        ) = row

        # ======================================================
        # VALIDASI RULE
        # ======================================================
        if not satusehat_encounter_id:
            return False, {
                "error": "Encounter SATUSEHAT belum tersedia",
                "payload": None
            }

        if not anamnesa:
            return False, {
                "error": "Keluhan utama kosong",
                "payload": None
            }

        if satusehat_condition_id:
            return True, {
                "id": satusehat_condition_id,
                "payload": None,
                "message": "Condition sudah pernah dikirim"
            }

        if not patient_satusehat_id or not practitioner_satusehat_id:
            return False, {
                "error": "Patient / Practitioner SATUSEHAT ID belum ada",
                "payload": None
            }

        # ======================================================
        # BUILD PAYLOAD
        # ======================================================
        recorded_time = datetime.now(timezone.utc).isoformat()

        payload = create_condition_keluhan_payload(
            patient_id=patient_satusehat_id,
            patient_name=patient_name,
            encounter_id=satusehat_encounter_id,
            practitioner_id=practitioner_satusehat_id,
            practitioner_name=practitioner_name,
            keluhan_text=anamnesa,
            recorded_time=recorded_time
        )

        # ======================================================
        # KIRIM KE SATUSEHAT
        # ======================================================
        ok, result = post_condition_to_satusehat(payload)

        if not ok:
            return False, {
                "error": result,
                "payload": payload
            }

        condition_id = result

        # ======================================================
        # SIMPAN CONDITION ID KE DB
        # ======================================================
        cur.execute("""
            UPDATE soap_anamnesa_trx
            SET satusehat_condition_id = %s
            WHERE soap_id = %s
        """, (condition_id, soap_id))

        conn.commit()

        return True, {
            "id": condition_id,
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