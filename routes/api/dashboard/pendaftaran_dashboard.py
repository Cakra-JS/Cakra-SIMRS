from datetime import date, datetime, timedelta
from flask import Blueprint, jsonify, request, session
from extensions.db import get_db

dashboard_pendaftaran_api = Blueprint(
    "dashboard_pendaftaran_api",
    __name__,
    url_prefix="/api/dashboard/pendaftaran"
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
        "granularity": granularity,
    }


@dashboard_pendaftaran_api.route("", methods=["GET"])
def dashboard_pendaftaran():
    if "role_id" not in session:
        return jsonify({"error": "unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()

    try:
        # TOTAL PENDAFTARAN (30 HARI) - dipertahankan untuk kompatibilitas endpoint lama
        cur.execute("""
            SELECT COUNT(*)
            FROM kunjungan_trx
            WHERE created_at >= NOW() - INTERVAL '30 days'
              AND batal_periksa_id IS NULL
        """)
        total = cur.fetchone()[0]

        cur.execute("""
            SELECT COUNT(*)
            FROM kunjungan_trx
            WHERE status_pengunjung = 'PASIEN BARU'
              AND created_at >= NOW() - INTERVAL '30 days'
              AND batal_periksa_id IS NULL
        """)
        baru = cur.fetchone()[0]

        cur.execute("""
            SELECT COUNT(*)
            FROM kunjungan_trx
            WHERE status_pengunjung = 'PASIEN LAMA'
              AND created_at >= NOW() - INTERVAL '30 days'
              AND batal_periksa_id IS NULL
        """)
        lama = cur.fetchone()[0]

        cur.execute("""
            SELECT DATE(created_at), COUNT(*)
            FROM kunjungan_trx
            WHERE created_at >= NOW() - INTERVAL '30 days'
              AND batal_periksa_id IS NULL
            GROUP BY DATE(created_at)
            ORDER BY DATE(created_at)
        """)
        trend_rows = cur.fetchall()

        return jsonify({
            "summary": {
                "total": total,
                "baru": baru,
                "lama": lama
            },
            "trend": [
                {"tanggal": str(r[0]), "total": r[1]}
                for r in trend_rows
            ]
        })
    finally:
        cur.close()
        conn.close()


@dashboard_pendaftaran_api.route("/daerah", methods=["GET"])
def dashboard_pendaftaran_daerah():
    if "role_id" not in session:
        return jsonify({"error": "unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT
                km.nama_kelurahan,
                COUNT(*) AS total
            FROM kunjungan_trx kt
            JOIN pasien_mst pm ON pm.pasien_id = kt.pasien_id
            JOIN kelurahan_mst km ON km.kelurahan_id = pm.kelurahan_id
            WHERE kt.created_at >= NOW() - INTERVAL '30 days'
              AND kt.batal_periksa_id IS NULL
            GROUP BY km.kelurahan_id, km.nama_kelurahan
            ORDER BY total DESC
            LIMIT 10
        """)
        rows = cur.fetchall()
        return jsonify({
            "labels": [r[0] for r in rows],
            "values": [r[1] for r in rows]
        })
    finally:
        cur.close()
        conn.close()


@dashboard_pendaftaran_api.route("/penjamin", methods=["GET"])
def dashboard_pendaftaran_penjamin():
    if "role_id" not in session:
        return jsonify({"error": "unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT
                cm.cara_bayar_nama,
                COUNT(*) AS total
            FROM kunjungan_trx kt
            JOIN cara_bayar_mst cm ON cm.cara_bayar_id = kt.cara_bayar_id
            WHERE kt.created_at >= NOW() - INTERVAL '30 days'
              AND kt.batal_periksa_id IS NULL
            GROUP BY cm.cara_bayar_id, cm.cara_bayar_nama
            ORDER BY total DESC
        """)
        rows = cur.fetchall()
        return jsonify({
            "labels": [r[0] for r in rows],
            "values": [r[1] for r in rows]
        })
    finally:
        cur.close()
        conn.close()


@dashboard_pendaftaran_api.route("/overview", methods=["GET"])
def dashboard_pendaftaran_overview():
    if "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    period = _resolve_period(
        request.args.get("period"),
        request.args.get("start_date"),
        request.args.get("end_date"),
    )
    start_dt = period["start"]
    end_dt = period["end"]
    granularity = period["granularity"]

    layanan_filter = (request.args.get("layanan") or "ALL").upper()
    status_filter = (request.args.get("status") or "ALL").upper()
    search = (request.args.get("search") or "").strip()

    conn = get_db()
    cur = conn.cursor()

    try:
        # 1. RINGKASAN RAWAT JALAN & RAWAT DARURAT (dari kunjungan_trx)
        cur.execute("""
            SELECT
                COALESCE(k.instalasi_id, r.instalasi_id) AS inst_id,
                COUNT(*) AS total,
                COUNT(*) FILTER (WHERE UPPER(COALESCE(k.status_pengunjung, '')) = 'PASIEN BARU') AS baru,
                COUNT(*) FILTER (WHERE UPPER(COALESCE(k.status_pengunjung, '')) = 'PASIEN LAMA') AS lama,
                COUNT(*) FILTER (WHERE DATE(k.tanggal_kunjungan) = CURRENT_DATE) AS hari_ini,
                COUNT(*) FILTER (WHERE UPPER(COALESCE(k.status_antrian, '')) = 'ANTRIAN') AS antrian
            FROM kunjungan_trx k
            LEFT JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
            WHERE k.batal_periksa_id IS NULL
              AND DATE(k.tanggal_kunjungan) BETWEEN %s AND %s
              AND COALESCE(k.instalasi_id, r.instalasi_id) IN (1, 2)
            GROUP BY 1
        """, (start_dt, end_dt))
        inst_stats = {int(r[0]): r for r in cur.fetchall() if r[0] is not None}

        rj_row = inst_stats.get(1)
        rd_row = inst_stats.get(2)

        rawat_jalan = {
            "total": int(rj_row[1]) if rj_row else 0,
            "baru": int(rj_row[2]) if rj_row else 0,
            "lama": int(rj_row[3]) if rj_row else 0,
            "hari_ini": int(rj_row[4]) if rj_row else 0,
            "antrian_aktif": int(rj_row[5]) if rj_row else 0,
        }

        rawat_darurat = {
            "total": int(rd_row[1]) if rd_row else 0,
            "baru": int(rd_row[2]) if rd_row else 0,
            "lama": int(rd_row[3]) if rd_row else 0,
            "hari_ini": int(rd_row[4]) if rd_row else 0,
            "antrian_aktif": int(rd_row[5]) if rd_row else 0,
        }

        # 2. RINGKASAN RAWAT INAP (dari kunjungan_inap_trx)
        cur.execute("""
            SELECT
                COUNT(*) AS total,
                COUNT(*) FILTER (WHERE UPPER(COALESCE(k.status_pengunjung, '')) = 'PASIEN BARU') AS baru,
                COUNT(*) FILTER (WHERE UPPER(COALESCE(k.status_pengunjung, '')) = 'PASIEN LAMA') AS lama,
                COUNT(*) FILTER (WHERE DATE(COALESCE(ki.tanggal_inap, ki.created_at)) = CURRENT_DATE) AS hari_ini
            FROM kunjungan_inap_trx ki
            LEFT JOIN kunjungan_trx k ON k.kunjungan_id = ki.kunjungan_id
            WHERE k.batal_periksa_id IS NULL
              AND DATE(COALESCE(ki.tanggal_inap, ki.created_at)) BETWEEN %s AND %s
        """, (start_dt, end_dt))
        ri_row = cur.fetchone()

        cur.execute("""
            SELECT COUNT(*)
            FROM kunjungan_inap_trx ki
            LEFT JOIN kunjungan_trx k ON k.kunjungan_id = ki.kunjungan_id
            WHERE k.batal_periksa_id IS NULL
              AND ki.tanggal_pulang IS NULL
        """)
        inap_sedang_dirawat = int(cur.fetchone()[0] or 0)

        cur.execute("""
            SELECT
                COUNT(*) AS total_bed,
                COUNT(*) FILTER (WHERE UPPER(COALESCE(b.status_bed, '')) = 'TERISI') AS terisi
            FROM bed_mst b
            JOIN kamar_mst km ON km.kamar_id = b.kamar_id
            WHERE b.is_active = TRUE
              AND COALESCE(km.status, TRUE) = TRUE
        """)
        bed_row = cur.fetchone()

        rawat_inap = {
            "total": int(ri_row[0] or 0),
            "baru": int(ri_row[1] or 0),
            "lama": int(ri_row[2] or 0),
            "hari_ini": int(ri_row[3] or 0),
            "sedang_dirawat": inap_sedang_dirawat,
            "bed_total": int(bed_row[0] or 0),
            "bed_terisi": int(bed_row[1] or 0),
        }

        # 3. SUMMARY PASIEN BARU VS PASIEN LAMA KESELURUHAN
        # Menggunakan kunjungan_trx + admisi rawat inap per layanan
        total_kunjungan_layanan = (
            rawat_jalan["total"] + rawat_darurat["total"] + rawat_inap["total"]
        )
        total_baru = rawat_jalan["baru"] + rawat_darurat["baru"] + rawat_inap["baru"]
        total_lama = rawat_jalan["lama"] + rawat_darurat["lama"] + rawat_inap["lama"]
        persen_baru = round((total_baru / total_kunjungan_layanan) * 100.0, 1) if total_kunjungan_layanan else 0.0
        persen_lama = round((total_lama / total_kunjungan_layanan) * 100.0, 1) if total_kunjungan_layanan else 0.0

        cur.execute("""
            SELECT
                COUNT(*) FILTER (WHERE DATE(tanggal_kunjungan) = CURRENT_DATE),
                COUNT(*) FILTER (WHERE UPPER(COALESCE(status_antrian, '')) = 'ANTRIAN')
            FROM kunjungan_trx
            WHERE batal_periksa_id IS NULL
        """)
        live_kunj = cur.fetchone()

        summary = {
            "total_pendaftaran": total_kunjungan_layanan,
            "pasien_baru": total_baru,
            "pasien_lama": total_lama,
            "persen_baru": persen_baru,
            "persen_lama": persen_lama,
            "kunjungan_hari_ini": int(live_kunj[0] or 0),
            "antrian_aktif": int(live_kunj[1] or 0),
        }

        # 4. TREN PENDAFTARAN PER LAYANAN (RJ, RD, RI)
        if granularity == "month":
            cur.execute("""
                WITH buckets AS (
                    SELECT generate_series(
                        DATE_TRUNC('month', %s::date),
                        DATE_TRUNC('month', %s::date),
                        INTERVAL '1 month'
                    )::date AS bucket
                ),
                rj AS (
                    SELECT DATE_TRUNC('month', k.tanggal_kunjungan)::date AS bucket, COUNT(*) AS cnt
                    FROM kunjungan_trx k
                    LEFT JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
                    WHERE k.batal_periksa_id IS NULL
                      AND DATE(k.tanggal_kunjungan) BETWEEN %s AND %s
                      AND COALESCE(k.instalasi_id, r.instalasi_id) = 1
                    GROUP BY 1
                ),
                rd AS (
                    SELECT DATE_TRUNC('month', k.tanggal_kunjungan)::date AS bucket, COUNT(*) AS cnt
                    FROM kunjungan_trx k
                    LEFT JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
                    WHERE k.batal_periksa_id IS NULL
                      AND DATE(k.tanggal_kunjungan) BETWEEN %s AND %s
                      AND COALESCE(k.instalasi_id, r.instalasi_id) = 2
                    GROUP BY 1
                ),
                ri AS (
                    SELECT DATE_TRUNC('month', COALESCE(ki.tanggal_inap, ki.created_at))::date AS bucket, COUNT(*) AS cnt
                    FROM kunjungan_inap_trx ki
                    LEFT JOIN kunjungan_trx k ON k.kunjungan_id = ki.kunjungan_id
                    WHERE k.batal_periksa_id IS NULL
                      AND DATE(COALESCE(ki.tanggal_inap, ki.created_at)) BETWEEN %s AND %s
                    GROUP BY 1
                )
                SELECT
                    TO_CHAR(b.bucket, 'YYYY-MM'),
                    COALESCE(rj.cnt, 0),
                    COALESCE(rd.cnt, 0),
                    COALESCE(ri.cnt, 0)
                FROM buckets b
                LEFT JOIN rj ON rj.bucket = b.bucket
                LEFT JOIN rd ON rd.bucket = b.bucket
                LEFT JOIN ri ON ri.bucket = b.bucket
                ORDER BY b.bucket ASC
            """, (start_dt, end_dt, start_dt, end_dt, start_dt, end_dt, start_dt, end_dt))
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
                WITH buckets AS (
                    SELECT generate_series(%s::date, %s::date, INTERVAL '1 day')::date AS bucket
                ),
                rj AS (
                    SELECT DATE(k.tanggal_kunjungan) AS bucket, COUNT(*) AS cnt
                    FROM kunjungan_trx k
                    LEFT JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
                    WHERE k.batal_periksa_id IS NULL
                      AND DATE(k.tanggal_kunjungan) BETWEEN %s AND %s
                      AND COALESCE(k.instalasi_id, r.instalasi_id) = 1
                    GROUP BY 1
                ),
                rd AS (
                    SELECT DATE(k.tanggal_kunjungan) AS bucket, COUNT(*) AS cnt
                    FROM kunjungan_trx k
                    LEFT JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
                    WHERE k.batal_periksa_id IS NULL
                      AND DATE(k.tanggal_kunjungan) BETWEEN %s AND %s
                      AND COALESCE(k.instalasi_id, r.instalasi_id) = 2
                    GROUP BY 1
                ),
                ri AS (
                    SELECT DATE(COALESCE(ki.tanggal_inap, ki.created_at)) AS bucket, COUNT(*) AS cnt
                    FROM kunjungan_inap_trx ki
                    LEFT JOIN kunjungan_trx k ON k.kunjungan_id = ki.kunjungan_id
                    WHERE k.batal_periksa_id IS NULL
                      AND DATE(COALESCE(ki.tanggal_inap, ki.created_at)) BETWEEN %s AND %s
                    GROUP BY 1
                )
                SELECT
                    TO_CHAR(b.bucket, 'DD/MM'),
                    COALESCE(rj.cnt, 0),
                    COALESCE(rd.cnt, 0),
                    COALESCE(ri.cnt, 0)
                FROM buckets b
                LEFT JOIN rj ON rj.bucket = b.bucket
                LEFT JOIN rd ON rd.bucket = b.bucket
                LEFT JOIN ri ON ri.bucket = b.bucket
                ORDER BY b.bucket ASC
            """, (start_dt, end_dt, start_dt, end_dt, start_dt, end_dt, start_dt, end_dt))
            trend_rows = cur.fetchall()
            trend_labels = [r[0] for r in trend_rows]

        trend = {
            "labels": trend_labels,
            "rawat_jalan": [int(r[1]) for r in trend_rows],
            "rawat_darurat": [int(r[2]) for r in trend_rows],
            "rawat_inap": [int(r[3]) for r in trend_rows],
        }

        # 5. PENJAMIN / CARA BAYAR (PERIODE TERPILIH)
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
        penjamin_rows = cur.fetchall()

        # 6. TOP KELURAHAN (PERIODE TERPILIH)
        cur.execute("""
            SELECT
                km.nama_kelurahan,
                COUNT(*) AS total
            FROM kunjungan_trx k
            JOIN pasien_mst p ON p.pasien_id = k.pasien_id
            JOIN kelurahan_mst km ON km.kelurahan_id = p.kelurahan_id
            WHERE k.batal_periksa_id IS NULL
              AND DATE(k.tanggal_kunjungan) BETWEEN %s AND %s
            GROUP BY km.kelurahan_id, km.nama_kelurahan
            ORDER BY total DESC
            LIMIT 8
        """, (start_dt, end_dt))
        daerah_rows = cur.fetchall()

        return jsonify({
            "success": True,
            "period": {
                "key": period["key"],
                "label": period["label"],
                "start_date": start_dt.strftime("%Y-%m-%d"),
                "end_date": end_dt.strftime("%Y-%m-%d"),
                "granularity": granularity,
            },
            "summary": summary,
            "layanan": {
                "rawat_jalan": rawat_jalan,
                "rawat_darurat": rawat_darurat,
                "rawat_inap": rawat_inap,
            },
            "charts": {
                "trend": trend,
                "penjamin": {
                    "labels": [r[0] for r in penjamin_rows],
                    "values": [int(r[1]) for r in penjamin_rows],
                },
                "daerah": {
                    "labels": [r[0] for r in daerah_rows],
                    "values": [int(r[1]) for r in daerah_rows],
                },
            },
            "pasien_list": [],
        })
    except Exception as exc:
        return jsonify({
            "success": False,
            "message": f"Gagal memuat dashboard pendaftaran: {exc}",
        }), 500
    finally:
        cur.close()
        conn.close()


@dashboard_pendaftaran_api.route("/pasien_list", methods=["GET"])
def dashboard_pendaftaran_pasien_list():
    if "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    period = _resolve_period(
        request.args.get("period"),
        request.args.get("start_date"),
        request.args.get("end_date"),
    )
    start_dt = period["start"]
    end_dt = period["end"]

    layanan_filter = (request.args.get("layanan") or "ALL").upper()
    status_filter = (request.args.get("status") or "ALL").upper()
    search = (request.args.get("search") or "").strip()

    conn = get_db()
    cur = conn.cursor()

    try:
        extra_filters = []
        extra_params = []

        if layanan_filter in ("RJ", "RD", "RI"):
            extra_filters.append("v.kode_layanan = %s")
            extra_params.append(layanan_filter)

        if status_filter in ("PASIEN BARU", "PASIEN LAMA"):
            extra_filters.append("UPPER(v.status_pengunjung) = %s")
            extra_params.append(status_filter)

        if search:
            like = f"%{search}%"
            extra_filters.append(
                "(v.no_rm ILIKE %s OR v.nama_pasien ILIKE %s OR v.nomor_kunjungan ILIKE %s OR v.ruangan_nama ILIKE %s)"
            )
            extra_params.extend([like, like, like, like])

        where_extra = ("WHERE " + " AND ".join(extra_filters)) if extra_filters else ""

        cur.execute(f"""
            WITH combined AS (
                SELECT
                    CASE
                        WHEN COALESCE(k.instalasi_id, r.instalasi_id) = 2 THEN 'RD'
                        ELSE 'RJ'
                    END AS kode_layanan,
                    CASE
                        WHEN COALESCE(k.instalasi_id, r.instalasi_id) = 2 THEN 'Rawat Darurat'
                        ELSE 'Rawat Jalan'
                    END AS layanan_nama,
                    k.nomor_kunjungan,
                    k.tanggal_kunjungan AS tgl_urut,
                    TO_CHAR(k.tanggal_kunjungan, 'YYYY-MM-DD HH24:MI') AS tanggal_tampil,
                    COALESCE(p.no_rm, '-') AS no_rm,
                    COALESCE(p.nama_lengkap, '-') AS nama_pasien,
                    COALESCE(p.jenis_kelamin, '-') AS jenis_kelamin,
                    COALESCE(k.status_pengunjung, 'PASIEN LAMA') AS status_pengunjung,
                    COALESCE(r.ruangan_nama, '-') AS ruangan_nama,
                    COALESCE(
                        NULLIF(TRIM(
                            COALESCE(d.gelar_depan || ' ', '') ||
                            COALESCE(d.nama_dokter, '') ||
                            COALESCE(' ' || d.gelar_belakang, '')
                        ), ''),
                        '-'
                    ) AS nama_dokter,
                    COALESCE(cb.cara_bayar_nama, '-') AS cara_bayar,
                    COALESCE(k.status_antrian, '-') AS status_layanan
                FROM kunjungan_trx k
                JOIN pasien_mst p ON p.pasien_id = k.pasien_id
                LEFT JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
                LEFT JOIN dokter_mst d ON d.dokter_id = k.dokter_id
                LEFT JOIN cara_bayar_mst cb ON cb.cara_bayar_id = k.cara_bayar_id
                WHERE k.batal_periksa_id IS NULL
                  AND DATE(k.tanggal_kunjungan) BETWEEN %s AND %s
                  AND COALESCE(k.instalasi_id, r.instalasi_id) IN (1, 2)

                UNION ALL

                SELECT
                    'RI' AS kode_layanan,
                    'Rawat Inap' AS layanan_nama,
                    COALESCE(k.nomor_kunjungan, 'RI-' || ki.kunjungan_inap_id::text) AS nomor_kunjungan,
                    COALESCE(ki.tanggal_inap, ki.created_at) AS tgl_urut,
                    TO_CHAR(COALESCE(ki.tanggal_inap, ki.created_at), 'YYYY-MM-DD HH24:MI') AS tanggal_tampil,
                    COALESCE(p.no_rm, '-') AS no_rm,
                    COALESCE(p.nama_lengkap, '-') AS nama_pasien,
                    COALESCE(p.jenis_kelamin, '-') AS jenis_kelamin,
                    COALESCE(k.status_pengunjung, 'PASIEN LAMA') AS status_pengunjung,
                    COALESCE(r.ruangan_nama, '-') AS ruangan_nama,
                    COALESCE(
                        NULLIF(TRIM(
                            COALESCE(d.gelar_depan || ' ', '') ||
                            COALESCE(d.nama_dokter, '') ||
                            COALESCE(' ' || d.gelar_belakang, '')
                        ), ''),
                        '-'
                    ) AS nama_dokter,
                    COALESCE(cb.cara_bayar_nama, '-') AS cara_bayar,
                    CASE
                        WHEN ki.tanggal_pulang IS NULL THEN 'SEDANG DIRAWAT'
                        ELSE 'SUDAH PULANG'
                    END AS status_layanan
                FROM kunjungan_inap_trx ki
                JOIN pasien_mst p ON p.pasien_id = ki.pasien_id
                LEFT JOIN kunjungan_trx k ON k.kunjungan_id = ki.kunjungan_id
                LEFT JOIN ruangan_mst r ON r.ruangan_id = ki.ruangan_id
                LEFT JOIN dokter_mst d ON d.dokter_id = ki.dpjp1_id
                LEFT JOIN cara_bayar_mst cb ON cb.cara_bayar_id = COALESCE(ki.cara_bayar_id, k.cara_bayar_id)
                WHERE k.batal_periksa_id IS NULL
                  AND DATE(COALESCE(ki.tanggal_inap, ki.created_at)) BETWEEN %s AND %s
            )
            SELECT
                v.kode_layanan,
                v.layanan_nama,
                v.nomor_kunjungan,
                v.tanggal_tampil,
                v.no_rm,
                v.nama_pasien,
                v.jenis_kelamin,
                v.status_pengunjung,
                v.ruangan_nama,
                v.nama_dokter,
                v.cara_bayar,
                v.status_layanan
            FROM combined v
            {where_extra}
            ORDER BY v.tgl_urut DESC
            LIMIT 100
        """, (start_dt, end_dt, start_dt, end_dt, *extra_params))

        pasien_list = [
            {
                "kode_layanan": r[0],
                "layanan_nama": r[1],
                "nomor_kunjungan": r[2],
                "tanggal": r[3],
                "no_rm": r[4],
                "nama_pasien": r[5],
                "jenis_kelamin": r[6],
                "status_pengunjung": r[7],
                "ruangan_nama": r[8],
                "nama_dokter": r[9],
                "cara_bayar": r[10],
                "status_layanan": r[11],
            }
            for r in cur.fetchall()
        ]

        return jsonify({
            "success": True,
            "count": len(pasien_list),
            "pasien_list": pasien_list,
        })
    except Exception as exc:
        return jsonify({
            "success": False,
            "message": f"Gagal memuat daftar pasien pendaftaran: {exc}",
        }), 500
    finally:
        cur.close()
        conn.close()
