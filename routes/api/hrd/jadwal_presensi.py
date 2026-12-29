
from flask import Blueprint, jsonify, request
from extensions.db import get_db
from datetime import date, datetime, timedelta


jadwal_presensi_api = Blueprint(
    "jadwal_presensi_api",
    __name__,
    url_prefix="/api/hrd/jadwal_presensi"
)


# =====================================================
# HELPER RESPONSE
# =====================================================

def response_ok(data=None, message="Berhasil", status=200):
    return jsonify({
        "success": True,
        "message": message,
        "data": data
    }), status


def response_error(message, status=400):
    return jsonify({
        "success": False,
        "message": message
    }), status


def parse_tanggal(value):
    try:
        return date.fromisoformat(value)
    except (TypeError, ValueError):
        return None


def parse_datetime(value):
    if not value:
        return None

    try:
        return datetime.fromisoformat(value)
    except (TypeError, ValueError):
        raise ValueError("Format tanggal dan waktu tidak valid.")


def waktu_pulang_jadwal(tanggal, jam_mulai, jam_selesai, lintas_hari):
    tanggal_pulang = tanggal

    if lintas_hari or jam_selesai < jam_mulai:
        tanggal_pulang = tanggal + timedelta(days=1)

    return datetime.combine(tanggal_pulang, jam_selesai)


# =====================================================
# MASTER RUANGAN, PEGAWAI, SHIFT, STATUS PRESENSI
# GET /api/hrd/jadwal_presensi/master
# =====================================================

@jadwal_presensi_api.route("/master", methods=["GET"])
def master_jadwal_presensi():

    conn = get_db()
    cur = conn.cursor()

    try:
        # ---------------- RUANGAN ----------------
        cur.execute("""
            SELECT
                ruangan_id,
                ruangan_nama
            FROM ruangan_mst
            WHERE status = TRUE
            ORDER BY ruangan_nama
        """)

        ruangan = [
            {
                "ruangan_id": row[0],
                "ruangan_nama": row[1],
                "nama": row[1]
            }
            for row in cur.fetchall()
        ]

        # ---------------- PEGAWAI ----------------
        # Ruangan pegawai diambil dari pegawai_mst.ruangan_id.
        cur.execute("""
            SELECT
                p.pegawai_id,
                p.nip,
                p.nama_lengkap,
                p.ruangan_id,
                r.ruangan_nama
            FROM pegawai_mst p
            LEFT JOIN ruangan_mst r
                ON r.ruangan_id = p.ruangan_id
            ORDER BY p.nama_lengkap
        """)

        pegawai = [
            {
                "pegawai_id": row[0],
                "nip": row[1],
                "nama_lengkap": row[2],
                "nama": row[2],
                "ruangan_id": row[3],
                "ruangan_nama": row[4]
            }
            for row in cur.fetchall()
        ]

        # ---------------- SHIFT ----------------
        cur.execute("""
            SELECT
                hr_shift_id,
                hr_shift_kode,
                hr_shift_nama,
                hr_shift_jam_mulai,
                hr_shift_jam_selesai,
                hr_shift_lintas_hari
            FROM hr_shift_mst
            WHERE hr_shift_status_aktif = TRUE
            ORDER BY hr_shift_jam_mulai, hr_shift_nama
        """)

        shift = [
            {
                "hr_shift_id": row[0],
                "hr_shift_kode": row[1],
                "hr_shift_nama": row[2],
                "hr_shift_jam_mulai": (
                    row[3].strftime("%H:%M:%S") if row[3] else None
                ),
                "hr_shift_jam_selesai": (
                    row[4].strftime("%H:%M:%S") if row[4] else None
                ),
                "hr_shift_lintas_hari": row[5]
            }
            for row in cur.fetchall()
        ]

        # ---------------- STATUS PRESENSI ----------------
        cur.execute("""
            SELECT
                hr_status_presensi_id,
                hr_status_presensi_kode,
                hr_status_presensi_nama,
                hr_status_presensi_potong_uang_makan,
                hr_status_presensi_potong_transport,
                hr_status_presensi_perlu_jam
            FROM hr_status_presensi_mst
            WHERE hr_status_presensi_status_aktif = TRUE
            ORDER BY hr_status_presensi_nama
        """)

        status_presensi = [
            {
                "hr_status_presensi_id": row[0],
                "hr_status_presensi_kode": row[1],
                "hr_status_presensi_nama": row[2],
                "hr_status_presensi_potong_uang_makan": row[3],
                "hr_status_presensi_potong_transport": row[4],
                "hr_status_presensi_perlu_jam": row[5]
            }
            for row in cur.fetchall()
        ]

        return response_ok({
            "ruangan": ruangan,
            "pegawai": pegawai,
            "shift": shift,
            "status_presensi": status_presensi
        })

    except Exception as e:
        return response_error(
            f"Gagal mengambil master jadwal: {str(e)}",
            500
        )

    finally:
        cur.close()
        conn.close()


# =====================================================
# LIST JADWAL + PRESENSI
# GET /api/hrd/jadwal_presensi/list
# =====================================================

@jadwal_presensi_api.route("/list", methods=["GET"])
def list_jadwal_presensi():

    tanggal_awal = request.args.get("tanggal_awal", "")
    tanggal_akhir = request.args.get("tanggal_akhir", "")
    ruangan_id = request.args.get("ruangan_id", "").strip()

    awal = parse_tanggal(tanggal_awal)
    akhir = parse_tanggal(tanggal_akhir)

    if not awal or not akhir:
        return response_error(
            "Tanggal awal dan tanggal akhir wajib diisi dengan format YYYY-MM-DD."
        )

    if awal > akhir:
        return response_error(
            "Tanggal awal tidak boleh melebihi tanggal akhir."
        )

    if (akhir - awal).days > 92:
        return response_error("Periode maksimal 93 hari.")

    params = [awal, akhir]

    # -----------------------------------------------------
    # DATA JADWAL + PRESENSI
    # Gabungkan record MASUK (jenis 1) dan PULANG (jenis 2)
    # menjadi satu data untuk setiap jadwal.
    # -----------------------------------------------------
    query = """
        SELECT
            j.hr_jadwal_id,
            j.pegawai_id,
            p.nama_lengkap,
            p.nip,
            COALESCE(j.ruangan_id, pr.ruangan_id) AS ruangan_id,
            r.ruangan_nama,
            j.hr_shift_id,
            s.hr_shift_kode,
            s.hr_shift_nama,
            j.hr_jadwal_tanggal,
            j.hr_jadwal_jam_mulai,
            j.hr_jadwal_jam_selesai,
            j.hr_jadwal_lintas_hari,
            j.hr_jadwal_keterangan,

            pr.hr_presensi_id,
            pr.hr_status_presensi_id,
            st.hr_status_presensi_kode,
            st.hr_status_presensi_nama,
            pr.hr_presensi_jam_masuk,
            pr.hr_presensi_jam_pulang,
            pr.hr_presensi_terlambat_detik,
            pr.hr_presensi_pulang_cepat_detik,
            pr.hr_presensi_keterangan

        FROM hr_jadwal_trx j

        JOIN pegawai_mst p
            ON p.pegawai_id = j.pegawai_id

        JOIN hr_shift_mst s
            ON s.hr_shift_id = j.hr_shift_id

        LEFT JOIN LATERAL (
            SELECT
                MAX(pr.hr_presensi_id) AS hr_presensi_id,

                (
                    ARRAY_AGG(
                        pr.hr_status_presensi_id
                        ORDER BY pr.hr_presensi_id DESC
                    )
                )[1] AS hr_status_presensi_id,

                MAX(pr.hr_presensi_jam_masuk)
                    FILTER (
                        WHERE pr.hr_jenis_presensi_id = 1
                    ) AS hr_presensi_jam_masuk,

                MAX(pr.hr_presensi_jam_pulang)
                    FILTER (
                        WHERE pr.hr_jenis_presensi_id = 2
                    ) AS hr_presensi_jam_pulang,

                COALESCE(
                    MAX(pr.hr_presensi_terlambat_detik)
                        FILTER (
                            WHERE pr.hr_jenis_presensi_id = 1
                        ),
                    0
                ) AS hr_presensi_terlambat_detik,

                COALESCE(
                    MAX(pr.hr_presensi_pulang_cepat_detik)
                        FILTER (
                            WHERE pr.hr_jenis_presensi_id = 2
                        ),
                    0
                ) AS hr_presensi_pulang_cepat_detik,

                (
                    ARRAY_AGG(
                        pr.hr_presensi_keterangan
                        ORDER BY pr.hr_presensi_id DESC
                    )
                )[1] AS hr_presensi_keterangan,

                (
                    ARRAY_AGG(
                        pr.ruangan_id
                        ORDER BY pr.hr_presensi_id DESC
                    )
                )[1] AS ruangan_id

            FROM hr_presensi_trx pr
            WHERE pr.hr_jadwal_id = j.hr_jadwal_id
        ) pr ON TRUE

        LEFT JOIN ruangan_mst r
        ON r.ruangan_id = COALESCE(j.ruangan_id, pr.ruangan_id)

        LEFT JOIN hr_status_presensi_mst st
            ON st.hr_status_presensi_id = pr.hr_status_presensi_id

        WHERE j.hr_jadwal_tanggal BETWEEN %s AND %s
    """

    if ruangan_id:
        try:
            ruangan_id = int(ruangan_id)
        except ValueError:
            return response_error("Ruangan tidak valid.")

        query += " AND COALESCE(j.ruangan_id, pr.ruangan_id) = %s"
        params.append(ruangan_id)

    query += """
        ORDER BY
            j.hr_jadwal_tanggal,
            r.ruangan_nama,
            s.hr_shift_jam_mulai,
            p.nama_lengkap
    """

    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute(query, tuple(params))
        rows = cur.fetchall()

        data = []

        # -----------------------------------------------------
        # FORMAT DATA JADWAL
        # -----------------------------------------------------
        for row in rows:
            data.append({
                "hr_jadwal_id": row[0],
                "jadwal_id": row[0],

                "pegawai_id": row[1],
                "nama_lengkap": row[2],
                "nama": row[2],
                "nip": row[3],

                "ruangan_id": row[4],
                "ruangan_nama": row[5],

                "hr_shift_id": row[6],
                "shift_id": row[6],
                "hr_shift_kode": row[7],
                "hr_shift_nama": row[8],
                "shift_nama": row[8],

                "tanggal": row[9].isoformat() if row[9] else None,

                "jam_mulai": (
                    row[10].strftime("%H:%M:%S") if row[10] else None
                ),
                "jam_selesai": (
                    row[11].strftime("%H:%M:%S") if row[11] else None
                ),

                "hr_jadwal_lintas_hari": row[12],
                "lintas_hari": row[12],
                "keterangan": row[13],

                "hr_presensi_id": row[14],
                "status_presensi_id": row[15],
                "hr_status_presensi_id": row[15],
                "status_presensi_kode": row[16],
                "status_presensi_nama": row[17],

                "jam_masuk": (
                    row[18].isoformat(sep=" ") if row[18] else None
                ),
                "jam_pulang": (
                    row[19].isoformat(sep=" ") if row[19] else None
                ),

                "terlambat_detik": row[20] or 0,
                "pulang_cepat_detik": row[21] or 0,
                "presensi_keterangan": row[22],

                "jenis_data": "jadwal",
                "presensi_tanpa_jadwal": False
            })

        # -----------------------------------------------------
        # PRESENSI TANPA JADWAL
        # -----------------------------------------------------
        presensi_params = [awal, akhir]

        presensi_query = """
            SELECT
                pr.pegawai_id,
                p.nama_lengkap,
                p.nip,
                pr.ruangan_id,
                r.ruangan_nama,

                COALESCE(
                    pr.hr_presensi_jam_masuk::date,
                    pr.hr_presensi_jam_pulang::date
                ) AS tanggal_presensi,

                MAX(pr.hr_presensi_id) AS hr_presensi_id,

                (ARRAY_AGG(
                    pr.hr_status_presensi_id
                    ORDER BY pr.hr_presensi_id DESC
                ))[1] AS hr_status_presensi_id,

                (ARRAY_AGG(
                    st.hr_status_presensi_kode
                    ORDER BY pr.hr_presensi_id DESC
                ))[1] AS status_presensi_kode,

                (ARRAY_AGG(
                    st.hr_status_presensi_nama
                    ORDER BY pr.hr_presensi_id DESC
                ))[1] AS status_presensi_nama,

                MAX(pr.hr_presensi_jam_masuk)
                    FILTER (WHERE pr.hr_jenis_presensi_id = 1)
                    AS jam_masuk,

                MAX(pr.hr_presensi_jam_pulang)
                    FILTER (WHERE pr.hr_jenis_presensi_id = 2)
                    AS jam_pulang,

                COALESCE(
                    MAX(pr.hr_presensi_terlambat_detik)
                        FILTER (WHERE pr.hr_jenis_presensi_id = 1),
                    0
                ) AS terlambat_detik,

                COALESCE(
                    MAX(pr.hr_presensi_pulang_cepat_detik)
                        FILTER (WHERE pr.hr_jenis_presensi_id = 2),
                    0
                ) AS pulang_cepat_detik,

                (ARRAY_AGG(
                    pr.hr_presensi_keterangan
                    ORDER BY pr.hr_presensi_id DESC
                ))[1] AS presensi_keterangan

            FROM hr_presensi_trx pr

            JOIN pegawai_mst p
                ON p.pegawai_id = pr.pegawai_id

            LEFT JOIN ruangan_mst r
                ON r.ruangan_id = pr.ruangan_id

            LEFT JOIN hr_status_presensi_mst st
                ON st.hr_status_presensi_id = pr.hr_status_presensi_id

            WHERE pr.hr_jadwal_id IS NULL
              AND COALESCE(
                    pr.hr_presensi_jam_masuk::date,
                    pr.hr_presensi_jam_pulang::date
                  ) BETWEEN %s AND %s
        """

        presensi_params = [awal, akhir]

        if ruangan_id:
            presensi_query += " AND pr.ruangan_id = %s"
            presensi_params.append(ruangan_id)

        presensi_query += """
            GROUP BY
                pr.pegawai_id,
                p.nama_lengkap,
                p.nip,
                pr.ruangan_id,
                r.ruangan_nama,
                tanggal_presensi

            ORDER BY
                tanggal_presensi,
                r.ruangan_nama,
                p.nama_lengkap
        """

        cur.execute(presensi_query, tuple(presensi_params))
        presensi_rows = cur.fetchall()

        # -----------------------------------------------------
        # FORMAT DATA PRESENSI TANPA JADWAL
        # -----------------------------------------------------
        for row in presensi_rows:
            tanggal_presensi = row[5]
        
            data.append({
                "hr_jadwal_id": None,
                "jadwal_id": None,
        
                "pegawai_id": row[0],
                "nama_lengkap": row[1],
                "nama": row[1],
                "nip": row[2],
        
                "ruangan_id": row[3],
                "ruangan_nama": row[4],
        
                "hr_shift_id": None,
                "shift_id": None,
                "hr_shift_kode": None,
                "hr_shift_nama": None,
                "shift_nama": None,
        
                "tanggal": (
                    tanggal_presensi.isoformat()
                    if tanggal_presensi else None
                ),
        
                "jam_mulai": None,
                "jam_selesai": None,
                "hr_jadwal_lintas_hari": False,
                "lintas_hari": False,
        
                "keterangan": "Presensi tanpa jadwal",
        
                "hr_presensi_id": row[6],
                "status_presensi_id": row[7],
                "hr_status_presensi_id": row[7],
                "status_presensi_kode": row[8],
                "status_presensi_nama": row[9],
        
                "jam_masuk": (
                    row[10].isoformat(sep=" ") if row[10] else None
                ),
                "jam_pulang": (
                    row[11].isoformat(sep=" ") if row[11] else None
                ),
        
                "terlambat_detik": row[12] or 0,
                "pulang_cepat_detik": row[13] or 0,
                "presensi_keterangan": row[14],
        
                "jenis_data": "presensi_tanpa_jadwal",
                "presensi_tanpa_jadwal": True
            })

        # -----------------------------------------------------
        # URUTKAN DATA
        # -----------------------------------------------------
        data.sort(
            key=lambda item: (
                item["tanggal"] or "",
                item["nama_lengkap"] or ""
            )
        )

        return response_ok(data)

    except Exception as e:
        return response_error(
            f"Gagal mengambil jadwal: {str(e)}",
            500
        )

    finally:
        cur.close()
        conn.close()

# =====================================================
# SIMPAN / UPDATE JADWAL + PRESENSI
# POST /api/hrd/jadwal_presensi/save
# =====================================================

@jadwal_presensi_api.route("/save", methods=["POST"])
def save_jadwal():

    data = request.get_json(silent=True) or {}

    # -------------------------------------------------
    # 1. AMBIL INPUT
    # -------------------------------------------------
    jadwal_id = data.get("hr_jadwal_id") or data.get("jadwal_id")

    pegawai_id = data.get("pegawai_id")
    ruangan_id = data.get("ruangan_id")
    shift_id = data.get("hr_shift_id")
    tanggal = parse_tanggal(data.get("tanggal"))

    keterangan_jadwal = data.get("keterangan")

    status_id = data.get("hr_status_presensi_id")
    jam_masuk_input = data.get("jam_masuk") or None
    jam_pulang_input = data.get("jam_pulang") or None
    keterangan_presensi = data.get("keterangan_presensi")

    # Opsional: ID presensi dari mesin
    presensi_mesin_id = data.get("hr_presensi_id_mesin")
    update_presensi_mesin = data.get("update_presensi_mesin")

    # Opsional: ID presensi MASUK manual jika frontend memilikinya
    presensi_masuk_id = data.get("hr_presensi_id_masuk")

    # -------------------------------------------------
    # 2. VALIDASI INPUT DASAR
    # -------------------------------------------------
    if not all([pegawai_id, ruangan_id, shift_id, tanggal]):
        return response_error(
            "Pegawai, ruangan, shift, dan tanggal wajib diisi."
        )

    try:
        pegawai_id = int(pegawai_id)
        ruangan_id = int(ruangan_id)
        shift_id = int(shift_id)

        if jadwal_id:
            jadwal_id = int(jadwal_id)

        if status_id:
            status_id = int(status_id)

        if presensi_mesin_id:
            presensi_mesin_id = int(presensi_mesin_id)

        if presensi_masuk_id:
            presensi_masuk_id = int(presensi_masuk_id)

    except (TypeError, ValueError):
        return response_error("ID yang dikirim tidak valid.")

    if presensi_mesin_id and update_presensi_mesin not in (True, False):
        return response_error(
            "Keputusan untuk presensi mesin belum diberikan."
        )

    try:
        jam_masuk_dt = parse_datetime(jam_masuk_input)
        jam_pulang_dt = parse_datetime(jam_pulang_input)
    except (ValueError, TypeError) as e:
        return response_error(str(e))

    conn = get_db()
    cur = conn.cursor()

    try:
        # -------------------------------------------------
        # 3. VALIDASI SHIFT
        # -------------------------------------------------
        cur.execute("""
            SELECT
                hr_shift_jam_mulai,
                hr_shift_jam_selesai,
                hr_shift_lintas_hari
            FROM hr_shift_mst
            WHERE hr_shift_id = %s
              AND hr_shift_status_aktif = TRUE
        """, (shift_id,))

        shift = cur.fetchone()

        if not shift:
            conn.rollback()
            return response_error("Shift tidak ditemukan atau tidak aktif.")

        jam_shift_mulai, jam_shift_selesai, lintas_hari = shift
        lintas_hari = bool(lintas_hari)

        # -------------------------------------------------
        # 4. VALIDASI PEGAWAI
        # -------------------------------------------------
        cur.execute("""
            SELECT pegawai_id
            FROM pegawai_mst
            WHERE pegawai_id = %s
        """, (pegawai_id,))

        if not cur.fetchone():
            conn.rollback()
            return response_error("Pegawai tidak ditemukan.")

        # -------------------------------------------------
        # 5. VALIDASI RUANGAN
        # -------------------------------------------------
        cur.execute("""
            SELECT ruangan_id
            FROM ruangan_mst
            WHERE ruangan_id = %s
              AND status = TRUE
        """, (ruangan_id,))

        if not cur.fetchone():
            conn.rollback()
            return response_error(
                "Ruangan tidak ditemukan atau tidak aktif."
            )

        # -------------------------------------------------
        # 6. JIKA UPDATE, KUNCI DAN VALIDASI JADWAL LAMA
        # -------------------------------------------------
        if jadwal_id:
            cur.execute("""
                SELECT
                    hr_jadwal_id,
                    pegawai_id,
                    hr_jadwal_tanggal
                FROM hr_jadwal_trx
                WHERE hr_jadwal_id = %s
                FOR UPDATE
            """, (jadwal_id,))

            jadwal_lama = cur.fetchone()

            if not jadwal_lama:
                conn.rollback()
                return response_error("Jadwal yang akan diupdate tidak ditemukan.", 404)

            if jadwal_lama[1] != pegawai_id:
                conn.rollback()
                return response_error(
                    "Jadwal tersebut bukan milik pegawai yang dipilih.",
                    403
                )

            # Cek jadwal lain milik pegawai pada tanggal tersebut.
            cur.execute("""
                SELECT hr_jadwal_id
                FROM hr_jadwal_trx
                WHERE pegawai_id = %s
                  AND hr_jadwal_tanggal = %s
                  AND hr_jadwal_id <> %s
                LIMIT 1
            """, (pegawai_id, tanggal, jadwal_id))

        else:
            # Jika create, cek apakah sudah ada jadwal pada tanggal itu.
            cur.execute("""
                SELECT hr_jadwal_id
                FROM hr_jadwal_trx
                WHERE pegawai_id = %s
                  AND hr_jadwal_tanggal = %s
                LIMIT 1
            """, (pegawai_id, tanggal))

        if cur.fetchone():
            conn.rollback()
            return response_error(
                "Pegawai sudah memiliki jadwal lain pada tanggal tersebut.",
                409
            )

        # -------------------------------------------------
        # 7. VALIDASI STATUS PRESENSI
        # -------------------------------------------------
        perlu_jam = False

        if status_id:
            cur.execute("""
                SELECT
                    hr_status_presensi_kode,
                    hr_status_presensi_perlu_jam
                FROM hr_status_presensi_mst
                WHERE hr_status_presensi_id = %s
                  AND hr_status_presensi_status_aktif = TRUE
            """, (status_id,))

            status = cur.fetchone()

            if not status:
                conn.rollback()
                return response_error(
                    "Status presensi tidak ditemukan atau tidak aktif."
                )

            perlu_jam = bool(status[1])

            # Status yang tidak memerlukan jam: kosongkan input jam.
            if not perlu_jam:
                jam_masuk_dt = None
                jam_pulang_dt = None

            # Untuk status yang perlu jam, izinkan salah satu jam kosong.
            # Jangan memaksa jam masuk dan jam pulang harus sama-sama ada.

            # Normalisasi jam pulang shift lintas hari.
            if lintas_hari and jam_pulang_dt:
                if jam_pulang_dt.date() == tanggal:
                    jam_pulang_dt += timedelta(days=1)

                if jam_pulang_dt.date() != tanggal + timedelta(days=1):
                    conn.rollback()
                    return response_error(
                        "Tanggal jam pulang shift lintas hari tidak sesuai "
                        "dengan tanggal jadwal."
                    )

            elif jam_pulang_dt and jam_pulang_dt.date() < tanggal:
                conn.rollback()
                return response_error(
                    "Tanggal jam pulang tidak boleh sebelum tanggal jadwal."
                )

            if (
                jam_masuk_dt
                and jam_pulang_dt
                and jam_pulang_dt < jam_masuk_dt
            ):
                conn.rollback()
                return response_error(
                    "Jam pulang tidak boleh lebih awal dari jam masuk."
                )

            if not keterangan_presensi or not str(
                keterangan_presensi
            ).strip():
                conn.rollback()
                return response_error(
                    "Keterangan presensi wajib diisi jika status dipilih."
                )

        # -------------------------------------------------
        # 8. AMBIL ID JENIS PRESENSI MASUK DAN PULANG
        # -------------------------------------------------
        cur.execute("""
            SELECT
                hr_jenis_presensi_id,
                UPPER(hr_jenis_presensi_kode)
            FROM hr_jenis_presensi_mst
            WHERE aktif = TRUE
              AND UPPER(hr_jenis_presensi_kode) IN ('MASUK', 'PULANG')
        """)

        jenis_presensi = {
            kode: jenis_id
            for jenis_id, kode in cur.fetchall()
        }

        jenis_masuk_id = jenis_presensi.get("MASUK")
        jenis_pulang_id = jenis_presensi.get("PULANG")

        if not jenis_masuk_id or not jenis_pulang_id:
            conn.rollback()
            return response_error(
                "Master jenis presensi MASUK/PULANG belum lengkap atau tidak aktif."
            )

        # -------------------------------------------------
        # 9. INSERT ATAU UPDATE JADWAL
        # -------------------------------------------------
        if jadwal_id:
            cur.execute("""
                UPDATE hr_jadwal_trx
                SET
                    ruangan_id = %s,
                    hr_shift_id = %s,
                    hr_jadwal_tanggal = %s,
                    hr_jadwal_jam_mulai = %s,
                    hr_jadwal_jam_selesai = %s,
                    hr_jadwal_lintas_hari = %s,
                    hr_jadwal_keterangan = %s
                WHERE hr_jadwal_id = %s
                RETURNING hr_jadwal_id
            """, (
                ruangan_id,
                shift_id,
                tanggal,
                jam_shift_mulai,
                jam_shift_selesai,
                lintas_hari,
                keterangan_jadwal,
                jadwal_id
            ))

            jadwal_id = cur.fetchone()[0]
            aksi_jadwal = "updated"

        else:
            cur.execute("""
                INSERT INTO hr_jadwal_trx (
                    pegawai_id,
                    ruangan_id,
                    hr_shift_id,
                    hr_jadwal_tanggal,
                    hr_jadwal_jam_mulai,
                    hr_jadwal_jam_selesai,
                    hr_jadwal_lintas_hari,
                    hr_jadwal_keterangan
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                RETURNING hr_jadwal_id
            """, (
                pegawai_id,
                ruangan_id,
                shift_id,
                tanggal,
                jam_shift_mulai,
                jam_shift_selesai,
                lintas_hari,
                keterangan_jadwal
            ))

            jadwal_id = cur.fetchone()[0]
            aksi_jadwal = "inserted"

        # -------------------------------------------------
        # 10. STATUS TIDAK DIPILIH: JADWAL SAJA, PRESENSI TETAP
        # -------------------------------------------------
        # Jika sudah ada presensi MASUK manual untuk pegawai/tanggal ini
        # yang belum terhubung ke jadwal, hubungkan record tersebut.
        # Jangan mengubah jam/status/keterangan presensinya.
        if not status_id:
            cur.execute("""
                SELECT hr_presensi_id
                FROM hr_presensi_trx
                WHERE pegawai_id = %s
                  AND hr_jenis_presensi_id = %s
                  AND hr_presensi_jam_masuk::date = %s
                  AND (hr_jadwal_id IS NULL OR hr_jadwal_id = %s)
                ORDER BY
                    CASE WHEN hr_jadwal_id = %s THEN 0 ELSE 1 END,
                    hr_presensi_id
                LIMIT 1
                FOR UPDATE
            """, (
                pegawai_id,
                jenis_masuk_id,
                tanggal,
                jadwal_id,
                jadwal_id
            ))
            presensi_masuk_existing = cur.fetchone()

            if presensi_masuk_existing:
                cur.execute("""
                    UPDATE hr_presensi_trx
                    SET hr_jadwal_id = %s,
                        ruangan_id = %s,
                        hr_presensi_updated_at = CURRENT_TIMESTAMP
                    WHERE hr_presensi_id = %s
                      AND (hr_jadwal_id IS NULL OR hr_jadwal_id = %s)
                """, (
                    jadwal_id,
                    ruangan_id,
                    presensi_masuk_existing[0],
                    jadwal_id
                ))

            conn.commit()

            return response_ok(
                {
                    "hr_jadwal_id": jadwal_id,
                    "aksi_jadwal": aksi_jadwal,
                    "hr_presensi_id_masuk": (
                        presensi_masuk_existing[0]
                        if presensi_masuk_existing else None
                    ),
                    "presensi_disimpan": False,
                    "presensi_diubah": False
                },
                "Jadwal berhasil disimpan. Data presensi tetap dipertahankan.",
                201 if aksi_jadwal == "inserted" else 200
            )

        # -------------------------------------------------
        # 11. HITUNG WAKTU JADWAL
        # -------------------------------------------------
        jadwal_masuk_dt = datetime.combine(
            tanggal,
            jam_shift_mulai
        )

        jadwal_pulang_dt = waktu_pulang_jadwal(
            tanggal,
            jam_shift_mulai,
            jam_shift_selesai,
            lintas_hari
        )

        # -------------------------------------------------
        # 12. TENTUKAN JAM FINAL
        # -------------------------------------------------
        verifikasi_final = True
        presensi_mesin = None

        if presensi_mesin_id:
            cur.execute("""
                SELECT
                    hr_presensi_id,
                    pegawai_id,
                    hr_jadwal_id,
                    hr_presensi_jam_masuk,
                    hr_presensi_jam_pulang,
                    hr_presensi_verifikasi
                FROM hr_presensi_trx
                WHERE hr_presensi_id = %s
                FOR UPDATE
            """, (presensi_mesin_id,))

            presensi_mesin = cur.fetchone()

            if not presensi_mesin:
                conn.rollback()
                return response_error(
                    "Record presensi mesin tidak ditemukan.",
                    404
                )

            (
                presensi_id_mesin,
                pegawai_mesin,
                jadwal_mesin,
                jam_masuk_mesin,
                jam_pulang_mesin,
                sudah_verifikasi
            ) = presensi_mesin

            if pegawai_mesin != pegawai_id:
                conn.rollback()
                return response_error(
                    "Record presensi mesin bukan milik pegawai ini.",
                    403
                )

            if jadwal_mesin and jadwal_mesin != jadwal_id:
                conn.rollback()
                return response_error(
                    "Record presensi mesin sudah terhubung ke jadwal lain.",
                    409
                )

            if sudah_verifikasi:
                conn.rollback()
                return response_error(
                    "Presensi mesin sudah diverifikasi.",
                    409
                )

            if update_presensi_mesin is True:
                jam_masuk_final = jam_masuk_dt
                jam_pulang_final = jam_pulang_dt
                verifikasi_final = True
            else:
                # Pertahankan jam dari mesin jika petugas memilihnya.
                jam_masuk_final = jam_masuk_mesin or jam_masuk_dt
                jam_pulang_final = jam_pulang_mesin or jam_pulang_dt
                verifikasi_final = False

        else:
            jam_masuk_final = jam_masuk_dt
            jam_pulang_final = jam_pulang_dt

        # Jika update/edit tidak mengirim jam masuk, pertahankan jam MASUK
        # yang sudah ada, termasuk presensi manual tanpa jadwal.
        if not jam_masuk_final:
            if presensi_masuk_id:
                cur.execute("""
                    SELECT hr_presensi_jam_masuk
                    FROM hr_presensi_trx
                    WHERE hr_presensi_id = %s
                      AND pegawai_id = %s
                    FOR UPDATE
                """, (presensi_masuk_id, pegawai_id))

                row_masuk = cur.fetchone()
                if row_masuk:
                    jam_masuk_final = row_masuk[0]

            if not jam_masuk_final:
                cur.execute("""
                    SELECT hr_presensi_jam_masuk
                    FROM hr_presensi_trx
                    WHERE pegawai_id = %s
                      AND hr_jenis_presensi_id = %s
                      AND hr_presensi_jam_masuk::date = %s
                      AND (
                            hr_jadwal_id IS NULL
                            OR hr_jadwal_id = %s
                          )
                    ORDER BY
                        CASE
                            WHEN hr_jadwal_id = %s THEN 0
                            ELSE 1
                        END,
                        hr_presensi_id
                    LIMIT 1
                    FOR UPDATE
                """, (
                    pegawai_id,
                    jenis_masuk_id,
                    tanggal,
                    jadwal_id,
                    jadwal_id
                ))

                row_masuk = cur.fetchone()
                if row_masuk:
                    jam_masuk_final = row_masuk[0]

        # Pastikan jam pulang shift lintas hari sesuai tanggal berikutnya.
        if lintas_hari and jam_pulang_final:
            if jam_pulang_final.date() == tanggal:
                jam_pulang_final += timedelta(days=1)

            if jam_pulang_final.date() != tanggal + timedelta(days=1):
                conn.rollback()
                return response_error(
                    "Tanggal jam pulang shift lintas hari tidak sesuai "
                    "dengan tanggal jadwal."
                )

        # -------------------------------------------------
        # 13. HITUNG TERLAMBAT DAN PULANG CEPAT
        # -------------------------------------------------
        terlambat = 0
        pulang_cepat = 0

        if jam_masuk_final:
            terlambat = max(
                0,
                int((jam_masuk_final - jadwal_masuk_dt).total_seconds())
            )

        if jam_pulang_final:
            pulang_cepat = max(
                0,
                int((jadwal_pulang_dt - jam_pulang_final).total_seconds())
            )

        # -------------------------------------------------
        # STATUS NON-KEHADIRAN (CUTI / SAKIT / IZIN)
        # Flag hr_status_presensi_perlu_jam = false:
        # tetap simpan status presensi, tanpa jam masuk/pulang.
        # -------------------------------------------------
        if not perlu_jam:
            # Cari transaksi MASUK yang sudah terkait dengan jadwal ini.
            cur.execute("""
                SELECT hr_presensi_id
                FROM hr_presensi_trx
                WHERE hr_jadwal_id = %s
                  AND pegawai_id = %s
                  AND hr_jenis_presensi_id = %s
                ORDER BY hr_presensi_id
                LIMIT 1
                FOR UPDATE
            """, (
                jadwal_id,
                pegawai_id,
                jenis_masuk_id
            ))

            row_nonhadir = cur.fetchone()

            if row_nonhadir:
                presensi_masuk_id_final = row_nonhadir[0]

                cur.execute("""
                    UPDATE hr_presensi_trx
                    SET
                        ruangan_id = %s,
                        hr_status_presensi_id = %s,
                        hr_presensi_jam_masuk = NULL,
                        hr_presensi_jam_pulang = NULL,
                        hr_presensi_terlambat_detik = 0,
                        hr_presensi_pulang_cepat_detik = 0,
                        hr_presensi_keterangan = %s,
                        hr_presensi_verifikasi = TRUE,
                        hr_presensi_updated_at = CURRENT_TIMESTAMP
                    WHERE hr_presensi_id = %s
                """, (
                    ruangan_id,
                    status_id,
                    keterangan_presensi,
                    presensi_masuk_id_final
                ))
            else:
                cur.execute("""
                    INSERT INTO hr_presensi_trx (
                        hr_jadwal_id,
                        ruangan_id,
                        pegawai_id,
                        hr_status_presensi_id,
                        hr_jenis_presensi_id,
                        hr_presensi_jam_masuk,
                        hr_presensi_jam_pulang,
                        hr_presensi_terlambat_detik,
                        hr_presensi_pulang_cepat_detik,
                        hr_presensi_keterangan,
                        hr_presensi_verifikasi
                    )
                    VALUES (
                        %s, %s, %s, %s, %s,
                        NULL, NULL, 0, 0, %s, TRUE
                    )
                    RETURNING hr_presensi_id
                """, (
                    jadwal_id,
                    ruangan_id,
                    pegawai_id,
                    status_id,
                    jenis_masuk_id,
                    keterangan_presensi
                ))

                presensi_masuk_id_final = cur.fetchone()[0]

            # Cuti/Sakit/Izin tidak membuat transaksi PULANG.
            presensi_pulang_id_final = None

            conn.commit()

            return response_ok(
                {
                    "hr_jadwal_id": jadwal_id,
                    "aksi_jadwal": aksi_jadwal,
                    "hr_presensi_id_masuk": presensi_masuk_id_final,
                    "hr_presensi_id_pulang": None,
                    "presensi_disimpan": True
                },
                "Jadwal dan status presensi berhasil disimpan."
                if aksi_jadwal == "inserted"
                else "Jadwal dan status presensi berhasil diperbarui.",
                201 if aksi_jadwal == "inserted" else 200
            )

        # -------------------------------------------------
        # 14. SIMPAN / UPDATE BARIS MASUK
        # -------------------------------------------------
        presensi_masuk_id_final = None

        if presensi_mesin:
            # Record mesin dipakai sebagai record MASUK.
            presensi_masuk_id_final = presensi_mesin[0]

            cur.execute("""
                UPDATE hr_presensi_trx
                SET
                    hr_jadwal_id = %s,
                    ruangan_id = %s,
                    pegawai_id = %s,
                    hr_status_presensi_id = %s,
                    hr_jenis_presensi_id = %s,
                    hr_presensi_jam_masuk = %s,
                    hr_presensi_jam_pulang = NULL,
                    hr_presensi_terlambat_detik = %s,
                    hr_presensi_pulang_cepat_detik = 0,
                    hr_presensi_keterangan = %s,
                    hr_presensi_verifikasi = %s,
                    hr_presensi_updated_at = CURRENT_TIMESTAMP
                WHERE hr_presensi_id = %s
            """, (
                jadwal_id,
                ruangan_id,
                pegawai_id,
                status_id,
                jenis_masuk_id,
                jam_masuk_final,
                terlambat,
                keterangan_presensi,
                verifikasi_final,
                presensi_masuk_id_final
            ))

        else:
            # Pertama, gunakan ID yang frontend kirim jika valid.
            row_masuk = None

            if presensi_masuk_id:
                cur.execute("""
                    SELECT hr_presensi_id
                    FROM hr_presensi_trx
                    WHERE hr_presensi_id = %s
                      AND pegawai_id = %s
                      AND hr_jenis_presensi_id = %s
                    FOR UPDATE
                """, (
                    presensi_masuk_id,
                    pegawai_id,
                    jenis_masuk_id
                ))

                row_masuk = cur.fetchone()

            # Kalau tidak ada ID eksplisit, cari presensi MASUK tanggal itu
            # yang belum terhubung jadwal, lalu hubungkan ke jadwal baru.
            if not row_masuk:
                cur.execute("""
                    SELECT hr_presensi_id
                    FROM hr_presensi_trx
                    WHERE pegawai_id = %s
                      AND hr_jenis_presensi_id = %s
                      AND hr_presensi_jam_masuk::date = %s
                      AND (
                            hr_jadwal_id IS NULL
                            OR hr_jadwal_id = %s
                          )
                    ORDER BY
                        CASE
                            WHEN hr_jadwal_id = %s THEN 0
                            ELSE 1
                        END,
                        hr_presensi_id
                    LIMIT 1
                    FOR UPDATE
                """, (
                    pegawai_id,
                    jenis_masuk_id,
                    tanggal,
                    jadwal_id,
                    jadwal_id
                ))

                row_masuk = cur.fetchone()

            if row_masuk:
                presensi_masuk_id_final = row_masuk[0]

                # Bila jam masuk tidak dikirim, jangan timpa jam yang sudah ada.
                cur.execute("""
                    SELECT hr_presensi_jam_masuk
                    FROM hr_presensi_trx
                    WHERE hr_presensi_id = %s
                """, (presensi_masuk_id_final,))

                jam_masuk_lama = cur.fetchone()[0]

                if not jam_masuk_final:
                    jam_masuk_final = jam_masuk_lama

                cur.execute("""
                    UPDATE hr_presensi_trx
                    SET
                        hr_jadwal_id = %s,
                        ruangan_id = %s,
                        pegawai_id = %s,
                        hr_status_presensi_id = %s,
                        hr_jenis_presensi_id = %s,
                        hr_presensi_jam_masuk = %s,
                        hr_presensi_jam_pulang = NULL,
                        hr_presensi_terlambat_detik = %s,
                        hr_presensi_pulang_cepat_detik = 0,
                        hr_presensi_keterangan = %s,
                        hr_presensi_verifikasi = TRUE,
                        hr_presensi_updated_at = CURRENT_TIMESTAMP
                    WHERE hr_presensi_id = %s
                """, (
                    jadwal_id,
                    ruangan_id,
                    pegawai_id,
                    status_id,
                    jenis_masuk_id,
                    jam_masuk_final,
                    terlambat,
                    keterangan_presensi,
                    presensi_masuk_id_final
                ))

            elif jam_masuk_final:
                # Hanya insert MASUK jika memang ada waktu masuk.
                cur.execute("""
                    INSERT INTO hr_presensi_trx (
                        hr_jadwal_id,
                        ruangan_id,
                        pegawai_id,
                        hr_status_presensi_id,
                        hr_jenis_presensi_id,
                        hr_presensi_jam_masuk,
                        hr_presensi_jam_pulang,
                        hr_presensi_terlambat_detik,
                        hr_presensi_pulang_cepat_detik,
                        hr_presensi_keterangan,
                        hr_presensi_verifikasi
                    )
                    VALUES (
                        %s, %s, %s, %s, %s, %s, NULL,
                        %s, 0, %s, TRUE
                    )
                    RETURNING hr_presensi_id
                """, (
                    jadwal_id,
                    ruangan_id,
                    pegawai_id,
                    status_id,
                    jenis_masuk_id,
                    jam_masuk_final,
                    terlambat,
                    keterangan_presensi
                ))

                presensi_masuk_id_final = cur.fetchone()[0]

        # -------------------------------------------------
        # 15. SIMPAN / UPDATE BARIS PULANG
        # -------------------------------------------------
        presensi_pulang_id_final = None

        # Cari baris PULANG yang sudah terhubung ke jadwal.
        cur.execute("""
            SELECT hr_presensi_id
            FROM hr_presensi_trx
            WHERE hr_jadwal_id = %s
              AND pegawai_id = %s
              AND hr_jenis_presensi_id = %s
            ORDER BY hr_presensi_id
            LIMIT 1
            FOR UPDATE
        """, (
            jadwal_id,
            pegawai_id,
            jenis_pulang_id
        ))

        row_pulang = cur.fetchone()

        if row_pulang:
            presensi_pulang_id_final = row_pulang[0]

            # Jika jam pulang dikosongkan pada request edit,
            # pertahankan nilai lama, bukan hapus.
            cur.execute("""
                SELECT hr_presensi_jam_pulang
                FROM hr_presensi_trx
                WHERE hr_presensi_id = %s
            """, (presensi_pulang_id_final,))

            jam_pulang_lama = cur.fetchone()[0]

            if not jam_pulang_final:
                jam_pulang_final = jam_pulang_lama

            cur.execute("""
                UPDATE hr_presensi_trx
                SET
                    ruangan_id = %s,
                    hr_status_presensi_id = %s,
                    hr_presensi_jam_masuk = NULL,
                    hr_presensi_jam_pulang = %s,
                    hr_presensi_terlambat_detik = 0,
                    hr_presensi_pulang_cepat_detik = %s,
                    hr_presensi_keterangan = %s,
                    hr_presensi_verifikasi = %s,
                    hr_presensi_updated_at = CURRENT_TIMESTAMP
                WHERE hr_presensi_id = %s
            """, (
                ruangan_id,
                status_id,
                jam_pulang_final,
                pulang_cepat,
                keterangan_presensi,
                verifikasi_final,
                presensi_pulang_id_final
            ))

        elif jam_pulang_final:
            # Insert PULANG hanya jika waktu pulang benar-benar tersedia.
            cur.execute("""
                INSERT INTO hr_presensi_trx (
                    hr_jadwal_id,
                    ruangan_id,
                    pegawai_id,
                    hr_status_presensi_id,
                    hr_jenis_presensi_id,
                    hr_presensi_jam_masuk,
                    hr_presensi_jam_pulang,
                    hr_presensi_terlambat_detik,
                    hr_presensi_pulang_cepat_detik,
                    hr_presensi_keterangan,
                    hr_presensi_verifikasi
                )
                VALUES (
                    %s, %s, %s, %s, %s, NULL, %s,
                    0, %s, %s, %s
                )
                RETURNING hr_presensi_id
            """, (
                jadwal_id,
                ruangan_id,
                pegawai_id,
                status_id,
                jenis_pulang_id,
                jam_pulang_final,
                pulang_cepat,
                keterangan_presensi,
                verifikasi_final
            ))

            presensi_pulang_id_final = cur.fetchone()[0]

        # -------------------------------------------------
        # 16. COMMIT
        # -------------------------------------------------
        conn.commit()

        return response_ok(
            {
                "hr_jadwal_id": jadwal_id,
                "aksi_jadwal": aksi_jadwal,
                "hr_presensi_id_masuk": presensi_masuk_id_final,
                "hr_presensi_id_pulang": presensi_pulang_id_final,
                "presensi_disimpan": True
            },
            "Jadwal dan presensi berhasil disimpan."
                if aksi_jadwal == "inserted"
                else "Jadwal dan presensi berhasil diperbarui.",
            201 if aksi_jadwal == "inserted" else 200
        )

    except Exception as e:
        conn.rollback()
        return response_error(
            f"Gagal menyimpan jadwal dan presensi: {str(e)}",
            500
        )

    finally:
        cur.close()
        conn.close()



# =====================================================
# EDIT JADWAL + UPDATE PRESENSI MASUK/PULANG OPSIONAL
# PUT /api/hrd/jadwal_presensi/update/<id>
# =====================================================

@jadwal_presensi_api.route("/update/<int:id>", methods=["PUT"])
def update_jadwal(id):

    data = request.get_json(silent=True) or {}

    pegawai_id = data.get("pegawai_id")
    ruangan_id = data.get("ruangan_id")
    shift_id = data.get("hr_shift_id")
    tanggal = parse_tanggal(data.get("tanggal"))
    keterangan = data.get("keterangan")

    if not all([pegawai_id, ruangan_id, shift_id, tanggal]):
        return response_error(
            "Pegawai, ruangan, shift, dan tanggal wajib diisi."
        )

    try:
        pegawai_id = int(pegawai_id)
        ruangan_id = int(ruangan_id)
        shift_id = int(shift_id)
    except (TypeError, ValueError):
        return response_error("Data jadwal tidak valid.")

    conn = get_db()
    cur = conn.cursor()

    try:
        # -------------------------------------------------
        # 1. VALIDASI SHIFT
        # -------------------------------------------------
        cur.execute("""
            SELECT
                hr_shift_jam_mulai,
                hr_shift_jam_selesai,
                hr_shift_lintas_hari
            FROM hr_shift_mst
            WHERE hr_shift_id = %s
              AND hr_shift_status_aktif = TRUE
        """, (shift_id,))

        shift = cur.fetchone()

        if not shift:
            return response_error("Shift tidak ditemukan atau tidak aktif.")

        jam_shift_mulai = shift[0]
        jam_shift_selesai = shift[1]
        lintas_hari = bool(shift[2])

        # -------------------------------------------------
        # 2. LOCK DAN AMBIL JADWAL
        # -------------------------------------------------
        cur.execute("""
            SELECT hr_jadwal_id
            FROM hr_jadwal_trx
            WHERE hr_jadwal_id = %s
            FOR UPDATE
        """, (id,))

        if not cur.fetchone():
            return response_error("Jadwal tidak ditemukan.", 404)

        # -------------------------------------------------
        # 3. CEK JADWAL GANDA PEGAWAI/TANGGAL
        # -------------------------------------------------
        cur.execute("""
            SELECT hr_jadwal_id
            FROM hr_jadwal_trx
            WHERE pegawai_id = %s
              AND hr_jadwal_tanggal = %s
              AND hr_jadwal_id <> %s
            LIMIT 1
        """, (pegawai_id, tanggal, id))

        if cur.fetchone():
            return response_error(
                "Pegawai sudah memiliki jadwal pada tanggal tersebut.",
                409
            )

        # -------------------------------------------------
        # 4. UPDATE JADWAL
        # -------------------------------------------------
        cur.execute("""
            UPDATE hr_jadwal_trx
            SET
                pegawai_id = %s,
                ruangan_id = %s,
                hr_shift_id = %s,
                hr_jadwal_tanggal = %s,
                hr_jadwal_jam_mulai = %s,
                hr_jadwal_jam_selesai = %s,
                hr_jadwal_lintas_hari = %s,
                hr_jadwal_keterangan = %s,
                hr_jadwal_updated_at = CURRENT_TIMESTAMP
            WHERE hr_jadwal_id = %s
        """, (
            pegawai_id,
            ruangan_id,
            shift_id,
            tanggal,
            jam_shift_mulai,
            jam_shift_selesai,
            lintas_hari,
            keterangan,
            id
        ))

        # -------------------------------------------------
        # 5. TANGGAL/JAM JADWAL UNTUK HITUNG TERLAMBAT
        # -------------------------------------------------
        jadwal_masuk = datetime.combine(tanggal, jam_shift_mulai)

        jadwal_pulang = waktu_pulang_jadwal(
            tanggal,
            jam_shift_mulai,
            jam_shift_selesai,
            lintas_hari
        )

        # -------------------------------------------------
        # 6. PROSES MASUK DAN PULANG SECARA TERPISAH
        #
        # Key tidak dikirim  -> jangan sentuh presensi itu.
        # Key dikirim        -> insert jika belum ada,
        #                       update jika nilainya berubah.
        # -------------------------------------------------
        presensi_diproses = []

        konfigurasi_presensi = [
            {
                "key": "presensi_masuk",
                "jenis_id": 1,  # MASUK
                "kolom_jam": "hr_presensi_jam_masuk",
                "kolom_detik": "hr_presensi_terlambat_detik",
                "jadwal_pembanding": jadwal_masuk,
                "jenis_label": "MASUK"
            },
            {
                "key": "presensi_pulang",
                "jenis_id": 2,  # PULANG
                "kolom_jam": "hr_presensi_jam_pulang",
                "kolom_detik": "hr_presensi_pulang_cepat_detik",
                "jadwal_pembanding": jadwal_pulang,
                "jenis_label": "PULANG"
            }
        ]

        for item in konfigurasi_presensi:

            # Field presensi tidak disertakan: jangan diubah.
            if item["key"] not in data:
                continue

            presensi_data = data.get(item["key"])

            # null berarti tidak disentuh.
            if presensi_data is None:
                continue

            if not isinstance(presensi_data, dict):
                return response_error(
                    f"Format {item['jenis_label']} tidak valid."
                )

            status_id = presensi_data.get("hr_status_presensi_id")
            jam_input = presensi_data.get("jam")
            keterangan_presensi = presensi_data.get("keterangan")

            if not status_id:
                return response_error(
                    f"Status presensi {item['jenis_label']} wajib dipilih."
                )

            try:
                status_id = int(status_id)
                jam_presensi = parse_datetime(jam_input) if jam_input else None
            except (ValueError, TypeError) as e:
                return response_error(str(e))

            # Pastikan status presensi aktif.
            cur.execute("""
                SELECT hr_status_presensi_id
                FROM hr_status_presensi_mst
                WHERE hr_status_presensi_id = %s
                  AND hr_status_presensi_status_aktif = TRUE
            """, (status_id,))

            if not cur.fetchone():
                return response_error(
                    f"Status presensi {item['jenis_label']} tidak ditemukan "
                    "atau tidak aktif."
                )

            # Hitung keterlambatan/pulang cepat berdasarkan jam aktual.
            detik = 0

            if jam_presensi:
                if item["jenis_id"] == 1:
                    detik = max(
                        0,
                        int(
                            (
                                jam_presensi - item["jadwal_pembanding"]
                            ).total_seconds()
                        )
                    )
                else:
                    detik = max(
                        0,
                        int(
                            (
                                item["jadwal_pembanding"] - jam_presensi
                            ).total_seconds()
                        )
                    )

            # Cari presensi berdasarkan jadwal DAN jenis.
            # Ambil ruangan lama untuk mendeteksi perubahan ruangan.
            cur.execute("""
                SELECT
                    hr_presensi_id,
                    hr_status_presensi_id,
                    hr_presensi_jam_masuk,
                    hr_presensi_jam_pulang,
                    hr_presensi_terlambat_detik,
                    hr_presensi_pulang_cepat_detik,
                    hr_presensi_keterangan,
                    ruangan_id
                FROM hr_presensi_trx
                WHERE hr_jadwal_id = %s
                  AND hr_jenis_presensi_id = %s
                FOR UPDATE
            """, (id, item["jenis_id"]))

            presensi_lama = cur.fetchone()

            # Siapkan nilai sesuai jenis presensi.
            jam_masuk_baru = jam_presensi if item["jenis_id"] == 1 else None
            jam_pulang_baru = jam_presensi if item["jenis_id"] == 2 else None
            terlambat_baru = detik if item["jenis_id"] == 1 else 0
            pulang_cepat_baru = detik if item["jenis_id"] == 2 else 0

            if presensi_lama:
                (
                    presensi_id,
                    status_lama,
                    masuk_lama,
                    pulang_lama,
                    terlambat_lama,
                    pulang_cepat_lama,
                    keterangan_lama,
                    ruangan_lama
                ) = presensi_lama

                nilai_berubah = (
                    status_lama != status_id
                    or masuk_lama != jam_masuk_baru
                    or pulang_lama != jam_pulang_baru
                    or terlambat_lama != terlambat_baru
                    or pulang_cepat_lama != pulang_cepat_baru
                    or keterangan_lama != keterangan_presensi
                    or ruangan_lama != ruangan_id
                )

                # Nilainya sama: tidak melakukan UPDATE.
                if nilai_berubah:
                    cur.execute("""
                        UPDATE hr_presensi_trx
                        SET
                            hr_status_presensi_id = %s,
                            hr_presensi_jam_masuk = %s,
                            hr_presensi_jam_pulang = %s,
                            hr_presensi_terlambat_detik = %s,
                            hr_presensi_pulang_cepat_detik = %s,
                            hr_presensi_keterangan = %s,
                            ruangan_id = %s,
                            hr_presensi_updated_at = CURRENT_TIMESTAMP
                        WHERE hr_presensi_id = %s
                    """, (
                        status_id,
                        jam_masuk_baru,
                        jam_pulang_baru,
                        terlambat_baru,
                        pulang_cepat_baru,
                        keterangan_presensi,
                        ruangan_id,
                        presensi_id
                    ))

                    presensi_diproses.append({
                        "jenis": item["jenis_label"],
                        "aksi": "updated",
                        "hr_presensi_id": presensi_id
                    })
                else:
                    presensi_diproses.append({
                        "jenis": item["jenis_label"],
                        "aksi": "unchanged",
                        "hr_presensi_id": presensi_id
                    })

            else:
                # Belum ada baris untuk jenis ini: INSERT.
                cur.execute("""
                    INSERT INTO hr_presensi_trx (
                        hr_jadwal_id,
                        hr_status_presensi_id,
                        hr_presensi_jam_masuk,
                        hr_presensi_jam_pulang,
                        hr_presensi_terlambat_detik,
                        hr_presensi_pulang_cepat_detik,
                        hr_presensi_keterangan,
                        hr_jenis_presensi_id,
                        ruangan_id
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                    RETURNING hr_presensi_id
                """, (
                    id,
                    status_id,
                    jam_masuk_baru,
                    jam_pulang_baru,
                    terlambat_baru,
                    pulang_cepat_baru,
                    keterangan_presensi,
                    item["jenis_id"],
                    ruangan_id
                ))

                presensi_id_baru = cur.fetchone()[0]

                presensi_diproses.append({
                    "jenis": item["jenis_label"],
                    "aksi": "inserted",
                    "hr_presensi_id": presensi_id_baru
                })

        # -------------------------------------------------
        # 7. COMMIT
        # -------------------------------------------------
        conn.commit()

        return response_ok(
            {
                "hr_jadwal_id": id,
                "presensi": presensi_diproses
            },
            "Jadwal berhasil diperbarui."
        )

    except Exception as e:
        conn.rollback()
        return response_error(
            f"Gagal memperbarui jadwal: {str(e)}",
            500
        )

    finally:
        cur.close()
        conn.close()


# =====================================================
# SIMPAN / UPDATE PRESENSI BERDASARKAN JENIS
# PUT /api/hrd/jadwal_presensi/presensi/<jadwal_id>
# =====================================================

@jadwal_presensi_api.route(
    "/presensi/<int:jadwal_id>",
    methods=["PUT"]
)
def save_presensi(jadwal_id):

    data = request.get_json(silent=True) or {}

    status_id = data.get("hr_status_presensi_id")
    jenis_presensi_id = data.get("hr_jenis_presensi_id")
    keterangan = data.get("keterangan")

    if not status_id:
        return response_error("Status presensi wajib dipilih.")

    if jenis_presensi_id is None:
        return response_error(
            "Jenis presensi wajib dipilih (1 = MASUK, 2 = PULANG)."
        )

    try:
        status_id = int(status_id)
        jenis_presensi_id = int(jenis_presensi_id)

        if jenis_presensi_id not in (1, 2):
            return response_error(
                "Jenis presensi tidak valid. Gunakan 1 (MASUK) atau 2 (PULANG)."
            )

        # MASUK memakai jam_masuk; PULANG memakai jam_pulang.
        if jenis_presensi_id == 1:
            jam_presensi_dt = parse_datetime(data.get("jam_masuk") or None)
        else:
            jam_presensi_dt = parse_datetime(data.get("jam_pulang") or None)

    except (ValueError, TypeError) as e:
        return response_error(str(e))

    conn = get_db()
    cur = conn.cursor()

    try:
        # -------------------------------------------------
        # 1. AMBIL JADWAL, TERMASUK RUANGAN
        # -------------------------------------------------
        cur.execute("""
            SELECT
                hr_jadwal_tanggal,
                hr_jadwal_jam_mulai,
                hr_jadwal_jam_selesai,
                hr_jadwal_lintas_hari,
                ruangan_id
            FROM hr_jadwal_trx
            WHERE hr_jadwal_id = %s
        """, (jadwal_id,))

        jadwal = cur.fetchone()

        if not jadwal:
            return response_error("Jadwal tidak ditemukan.", 404)

        tanggal, jam_mulai, jam_selesai, lintas_hari, ruangan_id = jadwal

        # -------------------------------------------------
        # 2. VALIDASI STATUS
        # -------------------------------------------------
        cur.execute("""
            SELECT hr_status_presensi_kode
            FROM hr_status_presensi_mst
            WHERE hr_status_presensi_id = %s
              AND hr_status_presensi_status_aktif = TRUE
        """, (status_id,))

        status = cur.fetchone()

        if not status:
            return response_error("Status presensi tidak ditemukan.")

        kode_status = (status[0] or "").upper()

        # Status selain HADIR tidak menggunakan jam aktual.
        if kode_status != "HADIR":
            jam_presensi_dt = None

        # -------------------------------------------------
        # 3. HITUNG TERLAMBAT / PULANG CEPAT
        # -------------------------------------------------
        jadwal_masuk = datetime.combine(tanggal, jam_mulai)

        jadwal_pulang = waktu_pulang_jadwal(
            tanggal,
            jam_mulai,
            jam_selesai,
            lintas_hari
        )

        terlambat = 0
        pulang_cepat = 0

        if jam_presensi_dt:
            if jenis_presensi_id == 1:
                terlambat = max(
                    0,
                    int(
                        (jam_presensi_dt - jadwal_masuk).total_seconds()
                    )
                )
            else:
                pulang_cepat = max(
                    0,
                    int(
                        (jadwal_pulang - jam_presensi_dt).total_seconds()
                    )
                )

        # Set hanya kolom waktu yang sesuai jenis.
        jam_masuk_baru = (
            jam_presensi_dt if jenis_presensi_id == 1 else None
        )
        jam_pulang_baru = (
            jam_presensi_dt if jenis_presensi_id == 2 else None
        )

        # -------------------------------------------------
        # 4. CARI BARIS BERDASARKAN JADWAL + JENIS
        # -------------------------------------------------
        cur.execute("""
            SELECT
                hr_presensi_id,
                hr_status_presensi_id,
                hr_presensi_jam_masuk,
                hr_presensi_jam_pulang,
                hr_presensi_terlambat_detik,
                hr_presensi_pulang_cepat_detik,
                hr_presensi_keterangan,
                ruangan_id
            FROM hr_presensi_trx
            WHERE hr_jadwal_id = %s
              AND hr_jenis_presensi_id = %s
            FOR UPDATE
        """, (jadwal_id, jenis_presensi_id))

        rows = cur.fetchall()

        if len(rows) > 1:
            return response_error(
                "Ditemukan lebih dari satu baris presensi untuk jenis ini. "
                "Periksa data duplikat terlebih dahulu.",
                409
            )

        # -------------------------------------------------
        # 5. UPDATE JIKA SUDAH ADA
        # -------------------------------------------------
        if rows:
            (
                presensi_id,
                status_lama,
                masuk_lama,
                pulang_lama,
                terlambat_lama,
                pulang_cepat_lama,
                keterangan_lama,
                ruangan_lama
            ) = rows[0]

            berubah = (
                status_lama != status_id
                or masuk_lama != jam_masuk_baru
                or pulang_lama != jam_pulang_baru
                or terlambat_lama != terlambat
                or pulang_cepat_lama != pulang_cepat
                or keterangan_lama != keterangan
                or ruangan_lama != ruangan_id
            )

            if berubah:
                cur.execute("""
                    UPDATE hr_presensi_trx
                    SET
                        hr_status_presensi_id = %s,
                        hr_presensi_jam_masuk = %s,
                        hr_presensi_jam_pulang = %s,
                        hr_presensi_terlambat_detik = %s,
                        hr_presensi_pulang_cepat_detik = %s,
                        hr_presensi_keterangan = %s,
                        ruangan_id = %s,
                        hr_presensi_updated_at = CURRENT_TIMESTAMP
                    WHERE hr_presensi_id = %s
                """, (
                    status_id,
                    jam_masuk_baru,
                    jam_pulang_baru,
                    terlambat,
                    pulang_cepat,
                    keterangan,
                    ruangan_id,
                    presensi_id
                ))

                aksi = "updated"
            else:
                aksi = "unchanged"

        # -------------------------------------------------
        # 6. INSERT JIKA BELUM ADA
        # -------------------------------------------------
        else:
            cur.execute("""
                INSERT INTO hr_presensi_trx (
                    hr_jadwal_id,
                    hr_status_presensi_id,
                    hr_presensi_jam_masuk,
                    hr_presensi_jam_pulang,
                    hr_presensi_terlambat_detik,
                    hr_presensi_pulang_cepat_detik,
                    hr_presensi_keterangan,
                    hr_jenis_presensi_id,
                    ruangan_id
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                RETURNING hr_presensi_id
            """, (
                jadwal_id,
                status_id,
                jam_masuk_baru,
                jam_pulang_baru,
                terlambat,
                pulang_cepat,
                keterangan,
                jenis_presensi_id,
                ruangan_id
            ))

            presensi_id = cur.fetchone()[0]
            aksi = "inserted"

        # -------------------------------------------------
        # 7. COMMIT
        # -------------------------------------------------
        conn.commit()

        return response_ok({
            "hr_jadwal_id": jadwal_id,
            "hr_presensi_id": presensi_id,
            "hr_jenis_presensi_id": jenis_presensi_id,
            "aksi": aksi,
            "terlambat_detik": terlambat,
            "pulang_cepat_detik": pulang_cepat
        }, "Presensi berhasil disimpan.")

    except Exception as e:
        conn.rollback()
        return response_error(
            f"Gagal menyimpan presensi: {str(e)}",
            500
        )

    finally:
        cur.close()
        conn.close()

# =====================================================
# HAPUS JADWAL PEGAWAI
# DELETE /api/hrd/jadwal_presensi/jadwal/<jadwal_id>
# =====================================================

@jadwal_presensi_api.route(
    "/jadwal/<int:jadwal_id>",
    methods=["DELETE"]
)
def hapus_jadwal(jadwal_id):

    conn = get_db()
    cur = conn.cursor()

    try:
        # 1. Pastikan jadwal ada dan kunci barisnya.
        cur.execute("""
            SELECT hr_jadwal_id
            FROM hr_jadwal_trx
            WHERE hr_jadwal_id = %s
            FOR UPDATE
        """, (jadwal_id,))

        jadwal = cur.fetchone()

        if not jadwal:
            conn.rollback()
            return response_error("Jadwal tidak ditemukan.", 404)

        # 2. Ambil presensi yang terkait dengan jadwal.
        cur.execute("""
            SELECT
                hr_presensi_id,
                hr_presensi_jam_masuk,
                hr_presensi_jam_pulang
            FROM hr_presensi_trx
            WHERE hr_jadwal_id = %s
            FOR UPDATE
        """, (jadwal_id,))

        presensi = cur.fetchall()

        # 3. Tolak jika ada jam masuk atau jam pulang aktual.
        sudah_presensi = any(
            jam_masuk is not None or jam_pulang is not None
            for _, jam_masuk, jam_pulang in presensi
        )

        if sudah_presensi:
            conn.rollback()
            return response_error(
                "Data tidak bisa dihapus karena sudah ada presensi. "
                "Harap hubungi admin.",
                409
            )

        # 4. Hapus presensi terkait yang belum memiliki jam aktual.
        if presensi:
            cur.execute("""
                DELETE FROM hr_presensi_trx
                WHERE hr_jadwal_id = %s
            """, (jadwal_id,))

        # 5. Hapus jadwal.
        cur.execute("""
            DELETE FROM hr_jadwal_trx
            WHERE hr_jadwal_id = %s
        """, (jadwal_id,))

        conn.commit()

        return response_ok(
            {
                "hr_jadwal_id": jadwal_id,
                "presensi_dihapus": len(presensi)
            },
            "Jadwal pegawai berhasil dihapus."
        )

    except Exception as e:
        conn.rollback()
        print(f"Error hapus jadwal {jadwal_id}: {e}")

        return response_error(
            "Gagal menghapus jadwal pegawai. Periksa relasi data dan log server.",
            500
        )

    finally:
        cur.close()
        conn.close()