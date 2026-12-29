# ==========================================================
# routes/api/satu_sehat/medicationdispense_satusehat.py
# MedicationDispense → SATUSEHAT
# SOURCE: obat_penjualan_detail (HASIL FARMASI)
# ==========================================================

import requests
from datetime import datetime, timezone
from decimal import Decimal

from extensions.db import get_db
from routes.api.satu_sehat.oauth_satusehat import (
    get_headers,
    get_satusehat_config
)
from routes.api.satu_sehat.medication_satusehat import (
    ensure_medication_satusehat_exists
)


# ==========================================================
# JSON SAFE
# ==========================================================
def json_safe(data):
    if isinstance(data, Decimal):
        return float(data)
    if isinstance(data, dict):
        return {k: json_safe(v) for k, v in data.items()}
    if isinstance(data, list):
        return [json_safe(v) for v in data]
    return data


# ==========================================================
# BUILD PAYLOAD MEDICATION DISPENSE
# ==========================================================
def create_medication_dispense_payload(
    org_id,
    patient_id,
    patient_name,
    encounter_id,
    practitioner_id,
    practitioner_name,
    location_id,
    location_name,
    med,
    penjualan_id
):
    now = datetime.now(timezone.utc).isoformat()

    return {
        "resourceType": "MedicationDispense",

        "identifier": [
            {
                "system": f"http://sys-ids.kemkes.go.id/prescription/{org_id}",
                "use": "official",
                "value": f"DISP-{penjualan_id}"
            },
            {
                "system": f"http://sys-ids.kemkes.go.id/prescription-item/{org_id}",
                "use": "official",
                "value": f"DISP-{penjualan_id}-{med['obat_id']}"
            }
        ],

        "status": "completed",

        "category": {
            "coding": [
                {
                    "system": "http://terminology.hl7.org/fhir/CodeSystem/medicationdispense-category",
                    "code": "outpatient",
                    "display": "Outpatient"
                }
            ]
        },

        "medicationReference": {
            "reference": f"Medication/{med['satusehat_med_id']}",
            "display": med["medication_name"]
        },

        "subject": {
            "reference": f"Patient/{patient_id}",
            "display": patient_name
        },

        "context": {
            "reference": f"Encounter/{encounter_id}"
        },

        "performer": [
            {
                "actor": {
                    "reference": f"Practitioner/{practitioner_id}",
                    "display": practitioner_name
                }
            }
        ],

        "location": {
            "reference": f"Location/{location_id}",
            "display": location_name
        },

        # OPTIONAL → isi kalau ada relasi ke request
        "authorizingPrescription": [
            {
                "reference": f"MedicationRequest/{med.get('request_id')}"
            }
        ] if med.get("request_id") else [],

        "quantity": {
            "value": med["qty"],
            "unit": "TAB",
            "system": "http://terminology.hl7.org/CodeSystem/v3-orderableDrugForm",
            "code": "TAB"
        },

        "whenPrepared": now,
        "whenHandedOver": now,

        "dosageInstruction": [
            {
                "text": med["signa"] or "-"
            }
        ]
    }


# ==========================================================
# POST DISPENSE
# ==========================================================
def post_medication_dispense(payload):
    cfg = get_satusehat_config()
    url = f"{cfg['fhir_base_url']}/MedicationDispense"
    headers = get_headers()

    payload = json_safe(payload)

    resp = requests.post(url, json=payload, headers=headers)

    print("=== POST MEDICATION DISPENSE ===")
    print("STATUS:", resp.status_code)
    print("RESP  :", resp.text)

    if resp.status_code not in (200, 201):
        return False, resp.text

    return True, resp.json().get("id")

# ==========================================================
# MAIN FUNCTION (FINAL - FIX LOCATION + VALID RESULT)
# ==========================================================
def send_medication_dispense(obat_penjualan_id):

    cfg = get_satusehat_config()
    org_id = cfg["organization_id"]

    conn = get_db()
    cur = conn.cursor()

    try:
        # ===============================
        # HEADER + LOCATION (FIXED)
        # ===============================
        cur.execute("""
            SELECT
                t.obat_penjualan_id,
                kt.satusehat_encounter_id,
                p.satusehat_id,
                p.nama_lengkap,
                d.satusehat_id,
                d.nama_dokter,
                r.satusehat_id,
                r.ruangan_nama
            FROM obat_penjualan_trx t
            JOIN eresep_trx e ON e.eresep_id = t.eresep_id
            JOIN kunjungan_trx kt ON kt.kunjungan_id = e.kunjungan_id
            JOIN pasien_mst p ON p.pasien_id = e.pasien_id
            JOIN dokter_mst d ON d.dokter_id = e.dokter_id
            LEFT JOIN ruangan_mst r ON r.ruangan_id = kt.ruangan_id   -- 🔥 FIX DI SINI
            WHERE t.obat_penjualan_id = %s
        """, (obat_penjualan_id,))

        header = cur.fetchone()

        if not header:
            return False, "Data tidak ditemukan"

        (
            penjualan_id,
            encounter_id,
            patient_id,
            patient_name,
            practitioner_id,
            practitioner_name,
            location_id,
            location_name
        ) = header

        # ===============================
        # VALIDASI LOCATION
        # ===============================
        if not location_id:
            location_id = cfg.get("location_id")  # fallback

        if not location_id:
            return False, "Location SATUSEHAT belum diset"

        if not location_name:
            return False, "Nama ruangan kosong"

        # ===============================
        # DETAIL
        # ===============================
        cur.execute("""
            SELECT
                d.obat_penjualan_detail_id,
                d.obat_id,
                o.nama_obat,
                d.qty_dilayani,
                d.signa,
                ed.satusehat_medication_request_id
            FROM obat_penjualan_detail d
            LEFT JOIN eresep_detail ed 
                ON ed.detail_id = d.eresep_detail_id
            JOIN obat_mst o ON o.obat_id = d.obat_id
            WHERE d.obat_penjualan_id = %s
        """, (obat_penjualan_id,))

        rows = cur.fetchall()

        total = 0
        success = 0
        failed = 0
        detail = []

        for row in rows:
            detail_id, obat_id, nama_obat, qty, signa, request_id = row

            total += 1

            # ===============================
            # MEDICATION MASTER
            # ===============================
            ok_med, satusehat_med_id = ensure_medication_satusehat_exists(obat_id)

            if not ok_med:
                failed += 1
                detail.append({
                    "status": "failed",
                    "error": satusehat_med_id
                })
                continue

            med = {
                "obat_id": obat_id,
                "medication_name": nama_obat,
                "satusehat_med_id": satusehat_med_id,
                "qty": float(qty),
                "signa": signa,
                "request_id": request_id
            }

            payload = create_medication_dispense_payload(
                org_id,
                patient_id,
                patient_name,
                encounter_id,
                practitioner_id,
                practitioner_name,
                location_id,
                location_name,
                med,
                penjualan_id
            )

            # DEBUG (optional tapi penting)
            print("ENC:", encounter_id)
            print("LOC:", location_id)

            ok, result = post_medication_dispense(payload)

            if not ok:
                failed += 1
                detail.append({
                    "status": "failed",
                    "payload": payload,
                    "response": result
                })
                continue

            success += 1

            # ===============================
            # SIMPAN ID SATUSEHAT
            # ===============================
            cur.execute("""
                UPDATE obat_penjualan_detail
                SET satusehat_dispense_id = %s
                WHERE obat_penjualan_detail_id = %s
            """, (result, detail_id))

            conn.commit()

            detail.append({
                "status": "success",
                "satusehat_id": result
            })

        # ===============================
        # FINAL RESULT (FIXED)
        # ===============================
        final_ok = success > 0

        return final_ok, {
            "total": total,
            "success": success,
            "failed": failed,
            "detail": detail
        }

    except Exception as e:
        return False, str(e)

    finally:
        cur.close()
        conn.close()