# routes/api/pendaftaran/pendaftaran_kunjungan_api.py
from flask import Blueprint, jsonify, request, session, render_template
from extensions.db import get_db

kunjungan_pasien_api = Blueprint(
    "kunjungan_pasien_api",
    __name__,
    url_prefix="/api/pendaftaran/kunjungan_pasien"
)
@kunjungan_pasien_api.route("/")
def index():
    # TODO: ganti ini dengan mekanisme permission mas sendiri
    # misalnya get_permissions_from_role('kunjungan_pasien')
    permissions = type("Perm", (), {
        "can_view": True,
        "can_add": False,
        "can_edit": False,
        "can_delete": True
    })()

    today = date.today().strftime("%Y-%m-%d")

    return render_template(
        "pendaftaran/kunjungan_pasien/kunjungan_pasien.html",
        permissions=permissions,
        today=today
    )

@kunjungan_pasien_api.route("/list", methods=["GET"])
def list_kunjungan():
    try:
        conn = get_db()
        cur = conn.cursor()

        start     = request.args.get("start_date")
        end       = request.args.get("end_date")
        search    = request.args.get("search", "").strip()
        instalasi = request.args.get("instalasi")
        ruangan   = request.args.get("ruangan")
        dokter    = request.args.get("dokter")
        penjamin  = request.args.get("penjamin")

        if not start or not end:
            from datetime import date
            today = date.today().strftime("%Y-%m-%d")
            start = start or today
            end   = end or today

        params = [start, end]
        filters = []

        # FILTER SEARCH
        if search:
            filters.append("""
                (
                    p.no_rm ILIKE %s OR
                    p.nama_lengkap ILIKE %s OR
                    k.nomor_kunjungan ILIKE %s
                )
            """)
            like = f"%{search}%"
            params.extend([like, like, like])

        # FILTER INSTALASI
        if instalasi:
            filters.append("r.instalasi_id = %s")
            params.append(instalasi)

        # FILTER RUANGAN
        if ruangan:
            filters.append("r.ruangan_id = %s")
            params.append(ruangan)

        # FILTER DOKTER
        if dokter:
            filters.append("d.dokter_id = %s")
            params.append(dokter)

        # FILTER PENJAMIN
        if penjamin:
            filters.append("pen.penjamin_id = %s")
            params.append(penjamin)

        filter_sql = ""
        if filters:
            filter_sql = " AND " + " AND ".join(filters)

        cur.execute(f"""
            SELECT
            k.kunjungan_id,
            k.nomor_kunjungan,
            p.pasien_id,
            p.no_rm,
            p.nama_lengkap,
            r.ruangan_nama,
            TRIM(
                COALESCE(d.gelar_depan || ' ', '') ||
                d.nama_dokter ||
                COALESCE(' ' || d.gelar_belakang, '')
            ) AS dokter_nama,
            COALESCE(pen.penjamin_nama, '-'),
            k.tanggal_kunjungan,
            COALESCE(k.status_pengunjung, '-'),
            COALESCE(k.status_antrian, '-'),
            username,
            cara_bayar_nama
                    FROM kunjungan_trx k
                    JOIN pasien_mst p ON p.pasien_id = k.pasien_id
                    JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
                    LEFT JOIN dokter_mst d ON d.dokter_id = k.dokter_id
                    join cara_bayar_mst cm on cm.cara_bayar_id=k.cara_bayar_id
                    LEFT JOIN penjamin_mst pen ON pen.penjamin_id = k.penjamin_id
                    join users_mst us on us.users_id=k.users_id
                    WHERE k.tanggal_kunjungan::date BETWEEN %s AND %s
                    {filter_sql}
                    ORDER BY k.kunjungan_id DESC
                    LIMIT 500
        """, params)

        rows = cur.fetchall()
        cur.close()
        conn.close()

        hasil = [{
            "kunjungan_id": r[0],
            "nomor_kunjungan": r[1],
            "pasien_id": r[2],
            "no_rm": r[3],
            "nama_pasien": r[4],
            "ruangan": r[5],
            "dokter": r[6],
            "penjamin": r[7],
            "tanggal_kunjungan": r[8].strftime("%Y-%m-%d %H:%M") if r[8] else "-",
            "status_pengunjung": r[9],
            "status_antrian": r[10],
            "users_name": r[11],
            "cara_bayar": r[12]
        } for r in rows]

        return jsonify(hasil)

    except Exception as e:
        print("\n🔥 ERROR API KUNJUNGAN:", e, "\n")
        return jsonify({"status": "error", "message": str(e)}), 500



@kunjungan_pasien_api.route("/batal", methods=["POST"])
def batal_kunjungan():
    data = request.json
    kunjungan_id = data.get("kunjungan_id")

    if not kunjungan_id:
        return jsonify({"status": "error", "message": "kunjungan_id wajib"}), 400

    conn = get_db()
    cur = conn.cursor()

    try:
        # SESUAIKAN DENGAN KEBIJAKAN MAS
        # kalau tidak mau soft delete, bisa DELETE FROM kunjungan_trx
        cur.execute("""
            UPDATE kunjungan_trx
            SET status_kunjungan = 'DIBATALKAN'
            WHERE kunjungan_id = %s
        """, (kunjungan_id,))

        conn.commit()
        return jsonify({"status": "success"})
    except Exception as e:
        conn.rollback()
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        cur.close()
        conn.close()

@kunjungan_pasien_api.route("/filters", methods=["GET"])
def get_filters():
    try:
        conn = get_db()
        cur = conn.cursor()

        # Instalasi
        cur.execute("SELECT instalasi_id, instalasi_nama FROM instalasi_mst ORDER BY instalasi_nama")
        instalasi = [{"id": r[0], "nama": r[1]} for r in cur.fetchall()]

        # Ruangan
        cur.execute("SELECT ruangan_id, ruangan_nama FROM ruangan_mst ORDER BY ruangan_nama")
        ruangan = [{"id": r[0], "nama": r[1]} for r in cur.fetchall()]

        # Dokter
        cur.execute("""
            SELECT dokter_id,
            TRIM(
                COALESCE(gelar_depan || ' ', '') ||
                nama_dokter ||
                COALESCE(' ' || gelar_belakang, '')
            )
            FROM dokter_mst
            ORDER BY nama_dokter
        """)
        dokter = [{"id": r[0], "nama": r[1]} for r in cur.fetchall()]

        # Penjamin
        cur.execute("SELECT penjamin_id, penjamin_nama FROM penjamin_mst ORDER BY penjamin_nama")
        penjamin = [{"id": r[0], "nama": r[1]} for r in cur.fetchall()]

        return jsonify({
            "instalasi": instalasi,
            "ruangan": ruangan,
            "dokter": dokter,
            "penjamin": penjamin
        })

    except Exception as e:
        print("🔥 ERROR LOAD FILTER:", e)
        return jsonify({"error": str(e)}), 500


@kunjungan_pasien_api.route("/export_excel", methods=["GET"])
def export_excel():
    import pandas as pd
    from io import BytesIO
    from flask import send_file
    from datetime import date

    conn = get_db()

    start     = request.args.get("start_date")
    end       = request.args.get("end_date")
    search    = request.args.get("search", "").strip()
    instalasi = request.args.get("instalasi")
    ruangan   = request.args.get("ruangan")
    dokter    = request.args.get("dokter")
    penjamin  = request.args.get("penjamin")

    # Default tanggal kalau kosong
    if not start or not end:
        today = date.today().strftime("%Y-%m-%d")
        start = start or today
        end   = end or today

    params = [start, end]
    filters = []

    # FILTER SEARCH
    if search:
        filters.append("""
            (
                p.no_rm ILIKE %s OR
                p.nama_lengkap ILIKE %s OR
                k.nomor_kunjungan ILIKE %s
            )
        """)
        like = f"%{search}%"
        params.extend([like, like, like])

    # FILTER INSTALASI
    if instalasi:
        filters.append("r.instalasi_id = %s")
        params.append(instalasi)

    # FILTER RUANGAN
    if ruangan:
        filters.append("r.ruangan_id = %s")
        params.append(ruangan)

    # FILTER DOKTER
    if dokter:
        filters.append("d.dokter_id = %s")
        params.append(dokter)

    # FILTER PENJAMIN
    if penjamin:
        filters.append("pen.penjamin_id = %s")
        params.append(penjamin)

    filter_sql = ""
    if filters:
        filter_sql = " AND " + " AND ".join(filters)

    query = f"""
        SELECT
            k.nomor_kunjungan           AS "No Kunjungan",
            p.no_rm                     AS "No RM",
            p.nama_lengkap              AS "Nama Pasien",
            r.ruangan_nama              AS "Ruangan / Poli",
            TRIM(
                COALESCE(d.gelar_depan || ' ', '') ||
                d.nama_dokter ||
                COALESCE(' ' || d.gelar_belakang, '')
            )                           AS "Dokter",
            cm.cara_bayar_nama          AS "Cara Bayar",
            COALESCE(pen.penjamin_nama, '-') AS "Penjamin",
            k.tanggal_kunjungan         AS "Tanggal Kunjungan",
            COALESCE(k.status_pengunjung, '-') AS "Status Pengunjung",
            COALESCE(k.status_antrian, '-')    AS "Status Antrian",
            us.username                 AS "User Input"
        FROM kunjungan_trx k
        JOIN pasien_mst p ON p.pasien_id = k.pasien_id
        JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
        LEFT JOIN dokter_mst d ON d.dokter_id = k.dokter_id
        JOIN cara_bayar_mst cm ON cm.cara_bayar_id = k.cara_bayar_id
        LEFT JOIN penjamin_mst pen ON pen.penjamin_id = k.penjamin_id
        JOIN users_mst us ON us.users_id = k.users_id
        WHERE k.tanggal_kunjungan::date BETWEEN %s AND %s
        {filter_sql}
        ORDER BY k.kunjungan_id DESC
        LIMIT 500
    """

    df = pd.read_sql(query, conn, params=params)
    conn.close()

    output = BytesIO()
    df.to_excel(output, index=False)
    output.seek(0)

    return send_file(
        output,
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        as_attachment=True,
        download_name=f"kunjungan_pasien_{start}_to_{end}.xlsx"
    )

@kunjungan_pasien_api.route("/pasien/<int:pasien_id>", methods=["GET"])
def get_pasien(pasien_id):

    conn = get_db()
    cur = conn.cursor()

    try:

        cur.execute("""
            SELECT
                p.pasien_id,
                p.no_rm,
                p.identitas_id,
                p.nomor_identitas,
                p.nama_lengkap,
                p.jenis_kelamin,
                p.tempat_lahir,
                p.tanggal_lahir,
                p.alamat,
                p.no_telepon,
                p.email,
                p.nama_ibu,

                p.pendidikan_id,
                p.pekerjaan_id,
                p.statusperkawinan_id,
                p.agama_id,
                p.golongan_darah,

                p.kelurahan_id,

                kel.nama_kelurahan,
                kec.nama_kecamatan,
                kk.nama_kotakabupaten,
                prov.nama_provinsi

            FROM pasien_mst p

            LEFT JOIN kelurahan_mst kel
                ON kel.kelurahan_id = p.kelurahan_id

            LEFT JOIN kecamatan_mst kec
                ON kec.kecamatan_id = kel.kecamatan_id

            LEFT JOIN kotakabupaten_mst kk
                ON kk.kotakabupaten_id = kec.kotakabupaten_id

            LEFT JOIN provinsi_mst prov
                ON prov.provinsi_id = kk.provinsi_id

            WHERE p.pasien_id = %s
        """, (pasien_id,))

        row = cur.fetchone()

        if not row:
            return jsonify({"error": "Pasien tidak ditemukan"}), 404

        return jsonify({

            "pasien_id": row[0],
            "no_rm": row[1],
            "identitas_id": row[2],
            "nomor_identitas": row[3],
            "nama_lengkap": row[4],
            "jenis_kelamin": row[5],
            "tempat_lahir": row[6],
            "tanggal_lahir": row[7].strftime("%Y-%m-%d") if row[7] else None,
            "alamat": row[8],
            "no_telepon": row[9],
            "email": row[10],
            "nama_ibu": row[11],

            "pendidikan_id": row[12],
            "pekerjaan_id": row[13],
            "statusperkawinan_id": row[14],
            "agama_id": row[15],
            "golongan_darah": row[16],

            "kelurahan_id": row[17],

            "kelurahan_label": f"{row[18]}, {row[19]}, {row[20]}, {row[21]}"

        })

    except Exception as e:
        return jsonify({"error": str(e)}), 500

    finally:
        cur.close()
        conn.close()


@kunjungan_pasien_api.route("/update_pasien/<int:pasien_id>", methods=["POST"])
def update_pasien(pasien_id):

    data = request.json

    if not data:
        return jsonify({
            "status": "error",
            "message": "Tidak ada data yang diupdate"
        }), 400

    conn = get_db()
    cur = conn.cursor()

    try:

        fields = []
        values = []

        for key, value in data.items():
            fields.append(f"{key} = %s")
            values.append(value)

        values.append(pasien_id)

        sql = f"""
            UPDATE pasien_mst
            SET {", ".join(fields)}
            WHERE pasien_id = %s
        """

        cur.execute(sql, values)

        conn.commit()

        return jsonify({
            "status": "success",
            "message": "Data pasien berhasil diupdate"
        })

    except Exception as e:

        conn.rollback()

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()