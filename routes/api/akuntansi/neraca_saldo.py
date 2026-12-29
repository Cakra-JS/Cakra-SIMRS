
from flask import Blueprint, request, jsonify, current_app
from extensions.db import get_db

from datetime import date
from decimal import Decimal


# =====================================================
# BLUEPRINT NERACA SALDO
# =====================================================

neraca_saldo_bp = Blueprint(
    "neraca_saldo_bp",
    __name__,
    url_prefix="/api/akuntansi/neraca-saldo"
)


# =====================================================
# HELPER: KONVERSI ANGKA
# =====================================================

def angka(value):
    return float(value or 0)


# =====================================================
# HELPER: PEMISAHAN SALDO DEBIT DAN KREDIT
# =====================================================

def pisahkan_saldo(saldo):
    """
    Saldo positif  = Debit
    Saldo negatif  = Kredit
    """

    saldo = Decimal(str(saldo or 0))

    if saldo > 0:
        return saldo, Decimal("0")

    if saldo < 0:
        return Decimal("0"), abs(saldo)

    return Decimal("0"), Decimal("0")


# =====================================================
# API: LAPORAN NERACA SALDO
#
# SUMBER:
# - jurnal_rekening_trx
# - jurnal_rekening_detail
# - jurnal_coa_mst
#
# HANYA JURNAL POSTED
# HANYA COA LEVEL 5
# =====================================================

@neraca_saldo_bp.route("/list", methods=["GET"])
def list_neraca_saldo():

    conn = None
    cur = None

    try:

        # =================================================
        # 1. PARAMETER FILTER
        # =================================================

        tanggal_awal = request.args.get("tanggal_awal")
        tanggal_akhir = request.args.get("tanggal_akhir")

        pencarian = request.args.get(
            "pencarian",
            ""
        ).strip()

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

        # =================================================
        # 2. KONEKSI DATABASE
        # =================================================

        conn = get_db()
        cur = conn.cursor()

        # =================================================
        # 3. AMBIL SALDO AWAL DAN MUTASI
        #
        # Saldo awal:
        #   Jurnal sebelum tanggal awal
        #
        # Mutasi:
        #   Jurnal tanggal awal sampai tanggal akhir
        #
        # Hanya jurnal POSTED.
        # Agregasi langsung dilakukan PostgreSQL.
        # =================================================

        cur.execute("""

            SELECT

                coa.jurnal_coa_id,
                coa.jurnal_coa_code,
                coa.jurnal_coa_nama,
                coa.normal_balance,

                -- =====================================
                -- SALDO AWAL
                -- =====================================

                COALESCE(
                    SUM(d.debit) FILTER (
                        WHERE h.tanggal_jurnal < %s
                    ),
                    0
                ) AS saldo_awal_debit,

                COALESCE(
                    SUM(d.kredit) FILTER (
                        WHERE h.tanggal_jurnal < %s
                    ),
                    0
                ) AS saldo_awal_kredit,

                -- =====================================
                -- MUTASI PERIODE
                -- =====================================

                COALESCE(
                    SUM(d.debit) FILTER (
                        WHERE h.tanggal_jurnal >= %s
                          AND h.tanggal_jurnal < (
                              %s::date + INTERVAL '1 day'
                          )
                    ),
                    0
                ) AS mutasi_debit,

                COALESCE(
                    SUM(d.kredit) FILTER (
                        WHERE h.tanggal_jurnal >= %s
                          AND h.tanggal_jurnal < (
                              %s::date + INTERVAL '1 day'
                          )
                    ),
                    0
                ) AS mutasi_kredit

            FROM jurnal_coa_mst coa

            LEFT JOIN jurnal_rekening_detail d
                ON d.jurnal_coa_id = coa.jurnal_coa_id

            LEFT JOIN jurnal_rekening_trx h
                ON h.jurnal_rekening_trx_id =
                   d.jurnal_rekening_trx_id

               AND h.status_jurnal = 'POSTED'

               AND h.tanggal_jurnal < (
                   %s::date + INTERVAL '1 day'
               )

            WHERE coa.status = TRUE
              AND coa.level = 5

            GROUP BY
                coa.jurnal_coa_id,
                coa.jurnal_coa_code,
                coa.jurnal_coa_nama,
                coa.normal_balance

            ORDER BY coa.jurnal_coa_code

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
        # 4. PROSES DATA NERACA SALDO
        # =================================================

        result = []

        total_saldo_awal_debit = Decimal("0")
        total_saldo_awal_kredit = Decimal("0")

        total_mutasi_debit = Decimal("0")
        total_mutasi_kredit = Decimal("0")

        total_saldo_akhir_debit = Decimal("0")
        total_saldo_akhir_kredit = Decimal("0")

        for r in rows:

            jurnal_coa_id = r[0]
            kode_coa = r[1]
            nama_coa = r[2]
            normal_balance = r[3]

            saldo_awal_debit_asli = Decimal(str(r[4] or 0))
            saldo_awal_kredit_asli = Decimal(str(r[5] or 0))

            mutasi_debit = Decimal(str(r[6] or 0))
            mutasi_kredit = Decimal(str(r[7] or 0))

            # =============================================
            # HITUNG SALDO AWAL NETTO
            # =============================================

            saldo_awal_netto = (
                saldo_awal_debit_asli
                - saldo_awal_kredit_asli
            )

            saldo_awal_debit, saldo_awal_kredit = (
                pisahkan_saldo(saldo_awal_netto)
            )

            # =============================================
            # HITUNG SALDO AKHIR NETTO
            # =============================================

            saldo_akhir_netto = (
                saldo_awal_netto
                + mutasi_debit
                - mutasi_kredit
            )

            saldo_akhir_debit, saldo_akhir_kredit = (
                pisahkan_saldo(saldo_akhir_netto)
            )

            # =============================================
            # FILTER PENCARIAN COA
            # =============================================

            if pencarian:

                keyword = pencarian.lower()

                cocok = (
                    keyword in str(kode_coa or "").lower()
                    or keyword in str(nama_coa or "").lower()
                )

                if not cocok:
                    continue

            # =============================================
            # ABAIKAN REKENING TANPA SALDO DAN MUTASI
            # =============================================

            if (
                saldo_awal_debit_asli == 0
                and saldo_awal_kredit_asli == 0
                and mutasi_debit == 0
                and mutasi_kredit == 0
            ):
                continue

            # =============================================
            # AKUMULASI TOTAL
            # =============================================

            total_saldo_awal_debit += saldo_awal_debit
            total_saldo_awal_kredit += saldo_awal_kredit

            total_mutasi_debit += mutasi_debit
            total_mutasi_kredit += mutasi_kredit

            total_saldo_akhir_debit += saldo_akhir_debit
            total_saldo_akhir_kredit += saldo_akhir_kredit

            # =============================================
            # MASUKKAN KE RESPONSE
            # =============================================

            result.append({

                "jurnal_coa_id": jurnal_coa_id,

                "kode_coa": kode_coa,

                "nama_coa": nama_coa,

                "normal_balance": normal_balance,

                "saldo_awal_debit": angka(
                    saldo_awal_debit
                ),

                "saldo_awal_kredit": angka(
                    saldo_awal_kredit
                ),

                "mutasi_debit": angka(
                    mutasi_debit
                ),

                "mutasi_kredit": angka(
                    mutasi_kredit
                ),

                "saldo_akhir_debit": angka(
                    saldo_akhir_debit
                ),

                "saldo_akhir_kredit": angka(
                    saldo_akhir_kredit
                )

            })

        # =================================================
        # 5. RESPONSE
        # =================================================

        return jsonify({

            "success": True,

            "periode": {

                "tanggal_awal": tanggal_awal.isoformat(),

                "tanggal_akhir": tanggal_akhir.isoformat()

            },

            "total_rekening": len(result),

            "data": result,

            "summary": {

                "total_saldo_awal_debit": angka(
                    total_saldo_awal_debit
                ),

                "total_saldo_awal_kredit": angka(
                    total_saldo_awal_kredit
                ),

                "total_mutasi_debit": angka(
                    total_mutasi_debit
                ),

                "total_mutasi_kredit": angka(
                    total_mutasi_kredit
                ),

                "total_saldo_akhir_debit": angka(
                    total_saldo_akhir_debit
                ),

                "total_saldo_akhir_kredit": angka(
                    total_saldo_akhir_kredit
                )

            }

        })

    except Exception as e:

        if conn:
            conn.rollback()

        current_app.logger.exception(
            "Gagal mengambil laporan Neraca Saldo"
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
