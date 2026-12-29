
from flask import Blueprint, request, jsonify, current_app
from extensions.db import get_db

from datetime import date, datetime
from decimal import Decimal


# =====================================================
# BLUEPRINT BUKU BESAR
# =====================================================

buku_besar_bp = Blueprint(
    "buku_besar_bp",
    __name__,
    url_prefix="/api/akuntansi/buku-besar"
)


# =====================================================
# HELPER: KONVERSI ANGKA
# =====================================================

def angka(value):
    return float(value or 0)


# =====================================================
# HELPER: FORMAT TANGGAL
# =====================================================

def format_tanggal(value):

    if isinstance(value, (date, datetime)):
        return value.strftime("%d/%m/%Y")

    return None


# =====================================================
# HELPER: SALDO NORMAL
# Mendukung nilai D / DEBIT dan K / KREDIT
# =====================================================

def hitung_saldo(debit, kredit, normal):

    normal = str(normal or "").strip().upper()

    if normal in ("K", "KREDIT", "CREDIT"):
        return kredit - debit

    return debit - kredit


# =====================================================
# API 1: MASTER COA BUKU BESAR
# HANYA COA LEVEL 5
# =====================================================

@buku_besar_bp.route("/coa", methods=["GET"])
def list_coa_buku_besar():

    conn = None
    cur = None

    try:

        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                jurnal_coa_id,
                jurnal_coa_code,
                jurnal_coa_nama,
                normal_balance

            FROM jurnal_coa_mst

            WHERE status = TRUE
              AND level = 5

            ORDER BY jurnal_coa_code
        """)

        rows = cur.fetchall()

        result = []

        for r in rows:

            result.append({
                "jurnal_coa_id": r[0],
                "jurnal_coa_code": r[1],
                "jurnal_coa_nama": r[2],
                "normal_balance": r[3]
            })

        return jsonify({
            "success": True,
            "total": len(result),
            "data": result
        })

    except Exception as e:

        current_app.logger.exception(
            "Gagal mengambil master COA Buku Besar"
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


# =====================================================
# API 2: LAPORAN BUKU BESAR
# SUMBER HANYA JURNAL POSTED
# =====================================================

@buku_besar_bp.route("/list", methods=["GET"])
def list_buku_besar():

    conn = None
    cur = None

    try:

        # =================================================
        # 1. PARAMETER FILTER
        # =================================================

        tanggal_awal = request.args.get("tanggal_awal")
        tanggal_akhir = request.args.get("tanggal_akhir")

        coa_id = request.args.get(
            "rekening_coa_id", ""
        ).strip()

        pencarian = request.args.get(
            "pencarian", ""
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

        if coa_id:

            try:

                coa_id = int(coa_id)

                if coa_id <= 0:
                    raise ValueError()

            except (ValueError, TypeError):

                return jsonify({
                    "success": False,
                    "message": "Rekening COA tidak valid."
                }), 400

        else:
            coa_id = None

        # =================================================
        # 2. KONEKSI DATABASE
        # =================================================

        conn = get_db()
        cur = conn.cursor()

        # =================================================
        # 3. AMBIL MASTER COA LEVEL 5
        #
        # Pencarian tidak dilakukan di sini.
        # Pencarian dilakukan bersama data transaksi
        # agar nama pasien, obat, faktur, dan lainnya
        # dapat ditemukan.
        # =================================================

        query_coa = """
            SELECT
                jurnal_coa_id,
                jurnal_coa_code,
                jurnal_coa_nama,
                normal_balance

            FROM jurnal_coa_mst

            WHERE status = TRUE
              AND level = 5
        """

        params_coa = []

        if coa_id:

            query_coa += """
                AND jurnal_coa_id = %s
            """

            params_coa.append(coa_id)

        query_coa += """
            ORDER BY jurnal_coa_code
        """

        cur.execute(query_coa, params_coa)

        daftar_coa = cur.fetchall()

        if not daftar_coa:

            return jsonify({
                "success": True,

                "periode": {
                    "tanggal_awal": tanggal_awal.isoformat(),
                    "tanggal_akhir": tanggal_akhir.isoformat()
                },

                "total_rekening": 0,

                "data": [],

                "summary": {
                    "total_saldo_awal": 0,
                    "total_debit": 0,
                    "total_kredit": 0,
                    "total_saldo_akhir": 0
                }
            })

        # =================================================
        # 4. SIAPKAN DATA REKENING
        # =================================================

        rekening = {}

        for r in daftar_coa:

            rekening[r[0]] = {

                "jurnal_coa_id": r[0],
                "kode_coa": r[1],
                "nama_coa": r[2],
                "normal_balance": r[3],

                "saldo_awal_debit": Decimal("0"),
                "saldo_awal_kredit": Decimal("0"),
                "saldo_awal": Decimal("0"),

                "total_debit": Decimal("0"),
                "total_kredit": Decimal("0"),

                "mutasi": Decimal("0"),
                "saldo_akhir": Decimal("0"),

                "transaksi": []

            }

        daftar_coa_id = list(rekening.keys())

        # =================================================
        # 5. HITUNG SALDO AWAL
        #
        # Hanya jurnal POSTED sebelum tanggal awal.
        # Agregasi dilakukan langsung di PostgreSQL.
        # =================================================

        cur.execute("""
            SELECT
                d.jurnal_coa_id,

                COALESCE(SUM(d.debit), 0) AS total_debit,

                COALESCE(SUM(d.kredit), 0) AS total_kredit

            FROM jurnal_rekening_trx h

            JOIN jurnal_rekening_detail d
                ON d.jurnal_rekening_trx_id =
                   h.jurnal_rekening_trx_id

            WHERE h.status_jurnal = 'POSTED'

              AND h.tanggal_jurnal < %s

              AND d.jurnal_coa_id = ANY(%s)

            GROUP BY d.jurnal_coa_id

        """, (
            tanggal_awal,
            daftar_coa_id
        ))

        for r in cur.fetchall():

            coa_key = r[0]

            if coa_key not in rekening:
                continue

            akun = rekening[coa_key]

            debit = Decimal(str(r[1] or 0))
            kredit = Decimal(str(r[2] or 0))

            akun["saldo_awal_debit"] = debit
            akun["saldo_awal_kredit"] = kredit

            akun["saldo_awal"] = hitung_saldo(
                debit,
                kredit,
                akun["normal_balance"]
            )

        # =================================================
        # 6. AMBIL TRANSAKSI DALAM PERIODE
        #
        # - Hanya POSTED
        # - Filter periode lebih dahulu
        # - Filter COA
        # - JOIN sumber transaksi sekaligus
        # - JOIN master COA
        # - Tidak ada query di dalam loop
        # =================================================

        query_detail = """

            WITH jurnal_periode AS (

                SELECT
                    h.jurnal_rekening_trx_id,
                    h.tanggal_jurnal,
                    h.jurnal_jenis_id,
                    h.source_table,
                    h.source_id

                FROM jurnal_rekening_trx h

                WHERE h.status_jurnal = 'POSTED'

                  AND h.tanggal_jurnal >= %s

                  AND h.tanggal_jurnal < (
                      %s::date + INTERVAL '1 day'
                  )

            )

            SELECT

                h.jurnal_rekening_trx_id,
                h.tanggal_jurnal,
                jj.jurnal_jenis_kode,
                h.source_table,
                h.source_id,

                -- SUMBER KUNJUNGAN
                k.nomor_kunjungan,
                p.no_rm,
                p.nama_lengkap,
                rm_kd.ruangan_nama,
                tm.tindakan_nama,

                -- SUMBER PENERIMAAN OBAT
                pot.nomor_penerimaan,
                pot.nomor_faktur,
                sm.supplier_nama,
                rm.ruangan_nama,
                om.kode_obat,
                om.nama_obat,

                -- DETAIL JURNAL
                d.jurnal_coa_id,
                d.debit,
                d.kredit,
                d.urutan

            FROM jurnal_periode h

            JOIN jurnal_rekening_detail d
                ON d.jurnal_rekening_trx_id =
                   h.jurnal_rekening_trx_id

            JOIN jurnal_jenis_mst jj
                ON jj.jurnal_jenis_id =
                   h.jurnal_jenis_id

            -- MASTER COA
            JOIN jurnal_coa_mst coa
                ON coa.jurnal_coa_id =
                   d.jurnal_coa_id

            -- =====================================
            -- SUMBER KUNJUNGAN
            -- =====================================

            LEFT JOIN kunjungan_detail kd
                ON h.source_table = 'kunjungan_detail'
               AND h.source_id = kd.kunjungan_detail_id

            LEFT JOIN kunjungan_trx k
                ON kd.kunjungan_id = k.kunjungan_id

            LEFT JOIN pasien_mst p
                ON k.pasien_id = p.pasien_id

            LEFT JOIN ruangan_mst rm_kd
                ON kd.ruangan_id = rm_kd.ruangan_id

            LEFT JOIN tindakan_mst tm
                ON kd.tindakan_id = tm.tindakan_id

            -- =====================================
            -- SUMBER PENERIMAAN OBAT
            -- =====================================

            LEFT JOIN penerimaan_obat_detail pod
                ON h.source_table = 'penerimaan_obat_detail'
               AND h.source_id = pod.penerimaan_detail_id

            LEFT JOIN penerimaan_obat_trx pot
                ON pod.penerimaan_id = pot.penerimaan_id

            LEFT JOIN supplier_mst sm
                ON pot.supplier_id = sm.supplier_id

            LEFT JOIN ruangan_mst rm
                ON pot.ruangan_id = rm.ruangan_id

            LEFT JOIN obat_mst om
                ON pod.obat_id = om.obat_id

            WHERE d.jurnal_coa_id = ANY(%s)

        """

        params_detail = [
            tanggal_awal,
            tanggal_akhir,
            daftar_coa_id
        ]

        # =================================================
        # 7. FILTER PENCARIAN
        #
        # Mencakup:
        # - Kode COA
        # - Nama COA
        # - Jenis jurnal
        # - Nomor jurnal
        # - Source table dan source ID
        # - Nomor kunjungan
        # - Nomor RM
        # - Nama pasien
        # - Ruangan
        # - Tindakan
        # - Nomor penerimaan
        # - Nomor faktur
        # - Supplier
        # - Kode obat
        # - Nama obat
        # =================================================

        if pencarian:

            keyword = f"%{pencarian}%"

            query_detail += """

                AND (

                    -- REKENING COA
                    coa.jurnal_coa_code ILIKE %s

                    OR coa.jurnal_coa_nama ILIKE %s

                    -- JENIS JURNAL
                    OR jj.jurnal_jenis_kode ILIKE %s

                    -- SUMBER JURNAL
                    OR h.source_table ILIKE %s

                    OR CAST(h.source_id AS TEXT) ILIKE %s

                    -- NOMOR JURNAL
                    OR CAST(
                        h.jurnal_rekening_trx_id AS TEXT
                    ) ILIKE %s

                    OR (
                        'JR-' ||
                        CAST(h.jurnal_rekening_trx_id AS TEXT)
                    ) ILIKE %s

                    -- KUNJUNGAN
                    OR CAST(k.nomor_kunjungan AS TEXT) ILIKE %s

                    OR CAST(p.no_rm AS TEXT) ILIKE %s

                    OR p.nama_lengkap ILIKE %s

                    OR rm_kd.ruangan_nama ILIKE %s

                    OR tm.tindakan_nama ILIKE %s

                    -- PENERIMAAN OBAT
                    OR pot.nomor_penerimaan ILIKE %s

                    OR pot.nomor_faktur ILIKE %s

                    OR sm.supplier_nama ILIKE %s

                    OR rm.ruangan_nama ILIKE %s

                    OR om.kode_obat ILIKE %s

                    OR om.nama_obat ILIKE %s

                )

            """

            params_detail.extend([keyword] * 18)

        query_detail += """

            ORDER BY
                h.tanggal_jurnal ASC,
                h.jurnal_rekening_trx_id ASC,
                d.urutan ASC

        """

        cur.execute(query_detail, params_detail)

        rows = cur.fetchall()

        # =================================================
        # 8. PROSES TRANSAKSI DAN SALDO BERJALAN
        #
        # Seluruh data sudah diambil dalam satu query.
        # Tidak ada query tambahan di dalam loop.
        # =================================================

        for r in rows:

            jurnal_id = r[0]
            tanggal = r[1]
            jenis_jurnal = r[2]
            source_table = r[3]
            source_id = r[4]

            # DATA KUNJUNGAN
            nomor_kunjungan = r[5]
            no_rm = r[6]
            nama_pasien = r[7]
            ruangan_kunjungan = r[8]
            nama_tindakan = r[9]

            # DATA PENERIMAAN OBAT
            nomor_penerimaan = r[10]
            nomor_faktur = r[11]
            nama_supplier = r[12]
            ruangan_penerimaan = r[13]
            kode_obat = r[14]
            nama_obat = r[15]

            # DETAIL JURNAL
            coa_key = r[16]
            debit = Decimal(str(r[17] or 0))
            kredit = Decimal(str(r[18] or 0))

            if coa_key not in rekening:
                continue

            akun = rekening[coa_key]

            # =====================================
            # KETERANGAN DAN REFERENSI
            # SAMA DENGAN API INFORMASI JURNAL
            # =====================================

            keterangan = "-"
            referensi = "-"

            # SUMBER KUNJUNGAN
            if source_table == "kunjungan_detail":

                keterangan = " | ".join([
                    str(ruangan_kunjungan or "-"),
                    str(nomor_kunjungan or "-"),
                    f"RM {no_rm}" if no_rm else "RM -",
                    str(nama_pasien or "-")
                ])

                referensi = nama_tindakan or "-"

            # SUMBER PENERIMAAN OBAT
            elif source_table == "penerimaan_obat_detail":

                keterangan = (
                    f"{ruangan_penerimaan or '-'} | "
                    f"{nomor_penerimaan or '-'} | "
                    f"Faktur : {nomor_faktur or '-'} | "
                    f"{nama_supplier or '-'}"
                )

                referensi = (
                    f"{kode_obat or '-'} - "
                    f"{nama_obat or '-'}"
                )

            # =====================================
            # HITUNG TOTAL DEBIT DAN KREDIT
            # =====================================

            akun["total_debit"] += debit
            akun["total_kredit"] += kredit

            # =====================================
            # HITUNG SALDO BERJALAN
            # =====================================

            mutasi_berjalan = hitung_saldo(
                akun["total_debit"],
                akun["total_kredit"],
                akun["normal_balance"]
            )

            saldo_berjalan = (
                akun["saldo_awal"] + mutasi_berjalan
            )

            # =====================================
            # SIMPAN TRANSAKSI
            # =====================================

            akun["transaksi"].append({

                "tanggal": format_tanggal(tanggal),

                "no_jurnal": f"JR-{jurnal_id}",

                "jenis_jurnal": jenis_jurnal,

                "keterangan": keterangan,

                "referensi": referensi,

                "source_table": source_table,

                "source_id": source_id,

                "debit": angka(debit),

                "kredit": angka(kredit),

                "saldo": angka(saldo_berjalan)

            })

        # =================================================
        # 9. HITUNG MUTASI DAN SALDO AKHIR
        # =================================================

        result = []

        total_saldo_awal = Decimal("0")
        total_debit = Decimal("0")
        total_kredit = Decimal("0")
        total_saldo_akhir = Decimal("0")

        for akun in rekening.values():

            akun["mutasi"] = hitung_saldo(
                akun["total_debit"],
                akun["total_kredit"],
                akun["normal_balance"]
            )

            akun["saldo_akhir"] = (
                akun["saldo_awal"] + akun["mutasi"]
            )

            # =====================================
            # FILTER REKENING SAAT PENCARIAN
            #
            # Rekening tetap ditampilkan jika:
            # 1. Memiliki transaksi yang cocok.
            # 2. Kode atau nama COA cocok.
            #
            # Dengan demikian rekening yang hanya
            # memiliki saldo awal tetap bisa ditemukan
            # melalui kode atau nama COA.
            # =====================================

            if pencarian:

                keyword_coa = pencarian.lower()

                cocok_coa = (
                    keyword_coa in str(
                        akun["kode_coa"] or ""
                    ).lower()

                    or keyword_coa in str(
                        akun["nama_coa"] or ""
                    ).lower()
                )

                if not akun["transaksi"] and not cocok_coa:
                    continue

            # =====================================
            # ABAIKAN REKENING TANPA SALDO
            # DAN TANPA TRANSAKSI
            # =====================================

            if (
                akun["saldo_awal"] == 0
                and akun["total_debit"] == 0
                and akun["total_kredit"] == 0
            ):
                continue

            total_saldo_awal += akun["saldo_awal"]
            total_debit += akun["total_debit"]
            total_kredit += akun["total_kredit"]
            total_saldo_akhir += akun["saldo_akhir"]

            result.append({

                "jurnal_coa_id": akun["jurnal_coa_id"],

                "kode_coa": akun["kode_coa"],

                "nama_coa": akun["nama_coa"],

                "normal_balance": akun["normal_balance"],

                "saldo_awal": angka(akun["saldo_awal"]),

                "saldo_awal_debit": angka(
                    akun["saldo_awal_debit"]
                ),

                "saldo_awal_kredit": angka(
                    akun["saldo_awal_kredit"]
                ),

                "transaksi": akun["transaksi"],

                "total_debit": angka(akun["total_debit"]),

                "total_kredit": angka(akun["total_kredit"]),

                "mutasi": angka(akun["mutasi"]),

                "saldo_akhir": angka(akun["saldo_akhir"])

            })

        # =================================================
        # 10. RESPONSE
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

                "total_saldo_awal": angka(total_saldo_awal),

                "total_debit": angka(total_debit),

                "total_kredit": angka(total_kredit),

                "total_saldo_akhir": angka(total_saldo_akhir)

            }

        })

    except Exception as e:

        if conn:
            conn.rollback()

        current_app.logger.exception(
            "Gagal mengambil laporan Buku Besar"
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

