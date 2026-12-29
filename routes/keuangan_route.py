from flask import Blueprint, render_template, session, redirect, url_for, current_app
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


keuangan_bp = Blueprint("keuangan", __name__, url_prefix="/keuangan")


# ==========================
# PERMISSION HANDLER
# ==========================
def load_permissions(role_id, menu_route):

    conn = None
    cur = None

    try:

        conn = get_db()
        cur = conn.cursor()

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
                can_view=row[0],
                can_add=row[1],
                can_edit=row[2],
                can_delete=row[3]
            )

        return Permission()

    except Exception:
        current_app.logger.exception(
            "Gagal mengambil permission: %s",
            menu_route
        )
        return Permission()

    finally:

        if cur:
            cur.close()

        if conn:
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

@keuangan_bp.route("/")
def keuangan():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 18

    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "keuangan/keuangan.html",
        modul_nama="keuangan",
        modul_icon="keuangan.png",
        menu_modul=menu_modul
    )




@keuangan_bp.route("/pembayaran_supplier")
def pembayaran_supplier():

    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 18

    permissions = load_permissions(
        role_id,
        "keuangan.pembayaran_supplier"
    )

    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "keuangan/pembayaran_supplier/pembayaran_supplier.html",
        modul_nama="keuangan",
        modul_icon="pembayaran_supplier.png",
        menu_modul=menu_modul,
        permissions=permissions
    )