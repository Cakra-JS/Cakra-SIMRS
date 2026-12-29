from flask import Blueprint, jsonify, request
from extensions.db import get_db


ambil_antrian_api = Blueprint(
    "ambil_antrian_api",
    __name__,
    url_prefix="/api/pendaftaran/ambil_antrian"
)


# ===============================
# PROFIL RS
# ===============================
@ambil_antrian_api.route("/profil_rs", methods=["GET"])
def profil_rs():

    try:

        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT nama_rs, logo_icon, logo_full
            FROM profil_rs
            LIMIT 1
        """)

        row = cur.fetchone()

        cur.close()
        conn.close()

        if not row:
            return jsonify({
                "nama_rs": "",
                "logo_icon": "",
                "logo_full": ""
            })

        return jsonify({
            "nama_rs": row[0],
            "logo_icon": row[1],
            "logo_full": row[2]
        })

    except Exception as e:
        print("🔥 ERROR PROFIL RS:", e)
        return jsonify({"status": "error", "message": str(e)}), 500



# ===============================
# ANTRIAN TERAKHIR
# ===============================
@ambil_antrian_api.route("/last", methods=["GET"])
def last_antrian():

    try:

        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT kode_antrian
            FROM antrian_trx
            WHERE tanggal = CURRENT_DATE
            ORDER BY nomor_antrian DESC
            LIMIT 1
        """)

        row = cur.fetchone()

        cur.close()
        conn.close()

        if row:
            return jsonify({
                "kode_antrian": row[0]
            })

        return jsonify({
            "kode_antrian": "P-000"
        })

    except Exception as e:
        print("🔥 ERROR LAST ANTRIAN:", e)
        return jsonify({"status": "error", "message": str(e)}), 500



# ===============================
# AMBIL ANTRIAN
# ===============================
@ambil_antrian_api.route("/ambil", methods=["POST"])
def ambil_antrian():

    try:

        conn = get_db()
        cur = conn.cursor()

        # nomor berikutnya
        cur.execute("""
            SELECT COALESCE(MAX(nomor_antrian),0) + 1
            FROM antrian_trx
            WHERE tanggal = CURRENT_DATE
        """)

        nomor = cur.fetchone()[0]

        kode = f"P-{str(nomor).zfill(3)}"

        cur.execute("""
            INSERT INTO antrian_trx
            (
                nomor_antrian,
                kode_antrian,
                tanggal,
                waktu_ambil
            )
            VALUES
            (
                %s,
                %s,
                CURRENT_DATE,
                NOW()
            )
        """, (nomor, kode))

        conn.commit()

        cur.close()
        conn.close()

        return jsonify({
            "success": True,
            "kode_antrian": kode
        })

    except Exception as e:

        print("🔥 ERROR AMBIL ANTRIAN:", e)

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500