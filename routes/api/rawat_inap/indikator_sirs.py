from calendar import monthrange
from datetime import date, datetime, timedelta
from io import BytesIO
from flask import Blueprint, jsonify, request, send_file, session
from extensions.db import get_db

indikator_sirs_api = Blueprint("indikator_sirs_api", __name__)

_SIRS_MENU_READY = False

KEMENKES_STANDARDS = {
    "BOR": {"label": "60% - 85%", "min": 60.0, "max": 85.0, "unit": "%"},
    "ALOS": {"label": "6 - 9 hari", "min": 6.0, "max": 9.0, "unit": "hari"},
    "TOI": {"label": "1 - 3 hari", "min": 1.0, "max": 3.0, "unit": "hari"},
    "BTO": {"label": "40 - 50 kali/thn", "annual_min": 40.0, "annual_max": 50.0, "unit": "kali"},
    "NDR": {"label": "< 25 ‰", "max": 25.0, "unit": "‰"},
    "GDR": {"label": "< 45 ‰", "max": 45.0, "unit": "‰"},
}


def _to_int(val):
    if val in (None, "", "null", "undefined"):
        return None
    try:
        return int(val)
    except Exception:
        return None


def _parse_date(val, fallback):
    if not val:
        return fallback
    try:
        return datetime.strptime(str(val).strip()[:10], "%Y-%m-%d").date()
    except Exception:
        return fallback


def _fmt_dt(val):
    if not val:
        return "-"
    if isinstance(val, str):
        return val[:16]
    return val.strftime("%Y-%m-%d %H:%M")


def _shift_month(year, month, delta):
    total = (year * 12 + (month - 1)) + delta
    y = total // 12
    m = (total % 12) + 1
    return y, m


def _classify_indicator(code, value, period_days=30):
    """Evaluate SIRS indicator against official Kemenkes RI standards."""
    val = float(value or 0.0)
    if code == "BOR":
        if val == 0:
            return {"status": "KOSONG", "badge": "Belum Ada Data", "tone": "muted"}
        if 60.0 <= val <= 85.0:
            return {"status": "IDEAL", "badge": "Ideal (Kemenkes)", "tone": "good"}
        if val < 60.0:
            return {"status": "RENDAH", "badge": "Di Bawah Ideal (<60%)", "tone": "warn"}
        return {"status": "TINGGI", "badge": "Overload (>85%)", "tone": "danger"}

    if code == "ALOS":
        if val == 0:
            return {"status": "KOSONG", "badge": "Belum Ada Keluar", "tone": "muted"}
        if 6.0 <= val <= 9.0:
            return {"status": "IDEAL", "badge": "Ideal (6-9 hr)", "tone": "good"}
        if val < 6.0:
            return {"status": "SINGKAT", "badge": "Singkat (<6 hr)", "tone": "info"}
        return {"status": "LAMA", "badge": "Memanjang (>9 hr)", "tone": "warn"}

    if code == "TOI":
        if val <= 0:
            return {"status": "TINGGI", "badge": "Padat / Penuh", "tone": "warn"}
        if 1.0 <= val <= 3.0:
            return {"status": "IDEAL", "badge": "Ideal (1-3 hr)", "tone": "good"}
        if val < 1.0:
            return {"status": "SINGKAT", "badge": "Sangat Padat (<1 hr)", "tone": "warn"}
        return {"status": "TINGGI", "badge": "Kosong Lama (>3 hr)", "tone": "warn"}

    if code == "BTO":
        if val == 0:
            return {"status": "KOSONG", "badge": "Belum Ada Keluar", "tone": "muted"}
        annualized = val * (365.0 / max(1, period_days))
        if 40.0 <= annualized <= 50.0:
            return {"status": "IDEAL", "badge": "Ideal (~40-50x/thn)", "tone": "good"}
        if annualized < 40.0:
            return {"status": "RENDAH", "badge": "Rendah (<40x/thn)", "tone": "warn"}
        return {"status": "TINGGI", "badge": "Tinggi (>50x/thn)", "tone": "info"}

    if code == "NDR":
        if val < 25.0:
            return {"status": "IDEAL", "badge": "Aman (<25‰)", "tone": "good"}
        return {"status": "WASPADA", "badge": "Melebihi Batas (>=25‰)", "tone": "danger"}

    if code == "GDR":
        if val < 45.0:
            return {"status": "IDEAL", "badge": "Aman (<45‰)", "tone": "good"}
        return {"status": "WASPADA", "badge": "Melebihi Batas (>=45‰)", "tone": "danger"}

    return {"status": "INFO", "badge": "Info", "tone": "muted"}


def _compute_sirs_metrics(
    beds,
    period_days,
    hari_perawatan,
    pasien_keluar,
    lama_dirawat,
    mati_kurang_48,
    mati_lebih_48,
):
    """Compute official BOR, ALOS, TOI, BTO, NDR, GDR indicators from raw census counts."""
    a_tt = max(0, int(beds or 0))
    t_days = max(1, int(period_days or 1))
    hp = max(0, int(hari_perawatan or 0))
    d_out = max(0, int(pasien_keluar or 0))
    ld = max(0, int(lama_dirawat or 0))
    m_lt48 = max(0, int(mati_kurang_48 or 0))
    m_ge48 = max(0, int(mati_lebih_48 or 0))
    m_total = m_lt48 + m_ge48
    keluar_hidup = max(0, d_out - m_total)

    tt_hari = a_tt * t_days
    bor = round((hp / tt_hari) * 100.0, 2) if tt_hari > 0 else 0.0
    alos = round(ld / d_out, 2) if d_out > 0 else 0.0
    toi = round((tt_hari - hp) / d_out, 2) if d_out > 0 else 0.0
    bto = round(d_out / a_tt, 2) if a_tt > 0 else 0.0
    bto_tahunan = round(bto * (365.0 / t_days), 2) if a_tt > 0 else 0.0
    ndr = round((m_ge48 / d_out) * 1000.0, 2) if d_out > 0 else 0.0
    gdr = round((m_total / d_out) * 1000.0, 2) if d_out > 0 else 0.0

    # Ideal Kemenkes rating
    statuses = {
        "BOR": _classify_indicator("BOR", bor, t_days),
        "ALOS": _classify_indicator("ALOS", alos, t_days),
        "TOI": _classify_indicator("TOI", toi, t_days),
        "BTO": _classify_indicator("BTO", bto, t_days),
        "NDR": _classify_indicator("NDR", ndr, t_days),
        "GDR": _classify_indicator("GDR", gdr, t_days),
    }

    return {
        "beds": a_tt,
        "period_days": t_days,
        "tt_hari": tt_hari,
        "hari_perawatan": hp,
        "pasien_keluar": d_out,
        "keluar_hidup": keluar_hidup,
        "lama_dirawat": ld,
        "mati_kurang_48": m_lt48,
        "mati_lebih_48": m_ge48,
        "mati_total": m_total,
        "bor": bor,
        "alos": alos,
        "toi": toi,
        "bto": bto,
        "bto_tahunan": bto_tahunan,
        "ndr": ndr,
        "gdr": gdr,
        "statuses": statuses,
    }


def _classify_death_from_row(cara_kode, cara_nama, kondisi_kode, kondisi_nama, status_antrian, masuk_dt, keluar_dt):
    """Return (is_dead, is_ge_48_hours, discharge_label)."""
    combined = " ".join([
        str(cara_kode or ""),
        str(cara_nama or ""),
        str(kondisi_kode or ""),
        str(kondisi_nama or ""),
        str(status_antrian or ""),
    ]).lower()

    label_parts = [p for p in [cara_nama, kondisi_nama] if p and str(p).strip() not in ("", "-")]
    discharge_label = " - ".join(label_parts) if label_parts else (status_antrian or "Pulang")

    is_dead = any(k in combined for k in ("meninggal", "mati", "wafat", "death", "doa"))
    if not is_dead:
        return False, False, discharge_label

    if any(k in combined for k in ("< 48", "<48", "kurang 48", "kurang dari 48", "doa")):
        return True, False, discharge_label
    if any(k in combined for k in (">= 48", ">=48", "> 48", ">48", "lebih 48", "lebih dari 48")):
        return True, True, discharge_label

    if masuk_dt and keluar_dt:
        try:
            diff_hours = (keluar_dt - masuk_dt).total_seconds() / 3600.0
            return True, diff_hours >= 48.0, discharge_label
        except Exception:
            pass

    return True, False, discharge_label


def ensure_indikator_sirs_schema(cur):
    """Register Indikator Rawat Inap (SIRS) menu in sidebar under Laporan (Rawat Inap)."""
    global _SIRS_MENU_READY
    if _SIRS_MENU_READY:
        return

    cur.execute("SAVEPOINT sp_sirs_menu")
    try:
        cur.execute(
            "SELECT menu_id, menu_group, urut FROM menu_mst WHERE route = %s LIMIT 1",
            ("rawat_inap.indikator_sirs",),
        )
        existing = cur.fetchone()
        if existing:
            if (existing[1] or "").strip().lower() != "laporan" or (existing[2] or 0) != 70:
                cur.execute(
                    """
                    UPDATE menu_mst
                    SET menu_group = 'Laporan',
                        menu_nama = 'Indikator Rawat Inap (SIRS)',
                        urut = 70
                    WHERE menu_id = %s
                    """,
                    (existing[0],),
                )
        else:
            cur.execute(
                """
                INSERT INTO menu_mst (modul_id, menu_nama, route, icon, menu_group, urut)
                VALUES (14, %s, %s, %s, %s, 70)
                RETURNING menu_id
                """,
                (
                    "Indikator Rawat Inap (SIRS)",
                    "rawat_inap.indikator_sirs",
                    "kamar.png",
                    "Laporan",
                ),
            )
            row = cur.fetchone()
            if row:
                cur.execute(
                    """
                    INSERT INTO role_menu_map (role_id, menu_id, can_view, can_add, can_edit, can_delete)
                    SELECT DISTINCT
                        rm.role_id,
                        %s,
                        TRUE,
                        FALSE,
                        FALSE,
                        FALSE
                    FROM role_modul_map rm
                    WHERE rm.modul_id = 14
                    ON CONFLICT (role_id, menu_id) DO NOTHING
                    """,
                    (row[0],),
                )
        cur.execute("RELEASE SAVEPOINT sp_sirs_menu")
    except Exception:
        cur.execute("ROLLBACK TO SAVEPOINT sp_sirs_menu")

    _SIRS_MENU_READY = True


def _fetch_rooms_and_beds(cur, ruangan_id=None, kelas_id=None):
    """Fetch active inpatient rooms and bed counts."""
    where = ["r.instalasi_id = 5", "COALESCE(r.status, TRUE) = TRUE"]
    params = []
    if ruangan_id:
        where.append("r.ruangan_id = %s")
        params.append(ruangan_id)
    if kelas_id:
        where.append("r.kelas_pelayanan_id = %s")
        params.append(kelas_id)

    cur.execute(
        f"""
        SELECT
            r.ruangan_id,
            r.ruangan_nama,
            r.kelas_pelayanan_id,
            COALESCE(kp.kelas_pelayanan_nama, 'Reguler') AS kelas_nama,
            COUNT(b.bed_id) AS jumlah_tt,
            COUNT(b.bed_id) FILTER (WHERE UPPER(COALESCE(b.status_bed, 'TERSEDIA')) = 'TERISI') AS tt_terisi_live,
            COUNT(b.bed_id) FILTER (WHERE UPPER(COALESCE(b.status_bed, 'TERSEDIA')) = 'TERSEDIA') AS tt_tersedia_live
        FROM ruangan_mst r
        LEFT JOIN kelas_pelayanan_mst kp ON kp.kelas_pelayanan_id = r.kelas_pelayanan_id
        LEFT JOIN kamar_mst km ON km.ruangan_id = r.ruangan_id AND COALESCE(km.status, TRUE) = TRUE
        LEFT JOIN bed_mst b ON b.kamar_id = km.kamar_id AND COALESCE(b.is_active, TRUE) = TRUE
        WHERE {' AND '.join(where)}
        GROUP BY r.ruangan_id, r.ruangan_nama, r.kelas_pelayanan_id, kp.kelas_pelayanan_nama
        ORDER BY r.ruangan_nama ASC
        """,
        tuple(params),
    )
    rooms = []
    for r in cur.fetchall():
        rooms.append({
            "ruangan_id": r[0],
            "ruangan_nama": r[1] or "-",
            "kelas_id": r[2],
            "kelas_nama": r[3] or "Reguler",
            "jumlah_tt": int(r[4] or 0),
            "tt_terisi_live": int(r[5] or 0),
            "tt_tersedia_live": int(r[6] or 0),
        })
    return rooms


def _build_sirs_report_data(cur, start_date, end_date, ruangan_id=None, kelas_id=None, include_trend=True, trend_months=6):
    """Compute complete Kemenkes SIRS report data for the selected date range and filters."""
    today = date.today()
    if end_date < start_date:
        start_date, end_date = end_date, start_date

    period_days = (end_date - start_date).days + 1
    rooms = _fetch_rooms_and_beds(cur, ruangan_id=ruangan_id, kelas_id=kelas_id)
    room_map = {r["ruangan_id"]: r for r in rooms}
    allowed_room_ids = list(room_map.keys())

    # Census statistics accumulator per room
    hp_by_room = {rid: 0 for rid in allowed_room_ids}
    out_by_room = {
        rid: {"d_out": 0, "ld": 0, "mati_lt48": 0, "mati_ge48": 0}
        for rid in allowed_room_ids
    }
    discharged_details = []
    pasien_masuk_periode = 0
    pasien_masih_dirawat = 0

    if allowed_room_ids:
        # 1. Patient-days (Hari Perawatan / midnight census) across room stay segments
        cur.execute(
            """
            WITH kit_resolved AS (
                SELECT
                    kit.kunjungan_inap_id,
                    kit.kunjungan_id,
                    kit.ruangan_id AS kit_ruangan_id,
                    COALESCE(kit.tanggal_inap, k.tanggal_kunjungan) AS masuk_dt,
                    COALESCE(kp.tanggal_pulang, kit.tanggal_pulang) AS keluar_dt
                FROM kunjungan_inap_trx kit
                JOIN kunjungan_trx k ON k.kunjungan_id = kit.kunjungan_id
                LEFT JOIN LATERAL (
                    SELECT x.tanggal_pulang
                    FROM kunjungan_pulang_trx x
                    WHERE (x.kunjungan_nginap_id = kit.kunjungan_inap_id OR x.kunjungan_id = k.kunjungan_id)
                    ORDER BY x.tanggal_pulang DESC NULLS LAST, x.kunjungan_pulang_id DESC
                    LIMIT 1
                ) kp ON TRUE
                WHERE k.batal_periksa_id IS NULL
            ),
            stay_segments AS (
                SELECT
                    COALESCE(kk.ruangan_id, km.ruangan_id, kr.kit_ruangan_id) AS ruangan_id,
                    DATE(COALESCE(kk.tanggal_masuk, kr.masuk_dt)) AS seg_start,
                    DATE(COALESCE(kk.tanggal_keluar, kr.keluar_dt)) AS seg_end
                FROM kit_resolved kr
                LEFT JOIN kunjungan_inap_kamar_trx kk ON kk.kunjungan_inap_id = kr.kunjungan_inap_id
                LEFT JOIN kamar_mst km ON km.kamar_id = kk.kamar_id
            )
            SELECT
                s.ruangan_id,
                SUM(
                    CASE
                        WHEN s.seg_start IS NULL THEN 0
                        WHEN s.seg_end IS NOT NULL AND s.seg_end <= s.seg_start THEN
                            CASE WHEN s.seg_start BETWEEN %s AND %s THEN 1 ELSE 0 END
                        WHEN s.seg_end IS NOT NULL AND s.seg_end > s.seg_start THEN
                            GREATEST(0, (LEAST(s.seg_end - 1, %s) - GREATEST(s.seg_start, %s)) + 1)
                        ELSE
                            GREATEST(0, (LEAST(LEAST(CURRENT_DATE, %s), %s) - GREATEST(s.seg_start, %s)) + 1)
                    END
                ) AS hp_days
            FROM stay_segments s
            WHERE s.ruangan_id = ANY(%s)
              AND s.seg_start <= %s
              AND (s.seg_end IS NULL OR s.seg_end >= %s)
            GROUP BY s.ruangan_id
            """,
            (
                start_date,
                end_date,
                end_date,
                start_date,
                end_date,
                end_date,
                start_date,
                allowed_room_ids,
                end_date,
                start_date,
            ),
        )
        for rid, hp_val in cur.fetchall():
            if rid in hp_by_room:
                hp_by_room[rid] = int(hp_val or 0)

        # 2. Summary admission & still-inpatient counts
        cur.execute(
            """
            SELECT
                COUNT(*) FILTER (
                    WHERE DATE(COALESCE(kit.tanggal_inap, k.tanggal_kunjungan)) BETWEEN %s AND %s
                ) AS masuk_cnt,
                COUNT(*) FILTER (
                    WHERE COALESCE(kp.tanggal_pulang, kit.tanggal_pulang) IS NULL
                ) AS masih_dirawat_cnt
            FROM kunjungan_inap_trx kit
            JOIN kunjungan_trx k ON k.kunjungan_id = kit.kunjungan_id
            LEFT JOIN LATERAL (
                SELECT x.tanggal_pulang
                FROM kunjungan_pulang_trx x
                WHERE (x.kunjungan_nginap_id = kit.kunjungan_inap_id OR x.kunjungan_id = k.kunjungan_id)
                ORDER BY x.tanggal_pulang DESC NULLS LAST, x.kunjungan_pulang_id DESC
                LIMIT 1
            ) kp ON TRUE
            WHERE k.batal_periksa_id IS NULL
              AND kit.ruangan_id = ANY(%s)
            """,
            (start_date, end_date, allowed_room_ids),
        )
        cnt_row = cur.fetchone() or (0, 0)
        pasien_masuk_periode = int(cnt_row[0] or 0)
        pasien_masih_dirawat = int(cnt_row[1] or 0)

        # 3. Discharged episodes in [start_date, end_date] for ALOS, TOI, BTO, NDR, GDR & Audit table
        cur.execute(
            """
            SELECT
                kit.kunjungan_inap_id,
                kit.kunjungan_id,
                kit.ruangan_id,
                COALESCE(r.ruangan_nama, '-'),
                k.nomor_kunjungan,
                p.no_rm,
                p.nama_lengkap,
                COALESCE(kit.tanggal_inap, k.tanggal_kunjungan) AS masuk_dt,
                COALESCE(kp.tanggal_pulang, kit.tanggal_pulang) AS keluar_dt,
                kp.cara_pulang_kode,
                kp.cara_pulang_nama,
                kp.cara_pulang_kondisi_kode,
                kp.cara_pulang_kondisi_nama,
                k.status_antrian,
                TRIM(
                    COALESCE(d.gelar_depan || ' ', '') ||
                    COALESCE(d.nama_dokter, '-') ||
                    COALESCE(' ' || d.gelar_belakang, '')
                ) AS dpjp_nama
            FROM kunjungan_inap_trx kit
            JOIN kunjungan_trx k ON k.kunjungan_id = kit.kunjungan_id
            JOIN pasien_mst p ON p.pasien_id = kit.pasien_id
            LEFT JOIN ruangan_mst r ON r.ruangan_id = kit.ruangan_id
            LEFT JOIN dokter_mst d ON d.dokter_id = kit.dpjp1_id
            LEFT JOIN LATERAL (
                SELECT
                    x.tanggal_pulang,
                    cp.cara_pulang_kode,
                    cp.cara_pulang_nama,
                    ck.cara_pulang_kondisi_kode,
                    ck.cara_pulang_kondisi_nama
                FROM kunjungan_pulang_trx x
                LEFT JOIN cara_pulang_mst cp ON cp.cara_pulang_id = x.cara_pulang_id
                LEFT JOIN cara_pulang_kondisi_mst ck ON ck.cara_pulang_kondisi_id = x.kondisi_pulang_id
                WHERE (x.kunjungan_nginap_id = kit.kunjungan_inap_id OR x.kunjungan_id = k.kunjungan_id)
                ORDER BY x.tanggal_pulang DESC NULLS LAST, x.kunjungan_pulang_id DESC
                LIMIT 1
            ) kp ON TRUE
            WHERE k.batal_periksa_id IS NULL
              AND kit.ruangan_id = ANY(%s)
              AND COALESCE(kp.tanggal_pulang, kit.tanggal_pulang) IS NOT NULL
              AND DATE(COALESCE(kp.tanggal_pulang, kit.tanggal_pulang)) BETWEEN %s AND %s
            ORDER BY COALESCE(kp.tanggal_pulang, kit.tanggal_pulang) DESC
            """,
            (allowed_room_ids, start_date, end_date),
        )
        for row in cur.fetchall():
            (
                inap_id,
                kunj_id,
                rid,
                r_nama,
                no_kunj,
                no_rm,
                nama_pasien,
                masuk_dt,
                keluar_dt,
                cp_kode,
                cp_nama,
                ck_kode,
                ck_nama,
                st_antrian,
                dpjp_nama,
            ) = row

            ld_days = 1
            if masuk_dt and keluar_dt:
                d_m = masuk_dt.date() if isinstance(masuk_dt, datetime) else masuk_dt
                d_k = keluar_dt.date() if isinstance(keluar_dt, datetime) else keluar_dt
                ld_days = max(1, (d_k - d_m).days)

            is_dead, is_ge48, discharge_label = _classify_death_from_row(
                cp_kode, cp_nama, ck_kode, ck_nama, st_antrian, masuk_dt, keluar_dt
            )

            if rid in out_by_room:
                out_by_room[rid]["d_out"] += 1
                out_by_room[rid]["ld"] += ld_days
                if is_dead:
                    if is_ge48:
                        out_by_room[rid]["mati_ge48"] += 1
                    else:
                        out_by_room[rid]["mati_lt48"] += 1

            death_category = "HIDUP"
            if is_dead:
                death_category = "MATI_GE_48" if is_ge48 else "MATI_LT_48"

            discharged_details.append({
                "kunjungan_inap_id": inap_id,
                "kunjungan_id": kunj_id,
                "ruangan": r_nama,
                "nomor_kunjungan": no_kunj or "-",
                "no_rm": no_rm or "-",
                "nama_pasien": nama_pasien or "-",
                "dpjp": (dpjp_nama or "-").strip() or "-",
                "tanggal_masuk": _fmt_dt(masuk_dt),
                "tanggal_keluar": _fmt_dt(keluar_dt),
                "lama_dirawat": ld_days,
                "cara_kondisi_keluar": discharge_label,
                "kategori": death_category,
            })

    # Per-room metrics & hospital totals
    total_beds = 0
    total_hp = 0
    total_d_out = 0
    total_ld = 0
    total_m_lt48 = 0
    total_m_ge48 = 0
    total_terisi_live = 0

    room_rows = []
    for r in rooms:
        rid = r["ruangan_id"]
        o = out_by_room.get(rid, {"d_out": 0, "ld": 0, "mati_lt48": 0, "mati_ge48": 0})
        hp_val = hp_by_room.get(rid, 0)

        m = _compute_sirs_metrics(
            beds=r["jumlah_tt"],
            period_days=period_days,
            hari_perawatan=hp_val,
            pasien_keluar=o["d_out"],
            lama_dirawat=o["ld"],
            mati_kurang_48=o["mati_lt48"],
            mati_lebih_48=o["mati_ge48"],
        )
        room_rows.append({
            "ruangan_id": rid,
            "ruangan_nama": r["ruangan_nama"],
            "kelas_nama": r["kelas_nama"],
            "tt_terisi_live": r["tt_terisi_live"],
            **m,
        })

        total_beds += r["jumlah_tt"]
        total_terisi_live += r["tt_terisi_live"]
        total_hp += hp_val
        total_d_out += o["d_out"]
        total_ld += o["ld"]
        total_m_lt48 += o["mati_lt48"]
        total_m_ge48 += o["mati_ge48"]

    summary = _compute_sirs_metrics(
        beds=total_beds,
        period_days=period_days,
        hari_perawatan=total_hp,
        pasien_keluar=total_d_out,
        lama_dirawat=total_ld,
        mati_kurang_48=total_m_lt48,
        mati_lebih_48=total_m_ge48,
    )
    summary["pasien_masuk"] = pasien_masuk_periode
    summary["pasien_masih_dirawat"] = pasien_masih_dirawat
    summary["tt_terisi_live"] = total_terisi_live
    summary["start_date"] = start_date.strftime("%Y-%m-%d")
    summary["end_date"] = end_date.strftime("%Y-%m-%d")

    # Optional monthly trend up to end_date's month
    trend = []
    if include_trend and allowed_room_ids:
        anchor_y, anchor_m = end_date.year, end_date.month
        for offset in range(-(max(1, trend_months) - 1), 1):
            y, m_num = _shift_month(anchor_y, anchor_m, offset)
            m_start = date(y, m_num, 1)
            m_end = date(y, m_num, monthrange(y, m_num)[1])
            if m_start > today:
                continue
            rep = _build_sirs_report_data(
                cur,
                m_start,
                min(m_end, today) if (y == today.year and m_num == today.month) else m_end,
                ruangan_id=ruangan_id,
                kelas_id=kelas_id,
                include_trend=False,
            )
            msum = rep["summary"]
            trend.append({
                "bulan": m_start.strftime("%Y-%m"),
                "label": m_start.strftime("%b %Y"),
                "bor": msum["bor"],
                "alos": msum["alos"],
                "toi": msum["toi"],
                "bto": msum["bto"],
                "ndr": msum["ndr"],
                "gdr": msum["gdr"],
                "hari_perawatan": msum["hari_perawatan"],
                "pasien_keluar": msum["pasien_keluar"],
            })

    return {
        "summary": summary,
        "rooms": room_rows,
        "discharged_patients": discharged_details[:300],
        "trend": trend,
        "standards": KEMENKES_STANDARDS,
    }


@indikator_sirs_api.route("/api/rawat_inap/indikator_sirs/init", methods=["GET"])
def sirs_init():
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_indikator_sirs_schema(cur)
        conn.commit()

        cur.execute(
            """
            SELECT ruangan_id, ruangan_nama
            FROM ruangan_mst
            WHERE instalasi_id = 5
              AND COALESCE(status, TRUE) = TRUE
            ORDER BY ruangan_nama ASC
            """
        )
        ruangan_list = [{"id": r[0], "nama": r[1]} for r in cur.fetchall()]

        cur.execute(
            """
            SELECT DISTINCT kp.kelas_pelayanan_id, kp.kelas_pelayanan_nama
            FROM ruangan_mst r
            JOIN kelas_pelayanan_mst kp ON kp.kelas_pelayanan_id = r.kelas_pelayanan_id
            WHERE r.instalasi_id = 5
              AND COALESCE(r.status, TRUE) = TRUE
            ORDER BY kp.kelas_pelayanan_nama ASC
            """
        )
        kelas_list = [{"id": r[0], "nama": r[1]} for r in cur.fetchall()]

        cur.execute("SELECT nama_rs, kode_rs FROM profil_rs ORDER BY profil_rs_id ASC LIMIT 1")
        rs = cur.fetchone()
        rs_info = {
            "nama_rs": (rs[0] if rs and rs[0] else "DSmartHealth Hospital"),
            "kode_rs": (rs[1] if rs and rs[1] else "-"),
        }

        today = date.today()
        default_start = today.replace(day=1).strftime("%Y-%m-%d")
        default_end = today.strftime("%Y-%m-%d")

        return jsonify({
            "success": True,
            "rs_info": rs_info,
            "ruangan_list": ruangan_list,
            "kelas_list": kelas_list,
            "default_start": default_start,
            "default_end": default_end,
            "standards": KEMENKES_STANDARDS,
        })
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "msg": str(e)}), 500
    finally:
        cur.close()
        conn.close()


@indikator_sirs_api.route("/api/rawat_inap/indikator_sirs/rekap", methods=["GET"])
def sirs_rekap():
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    today = date.today()
    start_date = _parse_date(request.args.get("start_date"), today.replace(day=1))
    end_date = _parse_date(request.args.get("end_date"), today)
    ruangan_id = _to_int(request.args.get("ruangan_id"))
    kelas_id = _to_int(request.args.get("kelas_id"))
    trend_months = _to_int(request.args.get("trend_months")) or 6
    trend_months = max(3, min(12, trend_months))

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_indikator_sirs_schema(cur)
        conn.commit()

        data = _build_sirs_report_data(
            cur,
            start_date=start_date,
            end_date=end_date,
            ruangan_id=ruangan_id,
            kelas_id=kelas_id,
            include_trend=True,
            trend_months=trend_months,
        )
        return jsonify({"success": True, **data})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "msg": str(e)}), 500
    finally:
        cur.close()
        conn.close()


@indikator_sirs_api.route("/api/rawat_inap/indikator_sirs/export_excel", methods=["GET"])
def sirs_export_excel():
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Border, Font, PatternFill, Side

    today = date.today()
    start_date = _parse_date(request.args.get("start_date"), today.replace(day=1))
    end_date = _parse_date(request.args.get("end_date"), today)
    ruangan_id = _to_int(request.args.get("ruangan_id"))
    kelas_id = _to_int(request.args.get("kelas_id"))

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("SELECT nama_rs, kode_rs FROM profil_rs ORDER BY profil_rs_id ASC LIMIT 1")
        rs = cur.fetchone()
        nama_rs = rs[0] if rs and rs[0] else "DSmartHealth Hospital"
        kode_rs = rs[1] if rs and rs[1] else "-"

        report = _build_sirs_report_data(
            cur,
            start_date=start_date,
            end_date=end_date,
            ruangan_id=ruangan_id,
            kelas_id=kelas_id,
            include_trend=False,
        )
    finally:
        cur.close()
        conn.close()

    wb = Workbook()
    ws = wb.active
    ws.title = "Rekap Indikator SIRS"

    head_fill = PatternFill(start_color="0E5A51", end_color="0E5A51", fill_type="solid")
    sub_fill = PatternFill(start_color="E3F4EE", end_color="E3F4EE", fill_type="solid")
    white_bold = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
    dark_bold = Font(name="Calibri", size=11, bold=True, color="0B463F")
    title_font = Font(name="Calibri", size=14, bold=True, color="0B463F")
    thin = Side(border_style="thin", color="CBD5E1")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)

    s = report["summary"]

    ws["A1"] = f"LAPORAN INDIKATOR PELAYANAN RAWAT INAP (SIRS RL 1.2) — {nama_rs}"
    ws["A1"].font = title_font
    ws["A2"] = f"Kode RS: {kode_rs} | Periode: {s['start_date']} s/d {s['end_date']} ({s['period_days']} Hari)"

    # Section 1: Summary KPI Table
    ws.append([])
    ws.append(["Kode", "Indikator SIRS", "Nilai", "Satuan", "Standar Ideal Kemenkes", "Status", "Rumus / Komponen Data"])
    for cell in ws[4]:
        cell.fill = head_fill
        cell.font = white_bold
        cell.border = border
        cell.alignment = Alignment(horizontal="center", vertical="center")

    kpi_rows = [
        ("BOR", "Bed Occupancy Rate (Tingkat Hunian TT)", s["bor"], "%", "60% - 85%", s["statuses"]["BOR"]["badge"], f"HP ({s['hari_perawatan']}) / (TT ({s['beds']}) x {s['period_days']} hr)"),
        ("ALOS", "Average Length of Stay (Rata-rata Lama Rawat)", s["alos"], "hari", "6 - 9 hari", s["statuses"]["ALOS"]["badge"], f"Lama Dirawat ({s['lama_dirawat']} hr) / Pasien Keluar ({s['pasien_keluar']})"),
        ("TOI", "Turn Over Interval (Tenggang Perputaran TT)", s["toi"], "hari", "1 - 3 hari", s["statuses"]["TOI"]["badge"], f"((TT x Hari) - HP) ({s['tt_hari'] - s['hari_perawatan']}) / Keluar ({s['pasien_keluar']})"),
        ("BTO", "Bed Turn Over (Frekuensi Pemakaian TT)", s["bto"], "kali", "40 - 50 kali/thn", f"{s['statuses']['BTO']['badge']} (~{s['bto_tahunan']}x/thn)", f"Pasien Keluar ({s['pasien_keluar']}) / TT ({s['beds']})"),
        ("NDR", "Net Death Rate (Kematian >= 48 Jam)", s["ndr"], "‰", "< 25 ‰", s["statuses"]["NDR"]["badge"], f"Mati >= 48j ({s['mati_lebih_48']}) / Keluar ({s['pasien_keluar']}) x 1000"),
        ("GDR", "Gross Death Rate (Kematian Umum)", s["gdr"], "‰", "< 45 ‰", s["statuses"]["GDR"]["badge"], f"Total Mati ({s['mati_total']}) / Keluar ({s['pasien_keluar']}) x 1000"),
    ]
    for row_vals in kpi_rows:
        ws.append(list(row_vals))
        for c in ws[ws.max_row]:
            c.border = border

    # Section 2: Per-Room Table
    ws.append([])
    ws.append(["REKAPITULASI INDIKATOR SIRS PER RUANGAN / BANGSAL"])
    ws[ws.max_row][0].font = dark_bold

    headers_room = [
        "No", "Ruangan / Bangsal", "Kelas", "TT (A)", "Hari Perawatan (HP)",
        "Pasien Keluar (D)", "Lama Dirawat (LD)", "Mati <48j", "Mati >=48j",
        "BOR (%)", "ALOS (hr)", "TOI (hr)", "BTO (x)", "NDR (‰)", "GDR (‰)"
    ]
    ws.append(headers_room)
    for cell in ws[ws.max_row]:
        cell.fill = head_fill
        cell.font = white_bold
        cell.border = border
        cell.alignment = Alignment(horizontal="center", vertical="center")

    for idx, r in enumerate(report["rooms"], start=1):
        ws.append([
            idx, r["ruangan_nama"], r["kelas_nama"], r["beds"], r["hari_perawatan"],
            r["pasien_keluar"], r["lama_dirawat"], r["mati_kurang_48"], r["mati_lebih_48"],
            r["bor"], r["alos"], r["toi"], r["bto"], r["ndr"], r["gdr"],
        ])
        for c in ws[ws.max_row]:
            c.border = border

    # Totals row
    ws.append([
        "", "TOTAL / RATA-RATA RS", "-", s["beds"], s["hari_perawatan"],
        s["pasien_keluar"], s["lama_dirawat"], s["mati_kurang_48"], s["mati_lebih_48"],
        s["bor"], s["alos"], s["toi"], s["bto"], s["ndr"], s["gdr"],
    ])
    for c in ws[ws.max_row]:
        c.fill = sub_fill
        c.font = dark_bold
        c.border = border

    for col in ws.columns:
        max_len = max((len(str(cell.value or "")) for cell in col), default=10)
        ws.column_dimensions[col[0].column_letter].width = min(46, max(12, max_len + 3))

    # Sheet 2: Audit Pasien Keluar
    ws2 = wb.create_sheet("Detail Pasien Keluar")
    ws2.append([
        "No", "No. RM", "No. Kunjungan", "Nama Pasien", "Ruangan",
        "DPJP", "Tgl Masuk", "Tgl Keluar", "Lama Dirawat (hr)", "Cara / Kondisi Keluar", "Kategori SIRS"
    ])
    for cell in ws2[1]:
        cell.fill = head_fill
        cell.font = white_bold
        cell.border = border

    for idx, pt in enumerate(report["discharged_patients"], start=1):
        ws2.append([
            idx, pt["no_rm"], pt["nomor_kunjungan"], pt["nama_pasien"], pt["ruangan"],
            pt["dpjp"], pt["tanggal_masuk"], pt["tanggal_keluar"], pt["lama_dirawat"],
            pt["cara_kondisi_keluar"], pt["kategori"],
        ])
        for c in ws2[ws2.max_row]:
            c.border = border

    for col in ws2.columns:
        max_len = max((len(str(cell.value or "")) for cell in col), default=10)
        ws2.column_dimensions[col[0].column_letter].width = min(38, max(12, max_len + 3))

    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)
    filename = f"Laporan_SIRS_Rawat_Inap_{s['start_date']}_sd_{s['end_date']}.xlsx"
    return send_file(
        buf,
        as_attachment=True,
        download_name=filename,
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
