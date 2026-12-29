from flask import Blueprint, jsonify, request, session
from extensions.db import get_db
import os
import json
import uuid

from datetime import datetime
from werkzeug.utils import secure_filename
from flask import current_app

bd_penerimaan_darah_api = Blueprint(
    "bd_penerimaan_darah_api",
    __name__,
    url_prefix="/api/bank-darah/penerimaan"
)


# =====================================================
# SEARCH SUPPLIER BANK DARAH
# =====================================================
@bd_penerimaan_darah_api.route("/supplier/search", methods=["GET"])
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
              AND supplier_bank_darah = TRUE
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

        print("ERROR SEARCH SUPPLIER BANK DARAH:", e)

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()

# =====================================================
# GET PETUGAS PENERIMA BERDASARKAN SESSION LOGIN
# =====================================================
@bd_penerimaan_darah_api.route("/petugas-login", methods=["GET"])
def get_petugas_login():

    if "users_id" not in session:
        return jsonify({
            "status": "error",
            "message": "Session login sudah berakhir"
        }), 401

    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT
                u.users_id,
                u.username,
                u.pegawai_id,
                p.nama_lengkap
            FROM users_mst u
            LEFT JOIN pegawai_mst p
                ON u.pegawai_id = p.pegawai_id
            WHERE u.users_id = %s
        """, (session["users_id"],))

        row = cur.fetchone()

        if not row:
            return jsonify({
                "status": "error",
                "message": "Data user tidak ditemukan"
            }), 404

        nama_petugas = row[3] or row[1]

        return jsonify({
            "status": "success",
            "users_id": row[0],
            "pegawai_id": row[2],
            "nama_petugas": nama_petugas
        })

    except Exception as e:
        print("ERROR GET PETUGAS BANK DARAH:", e)

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()


# =====================================================
# MASTER KOMPONEN DARAH
# =====================================================
@bd_penerimaan_darah_api.route("/master/komponen-darah", methods=["GET"])
def get_master_komponen_darah():

    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT
                bd_komponen_darah_id,
                kode_komponen,
                nama_komponen,
                nama_lain,
                keterangan
            FROM public.bd_komponen_darah_mst
            WHERE status = TRUE
            ORDER BY nama_komponen ASC
        """)

        rows = cur.fetchall()

        return jsonify([
            {
                "id": row[0],
                "kode": row[1],
                "nama": row[2],
                "nama_lain": row[3] or "",
                "keterangan": row[4] or ""
            }
            for row in rows
        ])

    except Exception as e:
        print("ERROR GET MASTER KOMPONEN DARAH:", e)

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()

# =====================================================
# MASTER KONDISI KANTONG DARAH
# =====================================================
@bd_penerimaan_darah_api.route(
    "/master/kondisi-kantong",
    methods=["GET"]
)
def get_master_kondisi_kantong():

    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT
                bd_kondisi_kantong_id,
                kode_kondisi,
                nama_kondisi,
                keterangan
            FROM public.bd_kondisi_kantong_mst
            WHERE status = TRUE
            ORDER BY nama_kondisi ASC
        """)

        rows = cur.fetchall()

        return jsonify([
            {
                "id": row[0],
                "kode": row[1],
                "nama": row[2],
                "keterangan": row[3] or ""
            }
            for row in rows
        ])

    except Exception as e:
        print("ERROR GET MASTER KONDISI KANTONG:", e)

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()

@bd_penerimaan_darah_api.route("/simpan", methods=["POST"])
def simpan_penerimaan_darah():

    conn = None
    cur = None
    file_tersimpan = []

    try:
        # =====================================================
        # VALIDASI SESSION
        # =====================================================

        users_id = session.get("users_id")

        if not users_id:
            return jsonify({
                "status": "error",
                "message": "Session login tidak ditemukan."
            }), 401

        # =====================================================
        # AMBIL DATA FORM
        # =====================================================

        payload = request.form.get("payload")

        if not payload:
            return jsonify({
                "status": "error",
                "message": "Data penerimaan tidak ditemukan."
            }), 400

        data = json.loads(payload)

        supplier_id = data.get("supplier_id")
        nomor_dokumen = (data.get("nomor_dokumen") or "").strip()
        tanggal_terima = data.get("tanggal_terima")
        petugas_pengirim = data.get("petugas_pengirim") or None
        keterangan = data.get("keterangan") or None
        ruangan_id = data.get("ruangan_id")
        detail = data.get("detail", [])

        if not supplier_id:
            raise ValueError("Supplier PMI / UTD wajib dipilih.")

        if not nomor_dokumen:
            raise ValueError("Nomor dokumen wajib diisi.")

        if not tanggal_terima:
            raise ValueError("Tanggal penerimaan wajib diisi.")

        if not ruangan_id:
            raise ValueError("Ruangan Bank Darah tidak ditemukan.")

        if not detail:
            raise ValueError("Minimal harus ada satu kantong darah.")

        ruangan_id = int(ruangan_id)
        supplier_id = int(supplier_id)

        # =====================================================
        # VALIDASI DETAIL
        # =====================================================

        for index, item in enumerate(detail, start=1):

            wajib = [
                item.get("nomor_kantong"),
                item.get("bd_komponen_darah_id"),
                item.get("golongan_darah"),
                item.get("rhesus"),
                item.get("volume_ml"),
                item.get("tanggal_koleksi"),
                item.get("tanggal_kedaluwarsa"),
                item.get("bd_kondisi_kantong_id")
            ]

            if any(value in (None, "") for value in wajib):
                raise ValueError(
                    f"Data kantong nomor {index} belum lengkap."
                )

            if float(item["volume_ml"]) <= 0:
                raise ValueError(
                    f"Volume kantong nomor {index} tidak valid."
                )

            if item["tanggal_kedaluwarsa"] <= item["tanggal_koleksi"]:
                raise ValueError(
                    f"Tanggal kedaluwarsa kantong nomor {index} tidak valid."
                )

            if item.get("hasil_verifikasi", "MENUNGGU") not in (
                "MENUNGGU", "SESUAI", "TIDAK_SESUAI"
            ):
                raise ValueError(
                    f"Hasil verifikasi kantong nomor {index} tidak valid."
                )

            if item.get("status_kantong", "KARANTINA") not in (
                "KARANTINA", "TERSEDIA", "DITOLAK"
            ):
                raise ValueError(
                    f"Status kantong nomor {index} tidak valid."
                )

        # =====================================================
        # KONEKSI DATABASE
        # =====================================================

        conn = get_db()
        cur = conn.cursor()

        # =====================================================
        # VALIDASI SUPPLIER BANK DARAH
        # =====================================================

        cur.execute("""
            SELECT supplier_id
            FROM supplier_mst
            WHERE supplier_id = %s
              AND status = TRUE
              AND supplier_bank_darah = TRUE
            FOR SHARE
        """, (supplier_id,))

        if not cur.fetchone():
            raise ValueError(
                "Supplier tidak valid atau bukan supplier Bank Darah."
            )

        # =====================================================
        # VALIDASI RUANGAN
        # =====================================================

        cur.execute("""
            SELECT ruangan_id
            FROM ruangan_mst
            WHERE ruangan_id = %s
            FOR SHARE
        """, (ruangan_id,))

        if not cur.fetchone():
            raise ValueError("Ruangan Bank Darah tidak ditemukan.")

        # =====================================================
        # GENERATE NOMOR PENERIMAAN
        # Format: BD-YYYYMMDD-0001
        # =====================================================

        tanggal_obj = datetime.fromisoformat(
            tanggal_terima.replace("Z", "")
        )

        tanggal_nomor = tanggal_obj.strftime("%Y%m%d")

        cur.execute("""
            SELECT pg_advisory_xact_lock(
                hashtext('BD_PENERIMAAN'),
                hashtext(%s)
            )
        """, (tanggal_nomor,))

        cur.execute("""
            SELECT COALESCE(
                MAX(RIGHT(nomor_penerimaan, 4)::INTEGER),
                0
            ) + 1
            FROM bd_penerimaan_darah_trx
            WHERE tanggal_terima::DATE = %s
        """, (tanggal_obj.date(),))

        nomor_urut = cur.fetchone()[0]

        nomor_penerimaan = (
            f"BD-{tanggal_nomor}-{nomor_urut:04d}"
        )

        # =====================================================
        # SIMPAN HEADER
        # =====================================================

        cur.execute("""
            INSERT INTO bd_penerimaan_darah_trx (
                nomor_penerimaan,
                supplier_id,
                nomor_dokumen,
                tanggal_terima,
                petugas_pengirim,
                users_id,
                ruangan_id,
                keterangan
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
            RETURNING bd_penerimaan_darah_id
        """, (
            nomor_penerimaan,
            supplier_id,
            nomor_dokumen,
            tanggal_obj,
            petugas_pengirim,
            users_id,
            ruangan_id,
            keterangan
        ))

        bd_penerimaan_darah_id = cur.fetchone()[0]

        # =====================================================
        # SIMPAN DETAIL DAN FIFO
        # =====================================================

        for item in detail:

            harga = float(item.get("harga_per_kantong") or 0)

            # ---------------------------------------------
            # INSERT DETAIL KANTONG
            # ---------------------------------------------

            cur.execute("""
                INSERT INTO bd_penerimaan_darah_detail (
                    bd_penerimaan_darah_id,
                    nomor_kantong,
                    bd_komponen_darah_id,
                    golongan_darah,
                    rhesus,
                    volume_ml,
                    tanggal_koleksi,
                    tanggal_kedaluwarsa,
                    bd_kondisi_kantong_id,
                    harga_per_kantong,
                    hasil_verifikasi,
                    status_kantong
                )
                VALUES (
                    %s, %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s, %s
                )
                RETURNING bd_penerimaan_darah_detail_id
            """, (
                bd_penerimaan_darah_id,
                item["nomor_kantong"],
                item["bd_komponen_darah_id"],
                item["golongan_darah"],
                item["rhesus"],
                item["volume_ml"],
                item["tanggal_koleksi"],
                item["tanggal_kedaluwarsa"],
                item["bd_kondisi_kantong_id"],
                harga,
                item.get("hasil_verifikasi", "MENUNGGU"),
                item.get("status_kantong", "KARANTINA")
            ))

            detail_id = cur.fetchone()[0]

            # ---------------------------------------------
            # INSERT BATCH FIFO
            # ---------------------------------------------

            cur.execute("""
                INSERT INTO bd_batch_kantong_stok (
                    bd_penerimaan_darah_detail_id,
                    volume_masuk_ml,
                    volume_sisa_ml,
                    harga_perolehan,
                    tanggal_masuk,
                    ruangan_id
                )
                VALUES (%s, %s, %s, %s, %s, %s)
            """, (
                detail_id,
                item["volume_ml"],
                item["volume_ml"],
                harga,
                tanggal_obj.date(),
                ruangan_id
            ))

        # =====================================================
        # SIMPAN LAMPIRAN
        # =====================================================

        daftar_file = request.files.getlist("lampiran")

        folder_lampiran = os.path.join(
            current_app.root_path,
            "static",
            "uploads",
            "bank_darah",
            "penerimaan"
        )

        os.makedirs(folder_lampiran, exist_ok=True)

        ekstensi_diizinkan = {
            "pdf", "xls", "xlsx", "doc", "docx",
            "jpg", "jpeg", "png"
        }

        for file in daftar_file:

            if not file or not file.filename:
                continue

            nama_asli = file.filename
            nama_aman = secure_filename(nama_asli)

            ekstensi = nama_aman.rsplit(".", 1)[-1].lower()

            if ekstensi not in ekstensi_diizinkan:
                raise ValueError(
                    f"Format lampiran {nama_asli} tidak diizinkan."
                )

            nama_simpan = f"{uuid.uuid4().hex}.{ekstensi}"

            path_fisik = os.path.join(
                folder_lampiran,
                nama_simpan
            )

            file.save(path_fisik)

            # Catat file untuk dihapus jika transaksi gagal
            file_tersimpan.append(path_fisik)

            path_database = (
                f"uploads/bank_darah/penerimaan/{nama_simpan}"
            )

            cur.execute("""
                INSERT INTO bd_penerimaan_darah_lampiran (
                    bd_penerimaan_darah_id,
                    nama_file_asli,
                    nama_file_simpan,
                    path_file,
                    mime_type,
                    ekstensi,
                    ukuran_byte,
                    users_id
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
            """, (
                bd_penerimaan_darah_id,
                nama_asli,
                nama_simpan,
                path_database,
                file.mimetype,
                ekstensi,
                os.path.getsize(path_fisik),
                users_id
            ))

        # =====================================================
        # COMMIT SEMUA DATA
        # =====================================================

        conn.commit()

        return jsonify({
            "status": "success",
            "message": "Penerimaan darah berhasil disimpan.",
            "data": {
                "bd_penerimaan_darah_id": bd_penerimaan_darah_id,
                "nomor_penerimaan": nomor_penerimaan,
                "jumlah_kantong": len(detail)
            }
        }), 200

    except ValueError as e:

        if conn:
            conn.rollback()

        for path in file_tersimpan:
            if os.path.exists(path):
                os.remove(path)

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 400

    except Exception as e:

        if conn:
            conn.rollback()

        for path in file_tersimpan:
            if os.path.exists(path):
                os.remove(path)

        current_app.logger.exception(
            "ERROR SIMPAN PENERIMAAN DARAH"
        )

        return jsonify({
            "status": "error",
            "message": "Gagal menyimpan penerimaan darah."
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()

# =====================================================
# GET LIST PENERIMAAN DARAH
# =====================================================

@bd_penerimaan_darah_api.route("/list", methods=["GET"])
def list_penerimaan_darah():

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        tanggal_awal = request.args.get("start")
        tanggal_akhir = request.args.get("end")
        keyword = request.args.get("q", "").strip()

        where = []
        params = []

        # =====================================================
        # FILTER TANGGAL
        # =====================================================

        if tanggal_awal:
            where.append("p.tanggal_terima::DATE >= %s")
            params.append(tanggal_awal)

        if tanggal_akhir:
            where.append("p.tanggal_terima::DATE <= %s")
            params.append(tanggal_akhir)

        # =====================================================
        # FILTER PENCARIAN
        # =====================================================

        if keyword:
            where.append("""
                (
                    p.nomor_penerimaan ILIKE %s
                    OR s.supplier_nama ILIKE %s
                    OR p.nomor_dokumen ILIKE %s
                    OR EXISTS (
                        SELECT 1
                        FROM bd_penerimaan_darah_detail d2
                        WHERE d2.bd_penerimaan_darah_id =
                              p.bd_penerimaan_darah_id
                          AND d2.nomor_kantong ILIKE %s
                    )
                )
            """)

            params.extend([
                f"%{keyword}%",
                f"%{keyword}%",
                f"%{keyword}%",
                f"%{keyword}%"
            ])

        where_sql = (
            "WHERE " + " AND ".join(where)
            if where else ""
        )

        # =====================================================
        # QUERY LIST PENERIMAAN DARAH
        # =====================================================

        sql = f"""
            SELECT
                p.bd_penerimaan_darah_id,
                p.nomor_penerimaan,
                p.tanggal_terima,
                s.supplier_nama,
                p.nomor_dokumen,

                COALESCE(d.jumlah_kantong, 0),
                COALESCE(d.total_volume, 0),
                COALESCE(d.total_biaya, 0),

                COALESCE(pg.nama_lengkap, u.username)
                    AS petugas_penerima,

                COALESCE(pb.total_dibayarkan, 0)
                    AS total_dibayarkan,

                GREATEST(
                    COALESCE(d.total_biaya, 0)
                    - COALESCE(pb.total_dibayarkan, 0),
                    0
                ) AS sisa_tagihan,

                CASE
                    WHEN COALESCE(pb.total_dibayarkan, 0) <= 0
                        THEN 'Belum Dibayar'

                    WHEN COALESCE(pb.total_dibayarkan, 0)
                         < COALESCE(d.total_biaya, 0)
                        THEN 'Belum Lunas'

                    ELSE 'Lunas'
                END AS status_pembayaran

            FROM bd_penerimaan_darah_trx p

            JOIN supplier_mst s
                ON s.supplier_id = p.supplier_id

            JOIN users_mst u
                ON u.users_id = p.users_id

            LEFT JOIN pegawai_mst pg
                ON pg.pegawai_id = u.pegawai_id

            LEFT JOIN (
                SELECT
                    bd_penerimaan_darah_id,
                    COUNT(*) AS jumlah_kantong,
                    SUM(volume_ml) AS total_volume,
                    SUM(harga_per_kantong) AS total_biaya

                FROM bd_penerimaan_darah_detail

                GROUP BY bd_penerimaan_darah_id
            ) d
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
                ON pb.penerimaan_id =
                   p.bd_penerimaan_darah_id

            {where_sql}

            ORDER BY
                p.tanggal_terima DESC,
                p.bd_penerimaan_darah_id DESC
        """

        cur.execute(sql, params)
        rows = cur.fetchall()

        # =====================================================
        # FORMAT RESPONSE
        # =====================================================

        data = []

        for r in rows:
            data.append({
                "id": r[0],
                "nomor_penerimaan": r[1],

                "tanggal_terima": (
                    r[2].strftime("%d-%m-%Y %H:%M")
                    if r[2] else ""
                ),

                "supplier": r[3],
                "nomor_dokumen": r[4] or "",

                "jumlah_kantong": int(r[5] or 0),
                "total_volume": float(r[6] or 0),
                "total_biaya": float(r[7] or 0),

                "petugas_penerima": r[8] or "",

                "total_dibayarkan": float(r[9] or 0),
                "sisa_tagihan": float(r[10] or 0),
                "status_pembayaran": r[11]
            })

        return jsonify({
            "status": "success",
            "data": data
        }), 200

    except Exception as e:

        current_app.logger.exception(
            "ERROR LIST PENERIMAAN DARAH"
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
# GET DETAIL PENERIMAAN DARAH
# =====================================================

@bd_penerimaan_darah_api.route(
    "/detail/<int:penerimaan_id>",
    methods=["GET"]
)
def detail_penerimaan_darah(penerimaan_id):

    conn = None
    cur = None

    try:
        if not session.get("users_id"):
            return jsonify({
                "status": "error",
                "message": "Session login tidak ditemukan."
            }), 401

        conn = get_db()
        cur = conn.cursor()

        # =============================================
        # HEADER PENERIMAAN
        # PETUGAS PENERIMA DARI TABEL PEGAWAI
        # NAMA RUANGAN DARI TABEL RUANGAN
        # =============================================

        cur.execute("""
            SELECT
                p.bd_penerimaan_darah_id,
                p.nomor_penerimaan,
                p.nomor_dokumen,
                p.tanggal_terima,
                p.petugas_pengirim,
                p.keterangan,
                r.ruangan_nama,
                s.supplier_nama,

                COALESCE(
                    NULLIF(pg.nama_lengkap, ''),
                    u.username
                ) AS nama_petugas_penerima

            FROM bd_penerimaan_darah_trx p

            JOIN supplier_mst s
                ON s.supplier_id = p.supplier_id

            JOIN users_mst u
                ON u.users_id = p.users_id

            LEFT JOIN pegawai_mst pg
                ON pg.pegawai_id = u.pegawai_id

            LEFT JOIN ruangan_mst r
                ON r.ruangan_id = p.ruangan_id

            WHERE p.bd_penerimaan_darah_id = %s
        """, (penerimaan_id,))

        header = cur.fetchone()

        if not header:
            return jsonify({
                "status": "error",
                "message": "Data penerimaan darah tidak ditemukan."
            }), 404

        # =============================================
        # DETAIL KANTONG DARAH
        # =============================================

        cur.execute("""
            SELECT
                d.bd_penerimaan_darah_detail_id,
                d.nomor_kantong,
                d.bd_komponen_darah_id,
                d.golongan_darah,
                d.rhesus,
                d.volume_ml,
                d.tanggal_koleksi,
                d.tanggal_kedaluwarsa,
                d.bd_kondisi_kantong_id,
                d.harga_per_kantong,
                d.hasil_verifikasi,
                d.status_kantong

            FROM bd_penerimaan_darah_detail d

            WHERE d.bd_penerimaan_darah_id = %s

            ORDER BY d.bd_penerimaan_darah_detail_id
        """, (penerimaan_id,))

        detail_rows = cur.fetchall()

        detail = []

        for r in detail_rows:
            detail.append({
                "id": r[0],
                "nomor_kantong": r[1],
                "komponen_darah_id": r[2],
                "golongan_darah": r[3],
                "rhesus": r[4],
                "volume_ml": float(r[5] or 0),
                "tanggal_koleksi": (
                    r[6].strftime("%d-%m-%Y") if r[6] else ""
                ),
                "tanggal_kedaluwarsa": (
                    r[7].strftime("%d-%m-%Y") if r[7] else ""
                ),
                "kondisi_kantong_id": r[8],
                "harga_per_kantong": float(r[9] or 0),
                "hasil_verifikasi": r[10],
                "status_kantong": r[11]
            })

        # =============================================
        # RINGKASAN PENERIMAAN
        # =============================================

        cur.execute("""
            SELECT
                COUNT(*),
                COALESCE(SUM(volume_ml), 0),
                COALESCE(SUM(harga_per_kantong), 0)

            FROM bd_penerimaan_darah_detail

            WHERE bd_penerimaan_darah_id = %s
        """, (penerimaan_id,))

        summary_row = cur.fetchone()

        summary = {
            "jumlah_kantong": int(summary_row[0] or 0),
            "total_volume": float(summary_row[1] or 0),
            "total_biaya": float(summary_row[2] or 0)
        }

        # =============================================
        # LAMPIRAN
        # =============================================

        cur.execute("""
            SELECT
                nama_file_asli,
                path_file,
                mime_type,
                ukuran_byte

            FROM bd_penerimaan_darah_lampiran

            WHERE bd_penerimaan_darah_id = %s

            ORDER BY bd_penerimaan_darah_lampiran_id
        """, (penerimaan_id,))

        lampiran_rows = cur.fetchall()

        lampiran = []

        for r in lampiran_rows:
            lampiran.append({
                "nama_file": r[0],
                "path_file": r[1],
                "mime_type": r[2],
                "ukuran_byte": int(r[3] or 0)
            })

        # =============================================
        # RESPONSE
        # =============================================

        return jsonify({
            "status": "success",

            "header": {
                "id": header[0],
                "nomor_penerimaan": header[1],
                "nomor_dokumen": header[2] or "",
                "tanggal_terima": (
                    header[3].strftime("%d-%m-%Y %H:%M")
                    if header[3] else ""
                ),
                "petugas_pengirim": header[4] or "-",
                "keterangan": header[5] or "-",
                "ruangan": header[6] or "-",
                "supplier": header[7],
                "user": header[8] or "-"
            },

            "summary": summary,
            "data": detail,
            "lampiran": lampiran

        }), 200

    except Exception as e:

        current_app.logger.exception(
            "ERROR DETAIL PENERIMAAN DARAH"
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

from decimal import Decimal


# =========================================================
# API VERIFIKASI STOK SEBELUM HAPUS PENERIMAAN DARAH
# =========================================================

@bd_penerimaan_darah_api.route(
    "/<int:penerimaan_id>/verifikasi-hapus",
    methods=["GET"]
)
def verifikasi_hapus_penerimaan_darah(penerimaan_id):

    conn = None
    cur = None

    try:
        if not session.get("users_id"):
            return jsonify({
                "status": "error",
                "message": "Session login tidak ditemukan."
            }), 401

        conn = get_db()
        cur = conn.cursor()

        # =====================================================
        # 1. AMBIL HEADER PENERIMAAN
        # =====================================================

        cur.execute("""
            SELECT
                bd_penerimaan_darah_id,
                nomor_penerimaan,
                tanggal_terima
            FROM bd_penerimaan_darah_trx
            WHERE bd_penerimaan_darah_id = %s
        """, (penerimaan_id,))

        header = cur.fetchone()

        if not header:
            return jsonify({
                "status": "error",
                "message": "Data penerimaan darah tidak ditemukan."
            }), 404

        (
            penerimaan_id,
            nomor_penerimaan,
            tanggal_terima
        ) = header

        # =====================================================
        # 2. CEK PEMBAYARAN
        # =====================================================

        cur.execute("""
            SELECT
                COALESCE(SUM(total_dibayarkan), 0)
            FROM keuangan_pembayaran_supplier_trx
            WHERE penerimaan_id = %s
              AND unit_penerimaan = 'BANK_DARAH'
        """, (penerimaan_id,))

        pembayaran = cur.fetchone()
        total_dibayarkan = Decimal(
            str(pembayaran[0] or 0)
        )

        pembayaran_sesuai = total_dibayarkan == 0

        # =====================================================
        # 3. AMBIL DETAIL DAN BATCH STOK KANTONG
        # =====================================================

        cur.execute("""
            SELECT
                d.bd_penerimaan_darah_detail_id,
                d.nomor_kantong,
                d.volume_ml,

                COALESCE(bs.jumlah_batch, 0) AS jumlah_batch,
                COALESCE(bs.volume_masuk_ml, 0) AS volume_masuk_ml,
                COALESCE(bs.volume_sisa_ml, 0) AS volume_sisa_ml

            FROM bd_penerimaan_darah_detail d

            LEFT JOIN LATERAL (
                SELECT
                    COUNT(*) AS jumlah_batch,
                    SUM(b.volume_masuk_ml) AS volume_masuk_ml,
                    SUM(b.volume_sisa_ml) AS volume_sisa_ml
                FROM bd_batch_kantong_stok b
                WHERE b.bd_penerimaan_darah_detail_id =
                    d.bd_penerimaan_darah_detail_id
            ) bs ON TRUE

            WHERE d.bd_penerimaan_darah_id = %s

            ORDER BY d.bd_penerimaan_darah_detail_id
        """, (penerimaan_id,))

        rows = cur.fetchall()

        if not rows:
            return jsonify({
                "status": "error",
                "message": "Detail kantong darah tidak ditemukan."
            }), 404

        # =====================================================
        # 4. VERIFIKASI STOK
        # =====================================================

        detail = []
        semua_sesuai = True

        for row in rows:

            (
                detail_id,
                nomor_kantong,
                volume_ml,
                jumlah_batch,
                volume_masuk,
                volume_sisa
            ) = row

            volume_masuk = Decimal(str(volume_masuk or 0))
            volume_sisa = Decimal(str(volume_sisa or 0))
            volume_detail = Decimal(str(volume_ml or 0))

            stok_sesuai = (
                jumlah_batch == 1
                and volume_masuk == volume_sisa
                and volume_masuk == volume_detail
            )

            if not stok_sesuai:
                semua_sesuai = False

            detail.append({
                "bd_penerimaan_darah_detail_id": detail_id,
                "nomor_kantong": nomor_kantong,
                "volume_ml": float(volume_detail),
                "volume_masuk_ml": float(volume_masuk),
                "volume_sisa_ml": float(volume_sisa),
                "jumlah_batch": jumlah_batch,
                "stok_sesuai": stok_sesuai
            })

        # =====================================================
        # 5. RINGKASAN VERIFIKASI
        # =====================================================

        total_sesuai = sum(
            1 for item in detail if item["stok_sesuai"]
        )

        total_tidak_sesuai = sum(
            1 for item in detail if not item["stok_sesuai"]
        )

        boleh_hapus = (
            semua_sesuai
            and pembayaran_sesuai
        )

        # =====================================================
        # 6. RESPONSE
        # =====================================================

        return jsonify({
            "status": "success",

            "bd_penerimaan_darah_id": penerimaan_id,
            "nomor_penerimaan": nomor_penerimaan,

            "tanggal_terima": (
                tanggal_terima.strftime("%d-%m-%Y %H:%M")
                if tanggal_terima else None
            ),

            "total_dibayarkan": float(total_dibayarkan),
            "pembayaran_sesuai": pembayaran_sesuai,

            "semua_sesuai": semua_sesuai,
            "boleh_hapus": boleh_hapus,

            "total_detail": len(detail),
            "total_sesuai": total_sesuai,
            "total_tidak_sesuai": total_tidak_sesuai,

            "detail": detail
        }), 200

    except Exception as e:

        if conn:
            conn.rollback()

        current_app.logger.exception(
            "ERROR VERIFIKASI HAPUS PENERIMAAN DARAH"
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
# API DELETE PENERIMAAN DARAH
# ============================================================


@bd_penerimaan_darah_api.route(
    "/<int:penerimaan_id>/hapus",
    methods=["DELETE"]
)
def hapus_penerimaan_darah(penerimaan_id):

    conn = None
    cur = None
    file_lampiran_dihapus = []

    try:
        if not session.get("users_id"):
            return jsonify({
                "status": "error",
                "message": "Session login tidak ditemukan."
            }), 401

        conn = get_db()
        cur = conn.cursor()

        # =====================================================
        # 1. LOCK HEADER PENERIMAAN
        # =====================================================

        cur.execute("""
            SELECT
                bd_penerimaan_darah_id,
                nomor_penerimaan,
                tanggal_terima
            FROM bd_penerimaan_darah_trx
            WHERE bd_penerimaan_darah_id = %s
            FOR UPDATE
        """, (penerimaan_id,))

        header = cur.fetchone()

        if not header:
            conn.rollback()
            return jsonify({
                "status": "error",
                "message": "Data penerimaan darah tidak ditemukan."
            }), 404

        (
            penerimaan_id,
            nomor_penerimaan,
            tanggal_terima
        ) = header

        # =====================================================
        # 2. VALIDASI PEMBAYARAN
        # =====================================================

        cur.execute("""
            SELECT COALESCE(SUM(total_dibayarkan), 0)
            FROM keuangan_pembayaran_supplier_trx
            WHERE penerimaan_id = %s
              AND unit_penerimaan = 'BANK_DARAH'
        """, (penerimaan_id,))

        pembayaran = cur.fetchone()
        total_dibayarkan = float(pembayaran[0] or 0)

        if total_dibayarkan > 0:
            conn.rollback()
            return jsonify({
                "status": "error",
                "message": (
                    f"Penerimaan {nomor_penerimaan} sudah memiliki "
                    "pembayaran. Penerimaan tidak dapat dihapus."
                ),
                "total_dibayarkan": total_dibayarkan
            }), 400

        # =====================================================
        # 3. LOCK DETAIL KANTONG DARAH
        # =====================================================

        cur.execute("""
            SELECT
                bd_penerimaan_darah_detail_id,
                nomor_kantong
            FROM bd_penerimaan_darah_detail
            WHERE bd_penerimaan_darah_id = %s
            FOR UPDATE
        """, (penerimaan_id,))

        details = cur.fetchall()

        if not details:
            conn.rollback()
            return jsonify({
                "status": "error",
                "message": "Detail kantong darah tidak ditemukan."
            }), 400

        detail_ids = [row[0] for row in details]

        # =====================================================
        # 4. LOCK BATCH STOK KANTONG DARAH
        # =====================================================

        cur.execute("""
            SELECT
                bd_penerimaan_darah_detail_id,
                volume_masuk_ml,
                volume_sisa_ml
            FROM bd_batch_kantong_stok
            WHERE bd_penerimaan_darah_detail_id = ANY(%s)
            FOR UPDATE
        """, (detail_ids,))

        batches = cur.fetchall()

        if len(batches) != len(detail_ids):
            conn.rollback()
            return jsonify({
                "status": "error",
                "message": (
                    "Data batch stok kantong darah tidak lengkap. "
                    "Penerimaan tidak dapat dihapus."
                )
            }), 400

        # =====================================================
        # 5. VALIDASI VOLUME STOK
        # =====================================================

        detail_batch = {
            row[0]: row
            for row in batches
        }

        for detail_id, nomor_kantong in details:

            batch = detail_batch.get(detail_id)

            if not batch:
                conn.rollback()
                return jsonify({
                    "status": "error",
                    "message": (
                        f"Batch kantong {nomor_kantong} tidak ditemukan."
                    )
                }), 400

            volume_masuk = float(batch[1] or 0)
            volume_sisa = float(batch[2] or 0)

            if volume_masuk != volume_sisa:
                conn.rollback()
                return jsonify({
                    "status": "error",
                    "message": (
                        f"Kantong darah {nomor_kantong} sudah "
                        "digunakan atau volumenya telah berubah. "
                        "Penerimaan tidak dapat dihapus."
                    ),
                    "detail": {
                        "nomor_kantong": nomor_kantong,
                        "volume_masuk_ml": volume_masuk,
                        "volume_sisa_ml": volume_sisa
                    }
                }), 400

        # =====================================================
        # 6. AMBIL PATH LAMPIRAN JIKA ADA
        # =====================================================

        cur.execute("""
            SELECT path_file
            FROM bd_penerimaan_darah_lampiran
            WHERE bd_penerimaan_darah_id = %s
        """, (penerimaan_id,))

        lampiran_rows = cur.fetchall()

        file_lampiran_dihapus = [
            row[0] for row in lampiran_rows if row[0]
        ]

        # =====================================================
        # 7. HAPUS RECORD LAMPIRAN DATABASE
        # =====================================================

        cur.execute("""
            DELETE FROM bd_penerimaan_darah_lampiran
            WHERE bd_penerimaan_darah_id = %s
        """, (penerimaan_id,))

        jumlah_lampiran_dihapus = cur.rowcount

        # =====================================================
        # 8. HAPUS BATCH STOK
        # =====================================================

        cur.execute("""
            DELETE FROM bd_batch_kantong_stok
            WHERE bd_penerimaan_darah_detail_id = ANY(%s)
        """, (detail_ids,))

        jumlah_batch_dihapus = cur.rowcount

        # =====================================================
        # 9. HAPUS DETAIL KANTONG DARAH
        # =====================================================

        cur.execute("""
            DELETE FROM bd_penerimaan_darah_detail
            WHERE bd_penerimaan_darah_id = %s
        """, (penerimaan_id,))

        jumlah_detail_dihapus = cur.rowcount

        # =====================================================
        # 10. HAPUS HEADER PENERIMAAN
        # =====================================================

        cur.execute("""
            DELETE FROM bd_penerimaan_darah_trx
            WHERE bd_penerimaan_darah_id = %s
        """, (penerimaan_id,))

        if cur.rowcount != 1:
            raise Exception(
                "Gagal menghapus header penerimaan darah."
            )

        # =====================================================
        # 11. COMMIT DATABASE
        # =====================================================

        conn.commit()

        # =====================================================
        # 12. HAPUS FILE FISIK JIKA ADA LAMPIRAN
        # =====================================================

        jumlah_file_fisik_dihapus = 0
        jumlah_file_tidak_ditemukan = 0

        if file_lampiran_dihapus:

            folder_upload = os.path.realpath(
                os.path.join(
                    current_app.root_path,
                    "static",
                    "uploads",
                    "bank_darah",
                    "penerimaan"
                )
            )

            for path_file in file_lampiran_dihapus:

                try:
                    path_normal = str(path_file).replace(
                        "\\", "/"
                    ).lstrip("/")
            
                    prefix = "uploads/bank_darah/penerimaan/"
            
                    if not path_normal.startswith(prefix):
                        current_app.logger.warning(
                            "Path lampiran di luar folder Bank Darah: %s",
                            path_file
                        )
                        continue
                    
                    absolute_path = os.path.realpath(
                        os.path.join(
                            current_app.root_path,
                            "static",
                            path_normal
                        )
                    )
            
                    if os.path.commonpath([
                        folder_upload,
                        absolute_path
                    ]) != folder_upload:
                        current_app.logger.warning(
                            "Path file tidak diizinkan: %s",
                            path_file
                        )
                        continue
                    
                    if os.path.isfile(absolute_path):
                        os.remove(absolute_path)
                        jumlah_file_fisik_dihapus += 1
            
                        current_app.logger.info(
                            "File lampiran berhasil dihapus: %s",
                            absolute_path
                        )
                    else:
                        jumlah_file_tidak_ditemukan += 1
            
                except Exception:
                    current_app.logger.exception(
                        "Gagal menghapus file lampiran: %s",
                        path_file
                    )

        # =====================================================
        # 13. RESPONSE SUKSES
        # =====================================================

        return jsonify({
            "status": "success",
            "message": "Penerimaan darah berhasil dihapus.",
            "nomor_penerimaan": nomor_penerimaan,
            "jumlah_detail_dihapus": jumlah_detail_dihapus,
            "jumlah_batch_dihapus": jumlah_batch_dihapus,
            "jumlah_lampiran_dihapus": jumlah_lampiran_dihapus,
            "jumlah_file_fisik_dihapus": jumlah_file_fisik_dihapus,
            "jumlah_file_tidak_ditemukan": jumlah_file_tidak_ditemukan
        }), 200

    except Exception as e:

        if conn:
            conn.rollback()

        current_app.logger.exception(
            "ERROR HAPUS PENERIMAAN DARAH"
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
