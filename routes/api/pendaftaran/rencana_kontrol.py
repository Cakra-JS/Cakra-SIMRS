from flask import Blueprint, jsonify, request
from extensions.db import get_db
from datetime import date

rencana_kontrol_api = Blueprint(
    "rencana_kontrol_api",
    __name__,
    url_prefix="/api/pendaftaran/rencana_kontrol"
)


@rencana_kontrol_api.route("/list", methods=["GET"])
def list_rencana_kontrol():
    try:
        conn = get_db()
        cur = conn.cursor()

        # ================= FILTER =================
        start  = request.args.get("start_date")
        end    = request.args.get("end_date")
        search = request.args.get("search", "").strip()

        params = []
        filter_sql = ""

        if start and end:
            filter_sql += " AND rk.tanggal_kontrol::date BETWEEN %s AND %s"
            params.extend([start, end])

        if search:
            filter_sql += """
                AND (
                    p.no_rm ILIKE %s OR
                    p.nama_lengkap ILIKE %s OR
                    rk.nomor_rencana_kontrol ILIKE %s
                )
            """
            like = f"%{search}%"
            params.extend([like, like, like])

        # ================= QUERY =================
        cur.execute(f"""
            SELECT
                rk.rencana_kontrol_id,
                rk.nomor_rencana_kontrol,

                p.no_rm,
                p.nama_lengkap,

                rk.tanggal_kontrol,

                cm.cara_bayar_nama,
                COALESCE(pen.penjamin_nama, '-') AS penjamin,

                -- 🔥 KUNJUNGAN SEBELUMNYA (ASAL)
                k_asal.kunjungan_id,
                k_asal.nomor_kunjungan,
                k_asal.tanggal_kunjungan,

                r_asal.ruangan_nama,

                TRIM(
                    COALESCE(d_asal.gelar_depan || ' ', '') ||
                    d_asal.nama_dokter ||
                    COALESCE(' ' || d_asal.gelar_belakang, '')
                ) AS dokter_asal,

                cm_asal.cara_bayar_nama,
                COALESCE(pen_asal.penjamin_nama, '-') AS penjamin_asal,

                -- 🔥 KUNJUNGAN SEKARANG
                k.kunjungan_id,
                k.nomor_kunjungan,

                r.ruangan_nama,

                TRIM(
                    COALESCE(d.gelar_depan || ' ', '') ||
                    d.nama_dokter ||
                    COALESCE(' ' || d.gelar_belakang, '')
                ) AS dokter_nama,

                rk.keterangan,
                rk.nomor_antrian

            FROM rencana_kontrol_trx rk

            JOIN pasien_mst p 
                ON p.pasien_id = rk.pasien_id

            LEFT JOIN cara_bayar_mst cm 
                ON cm.cara_bayar_id = rk.cara_bayar_id

            LEFT JOIN penjamin_mst pen 
                ON pen.penjamin_id = rk.penjamin_id

            LEFT JOIN kunjungan_pulang_trx kp 
                ON kp.kunjungan_pulang_id = rk.kunjungan_pulang_id AND NOT kp.dibatalkan

            LEFT JOIN kunjungan_trx k_asal
                ON k_asal.kunjungan_id = kp.kunjungan_id

            LEFT JOIN ruangan_mst r_asal
                ON r_asal.ruangan_id = k_asal.ruangan_id

            LEFT JOIN dokter_mst d_asal
                ON d_asal.dokter_id = k_asal.dokter_id

            LEFT JOIN cara_bayar_mst cm_asal
                ON cm_asal.cara_bayar_id = k_asal.cara_bayar_id

            LEFT JOIN penjamin_mst pen_asal
                ON pen_asal.penjamin_id = k_asal.penjamin_id

            LEFT JOIN kunjungan_trx k 
                ON k.kunjungan_id = rk.kunjungan_id

            LEFT JOIN ruangan_mst r 
                ON r.ruangan_id = rk.ruangan_id

            LEFT JOIN dokter_mst d 
                ON d.dokter_id = rk.dokter_id

            WHERE 1=1
            {filter_sql}

            ORDER BY rk.rencana_kontrol_id DESC
            LIMIT 500
        """, params)

        rows = cur.fetchall()

        cur.close()
        conn.close()

        # ================= FORMAT =================
        hasil = []
        for r in rows:

            sudah_daftar = True if r[14] else False

            hasil.append({
                "id": r[0],
                "nomor_kontrol": r[1],

                "no_rm": r[2],
                "nama_pasien": r[3],

                "tanggal_kontrol": r[4].strftime("%Y-%m-%d") if r[4] else "-",

                "cara_bayar": r[5],
                "penjamin": r[6],

                # 🔥 KUNJUNGAN DARI
                "kunjungan_dari": {
                    "id": r[7] or "-",
                    "nomor": r[8] or "-",
                    "tanggal": r[9].strftime("%Y-%m-%d %H:%M") if r[9] else "-",
                    "ruangan": r[10] or "-",
                    "dokter": r[11] or "-",
                    "cara_bayar": r[12] or "-",
                    "penjamin": r[13] or "-"
                },

                # 🔥 KUNJUNGAN SEKARANG + STATUS
                "kunjungan_sekarang": {
                    "id": r[14] or None,
                    "nomor": r[15] or "-",
                    "status": "SUDAH" if sudah_daftar else "BELUM"
                },

                # 🔥 FLAG UTAMA (buat tombol frontend)
                "sudah_daftar": sudah_daftar,

                "ruangan": r[16] or "-",
                "dokter": r[17] or "-",

                "keterangan": r[18] or "-",
                "nomor_antrian": r[19] or "-"
            })

        return jsonify(hasil)

    except Exception as e:
        print("\n🔥 ERROR API RENCANA KONTROL:", e, "\n")
        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500