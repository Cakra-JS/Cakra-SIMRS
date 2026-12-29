from flask import Blueprint, request, jsonify
from extensions.db import get_db


jurnal_pembayaran_bp = Blueprint(
    "jurnal_pembayaran_bp",
    __name__,
    url_prefix="/api/akuntansi/jurnal"
)




# =====================================================
# INTERNAL: CREATE JURNAL PEMBAYARAN
# SATU JURNAL UNTUK SATU TRANSAKSI PEMBAYARAN
# =====================================================
def create_jurnal_pembayaran_internal(
    pembayaran_kunjungan_id,
    created_by,
    conn,
    cur
):

    # =================================================
    # AMBIL HEADER PEMBAYARAN
    # =================================================
    pembayaran = get_pembayaran_header(
        pembayaran_kunjungan_id,
        conn,
        cur
    )

    if not pembayaran:
        raise Exception("Data pembayaran tidak ditemukan")

    # =================================================
    # AMBIL DETAIL METODE PEMBAYARAN
    # =================================================
    metode_list = get_pembayaran_metode(
        pembayaran_kunjungan_id,
        conn,
        cur
    )

    if not metode_list:
        raise Exception("Detail metode pembayaran tidak ditemukan")

    pembulatan = float(pembayaran.get("pembulatan", 0) or 0)
    total_dibayar = float(pembayaran.get("total_dibayar", 0) or 0)

    # Total piutang sebelum pembulatan
    total_piutang = total_dibayar - pembulatan

    # =================================================
    # BUAT HEADER JURNAL
    # =================================================
    jurnal_trx_id = insert_jurnal_trx(
        jurnal_jenis_kode="KAS_MASUK",
        source_table="pembayaran_kunjungan_trx",
        source_id=pembayaran_kunjungan_id,
        tanggal_jurnal=pembayaran["created_at"],
        created_by=created_by,
        conn=conn,
        cur=cur
    )

    # =================================================
    # CEK JURNAL SUDAH ADA
    # =================================================
    if jurnal_trx_id is None:

        cur.execute("""
            SELECT jrt.jurnal_rekening_trx_id
            FROM jurnal_rekening_trx jrt
            JOIN jurnal_jenis_mst jj
                ON jj.jurnal_jenis_id = jrt.jurnal_jenis_id
            WHERE jj.jurnal_jenis_kode = 'KAS_MASUK'
              AND jrt.source_table = %s
              AND jrt.source_id = %s
            LIMIT 1
        """, (
            "pembayaran_kunjungan_trx",
            pembayaran_kunjungan_id
        ))

        existing = cur.fetchone()

        if not existing:
            raise Exception(
                "Jurnal sudah terdeteksi tetapi header tidak ditemukan"
            )

        return existing[0]

    status_jurnal = "DRAFT_COMPLETE"
    error_list = []
    urutan = 1

    # =================================================
    # SIAPKAN DETAIL METODE PEMBAYARAN
    # =================================================
    detail_metode = []

    for metode in metode_list:

        nominal = float(metode["nominal"] or 0)

        if nominal <= 0:
            continue

        cara_bayar_id = metode["cara_bayar_keluar_id"]

        mapping = get_jurnal_pembayaran_map(
            cara_bayar_keluar_id=cara_bayar_id,
            conn=conn,
            cur=cur
        )

        if not mapping:
            status_jurnal = "DRAFT_INCOMPLETE"
            error_list.append(
                "MAPPING_PEMBAYARAN_NOT_FOUND_"
                f"CARA_BAYAR_{cara_bayar_id}"
            )

        detail_metode.append({
            "cara_bayar_keluar_id": cara_bayar_id,
            "nominal": nominal,
            "mapping": mapping
        })

    if not detail_metode:
        status_jurnal = "DRAFT_INCOMPLETE"
        error_list.append("NOMINAL_PEMBAYARAN_TIDAK_VALID")

    # =================================================
    # TENTUKAN METODE TUNAI
    # =================================================
    # Ganti ID 1 jika ID metode tunai di master berbeda.
    CARA_BAYAR_TUNAI_ID = 1

    tunai_ditemukan = False

    for item in detail_metode:

        if item["cara_bayar_keluar_id"] == CARA_BAYAR_TUNAI_ID:
            item["nominal_debit"] = (
                item["nominal"] + pembulatan
            )
            tunai_ditemukan = True
        else:
            item["nominal_debit"] = item["nominal"]

    if pembulatan != 0 and not tunai_ditemukan:
        status_jurnal = "DRAFT_INCOMPLETE"
        error_list.append(
            "METODE_TUNAI_TIDAK_DITEMUKAN_UNTUK_PEMBULATAN"
        )

    # =================================================
    # INSERT DEBIT KAS / BANK
    # =================================================
    for item in detail_metode:

        mapping = item["mapping"]

        insert_jurnal_detail_row(
            jurnal_trx_id=jurnal_trx_id,
            jurnal_coa_id=(
                mapping["coa_debit_id"]
                if mapping else None
            ),
            debit=item["nominal_debit"],
            kredit=0,
            urutan=urutan,
            created_by=created_by,
            conn=conn,
            cur=cur
        )

        urutan += 1

    # =================================================
    # INSERT PEMBULATAN
    # =================================================
    if pembulatan != 0:

        mapping_pembulatan = get_jurnal_pembulatan_map(
            transaksi_masuk=True,
            conn=conn,
            cur=cur
        )

        if not mapping_pembulatan:
            status_jurnal = "DRAFT_INCOMPLETE"
            error_list.append(
                "MAPPING_PEMBULATAN_KAS_MASUK_NOT_FOUND"
            )

        insert_jurnal_detail_row(
            jurnal_trx_id=jurnal_trx_id,
            jurnal_coa_id=(
                mapping_pembulatan["jurnal_coa_id"]
                if mapping_pembulatan else None
            ),
            debit=max(-pembulatan, 0),
            kredit=max(pembulatan, 0),
            urutan=urutan,
            created_by=created_by,
            conn=conn,
            cur=cur
        )

        urutan += 1

    # =================================================
    # INSERT KREDIT PIUTANG PASIEN
    # SATU BARIS UNTUK SELURUH METODE PEMBAYARAN
    # SUMBER COA: jurnal_piutang_map
    # =================================================
    
    mapping_piutang = get_jurnal_piutang_map(
        transaksi_masuk=True,
        conn=conn,
        cur=cur
    )
    
    if not mapping_piutang:
        status_jurnal = "DRAFT_INCOMPLETE"
        error_list.append("MAPPING_COA_PIUTANG_NOT_FOUND")
    
    insert_jurnal_detail_row(
        jurnal_trx_id=jurnal_trx_id,
        jurnal_coa_id=(
            mapping_piutang["jurnal_coa_id"]
            if mapping_piutang else None
        ),
        debit=0,
        kredit=total_piutang,
        urutan=urutan,
        created_by=created_by,
        conn=conn,
        cur=cur
    )
    
    urutan += 1

    # =================================================
    # UPDATE STATUS JURNAL
    # =================================================
    update_jurnal_status(
        jurnal_trx_id,
        status=status_jurnal,
        conn=conn,
        cur=cur,
        error_message=" | ".join(error_list)
        if error_list else None
    )

    return jurnal_trx_id

# =====================================================
# HELPER: AMBIL HEADER PEMBAYARAN
# =====================================================
def get_pembayaran_header(
    pembayaran_kunjungan_id,
    conn,
    cur
):

    cur.execute("""
        SELECT
            pembayaran_kunjungan_id,
            no_pembayaran,
            created_at,
            users_id,
            COALESCE(total_tindakan, 0),
            COALESCE(total_obat, 0),
            COALESCE(total_diskon_obat, 0),
            COALESCE(total_ppn_obat, 0),
            COALESCE(total_tuslah, 0),
            COALESCE(total_embalase, 0),
            COALESCE(grand_total_obat, 0),
            COALESCE(diskon_pelayanan, 0),
            COALESCE(klaim_bpjs, 0),
            COALESCE(klaim_asuransi, 0),
            COALESCE(deposit, 0),
            COALESCE(total_dibayar, 0),
            COALESCE(pembulatan, 0)
        FROM pembayaran_kunjungan_trx
        WHERE pembayaran_kunjungan_id = %s
    """, (pembayaran_kunjungan_id,))

    row = cur.fetchone()

    if not row:
        return None

    return {
        "pembayaran_kunjungan_id": row[0],
        "no_pembayaran": row[1],
        "created_at": row[2],
        "users_id": row[3],
        "total_tindakan": float(row[4] or 0),
        "total_obat": float(row[5] or 0),
        "total_diskon_obat": float(row[6] or 0),
        "total_ppn_obat": float(row[7] or 0),
        "total_tuslah": float(row[8] or 0),
        "total_embalase": float(row[9] or 0),
        "grand_total_obat": float(row[10] or 0),
        "diskon_pelayanan": float(row[11] or 0),
        "klaim_bpjs": float(row[12] or 0),
        "klaim_asuransi": float(row[13] or 0),
        "deposit": float(row[14] or 0),
        "total_dibayar": float(row[15] or 0),
        "pembulatan": float(row[16] or 0)
    }


# =====================================================
# HELPER: AMBIL DETAIL METODE PEMBAYARAN
# TABEL: pembayaran_kunjungan_metode_trx
# =====================================================
def get_pembayaran_metode(
    pembayaran_kunjungan_id,
    conn,
    cur
):

    cur.execute("""
        SELECT
            cara_bayar_keluar_id,
            COALESCE(nominal, 0),
            no_referensi
        FROM pembayaran_kunjungan_metode_trx
        WHERE pembayaran_kunjungan_id = %s
        ORDER BY cara_bayar_keluar_id
    """, (pembayaran_kunjungan_id,))

    rows = cur.fetchall()

    return [
        {
            "cara_bayar_keluar_id": row[0],
            "nominal": float(row[1] or 0),
            "no_referensi": row[2]
        }
        for row in rows
    ]


# =====================================================
# HELPER: INSERT HEADER JURNAL
# ANTI DUPLIKASI JURNAL
# =====================================================
def insert_jurnal_trx(
    jurnal_jenis_kode,
    source_table,
    source_id,
    tanggal_jurnal,
    created_by,
    conn,
    cur
):

    cur.execute("""
        SELECT jurnal_jenis_id
        FROM jurnal_jenis_mst
        WHERE jurnal_jenis_kode = %s
        LIMIT 1
    """, (jurnal_jenis_kode,))

    row = cur.fetchone()

    if not row:
        raise Exception(
            "Jurnal jenis tidak ditemukan: "
            + jurnal_jenis_kode
        )

    jurnal_jenis_id = row[0]

    cur.execute("""
        INSERT INTO jurnal_rekening_trx (
            jurnal_jenis_id,
            source_table,
            source_id,
            tanggal_jurnal,
            status_jurnal,
            created_by
        )
        VALUES (%s,%s,%s,%s,%s,%s)
        ON CONFLICT (
            jurnal_jenis_id,
            source_table,
            source_id
        )
        DO NOTHING
        RETURNING jurnal_rekening_trx_id
    """, (
        jurnal_jenis_id,
        source_table,
        source_id,
        tanggal_jurnal,
        "DRAFT_INCOMPLETE",
        created_by
    ))

    result = cur.fetchone()

    if not result:
        return None

    return result[0]


# =====================================================
# HELPER: AMBIL MAPPING JURNAL PEMBAYARAN
# TABEL: jurnal_pembayaran_map
# transaksi_masuk = TRUE
# sumber_mapping = TRUE
# =====================================================
def get_jurnal_pembayaran_map(
    cara_bayar_keluar_id,
    conn,
    cur
):

    cur.execute("""
        SELECT
            jpm.coa_debit_id,
            jpm.coa_kredit_id
        FROM jurnal_pembayaran_map jpm
        WHERE jpm.transaksi_masuk = TRUE
          AND jpm.sumber_mapping = TRUE
          AND jpm.cara_bayar_keluar_id = %s
          AND jpm.status = TRUE
        LIMIT 1
    """, (
        cara_bayar_keluar_id,
    ))

    row = cur.fetchone()

    if not row:
        return None

    return {
        "coa_debit_id": row[0],
        "coa_kredit_id": row[1]
    }


# =====================================================
# HELPER: AMBIL MAPPING JURNAL PEMBULATAN
# TABEL: jurnal_pembulatan_map
# transaksi_masuk = TRUE
# =====================================================
def get_jurnal_pembulatan_map(
    transaksi_masuk,
    conn,
    cur
):

    cur.execute("""
        SELECT
            jpm.jurnal_coa_id
        FROM jurnal_pembulatan_map jpm
        WHERE jpm.transaksi_masuk = %s
          AND jpm.status = TRUE
        LIMIT 1
    """, (
        transaksi_masuk,
    ))

    row = cur.fetchone()

    if not row:
        return None

    return {
        "jurnal_coa_id": row[0]
    }

# =====================================================
# HELPER: AMBIL MAPPING JURNAL PIUTANG
# TABEL: jurnal_piutang_map
# transaksi_masuk = TRUE
# =====================================================
def get_jurnal_piutang_map(
    transaksi_masuk,
    conn,
    cur
):

    cur.execute("""
        SELECT
            jpm.jurnal_coa_id
        FROM jurnal_piutang_map jpm
        WHERE jpm.transaksi_masuk = %s
          AND jpm.status = TRUE
        LIMIT 1
    """, (
        transaksi_masuk,
    ))

    row = cur.fetchone()

    if not row:
        return None

    return {
        "jurnal_coa_id": row[0]
    }
# =====================================================
# HELPER: UPDATE STATUS JURNAL
# =====================================================
def update_jurnal_status(
    jurnal_trx_id,
    status,
    conn,
    cur,
    error_message=None
):

    cur.execute("""
        UPDATE jurnal_rekening_trx
        SET status_jurnal = %s,
            error_message = %s,
            updated_at = NOW()
        WHERE jurnal_rekening_trx_id = %s
    """, (
        status,
        error_message,
        jurnal_trx_id
    ))


# =====================================================
# HELPER: INSERT 1 ROW JURNAL
# =====================================================
def insert_jurnal_detail_row(
    jurnal_trx_id,
    jurnal_coa_id,
    debit,
    kredit,
    urutan,
    created_by,
    conn,
    cur
):

    cur.execute("""
        INSERT INTO jurnal_rekening_detail (
            jurnal_rekening_trx_id,
            jurnal_coa_id,
            debit,
            kredit,
            urutan,
            created_by
        )
        VALUES (%s,%s,%s,%s,%s,%s)
    """, (
        jurnal_trx_id,
        jurnal_coa_id,
        debit,
        kredit,
        urutan,
        created_by
    ))


# =====================================================
# API: CREATE JURNAL PEMBAYARAN
# =====================================================
@jurnal_pembayaran_bp.route(
    "/pembayaran",
    methods=["POST"]
)
def create_jurnal_pembayaran():

    payload = request.get_json() or {}

    pembayaran_kunjungan_id = payload.get(
        "pembayaran_kunjungan_id"
    )

    created_by = payload.get("created_by", "SYSTEM")

    if not pembayaran_kunjungan_id:
        return jsonify({
            "success": False,
            "message": "pembayaran_kunjungan_id wajib diisi"
        }), 400

    try:
        pembayaran_kunjungan_id = int(
            pembayaran_kunjungan_id
        )

        if pembayaran_kunjungan_id <= 0:
            raise ValueError()

    except (TypeError, ValueError):
        return jsonify({
            "success": False,
            "message": "pembayaran_kunjungan_id tidak valid"
        }), 400

    conn = get_db()
    cur = conn.cursor()

    try:

        pembayaran = get_pembayaran_header(
            pembayaran_kunjungan_id,
            conn,
            cur
        )

        if not pembayaran:
            raise Exception("Data pembayaran tidak ditemukan")

        created_by = (
            payload.get("created_by")
            or pembayaran["users_id"]
            or "SYSTEM"
        )

        jurnal_trx_id = create_jurnal_pembayaran_internal(
            pembayaran_kunjungan_id=pembayaran_kunjungan_id,
            created_by=created_by,
            conn=conn,
            cur=cur
        )

        conn.commit()

        return jsonify({
            "success": True,
            "message": "Jurnal pembayaran berhasil diproses",
            "pembayaran_kunjungan_id": pembayaran_kunjungan_id,
            "jurnal_rekening_trx_id": jurnal_trx_id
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
