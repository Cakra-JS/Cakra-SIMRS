from flask import Blueprint, jsonify, request
from extensions.db import get_db
from gtts import gTTS
import uuid
import os
from pathlib import Path

def cleanup_tts_folder(folder, max_files=10):

    folder_path = Path(folder)

    files = sorted(
        folder_path.glob("*.mp3"),
        key=lambda f: f.stat().st_mtime
    )

    while len(files) > max_files:
        files[0].unlink()
        files.pop(0)

display_antrian_pendaftaran_api = Blueprint(
    "display_antrian_pendaftaran_api",
    __name__,
    url_prefix="/api/pendaftaran/display_antrian"
)


# ===============================
# PROFIL RS
# ===============================
@display_antrian_pendaftaran_api.route("/profil_rs", methods=["GET"])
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

        print("🔥 ERROR PROFIL RS DISPLAY:", e)

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500


# ===============================
# ANTRIAN SEKARANG
# ===============================
@display_antrian_pendaftaran_api.route("/sekarang", methods=["GET"])
def antrian_sekarang():

    try:

        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
        SELECT 
            a.kode_antrian,
            l.nama_loket,
            a.waktu_panggil
        FROM antrian_trx a
        LEFT JOIN antrian_loket_mst l
            ON l.antrian_loket_id = a.antrian_loket_id
        WHERE a.tanggal = CURRENT_DATE
        AND a.status = 'dipanggil'
        ORDER BY a.waktu_panggil DESC
        LIMIT 1
        """)

        row = cur.fetchone()

        cur.close()
        conn.close()

        if row:
            return jsonify({
                "kode_antrian": row[0],
                "loket": row[1],
                "waktu_panggil": row[2].isoformat() if row[2] else None
            })

        return jsonify({
            "kode_antrian": "--",
            "loket": "--",
            "waktu_panggil": None
        })

    except Exception as e:

        print("🔥 ERROR ANTRIAN SEKARANG:", e)

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500


# ===============================
# ANTRIAN BERIKUTNYA
# ===============================
@display_antrian_pendaftaran_api.route("/berikutnya", methods=["GET"])
def antrian_berikutnya():

    try:

        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT kode_antrian
            FROM antrian_trx
            WHERE tanggal = CURRENT_DATE
            AND waktu_panggil IS NULL
            ORDER BY nomor_antrian ASC
            LIMIT 5
        """)

        rows = cur.fetchall()

        cur.close()
        conn.close()

        data = []

        for r in rows:
            data.append({
                "kode_antrian": r[0]
            })

        return jsonify(data)

    except Exception as e:

        print("🔥 ERROR ANTRIAN BERIKUTNYA:", e)

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

def angka_ke_kata(n):

    angka = [
        "", "satu", "dua", "tiga", "empat",
        "lima", "enam", "tujuh", "delapan",
        "sembilan", "sepuluh", "sebelas"
    ]

    n = int(n)

    if n < 12:
        return angka[n]

    elif n < 20:
        return angka[n-10] + " belas"

    elif n < 100:
        puluh = angka[n//10] + " puluh"
        sisa = n % 10
        return puluh if sisa == 0 else puluh + " " + angka[sisa]

    elif n < 200:
        sisa = n - 100
        return "seratus" if sisa == 0 else "seratus " + angka_ke_kata(sisa)

    elif n < 1000:
        ratus = angka[n//100] + " ratus"
        sisa = n % 100
        return ratus if sisa == 0 else ratus + " " + angka_ke_kata(sisa)

    elif n < 2000:
        sisa = n - 1000
        return "seribu" if sisa == 0 else "seribu " + angka_ke_kata(sisa)

    elif n < 1000000:
        ribu = angka_ke_kata(n//1000) + " ribu"
        sisa = n % 1000
        return ribu if sisa == 0 else ribu + " " + angka_ke_kata(sisa)

    else:
        return str(n)

@display_antrian_pendaftaran_api.route("/tts", methods=["POST"])
def generate_tts():

    data = request.json

    nomor = data.get("nomor")
    loket = data.get("loket")

    # pisahkan huruf dan angka dari kode antrian
    prefix = ''.join([c for c in nomor if c.isalpha()])
    angka = ''.join([c for c in nomor if c.isdigit()])

    angka_kata = angka_ke_kata(int(angka))

    # 🔊 teks dibuat lebih natural (ada jeda)
    text = f"""
Nomor antrian {prefix} {angka_kata}.
Silakan menuju {loket}.
"""

    filename = f"tts_{uuid.uuid4().hex}.mp3"

    folder = "static/tts/antrian_pendaftaran"

    if not os.path.exists(folder):
        os.makedirs(folder)

    filepath = os.path.join(folder, filename)

    # generate suara
    tts = gTTS(text=text.strip(), lang="id")

    tts.save(filepath)

    # hapus file lama supaya tidak menumpuk
    cleanup_tts_folder(folder, 10)

    return jsonify({
        "success": True,
        "url": f"/static/tts/antrian_pendaftaran/{filename}"
    })