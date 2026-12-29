# pengajuan_gaji_api.py

from flask import Blueprint, request, session
from decimal import Decimal, InvalidOperation
from extensions.db import get_db

pengajuan_gaji_api = Blueprint(
    "pengajuan_gaji_api",
    __name__,
    url_prefix="/api/hrd/pengajuan_gaji"
)


# =========================================================
# RESPONSE HELPER
# =========================================================

def response_ok(data=None, message="Berhasil", status=200):
    return {
        "success": True,
        "message": message,
        "data": data
    }, status


def response_error(message="Terjadi kesalahan", status=400):
    return {
        "success": False,
        "message": message
    }, status


def decimal_value(value, default=Decimal("0")):
    """
    Konversi nilai ke Decimal agar perhitungan nominal
    tidak menggunakan floating point.
    """
    if value is None or value == "":
        return default

    try:
        return Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError):
        return default


def decimal_to_number(value):
    """
    Mengubah Decimal menjadi angka yang bisa dikirim sebagai JSON.
    """
    return float(value or 0)


def get_json():
    return request.get_json(silent=True) or {}


# =========================================================
# PERIODE GAJI
# =========================================================

@pengajuan_gaji_api.route("/periode", methods=["GET"])
def get_periode_gaji():
    """
    Mengambil master periode penggajian.
    """
    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                hr_periode_gaji_id,
                nama_periode,
                tanggal_mulai,
                tanggal_selesai,
                created_at
            FROM public.hr_periode_gaji_mst
            ORDER BY tanggal_mulai DESC, hr_periode_gaji_id DESC
        """)

        rows = cur.fetchall()

        data = []
        for row in rows:
            data.append({
                "hr_periode_gaji_id": row[0],
                "nama_periode": row[1],
                "tanggal_mulai": row[2].isoformat() if row[2] else None,
                "tanggal_selesai": row[3].isoformat() if row[3] else None,
                "created_at": row[4].isoformat() if row[4] else None
            })

        return response_ok(data, "Data periode gaji berhasil diambil")

    except Exception as e:
        return response_error(
            f"Gagal mengambil periode gaji: {str(e)}",
            500
        )

    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()


@pengajuan_gaji_api.route("/periode/<int:periode_id>", methods=["GET"])
def get_detail_periode_gaji(periode_id):
    """
    Mengambil satu periode berdasarkan ID.
    """
    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                hr_periode_gaji_id,
                nama_periode,
                tanggal_mulai,
                tanggal_selesai,
                created_at
            FROM public.hr_periode_gaji_mst
            WHERE hr_periode_gaji_id = %s
        """, (periode_id,))

        row = cur.fetchone()

        if not row:
            return response_error("Periode gaji tidak ditemukan", 404)

        data = {
            "hr_periode_gaji_id": row[0],
            "nama_periode": row[1],
            "tanggal_mulai": row[2].isoformat() if row[2] else None,
            "tanggal_selesai": row[3].isoformat() if row[3] else None,
            "created_at": row[4].isoformat() if row[4] else None
        }

        return response_ok(data, "Detail periode gaji berhasil diambil")

    except Exception as e:
        return response_error(
            f"Gagal mengambil detail periode: {str(e)}",
            500
        )

    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()


# =========================================================
# MASTER PEGAWAI
# =========================================================

@pengajuan_gaji_api.route("/pegawai", methods=["GET"])
def get_pegawai_gaji():
    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        keyword = request.args.get("q", "").strip()

        cur.execute("""
            SELECT
                p.pegawai_id,
                p.nama_lengkap,
                p.nip,
                p.nik,
                p.tempat_lahir,
                p.tanggal_lahir,
                p.jenis_kelamin,
                p.alamat,
                p.no_hp,
                p.email,
                p.status_pegawai,
                j.nama_jabatan,
                pr.nama_profesi,
                r.ruangan_nama
            FROM public.pegawai_mst p
            LEFT JOIN public.jabatan_mst j
                ON j.jabatan_id = p.jabatan_id
            LEFT JOIN public.profesi_mst pr
                ON pr.profesi_id = p.profesi_id
            LEFT JOIN public.ruangan_mst r
                ON r.ruangan_id = p.ruangan_id
            WHERE p.nama_lengkap ILIKE %s
            ORDER BY p.nama_lengkap
            LIMIT 50
        """, (f"%{keyword}%",))

        rows = cur.fetchall()

        data = [
            {
                "pegawai_id": row[0],
                "nama_pegawai": row[1],
                "nip": row[2],
                "nik": row[3],
                "tempat_lahir": row[4],
                "tanggal_lahir": row[5].isoformat() if row[5] else None,
                "jenis_kelamin": row[6],
                "alamat": row[7],
                "no_hp": row[8],
                "email": row[9],
                "status_pegawai": row[10],
                "nama_jabatan": row[11],
                "nama_profesi": row[12],
                "ruangan_nama": row[13]
            }
            for row in rows
        ]

        return response_ok(data, "Data pegawai berhasil diambil")

    except Exception as e:
        return response_error(
            f"Gagal mengambil data pegawai: {str(e)}",
            500
        )

    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()

# =========================================================
# MASTER KOMPONEN GAJI
# =========================================================

@pengajuan_gaji_api.route("/komponen", methods=["GET"])
def get_komponen_gaji():
    """
    Mengambil komponen gaji aktif.
    """
    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                hr_komponen_gaji_id,
                kode_gaji,
                nama_gaji,
                tipe_komponen,
                penerimaan,
                satuan_perhitungan
            FROM public.hr_komponen_gaji_mst
            WHERE is_active = TRUE
            ORDER BY penerimaan DESC, kode_gaji
        """)

        rows = cur.fetchall()

        data = []
        for row in rows:
            data.append({
                "hr_komponen_gaji_id": row[0],
                "kode_gaji": row[1],
                "nama_gaji": row[2],
                "tipe_komponen": row[3],
                "penerimaan": row[4],
                "satuan_perhitungan": row[5]
            })

        return response_ok(data, "Data komponen gaji berhasil diambil")

    except Exception as e:
        return response_error(
            f"Gagal mengambil komponen gaji: {str(e)}",
            500
        )

    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()


# =========================================================
# KOMPONEN GAJI PER PEGAWAI
# =========================================================
@pengajuan_gaji_api.route(
    "/pegawai/<int:pegawai_id>/komponen",
    methods=["GET"]
)
def get_komponen_pegawai(pegawai_id):
    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                k.hr_komponen_gaji_id,
                k.kode_gaji,
                k.nama_gaji,
                k.tipe_komponen,
                k.penerimaan,
                k.satuan_perhitungan,
                COALESCE(pk.nilai, 0) AS nilai,
                pk.hr_pegawai_komponen_gaji_id
            FROM public.hr_komponen_gaji_mst k
            INNER JOIN public.hr_pegawai_komponen_gaji_mst pk
                ON pk.hr_komponen_gaji_id = k.hr_komponen_gaji_id
               AND pk.pegawai_id = %s
            WHERE k.is_active = TRUE
            ORDER BY k.penerimaan DESC, k.kode_gaji
        """, (pegawai_id,))

        rows = cur.fetchall()

        data = []
        for row in rows:
            data.append({
                "hr_komponen_gaji_id": row[0],
                "kode_gaji": row[1],
                "nama_gaji": row[2],
                "tipe_komponen": row[3],
                "penerimaan": row[4],
                "satuan_perhitungan": row[5],
                "nilai": decimal_to_number(decimal_value(row[6])),
                "hr_pegawai_komponen_gaji_id": row[7]
            })

        return response_ok(
            data,
            "Komponen gaji pegawai berhasil diambil"
        )

    except Exception as e:
        return response_error(
            f"Gagal mengambil komponen pegawai: {str(e)}",
            500
        )

    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()


@pengajuan_gaji_api.route(
    "/pegawai/<int:pegawai_id>/komponen",
    methods=["POST"]
)
def save_komponen_pegawai(pegawai_id):
    """
    Simpan atau perbarui nilai komponen gaji pegawai.

    Body JSON:
    {
        "komponen": [
            {
                "hr_komponen_gaji_id": 1,
                "nilai": 2500000
            }
        ]
    }

    Menggunakan UPSERT berdasarkan unique
    (pegawai_id, hr_komponen_gaji_id).
    """
    conn = None
    cur = None

    try:
        body = get_json()
        komponen = body.get("komponen")

        if not isinstance(komponen, list):
            return response_error(
                "Format komponen harus berupa array",
                400
            )

        conn = get_db()
        cur = conn.cursor()

        # Pastikan pegawai terdaftar.
        cur.execute("""
            SELECT pegawai_id
            FROM public.pegawai_mst
            WHERE pegawai_id = %s
        """, (pegawai_id,))

        if not cur.fetchone():
            return response_error("Pegawai tidak ditemukan", 404)

        for item in komponen:
            komponen_id = item.get("hr_komponen_gaji_id")

            if not komponen_id:
                conn.rollback()
                return response_error(
                    "hr_komponen_gaji_id wajib diisi",
                    400
                )

            nilai = decimal_value(item.get("nilai"))

            if nilai < 0:
                conn.rollback()
                return response_error(
                    "Nilai komponen tidak boleh negatif",
                    400
                )

            # Pastikan komponen aktif.
            cur.execute("""
                SELECT hr_komponen_gaji_id
                FROM public.hr_komponen_gaji_mst
                WHERE hr_komponen_gaji_id = %s
                  AND is_active = TRUE
            """, (komponen_id,))

            if not cur.fetchone():
                conn.rollback()
                return response_error(
                    f"Komponen gaji ID {komponen_id} tidak ditemukan atau tidak aktif",
                    404
                )

            cur.execute("""
                INSERT INTO public.hr_pegawai_komponen_gaji_mst (
                    pegawai_id,
                    hr_komponen_gaji_id,
                    nilai,
                    created_at,
                    updated_at
                )
                VALUES (%s, %s, %s, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                ON CONFLICT (pegawai_id, hr_komponen_gaji_id)
                DO UPDATE SET
                    nilai = EXCLUDED.nilai,
                    updated_at = CURRENT_TIMESTAMP
            """, (
                pegawai_id,
                komponen_id,
                nilai
            ))

        conn.commit()

        return response_ok(
            {"pegawai_id": pegawai_id},
            "Komponen gaji pegawai berhasil disimpan"
        )

    except Exception as e:
        if conn:
            conn.rollback()

        return response_error(
            f"Gagal menyimpan komponen gaji: {str(e)}",
            500
        )

    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()


# =========================================================
# PREVIEW PERHITUNGAN GAJI
# =========================================================

@pengajuan_gaji_api.route("/hitung", methods=["POST"])
def hitung_preview_gaji():
    """
    Menghitung preview gaji berdasarkan komponen pegawai,
    termasuk potongan keterlambatan berdasarkan aturan aktif.

    Body JSON:
    {
        "hr_periode_gaji_id": 1,
        "pegawai_id": 2,
        "hari_komponen": {
            "TM": 20,
            "TT": 20
        }
    }

    Komponen BULAN:
        nilai komponen dihitung penuh.

    Komponen HARI:
        nilai komponen dikalikan jumlah hari dari frontend.

    Potongan keterlambatan:
        Dihitung dari nilai harian TM + TT, dikalikan
        persentase aturan dan jumlah kejadian terlambat.
    """
    conn = None
    cur = None

    try:
        body = get_json()

        periode_id = body.get("hr_periode_gaji_id")
        pegawai_id = body.get("pegawai_id")
        hari_komponen = body.get("hari_komponen") or {}

        if not periode_id:
            return response_error("Periode gaji wajib dipilih", 400)

        if not pegawai_id:
            return response_error("Pegawai wajib dipilih", 400)

        if not isinstance(hari_komponen, dict):
            return response_error(
                "hari_komponen harus berupa object",
                400
            )

        conn = get_db()
        cur = conn.cursor()

        # =================================================
        # VALIDASI PERIODE GAJI
        # =================================================
        cur.execute("""
            SELECT
                hr_periode_gaji_id,
                nama_periode,
                tanggal_mulai,
                tanggal_selesai
            FROM public.hr_periode_gaji_mst
            WHERE hr_periode_gaji_id = %s
        """, (periode_id,))

        periode = cur.fetchone()

        if not periode:
            return response_error("Periode gaji tidak ditemukan", 404)

        tanggal_mulai = periode[2]
        tanggal_selesai = periode[3]

        # =================================================
        # AMBIL KOMPONEN GAJI PEGAWAI
        # =================================================
        cur.execute("""
            SELECT
                k.hr_komponen_gaji_id,
                k.kode_gaji,
                k.nama_gaji,
                k.tipe_komponen,
                k.penerimaan,
                k.satuan_perhitungan,
                COALESCE(pk.nilai, 0) AS nilai
            FROM public.hr_komponen_gaji_mst k
            LEFT JOIN public.hr_pegawai_komponen_gaji_mst pk
                ON pk.hr_komponen_gaji_id = k.hr_komponen_gaji_id
               AND pk.pegawai_id = %s
            WHERE k.is_active = TRUE
            ORDER BY k.penerimaan DESC, k.kode_gaji
        """, (pegawai_id,))

        rows = cur.fetchall()

        rincian = []
        total_penerimaan = Decimal("0")
        total_potongan = Decimal("0")

        # Simpan nilai harian TM dan TT untuk dasar potongan terlambat.
        nilai_harian_tm = Decimal("0")
        nilai_harian_tt = Decimal("0")


        # =================================================
        # DASAR DAN NOMINAL BPJS (HARDCODE KODE KOMPONEN DB)
        # Dasar upah: GP + TJ + TF.
        # Tarif diambil dari hr_bpjs_config_mst.
        # =================================================
        nilai_komponen_by_kode = {
            str(r[1] or "").strip().upper(): decimal_value(r[6])
            for r in rows
        }
        dasar_bpjs = (
            nilai_komponen_by_kode.get("GP", Decimal("0"))
            + nilai_komponen_by_kode.get("TJ", Decimal("0"))
            + nilai_komponen_by_kode.get("TF", Decimal("0"))
        )

                # Ambil tarif BPJS dari master konfigurasi
        cur.execute("""
            SELECT
                kode_program,
                persentase_perusahaan,
                persentase_karyawan
            FROM hr_bpjs_config_mst
            WHERE is_active = TRUE
        """)

        rows_bpjs = cur.fetchall()

        tarif_bpjs = {
            str(r[0] or "").strip().upper(): (
                decimal_value(r[1]),
                decimal_value(r[2])
            )
            for r in rows_bpjs
        }

        # Pastikan semua program BPJS yang dipakai tersedia di master
        program_bpjs_wajib = ("KES", "JKK", "JKM", "JHT", "JP")
        program_tidak_ada = [
            program for program in program_bpjs_wajib
            if program not in tarif_bpjs
        ]

        if program_tidak_ada:
            return response_error(
                "Konfigurasi BPJS aktif belum lengkap: "
                + ", ".join(program_tidak_ada),
                400
            )

        # Hitung nominal BPJS menggunakan tarif dari master
        nominal_bpjs = {
            program: {
                "perusahaan": dasar_bpjs * rate[0] / Decimal("100"),
                "karyawan": dasar_bpjs * rate[1] / Decimal("100"),
            }
            for program, rate in tarif_bpjs.items()
        }

        # Penerimaan iuran perusahaan dari kode master yang tersedia.
        kode_penerimaan_bpjs = {
            "TBKSH": nominal_bpjs["KES"]["perusahaan"],
            "JKK": nominal_bpjs["JKK"]["perusahaan"],
            "JKM": nominal_bpjs["JKM"]["perusahaan"],
            "TJHT": nominal_bpjs["JHT"]["perusahaan"],
            "TJP": nominal_bpjs["JP"]["perusahaan"],
        }
        # Potongan iuran pegawai.
        kode_potongan_bpjs_karyawan = {
            "BPJS_KES_KARY": nominal_bpjs["KES"]["karyawan"],
            "JHT_KARY": nominal_bpjs["JHT"]["karyawan"],
            "JP_KARY": nominal_bpjs["JP"]["karyawan"],
        }
        # Potongan penyeimbang iuran perusahaan (tidak mengurangi net pay).
        kode_penyeimbang_bpjs = {
            "POT_BJKS": nominal_bpjs["KES"]["perusahaan"],
            "POT_JHT": nominal_bpjs["JHT"]["perusahaan"],
            "POT_JKK": nominal_bpjs["JKK"]["perusahaan"],
            "POT_JKM": nominal_bpjs["JKM"]["perusahaan"],
            "POT_JP2": nominal_bpjs["JP"]["perusahaan"],
        }
        total_bpjs_perusahaan = sum(
            (v["perusahaan"] for v in nominal_bpjs.values()), Decimal("0")
        )
        total_bpjs_karyawan = sum(
            (v["karyawan"] for v in nominal_bpjs.values()), Decimal("0")
        )

        # =================================================
        # HITUNG KOMPONEN GAJI
        # =================================================
        for row in rows:
            komponen_id = row[0]
            kode = row[1]
            nama = row[2]
            tipe = row[3]
            penerimaan = bool(row[4])
            satuan = (row[5] or "BULAN").upper()
            nilai_satuan = decimal_value(row[6])
            kode_upper = str(kode or "").strip().upper()
            if kode_upper in kode_penerimaan_bpjs:
                nilai_satuan = kode_penerimaan_bpjs[kode_upper]
            elif kode_upper in kode_potongan_bpjs_karyawan:
                nilai_satuan = kode_potongan_bpjs_karyawan[kode_upper]
            elif kode_upper in kode_penyeimbang_bpjs:
                nilai_satuan = kode_penyeimbang_bpjs[kode_upper]

            jumlah_hari = Decimal("1")

            if satuan == "HARI":
                jumlah_hari = decimal_value(
                    hari_komponen.get(kode, 0)
                )

                if jumlah_hari < 0:
                    return response_error(
                        f"Jumlah hari untuk {kode} tidak boleh negatif",
                        400
                    )

            nominal = nilai_satuan * jumlah_hari

            if penerimaan:
                total_penerimaan += nominal
            else:
                total_potongan += nominal

            # Nilai TM dan TT yang dipakai sebagai dasar potongan.
            if satuan == "HARI" and kode == "TM":
                nilai_harian_tm = nilai_satuan

            elif satuan == "HARI" and kode == "TT":
                nilai_harian_tt = nilai_satuan

            rincian.append({
                "hr_komponen_gaji_id": komponen_id,
                "kode_gaji": kode,
                "nama_gaji": nama,
                "tipe_komponen": tipe,
                "penerimaan": penerimaan,
                "satuan_perhitungan": satuan,
                "nilai_satuan": decimal_to_number(nilai_satuan),
                "jumlah_hari": decimal_to_number(jumlah_hari),
                "nominal": decimal_to_number(nominal)
            })

        # =================================================
        # HITUNG JUMLAH KEJADIAN TERLAMBAT PADA PERIODE
        # Satu jadwal dihitung satu kali, meskipun ada scan
        # masuk dan scan pulang.
        # =================================================
        cur.execute("""
            WITH presensi_per_jadwal AS (
                SELECT
                    j.hr_jadwal_id,
                    BOOL_OR(p.hr_status_presensi_id = 1) AS hadir,
                    MAX(
                        CASE
                            WHEN p.hr_jenis_presensi_id = 1
                            THEN COALESCE(
                                p.hr_presensi_terlambat_detik,
                                0
                            )
                            ELSE 0
                        END
                    ) AS terlambat_detik
                FROM public.hr_jadwal_trx j
                LEFT JOIN public.hr_presensi_trx p
                    ON p.hr_jadwal_id = j.hr_jadwal_id
                   AND p.pegawai_id = j.pegawai_id
                WHERE j.pegawai_id = %s
                  AND j.hr_jadwal_tanggal::date
                      BETWEEN %s AND %s
                GROUP BY j.hr_jadwal_id
            )
            SELECT
                COUNT(*) FILTER (
                    WHERE hadir IS TRUE
                      AND terlambat_detik BETWEEN 1 AND 59
                ) AS terlambat_kurang_1_menit,

                COUNT(*) FILTER (
                    WHERE hadir IS TRUE
                      AND terlambat_detik BETWEEN 60 AND 900
                ) AS terlambat_1_sampai_15_menit,

                COUNT(*) FILTER (
                    WHERE hadir IS TRUE
                      AND terlambat_detik > 900
                ) AS terlambat_lebih_15_menit
            FROM presensi_per_jadwal
        """, (
            pegawai_id,
            tanggal_mulai,
            tanggal_selesai
        ))

        rekap_terlambat = cur.fetchone()

        jumlah_kurang_1_menit = int(rekap_terlambat[0] or 0)
        jumlah_1_sampai_15_menit = int(rekap_terlambat[1] or 0)
        jumlah_lebih_15_menit = int(rekap_terlambat[2] or 0)

        # =================================================
        # AMBIL ATURAN POTONGAN TERLAMBAT YANG AKTIF
        # =================================================
        cur.execute("""
            SELECT
                hr_potongan_terlambat_id,
                nama_aturan,
                batas_detik_min,
                batas_detik_max,
                persentase_potongan
            FROM public.hr_potongan_terlambat_mst
            WHERE is_active = TRUE
            ORDER BY batas_detik_min
        """)

        aturan_potongan = cur.fetchall()

        def cari_aturan(terlambat_detik):
            for aturan in aturan_potongan:
                batas_min = int(aturan[2] or 0)
                batas_max = aturan[3]

                if terlambat_detik < batas_min:
                    continue

                if batas_max is not None and terlambat_detik > int(batas_max):
                    continue

                return aturan

            return None

        # =================================================
        # HITUNG POTONGAN KETERLAMBATAN
        # Dasar: nilai harian TM + TT
        # =================================================
        dasar_potongan_harian = nilai_harian_tm + nilai_harian_tt

        rincian_potongan_terlambat = []
        total_potongan_terlambat = Decimal("0")

        kategori_terlambat = [
            {
                "nama": "Terlambat kurang dari 1 menit",
                "detik_acuan": 30,
                "jumlah": jumlah_kurang_1_menit
            },
            {
                "nama": "Terlambat 1 sampai 15 menit",
                "detik_acuan": 60,
                "jumlah": jumlah_1_sampai_15_menit
            },
            {
                "nama": "Terlambat lebih dari 15 menit",
                "detik_acuan": 901,
                "jumlah": jumlah_lebih_15_menit
            }
        ]

        for kategori in kategori_terlambat:
            jumlah_kejadian = kategori["jumlah"]
            aturan = cari_aturan(kategori["detik_acuan"])

            # Default jika tidak ada aturan aktif yang cocok.
            aturan_id = None
            nama_aturan = kategori["nama"]
            persentase = Decimal("0")

            if aturan:
                aturan_id = aturan[0]
                nama_aturan = aturan[1]
                persentase = decimal_value(aturan[4])

            nominal_per_kejadian = (
                dasar_potongan_harian * persentase / Decimal("100")
            )

            nominal_potongan = (
                nominal_per_kejadian * Decimal(jumlah_kejadian)
            )

            total_potongan_terlambat += nominal_potongan

            rincian_potongan_terlambat.append({
                "kode_kategori": (
                    "kurang_1_menit"
                    if kategori["detik_acuan"] == 30
                    else "1_sampai_15_menit"
                    if kategori["detik_acuan"] == 60
                    else "lebih_15_menit"
                ),
                "nama": kategori["nama"],
                "hr_potongan_terlambat_id": aturan_id,
                "nama_aturan": nama_aturan,
                "persentase_potongan": decimal_to_number(persentase),
                "jumlah_kejadian": jumlah_kejadian,
                "dasar_potongan_harian": decimal_to_number(
                    dasar_potongan_harian
                ),
                "nominal_per_kejadian": decimal_to_number(
                    nominal_per_kejadian
                ),
                "nominal_potongan": decimal_to_number(
                    nominal_potongan
                )
            })

        # Tambahkan potongan keterlambatan ke total potongan gaji.
        total_potongan += total_potongan_terlambat

        # =================================================
        # GAJI BERSIH
        # =================================================
        total_penyeimbang_bpjs = sum(
            kode_penyeimbang_bpjs.values(), Decimal("0")
        )
        # Baris penyeimbang ditampilkan pada potongan, tetapi tidak
        # boleh mengurangi take-home pay.
        gaji_bersih = (
            total_penerimaan - total_potongan + total_penyeimbang_bpjs
        )

        data = {
            "periode": {
                "hr_periode_gaji_id": periode[0],
                "nama_periode": periode[1],
                "tanggal_mulai": tanggal_mulai.isoformat(),
                "tanggal_selesai": tanggal_selesai.isoformat()
            },
            "pegawai_id": int(pegawai_id),
            "rincian": rincian,
            "rekap_terlambat": {
                "kurang_1_menit": jumlah_kurang_1_menit,
                "1_sampai_15_menit": jumlah_1_sampai_15_menit,
                "lebih_15_menit": jumlah_lebih_15_menit,
                "total_kejadian": (
                    jumlah_kurang_1_menit
                    + jumlah_1_sampai_15_menit
                    + jumlah_lebih_15_menit
                )
            },
            "potongan_terlambat": {
                "dasar_potongan_harian": decimal_to_number(
                    dasar_potongan_harian
                ),
                "total_potongan": decimal_to_number(
                    total_potongan_terlambat
                ),
                "rincian": rincian_potongan_terlambat
            },
            "bpjs": {
                "dasar_upah": decimal_to_number(dasar_bpjs),
                "total_perusahaan": decimal_to_number(total_bpjs_perusahaan),
                "total_karyawan": decimal_to_number(total_bpjs_karyawan),
                "total_penyeimbang": decimal_to_number(total_penyeimbang_bpjs),
                "tarif_persen": {
                    program: {
                        "perusahaan": decimal_to_number(rate[0]),
                        "karyawan": decimal_to_number(rate[1])
                    }
                    for program, rate in tarif_bpjs.items()
                }
            },
            "total_penerimaan": decimal_to_number(total_penerimaan),
            "total_potongan": decimal_to_number(total_potongan),
            "gaji_bersih": decimal_to_number(gaji_bersih)
        }

        return response_ok(data, "Preview perhitungan gaji berhasil")

    except Exception as e:
        return response_error(
            f"Gagal menghitung preview gaji: {str(e)}",
            500
        )

    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()


# =========================================================
# REKAP PRESENSI UNTUK PENGAJUAN GAJI
# =========================================================

@pengajuan_gaji_api.route("/rekap-presensi", methods=["GET"])
def rekap_presensi_gaji():
    conn = None
    cur = None

    try:
        pegawai_id = request.args.get("pegawai_id", type=int)
        periode_id = request.args.get("periode_id", type=int)

        if not pegawai_id or not periode_id:
            return response_error(
                "pegawai_id dan periode_id wajib diisi",
                400
            )

        conn = get_db()
        cur = conn.cursor()

        # Ambil rentang tanggal periode gaji
        cur.execute("""
            SELECT tanggal_mulai, tanggal_selesai
            FROM public.hr_periode_gaji_mst
            WHERE hr_periode_gaji_id = %s
        """, (periode_id,))

        periode = cur.fetchone()

        if not periode:
            return response_error("Periode gaji tidak ditemukan", 404)

        tanggal_mulai, tanggal_selesai = periode

        # Rekap satu kali per jadwal.
        # Presensi masuk dan pulang dapat tersimpan sebagai dua baris.
        cur.execute("""
            WITH jadwal AS (
                SELECT
                    j.hr_jadwal_id,
                    j.hr_jadwal_tanggal,

                    BOOL_OR(pr.hr_presensi_id IS NOT NULL)
                        AS ada_presensi,

                    BOOL_OR(pr.hr_status_presensi_id = 1)
                        AS hadir,

                    BOOL_OR(pr.hr_status_presensi_id = 2)
                        AS izin,

                    BOOL_OR(pr.hr_status_presensi_id = 3)
                        AS sakit,

                    BOOL_OR(pr.hr_status_presensi_id = 5)
                        AS cuti,

                    MAX(
                        CASE
                            WHEN pr.hr_jenis_presensi_id = 1
                            THEN COALESCE(
                                pr.hr_presensi_terlambat_detik,
                                0
                            )
                            ELSE 0
                        END
                    ) AS terlambat_detik

                FROM public.hr_jadwal_trx j

                LEFT JOIN public.hr_presensi_trx pr
                    ON pr.hr_jadwal_id = j.hr_jadwal_id
                   AND pr.pegawai_id = j.pegawai_id

                WHERE j.pegawai_id = %s
                  AND j.hr_jadwal_tanggal BETWEEN %s AND %s

                GROUP BY
                    j.hr_jadwal_id,
                    j.hr_jadwal_tanggal
            )

            SELECT
                COUNT(*) FILTER (
                    WHERE ada_presensi
                      AND hadir
                ) AS jumlah_hadir,

                COUNT(*) FILTER (
                    WHERE ada_presensi
                      AND NOT hadir
                      AND izin
                ) AS jumlah_izin,

                COUNT(*) FILTER (
                    WHERE ada_presensi
                      AND NOT hadir
                      AND NOT izin
                      AND sakit
                ) AS jumlah_sakit,

                COUNT(*) FILTER (
                    WHERE ada_presensi
                      AND NOT hadir
                      AND NOT izin
                      AND NOT sakit
                      AND cuti
                ) AS jumlah_cuti,

                COUNT(*) FILTER (
                    WHERE NOT ada_presensi
                ) AS jumlah_alpa,

                COUNT(*) AS jumlah_jadwal,

                COUNT(*) FILTER (
                    WHERE hadir
                      AND terlambat_detik > 0
                      AND terlambat_detik < 60
                ) AS jumlah_terlambat_kurang_1_menit,

                COUNT(*) FILTER (
                    WHERE hadir
                      AND terlambat_detik >= 60
                      AND terlambat_detik <= 900
                ) AS jumlah_terlambat_lebih_1_menit,

                COUNT(*) FILTER (
                    WHERE hadir
                      AND terlambat_detik > 900
                ) AS jumlah_terlambat_lebih_15_menit

            FROM jadwal
        """, (
            pegawai_id,
            tanggal_mulai,
            tanggal_selesai
        ))

        rekap = cur.fetchone()

        # Cari presensi tanpa jadwal yang waktunya masuk periode.
        cur.execute("""
            SELECT EXISTS (
                SELECT 1
                FROM public.hr_presensi_trx pr
                WHERE pr.pegawai_id = %s
                  AND pr.hr_jadwal_id IS NULL
                  AND (
                      pr.hr_presensi_jam_masuk::date
                          BETWEEN %s AND %s
                      OR
                      pr.hr_presensi_jam_pulang::date
                          BETWEEN %s AND %s
                  )
            )
        """, (
            pegawai_id,
            tanggal_mulai,
            tanggal_selesai,
            tanggal_mulai,
            tanggal_selesai
        ))

        ada_presensi_belum_dijadwalkan = cur.fetchone()[0]

        data = {
            "pegawai_id": pegawai_id,
            "periode_id": periode_id,
            "tanggal_mulai": tanggal_mulai.isoformat(),
            "tanggal_selesai": tanggal_selesai.isoformat(),

            "jumlah_hadir": rekap[0] or 0,
            "jumlah_izin": rekap[1] or 0,
            "jumlah_sakit": rekap[2] or 0,
            "jumlah_cuti": rekap[3] or 0,
            "jumlah_alpa": rekap[4] or 0,
            "jumlah_jadwal": rekap[5] or 0,

            "jumlah_terlambat_kurang_1_menit": rekap[6] or 0,
            "jumlah_terlambat_lebih_1_menit": rekap[7] or 0,
            "jumlah_terlambat_lebih_15_menit": rekap[8] or 0,

            "ada_presensi_belum_dijadwalkan":
                ada_presensi_belum_dijadwalkan
        }

        return response_ok(
            data,
            "Rekap presensi berhasil diambil"
        )

    except Exception as e:
        return response_error(str(e), 500)

    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()


# =========================================================
# SIMPAN TRANSAKSI PENGAJUAN GAJI
# =========================================================
@pengajuan_gaji_api.route("/simpan", methods=["POST"])
def simpan_pengajuan_gaji():
    """
    Simpan pengajuan gaji per pegawai dan periode.

    Header:
        public.hr_pengajuan_gaji_trx

    Detail:
        public.hr_pengajuan_gaji_detail

    users_id:
        Diambil dari Flask session, bukan dari body request.

    Transaksi:
        Insert header + bulk insert detail dalam satu transaksi.
        Jika salah satu gagal, seluruh transaksi di-rollback.
    """

    conn = None
    cur = None

    try:
        # -------------------------------------------------
        # 1. Ambil user login dari session
        # -------------------------------------------------
        users_id = session.get("users_id")

        if not users_id:
            return response_error(
                "Session login tidak ditemukan. Silakan login kembali.",
                401
            )

        # -------------------------------------------------
        # 2. Baca dan validasi payload
        # -------------------------------------------------
        body = get_json()

        periode_id = body.get("hr_periode_gaji_id")
        pegawai_id = body.get("pegawai_id")
        detail = body.get("detail")

        potongan_terlambat = decimal_value(
            body.get("total_potongan_terlambat")
        )
        pph21 = decimal_value(body.get("pph21"))

        # Nilai total bruto dari ringkasan penggajian di JS.
        total_penerimaan_sebelum_potongan = decimal_value(
            body.get("total_penerimaan_sebelum_potongan")
        )

        if not periode_id:
            return response_error("Periode gaji wajib dipilih", 400)

        if not pegawai_id:
            return response_error("Pegawai wajib dipilih", 400)

        if not isinstance(detail, list) or not detail:
            return response_error(
                "Detail komponen gaji wajib berupa array dan tidak boleh kosong",
                400
            )

        if potongan_terlambat < 0:
            return response_error(
                "Potongan keterlambatan tidak boleh negatif",
                400
            )

        if pph21 < 0:
            return response_error("PPh 21 tidak boleh negatif", 400)

        if total_penerimaan_sebelum_potongan < 0:
            return response_error(
                "Total penerimaan sebelum potongan tidak boleh negatif",
                400
            )

        # Validasi tipe ID periode dan pegawai.
        try:
            periode_id = int(periode_id)
            pegawai_id = int(pegawai_id)
            users_id = int(users_id)
        except (TypeError, ValueError):
            return response_error(
                "ID periode, pegawai, atau user tidak valid",
                400
            )

        # Validasi detail di memory dahulu.
        # Belum ada perubahan database pada tahap ini.
        detail_valid = []
        komponen_ids = set()

        for nomor, item in enumerate(detail, start=1):
            if not isinstance(item, dict):
                return response_error(
                    f"Detail baris ke-{nomor} tidak valid",
                    400
                )

            komponen_id = item.get("hr_komponen_gaji_id")

            if komponen_id is None or komponen_id == "":
                return response_error(
                    f"hr_komponen_gaji_id wajib diisi pada detail baris ke-{nomor}",
                    400
                )

            try:
                komponen_id = int(komponen_id)
            except (TypeError, ValueError):
                return response_error(
                    f"ID komponen pada detail baris ke-{nomor} harus angka",
                    400
                )

            if komponen_id in komponen_ids:
                return response_error(
                    f"Komponen gaji ID {komponen_id} dikirim lebih dari sekali",
                    400
                )

            komponen_ids.add(komponen_id)

            # Gunakan parser ketat agar nilai nominal malformed
            # tidak diam-diam berubah menjadi 0.
            qty_raw = item.get("qty", 1)
            nominal_raw = item.get("nominal", 0)

            try:
                qty = Decimal(str(qty_raw))
                nominal = Decimal(str(nominal_raw))
            except (InvalidOperation, TypeError, ValueError):
                return response_error(
                    f"Qty atau nominal detail baris ke-{nomor} tidak valid",
                    400
                )

            if not qty.is_finite() or not nominal.is_finite():
                return response_error(
                    f"Qty atau nominal detail baris ke-{nomor} tidak valid",
                    400
                )

            if qty < 0 or nominal < 0:
                return response_error(
                    f"Qty dan nominal detail baris ke-{nomor} tidak boleh negatif",
                    400
                )

            detail_valid.append({
                "hr_komponen_gaji_id": komponen_id,
                "qty": qty,
                "nominal": nominal
            })

        # -------------------------------------------------
        # 3. Buka koneksi dan validasi referensi
        # -------------------------------------------------
        conn = get_db()
        cur = conn.cursor()

        # Pastikan user dari session masih terdaftar.
        cur.execute("""
            SELECT users_id
            FROM public.users_mst
            WHERE users_id = %s
        """, (users_id,))

        if not cur.fetchone():
            return response_error(
                "User pada session tidak ditemukan",
                401
            )

        cur.execute("""
            SELECT hr_periode_gaji_id
            FROM public.hr_periode_gaji_mst
            WHERE hr_periode_gaji_id = %s
        """, (periode_id,))

        if not cur.fetchone():
            return response_error("Periode gaji tidak ditemukan", 404)

        cur.execute("""
            SELECT pegawai_id
            FROM public.pegawai_mst
            WHERE pegawai_id = %s
        """, (pegawai_id,))

        if not cur.fetchone():
            return response_error("Pegawai tidak ditemukan", 404)

        # -------------------------------------------------
        # 4. Validasi seluruh komponen dalam satu query
        # -------------------------------------------------
        cur.execute("""
            SELECT
                hr_komponen_gaji_id,
                penerimaan
            FROM public.hr_komponen_gaji_mst
            WHERE is_active = TRUE
              AND hr_komponen_gaji_id = ANY(%s)
        """, (list(komponen_ids),))

        komponen_master = {
            row[0]: bool(row[1])
            for row in cur.fetchall()
        }

        komponen_tidak_valid = (
            komponen_ids - set(komponen_master.keys())
        )

        if komponen_tidak_valid:
            return response_error(
                "Komponen tidak ditemukan atau tidak aktif: "
                + ", ".join(
                    str(item)
                    for item in sorted(komponen_tidak_valid)
                ),
                400
            )

        # -------------------------------------------------
        # 5. Hitung total berdasarkan master komponen
        # -------------------------------------------------
        # penerimaan=True  -> total penerimaan komponen
        # penerimaan=False -> total potongan komponen
        #
        # Total penerimaan sebelum potongan diambil dari nilai
        # ringkasan JS yang dikirim melalui payload.
        #
        # Potongan keterlambatan dan PPh21 tetap terpisah
        # pada header dan dikurangkan dari gaji bersih.
        # -------------------------------------------------
        total_penerimaan = Decimal("0")
        total_potongan = Decimal("0")

        for item in detail_valid:
            komponen_id = item["hr_komponen_gaji_id"]
            nominal = item["nominal"]

            if komponen_master[komponen_id]:
                total_penerimaan += nominal
            else:
                total_potongan += nominal

        gaji_bersih = (
            total_penerimaan_sebelum_potongan
            - total_potongan
            - potongan_terlambat
            - pph21
        )

        # -------------------------------------------------
        # 6. Insert header
        # -------------------------------------------------
        cur.execute("""
            INSERT INTO public.hr_pengajuan_gaji_trx (
                hr_periode_gaji_id,
                pegawai_id,
                users_id,
                total_penerimaan,
                total_penerimaan_sebelum_potongan,
                total_potongan,
                total_potongan_terlambat,
                pph21,
                gaji_bersih,
                created_at,
                created_by
            )
            VALUES (
                %s, %s, %s, %s, %s, %s, %s, %s, %s,
                CURRENT_TIMESTAMP, %s
            )
            RETURNING hr_pengajuan_gaji_id
        """, (
            periode_id,
            pegawai_id,
            users_id,
            total_penerimaan,
            total_penerimaan_sebelum_potongan,
            total_potongan,
            potongan_terlambat,
            pph21,
            gaji_bersih,
            users_id
        ))

        pengajuan_gaji_id = cur.fetchone()[0]

        # -------------------------------------------------
        # 7. Bulk insert detail
        # -------------------------------------------------
        # Semua detail tetap disimpan seperti sebelumnya.
        detail_values = [
            (
                pengajuan_gaji_id,
                item["hr_komponen_gaji_id"],
                item["qty"],
                item["nominal"]
            )
            for item in detail_valid
        ]

        cur.executemany("""
            INSERT INTO public.hr_pengajuan_gaji_detail (
                hr_pengajuan_gaji_id,
                hr_komponen_gaji_id,
                qty,
                nominal,
                created_at
            )
            VALUES (%s, %s, %s, %s, CURRENT_TIMESTAMP)
        """, detail_values)

        # -------------------------------------------------
        # 8. Commit jika header dan semua detail berhasil
        # -------------------------------------------------
        conn.commit()

        return response_ok(
            {
                "hr_pengajuan_gaji_id": pengajuan_gaji_id,
                "hr_periode_gaji_id": periode_id,
                "pegawai_id": pegawai_id,
                "users_id": users_id,
                "total_penerimaan": decimal_to_number(
                    total_penerimaan
                ),
                "total_penerimaan_sebelum_potongan": decimal_to_number(
                    total_penerimaan_sebelum_potongan
                ),
                "total_potongan": decimal_to_number(
                    total_potongan
                ),
                "total_potongan_terlambat": decimal_to_number(
                    potongan_terlambat
                ),
                "pph21": decimal_to_number(pph21),
                "gaji_bersih": decimal_to_number(gaji_bersih)
            },
            "Pengajuan gaji berhasil disimpan",
            201
        )

    except Exception as e:
        # Jika insert header/detail gagal, batalkan semuanya.
        if conn:
            conn.rollback()

        # Unique constraint pada (periode, pegawai)
        # mencegah pengajuan ganda untuk periode yang sama.
        constraint_name = None

        try:
            constraint_name = e.diag.constraint_name
        except AttributeError:
            pass

        if constraint_name == "uq_pengajuan_gaji_periode_pegawai":
            return response_error(
                "Pengajuan gaji pegawai untuk periode ini sudah tersimpan",
                409
            )

        # Catat detail exception di log server,
        # jangan tampilkan pesan SQL/database mentah ke pengguna.
        import logging
        logging.exception("Gagal menyimpan pengajuan gaji")

        return response_error(
            "Terjadi kesalahan saat menyimpan pengajuan gaji",
            500
        )

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()


# =========================================================
# DAFTAR TRANSAKSI PENGAJUAN GAJI
# =========================================================

@pengajuan_gaji_api.route("/transaksi", methods=["GET"])
def get_transaksi_pengajuan_gaji():
    """
    Mengambil transaksi pengajuan gaji berdasarkan periode.
    JOIN ke master periode dan master pegawai.
    """

    conn = None
    cur = None

    try:
        # Periode dipilih dari dropdown UI.
        periode_id = request.args.get(
            "hr_periode_gaji_id",
            type=int
        )

        if not periode_id:
            return response_error(
                "hr_periode_gaji_id wajib diisi",
                400
            )

        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                trx.hr_pengajuan_gaji_id,
                trx.hr_periode_gaji_id,
                pg.nama_periode,

                trx.pegawai_id,
                p.nama_lengkap,
                p.nip,

                trx.total_penerimaan_sebelum_potongan,
                trx.total_potongan_terlambat,

                (
                    trx.total_penerimaan_sebelum_potongan
                    - trx.total_potongan_terlambat
                ) AS penerimaan_setelah_potongan_terlambat,

                trx.total_potongan,
                trx.pph21,
                trx.gaji_bersih,

                trx.created_at

            FROM public.hr_pengajuan_gaji_trx trx

            INNER JOIN public.hr_periode_gaji_mst pg
                ON pg.hr_periode_gaji_id =
                   trx.hr_periode_gaji_id

            INNER JOIN public.pegawai_mst p
                ON p.pegawai_id = trx.pegawai_id

            WHERE trx.hr_periode_gaji_id = %s

            ORDER BY
                p.nama_lengkap ASC,
                trx.hr_pengajuan_gaji_id DESC
        """, (periode_id,))

        rows = cur.fetchall()

        data = []

        for row in rows:
            data.append({
                "hr_pengajuan_gaji_id": row[0],
                "hr_periode_gaji_id": row[1],
                "nama_periode": row[2],

                "pegawai_id": row[3],
                "nama_pegawai": row[4],
                "nip": row[5],

                "total_penerimaan_sebelum_potongan":
                    decimal_to_number(row[6]),

                "total_potongan_terlambat":
                    decimal_to_number(row[7]),

                "penerimaan_setelah_potongan_terlambat":
                    decimal_to_number(row[8]),

                "total_potongan":
                    decimal_to_number(row[9]),

                "pph21":
                    decimal_to_number(row[10]),

                "gaji_bersih":
                    decimal_to_number(row[11]),

                "created_at":
                    row[12].isoformat() if row[12] else None,

                # Status sementara berdasarkan keberadaan transaksi.
                "status": "Sudah Diajukan"
            })

        return response_ok(
            data,
            "Data transaksi pengajuan gaji berhasil diambil"
        )

    except Exception:
        import logging
        logging.exception(
            "Gagal mengambil transaksi pengajuan gaji"
        )

        return response_error(
            "Gagal mengambil data transaksi pengajuan gaji",
            500
        )

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()


# =========================================================
# DETAIL SLIP PENGAJUAN GAJI
# GET /api/hrd/pengajuan_gaji/transaksi/<pengajuan_gaji_id>
# =========================================================

@pengajuan_gaji_api.route(
    "/transaksi/<int:pengajuan_gaji_id>",
    methods=["GET"]
)
def get_detail_transaksi_pengajuan_gaji(pengajuan_gaji_id):
    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # -------------------------------------------------
        # 1. Ambil header pengajuan + data pegawai + periode
        # -------------------------------------------------
        cur.execute("""
            SELECT
                trx.hr_pengajuan_gaji_id,
                trx.hr_periode_gaji_id,
                pg.nama_periode,
                pg.tanggal_mulai,
                pg.tanggal_selesai,

                trx.pegawai_id,
                p.nama_lengkap,
                p.nip,
                p.nik,
                p.tempat_lahir,
                p.tanggal_lahir,
                p.jenis_kelamin,
                p.alamat,
                p.no_hp,
                p.email,
                p.status_pegawai,

                j.nama_jabatan,
                pr.nama_profesi,
                r.ruangan_nama,

                trx.users_id,
                trx.total_penerimaan,
                trx.total_penerimaan_sebelum_potongan,
                trx.total_potongan,
                trx.total_potongan_terlambat,
                trx.pph21,
                trx.gaji_bersih,
                trx.created_at,
                trx.created_by

            FROM public.hr_pengajuan_gaji_trx trx

            INNER JOIN public.hr_periode_gaji_mst pg
                ON pg.hr_periode_gaji_id = trx.hr_periode_gaji_id

            INNER JOIN public.pegawai_mst p
                ON p.pegawai_id = trx.pegawai_id

            LEFT JOIN public.jabatan_mst j
                ON j.jabatan_id = p.jabatan_id

            LEFT JOIN public.profesi_mst pr
                ON pr.profesi_id = p.profesi_id

            LEFT JOIN public.ruangan_mst r
                ON r.ruangan_id = p.ruangan_id

            WHERE trx.hr_pengajuan_gaji_id = %s
        """, (pengajuan_gaji_id,))

        header = cur.fetchone()

        if not header:
            return response_error(
                "Data pengajuan gaji tidak ditemukan",
                404
            )

        pegawai_id = header[5]
        periode_id = header[1]
        tanggal_mulai = header[3]
        tanggal_selesai = header[4]

        # -------------------------------------------------
        # 2. Ambil detail komponen gaji yang tersimpan
        # -------------------------------------------------
        cur.execute("""
            SELECT
                d.hr_pengajuan_gaji_detail_id,
                d.hr_komponen_gaji_id,
                k.kode_gaji,
                k.nama_gaji,
                k.tipe_komponen,
                k.penerimaan,
                k.satuan_perhitungan,
                d.qty,
                d.nominal

            FROM public.hr_pengajuan_gaji_detail d

            LEFT JOIN public.hr_komponen_gaji_mst k
                ON k.hr_komponen_gaji_id = d.hr_komponen_gaji_id

            WHERE d.hr_pengajuan_gaji_id = %s

            ORDER BY
                k.penerimaan DESC NULLS LAST,
                k.kode_gaji ASC,
                d.hr_pengajuan_gaji_detail_id ASC
        """, (pengajuan_gaji_id,))

        detail_rows = cur.fetchall()

        rincian = []

        for row in detail_rows:
            rincian.append({
                "hr_pengajuan_gaji_detail_id": row[0],
                "hr_komponen_gaji_id": row[1],
                "kode_gaji": row[2],
                "nama_gaji": row[3],
                "tipe_komponen": row[4],
                "penerimaan": row[5],
                "satuan_perhitungan": row[6],
                "qty": decimal_to_number(decimal_value(row[7])),
                "nominal": decimal_to_number(decimal_value(row[8]))
            })

        # -------------------------------------------------
        # 3. Rekap presensi untuk rentang periode pengajuan
        #    Menghitung ulang dari jadwal dan presensi.
        # -------------------------------------------------
        cur.execute("""
            WITH presensi_per_jadwal AS (
                SELECT
                    j.hr_jadwal_id,

                    BOOL_OR(
                        pr.hr_status_presensi_id = 1
                    ) AS hadir,

                    BOOL_OR(
                        pr.hr_status_presensi_id = 2
                    ) AS izin,

                    BOOL_OR(
                        pr.hr_status_presensi_id = 3
                    ) AS sakit,

                    BOOL_OR(
                        pr.hr_status_presensi_id = 5
                    ) AS cuti,

                    MAX(
                        CASE
                            WHEN pr.hr_jenis_presensi_id = 1
                            THEN COALESCE(
                                pr.hr_presensi_terlambat_detik,
                                0
                            )
                            ELSE 0
                        END
                    ) AS terlambat_detik,

                    COUNT(pr.hr_presensi_id) AS jumlah_presensi

                FROM public.hr_jadwal_trx j

                LEFT JOIN public.hr_presensi_trx pr
                    ON pr.hr_jadwal_id = j.hr_jadwal_id
                   AND pr.pegawai_id = j.pegawai_id

                WHERE j.pegawai_id = %s
                  AND j.hr_jadwal_tanggal::date
                      BETWEEN %s AND %s

                GROUP BY j.hr_jadwal_id
            )

            SELECT
                COUNT(*) AS jumlah_jadwal,

                COUNT(*) FILTER (
                    WHERE hadir IS TRUE
                ) AS jumlah_hadir,

                COUNT(*) FILTER (
                    WHERE hadir IS NOT TRUE
                      AND izin IS TRUE
                ) AS jumlah_izin,

                COUNT(*) FILTER (
                    WHERE hadir IS NOT TRUE
                      AND izin IS NOT TRUE
                      AND sakit IS TRUE
                ) AS jumlah_sakit,

                COUNT(*) FILTER (
                    WHERE hadir IS NOT TRUE
                      AND izin IS NOT TRUE
                      AND sakit IS NOT TRUE
                      AND cuti IS TRUE
                ) AS jumlah_cuti,

                COUNT(*) FILTER (
                    WHERE COALESCE(jumlah_presensi, 0) = 0
                ) AS jumlah_alpa,

                COUNT(*) FILTER (
                    WHERE hadir IS TRUE
                      AND terlambat_detik BETWEEN 1 AND 59
                ) AS terlambat_kurang_1_menit,

                COUNT(*) FILTER (
                    WHERE hadir IS TRUE
                      AND terlambat_detik BETWEEN 60 AND 900
                ) AS terlambat_1_sampai_15_menit,

                COUNT(*) FILTER (
                    WHERE hadir IS TRUE
                      AND terlambat_detik > 900
                ) AS terlambat_lebih_15_menit

            FROM presensi_per_jadwal
        """, (
            pegawai_id,
            tanggal_mulai,
            tanggal_selesai
        ))

        presensi = cur.fetchone()

        # -------------------------------------------------
        # 4. Bentuk response
        # -------------------------------------------------
        data = {
            "pengajuan": {
                "hr_pengajuan_gaji_id": header[0],
                "hr_periode_gaji_id": header[1],
                "users_id": header[19],
                "created_at": (
                    header[26].isoformat()
                    if header[26] else None
                ),
                "created_by": header[27],
                "status": "Sudah Diajukan"
            },

            "periode": {
                "hr_periode_gaji_id": header[1],
                "nama_periode": header[2],
                "tanggal_mulai": (
                    header[3].isoformat()
                    if header[3] else None
                ),
                "tanggal_selesai": (
                    header[4].isoformat()
                    if header[4] else None
                )
            },

            "pegawai": {
                "pegawai_id": header[5],
                "nama_pegawai": header[6],
                "nip": header[7],
                "nik": header[8],
                "tempat_lahir": header[9],
                "tanggal_lahir": (
                    header[10].isoformat()
                    if header[10] else None
                ),
                "jenis_kelamin": header[11],
                "alamat": header[12],
                "no_hp": header[13],
                "email": header[14],
                "status_pegawai": header[15],
                "nama_jabatan": header[16],
                "nama_profesi": header[17],
                "ruangan_nama": header[18]
            },

            "rincian": rincian,

            "ringkasan": {
                "total_penerimaan": decimal_to_number(
                    decimal_value(header[20])
                ),
                "total_penerimaan_sebelum_potongan": decimal_to_number(
                    decimal_value(header[21])
                ),
                "total_potongan": decimal_to_number(
                    decimal_value(header[22])
                ),
                "total_potongan_terlambat": decimal_to_number(
                    decimal_value(header[23])
                ),
                "pph21": decimal_to_number(
                    decimal_value(header[24])
                ),
                "gaji_bersih": decimal_to_number(
                    decimal_value(header[25])
                )
            },

            "rekap_presensi": {
                "pegawai_id": pegawai_id,
                "hr_periode_gaji_id": periode_id,
                "tanggal_mulai": (
                    tanggal_mulai.isoformat()
                    if tanggal_mulai else None
                ),
                "tanggal_selesai": (
                    tanggal_selesai.isoformat()
                    if tanggal_selesai else None
                ),

                "jumlah_jadwal": presensi[0] or 0,
                "jumlah_hadir": presensi[1] or 0,
                "jumlah_izin": presensi[2] or 0,
                "jumlah_sakit": presensi[3] or 0,
                "jumlah_cuti": presensi[4] or 0,
                "jumlah_alpa": presensi[5] or 0,

                "terlambat_kurang_1_menit": presensi[6] or 0,
                "terlambat_1_sampai_15_menit": presensi[7] or 0,
                "terlambat_lebih_15_menit": presensi[8] or 0
            }
        }

        return response_ok(
            data,
            "Detail slip pengajuan gaji berhasil diambil"
        )

    except Exception:
        import logging
        logging.exception(
            "Gagal mengambil detail slip pengajuan gaji"
        )

        return response_error(
            "Gagal mengambil detail slip pengajuan gaji",
            500
        )

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()