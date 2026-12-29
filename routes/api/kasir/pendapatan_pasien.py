from flask import Blueprint, request, jsonify, session
from extensions.db import get_db
from datetime import date

pendapatan_pasien_api = Blueprint(
    "pendapatan_pasien_api",
    __name__,
    url_prefix="/api/kasir/pendapatan_pasien"
)

@pendapatan_pasien_api.route("/list", methods=["GET"])
def list_pendapatan_pasien():

    try:

        conn = get_db()
        cur = conn.cursor()

        # =========================
        # PARAMETER
        # =========================
        start_date = request.args.get("start_date")
        end_date   = request.args.get("end_date")
        search     = request.args.get("search","").strip()
        instalasi  = request.args.get("instalasi")
        ruangan    = request.args.get("ruangan")
        dokter     = request.args.get("dokter")

        if not start_date or not end_date:

            today = date.today().strftime("%Y-%m-%d")
            start_date = start_date or today
            end_date   = end_date or today

        params = [start_date,end_date]
        filters = []

        if search:

            filters.append("""
                (
                    p.no_rm ILIKE %s OR
                    p.nama_lengkap ILIKE %s OR
                    pk.no_pembayaran ILIKE %s OR
                    ob.pasien_nama ILIKE %s
                )
            """)

            like = f"%{search}%"

            params.extend([like,like,like,like])


        if instalasi:

            filters.append("""
                (
                    im.instalasi_id = %s
                    OR ob.ruangan_farmasi_id IN (
                        SELECT ruangan_id
                        FROM ruangan_mst
                        WHERE instalasi_id = %s
                    )
                )
            """)

            params.extend([instalasi,instalasi])


        if ruangan:

            filters.append("""
                (
                    r.ruangan_id = %s
                    OR ob.ruangan_farmasi_id = %s
                )
            """)

            params.extend([ruangan,ruangan])


        if dokter:

            filters.append("d.dokter_id = %s")
            params.append(dokter)


        filter_sql = ""

        if filters:

            filter_sql = " AND " + " AND ".join(filters)



        # =========================
        # QUERY
        # =========================
        cur.execute(f"""

        SELECT

        pk.pembayaran_kunjungan_id,
        pk.no_pembayaran,
        pk.created_at,


        COALESCE(p.no_rm,'-') AS no_rm,


        COALESCE(
            p.nama_lengkap,
            ob.pasien_nama
        ) AS nama_pasien,


        COALESCE(
            im.instalasi_nama,
            'APOTEK'
        ) AS instalasi,


        COALESCE(
            r.ruangan_nama,
            rf.ruangan_nama
        ) AS ruangan,


        COALESCE(

            TRIM(
                COALESCE(d.gelar_depan || ' ','') ||
                d.nama_dokter ||
                COALESCE(' ' || d.gelar_belakang,'')
            ),

            '-'

        ) AS dokter,


        u.username,


        COALESCE(t.total_tindakan,0) AS total_tindakan,


        COALESCE(
            o.total_obat,
            obb.total_obat,
            0
        ) AS total_obat,


        (
            COALESCE(t.total_tindakan,0) +
            COALESCE(o.total_obat,0) +
            COALESCE(obb.total_obat,0)
        ) - COALESCE(pk.diskon_pelayanan,0) AS total_pelayanan,


        pk.diskon_pelayanan,

        COALESCE(pk.pembulatan,0) AS pembulatan,


        SUM(
            CASE
                WHEN cbk.cara_bayar_keluar_kode='TUNAI'
                THEN pm.nominal
                ELSE 0
            END
        ) AS tunai,


        SUM(
            CASE
                WHEN cbk.cara_bayar_keluar_kode='TRANSFER'
                THEN pm.nominal
                ELSE 0
            END
        ) AS transfer,


        SUM(
            CASE
                WHEN cbk.cara_bayar_keluar_kode='QRIS'
                THEN pm.nominal
                ELSE 0
            END
        ) AS qris,


        pk.klaim_bpjs,
        pk.klaim_asuransi,


        pk.total_dibayar


        FROM pembayaran_kunjungan_trx pk


        LEFT JOIN kunjungan_trx k
        ON k.kunjungan_id = pk.kunjungan_id


        LEFT JOIN pasien_mst p
        ON p.pasien_id = k.pasien_id


        LEFT JOIN ruangan_mst r
        ON r.ruangan_id = k.ruangan_id


        LEFT JOIN instalasi_mst im
        ON im.instalasi_id = r.instalasi_id


        LEFT JOIN dokter_mst d
        ON d.dokter_id = k.dokter_id


        LEFT JOIN obat_penjualan_bebas_trx ob
        ON ob.obat_penjualan_bebas_id = pk.obat_penjualan_bebas_id


        LEFT JOIN ruangan_mst rf
        ON rf.ruangan_id = ob.ruangan_farmasi_id


        LEFT JOIN users_mst u
        ON u.users_id = pk.users_id


        LEFT JOIN (

            SELECT
            pembayaran_kunjungan_id,
            SUM(subtotal) total_tindakan

            FROM kunjungan_detail

            GROUP BY pembayaran_kunjungan_id

        ) t ON t.pembayaran_kunjungan_id = pk.pembayaran_kunjungan_id



        LEFT JOIN (

            SELECT
            pembayaran_kunjungan_id,
            SUM(grand_total) total_obat

            FROM obat_penjualan_trx

            GROUP BY pembayaran_kunjungan_id

        ) o ON o.pembayaran_kunjungan_id = pk.pembayaran_kunjungan_id



        LEFT JOIN (

            SELECT
            pembayaran_kunjungan_id,
            SUM(subtotal) total_obat

            FROM obat_penjualan_bebas_detail

            GROUP BY pembayaran_kunjungan_id

        ) obb ON obb.pembayaran_kunjungan_id = pk.pembayaran_kunjungan_id



        LEFT JOIN pembayaran_kunjungan_metode_trx pm
        ON pm.pembayaran_kunjungan_id = pk.pembayaran_kunjungan_id


        LEFT JOIN cara_bayar_keluar_mst cbk
        ON cbk.cara_bayar_keluar_id = pm.cara_bayar_keluar_id



        WHERE
        DATE(pk.created_at) BETWEEN %s AND %s
        {filter_sql}



        GROUP BY

        pk.pembayaran_kunjungan_id,
        pk.no_pembayaran,
        pk.created_at,
        p.no_rm,
        p.nama_lengkap,
        ob.pasien_nama,
        im.instalasi_nama,
        r.ruangan_nama,
        rf.ruangan_nama,
        dokter,
        u.username,
        t.total_tindakan,
        o.total_obat,
        obb.total_obat,
        pk.diskon_pelayanan,
        pk.klaim_bpjs,
        pk.klaim_asuransi,
        pk.total_dibayar,
        pk.pembulatan


        ORDER BY pk.created_at DESC

        """,params)



        rows = cur.fetchall()

        cur.close()
        conn.close()


        data = []


        for r in rows:


            data.append({

                "pembayaran_id": r[0],
                "no_pembayaran": r[1],
                "tanggal": r[2].strftime("%Y-%m-%d %H:%M") if r[2] else None,

                "no_rm": r[3],
                "nama_pasien": r[4],

                "instalasi": r[5],
                "ruangan": r[6],

                "dokter": r[7],
                "users": r[8],

                "total_tindakan": float(r[9]),
                "total_obat": float(r[10]),
                "total_pelayanan": float(r[11]),
                "diskon": float(r[12]),
                "pembulatan": float(r[13]),

                "tunai": float(r[14]),
                "transfer": float(r[15]),
                "qris": float(r[16]),

                "klaim_bpjs": float(r[17]),
                "klaim_asuransi": float(r[18]),

                "total": float(r[19])
            })


        return jsonify(data)


    except Exception as e:

        print("🔥 ERROR LAPORAN PENDAPATAN:",e)

        return jsonify({

            "status":"error",
            "message":str(e)

        }),500

from flask import send_file
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle
from reportlab.lib.pagesizes import landscape, A4
from reportlab.lib import colors
import io


@pendapatan_pasien_api.route("/export_pdf", methods=["GET"])
def export_pdf():

    conn = get_db()
    cur = conn.cursor()

    # ambil parameter filter dari halaman
    start_date = request.args.get("start_date")
    end_date = request.args.get("end_date")

    params = [start_date, end_date]

    cur.execute("""

    SELECT
    pk.created_at,
    pk.no_pembayaran,

    COALESCE(p.no_rm,'-') AS no_rm,

    COALESCE(
        p.nama_lengkap,
        ob.pasien_nama
    ) AS nama_pasien,

    COALESCE(
        im.instalasi_nama,
        'APOTEK'
    ) AS instalasi,

    COALESCE(
        r.ruangan_nama,
        rf.ruangan_nama
    ) AS ruangan,

    TRIM(
        COALESCE(d.gelar_depan || ' ', '') ||
        d.nama_dokter ||
        COALESCE(' ' || d.gelar_belakang, '')
    ) AS dokter,

    COALESCE(t.total_tindakan,0) AS total_tindakan,

    COALESCE(
        o.total_obat,
        obb.total_obat,
        0
    ) AS total_obat,

    (
        COALESCE(t.total_tindakan,0) +
        COALESCE(o.total_obat,0) +
        COALESCE(obb.total_obat,0)
    ) - COALESCE(pk.diskon_pelayanan,0) AS total_pelayanan,

    pk.diskon_pelayanan,

    COALESCE(pk.pembulatan,0) AS pembulatan,

    (pk.total_dibayar + COALESCE(pk.pembulatan,0)) AS total_pendapatan,

    u.username

    FROM pembayaran_kunjungan_trx pk

    LEFT JOIN kunjungan_trx k
    ON k.kunjungan_id = pk.kunjungan_id

    LEFT JOIN pasien_mst p
    ON p.pasien_id = k.pasien_id

    LEFT JOIN ruangan_mst r
    ON r.ruangan_id = k.ruangan_id

    LEFT JOIN instalasi_mst im
    ON im.instalasi_id = r.instalasi_id

    LEFT JOIN dokter_mst d
    ON d.dokter_id = k.dokter_id

    LEFT JOIN obat_penjualan_bebas_trx ob
    ON ob.obat_penjualan_bebas_id = pk.obat_penjualan_bebas_id

    LEFT JOIN ruangan_mst rf
    ON rf.ruangan_id = ob.ruangan_farmasi_id

    LEFT JOIN users_mst u
    ON u.users_id = pk.users_id

    LEFT JOIN (
        SELECT pembayaran_kunjungan_id,
        SUM(subtotal) total_tindakan
        FROM kunjungan_detail
        GROUP BY pembayaran_kunjungan_id
    ) t ON t.pembayaran_kunjungan_id = pk.pembayaran_kunjungan_id

    LEFT JOIN (
        SELECT pembayaran_kunjungan_id,
        SUM(grand_total) total_obat
        FROM obat_penjualan_trx
        GROUP BY pembayaran_kunjungan_id
    ) o ON o.pembayaran_kunjungan_id = pk.pembayaran_kunjungan_id

    LEFT JOIN (
        SELECT pembayaran_kunjungan_id,
        SUM(subtotal) total_obat
        FROM obat_penjualan_bebas_detail
        GROUP BY pembayaran_kunjungan_id
    ) obb ON obb.pembayaran_kunjungan_id = pk.pembayaran_kunjungan_id

    WHERE DATE(pk.created_at) BETWEEN %s AND %s

    ORDER BY pk.created_at asc

    """, params)

    rows = cur.fetchall()

    buffer = io.BytesIO()

    pdf = SimpleDocTemplate(
        buffer,
        pagesize=landscape(A4),
        leftMargin=20,
        rightMargin=20,
        topMargin=20,
        bottomMargin=20
    )

    data = [[
        "No",
        "Tanggal",
        "No Pembayaran",
        "No RM",
        "Pasien",
        "Instalasi",
        "Ruangan",
        "Dokter",
        "Tindakan",
        "Obat",
        "Pelayanan",
        "Diskon",
        "Pembulatan",
        "Total",
        "Users"
    ]]

    no = 1

    sum_tindakan = 0
    sum_obat = 0
    sum_pelayanan = 0
    sum_diskon = 0
    sum_pembulatan = 0
    sum_total = 0

    for r in rows:

        tindakan = float(r[7])
        obat = float(r[8])
        pelayanan = float(r[9])
        diskon = float(r[10])
        pembulatan = float(r[11])
        total = float(r[12])

        sum_tindakan += tindakan
        sum_obat += obat
        sum_pelayanan += pelayanan
        sum_diskon += diskon
        sum_pembulatan += pembulatan
        sum_total += total

        data.append([
            no,
            r[0].strftime("%d-%m-%Y") if r[0] else "-",
            r[1],
            r[2],
            r[3].strip().replace("\n"," ").replace("\r"," "),
            r[4],
            r[5],
            r[6],
            f"Rp {tindakan:,.2f}",
            f"Rp {obat:,.2f}",
            f"Rp {pelayanan:,.2f}",
            f"Rp {diskon:,.2f}",
            f"Rp {pembulatan:,.2f}",
            f"Rp {total:,.2f}",
            r[13]
        ])

        no += 1

    data.append([
    "TOTAL",
    "TOTAL",
    "TOTAL",
    "TOTAL",
    "TOTAL",
    "TOTAL",
    "TOTAL",
    "TOTAL",
    f"Rp {sum_tindakan:,.2f}",
    f"Rp {sum_obat:,.2f}",
    f"Rp {sum_pelayanan:,.2f}",
    f"Rp {sum_diskon:,.2f}",
    f"Rp {sum_pembulatan:,.2f}",
    f"Rp {sum_total:,.2f}",
    ""
    ])

    table = Table(
        data,
        repeatRows=1
    )

    table.setStyle(TableStyle([

        ("BACKGROUND",(0,0),(-1,0),colors.lightgrey),

        ("GRID",(0,0),(-1,-1),0.5,colors.grey),

        ("FONTSIZE",(0,0),(-1,-1),7),

        ("VALIGN",(0,0),(-1,-1),"MIDDLE"),

        ("ALIGN",(8,1),(13,-1),"RIGHT"),

        ("FONTNAME",(0,-1),(-1,-1),"Helvetica-Bold"),

        ("BACKGROUND",(0,-1),(-1,-1),colors.whitesmoke),

        ("SPAN",(0,-1),(7,-1)),
        ("ALIGN",(0,-1),(7,-1),"CENTER"),

        ("LEFTPADDING",(0,0),(-1,-1),4),
        ("RIGHTPADDING",(0,0),(-1,-1),4),
        ("TOPPADDING",(0,0),(-1,-1),2),
        ("BOTTOMPADDING",(0,0),(-1,-1),2)

    ]))

    pdf.build([table])
    buffer.seek(0)

    return send_file(
        buffer,
        as_attachment=True,
        download_name="laporan_pendapatan_pasien.pdf",
        mimetype="application/pdf"
    )