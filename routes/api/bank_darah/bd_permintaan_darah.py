
from flask import Blueprint, jsonify, request, session
from extensions.db import get_db
from flask import current_app
from datetime import datetime


bd_permintaan_darah_api = Blueprint(
    "bd_permintaan_darah_api",
    __name__,
    url_prefix="/api/bank-darah/permintaan"
)

# =====================================================
# PENCARIAN PASIEN + DAFTAR KUNJUNGAN AKTIF
# =====================================================


@bd_permintaan_darah_api.route(
    "/pasien/kunjungan/search",
    methods=["GET"]
)
def search_kunjungan_pasien_permintaan_darah():

    if not session.get("users_id"):
        return jsonify({
            "status": "error",
            "message": "Session login sudah berakhir."
        }), 401

    conn = None
    cur = None

    try:
        q = request.args.get("q", "").strip()

        if len(q) < 2:
            return jsonify({
                "status": "success",
                "data": []
            }), 200

        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                k.kunjungan_id,
                k.kunjungan_inap_id,
                k.nomor_kunjungan,
                k.pasien_id,

                p.no_rm,
                p.nama_lengkap,
                p.tanggal_lahir,
                p.jenis_kelamin,
                COALESCE(p.golongan_darah, '') AS golongan_darah,

                CASE
                    WHEN k.kunjungan_inap_id IS NOT NULL
                        THEN ki.ruangan_id
                    ELSE k.ruangan_id
                END AS ruangan_id,

                r.ruangan_nama,
                r.instalasi_id,
                i.instalasi_nama AS jenis_pelayanan,

                k.dokter_id,

                TRIM(
                    CONCAT_WS(
                        ' ',
                        NULLIF(TRIM(d.gelar_depan), ''),
                        NULLIF(TRIM(d.nama_dokter), ''),
                        NULLIF(TRIM(d.gelar_belakang), '')
                    )
                ) AS nama_dokter,

                k.status_antrian

            FROM kunjungan_trx k

            INNER JOIN pasien_mst p
                ON p.pasien_id = k.pasien_id

            LEFT JOIN kunjungan_inap_trx ki
                ON ki.kunjungan_inap_id = k.kunjungan_inap_id

            LEFT JOIN ruangan_mst r
                ON r.ruangan_id = CASE
                    WHEN k.kunjungan_inap_id IS NOT NULL
                        THEN ki.ruangan_id
                    ELSE k.ruangan_id
                END

            LEFT JOIN instalasi_mst i
                ON i.instalasi_id = r.instalasi_id

            LEFT JOIN dokter_mst d
                ON d.dokter_id = k.dokter_id

            WHERE
                COALESCE(
                    UPPER(TRIM(k.status_antrian)),
                    ''
                ) <> 'SUDAH PULANG'

                AND (
                    p.no_rm ILIKE %s
                    OR p.nama_lengkap ILIKE %s
                )

            ORDER BY k.kunjungan_id DESC

            LIMIT 50
        """, (
            f"%{q}%",
            f"%{q}%"
        ))

        rows = cur.fetchall()

        data = []

        for row in rows:
            data.append({
                "kunjungan_id": row[0],
                "kunjungan_inap_id": row[1],
                "nomor_kunjungan": row[2],
                "pasien_id": row[3],

                "no_rm": row[4] or "",
                "nama_pasien": row[5] or "",
                "tanggal_lahir": (
                    row[6].isoformat() if row[6] else ""
                ),
                "jenis_kelamin": row[7] or "",
                "golongan_darah": row[8] or "",

                "ruangan_id": row[9],
                "ruangan_nama": row[10] or "",
                "instalasi_id": row[11],
                "jenis_pelayanan": row[12] or "",

                "dokter_id": row[13],
                "nama_dokter": row[14] or "",

                "status_antrian": row[15] or ""
            })

        return jsonify({
            "status": "success",
            "data": data
        }), 200

    except Exception:
        current_app.logger.exception(
            "ERROR SEARCH KUNJUNGAN PASIEN PERMINTAAN DARAH"
        )

        return jsonify({
            "status": "error",
            "message": "Gagal mencari pasien dan kunjungannya."
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()



@bd_permintaan_darah_api.route(
    "/komponen-kantong",
    methods=["GET"]
)
def get_komponen_kantong_permintaan_darah():

    if not session.get("users_id"):
        return jsonify({
            "status": "error",
            "message": "Session login sudah berakhir."
        }), 401

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # =====================================================
        # AMBIL MASTER KOMPONEN DAN STOK KANTONG
        # KHUSUS RUANGAN BANK DARAH (ID 18)
        # =====================================================

        cur.execute("""
            SELECT
                c.bd_komponen_darah_id,
                c.kode_komponen,
                c.nama_komponen,
                c.nama_lain,

                d.bd_penerimaan_darah_detail_id,
                d.nomor_kantong,
                d.golongan_darah,
                d.rhesus,
                d.volume_ml,
                d.tanggal_koleksi,
                d.tanggal_kedaluwarsa,
                d.hasil_verifikasi,
                d.status_kantong,

                b.bd_batch_kantong_stok_id,
                b.volume_masuk_ml,
                b.volume_sisa_ml,
                b.harga_perolehan,
                b.tanggal_masuk,
                b.ruangan_id

            FROM bd_komponen_darah_mst c

            LEFT JOIN bd_penerimaan_darah_detail d
                ON d.bd_komponen_darah_id = c.bd_komponen_darah_id

            LEFT JOIN bd_batch_kantong_stok b
                ON b.bd_penerimaan_darah_detail_id =
                   d.bd_penerimaan_darah_detail_id
                AND b.ruangan_id = 18
                AND b.volume_masuk_ml > 0
                AND b.volume_sisa_ml = b.volume_masuk_ml

            WHERE c.status = TRUE

            ORDER BY
                c.nama_komponen ASC,
                b.tanggal_masuk ASC,
                d.tanggal_kedaluwarsa ASC,
                d.nomor_kantong ASC
        """)

        rows = cur.fetchall()

        # =====================================================
        # BENTUK DATA KOMPONEN DAN DAFTAR KANTONG
        # =====================================================

        komponen_map = {}

        for row in rows:

            komponen_id = row[0]

            if komponen_id not in komponen_map:
                komponen_map[komponen_id] = {
                    "bd_komponen_darah_id": komponen_id,
                    "kode_komponen": row[1] or "",
                    "nama_komponen": row[2] or "",
                    "nama_lain": row[3] or "",
                    "jumlah_kantong": 0,
                    "total_volume_ml": 0,
                    "tersedia": False,
                    "daftar_kantong": []
                }

            # Tidak ada detail kantong atau stok ruangan 18
            if row[4] is None or row[13] is None:
                continue

            hasil_verifikasi = row[11]
            status_kantong = row[12]

            volume_masuk = float(row[14] or 0)
            volume_sisa = float(row[15] or 0)

            # =================================================
            # VALIDASI KANTONG YANG BOLEH DIGUNAKAN
            # =================================================

            if hasil_verifikasi != "SESUAI":
                continue

            if status_kantong != "TERSEDIA":
                continue

            if volume_masuk <= 0:
                continue

            # Kantong harus masih utuh, belum pernah digunakan
            if volume_sisa != volume_masuk:
                continue

            tanggal_kedaluwarsa = row[10]

            if (
                tanggal_kedaluwarsa is None
                or tanggal_kedaluwarsa < datetime.now().date()
            ):
                continue

            kantong = {
                "bd_penerimaan_darah_detail_id": row[4],
                "nomor_kantong": row[5] or "",
                "golongan_darah": row[6] or "",
                "rhesus": row[7] or "",
                "volume_ml": float(row[8] or 0),
                "volume_sisa_ml": volume_sisa,
                "tanggal_koleksi": (
                    row[9].isoformat() if row[9] else None
                ),
                "tanggal_kedaluwarsa": (
                    tanggal_kedaluwarsa.isoformat()
                ),
                "hasil_verifikasi": hasil_verifikasi,
                "status_kantong": status_kantong,
                "bd_batch_kantong_stok_id": row[13],
                "volume_masuk_ml": volume_masuk,
                "harga_perolehan": float(row[16] or 0),
                "tanggal_masuk": (
                    row[17].isoformat() if row[17] else None
                ),
                "ruangan_id": row[18]
            }

            komponen_map[komponen_id]["daftar_kantong"].append(
                kantong
            )

            komponen_map[komponen_id]["jumlah_kantong"] += 1

            komponen_map[komponen_id]["total_volume_ml"] += (
                volume_sisa
            )

            komponen_map[komponen_id]["tersedia"] = True

        # =====================================================
        # RESPONSE
        # =====================================================

        data = list(komponen_map.values())

        return jsonify({
            "status": "success",
            "message": "Data komponen dan stok kantong berhasil diambil.",
            "data": data
        }), 200

    except Exception:
        current_app.logger.exception(
            "ERROR GET KOMPONEN DAN STOK KANTONG BANK DARAH"
        )

        return jsonify({
            "status": "error",
            "message": "Gagal mengambil data komponen dan stok kantong darah."
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()


# =====================================================
# SIMPAN PENGAJUAN PERMINTAAN DARAH
# =====================================================


@bd_permintaan_darah_api.route(
    "/simpan",
    methods=["POST"]
)
def simpan_permintaan_darah():

    users_id = session.get("users_id")

    if not users_id:
        return jsonify({
            "status": "error",
            "message": "Session login sudah berakhir."
        }), 401

    conn = None
    cur = None

    try:
        data = request.get_json(silent=True) or {}

        # =================================================
        # VALIDASI DATA UTAMA
        # =================================================

        kunjungan_id = data.get("kunjungan_id")

        if not kunjungan_id:
            return jsonify({
                "status": "error",
                "message": "Kunjungan pasien harus dipilih."
            }), 400

        try:
            kunjungan_id = int(kunjungan_id)
        except (TypeError, ValueError):
            return jsonify({
                "status": "error",
                "message": "ID kunjungan tidak valid."
            }), 400

        daftar_detail = data.get("detail", [])

        if not isinstance(daftar_detail, list) or not daftar_detail:
            return jsonify({
                "status": "error",
                "message": "Minimal satu komponen darah harus dipilih."
            }), 400

        indikasi_transfusi = str(
            data.get("indikasi_transfusi") or ""
        ).strip()

        if not indikasi_transfusi:
            return jsonify({
                "status": "error",
                "message": "Indikasi transfusi harus diisi."
            }), 400

        # =================================================
        # VALIDASI DETAIL KOMPONEN
        # =================================================

        detail_valid = []
        komponen_terpilih = set()

        for item in daftar_detail:

            if not isinstance(item, dict):
                return jsonify({
                    "status": "error",
                    "message": "Format detail komponen tidak valid."
                }), 400

            try:
                komponen_id = int(item.get("bd_komponen_darah_id"))
                jumlah = int(item.get("jumlah"))
            except (TypeError, ValueError):
                return jsonify({
                    "status": "error",
                    "message": "Komponen atau jumlah kantong tidak valid."
                }), 400

            if komponen_id <= 0 or jumlah < 1:
                return jsonify({
                    "status": "error",
                    "message": "Jumlah kantong minimal 1."
                }), 400

            if komponen_id in komponen_terpilih:
                return jsonify({
                    "status": "error",
                    "message": "Komponen darah tidak boleh dipilih dua kali."
                }), 400

            komponen_terpilih.add(komponen_id)

            detail_valid.append({
                "bd_komponen_darah_id": komponen_id,
                "jumlah_kantong": jumlah
            })

        # =================================================
        # DATA KLINIS
        # =================================================

        def nilai_numerik(value):
            if value in (None, ""):
                return None

            return float(value)

        hb = nilai_numerik(data.get("hemoglobin"))
        ht = nilai_numerik(data.get("hematokrit"))
        trombosit = nilai_numerik(data.get("trombosit"))

        diagnosis = str(
            data.get("diagnosis") or ""
        ).strip() or None

        catatan = str(
            data.get("catatan_tambahan") or ""
        ).strip() or None

        prioritas = str(
            data.get("prioritas") or "BIASA"
        ).strip().upper()

        if prioritas not in ("BIASA", "SEGERA", "CITO"):
            return jsonify({
                "status": "error",
                "message": "Prioritas permintaan tidak valid."
            }), 400

        target_waktu = data.get("target_waktu") or None

        if target_waktu:
            target_waktu = datetime.fromisoformat(
                target_waktu.replace("Z", "+00:00")
            )

        # =================================================
        # KONEKSI DATABASE
        # =================================================

        conn = get_db()
        cur = conn.cursor()

        # =================================================
        # VALIDASI KUNJUNGAN DAN AMBIL IDENTITAS PASIEN
        # =================================================

        cur.execute("""
            SELECT
                k.pasien_id,
                k.kunjungan_id,
                k.kunjungan_inap_id,

                CASE
                    WHEN k.kunjungan_inap_id IS NOT NULL
                        THEN ki.ruangan_id
                    ELSE k.ruangan_id
                END AS ruangan_id,

                k.dokter_id

            FROM kunjungan_trx k

            LEFT JOIN kunjungan_inap_trx ki
                ON ki.kunjungan_inap_id = k.kunjungan_inap_id

            WHERE k.kunjungan_id = %s

              AND COALESCE(
                    UPPER(TRIM(k.status_antrian)),
                    ''
                  ) <> 'SUDAH PULANG'

            LIMIT 1
        """, (kunjungan_id,))

        kunjungan = cur.fetchone()

        if not kunjungan:
            conn.rollback()

            return jsonify({
                "status": "error",
                "message": "Kunjungan pasien tidak ditemukan atau sudah selesai."
            }), 404

        pasien_id = kunjungan[0]
        kunjungan_inap_id = kunjungan[2]
        ruangan_id = kunjungan[3]
        dokter_id = kunjungan[4]

        if not ruangan_id:
            conn.rollback()

            return jsonify({
                "status": "error",
                "message": "Ruangan asal pasien tidak ditemukan."
            }), 400

        # =================================================
        # VALIDASI MASTER KOMPONEN
        # =================================================

        cur.execute("""
            SELECT COUNT(*)
            FROM bd_komponen_darah_mst
            WHERE status = TRUE
              AND bd_komponen_darah_id = ANY(%s)
        """, (
            list(komponen_terpilih),
        ))

        jumlah_komponen_valid = cur.fetchone()[0]

        if jumlah_komponen_valid != len(komponen_terpilih):
            conn.rollback()

            return jsonify({
                "status": "error",
                "message": "Ada komponen darah yang tidak valid atau tidak aktif."
            }), 400

        # =================================================
        # SIMPAN HEADER PERMINTAAN
        # NOMOR OTOMATIS DARI TRIGGER POSTGRESQL
        # =================================================

        cur.execute("""
            INSERT INTO bd_permintaan_ruangan_trx (
                tanggal_permintaan,

                pasien_id,
                kunjungan_id,
                kunjungan_inap_id,
                ruangan_id,
                dokter_id,

                hemoglobin,
                hematokrit,
                trombosit,
                diagnosis,

                indikasi_transfusi,
                catatan_tambahan,

                prioritas,
                target_waktu_dibutuhkan,

                status_permintaan,
                tanggal_dikirim,

                users_id,
                users_id_pengirim
            )
            VALUES (
                CURRENT_TIMESTAMP,

                %s, %s, %s, %s, %s,

                %s, %s, %s, %s,

                %s, %s,

                %s, %s,

                'DIAJUKAN',
                CURRENT_TIMESTAMP,

                %s, %s
            )
            RETURNING
                bd_permintaan_ruangan_id,
                nomor_permintaan
        """, (
            pasien_id,
            kunjungan_id,
            kunjungan_inap_id,
            ruangan_id,
            dokter_id,

            hb,
            ht,
            trombosit,
            diagnosis,

            indikasi_transfusi,
            catatan,

            prioritas,
            target_waktu,

            users_id,
            users_id
        ))

        permintaan = cur.fetchone()

        permintaan_id = permintaan[0]
        nomor_permintaan = permintaan[1]

        # =================================================
        # SIMPAN DETAIL KOMPONEN
        # =================================================

        for item in detail_valid:

            cur.execute("""
                INSERT INTO bd_permintaan_ruangan_detail_trx (
                    bd_permintaan_ruangan_id,
                    bd_komponen_darah_id,
                    jumlah_kantong
                )
                VALUES (%s, %s, %s)
            """, (
                permintaan_id,
                item["bd_komponen_darah_id"],
                item["jumlah_kantong"]
            ))

        # =================================================
        # COMMIT
        # =================================================

        conn.commit()

        return jsonify({
            "status": "success",
            "message": "Permintaan darah berhasil diajukan.",
            "data": {
                "bd_permintaan_ruangan_id": permintaan_id,
                "nomor_permintaan": nomor_permintaan,
                "status_permintaan": "DIAJUKAN"
            }
        }), 201

    except (TypeError, ValueError) as error:

        if conn:
            conn.rollback()

        current_app.logger.warning(
            "VALIDASI SIMPAN PERMINTAAN DARAH: %s",
            str(error)
        )

        return jsonify({
            "status": "error",
            "message": "Format data permintaan darah tidak valid."
        }), 400

    except Exception:

        if conn:
            conn.rollback()

        current_app.logger.exception(
            "ERROR SIMPAN PERMINTAAN DARAH"
        )

        return jsonify({
            "status": "error",
            "message": "Gagal menyimpan pengajuan permintaan darah."
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()

# =====================================================
# GET DAFTAR PERMINTAAN DARAH
# =====================================================


@bd_permintaan_darah_api.route(
    "/list",
    methods=["GET"]
)
def get_daftar_permintaan_darah():

    if not session.get("users_id"):
        return jsonify({
            "status": "error",
            "message": "Session login sudah berakhir."
        }), 401

    conn = None
    cur = None

    try:
        tanggal_mulai = request.args.get("tanggal_mulai")
        tanggal_akhir = request.args.get("tanggal_akhir")
        status = request.args.get("status", "").strip().upper()
        keyword = request.args.get("q", "").strip()

        conn = get_db()
        cur = conn.cursor()

        kondisi = []
        params = []

        if tanggal_mulai:
            kondisi.append("p.tanggal_permintaan::date >= %s")
            params.append(tanggal_mulai)

        if tanggal_akhir:
            kondisi.append("p.tanggal_permintaan::date <= %s")
            params.append(tanggal_akhir)

        if status:
            kondisi.append("UPPER(p.status_permintaan) = %s")
            params.append(status)

        if keyword:
            kondisi.append("""
                (
                    p.nomor_permintaan ILIKE %s
                    OR ps.no_rm ILIKE %s
                    OR ps.nama_lengkap ILIKE %s
                )
            """)
            params.extend([
                f"%{keyword}%",
                f"%{keyword}%",
                f"%{keyword}%"
            ])

        where_sql = (
            "WHERE " + " AND ".join(kondisi)
            if kondisi else ""
        )

        cur.execute(f"""
            SELECT
                p.bd_permintaan_ruangan_id,
                p.nomor_permintaan,
                p.tanggal_permintaan,

                ps.no_rm,
                ps.nama_lengkap,

                r.ruangan_nama,
                i.instalasi_nama,

                CASE
                    WHEN u.pegawai_id IS NULL THEN u.username
                    ELSE COALESCE(pg.nama_lengkap, u.username)
                END AS pegawai_pengaju,

                COALESCE(
                    STRING_AGG(
                        DISTINCT c.nama_komponen,
                        ', ' ORDER BY c.nama_komponen
                    ),
                    '-'
                ) AS komponen_darah,

                COALESCE(
                    SUM(d.jumlah_kantong),
                    0
                ) AS jumlah_kantong,

                p.prioritas,
                p.status_permintaan

            FROM bd_permintaan_ruangan_trx p

            INNER JOIN pasien_mst ps
                ON ps.pasien_id = p.pasien_id

            LEFT JOIN ruangan_mst r
                ON r.ruangan_id = p.ruangan_id

            LEFT JOIN instalasi_mst i
                ON i.instalasi_id = r.instalasi_id

            LEFT JOIN users_mst u
                ON u.users_id = p.users_id

            LEFT JOIN pegawai_mst pg
                ON pg.pegawai_id = u.pegawai_id

            LEFT JOIN bd_permintaan_ruangan_detail_trx d
                ON d.bd_permintaan_ruangan_id =
                   p.bd_permintaan_ruangan_id

            LEFT JOIN bd_komponen_darah_mst c
                ON c.bd_komponen_darah_id =
                   d.bd_komponen_darah_id

            {where_sql}

            GROUP BY
                p.bd_permintaan_ruangan_id,
                p.nomor_permintaan,
                p.tanggal_permintaan,
                ps.no_rm,
                ps.nama_lengkap,
                r.ruangan_nama,
                i.instalasi_nama,
                u.pegawai_id,
                u.username,
                pg.nama_lengkap,
                p.prioritas,
                p.status_permintaan

            ORDER BY
                p.tanggal_permintaan DESC,
                p.bd_permintaan_ruangan_id DESC
        """, params)

        rows = cur.fetchall()

        data = []

        for row in rows:
            data.append({
                "bd_permintaan_ruangan_id": row[0],
                "nomor_permintaan": row[1],
                "tanggal_permintaan": (
                    row[2].isoformat() if row[2] else None
                ),
                "no_rm": row[3] or "",
                "nama_pasien": row[4] or "",
                "ruangan_nama": row[5] or "-",
                "instalasi_nama": row[6] or "-",
                "pegawai_pengaju": row[7] or "-",
                "komponen_darah": row[8] or "-",
                "jumlah_kantong": int(row[9] or 0),
                "prioritas": row[10] or "BIASA",
                "status_permintaan": row[11] or ""
            })

        ringkasan = {
            "total_permintaan": len(data),
            "menunggu_verifikasi": sum(
                1 for item in data
                if item["status_permintaan"] == "DIAJUKAN"
            ),
            "proses_crossmatch": sum(
                1 for item in data
                if item["status_permintaan"] == "CROSSMATCH"
            ),
            "selesai": sum(
                1 for item in data
                if item["status_permintaan"] == "SELESAI"
            )
        }

        return jsonify({
            "status": "success",
            "message": "Daftar permintaan darah berhasil diambil.",
            "data": data,
            "ringkasan": ringkasan
        }), 200

    except Exception:
        current_app.logger.exception(
            "ERROR GET DAFTAR PERMINTAAN DARAH"
        )

        return jsonify({
            "status": "error",
            "message": "Gagal mengambil daftar permintaan darah."
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()

# =====================================================
# GET DETAIL PERMINTAAN DARAH
# =====================================================
@bd_permintaan_darah_api.route(
    "/<int:permintaan_id>/detail",
    methods=["GET"]
)
def get_detail_permintaan_darah(permintaan_id):

    if not session.get("users_id"):
        return jsonify({
            "status": "error",
            "message": "Session login sudah berakhir."
        }), 401

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # =====================================================
        # AMBIL DATA HEADER PERMINTAAN
        # =====================================================

        cur.execute("""
            SELECT
                p.bd_permintaan_ruangan_id,
                p.nomor_permintaan,
                p.tanggal_permintaan,

                p.pasien_id,
                ps.no_rm,
                ps.nama_lengkap,
                ps.tanggal_lahir,
                ps.jenis_kelamin,
                COALESCE(ps.golongan_darah, '') AS golongan_darah,

                p.kunjungan_id,
                k.nomor_kunjungan,
                p.kunjungan_inap_id,

                p.ruangan_id,
                r.ruangan_nama,

                i.instalasi_nama,

                p.dokter_id,

                TRIM(CONCAT_WS(
                    ' ',
                    NULLIF(TRIM(d.gelar_depan), ''),
                    NULLIF(TRIM(d.nama_dokter), ''),
                    NULLIF(TRIM(d.gelar_belakang), '')
                )) AS nama_dokter,

                p.hemoglobin,
                p.hematokrit,
                p.trombosit,
                p.diagnosis,

                p.indikasi_transfusi,
                p.catatan_tambahan,

                p.prioritas,
                p.target_waktu_dibutuhkan,

                p.status_permintaan,
                p.tanggal_dikirim,

                p.users_id,

                CASE
                    WHEN u.pegawai_id IS NULL THEN u.username
                    ELSE COALESCE(pg.nama_lengkap, u.username)
                END AS pegawai_pengaju,

                p.users_id_verifikasi,
                p.tanggal_diverifikasi,

                CASE
                    WHEN uv.pegawai_id IS NULL THEN uv.username
                    ELSE COALESCE(pgv.nama_lengkap, uv.username)
                END AS pegawai_verifikasi,

                p.users_id_crossmatch,
                p.tanggal_crossmatch,

                CASE
                    WHEN uc.pegawai_id IS NULL THEN uc.username
                    ELSE COALESCE(pgc.nama_lengkap, uc.username)
                END AS pegawai_crossmatch

            FROM bd_permintaan_ruangan_trx p

            INNER JOIN pasien_mst ps
                ON ps.pasien_id = p.pasien_id

            LEFT JOIN kunjungan_trx k
                ON k.kunjungan_id = p.kunjungan_id

            LEFT JOIN ruangan_mst r
                ON r.ruangan_id = p.ruangan_id

            LEFT JOIN instalasi_mst i
                ON i.instalasi_id = r.instalasi_id

            LEFT JOIN dokter_mst d
                ON d.dokter_id = p.dokter_id

            LEFT JOIN users_mst u
                ON u.users_id = p.users_id

            LEFT JOIN pegawai_mst pg
                ON pg.pegawai_id = u.pegawai_id

            LEFT JOIN users_mst uv
                ON uv.users_id = p.users_id_verifikasi

            LEFT JOIN pegawai_mst pgv
                ON pgv.pegawai_id = uv.pegawai_id

            LEFT JOIN users_mst uc
                ON uc.users_id = p.users_id_crossmatch

            LEFT JOIN pegawai_mst pgc
                ON pgc.pegawai_id = uc.pegawai_id

            WHERE p.bd_permintaan_ruangan_id = %s

            LIMIT 1
        """, (permintaan_id,))

        header = cur.fetchone()

        if not header:
            return jsonify({
                "status": "error",
                "message": "Data permintaan darah tidak ditemukan."
            }), 404

        # =====================================================
        # AMBIL DETAIL KOMPONEN DARAH
        # =====================================================

        cur.execute("""
            SELECT
                d.bd_permintaan_ruangan_detail_id,
                d.bd_komponen_darah_id,
                c.kode_komponen,
                c.nama_komponen,
                c.nama_lain,
                d.jumlah_kantong

            FROM bd_permintaan_ruangan_detail_trx d

            INNER JOIN bd_komponen_darah_mst c
                ON c.bd_komponen_darah_id =
                   d.bd_komponen_darah_id

            WHERE d.bd_permintaan_ruangan_id = %s

            ORDER BY d.bd_permintaan_ruangan_detail_id ASC
        """, (permintaan_id,))

        detail = []

        for row in cur.fetchall():
            detail.append({
                "bd_permintaan_ruangan_detail_id": row[0],
                "bd_komponen_darah_id": row[1],
                "kode_komponen": row[2] or "",
                "nama_komponen": row[3] or "",
                "nama_lain": row[4] or "",
                "jumlah_kantong": int(row[5] or 0)
            })

        # =====================================================
        # DATA VERIFIKASI
        # =====================================================

        verifikasi = None

        if header[29] is not None or header[30] is not None:

            cur.execute("""
                SELECT
                    pk.bd_permintaan_kantong_id,
                    pk.bd_batch_kantong_stok_id,

                    pd.nomor_kantong,
                    cm.nama_komponen,

                    pd.golongan_darah,
                    pd.rhesus,

                    bs.volume_masuk_ml,
                    bps.volume_alokasi_ml

                FROM bd_permintaan_kantong_trx pk

                INNER JOIN bd_batch_kantong_stok bs
                    ON bs.bd_batch_kantong_stok_id =
                       pk.bd_batch_kantong_stok_id

                INNER JOIN bd_penerimaan_darah_detail pd
                    ON pd.bd_penerimaan_darah_detail_id =
                       bs.bd_penerimaan_darah_detail_id

                INNER JOIN bd_komponen_darah_mst cm
                    ON cm.bd_komponen_darah_id =
                       pd.bd_komponen_darah_id

                LEFT JOIN bd_batch_permintaan_stok bps
                    ON bps.bd_permintaan_kantong_id =
                       pk.bd_permintaan_kantong_id

                WHERE pk.bd_permintaan_ruangan_id = %s

                ORDER BY pk.bd_permintaan_kantong_id ASC
            """, (permintaan_id,))

            kantong_verifikasi = []

            for row in cur.fetchall():
                kantong_verifikasi.append({
                    "bd_permintaan_kantong_id": row[0],
                    "bd_batch_kantong_stok_id": row[1],
                    "nomor_kantong": row[2] or "",
                    "nama_komponen": row[3] or "",
                    "golongan_darah": row[4] or "",
                    "rhesus": row[5] or "",
                    "volume_ml": float(
                        row[7] if row[7] is not None else row[6] or 0
                    )
                })

            verifikasi = {
                "users_id_verifikasi": header[29],
                "tanggal_verifikasi": (
                    header[30].isoformat()
                    if header[30] else None
                ),
                "nama_petugas": header[31] or "",
                "kantong": kantong_verifikasi
            }

        # =====================================================
        # DATA CROSSMATCH
        # =====================================================

        crossmatch = None

        cur.execute("""
            SELECT
                ct.bd_crossmatch_id,
                ct.tanggal_pemeriksaan,
                ct.catatan_crossmatch,
                ct.users_id,

                CASE
                    WHEN u.pegawai_id IS NULL THEN u.username
                    ELSE COALESCE(pg.nama_lengkap, u.username)
                END AS nama_petugas

            FROM bd_crossmatch_trx ct

            LEFT JOIN users_mst u
                ON u.users_id = ct.users_id

            LEFT JOIN pegawai_mst pg
                ON pg.pegawai_id = u.pegawai_id

            WHERE ct.bd_permintaan_ruangan_id = %s

            ORDER BY ct.bd_crossmatch_id DESC

            LIMIT 1
        """, (permintaan_id,))

        row_crossmatch = cur.fetchone()

        if row_crossmatch:

            cur.execute("""
                SELECT
                    cd.bd_crossmatch_detail_id,
                    cd.bd_permintaan_kantong_id,

                    pk.bd_batch_kantong_stok_id,

                    pd.nomor_kantong,
                    cm.nama_komponen,

                    cd.anti_a,
                    cd.anti_b,
                    cd.anti_d,

                    cd.kesimpulan_golongan_darah,
                    cd.hasil_crossmatch

                FROM bd_crossmatch_detail_trx cd

                INNER JOIN bd_permintaan_kantong_trx pk
                    ON pk.bd_permintaan_kantong_id =
                       cd.bd_permintaan_kantong_id

                INNER JOIN bd_batch_kantong_stok bs
                    ON bs.bd_batch_kantong_stok_id =
                       pk.bd_batch_kantong_stok_id

                INNER JOIN bd_penerimaan_darah_detail pd
                    ON pd.bd_penerimaan_darah_detail_id =
                       bs.bd_penerimaan_darah_detail_id

                INNER JOIN bd_komponen_darah_mst cm
                    ON cm.bd_komponen_darah_id =
                       pd.bd_komponen_darah_id

                WHERE cd.bd_crossmatch_id = %s

                ORDER BY cd.bd_crossmatch_detail_id ASC
            """, (row_crossmatch[0],))

            detail_crossmatch = []

            for row in cur.fetchall():
                detail_crossmatch.append({
                    "bd_crossmatch_detail_id": row[0],
                    "bd_permintaan_kantong_id": row[1],
                    "bd_batch_kantong_stok_id": row[2],
                    "nomor_kantong": row[3] or "",
                    "nama_komponen": row[4] or "",
                    "anti_a": row[5] or "",
                    "anti_b": row[6] or "",
                    "anti_d": row[7] or "",
                    "kesimpulan_golongan_darah": row[8] or "",
                    "hasil_crossmatch": row[9] or ""
                })

            crossmatch = {
                "bd_crossmatch_id": row_crossmatch[0],
                "tanggal_pemeriksaan": (
                    row_crossmatch[1].isoformat()
                    if row_crossmatch[1] else None
                ),
                "catatan_crossmatch": row_crossmatch[2] or "",
                "users_id": row_crossmatch[3],
                "nama_petugas": row_crossmatch[4] or "",
                "detail": detail_crossmatch
            }

        # =====================================================
        # BENTUK DATA HEADER
        # =====================================================

        data = {
            "bd_permintaan_ruangan_id": header[0],
            "nomor_permintaan": header[1],

            "tanggal_permintaan": (
                header[2].isoformat() if header[2] else None
            ),

            "pasien_id": header[3],
            "no_rm": header[4] or "",
            "nama_pasien": header[5] or "",

            "tanggal_lahir": (
                header[6].isoformat() if header[6] else None
            ),

            "jenis_kelamin": header[7] or "",
            "golongan_darah": header[8] or "",

            "kunjungan_id": header[9],
            "nomor_kunjungan": header[10] or "",
            "kunjungan_inap_id": header[11],

            "ruangan_id": header[12],
            "ruangan_nama": header[13] or "",
            "instalasi_nama": header[14] or "",

            "dokter_id": header[15],
            "nama_dokter": header[16] or "",

            "hemoglobin": (
                float(header[17]) if header[17] is not None else None
            ),

            "hematokrit": (
                float(header[18]) if header[18] is not None else None
            ),

            "trombosit": (
                float(header[19]) if header[19] is not None else None
            ),

            "diagnosis": header[20] or "",
            "indikasi_transfusi": header[21] or "",
            "catatan_tambahan": header[22] or "",

            "prioritas": header[23] or "BIASA",

            "target_waktu_dibutuhkan": (
                header[24].isoformat()
                if header[24] else None
            ),

            "status_permintaan": header[25] or "",

            "tanggal_dikirim": (
                header[26].isoformat()
                if header[26] else None
            ),

            "users_id": header[27],
            "pegawai_pengaju": header[28] or "",

            "verifikasi": verifikasi,
            "crossmatch": crossmatch,

            "detail": detail,

            "total_kantong": sum(
                item["jumlah_kantong"] for item in detail
            )
        }

        return jsonify({
            "status": "success",
            "message": "Detail permintaan darah berhasil diambil.",
            "data": data
        }), 200

    except Exception:
        current_app.logger.exception(
            "ERROR GET DETAIL PERMINTAAN DARAH"
        )

        return jsonify({
            "status": "error",
            "message": "Gagal mengambil detail permintaan darah."
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()



# =====================================================
# SIMPAN VERIFIKASI DAN ALOKASI KANTONG DARAH
# =====================================================

@bd_permintaan_darah_api.route(
    "/<int:permintaan_id>/verifikasi",
    methods=["POST"]
)
def simpan_verifikasi_permintaan_darah(permintaan_id):

    users_id = session.get("users_id")

    if not users_id:
        return jsonify({
            "status": "error",
            "message": "Session login sudah berakhir."
        }), 401

    conn = None
    cur = None

    try:
        data = request.get_json(silent=True) or {}

        keterangan = str(
            data.get("keterangan_verifikasi") or ""
        ).strip() or None

        daftar_detail = data.get("detail")

        if not isinstance(daftar_detail, list) or not daftar_detail:
            return jsonify({
                "status": "error",
                "message": "Pilih minimal satu kantong darah."
            }), 400

        # =================================================
        # VALIDASI FORMAT DATA KANTONG
        # =================================================

        daftar_kantong = []
        semua_batch_id = set()

        for item in daftar_detail:

            if not isinstance(item, dict):
                return jsonify({
                    "status": "error",
                    "message": "Format data kantong tidak valid."
                }), 400

            try:
                batch_id = int(
                    item.get("bd_batch_kantong_stok_id")
                )

            except (TypeError, ValueError):
                return jsonify({
                    "status": "error",
                    "message": "ID kantong tidak valid."
                }), 400

            if batch_id <= 0:
                return jsonify({
                    "status": "error",
                    "message": "ID kantong tidak valid."
                }), 400

            if batch_id in semua_batch_id:
                return jsonify({
                    "status": "error",
                    "message": "Ada kantong yang dipilih lebih dari sekali."
                }), 400

            semua_batch_id.add(batch_id)

            daftar_kantong.append({
                "batch_id": batch_id
            })

        # =================================================
        # KONEKSI DATABASE
        # =================================================

        conn = get_db()
        cur = conn.cursor()

        # =================================================
        # LOCK HEADER PERMINTAAN
        # =================================================

        cur.execute("""
            SELECT
                ruangan_id,
                status_permintaan
            FROM bd_permintaan_ruangan_trx
            WHERE bd_permintaan_ruangan_id = %s
            FOR UPDATE
        """, (permintaan_id,))

        header = cur.fetchone()

        if not header:
            conn.rollback()

            return jsonify({
                "status": "error",
                "message": "Permintaan darah tidak ditemukan."
            }), 404

        ruangan_tujuan_id = header[0]
        status_permintaan = (header[1] or "").upper()

        if status_permintaan != "DIAJUKAN":
            conn.rollback()

            return jsonify({
                "status": "error",
                "message": (
                    "Permintaan ini sudah diproses "
                    "atau tidak dapat diverifikasi."
                )
            }), 400

        if not ruangan_tujuan_id:
            conn.rollback()

            return jsonify({
                "status": "error",
                "message": "Ruangan tujuan pasien tidak ditemukan."
            }), 400

        # =================================================
        # VALIDASI STOK DAN KELAYAKAN KANTONG
        #
        # Tidak mencocokkan komponen kantong dengan
        # detail permintaan ruangan.
        # =================================================

        data_kantong_valid = []

        for item in daftar_kantong:

            batch_id = item["batch_id"]

            cur.execute("""
                SELECT
                    b.bd_batch_kantong_stok_id,
                    b.ruangan_id,
                    b.volume_masuk_ml,
                    b.volume_sisa_ml,

                    d.hasil_verifikasi,
                    d.status_kantong,
                    d.tanggal_kedaluwarsa

                FROM bd_batch_kantong_stok b

                INNER JOIN bd_penerimaan_darah_detail d
                    ON d.bd_penerimaan_darah_detail_id =
                       b.bd_penerimaan_darah_detail_id

                WHERE b.bd_batch_kantong_stok_id = %s

                FOR UPDATE OF b
            """, (batch_id,))

            kantong = cur.fetchone()

            if not kantong:
                conn.rollback()

                return jsonify({
                    "status": "error",
                    "message": "Data kantong darah tidak ditemukan."
                }), 400

            (
                batch_pk,
                ruangan_asal,
                volume_masuk,
                volume_sisa,
                hasil_verifikasi,
                status_kantong,
                tanggal_kedaluwarsa
            ) = kantong

            # ---------------------------------------------
            # VALIDASI LOKASI STOK
            # ---------------------------------------------

            if ruangan_asal != 18:
                conn.rollback()

                return jsonify({
                    "status": "error",
                    "message": (
                        "Kantong sudah tidak berada "
                        "di stok Bank Darah pusat."
                    )
                }), 400

            # ---------------------------------------------
            # VALIDASI HASIL VERIFIKASI
            # ---------------------------------------------

            if hasil_verifikasi != "SESUAI":
                conn.rollback()

                return jsonify({
                    "status": "error",
                    "message": "Kantong belum dinyatakan sesuai."
                }), 400

            # ---------------------------------------------
            # VALIDASI STATUS KANTONG
            # ---------------------------------------------

            if status_kantong != "TERSEDIA":
                conn.rollback()

                return jsonify({
                    "status": "error",
                    "message": "Kantong tidak tersedia."
                }), 400

            # ---------------------------------------------
            # VALIDASI VOLUME KANTONG
            # ---------------------------------------------

            if (
                volume_masuk is None
                or volume_masuk <= 0
                or volume_sisa != volume_masuk
            ):
                conn.rollback()

                return jsonify({
                    "status": "error",
                    "message": (
                        "Kantong sudah tidak dalam kondisi utuh."
                    )
                }), 400

            # ---------------------------------------------
            # VALIDASI KEDALUWARSA
            # ---------------------------------------------

            if (
                not tanggal_kedaluwarsa
                or tanggal_kedaluwarsa < datetime.now().date()
            ):
                conn.rollback()

                return jsonify({
                    "status": "error",
                    "message": (
                        "Kantong sudah kedaluwarsa "
                        "atau tanggalnya tidak tersedia."
                    )
                }), 400

            data_kantong_valid.append({
                "batch_id": batch_id,
                "volume_alokasi": volume_sisa
            })

        # =================================================
        # SIMPAN TRANSAKSI DAN MUTASI STOK
        # =================================================

        jumlah_kantong_berhasil = 0

        for item in data_kantong_valid:

            batch_id = item["batch_id"]
            volume_alokasi = item["volume_alokasi"]

            # ---------------------------------------------
            # 1. SIMPAN TRANSAKSI KANTONG TERPILIH
            # TABEL: bd_permintaan_kantong_trx
            # ---------------------------------------------

            cur.execute("""
                INSERT INTO bd_permintaan_kantong_trx (
                    bd_batch_kantong_stok_id,
                    ruangan_asal_id,
                    ruangan_tujuan_id,
                    bd_permintaan_ruangan_id
                )
                VALUES (%s, %s, %s, %s)
                RETURNING bd_permintaan_kantong_id
            """, (
                batch_id,
                18,
                ruangan_tujuan_id,
                permintaan_id
            ))

            transaksi_kantong = cur.fetchone()

            if not transaksi_kantong:
                raise ValueError(
                    "Gagal menyimpan transaksi kantong darah."
                )

            bd_permintaan_kantong_id = transaksi_kantong[0]

            # ---------------------------------------------
            # 2. KURANGI STOK BANK DARAH PUSAT
            # TABEL: bd_batch_kantong_stok
            #
            # Ruangan stok tetap 18.
            # ---------------------------------------------

            cur.execute("""
                UPDATE bd_batch_kantong_stok
                SET
                    volume_sisa_ml = volume_sisa_ml - %s,
                    updated_at = CURRENT_TIMESTAMP
                WHERE bd_batch_kantong_stok_id = %s
                  AND ruangan_id = 18
                  AND volume_sisa_ml >= %s
            """, (
                volume_alokasi,
                batch_id,
                volume_alokasi
            ))

            if cur.rowcount != 1:
                raise ValueError(
                    "Gagal mengurangi stok Bank Darah pusat."
                )

            # ---------------------------------------------
            # 3. SIMPAN ALOKASI STOK PERMINTAAN
            # TABEL: bd_batch_permintaan_stok
            #
            # Relasi melalui transaksi kantong terpilih.
            # Tidak lagi memakai detail permintaan ruangan.
            # ---------------------------------------------

            cur.execute("""
                INSERT INTO bd_batch_permintaan_stok (
                    bd_permintaan_ruangan_id,
                    bd_batch_kantong_stok_id,
                    ruangan_asal_id,
                    ruangan_tujuan_id,
                    volume_alokasi_ml,
                    bd_permintaan_kantong_id
                )
                VALUES (%s, %s, %s, %s, %s, %s)
            """, (
                permintaan_id,
                batch_id,
                18,
                ruangan_tujuan_id,
                volume_alokasi,
                bd_permintaan_kantong_id
            ))

            jumlah_kantong_berhasil += 1

        # =================================================
        # UPDATE STATUS PERMINTAAN
        # =================================================

        cur.execute("""
            UPDATE bd_permintaan_ruangan_trx
            SET
                status_permintaan = 'VERIFIKASI',
                tanggal_diverifikasi = CURRENT_TIMESTAMP,
                users_id_verifikasi = %s,
                keterangan_verifikasi = %s,
                updated_at = CURRENT_TIMESTAMP
            WHERE bd_permintaan_ruangan_id = %s
        """, (
            users_id,
            keterangan,
            permintaan_id
        ))

        # =================================================
        # COMMIT
        # =================================================

        conn.commit()

        return jsonify({
            "status": "success",
            "message": "Verifikasi permintaan darah berhasil disimpan.",
            "data": {
                "bd_permintaan_ruangan_id": permintaan_id,
                "jumlah_kantong": jumlah_kantong_berhasil,
                "status_permintaan": "VERIFIKASI"
            }
        }), 200

    except (TypeError, ValueError) as error:

        if conn:
            conn.rollback()

        current_app.logger.warning(
            "VALIDASI VERIFIKASI PERMINTAAN DARAH: %s",
            str(error)
        )

        return jsonify({
            "status": "error",
            "message": str(error)
        }), 400

    except Exception:

        if conn:
            conn.rollback()

        current_app.logger.exception(
            "ERROR SIMPAN VERIFIKASI PERMINTAAN DARAH"
        )

        return jsonify({
            "status": "error",
            "message": "Gagal menyimpan verifikasi permintaan darah."
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()



# =====================================================
# GET DAFTAR KANTONG HASIL VERIFIKASI UNTUK CROSSMATCH
# =====================================================

@bd_permintaan_darah_api.route(
    "/<int:permintaan_id>/crossmatch/kantong",
    methods=["GET"]
)
def get_kantong_crossmatch_permintaan(permintaan_id):

    if not session.get("users_id"):
        return jsonify({
            "status": "error",
            "message": "Session login sudah berakhir."
        }), 401

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                pk.bd_permintaan_kantong_id,
                pk.bd_permintaan_ruangan_id,
                pk.bd_permintaan_ruangan_detail_id,

                pk.bd_batch_kantong_stok_id,

                d.bd_penerimaan_darah_detail_id,
                d.nomor_kantong,

                c.bd_komponen_darah_id,
                c.kode_komponen,
                c.nama_komponen,

                d.golongan_darah,
                d.rhesus,
                d.volume_ml,

                b.volume_masuk_ml,
                b.volume_sisa_ml

            FROM bd_permintaan_kantong_trx pk

            INNER JOIN bd_batch_kantong_stok b
                ON b.bd_batch_kantong_stok_id =
                   pk.bd_batch_kantong_stok_id

            INNER JOIN bd_penerimaan_darah_detail d
                ON d.bd_penerimaan_darah_detail_id =
                   b.bd_penerimaan_darah_detail_id

            LEFT JOIN bd_komponen_darah_mst c
                ON c.bd_komponen_darah_id =
                   d.bd_komponen_darah_id

            WHERE pk.bd_permintaan_ruangan_id = %s

            ORDER BY
                c.nama_komponen ASC,
                d.nomor_kantong ASC
        """, (permintaan_id,))

        rows = cur.fetchall()

        data = []

        for row in rows:
            data.append({
                "bd_permintaan_kantong_id": row[0],
                "bd_permintaan_ruangan_id": row[1],
                "bd_permintaan_ruangan_detail_id": row[2],

                "bd_batch_kantong_stok_id": row[3],

                "bd_penerimaan_darah_detail_id": row[4],
                "nomor_kantong": row[5] or "",

                "bd_komponen_darah_id": row[6],
                "kode_komponen": row[7] or "",
                "nama_komponen": row[8] or "",

                "golongan_darah": row[9] or "",
                "rhesus": row[10] or "",
                "volume_ml": float(row[11] or 0),

                "volume_masuk_ml": float(row[12] or 0),
                "volume_sisa_ml": float(row[13] or 0)
            })

        return jsonify({
            "status": "success",
            "message": "Daftar kantong hasil verifikasi berhasil diambil.",
            "data": data,
            "total": len(data)
        }), 200

    except Exception:
        current_app.logger.exception(
            "ERROR GET KANTONG CROSSMATCH PERMINTAAN DARAH"
        )

        return jsonify({
            "status": "error",
            "message": "Gagal mengambil daftar kantong hasil verifikasi."
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()

@bd_permintaan_darah_api.route(
    "/<int:permintaan_id>/kantong-crossmatch",
    methods=["GET"]
)
def get_kantong_crossmatch(permintaan_id):
    """
    Mengambil daftar kantong darah hasil verifikasi
    berdasarkan ID permintaan ruangan.

    Relasi:
    bd_permintaan_kantong_trx
        -> bd_batch_permintaan_stok
        -> bd_batch_kantong_stok
        -> bd_penerimaan_darah_detail
        -> bd_komponen_darah_mst
    """

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # =====================================================
        # VALIDASI PERMINTAAN
        # =====================================================

        cur.execute("""
            SELECT
                bd_permintaan_ruangan_id,
                nomor_permintaan,
                status_permintaan
            FROM bd_permintaan_ruangan_trx
            WHERE bd_permintaan_ruangan_id = %s
        """, (permintaan_id,))

        permintaan = cur.fetchone()

        if not permintaan:
            return jsonify({
                "status": "error",
                "message": "Data permintaan darah tidak ditemukan."
            }), 404

        nomor_permintaan = permintaan[1]
        status_permintaan = permintaan[2]

        # =====================================================
        # AMBIL KANTONG HASIL VERIFIKASI
        # =====================================================

        cur.execute("""
            SELECT
                bpk.bd_permintaan_kantong_id,
                bpk.bd_batch_kantong_stok_id,

                bps.bd_batch_permintaan_stok_id,
                bps.volume_alokasi_ml,

                bks.nomor_batch,
                bks.volume_masuk_ml,
                bks.volume_sisa_ml,

                pdd.bd_penerimaan_darah_detail_id,
                pdd.nomor_kantong,
                pdd.bd_komponen_darah_id,
                pdd.golongan_darah,
                pdd.rhesus,
                pdd.volume_ml,
                pdd.tanggal_koleksi,
                pdd.tanggal_kedaluwarsa,
                pdd.hasil_verifikasi,
                pdd.status_kantong,

                kdm.kode_komponen,
                kdm.nama_komponen

            FROM bd_permintaan_kantong_trx bpk

            INNER JOIN bd_batch_permintaan_stok bps
                ON bps.bd_permintaan_kantong_id =
                   bpk.bd_permintaan_kantong_id

            INNER JOIN bd_batch_kantong_stok bks
                ON bks.bd_batch_kantong_stok_id =
                   bpk.bd_batch_kantong_stok_id

            INNER JOIN bd_penerimaan_darah_detail pdd
                ON pdd.bd_penerimaan_darah_detail_id =
                   bks.bd_penerimaan_darah_detail_id

            LEFT JOIN bd_komponen_darah_mst kdm
                ON kdm.bd_komponen_darah_id =
                   pdd.bd_komponen_darah_id

            WHERE
                bpk.bd_permintaan_ruangan_id = %s

            ORDER BY
                bpk.bd_permintaan_kantong_id ASC
        """, (permintaan_id,))

        rows = cur.fetchall()

        # =====================================================
        # FORMAT DATA KANTONG
        # =====================================================

        daftar_kantong = []

        for row in rows:
            daftar_kantong.append({
                "bd_permintaan_kantong_id": row[0],
                "bd_batch_kantong_stok_id": row[1],

                "bd_batch_permintaan_stok_id": row[2],
                "volume_alokasi_ml": float(row[3] or 0),

                "nomor_batch": row[4],
                "volume_masuk_ml": float(row[5] or 0),
                "volume_sisa_ml": float(row[6] or 0),

                "bd_penerimaan_darah_detail_id": row[7],
                "nomor_kantong": row[8],
                "bd_komponen_darah_id": row[9],
                "golongan_darah": row[10],
                "rhesus": row[11],
                "volume_ml": float(row[12] or 0),

                "tanggal_koleksi": (
                    row[13].strftime("%Y-%m-%d")
                    if row[13] else None
                ),

                "tanggal_kedaluwarsa": (
                    row[14].strftime("%Y-%m-%d")
                    if row[14] else None
                ),

                "hasil_verifikasi": row[15],
                "status_kantong": row[16],

                "kode_komponen": row[17],
                "nama_komponen": row[18]
            })

        # =====================================================
        # RESPONSE
        # =====================================================

        return jsonify({
            "status": "success",
            "message": "Data kantong Crossmatch berhasil diambil.",
            "data": {
                "permintaan_id": permintaan_id,
                "nomor_permintaan": nomor_permintaan,
                "status_permintaan": status_permintaan,
                "total_kantong": len(daftar_kantong),
                "kantong": daftar_kantong
            }
        }), 200

    except Exception as e:
        if conn:
            conn.rollback()

        current_app.logger.exception(
            "Gagal mengambil kantong Crossmatch"
        )

        return jsonify({
            "status": "error",
            "message": "Terjadi kesalahan saat mengambil data kantong Crossmatch.",
            "error": str(e)
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()


# =====================================================
# SIMPAN HASIL CROSSMATCH PERMINTAAN DARAH
# =====================================================

@bd_permintaan_darah_api.route(
    "/<int:permintaan_id>/crossmatch",
    methods=["POST"]
)
def simpan_crossmatch_permintaan_darah(permintaan_id):

    users_id = session.get("users_id")

    if not users_id:
        return jsonify({
            "status": "error",
            "message": "Session login sudah berakhir."
        }), 401

    conn = None
    cur = None

    try:
        data = request.get_json(silent=True) or {}

        catatan = str(
            data.get("catatan_crossmatch") or ""
        ).strip() or None

        daftar_detail = data.get("detail")

        # =================================================
        # VALIDASI DATA DETAIL
        # =================================================

        if not isinstance(daftar_detail, list) or not daftar_detail:
            return jsonify({
                "status": "error",
                "message": "Data pemeriksaan kantong belum tersedia."
            }), 400

        detail_valid = []
        daftar_kantong_id = set()

        for item in daftar_detail:

            if not isinstance(item, dict):
                raise ValueError(
                    "Format hasil pemeriksaan kantong tidak valid."
                )

            try:
                kantong_id = int(
                    item.get("bd_permintaan_kantong_id")
                )
            except (TypeError, ValueError):
                raise ValueError(
                    "ID kantong tidak valid."
                )

            if kantong_id <= 0:
                raise ValueError("ID kantong tidak valid.")

            if kantong_id in daftar_kantong_id:
                raise ValueError(
                    "Terdapat kantong yang dikirim lebih dari satu kali."
                )

            daftar_kantong_id.add(kantong_id)

            anti_a = str(item.get("antiA") or "").upper()
            anti_b = str(item.get("antiB") or "").upper()
            anti_d = str(item.get("antiD") or "").upper()

            kesimpulan = str(
                item.get("kesimpulan") or ""
            ).strip().upper()

            hasil_crossmatch = str(
                item.get("hasil_crossmatch") or ""
            ).strip().upper()

            if anti_a not in ("POSITIF", "NEGATIF"):
                raise ValueError("Hasil Anti-A belum valid.")

            if anti_b not in ("POSITIF", "NEGATIF"):
                raise ValueError("Hasil Anti-B belum valid.")

            if anti_d not in ("POSITIF", "NEGATIF"):
                raise ValueError("Hasil Anti-D belum valid.")

            if hasil_crossmatch not in (
                "KOMPATIBEL",
                "TIDAK_KOMPATIBEL"
            ):
                raise ValueError(
                    "Hasil Crossmatch belum dipilih."
                )

            if kesimpulan not in ("A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"):
                raise ValueError(
                    "Kesimpulan golongan darah tidak valid."
                )

            detail_valid.append({
                "bd_permintaan_kantong_id": kantong_id,
                "anti_a": anti_a,
                "anti_b": anti_b,
                "anti_d": anti_d,
                "kesimpulan": kesimpulan,
                "hasil_crossmatch": hasil_crossmatch
            })

        # =================================================
        # KONEKSI DATABASE
        # =================================================

        conn = get_db()
        cur = conn.cursor()

        # =================================================
        # LOCK HEADER PERMINTAAN
        # =================================================

        cur.execute("""
            SELECT
                status_permintaan,
                users_id_crossmatch
            FROM bd_permintaan_ruangan_trx
            WHERE bd_permintaan_ruangan_id = %s
            FOR UPDATE
        """, (permintaan_id,))

        permintaan = cur.fetchone()

        if not permintaan:
            raise ValueError(
                "Permintaan darah tidak ditemukan."
            )

        status_permintaan = (
            permintaan[0] or ""
        ).upper()

        if status_permintaan != "VERIFIKASI":
            raise ValueError(
                "Permintaan harus berstatus VERIFIKASI sebelum dilakukan Crossmatch."
            )

        # =================================================
        # VALIDASI SELURUH KANTONG MILIK PERMINTAAN
        # =================================================

        cur.execute("""
            SELECT COUNT(*)
            FROM bd_permintaan_kantong_trx
            WHERE bd_permintaan_ruangan_id = %s
              AND bd_permintaan_kantong_id = ANY(%s)
        """, (
            permintaan_id,
            list(daftar_kantong_id)
        ))

        jumlah_kantong_valid = cur.fetchone()[0]

        if jumlah_kantong_valid != len(detail_valid):
            raise ValueError(
                "Ada kantong yang bukan bagian dari permintaan ini."
            )

        # =================================================
        # PASTIKAN SELURUH KANTONG PERMINTAAN DIPERIKSA
        # =================================================

        cur.execute("""
            SELECT COUNT(*)
            FROM bd_permintaan_kantong_trx
            WHERE bd_permintaan_ruangan_id = %s
        """, (permintaan_id,))

        jumlah_kantong_permintaan = cur.fetchone()[0]

        if jumlah_kantong_permintaan != len(detail_valid):
            raise ValueError(
                "Seluruh kantong dalam permintaan harus diperiksa."
            )

        # =================================================
        # SIMPAN HEADER CROSSMATCH
        # =================================================

        cur.execute("""
            INSERT INTO bd_crossmatch_trx (
                bd_permintaan_ruangan_id,
                tanggal_pemeriksaan,
                catatan_crossmatch,
                users_id
            )
            VALUES (
                %s,
                CURRENT_TIMESTAMP,
                %s,
                %s
            )
            RETURNING bd_crossmatch_id
        """, (
            permintaan_id,
            catatan,
            users_id
        ))

        crossmatch_id = cur.fetchone()[0]

        # =================================================
        # SIMPAN DETAIL CROSSMATCH PER KANTONG
        # =================================================

        for item in detail_valid:

            cur.execute("""
                INSERT INTO bd_crossmatch_detail_trx (
                    bd_crossmatch_id,
                    bd_permintaan_kantong_id,
                    anti_a,
                    anti_b,
                    anti_d,
                    kesimpulan_golongan_darah,
                    hasil_crossmatch
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s)
            """, (
                crossmatch_id,
                item["bd_permintaan_kantong_id"],
                item["anti_a"],
                item["anti_b"],
                item["anti_d"],
                item["kesimpulan"],
                item["hasil_crossmatch"]
            ))

        # =================================================
        # UPDATE HEADER PERMINTAAN DARAH
        # =================================================

        cur.execute("""
            UPDATE bd_permintaan_ruangan_trx
            SET
                status_permintaan = 'CROSSMATCH',
                tanggal_crossmatch = CURRENT_TIMESTAMP,
                users_id_crossmatch = %s,
                updated_at = CURRENT_TIMESTAMP
            WHERE bd_permintaan_ruangan_id = %s
        """, (
            users_id,
            permintaan_id
        ))

        # =================================================
        # COMMIT
        # =================================================

        conn.commit()

        return jsonify({
            "status": "success",
            "message": "Hasil Crossmatch berhasil disimpan.",
            "data": {
                "bd_crossmatch_id": crossmatch_id,
                "bd_permintaan_ruangan_id": permintaan_id,
                "jumlah_kantong": len(detail_valid),
                "status_permintaan": "CROSSMATCH"
            }
        }), 200

    except ValueError as error:

        if conn:
            conn.rollback()

        return jsonify({
            "status": "error",
            "message": str(error)
        }), 400

    except Exception:

        if conn:
            conn.rollback()

        current_app.logger.exception(
            "ERROR SIMPAN CROSSMATCH PERMINTAAN DARAH"
        )

        return jsonify({
            "status": "error",
            "message": "Gagal menyimpan hasil Crossmatch."
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()