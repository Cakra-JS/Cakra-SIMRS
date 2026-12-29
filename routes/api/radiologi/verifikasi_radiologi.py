
from flask import Blueprint, jsonify, request, session
from extensions.db import get_db
from datetime import datetime
import os
import json
import uuid

from flask import current_app
from werkzeug.utils import secure_filename


radiologi_verifikasi_api = Blueprint(
    "radiologi_verifikasi_api",
    __name__,
    url_prefix="/api/radiologi/verifikasi"
)

# ==========================================================
# HELPER: GENERATE JURNAL PIUTANG DARI KUNJUNGAN DETAIL
# Menggunakan cursor transaksi pemanggil (tanpa commit sendiri)
# ==========================================================
def buat_jurnal_piutang_radiologi(
    cur,
    kunjungan_detail_id,
    created_by
):
    # 1. Ambil jenis jurnal PIUTANG
    cur.execute("""
        SELECT jurnal_jenis_id
        FROM jurnal_jenis_mst
        WHERE jurnal_jenis_kode = 'PIUTANG'
        LIMIT 1
    """)

    jenis = cur.fetchone()

    if not jenis:
        raise Exception("Jurnal jenis PIUTANG tidak ditemukan")

    jurnal_jenis_id = jenis[0]

    # 2. Buat header jurnal dan cegah jurnal ganda
    cur.execute("""
        INSERT INTO jurnal_rekening_trx (
            jurnal_jenis_id,
            source_table,
            source_id,
            tanggal_jurnal,
            status_jurnal,
            created_by
        )
        SELECT
            %s,
            'kunjungan_detail',
            kd.kunjungan_detail_id,
            kd.tanggal_tindakan,
            'DRAFT_INCOMPLETE',
            %s
        FROM kunjungan_detail kd
        WHERE kd.kunjungan_detail_id = %s

        ON CONFLICT (
            jurnal_jenis_id,
            source_table,
            source_id
        )
        DO NOTHING

        RETURNING jurnal_rekening_trx_id
    """, (
        jurnal_jenis_id,
        created_by,
        kunjungan_detail_id
    ))

    inserted = cur.fetchone()

    # 3. Jika jurnal sudah ada, jangan membuat detail ulang
    if not inserted:
        cur.execute("""
            SELECT
                jurnal_rekening_trx_id,
                status_jurnal
            FROM jurnal_rekening_trx
            WHERE jurnal_jenis_id = %s
              AND source_table = 'kunjungan_detail'
              AND source_id = %s
        """, (
            jurnal_jenis_id,
            kunjungan_detail_id
        ))

        existing = cur.fetchone()

        if not existing:
            raise Exception(
                "Gagal mengambil jurnal PIUTANG yang sudah ada"
            )

        return {
            "jurnal_rekening_trx_id": existing[0],
            "status_jurnal": existing[1],
            "already_exists": True
        }

    jurnal_trx_id = inserted[0]

    # 4. Ambil transaksi sumber.
    # ruangan_id diambil dari kunjungan_detail yang benar-benar disimpan.
    cur.execute("""
        SELECT
            kd.tindakan_id,
            kd.ruangan_id,
            COALESCE(
                kd.subtotal,
                (kd.jumlah * kd.harga),
                0
            ) AS subtotal
        FROM kunjungan_detail kd
        WHERE kd.kunjungan_detail_id = %s
    """, (kunjungan_detail_id,))

    detail = cur.fetchone()

    if not detail:
        raise Exception(
            "Data kunjungan_detail tidak ditemukan untuk jurnal"
        )

    tindakan_id, ruangan_id, subtotal = detail

    # 5. Cari mapping COA berdasarkan tindakan dan ruangan
    cur.execute("""
        SELECT
            jtrm.jurnal_coa_debit_id,
            jtrm.jurnal_coa_kredit_id
        FROM tindakan_ruangan_map trm
        JOIN jurnal_tindakan_ruangan_map jtrm
            ON jtrm.tindakan_ruangan_map_id =
               trm.tindakan_ruangan_map_id
        JOIN jurnal_jenis_mst jj
            ON jj.jurnal_jenis_id = jtrm.jurnal_jenis_id
        WHERE trm.tindakan_id = %s
          AND trm.ruangan_id = %s
          AND trm.status = TRUE
          AND jtrm.status = TRUE
          AND jj.jurnal_jenis_kode = 'PIUTANG'
        LIMIT 1
    """, (
        tindakan_id,
        ruangan_id
    ))

    mapping = cur.fetchone()

    if mapping:
        coa_debit_id = mapping[0]
        coa_kredit_id = mapping[1]
        status = "DRAFT_COMPLETE"
        error_message = None
    else:
        coa_debit_id = None
        coa_kredit_id = None
        status = "DRAFT_INCOMPLETE"
        error_message = "MAPPING_TINDAKAN_RUANGAN_NOT_FOUND"

    # 6. Insert DEBIT
    cur.execute("""
        INSERT INTO jurnal_rekening_detail (
            jurnal_rekening_trx_id,
            jurnal_coa_id,
            debit,
            kredit,
            urutan,
            created_by
        )
        VALUES (%s, %s, %s, 0, 1, %s)
    """, (
        jurnal_trx_id,
        coa_debit_id,
        subtotal,
        created_by
    ))

    # 7. Insert KREDIT
    cur.execute("""
        INSERT INTO jurnal_rekening_detail (
            jurnal_rekening_trx_id,
            jurnal_coa_id,
            debit,
            kredit,
            urutan,
            created_by
        )
        VALUES (%s, %s, 0, %s, 2, %s)
    """, (
        jurnal_trx_id,
        coa_kredit_id,
        subtotal,
        created_by
    ))

    # 8. Update status jurnal
    cur.execute("""
        UPDATE jurnal_rekening_trx
        SET
            status_jurnal = %s,
            error_message = %s,
            updated_at = NOW()
        WHERE jurnal_rekening_trx_id = %s
    """, (
        status,
        error_message,
        jurnal_trx_id
    ))

    return {
        "jurnal_rekening_trx_id": jurnal_trx_id,
        "status_jurnal": status,
        "already_exists": False
    }


# ==========================================================
# SIMPAN VERIFIKASI ORDER RADIOLOGI
# ==========================================================


# ==========================================================
# SIMPAN VERIFIKASI ORDER RADIOLOGI
# ==========================================================

@radiologi_verifikasi_api.route("/simpan", methods=["POST"])
def simpan_verifikasi_radiologi():

    from decimal import Decimal, InvalidOperation

    # ======================================================
    # 1. VALIDASI SESSION
    # ======================================================
    if "users_id" not in session:
        return jsonify({
            "success": False,
            "message": "Session tidak valid"
        }), 401

    user_id = session["users_id"]

    # ======================================================
    # 2. AMBIL PAYLOAD
    # ======================================================
    data = request.get_json(silent=True) or {}

    radiologi_order_id = data.get("radiologi_order_id")
    dokter_radiologi_id = data.get("dokter_radiologi_id")
    items = data.get("items") or []

    if not radiologi_order_id or not dokter_radiologi_id:
        return jsonify({
            "success": False,
            "message": "Order dan dokter Radiologi wajib diisi"
        }), 400

    if not isinstance(items, list) or not items:
        return jsonify({
            "success": False,
            "message": "Pilih minimal satu pemeriksaan Radiologi"
        }), 400

    def angka(value, default="0"):
        try:
            if value is None or value == "":
                return Decimal(default)
            return Decimal(str(value))
        except (InvalidOperation, ValueError, TypeError):
            raise Exception(f"Nilai angka tidak valid: {value}")

    db = get_db()
    cur = db.cursor()

    try:
        db.autocommit = False

        # ==================================================
        # 3. LOCK ORDER RADIOLOGI
        # ==================================================
        cur.execute("""
            SELECT
                radiologi_order_id,
                kunjungan_id,
                kunjungan_inap_id,
                pasien_id,
                dokter_id,
                users_id,
                ruangan_tujuan_id,
                status_antrian
            FROM radiologi_order_trx
            WHERE radiologi_order_id = %s
            FOR UPDATE
        """, (radiologi_order_id,))

        order = cur.fetchone()

        if not order:
            raise Exception("Order Radiologi tidak ditemukan")

        (
            order_id,
            kunjungan_id,
            kunjungan_inap_id,
            pasien_id,
            dokter_pengirim_id,
            order_users_id,
            ruangan_tujuan_id,
            status_antrian
        ) = order

        if status_antrian == "VERIFIED":
            raise Exception("Order Radiologi sudah diverifikasi")

        # ==================================================
        # 4. VALIDASI DOKTER RADIOLOGI
        # ==================================================
        cur.execute("""
            SELECT dokter_id
            FROM dokter_mst
            WHERE dokter_id = %s
        """, (dokter_radiologi_id,))

        if not cur.fetchone():
            raise Exception("Dokter Radiologi tidak ditemukan")

        # ==================================================
        # 5. DATA RUANGAN TUJUAN
        # ==================================================
        cur.execute("""
            SELECT
                ruangan_id,
                instalasi_id
            FROM ruangan_mst
            WHERE ruangan_id = %s
        """, (ruangan_tujuan_id,))

        ruangan = cur.fetchone()

        if not ruangan:
            raise Exception("Ruangan tujuan Radiologi tidak ditemukan")

        RUANGAN_ID = ruangan[0]
        INSTALASI_ID = ruangan[1]

        # Kelas pelayanan sementara
        KELAS_PELAYANAN_ID = 7

        # ==================================================
        # 6. DATA KUNJUNGAN
        # ==================================================
        if kunjungan_inap_id:

            cur.execute("""
                SELECT
                    cara_bayar_id,
                    penjamin_id
                FROM kunjungan_inap_trx
                WHERE kunjungan_inap_id = %s
            """, (kunjungan_inap_id,))

        else:

            if not kunjungan_id:
                raise Exception("ID kunjungan tidak ditemukan")

            cur.execute("""
                SELECT
                    cara_bayar_id,
                    penjamin_id
                FROM kunjungan_trx
                WHERE kunjungan_id = %s
            """, (kunjungan_id,))

        kunjungan = cur.fetchone()

        if not kunjungan:
            raise Exception("Data kunjungan tidak ditemukan")

        CARA_BAYAR_ID = kunjungan[0]
        PENJAMIN_ID = kunjungan[1]

        # ==================================================
        # 7. VALIDASI ITEM FRONTEND
        # ==================================================
        for item in items:

            if not item.get("tindakan_id"):
                raise Exception(
                    "Ada pemeriksaan yang tidak memiliki tindakan"
                )

            if not item.get("tarif_tindakan_id"):
                raise Exception(
                    "Tarif tindakan Radiologi tidak ditemukan"
                )

            if not item.get("radiologi_tindakan_id"):
                raise Exception(
                    "ID master tindakan Radiologi tidak ditemukan"
                )

        # ==================================================
        # 8. HEADER KUNJUNGAN RADIOLOGI
        # SATU HEADER UNTUK SATU ORDER
        # ==================================================
        cur.execute("""
            SELECT radiologi_kunjungan_id
            FROM radiologi_kunjungan_trx
            WHERE radiologi_order_id = %s
            FOR UPDATE
        """, (radiologi_order_id,))

        header = cur.fetchone()

        if header:

            radiologi_kunjungan_id = header[0]

            # Cegah detail verifikasi terduplikasi
            cur.execute("""
                SELECT COUNT(*)
                FROM radiologi_kunjungan_detail
                WHERE radiologi_kunjungan_id = %s
            """, (radiologi_kunjungan_id,))

            jumlah_detail_lama = cur.fetchone()[0]

            if jumlah_detail_lama > 0:
                raise Exception(
                    "Header verifikasi sudah memiliki detail. "
                    "Periksa data verifikasi sebelumnya sebelum "
                    "melakukan penyimpanan ulang."
                )

            cur.execute("""
                UPDATE radiologi_kunjungan_trx
                SET
                    dokter_radiologi_id = %s,
                    users_id = %s
                WHERE radiologi_kunjungan_id = %s
            """, (
                dokter_radiologi_id,
                user_id,
                radiologi_kunjungan_id
            ))

        else:

            cur.execute("""
                INSERT INTO radiologi_kunjungan_trx
                (
                    radiologi_order_id,
                    dokter_radiologi_id,
                    users_id,
                    created_at
                )
                VALUES (%s, %s, %s, NOW())
                RETURNING radiologi_kunjungan_id
            """, (
                radiologi_order_id,
                dokter_radiologi_id,
                user_id
            ))

            radiologi_kunjungan_id = cur.fetchone()[0]

        # ==================================================
        # 8A. INSERT HEADER HASIL RADIOLOGI
        # SATU HEADER UNTUK SATU VERIFIKASI
        # ==================================================
        cur.execute("""
            SELECT radiologi_hasil_id
            FROM radiologi_hasil_trx
            WHERE radiologi_kunjungan_id = %s
            FOR UPDATE
        """, (radiologi_kunjungan_id,))

        hasil_header = cur.fetchone()

        if hasil_header:

            radiologi_hasil_id = hasil_header[0]

        else:

            cur.execute("""
                INSERT INTO radiologi_hasil_trx
                (
                    radiologi_kunjungan_id,
                    users_id,
                    tanggal_hasil,
                    created_at,
                    updated_at
                )
                VALUES (%s, %s, NOW(), NOW(), NOW())
                RETURNING radiologi_hasil_id
            """, (
                radiologi_kunjungan_id,
                user_id
            ))

            radiologi_hasil_id = cur.fetchone()[0]

        total_detail = 0
        total_komponen = 0
        total_hasil_detail = 0

        # ==================================================
        # 9. PROSES ITEM TERPILIH DARI FRONTEND
        # ==================================================
        for item in items:

            # ID detail order hanya sebagai referensi.
            # Tidak ada penulisan ke tabel order detail.
            radiologi_order_detail_id = (
                item.get("radiologi_order_detail_id") or None
            )

            tindakan_id = item.get("tindakan_id")
            radiologi_tindakan_id = item.get(
                "radiologi_tindakan_id"
            )
            tarif_tindakan_id = item.get("tarif_tindakan_id")

            qty = angka(item.get("qty"), "1")
            harga = angka(item.get("harga"))
            subtotal = angka(item.get("subtotal"))

            komponen_list = item.get("komponen") or []

            if qty <= 0:
                raise Exception(
                    f"Jumlah pemeriksaan tidak valid: {tindakan_id}"
                )

            if subtotal <= 0 and harga > 0:
                subtotal = harga * qty

            # ==============================================
            # 9A. INSERT RADIOLOGI KUNJUNGAN DETAIL
            # ==============================================
            cur.execute("""
                INSERT INTO radiologi_kunjungan_detail
                (
                    radiologi_kunjungan_id,
                    radiologi_order_detail_id,
                    tindakan_id,
                    created_at
                )
                VALUES (%s, %s, %s, NOW())
                RETURNING radiologi_kunjungan_detail_id
            """, (
                radiologi_kunjungan_id,
                radiologi_order_detail_id,
                tindakan_id
            ))

            radiologi_kunjungan_detail_id = cur.fetchone()[0]

            # ==============================================
            # 9A-1. AMBIL TEMPLATE MASTER RADIOLOGI
            # ==============================================
            cur.execute("""
                SELECT
                    radiologi_tindakan_template_hasil,
                    radiologi_tindakan_template_kesimpulan,
                    radiologi_tindakan_template_keterangan
                FROM radiologi_tindakan_mst
                WHERE radiologi_tindakan_id = %s
            """, (radiologi_tindakan_id,))

            template = cur.fetchone()

            if not template:
                raise Exception(
                    f"Master tindakan Radiologi tidak ditemukan: "
                    f"{radiologi_tindakan_id}"
                )

            template_hasil = template[0]
            template_kesimpulan = template[1]
            template_keterangan = template[2]

            # ==============================================
            # 9A-2. INSERT DETAIL HASIL RADIOLOGI
            # ==============================================
            cur.execute("""
                INSERT INTO radiologi_hasil_detail
                (
                    radiologi_hasil_id,
                    radiologi_kunjungan_detail_id,
                    tindakan_id,
                    hasil,
                    kesimpulan,
                    keterangan,
                    created_at,
                    updated_at
                )
                VALUES (%s, %s, %s, %s, %s, %s, NOW(), NOW())
                RETURNING radiologi_hasil_detail_id
            """, (
                radiologi_hasil_id,
                radiologi_kunjungan_detail_id,
                tindakan_id,
                template_hasil,
                template_kesimpulan,
                template_keterangan
            ))

            radiologi_hasil_detail_id = cur.fetchone()[0]
            total_hasil_detail += 1

            # ==============================================
            # 9B. INSERT KUNJUNGAN DETAIL
            # ==============================================
            cur.execute("""
                INSERT INTO kunjungan_detail
                (
                    kunjungan_id,
                    kunjungan_inap_id,
                    ruangan_id,
                    instalasi_id,
                    tindakan_id,
                    dokter_id,
                    users_id,
                    cara_bayar_id,
                    penjamin_id,
                    kelas_pelayanan_id,
                    tanggal_tindakan,
                    jumlah,
                    harga,
                    subtotal,
                    radiologi_kunjungan_detail_id,
                    created_at
                )
                VALUES
                (
                    %s, %s, %s, %s, %s, %s, %s,
                    %s, %s, %s, NOW(), %s, %s, %s, %s, NOW()
                )
                RETURNING kunjungan_detail_id
            """, (
                kunjungan_id,
                kunjungan_inap_id,
                RUANGAN_ID,
                INSTALASI_ID,
                tindakan_id,
                dokter_radiologi_id,
                order_users_id,
                CARA_BAYAR_ID,
                PENJAMIN_ID,
                KELAS_PELAYANAN_ID,
                qty,
                harga,
                subtotal,
                radiologi_kunjungan_detail_id
            ))

            kunjungan_detail_id = cur.fetchone()[0]

            # ==============================================
            # 9C. INSERT KOMPONEN KUNJUNGAN DETAIL
            # ==============================================
            for komponen in komponen_list:

                tarif_detail_id = komponen.get(
                    "tarif_detail_id"
                )

                komponen_tarif_id = komponen.get(
                    "komponen_tarif_id"
                )

                if not komponen_tarif_id:
                    raise Exception(
                        f"Komponen tarif tidak memiliki ID: {komponen}"
                    )

                # ==========================================
                # CARI TARIF DETAIL JIKA TIDAK DIKIRIM
                # ==========================================
                if not tarif_detail_id:

                    cur.execute("""
                        SELECT tarif_detail_id
                        FROM tarif_tindakan_komponen
                        WHERE tarif_tindakan_id = %s
                          AND komponen_tarif_id = %s
                        LIMIT 1
                    """, (
                        tarif_tindakan_id,
                        komponen_tarif_id
                    ))

                    tarif_detail = cur.fetchone()

                    if not tarif_detail:
                        raise Exception(
                            f"Tarif detail tidak ditemukan untuk "
                            f"komponen {komponen_tarif_id}"
                        )

                    tarif_detail_id = tarif_detail[0]

                # ==========================================
                # AMBIL HARGA KOMPONEN
                # Mendukung data order lama dan master
                # ==========================================
                harga_satuan = angka(
                    komponen.get("harga_satuan")
                    if komponen.get("harga_satuan") is not None
                    else komponen.get("jumlah")
                    if komponen.get("jumlah") is not None
                    else komponen.get("harga")
                )

                # ==========================================
                # HITUNG SUBTOTAL KOMPONEN
                # ==========================================
                subtotal_komponen = angka(
                    komponen.get("subtotal")
                    if komponen.get("subtotal") is not None
                    else harga_satuan * qty
                )

                # ==========================================
                # INSERT KOMPONEN KUNJUNGAN
                # ==========================================
                cur.execute("""
                    INSERT INTO kunjungan_detail_komponen
                    (
                        kunjungan_detail_id,
                        tarif_detail_id,
                        komponen_tarif_id,
                        dokter_id,
                        harga,
                        jumlah,
                        subtotal,
                        created_at
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, NOW())
                """, (
                    kunjungan_detail_id,
                    tarif_detail_id,
                    komponen_tarif_id,
                    dokter_radiologi_id,
                    harga_satuan,
                    qty,
                    subtotal_komponen
                ))

                total_komponen += 1

            # ==============================================
            # 9D. GENERATE JURNAL PIUTANG RADIOLOGI
            # ==============================================
            hasil_jurnal = buat_jurnal_piutang_radiologi(
                cur=cur,
                kunjungan_detail_id=kunjungan_detail_id,
                created_by=user_id
            )

            total_detail += 1

        # ==================================================
        # 10. UPDATE STATUS ORDER SAJA
        # ==================================================
        cur.execute("""
            UPDATE radiologi_order_trx
            SET status_antrian = 'VERIFIED'
            WHERE radiologi_order_id = %s
        """, (radiologi_order_id,))

        if cur.rowcount != 1:
            raise Exception(
                "Gagal memperbarui status order Radiologi"
            )

        # ==================================================
        # 11. COMMIT SELURUH TRANSAKSI
        # ==================================================
        db.commit()

        return jsonify({
            "success": True,
            "message": "Verifikasi Radiologi berhasil disimpan",
            "data": {
                "radiologi_order_id": radiologi_order_id,
                "radiologi_kunjungan_id": radiologi_kunjungan_id,
                "radiologi_hasil_id": radiologi_hasil_id,
                "dokter_radiologi_id": dokter_radiologi_id,
                "total_pemeriksaan": total_detail,
                "total_komponen": total_komponen,
                "total_hasil_detail": total_hasil_detail,
                "status": "VERIFIED"
            }
        }), 200

    except Exception as e:

        # Seluruh INSERT dan UPDATE dibatalkan
        db.rollback()

        print(
            "ERROR VERIFIKASI RADIOLOGI:",
            str(e)
        )

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:

        try:
            cur.close()
        except Exception:
            pass

        try:
            db.close()
        except Exception:
            pass

# ==========================================================
# UPDATE HASIL RADIOLOGI
# ==========================================================

@radiologi_verifikasi_api.route("/hasil/update", methods=["POST"])
def update_hasil_radiologi():

    if "users_id" not in session:
        return jsonify({
            "success": False,
            "message": "Session login tidak ditemukan"
        }), 401

    data = request.get_json(silent=True) or {}

    radiologi_hasil_id = data.get("radiologi_hasil_id")
    detail = data.get("detail", [])

    # ==========================================
    # VALIDASI
    # ==========================================

    try:
        radiologi_hasil_id = int(radiologi_hasil_id)
    except (TypeError, ValueError):
        return jsonify({
            "success": False,
            "message": "ID hasil Radiologi tidak valid"
        }), 400

    if radiologi_hasil_id <= 0:
        return jsonify({
            "success": False,
            "message": "ID hasil Radiologi tidak valid"
        }), 400

    if not isinstance(detail, list) or not detail:
        return jsonify({
            "success": False,
            "message": "Detail hasil pemeriksaan tidak ditemukan"
        }), 400

    db = get_db()
    cur = db.cursor()

    try:

        db.autocommit = False

        # ==========================================
        # CEK HEADER HASIL
        # ==========================================

        cur.execute("""
            SELECT radiologi_hasil_id
            FROM radiologi_hasil_trx
            WHERE radiologi_hasil_id = %s
            FOR UPDATE
        """, (radiologi_hasil_id,))

        header = cur.fetchone()

        if not header:
            raise Exception("Data header hasil Radiologi tidak ditemukan")

        # ==========================================
        # UPDATE SETIAP DETAIL PEMERIKSAAN
        # ==========================================

        detail_terupdate = 0
        detail_ids = set()

        for item in detail:

            detail_id = item.get("radiologi_hasil_detail_id")

            try:
                detail_id = int(detail_id)
            except (TypeError, ValueError):
                raise Exception("ID detail hasil Radiologi tidak valid")

            if detail_id <= 0 or detail_id in detail_ids:
                raise Exception("ID detail hasil Radiologi tidak valid atau duplikat")

            detail_ids.add(detail_id)

            hasil = item.get("hasil") or ""
            kesimpulan = item.get("kesimpulan") or ""
            keterangan = item.get("keterangan") or ""

            cur.execute("""
                UPDATE radiologi_hasil_detail
                SET
                    hasil = %s,
                    kesimpulan = %s,
                    keterangan = %s,
                    updated_at = NOW()
                WHERE
                    radiologi_hasil_detail_id = %s
                    AND radiologi_hasil_id = %s
            """, (
                hasil,
                kesimpulan,
                keterangan,
                detail_id,
                radiologi_hasil_id
            ))

            if cur.rowcount != 1:
                raise Exception(
                    f"Detail hasil Radiologi ID {detail_id} tidak ditemukan"
                )

            detail_terupdate += 1

        # ==========================================
        # UPDATE HEADER
        # ==========================================

        cur.execute("""
            UPDATE radiologi_hasil_trx
            SET updated_at = NOW()
            WHERE radiologi_hasil_id = %s
        """, (radiologi_hasil_id,))

        db.commit()

        return jsonify({
            "success": True,
            "message": "Hasil pemeriksaan Radiologi berhasil disimpan",
            "total_detail": detail_terupdate
        })

    except Exception as e:

        db.rollback()

        print("ERROR UPDATE HASIL RADIOLOGI:", str(e))

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        cur.close()
        db.close()




# ==========================================================
# GET HEADER HASIL RADIOLOGI
# ==========================================================
@radiologi_verifikasi_api.route(
    "/hasil/header/<int:radiologi_order_id>",
    methods=["GET"]
)
def get_header_hasil_radiologi(radiologi_order_id):

    if "users_id" not in session:
        return jsonify({
            "success": False,
            "message": "Session tidak valid"
        }), 401

    db = get_db()
    cur = db.cursor()

    try:

        cur.execute("""
            SELECT
                rht.radiologi_hasil_id,

                p.no_rm,
                p.nama_lengkap AS nama_pasien,
                p.jenis_kelamin,
                p.tanggal_lahir,

                COALESCE(kt.umur, '-') AS umur,

                TO_CHAR(
                    COALESCE(kt.tanggal_kunjungan, ki.tanggal_inap),
                    'DD-MM-YYYY HH24:MI'
                ) AS tanggal_kunjungan,

                COALESCE(kt.nomor_kunjungan, '-') AS no_kunjungan,

                COALESCE(r.ruangan_nama, '-') AS ruangan,

                -- =====================================
                -- DOKTER PENGIRIM
                -- =====================================
                COALESCE(
                    TRIM(
                        COALESCE(d.gelar_depan || ' ', '') ||
                        d.nama_dokter ||
                        COALESCE(' ' || d.gelar_belakang, '')
                    ),
                    '-'
                ) AS dokter,

                COALESCE(
                    ro.nomor_order_radiologi,
                    '-'
                ) AS nomor_order_radiologi,

                TO_CHAR(
                    ro.tanggal_order,
                    'DD-MM-YYYY HH24:MI'
                ) AS tanggal_permintaan,

                -- =====================================
                -- TANGGAL VERIFIKASI RADIOLOGI
                -- =====================================
                TO_CHAR(
                    rht.tanggal_hasil,
                    'DD-MM-YYYY HH24:MI'
                ) AS tanggal_verifikasi,

                rht.status,

                -- =====================================
                -- DOKTER RADIOLOGI
                -- =====================================
                COALESCE(
                    TRIM(
                        COALESCE(dr.gelar_depan || ' ', '') ||
                        dr.nama_dokter ||
                        COALESCE(' ' || dr.gelar_belakang, '')
                    ),
                    '-'
                ) AS dokter_radiologi

            FROM radiologi_order_trx ro

            JOIN radiologi_kunjungan_trx rkt
                ON rkt.radiologi_order_id = ro.radiologi_order_id

            JOIN radiologi_hasil_trx rht
                ON rht.radiologi_kunjungan_id =
                   rkt.radiologi_kunjungan_id

            JOIN pasien_mst p
                ON p.pasien_id = ro.pasien_id

            LEFT JOIN kunjungan_inap_trx ki
                ON ki.kunjungan_inap_id = ro.kunjungan_inap_id

            LEFT JOIN kunjungan_trx kt
                ON kt.kunjungan_id = COALESCE(
                    ki.kunjungan_id,
                    ro.kunjungan_id
                )

            LEFT JOIN ruangan_mst r
                ON r.ruangan_id = ro.ruangan_asal_id

            -- DOKTER PENGIRIM
            LEFT JOIN dokter_mst d
                ON d.dokter_id = ro.dokter_id

            -- DOKTER YANG MEMVERIFIKASI RADIOLOGI
            LEFT JOIN dokter_mst dr
                ON dr.dokter_id = rkt.dokter_radiologi_id

            WHERE ro.radiologi_order_id = %s

            LIMIT 1

        """, (radiologi_order_id,))

        row = cur.fetchone()

        if not row:
            return jsonify({
                "success": False,
                "message": "Header hasil Radiologi tidak ditemukan"
            }), 404

        data = {
            "radiologi_hasil_id": row[0],

            "no_rm": row[1],
            "nama_pasien": row[2],
            "jenis_kelamin": row[3],

            "tanggal_lahir": (
                row[4].strftime("%d-%m-%Y")
                if row[4] else ""
            ),

            "umur": row[5],
            "tanggal_kunjungan": row[6],
            "no_kunjungan": row[7],
            "ruangan": row[8],

            # DOKTER PENGIRIM
            "dokter": row[9],

            "nomor_order_radiologi": row[10],
            "tanggal_permintaan": row[11],

            # TANGGAL VERIFIKASI
            "tanggal_verifikasi": row[12],

            # TETAP DISEDIAKAN UNTUK KOMPATIBILITAS JS LAMA
            "tanggal_pemeriksaan": row[12],

            "status": row[13],

            # DOKTER RADIOLOGI
            "dokter_radiologi": row[14]
        }

        return jsonify({
            "success": True,
            "data": data
        }), 200

    except Exception as e:

        print("ERROR GET HEADER HASIL RADIOLOGI:", str(e))

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        cur.close()
        db.close()


# ==========================================================
# GET DETAIL HASIL RADIOLOGI
# ==========================================================

@radiologi_verifikasi_api.route(
    "/hasil/detail/<int:radiologi_order_id>",
    methods=["GET"]
)
def get_detail_hasil_radiologi(radiologi_order_id):

    if "users_id" not in session:
        return jsonify({
            "success": False,
            "message": "Session tidak valid"
        }), 401

    db = get_db()
    cur = db.cursor()

    try:

        cur.execute("""
            SELECT
                rhd.radiologi_hasil_detail_id,

                rhd.radiologi_hasil_id,

                rmm.radiologi_modalitas_nama AS modalitas,

                -- Master jenis pemeriksaan belum tersedia
                '-' AS jenis_pemeriksaan,

                COALESCE(
                    rtm.radiologi_tindakan_nama,
                    '-'
                ) AS tindakan,

                rhd.hasil,
                rhd.kesimpulan,
                rhd.keterangan

            FROM radiologi_order_trx ro

            JOIN radiologi_kunjungan_trx rkt
                ON rkt.radiologi_order_id = ro.radiologi_order_id

            JOIN radiologi_hasil_trx rht
                ON rht.radiologi_kunjungan_id =
                   rkt.radiologi_kunjungan_id

            JOIN radiologi_hasil_detail rhd
                ON rhd.radiologi_hasil_id =
                   rht.radiologi_hasil_id

            JOIN radiologi_kunjungan_detail rkd
                ON rkd.radiologi_kunjungan_detail_id =
                   rhd.radiologi_kunjungan_detail_id

            LEFT JOIN radiologi_order_detail rod
                ON rod.radiologi_order_detail_id =
                   rkd.radiologi_order_detail_id

            LEFT JOIN radiologi_tindakan_mst rtm
                ON (
                    rtm.radiologi_tindakan_id =
                        rod.radiologi_tindakan_id

                    OR (
                        rod.radiologi_tindakan_id IS NULL
                        AND rtm.tindakan_id = rkd.tindakan_id
                    )
                )

            LEFT JOIN radiologi_modalitas_mst rmm
                ON rmm.radiologi_modalitas_id =
                   rtm.radiologi_modalitas_id

            WHERE ro.radiologi_order_id = %s

            ORDER BY rhd.radiologi_hasil_detail_id
        """, (radiologi_order_id,))

        rows = cur.fetchall()

        if not rows:
            return jsonify({
                "success": False,
                "message": "Detail hasil Radiologi tidak ditemukan"
            }), 404

        data = []

        for row in rows:

            data.append({
                "radiologi_hasil_detail_id": row[0],
                "radiologi_hasil_id": row[1],
                "modalitas": row[2] or "-",
                "jenis_pemeriksaan": row[3],
                "tindakan": row[4] or "-",
                "hasil": row[5] or "",
                "kesimpulan": row[6] or "",
                "keterangan": row[7] or ""
            })

        return jsonify({
            "success": True,
            "data": data
        }), 200

    except Exception as e:

        print("ERROR GET DETAIL HASIL RADIOLOGI:", str(e))

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        cur.close()
        db.close()


# ==========================================================
# GET FOTO HASIL RADIOLOGI BERDASARKAN DETAIL ID
# ==========================================================

@radiologi_verifikasi_api.route(
    "/hasil/foto/<int:radiologi_hasil_detail_id>",
    methods=["GET"]
)
def get_foto_hasil_radiologi(radiologi_hasil_detail_id):

    # ==========================================
    # VALIDASI SESSION
    # ==========================================

    if "users_id" not in session:
        return jsonify({
            "success": False,
            "message": "Session tidak valid"
        }), 401

    db = get_db()
    cur = db.cursor()

    try:

        # ==========================================
        # CEK DETAIL HASIL RADIOLOGI
        # ==========================================

        cur.execute("""
            SELECT radiologi_hasil_detail_id
            FROM radiologi_hasil_detail
            WHERE radiologi_hasil_detail_id = %s
        """, (radiologi_hasil_detail_id,))

        detail = cur.fetchone()

        if not detail:
            return jsonify({
                "success": False,
                "message": "Detail hasil Radiologi tidak ditemukan"
            }), 404

        # ==========================================
        # AMBIL DAFTAR FOTO
        # ==========================================

        cur.execute("""
            SELECT
                radiologi_hasil_foto_id,
                radiologi_hasil_detail_id,
                nama_file,
                foto_url,
                keterangan,
                urutan,
                created_at
            FROM radiologi_hasil_foto
            WHERE radiologi_hasil_detail_id = %s
            ORDER BY
                urutan ASC,
                radiologi_hasil_foto_id ASC
        """, (radiologi_hasil_detail_id,))

        rows = cur.fetchall()

        data = []

        for row in rows:

            data.append({
                "radiologi_hasil_foto_id": row[0],
                "radiologi_hasil_detail_id": row[1],
                "nama_file": row[2],
                "foto_url": row[3],
                "keterangan": row[4] or "",
                "urutan": row[5],
                "created_at": (
                    row[6].strftime("%Y-%m-%d %H:%M:%S")
                    if row[6] else None
                )
            })

        return jsonify({
            "success": True,
            "total": len(data),
            "data": data
        }), 200

    except Exception as e:

        print("ERROR GET FOTO HASIL RADIOLOGI:", str(e))

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        cur.close()
        db.close()



# ==========================================================
# SIMPAN / HAPUS FOTO HASIL RADIOLOGI
# ==========================================================

@radiologi_verifikasi_api.route(
    "/hasil/foto/simpan",
    methods=["POST"]
)
def simpan_foto_hasil_radiologi():

    if "users_id" not in session:
        return jsonify({
            "success": False,
            "message": "Session tidak valid"
        }), 401

    # ======================================================
    # 1. VALIDASI DETAIL ID
    # ======================================================

    detail_id = request.form.get(
        "radiologi_hasil_detail_id"
    )

    try:
        detail_id = int(detail_id)

        if detail_id <= 0:
            raise ValueError()

    except (TypeError, ValueError):
        return jsonify({
            "success": False,
            "message": "ID detail hasil Radiologi tidak valid"
        }), 400

    # ======================================================
    # 2. VALIDASI DAFTAR FOTO YANG DIHAPUS
    # ======================================================

    try:
        deleted_ids = json.loads(
            request.form.get("deleted_ids", "[]")
        )

    except (TypeError, ValueError):
        return jsonify({
            "success": False,
            "message": "Data gambar yang dihapus tidak valid"
        }), 400

    if not isinstance(deleted_ids, list):
        return jsonify({
            "success": False,
            "message": "Format daftar gambar yang dihapus tidak valid"
        }), 400

    files = request.files.getlist("files")

    # ======================================================
    # 3. FOLDER UTAMA RADIOLOGI
    # ======================================================

    upload_dir = os.path.join(
        current_app.root_path,
        "static",
        "images",
        "radiologi"
    )

    os.makedirs(upload_dir, exist_ok=True)

    db = get_db()
    cur = db.cursor()

    file_baru = []
    file_lama_dihapus = []

    try:
        db.autocommit = False

        # ==================================================
        # 4. AMBIL IDENTITAS PASIEN, KUNJUNGAN, ORDER,
        #    DAN TINDAKAN RADIOLOGI
        # ==================================================

        cur.execute("""
            SELECT
                rhd.radiologi_hasil_detail_id,
                rot.nomor_order_radiologi,

                kt.nomor_kunjungan,

                pm.no_rm,
                pm.nama_lengkap,

                rtm.radiologi_tindakan_nama

            FROM radiologi_hasil_detail rhd

            JOIN radiologi_hasil_trx rht
                ON rht.radiologi_hasil_id =
                   rhd.radiologi_hasil_id

            JOIN radiologi_kunjungan_trx rkt
                ON rkt.radiologi_kunjungan_id =
                   rht.radiologi_kunjungan_id

            JOIN radiologi_order_trx rot
                ON rot.radiologi_order_id =
                   rkt.radiologi_order_id

            LEFT JOIN kunjungan_inap_trx kit
                ON kit.kunjungan_inap_id =
                   rot.kunjungan_inap_id

            JOIN kunjungan_trx kt
                ON kt.kunjungan_id =
                   COALESCE(
                       rot.kunjungan_id,
                       kit.kunjungan_id
                   )

            JOIN pasien_mst pm
                ON pm.pasien_id = rot.pasien_id

            JOIN radiologi_kunjungan_detail rkd
                ON rkd.radiologi_kunjungan_detail_id =
                   rhd.radiologi_kunjungan_detail_id

            JOIN radiologi_order_detail rod
                ON rod.radiologi_order_detail_id =
                   rkd.radiologi_order_detail_id

            JOIN radiologi_tindakan_mst rtm
                ON rtm.radiologi_tindakan_id =
                   rod.radiologi_tindakan_id

            WHERE rhd.radiologi_hasil_detail_id = %s

            FOR UPDATE OF rhd
        """, (detail_id,))

        data = cur.fetchone()

        if not data:
            raise Exception(
                "Detail hasil Radiologi tidak ditemukan"
            )

        (
            hasil_detail_id,
            nomor_order,
            nomor_kunjungan,
            no_rm,
            nama_pasien,
            nama_tindakan
        ) = data

        # ==================================================
        # 5. BERSIHKAN NAMA FOLDER
        # ==================================================

        def bersihkan_nama_folder(value):

            value = str(value or "").strip()

            value = secure_filename(
                value.replace(" ", "-")
            )

            return value or "TIDAK-DIKETAHUI"

        folder_pasien = (
            f"{bersihkan_nama_folder(no_rm)}_"
            f"{bersihkan_nama_folder(nama_pasien)}"
        )

        folder_kunjungan = bersihkan_nama_folder(
            nomor_kunjungan
        )

        folder_order = bersihkan_nama_folder(
            nomor_order
        )

        folder_tindakan = bersihkan_nama_folder(
            nama_tindakan
        )

        # ==================================================
        # 6. BUAT STRUKTUR FOLDER OTOMATIS
        # ==================================================

        folder_simpan = os.path.join(
            upload_dir,
            folder_pasien,
            folder_kunjungan,
            folder_order,
            folder_tindakan
        )

        os.makedirs(
            folder_simpan,
            exist_ok=True
        )

        foto_url_folder = (
            f"/static/images/radiologi/"
            f"{folder_pasien}/"
            f"{folder_kunjungan}/"
            f"{folder_order}/"
            f"{folder_tindakan}"
        )

        # ==================================================
        # 7. HAPUS FOTO LAMA DARI DATABASE
        # ==================================================

        for foto_id in deleted_ids:

            try:
                foto_id = int(foto_id)

                if foto_id <= 0:
                    raise ValueError()

            except (TypeError, ValueError):
                raise Exception(
                    "ID foto yang dihapus tidak valid"
                )

            cur.execute("""
                DELETE FROM radiologi_hasil_foto
                WHERE radiologi_hasil_foto_id = %s
                  AND radiologi_hasil_detail_id = %s
                RETURNING foto_url
            """, (
                foto_id,
                detail_id
            ))

            row = cur.fetchone()

            if row and row[0]:
                file_lama_dihapus.append(row[0])

        # ==================================================
        # 8. SIMPAN FOTO BARU
        # ==================================================

        for file in files:

            if not file or not file.filename:
                continue

            if (
                not file.mimetype
                or not file.mimetype.startswith("image/")
            ):
                raise Exception(
                    "File yang diupload harus berupa gambar"
                )

            nama_asli = secure_filename(
                file.filename
            )

            if not nama_asli:
                nama_asli = "gambar"

            ekstensi = os.path.splitext(
                nama_asli
            )[1].lower()

            nama_file = (
                f"{uuid.uuid4().hex}{ekstensi}"
            )

            lokasi_file = os.path.join(
                folder_simpan,
                nama_file
            )

            file.save(lokasi_file)

            file_baru.append(lokasi_file)

            foto_url = (
                f"{foto_url_folder}/{nama_file}"
            )

            cur.execute("""
                INSERT INTO radiologi_hasil_foto
                (
                    radiologi_hasil_detail_id,
                    nama_file,
                    foto_url,
                    keterangan,
                    urutan,
                    created_at
                )
                VALUES (
                    %s, %s, %s, %s, %s, NOW()
                )
            """, (
                detail_id,
                nama_asli,
                foto_url,
                "",
                0
            ))

        # ==================================================
        # 9. COMMIT DATABASE
        # ==================================================

        db.commit()

        # ==================================================
        # 10. HAPUS FILE FISIK FOTO LAMA
        # ==================================================

        static_dir = os.path.abspath(
            os.path.join(
                current_app.root_path,
                "static"
            )
        )

        for foto_url in file_lama_dihapus:

            if not foto_url:
                continue

            relative_path = foto_url.lstrip("/")

            lokasi_lama = os.path.abspath(
                os.path.join(
                    current_app.root_path,
                    relative_path
                )
            )

            # Pastikan file tetap berada di dalam static
            if os.path.commonpath([
                static_dir,
                lokasi_lama
            ]) != static_dir:
                continue

            if os.path.isfile(lokasi_lama):

                os.remove(lokasi_lama)

                print(
                    "FILE FOTO DIHAPUS:",
                    lokasi_lama
                )

                # Bersihkan folder kosong.
                # Jangan pernah menghapus folder utama radiologi.
                radiologi_root = os.path.abspath(
                    upload_dir
                )

                folder = os.path.dirname(
                    lokasi_lama
                )

                while (
                    folder != radiologi_root
                    and os.path.commonpath([
                        radiologi_root,
                        folder
                    ]) == radiologi_root
                ):

                    if (
                        os.path.isdir(folder)
                        and not os.listdir(folder)
                    ):

                        os.rmdir(folder)

                        print(
                            "FOLDER KOSONG DIHAPUS:",
                            folder
                        )

                        folder = os.path.dirname(folder)

                    else:
                        break

        return jsonify({
            "success": True,
            "message": (
                "Lampiran gambar Radiologi berhasil disimpan"
            )
        }), 200

    except Exception as e:

        db.rollback()

        # ==================================================
        # 11. HAPUS FILE BARU JIKA TRANSAKSI GAGAL
        # ==================================================

        for lokasi in file_baru:

            if os.path.isfile(lokasi):
                os.remove(lokasi)

        print(
            "ERROR SIMPAN FOTO RADIOLOGI:",
            str(e)
        )

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        cur.close()
        db.close()
