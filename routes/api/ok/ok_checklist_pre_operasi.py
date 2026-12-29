
from flask import Blueprint, jsonify, session
from extensions.db import get_db


ok_checklist_pre_operasi_api = Blueprint(
    "ok_checklist_pre_operasi_api",
    __name__
)


# ============================================================
# BEDAH CENTRAL - GET DETAIL CHECKLIST PRE OPERASI
# ============================================================

@ok_checklist_pre_operasi_api.route(
    "/api/soap/bedah-central/checklist-pre-operasi/detail/<int:order_id>",
    methods=["GET"]
)
def get_detail_checklist_pre_operasi(order_id):

    conn = None
    cur = None

    try:

        # ====================================================
        # 1. VALIDASI LOGIN
        # ====================================================

        if "users_id" not in session:
            return jsonify({
                "success": False,
                "msg": "Sesi login sudah berakhir."
            }), 401

        conn = get_db()
        cur = conn.cursor()

        # ====================================================
        # 2. AMBIL DATA RENCANA OPERASI + IDENTITAS PASIEN
        # ====================================================

        cur.execute("""
            SELECT
                o.ok_rencana_operasi_id,
                o.ok_nomor_rencana,
                o.soap_id,
                o.tanggal_rencana_operasi,
                o.kunjungan_id,
                o.kunjungan_inap_id,
                o.pasien_id,
                o.dokter_id,
                o.status,

                -- IDENTITAS PASIEN
                p.no_rm,
                p.nama_lengkap,
                p.jenis_kelamin,
                p.tanggal_lahir,
                p.alamat,

                -- ALAMAT LENGKAP
                kl.nama_kelurahan,
                kl.kode_pos,
                kc.nama_kecamatan,
                kk.nama_kotakabupaten,
                pv.nama_provinsi,

                -- DOKTER BEDAH
                d.nama_dokter,
                d.gelar_depan,
                d.gelar_belakang

            FROM public.ok_rencana_operasi_trx o

            INNER JOIN public.pasien_mst p
                ON p.pasien_id = o.pasien_id

            LEFT JOIN public.kelurahan_mst kl
                ON kl.kelurahan_id = p.kelurahan_id

            LEFT JOIN public.kecamatan_mst kc
                ON kc.kecamatan_id = kl.kecamatan_id

            LEFT JOIN public.kotakabupaten_mst kk
                ON kk.kotakabupaten_id = kc.kotakabupaten_id

            LEFT JOIN public.provinsi_mst pv
                ON pv.provinsi_id = kk.provinsi_id

            LEFT JOIN public.dokter_mst d
                ON d.dokter_id = o.dokter_id

            WHERE o.ok_rencana_operasi_id = %s

            LIMIT 1

        """, (order_id,))

        row = cur.fetchone()

        if not row:
            return jsonify({
                "success": False,
                "exists": False,
                "msg": "Rencana operasi tidak ditemukan.",
                "data": None
            }), 404

        (
            rencana_id,
            nomor_rencana,
            soap_id,
            tanggal_operasi,
            kunjungan_id,
            kunjungan_inap_id,
            pasien_id,
            dokter_id,
            status,

            no_rm,
            nama_pasien,
            jenis_kelamin,
            tanggal_lahir,
            alamat,

            nama_kelurahan,
            kode_pos,
            nama_kecamatan,
            nama_kota,
            nama_provinsi,

            nama_dokter,
            gelar_depan,
            gelar_belakang

        ) = row

        # ====================================================
        # 3. SUSUN ALAMAT LENGKAP
        # ====================================================

        alamat_lengkap = ", ".join(
            str(x).strip()
            for x in [
                alamat,
                f"Kel. {nama_kelurahan}" if nama_kelurahan else None,
                f"Kec. {nama_kecamatan}" if nama_kecamatan else None,
                nama_kota,
                nama_provinsi,
                f"Kode Pos {kode_pos}" if kode_pos else None
            ]
            if x
        )

        # ====================================================
        # 4. AMBIL DETAIL TINDAKAN OPERASI
        # ====================================================

        cur.execute("""
            SELECT
                ok_rencana_operasi_detail_id,
                tindakan_id,
                qty,
                keterangan

            FROM public.ok_rencana_operasi_detail_trx

            WHERE ok_rencana_operasi_id = %s

            ORDER BY ok_rencana_operasi_detail_id ASC

        """, (order_id,))

        detail_rows = cur.fetchall()

        detail_tindakan = [
            {
                "ok_rencana_operasi_detail_id": r[0],
                "tindakan_id": r[1],
                "qty": float(r[2] or 0),
                "keterangan": r[3]
            }
            for r in detail_rows
        ]

        # ====================================================
        # 5. AMBIL PEMERIKSAAN FISIK SOAP
        # ====================================================

        kondisi_fisik = None

        if soap_id:

            cur.execute("""
                SELECT
                    td_sistolik,
                    td_diastolik,
                    nadi,
                    rr,
                    suhu,
                    saturasi

                FROM public.soap_fisik_trx

                WHERE soap_id = %s

                LIMIT 1

            """, (soap_id,))

            fisik = cur.fetchone()

            if fisik:
                kondisi_fisik = {
                    "td_sistolik": fisik[0],
                    "td_diastolik": fisik[1],
                    "nadi": fisik[2],
                    "rr": fisik[3],
                    "suhu": float(fisik[4]) if fisik[4] is not None else None,
                    "spo2": fisik[5]
                }

        # ====================================================
        # 6. RESPONSE
        # ====================================================

        data = {

            "ok_rencana_operasi_id": rencana_id,
            "ok_nomor_rencana": nomor_rencana,
            "soap_id": soap_id,
            "tanggal_rencana_operasi": (
                tanggal_operasi.strftime("%Y-%m-%d %H:%M:%S")
                if tanggal_operasi else None
            ),
            "status": status,

            "pasien": {
                "pasien_id": pasien_id,
                "no_rm": no_rm,
                "nama_lengkap": nama_pasien,
                "jenis_kelamin": jenis_kelamin,
                "tanggal_lahir": (
                    tanggal_lahir.strftime("%Y-%m-%d")
                    if tanggal_lahir else None
                ),
                "alamat": alamat_lengkap
            },

            "operasi": {
                "dokter_id": dokter_id,
                "dokter_bedah": " ".join(
                    str(x).strip()
                    for x in [
                        gelar_depan,
                        nama_dokter,
                        gelar_belakang
                    ]
                    if x
                ),
                "dokter_anestesi": None,
                "detail_tindakan": detail_tindakan
            },

            "kondisi_fisik": kondisi_fisik

        }

        return jsonify({
            "success": True,
            "exists": True,
            "msg": "Data checklist pre operasi berhasil diambil.",
            "data": data
        }), 200

    except Exception as e:

        print(
            "[ERROR GET CHECKLIST PRE OPERASI]:",
            e
        )

        return jsonify({
            "success": False,
            "exists": False,
            "msg": "Gagal mengambil data checklist pre operasi.",
            "detail": str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()
