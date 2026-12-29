from flask import Blueprint, jsonify, request, session
from extensions.db import get_db

transfer_intra_rs_bp = Blueprint("transfer_intra_rs_bp", __name__)

TIR_COLUMNS = [
    "dpjp",
    "dokter_konsulen_1",
    "dokter_konsulen_2",
    "diagnosa_masuk",
    "diagnosa_sekarang",
    "ruang_asal",
    "tgl_jam_pindah",
    "pindah_ke_ruang",
    "keluhan",
    "riwayat_penyakit_sekarang",
    "riwayat_alergi",
    "keadaan_umum",
    "kesadaran",
    "td",
    "pernapasan",
    "nadi",
    "suhu",
    "spo2",
    "alasan_pindah",
    "pemeriksaan_diagnostik",
    "tindakan_medis",
    "terapi_infus",
    "terapi_injeksi",
    "terapi_oral",
    "kategori_transfer",
    "sebelum_ku",
    "sebelum_td",
    "sebelum_nadi",
    "sebelum_rr",
    "sebelum_suhu",
    "sebelum_spo2",
    "sebelum_gds",
    "sebelum_gcs",
    "sebelum_catatan",
    "sesudah_ku",
    "sesudah_td",
    "sesudah_nadi",
    "sesudah_rr",
    "sesudah_suhu",
    "sesudah_spo2",
    "sesudah_gds",
    "sesudah_gcs",
    "sesudah_catatan",
    "yang_menyerahkan_nama",
    "ttd_menyerahkan",
    "yang_menerima_nama",
    "ttd_menerima",
]


def fetch_transfer_detail(transfer_id):
    """Ambil detail lengkap Formulir Transfer Pasien Intra RS."""
    conn = get_db()
    cur = conn.cursor()
    try:
        cols_sql = ", ".join([f"t.{c}" for c in TIR_COLUMNS])
        cur.execute(f"""
            SELECT
                t.transfer_id,
                t.kunjungan_id,
                t.pasien_id,
                {cols_sql},
                p.no_rm,
                p.nama_lengkap,
                TO_CHAR(p.tanggal_lahir, 'YYYY-MM-DD') AS tanggal_lahir,
                p.jenis_kelamin,
                COALESCE(k.umur, '') AS umur,
                TO_CHAR(k.tanggal_kunjungan, 'YYYY-MM-DD HH24:MI') AS tgl_masuk,
                k.nomor_kunjungan
            FROM transfer_intra_rs_trx t
            JOIN pasien_mst p ON p.pasien_id = t.pasien_id
            LEFT JOIN kunjungan_trx k ON k.kunjungan_id = t.kunjungan_id
            WHERE t.transfer_id = %s
        """, (transfer_id,))
        row = cur.fetchone()
        if not row:
            return None

        keys = [
            "transfer_id", "kunjungan_id", "pasien_id",
            *TIR_COLUMNS,
            "no_rm", "nama_lengkap", "tanggal_lahir", "jenis_kelamin", "umur", "tgl_masuk", "nomor_kunjungan"
        ]
        item = {}
        for i, k in enumerate(keys):
            v = row[i]
            if k == "tgl_jam_pindah" and v is not None:
                item[k] = str(v)
            else:
                item[k] = v
        return item
    finally:
        cur.close()
        conn.close()


@transfer_intra_rs_bp.route("/api/klinik/transfer-intra-rs/ruangan", methods=["GET"])
def get_transfer_ruangan():
    """Ambil daftar ruangan aktif untuk dropdown Pindah ke Ruang."""
    if "role_id" not in session and "users_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT ruangan_id, ruangan_nama
            FROM ruangan_mst
            WHERE status = TRUE
            ORDER BY ruangan_nama ASC
        """)
        return jsonify({"success": True, "data": [r[1] for r in cur.fetchall()]})
    finally:
        cur.close()
        conn.close()


@transfer_intra_rs_bp.route("/api/klinik/transfer-intra-rs/search-kunjungan", methods=["GET"])
def search_kunjungan_transfer():
    """
    Cari kunjungan pasien dan tarik otomatis data pemeriksaan CPPT / SOAP TERAKHIR:
    - Anamnesa (keluhan, alergi)
    - Pemeriksaan Fisik terakhir (kesadaran, GCS, TD, Nadi, RR, Suhu, SpO2)
    - Diagnosa terakhir (ICD-10)
    - Pemeriksaan Diagnostik (Lab + Radiologi)
    - Tindakan Medis (kunjungan_detail)
    - Terapi (eresep terakhir)
    """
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
                TO_CHAR(k.tanggal_kunjungan, 'YYYY-MM-DD HH24:MI') AS tgl_masuk,
                p.no_rm,
                p.nama_lengkap,
                TO_CHAR(p.tanggal_lahir, 'YYYY-MM-DD') AS tgl_lahir,
                p.jenis_kelamin,
                COALESCE(k.umur, '') AS umur,
                TRIM(COALESCE(d.gelar_depan || ' ', '') || COALESCE(d.nama_dokter, '') || COALESCE(' ' || d.gelar_belakang, '')) AS dpjp,
                COALESCE(d.tanda_tangan, '') AS ttd_dokter,
                COALESCE(r.ruangan_nama, '-') AS ruang_asal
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
        visits = cur.fetchall()

        results = []
        for v in visits:
            kid = v[0]

            # Ambil CPPT / SOAP TERAKHIR pada kunjungan ini
            cur.execute("""
                SELECT
                    s.soap_id,
                    a.anamnesa,
                    a.alergi_obat,
                    a.alergi_makanan,
                    km.nama_kesadaran,
                    f.gcs_e, f.gcs_v, f.gcs_m,
                    f.td_sistolik, f.td_diastolik,
                    f.nadi, f.rr, f.suhu, f.saturasi,
                    f.catatan_fisik
                FROM soap_trx s
                LEFT JOIN soap_anamnesa_trx a ON a.soap_id = s.soap_id
                LEFT JOIN soap_fisik_trx f ON f.soap_id = s.soap_id
                LEFT JOIN kesadaran_fisik_mst km ON km.kesadaran_fisik_id = f.kesadaran_fisik_id
                WHERE s.kunjungan_id = %s
                ORDER BY s.tanggal_soap DESC, s.soap_id DESC
                LIMIT 1
            """, (kid,))
            soap = cur.fetchone()

            keluhan = ""
            alergi = ""
            kesadaran = ""
            gcs = ""
            td = ""
            nadi = ""
            rr = ""
            suhu = ""
            spo2 = ""
            catatan_fisik = ""
            diagnosa = ""
            terapi_oral = ""

            if soap:
                soap_id = soap[0]
                keluhan = soap[1] or ""
                alergi_parts = [x for x in [soap[2], soap[3]] if x and str(x).strip()]
                alergi = ", ".join(alergi_parts)
                kesadaran = soap[4] or ""
                if soap[5] or soap[6] or soap[7]:
                    gcs = f"E{soap[5] or '-'} V{soap[6] or '-'} M{soap[7] or '-'}"
                if soap[8] or soap[9]:
                    td = f"{soap[8] or '-'}/{soap[9] or '-'}"
                nadi = str(soap[10]) if soap[10] is not None else ""
                rr = str(soap[11]) if soap[11] is not None else ""
                suhu = str(soap[12]) if soap[12] is not None else ""
                spo2 = str(soap[13]) if soap[13] is not None else ""
                catatan_fisik = soap[14] or ""

                # Diagnosa dari SOAP terakhir
                cur.execute("""
                    SELECT STRING_AGG(dx.diagnosa_x_kode || ' - ' || dx.diagnosa_x_nama, '; ')
                    FROM soap_diagnosa_icd10_trx sd
                    JOIN diagnosa_x_mst dx ON dx.diagnosa_x_id = sd.diagnosa_x_id
                    WHERE sd.soap_id = %s
                """, (soap_id,))
                d_row = cur.fetchone()
                if d_row and d_row[0]:
                    diagnosa = d_row[0]

                # Resep dari SOAP terakhir
                cur.execute("""
                    SELECT STRING_AGG(o.nama_obat || ' ' || COALESCE(ed.qty_diminta::text, '') || COALESCE(' (' || ed.signa || ')', ''), ', ')
                    FROM eresep_trx e
                    JOIN eresep_detail ed ON ed.eresep_id = e.eresep_id
                    JOIN obat_mst o ON o.obat_id = ed.obat_id
                    WHERE e.soap_id = %s
                """, (soap_id,))
                r_row = cur.fetchone()
                if r_row and r_row[0]:
                    terapi_oral = r_row[0]

            # Lab + Radiologi
            cur.execute("""
                SELECT STRING_AGG(DISTINCT lp.nama_pemeriksaan, ', ')
                FROM lab_order_trx lo
                JOIN lab_order_detail ld ON ld.lab_order_id = lo.lab_order_id
                JOIN lab_pemeriksaan_mst lp ON lp.lab_pemeriksaan_id = ld.pemeriksaan_lab_id
                LEFT JOIN soap_trx s ON s.soap_id = lo.soap_id
                WHERE lo.kunjungan_id = %s OR s.kunjungan_id = %s
            """, (kid, kid))
            lab_row = cur.fetchone()

            cur.execute("""
                SELECT STRING_AGG(DISTINCT rt.radiologi_tindakan_nama, ', ')
                FROM radiologi_order_trx ro
                JOIN radiologi_order_detail rd ON rd.radiologi_order_id = ro.radiologi_order_id
                JOIN radiologi_tindakan_mst rt ON rt.radiologi_tindakan_id = rd.radiologi_tindakan_id
                LEFT JOIN soap_trx s ON s.soap_id = ro.soap_id
                WHERE ro.kunjungan_id = %s OR s.kunjungan_id = %s
            """, (kid, kid))
            rad_row = cur.fetchone()

            diagnostik_parts = []
            if lab_row and lab_row[0]:
                diagnostik_parts.append(f"Lab: {lab_row[0]}")
            if rad_row and rad_row[0]:
                diagnostik_parts.append(f"Radiologi: {rad_row[0]}")

            # Tindakan medis
            cur.execute("""
                SELECT STRING_AGG(t.tindakan_nama, ', ')
                FROM kunjungan_detail kd
                JOIN tindakan_mst t ON t.tindakan_id = kd.tindakan_id
                WHERE kd.kunjungan_id = %s
            """, (kid,))
            tind_row = cur.fetchone()

            results.append({
                "kunjungan_id": kid,
                "pasien_id": v[1],
                "nomor_kunjungan": v[2],
                "tgl_masuk": v[3],
                "no_rm": v[4],
                "nama_lengkap": v[5],
                "tanggal_lahir": v[6] or "-",
                "jenis_kelamin": v[7] or "-",
                "umur": v[8],
                "dpjp": v[9] or "",
                "ttd_dokter": v[10] or "",
                "ruang_asal": v[11],
                "keluhan": keluhan,
                "riwayat_alergi": alergi,
                "kesadaran": kesadaran,
                "gcs": gcs,
                "td": td,
                "nadi": nadi,
                "rr": rr,
                "suhu": suhu,
                "spo2": spo2,
                "catatan_fisik": catatan_fisik,
                "diagnosa": diagnosa,
                "pemeriksaan_diagnostik": " | ".join(diagnostik_parts),
                "tindakan_medis": tind_row[0] if tind_row and tind_row[0] else "",
                "terapi_oral": terapi_oral,
            })

        return jsonify({"success": True, "data": results})
    finally:
        cur.close()
        conn.close()


@transfer_intra_rs_bp.route("/api/klinik/transfer-intra-rs/list", methods=["GET"])
def list_transfer_intra_rs():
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
                t.transfer_id,
                TO_CHAR(t.tgl_jam_pindah, 'YYYY-MM-DD HH24:MI') AS tgl_pindah,
                p.no_rm,
                p.nama_lengkap,
                COALESCE(t.ruang_asal, '-') AS ruang_asal,
                COALESCE(t.pindah_ke_ruang, '-') AS pindah_ke_ruang,
                COALESCE(t.diagnosa_sekarang, t.diagnosa_masuk, '-') AS diagnosa,
                COALESCE(t.kategori_transfer, 'Level 0') AS kategori_transfer,
                COALESCE(t.dpjp, '-') AS dpjp
            FROM transfer_intra_rs_trx t
            JOIN pasien_mst p ON p.pasien_id = t.pasien_id
            WHERE 1=1
        """
        params = []
        if start_date:
            query += " AND DATE(t.tgl_jam_pindah) >= %s"
            params.append(start_date)
        if end_date:
            query += " AND DATE(t.tgl_jam_pindah) <= %s"
            params.append(end_date)
        if search:
            like = f"%{search}%"
            query += " AND (p.no_rm ILIKE %s OR p.nama_lengkap ILIKE %s OR t.pindah_ke_ruang ILIKE %s OR t.diagnosa_sekarang ILIKE %s)"
            params.extend([like, like, like, like])

        query += " ORDER BY t.transfer_id DESC"
        cur.execute(query, tuple(params))
        rows = cur.fetchall()
        return jsonify({
            "success": True,
            "data": [
                {
                    "transfer_id": r[0],
                    "tgl_pindah": r[1] or "-",
                    "no_rm": r[2] or "-",
                    "nama_lengkap": r[3] or "-",
                    "ruang_asal": r[4] or "-",
                    "pindah_ke_ruang": r[5] or "-",
                    "diagnosa": r[6] or "-",
                    "kategori_transfer": r[7] or "Level 0",
                    "dpjp": r[8] or "-",
                }
                for r in rows
            ]
        })
    finally:
        cur.close()
        conn.close()


@transfer_intra_rs_bp.route("/api/klinik/transfer-intra-rs/<int:transfer_id>", methods=["GET"])
def get_transfer_intra_rs(transfer_id):
    if "role_id" not in session and "users_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    item = fetch_transfer_detail(transfer_id)
    if not item:
        return jsonify({"success": False, "message": "Data transfer tidak ditemukan"}), 404
    return jsonify({"success": True, "data": item})


@transfer_intra_rs_bp.route("/api/klinik/transfer-intra-rs/upsert", methods=["POST"])
def upsert_transfer_intra_rs():
    if "role_id" not in session and "users_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    data = request.get_json() or {}
    transfer_id = data.get("transfer_id")
    kunjungan_id = data.get("kunjungan_id") or None
    pasien_id = data.get("pasien_id")

    if not pasien_id:
        return jsonify({"success": False, "message": "Pasien wajib dipilih"}), 400

    values = []
    for col in TIR_COLUMNS:
        v = data.get(col)
        if col == "tgl_jam_pindah":
            values.append(v if v else None)
        else:
            values.append(v if v is not None else "")

    users_id = session.get("users_id")
    conn = get_db()
    cur = conn.cursor()
    try:
        if transfer_id:
            set_clause = ", ".join([f"{c} = %s" for c in ["kunjungan_id", "pasien_id", *TIR_COLUMNS]])
            cur.execute(f"""
                UPDATE transfer_intra_rs_trx
                SET {set_clause}, updated_at = NOW()
                WHERE transfer_id = %s
                RETURNING transfer_id
            """, (kunjungan_id, pasien_id, *values, transfer_id))
        else:
            cols_str = ", ".join(["kunjungan_id", "pasien_id", *TIR_COLUMNS, "created_by"])
            placeholders = ", ".join(["%s"] * (len(TIR_COLUMNS) + 3))
            cur.execute(f"""
                INSERT INTO transfer_intra_rs_trx ({cols_str})
                VALUES ({placeholders})
                RETURNING transfer_id
            """, (kunjungan_id, pasien_id, *values, users_id))

        saved_id = cur.fetchone()[0]
        conn.commit()
        return jsonify({
            "success": True,
            "transfer_id": saved_id,
            "message": "Formulir Transfer Intra RS berhasil disimpan"
        })
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "message": f"Gagal menyimpan: {str(e)}"}), 500
    finally:
        cur.close()
        conn.close()


@transfer_intra_rs_bp.route("/api/klinik/transfer-intra-rs/<int:transfer_id>", methods=["DELETE"])
def delete_transfer_intra_rs(transfer_id):
    if "role_id" not in session and "users_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("DELETE FROM transfer_intra_rs_trx WHERE transfer_id = %s", (transfer_id,))
        conn.commit()
        return jsonify({"success": True, "message": "Data transfer dihapus"})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "message": str(e)}), 500
    finally:
        cur.close()
        conn.close()
