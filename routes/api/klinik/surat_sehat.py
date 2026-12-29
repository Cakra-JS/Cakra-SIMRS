from flask import Blueprint, request, jsonify, session
from extensions.db import get_db
from datetime import datetime

surat_sehat_api = Blueprint("surat_sehat_api", __name__)

# ==============================
# GET DATA SURAT SEHAT
# ==============================
@surat_sehat_api.route("/api/klinik/surat-sehat/get/<int:kunjungan_id>", methods=["GET"])
def get_surat_sehat(kunjungan_id):

    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()

    try:
        # =========================
        # 1️⃣ DATA KUNJUNGAN + PASIEN + DOKTER
        # =========================
        cur.execute("""
            SELECT 
                k.kunjungan_id,              -- 0
                k.tanggal_kunjungan,         -- 1
                p.nama_lengkap,              -- 2
                p.tanggal_lahir,             -- 3
                k.umur,                      -- 4

                -- 🔥 ALAMAT PASIEN
                p.alamat,                    -- 5
                kel_pasien.nama_kelurahan,   -- 6
                kec_pasien.nama_kecamatan,   -- 7
                kota_pasien.nama_kotakabupaten, -- 8

                pm.nama_pekerjaan,           -- 9

                -- 🔥 DOKTER
                TRIM(
                    COALESCE(d.gelar_depan || ' ', '') ||
                    COALESCE(d.nama_dokter, '') ||
                    COALESCE(' ' || d.gelar_belakang, '')
                ) AS dokter,                 -- 10

                d.tanda_tangan,              -- 11

                -- 🔥 KOTA KLINIK (UNTUK TANGGAL SURAT)
                kk.nama_kotakabupaten        -- 12

            FROM kunjungan_trx k
            JOIN pasien_mst p ON p.pasien_id = k.pasien_id
            JOIN pekerjaan_mst pm ON pm.pekerjaan_id = p.pekerjaan_id
            LEFT JOIN dokter_mst d ON d.dokter_id = k.dokter_id

            -- 🔥 ALAMAT PASIEN
            LEFT JOIN kelurahan_mst kel_pasien ON kel_pasien.kelurahan_id = p.kelurahan_id
            LEFT JOIN kecamatan_mst kec_pasien ON kec_pasien.kecamatan_id = kel_pasien.kecamatan_id
            LEFT JOIN kotakabupaten_mst kota_pasien ON kota_pasien.kotakabupaten_id = kec_pasien.kotakabupaten_id

            -- 🔥 LOKASI KLINIK
            LEFT JOIN profil_rs pr ON 1=1
            LEFT JOIN kelurahan_mst kel ON kel.kelurahan_id = pr.kelurahan_id
            LEFT JOIN kecamatan_mst kec ON kec.kecamatan_id = kel.kecamatan_id
            LEFT JOIN kotakabupaten_mst kk ON kk.kotakabupaten_id = kec.kotakabupaten_id

            WHERE k.kunjungan_id = %s
        """, (kunjungan_id,))

        row = cur.fetchone()

        if not row:
            return jsonify({
                "success": False,
                "msg": "Kunjungan tidak ditemukan"
            }), 404

        # =========================
        # 2️⃣ SOAP TERAKHIR (FISIK)
        # =========================
        cur.execute("""
            SELECT 
                f.td_sistolik,
                f.td_diastolik,
                f.bb,
                f.tb,
                f.suhu,
                f.nadi,
                f.rr,
                f.saturasi,
                f.skala_nyeri,
                f.imt,
            
                kf.nama_kesadaran, -- 🔥 ambil dari master
            
                f.gcs_e,
                f.gcs_v,
                f.gcs_m,
            
                f.catatan_fisik
            FROM soap_trx s
            LEFT JOIN soap_fisik_trx f ON f.soap_id = s.soap_id
            LEFT JOIN kesadaran_fisik_mst kf ON kf.kesadaran_fisik_id = f.kesadaran_fisik_id
            WHERE s.kunjungan_id = %s
            ORDER BY s.tanggal_soap DESC
            LIMIT 1
        """, (kunjungan_id,))

        fisik = cur.fetchone()

        # =========================
        # 3️⃣ FORMAT FISIK
        # =========================
        fisik_data = {
            "td": None,
            "bb": None,
            "tb": None,
            "suhu": None,
            "nadi": None,
            "rr": None,
            "saturasi": None,
            "skala_nyeri": None,
            "imt": None,
            "kesadaran": None,
            "gcs": None,
            "keterangan": None
        }

        if fisik:
            gcs = None

            gcs_e = fisik[11]
            gcs_v = fisik[12]
            gcs_m = fisik[13]

            if gcs_e or gcs_v or gcs_m:
                gcs = f"E{gcs_e or '-'} V{gcs_v or '-'} M{gcs_m or '-'}"

            fisik_data = {
                "td": f"{fisik[0]}/{fisik[1]}" if fisik[0] and fisik[1] else None,
                "bb": fisik[2],
                "tb": fisik[3],
                "suhu": fisik[4],
                "nadi": fisik[5],
                "rr": fisik[6],
                "saturasi": fisik[7],
                "skala_nyeri": fisik[8],
                "imt": fisik[9],
                "kesadaran": fisik[10],      # ✅ sudah benar
                "gcs": gcs,                  # ✅ sudah fix
                "keterangan": fisik[14]      # 🔥 INI YANG SALAH TADI
            }

        # =========================
        # 4️⃣ FINAL RESULT
        # =========================
        
        def format_tanggal_indo(dt, kota=None):
            bulan = [
                "Januari","Februari","Maret","April","Mei","Juni",
                "Juli","Agustus","September","Oktober","November","Desember"
            ]
            tanggal = f"{dt.day} {bulan[dt.month-1]} {dt.year}"
        
            if kota:
                return f"{kota.upper()}, {tanggal}"
        
            return tanggal
        
        
        # 🔥 FORMAT ALAMAT LENGKAP
        alamat_lengkap = ", ".join(filter(None, [
            row[5],
            f"Kel. {row[6]}" if row[6] else None,
            f"Kec. {row[7]}" if row[7] else None,
            row[8]
        ]))
        
        
        result = {
            "kunjungan_id": row[0],
        
            # 🔥 kota klinik = index 12
            "tanggal": format_tanggal_indo(row[1], row[12]) if row[1] else None,
            "kota": row[12],
        
            "pasien": {
                "nama": row[2],
                "umur": row[4],
                "alamat": alamat_lengkap,   # 🔥 sudah gabungan
                "pekerjaan": row[9]
            },
        
            "dokter": row[10],
            "ttd": row[11],
        
            "fisik": fisik_data
        }
        
        return jsonify({
            "success": True,
            "data": result
        })

    except Exception as e:
        print("[ERROR SURAT SEHAT GET]:", e)
        return jsonify({
            "success": False,
            "msg": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()


# ==============================
# GET DATA SURAT SAKIT
# ==============================
@surat_sehat_api.route("/api/klinik/surat-sakit/get/<int:kunjungan_id>", methods=["GET"])
def get_surat_sakit(kunjungan_id):

    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()

    try:
        # =========================
        # 1️⃣ DATA KUNJUNGAN + PASIEN + DOKTER
        # =========================
        cur.execute("""
            SELECT 
                k.kunjungan_id,              -- 0
                k.tanggal_kunjungan,         -- 1
                p.nama_lengkap,              -- 2
                p.tanggal_lahir,             -- 3
                k.umur,                      -- 4

                -- 🔥 ALAMAT PASIEN
                p.alamat,                    -- 5
                kel_pasien.nama_kelurahan,   -- 6
                kec_pasien.nama_kecamatan,   -- 7
                kota_pasien.nama_kotakabupaten, -- 8

                pm.nama_pekerjaan,           -- 9

                -- 🔥 DOKTER
                TRIM(
                    COALESCE(d.gelar_depan || ' ', '') ||
                    COALESCE(d.nama_dokter, '') ||
                    COALESCE(' ' || d.gelar_belakang, '')
                ) AS dokter,                 -- 10

                d.tanda_tangan,              -- 11

                -- 🔥 KOTA KLINIK
                kk.nama_kotakabupaten        -- 12

            FROM kunjungan_trx k
            JOIN pasien_mst p ON p.pasien_id = k.pasien_id
            JOIN pekerjaan_mst pm ON pm.pekerjaan_id = p.pekerjaan_id
            LEFT JOIN dokter_mst d ON d.dokter_id = k.dokter_id

            -- 🔥 ALAMAT PASIEN
            LEFT JOIN kelurahan_mst kel_pasien ON kel_pasien.kelurahan_id = p.kelurahan_id
            LEFT JOIN kecamatan_mst kec_pasien ON kec_pasien.kecamatan_id = kel_pasien.kecamatan_id
            LEFT JOIN kotakabupaten_mst kota_pasien ON kota_pasien.kotakabupaten_id = kec_pasien.kotakabupaten_id

            -- 🔥 LOKASI KLINIK
            LEFT JOIN profil_rs pr ON 1=1
            LEFT JOIN kelurahan_mst kel ON kel.kelurahan_id = pr.kelurahan_id
            LEFT JOIN kecamatan_mst kec ON kec.kecamatan_id = kel.kecamatan_id
            LEFT JOIN kotakabupaten_mst kk ON kk.kotakabupaten_id = kec.kotakabupaten_id

            WHERE k.kunjungan_id = %s
        """, (kunjungan_id,))

        row = cur.fetchone()

        if not row:
            return jsonify({
                "success": False,
                "msg": "Kunjungan tidak ditemukan"
            }), 404

        # =========================
        # 2️⃣ AMBIL DIAGNOSA ICD10
        # =========================
        cur.execute("""
            SELECT di.diagnosa_x_nama
            FROM soap_trx s
            JOIN soap_diagnosa_icd10_trx d ON d.soap_id = s.soap_id
            JOIN diagnosa_x_mst di ON di.diagnosa_x_id = d.diagnosa_x_id
            WHERE s.kunjungan_id = %s
            ORDER BY s.tanggal_soap DESC
            LIMIT 1
        """, (kunjungan_id,))

        diag = cur.fetchone()
        diagnosa = diag[0] if diag else "-"

        # =========================
        # 3️⃣ FORMAT TANGGAL
        # =========================
        def format_tanggal_indo(dt, kota=None):
            bulan = [
                "Januari","Februari","Maret","April","Mei","Juni",
                "Juli","Agustus","September","Oktober","November","Desember"
            ]
            tanggal = f"{dt.day} {bulan[dt.month-1]} {dt.year}"
        
            if kota:
                return f"{kota.upper()}, {tanggal}"
        
            return tanggal

        # =========================
        # 4️⃣ FORMAT ALAMAT
        # =========================
        alamat_lengkap = ", ".join(filter(None, [
            row[5],
            f"Kel. {row[6]}" if row[6] else None,
            f"Kec. {row[7]}" if row[7] else None,
            row[8]
        ]))

        # =========================
        # 5️⃣ FINAL RESULT
        # =========================
        result = {
            "kunjungan_id": row[0],

            "tanggal": format_tanggal_indo(row[1], row[12]) if row[1] else None,
            "kota": row[12],

            "pasien": {
                "nama": row[2],
                "umur": row[4],
                "alamat": alamat_lengkap,
                "pekerjaan": row[9]
            },

            "dokter": row[10],
            "ttd": row[11],

            # 🔥 KHUSUS SURAT SAKIT
            "diagnosa": diagnosa
        }

        return jsonify({
            "success": True,
            "data": result
        })

    except Exception as e:
        print("[ERROR SURAT SAKIT GET]:", e)
        return jsonify({
            "success": False,
            "msg": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()


# ==============================
# SAVE SURAT SEHAT (SNAPSHOT)
# ==============================
@surat_sehat_api.route("/api/klinik/surat-sehat/save", methods=["POST"])
def save_surat_sehat():

    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    data = request.json
    user_id = session.get("users_id")

    conn = get_db()
    cur = conn.cursor()

    try:
        kunjungan_id = data.get("kunjungan_id")

        if not kunjungan_id:
            return jsonify({"success": False, "msg": "Kunjungan wajib diisi"}), 400

        # 🔥 HAPUS DULU (BIAR 1 KUNJUNGAN = 1 SURAT)
        cur.execute("""
            DELETE FROM surat_sehat_trx
            WHERE kunjungan_id = %s
        """, (kunjungan_id,))

        # =========================
        # INSERT BARU
        # =========================
        cur.execute("""
            INSERT INTO surat_sehat_trx
            (
                kunjungan_id,
                status_kesehatan,
                keperluan,
                catatan,
                created_by,
                created_at
            )
            VALUES (%s,%s,%s,%s,%s,NOW())
            RETURNING surat_id
        """, (
            kunjungan_id,
            data.get("status_kesehatan"),
            data.get("keperluan"),
            data.get("catatan"),
            user_id
        ))

        surat_id = cur.fetchone()[0]

        conn.commit()

        return jsonify({
            "success": True,
            "surat_id": surat_id
        })

    except Exception as e:
        conn.rollback()
        print("[ERROR SAVE SURAT SEHAT]:", e)

        return jsonify({
            "success": False,
            "msg": str(e)
        }), 400

    finally:
        cur.close()
        conn.close()