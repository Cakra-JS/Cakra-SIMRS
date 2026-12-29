from flask import Blueprint, jsonify, request
from extensions.db import get_db

dashboard_satu_sehat_api = Blueprint(
    "dashboard_satu_sehat_api",
    __name__,
    url_prefix="/api/satusehat"
)


@dashboard_satu_sehat_api.route("/dashboard", methods=["GET"])
def get_dashboard_satu_sehat():
    conn = get_db()
    cur = conn.cursor()

    start = request.args.get("start")
    end = request.args.get("end")
    search = request.args.get("search", "").lower()
    status_filter = request.args.get("status")

    query = """
        SELECT
            kt.kunjungan_id,
            kt.nomor_kunjungan,
            p.no_rm,
            p.nama_lengkap,

            CASE WHEN kt.satusehat_encounter_id IS NOT NULL THEN 'success' ELSE 'pending' END AS encounter,

            CASE WHEN sa.satusehat_condition_id IS NOT NULL THEN 'success' ELSE 'pending' END AS condition,

            CASE WHEN sa.satusehat_allergy_obat_id IS NOT NULL THEN 'success' ELSE 'pending' END AS allergy_obat,

            CASE WHEN sa.satusehat_allergy_makanan_id IS NOT NULL THEN 'success' ELSE 'pending' END AS allergy_makanan,

            CASE WHEN EXISTS (
                SELECT 1
                FROM soap_diagnosa_icd10_trx d
                WHERE d.soap_id = s.soap_id
                AND d.satusehat_condition_id IS NOT NULL
            ) THEN 'success' ELSE 'pending' END AS diagnosis,

            CASE 
                WHEN 
                    f.satusehat_obs_td_sistolik_id IS NOT NULL
                    AND f.satusehat_obs_td_diastolik_id IS NOT NULL
                    AND f.satusehat_obs_nadi_id IS NOT NULL
                    AND f.satusehat_obs_rr_id IS NOT NULL
                    AND f.satusehat_obs_suhu_id IS NOT NULL
                THEN 'success'

                WHEN 
                    f.satusehat_obs_td_sistolik_id IS NOT NULL
                    OR f.satusehat_obs_td_diastolik_id IS NOT NULL
                    OR f.satusehat_obs_nadi_id IS NOT NULL
                    OR f.satusehat_obs_rr_id IS NOT NULL
                    OR f.satusehat_obs_suhu_id IS NOT NULL
                THEN 'partial'

                ELSE 'pending'
            END AS observation,

            CASE WHEN EXISTS (
                SELECT 1
                FROM soap_diagnosa_icd9_trx d
                WHERE d.soap_id = s.soap_id
                AND d.satusehat_procedure_id IS NOT NULL
            ) THEN 'success' ELSE 'pending' END AS procedure,

            CASE WHEN EXISTS (
                SELECT 1 FROM eresep_detail ed
                WHERE ed.eresep_id = er.eresep_id
                AND ed.satusehat_status = 'SENT'
            ) THEN 'success' ELSE 'pending' END AS eresep,

            CASE WHEN EXISTS (
                SELECT 1 FROM obat_penjualan_detail opd
                WHERE opd.obat_penjualan_id = er.obat_penjualan_id
                AND opd.satusehat_dispense_id IS NOT NULL
            ) THEN 'success' ELSE 'pending' END AS dispense,

            -- 🔥 FIX SERVICE REQUEST
            CASE WHEN EXISTS (
                SELECT 1
                FROM lab_order_trx lo
                JOIN lab_order_detail lod ON lod.lab_order_id = lo.lab_order_id
                WHERE lo.kunjungan_id = kt.kunjungan_id
                AND lod.satusehat_service_request_id IS NOT NULL
            )
            THEN 'success'
            ELSE 'pending'
            END AS service_request,

            CASE WHEN EXISTS (
                SELECT 1
                FROM lab_kunjungan_trx lk
                JOIN lab_kunjungan_detail lkd ON lkd.lab_kunjungan_id = lk.lab_kunjungan_id
                WHERE lk.kunjungan_id = kt.kunjungan_id
                AND lkd.satusehat_specimen_id IS NOT NULL
            )
            THEN 'success'
            ELSE 'pending'
            END AS specimen,

            CASE WHEN EXISTS (
                SELECT 1
                FROM lab_hasil_trx lh
                JOIN lab_hasil_detail lhd ON lhd.lab_hasil_id = lh.lab_hasil_id
                JOIN lab_kunjungan_trx lk ON lk.lab_kunjungan_id = lh.lab_kunjungan_id
                WHERE lk.kunjungan_id = kt.kunjungan_id
                AND lhd.satusehat_observation_id IS NOT NULL
            )
            THEN 'success'
            ELSE 'pending'
            END AS observation_lab,

            CASE WHEN EXISTS (
                SELECT 1
                FROM lab_hasil_trx lh
                JOIN lab_kunjungan_trx lk ON lk.lab_kunjungan_id = lh.lab_kunjungan_id
                WHERE lk.kunjungan_id = kt.kunjungan_id
                AND lh.satusehat_diagnostic_report_id IS NOT NULL
            )
            THEN 'success'
            ELSE 'pending'
            END AS diagnostic_report


        FROM kunjungan_trx kt
        JOIN pasien_mst p ON p.pasien_id = kt.pasien_id
        LEFT JOIN soap_trx s ON s.kunjungan_id = kt.kunjungan_id
        LEFT JOIN soap_anamnesa_trx sa ON sa.soap_id = s.soap_id
        LEFT JOIN soap_fisik_trx f ON f.soap_id = s.soap_id
        LEFT JOIN eresep_trx er ON er.soap_id = s.soap_id

        WHERE 1=1
    """

    params = []

    if start and end:
        query += " AND date(kt.tanggal_kunjungan) BETWEEN %s AND %s"
        params.extend([start, end])

    if search:
        query += """
            AND (
                LOWER(p.nama_lengkap) LIKE %s
                OR p.no_rm LIKE %s
                OR kt.nomor_kunjungan LIKE %s
            )
        """
        params.extend([f"%{search}%", f"%{search}%", f"%{search}%"])

    query += " ORDER BY kt.tanggal_kunjungan DESC LIMIT 500"

    cur.execute(query, params)
    rows = cur.fetchall()

    result = []

    for row in rows:
        data = {
            "kunjungan_id": row[0],
            "nomor_kunjungan": row[1],
            "no_rm": row[2],
            "nama_pasien": row[3],
            "encounter": row[4],
            "condition": row[5],
            "allergy_obat": row[6],
            "allergy_makanan": row[7],
            "diagnosis": row[8],
            "observation": row[9],   # 🔥 FIX
            "procedure": row[10],    # 🔥 FIX
            "eresep": row[11],
            "dispense": row[12],
            "service_request": row[13],
            "specimen": row[14],
            "observation_lab": row[15],
            "diagnostic_report": row[16]
        }

        if status_filter and status_filter not in data.values():
            continue

        result.append(data)

    cur.close()
    conn.close()

    return jsonify(result)


@dashboard_satu_sehat_api.route("/encounter/send", methods=["POST"])
def send_encounter_manual():
    from routes.api.satu_sehat.encounter_satusehat import (
        create_encounter_payload,
        post_encounter_to_satusehat
    )
    from routes.api.satu_sehat.oauth_satusehat import get_satusehat_config
    from datetime import datetime, timezone
    import json

    conn = get_db()
    cur = conn.cursor()

    try:
        data = request.json
        kunjungan_id = data.get("kunjungan_id")

        if not kunjungan_id:
            return jsonify({"error": "kunjungan_id wajib"}), 400

        # ===============================
        # AMBIL DATA (FIX: tambah pasien_id)
        # ===============================
        cur.execute("""
            SELECT
                kt.kunjungan_id,
                kt.nomor_kunjungan,
                kt.satusehat_encounter_id,

                p.pasien_id,         -- ✅ FIX
                p.satusehat_id,
                p.nama_lengkap,

                d.satusehat_id,
                d.nama_dokter,

                r.satusehat_id,
                r.ruangan_nama

            FROM kunjungan_trx kt
            JOIN pasien_mst p ON p.pasien_id = kt.pasien_id
            JOIN dokter_mst d ON d.dokter_id = kt.dokter_id
            JOIN ruangan_mst r ON r.ruangan_id = kt.ruangan_id

            WHERE kt.kunjungan_id = %s
            LIMIT 1
        """, (kunjungan_id,))

        row = cur.fetchone()

        if not row:
            return jsonify({"error": "Data tidak ditemukan"}), 404

        (
            kunjungan_id,
            nomor_kunjungan,
            satusehat_encounter_id,
            pasien_id,              # ✅ FIX
            patient_id,
            patient_name,
            practitioner_id,
            practitioner_name,
            location_id,
            location_name
        ) = row

        # ===============================
        # VALIDASI
        # ===============================
        if satusehat_encounter_id:
            return jsonify({"message": "Encounter sudah ada"}), 200

        if not patient_id:
            return jsonify({"error": "Pasien belum mapping SATUSEHAT"}), 400

        if not practitioner_id:
            return jsonify({"error": "Dokter belum mapping SATUSEHAT"}), 400

        if not location_id:
            return jsonify({"error": "Ruangan belum mapping SATUSEHAT"}), 400

        # ===============================
        # CONFIG
        # ===============================
        cfg = get_satusehat_config()
        org_id = cfg["organization_id"]

        encounter_time = datetime.now(timezone.utc).isoformat()

        # ===============================
        # BUILD PAYLOAD
        # ===============================
        payload = create_encounter_payload(
            patient_id,
            patient_name,
            practitioner_id,
            practitioner_name,
            location_id,
            location_name,
            org_id,
            nomor_kunjungan,
            encounter_time
        )

        # ===============================
        # KIRIM (FIX: safe unpack)
        # ===============================
        response = post_encounter_to_satusehat(payload)

        if not response:
            raise Exception("Tidak ada response dari SATUSEHAT")

        ok, result = response

        # ===============================
        # FAILED
        # ===============================
        if not ok:
            cur.execute("""
                INSERT INTO satusehat_log (
                    kunjungan_id,
                    pasien_id,
                    jenis_data,
                    status,
                    request_payload,
                    response,
                    error_message
                ) VALUES (%s, %s, %s, %s, %s, %s, %s)
            """, (
                kunjungan_id,
                pasien_id,
                'encounter',
                'failed',
                json.dumps(payload),
                json.dumps({"raw": result}),
                result
            ))

            conn.commit()

            return jsonify({
                "error": "Gagal kirim encounter",
                "detail": result
            }), 500

        # ===============================
        # SUCCESS
        # ===============================
        encounter_id = result

        cur.execute("""
            UPDATE kunjungan_trx
            SET satusehat_encounter_id = %s
            WHERE kunjungan_id = %s
        """, (encounter_id, kunjungan_id))

        cur.execute("""
            INSERT INTO satusehat_log (
                kunjungan_id,
                pasien_id,
                jenis_data,
                status,
                satusehat_id,
                request_payload,
                response
            ) VALUES (%s, %s, %s, %s, %s, %s, %s)
        """, (
            kunjungan_id,
            pasien_id,
            'encounter',
            'success',
            encounter_id,
            json.dumps(payload),
            json.dumps({"id": encounter_id})
        ))

        conn.commit()

        return jsonify({
            "message": "Encounter berhasil dikirim",
            "encounter_id": encounter_id
        })

    except Exception as e:
        cur.execute("""
            INSERT INTO satusehat_log (
                kunjungan_id,
                jenis_data,
                status,
                request_payload,
                response,
                error_message
            ) VALUES (%s, %s, %s, %s, %s, %s)
        """, (
            kunjungan_id if 'kunjungan_id' in locals() else None,
            'encounter',
            'failed',
            json.dumps(payload) if 'payload' in locals() else None,
            json.dumps({"error": str(e)}),
            str(e)
        ))

        conn.commit()

        return jsonify({"error": str(e)}), 500

    finally:
        cur.close()
        conn.close()

@dashboard_satu_sehat_api.route("/condition/send", methods=["POST"])
def send_condition_manual():

    from routes.api.satu_sehat.condition_keluhan_utama_satusehat import (
        send_condition_keluhan_utama_from_db
    )
    import json

    conn = get_db()
    cur = conn.cursor()

    try:
        data = request.json
        kunjungan_id = data.get("kunjungan_id")

        if not kunjungan_id:
            return jsonify({"error": "kunjungan_id wajib"}), 400

        # ===============================
        # AMBIL SOAP
        # ===============================
        cur.execute("""
            SELECT 
                s.soap_id,
                kt.pasien_id
            FROM kunjungan_trx kt
            JOIN soap_trx s ON s.kunjungan_id = kt.kunjungan_id
            WHERE kt.kunjungan_id = %s
            LIMIT 1
        """, (kunjungan_id,))

        row = cur.fetchone()

        if not row:
            return jsonify({"error": "SOAP tidak ditemukan"}), 404

        soap_id, pasien_id = row

        # ===============================
        # KIRIM CONDITION
        # ===============================
        ok, result = send_condition_keluhan_utama_from_db(soap_id)

        # ===============================
        # PARSING RESULT (BIAR AMAN)
        # ===============================
        payload = None
        error_msg = None
        condition_id = None

        if isinstance(result, dict):
            payload = result.get("payload")
            error_msg = result.get("error")
            condition_id = result.get("id")
        else:
            error_msg = result

        # ===============================
        # FAILED
        # ===============================
        if not ok:
            cur.execute("""
                INSERT INTO satusehat_log (
                    kunjungan_id,
                    pasien_id,
                    jenis_data,
                    status,
                    request_payload,
                    response,
                    error_message
                ) VALUES (%s, %s, %s, %s, %s, %s, %s)
            """, (
                kunjungan_id,
                pasien_id,
                'condition_keluhan',
                'failed',
                json.dumps(payload),
                json.dumps({"raw": error_msg}),
                error_msg
            ))

            conn.commit()

            return jsonify({
                "error": "Gagal kirim condition",
                "detail": error_msg
            }), 500

        # ===============================
        # SUCCESS
        # ===============================
        cur.execute("""
            INSERT INTO satusehat_log (
                kunjungan_id,
                pasien_id,
                jenis_data,
                status,
                satusehat_id,
                request_payload,
                response
            ) VALUES (%s, %s, %s, %s, %s, %s, %s)
        """, (
            kunjungan_id,
            pasien_id,
            'condition_keluhan',
            'success',
            condition_id,
            json.dumps(payload),
            json.dumps({"id": condition_id})
        ))

        conn.commit()

        return jsonify({
            "message": "Condition berhasil dikirim",
            "condition_id": condition_id
        })

    except Exception as e:

        cur.execute("""
            INSERT INTO satusehat_log (
                kunjungan_id,
                jenis_data,
                status,
                response,
                error_message
            ) VALUES (%s, %s, %s, %s, %s)
        """, (
            kunjungan_id if 'kunjungan_id' in locals() else None,
            'condition_keluhan',
            'failed',
            json.dumps({"error": str(e)}),
            str(e)
        ))

        conn.commit()

        return jsonify({"error": str(e)}), 500

    finally:
        cur.close()
        conn.close()


@dashboard_satu_sehat_api.route("/diagnosis/send", methods=["POST"])
def send_diagnosis_manual():

    from routes.api.satu_sehat.diagnosis_satusehat import send_diagnosis_icd10_from_db
    import json

    conn = get_db()
    cur = conn.cursor()

    try:
        data = request.json
        kunjungan_id = data.get("kunjungan_id")

        if not kunjungan_id:
            return jsonify({"error": "kunjungan_id wajib"}), 400

        # ===============================
        # AMBIL SOAP
        # ===============================
        cur.execute("""
            SELECT s.soap_id, kt.pasien_id
            FROM kunjungan_trx kt
            JOIN soap_trx s ON s.kunjungan_id = kt.kunjungan_id
            WHERE kt.kunjungan_id = %s
            LIMIT 1
        """, (kunjungan_id,))

        row = cur.fetchone()

        if not row:
            return jsonify({"error": "SOAP tidak ditemukan"}), 404

        soap_id, pasien_id = row

        # ===============================
        # KIRIM DIAGNOSIS
        # ===============================
        ok, result = send_diagnosis_icd10_from_db(soap_id)

        # ===============================
        # RESULT FORMAT EXPECTED
        # result = {
        #   "total": int,
        #   "success": int,
        #   "failed": int,
        #   "detail": [
        #       {
        #           "payload": {...},
        #           "response": {...},
        #           "satusehat_id": "...",
        #           "status": "success/failed",
        #           "error": "..."
        #       }
        #   ]
        # }
        # ===============================

        detail = result.get("detail", []) if isinstance(result, dict) else []

        # ===============================
        # LOOP LOG PER ITEM (INI BEDANYA 🔥)
        # ===============================
        success_count = 0

        for item in detail:

            status = item.get("status")
            payload = item.get("payload")
            response = item.get("response")
            satusehat_id = item.get("satusehat_id")
            error_msg = item.get("error")

            if status == "success":
                success_count += 1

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
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
            """, (
                kunjungan_id,
                pasien_id,
                'diagnosis_icd10',
                status,
                satusehat_id,
                json.dumps(payload),
                json.dumps(response),
                error_msg
            ))

        conn.commit()

        # ===============================
        # FINAL CHECK (ANTI SUCCESS PALSU)
        # ===============================
        if success_count == 0:
            return jsonify({
                "error": "Tidak ada diagnosis yang berhasil dikirim",
                "detail": result
            }), 400

        return jsonify({
            "message": f"Berhasil kirim {success_count} diagnosis",
            "detail": result
        })

    except Exception as e:

        cur.execute("""
            INSERT INTO satusehat_log (
                kunjungan_id,
                jenis_data,
                status,
                response,
                error_message
            ) VALUES (%s, %s, %s, %s, %s)
        """, (
            kunjungan_id if 'kunjungan_id' in locals() else None,
            'diagnosis_icd10',
            'failed',
            json.dumps({"error": str(e)}),
            str(e)
        ))

        conn.commit()

        return jsonify({"error": str(e)}), 500

    finally:
        cur.close()
        conn.close()
@dashboard_satu_sehat_api.route("/procedure/send", methods=["POST"])
def send_procedure_manual():

    from routes.api.satu_sehat.diagnosis_satusehat import send_procedure_icd9_from_db
    import json

    conn = get_db()
    cur = conn.cursor()

    try:
        data = request.json
        kunjungan_id = data.get("kunjungan_id")

        if not kunjungan_id:
            return jsonify({"error": "kunjungan_id wajib"}), 400

        # ===============================
        # AMBIL SOAP
        # ===============================
        cur.execute("""
            SELECT s.soap_id, kt.pasien_id
            FROM kunjungan_trx kt
            JOIN soap_trx s ON s.kunjungan_id = kt.kunjungan_id
            WHERE kt.kunjungan_id = %s
            LIMIT 1
        """, (kunjungan_id,))

        row = cur.fetchone()

        if not row:
            return jsonify({"error": "SOAP tidak ditemukan"}), 404

        soap_id, pasien_id = row

        # ===============================
        # KIRIM PROCEDURE ICD-9
        # ===============================
        ok, result = send_procedure_icd9_from_db(soap_id)

        total = result.get("total", 0)
        success = result.get("success", 0)
        failed = result.get("failed", 0)
        detail = result.get("detail", [])

        # ===============================
        # 🔥 FINAL STATUS (ANTI SUCCESS PALSU)
        # ===============================
        final_status = "success" if (ok and success > 0) else "failed"

        # ===============================
        # 🔥 LOG GLOBAL (FIXED)
        # ===============================
        cur.execute("""
            INSERT INTO satusehat_log (
                kunjungan_id,
                pasien_id,
                jenis_data,
                status,
                request_payload,
                response,
                error_message
            ) VALUES (%s, %s, %s, %s, %s, %s, %s)
        """, (
            kunjungan_id,
            pasien_id,
            'procedure_icd9',
            final_status,
            json.dumps({"total": total}),  # 🔥 bukan detail
            json.dumps(result),
            None if final_status == "success" else str(result)
        ))

        conn.commit()

        # ===============================
        # RESPONSE
        # ===============================
        if final_status == "failed":
            return jsonify({
                "success": False,
                "message": f"Gagal: {success} / {total}",
                "summary": {
                    "total": total,
                    "success": success,
                    "failed": failed
                },
                "detail": detail
            }), 400

        return jsonify({
            "success": True,
            "message": f"Success: {success} / {total}",
            "summary": {
                "total": total,
                "success": success,
                "failed": failed
            },
            "detail": detail
        })

    except Exception as e:

        try:
            cur.execute("""
                INSERT INTO satusehat_log (
                    kunjungan_id,
                    jenis_data,
                    status,
                    response,
                    error_message
                ) VALUES (%s, %s, %s, %s, %s)
            """, (
                kunjungan_id if 'kunjungan_id' in locals() else None,
                'procedure_icd9',
                'failed',
                json.dumps({"error": str(e)}),
                str(e)
            ))
            conn.commit()
        except:
            pass

        return jsonify({"error": str(e)}), 500

    finally:
        cur.close()
        conn.close()


@dashboard_satu_sehat_api.route("/observation/send", methods=["POST"])
def send_observation_manual():

    from routes.api.satu_sehat.pemeriksaan_fisik_satusehat import send_pemeriksaan_fisik_from_db
    import json

    conn = get_db()
    cur = conn.cursor()

    try:
        data = request.json
        kunjungan_id = data.get("kunjungan_id")

        if not kunjungan_id:
            return jsonify({"error": "kunjungan_id wajib"}), 400

        # ===============================
        # AMBIL SOAP
        # ===============================
        cur.execute("""
            SELECT s.soap_id, kt.pasien_id
            FROM kunjungan_trx kt
            JOIN soap_trx s ON s.kunjungan_id = kt.kunjungan_id
            WHERE kt.kunjungan_id = %s
            LIMIT 1
        """, (kunjungan_id,))

        row = cur.fetchone()

        if not row:
            return jsonify({"error": "SOAP tidak ditemukan"}), 404

        soap_id, pasien_id = row

        ok, result = send_pemeriksaan_fisik_from_db(soap_id)

        # ===============================
        # AMBIL DETAIL
        # ===============================
        if isinstance(result, dict):
            detail = result.get("detail", [])
        else:
            detail = []

        success_count = 0

        # ===============================
        # INSERT DETAIL LOG
        # ===============================
        if detail:
            for item in detail:

                if item.get("status") == "success":
                    success_count += 1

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
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                """, (
                    kunjungan_id,
                    pasien_id,
                    'observation',
                    item.get("status"),
                    item.get("satusehat_id"),
                    json.dumps(item.get("payload")),
                    json.dumps(item.get("response")),
                    item.get("error")
                ))

        else:
            # 🔥 FIX: tetap log walaupun kosong
            cur.execute("""
                INSERT INTO satusehat_log (
                    kunjungan_id,
                    pasien_id,
                    jenis_data,
                    status,
                    request_payload,
                    response,
                    error_message
                ) VALUES (%s, %s, %s, %s, %s, %s, %s)
            """, (
                kunjungan_id,
                pasien_id,
                'observation',
                'failed',
                json.dumps({"note": "tidak ada data dikirim"}),
                json.dumps(result),
                "Detail kosong / tidak ada data dikirim"
            ))

        conn.commit()

        # ===============================
        # RESPONSE
        # ===============================
        if success_count == 0:
            return jsonify({
                "error": "Tidak ada observation yang berhasil",
                "detail": result
            }), 400

        return jsonify({
            "message": f"Berhasil kirim {success_count} observation",
            "detail": result
        })

    except Exception as e:

        # 🔥 FIX: log error global
        try:
            cur.execute("""
                INSERT INTO satusehat_log (
                    kunjungan_id,
                    jenis_data,
                    status,
                    response,
                    error_message
                ) VALUES (%s, %s, %s, %s, %s)
            """, (
                kunjungan_id if 'kunjungan_id' in locals() else None,
                'observation',
                'failed',
                json.dumps({"error": str(e)}),
                str(e)
            ))
            conn.commit()
        except:
            pass

        return jsonify({"error": str(e)}), 500

    finally:
        cur.close()
        conn.close()


@dashboard_satu_sehat_api.route("/eresep/send", methods=["POST"])
def send_eresep_manual():

    from routes.api.satu_sehat.eresep_satusehat import send_eresep_from_db
    import json

    conn = get_db()
    cur = conn.cursor()

    try:
        data = request.json
        kunjungan_id = data.get("kunjungan_id")

        if not kunjungan_id:
            return jsonify({"error": "kunjungan_id wajib"}), 400

        # ===============================
        # AMBIL SOAP
        # ===============================
        cur.execute("""
            SELECT s.soap_id, kt.pasien_id
            FROM kunjungan_trx kt
            JOIN soap_trx s ON s.kunjungan_id = kt.kunjungan_id
            WHERE kt.kunjungan_id = %s
            LIMIT 1
        """, (kunjungan_id,))

        row = cur.fetchone()

        if not row:
            return jsonify({"error": "SOAP tidak ditemukan"}), 404

        soap_id, pasien_id = row

        # ===============================
        # KIRIM E-RESEP
        # ===============================
        ok, result = send_eresep_from_db(soap_id)

        detail = result.get("detail", []) if isinstance(result, dict) else []

        success_count = 0

        # ===============================
        # LOG PER ITEM
        # ===============================
        for item in detail:

            status = item.get("status")
            payload = item.get("payload")
            response = item.get("response")
            satusehat_id = item.get("satusehat_id")
            error_msg = item.get("error")

            if status == "success":
                success_count += 1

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
                'eresep',
                status,
                satusehat_id,
                json.dumps(payload),
                json.dumps(response),
                error_msg
            ))

        conn.commit()

        # ===============================
        # FINAL STATUS (ANTI SUCCESS PALSU)
        # ===============================
        if success_count == 0:
            return jsonify({
                "error": "Tidak ada obat yang berhasil dikirim",
                "detail": result
            }), 400

        return jsonify({
            "message": f"Berhasil kirim {success_count} obat",
            "detail": result
        })

    except Exception as e:

        # ===============================
        # LOG ERROR GLOBAL
        # ===============================
        try:
            cur.execute("""
                INSERT INTO satusehat_log (
                    kunjungan_id,
                    jenis_data,
                    status,
                    response,
                    error_message
                ) VALUES (%s,%s,%s,%s,%s)
            """, (
                kunjungan_id if 'kunjungan_id' in locals() else None,
                'eresep',
                'failed',
                json.dumps({"error": str(e)}),
                str(e)
            ))
            conn.commit()
        except:
            pass

        return jsonify({"error": str(e)}), 500

    finally:
        cur.close()
        conn.close()

@dashboard_satu_sehat_api.route("/allergy-obat/send", methods=["POST"])
def send_allergy_obat_manual():

    from routes.api.satu_sehat.alergy_obat_satusehat import send_allergy_obat_from_db
    import json

    conn = get_db()
    cur = conn.cursor()

    try:
        data = request.json
        kunjungan_id = data.get("kunjungan_id")

        if not kunjungan_id:
            return jsonify({"error": "kunjungan_id wajib"}), 400

        cur.execute("""
            SELECT s.soap_id, kt.pasien_id
            FROM kunjungan_trx kt
            JOIN soap_trx s ON s.kunjungan_id = kt.kunjungan_id
            WHERE kt.kunjungan_id = %s
            LIMIT 1
        """, (kunjungan_id,))

        row = cur.fetchone()

        if not row:
            return jsonify({"error": "SOAP tidak ditemukan"}), 404

        soap_id, pasien_id = row

        ok, result = send_allergy_obat_from_db(soap_id)

        payload = result.get("payload") if isinstance(result, dict) else None
        allergy_id = result.get("id") if isinstance(result, dict) else None
        error_msg = result.get("error") if isinstance(result, dict) else result

        if not ok:
            cur.execute("""
                INSERT INTO satusehat_log (
                    kunjungan_id, pasien_id, jenis_data, status,
                    request_payload, response, error_message
                ) VALUES (%s,%s,%s,%s,%s,%s,%s)
            """, (
                kunjungan_id, pasien_id, 'allergy_obat', 'failed',
                json.dumps(payload), json.dumps({"raw": error_msg}), error_msg
            ))
            conn.commit()
            return jsonify({"error": error_msg}), 500

        cur.execute("""
            INSERT INTO satusehat_log (
                kunjungan_id, pasien_id, jenis_data, status,
                satusehat_id, request_payload, response
            ) VALUES (%s,%s,%s,%s,%s,%s,%s)
        """, (
            kunjungan_id, pasien_id, 'allergy_obat', 'success',
            allergy_id, json.dumps(payload), json.dumps({"id": allergy_id})
        ))

        conn.commit()

        return jsonify({
            "message": "Alergi obat berhasil dikirim",
            "id": allergy_id
        })

    except Exception as e:
        return jsonify({"error": str(e)}), 500

    finally:
        cur.close()
        conn.close()

@dashboard_satu_sehat_api.route("/allergy-makanan/send", methods=["POST"])
def send_allergy_makanan_manual():

    from routes.api.satu_sehat.alergy_makanan_satusehat import send_allergy_makanan_from_db
    import json

    conn = get_db()
    cur = conn.cursor()

    try:
        data = request.json
        kunjungan_id = data.get("kunjungan_id")

        if not kunjungan_id:
            return jsonify({"error": "kunjungan_id wajib"}), 400

        cur.execute("""
            SELECT s.soap_id, kt.pasien_id
            FROM kunjungan_trx kt
            JOIN soap_trx s ON s.kunjungan_id = kt.kunjungan_id
            WHERE kt.kunjungan_id = %s
            LIMIT 1
        """, (kunjungan_id,))

        row = cur.fetchone()

        if not row:
            return jsonify({"error": "SOAP tidak ditemukan"}), 404

        soap_id, pasien_id = row

        ok, result = send_allergy_makanan_from_db(soap_id)

        payload = result.get("payload") if isinstance(result, dict) else None
        allergy_id = result.get("id") if isinstance(result, dict) else None
        error_msg = result.get("error") if isinstance(result, dict) else result

        if not ok:
            cur.execute("""
                INSERT INTO satusehat_log (
                    kunjungan_id, pasien_id, jenis_data, status,
                    request_payload, response, error_message
                ) VALUES (%s,%s,%s,%s,%s,%s,%s)
            """, (
                kunjungan_id, pasien_id, 'allergy_makanan', 'failed',
                json.dumps(payload), json.dumps({"raw": error_msg}), error_msg
            ))
            conn.commit()
            return jsonify({"error": error_msg}), 500

        cur.execute("""
            INSERT INTO satusehat_log (
                kunjungan_id, pasien_id, jenis_data, status,
                satusehat_id, request_payload, response
            ) VALUES (%s,%s,%s,%s,%s,%s,%s)
        """, (
            kunjungan_id, pasien_id, 'allergy_makanan', 'success',
            allergy_id, json.dumps(payload), json.dumps({"id": allergy_id})
        ))

        conn.commit()

        return jsonify({
            "message": "Alergi makanan berhasil dikirim",
            "id": allergy_id
        })

    except Exception as e:
        return jsonify({"error": str(e)}), 500

    finally:
        cur.close()
        conn.close()


@dashboard_satu_sehat_api.route("/dispense/send", methods=["POST"])
def send_dispense_manual():

    from routes.api.satu_sehat.medicationdispense_satusehat import send_medication_dispense
    import json

    conn = get_db()
    cur = conn.cursor()

    try:
        data = request.json
        kunjungan_id = data.get("kunjungan_id")

        if not kunjungan_id:
            return jsonify({"error": "kunjungan_id wajib"}), 400

        # ===============================
        # AMBIL OBAT PENJUALAN
        # ===============================
        cur.execute("""
            SELECT 
                t.obat_penjualan_id,
                kt.pasien_id
            FROM kunjungan_trx kt
            JOIN soap_trx s ON s.kunjungan_id = kt.kunjungan_id
            JOIN eresep_trx er ON er.soap_id = s.soap_id
            JOIN obat_penjualan_trx t ON t.eresep_id = er.eresep_id
            WHERE kt.kunjungan_id = %s
            LIMIT 1
        """, (kunjungan_id,))

        row = cur.fetchone()

        if not row:
            return jsonify({"error": "Data penjualan obat tidak ditemukan"}), 404

        obat_penjualan_id, pasien_id = row

        # ===============================
        # KIRIM DISPENSE
        # ===============================
        ok, result = send_medication_dispense(obat_penjualan_id)

        # ===============================
        # HANDLE RESULT
        # ===============================
        payload = result.get("detail") if isinstance(result, dict) else None
        error_msg = result if not isinstance(result, dict) else None

        if not ok:
            cur.execute("""
                INSERT INTO satusehat_log (
                    kunjungan_id, pasien_id, jenis_data, status,
                    request_payload, response, error_message
                ) VALUES (%s,%s,%s,%s,%s,%s,%s)
            """, (
                kunjungan_id,
                pasien_id,
                'dispense',
                'failed',
                json.dumps(payload),
                json.dumps({"raw": error_msg}),
                error_msg
            ))
            conn.commit()

            return jsonify({"error": error_msg}), 500

        # ===============================
        # SUCCESS
        # ===============================
        cur.execute("""
            INSERT INTO satusehat_log (
                kunjungan_id, pasien_id, jenis_data, status,
                request_payload, response
            ) VALUES (%s,%s,%s,%s,%s,%s)
        """, (
            kunjungan_id,
            pasien_id,
            'dispense',
            'success',
            json.dumps(payload),
            json.dumps(result)
        ))

        conn.commit()

        return jsonify({
            "message": "Dispense berhasil dikirim",
            "result": result
        })

    except Exception as e:
        return jsonify({"error": str(e)}), 500

    finally:
        cur.close()
        conn.close()


@dashboard_satu_sehat_api.route("/service-request/send", methods=["POST"])
def send_service_request_manual():

    from routes.api.satu_sehat.servicerequest_satusehat import send_service_request_from_order
    import json

    conn = get_db()
    cur = conn.cursor()

    try:
        data = request.json
        kunjungan_id = data.get("kunjungan_id")

        if not kunjungan_id:
            return jsonify({"error": "kunjungan_id wajib"}), 400

        # ===============================
        # AMBIL LAB ORDER
        # ===============================
        cur.execute("""
            SELECT lab_order_id
            FROM lab_order_trx
            WHERE kunjungan_id = %s
        """, (kunjungan_id,))

        rows = cur.fetchall()

        if not rows:
            return jsonify({"error": "Lab order tidak ditemukan"}), 404

        # 🔥 ambil pasien_id (biar konsisten log)
        cur.execute("""
            SELECT pasien_id
            FROM kunjungan_trx
            WHERE kunjungan_id = %s
        """, (kunjungan_id,))
        pasien_row = cur.fetchone()
        pasien_id = pasien_row[0] if pasien_row else None

        all_results = []
        success_count = 0

        # ===============================
        # LOOP ORDER
        # ===============================
        for (lab_order_id,) in rows:

            ok, result = send_service_request_from_order(lab_order_id)

            # ===============================
            # LOG PER ORDER
            # ===============================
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
                'service_request',
                'success' if ok else 'failed',
                json.dumps({"lab_order_id": lab_order_id}),
                json.dumps(result),
                None if ok else json.dumps(result)
            ))

            if ok:
                success_count += 1

            all_results.append({
                "lab_order_id": lab_order_id,
                "status": "success" if ok else "failed",
                "result": result
            })

        conn.commit()

        # ===============================
        # FINAL RESULT
        # ===============================
        if success_count == 0:
            return jsonify({
                "error": "Tidak ada service request yang berhasil",
                "detail": all_results
            }), 400

        return jsonify({
            "message": f"Berhasil kirim {success_count} order",
            "detail": all_results
        })

    except Exception as e:

        # 🔥 LOG ERROR GLOBAL (biar konsisten semua endpoint kamu)
        try:
            cur.execute("""
                INSERT INTO satusehat_log (
                    kunjungan_id,
                    jenis_data,
                    status,
                    response,
                    error_message
                ) VALUES (%s,%s,%s,%s,%s)
            """, (
                kunjungan_id if 'kunjungan_id' in locals() else None,
                'service_request',
                'failed',
                json.dumps({"error": str(e)}),
                str(e)
            ))
            conn.commit()
        except:
            pass

        return jsonify({"error": str(e)}), 500

    finally:
        cur.close()
        conn.close()

@dashboard_satu_sehat_api.route("/specimen/send", methods=["POST"])
def send_specimen_manual():

    from routes.api.satu_sehat.specimen_satusehat import send_specimen_from_lab_kunjungan
    import json

    conn = get_db()
    cur = conn.cursor()

    try:
        data = request.json
        kunjungan_id = data.get("kunjungan_id")

        if not kunjungan_id:
            return jsonify({"error": "kunjungan_id wajib"}), 400

        # ===============================
        # AMBIL LAB KUNJUNGAN
        # ===============================
        cur.execute("""
            SELECT lab_kunjungan_id
            FROM lab_kunjungan_trx
            WHERE kunjungan_id = %s
        """, (kunjungan_id,))

        rows = cur.fetchall()

        if not rows:
            return jsonify({"error": "Lab kunjungan tidak ditemukan"}), 404

        # 🔥 ambil pasien_id (biar konsisten log)
        cur.execute("""
            SELECT pasien_id
            FROM kunjungan_trx
            WHERE kunjungan_id = %s
        """, (kunjungan_id,))
        pasien_row = cur.fetchone()
        pasien_id = pasien_row[0] if pasien_row else None

        all_results = []
        success_count = 0

        # ===============================
        # LOOP LAB KUNJUNGAN
        # ===============================
        for (lab_kunjungan_id,) in rows:

            ok, result = send_specimen_from_lab_kunjungan(lab_kunjungan_id)

            # ===============================
            # LOG PER ITEM
            # ===============================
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
                'specimen',
                'success' if ok else 'failed',
                json.dumps({"lab_kunjungan_id": lab_kunjungan_id}),
                json.dumps(result),
                None if ok else json.dumps(result)
            ))

            if ok:
                success_count += 1

            all_results.append({
                "lab_kunjungan_id": lab_kunjungan_id,
                "status": "success" if ok else "failed",
                "result": result
            })

        conn.commit()

        # ===============================
        # FINAL RESULT
        # ===============================
        if success_count == 0:
            return jsonify({
                "error": "Tidak ada specimen yang berhasil",
                "detail": all_results
            }), 400

        return jsonify({
            "message": f"Berhasil kirim {success_count} specimen",
            "detail": all_results
        })

    except Exception as e:

        # 🔥 LOG ERROR GLOBAL
        try:
            cur.execute("""
                INSERT INTO satusehat_log (
                    kunjungan_id,
                    jenis_data,
                    status,
                    response,
                    error_message
                ) VALUES (%s,%s,%s,%s,%s)
            """, (
                kunjungan_id if 'kunjungan_id' in locals() else None,
                'specimen',
                'failed',
                json.dumps({"error": str(e)}),
                str(e)
            ))
            conn.commit()
        except:
            pass

        return jsonify({"error": str(e)}), 500

    finally:
        cur.close()
        conn.close()

@dashboard_satu_sehat_api.route("/observation-lab/send", methods=["POST"])
def send_observation_lab_manual():

    from routes.api.satu_sehat.observation_satusehat import send_observation_from_lab_hasil
    import json

    conn = get_db()
    cur = conn.cursor()

    try:
        data = request.json
        kunjungan_id = data.get("kunjungan_id")

        if not kunjungan_id:
            return jsonify({"error": "kunjungan_id wajib"}), 400

        # ===============================
        # AMBIL LAB HASIL
        # ===============================
        cur.execute("""
            SELECT lh.lab_hasil_id
            FROM lab_hasil_trx lh
            JOIN lab_kunjungan_trx lk ON lk.lab_kunjungan_id = lh.lab_kunjungan_id
            WHERE lk.kunjungan_id = %s
        """, (kunjungan_id,))

        rows = cur.fetchall()

        if not rows:
            return jsonify({"error": "Lab hasil tidak ditemukan"}), 404

        # ===============================
        # AMBIL PASIEN ID
        # ===============================
        cur.execute("""
            SELECT pasien_id
            FROM kunjungan_trx
            WHERE kunjungan_id = %s
        """, (kunjungan_id,))
        pasien_row = cur.fetchone()
        pasien_id = pasien_row[0] if pasien_row else None

        all_results = []
        success_count = 0

        # ===============================
        # LOOP LAB HASIL
        # ===============================
        for (lab_hasil_id,) in rows:

            ok, result = send_observation_from_lab_hasil(lab_hasil_id)

            # ===============================
            # LOG PER ITEM
            # ===============================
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
                'observation_lab',
                'success' if ok else 'failed',
                json.dumps({"lab_hasil_id": lab_hasil_id}),
                json.dumps(result),
                None if ok else json.dumps(result)
            ))

            if ok:
                success_count += 1

            all_results.append({
                "lab_hasil_id": lab_hasil_id,
                "status": "success" if ok else "failed",
                "result": result
            })

        conn.commit()

        # ===============================
        # FINAL RESULT
        # ===============================
        if success_count == 0:
            return jsonify({
                "error": "Tidak ada observation lab yang berhasil",
                "detail": all_results
            }), 400

        return jsonify({
            "message": f"Berhasil kirim {success_count} observation lab",
            "detail": all_results
        })

    except Exception as e:

        # 🔥 LOG ERROR GLOBAL
        try:
            cur.execute("""
                INSERT INTO satusehat_log (
                    kunjungan_id,
                    jenis_data,
                    status,
                    response,
                    error_message
                ) VALUES (%s,%s,%s,%s,%s)
            """, (
                kunjungan_id if 'kunjungan_id' in locals() else None,
                'observation_lab',
                'failed',
                json.dumps({"error": str(e)}),
                str(e)
            ))
            conn.commit()
        except:
            pass

        return jsonify({"error": str(e)}), 500

    finally:
        cur.close()
        conn.close()


@dashboard_satu_sehat_api.route("/diagnostic-report/send", methods=["POST"])
def send_diagnostic_report_manual():

    from routes.api.satu_sehat.diagnosticreport_satusehat import send_diagnostic_report_from_lab_hasil
    import json

    conn = get_db()
    cur = conn.cursor()

    try:
        data = request.json
        kunjungan_id = data.get("kunjungan_id")

        if not kunjungan_id:
            return jsonify({"error": "kunjungan_id wajib"}), 400

        # ===============================
        # AMBIL LAB HASIL
        # ===============================
        cur.execute("""
            SELECT lh.lab_hasil_id
            FROM lab_hasil_trx lh
            JOIN lab_kunjungan_trx lk ON lk.lab_kunjungan_id = lh.lab_kunjungan_id
            WHERE lk.kunjungan_id = %s
        """, (kunjungan_id,))

        rows = cur.fetchall()

        if not rows:
            return jsonify({"error": "Lab hasil tidak ditemukan"}), 404

        # ===============================
        # AMBIL PASIEN
        # ===============================
        cur.execute("""
            SELECT pasien_id
            FROM kunjungan_trx
            WHERE kunjungan_id = %s
        """, (kunjungan_id,))
        pasien_row = cur.fetchone()
        pasien_id = pasien_row[0] if pasien_row else None

        all_results = []
        success_count = 0

        # ===============================
        # LOOP
        # ===============================
        for (lab_hasil_id,) in rows:

            ok, result = send_diagnostic_report_from_lab_hasil(lab_hasil_id)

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
                'diagnostic_report',
                'success' if ok else 'failed',
                json.dumps({"lab_hasil_id": lab_hasil_id}),
                json.dumps(result),
                None if ok else json.dumps(result)
            ))

            if ok:
                success_count += 1

            all_results.append({
                "lab_hasil_id": lab_hasil_id,
                "status": "success" if ok else "failed",
                "result": result
            })

        conn.commit()

        if success_count == 0:
            return jsonify({
                "error": "Tidak ada diagnostic report yang berhasil",
                "detail": all_results
            }), 400

        return jsonify({
            "message": f"Berhasil kirim {success_count} diagnostic report",
            "detail": all_results
        })

    except Exception as e:

        try:
            cur.execute("""
                INSERT INTO satusehat_log (
                    kunjungan_id,
                    jenis_data,
                    status,
                    response,
                    error_message
                ) VALUES (%s,%s,%s,%s,%s)
            """, (
                kunjungan_id if 'kunjungan_id' in locals() else None,
                'diagnostic_report',
                'failed',
                json.dumps({"error": str(e)}),
                str(e)
            ))
            conn.commit()
        except:
            pass

        return jsonify({"error": str(e)}), 500

    finally:
        cur.close()
        conn.close()