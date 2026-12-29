from flask import Blueprint, request, jsonify
from extensions.db import get_db

pemusnahan_obat_api = Blueprint(
    "pemusnahan_obat_api",
    __name__,
    url_prefix="/api/gudang_farmasi/pemusnahan_obat"
)


# =========================
# LIST TRANSAKSI
# =========================
@pemusnahan_obat_api.route("", methods=["GET"])
def get_list():

    start_date = request.args.get("start_date")
    end_date = request.args.get("end_date")
    ruangan_id = request.args.get("ruangan_id")

    conn = get_db()
    cur = conn.cursor()

    try:

        sql = """
            SELECT
                p.obat_pemusnahan_id,
                p.nomor_pemusnahan,
                p.tanggal_pemusnahan,
                r.ruangan_nama,
                u.username
            FROM obat_pemusnahan_trx p
            JOIN ruangan_mst r
                ON r.ruangan_id = p.ruangan_id
            JOIN users_mst u
                ON u.users_id = p.users_id
            WHERE p.status = true
        """

        params = []

        if start_date and end_date:
            sql += """
                AND p.tanggal_pemusnahan >= %s
                AND p.tanggal_pemusnahan < %s::date + interval '1 day'
            """
            params.extend([start_date, end_date])

        if ruangan_id:
            sql += " AND p.ruangan_id = %s"
            params.append(ruangan_id)

        sql += " ORDER BY p.tanggal_pemusnahan DESC"

        cur.execute(sql, params)

        columns = [d[0] for d in cur.description]
        rows = cur.fetchall()

        return jsonify([dict(zip(columns, r)) for r in rows])

    finally:
        cur.close()
        conn.close()


# =========================
# DETAIL PEMUSNAHAN
# =========================
@pemusnahan_obat_api.route("/detail/<int:id>", methods=["GET"])
def get_detail(id):

    conn = get_db()
    cur = conn.cursor()

    try:

        sql = """
            SELECT
                d.obat_pemusnahan_detail_id,
                d.obat_id,
                o.kode_obat,
                o.nama_obat,
                d.qty_musnah
            FROM obat_pemusnahan_detail d
            JOIN obat_mst o
                ON o.obat_id = d.obat_id
            WHERE d.obat_pemusnahan_id = %s
        """

        cur.execute(sql, [id])

        columns = [d[0] for d in cur.description]
        rows = cur.fetchall()

        return jsonify([dict(zip(columns, r)) for r in rows])

    finally:
        cur.close()
        conn.close()


# =========================
# SAVE PEMUSNAHAN
# =========================
@pemusnahan_obat_api.route("/save", methods=["POST"])
def save():

    data = request.json

    conn = get_db()
    cur = conn.cursor()

    try:

        # =========================
        # GENERATE NOMOR
        # =========================
        cur.execute("SELECT generate_nomor_pemusnahan()")
        nomor = cur.fetchone()[0]

        # =========================
        # INSERT HEADER
        # =========================
        cur.execute("""
            INSERT INTO obat_pemusnahan_trx
            (
                nomor_pemusnahan,
                tanggal_pemusnahan,
                ruangan_id,
                users_id,
                alasan_pemusnahan,
                status
            )
            VALUES (%s,%s,%s,%s,%s,true)
            RETURNING obat_pemusnahan_id
        """,(
            nomor,
            data["tanggal_pemusnahan"],
            data["ruangan_id"],
            data["users_id"],
            data.get("alasan_pemusnahan")
        ))

        pemusnahan_id = cur.fetchone()[0]

        # =========================
        # VALIDASI DETAIL
        # =========================
        if not data.get("detail"):
            raise Exception("Detail obat tidak boleh kosong")

        # =========================
        # INSERT DETAIL
        # =========================
        for d in data["detail"]:

            if not d.get("batch_id"):
                raise Exception("Batch obat tidak ditemukan")

            cur.execute("""
                INSERT INTO obat_pemusnahan_detail
                (
                    obat_pemusnahan_id,
                    obat_batch_id,
                    obat_id,
                    qty_musnah,
                    stok_sebelum,
                    stok_sesudah,
                    alasan_detail
                )
                VALUES (%s,%s,%s,%s,%s,%s,%s)
            """,(
                pemusnahan_id,
                d["batch_id"],
                d["obat_id"],
                d["qty"],
                d.get("stok_sebelum"),
                d.get("stok_sesudah"),
                d.get("alasan_detail")
            ))

        conn.commit()

        return jsonify({
            "success": True,
            "nomor": nomor,
            "id": pemusnahan_id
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


# =========================
# DELETE (SOFT DELETE)
# =========================
@pemusnahan_obat_api.route("/delete/<int:id>", methods=["DELETE"])
def delete(id):

    conn = get_db()
    cur = conn.cursor()

    try:

        cur.execute("""
            UPDATE obat_pemusnahan_trx
            SET status = false
            WHERE obat_pemusnahan_id = %s
        """,[id])

        conn.commit()

        return jsonify({"success": True})

    finally:
        cur.close()
        conn.close()



# =========================
# STOK OBAT DI RUANGAN
# =========================
@pemusnahan_obat_api.route("/stok")
def get_stok():

    obat_id = request.args.get("obat_id")
    ruangan_id = request.args.get("ruangan_id")

    conn = get_db()
    cur = conn.cursor()

    try:

        cur.execute("""
            SELECT COALESCE(SUM(qty_sisa),0)
            FROM obat_batch_stok
            WHERE obat_id = %s
            AND ruangan_id = %s
            AND status = TRUE
            AND qty_sisa > 0
        """, (obat_id, ruangan_id))

        stok = cur.fetchone()[0]

        return jsonify({
            "stok": stok
        })

    finally:
        cur.close()
        conn.close()

# =========================
# SEARCH OBAT
# =========================
@pemusnahan_obat_api.route("/search_obat")
def search_obat():

    q = request.args.get("q", "")
    ruangan_id = request.args.get("ruangan_id")

    conn = get_db()
    cur = conn.cursor()

    try:

        cur.execute("""
            SELECT
                bs.obat_batch_id,
                o.obat_id,
                o.kode_obat,
                o.nama_obat,
                bs.nomor_batch,
                bs.exp_date,
                bs.qty_sisa
            FROM obat_batch_stok bs
            JOIN obat_mst o
                ON o.obat_id = bs.obat_id
            WHERE
                bs.ruangan_id = %s
                AND bs.qty_sisa > 0
                AND bs.status = TRUE
                AND o.status = TRUE
                AND (
                    LOWER(o.nama_obat) LIKE LOWER(%s)
                    OR LOWER(o.kode_obat) LIKE LOWER(%s)
                )
            ORDER BY
                o.nama_obat,
                bs.exp_date ASC
            LIMIT 20
        """, (ruangan_id, f"%{q}%", f"%{q}%"))

        rows = cur.fetchall()

        result = []

        for r in rows:
            result.append({
                "batch_id": r[0],
                "id": r[1],
                "kode": r[2],
                "nama": r[3],
                "nomor_batch": r[4],
                "exp_date": r[5],
                "stok": float(r[6])
            })

        return jsonify(result)

    finally:
        cur.close()
        conn.close()