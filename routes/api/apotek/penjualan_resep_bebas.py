from flask import Blueprint, jsonify, request, session
from extensions.db import get_db
from decimal import Decimal

penjualan_resep_bebas_api = Blueprint(
    "penjualan_resep_bebas_api",
    __name__,
    url_prefix="/api/apotek/penjualan-resep-bebas"
)


# ======================================
# LIST PENJUALAN RESEP BEBAS
# ======================================
@penjualan_resep_bebas_api.route("/list", methods=["GET"])
def list_penjualan_resep_bebas():

    if "users_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    db = get_db()
    cur = db.cursor()

    search = request.args.get("search")

    query = """
        SELECT
            t.obat_penjualan_bebas_id,
            t.no_penjualan,
            TO_CHAR(t.tanggal_penjualan,'YYYY-MM-DD HH24:MI'),
            t.pasien_nama,
            t.grand_total,
            u.username
        FROM obat_penjualan_bebas_trx t
        LEFT JOIN users_mst u
            ON u.users_id = t.users_id
        WHERE 1=1
    """

    params = []

    if search:
        query += """
            AND (
                t.no_penjualan ILIKE %s
                OR t.pasien_nama ILIKE %s
            )
        """
        like = f"%{search}%"
        params.extend([like, like])

    query += " ORDER BY t.tanggal_penjualan DESC LIMIT 200"

    cur.execute(query, tuple(params))
    rows = cur.fetchall()

    cur.close()

    data = []

    for r in rows:
        data.append({
            "id": r[0],
            "no_penjualan": r[1],
            "tanggal": r[2],
            "pasien": r[3],
            "total": float(r[4] or 0),
            "user": r[5]
        })

    return jsonify({
        "success": True,
        "count": len(data),
        "data": data
    })


# ======================================
# DETAIL PENJUALAN
# ======================================
@penjualan_resep_bebas_api.route("/<int:trx_id>/detail", methods=["GET"])
def detail_penjualan_resep_bebas(trx_id):

    db = get_db()
    cur = db.cursor()

    cur.execute("""
        SELECT
            obat_penjualan_bebas_id,
            no_penjualan,
            tanggal_penjualan,
            pasien_nama,
            keterangan,
            grand_total
        FROM obat_penjualan_bebas_trx
        WHERE obat_penjualan_bebas_id = %s
    """, (trx_id,))

    header = cur.fetchone()

    if not header:
        cur.close()
        return jsonify({"success": False, "message": "Data tidak ditemukan"})

    cur.execute("""
        SELECT
            d.obat_penjualan_bebas_detail_id,
            d.obat_id,
            o.nama_obat,
            d.qty,
            d.harga_satuan,
            d.harga,
            d.diskon_persen,
            d.diskon_rp,
            d.ppn_persen,
            d.ppn_rp,
            d.subtotal
        FROM obat_penjualan_bebas_detail d
        JOIN obat_mst o
            ON o.obat_id = d.obat_id
        WHERE d.obat_penjualan_bebas_id = %s
        ORDER BY d.obat_penjualan_bebas_detail_id
    """, (trx_id,))

    rows = cur.fetchall()
    cur.close()

    items = []

    for r in rows:
        items.append({
            "detail_id": r[0],
            "obat_id": r[1],
            "nama_obat": r[2],
            "qty": float(r[3]),
            "harga_satuan": float(r[4]),
            "harga": float(r[5]),
            "diskon_persen": float(r[6]),
            "diskon_rp": float(r[7]),
            "ppn_persen": float(r[8]),
            "ppn_rp": float(r[9]),
            "subtotal": float(r[10])
        })

    return jsonify({
        "success": True,
        "header": {
            "id": header[0],
            "no_penjualan": header[1],
            "tanggal": str(header[2]),
            "pasien": header[3],
            "keterangan": header[4],
            "grand_total": float(header[5] or 0)
        },
        "items": items
    })


# ======================================
# SIMPAN PENJUALAN
# ======================================
@penjualan_resep_bebas_api.route("/simpan", methods=["POST"])
def simpan_penjualan_resep_bebas():
    print("SESSION:", dict(session))

    users_id = session.get("users_id")

    if not users_id:
        return jsonify({
            "success": False,
            "message": "Session user tidak ditemukan"
        }), 401

    data = request.json

    tanggal = data.get("tanggal_penjualan")
    pasien  = data.get("pasien_nama","UMUM").strip().upper()
    ket     = data.get("keterangan", "")
    items   = data.get("detail", [])

    users_id = session["users_id"]

    db = get_db()
    cur = db.cursor()

    # ======================================
    # GENERATE NOMOR
    # ======================================
    cur.execute("""
        SELECT
        'RB-'||
        TO_CHAR(NOW(),'YYYYMMDD')||
        LPAD(COALESCE(MAX(obat_penjualan_bebas_id)+1,1)::text,4,'0')
        FROM obat_penjualan_bebas_trx
    """)

    no_penjualan = cur.fetchone()[0]

    # ======================================
    # INSERT HEADER
    # ======================================
    ruangan_id = 4
    
    cur.execute("""
    INSERT INTO obat_penjualan_bebas_trx
    (
        ruangan_farmasi_id,
        no_penjualan,
        tanggal_penjualan,
        pasien_nama,
        pasien_nohp,
        users_id,
        total_subtotal,
        total_diskon,
        total_ppn,
        grand_total,
        status
    )
    VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'SELESAI')
    RETURNING obat_penjualan_bebas_id
    """,(
        ruangan_id,
        no_penjualan,
        tanggal,
        pasien,
        "",          # pasien_nohp
        users_id,
        0,           # total_subtotal
        0,           # total_diskon
        0,           # total_ppn
        0            # grand_total (nanti diupdate)
    ))
    
    trx_id = cur.fetchone()[0]

    grand_total = Decimal("0")
    total_subtotal = Decimal("0")
    total_diskon = Decimal("0")
    total_ppn = Decimal("0")

    # ======================================
    # INSERT DETAIL
    # ======================================
    for d in items:

        subtotal = Decimal(str(d["subtotal"]))
        diskon = Decimal(str(d["diskon_rp"]))
        ppn = Decimal(str(d["ppn_rp"]))

        total_subtotal += subtotal
        total_diskon += diskon
        total_ppn += ppn
        grand_total += subtotal

        # ===============================
        # HITUNG HPP FIFO
        # ===============================
        hpp_avg = hitung_hpp_fifo(
            cur,
            d["obat_id"],
            ruangan_id,
            d["qty"]
        )

        cur.execute("""
            INSERT INTO obat_penjualan_bebas_detail
            (
                obat_penjualan_bebas_id,
                obat_id,
                qty,
                hpp_avg,
                harga_jual,
                diskon_persen,
                diskon_rp,
                ppn_persen,
                ppn_rp,
                subtotal
            )
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
        """,(
            trx_id,
            d["obat_id"],
            d["qty"],
            hpp_avg,
            d["harga"],
            d["diskon_persen"],
            d["diskon_rp"],
            d["ppn_persen"],
            d["ppn_rp"],
            d["subtotal"]
        ))


    # ======================================
    # UPDATE TOTAL
    # ======================================
    cur.execute("""
    UPDATE obat_penjualan_bebas_trx
    SET
        total_subtotal = %s,
        total_diskon = %s,
        total_ppn = %s,
        grand_total = %s
    WHERE obat_penjualan_bebas_id = %s
    """,(
        total_subtotal,
        total_diskon,
        total_ppn,
        grand_total,
        trx_id
    ))

    db.commit()

    cur.close()

    return jsonify({
        "success": True,
        "no_penjualan": no_penjualan
    })


# ======================================
# DELETE PENJUALAN
# ======================================
@penjualan_resep_bebas_api.route("/delete/<int:trx_id>", methods=["DELETE"])
def delete_penjualan_resep_bebas(trx_id):

    db = get_db()
    cur = db.cursor()

    cur.execute("""
        DELETE FROM obat_penjualan_bebas_detail
        WHERE obat_penjualan_bebas_id = %s
    """,(trx_id,))

    cur.execute("""
        DELETE FROM obat_penjualan_bebas_trx
        WHERE obat_penjualan_bebas_id = %s
    """,(trx_id,))

    db.commit()
    cur.close()

    return jsonify({
        "success": True,
        "message": "Data berhasil dihapus"
    })


@penjualan_resep_bebas_api.route("/config", methods=["GET"])
def get_config_farmasi():

    db = get_db()
    cur = db.cursor()

    cur.execute("""
        SELECT markup_persen, ppn_persen
        FROM config_farmasi
        ORDER BY config_farmasi_id DESC
        LIMIT 1
    """)

    row = cur.fetchone()

    cur.close()

    return jsonify({
        "success": True,
        "markup_persen": float(row[0] or 0),
        "ppn_persen": float(row[1] or 0)
    })

@penjualan_resep_bebas_api.route("/obat/search", methods=["GET"])
def search_obat_penjualan_bebas():

    keyword = request.args.get("q","").strip()

    if not keyword:
        return jsonify([])

    ruangan_id = 4   # ✅ HARD CODE APOTEK

    db = get_db()
    cur = db.cursor()

    cur.execute("""
        SELECT 
            o.obat_id,
            o.nama_obat,
            COALESCE(SUM(bs.qty_sisa),0) AS stok
        FROM obat_mst o
        LEFT JOIN obat_batch_stok bs
            ON bs.obat_id = o.obat_id
            AND bs.ruangan_id = %s
            AND bs.status = true
            AND bs.qty_sisa > 0
        WHERE o.nama_obat ILIKE %s
        GROUP BY o.obat_id, o.nama_obat
        ORDER BY o.nama_obat
        LIMIT 20
    """,(ruangan_id,f"%{keyword}%"))

    rows = cur.fetchall()
    cur.close()

    return jsonify([
        {
            "id": r[0],
            "nama": r[1],
            "stok": int(r[2])
        }
        for r in rows
    ])


def hitung_hpp_fifo(cur, obat_id, ruangan_id, qty):

    cur.execute("""
        SELECT qty_sisa, harga_beli
        FROM obat_batch_stok
        WHERE obat_id = %s
        AND ruangan_id = %s
        AND status = true
        AND qty_sisa > 0
        ORDER BY exp_date, tanggal_masuk ASC
    """,(obat_id,ruangan_id))

    rows = cur.fetchall()

    sisa = Decimal(str(qty))
    total_hpp = Decimal("0")

    for qty_sisa, harga_beli in rows:

        if sisa <= 0:
            break

        ambil = min(Decimal(str(qty_sisa)), sisa)

        total_hpp += ambil * Decimal(str(harga_beli))

        sisa -= ambil

    if qty == 0:
        return Decimal("0")
    if sisa > 0:
        raise Exception("Stok tidak mencukupi")

    return total_hpp / Decimal(str(qty))