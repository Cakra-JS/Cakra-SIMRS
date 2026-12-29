from datetime import date, datetime, timedelta
from flask import Blueprint, jsonify, request, session
from extensions.db import get_db

monitoring_pulang_api = Blueprint("monitoring_pulang_api", __name__)

_MONITORING_MENU_READY = False


def _to_int(val):
    if val in (None, "", "null", "undefined"):
        return None
    try:
        return int(val)
    except Exception:
        return None


def _fmt_dt(val):
    if not val:
        return "-"
    if isinstance(val, str):
        return val[:16]
    return val.strftime("%Y-%m-%d %H:%M")


def _fmt_rp(val):
    try:
        num = int(round(float(val or 0)))
    except Exception:
        num = 0
    return f"Rp {num:,}".replace(",", ".")


def _minutes_between(start_dt, end_dt):
    if not start_dt or not end_dt:
        return None
    try:
        diff = (end_dt - start_dt).total_seconds() / 60.0
        return max(0, int(round(diff)))
    except Exception:
        return None


def _format_duration_minutes(mins):
    if mins is None:
        return "-"
    if mins < 60:
        return f"{mins} mnt"
    hrs = mins // 60
    rem = mins % 60
    if rem == 0:
        return f"{hrs} jam"
    return f"{hrs}j {rem}m"


def _resolve_actor_nama(cur):
    uid = session.get("users_id")
    if not uid:
        return session.get("display_name") or session.get("username") or "Petugas"
    try:
        cur.execute(
            """
            SELECT COALESCE(pg.nama_lengkap, u.username, '')
            FROM users_mst u
            LEFT JOIN pegawai_mst pg ON pg.pegawai_id = u.pegawai_id
            WHERE u.users_id = %s
            """,
            (uid,),
        )
        row = cur.fetchone()
        if row and row[0]:
            return row[0]
    except Exception:
        pass
    return session.get("display_name") or session.get("username") or "Petugas"


def ensure_monitoring_pulang_schema(cur):
    """Ensure discharge turnaround tracking table and Rawat Inap -> Informasi menu exist."""
    global _MONITORING_MENU_READY
    if _MONITORING_MENU_READY:
        return

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS tr_inap_monitoring_pulang (
            monitoring_id SERIAL PRIMARY KEY,
            kunjungan_inap_id INTEGER NOT NULL UNIQUE,
            kunjungan_id INTEGER NOT NULL,
            acc_pulang_at TIMESTAMP,
            acc_oleh_nama VARCHAR(150) DEFAULT '',
            perlu_obat_pulang BOOLEAN DEFAULT TRUE,
            farmasi_selesai_at TIMESTAMP,
            kasir_clearance_at TIMESTAMP,
            kasir_oleh_nama VARCHAR(150) DEFAULT '',
            checkout_kamar_at TIMESTAMP,
            bed_clean_start_at TIMESTAMP,
            bed_ready_at TIMESTAMP,
            catatan_pulang TEXT DEFAULT '',
            users_id INTEGER,
            created_at TIMESTAMP DEFAULT NOW(),
            updated_at TIMESTAMP DEFAULT NOW()
        )
        """
    )

    cur.execute("SAVEPOINT sp_mon_pulang_menu")
    try:
        cur.execute(
            """
            SELECT COALESCE(
                (SELECT menu_group FROM menu_mst WHERE route = 'rawat_inap.daftar_pasien_inap' LIMIT 1),
                'Informasi'
            )
            """
        )
        info_group = (cur.fetchone() or ["Informasi"])[0] or "Informasi"

        cur.execute(
            "SELECT menu_id, menu_group, urut FROM menu_mst WHERE route = %s LIMIT 1",
            ("rawat_inap.monitoring_pulang",),
        )
        existing = cur.fetchone()
        if existing:
            if (existing[1] or "").strip().lower() != info_group.strip().lower() or (existing[2] or 99) >= 50:
                cur.execute(
                    """
                    UPDATE menu_mst
                    SET menu_group = %s,
                        menu_nama = 'Monitoring Pasien & Rencana Pulang',
                        urut = 4
                    WHERE menu_id = %s
                    """,
                    (info_group, existing[0]),
                )
        else:
            cur.execute(
                """
                INSERT INTO menu_mst (modul_id, menu_nama, route, icon, menu_group, urut)
                VALUES (14, %s, %s, %s, %s, 4)
                RETURNING menu_id
                """,
                (
                    "Monitoring Pasien & Rencana Pulang",
                    "rawat_inap.monitoring_pulang",
                    "daftar_pasien.png",
                    info_group,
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
                        TRUE,
                        TRUE,
                        FALSE
                    FROM role_modul_map rm
                    WHERE rm.modul_id = 14
                    ON CONFLICT (role_id, menu_id) DO NOTHING
                    """,
                    (row[0],),
                )
        cur.execute("RELEASE SAVEPOINT sp_mon_pulang_menu")
    except Exception:
        cur.execute("ROLLBACK TO SAVEPOINT sp_mon_pulang_menu")

    _MONITORING_MENU_READY = True


@monitoring_pulang_api.route("/api/rawat_inap/monitoring_pulang/init", methods=["GET"])
def monitoring_pulang_init():
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    conn = None
    cur = None
    try:
        conn = get_db()
        cur = conn.cursor()
        ensure_monitoring_pulang_schema(cur)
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

        today = date.today()
        default_start = (today - timedelta(days=3)).strftime("%Y-%m-%d")
        default_end = (today + timedelta(days=1)).strftime("%Y-%m-%d")

        return jsonify({
            "success": True,
            "current_user_nama": _resolve_actor_nama(cur),
            "ruangan_list": ruangan_list,
            "default_start": default_start,
            "default_end": default_end,
        })
    except Exception as e:
        if conn:
            try:
                conn.rollback()
            except Exception:
                pass
        return jsonify({"success": False, "msg": str(e)}), 500
    finally:
        if cur:
            try:
                cur.close()
            except Exception:
                pass
        if conn:
            try:
                conn.close()
            except Exception:
                pass


@monitoring_pulang_api.route("/api/rawat_inap/monitoring_pulang/list", methods=["GET"])
def monitoring_pulang_list():
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    start_date = (request.args.get("start_date") or "").strip()
    end_date = (request.args.get("end_date") or "").strip()
    ruangan_id = _to_int(request.args.get("ruangan_id"))
    stage = (request.args.get("stage") or "").strip().upper()
    q = (request.args.get("q") or "").strip()

    conn = None
    cur = None
    try:
        conn = get_db()
        cur = conn.cursor()
        ensure_monitoring_pulang_schema(cur)
        conn.commit()

        where = [
            "k.batal_periksa_id IS NULL",
            # Hanya pasien yg punya instruksi ACC pulang / rencana pulang / data pulang / bed sedang cleaning
            """(
                mp.acc_pulang_at IS NOT NULL
                OR kp.kunjungan_pulang_id IS NOT NULL
                OR kit.rencana_pulang IS NOT NULL
                OR kit.tanggal_pulang IS NOT NULL
                OR UPPER(COALESCE(k.status_antrian, '')) = 'SUDAH PULANG'
                OR UPPER(COALESCE(bm.status_bed, '')) IN ('CLEANING', 'PEMBERSIHAN')
            )""",
        ]
        params = []

        if start_date:
            where.append(
                "DATE(COALESCE(mp.acc_pulang_at, kp.tanggal_pulang, kit.rencana_pulang, kit.tanggal_pulang, k.tanggal_kunjungan)) >= %s"
            )
            params.append(start_date)
        if end_date:
            where.append(
                "DATE(COALESCE(mp.acc_pulang_at, kp.tanggal_pulang, kit.rencana_pulang, kit.tanggal_pulang, k.tanggal_kunjungan)) <= %s"
            )
            params.append(end_date)
        if ruangan_id:
            where.append("kit.ruangan_id = %s")
            params.append(ruangan_id)
        if q:
            like = f"%{q}%"
            where.append(
                """(
                    p.no_rm ILIKE %s
                    OR k.nomor_kunjungan ILIKE %s
                    OR p.nama_lengkap ILIKE %s
                    OR COALESCE(d.nama_dokter, '') ILIKE %s
                    OR COALESCE(r.ruangan_nama, '') ILIKE %s
                    OR COALESCE(km.kamar_kode, '') ILIKE %s
                )"""
            )
            params.extend([like, like, like, like, like, like])

        where_sql = " WHERE " + " AND ".join(where)

        cur.execute(
            f"""
            SELECT
                kit.kunjungan_inap_id,
                kit.kunjungan_id,
                k.nomor_kunjungan,
                p.no_rm,
                p.nama_lengkap,
                COALESCE(k.umur, '-') AS umur,
                COALESCE(r.ruangan_nama, '-') AS ruangan_nama,
                COALESCE(km.kamar_kode, '-') AS kamar_kode,
                kk.bed_id,
                COALESCE(bm.no_bed, '-') AS no_bed,
                COALESCE(bm.status_bed, 'TERSEDIA') AS status_bed,
                kk.kunjungan_kamar_id,
                kk.tanggal_keluar AS kamar_tanggal_keluar,
                TRIM(
                    COALESCE(d.gelar_depan || ' ', '') ||
                    COALESCE(d.nama_dokter, '-') ||
                    COALESCE(' ' || d.gelar_belakang, '')
                ) AS dpjp_nama,
                COALESCE(pj.penjamin_nama, cb.cara_bayar_nama, '-') AS penjamin,
                COALESCE(kit.tanggal_inap, k.tanggal_kunjungan) AS tanggal_masuk,
                kit.rencana_pulang,
                kp.tanggal_pulang AS kp_tanggal_pulang,
                NULL::TIMESTAMP AS kp_created_at,
                COALESCE(cp.cara_pulang_nama, '') AS cara_pulang_nama,
                COALESCE(ck.cara_pulang_kondisi_nama, '') AS kondisi_pulang_nama,
                COALESCE(er.total_resep, 0) AS total_resep,
                COALESCE(er.resep_pending, 0) AS resep_pending,
                COALESCE(er.resep_done_at, NULL) AS resep_done_at,
                GREATEST(
                    (
                        COALESCE(t.total_tindakan, 0)
                        + COALESCE(o.total_obat, 0)
                        + COALESCE(bhp.total_bhpmhp, 0)
                        + COALESCE(pb.total_pembulatan, 0)
                        - COALESCE(pb.total_diskon, 0)
                    ),
                    0
                ) AS total_tagihan,
                GREATEST(
                    (
                        COALESCE(t.total_tindakan, 0)
                        + COALESCE(o.total_obat, 0)
                        + COALESCE(bhp.total_bhpmhp, 0)
                        + COALESCE(pb.total_pembulatan, 0)
                        - COALESCE(pb.total_diskon, 0)
                    ) - COALESCE(pb.total_pembayaran, 0),
                    0
                ) AS sisa_tagihan,
                COALESCE(pb.last_payment_at, NULL) AS last_payment_at,
                mp.acc_pulang_at,
                COALESCE(mp.acc_oleh_nama, ''),
                COALESCE(mp.perlu_obat_pulang, TRUE),
                mp.kasir_clearance_at,
                COALESCE(mp.kasir_oleh_nama, ''),
                mp.checkout_kamar_at,
                mp.bed_clean_start_at,
                mp.bed_ready_at,
                COALESCE(mp.catatan_pulang, COALESCE(kp.keterangan, '')),
                kit.tanggal_pulang
            FROM kunjungan_inap_trx kit
            JOIN kunjungan_trx k ON k.kunjungan_id = kit.kunjungan_id
            JOIN pasien_mst p ON p.pasien_id = kit.pasien_id
            LEFT JOIN ruangan_mst r ON r.ruangan_id = kit.ruangan_id
            LEFT JOIN dokter_mst d ON d.dokter_id = kit.dpjp1_id
            LEFT JOIN cara_bayar_mst cb ON cb.cara_bayar_id = k.cara_bayar_id
            LEFT JOIN penjamin_mst pj ON pj.penjamin_id = k.penjamin_id
            LEFT JOIN tr_inap_monitoring_pulang mp ON mp.kunjungan_inap_id = kit.kunjungan_inap_id
            LEFT JOIN LATERAL (
                SELECT
                    x.kunjungan_pulang_id,
                    x.tanggal_pulang,
                    x.cara_pulang_id,
                    x.kondisi_pulang_id,
                    x.keterangan
                FROM kunjungan_pulang_trx x
                WHERE (x.kunjungan_nginap_id = kit.kunjungan_inap_id OR x.kunjungan_id = k.kunjungan_id)
                ORDER BY x.tanggal_pulang DESC NULLS LAST, x.kunjungan_pulang_id DESC
                LIMIT 1
            ) kp ON TRUE
            LEFT JOIN cara_pulang_mst cp ON cp.cara_pulang_id = kp.cara_pulang_id
            LEFT JOIN cara_pulang_kondisi_mst ck ON ck.cara_pulang_kondisi_id = kp.kondisi_pulang_id
            LEFT JOIN LATERAL (
                SELECT
                    kkt.kunjungan_kamar_id,
                    kkt.kamar_id,
                    kkt.bed_id,
                    kkt.tanggal_keluar
                FROM kunjungan_inap_kamar_trx kkt
                WHERE kkt.kunjungan_inap_id = kit.kunjungan_inap_id
                ORDER BY
                    CASE WHEN kkt.tanggal_keluar IS NULL THEN 0 ELSE 1 END ASC,
                    kkt.tanggal_masuk DESC,
                    kkt.kunjungan_kamar_id DESC
                LIMIT 1
            ) kk ON TRUE
            LEFT JOIN kamar_mst km ON km.kamar_id = kk.kamar_id
            LEFT JOIN bed_mst bm ON bm.bed_id = kk.bed_id
            LEFT JOIN (
                SELECT
                    e.kunjungan_id,
                    COUNT(*) AS total_resep,
                    COUNT(*) FILTER (
                        WHERE UPPER(COALESCE(e.status_antrian, '')) NOT IN ('SELESAI', 'BATAL', 'SUDAH DISERAHKAN')
                    ) AS resep_pending,
                    MAX(COALESCE(e.tanggal_eresep, e.created_at)) FILTER (
                        WHERE UPPER(COALESCE(e.status_antrian, '')) IN ('SELESAI', 'SUDAH DISERAHKAN')
                    ) AS resep_done_at
                FROM eresep_trx e
                GROUP BY e.kunjungan_id
            ) er ON er.kunjungan_id = k.kunjungan_id
            LEFT JOIN (
                SELECT kunjungan_id, SUM(subtotal) AS total_tindakan
                FROM kunjungan_detail
                GROUP BY kunjungan_id
            ) t ON t.kunjungan_id = k.kunjungan_id
            LEFT JOIN (
                SELECT et.kunjungan_id, SUM(op.grand_total) AS total_obat
                FROM eresep_trx et
                JOIN obat_penjualan_trx op ON op.obat_penjualan_id = et.obat_penjualan_id
                GROUP BY et.kunjungan_id
            ) o ON o.kunjungan_id = k.kunjungan_id
            LEFT JOIN (
                SELECT bh.kunjungan_id, SUM(bd.subtotal) AS total_bhpmhp
                FROM obat_penjualan_bhp_trx bh
                JOIN obat_penjualan_bhp_detail bd ON bd.obat_penjualan_bhp_id = bh.obat_penjualan_bhp_id
                GROUP BY bh.kunjungan_id
            ) bhp ON bhp.kunjungan_id = k.kunjungan_id
            LEFT JOIN (
                SELECT
                    kunjungan_id,
                    SUM(total_dibayar) AS total_pembayaran,
                    SUM(pembulatan) AS total_pembulatan,
                    SUM(diskon_pelayanan) AS total_diskon,
                    MAX(created_at) AS last_payment_at
                FROM pembayaran_kunjungan_trx
                GROUP BY kunjungan_id
            ) pb ON pb.kunjungan_id = k.kunjungan_id
            {where_sql}
            ORDER BY
                COALESCE(mp.acc_pulang_at, kp.tanggal_pulang, kit.rencana_pulang, kit.tanggal_pulang) DESC NULLS LAST,
                kit.kunjungan_inap_id DESC
            LIMIT 250
            """,
            tuple(params),
        )
        rows = cur.fetchall()
        now_dt = datetime.now()

        kpi = {
            "total": 0,
            "menunggu_farmasi": 0,
            "menunggu_kasir": 0,
            "proses_bed": 0,
            "selesai": 0,
            "avg_tat_menit": 0,
        }
        tat_values = []
        items = []

        for r in rows:
            (
                inap_id, kunj_id, no_kunj, no_rm, nama_pasien, umur,
                ruangan_nama, kamar_kode, bed_id, no_bed, raw_bed_status,
                kunj_kamar_id, kamar_tgl_keluar,
                dpjp_nama, penjamin, tgl_masuk, rencana_pulang, kp_tgl_pulang, kp_created_at,
                cara_pulang_nama, kondisi_pulang_nama,
                total_resep, resep_pending, resep_done_at,
                total_tagihan, sisa_tagihan, last_payment_at,
                acc_pulang_at, acc_oleh_nama, perlu_obat_pulang,
                kasir_clearance_at, kasir_oleh_nama,
                checkout_kamar_at, bed_clean_start_at, bed_ready_at,
                catatan_pulang, kit_tgl_pulang,
            ) = r

            acc_eff = acc_pulang_at or kp_created_at or kp_tgl_pulang or rencana_pulang or kit_tgl_pulang
            has_acc = bool(acc_pulang_at or kp_tgl_pulang or kit_tgl_pulang)

            # 1. Status Farmasi
            if not perlu_obat_pulang and int(total_resep or 0) == 0:
                farmasi_state = "SELESAI"
                farmasi_label = "Tidak Perlu Resep"
            elif int(resep_pending or 0) > 0:
                farmasi_state = "PROSES"
                farmasi_label = f"{int(resep_pending)} Resep Diproses"
            elif int(total_resep or 0) > 0:
                farmasi_state = "SELESAI"
                farmasi_label = "Obat Selesai"
            else:
                farmasi_state = "TANPA_RESEP"
                farmasi_label = "Belum Ada E-Resep"

            # 2. Status Kasir
            sisa_num = float(sisa_tagihan or 0)
            total_num = float(total_tagihan or 0)
            if kasir_clearance_at or (sisa_num <= 0 and (total_num > 0 or bool(last_payment_at))):
                kasir_state = "LUNAS"
                kasir_label = "Lunas / Clearance" if sisa_num <= 0 else "Clearance Penjamin"
            elif total_num <= 0:
                kasir_state = "MENUNGGU"
                kasir_label = "Verifikasi Kasir"
            else:
                kasir_state = "MENUNGGU"
                kasir_label = f"Sisa {_fmt_rp(sisa_num)}"

            # 3. Status Bed & Turnaround Pembersihan
            st_bed_norm = str(raw_bed_status or "TERSEDIA").strip().upper()
            bed_vacated = bool(kamar_tgl_keluar or checkout_kamar_at)

            if bed_vacated and (st_bed_norm == "TERSEDIA" or bed_ready_at):
                bed_state = "SIAP"
                bed_label = "Bed Siap Pakai"
            elif st_bed_norm in ("CLEANING", "PEMBERSIHAN") or (bed_vacated and not bed_ready_at):
                bed_state = "CLEANING"
                bed_label = "Sedang Dibersihkan"
            else:
                bed_state = "TERISI"
                bed_label = "Pasien Masih di Bed"

            # 4. Overall stage & TAT
            if bed_state == "SIAP" and kasir_state == "LUNAS" and farmasi_state != "PROSES":
                overall_stage = "SELESAI"
            elif bed_state == "CLEANING":
                overall_stage = "PROSES_BED"
            elif farmasi_state == "PROSES":
                overall_stage = "MENUNGGU_FARMASI"
            elif kasir_state != "LUNAS":
                overall_stage = "MENUNGGU_KASIR"
            else:
                overall_stage = "PROSES_BED"

            tat_end = bed_ready_at if bed_state == "SIAP" else now_dt
            tat_mins = _minutes_between(acc_eff, tat_end)
            if bed_state == "SIAP" and tat_mins is not None:
                tat_values.append(tat_mins)

            kpi["total"] += 1
            if farmasi_state == "PROSES":
                kpi["menunggu_farmasi"] += 1
            if kasir_state != "LUNAS":
                kpi["menunggu_kasir"] += 1
            if bed_state in ("TERISI", "CLEANING"):
                kpi["proses_bed"] += 1
            if overall_stage == "SELESAI":
                kpi["selesai"] += 1

            # Filter stage bila dipilih
            if stage == "MENUNGGU_FARMASI" and farmasi_state != "PROSES":
                continue
            if stage == "MENUNGGU_KASIR" and kasir_state == "LUNAS":
                continue
            if stage == "PROSES_BED" and bed_state not in ("TERISI", "CLEANING"):
                continue
            if stage == "CLEANING" and bed_state != "CLEANING":
                continue
            if stage == "SELESAI" and overall_stage != "SELESAI":
                continue

            items.append({
                "kunjungan_inap_id": inap_id,
                "kunjungan_id": kunj_id,
                "nomor_kunjungan": no_kunj or "-",
                "no_rm": no_rm or "-",
                "nama_pasien": nama_pasien or "-",
                "umur": umur or "-",
                "ruangan": ruangan_nama or "-",
                "kamar_kode": kamar_kode or "-",
                "bed_id": bed_id,
                "no_bed": no_bed or "-",
                "status_bed": st_bed_norm,
                "dpjp": (dpjp_nama or "-").strip() or "-",
                "penjamin": penjamin or "-",
                "tanggal_masuk": _fmt_dt(tgl_masuk),
                "acc_pulang_at": _fmt_dt(acc_eff),
                "acc_oleh": acc_oleh_nama or (dpjp_nama if kp_tgl_pulang else "Rencana Pulang"),
                "has_acc": has_acc,
                "cara_kondisi_pulang": " - ".join([x for x in [cara_pulang_nama, kondisi_pulang_nama] if x]) or "Rencana Pulang",
                "farmasi_state": farmasi_state,
                "farmasi_label": farmasi_label,
                "total_resep": int(total_resep or 0),
                "resep_pending": int(resep_pending or 0),
                "kasir_state": kasir_state,
                "kasir_label": kasir_label,
                "total_tagihan": total_num,
                "sisa_tagihan": sisa_num,
                "bed_state": bed_state,
                "bed_label": bed_label,
                "overall_stage": overall_stage,
                "tat_menit": tat_mins,
                "tat_label": _format_duration_minutes(tat_mins),
                "tat_sla_warn": bool(tat_mins is not None and tat_mins > 120 and overall_stage != "SELESAI"),
                "catatan_pulang": catatan_pulang or "",
            })

        if tat_values:
            kpi["avg_tat_menit"] = int(round(sum(tat_values) / len(tat_values)))
        kpi["avg_tat_label"] = _format_duration_minutes(kpi["avg_tat_menit"]) if tat_values else "-"

        return jsonify({"success": True, "kpi": kpi, "items": items})
    except Exception as e:
        if conn:
            try:
                conn.rollback()
            except Exception:
                pass
        return jsonify({"success": False, "msg": str(e)}), 500
    finally:
        if cur:
            try:
                cur.close()
            except Exception:
                pass
        if conn:
            try:
                conn.close()
            except Exception:
                pass


@monitoring_pulang_api.route("/api/rawat_inap/monitoring_pulang/pasien-aktif", methods=["GET"])
def list_pasien_inap_aktif_untuk_acc():
    """List currently admitted patients who do not yet have ACC Pulang DPJP."""
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    q = (request.args.get("q") or "").strip()
    conn = None
    cur = None
    try:
        conn = get_db()
        cur = conn.cursor()
        ensure_monitoring_pulang_schema(cur)
        conn.commit()

        where = [
            "k.batal_periksa_id IS NULL",
            "kit.tanggal_pulang IS NULL",
        ]
        params = []
        if q:
            like = f"%{q}%"
            where.append("(p.no_rm ILIKE %s OR p.nama_lengkap ILIKE %s OR k.nomor_kunjungan ILIKE %s)")
            params.extend([like, like, like])

        cur.execute(
            f"""
            SELECT
                kit.kunjungan_inap_id,
                kit.kunjungan_id,
                k.nomor_kunjungan,
                p.no_rm,
                p.nama_lengkap,
                COALESCE(r.ruangan_nama, '-'),
                COALESCE(km.kamar_kode, '-'),
                COALESCE(bm.no_bed, '-'),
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
                SELECT kkt.kamar_id, kkt.bed_id
                FROM kunjungan_inap_kamar_trx kkt
                WHERE kkt.kunjungan_inap_id = kit.kunjungan_inap_id
                  AND kkt.tanggal_keluar IS NULL
                ORDER BY kkt.tanggal_masuk DESC, kkt.kunjungan_kamar_id DESC
                LIMIT 1
            ) kk ON TRUE
            LEFT JOIN kamar_mst km ON km.kamar_id = kk.kamar_id
            LEFT JOIN bed_mst bm ON bm.bed_id = kk.bed_id
            WHERE {' AND '.join(where)}
            ORDER BY kit.tanggal_inap DESC NULLS LAST, kit.kunjungan_inap_id DESC
            LIMIT 80
            """,
            tuple(params),
        )
        items = [
            {
                "kunjungan_inap_id": r[0],
                "kunjungan_id": r[1],
                "nomor_kunjungan": r[2] or "-",
                "no_rm": r[3] or "-",
                "nama_pasien": r[4] or "-",
                "ruangan": r[5] or "-",
                "kamar_bed": f"{r[6]} / Bed {r[7]}",
                "dpjp": (r[8] or "-").strip() or "-",
            }
            for r in cur.fetchall()
        ]
        return jsonify({"success": True, "items": items})
    except Exception as e:
        if conn:
            try:
                conn.rollback()
            except Exception:
                pass
        return jsonify({"success": False, "msg": str(e) or "Gagal memuat daftar pasien aktif"}), 500
    finally:
        if cur:
            try:
                cur.close()
            except Exception:
                pass
        if conn:
            try:
                conn.close()
            except Exception:
                pass


@monitoring_pulang_api.route("/api/rawat_inap/monitoring_pulang/acc-pulang", methods=["POST"])
def set_acc_pulang_dpjp():
    """Record DPJP discharge approval (ACC Pulang) to start Farmasi/Kasir/Bed TAT tracking."""
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    data = request.get_json() or {}
    inap_id = _to_int(data.get("kunjungan_inap_id"))
    perlu_obat = bool(data.get("perlu_obat_pulang", True))
    catatan = (data.get("catatan_pulang") or "").strip()
    uid = session.get("users_id")

    if not inap_id:
        return jsonify({"success": False, "msg": "kunjungan_inap_id wajib dipilih"}), 400

    conn = None
    cur = None
    try:
        conn = get_db()
        cur = conn.cursor()
        ensure_monitoring_pulang_schema(cur)
        cur.execute(
            "SELECT kunjungan_id FROM kunjungan_inap_trx WHERE kunjungan_inap_id = %s",
            (inap_id,),
        )
        row = cur.fetchone()
        if not row:
            conn.rollback()
            return jsonify({"success": False, "msg": "Data kunjungan rawat inap tidak ditemukan"}), 404

        kunjungan_id = row[0]
        actor = _resolve_actor_nama(cur)

        cur.execute(
            """
            INSERT INTO tr_inap_monitoring_pulang (
                kunjungan_inap_id, kunjungan_id, acc_pulang_at, acc_oleh_nama,
                perlu_obat_pulang, catatan_pulang, users_id, created_at, updated_at
            )
            VALUES (%s, %s, NOW(), %s, %s, %s, %s, NOW(), NOW())
            ON CONFLICT (kunjungan_inap_id) DO UPDATE
            SET acc_pulang_at = COALESCE(tr_inap_monitoring_pulang.acc_pulang_at, NOW()),
                acc_oleh_nama = EXCLUDED.acc_oleh_nama,
                perlu_obat_pulang = EXCLUDED.perlu_obat_pulang,
                catatan_pulang = CASE WHEN EXCLUDED.catatan_pulang <> '' THEN EXCLUDED.catatan_pulang ELSE tr_inap_monitoring_pulang.catatan_pulang END,
                updated_at = NOW()
            """,
            (inap_id, kunjungan_id, actor, perlu_obat, catatan, uid),
        )
        cur.execute(
            """
            UPDATE kunjungan_inap_trx
            SET rencana_pulang = COALESCE(rencana_pulang, CURRENT_DATE)
            WHERE kunjungan_inap_id = %s
            """,
            (inap_id,),
        )
        conn.commit()
        return jsonify({"success": True, "msg": "Instruksi ACC Pulang DPJP berhasil dicatat."})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "msg": str(e)}), 400
    finally:
        cur.close()
        conn.close()


@monitoring_pulang_api.route("/api/rawat_inap/monitoring_pulang/<int:inap_id>/kasir-clearance", methods=["POST"])
def mark_kasir_clearance(inap_id):
    """Mark Kasir/Penjamin clearance for discharge tracking."""
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    conn = None
    cur = None
    try:
        conn = get_db()
        cur = conn.cursor()
        ensure_monitoring_pulang_schema(cur)
        cur.execute("SELECT kunjungan_id FROM kunjungan_inap_trx WHERE kunjungan_inap_id = %s", (inap_id,))
        row = cur.fetchone()
        if not row:
            conn.rollback()
            return jsonify({"success": False, "msg": "Data rawat inap tidak ditemukan"}), 404

        actor = _resolve_actor_nama(cur)
        cur.execute(
            """
            INSERT INTO tr_inap_monitoring_pulang (
                kunjungan_inap_id, kunjungan_id, acc_pulang_at, kasir_clearance_at, kasir_oleh_nama, users_id, created_at, updated_at
            )
            VALUES (%s, %s, NOW(), NOW(), %s, %s, NOW(), NOW())
            ON CONFLICT (kunjungan_inap_id) DO UPDATE
            SET kasir_clearance_at = NOW(),
                kasir_oleh_nama = EXCLUDED.kasir_oleh_nama,
                updated_at = NOW()
            """,
            (inap_id, row[0], actor, session.get("users_id")),
        )
        conn.commit()
        return jsonify({"success": True, "msg": "Clearance Kasir / Penjamin berhasil dicatat."})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "msg": str(e)}), 400
    finally:
        cur.close()
        conn.close()


@monitoring_pulang_api.route("/api/rawat_inap/monitoring_pulang/<int:inap_id>/bed-cleaning", methods=["POST"])
def start_bed_cleaning(inap_id):
    """Vacate patient bed, set discharge timestamp, and transition bed to CLEANING."""
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    conn = None
    cur = None
    try:
        conn = get_db()
        cur = conn.cursor()
        ensure_monitoring_pulang_schema(cur)
        cur.execute(
            "SELECT kunjungan_id FROM kunjungan_inap_trx WHERE kunjungan_inap_id = %s FOR UPDATE",
            (inap_id,),
        )
        inap_row = cur.fetchone()
        if not inap_row:
            conn.rollback()
            return jsonify({"success": False, "msg": "Data kunjungan rawat inap tidak ditemukan"}), 404
        kunjungan_id = inap_row[0]

        # Close active bed segment if still open
        cur.execute(
            """
            SELECT kunjungan_kamar_id, bed_id
            FROM kunjungan_inap_kamar_trx
            WHERE kunjungan_inap_id = %s
            ORDER BY CASE WHEN tanggal_keluar IS NULL THEN 0 ELSE 1 END ASC, tanggal_masuk DESC, kunjungan_kamar_id DESC
            LIMIT 1
            """,
            (inap_id,),
        )
        kk_row = cur.fetchone()
        bed_id = kk_row[1] if kk_row else None

        if kk_row:
            cur.execute(
                """
                UPDATE kunjungan_inap_kamar_trx
                SET tanggal_keluar = COALESCE(tanggal_keluar, NOW())
                WHERE kunjungan_kamar_id = %s
                """,
                (kk_row[0],),
            )

        if bed_id:
            cur.execute(
                """
                UPDATE bed_mst
                SET status_bed = 'CLEANING',
                    updated_at = NOW()
                WHERE bed_id = %s
                """,
                (bed_id,),
            )

        cur.execute(
            """
            UPDATE kunjungan_inap_trx
            SET tanggal_pulang = COALESCE(tanggal_pulang, NOW())
            WHERE kunjungan_inap_id = %s
            """,
            (inap_id,),
        )

        cur.execute(
            """
            INSERT INTO tr_inap_monitoring_pulang (
                kunjungan_inap_id, kunjungan_id, acc_pulang_at, checkout_kamar_at, bed_clean_start_at, users_id, created_at, updated_at
            )
            VALUES (%s, %s, NOW(), NOW(), NOW(), %s, NOW(), NOW())
            ON CONFLICT (kunjungan_inap_id) DO UPDATE
            SET acc_pulang_at = COALESCE(tr_inap_monitoring_pulang.acc_pulang_at, NOW()),
                checkout_kamar_at = COALESCE(tr_inap_monitoring_pulang.checkout_kamar_at, NOW()),
                bed_clean_start_at = COALESCE(tr_inap_monitoring_pulang.bed_clean_start_at, NOW()),
                updated_at = NOW()
            """,
            (inap_id, kunjungan_id, session.get("users_id")),
        )

        conn.commit()
        return jsonify({
            "success": True,
            "msg": "Pasien keluar dari bed. Status bed diubah menjadi CLEANING (Dibersihkan).",
        })
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "msg": str(e)}), 400
    finally:
        cur.close()
        conn.close()


@monitoring_pulang_api.route("/api/rawat_inap/monitoring_pulang/<int:inap_id>/bed-ready", methods=["POST"])
def mark_bed_ready(inap_id):
    """Mark bed cleaning complete (TERSEDIA) and finalize Turnaround Time (TAT)."""
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    conn = None
    cur = None
    try:
        conn = get_db()
        cur = conn.cursor()
        ensure_monitoring_pulang_schema(cur)
        cur.execute("SELECT kunjungan_id FROM kunjungan_inap_trx WHERE kunjungan_inap_id = %s", (inap_id,))
        inap_row = cur.fetchone()
        if not inap_row:
            conn.rollback()
            return jsonify({"success": False, "msg": "Data rawat inap tidak ditemukan"}), 404

        cur.execute(
            """
            SELECT kunjungan_kamar_id, bed_id
            FROM kunjungan_inap_kamar_trx
            WHERE kunjungan_inap_id = %s
            ORDER BY tanggal_masuk DESC, kunjungan_kamar_id DESC
            LIMIT 1
            """,
            (inap_id,),
        )
        kk_row = cur.fetchone()
        if kk_row:
            cur.execute(
                """
                UPDATE kunjungan_inap_kamar_trx
                SET tanggal_keluar = COALESCE(tanggal_keluar, NOW())
                WHERE kunjungan_kamar_id = %s
                """,
                (kk_row[0],),
            )
            if kk_row[1]:
                cur.execute(
                    """
                    UPDATE bed_mst
                    SET status_bed = 'TERSEDIA',
                        updated_at = NOW()
                    WHERE bed_id = %s
                    """,
                    (kk_row[1],),
                )

        cur.execute(
            """
            INSERT INTO tr_inap_monitoring_pulang (
                kunjungan_inap_id, kunjungan_id, acc_pulang_at, bed_ready_at, users_id, created_at, updated_at
            )
            VALUES (%s, %s, NOW(), NOW(), %s, NOW(), NOW())
            ON CONFLICT (kunjungan_inap_id) DO UPDATE
            SET bed_ready_at = NOW(),
                updated_at = NOW()
            """,
            (inap_id, inap_row[0], session.get("users_id")),
        )
        conn.commit()
        return jsonify({
            "success": True,
            "msg": "Pembersihan selesai. Status bed kini TERSEDIA dan siap digunakan pasien baru.",
        })
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "msg": str(e)}), 400
    finally:
        cur.close()
        conn.close()
