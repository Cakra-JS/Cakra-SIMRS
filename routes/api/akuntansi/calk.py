
from flask import Blueprint, request, jsonify, current_app
from extensions.db import get_db

from datetime import date
from decimal import Decimal


# =====================================================
# BLUEPRINT CALK
# =====================================================

calk_api_bp = Blueprint(
    "calk_api_bp",
    __name__,
    url_prefix="/api/akuntansi/calk"
)


# =====================================================
# HELPER: KONVERSI ANGKA
# =====================================================

def angka(value):
    return float(value or 0)


# =====================================================
# HELPER: HITUNG SALDO NORMAL
# =====================================================

def hitung_saldo(debit, kredit, normal):

    normal = str(normal or "").strip().upper()

    if normal in ("K", "KREDIT", "CREDIT"):
        return kredit - debit

    return debit - kredit


# =====================================================
# HELPER: FORMAT TANGGAL
# =====================================================

def format_tanggal(value):

    if isinstance(value, date):
        return value.strftime("%d/%m/%Y")

    return None


# =====================================================
# API: LAPORAN CATATAN ATAS LAPORAN KEUANGAN
#
# SUMBER:
# - jurnal_rekening_trx
# - jurnal_rekening_detail
# - jurnal_coa_mst
#
# HANYA JURNAL POSTED
# HANYA COA LEVEL 5
# =====================================================

@calk_api_bp.route("/list", methods=["GET"])
def list_calk():

    conn = None
    cur = None

    try:

        # =================================================
        # 1. PARAMETER PERIODE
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
                "message": "Format tanggal tidak valid. Gunakan YYYY-MM-DD."
            }), 400

        if tanggal_awal > tanggal_akhir:

            return jsonify({
                "success": False,
                "message": "Tanggal awal tidak boleh melebihi tanggal akhir."
            }), 400

        # =================================================
        # 2. KONEKSI DATABASE
        # =================================================

        conn = get_db()
        cur = conn.cursor()

        # =================================================
        # 3. AMBIL SALDO COA LEVEL 5
        #
        # Saldo awal:
        # Seluruh jurnal POSTED sebelum tanggal awal.
        #
        # Mutasi:
        # Seluruh jurnal POSTED selama periode.
        #
        # Saldo akhir:
        # Saldo awal + mutasi berdasarkan normal balance.
        #
        # Agregasi langsung di PostgreSQL.
        # =================================================

        cur.execute("""
            SELECT

                coa.jurnal_coa_id,
                coa.jurnal_coa_code,
                coa.jurnal_coa_nama,
                coa.normal_balance,

                -- =====================================
                -- SALDO AWAL DEBIT
                -- =====================================

                COALESCE(
                    SUM(d.debit) FILTER (
                        WHERE h.tanggal_jurnal < %s
                    ),
                    0
                ) AS saldo_awal_debit,

                -- =====================================
                -- SALDO AWAL KREDIT
                -- =====================================

                COALESCE(
                    SUM(d.kredit) FILTER (
                        WHERE h.tanggal_jurnal < %s
                    ),
                    0
                ) AS saldo_awal_kredit,

                -- =====================================
                -- MUTASI DEBIT
                -- =====================================

                COALESCE(
                    SUM(d.debit) FILTER (
                        WHERE h.tanggal_jurnal >= %s
                          AND h.tanggal_jurnal < (%s::date + INTERVAL '1 day')
                    ),
                    0
                ) AS total_debit,

                -- =====================================
                -- MUTASI KREDIT
                -- =====================================

                COALESCE(
                    SUM(d.kredit) FILTER (
                        WHERE h.tanggal_jurnal >= %s
                          AND h.tanggal_jurnal < (%s::date + INTERVAL '1 day')
                    ),
                    0
                ) AS total_kredit

            FROM jurnal_coa_mst coa

            LEFT JOIN jurnal_rekening_detail d
                ON d.jurnal_coa_id = coa.jurnal_coa_id

            LEFT JOIN jurnal_rekening_trx h
                ON h.jurnal_rekening_trx_id =
                   d.jurnal_rekening_trx_id
               AND h.status_jurnal = 'POSTED'
               AND h.tanggal_jurnal < (%s::date + INTERVAL '1 day')

            WHERE coa.status = TRUE
              AND coa.level = 5

            GROUP BY
                coa.jurnal_coa_id,
                coa.jurnal_coa_code,
                coa.jurnal_coa_nama,
                coa.normal_balance

            ORDER BY
                coa.jurnal_coa_code

        """, (
            tanggal_awal,
            tanggal_awal,
            tanggal_awal,
            tanggal_akhir,
            tanggal_awal,
            tanggal_akhir,
            tanggal_akhir
        ))

        rows = cur.fetchall()

        # =================================================
        # 4. SIAPKAN DATA CALK
        # =================================================

        daftar_catatan = []

        total_saldo_awal = Decimal("0")
        total_debit = Decimal("0")
        total_kredit = Decimal("0")
        total_saldo_akhir = Decimal("0")

        nomor = 1

        for r in rows:

            jurnal_coa_id = r[0]
            kode_coa = r[1]
            nama_coa = r[2]
            normal_balance = r[3]

            saldo_awal_debit = Decimal(str(r[4] or 0))
            saldo_awal_kredit = Decimal(str(r[5] or 0))

            total_debit_akun = Decimal(str(r[6] or 0))
            total_kredit_akun = Decimal(str(r[7] or 0))

            # =============================================
            # HITUNG SALDO AWAL
            # =============================================

            saldo_awal = hitung_saldo(
                saldo_awal_debit,
                saldo_awal_kredit,
                normal_balance
            )

            # =============================================
            # HITUNG MUTASI
            # =============================================

            mutasi = hitung_saldo(
                total_debit_akun,
                total_kredit_akun,
                normal_balance
            )

            # =============================================
            # HITUNG SALDO AKHIR
            # =============================================

            saldo_akhir = saldo_awal + mutasi

            # =============================================
            # ABAIKAN AKUN TANPA SALDO DAN TRANSAKSI
            # =============================================

            if (
                saldo_awal == 0
                and total_debit_akun == 0
                and total_kredit_akun == 0
            ):
                continue

            # =============================================
            # SIMPAN CATATAN
            # =============================================

            daftar_catatan.append({

                "nomor": nomor,

                "jurnal_coa_id": jurnal_coa_id,

                "kode_coa": kode_coa,

                "nama_coa": nama_coa,

                "normal_balance": normal_balance,

                "saldo_awal": angka(saldo_awal),

                "saldo_awal_debit": angka(
                    saldo_awal_debit
                ),

                "saldo_awal_kredit": angka(
                    saldo_awal_kredit
                ),

                "total_debit": angka(
                    total_debit_akun
                ),

                "total_kredit": angka(
                    total_kredit_akun
                ),

                "mutasi": angka(mutasi),

                "saldo_akhir": angka(saldo_akhir)

            })

            nomor += 1

            # =============================================
            # TOTAL SUMMARY
            # =============================================

            total_saldo_awal += saldo_awal
            total_debit += total_debit_akun
            total_kredit += total_kredit_akun
            total_saldo_akhir += saldo_akhir

        # =================================================
        # 5. SUSUN BAGIAN CATATAN
        #
        # Untuk saat ini seluruh rincian akun disajikan
        # dalam satu bagian. Pengelompokan berdasarkan
        # Aset, Liabilitas, Ekuitas, Pendapatan, dan Beban
        # memerlukan relasi/klasifikasi COA yang belum
        # tersedia pada struktur kode yang dikirim.
        # =================================================

        sections = []

        if daftar_catatan:

            sections.append({

                "nomor_bagian": 1,

                "judul": "Rincian Saldo Akun",

                "deskripsi": (
                    "Rincian saldo akun berdasarkan jurnal "
                    "yang telah berstatus POSTED selama "
                    "periode laporan."
                ),

                "total_catatan": len(daftar_catatan),

                "data": daftar_catatan

            })

        # =================================================
        # 6. SUMMARY
        # =================================================

        summary = {

            "jumlah_catatan": len(daftar_catatan),

            "jumlah_bagian": len(sections),

            "total_saldo_awal": angka(total_saldo_awal),

            "total_debit": angka(total_debit),

            "total_kredit": angka(total_kredit),

            "total_saldo_akhir": angka(total_saldo_akhir)

        }

        # =================================================
        # 7. RESPONSE
        # =================================================

        return jsonify({

            "success": True,

            "periode": {

                "tanggal_awal": tanggal_awal.isoformat(),

                "tanggal_akhir": tanggal_akhir.isoformat(),

                "tanggal_awal_format": format_tanggal(
                    tanggal_awal
                ),

                "tanggal_akhir_format": format_tanggal(
                    tanggal_akhir
                )

            },

            "total_catatan": len(daftar_catatan),

            "total_bagian": len(sections),

            "sections": sections,

            "summary": summary

        })

    except Exception as e:

        if conn:
            conn.rollback()

        current_app.logger.exception(
            "Gagal mengambil Catatan atas Laporan Keuangan"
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
