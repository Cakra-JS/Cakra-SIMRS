# routes/api/klinik/daftar_pasien.py

from flask import Blueprint, request, jsonify, session
from extensions.db import get_db
from datetime import datetime, timezone, timedelta, time
from time import perf_counter
from routes.api.satu_sehat.oauth_satusehat import get_satusehat_config


from routes.api.satu_sehat.encounter_satusehat_inprogress import (
    create_encounter_inprogress_full_payload,
    put_encounter_inprogress_to_satusehat
)



daftar_pasien_inap = Blueprint("daftar_pasien_inap", __name__)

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


@daftar_pasien_inap.route("/api/rawat_inap/pasien", methods=["GET"])
def get_pasien_inap():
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

    # SORT ANTRIAN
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

            TO_CHAR(
                k.tanggal_kunjungan,
                'YYYY-MM-DD HH24:MI:SS'
            ) AS tanggal_kunjungan,

            kit.ruangan_id,
            kit.dpjp1_id,

            k.cara_bayar_id,

            r.kelas_pelayanan_id,
            r.instalasi_id,

            k.penjamin_id,

            -- DATA KAMAR DAN BED AKTIF
            kk.kamar_id,
            km.kamar_kode,
            kk.bed_id,
            bm.no_bed,
            kk.kelas_pelayanan_id AS kelas_kamar_id,
            kk.tanggal_masuk AS tanggal_masuk_kamar,
            COALESCE(k.umur, '') AS umur,
            COALESCE(sep.no_sep, '') AS no_sep,
            COALESCE(sep.status_validasi, '') AS sep_status,
            EXISTS(
                SELECT 1 FROM informed_consent_trx ic
                WHERE ic.kunjungan_id = k.kunjungan_id
            ) AS has_inform_consent,
            k.batal_periksa_id,
            COALESCE(bp.alasan, '') AS batal_alasan,
            COALESCE(bp.approver_nama, '') AS batal_approver

        FROM kunjungan_trx k

        JOIN pasien_mst p
            ON p.pasien_id = k.pasien_id

        JOIN kunjungan_inap_trx kit
            ON kit.kunjungan_inap_id = k.kunjungan_inap_id

        JOIN ruangan_mst r
            ON r.ruangan_id = kit.ruangan_id

        JOIN cara_bayar_mst cb
            ON cb.cara_bayar_id = k.cara_bayar_id

        LEFT JOIN dokter_mst d
            ON d.dokter_id = kit.dpjp1_id

        LEFT JOIN penjamin_mst pen
            ON pen.penjamin_id = k.penjamin_id

        -- AMBIL PENEMPATAN KAMAR AKTIF
        LEFT JOIN LATERAL (
            SELECT
                kkt.kamar_id,
                kkt.bed_id,
                kkt.kelas_pelayanan_id,
                kkt.tanggal_masuk
            FROM kunjungan_inap_kamar_trx kkt
            WHERE kkt.kunjungan_inap_id = kit.kunjungan_inap_id
              AND kkt.tanggal_keluar IS NULL
            ORDER BY
                kkt.tanggal_masuk DESC,
                kkt.kunjungan_kamar_id DESC
            LIMIT 1
        ) kk ON TRUE

        -- MASTER KAMAR
        LEFT JOIN kamar_mst km
            ON km.kamar_id = kk.kamar_id

        -- MASTER BED
        LEFT JOIN bed_mst bm
            ON bm.bed_id = kk.bed_id
           AND bm.kamar_id = kk.kamar_id

        LEFT JOIN LATERAL (
            SELECT no_sep, status_validasi
            FROM bpjs_sep_trx
            WHERE kunjungan_id = k.kunjungan_id
            ORDER BY sep_id DESC
            LIMIT 1
        ) sep ON TRUE

        LEFT JOIN batal_periksa_trx bp
            ON bp.batal_periksa_id = k.batal_periksa_id

        WHERE k.batal_periksa_id IS NULL
          AND r.instalasi_id = 5
          AND kit.ruangan_id = ANY(%s)
    """

    params = [akses_ruangan]

    # FILTER RUANGAN
    if ruangan:
        query += " AND kit.ruangan_id = %s"
        params.append(ruangan)

    # FILTER DOKTER
    if dokter:
        query += " AND kit.dpjp1_id = %s"
        params.append(dokter)

    # FILTER PENJAMIN
    if penjamin:
        query += " AND k.penjamin_id = %s"
        params.append(penjamin)

    # FILTER TANGGAL MASUK KAMAR AKTIF
    if start_date and end_date:
        query += """
            AND DATE(kk.tanggal_masuk) BETWEEN %s AND %s
        """
        params.extend([start_date, end_date])

    # PENCARIAN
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

    # SORT DAN LIMIT
    query += f"""
        ORDER BY
            kk.tanggal_masuk,
            k.nomor_antrian {sort_antrian.upper()}
        LIMIT 500
    """

    conn = get_db()
    cur = conn.cursor()

    try:
        # ==========================================
        # 1. UKUR WAKTU SQL + FETCH
        # ==========================================
        waktu_mulai = perf_counter()

        cur.execute(query, tuple(params))
        rows = cur.fetchall()

        waktu_query = (perf_counter() - waktu_mulai) * 1000

        print(
            f"[PERFORMA PASIEN INAP] SQL + FETCH: "
            f"{waktu_query:.2f} ms"
        )
        print(
            f"[PERFORMA PASIEN INAP] JUMLAH ROW: "
            f"{len(rows)}"
        )

        # ==========================================
        # 2. UKUR MAPPING DATA
        # ==========================================
        waktu_mapping_mulai = perf_counter()

        data_pasien = [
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

                "penjamin_id": r[18],

                # DATA KAMAR DAN BED
                "kamar_id": r[19],
                "kamar_kode": r[20],
                "bed_id": r[21],
                "no_bed": r[22],
                "kelas_kamar_id": r[23],

                "tanggal_masuk_kamar": (
                    r[24].strftime("%Y-%m-%d %H:%M:%S")
                    if r[24] else None
                ),
                "umur": r[25] or "",
                "no_sep": r[26] or "",
                "sep_status": r[27] or "",
                "has_inform_consent": bool(r[28]),
                "batal_periksa_id": r[29],
                "batal_alasan": r[30] or "",
                "batal_approver": r[31] or ""
            }
            for r in rows
        ]

        waktu_mapping = (
            perf_counter() - waktu_mapping_mulai
        ) * 1000

        # ==========================================
        # 3. UKUR SERIALISASI JSON
        # ==========================================
        waktu_json_mulai = perf_counter()

        response = jsonify(data_pasien)

        waktu_json = (
            perf_counter() - waktu_json_mulai
        ) * 1000

        # ==========================================
        # 4. HASIL PENGUKURAN
        # ==========================================
        print(
            f"[PERFORMA PASIEN INAP] MAPPING: "
            f"{waktu_mapping:.2f} ms"
        )
        print(
            f"[PERFORMA PASIEN INAP] JSON: "
            f"{waktu_json:.2f} ms"
        )

        return response

    except Exception as e:
        print("[ERROR GET PASIEN INAP]", e)

        return jsonify({
            "success": False,
            "message": "Gagal mengambil daftar pasien rawat inap"
        }), 500

    finally:
        cur.close()
        conn.close()





# ==============================
# DROPDOWN FILTER
# ==============================
@daftar_pasien_inap.route("/api/rawat_inap/filter", methods=["GET"])
def get_filter_inap():
    if "role_id" not in session:
        return jsonify({"ruangan": [], "dokter": []})

    waktu_total_mulai = perf_counter()

    role_id = session["role_id"]
    akses_ruangan = get_ruangan_access(role_id)

    if not akses_ruangan:
        return jsonify({"ruangan": [], "dokter": []})

    try:
        # ==========================================
        # 1. KONEKSI DATABASE
        # ==========================================
        waktu_koneksi_mulai = perf_counter()

        conn = get_db()
        cur = conn.cursor()

        waktu_koneksi = (
            perf_counter() - waktu_koneksi_mulai
        ) * 1000

        # ==========================================
        # 2. QUERY MASTER RUANGAN
        # ==========================================
        waktu_ruangan_mulai = perf_counter()

        cur.execute("""
            SELECT
                ruangan_id,
                ruangan_nama
            FROM ruangan_mst
            WHERE instalasi_id IN ('5')
              AND ruangan_id = ANY(%s)
            ORDER BY ruangan_nama
        """, (akses_ruangan,))

        ruangan_rows = cur.fetchall()

        ruangan_data = [
            {"id": r[0], "nama": r[1]}
            for r in ruangan_rows
        ]

        waktu_ruangan = (
            perf_counter() - waktu_ruangan_mulai
        ) * 1000

        # ==========================================
        # 3. QUERY MASTER DOKTER
        # ==========================================
        waktu_dokter_mulai = perf_counter()

        try:
            cur.execute("""
                SELECT DISTINCT
                    d.dokter_id,
                    d.nama_dokter
                FROM dokter_mst d
                JOIN dokter_ruangan_map rdm
                    ON rdm.dokter_id = d.dokter_id
                WHERE rdm.ruangan_id = ANY(%s)
                ORDER BY d.nama_dokter
            """, (akses_ruangan,))

            dokter_rows = cur.fetchall()

            dokter_data = [
                {"id": d[0], "nama": d[1]}
                for d in dokter_rows
            ]

        except Exception as e:
            print("[ERROR FILTER DOKTER]", e)
            dokter_data = []

        waktu_dokter = (
            perf_counter() - waktu_dokter_mulai
        ) * 1000

        # ==========================================
        # 3B. QUERY MASTER PENJAMIN
        # ==========================================
        cur.execute("""
            SELECT penjamin_id, penjamin_nama
            FROM penjamin_mst
            WHERE status = TRUE
            ORDER BY penjamin_nama
        """)
        penjamin_data = [
            {"id": r[0], "nama": r[1]}
            for r in cur.fetchall()
        ]

        # ==========================================
        # 4. SERIALISASI JSON
        # ==========================================
        waktu_json_mulai = perf_counter()

        response = jsonify({
            "ruangan": ruangan_data,
            "dokter": dokter_data,
            "penjamin": penjamin_data
        })

        waktu_json = (
            perf_counter() - waktu_json_mulai
        ) * 1000

        # ==========================================
        # 5. LOG PERFORMA
        # ==========================================
        waktu_total = (
            perf_counter() - waktu_total_mulai
        ) * 1000

        print(
            f"[PERFORMA FILTER INAP] KONEKSI: "
            f"{waktu_koneksi:.2f} ms"
        )

        print(
            f"[PERFORMA FILTER INAP] QUERY RUANGAN: "
            f"{waktu_ruangan:.2f} ms"
        )

        print(
            f"[PERFORMA FILTER INAP] QUERY DOKTER: "
            f"{waktu_dokter:.2f} ms"
        )

        print(
            f"[PERFORMA FILTER INAP] JSON: "
            f"{waktu_json:.2f} ms"
        )

        print(
            f"[PERFORMA FILTER INAP] TOTAL: "
            f"{waktu_total:.2f} ms"
        )

        print(
            f"[PERFORMA FILTER INAP] JUMLAH RUANGAN: "
            f"{len(ruangan_data)} | JUMLAH DOKTER: "
            f"{len(dokter_data)}"
        )

        return response

    except Exception as e:
        print("[ERROR GET FILTER INAP]", e)

        return jsonify({
            "ruangan": [],
            "dokter": []
        }), 500

    finally:
        if 'cur' in locals():
            cur.close()

        if 'conn' in locals():
            conn.close()


# ==============================
# SEARCH DIAGNOSA X
# ==============================
@daftar_pasien_inap.route("/api/diagnosa_x/search")
def search_diagnosa_x_inap():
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
@daftar_pasien_inap.route("/api/diagnosa_ix/search")
def search_diagnosa_ix_inap():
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
@daftar_pasien_inap.route("/api/obat/search", methods=["GET"])
def search_obat_inap():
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



@daftar_pasien_inap.route("/api/rawat_inap/kunjungan/masuk_pemeriksaan", methods=["POST"])
def masuk_pemeriksaan_inap():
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
@daftar_pasien_inap.route("/api/rawat_inap/pasien/<int:pasien_id>/riwayat", methods=["GET"])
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

                -- ringkasan diagnosa (ICD-10 utama saja, mendukung standalone & SOAP)
                (
                    SELECT string_agg(dx.diagnosa_x_nama, ', ')
                    FROM soap_diagnosa_icd10_trx sd
                    LEFT JOIN soap_trx s ON s.soap_id = sd.soap_id
                    JOIN diagnosa_x_mst dx ON dx.diagnosa_x_id = sd.diagnosa_x_id
                    WHERE COALESCE(sd.kunjungan_id, s.kunjungan_id) = k.kunjungan_id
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


@daftar_pasien_inap.route("/api/rawat_inap/pasien/export_excel", methods=["GET"])
def export_excel_pasien_inap():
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

@daftar_pasien_inap.route("/api/master/cara-pulang_inap", methods=["GET"])
def get_cara_pulang_inap():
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

@daftar_pasien_inap.route("/api/master/cara-pulang_inap/<int:cara_pulang_id>/kondisi", methods=["GET"])
def get_kondisi_cara_pulang_inap(cara_pulang_id):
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
@daftar_pasien_inap.route("/api/master/rujukan-keluar_inap", methods=["GET"])
def get_rujukan_keluar_inap():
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
@daftar_pasien_inap.route("/api/master/jenis-rujukan_inap", methods=["GET"])
def get_jenis_rujukan_inap():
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
@daftar_pasien_inap.route("/api/master/ruangan_inap", methods=["GET"])
def get_ruangan_master_inap():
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
@daftar_pasien_inap.route("/api/master/jadwal-dokter_inap", methods=["GET"])
def get_jadwal_dokter_inap():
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


@daftar_pasien_inap.route("/api/rawat_inap/rencana-pulang_inap", methods=["POST"])
def simpan_rencana_pulang_inap():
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


@daftar_pasien_inap.route("/api/rawat_inap/mutasi/ruangan", methods=["GET"])
def get_ruangan_mutasi():
    if "users_id" not in session:
        return jsonify([]), 401

    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT
                r.ruangan_id,
                r.ruangan_nama,
                r.instalasi_id,

                r.kelas_pelayanan_id,
                kp.kelas_pelayanan_nama,

                km.kamar_id,
                km.kamar_kode,

                bm.bed_id,
                bm.no_bed,
                bm.status_bed,

                -- STATUS KETERSEDIAAN
                CASE
                    WHEN penghuni.pasien_id IS NOT NULL
                        THEN 'TERISI'
                    WHEN bm.status_bed = 'TERSEDIA'
                        THEN 'TERSEDIA'
                    ELSE COALESCE(bm.status_bed, 'TIDAK TERSEDIA')
                END AS status_ketersediaan,

                -- IDENTITAS PASIEN PENGHUNI
                penghuni.pasien_id AS pasien_penghuni_id,
                penghuni.no_rm AS rm_penghuni,
                penghuni.nama_lengkap AS nama_penghuni

            FROM ruangan_mst r

            LEFT JOIN kelas_pelayanan_mst kp
                ON kp.kelas_pelayanan_id = r.kelas_pelayanan_id

            LEFT JOIN kamar_mst km
                ON km.ruangan_id = r.ruangan_id

            LEFT JOIN bed_mst bm
                ON bm.kamar_id = km.kamar_id
               AND bm.is_active = true

            -- AMBIL PASIEN YANG MENEMPATI BED
            LEFT JOIN LATERAL (
                SELECT
                    kt.pasien_id,
                    p.no_rm,
                    p.nama_lengkap

                FROM kunjungan_inap_kamar_trx kkt

                JOIN kunjungan_inap_trx kit
                    ON kit.kunjungan_inap_id = kkt.kunjungan_inap_id

                JOIN kunjungan_trx kt
                    ON kt.kunjungan_inap_id = kit.kunjungan_inap_id

                JOIN pasien_mst p
                    ON p.pasien_id = kt.pasien_id

                WHERE kkt.kamar_id = bm.kamar_id
                  AND kkt.bed_id = bm.bed_id
                  AND kkt.tanggal_keluar IS NULL

                ORDER BY
                    kkt.tanggal_masuk DESC,
                    kkt.kunjungan_kamar_id DESC

                LIMIT 1
            ) penghuni ON TRUE

            WHERE r.instalasi_id IN (5, 6)
              AND r.status = true

            ORDER BY
                r.instalasi_id,
                r.ruangan_nama,
                km.kamar_kode,
                bm.no_bed
        """)

        rows = cur.fetchall()

        return jsonify([
            {
                "ruangan_id": r[0],
                "ruangan_nama": r[1],
                "instalasi_id": r[2],

                "kelas_pelayanan_id": r[3],
                "kelas_pelayanan_nama": r[4],

                "kamar_id": r[5],
                "kamar_kode": r[6],

                "bed_id": r[7],
                "no_bed": r[8],
                "status_bed": r[9],

                "status_ketersediaan": r[10],

                "pasien_penghuni_id": r[11],
                "rm_penghuni": r[12],
                "nama_penghuni": r[13]
            }
            for r in rows
        ])

    except Exception as e:
        print("[ERROR RUANGAN MUTASI]", e)

        return jsonify({
            "success": False,
            "message": "Gagal mengambil data ruangan, kamar dan bed"
        }), 500

    finally:
        cur.close()
        conn.close()



@daftar_pasien_inap.route(
    "/api/rawat_inap/mutasi/riwayat/<int:kunjungan_inap_id>",
    methods=["GET"]
)
def get_riwayat_kamar_mutasi(kunjungan_inap_id):

    if "users_id" not in session:
        return jsonify({
            "success": False,
            "message": "Session tidak ditemukan"
        }), 401

    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT
                kkt.kunjungan_kamar_id,
                kkt.kunjungan_inap_id,

                kkt.ruangan_id,
                rm.ruangan_nama,

                kkt.kamar_id,
                km.kamar_kode,

                kkt.bed_id,
                bm.no_bed,

                kkt.kelas_pelayanan_id,

                kkt.tanggal_masuk,
                kkt.tanggal_keluar

            FROM kunjungan_inap_kamar_trx kkt

            LEFT JOIN ruangan_mst rm
                ON rm.ruangan_id = kkt.ruangan_id

            LEFT JOIN kamar_mst km
                ON km.kamar_id = kkt.kamar_id

            LEFT JOIN bed_mst bm
                ON bm.bed_id = kkt.bed_id
               AND bm.kamar_id = kkt.kamar_id

            WHERE kkt.kunjungan_inap_id = %s

            ORDER BY
                kkt.tanggal_masuk DESC,
                kkt.kunjungan_kamar_id DESC
        """, (kunjungan_inap_id,))

        rows = cur.fetchall()

        data = [
            {
                "kunjungan_kamar_id": r[0],
                "kunjungan_inap_id": r[1],

                "ruangan_id": r[2],
                "ruangan_nama": r[3],

                "kamar_id": r[4],
                "kamar_kode": r[5],

                "bed_id": r[6],
                "no_bed": r[7],

                "kelas_pelayanan_id": r[8],

                "tanggal_masuk": (
                    r[9].isoformat() if r[9] else None
                ),

                "tanggal_keluar": (
                    r[10].isoformat() if r[10] else None
                )
            }
            for r in rows
        ]

        return jsonify({
            "success": True,
            "total": len(data),
            "data": data
        })

    except Exception as e:
        print("[ERROR RIWAYAT KAMAR MUTASI]", e)

        return jsonify({
            "success": False,
            "message": "Gagal mengambil riwayat penempatan kamar"
        }), 500

    finally:
        cur.close()
        conn.close()




# =====================================================
# SIMPAN MUTASI RAWAT INAP
# =====================================================
@daftar_pasien_inap.route("/api/rawat_inap/mutasi/simpan", methods=["POST"])
def simpan_mutasi_rawat_inap():

    if "users_id" not in session:
        return jsonify({
            "success": False,
            "message": "Session tidak ditemukan"
        }), 401

    data = request.get_json(silent=True) or {}

    users_id = session.get("users_id")

    kunjungan_inap_id = data.get("kunjungan_inap_id")
    ruangan_tujuan_id = data.get("ruangan_tujuan_id")
    kelas_pelayanan_id = data.get("kelas_pelayanan_id")
    bed_tujuan_id = data.get("bed_tujuan_id")
    tanggal_pindah = data.get("tanggal_pindah")
    jam_pindah = data.get("jam_pindah")
    alasan = data.get("alasan")

    # ==========================================
    # VALIDASI INPUT
    # ==========================================
    wajib = {
        "kunjungan_inap_id": kunjungan_inap_id,
        "ruangan_tujuan_id": ruangan_tujuan_id,
        "kelas_pelayanan_id": kelas_pelayanan_id,
        "bed_tujuan_id": bed_tujuan_id,
        "tanggal_pindah": tanggal_pindah,
        "jam_pindah": jam_pindah
    }

    for field, value in wajib.items():
        if value is None or str(value).strip() == "":
            return jsonify({
                "success": False,
                "message": f"{field} wajib diisi"
            }), 400

    # ==========================================
    # FORMAT TANGGAL DAN JAM
    # ==========================================
    try:
        waktu_pindah = datetime.strptime(
            f"{tanggal_pindah} {jam_pindah}",
            "%Y-%m-%d %H:%M"
        )
    except ValueError:
        return jsonify({
            "success": False,
            "message": "Format tanggal atau jam pindah tidak valid"
        }), 400

    conn = get_db()
    cur = conn.cursor()

    try:

        # ==========================================
        # 1. LOCK DATA KUNJUNGAN INAP
        # ==========================================
        cur.execute("""
            SELECT
                kunjungan_inap_id,
                kunjungan_id,
                ruangan_id,
                kelas_pelayanan_id,
                kunjungan_kamar_id
            FROM kunjungan_inap_trx
            WHERE kunjungan_inap_id = %s
            FOR UPDATE
        """, (kunjungan_inap_id,))

        inap = cur.fetchone()

        if not inap:
            raise Exception("Data kunjungan rawat inap tidak ditemukan")

        kunjungan_id = inap[1]

        # ==========================================
        # 2. AMBIL DAN LOCK PENEMPATAN KAMAR AKTIF
        # ==========================================
        cur.execute("""
            SELECT
                kunjungan_kamar_id,
                kamar_id,
                bed_id
            FROM kunjungan_inap_kamar_trx
            WHERE kunjungan_inap_id = %s
              AND tanggal_keluar IS NULL
            ORDER BY
                tanggal_masuk DESC,
                kunjungan_kamar_id DESC
            LIMIT 1
            FOR UPDATE
        """, (kunjungan_inap_id,))

        kamar_lama = cur.fetchone()

        if not kamar_lama:
            raise Exception("Penempatan kamar aktif tidak ditemukan")

        kunjungan_kamar_lama_id = kamar_lama[0]
        kamar_lama_id = kamar_lama[1]
        bed_lama_id = kamar_lama[2]

        # ==========================================
        # 3. VALIDASI BED TUJUAN DAN LOCK
        # ==========================================
        cur.execute("""
            SELECT
                bm.bed_id,
                bm.kamar_id,
                bm.status_bed,
                bm.is_active,
                km.ruangan_id
            FROM bed_mst bm
            JOIN kamar_mst km
                ON km.kamar_id = bm.kamar_id
            WHERE bm.bed_id = %s
            FOR UPDATE OF bm
        """, (bed_tujuan_id,))

        bed_tujuan = cur.fetchone()

        if not bed_tujuan:
            raise Exception("Bed tujuan tidak ditemukan")

        kamar_tujuan_id = bed_tujuan[1]
        status_bed_tujuan = bed_tujuan[2]
        bed_aktif = bed_tujuan[3]
        ruangan_bed_tujuan_id = bed_tujuan[4]

        if not bed_aktif:
            raise Exception("Bed tujuan tidak aktif")

        if ruangan_bed_tujuan_id != int(ruangan_tujuan_id):
            raise Exception("Bed tidak sesuai dengan ruangan tujuan")

        if int(bed_tujuan_id) == int(bed_lama_id):
            raise Exception("Bed tujuan sama dengan bed yang sedang ditempati")

        if status_bed_tujuan != "TERSEDIA":
            raise Exception("Bed tujuan sudah tidak tersedia")

        # ==========================================
        # 4. TUTUP PENEMPATAN KAMAR LAMA
        # ==========================================
        cur.execute("""
            UPDATE kunjungan_inap_kamar_trx
            SET
                tanggal_keluar = %s,
                keterangan = %s
            WHERE kunjungan_kamar_id = %s
              AND tanggal_keluar IS NULL
        """, (
            waktu_pindah,
            alasan,
            kunjungan_kamar_lama_id
        ))

        if cur.rowcount != 1:
            raise Exception("Gagal menutup penempatan kamar lama")

        # ==========================================
        # 5. INSERT PENEMPATAN KAMAR BARU
        # ==========================================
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
                tanggal_keluar,
                keterangan,
                users_id,
                created_at
            )
            SELECT
                kit.kunjungan_inap_id,
                kit.pasien_id,
                kit.kunjungan_id,
                %s,
                %s,
                %s,
                %s,
                %s,
                NULL,
                NULL,
                %s,
                NOW()
            FROM kunjungan_inap_trx kit
            WHERE kit.kunjungan_inap_id = %s
            RETURNING kunjungan_kamar_id
        """, (
            kelas_pelayanan_id,
            ruangan_tujuan_id,
            kamar_tujuan_id,
            bed_tujuan_id,
            waktu_pindah,
            users_id,
            kunjungan_inap_id
        ))

        hasil_insert = cur.fetchone()

        if not hasil_insert:
            raise Exception("Gagal membuat penempatan kamar baru")

        kunjungan_kamar_baru_id = hasil_insert[0]

        # ==========================================
        # 6. UPDATE KUNJUNGAN INAP
        # ==========================================
        cur.execute("""
            UPDATE kunjungan_inap_trx
            SET
                kunjungan_kamar_id = %s,
                kelas_pelayanan_id = %s,
                ruangan_id = %s
            WHERE kunjungan_inap_id = %s
        """, (
            kunjungan_kamar_baru_id,
            kelas_pelayanan_id,
            ruangan_tujuan_id,
            kunjungan_inap_id
        ))

        if cur.rowcount != 1:
            raise Exception("Gagal memperbarui data kunjungan inap")

        # ==========================================
        # 7. BED LAMA MENJADI TERSEDIA
        # ==========================================
        cur.execute("""
            UPDATE bed_mst
            SET
                status_bed = 'TERSEDIA',
                updated_at = NOW()
            WHERE bed_id = %s
              AND kamar_id = %s
        """, (
            bed_lama_id,
            kamar_lama_id
        ))

        if cur.rowcount != 1:
            raise Exception("Gagal memperbarui status bed lama")

        # ==========================================
        # 8. BED TUJUAN MENJADI TERISI
        # ==========================================
        cur.execute("""
            UPDATE bed_mst
            SET
                status_bed = 'TERISI',
                updated_at = NOW()
            WHERE bed_id = %s
              AND kamar_id = %s
              AND status_bed = 'TERSEDIA'
        """, (
            bed_tujuan_id,
            kamar_tujuan_id
        ))

        if cur.rowcount != 1:
            raise Exception("Gagal memperbarui status bed tujuan")

        # ==========================================
        # SEMUA BERHASIL - COMMIT
        # ==========================================
        conn.commit()

        return jsonify({
            "success": True,
            "message": "Mutasi rawat inap berhasil disimpan",
            "data": {
                "kunjungan_inap_id": kunjungan_inap_id,
                "kunjungan_kamar_lama_id": kunjungan_kamar_lama_id,
                "kunjungan_kamar_baru_id": kunjungan_kamar_baru_id,
                "ruangan_id": int(ruangan_tujuan_id),
                "kamar_id": kamar_tujuan_id,
                "bed_id": int(bed_tujuan_id)
            }
        })

    except Exception as e:

        # ==========================================
        # JIKA SATU GAGAL, SEMUA ROLLBACK
        # ==========================================
        conn.rollback()

        print("[ERROR MUTASI RAWAT INAP]", e)

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()
