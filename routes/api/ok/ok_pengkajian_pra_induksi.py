
# ============================================================
# DSMARTHEALTH
# BEDAH CENTRAL - PENGKAJIAN PRA INDUKSI
#
# File: ok_pengkajian_pra_induksi.py
#
# GET    : Detail pasien, rencana operasi, Pra Anestesi,
#          dan penunjang.
# POST   : Simpan pengkajian Pra Induksi.
# PUT    : Update pengkajian Pra Induksi.
#
# Relasi:
# ok_rencana_operasi_trx
# ok_asesmen_pra_anestesi_trx
# ok_asesmen_pra_anestesi_penunjang_trx
# ok_pra_induksi_trx
# ok_pra_induksi_penunjang_trx
# ============================================================

from flask import Blueprint, request, jsonify, session
from extensions.db import get_db

from datetime import datetime, date, time
from decimal import Decimal


ok_pengkajian_pra_induksi_api = Blueprint(
    "ok_pengkajian_pra_induksi_api",
    __name__,
    url_prefix="/api/ok/pengkajian-pra-induksi"
)


# ============================================================
# HELPER JSON
# ============================================================

def _json_value(value):

    if value is None:
        return None

    if isinstance(value, (datetime, date, time)):
        return value.isoformat()

    if isinstance(value, Decimal):
        return float(value)

    return value


def _row_to_dict(cur, row):

    if not row:
        return None

    columns = [desc[0] for desc in cur.description]

    return {
        columns[i]: _json_value(row[i])
        for i in range(len(columns))
    }


def _to_int(value):

    if value in (None, ""):
        return None

    try:
        return int(value)

    except (ValueError, TypeError):
        raise ValueError("Format ID tidak valid.")


def _to_bool(value, default=None):

    if value is None:
        return default

    if isinstance(value, bool):
        return value

    if isinstance(value, (int, float)):
        return bool(value)

    value = str(value).strip().lower()

    if value in ("true", "1", "yes", "ya", "on"):
        return True

    if value in ("false", "0", "no", "tidak", "off"):
        return False

    return default


def _get_payload():

    payload = request.get_json(silent=True) or {}

    pengkajian = payload.get("pengkajian")

    if isinstance(pengkajian, dict):
        return pengkajian, payload

    return payload, payload


def _error_response(message, status=400):

    return jsonify({
        "success": False,
        "msg": message
    }), status


# ============================================================
# KOLOM HEADER PRA INDUKSI
# ============================================================


# ============================================================
# KOLOM PENGKAJIAN PRA INDUKSI
# SESUAI STRUKTUR DATABASE TERBARU
# ============================================================

PRA_INDUKSI_COLUMNS = [

    "keluhan_utama",

    "riwayat_anestesi",
    "riwayat_anestesi_keterangan",

    "riwayat_merokok",
    "riwayat_merokok_detail",
    "riwayat_alkohol",
    "riwayat_alkohol_detail",

    "riwayat_alergi",
    "jenis_alergi",

    "persiapan_transfusi",
    "jenis_transfusi",

    "td_sistolik",
    "td_diastolik",
    "frekuensi_nadi",
    "suhu",
    "spo2",
    "frekuensi_nafas",

    "berat_badan",
    "tinggi_badan",
    "skala_nyeri",

    "jalan_nafas",

    "pemeriksaan_mulut",
    "keterangan_mulut",

    "pemeriksaan_tenggorokan",
    "keterangan_tenggorokan",

    "kelainan_tulang_belakang",
    "keterangan_tulang_belakang",

    "kelainan_jantung_paru",
    "keterangan_jantung_paru",

    "pemeriksaan_abdomen",
    "keterangan_abdomen",

    "klasifikasi_asa",

    "rencana_anestesi_umum",
    "rencana_anestesi_spinal",
    "rencana_anestesi_epidural",
    "rencana_anestesi_mac",
    "rencana_anestesi_nerve_block",
    "rencana_anestesi_regional",
    "rencana_anestesi_teknik_khusus",

    "rencana_pemulihan_icu",
    "rencana_pemulihan_hcu",
    "rencana_pemulihan_ruang_perawatan",

    "rencana_nyeri_iv",
    "rencana_nyeri_epidural",
    "rencana_nyeri_pca",

    "dokter_anestesi_id",
    "tanggal_pengkajian"
]


# ============================================================
# KOLOM BOOLEAN
# ============================================================

# ============================================================
# KOLOM BOOLEAN
# ============================================================

BOOLEAN_COLUMNS = [

    "riwayat_anestesi",
    "riwayat_merokok",
    "riwayat_alkohol",
    "riwayat_alergi",
    "persiapan_transfusi",

    "pemeriksaan_mulut",
    "pemeriksaan_tenggorokan",
    "kelainan_tulang_belakang",
    "kelainan_jantung_paru",
    "pemeriksaan_abdomen",

    "rencana_anestesi_umum",
    "rencana_anestesi_spinal",
    "rencana_anestesi_epidural",
    "rencana_anestesi_mac",
    "rencana_anestesi_nerve_block",
    "rencana_anestesi_regional",
    "rencana_anestesi_teknik_khusus",

    "rencana_pemulihan_icu",
    "rencana_pemulihan_hcu",
    "rencana_pemulihan_ruang_perawatan",

    "rencana_nyeri_iv",
    "rencana_nyeri_epidural",
    "rencana_nyeri_pca"
]


# ============================================================
# KOLOM INTEGER
# klasifikasi_asa TIDAK DIMASUKKAN
# karena kolom database sudah VARCHAR
# ============================================================

INTEGER_COLUMNS = [

    "td_sistolik",
    "td_diastolik",
    "skala_nyeri",
    "dokter_anestesi_id"
]


# ============================================================
# NORMALISASI PENGKAJIAN
# ============================================================

def _normalisasi_pengkajian(payload):

    hasil = {}

    if not isinstance(payload, dict):
        raise ValueError(
            "Format data pengkajian tidak valid."
        )

    for column in PRA_INDUKSI_COLUMNS:

        value = payload.get(column)

        # ----------------------------------------------------
        # BOOLEAN
        # ----------------------------------------------------

        if column in BOOLEAN_COLUMNS:

            value = _to_bool(value)

        # ----------------------------------------------------
        # INTEGER
        # ----------------------------------------------------

        elif column in INTEGER_COLUMNS:

            value = _to_int(value)

        # ----------------------------------------------------
        # TEXT / VARCHAR / TIMESTAMP
        # ----------------------------------------------------

        elif isinstance(value, str):

            value = value.strip()

            if value == "":
                value = None

        hasil[column] = value

    # --------------------------------------------------------
    # VALIDASI SKALA NYERI
    # --------------------------------------------------------

    nyeri = hasil.get("skala_nyeri")

    if nyeri is not None and not 0 <= nyeri <= 10:

        raise ValueError(
            "Skala nyeri harus antara 0 sampai 10."
        )

    return hasil



# ============================================================
# DETAIL PENUNJANG
# ============================================================

JENIS_PENUNJANG_VALID = {
    "LABORATORIUM",
    "EKG",
    "THORAX",
    "LAIN_LAIN"
}


def _normalisasi_penunjang(penunjang):

    if penunjang is None:
        return []

    if not isinstance(penunjang, list):
        raise ValueError(
            "Format detail penunjang tidak valid."
        )

    hasil = []
    kombinasi = set()

    for item in penunjang:

        if not isinstance(item, dict):
            raise ValueError(
                "Format item penunjang tidak valid."
            )

        jenis = str(
            item.get("jenis_pemeriksaan") or ""
        ).strip().upper()

        sumber = str(
            item.get("sumber_pemeriksaan")
            or item.get("sumber_penunjang")
            or ""
        ).strip().upper()

        sumber_id = _to_int(
            item.get("sumber_pemeriksaan_id")
            or item.get("penunjang_id")
        )

        if jenis not in JENIS_PENUNJANG_VALID:
            raise ValueError(
                "Jenis pemeriksaan penunjang tidak valid."
            )

        if not sumber:
            raise ValueError(
                "Sumber pemeriksaan penunjang wajib diisi."
            )

        if not sumber_id:
            raise ValueError(
                "ID sumber pemeriksaan penunjang wajib diisi."
            )

        key = (jenis, sumber, sumber_id)

        if key in kombinasi:
            continue

        kombinasi.add(key)

        hasil.append({

            "jenis_pemeriksaan": jenis,

            "sumber_pemeriksaan": sumber,

            "sumber_pemeriksaan_id": sumber_id,

            "keterangan": (
                item.get("keterangan")
                or item.get("catatan")
                or None
            )

        })

    return hasil


def _simpan_detail_penunjang(
    cur,
    pra_induksi_id,
    penunjang
):

    # Hapus detail lama
    cur.execute("""
        DELETE FROM public.ok_pra_induksi_penunjang_trx

        WHERE ok_pra_induksi_id = %s
    """, (pra_induksi_id,))

    # Simpan detail terbaru
    for item in penunjang:

        cur.execute("""
            INSERT INTO public.ok_pra_induksi_penunjang_trx (

                ok_pra_induksi_id,
                jenis_pemeriksaan,
                sumber_pemeriksaan,
                sumber_pemeriksaan_id,
                keterangan

            )
            VALUES (%s, %s, %s, %s, %s)

        """, (
            pra_induksi_id,
            item["jenis_pemeriksaan"],
            item["sumber_pemeriksaan"],
            item["sumber_pemeriksaan_id"],
            item["keterangan"]
        ))


def _ambil_penunjang_pra_induksi(cur, pra_induksi_id):

    cur.execute("""
        SELECT

            ok_pra_induksi_penunjang_id,
            ok_pra_induksi_id,
            jenis_pemeriksaan,
            sumber_pemeriksaan,
            sumber_pemeriksaan_id,
            keterangan,
            created_at,
            updated_at

        FROM public.ok_pra_induksi_penunjang_trx

        WHERE ok_pra_induksi_id = %s

        ORDER BY ok_pra_induksi_penunjang_id

    """, (pra_induksi_id,))

    return [
        _row_to_dict(cur, row)
        for row in cur.fetchall()
    ]


# ============================================================
# AMBIL PENUNJANG DARI PRA ANESTESI
# ============================================================

def _ambil_penunjang_pra_anestesi(cur, asesmen_id):

    cur.execute("""
        SELECT

            ok_asesmen_pra_anestesi_penunjang_id,
            sumber_penunjang,
            penunjang_id,
            kode_pemeriksaan,
            nama_pemeriksaan,
            status_pemeriksaan,
            catatan,
            created_at

        FROM public.ok_asesmen_pra_anestesi_penunjang_trx

        WHERE ok_asesmen_pra_anestesi_id = %s

        ORDER BY ok_asesmen_pra_anestesi_penunjang_id

    """, (asesmen_id,))

    hasil = []

    for row in cur.fetchall():

        item = _row_to_dict(cur, row)

        sumber = str(
            item.get("sumber_penunjang") or ""
        ).upper()

        # Tentukan kategori tanpa mengubah sumber asli.
        if sumber == "LABORATORIUM":
            jenis = "LABORATORIUM"

        elif sumber == "EKG":
            jenis = "EKG"

        else:
            # Radiologi tidak otomatis dianggap Thorax.
            # Jenis pemeriksaan spesifik tetap perlu ditentukan
            # dari data sumber pemeriksaan.
            jenis = "LAIN_LAIN"

        hasil.append({

            "ok_asesmen_pra_anestesi_penunjang_id":
                item.get(
                    "ok_asesmen_pra_anestesi_penunjang_id"
                ),

            "jenis_pemeriksaan": jenis,

            "sumber_pemeriksaan": sumber,

            "sumber_pemeriksaan_id":
                item.get("penunjang_id"),

            # Field ini dipertahankan agar format data
            # penunjang kompatibel dengan pola Pra Anestesi.
            "sumber_penunjang": sumber,

            "penunjang_id": item.get("penunjang_id"),

            "kode_pemeriksaan":
                item.get("kode_pemeriksaan"),

            "nama_pemeriksaan":
                item.get("nama_pemeriksaan"),

            "status_pemeriksaan":
                item.get("status_pemeriksaan"),

            "catatan": item.get("catatan"),

            "keterangan": item.get("catatan")

        })

    return hasil


# ============================================================
# GET DETAIL PENGKAJIAN PRA INDUKSI
#
# GET:
# /api/ok/pengkajian-pra-induksi/detail/<order_id>
#
# ALUR:
# 1. Ambil rencana operasi dan identitas pasien.
# 2. Cek transaksi Pra Induksi.
# 3. Jika ada, ambil header dan penunjang Pra Induksi.
# 4. Jika belum ada, cek Pra Anestesi.
# 5. Jika Pra Anestesi belum ada, kirim alert.
# 6. Jika ada, ambil semua data Pra Anestesi dan penunjang.
# ============================================================

@ok_pengkajian_pra_induksi_api.route(
    "/detail/<int:order_id>",
    methods=["GET"]
)
def get_detail_pengkajian_pra_induksi(order_id):

    conn = None
    cur = None

    try:

        if "users_id" not in session:
            return _error_response(
                "Sesi login sudah berakhir.",
                401
            )

        conn = get_db()
        cur = conn.cursor()

        # ====================================================
        # 1. DATA RENCANA OPERASI DAN IDENTITAS PASIEN
        #    TERMASUK ALAMAT LENGKAP
        # ====================================================

        cur.execute("""
            SELECT

                o.ok_rencana_operasi_id,
                o.ok_nomor_rencana,
                o.tanggal_rencana_operasi,
                o.kunjungan_id,
                o.kunjungan_inap_id,
                o.pasien_id,
                o.dokter_id,
                o.ruangan_id,
                o.cara_bayar_id,
                o.instalasi_id,
                o.status,

                p.no_rm,
                p.nama_lengkap,
                p.jenis_kelamin,
                p.tanggal_lahir,
                p.alamat,

                kl.nama_kelurahan,
                kl.kode_pos,

                kc.nama_kecamatan,

                kk.nama_kotakabupaten,

                pv.nama_provinsi,

                COALESCE(
                    NULLIF(
                        CONCAT_WS(
                            ', ',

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

                d.nama_dokter,
                d.gelar_depan AS dokter_gelar_depan,
                d.gelar_belakang AS dokter_gelar_belakang

            FROM public.ok_rencana_operasi_trx o

            INNER JOIN public.pasien_mst p
                ON p.pasien_id = o.pasien_id

            LEFT JOIN public.kelurahan_mst kl
                ON kl.kelurahan_id = p.kelurahan_id

            LEFT JOIN public.kecamatan_mst kc
                ON kc.kecamatan_id = kl.kecamatan_id

            LEFT JOIN public.kotakabupaten_mst kk
                ON kk.kotakabupaten_id = kc.kotakabupaten_id

            LEFT JOIN public.provinsi_mst pv
                ON pv.provinsi_id = kk.provinsi_id

            LEFT JOIN public.dokter_mst d
                ON d.dokter_id = o.dokter_id

            WHERE o.ok_rencana_operasi_id = %s

            LIMIT 1

        """, (order_id,))

        row_order = cur.fetchone()

        if not row_order:

            return jsonify({
                "success": False,
                "exists": False,
                "msg": "Rencana operasi tidak ditemukan.",
                "data": None
            }), 404

        order = _row_to_dict(cur, row_order)

        # ====================================================
        # 2. DATA PASIEN
        # ====================================================

        pasien = {

            "pasien_id": order.get("pasien_id"),

            "no_rm": order.get("no_rm"),

            "nama_lengkap": order.get("nama_lengkap"),

            "jenis_kelamin": order.get("jenis_kelamin"),

            "tanggal_lahir": order.get("tanggal_lahir"),

            "alamat": order.get("alamat_lengkap")

        }

        dokter = {

            "dokter_id": order.get("dokter_id"),

            "nama_dokter": order.get("nama_dokter"),

            "gelar_depan": order.get("dokter_gelar_depan"),

            "gelar_belakang": order.get(
                "dokter_gelar_belakang"
            )

        }

        # ====================================================
        # 3. CEK TRANSAKSI PRA INDUKSI TERLEBIH DAHULU
        # ====================================================

        cur.execute("""
            SELECT *

            FROM public.ok_pra_induksi_trx

            WHERE ok_rencana_operasi_id = %s

            LIMIT 1

        """, (order_id,))

        row_pra_induksi = cur.fetchone()

        pra_induksi = (
            _row_to_dict(cur, row_pra_induksi)
            if row_pra_induksi
            else None
        )

        # ====================================================
        # 4. JIKA PRA INDUKSI SUDAH ADA
        # ====================================================

        if pra_induksi:

            pra_induksi_id = pra_induksi[
                "ok_pra_induksi_id"
            ]

            # Ambil nama dokter anestesi
            dokter_anestesi_id = pra_induksi.get(
                "dokter_anestesi_id"
            )

            dokter_anestesi_nama = ""

            if dokter_anestesi_id:

                cur.execute("""
                    SELECT
                        TRIM(
                            CONCAT_WS(
                                ' ',
                                NULLIF(TRIM(gelar_depan), ''),
                                NULLIF(TRIM(nama_dokter), ''),
                                NULLIF(TRIM(gelar_belakang), '')
                            )
                        ) AS nama_lengkap

                    FROM public.dokter_mst

                    WHERE dokter_id = %s

                    LIMIT 1

                """, (dokter_anestesi_id,))

                row_dokter = cur.fetchone()

                if row_dokter:
                    dokter_anestesi_nama = (
                        row_dokter[0] or ""
                    )

            pra_induksi[
                "dokter_anestesi_nama"
            ] = dokter_anestesi_nama

            penunjang = _ambil_penunjang_pra_induksi(
                cur,
                pra_induksi_id
            )

            # Ambil juga sumber asesmen Pra Anestesi
            cur.execute("""
                SELECT *

                FROM public.ok_asesmen_pra_anestesi_trx

                WHERE ok_asesmen_pra_anestesi_id = %s

                LIMIT 1

            """, (
                pra_induksi.get(
                    "ok_asesmen_pra_anestesi_id"
                ),
            ))

            row_anestesi = cur.fetchone()

            asesmen_anestesi = (
                _row_to_dict(cur, row_anestesi)
                if row_anestesi
                else None
            )

            return jsonify({

                "success": True,
                "exists": True,
                "mode": "UPDATE",
                "requires_pra_anestesi": False,

                "msg": (
                    "Data Pengkajian Pra Induksi berhasil diambil."
                ),

                "data": {

                    "rencana_operasi": order,

                    "pasien": pasien,

                    "dokter": dokter,

                    "pengkajian": pra_induksi,

                    "asesmen_pra_anestesi": asesmen_anestesi,

                    "penunjang": penunjang

                }

            }), 200

        # ====================================================
        # 5. JIKA PRA INDUKSI BELUM ADA
        #    CEK PRA ANESTESI
        # ====================================================

        cur.execute("""
            SELECT *

            FROM public.ok_asesmen_pra_anestesi_trx

            WHERE ok_rencana_operasi_id = %s

            LIMIT 1

        """, (order_id,))

        row_anestesi = cur.fetchone()

        asesmen_anestesi = (
            _row_to_dict(cur, row_anestesi)
            if row_anestesi
            else None
        )

        # ====================================================
        # 6. PRA ANESTESI BELUM ADA
        # ====================================================

        if not asesmen_anestesi:

            return jsonify({

                "success": True,

                "exists": False,

                "mode": "INSERT",

                "requires_pra_anestesi": True,

                "msg": (
                    "Asesmen Pra Anestesi belum diisi. "
                    "Silakan lengkapi Asesmen Pra Anestesi "
                    "terlebih dahulu."
                ),

                "data": {

                    "rencana_operasi": order,

                    "pasien": pasien,

                    "dokter": dokter,

                    "pengkajian": None,

                    "asesmen_pra_anestesi": None,

                    "penunjang": []

                }

            }), 200

        # ====================================================
        # 7. AMBIL NAMA DOKTER ANESTESI
        # ====================================================

        dokter_anestesi_id = asesmen_anestesi.get(
            "dokter_anestesi_id"
        )

        dokter_anestesi_nama = ""

        if dokter_anestesi_id:

            cur.execute("""
                SELECT
                    TRIM(
                        CONCAT_WS(
                            ' ',
                            NULLIF(TRIM(gelar_depan), ''),
                            NULLIF(TRIM(nama_dokter), ''),
                            NULLIF(TRIM(gelar_belakang), '')
                        )
                    ) AS nama_lengkap

                FROM public.dokter_mst

                WHERE dokter_id = %s

                LIMIT 1

            """, (dokter_anestesi_id,))

            row_dokter = cur.fetchone()

            if row_dokter:
                dokter_anestesi_nama = (
                    row_dokter[0] or ""
                )

        asesmen_anestesi[
            "dokter_anestesi_nama"
        ] = dokter_anestesi_nama

        # ====================================================
        # 8. AMBIL PENUNJANG DARI PRA ANESTESI
        # ====================================================

        asesmen_id = asesmen_anestesi[
            "ok_asesmen_pra_anestesi_id"
        ]

        penunjang = _ambil_penunjang_pra_anestesi(
            cur,
            asesmen_id
        )

        # ====================================================
        # 9. RESPONSE INSERT
        # ====================================================

        return jsonify({

            "success": True,

            "exists": False,

            "mode": "INSERT",

            "requires_pra_anestesi": False,

            "msg": (
                "Data Pra Anestesi berhasil diambil. "
                "Silakan lengkapi Pengkajian Pra Induksi."
            ),

            "data": {

                "rencana_operasi": order,

                "pasien": pasien,

                "dokter": dokter,

                "pengkajian": None,

                "asesmen_pra_anestesi": asesmen_anestesi,

                "penunjang": penunjang

            }

        }), 200

    except Exception as e:

        print(
            "[ERROR GET PENGKAJIAN PRA INDUKSI]:",
            e
        )

        import traceback
        traceback.print_exc()

        return jsonify({

            "success": False,

            "exists": False,

            "data": None,

            "msg": (
                "Gagal mengambil data Pengkajian Pra Induksi."
            ),

            "detail": str(e)

        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()


# ============================================================
# SIMPAN PENGKAJIAN PRA INDUKSI
#
# POST:
# /api/ok/pengkajian-pra-induksi/simpan
# ============================================================

@ok_pengkajian_pra_induksi_api.route(
    "/simpan",
    methods=["POST"]
)
def simpan_pengkajian_pra_induksi():

    conn = None
    cur = None

    try:

        # ====================================================
        # 1. VALIDASI LOGIN
        # ====================================================

        users_id = session.get("users_id")

        if not users_id:

            return _error_response(
                "Sesi login sudah berakhir.",
                401
            )

        # ====================================================
        # 2. PAYLOAD
        # ====================================================

        pengkajian_payload, payload = _get_payload()

        order_id = _to_int(
            payload.get("ok_rencana_operasi_id")
            or pengkajian_payload.get(
                "ok_rencana_operasi_id"
            )
        )

        if not order_id:
            raise ValueError(
                "Rencana operasi wajib dipilih."
            )

        asesmen_anestesi_id = _to_int(
            payload.get("ok_asesmen_pra_anestesi_id")
            or pengkajian_payload.get(
                "ok_asesmen_pra_anestesi_id"
            )
        )

        if not asesmen_anestesi_id:
            raise ValueError(
                "Referensi Asesmen Pra Anestesi tidak ditemukan."
            )

        pengkajian = _normalisasi_pengkajian(
            pengkajian_payload
        )


        penunjang = _normalisasi_penunjang(
            payload.get("penunjang", [])
        )

        # ====================================================
        # 3. DATABASE
        # ====================================================

        conn = get_db()
        cur = conn.cursor()

        # ====================================================
        # 4. LOCK RENCANA OPERASI
        # ====================================================

        cur.execute("""
            SELECT ok_rencana_operasi_id

            FROM public.ok_rencana_operasi_trx

            WHERE ok_rencana_operasi_id = %s

            FOR UPDATE

        """, (order_id,))

        if not cur.fetchone():
            raise ValueError(
                "Rencana operasi tidak ditemukan."
            )

        # ====================================================
        # 5. VALIDASI ASESMEN PRA ANESTESI
        # ====================================================

        cur.execute("""
            SELECT ok_asesmen_pra_anestesi_id

            FROM public.ok_asesmen_pra_anestesi_trx

            WHERE ok_asesmen_pra_anestesi_id = %s
              AND ok_rencana_operasi_id = %s

            LIMIT 1

        """, (
            asesmen_anestesi_id,
            order_id
        ))

        if not cur.fetchone():
            raise ValueError(
                "Asesmen Pra Anestesi belum tersedia "
                "atau tidak sesuai dengan rencana operasi."
            )

        # ====================================================
        # 6. CEK DUPLIKASI
        # ====================================================

        cur.execute("""
            SELECT ok_pra_induksi_id

            FROM public.ok_pra_induksi_trx

            WHERE ok_rencana_operasi_id = %s

            LIMIT 1

            FOR UPDATE

        """, (order_id,))

        if cur.fetchone():
            raise ValueError(
                "Pengkajian Pra Induksi sudah tersimpan. "
                "Silakan gunakan menu update."
            )

        # ====================================================
        # 7. SIAPKAN INSERT HEADER
        # ====================================================

        columns = [

            "ok_rencana_operasi_id",

            "ok_asesmen_pra_anestesi_id"

        ] + PRA_INDUKSI_COLUMNS + [

            "users_id",
            "created_at",
            "updated_at"

        ]

        values = [

            order_id,

            asesmen_anestesi_id

        ] + [

            pengkajian[column]
            for column in PRA_INDUKSI_COLUMNS

        ] + [

            users_id,
            datetime.now(),
            datetime.now()

        ]

        placeholders = ["%s"] * len(values)

        # ====================================================
        # 8. INSERT HEADER
        # ====================================================

        cur.execute(
            f"""
                INSERT INTO public.ok_pra_induksi_trx (

                    {", ".join(columns)}

                )
                VALUES (

                    {", ".join(placeholders)}

                )
                RETURNING ok_pra_induksi_id

            """,
            tuple(values)
        )

        row = cur.fetchone()

        if not row:
            raise ValueError(
                "Gagal mendapatkan ID Pra Induksi."
            )

        pra_induksi_id = row[0]

        # ====================================================
        # 9. SIMPAN PENUNJANG
        # ====================================================

        _simpan_detail_penunjang(
            cur,
            pra_induksi_id,
            penunjang
        )

        # ====================================================
        # 10. COMMIT
        # ====================================================

        conn.commit()

        return jsonify({

            "success": True,

            "msg": (
                "Pengkajian Pra Induksi berhasil disimpan."
            ),

            "data": {

                "ok_pra_induksi_id": pra_induksi_id,

                "ok_rencana_operasi_id": order_id,

                "ok_asesmen_pra_anestesi_id":
                    asesmen_anestesi_id

            }

        }), 200

    except ValueError as e:

        if conn:
            conn.rollback()

        return _error_response(
            str(e),
            400
        )

    except Exception as e:

        if conn:
            conn.rollback()

        print(
            "[ERROR SIMPAN PRA INDUKSI]:",
            e
        )

        import traceback
        traceback.print_exc()

        return jsonify({

            "success": False,

            "msg": (
                "Terjadi kesalahan saat menyimpan "
                "Pengkajian Pra Induksi."
            ),

            "detail": str(e)

        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()


# ============================================================
# UPDATE PENGKAJIAN PRA INDUKSI
#
# PUT:
# /api/ok/pengkajian-pra-induksi/update/<pra_induksi_id>
# ============================================================

@ok_pengkajian_pra_induksi_api.route(
    "/update/<int:pra_induksi_id>",
    methods=["PUT"]
)
def update_pengkajian_pra_induksi(pra_induksi_id):

    conn = None
    cur = None

    try:

        # ====================================================
        # 1. VALIDASI LOGIN
        # ====================================================

        users_id = session.get("users_id")

        if not users_id:

            return _error_response(
                "Sesi login sudah berakhir.",
                401
            )

        # ====================================================
        # 2. PAYLOAD
        # ====================================================

        pengkajian_payload, payload = _get_payload()

        order_id = _to_int(
            payload.get("ok_rencana_operasi_id")
            or pengkajian_payload.get(
                "ok_rencana_operasi_id"
            )
        )

        if not order_id:
            raise ValueError(
                "Rencana operasi wajib diisi."
            )

        pengkajian = _normalisasi_pengkajian(
            pengkajian_payload
        )

        penunjang = _normalisasi_penunjang(
            payload.get("penunjang", [])
        )

        # ====================================================
        # 3. DATABASE
        # ====================================================

        conn = get_db()
        cur = conn.cursor()

        # ====================================================
        # 4. LOCK HEADER
        # ====================================================

        cur.execute("""
            SELECT

                ok_pra_induksi_id,
                ok_rencana_operasi_id,
                ok_asesmen_pra_anestesi_id

            FROM public.ok_pra_induksi_trx

            WHERE ok_pra_induksi_id = %s

            FOR UPDATE

        """, (pra_induksi_id,))

        row = cur.fetchone()

        if not row:
            raise ValueError(
                "Data Pengkajian Pra Induksi tidak ditemukan."
            )

        pra_induksi_id_db = row[0]
        order_id_db = row[1]
        asesmen_anestesi_id_db = row[2]

        if int(order_id_db) != int(order_id):
            raise ValueError(
                "Rencana operasi tidak sesuai dengan data pengkajian."
            )

        # ====================================================
        # 5. UPDATE HEADER
        # ====================================================

        set_columns = [
            f"{column} = %s"
            for column in PRA_INDUKSI_COLUMNS
        ]

        set_columns.extend([

            "users_id = %s",

            "updated_at = CURRENT_TIMESTAMP"

        ])

        values = [

            pengkajian[column]
            for column in PRA_INDUKSI_COLUMNS

        ]

        values.extend([

            users_id,

            pra_induksi_id_db

        ])

        cur.execute(
            f"""
                UPDATE public.ok_pra_induksi_trx

                SET

                    {", ".join(set_columns)}

                WHERE ok_pra_induksi_id = %s

            """,
            tuple(values)
        )

        # ====================================================
        # 6. UPDATE DETAIL PENUNJANG
        # ====================================================

        _simpan_detail_penunjang(
            cur,
            pra_induksi_id_db,
            penunjang
        )

        # ====================================================
        # 7. COMMIT
        # ====================================================

        conn.commit()

        return jsonify({

            "success": True,

            "msg": (
                "Pengkajian Pra Induksi berhasil diperbarui."
            ),

            "data": {

                "ok_pra_induksi_id":
                    pra_induksi_id_db,

                "ok_rencana_operasi_id":
                    order_id_db,

                "ok_asesmen_pra_anestesi_id":
                    asesmen_anestesi_id_db

            }

        }), 200

    except ValueError as e:

        if conn:
            conn.rollback()

        return _error_response(
            str(e),
            400
        )

    except Exception as e:

        if conn:
            conn.rollback()

        print(
            "[ERROR UPDATE PRA INDUKSI]:",
            e
        )

        import traceback
        traceback.print_exc()

        return jsonify({

            "success": False,

            "msg": (
                "Terjadi kesalahan saat memperbarui "
                "Pengkajian Pra Induksi."
            ),

            "detail": str(e)

        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()
