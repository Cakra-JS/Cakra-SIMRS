from flask import Blueprint, jsonify, request
from extensions.db import get_db

master_pegawai_api = Blueprint(
    "master_pegawai_api",
    __name__,
    url_prefix="/api/hrd/master_pegawai"
)

# =====================================================
# LIST PEGAWAI
# =====================================================
@master_pegawai_api.route("/list", methods=["GET"])
def list_pegawai():

    conn = get_db()
    cur = conn.cursor()

    try:

        search = request.args.get("search", "").strip()
        status = request.args.get("status")

        page = int(request.args.get("page", 1))
        limit = int(request.args.get("limit", 50))
        offset = (page - 1) * limit

        query = """
            SELECT
                p.pegawai_id,
                p.nip,
                p.nama_lengkap,
                j.nama_jabatan,
                d.nama_departemen,
                pr.nama_profesi,
                p.no_hp,
                p.status
            FROM pegawai_mst p
            LEFT JOIN jabatan_mst j ON j.jabatan_id = p.jabatan_id
            LEFT JOIN departemen_mst d ON d.departemen_id = p.departemen_id
            LEFT JOIN profesi_mst pr ON pr.profesi_id = p.profesi_id
            WHERE 1=1
        """

        params = []

        # SEARCH
        if search:
            query += """
                AND (
                    p.nama_lengkap ILIKE %s OR
                    p.nip ILIKE %s
                )
            """
            params.append(f"%{search}%")
            params.append(f"%{search}%")

        # STATUS
        if status in ["true", "false"]:
            query += " AND p.status = %s"
            params.append(status == "true")

        query += " ORDER BY p.nama_lengkap ASC"
        query += " LIMIT %s OFFSET %s"

        params.append(limit)
        params.append(offset)

        cur.execute(query, params)
        rows = cur.fetchall()

        data = []
        for r in rows:
            data.append({
                "pegawai_id": r[0],
                "nip": r[1],
                "nama": r[2],
                "jabatan": r[3],
                "departemen": r[4],
                "profesi": r[5],
                "no_hp": r[6],
                "status": bool(r[7])
            })

        # COUNT
        count_query = "SELECT COUNT(*) FROM pegawai_mst p WHERE 1=1"
        count_params = []

        if search:
            count_query += " AND (p.nama_lengkap ILIKE %s OR p.nip ILIKE %s)"
            count_params.append(f"%{search}%")
            count_params.append(f"%{search}%")

        if status in ["true", "false"]:
            count_query += " AND p.status = %s"
            count_params.append(status == "true")

        cur.execute(count_query, count_params)
        total = cur.fetchone()[0]

        return jsonify({
            "success": True,
            "page": page,
            "limit": limit,
            "total": total,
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
# GET DETAIL PEGAWAI
# =====================================================
@master_pegawai_api.route("/get/<int:id>", methods=["GET"])
def get_pegawai(id):

    conn = get_db()
    cur = conn.cursor()

    try:

        cur.execute("""
            SELECT
                pegawai_id,
                nip,
                nik,
                nama_lengkap,
                tempat_lahir,
                tanggal_lahir,
                jenis_kelamin,
                alamat,
                no_hp,
                email,
                tanggal_masuk,
                status_pegawai,
                jabatan_id,
                departemen_id,
                profesi_id,
                status_pernikahan_id,
                status
            FROM pegawai_mst
            WHERE pegawai_id = %s
        """, (id,))

        row = cur.fetchone()

        if not row:
            return jsonify({
                "success": False,
                "message": "Data tidak ditemukan"
            })

        data = {
            "pegawai_id": row[0],
            "nip": row[1],
            "nik": row[2],
            "nama_lengkap": row[3],
            "tempat_lahir": row[4],
            "tanggal_lahir": str(row[5]) if row[5] else None,
            "jenis_kelamin": row[6],
            "alamat": row[7],
            "no_hp": row[8],
            "email": row[9],
            "tanggal_masuk": str(row[10]) if row[10] else None,
            "status_pegawai": row[11],
            "jabatan_id": row[12],
            "departemen_id": row[13],
            "profesi_id": row[14],
            "status_pernikahan_id": row[15],
            "status": row[16]
        }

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
# SAVE (INSERT / UPDATE)
# =====================================================
@master_pegawai_api.route("/save", methods=["POST"])
def save_pegawai():

    conn = get_db()
    cur = conn.cursor()

    data = request.json

    pegawai_id = data.get("pegawai_id")

    nip = data.get("nip")
    nik = data.get("nik")
    nama = data.get("nama_lengkap")

    tempat_lahir = data.get("tempat_lahir")
    tanggal_lahir = data.get("tanggal_lahir")

    jk = data.get("jenis_kelamin")

    alamat = data.get("alamat")
    no_hp = data.get("no_hp")
    email = data.get("email")

    tanggal_masuk = data.get("tanggal_masuk")
    status_pegawai = data.get("status_pegawai")

    jabatan_id = data.get("jabatan_id")
    departemen_id = data.get("departemen_id")
    profesi_id = data.get("profesi_id")

    status_pernikahan_id = data.get("status_pernikahan_id")

    status = data.get("status", True)

    if not nama:
        return jsonify({
            "success": False,
            "message": "Nama wajib diisi"
        })

    try:

        # ================= INSERT =================
        if not pegawai_id:

            action = "insert"

            cur.execute("""
                INSERT INTO pegawai_mst
                (
                    nip,
                    nik,
                    nama_lengkap,
                    tempat_lahir,
                    tanggal_lahir,
                    jenis_kelamin,
                    alamat,
                    no_hp,
                    email,
                    tanggal_masuk,
                    status_pegawai,
                    jabatan_id,
                    departemen_id,
                    profesi_id,
                    status_pernikahan_id,
                    status
                )
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                RETURNING pegawai_id
            """, (
                nip,
                nik,
                nama,
                tempat_lahir,
                tanggal_lahir,
                jk,
                alamat,
                no_hp,
                email,
                tanggal_masuk,
                status_pegawai,
                jabatan_id,
                departemen_id,
                profesi_id,
                status_pernikahan_id,
                status
            ))

            pegawai_id = cur.fetchone()[0]

        # ================= UPDATE =================
        else:

            action = "update"

            cur.execute("""
                UPDATE pegawai_mst
                SET
                    nip = %s,
                    nik = %s,
                    nama_lengkap = %s,
                    tempat_lahir = %s,
                    tanggal_lahir = %s,
                    jenis_kelamin = %s,
                    alamat = %s,
                    no_hp = %s,
                    email = %s,
                    tanggal_masuk = %s,
                    status_pegawai = %s,
                    jabatan_id = %s,
                    departemen_id = %s,
                    profesi_id = %s,
                    status_pernikahan_id = %s,
                    status = %s
                WHERE pegawai_id = %s
            """, (
                nip,
                nik,
                nama,
                tempat_lahir,
                tanggal_lahir,
                jk,
                alamat,
                no_hp,
                email,
                tanggal_masuk,
                status_pegawai,
                jabatan_id,
                departemen_id,
                profesi_id,
                status_pernikahan_id,
                status,
                pegawai_id
            ))

        conn.commit()

        return jsonify({
            "success": True,
            "action": action,
            "message": "Data berhasil disimpan"
        })

    except Exception as e:

        conn.rollback()

        return jsonify({
            "success": False,
            "message": str(e)
        })

    finally:
        cur.close()
        conn.close()

# =====================================================
# DELETE
# =====================================================
@master_pegawai_api.route("/delete/<int:id>", methods=["DELETE"])
def delete_pegawai(id):

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        DELETE FROM pegawai_mst
        WHERE pegawai_id = %s
    """, (id,))

    conn.commit()

    cur.close()
    conn.close()

    return jsonify({
        "success": True
    })


# =====================================================
# DROPDOWN MASTER
# =====================================================

@master_pegawai_api.route("/jabatan", methods=["GET"])
def list_jabatan():

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT jabatan_id, nama_jabatan
        FROM jabatan_mst
        ORDER BY nama_jabatan
    """)

    data = [{"id": r[0], "nama": r[1]} for r in cur.fetchall()]

    cur.close()
    conn.close()

    return jsonify({"success": True, "data": data})


@master_pegawai_api.route("/departemen", methods=["GET"])
def list_departemen():

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT departemen_id, nama_departemen
        FROM departemen_mst
        ORDER BY nama_departemen
    """)

    data = [{"id": r[0], "nama": r[1]} for r in cur.fetchall()]

    cur.close()
    conn.close()

    return jsonify({"success": True, "data": data})


@master_pegawai_api.route("/profesi", methods=["GET"])
def list_profesi():

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT profesi_id, nama_profesi
        FROM profesi_mst
        ORDER BY nama_profesi
    """)

    data = [{"id": r[0], "nama": r[1]} for r in cur.fetchall()]

    cur.close()
    conn.close()

    return jsonify({"success": True, "data": data})


@master_pegawai_api.route("/status_pernikahan", methods=["GET"])
def list_status_pernikahan():

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT status_pernikahan_id, nama_status
        FROM status_pernikahan_mst
        WHERE status = true
        ORDER BY nama_status
    """)

    data = [{"id": r[0], "nama": r[1]} for r in cur.fetchall()]

    cur.close()
    conn.close()

    return jsonify({
        "success": True,
        "data": data
    })