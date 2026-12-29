from datetime import date, datetime
from decimal import Decimal

from flask import Blueprint, jsonify, request, session, current_app
from extensions.db import get_db
import os
import uuid
from werkzeug.utils import secure_filename


# =========================================================
# BLUEPRINT
# =========================================================
inv_kondisi_aset_api = Blueprint(
    "inv_kondisi_aset_api",
    __name__,
    url_prefix="/api/inventaris/kondisi_aset"
)


# =========================================================
# HELPER
# =========================================================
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


def _response_error(message, status_code=400, detail=None):
    result = {
        "status": "error",
        "message": message
    }
    if detail is not None:
        result["detail"] = str(detail)
    return jsonify(result), status_code


def _valid_date(value, field_name):
    if not value:
        return None
    try:
        return datetime.strptime(value, "%Y-%m-%d").date()
    except (TypeError, ValueError):
        raise ValueError(
            f"Format {field_name} harus YYYY-MM-DD."
        )


def _get_current_location_sql():
    """
    Lokasi aset saat ini mengikuti batch stok.
    Struktur mengikuti pola pada inv_laporan_aset_api.py.
    """
    return """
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


def _get_latest_condition_sql():
    """
    Mengambil status kondisi terakhir untuk setiap aset.
    Jika tidak ada riwayat, status dianggap AKTIF/NORMAL.
    """
    return """
        LEFT JOIN LATERAL (
            SELECT
                kt.inv_aset_kondisi_id,
                kt.inv_status_kondisi_id,
                kt.ruangan_id AS ruangan_kondisi_id,
                kt.tanggal_status,
                kt.keterangan,
                kt.users_id,
                kt.create_time,
                sm.kode_kondisi,
                sm.nama_kondisi
            FROM inv_aset_kondisi_trx kt
            JOIN inv_status_kondisi_mst sm
              ON sm.inv_status_kondisi_id =
                 kt.inv_status_kondisi_id
            WHERE kt.inv_aset_id = a.inv_aset_id
            ORDER BY
                kt.tanggal_status DESC,
                kt.create_time DESC,
                kt.inv_aset_kondisi_id DESC
            LIMIT 1
        ) kondisi ON TRUE
    """


# =========================================================
# MASTER STATUS KONDISI
# GET /api/inventaris/kondisi_aset/status/list
# =========================================================
@inv_kondisi_aset_api.route("/status/list", methods=["GET"])
def list_status_kondisi_aset():
    conn = cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                inv_status_kondisi_id,
                kode_kondisi,
                nama_kondisi,
                keterangan
            FROM inv_status_kondisi_mst
            WHERE status = TRUE
            ORDER BY
                CASE kode_kondisi
                    WHEN 'RUSAK_RINGAN' THEN 1
                    WHEN 'RUSAK_BERAT' THEN 2
                    WHEN 'DIHAPUSKAN' THEN 3
                    ELSE 99
                END,
                nama_kondisi
        """)

        rows = cur.fetchall()
        data = _rows_to_dict(cur, rows)

        return jsonify({
            "status": "success",
            "total": len(data),
            "data": data
        }), 200

    except Exception as e:
        print("ERROR LIST STATUS KONDISI ASET:", e)
        return _response_error(
            "Gagal mengambil master status kondisi aset.",
            500
        )

    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()


# =========================================================
# FILTER RUANGAN
# GET /api/inventaris/kondisi_aset/ruangan/list
# =========================================================
@inv_kondisi_aset_api.route("/ruangan/list", methods=["GET"])
def list_ruangan_kondisi_aset():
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
                    JOIN inv_barang_mst bm
                      ON bm.inv_barang_id = a.inv_barang_id
                    WHERE bm.inv_barang_tipe_id = 1
                      AND a.inv_barang_batch_id =
                          bs.inv_barang_batch_id
              )
            ORDER BY r.ruangan_nama ASC
        """)

        rows = cur.fetchall()
        data = _rows_to_dict(cur, rows)

        return jsonify({
            "status": "success",
            "total": len(data),
            "data": data
        }), 200

    except Exception as e:
        print("ERROR LIST RUANGAN KONDISI ASET:", e)
        return _response_error(
            "Gagal mengambil daftar ruangan.",
            500
        )

    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()


# =========================================================
# PENCARIAN ASET
# GET /api/inventaris/kondisi_aset/aset/list?q=
# =========================================================
@inv_kondisi_aset_api.route("/aset/list", methods=["GET"])
def list_aset_kondisi():
    conn = cur = None

    try:
        keyword = request.args.get("q", "").strip()
        ruangan_id = request.args.get("ruangan_id", type=int)

        conn = get_db()
        cur = conn.cursor()

        where = ["bm.inv_barang_tipe_id = 1"]
        params = []

        if keyword:
            where.append("""
                (
                    COALESCE(
                        to_jsonb(a)->>'nomor_aset', ''
                    ) ILIKE %s
                    OR COALESCE(bm.kode_barang, '') ILIKE %s
                    OR COALESCE(bm.nama_barang, '') ILIKE %s
                )
            """)
            like = f"%{keyword}%"
            params.extend([like, like, like])

        if ruangan_id:
            where.append("lokasi.ruangan_id = %s")
            params.append(ruangan_id)

        where_sql = " AND ".join(where)

        cur.execute(f"""
            SELECT
                a.inv_aset_id,
                COALESCE(
                    to_jsonb(a)->>'nomor_aset',
                    a.inv_aset_id::text
                ) AS nomor_aset,
                a.inv_barang_id,
                bm.kode_barang,
                bm.nama_barang,
                lokasi.ruangan_id,
                r.ruangan_nama,
                kondisi.inv_aset_kondisi_id,
                kondisi.inv_status_kondisi_id,
                COALESCE(
                    kondisi.kode_kondisi,
                    'NORMAL'
                ) AS kode_kondisi,
                COALESCE(
                    kondisi.nama_kondisi,
                    'Aktif / Normal'
                ) AS nama_kondisi,
                kondisi.tanggal_status
            FROM inv_aset_trx a
            JOIN inv_barang_mst bm
              ON bm.inv_barang_id = a.inv_barang_id

            {_get_current_location_sql()}
            {_get_latest_condition_sql()}

            WHERE {where_sql}
            ORDER BY
                bm.nama_barang ASC,
                a.inv_aset_id DESC
            LIMIT 100
        """, tuple(params))

        rows = cur.fetchall()
        data = _rows_to_dict(cur, rows)

        return jsonify({
            "status": "success",
            "total": len(data),
            "data": data
        }), 200

    except Exception as e:
        print("ERROR LIST ASET KONDISI:", e)
        return _response_error(
            "Gagal mengambil daftar aset.",
            500,
            e
        )

    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()


# =========================================================
# DAFTAR KONDISI ASET
# GET /api/inventaris/kondisi_aset/list
#
# Parameter:
#   q              : nomor aset / kode barang / nama barang
#   ruangan_id     : filter lokasi aset saat ini
#   status         : NORMAL / RUSAK_RINGAN / RUSAK_BERAT / DIHAPUSKAN
#   tanggal_awal   : filter tanggal perubahan status
#   tanggal_akhir  : filter tanggal perubahan status
#   page           : default 1
#   per_page       : default 50, maksimal 200
# =========================================================

@inv_kondisi_aset_api.route("/list", methods=["GET"])
def list_kondisi_aset():
    conn = cur = None

    try:
        keyword = request.args.get("q", "").strip()
        ruangan_id = request.args.get("ruangan_id", type=int)
        status_filter = request.args.get("status", "").strip().upper()

        tanggal_awal = _valid_date(
            request.args.get("tanggal_awal", "").strip(),
            "tanggal_awal"
        )
        tanggal_akhir = _valid_date(
            request.args.get("tanggal_akhir", "").strip(),
            "tanggal_akhir"
        )

        page = request.args.get("page", default=1, type=int)
        per_page = request.args.get("per_page", default=50, type=int)

        if page < 1:
            return _response_error("Parameter page minimal 1.")

        if per_page < 1:
            return _response_error("Parameter per_page minimal 1.")

        per_page = min(per_page, 200)

        if tanggal_awal and tanggal_akhir and tanggal_awal > tanggal_akhir:
            return _response_error(
                "Tanggal awal tidak boleh melebihi tanggal akhir."
            )

        allowed_status = {
            "",
            "NORMAL",
            "RUSAK_RINGAN",
            "RUSAK_BERAT",
            "DIHAPUSKAN"
        }

        if status_filter not in allowed_status:
            return _response_error(
                "Filter status kondisi tidak valid."
            )

        where = ["bm.inv_barang_tipe_id = 1"]
        params = []

        if keyword:
            where.append("""
                (
                    COALESCE(
                        to_jsonb(a)->>'nomor_aset', ''
                    ) ILIKE %s
                    OR COALESCE(bm.kode_barang, '') ILIKE %s
                    OR COALESCE(bm.nama_barang, '') ILIKE %s
                )
            """)
            like = f"%{keyword}%"
            params.extend([like, like, like])

        if ruangan_id:
            where.append("lokasi.ruangan_id = %s")
            params.append(ruangan_id)

        if status_filter == "NORMAL":
            where.append("kondisi.inv_aset_kondisi_id IS NULL")
        elif status_filter:
            where.append("kondisi.kode_kondisi = %s")
            params.append(status_filter)

        if tanggal_awal:
            where.append("kondisi.tanggal_status >= %s")
            params.append(tanggal_awal)

        if tanggal_akhir:
            where.append("kondisi.tanggal_status <= %s")
            params.append(tanggal_akhir)

        where_sql = " AND ".join(where)

        conn = get_db()
        cur = conn.cursor()

        base_from = f"""
            FROM inv_aset_trx a

            JOIN inv_barang_mst bm
              ON bm.inv_barang_id = a.inv_barang_id

            LEFT JOIN inv_barang_kategori_mst kategori
              ON kategori.inv_barang_kategori_id =
                 bm.inv_barang_kategori_id

            {_get_current_location_sql()}
            {_get_latest_condition_sql()}

            WHERE {where_sql}
        """

        # =====================================================
        # HITUNG TOTAL DATA
        # =====================================================

        cur.execute(
            f"SELECT COUNT(*) {base_from}",
            tuple(params)
        )

        total = cur.fetchone()[0]

        offset = (page - 1) * per_page

        # =====================================================
        # AMBIL DATA LIST + KATEGORI
        # =====================================================

        cur.execute(f"""
            SELECT
                a.inv_aset_id,

                COALESCE(
                    to_jsonb(a)->>'nomor_aset',
                    a.inv_aset_id::text
                ) AS nomor_aset,

                a.inv_barang_id,
                bm.kode_barang,
                bm.nama_barang,

                bm.inv_barang_kategori_id,
                kategori.kode_kategori,
                kategori.nama_kategori AS kategori_nama,

                lokasi.ruangan_id,
                r.ruangan_nama,

                kondisi.inv_aset_kondisi_id,
                kondisi.inv_status_kondisi_id,

                COALESCE(
                    kondisi.kode_kondisi,
                    'NORMAL'
                ) AS kode_kondisi,

                COALESCE(
                    kondisi.nama_kondisi,
                    'Aktif / Normal'
                ) AS nama_kondisi,

                kondisi.tanggal_status,
                kondisi.keterangan,
                kondisi.users_id,
                kondisi.create_time

            {base_from}

            ORDER BY
                CASE
                    WHEN kondisi.kode_kondisi = 'DIHAPUSKAN'
                    THEN 1
                    ELSE 0
                END,
                bm.nama_barang ASC,
                a.inv_aset_id DESC

            LIMIT %s OFFSET %s
        """, tuple(params + [per_page, offset]))

        rows = cur.fetchall()
        data = _rows_to_dict(cur, rows)

        return jsonify({
            "status": "success",
            "filter": {
                "q": keyword,
                "ruangan_id": ruangan_id,
                "status": status_filter or None,
                "tanggal_awal": (
                    tanggal_awal.isoformat()
                    if tanggal_awal else None
                ),
                "tanggal_akhir": (
                    tanggal_akhir.isoformat()
                    if tanggal_akhir else None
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

    except ValueError as e:
        return _response_error(str(e), 400)

    except Exception as e:
        print("ERROR LIST KONDISI ASET:", e)
        return _response_error(
            "Gagal mengambil daftar kondisi aset.",
            500,
            e
        )

    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()



# =========================================================
# DETAIL ASET + RIWAYAT KONDISI
# GET /api/inventaris/kondisi_aset/detail/<inv_aset_id>
# =========================================================

@inv_kondisi_aset_api.route(
    "/detail/<int:inv_aset_id>",
    methods=["GET"]
)
def detail_kondisi_aset(inv_aset_id):
    conn = cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # =====================================================
        # DETAIL DATA ASET + KATEGORI + KONDISI TERAKHIR
        # =====================================================

        cur.execute(f"""
            SELECT
                a.inv_aset_id,

                COALESCE(
                    to_jsonb(a)->>'nomor_aset',
                    a.inv_aset_id::text
                ) AS nomor_aset,

                a.inv_barang_id,
                bm.kode_barang,
                bm.nama_barang,

                -- KATEGORI BARANG
                bm.inv_barang_kategori_id,
                kategori.kode_kategori,
                kategori.nama_kategori AS kategori_nama,

                -- LOKASI ASET
                lokasi.ruangan_id,
                r.ruangan_nama,

                -- KONDISI TERAKHIR
                kondisi.inv_aset_kondisi_id,
                kondisi.inv_status_kondisi_id,

                COALESCE(
                    kondisi.kode_kondisi,
                    'NORMAL'
                ) AS kode_kondisi,

                COALESCE(
                    kondisi.nama_kondisi,
                    'Aktif / Normal'
                ) AS nama_kondisi,

                kondisi.tanggal_status,
                kondisi.keterangan

            FROM inv_aset_trx a

            JOIN inv_barang_mst bm
              ON bm.inv_barang_id = a.inv_barang_id

            LEFT JOIN inv_barang_kategori_mst kategori
              ON kategori.inv_barang_kategori_id =
                 bm.inv_barang_kategori_id

            {_get_current_location_sql()}
            {_get_latest_condition_sql()}

            WHERE a.inv_aset_id = %s
              AND bm.inv_barang_tipe_id = 1

            LIMIT 1
        """, (inv_aset_id,))

        aset_row = cur.fetchone()

        if not aset_row:
            return _response_error(
                "Data aset tidak ditemukan.",
                404
            )

        aset = _rows_to_dict(cur, [aset_row])[0]

        # =====================================================
        # AMBIL RIWAYAT KONDISI + DOKUMEN
        # =====================================================

        cur.execute("""
            SELECT
                kt.inv_aset_kondisi_id,
                kt.inv_aset_id,
                kt.inv_status_kondisi_id,
                sm.kode_kondisi,
                sm.nama_kondisi,
                kt.ruangan_id,
                r.ruangan_nama,
                kt.tanggal_status,
                kt.keterangan,
                kt.users_id,
                kt.create_time,
                kt.update_time,

                COALESCE(
                    dokumen.dokumen_list,
                    '[]'::json
                ) AS dokumen_list

            FROM inv_aset_kondisi_trx kt

            JOIN inv_status_kondisi_mst sm
              ON sm.inv_status_kondisi_id =
                 kt.inv_status_kondisi_id

            LEFT JOIN ruangan_mst r
              ON r.ruangan_id = kt.ruangan_id

            LEFT JOIN LATERAL (
                SELECT
                    json_agg(
                        json_build_object(
                            'inv_aset_kondisi_dokumen_id',
                            d.inv_aset_kondisi_dokumen_id,
                            'path_file',
                            d.path_file
                        )
                        ORDER BY d.inv_aset_kondisi_dokumen_id
                    ) AS dokumen_list

                FROM inv_aset_kondisi_dokumen_trx d

                WHERE d.inv_aset_kondisi_id =
                      kt.inv_aset_kondisi_id

            ) dokumen ON TRUE

            WHERE kt.inv_aset_id = %s

            ORDER BY
                kt.tanggal_status DESC,
                kt.create_time DESC,
                kt.inv_aset_kondisi_id DESC

        """, (inv_aset_id,))

        history = _rows_to_dict(cur, cur.fetchall())

        # =====================================================
        # RESPONSE
        # =====================================================

        return jsonify({
            "status": "success",
            "data": {
                "aset": aset,
                "riwayat": history,
                "total_riwayat": len(history)
            }
        }), 200

    except Exception as e:
        print("ERROR DETAIL KONDISI ASET:", e)

        return _response_error(
            "Gagal mengambil detail riwayat kondisi aset.",
            500,
            e
        )

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()


# =========================================================
# SIMPAN PERUBAHAN KONDISI ASET
# POST /api/inventaris/kondisi_aset/simpan
#
# JSON:
# {
#   "inv_aset_id": 1,
#   "inv_status_kondisi_id": 2,
#   "ruangan_id": 3,
#   "tanggal_status": "2026-12-02",
#   "keterangan": "Kerusakan pada bagian mesin",
#   "dokumen": "uploads/inventaris/berita_acara.pdf"
# }
#
# Setiap perubahan INSERT sebagai riwayat baru.
# Tidak ada UPDATE/DELETE riwayat dari endpoint ini.
# =========================================================

@inv_kondisi_aset_api.route("/simpan", methods=["POST"])
def simpan_kondisi_aset():
    conn = cur = None
    saved_files = []

    try:
        # =====================================================
        # VALIDASI LOGIN
        # =====================================================

        users_id = session.get("users_id")

        if not users_id:
            return _response_error(
                "Sesi login tidak ditemukan. Silakan login kembali.",
                401
            )

        # =====================================================
        # AMBIL DATA FORM
        # Menggunakan multipart/form-data
        # =====================================================

        payload = request.form
        dokumen_files = request.files.getlist("dokumen[]")

        inv_aset_id = payload.get("inv_aset_id")
        inv_status_kondisi_id = payload.get(
            "inv_status_kondisi_id"
        )
        ruangan_id = payload.get("ruangan_id")

        tanggal_status_raw = str(
            payload.get("tanggal_status", "")
        ).strip()

        keterangan = (
            str(payload.get("keterangan", "")).strip()
            or None
        )

        if not inv_aset_id:
            return _response_error("Aset wajib dipilih.")

        if not inv_status_kondisi_id:
            return _response_error(
                "Status kondisi wajib dipilih."
            )

        if not ruangan_id:
            return _response_error("Ruangan wajib dipilih.")

        if not tanggal_status_raw:
            return _response_error(
                "Tanggal perubahan status wajib diisi."
            )

        tanggal_status = _valid_date(
            tanggal_status_raw,
            "tanggal_status"
        )

        # =====================================================
        # VALIDASI DOKUMEN (OPSIONAL)
        # Maksimal 10 file, masing-masing maksimal 10 MB
        # =====================================================

        allowed_extensions = {
            ".jpg",
            ".jpeg",
            ".png",
            ".pdf"
        }

        max_file_size = 10 * 1024 * 1024
        max_file_count = 10

        dokumen_files = [
            f for f in dokumen_files
            if f and f.filename
        ]

        if len(dokumen_files) > max_file_count:
            return _response_error(
                f"Maksimal {max_file_count} dokumen dalam satu perubahan kondisi."
            )

        for file in dokumen_files:
            original_name = secure_filename(file.filename)
            extension = os.path.splitext(original_name)[1].lower()

            if extension not in allowed_extensions:
                return _response_error(
                    f"Format file {original_name} tidak diizinkan. "
                    "Gunakan JPG, JPEG, PNG, atau PDF."
                )

            file.seek(0, os.SEEK_END)
            file_size = file.tell()
            file.seek(0)

            if file_size > max_file_size:
                return _response_error(
                    f"Ukuran file {original_name} melebihi 10 MB."
                )

        # =====================================================
        # KONEKSI DATABASE
        # =====================================================

        conn = get_db()
        cur = conn.cursor()

        # =====================================================
        # VALIDASI ASET
        # =====================================================

        cur.execute("""
            SELECT
                a.inv_aset_id,
                bm.nama_barang
            FROM inv_aset_trx a
            JOIN inv_barang_mst bm
              ON bm.inv_barang_id = a.inv_barang_id
            WHERE a.inv_aset_id = %s
              AND bm.inv_barang_tipe_id = 1
            LIMIT 1
        """, (inv_aset_id,))

        aset = cur.fetchone()

        if not aset:
            conn.rollback()
            return _response_error(
                "Aset tidak ditemukan atau bukan tipe aset.",
                404
            )

        # =====================================================
        # VALIDASI MASTER STATUS
        # =====================================================

        cur.execute("""
            SELECT
                inv_status_kondisi_id,
                kode_kondisi,
                nama_kondisi
            FROM inv_status_kondisi_mst
            WHERE inv_status_kondisi_id = %s
              AND status = TRUE
            LIMIT 1
        """, (inv_status_kondisi_id,))

        status_row = cur.fetchone()

        if not status_row:
            conn.rollback()
            return _response_error(
                "Status kondisi tidak ditemukan atau tidak aktif.",
                404
            )

        kode_kondisi = status_row[1]

        # =====================================================
        # VALIDASI RUANGAN
        # =====================================================

        cur.execute("""
            SELECT ruangan_id
            FROM ruangan_mst
            WHERE ruangan_id = %s
              AND status = TRUE
            LIMIT 1
        """, (ruangan_id,))

        if not cur.fetchone():
            conn.rollback()
            return _response_error(
                "Ruangan tidak ditemukan atau tidak aktif.",
                404
            )

        # =====================================================
        # AMBIL STATUS TERAKHIR
        # =====================================================

        cur.execute("""
            SELECT
                sm.kode_kondisi,
                kt.tanggal_status
            FROM inv_aset_kondisi_trx kt
            JOIN inv_status_kondisi_mst sm
              ON sm.inv_status_kondisi_id =
                 kt.inv_status_kondisi_id
            WHERE kt.inv_aset_id = %s
            ORDER BY
                kt.tanggal_status DESC,
                kt.create_time DESC,
                kt.inv_aset_kondisi_id DESC
            LIMIT 1
            FOR UPDATE OF kt
        """, (inv_aset_id,))

        latest = cur.fetchone()

        if latest and latest[0] == "DIHAPUSKAN":
            conn.rollback()
            return _response_error(
                "Aset sudah berstatus Dihapuskan dan tidak dapat "
                "ditambahkan perubahan kondisi lagi.",
                409
            )

        if latest and tanggal_status < latest[1]:
            conn.rollback()
            return _response_error(
                "Tanggal perubahan tidak boleh lebih lama dari "
                "tanggal riwayat kondisi terakhir.",
                400
            )

        # =====================================================
        # SIMPAN RIWAYAT KONDISI
        # Kolom dokumen sudah tidak digunakan
        # =====================================================

        cur.execute("""
            INSERT INTO inv_aset_kondisi_trx (
                inv_aset_id,
                inv_status_kondisi_id,
                ruangan_id,
                tanggal_status,
                keterangan,
                users_id
            )
            VALUES (%s, %s, %s, %s, %s, %s)
            RETURNING inv_aset_kondisi_id
        """, (
            inv_aset_id,
            inv_status_kondisi_id,
            ruangan_id,
            tanggal_status,
            keterangan,
            users_id
        ))

        inv_aset_kondisi_id = cur.fetchone()[0]

        # =====================================================
        # SIMPAN DOKUMEN MULTIPLE
        # Boleh kosong / tidak upload dokumen
        # =====================================================

        jumlah_dokumen = 0

        if dokumen_files:

            folder_upload = os.path.join(
                current_app.root_path,
                "static",
                "uploads",
                "inventaris",
                "kondisi_aset",
                str(inv_aset_id)
            )

            os.makedirs(folder_upload, exist_ok=True)

            for file in dokumen_files:

                original_name = secure_filename(file.filename)
                extension = os.path.splitext(original_name)[1].lower()

                nama_file = (
                    f"{uuid.uuid4().hex}{extension}"
                )

                absolute_path = os.path.join(
                    folder_upload,
                    nama_file
                )

                relative_path = (
                    f"uploads/inventaris/kondisi_aset/"
                    f"{inv_aset_id}/{nama_file}"
                )

                # Simpan file ke folder static
                file.save(absolute_path)

                saved_files.append(absolute_path)

                # Simpan lokasi file ke tabel dokumen
                cur.execute("""
                    INSERT INTO public.inv_aset_kondisi_dokumen_trx (
                        inv_aset_kondisi_id,
                        path_file
                    )
                    VALUES (%s, %s)
                """, (
                    inv_aset_kondisi_id,
                    relative_path
                ))

                jumlah_dokumen += 1

        # =====================================================
        # COMMIT TRANSAKSI
        # =====================================================

        conn.commit()

        return jsonify({
            "status": "success",
            "message": "Riwayat kondisi aset berhasil disimpan.",
            "data": {
                "inv_aset_kondisi_id": inv_aset_kondisi_id,
                "inv_aset_id": inv_aset_id,
                "inv_status_kondisi_id": inv_status_kondisi_id,
                "ruangan_id": ruangan_id,
                "tanggal_status": tanggal_status.isoformat(),
                "kode_kondisi": kode_kondisi,
                "jumlah_dokumen": jumlah_dokumen
            }
        }), 201

    except ValueError as e:
        if conn:
            conn.rollback()

        # Hapus file jika transaksi gagal
        for path in saved_files:
            try:
                if os.path.exists(path):
                    os.remove(path)
            except OSError:
                pass

        return _response_error(str(e), 400)

    except Exception as e:
        if conn:
            conn.rollback()

        # Hapus file jika transaksi gagal
        for path in saved_files:
            try:
                if os.path.exists(path):
                    os.remove(path)
            except OSError:
                pass

        print("ERROR SIMPAN KONDISI ASET:", e)

        return _response_error(
            "Gagal menyimpan riwayat kondisi aset.",
            500,
            e
        )

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()
