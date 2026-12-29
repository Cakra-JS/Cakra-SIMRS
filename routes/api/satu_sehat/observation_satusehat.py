# ==========================================================
# OBSERVATION SATUSEHAT
# ==========================================================

import requests
from datetime import datetime, timezone

from flask import Blueprint, jsonify

from extensions.db import get_db
from routes.api.satu_sehat.oauth_satusehat import (
    get_headers,
    get_satusehat_config
)

observation_satusehat_api = Blueprint(
    "observation_satusehat_api", __name__
)


def post_observation(payload):
    cfg = get_satusehat_config()
    url = f"{cfg['fhir_base_url']}/Observation"
    headers = get_headers()

    resp = requests.post(url, json=payload, headers=headers)

    print("=== OBSERVATION ===")
    print("STATUS :", resp.status_code)
    print("RESP   :", resp.text)

    if resp.status_code not in (200, 201):
        return False, resp.text

    return True, resp.json().get("id")
# ==========================================================
# BUILD PAYLOAD
# ==========================================================
def create_observation_payload(
    patient_id,
    patient_name,
    encounter_id,
    organization_uuid,
    service_request_id,
    specimen_id,
    loinc_code,
    loinc_display,
    pemeriksaan_nama,
    nilai,
    satuan,
    ref_min,
    ref_max,
    flag,
    org_id_config
):
    now = datetime.now(timezone.utc).isoformat()

    # ================= HELPER =================
    def to_float(val):
        try:
            return float(val) if val is not None else None
        except:
            return None

    # ================= INTERPRETATION =================
    interpretation_map = {
        "N": ("N", "Normal"),
        "H": ("H", "High"),
        "L": ("L", "Low")
    }

    interpretation = None
    if flag in interpretation_map:
        code, display = interpretation_map[flag]
        interpretation = [{
            "coding": [{
                "system": "http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation",
                "code": code,
                "display": display
            }]
        }]

    payload = {
        "resourceType": "Observation",

        "identifier": [
            {
                "system": f"http://sys-ids.kemkes.go.id/observation/{org_id_config}",
                "value": f"OBS-{int(datetime.now().timestamp())}"
            }
        ],

        "status": "final",

        "category": [
            {
                "coding": [
                    {
                        "system": "http://terminology.hl7.org/CodeSystem/observation-category",
                        "code": "laboratory",
                        "display": "Laboratory"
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
            "reference": f"Patient/{patient_id}",
            "display": patient_name
        },

        "encounter": {
            "reference": f"Encounter/{encounter_id}"
        },

        "effectiveDateTime": now,
        "issued": now,

        "performer": [
            {
                "reference": f"Organization/{organization_uuid}"
            }
        ],

        "specimen": {
            "reference": f"Specimen/{specimen_id}"
        },

        "basedOn": [
            {
                "reference": f"ServiceRequest/{service_request_id}"
            }
        ],

        "valueQuantity": {
            "value": to_float(nilai),
            "unit": satuan,
            "system": "http://unitsofmeasure.org",
            "code": satuan
        }
    }

    # ================= REFERENCE RANGE =================
    if ref_min is not None or ref_max is not None:
        ref_range = {}
    
        if ref_min is not None:
            ref_range["low"] = {
                "value": to_float(ref_min),
                "unit": satuan,
                "system": "http://unitsofmeasure.org",
                "code": satuan
            }
    
        if ref_max is not None:
            ref_range["high"] = {
                "value": to_float(ref_max),
                "unit": satuan,
                "system": "http://unitsofmeasure.org",
                "code": satuan
            }
    
        payload["referenceRange"] = [ref_range]

    # ================= INTERPRETATION =================
    if interpretation:
        payload["interpretation"] = interpretation

    return payload


# ==========================================================
# POST
# ==========================================================
def send_observation_from_lab_hasil(lab_hasil_id):

    conn = get_db()
    cur = conn.cursor()

    results = []

    try:
        cfg = get_satusehat_config()
        org_id_config = cfg["organization_id"]

        cur.execute("""
            SELECT
                lhd.lab_pemeriksaan_detail_id,
                lhd.satusehat_observation_id,

                lhd.nilai_hasil,
                lhd.flag,
                lhd.satuan_hasil,
                lhd.nilai_normal_min,
                lhd.nilai_normal_max,

                lp.loinc_code,
                lp.loinc_display,
                lp.nama_pemeriksaan,

                lod.satusehat_service_request_id,
                lkd.satusehat_specimen_id,

                p.satusehat_id AS patient_id,
                p.nama_lengkap,

                kt.satusehat_encounter_id,
                r.satusehat_id AS organization_uuid

            FROM lab_hasil_detail lhd

            JOIN lab_hasil_trx lh 
                ON lh.lab_hasil_id = lhd.lab_hasil_id

            JOIN lab_kunjungan_trx lk
                ON lk.lab_kunjungan_id = lh.lab_kunjungan_id

            JOIN lab_kunjungan_detail lkd 
                ON lkd.lab_kunjungan_detail_id = lhd.lab_kunjungan_detail_id

            JOIN lab_order_detail lod 
                ON lod.lab_order_id = lk.lab_order_id
               AND lod.pemeriksaan_lab_id = lkd.lab_pemeriksaan_id

            JOIN lab_order_trx lo 
                ON lo.lab_order_id = lk.lab_order_id

            JOIN lab_pemeriksaan_mst lp 
                ON lp.lab_pemeriksaan_id = lkd.lab_pemeriksaan_id

            JOIN kunjungan_trx kt 
                ON kt.kunjungan_id = lo.kunjungan_id

            JOIN pasien_mst p 
                ON p.pasien_id = kt.pasien_id

            JOIN ruangan_mst r 
                ON r.ruangan_id = lo.ruangan_tujuan_id

            WHERE lhd.lab_hasil_id = %s
        """, (lab_hasil_id,))

        rows = cur.fetchall()

        print("DEBUG OBS ROWS:", rows)

        if not rows:
            return False, {"error": "Data tidak ditemukan"}

        for row in rows:

            (
                detail_id,
                existing_obs_id,
                nilai,
                flag,
                satuan,
                ref_min,
                ref_max,
                loinc_code,
                loinc_display,
                pemeriksaan_nama,
                service_request_id,
                specimen_id,
                patient_id,
                patient_name,
                encounter_id,
                organization_uuid
            ) = row

            # ================= VALIDASI =================
            if existing_obs_id:
                results.append({
                    "detail_id": detail_id,
                    "status": "SKIPPED"
                })
                continue

            if nilai is None:
                continue

            if not specimen_id or not service_request_id:
                results.append({
                    "detail_id": detail_id,
                    "status": "FAILED",
                    "error": "Specimen / ServiceRequest belum ada"
                })
                continue

            if not loinc_code:
                results.append({
                    "detail_id": detail_id,
                    "status": "FAILED",
                    "error": "LOINC kosong"
                })
                continue

            # ================= BUILD =================
            payload = create_observation_payload(
                patient_id,
                patient_name,
                encounter_id,
                org_id_config,  # 🔥 FIX (pakai config, bukan ruangan)
                service_request_id,
                specimen_id,
                loinc_code,
                loinc_display,
                pemeriksaan_nama,
                nilai,
                satuan,
                ref_min,
                ref_max,
                flag,
                org_id_config
            )

            # ================= POST =================
            ok, res = post_observation(payload)

            if not ok:
                results.append({
                    "detail_id": detail_id,
                    "status": "FAILED",
                    "error": res
                })
                continue

            obs_id = res

            # ================= UPDATE =================
            cur.execute("""
                UPDATE lab_hasil_detail
                SET satusehat_observation_id = %s,
                    satusehat_status = 'SENT'
                WHERE lab_pemeriksaan_detail_id = %s
                  AND lab_hasil_id = %s
            """, (obs_id, detail_id, lab_hasil_id))

            results.append({
                "detail_id": detail_id,
                "status": "SUCCESS",
                "observation_id": obs_id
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
@observation_satusehat_api.route(
    "/api/satusehat/observation/<int:lab_hasil_id>",
    methods=["POST"]
)
def kirim_observation(lab_hasil_id):

    ok, result = send_observation_from_lab_hasil(lab_hasil_id)

    if not ok:
        return jsonify({
            "success": False,
            "error": result
        }), 400

    return jsonify({
        "success": True,
        "data": result
    })