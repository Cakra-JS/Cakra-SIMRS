from flask import Blueprint, render_template, session, redirect, url_for
from extensions.db import get_db


class Permission:
    def __init__(
        self,
        can_view=False,
        can_add=False,
        can_edit=False,
        can_delete=False
    ):
        self.can_view = can_view
        self.can_add = can_add
        self.can_edit = can_edit
        self.can_delete = can_delete



hrd_bp = Blueprint("hrd", __name__, url_prefix="/hrd")


# ==========================
# PERMISSION HANDLER
# ==========================

def load_permissions(role_id, menu_route):
    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT
                rmm.can_view,
                rmm.can_add,
                rmm.can_edit,
                rmm.can_delete
            FROM role_menu_map rmm
            JOIN menu_mst m
                ON m.menu_id = rmm.menu_id
            WHERE rmm.role_id = %s
              AND m.route = %s
            LIMIT 1
        """, (role_id, menu_route))

        row = cur.fetchone()

        if row:
            return Permission(
                can_view=bool(row[0]),
                can_add=bool(row[1]),
                can_edit=bool(row[2]),
                can_delete=bool(row[3])
            )

        return Permission(False, False, False, False)

    finally:
        cur.close()
        conn.close()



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
# HALAMAN UTAMA Kepegawaian
# ==========================
@hrd_bp.route("/")
def hrd():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 13

    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "hrd/hrd.html",
        modul_nama="HRD",
        modul_icon="HRD.png",
        menu_modul=menu_modul
    )


# ==========================
# HALAMAN MASTER PEGAWAI
# ==========================
@hrd_bp.route("/master_pegawai")
def master_pegawai():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 13

    permissions = load_permissions(role_id, "hrd.master_pegawai") or Permission(False, False, False)
    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "hrd/master_pegawai/master_pegawai.html",
        modul_nama="Data Pegawai",
        modul_icon="hrd.png",
        menu_modul=menu_modul,
        permissions=permissions
    )



# ==========================
# HALAMAN JADWAL PEGAWAI
# ==========================
@hrd_bp.route("/jadwal_pegawai")
def jadwal_pegawai():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 13

    # Ambil seluruh hak akses termasuk can_view
    permissions = load_permissions(
        role_id,
        "hrd.jadwal_pegawai"
    )

    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "hrd/master_jadwal/master_jadwal.html",
        modul_nama="Jadwal Pegawai",
        modul_icon="hrd.png",
        menu_modul=menu_modul,
        permissions=permissions
    )

# ==========================
# HALAMAN Gaji Pegawai
# ==========================
@hrd_bp.route("/pengajuan_gaji")
def pengajuan_gaji():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 13

    # Ambil seluruh hak akses termasuk can_view
    permissions = load_permissions(
        role_id,
        "hrd.pengajuan_gaji"
    )

    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "hrd/pengajuan_gaji/pengajuan_gaji.html",
        modul_nama="Jadwal Pegawai",
        modul_icon="hrd.png",
        menu_modul=menu_modul,
        permissions=permissions
    )


# ==========================
# HALAMAN jasa Dokter
# ==========================
@hrd_bp.route("/pengajuan_jasa_dokter")
def pengajuan_jasa_dokter():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 13

    # Ambil seluruh hak akses termasuk can_view
    permissions = load_permissions(
        role_id,
        "hrd.pengajuan_jasa_dokter"
    )

    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "hrd/pengajuan_jasa_dokter/pengajuan_jasa_dokter.html",
        modul_nama="Jasa Dokter",
        modul_icon="hrd.png",
        menu_modul=menu_modul,
        permissions=permissions
    )
