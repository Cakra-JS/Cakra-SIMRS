from flask import Blueprint, jsonify, request, session
from extensions.db import get_db
from decimal import Decimal, InvalidOperation
from datetime import datetime, date


inv_pemakaian_barang_api = Blueprint(
    "inv_pemakaian_barang_api",
    __name__,
    url_prefix="/api/inventaris/pemakaian_barang"
)


def _json_value(value):
    """Konversi tipe PostgreSQL agar aman dikirim melalui jsonify."""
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
# SEARCH BARANG + STOK RUANGAN
# =====================================================
@inv_pemakaian_barang_api.route("/barang/search", methods=["GET"])
def search_barang_pemakaian():

    conn = cur = None

    try:
        keyword = request.args.get("q", "").strip()
        ruangan_id = request.args.get("ruangan_id", "").strip()

        if not ruangan_id:
            return jsonify({
                "status": "error",
                "message": "Ruangan wajib dipilih."
            }), 400

        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                b.inv_barang_id,
                b.kode_barang,
                b.nama_barang,
                b.inv_barang_jenis_id,
                j.nama_jenis,
                b.inv_barang_kategori_id,
                k.nama_kategori,
                b.inv_barang_tipe_id,
                t.nama_tipe,
                b.satuan_besar_id,
                sb.nama_satuan AS satuan_besar,
                b.satuan_kecil_id,
                sk.nama_satuan AS satuan_kecil,
                b.konversi_satuan,
                COALESCE(SUM(bs.qty_sisa), 0) AS stok_kecil,
                CASE
                    WHEN COALESCE(b.konversi_satuan, 0) > 0
                    THEN COALESCE(SUM(bs.qty_sisa), 0) / b.konversi_satuan
                    ELSE 0
                END AS stok_besar
            FROM inv_barang_mst b
            JOIN inv_barang_jenis_mst j
                ON j.inv_barang_jenis_id = b.inv_barang_jenis_id
            JOIN inv_barang_kategori_mst k
                ON k.inv_barang_kategori_id = b.inv_barang_kategori_id
            JOIN inv_barang_tipe_mst t
                ON t.inv_barang_tipe_id = b.inv_barang_tipe_id
            LEFT JOIN inv_barang_satuan_mst sb
                ON sb.inv_barang_satuan_id = b.satuan_besar_id
            LEFT JOIN inv_barang_satuan_mst sk
                ON sk.inv_barang_satuan_id = b.satuan_kecil_id
            LEFT JOIN inv_barang_batch_stok bs
                ON bs.inv_barang_id = b.inv_barang_id
               AND bs.ruangan_id = %s
            WHERE b.status = TRUE
              AND b.inv_barang_tipe_id <> 1
              AND (
                    b.kode_barang ILIKE %s
                    OR b.nama_barang ILIKE %s
                    OR k.nama_kategori ILIKE %s
              )
            GROUP BY
                b.inv_barang_id, b.kode_barang, b.nama_barang,
                b.inv_barang_jenis_id, j.nama_jenis,
                b.inv_barang_kategori_id, k.nama_kategori,
                b.inv_barang_tipe_id, t.nama_tipe,
                b.satuan_besar_id, sb.nama_satuan,
                b.satuan_kecil_id, sk.nama_satuan,
                b.konversi_satuan
            ORDER BY b.nama_barang ASC
            LIMIT 30
        """, (
            ruangan_id,
            f"%{keyword}%",
            f"%{keyword}%",
            f"%{keyword}%"
        ))

        rows = cur.fetchall()
        data = _rows_to_dict(cur, rows)

        return jsonify({
            "status": "success",
            "total": len(data),
            "data": data
        }), 200

    except Exception as e:
        print("ERROR SEARCH BARANG PEMAKAIAN RUANGAN:", e)
        return jsonify({"status": "error", "message": str(e)}), 500

    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()


# =====================================================
# GET LIST RUANGAN
# =====================================================
@inv_pemakaian_barang_api.route("/ruangan/list", methods=["GET"])
def list_ruangan_pemakaian():

    conn = cur = None

    try:
        role_id = session.get("role_id")

        if not role_id:
            return jsonify({
                "status": "error",
                "message": "Session role tidak ditemukan. Silakan login kembali."
            }), 401

        conn = get_db()
        cur = conn.cursor()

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

        data = _rows_to_dict(cur, cur.fetchall())

        return jsonify({
            "status": "success",
            "total": len(data),
            "data": data
        }), 200

    except Exception as e:
        print("ERROR LIST RUANGAN PEMAKAIAN:", e)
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
# SIMPAN PEMAKAIAN BARANG RUANGAN
# FIFO: KURANGI BATCH ASAL DAN SIMPAN HISTORI PEMAKAIAN
# =====================================================
@inv_pemakaian_barang_api.route("/save", methods=["POST"])
def save_pemakaian_barang():

    conn = cur = None

    try:
        data = request.get_json(silent=True) or {}
        user_id = session.get("users_id")
        

        if not user_id:
            return jsonify({
                "status": "error",
                "message": "Session user tidak ditemukan. Silakan login kembali."
            }), 401

        tanggal_pemakaian = data.get("tanggal_pemakaian")
        ruangan_id = data.get("ruangan_id")
        keterangan = data.get("keterangan")
        detail = data.get("detail") or []

        if not tanggal_pemakaian:
            raise ValueError("Tanggal pemakaian wajib diisi.")

        if not ruangan_id:
            raise ValueError("Ruangan wajib dipilih.")

        if not detail:
            raise ValueError("Detail barang pemakaian masih kosong.")

        ruangan_id = int(ruangan_id)
        tanggal_pemakaian = datetime.fromisoformat(
            str(tanggal_pemakaian).replace("Z", "")
        )

        conn = get_db()
        cur = conn.cursor()

        # Validasi ruangan aktif dan kunci referensinya.
        cur.execute("""
            SELECT ruangan_id
            FROM ruangan_mst
            WHERE ruangan_id = %s
              AND status = TRUE
            FOR SHARE
        """, (ruangan_id,))

        if not cur.fetchone():
            raise ValueError("Ruangan tidak ditemukan atau tidak aktif.")

        # Nomor pemakaian dibuat otomatis oleh trigger PostgreSQL.
        cur.execute("""
            INSERT INTO inv_pemakaian_ruangan_trx (
                tanggal_pemakaian,
                ruangan_id,
                users_id,
                keterangan
            )
            VALUES (%s, %s, %s, %s)
            RETURNING
                inv_pemakaian_ruangan_id,
                nomor_pemakaian
        """, (
            tanggal_pemakaian,
            ruangan_id,
            user_id,
            keterangan
        ))

        header = cur.fetchone()
        pemakaian_id = header[0]
        nomor_pemakaian = header[1]

        barang_sudah_diproses = set()

        for index, item in enumerate(detail, start=1):

            barang_id = item.get("inv_barang_id")
            satuan_pemakaian_id = item.get(
                "satuan_pemakaian_id",
                item.get("satuan_id")
            )

            try:
                barang_id = int(barang_id)
                satuan_pemakaian_id = int(satuan_pemakaian_id)
                qty_pemakaian = Decimal(
                    str(item.get("qty_pemakaian") or 0)
                )
            except (ValueError, TypeError, InvalidOperation):
                raise ValueError(
                    f"Data barang, satuan, atau qty detail ke-{index} tidak valid."
                )

            if qty_pemakaian <= 0:
                raise ValueError(
                    f"Qty pemakaian detail ke-{index} harus lebih dari 0."
                )

            if barang_id in barang_sudah_diproses:
                raise ValueError(
                    f"Barang detail ke-{index} tercatat lebih dari satu kali."
                )

            barang_sudah_diproses.add(barang_id)

            # Ambil master barang dan konversi satuan.
            cur.execute("""
                SELECT
                    inv_barang_id,
                    satuan_besar_id,
                    satuan_kecil_id,
                    konversi_satuan
                FROM inv_barang_mst
                WHERE inv_barang_id = %s
                  AND status = TRUE
                FOR SHARE
            """, (barang_id,))

            barang = cur.fetchone()

            if not barang:
                raise ValueError(
                    f"Barang detail ke-{index} tidak ditemukan atau tidak aktif."
                )

            satuan_besar_id = barang[1]
            satuan_kecil_id = barang[2]
            konversi_master = Decimal(str(barang[3] or 1))

            if konversi_master <= 0:
                raise ValueError(
                    f"Konversi master barang {barang_id} tidak valid."
                )

            # qty_sisa pada batch selalu menggunakan satuan kecil.
            if satuan_pemakaian_id == int(satuan_besar_id):
                qty_kecil_total = qty_pemakaian * konversi_master
            elif satuan_pemakaian_id == int(satuan_kecil_id):
                qty_kecil_total = qty_pemakaian
            else:
                raise ValueError(
                    f"Satuan pemakaian barang {barang_id} tidak sesuai master barang."
                )

            if qty_kecil_total <= 0:
                raise ValueError("Qty pemakaian tidak valid.")

            # Ambil batch FIFO dari ruangan yang dipilih.
            cur.execute("""
                SELECT
                    inv_barang_batch_id,
                    nomor_batch,
                    inv_penerimaan_barang_detail_id,
                    inv_barang_id,
                    qty_sisa,
                    satuan_id,
                    harga_perolehan,
                    tanggal_masuk,
                    qty_masuk_besar,
                    satuan_besar_id,
                    harga_besar,
                    qty_masuk_kecil,
                    satuan_kecil_id,
                    harga_kecil,
                    konversi_satuan
                FROM inv_barang_batch_stok
                WHERE inv_barang_id = %s
                  AND ruangan_id = %s
                  AND qty_sisa > 0
                ORDER BY
                    tanggal_masuk ASC,
                    create_time ASC,
                    inv_barang_batch_id ASC
                FOR UPDATE
            """, (barang_id, ruangan_id))

            batches = cur.fetchall()

            stok_tersedia = sum(
                (Decimal(str(batch[4])) for batch in batches),
                Decimal("0")
            )

            if stok_tersedia < qty_kecil_total:
                raise ValueError(
                    f"Stok barang {barang_id} tidak mencukupi. "
                    f"Stok tersedia: {stok_tersedia}, "
                    f"permintaan: {qty_kecil_total} satuan kecil."
                )

            # Insert detail pemakaian.
            cur.execute("""
                INSERT INTO inv_pemakaian_ruangan_detail (
                    inv_pemakaian_ruangan_id,
                    inv_barang_id,
                    qty_pemakaian,
                    satuan_id
                )
                VALUES (%s, %s, %s, %s)
                RETURNING inv_pemakaian_ruangan_detail_id
            """, (
                pemakaian_id,
                barang_id,
                qty_pemakaian,
                satuan_pemakaian_id
            ))

            pemakaian_detail_id = cur.fetchone()[0]

            # Distribusi FIFO ke batch; tidak membuat batch stok baru.
            sisa_pemakaian = qty_kecil_total

            for batch in batches:

                if sisa_pemakaian <= 0:
                    break

                batch_id = batch[0]
                nomor_batch = batch[1]
                qty_sisa_batch = Decimal(str(batch[4]))

                harga_perolehan = Decimal(str(batch[6] or 0))
                tanggal_masuk = batch[7]

                qty_masuk_besar = Decimal(str(batch[8] or 0))
                satuan_besar_batch = batch[9]
                harga_besar = Decimal(str(batch[10] or 0))

                satuan_kecil_batch = batch[12]
                harga_kecil = Decimal(str(batch[13] or 0))
                batch_konversi = Decimal(str(batch[14] or 1))

                if batch_konversi <= 0:
                    raise ValueError(
                        f"Konversi batch {nomor_batch} tidak valid."
                    )

                qty_ambil = min(qty_sisa_batch, sisa_pemakaian)
                qty_ambil_besar = qty_ambil / batch_konversi

                # Pertahankan perhitungan proporsi dari proses mutasi.
                qty_besar_asal = (
                    qty_masuk_besar * qty_ambil / qty_sisa_batch
                    if qty_sisa_batch > 0 else Decimal("0")
                )

                # Kurangi stok batch asal di ruangan yang sama.
                cur.execute("""
                    UPDATE inv_barang_batch_stok
                    SET qty_sisa = qty_sisa - %s
                    WHERE inv_barang_batch_id = %s
                      AND ruangan_id = %s
                      AND qty_sisa >= %s
                """, (
                    qty_ambil,
                    batch_id,
                    ruangan_id,
                    qty_ambil
                ))

                if cur.rowcount != 1:
                    raise ValueError(
                        f"Gagal mengurangi stok batch {nomor_batch}."
                    )

                # Catat histori batch pemakaian ruangan.
                cur.execute("""
                    INSERT INTO inv_barang_batch_pemakaian_ruangan (
                        inv_pemakaian_ruangan_detail_id,
                        inv_barang_batch_id,
                        nomor_batch,
                        inv_barang_id,
                        ruangan_id,
                        qty_pemakaian,
                        satuan_id,
                        harga_perolehan,
                        tanggal_masuk,
                        qty_pemakaian_besar,
                        satuan_besar_id,
                        harga_besar,
                        qty_pemakaian_kecil,
                        satuan_kecil_id,
                        harga_kecil,
                        konversi_satuan,
                        users_id
                    )
                    VALUES (
                        %s, %s, %s, %s, %s,
                        %s, %s, %s, %s, %s,
                        %s, %s, %s, %s, %s,
                        %s, %s
                    )
                    RETURNING
                        inv_barang_batch_pemakaian_ruangan_id,
                        nomor_batch,
                        konversi_satuan
                """, (
                    pemakaian_detail_id,
                    batch_id,
                    nomor_batch,
                    barang_id,
                    ruangan_id,
                    qty_ambil,
                    batch[5],
                    harga_perolehan,
                    tanggal_masuk,
                    qty_ambil_besar,
                    satuan_besar_batch,
                    harga_besar,
                    qty_ambil,
                    satuan_kecil_batch,
                    harga_kecil,
                    batch_konversi,
                    user_id
                ))

                histori = cur.fetchone()

                print("===== HASIL FIFO PEMAKAIAN RUANGAN =====")
                print("Barang ID       :", barang_id)
                print("Batch ID        :", batch_id)
                print("Nomor Batch     :", nomor_batch)
                print("Qty Diambil     :", qty_ambil)
                print("Qty Besar       :", qty_ambil_besar)
                print("Harga Perolehan :", harga_perolehan)
                print("Harga Besar     :", harga_besar)
                print("Harga Kecil     :", harga_kecil)
                print("Konversi Batch  :", batch_konversi)
                print("Histori         :", histori)
                print("========================================")

                sisa_pemakaian -= qty_ambil

            if sisa_pemakaian > 0:
                raise ValueError(
                    f"Stok barang {barang_id} tidak berhasil dipenuhi seluruhnya."
                )

        conn.commit()

        return jsonify({
            "status": "success",
            "message": "Pemakaian barang ruangan berhasil disimpan.",
            "data": {
                "inv_pemakaian_ruangan_id": pemakaian_id,
                "nomor_pemakaian": nomor_pemakaian
            }
        }), 200

    except ValueError as e:
        if conn:
            conn.rollback()
        return jsonify({"status": "error", "message": str(e)}), 400

    except Exception as e:
        if conn:
            conn.rollback()
        print("ERROR SAVE PEMAKAIAN BARANG RUANGAN:", e)
        return jsonify({
            "status": "error",
            "message": "Gagal menyimpan pemakaian barang: " + str(e)
        }), 500

    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()


# =====================================================
# GET DAFTAR PEMAKAIAN BARANG RUANGAN
# =====================================================
@inv_pemakaian_barang_api.route("/list", methods=["GET"])
def list_pemakaian_barang():

    conn = cur = None

    try:
        tanggal_mulai = request.args.get("start_date")
        tanggal_selesai = request.args.get("end_date")
        pencarian = request.args.get("q", "").strip()

        conn = get_db()
        cur = conn.cursor()

        keyword = f"%{pencarian}%"

        cur.execute("""
            SELECT
                p.inv_pemakaian_ruangan_id,
                p.nomor_pemakaian,
                p.tanggal_pemakaian,
                p.ruangan_id,
                r.ruangan_nama,
                p.users_id,
                COALESCE(pg.nama_lengkap, u.username) AS user_nama,
                COUNT(DISTINCT d.inv_pemakaian_ruangan_detail_id)
                    AS jumlah_jenis_barang,
                p.keterangan,
                p.create_time
            FROM inv_pemakaian_ruangan_trx p
            LEFT JOIN ruangan_mst r
                ON r.ruangan_id = p.ruangan_id
            LEFT JOIN users_mst u
                ON u.users_id = p.users_id
            LEFT JOIN pegawai_mst pg
                ON pg.pegawai_id = u.pegawai_id
            LEFT JOIN inv_pemakaian_ruangan_detail d
                ON d.inv_pemakaian_ruangan_id = p.inv_pemakaian_ruangan_id
            WHERE
                (%s IS NULL OR p.tanggal_pemakaian >= %s::DATE)
                AND
                (%s IS NULL OR p.tanggal_pemakaian < (%s::DATE + INTERVAL '1 day'))
                AND (
                    %s = ''
                    OR p.nomor_pemakaian ILIKE %s
                    OR COALESCE(r.ruangan_nama, '') ILIKE %s
                    OR p.users_id::TEXT ILIKE %s
                )
            GROUP BY
                p.inv_pemakaian_ruangan_id,
                p.nomor_pemakaian,
                p.tanggal_pemakaian,
                p.ruangan_id,
                r.ruangan_nama,
                p.users_id,
                pg.nama_lengkap,
                u.username,
                p.keterangan,
                p.create_time
            ORDER BY
                p.tanggal_pemakaian DESC,
                p.inv_pemakaian_ruangan_id DESC
        """, (
            tanggal_mulai, tanggal_mulai,
            tanggal_selesai, tanggal_selesai,
            pencarian, keyword, keyword, keyword
        ))

        data = _rows_to_dict(cur, cur.fetchall())

        return jsonify({
            "status": "success",
            "total": len(data),
            "data": data
        }), 200

    except Exception as e:
        print("ERROR LIST PEMAKAIAN BARANG:", e)
        return jsonify({"status": "error", "message": str(e)}), 500

    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()


# =====================================================
# DETAIL PEMAKAIAN BARANG RUANGAN + RIWAYAT FIFO
# =====================================================
@inv_pemakaian_barang_api.route(
    "/detail/<int:inv_pemakaian_ruangan_id>",
    methods=["GET"]
)
def detail_pemakaian_barang(inv_pemakaian_ruangan_id):

    conn = cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # 1. Header
        cur.execute("""
            SELECT
                p.inv_pemakaian_ruangan_id,
                p.nomor_pemakaian,
                p.tanggal_pemakaian,
                p.ruangan_id,
                r.ruangan_nama,
                p.users_id,
                COALESCE(pg.nama_lengkap, u.username) AS user_nama,
                p.keterangan,
                p.create_time
            FROM inv_pemakaian_ruangan_trx p
            LEFT JOIN ruangan_mst r
                ON r.ruangan_id = p.ruangan_id
            LEFT JOIN users_mst u
                ON u.users_id = p.users_id
            LEFT JOIN pegawai_mst pg
                ON pg.pegawai_id = u.pegawai_id
            WHERE p.inv_pemakaian_ruangan_id = %s
        """, (inv_pemakaian_ruangan_id,))

        row_header = cur.fetchone()

        if not row_header:
            return jsonify({
                "status": "error",
                "message": "Data pemakaian barang tidak ditemukan."
            }), 404

        header = _rows_to_dict(cur, [row_header])[0]

        # 2. Detail barang
        cur.execute("""
            SELECT
                d.inv_pemakaian_ruangan_detail_id,
                d.inv_pemakaian_ruangan_id,
                d.inv_barang_id,
                b.kode_barang,
                b.nama_barang,
                d.qty_pemakaian,
                d.satuan_id,
                s.nama_satuan
            FROM inv_pemakaian_ruangan_detail d
            LEFT JOIN inv_barang_mst b
                ON b.inv_barang_id = d.inv_barang_id
            LEFT JOIN inv_barang_satuan_mst s
                ON s.inv_barang_satuan_id = d.satuan_id
            WHERE d.inv_pemakaian_ruangan_id = %s
            ORDER BY d.inv_pemakaian_ruangan_detail_id ASC
        """, (inv_pemakaian_ruangan_id,))

        detail = _rows_to_dict(cur, cur.fetchall())

        # 3. Riwayat FIFO per detail
        for item in detail:
            cur.execute("""
                SELECT
                    bp.inv_barang_batch_pemakaian_ruangan_id,
                    bp.inv_barang_batch_id,
                    bp.nomor_batch,
                    bp.ruangan_id,
                    bp.qty_pemakaian,
                    bp.satuan_id,
                    bp.harga_perolehan,
                    bp.tanggal_masuk,
                    bp.qty_pemakaian_besar,
                    bp.satuan_besar_id,
                    bp.harga_besar,
                    bp.qty_pemakaian_kecil,
                    bp.satuan_kecil_id,
                    bp.harga_kecil,
                    bp.konversi_satuan
                FROM inv_barang_batch_pemakaian_ruangan bp
                WHERE bp.inv_pemakaian_ruangan_detail_id = %s
                ORDER BY bp.inv_barang_batch_pemakaian_ruangan_id ASC
            """, (item["inv_pemakaian_ruangan_detail_id"],))

            item["batch_fifo"] = _rows_to_dict(cur, cur.fetchall())

        return jsonify({
            "status": "success",
            "data": {
                "header": header,
                "detail": detail
            }
        }), 200

    except Exception as e:
        print("ERROR DETAIL PEMAKAIAN BARANG:", e)
        return jsonify({"status": "error", "message": str(e)}), 500

    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()



# =====================================================
# DELETE PEMAKAIAN BARANG RUANGAN
# KEMBALIKAN STOK BERDASARKAN RIWAYAT FIFO
# =====================================================
@inv_pemakaian_barang_api.route(
    "/<int:pemakaian_id>/hapus",
    methods=["DELETE"]
)
def hapus_pemakaian_barang(pemakaian_id):

    conn = cur = None

    try:
        if not session.get("users_id"):
            return jsonify({
                "status": "error",
                "message": "Session login tidak ditemukan."
            }), 401

        conn = get_db()
        cur = conn.cursor()

        # 1. LOCK HEADER
        cur.execute("""
            SELECT
                inv_pemakaian_ruangan_id,
                nomor_pemakaian,
                ruangan_id
            FROM inv_pemakaian_ruangan_trx
            WHERE inv_pemakaian_ruangan_id = %s
            FOR UPDATE
        """, (pemakaian_id,))

        header = cur.fetchone()

        if not header:
            raise ValueError("Data pemakaian barang tidak ditemukan.")

        pemakaian_id, nomor_pemakaian, ruangan_id = header

        # 2. LOCK DETAIL
        cur.execute("""
            SELECT inv_pemakaian_ruangan_detail_id
            FROM inv_pemakaian_ruangan_detail
            WHERE inv_pemakaian_ruangan_id = %s
            ORDER BY inv_pemakaian_ruangan_detail_id
            FOR UPDATE
        """, (pemakaian_id,))

        details = cur.fetchall()

        if not details:
            raise ValueError("Detail pemakaian barang tidak ditemukan.")

        detail_ids = [row[0] for row in details]

        # 3. LOCK RIWAYAT FIFO
        cur.execute("""
            SELECT
                inv_barang_batch_pemakaian_ruangan_id,
                inv_barang_batch_id,
                nomor_batch,
                ruangan_id,
                qty_pemakaian
            FROM inv_barang_batch_pemakaian_ruangan
            WHERE inv_pemakaian_ruangan_detail_id = ANY(%s)
            ORDER BY inv_barang_batch_pemakaian_ruangan_id
            FOR UPDATE
        """, (detail_ids,))

        histories = cur.fetchall()

        if not histories:
            raise ValueError("Riwayat FIFO pemakaian tidak ditemukan.")

        # 4. AKUMULASI PENGEMBALIAN PER BATCH
        pengembalian_stok = {}

        for history in histories:
            (
                history_id,
                batch_id,
                nomor_batch,
                history_ruangan_id,
                qty_pemakaian
            ) = history

            if history_ruangan_id != ruangan_id:
                raise ValueError(
                    f"Batch {nomor_batch} tidak sesuai dengan ruangan transaksi."
                )

            qty_pemakaian = Decimal(str(qty_pemakaian or 0))

            if qty_pemakaian <= 0:
                raise ValueError(
                    f"Qty pemakaian batch {nomor_batch} tidak valid."
                )

            if batch_id not in pengembalian_stok:
                pengembalian_stok[batch_id] = {
                    "nomor_batch": nomor_batch,
                    "qty": Decimal("0")
                }

            pengembalian_stok[batch_id]["qty"] += qty_pemakaian

        # 5. LOCK DAN VALIDASI BATCH STOK
        for batch_id, item in pengembalian_stok.items():

            cur.execute("""
                SELECT
                    inv_barang_batch_id,
                    nomor_batch,
                    qty_masuk,
                    qty_sisa,
                    ruangan_id
                FROM inv_barang_batch_stok
                WHERE inv_barang_batch_id = %s
                FOR UPDATE
            """, (batch_id,))

            batch = cur.fetchone()

            if not batch:
                raise ValueError(
                    f"Batch {item['nomor_batch']} tidak ditemukan. "
                    "Pemakaian tidak dapat dihapus dengan aman."
                )

            (
                batch_id_db,
                nomor_batch_db,
                qty_masuk,
                qty_sisa,
                batch_ruangan_id
            ) = batch

            if batch_ruangan_id != ruangan_id:
                raise ValueError(
                    f"Batch {nomor_batch_db} sudah tidak berada "
                    "di ruangan transaksi."
                )

            qty_masuk = Decimal(str(qty_masuk or 0))
            qty_sisa = Decimal(str(qty_sisa or 0))
            qty_kembali = item["qty"]

            qty_baru = qty_sisa + qty_kembali

            if qty_baru > qty_masuk:
                raise ValueError(
                    f"Pengembalian batch {nomor_batch_db} "
                    "melebihi jumlah stok masuk. "
                    "Transaksi tidak dapat dihapus dengan aman."
                )

            item["qty_baru"] = qty_baru

        # 6. KEMBALIKAN STOK KE BATCH ASAL
        for batch_id, item in pengembalian_stok.items():

            cur.execute("""
                UPDATE inv_barang_batch_stok
                SET qty_sisa = %s
                WHERE inv_barang_batch_id = %s
                  AND ruangan_id = %s
            """, (
                item["qty_baru"],
                batch_id,
                ruangan_id
            ))

            if cur.rowcount != 1:
                raise ValueError(
                    f"Gagal mengembalikan stok batch "
                    f"{item['nomor_batch']}."
                )

        # 7. HAPUS RIWAYAT FIFO
        cur.execute("""
            DELETE FROM inv_barang_batch_pemakaian_ruangan
            WHERE inv_pemakaian_ruangan_detail_id = ANY(%s)
        """, (detail_ids,))

        # 8. HAPUS DETAIL
        cur.execute("""
            DELETE FROM inv_pemakaian_ruangan_detail
            WHERE inv_pemakaian_ruangan_id = %s
        """, (pemakaian_id,))

        # 9. HAPUS HEADER
        cur.execute("""
            DELETE FROM inv_pemakaian_ruangan_trx
            WHERE inv_pemakaian_ruangan_id = %s
        """, (pemakaian_id,))

        if cur.rowcount != 1:
            raise ValueError("Gagal menghapus header pemakaian.")

        conn.commit()

        return jsonify({
            "status": "success",
            "message": (
                f"Pemakaian {nomor_pemakaian} berhasil dihapus "
                "dan stok dikembalikan ke batch asal."
            ),
            "nomor_pemakaian": nomor_pemakaian
        }), 200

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

        print("ERROR HAPUS PEMAKAIAN BARANG:", e)

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()
