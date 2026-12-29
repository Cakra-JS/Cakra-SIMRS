from datetime import date, datetime
import re
from flask import Blueprint, jsonify, request, session
from extensions.db import get_db

surat_kronologi_bp = Blueprint("surat_kronologi", __name__)

_ICD_TRAUMA_RE = re.compile(r"^([ST][0-9]{2}|[VWXY][0-9]{2})", re.IGNORECASE)


def _fmt_date(val):
    if val is None:
        return ""
    return val.strftime("%Y-%m-%d") if hasattr(val, "strftime") else str(val)[:10]


def _fmt_dt(val):
    if val is None:
        return ""
    return val.strftime("%Y-%m-%d %H:%M") if hasattr(val, "strftime") else str(val)


def _is_trauma_icd(kode):
    return bool(kode and _ICD_TRAUMA_RE.match(str(kode).strip()))


def _map_triase_to_jenis(jenis_triase):
    j = (jenis_triase or "").lower()
    if "lalu lintas" in j or "kll" in j:
        return "KLL_TUNGGAL"
    if "kerja" in j:
        return "KECELAKAAN_KERJA"
    if "rumah tangga" in j:
        return "RUMAH_TANGGA"
    return ""


def _get_session_petugas_name(cur, user_id):
    if not user_id:
        return session.get("nama_lengkap") or session.get("username") or ""
    cur.execute("""
        SELECT COALESCE(NULLIF(pg.nama_lengkap, ''), u.username, '')
        FROM users_mst u
        LEFT JOIN pegawai_mst pg ON pg.pegawai_id = u.pegawai_id
        WHERE u.users_id = %s
    """, (user_id,))
    row = cur.fetchone()
    return (row[0] if row and row[0] else None) or session.get("username") or ""


def fetch_surat_kronologi_context(kunjungan_id):
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT
                k.kunjungan_id,
                k.pasien_id,
                k.ruangan_id,
                k.nomor_kunjungan,
                k.tanggal_kunjungan,
                COALESCE(k.umur, ''),
                p.no_rm,
                p.nama_lengkap,
                COALESCE(p.nomor_identitas, ''),
                p.tanggal_lahir,
                COALESCE(p.jenis_kelamin, ''),
                COALESCE(p.alamat, ''),
                COALESCE(p.no_telepon, ''),
                COALESCE(p.nama_penanggung_jawab, ''),
                COALESCE(p.hp_penanggung_jawab, ''),
                COALESCE(cb.cara_bayar_nama, ''),
                COALESCE(pj.penjamin_nama, ''),
                COALESCE(d.nama_dokter, '-'),
                COALESCE(r.ruangan_nama, 'RAWAT DARURAT'),
                COALESCE(sep.no_kartu, ''),
                COALESCE(sep.no_sep, '')
            FROM kunjungan_trx k
            JOIN pasien_mst p ON p.pasien_id = k.pasien_id
            LEFT JOIN cara_bayar_mst cb ON cb.cara_bayar_id = k.cara_bayar_id
            LEFT JOIN penjamin_mst pj ON pj.penjamin_id = k.penjamin_id
            LEFT JOIN dokter_mst d ON d.dokter_id = k.dokter_id
            LEFT JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
            LEFT JOIN bpjs_sep_trx sep ON sep.kunjungan_id = k.kunjungan_id
            WHERE k.kunjungan_id = %s
            ORDER BY sep.sep_id DESC NULLS LAST
            LIMIT 1
        """, (kunjungan_id,))
        row = cur.fetchone()
        if not row:
            return None

        cara_bayar = row[15]
        penjamin = row[16]
        is_bpjs = "BPJS" in cara_bayar.upper() or "BPJS" in penjamin.upper() or bool(row[19] or row[20])

        pasien = {
            "kunjungan_id": row[0],
            "pasien_id": row[1],
            "ruangan_id": row[2],
            "nomor_kunjungan": row[3] or "-",
            "tanggal_kunjungan": _fmt_dt(row[4]),
            "umur": row[5] or "-",
            "no_rm": row[6] or "-",
            "nama_lengkap": row[7] or "-",
            "nik": row[8],
            "tanggal_lahir": _fmt_date(row[9]),
            "jenis_kelamin": row[10],
            "alamat": row[11],
            "no_telepon": row[12],
            "nama_penanggung_jawab": row[13],
            "hp_penanggung_jawab": row[14],
            "cara_bayar": cara_bayar or "-",
            "penjamin": penjamin or "-",
            "is_bpjs": is_bpjs,
            "nama_dokter": row[17],
            "nama_ruangan": row[18],
            "no_kartu_bpjs": row[19],
            "no_sep": row[20],
        }

        # Data triase (untuk auto-prefill & deteksi trauma)
        cur.execute("""
            SELECT is_trauma, jenis_kecelakaan, waktu_kejadian, lokasi_kejadian, mekanisme_trauma
            FROM triase_igd_trx
            WHERE kunjungan_id = %s
            ORDER BY triase_id DESC
            LIMIT 1
        """, (kunjungan_id,))
        tr = cur.fetchone()
        triase_info = {
            "is_trauma": bool(tr[0]) if tr else False,
            "jenis_kecelakaan": (tr[1] or "") if tr else "",
            "waktu_kejadian": _fmt_dt(tr[2]) if tr and tr[2] else "",
            "lokasi_kejadian": (tr[3] or "") if tr else "",
            "mekanisme_trauma": (tr[4] or "") if tr else "",
        }

        # Diagnosa ICD-10 kelompok cedera/eksternal (S00-T98 / V01-Y98)
        cur.execute("""
            SELECT dx.diagnosa_x_kode, dx.diagnosa_x_nama
            FROM soap_diagnosa_icd10_trx sd
            JOIN soap_trx s ON s.soap_id = sd.soap_id
            JOIN diagnosa_x_mst dx ON dx.diagnosa_x_id = sd.diagnosa_x_id
            WHERE s.kunjungan_id = %s
        """, (kunjungan_id,))
        trauma_diags = []
        for kode, nama in cur.fetchall():
            if _is_trauma_icd(kode):
                trauma_diags.append({"kode": kode, "nama": nama})

        # Existing surat kronologi
        cur.execute("""
            SELECT
                kronologi_id, no_kartu_bpjs, no_sep,
                pembuat_nama, pembuat_nik, pembuat_no_bpjs, pembuat_tgl_lahir, pembuat_umur,
                pembuat_alamat, pembuat_no_telp, pembuat_hubungan,
                jenis_kejadian, jenis_kejadian_detail, ada_laporan_polisi, nomor_laporan_polisi,
                tanggal_kejadian, jam_kejadian, lokasi_kejadian, uraian_kronologi,
                petugas_id, nama_petugas, kota_surat, tanggal_surat, created_at, updated_at
            FROM surat_kronologi_trx
            WHERE kunjungan_id = %s AND status = TRUE
            LIMIT 1
        """, (kunjungan_id,))
        sk = cur.fetchone()

        default_petugas = _get_session_petugas_name(cur, session.get("user_id"))
        if sk:
            kronologi = {
                "kronologi_id": sk[0],
                "no_kartu_bpjs": sk[1] or pasien["no_kartu_bpjs"],
                "no_sep": sk[2] or pasien["no_sep"],
                "pembuat_nama": sk[3] or "",
                "pembuat_nik": sk[4] or "",
                "pembuat_no_bpjs": sk[5] or "",
                "pembuat_tgl_lahir": _fmt_date(sk[6]),
                "pembuat_umur": sk[7] or "",
                "pembuat_alamat": sk[8] or "",
                "pembuat_no_telp": sk[9] or "",
                "pembuat_hubungan": sk[10] or "Pasien Sendiri",
                "jenis_kejadian": sk[11] or "",
                "jenis_kejadian_detail": sk[12] or "",
                "ada_laporan_polisi": sk[13] or "TIDAK_PERLU",
                "nomor_laporan_polisi": sk[14] or "",
                "tanggal_kejadian": _fmt_date(sk[15]),
                "jam_kejadian": sk[16] or "",
                "lokasi_kejadian": sk[17] or "",
                "uraian_kronologi": sk[18] or "",
                "petugas_id": sk[19],
                "nama_petugas": sk[20] or default_petugas,
                "kota_surat": sk[21] or "CILACAP",
                "tanggal_surat": _fmt_date(sk[22]) or date.today().strftime("%Y-%m-%d"),
                "created_at": _fmt_dt(sk[23]),
                "updated_at": _fmt_dt(sk[24]),
            }
        else:
            tgl_kej = ""
            jam_kej = ""
            if triase_info["waktu_kejadian"] and " " in triase_info["waktu_kejadian"]:
                tgl_kej, jam_kej = triase_info["waktu_kejadian"].split(" ", 1)
            kronologi = {
                "kronologi_id": None,
                "no_kartu_bpjs": pasien["no_kartu_bpjs"],
                "no_sep": pasien["no_sep"],
                "pembuat_nama": pasien["nama_penanggung_jawab"] or pasien["nama_lengkap"],
                "pembuat_nik": pasien["nik"] if not pasien["nama_penanggung_jawab"] else "",
                "pembuat_no_bpjs": pasien["no_kartu_bpjs"] if not pasien["nama_penanggung_jawab"] else "",
                "pembuat_tgl_lahir": pasien["tanggal_lahir"] if not pasien["nama_penanggung_jawab"] else "",
                "pembuat_umur": pasien["umur"] if not pasien["nama_penanggung_jawab"] else "",
                "pembuat_alamat": pasien["alamat"],
                "pembuat_no_telp": pasien["hp_penanggung_jawab"] or pasien["no_telepon"],
                "pembuat_hubungan": "Penanggung Jawab" if pasien["nama_penanggung_jawab"] else "Pasien Sendiri",
                "jenis_kejadian": _map_triase_to_jenis(triase_info["jenis_kecelakaan"]),
                "jenis_kejadian_detail": "",
                "ada_laporan_polisi": "BELUM",
                "nomor_laporan_polisi": "",
                "tanggal_kejadian": tgl_kej,
                "jam_kejadian": jam_kej[:5] if jam_kej else "",
                "lokasi_kejadian": triase_info["lokasi_kejadian"],
                "uraian_kronologi": triase_info["mekanisme_trauma"],
                "petugas_id": session.get("user_id"),
                "nama_petugas": default_petugas,
                "kota_surat": "CILACAP",
                "tanggal_surat": date.today().strftime("%Y-%m-%d"),
                "created_at": "",
                "updated_at": "",
            }

        return {
            "pasien": pasien,
            "triase": triase_info,
            "trauma_diagnosa": trauma_diags,
            "butuh_kronologi": bool(is_bpjs and (triase_info["is_trauma"] or len(trauma_diags) > 0)),
            "kronologi": kronologi,
        }
    finally:
        cur.close()
        conn.close()


@surat_kronologi_bp.route("/api/rawat_darurat/surat_kronologi/list", methods=["GET"])
def list_surat_kronologi():
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    q = (request.args.get("q") or "").strip()
    status_filter = (request.args.get("status") or "all").strip().lower()
    today_str = date.today().strftime("%Y-%m-%d")
    tgl_dari = (request.args.get("tanggal_dari") or today_str).strip()
    tgl_sampai = (request.args.get("tanggal_sampai") or today_str).strip()
    try:
        limit = min(max(int(request.args.get("limit") or 50), 1), 200)
    except (ValueError, TypeError):
        limit = 50

    conn = get_db()
    cur = conn.cursor()
    try:
        where_clauses = [
            "k.ruangan_id = 2",
            "k.instalasi_id = 2",
            "k.batal_periksa_id IS NULL",
            "DATE(k.tanggal_kunjungan) BETWEEN %s AND %s",
        ]
        params = [tgl_dari, tgl_sampai]

        if q:
            like = f"%{q}%"
            where_clauses.append(
                "(p.no_rm ILIKE %s OR p.nama_lengkap ILIKE %s OR k.nomor_kunjungan ILIKE %s OR COALESCE(sep.no_sep, '') ILIKE %s OR COALESCE(sep.no_kartu, '') ILIKE %s)"
            )
            params.extend([like, like, like, like, like])

        if status_filter == "sudah":
            where_clauses.append("sk.kronologi_id IS NOT NULL")
        elif status_filter == "belum":
            where_clauses.append("sk.kronologi_id IS NULL")
        elif status_filter == "wajib_bpjs":
            where_clauses.append(
                "(UPPER(COALESCE(cb.cara_bayar_nama, '')) LIKE '%BPJS%' OR UPPER(COALESCE(pj.penjamin_nama, '')) LIKE '%BPJS%') "
                "AND (COALESCE(tr.is_trauma, FALSE) = TRUE OR EXISTS ("
                "SELECT 1 FROM soap_diagnosa_icd10_trx sd "
                "JOIN soap_trx s ON s.soap_id = sd.soap_id "
                "JOIN diagnosa_x_mst dx ON dx.diagnosa_x_id = sd.diagnosa_x_id "
                "WHERE s.kunjungan_id = k.kunjungan_id AND dx.diagnosa_x_kode ~* '^([ST][0-9]{2}|[VWXY][0-9]{2})'))"
            )

        where_sql = " AND ".join(where_clauses)
        params.append(limit)

        cur.execute(f"""
            SELECT
                k.kunjungan_id,
                k.nomor_kunjungan,
                k.tanggal_kunjungan,
                p.no_rm,
                p.nama_lengkap,
                COALESCE(cb.cara_bayar_nama, '-') AS cara_bayar,
                COALESCE(sep.no_kartu, '') AS no_kartu,
                COALESCE(sep.no_sep, '') AS no_sep,
                COALESCE(tr.is_trauma, FALSE) AS is_trauma,
                sk.kronologi_id,
                COALESCE(sk.jenis_kejadian, '') AS jenis_kejadian,
                sk.tanggal_kejadian,
                COALESCE(sk.jam_kejadian, '') AS jam_kejadian,
                COALESCE(sk.lokasi_kejadian, '') AS lokasi_kejadian,
                COALESCE(sk.nama_petugas, '') AS nama_petugas,
                EXISTS (
                    SELECT 1 FROM soap_diagnosa_icd10_trx sd
                    JOIN soap_trx s ON s.soap_id = sd.soap_id
                    JOIN diagnosa_x_mst dx ON dx.diagnosa_x_id = sd.diagnosa_x_id
                    WHERE s.kunjungan_id = k.kunjungan_id
                      AND dx.diagnosa_x_kode ~* '^([ST][0-9]{{2}}|[VWXY][0-9]{{2}})'
                ) AS has_trauma_icd
            FROM kunjungan_trx k
            JOIN pasien_mst p ON p.pasien_id = k.pasien_id
            LEFT JOIN cara_bayar_mst cb ON cb.cara_bayar_id = k.cara_bayar_id
            LEFT JOIN penjamin_mst pj ON pj.penjamin_id = k.penjamin_id
            LEFT JOIN LATERAL (
                SELECT no_kartu, no_sep FROM bpjs_sep_trx
                WHERE kunjungan_id = k.kunjungan_id
                ORDER BY sep_id DESC LIMIT 1
            ) sep ON TRUE
            LEFT JOIN LATERAL (
                SELECT is_trauma FROM triase_igd_trx
                WHERE kunjungan_id = k.kunjungan_id
                ORDER BY triase_id DESC LIMIT 1
            ) tr ON TRUE
            LEFT JOIN surat_kronologi_trx sk
                ON sk.kunjungan_id = k.kunjungan_id AND sk.status = TRUE
            WHERE {where_sql}
            ORDER BY k.tanggal_kunjungan DESC, k.kunjungan_id DESC
            LIMIT %s
        """, params)

        rows = []
        for r in cur.fetchall():
            is_bpjs = "BPJS" in (r[5] or "").upper() or bool(r[6] or r[7])
            butuh = bool(is_bpjs and (r[8] or r[15]))
            rows.append({
                "kunjungan_id": r[0],
                "nomor_kunjungan": r[1] or "-",
                "tanggal_kunjungan": _fmt_dt(r[2]),
                "no_rm": r[3] or "-",
                "nama_lengkap": r[4] or "-",
                "cara_bayar": r[5],
                "is_bpjs": is_bpjs,
                "no_kartu": r[6],
                "no_sep": r[7],
                "is_trauma": bool(r[8]),
                "has_trauma_icd": bool(r[15]),
                "butuh_kronologi": butuh,
                "kronologi_id": r[9],
                "sudah_diisi": r[9] is not None,
                "jenis_kejadian": r[10],
                "tanggal_kejadian": _fmt_date(r[11]),
                "jam_kejadian": r[12],
                "lokasi_kejadian": r[13],
                "nama_petugas": r[14],
            })

        return jsonify({"success": True, "data": rows})
    finally:
        cur.close()
        conn.close()


@surat_kronologi_bp.route("/api/rawat_darurat/surat_kronologi/<int:kunjungan_id>", methods=["GET"])
def get_surat_kronologi(kunjungan_id):
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    ctx = fetch_surat_kronologi_context(kunjungan_id)
    if not ctx:
        return jsonify({"success": False, "message": "Kunjungan tidak ditemukan"}), 404
    return jsonify({"success": True, **ctx})


@surat_kronologi_bp.route("/api/rawat_darurat/surat_kronologi/save", methods=["POST"])
def save_surat_kronologi():
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    data = request.get_json(silent=True) or {}
    kunjungan_id = data.get("kunjungan_id")
    if not kunjungan_id:
        return jsonify({"success": False, "message": "kunjungan_id wajib diisi"}), 400

    jenis_kejadian = (data.get("jenis_kejadian") or "").strip()
    uraian_kronologi = (data.get("uraian_kronologi") or "").strip()
    if not jenis_kejadian:
        return jsonify({"success": False, "message": "Pilih jenis kejadian terlebih dahulu"}), 400
    if not uraian_kronologi:
        return jsonify({"success": False, "message": "Uraian kronologi kejadian wajib diisi"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT k.pasien_id, k.ruangan_id, p.no_rm
            FROM kunjungan_trx k
            JOIN pasien_mst p ON p.pasien_id = k.pasien_id
            WHERE k.kunjungan_id = %s
        """, (kunjungan_id,))
        krow = cur.fetchone()
        if not krow:
            return jsonify({"success": False, "message": "Data kunjungan tidak ditemukan"}), 404

        pasien_id, ruangan_id, no_rm = krow
        petugas_id = session.get("user_id")
        nama_petugas = (data.get("nama_petugas") or "").strip() or _get_session_petugas_name(cur, petugas_id)
        tgl_lahir = (data.get("pembuat_tgl_lahir") or "").strip() or None
        tgl_kej = (data.get("tanggal_kejadian") or "").strip() or None
        tgl_surat = (data.get("tanggal_surat") or "").strip() or date.today().strftime("%Y-%m-%d")

        cur.execute("""
            INSERT INTO surat_kronologi_trx (
                kunjungan_id, pasien_id, ruangan_id, no_rm,
                no_kartu_bpjs, no_sep,
                pembuat_nama, pembuat_nik, pembuat_no_bpjs, pembuat_tgl_lahir, pembuat_umur,
                pembuat_alamat, pembuat_no_telp, pembuat_hubungan,
                jenis_kejadian, jenis_kejadian_detail, ada_laporan_polisi, nomor_laporan_polisi,
                tanggal_kejadian, jam_kejadian, lokasi_kejadian, uraian_kronologi,
                petugas_id, nama_petugas, kota_surat, tanggal_surat, status, updated_at
            )
            VALUES (
                %s, %s, %s, %s,
                %s, %s,
                %s, %s, %s, %s, %s,
                %s, %s, %s,
                %s, %s, %s, %s,
                %s, %s, %s, %s,
                %s, %s, %s, %s, TRUE, CURRENT_TIMESTAMP
            )
            ON CONFLICT (kunjungan_id) DO UPDATE SET
                no_kartu_bpjs = EXCLUDED.no_kartu_bpjs,
                no_sep = EXCLUDED.no_sep,
                pembuat_nama = EXCLUDED.pembuat_nama,
                pembuat_nik = EXCLUDED.pembuat_nik,
                pembuat_no_bpjs = EXCLUDED.pembuat_no_bpjs,
                pembuat_tgl_lahir = EXCLUDED.pembuat_tgl_lahir,
                pembuat_umur = EXCLUDED.pembuat_umur,
                pembuat_alamat = EXCLUDED.pembuat_alamat,
                pembuat_no_telp = EXCLUDED.pembuat_no_telp,
                pembuat_hubungan = EXCLUDED.pembuat_hubungan,
                jenis_kejadian = EXCLUDED.jenis_kejadian,
                jenis_kejadian_detail = EXCLUDED.jenis_kejadian_detail,
                ada_laporan_polisi = EXCLUDED.ada_laporan_polisi,
                nomor_laporan_polisi = EXCLUDED.nomor_laporan_polisi,
                tanggal_kejadian = EXCLUDED.tanggal_kejadian,
                jam_kejadian = EXCLUDED.jam_kejadian,
                lokasi_kejadian = EXCLUDED.lokasi_kejadian,
                uraian_kronologi = EXCLUDED.uraian_kronologi,
                petugas_id = EXCLUDED.petugas_id,
                nama_petugas = EXCLUDED.nama_petugas,
                kota_surat = EXCLUDED.kota_surat,
                tanggal_surat = EXCLUDED.tanggal_surat,
                status = TRUE,
                updated_at = CURRENT_TIMESTAMP
            RETURNING kronologi_id
        """, (
            kunjungan_id, pasien_id, ruangan_id, no_rm,
            (data.get("no_kartu_bpjs") or "").strip(),
            (data.get("no_sep") or "").strip(),
            (data.get("pembuat_nama") or "").strip(),
            (data.get("pembuat_nik") or "").strip(),
            (data.get("pembuat_no_bpjs") or "").strip(),
            tgl_lahir,
            (data.get("pembuat_umur") or "").strip(),
            (data.get("pembuat_alamat") or "").strip(),
            (data.get("pembuat_no_telp") or "").strip(),
            (data.get("pembuat_hubungan") or "").strip(),
            jenis_kejadian,
            (data.get("jenis_kejadian_detail") or "").strip(),
            (data.get("ada_laporan_polisi") or "TIDAK_PERLU").strip(),
            (data.get("nomor_laporan_polisi") or "").strip(),
            tgl_kej,
            (data.get("jam_kejadian") or "").strip(),
            (data.get("lokasi_kejadian") or "").strip(),
            uraian_kronologi,
            petugas_id,
            nama_petugas,
            (data.get("kota_surat") or "CILACAP").strip(),
            tgl_surat,
        ))
        kronologi_id = cur.fetchone()[0]
        conn.commit()
        return jsonify({"success": True, "kronologi_id": kronologi_id})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "message": str(e)}), 500
    finally:
        cur.close()
        conn.close()
