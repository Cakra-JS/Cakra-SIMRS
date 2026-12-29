# routes/api/klinik/daftar_pasien.py

from flask import Blueprint, request, jsonify, session
from extensions.db import get_db
from datetime import datetime, timezone, timedelta
from routes.api.satu_sehat.oauth_satusehat import get_satusehat_config
from decimal import Decimal, ROUND_HALF_UP, InvalidOperation




from routes.api.satu_sehat.encounter_satusehat_inprogress import (
    create_encounter_inprogress_full_payload,
    put_encounter_inprogress_to_satusehat
)



daftar_pasien = Blueprint("daftar_pasien", __name__)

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
@daftar_pasien.route("/api/klinik/pasien", methods=["GET"])
def get_pasien_klinik():
    if "role_id" not in session:
        return jsonify([])

    role_id = session["role_id"]
    akses_ruangan = get_ruangan_access(role_id)

    if not akses_ruangan:
        return jsonify([])

    cari = request.args.get("search", "").strip()
    ruangan = request.args.get("ruangan", "").strip()
    dokter = request.args.get("dokter", "").strip()
    penjamin = request.args.get("penjamin", "").strip()
    start_date = request.args.get("start_date", "")
    end_date = request.args.get("end_date", "")

    # 🔥 TAMBAHAN SORT (AMAN)
    sort_antrian = request.args.get("sort_antrian", "asc").lower()
    if sort_antrian not in ("asc", "desc"):
        sort_antrian = "asc"

    query = """
        SELECT 
            k.kunjungan_id,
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

            k.ruangan_id,
            k.dokter_id,
            k.cara_bayar_id,
            r.kelas_pelayanan_id,
            r.instalasi_id,
            k.penjamin_id,
            k.umur,
            EXISTS(SELECT 1 FROM informed_consent_trx ic WHERE ic.kunjungan_id = k.kunjungan_id) AS has_inform_consent,
            k.batal_periksa_id,
            bp.alasan AS batal_alasan,
            bp.approver_nama AS batal_approver,
            COALESCE(sep.no_sep, '') AS no_sep,
            COALESCE(sep.status_validasi, '') AS sep_status,
            EXISTS(SELECT 1 FROM surat_kontrol_klinik_trx sk WHERE sk.kunjungan_id = k.kunjungan_id) AS has_surat_kontrol

        FROM kunjungan_trx k
        JOIN pasien_mst p ON p.pasien_id = k.pasien_id
        JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
        JOIN cara_bayar_mst cb ON cb.cara_bayar_id = k.cara_bayar_id
        LEFT JOIN batal_periksa_trx bp ON bp.batal_periksa_id = k.batal_periksa_id
        LEFT JOIN dokter_mst d ON d.dokter_id = k.dokter_id
        LEFT JOIN penjamin_mst pen ON pen.penjamin_id = k.penjamin_id
        LEFT JOIN bpjs_sep_trx sep ON sep.kunjungan_id = k.kunjungan_id
        WHERE k.batal_periksa_id IS NULL
          AND k.instalasi_id = 1
          AND k.ruangan_id = ANY(%s)
    """

    params = [akses_ruangan]

    if ruangan:
        query += " AND k.ruangan_id = %s"
        params.append(ruangan)

    if dokter:
        query += " AND k.dokter_id = %s"
        params.append(dokter)

    if penjamin:
        query += " AND k.penjamin_id = %s"
        params.append(penjamin)

    if start_date and end_date:
        query += " AND DATE(k.tanggal_kunjungan) BETWEEN %s AND %s"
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

    # 🔥 GANTI ORDER BY SAJA (INI KUNCI) — pisahkan urutan antrean per ruangan saat Semua Ruangan
    if ruangan:
        query += f" ORDER BY k.tanggal_kunjungan, k.nomor_antrian {sort_antrian.upper()} LIMIT 500"
    else:
        query += f" ORDER BY DATE(k.tanggal_kunjungan), k.ruangan_id, k.nomor_antrian {sort_antrian.upper()}, k.tanggal_kunjungan LIMIT 500"

    conn = get_db()
    cur = conn.cursor()
    cur.execute(query, tuple(params))
    rows = cur.fetchall()
    cur.close()
    conn.close()

    return jsonify([
        {
            "kunjungan_id": r[0],
            "pasien_id": r[1],
            "nomor_antrian": r[2],
            "nomor_kunjungan": r[3],
            "ruangan": r[4],
            "no_rm": r[5],
            "nama_lengkap": r[6],
            "dokter": r[7],
            "carabayar": r[8],
            "penjamin": r[9],
            "status_antrian": r[10],
            "tanggal": r[11],

            "ruangan_id": r[12],
            "dokter_id": r[13],
            "cara_bayar_id": r[14],
            "kelas_pelayanan_id": r[15],
            "instalasi_id": r[16],
            "penjamin_id": r[17],
            "umur" : r[18],
            "has_inform_consent": bool(r[19]),
            "batal_periksa_id": r[20],
            "batal_alasan": r[21] or "",
            "batal_approver": r[22] or "",
            "no_sep": r[23] or "",
            "sep_status": r[24] or "",
            "has_surat_kontrol": bool(r[25])
        }
        for r in rows
    ])





# ==============================
# DROPDOWN FILTER
# ==============================
@daftar_pasien.route("/api/klinik/filter", methods=["GET"])
def get_filter_klinik():
    if "role_id" not in session:
        return jsonify({"ruangan": [], "dokter": []})

    role_id = session["role_id"]
    akses_ruangan = get_ruangan_access(role_id)

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""SELECT ruangan_id, ruangan_nama 
                   FROM ruangan_mst 
                   WHERE instalasi_id = '1' AND status = TRUE AND ruangan_id = ANY(%s) ORDER BY ruangan_nama""", 
                   (akses_ruangan,))
    ruangan_data = [{"id": r[0], "nama": r[1]} for r in cur.fetchall()]

    # Jika belum ada mapping ruangan → dokter
    try:
        cur.execute("""SELECT d.dokter_id, d.nama_dokter,
                              COALESCE(array_agg(DISTINCT rdm.ruangan_id) FILTER (WHERE rdm.ruangan_id = ANY(%s)), ARRAY[]::integer[]) AS ruangan_ids
                       FROM dokter_mst d
                       JOIN dokter_ruangan_map rdm ON rdm.dokter_id = d.dokter_id
                       WHERE rdm.ruangan_id = ANY(%s)
                       GROUP BY d.dokter_id, d.nama_dokter
                       ORDER BY d.nama_dokter""", 
                       (akses_ruangan, akses_ruangan))
        dokter_data = [{"id": d[0], "nama": d[1], "ruangan_ids": list(d[2] or [])} for d in cur.fetchall()]
    except Exception:
        dokter_data = []

    cur.execute("""SELECT penjamin_id, penjamin_nama FROM penjamin_mst WHERE status = TRUE ORDER BY penjamin_id""")
    penjamin_data = [{"id": p[0], "nama": p[1]} for p in cur.fetchall()]

    # Tentukan default_ruangan_id berdasarkan role / penugasan dokter/perawat
    default_ruangan_id = ""
    try:
        cur.execute("SELECT role_nama FROM role_mst WHERE role_id = %s", (role_id,))
        role_row = cur.fetchone()
        role_nama = (role_row[0] if role_row else "").upper()
        is_admin_or_pendaftaran = (
            role_id == 1
            or "ADMIN" in role_nama
            or "PENDAFTARAN" in role_nama
            or "ADMISI" in role_nama
        )
        if not is_admin_or_pendaftaran:
            if len(ruangan_data) == 1:
                default_ruangan_id = str(ruangan_data[0]["id"])
            elif session.get("pegawai_id"):
                cur.execute("""
                    SELECT drm.ruangan_id
                    FROM pegawai_mst pg
                    JOIN dokter_mst d ON (
                        (pg.nik IS NOT NULL AND pg.nik <> '' AND pg.nik = d.nik)
                        OR UPPER(TRIM(pg.nama_pegawai)) = UPPER(TRIM(d.nama_dokter))
                    )
                    JOIN dokter_ruangan_map drm ON drm.dokter_id = d.dokter_id
                    JOIN ruangan_mst r ON r.ruangan_id = drm.ruangan_id
                    WHERE pg.pegawai_id = %s AND r.instalasi_id = 1 AND r.status = TRUE
                    ORDER BY drm.ruangan_id
                    LIMIT 1
                """, (session.get("pegawai_id"),))
                dr_row = cur.fetchone()
                if dr_row:
                    default_ruangan_id = str(dr_row[0])
    except Exception:
        default_ruangan_id = ""

    cur.close()
    conn.close()

    return jsonify({
        "ruangan": ruangan_data,
        "dokter": dokter_data,
        "penjamin": penjamin_data,
        "default_ruangan_id": default_ruangan_id
    })


@daftar_pasien.route("/api/klinik/ruangan-counts", methods=["GET"])
def get_ruangan_counts():
    if "role_id" not in session:
        return jsonify({"total": 0, "counts": {}})

    role_id = session["role_id"]
    akses_ruangan = get_ruangan_access(role_id)
    if not akses_ruangan:
        return jsonify({"total": 0, "counts": {}})

    start_date = request.args.get("start_date")
    end_date = request.args.get("end_date")
    cari = request.args.get("search", "").strip()
    penjamin = request.args.get("penjamin")

    query = """
        SELECT k.ruangan_id, COUNT(*) AS jml
        FROM kunjungan_trx k
        JOIN pasien_mst p ON p.pasien_id = k.pasien_id
        JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
        WHERE r.instalasi_id = '1'
          AND k.ruangan_id = ANY(%s)
          AND k.batal_periksa_id IS NULL
    """
    params = [akses_ruangan]

    if start_date and end_date:
        query += " AND DATE(k.tanggal_kunjungan) BETWEEN %s AND %s"
        params.extend([start_date, end_date])

    if penjamin:
        query += " AND k.penjamin_id = %s"
        params.append(penjamin)

    if cari:
        like = f"%{cari}%"
        query += " AND (p.no_rm ILIKE %s OR p.nama_lengkap ILIKE %s OR k.nomor_kunjungan ILIKE %s)"
        params.extend([like, like, like])

    query += " GROUP BY k.ruangan_id"

    conn = get_db()
    cur = conn.cursor()
    cur.execute(query, tuple(params))
    rows = cur.fetchall()
    cur.close()
    conn.close()

    counts = {str(r[0]): int(r[1]) for r in rows}
    total = sum(counts.values())
    return jsonify({"total": total, "counts": counts})

@daftar_pasien.route("/api/klinik/panggil/<int:kunjungan_id>", methods=["POST"])
def panggil_pasien(kunjungan_id):
    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        UPDATE kunjungan_trx
        SET status_antrian = 'DIPANGGIL',
            updated_at = NOW()
        WHERE kunjungan_id = %s
          AND status_antrian = 'ANTRIAN'
        RETURNING nomor_antrian, ruangan_id
    """, (kunjungan_id,))

    result = cur.fetchone()
    conn.commit()
    cur.close()
    conn.close()

    # ❌ GAGAL → status bukan ANTRIAN
    if not result:
        return jsonify({
            "success": False,
            "msg": "Pasien tidak dalam status ANTRIAN"
        }), 400

    # ✅ BERHASIL
    return jsonify({
        "success": True,
        "nomor_antrian": result[0],
        "ruangan_id": result[1]
    })


@daftar_pasien.route("/api/klinik/display", methods=["GET"])
def display_antrian():
    ruangan_id = request.args.get("ruangan_id")
    conn = get_db()
    cur = conn.cursor()

    if ruangan_id:
        cur.execute("""
            SELECT nomor_antrian, ruangan_nama FROM kunjungan_trx k
            JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
            WHERE status_antrian = 'DIPANGGIL' AND k.ruangan_id = %s
            ORDER BY k.updated_at DESC LIMIT 1
        """, (ruangan_id,))
        current = cur.fetchone()

        cur.execute("""
            SELECT nomor_antrian, nama_lengkap
            FROM kunjungan_trx k
            JOIN pasien_mst p ON p.pasien_id = k.pasien_id
            WHERE status_antrian = 'ANTRIAN' AND k.ruangan_id = %s
            ORDER BY nomor_antrian ASC LIMIT 5
        """, (ruangan_id,))
        next_rows = cur.fetchall()
    else:
        cur.execute("""
            SELECT nomor_antrian, ruangan_nama FROM kunjungan_trx k
            JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
            WHERE status_antrian = 'DIPANGGIL'
            ORDER BY k.updated_at DESC LIMIT 1
        """)
        current = cur.fetchone()

        cur.execute("""
            SELECT nomor_antrian, nama_lengkap
            FROM kunjungan_trx k
            JOIN pasien_mst p ON p.pasien_id = k.pasien_id
            WHERE status_antrian = 'ANTRIAN'
            ORDER BY k.ruangan_id ASC, nomor_antrian ASC LIMIT 5
        """)
        next_rows = cur.fetchall()

    cur.close(); conn.close()

    return jsonify({
        "current": { "nomor": current[0], "ruangan": current[1] } if current else None,
        "next": [{"nomor": r[0], "nama": r[1]} for r in next_rows]
    })

# ==============================
# SEARCH DIAGNOSA X
# ==============================
@daftar_pasien.route("/api/diagnosa_x/search")
def search_diagnosa_x():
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
@daftar_pasien.route("/api/diagnosa_ix/search")
def search_diagnosa_ix():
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
@daftar_pasien.route("/api/obat/search", methods=["GET"])
def search_obat():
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
        "stok": float(r[4] or 0)
    }
    for r in rows
])



@daftar_pasien.route("/api/klinik/kunjungan/masuk_pemeriksaan", methods=["POST"])
def masuk_pemeriksaan():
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
            return jsonify({
                "success": False,
                "msg": "Kunjungan tidak ditemukan"
            }), 404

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

        # =====================================================
        # INSERT RESPONSE TIME - ANAMNESA
        # =====================================================

        cur.execute("""
            SELECT 1
            FROM response_time_trx
            WHERE kunjungan_id = %s
              AND task_id = 4
            LIMIT 1
        """, (kunjungan_id,))

        cek_task4 = cur.fetchone()

        # kalau belum ada → insert
        if not cek_task4:

            cur.execute("""
                INSERT INTO response_time_trx (
                    kunjungan_id,
                    pasien_id,
                    task_id,
                    task_name,
                    waktu,
                    created_at
                )
                SELECT
                    k.kunjungan_id,
                    k.pasien_id,
                    4,
                    'ANAMNESA',
                    NOW(),
                    NOW()
                FROM kunjungan_trx k
                WHERE k.kunjungan_id = %s
            """, (kunjungan_id,))

        # =====================================================
        # JIKA BELUM ADA ENCOUNTER SATUSEHAT
        # =====================================================

        if not encounter_id:

            conn.commit()

            return jsonify({
                "success": True,
                "msg": "Encounter SATUSEHAT belum ada"
            })

        # =====================================================
        # JIKA SUDAH IN-PROGRESS
        # =====================================================

        if inprogress_at:

            conn.commit()

            return jsonify({
                "success": True,
                "msg": "Sudah masuk pemeriksaan"
            })

        # =====================================================
        # ⏱️ NORMALISASI WAKTU
        # =====================================================

        now_dt = datetime.now(timezone.utc)

        # arrived_at dari DB
        if isinstance(arrived_at, datetime):

            if arrived_at.tzinfo is None:
                arrived_at = arrived_at.replace(
                    tzinfo=timezone.utc
                )

        else:

            # kalau DATE tanpa jam
            arrived_at = datetime.combine(
                arrived_at,
                datetime.min.time(),
                tzinfo=timezone.utc
            )

        # RULE SATUSEHAT
        if arrived_at >= now_dt:
            arrived_at = now_dt - timedelta(minutes=1)

        arrived_at_iso = arrived_at.isoformat()
        now_iso = now_dt.isoformat()

        # =====================================================
        # ORG ID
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

        # =====================================================
        # KIRIM SATUSEHAT
        # =====================================================

        try:

            ok, resp = put_encounter_inprogress_to_satusehat(
                encounter_id,
                payload
            )

            if ok:

                # =============================================
                # UPDATE DB LOKAL
                # =============================================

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

            else:

                print("[SATUSEHAT GAGAL]", resp)

        except Exception as satusehat_error:

            print("[ERROR SATUSEHAT]", satusehat_error)

        conn.commit()

        return jsonify({
            "success": True
        })

    except Exception as e:

        conn.rollback()

        print("[ERROR MASUK PEMERIKSAAN]", e)

        return jsonify({
            "success": False,
            "msg": "Gagal proses masuk pemeriksaan"
        }), 500

    finally:

        cur.close()
        conn.close()



# ==============================
# ==============================
# RIWAYAT KUNJUNGAN PASIEN (RINGKASAN KRONOLOGIS)
# ==============================
@daftar_pasien.route("/api/klinik/pasien/<int:pasien_id>/riwayat", methods=["GET"])
def riwayat_kunjungan_pasien(pasien_id):
    if "role_id" not in session:
        return jsonify([])

    exclude_kunjungan_id = request.args.get("exclude_kunjungan_id")
    current_kunjungan_id = request.args.get("current_kunjungan_id")

    conn = get_db()
    cur = conn.cursor()

    try:
        query = """
            SELECT
                k.kunjungan_id,
                k.nomor_kunjungan,
                TO_CHAR(k.tanggal_kunjungan, 'YYYY-MM-DD HH24:MI') AS tanggal_kunjungan,
                TO_CHAR(k.tanggal_kunjungan, 'YYYY-MM-DD') AS tanggal_iso,
                r.ruangan_nama,
                TRIM(
                    COALESCE(NULLIF(TRIM(d.gelar_depan), '') || ' ', '') ||
                    d.nama_dokter ||
                    COALESCE(', ' || NULLIF(TRIM(d.gelar_belakang), ''), '')
                ) AS nama_dokter,
                COALESCE(cb.cara_bayar_nama, '-') AS cara_bayar,
                COALESCE(pen.penjamin_nama, '-') AS penjamin,
                COALESCE(k.status_antrian, '-') AS status_antrian,
                EXISTS (
                    SELECT 1
                    FROM soap_trx s
                    WHERE s.kunjungan_id = k.kunjungan_id
                ) AS ada_soap
            FROM kunjungan_trx k
            JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
            LEFT JOIN dokter_mst d ON d.dokter_id = k.dokter_id
            LEFT JOIN cara_bayar_mst cb ON cb.cara_bayar_id = k.cara_bayar_id
            LEFT JOIN penjamin_mst pen ON pen.penjamin_id = k.penjamin_id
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

        if not rows:
            return jsonify([])

        kunjungan_ids = [row[0] for row in rows]

        # Batch 1: Ringkasan SOAP terbaru per kunjungan
        soap_map = {}
        cur.execute("""
            SELECT DISTINCT ON (s.kunjungan_id)
                s.kunjungan_id,
                COALESCE(sa.anamnesa, '') AS anamnesa,
                COALESCE(sf.catatan_fisik, '') AS catatan_fisik,
                sf.td_sistolik, sf.td_diastolik, sf.nadi, sf.suhu,
                COALESCE(se.instruksi_edukasi, '') AS instruksi
            FROM soap_trx s
            LEFT JOIN soap_anamnesa_trx sa ON sa.soap_id = s.soap_id
            LEFT JOIN soap_fisik_trx sf ON sf.soap_id = s.soap_id
            LEFT JOIN soap_edukasi_trx se ON se.soap_id = s.soap_id
            WHERE s.kunjungan_id = ANY(%s)
            ORDER BY s.kunjungan_id, s.tanggal_soap DESC, s.soap_id DESC
        """, (kunjungan_ids,))
        for r in cur.fetchall():
            vital_parts = []
            if r[3] and r[4]:
                vital_parts.append(f"TD {r[3]}/{r[4]}")
            if r[5]:
                vital_parts.append(f"N {r[5]}")
            if r[6]:
                vital_parts.append(f"S {r[6]}°C")
            soap_map[r[0]] = {
                "anamnesa": r[1],
                "catatan_fisik": r[2],
                "vital": ", ".join(vital_parts),
                "instruksi": r[7],
            }

        # Batch 2: Diagnosa ICD-10 per kunjungan
        diag_map = {}
        cur.execute("""
            SELECT DISTINCT s.kunjungan_id, dx.diagnosa_x_kode, dx.diagnosa_x_nama, COALESCE(d10.diagnosa_utama, false)
            FROM soap_trx s
            JOIN soap_diagnosa_icd10_trx d10 ON d10.soap_id = s.soap_id
            JOIN diagnosa_x_mst dx ON dx.diagnosa_x_id = d10.diagnosa_x_id
            WHERE s.kunjungan_id = ANY(%s)
            ORDER BY s.kunjungan_id, COALESCE(d10.diagnosa_utama, false) DESC, dx.diagnosa_x_kode
        """, (kunjungan_ids,))
        for r in cur.fetchall():
            diag_map.setdefault(r[0], []).append({
                "kode": r[1],
                "nama": r[2],
                "utama": bool(r[3]),
            })

        # Batch 3: Tindakan per kunjungan
        tindakan_map = {}
        cur.execute("""
            SELECT kd.kunjungan_id, tm.tindakan_nama
            FROM kunjungan_detail kd
            JOIN tindakan_mst tm ON tm.tindakan_id = kd.tindakan_id
            WHERE kd.kunjungan_id = ANY(%s)
            ORDER BY kd.kunjungan_id, tm.tindakan_nama
        """, (kunjungan_ids,))
        for r in cur.fetchall():
            lst = tindakan_map.setdefault(r[0], [])
            if r[1] and r[1] not in lst:
                lst.append(r[1])

        # Batch 4: Resep, Lab, Radiologi counts
        resep_map = {}
        cur.execute("""
            SELECT e.kunjungan_id, COUNT(ed.*)
            FROM eresep_trx e
            LEFT JOIN eresep_detail ed ON ed.eresep_id = e.eresep_id
            WHERE e.kunjungan_id = ANY(%s)
            GROUP BY e.kunjungan_id
        """, (kunjungan_ids,))
        for r in cur.fetchall():
            resep_map[r[0]] = int(r[1] or 0)

        lab_set = set()
        cur.execute("SELECT DISTINCT kunjungan_id FROM lab_order_trx WHERE kunjungan_id = ANY(%s)", (kunjungan_ids,))
        lab_set = {r[0] for r in cur.fetchall()}

        rad_set = set()
        cur.execute("SELECT DISTINCT kunjungan_id FROM radiologi_order_trx WHERE kunjungan_id = ANY(%s)", (kunjungan_ids,))
        rad_set = {r[0] for r in cur.fetchall()}

        return jsonify([
            {
                "kunjungan_id": row[0],
                "nomor_kunjungan": row[1],
                "tanggal": row[2],
                "tanggal_iso": row[3],
                "ruangan": row[4],
                "dokter": row[5] or "-",
                "cara_bayar": row[6],
                "penjamin": row[7],
                "status_antrian": row[8],
                "ada_soap": bool(row[9]),
                "is_current": str(row[0]) == str(current_kunjungan_id) if current_kunjungan_id else False,
                "soap_summary": soap_map.get(row[0], {"anamnesa": "", "catatan_fisik": "", "vital": "", "instruksi": ""}),
                "diagnosa_list": diag_map.get(row[0], []),
                "tindakan_list": tindakan_map.get(row[0], []),
                "resep_count": resep_map.get(row[0], 0),
                "has_lab": row[0] in lab_set,
                "has_rad": row[0] in rad_set,
            }
            for row in rows
        ])

    except Exception as e:
        print("[ERROR RIWAYAT KUNJUNGAN]", e)
        return jsonify([]), 500

    finally:
        cur.close()
        conn.close()



@daftar_pasien.route("/api/klinik/pasien/export_excel", methods=["GET"])
def export_excel_pasien():
    import openpyxl
    from io import BytesIO
    from flask import send_file

    conn = get_db()
    cur = conn.cursor()

    search = request.args.get("search","").strip()
    ruangan = request.args.get("ruangan")
    dokter = request.args.get("dokter")
    penjamin = request.args.get("penjamin")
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
        LEFT JOIN bpjs_sep_trx sep ON sep.kunjungan_id = k.kunjungan_id
        WHERE DATE(k.tanggal_kunjungan) BETWEEN %s AND %s
    """

    params = [start_date, end_date]

    if ruangan:
        query += " AND k.ruangan_id=%s"
        params.append(ruangan)

    if dokter:
        query += " AND k.dokter_id=%s"
        params.append(dokter)

    if penjamin:
        query += " AND k.penjamin_id=%s"
        params.append(penjamin)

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
    cur.close()
    conn.close()

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Daftar Pasien"
    ws.append(columns)
    for row in rows:
        ws.append([str(v) if v is not None else "" for v in row])

    output = BytesIO()
    wb.save(output)
    output.seek(0)

    return send_file(
        output,
        download_name="daftar_pasien_klinik.xlsx",
        as_attachment=True,
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )

@daftar_pasien.route("/api/master/cara-pulang", methods=["GET"])
def get_cara_pulang():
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

@daftar_pasien.route("/api/master/cara-pulang/<int:cara_pulang_id>/kondisi", methods=["GET"])
def get_kondisi_cara_pulang(cara_pulang_id):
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
@daftar_pasien.route("/api/master/rujukan-keluar", methods=["GET"])
def get_rujukan_keluar():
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
@daftar_pasien.route("/api/master/jenis-rujukan", methods=["GET"])
def get_jenis_rujukan():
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
@daftar_pasien.route("/api/master/ruangan", methods=["GET"])
def get_ruangan_master():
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
@daftar_pasien.route("/api/master/jadwal-dokter", methods=["GET"])
def get_jadwal_dokter():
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


@daftar_pasien.route("/api/klinik/rencana-pulang", methods=["POST"])
def simpan_rencana_pulang():
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    data = request.json or {}

    kunjungan_id = data.get("kunjungan_id")
    kunjungan_nginap_id = data.get("kunjungan_nginap_id")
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

            msg = "Pasien diarahkan ke rawat inap (admisi)"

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
                        kunjungan_nginap_id = %s,
                        cara_pulang_id = %s,
                        kondisi_pulang_id = %s,
                        keterangan = %s,
                        users_id = %s,
                        tanggal_pulang = %s,
                        updated_at = NOW()
                    WHERE kunjungan_id = %s AND NOT dibatalkan
                """, (
                    kunjungan_nginap_id,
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
                        kunjungan_nginap_id,
                        cara_pulang_id,
                        kondisi_pulang_id,
                        keterangan,
                        users_id,
                        tanggal_pulang
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s)
                """, (
                    kunjungan_id,
                    kunjungan_nginap_id,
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



# ==============================
# SEARCH OBAT BHP / BMHP
# STOK BERDASARKAN RUANGAN KUNJUNGAN
# ==============================
@daftar_pasien.route("/api/obat/search_bmhp", methods=["GET"])
def search_obat_bmhp():
    keyword = request.args.get("q", "").strip()
    kunjungan_id = request.args.get("kunjungan_id", type=int)

    if not kunjungan_id:
        return jsonify({
            "success": False,
            "message": "kunjungan_id wajib diisi"
        }), 400

    conn = get_db()
    cur = conn.cursor()

    try:
        # =====================================
        # 1. AMBIL RUANGAN DARI KUNJUNGAN PASIEN
        # =====================================
        cur.execute("""
            SELECT ruangan_id
            FROM kunjungan_trx
            WHERE kunjungan_id = %s
        """, (kunjungan_id,))

        kunjungan = cur.fetchone()

        if not kunjungan:
            return jsonify({
                "success": False,
                "message": "Data kunjungan tidak ditemukan"
            }), 404

        ruangan_id = kunjungan[0]

        if ruangan_id is None:
            return jsonify({
                "success": False,
                "message": "Ruangan kunjungan belum ditentukan"
            }), 400

        # =====================================
        # 2. SEARCH OBAT + GET STOK RUANGAN
        # =====================================
        query = """
            SELECT
                o.obat_id,
                o.nama_obat,
                o.kekuatan,
                o.satuan_kekuatan,
                COALESCE(SUM(b.qty_sisa), 0) AS stok
            FROM obat_mst o
            LEFT JOIN obat_batch_stok b
                ON b.obat_id = o.obat_id
                AND b.ruangan_id = %s
                AND b.status = TRUE
                AND b.qty_sisa > 0
            WHERE o.nama_obat ILIKE %s
            AND o.obat_kategori_id  = 2
            GROUP BY
                o.obat_id,
                o.nama_obat,
                o.kekuatan,
                o.satuan_kekuatan
            ORDER BY o.nama_obat
            LIMIT 20
        """

        cur.execute(query, (
            ruangan_id,
            '%' + keyword + '%'
        ))

        rows = cur.fetchall()

        return jsonify({
            "success": True,
            "kunjungan_id": kunjungan_id,
            "ruangan_id": ruangan_id,
            "data": [
                {
                    "id": r[0],
                    "nama": r[1],
                    "kekuatan": r[2],
                    "satuan_kekuatan": r[3],
                    "stok": float(r[4] or 0)
                }
                for r in rows
            ]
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


@daftar_pasien.route("/api/obat/hitung_harga_bmhp", methods=["GET"])
def hitung_harga_bmhp():
    from flask import request, jsonify

    obat_id = request.args.get("obat_id")
    kunjungan_id = request.args.get("kunjungan_id")
    qty_fifo = Decimal(str(request.args.get("qty", 0)))

    if not obat_id or not kunjungan_id or qty_fifo <= 0:
        return jsonify({
            "success": False,
            "message": "Parameter tidak valid"
        }), 400

    db = get_db()
    cur = db.cursor()

    try:
        # ==========================================
        # AMBIL RUANGAN PASIEN
        # ==========================================
        cur.execute("""
            SELECT ruangan_id
            FROM kunjungan_trx
            WHERE kunjungan_id = %s
        """, (kunjungan_id,))

        data_kunjungan = cur.fetchone()

        if not data_kunjungan or not data_kunjungan[0]:
            return jsonify({
                "success": False,
                "message": "Ruangan kunjungan tidak ditemukan"
            }), 404

        ruangan_id = data_kunjungan[0]

        # ==========================================
        # AMBIL MARGIN OBAT
        # ==========================================
        cur.execute("""
            SELECT COALESCE(margin, 0)
            FROM obat_mst
            WHERE obat_id = %s
        """, (obat_id,))

        data_margin = cur.fetchone()

        if not data_margin:
            return jsonify({
                "success": False,
                "message": "Data obat tidak ditemukan"
            }), 404

        margin_obat = Decimal(str(data_margin[0]))

        # ==========================================
        # AMBIL CONFIG FARMASI
        # ==========================================
        cur.execute("""
            SELECT
                COALESCE(markup_persen, 0),
                COALESCE(ppn_persen, 0)
            FROM config_farmasi
            ORDER BY config_farmasi_id DESC
            LIMIT 1
        """)

        config = cur.fetchone()

        if not config:
            return jsonify({
                "success": False,
                "message": "Konfigurasi farmasi belum tersedia"
            }), 400

        markup = Decimal(str(config[0]))
        ppn = Decimal(str(config[1]))

        # Margin obat mengoverride markup global
        if margin_obat > 0:
            markup = margin_obat

        # ==========================================
        # FIFO STOK RUANGAN PASIEN
        # ==========================================
        cur.execute("""
            SELECT
                qty_sisa,
                harga_beli
            FROM obat_batch_stok
            WHERE obat_id = %s
              AND ruangan_id = %s
              AND status = TRUE
              AND qty_sisa > 0
            ORDER BY exp_date, tanggal_masuk ASC
        """, (obat_id, ruangan_id))

        rows = cur.fetchall()

        sisa = qty_fifo
        total_hpp = Decimal("0")

        for qty_sisa, harga_beli in rows:
            if sisa <= 0:
                break

            ambil = min(
                Decimal(str(qty_sisa)),
                sisa
            )

            total_hpp += (
                ambil * Decimal(str(harga_beli))
            )

            sisa -= ambil

        if total_hpp <= 0:
            return jsonify({
                "success": False,
                "message": "Stok tidak tersedia"
            }), 400

        # ==========================================
        # HITUNG HARGA JUAL + PPN
        # ==========================================
        total_jual = total_hpp * (
            Decimal("1") + markup / 100
        )

        ppn_rp = total_jual * (ppn / 100)

        subtotal = total_jual + ppn_rp

        # ==========================================
        # RESPONSE
        # ==========================================
        return jsonify({
            "success": True,
            "obat_id": int(obat_id),
            "kunjungan_id": int(kunjungan_id),
            "ruangan_id": int(ruangan_id),
            "qty": float(qty_fifo),

            "total_hpp": float(
                total_hpp.quantize(
                    Decimal("0.01"),
                    ROUND_HALF_UP
                )
            ),

            "markup_persen": float(markup),
            "ppn_persen": float(ppn),

            "harga": float(
                total_jual.quantize(
                    Decimal("0.01"),
                    ROUND_HALF_UP
                )
            ),

            "ppn_rp": float(
                ppn_rp.quantize(
                    Decimal("0.01"),
                    ROUND_HALF_UP
                )
            ),

            "subtotal": float(
                subtotal.quantize(
                    Decimal("0.01"),
                    ROUND_HALF_UP
                )
            )
        })

    except Exception as e:
        db.rollback()
        print("ERROR hitung_harga_bmhp:", str(e))

        return jsonify({
            "success": False,
            "message": "Gagal menghitung harga BHP/BMHP"
        }), 500

    finally:
        cur.close()


@daftar_pasien.route("/api/obat/penjualan_bhp/simpan", methods=["POST"])
def simpan_penjualan_bhp():

    if "users_id" not in session:
        return jsonify({
            "success": False,
            "message": "Session habis"
        }), 401

    payload = request.json or {}
    header = payload.get("header") or {}
    items = payload.get("items") or []

    kunjungan_id = header.get("kunjungan_id")

    if not kunjungan_id or not items:
        return jsonify({
            "success": False,
            "message": "Data kunjungan atau detail BHP/BMHP tidak lengkap"
        }), 400

    db = get_db()
    cur = db.cursor()

    try:

        # ==========================================
        # 1. VALIDASI KUNJUNGAN PASIEN
        # ==========================================
        cur.execute("""
            SELECT
                kunjungan_id,
                pasien_id,
                ruangan_id
            FROM kunjungan_trx
            WHERE kunjungan_id = %s
            FOR UPDATE
        """, (kunjungan_id,))

        kunjungan = cur.fetchone()

        if not kunjungan:
            raise Exception("Kunjungan pasien tidak ditemukan")

        pasien_id = kunjungan[1]
        ruangan_id = kunjungan[2]

        if not ruangan_id:
            raise Exception("Ruangan pasien belum ditentukan")

        # ==========================================
        # 2. AMBIL CONFIG FARMASI
        # ==========================================
        cur.execute("""
            SELECT
                COALESCE(markup_persen, 0),
                COALESCE(ppn_persen, 0)
            FROM config_farmasi
            ORDER BY config_farmasi_id DESC
            LIMIT 1
        """)

        config = cur.fetchone()

        if not config:
            raise Exception("Konfigurasi farmasi belum tersedia")

        markup_global = Decimal(str(config[0]))
        ppn = Decimal(str(config[1]))

        # ==========================================
        # 3. VALIDASI ITEM DAN HITUNG HARGA
        # ==========================================
        detail_data = []

        total_subtotal = Decimal("0")
        total_ppn = Decimal("0")
        grand_total = Decimal("0")

        for row in items:

            obat_id = row.get("obat_id")
            qty = Decimal(str(row.get("qty") or 0))

            if not obat_id:
                raise Exception("Obat belum dipilih")

            if qty <= 0:
                raise Exception("Qty BHP/BMHP harus lebih dari 0")

            # --------------------------------------
            # Validasi kategori obat BHP/BMHP
            # --------------------------------------
            cur.execute("""
                SELECT
                    COALESCE(margin, 0)
                FROM obat_mst
                WHERE obat_id = %s
                  AND obat_kategori_id = 2
            """, (obat_id,))

            obat = cur.fetchone()

            if not obat:
                raise Exception(
                    f"Obat ID {obat_id} bukan kategori BHP/BMHP atau tidak ditemukan"
                )

            margin_obat = Decimal(str(obat[0]))

            markup = (
                margin_obat
                if margin_obat > 0
                else markup_global
            )

            # --------------------------------------
            # Ambil stok FIFO dan kunci batch
            # --------------------------------------
            cur.execute("""
                SELECT
                    obat_batch_id,
                    qty_sisa,
                    harga_beli
                FROM obat_batch_stok
                WHERE obat_id = %s
                  AND ruangan_id = %s
                  AND status = TRUE
                  AND qty_sisa > 0
                ORDER BY
                    exp_date ASC NULLS LAST,
                    tanggal_masuk ASC,
                    obat_batch_id ASC
                FOR UPDATE
            """, (obat_id, ruangan_id))

            batches = cur.fetchall()

            sisa_qty = qty
            total_hpp = Decimal("0")

            for batch in batches:

                if sisa_qty <= 0:
                    break

                qty_batch = Decimal(str(batch[1]))
                harga_beli = Decimal(str(batch[2]))

                ambil = min(qty_batch, sisa_qty)

                total_hpp += ambil * harga_beli
                sisa_qty -= ambil

            # --------------------------------------
            # Stok tidak cukup
            # --------------------------------------
            if sisa_qty > 0:
                raise Exception(
                    f"Stok BHP/BMHP tidak cukup untuk obat ID {obat_id}. "
                    f"Kekurangan: {sisa_qty}"
                )

            if total_hpp <= 0:
                raise Exception(
                    f"HPP obat ID {obat_id} tidak valid"
                )

            # --------------------------------------
            # Hitung harga jual dan PPN
            # --------------------------------------
            total_jual = total_hpp * (
                Decimal("1") + markup / Decimal("100")
            )

            ppn_rp = total_jual * (
                ppn / Decimal("100")
            )

            subtotal = total_jual + ppn_rp

            # Pembulatan 2 desimal
            total_hpp = total_hpp.quantize(
                Decimal("0.01"), ROUND_HALF_UP
            )

            total_jual = total_jual.quantize(
                Decimal("0.01"), ROUND_HALF_UP
            )

            ppn_rp = ppn_rp.quantize(
                Decimal("0.01"), ROUND_HALF_UP
            )

            subtotal = subtotal.quantize(
                Decimal("0.01"), ROUND_HALF_UP
            )

            hpp_avg = (
                total_hpp / qty
            ).quantize(
                Decimal("0.01"), ROUND_HALF_UP
            )

            detail_data.append({
                "obat_id": obat_id,
                "qty": qty,
                "hpp_avg": hpp_avg,
                "harga_jual": total_jual,
                "ppn_persen": ppn,
                "ppn_rp": ppn_rp,
                "subtotal": subtotal
            })

            total_subtotal += total_jual
            total_ppn += ppn_rp
            grand_total += subtotal

        # ==========================================
        # 4. INSERT HEADER
        # NOMOR OTOMATIS DARI TRIGGER POSTGRESQL
        # ==========================================
        cur.execute("""
            INSERT INTO obat_penjualan_bhp_trx (
                kunjungan_id,
                pasien_id,
                ruangan_id,
                users_id,
                total_subtotal,
                total_ppn,
                grand_total,
                keterangan
            )
            VALUES (
                %s, %s, %s, %s,
                %s, %s, %s, %s
            )
            RETURNING
                obat_penjualan_bhp_id,
                no_penjualan
        """, (
            kunjungan_id,
            pasien_id,
            ruangan_id,
            session["users_id"],
            total_subtotal,
            total_ppn,
            grand_total,
            header.get("keterangan")
        ))

        header_result = cur.fetchone()

        obat_penjualan_bhp_id = header_result[0]
        no_penjualan = header_result[1]

        # ==========================================
        # 5. INSERT DETAIL
        # TRIGGER FIFO OTOMATIS BERJALAN
        # ==========================================
        for detail in detail_data:

            cur.execute("""
                INSERT INTO obat_penjualan_bhp_detail (
                    obat_penjualan_bhp_id,
                    obat_id,
                    qty,
                    hpp_avg,
                    harga_jual,
                    ppn_persen,
                    ppn_rp,
                    subtotal
                )
                VALUES (
                    %s, %s, %s, %s,
                    %s, %s, %s, %s
                )
                RETURNING obat_penjualan_bhp_detail_id
            """, (
                obat_penjualan_bhp_id,
                detail["obat_id"],
                detail["qty"],
                detail["hpp_avg"],
                detail["harga_jual"],
                detail["ppn_persen"],
                detail["ppn_rp"],
                detail["subtotal"]
            ))

            detail_id = cur.fetchone()[0]

            # Trigger trg_fifo_penjualan_bhp
            # otomatis mencatat batch dan mengurangi stok.

        # ==========================================
        # 6. COMMIT
        # ==========================================
        db.commit()

        return jsonify({
            "success": True,
            "message": "Transaksi BHP/BMHP berhasil disimpan",
            "obat_penjualan_bhp_id": obat_penjualan_bhp_id,
            "no_penjualan": no_penjualan,
            "total_subtotal": float(total_subtotal),
            "total_ppn": float(total_ppn),
            "grand_total": float(grand_total)
        })

    except Exception as e:

        db.rollback()

        print("ERROR SIMPAN BHP/BMHP:", str(e))

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        cur.close()
        db.close()



# =========================================================
# GET RIWAYAT PEMAKAIAN BHP / BMHP BERDASARKAN KUNJUNGAN
# =========================================================
@daftar_pasien.route("/api/klinik/bmhp/riwayat", methods=["GET"])
def get_riwayat_bmhp():

    if "users_id" not in session:
        return jsonify({
            "success": False,
            "message": "Sesi login telah berakhir."
        }), 401

    kunjungan_id = request.args.get("kunjungan_id", type=int)
    ruangan_id = request.args.get("ruangan_id", type=int)

    if not kunjungan_id or not ruangan_id:
        return jsonify({
            "success": False,
            "message": "kunjungan_id dan ruangan_id wajib diisi."
        }), 400

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # =============================================
        # AMBIL HEADER DAN DETAIL PEMAKAIAN BHP/BMHP
        # FILTER KUNJUNGAN DAN RUANGAN
        # =============================================
        cur.execute("""
            SELECT
                bh.obat_penjualan_bhp_id,
                bh.no_penjualan,
                bh.tanggal_penjualan,
                bh.kunjungan_id,
                bh.pasien_id,
                bh.ruangan_id,
                rm.ruangan_nama,
                bh.total_subtotal,
                bh.total_ppn,
                bh.grand_total,
                bh.keterangan,
                bh.pembayaran_kunjungan_id,

                bd.obat_penjualan_bhp_detail_id,
                bd.obat_id,
                o.kode_obat,
                o.nama_obat,
                bd.qty,
                bd.hpp_avg,
                bd.harga_jual,
                bd.ppn_persen,
                bd.ppn_rp,
                bd.subtotal

            FROM obat_penjualan_bhp_trx bh

            JOIN obat_penjualan_bhp_detail bd
                ON bd.obat_penjualan_bhp_id =
                   bh.obat_penjualan_bhp_id

            JOIN obat_mst o
                ON o.obat_id = bd.obat_id

            LEFT JOIN ruangan_mst rm
                ON rm.ruangan_id = bh.ruangan_id

            WHERE
                bh.kunjungan_id = %s
                AND bh.ruangan_id = %s

            ORDER BY
                bh.tanggal_penjualan ASC,
                bh.obat_penjualan_bhp_id ASC,
                bd.obat_penjualan_bhp_detail_id ASC

        """, (kunjungan_id, ruangan_id))

        rows = cur.fetchall()

        # =============================================
        # FORMAT DATA DETAIL
        # =============================================
        from decimal import Decimal
        from datetime import date, datetime

        def serialize(value):
            if isinstance(value, Decimal):
                return float(value)

            if isinstance(value, (date, datetime)):
                return value.isoformat()

            return value

        data = []

        for r in rows:
            data.append({
                "obat_penjualan_bhp_id": r[0],
                "no_penjualan": r[1],
                "tanggal_penjualan": serialize(r[2]),
                "kunjungan_id": r[3],
                "pasien_id": r[4],
                "ruangan_id": r[5],
                "nama_ruangan": r[6],

                "total_subtotal": serialize(r[7]),
                "total_ppn": serialize(r[8]),
                "grand_total": serialize(r[9]),
                "keterangan": r[10],
                "pembayaran_kunjungan_id": r[11],

                "obat_penjualan_bhp_detail_id": r[12],
                "obat_id": r[13],
                "kode_obat": r[14],
                "nama_obat": r[15],
                "qty": serialize(r[16]),
                "hpp_avg": serialize(r[17]),
                "harga_jual": serialize(r[18]),
                "ppn_persen": serialize(r[19]),
                "ppn_rp": serialize(r[20]),
                "subtotal": serialize(r[21])
            })

        return jsonify({
            "success": True,
            "kunjungan_id": kunjungan_id,
            "ruangan_id": ruangan_id,
            "jumlah": len(data),
            "data": data
        })

    except Exception as e:
        print("[ERROR GET RIWAYAT BMHP]", str(e))

        return jsonify({
            "success": False,
            "message": "Gagal mengambil riwayat BHP/BMHP."
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()



# =========================================================
# HAPUS PENJUALAN BHP / BMHP
# =========================================================
@daftar_pasien.route(
    "/api/obat/penjualan_bhp/hapus/<int:obat_penjualan_bhp_id>",
    methods=["DELETE"]
)
def hapus_penjualan_bhp(obat_penjualan_bhp_id):

    db = get_db()
    cur = db.cursor()

    try:

        # =========================
        # CEK HEADER PENJUALAN
        # =========================
        cur.execute("""
            SELECT pembayaran_kunjungan_id
            FROM obat_penjualan_bhp_trx
            WHERE obat_penjualan_bhp_id = %s
            FOR UPDATE
        """, (obat_penjualan_bhp_id,))

        row = cur.fetchone()

        if not row:
            return jsonify(
                success=False,
                message="Data penjualan BHP/BMHP tidak ditemukan"
            )

        pembayaran_id = row[0]

        # =========================
        # CEK SUDAH DIBAYAR / BELUM
        # =========================
        if pembayaran_id is not None:
            return jsonify(
                success=False,
                message="Data tidak bisa dihapus karena sudah terhubung dengan pembayaran kasir"
            )

        # =========================
        # HAPUS DETAIL PENJUALAN
        # Trigger FIFO rollback berjalan di sini
        # =========================
        cur.execute("""
            DELETE FROM obat_penjualan_bhp_detail
            WHERE obat_penjualan_bhp_id = %s
        """, (obat_penjualan_bhp_id,))

        # =========================
        # HAPUS HEADER PENJUALAN
        # =========================
        cur.execute("""
            DELETE FROM obat_penjualan_bhp_trx
            WHERE obat_penjualan_bhp_id = %s
        """, (obat_penjualan_bhp_id,))

        # =========================
        # COMMIT
        # =========================
        db.commit()

        return jsonify(
            success=True,
            message="Penjualan BHP/BMHP berhasil dihapus dan stok FIFO telah dikembalikan"
        )

    except Exception as e:
        db.rollback()

        print("[ERROR HAPUS PENJUALAN BHP]", str(e))

        return jsonify(
            success=False,
            message=str(e)
        ), 500

    finally:
        cur.close()
