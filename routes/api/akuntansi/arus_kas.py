
from flask import Blueprint, request, jsonify, current_app
from extensions.db import get_db

from datetime import date, datetime, time
from decimal import Decimal
from collections import defaultdict


# =====================================================
# BLUEPRINT ARUS KAS
# =====================================================

arus_kas_bp = Blueprint(
    "arus_kas_bp",
    __name__,
    url_prefix="/api/akuntansi/arus-kas"
)


# =====================================================
# HELPER: DECIMAL
# =====================================================

def decimal_value(value):
    return Decimal(str(value or 0))


def angka(value):
    return float(value or 0)


# =====================================================
# HELPER: KLASIFIKASI AKTIVITAS
#
# SEMENTARA BERDASARKAN KELOMPOK COA
#
# OPERASI:
# - Aset lancar selain kas (11)
# - Kewajiban jangka pendek (21)
# - Pendapatan dan beban (4,5,6,7,8)
#
# INVESTASI:
# - Aset tetap (12)
#
# PENDANAAN:
# - Kewajiban jangka panjang (22)
# - Ekuitas (3)
# =====================================================

def klasifikasi_aktivitas(prefixes):

    if not prefixes:
        return "BELUM_DIKLASIFIKASIKAN"

    kategori = set()

    for prefix in prefixes:

        prefix = str(prefix or "")

        if prefix in ("11", "21"):

            kategori.add("OPERASI")

        elif prefix == "12":

            kategori.add("INVESTASI")

        elif prefix == "22" or prefix.startswith("3"):

            kategori.add("PENDANAAN")

        elif prefix.startswith(("4", "5", "6", "7", "8")):

            kategori.add("OPERASI")

        else:

            kategori.add("BELUM_DIKLASIFIKASIKAN")

    # Satu transaksi hanya boleh memiliki satu kategori
    if len(kategori) == 1:
        return kategori.pop()

    return "BELUM_DIKLASIFIKASIKAN"


# =====================================================
# HELPER: TAMBAH DETAIL ARUS KAS
# =====================================================

def tambah_detail(target, uraian, jumlah):

    jumlah = decimal_value(jumlah)

    if jumlah == 0:
        return

    if uraian not in target:

        target[uraian] = {
            "uraian": uraian,
            "kas_masuk": Decimal("0"),
            "kas_keluar": Decimal("0"),
            "jumlah": Decimal("0")
        }

    target[uraian]["jumlah"] += jumlah

    if jumlah > 0:

        target[uraian]["kas_masuk"] += jumlah

    else:

        target[uraian]["kas_keluar"] += abs(jumlah)


# =====================================================
# HELPER: SERIALISASI DETAIL
# =====================================================

def serialisasi_detail(data):

    result = []

    for item in sorted(
        data.values(),
        key=lambda x: x["uraian"].lower()
    ):

        result.append({

            "uraian": item["uraian"],

            "kas_masuk": angka(item["kas_masuk"]),

            "kas_keluar": angka(item["kas_keluar"]),

            "jumlah": angka(item["jumlah"])

        })

    return result


# =====================================================
# API: LAPORAN ARUS KAS
#
# SUMBER:
# - jurnal_rekening_trx
# - jurnal_rekening_detail
# - jurnal_coa_mst
#
# HANYA JURNAL POSTED
#
# KAS/BANK:
# COA LEVEL 5
# KODE KELOMPOK 111
#
# SALDO AWAL:
# Seluruh mutasi sebelum tanggal awal.
#
# MUTASI:
# Tanggal awal sampai tanggal akhir.
# =====================================================

@arus_kas_bp.route("/list", methods=["GET"])
def list_arus_kas():

    conn = None
    cur = None

    try:

        # =================================================
        # 1. PARAMETER FILTER
        # =================================================

        tanggal_awal = request.args.get("tanggal_awal")
        tanggal_akhir = request.args.get("tanggal_akhir")

        if not tanggal_awal or not tanggal_akhir:

            return jsonify({
                "success": False,
                "message": "Tanggal awal dan tanggal akhir wajib diisi."
            }), 400

        try:

            tanggal_awal = date.fromisoformat(tanggal_awal)
            tanggal_akhir = date.fromisoformat(tanggal_akhir)

        except ValueError:

            return jsonify({
                "success": False,
                "message": "Format tanggal tidak valid."
            }), 400

        if tanggal_awal > tanggal_akhir:

            return jsonify({
                "success": False,
                "message": "Tanggal awal tidak boleh melebihi tanggal akhir."
            }), 400

        # Batas awal periode dalam bentuk datetime agar bisa
        # dibandingkan dengan tanggal_jurnal yang memiliki jam.
        batas_awal = datetime.combine(tanggal_awal, time.min)

        # =================================================
        # 2. KONEKSI DATABASE
        # =================================================

        conn = get_db()
        cur = conn.cursor()

        # =================================================
        # 3. AMBIL MUTASI KAS DAN BANK
        #
        # cash_mutasi:
        # Menghitung debit dan kredit rekening kas/bank.
        #
        # lawan_transaksi:
        # Mengambil rekening lawan di jurnal yang sama.
        #
        # Dipisahkan menjadi CTE agar nilai debit/kredit
        # kas tidak berlipat akibat JOIN detail lawan.
        # =================================================

        cur.execute("""

            WITH cash_mutasi AS (

                SELECT

                    h.jurnal_rekening_trx_id,

                    h.tanggal_jurnal,

                    SUM(d.debit) AS kas_debit,

                    SUM(d.kredit) AS kas_kredit

                FROM jurnal_rekening_trx h

                JOIN jurnal_rekening_detail d
                    ON d.jurnal_rekening_trx_id =
                       h.jurnal_rekening_trx_id

                JOIN jurnal_coa_mst coa
                    ON coa.jurnal_coa_id = d.jurnal_coa_id

                WHERE h.status_jurnal = 'POSTED'

                  AND coa.status = TRUE

                  AND coa.level = 5

                  AND LEFT(
                      coa.jurnal_coa_code,
                      3
                  ) = '111'

                  AND h.tanggal_jurnal < (
                      %s::date + INTERVAL '1 day'
                  )

                GROUP BY
                    h.jurnal_rekening_trx_id,
                    h.tanggal_jurnal

            ),

            lawan_transaksi AS (

                SELECT

                    d.jurnal_rekening_trx_id,

                    STRING_AGG(
                        DISTINCT
                        coa.jurnal_coa_code
                        || ' - ' ||
                        coa.jurnal_coa_nama,
                        ', '
                        ORDER BY
                        coa.jurnal_coa_code
                        || ' - ' ||
                        coa.jurnal_coa_nama
                    ) AS uraian,

                    ARRAY_AGG(
                        DISTINCT LEFT(
                            coa.jurnal_coa_code,
                            2
                        )
                    ) AS prefixes

                FROM jurnal_rekening_detail d

                JOIN jurnal_coa_mst coa
                    ON coa.jurnal_coa_id = d.jurnal_coa_id

                WHERE coa.status = TRUE

                  AND NOT (
                      coa.level = 5
                      AND LEFT(
                          coa.jurnal_coa_code,
                          3
                      ) = '111'
                  )

                GROUP BY
                    d.jurnal_rekening_trx_id

            )

            SELECT

                cm.jurnal_rekening_trx_id,

                cm.tanggal_jurnal,

                COALESCE(
                    cm.kas_debit,
                    0
                ) AS kas_debit,

                COALESCE(
                    cm.kas_kredit,
                    0
                ) AS kas_kredit,

                lt.uraian,

                lt.prefixes

            FROM cash_mutasi cm

            LEFT JOIN lawan_transaksi lt
                ON lt.jurnal_rekening_trx_id =
                   cm.jurnal_rekening_trx_id

            ORDER BY
                cm.tanggal_jurnal,
                cm.jurnal_rekening_trx_id

        """, (tanggal_akhir,))

        daftar_mutasi = cur.fetchall()

        # =================================================
        # 4. INISIALISASI SALDO DAN DETAIL
        # =================================================

        saldo_awal = Decimal("0")

        total_kas_masuk = Decimal("0")

        total_kas_keluar = Decimal("0")

        operasi = defaultdict(dict)

        investasi = defaultdict(dict)

        pendanaan = defaultdict(dict)

        belum_terklasifikasi = defaultdict(dict)

        total_operasi = Decimal("0")

        total_investasi = Decimal("0")

        total_pendanaan = Decimal("0")

        total_belum_terklasifikasi = Decimal("0")

        # =================================================
        # 5. PROSES MUTASI
        # =================================================

        for row in daftar_mutasi:

            jurnal_id = row[0]

            tanggal_jurnal = row[1]

            kas_debit = decimal_value(row[2])

            kas_kredit = decimal_value(row[3])

            uraian = row[4] or "Transaksi kas/bank"

            prefixes = row[5] or []

            mutasi_bersih = kas_debit - kas_kredit

            # =============================================
            # SALDO AWAL
            # =============================================

            if tanggal_jurnal < batas_awal:

                saldo_awal += mutasi_bersih

                continue

            # =============================================
            # MUTASI PERIODE
            # =============================================

            total_kas_masuk += kas_debit

            total_kas_keluar += kas_kredit

            if mutasi_bersih == 0:
                continue

            # =============================================
            # KLASIFIKASI AKTIVITAS
            # =============================================

            kategori = klasifikasi_aktivitas(prefixes)

            if kategori == "OPERASI":

                tambah_detail(
                    operasi,
                    uraian,
                    mutasi_bersih
                )

                total_operasi += mutasi_bersih

            elif kategori == "INVESTASI":

                tambah_detail(
                    investasi,
                    uraian,
                    mutasi_bersih
                )

                total_investasi += mutasi_bersih

            elif kategori == "PENDANAAN":

                tambah_detail(
                    pendanaan,
                    uraian,
                    mutasi_bersih
                )

                total_pendanaan += mutasi_bersih

            else:

                tambah_detail(
                    belum_terklasifikasi,
                    uraian,
                    mutasi_bersih
                )

                total_belum_terklasifikasi += mutasi_bersih

        # =================================================
        # 6. HITUNG KENAIKAN / PENURUNAN KAS
        #
        # Menggunakan mutasi bersih aktual seluruh kas/bank.
        # Termasuk transaksi yang belum terklasifikasi.
        # =================================================

        kenaikan_penurunan = (
            total_kas_masuk - total_kas_keluar
        )

        saldo_akhir = (
            saldo_awal + kenaikan_penurunan
        )

        # =================================================
        # 7. RESPONSE
        # =================================================

        return jsonify({

            "success": True,

            "periode": {

                "tanggal_awal": tanggal_awal.isoformat(),

                "tanggal_akhir": tanggal_akhir.isoformat()

            },

            "summary": {

                "saldo_awal": angka(saldo_awal),

                "total_kas_masuk": angka(total_kas_masuk),

                "total_kas_keluar": angka(total_kas_keluar),

                "arus_operasi": angka(total_operasi),

                "arus_investasi": angka(total_investasi),

                "arus_pendanaan": angka(total_pendanaan),

                "belum_terklasifikasi": angka(
                    total_belum_terklasifikasi
                ),

                "kenaikan_penurunan": angka(
                    kenaikan_penurunan
                ),

                "saldo_akhir": angka(saldo_akhir)

            },

            "data": {

                "operasi": serialisasi_detail(operasi),

                "investasi": serialisasi_detail(investasi),

                "pendanaan": serialisasi_detail(pendanaan),

                "belum_terklasifikasi": serialisasi_detail(
                    belum_terklasifikasi
                )

            }

        })

    except Exception as e:

        if conn:
            conn.rollback()

        current_app.logger.exception(
            "Gagal mengambil laporan Arus Kas"
        )

        return jsonify({

            "success": False,

            "message": str(e)

        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()
