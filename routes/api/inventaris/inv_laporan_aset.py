from datetime import date, datetime
from decimal import Decimal
from flask import Blueprint, jsonify, request
from extensions.db import get_db



inv_laporan_aset_api = Blueprint(
    "inv_laporan_aset_api",
    __name__,
    url_prefix="/api/inventaris/laporan_aset"
)


def _json_value(value):
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    return value


def _rows_to_dict(cur, rows):
    columns = [desc[0] for desc in cur.description]
    return [
        {key: _json_value(value) for key, value in zip(columns, row)}
        for row in rows
    ]


# =====================================================
# FILTER RUANGAN
# =====================================================
@inv_laporan_aset_api.route("/ruangan/list", methods=["GET"])
def list_ruangan_laporan_aset():
    conn = cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT DISTINCT
                r.ruangan_id,
                r.ruangan_nama
            FROM inv_barang_batch_stok bs
            JOIN ruangan_mst r
              ON r.ruangan_id = bs.ruangan_id
            WHERE bs.ruangan_id IS NOT NULL
              AND r.status = TRUE
              AND EXISTS (
                    SELECT 1
                    FROM inv_aset_trx a
                    JOIN inv_barang_mst b
                      ON b.inv_barang_id = a.inv_barang_id
                    WHERE b.inv_barang_tipe_id = 1
                      AND a.inv_barang_batch_id = bs.inv_barang_batch_id
              )
            ORDER BY r.ruangan_nama ASC
        """)

        rows = cur.fetchall()

        return jsonify({
            "status": "success",
            "total": len(rows),
            "data": _rows_to_dict(cur, rows)
        }), 200

    except Exception as e:
        print("ERROR LIST RUANGAN LAPORAN ASET:", e)
        return jsonify({
            "status": "error",
            "message": "Gagal mengambil daftar ruangan."
        }), 500

    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()


# =====================================================
# LAPORAN DAFTAR ASET
#
# Query parameter:
#   q              : nomor aset / kode barang / nama barang
#   ruangan_id     : filter ruangan (opsional)
#   tanggal_awal   : tanggal perolehan awal (opsional)
#   tanggal_akhir  : tanggal perolehan akhir (opsional)
#   dapat_disusutkan: true / false (opsional)
#   page           : halaman (default 1)
#   per_page       : jumlah data (default 50, maksimal 200)
#
# Catatan:
# Lokasi terkini diambil dari inv_barang_batch_stok.ruangan_id.
# Hanya barang tipe ASET (inv_barang_tipe_id = 1).
# =====================================================


@inv_laporan_aset_api.route("/list", methods=["GET"])
def list_laporan_aset():
    conn = cur = None

    try:
        # ==========================================
        # PARAMETER
        # ==========================================
        keyword = request.args.get("q", "").strip()
        ruangan_id = request.args.get("ruangan_id", type=int)
        tanggal_awal = request.args.get("tanggal_awal", "").strip()
        tanggal_akhir = request.args.get("tanggal_akhir", "").strip()

        tanggal_cutoff = request.args.get(
            "tanggal_cutoff", ""
        ).strip()

        dapat_disusutkan = request.args.get(
            "dapat_disusutkan", ""
        ).strip().lower()

        page = request.args.get("page", default=1, type=int)
        per_page = request.args.get("per_page", default=50, type=int)

        # ==========================================
        # DEFAULT TANGGAL CUTOFF
        # ==========================================
        if not tanggal_cutoff:
            tanggal_cutoff = datetime.now().date().isoformat()

        # ==========================================
        # VALIDASI
        # ==========================================
        if page < 1:
            return jsonify({
                "status": "error",
                "message": "Parameter page minimal 1."
            }), 400

        if per_page < 1:
            return jsonify({
                "status": "error",
                "message": "Parameter per_page minimal 1."
            }), 400

        per_page = min(per_page, 200)

        try:
            datetime.strptime(tanggal_cutoff, "%Y-%m-%d")
        except ValueError:
            return jsonify({
                "status": "error",
                "message": "Format tanggal_cutoff harus YYYY-MM-DD."
            }), 400

        if tanggal_awal:
            try:
                datetime.strptime(tanggal_awal, "%Y-%m-%d")
            except ValueError:
                return jsonify({
                    "status": "error",
                    "message": "Format tanggal_awal harus YYYY-MM-DD."
                }), 400

        if tanggal_akhir:
            try:
                datetime.strptime(tanggal_akhir, "%Y-%m-%d")
            except ValueError:
                return jsonify({
                    "status": "error",
                    "message": "Format tanggal_akhir harus YYYY-MM-DD."
                }), 400

        if tanggal_awal and tanggal_akhir and tanggal_awal > tanggal_akhir:
            return jsonify({
                "status": "error",
                "message": "Tanggal awal tidak boleh melebihi tanggal akhir."
            }), 400

        if dapat_disusutkan not in ("", "true", "false"):
            return jsonify({
                "status": "error",
                "message": "dapat_disusutkan harus true atau false."
            }), 400

        # ==========================================
        # FILTER
        # ==========================================
        where = [
            "bm.inv_barang_tipe_id = 1"
        ]

        params = []

        if keyword:
            where.append("""
                (
                    COALESCE(to_jsonb(a)->>'nomor_aset', '') ILIKE %s
                    OR COALESCE(bm.kode_barang, '') ILIKE %s
                    OR COALESCE(bm.nama_barang, '') ILIKE %s
                )
            """)

            like = f"%{keyword}%"
            params.extend([like, like, like])

        if ruangan_id:
            where.append("lokasi.ruangan_id = %s")
            params.append(ruangan_id)

        if tanggal_awal:
            where.append("a.tanggal_perolehan >= %s::date")
            params.append(tanggal_awal)

        if tanggal_akhir:
            where.append("a.tanggal_perolehan <= %s::date")
            params.append(tanggal_akhir)

        if dapat_disusutkan:
            where.append(
                "COALESCE(bm.dapat_disusutkan, FALSE) = %s"
            )
            params.append(dapat_disusutkan == "true")

        where_sql = " AND ".join(where)

        # ==========================================
        # KONEKSI DATABASE
        # ==========================================
        conn = get_db()
        cur = conn.cursor()

        # ==========================================
        # LOKASI TERKINI ASET
        # ==========================================
        join_lokasi = """
            LEFT JOIN LATERAL (
                SELECT
                    bs.ruangan_id,
                    bs.inv_barang_batch_id,
                    bs.nomor_batch,
                    bs.qty_sisa
                FROM inv_barang_batch_stok bs
                WHERE bs.inv_barang_batch_id = a.inv_barang_batch_id
                  AND bs.ruangan_id IS NOT NULL
                  AND COALESCE(bs.qty_sisa, 0) > 0
                ORDER BY bs.ruangan_id
                LIMIT 1
            ) lokasi ON TRUE

            LEFT JOIN ruangan_mst r
              ON r.ruangan_id = lokasi.ruangan_id
        """

        # ==========================================
        # TOTAL DATA
        # ==========================================
        cur.execute(f"""
            SELECT COUNT(*)
            FROM inv_aset_trx a

            JOIN inv_barang_mst bm
              ON bm.inv_barang_id = a.inv_barang_id

            {join_lokasi}

            WHERE {where_sql}
        """, tuple(params))

        total = cur.fetchone()[0]

        offset = (page - 1) * per_page

        # ==========================================
        # DATA LAPORAN ASET
        # ==========================================
        cur.execute(f"""
            SELECT
                a.*,

                -- ==================================
                -- MASTER BARANG
                -- ==================================
                bm.kode_barang,
                bm.nama_barang,
                bm.inv_barang_tipe_id,
                bm.dapat_disusutkan,

                -- ==================================
                -- SNAPSHOT METODE PENYUSUTAN
                -- ==================================
                a.inv_barang_metode_penyusutan_id
                    AS metode_penyusutan_id,

                mp.kode_metode,
                mp.nama_metode,

                -- ==================================
                -- SNAPSHOT UMUR EKONOMIS
                -- ==================================
                NULL::integer AS umur_ekonomis_id,

                a.umur_ekonomis_bulan,

                CASE
                    WHEN a.umur_ekonomis_bulan IS NULL
                        THEN NULL

                    WHEN a.umur_ekonomis_bulan %% 12 = 0
                        THEN (
                            a.umur_ekonomis_bulan / 12
                        )::text || ' Tahun'

                    ELSE
                        a.umur_ekonomis_bulan::text || ' Bulan'
                END AS umur_ekonomis,

                -- ==================================
                -- SNAPSHOT NILAI RESIDU
                -- ==================================
                NULL::integer AS nilai_residu_id,

                CASE
                    WHEN COALESCE(a.nilai_residu, 0) > 0
                        THEN 'Dengan Nilai Residu'
                    ELSE
                        'Tanpa Nilai Residu'
                END AS nama_residu,

                COALESCE(a.nilai_residu, 0)::numeric
                    AS nilai_residu,

                -- ==================================
                -- LOKASI
                -- ==================================
                lokasi.ruangan_id,
                r.ruangan_nama,

                lokasi.inv_barang_batch_id AS batch_stok_id,
                lokasi.nomor_batch,
                lokasi.qty_sisa,

                -- ==================================
                -- TANGGAL PERHITUNGAN
                -- ==================================
                cutoff.tanggal_cutoff,

                -- ==================================
                -- HARGA PEROLEHAN PER UNIT
                -- ==================================
                harga_asal.harga_perolehan,

                -- ==================================
                -- JUMLAH BULAN PENYUSUTAN
                -- ==================================
                CASE
                    WHEN COALESCE(bm.dapat_disusutkan, FALSE) = FALSE
                        THEN 0

                    WHEN COALESCE(a.umur_ekonomis_bulan, 0) <= 0
                        THEN 0

                    WHEN a.tanggal_perolehan IS NULL
                        THEN 0

                    WHEN cutoff.tanggal_cutoff < a.tanggal_perolehan::date
                        THEN 0

                    ELSE
                        LEAST(
                            a.umur_ekonomis_bulan,
                            GREATEST(
                                0,
                                (
                                    (
                                        EXTRACT(YEAR FROM cutoff.tanggal_cutoff)
                                        - EXTRACT(YEAR FROM a.tanggal_perolehan)
                                    ) * 12
                                    +
                                    (
                                        EXTRACT(MONTH FROM cutoff.tanggal_cutoff)
                                        - EXTRACT(MONTH FROM a.tanggal_perolehan)
                                    )
                                )::integer
                                -
                                CASE
                                    WHEN EXTRACT(DAY FROM cutoff.tanggal_cutoff)
                                         <
                                         LEAST(
                                             EXTRACT(DAY FROM a.tanggal_perolehan),
                                             EXTRACT(
                                                 DAY FROM (
                                                     DATE_TRUNC('month', cutoff.tanggal_cutoff)
                                                     + INTERVAL '1 month - 1 day'
                                                 )
                                             )
                                         )
                                    THEN 1
                                    ELSE 0
                                END
                            )
                        )
                END AS bulan_disusutkan,

                -- ==================================
                -- AKUMULASI PENYUSUTAN
                -- METODE GARIS LURUS BULANAN
                -- ==================================
                CASE
                    WHEN COALESCE(bm.dapat_disusutkan, FALSE) = FALSE
                        THEN 0::numeric

                    WHEN COALESCE(a.umur_ekonomis_bulan, 0) <= 0
                        THEN 0::numeric

                    WHEN a.tanggal_perolehan IS NULL
                        THEN 0::numeric

                    WHEN NOT (
                        LOWER(COALESCE(mp.nama_metode, ''))
                            LIKE '%%garis lurus%%'
                        OR LOWER(COALESCE(mp.kode_metode, ''))
                            IN ('gl', 'garis_lurus', 'straight_line')
                    )
                        THEN 0::numeric

                    ELSE
                        ROUND(
                            (
                                GREATEST(
                                    harga_asal.harga_perolehan
                                    - COALESCE(a.nilai_residu, 0),
                                    0
                                )
                                / NULLIF(a.umur_ekonomis_bulan, 0)
                            )
                            *
                            CASE
                                WHEN cutoff.tanggal_cutoff
                                     < a.tanggal_perolehan::date
                                    THEN 0

                                ELSE
                                    LEAST(
                                        a.umur_ekonomis_bulan,
                                        GREATEST(
                                            0,
                                            (
                                                (
                                                    EXTRACT(YEAR FROM cutoff.tanggal_cutoff)
                                                    - EXTRACT(YEAR FROM a.tanggal_perolehan)
                                                ) * 12
                                                +
                                                (
                                                    EXTRACT(MONTH FROM cutoff.tanggal_cutoff)
                                                    - EXTRACT(MONTH FROM a.tanggal_perolehan)
                                                )
                                            )::integer
                                            -
                                            CASE
                                                WHEN EXTRACT(DAY FROM cutoff.tanggal_cutoff)
                                                     < EXTRACT(DAY FROM a.tanggal_perolehan)
                                                THEN 1
                                                ELSE 0
                                            END
                                        )
                                    )
                            END,
                            2
                        )
                END AS akumulasi_penyusutan,

                -- ==================================
                -- NILAI BUKU
                -- ==================================
                GREATEST(
                    harga_asal.harga_perolehan
                    -
                    CASE
                        WHEN COALESCE(bm.dapat_disusutkan, FALSE) = FALSE
                            THEN 0

                        WHEN COALESCE(a.umur_ekonomis_bulan, 0) <= 0
                            THEN 0

                        WHEN a.tanggal_perolehan IS NULL
                            THEN 0

                        WHEN NOT (
                            LOWER(COALESCE(mp.nama_metode, ''))
                                LIKE '%%garis lurus%%'
                            OR LOWER(COALESCE(mp.kode_metode, ''))
                                IN ('gl', 'garis_lurus', 'straight_line')
                        )
                            THEN 0

                        ELSE
                            ROUND(
                                (
                                    GREATEST(
                                        harga_asal.harga_perolehan
                                        - COALESCE(a.nilai_residu, 0),
                                        0
                                    )
                                    / NULLIF(a.umur_ekonomis_bulan, 0)
                                )
                                *
                                CASE
                                    WHEN cutoff.tanggal_cutoff
                                         < a.tanggal_perolehan::date
                                        THEN 0

                                    ELSE
                                        LEAST(
                                            a.umur_ekonomis_bulan,
                                            GREATEST(
                                                0,
                                                (
                                                    (
                                                        EXTRACT(YEAR FROM cutoff.tanggal_cutoff)
                                                        - EXTRACT(YEAR FROM a.tanggal_perolehan)
                                                    ) * 12
                                                    +
                                                    (
                                                        EXTRACT(MONTH FROM cutoff.tanggal_cutoff)
                                                        - EXTRACT(MONTH FROM a.tanggal_perolehan)
                                                    )
                                                )::integer
                                                -
                                                CASE
                                                    WHEN EXTRACT(DAY FROM cutoff.tanggal_cutoff)
                                                         < EXTRACT(DAY FROM a.tanggal_perolehan)
                                                    THEN 1
                                                    ELSE 0
                                                END
                                            )
                                        )
                                END,
                                2
                            )
                    END,
                    COALESCE(a.nilai_residu, 0)
                )::numeric AS nilai_buku

            FROM inv_aset_trx a

            JOIN inv_barang_mst bm
              ON bm.inv_barang_id = a.inv_barang_id

            -- ==================================
            -- TANGGAL CUTOFF
            -- ==================================
            CROSS JOIN (
                SELECT %s::date AS tanggal_cutoff
            ) cutoff

            -- ==================================
            -- SUMBER HARGA TRANSAKSI
            -- ==================================
            LEFT JOIN LATERAL (
                SELECT
                    (
                        pd.subtotal / NULLIF(pd.qty_besar, 0)
                    )::numeric AS harga_perolehan

                FROM inv_barang_batch_stok bs_asal

                JOIN inv_penerimaan_barang_detail pd
                  ON pd.inv_penerimaan_barang_detail_id =
                     bs_asal.inv_penerimaan_barang_detail_id

                WHERE bs_asal.inv_barang_batch_id =
                      a.inv_barang_batch_id

                LIMIT 1
            ) harga_asal ON TRUE

            -- ==================================
            -- METODE PENYUSUTAN
            -- ==================================
            LEFT JOIN inv_barang_metode_penyusutan_mst mp
              ON mp.inv_barang_metode_penyusutan_id =
                 a.inv_barang_metode_penyusutan_id

            {join_lokasi}

            WHERE {where_sql}

            ORDER BY
                a.tanggal_perolehan DESC,
                a.inv_aset_id DESC

            LIMIT %s OFFSET %s

        """, tuple([tanggal_cutoff] + params + [per_page, offset]))

        rows = cur.fetchall()
        data = _rows_to_dict(cur, rows)

        # ==========================================
        # RESPONSE
        # ==========================================
        return jsonify({
            "status": "success",

            "filter": {
                "q": keyword,
                "ruangan_id": ruangan_id,
                "tanggal_awal": tanggal_awal or None,
                "tanggal_akhir": tanggal_akhir or None,
                "tanggal_cutoff": tanggal_cutoff,
                "dapat_disusutkan": (
                    dapat_disusutkan if dapat_disusutkan else None
                )
            },

            "pagination": {
                "page": page,
                "per_page": per_page,
                "total": total,
                "total_pages": (
                    (total + per_page - 1) // per_page
                )
            },

            "total": len(data),
            "data": data

        }), 200

    except Exception as e:
        if conn:
            conn.rollback()

        print("ERROR LAPORAN ASET:", e)

        return jsonify({
            "status": "error",
            "message": "Gagal mengambil laporan aset.",
            "detail": str(e)
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()
