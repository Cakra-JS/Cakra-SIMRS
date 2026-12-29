import requests
from datetime import datetime, timezone

from extensions.db import get_db
from routes.api.satu_sehat.oauth_satusehat import (
    get_headers,
    get_satusehat_config
)

# ==========================================================
# PAYLOAD BUILDER - CONDITION (ICD-10)
# ==========================================================
def create_condition_diagnosis_payload(
    patient_id,
    patient_name,
    encounter_id,
    practitioner_id,
    practitioner_name,
    icd10_code,
    icd10_name,
    is_primary,
    recorded_time
):
    return {
        "resourceType": "Condition",

        "clinicalStatus": {
            "coding": [{
                "system": "http://terminology.hl7.org/CodeSystem/condition-clinical",
                "code": "active",
                "display": "Active"
            }]
        },

        "category": [{
            "coding": [{
                "system": "http://terminology.hl7.org/CodeSystem/condition-category",
                "code": "encounter-diagnosis",
                "display": "Encounter Diagnosis"
            }]
        }],

        "code": {
            "coding": [{
                "system": "http://hl7.org/fhir/sid/icd-10",
                "code": icd10_code,
                "display": icd10_name
            }],
            "text": icd10_name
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

        "note": [{
            "text": "Diagnosis Utama" if is_primary else "Diagnosis Sekunder"
        }]
    }


# ==========================================================
# PAYLOAD BUILDER - PROCEDURE (ICD-9)
# ==========================================================
def create_procedure_icd9_payload(
    patient_id,
    patient_name,
    encounter_id,
    practitioner_id,
    practitioner_name,
    icd9_code,
    icd9_name,
    performed_time
):
    return {
        "resourceType": "Procedure",

        "status": "completed",

        "category": {
            "coding": [{
                "system": "http://snomed.info/sct",
                "code": "103693007",
                "display": "Diagnostic procedure"
            }]
        },

        "code": {
            "coding": [{
                "system": "http://hl7.org/fhir/sid/icd-9-cm",
                "code": icd9_code,
                "display": icd9_name
            }],
            "text": icd9_name
        },

        "subject": {
            "reference": f"Patient/{patient_id}",
            "display": patient_name
        },

        "encounter": {
            "reference": f"Encounter/{encounter_id}"
        },

        "performedDateTime": performed_time,

        "performer": [{
            "actor": {
                "reference": f"Practitioner/{practitioner_id}",
                "display": practitioner_name
            }
        }]
    }


# ==========================================================
# POST HELPERS
# ==========================================================
def post_condition_to_satusehat(payload):
    cfg = get_satusehat_config()
    url = f"{cfg['fhir_base_url']}/Condition"
    headers = get_headers()

    resp = requests.post(url, json=payload, headers=headers)

    print("=== POST CONDITION DIAGNOSIS ===")
    print("URL    :", url)
    print("STATUS :", resp.status_code)
    print("RESP   :", resp.text)

    if resp.status_code not in (200, 201):
        return False, resp.text

    return True, resp.json().get("id")


def post_procedure_to_satusehat(payload):
    cfg = get_satusehat_config()
    url = f"{cfg['fhir_base_url']}/Procedure"
    headers = get_headers()

    resp = requests.post(url, json=payload, headers=headers)

    print("=== POST PROCEDURE ICD-9 ===")
    print("URL    :", url)
    print("STATUS :", resp.status_code)
    print("RESP   :", resp.text)

    if resp.status_code not in (200, 201):
        return False, resp.text

    return True, resp.json().get("id")


# ==========================================================
# MAIN - ICD-10 → CONDITION
# ==========================================================
def send_diagnosis_icd10_from_db(soap_id):

    import json
    from datetime import datetime, timezone

    conn = get_db()
    cur = conn.cursor()

    results = []

    cur.execute("""
        SELECT
            d.id,
            d.satusehat_condition_id,
            d.diagnosa_utama,
            icd.diagnosa_x_kode,
            icd.diagnosa_x_nama,

            kt.kunjungan_id,
            kt.satusehat_encounter_id,

            p.pasien_id,
            p.satusehat_id,
            p.nama_lengkap,

            dr.satusehat_id,
            dr.nama_dokter

        FROM soap_diagnosa_icd10_trx d
        JOIN diagnosa_x_mst icd ON icd.diagnosa_x_id = d.diagnosa_x_id
        JOIN soap_trx s ON s.soap_id = d.soap_id
        JOIN kunjungan_trx kt ON kt.kunjungan_id = s.kunjungan_id
        JOIN pasien_mst p ON p.pasien_id = kt.pasien_id
        JOIN dokter_mst dr ON dr.dokter_id = s.dokter_id
        WHERE d.soap_id = %s
    """, (soap_id,))

    rows = cur.fetchall()

    if not rows:
        return True, {"total": 0, "success": 0, "failed": 0}

    for row in rows:
        (
            trx_id,
            existing_id,
            is_primary,
            icd_code,
            icd_name,
            kunjungan_id,
            encounter_id,
            pasien_id,
            patient_id,
            patient_name,
            practitioner_id,
            practitioner_name
        ) = row

        # =========================
        # SKIP TAPI TETAP CATAT
        # =========================
        if existing_id:
            results.append({
                "trx_id": trx_id,
                "status": "skip",
                "note": "already sent"
            })
            continue

        # =========================
        # VALIDASI
        # =========================
        if not encounter_id or not patient_id or not practitioner_id:

            error_msg = "Data SATUSEHAT belum lengkap"

            cur.execute("""
                INSERT INTO satusehat_log (
                    kunjungan_id,
                    pasien_id,
                    jenis_data,
                    status,
                    request_payload,
                    response,
                    error_message
                ) VALUES (%s,%s,%s,%s,%s,%s,%s)
            """, (
                kunjungan_id,
                pasien_id,
                'diagnosis_icd10',
                'failed',
                json.dumps({}),
                json.dumps({"error": error_msg}),
                error_msg
            ))

            conn.commit()

            results.append({
                "trx_id": trx_id,
                "status": "failed",
                "error": error_msg
            })

            continue

        # =========================
        # BUILD PAYLOAD
        # =========================
        payload = create_condition_diagnosis_payload(
            patient_id,
            patient_name,
            encounter_id,
            practitioner_id,
            practitioner_name,
            icd_code,
            icd_name,
            is_primary,
            datetime.now(timezone.utc).isoformat()
        )

        ok, result = post_condition_to_satusehat(payload)

        # =========================
        # LOG
        # =========================
        cur.execute("""
            INSERT INTO satusehat_log (
                kunjungan_id,
                pasien_id,
                jenis_data,
                status,
                satusehat_id,
                request_payload,
                response,
                error_message
            ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s)
        """, (
            kunjungan_id,
            pasien_id,
            'diagnosis_icd10',
            'success' if ok else 'failed',
            result if ok else None,
            json.dumps(payload),
            json.dumps({"raw": result}),
            None if ok else result
        ))

        if ok:
            cur.execute("""
                UPDATE soap_diagnosa_icd10_trx
                SET satusehat_condition_id = %s
                WHERE id = %s
            """, (result, trx_id))

            results.append({
                "trx_id": trx_id,
                "status": "success"
            })
        else:
            results.append({
                "trx_id": trx_id,
                "status": "failed",
                "error": result
            })

        conn.commit()

    cur.close()
    conn.close()

    return True, {
        "total": len(results),
        "success": len([r for r in results if r["status"] == "success"]),
        "failed": len([r for r in results if r["status"] == "failed"])
    }

# ==========================================================
# MAIN - ICD-9 → PROCEDURE
# ==========================================================
def send_procedure_icd9_from_db(soap_id):

    import json
    from datetime import datetime, timezone

    conn = get_db()
    cur = conn.cursor()

    results = []

    cur.execute("""
        SELECT
            d.id,
            d.satusehat_procedure_id,
            icd.diagnosa_ix_kode,
            icd.diagnosa_ix_nama,

            kt.kunjungan_id,
            kt.satusehat_encounter_id,

            p.pasien_id,
            p.satusehat_id,
            p.nama_lengkap,

            dr.satusehat_id,
            dr.nama_dokter

        FROM soap_diagnosa_icd9_trx d
        JOIN diagnosa_ix_mst icd ON icd.diagnosa_ix_id = d.diagnosa_ix_id
        JOIN soap_trx s ON s.soap_id = d.soap_id
        JOIN kunjungan_trx kt ON kt.kunjungan_id = s.kunjungan_id
        JOIN pasien_mst p ON p.pasien_id = kt.pasien_id
        JOIN dokter_mst dr ON dr.dokter_id = s.dokter_id
        WHERE d.soap_id = %s
    """, (soap_id,))

    rows = cur.fetchall()

    if not rows:
        return True, {"total": 0, "success": 0, "failed": 0}

    for row in rows:
        (
            trx_id,
            existing_id,
            icd_code,
            icd_name,
            kunjungan_id,
            encounter_id,
            pasien_id,
            patient_id,
            patient_name,
            practitioner_id,
            practitioner_name
        ) = row

        # skip kalau sudah pernah dikirim
        if existing_id:
            results.append({
                "trx_id": trx_id,
                "status": "skip",
                "note": "already sent"
            })
            continue

        # =========================
        # VALIDASI
        # =========================
        if not encounter_id or not patient_id or not practitioner_id:

            error_msg = "Data SATUSEHAT belum lengkap"

            cur.execute("""
                INSERT INTO satusehat_log (
                    kunjungan_id,
                    pasien_id,
                    jenis_data,
                    status,
                    request_payload,
                    response,
                    error_message
                ) VALUES (%s,%s,%s,%s,%s,%s,%s)
            """, (
                kunjungan_id,
                pasien_id,
                'procedure_icd9',
                'failed',
                json.dumps({}),
                json.dumps({"error": error_msg}),
                error_msg
            ))

            conn.commit()

            results.append({
                "trx_id": trx_id,
                "status": "failed",
                "error": error_msg
            })

            continue

        # =========================
        # BUILD PAYLOAD (FIXED)
        # =========================
        payload = {
            "resourceType": "Procedure",
            "status": "completed",

            "category": {
                "coding": [
                    {
                        "system": "http://snomed.info/sct",
                        "code": "103693007",
                        "display": "Diagnostic procedure"
                    }
                ],
                "text": "Diagnostic procedure"
            },

            "code": {
                "coding": [
                    {
                        "system": "http://hl7.org/fhir/sid/icd-9-cm",
                        "code": icd_code,
                        "display": icd_name
                    }
                ],
                "text": icd_name
            },

            "subject": {
                "reference": f"Patient/{patient_id}",
                "display": patient_name
            },

            "encounter": {
                "reference": f"Encounter/{encounter_id}"
            },

            # 🔥 FIX WAJIB
            "performedPeriod": {
                "start": datetime.now(timezone.utc).isoformat(),
                "end": datetime.now(timezone.utc).isoformat()
            },

            "performer": [
                {
                    "actor": {
                        "reference": f"Practitioner/{practitioner_id}",
                        "display": practitioner_name
                    }
                }
            ],

            # 🔥 TANPA HARDCODE ANEH
            "reasonCode": [
                {
                    "text": f"Procedure {icd_name}"
                }
            ],

            "note": [
                {
                    "text": f"Tindakan {icd_name}"
                }
            ]
        }

        # =========================
        # HIT API
        # =========================
        ok, result = post_procedure_to_satusehat(payload)

        # =========================
        # LOG (SAMA STRUKTUR ICD10)
        # =========================
        cur.execute("""
            INSERT INTO satusehat_log (
                kunjungan_id,
                pasien_id,
                jenis_data,
                status,
                satusehat_id,
                request_payload,
                response,
                error_message
            ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s)
        """, (
            kunjungan_id,
            pasien_id,
            'procedure_icd9',
            'success' if ok else 'failed',
            result if ok else None,
            json.dumps(payload),
            json.dumps({"raw": result}),
            None if ok else result
        ))

        if ok:
            cur.execute("""
                UPDATE soap_diagnosa_icd9_trx
                SET satusehat_procedure_id = %s
                WHERE id = %s
            """, (result, trx_id))

            results.append({
                "trx_id": trx_id,
                "status": "success"
            })
        else:
            results.append({
                "trx_id": trx_id,
                "status": "failed",
                "error": result
            })

        conn.commit()

    cur.close()
    conn.close()

    return True, {
        "total": len(results),
        "success": len([r for r in results if r["status"] == "success"]),
        "failed": len([r for r in results if r["status"] == "failed"])
    }