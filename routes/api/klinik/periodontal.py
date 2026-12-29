from flask import Blueprint, jsonify, request, session
from extensions.db import get_db

periodontal_bp = Blueprint("periodontal_bp", __name__)

FDI_ADULT_TEETH = [
    "18", "17", "16", "15", "14", "13", "12", "11",
    "21", "22", "23", "24", "25", "26", "27", "28",
    "48", "47", "46", "45", "44", "43", "42", "41",
    "31", "32", "33", "34", "35", "36", "37", "38",
]


def _require_login():
    if "user_id" not in session and "users_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401
    return None


def _get_actor_name(cur):
    nama = session.get("nama_lengkap") or session.get("nama_pegawai") or session.get("username") or "Dokter/Petugas"
    if session.get("pegawai_id"):
        cur.execute("SELECT nama_lengkap FROM pegawai_mst WHERE pegawai_id = %s", (session["pegawai_id"],))
        r = cur.fetchone()
        if r and r[0]:
            nama = r[0]
    return nama


def _log_perio(cur, kunjungan_id, pasien_id, actor_nama, aksi, detail=""):
    cur.execute(
        """
        INSERT INTO periodontal_log (kunjungan_id, pasien_id, actor_nama, aksi, detail)
        VALUES (%s, %s, %s, %s, %s)
        """,
        (kunjungan_id, pasien_id, actor_nama, aksi, detail),
    )


def _compute_metrics(details):
    active = [d for d in details if not d["is_missing"]]
    gigi_terukur = len(active)
    sisi_terukur = gigi_terukur * 6
    if sisi_terukur == 0:
        return {
            "gigi_terukur": 0,
            "sisi_terukur": 0,
            "plak_pct": 0.0,
            "bop_pct": 0.0,
            "rerata_pd": 0.0,
            "rerata_cal": 0.0,
            "pd_ge_4": 0,
            "pd_ge_6": 0,
            "cal_max": 0,
            "saran_diagnosis": "Belum ada gigi terukur",
        }

    total_pd = 0
    total_cal = 0
    bop_hits = 0
    plak_hits = 0
    pd_ge_4 = 0
    pd_ge_6 = 0
    cal_max = 0

    for d in active:
        pds = d["pd"]
        gms = d["gm"]
        for i in range(6):
            pd_val = int(pds[i])
            gm_val = int(gms[i])
            cal_val = pd_val + max(0, gm_val)
            total_pd += pd_val
            total_cal += cal_val
            if pd_val >= 4:
                pd_ge_4 += 1
            if pd_val >= 6:
                pd_ge_6 += 1
            if cal_val > cal_max:
                cal_max = cal_val
        bop_hits += d["bop"].count("1")
        plak_hits += d["plak"].count("1")

    plak_pct = round((plak_hits / sisi_terukur) * 100, 1)
    bop_pct = round((bop_hits / sisi_terukur) * 100, 1)
    rerata_pd = round(total_pd / sisi_terukur, 1)
    rerata_cal = round(total_cal / sisi_terukur, 1)

    if cal_max >= 5 or pd_ge_6 > 0:
        saran = "Periodontitis Stadium III/IV (Poket/CAL Berat)"
    elif cal_max >= 3 or pd_ge_4 > 0:
        saran = "Periodontitis Stadium I/II (Ringan–Sedang)"
    elif bop_pct >= 10.0:
        saran = "Gingivitis (BOP >= 10%)"
    else:
        saran = "Kesehatan Periodontal Baik"

    return {
        "gigi_terukur": gigi_terukur,
        "sisi_terukur": sisi_terukur,
        "plak_pct": plak_pct,
        "bop_pct": bop_pct,
        "rerata_pd": rerata_pd,
        "rerata_cal": rerata_cal,
        "pd_ge_4": pd_ge_4,
        "pd_ge_6": pd_ge_6,
        "cal_max": cal_max,
        "saran_diagnosis": saran,
    }


@periodontal_bp.route("/api/klinik/periodontal/<int:kunjungan_id>", methods=["GET"])
def get_periodontal_chart(kunjungan_id):
    auth_err = _require_login()
    if auth_err:
        return auth_err

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute(
            """
            SELECT k.kunjungan_id, k.pasien_id, k.dokter_id,
                   COALESCE(d.nama_dokter, '') AS dokter_nama
            FROM kunjungan_trx k
            LEFT JOIN dokter_mst d ON d.dokter_id = k.dokter_id
            WHERE k.kunjungan_id = %s
            """,
            (kunjungan_id,),
        )
        k_row = cur.fetchone()
        if not k_row:
            return jsonify({"success": False, "message": "Kunjungan tidak ditemukan"}), 404
        pasien_id = k_row[1]

        # Gigi yang ditandai hilang (mis) di Odontogram kunjungan ini
        cur.execute(
            """
            SELECT DISTINCT gigi_no
            FROM odontogram_trx
            WHERE kunjungan_id = %s AND LOWER(kode) = 'mis'
            """,
            (kunjungan_id,),
        )
        odonto_missing = {str(r[0]) for r in cur.fetchall()}

        cur.execute(
            """
            SELECT chart_id, jenis_pemeriksaan, jenis_probe, is_locked, catatan_umum,
                   copied_from_kunjungan_id
            FROM periodontal_chart_trx
            WHERE kunjungan_id = %s
            """,
            (kunjungan_id,),
        )
        chart_row = cur.fetchone()

        detail_map = {}
        if chart_row:
            chart_id = chart_row[0]
            cur.execute(
                """
                SELECT gigi_no, is_missing, mobilitas, furkasi,
                       pd_mb, pd_b, pd_db, pd_ml, pd_l, pd_dl,
                       gm_mb, gm_b, gm_db, gm_ml, gm_l, gm_dl,
                       bop_bits, plak_bits, sup_bits
                FROM periodontal_detail_trx
                WHERE chart_id = %s
                """,
                (chart_id,),
            )
            for r in cur.fetchall():
                detail_map[str(r[0])] = {
                    "gigi_no": str(r[0]),
                    "is_missing": bool(r[1]),
                    "mobilitas": r[2] or "0",
                    "furkasi": r[3] or "-",
                    "pd": [r[4], r[5], r[6], r[7], r[8], r[9]],
                    "gm": [r[10], r[11], r[12], r[13], r[14], r[15]],
                    "bop": (r[16] or "000000").ljust(6, "0")[:6],
                    "plak": (r[17] or "000000").ljust(6, "0")[:6],
                    "sup": (r[18] or "000000").ljust(6, "0")[:6],
                }

        details = []
        for g in FDI_ADULT_TEETH:
            if g in detail_map:
                item = detail_map[g]
                if g in odonto_missing:
                    item["is_missing"] = True
                details.append(item)
            else:
                details.append({
                    "gigi_no": g,
                    "is_missing": g in odonto_missing,
                    "mobilitas": "0",
                    "furkasi": "-",
                    "pd": [2, 2, 2, 2, 2, 2],
                    "gm": [0, 0, 0, 0, 0, 0],
                    "bop": "000000",
                    "plak": "000000",
                    "sup": "000000",
                })

        # Cek kunjungan sebelumnya yang punya periodontal chart
        cur.execute(
            """
            SELECT k.kunjungan_id, k.nomor_kunjungan,
                   TO_CHAR(k.tanggal_kunjungan, 'YYYY-MM-DD HH24:MI') AS tgl
            FROM periodontal_chart_trx pc
            JOIN kunjungan_trx k ON k.kunjungan_id = pc.kunjungan_id
            WHERE pc.pasien_id = %s AND pc.kunjungan_id <> %s
            ORDER BY k.tanggal_kunjungan DESC, pc.chart_id DESC
            LIMIT 1
            """,
            (pasien_id, kunjungan_id),
        )
        prev_row = cur.fetchone()
        previous_visit = (
            {"kunjungan_id": prev_row[0], "nomor_kunjungan": prev_row[1], "tanggal": prev_row[2]}
            if prev_row
            else None
        )

        cur.execute(
            """
            SELECT log_id, actor_nama, aksi, detail,
                   TO_CHAR(created_at, 'DD Mon HH24:MI') AS waktu
            FROM periodontal_log
            WHERE kunjungan_id = %s
            ORDER BY log_id DESC
            LIMIT 15
            """,
            (kunjungan_id,),
        )
        logs = [
            {"log_id": r[0], "actor_nama": r[1] or "", "aksi": r[2], "detail": r[3] or "", "waktu": r[4]}
            for r in cur.fetchall()
        ]

        return jsonify({
            "success": True,
            "kunjungan_id": kunjungan_id,
            "pasien_id": pasien_id,
            "dokter_nama": k_row[3],
            "jenis_pemeriksaan": chart_row[1] if chart_row else "Pemeriksaan Awal",
            "jenis_probe": chart_row[2] if chart_row else "WHO / CPITN",
            "is_locked": bool(chart_row[3]) if chart_row else False,
            "catatan_umum": (chart_row[4] or "") if chart_row else "",
            "odonto_missing_count": len(odonto_missing),
            "details": details,
            "metrics": _compute_metrics(details),
            "previous_visit": previous_visit,
            "logs": logs,
        })
    finally:
        cur.close()
        conn.close()


@periodontal_bp.route("/api/klinik/periodontal/save", methods=["POST"])
def save_periodontal_chart():
    auth_err = _require_login()
    if auth_err:
        return auth_err

    data = request.get_json(silent=True) or {}
    kunjungan_id = data.get("kunjungan_id")
    details = data.get("details") or []
    jenis_pemeriksaan = (data.get("jenis_pemeriksaan") or "Pemeriksaan Awal").strip()
    jenis_probe = (data.get("jenis_probe") or "WHO / CPITN").strip()
    catatan_umum = (data.get("catatan_umum") or "").strip()

    if not kunjungan_id:
        return jsonify({"success": False, "message": "kunjungan_id wajib diisi"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("SELECT pasien_id, dokter_id FROM kunjungan_trx WHERE kunjungan_id = %s", (int(kunjungan_id),))
        k_row = cur.fetchone()
        if not k_row:
            return jsonify({"success": False, "message": "Kunjungan tidak ditemukan"}), 404
        pasien_id, dokter_id = k_row

        cur.execute("SELECT chart_id, is_locked FROM periodontal_chart_trx WHERE kunjungan_id = %s", (int(kunjungan_id),))
        ex = cur.fetchone()
        if ex and ex[1]:
            return jsonify({"success": False, "message": "Periodontal Chart sudah dikunci"}), 409

        actor_nama = _get_actor_name(cur)
        dokter_nama = actor_nama
        if dokter_id:
            cur.execute("SELECT nama_dokter FROM dokter_mst WHERE dokter_id = %s", (dokter_id,))
            dr = cur.fetchone()
            if dr and dr[0]:
                dokter_nama = dr[0]

        if ex:
            chart_id = ex[0]
            cur.execute(
                """
                UPDATE periodontal_chart_trx
                SET jenis_pemeriksaan = %s, jenis_probe = %s, catatan_umum = %s,
                    dokter_id = %s, dokter_nama = %s, updated_at = NOW()
                WHERE chart_id = %s
                """,
                (jenis_pemeriksaan, jenis_probe, catatan_umum, dokter_id, dokter_nama, chart_id),
            )
        else:
            cur.execute(
                """
                INSERT INTO periodontal_chart_trx (
                    kunjungan_id, pasien_id, jenis_pemeriksaan, jenis_probe,
                    dokter_id, dokter_nama, catatan_umum
                ) VALUES (%s, %s, %s, %s, %s, %s, %s)
                RETURNING chart_id
                """,
                (int(kunjungan_id), pasien_id, jenis_pemeriksaan, jenis_probe, dokter_id, dokter_nama, catatan_umum),
            )
            chart_id = cur.fetchone()[0]

        for d in details:
            gigi_no = str(d.get("gigi_no") or "").strip()
            if not gigi_no:
                continue
            pds = [int(x) for x in (d.get("pd") or [2, 2, 2, 2, 2, 2])[:6]]
            gms = [int(x) for x in (d.get("gm") or [0, 0, 0, 0, 0, 0])[:6]]
            cur.execute(
                """
                INSERT INTO periodontal_detail_trx (
                    chart_id, gigi_no, is_missing, mobilitas, furkasi,
                    pd_mb, pd_b, pd_db, pd_ml, pd_l, pd_dl,
                    gm_mb, gm_b, gm_db, gm_ml, gm_l, gm_dl,
                    bop_bits, plak_bits, sup_bits
                ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                ON CONFLICT (chart_id, gigi_no) DO UPDATE SET
                    is_missing = EXCLUDED.is_missing,
                    mobilitas = EXCLUDED.mobilitas,
                    furkasi = EXCLUDED.furkasi,
                    pd_mb = EXCLUDED.pd_mb, pd_b = EXCLUDED.pd_b, pd_db = EXCLUDED.pd_db,
                    pd_ml = EXCLUDED.pd_ml, pd_l = EXCLUDED.pd_l, pd_dl = EXCLUDED.pd_dl,
                    gm_mb = EXCLUDED.gm_mb, gm_b = EXCLUDED.gm_b, gm_db = EXCLUDED.gm_db,
                    gm_ml = EXCLUDED.gm_ml, gm_l = EXCLUDED.gm_l, gm_dl = EXCLUDED.gm_dl,
                    bop_bits = EXCLUDED.bop_bits,
                    plak_bits = EXCLUDED.plak_bits,
                    sup_bits = EXCLUDED.sup_bits
                """,
                (
                    chart_id, gigi_no, bool(d.get("is_missing", False)),
                    str(d.get("mobilitas") or "0"), str(d.get("furkasi") or "-"),
                    pds[0], pds[1], pds[2], pds[3], pds[4], pds[5],
                    gms[0], gms[1], gms[2], gms[3], gms[4], gms[5],
                    (d.get("bop") or "000000")[:6],
                    (d.get("plak") or "000000")[:6],
                    (d.get("sup") or "000000")[:6],
                ),
            )

        metrics = _compute_metrics(details)
        _log_perio(
            cur, int(kunjungan_id), pasien_id, actor_nama,
            "Simpan Periodontal Chart",
            f"Gigi terukur: {metrics['gigi_terukur']}, BOP: {metrics['bop_pct']}%, Plak: {metrics['plak_pct']}%, Rerata PD: {metrics['rerata_pd']} mm"
        )
        conn.commit()
        return jsonify({"success": True, "chart_id": chart_id, "metrics": metrics})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "message": str(e)}), 500
    finally:
        cur.close()
        conn.close()


@periodontal_bp.route("/api/klinik/periodontal/copy-previous/<int:kunjungan_id>", methods=["POST"])
def copy_previous_periodontal(kunjungan_id):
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

        cur.execute("SELECT chart_id, is_locked FROM periodontal_chart_trx WHERE kunjungan_id = %s", (kunjungan_id,))
        ex = cur.fetchone()
        if ex and ex[1]:
            return jsonify({"success": False, "message": "Periodontal Chart sudah dikunci"}), 409

        cur.execute(
            """
            SELECT pc.chart_id, pc.kunjungan_id, k.nomor_kunjungan, pc.jenis_probe
            FROM periodontal_chart_trx pc
            JOIN kunjungan_trx k ON k.kunjungan_id = pc.kunjungan_id
            WHERE pc.pasien_id = %s AND pc.kunjungan_id <> %s
            ORDER BY k.tanggal_kunjungan DESC, pc.chart_id DESC
            LIMIT 1
            """,
            (pasien_id, kunjungan_id),
        )
        prev = cur.fetchone()
        if not prev:
            return jsonify({"success": False, "message": "Belum ada Periodontal Chart pada kunjungan sebelumnya"}), 404
        prev_chart_id, prev_kid, prev_nomor, prev_probe = prev

        actor_nama = _get_actor_name(cur)
        if ex:
            chart_id = ex[0]
            cur.execute("DELETE FROM periodontal_detail_trx WHERE chart_id = %s", (chart_id,))
            cur.execute(
                "UPDATE periodontal_chart_trx SET copied_from_kunjungan_id = %s, updated_at = NOW() WHERE chart_id = %s",
                (prev_kid, chart_id),
            )
        else:
            cur.execute(
                """
                INSERT INTO periodontal_chart_trx (
                    kunjungan_id, pasien_id, jenis_pemeriksaan, jenis_probe,
                    dokter_id, dokter_nama, copied_from_kunjungan_id
                ) VALUES (%s, %s, 'Evaluasi', %s, %s, %s, %s)
                RETURNING chart_id
                """,
                (kunjungan_id, pasien_id, prev_probe, dokter_id, actor_nama, prev_kid),
            )
            chart_id = cur.fetchone()[0]

        cur.execute(
            """
            INSERT INTO periodontal_detail_trx (
                chart_id, gigi_no, is_missing, mobilitas, furkasi,
                pd_mb, pd_b, pd_db, pd_ml, pd_l, pd_dl,
                gm_mb, gm_b, gm_db, gm_ml, gm_l, gm_dl,
                bop_bits, plak_bits, sup_bits
            )
            SELECT %s, gigi_no, is_missing, mobilitas, furkasi,
                   pd_mb, pd_b, pd_db, pd_ml, pd_l, pd_dl,
                   gm_mb, gm_b, gm_db, gm_ml, gm_l, gm_dl,
                   bop_bits, plak_bits, sup_bits
            FROM periodontal_detail_trx
            WHERE chart_id = %s
            """,
            (chart_id, prev_chart_id),
        )
        copied_count = cur.rowcount

        _log_perio(
            cur, kunjungan_id, pasien_id, actor_nama,
            "Salin Kunjungan Sebelumnya",
            f"Menyalin {copied_count} gigi dari {prev_nomor}"
        )
        conn.commit()
        return jsonify({"success": True, "copied_count": copied_count, "from_kunjungan": prev_nomor})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "message": str(e)}), 500
    finally:
        cur.close()
        conn.close()


@periodontal_bp.route("/api/klinik/periodontal/lock", methods=["POST"])
def toggle_lock_periodontal():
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

        cur.execute("SELECT chart_id FROM periodontal_chart_trx WHERE kunjungan_id = %s", (int(kunjungan_id),))
        if not cur.fetchone():
            return jsonify({"success": False, "message": "Simpan Periodontal Chart terlebih dahulu sebelum mengunci"}), 400

        cur.execute(
            "UPDATE periodontal_chart_trx SET is_locked = %s, updated_at = NOW() WHERE kunjungan_id = %s",
            (locked, int(kunjungan_id)),
        )
        _log_perio(
            cur, int(kunjungan_id), pasien_id, _get_actor_name(cur),
            "Kunci Periodontal Chart" if locked else "Buka Kunci Periodontal Chart",
            "Chart dikunci (read-only)" if locked else "Chart dibuka kembali untuk edit",
        )
        conn.commit()
        return jsonify({"success": True, "is_locked": locked})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "message": str(e)}), 500
    finally:
        cur.close()
        conn.close()


@periodontal_bp.route("/api/klinik/periodontal/sync-summary/<int:kunjungan_id>", methods=["POST"])
def sync_periodontal_summary(kunjungan_id):
    auth_err = _require_login()
    if auth_err:
        return auth_err

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("SELECT chart_id FROM periodontal_chart_trx WHERE kunjungan_id = %s", (kunjungan_id,))
        row = cur.fetchone()
        if not row:
            return jsonify({"success": False, "message": "Simpan Periodontal Chart terlebih dahulu"}), 400

        cur.execute(
            """
            SELECT gigi_no, is_missing, mobilitas, furkasi,
                   pd_mb, pd_b, pd_db, pd_ml, pd_l, pd_dl,
                   gm_mb, gm_b, gm_db, gm_ml, gm_l, gm_dl,
                   bop_bits, plak_bits, sup_bits
            FROM periodontal_detail_trx
            WHERE chart_id = %s
            ORDER BY gigi_no
            """,
            (row[0],),
        )
        details = [
            {
                "gigi_no": str(r[0]),
                "is_missing": bool(r[1]),
                "mobilitas": r[2] or "0",
                "furkasi": r[3] or "-",
                "pd": [r[4], r[5], r[6], r[7], r[8], r[9]],
                "gm": [r[10], r[11], r[12], r[13], r[14], r[15]],
                "bop": r[16] or "000000",
                "plak": r[17] or "000000",
                "sup": r[18] or "000000",
            }
            for r in cur.fetchall()
        ]
        m = _compute_metrics(details)
        lines = [
            "RINGKASAN PERIODONTAL CHART:",
            f"- Gigi Terukur: {m['gigi_terukur']} ({m['sisi_terukur']} sisi)",
            f"- Plak: {m['plak_pct']}% | BOP: {m['bop_pct']}%",
            f"- Rerata PD: {m['rerata_pd']} mm | Rerata CAL: {m['rerata_cal']} mm | CAL Maks: {m['cal_max']} mm",
            f"- Poket >= 4 mm: {m['pd_ge_4']} sisi | Poket >= 6 mm: {m['pd_ge_6']} sisi",
            f"- Saran Diagnosis: {m['saran_diagnosis']}",
        ]
        return jsonify({"success": True, "summary_text": "\n".join(lines), "metrics": m})
    finally:
        cur.close()
        conn.close()
