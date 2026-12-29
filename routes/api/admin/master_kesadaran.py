from flask import Blueprint, jsonify, request, session
from extensions.db import get_db

master_kesadaran_bp = Blueprint("master_kesadaran", __name__)


@master_kesadaran_bp.route("/api/master/kesadaran-fisik", methods=["GET"])
def api_master_kesadaran_fisik():
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT kesadaran_fisik_id, nama_kesadaran
            FROM kesadaran_fisik_mst
            ORDER BY kesadaran_fisik_id ASC
        """)
        return jsonify([
            {"id": r[0], "nama": r[1]}
            for r in cur.fetchall()
        ])
    except Exception as e:
        print("[ERROR API MASTER KESADARAN]", e)
        return jsonify([]), 500
    finally:
        cur.close()
        conn.close()


@master_kesadaran_bp.route("/api/admin/master_kesadaran/list", methods=["GET"])
def list_master_kesadaran():
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    q = (request.args.get("q") or "").strip()
    conn = get_db()
    cur = conn.cursor()
    try:
        if q:
            cur.execute("""
                SELECT kesadaran_fisik_id, nama_kesadaran
                FROM kesadaran_fisik_mst
                WHERE nama_kesadaran ILIKE %s
                ORDER BY kesadaran_fisik_id ASC
            """, (f"%{q}%",))
        else:
            cur.execute("""
                SELECT kesadaran_fisik_id, nama_kesadaran
                FROM kesadaran_fisik_mst
                ORDER BY kesadaran_fisik_id ASC
            """)
        rows = cur.fetchall()
        return jsonify({
            "success": True,
            "data": [
                {"id": r[0], "nama": r[1]}
                for r in rows
            ],
        })
    except Exception as e:
        print("[ERROR LIST MASTER KESADARAN]", e)
        return jsonify({"success": False, "message": "Gagal memuat data kesadaran"}), 500
    finally:
        cur.close()
        conn.close()


@master_kesadaran_bp.route("/api/admin/master_kesadaran/save", methods=["POST"])
def save_master_kesadaran():
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    data = request.get_json(silent=True) or {}
    nama = (data.get("nama") or "").strip()
    if not nama:
        return jsonify({"success": False, "message": "Nama kesadaran wajib diisi"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT 1 FROM kesadaran_fisik_mst
            WHERE LOWER(TRIM(nama_kesadaran)) = LOWER(%s)
        """, (nama,))
        if cur.fetchone():
            return jsonify({"success": False, "message": "Nama kesadaran sudah ada"}), 400

        cur.execute("SELECT COALESCE(MAX(kesadaran_fisik_id), 0) + 1 FROM kesadaran_fisik_mst")
        next_id = cur.fetchone()[0]

        cur.execute("""
            INSERT INTO kesadaran_fisik_mst (kesadaran_fisik_id, nama_kesadaran)
            VALUES (%s, %s)
        """, (next_id, nama))
        conn.commit()
        return jsonify({"success": True, "id": next_id, "nama": nama})
    except Exception as e:
        conn.rollback()
        print("[ERROR SAVE MASTER KESADARAN]", e)
        return jsonify({"success": False, "message": "Gagal menyimpan kesadaran"}), 500
    finally:
        cur.close()
        conn.close()


@master_kesadaran_bp.route("/api/admin/master_kesadaran/update/<int:kesadaran_id>", methods=["POST"])
def update_master_kesadaran(kesadaran_id):
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    data = request.get_json(silent=True) or {}
    nama = (data.get("nama") or "").strip()
    if not nama:
        return jsonify({"success": False, "message": "Nama kesadaran wajib diisi"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT 1 FROM kesadaran_fisik_mst
            WHERE LOWER(TRIM(nama_kesadaran)) = LOWER(%s)
              AND kesadaran_fisik_id <> %s
        """, (nama, kesadaran_id))
        if cur.fetchone():
            return jsonify({"success": False, "message": "Nama kesadaran sudah ada"}), 400

        cur.execute("""
            UPDATE kesadaran_fisik_mst
            SET nama_kesadaran = %s
            WHERE kesadaran_fisik_id = %s
        """, (nama, kesadaran_id))
        if cur.rowcount == 0:
            conn.rollback()
            return jsonify({"success": False, "message": "Data kesadaran tidak ditemukan"}), 404
        conn.commit()
        return jsonify({"success": True, "id": kesadaran_id, "nama": nama})
    except Exception as e:
        conn.rollback()
        print("[ERROR UPDATE MASTER KESADARAN]", e)
        return jsonify({"success": False, "message": "Gagal mengubah kesadaran"}), 500
    finally:
        cur.close()
        conn.close()


@master_kesadaran_bp.route("/api/admin/master_kesadaran/delete/<int:kesadaran_id>", methods=["DELETE"])
def delete_master_kesadaran(kesadaran_id):
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("SELECT 1 FROM soap_fisik_trx WHERE kesadaran_fisik_id = %s LIMIT 1", (kesadaran_id,))
        if cur.fetchone():
            return jsonify({"success": False, "message": "Kesadaran sudah dipakai di SOAP sehingga tidak dapat dihapus"}), 400

        cur.execute("SELECT 1 FROM triase_igd_trx WHERE kesadaran_fisik_id = %s LIMIT 1", (kesadaran_id,))
        if cur.fetchone():
            return jsonify({"success": False, "message": "Kesadaran sudah dipakai di Triase IGD sehingga tidak dapat dihapus"}), 400

        cur.execute("DELETE FROM kesadaran_fisik_mst WHERE kesadaran_fisik_id = %s", (kesadaran_id,))
        if cur.rowcount == 0:
            conn.rollback()
            return jsonify({"success": False, "message": "Data kesadaran tidak ditemukan"}), 404
        conn.commit()
        return jsonify({"success": True})
    except Exception as e:
        conn.rollback()
        print("[ERROR DELETE MASTER KESADARAN]", e)
        return jsonify({"success": False, "message": "Gagal menghapus kesadaran"}), 500
    finally:
        cur.close()
        conn.close()
