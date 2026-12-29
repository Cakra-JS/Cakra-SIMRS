from flask import Blueprint, jsonify, request
from extensions.db import get_db
import os
from werkzeug.utils import secure_filename

konfigurasi_bpjs_api = Blueprint(
    "konfigurasi_bpjs_api",
    __name__,
    url_prefix="/api/admin/konfigurasi_bpjs"
)

# =====================================================
# GET KONFIGURASI BPJS
# =====================================================
@konfigurasi_bpjs_api.route("/get", methods=["GET"])
def get_konfigurasi():

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            configurasi_bpjs_id,

            vclaim_aktif,
            vclaim_cons_id,
            vclaim_secret_key,
            vclaim_user_key,
            vclaim_base_url,

            antrean_aktif,
            antrean_cons_id,
            antrean_secret_key,
            antrean_user_key,
            antrean_base_url,

            mjkn_aktif,
            mjkn_cons_id,
            mjkn_secret_key,
            mjkn_user_key,
            mjkn_base_url,

            aplicares_aktif,
            aplicares_cons_id,
            aplicares_secret_key,
            aplicares_user_key,
            aplicares_base_url,
            barcode_mjkn

        FROM config_bpjs
        ORDER BY configurasi_bpjs_id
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

        "configurasi_bpjs_id": row[0],

        "vclaim_aktif": row[1],
        "vclaim_cons_id": row[2] or "",
        "vclaim_secret_key": row[3] or "",
        "vclaim_user_key": row[4] or "",
        "vclaim_base_url": row[5] or "",

        "antrean_aktif": row[6],
        "antrean_cons_id": row[7] or "",
        "antrean_secret_key": row[8] or "",
        "antrean_user_key": row[9] or "",
        "antrean_base_url": row[10] or "",

        "mjkn_aktif": row[11],
        "mjkn_cons_id": row[12] or "",
        "mjkn_secret_key": row[13] or "",
        "mjkn_user_key": row[14] or "",
        "mjkn_base_url": row[15] or "",

        "aplicares_aktif": row[16],
        "aplicares_cons_id": row[17] or "",
        "aplicares_secret_key": row[18] or "",
        "aplicares_user_key": row[19] or "",
        "aplicares_base_url": row[20] or "",
        "barcode_mjkn": row[21] or ""

    }

    return jsonify({
        "success": True,
        "data": data
    })


# =====================================================
# UPDATE / INSERT KONFIGURASI BPJS
# =====================================================
@konfigurasi_bpjs_api.route("/update", methods=["POST"])
def update_konfigurasi():

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT configurasi_bpjs_id
        FROM config_bpjs
        ORDER BY configurasi_bpjs_id
        LIMIT 1
    """)

    existing = cur.fetchone()

    # =========================
    # VCLAIM
    # =========================

    vclaim_aktif = request.form.get("vclaim_aktif") == "true"
    vclaim_cons_id = request.form.get("vclaim_cons_id")
    vclaim_secret_key = request.form.get("vclaim_secret_key")
    vclaim_user_key = request.form.get("vclaim_user_key")
    vclaim_base_url = request.form.get("vclaim_base_url")

    # =========================
    # ANTREAN
    # =========================

    antrean_aktif = request.form.get("antrean_aktif") == "true"
    antrean_cons_id = request.form.get("antrean_cons_id")
    antrean_secret_key = request.form.get("antrean_secret_key")
    antrean_user_key = request.form.get("antrean_user_key")
    antrean_base_url = request.form.get("antrean_base_url")

    # =========================
    # MOBILE JKN
    # =========================

    mjkn_aktif = request.form.get("mjkn_aktif") == "true"
    mjkn_cons_id = request.form.get("mjkn_cons_id")
    mjkn_secret_key = request.form.get("mjkn_secret_key")
    mjkn_user_key = request.form.get("mjkn_user_key")
    mjkn_base_url = request.form.get("mjkn_base_url")
    # =========================
    # BARCODE MOBILE JKN
    # =========================

    UPLOAD_FOLDER_BPJS = "static/images/bpjs"
    os.makedirs(UPLOAD_FOLDER_BPJS, exist_ok=True)

    barcode_mjkn_filename = None

    if "barcode_mjkn" in request.files:

        file = request.files["barcode_mjkn"]

        if file and file.filename != "":

            filename = secure_filename(file.filename)

            file_path = os.path.join(
                UPLOAD_FOLDER_BPJS,
                filename
            )

            file.save(file_path)

            barcode_mjkn_filename = f"/static/images/bpjs/{filename}"

    # =========================
    # APLICARES
    # =========================

    aplicares_aktif = request.form.get("aplicares_aktif") == "true"
    aplicares_cons_id = request.form.get("aplicares_cons_id")
    aplicares_secret_key = request.form.get("aplicares_secret_key")
    aplicares_user_key = request.form.get("aplicares_user_key")
    aplicares_base_url = request.form.get("aplicares_base_url")


    if existing:

        cur.execute("""

            UPDATE config_bpjs SET

                vclaim_aktif=%s,
                vclaim_cons_id=%s,
                vclaim_secret_key=%s,
                vclaim_user_key=%s,
                vclaim_base_url=%s,

                antrean_aktif=%s,
                antrean_cons_id=%s,
                antrean_secret_key=%s,
                antrean_user_key=%s,
                antrean_base_url=%s,

                mjkn_aktif=%s,
                mjkn_cons_id=%s,
                mjkn_secret_key=%s,
                mjkn_user_key=%s,
                mjkn_base_url=%s,

                aplicares_aktif=%s,
                aplicares_cons_id=%s,
                aplicares_secret_key=%s,
                aplicares_user_key=%s,
                aplicares_base_url=%s,
                barcode_mjkn=%s,

                updated_at = NOW()

            WHERE configurasi_bpjs_id=%s

        """, (

            vclaim_aktif,
            vclaim_cons_id,
            vclaim_secret_key,
            vclaim_user_key,
            vclaim_base_url,

            antrean_aktif,
            antrean_cons_id,
            antrean_secret_key,
            antrean_user_key,
            antrean_base_url,

            mjkn_aktif,
            mjkn_cons_id,
            mjkn_secret_key,
            mjkn_user_key,
            mjkn_base_url,

            aplicares_aktif,
            aplicares_cons_id,
            aplicares_secret_key,
            aplicares_user_key,
            aplicares_base_url,
            barcode_mjkn_filename,

            existing[0]

        ))

    else:

        cur.execute("""

            INSERT INTO config_bpjs(

                vclaim_aktif,
                vclaim_cons_id,
                vclaim_secret_key,
                vclaim_user_key,
                vclaim_base_url,

                antrean_aktif,
                antrean_cons_id,
                antrean_secret_key,
                antrean_user_key,
                antrean_base_url,

                mjkn_aktif,
                mjkn_cons_id,
                mjkn_secret_key,
                mjkn_user_key,
                mjkn_base_url,

                aplicares_aktif,
                aplicares_cons_id,
                aplicares_secret_key,
                aplicares_user_key,
                aplicares_base_url,
                barcode_mjkn

            ) VALUES (

                %s,%s,%s,%s,%s,
                %s,%s,%s,%s,%s,
                %s,%s,%s,%s,%s,
                %s,%s,%s,%s,%s,%s

            )

        """, (

            vclaim_aktif,
            vclaim_cons_id,
            vclaim_secret_key,
            vclaim_user_key,
            vclaim_base_url,

            antrean_aktif,
            antrean_cons_id,
            antrean_secret_key,
            antrean_user_key,
            antrean_base_url,

            mjkn_aktif,
            mjkn_cons_id,
            mjkn_secret_key,
            mjkn_user_key,
            mjkn_base_url,

            aplicares_aktif,
            aplicares_cons_id,
            aplicares_secret_key,
            aplicares_user_key,
            aplicares_base_url,
            barcode_mjkn_filename

        ))

    conn.commit()

    cur.close()
    conn.close()

    return jsonify({
        "success": True,
        "message": "Konfigurasi BPJS berhasil disimpan."
    })


# =====================================================
# GET DATA ANJUNGAN MANDIRI
# =====================================================
@konfigurasi_bpjs_api.route("/anjungan/get", methods=["GET"])
def get_anjungan():

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            anjungan_id,
            anjungan_kode,
            anjungan_nama,
            ip_address,
            port,
            lokasi,
            is_aktif
        FROM anjungan_mst
        ORDER BY anjungan_id
    """)

    rows = cur.fetchall()

    cur.close()
    conn.close()

    data = []

    for row in rows:

        data.append({

            "anjungan_id": row[0],
            "anjungan_kode": row[1],
            "anjungan_nama": row[2],
            "ip_address": row[3],
            "port": row[4],
            "lokasi": row[5],
            "is_aktif": row[6]

        })

    return jsonify({
        "success": True,
        "data": data
    })

# =====================================================
# SIMPAN / UPDATE ANJUNGAN MANDIRI
# =====================================================
@konfigurasi_bpjs_api.route("/anjungan/save", methods=["POST"])
def save_anjungan():

    conn = get_db()
    cur = conn.cursor()

    anjungan_id   = request.form.get("anjungan_id")
    anjungan_kode = request.form.get("anjungan_kode")
    anjungan_nama = request.form.get("anjungan_nama")
    ip_address    = request.form.get("ip_address")
    port          = request.form.get("port")
    lokasi        = request.form.get("lokasi")
    is_aktif      = request.form.get("is_aktif") == "true"

    # ===============================
    # UPDATE
    # ===============================
    if anjungan_id:

        cur.execute("""

            UPDATE anjungan_mst
               SET anjungan_kode = %s,
                   anjungan_nama = %s,
                   ip_address    = %s,
                   port          = %s,
                   lokasi        = %s,
                   is_aktif      = %s,
                   update_time   = NOW()
             WHERE anjungan_id   = %s

        """, (

            anjungan_kode,
            anjungan_nama,
            ip_address,
            port,
            lokasi,
            is_aktif,
            anjungan_id

        ))

        message = "Data anjungan berhasil diperbarui."

    # ===============================
    # INSERT
    # ===============================
    else:

        cur.execute("""

            INSERT INTO anjungan_mst(

                anjungan_kode,
                anjungan_nama,
                ip_address,
                port,
                lokasi,
                is_aktif,
                create_time

            ) VALUES (

                %s,
                %s,
                %s,
                %s,
                %s,
                %s,
                NOW()

            )

        """, (

            anjungan_kode,
            anjungan_nama,
            ip_address,
            port,
            lokasi,
            is_aktif

        ))

        message = "Data anjungan berhasil disimpan."

    conn.commit()

    cur.close()
    conn.close()

    return jsonify({
        "success": True,
        "message": message
    })

# =====================================================
# HAPUS ANJUNGAN MANDIRI
# =====================================================
@konfigurasi_bpjs_api.route("/anjungan/delete", methods=["POST"])
def delete_anjungan():

    conn = get_db()
    cur = conn.cursor()

    anjungan_id = request.form.get("anjungan_id")

    if not anjungan_id:

        cur.close()
        conn.close()

        return jsonify({
            "success": False,
            "message": "ID Anjungan tidak ditemukan."
        })

    # Cek apakah data ada
    cur.execute("""
        SELECT 1
        FROM anjungan_mst
        WHERE anjungan_id = %s
    """, (anjungan_id,))

    if not cur.fetchone():

        cur.close()
        conn.close()

        return jsonify({
            "success": False,
            "message": "Data anjungan tidak ditemukan."
        })

    # Hapus data
    cur.execute("""
        DELETE FROM anjungan_mst
        WHERE anjungan_id = %s
    """, (anjungan_id,))

    conn.commit()

    cur.close()
    conn.close()

    return jsonify({
        "success": True,
        "message": "Data anjungan berhasil dihapus."
    })