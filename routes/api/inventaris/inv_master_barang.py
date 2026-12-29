
from flask import Blueprint, jsonify, request
from extensions.db import get_db


inv_master_barang_api = Blueprint(
    "inv_master_barang_api",
    __name__,
    url_prefix="/api/inventaris/master_barang"
)


# =====================================================
# GET LIST MASTER BARANG INVENTARIS
# =====================================================
@inv_master_barang_api.route("/list", methods=["GET"])
def list_master_barang():

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # =============================================
        # PARAMETER FILTER
        # =============================================
        q = request.args.get("q", "").strip()
        jenis_id = request.args.get("jenis_id", "").strip()
        kategori_id = request.args.get("kategori_id", "").strip()
        tipe_id = request.args.get("tipe_id", "").strip()
        status = request.args.get("status", "").strip().lower()

        where = []
        params = []

        # PENCARIAN KODE / NAMA BARANG
        if q:
            where.append("""
                (
                    b.kode_barang ILIKE %s
                    OR b.nama_barang ILIKE %s
                )
            """)
            params.extend([
                f"%{q}%",
                f"%{q}%"
            ])

        # FILTER JENIS
        if jenis_id:
            where.append("b.inv_barang_jenis_id = %s")
            params.append(jenis_id)

        # FILTER KATEGORI
        if kategori_id:
            where.append("b.inv_barang_kategori_id = %s")
            params.append(kategori_id)

        # FILTER TIPE
        if tipe_id:
            where.append("b.inv_barang_tipe_id = %s")
            params.append(tipe_id)

        # FILTER STATUS
        if status == "aktif":
            where.append("b.status = TRUE")

        elif status == "nonaktif":
            where.append("b.status = FALSE")

        where_sql = ""

        if where:
            where_sql = "WHERE " + " AND ".join(where)

        # =============================================
        # QUERY LIST BARANG
        # =============================================
        sql = f"""
            SELECT
                b.inv_barang_id,
                b.kode_barang,
                b.nama_barang,

                b.inv_barang_jenis_id,
                j.nama_jenis,

                b.inv_barang_kategori_id,
                k.nama_kategori,

                b.inv_barang_tipe_id,
                t.nama_tipe,

                b.satuan_besar_id,
                sb.nama_satuan AS satuan_besar,

                b.satuan_kecil_id,
                sk.nama_satuan AS satuan_kecil,

                b.konversi_satuan,

                b.dapat_disusutkan,

                b.inv_barang_metode_penyusutan_id,
                mp.nama_metode,

                b.inv_barang_umur_ekonomis_id,
                ue.nama_umur,
                ue.umur_ekonomis_bulan,

                b.inv_barang_nilai_residu_id,
                nr.nama_residu,
                nr.nilai_residu,

                b.status

            FROM inv_barang_mst b

            JOIN inv_barang_jenis_mst j
                ON j.inv_barang_jenis_id = b.inv_barang_jenis_id

            JOIN inv_barang_kategori_mst k
                ON k.inv_barang_kategori_id = b.inv_barang_kategori_id

            JOIN inv_barang_tipe_mst t
                ON t.inv_barang_tipe_id = b.inv_barang_tipe_id

            LEFT JOIN inv_barang_satuan_mst sb
                ON sb.inv_barang_satuan_id = b.satuan_besar_id

            LEFT JOIN inv_barang_satuan_mst sk
                ON sk.inv_barang_satuan_id = b.satuan_kecil_id

            LEFT JOIN inv_barang_metode_penyusutan_mst mp
                ON mp.inv_barang_metode_penyusutan_id =
                   b.inv_barang_metode_penyusutan_id

            LEFT JOIN inv_barang_umur_ekonomis_mst ue
                ON ue.inv_barang_umur_ekonomis_id =
                   b.inv_barang_umur_ekonomis_id

            LEFT JOIN inv_barang_nilai_residu_mst nr
                ON nr.inv_barang_nilai_residu_id =
                   b.inv_barang_nilai_residu_id

            {where_sql}

            ORDER BY
                b.nama_barang ASC,
                b.inv_barang_id ASC
        """

        cur.execute(sql, params)
        rows = cur.fetchall()

        data = []

        for r in rows:
            data.append({
                "inv_barang_id": r[0],
                "kode_barang": r[1],
                "nama_barang": r[2],

                "inv_barang_jenis_id": r[3],
                "jenis": r[4],

                "inv_barang_kategori_id": r[5],
                "kategori": r[6],

                "inv_barang_tipe_id": r[7],
                "tipe": r[8],

                "satuan_besar_id": r[9],
                "satuan_besar": r[10] or "",

                "satuan_kecil_id": r[11],
                "satuan_kecil": r[12] or "",

                "konversi_satuan": float(r[13] or 1),

                "dapat_disusutkan": r[14],
                "penyusutan": (
                    "Ya" if r[14] else "Tidak"
                ),

                "inv_barang_metode_penyusutan_id": r[15],
                "metode_penyusutan": r[16] or "",

                "inv_barang_umur_ekonomis_id": r[17],
                "umur_ekonomis": r[18] or "",
                "umur_ekonomis_bulan": r[19],

                "inv_barang_nilai_residu_id": r[20],
                "nama_residu": r[21] or "",
                "nilai_residu": float(r[22] or 0),

                "status": r[23],
                "status_label": (
                    "Aktif" if r[23] else "Nonaktif"
                )
            })

        return jsonify({
            "status": "success",
            "total": len(data),
            "data": data
        }), 200

    except Exception as e:
        print("ERROR LIST MASTER BARANG INVENTARIS:", e)

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()


# =====================================================
# GET FILTER MASTER BARANG INVENTARIS
# =====================================================
@inv_master_barang_api.route("/filter", methods=["GET"])
def filter_master_barang():

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # =============================================
        # MASTER JENIS BARANG
        # =============================================
        cur.execute("""
            SELECT
                inv_barang_jenis_id,
                kode_jenis,
                nama_jenis
            FROM inv_barang_jenis_mst
            WHERE status = TRUE
            ORDER BY nama_jenis ASC
        """)

        jenis = [
            {
                "id": r[0],
                "kode": r[1],
                "nama": r[2]
            }
            for r in cur.fetchall()
        ]

        # =============================================
        # MASTER KATEGORI
        # =============================================
        cur.execute("""
            SELECT
                inv_barang_kategori_id,
                inv_barang_jenis_id,
                kode_kategori,
                nama_kategori
            FROM inv_barang_kategori_mst
            WHERE status = TRUE
            ORDER BY nama_kategori ASC
        """)

        kategori = [
            {
                "id": r[0],
                "jenis_id": r[1],
                "kode": r[2],
                "nama": r[3]
            }
            for r in cur.fetchall()
        ]

        # =============================================
        # MASTER TIPE BARANG
        # =============================================
        cur.execute("""
            SELECT
                inv_barang_tipe_id,
                kode_tipe,
                nama_tipe
            FROM inv_barang_tipe_mst
            WHERE status = TRUE
            ORDER BY nama_tipe ASC
        """)

        tipe = [
            {
                "id": r[0],
                "kode": r[1],
                "nama": r[2]
            }
            for r in cur.fetchall()
        ]

        return jsonify({
            "status": "success",
            "data": {
                "jenis": jenis,
                "kategori": kategori,
                "tipe": tipe,
                "status": [
                    {
                        "id": "aktif",
                        "nama": "Aktif"
                    },
                    {
                        "id": "nonaktif",
                        "nama": "Nonaktif"
                    }
                ]
            }
        }), 200

    except Exception as e:
        print("ERROR FILTER MASTER BARANG INVENTARIS:", e)

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()
