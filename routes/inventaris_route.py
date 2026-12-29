from flask import Blueprint, render_template, session, redirect, url_for
from extensions.db import get_db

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


inventaris_bp = Blueprint("inventaris", __name__, url_prefix="/inventaris")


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
@inventaris_bp.route("/")
def inventaris():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 19

    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "inventaris/inventaris.html",
        modul_nama="Gudang Umum",
        modul_icon="inventaris.png",
        menu_modul=menu_modul
    )

# ==========================
# HALAMAN Penerimaan Barang
# ==========================
@inventaris_bp.route("/penerimaan_barang")
def penerimaan_barang():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 19

    permissions = load_permissions(
        role_id,
        "inventaris.penerimaan_barang"
    )

    menu_modul = load_menu(role_id, modul_id)

    # Default ruangan GUDANG INVENTARIS
    default_ruangan_id = 12

    return render_template(
        "inventaris/penerimaan_barang/penerimaan_barang.html",
        modul_nama="Inventaris",
        modul_icon="inventaris.png",
        menu_modul=menu_modul,
        permissions=permissions,
        default_ruangan_id=default_ruangan_id
    )
# ==========================
# HALAMAN Penerimaan barang
# ==========================
@inventaris_bp.route("/inv_master_barang")
def inv_master_barang():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 19

    permissions = load_permissions(role_id, "inventaris.inv_master_barang")
    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "inventaris/inv_master_barang/inv_master_barang.html",
        modul_nama="inventaris",
        modul_icon="inventaris.png",
        menu_modul=menu_modul,
        permissions=permissions
    )


# ==========================
# HALAMAN MUTASI BARANG
# ==========================
@inventaris_bp.route("/inv_mutasi_barang")
def inv_mutasi_barang():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 19

    # RUANGAN ASAL MUTASI
    ruangan_asal_id = 12
    ruangan_asal_nama = "Gudang Inventaris"

    permissions = load_permissions(
        role_id,
        "inventaris.inv_mutasi_barang"
    )

    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "inventaris/inv_mutasi_barang/inv_mutasi_barang.html",
        modul_nama="inventaris",
        modul_icon="inventaris.png",
        menu_modul=menu_modul,
        permissions=permissions,
        ruangan_asal_id=ruangan_asal_id,
        ruangan_asal_nama=ruangan_asal_nama
    )


# ==========================
# HALAMAN inv_pemakaian_barang_ruangan
# ==========================
@inventaris_bp.route("/inv_pemakaian_barang_ruangan")
def inv_pemakaian_barang_ruangan():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 19

    permissions = load_permissions(role_id, "inventaris.inv_pemakaian_barang_ruangan")
    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "inventaris/inv_pemakaian_barang_ruangan/inv_pemakaian_barang_ruangan.html",
        modul_nama="inventaris",
        modul_icon="inventaris.png",
        menu_modul=menu_modul,
        permissions=permissions
    )


# ==========================
# HALAMAN inv_laporan_persediaan
# ==========================
@inventaris_bp.route("/inv_laporan_persediaan")
def inv_laporan_persediaan():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 19

    permissions = load_permissions(role_id, "inventaris.inv_laporan_persediaan")
    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "inventaris/inv_laporan_persediaan/inv_laporan_persediaan.html",
        modul_nama="inventaris",
        modul_icon="inventaris.png",
        menu_modul=menu_modul,
        permissions=permissions
    )


# ==========================
# HALAMAN inv_laporan_persediaan
# ==========================
@inventaris_bp.route("/inv_laporan_kartu_stok")
def inv_laporan_kartu_stok():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 19

    permissions = load_permissions(role_id, "inventaris.inv_laporan_kartu_stok")
    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "inventaris/inv_laporan_kartu_stok/inv_laporan_kartu_stok.html",
        modul_nama="inventaris",
        modul_icon="inventaris.png",
        menu_modul=menu_modul,
        permissions=permissions
    )

# ==========================
# HALAMAN inv_laporan_persediaan
# ==========================
@inventaris_bp.route("/inv_laporan_aset")
def inv_laporan_aset():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 19

    permissions = load_permissions(role_id, "inventaris.inv_laporan_aset")
    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "inventaris/inv_laporan_aset/inv_laporan_aset.html",
        modul_nama="inventaris",
        modul_icon="inventaris.png",
        menu_modul=menu_modul,
        permissions=permissions
    )

# ==========================
# HALAMAN inv_laporan_persediaan
# ==========================
@inventaris_bp.route("/inv_kondisi_aset")
def inv_kondisi_aset():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 19

    permissions = load_permissions(role_id, "inventaris.inv_kondisi_aset")
    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "inventaris/inv_kondisi_aset/inv_kondisi_aset.html",
        modul_nama="inventaris",
        modul_icon="inventaris.png",
        menu_modul=menu_modul,
        permissions=permissions
    )