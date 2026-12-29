
# ============================================================
# API MASTER COA
# File: api/akuntansi/master_coa_api.py
# ============================================================

from flask import Blueprint, request, jsonify, session
from extensions.db import get_db
from psycopg2.extras import RealDictCursor


master_coa_api_bp = Blueprint(
    "master_coa_api",
    __name__,
    url_prefix="/api/akuntansi/master-coa"
)


# ============================================================
# HELPER UMUM
# ============================================================

def get_user_identity():
    """
    Mengambil identitas user dari session.
    """

    return (
        session.get("username")
        or session.get("users_id")
        or session.get("user_id")
        or "SYSTEM"
    )


def json_error(message, status_code=400):
    return jsonify({
        "success": False,
        "message": message
    }), status_code


def permission_denied(message):
    return jsonify({
        "success": False,
        "message": message
    }), 403


# ============================================================
# HELPER PERMISSION MASTER COA
# ============================================================

def cek_permission_coa(cursor, permission):
    """
    Pemeriksaan hak akses Master COA.

    Tabel:
        role_menu_map
        menu_mst

    Route:
        akuntansi.master_coa

    Permission:
        can_view
        can_add
        can_edit
        can_delete
    """

    role_id = session.get("role_id")

    if not role_id:
        return False, "Sesi login tidak ditemukan."

    allowed_permissions = (
        "can_view",
        "can_add",
        "can_edit",
        "can_delete"
    )

    if permission not in allowed_permissions:
        return False, "Permission tidak valid."

    # Nama kolom hanya berasal dari whitelist di atas.
    cursor.execute(f"""
        SELECT
            COALESCE(rmm.{permission}, FALSE) AS allowed
        FROM role_menu_map rmm
        INNER JOIN menu_mst mm
            ON mm.menu_id = rmm.menu_id
        WHERE rmm.role_id = %s
          AND mm.route = %s
        LIMIT 1
    """, (
        role_id,
        "akuntansi.master_coa"
    ))

    result = cursor.fetchone()

    if not result:
        return False, "Menu Master COA belum diberikan kepada role Anda."

    if not result["allowed"]:
        return False, "Anda tidak memiliki hak akses untuk tindakan ini."

    return True, None


# ============================================================
# FORMAT DATA COA
# ============================================================

def format_coa(row):
    return {
        "jurnal_coa_id": row["jurnal_coa_id"],
        "jurnal_coa_code": row["jurnal_coa_code"],
        "jurnal_coa_nama": row["jurnal_coa_nama"],
        "parent_id": row["parent_id"],
        "level": row["level"],
        "normal_balance": row["normal_balance"],
        "status": row["status"],
        "created_at": (
            row["created_at"].isoformat()
            if row["created_at"] else None
        ),
        "created_by": row["created_by"],
        "updated_at": (
            row["updated_at"].isoformat()
            if row["updated_at"] else None
        ),
        "updated_by": row["updated_by"]
    }


# ============================================================
# VALIDASI INPUT COA
# ============================================================

def validate_coa_input(data):

    kode = str(
        data.get("jurnal_coa_code") or ""
    ).strip()

    nama = str(
        data.get("jurnal_coa_nama") or ""
    ).strip()

    normal_balance = str(
        data.get("normal_balance") or ""
    ).strip().upper()

    if not kode:
        raise ValueError("Kode COA wajib diisi.")

    if not nama:
        raise ValueError("Nama COA wajib diisi.")

    if normal_balance not in ("D", "K"):
        raise ValueError(
            "Normal balance harus D (Debit) atau K (Kredit)."
        )

    parent_id = data.get("parent_id")

    if parent_id in ("", None, 0, "0"):
        parent_id = None
    else:
        try:
            parent_id = int(parent_id)
        except (TypeError, ValueError):
            raise ValueError("Parent COA tidak valid.")

    status_value = data.get("status", True)

    if isinstance(status_value, bool):
        status = status_value
    else:
        status = str(status_value).lower() in (
            "true",
            "1",
            "yes",
            "on"
        )

    return {
        "jurnal_coa_code": kode,
        "jurnal_coa_nama": nama,
        "parent_id": parent_id,
        "normal_balance": normal_balance,
        "status": status
    }


# ============================================================
# AMBIL LEVEL PARENT
# ============================================================

def get_parent_level(cursor, parent_id):

    if not parent_id:
        return 0

    cursor.execute("""
        SELECT
            jurnal_coa_id,
            level,
            status
        FROM jurnal_coa_mst
        WHERE jurnal_coa_id = %s
    """, (parent_id,))

    parent = cursor.fetchone()

    if not parent:
        raise ValueError("Parent COA tidak ditemukan.")

    if not parent["status"]:
        raise ValueError("Parent COA sedang tidak aktif.")

    return parent["level"]


# ============================================================
# UPDATE LEVEL COA DAN SELURUH TURUNANNYA
# ============================================================

def update_subtree_level(cursor, coa_id, new_level):

    cursor.execute("""
        WITH RECURSIVE descendants AS (

            SELECT
                jurnal_coa_id,
                0 AS depth
            FROM jurnal_coa_mst
            WHERE jurnal_coa_id = %s

            UNION ALL

            SELECT
                c.jurnal_coa_id,
                d.depth + 1
            FROM jurnal_coa_mst c
            INNER JOIN descendants d
                ON c.parent_id = d.jurnal_coa_id
        )

        SELECT
            jurnal_coa_id,
            depth
        FROM descendants

    """, (coa_id,))

    descendants = cursor.fetchall()

    for item in descendants:

        cursor.execute("""
            UPDATE jurnal_coa_mst
            SET level = %s
            WHERE jurnal_coa_id = %s
        """, (
            new_level + item["depth"],
            item["jurnal_coa_id"]
        ))


# ============================================================
# GET TREE
# GET /api/akuntansi/master-coa/tree
# Permission: can_view
# ============================================================

@master_coa_api_bp.route("/tree", methods=["GET"])
def get_coa_tree():

    conn = None

    try:
        conn = get_db()

        cursor = conn.cursor(
            cursor_factory=RealDictCursor
        )

        # CEK PERMISSION
        allowed, message = cek_permission_coa(
            cursor,
            "can_view"
        )

        if not allowed:
            return permission_denied(message)

        cursor.execute("""
            SELECT
                jurnal_coa_id,
                jurnal_coa_code,
                jurnal_coa_nama,
                parent_id,
                level,
                normal_balance,
                status,
                created_at,
                created_by,
                updated_at,
                updated_by
            FROM jurnal_coa_mst
            ORDER BY
                level ASC,
                jurnal_coa_code ASC,
                jurnal_coa_id ASC
        """)

        rows = cursor.fetchall()

        data = [
            format_coa(row)
            for row in rows
        ]

        total = len(data)

        aktif = sum(
            1 for item in data
            if item["status"]
        )

        nonaktif = total - aktif

        return jsonify({
            "success": True,
            "data": data,
            "summary": {
                "total": total,
                "aktif": aktif,
                "nonaktif": nonaktif
            }
        })

    except Exception as e:

        return json_error(
            f"Gagal mengambil data COA: {str(e)}",
            500
        )

    finally:

        if conn:
            conn.close()


# ============================================================
# GET DETAIL
# GET /api/akuntansi/master-coa/detail/<coa_id>
# Permission: can_view
# ============================================================

@master_coa_api_bp.route(
    "/detail/<int:coa_id>",
    methods=["GET"]
)
def get_coa_detail(coa_id):

    conn = None

    try:
        conn = get_db()

        cursor = conn.cursor(
            cursor_factory=RealDictCursor
        )

        # CEK PERMISSION
        allowed, message = cek_permission_coa(
            cursor,
            "can_view"
        )

        if not allowed:
            return permission_denied(message)

        cursor.execute("""
            SELECT
                jurnal_coa_id,
                jurnal_coa_code,
                jurnal_coa_nama,
                parent_id,
                level,
                normal_balance,
                status,
                created_at,
                created_by,
                updated_at,
                updated_by
            FROM jurnal_coa_mst
            WHERE jurnal_coa_id = %s
        """, (coa_id,))

        row = cursor.fetchone()

        if not row:
            return json_error(
                "Data COA tidak ditemukan.",
                404
            )

        return jsonify({
            "success": True,
            "data": format_coa(row)
        })

    except Exception as e:

        return json_error(
            f"Gagal mengambil detail COA: {str(e)}",
            500
        )

    finally:

        if conn:
            conn.close()


# ============================================================
# CREATE / UPDATE COA
# POST /api/akuntansi/master-coa/simpan
#
# CREATE:
#   jurnal_coa_id tidak dikirim
#   Permission: can_add
#
# UPDATE:
#   jurnal_coa_id dikirim
#   Permission: can_edit
# ============================================================

@master_coa_api_bp.route(
    "/simpan",
    methods=["POST"]
)
def simpan_coa():

    conn = None

    try:

        data = request.get_json(silent=True) or {}

        # ----------------------------------------------------
        # IDENTIFIKASI CREATE ATAU UPDATE
        # ----------------------------------------------------

        coa_id = data.get("jurnal_coa_id")

        if coa_id in ("", None, 0, "0"):
            coa_id = None
        else:
            try:
                coa_id = int(coa_id)
            except (TypeError, ValueError):
                return json_error("ID COA tidak valid.")

        # ----------------------------------------------------
        # VALIDASI INPUT
        # ----------------------------------------------------

        values = validate_coa_input(data)

        conn = get_db()

        cursor = conn.cursor(
            cursor_factory=RealDictCursor
        )

        # ----------------------------------------------------
        # CEK PERMISSION CREATE / UPDATE
        # ----------------------------------------------------

        permission = (
            "can_edit"
            if coa_id is not None
            else "can_add"
        )

        allowed, message = cek_permission_coa(
            cursor,
            permission
        )

        if not allowed:
            return permission_denied(message)

        # ----------------------------------------------------
        # VALIDASI KODE DUPLIKAT
        # ----------------------------------------------------

        cursor.execute("""
            SELECT jurnal_coa_id
            FROM jurnal_coa_mst
            WHERE LOWER(jurnal_coa_code) = LOWER(%s)
              AND (
                    %s IS NULL
                    OR jurnal_coa_id <> %s
              )
            LIMIT 1
        """, (
            values["jurnal_coa_code"],
            coa_id,
            coa_id
        ))

        duplicate = cursor.fetchone()

        if duplicate:
            return json_error(
                "Kode COA sudah digunakan oleh akun lain."
            )

        # ----------------------------------------------------
        # VALIDASI PARENT
        # ----------------------------------------------------

        parent_id = values["parent_id"]

        if coa_id and parent_id == coa_id:
            return json_error(
                "COA tidak boleh menjadi parent dari dirinya sendiri."
            )

        parent_level = get_parent_level(
            cursor,
            parent_id
        )

        new_level = parent_level + 1

        if new_level > 5:
            return json_error(
                "Maksimal hierarki COA adalah 5 level."
            )

        user = get_user_identity()

        # ====================================================
        # CREATE COA BARU
        # ====================================================

        if coa_id is None:

            cursor.execute("""
                INSERT INTO jurnal_coa_mst (
                    jurnal_coa_code,
                    jurnal_coa_nama,
                    parent_id,
                    level,
                    normal_balance,
                    status,
                    created_at,
                    created_by
                )
                VALUES (
                    %s,
                    %s,
                    %s,
                    %s,
                    %s,
                    %s,
                    NOW(),
                    %s
                )
                RETURNING jurnal_coa_id
            """, (
                values["jurnal_coa_code"],
                values["jurnal_coa_nama"],
                parent_id,
                new_level,
                values["normal_balance"],
                values["status"],
                user
            ))

            result = cursor.fetchone()

            new_id = result["jurnal_coa_id"]

            conn.commit()

            return jsonify({
                "success": True,
                "action": "create",
                "message": "COA berhasil ditambahkan.",
                "jurnal_coa_id": new_id
            }), 201

        # ====================================================
        # UPDATE COA
        # ====================================================

        # ----------------------------------------------------
        # AMBIL DATA COA LAMA
        # ----------------------------------------------------

        cursor.execute("""
            SELECT
                jurnal_coa_id,
                parent_id,
                level
            FROM jurnal_coa_mst
            WHERE jurnal_coa_id = %s
            FOR UPDATE
        """, (coa_id,))

        current = cursor.fetchone()

        if not current:
            return json_error(
                "Data COA tidak ditemukan.",
                404
            )

        # ----------------------------------------------------
        # CEK AGAR TIDAK MEMINDAHKAN COA KE TURUNANNYA
        # ----------------------------------------------------

        if parent_id is not None:

            cursor.execute("""
                WITH RECURSIVE descendants AS (

                    SELECT
                        jurnal_coa_id
                    FROM jurnal_coa_mst
                    WHERE jurnal_coa_id = %s

                    UNION ALL

                    SELECT
                        c.jurnal_coa_id
                    FROM jurnal_coa_mst c
                    INNER JOIN descendants d
                        ON c.parent_id = d.jurnal_coa_id
                )

                SELECT 1
                FROM descendants
                WHERE jurnal_coa_id = %s
                LIMIT 1

            """, (
                coa_id,
                parent_id
            ))

            circular = cursor.fetchone()

            if circular:
                return json_error(
                    "Parent tidak boleh merupakan COA itu sendiri atau turunannya."
                )

        # ----------------------------------------------------
        # CEK MAKSIMAL LEVEL SELURUH SUBTREE
        # ----------------------------------------------------

        cursor.execute("""
            WITH RECURSIVE descendants AS (

                SELECT
                    jurnal_coa_id,
                    0 AS depth
                FROM jurnal_coa_mst
                WHERE jurnal_coa_id = %s

                UNION ALL

                SELECT
                    c.jurnal_coa_id,
                    d.depth + 1
                FROM jurnal_coa_mst c
                INNER JOIN descendants d
                    ON c.parent_id = d.jurnal_coa_id
            )

            SELECT
                COALESCE(MAX(depth), 0) AS max_depth
            FROM descendants

        """, (coa_id,))

        subtree = cursor.fetchone()

        max_depth = subtree["max_depth"]

        if new_level + max_depth > 5:
            return json_error(
                "Perubahan parent menyebabkan hierarki melebihi 5 level."
            )

        # ----------------------------------------------------
        # UPDATE DATA UTAMA
        # created_at dan created_by TIDAK DIUBAH
        # ----------------------------------------------------

        cursor.execute("""
            UPDATE jurnal_coa_mst
            SET
                jurnal_coa_code = %s,
                jurnal_coa_nama = %s,
                parent_id = %s,
                normal_balance = %s,
                status = %s,
                updated_at = NOW(),
                updated_by = %s
            WHERE jurnal_coa_id = %s
        """, (
            values["jurnal_coa_code"],
            values["jurnal_coa_nama"],
            parent_id,
            values["normal_balance"],
            values["status"],
            user,
            coa_id
        ))

        # ----------------------------------------------------
        # UPDATE LEVEL COA DAN SEMUA TURUNANNYA
        # ----------------------------------------------------

        update_subtree_level(
            cursor,
            coa_id,
            new_level
        )

        # ----------------------------------------------------
        # JIKA COA DINONAKTIFKAN MELALUI FORM,
        # NONAKTIFKAN JUGA SELURUH TURUNANNYA
        # ----------------------------------------------------

        if not values["status"]:

            cursor.execute("""
                WITH RECURSIVE descendants AS (

                    SELECT
                        jurnal_coa_id
                    FROM jurnal_coa_mst
                    WHERE jurnal_coa_id = %s

                    UNION ALL

                    SELECT
                        c.jurnal_coa_id
                    FROM jurnal_coa_mst c
                    INNER JOIN descendants d
                        ON c.parent_id = d.jurnal_coa_id
                )

                UPDATE jurnal_coa_mst
                SET
                    status = FALSE,
                    updated_at = NOW(),
                    updated_by = %s
                WHERE jurnal_coa_id IN (
                    SELECT jurnal_coa_id
                    FROM descendants
                )

            """, (
                coa_id,
                user
            ))

        conn.commit()

        return jsonify({
            "success": True,
            "action": "update",
            "message": "COA berhasil diperbarui.",
            "jurnal_coa_id": coa_id
        })

    except ValueError as e:

        if conn:
            conn.rollback()

        return json_error(str(e))

    except Exception as e:

        if conn:
            conn.rollback()

        return json_error(
            f"Gagal menyimpan COA: {str(e)}",
            500
        )

    finally:

        if conn:
            conn.close()


# ============================================================
# AKTIF / NONAKTIF COA
# PATCH /api/akuntansi/master-coa/status/<coa_id>
# Permission: can_edit
# ============================================================

@master_coa_api_bp.route(
    "/status/<int:coa_id>",
    methods=["PATCH"]
)
def update_status_coa(coa_id):

    conn = None

    try:

        data = request.get_json(silent=True) or {}

        status_value = data.get("status")

        if status_value is None:
            return json_error(
                "Status COA wajib dikirim."
            )

        if isinstance(status_value, bool):
            status = status_value
        else:
            status = str(status_value).lower() in (
                "true",
                "1",
                "yes",
                "on"
            )

        conn = get_db()

        cursor = conn.cursor(
            cursor_factory=RealDictCursor
        )

        # ----------------------------------------------------
        # CEK PERMISSION
        # ----------------------------------------------------

        allowed, message = cek_permission_coa(
            cursor,
            "can_edit"
        )

        if not allowed:
            return permission_denied(message)

        # ----------------------------------------------------
        # CEK DATA COA
        # ----------------------------------------------------

        cursor.execute("""
            SELECT
                jurnal_coa_id,
                parent_id,
                status
            FROM jurnal_coa_mst
            WHERE jurnal_coa_id = %s
            FOR UPDATE
        """, (coa_id,))

        coa = cursor.fetchone()

        if not coa:
            return json_error(
                "Data COA tidak ditemukan.",
                404
            )

        # ----------------------------------------------------
        # JIKA AKTIFKAN, PARENT HARUS AKTIF
        # ----------------------------------------------------

        if status and coa["parent_id"]:

            cursor.execute("""
                SELECT status
                FROM jurnal_coa_mst
                WHERE jurnal_coa_id = %s
            """, (coa["parent_id"],))

            parent = cursor.fetchone()

            if not parent or not parent["status"]:
                return json_error(
                    "Aktifkan parent COA terlebih dahulu."
                )

        user = get_user_identity()

        # ----------------------------------------------------
        # UPDATE STATUS COA DAN SELURUH TURUNANNYA
        # ----------------------------------------------------

        cursor.execute("""
            WITH RECURSIVE descendants AS (

                SELECT
                    jurnal_coa_id
                FROM jurnal_coa_mst
                WHERE jurnal_coa_id = %s

                UNION ALL

                SELECT
                    c.jurnal_coa_id
                FROM jurnal_coa_mst c
                INNER JOIN descendants d
                    ON c.parent_id = d.jurnal_coa_id
            )

            UPDATE jurnal_coa_mst
            SET
                status = %s,
                updated_at = NOW(),
                updated_by = %s
            WHERE jurnal_coa_id IN (
                SELECT jurnal_coa_id
                FROM descendants
            )

        """, (
            coa_id,
            status,
            user
        ))

        conn.commit()

        return jsonify({
            "success": True,
            "message": (
                "COA dan seluruh turunannya berhasil diaktifkan."
                if status else
                "COA dan seluruh turunannya berhasil dinonaktifkan."
            ),
            "status": status
        })

    except Exception as e:

        if conn:
            conn.rollback()

        return json_error(
            f"Gagal mengubah status COA: {str(e)}",
            500
        )

    finally:

        if conn:
            conn.close()
