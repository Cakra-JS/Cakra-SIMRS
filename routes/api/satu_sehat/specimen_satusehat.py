# ==========================================================
# SPECIMEN SATUSEHAT
# ==========================================================

import requests
from datetime import datetime, timezone

from flask import Blueprint, jsonify

from extensions.db import get_db
from routes.api.satu_sehat.oauth_satusehat import (
    get_headers,
    get_satusehat_config
)

specimen_satusehat_api = Blueprint(
    "specimen_satusehat_api", __name__
)


# ==========================================================
# BUILD PAYLOAD (DINAMIS DARI DB)
# ==========================================================
def create_specimen_payload(
    patient_id,
    patient_name,
    org_id_config,          # 🔥 dari config (NUMERIC)
    organization_uuid,      # 🔥 dari ruangan_mst (UUID)
    service_request_id,
    specimen_code,
    specimen_display,
    method_code,
    method_display,
    specimen_text
):
    now = datetime.now(timezone.utc).isoformat()

    return {
        "resourceType": "Specimen",

        "identifier": [
            {
                # 🔥 FIX: pakai org_id dari config
                "system": f"http://sys-ids.kemkes.go.id/specimen/{org_id_config}",
                "value": f"SP-{int(datetime.now().timestamp())}",
                "assigner": {
                    # 🔥 FIX: pakai UUID organization
                    "reference": f"Organization/{organization_uuid}"
                }
            }
        ],

        "status": "available",

        "type": {
            "coding": [
                {
                    "system": "http://snomed.info/sct",
                    "code": specimen_code,
                    "display": specimen_display
                }
            ],
            "text": specimen_text
        },

        "collection": {
            "method": {
                "coding": [
                    {
                        "system": "http://snomed.info/sct",
                        "code": method_code,
                        "display": method_display
                    }
                ]
            },
            "collectedDateTime": now
        },

        "subject": {
            "reference": f"Patient/{patient_id}",
            "display": patient_name
        },

        "request": [
            {
                "reference": f"ServiceRequest/{service_request_id}"
            }
        ],

        "receivedTime": now
    }


# ==========================================================
# POST
# ==========================================================
def post_specimen(payload):
    cfg = get_satusehat_config()
    url = f"{cfg['fhir_base_url']}/Specimen"
    headers = get_headers()

    resp = requests.post(url, json=payload, headers=headers)

    print("=== SPECIMEN ===")
    print("STATUS :", resp.status_code)
    print("RESP   :", resp.text)

    if resp.status_code not in (200, 201):
        return False, resp.text

    return True, resp.json().get("id")


# ==========================================================
# CORE
# ==========================================================
def send_specimen_from_lab_kunjungan(lab_kunjungan_id):

    conn = get_db()
    cur = conn.cursor()

    results = []

    try:
        # 🔥 ambil config dulu
        cfg = get_satusehat_config()
        org_id_config = cfg["organization_id"]

        # ================= AMBIL SEMUA DETAIL =================
        cur.execute("""
            SELECT
                lkd.lab_kunjungan_detail_id,
                lkd.satusehat_specimen_id,

                lod.satusehat_service_request_id,

                p.satusehat_id AS patient_id,
                p.nama_lengkap,

                r.satusehat_id AS organization_uuid,

                lp.nama_pemeriksaan,
                lp.specimen_code,
                lp.specimen_display,
                lp.method_code,
                lp.method_display

            FROM lab_kunjungan_detail lkd
            JOIN lab_kunjungan_trx lk ON lk.lab_kunjungan_id = lkd.lab_kunjungan_id
            JOIN lab_order_trx lo ON lo.lab_order_id = lk.lab_order_id
            JOIN lab_order_detail lod 
                ON lod.lab_order_id = lo.lab_order_id
                AND lod.pemeriksaan_lab_id = lkd.lab_pemeriksaan_id

            JOIN lab_pemeriksaan_mst lp 
                ON lp.lab_pemeriksaan_id = lkd.lab_pemeriksaan_id

            JOIN kunjungan_trx kt ON kt.kunjungan_id = lo.kunjungan_id
            JOIN pasien_mst p ON p.pasien_id = kt.pasien_id
            JOIN ruangan_mst r ON r.ruangan_id = lo.ruangan_tujuan_id

            WHERE lkd.lab_kunjungan_id = %s
        """, (lab_kunjungan_id,))

        rows = cur.fetchall()

        if not rows:
            return False, {"error": "Detail tidak ditemukan"}

        for row in rows:

            (
                detail_id,
                existing_specimen_id,
                service_request_id,
                patient_id,
                patient_name,
                organization_uuid,
                pemeriksaan_nama,
                specimen_code,
                specimen_display,
                method_code,
                method_display
            ) = row

            # ================= VALIDASI =================
            if existing_specimen_id:
                results.append({
                    "detail_id": detail_id,
                    "status": "SKIPPED"
                })
                continue

            if not service_request_id:
                results.append({
                    "detail_id": detail_id,
                    "status": "FAILED",
                    "error": "ServiceRequest belum ada"
                })
                continue

            if not specimen_code or not method_code:
                results.append({
                    "detail_id": detail_id,
                    "status": "FAILED",
                    "error": "Specimen/Method belum diset di master"
                })
                continue

            # ================= BUILD =================
            payload = create_specimen_payload(
                patient_id,
                patient_name,
                org_id_config,        # 🔥 config
                organization_uuid,    # 🔥 UUID
                service_request_id,
                specimen_code,
                specimen_display,
                method_code,
                method_display,
                pemeriksaan_nama
            )

            # ================= POST =================
            ok, res = post_specimen(payload)

            if not ok:
                results.append({
                    "detail_id": detail_id,
                    "status": "FAILED",
                    "error": res
                })
                continue

            specimen_id = res

            # ================= UPDATE =================
            cur.execute("""
                UPDATE lab_kunjungan_detail
                SET satusehat_specimen_id = %s,
                    satusehat_specimen_status = 'SENT'
                WHERE lab_kunjungan_detail_id = %s
            """, (specimen_id, detail_id))

            results.append({
                "detail_id": detail_id,
                "status": "SUCCESS",
                "specimen_id": specimen_id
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
@specimen_satusehat_api.route(
    "/api/satusehat/specimen/<int:lab_kunjungan_id>",
    methods=["POST"]
)
def kirim_specimen(lab_kunjungan_id):

    ok, result = send_specimen_from_lab_kunjungan(lab_kunjungan_id)

    if not ok:
        return jsonify({
            "success": False,
            "error": result
        }), 400

    return jsonify({
        "success": True,
        "data": result
    })