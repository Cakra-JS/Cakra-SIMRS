# ==========================================================
# DIAGNOSTIC REPORT SATUSEHAT (FIXED)
# ==========================================================

import requests
from datetime import datetime, timezone

from flask import Blueprint, jsonify

from extensions.db import get_db
from routes.api.satu_sehat.oauth_satusehat import (
    get_headers,
    get_satusehat_config
)

diagnostic_report_satusehat_api = Blueprint(
    "diagnostic_report_satusehat_api", __name__
)


# ==========================================================
# BUILD PAYLOAD
# ==========================================================
def create_diagnostic_report_payload(
    patient_id,
    patient_name,
    encounter_id,
    organization_uuid,
    service_request_ids,
    specimen_ids,
    observation_ids,
    loinc_code,
    loinc_display,
    conclusion,
    conclusion_code,
    org_id_config
):
    now = datetime.now(timezone.utc).isoformat()

    return {
        "resourceType": "DiagnosticReport",

        "identifier": [
            {
                "system": f"http://sys-ids.kemkes.go.id/diagnostic/{org_id_config}/lab",
                "use": "official",
                "value": f"DR-{int(datetime.now().timestamp())}"
            }
        ],

        "status": "final",

        "category": [{
            "coding": [{
                "system": "http://terminology.hl7.org/CodeSystem/v2-0074",
                "code": "LAB",
                "display": "Laboratory"
            }]
        }],

        "code": {
            "coding": [{
                "system": "http://loinc.org",
                "code": loinc_code,
                "display": loinc_display
            }],
            "text": loinc_display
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

        # 🔥 FIX: ORGANIZATION HARUS UUID DARI RUANGAN ORDER
        "performer": [{
            "reference": f"Organization/{organization_uuid}"
        }],

        "basedOn": [
            {"reference": f"ServiceRequest/{sr_id}"}
            for sr_id in service_request_ids
        ],

        "result": [
            {"reference": f"Observation/{obs_id}"}
            for obs_id in observation_ids
        ],

        "specimen": [
            {"reference": f"Specimen/{sp_id}"}
            for sp_id in specimen_ids
        ],

        "conclusion": conclusion,

        "conclusionCode": [{
            "coding": conclusion_code
        }]
    }


# ==========================================================
# POST
# ==========================================================
def post_diagnostic_report(payload):
    cfg = get_satusehat_config()
    url = f"{cfg['fhir_base_url']}/DiagnosticReport"
    headers = get_headers()

    resp = requests.post(url, json=payload, headers=headers)

    print("=== DIAGNOSTIC REPORT ===")
    print("STATUS :", resp.status_code)
    print("RESP   :", resp.text)

    if resp.status_code not in (200, 201):
        return False, resp.text

    return True, resp.json().get("id")


# ==========================================================
# CONCLUSION GENERATOR
# ==========================================================
def generate_conclusion(flags):

    if all(f == "N" for f in flags):
        return (
            "Semua hasil dalam batas normal",
            [{"system": "http://snomed.info/sct", "code": "17621005", "display": "Normal"}]
        )

    codes = []

    if any(f == "H" for f in flags):
        codes.append({
            "system": "http://snomed.info/sct",
            "code": "281302008",
            "display": "Above normal"
        })

    if any(f == "L" for f in flags):
        codes.append({
            "system": "http://snomed.info/sct",
            "code": "281300000",
            "display": "Below normal"
        })

    return "Terdapat hasil di luar batas normal", codes


# ==========================================================
# CORE
# ==========================================================
def send_diagnostic_report_from_lab_hasil(lab_hasil_id):

    conn = get_db()
    cur = conn.cursor()

    try:
        cfg = get_satusehat_config()
        org_id_config = cfg["organization_id"]

        # ================= HEADER =================
        cur.execute("""
            SELECT
                lh.satusehat_diagnostic_report_id,
                p.satusehat_id,
                p.nama_lengkap,
                kt.satusehat_encounter_id,

                -- tetap ada (tidak dihapus)
                r.satusehat_id AS organization_uuid

            FROM lab_hasil_trx lh
            JOIN kunjungan_trx kt ON kt.kunjungan_id = lh.kunjungan_id
            JOIN pasien_mst p ON p.pasien_id = kt.pasien_id

            JOIN lab_kunjungan_trx lk ON lk.lab_kunjungan_id = lh.lab_kunjungan_id
            JOIN lab_order_trx lo ON lo.lab_order_id = lk.lab_order_id
            JOIN ruangan_mst r ON r.ruangan_id = lo.ruangan_tujuan_id

            WHERE lh.lab_hasil_id = %s
        """, (lab_hasil_id,))

        header = cur.fetchone()

        if not header:
            return False, {"error": "Header tidak ditemukan"}

        existing_dr_id, patient_id, patient_name, encounter_id, organization_uuid = header

        print("ORG UUID (DB):", organization_uuid)
        print("ORG CONFIG:", org_id_config)

        if existing_dr_id:
            return True, {"status": "SKIPPED"}

        # ================= DETAIL =================
        cur.execute("""
            SELECT
                lhd.satusehat_observation_id,
                lkd.satusehat_specimen_id,
                lod.satusehat_service_request_id,
                lhd.flag,
                lp.loinc_code,
                lp.loinc_display

            FROM lab_hasil_detail lhd
            JOIN lab_kunjungan_detail lkd 
                ON lkd.lab_kunjungan_detail_id = lhd.lab_kunjungan_detail_id

            JOIN lab_kunjungan_trx lk 
                ON lk.lab_kunjungan_id = lkd.lab_kunjungan_id

            JOIN lab_order_trx lo 
                ON lo.lab_order_id = lk.lab_order_id

            JOIN lab_order_detail lod 
                ON lod.lab_order_id = lo.lab_order_id
                AND lod.pemeriksaan_lab_id = lkd.lab_pemeriksaan_id

            JOIN lab_pemeriksaan_mst lp 
                ON lp.lab_pemeriksaan_id = lkd.lab_pemeriksaan_id

            WHERE lhd.lab_hasil_id = %s
        """, (lab_hasil_id,))

        rows = cur.fetchall()

        if not rows:
            return False, {"error": "Detail tidak ditemukan"}

        observation_ids = []
        specimen_ids = set()
        service_request_ids = set()
        flags = []

        loinc_code = None
        loinc_display = None

        for row in rows:
            obs_id, sp_id, sr_id, flag, l_code, l_display = row

            if not obs_id:
                continue

            observation_ids.append(obs_id)

            if sp_id:
                specimen_ids.add(sp_id)

            if sr_id:
                service_request_ids.add(sr_id)

            if flag:
                flags.append(flag)

            if not loinc_code:
                loinc_code = l_code
                loinc_display = l_display

        if not observation_ids:
            return False, {"error": "Observation belum ada"}

        conclusion, conclusion_code = generate_conclusion(flags)

        # ================= BUILD =================
        payload = create_diagnostic_report_payload(
            patient_id,
            patient_name,
            encounter_id,
            org_id_config,  # 🔥 FIX DI SINI (BUKAN organization_uuid)
            list(service_request_ids),
            list(specimen_ids),
            observation_ids,
            loinc_code,
            loinc_display,
            conclusion,
            conclusion_code,
            org_id_config
        )

        # ================= POST =================
        ok, res = post_diagnostic_report(payload)

        if not ok:
            return False, res

        dr_id = res

        # ================= UPDATE =================
        cur.execute("""
            UPDATE lab_hasil_trx
            SET satusehat_diagnostic_report_id = %s,
                satusehat_status = 'SENT'
            WHERE lab_hasil_id = %s
        """, (dr_id, lab_hasil_id))

        conn.commit()

        return True, {
            "diagnostic_report_id": dr_id
        }

    except Exception as e:
        return False, {"error": str(e)}

    finally:
        cur.close()
        conn.close()


# ==========================================================
# API
# ==========================================================
@diagnostic_report_satusehat_api.route(
    "/api/satusehat/diagnostic-report/<int:lab_hasil_id>",
    methods=["POST"]
)
def kirim_diagnostic_report(lab_hasil_id):

    ok, result = send_diagnostic_report_from_lab_hasil(lab_hasil_id)

    if not ok:
        return jsonify({
            "success": False,
            "error": result
        }), 400

    return jsonify({
        "success": True,
        "data": result
    })