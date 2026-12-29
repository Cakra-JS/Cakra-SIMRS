from flask import Blueprint, jsonify, request, session
from extensions.db import get_db
import json

asesmen_awal_bp = Blueprint("asesmen_awal_bp", __name__)

_ASESMEN_KHUSUS_READY = False


def ensure_asesmen_khusus_columns():
    global _ASESMEN_KHUSUS_READY
    if _ASESMEN_KHUSUS_READY:
        return
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("ALTER TABLE asesmen_awal_rj_trx ADD COLUMN IF NOT EXISTS jenis_asesmen TEXT")
        cur.execute("ALTER TABLE asesmen_awal_rj_trx ADD COLUMN IF NOT EXISTS data_khusus TEXT")
        conn.commit()
        _ASESMEN_KHUSUS_READY = True
    except Exception:
        conn.rollback()
    finally:
        cur.close()
        conn.close()

ASESMEN_COLUMNS = [
    "tanggal_asesmen",
    "perawat_nama",
    "dokter_nama",
    "keluhan_utama",
    "riwayat_penyakit_sekarang",
    "riwayat_penyakit_dahulu",
    "riwayat_penyakit_keluarga",
    "riwayat_alergi",
    "detail_alergi",
    "riwayat_pengobatan",
    "kesadaran",
    "gcs",
    "td_sistolik",
    "td_diastolik",
    "nadi",
    "rr",
    "suhu",
    "spo2",
    "bb",
    "tb",
    "imt",
    "skala_nyeri",
    "ada_keluhan_nyeri",
    "metode_nyeri",
    "kategori_nyeri",
    "flacc_kategori",
    "keterangan_nyeri",
    "lokasi_nyeri",
    "lokasi_nyeri_img",
    "nyeri_berpindah",
    "durasi_nyeri",
    "rasa_nyeri",
    "frekuensi_nyeri",
    "sering_nyeri",
    "lama_nyeri",
    "faktor_nyeri",
    "karakteristik_nyeri",
    "risiko_jatuh",
    "status_fungsional",
    "skrining_gizi",
    "status_psikososial",
    "edukasi_kebutuhan",
    "pemeriksaan_fisik_medis",
    "diagnosis_kerja",
    "diagnosis_banding",
    "rencana_terapi",
    "rencana_penunjang",
    "edukasi_dokter",
    "ttd_perawat",
    "ttd_dokter",
    "jenis_asesmen",
    "data_khusus",
]

INT_COLS = {"td_sistolik", "td_diastolik", "nadi", "rr", "spo2", "skala_nyeri"}
FLOAT_COLS = {"suhu", "bb", "tb", "imt"}


def _to_int(val):
    if val is None or str(val).strip() == "":
        return None
    try:
        return int(float(val))
    except (ValueError, TypeError):
        return None


def _to_float(val):
    if val is None or str(val).strip() == "":
        return None
    try:
        return float(str(val).replace(",", "."))
    except (ValueError, TypeError):
        return None


def fetch_asesmen_awal_context(kunjungan_id):
    """Ambil konteks pasien/kunjungan beserta data asesmen_awal_rj_trx jika sudah ada."""
    ensure_asesmen_khusus_columns()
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
            r.ruangan_nama,
            COALESCE(cb.cara_bayar_nama, '-') AS cara_bayar
        FROM kunjungan_trx k
        JOIN pasien_mst p ON p.pasien_id = k.pasien_id
        LEFT JOIN dokter_mst d ON d.dokter_id = k.dokter_id
        LEFT JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
        LEFT JOIN cara_bayar_mst cb ON cb.cara_bayar_id = k.cara_bayar_id
        WHERE k.kunjungan_id = %s
    """, (kunjungan_id,))
    visit = cur.fetchone()

    if not visit:
        cur.close()
        conn.close()
        return None

    cols_sql = ", ".join(["asesmen_id", "kunjungan_id", "pasien_id", *ASESMEN_COLUMNS, "created_at", "updated_at"])
    cur.execute(f"""
        SELECT {cols_sql}
        FROM asesmen_awal_rj_trx
        WHERE kunjungan_id = %s
    """, (kunjungan_id,))
    row = cur.fetchone()

    cur.close()
    conn.close()

    asesmen_data = None
    if row:
        keys = ["asesmen_id", "kunjungan_id", "pasien_id", *ASESMEN_COLUMNS, "created_at", "updated_at"]
        asesmen_data = {}
        for idx, key in enumerate(keys):
            val = row[idx]
            if key in ("tanggal_asesmen", "created_at", "updated_at") and val is not None:
                asesmen_data[key] = str(val)
            elif key in FLOAT_COLS and val is not None:
                asesmen_data[key] = float(val)
            elif key == "jenis_asesmen":
                try:
                    asesmen_data[key] = json.loads(val) if val else []
                except Exception:
                    asesmen_data[key] = []
            elif key == "data_khusus":
                try:
                    asesmen_data[key] = json.loads(val) if val else {}
                except Exception:
                    asesmen_data[key] = {}
            else:
                asesmen_data[key] = val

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
        "ruangan_nama": visit[12] or "-",
        "cara_bayar": visit[13] or "-",
    }

    return {
        "exists": asesmen_data is not None,
        "pasien": pasien_info,
        "asesmen": asesmen_data,
    }


@asesmen_awal_bp.route("/api/klinik/asesmen-awal/<int:kunjungan_id>", methods=["GET"])
def get_asesmen_awal(kunjungan_id):
    """Ambil data Asesmen Awal Rawat Jalan (RM. 003B-RJ)."""
    if "role_id" not in session and "users_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    ctx = fetch_asesmen_awal_context(kunjungan_id)
    if not ctx:
        return jsonify({"success": False, "message": "Data kunjungan tidak ditemukan"}), 404

    return jsonify({"success": True, **ctx})


@asesmen_awal_bp.route("/api/klinik/asesmen-awal/tarik-soap/<int:kunjungan_id>", methods=["GET"])
def tarik_soap_asesmen_awal(kunjungan_id):
    """Tarik data SOAP terbaru pada kunjungan untuk pre-fill Asesmen Awal."""
    if "role_id" not in session and "users_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT
                s.soap_id,
                a.anamnesa,
                a.alergi_obat,
                a.alergi_makanan,
                k.nama_kesadaran,
                f.gcs_e, f.gcs_v, f.gcs_m,
                f.td_sistolik, f.td_diastolik,
                f.nadi, f.rr, f.suhu, f.saturasi,
                f.bb, f.tb, f.imt,
                f.skala_nyeri,
                f.catatan_fisik,
                e.instruksi_edukasi
            FROM soap_trx s
            LEFT JOIN soap_anamnesa_trx a ON a.soap_id = s.soap_id
            LEFT JOIN soap_fisik_trx f ON f.soap_id = s.soap_id
            LEFT JOIN kesadaran_fisik_mst k ON k.kesadaran_fisik_id = f.kesadaran_fisik_id
            LEFT JOIN soap_edukasi_trx e ON e.soap_id = s.soap_id
            WHERE s.kunjungan_id = %s
            ORDER BY s.tanggal_soap DESC
            LIMIT 1
        """, (kunjungan_id,))
        r = cur.fetchone()
        if not r:
            return jsonify({"success": False, "message": "Belum ada catatan SOAP pada kunjungan ini"})

        soap_id = r[0]
        cur.execute("""
            SELECT STRING_AGG(dx.diagnosa_x_kode || ' - ' || dx.diagnosa_x_nama, '; ')
            FROM soap_diagnosa_icd10_trx sd
            JOIN diagnosa_x_mst dx ON dx.diagnosa_x_id = sd.diagnosa_x_id
            WHERE sd.soap_id = %s
        """, (soap_id,))
        diag_row = cur.fetchone()

        alergi_parts = [p for p in [r[2], r[3]] if p and str(p).strip()]
        gcs_str = f"E{r[5] or '-'} V{r[6] or '-'} M{r[7] or '-'}" if (r[5] or r[6] or r[7]) else ""

        return jsonify({
            "success": True,
            "data": {
                "keluhan_utama": r[1] or "",
                "riwayat_alergi": "Ya" if alergi_parts else "Tidak",
                "detail_alergi": "; ".join(alergi_parts),
                "kesadaran": r[4] or "",
                "gcs": gcs_str,
                "td_sistolik": r[8],
                "td_diastolik": r[9],
                "nadi": r[10],
                "rr": r[11],
                "suhu": float(r[12]) if r[12] is not None else None,
                "spo2": r[13],
                "bb": float(r[14]) if r[14] is not None else None,
                "tb": float(r[15]) if r[15] is not None else None,
                "imt": float(r[16]) if r[16] is not None else None,
                "skala_nyeri": r[17] if r[17] is not None else 0,
                "pemeriksaan_fisik_medis": r[18] or "",
                "diagnosis_kerja": diag_row[0] if diag_row and diag_row[0] else "",
                "edukasi_dokter": r[19] or "",
            }
        })
    finally:
        cur.close()
        conn.close()


@asesmen_awal_bp.route("/api/klinik/asesmen-awal/upsert", methods=["POST"])
def upsert_asesmen_awal():
    """Simpan atau perbarui Asesmen Awal Rawat Jalan (RM. 003B-RJ)."""
    if "role_id" not in session and "users_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    ensure_asesmen_khusus_columns()
    data = request.get_json() or {}
    kunjungan_id = _to_int(data.get("kunjungan_id"))
    pasien_id = _to_int(data.get("pasien_id"))

    if not kunjungan_id or not pasien_id:
        return jsonify({"success": False, "message": "kunjungan_id dan pasien_id wajib diisi"}), 400

    values = []
    for col in ASESMEN_COLUMNS:
        val = data.get(col)
        if col in INT_COLS:
            values.append(_to_int(val))
        elif col in FLOAT_COLS:
            values.append(_to_float(val))
        elif col == "tanggal_asesmen":
            values.append(val if val else None)
        elif col in ("jenis_asesmen", "data_khusus"):
            if isinstance(val, (list, dict)):
                values.append(json.dumps(val))
            else:
                values.append(val if val is not None else ("[]" if col == "jenis_asesmen" else "{}"))
        else:
            values.append(val if val is not None else "")

    users_id = session.get("users_id")
    insert_cols = ["kunjungan_id", "pasien_id", *ASESMEN_COLUMNS, "created_by"]
    placeholders = ", ".join(["%s"] * len(insert_cols))
    cols_str = ", ".join(insert_cols)
    update_str = ", ".join([f"{col} = EXCLUDED.{col}" for col in ASESMEN_COLUMNS])

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute(f"""
            INSERT INTO asesmen_awal_rj_trx ({cols_str})
            VALUES ({placeholders})
            ON CONFLICT (kunjungan_id) DO UPDATE SET
                {update_str},
                updated_at = NOW()
            RETURNING asesmen_id
        """, (kunjungan_id, pasien_id, *values, users_id))
        asesmen_id = cur.fetchone()[0]
        conn.commit()
        return jsonify({
            "success": True,
            "asesmen_id": asesmen_id,
            "message": "Asesmen Awal berhasil disimpan"
        })
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "message": f"Gagal menyimpan Asesmen Awal: {str(e)}"}), 500
    finally:
        cur.close()
        conn.close()
