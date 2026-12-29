
from flask import Blueprint, request, jsonify, current_app
from datetime import datetime, timedelta
from decimal import Decimal

from extensions.db import get_db


# =====================================================
# BLUEPRINT PERUBAHAN EKUITAS
# =====================================================

perubahan_ekuitas_bp = Blueprint(
    "perubahan_ekuitas_bp",
    __name__,
    url_prefix="/api/akuntansi/perubahan-ekuitas"
)


# =====================================================
# HELPER
# =====================================================

def angka(value):
    if value is None:
        return 0.0

    if isinstance(value, Decimal):
        return float(value)

    return float(value)


# =====================================================
# API: LAPORAN PERUBAHAN EKUITAS
# =====================================================

@perubahan_ekuitas_bp.route("/list", methods=["GET"])
def list_perubahan_ekuitas():

    conn = None
    cur = None

    try:

        # -------------------------------------------------
        # 1. PARAMETER TANGGAL
        # -------------------------------------------------

        tanggal_awal = request.args.get("tanggal_awal")
        tanggal_akhir = request.args.get("tanggal_akhir")

        if not tanggal_awal or not tanggal_akhir:
            return jsonify({
                "success": False,
                "message": "Tanggal awal dan tanggal akhir wajib diisi."
            }), 400

        try:
            tgl_awal = datetime.strptime(
                tanggal_awal, "%Y-%m-%d"
            ).date()

            tgl_akhir = datetime.strptime(
                tanggal_akhir, "%Y-%m-%d"
            ).date()

        except ValueError:
            return jsonify({
                "success": False,
                "message": "Format tanggal harus YYYY-MM-DD."
            }), 400

        if tgl_awal > tgl_akhir:
            return jsonify({
                "success": False,
                "message": "Tanggal awal tidak boleh melebihi tanggal akhir."
            }), 400

        tanggal_besok = tgl_akhir + timedelta(days=1)

        # -------------------------------------------------
        # 2. KONEKSI DATABASE
        # -------------------------------------------------

        conn = get_db()
        cur = conn.cursor()

        # -------------------------------------------------
        # 3. QUERY PERUBAHAN EKUITAS
        # -------------------------------------------------

        cur.execute("""

            WITH

            -- =============================================
            -- 1. SALDO EKUITAS HISTORIS
            -- COA KELOMPOK 3
            -- =============================================

            saldo_ekuitas AS (

                SELECT

                    COALESCE(
                        SUM(
                            COALESCE(d.kredit, 0)
                            - COALESCE(d.debit, 0)
                        ),
                        0
                    ) AS jumlah

                FROM jurnal_rekening_trx h

                JOIN jurnal_rekening_detail d
                    ON d.jurnal_rekening_trx_id =
                       h.jurnal_rekening_trx_id

                JOIN jurnal_coa_mst c
                    ON c.jurnal_coa_id = d.jurnal_coa_id

                WHERE h.status_jurnal = 'POSTED'

                  AND h.tanggal_jurnal < %s

                  AND LEFT(c.jurnal_coa_code, 1) = '3'

                  AND c.level = 5
            ),


            -- =============================================
            -- 2. LABA HISTORIS
            -- PENDAPATAN DIKURANGI BEBAN
            -- COA KELOMPOK 4 - 8
            -- =============================================

            laba_historis AS (

                SELECT

                    COALESCE(
                        SUM(

                            CASE

                                -- PENDAPATAN
                                WHEN LEFT(c.jurnal_coa_code, 1) = '4'
                                THEN
                                    COALESCE(d.kredit, 0)
                                    - COALESCE(d.debit, 0)

                                -- BEBAN
                                WHEN LEFT(c.jurnal_coa_code, 1)
                                     IN ('5', '6', '7', '8')
                                THEN
                                    COALESCE(d.kredit, 0)
                                    - COALESCE(d.debit, 0)

                                ELSE 0

                            END

                        ),
                        0
                    ) AS jumlah

                FROM jurnal_rekening_trx h

                JOIN jurnal_rekening_detail d
                    ON d.jurnal_rekening_trx_id =
                       h.jurnal_rekening_trx_id

                JOIN jurnal_coa_mst c
                    ON c.jurnal_coa_id = d.jurnal_coa_id

                WHERE h.status_jurnal = 'POSTED'

                  AND h.tanggal_jurnal < %s

                  AND LEFT(c.jurnal_coa_code, 1)
                      IN ('4', '5', '6', '7', '8')

                  AND c.level = 5
            ),


            -- =============================================
            -- 3. SALDO EKUITAS AWAL
            --
            -- EKUITAS AWAL =
            -- SALDO EKUITAS HISTORIS
            -- + LABA / RUGI HISTORIS
            -- =============================================

            ekuitas_awal AS (

                SELECT

                    (
                        COALESCE(se.jumlah, 0)
                        +
                        COALESCE(lh.jumlah, 0)
                    ) AS saldo

                FROM saldo_ekuitas se

                CROSS JOIN laba_historis lh
            ),


            -- =============================================
            -- 4. PENAMBAHAN MODAL
            -- =============================================

            penambahan_modal AS (

                SELECT

                    COALESCE(
                        SUM(
                            COALESCE(d.kredit, 0)
                            - COALESCE(d.debit, 0)
                        ),
                        0
                    ) AS jumlah

                FROM jurnal_rekening_trx h

                JOIN jurnal_rekening_detail d
                    ON d.jurnal_rekening_trx_id =
                       h.jurnal_rekening_trx_id

                JOIN jurnal_coa_mst c
                    ON c.jurnal_coa_id = d.jurnal_coa_id

                WHERE h.status_jurnal = 'POSTED'

                  AND h.tanggal_jurnal >= %s
                  AND h.tanggal_jurnal < %s

                  AND LEFT(c.jurnal_coa_code, 1) = '3'

                  AND c.level = 5

                  AND LOWER(c.jurnal_coa_nama)
                      LIKE '%%modal%%'
            ),


            -- =============================================
            -- 5. PENGURANGAN MODAL / PRIVE / DIVIDEN
            -- =============================================

            pengurangan_modal AS (

                SELECT

                    COALESCE(
                        SUM(
                            COALESCE(d.debit, 0)
                            - COALESCE(d.kredit, 0)
                        ),
                        0
                    ) AS jumlah

                FROM jurnal_rekening_trx h

                JOIN jurnal_rekening_detail d
                    ON d.jurnal_rekening_trx_id =
                       h.jurnal_rekening_trx_id

                JOIN jurnal_coa_mst c
                    ON c.jurnal_coa_id = d.jurnal_coa_id

                WHERE h.status_jurnal = 'POSTED'

                  AND h.tanggal_jurnal >= %s
                  AND h.tanggal_jurnal < %s

                  AND LEFT(c.jurnal_coa_code, 1) = '3'

                  AND c.level = 5

                  AND (
                        LOWER(c.jurnal_coa_nama)
                            LIKE '%%prive%%'

                     OR LOWER(c.jurnal_coa_nama)
                            LIKE '%%dividen%%'
                  )
            ),


            -- =============================================
            -- 6. PENDAPATAN PERIODE BERJALAN
            -- =============================================

            pendapatan AS (

                SELECT

                    COALESCE(
                        SUM(
                            COALESCE(d.kredit, 0)
                            - COALESCE(d.debit, 0)
                        ),
                        0
                    ) AS jumlah

                FROM jurnal_rekening_trx h

                JOIN jurnal_rekening_detail d
                    ON d.jurnal_rekening_trx_id =
                       h.jurnal_rekening_trx_id

                JOIN jurnal_coa_mst c
                    ON c.jurnal_coa_id = d.jurnal_coa_id

                WHERE h.status_jurnal = 'POSTED'

                  AND h.tanggal_jurnal >= %s
                  AND h.tanggal_jurnal < %s

                  AND LEFT(c.jurnal_coa_code, 1) = '4'

                  AND c.level = 5
            ),


            -- =============================================
            -- 7. BEBAN PERIODE BERJALAN
            -- =============================================

            beban AS (

                SELECT

                    COALESCE(
                        SUM(
                            COALESCE(d.debit, 0)
                            - COALESCE(d.kredit, 0)
                        ),
                        0
                    ) AS jumlah

                FROM jurnal_rekening_trx h

                JOIN jurnal_rekening_detail d
                    ON d.jurnal_rekening_trx_id =
                       h.jurnal_rekening_trx_id

                JOIN jurnal_coa_mst c
                    ON c.jurnal_coa_id = d.jurnal_coa_id

                WHERE h.status_jurnal = 'POSTED'

                  AND h.tanggal_jurnal >= %s
                  AND h.tanggal_jurnal < %s

                  AND LEFT(c.jurnal_coa_code, 1)
                      IN ('5', '6', '7', '8')

                  AND c.level = 5
            )


            -- =============================================
            -- 8. HASIL AKHIR
            -- =============================================

            SELECT

                -- EKUITAS AWAL
                ea.saldo AS ekuitas_awal,

                -- PENAMBAHAN MODAL
                pm.jumlah AS penambahan_modal,

                -- PENDAPATAN
                p.jumlah AS total_pendapatan,

                -- BEBAN
                b.jumlah AS total_beban,

                -- LABA / RUGI PERIODE
                (p.jumlah - b.jumlah) AS laba_bersih,

                -- PENGURANGAN MODAL
                pg.jumlah AS pengurangan_modal,

                -- TOTAL PENAMBAHAN EKUITAS
                (
                    pm.jumlah
                    + (p.jumlah - b.jumlah)
                ) AS total_penambahan_ekuitas,

                -- TOTAL PENGURANGAN EKUITAS
                pg.jumlah AS total_pengurangan_ekuitas,

                -- EKUITAS AKHIR
                (
                    ea.saldo
                    + pm.jumlah
                    + (p.jumlah - b.jumlah)
                    - pg.jumlah
                ) AS ekuitas_akhir

            FROM ekuitas_awal ea

            CROSS JOIN penambahan_modal pm

            CROSS JOIN pendapatan p

            CROSS JOIN beban b

            CROSS JOIN pengurangan_modal pg

        """, (

            # SALDO EKUITAS HISTORIS
            tgl_awal,

            # LABA HISTORIS
            tgl_awal,

            # PENAMBAHAN MODAL
            tgl_awal,
            tanggal_besok,

            # PENGURANGAN MODAL
            tgl_awal,
            tanggal_besok,

            # PENDAPATAN PERIODE
            tgl_awal,
            tanggal_besok,

            # BEBAN PERIODE
            tgl_awal,
            tanggal_besok

        ))

        row = cur.fetchone()

        if not row:
            return jsonify({
                "success": False,
                "message": "Data perubahan ekuitas tidak ditemukan."
            }), 404

        # -------------------------------------------------
        # 9. MAPPING HASIL
        # -------------------------------------------------

        data = {

            "ekuitas_awal": angka(row[0]),

            "penambahan_modal": angka(row[1]),

            "total_pendapatan": angka(row[2]),

            "total_beban": angka(row[3]),

            "laba_bersih": angka(row[4]),

            "pengurangan_modal": angka(row[5]),

            "total_penambahan_ekuitas": angka(row[6]),

            "total_pengurangan_ekuitas": angka(row[7]),

            "ekuitas_akhir": angka(row[8])

        }

        # -------------------------------------------------
        # 10. RESPONSE
        # -------------------------------------------------

        return jsonify({

            "success": True,

            "message": "Laporan perubahan ekuitas berhasil diambil.",

            "periode": {

                "tanggal_awal": tanggal_awal,

                "tanggal_akhir": tanggal_akhir

            },

            "data": data,

            "summary": {

                "ekuitas_awal": data["ekuitas_awal"],

                "penambahan_ekuitas":
                    data["total_penambahan_ekuitas"],

                "pengurangan_ekuitas":
                    data["total_pengurangan_ekuitas"],

                "laba_bersih": data["laba_bersih"],

                "ekuitas_akhir": data["ekuitas_akhir"]

            }

        }), 200

    except Exception as e:

        current_app.logger.exception(
            "Gagal mengambil laporan perubahan ekuitas"
        )

        return jsonify({

            "success": False,

            "message":
                "Terjadi kesalahan saat mengambil laporan perubahan ekuitas.",

            "error": str(e)

        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()
