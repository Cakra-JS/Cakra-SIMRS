from flask import Blueprint, request, jsonify
from extensions.db import get_db
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle
from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from flask import send_file
import io
from openpyxl import Workbook
from reportlab.platypus import Paragraph, Spacer
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.enums import TA_CENTER, TA_RIGHT
from reportlab.lib.pagesizes import A4, landscape
from openpyxl.styles import Font, Alignment, PatternFill, Border, Side


laporan_persediaan_api = Blueprint(
    "laporan_persediaan_api",
    __name__,
    url_prefix="/api/laporan/persediaan"
)
@laporan_persediaan_api.route("", methods=["GET"])
def get_laporan_persediaan():
    search = request.args.get("search")
    start_date = request.args.get("start_date")
    end_date = request.args.get("end_date")
    ruangan_id = request.args.get("ruangan_id")

    if not start_date or not end_date:
        return jsonify({
            "success": False,
            "message": "start_date dan end_date wajib diisi"
        }), 400

    conn = get_db()
    cur = conn.cursor()

    try:
        sql = """
            SELECT *
            FROM laporan_persediaan_periode(%s, %s, %s)
        """
        params = [start_date, end_date, ruangan_id]

        # filter search di LUAR function
        if search:
            sql = """
                SELECT *
                FROM (
                    SELECT *
                    FROM laporan_persediaan_periode(%s, %s, %s)
                ) t
                WHERE
                    t.nama_obat_alkes ILIKE %s
                    OR t.kode_obat_alkes ILIKE %s
            """
            params = [
                start_date,
                end_date,
                ruangan_id,
                f"%{search}%",
                f"%{search}%"
            ]

        cur.execute(sql, params)

        columns = [desc[0] for desc in cur.description]
        rows = cur.fetchall()

        # ===============================
        # AMBIL CONFIG FARMASI
        # ===============================
        cur.execute("""
            SELECT markup_persen, ppn_persen
            FROM config_farmasi
            ORDER BY config_farmasi_id DESC
            LIMIT 1
        """)
        cfg = cur.fetchone()

        markup = cfg[0] if cfg else 0
        ppn = cfg[1] if cfg else 0

        data = []

        for row in rows:
            item = dict(zip(columns, row))

            harga_beli = item.get("hpp_avg", 0) or 0

            # hitung harga jual
            harga_jual = harga_beli * (1 + markup / 100)
            harga_final = harga_jual * (1 + ppn / 100)

            # tambah field baru
            item["margin"] = markup
            item["ppn"] = ppn
            item["harga_jual"] = round(harga_final, 2)

            data.append(item)

        return jsonify(data)

    except Exception as e:
        print("🔥 ERROR LAPORAN PERSEDIAAN:", e)
        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()


        
def format_idr(value):
    if value is None:
        return "0,00"
    return f"{value:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")


# ===== FOOTER PAGE NUMBER (TENGAH BAWAH) =====
def draw_page_number(canvas, doc):
    canvas.setFont("Helvetica", 8)
    text = f"Page {doc.page}"
    canvas.drawCentredString(
        doc.pagesize[0] / 2,  # tengah halaman
        15,                   # bawah
        text
    )


@laporan_persediaan_api.route("/export/pdf")
def export_pdf():

    start_date = request.args.get("start_date")
    end_date = request.args.get("end_date")
    search = request.args.get("search")
    ruangan_id = request.args.get("ruangan_id")

    if not start_date or not end_date:
        return jsonify({
            "success": False,
            "message": "start_date dan end_date wajib diisi"
        }), 400

    if not ruangan_id:
        return jsonify({
            "success": False,
            "message": "ruangan_id wajib diisi"
        }), 400

    conn = get_db()
    cur = conn.cursor()

    try:
        # ================= QUERY LAPORAN =================
        sql = """
            SELECT *
            FROM laporan_persediaan_periode(%s, %s, %s)
        """
        params = [start_date, end_date, ruangan_id]

        if search:
            sql = """
                SELECT *
                FROM (
                    SELECT *
                    FROM laporan_persediaan_periode(%s, %s, %s)
                ) t
                WHERE
                    t.nama_obat_alkes ILIKE %s
                    OR t.kode_obat_alkes ILIKE %s
            """
            params = [
                start_date,
                end_date,
                ruangan_id,
                f"%{search}%",
                f"%{search}%"
            ]

        cur.execute(sql, params)

        rows = cur.fetchall()
        cols = [d[0] for d in cur.description]
        idx = {name: i for i, name in enumerate(cols)}

        # ================= VALIDASI KOLOM =================
        required_columns = [
            "kode_obat_alkes",
            "nama_obat_alkes",
            "jenis",
            "kategori",
            "saldo_awal",
            "stok_masuk",
            "mutasi_masuk",
            "stok_keluar",
            "mutasi_keluar",
            "pemakaian_ruangan",
            "pemusnahan_obat",
            "stok_akhir",
            "harga_beli_netto",
            "ppn_rp",
            "harga_beli",
            "nilai_persediaan"
        ]

        missing_columns = [
            col for col in required_columns
            if col not in idx
        ]

        if missing_columns:
            return jsonify({
                "success": False,
                "message": "Kolom laporan belum tersedia: " +
                           ", ".join(missing_columns)
            }), 500

        # ================= FORMAT ANGKA =================
        def angka(value):
            return 0 if value is None else value

        def uang(value):
            return format_idr(angka(value))

        # ================= LEBAR KOLOM =================
        col_widths = [
            25,   # No
            65,   # Kode Obat
            150,  # Nama Obat
            55,   # Jenis
            65,   # Kategori
            48,   # Saldo Awal
            48,   # Stok Masuk
            48,   # Mutasi Masuk
            48,   # Stok Keluar
            48,   # Mutasi Keluar
            55,   # Pemakaian Ruangan
            55,   # Pemusnahan Obat
            48,   # Stok Akhir
            65,   # Harga Beli Netto
            55,   # PPN
            65,   # Harga Beli
            75    # Nilai Persediaan
        ]

        page_width = sum(col_widths) + 30
        page_height = 595

        buffer = io.BytesIO()

        doc = SimpleDocTemplate(
            buffer,
            pagesize=(page_width, page_height),
            leftMargin=15,
            rightMargin=15,
            topMargin=30,
            bottomMargin=30
        )

        styles = getSampleStyleSheet()

        title_style = ParagraphStyle(
            "LaporanTitle",
            parent=styles["Title"],
            alignment=TA_CENTER,
            fontSize=14
        )

        periode_style = ParagraphStyle(
            "LaporanPeriode",
            parent=styles["Normal"],
            alignment=TA_CENTER,
            fontSize=9
        )

        wrap_style = ParagraphStyle(
            "LaporanWrap",
            parent=styles["Normal"],
            fontSize=7,
            leading=9
        )

        elements = []

        # ================= JUDUL =================
        elements.append(Paragraph(
            "LAPORAN PERSEDIAAN OBAT",
            title_style
        ))

        elements.append(Spacer(1, 8))

        elements.append(Paragraph(
            f"Periode : {start_date} s/d {end_date}",
            periode_style
        ))

        elements.append(Spacer(1, 15))

        # ================= HEADER =================
        header = [
            "No",
            "Kode Obat",
            "Nama Obat",
            "Jenis",
            "Kategori",
            "Saldo Awal",
            "Stok Masuk",
            "Mutasi Masuk",
            "Stok Keluar",
            "Mutasi Keluar",
            "Pemakaian Ruangan",
            "Pemusnahan Obat",
            "Stok Akhir",
            "Harga Beli Netto",
            "PPN",
            "Harga Beli",
            "Nilai Persediaan"
        ]

        table_data = [header]

        # ================= ISI DATA =================
        for i, r in enumerate(rows, start=1):

            table_data.append([
                i,
                str(r[idx["kode_obat_alkes"]] or ""),
                Paragraph(
                    str(r[idx["nama_obat_alkes"]] or ""),
                    wrap_style
                ),
                str(r[idx["jenis"]] or ""),
                str(r[idx["kategori"]] or ""),

                angka(r[idx["saldo_awal"]]),
                angka(r[idx["stok_masuk"]]),
                angka(r[idx["mutasi_masuk"]]),
                angka(r[idx["stok_keluar"]]),
                angka(r[idx["mutasi_keluar"]]),
                angka(r[idx["pemakaian_ruangan"]]),
                angka(r[idx["pemusnahan_obat"]]),
                angka(r[idx["stok_akhir"]]),

                uang(r[idx["harga_beli_netto"]]),
                uang(r[idx["ppn_rp"]]),
                uang(r[idx["harga_beli"]]),
                uang(r[idx["nilai_persediaan"]])
            ])

        # ================= TABEL =================
        table = Table(
            table_data,
            repeatRows=1,
            colWidths=col_widths
        )

        table.setStyle(TableStyle([
            ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
            ("BACKGROUND", (0, 0), (-1, 0), colors.lightgrey),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, 0), 6),
            ("FONTSIZE", (0, 1), (-1, -1), 7),

            # KOLOM JUMLAH STOK
            ("ALIGN", (0, 1), (0, -1), "CENTER"),
            ("ALIGN", (5, 1), (12, -1), "CENTER"),

            # KOLOM NILAI UANG
            ("ALIGN", (13, 1), (16, -1), "RIGHT"),

            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ]))

        elements.append(table)

        # ================= GENERATE PDF =================
        doc.build(
            elements,
            onFirstPage=draw_page_number,
            onLaterPages=draw_page_number
        )

        buffer.seek(0)

        return send_file(
            buffer,
            mimetype="application/pdf",
            as_attachment=True,
            download_name="laporan_persediaan.pdf"
        )

    finally:
        cur.close()
        conn.close()


@laporan_persediaan_api.route("/export/excel")
def export_excel():

    start_date = request.args.get("start_date")
    end_date = request.args.get("end_date")
    search = request.args.get("search")
    ruangan_id = request.args.get("ruangan_id")

    if not start_date or not end_date:
        return jsonify({
            "success": False,
            "message": "start_date dan end_date wajib diisi"
        }), 400

    if not ruangan_id:
        return jsonify({
            "success": False,
            "message": "ruangan_id wajib diisi"
        }), 400

    conn = get_db()
    cur = conn.cursor()

    try:
        # ================= QUERY LAPORAN =================
        sql = """
            SELECT *
            FROM laporan_persediaan_periode(%s, %s, %s)
        """
        params = [start_date, end_date, ruangan_id]

        if search:
            sql = """
                SELECT *
                FROM (
                    SELECT *
                    FROM laporan_persediaan_periode(%s, %s, %s)
                ) t
                WHERE
                    t.nama_obat_alkes ILIKE %s
                    OR t.kode_obat_alkes ILIKE %s
            """
            params = [
                start_date,
                end_date,
                ruangan_id,
                f"%{search}%",
                f"%{search}%"
            ]

        cur.execute(sql, params)

        rows = cur.fetchall()
        cols = [d[0] for d in cur.description]
        idx = {name: i for i, name in enumerate(cols)}

        # ================= VALIDASI KOLOM =================
        required_columns = [
            "kode_obat_alkes",
            "nama_obat_alkes",
            "jenis",
            "kategori",
            "saldo_awal",
            "stok_masuk",
            "mutasi_masuk",
            "stok_keluar",
            "mutasi_keluar",
            "pemakaian_ruangan",
            "pemusnahan_obat",
            "stok_akhir",
            "harga_beli_netto",
            "ppn_rp",
            "harga_beli",
            "nilai_persediaan"
        ]

        missing_columns = [
            col for col in required_columns
            if col not in idx
        ]

        if missing_columns:
            return jsonify({
                "success": False,
                "message": "Kolom laporan belum tersedia: " +
                           ", ".join(missing_columns)
            }), 500

        # ================= WORKBOOK =================
        wb = Workbook()
        ws = wb.active
        ws.title = "Laporan Persediaan"

        # ================= STYLE =================
        header_fill = PatternFill(
            "solid",
            fgColor="D9EAF7"
        )

        header_font = Font(
            bold=True,
            color="000000"
        )

        title_font = Font(
            bold=True,
            size=14
        )

        center = Alignment(
            horizontal="center",
            vertical="center",
            wrap_text=True
        )

        left_wrap = Alignment(
            horizontal="left",
            vertical="center",
            wrap_text=True
        )

        right_wrap = Alignment(
            horizontal="right",
            vertical="center"
        )

        thin_border = Border(
            left=Side(style="thin"),
            right=Side(style="thin"),
            top=Side(style="thin"),
            bottom=Side(style="thin")
        )

        # ================= JUDUL =================
        ws.merge_cells("A1:Q1")
        ws["A1"] = "LAPORAN PERSEDIAAN OBAT"
        ws["A1"].font = title_font
        ws["A1"].alignment = center

        ws.merge_cells("A2:Q2")
        ws["A2"] = f"Periode : {start_date} s/d {end_date}"
        ws["A2"].alignment = center

        # ================= HEADER =================
        header_row = 4

        headers = [
            "No",
            "Kode Obat",
            "Nama Obat",
            "Jenis",
            "Kategori",
            "Saldo Awal",
            "Stok Masuk",
            "Mutasi Masuk",
            "Stok Keluar",
            "Mutasi Keluar",
            "Pemakaian Ruangan",
            "Pemusnahan Obat",
            "Stok Akhir",
            "Harga Beli Netto",
            "PPN",
            "Harga Beli",
            "Nilai Persediaan"
        ]

        for col, header in enumerate(headers, start=1):
            cell = ws.cell(
                row=header_row,
                column=col,
                value=header
            )

            cell.fill = header_fill
            cell.font = header_font
            cell.alignment = center
            cell.border = thin_border

        # ================= ISI DATA =================
        start_data_row = header_row + 1

        for i, r in enumerate(rows, start=1):

            row_num = start_data_row + i - 1

            data = [
                i,
                r[idx["kode_obat_alkes"]],
                r[idx["nama_obat_alkes"]],
                r[idx["jenis"]],
                r[idx["kategori"]],
                r[idx["saldo_awal"]] or 0,
                r[idx["stok_masuk"]] or 0,
                r[idx["mutasi_masuk"]] or 0,
                r[idx["stok_keluar"]] or 0,
                r[idx["mutasi_keluar"]] or 0,
                r[idx["pemakaian_ruangan"]] or 0,
                r[idx["pemusnahan_obat"]] or 0,
                r[idx["stok_akhir"]] or 0,
                r[idx["harga_beli_netto"]] or 0,
                r[idx["ppn_rp"]] or 0,
                r[idx["harga_beli"]] or 0,
                r[idx["nilai_persediaan"]] or 0
            ]

            for col, value in enumerate(data, start=1):
                cell = ws.cell(
                    row=row_num,
                    column=col,
                    value=value
                )

                cell.border = thin_border

                if col in (1, 2, 4, 5):
                    cell.alignment = center
                elif col == 3:
                    cell.alignment = left_wrap
                elif col >= 14:
                    cell.alignment = right_wrap
                    cell.number_format = '#,##0.00'
                else:
                    cell.alignment = center
                    cell.number_format = '#,##0.##'

        # ================= LEBAR KOLOM =================
        widths = [
            6,   # No
            16,  # Kode Obat
            40,  # Nama Obat
            14,  # Jenis
            15,  # Kategori
            14,  # Saldo Awal
            14,  # Stok Masuk
            14,  # Mutasi Masuk
            14,  # Stok Keluar
            14,  # Mutasi Keluar
            20,  # Pemakaian Ruangan
            20,  # Pemusnahan Obat
            14,  # Stok Akhir
            20,  # Harga Beli Netto
            15,  # PPN
            18,  # Harga Beli
            20   # Nilai Persediaan
        ]

        for col, width in enumerate(widths, start=1):
            ws.column_dimensions[
                ws.cell(row=1, column=col).column_letter
            ].width = width

        # ================= TINGGI BARIS =================
        ws.row_dimensions[1].height = 25
        ws.row_dimensions[2].height = 22
        ws.row_dimensions[4].height = 35

        # ================= FREEZE HEADER =================
        ws.freeze_panes = "A5"

        # ================= FILTER =================
        ws.auto_filter.ref = f"A4:Q{max(4, ws.max_row)}"

        # ================= EXPORT =================
        buffer = io.BytesIO()

        wb.save(buffer)
        buffer.seek(0)

        return send_file(
            buffer,
            as_attachment=True,
            download_name="laporan_persediaan.xlsx",
            mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        )

    finally:
        cur.close()
        conn.close()



@laporan_persediaan_api.route("/kartu-stok", methods=["GET"])
def get_kartu_stok():
    obat_id = request.args.get("obat_id")
    ruangan_id = request.args.get("ruangan_id")
    start_date = request.args.get("start_date")
    end_date = request.args.get("end_date")

    if not obat_id or not ruangan_id:
        return jsonify({
            "success": False,
            "message": "obat_id dan ruangan_id wajib diisi"
        }), 400

    conn = get_db()
    cur = conn.cursor()

    try:
        # ================= SALDO AWAL =================
        saldo_awal = 0
        if start_date:
            sql_saldo_awal = """
                SELECT COALESCE(SUM(qty_masuk - qty_keluar), 0)
                FROM public.kartu_stok_detail
                WHERE obat_id = %s
                  AND ruangan_id = %s
                  AND tanggal::date < %s
            """
            cur.execute(sql_saldo_awal, [obat_id, ruangan_id, start_date])
            saldo_awal = cur.fetchone()[0]

        # ================= DATA DETAIL =================
        sql_data = """
            SELECT
                to_char(tanggal, 'YYYY-MM-DD HH24:MI:SS') AS tanggal,
                ruangan_nama,
                obat_id,
                kode_obat,
                nama_obat,
                nomor_batch,
                to_char(exp_date, 'YYYY-MM-DD HH24:MI:SS') AS exp_date,
                keterangan,
                qty_masuk,
                qty_keluar
            FROM public.kartu_stok_detail
            WHERE obat_id = %s
              AND ruangan_id = %s
        """

        params = [obat_id, ruangan_id]

        if start_date and end_date:
            sql_data += " AND tanggal::date BETWEEN %s AND %s"
            params.extend([start_date, end_date])

        sql_data += " ORDER BY tanggal"

        cur.execute(sql_data, params)
        columns = [d[0] for d in cur.description]
        rows = cur.fetchall()
        data = [dict(zip(columns, r)) for r in rows]

        # ================= TOTAL =================
        sql_total = """
            SELECT
                COALESCE(SUM(qty_masuk), 0),
                COALESCE(SUM(qty_keluar), 0)
            FROM public.kartu_stok_detail
            WHERE obat_id = %s
              AND ruangan_id = %s
        """

        params_total = [obat_id, ruangan_id]

        if start_date and end_date:
            sql_total += " AND tanggal::date BETWEEN %s AND %s"
            params_total.extend([start_date, end_date])

        cur.execute(sql_total, params_total)
        total = cur.fetchone()

        return jsonify({
            "success": True,
            "saldo_awal": saldo_awal,
            "data": data,
            "total": {
                "total_masuk": total[0],
                "total_keluar": total[1]
            }
        })

    except Exception as e:
        print("🔥 ERROR KARTU STOK:", e)
        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()


@laporan_persediaan_api.route("/batch", methods=["GET"])
def get_laporan_persediaan_batch():

    search = request.args.get("search")
    ruangan_id = request.args.get("ruangan_id")

    conn = get_db()
    cur = conn.cursor()

    try:

        sql = """
            SELECT *
            FROM laporan_persediaan_batch(%s)
        """
        params = [ruangan_id]

        # filter search di luar function
        if search:
            sql = """
                SELECT *
                FROM (
                    SELECT *
                    FROM laporan_persediaan_batch(%s)
                ) t
                WHERE
                    t.nama_obat_alkes ILIKE %s
                    OR t.kode_obat_alkes ILIKE %s
                    OR t.nomor_batch ILIKE %s
            """
            params = [
                ruangan_id,
                f"%{search}%",
                f"%{search}%",
                f"%{search}%"
            ]

        cur.execute(sql, params)

        columns = [desc[0] for desc in cur.description]
        rows = cur.fetchall()

        # ===============================
        # AMBIL CONFIG FARMASI
        # ===============================
        cur.execute("""
            SELECT markup_persen, ppn_persen
            FROM config_farmasi
            ORDER BY config_farmasi_id DESC
            LIMIT 1
        """)

        cfg = cur.fetchone()
        markup_config = cfg[0] if cfg else 0
        ppn = cfg[1] if cfg else 0

        data = []

        for row in rows:
            item = dict(zip(columns, row))

            harga_beli = item.get("harga_beli", 0) or 0
            kode_obat = item.get("kode_obat_alkes")

            # ===============================
            # AMBIL MARGIN OBAT
            # ===============================
            cur.execute("""
                SELECT margin
                FROM obat_mst
                WHERE kode_obat = %s
                LIMIT 1
            """, [kode_obat])

            m = cur.fetchone()
            margin_obat = m[0] if m and m[0] else None

            # jika margin obat ada → pakai margin obat
            # jika tidak → pakai markup config
            margin = margin_obat if margin_obat else markup_config

            # ===============================
            # HITUNG HARGA JUAL
            # ===============================
            harga_jual = harga_beli * (1 + margin / 100)
            harga_final = harga_jual * (1 + ppn / 100)

            item["margin"] = margin
            item["ppn"] = ppn
            item["harga_jual"] = round(harga_final, 2)

            data.append(item)

        return jsonify(data)

    except Exception as e:
        print("🔥 ERROR LAPORAN BATCH:", e)
        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()

@laporan_persediaan_api.route("/batch/export/pdf")
def export_batch_pdf():

    search = request.args.get("search")
    ruangan_id = request.args.get("ruangan_id")

    conn = get_db()
    cur = conn.cursor()

    try:

        sql = """
            SELECT *
            FROM laporan_persediaan_batch(%s)
        """
        params = [ruangan_id]

        if search:
            sql = """
                SELECT * FROM (
                    SELECT *
                    FROM laporan_persediaan_batch(%s)
                ) t
                WHERE
                    t.nama_obat_alkes ILIKE %s
                    OR t.kode_obat_alkes ILIKE %s
                    OR t.nomor_batch ILIKE %s
            """
            params = [
                ruangan_id,
                f"%{search}%",
                f"%{search}%",
                f"%{search}%"
            ]

        cur.execute(sql, params)

        rows = cur.fetchall()
        cols = [d[0] for d in cur.description]
        idx = {name: i for i, name in enumerate(cols)}

        buffer = io.BytesIO()

        doc = SimpleDocTemplate(
            buffer,
            pagesize=landscape(A4),
            leftMargin=20,
            rightMargin=20,
            topMargin=30,
            bottomMargin=30
        )

        styles = getSampleStyleSheet()
        wrap_style = ParagraphStyle(
            "wrap",
            parent=styles["Normal"],
            fontSize=8,
            leading=10
        )
        elements = []

        elements.append(Paragraph(
            "LAPORAN HARGA OBAT PER BATCH",
            ParagraphStyle("title", parent=styles["Title"], alignment=TA_CENTER)
        ))

        elements.append(Spacer(1, 16))

        header = [
            "No","Kode","Nama Obat","Batch","Exp Date",
            "Qty","Harga","Nilai"
        ]

        table_data = [header]

        for i, r in enumerate(rows, start=1):

            table_data.append([
            i,
            r[idx["kode_obat_alkes"]],
            Paragraph(
                r[idx["nama_obat_alkes"]],
                ParagraphStyle(
                    "wrap",
                    parent=styles["Normal"],
                    fontSize=8,
                    leading=10
                )
            ),
            r[idx["nomor_batch"]],
            str(r[idx["exp_date"]]),
            r[idx["qty_sisa"]],
            r[idx["harga_beli"]],
            r[idx["nilai_batch"]],
        ])

        col_widths = [
            35,   # No
            80,   # Kode
            260,  # Nama obat
            90,   # Batch
            80,   # Exp
            60,   # Qty
            80,   # Harga
            100   # Nilai
        ]

        table = Table(
            table_data,
            repeatRows=1,
            colWidths=col_widths
        )

        table.setStyle(TableStyle([
            ("GRID",(0,0),(-1,-1),0.5,colors.grey),
            ("BACKGROUND",(0,0),(-1,0),colors.lightgrey),
            ("FONTNAME",(0,0),(-1,0),"Helvetica-Bold"),
            ("ALIGN",(5,1),(-1,-1),"RIGHT")
        ]))

        elements.append(table)

        doc.build(elements)

        buffer.seek(0)

        return send_file(buffer, mimetype="application/pdf")

    finally:
        cur.close()
        conn.close()

@laporan_persediaan_api.route("/batch/export/excel")
def export_batch_excel():

    search = request.args.get("search")
    ruangan_id = request.args.get("ruangan_id")

    conn = get_db()
    cur = conn.cursor()

    try:

        sql = """
            SELECT *
            FROM laporan_persediaan_batch(%s)
        """
        params = [ruangan_id]

        if search:
            sql = """
                SELECT * FROM (
                    SELECT *
                    FROM laporan_persediaan_batch(%s)
                ) t
                WHERE
                    t.nama_obat_alkes ILIKE %s
                    OR t.kode_obat_alkes ILIKE %s
                    OR t.nomor_batch ILIKE %s
            """
            params = [
                ruangan_id,
                f"%{search}%",
                f"%{search}%",
                f"%{search}%"
            ]

        cur.execute(sql, params)

        rows = cur.fetchall()
        cols = [d[0] for d in cur.description]
        idx = {name: i for i, name in enumerate(cols)}

        wb = Workbook()
        ws = wb.active
        ws.title = "Harga Obat Batch"

        headers = [
            "No","Kode Obat","Nama Obat","Batch",
            "Exp Date","Qty","Harga","Nilai"
        ]

        ws.append(headers)

        for i, r in enumerate(rows, start=1):

            ws.append([
                i,
                r[idx["kode_obat_alkes"]],
                r[idx["nama_obat_alkes"]],
                r[idx["nomor_batch"]],
                r[idx["exp_date"]],
                r[idx["qty_sisa"]],
                r[idx["harga_beli"]],
                r[idx["nilai_batch"]],
            ])

        buffer = io.BytesIO()

        wb.save(buffer)
        buffer.seek(0)

        return send_file(
            buffer,
            as_attachment=True,
            download_name="laporan_harga_obat_batch.xlsx",
            mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        )

    finally:
        cur.close()
        conn.close()