# routes/api/klinik/daftar_pasien.py

from flask import Blueprint, request, jsonify, session
from extensions.db import get_db
from datetime import datetime, timezone, timedelta
from routes.api.satu_sehat.oauth_satusehat import get_satusehat_config


from routes.api.satu_sehat.encounter_satusehat_inprogress import (
    create_encounter_inprogress_full_payload,
    put_encounter_inprogress_to_satusehat
)



daftar_pasien_icu = Blueprint("daftar_pasien_icu", __name__)

# ==============================
# AMBIL RUANGAN AKSES ROLE
# ==============================
def get_ruangan_access(role_id):
    conn = get_db()
    cur = conn.cursor()
    cur.execute("""
        SELECT ruangan_id
        FROM role_klinik_map
        WHERE role_id = %s
    """, (role_id,))
    rows = cur.fetchall()
    cur.close()
    conn.close()
    return [r[0] for r in rows]


# ==============================
# LIST PASIEN KLINIK
# ==============================
@daftar_pasien_icu.route("/api/icu/pasien", methods=["GET"])
def get_pasien_icu():
    if "role_id" not in session:
        return jsonify([])

    role_id = session["role_id"]
    akses_ruangan = get_ruangan_access(role_id)

    if not akses_ruangan:
        return jsonify([])

    cari = request.args.get("search", "").strip()
    ruangan = request.args.get("ruangan", "").strip()
    dokter = request.args.get("dokter", "").strip()
    start_date = request.args.get("start_date", "")
    end_date = request.args.get("end_date", "")

    # 🔥 TAMBAHAN SORT (AMAN)
    sort_antrian = request.args.get("sort_antrian", "asc").lower()

    if sort_antrian not in ("asc", "desc"):
        sort_antrian = "asc"

    query = """
        SELECT 
            kit.kunjungan_inap_id,
            kit.kunjungan_id,

            p.pasien_id,

            k.nomor_antrian,
            k.nomor_kunjungan,

            r.ruangan_nama,

            p.no_rm,
            p.nama_lengkap,

            TRIM(
                COALESCE(d.gelar_depan || ' ', '') ||
                d.nama_dokter ||
                COALESCE(' ' || d.gelar_belakang, '')
            ) AS nama_dokter,

            COALESCE(cb.cara_bayar_nama, '-') AS cara_bayar,
            COALESCE(pen.penjamin_nama, '-') AS penjamin,

            COALESCE(k.status_antrian, '-') AS status_antrian,

            TO_CHAR(k.tanggal_kunjungan, 'YYYY-MM-DD HH24:MI:SS') AS tanggal_kunjungan,

            kit.ruangan_id,
            kit.dpjp1_id,

            k.cara_bayar_id,

            r.kelas_pelayanan_id,
            r.instalasi_id,

            k.penjamin_id

        FROM kunjungan_trx k

        JOIN pasien_mst p
            ON p.pasien_id = k.pasien_id

        JOIN kunjungan_inap_trx kit
            ON kit.kunjungan_inap_id = k.kunjungan_inap_id

        JOIN ruangan_mst r
            ON r.ruangan_id = kit.ruangan_id

        JOIN cara_bayar_mst cb
            ON cb.cara_bayar_id = k.cara_bayar_id

        -- 🔥 DOKTER RAWAT icu
        LEFT JOIN dokter_mst d
            ON d.dokter_id = kit.dpjp1_id

        LEFT JOIN penjamin_mst pen
            ON pen.penjamin_id = k.penjamin_id

        WHERE k.batal_periksa_id IS NULL
          AND r.instalasi_id = 6
          AND kit.ruangan_id = ANY(%s)
    """

    params = [akses_ruangan]

    if ruangan:
        query += " AND kit.ruangan_id = %s"
        params.append(ruangan)

    # 🔥 FILTER DOKTER RAWAT icu
    if dokter:
        query += " AND kit.dpjp1_id = %s"
        params.append(dokter)

    if start_date and end_date:
        query += " AND DATE(kit.tanggal_inap) BETWEEN %s AND %s"
        params.extend([start_date, end_date])

    if cari:
        like = f"%{cari}%"

        query += """
            AND (
                p.no_rm ILIKE %s
                OR p.nama_lengkap ILIKE %s
                OR k.nomor_kunjungan ILIKE %s
            )
        """

        params.extend([like, like, like])

    # 🔥 ORDER
    query += f"""
        ORDER BY
            kit.tanggal_inap,
            k.nomor_antrian {sort_antrian.upper()}
        LIMIT 500
    """

    conn = get_db()
    cur = conn.cursor()

    cur.execute(query, tuple(params))

    rows = cur.fetchall()

    cur.close()
    conn.close()

    return jsonify([
        {
            "kunjungan_inap_id": r[0],
            "kunjungan_id": r[1],

            "pasien_id": r[2],

            "nomor_antrian": r[3],
            "nomor_kunjungan": r[4],

            "ruangan": r[5],

            "no_rm": r[6],
            "nama_lengkap": r[7],

            "dokter": r[8],

            "carabayar": r[9],
            "penjamin": r[10],

            "status_antrian": r[11],

            "tanggal": r[12],

            "ruangan_id": r[13],
            "dokter_id": r[14],

            "cara_bayar_id": r[15],

            "kelas_pelayanan_id": r[16],
            "instalasi_id": r[17],

            "penjamin_id": r[18]
        }
        for r in rows
    ])

# ==============================
# DROPDOWN FILTER
# ==============================
@daftar_pasien_icu.route("/api/icu/filter", methods=["GET"])
def get_filter_icu():
    if "role_id" not in session:
        return jsonify({"ruangan": [], "dokter": []})

    role_id = session["role_id"]
    akses_ruangan = get_ruangan_access(role_id)

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""SELECT ruangan_id, ruangan_nama 
                   FROM ruangan_mst 
                   WHERE instalasi_id  = '6' and ruangan_id = ANY(%s) ORDER BY ruangan_nama""", 
                   (akses_ruangan,))
    ruangan_data = [{"id": r[0], "nama": r[1]} for r in cur.fetchall()]

    # Jika belum ada mapping ruangan → dokter
    try:
        cur.execute("""SELECT DISTINCT d.dokter_id, d.nama_dokter 
                       FROM dokter_mst d
                       JOIN dokter_ruangan_map rdm ON rdm.dokter_id = d.dokter_id
                       WHERE rdm.ruangan_id = ANY(%s)
                       ORDER BY d.nama_dokter""", 
                       (akses_ruangan,))
        dokter_data = [{"id": d[0], "nama": d[1]} for d in cur.fetchall()]
    except:
        dokter_data = []

    cur.close()
    conn.close()

    return jsonify({"ruangan": ruangan_data, "dokter": dokter_data})

# ==============================
# SEARCH DIAGNOSA X
# ==============================
@daftar_pasien_icu.route("/api/diagnosa_x/search")
def search_diagnosa_x_icu():
    q = request.args.get("q", "").strip().lower()
    if not q:
        return jsonify([])

    conn = get_db()
    cur = conn.cursor()

    like = f"%{q}%"
    cur.execute("""
        SELECT diagnosa_x_id, diagnosa_x_kode, diagnosa_x_nama
        FROM diagnosa_x_mst
        WHERE status = TRUE
        AND (LOWER(diagnosa_x_kode) LIKE %s OR LOWER(diagnosa_x_nama) LIKE %s)
        ORDER BY diagnosa_x_kode ASC
        LIMIT 20
    """, (like, like))

    rows = cur.fetchall()
    cur.close()
    conn.close()

    return jsonify([
        {"id": r[0], "kode": r[1], "nama": r[2]} for r in rows
    ])


# ==============================
# SEARCH DIAGNOSA IX
# ==============================
@daftar_pasien_icu.route("/api/diagnosa_ix/search")
def search_diagnosa_ix_icu():
    q = request.args.get("q", "").strip().lower()
    if not q:
        return jsonify([])

    conn = get_db()
    cur = conn.cursor()

    like = f"%{q}%"
    cur.execute("""
        SELECT diagnosa_ix_id, diagnosa_ix_kode, diagnosa_ix_nama
        FROM diagnosa_ix_mst
        WHERE status = TRUE
        AND (LOWER(diagnosa_ix_kode) LIKE %s OR LOWER(diagnosa_ix_nama) LIKE %s)
        ORDER BY diagnosa_ix_kode ASC
        LIMIT 20
    """, (like, like))

    rows = cur.fetchall()
    cur.close()
    conn.close()

    return jsonify([
        {"id": r[0], "kode": r[1], "nama": r[2]} for r in rows
    ])

# ==============================
# SEARCH OBAT AUTOCOMPLETE
# ==============================
@daftar_pasien_icu.route("/api/obat/search", methods=["GET"])
def search_obat_icu():
    keyword = request.args.get("q", "").strip()

    conn = get_db()
    cur = conn.cursor()

    query = """
        SELECT 
            o.obat_id,
            o.nama_obat,
            o.kekuatan,
            o.satuan_kekuatan,
            COALESCE(SUM(b.qty_sisa), 0) AS stok_apotek
        FROM obat_mst o
        LEFT JOIN obat_batch_stok b 
            ON b.obat_id = o.obat_id
            AND b.ruangan_id = 4
            AND b.status = TRUE
        WHERE o.nama_obat ILIKE %s
        GROUP BY o.obat_id, o.nama_obat,o.kekuatan,o.satuan_kekuatan
        ORDER BY o.nama_obat
        LIMIT 20;
    """

    cur.execute(query, ('%' + keyword + '%',))
    rows = cur.fetchall()
    cur.close()
    conn.close()

    return jsonify([
    {
        "id": r[0],
        "nama": r[1],
        "kekuatan": r[2],
        "satuan_kekuatan": r[3],
        "stok": int(r[4])
    }
    for r in rows
])



@daftar_pasien_icu.route("/api/icu/kunjungan/masuk_pemeriksaan", methods=["POST"])
def masuk_pemeriksaan_icu():
    data = request.json or {}
    kunjungan_id = data.get("kunjungan_id")

    if not kunjungan_id:
        return jsonify({"success": False, "msg": "kunjungan_id wajib"}), 400

    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute(
            """
            SELECT
                k.satusehat_encounter_id,
                k.satusehat_inprogress_at,
                k.tanggal_kunjungan,
                k.nomor_kunjungan        AS registration_id,
                p.satusehat_id           AS patient_id,
                p.nama_lengkap           AS patient_name,
                d.satusehat_id           AS practitioner_id,
                d.nama_dokter            AS practitioner_name,
                r.satusehat_id           AS location_id,
                r.ruangan_nama           AS location_name
            FROM kunjungan_trx k
            JOIN pasien_mst  p ON p.pasien_id  = k.pasien_id
            JOIN dokter_mst  d ON d.dokter_id  = k.dokter_id
            JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
            WHERE k.kunjungan_id = %s
            """,
            (kunjungan_id,),
        )

        row = cur.fetchone()
        if not row:
            return jsonify({"success": False, "msg": "Kunjungan tidak ditemukan"}), 404

        (
            encounter_id,
            inprogress_at,
            arrived_at,
            registration_id,
            patient_id,
            patient_name,
            practitioner_id,
            practitioner_name,
            location_id,
            location_name,
        ) = row

        if not encounter_id:
            return jsonify({"success": False, "msg": "Encounter SATUSEHAT belum ada"}), 400

        if inprogress_at:
            return jsonify({"success": True, "msg": "Sudah masuk pemeriksaan"})

        # =====================================================
        # ⏱️ NORMALISASI WAKTU (INI KUNCI BIAR SATUSEHAT TERIMA)
        # =====================================================
        now_dt = datetime.now(timezone.utc)

        # arrived_at dari DB
        if isinstance(arrived_at, datetime):
            if arrived_at.tzinfo is None:
                arrived_at = arrived_at.replace(tzinfo=timezone.utc)
        else:
            # kalau DATE (tanpa jam)
            arrived_at = datetime.combine(
                arrived_at,
                datetime.min.time(),
                tzinfo=timezone.utc
            )

        # 🔥 RULE SATUSEHAT: arrived_at HARUS < inprogress_at
        if arrived_at >= now_dt:
            arrived_at = now_dt - timedelta(minutes=1)

        arrived_at_iso = arrived_at.isoformat()
        now_iso = now_dt.isoformat()

        # =====================================================
        # ORG ID (WAJIB)
        # =====================================================
        config = get_satusehat_config()
        org_id = config["organization_id"]

        # =====================================================
        # PAYLOAD SATUSEHAT
        # =====================================================
        payload = create_encounter_inprogress_full_payload(
            encounter_id=encounter_id,
            registration_id=registration_id,
            org_id=org_id,
            patient_id=patient_id,
            patient_name=patient_name,
            practitioner_id=practitioner_id,
            practitioner_name=practitioner_name,
            location_id=location_id,
            location_name=location_name,
            arrived_at=arrived_at_iso,
            inprogress_at=now_iso,
        )

        ok, resp = put_encounter_inprogress_to_satusehat(encounter_id, payload)
        if not ok:
            raise Exception(resp)

        # =====================================================
        # UPDATE DB LOKAL
        # =====================================================
        cur.execute(
            """
            UPDATE kunjungan_trx
            SET
                satusehat_inprogress_at = %s,
                satusehat_encounter_status = 'in-progress'
            WHERE kunjungan_id = %s
            """,
            (now_iso, kunjungan_id),
        )

        conn.commit()
        return jsonify({"success": True})

    except Exception as e:
        conn.rollback()
        print("[ERROR MASUK PEMERIKSAAN]", e)
        return jsonify({"success": False, "msg": "Gagal update SATUSEHAT"}), 500

    finally:
        cur.close()
        conn.close()


# ==============================
# RIWAYAT KUNJUNGAN PASIEN (POPUP)
# ==============================
@daftar_pasien_icu.route("/api/icu/pasien/<int:pasien_id>/riwayat", methods=["GET"])
def riwayat_kunjungan_pasien(pasien_id):
    if "role_id" not in session:
        return jsonify([])

    exclude_kunjungan_id = request.args.get("exclude_kunjungan_id")

    conn = get_db()
    cur = conn.cursor()

    try:
        query = """
            SELECT
                k.kunjungan_id,
                k.nomor_kunjungan,
                TO_CHAR(k.tanggal_kunjungan, 'YYYY-MM-DD') AS tanggal_kunjungan,
                r.ruangan_nama,
                TRIM(COALESCE(d.gelar_depan || ' ', '') || d.nama_dokter || COALESCE(' ' || d.gelar_belakang, '')) AS nama_dokter,

                -- cek apakah ada SOAP
                EXISTS (
                    SELECT 1 FROM soap_trx s
                    WHERE s.kunjungan_id = k.kunjungan_id
                ) AS ada_soap,

                -- ringkasan diagnosa (ICD-10 utama saja)
                (
                    SELECT string_agg(dx.diagnosa_x_nama, ', ')
                    FROM soap_trx s
                    JOIN soap_diagnosa_icd10_trx sd ON sd.soap_id = s.soap_id
                    JOIN diagnosa_x_mst dx ON dx.diagnosa_x_id = sd.diagnosa_x_id
                    WHERE s.kunjungan_id = k.kunjungan_id
                      AND sd.kelompok = 'utama'
                ) AS diagnosa_utama

            FROM kunjungan_trx k
            JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
            LEFT JOIN dokter_mst d ON d.dokter_id = k.dokter_id
            WHERE k.pasien_id = %s
              AND k.batal_periksa_id IS NULL
        """

        params = [pasien_id]

        if exclude_kunjungan_id:
            query += " AND k.kunjungan_id <> %s"
            params.append(exclude_kunjungan_id)

        query += " ORDER BY k.tanggal_kunjungan DESC LIMIT 50"

        cur.execute(query, tuple(params))
        rows = cur.fetchall()

        return jsonify([
            {
                "kunjungan_id": r[0],
                "nomor_kunjungan": r[1],   # 🔥 INI
                "tanggal": r[2],
                "ruangan": r[3],
                "dokter": r[4],
                "ada_soap": bool(r[5]),
                "diagnosa": r[6] or "-"
            }
            for r in rows
        ])

    except Exception as e:
        print("[ERROR RIWAYAT KUNJUNGAN]", e)
        return jsonify([]), 500

    finally:
        cur.close()
        conn.close()


@daftar_pasien_icu.route("/api/icu/pasien/export_excel", methods=["GET"])
def export_excel_pasien_icu():
    import pandas as pd
    from io import BytesIO
    from flask import send_file

    conn = get_db()
    cur = conn.cursor()

    search = request.args.get("search","").strip()
    ruangan = request.args.get("ruangan")
    dokter = request.args.get("dokter")
    start_date = request.args.get("start_date")
    end_date = request.args.get("end_date")

    query = """
        SELECT 
            k.nomor_antrian,
            k.nomor_kunjungan,
            p.no_rm,
            p.nama_lengkap,
            r.ruangan_nama,
            d.nama_dokter,
            pen.penjamin_nama,
            k.status_antrian,
            k.tanggal_kunjungan
        FROM kunjungan_trx k
        JOIN pasien_mst p ON p.pasien_id = k.pasien_id
        JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
        LEFT JOIN dokter_mst d ON d.dokter_id = k.dokter_id
        LEFT JOIN penjamin_mst pen ON pen.penjamin_id = k.penjamin_id
        WHERE DATE(k.tanggal_kunjungan) BETWEEN %s AND %s
    """

    params = [start_date, end_date]

    if ruangan:
        query += " AND k.ruangan_id=%s"
        params.append(ruangan)

    if dokter:
        query += " AND k.dokter_id=%s"
        params.append(dokter)

    if search:
        query += """
        AND (
            p.no_rm ILIKE %s
            OR p.nama_lengkap ILIKE %s
            OR k.nomor_kunjungan ILIKE %s
        )
        """
        like=f"%{search}%"
        params.extend([like,like,like])

    query += " ORDER BY k.tanggal_kunjungan,k.nomor_antrian ASC"

    cur.execute(query, params)

    columns = [desc[0] for desc in cur.description]
    rows = cur.fetchall()

    df = pd.DataFrame(rows, columns=columns)

    output = BytesIO()

    with pd.ExcelWriter(output) as writer:
        df.to_excel(writer, index=False, sheet_name="Daftar Pasien")

    output.seek(0)

    return send_file(
        output,
        download_name="daftar_pasien_klinik.xlsx",
        as_attachment=True
    )

@daftar_pasien_icu.route("/api/master/cara-pulang_icu", methods=["GET"])
def get_cara_pulang_icu():
    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT 
                cara_pulang_id,
                cara_pulang_nama
            FROM cara_pulang_mst
            WHERE is_active = TRUE
            ORDER BY cara_pulang_nama
        """)

        rows = cur.fetchall()

        return jsonify([
            {
                "id": r[0],
                "nama": r[1]
            }
            for r in rows
        ])

    except Exception as e:
        print("[ERROR CARA PULANG]", e)
        return jsonify([]), 500

    finally:
        cur.close()
        conn.close()

@daftar_pasien_icu.route("/api/master/cara-pulang_icu/<int:cara_pulang_id>/kondisi", methods=["GET"])
def get_kondisi_cara_pulang_icu(cara_pulang_id):
    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT 
                cara_pulang_kondisi_id,
                cara_pulang_kondisi_nama
            FROM cara_pulang_kondisi_mst
            WHERE cara_pulang_id = %s
              AND is_active = TRUE
            ORDER BY cara_pulang_kondisi_nama
        """, (cara_pulang_id,))

        rows = cur.fetchall()

        return jsonify([
            {
                "id": r[0],
                "nama": r[1]
            }
            for r in rows
        ])

    except Exception as e:
        print("[ERROR KONDISI CARA PULANG]", e)
        return jsonify([]), 500

    finally:
        cur.close()
        conn.close()


# ==============================
# MASTER RUJUKAN KELUAR
# ==============================
@daftar_pasien_icu.route("/api/master/rujukan-keluar_icu", methods=["GET"])
def get_rujukan_keluar_icu():
    conn = get_db()
    cur = conn.cursor()

    jenis_id = request.args.get("jenis_id")

    try:
        query = """
            SELECT 
                r.rujukan_keluar_id,
                r.rujukan_keluar_nama,
                j.jenis_rujukan_nama
            FROM rujukan_keluar_mst r
            LEFT JOIN jenis_rujukan_mst j 
                ON r.jenis_rujukan_id = j.jenis_rujukan_id
            WHERE r.status = TRUE
        """

        params = []

        # 🔥 optional filter
        if jenis_id:
            query += " AND r.jenis_rujukan_id = %s"
            params.append(jenis_id)

        query += " ORDER BY r.rujukan_keluar_nama"

        cur.execute(query, tuple(params))
        rows = cur.fetchall()

        return jsonify([
            {
                "id": r[0],
                "nama": r[1],
                "jenis": r[2]
            }
            for r in rows
        ])

    except Exception as e:
        print("[ERROR RUJUKAN KELUAR]", e)
        return jsonify([]), 500

    finally:
        cur.close()
        conn.close()

# ==============================
# MASTER JENIS RUJUKAN
# ==============================
@daftar_pasien_icu.route("/api/master/jenis-rujukan_icu", methods=["GET"])
def get_jenis_rujukan_icu():
    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT 
                jenis_rujukan_id,
                jenis_rujukan_nama
            FROM jenis_rujukan_mst
            WHERE status = TRUE
            ORDER BY jenis_rujukan_nama
        """)

        rows = cur.fetchall()

        return jsonify([
            {
                "id": r[0],
                "nama": r[1]
            }
            for r in rows
        ])

    except Exception as e:
        print("[ERROR JENIS RUJUKAN]", e)
        return jsonify([]), 500

    finally:
        cur.close()
        conn.close()



# ==============================
# MASTER RUANGAN (UNTUK KONTROL)
# ==============================
@daftar_pasien_icu.route("/api/master/ruangan_icu", methods=["GET"])
def get_ruangan_master_icu():
    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT 
                ruangan_id,
                ruangan_nama
            FROM ruangan_mst
            WHERE instalasi_id = 1
              AND status = TRUE
            ORDER BY ruangan_nama
        """)

        rows = cur.fetchall()

        return jsonify([
            {
                "id": r[0],
                "nama": r[1]
            }
            for r in rows
        ])

    except Exception as e:
        print("[ERROR MASTER RUANGAN]", e)
        return jsonify([]), 500

    finally:
        cur.close()
        conn.close()


# ==============================
# MASTER JADWAL DOKTER (BERDASARKAN HARI)
# ==============================
@daftar_pasien_icu.route("/api/master/jadwal-dokter_icu", methods=["GET"])
def get_jadwal_dokter_icu():
    conn = get_db()
    cur = conn.cursor()

    ruangan_id = request.args.get("ruangan_id")
    hari = request.args.get("hari")

    try:
        if not ruangan_id or not hari:
            return jsonify([])

        cur.execute("""
            SELECT 
                jd.dokter_id,
                TRIM(
                    COALESCE(d.gelar_depan || ' ', '') ||
                    d.nama_dokter ||
                    COALESCE(' ' || d.gelar_belakang, '')
                ) AS nama_dokter,
                jd.jam_mulai,
                jd.jam_selesai
            FROM jadwal_dokter_mst jd
            JOIN dokter_mst d ON d.dokter_id = jd.dokter_id
            WHERE jd.ruangan_id = %s
              AND jd.hari = %s
            ORDER BY d.nama_dokter
        """, (ruangan_id, hari))

        rows = cur.fetchall()

        return jsonify([
            {
                "dokter_id": r[0],
                "dokter_nama": r[1],
                "jam_mulai": str(r[2]),
                "jam_selesai": str(r[3])
            }
            for r in rows
        ])

    except Exception as e:
        print("[ERROR JADWAL DOKTER]", e)
        return jsonify([]), 500

    finally:
        cur.close()
        conn.close()


@daftar_pasien_icu.route("/api/icu/rencana-pulang_icu", methods=["POST"])
def simpan_rencana_pulang_icu():
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    data = request.json or {}

    kunjungan_id = data.get("kunjungan_id")
    kunjungan_ngicu_id = data.get("kunjungan_ngicu_id")
    cara_pulang_id = data.get("cara_pulang_id")
    kondisi_pulang_id = data.get("kondisi_pulang_id")
    keterangan = data.get("keterangan")
    tanggal_pulang = data.get("tanggal_pulang")

    # 🔥 TAMBAHAN RENCANA KONTROL
    ruangan_kontrol_id = data.get("ruangan_kontrol_id")
    dokter_kontrol_id = data.get("dokter_kontrol_id")
    cara_bayar_id = data.get("cara_bayar_id")
    penjamin_id = data.get("penjamin_id")
    tanggal_kontrol = data.get("tanggal_kontrol")
    nomor_antrian = data.get("nomor_antrian")

    users_id = session.get("users_id")

    # =========================
    # VALIDASI
    # =========================
    if not kunjungan_id:
        return jsonify({"success": False, "msg": "kunjungan_id wajib"}), 400

    if not cara_pulang_id:
        return jsonify({"success": False, "msg": "cara_pulang wajib"}), 400

    if not tanggal_pulang:
        return jsonify({
            "success": False,
            "msg": "Tanggal pulang wajib diisi"
        }), 400

    conn = get_db()
    cur = conn.cursor()

    try:
        # =========================
        # AMBIL CARA PULANG KODE
        # =========================
        cur.execute("""
            SELECT cara_pulang_kode
            FROM cara_pulang_mst
            WHERE cara_pulang_id = %s
        """, (cara_pulang_id,))
        row = cur.fetchone()

        if not row:
            return jsonify({"success": False, "msg": "Cara pulang tidak valid"}), 400

        cara_kode = row[0]

        # =========================
        # LOGIC UTAMA
        # =========================
        if cara_kode == "DIRAWAT":

            cur.execute("""
                UPDATE kunjungan_trx
                SET status_antrian = 'MENUNGGU ADMISI',
                    updated_at = NOW()
                WHERE kunjungan_id = %s
            """, (kunjungan_id,))

            msg = "Pasien diarahkan ke rawat icu (admisi)"

        else:

            # =========================
            # CEK SUDAH ADA ATAU BELUM
            # =========================
            cur.execute("""
                SELECT kunjungan_pulang_id
                FROM kunjungan_pulang_trx
                WHERE kunjungan_id = %s AND NOT dibatalkan
            """, (kunjungan_id,))

            existing = cur.fetchone()

            if existing:
                # =========================
                # UPDATE
                # =========================
                cur.execute("""
                    UPDATE kunjungan_pulang_trx
                    SET
                        kunjungan_ngicu_id = %s,
                        cara_pulang_id = %s,
                        kondisi_pulang_id = %s,
                        keterangan = %s,
                        users_id = %s,
                        tanggal_pulang = %s,
                        updated_at = NOW()
                    WHERE kunjungan_id = %s AND NOT dibatalkan
                """, (
                    kunjungan_ngicu_id,
                    cara_pulang_id,
                    kondisi_pulang_id,
                    keterangan,
                    users_id,
                    tanggal_pulang,
                    kunjungan_id
                ))

                msg = "Rencana pulang berhasil diupdate"

            else:
                # =========================
                # INSERT
                # =========================
                cur.execute("""
                    INSERT INTO kunjungan_pulang_trx (
                        kunjungan_id,
                        kunjungan_ngicu_id,
                        cara_pulang_id,
                        kondisi_pulang_id,
                        keterangan,
                        users_id,
                        tanggal_pulang
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s)
                """, (
                    kunjungan_id,
                    kunjungan_ngicu_id,
                    cara_pulang_id,
                    kondisi_pulang_id,
                    keterangan,
                    users_id,
                    tanggal_pulang
                ))

                cur.execute("""
                    UPDATE kunjungan_trx
                    SET status_antrian = 'SUDAH PULANG',
                        updated_at = NOW()
                    WHERE kunjungan_id = %s
                """, (kunjungan_id,))

                msg = "Rencana pulang berhasil disimpan"

            # =====================================================
            # 🔥 TAMBAHAN: RENCANA KONTROL
            # =====================================================
            if kondisi_pulang_id and tanggal_kontrol:
            
                cur.execute("""
                    SELECT cara_pulang_kondisi_nama
                    FROM cara_pulang_kondisi_mst
                    WHERE cara_pulang_kondisi_id = %s
                """, (kondisi_pulang_id,))
                kondisi_row = cur.fetchone()
            
                kondisi_nama = kondisi_row[0] if kondisi_row else ""
            
                if kondisi_nama.upper() == "BELUM SEMBUH":
                
                    # =========================
                    # 🔥 GENERATE NOMOR RENCANA
                    # =========================
                    cur.execute("SELECT generate_nomor_rk()")
                    nomor_rencana = cur.fetchone()[0]
            
                    # =========================
                    # 🔥 GENERATE NOMOR ANTRIAN (ANTI BENTROK)
                    # =========================
                    cur.execute("""
                        SELECT generate_nomor_antrian_kontrol(%s, %s, %s)
                    """, (
                        tanggal_kontrol,
                        dokter_kontrol_id,
                        ruangan_kontrol_id
                    ))
                    nomor_antrian = cur.fetchone()[0]
            
                    # =========================
                    # 🔥 INSERT RENCANA KONTROL
                    # =========================
                    cur.execute("""
                        INSERT INTO rencana_kontrol_trx (
                            nomor_rencana_kontrol,
                            pasien_id,
                            kunjungan_asal_id,
                            kunjungan_pulang_id,
                            ruangan_id,
                            dokter_id,
                            cara_bayar_id,
                            penjamin_id,
                            tanggal_kontrol,
                            nomor_antrian,
                            keterangan,
                            status,
                            users_id,
                            created_at
                        )
                        SELECT
                            %s,
                            k.pasien_id,
                            %s,
                            kp.kunjungan_pulang_id,
                            %s,
                            %s,
                            %s,
                            %s,
                            %s,
                            %s,
                            %s,
                            'PLAN',
                            %s,
                            NOW()
                        FROM kunjungan_trx k
                        JOIN kunjungan_pulang_trx kp 
                            ON kp.kunjungan_id = k.kunjungan_id AND NOT kp.dibatalkan
                        WHERE k.kunjungan_id = %s
                    """, (
                        nomor_rencana,
                        kunjungan_id,
                        ruangan_kontrol_id,
                        dokter_kontrol_id,
                        cara_bayar_id,
                        penjamin_id,
                        tanggal_kontrol,
                        nomor_antrian,
                        keterangan,
                        users_id,
                        kunjungan_id
                    ))

        conn.commit()

        return jsonify({
            "success": True,
            "msg": msg
        })

    except Exception as e:
        conn.rollback()
        print("[ERROR RENCANA PULANG]", e)

        return jsonify({
            "success": False,
            "msg": "Gagal menyimpan rencana pulang"
        }), 500

    finally:
        cur.close()
        conn.close()