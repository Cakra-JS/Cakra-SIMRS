from flask import Blueprint, request, jsonify, session
from extensions.db import get_db
from datetime import date

pembayaran_tagihan_pasien_api = Blueprint(
    "pembayaran_tagihan_pasien_api",
    __name__,
    url_prefix="/api/kasir/pembayaran_tagihan_pasien"
)

from routes.api.akuntansi.jurnal_pembayaran import create_jurnal_pembayaran_internal


@pembayaran_tagihan_pasien_api.route("/list", methods=["GET"])
def list_pembayaran_tagihan():
    try:
        conn = get_db()
        cur = conn.cursor()

        # =========================
        # PARAMETER
        # =========================
        start_date = request.args.get("start_date")
        end_date   = request.args.get("end_date")
        search     = request.args.get("search", "").strip()
        instalasi  = request.args.get("instalasi")
        ruangan    = request.args.get("ruangan")
        penjamin   = request.args.get("penjamin")

        if not start_date or not end_date:
            today = date.today().strftime("%Y-%m-%d")
            start_date = start_date or today
            end_date   = end_date or today

        params = [start_date, end_date]
        filters = []

        if search:
            filters.append("""
                (
                    p.no_rm ILIKE %s OR
                    p.nama_lengkap ILIKE %s OR
                    k.nomor_kunjungan ILIKE %s
                )
            """)
            like = f"%{search}%"
            params.extend([like, like, like])

        if instalasi:
            filters.append("im.instalasi_id = %s")
            params.append(instalasi)

        if ruangan:
            filters.append("r.ruangan_id = %s")
            params.append(ruangan)

        if penjamin:
            filters.append("pj.penjamin_id = %s")
            params.append(penjamin)

        filter_sql = ""
        if filters:
            filter_sql = " AND " + " AND ".join(filters)

        # =====================================================
        # 1. QUERY KUNJUNGAN
        # =====================================================
        cur.execute(f"""
            SELECT
                k.kunjungan_id,
                k.nomor_kunjungan,
                k.tanggal_kunjungan,
                p.no_rm,
                p.nama_lengkap,
                k.umur,
                im.instalasi_nama,
                r.ruangan_nama,
                TRIM(
                    COALESCE(d.gelar_depan || ' ', '') ||
                    COALESCE(d.nama_dokter, '') ||
                    COALESCE(' ' || d.gelar_belakang, '')
                ) AS dokter,
                k.nomor_antrian,
                k.status_antrian,
                cb.cara_bayar_nama,
                pj.penjamin_nama,

                COALESCE(t.total_tindakan, 0) AS total_tindakan,
                COALESCE(o.total_obat, 0) AS total_obat,
                COALESCE(pb.total_diskon, 0) AS diskon,
                COALESCE(pb.total_pembulatan, 0) AS pembulatan,
                COALESCE(pb.total_pembayaran, 0) AS total_pembayaran,

                GREATEST(
                    (
                        COALESCE(t.total_tindakan, 0)
                      + COALESCE(o.total_obat, 0)
                      + COALESCE(bhp.total_bhpmhp, 0)
                      + COALESCE(pb.total_pembulatan, 0)
                      - COALESCE(pb.total_diskon, 0)
                    )
                    - COALESCE(pb.total_pembayaran, 0),
                    0
                ) AS sisa_tagihan,

                COALESCE(er.resep_pending, 0) AS resep_pending,
                er.nomor_eresep,
                er.tanggal_eresep,

                -- TOTAL BHP/BMHP
                COALESCE(bhp.total_bhpmhp, 0) AS total_bhpmhp

            FROM kunjungan_trx k
            JOIN pasien_mst p
                ON p.pasien_id = k.pasien_id
            JOIN ruangan_mst r
                ON r.ruangan_id = k.ruangan_id
            JOIN instalasi_mst im
                ON im.instalasi_id = r.instalasi_id
            LEFT JOIN dokter_mst d
                ON d.dokter_id = k.dokter_id
            JOIN cara_bayar_mst cb
                ON cb.cara_bayar_id = k.cara_bayar_id
            LEFT JOIN penjamin_mst pj
                ON pj.penjamin_id = k.penjamin_id

            LEFT JOIN (
                SELECT
                    kunjungan_id,
                    SUM(subtotal) AS total_tindakan
                FROM kunjungan_detail
                GROUP BY kunjungan_id
            ) t ON t.kunjungan_id = k.kunjungan_id

            LEFT JOIN (
                SELECT
                    et.kunjungan_id,
                    SUM(op.grand_total) AS total_obat
                FROM eresep_trx et
                JOIN obat_penjualan_trx op
                    ON op.obat_penjualan_id = et.obat_penjualan_id
                GROUP BY et.kunjungan_id
            ) o ON o.kunjungan_id = k.kunjungan_id

            LEFT JOIN (
                SELECT
                    kunjungan_id,
                    SUM(total_dibayar) AS total_pembayaran,
                    SUM(pembulatan) AS total_pembulatan,
                    SUM(diskon_pelayanan) AS total_diskon
                FROM pembayaran_kunjungan_trx
                GROUP BY kunjungan_id
            ) pb ON pb.kunjungan_id = k.kunjungan_id

            -- =================================================
            -- PENGAMBILAN PENJUALAN BHP/BMHP
            -- =================================================
            LEFT JOIN (
                SELECT
                    bh.kunjungan_id,
                    SUM(bd.subtotal) AS total_bhpmhp
                FROM obat_penjualan_bhp_trx bh
                JOIN obat_penjualan_bhp_detail bd
                    ON bd.obat_penjualan_bhp_id =
                       bh.obat_penjualan_bhp_id
                GROUP BY bh.kunjungan_id
            ) bhp ON bhp.kunjungan_id = k.kunjungan_id

            LEFT JOIN (
                SELECT
                    kunjungan_id,
                    COUNT(*) AS resep_pending,
                    MAX(nomor_eresep) AS nomor_eresep,
                    MAX(created_at) AS tanggal_eresep
                FROM eresep_trx
                WHERE obat_penjualan_id IS NULL
                GROUP BY kunjungan_id
            ) er ON er.kunjungan_id = k.kunjungan_id

            WHERE
                k.batal_periksa_id IS NULL
                AND DATE(k.tanggal_kunjungan) BETWEEN %s AND %s
                {filter_sql}

            ORDER BY k.tanggal_kunjungan DESC
        """, params)

        rows = cur.fetchall()

        data = []

        for r in rows:
            data.append({
                "ref_id": r[0],
                "jenis_transaksi": "KUNJUNGAN",

                "kunjungan_id": r[0],
                "nomor_kunjungan": r[1],
                "tanggal_kunjungan": r[2].strftime("%Y-%m-%d %H:%M") if r[2] else None,
                "no_rm": r[3],
                "nama_pasien": r[4],
                "umur": r[5],
                "instalasi_nama": r[6],
                "ruangan": r[7],
                "dokter": r[8],
                "nomor_antrian": r[9],
                "status_antrian": r[10],
                "cara_bayar": r[11],
                "penjamin": r[12],

                "total_tindakan": float(r[13]),
                "total_obat": float(r[14]),
                "diskon": float(r[15]),
                "pembulatan": float(r[16]),
                "total_pembayaran": float(r[17]),
                "sisa_tagihan": float(r[18]),

                "resep_pending": int(r[19]),
                "nomor_eresep": r[20],
                "tanggal_eresep": r[21].strftime("%Y-%m-%d %H:%M") if r[21] else None,

                "total_bhpmhp": float(r[22])
            })

        # =====================================================
        # 2. RESEP BEBAS (TETAP)
        # =====================================================
        cur.execute("""
            SELECT
                ob.obat_penjualan_bebas_id,
                ob.no_penjualan,
                ob.tanggal_penjualan,
                ob.pasien_nama,
                rm.ruangan_nama,

                SUM(obd.subtotal) AS total_tagihan,

                COALESCE(
                    SUM(
                        CASE
                            WHEN obd.pembayaran_kunjungan_id IS NOT NULL
                            THEN obd.subtotal
                            ELSE 0
                        END
                    ),
                    0
                ) AS total_dibayar

            FROM obat_penjualan_bebas_trx ob
            JOIN obat_penjualan_bebas_detail obd
                ON obd.obat_penjualan_bebas_id =
                   ob.obat_penjualan_bebas_id
            JOIN ruangan_mst rm
                ON rm.ruangan_id = ob.ruangan_farmasi_id

            WHERE DATE(ob.tanggal_penjualan) BETWEEN %s AND %s

            GROUP BY
                ob.obat_penjualan_bebas_id,
                ob.no_penjualan,
                ob.tanggal_penjualan,
                ob.pasien_nama,
                rm.ruangan_nama

            ORDER BY ob.tanggal_penjualan DESC
        """, (start_date, end_date))

        bebas_rows = cur.fetchall()

        for r in bebas_rows:

            total = float(r[5])
            dibayar = float(r[6])
            sisa = max(total - dibayar, 0)

            cur.execute("""
                SELECT COALESCE(SUM(pembulatan), 0)
                FROM pembayaran_kunjungan_trx
                WHERE obat_penjualan_bebas_id = %s
            """, (r[0],))

            pembulatan = cur.fetchone()[0] or 0

            data.append({
                "ref_id": r[0],
                "jenis_transaksi": "RESEP_BEBAS",

                "kunjungan_id": None,
                "nomor_kunjungan": r[1],
                "tanggal_kunjungan": r[2].strftime("%Y-%m-%d %H:%M") if r[2] else None,
                "no_rm": None,
                "nama_pasien": r[3],
                "umur": None,
                "instalasi_nama": "APOTEK",
                "ruangan": r[4],
                "dokter": "-",
                "nomor_antrian": None,
                "status_antrian": "LUNAS" if sisa == 0 else "MENUNGGU_BAYAR",
                "cara_bayar": "UMUM",
                "penjamin": "UMUM",

                "total_tindakan": 0,
                "total_obat": total,
                "total_bhpmhp": 0,
                "diskon": 0,
                "pembulatan": float(pembulatan),
                "total_pembayaran": dibayar,
                "sisa_tagihan": sisa,

                "resep_pending": 0,
                "nomor_eresep": None,
                "tanggal_eresep": None
            })

        cur.close()
        conn.close()

        return jsonify(data)

    except Exception as e:
        print("🔥 ERROR LIST PEMBAYARAN:", e)
        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500



@pembayaran_tagihan_pasien_api.route("/detail/<int:kunjungan_id>", methods=["GET"])
def detail_pembayaran(kunjungan_id):
    try:
        conn = get_db()
        cur = conn.cursor()

        # =====================================================
        # HEADER KUNJUNGAN
        # =====================================================
        cur.execute("""
            SELECT
                k.kunjungan_id,
                k.nomor_kunjungan,
                k.tanggal_kunjungan,
                p.no_rm,
                p.nama_lengkap,
                k.umur,
                im.instalasi_nama,
                r.ruangan_nama,
                TRIM(
                    COALESCE(d.gelar_depan || ' ', '') ||
                    COALESCE(d.nama_dokter, '') ||
                    COALESCE(' ' || d.gelar_belakang, '')
                ) AS dokter,
                cb.cara_bayar_nama,
                pj.penjamin_nama
            FROM kunjungan_trx k
            JOIN pasien_mst p ON p.pasien_id = k.pasien_id
            JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
            JOIN instalasi_mst im ON im.instalasi_id = r.instalasi_id
            LEFT JOIN dokter_mst d ON d.dokter_id = k.dokter_id
            JOIN cara_bayar_mst cb ON cb.cara_bayar_id = k.cara_bayar_id
            LEFT JOIN penjamin_mst pj ON pj.penjamin_id = k.penjamin_id
            WHERE k.kunjungan_id = %s
        """, (kunjungan_id,))

        header = cur.fetchone()

        if not header:
            return jsonify({
                "message": "Kunjungan tidak ditemukan"
            }), 404

        header_data = {
            "kunjungan_id": header[0],
            "nomor_kunjungan": header[1],
            "tanggal_kunjungan": header[2].strftime("%Y-%m-%d %H:%M"),
            "no_rm": header[3],
            "nama_pasien": header[4],
            "umur": header[5],
            "instalasi": header[6],
            "ruangan": header[7],
            "dokter": header[8],
            "cara_bayar": header[9],
            "penjamin": header[10],
        }

        # =====================================================
        # TINDAKAN
        # =====================================================
        cur.execute("""
            SELECT
                k.kunjungan_detail_id,
                k.kunjungan_id,
                tm.tindakan_nama,
                k.jumlah,
                k.harga,
                k.subtotal,
                k.tanggal_tindakan,
                rm.ruangan_nama,
                TRIM(
                    COALESCE(d.gelar_depan || ' ', '') ||
                    COALESCE(d.nama_dokter, '') ||
                    COALESCE(' ' || d.gelar_belakang, '')
                ) AS dokter
            FROM kunjungan_detail k
            JOIN tindakan_mst tm ON tm.tindakan_id = k.tindakan_id
            JOIN ruangan_mst rm ON rm.ruangan_id = k.ruangan_id
            LEFT JOIN dokter_mst d ON d.dokter_id = k.dokter_id
            WHERE k.kunjungan_id = %s
              AND k.pembayaran_kunjungan_id IS NULL
              AND k.jumlah > 0
            ORDER BY k.tanggal_tindakan, k.kunjungan_detail_id
        """, (kunjungan_id,))

        tindakan = [{
            "kunjungan_detail_id": r[0],
            "kunjungan_id": r[1],
            "nama": r[2],
            "jumlah": r[3],
            "harga": float(r[4] or 0),
            "subtotal": float(r[5] or 0),
            "tgl_tindakan": r[6].strftime("%Y-%m-%d %H:%M") if r[6] else None,
            "ruangan": r[7],
            "dokter": r[8]
        } for r in cur.fetchall()]

        # =====================================================
        # OBAT
        # =====================================================
        cur.execute("""
            SELECT
                op.obat_penjualan_id,
                op.no_penjualan,
                op.tanggal_penjualan,
                rm.ruangan_nama,
                op.total_subtotal,
                op.total_diskon,
                op.total_ppn,
                op.total_tuslah,
                op.total_embalase,
                op.grand_total,
                TRIM(
                    COALESCE(d.gelar_depan || ' ', '') ||
                    COALESCE(d.nama_dokter, '') ||
                    COALESCE(' ' || d.gelar_belakang, '')
                ) AS dokter
            FROM eresep_trx et
            JOIN obat_penjualan_trx op
                ON op.obat_penjualan_id = et.obat_penjualan_id
            JOIN ruangan_mst rm
                ON rm.ruangan_id = op.ruangan_farmasi_id
            LEFT JOIN dokter_mst d
                ON d.dokter_id = et.dokter_id
            WHERE et.kunjungan_id = %s
              AND op.pembayaran_kunjungan_id IS NULL
            ORDER BY op.tanggal_penjualan
        """, (kunjungan_id,))

        obat = [
            {
                "obat_penjualan_id": r[0],
                "no_penjualan": r[1],
                "tgl_transaksi": r[2].strftime("%Y-%m-%d %H:%M") if r[2] else None,
                "ruangan": r[3],
                "total_subtotal": float(r[4] or 0),
                "total_diskon": float(r[5] or 0),
                "total_ppn": float(r[6] or 0),
                "total_tuslah": float(r[7] or 0),
                "total_embalase": float(r[8] or 0),
                "grand_total": float(r[9] or 0),
                "dokter": r[10]
            }
            for r in cur.fetchall()
        ]

        # =====================================================
        # BHP / BMHP - HEADER
        # =====================================================
        cur.execute("""
            SELECT
                bh.obat_penjualan_bhp_id,
                bh.kunjungan_id,
                bh.ruangan_id,
                rm.ruangan_nama,
                bh.total_subtotal,
                bh.total_ppn,
                bh.grand_total,
                bh.keterangan,
                bh.created_at
            FROM obat_penjualan_bhp_trx bh
            JOIN ruangan_mst rm
                ON rm.ruangan_id = bh.ruangan_id
            WHERE bh.kunjungan_id = %s
              AND bh.pembayaran_kunjungan_id IS NULL
            ORDER BY
                rm.ruangan_nama,
                bh.created_at,
                bh.obat_penjualan_bhp_id
        """, (kunjungan_id,))

        bhp_headers = cur.fetchall()

        bhpmhp = []

        # =====================================================
        # BHP / BMHP - DETAIL ITEM
        # =====================================================
        for bh in bhp_headers:

            obat_penjualan_bhp_id = bh[0]

            cur.execute("""
                SELECT
                    bd.obat_penjualan_bhp_detail_id,
                    bd.obat_id,
                    om.nama_obat,
                    bd.qty,
                    bd.harga_jual,
                    bd.ppn_persen,
                    bd.ppn_rp,
                    bd.subtotal
                FROM obat_penjualan_bhp_detail bd
                JOIN obat_mst om
                    ON om.obat_id = bd.obat_id
                WHERE bd.obat_penjualan_bhp_id = %s
                ORDER BY bd.obat_penjualan_bhp_detail_id
            """, (obat_penjualan_bhp_id,))

            detail_bhp = [
                {
                    "obat_penjualan_bhp_detail_id": r[0],
                    "obat_id": r[1],
                    "nama_obat": r[2],
                    "qty": float(r[3] or 0),
                    "harga_jual": float(r[4] or 0),
                    "ppn_persen": float(r[5] or 0),
                    "ppn_rp": float(r[6] or 0),
                    "subtotal": float(r[7] or 0)
                }
                for r in cur.fetchall()
            ]

            bhpmhp.append({
                "obat_penjualan_bhp_id": bh[0],
                "kunjungan_id": bh[1],
                "ruangan_id": bh[2],
                "ruangan": bh[3],
                "total_subtotal": float(bh[4] or 0),
                "total_ppn": float(bh[5] or 0),
                "grand_total": float(bh[6] or 0),
                "keterangan": bh[7],
                "tgl_transaksi": bh[8].strftime("%Y-%m-%d %H:%M") if bh[8] else None,
                "detail": detail_bhp
            })

        # =====================================================
        # RESPONSE
        # =====================================================
        cur.close()
        conn.close()

        return jsonify({
            "header": header_data,
            "tindakan": tindakan,
            "obat": obat,
            "bhpmhp": bhpmhp
        })

    except Exception as e:
        print("🔥 ERROR DETAIL PEMBAYARAN:", e)

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500


@pembayaran_tagihan_pasien_api.route("/detail-resep-bebas/<int:penjualan_id>", methods=["GET"])
def detail_resep_bebas(penjualan_id):
    try:
        conn = get_db()
        cur = conn.cursor()

        # =========================
        # HEADER
        # =========================
        cur.execute("""
            SELECT
                ob.obat_penjualan_bebas_id,
                ob.no_penjualan,
                ob.tanggal_penjualan,
                ob.pasien_nama,
                rm.ruangan_nama
            FROM obat_penjualan_bebas_trx ob
            JOIN ruangan_mst rm
                ON rm.ruangan_id = ob.ruangan_farmasi_id
            WHERE ob.obat_penjualan_bebas_id = %s
        """, (penjualan_id,))

        header = cur.fetchone()

        if not header:
            return jsonify({"message": "Transaksi tidak ditemukan"}), 404

        header_data = {
            "kunjungan_id": None,
            "nomor_kunjungan": header[1],
            "tanggal_kunjungan": header[2].strftime("%Y-%m-%d %H:%M"),
            "no_rm": "-",
            "nama_pasien": header[3],
            "umur": "-",
            "instalasi": "APOTEK",
            "ruangan": header[4],
            "dokter": "-",
            "cara_bayar": "UMUM",
            "penjamin": "UMUM"
        }

        # =========================
        # DETAIL OBAT
        # =========================
        cur.execute("""
            SELECT
                obd.obat_penjualan_bebas_detail_id,
                om.nama_obat,
                obd.qty,
                obd.harga_jual,
                obd.diskon_rp,
                obd.ppn_rp,
                obd.subtotal
            FROM obat_penjualan_bebas_detail obd
            JOIN obat_mst om
                ON om.obat_id = obd.obat_id
            WHERE obd.obat_penjualan_bebas_id = %s
              AND obd.pembayaran_kunjungan_id IS NULL
            ORDER BY obd.obat_penjualan_bebas_detail_id
        """, (penjualan_id,))

        rows = cur.fetchall()

        # 🔥 kalau tidak ada detail → return kosong
        if not rows:
            cur.close()
            conn.close()
        
            return jsonify({
                "header": header_data,
                "items": []
            })

        total_subtotal = 0
        items_detail = []

        for r in rows:
            total_subtotal += float(r[6])

            items_detail.append({
                "nama_obat": r[1],
                "qty": r[2],
                "diskon": float(r[4]),
                "ppn": float(r[5]),
                "subtotal": float(r[6])
            })

        items = [{
            "obat_penjualan_id": penjualan_id,
            "no_penjualan": header[1],
            "tgl_transaksi": header[2].strftime("%Y-%m-%d %H:%M"),
            "dokter": "-",
            "subtotal": total_subtotal,
            "detail": items_detail
        }]

        cur.close()
        conn.close()

        return jsonify({
            "header": header_data,
            "items": items
        })

    except Exception as e:
        print("🔥 ERROR DETAIL RESEP BEBAS:", e)
        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

@pembayaran_tagihan_pasien_api.route("/obat-detail-bebas/<int:penjualan_id>", methods=["GET"])
def detail_item_obat_bebas(penjualan_id):
    try:
        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                om.nama_obat,
                obd.qty,
                obd.hpp_avg,
                obd.harga_jual,
                obd.diskon_rp,
                obd.ppn_rp,
                obd.subtotal
            FROM obat_penjualan_bebas_detail obd
            JOIN obat_mst om
                ON om.obat_id = obd.obat_id
            WHERE obd.obat_penjualan_bebas_id = %s
                    and obd.pembayaran_kunjungan_id is null
        """, (penjualan_id,))

        items = [
            {
                "nama_obat": r[0],
                "qty": r[1],
                "harga_satuan": float(r[2]),
                "harga": float(r[3]),
                "diskon": float(r[4]),
                "ppn": float(r[5]),
                "subtotal": float(r[6])
            }
            for r in cur.fetchall()
        ]

        cur.close()
        conn.close()

        return jsonify(items)

    except Exception as e:
        print("🔥 ERROR DETAIL OBAT BEBAS:", e)
        return jsonify({"status": "error", "message": str(e)}), 500
    
@pembayaran_tagihan_pasien_api.route("/obat-detail/<int:obat_penjualan_id>", methods=["GET"])
def detail_item_obat(obat_penjualan_id):
    try:
        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                om.nama_obat,
                opd.qty_dilayani,
                opd.hpp_avg,
                opd.harga_jual,
                opd.diskon_rp,
                opd.ppn_rp,
                opd.subtotal
            FROM obat_penjualan_detail opd
            JOIN obat_mst om ON om.obat_id = opd.obat_id
            WHERE opd.obat_penjualan_id = %s
            ORDER BY opd.obat_penjualan_detail_id
        """, (obat_penjualan_id,))

        items = [
            {
                "nama_obat": r[0],
                "qty": r[1],
                "harga_satuan": float(r[2]),
                "harga": float(r[3]),
                "diskon": float(r[4]),
                "ppn": float(r[5]),
                "subtotal": float(r[6])
            }
            for r in cur.fetchall()
        ]

        cur.close()
        conn.close()

        return jsonify(items)

    except Exception as e:
        print("🔥 ERROR DETAIL OBAT:", e)
        return jsonify({"status": "error", "message": str(e)}), 500

@pembayaran_tagihan_pasien_api.route("/cara-bayar-keluar", methods=["GET"])
def list_cara_bayar_keluar():
    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT cara_bayar_keluar_id, cara_bayar_keluar_kode, cara_bayar_keluar_nama
        FROM cara_bayar_keluar_mst
        WHERE status = true
        ORDER BY cara_bayar_keluar_id
    """)

    data = [
        {
            "id": r[0],
            "kode": r[1],
            "nama": r[2]
        }
        for r in cur.fetchall()
    ]

    cur.close()
    conn.close()
    return jsonify(data)

@pembayaran_tagihan_pasien_api.route(
    "/cara-bayar-keluar/<string:kode>/detail",
    methods=["GET"]
)
def detail_cara_bayar_keluar(kode):
    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
        d.cara_bayar_keluar_detail_id,
        d.channel_kode,
        d.channel_nama
        FROM cara_bayar_keluar_mst m
        JOIN cara_bayar_keluar_detail d
            ON d.cara_bayar_keluar_id = m.cara_bayar_keluar_id
        WHERE m.cara_bayar_keluar_kode = %s
          AND d.status = true
        ORDER BY d.channel_nama
    """, (kode.upper(),))

    data = [
        {
            "id": r[0],
            "kode": r[1],
            "nama": r[2]
        }
        for r in cur.fetchall()
    ]

    cur.close()
    conn.close()
    return jsonify(data)

@pembayaran_tagihan_pasien_api.route('/instalasi_by_role', methods=['GET'])
def get_instalasi_by_role():
    try:
        # Ambil role_id dari session login
        role_id = session.get('role_id') 
        
        # Validasi jika session kosong (user belum login/session habis)
        if not role_id:
            return jsonify({"status": "error", "message": "Session expired, silahkan login kembali"}), 401

        conn = get_db()
        cur = conn.cursor()
        
        query = """
            SELECT DISTINCT i.instalasi_id, i.instalasi_nama 
            FROM instalasi_mst i
            JOIN ruangan_mst r ON r.instalasi_id = i.instalasi_id
            JOIN role_klinik_map rkm ON rkm.ruangan_id = r.ruangan_id
            WHERE rkm.role_id = %s and i.instalasi_id in ('1','2') 
            ORDER BY i.instalasi_nama ASC
        """
        
        cur.execute(query, (role_id,))
        rows = cur.fetchall()
        
        data = [{"id": r[0], "nama": r[1]} for r in rows]
        
        cur.close()
        conn.close()
        return jsonify(data)
        
    except Exception as e:
        print("🔥 ERROR LOAD INSTALASI BY ROLE:", e)
        return jsonify({"status": "error", "message": str(e)}), 500

@pembayaran_tagihan_pasien_api.route('/ruangan_by_role', methods=['GET'])
def get_ruangan_by_role():
    try:
        # 1. Ambil role_id dari session
        role_id = session.get('role_id')
        if not role_id:
            return jsonify({"status": "error", "message": "Session habis"}), 401

        # 2. Ambil parameter instalasi_id dari request query
        instalasi_id = request.args.get("instalasi_id")
        if not instalasi_id:
            return jsonify([]) # Kembalikan list kosong jika instalasi belum dipilih

        conn = get_db()
        cur = conn.cursor()
        
        # 3. Query: Join ruangan_mst dengan role_klinik_map
        query = """
            SELECT DISTINCT r.ruangan_id, r.ruangan_nama 
            FROM ruangan_mst r
            JOIN role_klinik_map rkm ON rkm.ruangan_id = r.ruangan_id
            WHERE rkm.role_id = %s 
              AND r.instalasi_id = %s
            ORDER BY r.ruangan_nama ASC
        """
        
        cur.execute(query, (role_id, instalasi_id))
        rows = cur.fetchall()
        
        data = [{"id": r[0], "nama": r[1]} for r in rows]
        
        cur.close()
        conn.close()
        return jsonify(data)
        
    except Exception as e:
        print("🔥 ERROR LOAD RUANGAN BY ROLE:", e)
        return jsonify({"status": "error", "message": str(e)}), 500


@pembayaran_tagihan_pasien_api.route('/penjamin_list', methods=['GET'])
def get_penjamin_list():
    try:
        conn = get_db()
        cur = conn.cursor()
        
        # Query mengambil data penjamin yang aktif
        query = """
            SELECT cara_bayar_id, cara_bayar_nama 
            FROM cara_bayar_mst 
            where status = true
            ORDER BY cara_bayar_mst ASC
        """
        
        cur.execute(query)
        rows = cur.fetchall()
        
        data = [{"id": r[0], "nama": r[1]} for r in rows]
        
        cur.close()
        conn.close()
        return jsonify(data)
        
    except Exception as e:
        print("🔥 ERROR LOAD PENJAMIN:", e)
        return jsonify({"status": "error", "message": str(e)}), 500

@pembayaran_tagihan_pasien_api.route("/save", methods=["POST"])
def simpan_pembayaran():
    conn = None
    try:
        data = request.json
        users_id = session.get("users_id")

        if not users_id:
            return jsonify({"message": "Session habis"}), 401

        # =====================================================
        # 🔹 DETEKSI JENIS TRANSAKSI
        # =====================================================
        kunjungan_id = data.get("kunjungan_id")
        resep_bebas_id = data.get("obat_penjualan_bebas_id")

        if not kunjungan_id and not resep_bebas_id:
            return jsonify({"message": "kunjungan_id atau obat_penjualan_bebas_id wajib ada"}), 400

        conn = get_db()
        cur = conn.cursor()
        conn.autocommit = False

        # =====================================================
        # 1️⃣ HITUNG TOTAL PEMBAYARAN (TUNAI + NON TUNAI)
        # =====================================================
        total_semua_bayar = 0
        for m in data.get("metode_bayar", []):
            total_semua_bayar += float(m.get("nominal", 0))

        pembulatan = float(data.get("pembulatan", 0))
        total_semua_bayar += pembulatan

        # =====================================================
        # 2️⃣ INSERT HEADER PEMBAYARAN
        # =====================================================
        cur.execute("""
            INSERT INTO pembayaran_kunjungan_trx (
                kunjungan_id,
                obat_penjualan_bebas_id,
                users_id,
            
                total_tindakan,
            
                total_obat,
                total_diskon_obat,
                total_ppn_obat,
                total_tuslah,
                total_embalase,
                grand_total_obat,
            
                diskon_pelayanan,
                klaim_bpjs,
                klaim_asuransi,
                deposit,
            
                total_dibayar,
                pembulatan,
                keterangan
            )
            VALUES (
                %s,%s,%s,
                %s,
                %s,%s,%s,%s,%s,%s,
                %s,%s,%s,%s,
                %s,%s,%s
            )
            RETURNING pembayaran_kunjungan_id, no_pembayaran
        """, (
            kunjungan_id,
            resep_bebas_id,
            users_id,

            data.get("total_tindakan", 0),

            data.get("total_obat", 0),
            data.get("total_diskon_obat", 0),
            data.get("total_ppn_obat", 0),
            data.get("total_tuslah", 0),
            data.get("total_embalase", 0),
            data.get("grand_total_obat", 0),

            data.get("diskon_pelayanan", 0),
            data.get("klaim_bpjs", 0),
            data.get("klaim_asuransi", 0),
            data.get("deposit", 0),

            total_semua_bayar,
            pembulatan,
            data.get("keterangan")
        ))

        pembayaran_id, no_pembayaran = cur.fetchone()

        # =====================================================
        # 3️⃣ INSERT METODE BAYAR
        # =====================================================
        for m in data.get("metode_bayar", []):
            cur.execute("""
                INSERT INTO pembayaran_kunjungan_metode_trx (
                    pembayaran_kunjungan_id,
                    cara_bayar_keluar_id,
                    cara_bayar_keluar_detail_id,
                    nominal,
                    no_referensi
                )
                VALUES (%s,%s,%s,%s,%s)
            """, (
                pembayaran_id,
                m["cara_bayar_keluar_id"],
                m.get("cara_bayar_keluar_detail_id"),
                m.get("nominal", 0),
                m.get("no_referensi")
            ))
        # =====================================================
        # 3A. GENERATE JURNAL PEMBAYARAN
        # =====================================================
        jurnal_id = create_jurnal_pembayaran_internal(
            pembayaran_kunjungan_id=pembayaran_id,
            created_by=users_id,
            conn=conn,
            cur=cur
        )
        # =====================================================
        # 4️⃣ UPDATE TINDAKAN (KHUSUS KUNJUNGAN)
        # =====================================================
        if kunjungan_id and data.get("tindakan_ids"):
            cur.execute("""
                UPDATE kunjungan_detail
                SET pembayaran_kunjungan_id = %s
                WHERE kunjungan_detail_id = ANY(%s)
                  AND pembayaran_kunjungan_id IS NULL
            """, (pembayaran_id, data["tindakan_ids"]))

        # =====================================================
        # 5️⃣ UPDATE OBAT RESEP DOKTER (KUNJUNGAN)
        # =====================================================
        if kunjungan_id and data.get("obat_ids"):
            cur.execute("""
                UPDATE obat_penjualan_trx
                SET pembayaran_kunjungan_id = %s
                WHERE obat_penjualan_id = ANY(%s)
                  AND pembayaran_kunjungan_id IS NULL
            """, (pembayaran_id, data["obat_ids"]))

        # =====================================================
        # 5A️⃣ UPDATE BHP / BMHP
        # =====================================================
        if kunjungan_id and data.get("bhpmhp_ids"):
            cur.execute("""
                UPDATE obat_penjualan_bhp_trx
                SET pembayaran_kunjungan_id = %s
                WHERE obat_penjualan_bhp_id = ANY(%s)
                  AND kunjungan_id = %s
                  AND pembayaran_kunjungan_id IS NULL
            """, (
                pembayaran_id,
                data["bhpmhp_ids"],
                kunjungan_id
            ))

        # =====================================================
        # 6️⃣ UPDATE OBAT RESEP BEBAS
        # =====================================================
        if resep_bebas_id:
            cur.execute("""
                UPDATE obat_penjualan_bebas_detail
                SET pembayaran_kunjungan_id = %s
                WHERE obat_penjualan_bebas_id = %s
                  AND pembayaran_kunjungan_id IS NULL
            """, (pembayaran_id, resep_bebas_id))

        # =====================================================
        # 7️⃣ HITUNG SISA TAGIHAN (KUNJUNGAN)
        # =====================================================
        sisa_tagihan = 0

        if kunjungan_id:

            cur.execute("""
                SELECT
                    GREATEST(
                        (
                            COALESCE(t.total_tindakan, 0)
                          + COALESCE(o.total_obat, 0)
                          + COALESCE(b.total_bhpmhp, 0)
                          + COALESCE(pb.total_pembulatan, 0)
                          - COALESCE(pb.total_diskon, 0)
                        )
                        - COALESCE(pb.total_pembayaran, 0),
                        0
                    ) AS sisa_tagihan
                FROM kunjungan_trx k

                LEFT JOIN (
                    SELECT kunjungan_id, SUM(subtotal) AS total_tindakan
                    FROM kunjungan_detail
                    GROUP BY kunjungan_id
                ) t ON t.kunjungan_id = k.kunjungan_id

                LEFT JOIN (
                    SELECT et.kunjungan_id, SUM(op.grand_total) AS total_obat
                    FROM eresep_trx et
                    JOIN obat_penjualan_trx op
                        ON op.obat_penjualan_id = et.obat_penjualan_id
                    GROUP BY et.kunjungan_id
                ) o ON o.kunjungan_id = k.kunjungan_id

                LEFT JOIN (
                    SELECT
                        kunjungan_id,
                        SUM(grand_total) AS total_bhpmhp
                    FROM obat_penjualan_bhp_trx
                    WHERE pembayaran_kunjungan_id IS NULL
                    GROUP BY kunjungan_id
                ) b ON b.kunjungan_id = k.kunjungan_id

                LEFT JOIN (
                    SELECT
                        kunjungan_id,
                        SUM(total_dibayar) AS total_pembayaran,
                        SUM(pembulatan) AS total_pembulatan,
                        SUM(diskon_pelayanan) AS total_diskon
                    FROM pembayaran_kunjungan_trx
                    GROUP BY kunjungan_id
                ) pb ON pb.kunjungan_id = k.kunjungan_id

                WHERE k.kunjungan_id = %s
            """, (kunjungan_id,))

            sisa_tagihan = cur.fetchone()[0] or 0

        # =====================================================
        # 8️⃣ HITUNG SISA TAGIHAN (RESEP BEBAS)
        # =====================================================
        if resep_bebas_id:

            cur.execute("""
                SELECT
                    GREATEST(
                        SUM(subtotal)
                        - COALESCE(SUM(CASE
                            WHEN pembayaran_kunjungan_id IS NOT NULL
                            THEN subtotal ELSE 0 END),0),
                        0
                    )
                FROM obat_penjualan_bebas_detail
                WHERE obat_penjualan_bebas_id = %s
            """, (resep_bebas_id,))

            sisa_tagihan = cur.fetchone()[0] or 0

        # =====================================================
        # 9️⃣ JIKA LUNAS → UPDATE STATUS
        # =====================================================
        if kunjungan_id and sisa_tagihan == 0:
            cur.execute("""
                UPDATE kunjungan_trx
                SET status_antrian = 'LUNAS',
                    updated_at = NOW()
                WHERE kunjungan_id = %s
            """, (kunjungan_id,))

        conn.commit()

        return jsonify({
            "status": "success",
            "no_pembayaran": no_pembayaran,
            "sisa_tagihan": float(sisa_tagihan)
        })

    except Exception as e:
        if conn:
            conn.rollback()

        print("🔥 ERROR SIMPAN PEMBAYARAN:", e)

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

@pembayaran_tagihan_pasien_api.route(
    "/jumlah-pembayaran/<string:jenis>/<int:ref_id>",
    methods=["GET"]
)
def get_jumlah_pembayaran(jenis, ref_id):
    try:
        conn = get_db()
        cur = conn.cursor()

        total = 0

        # =========================
        # PEMBAYARAN KUNJUNGAN
        # =========================
        if jenis == "KUNJUNGAN":
            cur.execute("""
                SELECT COALESCE(SUM(p.total_dibayar), 0)
                FROM pembayaran_kunjungan_trx p
                WHERE p.kunjungan_id = %s
            """, (ref_id,))

            row = cur.fetchone()
            total = row[0] if row and row[0] else 0

        # =========================
        # PEMBAYARAN RESEP BEBAS
        # =========================
        elif jenis == "RESEP_BEBAS":
            cur.execute("""
                SELECT COALESCE(SUM(p.total_dibayar), 0)
                FROM pembayaran_kunjungan_trx p
                WHERE p.obat_penjualan_bebas_id = %s
            """, (ref_id,))

            row = cur.fetchone()
            total = row[0] if row and row[0] else 0

        cur.close()
        conn.close()

        return jsonify({
            "ref_id": ref_id,
            "jenis": jenis,
            "jumlah_pembayaran": float(total)
        })

    except Exception as e:
        print("🔥 ERROR JUMLAH PEMBAYARAN:", e)
        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500
    

@pembayaran_tagihan_pasien_api.route(
    "/pembayaran-detail/<string:jenis>/<int:ref_id>",
    methods=["GET"]
)
def pembayaran_detail(jenis, ref_id):
    try:
        conn = get_db()
        cur = conn.cursor()

        # =========================
        # HEADER PEMBAYARAN
        # =========================
        if jenis == "KUNJUNGAN":

            cur.execute("""
                SELECT
                    pembayaran_kunjungan_id,
                    no_pembayaran,
                    created_at,

                    total_tindakan,

                    total_obat,
                    total_diskon_obat,
                    total_ppn_obat,
                    total_tuslah,
                    total_embalase,
                    grand_total_obat,

                    diskon_pelayanan,
                    pembulatan,
                    total_dibayar,

                    obat_penjualan_bebas_id

                FROM pembayaran_kunjungan_trx
                WHERE kunjungan_id = %s
                ORDER BY created_at
            """, (ref_id,))

        elif jenis == "RESEP_BEBAS":

            cur.execute("""
                SELECT
                    pembayaran_kunjungan_id,
                    no_pembayaran,
                    created_at,

                    total_tindakan,

                    total_obat,
                    total_diskon_obat,
                    total_ppn_obat,
                    total_tuslah,
                    total_embalase,
                    grand_total_obat,

                    diskon_pelayanan,
                    pembulatan,
                    total_dibayar,

                    obat_penjualan_bebas_id

                FROM pembayaran_kunjungan_trx
                WHERE obat_penjualan_bebas_id = %s
                ORDER BY created_at
            """, (ref_id,))

        else:
            return jsonify({
                "status": "error",
                "message": "Jenis transaksi tidak valid"
            }), 400

        pembayaran_rows = cur.fetchall()
        hasil = []

        for p in pembayaran_rows:

            pembayaran_id = p[0]
            resep_bebas_id = p[13]

            # =========================
            # TINDAKAN
            # =========================
            cur.execute("""
                SELECT
                    tm.tindakan_nama,
                    kd.jumlah,
                    kd.harga,
                    kd.subtotal
                FROM kunjungan_detail kd
                JOIN tindakan_mst tm
                    ON tm.tindakan_id = kd.tindakan_id
                WHERE kd.pembayaran_kunjungan_id = %s
                ORDER BY kd.kunjungan_detail_id
            """, (pembayaran_id,))

            tindakan = [
                {
                    "nama": r[0],
                    "jumlah": r[1],
                    "harga": float(r[2] or 0),
                    "subtotal": float(r[3] or 0)
                }
                for r in cur.fetchall()
            ]

            # =========================
            # OBAT RESEP DOKTER
            # =========================
            cur.execute("""
                SELECT
                    om.nama_obat,
                    opd.qty_dilayani,
                    opd.hpp_avg,
                    opd.diskon_rp,
                    opd.ppn_rp,
                    opd.harga_jual,
                    opd.subtotal
                FROM obat_penjualan_trx op
                JOIN obat_penjualan_detail opd
                    ON opd.obat_penjualan_id = op.obat_penjualan_id
                JOIN obat_mst om
                    ON om.obat_id = opd.obat_id
                WHERE op.pembayaran_kunjungan_id = %s
                ORDER BY opd.obat_penjualan_detail_id
            """, (pembayaran_id,))

            obat = [
                {
                    "nama": r[0],
                    "qty": r[1],
                    "harga_satuan": float(r[2] or 0),
                    "diskon_rp": float(r[3] or 0),
                    "ppn_rp": float(r[4] or 0),
                    "harga": float(r[5] or 0),
                    "subtotal": float(r[6] or 0)
                }
                for r in cur.fetchall()
            ]

            # =========================
            # OBAT RESEP BEBAS
            # =========================
            if resep_bebas_id:

                cur.execute("""
                    SELECT
                        om.nama_obat,
                        obd.qty,
                        obd.hpp_avg,
                        obd.diskon_rp,
                        obd.ppn_rp,
                        obd.harga_jual,
                        obd.subtotal
                    FROM obat_penjualan_bebas_detail obd
                    JOIN obat_mst om
                        ON om.obat_id = obd.obat_id
                    WHERE obd.pembayaran_kunjungan_id = %s
                    ORDER BY obd.obat_penjualan_bebas_detail_id
                """, (pembayaran_id,))

                obat_bebas = [
                    {
                        "nama": r[0],
                        "qty": r[1],
                        "harga_satuan": float(r[2] or 0),
                        "diskon_rp": float(r[3] or 0),
                        "ppn_rp": float(r[4] or 0),
                        "harga": float(r[5] or 0),
                        "subtotal": float(r[6] or 0)
                    }
                    for r in cur.fetchall()
                ]

                obat.extend(obat_bebas)

            # =========================
            # BHP / BMHP
            # =========================
            cur.execute("""
                SELECT
                    om.nama_obat,
                    bd.qty,
                    bd.harga_jual,
                    bd.ppn_rp,
                    bd.subtotal
                FROM obat_penjualan_bhp_trx bh
                JOIN obat_penjualan_bhp_detail bd
                    ON bd.obat_penjualan_bhp_id =
                       bh.obat_penjualan_bhp_id
                JOIN obat_mst om
                    ON om.obat_id = bd.obat_id
                WHERE bh.pembayaran_kunjungan_id = %s
                ORDER BY bd.obat_penjualan_bhp_id
            """, (pembayaran_id,))

            bhpmhp = [
                {
                    "nama": r[0],
                    "qty": float(r[1] or 0),
                    "harga": float(r[2] or 0),
                    "ppn_rp": float(r[3] or 0),
                    "subtotal": float(r[4] or 0)
                }
                for r in cur.fetchall()
            ]

            # =========================
            # METODE BAYAR
            # =========================
            cur.execute("""
                SELECT
                    cbk.cara_bayar_keluar_nama,
                    COALESCE(cbkd.channel_nama, '-') AS channel,
                    m.nominal
                FROM pembayaran_kunjungan_metode_trx m
                JOIN cara_bayar_keluar_mst cbk
                    ON cbk.cara_bayar_keluar_id = m.cara_bayar_keluar_id
                LEFT JOIN cara_bayar_keluar_detail cbkd
                    ON cbkd.cara_bayar_keluar_detail_id = m.cara_bayar_keluar_detail_id
                WHERE m.pembayaran_kunjungan_id = %s
            """, (pembayaran_id,))

            metode = [
                {
                    "nama": r[0],
                    "channel": r[1],
                    "nominal": float(r[2] or 0)
                }
                for r in cur.fetchall()
            ]

            # =========================
            # HASIL DETAIL PEMBAYARAN
            # =========================
            hasil.append({
                "no_pembayaran": p[1],
                "tanggal": p[2].strftime("%Y-%m-%d %H:%M"),

                "total_tindakan": float(p[3] or 0),

                "total_obat": float(p[4] or 0),
                "total_diskon_obat": float(p[5] or 0),
                "total_ppn_obat": float(p[6] or 0),
                "total_tuslah": float(p[7] or 0),
                "total_embalase": float(p[8] or 0),
                "grand_total_obat": float(p[9] or 0),

                "diskon": float(p[10] or 0),
                "pembulatan": float(p[11] or 0),
                "total_dibayar": float(p[12] or 0),

                "tindakan": tindakan,
                "obat": obat,

                # TAMBAHAN BHP / BMHP
                "bhpmhp": bhpmhp,
                "total_bhpmhp": sum(
                    item["subtotal"] for item in bhpmhp
                ),

                "metode": metode
            })

        cur.close()
        conn.close()

        return jsonify(hasil)

    except Exception as e:
        print("🔥 ERROR DETAIL PEMBAYARAN:", e)

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

