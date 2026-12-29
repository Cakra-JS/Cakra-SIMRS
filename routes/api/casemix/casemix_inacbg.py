from flask import Blueprint, jsonify, session, request
from extensions.db import get_db


casemix_inacbg_api = Blueprint(
    "casemix_inacbg_api",
    __name__
)

from flask import Blueprint, jsonify
from extensions.db import get_db


casemix_inacbg_api = Blueprint(
    "casemix_inacbg_api",
    __name__
)


@casemix_inacbg_api.route(
    "/api/casemix/inacbg/pasien/<int:kunjungan_id>",
    methods=["GET"]
)
def get_pasien_inacbg(kunjungan_id):

    conn = get_db()
    cur = conn.cursor()

    try:
        query = """
            SELECT
                -- ==================================================
                -- IDENTITAS PASIEN
                -- ==================================================
                p.pasien_id,
                p.no_rm,
                p.nama_lengkap,
                p.nomor_identitas,
                p.jenis_kelamin,
                p.tempat_lahir,
                p.tanggal_lahir,
                p.alamat,

                -- ==================================================
                -- KUNJUNGAN
                -- ==================================================
                k.kunjungan_id,
                k.nomor_kunjungan,
                k.tanggal_kunjungan,
                k.kunjungan_inap_id,
                k.umur,

                CASE
                    WHEN ki.kunjungan_inap_id IS NOT NULL
                    THEN 'RANAP'
                    ELSE 'RAJAL'
                END AS jenis_kunjungan,

                -- ==================================================
                -- RUANGAN
                -- ==================================================
                COALESCE(ri.ruangan_id, rj.ruangan_id)
                    AS ruangan_id,

                COALESCE(ri.ruangan_nama, rj.ruangan_nama)
                    AS ruangan_nama,

                -- ==================================================
                -- INSTALASI
                -- ==================================================
                COALESCE(ii.instalasi_id, ij.instalasi_id)
                    AS instalasi_id,

                COALESCE(ii.instalasi_nama, ij.instalasi_nama)
                    AS instalasi_nama,

                -- ==================================================
                -- DOKTER / DPJP
                -- ==================================================
                COALESCE(
                    di.dokter_id,
                    d2.dokter_id,
                    dj.dokter_id
                ) AS dokter_id,

                COALESCE(
                    NULLIF(TRIM(CONCAT_WS(' ',
                        NULLIF(TRIM(di.gelar_depan), ''),
                        NULLIF(TRIM(di.nama_dokter), ''),
                        NULLIF(TRIM(di.gelar_belakang), '')
                    )), ''),
                    NULLIF(TRIM(CONCAT_WS(' ',
                        NULLIF(TRIM(d2.gelar_depan), ''),
                        NULLIF(TRIM(d2.nama_dokter), ''),
                        NULLIF(TRIM(d2.gelar_belakang), '')
                    )), ''),
                    NULLIF(TRIM(CONCAT_WS(' ',
                        NULLIF(TRIM(dj.gelar_depan), ''),
                        NULLIF(TRIM(dj.nama_dokter), ''),
                        NULLIF(TRIM(dj.gelar_belakang), '')
                    )), '')
                ) AS nama_dokter,

                -- ==================================================
                -- TANGGAL RAWAT
                -- ==================================================

                CASE
                    WHEN ki.kunjungan_inap_id IS NOT NULL
                    THEN ki.tanggal_inap
                    ELSE k.tanggal_kunjungan
                END AS tanggal_masuk,

                CASE
                    WHEN ki.kunjungan_inap_id IS NOT NULL
                    THEN COALESCE(
                        kepulangan.tanggal_pulang,
                        ki.tanggal_pulang
                    )
                    ELSE k.tanggal_kunjungan
                END AS tanggal_pulang,

                -- ==================================================
                -- CARA BAYAR
                -- ==================================================
                COALESCE(
                    ki.cara_bayar_id,
                    k.cara_bayar_id
                ) AS cara_bayar_id,

                cb.cara_bayar_nama,

                -- ==================================================
                -- PENJAMIN
                -- ==================================================
                COALESCE(
                    ki.penjamin_id,
                    k.penjamin_id
                ) AS penjamin_id,

                pj.penjamin_nama,
                pj.eklaim_payor_id,
                pj.eklaim_payor_cd,
                pj.eklaim_cob_cd,

                -- ==================================================
                -- KEPUlangan
                -- ==================================================
                kepulangan.kunjungan_pulang_id,
                kepulangan.cara_pulang_id,
                kepulangan.cara_pulang_kode,
                kepulangan.cara_pulang_nama,
                kepulangan.kondisi_pulang_id,
                kepulangan.cara_pulang_kondisi_kode,
                kepulangan.cara_pulang_kondisi_nama,
                kepulangan.discharge_status,
                kepulangan.keterangan AS keterangan_pulang,

                -- ==================================================
                -- SEP
                -- ==================================================
                sep.sep_id,
                sep.no_sep,
                sep.tgl_sep,
                sep.nomor_asuransi,
                sep.hak_kelas,
                sep.jenis_pelayanan,
                sep.poli_tujuan,
                sep.diagnosa_awal,

                sep.ppk_pelayanan,
                sep.asal_rujukan,
                sep.rujukan_keluar_id,
                sep.ppk_rujukan,
                sep.nama_ppk_rujukan,
                sep.tgl_rujukan,
                sep.no_rujukan,

                sep.kelas_rawat_naik,
                sep.pembiayaan,
                sep.penanggung_jawab,
                sep.poli_eksekutif,
                sep.cob,
                sep.katarak,

                sep.laka_lantas,
                sep.no_lp,
                sep.tgl_kejadian,
                sep.keterangan_kejadian,
                sep.suplesi,
                sep.no_sep_suplesi,
                sep.kd_propinsi,
                sep.kd_kabupaten,
                sep.kd_kecamatan,

                sep.tujuan_kunj,
                sep.flag_procedure,
                sep.kd_penunjang,
                sep.assesment_pel,
                sep.no_surat_skdp,
                sep.kode_dpjp,
                sep.dpjp_layan,
                sep.no_telp,
                sep.user_bpjs

            FROM kunjungan_trx k

            JOIN pasien_mst p
                ON p.pasien_id = k.pasien_id

            -- ==================================================
            -- RAWAT INAP
            -- ==================================================
            LEFT JOIN kunjungan_inap_trx ki
                ON ki.kunjungan_inap_id = k.kunjungan_inap_id

            -- ==================================================
            -- RUANGAN
            -- ==================================================
            LEFT JOIN ruangan_mst rj
                ON rj.ruangan_id = k.ruangan_id

            LEFT JOIN ruangan_mst ri
                ON ri.ruangan_id = ki.ruangan_id

            -- ==================================================
            -- INSTALASI
            -- ==================================================
            LEFT JOIN instalasi_mst ij
                ON ij.instalasi_id = rj.instalasi_id

            LEFT JOIN instalasi_mst ii
                ON ii.instalasi_id = ri.instalasi_id

            -- ==================================================
            -- DOKTER
            -- ==================================================
            LEFT JOIN dokter_mst dj
                ON dj.dokter_id = k.dokter_id

            LEFT JOIN dokter_mst di
                ON di.dokter_id = ki.dpjp1_id

            LEFT JOIN dokter_mst d2
                ON d2.dokter_id = ki.dpjp2_id

            -- ==================================================
            -- CARA BAYAR
            -- ==================================================
            LEFT JOIN cara_bayar_mst cb
                ON cb.cara_bayar_id = COALESCE(
                    ki.cara_bayar_id,
                    k.cara_bayar_id
                )

            -- ==================================================
            -- PENJAMIN
            -- ==================================================
            LEFT JOIN penjamin_mst pj
                ON pj.penjamin_id = COALESCE(
                    ki.penjamin_id,
                    k.penjamin_id
                )

            -- ==================================================
            -- DATA KEPULANGAN
            -- RAJAL DAN RANAP
            -- ==================================================
            LEFT JOIN LATERAL (
                SELECT
                    kp.kunjungan_pulang_id,
                    kp.tanggal_pulang,
                    kp.cara_pulang_id,
                    cp.cara_pulang_kode,
                    cp.cara_pulang_nama,
                    kp.kondisi_pulang_id,
                    ck.cara_pulang_kondisi_kode,
                    ck.cara_pulang_kondisi_nama,
                    ck.inacbg_id AS discharge_status,
                    kp.keterangan

                FROM kunjungan_pulang_trx kp

                LEFT JOIN cara_pulang_mst cp
                    ON cp.cara_pulang_id = kp.cara_pulang_id

                LEFT JOIN cara_pulang_kondisi_mst ck
                    ON ck.cara_pulang_kondisi_id =
                       kp.kondisi_pulang_id

                WHERE
                    (
                        ki.kunjungan_inap_id IS NOT NULL
                        AND kp.kunjungan_nginap_id =
                            ki.kunjungan_inap_id
                    )
                    OR
                    (
                        ki.kunjungan_inap_id IS NULL
                        AND kp.kunjungan_id = k.kunjungan_id
                    )

                ORDER BY
                    kp.tanggal_pulang DESC NULLS LAST,
                    kp.kunjungan_pulang_id DESC

                LIMIT 1
            ) kepulangan ON TRUE

            -- ==================================================
            -- SEP
            -- ==================================================
            LEFT JOIN LATERAL (
                SELECT
                    s.*,
                    rm.rujukan_keluar_kode AS ppk_rujukan,
                    rm.rujukan_keluar_nama AS nama_ppk_rujukan

                FROM bpjs_sep_trx s

                LEFT JOIN rujukan_keluar_mst rm
                    ON rm.rujukan_keluar_id =
                       s.rujukan_keluar_id

                WHERE
                    (
                        ki.sep_id IS NOT NULL
                        AND s.sep_id = ki.sep_id
                    )
                    OR
                    (
                        ki.sep_id IS NULL
                        AND s.kunjungan_id = k.kunjungan_id
                    )

                ORDER BY s.sep_id DESC
                LIMIT 1
            ) sep ON TRUE

            WHERE k.kunjungan_id = %s

            LIMIT 1
        """

        cur.execute(query, (kunjungan_id,))
        row = cur.fetchone()

        if not row:
            return jsonify({
                "success": False,
                "message": "Data kunjungan tidak ditemukan."
            }), 404

        columns = [desc[0] for desc in cur.description]
        data = dict(zip(columns, row))

        # FORMAT TANGGAL UNTUK JSON
        for key, value in data.items():
            if hasattr(value, "isoformat"):
                data[key] = value.isoformat()

        return jsonify({
            "success": True,
            "data": data
        }), 200

    except Exception as e:
        print("ERROR GET PASIEN INA-CBG:", str(e))

        return jsonify({
            "success": False,
            "message": "Gagal mengambil data pasien INA-CBG."
        }), 500

    finally:
        cur.close()


@casemix_inacbg_api.route(
    "/api/casemix/inacbg/tindakan/<int:kunjungan_id>",
    methods=["GET"]
)
def get_tindakan_inacbg(kunjungan_id):

    conn = get_db()
    cur = conn.cursor()

    try:

        # ====================================================
        # 1. RINGKASAN BIAYA PER KELOMPOK BPJS
        # ====================================================

        query_kelompok = """
            SELECT
                kb.kelompok_bpjs_id,
                kb.kelompok_bpjs_nama,

                COALESCE(
                    SUM(kd.harga * kd.jumlah),
                    0
                ) AS total_biaya

            FROM kelompok_bpjs_mst kb

            LEFT JOIN tindakan_mst t
                ON t.kelompok_bpjs_id = kb.kelompok_bpjs_id

            LEFT JOIN kunjungan_detail kd
                ON kd.tindakan_id = t.tindakan_id
                AND kd.kunjungan_id = %s

            WHERE kb.status = TRUE

            GROUP BY
                kb.kelompok_bpjs_id,
                kb.kelompok_bpjs_nama

            ORDER BY kb.kelompok_bpjs_id
        """

        cur.execute(query_kelompok, (kunjungan_id,))
        kelompok_rows = cur.fetchall()

        kelompok = []

        for row in kelompok_rows:
            kelompok.append({
                "kelompok_bpjs_id": row[0],
                "kelompok_bpjs_nama": row[1],
                "total_biaya": float(row[2] or 0)
            })

        # ====================================================
        # 2. RINCIAN TINDAKAN
        # ====================================================

        query_tindakan = """
            SELECT
                kd.kunjungan_detail_id,
                kd.kunjungan_id,

                kd.tindakan_id,
                t.tindakan_nama,

                t.kelompok_bpjs_id,
                kb.kelompok_bpjs_nama,

                CASE
                    WHEN t.kelompok_bpjs_id IS NULL
                         OR kb.kelompok_bpjs_id IS NULL
                    THEN 'BELUM_MAPPING'
                    ELSE 'MAPPED'
                END AS status_mapping,

                kd.jumlah,
                kd.harga,

                (kd.harga * kd.jumlah) AS subtotal

            FROM kunjungan_detail kd

            JOIN tindakan_mst t
                ON t.tindakan_id = kd.tindakan_id

            LEFT JOIN kelompok_bpjs_mst kb
                ON kb.kelompok_bpjs_id = t.kelompok_bpjs_id

            WHERE kd.kunjungan_id = %s

            ORDER BY
                t.kelompok_bpjs_id NULLS LAST,
                t.tindakan_nama
        """

        cur.execute(query_tindakan, (kunjungan_id,))
        tindakan_rows = cur.fetchall()

        tindakan = []

        total_tindakan = 0
        total_belum_mapping = 0
        jumlah_belum_mapping = 0

        for row in tindakan_rows:

            subtotal = float(row[9] or 0)

            item = {
                "kunjungan_detail_id": row[0],
                "kunjungan_id": row[1],
                "tindakan_id": row[2],
                "tindakan_nama": row[3],
                "kelompok_bpjs_id": row[4],
                "kelompok_bpjs_nama": row[5],
                "status_mapping": row[6],
                "jumlah": row[7],
                "harga": float(row[8] or 0),
                "subtotal": subtotal
            }

            tindakan.append(item)

            total_tindakan += subtotal

            if row[6] == "BELUM_MAPPING":
                total_belum_mapping += subtotal
                jumlah_belum_mapping += 1

        # ====================================================
        # 3. TOTAL BIAYA KELOMPOK
        # ====================================================

        total_biaya_kelompok = sum(
            item["total_biaya"]
            for item in kelompok
        )

        # ====================================================
        # 4. RESPONSE
        # ====================================================

        return jsonify({
            "success": True,
            "data": {
                "kunjungan_id": kunjungan_id,

                "total_tindakan": total_tindakan,

                "total_biaya_kelompok": total_biaya_kelompok,

                "total_belum_mapping": total_belum_mapping,

                "jumlah_belum_mapping": jumlah_belum_mapping,

                "kelompok": kelompok,

                "tindakan": tindakan
            }
        }), 200

    except Exception as e:

        print("ERROR GET TINDAKAN INA-CBG:", str(e))

        return jsonify({
            "success": False,
            "message": "Gagal mengambil rincian tindakan INA-CBG."
        }), 500

    finally:
        cur.close()

@casemix_inacbg_api.route(
    "/api/casemix/inacbg/kelompok-bpjs",
    methods=["GET"]
)
def get_kelompok_bpjs_inacbg():

    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT
                kelompok_bpjs_id,
                kelompok_bpjs_nama
            FROM kelompok_bpjs_mst
            WHERE status = TRUE
            ORDER BY kelompok_bpjs_id
        """)

        rows = cur.fetchall()

        data = [
            {
                "kelompok_bpjs_id": row[0],
                "kelompok_bpjs_nama": row[1]
            }
            for row in rows
        ]

        return jsonify({
            "success": True,
            "data": data
        }), 200

    except Exception as e:
        print("ERROR GET KELOMPOK BPJS:", str(e))
        return jsonify({
            "success": False,
            "message": "Gagal mengambil master kelompok BPJS."
        }), 500

    finally:
        cur.close()
        conn.close()

@casemix_inacbg_api.route(
    "/api/casemix/inacbg/mapping-tindakan",
    methods=["POST"]
)
def simpan_mapping_tindakan_inacbg():

    conn = get_db()
    cur = conn.cursor()

    try:
        data = request.get_json(silent=True) or {}

        tindakan_id = data.get("tindakan_id")
        kelompok_bpjs_id = data.get("kelompok_bpjs_id")

        if not tindakan_id or not kelompok_bpjs_id:
            return jsonify({
                "success": False,
                "message": "Tindakan dan kelompok BPJS wajib dipilih."
            }), 400

        # Pastikan kelompok BPJS tersedia dan aktif
        cur.execute("""
            SELECT kelompok_bpjs_id
            FROM kelompok_bpjs_mst
            WHERE kelompok_bpjs_id = %s
              AND status = TRUE
        """, (kelompok_bpjs_id,))

        if not cur.fetchone():
            return jsonify({
                "success": False,
                "message": "Kelompok BPJS tidak ditemukan atau tidak aktif."
            }), 404

        # Update master tindakan
        cur.execute("""
            UPDATE tindakan_mst
            SET kelompok_bpjs_id = %s
            WHERE tindakan_id = %s
            RETURNING tindakan_id
        """, (kelompok_bpjs_id, tindakan_id))

        updated = cur.fetchone()

        if not updated:
            conn.rollback()
            return jsonify({
                "success": False,
                "message": "Data tindakan tidak ditemukan."
            }), 404

        conn.commit()

        return jsonify({
            "success": True,
            "message": "Mapping tindakan berhasil disimpan.",
            "data": {
                "tindakan_id": updated[0],
                "kelompok_bpjs_id": kelompok_bpjs_id
            }
        }), 200

    except Exception as e:
        conn.rollback()
        print("ERROR SIMPAN MAPPING INA-CBG:", str(e))

        return jsonify({
            "success": False,
            "message": "Gagal menyimpan mapping tindakan."
        }), 500

    finally:
        cur.close()
        conn.close()