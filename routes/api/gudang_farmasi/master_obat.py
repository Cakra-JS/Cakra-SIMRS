from flask import Blueprint, jsonify, request
from extensions.db import get_db

master_obat_api = Blueprint(
    "master_obat_api",
    __name__,
    url_prefix="/api/farmasi/master_obat"
)

# ===============================
# LIST MASTER OBAT
# ===============================
@master_obat_api.route("/list")
def list_master_obat():
    conn = get_db()
    cur = conn.cursor()

    search = request.args.get("search", "")
    status = request.args.get("status")

    where = ["1=1"]
    params = []

    if search:
        where.append("""
            (
                o.kode_obat ILIKE %s OR
                o.nama_obat ILIKE %s
            )
        """)
        params.extend([f"%{search}%", f"%{search}%"])

    if status in ["true", "false"]:
        where.append("o.status = %s")
        params.append(status == "true")

    where_sql = " AND ".join(where)

    cur.execute(f"""
        SELECT
            o.obat_id,
            o.kode_obat,
            o.nama_obat,
            oj.nama_jenis,
            ok.nama_kategori,
            o.status
        FROM obat_mst o
        LEFT JOIN obat_jenis_mst oj
            ON oj.obat_jenis_id = o.obat_jenis_id
        LEFT JOIN obat_kategori_mst ok
            ON ok.obat_kategori_id = o.obat_kategori_id
        WHERE {where_sql}
        ORDER BY o.nama_obat
    """, params)

    rows = cur.fetchall()
    cur.close()
    conn.close()

    return jsonify([
        {
            "obat_id": r[0],
            "kode_obat": r[1],
            "nama_obat": r[2],
            "jenis": r[3],
            "kategori": r[4],
            "status": r[5]
        }
        for r in rows
    ])

@master_obat_api.route("/jenis")
def list_jenis_obat():
    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT obat_jenis_id, nama_jenis
        FROM obat_jenis_mst
        WHERE status = true
        ORDER BY nama_jenis
    """)

    rows = cur.fetchall()
    cur.close()
    conn.close()

    return jsonify([
        {"id": r[0], "nama": r[1]}
        for r in rows
    ])

@master_obat_api.route("/golongan")
def list_golongan_obat():
    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT obat_golongan_id, nama_golongan
        FROM obat_golongan_mst
        WHERE status = true
        ORDER BY nama_golongan
    """)

    rows = cur.fetchall()
    cur.close()
    conn.close()

    return jsonify([
        {"id": r[0], "nama": r[1]}
        for r in rows
    ])

@master_obat_api.route("/kategori")
def list_kategori_obat():
    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT obat_kategori_id, nama_kategori
        FROM obat_kategori_mst
        WHERE status = true
        ORDER BY nama_kategori
    """)

    rows = cur.fetchall()
    cur.close()
    conn.close()

    return jsonify([
        {"id": r[0], "nama": r[1]}
        for r in rows
    ])

@master_obat_api.route("/satuan")
def list_satuan():
    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT obat_satuan_id, nama_satuan
        FROM obat_satuan_mst
        ORDER BY nama_satuan
    """)

    rows = cur.fetchall()
    cur.close()
    conn.close()

    return jsonify([
        {"id": r[0], "nama": r[1]}
        for r in rows
    ])
@master_obat_api.route("/create", methods=["POST"])
def create_obat():
    data = request.json

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        INSERT INTO obat_mst (
            kode_obat,
            nama_obat,
            obat_jenis_id,
            obat_golongan_id,
            obat_kategori_id,
            kekuatan,
            satuan_kekuatan,
            satuan_besar_id,
            satuan_kecil_id,
            konversi_satuan,
            status,
            margin
        ) VALUES (
            'OBT' || LPAD(nextval('obat_kode_seq')::text, 5, '0'),
            %s, %s, %s, %s,
            %s, %s,
            %s, %s,
            %s,
            %s,%s
        )
        RETURNING kode_obat
    """, (
        data["nama_obat"],
        data["obat_jenis_id"],
        data["obat_golongan_id"],
        data["obat_kategori_id"],
        data.get("kekuatan"),
        data.get("satuan_kekuatan"),
        data.get("satuan_besar_id"),
        data.get("satuan_kecil_id"),
        data.get("konversi_satuan", 1),
        data["status"],
        data["margin"]
    ))

    kode_obat = cur.fetchone()[0]
    conn.commit()

    cur.close()
    conn.close()

    return jsonify({
        "success": True,
        "kode_obat": kode_obat
    })


# ===============================
# DETAIL MASTER OBAT (UNTUK EDIT)
# ===============================
@master_obat_api.route("/<int:obat_id>")
def detail_master_obat(obat_id):
    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            o.obat_id,
            o.kode_obat,
            o.nama_obat,
            o.obat_jenis_id,
            o.obat_golongan_id,
            o.obat_kategori_id,
            o.kekuatan,
            o.satuan_kekuatan,
            o.satuan_besar_id,
            o.satuan_kecil_id,
            o.konversi_satuan,
            o.kfa_code,
            o.satusehat_id,
            o.status,
            o.margin
        FROM obat_mst o
        WHERE o.obat_id = %s
    """, (obat_id,))

    row = cur.fetchone()
    cur.close()
    conn.close()

    if not row:
        return jsonify({
            "success": False,
            "message": "Data obat tidak ditemukan"
        }), 404

    return jsonify({
        "success": True,
        "data": {
            "obat_id": row[0],
            "kode_obat": row[1],
            "nama_obat": row[2],
            "obat_jenis_id": row[3],
            "obat_golongan_id": row[4],
            "obat_kategori_id": row[5],
            "kekuatan": row[6],
            "satuan_kekuatan": row[7],
            "satuan_besar_id": row[8],
            "satuan_kecil_id": row[9],
            "konversi_satuan": row[10],
            "kfa_code": row[11],
            "satusehat_id": row[12],
            "status": row[13],
            "margin": row[14]
        }
    })

@master_obat_api.route("/update", methods=["POST"])
def update_obat():
    data = request.json

    if not data.get("obat_id"):
        return jsonify({
            "success": False,
            "message": "obat_id wajib"
        }), 400

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        UPDATE obat_mst SET
            nama_obat = %s,
            obat_jenis_id = %s,
            obat_golongan_id = %s,
            obat_kategori_id = %s,
            kekuatan = %s,
            satuan_kekuatan = %s,
            satuan_besar_id = %s,
            satuan_kecil_id = %s,
            konversi_satuan = %s,
            status = %s,
            margin = %s
        WHERE obat_id = %s
    """, (
        data["nama_obat"],
        data["obat_jenis_id"],
        data["obat_golongan_id"],
        data["obat_kategori_id"],
        data.get("kekuatan"),
        data.get("satuan_kekuatan"),
        data.get("satuan_besar_id"),
        data.get("satuan_kecil_id"),
        data.get("konversi_satuan", 1),
        data["status"],
        data["margin"],
        data["obat_id"]
    ))

    conn.commit()
    cur.close()
    conn.close()

    return jsonify({
        "success": True,
        "message": "Data obat berhasil diperbarui"
    })


@master_obat_api.route("/satuan/create", methods=["POST"])
def create_satuan():
    data = request.json

    nama = data.get("nama_satuan")

    if not nama:
        return jsonify({
            "success": False,
            "message": "Nama satuan wajib diisi"
        }), 400

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        INSERT INTO obat_satuan_mst (nama_satuan)
        VALUES (%s)
        RETURNING obat_satuan_id
    """, (nama,))

    satuan_id = cur.fetchone()[0]
    conn.commit()

    cur.close()
    conn.close()

    return jsonify({
        "success": True,
        "id": satuan_id,
        "nama": nama
    })