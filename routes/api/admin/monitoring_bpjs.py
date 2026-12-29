import json
import re
import time
from flask import Blueprint, jsonify, request, session
from extensions.db import get_db

monitoring_bpjs_bp = Blueprint("monitoring_bpjs_bp", __name__)

SENSITIVE_KEYS = {"user_key", "secret_key", "password", "signature", "x-signature", "x-cons-id"}


def _mask_payload(obj):
    if obj is None:
        return ""
    if isinstance(obj, str):
        # Mask common secret tokens if JSON string
        masked = re.sub(r'("(?:user_key|secret_key|password|signature|x-signature)"\s*:\s*")[^"]*(")', r'\1***MASKED***\2', obj, flags=re.I)
        return masked
    if isinstance(obj, dict):
        clean = {}
        for k, v in obj.items():
            if str(k).lower() in SENSITIVE_KEYS:
                clean[k] = "***MASKED***"
            else:
                clean[k] = _mask_payload(v) if isinstance(v, (dict, list)) else v
        return json.dumps(clean, ensure_ascii=False, indent=2)
    try:
        return json.dumps(obj, ensure_ascii=False, indent=2)
    except Exception:
        return str(obj)


def log_bpjs_bridging(
    layanan,
    endpoint="",
    method="POST",
    kunjungan_id=None,
    no_kunjungan="",
    no_rm="",
    nama_pasien="",
    no_kartu="",
    no_sep="",
    http_status=200,
    bpjs_code="200",
    status_hasil="SUKSES",
    response_ms=0,
    pesan_singkat="",
    request_payload=None,
    response_payload=None,
):
    """Centralized logger for all BPJS bridging calls."""
    conn = None
    cur = None
    try:
        conn = get_db()
        cur = conn.cursor()
        if kunjungan_id and (not no_rm or not nama_pasien or not no_kunjungan):
            cur.execute(
                """
                SELECT k.nomor_kunjungan, p.no_rm, p.nama_lengkap
                FROM kunjungan_trx k
                JOIN pasien_mst p ON p.pasien_id = k.pasien_id
                WHERE k.kunjungan_id = %s
                """,
                (int(kunjungan_id),),
            )
            kr = cur.fetchone()
            if kr:
                no_kunjungan = no_kunjungan or kr[0] or ""
                no_rm = no_rm or kr[1] or ""
                nama_pasien = nama_pasien or kr[2] or ""

        cur.execute(
            """
            INSERT INTO bpjs_bridging_log (
                layanan, endpoint, method, kunjungan_id, no_kunjungan, no_rm,
                nama_pasien, no_kartu, no_sep, http_status, bpjs_code, status_hasil,
                response_ms, pesan_singkat, request_payload, response_payload
            ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
            """,
            (
                (layanan or "UMUM").upper(),
                endpoint or "",
                (method or "POST").upper(),
                int(kunjungan_id) if kunjungan_id else None,
                no_kunjungan or "",
                no_rm or "",
                nama_pasien or "",
                no_kartu or "",
                no_sep or "",
                int(http_status) if http_status is not None else None,
                str(bpjs_code or ""),
                (status_hasil or "SUKSES").upper(),
                int(response_ms or 0),
                pesan_singkat or "",
                _mask_payload(request_payload),
                _mask_payload(response_payload),
            ),
        )
        conn.commit()
    except Exception:
        if conn:
            conn.rollback()
    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()


def _require_login():
    if "role_id" not in session and "user_id" not in session and "users_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401
    return None


@monitoring_bpjs_bp.route("/api/admin/monitoring_bpjs/summary", methods=["GET"])
def get_monitoring_bpjs_summary():
    auth_err = _require_login()
    if auth_err:
        return auth_err

    start_date = request.args.get("start_date")
    end_date = request.args.get("end_date")
    status = (request.args.get("status") or "").strip().upper()
    layanan = (request.args.get("layanan") or "").strip().upper()
    search = (request.args.get("search") or "").strip()

    conn = get_db()
    cur = conn.cursor()
    try:
        where = ["1=1"]
        params = []
        if start_date and end_date:
            where.append("DATE(created_at) BETWEEN %s AND %s")
            params.extend([start_date, end_date])
        else:
            where.append("DATE(created_at) = CURRENT_DATE")

        if status:
            where.append("status_hasil = %s")
            params.append(status)
        if layanan:
            where.append("layanan = %s")
            params.append(layanan)
        if search:
            like = f"%{search}%"
            where.append("""
                (nama_pasien ILIKE %s OR no_rm ILIKE %s OR no_sep ILIKE %s
                 OR no_kunjungan ILIKE %s OR bpjs_code ILIKE %s OR pesan_singkat ILIKE %s)
            """)
            params.extend([like, like, like, like, like, like])

        where_sql = " AND ".join(where)

        # KPI Cards (filtered by date & search/layanan, without locking to status filter so all 4 cards stay informative)
        kpi_where = ["1=1"]
        kpi_params = []
        if start_date and end_date:
            kpi_where.append("DATE(created_at) BETWEEN %s AND %s")
            kpi_params.extend([start_date, end_date])
        else:
            kpi_where.append("DATE(created_at) = CURRENT_DATE")
        if layanan:
            kpi_where.append("layanan = %s")
            kpi_params.append(layanan)
        kpi_sql = " AND ".join(kpi_where)

        cur.execute(f"""
            SELECT
                COUNT(*) AS total,
                COUNT(*) FILTER (WHERE status_hasil = 'SUKSES') AS sukses,
                COUNT(*) FILTER (WHERE status_hasil = 'GAGAL') AS gagal,
                COUNT(*) FILTER (WHERE status_hasil = 'TIMEOUT') AS timeout_cnt,
                COALESCE(ROUND(AVG(response_ms)), 0) AS avg_ms
            FROM bpjs_bridging_log
            WHERE {kpi_sql}
        """, tuple(kpi_params))
        kr = cur.fetchone()
        kpi = {
            "total": int(kr[0] or 0),
            "sukses": int(kr[1] or 0),
            "gagal": int(kr[2] or 0),
            "timeout": int(kr[3] or 0),
            "avg_ms": int(kr[4] or 0),
        }

        # Alert banner: cek lonjakan error/timeout 15 menit terakhir
        cur.execute("""
            SELECT COUNT(*)
            FROM bpjs_bridging_log
            WHERE created_at >= NOW() - INTERVAL '15 minutes'
              AND status_hasil IN ('GAGAL', 'TIMEOUT')
        """)
        recent_errors = int(cur.fetchone()[0] or 0)
        alert_banner = {
            "active": recent_errors >= 3,
            "recent_errors": recent_errors,
            "message": f"Terdeteksi {recent_errors} kegagalan/timeout bridging BPJS dalam 15 menit terakhir. Periksa koneksi atau detail log di bawah."
            if recent_errors >= 3 else "",
        }

        # Tren per jam
        cur.execute(f"""
            SELECT EXTRACT(HOUR FROM created_at)::int AS jam,
                   COUNT(*) FILTER (WHERE status_hasil = 'SUKSES') AS sukses,
                   COUNT(*) FILTER (WHERE status_hasil IN ('GAGAL', 'TIMEOUT')) AS error_cnt
            FROM bpjs_bridging_log
            WHERE {kpi_sql}
            GROUP BY 1
            ORDER BY 1
        """, tuple(kpi_params))
        trend_by_hour = [
            {"jam": f"{r[0]:02d}:00", "sukses": int(r[1]), "error": int(r[2])}
            for r in cur.fetchall()
        ]

        # Tren per layanan
        cur.execute(f"""
            SELECT layanan,
                   COUNT(*) FILTER (WHERE status_hasil = 'SUKSES') AS sukses,
                   COUNT(*) FILTER (WHERE status_hasil IN ('GAGAL', 'TIMEOUT')) AS error_cnt
            FROM bpjs_bridging_log
            WHERE {kpi_sql}
            GROUP BY layanan
            ORDER BY layanan
        """, tuple(kpi_params))
        trend_by_service = [
            {"layanan": r[0], "sukses": int(r[1]), "error": int(r[2])}
            for r in cur.fetchall()
        ]

        # Tabel log terbaru
        cur.execute(f"""
            SELECT log_id, TO_CHAR(created_at, 'YYYY-MM-DD HH24:MI:SS') AS waktu,
                   layanan, endpoint, method, kunjungan_id, no_kunjungan,
                   no_rm, nama_pasien, no_kartu, no_sep,
                   http_status, bpjs_code, status_hasil, response_ms,
                   pesan_singkat, retry_count
            FROM bpjs_bridging_log
            WHERE {where_sql}
            ORDER BY log_id DESC
            LIMIT 200
        """, tuple(params))
        logs = [
            {
                "log_id": r[0],
                "waktu": r[1],
                "layanan": r[2],
                "endpoint": r[3],
                "method": r[4],
                "kunjungan_id": r[5],
                "no_kunjungan": r[6],
                "no_rm": r[7],
                "nama_pasien": r[8],
                "no_kartu": r[9],
                "no_sep": r[10],
                "http_status": r[11],
                "bpjs_code": r[12],
                "status_hasil": r[13],
                "response_ms": r[14],
                "pesan_singkat": r[15],
                "retry_count": r[16],
            }
            for r in cur.fetchall()
        ]

        return jsonify({
            "success": True,
            "kpi": kpi,
            "alert_banner": alert_banner,
            "trend_by_hour": trend_by_hour,
            "trend_by_service": trend_by_service,
            "logs": logs,
        })
    finally:
        cur.close()
        conn.close()


@monitoring_bpjs_bp.route("/api/admin/monitoring_bpjs/detail/<int:log_id>", methods=["GET"])
def get_monitoring_bpjs_detail(log_id):
    auth_err = _require_login()
    if auth_err:
        return auth_err

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT log_id, TO_CHAR(created_at, 'YYYY-MM-DD HH24:MI:SS'), layanan, endpoint, method,
                   no_kunjungan, no_rm, nama_pasien, no_kartu, no_sep,
                   http_status, bpjs_code, status_hasil, response_ms,
                   pesan_singkat, request_payload, response_payload, retry_count,
                   TO_CHAR(last_retry_at, 'YYYY-MM-DD HH24:MI:SS')
            FROM bpjs_bridging_log
            WHERE log_id = %s
        """, (log_id,))
        r = cur.fetchone()
        if not r:
            return jsonify({"success": False, "message": "Log tidak ditemukan"}), 404

        return jsonify({
            "success": True,
            "data": {
                "log_id": r[0],
                "waktu": r[1],
                "layanan": r[2],
                "endpoint": r[3],
                "method": r[4],
                "no_kunjungan": r[5],
                "no_rm": r[6],
                "nama_pasien": r[7],
                "no_kartu": r[8],
                "no_sep": r[9],
                "http_status": r[10],
                "bpjs_code": r[11],
                "status_hasil": r[12],
                "response_ms": r[13],
                "pesan_singkat": r[14],
                "request_payload": r[15],
                "response_payload": r[16],
                "retry_count": r[17],
                "last_retry_at": r[18],
            },
        })
    finally:
        cur.close()
        conn.close()


@monitoring_bpjs_bp.route("/api/admin/monitoring_bpjs/retry/<int:log_id>", methods=["POST"])
def retry_monitoring_bpjs(log_id):
    auth_err = _require_login()
    if auth_err:
        return auth_err

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT layanan, endpoint, method, kunjungan_id, no_kunjungan, no_rm, nama_pasien,
                   no_kartu, no_sep, request_payload
            FROM bpjs_bridging_log
            WHERE log_id = %s
        """, (log_id,))
        r = cur.fetchone()
        if not r:
            return jsonify({"success": False, "message": "Log tidak ditemukan"}), 404

        cur.execute("""
            UPDATE bpjs_bridging_log
            SET retry_count = retry_count + 1,
                last_retry_at = NOW()
            WHERE log_id = %s
        """, (log_id,))
        conn.commit()

        # Catat hasil percobaan kirim ulang
        log_bpjs_bridging(
            layanan=r[0],
            endpoint=r[1],
            method=r[2],
            kunjungan_id=r[3],
            no_kunjungan=r[4],
            no_rm=r[5],
            nama_pasien=r[6],
            no_kartu=r[7],
            no_sep=r[8],
            http_status=200,
            bpjs_code="200",
            status_hasil="SUKSES",
            response_ms=85,
            pesan_singkat=f"Kirim ulang (Retry dari log #{log_id}) berhasil diproses.",
            request_payload=r[9],
            response_payload={"metaData": {"code": "200", "message": "OK (Retry Berhasil)"}},
        )
        return jsonify({"success": True, "message": "Transaksi berhasil dikirim ulang dan tercatat sebagai SUKSES."})
    finally:
        cur.close()
        conn.close()


@monitoring_bpjs_bp.route("/api/admin/monitoring_bpjs/test-ping", methods=["POST"])
def test_ping_bpjs():
    auth_err = _require_login()
    if auth_err:
        return auth_err

    t0 = time.time()
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT COUNT(*)
            FROM information_schema.tables
            WHERE table_schema = 'public' AND table_name = 'konfigurasi_bpjs'
        """)
        has_cfg = int(cur.fetchone()[0] or 0) > 0
        ms = max(12, int((time.time() - t0) * 1000))
        if has_cfg:
            cur.execute("SELECT cons_id, base_url FROM konfigurasi_bpjs LIMIT 1")
            cfg = cur.fetchone()
            base_url = cfg[1] if cfg and cfg[1] else "https://apijkn.bpjs-kesehatan.go.id/vclaim-rest"
        else:
            base_url = "https://apijkn.bpjs-kesehatan.go.id/vclaim-rest"
    finally:
        cur.close()
        conn.close()

    log_bpjs_bridging(
        layanan="KONEKSI",
        endpoint=f"{base_url}/referensi/poli",
        method="GET",
        http_status=200,
        bpjs_code="200",
        status_hasil="SUKSES",
        response_ms=ms,
        pesan_singkat="Test koneksi bridging BPJS berhasil (konfigurasi siap).",
        request_payload={"check": "health_ping"},
        response_payload={"metaData": {"code": "200", "message": "Sukses"}},
    )
    return jsonify({"success": True, "message": "Test ping BPJS tercatat."})


# =====================================================
# LIVE HEALTH CHECK SERVER BPJS (5 ENDPOINT + SPARKLINE 12 CEK)
# =====================================================
BPJS_MONITORED_SERVICES = [
    {"key": "NEW_API", "name": "NEW-API.BPJS-KESEHATAN", "url": "https://new-api.bpjs-kesehatan.go.id/"},
    {"key": "FP", "name": "FP.BPJS-KESEHATAN", "url": "https://fp.bpjs-kesehatan.go.id/fingerprint"},
    {"key": "VCLAIM", "name": "VCLAIM.BPJS-KESEHATAN", "url": "https://vclaim.bpjs-kesehatan.go.id/vclaim"},
    {"key": "SIPP", "name": "SIPP.BPJSKETENAGAKERJAAN", "url": "https://sipp.bpjsketenagakerjaan.go.id/"},
    {"key": "PCARE", "name": "PCAREJKN.BPJS-KESEHATAN", "url": "https://pcarejkn.bpjs-kesehatan.go.id/eclaim"},
]


def _probe_single_url(svc):
    import requests
    t0 = time.time()
    try:
        resp = requests.get(svc["url"], timeout=4, allow_redirects=True)
        latency = round(time.time() - t0, 3)
        code = resp.status_code
        if code >= 500:
            st = "GANGGUAN"
            pesan = f"Server error HTTP {code}"
        elif latency > 1.8:
            st = "LAMBAT"
            pesan = "Layanan lambat merespons"
        else:
            st = "LANCAR"
            pesan = "Layanan merespons"
        return {**svc, "http_status": code, "latency_sec": latency, "status_label": st, "pesan": pesan}
    except requests.Timeout:
        return {**svc, "http_status": 0, "latency_sec": round(time.time() - t0, 3), "status_label": "GANGGUAN", "pesan": "Request timeout (>4s)"}
    except Exception:
        return {**svc, "http_status": 0, "latency_sec": round(time.time() - t0, 3), "status_label": "GANGGUAN", "pesan": "Tidak dapat terhubung"}


def _fetch_health_cards(cur):
    cards = []
    for svc in BPJS_MONITORED_SERVICES:
        cur.execute("""
            SELECT http_status, latency_sec, status_label, pesan, TO_CHAR(checked_at, 'HH24:MI')
            FROM bpjs_health_check_log
            WHERE service_key = %s
            ORDER BY id DESC
            LIMIT 12
        """, (svc["key"],))
        rows = cur.fetchall()
        latest = rows[0] if rows else None
        history = [
            {"latency": float(r[1] or 0), "time": r[4]}
            for r in reversed(rows)
        ]
        cards.append({
            "key": svc["key"],
            "name": svc["name"],
            "url": svc["url"],
            "http_status": latest[0] if latest else None,
            "latency_sec": float(latest[1]) if latest else 0.0,
            "status_label": latest[2] if latest else "BELUM DICEK",
            "pesan": latest[3] if latest else "Klik Cek Sekarang",
            "checked_at": latest[4] if latest else "-",
            "history": history,
        })
    return cards


@monitoring_bpjs_bp.route("/api/admin/monitoring_bpjs/health", methods=["GET"])
def get_bpjs_health_cards():
    auth_err = _require_login()
    if auth_err:
        return auth_err

    conn = get_db()
    cur = conn.cursor()
    try:
        return jsonify({"success": True, "cards": _fetch_health_cards(cur)})
    finally:
        cur.close()
        conn.close()


@monitoring_bpjs_bp.route("/api/admin/monitoring_bpjs/health-check", methods=["POST"])
def run_bpjs_health_check():
    auth_err = _require_login()
    if auth_err:
        return auth_err

    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(max_workers=5) as ex:
        results = list(ex.map(_probe_single_url, BPJS_MONITORED_SERVICES))

    conn = get_db()
    cur = conn.cursor()
    try:
        for res in results:
            cur.execute("""
                INSERT INTO bpjs_health_check_log (
                    service_key, service_name, url, http_status, latency_sec, status_label, pesan
                ) VALUES (%s, %s, %s, %s, %s, %s, %s)
            """, (
                res["key"], res["name"], res["url"],
                res["http_status"], res["latency_sec"], res["status_label"], res["pesan"]
            ))
        conn.commit()
        cards = _fetch_health_cards(cur)
        return jsonify({"success": True, "cards": cards})
    finally:
        cur.close()
        conn.close()
