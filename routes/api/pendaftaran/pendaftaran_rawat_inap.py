from flask import Blueprint, jsonify, request, session, render_template
from extensions.db import get_db

pendaftaran_rawat_inap_api = Blueprint(
    "pendaftaran_rawat_inap_api",
    __name__,
    url_prefix="/api/pendaftaran/rawat_inap"
)


# ================================================================
# NOTIFIKASI PASIEN MENUNGGU ADMISI RAWAT INAP
# ================================================================
@pendaftaran_rawat_inap_api.route("/antrian_admisi", methods=["GET"])
def get_antrian_admisi():
    """Ambil daftar pasien dengan status MENUNGGU ADMISI beserta info Pengantar Rawat Inap."""
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT
                kt.kunjungan_id,
                kt.nomor_kunjungan,
                p.no_rm,
                p.nama_lengkap,
                COALESCE(r.ruangan_nama, '-') AS ruangan_asal,
                TRIM(COALESCE(d.gelar_depan || ' ', '') || COALESCE(d.nama_dokter, '') || COALESCE(' ' || d.gelar_belakang, '')) AS dokter_pengirim,
                COALESCE(pri.ruang_perawatan, '') AS ruang_perawatan,
                COALESCE(pri.kamar_perawatan, '') AS kamar_perawatan,
                COALESCE(pri.diagnosis, '') AS diagnosis,
                (pri.pengantar_id IS NOT NULL) AS has_pengantar,
                TO_CHAR(COALESCE(kt.updated_at, kt.tanggal_kunjungan), 'YYYY-MM-DD HH24:MI') AS waktu_pengajuan
            FROM kunjungan_trx kt
            JOIN pasien_mst p ON p.pasien_id = kt.pasien_id
            LEFT JOIN ruangan_mst r ON r.ruangan_id = kt.ruangan_id
            LEFT JOIN dokter_mst d ON d.dokter_id = kt.dokter_id
            LEFT JOIN pengantar_rawat_inap_trx pri ON pri.kunjungan_id = kt.kunjungan_id
            WHERE kt.status_antrian = 'MENUNGGU ADMISI'
            ORDER BY COALESCE(kt.updated_at, kt.tanggal_kunjungan) DESC
            LIMIT 25
        """)
        rows = cur.fetchall()
        return jsonify({
            "success": True,
            "data": [
                {
                    "kunjungan_id": r[0],
                    "nomor_kunjungan": r[1],
                    "no_rm": r[2],
                    "nama_lengkap": r[3],
                    "ruangan_asal": r[4],
                    "dokter_pengirim": r[5] or "-",
                    "ruang_perawatan": r[6],
                    "kamar_perawatan": r[7],
                    "diagnosis": r[8],
                    "has_pengantar": bool(r[9]),
                    "waktu_pengajuan": r[10] or "-"
                }
                for r in rows
            ]
        })
    finally:
        cur.close()
        conn.close()

# ================================================================
# SEARCH PASIEN MENUNGGU ADMISI
# ================================================================
@pendaftaran_rawat_inap_api.route("/search_pasien", methods=["GET"])
def search_pasien():

    search = request.args.get("search", "").strip()

    if not search:
        return jsonify([])

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            kt.kunjungan_id,
            kt.nomor_kunjungan,

            p.pasien_id,
            p.no_rm,
            p.nomor_identitas,
            p.nama_lengkap

        FROM kunjungan_trx kt

        JOIN pasien_mst p
            ON p.pasien_id = kt.pasien_id

        WHERE kt.status_antrian = 'MENUNGGU ADMISI'

        AND (
            p.no_rm ILIKE %s
            OR p.nomor_identitas ILIKE %s
            OR p.nama_lengkap ILIKE %s
        )

        ORDER BY kt.kunjungan_id DESC
        LIMIT 20
    """, (
        f"%{search}%",
        f"%{search}%",
        f"%{search}%"
    ))

    rows = cur.fetchall()

    cur.close()
    conn.close()

    results = [{
        "kunjungan_id": r[0],
        "nomor_kunjungan": r[1],

        "pasien_id": r[2],
        "no_rm": r[3],
        "nomor_identitas": r[4],

        "label": f"{r[3]} - {r[5]}"
    } for r in rows]

    return jsonify(results)


# ================================================================
# DETAIL PASIEN ADMISI
# ================================================================
@pendaftaran_rawat_inap_api.route("/cari_pasien", methods=["GET"])
def cari_pasien():

    kunjungan_id = request.args.get("kunjungan_id")

    if not kunjungan_id:
        return jsonify({"found": False})

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT 
            kt.kunjungan_id,
            kt.nomor_kunjungan,
            kt.cara_bayar_id,
            kt.penjamin_id,
            kt.kasuspenyakit_id,
            kt.dokter_id,

            d.nama_dokter,
            d.gelar_depan,
            d.gelar_belakang,

            p.pasien_id,
            p.no_rm,
            p.identitas_id,
            p.nomor_identitas,
            p.nama_lengkap,
            p.jenis_kelamin,
            p.tempat_lahir,
            p.tanggal_lahir,
            p.alamat,
            p.kelurahan_id,
            p.pendidikan_id,
            p.pekerjaan_id,
            p.statusperkawinan_id,
            p.agama_id,
            p.golongan_darah,
            p.no_telepon,
            p.nama_ibu,

            kel.nama_kelurahan,
            kec.kecamatan_id,
            kec.nama_kecamatan,
            kab.kotakabupaten_id,
            kab.nama_kotakabupaten,
            prov.provinsi_id,
            prov.nama_provinsi

        FROM kunjungan_trx kt

        JOIN pasien_mst p
            ON p.pasien_id = kt.pasien_id

        LEFT JOIN dokter_mst d
            ON d.dokter_id = kt.dokter_id

        LEFT JOIN kelurahan_mst kel
            ON kel.kelurahan_id = p.kelurahan_id

        LEFT JOIN kecamatan_mst kec
            ON kec.kecamatan_id = kel.kecamatan_id

        LEFT JOIN kotakabupaten_mst kab
            ON kab.kotakabupaten_id = kec.kotakabupaten_id

        LEFT JOIN provinsi_mst prov
            ON prov.provinsi_id = kab.provinsi_id

        WHERE kt.kunjungan_id = %s
        AND kt.status_antrian = 'MENUNGGU ADMISI'
    """, (kunjungan_id,))

    row = cur.fetchone()

    cur.close()
    conn.close()

    if not row:
        return jsonify({"found": False})

    # =========================================================
    # FORMAT NAMA DOKTER
    # =========================================================
    nama_dokter = ""

    if row[6]:

        nama_dokter = row[6]

        if row[7]:
            nama_dokter = f"{row[7]} {nama_dokter}"

        if row[8]:
            nama_dokter = f"{nama_dokter}, {row[8]}"

    return jsonify({

        # =========================================================
        # KUNJUNGAN
        # =========================================================
        "found": True,

        "kunjungan_id": row[0],
        "nomor_kunjungan": row[1],

        "cara_bayar_id": row[2],
        "penjamin_id": row[3],
        "kasuspenyakit_id": row[4],

        "dokter_id": row[5],
        "dokter_pengirim": nama_dokter,

        # =========================================================
        # PASIEN
        # =========================================================
        "pasien_id": row[9],
        "no_rm": row[10],
        "identitas_id": row[11],
        "nomor_identitas": row[12],
        "nama_lengkap": row[13],
        "jenis_kelamin": row[14],
        "tempat_lahir": row[15],
        "tanggal_lahir": str(row[16]),
        "alamat": row[17],

        "kelurahan_id": row[18],

        "kelurahan_label": (
            f"{row[26]}, "
            f"{row[28]}, "
            f"{row[30]}, "
            f"{row[32]}"
        ),

        "pendidikan_id": row[19],
        "pekerjaan_id": row[20],
        "statusperkawinan_id": row[21],
        "agama_id": row[22],
        "golongan_darah": row[23],
        "no_telepon": row[24],
        "nama_ibu": row[25]
    })

# ================================================================
# GET KAMAR RAWAT INAP
# ================================================================
@pendaftaran_rawat_inap_api.route("/get_kamar", methods=["GET"])
def get_kamar():

    ruangan_id = request.args.get("ruangan_id")

    if not ruangan_id:
        return jsonify([])

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            km.kamar_id,
            km.kamar_kode,
            km.kapasitas,

            COUNT(b.bed_id) AS total_bed,

            COUNT(
                CASE
                    WHEN b.status_bed = 'TERISI'
                    THEN 1
                END
            ) AS bed_terisi,

            COUNT(
                CASE
                    WHEN b.status_bed = 'TERSEDIA'
                    THEN 1
                END
            ) AS bed_tersedia

        FROM kamar_mst km

        LEFT JOIN bed_mst b
            ON b.kamar_id = km.kamar_id

        WHERE km.ruangan_id = %s
        AND km.status = TRUE

        GROUP BY
            km.kamar_id,
            km.kamar_kode,
            km.kapasitas

        ORDER BY km.kamar_kode
    """, (ruangan_id,))

    rows = cur.fetchall()

    cur.close()
    conn.close()

    results = [{
        "kamar_id": r[0],
        "kamar_kode": r[1],
        "kapasitas": r[2],
        "total_bed": r[3],
        "bed_terisi": r[4],
        "bed_tersedia": r[5],

        "label": (
            f"{r[1]} "
            f"(Tersedia: {r[5]}/{r[3]})"
        )
    } for r in rows]

    return jsonify(results)

@pendaftaran_rawat_inap_api.route("/options", methods=["GET"])
def get_options_rawat_inap():

    conn = get_db()
    cur = conn.cursor()

    # IDENTITAS
    cur.execute("""
        SELECT identitas_id, nama_identitas
        FROM identitas_mst
        WHERE status = TRUE
        ORDER BY identitas_id
    """)
    identitas = [
        {
            "identitas_id": r[0],
            "nama_identitas": r[1]
        }
        for r in cur.fetchall()
    ]

    # PENDIDIKAN
    cur.execute("""
        SELECT pendidikan_id, nama_pendidikan
        FROM pendidikan_mst
        WHERE status = TRUE
        ORDER BY nama_pendidikan
    """)
    pendidikan = [
        {
            "pendidikan_id": r[0],
            "nama_pendidikan": r[1]
        }
        for r in cur.fetchall()
    ]

    # PEKERJAAN
    cur.execute("""
        SELECT pekerjaan_id, nama_pekerjaan
        FROM pekerjaan_mst
        WHERE status = TRUE
        ORDER BY nama_pekerjaan
    """)
    pekerjaan = [
        {
            "pekerjaan_id": r[0],
            "nama_pekerjaan": r[1]
        }
        for r in cur.fetchall()
    ]

    # STATUS KAWIN
    cur.execute("""
        SELECT statusperkawinan_id, nama_status
        FROM statusperkawinan_mst
        WHERE status = TRUE
        ORDER BY nama_status
    """)
    statusperkawinan = [
        {
            "statusperkawinan_id": r[0],
            "nama_status": r[1]
        }
        for r in cur.fetchall()
    ]

    # AGAMA
    cur.execute("""
        SELECT agama_id, nama_agama
        FROM agama_mst
        WHERE status = TRUE
        ORDER BY nama_agama
    """)
    agama = [
        {
            "agama_id": r[0],
            "nama_agama": r[1]
        }
        for r in cur.fetchall()
    ]

    cur.close()
    conn.close()

    return jsonify({
        "identitas": identitas,
        "pendidikan": pendidikan,
        "pekerjaan": pekerjaan,
        "statusperkawinan": statusperkawinan,
        "agama": agama
    })

# ================================================================
# GET RUANGAN RAWAT INAP
# ================================================================
@pendaftaran_rawat_inap_api.route("/get_ruangan", methods=["GET"])
def get_ruangan():

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            r.ruangan_id,
            r.ruangan_nama,

            kp.kelas_pelayanan_id,
            kp.kelas_pelayanan_nama

        FROM ruangan_mst r

        JOIN instalasi_mst i
            ON i.instalasi_id = r.instalasi_id

        LEFT JOIN kelas_pelayanan_mst kp
            ON kp.kelas_pelayanan_id = r.kelas_pelayanan_id

        WHERE i.instalasi_id = '5'
        AND r.status = TRUE

        ORDER BY r.ruangan_nama
    """)

    rows = cur.fetchall()

    cur.close()
    conn.close()

    results = []

    for r in rows:

        results.append({
            "ruangan_id": r[0],
            "ruangan_nama": r[1],

            "kelas_pelayanan_id": r[2],
            "kelas_pelayanan_nama": r[3]
        })

    return jsonify(results)

# ==========================================================
# GET BED BERDASARKAN KAMAR
# ==========================================================
@pendaftaran_rawat_inap_api.route("/get_bed", methods=["GET"])
def get_bed():

    kamar_id = request.args.get("kamar_id")

    if not kamar_id:
        return jsonify([])

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            bed_id,
            no_bed,
            status_bed
        FROM bed_mst
        WHERE kamar_id = %s
        AND is_active = TRUE
        AND status_bed = 'TERSEDIA'
        ORDER BY no_bed
    """, (kamar_id,))

    rows = cur.fetchall()

    cur.close()
    conn.close()

    result = [{
        "bed_id": r[0],
        "no_bed": r[1],
        "status_bed": r[2],
        "label": f"{r[1]} ({r[2]})"
    } for r in rows]

    return jsonify(result)

# ==========================================================
# GET KASUS PENYAKIT
# ==========================================================
@pendaftaran_rawat_inap_api.route("/get_kasus_penyakit", methods=["GET"])
def get_kasus_penyakit():

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            kasuspenyakit_id,
            kasuspenyakit_nama
        FROM kasuspenyakit_mst
        WHERE status = TRUE
        ORDER BY kasuspenyakit_nama
    """)

    rows = cur.fetchall()

    cur.close()
    conn.close()

    result = [{
        "id": r[0],
        "nama": r[1]
    } for r in rows]

    return jsonify(result)

# ==========================================================
# GET CARA BAYAR
# ==========================================================
@pendaftaran_rawat_inap_api.route("/get_cara_bayar", methods=["GET"])
def get_cara_bayar():

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            cara_bayar_id,
            cara_bayar_nama
        FROM cara_bayar_mst
        WHERE status = TRUE
        ORDER BY cara_bayar_nama
    """)

    rows = cur.fetchall()

    cur.close()
    conn.close()

    result = [{
        "id": r[0],
        "nama": r[1]
    } for r in rows]

    return jsonify(result)


# ==========================================================
# GET PENJAMIN
# ==========================================================
@pendaftaran_rawat_inap_api.route("/get_penjamin", methods=["GET"])
def get_penjamin():

    cara_bayar_id = request.args.get("cara_bayar_id")

    if not cara_bayar_id:
        return jsonify([])

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            penjamin_id,
            penjamin_nama
        FROM penjamin_mst
        WHERE cara_bayar_id = %s
        AND status = TRUE
        ORDER BY penjamin_nama
    """, (cara_bayar_id,))

    rows = cur.fetchall()

    cur.close()
    conn.close()

    result = [{
        "id": r[0],
        "nama": r[1]
    } for r in rows]

    return jsonify(result)

# ================================================================
# GET DOKTER SPESIALIS (DPJP)
# ================================================================
@pendaftaran_rawat_inap_api.route("/get_dpjp", methods=["GET"])
def get_dpjp():

    q = request.args.get("q", "")

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            dokter_id,
            nama_dokter,
            gelar_depan,
            gelar_belakang

        FROM dokter_mst

        WHERE status = TRUE
        AND gelar_belakang IS NOT NULL
        AND TRIM(gelar_belakang) <> ''
        AND LOWER(nama_dokter) LIKE LOWER(%s)

        ORDER BY nama_dokter
        LIMIT 10
    """, (f"%{q}%",))

    rows = cur.fetchall()

    cur.close()
    conn.close()

    results = []

    for r in rows:

        nama = r[1]

        if r[2]:
            nama = f"{r[2]} {nama}"

        if r[3]:
            nama = f"{nama}, {r[3]}"

        results.append({
            "dokter_id": r[0],
            "nama_dokter": nama
        })

    return jsonify(results)

# ==========================================================
# AUTO CHARGE RAWAT INAP
# ==========================================================
@pendaftaran_rawat_inap_api.route("/auto_charge", methods=["GET"])
def get_auto_charge():

    ruangan_id = request.args.get("ruangan_id")
    cara_bayar_id = request.args.get("cara_bayar_id")

    if not ruangan_id or not cara_bayar_id:
        return jsonify([])

    conn = get_db()
    cur = conn.cursor()

    try:

        # ======================================================
        # AMBIL KELAS PELAYANAN DARI RUANGAN
        # ======================================================
        cur.execute("""
            SELECT kelas_pelayanan_id
            FROM ruangan_mst
            WHERE ruangan_id = %s
            AND status = TRUE
        """, (ruangan_id,))

        row = cur.fetchone()

        if not row:
            return jsonify([])

        kelas_pelayanan_id = row[0]

        # ======================================================
        # AMBIL TINDAKAN AUTO CHARGE
        # ======================================================
        cur.execute("""
            SELECT
                t.tindakan_id,
                t.tindakan_nama

            FROM tindakan_mst t

            JOIN tindakan_ruangan_map m
                ON m.tindakan_id = t.tindakan_id

            WHERE t.auto_charge = TRUE
            AND t.status = TRUE
            AND m.status = TRUE
            AND m.ruangan_id = %s
        """, (ruangan_id,))

        tindakan_list = cur.fetchall()

        hasil = []

        # ======================================================
        # LOOP TINDAKAN
        # ======================================================
        for tindakan_id, tindakan_nama in tindakan_list:

            cur.execute("""
                SELECT
                    tarif_tindakan_id,
                    tarif_total

                FROM tarif_tindakan_mst

                WHERE tindakan_id = %s
                AND kelas_pelayanan_id = %s
                AND cara_bayar_id = %s
                AND status = TRUE

                LIMIT 1
            """, (
                tindakan_id,
                kelas_pelayanan_id,
                cara_bayar_id
            ))

            tarif = cur.fetchone()

            if not tarif:
                continue

            tarif_tindakan_id = tarif[0]
            harga = tarif[1]

            # ==============================================
            # KOMPONEN TARIF
            # ==============================================
            cur.execute("""
                SELECT
                    komponen_tarif_id,
                    jumlah

                FROM tarif_tindakan_komponen

                WHERE tarif_tindakan_id = %s
            """, (tarif_tindakan_id,))

            komponen_rows = cur.fetchall()

            hasil.append({
                "id": tindakan_id,
                "nama": tindakan_nama,
                "harga": float(harga),

                "kelas_pelayanan_id": kelas_pelayanan_id,
                "tarif_tindakan_id": tarif_tindakan_id,

                "komponen": [
                    {
                        "komponen_tarif_id": k[0],
                        "jumlah": float(k[1])
                    }
                    for k in komponen_rows
                ]
            })

        return jsonify(hasil)

    except Exception as e:

        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

    finally:

        cur.close()
        conn.close()

# ==========================================================
# SIMPAN RAWAT INAP
# ==========================================================
@pendaftaran_rawat_inap_api.route("/save", methods=["POST"])
def save_rawat_inap():

    conn = get_db()
    cur = conn.cursor()

    try:

        data = request.get_json()

        # ======================================================
        # SESSION USER
        # ======================================================
        users_id = session.get("users_id")

        if not users_id:
            return jsonify({
                "success": False,
                "message": "Session login tidak ditemukan"
            }), 401

        # ======================================================
        # VALIDASI
        # ======================================================
        required_fields = [
            "kunjungan_id",
            "pasien_id",
            "ruangan_id",
            "kamar_id",
            "bed_id",
            "dpjp1_id"
        ]

        for field in required_fields:

            if not data.get(field):

                return jsonify({
                    "success": False,
                    "message": f"{field} wajib diisi"
                }), 400

        kunjungan_id = data["kunjungan_id"]
        pasien_id = data["pasien_id"]

        ruangan_id = data["ruangan_id"]
        kamar_id = data["kamar_id"]
        bed_id = data["bed_id"]

        tanggal_inap = data.get("tanggal_inap")
        rencana_pulang = data.get("rencana_pulang")

        kasuspenyakit_id = data.get("kasuspenyakit_id")

        cara_bayar_id = data.get("cara_bayar_id")
        penjamin_id = data.get("penjamin_id")

        dokter_pengirim_id = data.get("dokter_pengirim_id")

        dpjp1_id = data.get("dpjp1_id")
        dpjp2_id = data.get("dpjp2_id")

        sep_id = data.get("sep_id")

        keterangan = data.get("keterangan")

        # ======================================================
        # VALIDASI KUNJUNGAN
        # ======================================================
        cur.execute("""
            SELECT
                kt.kunjungan_id,
                kt.status_antrian,

                rm.kelas_pelayanan_id,
                rm.instalasi_id

            FROM kunjungan_trx kt

            JOIN ruangan_mst rm
                ON rm.ruangan_id = %s

            WHERE kt.kunjungan_id = %s
            AND kt.pasien_id = %s
            LIMIT 1
        """, (
            ruangan_id,
            kunjungan_id,
            pasien_id
        ))

        row = cur.fetchone()

        if not row:
        
            conn.rollback()

            return jsonify({
                "success": False,
                "message": "Kunjungan tidak ditemukan"
            }), 404

        status_antrian = row[1]
        kelas_pelayanan_id = row[2]
        instalasi_id = row[3]

        if status_antrian != "MENUNGGU ADMISI":

            conn.rollback()

            return jsonify({
                "success": False,
                "message": "Status kunjungan bukan MENUNGGU ADMISI"
            }), 400

        # ======================================================
        # VALIDASI BED
        # ======================================================
        cur.execute("""
            SELECT
                bed_id,
                status_bed
            FROM bed_mst
            WHERE bed_id = %s
            AND kamar_id = %s
            AND is_active = TRUE
            LIMIT 1
        """, (
            bed_id,
            kamar_id
        ))

        bed_row = cur.fetchone()

        if not bed_row:

            conn.rollback()

            return jsonify({
                "success": False,
                "message": "Bed tidak ditemukan"
            }), 404

        if bed_row[1] != "TERSEDIA":

            conn.rollback()

            return jsonify({
                "success": False,
                "message": "Bed sudah terisi"
            }), 400

        # ======================================================
        # INSERT KUNJUNGAN INAP
        # ======================================================
        cur.execute("""
            INSERT INTO kunjungan_inap_trx (

                pasien_id,
                kunjungan_id,

                sep_id,

                kelas_pelayanan_id,
                ruangan_id,

                tanggal_inap,
                rencana_pulang,

                kasuspenyakit_id,

                cara_bayar_id,
                penjamin_id,

                dokter_pengirim_id,
                dpjp1_id,
                dpjp2_id,

                keterangan,

                users_id

            )
            VALUES (
                %s,%s,
                %s,
                %s,%s,
                %s,%s,
                %s,
                %s,%s,
                %s,%s,%s,
                %s,
                %s
            )
            RETURNING kunjungan_inap_id
        """, (

            pasien_id,
            kunjungan_id,

            sep_id,

            kelas_pelayanan_id,
            ruangan_id,

            tanggal_inap,
            rencana_pulang,

            kasuspenyakit_id,

            cara_bayar_id,
            penjamin_id,

            dokter_pengirim_id,
            dpjp1_id,
            dpjp2_id,

            keterangan,

            users_id
        ))

        kunjungan_inap_id = cur.fetchone()[0]

        # ======================================================
        # INSERT HISTORI KAMAR
        # ======================================================
        cur.execute("""
            INSERT INTO kunjungan_inap_kamar_trx (

                kunjungan_inap_id,

                pasien_id,
                kunjungan_id,

                kelas_pelayanan_id,
                ruangan_id,
                kamar_id,
                bed_id,

                tanggal_masuk,

                keterangan,

                users_id

            )
            VALUES (
                %s,
                %s,%s,
                %s,%s,%s,%s,
                %s,
                %s,
                %s
            )
            RETURNING kunjungan_kamar_id
        """, (

            kunjungan_inap_id,

            pasien_id,
            kunjungan_id,

            kelas_pelayanan_id,
            ruangan_id,
            kamar_id,
            bed_id,

            tanggal_inap,

            keterangan,

            users_id
        ))

        kunjungan_kamar_id = cur.fetchone()[0]

        # ======================================================
        # UPDATE HEADER RAWAT INAP
        # ======================================================
        cur.execute("""
            UPDATE kunjungan_inap_trx
            SET kunjungan_kamar_id = %s
            WHERE kunjungan_inap_id = %s
        """, (
            kunjungan_kamar_id,
            kunjungan_inap_id
        ))

        # ======================================================
        # UPDATE STATUS BED
        # ======================================================
        cur.execute("""
            UPDATE bed_mst
            SET
                status_bed = 'TERISI',
                updated_at = NOW()
            WHERE bed_id = %s
        """, (bed_id,))

        # ======================================================
        # UPDATE KUNJUNGAN
        # ======================================================
        cur.execute("""
            UPDATE kunjungan_trx
            SET
                status_antrian = 'SEDANG DIRAWAT INAP',
                kunjungan_inap_id = %s
            WHERE kunjungan_id = %s
        """, (
            kunjungan_inap_id,
            kunjungan_id
        ))

        # ======================================================
        # AUTO CHARGE
        # ======================================================
        cur.execute("""
            SELECT
                t.tindakan_id,
                t.tindakan_nama

            FROM tindakan_mst t

            JOIN tindakan_ruangan_map m
                ON m.tindakan_id = t.tindakan_id

            WHERE t.auto_charge = TRUE
            AND t.status = TRUE
            AND m.status = TRUE
            AND m.ruangan_id = %s
        """, (ruangan_id,))

        tindakan_list = cur.fetchall()

        # ======================================================
        # LOOP AUTO CHARGE
        # ======================================================
        for tindakan_id, tindakan_nama in tindakan_list:
        
            # ==================================================
            # TARIF
            # ==================================================
            cur.execute("""
                SELECT
                    tarif_tindakan_id,
                    tarif_total

                FROM tarif_tindakan_mst

                WHERE tindakan_id = %s
                AND kelas_pelayanan_id = %s
                AND cara_bayar_id = %s
                AND status = TRUE

                LIMIT 1
            """, (
                tindakan_id,
                kelas_pelayanan_id,
                cara_bayar_id
            ))

            tarif_row = cur.fetchone()

            if not tarif_row:
                continue
            
            tarif_tindakan_id = tarif_row[0]
            harga = tarif_row[1]

            # ==================================================
            # INSERT HEADER BILLING
            # ==================================================
            cur.execute("""
                INSERT INTO kunjungan_detail (
            
                    kunjungan_id,
                    tindakan_id,
            
                    ruangan_id,
                    instalasi_id,
            
                    dokter_id,
            
                    users_id,
            
                    cara_bayar_id,
                    penjamin_id,
            
                    kelas_pelayanan_id,
            
                    harga,
            
                    tanggal_tindakan,
            
                    kunjungan_inap_id
            
                )
                VALUES (
                    %s,%s,
                    %s,%s,
                    %s,
                    %s,
                    %s,%s,
                    %s,
                    %s,
                    NOW(),
                    %s
                )
                RETURNING kunjungan_detail_id
            """, (
            
                kunjungan_id,
                tindakan_id,
            
                ruangan_id,
                instalasi_id,
            
                dpjp1_id,
            
                users_id,
            
                cara_bayar_id,
                penjamin_id,
            
                kelas_pelayanan_id,
            
                harga,
            
                kunjungan_inap_id
            ))
            
            kunjungan_detail_id = cur.fetchone()[0]

            # ==================================================
            # KOMPONEN TARIF
            # ==================================================
            cur.execute("""
                SELECT
                    komponen_tarif_id,
                    jumlah

                FROM tarif_tindakan_komponen

                WHERE tarif_tindakan_id = %s
            """, (tarif_tindakan_id,))

            komponen_rows = cur.fetchall()

            # ==================================================
            # INSERT DETAIL KOMPONEN
            # ==================================================
            for komponen_tarif_id, jumlah in komponen_rows:
            
                cur.execute("""
                    INSERT INTO kunjungan_detail_komponen (

                        kunjungan_detail_id,

                        tarif_detail_id,

                        komponen_tarif_id,

                        dokter_id,

                        harga,
                        jumlah,
                        subtotal,

                        created_at

                    )
                    VALUES (
                        %s,
                        %s,
                        %s,
                        %s,
                        %s,
                        %s,
                        %s,
                        NOW()
                    )
                """, (
                
                    kunjungan_detail_id,

                    tarif_tindakan_id,

                    komponen_tarif_id,

                    dpjp1_id,

                    jumlah,
                    1,
                    jumlah
                ))

            # ==============================================
            # INSERT JURNAL PIUTANG
            # ==============================================
            try:
            
                from routes.api.akuntansi.jurnal_piutang import (
                    insert_jurnal_trx,
                    get_jurnal_tindakan_ruangan_map,
                    insert_jurnal_detail,
                    update_jurnal_status
                )
            
                # ==========================================
                # INSERT HEADER
                # ==========================================
                jurnal_trx_id = insert_jurnal_trx(
                    jurnal_jenis_kode="PIUTANG",
                    source_table="kunjungan_detail",
                    source_id=kunjungan_detail_id,
                    tanggal_jurnal=tanggal_inap,
                    created_by=str(users_id)
                )
            
                # ==========================================
                # MAPPING COA
                # ==========================================
                mapping = get_jurnal_tindakan_ruangan_map(
                    tindakan_id=tindakan_id,
                    ruangan_id=ruangan_id,
                    jurnal_jenis_kode="PIUTANG"
                )
            
                # ==========================================
                # ADA MAPPING
                # ==========================================
                if mapping:
                
                    insert_jurnal_detail(
                        jurnal_trx_id=jurnal_trx_id,
                        nilai=float(harga),
                        created_by=str(users_id),
                        coa_debit_id=mapping["coa_debit_id"],
                        coa_kredit_id=mapping["coa_kredit_id"]
                    )
            
                    update_jurnal_status(
                        jurnal_trx_id,
                        status="DRAFT_COMPLETE"
                    )
            
                # ==========================================
                # TIDAK ADA MAPPING
                # ==========================================
                else:
                
                    insert_jurnal_detail(
                        jurnal_trx_id=jurnal_trx_id,
                        nilai=float(harga),
                        created_by=str(users_id),
                        coa_debit_id=None,
                        coa_kredit_id=None
                    )
                
                    update_jurnal_status(
                        jurnal_trx_id,
                        status="DRAFT_INCOMPLETE",
                        error_message="MAPPING_TINDAKAN_RUANGAN_NOT_FOUND"
                    )
            
            except Exception as jurnal_error:
            
                print("❌ ERROR INSERT JURNAL:", jurnal_error)

        # ======================================================
        # COMMIT
        # ======================================================
        conn.commit()

        return jsonify({
            "success": True,
            "message": "Rawat inap berhasil disimpan",
            "kunjungan_inap_id": kunjungan_inap_id
        })

    except Exception as e:

        conn.rollback()

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:

        cur.close()
        conn.close()