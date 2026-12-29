from datetime import datetime, timedelta
from flask import Blueprint, jsonify, request, session
from extensions.db import get_db
from routes.api.rawat_inap.transaksi_askep import (
    _generate_no_verifikasi,
    _is_kepala_ruang_or_admin,
    _resolve_current_user_actor,
    ensure_transaksi_askep_schema,
)

verifikasi_askep_api = Blueprint("verifikasi_askep_api", __name__)

_VERIF_MENU_READY = False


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
        return val
    return val.strftime("%Y-%m-%d %H:%M")


def ensure_verifikasi_askep_schema(cur):
    """Ensure supervision columns, Inform Verifikasi Keperawatan menu under INFORMASI, and RBAC exist."""
    global _VERIF_MENU_READY
    ensure_transaksi_askep_schema(cur)
    if _VERIF_MENU_READY:
        return

    cur.execute("ALTER TABLE tr_askep_pengkajian ADD COLUMN IF NOT EXISTS catatan_supervisi TEXT DEFAULT ''")

    cur.execute("SAVEPOINT sp_verif_askep_menu")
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
            ("rawat_inap.verifikasi_askep",),
        )
        existing = cur.fetchone()
        if existing:
            if (existing[1] or "").strip().lower() != info_group.strip().lower() or (existing[2] or 99) >= 50:
                cur.execute(
                    """
                    UPDATE menu_mst
                    SET menu_group = %s,
                        menu_nama = 'Informasi Verifikasi Keperawatan',
                        urut = 3
                    WHERE menu_id = %s
                    """,
                    (info_group, existing[0]),
                )
        else:
            cur.execute(
                """
                INSERT INTO menu_mst (modul_id, menu_nama, route, icon, menu_group, urut)
                VALUES (14, %s, %s, %s, %s, 3)
                RETURNING menu_id
                """,
                (
                    "Informasi Verifikasi Keperawatan",
                    "rawat_inap.verifikasi_askep",
                    "askep.png",
                    info_group,
                ),
            )
            row = cur.fetchone()
            if row:
                new_menu_id = row[0]
                cur.execute(
                    """
                    INSERT INTO role_menu_map (role_id, menu_id, can_view, can_add, can_edit, can_delete)
                    SELECT DISTINCT
                        rm.role_id,
                        %s,
                        TRUE,
                        FALSE,
                        CASE
                            WHEN rm.role_id = 1 OR LOWER(COALESCE(r.role_nama, '')) ~ '(admin|kepala|karu|katim|supervisor)' THEN TRUE
                            ELSE FALSE
                        END,
                        CASE
                            WHEN rm.role_id = 1 OR LOWER(COALESCE(r.role_nama, '')) ~ '(admin|kepala|karu|katim|supervisor)' THEN TRUE
                            ELSE FALSE
                        END
                    FROM role_modul_map rm
                    LEFT JOIN role_mst r ON r.role_id = rm.role_id
                    WHERE rm.modul_id = 14
                    ON CONFLICT (role_id, menu_id) DO NOTHING
                    """,
                    (new_menu_id,),
                )
        cur.execute("RELEASE SAVEPOINT sp_verif_askep_menu")
    except Exception:
        cur.execute("ROLLBACK TO SAVEPOINT sp_verif_askep_menu")

    _VERIF_MENU_READY = True


def _resolve_rbac_context(cur):
    """Determine if user is Karu/Katim/Admin and retrieve assigned ruangan(s)."""
    role_id = session.get("role_id")
    uid = session.get("users_id")

    is_karu = _is_kepala_ruang_or_admin(cur)
    if not is_karu and role_id:
        try:
            cur.execute(
                """
                SELECT COALESCE(rmm.can_edit, FALSE), COALESCE(rmm.can_delete, FALSE)
                FROM role_menu_map rmm
                JOIN menu_mst m ON m.menu_id = rmm.menu_id
                WHERE rmm.role_id = %s AND m.route = 'rawat_inap.verifikasi_askep'
                LIMIT 1
                """,
                (role_id,),
            )
            rperm = cur.fetchone()
            if rperm and (rperm[0] or rperm[1]):
                is_karu = True
        except Exception:
            pass

    # Ambil ruangan pegawai dari pegawai_mst & role_klinik_map
    user_ruangan_id = None
    allowed_ruangan_ids = []
    try:
        cur.execute(
            """
            SELECT p.ruangan_id
            FROM users_mst u
            JOIN pegawai_mst p ON p.pegawai_id = u.pegawai_id
            WHERE u.users_id = %s
            """,
            (uid,),
        )
        prow = cur.fetchone()
        if prow and prow[0]:
            user_ruangan_id = prow[0]
            allowed_ruangan_ids.append(prow[0])
    except Exception:
        pass

    try:
        cur.execute(
            "SELECT ruangan_id FROM role_klinik_map WHERE role_id = %s",
            (role_id,),
        )
        for rr in cur.fetchall():
            if rr[0] and rr[0] not in allowed_ruangan_ids:
                allowed_ruangan_ids.append(rr[0])
    except Exception:
        pass

    return {
        "is_admin": role_id == 1,
        "can_verify": bool(is_karu),
        "can_batal": bool(is_karu),
        "lock_ruangan": bool(not is_karu and user_ruangan_id),
        "default_ruangan_id": user_ruangan_id,
        "allowed_ruangan_ids": allowed_ruangan_ids,
    }


@verifikasi_askep_api.route("/api/rawat_inap/verifikasi_askep/init", methods=["GET"])
def verif_askep_init():
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_verifikasi_askep_schema(cur)
        conn.commit()

        rbac = _resolve_rbac_context(cur)
        _, actor_nama = _resolve_current_user_actor(cur)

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
            SELECT p.pegawai_id, p.nama_lengkap, COALESCE(pr.nama_profesi, '')
            FROM pegawai_mst p
            LEFT JOIN profesi_mst pr ON pr.profesi_id = p.profesi_id
            WHERE LOWER(COALESCE(p.status, '')) IN ('true', 'aktif', '1', 't')
            ORDER BY
                CASE
                    WHEN COALESCE(pr.nama_profesi, '') ILIKE '%kepala%' OR COALESCE(p.nama_lengkap, '') ILIKE '%kepala%' THEN 0
                    WHEN COALESCE(pr.nama_profesi, '') ILIKE '%dokter%' THEN 1
                    WHEN COALESCE(pr.nama_profesi, '') ILIKE '%perawat%' THEN 2
                    ELSE 3
                END,
                p.nama_lengkap ASC
            """
        )
        mengetahui_list = [
            {"pegawai_id": r[0], "nama_lengkap": r[1], "profesi": r[2]}
            for r in cur.fetchall()
        ]

        today = datetime.now().date()
        default_start = (today - timedelta(days=6)).strftime("%Y-%m-%d")
        default_end = today.strftime("%Y-%m-%d")

        return jsonify({
            "success": True,
            "rbac": rbac,
            "current_user_nama": actor_nama,
            "ruangan_list": ruangan_list,
            "mengetahui_list": mengetahui_list,
            "default_start": default_start,
            "default_end": default_end,
        })
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "msg": str(e)}), 500
    finally:
        cur.close()
        conn.close()


@verifikasi_askep_api.route("/api/rawat_inap/verifikasi_askep/list", methods=["GET"])
def verif_askep_list():
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_verifikasi_askep_schema(cur)
        conn.commit()

        rbac = _resolve_rbac_context(cur)

        start_date = (request.args.get("start_date") or "").strip()
        end_date = (request.args.get("end_date") or "").strip()
        ruangan_id = _to_int(request.args.get("ruangan_id"))
        status_filter = (request.args.get("status") or "").strip().upper()
        q = (request.args.get("q") or "").strip()

        # Enforced room scope for Perawat Pelaksana
        if rbac["lock_ruangan"] and rbac["default_ruangan_id"]:
            ruangan_id = rbac["default_ruangan_id"]

        base_where = ["k.batal_periksa_id IS NULL"]
        base_params = []

        if start_date:
            base_where.append("DATE(t.tanggal_pengkajian) >= %s")
            base_params.append(start_date)
        if end_date:
            base_where.append("DATE(t.tanggal_pengkajian) <= %s")
            base_params.append(end_date)
        if ruangan_id:
            base_where.append("COALESCE(kit.ruangan_id, k.ruangan_id) = %s")
            base_params.append(ruangan_id)
        elif not rbac["is_admin"] and rbac["allowed_ruangan_ids"] and not rbac["can_verify"]:
            base_where.append("COALESCE(kit.ruangan_id, k.ruangan_id) = ANY(%s)")
            base_params.append(rbac["allowed_ruangan_ids"])

        if q:
            base_where.append(
                """
                (
                    t.no_pengkajian ILIKE %s
                    OR k.nomor_kunjungan ILIKE %s
                    OR p.no_rm ILIKE %s
                    OR p.nama_lengkap ILIKE %s
                    OR COALESCE(pg.nama_lengkap, u.username, '') ILIKE %s
                    OR COALESCE(d.nama_diagnosa, '') ILIKE %s
                )
                """
            )
            like_q = f"%{q}%"
            base_params.extend([like_q, like_q, like_q, like_q, like_q, like_q])

        base_joins = """
            FROM tr_askep_pengkajian t
            JOIN kunjungan_trx k ON k.kunjungan_id = t.kunjungan_id
            JOIN pasien_mst p ON p.pasien_id = t.pasien_id
            LEFT JOIN kunjungan_inap_trx kit ON kit.kunjungan_inap_id = COALESCE(t.kunjungan_inap_id, k.kunjungan_inap_id)
            LEFT JOIN ruangan_mst r ON r.ruangan_id = COALESCE(kit.ruangan_id, k.ruangan_id)
            LEFT JOIN pegawai_mst pg ON pg.pegawai_id = t.pegawai_id
            LEFT JOIN users_mst u ON u.users_id = t.users_id
            LEFT JOIN askep_diagnosa_mst d ON d.diagnosa_keperawatan_id = t.diagnosa_keperawatan_id
            LEFT JOIN askep_tujuan_mst tj ON tj.id = t.tujuan_id
            LEFT JOIN askep_intervensi_mst iv ON iv.id = t.intervensi_id
        """

        # 1. Hitung 3 Mini KPI (Total, Menunggu Verifikasi, Telah Diverifikasi) sebelum filter status
        kpi_where_sql = " WHERE " + " AND ".join(base_where)
        cur.execute(
            f"""
            SELECT
                COUNT(*) AS total_cnt,
                COUNT(*) FILTER (WHERE COALESCE(t.status_verifikasi, 'DRAFT') <> 'TERVERIFIKASI') AS pending_cnt,
                COUNT(*) FILTER (WHERE COALESCE(t.status_verifikasi, 'DRAFT') = 'TERVERIFIKASI') AS verified_cnt
            {base_joins}
            {kpi_where_sql}
            """,
            tuple(base_params),
        )
        k_row = cur.fetchone() or (0, 0, 0)
        kpi = {
            "total": int(k_row[0] or 0),
            "menunggu": int(k_row[1] or 0),
            "terverifikasi": int(k_row[2] or 0),
        }

        # 2. Terapkan filter status tabel
        list_where = list(base_where)
        list_params = list(base_params)
        if status_filter == "UNVERIFIED":
            list_where.append("COALESCE(t.status_verifikasi, 'DRAFT') <> 'TERVERIFIKASI'")
        elif status_filter in ("DRAFT", "MENUNGGU_MENGETAHUI", "TERVERIFIKASI"):
            list_where.append("COALESCE(t.status_verifikasi, 'DRAFT') = %s")
            list_params.append(status_filter)

        list_where_sql = " WHERE " + " AND ".join(list_where)
        cur.execute(
            f"""
            SELECT
                t.askep_id,
                t.no_pengkajian,
                t.tanggal_pengkajian,
                t.kunjungan_id,
                k.nomor_kunjungan,
                p.no_rm,
                p.nama_lengkap,
                COALESCE(r.ruangan_nama, '-'),
                COALESCE(pg.nama_lengkap, u.username, '-'),
                COALESCE(d.kode_diagnosa, ''),
                COALESCE(d.nama_diagnosa, '-'),
                COALESCE(tj.nama_item, '-'),
                COALESCE(iv.nama_item, '-'),
                COALESCE(t.catatan_pengkajian, ''),
                COALESCE(t.evaluasi_soap, ''),
                COALESCE(t.status_askep, 'AKTIF'),
                COALESCE(t.status_verifikasi, 'DRAFT'),
                COALESCE(t.no_verifikasi, ''),
                t.tanggal_verifikasi,
                COALESCE(t.petugas_verifikasi_nama, ''),
                t.mengetahui_pegawai_id,
                COALESCE(t.mengetahui_nama, ''),
                COALESCE(t.keterangan_verifikasi, ''),
                COALESCE(t.catatan_supervisi, '')
            {base_joins}
            {list_where_sql}
            ORDER BY
                CASE WHEN COALESCE(t.status_verifikasi, 'DRAFT') = 'TERVERIFIKASI' THEN 1 ELSE 0 END ASC,
                t.tanggal_pengkajian DESC,
                t.askep_id DESC
            LIMIT 250
            """,
            tuple(list_params),
        )

        items = []
        for r in cur.fetchall():
            items.append({
                "askep_id": r[0],
                "no_pengkajian": r[1],
                "tanggal_pengkajian": _fmt_dt(r[2]),
                "kunjungan_id": r[3],
                "nomor_kunjungan": r[4] or "-",
                "no_rm": r[5] or "-",
                "nama_pasien": r[6] or "-",
                "ruangan": r[7] or "-",
                "perawat": r[8] or "-",
                "diagnosa_label": f"{r[9]} - {r[10]}" if r[9] else r[10],
                "tujuan_label": r[11] or "-",
                "intervensi_label": r[12] or "-",
                "catatan_pengkajian": r[13] or "",
                "evaluasi_soap": r[14] or "",
                "status_askep": r[15] or "AKTIF",
                "status_verifikasi": r[16] or "DRAFT",
                "no_verifikasi": r[17] or "",
                "tanggal_verifikasi": _fmt_dt(r[18]),
                "petugas_verifikasi_nama": r[19] or "",
                "mengetahui_pegawai_id": r[20],
                "mengetahui_nama": r[21] or "",
                "keterangan_verifikasi": r[22] or "",
                "catatan_supervisi": r[23] or "",
            })

        return jsonify({"success": True, "kpi": kpi, "items": items, "rbac": rbac})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "msg": str(e)}), 500
    finally:
        cur.close()
        conn.close()


@verifikasi_askep_api.route("/api/rawat_inap/verifikasi_askep/<int:askep_id>/verify", methods=["POST"])
def verif_askep_submit(askep_id):
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    data = request.get_json() or {}
    mengetahui_id = _to_int(data.get("mengetahui_pegawai_id"))
    tahap = (data.get("tahap") or "TERVERIFIKASI").strip().upper()
    if tahap not in ("MENUNGGU_MENGETAHUI", "TERVERIFIKASI"):
        tahap = "TERVERIFIKASI"
    catatan_supervisi = (data.get("catatan_supervisi") or "").strip()
    keterangan = (data.get("keterangan") or catatan_supervisi).strip()

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_verifikasi_askep_schema(cur)
        rbac = _resolve_rbac_context(cur)
        if not rbac["can_verify"]:
            conn.rollback()
            return jsonify({
                "success": False,
                "msg": "Hanya Kepala Ruang / Katim / Admin yang berwenang melakukan verifikasi asuhan keperawatan.",
            }), 403

        if not mengetahui_id:
            conn.rollback()
            return jsonify({"success": False, "msg": "Pilih pejabat Mengetahui (Kepala Ruang / Katim / DPJP)."}), 400

        cur.execute(
            "SELECT no_verifikasi, COALESCE(status_verifikasi, 'DRAFT') FROM tr_askep_pengkajian WHERE askep_id = %s FOR UPDATE",
            (askep_id,),
        )
        row = cur.fetchone()
        if not row:
            conn.rollback()
            return jsonify({"success": False, "msg": "Data pengkajian Askep tidak ditemukan"}), 404
        if row[1] == "TERVERIFIKASI":
            conn.rollback()
            return jsonify({"success": False, "msg": "Data ini sudah berstatus Telah Diverifikasi."}), 400

        cur.execute("SELECT nama_lengkap FROM pegawai_mst WHERE pegawai_id = %s", (mengetahui_id,))
        m_row = cur.fetchone()
        if not m_row:
            conn.rollback()
            return jsonify({"success": False, "msg": "Pegawai Mengetahui tidak ditemukan"}), 404

        petugas_id, petugas_nama = _resolve_current_user_actor(cur)
        no_verif = row[0] or _generate_no_verifikasi(cur)

        cur.execute(
            """
            UPDATE tr_askep_pengkajian
            SET status_verifikasi = %s,
                no_verifikasi = %s,
                tanggal_verifikasi = NOW(),
                petugas_verifikasi_id = %s,
                petugas_verifikasi_nama = %s,
                mengetahui_pegawai_id = %s,
                mengetahui_nama = %s,
                keterangan_verifikasi = %s,
                catatan_supervisi = %s,
                updated_at = NOW()
            WHERE askep_id = %s
            """,
            (
                tahap,
                no_verif,
                petugas_id,
                petugas_nama,
                mengetahui_id,
                m_row[0],
                keterangan,
                catatan_supervisi,
                askep_id,
            ),
        )
        conn.commit()
        lbl = "Telah Diverifikasi" if tahap == "TERVERIFIKASI" else "Menunggu Mengetahui"
        return jsonify({
            "success": True,
            "no_verifikasi": no_verif,
            "status_verifikasi": tahap,
            "msg": f"Asuhan keperawatan berhasil diverifikasi ({no_verif} — {lbl}).",
        })
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "msg": str(e)}), 400
    finally:
        cur.close()
        conn.close()


@verifikasi_askep_api.route("/api/rawat_inap/verifikasi_askep/<int:askep_id>/cancel", methods=["POST"])
def verif_askep_cancel(askep_id):
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    data = request.get_json() or {}
    alasan = (data.get("alasan") or "").strip()

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_verifikasi_askep_schema(cur)
        rbac = _resolve_rbac_context(cur)
        if not rbac["can_batal"]:
            conn.rollback()
            return jsonify({
                "success": False,
                "msg": "Hanya Kepala Ruang / Katim / Admin yang dapat membatalkan verifikasi.",
            }), 403

        _, actor_nama = _resolve_current_user_actor(cur)
        cur.execute(
            """
            UPDATE tr_askep_pengkajian
            SET status_verifikasi = 'DRAFT',
                batal_verifikasi_at = NOW(),
                batal_verifikasi_by = %s,
                catatan_supervisi = CASE
                    WHEN %s <> '' THEN %s
                    ELSE catatan_supervisi
                END,
                updated_at = NOW()
            WHERE askep_id = %s
            RETURNING no_pengkajian
            """,
            (actor_nama, alasan, f"[Batal Verif] {alasan}" if alasan else "", askep_id),
        )
        row = cur.fetchone()
        if not row:
            conn.rollback()
            return jsonify({"success": False, "msg": "Data pengkajian tidak ditemukan"}), 404

        conn.commit()
        return jsonify({
            "success": True,
            "msg": f"Verifikasi {row[0]} dibatalkan. Perawat pengkaji dapat melakukan revisi kembali.",
        })
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "msg": str(e)}), 400
    finally:
        cur.close()
        conn.close()
