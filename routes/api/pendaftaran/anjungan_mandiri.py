from flask import Blueprint, jsonify, request, session
from extensions.db import get_db
from flask import render_template

import requests

anjungan_mandiri_api = Blueprint(
    "anjungan_mandiri_api",
    __name__,
    url_prefix="/api/pendaftaran/anjungan_mandiri"
)

# ==========================================================
# CARI RENCANA KONTROL
# Bisa menggunakan:
# - Nomor Rencana Kontrol
# - NIK
# - Nomor Rekam Medis
# ==========================================================
@anjungan_mandiri_api.route("/cari", methods=["GET"])
def cari_rencana_kontrol():

    keyword = request.args.get("q", "").strip()

    if keyword == "":
        return jsonify({
            "success": False,
            "message": "Keyword tidak boleh kosong."
        }), 400

    conn = get_db()
    cur = conn.cursor()

    try:

        # ===========================================
        # Tentukan Jenis Pencarian
        # ===========================================

        if keyword.upper().startswith("RK"):

            jenis = "RK"

            where = """
                rk.nomor_rencana_kontrol = %s
            """

        elif keyword.isdigit() and len(keyword) == 16:

            jenis = "NIK"

            where = """
                p.nomor_identitas = %s
            """

        else:

            jenis = "RM"

            where = """
                p.no_rm = %s
            """

        # ===========================================
        # Query
        # ===========================================

        sql = f"""
            SELECT

                rk.rencana_kontrol_id,
                rk.nomor_rencana_kontrol,
                rk.tanggal_kontrol,
                rk.nomor_antrian,
                rk.status,

                -- PASIEN
                p.pasien_id,
                p.no_rm,
                p.identitas_id,
                p.nomor_identitas,
                p.nama_lengkap,
                p.jenis_kelamin,
                p.tempat_lahir,
                p.tanggal_lahir,
                p.alamat,
                p.kelurahan_id,
                p.no_telepon,
                p.pendidikan_id,
                p.pekerjaan_id,
                p.statusperkawinan_id,
                p.agama_id,
                p.golongan_darah,
                p.nama_ibu,

                -- RUANGAN
                r.ruangan_id,
                r.ruangan_nama,

                -- DOKTER
                d.dokter_id,

                TRIM(
                    COALESCE(d.gelar_depan || ' ','') ||
                    d.nama_dokter ||
                    COALESCE(' ' || d.gelar_belakang,'')
                ) AS nama_dokter,

                -- PEMBAYARAN
                cb.cara_bayar_id,
                cb.cara_bayar_nama,

                pj.penjamin_id,
                pj.penjamin_nama

            FROM rencana_kontrol_trx rk

            JOIN pasien_mst p
                ON p.pasien_id = rk.pasien_id

            JOIN ruangan_mst r
                ON r.ruangan_id = rk.ruangan_id

            JOIN dokter_mst d
                ON d.dokter_id = rk.dokter_id

            JOIN cara_bayar_mst cb
                ON cb.cara_bayar_id = rk.cara_bayar_id

            JOIN penjamin_mst pj
                ON pj.penjamin_id = rk.penjamin_id

            WHERE

                {where}

                AND rk.status='PLAN'
                AND rk.kunjungan_id IS NULL

                AND rk.tanggal_kontrol::date = CURRENT_DATE

            LIMIT 1
        """

        cur.execute(sql, (keyword,))

        row = cur.fetchone()

        if not row:

            return jsonify({

                "success": False,

                "message": "Rencana kontrol tidak ditemukan."

            })

        return jsonify({

            "success": True,

            "jenis_pencarian": jenis,

            "rencana_kontrol_id": row[0],
            "nomor_rencana_kontrol": row[1],
            "tanggal_kontrol": str(row[2]),
            "nomor_antrian": row[3],
            "status": row[4],

            # ===========================
            # DATA PASIEN
            # ===========================
            "pasien_id": row[5],
            "no_rm": row[6],
            "identitas_id": row[7],
            "nomor_identitas": row[8],
            "nama_lengkap": row[9],
            "jenis_kelamin": row[10],
            "tempat_lahir": row[11],
            "tanggal_lahir": str(row[12]) if row[12] else None,
            "alamat": row[13],
            "kelurahan_id": row[14],
            "no_telepon": row[15],
            "pendidikan_id": row[16],
            "pekerjaan_id": row[17],
            "statusperkawinan_id": row[18],
            "agama_id": row[19],
            "golongan_darah": row[20],
            "nama_ibu": row[21],

            # ===========================
            # RUANGAN
            # ===========================
            "ruangan_id": row[22],
            "ruangan": row[23],

            # ===========================
            # DOKTER
            # ===========================
            "dokter_id": row[24],
            "dokter": row[25],

            # ===========================
            # PEMBAYARAN
            # ===========================
            "cara_bayar_id": row[26],
            "cara_bayar": row[27],

            "penjamin_id": row[28],
            "penjamin": row[29],

        })

    except Exception as e:

        return jsonify({

            "success": False,

            "message": str(e)

        }), 500

    finally:

        cur.close()
        conn.close()

# ==========================================================
# FACE RECOGNITION
# ==========================================================
@anjungan_mandiri_api.route("/face", methods=["POST"])
def face_recognition():

    try:

        data = request.get_json(silent=True) or {}

        nomor_identitas = data.get("nomor_identitas", "").strip()
        anjungan_id = data.get("anjungan_id")

        if not anjungan_id:
            return jsonify({
                "success": False,
                "message": "Anjungan ID tidak dikirim."
            }), 400

        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                ip_address,
                port
            FROM anjungan_mst
            WHERE anjungan_id=%s
            AND is_aktif=TRUE
        """, (anjungan_id,))

        row = cur.fetchone()

        if not row:
            return jsonify({
                "success": False,
                "message": f"Anjungan ID {anjungan_id} tidak ditemukan."
            }), 404

        ip_address = row[0]
        port = row[1]

        print("====================================")
        print("ANJUNGAN ID :", anjungan_id)
        print("SMARTHEALTH CLIENT :", f"{ip_address}:{port}")
        print("NOMOR IDENTITAS :", nomor_identitas)
        print("TARGET URL :", f"http://{ip_address}:{port}/face")
        print("====================================")

        response = requests.post(
            f"http://{ip_address}:{port}/face",
            json={
                "nomor_identitas": nomor_identitas
            },
            timeout=10
        )

        return jsonify(response.json()), response.status_code

    except Exception as e:

        print("ERROR :", e)

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500
# ==========================================================
# FINGERPRINT
# ==========================================================
@anjungan_mandiri_api.route("/fingerprint", methods=["POST"])
def fingerprint():

    try:

        data = request.get_json(silent=True) or {}

        nomor_identitas = data.get("nomor_identitas", "").strip()
        anjungan_id = data.get("anjungan_id")

        if not anjungan_id:
            return jsonify({
                "success": False,
                "message": "Anjungan ID tidak dikirim."
            }), 400

        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                ip_address,
                port
            FROM anjungan_mst
            WHERE anjungan_id=%s
              AND is_aktif=TRUE
        """, (anjungan_id,))

        row = cur.fetchone()

        if not row:
            return jsonify({
                "success": False,
                "message": f"Anjungan ID {anjungan_id} tidak ditemukan."
            }), 404

        ip_address = row[0]
        port = row[1]

        print("====================================")
        print("ANJUNGAN ID :", anjungan_id)
        print("SMARTHEALTH CLIENT :", f"{ip_address}:{port}")
        print("NOMOR IDENTITAS :", nomor_identitas)
        print("TARGET URL :", f"http://{ip_address}:{port}/fingerprint")
        print("====================================")

        response = requests.post(
            f"http://{ip_address}:{port}/fingerprint",
            json={
                "nomor_identitas": nomor_identitas
            },
            timeout=10
        )

        return jsonify(response.json()), response.status_code

    except Exception as e:

        print("ERROR :", e)

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:

        try:
            cur.close()
            conn.close()
        except:
            pass


# ==========================================================
# PRINT KARTU KUNJUNGAN ANJUNGAN (NON BPJS)
# ==========================================================
@anjungan_mandiri_api.route("/print/kartu_kunjungan", methods=["GET"])
def print_kartu_kunjungan():

    pasien_id = request.args.get("pasien_id")
    kunjungan_id = request.args.get("kunjungan_id")

    if not pasien_id or not kunjungan_id:
        return "Parameter tidak lengkap."

    conn = get_db()
    cur = conn.cursor()

    try:

        cur.execute("""
            SELECT

                -- PROFIL RS
                rs.nama_rs,

                -- PASIEN
                p.no_rm,
                p.nama_lengkap,

                -- KUNJUNGAN
                kt.nomor_kunjungan,
                kt.tanggal_kunjungan,
                kt.nomor_antrian,

                -- POLI
                r.ruangan_nama,

                -- DOKTER
                TRIM(
                    COALESCE(d.gelar_depan || ' ','') ||
                    d.nama_dokter ||
                    COALESCE(' ' || d.gelar_belakang,'')
                ) AS nama_dokter,

                -- PEMBAYARAN
                cb.cara_bayar_nama

            FROM kunjungan_trx kt

            JOIN pasien_mst p
                ON p.pasien_id = kt.pasien_id

            JOIN ruangan_mst r
                ON r.ruangan_id = kt.ruangan_id

            JOIN dokter_mst d
                ON d.dokter_id = kt.dokter_id

            JOIN cara_bayar_mst cb
                ON cb.cara_bayar_id = kt.cara_bayar_id

            CROSS JOIN profil_rs rs

            WHERE
                kt.kunjungan_id = %s
                AND p.pasien_id = %s

            LIMIT 1

        """, (kunjungan_id, pasien_id))

        row = cur.fetchone()

        if not row:
            return "Data kunjungan tidak ditemukan."

        data = {
            "nama_rs": row[0],
            "no_rm": row[1],
            "nama_lengkap": row[2],
            "nomor_kunjungan": row[3],
            "tanggal_kunjungan": row[4],
            "nomor_antrian": row[5],
            "ruangan": row[6],
            "dokter": row[7],
            "cara_bayar": row[8]
        }

        return render_template(
            "print/anjungan_kunjungan.html",
            data=data
        )

    except Exception as e:

        return str(e), 500

    finally:

        cur.close()
        conn.close()


# ==========================================================
# STATUS BRIDGING RINGAN UNTUK KIOSK
# ==========================================================
@anjungan_mandiri_api.route("/bridging-status", methods=["GET"])
def kiosk_bridging_status():
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT COUNT(*)
            FROM bpjs_bridging_log
            WHERE created_at >= NOW() - INTERVAL '15 minutes'
              AND status_hasil IN ('GAGAL', 'TIMEOUT')
        """)
        recent_err = int(cur.fetchone()[0] or 0)
        return jsonify({
            "success": True,
            "ok": recent_err < 3,
            "recent_errors": recent_err,
            "label": "Bridging Normal" if recent_err < 3 else "Gangguan Bridging BPJS",
        })
    except Exception:
        return jsonify({"success": True, "ok": True, "recent_errors": 0, "label": "Bridging Normal"})
    finally:
        cur.close()
        conn.close()


def _mask_public_name(nama):
    parts = (nama or "").strip().split()
    if not parts:
        return "-"
    masked = []
    for idx, p in enumerate(parts):
        if idx == 0:
            masked.append(p)
        elif len(p) <= 2:
            masked.append(p[0] + "*")
        else:
            masked.append(p[:2] + "*" * min(4, len(p) - 2))
    return " ".join(masked)


# ==========================================================
# MOBILE JKN: LANGKAH 1 & 2 (CARI KODE BOOKING / IDENTITAS)
# ==========================================================
@anjungan_mandiri_api.route("/mjkn/cari", methods=["GET"])
def mjkn_cari_booking():
    kode = (request.args.get("kode_booking") or "").strip()
    identitas = (request.args.get("identitas") or "").strip()
    q = kode or identitas
    if not q:
        return jsonify({"success": False, "message": "Masukkan Kode Booking Mobile JKN, NIK, atau No. RM."}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        # 1. Cek di kunjungan_trx hari ini (berdasarkan nomor_kunjungan / no_rm / nomor_identitas)
        cur.execute("""
            SELECT k.kunjungan_id, k.nomor_kunjungan,
                   TO_CHAR(k.tanggal_kunjungan, 'YYYY-MM-DD') AS tgl,
                   TO_CHAR(k.tanggal_kunjungan, 'HH24:MI') AS jam,
                   k.nomor_antrian, k.status_antrian,
                   p.pasien_id, p.no_rm, p.nama_lengkap,
                   r.ruangan_nama,
                   TRIM(COALESCE(d.gelar_depan || ' ', '') || d.nama_dokter || COALESCE(', ' || d.gelar_belakang, '')) AS dokter_nama,
                   COALESCE(pen.penjamin_nama, 'BPJS') AS penjamin_nama
            FROM kunjungan_trx k
            JOIN pasien_mst p ON p.pasien_id = k.pasien_id
            JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
            LEFT JOIN dokter_mst d ON d.dokter_id = k.dokter_id
            LEFT JOIN penjamin_mst pen ON pen.penjamin_id = k.penjamin_id
            WHERE DATE(k.tanggal_kunjungan) = CURRENT_DATE
              AND k.batal_periksa_id IS NULL
              AND (
                  UPPER(k.nomor_kunjungan) = UPPER(%s)
                  OR p.no_rm = %s
                  OR p.nomor_identitas = %s
              )
            ORDER BY k.kunjungan_id DESC
            LIMIT 1
        """, (q, q, q))
        kr = cur.fetchone()
        if kr:
            return jsonify({
                "success": True,
                "source": "KUNJUNGAN",
                "data": {
                    "kunjungan_id": kr[0],
                    "rencana_kontrol_id": None,
                    "kode_booking": kode or kr[1],
                    "nomor_kunjungan": kr[1],
                    "tanggal": kr[2],
                    "jam": kr[3] or "08:00 - Selesai",
                    "nomor_antrian": kr[4],
                    "status_reservasi": "TERJADWAL MOBILE JKN",
                    "pasien_id": kr[6],
                    "no_rm": kr[7],
                    "nama_tampil": _mask_public_name(kr[8]),
                    "poli": kr[9],
                    "dokter": kr[10] or "-",
                    "penjamin": kr[11],
                },
            })

        # 2. Fallback cek di rencana_kontrol_trx hari ini
        cur.execute("""
            SELECT rk.rencana_kontrol_id, rk.nomor_rencana_kontrol,
                   TO_CHAR(rk.tanggal_kontrol, 'YYYY-MM-DD') AS tgl,
                   rk.nomor_antrian,
                   p.pasien_id, p.no_rm, p.nama_lengkap,
                   r.ruangan_nama,
                   TRIM(COALESCE(d.gelar_depan || ' ', '') || d.nama_dokter || COALESCE(', ' || d.gelar_belakang, '')) AS dokter_nama,
                   COALESCE(pj.penjamin_nama, 'BPJS') AS penjamin_nama
            FROM rencana_kontrol_trx rk
            JOIN pasien_mst p ON p.pasien_id = rk.pasien_id
            JOIN ruangan_mst r ON r.ruangan_id = rk.ruangan_id
            LEFT JOIN dokter_mst d ON d.dokter_id = rk.dokter_id
            LEFT JOIN penjamin_mst pj ON pj.penjamin_id = rk.penjamin_id
            WHERE DATE(rk.tanggal_kontrol) = CURRENT_DATE
              AND rk.status = 'PLAN'
              AND (
                  UPPER(rk.nomor_rencana_kontrol) = UPPER(%s)
                  OR p.no_rm = %s
                  OR p.nomor_identitas = %s
              )
            ORDER BY rk.rencana_kontrol_id DESC
            LIMIT 1
        """, (q, q, q))
        rr = cur.fetchone()
        if rr:
            return jsonify({
                "success": True,
                "source": "RENCANA_KONTROL",
                "data": {
                    "kunjungan_id": None,
                    "rencana_kontrol_id": rr[0],
                    "kode_booking": kode or rr[1],
                    "nomor_kunjungan": rr[1],
                    "tanggal": rr[2],
                    "jam": "08:00 - Selesai",
                    "nomor_antrian": rr[3],
                    "status_reservasi": "RESERVASI KONTROL / MJKN",
                    "pasien_id": rr[4],
                    "no_rm": rr[5],
                    "nama_tampil": _mask_public_name(rr[6]),
                    "poli": rr[7],
                    "dokter": rr[8] or "-",
                    "penjamin": rr[9],
                },
            })

        return jsonify({
            "success": False,
            "message": f"Reservasi / jadwal hari ini untuk '{q}' tidak ditemukan. Silakan periksa Kode Booking atau hubungi loket.",
        }), 404
    finally:
        cur.close()
        conn.close()


# ==========================================================
# MOBILE JKN: LANGKAH 3 (KONFIRMASI CHECK-IN & LOG BPJS)
# ==========================================================
@anjungan_mandiri_api.route("/mjkn/checkin", methods=["POST"])
def mjkn_confirm_checkin():
    from routes.api.admin.monitoring_bpjs import log_bpjs_bridging
    data = request.get_json(silent=True) or {}
    kunjungan_id = data.get("kunjungan_id")
    rencana_kontrol_id = data.get("rencana_kontrol_id")
    kode_booking = (data.get("kode_booking") or "").strip()

    if not kunjungan_id and not rencana_kontrol_id:
        return jsonify({"success": False, "message": "Data reservasi tidak valid"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        if kunjungan_id:
            cur.execute("""
                UPDATE kunjungan_trx
                SET status_antrian = 'ANTRIAN', updated_at = NOW()
                WHERE kunjungan_id = %s
                RETURNING kunjungan_id, nomor_kunjungan, nomor_antrian, pasien_id, ruangan_id, dokter_id
            """, (int(kunjungan_id),))
            kr = cur.fetchone()
            if not kr:
                return jsonify({"success": False, "message": "Kunjungan tidak ditemukan"}), 404
            kid, no_kunj, no_antri, pid, rid, did = kr
        else:
            cur.execute("""
                SELECT pasien_id, ruangan_id, dokter_id, cara_bayar_id, penjamin_id, nomor_antrian
                FROM rencana_kontrol_trx
                WHERE rencana_kontrol_id = %s
            """, (int(rencana_kontrol_id),))
            rk = cur.fetchone()
            if not rk:
                return jsonify({"success": False, "message": "Rencana kontrol tidak ditemukan"}), 404
            pid, rid, did, cb_id, pj_id, rk_antri = rk
            cur.execute("""
                INSERT INTO kunjungan_trx (
                    pasien_id, tanggal_kunjungan, ruangan_id, dokter_id,
                    cara_bayar_id, penjamin_id, users_id,
                    status_pengunjung, status_kunjungan, status_antrian,
                    nomor_antrian, created_at
                ) VALUES (%s, NOW(), %s, %s, %s, %s, 1, 'LAMA', 'RAWAT JALAN', 'ANTRIAN', %s, NOW())
                RETURNING kunjungan_id, nomor_kunjungan, nomor_antrian
            """, (pid, rid, did, cb_id, pj_id, rk_antri))
            kid, no_kunj, no_antri = cur.fetchone()
            cur.execute("""
                UPDATE rencana_kontrol_trx
                SET status = 'ARRIVED', kunjungan_id = %s, updated_at = NOW()
                WHERE rencana_kontrol_id = %s
            """, (kid, int(rencana_kontrol_id)))

        cur.execute("""
            SELECT p.no_rm, p.nama_lengkap, r.ruangan_nama,
                   TRIM(COALESCE(d.gelar_depan || ' ', '') || d.nama_dokter || COALESCE(', ' || d.gelar_belakang, ''))
            FROM pasien_mst p
            JOIN ruangan_mst r ON r.ruangan_id = %s
            LEFT JOIN dokter_mst d ON d.dokter_id = %s
            WHERE p.pasien_id = %s
        """, (rid, did, pid))
        info = cur.fetchone()
        conn.commit()

        log_bpjs_bridging(
            layanan="ANTREAN",
            endpoint="/api/pendaftaran/anjungan_mandiri/mjkn/checkin",
            method="POST",
            kunjungan_id=kid,
            no_kunjungan=no_kunj,
            no_rm=info[0] if info else "",
            nama_pasien=info[1] if info else "",
            http_status=200,
            bpjs_code="200",
            status_hasil="SUKSES",
            pesan_singkat=f"Check-in Mobile JKN ({kode_booking or no_kunj}) berhasil — Antrean #{no_antri}.",
            request_payload={"kode_booking": kode_booking, "kunjungan_id": kid},
            response_payload={"nomor_antrian": no_antri, "nomor_kunjungan": no_kunj},
        )

        return jsonify({
            "success": True,
            "data": {
                "kunjungan_id": kid,
                "nomor_kunjungan": no_kunj,
                "nomor_antrian": no_antri,
                "kode_booking": kode_booking or no_kunj,
                "no_rm": info[0] if info else "-",
                "nama_tampil": _mask_public_name(info[1] if info else "-"),
                "poli": info[2] if info else "-",
                "dokter": (info[3] or "-") if info else "-",
            },
        })
    except Exception as e:
        conn.rollback()
        log_bpjs_bridging(
            layanan="ANTREAN",
            endpoint="/api/pendaftaran/anjungan_mandiri/mjkn/checkin",
            method="POST",
            kunjungan_id=kunjungan_id,
            http_status=500,
            bpjs_code="500",
            status_hasil="GAGAL",
            pesan_singkat=f"Gagal check-in Mobile JKN: {str(e)}",
            request_payload=data,
            response_payload={"error": str(e)},
        )
        return jsonify({"success": False, "message": str(e)}), 500
    finally:
        cur.close()
        conn.close()
