from flask import Blueprint, jsonify, request, session
from extensions.db import get_db

master_lab_api = Blueprint(
    "master_lab_api",
    __name__,
    url_prefix="/api/laboratorium/master"
)

# =====================================================
# LIST PEMERIKSAAN LAB
# =====================================================
@master_lab_api.route("/pemeriksaan/list", methods=["GET"])
def list_pemeriksaan():

    db = get_db()
    cur = db.cursor()

    search = request.args.get("search", "")

    query = """
        SELECT
        p.lab_pemeriksaan_id,
        jp.nama_jenis,
        p.nama_pemeriksaan,
        t.tindakan_nama,
        p.status
    FROM lab_pemeriksaan_mst p

    JOIN lab_jenis_pemeriksaan_mst jp
        ON jp.lab_jenis_pemeriksaan_id = p.lab_jenis_pemeriksaan_id

    LEFT JOIN tindakan_mst t
        ON t.tindakan_id = p.tindakan_id

    WHERE p.nama_pemeriksaan ILIKE %s

    ORDER BY
        jp.nama_jenis,
        p.urutan_tampil
    """

    cur.execute(query, (f"%{search}%",))
    rows = cur.fetchall()

    data = []

    for r in rows:
        data.append({
        "lab_pemeriksaan_id": r[0],
        "jenis": r[1],
        "nama": r[2],
        "tindakan": r[3],
        "status": r[4]
    })

    cur.close()

    return jsonify({
        "success": True,
        "data": data
    })

@master_lab_api.route("/pemeriksaan/create", methods=["POST"])
def create_pemeriksaan():

    if "users_id" not in session:
        return jsonify({"success": False}), 401

    data = request.get_json()

    db = get_db()
    cur = db.cursor()

    try:

        # =============================
        # URUTAN TAMPIL OTOMATIS
        # =============================
        cur.execute("""
            SELECT COALESCE(MAX(urutan_tampil),0)+1
            FROM lab_pemeriksaan_mst
            WHERE lab_jenis_pemeriksaan_id = %s
        """,(data["lab_jenis_pemeriksaan_id"],))

        urutan = cur.fetchone()[0]


        # =============================
        # GENERATE KODE PEMERIKSAAN
        # =============================
        words = data["nama_pemeriksaan"].split()
        kode = "".join([w[0] for w in words]).upper()


        # =============================
        # INSERT HEADER PEMERIKSAAN
        # =============================
        cur.execute("""
            INSERT INTO lab_pemeriksaan_mst
            (
                lab_jenis_pemeriksaan_id,
                tindakan_id,
                urutan_tampil,
                kode_pemeriksaan,
                nama_pemeriksaan,
                status
            )
            VALUES (%s,%s,%s,%s,%s,%s)
            RETURNING lab_pemeriksaan_id
        """,(
            data["lab_jenis_pemeriksaan_id"],
            data["tindakan_id"],
            urutan,
            kode,
            data["nama_pemeriksaan"],
            data["status"]
        ))

        lab_pemeriksaan_id = cur.fetchone()[0]


        # =============================
        # LOOP DETAIL PARAMETER
        # =============================
        urutan_detail = 1

        for d in data["detail"]:

            cur.execute("""
                INSERT INTO lab_pemeriksaan_detail_mst
                (
                    lab_pemeriksaan_id,
                    kode_detail,
                    nama_detail,
                    lab_satuan_hasil_id,
                    urutan_tampil,
                    status
                )
                VALUES (%s,%s,%s,%s,%s,true)
                RETURNING lab_pemeriksaan_detail_id
            """,(
                lab_pemeriksaan_id,
                d["kode"],
                d["nama_detail"],
                d["lab_satuan_hasil_id"],
                urutan_detail
            ))

            detail_id = cur.fetchone()[0]

            urutan_detail += 1


            # =============================
            # LOOP NILAI RUJUKAN
            # =============================
            for r in d["rujukan"]:

                cur.execute("""
                    INSERT INTO lab_nilai_rujukan_mst
                    (
                        lab_pemeriksaan_detail_id,
                        lab_usia_id,
                        jenis_kelamin,
                        nilai_min,
                        nilai_max
                    )
                    VALUES (%s,%s,%s,%s,%s)
                """,(
                    detail_id,
                    r["lab_usia_id"],
                    r["jenis_kelamin"],
                    r["nilai_min"],
                    r["nilai_max"]
                ))


        db.commit()

        return jsonify({
            "success": True
        })


    except Exception as e:

        db.rollback()

        return jsonify({
            "success": False,
            "message": str(e)
        })

    finally:
        cur.close()

# =====================================================
# DELETE PEMERIKSAAN
# =====================================================
@master_lab_api.route("/pemeriksaan/delete/<int:id>", methods=["DELETE"])
def delete_pemeriksaan(id):

    db = get_db()
    cur = db.cursor()

    cur.execute("""
        DELETE FROM lab_pemeriksaan_mst
        WHERE lab_pemeriksaan_id = %s
    """, (id,))

    db.commit()
    cur.close()

    return jsonify({"success": True})


# =====================================================
# LIST PARAMETER PEMERIKSAAN
# =====================================================
@master_lab_api.route("/parameter/<int:pemeriksaan_id>", methods=["GET"])
def list_parameter(pemeriksaan_id):

    db = get_db()
    cur = db.cursor()

    cur.execute("""
        SELECT
            lab_pemeriksaan_detail_id,
            nama_detail,
            lab_satuan_hasil_id,
            urutan_tampil,
            status
        FROM lab_pemeriksaan_detail_mst
        WHERE lab_pemeriksaan_id = %s
        ORDER BY urutan_tampil
    """, (pemeriksaan_id,))

    rows = cur.fetchall()

    data = []

    for r in rows:
        data.append({
            "lab_pemeriksaan_detail_id": r[0],
            "nama_detail": r[1],
            "satuan_id": r[2],
            "urutan": r[3],
            "status": r[4]
        })

    cur.close()

    return jsonify({
        "success": True,
        "data": data
    })


# =====================================================
# LIST NILAI RUJUKAN
# =====================================================
@master_lab_api.route("/rujukan/<int:detail_id>", methods=["GET"])
def list_rujukan(detail_id):

    db = get_db()
    cur = db.cursor()

    cur.execute("""
        SELECT
            r.lab_nilai_rujukan_id,
            r.jenis_kelamin,
            u.nama_usia,
            r.nilai_min,
            r.nilai_max
        FROM lab_nilai_rujukan_mst r
        JOIN lab_usia_mst u
            ON u.lab_usia_id = r.lab_usia_id
        WHERE r.lab_pemeriksaan_detail_id = %s
        ORDER BY u.umur_min
    """, (detail_id,))

    rows = cur.fetchall()

    data = []

    for r in rows:
        data.append({
            "lab_nilai_rujukan_id": r[0],
            "jenis_kelamin": r[1],
            "usia": r[2],
            "nilai_min": r[3],
            "nilai_max": r[4]
        })

    cur.close()

    return jsonify({
        "success": True,
        "data": data
    })


# =====================================================
# INSERT NILAI RUJUKAN
# =====================================================
@master_lab_api.route("/rujukan/create", methods=["POST"])
def create_rujukan():

    data = request.get_json()

    db = get_db()
    cur = db.cursor()

    cur.execute("""
        INSERT INTO lab_nilai_rujukan_mst
        (
            lab_pemeriksaan_detail_id,
            jenis_kelamin,
            lab_usia_id,
            nilai_min,
            nilai_max
        )
        VALUES (%s,%s,%s,%s,%s)
    """, (
        data["lab_pemeriksaan_detail_id"],
        data["jenis_kelamin"],
        data["lab_usia_id"],
        data["nilai_min"],
        data["nilai_max"]
    ))

    db.commit()
    cur.close()

    return jsonify({"success": True})


# =====================================================
# LIST USIA LAB
# =====================================================
@master_lab_api.route("/usia/list", methods=["GET"])
def list_usia():

    db = get_db()
    cur = db.cursor()

    cur.execute("""
        SELECT
            lab_usia_id,
            nama_usia,
            satuan_umur,
            umur_min,
            umur_max,
            status
        FROM lab_usia_mst
        ORDER BY umur_min
    """)

    rows = cur.fetchall()

    data = []

    for r in rows:
        data.append({
            "lab_usia_id": r[0],
            "nama": r[1],
            "satuan": r[2],
            "umur_min": r[3],
            "umur_max": r[4],
            "status": r[5]
        })

    cur.close()

    return jsonify({
        "success": True,
        "data": data
    })


# =====================================================
# INSERT USIA LAB
# =====================================================
@master_lab_api.route("/usia/create", methods=["POST"])
def create_usia():

    data = request.get_json()

    db = get_db()
    cur = db.cursor()

    cur.execute("""
        INSERT INTO lab_usia_mst
        (
            nama_usia,
            satuan_umur,
            umur_min,
            umur_max,
            status
        )
        VALUES (%s,%s,%s,%s,%s)
    """, (
        data["nama_usia"],
        data["satuan_umur"],
        data["umur_min"],
        data["umur_max"],
        data["status"]
    ))

    db.commit()
    cur.close()

    return jsonify({"success": True})


@master_lab_api.route("/tindakan-lab", methods=["GET"])
def list_tindakan_lab():

    pemeriksaan_id = request.args.get("pemeriksaan_id", type=int)

    if not pemeriksaan_id:
        pemeriksaan_id = 0

    db = get_db()
    cur = db.cursor()

    cur.execute("""
        SELECT
            t.tindakan_id,
            t.tindakan_nama
        FROM tindakan_mst t

        JOIN tindakan_ruangan_map m
            ON m.tindakan_id = t.tindakan_id
           AND m.ruangan_id = 6
           AND m.status = true

        LEFT JOIN lab_pemeriksaan_mst p
            ON p.tindakan_id = t.tindakan_id

        WHERE
            (
                p.tindakan_id IS NULL
                OR p.lab_pemeriksaan_id = %s
            )
            AND t.status = true

        ORDER BY t.tindakan_nama
    """, (pemeriksaan_id,))

    rows = cur.fetchall()
    cur.close()

    data = []

    for r in rows:
        data.append({
            "tindakan_id": r[0],
            "tindakan_nama": r[1]
        })

    return jsonify({
        "success": True,
        "data": data
    })

# =====================================================
# LIST JENIS PEMERIKSAAN LAB
# =====================================================
@master_lab_api.route("/jenis-pemeriksaan", methods=["GET"])
def list_jenis_pemeriksaan():

    db = get_db()
    cur = db.cursor()

    cur.execute("""
        SELECT
            lab_jenis_pemeriksaan_id,
            nama_jenis
        FROM lab_jenis_pemeriksaan_mst
        WHERE status = true
        ORDER BY nama_jenis
    """)

    rows = cur.fetchall()
    cur.close()

    data = []

    for r in rows:
        data.append({
            "lab_jenis_pemeriksaan_id": r[0],
            "nama_jenis": r[1]
        })

    return jsonify({
        "success": True,
        "data": data
    })

# =====================================================
# LIST SATUAN HASIL LAB
# =====================================================
@master_lab_api.route("/satuan-hasil", methods=["GET"])
def list_satuan_hasil():

    db = get_db()
    cur = db.cursor()

    cur.execute("""
        SELECT
            lab_satuan_hasil_id,
            kode_satuan,
            nama_satuan,
            simbol_satuan
        FROM lab_satuan_hasil_mst
        WHERE status = true
        ORDER BY nama_satuan
    """)

    rows = cur.fetchall()
    cur.close()

    data = []

    for r in rows:
        data.append({
            "lab_satuan_hasil_id": r[0],
            "kode": r[1],
            "nama": r[2],
            "simbol": r[3]
        })

    return jsonify({
        "success": True,
        "data": data
    })


# =====================================================
# GET DETAIL PEMERIKSAAN
# =====================================================
@master_lab_api.route("/pemeriksaan/<int:id>", methods=["GET"])
def get_pemeriksaan(id):

    db = get_db()
    cur = db.cursor()

    # =============================
    # HEADER PEMERIKSAAN
    # =============================
    cur.execute("""
        SELECT
            p.lab_pemeriksaan_id,
            p.lab_jenis_pemeriksaan_id,
            p.nama_pemeriksaan,
            p.tindakan_id,
            t.tindakan_nama,
            p.status
        FROM lab_pemeriksaan_mst p
        LEFT JOIN tindakan_mst t
            ON t.tindakan_id = p.tindakan_id
        WHERE p.lab_pemeriksaan_id = %s
    """,(id,))

    row = cur.fetchone()

    if not row:
        return jsonify({"success":False})

    data = {
        "lab_pemeriksaan_id": row[0],
        "lab_jenis_pemeriksaan_id": row[1],
        "nama_pemeriksaan": row[2],
        "tindakan_id": row[3],
        "tindakan_nama": row[4],
        "status": row[5],
        "detail":[]
    }

    # =============================
    # DETAIL PARAMETER
    # =============================
    cur.execute("""
        SELECT
            d.lab_pemeriksaan_detail_id,
            d.kode_detail,
            d.nama_detail,
            d.lab_satuan_hasil_id,
            s.simbol_satuan
        FROM lab_pemeriksaan_detail_mst d
        LEFT JOIN lab_satuan_hasil_mst s
            ON s.lab_satuan_hasil_id = d.lab_satuan_hasil_id
        WHERE d.lab_pemeriksaan_id = %s
        AND d.status = true
        ORDER BY d.urutan_tampil
    """,(id,))

    rows = cur.fetchall()

    for r in rows:

        detail = {
            "lab_pemeriksaan_detail_id": r[0],
            "kode": r[1],
            "nama_detail": r[2],
            "lab_satuan_hasil_id": r[3],
            "satuan": r[4],
            "rujukan":[]
        }

        # =============================
        # NILAI RUJUKAN (MIN MAX)
        # =============================
        cur.execute("""
            SELECT
                n.lab_nilai_rujukan_id,
                n.jenis_kelamin,
                n.lab_usia_id,
                u.nama_usia,
                n.nilai_min,
                n.nilai_max
            FROM lab_nilai_rujukan_mst n
            JOIN lab_usia_mst u
                ON u.lab_usia_id = n.lab_usia_id
            WHERE n.lab_pemeriksaan_detail_id = %s
            ORDER BY u.umur_min
        """,(r[0],))

        rujukan_rows = cur.fetchall()

        for rr in rujukan_rows:
            detail["rujukan"].append({
                "lab_nilai_rujukan_id": rr[0],
                "jenis_kelamin": rr[1],
                "lab_usia_id": rr[2],
                "nama_usia": rr[3],
                "nilai_min": rr[4],
                "nilai_max": rr[5]
            })

        data["detail"].append(detail)

    cur.close()

    return jsonify({
        "success":True,
        "data":data
    })

@master_lab_api.route("/pemeriksaan/update", methods=["POST"])
def update_pemeriksaan():

    data = request.get_json()

    db = get_db()
    cur = db.cursor()

    try:

        # =============================
        # UPDATE HEADER PEMERIKSAAN
        # =============================
        cur.execute("""
            UPDATE lab_pemeriksaan_mst
            SET
                lab_jenis_pemeriksaan_id = %s,
                nama_pemeriksaan = %s,
                tindakan_id = %s,
                status = %s
            WHERE lab_pemeriksaan_id = %s
        """,(
            data["lab_jenis_pemeriksaan_id"],
            data["nama_pemeriksaan"],
            data["tindakan_id"],
            data["status"],
            data["lab_pemeriksaan_id"]
        ))


        # =============================
        # LOOP DETAIL PARAMETER
        # =============================
        for d in data["detail"]:

            detail_id = d.get("lab_pemeriksaan_detail_id")

            # =============================
            # INSERT PARAMETER BARU
            # =============================
            if not detail_id:

                cur.execute("""
                    INSERT INTO lab_pemeriksaan_detail_mst
                    (
                        lab_pemeriksaan_id,
                        kode_detail,
                        nama_detail,
                        lab_satuan_hasil_id,
                        urutan_tampil,
                        status
                    )
                    VALUES (%s,%s,%s,%s,1,true)
                    RETURNING lab_pemeriksaan_detail_id
                """,(
                    data["lab_pemeriksaan_id"],
                    d["kode"],
                    d["nama_detail"],
                    d["lab_satuan_hasil_id"]
                ))

                detail_id = cur.fetchone()[0]


            # =============================
            # UPDATE PARAMETER LAMA
            # =============================
            else:

                cur.execute("""
                    UPDATE lab_pemeriksaan_detail_mst
                    SET
                        kode_detail = %s,
                        nama_detail = %s,
                        lab_satuan_hasil_id = %s
                    WHERE lab_pemeriksaan_detail_id = %s
                """,(
                    d["kode"],
                    d["nama_detail"],
                    d["lab_satuan_hasil_id"],
                    detail_id
                ))


            # =============================
            # LOOP RUJUKAN
            # =============================
            for r in d["rujukan"]:

                # cek apakah rujukan sudah ada
                cur.execute("""
                    SELECT lab_nilai_rujukan_id
                    FROM lab_nilai_rujukan_mst
                    WHERE
                        lab_pemeriksaan_detail_id = %s
                        AND lab_usia_id = %s
                        AND jenis_kelamin = %s
                """,(
                    detail_id,
                    r["lab_usia_id"],
                    r["jenis_kelamin"]
                ))

                exist = cur.fetchone()


                # =============================
                # UPDATE JIKA SUDAH ADA
                # =============================
                if exist:

                    cur.execute("""
                        UPDATE lab_nilai_rujukan_mst
                        SET
                            nilai_min = %s,
                            nilai_max = %s,
                            updated_at = NOW()
                        WHERE lab_nilai_rujukan_id = %s
                    """,(
                        r["nilai_min"],
                        r["nilai_max"],
                        exist[0]
                    ))


                # =============================
                # INSERT JIKA BELUM ADA
                # =============================
                else:

                    cur.execute("""
                        INSERT INTO lab_nilai_rujukan_mst
                        (
                            lab_pemeriksaan_detail_id,
                            lab_usia_id,
                            jenis_kelamin,
                            nilai_min,
                            nilai_max
                        )
                        VALUES (%s,%s,%s,%s,%s)
                    """,(
                        detail_id,
                        r["lab_usia_id"],
                        r["jenis_kelamin"],
                        r["nilai_min"],
                        r["nilai_max"]
                    ))


        db.commit()

        return jsonify({"success":True})

    except Exception as e:

        db.rollback()

        return jsonify({
            "success":False,
            "message":str(e)
        })