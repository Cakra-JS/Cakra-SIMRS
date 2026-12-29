from flask import Blueprint, jsonify, request, session
from extensions.db import get_db

batal_periksa_bp = Blueprint("batal_periksa_bp", __name__)


def _check_batal_periksa_eligibility(cur, kunjungan_id):
    """
    Cek apakah kunjungan boleh dibatalkan:
    - Tidak boleh jika sudah LUNAS atau sudah dibatalkan sebelumnya
    - Tidak boleh jika ada inputan Obat (eresep_trx), Lab (lab_order_trx), atau Radiologi (radiologi_order_trx)
    """
    cur.execute("""
        SELECT k.kunjungan_id, k.pasien_id, k.status_antrian, k.batal_periksa_id,
               p.no_rm, p.nama_lengkap, k.nomor_kunjungan
        FROM kunjungan_trx k
        JOIN pasien_mst p ON p.pasien_id = k.pasien_id
        WHERE k.kunjungan_id = %s
    """, (kunjungan_id,))
    visit = cur.fetchone()
    if not visit:
        return None

    _, pasien_id, status_antrian, batal_id, no_rm, nama_lengkap, nomor_kunjungan = visit

    cur.execute("""
        SELECT COUNT(*) FROM eresep_trx e
        LEFT JOIN soap_trx s ON s.soap_id = e.soap_id
        WHERE e.kunjungan_id = %s OR s.kunjungan_id = %s
    """, (kunjungan_id, kunjungan_id))
    obat_count = cur.fetchone()[0]

    cur.execute("""
        SELECT COUNT(*) FROM lab_order_trx l
        LEFT JOIN soap_trx s ON s.soap_id = l.soap_id
        WHERE l.kunjungan_id = %s OR s.kunjungan_id = %s
    """, (kunjungan_id, kunjungan_id))
    lab_count = cur.fetchone()[0]

    cur.execute("""
        SELECT COUNT(*) FROM radiologi_order_trx r
        LEFT JOIN soap_trx s ON s.soap_id = r.soap_id
        WHERE r.kunjungan_id = %s OR s.kunjungan_id = %s
    """, (kunjungan_id, kunjungan_id))
    rad_count = cur.fetchone()[0]

    blocked_reasons = []
    if batal_id is not None:
        blocked_reasons.append("Kunjungan ini sudah berstatus Batal Periksa.")
    if (status_antrian or "").strip().upper() == "LUNAS":
        blocked_reasons.append("Transaksi pasien sudah LUNAS.")
    if obat_count > 0:
        blocked_reasons.append(f"Sudah ada inputan Obat / E-Resep ({obat_count} data).")
    if lab_count > 0:
        blocked_reasons.append(f"Sudah ada inputan Laboratorium ({lab_count} data).")
    if rad_count > 0:
        blocked_reasons.append(f"Sudah ada inputan Radiologi ({rad_count} data).")

    batal_detail = None
    if batal_id is not None:
        cur.execute("""
            SELECT alasan, approver_nama, approver_jabatan, TO_CHAR(created_at, 'YYYY-MM-DD HH24:MI')
            FROM batal_periksa_trx
            WHERE batal_periksa_id = %s
        """, (batal_id,))
        bd = cur.fetchone()
        if bd:
            batal_detail = {
                "alasan": bd[0],
                "approver_nama": bd[1],
                "approver_jabatan": bd[2],
                "created_at": bd[3],
            }

    return {
        "kunjungan_id": kunjungan_id,
        "pasien_id": pasien_id,
        "no_rm": no_rm,
        "nama_lengkap": nama_lengkap,
        "nomor_kunjungan": nomor_kunjungan,
        "status_antrian": status_antrian,
        "obat_count": obat_count,
        "lab_count": lab_count,
        "rad_count": rad_count,
        "allowed": len(blocked_reasons) == 0,
        "blocked_reasons": blocked_reasons,
        "batal_detail": batal_detail,
    }


@batal_periksa_bp.route("/api/klinik/batal-periksa/managers", methods=["GET"])
def get_batal_periksa_managers():
    """Ambil daftar pegawai aktif dengan jabatan Manager untuk approval Batal Periksa."""
    if "role_id" not in session and "users_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT p.pegawai_id, p.nama_lengkap, p.nip, j.nama_jabatan
            FROM pegawai_mst p
            JOIN jabatan_mst j ON j.jabatan_id = p.jabatan_id
            WHERE LOWER(COALESCE(p.status, '')) IN ('true', 'aktif', '1')
              AND (j.jabatan_id = 11 OR LOWER(j.nama_jabatan) = 'manager')
            ORDER BY p.nama_lengkap ASC
        """)
        rows = cur.fetchall()
        return jsonify({
            "success": True,
            "data": [
                {
                    "pegawai_id": r[0],
                    "nama_lengkap": r[1],
                    "nip": r[2] or "",
                    "nama_jabatan": r[3] or "Manager"
                }
                for r in rows
            ]
        })
    finally:
        cur.close()
        conn.close()


@batal_periksa_bp.route("/api/klinik/batal-periksa/cek/<int:kunjungan_id>", methods=["GET"])
def cek_batal_periksa(kunjungan_id):
    """Cek kelayakan pembatalan pemeriksaan (tidak boleh ada obat, lab, atau radiologi)."""
    if "role_id" not in session and "users_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()
    try:
        info = _check_batal_periksa_eligibility(cur, kunjungan_id)
        if not info:
            return jsonify({"success": False, "message": "Data kunjungan tidak ditemukan"}), 404
        return jsonify({"success": True, **info})
    finally:
        cur.close()
        conn.close()


@batal_periksa_bp.route("/api/klinik/batal-periksa/submit", methods=["POST"])
def submit_batal_periksa():
    """Simpan pembatalan pemeriksaan dengan alasan dan approval atasan (jabatan Manager)."""
    if "role_id" not in session and "users_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    data = request.get_json() or {}
    kunjungan_id = data.get("kunjungan_id")
    alasan = (data.get("alasan") or "").strip()
    approver_pegawai_id = data.get("approver_pegawai_id")

    if not kunjungan_id:
        return jsonify({"success": False, "message": "kunjungan_id tidak valid"}), 400
    if not alasan:
        return jsonify({"success": False, "message": "Alasan batal periksa wajib diisi"}), 400
    if not approver_pegawai_id:
        return jsonify({"success": False, "message": "Approval atasan (Manager) wajib dipilih"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        info = _check_batal_periksa_eligibility(cur, kunjungan_id)
        if not info:
            return jsonify({"success": False, "message": "Data kunjungan tidak ditemukan"}), 404
        if not info["allowed"]:
            return jsonify({
                "success": False,
                "message": "Batal periksa ditolak: " + " ".join(info["blocked_reasons"])
            }), 400

        # Validasi pegawai adalah Manager aktif
        cur.execute("""
            SELECT p.pegawai_id, p.nama_lengkap, j.nama_jabatan
            FROM pegawai_mst p
            JOIN jabatan_mst j ON j.jabatan_id = p.jabatan_id
            WHERE p.pegawai_id = %s
              AND LOWER(COALESCE(p.status, '')) IN ('true', 'aktif', '1')
              AND (j.jabatan_id = 11 OR LOWER(j.nama_jabatan) = 'manager')
        """, (approver_pegawai_id,))
        mgr = cur.fetchone()
        if not mgr:
            return jsonify({
                "success": False,
                "message": "Atasan yang dipilih harus pegawai aktif dengan jabatan Manager"
            }), 400

        users_id = session.get("users_id")
        cur.execute("""
            INSERT INTO batal_periksa_trx (
                kunjungan_id, pasien_id, alasan,
                approver_pegawai_id, approver_nama, approver_jabatan, created_by
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            RETURNING batal_periksa_id
        """, (kunjungan_id, info["pasien_id"], alasan, mgr[0], mgr[1], mgr[2], users_id))
        batal_id = cur.fetchone()[0]

        cur.execute("""
            UPDATE kunjungan_trx
            SET batal_periksa_id = %s,
                status_antrian = 'BATAL PERIKSA',
                status_kunjungan = 'BATAL',
                updated_at = NOW()
            WHERE kunjungan_id = %s
            RETURNING kunjungan_inap_id
        """, (batal_id, kunjungan_id))
        k_row = cur.fetchone()
        kunjungan_inap_id = k_row[0] if k_row else None

        # Jika pembatalan Rawat Inap, bebaskan bed aktif dan tutup penempatan kamar
        if kunjungan_inap_id:
            cur.execute("""
                UPDATE bed_mst b
                SET status_bed = 'TERSEDIA',
                    updated_at = NOW()
                FROM kunjungan_inap_kamar_trx kk
                WHERE kk.bed_id = b.bed_id
                  AND kk.kunjungan_inap_id = %s
                  AND kk.tanggal_keluar IS NULL
            """, (kunjungan_inap_id,))
            cur.execute("""
                UPDATE kunjungan_inap_kamar_trx
                SET tanggal_keluar = NOW(),
                    keterangan = COALESCE(NULLIF(keterangan, '') || ' | ', '') || 'Batal Rawat Inap'
                WHERE kunjungan_inap_id = %s
                  AND tanggal_keluar IS NULL
            """, (kunjungan_inap_id,))

        conn.commit()
        return jsonify({
            "success": True,
            "batal_periksa_id": batal_id,
            "message": "Pemeriksaan berhasil dibatalkan"
        })
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "message": f"Gagal membatalkan pemeriksaan: {str(e)}"}), 500
    finally:
        cur.close()
        conn.close()



@batal_periksa_bp.route("/api/klinik/batal-periksa/list", methods=["GET"])
def list_pasien_batal_periksa():
    """Ambil daftar pasien yang dibatalkan pemeriksaannya beserta alasan dan approval atasan."""
    if "role_id" not in session and "users_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    start_date = (request.args.get("start_date") or "").strip()
    end_date = (request.args.get("end_date") or "").strip()
    search = (request.args.get("search") or "").strip()

    conn = get_db()
    cur = conn.cursor()
    try:
        query = """
            SELECT
                bp.batal_periksa_id,
                TO_CHAR(bp.created_at, 'YYYY-MM-DD HH24:MI') AS tanggal_batal,
                TO_CHAR(k.tanggal_kunjungan, 'YYYY-MM-DD HH24:MI') AS tanggal_kunjungan,
                k.nomor_kunjungan,
                p.no_rm,
                p.nama_lengkap,
                COALESCE(r.ruangan_nama, '-') AS ruangan_nama,
                TRIM(COALESCE(d.gelar_depan || ' ', '') || COALESCE(d.nama_dokter, '') || COALESCE(' ' || d.gelar_belakang, '')) AS nama_dokter,
                bp.alasan,
                bp.approver_nama,
                bp.approver_jabatan,
                COALESCE(u.username, '-') AS petugas_input
            FROM batal_periksa_trx bp
            JOIN kunjungan_trx k ON k.kunjungan_id = bp.kunjungan_id
            JOIN pasien_mst p ON p.pasien_id = bp.pasien_id
            LEFT JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
            LEFT JOIN dokter_mst d ON d.dokter_id = k.dokter_id
            LEFT JOIN users_mst u ON u.users_id = bp.created_by
            WHERE 1=1
        """
        params = []
        if start_date:
            query += " AND DATE(bp.created_at) >= %s"
            params.append(start_date)
        if end_date:
            query += " AND DATE(bp.created_at) <= %s"
            params.append(end_date)
        if search:
            like = f"%{search}%"
            query += " AND (p.no_rm ILIKE %s OR p.nama_lengkap ILIKE %s OR k.nomor_kunjungan ILIKE %s OR bp.alasan ILIKE %s)"
            params.extend([like, like, like, like])

        query += " ORDER BY bp.created_at DESC"
        cur.execute(query, tuple(params))
        rows = cur.fetchall()
        return jsonify({
            "success": True,
            "data": [
                {
                    "batal_periksa_id": r[0],
                    "tanggal_batal": r[1] or "-",
                    "tanggal_kunjungan": r[2] or "-",
                    "nomor_kunjungan": r[3] or "-",
                    "no_rm": r[4] or "-",
                    "nama_lengkap": r[5] or "-",
                    "ruangan_nama": r[6] or "-",
                    "nama_dokter": r[7] or "-",
                    "alasan": r[8] or "-",
                    "approver_nama": r[9] or "-",
                    "approver_jabatan": r[10] or "Manager",
                    "petugas_input": r[11] or "-"
                }
                for r in rows
            ]
        })
    finally:
        cur.close()
        conn.close()
