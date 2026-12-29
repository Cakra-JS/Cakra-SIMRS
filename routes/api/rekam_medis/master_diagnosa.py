from flask import Blueprint, request, jsonify, session
from extensions.db import get_db

master_diagnosa_bp = Blueprint("master_diagnosa_bp", __name__)

_INDEXES_READY = False


def ensure_diagnosa_indexes():
    """Ensure B-tree and pg_trgm GIN indexes exist for fast ICD-10 & ICD-9 search."""
    global _INDEXES_READY
    if _INDEXES_READY:
        return
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")
        for sql in (
            "CREATE INDEX IF NOT EXISTS idx_diagnosa_x_kode_upper ON diagnosa_x_mst (UPPER(diagnosa_x_kode))",
            "CREATE INDEX IF NOT EXISTS idx_diagnosa_x_kode_trgm ON diagnosa_x_mst USING gin (diagnosa_x_kode gin_trgm_ops)",
            "CREATE INDEX IF NOT EXISTS idx_diagnosa_x_nama_trgm ON diagnosa_x_mst USING gin (LOWER(diagnosa_x_nama) gin_trgm_ops)",
            "CREATE INDEX IF NOT EXISTS idx_diagnosa_ix_kode_upper ON diagnosa_ix_mst (UPPER(diagnosa_ix_kode))",
            "CREATE INDEX IF NOT EXISTS idx_diagnosa_ix_kode_trgm ON diagnosa_ix_mst USING gin (diagnosa_ix_kode gin_trgm_ops)",
            "CREATE INDEX IF NOT EXISTS idx_diagnosa_ix_nama_trgm ON diagnosa_ix_mst USING gin (LOWER(diagnosa_ix_nama) gin_trgm_ops)",
        ):
            cur.execute(sql)
        conn.commit()
        _INDEXES_READY = True
    except Exception:
        conn.rollback()
    finally:
        cur.close()
        conn.close()


def _table_meta(jenis):
    if (jenis or "").lower() == "icd9":
        return "diagnosa_ix_mst", "diagnosa_ix_id", "diagnosa_ix_kode", "diagnosa_ix_nama"
    return "diagnosa_x_mst", "diagnosa_x_id", "diagnosa_x_kode", "diagnosa_x_nama"


@master_diagnosa_bp.route("/api/rekam_medis/master-diagnosa/list", methods=["GET"])
def list_master_diagnosa():
    if "role_id" not in session and "users_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    ensure_diagnosa_indexes()

    jenis = (request.args.get("jenis") or "icd10").strip().lower()
    search = (request.args.get("search") or "").strip()
    status_filter = (request.args.get("status") or "all").strip().lower()
    prefix = (request.args.get("prefix") or "").strip().upper()
    try:
        page = max(1, int(request.args.get("page", 1)))
    except (ValueError, TypeError):
        page = 1
    try:
        limit = min(100, max(10, int(request.args.get("limit", 25))))
    except (ValueError, TypeError):
        limit = 25

    offset = (page - 1) * limit
    tbl, col_id, col_kode, col_nama = _table_meta(jenis)

    where_clauses = []
    params = []

    if status_filter == "aktif":
        where_clauses.append("COALESCE(status, TRUE) = TRUE")
    elif status_filter == "nonaktif":
        where_clauses.append("COALESCE(status, TRUE) = FALSE")

    if prefix:
        where_clauses.append(f"UPPER({col_kode}) LIKE %s")
        params.append(f"{prefix}%")

    if search:
        like = f"%{search}%"
        where_clauses.append(f"({col_kode} ILIKE %s OR LOWER({col_nama}) ILIKE LOWER(%s))")
        params.extend([like, like])

    where_sql = ("WHERE " + " AND ".join(where_clauses)) if where_clauses else ""

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute(f"""
            SELECT
                COUNT(*) AS total_all,
                COUNT(*) FILTER (WHERE COALESCE(status, TRUE) = TRUE) AS total_aktif,
                COUNT(*) FILTER (WHERE COALESCE(status, TRUE) = FALSE) AS total_nonaktif
            FROM {tbl}
        """)
        st = cur.fetchone()
        stats = {
            "total_all": int(st[0] or 0),
            "total_aktif": int(st[1] or 0),
            "total_nonaktif": int(st[2] or 0),
        }

        cur.execute(f"SELECT COUNT(*) FROM {tbl} {where_sql}", tuple(params))
        total = int(cur.fetchone()[0] or 0)

        order_sql = f"ORDER BY {col_kode} ASC, {col_id} ASC"
        if search:
            order_sql = f"ORDER BY (UPPER({col_kode}) = UPPER(%s)) DESC, (UPPER({col_kode}) LIKE UPPER(%s)) DESC, {col_kode} ASC"
            query_params = list(params) + [search, f"{search}%", limit, offset]
        else:
            query_params = list(params) + [limit, offset]

        cur.execute(f"""
            SELECT
                {col_id},
                {col_kode},
                {col_nama},
                COALESCE(status, TRUE) AS status,
                TO_CHAR(created_at, 'DD/MM/YYYY HH24:MI')
            FROM {tbl}
            {where_sql}
            {order_sql}
            LIMIT %s OFFSET %s
        """, tuple(query_params))

        rows = [
            {
                "id": r[0],
                "kode": r[1] or "",
                "nama": r[2] or "",
                "status": bool(r[3]),
                "created_at": r[4] or "-",
            }
            for r in cur.fetchall()
        ]

        total_pages = max(1, (total + limit - 1) // limit)
        return jsonify({
            "success": True,
            "jenis": jenis,
            "data": rows,
            "total": total,
            "page": page,
            "limit": limit,
            "total_pages": total_pages,
            "stats": stats,
        })
    finally:
        cur.close()
        conn.close()


@master_diagnosa_bp.route("/api/rekam_medis/master-diagnosa/save", methods=["POST"])
def save_master_diagnosa():
    if "role_id" not in session and "users_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    d = request.get_json(silent=True) or {}
    jenis = (d.get("jenis") or "icd10").strip().lower()
    diag_id = d.get("id")
    kode = " ".join((d.get("kode") or "").strip().upper().split())
    nama = (d.get("nama") or "").strip()
    status = bool(d.get("status", True))

    if not kode:
        return jsonify({"success": False, "message": "Kode diagnosa wajib diisi."}), 400
    if not nama:
        return jsonify({"success": False, "message": "Nama diagnosa wajib diisi."}), 400

    tbl, col_id, col_kode, col_nama = _table_meta(jenis)
    conn = get_db()
    cur = conn.cursor()
    try:
        if diag_id:
            cur.execute(
                f"SELECT {col_id} FROM {tbl} WHERE UPPER({col_kode}) = UPPER(%s) AND {col_id} <> %s LIMIT 1",
                (kode, int(diag_id))
            )
            if cur.fetchone():
                return jsonify({"success": False, "message": f"Kode {kode} sudah digunakan pada data lain."}), 409

            cur.execute(
                f"""
                UPDATE {tbl}
                SET {col_kode} = %s, {col_nama} = %s, status = %s
                WHERE {col_id} = %s
                RETURNING {col_id}
                """,
                (kode, nama, status, int(diag_id))
            )
            updated = cur.fetchone()
            if not updated:
                return jsonify({"success": False, "message": "Data diagnosa tidak ditemukan."}), 404
            conn.commit()
            return jsonify({"success": True, "message": f"Diagnosa {kode} berhasil diperbarui.", "id": updated[0]})
        else:
            cur.execute(
                f"SELECT {col_id} FROM {tbl} WHERE UPPER({col_kode}) = UPPER(%s) LIMIT 1",
                (kode,)
            )
            if cur.fetchone():
                return jsonify({"success": False, "message": f"Kode {kode} sudah terdaftar."}), 409

            cur.execute(
                f"""
                INSERT INTO {tbl} ({col_kode}, {col_nama}, status, created_at)
                VALUES (%s, %s, %s, NOW())
                RETURNING {col_id}
                """,
                (kode, nama, status)
            )
            new_id = cur.fetchone()[0]
            conn.commit()
            return jsonify({"success": True, "message": f"Diagnosa {kode} berhasil ditambahkan.", "id": new_id})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "message": str(e)}), 500
    finally:
        cur.close()
        conn.close()


@master_diagnosa_bp.route("/api/rekam_medis/master-diagnosa/toggle-status", methods=["POST"])
def toggle_master_diagnosa_status():
    if "role_id" not in session and "users_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    d = request.get_json(silent=True) or {}
    jenis = (d.get("jenis") or "icd10").strip().lower()
    diag_id = d.get("id")
    if not diag_id:
        return jsonify({"success": False, "message": "id wajib diisi"}), 400

    tbl, col_id, col_kode, _ = _table_meta(jenis)
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute(
            f"""
            UPDATE {tbl}
            SET status = NOT COALESCE(status, TRUE)
            WHERE {col_id} = %s
            RETURNING {col_kode}, status
            """,
            (int(diag_id),)
        )
        row = cur.fetchone()
        if not row:
            return jsonify({"success": False, "message": "Data tidak ditemukan."}), 404
        conn.commit()
        return jsonify({
            "success": True,
            "kode": row[0],
            "status": bool(row[1]),
            "message": f"Diagnosa {row[0]} {'diaktifkan' if row[1] else 'dinonaktifkan'}.",
        })
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "message": str(e)}), 500
    finally:
        cur.close()
        conn.close()
