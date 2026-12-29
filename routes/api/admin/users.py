
from flask import Blueprint, jsonify, request, session
from extensions.db import get_db
import os
from flask import jsonify, current_app

users_api = Blueprint(
    "users_api",
    __name__,
    url_prefix="/api/admin/users"
)


# =====================================================
# VALIDASI SESSION
# =====================================================
def check_login():

    if "role_id" not in session:
        return jsonify({
            "success": False,
            "message": "Session login tidak ditemukan"
        }), 401

    return None


# =====================================================
# LIST ROLE
# =====================================================
@users_api.route("/roles/list", methods=["GET"])
def list_roles():

    auth = check_login()
    if auth:
        return auth

    conn = get_db()
    cur = conn.cursor()

    try:

        cur.execute("""
            SELECT
                role_id,
                role_nama,
                status
            FROM role_mst
            ORDER BY role_nama
        """)

        rows = cur.fetchall()

        data = [{
            "role_id": r[0],
            "role_nama": r[1],
            "status": r[2]
        } for r in rows]

        return jsonify({
            "success": True,
            "data": data
        })

    except Exception as e:

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()


# =====================================================
# TAMBAH ROLE
# =====================================================
@users_api.route("/roles/add", methods=["POST"])
def add_role():

    auth = check_login()
    if auth:
        return auth

    data = request.get_json(silent=True) or {}

    role_nama = (data.get("role_nama") or "").strip()
    status = data.get("status", True)

    if not role_nama:
        return jsonify({
            "success": False,
            "message": "Nama role wajib diisi"
        }), 400

    conn = get_db()
    cur = conn.cursor()

    try:

        cur.execute("""
            INSERT INTO role_mst (
                role_nama,
                status
            )
            VALUES (%s, %s)
            RETURNING role_id
        """, (role_nama, status))

        role_id = cur.fetchone()[0]

        conn.commit()

        return jsonify({
            "success": True,
            "message": "Role berhasil ditambahkan",
            "role_id": role_id
        })

    except Exception as e:

        conn.rollback()

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()


# =====================================================
# EDIT ROLE
# =====================================================
@users_api.route("/roles/edit", methods=["POST"])
def edit_role():

    auth = check_login()
    if auth:
        return auth

    data = request.get_json(silent=True) or {}

    role_id = data.get("role_id")
    role_nama = (data.get("role_nama") or "").strip()
    status = data.get("status", True)

    if not role_id or not role_nama:
        return jsonify({
            "success": False,
            "message": "Role ID dan nama role wajib diisi"
        }), 400

    conn = get_db()
    cur = conn.cursor()

    try:

        cur.execute("""
            UPDATE role_mst
            SET
                role_nama = %s,
                status = %s
            WHERE role_id = %s
            RETURNING role_id
        """, (role_nama, status, role_id))

        if not cur.fetchone():

            conn.rollback()

            return jsonify({
                "success": False,
                "message": "Role tidak ditemukan"
            }), 404

        conn.commit()

        return jsonify({
            "success": True,
            "message": "Role berhasil diperbarui"
        })

    except Exception as e:

        conn.rollback()

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()


# =====================================================
# HAPUS ROLE
# =====================================================
@users_api.route("/roles/delete/<int:role_id>", methods=["POST"])
def delete_role(role_id):

    auth = check_login()
    if auth:
        return auth

    conn = get_db()
    cur = conn.cursor()

    try:

        # Cek apakah role masih digunakan user
        cur.execute("""
            SELECT COUNT(*)
            FROM users_mst
            WHERE role_id = %s
        """, (role_id,))

        jumlah_user = cur.fetchone()[0]

        if jumlah_user > 0:

            return jsonify({
                "success": False,
                "message": (
                    f"Role masih digunakan oleh "
                    f"{jumlah_user} user"
                )
            }), 400

        # Hapus mapping klinik
        cur.execute("""
            DELETE FROM role_klinik_map
            WHERE role_id = %s
        """, (role_id,))

        # Hapus mapping menu
        cur.execute("""
            DELETE FROM role_menu_map
            WHERE role_id = %s
        """, (role_id,))

        # Hapus mapping modul
        cur.execute("""
            DELETE FROM role_modul_map
            WHERE role_id = %s
        """, (role_id,))

        # Hapus role
        cur.execute("""
            DELETE FROM role_mst
            WHERE role_id = %s
        """, (role_id,))

        if cur.rowcount == 0:

            conn.rollback()

            return jsonify({
                "success": False,
                "message": "Role tidak ditemukan"
            }), 404

        conn.commit()

        return jsonify({
            "success": True,
            "message": "Role berhasil dihapus"
        })

    except Exception as e:

        conn.rollback()

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()


# =====================================================
# LIST MASTER MODUL
# =====================================================
@users_api.route("/modules", methods=["GET"])
def list_modules():

    auth = check_login()
    if auth:
        return auth

    conn = get_db()
    cur = conn.cursor()

    try:

        cur.execute("""
            SELECT
                modul_id,
                modul_nama
            FROM modul_mst
            ORDER BY modul_nama
        """)

        rows = cur.fetchall()

        data = [{
            "modul_id": r[0],
            "modul_nama": r[1]
        } for r in rows]

        return jsonify({
            "success": True,
            "data": data
        })

    except Exception as e:

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()


# =====================================================
# LIST MENU BERDASARKAN MODUL
# =====================================================
@users_api.route("/menus/<int:modul_id>", methods=["GET"])
def list_menus(modul_id):

    auth = check_login()
    if auth:
        return auth

    conn = get_db()
    cur = conn.cursor()

    try:

        cur.execute("""
            SELECT
                menu_id,
                menu_nama,
                modul_id,
                route,
                COALESCE(menu_group, 'Tanpa Grup'),
                urut
            FROM menu_mst
            WHERE modul_id = %s
            ORDER BY urut, menu_nama
        """, (modul_id,))

        rows = cur.fetchall()

        data = [{
            "menu_id": r[0],
            "menu_nama": r[1],
            "modul_id": r[2],
            "route": r[3],
            "menu_group": r[4],
            "urut": r[5]
        } for r in rows]

        return jsonify({
            "success": True,
            "data": data
        })

    except Exception as e:

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()


# =====================================================
# LIST RUANGAN / KLINIK
# =====================================================
@users_api.route("/clinics", methods=["GET"])
def list_clinics():

    auth = check_login()
    if auth:
        return auth

    conn = get_db()
    cur = conn.cursor()

    try:

        cur.execute("""
            SELECT
                ruangan_id,
                ruangan_nama
            FROM ruangan_mst
            WHERE status = TRUE
            ORDER BY ruangan_nama
        """)

        rows = cur.fetchall()

        data = [{
            "ruangan_id": r[0],
            "ruangan_nama": r[1]
        } for r in rows]

        return jsonify({
            "success": True,
            "data": data
        })

    except Exception as e:

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()


# =====================================================
# GET DETAIL HAK AKSES ROLE
# =====================================================
@users_api.route("/roles/access/<int:role_id>", methods=["GET"])
def get_role_access(role_id):

    auth = check_login()
    if auth:
        return auth

    conn = get_db()
    cur = conn.cursor()

    try:

        # Validasi role
        cur.execute("""
            SELECT role_id, role_nama, status
            FROM role_mst
            WHERE role_id = %s
        """, (role_id,))

        role = cur.fetchone()

        if not role:
            return jsonify({
                "success": False,
                "message": "Role tidak ditemukan"
            }), 404

        # Mapping modul
        cur.execute("""
            SELECT modul_id
            FROM role_modul_map
            WHERE role_id = %s
        """, (role_id,))

        modul_ids = [
            r[0] for r in cur.fetchall()
        ]

        # Mapping menu + CRUD + BANK DARAH
        cur.execute("""
            SELECT
                menu_id,
                can_view,
                can_add,
                can_edit,
                can_delete,
                can_plan,
                can_verify,
                can_crossmatch,
                can_distribute,
                can_receive
            FROM role_menu_map
            WHERE role_id = %s
        """, (role_id,))

        menu_access = [{
            "menu_id": r[0],
            "can_view": r[1],
            "can_add": r[2],
            "can_edit": r[3],
            "can_delete": r[4],
            "can_plan": r[5],
            "can_verify": r[6],
            "can_crossmatch": r[7],
            "can_distribute": r[8],
            "can_receive": r[9]
        } for r in cur.fetchall()]

        # Mapping klinik / ruangan
        cur.execute("""
            SELECT ruangan_id
            FROM role_klinik_map
            WHERE role_id = %s
        """, (role_id,))

        ruangan_ids = [
            r[0] for r in cur.fetchall()
        ]

        return jsonify({
            "success": True,
            "role": {
                "role_id": role[0],
                "role_nama": role[1],
                "status": role[2]
            },
            "modul_ids": modul_ids,
            "menu_access": menu_access,
            "ruangan_ids": ruangan_ids
        })

    except Exception as e:

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()




# =====================================================
# SIMPAN HAK AKSES ROLE
# =====================================================
@users_api.route("/roles/access/save", methods=["POST"])
def save_role_access():

    auth = check_login()
    if auth:
        return auth

    data = request.get_json(silent=True) or {}

    role_id = data.get("role_id")
    modul_ids = data.get("modul_ids", [])
    menu_access = data.get("menu_access", [])
    ruangan_ids = data.get("ruangan_ids", [])

    if not role_id:
        return jsonify({
            "success": False,
            "message": "Role ID wajib diisi"
        }), 400

    if (
        not isinstance(modul_ids, list)
        or not isinstance(menu_access, list)
        or not isinstance(ruangan_ids, list)
    ):
        return jsonify({
            "success": False,
            "message": "Format mapping hak akses tidak valid"
        }), 400

    conn = get_db()
    cur = conn.cursor()

    try:

        # =================================================
        # VALIDASI ROLE
        # =================================================
        cur.execute("""
            SELECT role_id
            FROM role_mst
            WHERE role_id = %s
        """, (role_id,))

        if not cur.fetchone():
            return jsonify({
                "success": False,
                "message": "Role tidak ditemukan"
            }), 404

        # =================================================
        # HAPUS MAPPING MODUL LAMA
        # =================================================
        cur.execute("""
            DELETE FROM role_modul_map
            WHERE role_id = %s
        """, (role_id,))

        # =================================================
        # HAPUS MAPPING RUANGAN LAMA
        # =================================================
        cur.execute("""
            DELETE FROM role_klinik_map
            WHERE role_id = %s
        """, (role_id,))

        # =================================================
        # SIMPAN MAPPING MODUL
        # =================================================
        for modul_id in set(modul_ids):

            if not modul_id:
                continue

            cur.execute("""
                INSERT INTO role_modul_map (
                    role_id,
                    modul_id
                )
                VALUES (%s, %s)
            """, (role_id, modul_id))

        # =================================================
        # SIAPKAN MAPPING MENU UNIK
        # =================================================
        menu_access_unik = {}

        for item in menu_access:

            if not isinstance(item, dict):
                continue

            menu_id = item.get("menu_id")

            if not menu_id:
                continue

            menu_access_unik[int(menu_id)] = item

        # =================================================
        # SIMPAN MAPPING MENU + PERMISSION BANK DARAH
        # UPDATE JIKA SUDAH ADA
        # INSERT JIKA BELUM ADA
        # =================================================
        jumlah_menu_disimpan = 0
        jumlah_menu_dihapus = 0

        for menu_id, item in menu_access_unik.items():

            # Hak akses CRUD
            can_view = bool(item.get("can_view", False))
            can_add = bool(item.get("can_add", False))
            can_edit = bool(item.get("can_edit", False))
            can_delete = bool(item.get("can_delete", False))

            # Hak akses khusus Bank Darah
            can_plan = bool(item.get("can_plan", False))
            can_verify = bool(item.get("can_verify", False))
            can_crossmatch = bool(item.get("can_crossmatch", False))
            can_distribute = bool(item.get("can_distribute", False))
            can_receive = bool(item.get("can_receive", False))

            # =================================================
            # JIKA SEMUA HAK AKSES TIDAK DICENTANG
            # HAPUS MAPPING MENU TERSEBUT
            # =================================================
            if not any([
                can_view,
                can_add,
                can_edit,
                can_delete,
                can_plan,
                can_verify,
                can_crossmatch,
                can_distribute,
                can_receive
            ]):

                cur.execute("""
                    DELETE FROM role_menu_map
                    WHERE role_id = %s
                      AND menu_id = %s
                """, (role_id, menu_id))

                jumlah_menu_dihapus += cur.rowcount

                continue

            # =================================================
            # INSERT / UPDATE MAPPING MENU
            # =================================================
            cur.execute("""
                INSERT INTO role_menu_map (
                    role_id,
                    menu_id,
                    can_view,
                    can_add,
                    can_edit,
                    can_delete,
                    can_plan,
                    can_verify,
                    can_crossmatch,
                    can_distribute,
                    can_receive
                )
                VALUES (
                    %s, %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s
                )
                ON CONFLICT (role_id, menu_id)
                DO UPDATE SET
                    can_view = EXCLUDED.can_view,
                    can_add = EXCLUDED.can_add,
                    can_edit = EXCLUDED.can_edit,
                    can_delete = EXCLUDED.can_delete,
                    can_plan = EXCLUDED.can_plan,
                    can_verify = EXCLUDED.can_verify,
                    can_crossmatch = EXCLUDED.can_crossmatch,
                    can_distribute = EXCLUDED.can_distribute,
                    can_receive = EXCLUDED.can_receive
            """, (
                role_id,
                menu_id,
                can_view,
                can_add,
                can_edit,
                can_delete,
                can_plan,
                can_verify,
                can_crossmatch,
                can_distribute,
                can_receive
            ))

            jumlah_menu_disimpan += 1

        # =================================================
        # SIMPAN MAPPING RUANGAN
        # =================================================
        for ruangan_id in set(ruangan_ids):

            if not ruangan_id:
                continue

            cur.execute("""
                INSERT INTO role_klinik_map (
                    role_id,
                    ruangan_id
                )
                VALUES (%s, %s)
            """, (role_id, ruangan_id))

        # =================================================
        # COMMIT
        # =================================================
        conn.commit()

        return jsonify({
            "success": True,
            "message": "Hak akses berhasil disimpan",
            "jumlah_menu_disimpan": jumlah_menu_disimpan,
            "jumlah_menu_dihapus": jumlah_menu_dihapus
        })

    except Exception as e:

        conn.rollback()

        current_app.logger.exception(
            "Gagal menyimpan hak akses role"
        )

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()





# =====================================================
# MASTER MODUL - LIST LENGKAP
# =====================================================
@users_api.route("/modules/master", methods=["GET"])
def list_master_modules():

    auth = check_login()
    if auth:
        return auth

    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT
                modul_id,
                modul_nama,
                icon,
                modul_group_id
            FROM modul_mst
            ORDER BY modul_nama
        """)

        rows = cur.fetchall()

        data = [{
            "modul_id": r[0],
            "modul_nama": r[1],
            "icon": r[2],
            "modul_group_id": r[3]
        } for r in rows]

        return jsonify({
            "success": True,
            "data": data
        })

    except Exception as e:
        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()


# =====================================================
# MASTER MODUL - TAMBAH
# =====================================================
@users_api.route("/modules/add", methods=["POST"])
def add_master_module():

    auth = check_login()
    if auth:
        return auth

    data = request.get_json(silent=True) or {}

    modul_nama = (data.get("modul_nama") or "").strip()
    icon = (data.get("icon") or "").strip() or None
    modul_group_id = data.get("modul_group_id")

    if not modul_nama:
        return jsonify({
            "success": False,
            "message": "Nama modul wajib diisi"
        }), 400

    try:
        modul_group_id = (
            int(modul_group_id)
            if modul_group_id not in (None, "")
            else None
        )
    except (TypeError, ValueError):
        return jsonify({
            "success": False,
            "message": "Modul Group ID harus berupa angka"
        }), 400

    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT 1
            FROM modul_mst
            WHERE LOWER(TRIM(modul_nama)) = LOWER(TRIM(%s))
        """, (modul_nama,))

        if cur.fetchone():
            return jsonify({
                "success": False,
                "message": "Nama modul sudah digunakan"
            }), 400

        cur.execute("""
            INSERT INTO modul_mst (
                modul_nama,
                icon,
                modul_group_id
            )
            VALUES (%s, %s, %s)
            RETURNING modul_id
        """, (modul_nama, icon, modul_group_id))

        modul_id = cur.fetchone()[0]
        conn.commit()

        return jsonify({
            "success": True,
            "message": "Modul berhasil ditambahkan",
            "modul_id": modul_id
        })

    except Exception as e:
        conn.rollback()
        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()


# =====================================================
# MASTER MODUL - EDIT
# =====================================================
@users_api.route("/modules/edit", methods=["POST"])
def edit_master_module():

    auth = check_login()
    if auth:
        return auth

    data = request.get_json(silent=True) or {}

    modul_id = data.get("modul_id")
    modul_nama = (data.get("modul_nama") or "").strip()
    icon = (data.get("icon") or "").strip() or None
    modul_group_id = data.get("modul_group_id")

    if not modul_id or not modul_nama:
        return jsonify({
            "success": False,
            "message": "Modul ID dan nama modul wajib diisi"
        }), 400

    try:
        modul_id = int(modul_id)
        modul_group_id = (
            int(modul_group_id)
            if modul_group_id not in (None, "")
            else None
        )
    except (TypeError, ValueError):
        return jsonify({
            "success": False,
            "message": "ID modul dan Modul Group ID harus berupa angka"
        }), 400

    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT 1
            FROM modul_mst
            WHERE LOWER(TRIM(modul_nama)) = LOWER(TRIM(%s))
              AND modul_id <> %s
        """, (modul_nama, modul_id))

        if cur.fetchone():
            return jsonify({
                "success": False,
                "message": "Nama modul sudah digunakan"
            }), 400

        cur.execute("""
            UPDATE modul_mst
            SET
                modul_nama = %s,
                icon = %s,
                modul_group_id = %s
            WHERE modul_id = %s
            RETURNING modul_id
        """, (modul_nama, icon, modul_group_id, modul_id))

        if not cur.fetchone():
            conn.rollback()
            return jsonify({
                "success": False,
                "message": "Modul tidak ditemukan"
            }), 404

        conn.commit()

        return jsonify({
            "success": True,
            "message": "Modul berhasil diperbarui"
        })

    except Exception as e:
        conn.rollback()
        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()


# =====================================================
# MASTER MODUL - HAPUS
# =====================================================
@users_api.route("/modules/delete/<int:modul_id>", methods=["POST"])
def delete_master_module(modul_id):

    auth = check_login()
    if auth:
        return auth

    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT COUNT(*)
            FROM menu_mst
            WHERE modul_id = %s
        """, (modul_id,))
        jumlah_menu = cur.fetchone()[0]

        if jumlah_menu > 0:
            return jsonify({
                "success": False,
                "message": (
                    f"Modul tidak dapat dihapus karena masih memiliki "
                    f"{jumlah_menu} menu. Hapus atau pindahkan menu terlebih dahulu."
                )
            }), 400

        cur.execute("""
            SELECT COUNT(*)
            FROM role_modul_map
            WHERE modul_id = %s
        """, (modul_id,))
        jumlah_mapping = cur.fetchone()[0]

        if jumlah_mapping > 0:
            return jsonify({
                "success": False,
                "message": (
                    f"Modul masih digunakan oleh {jumlah_mapping} mapping role. "
                    "Lepaskan hak akses modul dari role terlebih dahulu."
                )
            }), 400

        cur.execute("""
            DELETE FROM modul_mst
            WHERE modul_id = %s
        """, (modul_id,))

        if cur.rowcount == 0:
            conn.rollback()
            return jsonify({
                "success": False,
                "message": "Modul tidak ditemukan"
            }), 404

        conn.commit()

        return jsonify({
            "success": True,
            "message": "Modul berhasil dihapus"
        })

    except Exception as e:
        conn.rollback()
        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()


# =====================================================
# MASTER MENU - LIST SEMUA MENU
# =====================================================
@users_api.route("/menus/master", methods=["GET"])
def list_master_menus():

    auth = check_login()
    if auth:
        return auth

    modul_id = request.args.get("modul_id", type=int)

    conn = get_db()
    cur = conn.cursor()

    try:
        if modul_id:
            cur.execute("""
                SELECT
                    m.menu_id,
                    m.menu_nama,
                    m.modul_id,
                    mo.modul_nama,
                    m.route,
                    m.icon,
                    m.menu_group,
                    m.urut
                FROM menu_mst m
                LEFT JOIN modul_mst mo
                    ON mo.modul_id = m.modul_id
                WHERE m.modul_id = %s
                ORDER BY m.urut NULLS LAST, m.menu_nama
            """, (modul_id,))
        else:
            cur.execute("""
                SELECT
                    m.menu_id,
                    m.menu_nama,
                    m.modul_id,
                    mo.modul_nama,
                    m.route,
                    m.icon,
                    m.menu_group,
                    m.urut
                FROM menu_mst m
                LEFT JOIN modul_mst mo
                    ON mo.modul_id = m.modul_id
                ORDER BY mo.modul_nama, m.urut NULLS LAST, m.menu_nama
            """)

        rows = cur.fetchall()

        data = [{
            "menu_id": r[0],
            "menu_nama": r[1],
            "modul_id": r[2],
            "modul_nama": r[3],
            "route": r[4],
            "icon": r[5],
            "menu_group": r[6],
            "urut": r[7]
        } for r in rows]

        return jsonify({
            "success": True,
            "data": data
        })

    except Exception as e:
        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()


# =====================================================
# MASTER MENU - TAMBAH
# =====================================================
@users_api.route("/menus/add", methods=["POST"])
def add_master_menu():

    auth = check_login()
    if auth:
        return auth

    data = request.get_json(silent=True) or {}

    modul_id = data.get("modul_id")
    menu_nama = (data.get("menu_nama") or "").strip()
    route = (data.get("route") or "").strip() or None
    icon = (data.get("icon") or "").strip() or None
    menu_group = (data.get("menu_group") or "").strip() or None
    urut = data.get("urut")

    if not modul_id or not menu_nama:
        return jsonify({
            "success": False,
            "message": "Modul dan nama menu wajib diisi"
        }), 400

    try:
        modul_id = int(modul_id)
        urut = int(urut) if urut not in (None, "") else 0
    except (TypeError, ValueError):
        return jsonify({
            "success": False,
            "message": "Modul ID dan urutan harus berupa angka"
        }), 400

    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT 1
            FROM modul_mst
            WHERE modul_id = %s
        """, (modul_id,))

        if not cur.fetchone():
            return jsonify({
                "success": False,
                "message": "Modul yang dipilih tidak ditemukan"
            }), 404

        cur.execute("""
            SELECT 1
            FROM menu_mst
            WHERE modul_id = %s
              AND LOWER(TRIM(menu_nama)) = LOWER(TRIM(%s))
        """, (modul_id, menu_nama))

        if cur.fetchone():
            return jsonify({
                "success": False,
                "message": "Nama menu sudah ada pada modul tersebut"
            }), 400

        cur.execute("""
            INSERT INTO menu_mst (
                modul_id,
                menu_nama,
                route,
                icon,
                menu_group,
                urut
            )
            VALUES (%s, %s, %s, %s, %s, %s)
            RETURNING menu_id
        """, (
            modul_id,
            menu_nama,
            route,
            icon,
            menu_group,
            urut
        ))

        menu_id = cur.fetchone()[0]
        conn.commit()

        return jsonify({
            "success": True,
            "message": "Menu berhasil ditambahkan",
            "menu_id": menu_id
        })

    except Exception as e:
        conn.rollback()
        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()


# =====================================================
# MASTER MENU - EDIT
# =====================================================
@users_api.route("/menus/edit", methods=["POST"])
def edit_master_menu():

    auth = check_login()
    if auth:
        return auth

    data = request.get_json(silent=True) or {}

    menu_id = data.get("menu_id")
    modul_id = data.get("modul_id")
    menu_nama = (data.get("menu_nama") or "").strip()
    route = (data.get("route") or "").strip() or None
    icon = (data.get("icon") or "").strip() or None
    menu_group = (data.get("menu_group") or "").strip() or None
    urut = data.get("urut")

    if not menu_id or not modul_id or not menu_nama:
        return jsonify({
            "success": False,
            "message": "Menu ID, modul, dan nama menu wajib diisi"
        }), 400

    try:
        menu_id = int(menu_id)
        modul_id = int(modul_id)
        urut = int(urut) if urut not in (None, "") else 0
    except (TypeError, ValueError):
        return jsonify({
            "success": False,
            "message": "ID dan urutan harus berupa angka"
        }), 400

    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT 1
            FROM modul_mst
            WHERE modul_id = %s
        """, (modul_id,))

        if not cur.fetchone():
            return jsonify({
                "success": False,
                "message": "Modul yang dipilih tidak ditemukan"
            }), 404

        cur.execute("""
            SELECT 1
            FROM menu_mst
            WHERE modul_id = %s
              AND LOWER(TRIM(menu_nama)) = LOWER(TRIM(%s))
              AND menu_id <> %s
        """, (modul_id, menu_nama, menu_id))

        if cur.fetchone():
            return jsonify({
                "success": False,
                "message": "Nama menu sudah ada pada modul tersebut"
            }), 400

        cur.execute("""
            UPDATE menu_mst
            SET
                modul_id = %s,
                menu_nama = %s,
                route = %s,
                icon = %s,
                menu_group = %s,
                urut = %s
            WHERE menu_id = %s
            RETURNING menu_id
        """, (
            modul_id,
            menu_nama,
            route,
            icon,
            menu_group,
            urut,
            menu_id
        ))

        if not cur.fetchone():
            conn.rollback()
            return jsonify({
                "success": False,
                "message": "Menu tidak ditemukan"
            }), 404

        conn.commit()

        return jsonify({
            "success": True,
            "message": "Menu berhasil diperbarui"
        })

    except Exception as e:
        conn.rollback()
        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()


# =====================================================
# MASTER MENU - HAPUS
# =====================================================
@users_api.route("/menus/delete/<int:menu_id>", methods=["POST"])
def delete_master_menu(menu_id):

    auth = check_login()
    if auth:
        return auth

    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT COUNT(*)
            FROM role_menu_map
            WHERE menu_id = %s
        """, (menu_id,))

        jumlah_mapping = cur.fetchone()[0]

        if jumlah_mapping > 0:
            return jsonify({
                "success": False,
                "message": (
                    f"Menu masih digunakan oleh {jumlah_mapping} mapping role. "
                    "Hapus mapping hak akses menu dari role terlebih dahulu."
                )
            }), 400

        cur.execute("""
            DELETE FROM menu_mst
            WHERE menu_id = %s
        """, (menu_id,))

        if cur.rowcount == 0:
            conn.rollback()
            return jsonify({
                "success": False,
                "message": "Menu tidak ditemukan"
            }), 404

        conn.commit()

        return jsonify({
            "success": True,
            "message": "Menu berhasil dihapus"
        })

    except Exception as e:
        conn.rollback()
        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()

@users_api.route("/icons/list", methods=["GET"])
def list_menu_icons():
    try:
        icon_folder = os.path.join(
            current_app.static_folder,
            "icons"
        )

        if not os.path.isdir(icon_folder):
            return jsonify({
                "success": False,
                "message": "Folder static/icons tidak ditemukan",
                "data": []
            }), 404

        allowed_extensions = (".png", ".jpg", ".jpeg", ".webp", ".svg")

        icons = []

        for filename in sorted(os.listdir(icon_folder)):
            file_path = os.path.join(icon_folder, filename)

            if (
                os.path.isfile(file_path)
                and filename.lower().endswith(allowed_extensions)
            ):
                icons.append({
                    "name": filename,
                    "url": f"/static/icons/{filename}",
                    "value": f"/{filename}"
                })

        return jsonify({
            "success": True,
            "data": icons
        })

    except Exception as e:
        return jsonify({
            "success": False,
            "message": str(e),
            "data": []
        }), 500

@users_api.route("/module-groups", methods=["GET"])
def get_module_groups():
    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT
                modul_group_id,
                modul_group_nama
            FROM modul_group_mst
            ORDER BY modul_group_id ASC
        """)

        rows = cur.fetchall()

        data = [
            {
                "modul_group_id": row[0],
                "modul_group_nama": row[1]
            }
            for row in rows
        ]

        return jsonify({
            "success": True,
            "data": data
        }), 200

    except Exception as e:
        conn.rollback()
        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()