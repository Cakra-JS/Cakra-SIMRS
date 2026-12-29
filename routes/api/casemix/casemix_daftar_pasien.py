
from flask import Blueprint, request, jsonify, session
from extensions.db import get_db
from datetime import date, datetime


casemix_daftar_pasien_api = Blueprint(
    "casemix_daftar_pasien_api",
    __name__,
    url_prefix="/api/casemix/daftar-pasien"
)


# =========================================================
# HELPER
# =========================================================

def serialize_value(value):
    if isinstance(value, (datetime, date)):
        return value.isoformat()

    return value


def serialize_row(cursor, row):
    columns = [desc[0] for desc in cursor.description]

    return {
        columns[i]: serialize_value(row[i])
        for i in range(len(columns))
    }


def get_filter_params():
    return {
        "start_date": request.args.get("start_date", "").strip(),
        "end_date": request.args.get("end_date", "").strip(),
        "pelayanan": request.args.get("pelayanan", "").strip().upper(),
        "status_pulang": request.args.get("status_pulang", "").strip().upper(),
        "penjamin_id": request.args.get("penjamin", "").strip(),
        "search": request.args.get("search", "").strip()
    }


def build_where(params):
    conditions = [
        "k.batal_periksa_id IS NULL"
    ]

    values = []

    # -----------------------------------------------------
    # TANGGAL KUNJUNGAN
    # -----------------------------------------------------

    if params["start_date"]:
        conditions.append(
            "k.tanggal_kunjungan::date >= %s"
        )
        values.append(params["start_date"])

    if params["end_date"]:
        conditions.append(
            "k.tanggal_kunjungan::date <= %s"
        )
        values.append(params["end_date"])

    # -----------------------------------------------------
    # JENIS PELAYANAN
    # -----------------------------------------------------

    if params["pelayanan"] == "RJ":
        conditions.append(
            "episode.jenis_pelayanan = 'RJ'"
        )

    elif params["pelayanan"] == "RI":
        conditions.append(
            "episode.jenis_pelayanan = 'RI'"
        )

    # -----------------------------------------------------
    # STATUS PULANG
    # -----------------------------------------------------

    if params["status_pulang"] == "BELUM_PULANG":
        conditions.append(
            "episode.status_pulang = 'BELUM_PULANG'"
        )

    elif params["status_pulang"] == "SUDAH_PULANG":
        conditions.append(
            "episode.status_pulang = 'SUDAH_PULANG'"
        )

    # -----------------------------------------------------
    # PENJAMIN
    # -----------------------------------------------------

    if params["penjamin_id"]:
        conditions.append(
            "k.penjamin_id = %s"
        )
        values.append(params["penjamin_id"])

    # -----------------------------------------------------
    # PENCARIAN
    # -----------------------------------------------------

    if params["search"]:
        conditions.append("""
            (
                p.no_rm ILIKE %s
                OR p.nama_lengkap ILIKE %s
                OR k.nomor_kunjungan ILIKE %s
                OR COALESCE(sep.no_sep, '') ILIKE %s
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
# QUERY UTAMA EPISODE KUNJUNGAN
# =========================================================

BASE_QUERY = """
    SELECT

        -- =================================================
        -- IDENTITAS KUNJUNGAN
        -- =================================================

        k.kunjungan_id,
        k.kunjungan_inap_id,
        k.nomor_kunjungan,
        k.tanggal_kunjungan,

        -- =================================================
        -- IDENTITAS PASIEN
        -- =================================================

        p.pasien_id,
        p.no_rm,
        p.nama_lengkap,
        p.jenis_kelamin,
        p.tanggal_lahir,
        k.umur,

        -- =================================================
        -- JENIS PELAYANAN
        -- =================================================

        CASE
            WHEN ki.kunjungan_inap_id IS NOT NULL
                THEN 'RI'
            ELSE 'RJ'
        END AS jenis_pelayanan,

        -- =================================================
        -- RUANGAN
        -- =================================================

        COALESCE(
            r_inap.ruangan_nama,
            r_awal.ruangan_nama
        ) AS ruangan_nama,

        COALESCE(
            ki.ruangan_id,
            k.ruangan_id
        ) AS ruangan_id,

        COALESCE(
            i_inap.instalasi_nama,
            i_awal.instalasi_nama
        ) AS instalasi_nama,

        -- =================================================
        -- DOKTER
        -- =================================================

        k.dokter_id,

        TRIM(
            CONCAT(
                COALESCE(d.gelar_depan || ' ', ''),
                COALESCE(d.nama_dokter, ''),
                COALESCE(' ' || d.gelar_belakang, '')
            )
        ) AS dokter_nama,

        -- DPJP RAWAT INAP
        ki.dpjp1_id,
        ki.dpjp2_id,

        -- =================================================
        -- PENJAMIN DAN CARA BAYAR
        -- =================================================

        COALESCE(
            pj.cara_bayar_id,
            k.cara_bayar_id
        ) AS cara_bayar_id,

        cb.cara_bayar_nama,

        k.penjamin_id,
        COALESCE(pj.penjamin_nama, '-') AS penjamin_nama,

        -- =================================================
        -- SEP
        -- =================================================

        sep.sep_id,
        COALESCE(sep.no_sep, '') AS no_sep,
        sep.tgl_sep,
        COALESCE(sep.status_validasi, '') AS sep_status,

        -- =================================================
        -- STATUS KUNJUNGAN
        -- =================================================

        k.status_pengunjung,
        k.status_kunjungan,
        k.status_antrian,

        -- =================================================
        -- TANGGAL RAWAT INAP
        -- =================================================

        ki.tanggal_inap,
        ki.rencana_pulang,
        ki.tanggal_pulang AS tanggal_pulang_inap,

        -- =================================================
        -- TRANSAKSI PULANG
        -- =================================================

        kp.kunjungan_pulang_id,
        kp.tanggal_pulang AS tanggal_pulang_transaksi,
        kp.cara_pulang_id,
        kp.kondisi_pulang_id,

        -- =================================================
        -- STATUS PULANG EPISODE
        -- =================================================

        CASE
            WHEN ki.kunjungan_inap_id IS NOT NULL
                 AND (
                     ki.tanggal_pulang IS NOT NULL
                     OR kp.kunjungan_pulang_id IS NOT NULL
                 )
                THEN 'SUDAH_PULANG'

            WHEN ki.kunjungan_inap_id IS NULL
                 AND (
                     UPPER(COALESCE(k.status_antrian, ''))
                         IN ('SUDAH PULANG', 'PULANG', 'SELESAI')
                     OR
                     UPPER(COALESCE(k.status_kunjungan, ''))
                         IN ('SUDAH PULANG', 'PULANG', 'SELESAI')
                     OR kp.kunjungan_pulang_id IS NOT NULL
                 )
                THEN 'SUDAH_PULANG'

            ELSE 'BELUM_PULANG'
        END AS status_pulang,

        -- =================================================
        -- STATUS CASEMIX SEMENTARA
        -- =================================================

        'BELUM_VERIFIKASI' AS status_casemix,

        -- =================================================
        -- INFORMASI SEP
        -- =================================================

        CASE
            WHEN sep.sep_id IS NOT NULL THEN TRUE
            ELSE FALSE
        END AS ada_sep

    FROM kunjungan_trx k

    JOIN pasien_mst p
        ON p.pasien_id = k.pasien_id

    -- =====================================================
    -- RUANGAN AWAL
    -- =====================================================

    LEFT JOIN ruangan_mst r_awal
        ON r_awal.ruangan_id = k.ruangan_id

    LEFT JOIN instalasi_mst i_awal
        ON i_awal.instalasi_id = r_awal.instalasi_id

    -- =====================================================
    -- DOKTER
    -- =====================================================

    LEFT JOIN dokter_mst d
        ON d.dokter_id = k.dokter_id

    -- =====================================================
    -- RAWAT INAP
    -- Menggunakan ID Rawat Inap pada kunjungan sebagai
    -- relasi utama.
    -- =====================================================

    LEFT JOIN LATERAL (
        SELECT
            x.kunjungan_inap_id,
            x.ruangan_id,
            x.tanggal_inap,
            x.rencana_pulang,
            x.tanggal_pulang,
            x.dpjp1_id,
            x.dpjp2_id

        FROM kunjungan_inap_trx x

        WHERE
            (
                k.kunjungan_inap_id IS NOT NULL
                AND x.kunjungan_inap_id = k.kunjungan_inap_id
            )
            OR
            (
                k.kunjungan_inap_id IS NULL
                AND x.kunjungan_id = k.kunjungan_id
            )

        ORDER BY x.kunjungan_inap_id DESC

        LIMIT 1
    ) ki ON TRUE

    LEFT JOIN ruangan_mst r_inap
        ON r_inap.ruangan_id = ki.ruangan_id

    LEFT JOIN instalasi_mst i_inap
        ON i_inap.instalasi_id = r_inap.instalasi_id

    -- =====================================================
    -- PENJAMIN
    -- =====================================================

    LEFT JOIN penjamin_mst pj
        ON pj.penjamin_id = k.penjamin_id

    LEFT JOIN cara_bayar_mst cb
        ON cb.cara_bayar_id = COALESCE(
            pj.cara_bayar_id,
            k.cara_bayar_id
        )

    -- =====================================================
    -- SEP
    -- Ambil satu SEP terakhir agar tidak menggandakan
    -- baris episode kunjungan.
    -- =====================================================

    LEFT JOIN LATERAL (
        SELECT
            bs.sep_id,
            bs.no_sep,
            bs.tgl_sep,
            bs.status_validasi

        FROM bpjs_sep_trx bs

        WHERE bs.kunjungan_id = k.kunjungan_id

        ORDER BY bs.sep_id DESC

        LIMIT 1
    ) sep ON TRUE

    -- =====================================================
    -- TRANSAKSI PULANG
    -- Rawat Inap dihubungkan melalui kunjungan_nginap_id.
    -- =====================================================

    LEFT JOIN LATERAL (
        SELECT
            x.kunjungan_pulang_id,
            x.tanggal_pulang,
            x.cara_pulang_id,
            x.kondisi_pulang_id

        FROM kunjungan_pulang_trx x

        WHERE
            x.kunjungan_id = k.kunjungan_id
            AND (
                ki.kunjungan_inap_id IS NULL
                OR x.kunjungan_nginap_id = ki.kunjungan_inap_id
            )

        ORDER BY x.kunjungan_pulang_id DESC

        LIMIT 1
    ) kp ON TRUE
"""


# =========================================================
# 1. DAFTAR PASIEN CASEMIX
# =========================================================

@casemix_daftar_pasien_api.route("/list", methods=["GET"])
def list_pasien_casemix():

    if "users_id" not in session:
        return jsonify({
            "success": False,
            "message": "Unauthorized"
        }), 401

    conn = None
    cur = None

    try:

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
            ) episode

            JOIN kunjungan_trx k
                ON k.kunjungan_id = episode.kunjungan_id

            JOIN pasien_mst p
                ON p.pasien_id = episode.pasien_id

            LEFT JOIN LATERAL (
                SELECT bs.no_sep
                FROM bpjs_sep_trx bs
                WHERE bs.kunjungan_id = k.kunjungan_id
                ORDER BY bs.sep_id DESC
                LIMIT 1
            ) sep ON TRUE

            WHERE {where_sql}
        """

        cur.execute(count_query, where_values)
        total_data = cur.fetchone()[0] or 0

        # -------------------------------------------------
        # DATA SUMMARY
        # -------------------------------------------------

        summary_query = f"""
            SELECT

                COUNT(*) AS total_kunjungan,

                COUNT(*) FILTER (
                    WHERE episode.status_pulang = 'BELUM_PULANG'
                ) AS belum_pulang,

                COUNT(*) FILTER (
                    WHERE episode.status_pulang = 'SUDAH_PULANG'
                ) AS sudah_pulang,

                COUNT(*) FILTER (
                    WHERE episode.status_casemix = 'BELUM_VERIFIKASI'
                ) AS perlu_verifikasi

            FROM (
                {BASE_QUERY}
            ) episode

            JOIN kunjungan_trx k
                ON k.kunjungan_id = episode.kunjungan_id

            JOIN pasien_mst p
                ON p.pasien_id = episode.pasien_id

            LEFT JOIN LATERAL (
                SELECT bs.no_sep
                FROM bpjs_sep_trx bs
                WHERE bs.kunjungan_id = k.kunjungan_id
                ORDER BY bs.sep_id DESC
                LIMIT 1
            ) sep ON TRUE

            WHERE {where_sql}
        """

        cur.execute(summary_query, where_values)
        summary = cur.fetchone()

        # -------------------------------------------------
        # DATA LIST
        # -------------------------------------------------

        list_query = f"""
            SELECT *
            FROM (
                {BASE_QUERY}
            ) episode

            JOIN kunjungan_trx k
                ON k.kunjungan_id = episode.kunjungan_id

            JOIN pasien_mst p
                ON p.pasien_id = episode.pasien_id

            LEFT JOIN LATERAL (
                SELECT bs.no_sep
                FROM bpjs_sep_trx bs
                WHERE bs.kunjungan_id = k.kunjungan_id
                ORDER BY bs.sep_id DESC
                LIMIT 1
            ) sep ON TRUE

            WHERE {where_sql}

            ORDER BY
                episode.tanggal_kunjungan DESC,
                episode.kunjungan_id DESC

            LIMIT %s OFFSET %s
        """

        cur.execute(
            list_query,
            where_values + [per_page, offset]
        )

        rows = cur.fetchall()

        columns = [desc[0] for desc in cur.description]

        data = []

        for row in rows:

            item = {
                columns[i]: serialize_value(row[i])
                for i in range(len(columns))
            }

            # Rapikan struktur respons
            data.append({
                "kunjungan_id": item.get("kunjungan_id"),
                "kunjungan_inap_id": item.get("kunjungan_inap_id"),
                "nomor_kunjungan": item.get("nomor_kunjungan"),
                "tanggal_kunjungan": item.get("tanggal_kunjungan"),

                "pasien": {
                    "pasien_id": item.get("pasien_id"),
                    "no_rm": item.get("no_rm"),
                    "nama": item.get("nama_lengkap"),
                    "jenis_kelamin": item.get("jenis_kelamin"),
                    "tanggal_lahir": item.get("tanggal_lahir"),
                    "umur": item.get("umur")
                },

                "jenis_pelayanan": item.get("jenis_pelayanan"),

                "ruangan_id": item.get("ruangan_id"),
                "ruangan": item.get("ruangan_nama"),
                "instalasi": item.get("instalasi_nama"),

                "dokter_id": item.get("dokter_id"),
                "dokter": item.get("dokter_nama"),

                "dpjp1_id": item.get("dpjp1_id"),
                "dpjp2_id": item.get("dpjp2_id"),

                "cara_bayar_id": item.get("cara_bayar_id"),
                "cara_bayar": item.get("cara_bayar_nama"),

                "penjamin_id": item.get("penjamin_id"),
                "penjamin": item.get("penjamin_nama"),

                "sep": {
                    "sep_id": item.get("sep_id"),
                    "no_sep": item.get("no_sep"),
                    "tanggal": item.get("tgl_sep"),
                    "status": item.get("sep_status"),
                    "tersedia": item.get("ada_sep")
                },

                "status_pengunjung": item.get("status_pengunjung"),
                "status_kunjungan": item.get("status_kunjungan"),
                "status_antrian": item.get("status_antrian"),

                "tanggal_inap": item.get("tanggal_inap"),
                "rencana_pulang": item.get("rencana_pulang"),
                "tanggal_pulang_inap": item.get("tanggal_pulang_inap"),

                "tanggal_pulang": (
                    item.get("tanggal_pulang_transaksi")
                    or item.get("tanggal_pulang_inap")
                ),

                "kunjungan_pulang_id": item.get("kunjungan_pulang_id"),
                "cara_pulang_id": item.get("cara_pulang_id"),
                "kondisi_pulang_id": item.get("kondisi_pulang_id"),

                "status_pulang": item.get("status_pulang"),
                "status_casemix": item.get("status_casemix"),

                "dokumen": {
                    "sep": bool(item.get("ada_sep")),
                    "soap": None,
                    "berkas": None,
                    "laboratorium": None,
                    "radiologi": None,
                    "operasi": None,
                    "cppt": None,
                    "resume": None,
                    "icd10": None,
                    "icd9": None,
                    "resep": None,
                    "billing": None
                }
            })

        total_pages = (
            (total_data + per_page - 1) // per_page
            if total_data else 0
        )

        return jsonify({

            "success": True,

            "summary": {
                "total_kunjungan": int(summary[0] or 0),
                "belum_pulang": int(summary[1] or 0),
                "sudah_pulang": int(summary[2] or 0),
                "perlu_verifikasi": int(summary[3] or 0)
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

        print("[ERROR CASEMIX DAFTAR PASIEN]", str(e))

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
# 2. FILTER DROPDOWN
# =========================================================

@casemix_daftar_pasien_api.route("/filter", methods=["GET"])
def filter_pasien_casemix():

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

        # -------------------------------------------------
        # PENJAMIN
        # -------------------------------------------------

        cur.execute("""
            SELECT
                penjamin_id,
                penjamin_nama
            FROM penjamin_mst
            WHERE status = TRUE
            ORDER BY penjamin_nama
        """)

        penjamin = [
            {
                "id": row[0],
                "nama": row[1]
            }
            for row in cur.fetchall()
        ]

        # -------------------------------------------------
        # CARA BAYAR
        # -------------------------------------------------

        cur.execute("""
            SELECT
                cara_bayar_id,
                cara_bayar_nama
            FROM cara_bayar_mst
            WHERE status = TRUE
            ORDER BY cara_bayar_nama
        """)

        cara_bayar = [
            {
                "id": row[0],
                "nama": row[1]
            }
            for row in cur.fetchall()
        ]

        # -------------------------------------------------
        # INSTALASI
        # -------------------------------------------------

        cur.execute("""
            SELECT
                instalasi_id,
                instalasi_kode,
                instalasi_nama
            FROM instalasi_mst
            WHERE status = TRUE
            ORDER BY instalasi_nama
        """)

        instalasi = [
            {
                "id": row[0],
                "kode": row[1],
                "nama": row[2]
            }
            for row in cur.fetchall()
        ]

        return jsonify({

            "success": True,

            "penjamin": penjamin,
            "cara_bayar": cara_bayar,
            "instalasi": instalasi,

            "pelayanan": [
                {
                    "id": "RJ",
                    "nama": "Rawat Jalan"
                },
                {
                    "id": "RI",
                    "nama": "Rawat Inap"
                }
            ],

            "status_pulang": [
                {
                    "id": "BELUM_PULANG",
                    "nama": "Belum Pulang"
                },
                {
                    "id": "SUDAH_PULANG",
                    "nama": "Sudah Pulang"
                }
            ]

        })

    except Exception as e:

        print("[ERROR FILTER CASEMIX]", str(e))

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
# 3. HASIL LABORATORIUM CASEMIX
# Ambil langsung berdasarkan kunjungan_id
# Header laporan + profil klinik + hasil pemeriksaan
# =========================================================

@casemix_daftar_pasien_api.route(
    "/laboratorium/<int:kunjungan_id>",
    methods=["GET"]
)
def hasil_laboratorium_casemix(kunjungan_id):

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

        # =================================================
        # 1. VALIDASI KUNJUNGAN
        # =================================================

        cur.execute("""
            SELECT
                kunjungan_id,
                pasien_id
            FROM kunjungan_trx
            WHERE kunjungan_id = %s
              AND batal_periksa_id IS NULL
        """, (kunjungan_id,))

        kunjungan = cur.fetchone()

        if not kunjungan:
            return jsonify({
                "success": False,
                "message": "Data kunjungan tidak ditemukan."
            }), 404

        pasien_id = kunjungan[1]

        # =================================================
        # 2. PROFIL KLINIK
        # Menggunakan sumber data API profil_rs/get
        # =================================================

        cur.execute("""
            SELECT
                p.profil_rs_id,
                p.nama_rs,
                p.alamat,
                p.logo_icon,
                p.logo_full,
                p.no_telp,
                p.email,

                CONCAT(
                    k.nama_kelurahan, ', ',
                    kc.nama_kecamatan, ', ',
                    kb.nama_kotakabupaten, ', ',
                    pv.nama_provinsi
                ) AS kelurahan_label

            FROM profil_rs p

            LEFT JOIN kelurahan_mst k
                ON p.kelurahan_id = k.kelurahan_id

            LEFT JOIN kecamatan_mst kc
                ON k.kecamatan_id = kc.kecamatan_id

            LEFT JOIN kotakabupaten_mst kb
                ON kc.kotakabupaten_id = kb.kotakabupaten_id

            LEFT JOIN provinsi_mst pv
                ON kb.provinsi_id = pv.provinsi_id

            ORDER BY p.profil_rs_id ASC
            LIMIT 1
        """)

        row_profil = cur.fetchone()

        profil = None

        if row_profil:
            profil = {
                "profil_rs_id": row_profil[0],
                "nama_rs": row_profil[1],
                "alamat": row_profil[2],
                "logo_icon": row_profil[3],
                "logo_full": row_profil[4],
                "no_telp": row_profil[5],
                "email": row_profil[6],
                "kelurahan_label": row_profil[7]
            }

        # =================================================
        # 3. AMBIL ORDER LABORATORIUM
        # =================================================

        cur.execute("""
            SELECT
                lo.lab_order_id,
                lo.nomor_order_lab,
                lo.tanggal_order,
                lo.keterangan,
                lo.status_antrian,

                lod.lab_order_detail_id,
                lod.qty,
                lod.catatan,

                pm.lab_pemeriksaan_id,
                pm.nama_pemeriksaan,

                jp.nama_jenis,
                kk.nama_kelompok_lab

            FROM lab_order_trx lo

            LEFT JOIN lab_order_detail lod
                ON lod.lab_order_id = lo.lab_order_id

            LEFT JOIN lab_pemeriksaan_mst pm
                ON pm.lab_pemeriksaan_id = lod.pemeriksaan_lab_id

            LEFT JOIN lab_jenis_pemeriksaan_mst jp
                ON jp.lab_jenis_pemeriksaan_id =
                   pm.lab_jenis_pemeriksaan_id

            LEFT JOIN lab_kelompok_mst kk
                ON kk.lab_kelompok_id = jp.lab_kelompok_id

            WHERE lo.kunjungan_id = %s

            ORDER BY
                lo.tanggal_order,
                lo.lab_order_id,
                pm.urutan_tampil
        """, (kunjungan_id,))

        rows_order = cur.fetchall()

        orders = {}

        for row in rows_order:

            order_id = row[0]

            if order_id not in orders:
                orders[order_id] = {
                    "lab_order_id": order_id,
                    "nomor_order_lab": row[1],
                    "tanggal_order": serialize_value(row[2]),
                    "keterangan": row[3],
                    "status_antrian": row[4],
                    "detail": []
                }

            if row[5] is not None:
                orders[order_id]["detail"].append({
                    "lab_order_detail_id": row[5],
                    "qty": row[6],
                    "catatan": row[7],
                    "lab_pemeriksaan_id": row[8],
                    "nama_pemeriksaan": row[9],
                    "nama_jenis": row[10],
                    "nama_kelompok": row[11]
                })

        # =================================================
        # 4. HEADER LAPORAN PER ORDER
        # Clone query get_hasil_lab_header()
        # Langsung dijalankan di API Casemix
        # =================================================

        cur.execute("""
            SELECT
                lo.lab_order_id,

                -- PASIEN
                p.no_rm,
                p.nama_lengkap,
                p.jenis_kelamin,
                TO_CHAR(
                    p.tanggal_lahir,
                    'YYYY-MM-DD'
                ) AS tanggal_lahir,

                -- KUNJUNGAN
                k.umur,
                TO_CHAR(
                    k.tanggal_kunjungan,
                    'YYYY-MM-DD HH24:MI'
                ) AS tanggal_kunjungan,
                k.nomor_kunjungan,

                -- LABORATORIUM
                lo.nomor_order_lab,
                r.ruangan_nama,

                TRIM(
                    COALESCE(d.gelar_depan || ' ', '') ||
                    d.nama_dokter ||
                    COALESCE(' ' || d.gelar_belakang, '')
                ) AS dokter,

                TO_CHAR(
                    lo.tanggal_order,
                    'YYYY-MM-DD HH24:MI'
                ) AS tanggal_permintaan,

                TO_CHAR(
                    lk.verified_at,
                    'YYYY-MM-DD HH24:MI'
                ) AS tanggal_pemeriksaan

            FROM lab_order_trx lo

            JOIN kunjungan_trx k
                ON k.kunjungan_id = lo.kunjungan_id

            JOIN pasien_mst p
                ON p.pasien_id = k.pasien_id

            LEFT JOIN dokter_mst d
                ON d.dokter_id = lo.dokter_id

            JOIN ruangan_mst r
                ON r.ruangan_id = k.ruangan_id

            LEFT JOIN lab_kunjungan_trx lk
                ON lk.lab_order_id = lo.lab_order_id

            WHERE lo.kunjungan_id = %s

            ORDER BY lo.tanggal_order, lo.lab_order_id
        """, (kunjungan_id,))

        rows_header = cur.fetchall()

        header_map = {}

        for row in rows_header:

            order_id = row[0]

            # Satu header per order.
            # Jika terdapat beberapa lab_kunjungan_trx,
            # gunakan verified_at yang tersedia.
            if order_id not in header_map:
                header_map[order_id] = {
                    "lab_order_id": order_id,

                    "pasien": {
                        "no_rm": row[1],
                        "nama": row[2],
                        "jenis_kelamin": row[3],
                        "tanggal_lahir": row[4]
                    },

                    "kunjungan": {
                        "umur": row[5],
                        "tanggal_kunjungan": row[6],
                        "no_kunjungan": row[7]
                    },

                    "laboratorium": {
                        "no_permintaan": row[8],
                        "ruangan": row[9],
                        "dokter": row[10],
                        "tanggal_permintaan": row[11],
                        "tanggal_pemeriksaan": row[12]
                    }
                }

            elif (
                not header_map[order_id]["laboratorium"]["tanggal_pemeriksaan"]
                and row[12]
            ):
                header_map[order_id]["laboratorium"]["tanggal_pemeriksaan"] = row[12]

        # =================================================
        # 5. AMBIL HASIL LABORATORIUM
        # =================================================

        cur.execute("""
            SELECT
                lh.lab_hasil_id,
                lh.lab_kunjungan_id,
                lh.created_at,

                lk.status,
                lk.verified_at,

                lg.lab_kunjungan_detail_id,

                pm.nama_pemeriksaan,
                pm.urutan_tampil,

                jp.nama_jenis,

                kk.nama_kelompok_lab,

                hd.lab_hasil_detail_id,
                hd.lab_pemeriksaan_detail_id,
                pd.nama_detail,

                pd.urutan_tampil,

                hd.nilai_hasil,
                hd.satuan_hasil,
                hd.nilai_normal_min,
                hd.nilai_normal_max,
                hd.flag,

                lk.lab_order_id

            FROM lab_hasil_trx lh

            LEFT JOIN lab_kunjungan_trx lk
                ON lk.lab_kunjungan_id = lh.lab_kunjungan_id

            LEFT JOIN lab_kunjungan_detail lg
                ON lg.lab_kunjungan_id = lh.lab_kunjungan_id

            LEFT JOIN lab_pemeriksaan_mst pm
                ON pm.lab_pemeriksaan_id = lg.lab_pemeriksaan_id

            LEFT JOIN lab_jenis_pemeriksaan_mst jp
                ON jp.lab_jenis_pemeriksaan_id =
                   pm.lab_jenis_pemeriksaan_id

            LEFT JOIN lab_kelompok_mst kk
                ON kk.lab_kelompok_id = jp.lab_kelompok_id

            LEFT JOIN lab_hasil_detail hd
                ON hd.lab_hasil_id = lh.lab_hasil_id
               AND hd.lab_kunjungan_detail_id =
                   lg.lab_kunjungan_detail_id

            LEFT JOIN lab_pemeriksaan_detail_mst pd
                ON pd.lab_pemeriksaan_detail_id =
                   hd.lab_pemeriksaan_detail_id

            WHERE lh.kunjungan_id = %s

            ORDER BY
                lh.created_at,
                lh.lab_hasil_id,
                kk.nama_kelompok_lab,
                jp.nama_jenis,
                pm.urutan_tampil,
                pd.urutan_tampil
        """, (kunjungan_id,))

        rows_hasil = cur.fetchall()

        hasil_map = {}

        for row in rows_hasil:

            hasil_id = row[0]
            order_id = row[19]

            if hasil_id not in hasil_map:

                hasil_map[hasil_id] = {
                    "lab_hasil_id": hasil_id,
                    "lab_kunjungan_id": row[1],
                    "lab_order_id": order_id,
                    "tanggal_hasil": serialize_value(row[2]),
                    "status": row[3],
                    "verified_at": serialize_value(row[4]),

                    # Header laporan sesuai order
                    "header": header_map.get(order_id),

                    "groups": {}
                }

            if row[5] is None:
                continue

            nama_pemeriksaan = row[6] or "-"
            nama_jenis = row[8] or "Pemeriksaan"
            nama_kelompok = row[9] or "Laboratorium"

            # =============================================
            # KELOMPOK LAB
            # =============================================

            groups_map = hasil_map[hasil_id]["groups"]

            if nama_kelompok not in groups_map:
                groups_map[nama_kelompok] = {
                    "nama_kelompok": nama_kelompok,
                    "jenis": {}
                }

            # =============================================
            # JENIS PEMERIKSAAN
            # =============================================

            jenis_map = groups_map[nama_kelompok]["jenis"]

            if nama_jenis not in jenis_map:
                jenis_map[nama_jenis] = {
                    "nama_jenis": nama_jenis,
                    "pemeriksaan": {}
                }

            # =============================================
            # PEMERIKSAAN
            # =============================================

            pemeriksaan_map = jenis_map[nama_jenis]["pemeriksaan"]

            if nama_pemeriksaan not in pemeriksaan_map:
                pemeriksaan_map[nama_pemeriksaan] = {
                    "nama_pemeriksaan": nama_pemeriksaan,
                    "detail": []
                }

            # =============================================
            # DETAIL HASIL
            # =============================================

            if row[10] is not None:
                pemeriksaan_map[nama_pemeriksaan]["detail"].append({
                    "lab_hasil_detail_id": row[10],
                    "lab_pemeriksaan_detail_id": row[11],
                    "nama_detail": row[12],
                    "nilai": row[14],
                    "satuan": row[15],
                    "nilai_normal_min": row[16],
                    "nilai_normal_max": row[17],
                    "flag": row[18]
                })

        # =================================================
        # 6. SUSUN HASIL MENJADI ARRAY
        # =================================================

        hasil = []

        for item in hasil_map.values():

            groups = []

            for kelompok in item["groups"].values():

                jenis_list = []

                for jenis in kelompok["jenis"].values():

                    jenis_list.append({
                        "nama_jenis": jenis["nama_jenis"],
                        "pemeriksaan": list(
                            jenis["pemeriksaan"].values()
                        )
                    })

                groups.append({
                    "nama_kelompok": kelompok["nama_kelompok"],
                    "jenis": jenis_list
                })

            item["groups"] = groups
            hasil.append(item)

        # =================================================
        # 7. RESPONSE
        # =================================================

        return jsonify({
            "success": True,

            "kunjungan_id": kunjungan_id,
            "pasien_id": pasien_id,

            "profil": profil,

            "total_order": len(orders),
            "total_hasil": len(hasil),

            "order": list(orders.values()),
            "header": list(header_map.values()),
            "hasil": hasil,

            "ada_laboratorium": bool(orders or hasil)
        })

    except Exception as e:

        print("[ERROR CASEMIX HASIL LAB]:", e)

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
# 4. HASIL RADIOLOGI CASEMIX
# Read-only: mengambil order, header hasil, detail tindakan,
# dan foto berdasarkan episode kunjungan (RJ maupun RI).
# =========================================================

@casemix_daftar_pasien_api.route(
    "/radiologi/<int:kunjungan_id>",
    methods=["GET"]
)
def hasil_radiologi_casemix(kunjungan_id):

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

        # 1. Validasi episode kunjungan.
        cur.execute("""
            SELECT kunjungan_id, pasien_id
            FROM kunjungan_trx
            WHERE kunjungan_id = %s
              AND batal_periksa_id IS NULL
        """, (kunjungan_id,))
        kunjungan = cur.fetchone()

        if not kunjungan:
            return jsonify({
                "success": False,
                "message": "Data kunjungan tidak ditemukan."
            }), 404

        pasien_id = kunjungan[1]

        # 2. Profil fasilitas, konsisten dengan endpoint Laboratorium.
        cur.execute("""
            SELECT
                p.profil_rs_id,
                p.nama_rs,
                p.alamat,
                p.logo_icon,
                p.logo_full,
                p.no_telp,
                p.email,
                CONCAT(
                    k.nama_kelurahan, ', ',
                    kc.nama_kecamatan, ', ',
                    kb.nama_kotakabupaten, ', ',
                    pv.nama_provinsi
                ) AS kelurahan_label
            FROM profil_rs p
            LEFT JOIN kelurahan_mst k
                ON p.kelurahan_id = k.kelurahan_id
            LEFT JOIN kecamatan_mst kc
                ON k.kecamatan_id = kc.kecamatan_id
            LEFT JOIN kotakabupaten_mst kb
                ON kc.kotakabupaten_id = kb.kotakabupaten_id
            LEFT JOIN provinsi_mst pv
                ON kb.provinsi_id = pv.provinsi_id
            ORDER BY p.profil_rs_id ASC
            LIMIT 1
        """)
        row_profil = cur.fetchone()
        profil = None
        if row_profil:
            profil = {
                "profil_rs_id": row_profil[0],
                "nama_rs": row_profil[1],
                "alamat": row_profil[2],
                "logo_icon": row_profil[3],
                "logo_full": row_profil[4],
                "no_telp": row_profil[5],
                "email": row_profil[6],
                "kelurahan_label": row_profil[7]
            }

        # 3. Order Radiologi. Kunjungan RI ditelusuri melalui
        # kunjungan_inap_trx.kunjungan_id.
        cur.execute("""
            SELECT
                ro.radiologi_order_id,
                ro.nomor_order_radiologi,
                ro.tanggal_order,
                ro.keterangan,
                rht.status,
                ro.kunjungan_id,
                ro.kunjungan_inap_id,
                ro.pasien_id

            FROM radiologi_order_trx ro

            LEFT JOIN kunjungan_inap_trx ki
                ON ki.kunjungan_inap_id = ro.kunjungan_inap_id

            LEFT JOIN radiologi_kunjungan_trx rkt
                ON rkt.radiologi_order_id = ro.radiologi_order_id

            LEFT JOIN radiologi_hasil_trx rht
                ON rht.radiologi_kunjungan_id =
                   rkt.radiologi_kunjungan_id

            WHERE ro.pasien_id = %s
              AND (
                    ro.kunjungan_id = %s
                    OR ki.kunjungan_id = %s
              )

            ORDER BY
                ro.tanggal_order,
                ro.radiologi_order_id

        """, (pasien_id, kunjungan_id, kunjungan_id))

        rows_order = cur.fetchall()

        order_map = {}
        for row in rows_order:
            order_map[row[0]] = {
                "radiologi_order_id": row[0],
                "nomor_order_radiologi": row[1],
                "tanggal_order": serialize_value(row[2]),
                "keterangan": row[3],
                "status": row[4],
                "kunjungan_id": row[5],
                "kunjungan_inap_id": row[6],
                "detail": []
            }

        if not order_map:
            return jsonify({
                "success": True,
                "kunjungan_id": kunjungan_id,
                "pasien_id": pasien_id,
                "profil": profil,
                "total_order": 0,
                "total_hasil": 0,
                "order": [],
                "hasil": [],
                "ada_radiologi": False
            })

        order_ids = list(order_map.keys())

        # 4. Detail order sesuai data permintaan.
        cur.execute("""
            SELECT
                rod.radiologi_order_id,
                rod.radiologi_order_detail_id,
                rod.radiologi_tindakan_id,
                rtm.radiologi_tindakan_nama
            FROM radiologi_order_detail rod
            LEFT JOIN radiologi_tindakan_mst rtm
                ON rtm.radiologi_tindakan_id = rod.radiologi_tindakan_id
            WHERE rod.radiologi_order_id = ANY(%s)
            ORDER BY rod.radiologi_order_detail_id
        """, (order_ids,))
        for row in cur.fetchall():
            if row[0] in order_map:
                order_map[row[0]]["detail"].append({
                    "radiologi_order_detail_id": row[1],
                    "radiologi_tindakan_id": row[2],
                    "tindakan": row[3] or "-"
                })

        # 5. Header hasil dan informasi pasien/kunjungan.
        cur.execute("""
            SELECT
                ro.radiologi_order_id,
                rht.radiologi_hasil_id,
                rht.tanggal_hasil,
                rht.status,
                p.no_rm,
                p.nama_lengkap,
                p.jenis_kelamin,
                TO_CHAR(p.tanggal_lahir, 'DD-MM-YYYY') AS tanggal_lahir,
                COALESCE(kt.umur, '-') AS umur,
                TO_CHAR(
                    COALESCE(kt.tanggal_kunjungan, ki.tanggal_inap),
                    'DD-MM-YYYY HH24:MI'
                ) AS tanggal_kunjungan,
                COALESCE(kt.nomor_kunjungan, '-') AS no_kunjungan,
                COALESCE(r.ruangan_nama, '-') AS ruangan,
                COALESCE(
                    TRIM(
                        COALESCE(d.gelar_depan || ' ', '') ||
                        d.nama_dokter ||
                        COALESCE(' ' || d.gelar_belakang, '')
                    ), '-'
                ) AS dokter_pengirim,
                COALESCE(ro.nomor_order_radiologi, '-') AS nomor_order,
                TO_CHAR(ro.tanggal_order, 'DD-MM-YYYY HH24:MI') AS tanggal_permintaan,
                TO_CHAR(rht.tanggal_hasil, 'DD-MM-YYYY HH24:MI') AS tanggal_verifikasi,
                COALESCE(
                    TRIM(
                        COALESCE(dr.gelar_depan || ' ', '') ||
                        dr.nama_dokter ||
                        COALESCE(' ' || dr.gelar_belakang, '')
                    ), '-'
                ) AS dokter_radiologi
            FROM radiologi_order_trx ro
            JOIN radiologi_kunjungan_trx rkt
                ON rkt.radiologi_order_id = ro.radiologi_order_id
            JOIN radiologi_hasil_trx rht
                ON rht.radiologi_kunjungan_id = rkt.radiologi_kunjungan_id
            JOIN pasien_mst p
                ON p.pasien_id = ro.pasien_id
            LEFT JOIN kunjungan_inap_trx ki
                ON ki.kunjungan_inap_id = ro.kunjungan_inap_id
            LEFT JOIN kunjungan_trx kt
                ON kt.kunjungan_id = COALESCE(ki.kunjungan_id, ro.kunjungan_id)
            LEFT JOIN ruangan_mst r
                ON r.ruangan_id = ro.ruangan_asal_id
            LEFT JOIN dokter_mst d
                ON d.dokter_id = ro.dokter_id
            LEFT JOIN dokter_mst dr
                ON dr.dokter_id = rkt.dokter_radiologi_id
            WHERE ro.radiologi_order_id = ANY(%s)
            ORDER BY ro.tanggal_order, ro.radiologi_order_id
        """, (order_ids,))

        headers = {}
        for row in cur.fetchall():
            order_id = row[0]
            headers[order_id] = {
                "radiologi_order_id": order_id,
                "radiologi_hasil_id": row[1],
                "tanggal_hasil": serialize_value(row[2]),
                "status": row[3],
                "pasien": {
                    "no_rm": row[4],
                    "nama": row[5],
                    "jenis_kelamin": row[6],
                    "tanggal_lahir": row[7]
                },
                "kunjungan": {
                    "umur": row[8],
                    "tanggal_kunjungan": row[9],
                    "no_kunjungan": row[10]
                },
                "radiologi": {
                    "ruangan": row[11],
                    "dokter_pengirim": row[12],
                    "nomor_order_radiologi": row[13],
                    "tanggal_permintaan": row[14],
                    "tanggal_verifikasi": row[15],
                    "tanggal_pemeriksaan": row[15],
                    "dokter_radiologi": row[16]
                },
                "detail": []
            }

        # 6. Detail hasil tindakan. Hanya hasil yang terhubung
        # ke order pada episode kunjungan ini.
        cur.execute("""
            SELECT
                ro.radiologi_order_id,
                rhd.radiologi_hasil_detail_id,
                rhd.radiologi_hasil_id,
                rmm.radiologi_modalitas_nama,
                COALESCE(rtm.radiologi_tindakan_nama, '-'),
                rhd.hasil,
                rhd.kesimpulan,
                rhd.keterangan
            FROM radiologi_order_trx ro
            JOIN radiologi_kunjungan_trx rkt
                ON rkt.radiologi_order_id = ro.radiologi_order_id
            JOIN radiologi_hasil_trx rht
                ON rht.radiologi_kunjungan_id = rkt.radiologi_kunjungan_id
            JOIN radiologi_hasil_detail rhd
                ON rhd.radiologi_hasil_id = rht.radiologi_hasil_id
            JOIN radiologi_kunjungan_detail rkd
                ON rkd.radiologi_kunjungan_detail_id = rhd.radiologi_kunjungan_detail_id
            LEFT JOIN radiologi_order_detail rod
                ON rod.radiologi_order_detail_id = rkd.radiologi_order_detail_id
            LEFT JOIN radiologi_tindakan_mst rtm
                ON (
                    rtm.radiologi_tindakan_id = rod.radiologi_tindakan_id
                    OR (
                        rod.radiologi_tindakan_id IS NULL
                        AND rtm.tindakan_id = rkd.tindakan_id
                    )
                )
            LEFT JOIN radiologi_modalitas_mst rmm
                ON rmm.radiologi_modalitas_id = rtm.radiologi_modalitas_id
            WHERE ro.radiologi_order_id = ANY(%s)
            ORDER BY ro.radiologi_order_id, rhd.radiologi_hasil_detail_id
        """, (order_ids,))

        detail_rows = cur.fetchall()
        detail_ids = []
        hasil = []
        hasil_by_order = {}

        for row in detail_rows:
            order_id = row[0]
            detail = {
                "radiologi_hasil_detail_id": row[1],
                "radiologi_hasil_id": row[2],
                "modalitas": row[3] or "-",
                "jenis_pemeriksaan": "-",
                "tindakan": row[4] or "-",
                "hasil": row[5] or "",
                "kesimpulan": row[6] or "",
                "keterangan": row[7] or "",
                "foto": []
            }
            detail_ids.append(row[1])
            if order_id not in hasil_by_order:
                header = headers.get(order_id)
                hasil_by_order[order_id] = {
                    "radiologi_order_id": order_id,
                    "radiologi_hasil_id": row[2],
                    "header": header,
                    "detail": []
                }
            hasil_by_order[order_id]["detail"].append(detail)
            if header is not None:
                header["detail"].append(detail)

        # 7. Foto per detail hasil (jika ada).
        if detail_ids:
            cur.execute("""
                SELECT
                    radiologi_hasil_foto_id,
                    radiologi_hasil_detail_id,
                    nama_file,
                    foto_url,
                    keterangan,
                    urutan,
                    created_at
                FROM radiologi_hasil_foto
                WHERE radiologi_hasil_detail_id = ANY(%s)
                ORDER BY urutan ASC, radiologi_hasil_foto_id ASC
            """, (detail_ids,))
            foto_by_detail = {}
            for row in cur.fetchall():
                foto_by_detail.setdefault(row[1], []).append({
                    "radiologi_hasil_foto_id": row[0],
                    "radiologi_hasil_detail_id": row[1],
                    "nama_file": row[2],
                    "foto_url": row[3],
                    "keterangan": row[4] or "",
                    "urutan": row[5],
                    "created_at": serialize_value(row[6])
                })
            for item in hasil_by_order.values():
                for detail in item["detail"]:
                    detail["foto"] = foto_by_detail.get(
                        detail["radiologi_hasil_detail_id"], []
                    )

        hasil = list(hasil_by_order.values())

        return jsonify({
            "success": True,
            "kunjungan_id": kunjungan_id,
            "pasien_id": pasien_id,
            "profil": profil,
            "total_order": len(order_map),
            "total_hasil": len(hasil),
            "order": list(order_map.values()),
            "header": list(headers.values()),
            "hasil": hasil,
            "ada_radiologi": bool(order_map or hasil)
        })

    except Exception as e:
        print("[ERROR CASEMIX HASIL RADIOLOGI]:", e)
        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()
