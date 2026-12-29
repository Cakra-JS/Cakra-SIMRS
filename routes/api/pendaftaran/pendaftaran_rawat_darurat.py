from flask import Blueprint, jsonify, request, session
from extensions.db import get_db
from routes.api.satu_sehat.oauth_satusehat import get_token
from routes.api.satu_sehat.dokter_satusehat import find_practitioner_in_satusehat
from routes.api.satu_sehat.pasien_satusehat import find_patient_in_satusehat

pendaftaran_rawat_darurat_api = Blueprint(
    "pendaftaran_rawat_darurat_api",
    __name__,
    url_prefix="/api/pendaftaran/rawat_darurat"
)


# ================================================================
# OPTIONS KHUSUS IGD (FILTER INSTALASI_ID = 2)
# ================================================================
# ================================================================
# GET: Options KHUSUS IGD
# ================================================================
@pendaftaran_rawat_darurat_api.route("/options", methods=["GET"])
def get_options_igd():
    conn = get_db()
    cur = conn.cursor()

    # -------------------- IDENTITAS --------------------
    cur.execute("""
        SELECT identitas_id, nama_identitas
        FROM identitas_mst
        WHERE status = TRUE
        ORDER BY identitas_id;
    """)
    identitas = [{"identitas_id": r[0], "nama_identitas": r[1]} for r in cur.fetchall()]

    # -------------------- PENDIDIKAN --------------------
    cur.execute("""
        SELECT pendidikan_id, nama_pendidikan
        FROM pendidikan_mst
        WHERE status = TRUE
        ORDER BY nama_pendidikan;
    """)
    pendidikan = [{"pendidikan_id": r[0], "nama_pendidikan": r[1]} for r in cur.fetchall()]

    # -------------------- PEKERJAAN --------------------
    cur.execute("""
        SELECT pekerjaan_id, nama_pekerjaan
        FROM pekerjaan_mst
        WHERE status = TRUE
        ORDER BY nama_pekerjaan;
    """)
    pekerjaan = [{"pekerjaan_id": r[0], "nama_pekerjaan": r[1]} for r in cur.fetchall()]

    # -------------------- STATUS PERKAWINAN --------------------
    cur.execute("""
        SELECT statusperkawinan_id, nama_status
        FROM statusperkawinan_mst
        WHERE status = TRUE
        ORDER BY nama_status;
    """)
    statusperkawinan = [{"statusperkawinan_id": r[0], "nama_status": r[1]} for r in cur.fetchall()]

    # -------------------- AGAMA --------------------
    cur.execute("""
        SELECT agama_id, nama_agama
        FROM agama_mst
        WHERE status = TRUE
        ORDER BY nama_agama;
    """)
    agama = [{"agama_id": r[0], "nama_agama": r[1]} for r in cur.fetchall()]

    # 🔥 KHUSUS IGD (INI YANG BEDA)
    cur.execute("""
        SELECT ruangan_id, ruangan_nama
        FROM ruangan_mst
        WHERE status = TRUE 
        AND instalasi_id = 2
        ORDER BY ruangan_nama;
    """)
    ruangan = [{"ruangan_id": r[0], "ruangan_nama": r[1]} for r in cur.fetchall()]

    # -------------------- CARA BAYAR --------------------
    cur.execute("""
        SELECT cara_bayar_id, cara_bayar_nama
        FROM cara_bayar_mst
        WHERE status = TRUE
        ORDER BY cara_bayar_nama;
    """)
    carabayar = [{"cara_bayar_id": r[0], "cara_bayar_nama": r[1]} for r in cur.fetchall()]

    # -------------------- KASUS PENYAKIT --------------------
    cur.execute("""
        SELECT kasuspenyakit_id, kasuspenyakit_nama
        FROM kasuspenyakit_mst
        WHERE status = TRUE
        ORDER BY kasuspenyakit_nama;
    """)
    kasuspenyakit = [{"kasuspenyakit_id": r[0], "kasuspenyakit_nama": r[1]} for r in cur.fetchall()]

    cur.close()
    conn.close()

    return jsonify({
        "identitas": identitas,
        "pendidikan": pendidikan,
        "pekerjaan": pekerjaan,
        "statusperkawinan": statusperkawinan,
        "agama": agama,
        "ruangan": ruangan,  # 🔥 hanya IGD
        "carabayar": carabayar,
        "kasuspenyakit": kasuspenyakit
    })



@pendaftaran_rawat_darurat_api.route("/kunjungan/save", methods=["POST"])
def simpan_pasien_kunjungan():
    data = request.form
    print("=== DEBUG RECEIVED FORM ===")
    for k, v in request.form.items():
        print(k, "=", v)

    conn = get_db()
    cur = conn.cursor()

    try:
        nik = data.get("nomor_identitas")
        ruangan_id = data.get("ruangan_id")
        pasien_id_form = data.get("pasien_id")

        # =====================================
        # 1. CEK / INSERT PASIEN
        # =====================================
        if pasien_id_form:
            cur.execute("""
                SELECT pasien_id, no_rm
                FROM pasien_mst
                WHERE pasien_id = %s
            """, (pasien_id_form,))
            pasien_lama = cur.fetchone()
        else:
            cur.execute("""
                SELECT pasien_id, no_rm
                FROM pasien_mst
                WHERE nomor_identitas = %s
            """, (nik,))
            pasien_lama = cur.fetchone()

        # =====================================
        # PASIEN LAMA
        # =====================================
        if pasien_lama:
            pasien_id, nomor_rm = pasien_lama
            status_pengunjung = "PASIEN LAMA"

            # ✅ UPDATE DATA PASIEN (INI SAJA YANG DITAMBAHKAN)
            cur.execute("""
                UPDATE pasien_mst SET
                    identitas_id        = %s,
                    nomor_identitas     = %s,
                    nama_lengkap        = %s,
                    jenis_kelamin       = %s,
                    tempat_lahir        = %s,
                    tanggal_lahir       = %s,
                    alamat              = %s,
                    kelurahan_id        = %s,
                    no_telepon          = %s,
                    pendidikan_id       = %s,
                    pekerjaan_id        = %s,
                    statusperkawinan_id = %s,
                    agama_id            = %s,
                    golongan_darah      = %s,
                    nama_ibu            = %s
                WHERE pasien_id = %s
            """, (
                data.get("identitas_id"),
                data.get("nomor_identitas"),
                data.get("nama_lengkap"),
                data.get("jenis_kelamin"),
                data.get("tempat_lahir"),
                data.get("tanggal_lahir"),
                data.get("alamat"),
                data.get("kelurahan_id"),
                data.get("no_telepon"),
                data.get("pendidikan_id"),
                data.get("pekerjaan_id"),
                data.get("statusperkawinan_id"),
                data.get("agama_id"),
                data.get("golongan_darah"),
                data.get("nama_ibu"),
                pasien_id
            ))

            cur.execute("""
                SELECT COUNT(*)
                FROM kunjungan_trx
                WHERE pasien_id = %s AND ruangan_id = %s
            """, (pasien_id, ruangan_id))

            status_kunjungan = (
                "KUNJUNGAN LAMA"
                if cur.fetchone()[0] > 0
                else "KUNJUNGAN BARU"
            )

        # =====================================
        # PASIEN BARU
        # =====================================
        else:
            status_pengunjung = "PASIEN BARU"
            status_kunjungan = "KUNJUNGAN BARU"

            cur.execute("""
                INSERT INTO pasien_mst (
                    identitas_id, nomor_identitas, nama_lengkap,
                    jenis_kelamin, tempat_lahir, tanggal_lahir,
                    alamat, kelurahan_id, no_telepon,
                    pendidikan_id, pekerjaan_id, statusperkawinan_id,
                    agama_id, golongan_darah, nama_ibu,
                    created_at
                )
                VALUES (
                    %(identitas_id)s, %(nomor_identitas)s, %(nama_lengkap)s,
                    %(jenis_kelamin)s, %(tempat_lahir)s, %(tanggal_lahir)s,
                    %(alamat)s, %(kelurahan_id)s, %(no_telepon)s,
                    %(pendidikan_id)s, %(pekerjaan_id)s, %(statusperkawinan_id)s,
                    %(agama_id)s, %(golongan_darah)s, %(nama_ibu)s,
                    NOW()::timestamp(0)
                )
                RETURNING pasien_id, no_rm
            """, data)

            pasien_id, nomor_rm = cur.fetchone()

        # =====================================
        # 🚫 CEK KUNJUNGAN AKTIF
        # =====================================
        cur.execute("""
            SELECT kunjungan_id, status_antrian, nomor_kunjungan,
                   k.tanggal_kunjungan, r.ruangan_nama
            FROM kunjungan_trx k
            JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
            WHERE pasien_id = %s
              AND status_antrian <> 'LUNAS'
              AND status_kunjungan <> 'BATAL'
            ORDER BY tanggal_kunjungan DESC
            LIMIT 1
        """, (pasien_id,))

        kunjungan_aktif = cur.fetchone()
        if kunjungan_aktif:
            return jsonify({
                "status": "blocked",
                "message": "Pasien masih memiliki kunjungan aktif.",
                "kunjungan_id": kunjungan_aktif[0],
                "status_antrian": kunjungan_aktif[1],
                "nomor_kunjungan": kunjungan_aktif[2],
                "tanggal_kunjungan": kunjungan_aktif[3],
                "ruangan": kunjungan_aktif[4]
            }), 400

        # =====================================
        # 2. INSERT KUNJUNGAN
        # =====================================
        cur.execute("""
            INSERT INTO kunjungan_trx (
                pasien_id, tanggal_kunjungan,
                ruangan_id, dokter_id, cara_bayar_id,
                penjamin_id, kasuspenyakit_id, users_id,
                status_pengunjung, status_kunjungan, umur,
                created_at
            ) VALUES (
                %s, %s, %s, %s, %s,
                %s, %s, %s,
                %s, %s, %s,
                NOW()::timestamp(0)
            )
            RETURNING kunjungan_id, nomor_kunjungan, nomor_antrian
        """, (
            pasien_id,
            data.get("tanggal_kunjungan"),
            ruangan_id,
            data.get("dokter_id"),
            data.get("cara_bayar_id"),
            data.get("penjamin_id"),
            data.get("kasuspenyakit_id"),
            session.get("users_id", 1),
            status_pengunjung,
            status_kunjungan,
            data.get("umur")
        ))

        kunjungan_id, nomor_kunjungan, nomor_antrian = cur.fetchone()
        conn.commit()

        # =====================================
        # 3. BRIDGING SATUSEHAT (TIDAK DIUBAH)
        # =====================================
        try:
            dokter_id = data.get("dokter_id")
            ss_practitioner_id = get_or_create_dokter_satusehat_id(conn, dokter_id)

            cur.execute("SELECT nama_dokter FROM dokter_mst WHERE dokter_id=%s", (dokter_id,))
            practitioner_name = cur.fetchone()[0]

            ss_patient_id = get_or_create_pasien_satusehat_id(
                conn, pasien_id, data.get("nomor_identitas")
            )
            patient_name = data.get("nama_lengkap")

            cur.execute("""
                SELECT satusehat_id, ruangan_nama
                FROM ruangan_mst
                WHERE ruangan_id=%s
            """, (ruangan_id,))
            ss_location_id, location_name = cur.fetchone()

            cur.execute("""
                SELECT organization_id
                FROM config_satusehat
                WHERE environment='sandbox'
                LIMIT 1
            """)
            ORG_ID = cur.fetchone()[0]

            from datetime import datetime
            dt = datetime.fromisoformat(data.get("tanggal_kunjungan"))
            encounter_time = dt.strftime("%Y-%m-%dT%H:%M:%S+07:00")

            from routes.api.satu_sehat.encounter_satusehat import (
                create_encounter_payload,
                post_encounter_to_satusehat
            )

            payload = create_encounter_payload(
                ss_patient_id,
                patient_name,
                ss_practitioner_id,
                practitioner_name,
                ss_location_id,
                location_name,
                ORG_ID,
                nomor_kunjungan,
                encounter_time
            )

            ss_encounter_id = post_encounter_to_satusehat(payload)

            if ss_encounter_id:
                cur.execute("""
                    UPDATE kunjungan_trx
                    SET satusehat_encounter_id = %s
                    WHERE kunjungan_id = %s
                """, (ss_encounter_id, kunjungan_id))
                conn.commit()

        except Exception as e:
            print("!! ERROR SATUSEHAT:", str(e))

        return jsonify({
            "status": "success",
            "pasien_id": pasien_id,
            "kunjungan_id": kunjungan_id,
            "nomor_rm": nomor_rm,
            "nomor_kunjungan": nomor_kunjungan,
            "nomor_antrian": nomor_antrian,
            "status_pengunjung": status_pengunjung,
            "status_kunjungan": status_kunjungan
        })

    except Exception as e:
        conn.rollback()
        return jsonify({"status": "error", "message": str(e)}), 500

    finally:
        cur.close()
        conn.close()


@pendaftaran_rawat_darurat_api.route("/satusehat/token-test")
def satusehat_token_test():
    from routes.api.satu_sehat.oauth_satusehat import get_token
    return {"token": get_token()}

# =======================================
#  GET / CREATE SATUSEHAT PRACTITIONER
# =======================================
def get_or_create_dokter_satusehat_id(conn, dokter_id):
    cur = conn.cursor()
    cur.execute("SELECT nik, satusehat_id FROM dokter_mst WHERE dokter_id = %s", (dokter_id,))
    row = cur.fetchone()

    if not row:
        return None

    nik, ssid = row

    # Jika sudah tersimpan → langsung pakai
    if ssid:
        return ssid

    # Cari ke SATUSEHAT
    practitioner_id = find_practitioner_in_satusehat(nik)

    if practitioner_id:
        cur.execute("""
            UPDATE dokter_mst SET satusehat_id = %s WHERE dokter_id = %s
        """, (practitioner_id, dokter_id))
        conn.commit()

    return practitioner_id


# =======================================
#  GET / CREATE SATUSEHAT PATIENT
# =======================================
def get_or_create_pasien_satusehat_id(conn, pasien_id, nik):
    cur = conn.cursor()
    cur.execute("SELECT satusehat_id FROM pasien_mst WHERE pasien_id = %s", (pasien_id,))
    row = cur.fetchone()

    # ✔ Kalau sudah tersimpan → langsung return
    if row and row[0]:
        return row[0]

    # ✔ Cari ke SATUSEHAT pakai fungsi yang SUDAH ADA
    patient_id = find_patient_in_satusehat(nik)

    if patient_id:
        cur.execute("""
            UPDATE pasien_mst SET satusehat_id = %s
            WHERE pasien_id = %s
        """, (patient_id, pasien_id))
        conn.commit()

    return patient_id

def get_hari_from_tanggal(tanggal):
    import datetime
    hari_map = {
        0: "Senin",
        1: "Selasa",
        2: "Rabu",
        3: "Kamis",
        4: "Jumat",
        5: "Sabtu",
        6: "Minggu"
    }
    dt = datetime.date.fromisoformat(tanggal)
    return hari_map[dt.weekday()]