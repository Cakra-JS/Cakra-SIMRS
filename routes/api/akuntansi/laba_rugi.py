
from flask import Blueprint, request, jsonify, current_app
from extensions.db import get_db

from datetime import date
from decimal import Decimal


# =====================================================
# BLUEPRINT LABA RUGI
# =====================================================

laba_rugi_bp = Blueprint(
    "laba_rugi_bp",
    __name__,
    url_prefix="/api/akuntansi/laba-rugi"
)


# =====================================================
# HELPER: KONVERSI ANGKA
# =====================================================

def angka(value):
    return float(value or 0)


# =====================================================
# HELPER: KONVERSI DECIMAL
# =====================================================

def decimal_value(value):
    return Decimal(str(value or 0))


# =====================================================
# HELPER: HITUNG SALDO BERDASARKAN NORMAL BALANCE
# =====================================================

def hitung_saldo(debit, kredit, normal):

    normal = str(normal or "").strip().upper()

    if normal in ("K", "KREDIT", "CREDIT"):
        return kredit - debit

    return debit - kredit


# =====================================================
# HELPER: FORMAT NODE COA
# =====================================================

def buat_node_coa(row):

    return {
        "jurnal_coa_id": row["jurnal_coa_id"],
        "kode_coa": row["kode_coa"],
        "nama_coa": row["nama_coa"],
        "parent_id": row["parent_id"],
        "level": row["level"],
        "normal_balance": row["normal_balance"],

        "debit": Decimal("0"),
        "kredit": Decimal("0"),
        "saldo": Decimal("0"),

        "children": []
    }


# =====================================================
# HELPER: BANGUN HIERARKI COA
# =====================================================

def bangun_hierarki(coa_map, root_id):

    node = coa_map.get(root_id)

    if not node:
        return None

    # =============================================
    # REKENING LEVEL 5
    # =============================================

    if node["level"] == 5:

        if (
            node["debit"] == 0
            and node["kredit"] == 0
        ):
            return None

        return node


    # =============================================
    # PROSES REKENING ANAK
    # =============================================

    children = []

    for child_id in node.get("_child_ids", []):

        child = bangun_hierarki(
            coa_map,
            child_id
        )

        if child:
            children.append(child)


    # =============================================
    # TIDAK TAMPILKAN INDUK TANPA TRANSAKSI
    # =============================================

    if not children:
        return None


    # =============================================
    # HITUNG TOTAL DARI ANAK
    # =============================================

    total_debit = sum(
        (child["debit"] for child in children),
        Decimal("0")
    )

    total_kredit = sum(
        (child["kredit"] for child in children),
        Decimal("0")
    )

    total_saldo = sum(
        (child["saldo"] for child in children),
        Decimal("0")
    )


    node["debit"] = total_debit
    node["kredit"] = total_kredit
    node["saldo"] = total_saldo
    node["children"] = children


    return node


# =====================================================
# HELPER: SERIALISASI NODE
# =====================================================

def serialisasi_node(node):

    return {

        "jurnal_coa_id": node["jurnal_coa_id"],

        "kode_coa": node["kode_coa"],

        "nama_coa": node["nama_coa"],

        "parent_id": node["parent_id"],

        "level": node["level"],

        "normal_balance": node["normal_balance"],

        "debit": angka(node["debit"]),

        "kredit": angka(node["kredit"]),

        "saldo": angka(node["saldo"]),

        "children": [
            serialisasi_node(child)
            for child in node.get("children", [])
        ]

    }


# =====================================================
# HELPER: FILTER HIERARKI
#
# Jika induk cocok:
# seluruh anak tetap ditampilkan.
#
# Jika anak cocok:
# induknya tetap ditampilkan.
# =====================================================

def filter_hierarki(node, keyword):

    if not keyword:
        return node

    kode = str(
        node.get("kode_coa") or ""
    ).lower()

    nama = str(
        node.get("nama_coa") or ""
    ).lower()

    cocok = (
        keyword in kode
        or keyword in nama
    )


    # =============================================
    # JIKA INDUK COCOK, TAMPILKAN SELURUH TURUNAN
    # =============================================

    if cocok:
        return node


    # =============================================
    # JIKA ANAK COCOK, PERTAHANKAN INDUKNYA
    # =============================================

    filtered_children = []

    for child in node.get("children", []):

        hasil = filter_hierarki(
            child,
            keyword
        )

        if hasil:
            filtered_children.append(hasil)


    if not filtered_children:
        return None


    # =============================================
    # HITUNG ULANG TOTAL HASIL FILTER
    # =============================================

    node_filtered = dict(node)

    node_filtered["children"] = filtered_children

    node_filtered["debit"] = sum(
        (decimal_value(child["debit"]) for child in filtered_children),
        Decimal("0")
    )

    node_filtered["kredit"] = sum(
        (decimal_value(child["kredit"]) for child in filtered_children),
        Decimal("0")
    )

    node_filtered["saldo"] = sum(
        (decimal_value(child["saldo"]) for child in filtered_children),
        Decimal("0")
    )

    return node_filtered


# =====================================================
# HELPER: HITUNG JUMLAH REKENING LEVEL 5
# =====================================================

def hitung_jumlah_rekening(node):

    if node["level"] == 5:
        return 1

    return sum(
        hitung_jumlah_rekening(child)
        for child in node.get("children", [])
    )


# =====================================================
# HELPER: HITUNG TOTAL REKENING
# =====================================================

def total_rekening_hierarki(data):

    total = 0

    for kelompok in data:

        for node in kelompok["data"]:

            total += hitung_jumlah_rekening(node)

    return total


# =====================================================
# API: LAPORAN LABA RUGI
#
# SUMBER:
# - jurnal_coa_mst
# - jurnal_rekening_trx
# - jurnal_rekening_detail
#
# HANYA JURNAL POSTED
#
# HIERARKI:
# COA LEVEL 1 - 5
#
# MUTASI:
# HANYA COA LEVEL 5
#
# KELOMPOK:
# 4 = PENDAPATAN
# 5 = HARGA POKOK PENDAPATAN
# 6 = BEBAN OPERASIONAL
# 7 = PENDAPATAN LAIN-LAIN
# 8 = BEBAN LAIN-LAIN
# =====================================================

@laba_rugi_bp.route("/list", methods=["GET"])
def list_laba_rugi():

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
        ).strip().lower()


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
        # 3. AMBIL SELURUH HIERARKI COA LEVEL 1 - 5
        #
        # Parent dan anak menggunakan parent_id.
        # =================================================

        cur.execute("""

            SELECT
                coa.jurnal_coa_id,
                coa.jurnal_coa_code,
                coa.jurnal_coa_nama,
                coa.parent_id,
                coa.level,
                coa.normal_balance

            FROM jurnal_coa_mst coa

            WHERE coa.status = TRUE
              AND coa.level BETWEEN 1 AND 5

              AND SUBSTRING(
                    coa.jurnal_coa_code FROM 1 FOR 1
                  ) IN ('4', '5', '6', '7', '8')

            ORDER BY
                coa.jurnal_coa_code,
                coa.level

        """)


        daftar_coa = cur.fetchall()


        # =================================================
        # 4. SIAPKAN MASTER COA
        # =================================================

        coa_map = {}

        kelompok_root = {
            "4": None,
            "5": None,
            "6": None,
            "7": None,
            "8": None
        }


        for row in daftar_coa:

            item = {

                "jurnal_coa_id": row[0],

                "kode_coa": row[1],

                "nama_coa": row[2],

                "parent_id": row[3],

                "level": row[4],

                "normal_balance": row[5]

            }


            node = buat_node_coa(item)

            node["_child_ids"] = []

            coa_map[row[0]] = node


            # =============================================
            # IDENTIFIKASI ROOT LEVEL 1
            # =============================================

            if row[4] == 1:

                kode_kelompok = str(row[1])[:1]

                if kode_kelompok in kelompok_root:

                    kelompok_root[kode_kelompok] = row[0]


        # =================================================
        # 5. HUBUNGKAN PARENT DAN CHILD
        # =================================================

        for coa_id, node in coa_map.items():

            parent_id = node["parent_id"]

            if parent_id is None:
                continue

            parent = coa_map.get(parent_id)

            if parent:

                parent["_child_ids"].append(coa_id)


        # =================================================
        # 6. AMBIL ID COA LEVEL 5
        # =================================================

        daftar_coa_id = [

            coa_id

            for coa_id, node in coa_map.items()

            if node["level"] == 5

        ]


        # =================================================
        # 7. AMBIL MUTASI JURNAL PERIODE
        #
        # HANYA POSTED
        # HANYA COA LEVEL 5
        # =================================================

        if daftar_coa_id:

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

                  AND h.tanggal_jurnal >= %s

                  AND h.tanggal_jurnal < (
                      %s::date + INTERVAL '1 day'
                  )

                  AND d.jurnal_coa_id = ANY(%s)

                GROUP BY d.jurnal_coa_id

            """, (
                tanggal_awal,
                tanggal_akhir,
                daftar_coa_id
            ))


            # =============================================
            # MASUKKAN MUTASI KE COA LEVEL 5
            # =============================================

            for row in cur.fetchall():

                coa_id = row[0]

                node = coa_map.get(coa_id)

                if not node:
                    continue


                debit = decimal_value(row[1])

                kredit = decimal_value(row[2])


                node["debit"] = debit

                node["kredit"] = kredit

                node["saldo"] = hitung_saldo(
                    debit,
                    kredit,
                    node["normal_balance"]
                )


        # =================================================
        # 8. SUSUN KELOMPOK LABA RUGI
        # =================================================

        nama_kelompok = {

            "4": "PENDAPATAN",

            "5": "HARGA POKOK PENDAPATAN",

            "6": "BEBAN OPERASIONAL",

            "7": "PENDAPATAN LAIN-LAIN",

            "8": "BEBAN LAIN-LAIN"

        }


        result = []

        total_pendapatan_operasional = Decimal("0")

        total_harga_pokok_pendapatan = Decimal("0")

        total_beban_operasional = Decimal("0")

        total_pendapatan_lain = Decimal("0")

        total_beban_lain = Decimal("0")


        # =================================================
        # 9. BANGUN TREE MASING-MASING KELOMPOK
        # =================================================

        for kode_kelompok in ("4", "5", "6", "7", "8"):

            root_id = kelompok_root.get(kode_kelompok)

            if not root_id:
                continue


            root_node = coa_map.get(root_id)

            if not root_node:
                continue


            # =============================================
            # BANGUN HIERARKI DARI LEVEL 1
            # =============================================

            children = []

            for child_id in root_node.get("_child_ids", []):

                child = bangun_hierarki(
                    coa_map,
                    child_id
                )

                if child:
                    children.append(child)


            if not children:
                continue


            # =============================================
            # HITUNG TOTAL ROOT
            # =============================================

            total_debit = sum(
                (child["debit"] for child in children),
                Decimal("0")
            )

            total_kredit = sum(
                (child["kredit"] for child in children),
                Decimal("0")
            )

            total_saldo = sum(
                (child["saldo"] for child in children),
                Decimal("0")
            )


            # =============================================
            # BENTUK ROOT KELOMPOK
            # =============================================

            root = {

                "jurnal_coa_id": root_node["jurnal_coa_id"],

                "kode_coa": root_node["kode_coa"],

                "nama_coa": root_node["nama_coa"],

                "parent_id": root_node["parent_id"],

                "level": root_node["level"],

                "normal_balance": root_node["normal_balance"],

                "debit": total_debit,

                "kredit": total_kredit,

                "saldo": total_saldo,

                "children": children

            }


            # =============================================
            # FILTER HIERARKI
            # =============================================

            root_filtered = filter_hierarki(
                root,
                pencarian
            )


            if not root_filtered:
                continue


            # =============================================
            # TOTAL KELOMPOK
            # =============================================

            total_kelompok = decimal_value(
                root_filtered["saldo"]
            )


            # =============================================
            # SERIALISASI DATA
            # =============================================

            data_kelompok = {

                "kode_kelompok": kode_kelompok,

                "nama_kelompok": nama_kelompok[kode_kelompok],

                "jurnal_coa_id": root_filtered["jurnal_coa_id"],

                "kode_coa": root_filtered["kode_coa"],

                "nama_coa": root_filtered["nama_coa"],

                "level": root_filtered["level"],

                "debit": angka(root_filtered["debit"]),

                "kredit": angka(root_filtered["kredit"]),

                "total": angka(total_kelompok),

                "data": [
                    serialisasi_node(child)
                    for child in root_filtered["children"]
                ]

            }


            result.append(data_kelompok)


            # =============================================
            # SIMPAN TOTAL KELOMPOK
            # =============================================

            if kode_kelompok == "4":

                total_pendapatan_operasional += total_kelompok

            elif kode_kelompok == "5":

                total_harga_pokok_pendapatan += total_kelompok

            elif kode_kelompok == "6":

                total_beban_operasional += total_kelompok

            elif kode_kelompok == "7":

                total_pendapatan_lain += total_kelompok

            elif kode_kelompok == "8":

                total_beban_lain += total_kelompok


        # =================================================
        # 10. HITUNG LABA RUGI
        #
        # LABA KOTOR =
        # PENDAPATAN OPERASIONAL - HPP
        #
        # LABA OPERASIONAL =
        # LABA KOTOR - BEBAN OPERASIONAL
        #
        # LABA BERSIH =
        # LABA OPERASIONAL
        # + PENDAPATAN LAIN-LAIN
        # - BEBAN LAIN-LAIN
        # =================================================

        laba_kotor = (
            total_pendapatan_operasional
            - total_harga_pokok_pendapatan
        )


        laba_operasional = (
            laba_kotor
            - total_beban_operasional
        )


        total_pendapatan = (
            total_pendapatan_operasional
            + total_pendapatan_lain
        )


        total_beban = (
            total_harga_pokok_pendapatan
            + total_beban_operasional
            + total_beban_lain
        )


        laba_rugi_bersih = (
            laba_operasional
            + total_pendapatan_lain
            - total_beban_lain
        )


        # =================================================
        # 11. STATUS LABA RUGI
        # =================================================

        if laba_rugi_bersih > 0:

            status = "LABA"

        elif laba_rugi_bersih < 0:

            status = "RUGI"

        else:

            status = "IMPAS"


        # =================================================
        # 12. HITUNG JUMLAH REKENING LEVEL 5
        # =================================================

        total_rekening = total_rekening_hierarki(
            result
        )


        # =================================================
        # 13. RESPONSE
        # =================================================

        return jsonify({

            "success": True,

            "periode": {

                "tanggal_awal": tanggal_awal.isoformat(),

                "tanggal_akhir": tanggal_akhir.isoformat()

            },

            "total_rekening": total_rekening,

            "data": result,

            "summary": {

                "total_pendapatan_operasional": angka(
                    total_pendapatan_operasional
                ),

                "total_harga_pokok_pendapatan": angka(
                    total_harga_pokok_pendapatan
                ),

                "total_beban_operasional": angka(
                    total_beban_operasional
                ),

                "total_pendapatan_lain": angka(
                    total_pendapatan_lain
                ),

                "total_beban_lain": angka(
                    total_beban_lain
                ),

                "laba_kotor": angka(
                    laba_kotor
                ),

                "laba_operasional": angka(
                    laba_operasional
                ),

                "total_pendapatan": angka(
                    total_pendapatan
                ),

                "total_beban": angka(
                    total_beban
                ),

                "laba_rugi_bersih": angka(
                    laba_rugi_bersih
                ),

                "status": status

            }

        })


    except Exception as e:

        if conn:
            conn.rollback()

        current_app.logger.exception(
            "Gagal mengambil laporan Laba Rugi"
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
