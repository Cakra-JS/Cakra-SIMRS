from flask import Blueprint, render_template, session, redirect, url_for
from extensions.db import get_db

class Permission:
    def __init__(self, can_add=False, can_edit=False, can_delete=False, can_view=False):
        self.can_add = can_add
        self.can_edit = can_edit
        self.can_delete = can_delete
        self.can_view = can_view


ok_bp = Blueprint("ok", __name__, url_prefix="/ok")


# ==========================
# PERMISSION HANDLER
# ==========================
def load_permissions(role_id, menu_route):
    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT
                COALESCE(rmm.can_add, FALSE),
                COALESCE(rmm.can_edit, FALSE),
                COALESCE(rmm.can_delete, FALSE),
                COALESCE(rmm.can_view, FALSE)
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
                can_add=row[0],
                can_edit=row[1],
                can_delete=row[2],
                can_view=row[3]
            )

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
               rmm.can_add, rmm.can_edit, rmm.can_delete, rmm.can_view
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
# HALAMAN RESUME MEDIS
# ==========================
@ok_bp.route("/ok_list_pasien")
def ok_list_pasien():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 21

    permissions = load_permissions(
        role_id,
        "ok.ok_list_pasien"
    )

    menu_modul = load_menu(role_id, modul_id)

    print("DEBUG OK PERMISSION:")
    print("CAN VIEW:", permissions.can_view)
    print("CAN ADD:", permissions.can_add)
    print("CAN EDIT:", permissions.can_edit)
    print("CAN DELETE:", permissions.can_delete)

    return render_template(
        "ok/ok_list_pasien/ok_list_pasien.html",
        modul_nama="OK",
        modul_icon="ok.png",
        menu_modul=menu_modul,
        permissions=permissions
    )