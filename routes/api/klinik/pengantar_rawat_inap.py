from flask import Blueprint, jsonify, request, session
from extensions.db import get_db

pengantar_ri_bp = Blueprint("pengantar_ri_bp", __name__)

PRI_COLUMNS = [
    "jalur_masuk",
    "diagnosis",
    "rencana_tindakan",
    "dpjp",
    "ruang_perawatan",
    "kamar_perawatan",
    "pembiayaan",
    "petugas_pemesan_kamar",
    "konfirmasi_pesan_kamar",
    "tanggal_surat",
    "petugas_admisi_nama",
    "ttd_petugas_admisi",
    "dokter_pengirim_nama",
    "ttd_dokter_pengirim",
]


def fetch_pengantar_ri_context(kunjungan_id):
    """Ambil data pasien/kunjungan, daftar ruang rawat inap, serta data pengantar_rawat_inap_trx."""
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
            k.umur,
            TRIM(COALESCE(d.gelar_depan || ' ', '') || d.nama_dokter || COALESCE(' ' || d.gelar_belakang, '')) AS nama_dokter,
            d.tanda_tangan AS dokter_ttd_master,
            COALESCE(cb.cara_bayar_nama, '-') AS cara_bayar,
            COALESCE(pen.penjamin_nama, '-') AS penjamin
        FROM kunjungan_trx k
        JOIN pasien_mst p ON p.pasien_id = k.pasien_id
        LEFT JOIN dokter_mst d ON d.dokter_id = k.dokter_id
        LEFT JOIN cara_bayar_mst cb ON cb.cara_bayar_id = k.cara_bayar_id
        LEFT JOIN penjamin_mst pen ON pen.penjamin_id = k.penjamin_id
        WHERE k.kunjungan_id = %s
    """, (kunjungan_id,))
    visit = cur.fetchone()

    if not visit:
        cur.close()
        conn.close()
        return None

    # Default diagnosa dari SOAP terbaru
    cur.execute("""
        SELECT STRING_AGG(dx.diagnosa_x_kode || ' - ' || dx.diagnosa_x_nama, '; ')
        FROM soap_trx s
        JOIN soap_diagnosa_icd10_trx sd ON sd.soap_id = s.soap_id
        JOIN diagnosa_x_mst dx ON dx.diagnosa_x_id = sd.diagnosa_x_id
        WHERE s.kunjungan_id = %s
    """, (kunjungan_id,))
    diag_row = cur.fetchone()
    default_diagnosis = diag_row[0] if diag_row and diag_row[0] else ""

    # Default rencana tindakan dari kunjungan_detail
    cur.execute("""
        SELECT STRING_AGG(t.tindakan_nama, ', ')
        FROM kunjungan_detail kd
        JOIN tindakan_mst t ON t.tindakan_id = kd.tindakan_id
        WHERE kd.kunjungan_id = %s
    """, (kunjungan_id,))
    tind_row = cur.fetchone()
    default_tindakan = tind_row[0] if tind_row and tind_row[0] else ""

    # Daftar ruang rawat inap & ICU
    cur.execute("""
        SELECT ruangan_id, ruangan_nama
        FROM ruangan_mst
        WHERE instalasi_id IN (5, 6) AND status = TRUE
        ORDER BY ruangan_nama ASC
    """)
    ruang_list = [r[1] for r in cur.fetchall()]

    cols_sql = ", ".join(["pengantar_id", "kunjungan_id", "pasien_id", *PRI_COLUMNS, "created_at", "updated_at"])
    cur.execute(f"""
        SELECT {cols_sql}
        FROM pengantar_rawat_inap_trx
        WHERE kunjungan_id = %s
    """, (kunjungan_id,))
    row = cur.fetchone()

    cur.close()
    conn.close()

    pengantar = None
    if row:
        keys = ["pengantar_id", "kunjungan_id", "pasien_id", *PRI_COLUMNS, "created_at", "updated_at"]
        pengantar = {}
        for idx, key in enumerate(keys):
            val = row[idx]
            if key in ("tanggal_surat", "created_at", "updated_at") and val is not None:
                pengantar[key] = str(val)
            else:
                pengantar[key] = val

    pembiayaan_default = visit[13] if visit[13] and visit[13] != "-" else visit[12]

    pasien_info = {
        "kunjungan_id": visit[0],
        "pasien_id": visit[1],
        "nomor_kunjungan": visit[2] or "-",
        "tanggal_kunjungan": str(visit[3]) if visit[3] else "-",
        "no_rm": visit[4] or "-",
        "nama_lengkap": visit[5] or "-",
        "tanggal_lahir": str(visit[6]) if visit[6] else "-",
        "jenis_kelamin": visit[7] or "-",
        "alamat": visit[8] or "-",
        "umur": visit[9] or "-",
        "nama_dokter": visit[10] or "",
        "dokter_ttd_master": visit[11] or "",
        "pembiayaan_default": pembiayaan_default or "Pribadi",
        "default_diagnosis": default_diagnosis,
        "default_tindakan": default_tindakan,
    }

    return {
        "exists": pengantar is not None,
        "pasien": pasien_info,
        "ruang_list": ruang_list,
        "pengantar": pengantar,
    }


@pengantar_ri_bp.route("/api/klinik/pengantar-rawat-inap/<int:kunjungan_id>", methods=["GET"])
def get_pengantar_ri(kunjungan_id):
    """Ambil data Formulir Pengantar Rawat Inap (RM. 014-REV. 2/FORM/RM/V/2023)."""
    if "role_id" not in session and "users_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    ctx = fetch_pengantar_ri_context(kunjungan_id)
    if not ctx:
        return jsonify({"success": False, "message": "Data kunjungan tidak ditemukan"}), 404

    return jsonify({"success": True, **ctx})


@pengantar_ri_bp.route("/api/klinik/pengantar-rawat-inap/upsert", methods=["POST"])
def upsert_pengantar_ri():
    """Simpan atau perbarui Formulir Pengantar Rawat Inap."""
    if "role_id" not in session and "users_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    data = request.get_json() or {}
    kunjungan_id = data.get("kunjungan_id")
    pasien_id = data.get("pasien_id")

    if not kunjungan_id or not pasien_id:
        return jsonify({"success": False, "message": "kunjungan_id dan pasien_id wajib diisi"}), 400

    values = []
    for col in PRI_COLUMNS:
        val = data.get(col)
        if col == "tanggal_surat":
            values.append(val if val else None)
        else:
            values.append(val if val is not None else "")

    users_id = session.get("users_id")
    insert_cols = ["kunjungan_id", "pasien_id", *PRI_COLUMNS, "created_by"]
    placeholders = ", ".join(["%s"] * len(insert_cols))
    cols_str = ", ".join(insert_cols)
    update_str = ", ".join([f"{col} = EXCLUDED.{col}" for col in PRI_COLUMNS])

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute(f"""
            INSERT INTO pengantar_rawat_inap_trx ({cols_str})
            VALUES ({placeholders})
            ON CONFLICT (kunjungan_id) DO UPDATE SET
                {update_str},
                updated_at = NOW()
            RETURNING pengantar_id
        """, (kunjungan_id, pasien_id, *values, users_id))
        pid = cur.fetchone()[0]
        conn.commit()
        return jsonify({
            "success": True,
            "pengantar_id": pid,
            "message": "Formulir Pengantar Rawat Inap berhasil disimpan"
        })
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "message": f"Gagal menyimpan Pengantar Rawat Inap: {str(e)}"}), 500
    finally:
        cur.close()
        conn.close()
