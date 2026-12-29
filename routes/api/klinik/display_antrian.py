from flask import Blueprint, jsonify, request
from extensions.db import get_db

display_antrian_api = Blueprint("display_antrian_api", __name__)


# ============================
# GET ANTRIAN DIPANGGIL (DISPLAY TV) — SINGLE ROOM
# ============================
@display_antrian_api.route("/api/klinik/display/antrian", methods=["GET"])
def get_antrian_dipanggil():
    ruangan_id = request.args.get("ruangan", "")

    conn = get_db()
    cur = conn.cursor()

    query = """
        SELECT 
            k.nomor_antrian,
            p.nama_lengkap,
            p.no_rm,
            r.ruangan_nama,
            TRIM(COALESCE(d.gelar_depan || ' ', '') || d.nama_dokter || COALESCE(' ' || d.gelar_belakang, '')) AS nama_dokter,
            k.updated_at,
            k.status_antrian
        FROM kunjungan_trx k
        JOIN pasien_mst p ON p.pasien_id = k.pasien_id
        JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
        JOIN dokter_mst d ON d.dokter_id = k.dokter_id
        WHERE k.status_antrian = 'DIPANGGIL'
    """

    params = []
    if ruangan_id:
        query += " AND k.ruangan_id = %s"
        params.append(ruangan_id)

    query += " ORDER BY k.updated_at DESC LIMIT 1"

    cur.execute(query, tuple(params))
    row = cur.fetchone()

    cur.close()
    conn.close()

    if row:
        return jsonify({
            "success": True,
            "nomor_antrian": row[0],
            "nama": row[1],
            "no_rm": row[2],
            "ruangan": row[3],
            "nama_dokter": row[4],
            "last_call_at": str(row[5]),
            "status": row[6]
        })

    return jsonify({"success": False})


# ==================================
# GET LIST ANTRIAN YANG MENUNGGU
# ==================================
@display_antrian_api.route("/api/klinik/display/antrian/list", methods=["GET"])
def get_list_antrian():
    ruangan_id = request.args.get("ruangan", "")

    conn = get_db()
    cur = conn.cursor()

    query = """
        SELECT 
            k.nomor_antrian,
            p.nama_lengkap,
            k.status_antrian,
            r.ruangan_nama,
            p.no_rm,
            k.tanggal_kunjungan
        FROM kunjungan_trx k
        JOIN pasien_mst p ON p.pasien_id = k.pasien_id
        JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
        WHERE k.status_antrian <> 'SELESAI'
        AND k.instalasi_id  = 1
        AND DATE(k.tanggal_kunjungan) = CURRENT_DATE
    """

    params = []
    if ruangan_id:
        query += " AND k.ruangan_id = %s"
        params.append(ruangan_id)

    query += " ORDER BY k.nomor_antrian ASC"

    cur.execute(query, tuple(params))
    rows = cur.fetchall()

    cur.close()
    conn.close()

    return jsonify([
        {
            "nomor_antrian": r[0],
            "nama": r[1],
            "status": r[2],
            "ruangan": r[3],
            "no_rm": r[4],
            "tanggal": str(r[5])
        }
        for r in rows
    ])


# ============================================
# GET SEMUA RUANGAN AKTIF HARI INI (RAWAT JALAN)
# ============================================
@display_antrian_api.route("/api/klinik/display/ruangan", methods=["GET"])
def get_ruangan_aktif():
    """Return daftar semua poliklinik aktif (instalasi_id = 1)."""
    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT ruangan_id, ruangan_nama
        FROM ruangan_mst
        WHERE instalasi_id = 1
        AND status = TRUE
        ORDER BY ruangan_nama ASC
    """)
    rows = cur.fetchall()

    cur.close()
    conn.close()

    return jsonify([
        {"ruangan_id": r[0], "ruangan_nama": r[1]}
        for r in rows
    ])


# ============================================
# GET DASHBOARD ANTRIAN SEMUA POLIKLINIK
# ============================================
@display_antrian_api.route("/api/klinik/display/antrian/dashboard", methods=["GET"])
def get_dashboard_antrian():
    """
    Return data antrian per ruangan untuk display TV multi-poliklinik.
    Menampilkan seluruh poliklinik aktif (instalasi_id = 1, status = TRUE).
    """
    conn = get_db()
    cur = conn.cursor()

    # 1) Ambil semua poliklinik aktif (Rawat Jalan)
    cur.execute("""
        SELECT ruangan_id, ruangan_nama
        FROM ruangan_mst
        WHERE instalasi_id = 1
        AND status = TRUE
        ORDER BY ruangan_nama ASC
    """)
    ruangan_rows = cur.fetchall()

    result = []

    for ruangan_id, ruangan_nama in ruangan_rows:
        # 2) Pasien yang sedang dipanggil di ruangan ini
        cur.execute("""
            SELECT 
                k.nomor_antrian,
                p.nama_lengkap,
                p.no_rm,
                TRIM(COALESCE(d.gelar_depan || ' ', '') || d.nama_dokter || COALESCE(' ' || d.gelar_belakang, '')) AS nama_dokter,
                k.updated_at,
                k.status_antrian
            FROM kunjungan_trx k
            JOIN pasien_mst p ON p.pasien_id = k.pasien_id
            JOIN dokter_mst d ON d.dokter_id = k.dokter_id
            WHERE k.ruangan_id = %s
            AND k.status_antrian = 'DIPANGGIL'
            AND k.instalasi_id = 1
            AND DATE(k.tanggal_kunjungan) = CURRENT_DATE
            ORDER BY k.updated_at DESC
            LIMIT 1
        """, (ruangan_id,))
        dipanggil_row = cur.fetchone()

        dipanggil = None
        if dipanggil_row:
            dipanggil = {
                "nomor_antrian": dipanggil_row[0],
                "nama": dipanggil_row[1],
                "no_rm": dipanggil_row[2],
                "nama_dokter": dipanggil_row[3],
                "last_call_at": str(dipanggil_row[4]),
                "status": dipanggil_row[5]
            }

        # 3) Hitung statistik
        cur.execute("""
            SELECT
                COUNT(*) FILTER (WHERE k.status_antrian = 'MENUNGGU') AS menunggu,
                COUNT(*) FILTER (WHERE k.status_antrian = 'DILAYANI') AS dilayani,
                COUNT(*) FILTER (WHERE k.status_antrian = 'SELESAI') AS selesai,
                COUNT(*) FILTER (WHERE k.status_antrian = 'DIPANGGIL') AS dipanggil_count,
                COUNT(*) AS total
            FROM kunjungan_trx k
            WHERE k.ruangan_id = %s
            AND k.instalasi_id = 1
            AND DATE(k.tanggal_kunjungan) = CURRENT_DATE
        """, (ruangan_id,))
        stat = cur.fetchone()

        # 4) Ambil nama dokter yang praktek di ruangan ini hari ini
        cur.execute("""
            SELECT DISTINCT
                TRIM(COALESCE(d.gelar_depan || ' ', '') || d.nama_dokter || COALESCE(' ' || d.gelar_belakang, '')) AS nama_dokter
            FROM kunjungan_trx k
            JOIN dokter_mst d ON d.dokter_id = k.dokter_id
            WHERE k.ruangan_id = %s
            AND k.instalasi_id = 1
            AND DATE(k.tanggal_kunjungan) = CURRENT_DATE
            ORDER BY nama_dokter ASC
        """, (ruangan_id,))
        dokter_rows = cur.fetchall()
        dokter_list = [dr[0] for dr in dokter_rows]

        # 5) Daftar antrian menunggu di ruangan ini
        cur.execute("""
            SELECT 
                k.nomor_antrian,
                p.nama_lengkap,
                k.status_antrian,
                p.no_rm
            FROM kunjungan_trx k
            JOIN pasien_mst p ON p.pasien_id = k.pasien_id
            WHERE k.ruangan_id = %s
            AND k.instalasi_id = 1
            AND DATE(k.tanggal_kunjungan) = CURRENT_DATE
            AND k.status_antrian NOT IN ('SELESAI')
            ORDER BY k.nomor_antrian ASC
        """, (ruangan_id,))
        waiting_rows = cur.fetchall()

        waiting_list = [
            {
                "nomor_antrian": w[0],
                "nama": w[1],
                "status": w[2],
                "no_rm": w[3]
            }
            for w in waiting_rows
        ]

        result.append({
            "ruangan_id": ruangan_id,
            "ruangan_nama": ruangan_nama,
            "dokter_list": dokter_list,
            "dipanggil": dipanggil,
            "menunggu": stat[0] if stat else 0,
            "dilayani": stat[1] if stat else 0,
            "selesai": stat[2] if stat else 0,
            "dipanggil_count": stat[3] if stat else 0,
            "total": stat[4] if stat else 0,
            "waiting_list": waiting_list
        })

    cur.close()
    conn.close()

    return jsonify({"success": True, "data": result})
