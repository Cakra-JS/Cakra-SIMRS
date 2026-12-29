from flask import Blueprint, jsonify, request, session
from extensions.db import get_db
from decimal import Decimal
from datetime import datetime, date

inv_laporan_kartu_stok_api = Blueprint(
    "inv_laporan_kartu_stok_api",
    __name__,
    url_prefix="/api/inventaris/laporan_kartu_stok"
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


def _role_id():
    return session.get("role_id")


# =====================================================
# LIST RUANGAN BERDASARKAN ROLE LOGIN
# =====================================================
@inv_laporan_kartu_stok_api.route("/ruangan/list", methods=["GET"])
def list_ruangan_kartu_stok():
    conn = cur = None
    try:
        role_id = _role_id()
        if not role_id:
            return jsonify({"status": "error", "message": "Role pengguna tidak ditemukan."}), 401

        conn = get_db()
        cur = conn.cursor()
        cur.execute("""
            SELECT DISTINCT r.ruangan_id, r.ruangan_nama
            FROM role_klinik_map rkm
            JOIN ruangan_mst r ON r.ruangan_id = rkm.ruangan_id
            WHERE rkm.role_id = %s
              AND r.status = TRUE
            ORDER BY r.ruangan_nama ASC
        """, (role_id,))
        rows = cur.fetchall()
        return jsonify({"status": "success", "total": len(rows), "data": _rows_to_dict(cur, rows)}), 200
    except Exception as e:
        print("ERROR LIST RUANGAN KARTU STOK:", e)
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()


# =====================================================
# LIST MASTER BARANG
# =====================================================
@inv_laporan_kartu_stok_api.route("/barang/list", methods=["GET"])
def list_barang_kartu_stok():
    conn = cur = None
    try:
        keyword = request.args.get("q", "").strip()
        conn = get_db()
        cur = conn.cursor()
        cur.execute("""
            SELECT b.inv_barang_id, b.kode_barang, b.nama_barang,
                   b.satuan_besar_id, sb.nama_satuan AS satuan_besar,
                   b.satuan_kecil_id, sk.nama_satuan AS satuan_kecil,
                   b.konversi_satuan
            FROM inv_barang_mst b
            LEFT JOIN inv_barang_satuan_mst sb
              ON sb.inv_barang_satuan_id = b.satuan_besar_id
            LEFT JOIN inv_barang_satuan_mst sk
              ON sk.inv_barang_satuan_id = b.satuan_kecil_id
            WHERE b.status = TRUE
              AND (b.kode_barang ILIKE %s OR b.nama_barang ILIKE %s)
            ORDER BY b.nama_barang ASC
            LIMIT 100
        """, (f"%{keyword}%", f"%{keyword}%"))
        rows = cur.fetchall()
        return jsonify({"status": "success", "total": len(rows), "data": _rows_to_dict(cur, rows)}), 200
    except Exception as e:
        print("ERROR LIST BARANG KARTU STOK:", e)
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()


# =====================================================
# KARTU STOK
# Query parameter: ruangan_id, tanggal_awal, tanggal_akhir,
# inv_barang_id (opsional)
# =====================================================
@inv_laporan_kartu_stok_api.route("/list", methods=["GET"])
def list_kartu_stok():
    conn = cur = None
    try:
        role_id = _role_id()
        if not role_id:
            return jsonify({"status": "error", "message": "Role pengguna tidak ditemukan."}), 401

        ruangan_id = request.args.get("ruangan_id", type=int)
        tanggal_awal = request.args.get("tanggal_awal", "").strip()
        tanggal_akhir = request.args.get("tanggal_akhir", "").strip()
        inv_barang_id = request.args.get("inv_barang_id", type=int)

        if not ruangan_id:
            return jsonify({"status": "error", "message": "Ruangan wajib dipilih."}), 400
        if not tanggal_awal or not tanggal_akhir:
            return jsonify({"status": "error", "message": "Tanggal awal dan tanggal akhir wajib diisi."}), 400
        try:
            datetime.strptime(tanggal_awal, "%Y-%m-%d")
            datetime.strptime(tanggal_akhir, "%Y-%m-%d")
        except ValueError:
            return jsonify({"status": "error", "message": "Format tanggal harus YYYY-MM-DD."}), 400
        if tanggal_awal > tanggal_akhir:
            return jsonify({"status": "error", "message": "Tanggal awal tidak boleh melebihi tanggal akhir."}), 400

        conn = get_db()
        cur = conn.cursor()

        # Pastikan ruangan memang berada dalam cakupan role pengguna.
        cur.execute("""
            SELECT 1
            FROM role_klinik_map
            WHERE role_id = %s AND ruangan_id = %s
            LIMIT 1
        """, (role_id, ruangan_id))
        if not cur.fetchone():
            return jsonify({"status": "error", "message": "Anda tidak memiliki akses ke ruangan tersebut."}), 403

        item_filter = ""
        params = [ruangan_id, ruangan_id, ruangan_id, ruangan_id, tanggal_akhir]
        if inv_barang_id:
            item_filter = " AND m.inv_barang_id = %s"
            params.append(inv_barang_id)
        params.extend([tanggal_awal, tanggal_awal, tanggal_akhir])

        cur.execute(f"""
            WITH mutasi AS (

                -- PENERIMAAN
                SELECT
                    p.tanggal_masuk::date AS tanggal,
                    p.create_time AS waktu_urut,
                    p.nomor_penerimaan::text AS nomor_transaksi,
                    'PENERIMAAN'::text AS jenis_transaksi,
                    d.inv_barang_id,
                    b.kode_barang,
                    b.nama_barang,
                    STRING_AGG(DISTINCT bs.nomor_batch::text, ', ') AS nomor_batch,
                    p.ruangan_id,
                    SUM(bs.qty_masuk)::numeric AS qty_masuk,
                    0::numeric AS qty_keluar,
                    SUM(bs.qty_masuk * bs.harga_perolehan)::numeric AS nilai_masuk,
                    0::numeric AS nilai_keluar,
                    CONCAT(
                        'No: ', p.nomor_penerimaan,
                        ' | Supplier: ', COALESCE(s.supplier_nama, '-'),
                        CASE WHEN COALESCE(p.keterangan, '') <> ''
                             THEN ' | ' || p.keterangan ELSE '' END
                    ) AS keterangan
                FROM inv_penerimaan_barang_trx p
                LEFT JOIN supplier_mst s ON s.supplier_id = p.supplier_id
                JOIN inv_penerimaan_barang_detail d
                  ON d.inv_penerimaan_barang_id = p.inv_penerimaan_barang_id
                JOIN inv_barang_batch_stok bs
                  ON bs.inv_penerimaan_barang_detail_id = d.inv_penerimaan_barang_detail_id
                 AND bs.ruangan_id = p.ruangan_id
                JOIN inv_barang_mst b ON b.inv_barang_id = d.inv_barang_id
                WHERE p.ruangan_id = %s
                GROUP BY p.tanggal_masuk, p.create_time, p.nomor_penerimaan,
                         d.inv_barang_id, b.kode_barang, b.nama_barang,
                         p.ruangan_id, p.keterangan, s.supplier_nama

                UNION ALL

                -- PEMAKAIAN RUANGAN
                SELECT
                    h.tanggal_pemakaian::date,
                    h.create_time,
                    h.nomor_pemakaian::text,
                    'PEMAKAIAN'::text,
                    d.inv_barang_id,
                    b.kode_barang,
                    b.nama_barang,
                    STRING_AGG(DISTINCT bp.nomor_batch::text, ', '),
                    h.ruangan_id,
                    0::numeric,
                    SUM(bp.qty_pemakaian)::numeric,
                    0::numeric,
                    SUM(bp.qty_pemakaian * bp.harga_perolehan)::numeric,
                    CONCAT(
                        'No: ', h.nomor_pemakaian,
                        ' | Ruangan: ', COALESCE(r.ruangan_nama, '-'),
                        CASE WHEN COALESCE(h.keterangan, '') <> ''
                             THEN ' | ' || h.keterangan ELSE '' END
                    )
                FROM inv_pemakaian_ruangan_trx h
                JOIN inv_pemakaian_ruangan_detail d
                  ON d.inv_pemakaian_ruangan_id = h.inv_pemakaian_ruangan_id
                JOIN inv_barang_batch_pemakaian_ruangan bp
                  ON bp.inv_pemakaian_ruangan_detail_id = d.inv_pemakaian_ruangan_detail_id
                JOIN inv_barang_mst b ON b.inv_barang_id = d.inv_barang_id
                LEFT JOIN ruangan_mst r ON r.ruangan_id = h.ruangan_id
                WHERE h.ruangan_id = %s
                GROUP BY h.tanggal_pemakaian, h.create_time, h.nomor_pemakaian,
                         d.inv_barang_id, b.kode_barang, b.nama_barang,
                         h.ruangan_id, r.ruangan_nama, h.keterangan

                UNION ALL

                -- MUTASI MASUK
                SELECT
                    h.tanggal_mutasi::date,
                    h.create_time,
                    h.nomor_mutasi::text,
                    'MUTASI MASUK'::text,
                    bm.inv_barang_id,
                    b.kode_barang,
                    b.nama_barang,
                    NULL::text AS nomor_batch,
                    bm.ruangan_tujuan_id,
                    SUM(bm.qty_mutasi)::numeric,
                    0::numeric,
                    SUM(bm.qty_mutasi * bm.harga_perolehan)::numeric,
                    0::numeric,
                    CONCAT(
                        'No: ', h.nomor_mutasi,
                        ' | Dari: ', COALESCE(ra.ruangan_nama, '-'),
                        ' | Ke: ', COALESCE(rt.ruangan_nama, '-'),
                        CASE WHEN COALESCE(h.keterangan, '') <> ''
                             THEN ' | ' || h.keterangan ELSE '' END
                    )
                FROM inv_mutasi_barang_trx h
                JOIN inv_mutasi_barang_detail d
                  ON d.inv_mutasi_barang_id = h.inv_mutasi_barang_id
                JOIN inv_barang_batch_mutasi bm
                  ON bm.inv_mutasi_detail_id = d.inv_mutasi_detail_id
                JOIN inv_barang_mst b ON b.inv_barang_id = bm.inv_barang_id
                LEFT JOIN ruangan_mst ra ON ra.ruangan_id = bm.ruangan_asal_id
                LEFT JOIN ruangan_mst rt ON rt.ruangan_id = bm.ruangan_tujuan_id
                WHERE bm.ruangan_tujuan_id = %s
                GROUP BY h.tanggal_mutasi, h.create_time, h.nomor_mutasi,
                         bm.inv_barang_id, b.kode_barang, b.nama_barang,
                         bm.ruangan_tujuan_id, bm.ruangan_asal_id,
                         ra.ruangan_nama, rt.ruangan_nama, h.keterangan

                UNION ALL

                -- MUTASI KELUAR
                SELECT
                    h.tanggal_mutasi::date,
                    h.create_time,
                    h.nomor_mutasi::text,
                    'MUTASI KELUAR'::text,
                    bm.inv_barang_id,
                    b.kode_barang,
                    b.nama_barang,
                    NULL::text AS nomor_batch,
                    bm.ruangan_asal_id,
                    0::numeric,
                    SUM(bm.qty_mutasi)::numeric,
                    0::numeric,
                    SUM(bm.qty_mutasi * bm.harga_perolehan)::numeric,
                    CONCAT(
                        'No: ', h.nomor_mutasi,
                        ' | Dari: ', COALESCE(ra.ruangan_nama, '-'),
                        ' | Ke: ', COALESCE(rt.ruangan_nama, '-'),
                        CASE WHEN COALESCE(h.keterangan, '') <> ''
                             THEN ' | ' || h.keterangan ELSE '' END
                    )
                FROM inv_mutasi_barang_trx h
                JOIN inv_mutasi_barang_detail d
                  ON d.inv_mutasi_barang_id = h.inv_mutasi_barang_id
                JOIN inv_barang_batch_mutasi bm
                  ON bm.inv_mutasi_detail_id = d.inv_mutasi_detail_id
                JOIN inv_barang_mst b ON b.inv_barang_id = bm.inv_barang_id
                LEFT JOIN ruangan_mst ra ON ra.ruangan_id = bm.ruangan_asal_id
                LEFT JOIN ruangan_mst rt ON rt.ruangan_id = bm.ruangan_tujuan_id
                WHERE bm.ruangan_asal_id = %s
                GROUP BY h.tanggal_mutasi, h.create_time, h.nomor_mutasi,
                         bm.inv_barang_id, b.kode_barang, b.nama_barang,
                         bm.ruangan_asal_id, bm.ruangan_tujuan_id,
                         ra.ruangan_nama, rt.ruangan_nama, h.keterangan

            ), filtered AS (
                SELECT m.*,
                       (m.qty_masuk - m.qty_keluar) AS qty_perubahan,
                       (m.nilai_masuk - m.nilai_keluar) AS nilai_perubahan
                FROM mutasi m
                WHERE m.tanggal <= %s::date
                  AND m.tanggal >= DATE '1900-01-01'
                  {item_filter}
            ), saldo_awal AS (
                SELECT inv_barang_id,
                       SUM(qty_perubahan) AS qty_awal,
                       SUM(nilai_perubahan) AS nilai_awal
                FROM filtered
                WHERE tanggal < %s::date
                GROUP BY inv_barang_id
            ), periode AS (
                SELECT * FROM filtered
                WHERE tanggal BETWEEN %s::date AND %s::date
            ), saldo_berjalan AS (
                SELECT p.*,
                       COALESCE(sa.qty_awal, 0)
                       + SUM(p.qty_perubahan) OVER (
                            PARTITION BY p.inv_barang_id
                            ORDER BY p.tanggal, p.waktu_urut,
                                     p.nomor_transaksi, p.jenis_transaksi
                            ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
                         ) AS saldo_qty,
                       COALESCE(sa.nilai_awal, 0)
                       + SUM(p.nilai_perubahan) OVER (
                            PARTITION BY p.inv_barang_id
                            ORDER BY p.tanggal, p.waktu_urut,
                                     p.nomor_transaksi, p.jenis_transaksi
                            ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
                         ) AS saldo_nilai
                FROM periode p
                LEFT JOIN saldo_awal sa
                  ON sa.inv_barang_id = p.inv_barang_id
            )
            SELECT
                s.tanggal,
                s.waktu_urut,
                s.nomor_transaksi,
                s.jenis_transaksi,
                s.inv_barang_id,
                s.kode_barang,
                s.nama_barang,
                s.nomor_batch,
                s.ruangan_id,
                s.qty_masuk,
                s.qty_keluar,
                s.qty_perubahan,
                s.saldo_qty,
                s.nilai_masuk,
                s.nilai_keluar,
                s.nilai_perubahan,
                s.saldo_nilai,
                s.keterangan
            FROM saldo_berjalan s
            ORDER BY s.nama_barang, s.tanggal, s.waktu_urut,
                     s.nomor_transaksi, s.jenis_transaksi
        """, tuple(params))

        rows = cur.fetchall()
        data = _rows_to_dict(cur, rows)

        # Saldo awal per barang untuk ditampilkan terpisah oleh frontend.
        cur.execute(f"""
            WITH mutasi AS (
                SELECT d.inv_barang_id, p.tanggal_masuk::date AS tanggal,
                       SUM(bs.qty_masuk)::numeric AS qty_masuk,
                       0::numeric AS qty_keluar,
                       SUM(bs.qty_masuk * bs.harga_perolehan)::numeric AS nilai_masuk,
                       0::numeric AS nilai_keluar
                FROM inv_penerimaan_barang_trx p
                JOIN inv_penerimaan_barang_detail d ON d.inv_penerimaan_barang_id = p.inv_penerimaan_barang_id
                JOIN inv_barang_batch_stok bs ON bs.inv_penerimaan_barang_detail_id = d.inv_penerimaan_barang_detail_id
                                             AND bs.ruangan_id = p.ruangan_id
                WHERE p.ruangan_id = %s
                GROUP BY d.inv_barang_id, p.tanggal_masuk
                UNION ALL
                SELECT d.inv_barang_id, h.tanggal_pemakaian::date,
                       0::numeric, SUM(bp.qty_pemakaian)::numeric,
                       0::numeric, SUM(bp.qty_pemakaian * bp.harga_perolehan)::numeric
                FROM inv_pemakaian_ruangan_trx h
                JOIN inv_pemakaian_ruangan_detail d ON d.inv_pemakaian_ruangan_id = h.inv_pemakaian_ruangan_id
                JOIN inv_barang_batch_pemakaian_ruangan bp ON bp.inv_pemakaian_ruangan_detail_id = d.inv_pemakaian_ruangan_detail_id
                WHERE h.ruangan_id = %s
                GROUP BY d.inv_barang_id, h.tanggal_pemakaian
                UNION ALL
                SELECT bm.inv_barang_id, h.tanggal_mutasi::date,
                       SUM(bm.qty_mutasi), 0::numeric,
                       SUM(bm.qty_mutasi * bm.harga_perolehan), 0::numeric
                FROM inv_mutasi_barang_trx h
                JOIN inv_mutasi_barang_detail d ON d.inv_mutasi_barang_id = h.inv_mutasi_barang_id
                JOIN inv_barang_batch_mutasi bm ON bm.inv_mutasi_detail_id = d.inv_mutasi_detail_id
                WHERE bm.ruangan_tujuan_id = %s
                GROUP BY bm.inv_barang_id, h.tanggal_mutasi
                UNION ALL
                SELECT bm.inv_barang_id, h.tanggal_mutasi::date,
                       0::numeric, SUM(bm.qty_mutasi),
                       0::numeric, SUM(bm.qty_mutasi * bm.harga_perolehan)
                FROM inv_mutasi_barang_trx h
                JOIN inv_mutasi_barang_detail d ON d.inv_mutasi_barang_id = h.inv_mutasi_barang_id
                JOIN inv_barang_batch_mutasi bm ON bm.inv_mutasi_detail_id = d.inv_mutasi_detail_id
                WHERE bm.ruangan_asal_id = %s
                GROUP BY bm.inv_barang_id, h.tanggal_mutasi
            )
            SELECT m.inv_barang_id, b.kode_barang, b.nama_barang,
                   COALESCE(SUM(m.qty_masuk - m.qty_keluar), 0) AS saldo_awal,
                   COALESCE(SUM(m.nilai_masuk - m.nilai_keluar), 0) AS nilai_saldo_awal
            FROM mutasi m
            JOIN inv_barang_mst b ON b.inv_barang_id = m.inv_barang_id
            WHERE m.tanggal < %s::date
              AND (%s IS NULL OR m.inv_barang_id = %s)
            GROUP BY m.inv_barang_id, b.kode_barang, b.nama_barang
            ORDER BY b.nama_barang
        """, (ruangan_id, ruangan_id, ruangan_id, ruangan_id,
              tanggal_awal, inv_barang_id, inv_barang_id))
        saldo_awal = _rows_to_dict(cur, cur.fetchall())

        return jsonify({
            "status": "success",
            "filter": {
                "ruangan_id": ruangan_id,
                "tanggal_awal": tanggal_awal,
                "tanggal_akhir": tanggal_akhir,
                "inv_barang_id": inv_barang_id
            },
            "saldo_awal": saldo_awal,
            "total": len(data),
            "data": data
        }), 200

    except Exception as e:
        print("ERROR LAPORAN KARTU STOK:", e)
        if conn:
            conn.rollback()
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()
