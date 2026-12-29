import os
from flask import Blueprint, jsonify, request
from werkzeug.utils import secure_filename
from extensions.db import get_db

profil_rs_api = Blueprint(
    "profil_rs_api",
    __name__,
    url_prefix="/api/admin/profil_rs"
)

UPLOAD_FOLDER = "static/images/profil_rs"

# Pastikan folder upload ada
os.makedirs(UPLOAD_FOLDER, exist_ok=True)


# =====================================================
# GET PROFIL RS (HANYA 1 DATA)
# =====================================================
@profil_rs_api.route("/get", methods=["GET"])
def get_profil_rs():
    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            p.profil_rs_id,
            p.nama_rs,
            p.kode_rs,
            p.satusehat_organization_id,
            p.satusehat_version_id,
            p.alamat,
            p.kelurahan_id,
            p.latitude,
            p.longitude,
            p.logo_icon,
            p.logo_full,
            p.no_telp,
            p.email,

            -- label tampilan
            CONCAT(
                k.nama_kelurahan, ', ',
                kc.nama_kecamatan, ', ',
                kb.nama_kotakabupaten, ', ',
                pv.nama_provinsi
            ) AS kelurahan_label,

            -- 🔥 penting untuk SATUSEHAT
            k.kode_kelurahan,
            kc.kode_kecamatan,
            kb.kode_kota,
            pv.kode_provinsi,
            k.kode_pos

        FROM profil_rs p
        LEFT JOIN kelurahan_mst k ON p.kelurahan_id = k.kelurahan_id
        LEFT JOIN kecamatan_mst kc ON k.kecamatan_id = kc.kecamatan_id
        LEFT JOIN kotakabupaten_mst kb ON kc.kotakabupaten_id = kb.kotakabupaten_id
        LEFT JOIN provinsi_mst pv ON kb.provinsi_id = pv.provinsi_id
        ORDER BY p.profil_rs_id ASC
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
        "profil_rs_id": row[0],
        "nama_rs": row[1],
        "kode_rs": row[2],
        "satusehat_organization_id": row[3],
        "satusehat_version_id": row[4],
        "alamat": row[5],
        "kelurahan_id": row[6],
        "latitude": float(row[7]) if row[7] else None,
        "longitude": float(row[8]) if row[8] else None,
        "logo_icon": row[9],
        "logo_full": row[10],
        "no_telp": row[11],
        "email": row[12],
        "kelurahan_label": row[13],

        # 🔥 ini nanti dipakai buat payload SATUSEHAT
        "kode_kelurahan": row[14],
        "kode_kecamatan": row[15],
        "kode_kota": row[16],
        "kode_provinsi": row[17],
        "kode_pos": row[18],
    }

    return jsonify({
        "success": True,
        "data": data
    })
# =====================================================
# UPDATE PROFIL RS
# =====================================================
@profil_rs_api.route("/update", methods=["POST"])
def update_profil_rs():

    conn = get_db()
    cur = conn.cursor()

    # =========================
    # AMBIL DATA EXISTING
    # =========================
    cur.execute("""
        SELECT profil_rs_id, logo_icon, logo_full
        FROM profil_rs
        ORDER BY profil_rs_id ASC
        LIMIT 1
    """)
    existing = cur.fetchone()

    # =========================
    # AMBIL FORM
    # =========================
    nama_rs = request.form.get("nama_rs")
    kode_rs = request.form.get("kode_rs")
    satusehat_organization_id = request.form.get("satusehat_organization_id")
    satusehat_version_id = request.form.get("satusehat_version_id")
    alamat = request.form.get("alamat")
    latitude = request.form.get("latitude")
    longitude = request.form.get("longitude")
    kelurahan_id = request.form.get("kelurahan_id")
    no_telp = request.form.get("no_telp")
    email = request.form.get("email")

    # =========================
    # EXISTING LOGO
    # =========================
    logo_icon_filename = existing[1] if existing else None
    logo_full_filename = existing[2] if existing else None

    # =========================
    # HANDLE LOGO ICON
    # =========================
    if "logo_icon" in request.files:
        file = request.files["logo_icon"]
        if file and file.filename != "":
            filename = secure_filename(file.filename)
            file_path = os.path.join(UPLOAD_FOLDER, filename)
            file.save(file_path)

            logo_icon_filename = f"/static/images/profil_rs/{filename}"

    # =========================
    # HANDLE LOGO FULL
    # =========================
    if "logo_full" in request.files:
        file = request.files["logo_full"]
        if file and file.filename != "":
            filename = secure_filename(file.filename)
            file_path = os.path.join(UPLOAD_FOLDER, filename)
            file.save(file_path)

            logo_full_filename = f"/static/images/profil_rs/{filename}"

    # =========================
    # UPDATE
    # =========================
    if existing:
        cur.execute("""
            UPDATE profil_rs SET
                nama_rs = %s,
                kode_rs = %s,
                satusehat_organization_id = %s,
                satusehat_version_id = %s,
                alamat = %s,
                kelurahan_id = %s,
                latitude = %s,
                longitude = %s,
                no_telp = %s,
                email = %s,
                logo_icon = %s,
                logo_full = %s
            WHERE profil_rs_id = %s
        """, (
            nama_rs,
            kode_rs,
            satusehat_organization_id,
            satusehat_version_id,
            alamat,
            kelurahan_id if kelurahan_id else None,
            latitude if latitude else None,
            longitude if longitude else None,
            no_telp,
            email,
            logo_icon_filename,
            logo_full_filename,
            existing[0]
        ))

    else:
        cur.execute("""
            INSERT INTO profil_rs (
                nama_rs,
                kode_rs,
                satusehat_organization_id,
                satusehat_version_id,
                alamat,
                kelurahan_id,
                latitude,
                longitude,
                no_telp,
                email,
                logo_icon,
                logo_full
            ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
        """, (
            nama_rs,
            kode_rs,
            satusehat_organization_id,
            satusehat_version_id,
            alamat,
            kelurahan_id if kelurahan_id else None,
            latitude if latitude else None,
            longitude if longitude else None,
            no_telp,
            email,
            logo_icon_filename,
            logo_full_filename
        ))

    conn.commit()
    cur.close()
    conn.close()

    return jsonify({
        "success": True,
        "message": "Profil berhasil disimpan"
    })