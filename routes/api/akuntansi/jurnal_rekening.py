from flask import Blueprint, request, jsonify, session
from extensions.db import get_db
from flask import current_app

jurnal_rekening_bp = Blueprint(
    "jurnal_rekening_bp",
    __name__,
    url_prefix="/api/akuntansi/jurnal"
)

# =====================================================
# API: LIST INFORMASI JURNAL
# =====================================================

@jurnal_rekening_bp.route("/list", methods=["GET"])
def list_jurnal_rekening():
    conn = None
    cur = None

    try:
        start_date = request.args.get("start_date")
        end_date = request.args.get("end_date")
        search = request.args.get("search", "").strip()
        status = request.args.get("status", "")
        jenis = request.args.get("jenis", "")

        if not start_date or not end_date:
            return jsonify({
                "success": False,
                "message": "start_date dan end_date wajib diisi"
            }), 400

        conn = get_db()
        cur = conn.cursor()

        query = """
            SELECT
                -- 0 - 4: HEADER JURNAL
                jrt.jurnal_rekening_trx_id,
                jrt.tanggal_jurnal,
                jrt.status_jurnal,
                jj.jurnal_jenis_nama,
                jrt.source_table,

                -- 5 - 9: SUMBER KUNJUNGAN
                k.nomor_kunjungan,
                p.no_rm,
                p.nama_lengkap,
                rm_kd.ruangan_nama,
                tm.tindakan_nama,

                -- 10 - 15: SUMBER PENERIMAAN OBAT
                pot.nomor_penerimaan,
                pot.nomor_faktur,
                sm.supplier_nama,
                rm.ruangan_nama,
                om.kode_obat,
                om.nama_obat,

                -- 16 - 20: COA DAN NILAI JURNAL
                coa.jurnal_coa_code,
                coa.jurnal_coa_nama,
                jrd.debit,
                jrd.kredit,
                jrd.urutan,

                -- 21 - 28: SUMBER PENJUALAN OBAT / E-RESEP
                opt.no_penjualan,
                et.nomor_eresep,
                k_obat.nomor_kunjungan,
                p_obat.no_rm,
                p_obat.nama_lengkap,
                rm_obat.ruangan_nama,
                om_penjualan.kode_obat,
                om_penjualan.nama_obat,

                -- 29: DAFTAR SEMUA OBAT
                (
                    SELECT STRING_AGG(
                        DISTINCT
                        COALESCE(om2.kode_obat || ' - ', '') ||
                        COALESCE(om2.nama_obat, ''),
                        ', '
                    )
                    FROM obat_penjualan_detail opd2
                    LEFT JOIN obat_mst om2
                        ON opd2.obat_id = om2.obat_id
                    WHERE opd2.obat_penjualan_id =
                          opt.obat_penjualan_id
                ) AS daftar_obat,

                -- 30: NOMOR PEMBAYARAN
                pbt.no_pembayaran,

                -- 31 - 34: IDENTITAS KUNJUNGAN PEMBAYARAN
                k_bayar.nomor_kunjungan,
                p_bayar.no_rm,
                p_bayar.nama_lengkap,
                rm_bayar.ruangan_nama,
                -- 35 - 38: SUMBER MUTASI PERSEDIAAN
                omt.mutasi_id,
                rm_asal_mutasi.ruangan_nama AS ruangan_asal_mutasi,
                rm_tujuan_mutasi.ruangan_nama AS ruangan_tujuan_mutasi,

                (
                    SELECT STRING_AGG(
                        COALESCE(om_mut.kode_obat, '-') ||
                        ' - ' ||
                        COALESCE(om_mut.nama_obat, '-') ||
                        ' - QTY: ' ||
                        COALESCE(md_mut.qty_mutasi, 0)::TEXT,
                        ', '
                        ORDER BY md_mut.mutasi_detail_id
                    )
                    FROM obat_mutasi_detail md_mut
                    JOIN obat_mst om_mut
                        ON md_mut.obat_id = om_mut.obat_id
                    WHERE md_mut.mutasi_id = omt.mutasi_id
                ) AS daftar_obat_mutasi,
                -- 39 - 41: SUMBER PEMAKAIAN OBAT RUANGAN
                opr.obat_pemakaian_ruangan_id,
                rm_pemakaian.ruangan_nama AS ruangan_pemakaian,

                (
                    SELECT STRING_AGG(
                        COALESCE(om_pakai.kode_obat, '-') ||
                        ' - ' ||
                        COALESCE(om_pakai.nama_obat, '-') ||
                        ' - QTY: ' ||
                        COALESCE(pd_pakai.qty_keluar, 0)::TEXT,
                        ', '
                        ORDER BY pd_pakai.pemakaian_ruangan_detail_id
                    )
                    FROM obat_pemakaian_ruangan_detail pd_pakai
                    JOIN obat_mst om_pakai
                        ON pd_pakai.obat_id = om_pakai.obat_id
                    WHERE pd_pakai.obat_pemakaian_ruangan_id =
                          opr.obat_pemakaian_ruangan_id
                ) AS daftar_obat_pemakaian

            FROM jurnal_rekening_trx jrt

            JOIN jurnal_jenis_mst jj
                ON jj.jurnal_jenis_id = jrt.jurnal_jenis_id

            JOIN jurnal_rekening_detail jrd
                ON jrd.jurnal_rekening_trx_id =
                   jrt.jurnal_rekening_trx_id

            LEFT JOIN jurnal_coa_mst coa
                ON jrd.jurnal_coa_id = coa.jurnal_coa_id

            -- =====================================
            -- SUMBER KUNJUNGAN
            -- =====================================
            LEFT JOIN kunjungan_detail kd
                ON jrt.source_table = 'kunjungan_detail'
               AND jrt.source_id = kd.kunjungan_detail_id

            LEFT JOIN kunjungan_trx k
                ON kd.kunjungan_id = k.kunjungan_id

            LEFT JOIN pasien_mst p
                ON k.pasien_id = p.pasien_id

            LEFT JOIN ruangan_mst rm_kd
                ON kd.ruangan_id = rm_kd.ruangan_id

            LEFT JOIN tindakan_mst tm
                ON kd.tindakan_id = tm.tindakan_id

            -- =====================================
            -- SUMBER PENERIMAAN OBAT
            -- =====================================
            LEFT JOIN penerimaan_obat_detail pod
                ON jrt.source_table = 'penerimaan_obat_detail'
               AND jrt.source_id = pod.penerimaan_detail_id

            LEFT JOIN penerimaan_obat_trx pot
                ON pod.penerimaan_id = pot.penerimaan_id

            LEFT JOIN supplier_mst sm
                ON pot.supplier_id = sm.supplier_id

            LEFT JOIN ruangan_mst rm
                ON pot.ruangan_id = rm.ruangan_id

            LEFT JOIN obat_mst om
                ON pod.obat_id = om.obat_id

            -- =====================================
            -- SUMBER PENJUALAN OBAT / E-RESEP
            -- =====================================
            LEFT JOIN obat_penjualan_detail opd
                ON jrt.source_table = 'obat_penjualan_detail'
               AND jrt.source_id =
                   opd.obat_penjualan_detail_id

            LEFT JOIN obat_penjualan_trx opt
                ON (
                    jrt.source_table = 'obat_penjualan_trx'
                    AND jrt.source_id = opt.obat_penjualan_id
                )
                OR (
                    jrt.source_table = 'obat_penjualan_detail'
                    AND opd.obat_penjualan_id =
                        opt.obat_penjualan_id
                )
                OR (
                    jrt.source_table IN (
                        'obat_penjualan_tuslah',
                        'obat_penjualan_embalase'
                    )
                    AND jrt.source_id = opt.obat_penjualan_id
                )

            LEFT JOIN eresep_trx et
                ON opt.eresep_id = et.eresep_id

            LEFT JOIN kunjungan_trx k_obat
                ON et.kunjungan_id = k_obat.kunjungan_id

            LEFT JOIN pasien_mst p_obat
                ON opt.pasien_id = p_obat.pasien_id

            LEFT JOIN ruangan_mst rm_obat
                ON opt.ruangan_farmasi_id = rm_obat.ruangan_id

            LEFT JOIN obat_mst om_penjualan
                ON opd.obat_id = om_penjualan.obat_id

            -- =====================================
            -- SUMBER PEMBAYARAN
            -- =====================================
            LEFT JOIN pembayaran_kunjungan_trx pbt
                ON jrt.source_table =
                   'pembayaran_kunjungan_trx'
               AND jrt.source_id =
                   pbt.pembayaran_kunjungan_id
            
            -- =====================================
            -- SUMBER MUTASI PERSEDIAAN
            -- =====================================
            LEFT JOIN obat_mutasi_trx omt
                ON jrt.source_table = 'obat_mutasi_trx'
               AND jrt.source_id = omt.mutasi_id

            LEFT JOIN ruangan_mst rm_asal_mutasi
                ON omt.ruangan_asal_id =
                   rm_asal_mutasi.ruangan_id

            LEFT JOIN ruangan_mst rm_tujuan_mutasi
                ON omt.ruangan_tujuan_id =
                   rm_tujuan_mutasi.ruangan_id

            -- =====================================
            -- SUMBER PEMAKAIAN OBAT RUANGAN
            -- =====================================
            LEFT JOIN obat_pemakaian_ruangan_trx opr
                ON jrt.source_table = 'obat_pemakaian_ruangan_trx'
               AND jrt.source_id = opr.obat_pemakaian_ruangan_id

            LEFT JOIN ruangan_mst rm_pemakaian
                ON opr.ruangan_id = rm_pemakaian.ruangan_id

            LEFT JOIN kunjungan_trx k_bayar
                ON pbt.kunjungan_id = k_bayar.kunjungan_id

            LEFT JOIN pasien_mst p_bayar
                ON k_bayar.pasien_id = p_bayar.pasien_id

            LEFT JOIN ruangan_mst rm_bayar
                ON k_bayar.ruangan_id = rm_bayar.ruangan_id

            WHERE jrt.tanggal_jurnal >= %s::date
              AND jrt.tanggal_jurnal <
                  (%s::date + INTERVAL '1 day')
        """

        params = [start_date, end_date]

        # =====================================
        # FILTER STATUS
        # =====================================
        if status:
            query += """
                AND jrt.status_jurnal = %s
            """
            params.append(status)

        # =====================================
        # FILTER JENIS JURNAL
        # =====================================
        if jenis:
            query += """
                AND jj.jurnal_jenis_kode = %s
            """
            params.append(jenis)

        # =====================================
        # PENCARIAN SEMUA SUMBER TRANSAKSI
        # =====================================
        if search:
            keyword = f"%{search}%"

            query += """
                AND (
                    CAST(jrt.jurnal_rekening_trx_id AS TEXT) ILIKE %s
                    OR jrt.source_table ILIKE %s

                    -- Kunjungan
                    OR CAST(k.nomor_kunjungan AS TEXT) ILIKE %s
                    OR CAST(p.no_rm AS TEXT) ILIKE %s
                    OR p.nama_lengkap ILIKE %s
                    OR rm_kd.ruangan_nama ILIKE %s
                    OR tm.tindakan_nama ILIKE %s

                    -- Penerimaan obat
                    OR pot.nomor_penerimaan ILIKE %s
                    OR pot.nomor_faktur ILIKE %s
                    OR sm.supplier_nama ILIKE %s
                    OR rm.ruangan_nama ILIKE %s
                    OR om.kode_obat ILIKE %s
                    OR om.nama_obat ILIKE %s

                    -- Penjualan obat / E-Resep
                    OR opt.no_penjualan ILIKE %s
                    OR et.nomor_eresep ILIKE %s
                    OR CAST(k_obat.nomor_kunjungan AS TEXT) ILIKE %s
                    OR CAST(p_obat.no_rm AS TEXT) ILIKE %s
                    OR p_obat.nama_lengkap ILIKE %s
                    OR rm_obat.ruangan_nama ILIKE %s
                    OR om_penjualan.kode_obat ILIKE %s
                    OR om_penjualan.nama_obat ILIKE %s

                    -- COA dan jenis jurnal
                    OR coa.jurnal_coa_code ILIKE %s
                    OR coa.jurnal_coa_nama ILIKE %s
                    OR jj.jurnal_jenis_kode ILIKE %s
                    OR jj.jurnal_jenis_nama ILIKE %s

                    -- Pembayaran
                    OR pbt.no_pembayaran ILIKE %s
                    OR CAST(k_bayar.nomor_kunjungan AS TEXT) ILIKE %s
                    OR CAST(p_bayar.no_rm AS TEXT) ILIKE %s
                    OR p_bayar.nama_lengkap ILIKE %s

                    -- Mutasi persediaan
                    OR CAST(omt.mutasi_id AS TEXT) ILIKE %s
                    OR rm_asal_mutasi.ruangan_nama ILIKE %s
                    OR rm_tujuan_mutasi.ruangan_nama ILIKE %s
                    
                    OR EXISTS (
                        SELECT 1
                        FROM obat_mutasi_detail md_search
                        JOIN obat_mst om_search
                            ON md_search.obat_id = om_search.obat_id
                        WHERE md_search.mutasi_id = omt.mutasi_id
                          AND (
                              om_search.kode_obat ILIKE %s
                              OR om_search.nama_obat ILIKE %s
                          )
                    )

                    -- Pemakaian obat ruangan
                    OR CAST(opr.obat_pemakaian_ruangan_id AS TEXT) ILIKE %s
                    OR rm_pemakaian.ruangan_nama ILIKE %s

                    OR EXISTS (
                        SELECT 1
                        FROM obat_pemakaian_ruangan_detail pd_search
                        JOIN obat_mst om_search
                            ON pd_search.obat_id = om_search.obat_id
                        WHERE pd_search.obat_pemakaian_ruangan_id =
                              opr.obat_pemakaian_ruangan_id
                          AND (
                              om_search.kode_obat ILIKE %s
                              OR om_search.nama_obat ILIKE %s
                          )
                    )
                )
            """

            params.extend([keyword] * 38)

        query += """
            ORDER BY
                jrt.tanggal_jurnal DESC,
                jrt.jurnal_rekening_trx_id DESC,
                jrd.urutan ASC

            LIMIT 500
        """

        cur.execute(query, params)
        rows = cur.fetchall()

        result = []

        for i, r in enumerate(rows, start=1):

            keterangan = "-"
            referensi = "-"

            # =====================================
            # KUNJUNGAN
            # =====================================
            if r[4] == "kunjungan_detail":

                keterangan = " | ".join([
                    str(r[8] or "-"),
                    str(r[5] or "-"),
                    f"RM {r[6]}" if r[6] else "RM -",
                    str(r[7] or "-")
                ])

                referensi = r[9] or "-"

            # =====================================
            # PENERIMAAN OBAT
            # =====================================
            elif r[4] == "penerimaan_obat_detail":

                keterangan = (
                    f"{r[13] or '-'} | "
                    f"{r[10] or '-'} | "
                    f"Faktur : {r[11] or '-'} | "
                    f"{r[12] or '-'}"
                )

                referensi = (
                    f"{r[14] or '-'} - "
                    f"{r[15] or '-'}"
                )

            # =====================================
            # PENJUALAN OBAT / E-RESEP
            # =====================================
            elif r[4] in (
                "obat_penjualan_trx",
                "obat_penjualan_detail",
                "obat_penjualan_tuslah",
                "obat_penjualan_embalase"
            ):

                keterangan = " | ".join([
                    str(r[26] or "-"),
                    str(r[23] or "-"),
                    (
                        f"Resep : {r[22]}"
                        if r[22] else "Resep : -"
                    ),
                    (
                        f"RM {r[24]}"
                        if r[24] else "RM -"
                    ),
                    str(r[25] or "-")
                ])

                # PIUTANG PER ITEM OBAT
                if r[4] == "obat_penjualan_detail":

                    referensi = (
                        f"{r[27] or '-'} - "
                        f"{r[28] or '-'}"
                    )

                # JURNAL TUSLAH
                elif r[4] == "obat_penjualan_tuslah":

                    referensi = "TUSLAH"

                # JURNAL EMBALASE
                elif r[4] == "obat_penjualan_embalase":

                    referensi = "EMBALASE"

                # JURNAL PENJUALAN LAMA
                elif r[4] == "obat_penjualan_trx":

                    referensi = r[29] or "-"

            # =====================================
            # PEMBAYARAN PASIEN
            # =====================================
            elif r[4] == "pembayaran_kunjungan_trx":

                nomor_pembayaran = r[30] or "-"
                nomor_kunjungan = r[31] or "-"
                no_rm = r[32] or "-"
                nama_pasien = r[33] or "-"
                nama_ruangan = r[34] or "-"

                keterangan = " | ".join([
                    str(nama_ruangan),
                    str(nomor_kunjungan),
                    str(nomor_pembayaran),
                    f"RM {no_rm}",
                    str(nama_pasien)
                ])

                referensi = (
                    f"No. Pembayaran: {nomor_pembayaran} | "
                    f"No. Kunjungan: {nomor_kunjungan} | "
                    f"Pasien: RM {no_rm} | "
                    f"{nama_pasien}"
                )

            # =====================================
            # MUTASI PERSEDIAAN
            # =====================================
            elif r[4] == "obat_mutasi_trx":
            
                nomor_mutasi = r[35] or "-"

                ruangan_asal = r[36] or "-"
                ruangan_tujuan = r[37] or "-"

                keterangan = (
                    f"MUTASI | {nomor_mutasi} | "
                    f"RUANGAN {ruangan_asal} → {ruangan_tujuan}"
                )

                referensi = r[38] or "-"

            # =====================================
            # PEMAKAIAN OBAT RUANGAN
            # =====================================
            elif r[4] == "obat_pemakaian_ruangan_trx":
            
                nomor_pemakaian = r[39] or "-"
                nama_ruangan = r[40] or "-"

                keterangan = (
                    f"PEMAKAIAN RUANGAN | {nomor_pemakaian} | "
                    f"RUANGAN {nama_ruangan}"
                )

                referensi = r[41] or "-"

            result.append({
                "no": i,
                "jurnal_rekening_trx_id": r[0],
                "tanggal_jurnal": (
                    r[1].strftime("%d/%m/%Y")
                    if r[1] else None
                ),
                "no_jurnal": f"JR-{r[0]}",
                "jenis_jurnal": r[3],
                "source": r[4],

                "keterangan": keterangan,
                "referensi": referensi,

                "kode_coa": r[16],
                "nama_coa": r[17],

                "debit": float(r[18] or 0),
                "kredit": float(r[19] or 0),

                "status": r[2]
            })

        return jsonify({
            "success": True,
            "data": result
        })

    except Exception as e:
        current_app.logger.exception(
            "Gagal mengambil informasi jurnal"
        )

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()


# =====================================================
# API: POSTING JURNAL TERPILIH
# =====================================================
@jurnal_rekening_bp.route("/posting", methods=["POST"])
def posting_jurnal_terpilih():

    data = request.get_json(silent=True) or {}
    jurnal_ids = data.get("jurnal_ids", [])

    if not isinstance(jurnal_ids, list) or not jurnal_ids:
        return jsonify({
            "success": False,
            "message": "Pilih minimal satu jurnal"
        }), 400

    try:
        jurnal_ids = list(set(int(x) for x in jurnal_ids))

        if any(x <= 0 for x in jurnal_ids):
            raise ValueError()

    except (ValueError, TypeError):
        return jsonify({
            "success": False,
            "message": "ID jurnal tidak valid"
        }), 400

    conn = get_db()
    cur = conn.cursor()

    try:
        # Pastikan semua jurnal tersedia dan siap posting
        cur.execute("""
            SELECT jurnal_rekening_trx_id
            FROM jurnal_rekening_trx
            WHERE jurnal_rekening_trx_id = ANY(%s)
              AND status_jurnal = 'DRAFT_COMPLETE'
            FOR UPDATE
        """, (jurnal_ids,))

        eligible_ids = [row[0] for row in cur.fetchall()]

        if len(eligible_ids) != len(jurnal_ids):
            conn.rollback()

            return jsonify({
                "success": False,
                "message": "Ada jurnal yang tidak ditemukan atau belum siap posting"
            }), 400

        # Update status seluruh jurnal terpilih
        cur.execute("""
            UPDATE jurnal_rekening_trx
            SET status_jurnal = 'POSTED'
            WHERE jurnal_rekening_trx_id = ANY(%s)
              AND status_jurnal = 'DRAFT_COMPLETE'
        """, (jurnal_ids,))

        total = cur.rowcount

        conn.commit()

        return jsonify({
            "success": True,
            "message": f"{total} jurnal berhasil diposting",
            "total_posting": total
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

# =====================================================
# API: DETAIL MAPPING COA PERSEDIAAN
# =====================================================
@jurnal_rekening_bp.route(
    "/mapping-persediaan/detail/<int:jurnal_id>",
    methods=["GET"]
)
def detail_mapping_persediaan(jurnal_id):

    conn = get_db()
    cur = conn.cursor()

    try:
        # =================================
        # AMBIL DETAIL TRANSAKSI
        # =================================
        cur.execute("""
            SELECT
                jrt.jurnal_rekening_trx_id,
                jrt.jurnal_jenis_id,
                jj.jurnal_jenis_kode,
                pod.obat_id,
                om.obat_kategori_id,
                om.kode_obat,
                om.nama_obat,
                pot.ruangan_id,
                rm.ruangan_nama,
                pot.nomor_penerimaan,
                sm.supplier_nama
            FROM jurnal_rekening_trx jrt
            JOIN jurnal_jenis_mst jj
                ON jj.jurnal_jenis_id = jrt.jurnal_jenis_id
            JOIN penerimaan_obat_detail pod
                ON jrt.source_id = pod.penerimaan_detail_id
            JOIN penerimaan_obat_trx pot
                ON pod.penerimaan_id = pot.penerimaan_id
            LEFT JOIN obat_mst om
                ON pod.obat_id = om.obat_id
            LEFT JOIN ruangan_mst rm
                ON pot.ruangan_id = rm.ruangan_id
            LEFT JOIN supplier_mst sm
                ON pot.supplier_id = sm.supplier_id
            WHERE jrt.jurnal_rekening_trx_id = %s
              AND jrt.source_table = 'penerimaan_obat_detail'
            LIMIT 1
        """, (jurnal_id,))

        row = cur.fetchone()

        if not row:
            return jsonify({
                "success": False,
                "message": "Data jurnal penerimaan obat tidak ditemukan"
            }), 404

        (
            jurnal_trx_id,
            jurnal_jenis_id,
            jurnal_jenis_kode,
            obat_id,
            obat_kategori_id,
            kode_obat,
            nama_obat,
            ruangan_id,
            ruangan_nama,
            nomor_penerimaan,
            supplier_nama
        ) = row

        # =================================
        # AMBIL DAFTAR COA AKTIF LEVEL 5
        # HANYA AKUN TRANSAKSI YANG BISA DIPILIH
        # =================================
        cur.execute("""
            SELECT
                jurnal_coa_id,
                jurnal_coa_code,
                jurnal_coa_nama
            FROM jurnal_coa_mst
            WHERE status = TRUE
              AND level = 5
            ORDER BY jurnal_coa_code
        """)

        coa_list = [
            {
                "jurnal_coa_id": r[0],
                "jurnal_coa_code": r[1],
                "jurnal_coa_nama": r[2]
            }
            for r in cur.fetchall()
        ]

        # =================================
        # AMBIL MAPPING YANG SUDAH ADA
        # =================================
        cur.execute("""
            SELECT
                jurnal_coa_debit_id,
                jurnal_coa_kredit_id
            FROM jurnal_persediaan_map
            WHERE transaksi_persediaan_id = 1
              AND jurnal_jenis_id = %s
              AND obat_kategori_id = %s
              AND ruangan_id = %s
              AND status = TRUE
            LIMIT 1
        """, (
            jurnal_jenis_id,
            obat_kategori_id,
            ruangan_id
        ))

        mapping = cur.fetchone()

        # =================================
        # AMBIL DAFTAR JENIS JURNAL
        # =================================
        cur.execute("""
            SELECT
                jurnal_jenis_id,
                jurnal_jenis_kode,
                jurnal_jenis_nama
            FROM jurnal_jenis_mst
            ORDER BY jurnal_jenis_kode
        """)

        jenis_jurnal_list = [
            {
                "jurnal_jenis_id": r[0],
                "jurnal_jenis_kode": r[1],
                "jurnal_jenis_nama": r[2]
            }
            for r in cur.fetchall()
        ]

        # =================================
        # RESPONSE
        # =================================
        return jsonify({
            "success": True,
            "data": {
                "jurnal_rekening_trx_id": jurnal_trx_id,

                "jenis_transaksi": "PENERIMAAN OBAT",

                "jurnal_jenis_id": jurnal_jenis_id,
                "jurnal_jenis_kode": jurnal_jenis_kode,
                "jenis_jurnal_list": jenis_jurnal_list,

                "ruangan_id": ruangan_id,
                "ruangan_nama": ruangan_nama,

                "obat_id": obat_id,
                "obat_kategori_id": obat_kategori_id,
                "kode_obat": kode_obat,
                "nama_obat": nama_obat,

                "nomor_penerimaan": nomor_penerimaan,
                "supplier_nama": supplier_nama,

                "jurnal_coa_debit_id": mapping[0] if mapping else None,
                "jurnal_coa_kredit_id": mapping[1] if mapping else None,

                "coa_list": coa_list
            }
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



@jurnal_rekening_bp.route("/mapping-persediaan/simpan", methods=["POST"])
def simpan_mapping_persediaan():
    conn = None
    cur = None

    try:
        data = request.get_json(silent=True) or {}

        jurnal_id = int(data.get("jurnal_rekening_trx_id") or 0)
        jurnal_jenis_id = int(data.get("jurnal_jenis_id") or 0)
        coa_debit_id = int(data.get("jurnal_coa_debit_id") or 0)
        coa_kredit_id = int(data.get("jurnal_coa_kredit_id") or 0)
        obat_kategori_id = int(data.get("obat_kategori_id") or 0)
        ruangan_id = int(data.get("ruangan_id") or 0)

        transaksi_persediaan_id = 1

        # =====================================================
        # 1. VALIDASI INPUT
        # =====================================================

        if not all([
            jurnal_id,
            jurnal_jenis_id,
            coa_debit_id,
            coa_kredit_id,
            obat_kategori_id,
            ruangan_id
        ]):
            return jsonify({
                "success": False,
                "message": "Data mapping belum lengkap."
            }), 400

        if coa_debit_id == coa_kredit_id:
            return jsonify({
                "success": False,
                "message": "COA Debit dan Kredit tidak boleh sama."
            }), 400

        # =====================================================
        # 2. KONEKSI DATABASE
        # =====================================================

        conn = get_db()
        cur = conn.cursor()

        # =====================================================
        # 3. VALIDASI JURNAL YANG DIPILIH
        # =====================================================

        cur.execute("""
            SELECT
                h.jurnal_rekening_trx_id,
                h.status_jurnal
            FROM jurnal_rekening_trx h
            JOIN penerimaan_obat_detail pod
                ON pod.penerimaan_detail_id = h.source_id
            JOIN penerimaan_obat_trx pot
                ON pot.penerimaan_id = pod.penerimaan_id
            JOIN obat_mst om
                ON om.obat_id = pod.obat_id
            WHERE h.jurnal_rekening_trx_id = %s
              AND h.source_table = 'penerimaan_obat_detail'
              AND h.jurnal_jenis_id = %s
              AND om.obat_kategori_id = %s
              AND pot.ruangan_id = %s
            FOR UPDATE OF h
        """, (
            jurnal_id,
            jurnal_jenis_id,
            obat_kategori_id,
            ruangan_id
        ))

        jurnal = cur.fetchone()

        if not jurnal:
            raise Exception(
                "Jurnal tidak sesuai dengan jenis transaksi, "
                "kategori obat, atau ruangan."
            )

        if jurnal[1] not in (
            "DRAFT_INCOMPLETE",
            "DRAFT_COMPLETE"
        ):
            raise Exception(
                "Jurnal tidak dapat diperbarui karena statusnya "
                "bukan DRAFT_INCOMPLETE atau DRAFT_COMPLETE."
            )

        # =====================================================
        # 4. VALIDASI COA LEVEL 5
        # =====================================================

        cur.execute("""
            SELECT
                jurnal_coa_id,
                jurnal_coa_code,
                jurnal_coa_nama,
                level
            FROM jurnal_coa_mst
            WHERE status = TRUE
              AND jurnal_coa_id IN (%s, %s)
            FOR SHARE
        """, (
            coa_debit_id,
            coa_kredit_id
        ))

        daftar_coa = cur.fetchall()

        if len(daftar_coa) != 2:
            raise Exception(
                "COA Debit atau Kredit tidak ditemukan "
                "atau tidak aktif."
            )

        for coa in daftar_coa:
            if coa[3] != 5:
                raise Exception(
                    f"COA {coa[1]} - {coa[2]} "
                    "bukan akun transaksi Level 5."
                )

        # =====================================================
        # 5. AMBIL SEMUA JURNAL DENGAN MAPPING YANG SAMA
        # =====================================================

        cur.execute("""
            SELECT
                h.jurnal_rekening_trx_id,
                h.status_jurnal
            FROM jurnal_rekening_trx h
            JOIN penerimaan_obat_detail pod
                ON pod.penerimaan_detail_id = h.source_id
            JOIN penerimaan_obat_trx pot
                ON pot.penerimaan_id = pod.penerimaan_id
            JOIN obat_mst om
                ON om.obat_id = pod.obat_id
            WHERE h.source_table = 'penerimaan_obat_detail'
              AND h.jurnal_jenis_id = %s
              AND om.obat_kategori_id = %s
              AND pot.ruangan_id = %s
              AND h.status_jurnal IN (
                  'DRAFT_INCOMPLETE',
                  'DRAFT_COMPLETE'
              )
            ORDER BY h.jurnal_rekening_trx_id
            FOR UPDATE OF h
        """, (
            jurnal_jenis_id,
            obat_kategori_id,
            ruangan_id
        ))

        daftar_jurnal = cur.fetchall()

        if not daftar_jurnal:
            raise Exception(
                "Tidak ditemukan jurnal dengan mapping yang sama."
            )

        daftar_jurnal_id = [
            row[0] for row in daftar_jurnal
        ]

        # =====================================================
        # 6. INSERT / UPDATE MAPPING
        # =====================================================

        cur.execute("""
            SELECT jurnal_persediaan_map_id
            FROM jurnal_persediaan_map
            WHERE transaksi_persediaan_id = %s
              AND jurnal_jenis_id = %s
              AND obat_kategori_id = %s
              AND ruangan_id = %s
            ORDER BY jurnal_persediaan_map_id
            LIMIT 1
            FOR UPDATE
        """, (
            transaksi_persediaan_id,
            jurnal_jenis_id,
            obat_kategori_id,
            ruangan_id
        ))

        mapping_lama = cur.fetchone()

        if mapping_lama:

            mapping_id = mapping_lama[0]

            cur.execute("""
                UPDATE jurnal_persediaan_map
                SET
                    jurnal_coa_debit_id = %s,
                    jurnal_coa_kredit_id = %s,
                    status = TRUE
                WHERE jurnal_persediaan_map_id = %s
            """, (
                coa_debit_id,
                coa_kredit_id,
                mapping_id
            ))

        else:

            cur.execute("""
                INSERT INTO jurnal_persediaan_map (
                    transaksi_persediaan_id,
                    jurnal_jenis_id,
                    obat_kategori_id,
                    ruangan_id,
                    jurnal_coa_debit_id,
                    jurnal_coa_kredit_id,
                    status
                )
                VALUES (%s, %s, %s, %s, %s, %s, TRUE)
                RETURNING jurnal_persediaan_map_id
            """, (
                transaksi_persediaan_id,
                jurnal_jenis_id,
                obat_kategori_id,
                ruangan_id,
                coa_debit_id,
                coa_kredit_id
            ))

            mapping_id = cur.fetchone()[0]

        # =====================================================
        # 7. UPDATE SEMUA COA DEBIT YANG MASIH NULL
        # =====================================================

        cur.execute("""
            UPDATE jurnal_rekening_detail d
            SET jurnal_coa_id = %s
            WHERE d.jurnal_rekening_trx_id = ANY(%s)
              AND d.jurnal_coa_id IS NULL
              AND d.debit > 0
        """, (
            coa_debit_id,
            daftar_jurnal_id
        ))

        jumlah_debit = cur.rowcount

        # =====================================================
        # 8. UPDATE SEMUA COA KREDIT YANG MASIH NULL
        # =====================================================

        cur.execute("""
            UPDATE jurnal_rekening_detail d
            SET jurnal_coa_id = %s
            WHERE d.jurnal_rekening_trx_id = ANY(%s)
              AND d.jurnal_coa_id IS NULL
              AND d.kredit > 0
        """, (
            coa_kredit_id,
            daftar_jurnal_id
        ))

        jumlah_kredit = cur.rowcount

        # =====================================================
        # 9. VALIDASI DAN UPDATE STATUS SETIAP JURNAL
        # =====================================================

        jumlah_complete = 0
        jumlah_belum_lengkap = 0

        for item in daftar_jurnal:

            id_jurnal = item[0]

            cur.execute("""
                SELECT
                    COUNT(*) AS total_detail,

                    COUNT(*) FILTER (
                        WHERE jurnal_coa_id IS NULL
                    ) AS coa_kosong,

                    COALESCE(SUM(debit), 0) AS total_debit,

                    COALESCE(SUM(kredit), 0) AS total_kredit

                FROM jurnal_rekening_detail
                WHERE jurnal_rekening_trx_id = %s
            """, (id_jurnal,))

            hasil = cur.fetchone()

            total_detail = hasil[0]
            coa_kosong = hasil[1]
            total_debit = hasil[2]
            total_kredit = hasil[3]

            if (
                total_detail >= 2
                and coa_kosong == 0
                and total_debit == total_kredit
            ):

                cur.execute("""
                    UPDATE jurnal_rekening_trx
                    SET
                        status_jurnal = 'DRAFT_COMPLETE',
                        error_message = NULL,
                        updated_at = NOW()
                    WHERE jurnal_rekening_trx_id = %s
                      AND status_jurnal IN (
                          'DRAFT_INCOMPLETE',
                          'DRAFT_COMPLETE'
                      )
                """, (id_jurnal,))

                if cur.rowcount != 1:
                    raise Exception(
                        f"Gagal memperbarui status jurnal {id_jurnal}."
                    )

                jumlah_complete += 1

            else:
                jumlah_belum_lengkap += 1

        # =====================================================
        # 10. COMMIT SEMUA PERUBAHAN
        # =====================================================

        conn.commit()

        return jsonify({
            "success": True,
            "message": (
                "Mapping berhasil disimpan dan seluruh jurnal "
                "dengan kriteria yang sama sudah diproses."
            ),
            "mapping_id": mapping_id,
            "total_jurnal": len(daftar_jurnal),
            "jumlah_debit_diperbarui": jumlah_debit,
            "jumlah_kredit_diperbarui": jumlah_kredit,
            "jumlah_draft_complete": jumlah_complete,
            "jumlah_belum_lengkap": jumlah_belum_lengkap
        }), 200

    except Exception as e:

        # =====================================================
        # ROLLBACK SEMUA JIKA GAGAL
        # =====================================================

        if conn:
            try:
                conn.rollback()
            except Exception:
                current_app.logger.exception(
                    "Gagal rollback mapping persediaan."
                )

        current_app.logger.exception(
            "Gagal menyimpan mapping persediaan."
        )

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()


# =====================================================
# API: DETAIL MAPPING COA PIUTANG
# =====================================================
@jurnal_rekening_bp.route(
    "/mapping-piutang/detail/<int:jurnal_id>",
    methods=["GET"]
)
def detail_mapping_piutang(jurnal_id):

    conn = get_db()
    cur = conn.cursor()

    try:
        # =================================
        # AMBIL DETAIL TRANSAKSI
        # =================================
        cur.execute("""
            SELECT
                jrt.jurnal_rekening_trx_id,
                jrt.jurnal_jenis_id,
                jj.jurnal_jenis_kode,

                kd.kunjungan_detail_id,
                kd.tindakan_id,
                kd.ruangan_id,

                trm.tindakan_ruangan_map_id,

                COALESCE(rm.ruangan_nama, '-') AS ruangan_nama,

                COALESCE(
                    tm.tindakan_nama,
                    '-'
                ) AS tindakan_nama

            FROM jurnal_rekening_trx jrt

            JOIN jurnal_jenis_mst jj
                ON jj.jurnal_jenis_id = jrt.jurnal_jenis_id

            JOIN kunjungan_detail kd
                ON kd.kunjungan_detail_id = jrt.source_id

            LEFT JOIN ruangan_mst rm
                ON rm.ruangan_id = kd.ruangan_id

            LEFT JOIN tindakan_ruangan_map trm
                ON trm.tindakan_id = kd.tindakan_id
               AND trm.ruangan_id = kd.ruangan_id

            LEFT JOIN tindakan_mst tm
                ON tm.tindakan_id = kd.tindakan_id

            WHERE jrt.jurnal_rekening_trx_id = %s
              AND jrt.source_table = 'kunjungan_detail'

            LIMIT 1
        """, (jurnal_id,))

        row = cur.fetchone()

        if not row:
            return jsonify({
                "success": False,
                "message": "Data jurnal PIUTANG tidak ditemukan."
            }), 404

        (
            jurnal_trx_id,
            jurnal_jenis_id,
            jurnal_jenis_kode,
            kunjungan_detail_id,
            tindakan_id,
            ruangan_id,
            tindakan_ruangan_map_id,
            ruangan_nama,
            tindakan_nama
        ) = row

        if not tindakan_ruangan_map_id:
            return jsonify({
                "success": False,
                "message": (
                    "Mapping tindakan dan ruangan belum tersedia "
                    "pada master tindakan_ruangan_map."
                )
            }), 400

        # =================================
        # AMBIL DAFTAR COA AKTIF
        # =================================
        cur.execute("""
            SELECT
                jurnal_coa_id,
                jurnal_coa_code,
                jurnal_coa_nama
            FROM jurnal_coa_mst
            WHERE status = TRUE
              AND level = 5
            ORDER BY jurnal_coa_code
        """)

        coa_list = [
            {
                "jurnal_coa_id": r[0],
                "jurnal_coa_code": r[1],
                "jurnal_coa_nama": r[2]
            }
            for r in cur.fetchall()
        ]

        # =================================
        # AMBIL MAPPING PIUTANG YANG SUDAH ADA
        # =================================
        cur.execute("""
            SELECT
                jurnal_coa_debit_id,
                jurnal_coa_kredit_id
            FROM jurnal_tindakan_ruangan_map
            WHERE tindakan_ruangan_map_id = %s
              AND jurnal_jenis_id = %s
              AND status = TRUE
            ORDER BY jurnal_tindakan_ruangan_map_id
            LIMIT 1
        """, (
            tindakan_ruangan_map_id,
            jurnal_jenis_id
        ))

        mapping = cur.fetchone()

        # =================================
        # AMBIL DAFTAR JENIS JURNAL
        # =================================
        cur.execute("""
            SELECT
                jurnal_jenis_id,
                jurnal_jenis_kode,
                jurnal_jenis_nama
            FROM jurnal_jenis_mst
            ORDER BY jurnal_jenis_kode
        """)

        jenis_jurnal_list = [
            {
                "jurnal_jenis_id": r[0],
                "jurnal_jenis_kode": r[1],
                "jurnal_jenis_nama": r[2]
            }
            for r in cur.fetchall()
        ]

        # =================================
        # RESPONSE
        # =================================
        return jsonify({
            "success": True,
            "data": {
                "jurnal_rekening_trx_id": jurnal_trx_id,

                "jenis_transaksi": "PIUTANG TINDAKAN",

                "jurnal_jenis_id": jurnal_jenis_id,
                "jurnal_jenis_kode": jurnal_jenis_kode,
                "jenis_jurnal_list": jenis_jurnal_list,

                "kunjungan_detail_id": kunjungan_detail_id,

                "tindakan_id": tindakan_id,
                "tindakan_ruangan_map_id": tindakan_ruangan_map_id,
                "tindakan_nama": tindakan_nama,

                "ruangan_id": ruangan_id,
                "ruangan_nama": ruangan_nama,

                "jurnal_coa_debit_id": mapping[0] if mapping else None,
                "jurnal_coa_kredit_id": mapping[1] if mapping else None,

                "coa_list": coa_list
            }
        })

    except Exception as e:
        conn.rollback()

        current_app.logger.exception(
            "Gagal mengambil detail mapping PIUTANG."
        )

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()


@jurnal_rekening_bp.route("/mapping-piutang/simpan", methods=["POST"])
def simpan_mapping_piutang():
    conn = None
    cur = None

    try:
        data = request.get_json(silent=True) or {}

        jurnal_id = int(data.get("jurnal_rekening_trx_id") or 0)
        jurnal_jenis_id = int(data.get("jurnal_jenis_id") or 0)
        coa_debit_id = int(data.get("jurnal_coa_debit_id") or 0)
        coa_kredit_id = int(data.get("jurnal_coa_kredit_id") or 0)

        user_id = session.get("users_id")

        # =====================================================
        # 1. VALIDASI INPUT
        # =====================================================

        if not all([
            jurnal_id,
            jurnal_jenis_id,
            coa_debit_id,
            coa_kredit_id,
            user_id
        ]):
            return jsonify({
                "success": False,
                "message": "Data mapping PIUTANG belum lengkap."
            }), 400

        if coa_debit_id == coa_kredit_id:
            return jsonify({
                "success": False,
                "message": "COA Debit dan Kredit tidak boleh sama."
            }), 400

        # =====================================================
        # 2. KONEKSI DATABASE
        # =====================================================

        conn = get_db()
        cur = conn.cursor()

        # =====================================================
        # 3. VALIDASI JURNAL YANG DIPILIH
        # =====================================================

        cur.execute("""
            SELECT
                h.jurnal_rekening_trx_id,
                h.status_jurnal,
                trm.tindakan_ruangan_map_id
            FROM jurnal_rekening_trx h
            JOIN kunjungan_detail kd
                ON kd.kunjungan_detail_id = h.source_id
            JOIN tindakan_ruangan_map trm
                ON trm.tindakan_id = kd.tindakan_id
               AND trm.ruangan_id = kd.ruangan_id
            WHERE h.jurnal_rekening_trx_id = %s
              AND h.source_table = 'kunjungan_detail'
              AND h.jurnal_jenis_id = %s
            FOR UPDATE OF h
        """, (
            jurnal_id,
            jurnal_jenis_id
        ))

        jurnal = cur.fetchone()

        if not jurnal:
            raise Exception(
                "Jurnal tidak ditemukan atau bukan jurnal PIUTANG "
                "dari kunjungan_detail."
            )

        if jurnal[1] not in (
            "DRAFT_INCOMPLETE",
            "DRAFT_COMPLETE"
        ):
            raise Exception(
                "Jurnal tidak dapat diperbarui karena statusnya "
                "bukan DRAFT_INCOMPLETE atau DRAFT_COMPLETE."
            )

        tindakan_ruangan_map_id = jurnal[2]

        if not tindakan_ruangan_map_id:
            raise Exception(
                "Mapping tindakan dan ruangan tidak ditemukan."
            )

        # =====================================================
        # 4. VALIDASI COA LEVEL 5
        # =====================================================

        cur.execute("""
            SELECT
                jurnal_coa_id,
                jurnal_coa_code,
                jurnal_coa_nama,
                level
            FROM jurnal_coa_mst
            WHERE status = TRUE
              AND jurnal_coa_id IN (%s, %s)
            FOR SHARE
        """, (
            coa_debit_id,
            coa_kredit_id
        ))

        daftar_coa = cur.fetchall()

        if len(daftar_coa) != 2:
            raise Exception(
                "COA Debit atau Kredit tidak ditemukan "
                "atau tidak aktif."
            )

        for coa in daftar_coa:
            if coa[3] != 5:
                raise Exception(
                    f"COA {coa[1]} - {coa[2]} "
                    "bukan akun transaksi Level 5."
                )

        # =====================================================
        # 5. AMBIL SEMUA JURNAL DENGAN MAPPING YANG SAMA
        # =====================================================

        cur.execute("""
            SELECT
                h.jurnal_rekening_trx_id,
                h.status_jurnal
            FROM jurnal_rekening_trx h
            JOIN kunjungan_detail kd
                ON kd.kunjungan_detail_id = h.source_id
            JOIN tindakan_ruangan_map trm
                ON trm.tindakan_id = kd.tindakan_id
               AND trm.ruangan_id = kd.ruangan_id
            WHERE h.source_table = 'kunjungan_detail'
              AND h.jurnal_jenis_id = %s
              AND trm.tindakan_ruangan_map_id = %s
              AND h.status_jurnal IN (
                  'DRAFT_INCOMPLETE',
                  'DRAFT_COMPLETE'
              )
            ORDER BY h.jurnal_rekening_trx_id
            FOR UPDATE OF h
        """, (
            jurnal_jenis_id,
            tindakan_ruangan_map_id
        ))

        daftar_jurnal = cur.fetchall()

        if not daftar_jurnal:
            raise Exception(
                "Tidak ditemukan jurnal PIUTANG dengan mapping yang sama."
            )

        daftar_jurnal_id = [
            row[0] for row in daftar_jurnal
        ]

        # =====================================================
        # 6. INSERT / UPDATE MASTER MAPPING PIUTANG
        # =====================================================

        cur.execute("""
            SELECT jurnal_tindakan_ruangan_map_id
            FROM jurnal_tindakan_ruangan_map
            WHERE tindakan_ruangan_map_id = %s
              AND jurnal_jenis_id = %s
            ORDER BY jurnal_tindakan_ruangan_map_id
            LIMIT 1
            FOR UPDATE
        """, (
            tindakan_ruangan_map_id,
            jurnal_jenis_id
        ))

        mapping_lama = cur.fetchone()

        if mapping_lama:

            mapping_id = mapping_lama[0]

            cur.execute("""
                UPDATE jurnal_tindakan_ruangan_map
                SET
                    jurnal_coa_debit_id = %s,
                    jurnal_coa_kredit_id = %s,
                    status = TRUE,
                    updated_at = NOW(),
                    updated_by = %s
                WHERE jurnal_tindakan_ruangan_map_id = %s
            """, (
                coa_debit_id,
                coa_kredit_id,
                str(user_id),
                mapping_id
            ))

        else:

            cur.execute("""
                INSERT INTO jurnal_tindakan_ruangan_map (
                    tindakan_ruangan_map_id,
                    jurnal_jenis_id,
                    jurnal_coa_debit_id,
                    jurnal_coa_kredit_id,
                    status,
                    created_at,
                    created_by
                )
                VALUES (%s, %s, %s, %s, TRUE, NOW(), %s)
                RETURNING jurnal_tindakan_ruangan_map_id
            """, (
                tindakan_ruangan_map_id,
                jurnal_jenis_id,
                coa_debit_id,
                coa_kredit_id,
                str(user_id)
            ))

            mapping_id = cur.fetchone()[0]

        # =====================================================
        # 7. UPDATE COA DEBIT JURNAL
        # =====================================================

        cur.execute("""
            UPDATE jurnal_rekening_detail d
            SET jurnal_coa_id = %s
            WHERE d.jurnal_rekening_trx_id = ANY(%s)
              AND d.jurnal_coa_id IS NULL
              AND d.debit > 0
        """, (
            coa_debit_id,
            daftar_jurnal_id
        ))

        jumlah_debit = cur.rowcount

        # =====================================================
        # 8. UPDATE COA KREDIT JURNAL
        # =====================================================

        cur.execute("""
            UPDATE jurnal_rekening_detail d
            SET jurnal_coa_id = %s
            WHERE d.jurnal_rekening_trx_id = ANY(%s)
              AND d.jurnal_coa_id IS NULL
              AND d.kredit > 0
        """, (
            coa_kredit_id,
            daftar_jurnal_id
        ))

        jumlah_kredit = cur.rowcount

        # =====================================================
        # 9. VALIDASI DAN UPDATE STATUS HEADER JURNAL
        # =====================================================

        jumlah_complete = 0
        jumlah_belum_lengkap = 0

        for item in daftar_jurnal:

            id_jurnal = item[0]

            cur.execute("""
                SELECT
                    COUNT(*) AS total_detail,

                    COUNT(*) FILTER (
                        WHERE jurnal_coa_id IS NULL
                    ) AS coa_kosong,

                    COALESCE(SUM(debit), 0) AS total_debit,

                    COALESCE(SUM(kredit), 0) AS total_kredit

                FROM jurnal_rekening_detail
                WHERE jurnal_rekening_trx_id = %s
            """, (id_jurnal,))

            hasil = cur.fetchone()

            total_detail = hasil[0]
            coa_kosong = hasil[1]
            total_debit = hasil[2]
            total_kredit = hasil[3]

            if (
                total_detail >= 2
                and coa_kosong == 0
                and total_debit == total_kredit
            ):

                cur.execute("""
                    UPDATE jurnal_rekening_trx
                    SET
                        status_jurnal = 'DRAFT_COMPLETE',
                        error_message = NULL,
                        updated_at = NOW()
                    WHERE jurnal_rekening_trx_id = %s
                      AND status_jurnal IN (
                          'DRAFT_INCOMPLETE',
                          'DRAFT_COMPLETE'
                      )
                """, (id_jurnal,))

                if cur.rowcount != 1:
                    raise Exception(
                        f"Gagal memperbarui status jurnal {id_jurnal}."
                    )

                jumlah_complete += 1

            else:
                jumlah_belum_lengkap += 1

        # =====================================================
        # 10. COMMIT SEMUA PERUBAHAN
        # =====================================================

        conn.commit()

        return jsonify({
            "success": True,
            "message": (
                "Mapping PIUTANG berhasil disimpan dan "
                "jurnal dengan kriteria yang sama sudah diproses."
            ),
            "mapping_id": mapping_id,
            "tindakan_ruangan_map_id": tindakan_ruangan_map_id,
            "total_jurnal": len(daftar_jurnal),
            "jumlah_debit_diperbarui": jumlah_debit,
            "jumlah_kredit_diperbarui": jumlah_kredit,
            "jumlah_draft_complete": jumlah_complete,
            "jumlah_belum_lengkap": jumlah_belum_lengkap
        }), 200

    except Exception as e:

        if conn:
            try:
                conn.rollback()
            except Exception:
                current_app.logger.exception(
                    "Gagal rollback mapping PIUTANG."
                )

        current_app.logger.exception(
            "Gagal menyimpan mapping PIUTANG."
        )

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()



# =====================================================
# API: DETAIL MAPPING COA PERSEDIAAN PENJUALAN OBAT
# =====================================================
@jurnal_rekening_bp.route(
    "/mapping-persediaan-penjualan/detail/<int:jurnal_id>",
    methods=["GET"]
)
def detail_mapping_persediaan_penjualan(jurnal_id):

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # =================================
        # AMBIL DETAIL TRANSAKSI PENJUALAN
        # =================================
        cur.execute("""
            SELECT
                jrt.jurnal_rekening_trx_id,
                jrt.jurnal_jenis_id,
                jj.jurnal_jenis_kode,

                opd.obat_id,
                om.obat_kategori_id,
                om.kode_obat,
                om.nama_obat,

                opt.ruangan_farmasi_id,
                rm.ruangan_nama,

                opt.no_penjualan,
                opd.obat_penjualan_detail_id

            FROM jurnal_rekening_trx jrt

            JOIN jurnal_jenis_mst jj
                ON jj.jurnal_jenis_id = jrt.jurnal_jenis_id

            JOIN obat_penjualan_detail opd
                ON opd.obat_penjualan_detail_id = jrt.source_id

            JOIN obat_penjualan_trx opt
                ON opt.obat_penjualan_id = opd.obat_penjualan_id

            JOIN obat_mst om
                ON om.obat_id = opd.obat_id

            LEFT JOIN ruangan_mst rm
                ON rm.ruangan_id = opt.ruangan_farmasi_id

            WHERE jrt.jurnal_rekening_trx_id = %s
              AND jrt.source_table = 'obat_penjualan_detail'

            LIMIT 1
        """, (jurnal_id,))

        row = cur.fetchone()

        if not row:
            return jsonify({
                "success": False,
                "message": "Data jurnal penjualan obat tidak ditemukan."
            }), 404

        (
            jurnal_trx_id,
            jurnal_jenis_id,
            jurnal_jenis_kode,
            obat_id,
            obat_kategori_id,
            kode_obat,
            nama_obat,
            ruangan_id,
            ruangan_nama,
            no_penjualan,
            detail_id
        ) = row

        if not obat_kategori_id:
            return jsonify({
                "success": False,
                "message": "Kategori obat tidak ditemukan."
            }), 400

        if not ruangan_id:
            return jsonify({
                "success": False,
                "message": "Ruangan farmasi tidak ditemukan."
            }), 400

        # =================================
        # AMBIL DAFTAR COA AKTIF
        # =================================
        cur.execute("""
            SELECT
                jurnal_coa_id,
                jurnal_coa_code,
                jurnal_coa_nama
            FROM jurnal_coa_mst
            WHERE status = TRUE
            ORDER BY jurnal_coa_code
        """)

        coa_list = [
            {
                "jurnal_coa_id": r[0],
                "jurnal_coa_code": r[1],
                "jurnal_coa_nama": r[2]
            }
            for r in cur.fetchall()
        ]

        # =================================
        # AMBIL MAPPING PENJUALAN YANG ADA
        # =================================
        cur.execute("""
            SELECT
                jurnal_coa_debit_id,
                jurnal_coa_kredit_id
            FROM jurnal_persediaan_map
            WHERE transaksi_persediaan_id = 2
              AND jurnal_jenis_id = %s
              AND obat_kategori_id = %s
              AND ruangan_id = %s
              AND status = TRUE
            ORDER BY jurnal_persediaan_map_id
            LIMIT 1
        """, (
            jurnal_jenis_id,
            obat_kategori_id,
            ruangan_id
        ))

        mapping = cur.fetchone()

        # =================================
        # AMBIL DAFTAR JENIS JURNAL
        # =================================
        cur.execute("""
            SELECT
                jurnal_jenis_id,
                jurnal_jenis_kode,
                jurnal_jenis_nama
            FROM jurnal_jenis_mst
            ORDER BY jurnal_jenis_kode
        """)

        jenis_jurnal_list = [
            {
                "jurnal_jenis_id": r[0],
                "jurnal_jenis_kode": r[1],
                "jurnal_jenis_nama": r[2]
            }
            for r in cur.fetchall()
        ]

        # =================================
        # RESPONSE
        # =================================
        return jsonify({
            "success": True,
            "data": {
                "jurnal_rekening_trx_id": jurnal_trx_id,

                "transaksi_persediaan_id": 2,
                "jenis_transaksi": "PENJUALAN OBAT",

                "jurnal_jenis_id": jurnal_jenis_id,
                "jurnal_jenis_kode": jurnal_jenis_kode,
                "jenis_jurnal_list": jenis_jurnal_list,

                "ruangan_id": ruangan_id,
                "ruangan_nama": ruangan_nama,

                "obat_id": obat_id,
                "obat_kategori_id": obat_kategori_id,
                "kode_obat": kode_obat,
                "nama_obat": nama_obat,

                "no_penjualan": no_penjualan,
                "obat_penjualan_detail_id": detail_id,

                "jurnal_coa_debit_id": mapping[0] if mapping else None,
                "jurnal_coa_kredit_id": mapping[1] if mapping else None,

                "coa_list": coa_list
            }
        })

    except Exception as e:

        if conn:
            conn.rollback()

        current_app.logger.exception(
            "Gagal mengambil detail mapping persediaan penjualan."
        )

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()


# =====================================================
# API: SIMPAN MAPPING COA PERSEDIAAN PENJUALAN OBAT
# =====================================================
@jurnal_rekening_bp.route(
    "/mapping-persediaan-penjualan/simpan",
    methods=["POST"]
)
def simpan_mapping_persediaan_penjualan():

    conn = None
    cur = None

    try:
        data = request.get_json(silent=True) or {}

        jurnal_id = int(data.get("jurnal_rekening_trx_id") or 0)
        transaksi_persediaan_id = int(
            data.get("transaksi_persediaan_id") or 0
        )
        jurnal_jenis_id = int(data.get("jurnal_jenis_id") or 0)
        coa_debit_id = int(data.get("jurnal_coa_debit_id") or 0)
        coa_kredit_id = int(data.get("jurnal_coa_kredit_id") or 0)
        obat_kategori_id = int(data.get("obat_kategori_id") or 0)
        ruangan_id = int(data.get("ruangan_id") or 0)

        # =================================
        # 1. VALIDASI INPUT
        # =================================

        if not all([
            jurnal_id,
            jurnal_jenis_id,
            coa_debit_id,
            coa_kredit_id,
            obat_kategori_id,
            ruangan_id
        ]):
            return jsonify({
                "success": False,
                "message": "Data mapping belum lengkap."
            }), 400

        if transaksi_persediaan_id != 2:
            return jsonify({
                "success": False,
                "message": "Transaksi bukan persediaan penjualan obat."
            }), 400

        if coa_debit_id == coa_kredit_id:
            return jsonify({
                "success": False,
                "message": "COA Debit dan Kredit tidak boleh sama."
            }), 400

        # =================================
        # 2. KONEKSI DATABASE
        # =================================

        conn = get_db()
        cur = conn.cursor()

        # =================================
        # 3. VALIDASI JURNAL PENJUALAN
        # =================================

        cur.execute("""
            SELECT
                h.jurnal_rekening_trx_id,
                h.status_jurnal
            FROM jurnal_rekening_trx h

            JOIN obat_penjualan_detail opd
                ON opd.obat_penjualan_detail_id = h.source_id

            JOIN obat_penjualan_trx opt
                ON opt.obat_penjualan_id = opd.obat_penjualan_id

            JOIN obat_mst om
                ON om.obat_id = opd.obat_id

            WHERE h.jurnal_rekening_trx_id = %s
              AND h.source_table = 'obat_penjualan_detail'
              AND h.jurnal_jenis_id = %s
              AND om.obat_kategori_id = %s
              AND opt.ruangan_farmasi_id = %s

            FOR UPDATE OF h
        """, (
            jurnal_id,
            jurnal_jenis_id,
            obat_kategori_id,
            ruangan_id
        ))

        jurnal = cur.fetchone()

        if not jurnal:
            raise Exception(
                "Jurnal tidak sesuai dengan transaksi penjualan, "
                "jenis jurnal, kategori obat, atau ruangan."
            )

        if jurnal[1] not in (
            "DRAFT_INCOMPLETE",
            "DRAFT_COMPLETE"
        ):
            raise Exception(
                "Jurnal tidak dapat diperbarui karena statusnya "
                "bukan DRAFT_INCOMPLETE atau DRAFT_COMPLETE."
            )

        # =================================
        # 4. VALIDASI COA LEVEL 5
        # =================================

        cur.execute("""
            SELECT
                jurnal_coa_id,
                jurnal_coa_code,
                jurnal_coa_nama,
                level
            FROM jurnal_coa_mst
            WHERE status = TRUE
              AND jurnal_coa_id IN (%s, %s)
            FOR SHARE
        """, (
            coa_debit_id,
            coa_kredit_id
        ))

        daftar_coa = cur.fetchall()

        if len(daftar_coa) != 2:
            raise Exception(
                "COA Debit atau Kredit tidak ditemukan "
                "atau tidak aktif."
            )

        for coa in daftar_coa:
            if coa[3] != 5:
                raise Exception(
                    f"COA {coa[1]} - {coa[2]} "
                    "bukan akun transaksi Level 5."
                )

        # =================================
        # 5. AMBIL SEMUA JURNAL DENGAN
        #    MAPPING YANG SAMA
        # =================================

        cur.execute("""
            SELECT
                h.jurnal_rekening_trx_id,
                h.status_jurnal

            FROM jurnal_rekening_trx h

            JOIN obat_penjualan_detail opd
                ON opd.obat_penjualan_detail_id = h.source_id

            JOIN obat_penjualan_trx opt
                ON opt.obat_penjualan_id = opd.obat_penjualan_id

            JOIN obat_mst om
                ON om.obat_id = opd.obat_id

            WHERE h.source_table = 'obat_penjualan_detail'
              AND h.jurnal_jenis_id = %s
              AND om.obat_kategori_id = %s
              AND opt.ruangan_farmasi_id = %s

              AND h.status_jurnal IN (
                  'DRAFT_INCOMPLETE',
                  'DRAFT_COMPLETE'
              )

            ORDER BY h.jurnal_rekening_trx_id
            FOR UPDATE OF h
        """, (
            jurnal_jenis_id,
            obat_kategori_id,
            ruangan_id
        ))

        daftar_jurnal = cur.fetchall()

        if not daftar_jurnal:
            raise Exception(
                "Tidak ditemukan jurnal penjualan dengan mapping yang sama."
            )

        daftar_jurnal_id = [
            row[0] for row in daftar_jurnal
        ]

        # =================================
        # 6. INSERT / UPDATE MAPPING MASTER
        # =================================

        cur.execute("""
            SELECT jurnal_persediaan_map_id
            FROM jurnal_persediaan_map
            WHERE transaksi_persediaan_id = 2
              AND jurnal_jenis_id = %s
              AND obat_kategori_id = %s
              AND ruangan_id = %s
            ORDER BY jurnal_persediaan_map_id
            LIMIT 1
            FOR UPDATE
        """, (
            jurnal_jenis_id,
            obat_kategori_id,
            ruangan_id
        ))

        mapping_lama = cur.fetchone()

        if mapping_lama:

            mapping_id = mapping_lama[0]

            cur.execute("""
                UPDATE jurnal_persediaan_map
                SET
                    jurnal_coa_debit_id = %s,
                    jurnal_coa_kredit_id = %s,
                    status = TRUE
                WHERE jurnal_persediaan_map_id = %s
            """, (
                coa_debit_id,
                coa_kredit_id,
                mapping_id
            ))

        else:

            cur.execute("""
                INSERT INTO jurnal_persediaan_map (
                    transaksi_persediaan_id,
                    jurnal_jenis_id,
                    obat_kategori_id,
                    ruangan_id,
                    jurnal_coa_debit_id,
                    jurnal_coa_kredit_id,
                    status
                )
                VALUES (2, %s, %s, %s, %s, %s, TRUE)
                RETURNING jurnal_persediaan_map_id
            """, (
                jurnal_jenis_id,
                obat_kategori_id,
                ruangan_id,
                coa_debit_id,
                coa_kredit_id
            ))

            mapping_id = cur.fetchone()[0]

        # =================================
        # 7. UPDATE COA DEBIT YANG NULL
        # =================================

        cur.execute("""
            UPDATE jurnal_rekening_detail d
            SET jurnal_coa_id = %s
            WHERE d.jurnal_rekening_trx_id = ANY(%s)
              AND d.jurnal_coa_id IS NULL
              AND d.debit > 0
        """, (
            coa_debit_id,
            daftar_jurnal_id
        ))

        jumlah_debit = cur.rowcount

        # =================================
        # 8. UPDATE COA KREDIT YANG NULL
        # =================================

        cur.execute("""
            UPDATE jurnal_rekening_detail d
            SET jurnal_coa_id = %s
            WHERE d.jurnal_rekening_trx_id = ANY(%s)
              AND d.jurnal_coa_id IS NULL
              AND d.kredit > 0
        """, (
            coa_kredit_id,
            daftar_jurnal_id
        ))

        jumlah_kredit = cur.rowcount

        # =================================
        # 9. VALIDASI DAN UPDATE STATUS JURNAL
        # =================================

        jumlah_complete = 0
        jumlah_belum_lengkap = 0

        for item in daftar_jurnal:

            id_jurnal = item[0]

            cur.execute("""
                SELECT
                    COUNT(*) AS total_detail,

                    COUNT(*) FILTER (
                        WHERE jurnal_coa_id IS NULL
                    ) AS coa_kosong,

                    COALESCE(SUM(debit), 0) AS total_debit,

                    COALESCE(SUM(kredit), 0) AS total_kredit

                FROM jurnal_rekening_detail
                WHERE jurnal_rekening_trx_id = %s
            """, (id_jurnal,))

            hasil = cur.fetchone()

            total_detail = hasil[0]
            coa_kosong = hasil[1]
            total_debit = hasil[2]
            total_kredit = hasil[3]

            if (
                total_detail >= 2
                and coa_kosong == 0
                and total_debit == total_kredit
            ):

                cur.execute("""
                    UPDATE jurnal_rekening_trx
                    SET
                        status_jurnal = 'DRAFT_COMPLETE',
                        error_message = NULL,
                        updated_at = NOW()
                    WHERE jurnal_rekening_trx_id = %s
                      AND status_jurnal IN (
                          'DRAFT_INCOMPLETE',
                          'DRAFT_COMPLETE'
                      )
                """, (id_jurnal,))

                if cur.rowcount != 1:
                    raise Exception(
                        f"Gagal memperbarui status jurnal {id_jurnal}."
                    )

                jumlah_complete += 1

            else:
                jumlah_belum_lengkap += 1

        # =================================
        # 10. COMMIT
        # =================================

        conn.commit()

        return jsonify({
            "success": True,
            "message": (
                "Mapping persediaan penjualan berhasil disimpan "
                "dan jurnal dengan kriteria yang sama sudah diproses."
            ),
            "mapping_id": mapping_id,
            "transaksi_persediaan_id": 2,
            "total_jurnal": len(daftar_jurnal),
            "jumlah_debit_diperbarui": jumlah_debit,
            "jumlah_kredit_diperbarui": jumlah_kredit,
            "jumlah_draft_complete": jumlah_complete,
            "jumlah_belum_lengkap": jumlah_belum_lengkap
        }), 200

    except Exception as e:

        if conn:
            try:
                conn.rollback()
            except Exception:
                current_app.logger.exception(
                    "Gagal rollback mapping persediaan penjualan."
                )

        current_app.logger.exception(
            "Gagal menyimpan mapping persediaan penjualan."
        )

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()



# =====================================================
# HELPER: UPDATE STATUS JURNAL SETELAH MAPPING
# =====================================================
def _refresh_status_jurnal_mapping(cur, jurnal_ids):
    jumlah_complete = 0
    jumlah_belum_lengkap = 0

    for jurnal_id in jurnal_ids:
        cur.execute("""
            SELECT
                COUNT(*),
                COUNT(*) FILTER (
                    WHERE jurnal_coa_id IS NULL
                ),
                COALESCE(SUM(debit), 0),
                COALESCE(SUM(kredit), 0)
            FROM jurnal_rekening_detail
            WHERE jurnal_rekening_trx_id = %s
        """, (jurnal_id,))

        total, kosong, debit, kredit = cur.fetchone()

        if total >= 2 and kosong == 0 and debit == kredit:
            cur.execute("""
                UPDATE jurnal_rekening_trx
                SET status_jurnal = 'DRAFT_COMPLETE',
                    error_message = NULL,
                    updated_at = NOW()
                WHERE jurnal_rekening_trx_id = %s
                  AND status_jurnal IN (
                      'DRAFT_INCOMPLETE',
                      'DRAFT_COMPLETE'
                  )
            """, (jurnal_id,))

            jumlah_complete += cur.rowcount
        else:
            cur.execute("""
                UPDATE jurnal_rekening_trx
                SET status_jurnal = 'DRAFT_INCOMPLETE',
                    updated_at = NOW()
                WHERE jurnal_rekening_trx_id = %s
                  AND status_jurnal IN (
                      'DRAFT_INCOMPLETE',
                      'DRAFT_COMPLETE'
                  )
            """, (jurnal_id,))

            jumlah_belum_lengkap += 1

    return jumlah_complete, jumlah_belum_lengkap


# =====================================================
# HELPER: VALIDASI COA LEVEL 5
# =====================================================
def _validasi_coa_level5(cur, coa_ids):
    coa_ids = list(set(int(x) for x in coa_ids if x))

    cur.execute("""
        SELECT jurnal_coa_id,
               jurnal_coa_code,
               jurnal_coa_nama,
               level
        FROM jurnal_coa_mst
        WHERE status = TRUE
          AND jurnal_coa_id = ANY(%s)
        FOR SHARE
    """, (coa_ids,))

    rows = cur.fetchall()

    if len(rows) != len(coa_ids):
        raise Exception("COA tidak ditemukan atau tidak aktif.")

    for row in rows:
        if row[3] != 5:
            raise Exception(
                f"COA {row[1]} - {row[2]} bukan akun transaksi Level 5."
            )



# =====================================================
# API: DETAIL MAPPING PIUTANG OBAT
# =====================================================
@jurnal_rekening_bp.route(
    "/mapping-piutang-obat/detail/<int:jurnal_id>",
    methods=["GET"]
)
def detail_mapping_piutang_obat(jurnal_id):
    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # =====================================================
        # 1. AMBIL DETAIL JURNAL PIUTANG OBAT
        # =====================================================
        cur.execute("""
            SELECT
                h.jurnal_rekening_trx_id,
                h.jurnal_jenis_id,
                jj.jurnal_jenis_kode,

                opd.obat_penjualan_detail_id,
                opd.obat_id,
                opd.ppn_rp,

                om.obat_kategori_id,
                om.kode_obat,
                om.nama_obat,

                opt.ruangan_farmasi_id,
                rm.ruangan_nama,
                opt.obat_penjualan_id

            FROM jurnal_rekening_trx h

            JOIN jurnal_jenis_mst jj
                ON jj.jurnal_jenis_id = h.jurnal_jenis_id

            JOIN obat_penjualan_detail opd
                ON opd.obat_penjualan_detail_id = h.source_id

            JOIN obat_penjualan_trx opt
                ON opt.obat_penjualan_id = opd.obat_penjualan_id

            JOIN obat_mst om
                ON om.obat_id = opd.obat_id

            LEFT JOIN ruangan_mst rm
                ON rm.ruangan_id = opt.ruangan_farmasi_id

            WHERE h.jurnal_rekening_trx_id = %s
              AND h.source_table = 'obat_penjualan_detail'

            LIMIT 1
        """, (jurnal_id,))

        row = cur.fetchone()

        if not row:
            return jsonify({
                "success": False,
                "message": "Jurnal PIUTANG obat tidak ditemukan."
            }), 404

        (
            jurnal_trx_id,
            jurnal_jenis_id,
            jenis_kode,

            detail_id,
            obat_id,
            total_ppn,

            kategori_id,
            kode_obat,
            nama_obat,

            ruangan_id,
            ruangan_nama,
            penjualan_id
        ) = row

        # =====================================================
        # 2. AMBIL MASTER COA LEVEL 5
        # =====================================================
        cur.execute("""
            SELECT
                jurnal_coa_id,
                jurnal_coa_code,
                jurnal_coa_nama
            FROM jurnal_coa_mst
            WHERE status = TRUE
              AND level = 5
            ORDER BY jurnal_coa_code
        """)

        coa_list = [
            {
                "jurnal_coa_id": r[0],
                "jurnal_coa_code": r[1],
                "jurnal_coa_nama": r[2]
            }
            for r in cur.fetchall()
        ]

        # =====================================================
        # 3. AMBIL MAPPING PIUTANG DAN PENDAPATAN OBAT
        # =====================================================
        cur.execute("""
            SELECT
                jurnal_coa_debit_id,
                jurnal_coa_kredit_id
            FROM jurnal_persediaan_map
            WHERE transaksi_persediaan_id = 2
              AND jurnal_jenis_id = %s
              AND obat_kategori_id = %s
              AND ruangan_id = %s
              AND status = TRUE
            ORDER BY jurnal_persediaan_map_id
            LIMIT 1
        """, (
            jurnal_jenis_id,
            kategori_id,
            ruangan_id
        ))

        mapping = cur.fetchone()

        coa_debit_id = mapping[0] if mapping else None
        coa_kredit_id = mapping[1] if mapping else None

        # =====================================================
        # 4. AMBIL MAPPING PPN KELUARAN
        # =====================================================
        cur.execute("""
            SELECT
                jurnal_coa_id
            FROM jurnal_pajak_map
            WHERE transaksi_persediaan_id = 2
              AND status = TRUE
            ORDER BY jurnal_pajak_map_id
            LIMIT 1
        """)

        mapping_ppn = cur.fetchone()

        coa_ppn_id = mapping_ppn[0] if mapping_ppn else None

        # =====================================================
        # 5. AMBIL MASTER JENIS JURNAL
        # =====================================================
        cur.execute("""
            SELECT
                jurnal_jenis_id,
                jurnal_jenis_kode,
                jurnal_jenis_nama
            FROM jurnal_jenis_mst
            ORDER BY jurnal_jenis_kode
        """)

        jenis_list = [
            {
                "jurnal_jenis_id": r[0],
                "jurnal_jenis_kode": r[1],
                "jurnal_jenis_nama": r[2]
            }
            for r in cur.fetchall()
        ]

        # =====================================================
        # 6. RESPONSE
        # =====================================================
        return jsonify({
            "success": True,
            "data": {
                "jurnal_rekening_trx_id": jurnal_trx_id,
                "jurnal_jenis_id": jurnal_jenis_id,
                "jurnal_jenis_kode": jenis_kode,

                "jenis_transaksi": "PIUTANG OBAT",
                "jenis_jurnal_list": jenis_list,

                "obat_penjualan_id": penjualan_id,
                "obat_penjualan_detail_id": detail_id,
                "obat_id": obat_id,
                "obat_kategori_id": kategori_id,

                "kode_obat": kode_obat,
                "nama_obat": nama_obat,

                "ruangan_id": ruangan_id,
                "ruangan_nama": ruangan_nama,

                # Mapping PIUTANG OBAT
                "jurnal_coa_debit_id": coa_debit_id,
                "jurnal_coa_kredit_id": coa_kredit_id,

                # Mapping PPN KELUARAN
                "jurnal_coa_ppn_id": coa_ppn_id,
                "total_ppn": float(total_ppn or 0),

                "coa_list": coa_list
            }
        })

    except Exception as e:
        current_app.logger.exception(
            "Gagal mengambil detail mapping PIUTANG OBAT."
        )

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()



# =====================================================
# API: SIMPAN MAPPING PIUTANG OBAT
# =====================================================

# =====================================================
# API: SIMPAN MAPPING PIUTANG OBAT
# =====================================================
@jurnal_rekening_bp.route(
    "/mapping-piutang-obat/simpan",
    methods=["POST"]
)
def simpan_mapping_piutang_obat():
    conn = None
    cur = None

    try:
        data = request.get_json(silent=True) or {}

        jurnal_id = int(data.get("jurnal_rekening_trx_id") or 0)
        jurnal_jenis_id = int(data.get("jurnal_jenis_id") or 0)

        coa_debit_id = int(data.get("jurnal_coa_debit_id") or 0)
        coa_kredit_id = int(data.get("jurnal_coa_kredit_id") or 0)
        coa_ppn_id = int(data.get("jurnal_coa_ppn_id") or 0)

        # =====================================================
        # 1. VALIDASI INPUT DASAR
        # =====================================================
        if not all([
            jurnal_id,
            jurnal_jenis_id,
            coa_debit_id,
            coa_kredit_id
        ]):
            return jsonify({
                "success": False,
                "message": "Data mapping PIUTANG OBAT belum lengkap."
            }), 400

        if coa_debit_id == coa_kredit_id:
            return jsonify({
                "success": False,
                "message": "COA Debit dan Kredit tidak boleh sama."
            }), 400

        conn = get_db()
        cur = conn.cursor()

        # =====================================================
        # 2. AMBIL JURNAL UTAMA DAN KUNCI TRANSAKSI
        # =====================================================
        cur.execute("""
            SELECT
                h.status_jurnal,
                om.obat_kategori_id,
                opt.ruangan_farmasi_id
            FROM jurnal_rekening_trx h

            JOIN obat_penjualan_detail opd
                ON opd.obat_penjualan_detail_id = h.source_id

            JOIN obat_penjualan_trx opt
                ON opt.obat_penjualan_id = opd.obat_penjualan_id

            JOIN obat_mst om
                ON om.obat_id = opd.obat_id

            WHERE h.jurnal_rekening_trx_id = %s
              AND h.source_table = 'obat_penjualan_detail'
              AND h.jurnal_jenis_id = %s

            FOR UPDATE OF h
        """, (jurnal_id, jurnal_jenis_id))

        jurnal = cur.fetchone()

        if not jurnal:
            raise Exception("Jurnal PIUTANG OBAT tidak ditemukan.")

        if jurnal[0] not in (
            "DRAFT_INCOMPLETE",
            "DRAFT_COMPLETE"
        ):
            raise Exception("Status jurnal tidak dapat diperbarui.")

        kategori_id = jurnal[1]
        ruangan_id = jurnal[2]

        # =====================================================
        # 3. AMBIL SELURUH JURNAL DALAM KELOMPOK MAPPING
        # =====================================================
        cur.execute("""
            SELECT
                h.jurnal_rekening_trx_id
            FROM jurnal_rekening_trx h

            JOIN obat_penjualan_detail opd
                ON opd.obat_penjualan_detail_id = h.source_id

            JOIN obat_penjualan_trx opt
                ON opt.obat_penjualan_id = opd.obat_penjualan_id

            JOIN obat_mst om
                ON om.obat_id = opd.obat_id

            WHERE h.source_table = 'obat_penjualan_detail'
              AND h.jurnal_jenis_id = %s
              AND om.obat_kategori_id = %s
              AND opt.ruangan_farmasi_id = %s
              AND h.status_jurnal IN (
                  'DRAFT_INCOMPLETE',
                  'DRAFT_COMPLETE'
              )

            ORDER BY h.jurnal_rekening_trx_id
            FOR UPDATE OF h
        """, (
            jurnal_jenis_id,
            kategori_id,
            ruangan_id
        ))

        jurnal_ids = [r[0] for r in cur.fetchall()]

        if not jurnal_ids:
            raise Exception(
                "Tidak ditemukan jurnal PIUTANG OBAT terkait."
            )

        # =====================================================
        # 4. CEK APAKAH KELOMPOK JURNAL MEMILIKI PPN
        # =====================================================
        cur.execute("""
            SELECT EXISTS (
                SELECT 1
                FROM jurnal_rekening_trx h

                JOIN obat_penjualan_detail opd
                    ON opd.obat_penjualan_detail_id = h.source_id

                WHERE h.jurnal_rekening_trx_id = ANY(%s)
                  AND COALESCE(opd.ppn_rp, 0) > 0
            )
        """, (jurnal_ids,))

        ada_ppn = cur.fetchone()[0]

        if ada_ppn and not coa_ppn_id:
            raise Exception(
                "COA PPN Keluaran wajib dipilih karena transaksi memiliki PPN."
            )

        if ada_ppn and coa_ppn_id in (
            coa_debit_id,
            coa_kredit_id
        ):
            raise Exception(
                "COA PPN tidak boleh sama dengan COA Piutang atau Pendapatan Obat."
            )

        # =====================================================
        # 5. VALIDASI COA LEVEL 5
        # =====================================================
        daftar_coa = [
            coa_debit_id,
            coa_kredit_id
        ]

        if ada_ppn:
            daftar_coa.append(coa_ppn_id)

        _validasi_coa_level5(cur, daftar_coa)

        # =====================================================
        # 6. SIMPAN MAPPING PIUTANG DAN PENDAPATAN OBAT
        # =====================================================
        cur.execute("""
            SELECT jurnal_persediaan_map_id
            FROM jurnal_persediaan_map
            WHERE transaksi_persediaan_id = 2
              AND jurnal_jenis_id = %s
              AND obat_kategori_id = %s
              AND ruangan_id = %s
            ORDER BY jurnal_persediaan_map_id
            LIMIT 1
            FOR UPDATE
        """, (
            jurnal_jenis_id,
            kategori_id,
            ruangan_id
        ))

        mapping = cur.fetchone()

        if mapping:
            cur.execute("""
                UPDATE jurnal_persediaan_map
                SET
                    jurnal_coa_debit_id = %s,
                    jurnal_coa_kredit_id = %s,
                    status = TRUE
                WHERE jurnal_persediaan_map_id = %s
            """, (
                coa_debit_id,
                coa_kredit_id,
                mapping[0]
            ))

            mapping_id = mapping[0]

        else:
            cur.execute("""
                INSERT INTO jurnal_persediaan_map (
                    transaksi_persediaan_id,
                    jurnal_jenis_id,
                    obat_kategori_id,
                    ruangan_id,
                    jurnal_coa_debit_id,
                    jurnal_coa_kredit_id,
                    status
                )
                VALUES (2, %s, %s, %s, %s, %s, TRUE)
                RETURNING jurnal_persediaan_map_id
            """, (
                jurnal_jenis_id,
                kategori_id,
                ruangan_id,
                coa_debit_id,
                coa_kredit_id
            ))

            mapping_id = cur.fetchone()[0]

        # =====================================================
        # 7. SIMPAN MAPPING PPN KELUARAN
        # =====================================================
        mapping_ppn_id = None

        if ada_ppn:
            cur.execute("""
                SELECT jurnal_pajak_map_id
                FROM jurnal_pajak_map
                WHERE transaksi_persediaan_id = 2
                ORDER BY jurnal_pajak_map_id
                LIMIT 1
                FOR UPDATE
            """)

            mapping_ppn = cur.fetchone()

            if mapping_ppn:
                cur.execute("""
                    UPDATE jurnal_pajak_map
                    SET
                        jurnal_coa_id = %s,
                        status = TRUE,
                        updated_at = CURRENT_TIMESTAMP
                    WHERE jurnal_pajak_map_id = %s
                """, (
                    coa_ppn_id,
                    mapping_ppn[0]
                ))

                mapping_ppn_id = mapping_ppn[0]

            else:
                cur.execute("""
                    INSERT INTO jurnal_pajak_map (
                        transaksi_persediaan_id,
                        jurnal_coa_id,
                        status
                    )
                    VALUES (2, %s, TRUE)
                    RETURNING jurnal_pajak_map_id
                """, (coa_ppn_id,))

                mapping_ppn_id = cur.fetchone()[0]

        # =====================================================
        # 8. TERAPKAN COA KE DETAIL JURNAL BERDASARKAN URUTAN
        # =====================================================
        cur.execute("""
            UPDATE jurnal_rekening_detail
            SET jurnal_coa_id = CASE
                WHEN urutan = 1 THEN %s
                WHEN urutan = 2 THEN %s
                WHEN urutan = 3 AND %s THEN %s
                ELSE jurnal_coa_id
            END
            WHERE jurnal_rekening_trx_id = ANY(%s)
              AND urutan IN (1, 2, 3)
        """, (
            coa_debit_id,
            coa_kredit_id,
            ada_ppn,
            coa_ppn_id if ada_ppn else None,
            jurnal_ids
        ))

        # =====================================================
        # 9. REFRESH STATUS JURNAL
        # =====================================================
        jumlah_complete, jumlah_belum = (
            _refresh_status_jurnal_mapping(
                cur,
                jurnal_ids
            )
        )

        conn.commit()

        return jsonify({
            "success": True,
            "message": "Mapping PIUTANG OBAT berhasil disimpan.",
            "mapping_id": mapping_id,
            "mapping_ppn_id": mapping_ppn_id,
            "ada_ppn": ada_ppn,
            "total_jurnal": len(jurnal_ids),
            "jumlah_draft_complete": jumlah_complete,
            "jumlah_belum_lengkap": jumlah_belum
        })

    except Exception as e:
        if conn:
            conn.rollback()

        current_app.logger.exception(
            "Gagal menyimpan mapping PIUTANG OBAT."
        )

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()


# HELPER: AMBIL COA DEBIT PIUTANG UNTUK TUSLAH / EMBALASE
# =====================================================
def _get_debit_piutang_penjualan_tambahan(
    cur, obat_penjualan_id, jurnal_jenis_id, ruangan_id
):
    cur.execute("""
        SELECT DISTINCT jpm.jurnal_coa_debit_id
        FROM obat_penjualan_detail opd
        JOIN obat_mst om
            ON om.obat_id = opd.obat_id
        JOIN jurnal_persediaan_map jpm
            ON jpm.obat_kategori_id = om.obat_kategori_id
           AND jpm.transaksi_persediaan_id = 2
           AND jpm.jurnal_jenis_id = %s
           AND jpm.ruangan_id = %s
           AND jpm.status = TRUE
        WHERE opd.obat_penjualan_id = %s
    """, (
        jurnal_jenis_id,
        ruangan_id,
        obat_penjualan_id
    ))

    rows = cur.fetchall()

    if not rows or any(row[0] is None for row in rows):
        return None

    daftar_coa = {row[0] for row in rows}

    if len(daftar_coa) != 1:
        return None

    return next(iter(daftar_coa))



# =====================================================
# API: DETAIL MAPPING TUSLAH / EMBALASE
# =====================================================

@jurnal_rekening_bp.route(
    "/mapping-penjualan-tambahan/detail/<int:jurnal_id>",
    methods=["GET"]
)
def detail_mapping_penjualan_tambahan(jurnal_id):
    conn = None
    cur = None

    try:
        komponen = request.args.get("komponen", "").upper()

        if komponen not in ("TUSLAH", "EMBALASE"):
            return jsonify({
                "success": False,
                "message": "Komponen harus TUSLAH atau EMBALASE."
            }), 400

        source_table = (
            "obat_penjualan_tuslah"
            if komponen == "TUSLAH"
            else "obat_penjualan_embalase"
        )

        conn = get_db()
        cur = conn.cursor()

        # =========================================
        # DETAIL JURNAL
        # =========================================
        cur.execute("""
            SELECT
                h.jurnal_rekening_trx_id,
                h.jurnal_jenis_id,
                jj.jurnal_jenis_kode,
                opt.obat_penjualan_id,
                opt.ruangan_farmasi_id,
                rm.ruangan_nama,
                opt.no_penjualan
            FROM jurnal_rekening_trx h
            JOIN jurnal_jenis_mst jj
                ON jj.jurnal_jenis_id = h.jurnal_jenis_id
            JOIN obat_penjualan_trx opt
                ON opt.obat_penjualan_id = h.source_id
            LEFT JOIN ruangan_mst rm
                ON rm.ruangan_id = opt.ruangan_farmasi_id
            WHERE h.jurnal_rekening_trx_id = %s
              AND h.source_table = %s
            LIMIT 1
        """, (jurnal_id, source_table))

        row = cur.fetchone()

        if not row:
            return jsonify({
                "success": False,
                "message": f"Jurnal {komponen} tidak ditemukan."
            }), 404

        (
            jurnal_trx_id,
            jurnal_jenis_id,
            jenis_kode,
            penjualan_id,
            ruangan_id,
            ruangan_nama,
            no_penjualan
        ) = row

        # =========================================
        # MASTER COA LEVEL 5
        # =========================================
        cur.execute("""
            SELECT
                jurnal_coa_id,
                jurnal_coa_code,
                jurnal_coa_nama
            FROM jurnal_coa_mst
            WHERE status = TRUE
              AND level = 5
            ORDER BY jurnal_coa_code
        """)

        coa_list = [
            {
                "jurnal_coa_id": r[0],
                "jurnal_coa_code": r[1],
                "jurnal_coa_nama": r[2]
            }
            for r in cur.fetchall()
        ]

        # =========================================
        # MAPPING DEBIT DAN KREDIT
        # jurnal_coa_id dipertahankan sebagai
        # kompatibilitas mapping lama.
        # =========================================
        cur.execute("""
            SELECT
                jurnal_coa_debit_id,
                COALESCE(
                    jurnal_coa_kredit_id,
                    jurnal_coa_id
                ) AS jurnal_coa_kredit_id
            FROM jurnal_penjualan_tambahan_map
            WHERE transaksi_penjualan_tambahan = %s
              AND ruangan_id = %s
              AND jurnal_jenis_id = %s
              AND status = TRUE
            LIMIT 1
        """, (
            komponen,
            ruangan_id,
            jurnal_jenis_id
        ))

        mapping = cur.fetchone()

        # =========================================
        # MASTER JENIS JURNAL
        # =========================================
        cur.execute("""
            SELECT
                jurnal_jenis_id,
                jurnal_jenis_kode,
                jurnal_jenis_nama
            FROM jurnal_jenis_mst
            ORDER BY jurnal_jenis_kode
        """)

        jenis_list = [
            {
                "jurnal_jenis_id": r[0],
                "jurnal_jenis_kode": r[1],
                "jurnal_jenis_nama": r[2]
            }
            for r in cur.fetchall()
        ]

        return jsonify({
            "success": True,
            "data": {
                "jurnal_rekening_trx_id": jurnal_trx_id,
                "jurnal_jenis_id": jurnal_jenis_id,
                "jurnal_jenis_kode": jenis_kode,
                "jenis_jurnal_list": jenis_list,

                "jenis_transaksi": komponen,
                "transaksi_penjualan_tambahan": komponen,

                "obat_penjualan_id": penjualan_id,
                "no_penjualan": no_penjualan,

                "ruangan_id": ruangan_id,
                "ruangan_nama": ruangan_nama,

                "jurnal_coa_debit_id": (
                    mapping[0] if mapping else None
                ),
                "jurnal_coa_kredit_id": (
                    mapping[1] if mapping else None
                ),

                "coa_list": coa_list
            }
        })

    except Exception as e:
        current_app.logger.exception(
            "Gagal mengambil detail mapping penjualan tambahan."
        )

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()



# =====================================================
# API: SIMPAN MAPPING TUSLAH / EMBALASE
# =====================================================

@jurnal_rekening_bp.route(
    "/mapping-penjualan-tambahan/simpan",
    methods=["POST"]
)
def simpan_mapping_penjualan_tambahan():
    conn = None
    cur = None

    try:
        data = request.get_json(silent=True) or {}

        jurnal_id = int(
            data.get("jurnal_rekening_trx_id") or 0
        )

        komponen = str(
            data.get("transaksi_penjualan_tambahan") or ""
        ).upper()

        jurnal_jenis_id = int(
            data.get("jurnal_jenis_id") or 0
        )

        coa_debit_id = int(
            data.get("jurnal_coa_debit_id") or 0
        )

        coa_kredit_id = int(
            data.get("jurnal_coa_kredit_id") or 0
        )

        # =========================================
        # 1. VALIDASI INPUT
        # =========================================
        if komponen not in ("TUSLAH", "EMBALASE"):
            raise Exception(
                "Komponen harus TUSLAH atau EMBALASE."
            )

        if not all([
            jurnal_id,
            jurnal_jenis_id,
            coa_debit_id,
            coa_kredit_id
        ]):
            raise Exception(
                "COA Debit dan COA Kredit wajib dipilih."
            )

        if coa_debit_id == coa_kredit_id:
            raise Exception(
                "COA Debit dan Kredit tidak boleh sama."
            )

        source_table = (
            "obat_penjualan_tuslah"
            if komponen == "TUSLAH"
            else "obat_penjualan_embalase"
        )

        conn = get_db()
        cur = conn.cursor()

        # =========================================
        # 2. VALIDASI JURNAL TERPILIH
        # =========================================
        cur.execute("""
            SELECT
                h.status_jurnal,
                opt.obat_penjualan_id,
                opt.ruangan_farmasi_id
            FROM jurnal_rekening_trx h
            JOIN obat_penjualan_trx opt
                ON opt.obat_penjualan_id = h.source_id
            WHERE h.jurnal_rekening_trx_id = %s
              AND h.source_table = %s
              AND h.jurnal_jenis_id = %s
            FOR UPDATE OF h
        """, (
            jurnal_id,
            source_table,
            jurnal_jenis_id
        ))

        jurnal = cur.fetchone()

        if not jurnal:
            raise Exception(
                f"Jurnal {komponen} tidak ditemukan."
            )

        if jurnal[0] not in (
            "DRAFT_INCOMPLETE",
            "DRAFT_COMPLETE"
        ):
            raise Exception(
                "Jurnal tidak dapat diperbarui karena statusnya "
                "bukan draft."
            )

        ruangan_id = jurnal[2]

        # =========================================
        # 3. VALIDASI COA LEVEL 5
        # =========================================
        _validasi_coa_level5(
            cur,
            [coa_debit_id, coa_kredit_id]
        )

        # =========================================
        # 4. AMBIL SEMUA JURNAL DRAFT
        # DENGAN KOMPONEN, JENIS, DAN RUANGAN SAMA
        # =========================================
        cur.execute("""
            SELECT
                h.jurnal_rekening_trx_id
            FROM jurnal_rekening_trx h
            JOIN obat_penjualan_trx opt
                ON opt.obat_penjualan_id = h.source_id
            WHERE h.source_table = %s
              AND h.jurnal_jenis_id = %s
              AND opt.ruangan_farmasi_id = %s
              AND h.status_jurnal IN (
                  'DRAFT_INCOMPLETE',
                  'DRAFT_COMPLETE'
              )
            ORDER BY h.jurnal_rekening_trx_id
            FOR UPDATE OF h
        """, (
            source_table,
            jurnal_jenis_id,
            ruangan_id
        ))

        daftar_jurnal_id = [
            row[0] for row in cur.fetchall()
        ]

        if not daftar_jurnal_id:
            raise Exception(
                "Tidak ditemukan jurnal yang dapat diperbarui."
            )

        # =========================================
        # 5. SIMPAN MASTER MAPPING
        # =========================================
        cur.execute("""
            SELECT jurnal_penjualan_tambahan_map_id
            FROM jurnal_penjualan_tambahan_map
            WHERE transaksi_penjualan_tambahan = %s
              AND ruangan_id = %s
              AND jurnal_jenis_id = %s
            LIMIT 1
            FOR UPDATE
        """, (
            komponen,
            ruangan_id,
            jurnal_jenis_id
        ))

        mapping_lama = cur.fetchone()

        if mapping_lama:
            mapping_id = mapping_lama[0]

            cur.execute("""
                UPDATE jurnal_penjualan_tambahan_map
                SET
                    jurnal_coa_id = %s,
                    jurnal_coa_debit_id = %s,
                    jurnal_coa_kredit_id = %s,
                    status = TRUE,
                    updated_at = NOW()
                WHERE jurnal_penjualan_tambahan_map_id = %s
            """, (
                coa_kredit_id,
                coa_debit_id,
                coa_kredit_id,
                mapping_id
            ))

        else:
            cur.execute("""
                INSERT INTO jurnal_penjualan_tambahan_map (
                    transaksi_penjualan_tambahan,
                    ruangan_id,
                    jurnal_jenis_id,
                    jurnal_coa_id,
                    jurnal_coa_debit_id,
                    jurnal_coa_kredit_id,
                    status
                )
                VALUES (%s, %s, %s, %s, %s, %s, TRUE)
                RETURNING jurnal_penjualan_tambahan_map_id
            """, (
                komponen,
                ruangan_id,
                jurnal_jenis_id,
                coa_kredit_id,
                coa_debit_id,
                coa_kredit_id
            ))

            mapping_id = cur.fetchone()[0]

        # =========================================
        # 6. UPDATE COA DEBIT
        # =========================================
        cur.execute("""
            UPDATE jurnal_rekening_detail
            SET jurnal_coa_id = %s
            WHERE jurnal_rekening_trx_id = ANY(%s)
              AND debit > 0
        """, (
            coa_debit_id,
            daftar_jurnal_id
        ))

        jumlah_debit = cur.rowcount

        # =========================================
        # 7. UPDATE COA KREDIT
        # =========================================
        cur.execute("""
            UPDATE jurnal_rekening_detail
            SET jurnal_coa_id = %s
            WHERE jurnal_rekening_trx_id = ANY(%s)
              AND kredit > 0
        """, (
            coa_kredit_id,
            daftar_jurnal_id
        ))

        jumlah_kredit = cur.rowcount

        # =========================================
        # 8. REFRESH STATUS JURNAL
        # =========================================
        jumlah_complete, jumlah_belum = (
            _refresh_status_jurnal_mapping(
                cur,
                daftar_jurnal_id
            )
        )

        conn.commit()

        return jsonify({
            "success": True,
            "message": (
                f"Mapping {komponen} berhasil disimpan."
            ),
            "mapping_id": mapping_id,
            "total_jurnal": len(daftar_jurnal_id),
            "jumlah_debit": jumlah_debit,
            "jumlah_kredit": jumlah_kredit,
            "jumlah_draft_complete": jumlah_complete,
            "jumlah_belum_lengkap": jumlah_belum
        })

    except Exception as e:
        if conn:
            conn.rollback()

        current_app.logger.exception(
            "Gagal menyimpan mapping penjualan tambahan."
        )

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()


# =====================================================
# API: MASTER JENIS JURNAL
# =====================================================
@jurnal_rekening_bp.route("/master/jenis", methods=["GET"])
def master_jenis_jurnal():
    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                jurnal_jenis_id,
                jurnal_jenis_kode,
                jurnal_jenis_nama
            FROM jurnal_jenis_mst
            ORDER BY jurnal_jenis_nama
        """)

        rows = cur.fetchall()

        return jsonify({
            "success": True,
            "data": [
                {
                    "jurnal_jenis_id": row[0],
                    "jurnal_jenis_kode": row[1],
                    "jurnal_jenis_nama": row[2]
                }
                for row in rows
            ]
        })

    except Exception as e:
        current_app.logger.exception("Master jenis jurnal gagal dimuat")
        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()




# =====================================================
# API: DETAIL MAPPING JURNAL PEMBAYARAN
# MASTER:
# 1. jurnal_pembayaran_map
# 2. jurnal_piutang_map
# 3. jurnal_pembulatan_map
# =====================================================

@jurnal_rekening_bp.route(
    "/mapping-pembayaran/detail/<int:jurnal_id>",
    methods=["GET"]
)
def detail_mapping_pembayaran(jurnal_id):

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # =============================================
        # 1. AMBIL HEADER JURNAL DAN PEMBAYARAN
        # =============================================

        cur.execute("""
            SELECT
                jrt.jurnal_rekening_trx_id,
                jrt.status_jurnal,
                jrt.source_id,
                pbt.no_pembayaran,
                COALESCE(k.nomor_kunjungan, '-'),
                COALESCE(p.no_rm, '-'),
                COALESCE(p.nama_lengkap, '-'),
                COALESCE(rm.ruangan_nama, '-'),
                COALESCE(pbt.pembulatan, 0)

            FROM jurnal_rekening_trx jrt

            JOIN pembayaran_kunjungan_trx pbt
                ON pbt.pembayaran_kunjungan_id = jrt.source_id

            LEFT JOIN kunjungan_trx k
                ON k.kunjungan_id = pbt.kunjungan_id

            LEFT JOIN pasien_mst p
                ON p.pasien_id = k.pasien_id

            LEFT JOIN ruangan_mst rm
                ON rm.ruangan_id = k.ruangan_id

            WHERE jrt.jurnal_rekening_trx_id = %s
              AND jrt.source_table = 'pembayaran_kunjungan_trx'

            LIMIT 1
        """, (jurnal_id,))

        pembayaran = cur.fetchone()

        if not pembayaran:
            return jsonify({
                "success": False,
                "message": "Jurnal pembayaran tidak ditemukan."
            }), 404

        (
            jurnal_trx_id,
            status_jurnal,
            pembayaran_id,
            nomor_pembayaran,
            nomor_kunjungan,
            no_rm,
            nama_pasien,
            nama_ruangan,
            pembulatan
        ) = pembayaran

        if status_jurnal not in (
            "DRAFT_INCOMPLETE",
            "DRAFT_COMPLETE"
        ):
            return jsonify({
                "success": False,
                "message": "Jurnal sudah diposting dan tidak dapat dimapping."
            }), 400

        # =============================================
        # 2. AMBIL METODE PEMBAYARAN
        # =============================================

        cur.execute("""
            SELECT
                cara_bayar_keluar_id,
                COALESCE(nominal, 0)

            FROM pembayaran_kunjungan_metode_trx

            WHERE pembayaran_kunjungan_id = %s
              AND COALESCE(nominal, 0) > 0

            ORDER BY cara_bayar_keluar_id
        """, (pembayaran_id,))

        metode_list = cur.fetchall()

        # =============================================
        # 3. AMBIL DETAIL JURNAL
        # =============================================

        cur.execute("""
            SELECT
                d.jurnal_rekening_detail_id,
                d.urutan,
                CONCAT('Detail Jurnal ', d.urutan),
                d.debit,
                d.kredit,
                d.jurnal_coa_id,

                COALESCE(c.jurnal_coa_code, '-'),
                COALESCE(c.jurnal_coa_nama, 'BELUM DIMAPPING')

            FROM jurnal_rekening_detail d

            LEFT JOIN jurnal_coa_mst c
                ON c.jurnal_coa_id = d.jurnal_coa_id

            WHERE d.jurnal_rekening_trx_id = %s

            ORDER BY d.urutan, d.jurnal_rekening_detail_id
        """, (jurnal_trx_id,))

        rows = cur.fetchall()

        # =============================================
        # 4. IDENTIFIKASI JENIS DETAIL
        # =============================================

        detail_jurnal = []

        jumlah_metode = len(metode_list)
        ada_pembulatan = float(pembulatan or 0) != 0

        for index, row in enumerate(rows):

            jenis_mapping = None
            cara_bayar_id = None

            if index < jumlah_metode:

                jenis_mapping = "PEMBAYARAN"
                cara_bayar_id = metode_list[index][0]

            elif ada_pembulatan and index == jumlah_metode:

                jenis_mapping = "PEMBULATAN"

            elif index == jumlah_metode + (1 if ada_pembulatan else 0):

                jenis_mapping = "PIUTANG"

            detail_jurnal.append({
                "jurnal_rekening_detail_id": row[0],
                "urutan": row[1],
                "keterangan": row[2],
                "debit": float(row[3] or 0),
                "kredit": float(row[4] or 0),
                "jurnal_coa_id": row[5],
                "kode_coa": row[6],
                "nama_coa": row[7],
                "jenis_mapping": jenis_mapping,
                "cara_bayar_keluar_id": cara_bayar_id
            })

        if any(not d["jenis_mapping"] for d in detail_jurnal):
            raise Exception(
                "Susunan detail jurnal tidak sesuai dengan struktur jurnal pembayaran."
            )

        # =============================================
        # 5. AMBIL COA AKTIF LEVEL 5
        # =============================================

        cur.execute("""
            SELECT
                jurnal_coa_id,
                jurnal_coa_code,
                jurnal_coa_nama

            FROM jurnal_coa_mst

            WHERE status = TRUE
              AND level = 5

            ORDER BY jurnal_coa_code
        """)

        coa_list = [
            {
                "jurnal_coa_id": row[0],
                "jurnal_coa_code": row[1],
                "jurnal_coa_nama": row[2]
            }
            for row in cur.fetchall()
        ]

        # =============================================
        # 6. RESPONSE
        # =============================================

        return jsonify({
            "success": True,
            "data": {
                "jurnal_rekening_trx_id": jurnal_trx_id,
                "status_jurnal": status_jurnal,
                "jenis_transaksi": "PEMBAYARAN PASIEN",
                "pembayaran_kunjungan_id": pembayaran_id,
                "nomor_pembayaran": nomor_pembayaran or "-",
                "nomor_kunjungan": nomor_kunjungan,
                "no_rm": no_rm,
                "nama_pasien": nama_pasien,
                "nama_ruangan": nama_ruangan,
                "detail_jurnal": detail_jurnal,
                "coa_list": coa_list
            }
        })

    except Exception as e:

        if conn:
            conn.rollback()

        current_app.logger.exception(
            "Gagal mengambil detail mapping pembayaran."
        )

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()


# =====================================================
# API: SIMPAN MAPPING JURNAL PEMBAYARAN
# =====================================================

@jurnal_rekening_bp.route(
    "/mapping-pembayaran/simpan",
    methods=["POST"]
)
def simpan_mapping_pembayaran():

    conn = None
    cur = None

    try:
        data = request.get_json(silent=True) or {}

        jurnal_id = int(
            data.get("jurnal_rekening_trx_id") or 0
        )

        daftar_mapping = data.get("detail_mapping") or []

        user_id = session.get("users_id")

        # =============================================
        # 1. VALIDASI INPUT
        # =============================================

        if not jurnal_id or not daftar_mapping or not user_id:
            return jsonify({
                "success": False,
                "message": "Data mapping pembayaran belum lengkap."
            }), 400

        conn = get_db()
        cur = conn.cursor()

        # =============================================
        # 2. VALIDASI JURNAL
        # =============================================

        cur.execute("""
            SELECT
                jurnal_rekening_trx_id,
                status_jurnal,
                source_id

            FROM jurnal_rekening_trx

            WHERE jurnal_rekening_trx_id = %s
              AND source_table = 'pembayaran_kunjungan_trx'

            FOR UPDATE
        """, (jurnal_id,))

        jurnal = cur.fetchone()

        if not jurnal:
            raise Exception("Jurnal pembayaran tidak ditemukan.")

        if jurnal[1] not in (
            "DRAFT_INCOMPLETE",
            "DRAFT_COMPLETE"
        ):
            raise Exception(
                "Jurnal sudah diposting dan tidak dapat dimapping."
            )

        pembayaran_id = jurnal[2]

        # =============================================
        # 3. AMBIL DATA METODE PEMBAYARAN
        # =============================================

        cur.execute("""
            SELECT
                cara_bayar_keluar_id,
                COALESCE(nominal, 0)

            FROM pembayaran_kunjungan_metode_trx

            WHERE pembayaran_kunjungan_id = %s
              AND COALESCE(nominal, 0) > 0

            ORDER BY cara_bayar_keluar_id
        """, (pembayaran_id,))

        metode_list = cur.fetchall()

        # =============================================
        # 4. AMBIL NILAI PEMBULATAN
        # =============================================

        cur.execute("""
            SELECT COALESCE(pembulatan, 0)

            FROM pembayaran_kunjungan_trx

            WHERE pembayaran_kunjungan_id = %s
        """, (pembayaran_id,))

        row_pembayaran = cur.fetchone()

        if not row_pembayaran:
            raise Exception("Header pembayaran tidak ditemukan.")

        pembulatan = float(row_pembayaran[0] or 0)

        jumlah_metode = len(metode_list)
        ada_pembulatan = pembulatan != 0

        # =============================================
        # 5. AMBIL DETAIL JURNAL
        # =============================================

        cur.execute("""
            SELECT
                jurnal_rekening_detail_id,
                urutan,
                debit,
                kredit

            FROM jurnal_rekening_detail

            WHERE jurnal_rekening_trx_id = %s

            ORDER BY urutan, jurnal_rekening_detail_id

            FOR UPDATE
        """, (jurnal_id,))

        detail_rows = cur.fetchall()

        if len(detail_rows) != (
            jumlah_metode + (1 if ada_pembulatan else 0) + 1
        ):
            raise Exception(
                "Jumlah detail jurnal tidak sesuai dengan sumber pembayaran."
            )

        # =============================================
        # 6. VALIDASI COA YANG DIKIRIM
        # =============================================

        mapping_by_detail = {}

        for item in daftar_mapping:

            detail_id = int(
                item.get("jurnal_rekening_detail_id") or 0
            )

            coa_id = int(
                item.get("jurnal_coa_id") or 0
            )

            if not detail_id or not coa_id:
                raise Exception(
                    "Detail jurnal dan COA wajib dipilih."
                )

            if detail_id in mapping_by_detail:
                raise Exception(
                    "Terdapat detail jurnal yang dipilih lebih dari satu kali."
                )

            mapping_by_detail[detail_id] = coa_id

        detail_ids = {
            row[0] for row in detail_rows
        }

        if set(mapping_by_detail.keys()) != detail_ids:
            raise Exception(
                "Semua detail jurnal pembayaran wajib dimapping."
            )

        coa_ids = list(mapping_by_detail.values())

        _validasi_coa_level5(cur, coa_ids)

        # =============================================
        # 7. TENTUKAN DETAIL PIUTANG
        # =============================================

        index_piutang = jumlah_metode + (
            1 if ada_pembulatan else 0
        )

        detail_piutang_id = detail_rows[index_piutang][0]

        coa_piutang_id = mapping_by_detail[detail_piutang_id]

        # =============================================
        # 8. SIMPAN MAPPING KAS / BANK
        # TABEL: jurnal_pembayaran_map
        # =============================================

        for index, metode in enumerate(metode_list):

            cara_bayar_id = metode[0]

            detail_id = detail_rows[index][0]

            coa_debit_id = mapping_by_detail[detail_id]

            # Cari mapping aktif berdasarkan metode pembayaran
            cur.execute("""
                SELECT jurnal_pembayaran_map_id

                FROM jurnal_pembayaran_map

                WHERE transaksi_masuk = TRUE
                  AND sumber_mapping = TRUE
                  AND cara_bayar_keluar_id = %s
                  AND status = TRUE

                ORDER BY jurnal_pembayaran_map_id
                LIMIT 1
            """, (cara_bayar_id,))

            mapping_pembayaran = cur.fetchone()

            if mapping_pembayaran:

                cur.execute("""
                    UPDATE jurnal_pembayaran_map

                    SET coa_debit_id = %s,
                        coa_kredit_id = %s,
                        update_time = NOW()

                    WHERE jurnal_pembayaran_map_id = %s
                """, (
                    coa_debit_id,
                    coa_piutang_id,
                    mapping_pembayaran[0]
                ))

            else:

                # coa_kredit_id diisi dengan COA master piutang
                # untuk kompatibilitas struktur tabel lama.
                # Sumber COA piutang tetap jurnal_piutang_map.

                cur.execute("""
                    INSERT INTO jurnal_pembayaran_map (
                        transaksi_masuk,
                        sumber_mapping,
                        cara_bayar_keluar_id,
                        kode_header,
                        coa_debit_id,
                        coa_kredit_id,
                        status,
                        create_time
                    )
                    VALUES (
                        TRUE,
                        TRUE,
                        %s,
                        NULL,
                        %s,
                        %s,
                        TRUE,
                        NOW()
                    )
                """, (
                    cara_bayar_id,
                    coa_debit_id,
                    coa_piutang_id
                ))

        # =============================================
        # 9. SIMPAN MASTER PIUTANG
        # TABEL: jurnal_piutang_map
        # =============================================

        cur.execute("""
            SELECT jurnal_piutang_map_id

            FROM jurnal_piutang_map

            WHERE transaksi_masuk = TRUE
              AND status = TRUE

            ORDER BY jurnal_piutang_map_id

            LIMIT 1
        """)

        mapping_piutang = cur.fetchone()

        if mapping_piutang:

            cur.execute("""
                UPDATE jurnal_piutang_map

                SET jurnal_coa_id = %s,
                    updated_at = NOW()

                WHERE jurnal_piutang_map_id = %s
            """, (
                coa_piutang_id,
                mapping_piutang[0]
            ))

        else:

            cur.execute("""
                INSERT INTO jurnal_piutang_map (
                    transaksi_masuk,
                    jurnal_coa_id,
                    status,
                    created_at
                )
                VALUES (
                    TRUE,
                    %s,
                    TRUE,
                    NOW()
                )
            """, (coa_piutang_id,))

        # =============================================
        # 10. SIMPAN MASTER PEMBULATAN
        # TABEL: jurnal_pembulatan_map
        # =============================================

        if ada_pembulatan:

            index_pembulatan = jumlah_metode

            detail_pembulatan_id = detail_rows[index_pembulatan][0]

            coa_pembulatan_id = mapping_by_detail[
                detail_pembulatan_id
            ]

            cur.execute("""
                SELECT jurnal_pembulatan_map_id

                FROM jurnal_pembulatan_map

                WHERE transaksi_masuk = TRUE
                  AND status = TRUE

                ORDER BY jurnal_pembulatan_map_id

                LIMIT 1
            """)

            mapping_pembulatan = cur.fetchone()

            if mapping_pembulatan:

                cur.execute("""
                    UPDATE jurnal_pembulatan_map

                    SET jurnal_coa_id = %s,
                        updated_at = NOW()

                    WHERE jurnal_pembulatan_map_id = %s
                """, (
                    coa_pembulatan_id,
                    mapping_pembulatan[0]
                ))

            else:

                cur.execute("""
                    INSERT INTO jurnal_pembulatan_map (
                        transaksi_masuk,
                        jurnal_coa_id,
                        status,
                        created_at
                    )
                    VALUES (
                        TRUE,
                        %s,
                        TRUE,
                        NOW()
                    )
                """, (coa_pembulatan_id,))

        # =============================================
        # 11. UPDATE COA DETAIL JURNAL
        # =============================================

        for detail_id, coa_id in mapping_by_detail.items():

            cur.execute("""
                UPDATE jurnal_rekening_detail

                SET jurnal_coa_id = %s

                WHERE jurnal_rekening_detail_id = %s
                  AND jurnal_rekening_trx_id = %s
            """, (
                coa_id,
                detail_id,
                jurnal_id
            ))

        # =============================================
        # 12. REFRESH STATUS JURNAL
        # =============================================

        jumlah_complete, jumlah_belum = (
            _refresh_status_jurnal_mapping(
                cur,
                [jurnal_id]
            )
        )

        conn.commit()

        return jsonify({
            "success": True,
            "message": "Mapping jurnal pembayaran berhasil disimpan.",
            "total_detail": len(mapping_by_detail),
            "jumlah_draft_complete": jumlah_complete,
            "jumlah_belum_lengkap": jumlah_belum
        })

    except Exception as e:

        if conn:
            conn.rollback()

        current_app.logger.exception(
            "Gagal menyimpan mapping jurnal pembayaran."
        )

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()

# =====================================================
# API: DETAIL MAPPING COA PEMAKAIAN OBAT RUANGAN
# =====================================================
@jurnal_rekening_bp.route(
    "/mapping-pemakaian-ruangan/detail/<int:jurnal_id>",
    methods=["GET"]
)
def detail_mapping_pemakaian_ruangan(jurnal_id):

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # =================================================
        # 1. HEADER JURNAL DAN TRANSAKSI PEMAKAIAN
        # =================================================
        cur.execute("""
            SELECT
                jrt.jurnal_rekening_trx_id,
                jrt.jurnal_jenis_id,
                jj.jurnal_jenis_kode,
                opr.obat_pemakaian_ruangan_id,
                opr.tanggal_pemakaian,
                opr.ruangan_id,
                r.ruangan_nama
            FROM jurnal_rekening_trx jrt
            JOIN jurnal_jenis_mst jj
                ON jj.jurnal_jenis_id = jrt.jurnal_jenis_id
            JOIN obat_pemakaian_ruangan_trx opr
                ON opr.obat_pemakaian_ruangan_id = jrt.source_id
            LEFT JOIN ruangan_mst r
                ON r.ruangan_id = opr.ruangan_id
            WHERE jrt.jurnal_rekening_trx_id = %s
              AND jrt.source_table = 'obat_pemakaian_ruangan_trx'
            LIMIT 1
        """, (jurnal_id,))

        header = cur.fetchone()

        if not header:
            return jsonify({
                "success": False,
                "message": "Data jurnal pemakaian obat ruangan tidak ditemukan."
            }), 404

        (
            jurnal_trx_id,
            jurnal_jenis_id,
            jurnal_jenis_kode,
            pemakaian_id,
            tanggal_pemakaian,
            ruangan_id,
            ruangan_nama
        ) = header

        # =================================================
        # 2. DAFTAR OBAT BERDASARKAN KATEGORI
        # =================================================
        cur.execute("""
            SELECT
                om.obat_kategori_id,
                COUNT(DISTINCT d.pemakaian_ruangan_detail_id)
                    AS jumlah_item,
                STRING_AGG(
                    DISTINCT
                    COALESCE(om.kode_obat, '-') ||
                    ' - ' ||
                    COALESCE(om.nama_obat, '-'),
                    ', '
                ) AS daftar_obat
            FROM obat_pemakaian_ruangan_detail d
            JOIN obat_mst om
                ON om.obat_id = d.obat_id
            WHERE d.obat_pemakaian_ruangan_id = %s
            GROUP BY om.obat_kategori_id
            ORDER BY om.obat_kategori_id
        """, (pemakaian_id,))

        kategori_rows = cur.fetchall()

        # =================================================
        # 3. DAFTAR COA LEVEL 5
        # =================================================
        cur.execute("""
            SELECT
                jurnal_coa_id,
                jurnal_coa_code,
                jurnal_coa_nama
            FROM jurnal_coa_mst
            WHERE status = TRUE
              AND level = 5
            ORDER BY jurnal_coa_code
        """)

        coa_list = [
            {
                "jurnal_coa_id": row[0],
                "jurnal_coa_code": row[1],
                "jurnal_coa_nama": row[2]
            }
            for row in cur.fetchall()
        ]

        # =================================================
        # 4. MAPPING MASING-MASING KATEGORI
        # transaksi_persediaan_id = 3
        # =================================================
        mapping_list = []

        for kategori in kategori_rows:

            obat_kategori_id = kategori[0]

            cur.execute("""
                SELECT
                    jurnal_persediaan_map_id,
                    jurnal_coa_debit_id,
                    jurnal_coa_kredit_id
                FROM jurnal_persediaan_map
                WHERE transaksi_persediaan_id = 3
                  AND jurnal_jenis_id = %s
                  AND obat_kategori_id = %s
                  AND ruangan_id = %s
                  AND status = TRUE
                ORDER BY jurnal_persediaan_map_id DESC
                LIMIT 1
            """, (
                jurnal_jenis_id,
                obat_kategori_id,
                ruangan_id
            ))

            mapping = cur.fetchone()

            mapping_list.append({
                "obat_kategori_id": obat_kategori_id,
                "jumlah_item": kategori[1],
                "daftar_obat": kategori[2],

                "mapping_id": mapping[0] if mapping else None,

                "jurnal_coa_debit_id": (
                    mapping[1] if mapping else None
                ),

                "jurnal_coa_kredit_id": (
                    mapping[2] if mapping else None
                )
            })

        # =================================================
        # 5. JENIS JURNAL
        # =================================================
        cur.execute("""
            SELECT
                jurnal_jenis_id,
                jurnal_jenis_kode,
                jurnal_jenis_nama
            FROM jurnal_jenis_mst
            ORDER BY jurnal_jenis_kode
        """)

        jenis_jurnal_list = [
            {
                "jurnal_jenis_id": row[0],
                "jurnal_jenis_kode": row[1],
                "jurnal_jenis_nama": row[2]
            }
            for row in cur.fetchall()
        ]

        # =================================================
        # 6. RESPONSE
        # =================================================
        return jsonify({
            "success": True,
            "data": {
                "jurnal_rekening_trx_id": jurnal_trx_id,
                "pemakaian_id": pemakaian_id,

                "tanggal_pemakaian": (
                    tanggal_pemakaian.strftime("%d/%m/%Y")
                    if tanggal_pemakaian else None
                ),

                "jenis_transaksi": "PEMAKAIAN OBAT RUANGAN",

                "jurnal_jenis_id": jurnal_jenis_id,
                "jurnal_jenis_kode": jurnal_jenis_kode,
                "jenis_jurnal_list": jenis_jurnal_list,

                "ruangan_id": ruangan_id,
                "ruangan_nama": ruangan_nama,

                "mapping_list": mapping_list,
                "coa_list": coa_list
            }
        })

    except Exception as e:

        current_app.logger.exception(
            "Gagal mengambil detail mapping pemakaian obat ruangan."
        )

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()



# =====================================================
# API: SIMPAN MAPPING COA PEMAKAIAN OBAT RUANGAN
# SATU RECORD MAPPING: DEBIT + KREDIT
# TRANSAKSI PERSEDIAAN ID 3 = PEMAKAIAN
# =====================================================
@jurnal_rekening_bp.route(
    "/mapping-pemakaian-ruangan/simpan",
    methods=["POST"]
)
def simpan_mapping_pemakaian_ruangan():

    conn = None
    cur = None

    try:
        data = request.get_json(silent=True) or {}

        # =================================================
        # 1. AMBIL INPUT
        # =================================================
        jurnal_id = int(
            data.get("jurnal_rekening_trx_id") or 0
        )

        jurnal_jenis_id = int(
            data.get("jurnal_jenis_id") or 0
        )

        obat_kategori_id = int(
            data.get("obat_kategori_id") or 0
        )

        arah_debit = data.get("arah_debit") is True
        arah_kredit = data.get("arah_kredit") is True

        coa_debit_id = (
            int(data["jurnal_coa_debit_id"])
            if data.get("jurnal_coa_debit_id")
            else None
        )

        coa_kredit_id = (
            int(data["jurnal_coa_kredit_id"])
            if data.get("jurnal_coa_kredit_id")
            else None
        )

        transaksi_persediaan_id = 3

        # =================================================
        # 2. VALIDASI INPUT
        # =================================================
        if not all([
            jurnal_id,
            jurnal_jenis_id,
            obat_kategori_id
        ]):
            return jsonify({
                "success": False,
                "message": "Identitas jurnal dan kategori obat belum lengkap."
            }), 400

        if not arah_debit and not arah_kredit:
            return jsonify({
                "success": False,
                "message": "Tidak ada mapping Debit atau Kredit yang dipilih."
            }), 400

        if arah_debit and not coa_debit_id:
            return jsonify({
                "success": False,
                "message": "COA Debit belum dipilih."
            }), 400

        if arah_kredit and not coa_kredit_id:
            return jsonify({
                "success": False,
                "message": "COA Kredit belum dipilih."
            }), 400

        if not arah_debit and coa_debit_id:
            raise Exception(
                "COA Debit dikirim tanpa status mapping Debit."
            )

        if not arah_kredit and coa_kredit_id:
            raise Exception(
                "COA Kredit dikirim tanpa status mapping Kredit."
            )

        conn = get_db()
        cur = conn.cursor()

        # =================================================
        # 3. VALIDASI HEADER JURNAL
        # =================================================
        cur.execute("""
            SELECT
                h.jurnal_rekening_trx_id,
                h.status_jurnal,
                h.jurnal_jenis_id,
                opr.obat_pemakaian_ruangan_id,
                opr.ruangan_id
            FROM jurnal_rekening_trx h
            JOIN obat_pemakaian_ruangan_trx opr
                ON opr.obat_pemakaian_ruangan_id = h.source_id
            WHERE h.jurnal_rekening_trx_id = %s
              AND h.source_table = 'obat_pemakaian_ruangan_trx'
              AND h.jurnal_jenis_id = %s
            FOR UPDATE OF h
        """, (
            jurnal_id,
            jurnal_jenis_id
        ))

        jurnal = cur.fetchone()

        if not jurnal:
            raise Exception(
                "Jurnal tidak sesuai dengan transaksi pemakaian obat ruangan."
            )

        if jurnal[1] not in (
            "DRAFT_INCOMPLETE",
            "DRAFT_COMPLETE"
        ):
            raise Exception(
                "Jurnal tidak dapat dimapping karena statusnya bukan DRAFT."
            )

        pemakaian_id = jurnal[3]
        ruangan_id = jurnal[4]

        if not ruangan_id:
            raise Exception(
                "Ruangan pemakaian obat tidak ditemukan."
            )

        # =================================================
        # 4. VALIDASI KATEGORI
        # =================================================
        cur.execute("""
            SELECT
                COUNT(DISTINCT om.obat_kategori_id)
            FROM obat_pemakaian_ruangan_detail d
            JOIN obat_mst om
                ON om.obat_id = d.obat_id
            WHERE d.obat_pemakaian_ruangan_id = %s
        """, (pemakaian_id,))

        total_kategori = cur.fetchone()[0]

        if total_kategori != 1:
            raise Exception(
                "Transaksi pemakaian harus memiliki satu kategori obat "
                "untuk menggunakan mapping COA global."
            )

        cur.execute("""
            SELECT 1
            FROM obat_pemakaian_ruangan_detail d
            JOIN obat_mst om
                ON om.obat_id = d.obat_id
            WHERE d.obat_pemakaian_ruangan_id = %s
              AND om.obat_kategori_id = %s
            LIMIT 1
        """, (
            pemakaian_id,
            obat_kategori_id
        ))

        if not cur.fetchone():
            raise Exception(
                "Kategori obat tidak ditemukan pada transaksi pemakaian."
            )

        # =================================================
        # 5. VALIDASI COA LEVEL 5
        # =================================================
        coa_yang_dipilih = []

        if arah_debit:
            coa_yang_dipilih.append(coa_debit_id)

        if arah_kredit:
            coa_yang_dipilih.append(coa_kredit_id)

        if (
            arah_debit
            and arah_kredit
            and coa_debit_id == coa_kredit_id
        ):
            raise Exception(
                "COA Debit dan Kredit tidak boleh menggunakan akun yang sama."
            )

        for coa_id in coa_yang_dipilih:

            cur.execute("""
                SELECT
                    jurnal_coa_id,
                    level
                FROM jurnal_coa_mst
                WHERE jurnal_coa_id = %s
                  AND status = TRUE
                FOR SHARE
            """, (coa_id,))

            coa = cur.fetchone()

            if not coa:
                raise Exception(
                    f"COA {coa_id} tidak ditemukan atau tidak aktif."
                )

            if coa[1] != 5:
                raise Exception(
                    f"COA {coa_id} bukan akun transaksi Level 5."
                )

        # =================================================
        # 6. CARI SATU RECORD MAPPING
        # =================================================
        cur.execute("""
            SELECT
                jurnal_persediaan_map_id,
                jurnal_coa_debit_id,
                jurnal_coa_kredit_id
            FROM jurnal_persediaan_map
            WHERE transaksi_persediaan_id = %s
              AND jurnal_jenis_id = %s
              AND obat_kategori_id = %s
              AND ruangan_id = %s
            ORDER BY jurnal_persediaan_map_id DESC
            LIMIT 1
            FOR UPDATE
        """, (
            transaksi_persediaan_id,
            jurnal_jenis_id,
            obat_kategori_id,
            ruangan_id
        ))

        mapping_lama = cur.fetchone()

        # =================================================
        # 7. SIMPAN / LENGKAPI SATU RECORD MAPPING
        # =================================================
        if mapping_lama:

            mapping_id = mapping_lama[0]

            debit_lama = mapping_lama[1]
            kredit_lama = mapping_lama[2]

            # ---------------------------------------------
            # Lindungi COA Debit
            # ---------------------------------------------
            if arah_debit and debit_lama:

                if int(debit_lama) != coa_debit_id:
                    raise Exception(
                        f"COA Debit sudah memiliki mapping "
                        f"{debit_lama} dan tidak boleh ditimpa."
                    )

            # ---------------------------------------------
            # Lindungi COA Kredit
            # ---------------------------------------------
            if arah_kredit and kredit_lama:

                if int(kredit_lama) != coa_kredit_id:
                    raise Exception(
                        f"COA Kredit sudah memiliki mapping "
                        f"{kredit_lama} dan tidak boleh ditimpa."
                    )

            # ---------------------------------------------
            # Lengkapi kolom yang masih kosong
            # ---------------------------------------------
            cur.execute("""
                UPDATE jurnal_persediaan_map
                SET
                    jurnal_coa_debit_id =
                        COALESCE(
                            jurnal_coa_debit_id,
                            %s
                        ),

                    jurnal_coa_kredit_id =
                        COALESCE(
                            jurnal_coa_kredit_id,
                            %s
                        ),

                    status = TRUE

                WHERE jurnal_persediaan_map_id = %s
            """, (
                coa_debit_id if arah_debit else None,
                coa_kredit_id if arah_kredit else None,
                mapping_id
            ))

        else:

            # ---------------------------------------------
            # INSERT SATU RECORD:
            # DEBIT DAN KREDIT DALAM SATU BARIS
            # ---------------------------------------------
            cur.execute("""
                INSERT INTO jurnal_persediaan_map (
                    obat_kategori_id,
                    ruangan_id,
                    jurnal_jenis_id,
                    jurnal_coa_debit_id,
                    jurnal_coa_kredit_id,
                    status,
                    transaksi_persediaan_id
                )
                VALUES (
                    %s, %s, %s, %s, %s, TRUE, %s
                )
                RETURNING jurnal_persediaan_map_id
            """, (
                obat_kategori_id,
                ruangan_id,
                jurnal_jenis_id,
                coa_debit_id if arah_debit else None,
                coa_kredit_id if arah_kredit else None,
                transaksi_persediaan_id
            ))

            mapping_id = cur.fetchone()[0]

        # =================================================
        # 8. AMBIL JURNAL YANG BISA DIPROPAGASIKAN
        # =================================================
        cur.execute("""
            SELECT
                h.jurnal_rekening_trx_id
            FROM jurnal_rekening_trx h
            JOIN obat_pemakaian_ruangan_trx opr
                ON opr.obat_pemakaian_ruangan_id = h.source_id

            WHERE h.source_table =
                  'obat_pemakaian_ruangan_trx'

              AND h.jurnal_jenis_id = %s

              AND h.status_jurnal IN (
                  'DRAFT_INCOMPLETE',
                  'DRAFT_COMPLETE'
              )

              AND opr.ruangan_id = %s

              AND (
                  SELECT COUNT(DISTINCT om.obat_kategori_id)
                  FROM obat_pemakaian_ruangan_detail d
                  JOIN obat_mst om
                      ON om.obat_id = d.obat_id
                  WHERE d.obat_pemakaian_ruangan_id =
                        opr.obat_pemakaian_ruangan_id
              ) = 1

              AND EXISTS (
                  SELECT 1
                  FROM obat_pemakaian_ruangan_detail d
                  JOIN obat_mst om
                      ON om.obat_id = d.obat_id
                  WHERE d.obat_pemakaian_ruangan_id =
                        opr.obat_pemakaian_ruangan_id
                    AND om.obat_kategori_id = %s
              )

              AND (
                  (
                      %s = TRUE
                      AND EXISTS (
                          SELECT 1
                          FROM jurnal_rekening_detail jd
                          WHERE jd.jurnal_rekening_trx_id =
                                h.jurnal_rekening_trx_id
                            AND jd.debit > 0
                            AND jd.jurnal_coa_id IS NULL
                      )
                  )

                  OR

                  (
                      %s = TRUE
                      AND EXISTS (
                          SELECT 1
                          FROM jurnal_rekening_detail jd
                          WHERE jd.jurnal_rekening_trx_id =
                                h.jurnal_rekening_trx_id
                            AND jd.kredit > 0
                            AND jd.jurnal_coa_id IS NULL
                      )
                  )
              )

            ORDER BY h.jurnal_rekening_trx_id
            FOR UPDATE OF h
        """, (
            jurnal_jenis_id,
            ruangan_id,
            obat_kategori_id,
            arah_debit,
            arah_kredit
        ))

        daftar_jurnal = cur.fetchall()

        if not daftar_jurnal:
            raise Exception(
                "Tidak ditemukan detail jurnal yang masih membutuhkan "
                "mapping COA."
            )

        # =================================================
        # 9. UPDATE DETAIL JURNAL
        # =================================================
        jumlah_debit = 0
        jumlah_kredit = 0

        jumlah_complete = 0
        jumlah_belum_lengkap = 0

        for item in daftar_jurnal:

            id_jurnal = item[0]

            # ---------------------------------------------
            # UPDATE DEBIT
            # ---------------------------------------------
            if arah_debit:

                cur.execute("""
                    UPDATE jurnal_rekening_detail
                    SET jurnal_coa_id = %s
                    WHERE jurnal_rekening_trx_id = %s
                      AND jurnal_coa_id IS NULL
                      AND debit > 0
                """, (
                    coa_debit_id,
                    id_jurnal
                ))

                jumlah_debit += cur.rowcount

            # ---------------------------------------------
            # UPDATE KREDIT
            # ---------------------------------------------
            if arah_kredit:

                cur.execute("""
                    UPDATE jurnal_rekening_detail
                    SET jurnal_coa_id = %s
                    WHERE jurnal_rekening_trx_id = %s
                      AND jurnal_coa_id IS NULL
                      AND kredit > 0
                """, (
                    coa_kredit_id,
                    id_jurnal
                ))

                jumlah_kredit += cur.rowcount

            # ---------------------------------------------
            # HITUNG ULANG STATUS
            # ---------------------------------------------
            cur.execute("""
                SELECT
                    COUNT(*),
                    COUNT(*) FILTER (
                        WHERE jurnal_coa_id IS NULL
                    ),
                    COALESCE(SUM(debit), 0),
                    COALESCE(SUM(kredit), 0)
                FROM jurnal_rekening_detail
                WHERE jurnal_rekening_trx_id = %s
            """, (id_jurnal,))

            hasil = cur.fetchone()

            total_detail = hasil[0]
            coa_kosong = hasil[1]
            total_debit = hasil[2]
            total_kredit = hasil[3]

            if (
                total_detail >= 2
                and coa_kosong == 0
                and total_debit == total_kredit
            ):
                status_baru = "DRAFT_COMPLETE"
                jumlah_complete += 1

            else:
                status_baru = "DRAFT_INCOMPLETE"
                jumlah_belum_lengkap += 1

            cur.execute("""
                UPDATE jurnal_rekening_trx
                SET
                    status_jurnal = %s,
                    error_message = NULL,
                    updated_at = NOW()
                WHERE jurnal_rekening_trx_id = %s
                  AND status_jurnal IN (
                      'DRAFT_INCOMPLETE',
                      'DRAFT_COMPLETE'
                  )
            """, (
                status_baru,
                id_jurnal
            ))

        # =================================================
        # 10. COMMIT
        # =================================================
        conn.commit()

        return jsonify({
            "success": True,

            "message": (
                "Mapping COA pemakaian obat ruangan berhasil disimpan."
            ),

            "mapping_id": mapping_id,

            "transaksi_persediaan_id":
                transaksi_persediaan_id,

            "ruangan_id": ruangan_id,
            "obat_kategori_id": obat_kategori_id,

            "jurnal_coa_debit_id":
                coa_debit_id if arah_debit else debit_lama if mapping_lama else None,

            "jurnal_coa_kredit_id":
                coa_kredit_id if arah_kredit else kredit_lama if mapping_lama else None,

            "jumlah_detail_debit_diperbarui": jumlah_debit,
            "jumlah_detail_kredit_diperbarui": jumlah_kredit,

            "total_jurnal": len(daftar_jurnal),

            "jumlah_draft_complete": jumlah_complete,
            "jumlah_belum_lengkap": jumlah_belum_lengkap

        }), 200

    except Exception as e:

        if conn:
            conn.rollback()

        current_app.logger.exception(
            "Gagal menyimpan mapping pemakaian obat ruangan."
        )

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()
