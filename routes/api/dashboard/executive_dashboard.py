from datetime import date, datetime, timedelta
from flask import Blueprint, jsonify, request, session
from extensions.db import get_db

executive_dashboard_api = Blueprint(
    "executive_dashboard_api",
    __name__,
    url_prefix="/api/dashboard/executive"
)


def _resolve_period(period_key, start_arg, end_arg):
    today = date.today()
    key = (period_key or "year").lower()

    if start_arg and end_arg:
        try:
            start_dt = datetime.strptime(start_arg, "%Y-%m-%d").date()
            end_dt = datetime.strptime(end_arg, "%Y-%m-%d").date()
            if start_dt > end_dt:
                start_dt, end_dt = end_dt, start_dt
            key = "custom"
        except ValueError:
            key = "year"
            start_dt = date(today.year, 1, 1)
            end_dt = today
    elif key == "today":
        start_dt = today
        end_dt = today
    elif key == "7d":
        start_dt = today - timedelta(days=6)
        end_dt = today
    elif key == "30d":
        start_dt = today - timedelta(days=29)
        end_dt = today
    elif key == "month":
        start_dt = today.replace(day=1)
        end_dt = today
    else:
        key = "year"
        start_dt = date(today.year, 1, 1)
        end_dt = today

    span_days = (end_dt - start_dt).days + 1
    prev_end = start_dt - timedelta(days=1)
    prev_start = prev_end - timedelta(days=span_days - 1)
    granularity = "month" if span_days > 62 else "day"

    labels_map = {
        "today": "Hari Ini",
        "7d": "7 Hari Terakhir",
        "30d": "30 Hari Terakhir",
        "month": "Bulan Ini",
        "year": f"Tahun {today.year} (YTD)",
        "custom": f"{start_dt.strftime('%d/%m/%Y')} - {end_dt.strftime('%d/%m/%Y')}",
    }

    return {
        "key": key,
        "label": labels_map.get(key, "Periode Terpilih"),
        "start": start_dt,
        "end": end_dt,
        "prev_start": prev_start,
        "prev_end": prev_end,
        "granularity": granularity,
    }


def _calc_delta_pct(current_val, prev_val):
    if prev_val == 0:
        return 100.0 if current_val > 0 else 0.0
    return round(((current_val - prev_val) / prev_val) * 100.0, 1)


@executive_dashboard_api.route("/overview", methods=["GET"])
def get_executive_overview():
    if "users_id" not in session or "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    period = _resolve_period(
        request.args.get("period"),
        request.args.get("start_date"),
        request.args.get("end_date"),
    )
    start_dt = period["start"]
    end_dt = period["end"]
    prev_start = period["prev_start"]
    prev_end = period["prev_end"]
    granularity = period["granularity"]

    conn = get_db()
    cur = conn.cursor()

    try:
        # 1. PROFIL RS & ROLE USER
        cur.execute("""
            SELECT nama_rs, kode_rs, alamat, logo_icon
            FROM profil_rs
            ORDER BY profil_rs_id ASC
            LIMIT 1
        """)
        rs_row = cur.fetchone()

        cur.execute("""
            SELECT role_nama
            FROM role_mst
            WHERE role_id = %s
            LIMIT 1
        """, (session["role_id"],))
        role_row = cur.fetchone()

        hospital = {
            "nama_rs": rs_row[0] if rs_row and rs_row[0] else "DSmartHealth",
            "kode_rs": rs_row[1] if rs_row and rs_row[1] else "-",
            "alamat": rs_row[2] if rs_row and rs_row[2] else "",
            "logo_icon": rs_row[3] if rs_row and rs_row[3] else "",
            "role_nama": role_row[0] if role_row else "User",
            "display_name": session.get("display_name") or session.get("username", "Admin"),
        }

        # 2. LIVE SNAPSHOT (REAL-TIME)
        cur.execute("""
            SELECT
                COUNT(*) FILTER (WHERE DATE(tanggal_kunjungan) = CURRENT_DATE),
                COUNT(*) FILTER (WHERE UPPER(COALESCE(status_antrian, '')) = 'ANTRIAN')
            FROM kunjungan_trx
            WHERE batal_periksa_id IS NULL
        """)
        kunj_live = cur.fetchone()

        cur.execute("""
            SELECT COUNT(*)
            FROM kunjungan_inap_trx
            WHERE tanggal_pulang IS NULL
        """)
        rawat_inap_aktif = int(cur.fetchone()[0] or 0)

        cur.execute("""
            SELECT
                COUNT(*) AS total_bed,
                COUNT(*) FILTER (WHERE UPPER(COALESCE(b.status_bed, '')) = 'TERISI') AS terisi,
                COUNT(*) FILTER (WHERE UPPER(COALESCE(b.status_bed, '')) = 'TERSEDIA') AS tersedia
            FROM bed_mst b
            JOIN kamar_mst km ON km.kamar_id = b.kamar_id
            WHERE b.is_active = TRUE
              AND COALESCE(km.status, TRUE) = TRUE
        """)
        bed_row = cur.fetchone()
        total_bed = int(bed_row[0] or 0)
        bed_terisi = int(bed_row[1] or 0)
        bed_tersedia = int(bed_row[2] or 0)
        bor_pct = round((bed_terisi / total_bed) * 100.0, 1) if total_bed > 0 else 0.0

        cur.execute("""
            SELECT
                COUNT(*) FILTER (WHERE UPPER(COALESCE(status_antrian, '')) = 'ANTRIAN'),
                COUNT(*) FILTER (WHERE UPPER(COALESCE(status_antrian, '')) = 'SEDANG DI KERJAKAN')
            FROM eresep_trx
        """)
        eresep_live = cur.fetchone()

        cur.execute("""
            SELECT COUNT(*)
            FROM lab_order_trx
            WHERE UPPER(COALESCE(status_antrian, '')) = 'ANTRIAN'
        """)
        lab_menunggu = int(cur.fetchone()[0] or 0)

        cur.execute("""
            SELECT COUNT(*)
            FROM radiologi_order_trx
            WHERE UPPER(COALESCE(status_antrian, '')) = 'ANTRIAN'
        """)
        rad_menunggu = int(cur.fetchone()[0] or 0)

        cur.execute("""
            SELECT
                COUNT(*) FILTER (WHERE exp_date < CURRENT_DATE),
                COUNT(*) FILTER (WHERE exp_date >= CURRENT_DATE AND exp_date <= CURRENT_DATE + INTERVAL '90 days')
            FROM obat_batch_stok
            WHERE status = TRUE
              AND qty_sisa > 0
              AND exp_date IS NOT NULL
        """)
        obat_exp_row = cur.fetchone()

        cur.execute("SELECT COUNT(*) FROM pasien_mst WHERE status = TRUE")
        pasien_terdaftar = int(cur.fetchone()[0] or 0)

        cur.execute("SELECT COUNT(*) FROM dokter_mst WHERE status = TRUE")
        dokter_aktif = int(cur.fetchone()[0] or 0)

        cur.execute("""
            SELECT COUNT(*)
            FROM pegawai_mst
            WHERE LOWER(COALESCE(status, 'true')) IN ('true', '1', 'aktif', 't')
        """)
        pegawai_aktif = int(cur.fetchone()[0] or 0)

        live = {
            "kunjungan_hari_ini": int(kunj_live[0] or 0),
            "antrian_pelayanan": int(kunj_live[1] or 0),
            "rawat_inap_aktif": rawat_inap_aktif,
            "bed_total": total_bed,
            "bed_terisi": bed_terisi,
            "bed_tersedia": bed_tersedia,
            "bor_pct": bor_pct,
            "eresep_antrian": int(eresep_live[0] or 0),
            "eresep_diproses": int(eresep_live[1] or 0),
            "lab_menunggu": lab_menunggu,
            "rad_menunggu": rad_menunggu,
            "obat_expired": int(obat_exp_row[0] or 0),
            "obat_expiring_90d": int(obat_exp_row[1] or 0),
            "pasien_terdaftar": pasien_terdaftar,
            "dokter_aktif": dokter_aktif,
            "pegawai_aktif": pegawai_aktif,
        }

        # 3. KPI PERIODE TERPILIH + PERBANDINGAN PERIODE SEBELUMNYA
        cur.execute("""
            SELECT
                COUNT(*) AS total,
                COUNT(*) FILTER (WHERE UPPER(COALESCE(status_pengunjung, '')) = 'PASIEN BARU') AS baru,
                COUNT(*) FILTER (WHERE UPPER(COALESCE(status_pengunjung, '')) = 'PASIEN LAMA') AS lama
            FROM kunjungan_trx
            WHERE batal_periksa_id IS NULL
              AND DATE(tanggal_kunjungan) BETWEEN %s AND %s
        """, (start_dt, end_dt))
        k_curr = cur.fetchone()
        total_kunj = int(k_curr[0] or 0)
        pasien_baru = int(k_curr[1] or 0)
        pasien_lama = int(k_curr[2] or 0)

        cur.execute("""
            SELECT COUNT(*)
            FROM kunjungan_trx
            WHERE batal_periksa_id IS NULL
              AND DATE(tanggal_kunjungan) BETWEEN %s AND %s
        """, (prev_start, prev_end))
        prev_kunj = int(cur.fetchone()[0] or 0)

        cur.execute("""
            SELECT
                COUNT(*) AS trx_count,
                COALESCE(SUM(total_dibayar), 0) AS total_dibayar,
                COALESCE(SUM(total_tindakan), 0) AS total_tindakan,
                COALESCE(SUM(COALESCE(grand_total_obat, total_obat, 0)), 0) AS total_obat,
                COALESCE(SUM(klaim_bpjs), 0) AS klaim_bpjs,
                COALESCE(SUM(klaim_asuransi), 0) AS klaim_asuransi
            FROM pembayaran_kunjungan_trx
            WHERE DATE(created_at) BETWEEN %s AND %s
        """, (start_dt, end_dt))
        p_curr = cur.fetchone()
        trx_count = int(p_curr[0] or 0)
        total_pendapatan = float(p_curr[1] or 0)
        pendapatan_tindakan = float(p_curr[2] or 0)
        pendapatan_obat = float(p_curr[3] or 0)
        klaim_bpjs = float(p_curr[4] or 0)
        klaim_asuransi = float(p_curr[5] or 0)

        cur.execute("""
            SELECT COALESCE(SUM(total_dibayar), 0)
            FROM pembayaran_kunjungan_trx
            WHERE DATE(created_at) BETWEEN %s AND %s
        """, (prev_start, prev_end))
        prev_pendapatan = float(cur.fetchone()[0] or 0)

        cur.execute("""
            SELECT COUNT(*) FROM eresep_trx
            WHERE DATE(COALESCE(tanggal_eresep, created_at)) BETWEEN %s AND %s
        """, (start_dt, end_dt))
        total_eresep = int(cur.fetchone()[0] or 0)

        cur.execute("""
            SELECT COUNT(*) FROM lab_order_trx
            WHERE DATE(COALESCE(tanggal_order, created_at)) BETWEEN %s AND %s
        """, (start_dt, end_dt))
        total_lab = int(cur.fetchone()[0] or 0)

        cur.execute("""
            SELECT COUNT(*) FROM radiologi_order_trx
            WHERE DATE(COALESCE(tanggal_order, created_at)) BETWEEN %s AND %s
        """, (start_dt, end_dt))
        total_rad = int(cur.fetchone()[0] or 0)

        kpi = {
            "total_kunjungan": total_kunj,
            "prev_kunjungan": prev_kunj,
            "kunjungan_delta_pct": _calc_delta_pct(total_kunj, prev_kunj),
            "pasien_baru": pasien_baru,
            "pasien_lama": pasien_lama,
            "total_pendapatan": total_pendapatan,
            "prev_pendapatan": prev_pendapatan,
            "pendapatan_delta_pct": _calc_delta_pct(total_pendapatan, prev_pendapatan),
            "pendapatan_tindakan": pendapatan_tindakan,
            "pendapatan_obat": pendapatan_obat,
            "klaim_bpjs": klaim_bpjs,
            "klaim_asuransi": klaim_asuransi,
            "total_transaksi_kasir": trx_count,
            "rata_rata_transaksi": round(total_pendapatan / trx_count, 0) if trx_count > 0 else 0,
            "total_eresep": total_eresep,
            "total_lab": total_lab,
            "total_rad": total_rad,
        }

        # 4. TREN KUNJUNGAN & PENDAPATAN
        if granularity == "month":
            cur.execute("""
                WITH months AS (
                    SELECT generate_series(
                        DATE_TRUNC('month', %s::date),
                        DATE_TRUNC('month', %s::date),
                        INTERVAL '1 month'
                    )::date AS bucket
                ),
                k AS (
                    SELECT DATE_TRUNC('month', tanggal_kunjungan)::date AS bucket, COUNT(*) AS cnt
                    FROM kunjungan_trx
                    WHERE batal_periksa_id IS NULL
                      AND DATE(tanggal_kunjungan) BETWEEN %s AND %s
                    GROUP BY 1
                ),
                p AS (
                    SELECT DATE_TRUNC('month', created_at)::date AS bucket, COALESCE(SUM(total_dibayar), 0) AS rev
                    FROM pembayaran_kunjungan_trx
                    WHERE DATE(created_at) BETWEEN %s AND %s
                    GROUP BY 1
                )
                SELECT
                    TO_CHAR(m.bucket, 'YYYY-MM') AS ym,
                    COALESCE(k.cnt, 0),
                    COALESCE(p.rev, 0)
                FROM months m
                LEFT JOIN k ON k.bucket = m.bucket
                LEFT JOIN p ON p.bucket = m.bucket
                ORDER BY m.bucket ASC
            """, (start_dt, end_dt, start_dt, end_dt, start_dt, end_dt))
            trend_rows = cur.fetchall()
            month_names = [
                "", "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
                "Jul", "Agu", "Sep", "Okt", "Nov", "Des"
            ]
            trend_labels = []
            for r in trend_rows:
                y, m = r[0].split("-")
                trend_labels.append(f"{month_names[int(m)]} {y}")
        else:
            cur.execute("""
                WITH days AS (
                    SELECT generate_series(%s::date, %s::date, INTERVAL '1 day')::date AS bucket
                ),
                k AS (
                    SELECT DATE(tanggal_kunjungan) AS bucket, COUNT(*) AS cnt
                    FROM kunjungan_trx
                    WHERE batal_periksa_id IS NULL
                      AND DATE(tanggal_kunjungan) BETWEEN %s AND %s
                    GROUP BY 1
                ),
                p AS (
                    SELECT DATE(created_at) AS bucket, COALESCE(SUM(total_dibayar), 0) AS rev
                    FROM pembayaran_kunjungan_trx
                    WHERE DATE(created_at) BETWEEN %s AND %s
                    GROUP BY 1
                )
                SELECT
                    TO_CHAR(d.bucket, 'DD/MM') AS dlabel,
                    COALESCE(k.cnt, 0),
                    COALESCE(p.rev, 0)
                FROM days d
                LEFT JOIN k ON k.bucket = d.bucket
                LEFT JOIN p ON p.bucket = d.bucket
                ORDER BY d.bucket ASC
            """, (start_dt, end_dt, start_dt, end_dt, start_dt, end_dt))
            trend_rows = cur.fetchall()
            trend_labels = [r[0] for r in trend_rows]

        trend_chart = {
            "labels": trend_labels,
            "kunjungan": [int(r[1]) for r in trend_rows],
            "pendapatan": [float(r[2]) for r in trend_rows],
        }

        # 5. DISTRIBUSI INSTALASI
        cur.execute("""
            SELECT
                COALESCE(im.instalasi_nama, 'LAINNYA') AS instalasi,
                COUNT(*) AS total
            FROM kunjungan_trx k
            LEFT JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
            LEFT JOIN instalasi_mst im ON im.instalasi_id = COALESCE(k.instalasi_id, r.instalasi_id)
            WHERE k.batal_periksa_id IS NULL
              AND DATE(k.tanggal_kunjungan) BETWEEN %s AND %s
            GROUP BY 1
            ORDER BY total DESC
        """, (start_dt, end_dt))
        inst_rows = cur.fetchall()

        # 6. KOMPOSISI CARA BAYAR / PENJAMIN
        cur.execute("""
            SELECT
                COALESCE(cb.cara_bayar_nama, 'Lainnya') AS cara_bayar,
                COUNT(*) AS total
            FROM kunjungan_trx k
            LEFT JOIN cara_bayar_mst cb ON cb.cara_bayar_id = k.cara_bayar_id
            WHERE k.batal_periksa_id IS NULL
              AND DATE(k.tanggal_kunjungan) BETWEEN %s AND %s
            GROUP BY 1
            ORDER BY total DESC
        """, (start_dt, end_dt))
        cb_rows = cur.fetchall()

        # 7. METODE PEMBAYARAN & KLAIM
        cur.execute("""
            SELECT
                COALESCE(SUM(CASE WHEN UPPER(cbk.cara_bayar_keluar_kode) = 'TUNAI' THEN pm.nominal ELSE 0 END), 0) AS tunai,
                COALESCE(SUM(CASE WHEN UPPER(cbk.cara_bayar_keluar_kode) = 'TRANSFER' THEN pm.nominal ELSE 0 END), 0) AS transfer,
                COALESCE(SUM(CASE WHEN UPPER(cbk.cara_bayar_keluar_kode) = 'QRIS' THEN pm.nominal ELSE 0 END), 0) AS qris
            FROM pembayaran_kunjungan_trx pk
            LEFT JOIN pembayaran_kunjungan_metode_trx pm ON pm.pembayaran_kunjungan_id = pk.pembayaran_kunjungan_id
            LEFT JOIN cara_bayar_keluar_mst cbk ON cbk.cara_bayar_keluar_id = pm.cara_bayar_keluar_id
            WHERE DATE(pk.created_at) BETWEEN %s AND %s
        """, (start_dt, end_dt))
        metode_row = cur.fetchone()

        metode_labels = ["Tunai", "Transfer Bank", "QRIS", "Klaim BPJS", "Klaim Asuransi"]
        metode_values = [
            float(metode_row[0] or 0),
            float(metode_row[1] or 0),
            float(metode_row[2] or 0),
            klaim_bpjs,
            klaim_asuransi,
        ]

        # 8. TOP 10 DIAGNOSA ICD-10
        cur.execute("""
            SELECT
                dx.diagnosa_x_kode,
                dx.diagnosa_x_nama,
                COUNT(*) AS total
            FROM soap_diagnosa_icd10_trx sd
            JOIN diagnosa_x_mst dx ON dx.diagnosa_x_id = sd.diagnosa_x_id
            LEFT JOIN soap_trx s ON s.soap_id = sd.soap_id
            JOIN kunjungan_trx k ON k.kunjungan_id = COALESCE(sd.kunjungan_id, s.kunjungan_id)
            WHERE k.batal_periksa_id IS NULL
              AND DATE(k.tanggal_kunjungan) BETWEEN %s AND %s
            GROUP BY dx.diagnosa_x_kode, dx.diagnosa_x_nama
            ORDER BY total DESC, dx.diagnosa_x_kode ASC
            LIMIT 8
        """, (start_dt, end_dt))
        diag_rows = cur.fetchall()

        # 9. KINERJA UNIT / RUANGAN (KUNJUNGAN & PENDAPATAN)
        cur.execute("""
            SELECT
                COALESCE(r.ruangan_nama, 'Tanpa Ruangan') AS ruangan,
                COALESCE(im.instalasi_nama, '-') AS instalasi,
                COUNT(DISTINCT k.kunjungan_id) AS kunjungan,
                COALESCE(SUM(pk.total_dibayar), 0) AS pendapatan
            FROM kunjungan_trx k
            LEFT JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
            LEFT JOIN instalasi_mst im ON im.instalasi_id = COALESCE(k.instalasi_id, r.instalasi_id)
            LEFT JOIN pembayaran_kunjungan_trx pk ON pk.kunjungan_id = k.kunjungan_id
            WHERE k.batal_periksa_id IS NULL
              AND DATE(k.tanggal_kunjungan) BETWEEN %s AND %s
            GROUP BY r.ruangan_nama, im.instalasi_nama
            ORDER BY kunjungan DESC, pendapatan DESC
            LIMIT 8
        """, (start_dt, end_dt))
        ruangan_rows = cur.fetchall()

        # 10. TOP DOKTER
        cur.execute("""
            SELECT
                TRIM(
                    COALESCE(d.gelar_depan || ' ', '') ||
                    d.nama_dokter ||
                    COALESCE(' ' || d.gelar_belakang, '')
                ) AS nama_dokter,
                COUNT(DISTINCT k.kunjungan_id) AS kunjungan,
                COALESCE(SUM(pk.total_dibayar), 0) AS pendapatan
            FROM kunjungan_trx k
            JOIN dokter_mst d ON d.dokter_id = k.dokter_id
            LEFT JOIN pembayaran_kunjungan_trx pk ON pk.kunjungan_id = k.kunjungan_id
            WHERE k.batal_periksa_id IS NULL
              AND DATE(k.tanggal_kunjungan) BETWEEN %s AND %s
            GROUP BY d.dokter_id, d.gelar_depan, d.nama_dokter, d.gelar_belakang
            ORDER BY kunjungan DESC, pendapatan DESC
            LIMIT 6
        """, (start_dt, end_dt))
        dokter_rows = cur.fetchall()

        # 11. KAPASITAS BED PER KAMAR / RUANGAN
        cur.execute("""
            SELECT
                r.ruangan_nama,
                km.kamar_kode,
                COUNT(b.bed_id) AS total_bed,
                COUNT(b.bed_id) FILTER (WHERE UPPER(COALESCE(b.status_bed, '')) = 'TERISI') AS terisi,
                COUNT(b.bed_id) FILTER (WHERE UPPER(COALESCE(b.status_bed, '')) = 'TERSEDIA') AS tersedia
            FROM bed_mst b
            JOIN kamar_mst km ON km.kamar_id = b.kamar_id
            JOIN ruangan_mst r ON r.ruangan_id = km.ruangan_id
            WHERE b.is_active = TRUE
              AND COALESCE(km.status, TRUE) = TRUE
            GROUP BY r.ruangan_nama, km.kamar_kode
            ORDER BY r.ruangan_nama, km.kamar_kode
        """)
        bed_rooms = [
            {
                "ruangan_nama": r[0],
                "kamar_kode": r[1],
                "total": int(r[2] or 0),
                "terisi": int(r[3] or 0),
                "tersedia": int(r[4] or 0),
                "bor_pct": round((int(r[3] or 0) / int(r[2])) * 100.0, 1) if r[2] else 0.0,
            }
            for r in cur.fetchall()
        ]

        # 12. PERINGATAN OBAT KEDALUWARSA / MENDEKATI ED (<= 90 HARI)
        cur.execute("""
            SELECT
                o.kode_obat,
                o.nama_obat,
                b.nomor_batch,
                COALESCE(r.ruangan_nama, '-') AS ruangan,
                TO_CHAR(b.exp_date, 'YYYY-MM-DD') AS exp_date,
                b.qty_sisa,
                (b.exp_date - CURRENT_DATE) AS days_left
            FROM obat_batch_stok b
            JOIN obat_mst o ON o.obat_id = b.obat_id
            LEFT JOIN ruangan_mst r ON r.ruangan_id = b.ruangan_id
            WHERE b.status = TRUE
              AND b.qty_sisa > 0
              AND b.exp_date IS NOT NULL
              AND b.exp_date <= CURRENT_DATE + INTERVAL '90 days'
            ORDER BY b.exp_date ASC, b.qty_sisa DESC
            LIMIT 8
        """)
        expiring_obat = [
            {
                "kode_obat": r[0],
                "nama_obat": r[1],
                "nomor_batch": r[2] or "-",
                "ruangan": r[3],
                "exp_date": r[4],
                "qty_sisa": float(r[5] or 0),
                "days_left": int(r[6]) if r[6] is not None else 0,
            }
            for r in cur.fetchall()
        ]

        return jsonify({
            "success": True,
            "hospital": hospital,
            "period": {
                "key": period["key"],
                "label": period["label"],
                "start_date": start_dt.strftime("%Y-%m-%d"),
                "end_date": end_dt.strftime("%Y-%m-%d"),
                "granularity": granularity,
            },
            "live": live,
            "kpi": kpi,
            "charts": {
                "trend": trend_chart,
                "instalasi": {
                    "labels": [r[0] for r in inst_rows],
                    "values": [int(r[1]) for r in inst_rows],
                },
                "cara_bayar": {
                    "labels": [r[0] for r in cb_rows],
                    "values": [int(r[1]) for r in cb_rows],
                },
                "metode_pembayaran": {
                    "labels": metode_labels,
                    "values": metode_values,
                },
                "top_diagnosa": [
                    {
                        "kode": r[0],
                        "nama": r[1],
                        "total": int(r[2]),
                    }
                    for r in diag_rows
                ],
            },
            "tables": {
                "top_ruangan": [
                    {
                        "ruangan_nama": r[0],
                        "instalasi_nama": r[1],
                        "kunjungan": int(r[2]),
                        "pendapatan": float(r[3]),
                    }
                    for r in ruangan_rows
                ],
                "top_dokter": [
                    {
                        "nama_dokter": r[0],
                        "kunjungan": int(r[1]),
                        "pendapatan": float(r[2]),
                    }
                    for r in dokter_rows
                ],
                "bed_rooms": bed_rooms,
                "expiring_obat": expiring_obat,
            },
        })

    except Exception as exc:
        return jsonify({
            "success": False,
            "message": f"Gagal memuat dashboard eksekutif: {exc}",
        }), 500
    finally:
        cur.close()
        conn.close()
