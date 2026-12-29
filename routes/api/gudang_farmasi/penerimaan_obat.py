from flask import Blueprint, jsonify, request, session
from extensions.db import get_db
from datetime import datetime

penerimaan_obat_api = Blueprint(
    "penerimaan_obat_api",
    __name__,
    url_prefix="/api/gudang_farmasi/penerimaan_obat"
)

from routes.api.akuntansi.jurnal_persediaan import (
    create_jurnal_persediaan_internal
)
# ==============================
# SEARCH SUPPLIER
# ==============================
@penerimaan_obat_api.route("/supplier/search")
def search_supplier():
    keyword = request.args.get("q", "")
    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT supplier_id, supplier_nama
        FROM supplier_mst
        WHERE status = TRUE
        AND supplier_nama ILIKE %s
        ORDER BY supplier_nama
        LIMIT 30
    """, (f"%{keyword}%",))

    rows = cur.fetchall()
    cur.close()
    conn.close()

    return jsonify([{"id": r[0], "text": r[1]} for r in rows])


# ==============================
# SEARCH OBAT
# ==============================
@penerimaan_obat_api.route("/obat/search")
def search_obat():
    keyword = request.args.get("q", "")
    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT 
            o.obat_id,
            o.kode_obat,
            o.nama_obat,
            o.konversi_satuan,
            sb.nama_satuan AS satuan_besar,
            sk.nama_satuan AS satuan_kecil
        FROM obat_mst o
        LEFT JOIN obat_satuan_mst sb ON o.satuan_besar_id = sb.obat_satuan_id
        LEFT JOIN obat_satuan_mst sk ON o.satuan_kecil_id = sk.obat_satuan_id
        WHERE o.status = TRUE
        AND (o.kode_obat ILIKE %s OR o.nama_obat ILIKE %s)
        ORDER BY o.nama_obat
        LIMIT 30
    """, (f"%{keyword}%", f"%{keyword}%"))

    rows = cur.fetchall()
    cur.close()
    conn.close()

    return jsonify([
        {
            "id": r[0],
            "kode": r[1],
            "nama": r[2],
            "isi_kemasan": r[3] or 1,
            "satuan_besar_nama": r[4] or "",
            "satuan_kecil_nama": r[5] or ""
        }
        for r in rows
    ])


# ==============================
# SAVE PENERIMAAN
# ==============================
@penerimaan_obat_api.route("/save", methods=["POST"])
def save_penerimaan():
    conn = get_db()
    cur = conn.cursor()

    try:
        data = request.json
        user_id = session.get("users_id")
        ruangan_id = 5  # Gudang Farmasi

        tanggal_masuk = datetime.strptime(
            data["tanggal_masuk"],
            "%Y-%m-%dT%H:%M"
        )

        date_key = tanggal_masuk.strftime("%Y%m%d")

        # ==== Generate No Penerimaan berdasarkan tanggal input user ====
        cur.execute("""
            SELECT nomor_penerimaan
            FROM penerimaan_obat_trx
            WHERE to_char(tanggal_masuk,'YYYYMMDD') = %s
            ORDER BY nomor_penerimaan DESC
            LIMIT 1
        """, (date_key,))

        row = cur.fetchone()
        urut = int(row[0].split("-")[-1]) + 1 if row else 1

        nomor_penerimaan = f"GF-{date_key}-{urut:04d}"

        # === Insert Header ===
        cur.execute("""
            INSERT INTO penerimaan_obat_trx
            (
                nomor_penerimaan,
                supplier_id,
                nomor_faktur,
                keterangan,
                tanggal_masuk,
                ruangan_id,
                users_id
            )
            VALUES (%s,%s,%s,%s,%s,%s,%s)
            RETURNING penerimaan_id
        """, (
            nomor_penerimaan,
            data["supplier_id"],
            data.get("nomor_faktur"),
            data.get("keterangan"),
            tanggal_masuk,
            ruangan_id,
            user_id
        ))

        penerimaan_id = cur.fetchone()[0]

        # ==========================================
        # INSERT DETAIL + FIFO + JURNAL PER DETAIL
        # ==========================================
        for d in data["detail"]:

            exp_date = datetime.strptime(
                d["exp_date"],
                "%Y-%m-%d"
            ).date()

            qty = d["qty"]
            harga = d["harga"]
            subtotal = d["subtotal"]

            if qty <= 0:
                continue

            hpp_unit = subtotal / qty
            ppn_unit = float(d["ppn_rp"] or 0) / qty
            hpp_netto = hpp_unit - ppn_unit

            # ==========================================
            # INSERT DETAIL
            # ==========================================
            cur.execute("""
                INSERT INTO penerimaan_obat_detail
                (
                    penerimaan_id,
                    obat_id,
                    nomor_batch,
                    exp_date,
                    qty_masuk,
                    harga_beli,
                    harga_satuan,
                    diskon_rp,
                    ppn_rp,
                    pph_rp,
                    hpp,
                    sub_total
                )
                VALUES (
                    %s,%s,%s,%s,%s,
                    %s,%s,%s,%s,%s,
                    %s,%s
                )
                RETURNING penerimaan_detail_id
            """, (
                penerimaan_id,
                d["obat_id"],
                d["batch_no"],
                exp_date,
                qty,
                harga,
                harga,
                d["diskon_rp"],
                d["ppn_rp"],
                d["pph_rp"],
                hpp_unit,
                subtotal
            ))

            penerimaan_detail_id = cur.fetchone()[0]

            # ==========================================
            # FIFO BATCH STOK
            # ==========================================
            cur.execute("""
                INSERT INTO obat_batch_stok
            (
                obat_id,
                nomor_batch,
                harga_beli,
                harga_beli_netto,
                ppn_rp,
                qty_masuk,
                qty_sisa,
                tanggal_masuk,
                exp_date,
                ruangan_id,
                users_id,
                status
            )
                VALUES
                (
                    %s,%s,%s,%s,%s,
                    %s,%s,%s,%s,%s,%s,TRUE
                )
            """, (
                d["obat_id"],
                d["batch_no"],
                hpp_unit,        # harga bruto
                hpp_netto,       # harga netto
                ppn_unit,        # ppn per unit
                qty,
                qty,
                tanggal_masuk,
                exp_date,
                ruangan_id,
                user_id
            ))

            # ==========================================
            # WAJIB BUAT JURNAL PERSEDIAAN
            # ==========================================
            create_jurnal_persediaan_internal(
                source_table="penerimaan_obat_detail",
                source_id=penerimaan_detail_id,
                created_by=str(user_id),
                conn=conn,
                cur=cur
            )

        conn.commit()

        return jsonify({
            "status": "success",
            "message": "Data penerimaan tersimpan",
            "nomor_penerimaan": nomor_penerimaan
        })

    except Exception as e:
        conn.rollback()

        print("❌ ERROR Save:", e)

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()


# ==============================
# LIST PENERIMAAN OBAT (WITH FILTER)
# ==============================

@penerimaan_obat_api.route("", methods=["GET"])
def list_penerimaan_obat():
    conn = get_db()
    cur = conn.cursor()

    try:
        # === AMBIL QUERY PARAM ===
        start = request.args.get("start")
        end   = request.args.get("end")
        q     = request.args.get("q")

        where = []
        params = []

        # === FILTER TANGGAL ===
        if start and end:
            where.append("DATE(p.tanggal_masuk) BETWEEN %s AND %s")
            params.extend([start, end])

        # === SEARCH ===
        if q:
            where.append("""
                (
                    p.nomor_penerimaan ILIKE %s OR
                    s.supplier_nama ILIKE %s OR
                    p.nomor_faktur ILIKE %s
                )
            """)
            params.extend([f"%{q}%", f"%{q}%", f"%{q}%"])

        where_sql = ""
        if where:
            where_sql = "WHERE " + " AND ".join(where)

        # =================================================
        # QUERY UTAMA + AGREGAT PEMBAYARAN SUPPLIER
        # =================================================

        sql = f"""
            SELECT
                p.penerimaan_id,
                p.nomor_penerimaan,
                p.tanggal_masuk,
                s.supplier_nama,
                p.nomor_faktur,

                COALESCE(SUM(d.harga_beli * d.qty_masuk), 0) AS total_harga,
                COALESCE(SUM(d.diskon_rp), 0)               AS total_diskon,
                COALESCE(SUM(d.ppn_rp), 0)                  AS total_ppn,
                COALESCE(SUM(d.pph_rp), 0)                  AS total_pph,
                COALESCE(SUM(d.hpp * d.qty_masuk), 0)       AS total_hpp,
                COALESCE(SUM(d.sub_total), 0)               AS total_nilai,

                u.username,

                COALESCE(pb.total_dibayarkan, 0) AS total_dibayarkan,

                GREATEST(
                    COALESCE(SUM(d.sub_total), 0)
                    - COALESCE(pb.total_dibayarkan, 0),
                    0
                ) AS sisa_tagihan,

                CASE
                    WHEN COALESCE(pb.total_dibayarkan, 0) <= 0
                        THEN 'Belum Dibayar'

                    WHEN COALESCE(pb.total_dibayarkan, 0)
                         < COALESCE(SUM(d.sub_total), 0)
                        THEN 'Belum Lunas'

                    ELSE 'Lunas'
                END AS status_pembayaran

            FROM penerimaan_obat_trx p

            JOIN supplier_mst s
                ON s.supplier_id = p.supplier_id

            JOIN users_mst u
                ON u.users_id = p.users_id

            LEFT JOIN penerimaan_obat_detail d
                ON d.penerimaan_id = p.penerimaan_id

            LEFT JOIN (
                SELECT
                    penerimaan_id,
                    SUM(total_dibayarkan) AS total_dibayarkan
                FROM keuangan_pembayaran_supplier_trx
                WHERE unit_penerimaan = 'FARMASI'
                GROUP BY penerimaan_id
            ) pb
                ON pb.penerimaan_id = p.penerimaan_id

            {where_sql}

            GROUP BY
                p.penerimaan_id,
                p.nomor_penerimaan,
                p.tanggal_masuk,
                s.supplier_nama,
                p.nomor_faktur,
                u.username,
                pb.total_dibayarkan

            ORDER BY p.tanggal_masuk DESC
        """

        cur.execute(sql, params)
        rows = cur.fetchall()

        data = []

        for r in rows:
            data.append({
                "penerimaan_id": r[0],
                "nomor_penerimaan": r[1],
                "tanggal_terima": r[2].strftime("%d-%m-%Y %H:%M"),
                "supplier": r[3],
                "nomor_faktur": r[4] or "",

                "total_harga": float(r[5]),
                "total_diskon": float(r[6]),
                "total_ppn": float(r[7]),
                "total_pph": float(r[8]),
                "total_hpp": float(r[9]),
                "total_nilai": float(r[10]),

                "user": r[11],

                "total_dibayarkan": float(r[12]),
                "sisa_tagihan": float(r[13]),
                "status_pembayaran": r[14]
            })

        return jsonify({
            "status": "success",
            "data": data
        })

    except Exception as e:
        print("❌ ERROR List:", e)
        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()



# =========================================================
# API VERIFIKASI STOK SEBELUM HAPUS PENERIMAAN
# =========================================================

@penerimaan_obat_api.route(
    "/<int:penerimaan_id>/verifikasi-hapus",
    methods=["GET"]
)
def verifikasi_hapus_penerimaan(penerimaan_id):

    from decimal import Decimal

    conn = get_db()
    cur = conn.cursor()

    try:

        # =================================================
        # 1. AMBIL HEADER PENERIMAAN
        # =================================================

        cur.execute("""
            SELECT
                p.penerimaan_id,
                p.nomor_penerimaan,
                p.tanggal_masuk,
                p.ruangan_id,
                p.users_id,
                s.supplier_nama,
                r.ruangan_nama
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
                "message": "Data penerimaan tidak ditemukan"
            }), 404

        (
            penerimaan_id,
            nomor_penerimaan,
            tanggal_masuk,
            ruangan_id,
            users_id,
            supplier,
            ruangan_nama
        ) = header

        # =================================================
        # 2. AMBIL DETAIL DAN CEK STOK AKTUAL
        #
        # Pencocokan batch:
        # - obat_id
        # - nomor_batch
        # - exp_date
        # - ruangan_id
        #
        # Tidak menggunakan:
        # - penerimaan_detail_id
        # - tanggal_masuk
        # - users_id
        # - harga_beli
        # =================================================

        cur.execute("""
            SELECT
                d.penerimaan_detail_id,
                d.obat_id,
                o.kode_obat,
                o.nama_obat,
                d.nomor_batch,
                d.exp_date,
                d.qty_masuk AS qty_penerimaan,

                COALESCE(b.qty_masuk, 0) AS qty_masuk,
                COALESCE(b.qty_sisa, 0) AS qty_sisa,
                COALESCE(b.jumlah_record, 0) AS jumlah_record

            FROM penerimaan_obat_detail d

            JOIN penerimaan_obat_trx p
                ON p.penerimaan_id = d.penerimaan_id

            JOIN obat_mst o
                ON o.obat_id = d.obat_id

            LEFT JOIN LATERAL (
                SELECT
                    SUM(bs.qty_masuk) AS qty_masuk,
                    SUM(bs.qty_sisa) AS qty_sisa,
                    COUNT(*) AS jumlah_record

                FROM obat_batch_stok bs

                WHERE bs.obat_id = d.obat_id
                  AND bs.nomor_batch = d.nomor_batch
                  AND bs.exp_date IS NOT DISTINCT FROM d.exp_date
                  AND bs.ruangan_id = p.ruangan_id

            ) b ON TRUE

            WHERE d.penerimaan_id = %s

            ORDER BY d.penerimaan_detail_id
        """, (penerimaan_id,))

        rows = cur.fetchall()

        if not rows:
            return jsonify({
                "status": "error",
                "message": "Detail penerimaan tidak ditemukan"
            }), 404

        # =================================================
        # 3. VERIFIKASI QTY MASUK VS QTY SISA
        # =================================================

        detail = []
        semua_sesuai = True

        for row in rows:

            (
                detail_id,
                obat_id,
                kode_obat,
                nama_obat,
                nomor_batch,
                exp_date,
                qty_penerimaan,
                qty_masuk_db,
                qty_sisa_db,
                jumlah_record
            ) = row

            # Gunakan Decimal agar perbandingan numeric akurat
            qty_penerimaan_dec = Decimal(
                str(qty_penerimaan or 0)
            )

            qty_masuk_dec = Decimal(
                str(qty_masuk_db or 0)
            )

            qty_sisa_dec = Decimal(
                str(qty_sisa_db or 0)
            )

            # Stok harus ditemukan dan qty masuk harus
            # sama dengan qty sisa.
            sesuai = (
                jumlah_record > 0
                and qty_masuk_dec == qty_sisa_dec
            )

            if not sesuai:
                semua_sesuai = False

            detail.append({
                "penerimaan_detail_id": detail_id,
                "obat_id": obat_id,
                "kode_obat": kode_obat,
                "nama_obat": nama_obat,
                "nomor_batch": nomor_batch,

                "exp_date": (
                    exp_date.strftime("%Y-%m-%d")
                    if exp_date else None
                ),

                "ruangan_id": ruangan_id,
                "ruangan_nama": ruangan_nama or str(ruangan_id),

                "qty_penerimaan": float(qty_penerimaan_dec),
                "qty_masuk": float(qty_masuk_dec),
                "qty_sisa": float(qty_sisa_dec),

                "jumlah_record": jumlah_record,
                "sesuai": sesuai
            })

        # =================================================
        # 4. RESPONSE
        # =================================================

        total_sesuai = sum(
            1 for item in detail if item["sesuai"]
        )

        total_tidak_sesuai = sum(
            1 for item in detail if not item["sesuai"]
        )

        return jsonify({
            "status": "success",

            "penerimaan_id": penerimaan_id,
            "nomor_penerimaan": nomor_penerimaan,

            "tanggal_masuk": (
                tanggal_masuk.strftime("%d-%m-%Y %H:%M")
                if tanggal_masuk else None
            ),

            "supplier": supplier,
            "ruangan_id": ruangan_id,
            "ruangan_nama": ruangan_nama,

            "semua_sesuai": semua_sesuai,
            "boleh_hapus": semua_sesuai,

            "total_detail": len(detail),
            "total_sesuai": total_sesuai,
            "total_tidak_sesuai": total_tidak_sesuai,

            "detail": detail
        })

    except Exception as e:

        conn.rollback()

        print(
            "ERROR VERIFIKASI HAPUS PENERIMAAN:",
            e
        )

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()


# =========================================================
# API DELETE PENERIMAAN OBAT
# =========================================================
@penerimaan_obat_api.route(
    "/<int:penerimaan_id>/hapus",
    methods=["DELETE"]
)
def hapus_penerimaan_obat(penerimaan_id):

    conn = get_db()
    cur = conn.cursor()

    try:
        # =================================================
        # 1. LOCK HEADER
        # =================================================
        cur.execute("""
            SELECT
                penerimaan_id,
                nomor_penerimaan,
                tanggal_masuk,
                ruangan_id,
                users_id
            FROM penerimaan_obat_trx
            WHERE penerimaan_id = %s
            FOR UPDATE
        """, (penerimaan_id,))

        header = cur.fetchone()

        if not header:
            conn.rollback()
            return jsonify({
                "status": "error",
                "message": "Data penerimaan tidak ditemukan"
            }), 404

        (
            penerimaan_id,
            nomor_penerimaan,
            tanggal_masuk,
            ruangan_id,
            users_id
        ) = header

        # =================================================
        # 2. LOCK DETAIL
        # =================================================
        cur.execute("""
            SELECT
                penerimaan_detail_id,
                obat_id,
                nomor_batch,
                exp_date,
                qty_masuk
            FROM penerimaan_obat_detail
            WHERE penerimaan_id = %s
            FOR UPDATE
        """, (penerimaan_id,))

        details = cur.fetchall()

        if not details:
            conn.rollback()
            return jsonify({
                "status": "error",
                "message": "Detail penerimaan tidak ditemukan"
            }), 400

        # =================================================
        # 3. VALIDASI STOK BERDASARKAN NOMOR BATCH
        # =================================================
        for d in details:

            detail_id = d[0]
            obat_id = d[1]
            nomor_batch = d[2]
            exp_date = d[3]
            qty_penerimaan = d[4]

            # ---------------------------------------------
            # LOCK RECORD STOK BATCH
            # ---------------------------------------------
            cur.execute("""
                SELECT obat_batch_id
                FROM obat_batch_stok
                WHERE obat_id = %s
                  AND nomor_batch = %s
                  AND exp_date IS NOT DISTINCT FROM %s
                  AND tanggal_masuk = %s
                  AND ruangan_id = %s
                  AND users_id = %s
                FOR UPDATE
            """, (
                obat_id,
                nomor_batch,
                exp_date,
                tanggal_masuk,
                ruangan_id,
                users_id
            ))

            stok_ids = cur.fetchall()
            jumlah_record = len(stok_ids)

            # ---------------------------------------------
            # HITUNG TOTAL STOK
            # ---------------------------------------------
            cur.execute("""
                SELECT
                    COALESCE(SUM(qty_masuk), 0),
                    COALESCE(SUM(qty_sisa), 0)
                FROM obat_batch_stok
                WHERE obat_id = %s
                  AND nomor_batch = %s
                  AND exp_date IS NOT DISTINCT FROM %s
                  AND tanggal_masuk = %s
                  AND ruangan_id = %s
                  AND users_id = %s
            """, (
                obat_id,
                nomor_batch,
                exp_date,
                tanggal_masuk,
                ruangan_id,
                users_id
            ))

            stok = cur.fetchone()

            qty_masuk = stok[0]
            qty_sisa = stok[1]

            # ---------------------------------------------
            # VALIDASI RECORD STOK
            # ---------------------------------------------
            if jumlah_record == 0:
                conn.rollback()
                return jsonify({
                    "status": "error",
                    "message": (
                        f"Stok batch {nomor_batch} tidak ditemukan."
                    )
                }), 400

            # ---------------------------------------------
            # VALIDASI QTY
            # ---------------------------------------------
            if (
                qty_penerimaan != qty_masuk
                or qty_masuk != qty_sisa
            ):
                conn.rollback()
                return jsonify({
                    "status": "error",
                    "message": (
                        f"Stok batch {nomor_batch} sudah digunakan "
                        "atau mengalami perubahan. "
                        "Penerimaan tidak dapat dihapus."
                    ),
                    "detail": {
                        "penerimaan_detail_id": detail_id,
                        "nomor_batch": nomor_batch,
                        "qty_penerimaan": float(qty_penerimaan),
                        "qty_masuk": float(qty_masuk),
                        "qty_sisa": float(qty_sisa)
                    }
                }), 400

        # =================================================
        # 4. HAPUS STOK BATCH
        # =================================================
        cur.execute("""
            DELETE FROM obat_batch_stok bs
            USING penerimaan_obat_detail d
            WHERE d.penerimaan_id = %s
              AND bs.obat_id = d.obat_id
              AND bs.nomor_batch = d.nomor_batch
              AND bs.exp_date IS NOT DISTINCT FROM d.exp_date
              AND bs.tanggal_masuk = %s
              AND bs.ruangan_id = %s
              AND bs.users_id = %s
        """, (
            penerimaan_id,
            tanggal_masuk,
            ruangan_id,
            users_id
        ))

        jumlah_stok_dihapus = cur.rowcount

        # =================================================
        # 5. HAPUS DETAIL PENERIMAAN
        # =================================================
        cur.execute("""
            DELETE FROM penerimaan_obat_detail
            WHERE penerimaan_id = %s
        """, (penerimaan_id,))

        jumlah_detail_dihapus = cur.rowcount

        # =================================================
        # 6. HAPUS HEADER PENERIMAAN
        # =================================================
        cur.execute("""
            DELETE FROM penerimaan_obat_trx
            WHERE penerimaan_id = %s
        """, (penerimaan_id,))

        if cur.rowcount != 1:
            raise Exception("Gagal menghapus header penerimaan")

        # =================================================
        # 7. COMMIT
        # =================================================
        conn.commit()

        return jsonify({
            "status": "success",
            "message": "Penerimaan obat berhasil dihapus",
            "nomor_penerimaan": nomor_penerimaan,
            "jumlah_stok_dihapus": jumlah_stok_dihapus,
            "jumlah_detail_dihapus": jumlah_detail_dihapus
        })

    except Exception as e:

        conn.rollback()

        print("ERROR HAPUS PENERIMAAN:", e)

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()
