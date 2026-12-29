from flask import Blueprint, render_template, request, redirect, url_for, session, jsonify, current_app
from extensions.db import get_db
import bcrypt

auth_bp = Blueprint("auth", __name__)

MODUL_ORDER_SQL = """
    CASE LOWER(m.modul_nama)
        WHEN 'admin' THEN 1
        WHEN 'pendaftaran' THEN 2
        WHEN 'klinik' THEN 3
        WHEN 'rawat darurat' THEN 4
        WHEN 'rawat inap' THEN 5
        WHEN 'icu' THEN 6
        WHEN 'pemulasaraan jenazah' THEN 7
        WHEN 'pemulasaran jenazah' THEN 7
        WHEN 'laboratorium' THEN 8
        WHEN 'laborat' THEN 8
        WHEN 'radiologi' THEN 9
        WHEN 'apotek' THEN 10
        WHEN 'gudang farmasi' THEN 11
        WHEN 'rekam medis' THEN 12
        WHEN 'kasir' THEN 13
        WHEN 'akuntansi' THEN 14
        WHEN 'hrd' THEN 15
        ELSE 99
    END,
    LOWER(m.modul_nama) ASC
"""


# =========================================================
# GLOBAL MODUL UNTUK MODE SINGLE
# Menu tidak diambil di sini (lazy loading)
# =========================================================
@auth_bp.app_context_processor
def inject_single_menu():

    if "users_id" not in session:
        return {}

    if session.get("menu_mode") != "SINGLE":
        return {}

    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute(f"""
            SELECT
                m.modul_id,
                m.modul_nama,
                m.icon,
                COALESCE(mg.modul_group_id, 99999) AS modul_group_id
            FROM role_modul_map rm
            JOIN modul_mst m
                ON m.modul_id = rm.modul_id
            LEFT JOIN modul_group_mst mg
                ON m.modul_group_id = mg.modul_group_id
            WHERE rm.role_id = %s
            ORDER BY {MODUL_ORDER_SQL}
        """, (session["role_id"],))

        rows = cur.fetchall()

        modul_user = [
            {
                "modul_id": row[0],
                "modul_nama": row[1],
                "icon": row[2],
                "group_id": row[3]
            }
            for row in rows
        ]

        return {
            "modul_user": modul_user
        }

    finally:
        cur.close()
        conn.close()



# =========================================================
# API LAZY LOAD MENU SINGLE BERDASARKAN MODUL
# MENU DIPISAH BERDASARKAN MENU_GROUP
# =========================================================
@auth_bp.route("/api/single/menu/<int:modul_id>", methods=["GET"])
def get_single_menu_by_modul(modul_id):

    if "users_id" not in session:
        return jsonify({
            "success": False,
            "message": "Session login sudah berakhir"
        }), 401

    if session.get("menu_mode") != "SINGLE":
        return jsonify({
            "success": False,
            "message": "Mode menu tidak valid"
        }), 403

    conn = get_db()
    cur = conn.cursor()

    try:
        # =================================================
        # VALIDASI AKSES MODUL
        # =================================================
        cur.execute("""
            SELECT 1
            FROM role_modul_map
            WHERE role_id = %s
              AND modul_id = %s
            LIMIT 1
        """, (session["role_id"], modul_id))

        if not cur.fetchone():
            return jsonify({
                "success": False,
                "message": "Anda tidak memiliki akses ke modul ini"
            }), 403

        if modul_id == 2:
            from routes.api.pendaftaran.monitoring_mjkn import ensure_mjkn_monitor_schema
            ensure_mjkn_monitor_schema(cur)
            conn.commit()

        cur.execute(
            "SELECT LOWER(COALESCE(modul_nama, '')) FROM modul_mst WHERE modul_id = %s LIMIT 1",
            (modul_id,),
        )
        _m_row = cur.fetchone()
        _m_nama = _m_row[0] if _m_row else ""

        if modul_id in (19, 20) or "casemix" in _m_nama:
            from routes.api.casemix.kendali_biaya import ensure_kendali_biaya_schema
            ensure_kendali_biaya_schema(cur)
            conn.commit()

        if modul_id == 14:
            from routes.api.rawat_inap.asuhan_keperawatan import ensure_asuhan_keperawatan_schema
            from routes.api.rawat_inap.transaksi_askep import ensure_transaksi_askep_schema
            from routes.api.rawat_inap.verifikasi_askep import ensure_verifikasi_askep_schema
            from routes.api.rawat_inap.indikator_sirs import ensure_indikator_sirs_schema
            from routes.api.rawat_inap.monitoring_pulang import ensure_monitoring_pulang_schema
            from routes.rawat_inap_route import ensure_stok_ruangan_menu
            ensure_asuhan_keperawatan_schema(cur)
            ensure_transaksi_askep_schema(cur)
            ensure_verifikasi_askep_schema(cur)
            ensure_indikator_sirs_schema(cur)
            ensure_monitoring_pulang_schema(cur)
            ensure_stok_ruangan_menu(cur)
            conn.commit()

        # =================================================
        # AMBIL MENU MODUL
        # =================================================
        cur.execute("""
            SELECT
                mm.menu_id,
                mm.menu_nama,
                mm.route,
                mm.icon,
                COALESCE(mm.menu_group, 'LAINNYA') AS menu_group,
                mm.urut
            FROM menu_mst mm
            JOIN role_menu_map rmm
                ON rmm.menu_id = mm.menu_id
            WHERE mm.modul_id = %s
              AND rmm.role_id = %s
              AND COALESCE(rmm.can_view, FALSE) = TRUE
            ORDER BY
                MIN(mm.urut) OVER (
                    PARTITION BY mm.menu_group
                ) ASC NULLS LAST,
                mm.urut ASC NULLS LAST,
                mm.menu_nama ASC
        """, (modul_id, session["role_id"]))

        rows = cur.fetchall()

        # =================================================
        # KELOMPOKKAN MENU
        # =================================================
        groups_map = {}

        for row in rows:

            menu_id = row[0]
            menu_nama = row[1]
            menu_route = row[2]
            menu_icon = row[3]
            menu_group = row[4]
            menu_urut = row[5]

            # Buat group jika belum ada
            if menu_group not in groups_map:
                groups_map[menu_group] = {
                    "group_name": menu_group,
                    "menus": []
                }

            # URL MENU
            try:
                menu_url = url_for(menu_route) if menu_route else "#"
            except Exception:
                current_app.logger.warning(
                    "Route menu tidak ditemukan: %s",
                    menu_route
                )
                menu_url = "#"

            groups_map[menu_group]["menus"].append({
                "menu_id": menu_id,
                "menu_nama": menu_nama,
                "route": menu_route,
                "url": menu_url,
                "icon": menu_icon,
                "urut": menu_urut
            })

        groups = list(groups_map.values())

        return jsonify({
            "success": True,
            "modul_id": modul_id,
            "total_group": len(groups),
            "total_menu": len(rows),
            "groups": groups
        })

    except Exception:
        current_app.logger.exception(
            "Gagal mengambil menu SINGLE modul %s",
            modul_id
        )

        return jsonify({
            "success": False,
            "message": "Terjadi kesalahan saat mengambil menu"
        }), 500

    finally:
        cur.close()
        conn.close()



# ===========================
# LOGIN
# ===========================
@auth_bp.route("/login", methods=["GET", "POST"])
def login():
    error = None

    if request.method == "POST":
        username = request.form.get("username")
        password = request.form.get("password")

        conn = get_db()
        cur = conn.cursor()

        # Ambil user berdasarkan username
        cur.execute("""
            SELECT users_id, username, password, role_id, pegawai_id, menu_mode
            FROM users_mst
            WHERE username = %s AND status = TRUE
        """, (username,))

        user = cur.fetchone()
        cur.close()
        conn.close()

        if user:
            user_id = user[0]
            username_db = user[1]
            hash_pwd = user[2]
            role_id = user[3]
            pegawai_id = user[4]
            menu_mode = user[5]

            # cek password hash
            if bcrypt.checkpw(password.encode("utf-8"), hash_pwd.encode("utf-8")):
                session["users_id"] = user_id
                session["username"] = username_db
                session["role_id"] = role_id
                session["pegawai_id"] = pegawai_id
                session["menu_mode"] = menu_mode

                if menu_mode == "SINGLE":
                    return redirect(url_for("auth.base_modul"))

                return redirect(url_for("auth.after_login"))
            else:
                error = "Password salah!"
        else:
            error = "Username tidak ditemukan!"

    return render_template("auth/login.html", error=error)

# ===========================
# BASE MODUL → MODE SINGLE
# ===========================

@auth_bp.route("/base_modul")
def base_modul():

    if "users_id" not in session:
        return redirect(url_for("auth.login"))

    if session.get("menu_mode") != "SINGLE":
        return redirect(url_for("auth.after_login"))

    display_name = get_single_display_name()

    session["display_name"] = display_name

    return render_template(
        "dashboard/executive.html",
        display_name=display_name,
        modul_nama="DSmartHealth"
    )


# =========================================================
# AMBIL NAMA USER SINGLE
# TIDAK MENGAMBIL MENU
# =========================================================
def get_single_display_name():

    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT
                u.username,
                p.nama_lengkap
            FROM users_mst u
            LEFT JOIN pegawai_mst p
                ON u.pegawai_id = p.pegawai_id
            WHERE u.users_id = %s
        """, (session["users_id"],))

        user_row = cur.fetchone()

        if user_row:
            return user_row[1] or user_row[0]

        return session.get("username", "")

    finally:
        cur.close()
        conn.close()



# ===========================
# AFTER LOGIN → PILIH MODUL
# ===========================
@auth_bp.route("/after_login", methods=["GET", "POST"])
def after_login():
    if "users_id" not in session:
        return redirect(url_for("auth.login"))

    # Jika user memilih modul
    if request.method == "POST":
        selected_modul = request.form.get("modul")

        routes = {
            "admin": "admin.admin_dashboard",
            "pendaftaran": "pendaftaran.pendaftaran",
            "klinik": "klinik.klinik",
            "gudang farmasi": "gudang_farmasi.gudang_farmasi",
            "apotek": "apotek.apotek",
            "kasir": "kasir.kasir",
            "laboratorium": "laboratorium.laboratorium",
            "akuntansi": "akuntansi.akuntansi",
            "rekam medis": "rekam_medis.rekam_medis",
            "rawat darurat": "rawat_darurat.rawat_darurat",
            "rawat inap": "rawat_inap.rawat_inap",
            "hrd": "hrd.hrd",
            "gudang umum": "gudang_umum.dashboard",
            "pemulasaraan jenazah": "pemulasaraan_jenazah.dashboard"
        }

        if selected_modul in routes:
            return redirect(url_for(routes[selected_modul]))

        return "Modul belum di-mapping!", 400

    conn = get_db()
    cur = conn.cursor()

    # nama user
    cur.execute("""
        SELECT u.username, p.nama_lengkap
        FROM users_mst u
        LEFT JOIN pegawai_mst p ON u.pegawai_id = p.pegawai_id
        WHERE u.users_id = %s
    """, (session["users_id"],))

    row = cur.fetchone()
    session["display_name"] = row[1] if row[1] else row[0]

    # ambil modul berdasarkan role
    cur.execute(f"""
        SELECT 
            m.modul_id,
            m.modul_nama,
            COALESCE(mg.modul_group_nama, 'Tanpa Grup') AS grup,
            m.icon,
            mg.modul_group_id
        FROM role_modul_map rm
        JOIN modul_mst m ON rm.modul_id = m.modul_id
        LEFT JOIN modul_group_mst mg ON m.modul_group_id = mg.modul_group_id
        WHERE rm.role_id = %s
        ORDER BY {MODUL_ORDER_SQL}
    """, (session["role_id"],))

    rows = cur.fetchall()
    cur.close()
    conn.close()

    modul_user = [
        {
            "modul_id": r[0],
            "modul_nama": r[1],
            "grup": r[2],
            "icon": r[3],
            "group_id": r[4] if r[4] else 99999
        }
        for r in rows
    ]

    # AUTO LOGIN jika hanya satu modul
    if len(modul_user) == 1:
        only = modul_user[0]["modul_nama"].lower()

        if only == "admin":
            return redirect(url_for("admin.admin_dashboard"))
        elif only == "pendaftaran":
            return redirect(url_for("pendaftaran.pendaftaran"))
        elif only == "klinik":
            return redirect(url_for("klinik.klinik"))
        elif only == "Gudang Farmasi":
            return redirect(url_for("gudang_farmasi.gudang_farmasi"))
        elif only == "gudang umum":
            return redirect(url_for("gudang_umum.dashboard"))
        elif only == "pemulasaraan jenazah":
            return redirect(url_for("pemulasaraan_jenazah.dashboard"))
        elif only == "apotek":
            return redirect(url_for("apotek.apotek"))
        elif only == "kasir":
            return redirect(url_for("kasir.kasir"))
        elif only == "laboratorium":
            return redirect(url_for("laboratorium.laboratorium"))
        elif only == "akuntansi":
            return redirect(url_for("akuntansi.akuntansi"))
        elif only == "rekam_medis":
            return redirect(url_for("rekam_medis.rekam_medis"))
        elif only == "Rawat Darurat":
            return redirect(url_for("rawat_darurat.rawat_darurat"))
        elif only == "Rawat Inap":
            return redirect(url_for("rawat_inap.rawat_inap"))
        elif only == "HRD":
            return redirect(url_for("hrd.hrd"))

    # kelompokkan modul
    modul_grup = []
    seen = set()
    for item in sorted(modul_user, key=lambda x: x["group_id"]):
        if item["grup"] not in seen:
            modul_grup.append(item["grup"])
            seen.add(item["grup"])

    return render_template(
        "auth/pilih_modul.html",
        modul_user=modul_user,
        modul_grup=modul_grup,
        display_name=session["display_name"]
    )

# ===========================
# LOGOUT
# ===========================    
@auth_bp.route("/logout")
def logout():
    session.clear()
    return redirect(url_for("auth.login"))


def get_single_menu():
    conn = get_db()
    cur = conn.cursor()

    # ===========================
    # NAMA USER
    # ===========================
    cur.execute("""
        SELECT 
            u.username,
            p.nama_lengkap
        FROM users_mst u
        LEFT JOIN pegawai_mst p 
            ON u.pegawai_id = p.pegawai_id
        WHERE u.users_id = %s
    """, (session["users_id"],))

    user_row = cur.fetchone()

    if user_row:
        display_name = user_row[1] if user_row[1] else user_row[0]
    else:
        display_name = session.get("username", "")

    # ===========================
    # MODUL + MENU USER
    # ===========================
    cur.execute(f"""
        SELECT
            m.modul_id,
            m.modul_nama,
            m.icon AS modul_icon,
            COALESCE(mg.modul_group_nama, 'Tanpa Grup') AS modul_group,
            COALESCE(mg.modul_group_id, 99999) AS modul_group_id,

            mn.menu_id,
            mn.menu_nama,
            mn.route,
            mn.icon AS menu_icon,
            mn.menu_group,
            COALESCE(mn.urut, 99999) AS menu_urut

        FROM role_modul_map rm

        JOIN modul_mst m
            ON m.modul_id = rm.modul_id

        LEFT JOIN modul_group_mst mg
            ON mg.modul_group_id = m.modul_group_id

        JOIN menu_mst mn
            ON mn.modul_id = m.modul_id

        JOIN role_menu_map rmm
            ON rmm.menu_id = mn.menu_id
           AND rmm.role_id = %s
           AND rmm.can_view = TRUE

        WHERE rm.role_id = %s

        ORDER BY
            {MODUL_ORDER_SQL},
            COALESCE(mn.urut, 99999),
            mn.menu_id
    """, (
        session["role_id"],
        session["role_id"]
    ))

    rows = cur.fetchall()

    cur.close()
    conn.close()

    # ===========================
    # BENTUKKAN STRUKTUR
    # ===========================
    modul_user = []
    modul_map = {}

    for row in rows:

        modul_id = row[0]

        if modul_id not in modul_map:

            modul = {
                "modul_id": modul_id,
                "modul_nama": row[1],
                "icon": row[2],
                "grup": row[3],
                "group_id": row[4],
                "menu_modul": []
            }

            modul_map[modul_id] = modul
            modul_user.append(modul)

        # ===========================
        # MENU
        # ===========================
        if row[5] is not None:

            modul_map[modul_id]["menu_modul"].append({
                "menu_id": row[5],
                "menu_nama": row[6],
                "route": row[7],
                "icon": row[8],
                "menu_group": row[9] or "LAINNYA",
                "urut": row[10]
            })

    return modul_user, display_name
