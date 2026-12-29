from flask import Blueprint, jsonify, request
from extensions.db import get_db
import os
import json
from werkzeug.utils import secure_filename

master_dokter_api = Blueprint(
    "master_dokter_api",
    __name__,
    url_prefix="/api/admin/master_dokter"
)

UPLOAD_FOLDER = "static/images/tanda_tangan/dokter"


# =====================================================
# LIST DOKTER
# =====================================================
@master_dokter_api.route("/list", methods=["GET"])
def list_dokter():

    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT
                dokter_id,
                nama_dokter,
                nik,
                gelar_depan,
                gelar_belakang,
                satusehat_id,
                status,
                tanda_tangan
            FROM dokter_mst
            ORDER BY nama_dokter
        """)

        rows = cur.fetchall()

        data = []
        for r in rows:
            data.append({
                "dokter_id": r[0],
                "nama_dokter": r[1],
                "nik": r[2],
                "gelar_depan": r[3],
                "gelar_belakang": r[4],
                "satusehat_id": r[5],
                "status": r[6],
                "tanda_tangan": r[7]
            })

        return jsonify({
            "success": True,
            "data": data
        })

    except Exception as e:
        return jsonify({
            "success": False,
            "message": str(e)
        })

    finally:
        cur.close()
        conn.close()


# =====================================================
# GET DETAIL DOKTER + RUANGAN
# =====================================================
@master_dokter_api.route("/get/<int:id>", methods=["GET"])
def get_dokter(id):

    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT
                dokter_id,
                nama_dokter,
                nik,
                gelar_depan,
                gelar_belakang,
                satusehat_id,
                status,
                tanda_tangan
            FROM dokter_mst
            WHERE dokter_id = %s
        """, (id,))

        r = cur.fetchone()

        if not r:
            return jsonify({"success": False, "message": "Data tidak ditemukan"})

        # 🔥 ambil relasi ruangan
        cur.execute("""
            SELECT ruangan_id
            FROM dokter_ruangan_map
            WHERE dokter_id = %s
        """, (id,))

        ruangan_ids = [x[0] for x in cur.fetchall()]

        return jsonify({
            "success": True,
            "data": {
                "dokter_id": r[0],
                "nama_dokter": r[1],
                "nik": r[2],
                "gelar_depan": r[3],
                "gelar_belakang": r[4],
                "satusehat_id": r[5],
                "status": r[6],
                "tanda_tangan": r[7],
                "ruangan_ids": ruangan_ids
            }
        })

    finally:
        cur.close()
        conn.close()


# =====================================================
# CREATE DOKTER + RUANGAN
# =====================================================
@master_dokter_api.route("/create", methods=["POST"])
def create_dokter():

    conn = get_db()
    cur = conn.cursor()

    try:
        nama = request.form.get("nama_dokter")
        nik = request.form.get("nik")
        gelar_depan = request.form.get("gelar_depan")
        gelar_belakang = request.form.get("gelar_belakang")
        satusehat_id = request.form.get("satusehat_id")
        status = request.form.get("status") == "true"

        ruangan_ids = json.loads(request.form.get("ruangan_ids", "[]"))

        file = request.files.get("tanda_tangan")
        path = None

        if file:
            os.makedirs(UPLOAD_FOLDER, exist_ok=True)
            filename = secure_filename(file.filename)
            filepath = os.path.join(UPLOAD_FOLDER, filename)
            file.save(filepath)
            path = "/" + filepath.replace("\\", "/")

        # INSERT DOKTER
        cur.execute("""
            INSERT INTO dokter_mst (
                nama_dokter,
                nik,
                gelar_depan,
                gelar_belakang,
                satusehat_id,
                status,
                tanda_tangan
            ) VALUES (%s,%s,%s,%s,%s,%s,%s)
            RETURNING dokter_id
        """, (
            nama,
            nik,
            gelar_depan,
            gelar_belakang,
            satusehat_id,
            status,
            path
        ))

        dokter_id = cur.fetchone()[0]

        # INSERT RELASI RUANGAN
        for r_id in ruangan_ids:
            cur.execute("""
                INSERT INTO dokter_ruangan_map (dokter_id, ruangan_id)
                VALUES (%s, %s)
            """, (dokter_id, r_id))

        conn.commit()

        return jsonify({
            "success": True,
            "msg": "Dokter berhasil ditambahkan"
        })

    except Exception as e:
        conn.rollback()
        return jsonify({
            "success": False,
            "msg": str(e)
        })

    finally:
        cur.close()
        conn.close()


# =====================================================
# UPDATE DOKTER + RUANGAN
# =====================================================
@master_dokter_api.route("/update", methods=["POST"])
def update_dokter():

    conn = get_db()
    cur = conn.cursor()

    try:
        dokter_id = request.form.get("dokter_id")

        nama = request.form.get("nama_dokter")
        nik = request.form.get("nik")
        gelar_depan = request.form.get("gelar_depan")
        gelar_belakang = request.form.get("gelar_belakang")
        satusehat_id = request.form.get("satusehat_id")
        status = request.form.get("status") == "true"

        ruangan_ids = json.loads(request.form.get("ruangan_ids", "[]"))

        file = request.files.get("tanda_tangan")

        if file:
            os.makedirs(UPLOAD_FOLDER, exist_ok=True)
            filename = secure_filename(file.filename)
            filepath = os.path.join(UPLOAD_FOLDER, filename)
            file.save(filepath)
            path = "/" + filepath.replace("\\", "/")

            cur.execute("""
                UPDATE dokter_mst SET
                    nama_dokter=%s,
                    nik=%s,
                    gelar_depan=%s,
                    gelar_belakang=%s,
                    satusehat_id=%s,
                    status=%s,
                    tanda_tangan=%s
                WHERE dokter_id=%s
            """, (
                nama, nik, gelar_depan, gelar_belakang,
                satusehat_id, status, path, dokter_id
            ))
        else:
            cur.execute("""
                UPDATE dokter_mst SET
                    nama_dokter=%s,
                    nik=%s,
                    gelar_depan=%s,
                    gelar_belakang=%s,
                    satusehat_id=%s,
                    status=%s
                WHERE dokter_id=%s
            """, (
                nama, nik, gelar_depan, gelar_belakang,
                satusehat_id, status, dokter_id
            ))

        # 🔥 RESET RELASI
        cur.execute("""
            DELETE FROM dokter_ruangan_map
            WHERE dokter_id = %s
        """, (dokter_id,))

        # INSERT ULANG
        for r_id in ruangan_ids:
            cur.execute("""
                INSERT INTO dokter_ruangan_map (dokter_id, ruangan_id)
                VALUES (%s, %s)
            """, (dokter_id, r_id))

        conn.commit()

        return jsonify({
            "success": True,
            "msg": "Dokter berhasil diperbarui"
        })

    except Exception as e:
        conn.rollback()
        return jsonify({
            "success": False,
            "msg": str(e)
        })

    finally:
        cur.close()
        conn.close()

# =====================================================
# DELETE DOKTER (SOFT DELETE)
# =====================================================
@master_dokter_api.route("/delete/<int:id>", methods=["DELETE"])
def delete_dokter(id):

    conn = get_db()
    cur = conn.cursor()

    try:
        # 🔥 ubah status jadi nonaktif
        cur.execute("""
            UPDATE dokter_mst
            SET status = false
            WHERE dokter_id = %s
        """, (id,))

        conn.commit()

        return jsonify({
            "success": True,
            "msg": "Dokter berhasil dinonaktifkan"
        })

    except Exception as e:
        conn.rollback()
        return jsonify({
            "success": False,
            "msg": str(e)
        })

    finally:
        cur.close()
        conn.close()