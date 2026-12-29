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


akuntansi_bp = Blueprint("akuntansi", __name__, url_prefix="/akuntansi")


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


# ==========================
# HALAMAN Apotek
# ==========================
@akuntansi_bp.route("/")
def akuntansi():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 10

    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "akuntansi/akuntansi.html",
        modul_nama="akuntansi",
        modul_icon="akuntansi.png",
        menu_modul=menu_modul
    )

# ==========================
# HALAMAN DAFTAR PASIEN
# ==========================
@akuntansi_bp.route("/informasi_jurnal")
def informasi_jurnal():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 10

    permissions = load_permissions(role_id, "akuntansi.informasi_jurnal") or Permission(False, False, False)
    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "akuntansi/informasi_jurnal/informasi_jurnal.html",
        modul_nama="akuntansi",
        modul_icon="jurnal.png",
        menu_modul=menu_modul,
        permissions=permissions
    )

# ==========================
# HALAMAN DAFTAR PASIEN
# ==========================
@akuntansi_bp.route("/mapping_jurnal")
def mapping_jurnal():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 10

    permissions = load_permissions(role_id, "akuntansi.mapping_jurnal") or Permission(False, False, False)
    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "akuntansi/mapping_jurnal/mapping_jurnal.html",
        modul_nama="akuntansi",
        modul_icon="jurnal.png",
        menu_modul=menu_modul,
        permissions=permissions
    )


@akuntansi_bp.route("/buku_besar")
def buku_besar():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 10

    permissions = load_permissions(role_id, "akuntansi.buku_besar") or Permission(False, False, False)
    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "akuntansi/buku_besar/buku_besar.html",
        modul_nama="akuntansi",
        modul_icon="buku_besar.png",
        menu_modul=menu_modul,
        permissions=permissions
    )



@akuntansi_bp.route("/neraca_saldo")
def neraca_saldo():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 10

    permissions = load_permissions(role_id, "akuntansi.neraca_saldo") or Permission(False, False, False)
    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "akuntansi/neraca_saldo/neraca_saldo.html",
        modul_nama="akuntansi",
        modul_icon="neraca_saldo.png",
        menu_modul=menu_modul,
        permissions=permissions
    )



@akuntansi_bp.route("/laba_rugi")
def laba_rugi():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 10

    permissions = load_permissions(role_id, "akuntansi.laba_rugi") or Permission(False, False, False)
    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "akuntansi/laba_rugi/laba_rugi.html",
        modul_nama="akuntansi",
        modul_icon="laba_rugi.png",
        menu_modul=menu_modul,
        permissions=permissions
    )


# ==========================
# HALAMAN NERACA
# ==========================

@akuntansi_bp.route("/neraca")
def neraca():

    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 10

    permissions = load_permissions(
        role_id,
        "akuntansi.neraca"
    )

    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "akuntansi/neraca/neraca.html",
        modul_nama="akuntansi",
        modul_icon="neraca.png",
        menu_modul=menu_modul,
        permissions=permissions
    )

# ==========================
# HALAMAN ARUS KAS
# ==========================

@akuntansi_bp.route("/arus_kas")
def arus_kas():

    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 10

    permissions = load_permissions(
        role_id,
        "akuntansi.arus_kas"
    )

    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "akuntansi/arus_kas/arus_kas.html",
        modul_nama="akuntansi",
        modul_icon="arus_kas.png",
        menu_modul=menu_modul,
        permissions=permissions
    )


@akuntansi_bp.route("/perubahan_ekuitas")
def perubahan_ekuitas():

    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 10

    permissions = load_permissions(
        role_id,
        "akuntansi.perubahan_ekuitas"
    )

    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "akuntansi/perubahan_ekuitas/perubahan_ekuitas.html",
        modul_nama="akuntansi",
        modul_icon="arus_kas.png",
        menu_modul=menu_modul,
        permissions=permissions
    )

# ==========================
# HALAMAN CATATAN ATAS LAPORAN KEUANGAN (CALK)
# ==========================

@akuntansi_bp.route("/calk")
def calk():

    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 10

    permissions = load_permissions(
        role_id,
        "akuntansi.calk"
    )

    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "akuntansi/calk/calk.html",
        modul_nama="akuntansi",
        modul_icon="calk.png",
        menu_modul=menu_modul,
        permissions=permissions
    )


@akuntansi_bp.route("/master_coa")
def master_coa():

    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 10

    permissions = load_permissions(
        role_id,
        "akuntansi.master_coa"
    )

    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "akuntansi/master_coa/master_coa.html",
        modul_nama="akuntansi",
        modul_icon="master_coa.png",
        menu_modul=menu_modul,
        permissions=permissions
    )