from flask import Blueprint, request, jsonify, current_app, session
from extensions.db import get_db
from decimal import Decimal, InvalidOperation
from datetime import date
from decimal import Decimal


# =====================================================
# BLUEPRINT PEMBAYARAN SUPPLIER
# =====================================================

pembayaran_supplier_bp = Blueprint(
    "pembayaran_supplier_bp",
    __name__,
    url_prefix="/api/keuangan/pembayaran-supplier"
)


# =====================================================
# HELPER: FORMAT ANGKA
# =====================================================

def angka(value):
    return float(value or 0)


# =====================================================
# API: LIST TAGIHAN PENERIMAAN SUPPLIER
#
# SUMBER:
# - Gudang Farmasi
# - Gudang Umum (menyusul)
# - Gizi (menyusul)
#
# DATA:
# - HEADER PENERIMAAN
# - AGREGAT TOTAL DETAIL
#
# TIDAK MENGAMBIL BARIS DETAIL OBAT
# =====================================================


# =====================================================
# API: LIST TAGIHAN PENERIMAAN SUPPLIER
#
# SUMBER:
# - Gudang Farmasi
# - Inventaris
# - Gizi (menyusul)
#
# DATA:
# - HEADER PENERIMAAN
# - AGREGAT TOTAL DETAIL / HEADER
#
# TIDAK MENGAMBIL BARIS DETAIL OBAT
# =====================================================

@pembayaran_supplier_bp.route("/tagihan/list", methods=["GET"])
def list_tagihan_supplier():

    conn = None
    cur = None

    try:

        # =================================================
        # 1. PARAMETER FILTER
        # =================================================

        start = request.args.get("start")
        end = request.args.get("end")
        search = request.args.get("q", "").strip()

        unit = request.args.get("unit", "SEMUA").upper()

        # =================================================
        # 2. VALIDASI TANGGAL
        # =================================================

        if start:
            try:
                date.fromisoformat(start)
            except ValueError:
                return jsonify({
                    "status": "error",
                    "message": "Format tanggal awal tidak valid."
                }), 400

        if end:
            try:
                date.fromisoformat(end)
            except ValueError:
                return jsonify({
                    "status": "error",
                    "message": "Format tanggal akhir tidak valid."
                }), 400

        if start and end and start > end:
            return jsonify({
                "status": "error",
                "message": "Tanggal awal tidak boleh melebihi tanggal akhir."
            }), 400

        # =================================================
        # 3. VALIDASI UNIT
        # =================================================

        daftar_unit = (
            "SEMUA",
            "FARMASI",
            "INVENTARIS",
            "GIZI",
            "BANK_DARAH"
        )

        if unit not in daftar_unit:
            return jsonify({
                "status": "error",
                "message": "Filter unit tidak valid."
            }), 400

        # =================================================
        # 4. KONEKSI DATABASE
        # =================================================

        conn = get_db()
        cur = conn.cursor()

        # =================================================
        # 5. QUERY HEADER PENERIMAAN + REKAP PEMBAYARAN
        # =================================================

        query_list = []
        params = []

        # =================================================
        # 5A. SUMBER FARMASI
        # =================================================

        if unit in ("SEMUA", "FARMASI"):

            query_farmasi = """

                SELECT

                    -- 0: KODE UNIT UNTUK PROSES API DETAIL
                    'FARMASI' AS unit_kode,

                    -- 1: NAMA RUANGAN UNTUK DITAMPILKAN
                    r.ruangan_nama AS unit_nama,

                    -- 2 - 6: HEADER
                    p.penerimaan_id,
                    p.nomor_penerimaan,
                    p.tanggal_masuk,
                    p.supplier_id,
                    p.nomor_faktur,

                    -- 7: SUPPLIER
                    s.supplier_nama,

                    -- 8 - 12: AGREGAT DETAIL
                    COALESCE(
                        SUM(d.harga_beli * d.qty_masuk),
                        0
                    ) AS total_harga,

                    COALESCE(
                        SUM(d.diskon_rp),
                        0
                    ) AS total_diskon,

                    COALESCE(
                        SUM(d.ppn_rp),
                        0
                    ) AS total_ppn,

                    COALESCE(
                        SUM(d.pph_rp),
                        0
                    ) AS total_pph,

                    COALESCE(
                        SUM(d.hpp * d.qty_masuk),
                        0
                    ) AS total_hpp,

                    COALESCE(
                        SUM(d.sub_total),
                        0
                    ) AS total_nilai,

                    -- 14: TOTAL PEMBAYARAN
                    COALESCE(
                        MAX(pb.total_dibayarkan),
                        0
                    ) AS total_dibayarkan,

                    -- 15: SISA TAGIHAN
                    GREATEST(
                        COALESCE(SUM(d.sub_total), 0)
                        - COALESCE(MAX(pb.total_dibayarkan), 0),
                        0
                    ) AS sisa_tagihan,

                    -- 16: STATUS PEMBAYARAN
                    CASE

                        WHEN COALESCE(MAX(pb.total_dibayarkan), 0) <= 0
                            THEN 'Belum Dibayar'

                        WHEN COALESCE(MAX(pb.total_dibayarkan), 0)
                             < COALESCE(SUM(d.sub_total), 0)
                            THEN 'Belum Lunas'

                        ELSE 'Lunas'

                    END AS status_pembayaran,

                    -- 17: USER
                    u.username

                FROM penerimaan_obat_trx p

                JOIN supplier_mst s
                    ON s.supplier_id = p.supplier_id

                JOIN users_mst u
                    ON u.users_id = p.users_id

                LEFT JOIN ruangan_mst r
                    ON r.ruangan_id = p.ruangan_id

                LEFT JOIN penerimaan_obat_detail d
                    ON d.penerimaan_id = p.penerimaan_id

                LEFT JOIN (
                    SELECT
                        unit_penerimaan,
                        penerimaan_id,
                        SUM(total_dibayarkan) AS total_dibayarkan
                    FROM keuangan_pembayaran_supplier_trx
                    WHERE unit_penerimaan = 'FARMASI'
                    GROUP BY
                        unit_penerimaan,
                        penerimaan_id
                ) pb
                    ON pb.unit_penerimaan = 'FARMASI'
                    AND pb.penerimaan_id = p.penerimaan_id

                WHERE 1 = 1

            """

            params_farmasi = []

            # =================================================
            # FILTER TANGGAL FARMASI
            # =================================================

            if start:
                query_farmasi += """
                    AND p.tanggal_masuk >= %s::date
                """
                params_farmasi.append(start)

            if end:
                query_farmasi += """
                    AND p.tanggal_masuk < (
                        %s::date + INTERVAL '1 day'
                    )
                """
                params_farmasi.append(end)

            # =================================================
            # FILTER PENCARIAN FARMASI
            # =================================================

            if search:

                keyword = f"%{search}%"

                query_farmasi += """

                    AND (
                        p.nomor_penerimaan ILIKE %s
                        OR s.supplier_nama ILIKE %s
                        OR p.nomor_faktur ILIKE %s
                        OR r.ruangan_nama ILIKE %s
                    )

                """

                params_farmasi.extend([
                    keyword,
                    keyword,
                    keyword,
                    keyword
                ])

            # =================================================
            # GROUPING FARMASI
            # =================================================

            query_farmasi += """

                GROUP BY
                    r.ruangan_nama,
                    p.penerimaan_id,
                    p.nomor_penerimaan,
                    p.tanggal_masuk,
                    p.supplier_id,
                    p.nomor_faktur,
                    s.supplier_nama,
                    u.username

            """

            query_list.append(query_farmasi)
            params.extend(params_farmasi)

        # =================================================
        # 5B. SUMBER INVENTARIS
        # =================================================

        if unit in ("SEMUA", "INVENTARIS"):

            query_inventaris = """

                SELECT

                    -- 0: KODE UNIT UNTUK PROSES API DETAIL
                    'INVENTARIS' AS unit_kode,

                    -- 1: LABEL UNIT UNTUK DITAMPILKAN
                    'INVENTARIS' AS unit_nama,

                    -- 2 - 6: HEADER
                    p.inv_penerimaan_barang_id AS penerimaan_id,
                    p.nomor_penerimaan,
                    p.tanggal_masuk,
                    p.supplier_id,
                    p.nomor_faktur,

                    -- 7: SUPPLIER
                    s.supplier_nama,

                    -- 8 - 12: TOTAL DARI HEADER PENERIMAAN
                    COALESCE(p.total_harga, 0) AS total_harga,

                    COALESCE(p.total_diskon, 0) AS total_diskon,

                    COALESCE(p.total_ppn, 0) AS total_ppn,

                    COALESCE(p.total_pph, 0) AS total_pph,

                    -- INVENTARIS BELUM MEMILIKI FIELD HPP
                    0::numeric AS total_hpp,

                    -- TOTAL PENERIMAAN
                    COALESCE(p.total_penerimaan, 0) AS total_nilai,

                    -- 14: TOTAL PEMBAYARAN
                    COALESCE(pb.total_dibayarkan, 0)
                        AS total_dibayarkan,

                    -- 15: SISA TAGIHAN
                    GREATEST(
                        COALESCE(p.total_penerimaan, 0)
                        - COALESCE(pb.total_dibayarkan, 0),
                        0
                    ) AS sisa_tagihan,

                    -- 16: STATUS PEMBAYARAN
                    CASE

                        WHEN COALESCE(pb.total_dibayarkan, 0) <= 0
                            THEN 'Belum Dibayar'

                        WHEN COALESCE(pb.total_dibayarkan, 0)
                             < COALESCE(p.total_penerimaan, 0)
                            THEN 'Belum Lunas'

                        ELSE 'Lunas'

                    END AS status_pembayaran,

                    -- 17: USER
                    u.username

                FROM inv_penerimaan_barang_trx p

                JOIN supplier_mst s
                    ON s.supplier_id = p.supplier_id

                JOIN users_mst u
                    ON u.users_id = p.users_id

                LEFT JOIN (
                    SELECT
                        unit_penerimaan,
                        penerimaan_id,
                        SUM(total_dibayarkan) AS total_dibayarkan
                    FROM keuangan_pembayaran_supplier_trx
                    WHERE unit_penerimaan = 'INVENTARIS'
                    GROUP BY
                        unit_penerimaan,
                        penerimaan_id
                ) pb
                    ON pb.unit_penerimaan = 'INVENTARIS'
                    AND pb.penerimaan_id = p.inv_penerimaan_barang_id

                WHERE 1 = 1

            """

            params_inventaris = []

            # =================================================
            # FILTER TANGGAL INVENTARIS
            # =================================================

            if start:
                query_inventaris += """
                    AND p.tanggal_masuk >= %s::date
                """
                params_inventaris.append(start)

            if end:
                query_inventaris += """
                    AND p.tanggal_masuk < (
                        %s::date + INTERVAL '1 day'
                    )
                """
                params_inventaris.append(end)

            # =================================================
            # FILTER PENCARIAN INVENTARIS
            # =================================================

            if search:

                keyword = f"%{search}%"

                query_inventaris += """

                    AND (
                        p.nomor_penerimaan ILIKE %s
                        OR s.supplier_nama ILIKE %s
                        OR p.nomor_faktur ILIKE %s
                        OR 'INVENTARIS' ILIKE %s
                    )

                """

                params_inventaris.extend([
                    keyword,
                    keyword,
                    keyword,
                    keyword
                ])

            query_list.append(query_inventaris)
            params.extend(params_inventaris)

        
        # =================================================
        # 5C. SUMBER BANK DARAH
        # =================================================

        if unit in ("SEMUA", "BANK_DARAH"):

            query_bank_darah = """

                SELECT

                    'BANK_DARAH' AS unit_kode,

                    'BANK_DARAH' AS unit_nama,

                    p.bd_penerimaan_darah_id AS penerimaan_id,
                    p.nomor_penerimaan,
                    p.tanggal_terima AS tanggal_masuk,
                    p.supplier_id,
                    p.nomor_dokumen AS nomor_faktur,

                    s.supplier_nama,

                    COALESCE(
                        SUM(d.harga_per_kantong),
                        0
                    ) AS total_harga,

                    0::numeric AS total_diskon,
                    0::numeric AS total_ppn,
                    0::numeric AS total_pph,
                    0::numeric AS total_hpp,

                    COALESCE(
                        SUM(d.harga_per_kantong),
                        0
                    ) AS total_nilai,

                    COALESCE(
                        MAX(pb.total_dibayarkan),
                        0
                    ) AS total_dibayarkan,

                    GREATEST(
                        COALESCE(SUM(d.harga_per_kantong), 0)
                        - COALESCE(MAX(pb.total_dibayarkan), 0),
                        0
                    ) AS sisa_tagihan,

                    CASE

                        WHEN COALESCE(MAX(pb.total_dibayarkan), 0) <= 0
                            THEN 'Belum Dibayar'

                        WHEN COALESCE(MAX(pb.total_dibayarkan), 0)
                             < COALESCE(SUM(d.harga_per_kantong), 0)
                            THEN 'Belum Lunas'

                        ELSE 'Lunas'

                    END AS status_pembayaran,

                    u.username

                FROM bd_penerimaan_darah_trx p

                JOIN supplier_mst s
                    ON s.supplier_id = p.supplier_id

                JOIN users_mst u
                    ON u.users_id = p.users_id

                LEFT JOIN bd_penerimaan_darah_detail d
                    ON d.bd_penerimaan_darah_id =
                       p.bd_penerimaan_darah_id

                LEFT JOIN (
                    SELECT
                        penerimaan_id,
                        SUM(total_dibayarkan) AS total_dibayarkan
                    FROM keuangan_pembayaran_supplier_trx
                    WHERE unit_penerimaan = 'BANK_DARAH'
                    GROUP BY penerimaan_id
                ) pb
                    ON pb.penerimaan_id = p.bd_penerimaan_darah_id

                WHERE 1 = 1

            """

            params_bank_darah = []

            if start:
                query_bank_darah += """
                    AND p.tanggal_terima >= %s::date
                """
                params_bank_darah.append(start)

            if end:
                query_bank_darah += """
                    AND p.tanggal_terima < (
                        %s::date + INTERVAL '1 day'
                    )
                """
                params_bank_darah.append(end)

            if search:

                keyword = f"%{search}%"

                query_bank_darah += """

                    AND (
                        p.nomor_penerimaan ILIKE %s
                        OR p.nomor_dokumen ILIKE %s
                        OR s.supplier_nama ILIKE %s
                    )

                """

                params_bank_darah.extend([
                    keyword,
                    keyword,
                    keyword
                ])

            query_bank_darah += """

                GROUP BY
                    p.bd_penerimaan_darah_id,
                    p.nomor_penerimaan,
                    p.tanggal_terima,
                    p.supplier_id,
                    p.nomor_dokumen,
                    s.supplier_nama,
                    u.username

            """

            query_list.append(query_bank_darah)
            params.extend(params_bank_darah)


        # =================================================
        # 5C. GABUNGKAN SUMBER PENERIMAAN
        # =================================================

        if not query_list:
            return jsonify({
                "status": "success",
                "summary": {
                    "jumlah_data": 0,
                    "total_tagihan": 0,
                    "total_dibayarkan": 0,
                    "sisa_tagihan": 0
                },
                "data": []
            })

        query = """

            WITH data_tagihan AS (

        """

        query += "\n UNION ALL \n".join(query_list)

        query += """

            )

            SELECT *
            FROM data_tagihan

            ORDER BY
                tanggal_masuk DESC,
                penerimaan_id DESC

        """

        # =================================================
        # 6. EKSEKUSI QUERY
        # =================================================

        cur.execute(query, params)

        rows = cur.fetchall()

        # =================================================
        # 7. PROSES DATA HEADER
        # =================================================

        result = []

        total_tagihan = Decimal("0")
        total_dibayar = Decimal("0")
        total_sisa = Decimal("0")

        for i, r in enumerate(rows, start=1):

            nilai_tagihan = Decimal(str(r[13] or 0))
            nilai_dibayar = Decimal(str(r[14] or 0))
            nilai_sisa = Decimal(str(r[15] or 0))

            total_tagihan += nilai_tagihan
            total_dibayar += nilai_dibayar
            total_sisa += nilai_sisa

            result.append({

                "no": i,

                # KODE UNIT UNTUK PEMANGGILAN API DETAIL
                "unit_kode": r[0],

                # NAMA RUANGAN / LABEL UNIT UNTUK TAMPILAN
                "unit_penerimaan": r[1] or "-",

                "penerimaan_id": r[2],

                "nomor_penerimaan": r[3],

                "tanggal_terima": (
                    r[4].strftime("%d-%m-%Y %H:%M")
                    if r[4] else None
                ),

                "supplier_id": r[5],

                "nomor_faktur": r[6] or "",

                "supplier": r[7] or "-",

                "total_harga": angka(r[8]),

                "total_diskon": angka(r[9]),

                "total_ppn": angka(r[10]),

                "total_pph": angka(r[11]),

                "total_hpp": angka(r[12]),

                "total_nilai": angka(nilai_tagihan),

                "total_dibayarkan": angka(nilai_dibayar),

                "sisa_tagihan": angka(nilai_sisa),

                "status_pembayaran": r[16],

                "user": r[17]

            })

        # =================================================
        # 8. RESPONSE
        # =================================================

        return jsonify({

            "status": "success",

            "summary": {

                "jumlah_data": len(result),

                "total_tagihan": angka(total_tagihan),

                "total_dibayarkan": angka(total_dibayar),

                "sisa_tagihan": angka(total_sisa)

            },

            "data": result

        })

    except Exception as e:

        current_app.logger.exception(
            "Gagal mengambil daftar tagihan supplier"
        )

        return jsonify({

            "status": "error",

            "message": str(e)

        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()


# =====================================================
# API: GET METODE DAN CHANNEL PEMBAYARAN
# =====================================================

@pembayaran_supplier_bp.route(
    "/metode-pembayaran",
    methods=["GET"]
)
def get_metode_pembayaran_supplier():

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                m.cara_bayar_keluar_id,
                m.cara_bayar_keluar_kode,
                m.cara_bayar_keluar_nama,

                d.cara_bayar_keluar_detail_id,
                d.channel_kode,
                d.channel_nama

            FROM cara_bayar_keluar_mst m

            LEFT JOIN cara_bayar_keluar_detail d
                ON d.cara_bayar_keluar_id =
                   m.cara_bayar_keluar_id
                AND d.status = TRUE

            WHERE m.status = TRUE

            ORDER BY
                m.cara_bayar_keluar_id,
                d.channel_nama
        """)

        rows = cur.fetchall()

        hasil = {}

        for row in rows:

            metode_id = row[0]

            if metode_id not in hasil:
                hasil[metode_id] = {
                    "cara_bayar_keluar_id": row[0],
                    "kode": row[1],
                    "nama": row[2],
                    "detail": []
                }

            if row[3] is not None:
                hasil[metode_id]["detail"].append({
                    "cara_bayar_keluar_detail_id": row[3],
                    "kode": row[4],
                    "nama": row[5]
                })

        return jsonify({
            "status": "success",
            "data": list(hasil.values()),
            "total": len(hasil)
        }), 200

    except Exception as e:

        current_app.logger.exception(
            "Gagal mengambil metode pembayaran supplier"
        )

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()


# =====================================================
# API: DETAIL PENERIMAAN SUPPLIER
#
# DETAIL HANYA DIAMBIL SAAT USER KLIK DETAIL
#
# SUMBER:
# - penerimaan_obat_detail
# - obat_mst
# =====================================================

@pembayaran_supplier_bp.route(
    "/tagihan/detail/<int:penerimaan_id>",
    methods=["GET"]
)
def detail_tagihan_supplier(penerimaan_id):

    conn = None
    cur = None

    try:

        # =================================================
        # 1. KONEKSI DATABASE
        # =================================================

        conn = get_db()
        cur = conn.cursor()

        # =================================================
        # 2. VALIDASI HEADER PENERIMAAN
        # =================================================

        cur.execute("""

            SELECT

                p.penerimaan_id,

                p.nomor_penerimaan,

                p.tanggal_masuk,

                p.nomor_faktur,

                s.supplier_nama,

                r.ruangan_nama,

                p.keterangan

            FROM penerimaan_obat_trx p

            JOIN supplier_mst s
                ON s.supplier_id = p.supplier_id

            LEFT JOIN ruangan_mst r
                ON r.ruangan_id = p.ruangan_id

            WHERE p.penerimaan_id = %s

        """, (penerimaan_id,))

        header = cur.fetchone()

        if not header:

            return jsonify({

                "status": "error",

                "message": "Data penerimaan tidak ditemukan."

            }), 404

        # =================================================
        # 3. AMBIL DETAIL OBAT
        # =================================================

        cur.execute("""

            SELECT

                -- 0 - 2: IDENTITAS DETAIL
                d.penerimaan_detail_id,

                d.penerimaan_id,

                d.obat_id,

                -- 3 - 4: MASTER OBAT
                o.kode_obat,

                o.nama_obat,

                -- 5 - 10: DETAIL PENERIMAAN
                d.nomor_batch,

                d.exp_date,

                d.qty_masuk,

                d.harga_beli,

                d.harga_satuan,

                d.diskon_rp,

                -- 11 - 13: PAJAK DAN HPP
                d.ppn_rp,

                d.pph_rp,

                d.hpp,

                -- 14: SUBTOTAL
                d.sub_total

            FROM penerimaan_obat_detail d

            LEFT JOIN obat_mst o
                ON o.obat_id = d.obat_id

            WHERE d.penerimaan_id = %s

            ORDER BY d.penerimaan_detail_id ASC

        """, (penerimaan_id,))

        rows = cur.fetchall()

        # =================================================
        # 4. PROSES DETAIL
        # =================================================

        result = []

        total_qty = Decimal("0")

        total_subtotal = Decimal("0")

        for i, r in enumerate(rows, start=1):

            qty = Decimal(str(r[7] or 0))

            subtotal = Decimal(str(r[14] or 0))

            total_qty += qty

            total_subtotal += subtotal

            result.append({

                "no": i,

                "penerimaan_detail_id": r[0],

                "penerimaan_id": r[1],

                "obat_id": r[2],

                "kode_obat": r[3] or "",

                "nama_obat": r[4] or "",

                "nomor_batch": r[5] or "",

                "exp_date": (
                    r[6].strftime("%d-%m-%Y")
                    if r[6] else None
                ),

                "qty_masuk": angka(r[7]),

                "harga_beli": angka(r[8]),

                "harga_satuan": angka(r[9]),

                "diskon_rp": angka(r[10]),

                "ppn_rp": angka(r[11]),

                "pph_rp": angka(r[12]),

                "hpp": angka(r[13]),

                "sub_total": angka(r[14])

            })

        # =================================================
        # 5. RESPONSE
        # =================================================

        return jsonify({

            "status": "success",

            "header": {

                "penerimaan_id": header[0],

                "nomor_penerimaan": header[1],

                "tanggal_terima": (
                    header[2].strftime("%d-%m-%Y %H:%M")
                    if header[2] else None
                ),

                "nomor_faktur": header[3] or "",

                "supplier": header[4] or "-",

                "unit_penerimaan": header[5] or "-",

                "keterangan": header[6] or "-"

            },

            "summary": {

                "jumlah_item": len(result),

                "total_qty": angka(total_qty),

                "total_nilai": angka(total_subtotal)

            },

            "data": result

        })

    except Exception as e:

        current_app.logger.exception(
            "Gagal mengambil detail tagihan supplier"
        )

        return jsonify({

            "status": "error",

            "message": str(e)

        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()

# =====================================================
# API: LIST MASTER SUPPLIER
# =====================================================
@pembayaran_supplier_bp.route("/supplier/list", methods=["GET"])
def list_supplier():

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                supplier_id,
                supplier_nama
            FROM supplier_mst
            WHERE status = TRUE
            ORDER BY supplier_nama ASC
        """)

        rows = cur.fetchall()

        data = [
            {
                "supplier_id": row[0],
                "supplier_nama": row[1]
            }
            for row in rows
        ]

        return jsonify({
            "status": "success",
            "data": data,
            "total": len(data)
        }), 200

    except Exception as e:

        print("ERROR LIST SUPPLIER:", str(e))

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()

# =====================================================
# API: DETAIL TAGIHAN SUPPLIER
#
# PARAMETER:
# - unit_penerimaan
# - penerimaan_id
#
# SUMBER:
# - FARMASI: penerimaan_obat_trx
# - INVENTARIS: menyusul
# - GIZI: menyusul
# =====================================================


@pembayaran_supplier_bp.route(
    "/tagihan/detail/<string:unit_penerimaan>/<int:penerimaan_id>",
    methods=["GET"]
)
def detail_tagihan_supplier_by_unit(unit_penerimaan, penerimaan_id):

    conn = None
    cur = None

    try:

        unit = unit_penerimaan.upper()

        if unit not in ("FARMASI", "INVENTARIS", "GIZI", "BANK_DARAH"):
            return jsonify({
                "status": "error",
                "message": "Unit penerimaan tidak valid."
            }), 400

        # =================================================
        # 1. KONEKSI DATABASE
        # =================================================

        conn = get_db()
        cur = conn.cursor()

        # =================================================
        # 2. VALIDASI SUMBER UNIT
        # =================================================

        if unit == "INVENTARIS":

            # =================================================
            # 2A. AMBIL HEADER PENERIMAAN INVENTARIS
            # =================================================

            cur.execute("""
                SELECT
                    p.inv_penerimaan_barang_id,
                    p.nomor_penerimaan,
                    p.tanggal_masuk,
                    p.supplier_id,
                    p.nomor_faktur,
                    p.keterangan,
                    s.supplier_nama,
                    p.total_harga,
                    p.total_diskon,
                    p.total_ppn,
                    p.total_pph,
                    p.total_penerimaan
                FROM inv_penerimaan_barang_trx p
                LEFT JOIN supplier_mst s
                    ON s.supplier_id = p.supplier_id
                WHERE p.inv_penerimaan_barang_id = %s
            """, (penerimaan_id,))

            header = cur.fetchone()

            if not header:
                return jsonify({
                    "status": "error",
                    "message": "Data penerimaan inventaris tidak ditemukan."
                }), 404

            # =================================================
            # 2B. AMBIL DETAIL BARANG INVENTARIS
            # =================================================

            cur.execute("""
                SELECT
                    d.inv_penerimaan_barang_detail_id,
                    d.inv_penerimaan_barang_id,
                    d.inv_barang_id,

                    b.kode_barang,
                    b.nama_barang,

                    b.inv_barang_tipe_id,
                    t.nama_tipe,

                    d.qty_besar,
                    d.satuan_besar_id,
                    sb.nama_satuan AS satuan_besar,

                    d.harga_besar,

                    d.qty_kecil,
                    d.satuan_kecil_id,
                    sk.nama_satuan AS satuan_kecil,

                    d.harga_kecil,
                    d.konversi_satuan,

                    d.qty,
                    d.satuan_id,
                    d.harga,

                    d.diskon_persen,
                    d.diskon_rp,

                    d.ppn_persen,
                    d.ppn_rp,

                    d.subtotal

                FROM inv_penerimaan_barang_detail d

                JOIN inv_barang_mst b
                    ON b.inv_barang_id = d.inv_barang_id

                LEFT JOIN inv_barang_tipe_mst t
                    ON t.inv_barang_tipe_id = b.inv_barang_tipe_id

                LEFT JOIN inv_barang_satuan_mst sb
                    ON sb.inv_barang_satuan_id = d.satuan_besar_id

                LEFT JOIN inv_barang_satuan_mst sk
                    ON sk.inv_barang_satuan_id = d.satuan_kecil_id

                WHERE d.inv_penerimaan_barang_id = %s

                ORDER BY d.inv_penerimaan_barang_detail_id ASC

            """, (penerimaan_id,))

            rows = cur.fetchall()

            # =================================================
            # 2C. PROSES DETAIL INVENTARIS
            # =================================================

            result = []

            total_qty = Decimal("0")
            total_subtotal = Decimal("0")

            for i, r in enumerate(rows, start=1):

                qty_besar = Decimal(str(r[7] or 0))
                qty_kecil = Decimal(str(r[11] or 0))
                qty = Decimal(str(r[16] or 0))

                # FIX: SELECT menghasilkan 24 kolom.
                # Index subtotal adalah r[23], bukan r[24].
                subtotal = Decimal(str(r[23] or 0))

                total_qty += qty_besar
                total_subtotal += subtotal

                result.append({

                    "no": i,

                    # IDENTITAS DETAIL
                    "penerimaan_detail_id": r[0],
                    "inv_penerimaan_barang_detail_id": r[0],

                    "penerimaan_id": r[1],
                    "inv_barang_id": r[2],
                    "obat_id": r[2],

                    # IDENTITAS BARANG
                    "kode_barang": r[3] or "",
                    "nama_barang": r[4] or "",

                    # FIELD UMUM UNTUK TAMPILAN DETAIL
                    "kode_obat": r[3] or "",
                    "nama_obat": r[4] or "",

                    "tipe": r[6] or "",

                    # SATUAN BESAR
                    "qty_besar": angka(r[7]),
                    "satuan_besar_id": r[8],
                    "satuan_besar": r[9] or "",
                    "harga_besar": angka(r[10]),

                    # SATUAN KECIL
                    "qty_kecil": angka(r[11]),
                    "satuan_kecil_id": r[12],
                    "satuan_kecil": r[13] or "",
                    "harga_kecil": angka(r[14]),

                    # KONVERSI
                    "konversi_satuan": angka(r[15]),

                    # FIELD UMUM UNTUK TAMPILAN DETAIL
                    "qty": angka(r[16]),
                    "qty_masuk": angka(qty_besar),
                    "satuan_id": r[17],
                    "harga": angka(r[18]),
                    "harga_beli": angka(r[10]),
                    "harga_satuan": angka(r[18]),

                    # DISKON DAN PAJAK
                    "diskon_persen": angka(r[19]),
                    "diskon_rp": angka(r[20]),

                    "ppn_persen": angka(r[21]),
                    "ppn_rp": angka(r[22]),

                    "pph_rp": 0,
                    "hpp": 0,

                    # TOTAL
                    "sub_total": angka(r[23]),
                    "subtotal": angka(r[23]),

                    # INVENTARIS TIDAK MENGGUNAKAN BATCH/EXP DATE
                    "nomor_batch": "",
                    "exp_date": None

                })

            # =================================================
            # 2D. RESPONSE INVENTARIS
            # =================================================

            return jsonify({

                "status": "success",

                "header": {

                    "unit_penerimaan": unit,

                    "penerimaan_id": header[0],

                    "nomor_penerimaan": header[1],

                    "tanggal_terima": (
                        header[2].strftime("%d-%m-%Y %H:%M")
                        if header[2] else None
                    ),

                    "supplier_id": header[3],

                    "nomor_faktur": header[4] or "",

                    "keterangan": header[5] or "",

                    "supplier": header[6] or "-"

                },

                "summary": {

                    "jumlah_item": len(result),

                    "total_qty": angka(total_qty),

                    "total_nilai": angka(header[11])

                },

                "data": result

            }), 200

        # =================================================
        # 2D. DETAIL PENERIMAAN BANK DARAH
        # =================================================

        if unit == "BANK_DARAH":

            # AMBIL HEADER PENERIMAAN
            cur.execute("""
                SELECT
                    p.bd_penerimaan_darah_id,
                    p.nomor_penerimaan,
                    p.tanggal_terima,
                    p.supplier_id,
                    p.nomor_dokumen,
                    p.keterangan,
                    s.supplier_nama
                FROM bd_penerimaan_darah_trx p
                LEFT JOIN supplier_mst s
                    ON s.supplier_id = p.supplier_id
                WHERE p.bd_penerimaan_darah_id = %s
            """, (penerimaan_id,))

            header = cur.fetchone()

            if not header:
                return jsonify({
                    "status": "error",
                    "message": "Data penerimaan Bank Darah tidak ditemukan."
                }), 404

            # AMBIL DETAIL KANTONG DARAH
            cur.execute("""
                SELECT
                    d.bd_penerimaan_darah_id,
                    d.harga_per_kantong
                FROM bd_penerimaan_darah_detail d
                WHERE d.bd_penerimaan_darah_id = %s
            """, (penerimaan_id,))

            rows = cur.fetchall()

            # PROSES DETAIL
            result = []

            total_qty = Decimal("0")
            total_subtotal = Decimal("0")

            for i, r in enumerate(rows, start=1):

                harga = Decimal(str(r[1] or 0))

                total_qty += Decimal("1")
                total_subtotal += harga

                result.append({
                    "no": i,
                    "penerimaan_id": r[0],
                    "qty_masuk": 1,
                    "harga_beli": angka(harga),
                    "harga_satuan": angka(harga),
                    "sub_total": angka(harga)
                })

            # RESPONSE BANK DARAH
            return jsonify({
                "status": "success",

                "header": {
                    "unit_penerimaan": unit,
                    "penerimaan_id": header[0],
                    "nomor_penerimaan": header[1],
                    "tanggal_terima": (
                        header[2].strftime("%d-%m-%Y %H:%M")
                        if header[2] else None
                    ),
                    "supplier_id": header[3],
                    "nomor_faktur": header[4] or "",
                    "keterangan": header[5] or "",
                    "supplier": header[6] or "-"
                },

                "summary": {
                    "jumlah_item": len(result),
                    "total_qty": angka(total_qty),
                    "total_nilai": angka(total_subtotal)
                },

                "data": result
            }), 200

        # =================================================
        # 2E. VALIDASI UNIT LAIN
        # =================================================

        if unit != "FARMASI":
            return jsonify({
                "status": "error",
                "message": f"Detail penerimaan {unit} belum tersedia."
            }), 501

        # =================================================
        # 3. AMBIL HEADER PENERIMAAN FARMASI
        # =================================================

        cur.execute("""
            SELECT
                p.penerimaan_id,
                p.nomor_penerimaan,
                p.tanggal_masuk,
                p.supplier_id,
                p.nomor_faktur,
                p.keterangan,
                s.supplier_nama
            FROM penerimaan_obat_trx p
            LEFT JOIN supplier_mst s
                ON s.supplier_id = p.supplier_id
            WHERE p.penerimaan_id = %s
        """, (penerimaan_id,))

        header = cur.fetchone()

        if not header:
            return jsonify({
                "status": "error",
                "message": "Data penerimaan tidak ditemukan."
            }), 404

        # =================================================
        # 4. AMBIL DETAIL OBAT
        # =================================================

        cur.execute("""
            SELECT
                d.penerimaan_detail_id,
                d.penerimaan_id,
                d.obat_id,
                o.kode_obat,
                o.nama_obat,
                d.nomor_batch,
                d.exp_date,
                d.qty_masuk,
                d.harga_beli,
                d.harga_satuan,
                d.diskon_rp,
                d.ppn_rp,
                d.pph_rp,
                d.hpp,
                d.sub_total
            FROM penerimaan_obat_detail d
            LEFT JOIN obat_mst o
                ON o.obat_id = d.obat_id
            WHERE d.penerimaan_id = %s
            ORDER BY d.penerimaan_detail_id ASC
        """, (penerimaan_id,))

        rows = cur.fetchall()

        # =================================================
        # 5. PROSES DETAIL
        # =================================================

        result = []

        total_qty = Decimal("0")
        total_subtotal = Decimal("0")

        for i, r in enumerate(rows, start=1):

            qty = Decimal(str(r[7] or 0))
            subtotal = Decimal(str(r[14] or 0))

            total_qty += qty
            total_subtotal += subtotal

            result.append({
                "no": i,
                "penerimaan_detail_id": r[0],
                "penerimaan_id": r[1],
                "obat_id": r[2],
                "kode_obat": r[3] or "",
                "nama_obat": r[4] or "",
                "nomor_batch": r[5] or "",
                "exp_date": (
                    r[6].strftime("%d-%m-%Y")
                    if r[6] else None
                ),
                "qty_masuk": angka(r[7]),
                "harga_beli": angka(r[8]),
                "harga_satuan": angka(r[9]),
                "diskon_rp": angka(r[10]),
                "ppn_rp": angka(r[11]),
                "pph_rp": angka(r[12]),
                "hpp": angka(r[13]),
                "sub_total": angka(r[14])
            })

        # =================================================
        # 6. RESPONSE FARMASI
        # =================================================

        return jsonify({
            "status": "success",

            "header": {
                "unit_penerimaan": unit,
                "penerimaan_id": header[0],
                "nomor_penerimaan": header[1],
                "tanggal_terima": (
                    header[2].strftime("%d-%m-%Y %H:%M")
                    if header[2] else None
                ),
                "supplier_id": header[3],
                "nomor_faktur": header[4] or "",
                "keterangan": header[5] or "",
                "supplier": header[6] or "-"
            },

            "summary": {
                "jumlah_item": len(result),
                "total_qty": angka(total_qty),
                "total_nilai": angka(total_subtotal)
            },

            "data": result
        }), 200

    except Exception as e:

        current_app.logger.exception(
            "Gagal mengambil detail tagihan supplier"
        )

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()

# ============================================================
# API: SIMPAN PEMBAYARAN SUPPLIER
# ============================================================

@pembayaran_supplier_bp.route("/simpan", methods=["POST"])
def simpan_pembayaran_supplier():

    conn = None
    cur = None

    try:
        # ====================================================
        # 1. VALIDASI SESSION
        # ====================================================

        users_id = session.get("users_id")

        if not users_id:
            return jsonify({
                "status": "error",
                "message": "Session login tidak ditemukan."
            }), 401

        # ====================================================
        # 2. AMBIL DATA REQUEST
        # ====================================================

        data = request.get_json(silent=True) or {}

        # Nomor pembayaran dibuat otomatis oleh trigger PostgreSQL
        nomor_pembayaran = None

        tanggal_pembayaran = data.get("tanggal_pembayaran")

        unit = str(
            data.get("unit_penerimaan") or ""
        ).upper().strip()

        penerimaan_id = data.get("penerimaan_id")

        metode_list = data.get("metode", [])

        if not tanggal_pembayaran:
            return jsonify({
                "status": "error",
                "message": "Tanggal pembayaran wajib diisi."
            }), 400

        try:
            tanggal_pembayaran = date.fromisoformat(
                tanggal_pembayaran
            )
        except (ValueError, TypeError):
            return jsonify({
                "status": "error",
                "message": "Format tanggal pembayaran tidak valid."
            }), 400

        if unit not in ("FARMASI", "INVENTARIS", "GIZI", "BANK_DARAH"):
            return jsonify({
                "status": "error",
                "message": "Unit penerimaan tidak valid."
            }), 400

        if not penerimaan_id:
            return jsonify({
                "status": "error",
                "message": "Penerimaan ID wajib diisi."
            }), 400

        try:
            penerimaan_id = int(penerimaan_id)
        except (ValueError, TypeError):
            return jsonify({
                "status": "error",
                "message": "Penerimaan ID tidak valid."
            }), 400

        if penerimaan_id <= 0:
            return jsonify({
                "status": "error",
                "message": "Penerimaan ID tidak valid."
            }), 400

        if not isinstance(metode_list, list) or not metode_list:
            return jsonify({
                "status": "error",
                "message": "Metode pembayaran wajib diisi."
            }), 400

        # ====================================================
        # 3. VALIDASI UNIT YANG SUDAH TERSEDIA
        # ====================================================

        if unit == "GIZI":
            return jsonify({
                "status": "error",
                "message": (
                    f"Penyimpanan penerimaan {unit} "
                    "belum tersedia."
                )
            }), 501

        # ====================================================
        # 4. HELPER DECIMAL
        # ====================================================

        def nominal(value, nama, default="0"):

            try:
                hasil = Decimal(
                    str(value if value is not None else default)
                )

                if not hasil.is_finite():
                    raise ValueError()

                return hasil

            except (InvalidOperation, ValueError, TypeError):
                raise ValueError(
                    f"Nominal {nama} tidak valid."
                )

        total_uang_muka = nominal(
            data.get("total_uang_muka"),
            "uang muka"
        )

        jumlah_pembulatan = nominal(
            data.get("jumlah_pembulatan"),
            "pembulatan"
        )

        biaya_administrasi = nominal(
            data.get("biaya_administrasi"),
            "administrasi"
        )

        biaya_ongkos_kirim = nominal(
            data.get("biaya_ongkos_kirim"),
            "ongkos kirim"
        )

        if any(x < 0 for x in [
            total_uang_muka,
            biaya_administrasi,
            biaya_ongkos_kirim
        ]):
            return jsonify({
                "status": "error",
                "message": "Nominal uang muka dan biaya tidak boleh negatif."
            }), 400

        # ====================================================
        # 5. KONEKSI DATABASE
        # ====================================================

        conn = get_db()
        cur = conn.cursor()

        # ====================================================
        # 6. LOCK DAN VALIDASI PENERIMAAN
        # ====================================================

        supplier_id = None

        if unit == "FARMASI":

            # =================================================
            # 6A. PENERIMAAN FARMASI
            # QUERY LAMA TETAP DIPERTAHANKAN
            # =================================================

            cur.execute("""
                SELECT
                    p.penerimaan_id,
                    p.supplier_id
                FROM penerimaan_obat_trx p
                WHERE p.penerimaan_id = %s
                FOR UPDATE
            """, (penerimaan_id,))

            penerimaan = cur.fetchone()

            if not penerimaan:
                return jsonify({
                    "status": "error",
                    "message": "Data penerimaan tidak ditemukan."
                }), 404

            supplier_id = penerimaan[1]

        elif unit == "INVENTARIS":

            # =================================================
            # 6B. PENERIMAAN INVENTARIS
            # =================================================

            cur.execute("""
                SELECT
                    p.inv_penerimaan_barang_id,
                    p.supplier_id
                FROM inv_penerimaan_barang_trx p
                WHERE p.inv_penerimaan_barang_id = %s
                FOR UPDATE
            """, (penerimaan_id,))

            penerimaan = cur.fetchone()

            if not penerimaan:
                return jsonify({
                    "status": "error",
                    "message": "Data penerimaan inventaris tidak ditemukan."
                }), 404

            supplier_id = penerimaan[1]

        elif unit == "BANK_DARAH":

            # =================================================
            # 6C. PENERIMAAN BANK DARAH
            # =================================================

            cur.execute("""
                SELECT
                    p.bd_penerimaan_darah_id,
                    p.supplier_id
                FROM bd_penerimaan_darah_trx p
                WHERE p.bd_penerimaan_darah_id = %s
                FOR UPDATE
            """, (penerimaan_id,))

            penerimaan = cur.fetchone()

            if not penerimaan:
                return jsonify({
                    "status": "error",
                    "message": "Data penerimaan Bank Darah tidak ditemukan."
                }), 404

            supplier_id = penerimaan[1]

        # ====================================================
        # 7. AMBIL REKAP HARGA DARI PENERIMAAN ASLI
        # ====================================================

        if unit == "FARMASI":

            # =================================================
            # 7A. REKAP FARMASI
            # QUERY LAMA TETAP DIPERTAHANKAN
            # =================================================

            cur.execute("""
                SELECT
                    COALESCE(
                        SUM(d.harga_beli * d.qty_masuk),
                        0
                    ) AS total_harga,

                    COALESCE(
                        SUM(d.diskon_rp),
                        0
                    ) AS total_diskon,

                    COALESCE(
                        SUM(d.ppn_rp),
                        0
                    ) AS total_ppn,

                    COALESCE(
                        SUM(d.pph_rp),
                        0
                    ) AS total_pph,

                    COALESCE(
                        SUM(d.sub_total),
                        0
                    ) AS total_keseluruhan

                FROM penerimaan_obat_detail d

                WHERE d.penerimaan_id = %s

            """, (penerimaan_id,))

            rekap = cur.fetchone()

            total_harga = Decimal(str(rekap[0] or 0))
            total_diskon = Decimal(str(rekap[1] or 0))
            total_ppn = Decimal(str(rekap[2] or 0))
            total_pph = Decimal(str(rekap[3] or 0))
            total_keseluruhan = Decimal(str(rekap[4] or 0))

        elif unit == "INVENTARIS":

            # =================================================
            # 7B. REKAP INVENTARIS
            # MENGAMBIL TOTAL DARI HEADER PENERIMAAN
            # =================================================

            cur.execute("""
                SELECT
                    COALESCE(p.total_harga, 0),
                    COALESCE(p.total_diskon, 0),
                    COALESCE(p.total_ppn, 0),
                    COALESCE(p.total_pph, 0),
                    COALESCE(p.total_penerimaan, 0)

                FROM inv_penerimaan_barang_trx p

                WHERE p.inv_penerimaan_barang_id = %s

            """, (penerimaan_id,))

            rekap = cur.fetchone()

            if not rekap:
                return jsonify({
                    "status": "error",
                    "message": "Rekap penerimaan inventaris tidak ditemukan."
                }), 404

            total_harga = Decimal(str(rekap[0] or 0))
            total_diskon = Decimal(str(rekap[1] or 0))
            total_ppn = Decimal(str(rekap[2] or 0))
            total_pph = Decimal(str(rekap[3] or 0))
            total_keseluruhan = Decimal(str(rekap[4] or 0))

        elif unit == "BANK_DARAH":

            # =================================================
            # 7C. REKAP BANK DARAH
            # TOTAL DARI HARGA PER KANTONG
            # =================================================

            cur.execute("""
                SELECT
                    COALESCE(SUM(d.harga_per_kantong), 0)
                FROM bd_penerimaan_darah_detail d
                WHERE d.bd_penerimaan_darah_id = %s
            """, (penerimaan_id,))

            rekap = cur.fetchone()

            total_harga = Decimal(str(rekap[0] or 0))
            total_diskon = Decimal("0")
            total_ppn = Decimal("0")
            total_pph = Decimal("0")
            total_keseluruhan = total_harga

        if total_keseluruhan <= 0:
            return jsonify({
                "status": "error",
                "message": "Total penerimaan tidak valid."
            }), 400

        if total_uang_muka > total_keseluruhan:
            return jsonify({
                "status": "error",
                "message": "Uang muka melebihi total penerimaan."
            }), 400

        total_tagihan = total_keseluruhan - total_uang_muka

        # ====================================================
        # 8. HITUNG PEMBAYARAN SEBELUMNYA
        # SEMUA DATA PEMBAYARAN DIHITUNG
        # ====================================================

        cur.execute("""
            SELECT
                COALESCE(SUM(total_dibayarkan), 0)
            FROM keuangan_pembayaran_supplier_trx
            WHERE unit_penerimaan = %s
              AND penerimaan_id = %s
        """, (unit, penerimaan_id))

        pembayaran_sebelumnya = Decimal(
            str(cur.fetchone()[0] or 0)
        )

        sisa_sebelumnya = (
            total_tagihan - pembayaran_sebelumnya
        )

        if sisa_sebelumnya <= 0:
            return jsonify({
                "status": "error",
                "message": "Tagihan ini sudah lunas."
            }), 400

        # ====================================================
        # 9. VALIDASI DETAIL METODE PEMBAYARAN
        # ====================================================

        total_metode = Decimal("0")
        metode_valid = []

        for item in metode_list:

            cara_bayar_id = item.get(
                "cara_bayar_keluar_id"
            )

            cara_bayar_detail_id = item.get(
                "cara_bayar_keluar_detail_id"
            )

            jumlah = nominal(
                item.get("jumlah"),
                "metode pembayaran"
            )

            if not cara_bayar_id or not cara_bayar_detail_id:
                return jsonify({
                    "status": "error",
                    "message": "Metode dan channel pembayaran wajib dipilih."
                }), 400

            if jumlah <= 0:
                return jsonify({
                    "status": "error",
                    "message": "Nominal metode pembayaran harus lebih dari nol."
                }), 400

            # Validasi pasangan metode dan channel
            cur.execute("""
                SELECT
                    d.cara_bayar_keluar_id,
                    d.cara_bayar_keluar_detail_id

                FROM cara_bayar_keluar_detail d

                JOIN cara_bayar_keluar_mst m
                    ON m.cara_bayar_keluar_id =
                       d.cara_bayar_keluar_id

                WHERE d.cara_bayar_keluar_detail_id = %s
                  AND d.cara_bayar_keluar_id = %s
                  AND d.status = TRUE
                  AND m.status = TRUE

            """, (
                cara_bayar_detail_id,
                cara_bayar_id
            ))

            channel = cur.fetchone()

            if not channel:
                return jsonify({
                    "status": "error",
                    "message": (
                        "Metode atau channel pembayaran "
                        "tidak valid atau sudah tidak aktif."
                    )
                }), 400

            total_metode += jumlah

            metode_valid.append({
                "cara_bayar_keluar_id": cara_bayar_id,
                "cara_bayar_keluar_detail_id": cara_bayar_detail_id,
                "jumlah": jumlah,
                "nomor_referensi": item.get("nomor_referensi"),
                "keterangan": item.get("keterangan")
            })

        # ====================================================
        # 10. HITUNG TOTAL PEMBAYARAN
        # ====================================================

        # Detail metode mencatat seluruh uang yang keluar.
        jumlah_kas_keluar = total_metode

        total_dibayarkan = (
            jumlah_kas_keluar
            - biaya_administrasi
            - biaya_ongkos_kirim
            - jumlah_pembulatan
        )

        if total_dibayarkan <= 0:
            return jsonify({
                "status": "error",
                "message": "Total pembayaran tidak valid."
            }), 400

        if total_dibayarkan > sisa_sebelumnya:
            return jsonify({
                "status": "error",
                "message": (
                    "Pembayaran melebihi sisa tagihan. "
                    f"Sisa tagihan Rp{sisa_sebelumnya:,.2f}"
                )
            }), 400

        # Pembayaran langsung mengurangi sisa tagihan.
        sisa_tagihan = sisa_sebelumnya - total_dibayarkan

        # ====================================================
        # 11. INSERT HEADER PEMBAYARAN
        # NOMOR OTOMATIS DARI TRIGGER POSTGRESQL
        # ====================================================

        cur.execute("""
            INSERT INTO keuangan_pembayaran_supplier_trx (

                nomor_pembayaran,
                tanggal_pembayaran,

                unit_penerimaan,
                penerimaan_id,
                supplier_id,

                total_harga,
                total_diskon,
                total_ppn,
                total_pph,
                total_keseluruhan,

                total_uang_muka,
                total_tagihan,

                total_dibayarkan,
                sisa_tagihan,

                jumlah_pembulatan,

                biaya_administrasi,
                biaya_ongkos_kirim,

                jumlah_kas_keluar,

                nama_penerima,
                alamat_penerima,

                untuk_pembayaran,
                keterangan,

                users_id

            )
            VALUES (
                %s, %s,
                %s, %s, %s,
                %s, %s, %s, %s, %s,
                %s, %s,
                %s, %s,
                %s,
                %s, %s,
                %s,
                %s, %s,
                %s, %s,
                %s
            )

            RETURNING
                keuangan_pembayaran_supplier_id,
                nomor_pembayaran

        """, (

            nomor_pembayaran,
            tanggal_pembayaran,

            unit,
            penerimaan_id,
            supplier_id,

            total_harga,
            total_diskon,
            total_ppn,
            total_pph,
            total_keseluruhan,

            total_uang_muka,
            total_tagihan,

            total_dibayarkan,
            sisa_tagihan,

            jumlah_pembulatan,

            biaya_administrasi,
            biaya_ongkos_kirim,

            jumlah_kas_keluar,

            data.get("nama_penerima"),
            data.get("alamat_penerima"),

            data.get("untuk_pembayaran"),
            data.get("keterangan"),

            users_id

        ))

        row = cur.fetchone()

        pembayaran_id = row[0]
        nomor_pembayaran = row[1]

        # ====================================================
        # 12. INSERT DETAIL METODE PEMBAYARAN
        # ====================================================

        for item in metode_valid:

            cur.execute("""
                INSERT INTO keuangan_pembayaran_supplier_detail (

                    keuangan_pembayaran_supplier_id,

                    cara_bayar_keluar_id,
                    cara_bayar_keluar_detail_id,

                    jumlah,

                    nomor_referensi,
                    keterangan

                )
                VALUES (%s, %s, %s, %s, %s, %s)

            """, (

                pembayaran_id,

                item["cara_bayar_keluar_id"],
                item["cara_bayar_keluar_detail_id"],

                item["jumlah"],

                item["nomor_referensi"],
                item["keterangan"]

            ))

        # ====================================================
        # 13. COMMIT TRANSAKSI
        # ====================================================

        conn.commit()

        return jsonify({

            "status": "success",

            "message": "Pembayaran supplier berhasil disimpan.",

            "data": {

                "keuangan_pembayaran_supplier_id": pembayaran_id,

                "nomor_pembayaran": nomor_pembayaran,

                "unit_penerimaan": unit,

                "penerimaan_id": penerimaan_id,

                "supplier_id": supplier_id,

                "total_tagihan": float(total_tagihan),

                "total_dibayarkan": float(total_dibayarkan),

                "sisa_tagihan": float(sisa_tagihan),

                "jumlah_kas_keluar": float(jumlah_kas_keluar)

            }

        }), 201

    except ValueError as e:

        if conn:
            conn.rollback()

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 400

    except Exception as e:

        if conn:
            conn.rollback()

        current_app.logger.exception(
            "Gagal menyimpan pembayaran supplier"
        )

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()

# =====================================================
# API: HISTORY PEMBAYARAN SUPPLIER
# =====================================================

@pembayaran_supplier_bp.route(
    "/history/<string:unit_penerimaan>/<int:penerimaan_id>",
    methods=["GET"]
)
def history_pembayaran_supplier(unit_penerimaan, penerimaan_id):

    conn = None
    cur = None

    try:

        # =================================================
        # 1. VALIDASI PARAMETER
        # =================================================

        unit = str(unit_penerimaan or "").upper().strip()

        if unit not in (
            "FARMASI",
            "INVENTARIS",
            "GIZI",
            "BANK_DARAH"
        ):
            return jsonify({
                "status": "error",
                "message": "Unit penerimaan tidak valid."
            }), 400

        if penerimaan_id <= 0:
            return jsonify({
                "status": "error",
                "message": "Penerimaan ID tidak valid."
            }), 400

        # =================================================
        # 2. KONEKSI DATABASE
        # =================================================

        conn = get_db()
        cur = conn.cursor()

        # =================================================
        # 3. AMBIL HEADER DAN DETAIL PEMBAYARAN
        # FARMASI, INVENTARIS, DAN BANK DARAH
        # MENGGUNAKAN TABEL PEMBAYARAN BERSAMA
        # =================================================

        cur.execute("""
            SELECT
                h.keuangan_pembayaran_supplier_id,
                h.nomor_pembayaran,
                h.tanggal_pembayaran,

                h.jumlah_kas_keluar,
                h.total_dibayarkan,
                h.sisa_tagihan,

                d.keuangan_pembayaran_supplier_detail_id,
                d.cara_bayar_keluar_id,
                d.cara_bayar_keluar_detail_id,
                d.jumlah,
                d.nomor_referensi,
                d.keterangan,

                m.cara_bayar_keluar_nama,
                c.channel_nama

            FROM keuangan_pembayaran_supplier_trx h

            LEFT JOIN keuangan_pembayaran_supplier_detail d
                ON d.keuangan_pembayaran_supplier_id =
                   h.keuangan_pembayaran_supplier_id

            LEFT JOIN cara_bayar_keluar_mst m
                ON m.cara_bayar_keluar_id =
                   d.cara_bayar_keluar_id

            LEFT JOIN cara_bayar_keluar_detail c
                ON c.cara_bayar_keluar_detail_id =
                   d.cara_bayar_keluar_detail_id

            WHERE h.unit_penerimaan = %s
              AND h.penerimaan_id = %s

            ORDER BY
                h.tanggal_pembayaran ASC,
                h.keuangan_pembayaran_supplier_id ASC,
                d.keuangan_pembayaran_supplier_detail_id ASC

        """, (unit, penerimaan_id))

        rows = cur.fetchall()

        # =================================================
        # 4. KELOMPOKKAN HEADER DAN DETAIL
        # =================================================

        history = {}

        for row in rows:

            pembayaran_id = row[0]

            if pembayaran_id not in history:

                history[pembayaran_id] = {

                    "keuangan_pembayaran_supplier_id": pembayaran_id,

                    "nomor_penyetoran": row[1] or "-",

                    "tanggal_pembayaran": (
                        row[2].strftime("%d-%m-%Y")
                        if row[2] else "-"
                    ),

                    "jumlah_kas_keluar": angka(row[3]),

                    "total_dibayarkan": angka(row[4]),

                    "sisa_tagihan": angka(row[5]),

                    "detail": []

                }

            # Detail pembayaran
            if row[6] is not None:

                history[pembayaran_id]["detail"].append({

                    "keuangan_pembayaran_supplier_detail_id": row[6],

                    "cara_bayar_keluar_id": row[7],

                    "cara_bayar_keluar_detail_id": row[8],

                    "jumlah": angka(row[9]),

                    "nomor_referensi": row[10] or "",

                    "keterangan": row[11] or "",

                    "metode_pembayaran": row[12] or "-",

                    "channel_pembayaran": row[13] or "-"

                })

        # =================================================
        # 5. HITUNG TOTAL PEMBAYARAN SEBELUMNYA
        # =================================================

        data = list(history.values())

        total_pembayaran_sebelumnya = sum(
            item["total_dibayarkan"]
            for item in data
        )

        # =================================================
        # 6. RESPONSE
        # =================================================

        return jsonify({

            "status": "success",

            "unit_penerimaan": unit,

            "penerimaan_id": penerimaan_id,

            "total_transaksi": len(data),

            "total_pembayaran_sebelumnya":
                total_pembayaran_sebelumnya,

            "data": data

        }), 200

    except Exception as e:

        current_app.logger.exception(
            "Gagal mengambil history pembayaran supplier"
        )

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()