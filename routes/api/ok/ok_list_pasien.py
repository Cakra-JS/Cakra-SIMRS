
from flask import Blueprint, request, jsonify, session
from extensions.db import get_db
from datetime import date, datetime
from decimal import Decimal, InvalidOperation


ok_list_pasien_api = Blueprint(
    "ok_list_pasien_api",
    __name__,
    url_prefix="/api/ok/daftar-pasien"
)


# =========================================================
# HELPER
# =========================================================

def serialize_value(value):
    if isinstance(value, (datetime, date)):
        return value.isoformat()

    return value


def get_filter_params():
    return {
        "start_date": request.args.get("start_date", "").strip(),
        "end_date": request.args.get("end_date", "").strip(),
        "status": request.args.get("status", "").strip().upper(),
        "search": request.args.get("search", "").strip()
    }


def build_where(params):
    conditions = ["1=1"]
    values = []

    # -----------------------------------------------------
    # FILTER TANGGAL RENCANA OPERASI
    # -----------------------------------------------------

    if params["start_date"]:
        conditions.append(
            "data_ok.tanggal_rencana_operasi::date >= %s"
        )
        values.append(params["start_date"])

    if params["end_date"]:
        conditions.append(
            "data_ok.tanggal_rencana_operasi::date <= %s"
        )
        values.append(params["end_date"])

    # -----------------------------------------------------
    # FILTER STATUS OPERASI
    # Sumber: ok_rencana_operasi_trx.status
    # -----------------------------------------------------

    if params["status"] and params["status"] != "SEMUA":
        conditions.append(
            "UPPER(COALESCE(data_ok.status, '')) = %s"
        )
        values.append(params["status"])

    # -----------------------------------------------------
    # PENCARIAN PASIEN / RENCANA / KUNJUNGAN
    # -----------------------------------------------------

    if params["search"]:
        conditions.append("""
            (
                COALESCE(data_ok.no_rm, '') ILIKE %s
                OR COALESCE(data_ok.nama_lengkap, '') ILIKE %s
                OR COALESCE(data_ok.ok_nomor_rencana, '') ILIKE %s
                OR COALESCE(data_ok.nomor_kunjungan, '') ILIKE %s
            )
        """)

        keyword = f"%{params['search']}%"

        values.extend([
            keyword,
            keyword,
            keyword,
            keyword
        ])

    return " AND ".join(conditions), values


# =========================================================
# QUERY UTAMA DAFTAR PASIEN KAMAR OPERASI
# =========================================================

BASE_QUERY = """
    SELECT

        -- =================================================
        -- IDENTITAS RENCANA OPERASI
        -- =================================================

        o.ok_rencana_operasi_id,
        o.ok_nomor_rencana,
        o.soap_id,
        o.tanggal_order,
        o.tanggal_rencana_operasi,

        -- STATUS LANGSUNG DARI TRANSAKSI RENCANA OPERASI
        o.status AS status,

        -- =================================================
        -- IDENTITAS KUNJUNGAN
        -- =================================================

        o.kunjungan_id,
        o.kunjungan_inap_id,
        k.nomor_kunjungan,

        -- =================================================
        -- IDENTITAS PASIEN
        -- =================================================

        o.pasien_id,
        p.no_rm,
        p.nama_lengkap,
        k.umur,

        -- =================================================
        -- RUANGAN
        -- =================================================

        o.ruangan_id,
        r.ruangan_nama,

        -- =================================================
        -- DOKTER
        -- =================================================

        o.dokter_id,

        TRIM(
            CONCAT(
                COALESCE(d.gelar_depan || ' ', ''),
                COALESCE(d.nama_dokter, ''),
                COALESCE(' ' || d.gelar_belakang, '')
            )
        ) AS dokter_nama,

        -- =================================================
        -- DETAIL OPERASI
        -- =================================================

        COALESCE(detail_operasi.daftar_operasi, '-')
            AS detail_operasi,

        COALESCE(detail_operasi.total_operasi, 0)
            AS total_operasi

    FROM ok_rencana_operasi_trx o

    JOIN kunjungan_trx k
        ON k.kunjungan_id = o.kunjungan_id

    JOIN pasien_mst p
        ON p.pasien_id = o.pasien_id

    LEFT JOIN ruangan_mst r
        ON r.ruangan_id = o.ruangan_id

    LEFT JOIN dokter_mst d
        ON d.dokter_id = o.dokter_id

    -- =====================================================
    -- DETAIL TINDAKAN OPERASI
    -- =====================================================

    LEFT JOIN LATERAL (
        SELECT
            STRING_AGG(
                COALESCE(
                    NULLIF(TRIM(od.keterangan), ''),
                    'Tindakan ID ' || od.tindakan_id::text
                ),
                ', ' ORDER BY od.ok_rencana_operasi_detail_id
            ) AS daftar_operasi,

            SUM(COALESCE(od.subtotal, 0)) AS total_operasi

        FROM ok_rencana_operasi_detail_trx od

        WHERE od.ok_rencana_operasi_id =
              o.ok_rencana_operasi_id

    ) detail_operasi ON TRUE
"""


# =========================================================
# GET DAFTAR PASIEN KAMAR OPERASI
# =========================================================

@ok_list_pasien_api.route("/list", methods=["GET"])
def list_pasien_ok():

    if "users_id" not in session:
        return jsonify({
            "success": False,
            "message": "Unauthorized"
        }), 401

    conn = None
    cur = None

    try:

        # -------------------------------------------------
        # PARAMETER FILTER
        # -------------------------------------------------

        params = get_filter_params()

        page = max(
            int(request.args.get("page", 1)),
            1
        )

        per_page = min(
            max(int(request.args.get("per_page", 20)), 1),
            100
        )

        offset = (page - 1) * per_page

        where_sql, where_values = build_where(params)

        conn = get_db()
        cur = conn.cursor()

        # -------------------------------------------------
        # TOTAL DATA
        # -------------------------------------------------

        count_query = f"""
            SELECT COUNT(*)
            FROM (
                {BASE_QUERY}
            ) data_ok

            WHERE {where_sql}
        """

        cur.execute(count_query, where_values)

        total_data = cur.fetchone()[0] or 0

        # -------------------------------------------------
        # SUMMARY
        # -------------------------------------------------

        summary_query = f"""
            SELECT

                COUNT(DISTINCT data_ok.pasien_id)
                    AS total_pasien,

                COUNT(*) FILTER (
                    WHERE UPPER(COALESCE(data_ok.status, ''))
                          = 'RENCANA'
                ) AS total_rencana,

                COUNT(*) FILTER (
                    WHERE UPPER(COALESCE(data_ok.status, ''))
                          = 'SELESAI'
                ) AS total_selesai,

                COUNT(*) FILTER (
                    WHERE data_ok.tanggal_rencana_operasi::date =
                          CURRENT_DATE
                ) AS jadwal_hari_ini

            FROM (
                {BASE_QUERY}
            ) data_ok

            WHERE {where_sql}
        """

        cur.execute(summary_query, where_values)

        summary = cur.fetchone()

        # -------------------------------------------------
        # DATA LIST
        # Tidak JOIN ulang agar nama kolom tidak bertabrakan
        # -------------------------------------------------

        list_query = f"""
            SELECT data_ok.*
            FROM (
                {BASE_QUERY}
            ) data_ok

            WHERE {where_sql}

            ORDER BY
                data_ok.tanggal_rencana_operasi DESC,
                data_ok.ok_rencana_operasi_id DESC

            LIMIT %s OFFSET %s
        """

        cur.execute(
            list_query,
            where_values + [per_page, offset]
        )

        rows = cur.fetchall()
        columns = [desc[0] for desc in cur.description]

        # -------------------------------------------------
        # BENTUK DATA JSON
        # -------------------------------------------------

        data = []

        for row in rows:

            item = {
                columns[i]: serialize_value(row[i])
                for i in range(len(columns))
            }

            data.append({

                "ok_rencana_operasi_id":
                    item.get("ok_rencana_operasi_id"),

                "ok_nomor_rencana":
                    item.get("ok_nomor_rencana"),

                # SOAP ID UNTUK MEMBUKA SOAP TERKAIT
                "soap_id":
                    item.get("soap_id"),

                "tanggal_order":
                    item.get("tanggal_order"),

                "tanggal_rencana_operasi":
                    item.get("tanggal_rencana_operasi"),

                # STATUS DARI ok_rencana_operasi_trx.status
                "status":
                    item.get("status"),

                "kunjungan": {
                    "kunjungan_id":
                        item.get("kunjungan_id"),

                    "kunjungan_inap_id":
                        item.get("kunjungan_inap_id"),

                    "nomor_kunjungan":
                        item.get("nomor_kunjungan")
                },

                "pasien": {
                    "pasien_id":
                        item.get("pasien_id"),

                    "no_rm":
                        item.get("no_rm"),

                    "nama":
                        item.get("nama_lengkap"),

                    "umur":
                        item.get("umur")
                },

                "ruangan": {
                    "ruangan_id":
                        item.get("ruangan_id"),

                    "nama":
                        item.get("ruangan_nama")
                },

                "dokter": {
                    "dokter_id":
                        item.get("dokter_id"),

                    "nama":
                        item.get("dokter_nama")
                },

                "detail_operasi":
                    item.get("detail_operasi"),

                "total_operasi":
                    float(item.get("total_operasi") or 0)

            })

        # -------------------------------------------------
        # PAGINATION
        # -------------------------------------------------

        total_pages = (
            (total_data + per_page - 1) // per_page
            if total_data else 0
        )

        # -------------------------------------------------
        # RESPONSE
        # -------------------------------------------------

        return jsonify({

            "success": True,

            "summary": {
                "total_pasien": int(summary[0] or 0),
                "total_rencana": int(summary[1] or 0),
                "total_selesai": int(summary[2] or 0),
                "jadwal_hari_ini": int(summary[3] or 0)
            },

            "pagination": {
                "page": page,
                "per_page": per_page,
                "total_data": total_data,
                "total_pages": total_pages,
                "has_previous": page > 1,
                "has_next": page < total_pages
            },

            "data": data

        })

    except Exception as e:

        print("[ERROR OK DAFTAR PASIEN]", str(e))

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()


# =========================================================
# GET MASTER JOB PETUGAS BEDAH CENTRAL
# =========================================================
@ok_list_pasien_api.route("/job-petugas", methods=["GET"])
def get_job_petugas():

    if "users_id" not in session:
        return jsonify({
            "success": False,
            "message": "Unauthorized"
        }), 401

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                job_petugas_id,
                job_petugas_nama
            FROM public.ok_job_petugas_mst
            WHERE status = TRUE
            ORDER BY job_petugas_id ASC
        """)

        rows = cur.fetchall()

        data = [
            {
                "job_petugas_id": row[0],
                "job_petugas_nama": row[1]
            }
            for row in rows
        ]

        return jsonify({
            "success": True,
            "data": data
        }), 200

    except Exception as e:
        print("[ERROR GET JOB PETUGAS OK]", str(e))

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()



# =========================================================
# GET MASTER PEGAWAI BEDAH CENTRAL
# =========================================================
@ok_list_pasien_api.route("/pegawai", methods=["GET"])
def get_pegawai_ok():

    if "users_id" not in session:
        return jsonify({
            "success": False,
            "message": "Unauthorized"
        }), 401

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                pegawai_id,
                nama_lengkap,
                nip
            FROM public.pegawai_mst
            ORDER BY nama_lengkap ASC
        """)

        rows = cur.fetchall()

        data = [
            {
                "pegawai_id": row[0],
                "nama_lengkap": row[1],
                "nip": row[2]
            }
            for row in rows
        ]

        return jsonify({
            "success": True,
            "data": data
        }), 200

    except Exception as e:
        print("[ERROR GET PEGAWAI OK]", str(e))

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()


@ok_list_pasien_api.route("/verifikasi-rencana-operasi", methods=["POST"])
def simpan_verifikasi_rencana_operasi():
    user_id = session.get("users_id")

    if not user_id:
        return jsonify({
            "success": False,
            "msg": "Sesi login telah berakhir."
        }), 401

    data = request.get_json(silent=True) or {}

    ok_rencana_operasi_id = data.get("ok_rencana_operasi_id")
    daftar_petugas = data.get("petugas", [])
    daftar_tindakan = data.get("tindakan", [])
    keterangan = data.get("keterangan")

    if not ok_rencana_operasi_id:
        return jsonify({
            "success": False,
            "msg": "ID rencana operasi tidak ditemukan."
        }), 400

    if not isinstance(daftar_petugas, list):
        return jsonify({
            "success": False,
            "msg": "Format daftar petugas tidak valid."
        }), 400

    if not isinstance(daftar_tindakan, list) or not daftar_tindakan:
        return jsonify({
            "success": False,
            "msg": "Minimal harus ada satu tindakan operasi."
        }), 400

    conn = get_db()
    cur = conn.cursor()

    try:
        # 1. Kunci dan periksa status rencana operasi
        cur.execute("""
            SELECT
                ok_rencana_operasi_id,
                status
            FROM public.ok_rencana_operasi_trx
            WHERE ok_rencana_operasi_id = %s
            FOR UPDATE
        """, (ok_rencana_operasi_id,))

        order = cur.fetchone()

        if not order:
            conn.rollback()
            return jsonify({
                "success": False,
                "msg": "Rencana operasi tidak ditemukan."
            }), 404

        if str(order[1]).upper() != "RENCANA":
            conn.rollback()
            return jsonify({
                "success": False,
                "msg": f"Rencana operasi tidak dapat diverifikasi karena status saat ini {order[1]}."
            }), 400

        # 2. Buat header verifikasi
        cur.execute("""
            INSERT INTO public.ok_verifikasi_rencana_operasi (
                ok_rencana_operasi_id,
                users_id,
                status,
                keterangan
            )
            VALUES (%s, %s, 'VERIFIKASI', %s)
            RETURNING ok_verifikasi_id
        """, (
            ok_rencana_operasi_id,
            user_id,
            keterangan
        ))

        ok_verifikasi_id = cur.fetchone()[0]

        # 3. Simpan petugas operasi
        for petugas in daftar_petugas:
            pegawai_id = petugas.get("pegawai_id")
            job_petugas_id = petugas.get("job_petugas_id")

            if not pegawai_id or not job_petugas_id:
                raise ValueError("Data pegawai atau job petugas belum lengkap.")

            cur.execute("""
                INSERT INTO public.ok_verifikasi_rencana_operasi_petugas (
                    ok_verifikasi_id,
                    pegawai_id,
                    job_petugas_id
                )
                VALUES (%s, %s, %s)
            """, (
                ok_verifikasi_id,
                pegawai_id,
                job_petugas_id
            ))

        # 4. Simpan tindakan dan komponen tarif
        for tindakan in daftar_tindakan:
            tindakan_id = tindakan.get("tindakan_id")
            nama_tindakan = tindakan.get("nama_tindakan")
            detail_id = tindakan.get("ok_rencana_operasi_detail_id")

            if not tindakan_id or not nama_tindakan:
                raise ValueError("Data tindakan operasi belum lengkap.")

            qty = Decimal(str(tindakan.get("qty", 1)))
            harga_satuan = Decimal(str(tindakan.get("harga_satuan", 0)))
            subtotal = Decimal(str(tindakan.get("subtotal", qty * harga_satuan)))

            cur.execute("""
                INSERT INTO public.ok_verifikasi_rencana_operasi_tindakan (
                    ok_verifikasi_id,
                    ok_rencana_operasi_detail_id,
                    tindakan_id,
                    nama_tindakan,
                    qty,
                    harga_satuan,
                    subtotal
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s)
                RETURNING ok_verifikasi_tindakan_id
            """, (
                ok_verifikasi_id,
                detail_id,
                tindakan_id,
                nama_tindakan,
                qty,
                harga_satuan,
                subtotal
            ))

            ok_verifikasi_tindakan_id = cur.fetchone()[0]

            # Simpan seluruh komponen, termasuk Jasa Rumah Sakit
            for komponen in tindakan.get("komponen", []):
                tarif_komponen_id = komponen.get("tarif_komponen_id")
                nama_komponen = komponen.get("nama_komponen")

                if not nama_komponen:
                    raise ValueError("Nama komponen tarif belum diisi.")

                harga_komponen = Decimal(
                    str(komponen.get("harga_satuan", 0))
                )
                qty_komponen = Decimal(
                    str(komponen.get("qty", 1))
                )
                subtotal_komponen = Decimal(
                    str(komponen.get(
                        "subtotal",
                        harga_komponen * qty_komponen
                    ))
                )

                dokter_id = komponen.get("dokter_id") or None

                cur.execute("""
                    INSERT INTO public.ok_verifikasi_rencana_operasi_komponen (
                        ok_verifikasi_tindakan_id,
                        tarif_komponen_id,
                        nama_komponen,
                        harga_satuan,
                        qty,
                        subtotal,
                        dokter_id
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s)
                """, (
                    ok_verifikasi_tindakan_id,
                    tarif_komponen_id,
                    nama_komponen,
                    harga_komponen,
                    qty_komponen,
                    subtotal_komponen,
                    dokter_id
                ))

        # 5. Update status order setelah semua data tersimpan
        cur.execute("""
            UPDATE public.ok_rencana_operasi_trx
            SET status = 'VERIFIKASI'
            WHERE ok_rencana_operasi_id = %s
              AND status = 'RENCANA'
        """, (ok_rencana_operasi_id,))

        if cur.rowcount != 1:
            raise ValueError("Status rencana operasi gagal diperbarui.")

        conn.commit()

        return jsonify({
            "success": True,
            "msg": "Rencana operasi berhasil diverifikasi.",
            "data": {
                "ok_verifikasi_id": ok_verifikasi_id,
                "ok_rencana_operasi_id": ok_rencana_operasi_id,
                "status": "VERIFIKASI"
            }
        }), 200

    except (InvalidOperation, ValueError) as e:
        conn.rollback()
        return jsonify({
            "success": False,
            "msg": str(e)
        }), 400

    except Exception as e:
        conn.rollback()
        print("[ERROR SIMPAN VERIFIKASI OK]", str(e))

        return jsonify({
            "success": False,
            "msg": "Terjadi kesalahan saat menyimpan verifikasi rencana operasi."
        }), 500

    finally:
        cur.close()
        conn.close()


# =========================================================
# CEK STATUS VERIFIKASI RENCANA OPERASI
# =========================================================
@ok_list_pasien_api.route(
    "/cek-verifikasi/<int:ok_rencana_operasi_id>",
    methods=["GET"]
)
def cek_verifikasi_rencana_operasi(ok_rencana_operasi_id):

    if "users_id" not in session:
        return jsonify({
            "success": False,
            "message": "Sesi login telah berakhir."
        }), 401

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # Pastikan rencana operasi tersedia
        cur.execute("""
            SELECT
                ok_rencana_operasi_id,
                status
            FROM public.ok_rencana_operasi_trx
            WHERE ok_rencana_operasi_id = %s
        """, (ok_rencana_operasi_id,))

        order = cur.fetchone()

        if not order:
            return jsonify({
                "success": False,
                "message": "Rencana operasi tidak ditemukan."
            }), 404

        # Cek apakah sudah memiliki data verifikasi
        cur.execute("""
            SELECT
                ok_verifikasi_id,
                ok_rencana_operasi_id,
                users_id,
                tanggal_verifikasi,
                status,
                keterangan
            FROM public.ok_verifikasi_rencana_operasi
            WHERE ok_rencana_operasi_id = %s
            LIMIT 1
        """, (ok_rencana_operasi_id,))

        verifikasi = cur.fetchone()

        # =================================================
        # TAMBAHAN: CEK APAKAH PASIEN SUDAH MELAKUKAN OPERASI
        # =================================================
        sudah_operasi = False

        if verifikasi:
            cur.execute("""
                SELECT 1
                FROM public.ok_kunjungan_trx
                WHERE ok_verifikasi_id = %s
                LIMIT 1
            """, (verifikasi[0],))

            sudah_operasi = cur.fetchone() is not None

        # Belum diverifikasi
        if not verifikasi:
            return jsonify({
                "success": True,
                "sudah_verifikasi": False,
                "sudah_operasi": False,
                "message": "Rencana operasi belum diverifikasi.",
                "data": {
                    "ok_rencana_operasi_id": order[0],
                    "status_rencana": order[1],
                    "verifikasi": None
                }
            }), 200

        # Sudah diverifikasi
        return jsonify({
            "success": True,
            "sudah_verifikasi": True,
            "sudah_operasi": sudah_operasi,
            "message": "Rencana operasi sudah diverifikasi.",
            "data": {
                "ok_rencana_operasi_id": order[0],
                "status_rencana": order[1],
                "verifikasi": {
                    "ok_verifikasi_id": verifikasi[0],
                    "ok_rencana_operasi_id": verifikasi[1],
                    "users_id": verifikasi[2],
                    "tanggal_verifikasi": serialize_value(verifikasi[3]),
                    "status": verifikasi[4],
                    "keterangan": verifikasi[5]
                }
            }
        }), 200

    except Exception as e:
        print("[ERROR CEK VERIFIKASI RENCANA OPERASI]", str(e))

        return jsonify({
            "success": False,
            "message": "Terjadi kesalahan saat mengecek verifikasi rencana operasi."
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()


# =========================================================
# GET DETAIL VERIFIKASI RENCANA OPERASI
# =========================================================
@ok_list_pasien_api.route(
    "/detail-verifikasi/<int:ok_rencana_operasi_id>",
    methods=["GET"]
)
def get_detail_verifikasi_rencana_operasi(ok_rencana_operasi_id):

    if "users_id" not in session:
        return jsonify({
            "success": False,
            "message": "Sesi login telah berakhir."
        }), 401

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # =================================================
        # 1. HEADER VERIFIKASI
        # =================================================
        cur.execute("""
            SELECT
                ok_verifikasi_id,
                ok_rencana_operasi_id,
                users_id,
                tanggal_verifikasi,
                status,
                keterangan
            FROM public.ok_verifikasi_rencana_operasi
            WHERE ok_rencana_operasi_id = %s
            LIMIT 1
        """, (ok_rencana_operasi_id,))

        header = cur.fetchone()

        if not header:
            return jsonify({
                "success": False,
                "message": "Data verifikasi rencana operasi tidak ditemukan."
            }), 404

        ok_verifikasi_id = header[0]

        # =================================================
        # 2. DATA TINDAKAN VERIFIKASI
        # =================================================
        cur.execute("""
            SELECT
                ok_verifikasi_tindakan_id,
                ok_rencana_operasi_detail_id,
                tindakan_id,
                nama_tindakan,
                qty,
                harga_satuan,
                subtotal
            FROM public.ok_verifikasi_rencana_operasi_tindakan
            WHERE ok_verifikasi_id = %s
            ORDER BY ok_verifikasi_tindakan_id ASC
        """, (ok_verifikasi_id,))

        rows_tindakan = cur.fetchall()

        daftar_tindakan = []

        for row in rows_tindakan:
            tindakan_id = row[0]

            # =============================================
            # 3. KOMPONEN TARIF PER TINDAKAN
            # =============================================
            cur.execute("""
                SELECT
                    ok_verifikasi_komponen_id,
                    tarif_komponen_id,
                    nama_komponen,
                    harga_satuan,
                    qty,
                    subtotal,
                    dokter_id
                FROM public.ok_verifikasi_rencana_operasi_komponen
                WHERE ok_verifikasi_tindakan_id = %s
                ORDER BY ok_verifikasi_komponen_id ASC
            """, (tindakan_id,))

            rows_komponen = cur.fetchall()

            daftar_komponen = [
                {
                    "ok_verifikasi_komponen_id": komp[0],
                    "tarif_komponen_id": komp[1],
                    "nama_komponen": komp[2],
                    "harga_satuan": float(komp[3] or 0),
                    "qty": float(komp[4] or 0),
                    "subtotal": float(komp[5] or 0),
                    "dokter_id": komp[6]
                }
                for komp in rows_komponen
            ]

            daftar_tindakan.append({
                "ok_verifikasi_tindakan_id": row[0],
                "ok_rencana_operasi_detail_id": row[1],
                "tindakan_id": row[2],
                "nama_tindakan": row[3],
                "qty": float(row[4] or 0),
                "harga_satuan": float(row[5] or 0),
                "subtotal": float(row[6] or 0),
                "komponen": daftar_komponen
            })

        # =================================================
        # 4. DATA PETUGAS OPERASI
        # =================================================
        cur.execute("""
            SELECT
                vp.ok_verifikasi_petugas_id,
                vp.pegawai_id,
                p.nama_lengkap,
                vp.job_petugas_id,
                j.job_petugas_nama
            FROM public.ok_verifikasi_rencana_operasi_petugas vp
            JOIN public.pegawai_mst p
                ON p.pegawai_id = vp.pegawai_id
            JOIN public.ok_job_petugas_mst j
                ON j.job_petugas_id = vp.job_petugas_id
            WHERE vp.ok_verifikasi_id = %s
            ORDER BY vp.ok_verifikasi_petugas_id ASC
        """, (ok_verifikasi_id,))

        rows_petugas = cur.fetchall()

        daftar_petugas = [
            {
                "ok_verifikasi_petugas_id": row[0],
                "pegawai_id": row[1],
                "nama_lengkap": row[2],
                "job_petugas_id": row[3],
                "job_petugas_nama": row[4]
            }
            for row in rows_petugas
        ]

        # =================================================
        # 5. RESPONSE
        # =================================================
        return jsonify({
            "success": True,
            "message": "Detail verifikasi berhasil diambil.",
            "data": {
                "verifikasi": {
                    "ok_verifikasi_id": header[0],
                    "ok_rencana_operasi_id": header[1],
                    "users_id": header[2],
                    "tanggal_verifikasi": serialize_value(header[3]),
                    "status": header[4],
                    "keterangan": header[5]
                },
                "tindakan": daftar_tindakan,
                "petugas": daftar_petugas
            }
        }), 200

    except Exception as e:
        print("[ERROR GET DETAIL VERIFIKASI OK]", str(e))

        return jsonify({
            "success": False,
            "message": "Terjadi kesalahan saat mengambil detail verifikasi."
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()



# =========================================================
# UPDATE VERIFIKASI RENCANA OPERASI
# =========================================================
@ok_list_pasien_api.route(
    "/update-verifikasi-rencana-operasi",
    methods=["PUT"]
)
def update_verifikasi_rencana_operasi():

    user_id = session.get("users_id")

    if not user_id:
        return jsonify({
            "success": False,
            "msg": "Sesi login telah berakhir."
        }), 401

    data = request.get_json(silent=True) or {}

    ok_verifikasi_id = data.get("ok_verifikasi_id")
    daftar_petugas = data.get("petugas", [])
    daftar_tindakan = data.get("tindakan", [])
    keterangan = data.get("keterangan")

    if not ok_verifikasi_id:
        return jsonify({
            "success": False,
            "msg": "ID verifikasi tidak ditemukan."
        }), 400

    if not isinstance(daftar_petugas, list):
        return jsonify({
            "success": False,
            "msg": "Format daftar petugas tidak valid."
        }), 400

    if not isinstance(daftar_tindakan, list) or not daftar_tindakan:
        return jsonify({
            "success": False,
            "msg": "Minimal harus ada satu tindakan operasi."
        }), 400

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # =====================================================
        # 1. KUNCI HEADER VERIFIKASI
        # =====================================================
        cur.execute("""
            SELECT
                ok_verifikasi_id,
                ok_rencana_operasi_id
            FROM public.ok_verifikasi_rencana_operasi
            WHERE ok_verifikasi_id = %s
            FOR UPDATE
        """, (ok_verifikasi_id,))

        header = cur.fetchone()

        if not header:
            raise ValueError("Data verifikasi tidak ditemukan.")

        ok_rencana_operasi_id = header[1]

        # =====================================================
        # 2. UPDATE KETERANGAN HEADER
        # =====================================================
        cur.execute("""
            UPDATE public.ok_verifikasi_rencana_operasi
            SET
                keterangan = %s,
                updated_at = CURRENT_TIMESTAMP
            WHERE ok_verifikasi_id = %s
        """, (keterangan, ok_verifikasi_id))

        # =====================================================
        # 3. SINKRONISASI PETUGAS
        # =====================================================
        cur.execute("""
            SELECT
                ok_verifikasi_petugas_id,
                pegawai_id,
                job_petugas_id
            FROM public.ok_verifikasi_rencana_operasi_petugas
            WHERE ok_verifikasi_id = %s
            FOR UPDATE
        """, (ok_verifikasi_id,))

        petugas_lama = {
            row[0]: {
                "pegawai_id": row[1],
                "job_petugas_id": row[2]
            }
            for row in cur.fetchall()
        }

        petugas_terpakai = set()

        for petugas in daftar_petugas:
            pegawai_id = petugas.get("pegawai_id")
            job_petugas_id = petugas.get("job_petugas_id")
            petugas_id = petugas.get("ok_verifikasi_petugas_id")

            if not pegawai_id or not job_petugas_id:
                raise ValueError("Data pegawai atau job petugas belum lengkap.")

            if petugas_id:
                petugas_id = int(petugas_id)

                if petugas_id not in petugas_lama:
                    raise ValueError("ID petugas tidak valid.")

                cur.execute("""
                    UPDATE public.ok_verifikasi_rencana_operasi_petugas
                    SET
                        pegawai_id = %s,
                        job_petugas_id = %s
                    WHERE ok_verifikasi_petugas_id = %s
                      AND ok_verifikasi_id = %s
                """, (
                    pegawai_id,
                    job_petugas_id,
                    petugas_id,
                    ok_verifikasi_id
                ))

                petugas_terpakai.add(petugas_id)

            else:
                cur.execute("""
                    INSERT INTO public.ok_verifikasi_rencana_operasi_petugas (
                        ok_verifikasi_id,
                        pegawai_id,
                        job_petugas_id
                    )
                    VALUES (%s, %s, %s)
                    RETURNING ok_verifikasi_petugas_id
                """, (
                    ok_verifikasi_id,
                    pegawai_id,
                    job_petugas_id
                ))

                petugas_terpakai.add(cur.fetchone()[0])

        # Hapus petugas yang sudah tidak ada di payload
        for petugas_id in petugas_lama:
            if petugas_id not in petugas_terpakai:
                cur.execute("""
                    DELETE FROM public.ok_verifikasi_rencana_operasi_petugas
                    WHERE ok_verifikasi_petugas_id = %s
                      AND ok_verifikasi_id = %s
                """, (petugas_id, ok_verifikasi_id))

        # =====================================================
        # 4. SINKRONISASI TINDAKAN
        # =====================================================
        cur.execute("""
            SELECT ok_verifikasi_tindakan_id
            FROM public.ok_verifikasi_rencana_operasi_tindakan
            WHERE ok_verifikasi_id = %s
            FOR UPDATE
        """, (ok_verifikasi_id,))

        tindakan_lama = {
            row[0] for row in cur.fetchall()
        }

        tindakan_terpakai = set()

        for tindakan in daftar_tindakan:
            tindakan_id = tindakan.get("tindakan_id")
            nama_tindakan = tindakan.get("nama_tindakan")
            detail_id = tindakan.get("ok_rencana_operasi_detail_id")
            verifikasi_tindakan_id = tindakan.get(
                "ok_verifikasi_tindakan_id"
            )

            if not tindakan_id or not nama_tindakan:
                raise ValueError("Data tindakan operasi belum lengkap.")

            qty = Decimal(str(tindakan.get("qty", 1)))
            harga = Decimal(str(tindakan.get("harga_satuan", 0)))
            subtotal = Decimal(str(
                tindakan.get("subtotal", qty * harga)
            ))

            if qty <= 0:
                raise ValueError("Qty tindakan harus lebih dari nol.")

            if verifikasi_tindakan_id:
                verifikasi_tindakan_id = int(verifikasi_tindakan_id)

                if verifikasi_tindakan_id not in tindakan_lama:
                    raise ValueError("ID tindakan verifikasi tidak valid.")

                cur.execute("""
                    UPDATE public.ok_verifikasi_rencana_operasi_tindakan
                    SET
                        ok_rencana_operasi_detail_id = %s,
                        tindakan_id = %s,
                        nama_tindakan = %s,
                        qty = %s,
                        harga_satuan = %s,
                        subtotal = %s
                    WHERE ok_verifikasi_tindakan_id = %s
                      AND ok_verifikasi_id = %s
                """, (
                    detail_id,
                    tindakan_id,
                    nama_tindakan,
                    qty,
                    harga,
                    subtotal,
                    verifikasi_tindakan_id,
                    ok_verifikasi_id
                ))

            else:
                cur.execute("""
                    INSERT INTO public.ok_verifikasi_rencana_operasi_tindakan (
                        ok_verifikasi_id,
                        ok_rencana_operasi_detail_id,
                        tindakan_id,
                        nama_tindakan,
                        qty,
                        harga_satuan,
                        subtotal
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s)
                    RETURNING ok_verifikasi_tindakan_id
                """, (
                    ok_verifikasi_id,
                    detail_id,
                    tindakan_id,
                    nama_tindakan,
                    qty,
                    harga,
                    subtotal
                ))

                verifikasi_tindakan_id = cur.fetchone()[0]

            tindakan_terpakai.add(verifikasi_tindakan_id)

            # =============================================
            # 5. SINKRONISASI KOMPONEN PER TINDAKAN
            # =============================================
            cur.execute("""
                SELECT ok_verifikasi_komponen_id
                FROM public.ok_verifikasi_rencana_operasi_komponen
                WHERE ok_verifikasi_tindakan_id = %s
                FOR UPDATE
            """, (verifikasi_tindakan_id,))

            komponen_lama = {
                row[0] for row in cur.fetchall()
            }

            komponen_terpakai = set()

            for komponen in tindakan.get("komponen", []):
                nama_komponen = komponen.get("nama_komponen")
                tarif_komponen_id = komponen.get("tarif_komponen_id")
                komponen_id = komponen.get("ok_verifikasi_komponen_id")

                if not nama_komponen:
                    raise ValueError("Nama komponen tarif belum diisi.")

                harga_komponen = Decimal(str(
                    komponen.get("harga_satuan", 0)
                ))
                qty_komponen = Decimal(str(
                    komponen.get("qty", 1)
                ))
                subtotal_komponen = Decimal(str(
                    komponen.get(
                        "subtotal",
                        harga_komponen * qty_komponen
                    )
                ))
                dokter_id = komponen.get("dokter_id") or None

                if qty_komponen <= 0:
                    raise ValueError("Qty komponen harus lebih dari nol.")

                if komponen_id:
                    komponen_id = int(komponen_id)

                    if komponen_id not in komponen_lama:
                        raise ValueError("ID komponen verifikasi tidak valid.")

                    cur.execute("""
                        UPDATE public.ok_verifikasi_rencana_operasi_komponen
                        SET
                            tarif_komponen_id = %s,
                            nama_komponen = %s,
                            harga_satuan = %s,
                            qty = %s,
                            subtotal = %s,
                            dokter_id = %s
                        WHERE ok_verifikasi_komponen_id = %s
                          AND ok_verifikasi_tindakan_id = %s
                    """, (
                        tarif_komponen_id,
                        nama_komponen,
                        harga_komponen,
                        qty_komponen,
                        subtotal_komponen,
                        dokter_id,
                        komponen_id,
                        verifikasi_tindakan_id
                    ))

                else:
                    cur.execute("""
                        INSERT INTO public.ok_verifikasi_rencana_operasi_komponen (
                            ok_verifikasi_tindakan_id,
                            tarif_komponen_id,
                            nama_komponen,
                            harga_satuan,
                            qty,
                            subtotal,
                            dokter_id
                        )
                        VALUES (%s, %s, %s, %s, %s, %s, %s)
                        RETURNING ok_verifikasi_komponen_id
                    """, (
                        verifikasi_tindakan_id,
                        tarif_komponen_id,
                        nama_komponen,
                        harga_komponen,
                        qty_komponen,
                        subtotal_komponen,
                        dokter_id
                    ))

                    komponen_id = cur.fetchone()[0]

                komponen_terpakai.add(komponen_id)

            # Hapus komponen yang dihilangkan
            for komponen_id in komponen_lama:
                if komponen_id not in komponen_terpakai:
                    cur.execute("""
                        DELETE FROM public.ok_verifikasi_rencana_operasi_komponen
                        WHERE ok_verifikasi_komponen_id = %s
                    """, (komponen_id,))

        # =====================================================
        # 6. HAPUS TINDAKAN YANG DIHILANGKAN
        # =====================================================
        for tindakan_id in tindakan_lama:
            if tindakan_id not in tindakan_terpakai:
                cur.execute("""
                    DELETE FROM public.ok_verifikasi_rencana_operasi_tindakan
                    WHERE ok_verifikasi_tindakan_id = %s
                      AND ok_verifikasi_id = %s
                """, (tindakan_id, ok_verifikasi_id))

        # =====================================================
        # 7. UPDATE WAKTU PERUBAHAN
        # =====================================================
        cur.execute("""
            UPDATE public.ok_verifikasi_rencana_operasi
            SET updated_at = CURRENT_TIMESTAMP
            WHERE ok_verifikasi_id = %s
        """, (ok_verifikasi_id,))

        conn.commit()

        return jsonify({
            "success": True,
            "msg": "Perubahan verifikasi rencana operasi berhasil disimpan.",
            "data": {
                "ok_verifikasi_id": ok_verifikasi_id,
                "ok_rencana_operasi_id": ok_rencana_operasi_id
            }
        }), 200

    except (InvalidOperation, ValueError, TypeError) as e:
        if conn:
            conn.rollback()

        return jsonify({
            "success": False,
            "msg": str(e)
        }), 400

    except Exception as e:
        if conn:
            conn.rollback()

        print("[ERROR UPDATE VERIFIKASI OK]", str(e))

        return jsonify({
            "success": False,
            "msg": "Terjadi kesalahan saat memperbarui verifikasi rencana operasi."
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()


# =========================================================
# GET DATA POPUP SIGN IN BEDAH CENTRAL
# =========================================================



@ok_list_pasien_api.route(
    "/sign-in/<int:ok_rencana_operasi_id>",
    methods=["GET"]
)
def get_popup_sign_in(ok_rencana_operasi_id):

    if "users_id" not in session:
        return jsonify({
            "success": False,
            "message": "Sesi login telah berakhir."
        }), 401

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # =================================================
        # 1. DATA RENCANA OPERASI DAN VERIFIKASI
        # =================================================

        cur.execute("""
            SELECT
                o.ok_rencana_operasi_id,
                o.ok_nomor_rencana,
                o.kunjungan_id,
                o.kunjungan_inap_id,
                o.pasien_id,

                p.no_rm,
                p.nama_lengkap,

                k.nomor_kunjungan,
                k.umur,

                o.ruangan_id,
                r.ruangan_nama,

                o.dokter_id,
                TRIM(CONCAT(
                    COALESCE(d.gelar_depan || ' ', ''),
                    COALESCE(d.nama_dokter, ''),
                    COALESCE(' ' || d.gelar_belakang, '')
                )) AS dokter_nama,

                v.ok_verifikasi_id,
                v.tanggal_verifikasi,
                v.status AS status_verifikasi

            FROM public.ok_rencana_operasi_trx o

            JOIN public.kunjungan_trx k
                ON k.kunjungan_id = o.kunjungan_id

            JOIN public.pasien_mst p
                ON p.pasien_id = o.pasien_id

            LEFT JOIN public.ruangan_mst r
                ON r.ruangan_id = o.ruangan_id

            LEFT JOIN public.dokter_mst d
                ON d.dokter_id = o.dokter_id

            JOIN public.ok_verifikasi_rencana_operasi v
                ON v.ok_rencana_operasi_id =
                   o.ok_rencana_operasi_id

            WHERE o.ok_rencana_operasi_id = %s

            LIMIT 1
        """, (ok_rencana_operasi_id,))

        row = cur.fetchone()

        if not row:
            return jsonify({
                "success": False,
                "message": "Data rencana operasi atau verifikasi tidak ditemukan."
            }), 404

        if str(row[15] or "").upper() != "VERIFIKASI":
            return jsonify({
                "success": False,
                "message": "Rencana operasi belum diverifikasi."
            }), 400

        ok_verifikasi_id = row[13]

        # =================================================
        # 2. MASTER CHECKLIST SIGN IN
        # =================================================

        cur.execute("""
            SELECT
                checklist_item_id,
                item_kode,
                item_nama,
                item_keterangan,
                item_urutan,
                is_wajib

            FROM public.ok_checklist_sigin_item_mst

            WHERE is_active = TRUE

            ORDER BY
                item_urutan ASC,
                checklist_item_id ASC
        """)

        checklist = [
            {
                "checklist_item_id": item[0],
                "item_kode": item[1],
                "item_nama": item[2],
                "item_keterangan": item[3],
                "item_urutan": item[4],
                "is_wajib": item[5],
                "hasil_pemeriksaan": None,
                "catatan": ""
            }
            for item in cur.fetchall()
        ]

        # =================================================
        # 2A. CEK TRANSAKSI SIGN IN BERDASARKAN VERIFIKASI
        # =================================================

        cur.execute("""
            SELECT
                ok_checklist_sign_id,
                tanggal_sign,
                users_id

            FROM public.ok_checklist_sigin_trx

            WHERE ok_verifikasi_id = %s

            ORDER BY ok_checklist_sign_id DESC
            LIMIT 1
        """, (ok_verifikasi_id,))

        sign_in_row = cur.fetchone()

        ok_checklist_sign_id = None
        tanggal_sign = None
        users_sign_in_id = None

        if sign_in_row:

            ok_checklist_sign_id = sign_in_row[0]
            tanggal_sign = sign_in_row[1]
            users_sign_in_id = sign_in_row[2]

            # =============================================
            # AMBIL DETAIL CHECKLIST YANG SUDAH TERSIMPAN
            # =============================================

            cur.execute("""
                SELECT
                    checklist_item_id,
                    hasil_pemeriksaan,
                    catatan

                FROM public.ok_checklist_sigin_detail_trx

                WHERE ok_checklist_sign_id = %s
            """, (ok_checklist_sign_id,))

            checklist_tersimpan = {
                item[0]: {
                    "hasil_pemeriksaan": item[1],
                    "catatan": item[2]
                }
                for item in cur.fetchall()
            }

            # =============================================
            # GABUNGKAN DATA CHECKLIST TERSIMPAN
            # KE MASTER CHECKLIST
            # =============================================

            for item in checklist:

                jawaban = checklist_tersimpan.get(
                    item["checklist_item_id"]
                )

                if jawaban:
                    item["hasil_pemeriksaan"] = (
                        jawaban["hasil_pemeriksaan"]
                    )

                    item["catatan"] = (
                        jawaban["catatan"] or ""
                    )

        # =================================================
        # 3. DETAIL TINDAKAN HASIL VERIFIKASI
        # =================================================

        cur.execute("""
            SELECT
                t.ok_verifikasi_tindakan_id,
                t.ok_rencana_operasi_detail_id,
                t.tindakan_id,
                t.nama_tindakan,
                t.qty,
                t.harga_satuan,
                t.subtotal

            FROM public.ok_verifikasi_rencana_operasi_tindakan t

            WHERE t.ok_verifikasi_id = %s

            ORDER BY
                t.ok_verifikasi_tindakan_id ASC
        """, (ok_verifikasi_id,))

        tindakan_rows = cur.fetchall()

        tindakan_list = []

        for tindakan in tindakan_rows:

            tindakan_list.append({
                "ok_verifikasi_tindakan_id": tindakan[0],
                "ok_rencana_operasi_detail_id": tindakan[1],
                "tindakan_id": tindakan[2],
                "nama_tindakan": tindakan[3],
                "qty": serialize_value(tindakan[4]),
                "harga_satuan": serialize_value(tindakan[5]),
                "subtotal": serialize_value(tindakan[6]),
                "komponen": []
            })

        # =================================================
        # 4. KOMPONEN HASIL VERIFIKASI
        # =================================================

        if tindakan_list:

            cur.execute("""
                SELECT
                    c.ok_verifikasi_tindakan_id,
                    c.ok_verifikasi_komponen_id,
                    c.tarif_komponen_id,
                    c.nama_komponen,
                    c.harga_satuan,
                    c.qty,
                    c.subtotal,
                    c.dokter_id

                FROM public.ok_verifikasi_rencana_operasi_komponen c

                JOIN public.ok_verifikasi_rencana_operasi_tindakan t
                    ON t.ok_verifikasi_tindakan_id =
                       c.ok_verifikasi_tindakan_id

                WHERE t.ok_verifikasi_id = %s

                ORDER BY
                    c.ok_verifikasi_tindakan_id ASC,
                    c.ok_verifikasi_komponen_id ASC
            """, (ok_verifikasi_id,))

            komponen_rows = cur.fetchall()

            komponen_map = {}

            for komponen in komponen_rows:

                parent_id = komponen[0]

                komponen_map.setdefault(parent_id, []).append({
                    "ok_verifikasi_komponen_id": komponen[1],
                    "tarif_komponen_id": komponen[2],
                    "nama_komponen": komponen[3],
                    "harga_satuan": serialize_value(komponen[4]),
                    "qty": serialize_value(komponen[5]),
                    "subtotal": serialize_value(komponen[6]),
                    "dokter_id": komponen[7]
                })

            for tindakan in tindakan_list:

                tindakan["komponen"] = komponen_map.get(
                    tindakan["ok_verifikasi_tindakan_id"],
                    []
                )

        # =================================================
        # 5. RESPONSE
        # =================================================

        return jsonify({
            "success": True,
            "message": "Data popup Sign In berhasil diambil.",

            "data": {

                # -----------------------------------------
                # DATA RENCANA OPERASI
                # -----------------------------------------

                "rencana_operasi": {
                    "ok_rencana_operasi_id": row[0],
                    "ok_nomor_rencana": row[1],
                    "kunjungan_id": row[2],
                    "kunjungan_inap_id": row[3],
                    "pasien_id": row[4],
                    "no_rm": row[5],
                    "nama_pasien": row[6],
                    "nomor_kunjungan": row[7],
                    "umur": row[8],
                    "ruangan_id": row[9],
                    "ruangan_nama": row[10],
                    "dokter_id": row[11],
                    "dokter_nama": row[12]
                },

                # -----------------------------------------
                # DATA VERIFIKASI
                # -----------------------------------------

                "verifikasi": {
                    "ok_verifikasi_id": row[13],
                    "tanggal_verifikasi": serialize_value(row[14]),
                    "status": row[15]
                },

                # -----------------------------------------
                # STATUS TRANSAKSI SIGN IN
                # -----------------------------------------

                "sign_in": {
                    "sudah_tersimpan": bool(ok_checklist_sign_id),
                    "ok_checklist_sign_id": ok_checklist_sign_id,
                    "tanggal_sign": serialize_value(tanggal_sign),
                    "users_id": users_sign_in_id
                },

                # -----------------------------------------
                # DETAIL TINDAKAN DAN KOMPONEN
                # -----------------------------------------

                "tindakan": tindakan_list,

                # -----------------------------------------
                # CHECKLIST SIGN IN
                # -----------------------------------------

                "checklist": checklist
            }

        }), 200

    except Exception as e:

        print("[ERROR GET POPUP SIGN IN OK]", str(e))

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()





# =========================================================
# SIMPAN SIGN IN BEDAH CENTRAL
# =========================================================
@ok_list_pasien_api.route("/sign-in/simpan", methods=["POST"])
def simpan_sign_in():

    user_id = session.get("users_id")

    if not user_id:
        return jsonify({
            "success": False,
            "msg": "Sesi login telah berakhir."
        }), 401

    data = request.get_json(silent=True) or {}

    ok_rencana_operasi_id = data.get("ok_rencana_operasi_id")
    daftar_checklist = data.get("checklist", [])

    if not ok_rencana_operasi_id:
        return jsonify({
            "success": False,
            "msg": "ID rencana operasi tidak ditemukan."
        }), 400

    if not isinstance(daftar_checklist, list) or not daftar_checklist:
        return jsonify({
            "success": False,
            "msg": "Checklist Sign In belum diisi."
        }), 400

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # =====================================================
        # 1. KUNCI DAN AMBIL DATA RENCANA OPERASI
        # =====================================================
        cur.execute("""
            SELECT
                o.ok_rencana_operasi_id,
                o.kunjungan_id,
                o.kunjungan_inap_id,
                o.pasien_id,
                o.dokter_id,
                o.ruangan_id,
                o.cara_bayar_id,
                o.instalasi_id,
                o.status
            FROM public.ok_rencana_operasi_trx o
            WHERE o.ok_rencana_operasi_id = %s
            FOR UPDATE
        """, (ok_rencana_operasi_id,))

        rencana = cur.fetchone()

        if not rencana:
            raise ValueError("Rencana operasi tidak ditemukan.")

        (
            rencana_id,
            kunjungan_id,
            kunjungan_inap_id,
            pasien_id,
            dokter_id,
            ruangan_asal_id,
            cara_bayar_id,
            instalasi_id,
            status_rencana
        ) = rencana

        if str(status_rencana).upper() != "VERIFIKASI":
            raise ValueError(
                "Rencana operasi belum diverifikasi atau status tidak valid."
            )

        # =====================================================
        # 2. CEK VERIFIKASI
        # =====================================================
        cur.execute("""
            SELECT
                ok_verifikasi_id
            FROM public.ok_verifikasi_rencana_operasi
            WHERE ok_rencana_operasi_id = %s
              AND UPPER(status) = 'VERIFIKASI'
            ORDER BY ok_verifikasi_id DESC
            LIMIT 1
        """, (rencana_id,))

        verifikasi = cur.fetchone()

        if not verifikasi:
            raise ValueError("Data verifikasi operasi tidak ditemukan.")

        ok_verifikasi_id = verifikasi[0]

        # =====================================================
        # 3. CEK DUPLIKASI SIGN IN
        # =====================================================
        cur.execute("""
            SELECT ok_kunjungan_id
            FROM public.ok_kunjungan_trx
            WHERE ok_rencana_operasi_id = %s
            LIMIT 1
        """, (rencana_id,))

        if cur.fetchone():
            raise ValueError(
                "Pasien sudah memiliki transaksi Sign In."
            )

        # =====================================================
        # 4. VALIDASI CHECKLIST
        # =====================================================
        cur.execute("""
            SELECT
                checklist_item_id,
                is_wajib
            FROM public.ok_checklist_sigin_item_mst
            WHERE is_active = TRUE
        """)

        master_checklist = {
            row[0]: row[1]
            for row in cur.fetchall()
        }

        checklist_dikirim = {}

        for item in daftar_checklist:

            checklist_item_id = item.get("checklist_item_id")
            hasil = item.get("hasil_pemeriksaan")
            catatan = item.get("catatan")

            if not checklist_item_id:
                raise ValueError("ID item checklist tidak valid.")

            checklist_item_id = int(checklist_item_id)

            if checklist_item_id not in master_checklist:
                raise ValueError(
                    f"Item checklist {checklist_item_id} tidak valid."
                )

            if checklist_item_id in checklist_dikirim:
                raise ValueError("Ada item checklist yang dikirim ganda.")

            if hasil not in ("YA", "TIDAK", "TIDAK_BERLAKU"):
                raise ValueError(
                    "Hasil pemeriksaan checklist tidak valid."
                )

            checklist_dikirim[checklist_item_id] = {
                "hasil": hasil,
                "catatan": catatan
            }

        for item_id, wajib in master_checklist.items():

            if wajib and item_id not in checklist_dikirim:
                raise ValueError(
                    f"Checklist wajib belum diisi: item ID {item_id}."
                )

        # =====================================================
        # 5. AMBIL KELAS PELAYANAN RUANGAN ASAL
        # =====================================================
        # Mengikuti ruangan pada rencana operasi.
        # Bukan ruangan Bedah Central ID 17.

        cur.execute("""
            SELECT kelas_pelayanan_id
            FROM public.ruangan_mst
            WHERE ruangan_id = %s
        """, (ruangan_asal_id,))

        ruangan = cur.fetchone()

        if not ruangan or not ruangan[0]:
            raise ValueError(
                f"Kelas pelayanan ruangan asal ID "
                f"{ruangan_asal_id} belum tersedia."
            )

        kelas_pelayanan_id = ruangan[0]

        # =====================================================
        # 5A. AMBIL PENJAMIN BERDASARKAN JENIS KUNJUNGAN
        # =====================================================
        if kunjungan_inap_id:
            cur.execute("""
                SELECT penjamin_id
                FROM public.kunjungan_inap_trx
                WHERE kunjungan_inap_id = %s
            """, (kunjungan_inap_id,))
        else:
            cur.execute("""
                SELECT penjamin_id
                FROM public.kunjungan_trx
                WHERE kunjungan_id = %s
            """, (kunjungan_id,))

        row_penjamin = cur.fetchone()

        if not row_penjamin:
            raise ValueError(
                "Data kunjungan untuk mengambil penjamin tidak ditemukan."
            )

        penjamin_id = row_penjamin[0]

        # =====================================================
        # 6. AMBIL DATA TINDAKAN HASIL VERIFIKASI
        # =====================================================
        cur.execute("""
            SELECT
                ok_verifikasi_tindakan_id,
                ok_rencana_operasi_detail_id,
                tindakan_id,
                nama_tindakan,
                qty,
                harga_satuan,
                subtotal
            FROM public.ok_verifikasi_rencana_operasi_tindakan
            WHERE ok_verifikasi_id = %s
            ORDER BY ok_verifikasi_tindakan_id
        """, (ok_verifikasi_id,))

        daftar_tindakan = cur.fetchall()

        if not daftar_tindakan:
            raise ValueError(
                "Data tindakan hasil verifikasi tidak ditemukan."
            )

        # =====================================================
        # 7. INSERT HEADER CHECKLIST SIGN IN
        # =====================================================
        cur.execute("""
            INSERT INTO public.ok_checklist_sigin_trx (
                ok_rencana_operasi_id,
                ok_verifikasi_id,
                users_id
            )
            VALUES (%s, %s, %s)
            RETURNING ok_checklist_sign_id
        """, (
            rencana_id,
            ok_verifikasi_id,
            user_id
        ))

        ok_checklist_sign_id = cur.fetchone()[0]

        # =====================================================
        # 8. INSERT DETAIL CHECKLIST SIGN IN
        # =====================================================
        for checklist_item_id, item in checklist_dikirim.items():

            cur.execute("""
                INSERT INTO public.ok_checklist_sigin_detail_trx (
                    ok_checklist_sign_id,
                    checklist_item_id,
                    hasil_pemeriksaan,
                    catatan
                )
                VALUES (%s, %s, %s, %s)
            """, (
                ok_checklist_sign_id,
                checklist_item_id,
                item["hasil"],
                item["catatan"]
            ))

        # =====================================================
        # 9. INSERT HEADER KUNJUNGAN OK
        # =====================================================
        cur.execute("""
            INSERT INTO public.ok_kunjungan_trx (
                ok_verifikasi_id,
                ok_rencana_operasi_id,
                tanggal_kunjungan,
                users_id,
                kunjungan_id,
                kunjungan_inap_id,
                ruangan_id,
                cara_bayar_id,
                kelas_pelayanan_id,
                penjamin_id
            )
            VALUES (
                %s, %s, CURRENT_TIMESTAMP, %s,
                %s, %s, %s, %s, %s, %s
            )
            RETURNING ok_kunjungan_id
        """, (
            ok_verifikasi_id,
            rencana_id,
            user_id,
            kunjungan_id,
            kunjungan_inap_id,
            ruangan_asal_id,
            cara_bayar_id,
            kelas_pelayanan_id,
            penjamin_id
        ))

        ok_kunjungan_id = cur.fetchone()[0]

        # =====================================================
        # 10. INSERT DETAIL OK DAN BILLING
        # =====================================================
        RUANGAN_BEDAH_CENTRAL_ID = 17

        daftar_detail_ok = []
        daftar_detail_billing = []

        for tindakan in daftar_tindakan:

            (
                ok_verifikasi_tindakan_id,
                ok_rencana_operasi_detail_id,
                tindakan_id,
                nama_tindakan,
                qty,
                harga_satuan,
                subtotal
            ) = tindakan

            qty = Decimal(str(qty))
            harga_satuan = Decimal(str(harga_satuan))
            subtotal = Decimal(str(subtotal))

            if qty <= 0:
                raise ValueError(
                    f"Qty tindakan {nama_tindakan} tidak valid."
                )

            if qty != qty.to_integral_value():
                raise ValueError(
                    f"Qty tindakan {nama_tindakan} harus berupa "
                    "bilangan bulat untuk billing."
                )

            # -------------------------------------------------
            # 10A. INSERT DETAIL TINDAKAN OK
            # -------------------------------------------------
            cur.execute("""
                INSERT INTO public.ok_kunjungan_detail (
                    ok_kunjungan_id,
                    ok_verifikasi_tindakan_id,
                    ok_rencana_operasi_detail_id,
                    tindakan_id,
                    nama_tindakan,
                    qty,
                    harga_satuan,
                    subtotal
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                RETURNING ok_kunjungan_detail_id
            """, (
                ok_kunjungan_id,
                ok_verifikasi_tindakan_id,
                ok_rencana_operasi_detail_id,
                tindakan_id,
                nama_tindakan,
                qty,
                harga_satuan,
                subtotal
            ))

            ok_kunjungan_detail_id = cur.fetchone()[0]
            daftar_detail_ok.append(ok_kunjungan_detail_id)

            # -------------------------------------------------
            # 10B. AMBIL TARIF TINDAKAN DARI DETAIL RENCANA OK
            # -------------------------------------------------
            cur.execute("""
                SELECT
                    tarif_tindakan_id
                FROM public.ok_rencana_operasi_detail_trx
                WHERE ok_rencana_operasi_detail_id = %s
                LIMIT 1
            """, (ok_rencana_operasi_detail_id,))

            tarif = cur.fetchone()

            if not tarif or not tarif[0]:
                raise ValueError(
                    f"Tarif tindakan untuk {nama_tindakan} "
                    "tidak ditemukan pada detail rencana operasi."
                )

            tarif_tindakan_id = tarif[0]

            # -------------------------------------------------
            # 10C. INSERT DETAIL BILLING KUNJUNGAN
            # Harga dan subtotal dari hasil verifikasi.
            # Ruangan billing tetap ID 17.
            # -------------------------------------------------
            cur.execute("""
                INSERT INTO public.kunjungan_detail (
                    kunjungan_id,
                    tindakan_id,
                    ruangan_id,
                    instalasi_id,
                    dokter_id,
                    users_id,
                    cara_bayar_id,
                    penjamin_id,
                    kelas_pelayanan_id,
                    tanggal_tindakan,
                    jumlah,
                    harga,
                    subtotal,
                    source_modul,
                    kunjungan_inap_id,
                    ok_kunjungan_id
                )
                VALUES (
                    %s, %s, %s, %s, %s, %s, %s, %s,
                    %s, CURRENT_TIMESTAMP(0), %s, %s, %s,
                    %s, %s, %s
                )
                RETURNING kunjungan_detail_id
            """, (
                kunjungan_id,
                tindakan_id,
                RUANGAN_BEDAH_CENTRAL_ID,
                instalasi_id,
                dokter_id,
                user_id,
                cara_bayar_id,
                penjamin_id,
                kelas_pelayanan_id,
                int(qty),
                harga_satuan,
                subtotal,
                "BEDAH_CENTRAL",
                kunjungan_inap_id,
                ok_kunjungan_id
            ))

            kunjungan_detail_id = cur.fetchone()[0]
            daftar_detail_billing.append(kunjungan_detail_id)

            # -------------------------------------------------
            # 10D. AMBIL KOMPONEN HASIL VERIFIKASI
            # -------------------------------------------------
            cur.execute("""
                SELECT
                    ok_verifikasi_komponen_id,
                    tarif_komponen_id,
                    nama_komponen,
                    harga_satuan,
                    qty,
                    subtotal,
                    dokter_id
                FROM public.ok_verifikasi_rencana_operasi_komponen
                WHERE ok_verifikasi_tindakan_id = %s
                ORDER BY ok_verifikasi_komponen_id
            """, (ok_verifikasi_tindakan_id,))

            daftar_komponen = cur.fetchall()

            for komponen in daftar_komponen:

                (
                    ok_verifikasi_komponen_id,
                    tarif_komponen_id,
                    nama_komponen,
                    harga_komponen,
                    qty_komponen,
                    subtotal_komponen,
                    dokter_komponen_id
                ) = komponen

                harga_komponen = Decimal(str(harga_komponen))
                qty_komponen = Decimal(str(qty_komponen))
                subtotal_komponen = Decimal(str(subtotal_komponen))

                if not tarif_komponen_id:
                    raise ValueError(
                        f"Komponen {nama_komponen} belum memiliki "
                        "tarif komponen."
                    )

                # ---------------------------------------------
                # 10E. INSERT KOMPONEN TINDAKAN OK
                # ---------------------------------------------
                cur.execute("""
                    INSERT INTO public.ok_kunjungan_detail_komponen (
                        ok_kunjungan_detail_id,
                        ok_verifikasi_komponen_id,
                        tarif_komponen_id,
                        nama_komponen,
                        harga_satuan,
                        qty,
                        subtotal,
                        dokter_id
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                """, (
                    ok_kunjungan_detail_id,
                    ok_verifikasi_komponen_id,
                    tarif_komponen_id,
                    nama_komponen,
                    harga_komponen,
                    qty_komponen,
                    subtotal_komponen,
                    dokter_komponen_id
                ))

                # ---------------------------------------------
                # 10F. AMBIL TARIF DETAIL KOMPONEN
                # ---------------------------------------------
                cur.execute("""
                    SELECT
                        tarif_detail_id
                    FROM public.tarif_tindakan_komponen
                    WHERE tarif_tindakan_id = %s
                      AND komponen_tarif_id = %s
                    LIMIT 1
                """, (
                    tarif_tindakan_id,
                    tarif_komponen_id
                ))

                tarif_detail = cur.fetchone()

                if not tarif_detail:
                    raise ValueError(
                        f"Detail tarif untuk komponen "
                        f"{nama_komponen} tidak ditemukan."
                    )

                tarif_detail_id = tarif_detail[0]

                # ---------------------------------------------
                # 10G. INSERT KOMPONEN BILLING
                # Harga, qty, subtotal dan dokter dari verifikasi.
                # ---------------------------------------------
                dokter_billing_id = dokter_komponen_id or dokter_id

                cur.execute("""
                    INSERT INTO public.kunjungan_detail_komponen (
                        kunjungan_detail_id,
                        tarif_detail_id,
                        komponen_tarif_id,
                        dokter_id,
                        harga,
                        jumlah,
                        subtotal
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s)
                """, (
                    kunjungan_detail_id,
                    tarif_detail_id,
                    tarif_komponen_id,
                    dokter_billing_id,
                    harga_komponen,
                    int(qty_komponen),
                    subtotal_komponen
                ))

        # =====================================================
        # 11. UPDATE STATUS RENCANA OPERASI
        # =====================================================
        # Tidak mengubah updated_at karena kolom tersebut
        # tidak tersedia pada ok_rencana_operasi_trx.
        cur.execute("""
            UPDATE public.ok_rencana_operasi_trx
            SET status = 'SEDANG OPERASI'
            WHERE ok_rencana_operasi_id = %s
        """, (rencana_id,))

        if cur.rowcount != 1:
            raise ValueError(
                "Gagal memperbarui status rencana operasi."
            )

        # =====================================================
        # 12. COMMIT SELURUH TRANSAKSI
        # =====================================================
        conn.commit()

        return jsonify({
            "success": True,
            "msg": "Sign In Bedah Central berhasil disimpan.",
            "data": {
                "ok_checklist_sign_id": ok_checklist_sign_id,
                "ok_kunjungan_id": ok_kunjungan_id,
                "ok_rencana_operasi_id": rencana_id,
                "ok_verifikasi_id": ok_verifikasi_id,
                "status": "SEDANG OPERASI",
                "ok_kunjungan_detail_ids": daftar_detail_ok,
                "kunjungan_detail_ids": daftar_detail_billing
            }
        }), 200

    except (ValueError, InvalidOperation, TypeError) as e:

        if conn:
            conn.rollback()

        return jsonify({
            "success": False,
            "msg": str(e)
        }), 400

    except Exception as e:

        if conn:
            conn.rollback()

        print("[ERROR SIMPAN SIGN IN BEDAH CENTRAL]", str(e))

        return jsonify({
            "success": False,
            "msg": "Terjadi kesalahan saat menyimpan Sign In: " + str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()



# =========================================================
# UPDATE SIGN IN BEDAH CENTRAL
# HANYA UPDATE TRANSAKSI CHECKLIST SIGN IN
# =========================================================
@ok_list_pasien_api.route(
    "/sign-in/update",
    methods=["PUT"]
)
def update_sign_in():

    user_id = session.get("users_id")

    if not user_id:
        return jsonify({
            "success": False,
            "msg": "Sesi login telah berakhir."
        }), 401

    data = request.get_json(silent=True) or {}

    ok_rencana_operasi_id = data.get("ok_rencana_operasi_id")
    daftar_checklist = data.get("checklist", [])

    if not ok_rencana_operasi_id:
        return jsonify({
            "success": False,
            "msg": "ID rencana operasi tidak ditemukan."
        }), 400

    if not isinstance(daftar_checklist, list) or not daftar_checklist:
        return jsonify({
            "success": False,
            "msg": "Checklist Sign In belum diisi."
        }), 400

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # =====================================================
        # 1. AMBIL VERIFIKASI BERDASARKAN RENCANA OPERASI
        # =====================================================
        cur.execute("""
            SELECT
                ok_verifikasi_id
            FROM public.ok_verifikasi_rencana_operasi
            WHERE ok_rencana_operasi_id = %s
              AND UPPER(status) = 'VERIFIKASI'
            ORDER BY ok_verifikasi_id DESC
            LIMIT 1
        """, (ok_rencana_operasi_id,))

        verifikasi = cur.fetchone()

        if not verifikasi:
            raise ValueError(
                "Data verifikasi rencana operasi tidak ditemukan."
            )

        ok_verifikasi_id = verifikasi[0]

        # =====================================================
        # 2. CARI TRANSAKSI SIGN IN BERDASARKAN VERIFIKASI
        # =====================================================
        cur.execute("""
            SELECT
                ok_checklist_sign_id
            FROM public.ok_checklist_sigin_trx
            WHERE ok_verifikasi_id = %s
            ORDER BY ok_checklist_sign_id DESC
            LIMIT 1
            FOR UPDATE
        """, (ok_verifikasi_id,))

        sign_in = cur.fetchone()

        if not sign_in:
            raise ValueError(
                "Transaksi Sign In belum tersedia. "
                "Silakan lakukan Simpan Sign In terlebih dahulu."
            )

        ok_checklist_sign_id = sign_in[0]

        # =====================================================
        # 3. VALIDASI MASTER CHECKLIST
        # =====================================================
        cur.execute("""
            SELECT
                checklist_item_id,
                is_wajib
            FROM public.ok_checklist_sigin_item_mst
            WHERE is_active = TRUE
        """)

        master_checklist = {
            row[0]: row[1]
            for row in cur.fetchall()
        }

        checklist_dikirim = {}

        for item in daftar_checklist:

            checklist_item_id = item.get("checklist_item_id")
            hasil = item.get("hasil_pemeriksaan")
            catatan = item.get("catatan")

            if not checklist_item_id:
                raise ValueError(
                    "ID item checklist tidak valid."
                )

            checklist_item_id = int(checklist_item_id)

            if checklist_item_id not in master_checklist:
                raise ValueError(
                    f"Item checklist {checklist_item_id} tidak valid."
                )

            if checklist_item_id in checklist_dikirim:
                raise ValueError(
                    "Ada item checklist yang dikirim ganda."
                )

            if hasil not in ("YA", "TIDAK", "TIDAK_BERLAKU"):
                raise ValueError(
                    "Hasil pemeriksaan checklist tidak valid."
                )

            checklist_dikirim[checklist_item_id] = {
                "hasil": hasil,
                "catatan": catatan
            }

        # Validasi checklist wajib
        for item_id, wajib in master_checklist.items():

            if wajib and item_id not in checklist_dikirim:
                raise ValueError(
                    f"Checklist wajib belum diisi: item ID {item_id}."
                )

        # =====================================================
        # 4. UPDATE HEADER TRANSAKSI SIGN IN
        # =====================================================
        cur.execute("""
            UPDATE public.ok_checklist_sigin_trx
            SET
                tanggal_sign = CURRENT_TIMESTAMP(0),
                users_id = %s,
                updated_at = CURRENT_TIMESTAMP(0)
            WHERE ok_checklist_sign_id = %s
              AND ok_verifikasi_id = %s
        """, (
            user_id,
            ok_checklist_sign_id,
            ok_verifikasi_id
        ))

        if cur.rowcount != 1:
            raise ValueError(
                "Gagal memperbarui header transaksi Sign In."
            )

        # =====================================================
        # 5. UPDATE / INSERT DETAIL CHECKLIST
        # =====================================================
        jumlah_update = 0
        jumlah_insert = 0

        for checklist_item_id, item in checklist_dikirim.items():

            # Cari detail checklist yang sudah ada
            cur.execute("""
                SELECT
                    ok_checklist_sign_detail_id
                FROM public.ok_checklist_sigin_detail_trx
                WHERE ok_checklist_sign_id = %s
                  AND checklist_item_id = %s
                LIMIT 1
            """, (
                ok_checklist_sign_id,
                checklist_item_id
            ))

            detail_lama = cur.fetchone()

            if detail_lama:

                # ---------------------------------------------
                # UPDATE DETAIL YANG SUDAH ADA
                # ---------------------------------------------
                cur.execute("""
                    UPDATE public.ok_checklist_sigin_detail_trx
                    SET
                        hasil_pemeriksaan = %s,
                        catatan = %s,
                        updated_at = CURRENT_TIMESTAMP(0)
                    WHERE ok_checklist_sign_detail_id = %s
                """, (
                    item["hasil"],
                    item["catatan"],
                    detail_lama[0]
                ))

                jumlah_update += 1

            else:

                # ---------------------------------------------
                # INSERT DETAIL BARU JIKA BELUM ADA
                # ---------------------------------------------
                cur.execute("""
                    INSERT INTO public.ok_checklist_sigin_detail_trx (
                        ok_checklist_sign_id,
                        checklist_item_id,
                        hasil_pemeriksaan,
                        catatan
                    )
                    VALUES (%s, %s, %s, %s)
                """, (
                    ok_checklist_sign_id,
                    checklist_item_id,
                    item["hasil"],
                    item["catatan"]
                ))

                jumlah_insert += 1

        # =====================================================
        # 6. COMMIT
        # =====================================================
        conn.commit()

        return jsonify({
            "success": True,
            "msg": "Checklist Sign In berhasil diperbarui.",
            "data": {
                "ok_checklist_sign_id": ok_checklist_sign_id,
                "ok_verifikasi_id": ok_verifikasi_id,
                "jumlah_detail_update": jumlah_update,
                "jumlah_detail_insert": jumlah_insert
            }
        }), 200

    except (ValueError, TypeError) as e:

        if conn:
            conn.rollback()

        return jsonify({
            "success": False,
            "msg": str(e)
        }), 400

    except Exception as e:

        if conn:
            conn.rollback()

        print("[ERROR UPDATE SIGN IN BEDAH CENTRAL]", str(e))

        return jsonify({
            "success": False,
            "msg": "Terjadi kesalahan saat memperbarui Sign In: " + str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()

# ============================================================
# GET DETAIL TIME OUT BEDAH CENTRAL
# ============================================================

@ok_list_pasien_api.route(
    "/time-out/<int:ok_rencana_operasi_id>",
    methods=["GET"]
)
def get_time_out(ok_rencana_operasi_id):

    if "users_id" not in session:
        return jsonify({
            "success": False,
            "msg": "Sesi login telah berakhir."
        }), 401

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # -------------------------------------------------
        # 1. AMBIL DATA RENCANA OPERASI DAN PASIEN
        # -------------------------------------------------
        cur.execute(f"""
            SELECT *
            FROM (
                {BASE_QUERY}
            ) data_ok
            WHERE data_ok.ok_rencana_operasi_id = %s
            LIMIT 1
        """, (ok_rencana_operasi_id,))

        row = cur.fetchone()

        if not row:
            return jsonify({
                "success": False,
                "msg": "Rencana operasi tidak ditemukan."
            }), 404

        columns = [desc[0] for desc in cur.description]

        rencana = {
            columns[i]: serialize_value(row[i])
            for i in range(len(columns))
        }

        # -------------------------------------------------
        # 2. AMBIL DATA VERIFIKASI TERAKHIR
        # -------------------------------------------------
        cur.execute("""
            SELECT
                ok_verifikasi_id,
                tanggal_verifikasi,
                status,
                keterangan
            FROM public.ok_verifikasi_rencana_operasi
            WHERE ok_rencana_operasi_id = %s
              AND UPPER(status) = 'VERIFIKASI'
            ORDER BY ok_verifikasi_id DESC
            LIMIT 1
        """, (ok_rencana_operasi_id,))

        row_verifikasi = cur.fetchone()

        if not row_verifikasi:
            return jsonify({
                "success": False,
                "msg": "Rencana operasi belum diverifikasi."
            }), 400

        verifikasi = {
            "ok_verifikasi_id": row_verifikasi[0],
            "tanggal_verifikasi": serialize_value(row_verifikasi[1]),
            "status": row_verifikasi[2],
            "keterangan": row_verifikasi[3]
        }

        # -------------------------------------------------
        # 3. AMBIL HEADER TIME OUT BESERTA NAMA PETUGAS
        # -------------------------------------------------
        cur.execute("""
            SELECT
                t.ok_time_out_id,
                t.ok_rencana_operasi_id,
                t.ok_verifikasi_id,
                t.pegawai_id,
                t.dokter_bedah_id,
                t.dokter_anestesi_id,
                t.tanggal_time_out,

                p.nama_lengkap AS perawat_sirkuler_nama,

                CONCAT_WS(' ',
                    NULLIF(TRIM(db.gelar_depan), ''),
                    NULLIF(TRIM(db.nama_dokter), ''),
                    NULLIF(TRIM(db.gelar_belakang), '')
                ) AS dokter_bedah_nama,

                CONCAT_WS(' ',
                    NULLIF(TRIM(da.gelar_depan), ''),
                    NULLIF(TRIM(da.nama_dokter), ''),
                    NULLIF(TRIM(da.gelar_belakang), '')
                ) AS dokter_anestesi_nama

            FROM public.ok_time_out_trx t

            LEFT JOIN public.pegawai_mst p
                ON p.pegawai_id = t.pegawai_id

            LEFT JOIN public.dokter_mst db
                ON db.dokter_id = t.dokter_bedah_id

            LEFT JOIN public.dokter_mst da
                ON da.dokter_id = t.dokter_anestesi_id

            WHERE t.ok_rencana_operasi_id = %s
            ORDER BY t.ok_time_out_id DESC
            LIMIT 1
        """, (ok_rencana_operasi_id,))

        row_timeout = cur.fetchone()

        time_out = None
        checklist = []

        if row_timeout:

            time_out = {
                "sudah_tersimpan": True,
                "ok_time_out_id": row_timeout[0],
                "ok_rencana_operasi_id": row_timeout[1],
                "ok_verifikasi_id": row_timeout[2],
                "pegawai_id": row_timeout[3],
                "dokter_bedah_id": row_timeout[4],
                "dokter_anestesi_id": row_timeout[5],
                "tanggal_time_out": serialize_value(row_timeout[6]),

                # Nama petugas untuk ditampilkan kembali
                "perawat_sirkuler_nama": row_timeout[7],
                "dokter_bedah_nama": row_timeout[8],
                "dokter_anestesi_nama": row_timeout[9]
            }

            # ---------------------------------------------
            # 4. AMBIL DETAIL CHECKLIST TIME OUT
            # ---------------------------------------------
            cur.execute("""
                SELECT
                    kode_pemeriksaan,
                    kode_sub_pemeriksaan,
                    status_pemeriksaan,
                    jawaban
                FROM public.ok_time_out_detail_trx
                WHERE ok_time_out_id = %s
                ORDER BY ok_time_out_detail_id ASC
            """, (row_timeout[0],))

            checklist = [
                {
                    "kode_pemeriksaan": item[0],
                    "kode_sub_pemeriksaan": item[1],
                    "status_pemeriksaan": item[2],
                    "jawaban": item[3]
                }
                for item in cur.fetchall()
            ]

        else:
            time_out = {
                "sudah_tersimpan": False
            }

        # -------------------------------------------------
        # 5. RESPONSE
        # -------------------------------------------------
        return jsonify({
            "success": True,
            "data": {
                "rencana_operasi": {
                    "ok_rencana_operasi_id":
                        rencana.get("ok_rencana_operasi_id"),

                    "ok_nomor_rencana":
                        rencana.get("ok_nomor_rencana"),

                    "no_rm":
                        rencana.get("no_rm"),

                    "nama_pasien":
                        rencana.get("nama_lengkap"),

                    "nomor_kunjungan":
                        rencana.get("nomor_kunjungan"),

                    "dokter_nama":
                        rencana.get("dokter_nama"),

                    "ruangan_nama":
                        rencana.get("ruangan_nama")
                },

                "verifikasi": verifikasi,
                "time_out": time_out,
                "checklist": checklist
            }
        }), 200

    except Exception as e:
        print("[ERROR GET TIME OUT]", str(e))

        return jsonify({
            "success": False,
            "msg": "Gagal mengambil data Time Out: " + str(e)
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()


# ============================================================
# SIMPAN TIME OUT BEDAH CENTRAL
# ============================================================

@ok_list_pasien_api.route("/time-out/simpan", methods=["POST"])
def simpan_time_out():

    user_id = session.get("users_id")

    if not user_id:
        return jsonify({
            "success": False,
            "msg": "Sesi login telah berakhir."
        }), 401

    data = request.get_json(silent=True) or {}

    ok_rencana_operasi_id = data.get("ok_rencana_operasi_id")

    pegawai_id = data.get("pegawai_id")
    dokter_bedah_id = data.get("dokter_bedah_id")
    dokter_anestesi_id = data.get("dokter_anestesi_id")

    tanggal_time_out = data.get("tanggal_time_out")
    daftar_checklist = data.get("checklist", [])

    # ========================================================
    # VALIDASI INPUT
    # ========================================================

    if not ok_rencana_operasi_id:
        return jsonify({
            "success": False,
            "msg": "ID rencana operasi tidak ditemukan."
        }), 400

    if not pegawai_id or not dokter_bedah_id or not dokter_anestesi_id:
        return jsonify({
            "success": False,
            "msg": "Identitas perawat dan dokter harus lengkap."
        }), 400

    if not tanggal_time_out:
        return jsonify({
            "success": False,
            "msg": "Tanggal Time Out belum diisi."
        }), 400

    if not isinstance(daftar_checklist, list) or not daftar_checklist:
        return jsonify({
            "success": False,
            "msg": "Checklist Time Out belum diisi."
        }), 400

    conn = None
    cur = None

    try:

        conn = get_db()
        cur = conn.cursor()

        # ====================================================
        # 1. CEK RENCANA OPERASI
        # ====================================================

        cur.execute("""
            SELECT
                ok_rencana_operasi_id,
                status
            FROM public.ok_rencana_operasi_trx
            WHERE ok_rencana_operasi_id = %s
            FOR UPDATE
        """, (ok_rencana_operasi_id,))

        rencana = cur.fetchone()

        if not rencana:
            raise ValueError("Rencana operasi tidak ditemukan.")

        rencana_id = rencana[0]
        status_rencana = rencana[1]

        if str(status_rencana).upper() != "SEDANG OPERASI":
            raise ValueError(
                "Time Out hanya dapat dilakukan ketika status operasi SEDANG OPERASI."
            )

        # ====================================================
        # 2. AMBIL VERIFIKASI YANG SESUAI
        # ====================================================

        cur.execute("""
            SELECT
                ok_verifikasi_id
            FROM public.ok_verifikasi_rencana_operasi
            WHERE ok_rencana_operasi_id = %s
              AND UPPER(status) = 'VERIFIKASI'
            ORDER BY ok_verifikasi_id DESC
            LIMIT 1
        """, (rencana_id,))

        verifikasi = cur.fetchone()

        if not verifikasi:
            raise ValueError(
                "Data verifikasi rencana operasi tidak ditemukan."
            )

        ok_verifikasi_id = verifikasi[0]

        # ====================================================
        # 3. VALIDASI CHECKLIST
        # ====================================================

        checklist_valid = []
        kode_dikirim = set()

        for item in daftar_checklist:

            if not isinstance(item, dict):
                raise ValueError("Format checklist tidak valid.")

            kode = item.get("kode_pemeriksaan")
            sub_kode = item.get("kode_sub_pemeriksaan")

            status = item.get("status_pemeriksaan")
            jawaban = item.get("jawaban")

            if not kode:
                raise ValueError(
                    "Kode pemeriksaan checklist tidak ditemukan."
                )

            if status not in (None, "", "SUDAH", "BELUM"):
                raise ValueError(
                    f"Status pemeriksaan {kode} tidak valid."
                )

            if not status and not jawaban:
                raise ValueError(
                    f"Checklist {kode} belum memiliki jawaban."
                )

            key = (kode, sub_kode)

            if key in kode_dikirim:
                raise ValueError(
                    f"Checklist {kode} dikirim lebih dari satu kali."
                )

            kode_dikirim.add(key)

            checklist_valid.append({
                "kode": kode,
                "sub_kode": sub_kode,
                "status": status or None,
                "jawaban": jawaban or None
            })

        # ====================================================
        # 4. INSERT HEADER TIME OUT
        # ====================================================

        cur.execute("""
            INSERT INTO public.ok_time_out_trx (
                ok_rencana_operasi_id,
                ok_verifikasi_id,
                pegawai_id,
                dokter_bedah_id,
                dokter_anestesi_id,
                tanggal_time_out,
                users_id
            )
            VALUES (
                %s, %s, %s, %s, %s, %s, %s
            )
            RETURNING ok_time_out_id
        """, (
            rencana_id,
            ok_verifikasi_id,
            pegawai_id,
            dokter_bedah_id,
            dokter_anestesi_id,
            tanggal_time_out,
            user_id
        ))

        ok_time_out_id = cur.fetchone()[0]

        # ====================================================
        # 5. INSERT DETAIL CHECKLIST TIME OUT
        # ====================================================

        for item in checklist_valid:

            cur.execute("""
                INSERT INTO public.ok_time_out_detail_trx (
                    ok_time_out_id,
                    kode_pemeriksaan,
                    kode_sub_pemeriksaan,
                    status_pemeriksaan,
                    jawaban
                )
                VALUES (%s, %s, %s, %s, %s)
            """, (
                ok_time_out_id,
                item["kode"],
                item["sub_kode"],
                item["status"],
                item["jawaban"]
            ))

        # ====================================================
        # 6. COMMIT
        # ====================================================

        conn.commit()

        return jsonify({
            "success": True,
            "msg": "Time Out berhasil disimpan.",
            "data": {
                "ok_time_out_id": ok_time_out_id,
                "ok_rencana_operasi_id": rencana_id,
                "ok_verifikasi_id": ok_verifikasi_id,
                "jumlah_checklist": len(checklist_valid)
            }
        }), 200

    except (ValueError, TypeError) as e:

        if conn:
            conn.rollback()

        return jsonify({
            "success": False,
            "msg": str(e)
        }), 400

    except Exception as e:

        if conn:
            conn.rollback()

        print("[ERROR SIMPAN TIME OUT BEDAH CENTRAL]", str(e))

        return jsonify({
            "success": False,
            "msg": "Terjadi kesalahan saat menyimpan Time Out: " + str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()




# =========================================================
# UPDATE TIME OUT BEDAH CENTRAL
# =========================================================
@ok_list_pasien_api.route(
    "/time-out/update/<int:ok_time_out_id>",
    methods=["PUT"]
)
def update_time_out(ok_time_out_id):

    user_id = session.get("users_id")

    if not user_id:
        return jsonify({
            "success": False,
            "msg": "Sesi login telah berakhir."
        }), 401

    data = request.get_json(silent=True) or {}

    ok_rencana_operasi_id = data.get("ok_rencana_operasi_id")
    ok_verifikasi_id = data.get("ok_verifikasi_id")
    pegawai_id = data.get("pegawai_id")
    dokter_bedah_id = data.get("dokter_bedah_id")
    dokter_anestesi_id = data.get("dokter_anestesi_id")
    tanggal_time_out = data.get("tanggal_time_out")
    daftar_checklist = data.get("checklist") or []

    # -----------------------------------------------------
    # 1. VALIDASI HEADER
    # -----------------------------------------------------

    if not all([
        ok_rencana_operasi_id,
        ok_verifikasi_id,
        pegawai_id,
        dokter_bedah_id,
        dokter_anestesi_id,
        tanggal_time_out
    ]):
        return jsonify({
            "success": False,
            "msg": "Seluruh data Time Out wajib diisi."
        }), 400

    # -----------------------------------------------------
    # 2. VALIDASI TANGGAL
    # -----------------------------------------------------

    try:
        try:
            tanggal_time_out = datetime.strptime(
                tanggal_time_out,
                "%Y-%m-%dT%H:%M"
            )
        except (ValueError, TypeError):
            tanggal_time_out = datetime.fromisoformat(
                tanggal_time_out
            )

    except (ValueError, TypeError):
        return jsonify({
            "success": False,
            "msg": "Format tanggal Time Out tidak valid."
        }), 400

    # -----------------------------------------------------
    # 3. VALIDASI CHECKLIST
    # -----------------------------------------------------

    if not isinstance(daftar_checklist, list) or not daftar_checklist:
        return jsonify({
            "success": False,
            "msg": "Checklist Time Out wajib diisi."
        }), 400

    checklist_valid = []
    kode_dikirim = set()

    try:
        for item in daftar_checklist:

            if not isinstance(item, dict):
                raise ValueError(
                    "Format checklist tidak valid."
                )

            kode = item.get("kode_pemeriksaan")
            sub_kode = item.get("kode_sub_pemeriksaan")

            status = item.get("status_pemeriksaan")
            jawaban = item.get("jawaban")

            if not kode:
                raise ValueError(
                    "Kode pemeriksaan checklist tidak ditemukan."
                )

            if status not in (None, "", "SUDAH", "BELUM"):
                raise ValueError(
                    f"Status pemeriksaan {kode} tidak valid."
                )

            if not status and not jawaban:
                raise ValueError(
                    f"Checklist {kode} belum memiliki jawaban."
                )

            key = (kode, sub_kode)

            if key in kode_dikirim:
                raise ValueError(
                    f"Checklist {kode} dikirim lebih dari satu kali."
                )

            kode_dikirim.add(key)

            checklist_valid.append({
                "kode": kode,
                "sub_kode": sub_kode,
                "status": status or None,
                "jawaban": jawaban or None
            })

    except (ValueError, TypeError) as e:
        return jsonify({
            "success": False,
            "msg": str(e)
        }), 400

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # -------------------------------------------------
        # 4. KUNCI DATA TIME OUT
        # -------------------------------------------------

        cur.execute("""
            SELECT
                ok_time_out_id,
                ok_rencana_operasi_id,
                ok_verifikasi_id
            FROM public.ok_time_out_trx
            WHERE ok_time_out_id = %s
            FOR UPDATE
        """, (ok_time_out_id,))

        timeout = cur.fetchone()

        if not timeout:
            raise ValueError(
                "Data Time Out tidak ditemukan."
            )

        # -------------------------------------------------
        # 5. VALIDASI RELASI RENCANA DAN VERIFIKASI
        # -------------------------------------------------

        cur.execute("""
            SELECT 1
            FROM public.ok_verifikasi_rencana_operasi
            WHERE ok_verifikasi_id = %s
              AND ok_rencana_operasi_id = %s
        """, (
            ok_verifikasi_id,
            ok_rencana_operasi_id
        ))

        if not cur.fetchone():
            raise ValueError(
                "Data verifikasi tidak sesuai dengan rencana operasi."
            )

        # -------------------------------------------------
        # 6. UPDATE HEADER TIME OUT
        # -------------------------------------------------

        cur.execute("""
            UPDATE public.ok_time_out_trx
            SET
                ok_rencana_operasi_id = %s,
                ok_verifikasi_id = %s,
                pegawai_id = %s,
                dokter_bedah_id = %s,
                dokter_anestesi_id = %s,
                tanggal_time_out = %s,
                users_id = %s,
                updated_at = CURRENT_TIMESTAMP
            WHERE ok_time_out_id = %s
        """, (
            ok_rencana_operasi_id,
            ok_verifikasi_id,
            pegawai_id,
            dokter_bedah_id,
            dokter_anestesi_id,
            tanggal_time_out,
            user_id,
            ok_time_out_id
        ))

        # -------------------------------------------------
        # 7. HAPUS DETAIL CHECKLIST LAMA
        # -------------------------------------------------

        cur.execute("""
            DELETE FROM public.ok_time_out_detail_trx
            WHERE ok_time_out_id = %s
        """, (ok_time_out_id,))

        # -------------------------------------------------
        # 8. INSERT ULANG DETAIL CHECKLIST TERBARU
        # -------------------------------------------------

        for item in checklist_valid:

            cur.execute("""
                INSERT INTO public.ok_time_out_detail_trx (
                    ok_time_out_id,
                    kode_pemeriksaan,
                    kode_sub_pemeriksaan,
                    status_pemeriksaan,
                    jawaban
                )
                VALUES (%s, %s, %s, %s, %s)
            """, (
                ok_time_out_id,
                item["kode"],
                item["sub_kode"],
                item["status"],
                item["jawaban"]
            ))

        # -------------------------------------------------
        # 9. COMMIT
        # -------------------------------------------------

        conn.commit()

        return jsonify({
            "success": True,
            "msg": "Data Time Out berhasil diperbarui.",
            "data": {
                "ok_time_out_id": ok_time_out_id,
                "ok_rencana_operasi_id": ok_rencana_operasi_id,
                "ok_verifikasi_id": ok_verifikasi_id,
                "jumlah_checklist": len(checklist_valid)
            }
        }), 200

    except (ValueError, TypeError) as e:

        if conn:
            conn.rollback()

        return jsonify({
            "success": False,
            "msg": str(e)
        }), 400

    except Exception as e:

        if conn:
            conn.rollback()

        print(
            "[ERROR UPDATE TIME OUT BEDAH CENTRAL]",
            str(e)
        )

        return jsonify({
            "success": False,
            "msg": "Terjadi kesalahan saat memperbarui Time Out: " + str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()




# ============================================================
# GET SIGN OUT BEDAH CENTRAL
# ============================================================

@ok_list_pasien_api.route(
    "/sign-out/<int:ok_rencana_operasi_id>",
    methods=["GET"]
)
def get_sign_out(ok_rencana_operasi_id):

    if "users_id" not in session:
        return jsonify({
            "success": False,
            "msg": "Sesi login telah berakhir."
        }), 401

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # -------------------------------------------------
        # 1. AMBIL DATA RENCANA OPERASI DAN PASIEN
        # -------------------------------------------------
        cur.execute(f"""
            SELECT *
            FROM (
                {BASE_QUERY}
            ) data_ok
            WHERE data_ok.ok_rencana_operasi_id = %s
            LIMIT 1
        """, (ok_rencana_operasi_id,))

        row = cur.fetchone()

        if not row:
            return jsonify({
                "success": False,
                "msg": "Rencana operasi tidak ditemukan."
            }), 404

        columns = [desc[0] for desc in cur.description]

        rencana = {
            columns[i]: serialize_value(row[i])
            for i in range(len(columns))
        }

        # -------------------------------------------------
        # 2. AMBIL VERIFIKASI TERAKHIR
        # -------------------------------------------------
        cur.execute("""
            SELECT
                ok_verifikasi_id,
                tanggal_verifikasi,
                status,
                keterangan
            FROM public.ok_verifikasi_rencana_operasi
            WHERE ok_rencana_operasi_id = %s
              AND UPPER(status) = 'VERIFIKASI'
            ORDER BY ok_verifikasi_id DESC
            LIMIT 1
        """, (ok_rencana_operasi_id,))

        row_verifikasi = cur.fetchone()

        if not row_verifikasi:
            return jsonify({
                "success": False,
                "msg": "Rencana operasi belum diverifikasi."
            }), 400

        verifikasi = {
            "ok_verifikasi_id": row_verifikasi[0],
            "tanggal_verifikasi": serialize_value(row_verifikasi[1]),
            "status": row_verifikasi[2],
            "keterangan": row_verifikasi[3]
        }

        # -------------------------------------------------
        # 3. AMBIL HEADER SIGN OUT DAN NAMA PETUGAS
        # -------------------------------------------------
        cur.execute("""
            SELECT
                s.ok_sign_out_id,
                s.ok_rencana_operasi_id,
                s.ok_verifikasi_id,
                s.pegawai_id,
                s.dokter_bedah_id,
                s.dokter_anestesi_id,
                s.tanggal_sign_out,
                s.diagnosa_post_op,

                p.nama_lengkap AS perawat_sirkuler_nama,

                CONCAT_WS(' ',
                    NULLIF(TRIM(db.gelar_depan), ''),
                    NULLIF(TRIM(db.nama_dokter), ''),
                    NULLIF(TRIM(db.gelar_belakang), '')
                ) AS dokter_bedah_nama,

                CONCAT_WS(' ',
                    NULLIF(TRIM(da.gelar_depan), ''),
                    NULLIF(TRIM(da.nama_dokter), ''),
                    NULLIF(TRIM(da.gelar_belakang), '')
                ) AS dokter_anestesi_nama

            FROM public.ok_sign_out_trx s

            LEFT JOIN public.pegawai_mst p
                ON p.pegawai_id = s.pegawai_id

            LEFT JOIN public.dokter_mst db
                ON db.dokter_id = s.dokter_bedah_id

            LEFT JOIN public.dokter_mst da
                ON da.dokter_id = s.dokter_anestesi_id

            WHERE s.ok_rencana_operasi_id = %s
            ORDER BY s.ok_sign_out_id DESC
            LIMIT 1
        """, (ok_rencana_operasi_id,))

        row_sign_out = cur.fetchone()

        sign_out = None
        checklist = []

        if row_sign_out:

            sign_out = {
                "sudah_tersimpan": True,
                "ok_sign_out_id": row_sign_out[0],
                "ok_rencana_operasi_id": row_sign_out[1],
                "ok_verifikasi_id": row_sign_out[2],
                "pegawai_id": row_sign_out[3],
                "dokter_bedah_id": row_sign_out[4],
                "dokter_anestesi_id": row_sign_out[5],
                "tanggal_sign_out": serialize_value(row_sign_out[6]),
                "diagnosa_post_op": row_sign_out[7],

                "perawat_sirkuler_nama": row_sign_out[8],
                "dokter_bedah_nama": row_sign_out[9],
                "dokter_anestesi_nama": row_sign_out[10]
            }

            # ---------------------------------------------
            # 4. AMBIL DETAIL CHECKLIST SIGN OUT
            # ---------------------------------------------
            cur.execute("""
                SELECT
                    kode_pemeriksaan,
                    kode_sub_pemeriksaan,
                    status_pemeriksaan,
                    jawaban
                FROM public.ok_sign_out_detail_trx
                WHERE ok_sign_out_id = %s
                ORDER BY ok_sign_out_detail_id ASC
            """, (row_sign_out[0],))

            checklist = [
                {
                    "kode_pemeriksaan": item[0],
                    "kode_sub_pemeriksaan": item[1],
                    "status_pemeriksaan": item[2],
                    "jawaban": item[3]
                }
                for item in cur.fetchall()
            ]

        else:
            sign_out = {
                "sudah_tersimpan": False
            }

        # -------------------------------------------------
        # 5. RESPONSE
        # -------------------------------------------------
        return jsonify({
            "success": True,
            "data": {
                "rencana_operasi": {
                    "ok_rencana_operasi_id":
                        rencana.get("ok_rencana_operasi_id"),

                    "ok_nomor_rencana":
                        rencana.get("ok_nomor_rencana"),

                    "no_rm":
                        rencana.get("no_rm"),

                    "nama_pasien":
                        rencana.get("nama_lengkap"),

                    "nomor_kunjungan":
                        rencana.get("nomor_kunjungan"),

                    "dokter_nama":
                        rencana.get("dokter_nama"),

                    "ruangan_nama":
                        rencana.get("ruangan_nama")
                },

                "verifikasi": verifikasi,
                "sign_out": sign_out,
                "checklist": checklist
            }
        }), 200

    except Exception as e:
        print("[ERROR GET SIGN OUT]", str(e))

        return jsonify({
            "success": False,
            "msg": "Gagal mengambil data Sign Out: " + str(e)
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()



# ============================================================
# SIMPAN SIGN OUT BEDAH CENTRAL
# ============================================================

@ok_list_pasien_api.route(
    "/sign-out/simpan",
    methods=["POST"]
)
def simpan_sign_out():

    user_id = session.get("users_id")

    if not user_id:
        return jsonify({
            "success": False,
            "msg": "Sesi login telah berakhir."
        }), 401

    data = request.get_json(silent=True) or {}

    ok_rencana_operasi_id = data.get("ok_rencana_operasi_id")

    pegawai_id = data.get("pegawai_id")
    dokter_bedah_id = data.get("dokter_bedah_id")
    dokter_anestesi_id = data.get("dokter_anestesi_id")

    tanggal_sign_out = data.get("tanggal_sign_out")
    diagnosa_post_op = data.get("diagnosa_post_op")

    daftar_checklist = data.get("checklist", [])

    # ========================================================
    # 1. VALIDASI INPUT
    # ========================================================

    if not ok_rencana_operasi_id:
        return jsonify({
            "success": False,
            "msg": "ID rencana operasi tidak ditemukan."
        }), 400

    if not pegawai_id or not dokter_bedah_id or not dokter_anestesi_id:
        return jsonify({
            "success": False,
            "msg": "Identitas perawat dan dokter harus lengkap."
        }), 400

    if not tanggal_sign_out:
        return jsonify({
            "success": False,
            "msg": "Tanggal Sign Out belum diisi."
        }), 400

    if not isinstance(daftar_checklist, list) or not daftar_checklist:
        return jsonify({
            "success": False,
            "msg": "Checklist Sign Out belum diisi."
        }), 400

    # ========================================================
    # 2. VALIDASI CHECKLIST
    # ========================================================

    checklist_valid = []
    kode_dikirim = set()

    for item in daftar_checklist:

        if not isinstance(item, dict):
            return jsonify({
                "success": False,
                "msg": "Format checklist tidak valid."
            }), 400

        kode = item.get("kode_pemeriksaan")
        sub_kode = item.get("kode_sub_pemeriksaan")

        status = item.get("status_pemeriksaan")
        jawaban = item.get("jawaban")

        if not kode:
            return jsonify({
                "success": False,
                "msg": "Kode pemeriksaan checklist tidak ditemukan."
            }), 400

        if status not in (None, "", "SUDAH", "BELUM"):
            return jsonify({
                "success": False,
                "msg": f"Status pemeriksaan {kode} tidak valid."
            }), 400

        if not status and not jawaban:
            return jsonify({
                "success": False,
                "msg": f"Checklist {kode} belum memiliki jawaban."
            }), 400

        key = (kode, sub_kode)

        if key in kode_dikirim:
            return jsonify({
                "success": False,
                "msg": f"Checklist {kode} dikirim lebih dari satu kali."
            }), 400

        kode_dikirim.add(key)

        checklist_valid.append({
            "kode": kode,
            "sub_kode": sub_kode,
            "status": status or None,
            "jawaban": jawaban or None
        })

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # ====================================================
        # 3. CEK RENCANA OPERASI
        # ====================================================

        cur.execute("""
            SELECT
                ok_rencana_operasi_id,
                status
            FROM public.ok_rencana_operasi_trx
            WHERE ok_rencana_operasi_id = %s
            FOR UPDATE
        """, (ok_rencana_operasi_id,))

        rencana = cur.fetchone()

        if not rencana:
            raise ValueError("Rencana operasi tidak ditemukan.")

        rencana_id = rencana[0]
        status_rencana = rencana[1]

        if str(status_rencana).upper() != "SEDANG OPERASI":
            raise ValueError(
                "Sign Out hanya dapat dilakukan ketika status operasi SEDANG OPERASI."
            )

        # ====================================================
        # 4. AMBIL VERIFIKASI TERAKHIR
        # ====================================================

        cur.execute("""
            SELECT ok_verifikasi_id
            FROM public.ok_verifikasi_rencana_operasi
            WHERE ok_rencana_operasi_id = %s
              AND UPPER(status) = 'VERIFIKASI'
            ORDER BY ok_verifikasi_id DESC
            LIMIT 1
        """, (rencana_id,))

        verifikasi = cur.fetchone()

        if not verifikasi:
            raise ValueError(
                "Data verifikasi rencana operasi tidak ditemukan."
            )

        ok_verifikasi_id = verifikasi[0]

        # ====================================================
        # 5. CEK DUPLIKASI SIGN OUT
        # ====================================================

        cur.execute("""
            SELECT ok_sign_out_id
            FROM public.ok_sign_out_trx
            WHERE ok_rencana_operasi_id = %s
            LIMIT 1
        """, (rencana_id,))

        if cur.fetchone():
            raise ValueError(
                "Sign Out untuk rencana operasi ini sudah tersimpan. "
                "Gunakan fitur update."
            )

        # ====================================================
        # 6. INSERT HEADER SIGN OUT
        # ====================================================

        cur.execute("""
            INSERT INTO public.ok_sign_out_trx (
                ok_rencana_operasi_id,
                ok_verifikasi_id,
                pegawai_id,
                dokter_bedah_id,
                dokter_anestesi_id,
                tanggal_sign_out,
                diagnosa_post_op,
                users_id
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
            RETURNING ok_sign_out_id
        """, (
            rencana_id,
            ok_verifikasi_id,
            pegawai_id,
            dokter_bedah_id,
            dokter_anestesi_id,
            tanggal_sign_out,
            diagnosa_post_op or None,
            user_id
        ))

        ok_sign_out_id = cur.fetchone()[0]

        # ====================================================
        # 7. INSERT DETAIL CHECKLIST
        # ====================================================

        for item in checklist_valid:

            cur.execute("""
                INSERT INTO public.ok_sign_out_detail_trx (
                    ok_sign_out_id,
                    kode_pemeriksaan,
                    kode_sub_pemeriksaan,
                    status_pemeriksaan,
                    jawaban
                )
                VALUES (%s, %s, %s, %s, %s)
            """, (
                ok_sign_out_id,
                item["kode"],
                item["sub_kode"],
                item["status"],
                item["jawaban"]
            ))

        # ====================================================
        # 8. COMMIT
        # ====================================================

        conn.commit()

        return jsonify({
            "success": True,
            "msg": "Sign Out berhasil disimpan.",
            "data": {
                "ok_sign_out_id": ok_sign_out_id,
                "ok_rencana_operasi_id": rencana_id,
                "ok_verifikasi_id": ok_verifikasi_id,
                "jumlah_checklist": len(checklist_valid)
            }
        }), 200

    except (ValueError, TypeError) as e:

        if conn:
            conn.rollback()

        return jsonify({
            "success": False,
            "msg": str(e)
        }), 400

    except Exception as e:

        if conn:
            conn.rollback()

        print("[ERROR SIMPAN SIGN OUT BEDAH CENTRAL]", str(e))

        return jsonify({
            "success": False,
            "msg": "Terjadi kesalahan saat menyimpan Sign Out: " + str(e)
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()


# ============================================================
# UPDATE SIGN OUT BEDAH CENTRAL
# ============================================================

@ok_list_pasien_api.route(
    "/sign-out/update/<int:ok_sign_out_id>",
    methods=["PUT"]
)
def update_sign_out(ok_sign_out_id):

    user_id = session.get("users_id")

    if not user_id:
        return jsonify({
            "success": False,
            "msg": "Sesi login telah berakhir."
        }), 401

    data = request.get_json(silent=True) or {}

    ok_rencana_operasi_id = data.get("ok_rencana_operasi_id")
    ok_verifikasi_id = data.get("ok_verifikasi_id")

    pegawai_id = data.get("pegawai_id")
    dokter_bedah_id = data.get("dokter_bedah_id")
    dokter_anestesi_id = data.get("dokter_anestesi_id")

    tanggal_sign_out = data.get("tanggal_sign_out")
    diagnosa_post_op = data.get("diagnosa_post_op")

    daftar_checklist = data.get("checklist") or []

    # -----------------------------------------------------
    # 1. VALIDASI HEADER
    # -----------------------------------------------------

    if not all([
        ok_rencana_operasi_id,
        ok_verifikasi_id,
        pegawai_id,
        dokter_bedah_id,
        dokter_anestesi_id,
        tanggal_sign_out
    ]):
        return jsonify({
            "success": False,
            "msg": "Seluruh data Sign Out wajib diisi."
        }), 400

    # -----------------------------------------------------
    # 2. VALIDASI TANGGAL
    # -----------------------------------------------------

    try:
        from datetime import datetime

        try:
            tanggal_sign_out = datetime.strptime(
                tanggal_sign_out,
                "%Y-%m-%dT%H:%M"
            )
        except (ValueError, TypeError):
            tanggal_sign_out = datetime.fromisoformat(
                tanggal_sign_out
            )

    except (ValueError, TypeError):
        return jsonify({
            "success": False,
            "msg": "Format tanggal Sign Out tidak valid."
        }), 400

    # -----------------------------------------------------
    # 3. VALIDASI CHECKLIST
    # -----------------------------------------------------

    if not isinstance(daftar_checklist, list) or not daftar_checklist:
        return jsonify({
            "success": False,
            "msg": "Checklist Sign Out wajib diisi."
        }), 400

    checklist_valid = []
    kode_dikirim = set()

    try:
        for item in daftar_checklist:

            if not isinstance(item, dict):
                raise ValueError(
                    "Format checklist tidak valid."
                )

            kode = item.get("kode_pemeriksaan")
            sub_kode = item.get("kode_sub_pemeriksaan")

            status = item.get("status_pemeriksaan")
            jawaban = item.get("jawaban")

            if not kode:
                raise ValueError(
                    "Kode pemeriksaan checklist tidak ditemukan."
                )

            if status not in (None, "", "SUDAH", "BELUM"):
                raise ValueError(
                    f"Status pemeriksaan {kode} tidak valid."
                )

            if not status and not jawaban:
                raise ValueError(
                    f"Checklist {kode} belum memiliki jawaban."
                )

            key = (kode, sub_kode)

            if key in kode_dikirim:
                raise ValueError(
                    f"Checklist {kode} dikirim lebih dari satu kali."
                )

            kode_dikirim.add(key)

            checklist_valid.append({
                "kode": kode,
                "sub_kode": sub_kode,
                "status": status or None,
                "jawaban": jawaban or None
            })

    except (ValueError, TypeError) as e:
        return jsonify({
            "success": False,
            "msg": str(e)
        }), 400

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # -------------------------------------------------
        # 4. KUNCI DATA SIGN OUT
        # -------------------------------------------------

        cur.execute("""
            SELECT
                ok_sign_out_id,
                ok_rencana_operasi_id,
                ok_verifikasi_id
            FROM public.ok_sign_out_trx
            WHERE ok_sign_out_id = %s
            FOR UPDATE
        """, (ok_sign_out_id,))

        sign_out = cur.fetchone()

        if not sign_out:
            raise ValueError(
                "Data Sign Out tidak ditemukan."
            )

        # Gunakan relasi rencana dan verifikasi
        # dari transaksi Sign Out yang sudah tersimpan
        ok_rencana_operasi_id = sign_out[1]
        ok_verifikasi_id = sign_out[2]

        # -------------------------------------------------
        # 5. VALIDASI RELASI RENCANA DAN VERIFIKASI
        # -------------------------------------------------

        cur.execute("""
            SELECT
                ok_rencana_operasi_id,
                status
            FROM public.ok_rencana_operasi_trx
            WHERE ok_rencana_operasi_id = %s
            FOR UPDATE
        """, (ok_rencana_operasi_id,))

        rencana = cur.fetchone()

        if not rencana:
            raise ValueError(
                "Rencana operasi tidak ditemukan."
            )

        if str(rencana[1]).upper() != "SEDANG OPERASI":
            raise ValueError(
                "Sign Out hanya dapat diperbarui ketika status operasi SEDANG OPERASI."
            )

        cur.execute("""
            SELECT 1
            FROM public.ok_verifikasi_rencana_operasi
            WHERE ok_verifikasi_id = %s
              AND ok_rencana_operasi_id = %s
              AND UPPER(status) = 'VERIFIKASI'
        """, (
            ok_verifikasi_id,
            ok_rencana_operasi_id
        ))

        if not cur.fetchone():
            raise ValueError(
                "Data verifikasi tidak sesuai dengan rencana operasi."
            )

        # Pastikan rencana tidak tertukar dengan transaksi lain
        if sign_out[1] != ok_rencana_operasi_id:
            raise ValueError(
                "Rencana operasi tidak sesuai dengan data Sign Out."
            )

        # -------------------------------------------------
        # 6. UPDATE HEADER SIGN OUT
        # -------------------------------------------------

        cur.execute("""
            UPDATE public.ok_sign_out_trx
            SET
                ok_rencana_operasi_id = %s,
                ok_verifikasi_id = %s,
                pegawai_id = %s,
                dokter_bedah_id = %s,
                dokter_anestesi_id = %s,
                tanggal_sign_out = %s,
                diagnosa_post_op = %s,
                users_id = %s,
                updated_at = CURRENT_TIMESTAMP
            WHERE ok_sign_out_id = %s
        """, (
            ok_rencana_operasi_id,
            ok_verifikasi_id,
            pegawai_id,
            dokter_bedah_id,
            dokter_anestesi_id,
            tanggal_sign_out,
            diagnosa_post_op or None,
            user_id,
            ok_sign_out_id
        ))

        # -------------------------------------------------
        # 7. HAPUS DETAIL CHECKLIST LAMA
        # -------------------------------------------------

        cur.execute("""
            DELETE FROM public.ok_sign_out_detail_trx
            WHERE ok_sign_out_id = %s
        """, (ok_sign_out_id,))

        # -------------------------------------------------
        # 8. INSERT ULANG DETAIL CHECKLIST
        # -------------------------------------------------

        for item in checklist_valid:

            cur.execute("""
                INSERT INTO public.ok_sign_out_detail_trx (
                    ok_sign_out_id,
                    kode_pemeriksaan,
                    kode_sub_pemeriksaan,
                    status_pemeriksaan,
                    jawaban
                )
                VALUES (%s, %s, %s, %s, %s)
            """, (
                ok_sign_out_id,
                item["kode"],
                item["sub_kode"],
                item["status"],
                item["jawaban"]
            ))

        # -------------------------------------------------
        # 9. COMMIT
        # -------------------------------------------------

        conn.commit()

        return jsonify({
            "success": True,
            "msg": "Data Sign Out berhasil diperbarui.",
            "data": {
                "ok_sign_out_id": ok_sign_out_id,
                "ok_rencana_operasi_id": ok_rencana_operasi_id,
                "ok_verifikasi_id": ok_verifikasi_id,
                "jumlah_checklist": len(checklist_valid)
            }
        }), 200

    except (ValueError, TypeError) as e:

        if conn:
            conn.rollback()

        return jsonify({
            "success": False,
            "msg": str(e)
        }), 400

    except Exception as e:

        if conn:
            conn.rollback()

        print(
            "[ERROR UPDATE SIGN OUT BEDAH CENTRAL]",
            str(e)
        )

        return jsonify({
            "success": False,
            "msg": "Terjadi kesalahan saat memperbarui Sign Out: " + str(e)
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()
