from flask import Blueprint, request, jsonify
from extensions.db import get_db

tarif_inap = Blueprint("tarif_inap", __name__)

# =========================
# GET LIST TINDAKAN BY KUNJUNGAN
# =========================
@tarif_inap.route("/api/rawat_inap/tarif", methods=["GET"])
def get_tarif_tindakan_inap():
    kunjungan_id = request.args.get("kunjungan_id")
    keyword = request.args.get("q", "").strip().lower()

    if not kunjungan_id:
        return jsonify([])

    conn = get_db()
    cur = conn.cursor()

    try:
        # Gunakan k.kunjungan_id + LEFT JOIN agar tetap muncul meski mapping ruangan/kelas belum lengkap,
        # sambil tetap memprioritaskan tindakan yang termapping ke ruangan & kelas/cara bayar pasien.
        query = """
            WITH visit_ctx AS (
                SELECT
                    k.kunjungan_id,
                    k.cara_bayar_id,
                    COALESCE(kk.ruangan_id, kit.ruangan_id, k.ruangan_id) AS eff_ruangan_id,
                    COALESCE(kk.kelas_pelayanan_id, kit.kelas_pelayanan_id, r.kelas_pelayanan_id) AS eff_kelas_id
                FROM kunjungan_trx k
                LEFT JOIN kunjungan_inap_trx kit
                    ON kit.kunjungan_inap_id = k.kunjungan_inap_id
                LEFT JOIN LATERAL (
                    SELECT kkt.ruangan_id, kkt.kelas_pelayanan_id
                    FROM kunjungan_inap_kamar_trx kkt
                    WHERE kkt.kunjungan_inap_id = kit.kunjungan_inap_id
                      AND kkt.tanggal_keluar IS NULL
                    ORDER BY kkt.tanggal_masuk DESC, kkt.kunjungan_kamar_id DESC
                    LIMIT 1
                ) kk ON TRUE
                LEFT JOIN ruangan_mst r
                    ON r.ruangan_id = COALESCE(kit.ruangan_id, k.ruangan_id)
                WHERE k.kunjungan_id = %s
                LIMIT 1
            )
            SELECT
                t.tindakan_id,
                t.tindakan_nama,
                tt.tarif_tindakan_id,
                COALESCE(tt.tarif_total, 0) AS tarif_total,
                tt.kelas_pelayanan_id,
                EXISTS (
                    SELECT 1
                    FROM tindakan_ruangan_map trm
                    WHERE trm.tindakan_id = t.tindakan_id
                      AND trm.ruangan_id = vc.eff_ruangan_id
                ) AS is_mapped
            FROM visit_ctx vc
            JOIN tindakan_mst t
                ON COALESCE(t.status, TRUE) = TRUE
            LEFT JOIN LATERAL (
                SELECT
                    m.tarif_tindakan_id,
                    m.tarif_total,
                    m.kelas_pelayanan_id
                FROM tarif_tindakan_mst m
                WHERE m.tindakan_id = t.tindakan_id
                  AND COALESCE(m.status, TRUE) = TRUE
                ORDER BY
                    CASE
                        WHEN m.kelas_pelayanan_id = vc.eff_kelas_id AND m.cara_bayar_id = vc.cara_bayar_id THEN 0
                        WHEN m.cara_bayar_id = vc.cara_bayar_id THEN 1
                        WHEN m.kelas_pelayanan_id = vc.eff_kelas_id THEN 2
                        ELSE 3
                    END ASC,
                    m.tarif_tindakan_id ASC
                LIMIT 1
            ) tt ON TRUE
            WHERE (%s = '' OR t.tindakan_nama ILIKE %s)
              AND (
                  EXISTS (
                      SELECT 1
                      FROM tindakan_ruangan_map trm2
                      WHERE trm2.tindakan_id = t.tindakan_id
                        AND trm2.ruangan_id = vc.eff_ruangan_id
                  )
                  OR tt.tarif_tindakan_id IS NOT NULL
                  OR %s <> ''
              )
            ORDER BY
                CASE
                    WHEN EXISTS (
                        SELECT 1
                        FROM tindakan_ruangan_map trm3
                        WHERE trm3.tindakan_id = t.tindakan_id
                          AND trm3.ruangan_id = vc.eff_ruangan_id
                    ) THEN 0
                    ELSE 1
                END ASC,
                CASE WHEN tt.tarif_tindakan_id IS NOT NULL THEN 0 ELSE 1 END ASC,
                t.tindakan_nama ASC
            LIMIT 25
        """

        like_kw = f"%{keyword}%"
        cur.execute(query, (kunjungan_id, keyword, like_kw, keyword))
        rows = cur.fetchall()

        hasil = []
        for r in rows:
            tindakan_id = r[0]
            tarif_tindakan_id = r[2]

            komponen = []
            if tarif_tindakan_id:
                cur.execute(
                    """
                    SELECT
                        ttk.komponen_tarif_id,
                        ktm.nama_komponen,
                        ttk.jumlah
                    FROM tarif_tindakan_komponen ttk
                    JOIN komponen_tarif_mst ktm ON ktm.komponen_tarif_id = ttk.komponen_tarif_id
                    WHERE ttk.tarif_tindakan_id = %s
                    """,
                    (tarif_tindakan_id,),
                )
                komponen = [
                    {"komponen_id": k[0], "nama": k[1], "jumlah": float(k[2])}
                    for k in cur.fetchall()
                ]

            hasil.append({
                "id": tindakan_id,
                "nama": r[1],
                "tarif": float(r[3] or 0),
                "tarif_tindakan_id": tarif_tindakan_id,
                "kelas_pelayanan_id": r[4],
                "is_mapped": bool(r[5]),
                "komponen": komponen,
            })

        return jsonify(hasil)
    finally:
        cur.close()
        conn.close()


# =========================
# SEARCH TINDAKAN (GENERAL)
# =========================
@tarif_inap.route("/api/tindakan/search", methods=["GET"])
def search_tindakan_inap():
    keyword = request.args.get("q", "").strip().lower()
    if not keyword:
        return jsonify([])

    conn = get_db()
    cur = conn.cursor()

    query = """
        SELECT 
            t.tindakan_id,
            t.tindakan_nama
        FROM tindakan_mst t
        WHERE LOWER(t.tindakan_nama) LIKE %s
        ORDER BY t.tindakan_nama
        LIMIT 20
    """

    cur.execute(query, (f"%{keyword}%",))
    rows = cur.fetchall()

    cur.close()
    conn.close()

    return jsonify([
        {"id": r[0], "nama": r[1]} 
        for r in rows
    ])

# =========================
# GET LIST LAB BY KUNJUNGAN
# =========================
@tarif_inap.route("/api/rawat_inap/tarif/lab", methods=["GET"])
def get_tarif_lab():
    kunjungan_id = request.args.get("kunjungan_id")
    keyword = request.args.get("q", "").strip().lower()

    if not kunjungan_id:
        return jsonify([])

    conn = get_db()
    cur = conn.cursor()

    query = """
        SELECT
            lp.lab_pemeriksaan_id,        -- 0
            lp.kode_pemeriksaan,          -- 1
            lp.nama_pemeriksaan,          -- 2

            lj.nama_jenis,                -- 3 (Kelompok Lab)

            t.tindakan_id,                -- 4
            t.tindakan_nama,              -- 5

            tt.tarif_tindakan_id,         -- 6
            COALESCE(tt.tarif_total, 0)   -- 7

        FROM kunjungan_trx k
        JOIN ruangan_mst r
            ON r.ruangan_id = k.ruangan_id

        JOIN lab_pemeriksaan_mst lp
            ON TRUE

        JOIN lab_jenis_pemeriksaan_mst lj
            ON lj.lab_jenis_pemeriksaan_id = lp.lab_jenis_pemeriksaan_id

        JOIN tindakan_mst t
            ON t.tindakan_id = lp.tindakan_id
           AND t.status = true

        JOIN tarif_tindakan_mst tt
            ON tt.tindakan_id = t.tindakan_id
           AND tt.kelas_pelayanan_id = 7      -- LAB
           AND tt.cara_bayar_id = k.cara_bayar_id
           AND tt.status = true

        WHERE k.kunjungan_id = %s
          AND (
              LOWER(lp.nama_pemeriksaan) LIKE %s
              OR LOWER(lp.kode_pemeriksaan) LIKE %s
          )

        ORDER BY lj.nama_jenis, lp.nama_pemeriksaan
        LIMIT 20
    """

    cur.execute(
        query,
        (
            kunjungan_id,
            f"%{keyword}%",
            f"%{keyword}%"
        )
    )

    rows = cur.fetchall()
    hasil = []

    for r in rows:
        tarif_tindakan_id = r[6]

        # ================= AMBIL KOMPONEN TARIF =================
        cur.execute("""
            SELECT 
                ttk.komponen_tarif_id,
                ktm.nama_komponen,
                ttk.jumlah
            FROM tarif_tindakan_komponen ttk
            JOIN komponen_tarif_mst ktm
              ON ktm.komponen_tarif_id = ttk.komponen_tarif_id
            WHERE ttk.tarif_tindakan_id = %s
        """, (tarif_tindakan_id,))

        komponen = [
            {
                "komponen_id": k[0],
                "nama": k[1],
                "jumlah": float(k[2])
            }
            for k in cur.fetchall()
        ]

        hasil.append({
            "pemeriksaan_lab_id": r[0],                     # lab_pemeriksaan_id  🔥 INI KUNCI
            "kode": r[1],                   # GDS / KOL / AU
            "nama": r[2],                   # Nama pemeriksaan
            "kelompok_lab": r[3],           # Kimia Klinik / Hematologi
            "tindakan_id": r[4],
            "tarif": float(r[7]),
            "tarif_tindakan_id": r[6],
            "komponen": komponen
        })

    cur.close()
    conn.close()

    return jsonify(hasil)


