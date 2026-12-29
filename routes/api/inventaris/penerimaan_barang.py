from flask import Blueprint, jsonify, request
from extensions.db import get_db

penerimaan_barang_api = Blueprint(
    "penerimaan_barang_api",
    __name__,
    url_prefix="/api/inventaris/penerimaan_barang"
)


# =====================================================
# SEARCH BARANG INVENTARIS
# =====================================================
@penerimaan_barang_api.route("/barang/search", methods=["GET"])
def search_barang():

    keyword = request.args.get("q", "").strip()

    conn = get_db()
    cur = conn.cursor()

    try:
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
                b.dapat_disusutkan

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

            WHERE b.status = TRUE
              AND (
                    b.kode_barang ILIKE %s
                    OR b.nama_barang ILIKE %s
                    OR k.nama_kategori ILIKE %s
                  )

            ORDER BY b.nama_barang
            LIMIT 30

        """, (
            f"%{keyword}%",
            f"%{keyword}%",
            f"%{keyword}%"
        ))

        rows = cur.fetchall()

        return jsonify([
            {
                "id": r[0],
                "kode": r[1],
                "nama": r[2],

                "jenis_id": r[3],
                "jenis": r[4],

                "kategori_id": r[5],
                "kategori": r[6],

                "tipe_id": r[7],
                "tipe": r[8],

                "satuan_besar_id": r[9],
                "satuan_besar": r[10],

                "satuan_kecil_id": r[11],
                "satuan_kecil": r[12],

                "konversi_satuan": float(r[13] or 1),
                "dapat_disusutkan": r[14]
            }
            for r in rows
        ])

    except Exception as e:

        print("ERROR SEARCH BARANG INVENTARIS:", e)

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()


# =====================================================
# SEARCH SUPPLIER INVENTARIS
# =====================================================
@penerimaan_barang_api.route("/supplier/search", methods=["GET"])
def search_supplier():

    keyword = request.args.get("q", "").strip()

    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT
                supplier_id,
                supplier_kode,
                supplier_nama,
                supplier_alamat,
                supplier_no_telp
            FROM supplier_mst
            WHERE status = TRUE
              AND supplier_inventaris = TRUE
              AND (
                    supplier_kode ILIKE %s
                    OR supplier_nama ILIKE %s
                    OR supplier_alamat ILIKE %s
                  )
            ORDER BY supplier_nama
            LIMIT 30
        """, (
            f"%{keyword}%",
            f"%{keyword}%",
            f"%{keyword}%"
        ))

        rows = cur.fetchall()

        return jsonify([
            {
                "id": r[0],
                "kode": r[1] or "",
                "nama": r[2],
                "alamat": r[3] or "",
                "no_telp": r[4] or ""
            }
            for r in rows
        ])

    except Exception as e:

        print("ERROR SEARCH SUPPLIER INVENTARIS:", e)

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()



# =========================================
# GET MASTER PPH
# =========================================
@penerimaan_barang_api.route("/master-pph", methods=["GET"])
def get_master_pph():
    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                pph_id,
                pph_kode,
                pph_nama,
                pph_tarif,
                pph_dasar_perhitungan
            FROM pph_mst
            WHERE status = TRUE
            ORDER BY pph_nama ASC
        """)

        rows = cur.fetchall()

        return jsonify([
            {
                "id": r[0],
                "kode": r[1],
                "nama": r[2],
                "tarif": float(r[3] or 0),
                "dasar_perhitungan": r[4]
            }
            for r in rows
        ]), 200

    except Exception as e:
        print("ERROR GET MASTER PPH:", e)
        return jsonify({
            "success": False,
            "message": "Gagal mengambil master PPh"
        }), 500

    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()




# =====================================================
# SAVE PENERIMAAN BARANG INVENTARIS
# =====================================================

@penerimaan_barang_api.route("/save", methods=["POST"])
def save_penerimaan_barang():
    from decimal import Decimal, InvalidOperation
    from datetime import datetime
    from flask import session

    conn = None
    cur = None

    try:
        data = request.get_json(silent=True) or {}
        user_id = session.get("users_id")

        # Default Gudang Inventaris
        ruangan_id = 12

        if not user_id:
            return jsonify({
                "status": "error",
                "message": "Session user tidak ditemukan. Silakan login kembali."
            }), 401

        supplier_id = data.get("supplier_id")
        tanggal_masuk = data.get("tanggal_masuk")
        detail = data.get("detail") or []
        jenis_pph_id = data.get("jenis_pph_id")
        tarif_pph = Decimal(str(data.get("tarif_pph") or 0))

        if not supplier_id:
            return jsonify({
                "status": "error",
                "message": "Supplier wajib dipilih."
            }), 400

        if not tanggal_masuk:
            return jsonify({
                "status": "error",
                "message": "Tanggal masuk wajib diisi."
            }), 400

        if not detail:
            return jsonify({
                "status": "error",
                "message": "Detail penerimaan barang masih kosong."
            }), 400

        if tarif_pph < 0 or tarif_pph > 100:
            return jsonify({
                "status": "error",
                "message": "Tarif PPh tidak valid."
            }), 400

        tanggal_masuk = datetime.strptime(
            tanggal_masuk[:10], "%Y-%m-%d"
        ).date()

        # =================================================
        # KONEKSI DATABASE
        # =================================================
        conn = get_db()
        cur = conn.cursor()

        # =================================================
        # VALIDASI SUPPLIER
        # =================================================
        cur.execute("""
            SELECT supplier_id
            FROM supplier_mst
            WHERE supplier_id = %s
              AND status = TRUE
              AND supplier_inventaris = TRUE
        """, (supplier_id,))

        if not cur.fetchone():
            raise ValueError(
                "Supplier tidak ditemukan atau tidak aktif."
            )

        # =================================================
        # VALIDASI MASTER PPH
        # =================================================
        if jenis_pph_id:
            cur.execute("""
                SELECT pph_id, pph_tarif
                FROM pph_mst
                WHERE pph_id = %s
                  AND status = TRUE
            """, (jenis_pph_id,))

            pph = cur.fetchone()

            if not pph:
                raise ValueError(
                    "Jenis PPh tidak ditemukan atau tidak aktif."
                )

            tarif_master = Decimal(str(pph[1] or 0))

            if tarif_pph != tarif_master:
                raise ValueError(
                    "Tarif PPh tidak sesuai dengan master PPh."
                )
        else:
            tarif_pph = Decimal("0")

        # =================================================
        # INSERT HEADER
        # Nomor penerimaan dibuat oleh trigger PostgreSQL
        # =================================================
        cur.execute("""
            INSERT INTO inv_penerimaan_barang_trx (
                supplier_id,
                ruangan_id,
                nomor_faktur,
                tanggal_masuk,
                jenis_pph_id,
                tarif_pph,
                total_harga,
                total_diskon,
                total_ppn,
                total_pph,
                total_penerimaan,
                keterangan,
                users_id
            )
            VALUES (
                %s, %s, %s, %s, %s, %s,
                0, 0, 0, 0, 0, %s, %s
            )
            RETURNING inv_penerimaan_barang_id, nomor_penerimaan
        """, (
            supplier_id,
            ruangan_id,
            data.get("nomor_faktur"),
            tanggal_masuk,
            jenis_pph_id,
            tarif_pph,
            data.get("keterangan"),
            user_id
        ))

        header = cur.fetchone()
        penerimaan_id = header[0]
        nomor_penerimaan = header[1]

        # =================================================
        # INISIALISASI TOTAL
        # =================================================
        total_harga = Decimal("0")
        total_diskon = Decimal("0")
        total_ppn = Decimal("0")
        total_dpp = Decimal("0")
        total_subtotal = Decimal("0")

        # =================================================
        # INSERT DETAIL, BATCH DAN ASET
        # =================================================
        for index, d in enumerate(detail, start=1):

            barang_id = (
                d.get("inv_barang_id")
                or d.get("barang_id")
            )

            if not barang_id:
                raise ValueError(
                    f"Barang pada detail ke-{index} belum dipilih."
                )

            try:
                qty_besar = Decimal(
                    str(d.get("qty_besar") or 0)
                )
                harga_besar = Decimal(
                    str(d.get("harga_besar") or 0)
                )
                diskon_persen = Decimal(
                    str(d.get("diskon_persen") or 0)
                )
                ppn_persen = Decimal(
                    str(d.get("ppn_persen") or 0)
                )
            except InvalidOperation:
                raise ValueError(
                    f"Nilai angka pada detail ke-{index} tidak valid."
                )

            if qty_besar <= 0:
                raise ValueError(
                    f"Qty barang pada detail ke-{index} harus lebih dari 0."
                )

            if harga_besar < 0:
                raise ValueError(
                    f"Harga barang pada detail ke-{index} tidak valid."
                )

            if not (0 <= diskon_persen <= 100):
                raise ValueError(
                    f"Diskon pada detail ke-{index} tidak valid."
                )

            if not (0 <= ppn_persen <= 100):
                raise ValueError(
                    f"PPN pada detail ke-{index} tidak valid."
                )

            # ---------------------------------------------
            # AMBIL MASTER BARANG DAN KONFIGURASI ASET
            # ---------------------------------------------
            cur.execute("""
                SELECT
                    bm.inv_barang_id,
                    bm.satuan_besar_id,
                    bm.satuan_kecil_id,
                    bm.konversi_satuan,
                    bm.dapat_disusutkan,
                    bm.inv_barang_tipe_id,

                    bm.inv_barang_metode_penyusutan_id,
                    bm.inv_barang_umur_ekonomis_id,
                    bm.inv_barang_nilai_residu_id,

                    ue.umur_ekonomis_bulan,
                    nr.nilai_residu

                FROM inv_barang_mst bm

                LEFT JOIN inv_barang_umur_ekonomis_mst ue
                  ON ue.inv_barang_umur_ekonomis_id =
                     bm.inv_barang_umur_ekonomis_id
                 AND ue.status = TRUE

                LEFT JOIN inv_barang_nilai_residu_mst nr
                  ON nr.inv_barang_nilai_residu_id =
                     bm.inv_barang_nilai_residu_id
                 AND nr.status = TRUE

                LEFT JOIN inv_barang_metode_penyusutan_mst mp
                  ON mp.inv_barang_metode_penyusutan_id =
                     bm.inv_barang_metode_penyusutan_id
                 AND mp.status = TRUE

                WHERE bm.inv_barang_id = %s
                  AND bm.status = TRUE

                FOR SHARE OF bm
            """, (barang_id,))

            barang = cur.fetchone()

            if not barang:
                raise ValueError(
                    f"Barang pada detail ke-{index} tidak ditemukan atau tidak aktif."
                )

            satuan_besar_id = barang[1]
            satuan_kecil_id = barang[2]
            konversi = Decimal(str(barang[3] or 1))
            dapat_disusutkan = barang[4]
            barang_tipe_id = barang[5]

            metode_penyusutan_id = barang[6]
            umur_ekonomis_id = barang[7]
            nilai_residu_id = barang[8]

            umur_ekonomis_bulan = barang[9]
            nilai_residu = Decimal(
                str(barang[10] or 0)
            )

            if not satuan_besar_id or not satuan_kecil_id:
                raise ValueError(
                    f"Master satuan barang pada detail ke-{index} belum lengkap."
                )

            if konversi <= 0:
                raise ValueError(
                    f"Konversi satuan barang pada detail ke-{index} tidak valid."
                )

            # ---------------------------------------------
            # VALIDASI KONFIGURASI PENYUSUTAN ASET
            # ---------------------------------------------
            if barang_tipe_id == 1 and dapat_disusutkan:

                if not metode_penyusutan_id:
                    raise ValueError(
                        f"Metode penyusutan barang pada detail ke-{index} belum dikonfigurasi."
                    )

                if not umur_ekonomis_id or not umur_ekonomis_bulan:
                    raise ValueError(
                        f"Umur ekonomis barang pada detail ke-{index} belum dikonfigurasi."
                    )

                if not nilai_residu_id:
                    raise ValueError(
                        f"Nilai residu barang pada detail ke-{index} belum dikonfigurasi."
                    )

                if int(umur_ekonomis_bulan) <= 0:
                    raise ValueError(
                        f"Umur ekonomis barang pada detail ke-{index} tidak valid."
                    )

            # Barang yang tidak disusutkan tetap memiliki
            # snapshot konfigurasi sesuai master jika tersedia.
            if not dapat_disusutkan:
                nilai_residu = Decimal("0")

            # ---------------------------------------------
            # VALIDASI QTY ASET
            # Setiap unit fisik menghasilkan satu nomor aset
            # ---------------------------------------------
            if barang_tipe_id == 1:
                if qty_besar != qty_besar.to_integral_value():
                    raise ValueError(
                        f"Qty barang ASET pada detail ke-{index} harus berupa bilangan bulat."
                    )

            # ---------------------------------------------
            # KONVERSI QTY DAN HARGA
            # ---------------------------------------------
            qty_kecil = qty_besar * konversi
            harga_kecil = harga_besar / konversi

            # ---------------------------------------------
            # PERHITUNGAN DETAIL
            # ---------------------------------------------
            harga_total = qty_besar * harga_besar
            diskon_rp = (
                harga_total * diskon_persen / Decimal("100")
            )
            dpp = harga_total - diskon_rp
            ppn_rp = (
                dpp * ppn_persen / Decimal("100")
            )
            subtotal = dpp + ppn_rp

            total_harga += harga_total
            total_diskon += diskon_rp
            total_ppn += ppn_rp
            total_dpp += dpp
            total_subtotal += subtotal

            # ---------------------------------------------
            # INSERT DETAIL PENERIMAAN
            # ---------------------------------------------
            cur.execute("""
                INSERT INTO inv_penerimaan_barang_detail (
                    inv_penerimaan_barang_id,
                    inv_barang_id,
                    qty,
                    satuan_id,
                    harga,
                    qty_besar,
                    satuan_besar_id,
                    harga_besar,
                    qty_kecil,
                    satuan_kecil_id,
                    harga_kecil,
                    konversi_satuan,
                    diskon_persen,
                    diskon_rp,
                    ppn_persen,
                    ppn_rp,
                    subtotal
                )
                VALUES (
                    %s, %s,
                    %s, %s, %s,
                    %s, %s, %s,
                    %s, %s, %s, %s,
                    %s, %s, %s, %s, %s
                )
                RETURNING inv_penerimaan_barang_detail_id
            """, (
                penerimaan_id,
                barang_id,
                qty_kecil,
                satuan_kecil_id,
                harga_kecil,
                qty_besar,
                satuan_besar_id,
                harga_besar,
                qty_kecil,
                satuan_kecil_id,
                harga_kecil,
                konversi,
                diskon_persen,
                diskon_rp,
                ppn_persen,
                ppn_rp,
                subtotal
            ))

            detail_id = cur.fetchone()[0]

            # ---------------------------------------------
            # INSERT BATCH FIFO
            # ---------------------------------------------
            cur.execute("""
                INSERT INTO inv_barang_batch_stok (
                    inv_penerimaan_barang_detail_id,
                    inv_barang_id,
                    ruangan_id,
                    qty_masuk,
                    qty_sisa,
                    satuan_id,
                    harga_perolehan,
                    qty_masuk_besar,
                    satuan_besar_id,
                    harga_besar,
                    qty_masuk_kecil,
                    satuan_kecil_id,
                    harga_kecil,
                    konversi_satuan,
                    tanggal_masuk
                )
                VALUES (
                    %s, %s, %s,
                    %s, %s, %s, %s,
                    %s, %s, %s,
                    %s, %s, %s, %s,
                    %s
                )
                RETURNING inv_barang_batch_id
            """, (
                detail_id,
                barang_id,
                ruangan_id,
                qty_kecil,
                qty_kecil,
                satuan_kecil_id,
                harga_kecil,
                qty_besar,
                satuan_besar_id,
                harga_besar,
                qty_kecil,
                satuan_kecil_id,
                harga_kecil,
                konversi,
                tanggal_masuk
            ))

            batch_id = cur.fetchone()[0]

            # ---------------------------------------------
            # INSERT ASET
            # Satu unit fisik = satu record aset
            # Snapshot konfigurasi disimpan per unit
            # ---------------------------------------------
            if barang_tipe_id == 1:

                jumlah_aset = int(qty_besar)

                for nomor_unit in range(jumlah_aset):

                    cur.execute("""
                        INSERT INTO inv_aset_trx (
                            inv_barang_batch_id,
                            inv_barang_id,
                            tanggal_perolehan,
                            harga_perolehan,

                            inv_barang_metode_penyusutan_id,
                            umur_ekonomis_bulan,
                            nilai_residu
                        )
                        VALUES (
                            %s, %s, %s, %s,
                            %s, %s, %s
                        )
                    """, (
                        batch_id,
                        barang_id,
                        tanggal_masuk,
                        harga_besar,

                        metode_penyusutan_id,
                        umur_ekonomis_bulan,
                        nilai_residu
                    ))

        # =================================================
        # HITUNG PPH HEADER
        # =================================================
        total_pph = (
            total_dpp * tarif_pph / Decimal("100")
        )

        total_penerimaan = total_subtotal - total_pph

        # =================================================
        # UPDATE TOTAL HEADER
        # =================================================
        cur.execute("""
            UPDATE inv_penerimaan_barang_trx
            SET
                total_harga = %s,
                total_diskon = %s,
                total_ppn = %s,
                total_pph = %s,
                total_penerimaan = %s
            WHERE inv_penerimaan_barang_id = %s
        """, (
            total_harga,
            total_diskon,
            total_ppn,
            total_pph,
            total_penerimaan,
            penerimaan_id
        ))

        # =================================================
        # COMMIT TRANSAKSI
        # =================================================
        conn.commit()

        return jsonify({
            "status": "success",
            "message": "Penerimaan barang berhasil disimpan.",
            "data": {
                "inv_penerimaan_barang_id": penerimaan_id,
                "nomor_penerimaan": nomor_penerimaan,
                "total_harga": float(total_harga),
                "total_diskon": float(total_diskon),
                "total_ppn": float(total_ppn),
                "total_pph": float(total_pph),
                "total_penerimaan": float(total_penerimaan)
            }
        }), 200

    except Exception as e:

        if conn:
            conn.rollback()

        print("ERROR SAVE PENERIMAAN BARANG:", e)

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
# GET LIST PENERIMAAN BARANG + PEMBAYARAN SUPPLIER
# =====================================================
@penerimaan_barang_api.route("", methods=["GET"])
def list_penerimaan_barang():
    conn = get_db()
    cur = conn.cursor()

    try:
        # =============================================
        # PARAMETER FILTER
        # =============================================
        start = request.args.get("start")
        end = request.args.get("end")
        q = request.args.get("q")

        where = []
        params = []

        if start and end:
            where.append("p.tanggal_masuk BETWEEN %s AND %s")
            params.extend([start, end])

        if q:
            where.append("""
                (
                    p.nomor_penerimaan ILIKE %s
                    OR s.supplier_nama ILIKE %s
                    OR p.nomor_faktur ILIKE %s
                )
            """)
            params.extend([
                f"%{q}%",
                f"%{q}%",
                f"%{q}%"
            ])

        where_sql = ""
        if where:
            where_sql = "WHERE " + " AND ".join(where)

        # =============================================
        # QUERY LIST PENERIMAAN BARANG
        # =============================================
        sql = f"""
            SELECT
                p.inv_penerimaan_barang_id,
                p.nomor_penerimaan,
                p.tanggal_masuk,
                s.supplier_nama,
                p.nomor_faktur,

                p.total_harga,
                p.total_diskon,
                p.total_ppn,
                p.total_pph,
                p.total_penerimaan,

                u.username,

                COALESCE(pb.total_dibayarkan, 0) AS total_dibayarkan,

                GREATEST(
                    p.total_penerimaan
                    - COALESCE(pb.total_dibayarkan, 0),
                    0
                ) AS sisa_tagihan,

                CASE
                    WHEN COALESCE(pb.total_dibayarkan, 0) <= 0
                        THEN 'Belum Dibayar'

                    WHEN COALESCE(pb.total_dibayarkan, 0)
                         < p.total_penerimaan
                        THEN 'Belum Lunas'

                    ELSE 'Lunas'
                END AS status_pembayaran

            FROM inv_penerimaan_barang_trx p

            JOIN supplier_mst s
                ON s.supplier_id = p.supplier_id

            JOIN users_mst u
                ON u.users_id = p.users_id

            LEFT JOIN (
                SELECT
                    penerimaan_id,
                    SUM(total_dibayarkan) AS total_dibayarkan
                FROM keuangan_pembayaran_supplier_trx
                WHERE unit_penerimaan = 'INVENTARIS'
                GROUP BY penerimaan_id
            ) pb
                ON pb.penerimaan_id = p.inv_penerimaan_barang_id

            {where_sql}

            ORDER BY
                p.tanggal_masuk DESC,
                p.inv_penerimaan_barang_id DESC
        """

        cur.execute(sql, params)
        rows = cur.fetchall()

        data = []

        for r in rows:
            data.append({
                "inv_penerimaan_barang_id": r[0],
                "nomor_penerimaan": r[1],

                "tanggal_terima": (
                    r[2].strftime("%d-%m-%Y")
                    if r[2] else ""
                ),

                "supplier": r[3],
                "nomor_faktur": r[4] or "",

                "total_harga": float(r[5] or 0),
                "total_diskon": float(r[6] or 0),
                "total_ppn": float(r[7] or 0),
                "total_pph": float(r[8] or 0),
                "total_nilai": float(r[9] or 0),

                "user": r[10],

                "total_dibayarkan": float(r[11] or 0),
                "sisa_tagihan": float(r[12] or 0),
                "status_pembayaran": r[13]
            })

        return jsonify({
            "status": "success",
            "data": data
        }), 200

    except Exception as e:
        print("ERROR LIST PENERIMAAN BARANG:", e)

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()



# =========================================================
# API DETAIL PENERIMAAN BARANG
# =========================================================
@penerimaan_barang_api.route(
    "/<int:inv_penerimaan_barang_id>/detail",
    methods=["GET"]
)
def detail_penerimaan_barang(inv_penerimaan_barang_id):

    conn = get_db()
    cur = conn.cursor()

    try:
        # =================================================
        # 1. AMBIL HEADER PENERIMAAN
        # =================================================
        cur.execute("""
            SELECT
                p.inv_penerimaan_barang_id,
                p.nomor_penerimaan,
                p.supplier_id,
                s.supplier_kode,
                s.supplier_nama,
                s.supplier_alamat,
                s.supplier_no_telp,
                p.nomor_faktur,
                p.tanggal_masuk,
                p.jenis_pph_id,
                ph.pph_nama,
                p.tarif_pph,
                p.total_harga,
                p.total_diskon,
                p.total_ppn,
                p.total_pph,
                p.total_penerimaan,
                p.keterangan,
                p.users_id,
                u.username,
                p.create_time
            FROM inv_penerimaan_barang_trx p
            JOIN supplier_mst s
                ON s.supplier_id = p.supplier_id
            LEFT JOIN pph_mst ph
                ON ph.pph_id = p.jenis_pph_id
            JOIN users_mst u
                ON u.users_id = p.users_id
            WHERE p.inv_penerimaan_barang_id = %s
        """, (inv_penerimaan_barang_id,))

        h = cur.fetchone()

        if not h:
            return jsonify({
                "status": "error",
                "message": "Data penerimaan barang tidak ditemukan"
            }), 404

        header = {
            "inv_penerimaan_barang_id": h[0],
            "nomor_penerimaan": h[1],
            "supplier_id": h[2],
            "supplier_kode": h[3] or "",
            "supplier": h[4] or "",
            "supplier_alamat": h[5] or "",
            "supplier_no_telp": h[6] or "",
            "nomor_faktur": h[7] or "",
            "tanggal_masuk": (
                h[8].strftime("%d-%m-%Y")
                if h[8] else ""
            ),
            "jenis_pph_id": h[9],
            "jenis_pph": h[10] or "",
            "tarif_pph": float(h[11] or 0),
            "keterangan": h[17] or "",
            "users_id": h[18],
            "user": h[19] or "",
            "create_time": (
                h[20].strftime("%d-%m-%Y %H:%M:%S")
                if h[20] else ""
            )
        }

        # =================================================
        # 2. RINGKASAN KEUANGAN
        # =================================================
        summary = {
            "total_harga": float(h[12] or 0),
            "total_diskon": float(h[13] or 0),
            "total_ppn": float(h[14] or 0),
            "total_pph": float(h[15] or 0),
            "total_nilai": float(h[16] or 0)
        }

        # =================================================
        # 3. AMBIL DETAIL BARANG
        # =================================================
        cur.execute("""
            SELECT
                d.inv_penerimaan_barang_detail_id,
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

            ORDER BY d.inv_penerimaan_barang_detail_id
        """, (inv_penerimaan_barang_id,))

        rows = cur.fetchall()

        detail = []

        for i, r in enumerate(rows, start=1):
            detail.append({
                "no": i,
                "inv_penerimaan_barang_detail_id": r[0],
                "inv_barang_id": r[1],
                "kode_barang": r[2] or "",
                "nama_barang": r[3] or "",
                "inv_barang_tipe_id": r[4],
                "tipe": r[5] or "",

                "qty_besar": float(r[6] or 0),
                "satuan_besar_id": r[7],
                "satuan_besar": r[8] or "",
                "harga_besar": float(r[9] or 0),

                "qty_kecil": float(r[10] or 0),
                "satuan_kecil_id": r[11],
                "satuan_kecil": r[12] or "",
                "harga_kecil": float(r[13] or 0),

                "konversi_satuan": float(r[14] or 1),

                "qty": float(r[15] or 0),
                "satuan_id": r[16],
                "harga": float(r[17] or 0),

                "diskon_persen": float(r[18] or 0),
                "diskon_rp": float(r[19] or 0),
                "ppn_persen": float(r[20] or 0),
                "ppn_rp": float(r[21] or 0),
                "subtotal": float(r[22] or 0)
            })

        # =================================================
        # 4. RESPONSE
        # =================================================
        return jsonify({
            "status": "success",
            "header": header,
            "summary": summary,
            "data": detail
        })

    except Exception as e:
        print("ERROR DETAIL PENERIMAAN BARANG:", e)

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()



# =========================================================
# API VERIFIKASI STOK SEBELUM HAPUS PENERIMAAN BARANG
# =========================================================
@penerimaan_barang_api.route(
    "/<int:penerimaan_id>/verifikasi-hapus",
    methods=["GET"]
)
def verifikasi_hapus_penerimaan_barang(penerimaan_id):
    from decimal import Decimal

    conn = get_db()
    cur = conn.cursor()

    try:
        # =================================================
        # 1. AMBIL HEADER PENERIMAAN
        # =================================================
        cur.execute("""
            SELECT
                p.inv_penerimaan_barang_id,
                p.nomor_penerimaan,
                p.tanggal_masuk,
                p.supplier_id,
                s.supplier_nama,
                s.supplier_kode
            FROM inv_penerimaan_barang_trx p
            JOIN supplier_mst s
                ON s.supplier_id = p.supplier_id
            WHERE p.inv_penerimaan_barang_id = %s
        """, (penerimaan_id,))

        header = cur.fetchone()

        if not header:
            return jsonify({
                "status": "error",
                "message": "Data penerimaan barang tidak ditemukan."
            }), 404

        (
            penerimaan_id,
            nomor_penerimaan,
            tanggal_masuk,
            supplier_id,
            supplier_nama,
            supplier_kode
        ) = header

        # =================================================
        # 2. AMBIL DETAIL DAN BATCH STOK
        # =================================================
        cur.execute("""
            SELECT
                d.inv_penerimaan_barang_detail_id,
                d.inv_barang_id,
                b.kode_barang,
                b.nama_barang,
                b.inv_barang_tipe_id,
                d.qty_besar,
                d.satuan_besar_id,
                sb.nama_satuan AS satuan_besar,
                d.qty_kecil,
                d.satuan_kecil_id,
                sk.nama_satuan AS satuan_kecil,
                d.konversi_satuan,

                COALESCE(bs.jumlah_batch, 0) AS jumlah_batch,
                COALESCE(bs.qty_masuk, 0) AS qty_masuk,
                COALESCE(bs.qty_sisa, 0) AS qty_sisa,
                bs.nomor_batch

            FROM inv_penerimaan_barang_detail d

            JOIN inv_barang_mst b
                ON b.inv_barang_id = d.inv_barang_id

            LEFT JOIN inv_barang_satuan_mst sb
                ON sb.inv_barang_satuan_id = d.satuan_besar_id

            LEFT JOIN inv_barang_satuan_mst sk
                ON sk.inv_barang_satuan_id = d.satuan_kecil_id

            LEFT JOIN LATERAL (
                SELECT
                    COUNT(*) AS jumlah_batch,
                    SUM(bs.qty_masuk) AS qty_masuk,
                    SUM(bs.qty_sisa) AS qty_sisa,
                    STRING_AGG(bs.nomor_batch, ', ') AS nomor_batch
                FROM inv_barang_batch_stok bs
                WHERE bs.inv_penerimaan_barang_detail_id =
                    d.inv_penerimaan_barang_detail_id
                  AND bs.inv_penerimaan_barang_detail_id IS NOT NULL
            ) bs ON TRUE

            WHERE d.inv_penerimaan_barang_id = %s

            ORDER BY d.inv_penerimaan_barang_detail_id
        """, (penerimaan_id,))

        rows = cur.fetchall()

        if not rows:
            return jsonify({
                "status": "error",
                "message": "Detail penerimaan barang tidak ditemukan."
            }), 404

        # =================================================
        # 3. VERIFIKASI STOK BATCH
        # =================================================
        detail = []
        semua_sesuai = True

        for row in rows:
            (
                detail_id,
                barang_id,
                kode_barang,
                nama_barang,
                tipe_id,
                qty_besar,
                satuan_besar_id,
                satuan_besar,
                qty_kecil,
                satuan_kecil_id,
                satuan_kecil,
                konversi,
                jumlah_batch,
                qty_masuk,
                qty_sisa,
                nomor_batch
            ) = row

            qty_masuk_dec = Decimal(str(qty_masuk or 0))
            qty_sisa_dec = Decimal(str(qty_sisa or 0))

            # Batch harus ditemukan dan stok belum berkurang
            stok_sesuai = (
                jumlah_batch > 0
                and qty_masuk_dec == qty_sisa_dec
            )

            if not stok_sesuai:
                semua_sesuai = False

            detail.append({
                "inv_penerimaan_barang_detail_id": detail_id,
                "inv_barang_id": barang_id,
                "kode_barang": kode_barang,
                "nama_barang": nama_barang,
                "inv_barang_tipe_id": tipe_id,

                "nomor_batch": nomor_batch or "-",

                "qty_besar": float(qty_besar or 0),
                "satuan_besar": satuan_besar or "-",

                "qty_kecil": float(qty_kecil or 0),
                "satuan_kecil": satuan_kecil or "-",

                "konversi_satuan": float(konversi or 1),

                "jumlah_batch": jumlah_batch,
                "qty_masuk": float(qty_masuk_dec),
                "qty_sisa": float(qty_sisa_dec),

                "stok_sesuai": stok_sesuai,
                "sesuai": stok_sesuai
            })

        # =================================================
        # 4. RINGKASAN VERIFIKASI
        # =================================================
        total_sesuai = sum(
            1 for item in detail if item["sesuai"]
        )

        total_tidak_sesuai = sum(
            1 for item in detail if not item["sesuai"]
        )

        # =================================================
        # 5. RESPONSE
        # =================================================
        return jsonify({
            "status": "success",

            "inv_penerimaan_barang_id": penerimaan_id,
            "nomor_penerimaan": nomor_penerimaan,

            "tanggal_masuk": (
                tanggal_masuk.strftime("%d-%m-%Y")
                if tanggal_masuk else None
            ),

            "supplier_id": supplier_id,
            "supplier": supplier_nama,
            "supplier_kode": supplier_kode,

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
            "ERROR VERIFIKASI HAPUS PENERIMAAN BARANG:",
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
# API DELETE PENERIMAAN BARANG
# =========================================================
@penerimaan_barang_api.route(
    "/<int:penerimaan_id>/hapus",
    methods=["DELETE"]
)
def hapus_penerimaan_barang(penerimaan_id):
    conn = get_db()
    cur = conn.cursor()

    try:
        # =================================================
        # 1. LOCK HEADER
        # =================================================
        cur.execute("""
            SELECT
                inv_penerimaan_barang_id,
                nomor_penerimaan,
                tanggal_masuk
            FROM inv_penerimaan_barang_trx
            WHERE inv_penerimaan_barang_id = %s
            FOR UPDATE
        """, (penerimaan_id,))

        header = cur.fetchone()

        if not header:
            conn.rollback()
            return jsonify({
                "status": "error",
                "message": "Data penerimaan barang tidak ditemukan"
            }), 404

        (
            penerimaan_id,
            nomor_penerimaan,
            tanggal_masuk
        ) = header

        # =================================================
        # 2. LOCK DETAIL
        # =================================================
        cur.execute("""
            SELECT
                inv_penerimaan_barang_detail_id
            FROM inv_penerimaan_barang_detail
            WHERE inv_penerimaan_barang_id = %s
            FOR UPDATE
        """, (penerimaan_id,))

        details = cur.fetchall()

        if not details:
            conn.rollback()
            return jsonify({
                "status": "error",
                "message": "Detail penerimaan barang tidak ditemukan"
            }), 400

        detail_ids = [row[0] for row in details]

        # =================================================
        # 3. LOCK BATCH
        # =================================================
        cur.execute("""
            SELECT
                inv_barang_batch_id,
                inv_penerimaan_barang_detail_id,
                nomor_batch,
                qty_masuk,
                qty_sisa
            FROM inv_barang_batch_stok
            WHERE inv_penerimaan_barang_detail_id = ANY(%s)
            FOR UPDATE
        """, (detail_ids,))

        batches = cur.fetchall()

        if not batches:
            conn.rollback()
            return jsonify({
                "status": "error",
                "message": "Batch stok penerimaan tidak ditemukan"
            }), 400

        # =================================================
        # 4. VALIDASI STOK BATCH
        # =================================================
        for batch in batches:
            (
                batch_id,
                detail_id,
                nomor_batch,
                qty_masuk,
                qty_sisa
            ) = batch

            if qty_masuk != qty_sisa:
                conn.rollback()
                return jsonify({
                    "status": "error",
                    "message": (
                        f"Stok batch {nomor_batch} sudah digunakan "
                        "atau mengalami perubahan. "
                        "Penerimaan tidak dapat dihapus."
                    ),
                    "detail": {
                        "inv_barang_batch_id": batch_id,
                        "inv_penerimaan_barang_detail_id": detail_id,
                        "nomor_batch": nomor_batch,
                        "qty_masuk": float(qty_masuk or 0),
                        "qty_sisa": float(qty_sisa or 0)
                    }
                }), 400

        # =================================================
        # 5. HAPUS DATA ASET
        # =================================================
        batch_ids = [row[0] for row in batches]

        cur.execute("""
            DELETE FROM inv_aset_trx
            WHERE inv_barang_batch_id = ANY(%s)
        """, (batch_ids,))

        jumlah_aset_dihapus = cur.rowcount

        # =================================================
        # 6. HAPUS BATCH STOK
        # =================================================
        cur.execute("""
            DELETE FROM inv_barang_batch_stok
            WHERE inv_penerimaan_barang_detail_id = ANY(%s)
        """, (detail_ids,))

        jumlah_batch_dihapus = cur.rowcount

        # =================================================
        # 7. HAPUS DETAIL
        # =================================================
        cur.execute("""
            DELETE FROM inv_penerimaan_barang_detail
            WHERE inv_penerimaan_barang_id = %s
        """, (penerimaan_id,))

        jumlah_detail_dihapus = cur.rowcount

        # =================================================
        # 8. HAPUS HEADER
        # =================================================
        cur.execute("""
            DELETE FROM inv_penerimaan_barang_trx
            WHERE inv_penerimaan_barang_id = %s
        """, (penerimaan_id,))

        if cur.rowcount != 1:
            raise Exception("Gagal menghapus header penerimaan barang")

        # =================================================
        # 9. COMMIT
        # =================================================
        conn.commit()

        return jsonify({
            "status": "success",
            "message": "Penerimaan barang berhasil dihapus",
            "nomor_penerimaan": nomor_penerimaan,
            "jumlah_aset_dihapus": jumlah_aset_dihapus,
            "jumlah_batch_dihapus": jumlah_batch_dihapus,
            "jumlah_detail_dihapus": jumlah_detail_dihapus
        })

    except Exception as e:
        conn.rollback()
        print("ERROR HAPUS PENERIMAAN BARANG:", e)

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()
