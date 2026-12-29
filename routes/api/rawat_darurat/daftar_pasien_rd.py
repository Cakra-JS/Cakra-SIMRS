# routes/api/klinik/daftar_pasien.py

from flask import Blueprint, request, jsonify, session
from extensions.db import get_db
from datetime import datetime, timezone, timedelta
from routes.api.satu_sehat.oauth_satusehat import get_satusehat_config


from routes.api.satu_sehat.encounter_satusehat_inprogress import (
    create_encounter_inprogress_full_payload,
    put_encounter_inprogress_to_satusehat
)



daftar_pasien_rd = Blueprint("daftar_pasien_rd", __name__)

_TRIASE_TABLE_READY = False


def ensure_triase_igd_table():
    global _TRIASE_TABLE_READY
    if _TRIASE_TABLE_READY:
        return
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            CREATE TABLE IF NOT EXISTS triase_igd_trx (
                triase_id SERIAL PRIMARY KEY,
                kunjungan_id INTEGER UNIQUE NOT NULL,
                pasien_id INTEGER,
                kategori_triase VARCHAR(20) NOT NULL,
                waktu_triase TIMESTAMP,
                cara_datang VARCHAR(60),
                kondisi_masuk VARCHAR(120),
                keluhan_utama TEXT,
                kesadaran_fisik_id INTEGER,
                kesadaran_nama VARCHAR(80),
                gcs_e INTEGER,
                gcs_v INTEGER,
                gcs_m INTEGER,
                td_sistolik INTEGER,
                td_diastolik INTEGER,
                nadi INTEGER,
                rr INTEGER,
                suhu NUMERIC(4,1),
                spo2 INTEGER,
                skala_nyeri INTEGER,
                is_trauma BOOLEAN DEFAULT FALSE,
                waktu_kejadian TIMESTAMP,
                mekanisme_trauma TEXT,
                riwayat_alergi TEXT,
                petugas_id INTEGER,
                petugas_nama VARCHAR(150),
                jenis_kasus VARCHAR(40),
                risiko_jatuh VARCHAR(20),
                jenis_kecelakaan VARCHAR(60),
                lokasi_kejadian VARCHAR(150),
                kriteria_triase TEXT,
                created_at TIMESTAMP DEFAULT NOW(),
                updated_at TIMESTAMP DEFAULT NOW()
            )
        """)
        for col_sql in (
            "ALTER TABLE triase_igd_trx ADD COLUMN IF NOT EXISTS jenis_kasus VARCHAR(40)",
            "ALTER TABLE triase_igd_trx ADD COLUMN IF NOT EXISTS risiko_jatuh VARCHAR(20)",
            "ALTER TABLE triase_igd_trx ADD COLUMN IF NOT EXISTS jenis_kecelakaan VARCHAR(60)",
            "ALTER TABLE triase_igd_trx ADD COLUMN IF NOT EXISTS lokasi_kejadian VARCHAR(150)",
            "ALTER TABLE triase_igd_trx ADD COLUMN IF NOT EXISTS kriteria_triase TEXT",
        ):
            cur.execute(col_sql)
        conn.commit()
        _TRIASE_TABLE_READY = True
    finally:
        cur.close()
        conn.close()

# ==============================
# AMBIL RUANGAN AKSES ROLE
# ==============================
def get_ruangan_access(role_id):
    conn = get_db()
    cur = conn.cursor()
    cur.execute("""
        SELECT ruangan_id
        FROM role_klinik_map
        WHERE role_id = %s
    """, (role_id,))
    rows = cur.fetchall()
    cur.close()
    conn.close()
    return [r[0] for r in rows]


# ==============================
# LIST PASIEN KLINIK
# ==============================
@daftar_pasien_rd.route("/api/rawat_darurat/pasien", methods=["GET"])
def get_pasien_rd():
    if "role_id" not in session:
        return jsonify([])

    ensure_triase_igd_table()

    role_id = session["role_id"]
    akses_ruangan = get_ruangan_access(role_id)

    if not akses_ruangan:
        return jsonify([])

    cari = request.args.get("search", "").strip()
    ruangan = request.args.get("ruangan", "").strip()
    dokter = request.args.get("dokter", "").strip()
    penjamin = request.args.get("penjamin", "").strip()
    start_date = request.args.get("start_date", "")
    end_date = request.args.get("end_date", "")

    # 🔥 TAMBAHAN SORT (AMAN)
    sort_antrian = request.args.get("sort_antrian", "asc").lower()
    if sort_antrian not in ("asc", "desc"):
        sort_antrian = "asc"

    query = """
        SELECT 
            k.kunjungan_id,
            p.pasien_id,
            k.nomor_antrian,
            k.nomor_kunjungan,
            r.ruangan_nama,
            p.no_rm,
            p.nama_lengkap,
            TRIM(
                COALESCE(d.gelar_depan || ' ', '') ||
                d.nama_dokter ||
                COALESCE(' ' || d.gelar_belakang, '')
            ) AS nama_dokter,
            COALESCE(cb.cara_bayar_nama, '-') AS cara_bayar,
            COALESCE(pen.penjamin_nama, '-') AS penjamin,
            COALESCE(k.status_antrian, '-') AS status_antrian,
            TO_CHAR(k.tanggal_kunjungan, 'YYYY-MM-DD HH24:MI:SS') AS tanggal_kunjungan,

            k.ruangan_id,
            k.dokter_id,
            k.cara_bayar_id,
            r.kelas_pelayanan_id,
            r.instalasi_id,
            k.penjamin_id,
            k.umur,
            EXISTS(SELECT 1 FROM informed_consent_trx ic WHERE ic.kunjungan_id = k.kunjungan_id) AS has_inform_consent,
            k.batal_periksa_id,
            bp.alasan AS batal_alasan,
            bp.approver_nama AS batal_approver,
            COALESCE(sep.no_sep, '') AS no_sep,
            COALESCE(sep.status_validasi, '') AS sep_status,
            EXISTS(SELECT 1 FROM surat_kontrol_klinik_trx sk WHERE sk.kunjungan_id = k.kunjungan_id) AS has_surat_kontrol,
            COALESCE(tr.kategori_triase, '') AS kategori_triase

        FROM kunjungan_trx k
        JOIN pasien_mst p ON p.pasien_id = k.pasien_id
        JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
        JOIN cara_bayar_mst cb ON cb.cara_bayar_id = k.cara_bayar_id
        LEFT JOIN batal_periksa_trx bp ON bp.batal_periksa_id = k.batal_periksa_id
        LEFT JOIN dokter_mst d ON d.dokter_id = k.dokter_id
        LEFT JOIN penjamin_mst pen ON pen.penjamin_id = k.penjamin_id
        LEFT JOIN bpjs_sep_trx sep ON sep.kunjungan_id = k.kunjungan_id
        LEFT JOIN triase_igd_trx tr ON tr.kunjungan_id = k.kunjungan_id
        WHERE k.batal_periksa_id IS NULL
          AND k.instalasi_id = 2
          AND k.ruangan_id = ANY(%s)
    """

    params = [akses_ruangan]

    if ruangan:
        query += " AND k.ruangan_id = %s"
        params.append(ruangan)

    if dokter:
        query += " AND k.dokter_id = %s"
        params.append(dokter)

    if penjamin:
        query += " AND k.penjamin_id = %s"
        params.append(penjamin)

    if start_date and end_date:
        query += " AND DATE(k.tanggal_kunjungan) BETWEEN %s AND %s"
        params.extend([start_date, end_date])

    if cari:
        like = f"%{cari}%"
        query += """
            AND (
                p.no_rm ILIKE %s
                OR p.nama_lengkap ILIKE %s
                OR k.nomor_kunjungan ILIKE %s
            )
        """
        params.extend([like, like, like])

    # 🔥 GANTI ORDER BY SAJA (INI KUNCI)
    query += f" ORDER BY k.tanggal_kunjungan, k.nomor_antrian {sort_antrian.upper()} LIMIT 500"

    conn = get_db()
    cur = conn.cursor()
    cur.execute(query, tuple(params))
    rows = cur.fetchall()
    cur.close()
    conn.close()

    return jsonify([
        {
            "kunjungan_id": r[0],
            "pasien_id": r[1],
            "nomor_antrian": r[2],
            "nomor_kunjungan": r[3],
            "ruangan": r[4],
            "no_rm": r[5],
            "nama_lengkap": r[6],
            "dokter": r[7],
            "carabayar": r[8],
            "penjamin": r[9],
            "status_antrian": r[10],
            "tanggal": r[11],

            "ruangan_id": r[12],
            "dokter_id": r[13],
            "cara_bayar_id": r[14],
            "kelas_pelayanan_id": r[15],
            "instalasi_id": r[16],
            "penjamin_id": r[17],
            "umur": r[18],
            "has_inform_consent": bool(r[19]),
            "batal_periksa_id": r[20],
            "batal_alasan": r[21] or "",
            "batal_approver": r[22] or "",
            "no_sep": r[23] or "",
            "sep_status": r[24] or "",
            "has_surat_kontrol": bool(r[25]),
            "kategori_triase": r[26] or ""
        }
        for r in rows
    ])





# ==============================
# DROPDOWN FILTER
# ==============================
@daftar_pasien_rd.route("/api/rawat_darurat/filter", methods=["GET"])
def get_filter_rd():
    if "role_id" not in session:
        return jsonify({"ruangan": [], "dokter": [], "penjamin": []})

    role_id = session["role_id"]
    akses_ruangan = get_ruangan_access(role_id)

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""SELECT ruangan_id, ruangan_nama 
                   FROM ruangan_mst 
                   WHERE instalasi_id = '2' AND status = TRUE AND ruangan_id = ANY(%s) ORDER BY ruangan_nama""", 
                   (akses_ruangan,))
    ruangan_data = [{"id": r[0], "nama": r[1]} for r in cur.fetchall()]

    # Jika belum ada mapping ruangan → dokter
    try:
        cur.execute("""SELECT DISTINCT d.dokter_id, d.nama_dokter 
                       FROM dokter_mst d
                       JOIN dokter_ruangan_map rdm ON rdm.dokter_id = d.dokter_id
                       WHERE rdm.ruangan_id = ANY(%s)
                       ORDER BY d.nama_dokter""", 
                       (akses_ruangan,))
        dokter_data = [{"id": d[0], "nama": d[1]} for d in cur.fetchall()]
    except:
        dokter_data = []

    cur.execute("""SELECT penjamin_id, penjamin_nama FROM penjamin_mst WHERE status = TRUE ORDER BY penjamin_id""")
    penjamin_data = [{"id": p[0], "nama": p[1]} for p in cur.fetchall()]

    cur.close()
    conn.close()

    return jsonify({"ruangan": ruangan_data, "dokter": dokter_data, "penjamin": penjamin_data})

@daftar_pasien_rd.route("/api/rawat_darurat/panggil/<int:kunjungan_id>", methods=["POST"])
def panggil_pasien_rd(kunjungan_id):
    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        UPDATE kunjungan_trx
        SET status_antrian = 'DIPANGGIL',
            updated_at = NOW()
        WHERE kunjungan_id = %s
          AND status_antrian = 'ANTRIAN'
        RETURNING nomor_antrian, ruangan_id
    """, (kunjungan_id,))

    result = cur.fetchone()
    conn.commit()
    cur.close()
    conn.close()

    # ❌ GAGAL → status bukan ANTRIAN
    if not result:
        return jsonify({
            "success": False,
            "msg": "Pasien tidak dalam status ANTRIAN"
        }), 400

    # ✅ BERHASIL
    return jsonify({
        "success": True,
        "nomor_antrian": result[0],
        "ruangan_id": result[1]
    })



# ==============================
# SEARCH DIAGNOSA X
# ==============================
@daftar_pasien_rd.route("/api/diagnosa_x_rd/search")
def search_diagnosa_x_rd():
    q = request.args.get("q", "").strip().lower()
    if not q:
        return jsonify([])

    conn = get_db()
    cur = conn.cursor()

    like = f"%{q}%"
    cur.execute("""
        SELECT diagnosa_x_id, diagnosa_x_kode, diagnosa_x_nama
        FROM diagnosa_x_mst
        WHERE status = TRUE
        AND (LOWER(diagnosa_x_kode) LIKE %s OR LOWER(diagnosa_x_nama) LIKE %s)
        ORDER BY diagnosa_x_kode ASC
        LIMIT 20
    """, (like, like))

    rows = cur.fetchall()
    cur.close()
    conn.close()

    return jsonify([
        {"id": r[0], "kode": r[1], "nama": r[2]} for r in rows
    ])


# ==============================
# SEARCH DIAGNOSA IX
# ==============================
@daftar_pasien_rd.route("/api/diagnosa_ix_rd/search")
def search_diagnosa_ix_rd():
    q = request.args.get("q", "").strip().lower()
    if not q:
        return jsonify([])

    conn = get_db()
    cur = conn.cursor()

    like = f"%{q}%"
    cur.execute("""
        SELECT diagnosa_ix_id, diagnosa_ix_kode, diagnosa_ix_nama
        FROM diagnosa_ix_mst
        WHERE status = TRUE
        AND (LOWER(diagnosa_ix_kode) LIKE %s OR LOWER(diagnosa_ix_nama) LIKE %s)
        ORDER BY diagnosa_ix_kode ASC
        LIMIT 20
    """, (like, like))

    rows = cur.fetchall()
    cur.close()
    conn.close()

    return jsonify([
        {"id": r[0], "kode": r[1], "nama": r[2]} for r in rows
    ])

# ==============================
# SEARCH OBAT AUTOCOMPLETE
# ==============================
@daftar_pasien_rd.route("/api/obat_rd/search", methods=["GET"])
def search_obat_rd():
    keyword = request.args.get("q", "").strip()

    conn = get_db()
    cur = conn.cursor()

    query = """
        SELECT 
            o.obat_id,
            o.nama_obat,
            o.kekuatan,
            o.satuan_kekuatan,
            COALESCE(SUM(b.qty_sisa), 0) AS stok_apotek
        FROM obat_mst o
        LEFT JOIN obat_batch_stok b 
            ON b.obat_id = o.obat_id
            AND b.ruangan_id = 4
            AND b.status = TRUE
        WHERE o.nama_obat ILIKE %s
        GROUP BY o.obat_id, o.nama_obat,o.kekuatan,o.satuan_kekuatan
        ORDER BY o.nama_obat
        LIMIT 20;
    """

    cur.execute(query, ('%' + keyword + '%',))
    rows = cur.fetchall()
    cur.close()
    conn.close()

    return jsonify([
    {
        "id": r[0],
        "nama": r[1],
        "kekuatan": r[2],
        "satuan_kekuatan": r[3],
        "stok": int(r[4])
    }
    for r in rows
])


@daftar_pasien_rd.route("/api/obat_rd/list", methods=["GET"])
def list_obat_rd_paged():
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    keyword = request.args.get("q", "").strip()
    page = max(request.args.get("page", default=1, type=int) or 1, 1)
    per_page = min(max(request.args.get("per_page", default=15, type=int) or 15, 5), 50)
    stok_only = request.args.get("stok_only", "0") == "1"
    offset = (page - 1) * per_page

    conn = get_db()
    cur = conn.cursor()
    try:
        like_q = f"%{keyword}%"

        if stok_only:
            count_sql = """
                WITH stok_apotek AS (
                    SELECT obat_id, SUM(qty_sisa) AS stok
                    FROM obat_batch_stok
                    WHERE ruangan_id = 4 AND status = TRUE AND qty_sisa > 0
                    GROUP BY obat_id
                )
                SELECT COUNT(*)
                FROM obat_mst o
                JOIN stok_apotek s ON s.obat_id = o.obat_id
                WHERE COALESCE(o.status, TRUE) = TRUE
                  AND (o.nama_obat ILIKE %s OR COALESCE(o.kode_obat, '') ILIKE %s)
            """
            cur.execute(count_sql, (like_q, like_q))
            total = int(cur.fetchone()[0] or 0)
            total_pages = max((total + per_page - 1) // per_page, 1)
            if page > total_pages:
                page = total_pages
                offset = (page - 1) * per_page

            data_sql = """
                WITH stok_apotek AS (
                    SELECT obat_id, SUM(qty_sisa) AS stok
                    FROM obat_batch_stok
                    WHERE ruangan_id = 4 AND status = TRUE AND qty_sisa > 0
                    GROUP BY obat_id
                )
                SELECT
                    o.obat_id,
                    COALESCE(o.kode_obat, '-') AS kode_obat,
                    o.nama_obat,
                    o.kekuatan,
                    COALESCE(o.satuan_kekuatan, '') AS satuan_kekuatan,
                    s.stok
                FROM obat_mst o
                JOIN stok_apotek s ON s.obat_id = o.obat_id
                WHERE COALESCE(o.status, TRUE) = TRUE
                  AND (o.nama_obat ILIKE %s OR COALESCE(o.kode_obat, '') ILIKE %s)
                ORDER BY o.nama_obat ASC
                LIMIT %s OFFSET %s
            """
            cur.execute(data_sql, (like_q, like_q, per_page, offset))
            rows = cur.fetchall()
            data = [
                {
                    "id": r[0],
                    "kode": r[1],
                    "nama": r[2],
                    "kekuatan": r[3],
                    "satuan_kekuatan": r[4],
                    "stok": int(r[5] or 0),
                }
                for r in rows
            ]
        else:
            # 2-tahap: paginasi dulu di obat_mst, baru hitung stok hanya untuk <= 50 baris terpilih
            cur.execute("""
                SELECT COUNT(*)
                FROM obat_mst o
                WHERE COALESCE(o.status, TRUE) = TRUE
                  AND (o.nama_obat ILIKE %s OR COALESCE(o.kode_obat, '') ILIKE %s)
            """, (like_q, like_q))
            total = int(cur.fetchone()[0] or 0)
            total_pages = max((total + per_page - 1) // per_page, 1)
            if page > total_pages:
                page = total_pages
                offset = (page - 1) * per_page

            cur.execute("""
                SELECT
                    o.obat_id,
                    COALESCE(o.kode_obat, '-') AS kode_obat,
                    o.nama_obat,
                    o.kekuatan,
                    COALESCE(o.satuan_kekuatan, '') AS satuan_kekuatan
                FROM obat_mst o
                WHERE COALESCE(o.status, TRUE) = TRUE
                  AND (o.nama_obat ILIKE %s OR COALESCE(o.kode_obat, '') ILIKE %s)
                ORDER BY o.nama_obat ASC
                LIMIT %s OFFSET %s
            """, (like_q, like_q, per_page, offset))
            rows = cur.fetchall()

            stok_map = {}
            if rows:
                obat_ids = [r[0] for r in rows]
                cur.execute("""
                    SELECT obat_id, COALESCE(SUM(qty_sisa), 0)
                    FROM obat_batch_stok
                    WHERE ruangan_id = 4 AND status = TRUE AND qty_sisa > 0
                      AND obat_id = ANY(%s)
                    GROUP BY obat_id
                """, (obat_ids,))
                stok_map = {oid: int(st or 0) for oid, st in cur.fetchall()}

            data = [
                {
                    "id": r[0],
                    "kode": r[1],
                    "nama": r[2],
                    "kekuatan": r[3],
                    "satuan_kekuatan": r[4],
                    "stok": stok_map.get(r[0], 0),
                }
                for r in rows
            ]

        return jsonify({
            "success": True,
            "data": data,
            "total": total,
            "page": page,
            "per_page": per_page,
            "total_pages": total_pages,
        })
    except Exception as e:
        print("[ERROR LIST OBAT RD PAGED]", e)
        return jsonify({"success": False, "message": "Gagal memuat daftar obat"}), 500
    finally:
        cur.close()
        conn.close()


@daftar_pasien_rd.route("/api/radiologi_rd/list", methods=["GET"])
def list_radiologi_rd_paged():
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    keyword = request.args.get("q", "").strip()
    modalitas_id = request.args.get("modalitas_id", type=int)
    page = max(request.args.get("page", default=1, type=int) or 1, 1)
    per_page = min(max(request.args.get("per_page", default=15, type=int) or 15, 5), 50)
    offset = (page - 1) * per_page

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT radiologi_modalitas_id, radiologi_modalitas_kode, radiologi_modalitas_nama
            FROM radiologi_modalitas_mst
            WHERE radiologi_modalitas_status = TRUE
            ORDER BY radiologi_modalitas_nama ASC
        """)
        modalitas_list = [
            {"id": m[0], "kode": m[1] or "", "nama": m[2] or "-"}
            for m in cur.fetchall()
        ]

        like_q = f"%{keyword}%"
        mod_filter = "AND rm.radiologi_modalitas_id = %s" if modalitas_id else ""
        base_params = [like_q, like_q, like_q]
        if modalitas_id:
            base_params.append(modalitas_id)

        count_sql = f"""
            SELECT COUNT(*)
            FROM radiologi_tindakan_mst rt
            JOIN radiologi_modalitas_mst rm
                ON rm.radiologi_modalitas_id = rt.radiologi_modalitas_id
            JOIN tarif_tindakan_mst tt
                ON tt.tindakan_id = rt.tindakan_id
            WHERE rt.radiologi_tindakan_status = TRUE
              AND rm.radiologi_modalitas_status = TRUE
              AND tt.status = TRUE
              AND tt.kelas_pelayanan_id = 7
              AND tt.cara_bayar_id = 1
              AND (
                  rt.radiologi_tindakan_nama ILIKE %s
                  OR rm.radiologi_modalitas_nama ILIKE %s
                  OR COALESCE(rm.radiologi_modalitas_kode, '') ILIKE %s
              )
              {mod_filter}
        """
        cur.execute(count_sql, tuple(base_params))
        total = int(cur.fetchone()[0] or 0)
        total_pages = max((total + per_page - 1) // per_page, 1)
        if page > total_pages:
            page = total_pages
            offset = (page - 1) * per_page

        data_sql = f"""
            SELECT
                rt.radiologi_tindakan_id,
                rt.tindakan_id,
                rt.radiologi_tindakan_nama,
                rm.radiologi_modalitas_id,
                COALESCE(rm.radiologi_modalitas_kode, '') AS modalitas_kode,
                rm.radiologi_modalitas_nama,
                COALESCE(rt.radiologi_tindakan_dicom_modality, '-') AS dicom_modality,
                tt.tarif_tindakan_id,
                COALESCE(tt.tarif_total, 0) AS tarif_total
            FROM radiologi_tindakan_mst rt
            JOIN radiologi_modalitas_mst rm
                ON rm.radiologi_modalitas_id = rt.radiologi_modalitas_id
            JOIN tarif_tindakan_mst tt
                ON tt.tindakan_id = rt.tindakan_id
            WHERE rt.radiologi_tindakan_status = TRUE
              AND rm.radiologi_modalitas_status = TRUE
              AND tt.status = TRUE
              AND tt.kelas_pelayanan_id = 7
              AND tt.cara_bayar_id = 1
              AND (
                  rt.radiologi_tindakan_nama ILIKE %s
                  OR rm.radiologi_modalitas_nama ILIKE %s
                  OR COALESCE(rm.radiologi_modalitas_kode, '') ILIKE %s
              )
              {mod_filter}
            ORDER BY rm.radiologi_modalitas_nama ASC, rt.radiologi_tindakan_nama ASC
            LIMIT %s OFFSET %s
        """
        cur.execute(data_sql, tuple(base_params + [per_page, offset]))
        rows = cur.fetchall()

        data = [
            {
                "radiologi_tindakan_id": r[0],
                "tindakan_id": r[1],
                "nama": r[2],
                "radiologi_modalitas_id": r[3],
                "modalitas_kode": r[4],
                "radiologi_modalitas_nama": r[5],
                "dicom_modality": r[6],
                "tarif_tindakan_id": r[7],
                "tarif": float(r[8] or 0),
            }
            for r in rows
        ]

        return jsonify({
            "success": True,
            "data": data,
            "modalitas": modalitas_list,
            "total": total,
            "page": page,
            "per_page": per_page,
            "total_pages": total_pages,
        })
    except Exception as e:
        print("[ERROR LIST RADIOLOGI RD PAGED]", e)
        return jsonify({"success": False, "message": "Gagal memuat daftar radiologi"}), 500
    finally:
        cur.close()
        conn.close()


# =====================================================
# LAPORAN PELAKSANAAN TINDAKAN MEDIS (RM. 077)
# =====================================================
_LAPORAN_TINDAKAN_READY = False


def ensure_laporan_tindakan_table(cur):
    global _LAPORAN_TINDAKAN_READY
    if _LAPORAN_TINDAKAN_READY:
        return
    cur.execute("""
        CREATE TABLE IF NOT EXISTS laporan_tindakan_medis_trx (
            laporan_id SERIAL PRIMARY KEY,
            kunjungan_detail_id INTEGER UNIQUE NOT NULL,
            kunjungan_id INTEGER NOT NULL,
            pasien_id INTEGER,
            tanggal_mulai DATE,
            waktu_mulai VARCHAR(10),
            tanggal_selesai DATE,
            waktu_selesai VARCHAR(10),
            ruang_tindakan VARCHAR(120),
            durasi VARCHAR(80),
            pelaksana_tindakan VARCHAR(150),
            asisten_tindakan VARCHAR(150),
            nama_tindakan VARCHAR(200),
            diagnosis_indikasi TEXT,
            komplikasi TEXT,
            laporan_tindakan TEXT,
            users_id INTEGER,
            created_at TIMESTAMP DEFAULT NOW(),
            updated_at TIMESTAMP DEFAULT NOW()
        )
    """)
    _LAPORAN_TINDAKAN_READY = True


def fetch_laporan_tindakan_context(kunjungan_detail_id):
    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_laporan_tindakan_table(cur)
        conn.commit()

        cur.execute("""
            SELECT
                kd.kunjungan_detail_id,
                kd.kunjungan_id,
                k.pasien_id,
                p.no_rm,
                p.nama_lengkap,
                TO_CHAR(p.tanggal_lahir, 'DD-MM-YYYY') AS tgl_lahir,
                COALESCE(p.jenis_kelamin, '') AS jk,
                COALESCE(p.alamat, '-') AS alamat,
                COALESCE(k.umur, '') AS umur,
                COALESCE(tm.tindakan_nama, '-') AS nama_tindakan,
                kd.tanggal_tindakan,
                COALESCE(r.ruangan_nama, 'RAWAT DARURAT') AS ruangan_nama,
                TRIM(COALESCE(d.gelar_depan || ' ', '') || COALESCE(d.nama_dokter, '') || COALESCE(' ' || d.gelar_belakang, '')) AS dokter_nama
            FROM kunjungan_detail kd
            JOIN kunjungan_trx k ON k.kunjungan_id = kd.kunjungan_id
            JOIN pasien_mst p ON p.pasien_id = k.pasien_id
            LEFT JOIN tindakan_mst tm ON tm.tindakan_id = kd.tindakan_id
            LEFT JOIN ruangan_mst r ON r.ruangan_id = COALESCE(kd.ruangan_id, k.ruangan_id)
            LEFT JOIN dokter_mst d ON d.dokter_id = COALESCE(kd.dokter_id, k.dokter_id)
            WHERE kd.kunjungan_detail_id = %s
        """, (kunjungan_detail_id,))
        row = cur.fetchone()
        if not row:
            return None

        kunjungan_id = row[1]
        jk_raw = (row[6] or "").strip().upper()
        jk_code = "L" if jk_raw.startswith("L") else ("P" if jk_raw.startswith("P") else "")
        tgl_umur = f"{row[5] or '-'} / {row[8]}" if row[8] else (row[5] or "-")

        pasien = {
            "pasien_id": row[2],
            "no_rm": row[3] or "-",
            "nama_lengkap": row[4] or "-",
            "tanggal_lahir": tgl_umur,
            "jk_code": jk_code,
            "alamat": row[7] or "-",
        }

        # Default diagnosis dari ICD-10 SOAP atau Asesmen Awal
        cur.execute("""
            SELECT STRING_AGG(dx.diagnosa_x_kode || ' - ' || dx.diagnosa_x_nama, '; ' ORDER BY sd.id)
            FROM soap_diagnosa_icd10_trx sd
            JOIN soap_trx s ON s.soap_id = sd.soap_id
            JOIN diagnosa_x_mst dx ON dx.diagnosa_x_id = sd.diagnosa_x_id
            WHERE s.kunjungan_id = %s
        """, (kunjungan_id,))
        diag_row = cur.fetchone()
        default_diag = (diag_row[0] or "") if diag_row else ""
        if not default_diag:
            cur.execute("""
                SELECT diagnosis_kerja FROM asesmen_awal_rj_trx
                WHERE kunjungan_id = %s ORDER BY asesmen_id DESC LIMIT 1
            """, (kunjungan_id,))
            aa_row = cur.fetchone()
            if aa_row and aa_row[0]:
                default_diag = aa_row[0]

        tgl_tind = row[10]
        def_tgl = tgl_tind.strftime("%Y-%m-%d") if hasattr(tgl_tind, "strftime") else datetime.now().strftime("%Y-%m-%d")
        def_jam = tgl_tind.strftime("%H:%M") if hasattr(tgl_tind, "strftime") else datetime.now().strftime("%H:%M")

        cur.execute("""
            SELECT laporan_id, tanggal_mulai, waktu_mulai, tanggal_selesai, waktu_selesai,
                   ruang_tindakan, durasi, pelaksana_tindakan, asisten_tindakan,
                   nama_tindakan, diagnosis_indikasi, komplikasi, laporan_tindakan
            FROM laporan_tindakan_medis_trx
            WHERE kunjungan_detail_id = %s
        """, (kunjungan_detail_id,))
        lrow = cur.fetchone()

        def _fmt_d(v):
            if not v:
                return ""
            return v.strftime("%Y-%m-%d") if hasattr(v, "strftime") else str(v)

        def _fmt_d_id(v):
            if not v:
                return ""
            return v.strftime("%d-%m-%Y") if hasattr(v, "strftime") else str(v)

        if lrow:
            laporan = {
                "exists": True,
                "laporan_id": lrow[0],
                "kunjungan_detail_id": kunjungan_detail_id,
                "kunjungan_id": kunjungan_id,
                "tanggal_mulai": _fmt_d(lrow[1]),
                "tanggal_mulai_fmt": _fmt_d_id(lrow[1]),
                "waktu_mulai": lrow[2] or "",
                "tanggal_selesai": _fmt_d(lrow[3]),
                "tanggal_selesai_fmt": _fmt_d_id(lrow[3]),
                "waktu_selesai": lrow[4] or "",
                "ruang_tindakan": lrow[5] or row[11],
                "durasi": lrow[6] or "",
                "pelaksana_tindakan": lrow[7] or row[12] or "",
                "asisten_tindakan": lrow[8] or "",
                "nama_tindakan": lrow[9] or row[9] or row[9] or row[9],
                "diagnosis_indikasi": lrow[10] or "",
                "komplikasi": lrow[11] or "",
                "laporan_tindakan": lrow[12] or "",
                "tanggal_cetak": _fmt_d_id(lrow[3] or lrow[1]) or datetime.now().strftime("%d-%m-%Y"),
            }
            if not laporan["nama_tindakan"]:
                laporan["nama_tindakan"] = row[9]
        else:
            laporan = {
                "exists": False,
                "kunjungan_detail_id": kunjungan_detail_id,
                "kunjungan_id": kunjungan_id,
                "tanggal_mulai": def_tgl,
                "tanggal_mulai_fmt": tgl_tind.strftime("%d-%m-%Y") if hasattr(tgl_tind, "strftime") else datetime.now().strftime("%d-%m-%Y"),
                "waktu_mulai": def_jam,
                "tanggal_selesai": def_tgl,
                "tanggal_selesai_fmt": tgl_tind.strftime("%d-%m-%Y") if hasattr(tgl_tind, "strftime") else datetime.now().strftime("%d-%m-%Y"),
                "waktu_selesai": "",
                "ruang_tindakan": row[11] or "RAWAT DARURAT",
                "durasi": "",
                "pelaksana_tindakan": row[12] or "",
                "asisten_tindakan": "",
                "nama_tindakan": row[9] or "",
                "diagnosis_indikasi": default_diag,
                "komplikasi": "",
                "laporan_tindakan": "",
                "tanggal_cetak": datetime.now().strftime("%d-%m-%Y"),
            }

        return {"pasien": pasien, "laporan": laporan}
    finally:
        cur.close()
        conn.close()


@daftar_pasien_rd.route("/api/klinik/laporan-tindakan/<int:kunjungan_detail_id>", methods=["GET"])
def get_laporan_tindakan(kunjungan_detail_id):
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401
    ctx = fetch_laporan_tindakan_context(kunjungan_detail_id)
    if not ctx:
        return jsonify({"success": False, "message": "Data tindakan tidak ditemukan"}), 404
    return jsonify({"success": True, **ctx})


@daftar_pasien_rd.route("/api/klinik/laporan-tindakan/upsert", methods=["POST"])
def upsert_laporan_tindakan():
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    data = request.get_json(silent=True) or {}
    kunjungan_detail_id = data.get("kunjungan_detail_id")
    kunjungan_id = data.get("kunjungan_id")
    if not kunjungan_detail_id or not kunjungan_id:
        return jsonify({"success": False, "message": "kunjungan_detail_id & kunjungan_id wajib"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_laporan_tindakan_table(cur)
        cur.execute("""
            INSERT INTO laporan_tindakan_medis_trx (
                kunjungan_detail_id, kunjungan_id, pasien_id,
                tanggal_mulai, waktu_mulai, tanggal_selesai, waktu_selesai,
                ruang_tindakan, durasi, pelaksana_tindakan, asisten_tindakan,
                nama_tindakan, diagnosis_indikasi, komplikasi, laporan_tindakan,
                users_id, created_at, updated_at
            ) VALUES (
                %s, %s, %s,
                %s, %s, %s, %s,
                %s, %s, %s, %s,
                %s, %s, %s, %s,
                %s, NOW(), NOW()
            )
            ON CONFLICT (kunjungan_detail_id) DO UPDATE SET
                tanggal_mulai = EXCLUDED.tanggal_mulai,
                waktu_mulai = EXCLUDED.waktu_mulai,
                tanggal_selesai = EXCLUDED.tanggal_selesai,
                waktu_selesai = EXCLUDED.waktu_selesai,
                ruang_tindakan = EXCLUDED.ruang_tindakan,
                durasi = EXCLUDED.durasi,
                pelaksana_tindakan = EXCLUDED.pelaksana_tindakan,
                asisten_tindakan = EXCLUDED.asisten_tindakan,
                nama_tindakan = EXCLUDED.nama_tindakan,
                diagnosis_indikasi = EXCLUDED.diagnosis_indikasi,
                komplikasi = EXCLUDED.komplikasi,
                laporan_tindakan = EXCLUDED.laporan_tindakan,
                users_id = EXCLUDED.users_id,
                updated_at = NOW()
            RETURNING laporan_id
        """, (
            int(kunjungan_detail_id),
            int(kunjungan_id),
            data.get("pasien_id"),
            data.get("tanggal_mulai") or None,
            (data.get("waktu_mulai") or "").strip(),
            data.get("tanggal_selesai") or None,
            (data.get("waktu_selesai") or "").strip(),
            (data.get("ruang_tindakan") or "").strip(),
            (data.get("durasi") or "").strip(),
            (data.get("pelaksana_tindakan") or "").strip(),
            (data.get("asisten_tindakan") or "").strip(),
            (data.get("nama_tindakan") or "").strip(),
            (data.get("diagnosis_indikasi") or "").strip(),
            (data.get("komplikasi") or "").strip(),
            (data.get("laporan_tindakan") or "").strip(),
            session.get("users_id") or session.get("user_id"),
        ))
        laporan_id = cur.fetchone()[0]
        conn.commit()
        return jsonify({"success": True, "laporan_id": laporan_id})
    except Exception as e:
        conn.rollback()
        print("[ERROR UPSERT LAPORAN TINDAKAN]", e)
        return jsonify({"success": False, "message": "Gagal menyimpan laporan tindakan"}), 500
    finally:
        cur.close()
        conn.close()


# =====================================================
# INDIKASI PASIEN MASUK ICU (RM. 048/FORM/RM/VI/2022)
# =====================================================
_INDIKASI_ICU_READY = False


def ensure_indikasi_icu_table(cur):
    global _INDIKASI_ICU_READY
    if _INDIKASI_ICU_READY:
        return
    cur.execute("""
        CREATE TABLE IF NOT EXISTS indikasi_masuk_icu_trx (
            indikasi_icu_id SERIAL PRIMARY KEY,
            kunjungan_id INTEGER UNIQUE NOT NULL,
            pasien_id INTEGER,
            diagnosa_medis TEXT,
            dokter_pj VARCHAR(150),
            prioritas_1 BOOLEAN DEFAULT FALSE,
            prioritas_2 BOOLEAN DEFAULT FALSE,
            prioritas_3 BOOLEAN DEFAULT FALSE,
            pengecualian_dnr BOOLEAN DEFAULT FALSE,
            pengecualian_vegetatif BOOLEAN DEFAULT FALSE,
            tanggal_periksa DATE,
            pukul_periksa VARCHAR(10),
            dokter_pemeriksa VARCHAR(150),
            ttd_dokter TEXT,
            users_id INTEGER,
            created_at TIMESTAMP DEFAULT NOW(),
            updated_at TIMESTAMP DEFAULT NOW()
        )
    """)
    _INDIKASI_ICU_READY = True


def fetch_indikasi_icu_context(kunjungan_id):
    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_indikasi_icu_table(cur)
        conn.commit()

        cur.execute("""
            SELECT
                k.kunjungan_id,
                k.pasien_id,
                p.no_rm,
                p.nama_lengkap,
                TO_CHAR(p.tanggal_lahir, 'DD-MM-YYYY') AS tgl_lahir,
                COALESCE(p.jenis_kelamin, '') AS jk,
                COALESCE(k.umur, '') AS umur,
                COALESCE(r.ruangan_nama, 'RAWAT DARURAT') AS ruangan_nama,
                TRIM(COALESCE(d.gelar_depan || ' ', '') || COALESCE(d.nama_dokter, '') || COALESCE(' ' || d.gelar_belakang, '')) AS dokter_nama
            FROM kunjungan_trx k
            JOIN pasien_mst p ON p.pasien_id = k.pasien_id
            LEFT JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
            LEFT JOIN dokter_mst d ON d.dokter_id = k.dokter_id
            WHERE k.kunjungan_id = %s
        """, (kunjungan_id,))
        row = cur.fetchone()
        if not row:
            return None

        jk_raw = (row[5] or "").strip().upper()
        jk_code = "L" if jk_raw.startswith("L") else ("P" if jk_raw.startswith("P") else "")
        tgl_umur = f"{row[4] or '-'} / {row[6]}" if row[6] else (row[4] or "-")

        pasien = {
            "kunjungan_id": row[0],
            "pasien_id": row[1],
            "no_rm": row[2] or "-",
            "nama_lengkap": row[3] or "-",
            "tanggal_lahir": tgl_umur,
            "jk_code": jk_code,
            "ruangan_nama": row[7] or "RAWAT DARURAT",
            "nama_dokter": row[8] or "",
        }

        cur.execute("""
            SELECT STRING_AGG(dx.diagnosa_x_kode || ' - ' || dx.diagnosa_x_nama, '; ' ORDER BY sd.id)
            FROM soap_diagnosa_icd10_trx sd
            JOIN soap_trx s ON s.soap_id = sd.soap_id
            JOIN diagnosa_x_mst dx ON dx.diagnosa_x_id = sd.diagnosa_x_id
            WHERE s.kunjungan_id = %s
        """, (kunjungan_id,))
        diag_row = cur.fetchone()
        default_diag = (diag_row[0] or "") if diag_row else ""
        if not default_diag:
            cur.execute("""
                SELECT diagnosis_kerja FROM asesmen_awal_rj_trx
                WHERE kunjungan_id = %s ORDER BY asesmen_id DESC LIMIT 1
            """, (kunjungan_id,))
            aa_row = cur.fetchone()
            if aa_row and aa_row[0]:
                default_diag = aa_row[0]

        cur.execute("""
            SELECT indikasi_icu_id, diagnosa_medis, dokter_pj,
                   COALESCE(prioritas_1, FALSE), COALESCE(prioritas_2, FALSE), COALESCE(prioritas_3, FALSE),
                   COALESCE(pengecualian_dnr, FALSE), COALESCE(pengecualian_vegetatif, FALSE),
                   tanggal_periksa, pukul_periksa, dokter_pemeriksa, ttd_dokter
            FROM indikasi_masuk_icu_trx
            WHERE kunjungan_id = %s
        """, (kunjungan_id,))
        irow = cur.fetchone()

        if irow:
            tgl_str = irow[8].strftime("%Y-%m-%d") if hasattr(irow[8], "strftime") else (str(irow[8]) if irow[8] else "")
            tgl_fmt = irow[8].strftime("%d-%m-%Y") if hasattr(irow[8], "strftime") else ""
            icu = {
                "exists": True,
                "indikasi_icu_id": irow[0],
                "diagnosa_medis": irow[1] or "",
                "dokter_pj": irow[2] or "",
                "prioritas_1": bool(irow[3]),
                "prioritas_2": bool(irow[4]),
                "prioritas_3": bool(irow[5]),
                "pengecualian_dnr": bool(irow[6]),
                "pengecualian_vegetatif": bool(irow[7]),
                "tanggal_periksa": tgl_str,
                "tanggal_periksa_fmt": tgl_fmt,
                "pukul_periksa": irow[9] or "",
                "dokter_pemeriksa": irow[10] or "",
                "ttd_dokter": irow[11] or "",
            }
        else:
            now = datetime.now()
            icu = {
                "exists": False,
                "diagnosa_medis": default_diag,
                "dokter_pj": pasien["nama_dokter"],
                "prioritas_1": False,
                "prioritas_2": False,
                "prioritas_3": False,
                "pengecualian_dnr": False,
                "pengecualian_vegetatif": False,
                "tanggal_periksa": now.strftime("%Y-%m-%d"),
                "tanggal_periksa_fmt": now.strftime("%d-%m-%Y"),
                "pukul_periksa": now.strftime("%H:%M"),
                "dokter_pemeriksa": pasien["nama_dokter"],
                "ttd_dokter": "",
            }

        return {"pasien": pasien, "icu": icu}
    finally:
        cur.close()
        conn.close()


@daftar_pasien_rd.route("/api/rawat_darurat/indikasi-icu/list", methods=["GET"])
def list_indikasi_icu():
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    q = (request.args.get("q") or "").strip()
    status_filter = (request.args.get("status") or "").strip()
    today_str = datetime.now().strftime("%Y-%m-%d")
    start_date = (request.args.get("start_date") or today_str).strip()
    end_date = (request.args.get("end_date") or start_date).strip()
    page = max(request.args.get("page", default=1, type=int) or 1, 1)
    per_page = min(max(request.args.get("per_page", default=20, type=int) or 20, 5), 100)
    offset = (page - 1) * per_page

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_indikasi_icu_table(cur)
        conn.commit()

        where_clauses = [
            "k.instalasi_id = 2",
            "k.batal_periksa_id IS NULL",
            "DATE(k.tanggal_kunjungan) BETWEEN %s AND %s",
        ]
        params = [start_date, end_date]
        if q:
            like_q = f"%{q}%"
            where_clauses.append("(p.no_rm ILIKE %s OR p.nama_lengkap ILIKE %s OR k.nomor_kunjungan ILIKE %s)")
            params.extend([like_q, like_q, like_q])
        if status_filter == "sudah":
            where_clauses.append("icu.indikasi_icu_id IS NOT NULL")
        elif status_filter == "belum":
            where_clauses.append("icu.indikasi_icu_id IS NULL")

        where_sql = " AND ".join(where_clauses)

        cur.execute(f"""
            SELECT COUNT(*)
            FROM kunjungan_trx k
            JOIN pasien_mst p ON p.pasien_id = k.pasien_id
            LEFT JOIN indikasi_masuk_icu_trx icu ON icu.kunjungan_id = k.kunjungan_id
            WHERE {where_sql}
        """, tuple(params))
        total = int(cur.fetchone()[0] or 0)
        total_pages = max((total + per_page - 1) // per_page, 1)
        if page > total_pages:
            page = total_pages
            offset = (page - 1) * per_page

        sql = f"""
            SELECT
                k.kunjungan_id,
                k.nomor_kunjungan,
                TO_CHAR(k.tanggal_kunjungan, 'YYYY-MM-DD HH24:MI') AS tgl_kunjungan,
                p.pasien_id,
                p.no_rm,
                p.nama_lengkap,
                COALESCE(k.umur, '-') AS umur,
                TRIM(COALESCE(d.gelar_depan || ' ', '') || COALESCE(d.nama_dokter, '-') || COALESCE(' ' || d.gelar_belakang, '')) AS nama_dokter,
                icu.indikasi_icu_id,
                COALESCE(icu.prioritas_1, FALSE),
                COALESCE(icu.prioritas_2, FALSE),
                COALESCE(icu.prioritas_3, FALSE),
                COALESCE(icu.pengecualian_dnr, FALSE),
                COALESCE(icu.pengecualian_vegetatif, FALSE),
                icu.diagnosa_medis,
                TO_CHAR(icu.tanggal_periksa, 'YYYY-MM-DD') AS tgl_periksa,
                icu.pukul_periksa
            FROM kunjungan_trx k
            JOIN pasien_mst p ON p.pasien_id = k.pasien_id
            LEFT JOIN dokter_mst d ON d.dokter_id = k.dokter_id
            LEFT JOIN indikasi_masuk_icu_trx icu ON icu.kunjungan_id = k.kunjungan_id
            WHERE {where_sql}
            ORDER BY k.tanggal_kunjungan DESC, k.kunjungan_id DESC
            LIMIT %s OFFSET %s
        """
        cur.execute(sql, tuple(params + [per_page, offset]))
        rows = cur.fetchall()
        data = [
            {
                "kunjungan_id": r[0],
                "nomor_kunjungan": r[1] or "-",
                "tanggal_kunjungan": r[2] or "-",
                "pasien_id": r[3],
                "no_rm": r[4] or "-",
                "nama_lengkap": r[5] or "-",
                "umur": r[6] or "-",
                "nama_dokter": r[7] or "-",
                "exists": r[8] is not None,
                "prioritas_1": bool(r[9]),
                "prioritas_2": bool(r[10]),
                "prioritas_3": bool(r[11]),
                "pengecualian_dnr": bool(r[12]),
                "pengecualian_vegetatif": bool(r[13]),
                "diagnosa_medis": r[14] or "-",
                "tanggal_periksa": r[15] or "-",
                "pukul_periksa": r[16] or "",
            }
            for r in rows
        ]
        return jsonify({
            "success": True,
            "data": data,
            "total": total,
            "page": page,
            "per_page": per_page,
            "total_pages": total_pages,
        })
    except Exception as e:
        print("[ERROR LIST INDIKASI ICU]", e)
        return jsonify({"success": False, "message": "Gagal memuat daftar indikasi ICU"}), 500
    finally:
        cur.close()
        conn.close()


@daftar_pasien_rd.route("/api/rawat_darurat/indikasi-icu/<int:kunjungan_id>", methods=["GET"])
def get_indikasi_icu(kunjungan_id):
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401
    ctx = fetch_indikasi_icu_context(kunjungan_id)
    if not ctx:
        return jsonify({"success": False, "message": "Data kunjungan tidak ditemukan"}), 404
    return jsonify({"success": True, **ctx})


@daftar_pasien_rd.route("/api/rawat_darurat/indikasi-icu/upsert", methods=["POST"])
def upsert_indikasi_icu():
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    data = request.get_json(silent=True) or {}
    kunjungan_id = data.get("kunjungan_id")
    if not kunjungan_id:
        return jsonify({"success": False, "message": "kunjungan_id wajib diisi"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_indikasi_icu_table(cur)
        cur.execute("""
            INSERT INTO indikasi_masuk_icu_trx (
                kunjungan_id, pasien_id, diagnosa_medis, dokter_pj,
                prioritas_1, prioritas_2, prioritas_3,
                pengecualian_dnr, pengecualian_vegetatif,
                tanggal_periksa, pukul_periksa, dokter_pemeriksa, ttd_dokter,
                users_id, created_at, updated_at
            ) VALUES (
                %s, %s, %s, %s,
                %s, %s, %s,
                %s, %s,
                %s, %s, %s, %s,
                %s, NOW(), NOW()
            )
            ON CONFLICT (kunjungan_id) DO UPDATE SET
                diagnosa_medis = EXCLUDED.diagnosa_medis,
                dokter_pj = EXCLUDED.dokter_pj,
                prioritas_1 = EXCLUDED.prioritas_1,
                prioritas_2 = EXCLUDED.prioritas_2,
                prioritas_3 = EXCLUDED.prioritas_3,
                pengecualian_dnr = EXCLUDED.pengecualian_dnr,
                pengecualian_vegetatif = EXCLUDED.pengecualian_vegetatif,
                tanggal_periksa = EXCLUDED.tanggal_periksa,
                pukul_periksa = EXCLUDED.pukul_periksa,
                dokter_pemeriksa = EXCLUDED.dokter_pemeriksa,
                ttd_dokter = EXCLUDED.ttd_dokter,
                users_id = EXCLUDED.users_id,
                updated_at = NOW()
            RETURNING indikasi_icu_id
        """, (
            int(kunjungan_id),
            data.get("pasien_id"),
            (data.get("diagnosa_medis") or "").strip(),
            (data.get("dokter_pj") or "").strip(),
            bool(data.get("prioritas_1")),
            bool(data.get("prioritas_2")),
            bool(data.get("prioritas_3")),
            bool(data.get("pengecualian_dnr")),
            bool(data.get("pengecualian_vegetatif")),
            data.get("tanggal_periksa") or None,
            (data.get("pukul_periksa") or "").strip(),
            (data.get("dokter_pemeriksa") or "").strip(),
            data.get("ttd_dokter") or "",
            session.get("users_id") or session.get("user_id"),
        ))
        iid = cur.fetchone()[0]
        conn.commit()
        return jsonify({"success": True, "indikasi_icu_id": iid})
    except Exception as e:
        conn.rollback()
        print("[ERROR UPSERT INDIKASI ICU]", e)
        return jsonify({"success": False, "message": "Gagal menyimpan indikasi masuk ICU"}), 500
    finally:
        cur.close()
        conn.close()



@daftar_pasien_rd.route("/api/rawat_darurat/kunjungan/masuk_pemeriksaan", methods=["POST"])
def masuk_pemeriksaan_rd():
    data = request.json or {}
    kunjungan_id = data.get("kunjungan_id")

    if not kunjungan_id:
        return jsonify({"success": False, "msg": "kunjungan_id wajib"}), 400

    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute(
            """
            SELECT
                k.satusehat_encounter_id,
                k.satusehat_inprogress_at,
                k.tanggal_kunjungan,
                k.nomor_kunjungan        AS registration_id,
                p.satusehat_id           AS patient_id,
                p.nama_lengkap           AS patient_name,
                d.satusehat_id           AS practitioner_id,
                d.nama_dokter            AS practitioner_name,
                r.satusehat_id           AS location_id,
                r.ruangan_nama           AS location_name
            FROM kunjungan_trx k
            JOIN pasien_mst  p ON p.pasien_id  = k.pasien_id
            JOIN dokter_mst  d ON d.dokter_id  = k.dokter_id
            JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
            WHERE k.kunjungan_id = %s
            """,
            (kunjungan_id,),
        )

        row = cur.fetchone()
        if not row:
            return jsonify({"success": False, "msg": "Kunjungan tidak ditemukan"}), 404

        (
            encounter_id,
            inprogress_at,
            arrived_at,
            registration_id,
            patient_id,
            patient_name,
            practitioner_id,
            practitioner_name,
            location_id,
            location_name,
        ) = row

        if not encounter_id:
            return jsonify({"success": False, "msg": "Encounter SATUSEHAT belum ada"}), 400

        if inprogress_at:
            return jsonify({"success": True, "msg": "Sudah masuk pemeriksaan"})

        # =====================================================
        # ⏱️ NORMALISASI WAKTU (INI KUNCI BIAR SATUSEHAT TERIMA)
        # =====================================================
        now_dt = datetime.now(timezone.utc)

        # arrived_at dari DB
        if isinstance(arrived_at, datetime):
            if arrived_at.tzinfo is None:
                arrived_at = arrived_at.replace(tzinfo=timezone.utc)
        else:
            # kalau DATE (tanpa jam)
            arrived_at = datetime.combine(
                arrived_at,
                datetime.min.time(),
                tzinfo=timezone.utc
            )

        # 🔥 RULE SATUSEHAT: arrived_at HARUS < inprogress_at
        if arrived_at >= now_dt:
            arrived_at = now_dt - timedelta(minutes=1)

        arrived_at_iso = arrived_at.isoformat()
        now_iso = now_dt.isoformat()

        # =====================================================
        # ORG ID (WAJIB)
        # =====================================================
        config = get_satusehat_config()
        org_id = config["organization_id"]

        # =====================================================
        # PAYLOAD SATUSEHAT
        # =====================================================
        payload = create_encounter_inprogress_full_payload(
            encounter_id=encounter_id,
            registration_id=registration_id,
            org_id=org_id,
            patient_id=patient_id,
            patient_name=patient_name,
            practitioner_id=practitioner_id,
            practitioner_name=practitioner_name,
            location_id=location_id,
            location_name=location_name,
            arrived_at=arrived_at_iso,
            inprogress_at=now_iso,
        )

        ok, resp = put_encounter_inprogress_to_satusehat(encounter_id, payload)
        if not ok:
            raise Exception(resp)

        # =====================================================
        # UPDATE DB LOKAL
        # =====================================================
        cur.execute(
            """
            UPDATE kunjungan_trx
            SET
                satusehat_inprogress_at = %s,
                satusehat_encounter_status = 'in-progress'
            WHERE kunjungan_id = %s
            """,
            (now_iso, kunjungan_id),
        )

        conn.commit()
        return jsonify({"success": True})

    except Exception as e:
        conn.rollback()
        print("[ERROR MASUK PEMERIKSAAN]", e)
        return jsonify({"success": False, "msg": "Gagal update SATUSEHAT"}), 500

    finally:
        cur.close()
        conn.close()


# ==============================
# RIWAYAT KUNJUNGAN PASIEN (POPUP)
# ==============================
@daftar_pasien_rd.route("/api/rawat_darurat/pasien/<int:pasien_id>/riwayat", methods=["GET"])
def riwayat_kunjungan_pasien_rd(pasien_id):
    if "role_id" not in session:
        return jsonify([])

    exclude_kunjungan_id = request.args.get("exclude_kunjungan_id")

    conn = get_db()
    cur = conn.cursor()

    try:
        query = """
            SELECT
                k.kunjungan_id,
                k.nomor_kunjungan,
                TO_CHAR(k.tanggal_kunjungan, 'YYYY-MM-DD') AS tanggal_kunjungan,
                r.ruangan_nama,
                TRIM(COALESCE(d.gelar_depan || ' ', '') || d.nama_dokter || COALESCE(' ' || d.gelar_belakang, '')) AS nama_dokter,

                -- cek apakah ada SOAP
                EXISTS (
                    SELECT 1 FROM soap_trx s
                    WHERE s.kunjungan_id = k.kunjungan_id
                ) AS ada_soap,

                -- ringkasan diagnosa (ICD-10 utama saja)
                (
                    SELECT string_agg(dx.diagnosa_x_nama, ', ')
                    FROM soap_trx s
                    JOIN soap_diagnosa_icd10_trx sd ON sd.soap_id = s.soap_id
                    JOIN diagnosa_x_mst dx ON dx.diagnosa_x_id = sd.diagnosa_x_id
                    WHERE s.kunjungan_id = k.kunjungan_id
                      AND sd.kelompok = 'utama'
                ) AS diagnosa_utama

            FROM kunjungan_trx k
            JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
            LEFT JOIN dokter_mst d ON d.dokter_id = k.dokter_id
            WHERE k.pasien_id = %s
              AND k.batal_periksa_id IS NULL
        """

        params = [pasien_id]

        if exclude_kunjungan_id:
            query += " AND k.kunjungan_id <> %s"
            params.append(exclude_kunjungan_id)

        query += " ORDER BY k.tanggal_kunjungan DESC LIMIT 50"

        cur.execute(query, tuple(params))
        rows = cur.fetchall()

        return jsonify([
            {
                "kunjungan_id": r[0],
                "nomor_kunjungan": r[1],   # 🔥 INI
                "tanggal": r[2],
                "ruangan": r[3],
                "dokter": r[4],
                "ada_soap": bool(r[5]),
                "diagnosa": r[6] or "-"
            }
            for r in rows
        ])

    except Exception as e:
        print("[ERROR RIWAYAT KUNJUNGAN]", e)
        return jsonify([]), 500

    finally:
        cur.close()
        conn.close()


@daftar_pasien_rd.route("/api/rawat_darurat/pasien/export_excel", methods=["GET"])
def export_excel_pasien_rd():
    import openpyxl
    from io import BytesIO
    from flask import send_file

    conn = get_db()
    cur = conn.cursor()

    search = request.args.get("search","").strip()
    ruangan = request.args.get("ruangan")
    dokter = request.args.get("dokter")
    penjamin = request.args.get("penjamin")
    start_date = request.args.get("start_date")
    end_date = request.args.get("end_date")

    query = """
        SELECT 
            k.nomor_antrian,
            k.nomor_kunjungan,
            p.no_rm,
            p.nama_lengkap,
            k.umur,
            r.ruangan_nama,
            d.nama_dokter,
            pen.penjamin_nama,
            k.status_antrian,
            k.tanggal_kunjungan
        FROM kunjungan_trx k
        JOIN pasien_mst p ON p.pasien_id = k.pasien_id
        JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
        LEFT JOIN dokter_mst d ON d.dokter_id = k.dokter_id
        LEFT JOIN penjamin_mst pen ON pen.penjamin_id = k.penjamin_id
        WHERE k.batal_periksa_id IS NULL
          AND k.instalasi_id = 2
          AND DATE(k.tanggal_kunjungan) BETWEEN %s AND %s
    """

    params = [start_date, end_date]

    if ruangan:
        query += " AND k.ruangan_id=%s"
        params.append(ruangan)

    if dokter:
        query += " AND k.dokter_id=%s"
        params.append(dokter)

    if penjamin:
        query += " AND k.penjamin_id=%s"
        params.append(penjamin)

    if search:
        query += """
        AND (
            p.no_rm ILIKE %s
            OR p.nama_lengkap ILIKE %s
            OR k.nomor_kunjungan ILIKE %s
        )
        """
        like=f"%{search}%"
        params.extend([like,like,like])

    query += " ORDER BY k.tanggal_kunjungan,k.nomor_antrian ASC"

    cur.execute(query, params)

    columns = [desc[0] for desc in cur.description]
    rows = cur.fetchall()
    cur.close()
    conn.close()

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Daftar Pasien RD"
    ws.append(columns)
    for row in rows:
        ws.append([str(v) if v is not None else "" for v in row])

    output = BytesIO()
    wb.save(output)
    output.seek(0)

    return send_file(
        output,
        download_name="daftar_pasien_rawat_darurat.xlsx",
        as_attachment=True,
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )


# ==============================
# TRIASE IGD (GET & UPSERT)
# ==============================
@daftar_pasien_rd.route("/api/rawat_darurat/triase/<int:kunjungan_id>", methods=["GET"])
def get_triase_rd(kunjungan_id):
    if "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    ensure_triase_igd_table()
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT
                triase_id, kunjungan_id, pasien_id, kategori_triase,
                TO_CHAR(waktu_triase, 'YYYY-MM-DD"T"HH24:MI'),
                cara_datang, kondisi_masuk, keluhan_utama,
                kesadaran_fisik_id, kesadaran_nama,
                gcs_e, gcs_v, gcs_m,
                td_sistolik, td_diastolik, nadi, rr, suhu, spo2, skala_nyeri,
                is_trauma,
                TO_CHAR(waktu_kejadian, 'YYYY-MM-DD"T"HH24:MI'),
                mekanisme_trauma, riwayat_alergi,
                petugas_nama,
                TO_CHAR(updated_at, 'DD/MM/YYYY HH24:MI'),
                jenis_kasus, risiko_jatuh, jenis_kecelakaan, lokasi_kejadian, kriteria_triase
            FROM triase_igd_trx
            WHERE kunjungan_id = %s
        """, (kunjungan_id,))
        row = cur.fetchone()
        if not row:
            return jsonify({"success": True, "data": None})

        import json as _json
        try:
            kriteria_list = _json.loads(row[30]) if row[30] else []
        except Exception:
            kriteria_list = []

        return jsonify({
            "success": True,
            "data": {
                "triase_id": row[0],
                "kunjungan_id": row[1],
                "pasien_id": row[2],
                "kategori_triase": row[3] or "",
                "waktu_triase": row[4] or "",
                "cara_datang": row[5] or "",
                "kondisi_masuk": row[6] or "",
                "keluhan_utama": row[7] or "",
                "kesadaran_fisik_id": row[8],
                "kesadaran_nama": row[9] or "",
                "gcs_e": row[10],
                "gcs_v": row[11],
                "gcs_m": row[12],
                "td_sistolik": row[13],
                "td_diastolik": row[14],
                "nadi": row[15],
                "rr": row[16],
                "suhu": float(row[17]) if row[17] is not None else None,
                "spo2": row[18],
                "skala_nyeri": row[19],
                "is_trauma": bool(row[20]),
                "waktu_kejadian": row[21] or "",
                "mekanisme_trauma": row[22] or "",
                "riwayat_alergi": row[23] or "",
                "petugas_nama": row[24] or "",
                "updated_at": row[25] or "",
                "jenis_kasus": row[26] or "",
                "risiko_jatuh": row[27] or "",
                "jenis_kecelakaan": row[28] or "",
                "lokasi_kejadian": row[29] or "",
                "kriteria_triase": kriteria_list,
            }
        })
    finally:
        cur.close()
        conn.close()


@daftar_pasien_rd.route("/api/rawat_darurat/triase/upsert", methods=["POST"])
def upsert_triase_rd():
    if "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    ensure_triase_igd_table()
    d = request.get_json(silent=True) or {}
    kunjungan_id = d.get("kunjungan_id")
    kategori = (d.get("kategori_triase") or "").strip().upper()

    if not kunjungan_id:
        return jsonify({"success": False, "message": "kunjungan_id wajib diisi"}), 400
    if kategori not in ("MERAH", "KUNING", "HIJAU", "HITAM"):
        return jsonify({"success": False, "message": "Pilih kategori triase (Merah / Kuning / Hijau / Hitam)"}), 400

    def to_int(val):
        try:
            return int(val) if val not in (None, "") else None
        except (ValueError, TypeError):
            return None

    def to_float(val):
        try:
            return float(str(val).replace(",", ".")) if val not in (None, "") else None
        except (ValueError, TypeError):
            return None

    waktu_triase = d.get("waktu_triase") or None
    waktu_kejadian = d.get("waktu_kejadian") or None
    petugas_id = session.get("users_id") or session.get("user_id")
    petugas_nama = session.get("nama_lengkap") or session.get("username") or "Petugas IGD"

    import json as _json
    kriteria_raw = d.get("kriteria_triase") or []
    kriteria_json = _json.dumps(kriteria_raw if isinstance(kriteria_raw, list) else [])

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            INSERT INTO triase_igd_trx (
                kunjungan_id, pasien_id, kategori_triase, waktu_triase,
                cara_datang, kondisi_masuk, keluhan_utama,
                kesadaran_fisik_id, kesadaran_nama,
                gcs_e, gcs_v, gcs_m,
                td_sistolik, td_diastolik, nadi, rr, suhu, spo2, skala_nyeri,
                is_trauma, waktu_kejadian, mekanisme_trauma, riwayat_alergi,
                petugas_id, petugas_nama,
                jenis_kasus, risiko_jatuh, jenis_kecelakaan, lokasi_kejadian, kriteria_triase,
                updated_at
            ) VALUES (
                %s, %s, %s, %s,
                %s, %s, %s,
                %s, %s,
                %s, %s, %s,
                %s, %s, %s, %s, %s, %s, %s,
                %s, %s, %s, %s,
                %s, %s,
                %s, %s, %s, %s, %s,
                NOW()
            )
            ON CONFLICT (kunjungan_id) DO UPDATE SET
                pasien_id = COALESCE(EXCLUDED.pasien_id, triase_igd_trx.pasien_id),
                kategori_triase = EXCLUDED.kategori_triase,
                waktu_triase = EXCLUDED.waktu_triase,
                cara_datang = EXCLUDED.cara_datang,
                kondisi_masuk = EXCLUDED.kondisi_masuk,
                keluhan_utama = EXCLUDED.keluhan_utama,
                kesadaran_fisik_id = EXCLUDED.kesadaran_fisik_id,
                kesadaran_nama = EXCLUDED.kesadaran_nama,
                gcs_e = EXCLUDED.gcs_e,
                gcs_v = EXCLUDED.gcs_v,
                gcs_m = EXCLUDED.gcs_m,
                td_sistolik = EXCLUDED.td_sistolik,
                td_diastolik = EXCLUDED.td_diastolik,
                nadi = EXCLUDED.nadi,
                rr = EXCLUDED.rr,
                suhu = EXCLUDED.suhu,
                spo2 = EXCLUDED.spo2,
                skala_nyeri = EXCLUDED.skala_nyeri,
                is_trauma = EXCLUDED.is_trauma,
                waktu_kejadian = EXCLUDED.waktu_kejadian,
                mekanisme_trauma = EXCLUDED.mekanisme_trauma,
                riwayat_alergi = EXCLUDED.riwayat_alergi,
                petugas_id = EXCLUDED.petugas_id,
                petugas_nama = EXCLUDED.petugas_nama,
                jenis_kasus = EXCLUDED.jenis_kasus,
                risiko_jatuh = EXCLUDED.risiko_jatuh,
                jenis_kecelakaan = EXCLUDED.jenis_kecelakaan,
                lokasi_kejadian = EXCLUDED.lokasi_kejadian,
                kriteria_triase = EXCLUDED.kriteria_triase,
                updated_at = NOW()
            RETURNING triase_id
        """, (
            int(kunjungan_id),
            to_int(d.get("pasien_id")),
            kategori,
            waktu_triase,
            (d.get("cara_datang") or "").strip() or None,
            (d.get("kondisi_masuk") or "").strip() or None,
            (d.get("keluhan_utama") or "").strip() or None,
            to_int(d.get("kesadaran_fisik_id")),
            (d.get("kesadaran_nama") or "").strip() or None,
            to_int(d.get("gcs_e")),
            to_int(d.get("gcs_v")),
            to_int(d.get("gcs_m")),
            to_int(d.get("td_sistolik")),
            to_int(d.get("td_diastolik")),
            to_int(d.get("nadi")),
            to_int(d.get("rr")),
            to_float(d.get("suhu")),
            to_int(d.get("spo2")),
            to_int(d.get("skala_nyeri")),
            bool(d.get("is_trauma")),
            waktu_kejadian,
            (d.get("mekanisme_trauma") or "").strip() or None,
            (d.get("riwayat_alergi") or "").strip() or None,
            petugas_id,
            petugas_nama,
            (d.get("jenis_kasus") or "").strip() or None,
            (d.get("risiko_jatuh") or "").strip() or None,
            (d.get("jenis_kecelakaan") or "").strip() or None,
            (d.get("lokasi_kejadian") or "").strip() or None,
            kriteria_json,
        ))
        triase_id = cur.fetchone()[0]
        conn.commit()
        return jsonify({
            "success": True,
            "message": "Triase berhasil disimpan",
            "triase_id": triase_id,
            "kategori_triase": kategori,
        })
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "message": str(e)}), 500
    finally:
        cur.close()
        conn.close()


# =====================================================
# LEMBAR OBSERVASI EARLY WARNING SYSTEM (EWS) - RM. 051
# =====================================================
def compute_ews_scores(pernapasan=None, saturasi_oksigen=None, pemberian_oksigen=False,
                       td_sistolik=None, nadi=None, kesadaran_kode="A", suhu=None):
    # 1. Pernapasan
    sk_rr, band_rr = 0, None
    if pernapasan is not None and str(pernapasan) != "":
        rr = float(pernapasan)
        if rr >= 25:
            sk_rr, band_rr = 3, "ge25"
        elif 21 <= rr <= 24:
            sk_rr, band_rr = 2, "21_24"
        elif 12 <= rr <= 20:
            sk_rr, band_rr = 0, "12_20"
        elif 9 <= rr <= 11:
            sk_rr, band_rr = 1, "9_11"
        else:
            sk_rr, band_rr = 3, "le8"

    # 2. Saturasi Oksigen
    sk_spo2, band_spo2 = 0, None
    if saturasi_oksigen is not None and str(saturasi_oksigen) != "":
        sp = float(saturasi_oksigen)
        if sp >= 96:
            sk_spo2, band_spo2 = 0, "ge96"
        elif 94 <= sp <= 95:
            sk_spo2, band_spo2 = 1, "94_95"
        elif 92 <= sp <= 93:
            sk_spo2, band_spo2 = 2, "92_93"
        else:
            sk_spo2, band_spo2 = 3, "le91"

    # 3. Pemberian Oksigen
    o2_bool = bool(pemberian_oksigen)
    sk_o2 = 2 if o2_bool else 0

    # 4. Tekanan Darah Sistolik
    sk_td, band_td = 0, None
    if td_sistolik is not None and str(td_sistolik) != "":
        td = int(float(td_sistolik))
        if td >= 220:
            sk_td, band_td = 3, "ge220"
        elif 111 <= td <= 219:
            sk_td, band_td = 0, "111_219"
        elif 101 <= td <= 110:
            sk_td, band_td = 1, "101_110"
        elif 91 <= td <= 100:
            sk_td, band_td = 2, "91_100"
        else:
            sk_td, band_td = 3, "le90"

    # 5. Nadi
    sk_nadi, band_nadi = 0, None
    if nadi is not None and str(nadi) != "":
        nd = int(float(nadi))
        if nd >= 131:
            sk_nadi, band_nadi = 3, "ge131"
        elif 111 <= nd <= 130:
            sk_nadi, band_nadi = 2, "111_130"
        elif 91 <= nd <= 110:
            sk_nadi, band_nadi = 1, "91_110"
        elif 51 <= nd <= 90:
            sk_nadi, band_nadi = 0, "51_90"
        elif 41 <= nd <= 50:
            sk_nadi, band_nadi = 1, "41_50"
        else:
            sk_nadi, band_nadi = 3, "le40"

    # 6. Kesadaran (A | P, V, U)
    kes = (kesadaran_kode or "A").strip().upper()
    if kes not in ("A", "P", "V", "U"):
        kes = "A"
    sk_kes = 0 if kes == "A" else 3
    band_kes = "A" if kes == "A" else "PVU"

    # 7. Suhu
    sk_suhu, band_suhu = 0, None
    if suhu is not None and str(suhu) != "":
        sh = float(suhu)
        if sh >= 39.1:
            sk_suhu, band_suhu = 2, "ge391"
        elif 38.1 <= sh <= 39.0:
            sk_suhu, band_suhu = 1, "381_390"
        elif 36.1 <= sh <= 38.0:
            sk_suhu, band_suhu = 0, "361_380"
        elif 35.1 <= sh <= 36.0:
            sk_suhu, band_suhu = 1, "351_360"
        else:
            sk_suhu, band_suhu = 3, "le35"

    total = sk_rr + sk_spo2 + sk_o2 + sk_td + sk_nadi + sk_kes + sk_suhu
    return {
        "skor_pernapasan": sk_rr,
        "skor_saturasi": sk_spo2,
        "skor_oksigen": sk_o2,
        "skor_td_sistolik": sk_td,
        "skor_nadi": sk_nadi,
        "skor_kesadaran": sk_kes,
        "skor_suhu": sk_suhu,
        "total_score": total,
        "kesadaran_kode": kes,
        "band_rr": band_rr,
        "band_spo2": band_spo2,
        "band_td": band_td,
        "band_nadi": band_nadi,
        "band_kesadaran": band_kes,
        "band_suhu": band_suhu,
    }


def fetch_ews_context(kunjungan_id):
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT
                k.kunjungan_id,
                k.pasien_id,
                k.ruangan_id,
                k.dokter_id,
                p.no_rm,
                p.nama_lengkap,
                TO_CHAR(p.tanggal_lahir, 'DD-MM-YYYY') AS tgl_lahir,
                COALESCE(p.jenis_kelamin, '') AS jk,
                COALESCE(k.umur, '') AS umur,
                COALESCE(r.ruangan_nama, 'RAWAT DARURAT') AS ruangan_nama,
                TRIM(COALESCE(d.gelar_depan || ' ', '') || COALESCE(d.nama_dokter, '') || COALESCE(' ' || d.gelar_belakang, '')) AS dokter_nama
            FROM kunjungan_trx k
            JOIN pasien_mst p ON p.pasien_id = k.pasien_id
            LEFT JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
            LEFT JOIN dokter_mst d ON d.dokter_id = k.dokter_id
            WHERE k.kunjungan_id = %s
        """, (kunjungan_id,))
        row = cur.fetchone()
        if not row:
            return None

        jk_raw = (row[7] or "").strip().upper()
        jk_code = "L" if jk_raw.startswith("L") else ("P" if jk_raw.startswith("P") else "")
        tgl_umur = f"{row[6] or '-'} / {row[8]}" if row[8] else (row[6] or "-")

        pasien = {
            "kunjungan_id": row[0],
            "pasien_id": row[1],
            "ruangan_id": row[2],
            "dokter_id": row[3],
            "no_rm": row[4] or "-",
            "nama_lengkap": row[5] or "-",
            "tanggal_lahir": tgl_umur,
            "jk_code": jk_code,
            "ruangan_nama": row[9] or "RAWAT DARURAT",
            "nama_dokter": row[10] or "",
        }

        cur.execute("""
            SELECT ews_trx_id, tanggal_mulai, catatan_dokter
            FROM ews_observasi_trx
            WHERE kunjungan_id = %s AND status = TRUE
            ORDER BY ews_trx_id DESC LIMIT 1
        """, (kunjungan_id,))
        hrow = cur.fetchone()
        header = None
        details = []
        if hrow:
            header = {
                "ews_trx_id": hrow[0],
                "tanggal_mulai": hrow[1].strftime("%Y-%m-%d") if hrow[1] else None,
                "catatan_dokter": hrow[2] or "",
            }
            cur.execute("""
                SELECT
                    ews_detail_id, waktu_observasi, is_pengkajian_awal,
                    pernapasan, skor_pernapasan,
                    saturasi_oksigen, skor_saturasi,
                    pemberian_oksigen, skor_oksigen,
                    td_sistolik, skor_td_sistolik,
                    nadi, skor_nadi,
                    kesadaran_kode, skor_kesadaran,
                    suhu, skor_suhu,
                    total_score
                FROM ews_observasi_detail
                WHERE ews_trx_id = %s
                ORDER BY is_pengkajian_awal DESC, waktu_observasi ASC, ews_detail_id ASC
            """, (hrow[0],))
            for d in cur.fetchall():
                sc = compute_ews_scores(
                    pernapasan=d[3],
                    saturasi_oksigen=d[5],
                    pemberian_oksigen=d[7],
                    td_sistolik=d[9],
                    nadi=d[11],
                    kesadaran_kode=d[13],
                    suhu=d[15],
                )
                dt_val = d[1]
                details.append({
                    "ews_detail_id": d[0],
                    "waktu_observasi": dt_val.strftime("%Y-%m-%d %H:%M") if dt_val else "",
                    "tgl_short": dt_val.strftime("%d/%m") if dt_val else "",
                    "jam_short": dt_val.strftime("%H:%M") if dt_val else "",
                    "is_pengkajian_awal": bool(d[2]),
                    "pernapasan": int(d[3]) if d[3] is not None and float(d[3]).is_integer() else (float(d[3]) if d[3] is not None else None),
                    "skor_pernapasan": int(d[4]),
                    "saturasi_oksigen": int(d[5]) if d[5] is not None and float(d[5]).is_integer() else (float(d[5]) if d[5] is not None else None),
                    "skor_saturasi": int(d[6]),
                    "pemberian_oksigen": bool(d[7]),
                    "skor_oksigen": int(d[8]),
                    "td_sistolik": int(d[9]) if d[9] is not None else None,
                    "skor_td_sistolik": int(d[10]),
                    "nadi": int(d[11]) if d[11] is not None else None,
                    "skor_nadi": int(d[12]),
                    "kesadaran_kode": d[13] or "A",
                    "skor_kesadaran": int(d[14]),
                    "suhu": float(d[15]) if d[15] is not None else None,
                    "skor_suhu": int(d[16]),
                    "total_score": int(d[17]),
                    "band_rr": sc["band_rr"],
                    "band_spo2": sc["band_spo2"],
                    "band_td": sc["band_td"],
                    "band_nadi": sc["band_nadi"],
                    "band_kesadaran": sc["band_kesadaran"],
                    "band_suhu": sc["band_suhu"],
                })

        return {"pasien": pasien, "header": header, "details": details}
    finally:
        cur.close()
        conn.close()


@daftar_pasien_rd.route("/api/rawat_darurat/ews/<int:kunjungan_id>", methods=["GET"])
def get_ews_observasi(kunjungan_id):
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401
    ctx = fetch_ews_context(kunjungan_id)
    if not ctx:
        return jsonify({"success": False, "message": "Data kunjungan tidak ditemukan"}), 404
    return jsonify({"success": True, **ctx})


@daftar_pasien_rd.route("/api/rawat_darurat/ews/<int:kunjungan_id>/latest-ttv", methods=["GET"])
def get_ews_latest_ttv(kunjungan_id):
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401
    conn = get_db()
    cur = conn.cursor()
    try:
        # Prioritas 1: CPPT/SOAP terbaru
        cur.execute("""
            SELECT sf.rr, sf.saturasi, sf.td_sistolik, sf.nadi, sf.suhu,
                   sf.gcs_e, sf.gcs_v, sf.gcs_m, kf.nama_kesadaran
            FROM soap_fisik_trx sf
            JOIN soap_trx s ON s.soap_id = sf.soap_id
            LEFT JOIN kesadaran_fisik_mst kf ON kf.kesadaran_fisik_id = sf.kesadaran_fisik_id
            WHERE s.kunjungan_id = %s
            ORDER BY s.tanggal_soap DESC, s.soap_id DESC LIMIT 1
        """, (kunjungan_id,))
        r = cur.fetchone()
        sumber = "CPPT/SOAP"

        if not r:
            # Prioritas 2: Asesmen Awal
            cur.execute("""
                SELECT rr, spo2, td_sistolik, nadi, suhu, NULL, NULL, NULL, kesadaran
                FROM asesmen_awal_rj_trx
                WHERE kunjungan_id = %s
                ORDER BY asesmen_id DESC LIMIT 1
            """, (kunjungan_id,))
            r = cur.fetchone()
            sumber = "Asesmen Awal"

        if not r:
            # Prioritas 3: Triase IGD
            cur.execute("""
                SELECT rr, spo2, td_sistolik, nadi, suhu, gcs_e, gcs_v, gcs_m, kesadaran_nama
                FROM triase_igd_trx
                WHERE kunjungan_id = %s
                ORDER BY triase_id DESC LIMIT 1
            """, (kunjungan_id,))
            r = cur.fetchone()
            sumber = "Triase IGD"

        if not r:
            return jsonify({"success": False, "message": "Belum ada data TTV di Triase, Asesmen Awal, maupun CPPT"}), 404

        kes_str = (r[8] or "").lower()
        kes_kode = "A"
        if "koma" in kes_str or "unresponsive" in kes_str:
            kes_kode = "U"
        elif "sopor" in kes_str or "pain" in kes_str:
            kes_kode = "P"
        elif "somnolen" in kes_str or "apatis" in kes_str or "voice" in kes_str or "delirium" in kes_str:
            kes_kode = "V"
        elif r[5] is not None and r[6] is not None and r[7] is not None:
            gcs_tot = int(r[5]) + int(r[6]) + int(r[7])
            if gcs_tot <= 8:
                kes_kode = "U"
            elif gcs_tot <= 11:
                kes_kode = "P"
            elif gcs_tot <= 14:
                kes_kode = "V"

        return jsonify({
            "success": True,
            "sumber": sumber,
            "ttv": {
                "pernapasan": float(r[0]) if r[0] is not None else "",
                "saturasi_oksigen": float(r[1]) if r[1] is not None else "",
                "td_sistolik": int(r[2]) if r[2] is not None else "",
                "nadi": int(r[3]) if r[3] is not None else "",
                "suhu": float(r[4]) if r[4] is not None else "",
                "kesadaran_kode": kes_kode,
            }
        })
    finally:
        cur.close()
        conn.close()


@daftar_pasien_rd.route("/api/rawat_darurat/ews/add", methods=["POST"])
def add_ews_observasi():
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    data = request.get_json(silent=True) or {}
    kunjungan_id = data.get("kunjungan_id")
    if not kunjungan_id:
        return jsonify({"success": False, "message": "kunjungan_id wajib diisi"}), 400

    rr = data.get("pernapasan")
    spo2 = data.get("saturasi_oksigen")
    o2 = bool(data.get("pemberian_oksigen"))
    td = data.get("td_sistolik")
    nadi = data.get("nadi")
    kes = data.get("kesadaran_kode") or "A"
    suhu = data.get("suhu")
    waktu_obs = data.get("waktu_observasi") or datetime.now().strftime("%Y-%m-%d %H:%M")
    is_awal = bool(data.get("is_pengkajian_awal"))

    if any(v in (None, "") for v in (rr, spo2, td, nadi, suhu)):
        return jsonify({"success": False, "message": "Pernapasan, SpO2, TD Sistolik, Nadi, dan Suhu wajib diisi"}), 400

    scores = compute_ews_scores(
        pernapasan=rr,
        saturasi_oksigen=spo2,
        pemberian_oksigen=o2,
        td_sistolik=td,
        nadi=nadi,
        kesadaran_kode=kes,
        suhu=suhu,
    )

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT pasien_id, ruangan_id, dokter_id
            FROM kunjungan_trx WHERE kunjungan_id = %s
        """, (int(kunjungan_id),))
        krow = cur.fetchone()
        if not krow:
            return jsonify({"success": False, "message": "Kunjungan tidak ditemukan"}), 404

        cur.execute("""
            SELECT ews_trx_id FROM ews_observasi_trx
            WHERE kunjungan_id = %s AND status = TRUE
            ORDER BY ews_trx_id DESC LIMIT 1
        """, (int(kunjungan_id),))
        hrow = cur.fetchone()
        if hrow:
            ews_trx_id = hrow[0]
            cur.execute("UPDATE ews_observasi_trx SET updated_at = NOW() WHERE ews_trx_id = %s", (ews_trx_id,))
        else:
            cur.execute("""
                INSERT INTO ews_observasi_trx (
                    kunjungan_id, pasien_id, ruangan_id, dokter_pemeriksa_id,
                    tanggal_mulai, status, created_at
                ) VALUES (%s, %s, %s, %s, CURRENT_DATE, TRUE, NOW())
                RETURNING ews_trx_id
            """, (int(kunjungan_id), krow[0], krow[1], krow[2]))
            ews_trx_id = cur.fetchone()[0]

        petugas_id = session.get("users_id") or session.get("user_id")
        cur.execute("""
            INSERT INTO ews_observasi_detail (
                ews_trx_id, waktu_observasi, is_pengkajian_awal,
                pernapasan, skor_pernapasan,
                saturasi_oksigen, skor_saturasi,
                pemberian_oksigen, skor_oksigen,
                td_sistolik, skor_td_sistolik,
                nadi, skor_nadi,
                kesadaran_kode, skor_kesadaran,
                suhu, skor_suhu,
                total_score, petugas_id, created_at
            ) VALUES (
                %s, %s, %s,
                %s, %s,
                %s, %s,
                %s, %s,
                %s, %s,
                %s, %s,
                %s, %s,
                %s, %s,
                %s, %s, NOW()
            )
            RETURNING ews_detail_id
        """, (
            ews_trx_id, waktu_obs, is_awal,
            float(rr), scores["skor_pernapasan"],
            float(spo2), scores["skor_saturasi"],
            o2, scores["skor_oksigen"],
            int(float(td)), scores["skor_td_sistolik"],
            int(float(nadi)), scores["skor_nadi"],
            scores["kesadaran_kode"], scores["skor_kesadaran"],
            float(suhu), scores["skor_suhu"],
            scores["total_score"], petugas_id
        ))
        detail_id = cur.fetchone()[0]
        conn.commit()
        return jsonify({
            "success": True,
            "ews_trx_id": ews_trx_id,
            "ews_detail_id": detail_id,
            "scores": scores,
        })
    except Exception as e:
        conn.rollback()
        print("[ERROR ADD EWS]", e)
        return jsonify({"success": False, "message": "Gagal menyimpan observasi EWS"}), 500
    finally:
        cur.close()
        conn.close()


@daftar_pasien_rd.route("/api/rawat_darurat/ews/detail/<int:ews_detail_id>", methods=["DELETE"])
def delete_ews_detail(ews_detail_id):
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("DELETE FROM ews_observasi_detail WHERE ews_detail_id = %s", (ews_detail_id,))
        conn.commit()
        return jsonify({"success": True})
    except Exception as e:
        conn.rollback()
        print("[ERROR DELETE EWS]", e)
        return jsonify({"success": False, "message": "Gagal menghapus observasi EWS"}), 500
    finally:
        cur.close()
        conn.close()