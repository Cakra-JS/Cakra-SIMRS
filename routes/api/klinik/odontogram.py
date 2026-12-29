from flask import Blueprint, jsonify, request, session
from extensions.db import get_db

odontogram_bp = Blueprint("odontogram_bp", __name__)


def _require_login():
    if "user_id" not in session and "users_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401
    return None


def _get_actor_name(cur):
    nama = session.get("nama_pegawai") or session.get("nama_lengkap") or session.get("username") or "Dokter/Petugas"
    if session.get("pegawai_id"):
        cur.execute("SELECT nama_lengkap FROM pegawai_mst WHERE pegawai_id = %s", (session["pegawai_id"],))
        r = cur.fetchone()
        if r and r[0]:
            nama = r[0]
    return nama


def _log_odontogram(cur, kunjungan_id, pasien_id, actor_nama, aksi, detail=""):
    cur.execute(
        """
        INSERT INTO odontogram_log (kunjungan_id, pasien_id, actor_nama, aksi, detail)
        VALUES (%s, %s, %s, %s, %s)
        """,
        (kunjungan_id, pasien_id, actor_nama, aksi, detail),
    )


@odontogram_bp.route("/api/klinik/odontogram/<int:kunjungan_id>", methods=["GET"])
def get_odontogram(kunjungan_id):
    auth_err = _require_login()
    if auth_err:
        return auth_err

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute(
            """
            SELECT k.kunjungan_id, k.pasien_id, k.dokter_id,
                   COALESCE(d.nama_dokter, '') AS dokter_nama,
                   COALESCE(r.ruangan_nama, '') AS ruangan_nama
            FROM kunjungan_trx k
            LEFT JOIN dokter_mst d ON d.dokter_id = k.dokter_id
            LEFT JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
            WHERE k.kunjungan_id = %s
            """,
            (kunjungan_id,),
        )
        k_row = cur.fetchone()
        if not k_row:
            return jsonify({"success": False, "message": "Kunjungan tidak ditemukan"}), 404

        pasien_id = k_row[1]

        cur.execute(
            """
            SELECT id, kunjungan_id, pasien_id, gigi_no, permukaan, kode, kondisi_nama,
                   kategori, icd10_kode, icd10_nama, icd9_kode, icd9_nama,
                   status_transaksi, catatan, dokter_id, dokter_nama, is_locked,
                   copied_from_kunjungan_id,
                   TO_CHAR(created_at, 'YYYY-MM-DD HH24:MI') AS created_at,
                   TO_CHAR(updated_at, 'YYYY-MM-DD HH24:MI') AS updated_at
            FROM odontogram_trx
            WHERE kunjungan_id = %s
            ORDER BY id DESC
            """,
            (kunjungan_id,),
        )
        entries = [
            {
                "id": r[0],
                "kunjungan_id": r[1],
                "pasien_id": r[2],
                "gigi_no": r[3],
                "permukaan": r[4],
                "kode": r[5],
                "kondisi_nama": r[6],
                "kategori": r[7],
                "icd10_kode": r[8] or "",
                "icd10_nama": r[9] or "",
                "icd9_kode": r[10] or "",
                "icd9_nama": r[11] or "",
                "status_transaksi": r[12],
                "catatan": r[13] or "",
                "dokter_id": r[14],
                "dokter_nama": r[15] or "",
                "is_locked": bool(r[16]),
                "copied_from_kunjungan_id": r[17],
                "created_at": r[18],
                "updated_at": r[19],
            }
            for r in cur.fetchall()
        ]

        is_locked = any(e["is_locked"] for e in entries)

        # Cek kunjungan sebelumnya yang memiliki odontogram
        cur.execute(
            """
            SELECT k.kunjungan_id, k.nomor_kunjungan,
                   TO_CHAR(k.tanggal_kunjungan, 'YYYY-MM-DD HH24:MI') AS tgl
            FROM odontogram_trx o
            JOIN kunjungan_trx k ON k.kunjungan_id = o.kunjungan_id
            WHERE o.pasien_id = %s AND o.kunjungan_id <> %s
            ORDER BY k.tanggal_kunjungan DESC, o.kunjungan_id DESC
            LIMIT 1
            """,
            (pasien_id, kunjungan_id),
        )
        prev_row = cur.fetchone()
        previous_visit = (
            {
                "kunjungan_id": prev_row[0],
                "nomor_kunjungan": prev_row[1],
                "tanggal": prev_row[2],
            }
            if prev_row
            else None
        )

        cur.execute(
            """
            SELECT log_id, actor_nama, aksi, detail,
                   TO_CHAR(created_at, 'DD Mon HH24:MI') AS waktu
            FROM odontogram_log
            WHERE kunjungan_id = %s
            ORDER BY log_id DESC
            LIMIT 15
            """,
            (kunjungan_id,),
        )
        logs = [
            {
                "log_id": r[0],
                "actor_nama": r[1] or "",
                "aksi": r[2],
                "detail": r[3] or "",
                "waktu": r[4],
            }
            for r in cur.fetchall()
        ]

        return jsonify({
            "success": True,
            "kunjungan_id": kunjungan_id,
            "pasien_id": pasien_id,
            "dokter_nama": k_row[3],
            "ruangan_nama": k_row[4],
            "is_locked": is_locked,
            "entries": entries,
            "previous_visit": previous_visit,
            "logs": logs,
        })
    finally:
        cur.close()
        conn.close()


@odontogram_bp.route("/api/klinik/odontogram/add", methods=["POST"])
def add_odontogram_entries():
    auth_err = _require_login()
    if auth_err:
        return auth_err

    data = request.get_json(silent=True) or {}
    kunjungan_id = data.get("kunjungan_id")
    items = data.get("items") or []
    kode = (data.get("kode") or "").strip()
    kondisi_nama = (data.get("kondisi_nama") or "").strip()
    kategori = (data.get("kategori") or "Kondisi & Kelainan").strip()
    icd10_kode = (data.get("icd10_kode") or "").strip()
    icd10_nama = (data.get("icd10_nama") or "").strip()
    icd9_kode = (data.get("icd9_kode") or "").strip()
    icd9_nama = (data.get("icd9_nama") or "").strip()
    status_transaksi = (data.get("status_transaksi") or "KONDISI AWAL").strip().upper()
    catatan = (data.get("catatan") or "").strip()

    if not kunjungan_id or not items or not kode or not kondisi_nama:
        return jsonify({"success": False, "message": "Data odontogram tidak lengkap"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute(
            "SELECT pasien_id, dokter_id FROM kunjungan_trx WHERE kunjungan_id = %s",
            (int(kunjungan_id),),
        )
        k_row = cur.fetchone()
        if not k_row:
            return jsonify({"success": False, "message": "Kunjungan tidak ditemukan"}), 404
        pasien_id, dokter_id = k_row

        cur.execute(
            "SELECT 1 FROM odontogram_trx WHERE kunjungan_id = %s AND is_locked = TRUE LIMIT 1",
            (int(kunjungan_id),),
        )
        if cur.fetchone():
            return jsonify({"success": False, "message": "Odontogram sudah dikunci. Buka kunci terlebih dahulu untuk mengubah."}), 409

        actor_nama = _get_actor_name(cur)
        dokter_nama = actor_nama
        if dokter_id:
            cur.execute("SELECT nama_dokter FROM dokter_mst WHERE dokter_id = %s", (dokter_id,))
            dr = cur.fetchone()
            if dr and dr[0]:
                dokter_nama = dr[0]

        inserted_teeth = []
        for it in items:
            gigi_no = str(it.get("gigi_no") or "").strip()
            permukaan = str(it.get("permukaan") or "-").strip() or "-"
            if not gigi_no:
                continue
            cur.execute(
                """
                INSERT INTO odontogram_trx (
                    kunjungan_id, pasien_id, gigi_no, permukaan, kode, kondisi_nama,
                    kategori, icd10_kode, icd10_nama, icd9_kode, icd9_nama,
                    status_transaksi, catatan, dokter_id, dokter_nama
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    int(kunjungan_id), pasien_id, gigi_no, permukaan, kode, kondisi_nama,
                    kategori, icd10_kode, icd10_nama, icd9_kode, icd9_nama,
                    status_transaksi, catatan, dokter_id, dokter_nama,
                ),
            )
            label = f"{gigi_no}({permukaan})" if permukaan != "-" else gigi_no
            inserted_teeth.append(label)

        if inserted_teeth:
            _log_odontogram(
                cur, int(kunjungan_id), pasien_id, actor_nama,
                f"Tambah {kode} ({status_transaksi})",
                f"Gigi: {', '.join(inserted_teeth[:8])}" + ("..." if len(inserted_teeth) > 8 else ""),
            )

        conn.commit()
        return jsonify({"success": True, "count": len(inserted_teeth)})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "message": str(e)}), 500
    finally:
        cur.close()
        conn.close()


@odontogram_bp.route("/api/klinik/odontogram/status", methods=["POST"])
def update_odontogram_status():
    auth_err = _require_login()
    if auth_err:
        return auth_err

    data = request.get_json(silent=True) or {}
    entry_id = data.get("id")
    status_transaksi = (data.get("status_transaksi") or "").strip().upper()
    if not entry_id or status_transaksi not in ("KONDISI AWAL", "RENCANA", "SELESAI"):
        return jsonify({"success": False, "message": "Parameter status tidak valid"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute(
            "SELECT kunjungan_id, pasien_id, gigi_no, kode, is_locked FROM odontogram_trx WHERE id = %s",
            (int(entry_id),),
        )
        row = cur.fetchone()
        if not row:
            return jsonify({"success": False, "message": "Data tidak ditemukan"}), 404
        kunjungan_id, pasien_id, gigi_no, kode, is_locked = row
        if is_locked:
            return jsonify({"success": False, "message": "Odontogram sudah dikunci"}), 409

        cur.execute(
            "UPDATE odontogram_trx SET status_transaksi = %s, updated_at = NOW() WHERE id = %s",
            (status_transaksi, int(entry_id)),
        )
        _log_odontogram(
            cur, kunjungan_id, pasien_id, _get_actor_name(cur),
            "Ubah Status", f"Gigi {gigi_no} ({kode}) → {status_transaksi}"
        )
        conn.commit()
        return jsonify({"success": True})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "message": str(e)}), 500
    finally:
        cur.close()
        conn.close()


@odontogram_bp.route("/api/klinik/odontogram/delete/<int:entry_id>", methods=["POST"])
def delete_odontogram_entry(entry_id):
    auth_err = _require_login()
    if auth_err:
        return auth_err

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute(
            "SELECT kunjungan_id, pasien_id, gigi_no, kode, is_locked FROM odontogram_trx WHERE id = %s",
            (entry_id,),
        )
        row = cur.fetchone()
        if not row:
            return jsonify({"success": False, "message": "Data tidak ditemukan"}), 404
        kunjungan_id, pasien_id, gigi_no, kode, is_locked = row
        if is_locked:
            return jsonify({"success": False, "message": "Odontogram sudah dikunci"}), 409

        cur.execute("DELETE FROM odontogram_trx WHERE id = %s", (entry_id,))
        _log_odontogram(
            cur, kunjungan_id, pasien_id, _get_actor_name(cur),
            "Hapus Entri", f"Gigi {gigi_no} ({kode})"
        )
        conn.commit()
        return jsonify({"success": True})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "message": str(e)}), 500
    finally:
        cur.close()
        conn.close()


@odontogram_bp.route("/api/klinik/odontogram/copy-previous/<int:kunjungan_id>", methods=["POST"])
def copy_previous_odontogram(kunjungan_id):
    auth_err = _require_login()
    if auth_err:
        return auth_err

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("SELECT pasien_id, dokter_id FROM kunjungan_trx WHERE kunjungan_id = %s", (kunjungan_id,))
        k_row = cur.fetchone()
        if not k_row:
            return jsonify({"success": False, "message": "Kunjungan tidak ditemukan"}), 404
        pasien_id, dokter_id = k_row

        cur.execute(
            "SELECT 1 FROM odontogram_trx WHERE kunjungan_id = %s AND is_locked = TRUE LIMIT 1",
            (kunjungan_id,),
        )
        if cur.fetchone():
            return jsonify({"success": False, "message": "Odontogram sudah dikunci"}), 409

        cur.execute(
            """
            SELECT k.kunjungan_id, k.nomor_kunjungan
            FROM odontogram_trx o
            JOIN kunjungan_trx k ON k.kunjungan_id = o.kunjungan_id
            WHERE o.pasien_id = %s AND o.kunjungan_id <> %s
            ORDER BY k.tanggal_kunjungan DESC, o.kunjungan_id DESC
            LIMIT 1
            """,
            (pasien_id, kunjungan_id),
        )
        prev = cur.fetchone()
        if not prev:
            return jsonify({"success": False, "message": "Belum ada data odontogram pada kunjungan sebelumnya"}), 404
        prev_kid, prev_nomor = prev

        actor_nama = _get_actor_name(cur)
        cur.execute(
            """
            INSERT INTO odontogram_trx (
                kunjungan_id, pasien_id, gigi_no, permukaan, kode, kondisi_nama,
                kategori, icd10_kode, icd10_nama, icd9_kode, icd9_nama,
                status_transaksi, catatan, dokter_id, dokter_nama, copied_from_kunjungan_id
            )
            SELECT %s, pasien_id, gigi_no, permukaan, kode, kondisi_nama,
                   kategori, icd10_kode, icd10_nama, icd9_kode, icd9_nama,
                   'KONDISI AWAL', catatan, %s, %s, %s
            FROM odontogram_trx
            WHERE kunjungan_id = %s
            """,
            (kunjungan_id, dokter_id, actor_nama, prev_kid, prev_kid),
        )
        copied_count = cur.rowcount

        _log_odontogram(
            cur, kunjungan_id, pasien_id, actor_nama,
            "Salin Kunjungan Sebelumnya",
            f"Menyalin {copied_count} entri dari {prev_nomor} sebagai Kondisi Awal"
        )
        conn.commit()
        return jsonify({"success": True, "copied_count": copied_count, "from_kunjungan": prev_nomor})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "message": str(e)}), 500
    finally:
        cur.close()
        conn.close()


@odontogram_bp.route("/api/klinik/odontogram/lock", methods=["POST"])
def toggle_lock_odontogram():
    auth_err = _require_login()
    if auth_err:
        return auth_err

    data = request.get_json(silent=True) or {}
    kunjungan_id = data.get("kunjungan_id")
    locked = bool(data.get("locked", True))
    if not kunjungan_id:
        return jsonify({"success": False, "message": "kunjungan_id wajib diisi"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("SELECT pasien_id FROM kunjungan_trx WHERE kunjungan_id = %s", (int(kunjungan_id),))
        k_row = cur.fetchone()
        if not k_row:
            return jsonify({"success": False, "message": "Kunjungan tidak ditemukan"}), 404
        pasien_id = k_row[0]

        cur.execute(
            "UPDATE odontogram_trx SET is_locked = %s, updated_at = NOW() WHERE kunjungan_id = %s",
            (locked, int(kunjungan_id)),
        )
        _log_odontogram(
            cur, int(kunjungan_id), pasien_id, _get_actor_name(cur),
            "Kunci Odontogram" if locked else "Buka Kunci Odontogram",
            "Odontogram diverifikasi & dikunci (read-only)" if locked else "Odontogram dibuka kembali untuk edit",
        )
        conn.commit()
        return jsonify({"success": True, "is_locked": locked})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "message": str(e)}), 500
    finally:
        cur.close()
        conn.close()


@odontogram_bp.route("/api/klinik/odontogram/sync-summary/<int:kunjungan_id>", methods=["POST"])
def sync_odontogram_summary(kunjungan_id):
    """Build structured dental summary & optionally match procedures to tindakan_mst."""
    auth_err = _require_login()
    if auth_err:
        return auth_err

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute(
            """
            SELECT gigi_no, permukaan, kode, kondisi_nama, icd10_kode, icd9_kode, icd9_nama, status_transaksi, catatan
            FROM odontogram_trx
            WHERE kunjungan_id = %s
            ORDER BY gigi_no, id
            """,
            (kunjungan_id,),
        )
        rows = cur.fetchall()
        if not rows:
            return jsonify({"success": False, "message": "Belum ada data odontogram pada kunjungan ini"}), 400

        lines = []
        for r in rows:
            gigi, perm, kode, nama, icd10, icd9, icd9_nama, st, cat = r
            surf = f" ({perm})" if perm and perm != "-" else ""
            icd_txt = f" [ICD-10: {icd10}]" if icd10 else ""
            proc_txt = f" [ICD-9-CM: {icd9} {icd9_nama}]" if icd9 else ""
            cat_txt = f" - {cat}" if cat else ""
            lines.append(f"- Gigi {gigi}{surf}: {kode} ({nama}) [{st}]{icd_txt}{proc_txt}{cat_txt}")

        summary_text = "RINGKASAN ODONTOGRAM:\n" + "\n".join(lines)
        return jsonify({"success": True, "summary_text": summary_text, "count": len(rows)})
    finally:
        cur.close()
        conn.close()
