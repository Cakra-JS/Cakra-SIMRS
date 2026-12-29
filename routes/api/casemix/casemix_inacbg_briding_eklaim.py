from flask import Blueprint, jsonify, request, session
from extensions.db import get_db
from urllib.parse import urlparse
from datetime import datetime

from routes.api.casemix.inacbg_service import (
    inacbg_request,
    InacbgError
)

casemix_inacbg_briding_eklaim_api = Blueprint(
    "casemix_inacbg_briding_eklaim_api",
    __name__
)


# ============================================================
# HELPER VALIDASI URL
# ============================================================

def validasi_server_url(server_url):

    if not server_url:
        return False

    try:
        parsed = urlparse(server_url)

        return (
            parsed.scheme in ("http", "https")
            and bool(parsed.netloc)
        )

    except Exception:
        return False


# ============================================================
# HELPER AMBIL KONFIGURASI EKLAIM AKTIF
# Dipakai oleh API bridging berikutnya
# ============================================================

def get_config_eklaim_aktif():

    conn = get_db()
    cur = conn.cursor()

    try:

        cur.execute("""
            SELECT
                config_eklaim_id,
                server_url,
                encryption_key,
                status
            FROM config_eklaim
            WHERE status = TRUE
            ORDER BY config_eklaim_id DESC
            LIMIT 1
        """)

        row = cur.fetchone()

        if not row:
            return None

        return {
            "config_eklaim_id": row[0],
            "server_url": row[1],
            "encryption_key": row[2],
            "status": row[3]
        }

    finally:
        cur.close()
        conn.close()


# ============================================================
# HELPER CEK STATUS BRIDGING
# ============================================================

def cek_bridging_eklaim_aktif():

    config = get_config_eklaim_aktif()

    if not config:
        return None, jsonify({
            "success": False,
            "bridging_aktif": False,
            "message": "Bridging E-Klaim belum aktif. Silakan aktifkan konfigurasi terlebih dahulu."
        }), 403

    return config, None, None


# ============================================================
# GET KONFIGURASI EKLAIM
# ============================================================


@casemix_inacbg_briding_eklaim_api.route(
    "/api/casemix/inacbg/eklaim/config",
    methods=["GET"]
)
def get_config_eklaim():

    conn = get_db()
    cur = conn.cursor()

    try:

        cur.execute("""
            SELECT
                config_eklaim_id,
                server_url,
                encryption_key,
                status,
                created_at,
                updated_at
            FROM config_eklaim
            ORDER BY config_eklaim_id DESC
            LIMIT 1
        """)

        row = cur.fetchone()

        if not row:
            return jsonify({
                "success": True,
                "configured": False,
                "bridging_aktif": False,
                "message": "Konfigurasi E-Klaim belum tersedia.",
                "data": None
            }), 200

        return jsonify({
            "success": True,
            "configured": True,
            "bridging_aktif": bool(row[3]),
            "data": {
                "config_eklaim_id": row[0],
                "server_url": row[1],
                "encryption_key": row[2] or "",
                "encryption_key_tersimpan": bool(row[2]),
                "status": row[3],
                "created_at": row[4].isoformat() if row[4] else None,
                "updated_at": row[5].isoformat() if row[5] else None
            }
        }), 200

    except Exception as e:

        print("ERROR GET CONFIG EKLAIM:", str(e))

        return jsonify({
            "success": False,
            "message": "Gagal mengambil konfigurasi E-Klaim."
        }), 500

    finally:
        cur.close()
        conn.close()



# ============================================================
# SIMPAN / UPDATE KONFIGURASI EKLAIM
# ============================================================

@casemix_inacbg_briding_eklaim_api.route(
    "/api/casemix/inacbg/eklaim/config",
    methods=["POST"]
)
def simpan_config_eklaim():

    data = request.get_json(silent=True) or {}

    server_url = (data.get("server_url") or "").strip()
    encryption_key = (data.get("encryption_key") or "").strip()
    status = data.get("status", False)

    if not validasi_server_url(server_url):
        return jsonify({
            "success": False,
            "message": "Alamat server harus menggunakan URL HTTP atau HTTPS yang valid."
        }), 400

    if not isinstance(status, bool):
        return jsonify({
            "success": False,
            "message": "Status harus berupa TRUE atau FALSE."
        }), 400

    conn = get_db()
    cur = conn.cursor()

    try:

        # Ambil konfigurasi terakhir
        cur.execute("""
            SELECT config_eklaim_id, encryption_key
            FROM config_eklaim
            ORDER BY config_eklaim_id DESC
            LIMIT 1
        """)

        existing = cur.fetchone()

        if existing:

            config_id = existing[0]

            # Jika key kosong, gunakan key yang sudah tersimpan
            if not encryption_key:
                encryption_key = existing[1]

            if not encryption_key:
                return jsonify({
                    "success": False,
                    "message": "Encryption Key wajib diisi."
                }), 400

            # Nonaktifkan konfigurasi lain terlebih dahulu
            if status:
                cur.execute("""
                    UPDATE config_eklaim
                    SET status = FALSE
                    WHERE status = TRUE
                """)

            cur.execute("""
                UPDATE config_eklaim
                SET
                    server_url = %s,
                    encryption_key = %s,
                    status = %s,
                    updated_at = CURRENT_TIMESTAMP
                WHERE config_eklaim_id = %s
            """, (
                server_url,
                encryption_key,
                status,
                config_id
            ))

        else:

            if not encryption_key:
                return jsonify({
                    "success": False,
                    "message": "Encryption Key wajib diisi."
                }), 400

            cur.execute("""
                INSERT INTO config_eklaim (
                    server_url,
                    encryption_key,
                    status
                )
                VALUES (%s, %s, %s)
            """, (
                server_url,
                encryption_key,
                status
            ))

        conn.commit()

        return jsonify({
            "success": True,
            "message": "Konfigurasi E-Klaim berhasil disimpan.",
            "bridging_aktif": status
        }), 200

    except Exception as e:

        conn.rollback()

        print("ERROR SIMPAN CONFIG EKLAIM:", str(e))

        return jsonify({
            "success": False,
            "message": "Gagal menyimpan konfigurasi E-Klaim."
        }), 500

    finally:
        cur.close()
        conn.close()


# ============================================================
# UPDATE STATUS AKTIF / NONAKTIF
# ============================================================

@casemix_inacbg_briding_eklaim_api.route(
    "/api/casemix/inacbg/eklaim/status",
    methods=["PATCH"]
)
def update_status_eklaim():

    data = request.get_json(silent=True) or {}

    status = data.get("status")

    if not isinstance(status, bool):
        return jsonify({
            "success": False,
            "message": "Status harus berupa TRUE atau FALSE."
        }), 400

    conn = get_db()
    cur = conn.cursor()

    try:

        cur.execute("""
            SELECT
                config_eklaim_id,
                encryption_key
            FROM config_eklaim
            ORDER BY config_eklaim_id DESC
            LIMIT 1
        """)

        row = cur.fetchone()

        if not row:

            return jsonify({
                "success": False,
                "message": "Konfigurasi E-Klaim belum tersedia."
            }), 404

        if status and not row[1]:

            return jsonify({
                "success": False,
                "message": "Encryption Key belum tersedia."
            }), 400

        # Nonaktifkan seluruh konfigurasi aktif
        cur.execute("""
            UPDATE config_eklaim
            SET
                status = FALSE,
                updated_at = CURRENT_TIMESTAMP
            WHERE status = TRUE
        """)

        # Aktifkan konfigurasi terakhir jika diminta
        if status:

            cur.execute("""
                UPDATE config_eklaim
                SET
                    status = TRUE,
                    updated_at = CURRENT_TIMESTAMP
                WHERE config_eklaim_id = %s
            """, (row[0],))

        conn.commit()

        return jsonify({
            "success": True,
            "bridging_aktif": status,
            "message": (
                "Bridging E-Klaim berhasil diaktifkan."
                if status
                else "Bridging E-Klaim berhasil dinonaktifkan."
            )
        }), 200

    except Exception as e:

        conn.rollback()

        print("ERROR UPDATE STATUS EKLAIM:", str(e))

        return jsonify({
            "success": False,
            "message": "Gagal mengubah status bridging E-Klaim."
        }), 500

    finally:
        cur.close()
        conn.close()



# ============================================================
# TES KONEKSI WEB SERVICE E-KLAIM
# ============================================================

@casemix_inacbg_briding_eklaim_api.route(
    "/api/casemix/inacbg/eklaim/test-connection",
    methods=["POST"]
)
def test_connection_eklaim():

    try:

        # Pastikan konfigurasi aktif
        config = get_config_eklaim_aktif()

        if not config:
            return jsonify({
                "success": False,
                "bridging_aktif": False,
                "message": "Bridging E-Klaim belum diaktifkan."
            }), 403

        # Tes menggunakan pencarian diagnosis
        result = inacbg_request(
            method="search_diagnosis",
            data={
                "keyword": "A00"
            }
        )

        metadata = result.get("metadata", {})
        code = metadata.get("code")

        if str(code) == "200":

            return jsonify({
                "success": True,
                "bridging_aktif": True,
                "connection": "connected",
                "message": "Koneksi ke Web Service E-Klaim berhasil.",
                "response": result
            }), 200

        return jsonify({
            "success": False,
            "bridging_aktif": True,
            "connection": "connected",
            "message": metadata.get(
                "message",
                "Web Service merespons tetapi proses pencarian gagal."
            ),
            "response": result
        }), 400

    except InacbgError as e:

        return jsonify({
            "success": False,
            "connection": "failed",
            "message": str(e)
        }), 502

    except Exception as e:

        print("ERROR TEST CONNECTION EKLAIM:", str(e))

        return jsonify({
            "success": False,
            "connection": "failed",
            "message": "Terjadi kesalahan saat menguji koneksi E-Klaim."
        }), 500


# ============================================================
# GENERATE NOMOR PENGAJUAN KLAIM E-KLAIM
# ============================================================

@casemix_inacbg_briding_eklaim_api.route(
    "/api/casemix/inacbg/eklaim/generate-claim-number",
    methods=["POST"]
)
def generate_claim_number_eklaim():

    try:
        config = get_config_eklaim_aktif()

        if not config:
            return jsonify({
                "success": False,
                "message": "Bridging E-Klaim belum diaktifkan."
            }), 403

        result = inacbg_request(
            method="generate_claim_number"
        )

        metadata = result.get("metadata", {})

        if str(metadata.get("code")) != "200":
            return jsonify({
                "success": False,
                "message": metadata.get(
                    "message",
                    "Gagal generate nomor klaim."
                ),
                "response": result
            }), 400

        response = result.get("response", {})
        claim_number = response.get("claim_number")

        if not claim_number:
            return jsonify({
                "success": False,
                "message": "Nomor klaim tidak ditemukan pada respons E-Klaim.",
                "response": result
            }), 502

        return jsonify({
            "success": True,
            "message": "Nomor pengajuan klaim berhasil dibuat.",
            "claim_number": claim_number,
            "response": result
        }), 200

    except InacbgError as e:
        return jsonify({
            "success": False,
            "message": str(e)
        }), 502

    except Exception as e:
        print("ERROR GENERATE CLAIM NUMBER:", str(e))

        return jsonify({
            "success": False,
            "message": "Terjadi kesalahan saat generate nomor klaim."
        }), 500



@casemix_inacbg_briding_eklaim_api.route(
    "/api/casemix/inacbg/eklaim/new-claim",
    methods=["POST"]
)
def new_claim_eklaim():

    data = request.get_json(silent=True) or {}

    # ============================================================
    # AMBIL PARAMETER SESUAI MANUAL BOOK E-KLAIM
    # ============================================================

    nomor_kartu = str(data.get("nomor_kartu") or "").strip()
    nomor_sep = str(data.get("nomor_sep") or "").strip()
    nomor_rm = str(data.get("nomor_rm") or "").strip()
    nama_pasien = str(data.get("nama_pasien") or "").strip()
    tgl_lahir = str(data.get("tgl_lahir") or "").strip()
    gender = data.get("gender")

    # ============================================================
    # VALIDASI 6 PARAMETER WAJIB
    # ============================================================

    wajib = {
        "nomor_kartu": nomor_kartu,
        "nomor_sep": nomor_sep,
        "nomor_rm": nomor_rm,
        "nama_pasien": nama_pasien,
        "tgl_lahir": tgl_lahir,
        "gender": gender
    }

    kosong = [
        field for field, value in wajib.items()
        if value is None or str(value).strip() == ""
    ]

    if kosong:
        return jsonify({
            "success": False,
            "message": "Data wajib belum lengkap.",
            "fields": kosong
        }), 400

    # ============================================================
    # VALIDASI GENDER
    # 1 = LAKI-LAKI
    # 2 = PEREMPUAN
    # ============================================================

    try:
        gender = int(gender)
    except (TypeError, ValueError):
        return jsonify({
            "success": False,
            "message": "Jenis kelamin harus bernilai 1 atau 2."
        }), 400

    if gender not in (1, 2):
        return jsonify({
            "success": False,
            "message": "Jenis kelamin harus bernilai 1 atau 2."
        }), 400

    # ============================================================
    # FORMAT TANGGAL LAHIR SESUAI MANUAL BOOK
    # YYYY-MM-DD HH:MM:SS
    # ============================================================

    try:
        if "T" in tgl_lahir:
            tanggal = datetime.fromisoformat(tgl_lahir)
        elif len(tgl_lahir) == 10:
            tanggal = datetime.strptime(tgl_lahir, "%Y-%m-%d")
        else:
            tanggal = datetime.strptime(
                tgl_lahir,
                "%Y-%m-%d %H:%M:%S"
            )

        tgl_lahir = tanggal.strftime("%Y-%m-%d %H:%M:%S")

    except ValueError:
        return jsonify({
            "success": False,
            "message": "Format tanggal lahir tidak valid."
        }), 400

    # ============================================================
    # CEK KONFIGURASI E-KLAIM
    # ============================================================

    try:
        config = get_config_eklaim_aktif()

        # ========================================================
        # PAYLOAD NEW_CLAIM SESUAI MANUAL BOOK
        # HANYA 6 PARAMETER
        # ========================================================

        payload = {
            "nomor_kartu": nomor_kartu,
            "nomor_sep": nomor_sep,
            "nomor_rm": nomor_rm,
            "nama_pasien": nama_pasien,
            "tgl_lahir": tgl_lahir,
            "gender": gender
        }

        # ========================================================
        # KIRIM REQUEST
        # ========================================================

        result = inacbg_request(
            method="new_claim",
            data=payload,
            config=config
        )

        metadata = result.get("metadata", {})

        if str(metadata.get("code")) != "200":
            return jsonify({
                "success": False,
                "message": metadata.get(
                    "message",
                    "Registrasi klaim E-Klaim gagal."
                ),
                "error_no": metadata.get("error_no"),
                "duplicate": result.get("duplicate"),
                "response": result
            }), 400

        response = result.get("response", {})

        return jsonify({
            "success": True,
            "message": "Registrasi klaim E-Klaim berhasil.",
            "data": {
                "nomor_sep": nomor_sep,
                "patient_id": response.get("patient_id"),
                "admission_id": response.get("admission_id"),
                "hospital_admission_id": response.get(
                    "hospital_admission_id"
                )
            },
            "response": result
        }), 200

    except InacbgError as e:
        return jsonify({
            "success": False,
            "message": str(e)
        }), 502

    except Exception as e:
        print("ERROR NEW CLAIM EKLAIM:", str(e))

        return jsonify({
            "success": False,
            "message": "Terjadi kesalahan saat registrasi klaim E-Klaim."
        }), 500



# ============================================================
# E-KLAIM - SET CLAIM DATA
# ============================================================

@casemix_inacbg_briding_eklaim_api.route(
    "/api/casemix/inacbg/eklaim/set-claim-data",
    methods=["POST"]
)
def set_claim_data_eklaim():

    from decimal import Decimal, InvalidOperation

    data = request.get_json(silent=True) or {}

    # ========================================================
    # VALIDASI REQUEST
    # ========================================================

    nomor_sep = str(data.get("nomor_sep") or "").strip()

    if not nomor_sep:
        return jsonify({
            "success": False,
            "message": "Nomor SEP wajib diisi."
        }), 400

    payload_asli = data.get("data")

    if not isinstance(payload_asli, dict):
        return jsonify({
            "success": False,
            "message": "Data klaim tidak valid."
        }), 400

    # Salin agar data request asli tidak berubah
    payload = dict(payload_asli)

    # ========================================================
    # AMBIL NIK CODER DARI SESSION USER LOGIN
    # ========================================================

    users_id = session.get("users_id")

    if not users_id:
        return jsonify({
            "success": False,
            "message": "Session login tidak ditemukan. Silakan login ulang."
        }), 401

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                p.nik,
                p.nama_lengkap
            FROM users_mst u
            JOIN pegawai_mst p
                ON p.pegawai_id = u.pegawai_id
            WHERE u.users_id = %s
              AND u.status = TRUE
              AND LOWER(p.status) = 'true'
            LIMIT 1
        """, (users_id,))

        coder_row = cur.fetchone()

    except Exception as e:
        print("ERROR AMBIL CODER E-KLAIM:", str(e))

        return jsonify({
            "success": False,
            "message": "Gagal mengambil data coder dari database."
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()

    if not coder_row or not coder_row[0]:
        return jsonify({
            "success": False,
            "message": "NIK pegawai untuk coder E-Klaim belum tersedia."
        }), 400

    # ========================================================
    # PARAMETER UTAMA
    # ========================================================

    payload["nomor_sep"] = nomor_sep
    payload["coder_nik"] = str(coder_row[0]).strip()

    # Nama dokter DPJP berasal dari data yang dikirim frontend
    if payload.get("nama_dokter") is not None:
        payload["nama_dokter"] = str(
            payload["nama_dokter"]
        ).strip()

    # ========================================================
    # MAPPING TARIF DSMARTHEALTH KE E-KLAIM
    # ========================================================

    mapping_tarif_rs = {
        "Prosedur Non Bedah": "prosedur_non_bedah",
        "Prosedur Bedah": "prosedur_bedah",
        "Konsultasi": "konsultasi",
        "Tenaga Ahli": "tenaga_ahli",
        "Keperawatan": "keperawatan",
        "Penunjang": "penunjang",
        "Radiologi": "radiologi",
        "Laboratorium": "laboratorium",
        "Pelayanan Darah": "pelayanan_darah",
        "Rehabilitasi": "rehabilitasi",
        "Kamar / Akomodasi": "kamar",
        "Rawat Intensif": "rawat_intensif",
        "Obat": "obat",
        "Obat Kronis": "obat_kronis",
        "Obat Kemoterapi": "obat_kemoterapi",
        "Alat Kesehatan": "alkes",
        "BMHP": "bmhp",
        "Sewa Alat": "sewa_alat"
    }

    tarif_rs_asli = payload.get("tarif_rs") or {}

    if not isinstance(tarif_rs_asli, dict):
        return jsonify({
            "success": False,
            "message": "Format tarif_rs harus berupa object."
        }), 400

    tarif_rs_eklaim = {}

    try:
        for nama_asli, nama_eklaim in mapping_tarif_rs.items():

            # Mendukung input dari label DSmartHealth
            # maupun nama parameter snake_case E-Klaim.
            if nama_asli in tarif_rs_asli:
                nilai = tarif_rs_asli.get(nama_asli)
            else:
                nilai = tarif_rs_asli.get(nama_eklaim, 0)

            nilai = Decimal(str(nilai or 0))

            if not nilai.is_finite() or nilai < 0:
                raise ValueError(
                    f"Nilai tarif {nama_asli} tidak valid."
                )

            # Manual E-Klaim menggunakan nilai integer
            if nilai != nilai.to_integral_value():
                raise ValueError(
                    f"Nilai tarif {nama_asli} harus berupa bilangan bulat."
                )

            tarif_rs_eklaim[nama_eklaim] = int(nilai)

    except (InvalidOperation, ValueError, TypeError) as e:
        return jsonify({
            "success": False,
            "message": f"Data tarif RS tidak valid: {str(e)}"
        }), 400

    payload["tarif_rs"] = tarif_rs_eklaim

    # ========================================================
    # VALIDASI OBJECT PARAMETER BERTINGKAT
    # ========================================================

    validasi_object = [
        "ventilator",
        "apgar",
        "persalinan"
    ]

    for nama_parameter in validasi_object:

        if nama_parameter in payload:
            nilai = payload[nama_parameter]

            if nilai is not None and not isinstance(nilai, dict):
                return jsonify({
                    "success": False,
                    "message": (
                        f"Parameter {nama_parameter} "
                        "harus berupa object."
                    )
                }), 400

    # ========================================================
    # VALIDASI ARRAY DELIVERY PERSALINAN
    # ========================================================

    if isinstance(payload.get("persalinan"), dict):

        persalinan = payload["persalinan"]

        if "delivery" in persalinan:
            if not isinstance(persalinan["delivery"], list):
                return jsonify({
                    "success": False,
                    "message": (
                        "Parameter persalinan.delivery "
                        "harus berupa array."
                    )
                }), 400

    # ========================================================
    # LOG PAYLOAD LENGKAP
    # ========================================================

    print("==============================================")
    print("SET CLAIM DATA E-KLAIM")
    print("NOMOR SEP:", nomor_sep)
    print("CODER NIK:", payload["coder_nik"])
    print("NAMA DOKTER:", payload.get("nama_dokter"))
    print("PARAMETER DIKIRIM:", list(payload.keys()))
    print("TARIF RS:", payload["tarif_rs"])
    print("==============================================")

    # ========================================================
    # METADATA E-KLAIM
    # ========================================================

    metadata_extra = {
        "nomor_sep": nomor_sep
    }

    # ========================================================
    # KIRIM KE E-KLAIM
    # ========================================================

    try:

        config = get_config_eklaim_aktif()

        result = inacbg_request(
            method="set_claim_data",
            data=payload,
            metadata_extra=metadata_extra,
            config=config
        )

        metadata = result.get("metadata", {})

        if str(metadata.get("code")) != "200":

            return jsonify({
                "success": False,
                "message": metadata.get(
                    "message",
                    "Pengiriman data klaim E-Klaim gagal."
                ),
                "error_no": metadata.get("error_no"),
                "response": result
            }), 400

        return jsonify({
            "success": True,
            "message": metadata.get(
                "message",
                "Data klaim berhasil dikirim ke E-Klaim."
            ),
            "nomor_sep": nomor_sep,
            "parameter_dikirim": list(payload.keys()),
            "response": result
        }), 200

    except InacbgError as e:

        return jsonify({
            "success": False,
            "message": str(e)
        }), 502

    except Exception as e:

        print("ERROR SET CLAIM DATA EKLAIM:", str(e))

        return jsonify({
            "success": False,
            "message": "Terjadi kesalahan saat mengirim data klaim."
        }), 500


