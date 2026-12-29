from flask import Blueprint, jsonify
from extensions.db import get_db

master_kondisi_umum_bp = Blueprint(
    "master_kondisi_umum",
    __name__
)


@master_kondisi_umum_bp.route(
    "/api/master/kondisi-umum",
    methods=["GET"]
)
def api_master_kondisi_umum():

    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT
                kondisi_umum_id,
                nama_kondisi
            FROM kondisi_umum_mst
            ORDER BY kondisi_umum_id ASC
        """)

        return jsonify([
            {
                "id": row[0],
                "nama": row[1]
            }
            for row in cur.fetchall()
        ])

    except Exception as e:
        print("[ERROR API MASTER KONDISI UMUM]", e)
        return jsonify([]), 500

    finally:
        cur.close()
        conn.close()