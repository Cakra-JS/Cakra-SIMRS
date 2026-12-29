from flask import Blueprint, render_template, session, redirect, url_for
from extensions.db import get_db
from routes.api.casemix.kendali_biaya import ensure_kendali_biaya_schema

class Permission:
    
    def __init__(
        self,
        can_add=False,
        can_edit=False,
        can_delete=False,
        can_view=False
    ):
        self.can_add = can_add
        self.can_edit = can_edit
        self.can_delete = can_delete
        self.can_view = can_view


casemix_bp = Blueprint("casemix", __name__, url_prefix="/casemix")


# ==========================
# PERMISSION HANDLER
# ==========================
def load_permissions(role_id, menu_route):
    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT
                rmm.can_add,
                rmm.can_edit,
                rmm.can_delete,
                rmm.can_view
            FROM role_menu_map rmm
            JOIN menu_mst m ON m.menu_id = rmm.menu_id
            WHERE rmm.role_id = %s
              AND m.route = %s
        """, (role_id, menu_route))

        row = cur.fetchone()

        if row:
            return Permission(*row)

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
    ensure_kendali_biaya_schema(cur)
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
# HALAMAN Gudang Umum
# ==========================
@casemix_bp.route("/")
def casemix():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 20

    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "casemix/casemix.html",
        modul_nama="casemix",
        modul_icon="casemix.png",
        menu_modul=menu_modul
    )

# ==========================
# HALAMAN Penerimaan Barang
# ==========================
@casemix_bp.route("/casemix_daftar_pasien")
def casemix_daftar_pasien():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 19

    permissions = load_permissions(
        role_id,
        "casemix.casemix_daftar_pasien"
    )

    menu_modul = load_menu(role_id, modul_id)


    return render_template(
        "casemix/casemix_daftar_pasien/casemix_daftar_pasien.html",
        modul_nama="Inventaris",
        modul_icon="inventaris.png",
        menu_modul=menu_modul,
        permissions=permissions
    )


# ==========================
# DASHBOARD KENDALI BIAYA (BILLING VS INA-CBGS)
# ==========================
@casemix_bp.route("/kendali_biaya")
def kendali_biaya():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 19

    menu_modul = load_menu(role_id, modul_id)
    permissions = load_permissions(role_id, "casemix.kendali_biaya")
    if not permissions.can_view:
        permissions = load_permissions(role_id, "casemix.casemix_daftar_pasien")

    return render_template(
        "casemix/kendali_biaya/kendali_biaya.html",
        modul_nama="Casemix",
        modul_icon="casemix.png",
        menu_modul=menu_modul,
        permissions=permissions
    )
