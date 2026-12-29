
from flask import Blueprint, request, jsonify, session
from extensions.db import get_db
from datetime import datetime, date, time
from decimal import Decimal


ok_asesmen_pra_anestesi_api = Blueprint(
    "ok_asesmen_pra_anestesi_api",
    __name__,
    url_prefix="/api/ok/asesmen-pra-anestesi"
)

# ============================================================
# HELPER
# ============================================================

def _json_value(value):
    """Konversi tipe PostgreSQL agar aman untuk jsonify."""

    if value is None:
        return None

    if isinstance(value, (datetime, date, time)):
        return value.isoformat()

    if isinstance(value, Decimal):
        return float(value)

    if isinstance(value, str):
        return value

    return value


def _row_to_dict(cur, row):
    if not row:
        return None

    columns = [desc[0] for desc in cur.description]

    return {
        columns[i]: _json_value(row[i])
        for i in range(len(columns))
    }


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


def _to_int(value):
    if value in (None, ""):
        return None

    try:
        return int(value)
    except (ValueError, TypeError):
        raise ValueError("Format ID tidak valid.")


def _get_payload():
    payload = request.get_json(silent=True) or {}

    # Mendukung payload langsung maupun payload di dalam asesmen
    asesmen = payload.get("asesmen")

    if isinstance(asesmen, dict):
        return asesmen, payload

    return payload, payload


def _ambil_data_referensi(cur, order_id):
    """
    Mengambil data referensi dari transaksi Serah Terima
    dan Penerimaan Pasien OK.

    Data ini hanya untuk prefill/referensi dokter anestesi.
    """

    data = {
        "serah_terima": None,
        "penerimaan": None,
        "penunjang": [],
        "persiapan": [],
        "anatomi": [],
        "alat": []
    }

    # ========================================================
    # 1. HEADER SERAH TERIMA
    # ========================================================

    cur.execute("""
        SELECT
            st.ok_serah_terima_id,
            st.ok_rencana_operasi_id,
            st.ok_verifikasi_id,

            st.td_sistolik,
            st.td_diastolik,
            st.nadi,
            st.respirasi,
            st.suhu,
            st.spo2,
            st.skala_nyeri,

            st.kesadaran_id,
            st.kondisi_umum_id,

            st.alat_lainnya,
            st.keluhan_khusus,
            st.obat_terakhir,
            st.catatan_tambahan,

            st.pegawai_pengirim_id,
            pg.nama_lengkap AS pegawai_pengirim_nama,

            st.tanggal_serah_terima

        FROM public.ok_serah_terima_trx st

        LEFT JOIN public.pegawai_mst pg
            ON pg.pegawai_id = st.pegawai_pengirim_id

        WHERE st.ok_rencana_operasi_id = %s

        ORDER BY st.ok_serah_terima_id DESC
        LIMIT 1
    """, (order_id,))

    row = cur.fetchone()

    if not row:
        return data

    serah = _row_to_dict(cur, row)

    data["serah_terima"] = serah

    serah_id = serah["ok_serah_terima_id"]

    # ========================================================
    # 2. DETAIL PENUNJANG LABORATORIUM DAN RADIOLOGI
    # ========================================================

    cur.execute("""
        SELECT
            p.ok_serah_terima_penunjang_id,
            p.lab_order_id,
            p.radiologi_order_id,

            lab.nomor_order_lab,
            rad.nomor_order_radiologi

        FROM public.ok_serah_terima_penunjang_detail p

        LEFT JOIN public.lab_order_trx lab
            ON lab.lab_order_id = p.lab_order_id

        LEFT JOIN public.radiologi_order_trx rad
            ON rad.radiologi_order_id = p.radiologi_order_id

        WHERE p.ok_serah_terima_id = %s

        ORDER BY p.ok_serah_terima_penunjang_id
    """, (serah_id,))

    for row in cur.fetchall():

        item = _row_to_dict(cur, row)

        if item.get("lab_order_id"):
            data["penunjang"].append({
                "sumber_penunjang": "LABORATORIUM",
                "penunjang_id": item["lab_order_id"],
                "kode_pemeriksaan": None,
                "nama_pemeriksaan": item.get("nomor_order_lab"),
                "status_pemeriksaan": None,
                "catatan": None
            })

        elif item.get("radiologi_order_id"):
            data["penunjang"].append({
                "sumber_penunjang": "RADIOLOGI",
                "penunjang_id": item["radiologi_order_id"],
                "kode_pemeriksaan": None,
                "nama_pemeriksaan": item.get("nomor_order_radiologi"),
                "status_pemeriksaan": None,
                "catatan": None
            })

    # ========================================================
    # 3. DETAIL PERSIAPAN
    # ========================================================

    cur.execute("""
        SELECT
            ok_serah_terima_persiapan_id,
            kode_persiapan,
            status

        FROM public.ok_serah_terima_persiapan_detail

        WHERE ok_serah_terima_id = %s

        ORDER BY ok_serah_terima_persiapan_id
    """, (serah_id,))

    data["persiapan"] = [
        {
            "ok_serah_terima_persiapan_id": row[0],
            "kode_persiapan": row[1],
            "status": bool(row[2])
        }
        for row in cur.fetchall()
    ]

    # ========================================================
    # 4. DETAIL ANATOMI
    # ========================================================

    cur.execute("""
        SELECT
            ok_serah_terima_anatomi_id,
            ok_anatomi_gambar_id,
            gambar_url,
            gambar_nama,
            koordinat_x,
            koordinat_y,
            struktur_anatomi,
            sisi_tubuh,
            lokasi_keterangan,
            catatan

        FROM public.ok_serah_terima_anatomi_detail

        WHERE ok_serah_terima_id = %s

        ORDER BY ok_serah_terima_anatomi_id
    """, (serah_id,))

    data["anatomi"] = [
        _row_to_dict(cur, row)
        for row in cur.fetchall()
    ]

    # ========================================================
    # 5. DETAIL ALAT
    # ========================================================

    cur.execute("""
        SELECT
            ok_serah_terima_alat_id,
            jenis_alat,
            keterangan,
            status

        FROM public.ok_serah_terima_alat_detail

        WHERE ok_serah_terima_id = %s

        ORDER BY ok_serah_terima_alat_id
    """, (serah_id,))

    data["alat"] = [
        {
            "ok_serah_terima_alat_id": row[0],
            "jenis_alat": row[1],
            "keterangan": row[2],
            "status": bool(row[3])
        }
        for row in cur.fetchall()
    ]

    # ========================================================
    # 6. DATA PENERIMAAN PASIEN OK
    # ========================================================

    cur.execute("""
        SELECT
            ok_penerimaan_id,
            ok_rencana_operasi_id,
            ok_serah_terima_id,
            ok_verifikasi_id,
            pegawai_penerima_id,
            nama_petugas_penerima,
            tanggal_penerimaan,
            catatan_penerimaan,
            status_penerimaan,
            created_at,
            updated_at

        FROM public.ok_penerimaan_pasien_trx

        WHERE ok_rencana_operasi_id = %s

        LIMIT 1
    """, (order_id,))

    row_penerimaan = cur.fetchone()

    if row_penerimaan:

        penerimaan = _row_to_dict(cur, row_penerimaan)

        penerimaan_id = penerimaan["ok_penerimaan_id"]

        # Ambil checklist penerimaan
        cur.execute("""
            SELECT
                ok_penerimaan_detail_id,
                kode_pemeriksaan,
                nama_pemeriksaan,
                wajib,
                status_pemeriksaan,
                catatan

            FROM public.ok_penerimaan_pasien_detail_trx

            WHERE ok_penerimaan_id = %s

            ORDER BY ok_penerimaan_detail_id
        """, (penerimaan_id,))

        penerimaan["checklist"] = [
            {
                "ok_penerimaan_detail_id": r[0],
                "kode_pemeriksaan": r[1],
                "nama_pemeriksaan": r[2],
                "wajib": bool(r[3]),
                "status_pemeriksaan": r[4],
                "catatan": r[5]
            }
            for r in cur.fetchall()
        ]

        data["penerimaan"] = penerimaan

    return data


# ============================================================
# HELPER VALIDASI ASESMEN
# ============================================================

ASESMEN_COLUMNS = [
    "riwayat_penyakit",
    "riwayat_penyakit_keluarga",
    "riwayat_anestesi",

    "riwayat_alergi",
    "jenis_alergi",

    "riwayat_merokok",
    "jumlah_merokok",

    "makan_terakhir",
    "jam_makan_terakhir",
    "jumlah_makan_terakhir",

    "pemeriksaan_gigi",
    "pemeriksaan_jalan_nafas",
    "pemeriksaan_jantung",
    "pemeriksaan_paru",
    "pemeriksaan_ekstermitas",
    "pemeriksaan_lain_lain",

    "td_sistolik",
    "td_diastolik",
    "frekuensi_nadi",
    "frekuensi_nafas",
    "suhu",
    "skor_nyeri",

    "keputusan_operasi",

    "anestesi_umum",
    "anestesi_mac",
    "anestesi_nerve_blok",

    "anestesi_regional",
    "jenis_anestesi_regional",

    "anestesi_teknik_khusus",
    "jenis_teknik_khusus",

    "puasa",
    "kebutuhan_darah",

    "kebutuhan_icu",
    "alasan_icu",

    "klasifikasi_asa",
    "obat_anestesi_yang_digunakan",
    "catatan_khusus",

    "dokter_anestesi_id"
]


BOOLEAN_COLUMNS = [
    "riwayat_alergi",
    "riwayat_merokok",
    "makan_terakhir",
    "anestesi_umum",
    "anestesi_mac",
    "anestesi_nerve_blok",
    "anestesi_regional",
    "anestesi_teknik_khusus",
    "kebutuhan_icu"
]


def _normalisasi_asesmen(payload):

    hasil = {}

    for column in ASESMEN_COLUMNS:

        value = payload.get(column)

        if column in BOOLEAN_COLUMNS:
            value = _to_bool(value)

        elif value == "":
            value = None

        hasil[column] = value

    keputusan = hasil.get("keputusan_operasi")

    if keputusan:
        keputusan = str(keputusan).strip().upper()

        if keputusan not in ("SETUJU", "TIDAK_SETUJU"):
            raise ValueError(
                "Keputusan operasi harus SETUJU atau TIDAK_SETUJU."
            )

        hasil["keputusan_operasi"] = keputusan

    return hasil


def _validasi_penunjang(penunjang):

    if penunjang is None:
        return []

    if not isinstance(penunjang, list):
        raise ValueError("Format detail penunjang tidak valid.")

    hasil = []
    kombinasi = set()

    sumber_valid = {
        "LABORATORIUM",
        "RADIOLOGI",
        "EKG",
        "LAINNYA"
    }

    for item in penunjang:

        if not isinstance(item, dict):
            raise ValueError("Format item penunjang tidak valid.")

        sumber = str(
            item.get("sumber_penunjang") or ""
        ).strip().upper()

        penunjang_id = _to_int(
            item.get("penunjang_id")
        )

        if sumber not in sumber_valid:
            raise ValueError(
                "Sumber penunjang tidak valid."
            )

        if not penunjang_id:
            raise ValueError(
                "ID penunjang wajib diisi."
            )

        key = (sumber, penunjang_id)

        if key in kombinasi:
            raise ValueError(
                "Data penunjang yang sama dikirim lebih dari satu kali."
            )

        kombinasi.add(key)

        hasil.append({
            "sumber_penunjang": sumber,
            "penunjang_id": penunjang_id,
            "kode_pemeriksaan": item.get("kode_pemeriksaan") or None,
            "nama_pemeriksaan": item.get("nama_pemeriksaan") or None,
            "status_pemeriksaan": item.get("status_pemeriksaan") or None,
            "catatan": item.get("catatan") or None
        })

    return hasil


def _simpan_detail_penunjang(
    cur,
    asesmen_id,
    penunjang
):

    # Hapus detail lama
    cur.execute("""
        DELETE FROM public.ok_asesmen_pra_anestesi_penunjang_trx

        WHERE ok_asesmen_pra_anestesi_id = %s
    """, (asesmen_id,))

    # Masukkan detail terbaru
    for item in penunjang:

        cur.execute("""
            INSERT INTO public.ok_asesmen_pra_anestesi_penunjang_trx (
                ok_asesmen_pra_anestesi_id,
                sumber_penunjang,
                penunjang_id,
                kode_pemeriksaan,
                nama_pemeriksaan,
                status_pemeriksaan,
                catatan
            )
            VALUES (
                %s, %s, %s, %s, %s, %s, %s
            )
        """, (
            asesmen_id,
            item["sumber_penunjang"],
            item["penunjang_id"],
            item["kode_pemeriksaan"],
            item["nama_pemeriksaan"],
            item["status_pemeriksaan"],
            item["catatan"]
        ))


def _ambil_detail_penunjang(cur, asesmen_id):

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

    return [
        _row_to_dict(cur, row)
        for row in cur.fetchall()
    ]


# ============================================================
# GET DETAIL ASESMEN PRA ANESTESI
#
# GET:
# /api/ok/asesmen-pra-anestesi/detail/<order_id>
#
# LOGIKA:
# 1. Cek asesmen tersimpan.
# 2. Jika ada, ambil header dan detail penunjang.
# 3. Jika belum ada, ambil referensi Serah Terima/Penerimaan OK.
# ============================================================

@ok_asesmen_pra_anestesi_api.route(
    "/detail/<int:order_id>",
    methods=["GET"]
)
def get_detail_asesmen_pra_anestesi(order_id):

    conn = None
    cur = None

    try:

        conn = get_db()
        cur = conn.cursor()

        # ====================================================
        # 1. VALIDASI RENCANA OPERASI DAN IDENTITAS PASIEN
        # ====================================================

        cur.execute("""
            SELECT
                o.ok_rencana_operasi_id,
                o.ok_nomor_rencana,
                o.pasien_id,
                o.kunjungan_id,
                o.kunjungan_inap_id,
                o.dokter_id,
                o.status,

                -- ============================================
                -- IDENTITAS PASIEN
                -- ============================================

                p.no_rm,
                p.nama_lengkap,
                p.jenis_kelamin,
                p.tanggal_lahir,
                p.alamat,

                -- ============================================
                -- WILAYAH PASIEN
                -- ============================================

                p.kelurahan_id,

                kl.nama_kelurahan,
                kl.kode_pos,

                kc.kecamatan_id,
                kc.nama_kecamatan,

                kk.kotakabupaten_id,
                kk.nama_kotakabupaten,

                pv.provinsi_id,
                pv.nama_provinsi,

                -- ============================================
                -- ALAMAT LENGKAP
                -- SAMA DENGAN ASESMEN PRA BEDAH
                -- ============================================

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
                ) AS alamat_lengkap

            FROM public.ok_rencana_operasi_trx o

            INNER JOIN public.pasien_mst p
                ON p.pasien_id = o.pasien_id

            -- RELASI KELURAHAN
            LEFT JOIN public.kelurahan_mst kl
                ON kl.kelurahan_id = p.kelurahan_id

            -- RELASI KECAMATAN
            LEFT JOIN public.kecamatan_mst kc
                ON kc.kecamatan_id = kl.kecamatan_id

            -- RELASI KOTA / KABUPATEN
            LEFT JOIN public.kotakabupaten_mst kk
                ON kk.kotakabupaten_id = kc.kotakabupaten_id

            -- RELASI PROVINSI
            LEFT JOIN public.provinsi_mst pv
                ON pv.provinsi_id = kk.provinsi_id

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
        # 2. SUSUN DATA IDENTITAS PASIEN
        # ====================================================

        pasien = {
            "pasien_id": order.get("pasien_id"),
            "no_rm": order.get("no_rm"),
            "nama_lengkap": order.get("nama_lengkap"),
            "jenis_kelamin": order.get("jenis_kelamin"),
            "tanggal_lahir": order.get("tanggal_lahir"),
            "alamat": order.get("alamat_lengkap")
        }

        # ====================================================
        # 3. CEK HEADER ASESMEN
        # ====================================================

        cur.execute("""
            SELECT *

            FROM public.ok_asesmen_pra_anestesi_trx

            WHERE ok_rencana_operasi_id = %s

            LIMIT 1
        """, (order_id,))

        row_asesmen = cur.fetchone()

        # Konversi langsung sebelum cursor digunakan query lain.
        asesmen = (
            _row_to_dict(cur, row_asesmen)
            if row_asesmen
            else None
        )

        # ====================================================
        # 3A. AMBIL NAMA DOKTER ANESTESI
        # ====================================================

        if asesmen:

            dokter_anestesi_id = asesmen.get(
                "dokter_anestesi_id"
            )

            asesmen["dokter_anestesi_nama"] = ""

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
                    asesmen["dokter_anestesi_nama"] = (
                        row_dokter[0] or ""
                    )



        # ====================================================
        # 4. AMBIL DATA REFERENSI
        # ====================================================

        referensi = _ambil_data_referensi(
            cur,
            order_id
        )

        # ====================================================
        # 5. JIKA ASESMEN SUDAH ADA
        # ====================================================

        if asesmen:

            asesmen_id = asesmen[
                "ok_asesmen_pra_anestesi_id"
            ]

            detail_penunjang = _ambil_detail_penunjang(
                cur,
                asesmen_id
            )

            return jsonify({
                "success": True,
                "exists": True,
                "mode": "UPDATE",
                "msg": "Data asesmen pra anestesi berhasil diambil.",

                "data": {
                    "rencana_operasi": order,
                    "pasien": pasien,
                    "asesmen": asesmen,
                    "penunjang": detail_penunjang,
                    "referensi": referensi
                }

            }), 200

        # ====================================================
        # 6. JIKA BELUM ADA ASESMEN
        # ====================================================

        return jsonify({
            "success": True,
            "exists": False,
            "mode": "INSERT",
            "msg": "Asesmen pra anestesi belum dibuat.",

            "data": {

                "rencana_operasi": order,

                "pasien": pasien,

                "asesmen": None,

                "penunjang": referensi["penunjang"],

                "referensi": referensi

            }

        }), 200

    except Exception as e:

        print(
            "[ERROR GET ASESMEN PRA ANESTESI]:",
            e
        )

        import traceback
        traceback.print_exc()

        return jsonify({
            "success": False,
            "exists": False,
            "data": None,
            "msg": "Gagal mengambil data asesmen pra anestesi.",
            "detail": str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()




# ============================================================
# SIMPAN ASESMEN PRA ANESTESI
#
# POST:
# /api/ok/asesmen-pra-anestesi/simpan
# ============================================================

@ok_asesmen_pra_anestesi_api.route(
    "/simpan",
    methods=["POST"]
)
def simpan_asesmen_pra_anestesi():

    conn = None
    cur = None

    try:
        # ====================================================
        # 1. VALIDASI LOGIN
        # ====================================================

        users_id = session.get("users_id")

        if not users_id:
            return jsonify({
                "success": False,
                "msg": "Sesi login sudah berakhir."
            }), 401

        # ====================================================
        # 2. AMBIL PAYLOAD FORM
        # ====================================================

        asesmen_payload, payload = _get_payload()

        order_id = _to_int(
            payload.get("ok_rencana_operasi_id")
            or asesmen_payload.get("ok_rencana_operasi_id")
        )

        if not order_id:
            raise ValueError(
                "Rencana operasi wajib dipilih."
            )

        # Ambil seluruh nilai dari form yang dikirim pengguna.
        # Tidak mengambil ulang data SOAP saat proses simpan.
        asesmen = _normalisasi_asesmen(
            asesmen_payload
        )

        penunjang = _validasi_penunjang(
            payload.get("penunjang", [])
        )

        # ====================================================
        # 3. KONEKSI DATABASE
        # ====================================================

        conn = get_db()
        cur = conn.cursor()

        # ====================================================
        # 4. LOCK RENCANA OPERASI
        # ====================================================

        cur.execute("""
            SELECT
                ok_rencana_operasi_id
            FROM public.ok_rencana_operasi_trx
            WHERE ok_rencana_operasi_id = %s
            FOR UPDATE
        """, (order_id,))

        if not cur.fetchone():
            raise ValueError(
                "Rencana operasi tidak ditemukan."
            )

        # ====================================================
        # 5. CEK DUPLIKASI ASESMEN
        # ====================================================

        cur.execute("""
            SELECT
                ok_asesmen_pra_anestesi_id
            FROM public.ok_asesmen_pra_anestesi_trx
            WHERE ok_rencana_operasi_id = %s
            LIMIT 1
            FOR UPDATE
        """, (order_id,))

        if cur.fetchone():
            raise ValueError(
                "Asesmen pra anestesi untuk rencana operasi ini "
                "sudah tersimpan. Silakan gunakan menu update."
            )

        # ====================================================
        # 6. SIAPKAN DATA INSERT
        # ====================================================

        columns = (
            ["ok_rencana_operasi_id"]
            + ASESMEN_COLUMNS
            + [
                "users_id",
                "created_at",
                "updated_at"
            ]
        )

        waktu_simpan = datetime.now()

        values = (
            [order_id]
            + [
                asesmen[column]
                for column in ASESMEN_COLUMNS
            ]
            + [
                users_id,
                waktu_simpan,
                waktu_simpan
            ]
        )

        placeholders = ["%s"] * len(values)

        # ====================================================
        # 7. INSERT HEADER ASESMEN
        # ====================================================

        cur.execute(
            f"""
                INSERT INTO public.ok_asesmen_pra_anestesi_trx (
                    {", ".join(columns)}
                )
                VALUES (
                    {", ".join(placeholders)}
                )
                RETURNING
                    ok_asesmen_pra_anestesi_id
            """,
            tuple(values)
        )

        row = cur.fetchone()

        if not row:
            raise ValueError(
                "Gagal mendapatkan ID asesmen setelah penyimpanan."
            )

        asesmen_id = row[0]

        # ====================================================
        # 8. SIMPAN DETAIL PENUNJANG
        # ====================================================

        _simpan_detail_penunjang(
            cur,
            asesmen_id,
            penunjang
        )

        # ====================================================
        # 9. COMMIT
        # ====================================================

        conn.commit()

        return jsonify({
            "success": True,
            "msg": "Asesmen pra anestesi berhasil disimpan.",
            "data": {
                "ok_asesmen_pra_anestesi_id": asesmen_id,
                "ok_rencana_operasi_id": order_id
            }
        }), 200

    except ValueError as e:

        if conn:
            conn.rollback()

        return jsonify({
            "success": False,
            "msg": str(e)
        }), 400

    except Exception as e:

        if conn:
            conn.rollback()

        print(
            "[ERROR SIMPAN ASESMEN PRA ANESTESI]:",
            e
        )

        import traceback
        traceback.print_exc()

        return jsonify({
            "success": False,
            "msg": "Terjadi kesalahan saat menyimpan asesmen pra anestesi.",
            "detail": str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()


# ============================================================
# UPDATE ASESMEN PRA ANESTESI
#
# PUT:
# /api/ok/asesmen-pra-anestesi/update/<asesmen_id>
# ============================================================

@ok_asesmen_pra_anestesi_api.route(
    "/update/<int:asesmen_id>",
    methods=["PUT"]
)
def update_asesmen_pra_anestesi(asesmen_id):

    conn = None
    cur = None

    try:
        # ====================================================
        # 1. VALIDASI LOGIN
        # ====================================================

        users_id = session.get("users_id")

        if not users_id:
            return jsonify({
                "success": False,
                "msg": "Sesi login sudah berakhir."
            }), 401

        # ====================================================
        # 2. AMBIL PAYLOAD FORM
        # ====================================================

        asesmen_payload, payload = _get_payload()

        order_id = _to_int(
            payload.get("ok_rencana_operasi_id")
            or asesmen_payload.get("ok_rencana_operasi_id")
        )

        if not order_id:
            raise ValueError(
                "Rencana operasi wajib diisi."
            )

        # Gunakan seluruh nilai terbaru dari form.
        # Tidak mengambil ulang data SOAP saat update.
        asesmen = _normalisasi_asesmen(
            asesmen_payload
        )

        penunjang = _validasi_penunjang(
            payload.get("penunjang", [])
        )

        # ====================================================
        # 3. KONEKSI DATABASE
        # ====================================================

        conn = get_db()
        cur = conn.cursor()

        # ====================================================
        # 4. LOCK DATA ASESMEN
        # ====================================================

        cur.execute("""
            SELECT
                ok_asesmen_pra_anestesi_id,
                ok_rencana_operasi_id
            FROM public.ok_asesmen_pra_anestesi_trx
            WHERE ok_asesmen_pra_anestesi_id = %s
            FOR UPDATE
        """, (asesmen_id,))

        row = cur.fetchone()

        if not row:
            raise ValueError(
                "Data asesmen pra anestesi tidak ditemukan."
            )

        asesmen_id_db = row[0]
        order_id_db = row[1]

        # ====================================================
        # 5. VALIDASI RENCANA OPERASI
        # ====================================================

        if int(order_id_db) != int(order_id):
            raise ValueError(
                "Rencana operasi tidak sesuai dengan data asesmen."
            )

        # ====================================================
        # 6. SIAPKAN KOLOM UPDATE
        # ====================================================

        set_columns = [
            f"{column} = %s"
            for column in ASESMEN_COLUMNS
        ]

        set_columns.extend([
            "users_id = %s",
            "updated_at = CURRENT_TIMESTAMP"
        ])

        values = [
            asesmen[column]
            for column in ASESMEN_COLUMNS
        ]

        values.extend([
            users_id,
            asesmen_id_db
        ])

        # ====================================================
        # 7. UPDATE HEADER ASESMEN
        # ====================================================

        cur.execute(
            f"""
                UPDATE public.ok_asesmen_pra_anestesi_trx
                SET
                    {", ".join(set_columns)}
                WHERE ok_asesmen_pra_anestesi_id = %s
            """,
            tuple(values)
        )

        # ====================================================
        # 8. UPDATE DETAIL PENUNJANG
        # ====================================================

        _simpan_detail_penunjang(
            cur,
            asesmen_id_db,
            penunjang
        )

        # ====================================================
        # 9. COMMIT
        # ====================================================

        conn.commit()

        return jsonify({
            "success": True,
            "msg": "Asesmen pra anestesi berhasil diperbarui.",
            "data": {
                "ok_asesmen_pra_anestesi_id": asesmen_id_db,
                "ok_rencana_operasi_id": order_id_db
            }
        }), 200

    except ValueError as e:

        if conn:
            conn.rollback()

        return jsonify({
            "success": False,
            "msg": str(e)
        }), 400

    except Exception as e:

        if conn:
            conn.rollback()

        print(
            "[ERROR UPDATE ASESMEN PRA ANESTESI]:",
            e
        )

        import traceback
        traceback.print_exc()

        return jsonify({
            "success": False,
            "msg": "Terjadi kesalahan saat memperbarui asesmen pra anestesi.",
            "detail": str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()



# ============================================================
# GET AUTOCOMPLETE DOKTER ANESTESI
# GET /api/ok/asesmen-pra-anestesi/cari-dokter?q=
# ============================================================

@ok_asesmen_pra_anestesi_api.route(
    "/cari-dokter",
    methods=["GET"]
)
def cari_dokter_anestesi():

    if "users_id" not in session:
        return jsonify({
            "success": False,
            "msg": "Sesi login tidak ditemukan."
        }), 401

    conn = None
    cur = None

    try:

        keyword = request.args.get("q", "").strip()

        if len(keyword) < 2:
            return jsonify({
                "success": True,
                "data": []
            }), 200

        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                dokter_id,

                TRIM(
                    CONCAT_WS(
                        ' ',
                        NULLIF(TRIM(gelar_depan), ''),
                        NULLIF(TRIM(nama_dokter), ''),
                        NULLIF(TRIM(gelar_belakang), '')
                    )
                ) AS nama_lengkap

            FROM dokter_mst

            WHERE status IS TRUE
              AND (
                    nama_dokter ILIKE %s
                    OR gelar_depan ILIKE %s
                    OR gelar_belakang ILIKE %s
              )

            ORDER BY nama_dokter ASC

            LIMIT 20

        """, (
            f"%{keyword}%",
            f"%{keyword}%",
            f"%{keyword}%"
        ))

        rows = cur.fetchall()

        data = [
            {
                "dokter_id": row[0],
                "nama_lengkap": row[1]
            }
            for row in rows
        ]

        return jsonify({
            "success": True,
            "data": data
        }), 200

    except Exception as e:

        print("[ERROR CARI DOKTER ANESTESI]:", str(e))

        return jsonify({
            "success": False,
            "msg": "Gagal mengambil daftar dokter."
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()


# ============================================================
# GET REFERENSI SOAP UNTUK ASESMEN PRA ANESTESI
#
# GET:
# /api/ok/asesmen-pra-anestesi/referensi-soap/<order_id>
#
# Mengambil:
# 1. Anamnesa terakhir yang terisi
# 2. Alergi obat terakhir yang terisi
# 3. Alergi makanan terakhir yang terisi
#
# Masing-masing dicari secara terpisah.
# ============================================================

@ok_asesmen_pra_anestesi_api.route(
    "/referensi-soap/<int:order_id>",
    methods=["GET"]
)
def get_referensi_soap_asesmen_pra_anestesi(order_id):

    conn = None
    cur = None

    try:

        # ====================================================
        # 1. VALIDASI LOGIN
        # ====================================================

        if "users_id" not in session:
            return jsonify({
                "success": False,
                "msg": "Sesi login sudah berakhir."
            }), 401

        conn = get_db()
        cur = conn.cursor()

        # ====================================================
        # 2. AMBIL KUNJUNGAN DARI RENCANA OPERASI
        # ====================================================

        cur.execute("""
            SELECT
                ok_rencana_operasi_id,
                kunjungan_id,
                kunjungan_inap_id,
                pasien_id

            FROM public.ok_rencana_operasi_trx

            WHERE ok_rencana_operasi_id = %s

            LIMIT 1
        """, (order_id,))

        row_order = cur.fetchone()

        if not row_order:
            return jsonify({
                "success": False,
                "msg": "Rencana operasi tidak ditemukan."
            }), 404

        order = _row_to_dict(cur, row_order)

        kunjungan_id = order["kunjungan_id"]
        kunjungan_inap_id = order["kunjungan_inap_id"]

        # ====================================================
        # 3. AMBIL ANAMNESA TERAKHIR YANG MEMILIKI ISI
        # ====================================================

        cur.execute("""
            SELECT
                s.soap_id,
                s.tanggal_soap,
                a.anamnesa

            FROM public.soap_trx s

            INNER JOIN public.soap_anamnesa_trx a
                ON a.soap_id = s.soap_id

            WHERE s.kunjungan_id = %s

              AND (
                    s.kunjungan_inap_id = %s
                    OR (
                        %s IS NULL
                        AND s.kunjungan_inap_id IS NULL
                    )
              )

              AND NULLIF(TRIM(a.anamnesa), '') IS NOT NULL

            ORDER BY
                s.tanggal_soap DESC,
                s.soap_id DESC

            LIMIT 1
        """, (
            kunjungan_id,
            kunjungan_inap_id,
            kunjungan_inap_id
        ))

        row_anamnesa = cur.fetchone()

        anamnesa = _row_to_dict(
            cur,
            row_anamnesa
        ) if row_anamnesa else None

        # ====================================================
        # 4. AMBIL ALERGI OBAT TERAKHIR YANG MEMILIKI ISI
        # ====================================================

        cur.execute("""
            SELECT
                s.soap_id,
                s.tanggal_soap,
                a.alergi_obat

            FROM public.soap_trx s

            INNER JOIN public.soap_anamnesa_trx a
                ON a.soap_id = s.soap_id

            WHERE s.kunjungan_id = %s

              AND (
                    s.kunjungan_inap_id = %s
                    OR (
                        %s IS NULL
                        AND s.kunjungan_inap_id IS NULL
                    )
              )

              AND NULLIF(TRIM(a.alergi_obat), '') IS NOT NULL

            ORDER BY
                s.tanggal_soap DESC,
                s.soap_id DESC

            LIMIT 1
        """, (
            kunjungan_id,
            kunjungan_inap_id,
            kunjungan_inap_id
        ))

        row_alergi_obat = cur.fetchone()

        alergi_obat = _row_to_dict(
            cur,
            row_alergi_obat
        ) if row_alergi_obat else None

        # ====================================================
        # 5. AMBIL ALERGI MAKANAN TERAKHIR YANG MEMILIKI ISI
        # ====================================================

        cur.execute("""
            SELECT
                s.soap_id,
                s.tanggal_soap,
                a.alergi_makanan

            FROM public.soap_trx s

            INNER JOIN public.soap_anamnesa_trx a
                ON a.soap_id = s.soap_id

            WHERE s.kunjungan_id = %s

              AND (
                    s.kunjungan_inap_id = %s
                    OR (
                        %s IS NULL
                        AND s.kunjungan_inap_id IS NULL
                    )
              )

              AND NULLIF(TRIM(a.alergi_makanan), '') IS NOT NULL

            ORDER BY
                s.tanggal_soap DESC,
                s.soap_id DESC

            LIMIT 1
        """, (
            kunjungan_id,
            kunjungan_inap_id,
            kunjungan_inap_id
        ))

        row_alergi_makanan = cur.fetchone()

        alergi_makanan = _row_to_dict(
            cur,
            row_alergi_makanan
        ) if row_alergi_makanan else None

        # ====================================================
        # 6. RESPONSE
        # ====================================================

        return jsonify({

            "success": True,

            "msg": "Referensi SOAP berhasil diambil.",

            "data": {

                "kunjungan_id": kunjungan_id,

                "kunjungan_inap_id": kunjungan_inap_id,

                "anamnesa": (
                    anamnesa["anamnesa"]
                    if anamnesa else None
                ),

                "anamnesa_soap_id": (
                    anamnesa["soap_id"]
                    if anamnesa else None
                ),

                "alergi_obat": (
                    alergi_obat["alergi_obat"]
                    if alergi_obat else None
                ),

                "alergi_obat_soap_id": (
                    alergi_obat["soap_id"]
                    if alergi_obat else None
                ),

                "alergi_makanan": (
                    alergi_makanan["alergi_makanan"]
                    if alergi_makanan else None
                ),

                "alergi_makanan_soap_id": (
                    alergi_makanan["soap_id"]
                    if alergi_makanan else None
                )

            }

        }), 200

    except Exception as e:

        print(
            "[ERROR REFERENSI SOAP ASESMEN ANESTESI]:",
            e
        )

        import traceback
        traceback.print_exc()

        return jsonify({
            "success": False,
            "msg": "Gagal mengambil referensi SOAP.",
            "detail": str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()
