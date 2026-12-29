from flask import Blueprint, jsonify, session, request
import psycopg2
from config import Config

pengajuan_jasa_dokter_api = Blueprint(
    "pengajuan_jasa_dokter_api",
    __name__,
    url_prefix="/api/hrd/pengajuan-jasa-dokter"
)


def get_db():
    return psycopg2.connect(
        host=Config.DB_HOST,
        port=Config.DB_PORT,
        dbname=Config.DB_NAME,
        user=Config.DB_USER,
        password=Config.DB_PASS
    )

def rows_to_dict(cur):
    columns = [desc[0] for desc in cur.description]
    return [
        dict(zip(columns, row))
        for row in cur.fetchall()
    ]

# ==========================================
# API AMBIL MASTER PERIODE JASA DOKTER
# ==========================================
@pengajuan_jasa_dokter_api.route("/periode", methods=["GET"])
def get_periode_jasa_dokter():

    # Pastikan user sudah login
    if "users_id" not in session:
        return jsonify({
            "success": False,
            "message": "Sesi login tidak ditemukan"
        }), 401

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                hr_periode_jasa_dokter_id,
                nama_periode,
                tanggal_mulai,
                tanggal_selesai
            FROM public.hr_periode_jasa_dokter_mst
            ORDER BY tanggal_mulai DESC
        """)

        rows = cur.fetchall()

        data = []

        for row in rows:
            data.append({
                "hr_periode_jasa_dokter_id": row[0],
                "nama_periode": row[1],
                "tanggal_mulai": row[2].strftime("%Y-%m-%d") if row[2] else None,
                "tanggal_selesai": row[3].strftime("%Y-%m-%d") if row[3] else None
            })

        return jsonify({
            "success": True,
            "data": data
        }), 200

    except Exception as e:
        print("Error API periode jasa dokter:", e)

        return jsonify({
            "success": False,
            "message": "Gagal mengambil master periode jasa dokter"
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()


# ==========================================
# API DROPDOWN PENGAJUAN JASA DOKTER
# ==========================================
@pengajuan_jasa_dokter_api.route("/dropdown", methods=["GET"])
def get_dropdown_pengajuan_jasa_dokter():

    if "users_id" not in session:
        return jsonify({
            "success": False,
            "message": "Sesi login tidak ditemukan"
        }), 401

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # Jenis jasa: hanya komponen yang ditandai jasa dokter
        cur.execute("""
            SELECT
                komponen_tarif_id,
                nama_komponen
            FROM public.komponen_tarif_mst
            WHERE is_jasa_dokter = TRUE
              AND status = TRUE
            ORDER BY nama_komponen
        """)
        jenis_jasa = rows_to_dict(cur)

        # Cara bayar aktif
        cur.execute("""
            SELECT
                cara_bayar_id,
                cara_bayar_nama
            FROM public.cara_bayar_mst
            WHERE status = TRUE
            ORDER BY cara_bayar_nama
        """)
        cara_bayar = rows_to_dict(cur)

        # Penjamin aktif
        cur.execute("""
            SELECT
                penjamin_id,
                penjamin_nama,
                cara_bayar_id
            FROM public.penjamin_mst
            WHERE status = TRUE
            ORDER BY penjamin_nama
        """)
        penjamin = rows_to_dict(cur)

        # Instalasi aktif
        cur.execute("""
            SELECT
                instalasi_id,
                instalasi_kode,
                instalasi_nama
            FROM public.instalasi_mst
            WHERE status = TRUE
            ORDER BY instalasi_nama
        """)
        instalasi = rows_to_dict(cur)

        return jsonify({
            "success": True,
            "data": {
                "jenis_jasa": jenis_jasa,
                "cara_bayar": cara_bayar,
                "penjamin": penjamin,
                "instalasi": instalasi
            }
        }), 200

    except Exception as e:
        print("Error API dropdown pengajuan jasa dokter:", e)

        return jsonify({
            "success": False,
            "message": "Gagal mengambil data dropdown pengajuan jasa dokter"
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()

# ==========================================
# API PENCARIAN DOKTER
# ==========================================
@pengajuan_jasa_dokter_api.route("/dokter", methods=["GET"])
def cari_dokter_jasa_dokter():

    if "users_id" not in session:
        return jsonify({
            "success": False,
            "message": "Sesi login tidak ditemukan"
        }), 401

    q = request.args.get("q", "").strip()

    if not q:
        return jsonify({
            "success": True,
            "data": []
        }), 200

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                dokter_id,
                nama_dokter,
                gelar_depan,
                gelar_belakang,
                nik
            FROM public.dokter_mst
            WHERE status = TRUE
              AND (
                    nama_dokter ILIKE %s
                    OR COALESCE(nik, '') ILIKE %s
                  )
            ORDER BY nama_dokter
            LIMIT 30
        """, (f"%{q}%", f"%{q}%"))

        rows = cur.fetchall()
        data = []

        for row in rows:
            gelar_depan = row[2] or ""
            nama = row[1] or ""
            gelar_belakang = row[3] or ""

            nama_lengkap = " ".join(
                bagian for bagian in [gelar_depan, nama] if bagian
            )

            if gelar_belakang:
                nama_lengkap = f"{nama_lengkap}, {gelar_belakang}"

            data.append({
                "dokter_id": row[0],
                "nama_dokter": nama,
                "gelar_depan": gelar_depan,
                "gelar_belakang": gelar_belakang,
                "nik": row[4],
                "nama_lengkap": nama_lengkap
            })

        return jsonify({
            "success": True,
            "data": data
        }), 200

    except Exception as e:
        print("Error API pencarian dokter:", e)

        return jsonify({
            "success": False,
            "message": "Gagal mencari dokter"
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()

# ==========================================
# API RINCIAN JASA DOKTER BELUM DIAJUKAN
# ==========================================
@pengajuan_jasa_dokter_api.route("/rincian", methods=["GET"])
def get_rincian_pengajuan_jasa_dokter():

    if "users_id" not in session:
        return jsonify({
            "success": False,
            "message": "Sesi login tidak ditemukan"
        }), 401

    # Filter wajib
    tanggal_mulai = request.args.get("tanggal_mulai", "").strip()
    tanggal_akhir = request.args.get("tanggal_akhir", "").strip()
    dokter_id = request.args.get("dokter_id", "").strip()

    # Filter opsional: kosong berarti semua
    jenis_jasa_id = request.args.get("jenis_jasa_id", "").strip()
    penjamin_id = request.args.get("penjamin_id", "").strip()
    instalasi_id = request.args.get("instalasi_id", "").strip()

    if not tanggal_mulai or not tanggal_akhir or not dokter_id:
        return jsonify({
            "success": False,
            "message": "Tanggal mulai, tanggal akhir, dan dokter wajib dipilih"
        }), 400

    try:
        dokter_id = int(dokter_id)

        if jenis_jasa_id:
            jenis_jasa_id = int(jenis_jasa_id)

        if penjamin_id:
            penjamin_id = int(penjamin_id)

        if instalasi_id:
            instalasi_id = int(instalasi_id)

    except ValueError:
        return jsonify({
            "success": False,
            "message": "ID filter harus berupa angka"
        }), 400

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        sql = """
            SELECT
                ROW_NUMBER() OVER (
                    ORDER BY
                        p.tanggal_pembayaran,
                        kd.kunjungan_detail_id,
                        kdk.kunjungan_detail_komponen_id
                ) AS nomor,

                p.tanggal_pembayaran AS tanggal_pembayaran,
                p.no_pembayaran AS no_pembayaran,

                kt.tanggal_kunjungan AS tanggal_pendaftaran,
                kt.nomor_kunjungan AS no_pendaftaran,

                cb.cara_bayar_nama AS cara_bayar,
                pj.penjamin_nama AS penjamin,
                im.instalasi_nama AS instalasi,

                ps.no_rm AS no_rekam_medis,
                ps.nama_lengkap AS nama_pasien,

                kd.tanggal_tindakan AS tanggal_tindakan,
                kpm.kelas_pelayanan_nama AS kelas_pelayanan,

                tm.tindakan_nama AS nama_tindakan,
                kom.nama_komponen AS komponen_tarif,

                kd.subtotal AS jumlah_tarif,
                kdk.subtotal AS jumlah_jasa,
                kdk.subtotal AS jumlah_pengajuan,

                kdk.kunjungan_detail_komponen_id,
                kdk.hr_pengajuan_jasa_dokter_id

            FROM public.pembayaran_kunjungan_trx p

            JOIN public.kunjungan_detail kd
                ON kd.pembayaran_kunjungan_id =
                   p.pembayaran_kunjungan_id

            JOIN public.kunjungan_trx kt
                ON kt.kunjungan_id = kd.kunjungan_id

            JOIN public.pasien_mst ps
                ON ps.pasien_id = kt.pasien_id

            LEFT JOIN public.cara_bayar_mst cb
                ON cb.cara_bayar_id = kd.cara_bayar_id

            LEFT JOIN public.penjamin_mst pj
                ON pj.penjamin_id = kd.penjamin_id

            LEFT JOIN public.instalasi_mst im
                ON im.instalasi_id = kd.instalasi_id

            LEFT JOIN public.kelas_pelayanan_mst kpm
                ON kpm.kelas_pelayanan_id = kd.kelas_pelayanan_id

            JOIN public.kunjungan_detail_komponen kdk
                ON kdk.kunjungan_detail_id = kd.kunjungan_detail_id

            JOIN public.komponen_tarif_mst kom
                ON kom.komponen_tarif_id = kdk.komponen_tarif_id
               AND kom.is_jasa_dokter = TRUE

            JOIN public.tindakan_mst tm
                ON tm.tindakan_id = kd.tindakan_id

            WHERE
                p.tanggal_pembayaran >= %s
                AND p.tanggal_pembayaran < (%s::date + INTERVAL '1 day')

                AND kdk.dokter_id = %s

                -- Hanya komponen yang belum pernah diajukan
                AND kdk.hr_pengajuan_jasa_dokter_id IS NULL
        """

        params = [
            tanggal_mulai,
            tanggal_akhir,
            dokter_id
        ]

        # Filter opsional
        if jenis_jasa_id:
            sql += """
                AND kdk.komponen_tarif_id = %s
            """
            params.append(jenis_jasa_id)

        if penjamin_id:
            sql += """
                AND kd.penjamin_id = %s
            """
            params.append(penjamin_id)

        if instalasi_id:
            sql += """
                AND kd.instalasi_id = %s
            """
            params.append(instalasi_id)

        sql += """
            ORDER BY
                p.tanggal_pembayaran,
                kd.kunjungan_detail_id,
                kdk.kunjungan_detail_komponen_id
        """

        cur.execute(sql, tuple(params))
        data = rows_to_dict(cur)

        return jsonify({
            "success": True,
            "data": data,
            "jumlah_data": len(data)
        }), 200

    except Exception as e:
        print("Error API rincian pengajuan jasa dokter:", e)

        return jsonify({
            "success": False,
            "message": "Gagal mengambil rincian jasa dokter"
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()


# =====================================================
# API SIMPAN PENGAJUAN JASA DOKTER
# POST /api/hrd/pengajuan-jasa-dokter/simpan
# =====================================================
@pengajuan_jasa_dokter_api.route("/simpan", methods=["POST"])
def simpan_pengajuan_jasa_dokter():

    if "users_id" not in session:
        return jsonify({
            "success": False,
            "message": "Sesi login tidak ditemukan"
        }), 401

    data = request.get_json(silent=True) or {}

    conn = None
    cur = None

    try:
        # -------------------------------------------------
        # 1. Ambil dan validasi data header
        # -------------------------------------------------
        periode_id = int(data.get("hr_periode_jasa_dokter_id") or 0)
        dokter_id = int(data.get("dokter_id") or 0)

        if periode_id <= 0 or dokter_id <= 0:
            return jsonify({
                "success": False,
                "message": "Periode dan dokter wajib dipilih"
            }), 400

        rincian = data.get("rincian") or []

        if not isinstance(rincian, list) or not rincian:
            return jsonify({
                "success": False,
                "message": "Tidak ada rincian jasa dokter yang akan disimpan"
            }), 400

        # Nilai total yang dikirim dari perhitungan JS
        total_tarif = float(data.get("total_tarif") or 0)
        total_jasa = float(data.get("total_jasa") or 0)
        adjustment_fee = float(data.get("adjustment_fee") or 0)
        total_pajak = float(data.get("total_pajak") or 0)
        total_pengajuan = float(data.get("total_pengajuan") or 0)

        if any(
            nilai < 0
            for nilai in [
                total_tarif,
                total_jasa,
                adjustment_fee,
                total_pajak,
                total_pengajuan
            ]
        ):
            return jsonify({
                "success": False,
                "message": "Nilai pengajuan tidak boleh negatif"
            }), 400

        conn = get_db()
        conn.autocommit = False
        cur = conn.cursor()

        # -------------------------------------------------
        # 2. Validasi periode dan dokter
        # -------------------------------------------------
        cur.execute("""
            SELECT 1
            FROM public.hr_periode_jasa_dokter_mst
            WHERE hr_periode_jasa_dokter_id = %s
        """, (periode_id,))

        if not cur.fetchone():
            raise ValueError("Periode jasa dokter tidak ditemukan")

        cur.execute("""
            SELECT 1
            FROM public.dokter_mst
            WHERE dokter_id = %s
              AND status = TRUE
        """, (dokter_id,))

        if not cur.fetchone():
            raise ValueError("Dokter tidak ditemukan atau tidak aktif")

        # -------------------------------------------------
        # 3. Buat nomor pengajuan
        # -------------------------------------------------
        cur.execute("""
            SELECT public.fn_no_pengajuan_jasa_dokter()
        """)
        no_pengajuan = cur.fetchone()[0]

        # -------------------------------------------------
        # 4. Simpan header pengajuan
        # -------------------------------------------------
        cur.execute("""
            INSERT INTO public.hr_pengajuan_jasa_dokter_trx (
                no_pengajuan,
                tanggal_pengajuan,
                hr_periode_jasa_dokter_id,
                dokter_id,
                total_tarif,
                total_jasa,
                adjustment_fee,
                total_pajak,
                total_pengajuan,
                users_id
            )
            VALUES (
                %s,
                COALESCE(%s::timestamp, CURRENT_TIMESTAMP),
                %s, %s, %s, %s, %s, %s, %s, %s
            )
            RETURNING hr_pengajuan_jasa_dokter_id
        """, (
            no_pengajuan,
            data.get("tanggal_pengajuan"),
            periode_id,
            dokter_id,
            total_tarif,
            total_jasa,
            adjustment_fee,
            total_pajak,
            total_pengajuan,
            session.get("users_id")
        ))

        pengajuan_id = cur.fetchone()[0]

        # -------------------------------------------------
        # 5. Simpan detail dan tandai komponen kunjungan
        # -------------------------------------------------
        komponen_terpilih = set()

        for item in rincian:
            komponen_id = int(
                item.get("kunjungan_detail_komponen_id") or 0
            )

            if komponen_id <= 0:
                raise ValueError(
                    "ID komponen kunjungan tidak valid"
                )

            if komponen_id in komponen_terpilih:
                raise ValueError(
                    "Ada komponen kunjungan yang dikirim lebih dari sekali"
                )

            komponen_terpilih.add(komponen_id)

            # Ambil kembali identitas dan nominal dari database.
            # Pastikan komponen milik dokter yang dipilih dan belum diajukan.
            cur.execute("""
                SELECT
                    kdk.kunjungan_detail_komponen_id,
                    kdk.kunjungan_detail_id,
                    kdk.komponen_tarif_id,
                    kd.ruangan_id,
                    kd.kelas_pelayanan_id,
                    kd.tindakan_id,
                    COALESCE(kd.subtotal, 0) AS jumlah_tarif,
                    COALESCE(kdk.subtotal, 0) AS jumlah_jasa
                FROM public.kunjungan_detail_komponen kdk
                JOIN public.kunjungan_detail kd
                  ON kd.kunjungan_detail_id = kdk.kunjungan_detail_id
                JOIN public.komponen_tarif_mst kom
                  ON kom.komponen_tarif_id = kdk.komponen_tarif_id
                 AND kom.is_jasa_dokter = TRUE
                WHERE kdk.kunjungan_detail_komponen_id = %s
                  AND kdk.dokter_id = %s
                  AND kdk.hr_pengajuan_jasa_dokter_id IS NULL
                FOR UPDATE OF kdk
            """, (komponen_id, dokter_id))

            sumber = cur.fetchone()

            if not sumber:
                raise ValueError(
                    f"Komponen kunjungan ID {komponen_id} "
                    "sudah diajukan atau tidak sesuai dengan dokter"
                )

            (
                komponen_id_db,
                kunjungan_detail_id,
                komponen_tarif_id,
                ruangan_id,
                kelas_pelayanan_id,
                tindakan_id,
                jumlah_tarif_db,
                jumlah_jasa_db
            ) = sumber

            if any(
                nilai is None
                for nilai in [
                    ruangan_id,
                    kelas_pelayanan_id,
                    tindakan_id
                ]
            ):
                raise ValueError(
                    f"Data ruangan, kelas pelayanan, atau tindakan "
                    f"belum lengkap untuk komponen ID {komponen_id}"
                )

            cur.execute("""
                INSERT INTO public.hr_pengajuan_jasa_dokter_detail_trx (
                    hr_pengajuan_jasa_dokter_id,
                    kunjungan_detail_komponen_id,
                    kunjungan_detail_id,
                    komponen_tarif_id,
                    ruangan_id,
                    kelas_pelayanan_id,
                    tindakan_id,
                    jumlah_tarif,
                    jumlah_jasa
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                RETURNING hr_pengajuan_jasa_dokter_detail_id
            """, (
                pengajuan_id,
                komponen_id_db,
                kunjungan_detail_id,
                komponen_tarif_id,
                ruangan_id,
                kelas_pelayanan_id,
                tindakan_id,
                jumlah_tarif_db,
                jumlah_jasa_db
            ))

            detail_id = cur.fetchone()[0]

            cur.execute("""
                UPDATE public.kunjungan_detail_komponen
                SET
                    hr_pengajuan_jasa_dokter_id = %s,
                    hr_pengajuan_jasa_dokter_detail_id = %s
                WHERE kunjungan_detail_komponen_id = %s
                  AND hr_pengajuan_jasa_dokter_id IS NULL
            """, (
                pengajuan_id,
                detail_id,
                komponen_id_db
            ))

            if cur.rowcount != 1:
                raise ValueError(
                    f"Gagal menandai komponen kunjungan ID {komponen_id}"
                )

        conn.commit()

        return jsonify({
            "success": True,
            "message": "Pengajuan jasa dokter berhasil disimpan",
            "data": {
                "hr_pengajuan_jasa_dokter_id": pengajuan_id,
                "no_pengajuan": no_pengajuan,
                "jumlah_detail": len(rincian)
            }
        }), 201

    except ValueError as e:
        if conn:
            conn.rollback()

        return jsonify({
            "success": False,
            "message": str(e)
        }), 400

    except Exception as e:
        if conn:
            conn.rollback()

        print("Error simpan pengajuan jasa dokter:", e)

        return jsonify({
            "success": False,
            "message": "Gagal menyimpan pengajuan jasa dokter"
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()



# =====================================================
# API DAFTAR PENGAJUAN JASA DOKTER
# GET /api/hrd/pengajuan-jasa-dokter/daftar
# =====================================================
@pengajuan_jasa_dokter_api.route("/daftar", methods=["GET"])
def get_daftar_pengajuan_jasa_dokter():

    if "users_id" not in session:
        return jsonify({
            "success": False,
            "message": "Sesi login tidak ditemukan"
        }), 401

    periode_id = request.args.get(
        "hr_periode_jasa_dokter_id", ""
    ).strip()

    if not periode_id:
        return jsonify({
            "success": False,
            "message": "Periode pengajuan wajib dipilih"
        }), 400

    try:
        periode_id = int(periode_id)
        if periode_id <= 0:
            raise ValueError
    except ValueError:
        return jsonify({
            "success": False,
            "message": "ID periode tidak valid"
        }), 400

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                ROW_NUMBER() OVER (
                    ORDER BY
                        h.tanggal_pengajuan DESC,
                        h.hr_pengajuan_jasa_dokter_id DESC
                ) AS nomor,

                h.hr_pengajuan_jasa_dokter_id,
                h.no_pengajuan,
                h.tanggal_pengajuan,

                h.hr_periode_jasa_dokter_id,
                pm.nama_periode,

                h.dokter_id,
                TRIM(
                    CONCAT_WS(
                        ' ',
                        NULLIF(dm.gelar_depan, ''),
                        dm.nama_dokter
                    )
                    ||
                    CASE
                        WHEN NULLIF(dm.gelar_belakang, '') IS NOT NULL
                        THEN ', ' || dm.gelar_belakang
                        ELSE ''
                    END
                ) AS nama_dokter,

                h.kode_objek_pajak_id,

                h.total_tarif,
                h.total_jasa,
                h.adjustment_fee,
                h.total_pajak,
                h.total_pengajuan,

                COUNT(d.hr_pengajuan_jasa_dokter_detail_id)
                    AS jumlah_detail,

                'Sudah Diajukan' AS status

            FROM public.hr_pengajuan_jasa_dokter_trx h

            JOIN public.hr_periode_jasa_dokter_mst pm
              ON pm.hr_periode_jasa_dokter_id =
                 h.hr_periode_jasa_dokter_id

            JOIN public.dokter_mst dm
              ON dm.dokter_id = h.dokter_id

            LEFT JOIN public.hr_pengajuan_jasa_dokter_detail_trx d
              ON d.hr_pengajuan_jasa_dokter_id =
                 h.hr_pengajuan_jasa_dokter_id

            WHERE h.hr_periode_jasa_dokter_id = %s

            GROUP BY
                h.hr_pengajuan_jasa_dokter_id,
                pm.nama_periode,
                dm.dokter_id

            ORDER BY
                h.tanggal_pengajuan DESC,
                h.hr_pengajuan_jasa_dokter_id DESC
        """, (periode_id,))

        data = rows_to_dict(cur)

        for item in data:
            for kolom in (
                "total_tarif",
                "total_jasa",
                "adjustment_fee",
                "total_pajak",
                "total_pengajuan"
            ):
                item[kolom] = float(item.get(kolom) or 0)

            if item.get("tanggal_pengajuan"):
                item["tanggal_pengajuan"] = (
                    item["tanggal_pengajuan"].isoformat()
                )

        return jsonify({
            "success": True,
            "data": data,
            "jumlah_data": len(data)
        }), 200

    except Exception as e:
        print("Error API daftar pengajuan jasa dokter:", e)

        return jsonify({
            "success": False,
            "message": "Gagal mengambil daftar pengajuan jasa dokter"
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()


# =====================================================
# API DETAIL PENGAJUAN JASA DOKTER
# GET /api/hrd/pengajuan-jasa-dokter/detail/<id>
# =====================================================
@pengajuan_jasa_dokter_api.route(
    "/detail/<int:pengajuan_id>",
    methods=["GET"]
)
def get_detail_pengajuan_jasa_dokter(pengajuan_id):

    if "users_id" not in session:
        return jsonify({
            "success": False,
            "message": "Sesi login tidak ditemukan"
        }), 401

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # =========================================
        # 1. AMBIL HEADER PENGAJUAN
        # =========================================
        cur.execute("""
            SELECT
                h.hr_pengajuan_jasa_dokter_id,
                h.no_pengajuan,
                h.tanggal_pengajuan,
                h.hr_periode_jasa_dokter_id,
                pm.nama_periode,
                pm.tanggal_mulai,
                pm.tanggal_selesai,
                h.dokter_id,
                TRIM(
                    CONCAT_WS(
                        ' ',
                        NULLIF(dm.gelar_depan, ''),
                        dm.nama_dokter
                    ) ||
                    CASE
                        WHEN NULLIF(dm.gelar_belakang, '') IS NOT NULL
                        THEN ', ' || dm.gelar_belakang
                        ELSE ''
                    END
                ) AS nama_dokter,
                h.kode_objek_pajak_id,
                h.total_tarif,
                h.total_jasa,
                h.adjustment_fee,
                h.total_pajak,
                h.total_pengajuan,
                h.users_id,
                h.created_at,
                h.updated_at
            FROM public.hr_pengajuan_jasa_dokter_trx h
            JOIN public.hr_periode_jasa_dokter_mst pm
              ON pm.hr_periode_jasa_dokter_id =
                 h.hr_periode_jasa_dokter_id
            JOIN public.dokter_mst dm
              ON dm.dokter_id = h.dokter_id
            WHERE h.hr_pengajuan_jasa_dokter_id = %s
        """, (pengajuan_id,))

        header_rows = rows_to_dict(cur)

        if not header_rows:
            return jsonify({
                "success": False,
                "message": "Data pengajuan tidak ditemukan"
            }), 404

        header = header_rows[0]

        # =========================================
        # 2. AMBIL RINCIAN PENGAJUAN
        # =========================================
        cur.execute("""
            SELECT
                d.hr_pengajuan_jasa_dokter_detail_id,
                d.hr_pengajuan_jasa_dokter_id,
                d.kunjungan_detail_komponen_id,
                d.kunjungan_detail_id,
                d.komponen_tarif_id,
                kom.nama_komponen AS nama_komponen,
                d.ruangan_id,
                rm.ruangan_nama,
                d.kelas_pelayanan_id,
                kpm.kelas_pelayanan_nama,
                d.tindakan_id,
                tm.tindakan_nama,
                d.jumlah_tarif,
                d.jumlah_jasa,
                d.created_at
            FROM public.hr_pengajuan_jasa_dokter_detail_trx d
            LEFT JOIN public.komponen_tarif_mst kom
              ON kom.komponen_tarif_id = d.komponen_tarif_id
            LEFT JOIN public.ruangan_mst rm
              ON rm.ruangan_id = d.ruangan_id
            LEFT JOIN public.kelas_pelayanan_mst kpm
              ON kpm.kelas_pelayanan_id = d.kelas_pelayanan_id
            LEFT JOIN public.tindakan_mst tm
              ON tm.tindakan_id = d.tindakan_id
            WHERE d.hr_pengajuan_jasa_dokter_id = %s
            ORDER BY d.hr_pengajuan_jasa_dokter_detail_id
        """, (pengajuan_id,))

        rincian = rows_to_dict(cur)

        # =========================================
        # 3. FORMAT DATA UNTUK JSON
        # =========================================
        kolom_nominal_header = (
            "total_tarif",
            "total_jasa",
            "adjustment_fee",
            "total_pajak",
            "total_pengajuan"
        )

        for kolom in kolom_nominal_header:
            header[kolom] = float(header.get(kolom) or 0)

        for kolom in ("tanggal_pengajuan", "tanggal_mulai",
                      "tanggal_selesai", "created_at", "updated_at"):
            nilai = header.get(kolom)
            if nilai is not None and hasattr(nilai, "isoformat"):
                header[kolom] = nilai.isoformat()

        for item in rincian:
            for kolom in ("jumlah_tarif", "jumlah_jasa"):
                item[kolom] = float(item.get(kolom) or 0)

            for kolom in ("created_at",):
                nilai = item.get(kolom)
                if nilai is not None and hasattr(nilai, "isoformat"):
                    item[kolom] = nilai.isoformat()

        return jsonify({
            "success": True,
            "message": "Detail pengajuan berhasil diambil",
            "data": {
                "header": header,
                "rincian": rincian,
                "jumlah_detail": len(rincian)
            }
        }), 200

    except Exception as e:
        print("Error API detail pengajuan jasa dokter:", e)

        return jsonify({
            "success": False,
            "message": "Gagal mengambil detail pengajuan jasa dokter"
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()
