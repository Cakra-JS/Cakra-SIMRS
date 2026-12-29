from flask import Blueprint, jsonify, request
from extensions.db import get_db


kunjungan_dokter_api = Blueprint(
    "kunjungan_dokter_api",
    __name__,
    url_prefix="/api/klinik/laporan/kunjungan_dokter"
)


# ==========================================================
# HELPER FILTER
# ==========================================================
def build_filter():

    tgl_awal = request.args.get("tgl_awal")
    tgl_akhir = request.args.get("tgl_akhir")
    ruangan_id = request.args.get("ruangan_id")
    dokter_id = request.args.get("dokter_id")
    penjamin_id = request.args.get("penjamin_id")

    where = []
    params = []
    # Filter default
    where.append("k.batal_periksa_id IS NULL")
    where.append("""
        k.ruangan_id IN (
            SELECT ruangan_id
            FROM ruangan_mst
            WHERE instalasi_id = 1
        )
    """)

    if tgl_awal:
        where.append("k.tanggal_kunjungan::date >= %s")
        params.append(tgl_awal)

    if tgl_akhir:
        where.append("k.tanggal_kunjungan::date <= %s")
        params.append(tgl_akhir)

    if ruangan_id:
        where.append("k.ruangan_id = %s")
        params.append(ruangan_id)

    if dokter_id:
        where.append("k.dokter_id = %s")
        params.append(dokter_id)

    if penjamin_id:
        where.append("k.penjamin_id = %s")
        params.append(penjamin_id)

    if where:
        return "WHERE " + " AND ".join(where), params

    return "", params


# ==========================================================
# SUMMARY DASHBOARD
# ==========================================================
@kunjungan_dokter_api.route("/summary", methods=["GET"])
def summary():

    conn = get_db()
    cur = conn.cursor()

    try:

        where_sql, params = build_filter()

        query = f"""
            SELECT

                COUNT(DISTINCT k.dokter_id) AS total_dokter,

                COUNT(k.kunjungan_id) AS total_kunjungan,

                COALESCE(
                    SUM(
                        CASE
                            WHEN k.status_pengunjung='PASIEN BARU'
                            THEN 1
                            ELSE 0
                        END
                    ),0
                ) AS pasien_baru,

                COALESCE(
                    SUM(
                        CASE
                            WHEN k.status_pengunjung='PASIEN LAMA'
                            THEN 1
                            ELSE 0
                        END
                    ),0
                ) AS pasien_lama,

                ROUND(

                    COUNT(k.kunjungan_id)::numeric

                    /

                    GREATEST(
                        COUNT(DISTINCT k.tanggal_kunjungan::date),
                        1
                    ),

                    2

                ) AS rata_hari

            FROM kunjungan_trx k

            {where_sql}
        """

        cur.execute(query, params)

        row = cur.fetchone()

        return jsonify({

            "status": "success",

            "total_dokter": row[0] or 0,

            "total_kunjungan": row[1] or 0,

            "pasien_baru": row[2] or 0,

            "pasien_lama": row[3] or 0,

            "rata_hari": float(row[4] or 0)

        })

    except Exception as e:

        return jsonify({

            "status": "error",

            "message": str(e)

        }), 500

    finally:

        cur.close()
        conn.close()


# ==========================================================
# CHART BAR
# KUNJUNGAN PER DOKTER
# ==========================================================
@kunjungan_dokter_api.route("/chart_dokter", methods=["GET"])
def chart_dokter():

    conn = get_db()
    cur = conn.cursor()

    try:

        where_sql, params = build_filter()

        query = f"""
            SELECT

                k.dokter_id,

                TRIM(

                    COALESCE(d.gelar_depan || ' ', '') ||

                    d.nama_dokter ||

                    COALESCE(' ' || d.gelar_belakang, '')

                ) AS nama_dokter,

                COUNT(k.kunjungan_id) AS jumlah

            FROM kunjungan_trx k

            JOIN dokter_mst d
                ON d.dokter_id = k.dokter_id

            {where_sql}

            GROUP BY

                k.dokter_id,

                d.gelar_depan,

                d.nama_dokter,

                d.gelar_belakang

            ORDER BY

                jumlah DESC,

                nama_dokter

            LIMIT 10
        """

        cur.execute(query, params)

        rows = cur.fetchall()

        hasil = []

        for row in rows:

            hasil.append({

                "dokter_id": row[0],

                "dokter": row[1],

                "jumlah": int(row[2])

            })

        return jsonify({

            "status": "success",

            "data": hasil

        })

    except Exception as e:

        return jsonify({

            "status": "error",

            "message": str(e)

        }), 500

    finally:

        cur.close()
        conn.close()

# ==========================================================
# DONUT CHART
# PERSENTASE KUNJUNGAN PER POLI
# ==========================================================
@kunjungan_dokter_api.route("/chart_poli", methods=["GET"])
def chart_poli():

    conn = get_db()
    cur = conn.cursor()

    try:

        where_sql, params = build_filter()

        query = f"""
            SELECT

                r.ruangan_id,

                r.ruangan_nama,

                COUNT(k.kunjungan_id) AS jumlah

            FROM kunjungan_trx k

            JOIN ruangan_mst r
                ON r.ruangan_id = k.ruangan_id

            {where_sql}

            GROUP BY

                r.ruangan_id,
                r.ruangan_nama

            ORDER BY

                jumlah DESC,
                r.ruangan_nama
        """

        cur.execute(query, params)

        rows = cur.fetchall()

        hasil = []

        total = 0

        for row in rows:

            jumlah = int(row[2])

            total += jumlah

            hasil.append({

                "ruangan_id": row[0],

                "poli": row[1],

                "jumlah": jumlah

            })

        return jsonify({

            "status": "success",

            "total": total,

            "data": hasil

        })

    except Exception as e:

        return jsonify({

            "status": "error",

            "message": str(e)

        }), 500

    finally:

        cur.close()
        conn.close()


# ==========================================================
# LINE CHART
# TREND KUNJUNGAN HARIAN
# ==========================================================
@kunjungan_dokter_api.route("/trend", methods=["GET"])
def trend():

    conn = get_db()
    cur = conn.cursor()

    try:

        where_sql, params = build_filter()

        query = f"""
            SELECT

                k.tanggal_kunjungan::date AS tanggal,

                COUNT(k.kunjungan_id) AS jumlah

            FROM kunjungan_trx k

            {where_sql}

            GROUP BY

                k.tanggal_kunjungan::date

            ORDER BY

                k.tanggal_kunjungan::date
        """

        cur.execute(query, params)

        rows = cur.fetchall()

        hasil = []

        for row in rows:

            hasil.append({

                "tanggal": row[0].strftime("%Y-%m-%d"),

                "jumlah": int(row[1])

            })

        return jsonify({

            "status": "success",

            "data": hasil

        })

    except Exception as e:

        return jsonify({

            "status": "error",

            "message": str(e)

        }), 500

    finally:

        cur.close()
        conn.close()

# ==========================================================
# LIST REKAP KUNJUNGAN DOKTER
# ==========================================================
# ==========================================================
# LIST REKAP KUNJUNGAN DOKTER
# ==========================================================
@kunjungan_dokter_api.route("/list", methods=["GET"])
def list_kunjungan_dokter():

    conn = get_db()
    cur = conn.cursor()

    try:

        where_sql, params = build_filter()

        query = f"""
            SELECT

                k.dokter_id,

                TRIM(
                    COALESCE(d.gelar_depan || ' ', '') ||
                    d.nama_dokter ||
                    COALESCE(' ' || d.gelar_belakang, '')
                ) AS nama_dokter,

                r.ruangan_nama,

                SUM(
                    CASE
                        WHEN k.status_pengunjung = 'PASIEN BARU'
                        THEN 1 ELSE 0
                    END
                ) AS pasien_baru,

                SUM(
                    CASE
                        WHEN k.status_pengunjung = 'PASIEN LAMA'
                        THEN 1 ELSE 0
                    END
                ) AS pasien_lama,

                SUM(
                    CASE
                        WHEN cb.cara_bayar_nama ILIKE '%%BPJS%%'
                        THEN 1 ELSE 0
                    END
                ) AS bpjs,

                SUM(
                    CASE
                        WHEN cb.cara_bayar_nama ILIKE '%%UMUM%%'
                        THEN 1 ELSE 0
                    END
                ) AS umum,

                SUM(
                    CASE
                        WHEN cb.cara_bayar_nama NOT ILIKE '%%BPJS%%'
                         AND cb.cara_bayar_nama NOT ILIKE '%%UMUM%%'
                        THEN 1 ELSE 0
                    END
                ) AS asuransi,

                COUNT(*) AS total

            FROM kunjungan_trx k

            JOIN dokter_mst d
                ON d.dokter_id = k.dokter_id

            JOIN ruangan_mst r
                ON r.ruangan_id = k.ruangan_id

            LEFT JOIN cara_bayar_mst cb
                ON cb.cara_bayar_id = k.cara_bayar_id

            {where_sql}

            GROUP BY
                k.dokter_id,
                d.gelar_depan,
                d.nama_dokter,
                d.gelar_belakang,
                r.ruangan_nama

            ORDER BY
                total DESC,
                nama_dokter
        """

        cur.execute(query, params)

        rows = cur.fetchall()

        hasil = []

        no = 1

        for row in rows:

            hasil.append({

                "no": no,
                "dokter_id": row[0],
                "dokter": row[1],
                "poli": row[2],
                "pasien_baru": int(row[3] or 0),
                "pasien_lama": int(row[4] or 0),
                "bpjs": int(row[5] or 0),
                "umum": int(row[6] or 0),
                "asuransi": int(row[7] or 0),
                "total": int(row[8] or 0)

            })

            no += 1

        return jsonify({

            "status": "success",
            "total_data": len(hasil),
            "data": hasil

        })

    except Exception as e:

        return jsonify({

            "status": "error",
            "message": str(e)

        }), 500

    finally:

        cur.close()
        conn.close()


# ==========================================================
# DETAIL KUNJUNGAN DOKTER
# ==========================================================
@kunjungan_dokter_api.route("/detail", methods=["GET"])
def detail_kunjungan_dokter():

    dokter_id = request.args.get("dokter_id")

    if not dokter_id:
        return jsonify({
            "status": "error",
            "message": "dokter_id wajib diisi."
        }), 400

    conn = get_db()
    cur = conn.cursor()

    try:

        where_sql, params = build_filter()

        if where_sql:
            where_sql += " AND k.dokter_id = %s"
        else:
            where_sql = "WHERE k.dokter_id = %s"

        params.append(dokter_id)

        # ======================================================
        # SUMMARY
        # ======================================================
        query_summary = f"""
            SELECT

                TRIM(
                    COALESCE(d.gelar_depan || ' ', '') ||
                    d.nama_dokter ||
                    COALESCE(' ' || d.gelar_belakang, '')
                ) AS nama_dokter,

                COUNT(*) AS total,

                SUM(
                    CASE
                        WHEN k.status_pengunjung='PASIEN BARU'
                        THEN 1
                        ELSE 0
                    END
                ) AS pasien_baru,

                SUM(
                    CASE
                        WHEN k.status_pengunjung='PASIEN LAMA'
                        THEN 1
                        ELSE 0
                    END
                ) AS pasien_lama,

                SUM(
                    CASE
                        WHEN cb.cara_bayar_nama ILIKE '%%BPJS%%'
                        THEN 1
                        ELSE 0
                    END
                ) AS bpjs,

                SUM(
                    CASE
                        WHEN cb.cara_bayar_nama ILIKE '%%UMUM%%'
                        THEN 1
                        ELSE 0
                    END
                ) AS umum,

                SUM(
                    CASE
                        WHEN cb.cara_bayar_nama NOT ILIKE '%%BPJS%%'
                         AND cb.cara_bayar_nama NOT ILIKE '%%UMUM%%'
                        THEN 1
                        ELSE 0
                    END
                ) AS asuransi

            FROM kunjungan_trx k

            JOIN dokter_mst d
                ON d.dokter_id = k.dokter_id

            LEFT JOIN cara_bayar_mst cb
                ON cb.cara_bayar_id = k.cara_bayar_id

            {where_sql}

            GROUP BY

                d.gelar_depan,
                d.nama_dokter,
                d.gelar_belakang
        """

        cur.execute(query_summary, params)

        s = cur.fetchone()

        if not s:

            return jsonify({
                "status": "success",
                "summary": {},
                "detail": []
            })

        summary = {

            "dokter": s[0],

            "total": int(s[1] or 0),

            "pasien_baru": int(s[2] or 0),

            "pasien_lama": int(s[3] or 0),

            "bpjs": int(s[4] or 0),

            "umum": int(s[5] or 0),

            "asuransi": int(s[6] or 0)

        }

        # ======================================================
        # DETAIL PASIEN
        # ======================================================
        query_detail = f"""
            SELECT

                p.no_rm,

                p.nama_lengkap,

                k.tanggal_kunjungan,

                r.ruangan_nama,

                cb.cara_bayar_nama,

                k.nomor_kunjungan,

                k.nomor_antrian,

                k.status_pengunjung,

                k.status_kunjungan

            FROM kunjungan_trx k

            JOIN pasien_mst p
                ON p.pasien_id = k.pasien_id

            JOIN ruangan_mst r
                ON r.ruangan_id = k.ruangan_id

            LEFT JOIN cara_bayar_mst cb
                ON cb.cara_bayar_id = k.cara_bayar_id

            {where_sql}

            ORDER BY

                k.tanggal_kunjungan DESC,

                p.nama_lengkap
        """

        cur.execute(query_detail, params)

        rows = cur.fetchall()

        detail = []

        for row in rows:

            detail.append({

                "no_rm": row[0],

                "nama_pasien": row[1],

                "tanggal": row[2].strftime("%d-%m-%Y %H:%M"),

                "poli": row[3],

                "cara_bayar": row[4],

                "nomor_kunjungan": row[5],

                "nomor_antrian": row[6],

                "status_pengunjung": row[7],

                "status_kunjungan": row[8]

            })

        return jsonify({

            "status": "success",

            "summary": summary,

            "detail": detail

        })

    except Exception as e:

        return jsonify({

            "status": "error",

            "message": str(e)

        }), 500

    finally:

        cur.close()
        conn.close()


# ==========================================================
# DATA FILTER
# ==========================================================
@kunjungan_dokter_api.route("/filter", methods=["GET"])
def filter_master():

    conn = get_db()
    cur = conn.cursor()

    try:

        # ============================================
        # POLI
        # ============================================
        cur.execute("""
            SELECT

                ruangan_id,

                ruangan_nama

            FROM ruangan_mst

            ORDER BY ruangan_nama
        """)

        poli = []

        for row in cur.fetchall():

            poli.append({

                "id": row[0],

                "nama": row[1]

            })

        # ============================================
        # DOKTER
        # ============================================
        cur.execute("""
            SELECT

                dokter_id,

                TRIM(

                    COALESCE(gelar_depan || ' ', '') ||

                    nama_dokter ||

                    COALESCE(' ' || gelar_belakang,'')

                ) AS nama

            FROM dokter_mst

            ORDER BY nama_dokter
        """)

        dokter = []

        for row in cur.fetchall():

            dokter.append({

                "id": row[0],

                "nama": row[1]

            })

        # ============================================
        # PENJAMIN
        # ============================================
        cur.execute("""
            SELECT

                penjamin_id,

                penjamin_nama

            FROM penjamin_mst


            ORDER BY penjamin_nama
        """)

        penjamin = []

        for row in cur.fetchall():

            penjamin.append({

                "id": row[0],

                "nama": row[1]

            })

        return jsonify({

            "status": "success",

            "poli": poli,

            "dokter": dokter,

            "penjamin": penjamin

        })

    except Exception as e:

        return jsonify({

            "status": "error",

            "message": str(e)

        }), 500

    finally:

        cur.close()
        conn.close()