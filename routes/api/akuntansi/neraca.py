
from flask import Blueprint, request, jsonify, current_app
from extensions.db import get_db

from datetime import date
from decimal import Decimal


# =====================================================
# BLUEPRINT NERACA
# =====================================================

neraca_bp = Blueprint(
    "neraca_bp",
    __name__,
    url_prefix="/api/akuntansi/neraca"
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

        if node["saldo"] == 0:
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
    # INDUK TANPA SALDO TIDAK DITAMPILKAN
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
    # JIKA INDUK COCOK, TAMPILKAN SEMUA TURUNAN
    # =============================================

    if cocok:
        return node

    # =============================================
    # CARI ANAK YANG COCOK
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
    # SALIN NODE AGAR DATA ASLI TIDAK BERUBAH
    # =============================================

    node_filtered = dict(node)

    node_filtered["children"] = filtered_children

    node_filtered["debit"] = sum(
        (
            decimal_value(child["debit"])
            for child in filtered_children
        ),
        Decimal("0")
    )

    node_filtered["kredit"] = sum(
        (
            decimal_value(child["kredit"])
            for child in filtered_children
        ),
        Decimal("0")
    )

    node_filtered["saldo"] = sum(
        (
            decimal_value(child["saldo"])
            for child in filtered_children
        ),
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
# HELPER: TOTAL REKENING HIERARKI
# =====================================================

def total_rekening_hierarki(data):

    total = 0

    for kelompok in data:

        for node in kelompok["data"]:

            total += hitung_jumlah_rekening(node)

    return total


# =====================================================
# HELPER: TOTAL SALDO KELOMPOK
# =====================================================

def total_saldo_kelompok(children):

    return sum(
        (
            decimal_value(child["saldo"])
            for child in children
        ),
        Decimal("0")
    )


# =====================================================
# API: LAPORAN NERACA
#
# SUMBER:
# - jurnal_coa_mst
# - jurnal_rekening_trx
# - jurnal_rekening_detail
#
# HANYA JURNAL POSTED
#
# COA:
# - LEVEL 1 - 5
#
# PERHITUNGAN:
# - Kelompok 1 = ASET
# - Kelompok 2 = KEWAJIBAN
# - Kelompok 3 = EKUITAS
# - Kelompok 4 = PENDAPATAN
# - Kelompok 5 = HPP
# - Kelompok 6 = BEBAN OPERASIONAL
# - Kelompok 7 = PENDAPATAN LAIN-LAIN
# - Kelompok 8 = BEBAN LAIN-LAIN
#
# TAMPILAN:
# Hanya kelompok 1, 2, dan 3.
#
# LABA RUGI BERJALAN:
# Dihitung dari awal tahun sampai tanggal laporan.
# =====================================================

@neraca_bp.route("/list", methods=["GET"])
def list_neraca():

    conn = None
    cur = None

    try:

        # =================================================
        # 1. PARAMETER FILTER
        # =================================================

        tanggal = request.args.get("tanggal")

        pencarian = request.args.get(
            "pencarian",
            ""
        ).strip().lower()

        if not tanggal:

            return jsonify({
                "success": False,
                "message": "Tanggal Neraca wajib diisi."
            }), 400

        try:

            tanggal = date.fromisoformat(tanggal)

        except ValueError:

            return jsonify({
                "success": False,
                "message": "Format tanggal tidak valid."
            }), 400

        # Awal tahun untuk menghitung laba/rugi berjalan
        tanggal_awal_tahun = date(
            tanggal.year,
            1,
            1
        )

        # =================================================
        # 2. KONEKSI DATABASE
        # =================================================

        conn = get_db()
        cur = conn.cursor()

        # =================================================
        # 3. AMBIL SELURUH HIERARKI COA LEVEL 1 - 5
        #
        # PENTING:
        # Ambil kelompok 1 sampai 8 agar laba/rugi
        # berjalan dapat dihitung.
        #
        # Yang ditampilkan tetap kelompok 1, 2, 3.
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
                  ) IN ('1', '2', '3', '4', '5', '6', '7', '8')

            ORDER BY
                coa.jurnal_coa_code,
                coa.level

        """)

        daftar_coa = cur.fetchall()

        # =================================================
        # 4. SIAPKAN MASTER COA
        # =================================================

        coa_map = {}

        # Root yang ditampilkan pada laporan Neraca
        kelompok_root = {
            "1": None,
            "2": None,
            "3": None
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
            # Hanya kelompok 1, 2, dan 3 yang ditampilkan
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
        # 6. AMBIL COA LEVEL 5
        #
        # Termasuk kelompok 1 sampai 8.
        # Kelompok 4 sampai 8 dibutuhkan untuk laba berjalan.
        # =================================================

        daftar_coa_id = [

            coa_id

            for coa_id, node in coa_map.items()

            if node["level"] == 5

        ]

        # =================================================
        # 7. AMBIL SALDO COA SAMPAI TANGGAL NERACA
        #
        # Saldo Neraca:
        # Seluruh jurnal POSTED sampai tanggal laporan.
        #
        # Laba rugi berjalan:
        # Jurnal POSTED dari awal tahun sampai tanggal laporan.
        # =================================================

        laba_rugi_berjalan = Decimal("0")

        if daftar_coa_id:

            cur.execute("""

                SELECT

                    d.jurnal_coa_id,

                    COALESCE(
                        SUM(d.debit),
                        0
                    ) AS total_debit,

                    COALESCE(
                        SUM(d.kredit),
                        0
                    ) AS total_kredit,

                    COALESCE(
                        SUM(d.debit) FILTER (
                            WHERE h.tanggal_jurnal >= %s
                        ),
                        0
                    ) AS ytd_debit,

                    COALESCE(
                        SUM(d.kredit) FILTER (
                            WHERE h.tanggal_jurnal >= %s
                        ),
                        0
                    ) AS ytd_kredit

                FROM jurnal_rekening_trx h

                JOIN jurnal_rekening_detail d
                    ON d.jurnal_rekening_trx_id =
                       h.jurnal_rekening_trx_id

                WHERE h.status_jurnal = 'POSTED'

                  AND h.tanggal_jurnal < (
                      %s::date + INTERVAL '1 day'
                  )

                  AND d.jurnal_coa_id = ANY(%s)

                GROUP BY d.jurnal_coa_id

            """, (
                tanggal_awal_tahun,
                tanggal_awal_tahun,
                tanggal,
                daftar_coa_id
            ))

            # =============================================
            # MASUKKAN SALDO KE COA LEVEL 5
            # =============================================

            for row in cur.fetchall():

                coa_id = row[0]

                node = coa_map.get(coa_id)

                if not node:
                    continue

                debit = decimal_value(row[1])

                kredit = decimal_value(row[2])

                ytd_debit = decimal_value(row[3])

                ytd_kredit = decimal_value(row[4])

                # =========================================
                # SALDO NERACA KUMULATIF
                # =========================================

                saldo = hitung_saldo(
                    debit,
                    kredit,
                    node["normal_balance"]
                )

                node["debit"] = debit

                node["kredit"] = kredit

                node["saldo"] = saldo

                # =========================================
                # HITUNG LABA RUGI BERJALAN
                #
                # PENDAPATAN:
                # Kredit - Debit
                #
                # BEBAN:
                # Debit - Kredit
                #
                # LABA:
                # Pendapatan - Beban
                # =========================================

                kode_kelompok = str(
                    node["kode_coa"]
                )[:1]

                if kode_kelompok in ("4", "5", "6", "7", "8"):

                    saldo_ytd = hitung_saldo(
                        ytd_debit,
                        ytd_kredit,
                        node["normal_balance"]
                    )

                    if kode_kelompok in ("4", "7"):

                        # Pendapatan menambah laba
                        laba_rugi_berjalan += saldo_ytd

                    elif kode_kelompok in ("5", "6", "8"):

                        # HPP dan beban mengurangi laba
                        laba_rugi_berjalan -= saldo_ytd

        # =================================================
        # 8. SUSUN KELOMPOK NERACA
        # =================================================

        nama_kelompok = {

            "1": "ASET",

            "2": "KEWAJIBAN",

            "3": "EKUITAS"

        }

        result = []

        total_aset = Decimal("0")

        total_kewajiban = Decimal("0")

        total_ekuitas_coa = Decimal("0")

        # =================================================
        # 9. BANGUN TREE KELOMPOK 1, 2, DAN 3
        # =================================================

        for kode_kelompok in ("1", "2", "3"):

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

            total_saldo = total_saldo_kelompok(
                children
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
            # SIMPAN TOTAL SEBELUM FILTER PENCARIAN
            # =============================================

            if kode_kelompok == "1":

                total_aset = total_saldo

            elif kode_kelompok == "2":

                total_kewajiban = total_saldo

            elif kode_kelompok == "3":

                total_ekuitas_coa = total_saldo

            # =============================================
            # FILTER HIERARKI UNTUK TAMPILAN
            # =============================================

            root_filtered = filter_hierarki(
                root,
                pencarian
            )

            if not root_filtered:
                continue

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

                "total": angka(root_filtered["saldo"]),

                "data": [
                    serialisasi_node(child)
                    for child in root_filtered["children"]
                ]

            }

            result.append(data_kelompok)

        # =================================================
        # 10. HITUNG TOTAL EKUITAS
        #
        # Ekuitas =
        # Saldo COA Ekuitas + Laba/Rugi Berjalan
        #
        # Laba menambah ekuitas.
        # Rugi mengurangi ekuitas.
        # =================================================

        total_ekuitas = (
            total_ekuitas_coa
            + laba_rugi_berjalan
        )

        # =================================================
        # 11. HITUNG KEWAJIBAN + EKUITAS
        # =================================================

        total_kewajiban_ekuitas = (
            total_kewajiban
            + total_ekuitas
        )

        # =================================================
        # 12. HITUNG SELISIH NERACA
        #
        # ASET - (KEWAJIBAN + EKUITAS)
        # =================================================

        selisih = (
            total_aset
            - total_kewajiban_ekuitas
        )

        # =================================================
        # 13. STATUS NERACA
        # =================================================

        if abs(selisih) < Decimal("0.01"):

            status = "SEIMBANG"

        else:

            status = "TIDAK SEIMBANG"

        # =================================================
        # 14. HITUNG JUMLAH REKENING LEVEL 5
        # =================================================

        total_rekening = total_rekening_hierarki(
            result
        )

        # =================================================
        # 15. RESPONSE
        # =================================================

        return jsonify({

            "success": True,

            "tanggal": tanggal.isoformat(),

            "total_rekening": total_rekening,

            "data": result,

            "summary": {

                "total_aset": angka(
                    total_aset
                ),

                "total_kewajiban": angka(
                    total_kewajiban
                ),

                "total_ekuitas_coa": angka(
                    total_ekuitas_coa
                ),

                "laba_rugi_berjalan": angka(
                    laba_rugi_berjalan
                ),

                "total_ekuitas": angka(
                    total_ekuitas
                ),

                "total_kewajiban_ekuitas": angka(
                    total_kewajiban_ekuitas
                ),

                "selisih": angka(
                    selisih
                ),

                "status": status

            }

        })

    except Exception as e:

        if conn:
            conn.rollback()

        current_app.logger.exception(
            "Gagal mengambil laporan Neraca"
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
