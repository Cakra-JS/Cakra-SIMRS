from datetime import datetime
from flask import Blueprint, jsonify, request, session
from extensions.db import get_db
from routes.api.admin.monitoring_bpjs import log_bpjs_bridging

sep_surat_kontrol_bp = Blueprint("sep_surat_kontrol_bp", __name__)


def _gen_nomor_surat_kontrol(cur):
    prefix = datetime.now().strftime("SK-%Y%m%d-")
    cur.execute("SELECT COUNT(*) FROM surat_kontrol_klinik_trx WHERE nomor_surat LIKE %s", (prefix + "%",))
    seq = (cur.fetchone()[0] or 0) + 1
    return f"{prefix}{seq:04d}"


def fetch_surat_kontrol_context(kunjungan_id):
    """Ambil data Surat Kontrol beserta konteks pasien, SEP, rencana_kontrol_trx, dan diagnosa SOAP."""
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT
                k.kunjungan_id, k.pasien_id, k.nomor_kunjungan,
                TO_CHAR(k.tanggal_kunjungan, 'YYYY-MM-DD') AS tgl_kunjungan,
                p.no_rm, p.nama_lengkap,
                TO_CHAR(p.tanggal_lahir, 'YYYY-MM-DD') AS tanggal_lahir,
                p.jenis_kelamin, COALESCE(p.alamat, '-') AS alamat,
                COALESCE(r.ruangan_nama, '-') AS ruangan_asal,
                TRIM(COALESCE(d.gelar_depan || ' ', '') || COALESCE(d.nama_dokter, '') || COALESCE(' ' || d.gelar_belakang, '')) AS dokter_asal,
                COALESCE(d.tanda_tangan, '') AS dokter_ttd_master,
                COALESCE(pen.penjamin_nama, '-') AS penjamin_nama
            FROM kunjungan_trx k
            JOIN pasien_mst p ON p.pasien_id = k.pasien_id
            LEFT JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
            LEFT JOIN dokter_mst d ON d.dokter_id = k.dokter_id
            LEFT JOIN penjamin_mst pen ON pen.penjamin_id = k.penjamin_id
            WHERE k.kunjungan_id = %s
        """, (kunjungan_id,))
        v = cur.fetchone()
        if not v:
            return None

        # Ambil SEP jika ada
        cur.execute("""
            SELECT no_sep, no_kartu, TO_CHAR(tgl_sep, 'YYYY-MM-DD'), status_validasi
            FROM bpjs_sep_trx WHERE kunjungan_id = %s
        """, (kunjungan_id,))
        sep_row = cur.fetchone()

        # Ambil rencana_kontrol_trx jika sudah dibuat lewat Tindak Lanjut
        cur.execute("""
            SELECT
                TO_CHAR(rk.tanggal_kontrol, 'YYYY-MM-DD'),
                COALESCE(ru.ruangan_nama, ''),
                TRIM(COALESCE(dk.gelar_depan || ' ', '') || COALESCE(dk.nama_dokter, '') || COALESCE(' ' || dk.gelar_belakang, '')),
                COALESCE(rk.keterangan, ''),
                COALESCE(rk.nomor_rencana_kontrol, '')
            FROM rencana_kontrol_trx rk
            LEFT JOIN ruangan_mst ru ON ru.ruangan_id = rk.ruangan_id
            LEFT JOIN dokter_mst dk ON dk.dokter_id = rk.dokter_id
            WHERE rk.kunjungan_asal_id = %s
            ORDER BY rk.rencana_kontrol_id DESC
            LIMIT 1
        """, (kunjungan_id,))
        rk_row = cur.fetchone()

        # Diagnosa dari SOAP terbaru
        cur.execute("""
            SELECT STRING_AGG(dx.diagnosa_x_kode || ' - ' || dx.diagnosa_x_nama, '; ')
            FROM soap_trx s
            JOIN soap_diagnosa_icd10_trx sd ON sd.soap_id = s.soap_id
            JOIN diagnosa_x_mst dx ON dx.diagnosa_x_id = sd.diagnosa_x_id
            WHERE s.kunjungan_id = %s
        """, (kunjungan_id,))
        diag_row = cur.fetchone()

        # Daftar poli & dokter untuk dropdown
        cur.execute("SELECT ruangan_nama FROM ruangan_mst WHERE instalasi_id = 1 AND status = TRUE ORDER BY ruangan_nama")
        poli_list = [r[0] for r in cur.fetchall()]
        cur.execute("SELECT TRIM(COALESCE(gelar_depan || ' ', '') || nama_dokter || COALESCE(' ' || gelar_belakang, '')) FROM dokter_mst WHERE status = TRUE ORDER BY nama_dokter")
        dokter_list = [d[0] for d in cur.fetchall()]

        # Surat Kontrol yang sudah tersimpan
        cur.execute("""
            SELECT surat_kontrol_id, nomor_surat, no_sep, no_kartu,
                   TO_CHAR(tanggal_kontrol, 'YYYY-MM-DD'),
                   poli_tujuan, dokter_tujuan, diagnosa, rencana_tindak_lanjut, ttd_dokter
            FROM surat_kontrol_klinik_trx
            WHERE kunjungan_id = %s
        """, (kunjungan_id,))
        sk_row = cur.fetchone()

        sk_data = None
        if sk_row:
            sk_data = {
                "surat_kontrol_id": sk_row[0],
                "nomor_surat": sk_row[1],
                "no_sep": sk_row[2] or "",
                "no_kartu": sk_row[3] or "",
                "tanggal_kontrol": sk_row[4] or "",
                "poli_tujuan": sk_row[5] or "",
                "dokter_tujuan": sk_row[6] or "",
                "diagnosa": sk_row[7] or "",
                "rencana_tindak_lanjut": sk_row[8] or "",
                "ttd_dokter": sk_row[9] or "",
            }

        return {
            "exists": sk_data is not None,
            "pasien": {
                "kunjungan_id": v[0],
                "pasien_id": v[1],
                "nomor_kunjungan": v[2],
                "tgl_kunjungan": v[3],
                "no_rm": v[4],
                "nama_lengkap": v[5],
                "tanggal_lahir": v[6] or "-",
                "jenis_kelamin": v[7] or "-",
                "alamat": v[8],
                "ruangan_asal": v[9],
                "dokter_asal": v[10] or "",
                "dokter_ttd_master": v[11] or "",
                "penjamin_nama": v[12],
                "default_no_sep": sep_row[0] if sep_row else "",
                "default_no_kartu": sep_row[1] if sep_row else "",
                "default_tgl_kontrol": rk_row[0] if rk_row else "",
                "default_poli_tujuan": (rk_row[1] if rk_row and rk_row[1] else v[9]),
                "default_dokter_tujuan": (rk_row[2] if rk_row and rk_row[2] else v[10]),
                "default_keterangan": rk_row[3] if rk_row else "",
                "default_diagnosa": diag_row[0] if diag_row and diag_row[0] else "",
            },
            "poli_list": poli_list,
            "dokter_list": dokter_list,
            "surat_kontrol": sk_data,
        }
    finally:
        cur.close()
        conn.close()


@sep_surat_kontrol_bp.route("/api/klinik/sep/<int:kunjungan_id>", methods=["GET"])
def get_sep_kunjungan(kunjungan_id):
    if "role_id" not in session and "users_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT k.kunjungan_id, k.pasien_id, k.nomor_kunjungan,
                   p.no_rm, p.nama_lengkap, COALESCE(pen.penjamin_nama, '-') AS penjamin,
                   COALESCE(r.ruangan_nama, '-') AS ruangan_nama
            FROM kunjungan_trx k
            JOIN pasien_mst p ON p.pasien_id = k.pasien_id
            LEFT JOIN penjamin_mst pen ON pen.penjamin_id = k.penjamin_id
            LEFT JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
            WHERE k.kunjungan_id = %s
        """, (kunjungan_id,))
        v = cur.fetchone()
        if not v:
            return jsonify({"success": False, "message": "Kunjungan tidak ditemukan"}), 404

        cur.execute("""
            SELECT sep_id, no_sep, TO_CHAR(tgl_sep, 'YYYY-MM-DD'), no_kartu,
                   jenis_pelayanan, poli_tujuan, diagnosa_awal, status_validasi, catatan
            FROM bpjs_sep_trx WHERE kunjungan_id = %s
        """, (kunjungan_id,))
        s = cur.fetchone()

        return jsonify({
            "success": True,
            "exists": s is not None,
            "pasien": {
                "kunjungan_id": v[0],
                "pasien_id": v[1],
                "nomor_kunjungan": v[2],
                "no_rm": v[3],
                "nama_lengkap": v[4],
                "penjamin": v[5],
                "ruangan_nama": v[6],
            },
            "sep": {
                "sep_id": s[0],
                "no_sep": s[1] or "",
                "tgl_sep": s[2] or "",
                "no_kartu": s[3] or "",
                "jenis_pelayanan": s[4] or "Rawat Jalan",
                "poli_tujuan": s[5] or v[6],
                "diagnosa_awal": s[6] or "",
                "status_validasi": s[7] or "TERCATAT",
                "catatan": s[8] or "",
            } if s else None
        })
    finally:
        cur.close()
        conn.close()


@sep_surat_kontrol_bp.route("/api/klinik/sep/upsert", methods=["POST"])
def upsert_sep_kunjungan():
    if "role_id" not in session and "users_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    data = request.get_json() or {}
    kunjungan_id = data.get("kunjungan_id")
    pasien_id = data.get("pasien_id")
    no_sep = (data.get("no_sep") or "").strip()

    if not kunjungan_id or not pasien_id:
        return jsonify({"success": False, "message": "kunjungan_id dan pasien_id wajib diisi"}), 400
    if not no_sep:
        return jsonify({"success": False, "message": "Nomor SEP wajib diisi"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            INSERT INTO bpjs_sep_trx (
                kunjungan_id, pasien_id, no_sep, tgl_sep, no_kartu,
                jenis_pelayanan, poli_tujuan, diagnosa_awal, status_validasi, catatan, created_by
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            ON CONFLICT (kunjungan_id) DO UPDATE SET
                no_sep = EXCLUDED.no_sep,
                tgl_sep = EXCLUDED.tgl_sep,
                no_kartu = EXCLUDED.no_kartu,
                jenis_pelayanan = EXCLUDED.jenis_pelayanan,
                poli_tujuan = EXCLUDED.poli_tujuan,
                diagnosa_awal = EXCLUDED.diagnosa_awal,
                status_validasi = EXCLUDED.status_validasi,
                catatan = EXCLUDED.catatan,
                updated_at = NOW()
            RETURNING sep_id
        """, (
            kunjungan_id,
            pasien_id,
            no_sep,
            data.get("tgl_sep") or None,
            (data.get("no_kartu") or "").strip(),
            data.get("jenis_pelayanan") or "Rawat Jalan",
            (data.get("poli_tujuan") or "").strip(),
            (data.get("diagnosa_awal") or "").strip(),
            data.get("status_validasi") or "TERCATAT",
            (data.get("catatan") or "").strip(),
            session.get("users_id")
        ))
        sep_id = cur.fetchone()[0]
        conn.commit()
        log_bpjs_bridging(
            layanan="SEP",
            endpoint="/api/klinik/sep/upsert",
            method="POST",
            kunjungan_id=data.get("kunjungan_id"),
            no_kartu=data.get("no_kartu") or "",
            no_sep=data.get("no_sep") or "",
            http_status=200,
            bpjs_code="200",
            status_hasil="SUKSES",
            pesan_singkat=f"SEP {data.get('no_sep') or '-'} berhasil disimpan ({data.get('status_validasi') or 'TERCATAT'}).",
            request_payload=data,
            response_payload={"success": True, "sep_id": sep_id},
        )
        return jsonify({"success": True, "sep_id": sep_id, "message": "Informasi SEP berhasil disimpan"})
    except Exception as e:
        conn.rollback()
        log_bpjs_bridging(
            layanan="SEP",
            endpoint="/api/klinik/sep/upsert",
            method="POST",
            kunjungan_id=data.get("kunjungan_id"),
            no_kartu=data.get("no_kartu") or "",
            no_sep=data.get("no_sep") or "",
            http_status=500,
            bpjs_code="500",
            status_hasil="GAGAL",
            pesan_singkat=f"Gagal simpan SEP: {str(e)}",
            request_payload=data,
            response_payload={"error": str(e)},
        )
        return jsonify({"success": False, "message": str(e)}), 500
    finally:
        cur.close()
        conn.close()


@sep_surat_kontrol_bp.route("/api/klinik/surat-kontrol/<int:kunjungan_id>", methods=["GET"])
def get_surat_kontrol_kunjungan(kunjungan_id):
    if "role_id" not in session and "users_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    ctx = fetch_surat_kontrol_context(kunjungan_id)
    if not ctx:
        return jsonify({"success": False, "message": "Kunjungan tidak ditemukan"}), 404
    return jsonify({"success": True, **ctx})


@sep_surat_kontrol_bp.route("/api/klinik/surat-kontrol/upsert", methods=["POST"])
def upsert_surat_kontrol_kunjungan():
    if "role_id" not in session and "users_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    data = request.get_json() or {}
    kunjungan_id = data.get("kunjungan_id")
    pasien_id = data.get("pasien_id")
    tanggal_kontrol = data.get("tanggal_kontrol")

    if not kunjungan_id or not pasien_id:
        return jsonify({"success": False, "message": "kunjungan_id dan pasien_id wajib diisi"}), 400
    if not tanggal_kontrol:
        return jsonify({"success": False, "message": "Tanggal rencana kontrol wajib diisi"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        nomor_surat = (data.get("nomor_surat") or "").strip() or _gen_nomor_surat_kontrol(cur)
        cur.execute("""
            INSERT INTO surat_kontrol_klinik_trx (
                kunjungan_id, pasien_id, nomor_surat, no_sep, no_kartu,
                tanggal_kontrol, poli_tujuan, dokter_tujuan, diagnosa,
                rencana_tindak_lanjut, ttd_dokter, created_by
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            ON CONFLICT (kunjungan_id) DO UPDATE SET
                nomor_surat = EXCLUDED.nomor_surat,
                no_sep = EXCLUDED.no_sep,
                no_kartu = EXCLUDED.no_kartu,
                tanggal_kontrol = EXCLUDED.tanggal_kontrol,
                poli_tujuan = EXCLUDED.poli_tujuan,
                dokter_tujuan = EXCLUDED.dokter_tujuan,
                diagnosa = EXCLUDED.diagnosa,
                rencana_tindak_lanjut = EXCLUDED.rencana_tindak_lanjut,
                ttd_dokter = EXCLUDED.ttd_dokter,
                updated_at = NOW()
            RETURNING surat_kontrol_id
        """, (
            kunjungan_id,
            pasien_id,
            nomor_surat,
            (data.get("no_sep") or "").strip(),
            (data.get("no_kartu") or "").strip(),
            tanggal_kontrol,
            (data.get("poli_tujuan") or "").strip(),
            (data.get("dokter_tujuan") or "").strip(),
            (data.get("diagnosa") or "").strip(),
            (data.get("rencana_tindak_lanjut") or "").strip(),
            data.get("ttd_dokter") or "",
            session.get("users_id")
        ))
        sk_id = cur.fetchone()[0]
        conn.commit()
        log_bpjs_bridging(
            layanan="SURAT_KONTROL",
            endpoint="/api/klinik/surat-kontrol/upsert",
            method="POST",
            kunjungan_id=data.get("kunjungan_id"),
            no_kartu=data.get("no_kartu") or "",
            no_sep=data.get("no_sep") or "",
            http_status=200,
            bpjs_code="200",
            status_hasil="SUKSES",
            pesan_singkat=f"Surat Kontrol {nomor_surat} berhasil disimpan.",
            request_payload=data,
            response_payload={"success": True, "surat_kontrol_id": sk_id, "nomor_surat": nomor_surat},
        )
        return jsonify({
            "success": True,
            "surat_kontrol_id": sk_id,
            "nomor_surat": nomor_surat,
            "message": "Surat Kontrol berhasil disimpan"
        })
    except Exception as e:
        conn.rollback()
        log_bpjs_bridging(
            layanan="SURAT_KONTROL",
            endpoint="/api/klinik/surat-kontrol/upsert",
            method="POST",
            kunjungan_id=data.get("kunjungan_id"),
            no_kartu=data.get("no_kartu") or "",
            no_sep=data.get("no_sep") or "",
            http_status=500,
            bpjs_code="500",
            status_hasil="GAGAL",
            pesan_singkat=f"Gagal simpan Surat Kontrol: {str(e)}",
            request_payload=data,
            response_payload={"error": str(e)},
        )
        return jsonify({"success": False, "message": str(e)}), 500
    finally:
        cur.close()
        conn.close()
