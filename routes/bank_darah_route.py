from flask import Blueprint, render_template, session, redirect, url_for
from extensions.db import get_db

class Permission:

    def __init__(
        self,
        can_add=False,
        can_edit=False,
        can_delete=False,
        can_view=False,
        can_plan=False,
        can_verify=False,
        can_crossmatch=False,
        can_distribute=False,
        can_receive=False
    ):
        self.can_add = can_add
        self.can_edit = can_edit
        self.can_delete = can_delete
        self.can_view = can_view

        # Permission khusus Bank Darah
        self.can_plan = can_plan
        self.can_verify = can_verify
        self.can_crossmatch = can_crossmatch
        self.can_distribute = can_distribute
        self.can_receive = can_receive


bank_darah_bp = Blueprint("bank_darah", __name__, url_prefix="/bank_darah")


# ==========================
# PERMISSION HANDLER
# ==========================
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
                rmm.can_view,
                rmm.can_plan,
                rmm.can_verify,
                rmm.can_crossmatch,
                rmm.can_distribute,
                rmm.can_receive
            FROM role_menu_map rmm
            JOIN menu_mst m ON m.menu_id = rmm.menu_id
            WHERE rmm.role_id = %s
              AND m.route = %s
        """, (role_id, menu_route))

        row = cur.fetchone()

        if row:
            return Permission(*row)

        return Permission()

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
# HALAMAN Bank Darah
# ==========================
@bank_darah_bp.route("/")
def bank_darah():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 22

    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "bank_darah/bank_darah.html",
        modul_nama="Bank Darah",
        modul_icon="bank_darah.png",
        menu_modul=menu_modul
    )

# ==========================
# HALAMAN Penerimaan Barang
# ==========================
@bank_darah_bp.route("/bd_penerimaan_darah")
def bd_penerimaan_darah():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 22

    permissions = load_permissions(
        role_id,
        "bank_darah.bd_penerimaan_darah"
    )

    menu_modul = load_menu(role_id, modul_id)

    # Default ruangan GUDANG INVENTARIS
    default_ruangan_id = 18

    return render_template(
        "bank_darah/bd_penerimaan_darah/bd_penerimaan_darah.html",
        modul_nama="Bank Darah",
        modul_icon="bd_penerimaan_darah.png",
        menu_modul=menu_modul,
        permissions=permissions,
        default_ruangan_id=default_ruangan_id
    )


@bank_darah_bp.route("/bd_permintaan_darah")
def bd_permintaan_darah():

    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 22

    permissions = load_permissions(
        role_id,
        "bank_darah.bd_permintaan_darah"
    )

    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "bank_darah/bd_permintaan_darah/bd_permintaan_darah.html",
        modul_nama="Bank Darah",
        modul_icon="bd_permintaan_darah.png",
        menu_modul=menu_modul,
        permissions=permissions
    )