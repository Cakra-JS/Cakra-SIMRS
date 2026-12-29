from flask import Blueprint, request, jsonify
from extensions.db import get_db

pemakaian_obat_ruangan_api = Blueprint(
    "pemakaian_obat_ruangan_api",
    __name__,
    url_prefix="/api/gudang_farmasi/pemakaian_obat_ruangan"
)

from routes.api.akuntansi.jurnal_persediaan import (
    create_jurnal_pemakaian_ruangan_internal
)

@pemakaian_obat_ruangan_api.route("", methods=["GET"])
def get_list():

    start_date = request.args.get("start_date")
    end_date = request.args.get("end_date")
    ruangan_id = request.args.get("ruangan_id")

    conn = get_db()
    cur = conn.cursor()

    try:

        sql = """
            SELECT
                p.obat_pemakaian_ruangan_id,
                p.tanggal_pemakaian,
                r.ruangan_nama,
                p.keterangan,
                u.username
            FROM obat_pemakaian_ruangan_trx p
            JOIN ruangan_mst r
                ON r.ruangan_id = p.ruangan_id
            JOIN users_mst u
                ON u.users_id = p.users_id
            WHERE 1=1
        """

        params = []

        if start_date and end_date:
            sql += """
                AND p.tanggal_pemakaian >= %s
                AND p.tanggal_pemakaian < %s::date + interval '1 day'
            """
            params.extend([start_date, end_date])

        if ruangan_id:
            sql += " AND p.ruangan_id = %s"
            params.append(ruangan_id)

        sql += " ORDER BY p.tanggal_pemakaian DESC"

        cur.execute(sql, params)

        columns = [d[0] for d in cur.description]
        rows = cur.fetchall()

        return jsonify([dict(zip(columns, r)) for r in rows])

    finally:
        cur.close()
        conn.close()


@pemakaian_obat_ruangan_api.route("/detail/<int:id>", methods=["GET"])
def get_detail(id):

    conn = get_db()
    cur = conn.cursor()

    try:

        sql = """
            SELECT
                d.pemakaian_ruangan_detail_id,
                d.obat_id,
                o.kode_obat,
                o.nama_obat,
                d.qty_keluar
            FROM obat_pemakaian_ruangan_detail d
            JOIN obat_mst o
                ON o.obat_id = d.obat_id
            WHERE d.obat_pemakaian_ruangan_id = %s
        """

        cur.execute(sql, [id])

        columns = [d[0] for d in cur.description]
        rows = cur.fetchall()

        return jsonify([dict(zip(columns, r)) for r in rows])

    finally:
        cur.close()
        conn.close()

@pemakaian_obat_ruangan_api.route("/save", methods=["POST"])
def save():

    data = request.json

    conn = get_db()
    cur = conn.cursor()

    try:

        # ================= HEADER PEMAKAIAN =================
        cur.execute("""
            INSERT INTO obat_pemakaian_ruangan_trx
            (
                tanggal_pemakaian,
                ruangan_id,
                keterangan,
                users_id
            )
            VALUES (%s,%s,%s,%s)
            RETURNING obat_pemakaian_ruangan_id
        """, (
            data["tanggal_pemakaian"],
            data["ruangan_id"],
            data["keterangan"],
            data["users_id"]
        ))

        pemakaian_id = cur.fetchone()[0]

        # ================= DETAIL PEMAKAIAN =================
        for d in data["detail"]:

            cur.execute("""
                INSERT INTO obat_pemakaian_ruangan_detail
                (
                    obat_pemakaian_ruangan_id,
                    obat_id,
                    qty_keluar
                )
                VALUES (%s,%s,%s)
            """, (
                pemakaian_id,
                d["obat_id"],
                d["qty"]
            ))

        # =================================================
        # PROSES JURNAL PERSEDIAAN PEMAKAIAN RUANGAN
        # =================================================
        jurnal_trx_id = create_jurnal_pemakaian_ruangan_internal(
            pemakaian_id=pemakaian_id,
            created_by=data["users_id"],
            conn=conn,
            cur=cur
        )

        conn.commit()

        return jsonify({
            "success": True,
            "pemakaian_id": pemakaian_id,
            "jurnal_rekening_trx_id": jurnal_trx_id,
            "message": "Pemakaian obat ruangan dan jurnal berhasil diproses"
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


@pemakaian_obat_ruangan_api.route("/delete/<int:id>", methods=["DELETE"])
def delete(id):

    conn = get_db()
    cur = conn.cursor()

    try:

        cur.execute("""
            UPDATE obat_pemakaian_ruangan_trx
            SET status = false
            WHERE obat_pemakaian_ruangan_id = %s
        """, [id])

        conn.commit()

        return jsonify({"success": True})

    finally:
        cur.close()
        conn.close()


@pemakaian_obat_ruangan_api.route("/stok")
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


@pemakaian_obat_ruangan_api.route("/search_obat")
def search_obat():

    q = request.args.get("q", "")

    conn = get_db()
    cur = conn.cursor()

    try:

        cur.execute("""
            SELECT
                obat_id,
                kode_obat,
                nama_obat
            FROM obat_mst
            WHERE
                LOWER(nama_obat) LIKE LOWER(%s)
                OR LOWER(kode_obat) LIKE LOWER(%s)
            and status  = true
            ORDER BY nama_obat
            LIMIT 20
        """, (f"%{q}%", f"%{q}%"))

        rows = cur.fetchall()

        result = []

        for r in rows:
            result.append({
                "id": r[0],
                "kode": r[1],
                "nama": r[2]
            })

        return jsonify(result)

    finally:
        cur.close()
        conn.close()