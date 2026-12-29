from flask import Blueprint, render_template, session, redirect, url_for
from extensions.db import get_db

class Permission:
    def __init__(self, can_add=False, can_edit=False, can_delete=False):
        self.can_add = can_add
        self.can_edit = can_edit
        self.can_delete = can_delete


rawat_darurat_bp = Blueprint("rawat_darurat", __name__, url_prefix="/rawat_darurat")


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
@rawat_darurat_bp.route("/")
def rawat_darurat():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 12

    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "rawat_darurat/rawat_darurat.html",
        modul_nama="Rawat Darurat",
        modul_icon="rawat_darurat.png",
        menu_modul=menu_modul
    )

# ==========================
# HALAMAN DAFTAR PASIEN
# ==========================
@rawat_darurat_bp.route("/daftar_pasien_rd")
def daftar_pasien_rd():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 12

    permissions = load_permissions(role_id, "rawat_darurat.daftar_pasien_rd") or Permission(False, False, False)
    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "rawat_darurat/daftar_pasien_rd/daftar_pasien_rd.html",
        modul_nama="Rawat Darurat",
        modul_icon="rawat_darurat.png",
        menu_modul=menu_modul,
        permissions=permissions
    )


# ==========================
# HALAMAN INDIKASI MASUK ICU (RM. 048)
# ==========================
@rawat_darurat_bp.route("/indikasi_icu")
def indikasi_icu():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 12

    permissions = load_permissions(role_id, "rawat_darurat.indikasi_icu") or Permission(False, False, False)
    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "rawat_darurat/indikasi_icu/indikasi_icu.html",
        modul_nama="Rawat Darurat",
        modul_icon="rawat_darurat.png",
        menu_modul=menu_modul,
        permissions=permissions
    )


# ==========================
# HALAMAN TROLI EMERGENCY
# ==========================
@rawat_darurat_bp.route("/troli_emergency")
def troli_emergency():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 12

    permissions = load_permissions(role_id, "rawat_darurat.troli_emergency") or Permission(False, False, False)
    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "rawat_darurat/troli_emergency/troli_emergency.html",
        modul_nama="Rawat Darurat",
        modul_icon="rawat_darurat.png",
        menu_modul=menu_modul,
        permissions=permissions
    )


# ==========================
# HALAMAN SURAT KRONOLOGI KEJADIAN (KLAIM BPJS)
# ==========================
@rawat_darurat_bp.route("/surat_kronologi")
def surat_kronologi():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 12

    permissions = load_permissions(role_id, "rawat_darurat.surat_kronologi") or Permission(False, False, False)
    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "rawat_darurat/surat_kronologi/surat_kronologi.html",
        modul_nama="Rawat Darurat",
        modul_icon="rawat_darurat.png",
        menu_modul=menu_modul,
        permissions=permissions
    )


# ==========================
# HALAMAN TRANSFER INTRA RS (RM. 016)
# ==========================
@rawat_darurat_bp.route("/transfer_intra_rs")
def transfer_intra_rs():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 12

    permissions = load_permissions(role_id, "rawat_darurat.transfer_intra_rs") or Permission(False, False, False)
    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "klinik/transfer_intra_rs/transfer_intra_rs.html",
        modul_nama="Rawat Darurat",
        modul_icon="rawat_darurat.png",
        menu_modul=menu_modul,
        permissions=permissions
    )