from flask import Blueprint, jsonify, request, session
from extensions.db import get_db

inform_consent_bp = Blueprint("inform_consent_bp", __name__)

INFO_FIELDS = [
    ("info_diagnosa", "cek_diagnosa"),
    ("info_dasar_diagnosa", "cek_dasar_diagnosa"),
    ("info_tindakan", "cek_tindakan"),
    ("info_indikasi", "cek_indikasi"),
    ("info_tata_cara", "cek_tata_cara"),
    ("info_tujuan", "cek_tujuan"),
    ("info_risiko", "cek_risiko"),
    ("info_komplikasi", "cek_komplikasi"),
    ("info_prognosis", "cek_prognosis"),
    ("info_alternatif", "cek_alternatif"),
    ("info_lain_lain", "cek_lain_lain"),
]

CONSENT_COLUMNS = [
    "dpjp",
    "pemberi_informasi",
    "penerima_informasi",
    *[col for pair in INFO_FIELDS for col in pair],
    "ttd_info_dokter",
    "ttd_info_pasien",
    "penyetuju_nama",
    "penyetuju_umur",
    "penyetuju_jk",
    "penyetuju_alamat",
    "persetujuan_tindakan",
    "terhadap_hubungan",
    "pasien_tindakan_nama",
    "pasien_tindakan_umur",
    "pasien_tindakan_jk",
    "pasien_tindakan_alamat",
    "tanggal_persetujuan",
    "pukul_persetujuan",
    "nama_dokter_ttd",
    "ttd_dokter",
    "nama_pasien_wali_ttd",
    "hub_kel_pasien_wali",
    "ttd_pasien_wali",
    "nama_saksi_1",
    "hub_kel_saksi_1",
    "ttd_saksi_1",
    "nama_saksi_2",
    "perawat_saksi_2",
    "ttd_saksi_2",
]


def fetch_inform_consent_context(kunjungan_id):
    """Ambil data pasien/kunjungan beserta data informed_consent_trx jika sudah ada."""
    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            k.kunjungan_id,
            k.pasien_id,
            k.nomor_kunjungan,
            k.tanggal_kunjungan,
            p.no_rm,
            p.nama_lengkap,
            p.tanggal_lahir,
            p.jenis_kelamin,
            p.alamat,
            EXTRACT(YEAR FROM AGE(CURRENT_DATE, p.tanggal_lahir))::int AS umur_tahun,
            TRIM(COALESCE(d.gelar_depan || ' ', '') || d.nama_dokter || COALESCE(' ' || d.gelar_belakang, '')) AS nama_dokter,
            d.tanda_tangan AS dokter_ttd_master,
            r.ruangan_nama
        FROM kunjungan_trx k
        JOIN pasien_mst p ON p.pasien_id = k.pasien_id
        LEFT JOIN dokter_mst d ON d.dokter_id = k.dokter_id
        LEFT JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
        WHERE k.kunjungan_id = %s
    """, (kunjungan_id,))
    visit = cur.fetchone()

    if not visit:
        cur.close()
        conn.close()
        return None

    # Ambil diagnosa & tindakan default dari kunjungan jika belum ada consent
    cur.execute("""
        SELECT STRING_AGG(dx.diagnosa_x_kode || ' - ' || dx.diagnosa_x_nama, '; ')
        FROM soap_trx s
        JOIN soap_diagnosa_icd10_trx sd ON sd.soap_id = s.soap_id
        JOIN diagnosa_x_mst dx ON dx.diagnosa_x_id = sd.diagnosa_x_id
        WHERE s.kunjungan_id = %s
    """, (kunjungan_id,))
    diag_row = cur.fetchone()
    default_diagnosa = diag_row[0] if diag_row and diag_row[0] else ""

    cur.execute("""
        SELECT STRING_AGG(t.tindakan_nama, ', ')
        FROM kunjungan_detail kd
        JOIN tindakan_mst t ON t.tindakan_id = kd.tindakan_id
        WHERE kd.kunjungan_id = %s
    """, (kunjungan_id,))
    tind_row = cur.fetchone()
    default_tindakan = tind_row[0] if tind_row and tind_row[0] else ""

    cols_sql = ", ".join(["informed_consent_id", "kunjungan_id", "pasien_id", *CONSENT_COLUMNS, "created_at", "updated_at"])
    cur.execute(f"""
        SELECT {cols_sql}
        FROM informed_consent_trx
        WHERE kunjungan_id = %s
    """, (kunjungan_id,))
    consent_row = cur.fetchone()

    cur.close()
    conn.close()

    consent_data = None
    if consent_row:
        keys = ["informed_consent_id", "kunjungan_id", "pasien_id", *CONSENT_COLUMNS, "created_at", "updated_at"]
        consent_data = {}
        for idx, key in enumerate(keys):
            val = consent_row[idx]
            if key in ("tanggal_persetujuan", "created_at", "updated_at") and val is not None:
                consent_data[key] = str(val)
            else:
                consent_data[key] = val

    jk_raw = (visit[7] or "").strip().upper()
    jk_label = "Laki-laki" if jk_raw in ("L", "LAKI-LAKI") else ("Perempuan" if jk_raw in ("P", "PEREMPUAN") else (visit[7] or "-"))

    pasien_info = {
        "kunjungan_id": visit[0],
        "pasien_id": visit[1],
        "nomor_kunjungan": visit[2],
        "tanggal_kunjungan": str(visit[3]) if visit[3] else "",
        "no_rm": visit[4] or "-",
        "nama_lengkap": visit[5] or "-",
        "tanggal_lahir": str(visit[6]) if visit[6] else "-",
        "jenis_kelamin": jk_raw or "-",
        "jenis_kelamin_label": jk_label,
        "alamat": visit[8] or "-",
        "umur_tahun": str(visit[9]) if visit[9] is not None else "",
        "nama_dokter": visit[10] or "",
        "dokter_ttd_master": visit[11] or "",
        "ruangan_nama": visit[12] or "",
        "default_diagnosa": default_diagnosa,
        "default_tindakan": default_tindakan,
    }

    return {
        "exists": consent_data is not None,
        "pasien": pasien_info,
        "consent": consent_data,
    }


@inform_consent_bp.route("/api/klinik/inform-consent/<int:kunjungan_id>", methods=["GET"])
def get_inform_consent(kunjungan_id):
    """Ambil detail Inform Consent beserta data pasien untuk kunjungan tertentu."""
    if "role_id" not in session and "users_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    ctx = fetch_inform_consent_context(kunjungan_id)
    if not ctx:
        return jsonify({"success": False, "message": "Data kunjungan tidak ditemukan"}), 404

    return jsonify({"success": True, **ctx})


@inform_consent_bp.route("/api/klinik/inform-consent/upsert", methods=["POST"])
def upsert_inform_consent():
    """Simpan atau perbarui dokumen Inform Consent (RM. 029/FORM/RM/VI/2022)."""
    if "role_id" not in session and "users_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    data = request.get_json() or {}
    kunjungan_id = data.get("kunjungan_id")
    pasien_id = data.get("pasien_id")

    if not kunjungan_id or not pasien_id:
        return jsonify({"success": False, "message": "kunjungan_id dan pasien_id wajib diisi"}), 400

    bool_cols = {cek for _, cek in INFO_FIELDS}
    values = []
    for col in CONSENT_COLUMNS:
        val = data.get(col)
        if col in bool_cols:
            values.append(bool(val))
        elif col == "tanggal_persetujuan":
            values.append(val if val else None)
        else:
            values.append(val if val is not None else "")

    user_id = session.get("users_id")

    insert_cols = ["kunjungan_id", "pasien_id", *CONSENT_COLUMNS, "created_by"]
    placeholders = ", ".join(["%s"] * len(insert_cols))
    cols_str = ", ".join(insert_cols)
    update_str = ", ".join([f"{col} = EXCLUDED.{col}" for col in CONSENT_COLUMNS])

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute(f"""
            INSERT INTO informed_consent_trx ({cols_str})
            VALUES ({placeholders})
            ON CONFLICT (kunjungan_id) DO UPDATE SET
                {update_str},
                updated_at = NOW()
            RETURNING informed_consent_id
        """, (kunjungan_id, pasien_id, *values, user_id))
        ic_id = cur.fetchone()[0]
        conn.commit()
        return jsonify({
            "success": True,
            "informed_consent_id": ic_id,
            "message": "Inform Consent berhasil disimpan"
        })
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "message": f"Gagal menyimpan Inform Consent: {str(e)}"}), 500
    finally:
        cur.close()
        conn.close()
