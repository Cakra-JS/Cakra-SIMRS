from flask import Blueprint, render_template, session, redirect, url_for
from extensions.db import get_db
from routes.api.rawat_inap.asuhan_keperawatan import ensure_asuhan_keperawatan_schema
from routes.api.rawat_inap.transaksi_askep import ensure_transaksi_askep_schema
from routes.api.rawat_inap.verifikasi_askep import ensure_verifikasi_askep_schema
from routes.api.rawat_inap.indikator_sirs import ensure_indikator_sirs_schema
from routes.api.rawat_inap.monitoring_pulang import ensure_monitoring_pulang_schema

_STOK_MENU_READY = False


def ensure_stok_ruangan_menu(cur):
    """Register Stok Ruangan menu in Rawat Inap sidebar under Transaksi (UI preview)."""
    global _STOK_MENU_READY
    if _STOK_MENU_READY:
        return

    cur.execute("SAVEPOINT sp_stok_ruangan_menu")
    try:
        cur.execute(
            "SELECT menu_id, menu_group, urut FROM menu_mst WHERE route = %s LIMIT 1",
            ("rawat_inap.stok_ruangan",),
        )
        existing = cur.fetchone()
        if existing:
            if (existing[1] or "").strip().lower() != "transaksi" or (existing[2] or 0) != 55:
                cur.execute(
                    """
                    UPDATE menu_mst
                    SET menu_group = 'Transaksi',
                        menu_nama = 'Stok Ruangan',
                        urut = 55
                    WHERE menu_id = %s
                    """,
                    (existing[0],),
                )
        else:
            cur.execute(
                """
                INSERT INTO menu_mst (modul_id, menu_nama, route, icon, menu_group, urut)
                VALUES (14, %s, %s, %s, %s, 55)
                RETURNING menu_id
                """,
                (
                    "Stok Ruangan",
                    "rawat_inap.stok_ruangan",
                    "obat.png",
                    "Transaksi",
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
        cur.execute("RELEASE SAVEPOINT sp_stok_ruangan_menu")
    except Exception:
        cur.execute("ROLLBACK TO SAVEPOINT sp_stok_ruangan_menu")

    _STOK_MENU_READY = True

class Permission:
    def __init__(self, can_add=False, can_edit=False, can_delete=False):
        self.can_add = can_add
        self.can_edit = can_edit
        self.can_delete = can_delete


rawat_inap_bp = Blueprint("rawat_inap", __name__, url_prefix="/rawat_inap")


# ==========================
# PERMISSION HANDLER
# ==========================
def load_permissions(role_id, menu_route):
    conn = get_db()
    cur = conn.cursor()
    cur.execute("""
        SELECT rmm.can_add, rmm.can_edit, rmm.can_delete
        FROM role_menu_map rmm
        JOIN menu_mst m ON m.menu_id = rmm.menu_id
        WHERE rmm.role_id = %s AND m.route = %s
    """, (role_id, menu_route))
    row = cur.fetchone()
    cur.close()
    conn.close()

    if row:
        return Permission(*row)
    
    return Permission(False, False, False)


# ==========================
# LOAD MENU
# ==========================
def load_menu(role_id, modul_id):
    conn = get_db()
    cur = conn.cursor()
    if modul_id == 14:
        ensure_asuhan_keperawatan_schema(cur)
        ensure_transaksi_askep_schema(cur)
        ensure_verifikasi_askep_schema(cur)
        ensure_indikator_sirs_schema(cur)
        ensure_monitoring_pulang_schema(cur)
        ensure_stok_ruangan_menu(cur)
        conn.commit()
    cur.execute("""
        SELECT m.menu_id, m.menu_nama, m.route, m.icon,
               COALESCE(m.menu_group,'Tanpa Grup'),
               rmm.can_add, rmm.can_edit, rmm.can_delete
        FROM menu_mst m
        JOIN role_menu_map rmm ON rmm.menu_id = m.menu_id
        WHERE m.modul_id = %s AND rmm.role_id = %s AND rmm.can_view = TRUE
        ORDER BY m.urut
    """, (modul_id, role_id))

    rows = cur.fetchall()
    cur.close()
    conn.close()

    return [
        {
            "menu_id": r[0],
            "menu_nama": r[1],
            "route": r[2],
            "icon": r[3],
            "menu_group": r[4],
            "can_add": r[5],
            "can_edit": r[6],
            "can_delete": r[7]
        }
        for r in rows
    ]


# ==========================
# HALAMAN UTAMA KLINIK
# ==========================
@rawat_inap_bp.route("/")
def rawat_inap():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 14

    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "rawat_inap/rawat_inap.html",
        modul_nama="Rawat Inap",
        modul_icon="rawat_inap.png",
        menu_modul=menu_modul
    )


# ==========================
# HALAMAN DAFTAR PASIEN
# ==========================
@rawat_inap_bp.route("/daftar_pasien_inap")
def daftar_pasien_inap():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 14

    permissions = load_permissions(role_id, "rawat_inap.daftar_pasien_inap") or Permission(False, False, False)
    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "rawat_inap/rawat_inap/daftar_pasien_inap.html",
        modul_nama="Rawat Inap",
        modul_icon="rawat_inap.png",
        menu_modul=menu_modul,
        permissions=permissions
    )


# ==========================
# HALAMAN KETERSEDIAAN BED (INTERNAL SIMRS)
# ==========================
@rawat_inap_bp.route("/ketersediaan_bed")
def ketersediaan_bed():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 14

    permissions = load_permissions(role_id, "rawat_inap.ketersediaan_bed") or Permission(False, False, False)
    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "rawat_inap/ketersediaan_bed/ketersediaan_bed.html",
        modul_nama="Rawat Inap",
        modul_icon="rawat_inap.png",
        menu_modul=menu_modul,
        permissions=permissions
    )


# ==========================
# HALAMAN MASTER ASUHAN KEPERAWATAN
# ==========================
@rawat_inap_bp.route("/asuhan_keperawatan")
def asuhan_keperawatan():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 14

    menu_modul = load_menu(role_id, modul_id)
    permissions = load_permissions(role_id, "rawat_inap.asuhan_keperawatan") or Permission(False, False, False)

    return render_template(
        "rawat_inap/asuhan_keperawatan/asuhan_keperawatan.html",
        modul_nama="Rawat Inap",
        modul_icon="rawat_inap.png",
        menu_modul=menu_modul,
        permissions=permissions
    )


# ==========================
# HALAMAN TRANSAKSI ASUHAN PERAWAT
# ==========================
@rawat_inap_bp.route("/transaksi_askep")
def transaksi_askep():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 14

    menu_modul = load_menu(role_id, modul_id)
    permissions = load_permissions(role_id, "rawat_inap.transaksi_askep") or Permission(False, False, False)

    return render_template(
        "rawat_inap/transaksi_askep/transaksi_askep.html",
        modul_nama="Rawat Inap",
        modul_icon="rawat_inap.png",
        menu_modul=menu_modul,
        permissions=permissions
    )


# ==========================
# HALAMAN INFORMASI VERIFIKASI KEPERAWATAN
# ==========================
@rawat_inap_bp.route("/verifikasi_askep")
def verifikasi_askep():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 14

    menu_modul = load_menu(role_id, modul_id)
    permissions = load_permissions(role_id, "rawat_inap.verifikasi_askep") or Permission(False, False, False)

    return render_template(
        "rawat_inap/verifikasi_askep/verifikasi_askep.html",
        modul_nama="Rawat Inap",
        modul_icon="rawat_inap.png",
        menu_modul=menu_modul,
        permissions=permissions
    )


# ==========================
# HALAMAN DASHBOARD INDIKATOR RAWAT INAP (SIRS)
# ==========================
@rawat_inap_bp.route("/indikator_sirs")
def indikator_sirs():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 14

    menu_modul = load_menu(role_id, modul_id)
    permissions = load_permissions(role_id, "rawat_inap.indikator_sirs") or Permission(True, False, False)

    return render_template(
        "rawat_inap/indikator_sirs/indikator_sirs.html",
        modul_nama="Rawat Inap",
        modul_icon="rawat_inap.png",
        menu_modul=menu_modul,
        permissions=permissions
    )


# ==========================
# HALAMAN MONITORING PASIEN PULANG & RENCANA PULANG
# ==========================
@rawat_inap_bp.route("/monitoring_pulang")
def monitoring_pulang():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 14

    menu_modul = load_menu(role_id, modul_id)
    permissions = load_permissions(role_id, "rawat_inap.monitoring_pulang") or Permission(True, True, True)

    return render_template(
        "rawat_inap/monitoring_pulang/monitoring_pulang.html",
        modul_nama="Rawat Inap",
        modul_icon="rawat_inap.png",
        menu_modul=menu_modul,
        permissions=permissions
    )


# ==========================
# HALAMAN STOK RUANGAN & BHP (FLOOR STOCK) - UI
# ==========================
@rawat_inap_bp.route("/stok_ruangan")
def stok_ruangan():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 14

    menu_modul = load_menu(role_id, modul_id)
    permissions = load_permissions(role_id, "rawat_inap.stok_ruangan") or Permission(True, True, False)

    return render_template(
        "rawat_inap/stok_ruangan/stok_ruangan.html",
        modul_nama="Rawat Inap",
        modul_icon="rawat_inap.png",
        menu_modul=menu_modul,
        permissions=permissions
    )


# ==========================
# HALAMAN DISPLAY BED PUBLIK (TV / KIOSK TANPA LOGIN)
# ==========================
@rawat_inap_bp.route("/display_bed")
def display_bed_public():
    return render_template("rawat_inap/ketersediaan_bed/display_bed.html")

