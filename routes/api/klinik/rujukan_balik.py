from datetime import datetime
from flask import Blueprint, jsonify, request, session
from extensions.db import get_db

rujukan_balik_bp = Blueprint("rujukan_balik_bp", __name__)

RB_COLUMNS = [
    "tujuan_yth",
    "diagnosis",
    "terapi_tindakan",
    "tl_kontrol",
    "tl_kontrol_tanggal",
    "tl_rujukan_tidak_stabil",
    "tl_rujukan_kondisi_lain",
    "tl_rujukan_poliklinik",
    "tl_prb",
    "tl_selesai",
    "tl_lain_lain",
    "tl_lain_lain_ket",
    "kota_surat",
    "tanggal_surat",
    "dokter_nama",
    "ttd_dokter",
]

BOOL_COLS = {
    "tl_kontrol",
    "tl_rujukan_tidak_stabil",
    "tl_rujukan_kondisi_lain",
    "tl_prb",
    "tl_selesai",
    "tl_lain_lain",
}


def _generate_nomor_surat(cur):
    today_prefix = datetime.now().strftime("SRB-%Y%m%d-")
    cur.execute("""
        SELECT COUNT(*) FROM rujukan_balik_trx
        WHERE nomor_surat LIKE %s
    """, (today_prefix + "%",))
    seq = (cur.fetchone()[0] or 0) + 1
    return f"{today_prefix}{seq:04d}"


def fetch_rujukan_balik_detail(rujukan_id):
    """Ambil detail lengkap Surat Rujukan Balik beserta data pasien untuk cetak/edit."""
    conn = get_db()
    cur = conn.cursor()
    try:
        cols_sql = ", ".join([f"rb.{c}" for c in RB_COLUMNS])
        cur.execute(f"""
            SELECT
                rb.rujukan_balik_id,
                rb.kunjungan_id,
                rb.pasien_id,
                rb.nomor_surat,
                {cols_sql},
                p.no_rm,
                p.nama_lengkap,
                p.tanggal_lahir,
                p.jenis_kelamin,
                p.alamat,
                k.nomor_kunjungan
            FROM rujukan_balik_trx rb
            JOIN pasien_mst p ON p.pasien_id = rb.pasien_id
            LEFT JOIN kunjungan_trx k ON k.kunjungan_id = rb.kunjungan_id
            WHERE rb.rujukan_balik_id = %s
        """, (rujukan_id,))
        row = cur.fetchone()
        if not row:
            return None

        keys = [
            "rujukan_balik_id", "kunjungan_id", "pasien_id", "nomor_surat",
            *RB_COLUMNS,
            "no_rm", "nama_lengkap", "tanggal_lahir", "jenis_kelamin", "alamat", "nomor_kunjungan"
        ]
        item = {}
        for i, k in enumerate(keys):
            v = row[i]
            if k in ("tl_kontrol_tanggal", "tanggal_surat", "tanggal_lahir") and v is not None:
                item[k] = str(v)
            else:
                item[k] = v

        jk_raw = (item.get("jenis_kelamin") or "").strip().upper()
        item["jenis_kelamin_label"] = "Laki-laki" if jk_raw in ("L", "LAKI-LAKI") else ("Perempuan" if jk_raw in ("P", "PEREMPUAN") else (item.get("jenis_kelamin") or "-"))
        return item
    finally:
        cur.close()
        conn.close()


@rujukan_balik_bp.route("/api/klinik/rujukan-balik/search-kunjungan", methods=["GET"])
def search_kunjungan_rujukan_balik():
    """Cari pasien/kunjungan untuk auto-fill Surat Rujukan Balik (beserta diagnosa & terapi SOAP)."""
    if "role_id" not in session and "users_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    q = (request.args.get("q") or "").strip()
    conn = get_db()
    cur = conn.cursor()
    try:
        like = f"%{q}%"
        cur.execute("""
            SELECT
                k.kunjungan_id,
                k.pasien_id,
                k.nomor_kunjungan,
                TO_CHAR(k.tanggal_kunjungan, 'YYYY-MM-DD HH24:MI') AS tgl_kunjungan,
                p.no_rm,
                p.nama_lengkap,
                TO_CHAR(p.tanggal_lahir, 'YYYY-MM-DD') AS tgl_lahir,
                p.jenis_kelamin,
                COALESCE(p.alamat, '-') AS alamat,
                TRIM(COALESCE(d.gelar_depan || ' ', '') || COALESCE(d.nama_dokter, '') || COALESCE(' ' || d.gelar_belakang, '')) AS nama_dokter,
                COALESCE(d.tanda_tangan, '') AS ttd_dokter,
                COALESCE(r.ruangan_nama, '-') AS ruangan_nama
            FROM kunjungan_trx k
            JOIN pasien_mst p ON p.pasien_id = k.pasien_id
            LEFT JOIN dokter_mst d ON d.dokter_id = k.dokter_id
            LEFT JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
            WHERE k.batal_periksa_id IS NULL
              AND (
                  %s = ''
                  OR p.no_rm ILIKE %s
                  OR p.nama_lengkap ILIKE %s
                  OR k.nomor_kunjungan ILIKE %s
              )
            ORDER BY k.tanggal_kunjungan DESC
            LIMIT 15
        """, (q, like, like, like))
        rows = cur.fetchall()

        results = []
        for r in rows:
            kid = r[0]
            # Diagnosis dari SOAP
            cur.execute("""
                SELECT STRING_AGG(dx.diagnosa_x_kode || ' - ' || dx.diagnosa_x_nama, '; ')
                FROM soap_trx s
                JOIN soap_diagnosa_icd10_trx sd ON sd.soap_id = s.soap_id
                JOIN diagnosa_x_mst dx ON dx.diagnosa_x_id = sd.diagnosa_x_id
                WHERE s.kunjungan_id = %s
            """, (kid,))
            diag_row = cur.fetchone()
            diagnosis = diag_row[0] if diag_row and diag_row[0] else ""

            # Terapi obat + tindakan
            cur.execute("""
                SELECT STRING_AGG(o.nama_obat || ' ' || COALESCE(ed.qty_diminta::text, '') || COALESCE(' (' || ed.signa || ')', ''), ', ')
                FROM eresep_trx e
                JOIN eresep_detail ed ON ed.eresep_id = e.eresep_id
                JOIN obat_mst o ON o.obat_id = ed.obat_id
                LEFT JOIN soap_trx s ON s.soap_id = e.soap_id
                WHERE e.kunjungan_id = %s OR s.kunjungan_id = %s
            """, (kid, kid))
            obat_row = cur.fetchone()

            cur.execute("""
                SELECT STRING_AGG(t.tindakan_nama, ', ')
                FROM kunjungan_detail kd
                JOIN tindakan_mst t ON t.tindakan_id = kd.tindakan_id
                WHERE kd.kunjungan_id = %s
            """, (kid,))
            tind_row = cur.fetchone()

            terapi_parts = []
            if obat_row and obat_row[0]:
                terapi_parts.append(f"Obat: {obat_row[0]}")
            if tind_row and tind_row[0]:
                terapi_parts.append(f"Tindakan: {tind_row[0]}")

            results.append({
                "kunjungan_id": kid,
                "pasien_id": r[1],
                "nomor_kunjungan": r[2],
                "tgl_kunjungan": r[3],
                "no_rm": r[4],
                "nama_lengkap": r[5],
                "tanggal_lahir": r[6] or "-",
                "jenis_kelamin": r[7] or "-",
                "alamat": r[8],
                "nama_dokter": r[9] or "",
                "ttd_dokter": r[10] or "",
                "ruangan_nama": r[11],
                "diagnosis": diagnosis,
                "terapi_tindakan": "\n".join(terapi_parts),
            })

        return jsonify({"success": True, "data": results})
    finally:
        cur.close()
        conn.close()


@rujukan_balik_bp.route("/api/klinik/rujukan-balik/list", methods=["GET"])
def list_rujukan_balik():
    """Daftar Surat Rujukan Balik dengan filter periode & pencarian."""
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
                rb.rujukan_balik_id,
                rb.nomor_surat,
                TO_CHAR(rb.tanggal_surat, 'YYYY-MM-DD') AS tanggal_surat,
                p.no_rm,
                p.nama_lengkap,
                COALESCE(rb.tujuan_yth, '-') AS tujuan_yth,
                COALESCE(rb.diagnosis, '-') AS diagnosis,
                COALESCE(rb.dokter_nama, '-') AS dokter_nama
            FROM rujukan_balik_trx rb
            JOIN pasien_mst p ON p.pasien_id = rb.pasien_id
            WHERE 1=1
        """
        params = []
        if start_date:
            query += " AND rb.tanggal_surat >= %s"
            params.append(start_date)
        if end_date:
            query += " AND rb.tanggal_surat <= %s"
            params.append(end_date)
        if search:
            like = f"%{search}%"
            query += " AND (rb.nomor_surat ILIKE %s OR p.no_rm ILIKE %s OR p.nama_lengkap ILIKE %s OR rb.tujuan_yth ILIKE %s)"
            params.extend([like, like, like, like])

        query += " ORDER BY rb.rujukan_balik_id DESC"
        cur.execute(query, tuple(params))
        rows = cur.fetchall()
        return jsonify({
            "success": True,
            "data": [
                {
                    "rujukan_balik_id": r[0],
                    "nomor_surat": r[1],
                    "tanggal_surat": r[2] or "-",
                    "no_rm": r[3] or "-",
                    "nama_lengkap": r[4] or "-",
                    "tujuan_yth": r[5] or "-",
                    "diagnosis": r[6] or "-",
                    "dokter_nama": r[7] or "-",
                }
                for r in rows
            ]
        })
    finally:
        cur.close()
        conn.close()


@rujukan_balik_bp.route("/api/klinik/rujukan-balik/<int:rujukan_id>", methods=["GET"])
def get_rujukan_balik(rujukan_id):
    if "role_id" not in session and "users_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    item = fetch_rujukan_balik_detail(rujukan_id)
    if not item:
        return jsonify({"success": False, "message": "Surat Rujukan Balik tidak ditemukan"}), 404
    return jsonify({"success": True, "data": item})


@rujukan_balik_bp.route("/api/klinik/rujukan-balik/upsert", methods=["POST"])
def upsert_rujukan_balik():
    """Simpan atau perbarui Surat Rujukan Balik."""
    if "role_id" not in session and "users_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    data = request.get_json() or {}
    rujukan_id = data.get("rujukan_balik_id")
    kunjungan_id = data.get("kunjungan_id") or None
    pasien_id = data.get("pasien_id")

    if not pasien_id:
        return jsonify({"success": False, "message": "Pasien wajib dipilih"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        nomor_surat = (data.get("nomor_surat") or "").strip()
        if not nomor_surat:
            nomor_surat = _generate_nomor_surat(cur)

        values = []
        for col in RB_COLUMNS:
            v = data.get(col)
            if col in BOOL_COLS:
                values.append(bool(v))
            elif col in ("tl_kontrol_tanggal", "tanggal_surat"):
                values.append(v if v else None)
            else:
                values.append(v if v is not None else "")

        users_id = session.get("users_id")

        if rujukan_id:
            set_clause = ", ".join([f"{c} = %s" for c in ["kunjungan_id", "pasien_id", "nomor_surat", *RB_COLUMNS]])
            cur.execute(f"""
                UPDATE rujukan_balik_trx
                SET {set_clause}, updated_at = NOW()
                WHERE rujukan_balik_id = %s
                RETURNING rujukan_balik_id
            """, (kunjungan_id, pasien_id, nomor_surat, *values, rujukan_id))
        else:
            cols_str = ", ".join(["kunjungan_id", "pasien_id", "nomor_surat", *RB_COLUMNS, "created_by"])
            placeholders = ", ".join(["%s"] * (len(RB_COLUMNS) + 4))
            cur.execute(f"""
                INSERT INTO rujukan_balik_trx ({cols_str})
                VALUES ({placeholders})
                RETURNING rujukan_balik_id
            """, (kunjungan_id, pasien_id, nomor_surat, *values, users_id))

        saved_id = cur.fetchone()[0]
        conn.commit()
        return jsonify({
            "success": True,
            "rujukan_balik_id": saved_id,
            "nomor_surat": nomor_surat,
            "message": "Surat Rujukan Balik berhasil disimpan"
        })
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "message": f"Gagal menyimpan: {str(e)}"}), 500
    finally:
        cur.close()
        conn.close()


@rujukan_balik_bp.route("/api/klinik/rujukan-balik/<int:rujukan_id>", methods=["DELETE"])
def delete_rujukan_balik(rujukan_id):
    if "role_id" not in session and "users_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("DELETE FROM rujukan_balik_trx WHERE rujukan_balik_id = %s", (rujukan_id,))
        conn.commit()
        return jsonify({"success": True, "message": "Surat Rujukan Balik dihapus"})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "message": str(e)}), 500
    finally:
        cur.close()
        conn.close()
