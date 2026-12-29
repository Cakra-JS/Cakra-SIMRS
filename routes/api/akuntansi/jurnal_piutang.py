from flask import Blueprint, request, jsonify, current_app
from extensions.db import get_db

jurnal_piutang_bp = Blueprint(
    "jurnal_piutang_bp",
    __name__,
    url_prefix="/api/akuntansi/jurnal"
)


# =====================================================
# HELPER: Ambil kunjungan_detail
# Menggunakan koneksi dari pemanggil
# =====================================================
def get_kunjungan_detail(cur, kunjungan_detail_id):

    cur.execute("""
        SELECT
            kd.kunjungan_detail_id,
            kd.tindakan_id,
            kd.ruangan_id,
            kd.tanggal_tindakan,
            (kd.jumlah * kd.harga) AS subtotal
        FROM kunjungan_detail kd
        WHERE kd.kunjungan_detail_id = %s
    """, (kunjungan_detail_id,))

    row = cur.fetchone()

    if not row:
        return None

    return {
        "kunjungan_detail_id": row[0],
        "tindakan_id": row[1],
        "ruangan_id": row[2],
        "tanggal_tindakan": row[3],
        "subtotal": float(row[4] or 0)
    }


# =====================================================
# HELPER: Ambil mapping jurnal tindakan + ruangan
# =====================================================
def get_jurnal_tindakan_ruangan_map(
    cur,
    tindakan_id,
    ruangan_id,
    jurnal_jenis_kode
):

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
          AND jj.jurnal_jenis_kode = %s
        LIMIT 1
    """, (
        tindakan_id,
        ruangan_id,
        jurnal_jenis_kode
    ))

    row = cur.fetchone()

    if not row:
        return None

    return {
        "coa_debit_id": row[0],
        "coa_kredit_id": row[1]
    }


# =====================================================
# HELPER: Insert DETAIL jurnal
# Tidak melakukan commit sendiri
# =====================================================
def insert_jurnal_detail(
    cur,
    jurnal_trx_id,
    nilai,
    created_by,
    coa_debit_id=None,
    coa_kredit_id=None
):

    # DEBIT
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
        nilai,
        created_by
    ))

    # KREDIT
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
        nilai,
        created_by
    ))


# =====================================================
# API: CREATE JURNAL PIUTANG
# =====================================================
@jurnal_piutang_bp.route("/piutang", methods=["POST"])
def create_jurnal_piutang():

    payload = request.get_json() or {}

    source_table = payload.get("source_table")
    source_id = payload.get("source_id")
    created_by = payload.get("created_by", "SYSTEM")

    # Validasi sumber transaksi
    if source_table != "kunjungan_detail":
        return jsonify({
            "success": False,
            "message": "Source table PIUTANG tidak valid"
        }), 400

    try:
        source_id = int(source_id)
        if source_id <= 0:
            raise ValueError()
    except (TypeError, ValueError):
        return jsonify({
            "success": False,
            "message": "source_id tidak valid"
        }), 400

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # ---------------------------------------------
        # 1. Ambil jenis jurnal
        # ---------------------------------------------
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

        # ---------------------------------------------
        # 2. Cegah jurnal ganda
        # ---------------------------------------------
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
                %s,
                %s,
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
            source_table,
            source_id,
            created_by,
            source_id
        ))

        inserted = cur.fetchone()

        # ---------------------------------------------
        # 3. Jika sudah ada, jangan buat detail ulang
        # ---------------------------------------------
        if not inserted:

            cur.execute("""
                SELECT jurnal_rekening_trx_id, status_jurnal
                FROM jurnal_rekening_trx
                WHERE jurnal_jenis_id = %s
                  AND source_table = %s
                  AND source_id = %s
            """, (
                jurnal_jenis_id,
                source_table,
                source_id
            ))

            existing = cur.fetchone()

            conn.commit()

            return jsonify({
                "success": True,
                "already_exists": True,
                "jurnal_rekening_trx_id": existing[0],
                "status_jurnal": existing[1],
                "message": "Jurnal sudah pernah dibuat"
            })

        jurnal_trx_id = inserted[0]

        # ---------------------------------------------
        # 4. Ambil transaksi sumber
        # ---------------------------------------------
        kunjungan_detail = get_kunjungan_detail(
            cur,
            source_id
        )

        if not kunjungan_detail:
            raise Exception("Data kunjungan_detail tidak ditemukan")

        # ---------------------------------------------
        # 5. Ambil mapping COA
        # ---------------------------------------------
        mapping = get_jurnal_tindakan_ruangan_map(
            cur,
            tindakan_id=kunjungan_detail["tindakan_id"],
            ruangan_id=kunjungan_detail["ruangan_id"],
            jurnal_jenis_kode="PIUTANG"
        )

        # ---------------------------------------------
        # 6. Insert detail jurnal
        # ---------------------------------------------
        if mapping:

            insert_jurnal_detail(
                cur=cur,
                jurnal_trx_id=jurnal_trx_id,
                nilai=kunjungan_detail["subtotal"],
                created_by=created_by,
                coa_debit_id=mapping["coa_debit_id"],
                coa_kredit_id=mapping["coa_kredit_id"]
            )

            status = "DRAFT_COMPLETE"
            error_message = None

        else:

            insert_jurnal_detail(
                cur=cur,
                jurnal_trx_id=jurnal_trx_id,
                nilai=kunjungan_detail["subtotal"],
                created_by=created_by
            )

            status = "DRAFT_INCOMPLETE"
            error_message = "MAPPING_TINDAKAN_RUANGAN_NOT_FOUND"

        # ---------------------------------------------
        # 7. Update status jurnal
        # ---------------------------------------------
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

        # ---------------------------------------------
        # 8. Commit seluruh proses sekaligus
        # ---------------------------------------------
        conn.commit()

        return jsonify({
            "success": True,
            "already_exists": False,
            "jurnal_rekening_trx_id": jurnal_trx_id,
            "status_jurnal": status
        })

    except Exception as e:

        if conn:
            conn.rollback()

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
# HELPER: AMBIL HEADER PENJUALAN OBAT
# =====================================================
def get_penjualan_obat_header(obat_penjualan_id, cur):

    cur.execute("""
        SELECT
            obat_penjualan_id,
            tanggal_penjualan,
            ruangan_farmasi_id,
            users_id,
            COALESCE(total_subtotal, 0),
            COALESCE(total_diskon, 0),
            COALESCE(total_ppn, 0),
            COALESCE(total_tuslah, 0),
            COALESCE(total_embalase, 0),
            COALESCE(grand_total, 0)
        FROM obat_penjualan_trx
        WHERE obat_penjualan_id = %s
    """, (obat_penjualan_id,))

    row = cur.fetchone()

    if not row:
        return None

    return {
        "obat_penjualan_id": row[0],
        "tanggal": row[1],
        "ruangan_farmasi_id": row[2],
        "users_id": row[3],
        "total_subtotal": float(row[4] or 0),
        "total_diskon": float(row[5] or 0),
        "total_ppn": float(row[6] or 0),
        "total_tuslah": float(row[7] or 0),
        "total_embalase": float(row[8] or 0),
        "grand_total": float(row[9] or 0)
    }


# =====================================================
# HELPER: AMBIL DETAIL PENJUALAN OBAT
# =====================================================
def get_detail_penjualan_obat_piutang(
    obat_penjualan_id,
    cur
):

    cur.execute("""
        SELECT
            d.obat_penjualan_detail_id,
            d.obat_id,
            o.obat_kategori_id,
            COALESCE(d.subtotal, 0),
            COALESCE(d.ppn_rp, 0)
        FROM obat_penjualan_detail d
        JOIN obat_mst o
            ON o.obat_id = d.obat_id
        WHERE d.obat_penjualan_id = %s
        ORDER BY d.obat_penjualan_detail_id
    """, (obat_penjualan_id,))

    rows = cur.fetchall()

    return [
        {
            "obat_penjualan_detail_id": r[0],
            "obat_id": r[1],
            "obat_kategori_id": r[2],
            "subtotal": float(r[3] or 0),
            "ppn_rp": float(r[4] or 0)
        }
        for r in rows
    ]


# =====================================================
# HELPER: MAPPING PIUTANG OBAT
# TABEL: jurnal_persediaan_map
# transaksi_persediaan_id = 2 (PENJUALAN)
# =====================================================
def get_jurnal_piutang_obat_map(
    obat_kategori_id,
    ruangan_id,
    cur
):

    cur.execute("""
        SELECT
            jpm.jurnal_coa_debit_id,
            jpm.jurnal_coa_kredit_id
        FROM jurnal_persediaan_map jpm
        JOIN jurnal_jenis_mst jj
            ON jj.jurnal_jenis_id = jpm.jurnal_jenis_id
        WHERE jpm.transaksi_persediaan_id = 2
          AND jpm.obat_kategori_id = %s
          AND jpm.ruangan_id = %s
          AND jj.jurnal_jenis_kode = 'PIUTANG'
          AND jpm.status = TRUE
        LIMIT 1
    """, (
        obat_kategori_id,
        ruangan_id
    ))

    row = cur.fetchone()

    if not row:
        return None

    return {
        "coa_debit_id": row[0],
        "coa_kredit_id": row[1]
    }


# =====================================================
# HELPER: MAPPING PPN KELUARAN
# =====================================================
def get_jurnal_piutang_pajak_map(cur):

    cur.execute("""
        SELECT jurnal_coa_id
        FROM jurnal_pajak_map
        WHERE transaksi_persediaan_id = 2
          AND status = TRUE
        LIMIT 1
    """)

    row = cur.fetchone()

    if not row:
        return None

    return row[0]


# =====================================================
# HELPER: AMBIL JENIS JURNAL
# =====================================================
def get_jurnal_piutang_jenis_id(cur):

    cur.execute("""
        SELECT jurnal_jenis_id
        FROM jurnal_jenis_mst
        WHERE jurnal_jenis_kode = 'PIUTANG'
        LIMIT 1
    """)

    row = cur.fetchone()

    if not row:
        raise Exception(
            "Jurnal jenis PIUTANG tidak ditemukan"
        )

    return row[0]


# =====================================================
# HELPER: BUAT / AMBIL HEADER JURNAL
# =====================================================
def get_or_create_jurnal_piutang_header(
    jurnal_jenis_id,
    source_table,
    source_id,
    tanggal,
    created_by,
    cur
):

    cur.execute("""
        INSERT INTO jurnal_rekening_trx (
            jurnal_jenis_id,
            source_table,
            source_id,
            tanggal_jurnal,
            status_jurnal,
            created_by
        )
        VALUES (
            %s, %s, %s, %s,
            'DRAFT_INCOMPLETE',
            %s
        )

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
        tanggal,
        created_by
    ))

    inserted = cur.fetchone()

    if inserted:
        return inserted[0], True

    cur.execute("""
        SELECT jurnal_rekening_trx_id
        FROM jurnal_rekening_trx
        WHERE jurnal_jenis_id = %s
          AND source_table = %s
          AND source_id = %s
        LIMIT 1
    """, (
        jurnal_jenis_id,
        source_table,
        source_id
    ))

    existing = cur.fetchone()

    if not existing:
        raise Exception(
            f"Header jurnal tidak ditemukan: "
            f"{source_table} / {source_id}"
        )

    return existing[0], False


# =====================================================
# HELPER: INSERT DETAIL JURNAL
# =====================================================
def insert_detail_piutang_obat(
    jurnal_trx_id,
    coa_id,
    debit,
    kredit,
    urutan,
    created_by,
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
        VALUES (%s, %s, %s, %s, %s, %s)
    """, (
        jurnal_trx_id,
        coa_id,
        debit,
        kredit,
        urutan,
        created_by
    ))


# =====================================================
# HELPER: UPDATE STATUS JURNAL
# =====================================================
def update_status_piutang_obat(
    jurnal_trx_id,
    error_list,
    cur
):

    cur.execute("""
        SELECT
            COALESCE(SUM(debit), 0),
            COALESCE(SUM(kredit), 0)
        FROM jurnal_rekening_detail
        WHERE jurnal_rekening_trx_id = %s
    """, (jurnal_trx_id,))

    saldo = cur.fetchone()

    total_debit = float(saldo[0] or 0)
    total_kredit = float(saldo[1] or 0)

    if round(total_debit, 2) != round(total_kredit, 2):
        error_list.append(
            "JURNAL_PIUTANG_OBAT_TIDAK_SEIMBANG"
        )

    status = (
        "DRAFT_INCOMPLETE"
        if error_list
        else "DRAFT_COMPLETE"
    )

    cur.execute("""
        UPDATE jurnal_rekening_trx
        SET
            status_jurnal = %s,
            error_message = %s,
            updated_at = NOW()
        WHERE jurnal_rekening_trx_id = %s
    """, (
        status,
        " | ".join(error_list) if error_list else None,
        jurnal_trx_id
    ))


# =====================================================
# INTERNAL: CREATE SATU JURNAL PIUTANG OBAT
# =====================================================
def create_jurnal_piutang_obat_item_internal(
    penjualan,
    detail,
    pajak_coa_id,
    created_by,
    cur
):

    detail_id = detail["obat_penjualan_detail_id"]

    subtotal = detail["subtotal"]
    ppn_rp = detail["ppn_rp"]

    pendapatan = subtotal - ppn_rp

    if subtotal < 0 or ppn_rp < 0 or pendapatan < 0:
        raise Exception(
            f"Nilai detail obat tidak valid: {detail_id}"
        )

    # ---------------------------------------------
    # MAPPING BERDASARKAN KATEGORI OBAT
    # ---------------------------------------------
    mapping = get_jurnal_piutang_obat_map(
        obat_kategori_id=detail["obat_kategori_id"],
        ruangan_id=penjualan["ruangan_farmasi_id"],
        cur=cur
    )

    error_list = []

    if not mapping:
        error_list.append(
            "MAPPING_PIUTANG_OBAT_NOT_FOUND_"
            f"KATEGORI_{detail['obat_kategori_id']}"
        )

    if ppn_rp > 0 and not pajak_coa_id:
        error_list.append(
            "MAPPING_PPN_KELUARAN_NOT_FOUND"
        )

    jurnal_jenis_id = get_jurnal_piutang_jenis_id(cur)

    # Satu jurnal untuk satu detail obat
    jurnal_trx_id, is_new = get_or_create_jurnal_piutang_header(
        jurnal_jenis_id=jurnal_jenis_id,
        source_table="obat_penjualan_detail",
        source_id=detail_id,
        tanggal=penjualan["tanggal"],
        created_by=created_by,
        cur=cur
    )

    # Sudah pernah dibuat, jangan gandakan detail
    if not is_new:
        return jurnal_trx_id

    # ---------------------------------------------
    # DEBIT PIUTANG PASIEN
    # ---------------------------------------------
    insert_detail_piutang_obat(
        jurnal_trx_id=jurnal_trx_id,
        coa_id=(
            mapping["coa_debit_id"]
            if mapping else None
        ),
        debit=subtotal,
        kredit=0,
        urutan=1,
        created_by=created_by,
        cur=cur
    )

    # ---------------------------------------------
    # KREDIT PENDAPATAN OBAT
    # ---------------------------------------------
    if pendapatan > 0:

        insert_detail_piutang_obat(
            jurnal_trx_id=jurnal_trx_id,
            coa_id=(
                mapping["coa_kredit_id"]
                if mapping else None
            ),
            debit=0,
            kredit=pendapatan,
            urutan=2,
            created_by=created_by,
            cur=cur
        )

    # ---------------------------------------------
    # KREDIT PPN KELUARAN
    # ---------------------------------------------
    if ppn_rp > 0:

        insert_detail_piutang_obat(
            jurnal_trx_id=jurnal_trx_id,
            coa_id=pajak_coa_id,
            debit=0,
            kredit=ppn_rp,
            urutan=3,
            created_by=created_by,
            cur=cur
        )

    update_status_piutang_obat(
        jurnal_trx_id,
        error_list,
        cur
    )

    return jurnal_trx_id


# =====================================================
# INTERNAL: CREATE JURNAL TUSLAH / EMBALASE
# SATU JURNAL UNTUK SATU KOMPONEN TAMBAHAN
# =====================================================
def create_jurnal_piutang_obat_tambahan_internal(
    penjualan,
    komponen,
    nilai,
    mapping,
    created_by,
    cur
):

    if nilai <= 0:
        return None

    error_list = []

    if not mapping:
        error_list.append(
            f"MAPPING_PIUTANG_{komponen.upper()}_NOT_FOUND"
        )

    jurnal_jenis_id = get_jurnal_piutang_jenis_id(cur)

    source_table = (
        "obat_penjualan_" + komponen.lower()
    )

    jurnal_trx_id, is_new = get_or_create_jurnal_piutang_header(
        jurnal_jenis_id=jurnal_jenis_id,
        source_table=source_table,
        source_id=penjualan["obat_penjualan_id"],
        tanggal=penjualan["tanggal"],
        created_by=created_by,
        cur=cur
    )

    if not is_new:
        return jurnal_trx_id

    # ---------------------------------------------
    # DEBIT PIUTANG PASIEN
    # ---------------------------------------------
    insert_detail_piutang_obat(
        jurnal_trx_id=jurnal_trx_id,
        coa_id=(
            mapping["coa_debit_id"]
            if mapping else None
        ),
        debit=nilai,
        kredit=0,
        urutan=1,
        created_by=created_by,
        cur=cur
    )

    # ---------------------------------------------
    # KREDIT PENDAPATAN TAMBAHAN
    # ---------------------------------------------
    insert_detail_piutang_obat(
        jurnal_trx_id=jurnal_trx_id,
        coa_id=(
            mapping["coa_kredit_id"]
            if mapping else None
        ),
        debit=0,
        kredit=nilai,
        urutan=2,
        created_by=created_by,
        cur=cur
    )

    update_status_piutang_obat(
        jurnal_trx_id,
        error_list,
        cur
    )

    return jurnal_trx_id


# =====================================================
# INTERNAL: CREATE JURNAL PIUTANG OBAT
# SATU JURNAL PER ITEM OBAT
# + TUSLAH DAN EMBALASE TERPISAH
# =====================================================
def create_jurnal_piutang_obat_internal(
    obat_penjualan_id,
    created_by,
    conn,
    cur
):

    # ---------------------------------------------
    # 1. AMBIL HEADER PENJUALAN
    # ---------------------------------------------
    penjualan = get_penjualan_obat_header(
        obat_penjualan_id,
        cur
    )

    if not penjualan:
        raise Exception(
            "Header penjualan obat tidak ditemukan"
        )

    if penjualan["grand_total"] <= 0:
        raise Exception(
            "Grand total penjualan tidak valid"
        )

    # ---------------------------------------------
    # 2. AMBIL DETAIL PENJUALAN
    # ---------------------------------------------
    details = get_detail_penjualan_obat_piutang(
        obat_penjualan_id,
        cur
    )

    if not details:
        raise Exception(
            "Detail penjualan obat tidak ditemukan"
        )

    # ---------------------------------------------
    # 3. VALIDASI GRAND TOTAL
    # ---------------------------------------------
    total_detail = sum(
        d["subtotal"] for d in details
    )

    total_ppn_detail = sum(
        d["ppn_rp"] for d in details
    )

    total_tambahan = (
        penjualan["total_tuslah"]
        + penjualan["total_embalase"]
    )

    total_hitung = total_detail + total_tambahan

    if round(total_hitung, 2) != round(
        penjualan["grand_total"], 2
    ):
        raise Exception(
            "Total detail obat + tuslah + embalase "
            "tidak sama dengan grand_total. "
            f"Detail={total_hitung}, "
            f"Grand Total={penjualan['grand_total']}"
        )

    if round(total_ppn_detail, 2) != round(
        penjualan["total_ppn"], 2
    ):
        raise Exception(
            "Total PPN detail tidak sama dengan total PPN header. "
            f"PPN detail={total_ppn_detail}, "
            f"PPN header={penjualan['total_ppn']}"
        )

    # ---------------------------------------------
    # 4. AMBIL MAPPING PPN
    # ---------------------------------------------
    pajak_coa_id = None

    if total_ppn_detail > 0:
        pajak_coa_id = get_jurnal_piutang_pajak_map(cur)

    # ---------------------------------------------
    # 5. MAPPING TAMBAHAN
    #    Mengikuti mapping kategori obat pertama
    # ---------------------------------------------
    mapping_tambahan = None

    for detail in details:

        mapping_tambahan = get_jurnal_piutang_obat_map(
            obat_kategori_id=detail["obat_kategori_id"],
            ruangan_id=penjualan["ruangan_farmasi_id"],
            cur=cur
        )

        if mapping_tambahan:
            break

    # ---------------------------------------------
    # 6. BUAT JURNAL PER ITEM OBAT
    # ---------------------------------------------
    jurnal_ids = []

    for detail in details:

        jurnal_id = create_jurnal_piutang_obat_item_internal(
            penjualan=penjualan,
            detail=detail,
            pajak_coa_id=pajak_coa_id,
            created_by=created_by,
            cur=cur
        )

        jurnal_ids.append(jurnal_id)

    # ---------------------------------------------
    # 7. JURNAL TUSLAH
    # ---------------------------------------------
    if penjualan["total_tuslah"] > 0:

        jurnal_id = create_jurnal_piutang_obat_tambahan_internal(
            penjualan=penjualan,
            komponen="tuslah",
            nilai=penjualan["total_tuslah"],
            mapping=mapping_tambahan,
            created_by=created_by,
            cur=cur
        )

        if jurnal_id:
            jurnal_ids.append(jurnal_id)

    # ---------------------------------------------
    # 8. JURNAL EMBALASE
    # ---------------------------------------------
    if penjualan["total_embalase"] > 0:

        jurnal_id = create_jurnal_piutang_obat_tambahan_internal(
            penjualan=penjualan,
            komponen="embalase",
            nilai=penjualan["total_embalase"],
            mapping=mapping_tambahan,
            created_by=created_by,
            cur=cur
        )

        if jurnal_id:
            jurnal_ids.append(jurnal_id)

    return jurnal_ids


# =====================================================
# API: CREATE JURNAL PIUTANG OBAT
# =====================================================
@jurnal_piutang_bp.route(
    "/piutang/obat",
    methods=["POST"]
)
def create_jurnal_piutang_obat():

    payload = request.get_json() or {}

    obat_penjualan_id = payload.get(
        "obat_penjualan_id"
    )

    if not obat_penjualan_id:
        return jsonify({
            "success": False,
            "message": "obat_penjualan_id wajib diisi"
        }), 400

    try:
        obat_penjualan_id = int(obat_penjualan_id)

        if obat_penjualan_id <= 0:
            raise ValueError()

    except (TypeError, ValueError):
        return jsonify({
            "success": False,
            "message": "obat_penjualan_id tidak valid"
        }), 400

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        penjualan = get_penjualan_obat_header(
            obat_penjualan_id,
            cur
        )

        if not penjualan:
            raise Exception(
                "Penjualan obat tidak ditemukan"
            )

        created_by = (
            payload.get("created_by")
            or penjualan["users_id"]
        )

        jurnal_ids = create_jurnal_piutang_obat_internal(
            obat_penjualan_id=obat_penjualan_id,
            created_by=created_by,
            conn=conn,
            cur=cur
        )

        conn.commit()

        return jsonify({
            "success": True,
            "message": "Jurnal PIUTANG_OBAT berhasil diproses",
            "obat_penjualan_id": obat_penjualan_id,
            "jumlah_jurnal": len(jurnal_ids),
            "jurnal_rekening_trx_ids": jurnal_ids
        })

    except Exception as e:

        if conn:
            conn.rollback()

        current_app.logger.exception(
            "Gagal membuat jurnal PIUTANG_OBAT"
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
# HELPER: MAPPING JURNAL PENJUALAN TAMBAHAN
# TABEL: jurnal_penjualan_tambahan_map
# =====================================================
def get_jurnal_penjualan_tambahan_map(
    komponen,
    ruangan_id,
    cur
):
    transaksi = komponen.upper()

    if transaksi not in ("TUSLAH", "EMBALASE"):
        raise Exception(
            "Jenis transaksi tambahan tidak valid"
        )

    jurnal_jenis_id = get_jurnal_piutang_jenis_id(cur)

    cur.execute("""
        SELECT jurnal_coa_id
        FROM jurnal_penjualan_tambahan_map
        WHERE transaksi_penjualan_tambahan = %s
          AND ruangan_id = %s
          AND jurnal_jenis_id = %s
          AND status = TRUE
        LIMIT 1
    """, (
        transaksi,
        ruangan_id,
        jurnal_jenis_id
    ))

    row = cur.fetchone()

    if not row:
        return None

    return {
        "coa_kredit_id": row[0]
    }



# =====================================================
# INTERNAL: CREATE JURNAL TUSLAH / EMBALASE
# DEBIT  : PIUTANG PASIEN
# KREDIT : PENDAPATAN TUSLAH / EMBALASE
# =====================================================
def create_jurnal_piutang_obat_tambahan_internal(
    penjualan,
    komponen,
    nilai,
    mapping_debit,
    mapping_kredit,
    created_by,
    cur
):

    if nilai <= 0:
        return None

    error_list = []

    if not mapping_debit:
        error_list.append(
            "MAPPING_PIUTANG_OBAT_NOT_FOUND"
        )

    if not mapping_kredit:
        error_list.append(
            f"MAPPING_PIUTANG_{komponen.upper()}_NOT_FOUND"
        )

    jurnal_jenis_id = get_jurnal_piutang_jenis_id(cur)

    source_table = (
        "obat_penjualan_" + komponen.lower()
    )

    jurnal_trx_id, is_new = get_or_create_jurnal_piutang_header(
        jurnal_jenis_id=jurnal_jenis_id,
        source_table=source_table,
        source_id=penjualan["obat_penjualan_id"],
        tanggal=penjualan["tanggal"],
        created_by=created_by,
        cur=cur
    )

    if not is_new:
        return jurnal_trx_id

    # ---------------------------------------------
    # DEBIT PIUTANG PASIEN
    # ---------------------------------------------
    insert_detail_piutang_obat(
        jurnal_trx_id=jurnal_trx_id,
        coa_id=(
            mapping_debit["coa_debit_id"]
            if mapping_debit else None
        ),
        debit=nilai,
        kredit=0,
        urutan=1,
        created_by=created_by,
        cur=cur
    )

    # ---------------------------------------------
    # KREDIT PENDAPATAN TUSLAH / EMBALASE
    # ---------------------------------------------
    insert_detail_piutang_obat(
        jurnal_trx_id=jurnal_trx_id,
        coa_id=(
            mapping_kredit["coa_kredit_id"]
            if mapping_kredit else None
        ),
        debit=0,
        kredit=nilai,
        urutan=2,
        created_by=created_by,
        cur=cur
    )

    update_status_piutang_obat(
        jurnal_trx_id,
        error_list,
        cur
    )

    return jurnal_trx_id

# =====================================================
# HELPER: COA DEBIT PIUTANG OBAT UMUM
# TANPA FILTER KATEGORI OBAT
# =====================================================
def get_jurnal_piutang_obat_debit_umum(ruangan_id, cur):

    cur.execute("""
        SELECT DISTINCT
            jpm.jurnal_coa_debit_id
        FROM jurnal_persediaan_map jpm
        JOIN jurnal_jenis_mst jj
            ON jj.jurnal_jenis_id = jpm.jurnal_jenis_id
        WHERE jpm.transaksi_persediaan_id = 2
          AND jpm.ruangan_id = %s
          AND jj.jurnal_jenis_kode = 'PIUTANG'
          AND jpm.status = TRUE
          AND jpm.jurnal_coa_debit_id IS NOT NULL
        ORDER BY jpm.jurnal_coa_debit_id
        LIMIT 1
    """, (ruangan_id,))

    row = cur.fetchone()

    if not row:
        return None

    return {
        "coa_debit_id": row[0]
    }

# =====================================================
# INTERNAL: CREATE JURNAL PIUTANG OBAT
# SATU JURNAL PER ITEM OBAT
# + TUSLAH DAN EMBALASE TERPISAH
# =====================================================
def create_jurnal_piutang_obat_internal(
    obat_penjualan_id,
    created_by,
    conn,
    cur
):

    # ---------------------------------------------
    # 1. AMBIL HEADER PENJUALAN
    # ---------------------------------------------
    penjualan = get_penjualan_obat_header(
        obat_penjualan_id,
        cur
    )

    if not penjualan:
        raise Exception(
            "Header penjualan obat tidak ditemukan"
        )

    if penjualan["grand_total"] <= 0:
        raise Exception(
            "Grand total penjualan tidak valid"
        )

    # ---------------------------------------------
    # 2. AMBIL DETAIL PENJUALAN
    # ---------------------------------------------
    details = get_detail_penjualan_obat_piutang(
        obat_penjualan_id,
        cur
    )

    if not details:
        raise Exception(
            "Detail penjualan obat tidak ditemukan"
        )

    # ---------------------------------------------
    # 3. VALIDASI GRAND TOTAL
    # ---------------------------------------------
    total_detail = sum(
        d["subtotal"] for d in details
    )

    total_ppn_detail = sum(
        d["ppn_rp"] for d in details
    )

    total_tambahan = (
        penjualan["total_tuslah"]
        + penjualan["total_embalase"]
    )

    total_hitung = total_detail + total_tambahan

    if round(total_hitung, 2) != round(
        penjualan["grand_total"], 2
    ):
        raise Exception(
            "Total detail obat + tuslah + embalase "
            "tidak sama dengan grand_total. "
            f"Detail={total_hitung}, "
            f"Grand Total={penjualan['grand_total']}"
        )

    if round(total_ppn_detail, 2) != round(
        penjualan["total_ppn"], 2
    ):
        raise Exception(
            "Total PPN detail tidak sama dengan total PPN header. "
            f"PPN detail={total_ppn_detail}, "
            f"PPN header={penjualan['total_ppn']}"
        )

    # ---------------------------------------------
    # 4. AMBIL MAPPING PPN
    # ---------------------------------------------
    pajak_coa_id = None

    if total_ppn_detail > 0:
        pajak_coa_id = get_jurnal_piutang_pajak_map(cur)

    # ---------------------------------------------
    # 5. AMBIL COA DEBIT PIUTANG UMUM
    #    TANPA BERGANTUNG KATEGORI OBAT
    # ---------------------------------------------
    mapping_debit_tambahan = get_jurnal_piutang_obat_debit_umum(
        ruangan_id=penjualan["ruangan_farmasi_id"],
        cur=cur
    )

    # ---------------------------------------------
    # 6. BUAT JURNAL PER ITEM OBAT
    # ---------------------------------------------
    jurnal_ids = []

    for detail in details:

        jurnal_id = create_jurnal_piutang_obat_item_internal(
            penjualan=penjualan,
            detail=detail,
            pajak_coa_id=pajak_coa_id,
            created_by=created_by,
            cur=cur
        )

        jurnal_ids.append(jurnal_id)

    # ---------------------------------------------
    # 7. JURNAL TUSLAH
    # ---------------------------------------------
    if penjualan["total_tuslah"] > 0:

        mapping_kredit_tuslah = get_jurnal_penjualan_tambahan_map(
            komponen="TUSLAH",
            ruangan_id=penjualan["ruangan_farmasi_id"],
            cur=cur
        )

        jurnal_id = create_jurnal_piutang_obat_tambahan_internal(
            penjualan=penjualan,
            komponen="tuslah",
            nilai=penjualan["total_tuslah"],
            mapping_debit=mapping_debit_tambahan,
            mapping_kredit=mapping_kredit_tuslah,
            created_by=created_by,
            cur=cur
        )

        if jurnal_id:
            jurnal_ids.append(jurnal_id)

    # ---------------------------------------------
    # 8. JURNAL EMBALASE
    # ---------------------------------------------
    if penjualan["total_embalase"] > 0:

        mapping_kredit_embalase = get_jurnal_penjualan_tambahan_map(
            komponen="EMBALASE",
            ruangan_id=penjualan["ruangan_farmasi_id"],
            cur=cur
        )

        jurnal_id = create_jurnal_piutang_obat_tambahan_internal(
            penjualan=penjualan,
            komponen="embalase",
            nilai=penjualan["total_embalase"],
            mapping_debit=mapping_debit_tambahan,
            mapping_kredit=mapping_kredit_embalase,
            created_by=created_by,
            cur=cur
        )

        if jurnal_id:
            jurnal_ids.append(jurnal_id)

    return jurnal_ids
