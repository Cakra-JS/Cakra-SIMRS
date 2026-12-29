
from flask import Blueprint, jsonify, request
from extensions.db import get_db


inv_mutasi_barang_api = Blueprint(
    "inv_mutasi_barang_api",
    __name__,
    url_prefix="/api/inventaris/mutasi_barang"
)


# =====================================================
# SEARCH BARANG + STOK RUANGAN
# =====================================================
@inv_mutasi_barang_api.route("/barang/search", methods=["GET"])
def search_barang_mutasi():

    conn = None
    cur = None

    try:
        keyword = request.args.get("q", "").strip()
        ruangan_id = request.args.get("ruangan_id", "").strip()

        if not ruangan_id:
            return jsonify({
                "status": "error",
                "message": "Ruangan asal wajib dipilih."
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
                    THEN
                        COALESCE(SUM(bs.qty_sisa), 0)
                        / b.konversi_satuan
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
              AND (
                    b.kode_barang ILIKE %s
                    OR b.nama_barang ILIKE %s
                    OR k.nama_kategori ILIKE %s
              )

            GROUP BY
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
                sb.nama_satuan,
                b.satuan_kecil_id,
                sk.nama_satuan,
                b.konversi_satuan

            ORDER BY
                b.nama_barang ASC

            LIMIT 30
        """, (
            ruangan_id,
            f"%{keyword}%",
            f"%{keyword}%",
            f"%{keyword}%"
        ))

        rows = cur.fetchall()

        data = []

        for r in rows:
            data.append({
                "inv_barang_id": r[0],
                "kode_barang": r[1],
                "nama_barang": r[2],

                "inv_barang_jenis_id": r[3],
                "jenis": r[4],

                "inv_barang_kategori_id": r[5],
                "kategori": r[6],

                "inv_barang_tipe_id": r[7],
                "tipe": r[8],

                "satuan_besar_id": r[9],
                "satuan_besar": r[10] or "",

                "satuan_kecil_id": r[11],
                "satuan_kecil": r[12] or "",

                "konversi_satuan": float(r[13] or 1),

                "stok_kecil": float(r[14] or 0),
                "stok_besar": float(r[15] or 0)
            })

        return jsonify({
            "status": "success",
            "total": len(data),
            "data": data
        }), 200

    except Exception as e:
        print("ERROR SEARCH BARANG MUTASI INVENTARIS:", e)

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
# GET LIST RUANGAN MUTASI BARANG
# =====================================================
@inv_mutasi_barang_api.route("/ruangan/list", methods=["GET"])
def list_ruangan_mutasi():

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                ruangan_id,
                ruangan_nama
            FROM ruangan_mst
            WHERE status = TRUE
            ORDER BY ruangan_nama ASC
        """)

        rows = cur.fetchall()

        data = []

        for r in rows:
            data.append({
                "ruangan_id": r[0],
                "ruangan_nama": r[1]
            })

        return jsonify({
            "status": "success",
            "total": len(data),
            "data": data
        }), 200

    except Exception as e:
        print("ERROR LIST RUANGAN MUTASI BARANG:", e)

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
# API: SIMPAN MUTASI BARANG
# FIFO BERDASARKAN BATCH DAN RUANGAN ASAL
# =====================================================

@inv_mutasi_barang_api.route("/save", methods=["POST"])
def save_mutasi_barang():
    from decimal import Decimal, InvalidOperation
    from datetime import datetime
    from flask import session

    conn = None
    cur = None

    try:
        data = request.get_json(silent=True) or {}

        user_id = session.get("users_id")

        if not user_id:
            return jsonify({
                "status": "error",
                "message": "Session user tidak ditemukan. Silakan login kembali."
            }), 401

        # =================================================
        # AMBIL DATA HEADER
        # =================================================

        tanggal_mutasi = data.get("tanggal_mutasi")
        ruangan_asal_id = data.get("ruangan_asal_id")
        ruangan_tujuan_id = data.get("ruangan_tujuan_id")
        keterangan = data.get("keterangan")
        detail = data.get("detail") or []

        if not tanggal_mutasi:
            raise ValueError("Tanggal mutasi wajib diisi.")

        if not ruangan_asal_id or not ruangan_tujuan_id:
            raise ValueError("Ruangan asal dan tujuan wajib dipilih.")

        ruangan_asal_id = int(ruangan_asal_id)
        ruangan_tujuan_id = int(ruangan_tujuan_id)

        if ruangan_asal_id == ruangan_tujuan_id:
            raise ValueError("Ruangan asal dan tujuan tidak boleh sama.")

        if not detail:
            raise ValueError("Detail barang mutasi masih kosong.")

        tanggal_mutasi = datetime.fromisoformat(
            tanggal_mutasi.replace("Z", "")
        )

        # =================================================
        # KONEKSI DATABASE
        # =================================================

        conn = get_db()
        cur = conn.cursor()

        # =================================================
        # VALIDASI RUANGAN
        # =================================================

        cur.execute("""
            SELECT ruangan_id
            FROM ruangan_mst
            WHERE ruangan_id IN (%s, %s)
              AND status = TRUE
            FOR SHARE
        """, (
            ruangan_asal_id,
            ruangan_tujuan_id
        ))

        if len(cur.fetchall()) != 2:
            raise ValueError("Ruangan asal atau tujuan tidak ditemukan.")

        # =================================================
        # INSERT HEADER MUTASI
        # NOMOR MUTASI DIBUAT OLEH TRIGGER POSTGRESQL
        # =================================================

        cur.execute("""
            INSERT INTO inv_mutasi_barang_trx (
                tanggal_mutasi,
                ruangan_asal_id,
                ruangan_tujuan_id,
                users_id,
                keterangan
            )
            VALUES (%s, %s, %s, %s, %s)
            RETURNING
                inv_mutasi_barang_id,
                nomor_mutasi
        """, (
            tanggal_mutasi,
            ruangan_asal_id,
            ruangan_tujuan_id,
            user_id,
            keterangan
        ))

        header = cur.fetchone()

        mutasi_id = header[0]
        nomor_mutasi = header[1]

        # =================================================
        # PROSES DETAIL DAN FIFO BATCH
        # =================================================

        barang_sudah_diproses = set()

        for index, item in enumerate(detail, start=1):

            barang_id = item.get("inv_barang_id")
            satuan_mutasi_id = item.get("satuan_mutasi_id")

            try:
                barang_id = int(barang_id)
                satuan_mutasi_id = int(satuan_mutasi_id)

                qty_mutasi = Decimal(
                    str(item.get("qty_mutasi") or 0)
                )

            except (ValueError, TypeError, InvalidOperation):
                raise ValueError(
                    f"Data barang atau qty detail ke-{index} tidak valid."
                )

            if qty_mutasi <= 0:
                raise ValueError(
                    f"Qty mutasi detail ke-{index} harus lebih dari 0."
                )

            if barang_id in barang_sudah_diproses:
                raise ValueError(
                    f"Barang detail ke-{index} tercatat lebih dari satu kali."
                )

            barang_sudah_diproses.add(barang_id)

            # ---------------------------------------------
            # AMBIL MASTER BARANG DAN KONVERSI
            # ---------------------------------------------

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
                    f"Barang detail ke-{index} tidak ditemukan."
                )

            satuan_besar_id = barang[1]
            satuan_kecil_id = barang[2]
            konversi_master = Decimal(str(barang[3] or 1))

            if konversi_master <= 0:
                raise ValueError(
                    f"Konversi master barang {barang_id} tidak valid."
                )

            # ---------------------------------------------
            # KONVERSI QTY KE SATUAN KECIL
            # ---------------------------------------------

            if satuan_mutasi_id == int(satuan_besar_id):
                qty_kecil_total = qty_mutasi * konversi_master

            elif satuan_mutasi_id == int(satuan_kecil_id):
                qty_kecil_total = qty_mutasi

            else:
                raise ValueError(
                    f"Satuan mutasi barang {barang_id} tidak sesuai master barang."
                )

            if qty_kecil_total <= 0:
                raise ValueError("Qty mutasi tidak valid.")

            # ---------------------------------------------
            # AMBIL BATCH FIFO DARI RUANGAN ASAL
            # qty_sisa menggunakan satuan kecil
            # ---------------------------------------------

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
            """, (
                barang_id,
                ruangan_asal_id
            ))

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

            # ---------------------------------------------
            # INSERT DETAIL MUTASI
            # ---------------------------------------------

            cur.execute("""
                INSERT INTO inv_mutasi_barang_detail (
                    inv_mutasi_barang_id,
                    inv_barang_id,
                    qty_mutasi,
                    satuan_id
                )
                VALUES (%s, %s, %s, %s)
                RETURNING inv_mutasi_detail_id
            """, (
                mutasi_id,
                barang_id,
                qty_mutasi,
                satuan_mutasi_id
            ))

            mutasi_detail_id = cur.fetchone()[0]

            # ---------------------------------------------
            # DISTRIBUSI FIFO KE BATCH
            # ---------------------------------------------

            sisa_mutasi = qty_kecil_total

            for batch in batches:

                if sisa_mutasi <= 0:
                    break

                batch_id = batch[0]
                nomor_batch = batch[1]
                penerimaan_detail_id = batch[2]
                qty_sisa_batch = Decimal(str(batch[4]))

                harga_perolehan = Decimal(str(batch[6] or 0))
                tanggal_masuk = batch[7]

                qty_masuk_besar = Decimal(str(batch[8] or 0))
                satuan_besar_batch = batch[9]
                harga_besar = Decimal(str(batch[10] or 0))

                qty_masuk_kecil = Decimal(str(batch[11] or 0))
                satuan_kecil_batch = batch[12]
                harga_kecil = Decimal(str(batch[13] or 0))

                # KONVERSI DIAMBIL DARI BATCH ASAL
                batch_konversi = Decimal(str(batch[14] or 1))

                if batch_konversi <= 0:
                    raise ValueError(
                        f"Konversi batch {nomor_batch} tidak valid."
                    )

                # -----------------------------------------
                # HITUNG QTY YANG DIAMBIL DARI BATCH
                # -----------------------------------------

                qty_ambil = min(
                    qty_sisa_batch,
                    sisa_mutasi
                )

                qty_ambil_besar = qty_ambil / batch_konversi

                # -----------------------------------------
                # HITUNG PROPORSI QTY BATCH
                # -----------------------------------------

                qty_besar_asal = (
                    qty_masuk_besar *
                    qty_ambil /
                    qty_sisa_batch
                    if qty_sisa_batch > 0 else Decimal("0")
                )

                # -----------------------------------------
                # KURANGI STOK BATCH ASAL
                # -----------------------------------------

                cur.execute("""
                    UPDATE inv_barang_batch_stok
                    SET qty_sisa = qty_sisa - %s
                    WHERE inv_barang_batch_id = %s
                      AND ruangan_id = %s
                      AND qty_sisa >= %s
                """, (
                    qty_ambil,
                    batch_id,
                    ruangan_asal_id,
                    qty_ambil
                ))

                if cur.rowcount != 1:
                    raise ValueError(
                        f"Gagal mengurangi stok batch {nomor_batch}."
                    )

                # -----------------------------------------
                # INSERT STOK BATCH DI RUANGAN TUJUAN
                # NOMOR BATCH DAN HARGA TETAP
                # -----------------------------------------

                cur.execute("""
                    INSERT INTO inv_barang_batch_stok (
                        nomor_batch,
                        inv_penerimaan_barang_detail_id,
                        inv_barang_id,
                        qty_masuk,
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
                        konversi_satuan,
                        ruangan_id
                    )
                    VALUES (
                        %s, %s, %s,
                        %s, %s, %s, %s, %s,
                        %s, %s, %s,
                        %s, %s, %s, %s, %s
                    )
                    RETURNING
                        inv_barang_batch_id,
                        nomor_batch,
                        konversi_satuan
                """, (
                    nomor_batch,
                    penerimaan_detail_id,
                    barang_id,
                    qty_ambil,
                    qty_ambil,
                    batch[5],
                    harga_perolehan,
                    tanggal_masuk,
                    qty_besar_asal,
                    satuan_besar_batch,
                    harga_besar,
                    qty_ambil,
                    satuan_kecil_batch,
                    harga_kecil,
                    batch_konversi,
                    ruangan_tujuan_id
                ))

                stok_tujuan = cur.fetchone()

                # -----------------------------------------
                # INSERT HISTORI MUTASI BATCH
                # -----------------------------------------

                cur.execute("""
                    INSERT INTO inv_barang_batch_mutasi (
                        inv_mutasi_detail_id,
                        inv_barang_batch_id,
                        nomor_batch,
                        inv_barang_id,
                        ruangan_asal_id,
                        ruangan_tujuan_id,
                        qty_mutasi,
                        satuan_id,
                        harga_perolehan,
                        tanggal_masuk,
                        qty_mutasi_besar,
                        satuan_besar_id,
                        harga_besar,
                        qty_mutasi_kecil,
                        satuan_kecil_id,
                        harga_kecil,
                        konversi_satuan,
                        users_id
                    )
                    VALUES (
                        %s, %s, %s, %s,
                        %s, %s, %s, %s,
                        %s, %s, %s, %s,
                        %s, %s, %s, %s,
                        %s, %s
                    )
                    RETURNING
                        inv_barang_batch_mutasi_id,
                        nomor_batch,
                        konversi_satuan
                """, (
                    mutasi_detail_id,
                    batch_id,
                    nomor_batch,
                    barang_id,
                    ruangan_asal_id,
                    ruangan_tujuan_id,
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

                # -----------------------------------------
                # DEBUG HASIL FIFO
                # -----------------------------------------

                print("===== HASIL FIFO MUTASI =====")
                print("Barang ID       :", barang_id)
                print("Batch ID        :", batch_id)
                print("Nomor Batch     :", nomor_batch)
                print("Qty Diambil     :", qty_ambil)
                print("Qty Besar       :", qty_ambil_besar)
                print("Harga Perolehan :", harga_perolehan)
                print("Harga Besar     :", harga_besar)
                print("Harga Kecil     :", harga_kecil)
                print("Konversi Batch  :", batch_konversi)
                print("Stok Tujuan     :", stok_tujuan)
                print("Histori Mutasi  :", histori)
                print("==============================")

                sisa_mutasi -= qty_ambil

            if sisa_mutasi > 0:
                raise ValueError(
                    f"Stok barang {barang_id} tidak berhasil dipenuhi seluruhnya."
                )

        # =================================================
        # COMMIT TRANSAKSI
        # =================================================

        conn.commit()

        return jsonify({
            "status": "success",
            "message": "Mutasi barang berhasil disimpan.",
            "data": {
                "inv_mutasi_barang_id": mutasi_id,
                "nomor_mutasi": nomor_mutasi
            }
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

        print("ERROR SAVE MUTASI BARANG:", e)

        return jsonify({
            "status": "error",
            "message": "Gagal menyimpan mutasi barang: " + str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()


# =====================================================
# API: GET DAFTAR MUTASI BARANG
# =====================================================


@inv_mutasi_barang_api.route("/list", methods=["GET"])
def list_mutasi_barang():

    conn = get_db()
    cur = conn.cursor()

    try:
        tanggal_mulai = request.args.get("start_date")
        tanggal_selesai = request.args.get("end_date")
        pencarian = request.args.get("q", "").strip()

        sql = """
            SELECT
                m.inv_mutasi_barang_id,
                m.nomor_mutasi,
                m.tanggal_mutasi,
                m.ruangan_asal_id,
                ra.ruangan_nama AS ruangan_asal,
                m.ruangan_tujuan_id,
                rt.ruangan_nama AS ruangan_tujuan,
                m.users_id,
                COALESCE(p.nama_lengkap, u.username) AS user_nama,
                COUNT(DISTINCT d.inv_mutasi_detail_id) AS jumlah_jenis_barang,
                m.status,
                CASE
                    WHEN m.status = TRUE THEN 'Aktif'
                    ELSE 'Dibatalkan'
                END AS status_nama

            FROM public.inv_mutasi_barang_trx m

            LEFT JOIN public.ruangan_mst ra
                ON ra.ruangan_id = m.ruangan_asal_id

            LEFT JOIN public.ruangan_mst rt
                ON rt.ruangan_id = m.ruangan_tujuan_id

            LEFT JOIN public.users_mst u
                ON u.users_id = m.users_id

            LEFT JOIN public.pegawai_mst p
                ON p.pegawai_id = u.pegawai_id

            LEFT JOIN public.inv_mutasi_barang_detail d
                ON d.inv_mutasi_barang_id = m.inv_mutasi_barang_id

            WHERE
                (%s IS NULL OR m.tanggal_mutasi >= %s::DATE)
                AND
                (%s IS NULL OR m.tanggal_mutasi < (%s::DATE + INTERVAL '1 day'))
                AND
                (
                    %s = ''
                    OR m.nomor_mutasi ILIKE %s
                    OR COALESCE(ra.ruangan_nama, '') ILIKE %s
                    OR COALESCE(rt.ruangan_nama, '') ILIKE %s
                    OR m.users_id::TEXT ILIKE %s
                )

            GROUP BY
                m.inv_mutasi_barang_id,
                m.nomor_mutasi,
                m.tanggal_mutasi,
                m.ruangan_asal_id,
                ra.ruangan_nama,
                m.ruangan_tujuan_id,
                rt.ruangan_nama,
                m.users_id,
                m.status,
                u.username,
                p.nama_lengkap

            ORDER BY
                m.tanggal_mutasi DESC,
                m.inv_mutasi_barang_id DESC
        """

        keyword = f"%{pencarian}%"

        cur.execute(sql, (
            tanggal_mulai, tanggal_mulai,
            tanggal_selesai, tanggal_selesai,
            pencarian,
            keyword,
            keyword,
            keyword,
            keyword
        ))

        columns = [desc[0] for desc in cur.description]
        rows = cur.fetchall()

        data = [
            dict(zip(columns, row))
            for row in rows
        ]

        return jsonify({
            "status": "success",
            "total": len(data),
            "data": data
        }), 200

    except Exception as e:
        print("ERROR LIST MUTASI BARANG:", str(e))

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()



# =====================================================
# API: DETAIL MUTASI BARANG
# =====================================================

# =====================================================
# API: DETAIL MUTASI BARANG
# =====================================================

@inv_mutasi_barang_api.route("/detail/<int:inv_mutasi_barang_id>", methods=["GET"])
def detail_mutasi_barang(inv_mutasi_barang_id):

    conn = get_db()
    cur = conn.cursor()

    try:

        # =================================================
        # 1. AMBIL HEADER MUTASI
        # =================================================

        cur.execute("""
            SELECT
                m.inv_mutasi_barang_id,
                m.nomor_mutasi,
                m.tanggal_mutasi,
                m.ruangan_asal_id,
                ra.ruangan_nama AS ruangan_asal,
                m.ruangan_tujuan_id,
                rt.ruangan_nama AS ruangan_tujuan,
                m.users_id,
                COALESCE(p.nama_lengkap, u.username) AS user_nama,
                m.keterangan,
                m.status,
                m.create_time
            FROM public.inv_mutasi_barang_trx m
            LEFT JOIN public.ruangan_mst ra
                ON ra.ruangan_id = m.ruangan_asal_id
            LEFT JOIN public.ruangan_mst rt
                ON rt.ruangan_id = m.ruangan_tujuan_id
            LEFT JOIN public.users_mst u
                ON u.users_id = m.users_id

            LEFT JOIN public.pegawai_mst p
                ON p.pegawai_id = u.pegawai_id
            WHERE m.inv_mutasi_barang_id = %s
        """, (inv_mutasi_barang_id,))

        row_header = cur.fetchone()

        if not row_header:
            return jsonify({
                "status": "error",
                "message": "Data mutasi tidak ditemukan."
            }), 404

        kolom_header = [desc[0] for desc in cur.description]
        header = dict(zip(kolom_header, row_header))

        # =================================================
        # 2. AMBIL DETAIL BARANG MUTASI
        # =================================================

        cur.execute("""
            SELECT
                d.inv_mutasi_detail_id,
                d.inv_mutasi_barang_id,
                d.inv_barang_id,
                b.kode_barang,
                b.nama_barang,
                d.qty_mutasi,
                d.satuan_id
            FROM public.inv_mutasi_barang_detail d
            LEFT JOIN public.inv_barang_mst b
                ON b.inv_barang_id = d.inv_barang_id
            WHERE d.inv_mutasi_barang_id = %s
            ORDER BY d.inv_mutasi_detail_id ASC
        """, (inv_mutasi_barang_id,))

        rows_detail = cur.fetchall()
        kolom_detail = [desc[0] for desc in cur.description]

        detail = [
            dict(zip(kolom_detail, row))
            for row in rows_detail
        ]

        # =================================================
        # 3. AMBIL RIWAYAT FIFO PER DETAIL
        # =================================================

        for item in detail:

            cur.execute("""
                SELECT
                    bm.inv_barang_batch_mutasi_id,
                    bm.inv_barang_batch_id,
                    bm.nomor_batch,
                    bm.qty_mutasi,
                    bm.satuan_id,
                    bm.harga_perolehan,
                    bm.tanggal_masuk,
                    bm.qty_mutasi_besar,
                    bm.satuan_besar_id,
                    bm.harga_besar,
                    bm.qty_mutasi_kecil,
                    bm.satuan_kecil_id,
                    bm.harga_kecil,
                    bm.konversi_satuan
                FROM public.inv_barang_batch_mutasi bm
                WHERE bm.inv_mutasi_detail_id = %s
                ORDER BY bm.inv_barang_batch_mutasi_id ASC
            """, (item["inv_mutasi_detail_id"],))

            rows_batch = cur.fetchall()
            kolom_batch = [desc[0] for desc in cur.description]

            item["batch_fifo"] = [
                dict(zip(kolom_batch, row))
                for row in rows_batch
            ]

        # =================================================
        # 4. RESPONSE
        # =================================================

        return jsonify({
            "status": "success",
            "data": {
                "header": header,
                "detail": detail
            }
        }), 200

    except Exception as e:

        print("ERROR DETAIL MUTASI BARANG:", str(e))

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()


# =========================================================
# API VERIFIKASI STOK SEBELUM HAPUS MUTASI BARANG
# =========================================================

# =========================================================
# API VERIFIKASI HAPUS MUTASI BARANG
# =========================================================

# =========================================================
# API VERIFIKASI HAPUS MUTASI BARANG
# =========================================================


# =========================================================
# API VERIFIKASI HAPUS MUTASI BARANG
# =========================================================

@inv_mutasi_barang_api.route(
    "/<int:mutasi_id>/verifikasi-hapus",
    methods=["GET"]
)
def verifikasi_hapus_mutasi_barang(mutasi_id):

    from decimal import Decimal

    conn = get_db()
    cur = conn.cursor()

    try:
        # =================================================
        # 1. AMBIL HEADER MUTASI
        # =================================================

        cur.execute("""
            SELECT
                m.inv_mutasi_barang_id,
                m.nomor_mutasi,
                m.tanggal_mutasi,
                m.ruangan_asal_id,
                ra.ruangan_nama AS ruangan_asal,
                m.ruangan_tujuan_id,
                rt.ruangan_nama AS ruangan_tujuan
            FROM inv_mutasi_barang_trx m
            LEFT JOIN ruangan_mst ra
                ON ra.ruangan_id = m.ruangan_asal_id
            LEFT JOIN ruangan_mst rt
                ON rt.ruangan_id = m.ruangan_tujuan_id
            WHERE m.inv_mutasi_barang_id = %s
        """, (mutasi_id,))

        header = cur.fetchone()

        if not header:
            return jsonify({
                "status": "error",
                "message": "Data mutasi barang tidak ditemukan."
            }), 404

        (
            mutasi_id,
            nomor_mutasi,
            tanggal_mutasi,
            ruangan_asal_id,
            ruangan_asal,
            ruangan_tujuan_id,
            ruangan_tujuan
        ) = header

        # =================================================
        # 2. AMBIL DETAIL MUTASI
        # =================================================

        cur.execute("""
            SELECT
                d.inv_mutasi_detail_id,
                d.inv_barang_id,
                b.kode_barang,
                b.nama_barang,
                d.qty_mutasi,
                d.satuan_id
            FROM inv_mutasi_barang_detail d
            JOIN inv_barang_mst b
                ON b.inv_barang_id = d.inv_barang_id
            WHERE d.inv_mutasi_barang_id = %s
            ORDER BY d.inv_mutasi_detail_id
        """, (mutasi_id,))

        rows_detail = cur.fetchall()

        if not rows_detail:
            return jsonify({
                "status": "error",
                "message": "Detail mutasi barang tidak ditemukan."
            }), 404

        # =================================================
        # 3. VERIFIKASI SETIAP BATCH FIFO
        # =================================================

        detail = []
        semua_sesuai = True

        for row in rows_detail:

            (
                detail_id,
                barang_id,
                kode_barang,
                nama_barang,
                qty_detail,
                satuan_id
            ) = row

            # ---------------------------------------------
            # AMBIL RIWAYAT FIFO
            # ---------------------------------------------

            cur.execute("""
                SELECT
                    bm.inv_barang_batch_mutasi_id,
                    bm.inv_barang_batch_id,
                    bm.nomor_batch,
                    bm.inv_barang_id,
                    bm.qty_mutasi,
                    bm.satuan_id,
                    bm.harga_perolehan,
                    bm.tanggal_masuk,
                    bm.qty_mutasi_besar,
                    bm.satuan_besar_id,
                    bm.harga_besar,
                    bm.qty_mutasi_kecil,
                    bm.satuan_kecil_id,
                    bm.harga_kecil,
                    bm.konversi_satuan,
                    asal.inv_penerimaan_barang_detail_id
                FROM inv_barang_batch_mutasi bm
                LEFT JOIN inv_barang_batch_stok asal
                    ON asal.inv_barang_batch_id =
                       bm.inv_barang_batch_id
                WHERE bm.inv_mutasi_detail_id = %s
                ORDER BY bm.inv_barang_batch_mutasi_id
            """, (detail_id,))

            rows_batch = cur.fetchall()

            if not rows_batch:

                semua_sesuai = False

                detail.append({
                    "inv_mutasi_detail_id": detail_id,
                    "inv_barang_id": barang_id,
                    "kode_barang": kode_barang,
                    "nama_barang": nama_barang,
                    "nomor_batch": "-",
                    "qty_mutasi": float(qty_detail or 0),
                    "qty_masuk": 0,
                    "qty_sisa": 0,
                    "stok_sesuai": False,
                    "sesuai": False,
                    "keterangan": "Riwayat batch FIFO tidak ditemukan."
                })

                continue

            for batch in rows_batch:

                (
                    history_id,
                    batch_asal_id,
                    nomor_batch_asal,
                    batch_barang_id,
                    qty_mutasi,
                    batch_satuan_id,
                    harga_perolehan,
                    tanggal_masuk,
                    qty_mutasi_besar,
                    satuan_besar_id,
                    harga_besar,
                    qty_mutasi_kecil,
                    satuan_kecil_id,
                    harga_kecil,
                    konversi_satuan,
                    penerimaan_detail_id
                ) = batch

                # -----------------------------------------
                # CARI BATCH TUJUAN
                #
                # Nomor batch tujuan berbeda dari asal.
                # qty_masuk_besar juga tidak dicocokkan,
                # karena nilainya dapat berbeda.
                # -----------------------------------------

                cur.execute("""
                    SELECT
                        x.inv_barang_batch_id,
                        x.nomor_batch,
                        x.qty_masuk,
                        x.qty_sisa
                    FROM inv_barang_batch_stok x
                    WHERE x.inv_penerimaan_barang_detail_id
                          IS NOT DISTINCT FROM %s
                      AND x.inv_barang_id = %s
                      AND x.ruangan_id = %s
                      AND x.qty_masuk = %s
                      AND x.satuan_id IS NOT DISTINCT FROM %s
                      AND x.harga_perolehan IS NOT DISTINCT FROM %s
                      AND x.tanggal_masuk IS NOT DISTINCT FROM %s
                      AND x.satuan_besar_id IS NOT DISTINCT FROM %s
                      AND x.harga_besar IS NOT DISTINCT FROM %s
                      AND x.qty_masuk_kecil IS NOT DISTINCT FROM %s
                      AND x.satuan_kecil_id IS NOT DISTINCT FROM %s
                      AND x.harga_kecil IS NOT DISTINCT FROM %s
                      AND x.konversi_satuan IS NOT DISTINCT FROM %s
                    ORDER BY x.inv_barang_batch_id
                """, (
                    penerimaan_detail_id,
                    batch_barang_id,
                    ruangan_tujuan_id,
                    qty_mutasi,
                    batch_satuan_id,
                    harga_perolehan,
                    tanggal_masuk,
                    satuan_besar_id,
                    harga_besar,
                    qty_mutasi_kecil,
                    satuan_kecil_id,
                    harga_kecil,
                    konversi_satuan
                ))

                kandidat = cur.fetchall()
                jumlah_kandidat = len(kandidat)

                batch_tujuan_id = None
                nomor_batch_tujuan = "-"
                qty_masuk = Decimal("0")
                qty_sisa = Decimal("0")

                if jumlah_kandidat == 1:

                    (
                        batch_tujuan_id,
                        nomor_batch_tujuan,
                        qty_masuk_db,
                        qty_sisa_db
                    ) = kandidat[0]

                    qty_masuk = Decimal(
                        str(qty_masuk_db or 0)
                    )

                    qty_sisa = Decimal(
                        str(qty_sisa_db or 0)
                    )

                # -----------------------------------------
                # VALIDASI
                # -----------------------------------------

                stok_sesuai = (
                    jumlah_kandidat == 1
                    and batch_tujuan_id is not None
                    and qty_masuk == qty_sisa
                )

                if not stok_sesuai:
                    semua_sesuai = False

                detail.append({
                    "inv_mutasi_detail_id": detail_id,
                    "inv_barang_batch_mutasi_id": history_id,
                    "inv_barang_id": barang_id,
                    "kode_barang": kode_barang,
                    "nama_barang": nama_barang,
                    "nomor_batch": nomor_batch_tujuan,
                    "nomor_batch_asal": nomor_batch_asal or "-",
                    "inv_barang_batch_id": batch_asal_id,
                    "inv_barang_batch_tujuan_id": batch_tujuan_id,
                    "qty_mutasi": float(qty_mutasi or 0),
                    "qty_masuk": float(qty_masuk),
                    "qty_sisa": float(qty_sisa),
                    "jumlah_kandidat": jumlah_kandidat,
                    "stok_sesuai": stok_sesuai,
                    "sesuai": stok_sesuai
                })

        # =================================================
        # 4. HITUNG HASIL VERIFIKASI
        # =================================================

        total_sesuai = sum(
            1 for item in detail
            if item["sesuai"]
        )

        total_tidak_sesuai = sum(
            1 for item in detail
            if not item["sesuai"]
        )

        # =================================================
        # 5. RESPONSE
        # =================================================

        return jsonify({
            "status": "success",
            "inv_mutasi_barang_id": mutasi_id,
            "nomor_mutasi": nomor_mutasi,
            "tanggal_mutasi": (
                tanggal_mutasi.strftime("%d-%m-%Y %H:%M")
                if tanggal_mutasi else None
            ),
            "ruangan_asal_id": ruangan_asal_id,
            "ruangan_asal": ruangan_asal,
            "ruangan_tujuan_id": ruangan_tujuan_id,
            "ruangan_tujuan": ruangan_tujuan,
            "semua_sesuai": semua_sesuai,
            "boleh_hapus": semua_sesuai,
            "total_detail": len(detail),
            "total_sesuai": total_sesuai,
            "total_tidak_sesuai": total_tidak_sesuai,
            "detail": detail
        }), 200

    except Exception as e:

        conn.rollback()

        print(
            "ERROR VERIFIKASI HAPUS MUTASI BARANG:",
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
# API DELETE MUTASI BARANG
# =========================================================

@inv_mutasi_barang_api.route(
    "/<int:mutasi_id>/hapus",
    methods=["DELETE"]
)
def hapus_mutasi_barang(mutasi_id):

    from decimal import Decimal

    conn = get_db()
    cur = conn.cursor()

    try:
        # =================================================
        # 1. LOCK HEADER MUTASI
        # =================================================

        cur.execute("""
            SELECT
                inv_mutasi_barang_id,
                nomor_mutasi,
                ruangan_asal_id,
                ruangan_tujuan_id
            FROM inv_mutasi_barang_trx
            WHERE inv_mutasi_barang_id = %s
            FOR UPDATE
        """, (mutasi_id,))

        header = cur.fetchone()

        if not header:
            raise ValueError(
                "Data mutasi barang tidak ditemukan."
            )

        (
            mutasi_id,
            nomor_mutasi,
            ruangan_asal_id,
            ruangan_tujuan_id
        ) = header

        # =================================================
        # 2. LOCK DETAIL MUTASI
        # =================================================

        cur.execute("""
            SELECT inv_mutasi_detail_id
            FROM inv_mutasi_barang_detail
            WHERE inv_mutasi_barang_id = %s
            ORDER BY inv_mutasi_detail_id
            FOR UPDATE
        """, (mutasi_id,))

        details = cur.fetchall()

        if not details:
            raise ValueError(
                "Detail mutasi barang tidak ditemukan."
            )

        detail_ids = [row[0] for row in details]

        # =================================================
        # 3. LOCK RIWAYAT FIFO
        # =================================================

        cur.execute("""
            SELECT
                bm.inv_barang_batch_mutasi_id,
                bm.inv_mutasi_detail_id,
                bm.inv_barang_batch_id,
                bm.nomor_batch,
                bm.inv_barang_id,
                bm.qty_mutasi,
                bm.satuan_id,
                bm.harga_perolehan,
                bm.tanggal_masuk,
                bm.qty_mutasi_besar,
                bm.satuan_besar_id,
                bm.harga_besar,
                bm.qty_mutasi_kecil,
                bm.satuan_kecil_id,
                bm.harga_kecil,
                bm.konversi_satuan
            FROM inv_barang_batch_mutasi bm
            WHERE bm.inv_mutasi_detail_id = ANY(%s)
            ORDER BY bm.inv_barang_batch_mutasi_id
            FOR UPDATE
        """, (detail_ids,))

        histories = cur.fetchall()

        if not histories:
            raise ValueError(
                "Riwayat FIFO mutasi tidak ditemukan."
            )

        # =================================================
        # 4. VALIDASI BATCH TUJUAN DAN LOCK BATCH ASAL
        # =================================================

        batch_tujuan_ids = []
        pengembalian_stok = {}

        for h in histories:

            (
                history_id,
                detail_id,
                batch_asal_id,
                nomor_batch_asal,
                barang_id,
                qty_mutasi,
                satuan_id,
                harga_perolehan,
                tanggal_masuk,
                qty_mutasi_besar,
                satuan_besar_id,
                harga_besar,
                qty_mutasi_kecil,
                satuan_kecil_id,
                harga_kecil,
                konversi_satuan
            ) = h

            # ---------------------------------------------
            # 4A. LOCK BATCH ASAL
            # ---------------------------------------------

            cur.execute("""
                SELECT
                    inv_barang_batch_id,
                    qty_sisa,
                    ruangan_id,
                    inv_penerimaan_barang_detail_id
                FROM inv_barang_batch_stok
                WHERE inv_barang_batch_id = %s
                FOR UPDATE
            """, (batch_asal_id,))

            asal = cur.fetchone()

            if not asal:
                raise ValueError(
                    f"Batch asal {nomor_batch_asal} "
                    "tidak ditemukan."
                )

            (
                asal_id,
                asal_qty_sisa,
                asal_ruangan_id,
                penerimaan_detail_id
            ) = asal

            if asal_ruangan_id != ruangan_asal_id:
                raise ValueError(
                    f"Batch asal {nomor_batch_asal} "
                    "tidak berada di ruangan asal mutasi."
                )

            # ---------------------------------------------
            # 4B. CARI BATCH TUJUAN
            #
            # Tidak mencocokkan nomor batch asal.
            # Tidak mencocokkan qty_masuk_besar dengan
            # qty_mutasi_besar karena nilainya dapat beda.
            # ---------------------------------------------

            cur.execute("""
                SELECT
                    x.inv_barang_batch_id,
                    x.nomor_batch,
                    x.qty_masuk,
                    x.qty_sisa
                FROM inv_barang_batch_stok x
                WHERE x.inv_penerimaan_barang_detail_id
                      IS NOT DISTINCT FROM %s
                  AND x.inv_barang_id = %s
                  AND x.ruangan_id = %s
                  AND x.qty_masuk = %s
                  AND x.satuan_id IS NOT DISTINCT FROM %s
                  AND x.harga_perolehan IS NOT DISTINCT FROM %s
                  AND x.tanggal_masuk IS NOT DISTINCT FROM %s
                  AND x.satuan_besar_id IS NOT DISTINCT FROM %s
                  AND x.harga_besar IS NOT DISTINCT FROM %s
                  AND x.qty_masuk_kecil IS NOT DISTINCT FROM %s
                  AND x.satuan_kecil_id IS NOT DISTINCT FROM %s
                  AND x.harga_kecil IS NOT DISTINCT FROM %s
                  AND x.konversi_satuan IS NOT DISTINCT FROM %s
                ORDER BY x.inv_barang_batch_id
                FOR UPDATE OF x
            """, (
                penerimaan_detail_id,
                barang_id,
                ruangan_tujuan_id,
                qty_mutasi,
                satuan_id,
                harga_perolehan,
                tanggal_masuk,
                satuan_besar_id,
                harga_besar,
                qty_mutasi_kecil,
                satuan_kecil_id,
                harga_kecil,
                konversi_satuan
            ))

            kandidat = cur.fetchall()

            # ---------------------------------------------
            # 4C. PASTIKAN HANYA SATU BATCH TUJUAN
            # ---------------------------------------------

            if len(kandidat) != 1:
                raise ValueError(
                    f"Batch tujuan untuk batch asal "
                    f"{nomor_batch_asal} tidak ditemukan "
                    "atau memiliki lebih dari satu kandidat. "
                    "Mutasi tidak dapat dihapus dengan aman."
                )

            (
                batch_tujuan_id,
                nomor_batch_tujuan,
                qty_masuk,
                qty_sisa
            ) = kandidat[0]

            # ---------------------------------------------
            # 4D. VALIDASI STOK MASIH UTUH
            # ---------------------------------------------

            qty_masuk = Decimal(str(qty_masuk or 0))
            qty_sisa = Decimal(str(qty_sisa or 0))

            if qty_masuk != qty_sisa:
                raise ValueError(
                    f"Stok batch tujuan {nomor_batch_tujuan} "
                    f"sudah digunakan atau berubah. "
                    f"Qty masuk: {qty_masuk}, "
                    f"qty sisa: {qty_sisa}. "
                    "Mutasi tidak dapat dihapus."
                )

            # ---------------------------------------------
            # 4E. CEGAH BATCH TUJUAN TERIDENTIFIKASI GANDA
            # ---------------------------------------------

            if batch_tujuan_id in batch_tujuan_ids:
                raise ValueError(
                    f"Batch tujuan {nomor_batch_tujuan} "
                    "teridentifikasi ganda. "
                    "Mutasi tidak dapat dihapus dengan aman."
                )

            batch_tujuan_ids.append(batch_tujuan_id)

            # ---------------------------------------------
            # 4F. AKUMULASI PENGEMBALIAN STOK ASAL
            # ---------------------------------------------

            qty_mutasi = Decimal(str(qty_mutasi or 0))

            pengembalian_stok[batch_asal_id] = (
                pengembalian_stok.get(
                    batch_asal_id,
                    Decimal("0")
                ) + qty_mutasi
            )

        # =================================================
        # 5. HAPUS BATCH STOK RUANGAN TUJUAN
        # =================================================

        cur.execute("""
            DELETE FROM inv_barang_batch_stok
            WHERE inv_barang_batch_id = ANY(%s)
              AND ruangan_id = %s
        """, (
            batch_tujuan_ids,
            ruangan_tujuan_id
        ))

        jumlah_batch_tujuan_dihapus = cur.rowcount

        if jumlah_batch_tujuan_dihapus != len(batch_tujuan_ids):
            raise ValueError(
                "Sebagian batch tujuan gagal dihapus."
            )

        # =================================================
        # 6. KEMBALIKAN STOK KE BATCH ASAL
        # =================================================

        jumlah_batch_dikembalikan = 0

        for batch_asal_id, qty_kembali in pengembalian_stok.items():

            cur.execute("""
                UPDATE inv_barang_batch_stok
                SET qty_sisa = qty_sisa + %s
                WHERE inv_barang_batch_id = %s
                  AND ruangan_id = %s
            """, (
                qty_kembali,
                batch_asal_id,
                ruangan_asal_id
            ))

            if cur.rowcount != 1:
                raise ValueError(
                    f"Gagal mengembalikan stok "
                    f"ke batch asal ID {batch_asal_id}."
                )

            jumlah_batch_dikembalikan += 1

        # =================================================
        # 7. HAPUS RIWAYAT FIFO
        # =================================================

        cur.execute("""
            DELETE FROM inv_barang_batch_mutasi
            WHERE inv_mutasi_detail_id = ANY(%s)
        """, (detail_ids,))

        jumlah_riwayat_dihapus = cur.rowcount

        # =================================================
        # 8. HAPUS DETAIL MUTASI
        # =================================================

        cur.execute("""
            DELETE FROM inv_mutasi_barang_detail
            WHERE inv_mutasi_barang_id = %s
        """, (mutasi_id,))

        jumlah_detail_dihapus = cur.rowcount

        # =================================================
        # 9. HAPUS HEADER MUTASI
        # =================================================

        cur.execute("""
            DELETE FROM inv_mutasi_barang_trx
            WHERE inv_mutasi_barang_id = %s
        """, (mutasi_id,))

        if cur.rowcount != 1:
            raise ValueError(
                "Gagal menghapus header mutasi barang."
            )

        # =================================================
        # 10. COMMIT
        # =================================================

        conn.commit()

        return jsonify({
            "status": "success",
            "message": (
                "Mutasi barang berhasil dihapus dan stok "
                "dikembalikan ke ruangan asal."
            ),
            "nomor_mutasi": nomor_mutasi,
            "jumlah_batch_tujuan_dihapus": jumlah_batch_tujuan_dihapus,
            "jumlah_batch_asal_dikembalikan": jumlah_batch_dikembalikan,
            "jumlah_riwayat_dihapus": jumlah_riwayat_dihapus,
            "jumlah_detail_dihapus": jumlah_detail_dihapus
        }), 200

    except ValueError as e:

        conn.rollback()

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 400

    except Exception as e:

        conn.rollback()

        print("ERROR HAPUS MUTASI BARANG:", e)

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()
