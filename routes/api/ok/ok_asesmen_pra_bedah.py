
# ============================================================
# DSMARTHEALTH
# BEDAH CENTRAL - ASESMEN PRA BEDAH
#
# File: ok_asesmen_pra_bedah.py
#
# GET  : Detail pasien, dokter, kamar dan asesmen
# POST : Simpan / update asesmen pra bedah
#
# Relasi:
# ok_rencana_operasi_trx
# pasien_mst
# kunjungan_trx
# ruangan_mst
# kamar_mst
# dokter_mst
# users_mst
# ============================================================

from flask import Blueprint, jsonify, request, session
from extensions.db import get_db

from datetime import datetime, date


ok_asesmen_pra_bedah_api = Blueprint(
    "ok_asesmen_pra_bedah_api",
    __name__,
    url_prefix="/api/ok/asesmen-pra-bedah"
)


# ============================================================
# HELPER
# ============================================================

def row_to_dict(cursor, row):

    if not row:
        return None

    columns = [desc[0] for desc in cursor.description]

    return dict(zip(columns, row))


def format_datetime(value):

    if not value:
        return None

    if isinstance(value, datetime):
        return value.strftime("%Y-%m-%dT%H:%M:%S")

    return str(value)


def format_date(value):

    if not value:
        return None

    if isinstance(value, (date, datetime)):
        return value.strftime("%Y-%m-%d")

    return str(value)


def error_response(message, status=400):

    return jsonify({
        "success": False,
        "msg": message
    }), status


def nama_dokter(gelar_depan, nama, gelar_belakang):

    bagian = []

    if gelar_depan:
        bagian.append(gelar_depan.strip())

    if nama:
        bagian.append(nama.strip())

    hasil = " ".join(bagian)

    if gelar_belakang:
        hasil += " " + gelar_belakang.strip()

    return hasil.strip()


def parse_tanggal_asesmen(value):

    if not value:
        raise ValueError("Tanggal asesmen wajib diisi.")

    try:

        value = str(value).strip()

        # Mendukung:
        # 2026-12-15T14:51
        # 2026-12-15T14:51:00
        # 2026-12-15 14:51:00

        return datetime.fromisoformat(
            value.replace("Z", "")
        )

    except (ValueError, TypeError):

        raise ValueError(
            "Format tanggal asesmen tidak valid."
        )


# ============================================================
# GET DETAIL ASESMEN PRA BEDAH
#
# GET /api/ok/asesmen-pra-bedah/detail/<order_id>
# ============================================================

@ok_asesmen_pra_bedah_api.route(
    "/detail/<int:order_id>",
    methods=["GET"]
)
def get_detail_asesmen_pra_bedah(order_id):

    if "users_id" not in session:
        return error_response(
            "Sesi login tidak ditemukan.",
            401
        )

    conn = None
    cur = None

    try:

        conn = get_db()
        cur = conn.cursor()

        # ====================================================
        # 1. CEK TRANSAKSI ASESMEN PRA BEDAH TERLEBIH DAHULU
        # ====================================================

        cur.execute("""
            SELECT
                a.ok_asesmen_pra_bedah_id,
                a.ok_rencana_operasi_id,

                a.kunjungan_id,
                a.kunjungan_inap_id,
                a.pasien_id,

                a.tanggal_asesmen,

                a.ruangan_id,
                rm.ruangan_nama,

                a.dokter_id,

                d.nama_dokter,
                d.gelar_depan,
                d.gelar_belakang,

                a.diagnosis_pra_operatif,
                a.timing_tindakan,
                a.indikasi_tindakan,
                a.rencana_tindakan,
                a.prosedur_tindakan,

                a.alternatif_lain,
                a.risiko_komplikasi_perdarahan,
                a.pemantauan_khusus_pasca_tindakan,

                a.status,

                a.users_id,
                u.username,

                a.created_at,
                a.updated_at

            FROM ok_asesmen_pra_bedah_trx a

            LEFT JOIN ruangan_mst rm
                ON rm.ruangan_id = a.ruangan_id

            LEFT JOIN dokter_mst d
                ON d.dokter_id = a.dokter_id

            LEFT JOIN users_mst u
                ON u.users_id = a.users_id

            WHERE a.ok_rencana_operasi_id = %s

            LIMIT 1

        """, (order_id,))

        asesmen = row_to_dict(
            cur,
            cur.fetchone()
        )

        # ====================================================
        # 2. FORMAT DATA TRANSAKSI JIKA SUDAH ADA
        # ====================================================

        if asesmen:

            asesmen["tanggal_asesmen"] = format_datetime(
                asesmen.get("tanggal_asesmen")
            )

            for field in (
                "created_at",
                "updated_at"
            ):

                if asesmen.get(field):
                    asesmen[field] = str(
                        asesmen[field]
                    )

            asesmen["dokter_nama"] = nama_dokter(
                asesmen.get("gelar_depan"),
                asesmen.get("nama_dokter"),
                asesmen.get("gelar_belakang")
            )

        # ====================================================
        # 3. DATA RENCANA OPERASI, PASIEN DAN RUANGAN AKTUAL
        # ====================================================

        cur.execute("""
            SELECT
                o.ok_rencana_operasi_id,
                o.ok_nomor_rencana,
                o.kunjungan_id,
                o.kunjungan_inap_id,
                o.pasien_id,
                o.ruangan_id AS ruangan_rencana_id,
                o.dokter_id,
                o.tanggal_rencana_operasi,

                p.no_rm,
                p.nama_lengkap,
                p.tanggal_lahir,
                p.alamat,

                p.kelurahan_id,
                kl.nama_kelurahan,
                kl.kode_pos,

                kc.kecamatan_id,
                kc.nama_kecamatan,

                kk.kotakabupaten_id,
                kk.nama_kotakabupaten,

                pv.provinsi_id,
                pv.nama_provinsi,

                COALESCE(
                    NULLIF(
                        CONCAT_WS(', ',
                            NULLIF(TRIM(p.alamat), ''),
                            CASE
                                WHEN kl.nama_kelurahan IS NOT NULL
                                THEN 'Kel. ' || kl.nama_kelurahan
                            END,
                            CASE
                                WHEN kc.nama_kecamatan IS NOT NULL
                                THEN 'Kec. ' || kc.nama_kecamatan
                            END,
                            kk.nama_kotakabupaten,
                            pv.nama_provinsi,
                            CASE
                                WHEN kl.kode_pos IS NOT NULL
                                THEN 'Kode Pos ' || kl.kode_pos
                            END
                        ),
                        ''
                    ),
                    ''
                ) AS alamat_lengkap,

                k.umur,

                -- RUANGAN AKTUAL PASIEN
                COALESCE(
                    ki.ruangan_id,
                    k.ruangan_id
                ) AS ruangan_id_aktual,

                r.ruangan_nama,

                d.dokter_id AS dokter_master_id,
                d.nama_dokter,
                d.gelar_depan,
                d.gelar_belakang

            FROM ok_rencana_operasi_trx o

            JOIN pasien_mst p
                ON p.pasien_id = o.pasien_id

            LEFT JOIN kelurahan_mst kl
                ON kl.kelurahan_id = p.kelurahan_id

            LEFT JOIN kecamatan_mst kc
                ON kc.kecamatan_id = kl.kecamatan_id

            LEFT JOIN kotakabupaten_mst kk
                ON kk.kotakabupaten_id = kc.kotakabupaten_id

            LEFT JOIN provinsi_mst pv
                ON pv.provinsi_id = kk.provinsi_id

            LEFT JOIN kunjungan_trx k
                ON k.kunjungan_id = o.kunjungan_id

            LEFT JOIN kunjungan_inap_trx ki
                ON ki.kunjungan_inap_id = o.kunjungan_inap_id

            LEFT JOIN ruangan_mst r
                ON r.ruangan_id = COALESCE(
                    ki.ruangan_id,
                    k.ruangan_id
                )

            LEFT JOIN dokter_mst d
                ON d.dokter_id = o.dokter_id

            WHERE o.ok_rencana_operasi_id = %s

            LIMIT 1

        """, (order_id,))

        data = row_to_dict(
            cur,
            cur.fetchone()
        )

        if not data:

            return error_response(
                "Data rencana operasi tidak ditemukan.",
                404
            )

        # ====================================================
        # 4. RESPONSE DOKTER
        # ====================================================

        dokter = {
            "dokter_id": data["dokter_master_id"],

            "nama": nama_dokter(
                data["gelar_depan"],
                data["nama_dokter"],
                data["gelar_belakang"]
            )
        }

        # ====================================================
        # 5. RESPONSE UTAMA
        # ====================================================

        return jsonify({

            "success": True,

            # FALSE = BELUM ADA TRANSAKSI
            # TRUE  = TRANSAKSI SUDAH ADA
            "exists": asesmen is not None,

            "data": {

                "ok_rencana_operasi_id":
                    data["ok_rencana_operasi_id"],

                "ok_nomor_rencana":
                    data["ok_nomor_rencana"],

                "kunjungan_id":
                    data["kunjungan_id"],

                "kunjungan_inap_id":
                    data["kunjungan_inap_id"],

                "pasien_id":
                    data["pasien_id"],

                # =========================================
                # IDENTITAS PASIEN
                # =========================================

                "pasien": {

                    "pasien_id":
                        data["pasien_id"],

                    "no_rm":
                        data["no_rm"],

                    "nama":
                        data["nama_lengkap"],

                    "tanggal_lahir":
                        format_date(
                            data["tanggal_lahir"]
                        ),

                    "umur":
                        data["umur"],

                    "alamat":
                        data["alamat_lengkap"]
                },

                # =========================================
                # INFORMASI KUNJUNGAN
                # =========================================

                "kunjungan": {

                    "kunjungan_id":
                        data["kunjungan_id"],

                    "kunjungan_inap_id":
                        data["kunjungan_inap_id"]
                },

                # =========================================
                # RUANGAN AKTUAL PASIEN
                # =========================================

                "ruangan": {

                    "ruangan_id":
                        data["ruangan_id_aktual"],

                    "nama":
                        data["ruangan_nama"]
                },

                # =========================================
                # DOKTER
                # =========================================

                "dokter": dokter,

                # =========================================
                # TANGGAL RENCANA OPERASI
                # =========================================

                "tanggal_rencana_operasi":
                    format_datetime(
                        data["tanggal_rencana_operasi"]
                    ),

                # =========================================
                # TRANSAKSI ASESMEN
                # =========================================

                "asesmen": asesmen

            }

        }), 200

    except Exception as e:

        print(
            "[ERROR GET ASESMEN PRA BEDAH]:",
            str(e)
        )

        import traceback
        traceback.print_exc()

        return error_response(
            "Gagal mengambil detail asesmen pra bedah.",
            500
        )

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()

# ============================================================
# POST SIMPAN / UPDATE ASESMEN PRA BEDAH
#
# POST /api/ok/asesmen-pra-bedah/simpan
# ============================================================


@ok_asesmen_pra_bedah_api.route(
    "/simpan",
    methods=["POST"]
)
def simpan_asesmen_pra_bedah():

    if "users_id" not in session:
        return error_response(
            "Sesi login tidak ditemukan.",
            401
        )

    conn = None
    cur = None

    try:
        data = request.get_json(silent=True) or {}

        # ====================================================
        # 1. VALIDASI RENCANA OPERASI
        # ====================================================

        order_id = data.get("ok_rencana_operasi_id")

        if not order_id:
            return error_response(
                "ID rencana operasi wajib diisi."
            )

        try:
            order_id = int(order_id)
        except (ValueError, TypeError):
            return error_response(
                "ID rencana operasi tidak valid."
            )

        # ====================================================
        # 2. VALIDASI FIELD WAJIB
        # ====================================================

        required_fields = [
            "diagnosis_pra_operatif",
            "timing_tindakan",
            "indikasi_tindakan",
            "rencana_tindakan",
            "prosedur_tindakan"
        ]

        for field in required_fields:
            if not str(data.get(field) or "").strip():
                return error_response(
                    "Field wajib belum lengkap: " + field
                )

        # ====================================================
        # 3. VALIDASI TANGGAL DAN JAM
        # ====================================================

        tanggal_asesmen = data.get("tanggal_asesmen")

        try:
            if tanggal_asesmen:
                tanggal_asesmen = datetime.fromisoformat(
                    str(tanggal_asesmen).replace("Z", "")
                )
            else:
                tanggal = data.get("tanggal")
                jam = data.get("jam")

                if not tanggal or not jam:
                    return error_response(
                        "Tanggal dan jam asesmen wajib diisi."
                    )

                tanggal_asesmen = datetime.strptime(
                    f"{tanggal} {jam}",
                    "%Y-%m-%d %H:%M"
                )

        except (ValueError, TypeError):
            return error_response(
                "Format tanggal atau jam asesmen tidak valid."
            )

        # ====================================================
        # 4. VALIDASI USER LOGIN
        # ====================================================

        try:
            users_id = int(session["users_id"])
        except (ValueError, TypeError, KeyError):
            return error_response(
                "User login tidak valid.",
                401
            )

        # ====================================================
        # 5. KONEKSI DATABASE
        # ====================================================

        conn = get_db()
        cur = conn.cursor()

        # ====================================================
        # 6. AMBIL RENCANA OPERASI DAN RUANGAN AKTUAL
        # ====================================================

        cur.execute("""
            SELECT
                o.ok_rencana_operasi_id,
                o.kunjungan_id,
                o.kunjungan_inap_id,
                o.pasien_id,

                COALESCE(
                    ki.ruangan_id,
                    k.ruangan_id
                ) AS ruangan_id,

                o.dokter_id

            FROM ok_rencana_operasi_trx o

            LEFT JOIN kunjungan_trx k
                ON k.kunjungan_id = o.kunjungan_id

            LEFT JOIN kunjungan_inap_trx ki
                ON ki.kunjungan_inap_id = o.kunjungan_inap_id

            WHERE o.ok_rencana_operasi_id = %s

            LIMIT 1

        """, (order_id,))

        order = row_to_dict(
            cur,
            cur.fetchone()
        )

        if not order:
            return error_response(
                "Rencana operasi tidak ditemukan.",
                404
            )

        ruangan_id = order.get("ruangan_id")

        if not ruangan_id:
            return error_response(
                "Ruangan pasien tidak ditemukan dari data kunjungan."
            )

        # ====================================================
        # 7. VALIDASI DPJP
        # ====================================================

        dokter_id = order.get("dokter_id")

        if not dokter_id:
            return error_response(
                "Dokter penanggung jawab belum ditentukan pada rencana operasi."
            )

        cur.execute("""
            SELECT dokter_id
            FROM dokter_mst
            WHERE dokter_id = %s
              AND status IS TRUE
            LIMIT 1
        """, (dokter_id,))

        if not cur.fetchone():
            return error_response(
                "Dokter penanggung jawab tidak ditemukan atau tidak aktif."
            )

        # ====================================================
        # 8. VALIDASI RUANGAN
        # ====================================================

        cur.execute("""
            SELECT
                ruangan_id,
                ruangan_nama
            FROM ruangan_mst
            WHERE ruangan_id = %s
            LIMIT 1
        """, (ruangan_id,))

        ruangan = row_to_dict(
            cur,
            cur.fetchone()
        )

        if not ruangan:
            return error_response(
                "Ruangan pasien tidak ditemukan."
            )

        # ====================================================
        # 9. VALIDASI USER
        # ====================================================

        cur.execute("""
            SELECT users_id
            FROM users_mst
            WHERE users_id = %s
              AND status IS TRUE
            LIMIT 1
        """, (users_id,))

        if not cur.fetchone():
            return error_response(
                "User login tidak ditemukan atau tidak aktif.",
                401
            )

        # ====================================================
        # 10. NORMALISASI DATA
        # ====================================================

        def ambil_teks(field):
            value = data.get(field)

            if value is None:
                return None

            value = str(value).strip()

            return value if value else None

        diagnosis = ambil_teks(
            "diagnosis_pra_operatif"
        )

        timing = ambil_teks(
            "timing_tindakan"
        )

        indikasi = ambil_teks(
            "indikasi_tindakan"
        )

        rencana = ambil_teks(
            "rencana_tindakan"
        )

        prosedur = ambil_teks(
            "prosedur_tindakan"
        )

        alternatif = ambil_teks(
            "alternatif_lain"
        )

        risiko = ambil_teks(
            "risiko_komplikasi_perdarahan"
        )

        pemantauan = ambil_teks(
            "pemantauan_khusus_pasca_tindakan"
        )

        # ====================================================
        # 11. INSERT / UPDATE ASESMEN PRA BEDAH
        # ====================================================

        cur.execute("""

            INSERT INTO public.ok_asesmen_pra_bedah_trx (

                ok_rencana_operasi_id,

                kunjungan_id,
                kunjungan_inap_id,
                pasien_id,

                tanggal_asesmen,

                ruangan_id,
                dokter_id,

                diagnosis_pra_operatif,
                timing_tindakan,
                indikasi_tindakan,
                rencana_tindakan,
                prosedur_tindakan,

                alternatif_lain,
                risiko_komplikasi_perdarahan,
                pemantauan_khusus_pasca_tindakan,

                status,
                users_id,

                created_at,
                updated_at

            )

            VALUES (

                %s,

                %s,
                %s,
                %s,

                %s,

                %s,
                %s,

                %s,
                %s,
                %s,
                %s,
                %s,

                %s,
                %s,
                %s,

                'TERSIMPAN',
                %s,

                CURRENT_TIMESTAMP,
                CURRENT_TIMESTAMP

            )

            ON CONFLICT (ok_rencana_operasi_id)

            DO UPDATE SET

                kunjungan_id =
                    EXCLUDED.kunjungan_id,

                kunjungan_inap_id =
                    EXCLUDED.kunjungan_inap_id,

                pasien_id =
                    EXCLUDED.pasien_id,

                tanggal_asesmen =
                    EXCLUDED.tanggal_asesmen,

                ruangan_id =
                    EXCLUDED.ruangan_id,

                dokter_id =
                    EXCLUDED.dokter_id,

                diagnosis_pra_operatif =
                    EXCLUDED.diagnosis_pra_operatif,

                timing_tindakan =
                    EXCLUDED.timing_tindakan,

                indikasi_tindakan =
                    EXCLUDED.indikasi_tindakan,

                rencana_tindakan =
                    EXCLUDED.rencana_tindakan,

                prosedur_tindakan =
                    EXCLUDED.prosedur_tindakan,

                alternatif_lain =
                    EXCLUDED.alternatif_lain,

                risiko_komplikasi_perdarahan =
                    EXCLUDED.risiko_komplikasi_perdarahan,

                pemantauan_khusus_pasca_tindakan =
                    EXCLUDED.pemantauan_khusus_pasca_tindakan,

                status = 'TERSIMPAN',

                users_id =
                    EXCLUDED.users_id,

                updated_at =
                    CURRENT_TIMESTAMP

            RETURNING ok_asesmen_pra_bedah_id

        """, (

            order["ok_rencana_operasi_id"],

            order["kunjungan_id"],
            order["kunjungan_inap_id"],
            order["pasien_id"],

            tanggal_asesmen,

            ruangan_id,
            dokter_id,

            diagnosis,
            timing,
            indikasi,
            rencana,
            prosedur,

            alternatif,
            risiko,
            pemantauan,

            users_id

        ))

        result = cur.fetchone()
        asesmen_id = result[0]

        # ====================================================
        # 12. COMMIT TRANSAKSI
        # ====================================================

        conn.commit()

        # ====================================================
        # 13. RESPONSE
        # ====================================================

        return jsonify({

            "success": True,

            "msg": "Asesmen pra bedah berhasil disimpan.",

            "data": {

                "ok_asesmen_pra_bedah_id":
                    asesmen_id,

                "ok_rencana_operasi_id":
                    order["ok_rencana_operasi_id"],

                "kunjungan_id":
                    order["kunjungan_id"],

                "kunjungan_inap_id":
                    order["kunjungan_inap_id"],

                "pasien_id":
                    order["pasien_id"],

                "ruangan_id":
                    ruangan_id,

                "ruangan_nama":
                    ruangan["ruangan_nama"],

                "dokter_id":
                    dokter_id,

                "users_id":
                    users_id,

                "tanggal_asesmen":
                    tanggal_asesmen.strftime(
                        "%Y-%m-%d %H:%M:%S"
                    )

            }

        }), 200

    except Exception as e:

        if conn:
            conn.rollback()

        print(
            "[ERROR SIMPAN ASESMEN PRA BEDAH]:",
            str(e)
        )

        import traceback
        traceback.print_exc()

        return error_response(
            "Gagal menyimpan asesmen pra bedah.",
            500
        )

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()


