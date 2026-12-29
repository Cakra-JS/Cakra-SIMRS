# ==========================================================
# SERVICE REQUEST SATUSEHAT (LAB ORDER)
# ==========================================================

import requests
from datetime import datetime, timezone

from flask import Blueprint, jsonify

from extensions.db import get_db
from routes.api.satu_sehat.oauth_satusehat import (
    get_headers,
    get_satusehat_config
)

servicerequest_satusehat_api = Blueprint(
    "servicerequest_satusehat_api", __name__
)


# ==========================================================
# BUILD PAYLOAD
# ==========================================================
def create_service_request_payload(
    patient_id,
    encounter_id,
    practitioner_id,
    practitioner_name,
    organization_id,
    loinc_code,
    loinc_display,
    pemeriksaan_nama
):
    now = datetime.now(timezone.utc).isoformat()

    return {
        "resourceType": "ServiceRequest",
        "status": "active",
        "intent": "original-order",
        "priority": "routine",

        "category": [
            {
                "coding": [
                    {
                        "system": "http://snomed.info/sct",
                        "code": "108252007",
                        "display": "Laboratory procedure"
                    }
                ]
            }
        ],

        "code": {
            "coding": [
                {
                    "system": "http://loinc.org",
                    "code": loinc_code,
                    "display": loinc_display
                }
            ],
            "text": pemeriksaan_nama
        },

        "subject": {
            "reference": f"Patient/{patient_id}"
        },

        "encounter": {
            "reference": f"Encounter/{encounter_id}"
        },

        "occurrenceDateTime": now,
        "authoredOn": now,

        "requester": {
            "reference": f"Practitioner/{practitioner_id}",
            "display": practitioner_name
        },

        "performer": [
            {
                "reference": f"Organization/{organization_id}"
            }
        ]
    }


# ==========================================================
# POST KE SATUSEHAT
# ==========================================================
def post_service_request(payload):
    cfg = get_satusehat_config()
    url = f"{cfg['fhir_base_url']}/ServiceRequest"
    headers = get_headers()

    resp = requests.post(url, json=payload, headers=headers)

    print("=== SERVICE REQUEST ===")
    print("STATUS :", resp.status_code)
    print("RESP   :", resp.text)

    if resp.status_code not in (200, 201):
        return False, resp.text

    return True, resp.json().get("id")

# ==========================================================
# CORE FUNCTION (LOOP DETAIL)
# ==========================================================
def send_service_request_from_order(lab_order_id):

    conn = get_db()
    cur = conn.cursor()

    results = []

    try:
        # 🔥 TAMBAHAN (AMBIL ORG DARI CONFIG)
        cfg = get_satusehat_config()
        organization_id_cfg = cfg.get("organization_id")

        # ======================================================
        # AMBIL SEMUA DETAIL (TIDAK DIUBAH)
        # ======================================================
        cur.execute("""
            SELECT
                lod.lab_order_detail_id,
                lod.satusehat_service_request_id,

                lp.nama_pemeriksaan,
                lp.loinc_code,
                lp.loinc_display,

                kt.satusehat_encounter_id,

                p.satusehat_id AS patient_id,
                d.satusehat_id AS practitioner_id,
                d.nama_dokter,

                r.satusehat_id AS organization_id

            FROM lab_order_trx lo
            JOIN lab_order_detail lod ON lod.lab_order_id = lo.lab_order_id
            JOIN lab_pemeriksaan_mst lp ON lp.lab_pemeriksaan_id = lod.pemeriksaan_lab_id
            JOIN kunjungan_trx kt ON kt.kunjungan_id = lo.kunjungan_id
            JOIN pasien_mst p ON p.pasien_id = kt.pasien_id
            JOIN dokter_mst d ON d.dokter_id = lo.dokter_id
            JOIN ruangan_mst r ON r.ruangan_id = lo.ruangan_tujuan_id

            WHERE lo.lab_order_id = %s
        """, (lab_order_id,))

        rows = cur.fetchall()

        if not rows:
            return False, {"error": "Order tidak ditemukan"}

        for row in rows:

            (
                detail_id,
                existing_sr_id,
                nama_pemeriksaan,
                loinc_code,
                loinc_display,
                encounter_id,
                patient_id,
                practitioner_id,
                practitioner_name,
                organization_id_db
            ) = row

            print("===================================")
            print("DETAIL:", detail_id)
            print("EXISTING SR:", existing_sr_id)

            # ================= VALIDASI =================
            if not encounter_id:
                print(f"[SKIP] detail {detail_id} - encounter kosong")
                results.append({
                    "detail_id": detail_id,
                    "status": "FAILED",
                    "error": "Encounter belum ada"
                })
                continue

            if not patient_id or not practitioner_id:
                print(f"[SKIP] detail {detail_id} - patient/practitioner kosong")
                results.append({
                    "detail_id": detail_id,
                    "status": "FAILED",
                    "error": "Patient/Practitioner belum ada"
                })
                continue

            if not loinc_code:
                print(f"[SKIP] detail {detail_id} - loinc kosong")
                results.append({
                    "detail_id": detail_id,
                    "status": "FAILED",
                    "error": "LOINC belum diset"
                })
                continue

            # 🔥 FIX INTI DI SINI
            # PRIORITAS: config → fallback DB (biar tidak merusak flow lama)
            organization_id = organization_id_cfg or organization_id_db

            if not organization_id:
                print(f"[SKIP] detail {detail_id} - organization kosong")
                results.append({
                    "detail_id": detail_id,
                    "status": "FAILED",
                    "error": "Organization belum diset"
                })
                continue

            # ================= INFO =================
            if existing_sr_id:
                print(f"[INFO] detail {detail_id} sudah punya SR ID → kirim ulang")

            # ================= BUILD =================
            payload = create_service_request_payload(
                patient_id,
                encounter_id,
                practitioner_id,
                practitioner_name,
                organization_id,  # 🔥 sudah aman
                loinc_code,
                loinc_display,
                nama_pemeriksaan
            )

            # ================= POST =================
            ok, res = post_service_request(payload)

            if not ok:
                print(f"[ERROR] detail {detail_id} gagal kirim")
                results.append({
                    "detail_id": detail_id,
                    "status": "FAILED",
                    "error": res
                })
                continue

            service_request_id = res

            # ================= UPDATE =================
            cur.execute("""
                UPDATE lab_order_detail
                SET satusehat_service_request_id = %s,
                    satusehat_status = 'SENT'
                WHERE lab_order_detail_id = %s
            """, (service_request_id, detail_id))

            print(f"[SUCCESS] detail {detail_id} → SR ID {service_request_id}")

            results.append({
                "detail_id": detail_id,
                "status": "SUCCESS",
                "service_request_id": service_request_id
            })

        conn.commit()

        return True, results

    except Exception as e:
        return False, {"error": str(e)}

    finally:
        cur.close()
        conn.close()

# ==========================================================
# API
# ==========================================================
@servicerequest_satusehat_api.route(
    "/api/satusehat/service-request/<int:lab_order_id>",
    methods=["POST"]
)
def kirim_service_request(lab_order_id):

    ok, result = send_service_request_from_order(lab_order_id)

    if not ok:
        return jsonify({
            "success": False,
            "error": result
        }), 400

    return jsonify({
        "success": True,
        "data": result
    })