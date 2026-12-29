from flask import Blueprint, request, jsonify, session
from extensions.db import get_db

eresep_save_api = Blueprint(
    "eresep_save_api",
    __name__,
    url_prefix="/api/apotek/eresep"
)



@eresep_save_api.route("/simpan", methods=["POST"])
def simpan_penjualan_eresep():

    if "users_id" not in session:
        return jsonify(success=False, message="Session habis"), 401

    payload = request.json or {}
    header = payload.get("header")
    items  = payload.get("items", [])

    if not header or not items:
        return jsonify(success=False, message="Data tidak lengkap"), 400

    db = get_db()
    cur = db.cursor()

    try:
        # ================================
        # GENERATE NO PENJUALAN
        # ================================
        cur.execute("SELECT generate_no_penjualan()")
        no_penjualan = cur.fetchone()[0]

        # ================================
        # INSERT HEADER
        # ================================
        cur.execute("""
            INSERT INTO obat_penjualan_trx (
                eresep_id,
                ruangan_farmasi_id,
                no_penjualan,
                tanggal_penjualan,
                pasien_id,
                dokter_id,
                users_id,
                total_subtotal,
                total_diskon,
                total_ppn,
                total_embalase,
                total_tuslah,
                grand_total,
                keterangan
            )
            VALUES (
                %s,%s,%s,%s,%s,%s,%s,
                %s,%s,%s,%s,%s,%s,%s
            )
            RETURNING obat_penjualan_id
        """, (
            header["eresep_id"],
            header["ruangan_farmasi_id"],
            no_penjualan,
            header["tanggal_penjualan"],
            header["pasien_id"],
            header["dokter_id"],
            session["users_id"],

            header["total_subtotal"],
            header["total_diskon"],
            header["total_ppn"],
            header["total_embalase"],
            header["total_tuslah"],
            header["grand_total"],

            header.get("keterangan")
        ))

        obat_penjualan_id = cur.fetchone()[0]

        # ================================
        # IMPORT JURNAL
        # ================================
        from routes.api.akuntansi.jurnal_persediaan import (
            create_jurnal_persediaan_penjualan_internal
        )

        from routes.api.akuntansi.jurnal_piutang import (
            create_jurnal_piutang_obat_internal
        )

        # ================================
        # INSERT DETAIL
        # + JURNAL PERSEDIAAN FIFO
        # ================================
        for row in items:

            cur.execute("""
                INSERT INTO obat_penjualan_detail (
                    obat_penjualan_id,
                    eresep_detail_id,
                    obat_id,

                    qty_resep,
                    qty_dilayani,
                    hpp_avg,
                    harga_jual,

                    diskon_persen,
                    diskon_rp,
                    ppn_persen,
                    ppn_rp,
                    subtotal,
                    signa,

                    is_racikan,
                    racikan_group_id,
                    nama_racikan,
                    kekuatan_total,
                    satuan_kekuatan,
                    qty_diminta_racikan
                )
                VALUES (
                    %s,%s,%s,%s,%s,%s,%s,
                    %s,%s,%s,%s,%s,%s,
                    %s,%s,%s,%s,%s,%s
                )
                RETURNING obat_penjualan_detail_id
            """, (
                obat_penjualan_id,
                row.get("eresep_detail_id"),
                row.get("obat_id"),

                row.get("qty_resep"),
                row.get("qty_dilayani"),
                row.get("harga_satuan"),
                row.get("harga_jual"),

                row.get("diskon_persen"),
                row.get("diskon_rp"),
                row.get("ppn_persen"),
                row.get("ppn_rp"),
                row.get("subtotal"),
                row.get("signa"),

                row.get("is_racikan", False),
                row.get("racikan_group_id"),
                row.get("nama_racikan"),
                row.get("kekuatan_total"),
                row.get("satuan_kekuatan"),
                row.get("qty_diminta_racikan")
            ))

            obat_penjualan_detail_id = cur.fetchone()[0]

            # ================================
            # CREATE JURNAL PERSEDIAAN
            # HPP AKTUAL FIFO
            # ================================
            create_jurnal_persediaan_penjualan_internal(
                obat_penjualan_detail_id=obat_penjualan_detail_id,
                created_by=session["users_id"],
                conn=db,
                cur=cur
            )

        # ================================
        # CREATE JURNAL PIUTANG OBAT
        # SATU KALI PER TRANSAKSI
        # TERMASUK PPN, TUSLAH, EMBALASE
        # ================================
        create_jurnal_piutang_obat_internal(
            obat_penjualan_id=obat_penjualan_id,
            created_by=session["users_id"],
            conn=db,
            cur=cur
        )

        # ================================
        # UPDATE STATUS E-RESEP
        # ================================
        cur.execute("""
            UPDATE eresep_trx
            SET status_antrian = 'SEDANG DI KERJAKAN',
                obat_penjualan_id = %s
            WHERE eresep_id = %s
        """, (obat_penjualan_id, header["eresep_id"]))

        # ================================
        # RESPONSE TIME
        # TASK 7 = VERIFIKASI RESEP
        # HANYA INSTALASI_ID = 1
        # ================================
        cur.execute("""
            SELECT
                e.kunjungan_id,
                e.pasien_id,
                r.instalasi_id
            FROM eresep_trx e
            JOIN ruangan_mst r
                ON r.ruangan_id = e.ruangan_asal_id
            WHERE e.eresep_id = %s
        """, (header["eresep_id"],))

        rt_row = cur.fetchone()

        if rt_row:

            kunjungan_id_rt = rt_row[0]
            pasien_id_rt = rt_row[1]
            instalasi_id = rt_row[2]

            if instalasi_id == 1:

                cur.execute("""
                    SELECT 1
                    FROM response_time_trx
                    WHERE kunjungan_id = %s
                      AND task_id = 7
                    LIMIT 1
                """, (kunjungan_id_rt,))

                if not cur.fetchone():

                    cur.execute("""
                        INSERT INTO response_time_trx (
                            kunjungan_id,
                            pasien_id,
                            task_id,
                            task_name,
                            waktu,
                            created_at
                        )
                        VALUES (
                            %s,
                            %s,
                            7,
                            'VERIFIKASI RESEP',
                            NOW(),
                            NOW()
                        )
                    """, (
                        kunjungan_id_rt,
                        pasien_id_rt
                    ))

        # ================================
        # COMMIT DULU (WAJIB)
        # ================================
        db.commit()

        # ================================
        # KIRIM KE SATUSEHAT
        # ================================
        try:
            from routes.api.satu_sehat.medicationdispense_satusehat import send_medication_dispense

            ok, result = send_medication_dispense(obat_penjualan_id)

            cur2 = db.cursor()

            if ok:
                cur2.execute("""
                    UPDATE obat_penjualan_trx
                    SET satusehat_status = 'SUCCESS'
                    WHERE obat_penjualan_id = %s
                """, (obat_penjualan_id,))
            else:
                cur2.execute("""
                    UPDATE obat_penjualan_trx
                    SET satusehat_status = 'FAILED'
                    WHERE obat_penjualan_id = %s
                """, (obat_penjualan_id,))

            db.commit()
            cur2.close()

        except Exception as e:
            print("ERROR KIRIM SATUSEHAT:", e)

            cur2 = db.cursor()
            cur2.execute("""
                UPDATE obat_penjualan_trx
                SET satusehat_status = 'FAILED'
                WHERE obat_penjualan_id = %s
            """, (obat_penjualan_id,))
            db.commit()
            cur2.close()

        # ================================
        # RESPONSE (TETAP SUKSES)
        # ================================
        return jsonify(
            success=True,
            message="Penjualan resep berhasil disimpan",
            obat_penjualan_id=obat_penjualan_id,
            no_penjualan=no_penjualan
        )

    except Exception as e:
        db.rollback()
        print("ERROR SIMPAN ERESEP:", e)
        return jsonify(success=False, message=str(e)), 500

    finally:
        cur.close()



@eresep_save_api.route("/hapus/<int:obat_penjualan_id>", methods=["DELETE"])
def hapus_penjualan(obat_penjualan_id):

    db = get_db()
    cur = db.cursor()

    try:

        # =========================
        # CEK HEADER PENJUALAN
        # =========================
        cur.execute("""
            SELECT pembayaran_kunjungan_id, eresep_id
            FROM obat_penjualan_trx
            WHERE obat_penjualan_id = %s
        """, (obat_penjualan_id,))

        row = cur.fetchone()

        if not row:
            return jsonify(
                success=False,
                message="Data penjualan tidak ditemukan"
            )

        pembayaran_id, eresep_id = row

        # =========================
        # CEK SUDAH DIBAYAR / BELUM
        # =========================
        if pembayaran_id is not None:
            return jsonify(
                success=False,
                message="Data tidak bisa dihapus karena sudah dilakukan pembayaran oleh kasir"
            )

        # =========================
        # HAPUS DETAIL PENJUALAN
        # (Trigger FIFO rollback jalan di sini)
        # =========================
        cur.execute("""
            DELETE FROM obat_penjualan_detail
            WHERE obat_penjualan_id = %s
        """, (obat_penjualan_id,))


        # =========================
        # KEMBALIKAN STATUS ERESEP
        # (HARUS SEBELUM DELETE HEADER)
        # =========================
        if eresep_id:
            cur.execute("""
                UPDATE eresep_trx
                SET status_antrian = 'ANTRIAN',
                    obat_penjualan_id = NULL
                WHERE eresep_id = %s
            """, (eresep_id,))


        # =========================
        # HAPUS HEADER PENJUALAN
        # =========================
        cur.execute("""
            DELETE FROM obat_penjualan_trx
            WHERE obat_penjualan_id = %s
        """, (obat_penjualan_id,))


        # =========================
        # COMMIT
        # =========================
        db.commit()

        return jsonify(
            success=True,
            message="Penjualan berhasil dihapus dan stok telah dikembalikan"
        )

    except Exception as e:
        db.rollback()
        return jsonify(
            success=False,
            message=str(e)
        )

    finally:
        cur.close()


@eresep_save_api.route("/batal/<int:eresep_id>", methods=["POST"])
def batal_resep(eresep_id):

    db = get_db()
    cur = db.cursor()

    try:

        cur.execute("""
            SELECT obat_penjualan_id
            FROM eresep_trx
            WHERE eresep_id = %s
        """, (eresep_id,))

        row = cur.fetchone()

        if not row:
            return jsonify(success=False, message="Resep tidak ditemukan")

        obat_penjualan_id = row[0]

        # jika sudah ada penjualan → tidak boleh batal resep
        if obat_penjualan_id:
            return jsonify(
                success=False,
                message="Resep sudah diproses menjadi penjualan"
            )

        cur.execute("""
            UPDATE eresep_trx
            SET status_antrian = 'BATAL'
            WHERE eresep_id = %s
        """, (eresep_id,))

        db.commit()

        return jsonify(success=True, message="Resep berhasil dibatalkan")

    except Exception as e:
        db.rollback()
        return jsonify(success=False, message=str(e))

    finally:
        cur.close()