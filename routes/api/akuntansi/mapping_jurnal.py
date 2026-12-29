from flask import Blueprint, jsonify, request
from extensions.db import get_db

mapping_jurnal_api = Blueprint(
    "mapping_jurnal_api",
    __name__,
    url_prefix="/api/akuntansi/mapping_jurnal"
)
# ==========================================================
# MASTER COA
# ==========================================================

@mapping_jurnal_api.route("/master/coa", methods=["GET"])
def master_coa():

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            jurnal_coa_id,
            jurnal_coa_code,
            jurnal_coa_nama
        FROM jurnal_coa_mst
        WHERE status = TRUE
        ORDER BY jurnal_coa_code
    """)

    rows = cur.fetchall()

    result = [{
        "id": r[0],
        "nama": f"{r[1]} - {r[2]}"
    } for r in rows]

    cur.close()
    conn.close()

    return jsonify({
        "success": True,
        "data": result
    })


# ==========================================================
# MASTER TINDAKAN RUANGAN
# ==========================================================

@mapping_jurnal_api.route("/master/tindakan_ruangan", methods=["GET"])
def master_tindakan_ruangan():

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            trm.tindakan_ruangan_map_id,
            rm.ruangan_nama,
            tm.tindakan_nama
        FROM tindakan_ruangan_map trm
        JOIN ruangan_mst rm
            ON trm.ruangan_id = rm.ruangan_id
        JOIN tindakan_mst tm
            ON trm.tindakan_id = tm.tindakan_id
        WHERE trm.status = TRUE
        ORDER BY rm.ruangan_nama, tm.tindakan_nama
    """)

    rows = cur.fetchall()

    result = [{
        "id": r[0],
        "nama": f"{r[1]} | {r[2]}"
    } for r in rows]

    cur.close()
    conn.close()

    return jsonify({
        "success": True,
        "data": result
    })


# ==========================================================
# MASTER KATEGORI OBAT
# ==========================================================

@mapping_jurnal_api.route("/master/kategori_obat", methods=["GET"])
def master_kategori_obat():

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            obat_kategori_id,
            kode_kategori,
            nama_kategori
        FROM obat_kategori_mst
        WHERE status = TRUE
        ORDER BY nama_kategori
    """)

    rows = cur.fetchall()

    result = [{
        "id": r[0],
        "nama": f"{r[1]} - {r[2]}"
    } for r in rows]

    cur.close()
    conn.close()

    return jsonify({
        "success": True,
        "data": result
    })


# ==========================================================
# MASTER TRANSAKSI PERSEDIAAN
# ==========================================================

@mapping_jurnal_api.route("/master/transaksi_persediaan", methods=["GET"])
def master_transaksi_persediaan():

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            transaksi_persediaan_id,
            transaksi_kode,
            transaksi_nama
        FROM transaksi_persediaan_mst
        WHERE status = TRUE
        ORDER BY transaksi_persediaan_id
    """)

    rows = cur.fetchall()

    result = [{
        "id": r[0],
        "nama": f"{r[1]} - {r[2]}"
    } for r in rows]

    cur.close()
    conn.close()

    return jsonify({
        "success": True,
        "data": result
    })


# ==========================================================
# LIST MAPPING TINDAKAN
# ==========================================================

@mapping_jurnal_api.route("/tindakan", methods=["GET"])
def list_tindakan():

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            trm.tindakan_ruangan_map_id,
            rm.ruangan_nama,
            tm.tindakan_nama,

            coa_d.jurnal_coa_code,
            coa_d.jurnal_coa_nama,

            coa_k.jurnal_coa_code,
            coa_k.jurnal_coa_nama,

            COALESCE(jtrm.status,FALSE)

        FROM tindakan_ruangan_map trm

        JOIN ruangan_mst rm
            ON trm.ruangan_id = rm.ruangan_id

        JOIN tindakan_mst tm
            ON trm.tindakan_id = tm.tindakan_id

        LEFT JOIN jurnal_tindakan_ruangan_map jtrm
            ON trm.tindakan_ruangan_map_id =
               jtrm.tindakan_ruangan_map_id

        LEFT JOIN jurnal_coa_mst coa_d
            ON jtrm.jurnal_coa_debit_id =
               coa_d.jurnal_coa_id

        LEFT JOIN jurnal_coa_mst coa_k
            ON jtrm.jurnal_coa_kredit_id =
               coa_k.jurnal_coa_id

        ORDER BY
            rm.ruangan_nama,
            tm.tindakan_nama
    """)

    rows = cur.fetchall()

    result = []

    for i, r in enumerate(rows, start=1):

        result.append({
            "id": r[0],
            "no": i,
            "ruangan_nama": r[1],
            "tindakan_nama": r[2],
            "coa_debit": (
                f"{r[3]} - {r[4]}" if r[3] else "-"
            ),
            "coa_kredit": (
                f"{r[5]} - {r[6]}" if r[5] else "-"
            ),
            "status": r[7]
        })

    cur.close()
    conn.close()

    return jsonify({
        "success": True,
        "data": result
    })

@mapping_jurnal_api.route("/tindakan/<int:id>", methods=["GET"])
def detail_tindakan(id):

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            trm.tindakan_ruangan_map_id,
            rm.ruangan_nama,
            COALESCE(tm.tindakan_id),
            tm.tindakan_nama,

            jtrm.jurnal_coa_debit_id,
            jtrm.jurnal_coa_kredit_id

        FROM tindakan_ruangan_map trm

        JOIN ruangan_mst rm
            ON trm.ruangan_id = rm.ruangan_id

        JOIN tindakan_mst tm
            ON trm.tindakan_id = tm.tindakan_id

        LEFT JOIN jurnal_tindakan_ruangan_map jtrm
            ON trm.tindakan_ruangan_map_id =
               jtrm.tindakan_ruangan_map_id

        WHERE trm.tindakan_ruangan_map_id = %s
    """, (id,))

    row = cur.fetchone()

    cur.close()
    conn.close()

    if not row:
        return jsonify({
            "success": False,
            "message": "Data tidak ditemukan"
        })

    return jsonify({
        "success": True,
        "data": {
            "id": row[0],
            "ruangan_nama": row[1],
            "tindakan_kode": row[2],
            "tindakan_nama": row[3],
            "jurnal_coa_debit_id": row[4],
            "jurnal_coa_kredit_id": row[5]
        }
    })

# ==========================================================
# SAVE MAPPING TINDAKAN
# ==========================================================
@mapping_jurnal_api.route("/tindakan/save", methods=["POST"])
def save_tindakan():

    conn = get_db()
    cur = conn.cursor()

    try:

        data = request.json

        tindakan_ruangan_map_id = data["tindakan_ruangan_map_id"]
        jurnal_jenis_id = data["jurnal_jenis_id"]
        jurnal_coa_debit_id = data["jurnal_coa_debit_id"]
        jurnal_coa_kredit_id = data["jurnal_coa_kredit_id"]

        # =====================================
        # CEK SUDAH ADA MAPPING ATAU BELUM
        # =====================================
        cur.execute("""
            SELECT jurnal_tindakan_ruangan_map_id
            FROM jurnal_tindakan_ruangan_map
            WHERE tindakan_ruangan_map_id = %s
        """, (tindakan_ruangan_map_id,))

        existing = cur.fetchone()

        # =====================================
        # UPDATE
        # =====================================
        if existing:

            cur.execute("""
                UPDATE jurnal_tindakan_ruangan_map
                SET
                    jurnal_jenis_id = %s,
                    jurnal_coa_debit_id = %s,
                    jurnal_coa_kredit_id = %s,
                    status = TRUE,
                    updated_at = NOW()
                WHERE tindakan_ruangan_map_id = %s
            """, (
                jurnal_jenis_id,
                jurnal_coa_debit_id,
                jurnal_coa_kredit_id,
                tindakan_ruangan_map_id
            ))

            message = "Mapping tindakan berhasil diupdate"

        # =====================================
        # INSERT
        # =====================================
        else:

            cur.execute("""
                INSERT INTO jurnal_tindakan_ruangan_map
                (
                    tindakan_ruangan_map_id,
                    jurnal_jenis_id,
                    jurnal_coa_debit_id,
                    jurnal_coa_kredit_id,
                    status,
                    created_at
                )
                VALUES
                (
                    %s,
                    %s,
                    %s,
                    %s,
                    TRUE,
                    NOW()
                )
            """, (
                tindakan_ruangan_map_id,
                jurnal_jenis_id,
                jurnal_coa_debit_id,
                jurnal_coa_kredit_id
            ))

            message = "Mapping tindakan berhasil disimpan"

        conn.commit()

        return jsonify({
            "success": True,
            "message": message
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


# ==========================================================
# LIST MAPPING PERSEDIAAN
# ==========================================================

@mapping_jurnal_api.route("/persediaan", methods=["GET"])
def list_persediaan():

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            jpm.jurnal_persediaan_map_id,

            tpm.transaksi_nama,
            okm.nama_kategori,
            rm.ruangan_nama,

            coa_d.jurnal_coa_code,
            coa_d.jurnal_coa_nama,

            coa_k.jurnal_coa_code,
            coa_k.jurnal_coa_nama,

            jpm.status

        FROM jurnal_persediaan_map jpm

        JOIN transaksi_persediaan_mst tpm
            ON jpm.transaksi_persediaan_id =
               tpm.transaksi_persediaan_id

        JOIN obat_kategori_mst okm
            ON jpm.obat_kategori_id =
               okm.obat_kategori_id

        JOIN ruangan_mst rm
            ON jpm.ruangan_id =
               rm.ruangan_id

        LEFT JOIN jurnal_coa_mst coa_d
            ON jpm.jurnal_coa_debit_id =
               coa_d.jurnal_coa_id

        LEFT JOIN jurnal_coa_mst coa_k
            ON jpm.jurnal_coa_kredit_id =
               coa_k.jurnal_coa_id

        ORDER BY
            tpm.transaksi_nama,
            okm.nama_kategori
    """)

    rows = cur.fetchall()

    result = []

    for i, r in enumerate(rows, start=1):

        result.append({
            "id": r[0],
            "no": i,
            "transaksi_nama": r[1],
            "kategori_obat": r[2],
            "ruangan_nama": r[3],
            "coa_debit": (
                f"{r[4]} - {r[5]}" if r[4] else "-"
            ),
            "coa_kredit": (
                f"{r[6]} - {r[7]}" if r[6] else "-"
            ),
            "status": r[8]
        })

    cur.close()
    conn.close()

    return jsonify({
        "success": True,
        "data": result
    })


# ==========================================================
# SAVE MAPPING PERSEDIAAN
# ==========================================================

@mapping_jurnal_api.route("/persediaan/save", methods=["POST"])
def save_persediaan():

    conn = get_db()
    cur = conn.cursor()

    try:

        data = request.json

        transaksi_persediaan_id = data["transaksi_persediaan_id"]
        obat_kategori_id = data["obat_kategori_id"]
        ruangan_id = data["ruangan_id"]
        jurnal_jenis_id = data["jurnal_jenis_id"]

        jurnal_coa_debit_id = data["jurnal_coa_debit_id"]
        jurnal_coa_kredit_id = data["jurnal_coa_kredit_id"]

        cur.execute("""
            INSERT INTO jurnal_persediaan_map
            (
                transaksi_persediaan_id,
                obat_kategori_id,
                ruangan_id,
                jurnal_jenis_id,
                jurnal_coa_debit_id,
                jurnal_coa_kredit_id,
                status
            )
            VALUES (%s,%s,%s,%s,%s,%s,TRUE)
        """, (
            transaksi_persediaan_id,
            obat_kategori_id,
            ruangan_id,
            jurnal_jenis_id,
            jurnal_coa_debit_id,
            jurnal_coa_kredit_id
        ))

        conn.commit()

        return jsonify({
            "success": True,
            "message": "Mapping persediaan berhasil disimpan"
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


# ==========================================================
# SEARCH COA
# ==========================================================

@mapping_jurnal_api.route("/coa/search", methods=["GET"])
def search_coa():

    search = request.args.get("search", "").strip()

    if not search:
        return jsonify([])

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            jurnal_coa_id,
            jurnal_coa_code,
            jurnal_coa_nama
        FROM jurnal_coa_mst
        WHERE
            status = TRUE
            AND (
                jurnal_coa_code ILIKE %s
                OR jurnal_coa_nama ILIKE %s
            )
        ORDER BY jurnal_coa_code
        LIMIT 20
    """, (
        f"%{search}%",
        f"%{search}%"
    ))

    rows = cur.fetchall()

    cur.close()
    conn.close()

    return jsonify([
        {
            "id": r[0],
            "kode": r[1],
            "nama": r[2],
            "label": f"{r[1]} - {r[2]}"
        }
        for r in rows
    ])

@mapping_jurnal_api.route("/master/jurnal_jenis", methods=["GET"])
def master_jurnal_jenis():

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            jurnal_jenis_id,
            jurnal_jenis_nama
        FROM jurnal_jenis_mst
        WHERE status = TRUE
        ORDER BY jurnal_jenis_id
    """)

    rows = cur.fetchall()

    cur.close()
    conn.close()

    return jsonify({
        "success": True,
        "data": [
            {
                "id": r[0],
                "nama": r[1]
            }
            for r in rows
        ]
    })