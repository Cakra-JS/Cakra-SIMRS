from datetime import date
from flask import Blueprint, jsonify, request, session
from extensions.db import get_db

pemberian_obat_bp = Blueprint("pemberian_obat", __name__)


def _fmt_date(val):
    if val is None:
        return ""
    return val.strftime("%Y-%m-%d") if hasattr(val, "strftime") else str(val)[:10]


def _fmt_time(val):
    if val is None:
        return ""
    return val.strftime("%H:%M") if hasattr(val, "strftime") else str(val)[:5]


def _initials(name):
    parts = [p for p in (name or "").strip().split() if p]
    if not parts:
        return "-"
    if len(parts) == 1:
        return parts[0][:4].upper()
    return "".join(p[0].upper() for p in parts[:3])


def _get_petugas_nama(cur, user_id):
    if not user_id:
        return session.get("nama_lengkap") or session.get("username") or "-"
    cur.execute("""
        SELECT COALESCE(NULLIF(pg.nama_lengkap, ''), u.username, '-')
        FROM users_mst u
        LEFT JOIN pegawai_mst pg ON pg.pegawai_id = u.pegawai_id
        WHERE u.users_id = %s
    """, (user_id,))
    row = cur.fetchone()
    return (row[0] if row and row[0] else None) or session.get("username") or "-"


def _ensure_header(cur, kunjungan_id, catatan_alergi=None):
    cur.execute("""
        SELECT pasien_id, ruangan_id
        FROM kunjungan_trx
        WHERE kunjungan_id = %s
    """, (kunjungan_id,))
    krow = cur.fetchone()
    if not krow:
        return None
    pasien_id, ruangan_id = krow

    cur.execute("""
        SELECT pemberian_trx_id
        FROM pemberian_obat_trx
        WHERE kunjungan_id = %s
    """, (kunjungan_id,))
    existing = cur.fetchone()
    if existing:
        return existing[0]

    if catatan_alergi is None:
        cur.execute("""
            SELECT COALESCE(riwayat_alergi, '')
            FROM triase_igd_trx
            WHERE kunjungan_id = %s
            ORDER BY triase_id DESC
            LIMIT 1
        """, (kunjungan_id,))
        tr = cur.fetchone()
        catatan_alergi = (tr[0] or "").strip() if tr else ""

    cur.execute("""
        INSERT INTO pemberian_obat_trx (kunjungan_id, pasien_id, ruangan_id, catatan_alergi)
        VALUES (%s, %s, %s, %s)
        RETURNING pemberian_trx_id
    """, (kunjungan_id, pasien_id, ruangan_id, catatan_alergi))
    return cur.fetchone()[0]


def fetch_pemberian_obat_context(kunjungan_id):
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT
                k.kunjungan_id,
                k.pasien_id,
                k.nomor_kunjungan,
                p.no_rm,
                p.nama_lengkap,
                p.tanggal_lahir,
                COALESCE(p.jenis_kelamin, '-'),
                COALESCE(r.ruangan_nama, 'RAWAT DARURAT')
            FROM kunjungan_trx k
            JOIN pasien_mst p ON p.pasien_id = k.pasien_id
            LEFT JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
            WHERE k.kunjungan_id = %s
        """, (kunjungan_id,))
        krow = cur.fetchone()
        if not krow:
            return None

        cur.execute("""
            SELECT COALESCE(riwayat_alergi, '')
            FROM triase_igd_trx
            WHERE kunjungan_id = %s
            ORDER BY triase_id DESC
            LIMIT 1
        """, (kunjungan_id,))
        tr_alergi = cur.fetchone()
        triase_alergi = (tr_alergi[0] or "").strip() if tr_alergi else ""

        cur.execute("""
            SELECT pemberian_trx_id, COALESCE(catatan_alergi, '')
            FROM pemberian_obat_trx
            WHERE kunjungan_id = %s AND status = TRUE
        """, (kunjungan_id,))
        hdr = cur.fetchone()
        trx_id = hdr[0] if hdr else None
        catatan_alergi = (hdr[1] if hdr and hdr[1] else "") or triase_alergi

        pasien = {
            "kunjungan_id": krow[0],
            "pasien_id": krow[1],
            "nomor_kunjungan": krow[2] or "-",
            "no_rm": krow[3] or "-",
            "nama_lengkap": krow[4] or "-",
            "tanggal_lahir": _fmt_date(krow[5]),
            "jenis_kelamin": krow[6],
            "ruangan_nama": krow[7],
            "alergi": catatan_alergi or "Tidak ada alergi tercatat",
            "alergi_raw": catatan_alergi,
        }

        items = []
        dates_set = set()
        if trx_id:
            cur.execute("""
                SELECT
                    j.jadwal_id,
                    j.obat_id,
                    COALESCE(NULLIF(j.nama_obat_custom, ''), o.nama_obat, '-') AS nama_obat,
                    j.kelompok_rute,
                    COALESCE(j.dosis, ''),
                    COALESCE(j.keterangan, '')
                FROM pemberian_obat_jadwal_detail j
                LEFT JOIN obat_mst o ON o.obat_id = j.obat_id
                WHERE j.pemberian_trx_id = %s AND j.status = TRUE
                ORDER BY
                    CASE j.kelompok_rute
                        WHEN 'INJEKSI' THEN 1
                        WHEN 'PO' THEN 2
                        ELSE 3
                    END,
                    j.jadwal_id ASC
            """, (trx_id,))
            jrows = cur.fetchall()
            jadwal_ids = [r[0] for r in jrows]

            logs_map = {jid: [] for jid in jadwal_ids}
            if jadwal_ids:
                cur.execute("""
                    SELECT
                        l.log_id,
                        l.jadwal_id,
                        l.tanggal_pemberian,
                        l.jam_pemberian,
                        COALESCE(l.petugas_nama, '-'),
                        l.status_pemberian,
                        COALESCE(l.catatan, '')
                    FROM pemberian_obat_log_detail l
                    WHERE l.jadwal_id = ANY(%s)
                    ORDER BY l.tanggal_pemberian ASC, l.jam_pemberian ASC, l.log_id ASC
                """, (jadwal_ids,))
                for lr in cur.fetchall():
                    tgl_str = _fmt_date(lr[2])
                    dates_set.add(tgl_str)
                    logs_map[lr[1]].append({
                        "log_id": lr[0],
                        "tanggal": tgl_str,
                        "jam": _fmt_time(lr[3]),
                        "petugas": lr[4],
                        "paraf": _initials(lr[4]),
                        "status_pemberian": lr[5],
                        "catatan": lr[6],
                    })

            for jr in jrows:
                items.append({
                    "jadwal_id": jr[0],
                    "obat_id": jr[1],
                    "nama_obat": jr[2],
                    "kelompok_rute": jr[3],
                    "dosis": jr[4],
                    "keterangan": jr[5],
                    "logs": logs_map.get(jr[0], []),
                })

        # E-Resep aktif untuk opsi "Tarik dari E-Resep"
        cur.execute("""
            SELECT
                ed.detail_id,
                ed.obat_id,
                COALESCE(NULLIF(ed.nama_racikan, ''), o.nama_obat, '-') AS nama_obat,
                COALESCE(ed.signa, ''),
                COALESCE(ed.qty_diminta, 0)
            FROM eresep_trx e
            JOIN eresep_detail ed ON ed.eresep_id = e.eresep_id
            LEFT JOIN obat_mst o ON o.obat_id = ed.obat_id
            WHERE e.kunjungan_id = %s
            ORDER BY e.eresep_id DESC, ed.detail_id ASC
        """, (kunjungan_id,))
        eresep_items = [
            {
                "detail_id": er[0],
                "obat_id": er[1],
                "nama_obat": er[2],
                "signa": er[3],
                "qty": float(er[4] or 0),
            }
            for er in cur.fetchall()
        ]

        return {
            "pemberian_trx_id": trx_id,
            "pasien": pasien,
            "dates": sorted(dates_set),
            "items": items,
            "eresep_items": eresep_items,
        }
    finally:
        cur.close()
        conn.close()


@pemberian_obat_bp.route("/api/rawat_darurat/pemberian_obat/<int:kunjungan_id>", methods=["GET"])
def get_pemberian_obat(kunjungan_id):
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    ctx = fetch_pemberian_obat_context(kunjungan_id)
    if not ctx:
        return jsonify({"success": False, "message": "Kunjungan tidak ditemukan"}), 404
    return jsonify({"success": True, **ctx})


@pemberian_obat_bp.route("/api/rawat_darurat/pemberian_obat/alergi", methods=["POST"])
def update_pemberian_alergi():
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    data = request.get_json(silent=True) or {}
    kunjungan_id = data.get("kunjungan_id")
    catatan_alergi = (data.get("catatan_alergi") or "").strip()
    if not kunjungan_id:
        return jsonify({"success": False, "message": "kunjungan_id wajib diisi"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        trx_id = _ensure_header(cur, kunjungan_id, catatan_alergi)
        if not trx_id:
            return jsonify({"success": False, "message": "Kunjungan tidak ditemukan"}), 404
        cur.execute("""
            UPDATE pemberian_obat_trx
            SET catatan_alergi = %s, updated_at = CURRENT_TIMESTAMP
            WHERE pemberian_trx_id = %s
        """, (catatan_alergi, trx_id))
        conn.commit()
        return jsonify({"success": True, "pemberian_trx_id": trx_id})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "message": str(e)}), 500
    finally:
        cur.close()
        conn.close()


@pemberian_obat_bp.route("/api/rawat_darurat/pemberian_obat/jadwal/add", methods=["POST"])
def add_pemberian_jadwal():
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    data = request.get_json(silent=True) or {}
    kunjungan_id = data.get("kunjungan_id")
    obat_id = data.get("obat_id") or None
    nama_obat_custom = (data.get("nama_obat_custom") or "").strip()
    kelompok_rute = (data.get("kelompok_rute") or "PO").strip().upper()
    if kelompok_rute not in ("INJEKSI", "PO", "LAIN_LAIN"):
        kelompok_rute = "LAIN_LAIN"
    dosis = (data.get("dosis") or "").strip()
    keterangan = (data.get("keterangan") or "").strip()

    if not kunjungan_id:
        return jsonify({"success": False, "message": "kunjungan_id wajib diisi"}), 400
    if not obat_id and not nama_obat_custom:
        return jsonify({"success": False, "message": "Nama obat wajib diisi"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        trx_id = _ensure_header(cur, kunjungan_id)
        if not trx_id:
            return jsonify({"success": False, "message": "Kunjungan tidak ditemukan"}), 404

        cur.execute("""
            INSERT INTO pemberian_obat_jadwal_detail
                (pemberian_trx_id, obat_id, nama_obat_custom, kelompok_rute, dosis, keterangan)
            VALUES (%s, %s, %s, %s, %s, %s)
            RETURNING jadwal_id
        """, (trx_id, obat_id, nama_obat_custom or None, kelompok_rute, dosis, keterangan))
        jadwal_id = cur.fetchone()[0]
        conn.commit()
        return jsonify({"success": True, "jadwal_id": jadwal_id})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "message": str(e)}), 500
    finally:
        cur.close()
        conn.close()


@pemberian_obat_bp.route("/api/rawat_darurat/pemberian_obat/jadwal/tarik-eresep", methods=["POST"])
def tarik_eresep_pemberian():
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    data = request.get_json(silent=True) or {}
    kunjungan_id = data.get("kunjungan_id")
    if not kunjungan_id:
        return jsonify({"success": False, "message": "kunjungan_id wajib diisi"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        trx_id = _ensure_header(cur, kunjungan_id)
        if not trx_id:
            return jsonify({"success": False, "message": "Kunjungan tidak ditemukan"}), 404

        cur.execute("""
            SELECT
                ed.obat_id,
                COALESCE(NULLIF(ed.nama_racikan, ''), o.nama_obat, '') AS nama_obat,
                COALESCE(ed.signa, ''),
                COALESCE(s.nama_sediaan, '')
            FROM eresep_trx e
            JOIN eresep_detail ed ON ed.eresep_id = e.eresep_id
            LEFT JOIN obat_mst o ON o.obat_id = ed.obat_id
            LEFT JOIN sediaan_mst s ON s.sediaan_id = o.sediaan_id
            WHERE e.kunjungan_id = %s
        """, (kunjungan_id,))
        eresep_rows = cur.fetchall()
        if not eresep_rows:
            return jsonify({"success": False, "message": "Belum ada E-Resep pada kunjungan ini"}), 400

        cur.execute("""
            SELECT obat_id, COALESCE(nama_obat_custom, '')
            FROM pemberian_obat_jadwal_detail
            WHERE pemberian_trx_id = %s AND status = TRUE
        """, (trx_id,))
        existing = {(r[0], r[1].lower()) for r in cur.fetchall()}

        added = 0
        for obat_id, nama_obat, signa, sediaan in eresep_rows:
            key = (obat_id, ("" if obat_id else nama_obat.lower()))
            if key in existing:
                continue
            sed_up = (sediaan or "").upper()
            nm_up = (nama_obat or "").upper()
            if "INJ" in sed_up or "AMP" in sed_up or "VIAL" in sed_up or "INJ" in nm_up:
                rute = "INJEKSI"
            elif "INF" in sed_up or "SALEP" in sed_up or "TETES" in sed_up or "SUPP" in sed_up:
                rute = "LAIN_LAIN"
            else:
                rute = "PO"

            cur.execute("""
                INSERT INTO pemberian_obat_jadwal_detail
                    (pemberian_trx_id, obat_id, nama_obat_custom, kelompok_rute, dosis, keterangan)
                VALUES (%s, %s, %s, %s, %s, %s)
            """, (trx_id, obat_id, None if obat_id else nama_obat, rute, signa, "Dari E-Resep"))
            existing.add(key)
            added += 1

        conn.commit()
        return jsonify({"success": True, "added": added})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "message": str(e)}), 500
    finally:
        cur.close()
        conn.close()


@pemberian_obat_bp.route("/api/rawat_darurat/pemberian_obat/jadwal/<int:jadwal_id>", methods=["DELETE"])
def delete_pemberian_jadwal(jadwal_id):
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            UPDATE pemberian_obat_jadwal_detail
            SET status = FALSE
            WHERE jadwal_id = %s
        """, (jadwal_id,))
        conn.commit()
        return jsonify({"success": True})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "message": str(e)}), 500
    finally:
        cur.close()
        conn.close()


@pemberian_obat_bp.route("/api/rawat_darurat/pemberian_obat/log/add", methods=["POST"])
def add_pemberian_log():
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    data = request.get_json(silent=True) or {}
    jadwal_id = data.get("jadwal_id")
    tanggal = (data.get("tanggal_pemberian") or "").strip() or date.today().strftime("%Y-%m-%d")
    jam = (data.get("jam_pemberian") or "").strip()
    status_pemberian = (data.get("status_pemberian") or "DIBERIKAN").strip().upper()
    if status_pemberian not in ("DIBERIKAN", "DITUNDA", "DITOLAK"):
        status_pemberian = "DIBERIKAN"
    catatan = (data.get("catatan") or "").strip()

    if not jadwal_id or not jam:
        return jsonify({"success": False, "message": "Jadwal obat dan jam pemberian wajib diisi"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        petugas_id = session.get("user_id")
        petugas_nama = (data.get("petugas_nama") or "").strip() or _get_petugas_nama(cur, petugas_id)

        cur.execute("""
            INSERT INTO pemberian_obat_log_detail
                (jadwal_id, tanggal_pemberian, jam_pemberian, petugas_id, petugas_nama, status_pemberian, catatan)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            RETURNING log_id
        """, (jadwal_id, tanggal, jam, petugas_id, petugas_nama, status_pemberian, catatan))
        log_id = cur.fetchone()[0]
        conn.commit()
        return jsonify({"success": True, "log_id": log_id})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "message": str(e)}), 500
    finally:
        cur.close()
        conn.close()


@pemberian_obat_bp.route("/api/rawat_darurat/pemberian_obat/log/<int:log_id>", methods=["DELETE"])
def delete_pemberian_log(log_id):
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("DELETE FROM pemberian_obat_log_detail WHERE log_id = %s", (log_id,))
        conn.commit()
        return jsonify({"success": True})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "message": str(e)}), 500
    finally:
        cur.close()
        conn.close()
