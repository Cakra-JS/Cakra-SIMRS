from flask import Blueprint, jsonify, request
from extensions.db import get_db

konfigurasi_farmasi_api = Blueprint(
    "konfigurasi_farmasi_api",
    __name__,
    url_prefix="/api/gudang_farmasi/konfigurasi_farmasi"
)

# =====================================================
# GET KONFIGURASI (HANYA 1 DATA)
# =====================================================
@konfigurasi_farmasi_api.route("/get", methods=["GET"])
def get_konfigurasi():

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            config_farmasi_id,
            markup_persen,
            ppn_persen,
            markup_persen_ri,
            ppn_persen_ri,
            tuslah_rj_racikan,
            tuslah_rj_non_racikan,
            embalase_rj_racikan,
            embalase_rj_non_racikan,
            tuslah_ri_racikan,
            tuslah_ri_non_racikan,
            embalase_ri_racikan,
            embalase_ri_non_racikan
        FROM config_farmasi
        ORDER BY config_farmasi_id
        LIMIT 1
    """)

    row = cur.fetchone()

    cur.close()
    conn.close()

    if not row:
        return jsonify({
            "success": True,
            "data": None
        })

    data = {
        "config_farmasi_id": row[0],
        "markup_persen": float(row[1] or 0),
        "ppn_persen": float(row[2] or 0),
        "markup_persen_ri": float(row[3] or 0),
        "ppn_persen_ri": float(row[4] or 0),
        "tuslah_rj_racikan": float(row[5] or 0),
        "tuslah_rj_non_racikan": float(row[6] or 0),
        "embalase_rj_racikan": float(row[7] or 0),
        "embalase_rj_non_racikan": float(row[8] or 0),
        "tuslah_ri_racikan": float(row[9] or 0),
        "tuslah_ri_non_racikan": float(row[10] or 0),
        "embalase_ri_racikan": float(row[11] or 0),
        "embalase_ri_non_racikan": float(row[12] or 0),
    }

    return jsonify({
        "success": True,
        "data": data
    })


# =====================================================
# UPDATE / INSERT KONFIGURASI
# =====================================================
@konfigurasi_farmasi_api.route("/update", methods=["POST"])
def update_konfigurasi():

    conn = get_db()
    cur = conn.cursor()

    # Ambil data existing (karena hanya 1 record)
    cur.execute("""
        SELECT config_farmasi_id
        FROM config_farmasi
        ORDER BY config_farmasi_id
        LIMIT 1
    """)

    existing = cur.fetchone()

    markup_persen = request.form.get("markup_persen", 0)
    ppn_persen = request.form.get("ppn_persen", 0)

    markup_persen_ri = request.form.get("markup_persen_ri", 0)
    ppn_persen_ri = request.form.get("ppn_persen_ri", 0)

    tuslah_rj_racikan = request.form.get("tuslah_rj_racikan", 0)
    tuslah_rj_non_racikan = request.form.get("tuslah_rj_non_racikan", 0)
    embalase_rj_racikan = request.form.get("embalase_rj_racikan", 0)
    embalase_rj_non_racikan = request.form.get("embalase_rj_non_racikan", 0)

    tuslah_ri_racikan = request.form.get("tuslah_ri_racikan", 0)
    tuslah_ri_non_racikan = request.form.get("tuslah_ri_non_racikan", 0)
    embalase_ri_racikan = request.form.get("embalase_ri_racikan", 0)
    embalase_ri_non_racikan = request.form.get("embalase_ri_non_racikan", 0)

    if existing:

        cur.execute("""
            UPDATE config_farmasi SET

                markup_persen = %s,
                ppn_persen = %s,

                markup_persen_ri = %s,
                ppn_persen_ri = %s,

                tuslah_rj_racikan = %s,
                tuslah_rj_non_racikan = %s,
                embalase_rj_racikan = %s,
                embalase_rj_non_racikan = %s,

                tuslah_ri_racikan = %s,
                tuslah_ri_non_racikan = %s,
                embalase_ri_racikan = %s,
                embalase_ri_non_racikan = %s

            WHERE config_farmasi_id = %s
        """, (

            markup_persen,
            ppn_persen,

            markup_persen_ri,
            ppn_persen_ri,

            tuslah_rj_racikan,
            tuslah_rj_non_racikan,
            embalase_rj_racikan,
            embalase_rj_non_racikan,

            tuslah_ri_racikan,
            tuslah_ri_non_racikan,
            embalase_ri_racikan,
            embalase_ri_non_racikan,

            existing[0]

        ))

    else:

        cur.execute("""
            INSERT INTO config_farmasi (

                markup_persen,
                ppn_persen,

                markup_persen_ri,
                ppn_persen_ri,

                tuslah_rj_racikan,
                tuslah_rj_non_racikan,
                embalase_rj_racikan,
                embalase_rj_non_racikan,

                tuslah_ri_racikan,
                tuslah_ri_non_racikan,
                embalase_ri_racikan,
                embalase_ri_non_racikan

            ) VALUES (

                %s,%s,
                %s,%s,
                %s,%s,%s,%s,
                %s,%s,%s,%s

            )
        """, (

            markup_persen,
            ppn_persen,

            markup_persen_ri,
            ppn_persen_ri,

            tuslah_rj_racikan,
            tuslah_rj_non_racikan,
            embalase_rj_racikan,
            embalase_rj_non_racikan,

            tuslah_ri_racikan,
            tuslah_ri_non_racikan,
            embalase_ri_racikan,
            embalase_ri_non_racikan

        ))

    conn.commit()

    cur.close()
    conn.close()

    return jsonify({
        "success": True,
        "message": "Konfigurasi Farmasi berhasil disimpan."
    })