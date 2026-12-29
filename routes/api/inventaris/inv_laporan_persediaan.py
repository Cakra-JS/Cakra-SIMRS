
from flask import Blueprint, jsonify, request, session
from extensions.db import get_db
from decimal import Decimal
from datetime import date, datetime


inv_laporan_persediaan_api = Blueprint(
    "inv_laporan_persediaan_api",
    __name__,
    url_prefix="/api/inventaris/laporan/persediaan"
)


# =====================================================
# HELPER
# =====================================================

def _json_value(value):
    if isinstance(value, Decimal):
        return float(value)

    if isinstance(value, (datetime, date)):
        return value.isoformat()

    return value


def _rows_to_dict(cur, rows):
    columns = [desc[0] for desc in cur.description]

    return [
        {
            key: _json_value(value)
            for key, value in zip(columns, row)
        }
        for row in rows
    ]


def _parse_filter_id(value, field_name):
    if value in (None, ""):
        return None

    try:
        result = int(value)

        if result <= 0:
            raise ValueError

        return result

    except (ValueError, TypeError):
        raise ValueError(
            f"Filter {field_name} tidak valid."
        )


def _validasi_session():
    user_id = session.get("users_id")
    role_id = session.get("role_id")

    if not user_id:
        return None, None

    if not role_id:
        return user_id, None

    return user_id, role_id


# =====================================================
# MASTER FILTER LAPORAN PERSEDIAAN
# RUANGAN BERDASARKAN ROLE_KLINIK_MAP
# =====================================================

@inv_laporan_persediaan_api.route(
    "/filter",
    methods=["GET"]
)
def filter_laporan_persediaan():

    conn = cur = None

    try:
        user_id, role_id = _validasi_session()

        if not user_id:
            return jsonify({
                "status": "error",
                "message": "Session login tidak ditemukan. Silakan login kembali."
            }), 401

        if not role_id:
            return jsonify({
                "status": "error",
                "message": "Session role tidak ditemukan. Silakan login kembali."
            }), 401

        conn = get_db()
        cur = conn.cursor()

        # =============================================
        # MASTER RUANGAN SESUAI HAK AKSES ROLE
        # =============================================

        cur.execute("""
            SELECT DISTINCT
                r.ruangan_id,
                r.ruangan_nama
            FROM role_klinik_map rkm
            JOIN ruangan_mst r
                ON r.ruangan_id = rkm.ruangan_id
            WHERE rkm.role_id = %s
              AND r.status = TRUE
            ORDER BY r.ruangan_nama ASC
        """, (role_id,))

        ruangan = _rows_to_dict(cur, cur.fetchall())

        # =============================================
        # MASTER JENIS BARANG
        # =============================================

        cur.execute("""
            SELECT
                inv_barang_jenis_id,
                kode_jenis,
                nama_jenis
            FROM inv_barang_jenis_mst
            WHERE status = TRUE
            ORDER BY nama_jenis ASC
        """)

        jenis = _rows_to_dict(cur, cur.fetchall())

        # =============================================
        # MASTER KATEGORI BARANG
        # =============================================

        cur.execute("""
            SELECT
                k.inv_barang_kategori_id,
                k.inv_barang_jenis_id,
                j.nama_jenis,
                k.kode_kategori,
                k.nama_kategori
            FROM inv_barang_kategori_mst k
            LEFT JOIN inv_barang_jenis_mst j
                ON j.inv_barang_jenis_id = k.inv_barang_jenis_id
            WHERE k.status = TRUE
            ORDER BY k.nama_kategori ASC
        """)

        kategori = _rows_to_dict(cur, cur.fetchall())

        # =============================================
        # MASTER TIPE BARANG
        # =============================================

        cur.execute("""
            SELECT
                inv_barang_tipe_id,
                kode_tipe,
                nama_tipe,
                keterangan
            FROM inv_barang_tipe_mst
            WHERE status = TRUE
            ORDER BY nama_tipe ASC
        """)

        tipe = _rows_to_dict(cur, cur.fetchall())

        return jsonify({
            "status": "success",
            "message": "Master filter berhasil diambil.",
            "data": {
                "ruangan": ruangan,
                "jenis": jenis,
                "kategori": kategori,
                "tipe": tipe
            }
        }), 200

    except Exception as e:
        print("ERROR FILTER MASTER LAPORAN PERSEDIAAN:", e)

        return jsonify({
            "status": "error",
            "message": "Gagal mengambil master filter: " + str(e)
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()


# =====================================================
# LAPORAN PERSEDIAAN BARANG PER RUANGAN
# SUMBER STOK: inv_barang_batch_stok
# SUMBER NILAI: qty_sisa * harga_perolehan
# HAK AKSES: ROLE_KLINIK_MAP
# =====================================================
@inv_laporan_persediaan_api.route(
    "/list",
    methods=["GET"]
)
def list_laporan_persediaan():

    conn = cur = None

    try:
        # =============================================
        # VALIDASI LOGIN DAN ROLE
        # =============================================

        user_id, role_id = _validasi_session()

        if not user_id:
            return jsonify({
                "status": "error",
                "message": "Session login tidak ditemukan. Silakan login kembali."
            }), 401

        if not role_id:
            return jsonify({
                "status": "error",
                "message": "Session role tidak ditemukan. Silakan login kembali."
            }), 401

        # =============================================
        # FILTER PERIODE
        # =============================================

        tanggal_mulai = request.args.get("tanggal_mulai", "").strip()
        tanggal_akhir = request.args.get("tanggal_akhir", "").strip()

        if not tanggal_mulai or not tanggal_akhir:
            return jsonify({
                "status": "error",
                "message": "Tanggal mulai dan tanggal akhir wajib diisi."
            }), 400

        try:
            tanggal_mulai = datetime.strptime(
                tanggal_mulai, "%Y-%m-%d"
            ).date()

            tanggal_akhir = datetime.strptime(
                tanggal_akhir, "%Y-%m-%d"
            ).date()

        except ValueError:
            return jsonify({
                "status": "error",
                "message": "Format tanggal harus YYYY-MM-DD."
            }), 400

        if tanggal_mulai > tanggal_akhir:
            return jsonify({
                "status": "error",
                "message": "Tanggal mulai tidak boleh lebih besar dari tanggal akhir."
            }), 400

        # =============================================
        # FILTER MASTER
        # =============================================

        ruangan_id = _parse_filter_id(
            request.args.get("ruangan_id"),
            "ruangan"
        )

        jenis_id = _parse_filter_id(
            request.args.get("jenis_id"),
            "jenis barang"
        )

        kategori_id = _parse_filter_id(
            request.args.get("kategori_id"),
            "kategori"
        )

        tipe_id = _parse_filter_id(
            request.args.get("tipe_id"),
            "tipe barang"
        )

        pencarian = request.args.get("q", "").strip()

        conn = get_db()
        cur = conn.cursor()

        # =============================================
        # VALIDASI HAK AKSES RUANGAN
        # =============================================

        if ruangan_id is not None:

            cur.execute("""
                SELECT 1
                FROM role_klinik_map rkm
                JOIN ruangan_mst r
                    ON r.ruangan_id = rkm.ruangan_id
                WHERE rkm.role_id = %s
                  AND rkm.ruangan_id = %s
                  AND r.status = TRUE
                LIMIT 1
            """, (role_id, ruangan_id))

            if not cur.fetchone():
                return jsonify({
                    "status": "error",
                    "message": "Anda tidak memiliki hak akses ke ruangan tersebut."
                }), 403

        # =============================================
        # QUERY LAPORAN PERSEDIAAN PERIODE
        # =============================================

        cur.execute("""
            WITH periode AS (
                SELECT
                    %s::DATE AS tanggal_mulai,
                    %s::DATE AS tanggal_akhir
            ),

            -- =========================================
            -- SUMBER TRANSAKSI PERSEDIAAN
            -- =========================================

            events AS (

                -- -------------------------------------
                -- 1. PENERIMAAN BARANG
                -- -------------------------------------

                SELECT
                    d.inv_barang_id,
                    h.ruangan_id,
                    h.tanggal_masuk::DATE AS tanggal,

                    COALESCE(
                        d.qty_kecil,
                        d.qty,
                        0
                    )::NUMERIC AS qty_masuk,

                    0::NUMERIC AS qty_keluar,

                    COALESCE(
                        d.subtotal,
                        (
                            COALESCE(d.qty_kecil, d.qty, 0)
                            *
                            COALESCE(d.harga_kecil, d.harga, 0)
                        )
                    )::NUMERIC AS nilai_masuk,

                    0::NUMERIC AS nilai_keluar

                FROM inv_penerimaan_barang_detail d

                JOIN inv_penerimaan_barang_trx h
                    ON h.inv_penerimaan_barang_id =
                       d.inv_penerimaan_barang_id

                WHERE h.tanggal_masuk IS NOT NULL


                UNION ALL


                -- -------------------------------------
                -- 2. PEMAKAIAN BARANG FIFO
                -- -------------------------------------

                SELECT
                    bh.inv_barang_id,
                    bh.ruangan_id,
                    h.tanggal_pemakaian::DATE AS tanggal,

                    0::NUMERIC AS qty_masuk,

                    COALESCE(
                        bh.qty_pemakaian,
                        0
                    )::NUMERIC AS qty_keluar,

                    0::NUMERIC AS nilai_masuk,

                    (
                        COALESCE(bh.qty_pemakaian, 0)
                        *
                        COALESCE(bh.harga_perolehan, 0)
                    )::NUMERIC AS nilai_keluar

                FROM inv_barang_batch_pemakaian_ruangan bh

                JOIN inv_pemakaian_ruangan_detail d
                    ON d.inv_pemakaian_ruangan_detail_id =
                       bh.inv_pemakaian_ruangan_detail_id

                JOIN inv_pemakaian_ruangan_trx h
                    ON h.inv_pemakaian_ruangan_id =
                       d.inv_pemakaian_ruangan_id

                WHERE h.tanggal_pemakaian IS NOT NULL


                UNION ALL


                -- -------------------------------------
                -- 3. MUTASI KELUAR DARI RUANGAN ASAL
                -- -------------------------------------

                SELECT
                    bm.inv_barang_id,
                    bm.ruangan_asal_id AS ruangan_id,
                    h.tanggal_mutasi::DATE AS tanggal,

                    0::NUMERIC AS qty_masuk,

                    COALESCE(
                        bm.qty_mutasi,
                        0
                    )::NUMERIC AS qty_keluar,

                    0::NUMERIC AS nilai_masuk,

                    (
                        COALESCE(bm.qty_mutasi, 0)
                        *
                        COALESCE(bm.harga_perolehan, 0)
                    )::NUMERIC AS nilai_keluar

                FROM inv_barang_batch_mutasi bm

                JOIN inv_mutasi_barang_detail d
                    ON d.inv_mutasi_detail_id =
                       bm.inv_mutasi_detail_id

                JOIN inv_mutasi_barang_trx h
                    ON h.inv_mutasi_barang_id =
                       d.inv_mutasi_barang_id

                WHERE h.tanggal_mutasi IS NOT NULL


                UNION ALL


                -- -------------------------------------
                -- 4. MUTASI MASUK KE RUANGAN TUJUAN
                -- -------------------------------------

                SELECT
                    bm.inv_barang_id,
                    bm.ruangan_tujuan_id AS ruangan_id,
                    h.tanggal_mutasi::DATE AS tanggal,

                    COALESCE(
                        bm.qty_mutasi,
                        0
                    )::NUMERIC AS qty_masuk,

                    0::NUMERIC AS qty_keluar,

                    (
                        COALESCE(bm.qty_mutasi, 0)
                        *
                        COALESCE(bm.harga_perolehan, 0)
                    )::NUMERIC AS nilai_masuk,

                    0::NUMERIC AS nilai_keluar

                FROM inv_barang_batch_mutasi bm

                JOIN inv_mutasi_barang_detail d
                    ON d.inv_mutasi_detail_id =
                       bm.inv_mutasi_detail_id

                JOIN inv_mutasi_barang_trx h
                    ON h.inv_mutasi_barang_id =
                       d.inv_mutasi_barang_id

                WHERE h.tanggal_mutasi IS NOT NULL
            ),

            -- =========================================
            -- REKAP SALDO AWAL DAN MUTASI PERIODE
            -- =========================================

            rekap AS (

                SELECT
                    e.inv_barang_id,
                    e.ruangan_id,

                    -- SALDO AWAL QTY
                    SUM(
                        CASE
                            WHEN e.tanggal < p.tanggal_mulai
                            THEN e.qty_masuk - e.qty_keluar
                            ELSE 0
                        END
                    ) AS saldo_awal,

                    -- NILAI SALDO AWAL
                    SUM(
                        CASE
                            WHEN e.tanggal < p.tanggal_mulai
                            THEN e.nilai_masuk - e.nilai_keluar
                            ELSE 0
                        END
                    ) AS nilai_saldo_awal,

                    -- QTY MASUK PERIODE
                    SUM(
                        CASE
                            WHEN e.tanggal BETWEEN
                                 p.tanggal_mulai AND p.tanggal_akhir
                            THEN e.qty_masuk
                            ELSE 0
                        END
                    ) AS qty_masuk,

                    -- NILAI MASUK PERIODE
                    SUM(
                        CASE
                            WHEN e.tanggal BETWEEN
                                 p.tanggal_mulai AND p.tanggal_akhir
                            THEN e.nilai_masuk
                            ELSE 0
                        END
                    ) AS nilai_masuk,

                    -- QTY KELUAR PERIODE
                    SUM(
                        CASE
                            WHEN e.tanggal BETWEEN
                                 p.tanggal_mulai AND p.tanggal_akhir
                            THEN e.qty_keluar
                            ELSE 0
                        END
                    ) AS qty_keluar,

                    -- NILAI KELUAR PERIODE
                    SUM(
                        CASE
                            WHEN e.tanggal BETWEEN
                                 p.tanggal_mulai AND p.tanggal_akhir
                            THEN e.nilai_keluar
                            ELSE 0
                        END
                    ) AS nilai_keluar

                FROM events e

                CROSS JOIN periode p

                GROUP BY
                    e.inv_barang_id,
                    e.ruangan_id
            )

            -- =========================================
            -- HASIL LAPORAN
            -- =========================================

            SELECT

                b.inv_barang_id,
                b.kode_barang,
                b.nama_barang,

                b.inv_barang_jenis_id,
                j.kode_jenis,
                j.nama_jenis,

                b.inv_barang_kategori_id,
                k.kode_kategori,
                k.nama_kategori,

                b.inv_barang_tipe_id,
                t.kode_tipe,
                t.nama_tipe,

                b.satuan_besar_id,
                sb.nama_satuan AS satuan_besar,

                b.satuan_kecil_id,
                sk.nama_satuan AS satuan_kecil,

                b.konversi_satuan,

                rp.ruangan_id,
                r.ruangan_nama,

                -- =====================================
                -- SATUAN BESAR
                -- =====================================

                ROUND(
                    COALESCE(rp.saldo_awal, 0)
                    /
                    NULLIF(b.konversi_satuan, 0),
                    4
                ) AS saldo_awal_besar,

                COALESCE(
                    rp.nilai_saldo_awal, 0
                ) AS persediaan_saldo_awal_besar,

                ROUND(
                    COALESCE(rp.qty_masuk, 0)
                    /
                    NULLIF(b.konversi_satuan, 0),
                    4
                ) AS qty_masuk_besar,

                COALESCE(
                    rp.nilai_masuk, 0
                ) AS persediaan_masuk_besar,

                ROUND(
                    COALESCE(rp.qty_keluar, 0)
                    /
                    NULLIF(b.konversi_satuan, 0),
                    4
                ) AS qty_keluar_besar,

                COALESCE(
                    rp.nilai_keluar, 0
                ) AS persediaan_keluar_besar,

                ROUND(
                    (
                        COALESCE(rp.saldo_awal, 0)
                        + COALESCE(rp.qty_masuk, 0)
                        - COALESCE(rp.qty_keluar, 0)
                    )
                    /
                    NULLIF(b.konversi_satuan, 0),
                    4
                ) AS saldo_akhir_besar,

                (
                    COALESCE(rp.nilai_saldo_awal, 0)
                    + COALESCE(rp.nilai_masuk, 0)
                    - COALESCE(rp.nilai_keluar, 0)
                ) AS persediaan_akhir_besar,

                -- =====================================
                -- SATUAN KECIL
                -- =====================================

                COALESCE(
                    rp.saldo_awal, 0
                ) AS saldo_awal_kecil,

                COALESCE(
                    rp.nilai_saldo_awal, 0
                ) AS persediaan_saldo_awal_kecil,

                COALESCE(
                    rp.qty_masuk, 0
                ) AS qty_masuk_kecil,

                COALESCE(
                    rp.nilai_masuk, 0
                ) AS persediaan_masuk_kecil,

                COALESCE(
                    rp.qty_keluar, 0
                ) AS qty_keluar_kecil,

                COALESCE(
                    rp.nilai_keluar, 0
                ) AS persediaan_keluar_kecil,

                (
                    COALESCE(rp.saldo_awal, 0)
                    + COALESCE(rp.qty_masuk, 0)
                    - COALESCE(rp.qty_keluar, 0)
                ) AS saldo_akhir_kecil,

                (
                    COALESCE(rp.nilai_saldo_awal, 0)
                    + COALESCE(rp.nilai_masuk, 0)
                    - COALESCE(rp.nilai_keluar, 0)
                ) AS persediaan_akhir_kecil,

                -- =====================================
                -- JUMLAH BATCH STOK SAAT INI
                -- =====================================

                (
                    SELECT COUNT(*)
                    FROM inv_barang_batch_stok bs
                    WHERE bs.inv_barang_id = b.inv_barang_id
                      AND bs.ruangan_id = rp.ruangan_id
                      AND bs.qty_sisa > 0
                ) AS jumlah_batch

            FROM rekap rp

            JOIN inv_barang_mst b
                ON b.inv_barang_id = rp.inv_barang_id

            LEFT JOIN inv_barang_jenis_mst j
                ON j.inv_barang_jenis_id =
                   b.inv_barang_jenis_id

            LEFT JOIN inv_barang_kategori_mst k
                ON k.inv_barang_kategori_id =
                   b.inv_barang_kategori_id

            LEFT JOIN inv_barang_tipe_mst t
                ON t.inv_barang_tipe_id =
                   b.inv_barang_tipe_id

            LEFT JOIN inv_barang_satuan_mst sb
                ON sb.inv_barang_satuan_id =
                   b.satuan_besar_id

            LEFT JOIN inv_barang_satuan_mst sk
                ON sk.inv_barang_satuan_id =
                   b.satuan_kecil_id

            JOIN ruangan_mst r
                ON r.ruangan_id = rp.ruangan_id
               AND r.status = TRUE

            WHERE
                b.status = TRUE

                AND EXISTS (
                    SELECT 1
                    FROM role_klinik_map rkm
                    WHERE rkm.role_id = %s
                      AND rkm.ruangan_id = rp.ruangan_id
                )

                AND (
                    %s IS NULL
                    OR rp.ruangan_id = %s
                )

                AND (
                    %s IS NULL
                    OR b.inv_barang_jenis_id = %s
                )

                AND (
                    %s IS NULL
                    OR b.inv_barang_kategori_id = %s
                )

                AND (
                    %s IS NULL
                    OR b.inv_barang_tipe_id = %s
                )

                AND (
                    %s = ''
                    OR b.kode_barang ILIKE %s
                    OR b.nama_barang ILIKE %s
                    OR COALESCE(r.ruangan_nama, '') ILIKE %s
                    OR COALESCE(k.nama_kategori, '') ILIKE %s
                )

            ORDER BY
                r.ruangan_nama ASC,
                b.nama_barang ASC

        """, (
            tanggal_mulai,
            tanggal_akhir,

            role_id,

            ruangan_id,
            ruangan_id,

            jenis_id,
            jenis_id,

            kategori_id,
            kategori_id,

            tipe_id,
            tipe_id,

            pencarian,
            f"%{pencarian}%",
            f"%{pencarian}%",
            f"%{pencarian}%",
            f"%{pencarian}%"
        ))

        data = _rows_to_dict(cur, cur.fetchall())

        # =============================================
        # RINGKASAN LAPORAN
        # =============================================

        total_barang = len(data)

        total_batch = sum(
            int(item["jumlah_batch"] or 0)
            for item in data
        )

        total_nilai = sum(
            (
                Decimal(
                    str(item["persediaan_akhir_kecil"] or 0)
                )
                for item in data
            ),
            Decimal("0")
        )

        return jsonify({
            "status": "success",
            "message": "Laporan persediaan periode berhasil diambil.",

            "periode": {
                "tanggal_mulai": tanggal_mulai.isoformat(),
                "tanggal_akhir": tanggal_akhir.isoformat()
            },

            "summary": {
                "total_barang": total_barang,
                "total_batch": total_batch,
                "total_nilai_persediaan": float(total_nilai)
            },

            "total": len(data),
            "data": data

        }), 200

    except ValueError as e:

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 400

    except Exception as e:

        print(
            "ERROR LAPORAN PERSEDIAAN BARANG:",
            e
        )

        return jsonify({
            "status": "error",
            "message": "Gagal mengambil laporan persediaan: " + str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()