
from flask import Blueprint, jsonify, request, session
from extensions.db import get_db

radiologi_order_api = Blueprint(
    "radiologi_order_api",
    __name__,
    url_prefix="/api/radiologi/order"
)


# ==========================================
# LIST ORDER RADIOLOGI
# ==========================================
@radiologi_order_api.route("/list", methods=["GET"])
def get_radiologi_order_list():

    if "role_id" not in session:
        return jsonify({
            "success": True,
            "count": 0,
            "data": []
        })

    db = None
    cur = None

    try:
        db = get_db()
        cur = db.cursor()

        start_date = request.args.get("start_date")
        end_date = request.args.get("end_date")
        status = request.args.get("status")
        search = request.args.get("search")

        query = """
            SELECT
                ro.radiologi_order_id,
                COALESCE(
                    NULLIF(ro.kunjungan_id, 0),
                    ki.kunjungan_id
                ) AS kunjungan_id,
                ro.kunjungan_inap_id,
                ro.pasien_id,

                TO_CHAR(
                    ro.tanggal_order,
                    'YYYY-MM-DD HH24:MI'
                ) AS tanggal,

                k.nomor_kunjungan,
                p.no_rm,
                TRIM(p.nama_lengkap) AS nama_pasien,

                TRIM(
                    COALESCE(d.gelar_depan || ' ', '') ||
                    d.nama_dokter ||
                    COALESCE(' ' || d.gelar_belakang, '')
                ) AS dokter,

                r.ruangan_nama,
                ro.nomor_order_radiologi,
                ro.no_antrian,
                ro.status_antrian,
                ro.keterangan

            FROM radiologi_order_trx ro

            JOIN pasien_mst p
                ON p.pasien_id = ro.pasien_id

            LEFT JOIN kunjungan_inap_trx ki
                ON ki.kunjungan_inap_id = ro.kunjungan_inap_id

            LEFT JOIN kunjungan_trx k
                ON k.kunjungan_id = COALESCE(
                    NULLIF(ro.kunjungan_id, 0),
                    ki.kunjungan_id
                )

            LEFT JOIN dokter_mst d
                ON d.dokter_id = ro.dokter_id

            LEFT JOIN ruangan_mst r
                ON r.ruangan_id = ro.ruangan_asal_id

            WHERE 1=1
        """

        params = []

        # ======================================
        # FILTER TANGGAL
        # ======================================
        if start_date and end_date:
            query += """
                AND DATE(ro.tanggal_order)
                BETWEEN %s AND %s
            """
            params.extend([start_date, end_date])

        # ======================================
        # FILTER STATUS
        # ======================================
        if status:
            query += """
                AND ro.status_antrian = %s
            """
            params.append(status)

        # ======================================
        # SEARCH PASIEN / NO RM / NO ORDER
        # ======================================
        if search:
            like = f"%{search}%"

            query += """
                AND (
                    p.no_rm ILIKE %s
                    OR p.nama_lengkap ILIKE %s
                    OR ro.nomor_order_radiologi ILIKE %s
                )
            """

            params.extend([like, like, like])

        # ======================================
        # URUTAN DATA
        # ======================================
        query += """
            ORDER BY
                ro.no_antrian ASC,
                ro.tanggal_order DESC
        """

        cur.execute(query, tuple(params))
        rows = cur.fetchall()

        # ======================================
        # FORMAT JSON
        # ======================================
        data = [
            {
                "radiologi_order_id": row[0],
                "kunjungan_id": row[1],
                "kunjungan_inap_id": row[2],
                "pasien_id": row[3],
                "tanggal": row[4],
                "no_kunjungan": row[5],
                "no_rm": row[6],
                "nama_pasien": row[7].strip() if row[7] else None,
                "dokter": row[8],
                "ruangan": row[9],
                "nomor_order_radiologi": row[10],
                "no_antrian": row[11],
                "status": row[12],
                "keterangan": row[13]
            }
            for row in rows
        ]

        return jsonify({
            "success": True,
            "count": len(data),
            "data": data
        })

    except Exception as e:
        print("ERROR LIST ORDER RADIOLOGI:", str(e))

        return jsonify({
            "success": False,
            "message": "Gagal mengambil daftar order Radiologi",
            "data": []
        }), 500

    finally:
        # Cursor ditutup terlebih dahulu, lalu koneksi dikembalikan ke pool.
        try:
            if cur:
                cur.close()
        finally:
            if db:
                db.close()


# ==========================================
# DETAIL ORDER RADIOLOGI
# ==========================================
@radiologi_order_api.route("/detail", methods=["GET"])
def get_radiologi_order_detail():

    radiologi_order_id = request.args.get("radiologi_order_id")

    if not radiologi_order_id:
        return jsonify({
            "success": False,
            "message": "radiologi_order_id wajib diisi",
            "data": []
        }), 400

    db = None
    cur = None

    try:
        db = get_db()
        cur = db.cursor()

        # ======================================
        # 1. AMBIL DETAIL PEMERIKSAAN RADIOLOGI
        # ======================================

        cur.execute("""
            SELECT
                rd.radiologi_order_detail_id,
                rd.radiologi_order_id,
                rd.radiologi_tindakan_id,
                rd.tindakan_id,
                rd.tarif_tindakan_id,
                rd.qty,
                rd.harga,
                rd.subtotal,
                rd.catatan,

                rtm.radiologi_tindakan_nama,
                rtm.radiologi_modalitas_id,
                tm.tindakan_nama,

                rmm.radiologi_modalitas_nama,
                rmm.radiologi_modalitas_kode

            FROM radiologi_order_detail rd

            LEFT JOIN radiologi_tindakan_mst rtm
                ON rtm.radiologi_tindakan_id =
                   rd.radiologi_tindakan_id

            LEFT JOIN tindakan_mst tm
                ON tm.tindakan_id = rd.tindakan_id

            LEFT JOIN radiologi_modalitas_mst rmm
                ON rmm.radiologi_modalitas_id =
                   rtm.radiologi_modalitas_id

            WHERE rd.radiologi_order_id = %s

            ORDER BY rd.radiologi_order_detail_id ASC

        """, (radiologi_order_id,))

        rows = cur.fetchall()

        data = []
        detail_ids = []

        for row in rows:

            detail = {
                "radiologi_order_detail_id": row[0],
                "radiologi_order_id": row[1],
                "radiologi_tindakan_id": row[2],
                "tindakan_id": row[3],
                "tarif_tindakan_id": row[4],
                "qty": row[5],
                "harga": float(row[6] or 0),
                "subtotal": float(row[7] or 0),
                "catatan": row[8],

                # DATA PEMERIKSAAN
                "nama_pemeriksaan": row[9],
                "radiologi_modalitas_id": row[10],
                "tindakan_nama": row[11],

                # NAMA KELOMPOK / MODALITAS
                "kelompok": row[12],
                "modalitas_kode": row[13],

                # KOMPONEN TARIF
                "komponen": []
            }

            data.append(detail)

            detail_ids.append(row[0])

        # ======================================
        # 2. AMBIL KOMPONEN TARIF
        # ======================================

        if detail_ids:

            cur.execute("""
                SELECT
                    radiologi_order_detail_komponen_id,
                    radiologi_order_detail_id,
                    komponen_tarif_id,
                    harga_satuan,
                    subtotal

                FROM radiologi_order_detail_komponen

                WHERE radiologi_order_detail_id = ANY(%s)

                ORDER BY radiologi_order_detail_komponen_id ASC

            """, (detail_ids,))

            komponen_rows = cur.fetchall()

            # ======================================
            # 3. KELOMPOKKAN KOMPONEN
            # ======================================

            komponen_map = {}

            for row in komponen_rows:

                detail_id = row[1]

                if detail_id not in komponen_map:
                    komponen_map[detail_id] = []

                komponen_map[detail_id].append({

                    "radiologi_order_detail_komponen_id": row[0],
                    "radiologi_order_detail_id": row[1],
                    "komponen_tarif_id": row[2],
                    "harga_satuan": float(row[3] or 0),
                    "subtotal": float(row[4] or 0)

                })

            # ======================================
            # 4. GABUNGKAN KOMPONEN KE DETAIL
            # ======================================

            for detail in data:

                detail["komponen"] = komponen_map.get(
                    detail["radiologi_order_detail_id"],
                    []
                )

        # ======================================
        # 5. RESPONSE JSON
        # ======================================

        return jsonify({
            "success": True,
            "count": len(data),
            "data": data
        })

    except Exception as e:

        print("ERROR DETAIL RADIOLOGI:", str(e))

        return jsonify({
            "success": False,
            "message": "Gagal mengambil detail order Radiologi",
            "data": []
        }), 500

    finally:
        try:
            if cur:
                cur.close()
        finally:
            if db:
                db.close()



# ==========================================
# MASTER TINDAKAN RADIOLOGI + TARIF
# ==========================================
@radiologi_order_api.route("/master-tindakan", methods=["GET"])
def get_master_tindakan_radiologi():

    radiologi_order_id = request.args.get("radiologi_order_id")

    if not radiologi_order_id:
        return jsonify({
            "success": False,
            "message": "radiologi_order_id wajib diisi",
            "data": []
        }), 400

    db = None
    cur = None

    try:
        db = get_db()
        cur = db.cursor()

        # ======================================
        # 1. AMBIL ORDER DAN KELAS PELAYANAN
        # ======================================

        cur.execute("""
            SELECT
                rot.radiologi_order_id,
                rot.kunjungan_id,
                rot.kunjungan_inap_id,
                rot.ruangan_asal_id,
                rm.kelas_pelayanan_id
            FROM radiologi_order_trx rot
            LEFT JOIN ruangan_mst rm
                ON rm.ruangan_id = rot.ruangan_asal_id
            WHERE rot.radiologi_order_id = %s
        """, (radiologi_order_id,))

        order = cur.fetchone()

        if not order:
            return jsonify({
                "success": False,
                "message": "Order Radiologi tidak ditemukan",
                "data": []
            }), 404

        kunjungan_id = order[1]
        kunjungan_inap_id = order[2]
        ruangan_asal_id = order[3]
        kelas_pelayanan_id = 7

        if not kelas_pelayanan_id:
            return jsonify({
                "success": False,
                "message": "Kelas pelayanan ruangan asal tidak ditemukan",
                "data": []
            }), 400

        # ======================================
        # 2. AMBIL CARA BAYAR
        # ======================================

        cara_bayar_id = None
        penjamin_id = None

        if kunjungan_inap_id:

            cur.execute("""
                SELECT
                    cara_bayar_id,
                    penjamin_id
                FROM kunjungan_inap_trx
                WHERE kunjungan_inap_id = %s
            """, (kunjungan_inap_id,))

        else:

            cur.execute("""
                SELECT
                    cara_bayar_id,
                    penjamin_id
                FROM kunjungan_trx
                WHERE kunjungan_id = %s
            """, (kunjungan_id,))

        kunjungan = cur.fetchone()

        if not kunjungan:
            return jsonify({
                "success": False,
                "message": "Data kunjungan tidak ditemukan",
                "data": []
            }), 404

        cara_bayar_id = kunjungan[0]
        penjamin_id = kunjungan[1]

        # ======================================
        # 3. AMBIL MASTER TINDAKAN + TARIF
        # ======================================

        cur.execute("""
            SELECT
                rtm.radiologi_tindakan_id,
                rtm.radiologi_modalitas_id,
                rtm.tindakan_id,
                rtm.radiologi_tindakan_nama,
                rtm.radiologi_tindakan_dicom_modality,
                rtm.radiologi_tindakan_template_hasil,

                rmm.radiologi_modalitas_nama,
                rmm.radiologi_modalitas_kode,

                tm.tindakan_nama,

                tt.tarif_tindakan_id,
                tt.kelas_pelayanan_id,
                tt.cara_bayar_id,
                tt.tarif_total,

                COALESCE((
                    SELECT json_agg(
                        json_build_object(
                            'tarif_detail_id', td.tarif_detail_id,
                            'tarif_tindakan_id', td.tarif_tindakan_id,
                            'komponen_tarif_id', td.komponen_tarif_id,
                            'jumlah', td.jumlah
                        )
                        ORDER BY td.tarif_detail_id
                    )
                    FROM tarif_tindakan_komponen td
                    WHERE td.tarif_tindakan_id =
                          tt.tarif_tindakan_id
                ), '[]'::json) AS komponen

            FROM radiologi_tindakan_mst rtm

            LEFT JOIN radiologi_modalitas_mst rmm
                ON rmm.radiologi_modalitas_id =
                   rtm.radiologi_modalitas_id

            LEFT JOIN tindakan_mst tm
                ON tm.tindakan_id = rtm.tindakan_id

            LEFT JOIN LATERAL (
                SELECT
                    t.tarif_tindakan_id,
                    t.kelas_pelayanan_id,
                    t.cara_bayar_id,
                    t.tarif_total

                FROM tarif_tindakan_mst t

                WHERE t.tindakan_id = rtm.tindakan_id
                  AND t.kelas_pelayanan_id = %s
                  AND t.cara_bayar_id = %s
                  AND t.status = TRUE

                ORDER BY t.tarif_tindakan_id DESC
                LIMIT 1

            ) tt ON TRUE

            WHERE rtm.radiologi_tindakan_status = TRUE

            ORDER BY
                rmm.radiologi_modalitas_nama ASC,
                rtm.radiologi_tindakan_nama ASC

        """, (
            kelas_pelayanan_id,
            cara_bayar_id
        ))

        rows = cur.fetchall()

        # ======================================
        # 4. SUSUN RESPONSE
        # ======================================

        data = []

        for row in rows:

            data.append({

                "radiologi_tindakan_id": row[0],
                "radiologi_modalitas_id": row[1],
                "tindakan_id": row[2],

                "nama_pemeriksaan": row[3],
                "dicom_modality": row[4],
                "template_hasil": row[5],

                "kelompok": row[6],
                "modalitas_kode": row[7],

                "tindakan_nama": row[8],

                "tarif_tindakan_id": row[9],
                "kelas_pelayanan_id": row[10],
                "cara_bayar_id": row[11],

                "harga": float(row[12] or 0),

                "komponen": row[13] or []

            })

        return jsonify({
            "success": True,
            "count": len(data),

            "context": {
                "radiologi_order_id": order[0],
                "kunjungan_id": kunjungan_id,
                "kunjungan_inap_id": kunjungan_inap_id,
                "ruangan_asal_id": ruangan_asal_id,
                "kelas_pelayanan_id": kelas_pelayanan_id,
                "cara_bayar_id": cara_bayar_id,
                "penjamin_id": penjamin_id
            },

            "data": data
        })

    except Exception as e:

        print("ERROR MASTER TINDAKAN RADIOLOGI:", str(e))

        return jsonify({
            "success": False,
            "message": "Gagal mengambil master tindakan Radiologi",
            "data": []
        }), 500

    finally:
        try:
            if cur:
                cur.close()
        finally:
            if db:
                db.close()



# ==========================================
# MASTER DOKTER RADIOLOGI
# ==========================================
@radiologi_order_api.route("/dokter-radiologi", methods=["GET"])
def get_dokter_radiologi():

    db = None
    cur = None

    try:
        db = get_db()
        cur = db.cursor()

        cur.execute("""
            SELECT DISTINCT
                d.dokter_id,
                d.nama_dokter,
                d.gelar_depan,
                d.gelar_belakang

            FROM dokter_ruangan_map drm

            JOIN dokter_mst d
                ON d.dokter_id = drm.dokter_id

            JOIN ruangan_mst r
                ON r.ruangan_id = drm.ruangan_id

            WHERE LOWER(TRIM(r.ruangan_nama)) = 'radiologi'
              AND r.status = TRUE
              AND d.status = TRUE

            ORDER BY d.nama_dokter ASC
        """)

        rows = cur.fetchall()

        data = []

        for row in rows:

            nama_dokter = " ".join(filter(None, [
                row[2],
                row[1],
                row[3]
            ]))

            data.append({
                "dokter_id": row[0],
                "nama_dokter": nama_dokter.strip()
            })

        return jsonify({
            "success": True,
            "count": len(data),
            "data": data
        })

    except Exception as e:

        print("ERROR DOKTER RADIOLOGI:", str(e))

        return jsonify({
            "success": False,
            "message": "Gagal mengambil data dokter Radiologi",
            "data": []
        }), 500

    finally:
        try:
            if cur:
                cur.close()
        finally:
            if db:
                db.close()
