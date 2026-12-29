from flask import Blueprint, request, jsonify
from extensions.db import get_db

jurnal_persediaan_bp = Blueprint(
    "jurnal_persediaan_bp",
    __name__,
    url_prefix="/api/akuntansi/jurnal"
)

def create_jurnal_persediaan_internal(
    source_table,
    source_id,
    created_by,
    conn,
    cur
):

    # =====================================================
    # 1. AMBIL DETAIL PENERIMAAN OBAT
    # =====================================================
    penerimaan_detail = get_penerimaan_detail(
        source_id,
        conn,
        cur
    )

    if not penerimaan_detail:
        raise Exception(
            "Data penerimaan_detail tidak ditemukan"
        )

    # =====================================================
    # 2. BUAT HEADER JURNAL
    # =====================================================
    jurnal_trx_id = insert_jurnal_trx(
        jurnal_jenis_kode="PERSEDIAAN",
        source_table=source_table,
        source_id=source_id,
        tanggal_jurnal=penerimaan_detail["tanggal_masuk"],
        created_by=created_by,
        conn=conn,
        cur=cur
    )

    # =====================================================
    # 3. CEK HEADER DAN STATUS JURNAL
    # =====================================================
    if jurnal_trx_id is None:

        cur.execute("""
            SELECT
                jurnal_rekening_trx_id,
                jurnal_jenis_id,
                status_jurnal
            FROM jurnal_rekening_trx
            WHERE source_table = %s
              AND source_id = %s
              AND jurnal_jenis_id = (
                  SELECT jurnal_jenis_id
                  FROM jurnal_jenis_mst
                  WHERE jurnal_jenis_kode = 'PERSEDIAAN'
                  LIMIT 1
              )
            LIMIT 1
            FOR UPDATE
        """, (
            source_table,
            source_id
        ))

        existing = cur.fetchone()

        if not existing:
            raise Exception(
                "Header jurnal sudah terdeteksi "
                "tetapi tidak ditemukan"
            )

        jurnal_trx_id = existing[0]
        jurnal_jenis_id = existing[1]
        status_existing = existing[2]

        # =============================================
        # JURNAL SUDAH POSTED
        # TIDAK BOLEH DIUBAH
        # =============================================
        if status_existing == "POSTED":
            return jurnal_trx_id

        # =============================================
        # JURNAL SUDAH COMPLETE
        # TIDAK PERLU DIBUAT ULANG
        # =============================================
        if status_existing == "DRAFT_COMPLETE":
            return jurnal_trx_id

        # =============================================
        # JURNAL INCOMPLETE
        # AKAN DIVALIDASI DAN DIBUAT ULANG
        # =============================================
        if status_existing != "DRAFT_INCOMPLETE":
            raise Exception(
                f"Status jurnal tidak dapat diproses: "
                f"{status_existing}"
            )

        # Hapus detail lama agar tidak duplikat.
        # Header jurnal tetap dipertahankan.
        cur.execute("""
            DELETE FROM jurnal_rekening_detail
            WHERE jurnal_rekening_trx_id = %s
        """, (jurnal_trx_id,))

    else:

        # =============================================
        # HEADER BARU
        # AMBIL JENIS JURNAL
        # =============================================
        cur.execute("""
            SELECT jurnal_jenis_id
            FROM jurnal_rekening_trx
            WHERE jurnal_rekening_trx_id = %s
            FOR UPDATE
        """, (jurnal_trx_id,))

        row_jenis = cur.fetchone()

        if not row_jenis:
            raise Exception(
                "Jenis jurnal tidak ditemukan"
            )

        jurnal_jenis_id = row_jenis[0]

    # =====================================================
    # 4. AMBIL MAPPING PERSEDIAAN
    # SESUAI JENIS JURNAL, KATEGORI DAN RUANGAN
    # =====================================================
    mapping = get_jurnal_persediaan_map(
        transaksi_persediaan_id=1,
        obat_kategori_id=penerimaan_detail["obat_kategori_id"],
        ruangan_id=penerimaan_detail["ruangan_id"],
        conn=conn,
        cur=cur,
        jurnal_jenis_id=jurnal_jenis_id
    )

    # =====================================================
    # 5. AMBIL MAPPING PAJAK
    # =====================================================
    pajak_map = get_jurnal_pajak_map(
        transaksi_persediaan_id=1,
        conn=conn,
        cur=cur
    )

    # =====================================================
    # 6. HITUNG NILAI JURNAL
    # =====================================================
    nilai_ppn = float(
        penerimaan_detail["ppn_rp"] or 0
    )

    subtotal = float(
        penerimaan_detail["subtotal"] or 0
    )

    nilai_barang = subtotal - nilai_ppn

    if subtotal < 0 or nilai_ppn < 0 or nilai_ppn > subtotal:
        raise Exception(
            "Nilai penerimaan atau PPN tidak valid"
        )

    # =====================================================
    # 7. VALIDASI MAPPING
    # =====================================================
    status_jurnal = "DRAFT_COMPLETE"
    error_list = []

    mapping_valid = (
        mapping is not None
        and mapping.get("coa_debit_id") is not None
        and mapping.get("coa_kredit_id") is not None
    )

    pajak_valid = (
        pajak_map is not None
        and pajak_map.get("coa_id") is not None
    )

    if not mapping_valid:
        status_jurnal = "DRAFT_INCOMPLETE"
        error_list.append(
            "MAPPING_PERSEDIAAN_NOT_FOUND"
        )

    if nilai_ppn > 0 and not pajak_valid:
        status_jurnal = "DRAFT_INCOMPLETE"
        error_list.append(
            "MAPPING_PAJAK_NOT_FOUND"
        )

    # =====================================================
    # 8. JURNAL TANPA PPN
    # =====================================================
    if nilai_ppn <= 0:

        insert_jurnal_detail(
            jurnal_trx_id=jurnal_trx_id,
            nilai=subtotal,
            created_by=created_by,
            conn=conn,
            cur=cur,
            coa_debit_id=(
                mapping["coa_debit_id"]
                if mapping_valid else None
            ),
            coa_kredit_id=(
                mapping["coa_kredit_id"]
                if mapping_valid else None
            )
        )

    # =====================================================
    # 9. JURNAL DENGAN PPN
    # =====================================================
    else:

        # DEBIT PERSEDIAAN
        insert_jurnal_detail_row(
            jurnal_trx_id=jurnal_trx_id,
            jurnal_coa_id=(
                mapping["coa_debit_id"]
                if mapping_valid else None
            ),
            debit=nilai_barang,
            kredit=0,
            urutan=1,
            created_by=created_by,
            conn=conn,
            cur=cur
        )

        # DEBIT PPN MASUKAN
        insert_jurnal_detail_row(
            jurnal_trx_id=jurnal_trx_id,
            jurnal_coa_id=(
                pajak_map["coa_id"]
                if pajak_valid else None
            ),
            debit=nilai_ppn,
            kredit=0,
            urutan=2,
            created_by=created_by,
            conn=conn,
            cur=cur
        )

        # KREDIT HUTANG SUPPLIER
        insert_jurnal_detail_row(
            jurnal_trx_id=jurnal_trx_id,
            jurnal_coa_id=(
                mapping["coa_kredit_id"]
                if mapping_valid else None
            ),
            debit=0,
            kredit=subtotal,
            urutan=3,
            created_by=created_by,
            conn=conn,
            cur=cur
        )

    # =====================================================
    # 10. UPDATE STATUS JURNAL
    # =====================================================
    update_jurnal_status(
        jurnal_trx_id,
        status=status_jurnal,
        conn=conn,
        cur=cur,
        error_message=(
            " | ".join(error_list)
            if error_list else None
        )
    )

    return jurnal_trx_id


# =====================================================
# HELPER: Ambil penerimaan_detail
# =====================================================
def get_penerimaan_detail(
    penerimaan_detail_id,
    conn,
    cur
):
    cur.execute("""
        SELECT
            pd.penerimaan_detail_id,
            pd.sub_total,
            pd.ppn_rp,
            p.ruangan_id,
            p.tanggal_masuk,
            o.obat_kategori_id
        FROM penerimaan_obat_detail pd
        JOIN penerimaan_obat_trx p
            ON p.penerimaan_id = pd.penerimaan_id
        JOIN obat_mst o
            ON o.obat_id = pd.obat_id
        WHERE pd.penerimaan_detail_id = %s
    """, (penerimaan_detail_id,))

    row = cur.fetchone()

    if not row:
        return None

    return {
        "penerimaan_detail_id": row[0],
        "subtotal": float(row[1] or 0),
        "ppn_rp": float(row[2] or 0),
        "ruangan_id": row[3],
        "tanggal_masuk": row[4],
        "obat_kategori_id": row[5]
    }

# =====================================================
# HELPER: Insert HEADER jurnal
# Anti duplikasi jurnal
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
        raise Exception("Jurnal jenis tidak ditemukan")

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

    # None berarti jurnal sudah pernah dibuat
    if not result:
        return None

    return result[0]


# =====================================================
# HELPER: AMBIL MAPPING JURNAL PERSEDIAAN
# =====================================================
def get_jurnal_persediaan_map(
    transaksi_persediaan_id,
    obat_kategori_id,
    ruangan_id,
    conn,
    cur,
    jurnal_jenis_id=None
):

    query = """
        SELECT
            jpm.jurnal_coa_debit_id,
            jpm.jurnal_coa_kredit_id
        FROM jurnal_persediaan_map jpm
        WHERE jpm.transaksi_persediaan_id = %s
          AND jpm.obat_kategori_id = %s
          AND jpm.ruangan_id = %s
          AND jpm.status = TRUE
    """

    params = [
        transaksi_persediaan_id,
        obat_kategori_id,
        ruangan_id
    ]

    if jurnal_jenis_id is not None:
        query += """
            AND jpm.jurnal_jenis_id = %s
        """
        params.append(jurnal_jenis_id)

    query += """
        ORDER BY jpm.jurnal_persediaan_map_id DESC
        LIMIT 1
    """

    cur.execute(query, tuple(params))

    row = cur.fetchone()

    if not row:
        return None

    return {
        "coa_debit_id": row[0],
        "coa_kredit_id": row[1]
    }


# =====================================================
# HELPER: Ambil mapping pajak
# =====================================================
def get_jurnal_pajak_map(
    transaksi_persediaan_id,
    conn,
    cur
):

    cur.execute("""
        SELECT
            jurnal_coa_id
        FROM jurnal_pajak_map
        WHERE transaksi_persediaan_id = %s
          AND status = TRUE
        LIMIT 1
    """, (
        transaksi_persediaan_id,
    ))

    row = cur.fetchone()

    if not row:
        return None

    return {
        "coa_id": row[0]
    }


# =====================================================
# HELPER: Update status jurnal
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
# HELPER: Insert DETAIL jurnal
# =====================================================
def insert_jurnal_detail(
    jurnal_trx_id,
    nilai,
    created_by,
    conn,
    cur,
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
        VALUES (%s,%s,%s,0,1,%s)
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
        VALUES (%s,%s,0,%s,2,%s)
    """, (
        jurnal_trx_id,
        coa_kredit_id,
        nilai,
        created_by
    ))


# =====================================================
# HELPER: Insert 1 Row Jurnal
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
# API: CREATE JURNAL PERSEDIAAN
# =====================================================
@jurnal_persediaan_bp.route("/persediaan", methods=["POST"])
def create_jurnal_persediaan():

    payload = request.get_json() or {}

    source_table = payload.get("source_table")
    source_id = payload.get("source_id")
    created_by = payload.get("created_by", "SYSTEM")

    if not source_table or not source_id:
        return jsonify({
            "success": False,
            "message": "source_table dan source_id wajib diisi"
        }), 400

    conn = get_db()
    cur = conn.cursor()

    try:

        jurnal_trx_id = create_jurnal_persediaan_internal(
            source_table=source_table,
            source_id=source_id,
            created_by=created_by,
            conn=conn,
            cur=cur
        )

        conn.commit()

        return jsonify({
            "success": True,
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




# =====================================================
# HELPER: Ambil detail penjualan E-Resep
# =====================================================
def get_penjualan_obat_detail(
    obat_penjualan_detail_id,
    conn,
    cur
):
    cur.execute("""
        SELECT
            d.obat_penjualan_detail_id,
            p.tanggal_penjualan,
            p.ruangan_farmasi_id,
            p.users_id,
            o.obat_kategori_id
        FROM obat_penjualan_detail d
        JOIN obat_penjualan_trx p
            ON p.obat_penjualan_id = d.obat_penjualan_id
        JOIN obat_mst o
            ON o.obat_id = d.obat_id
        WHERE d.obat_penjualan_detail_id = %s
    """, (obat_penjualan_detail_id,))

    row = cur.fetchone()

    if not row:
        return None

    return {
        "obat_penjualan_detail_id": row[0],
        "tanggal": row[1],
        "ruangan_farmasi_id": row[2],
        "users_id": row[3],
        "obat_kategori_id": row[4]
    }


# =====================================================
# HELPER: Ambil HPP Aktual FIFO
# =====================================================
def get_hpp_fifo_penjualan(
    obat_penjualan_detail_id,
    conn,
    cur
):
    cur.execute("""
        SELECT
            COALESCE(
                SUM(qty_keluar * harga_beli),
                0
            ) AS total_hpp
        FROM obat_batch_keluar
        WHERE obat_penjualan_detail_id = %s
    """, (obat_penjualan_detail_id,))

    row = cur.fetchone()

    return float(row[0] or 0)


# =====================================================
# INTERNAL: CREATE JURNAL PERSEDIAAN PENJUALAN
# =====================================================
def create_jurnal_persediaan_penjualan_internal(
    obat_penjualan_detail_id,
    created_by,
    conn,
    cur
):
    # =================================================
    # AMBIL DETAIL PENJUALAN
    # =================================================
    penjualan = get_penjualan_obat_detail(
        obat_penjualan_detail_id,
        conn,
        cur
    )

    if not penjualan:
        raise Exception("Detail penjualan obat tidak ditemukan")

    # =================================================
    # HITUNG HPP BERDASARKAN FIFO
    # =================================================
    total_hpp = get_hpp_fifo_penjualan(
        obat_penjualan_detail_id,
        conn,
        cur
    )

    if total_hpp <= 0:
        raise Exception(
            "HPP FIFO tidak ditemukan untuk detail penjualan ini"
        )

    # =================================================
    # BUAT HEADER JURNAL
    # =================================================
    source_table = "obat_penjualan_detail"

    jurnal_trx_id = insert_jurnal_trx(
        jurnal_jenis_kode="PERSEDIAAN",
        source_table=source_table,
        source_id=obat_penjualan_detail_id,
        tanggal_jurnal=penjualan["tanggal"],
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
            WHERE jj.jurnal_jenis_kode = 'PERSEDIAAN'
              AND jrt.source_table = %s
              AND jrt.source_id = %s
            LIMIT 1
        """, (
            source_table,
            obat_penjualan_detail_id
        ))

        existing = cur.fetchone()

        if not existing:
            raise Exception(
                "Jurnal sudah terdeteksi tetapi header tidak ditemukan"
            )

        return existing[0]

    # =================================================
    # AMBIL MAPPING PERSEDIAAN PENJUALAN
    # transaksi_persediaan_id = 2 (PENJUALAN)
    # =================================================
    mapping = get_jurnal_persediaan_map(
        transaksi_persediaan_id=2,
        obat_kategori_id=penjualan["obat_kategori_id"],
        ruangan_id=penjualan["ruangan_farmasi_id"],
        conn=conn,
        cur=cur
    )

    status_jurnal = "DRAFT_COMPLETE"
    error_list = []

    if not mapping:
        status_jurnal = "DRAFT_INCOMPLETE"
        error_list.append("MAPPING_PERSEDIAAN_PENJUALAN_NOT_FOUND")

    # =================================================
    # DEBIT HPP
    # KREDIT PERSEDIAAN
    # =================================================
    insert_jurnal_detail(
        jurnal_trx_id=jurnal_trx_id,
        nilai=total_hpp,
        created_by=created_by,
        conn=conn,
        cur=cur,
        coa_debit_id=(
            mapping["coa_debit_id"]
            if mapping else None
        ),
        coa_kredit_id=(
            mapping["coa_kredit_id"]
            if mapping else None
        )
    )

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
# API: CREATE JURNAL PERSEDIAAN PENJUALAN E-RESEP
# =====================================================
@jurnal_persediaan_bp.route(
    "/persediaan/penjualan",
    methods=["POST"]
)
def create_jurnal_persediaan_penjualan():

    payload = request.get_json() or {}

    obat_penjualan_detail_id = payload.get(
        "obat_penjualan_detail_id"
    )

    if not obat_penjualan_detail_id:
        return jsonify({
            "success": False,
            "message": "obat_penjualan_detail_id wajib diisi"
        }), 400

    conn = get_db()
    cur = conn.cursor()

    try:
        # Ambil user dari data penjualan
        penjualan = get_penjualan_obat_detail(
            obat_penjualan_detail_id,
            conn,
            cur
        )

        if not penjualan:
            raise Exception("Detail penjualan obat tidak ditemukan")

        created_by = payload.get("created_by") or penjualan["users_id"]

        jurnal_trx_id = create_jurnal_persediaan_penjualan_internal(
            obat_penjualan_detail_id=obat_penjualan_detail_id,
            created_by=created_by,
            conn=conn,
            cur=cur
        )

        conn.commit()

        return jsonify({
            "success": True,
            "message": "Jurnal persediaan penjualan berhasil diproses",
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



# =====================================================
# HELPER: AMBIL HEADER MUTASI
# =====================================================
def get_mutasi_header(
    mutasi_id,
    conn,
    cur
):
    cur.execute("""
        SELECT
            mutasi_id,
            tanggal_mutasi,
            ruangan_asal_id,
            ruangan_tujuan_id,
            users_id
        FROM obat_mutasi_trx
        WHERE mutasi_id = %s
          AND status = TRUE
        LIMIT 1
    """, (mutasi_id,))

    row = cur.fetchone()

    if not row:
        return None

    return {
        "mutasi_id": row[0],
        "tanggal_mutasi": row[1],
        "ruangan_asal_id": row[2],
        "ruangan_tujuan_id": row[3],
        "users_id": row[4]
    }


# =====================================================
# HELPER: AMBIL NILAI FIFO MUTASI PER BARANG
# Sumber: obat_batch_mutasi
# Satu mutasi_detail_id = satu barang dalam transaksi
# =====================================================
def get_nilai_mutasi_fifo(
    mutasi_id,
    conn,
    cur
):
    cur.execute("""
        SELECT
            md.mutasi_detail_id,
            md.obat_id,
            o.obat_kategori_id,
            COALESCE(
                SUM(
                    bm.qty_mutasi * bm.harga_beli
                ),
                0
            ) AS total_nilai
        FROM obat_mutasi_detail md
        JOIN obat_mst o
            ON o.obat_id = md.obat_id
        JOIN obat_batch_mutasi bm
            ON bm.mutasi_detail_id = md.mutasi_detail_id
        WHERE md.mutasi_id = %s
        GROUP BY
            md.mutasi_detail_id,
            md.obat_id,
            o.obat_kategori_id
        ORDER BY
            md.mutasi_detail_id
    """, (mutasi_id,))

    rows = cur.fetchall()

    return [
        {
            "mutasi_detail_id": row[0],
            "obat_id": row[1],
            "obat_kategori_id": row[2],
            "total_nilai": float(row[3] or 0)
        }
        for row in rows
    ]

# =====================================================
# INTERNAL:
# CREATE JURNAL PERSEDIAAN MUTASI
# =====================================================
def create_jurnal_persediaan_mutasi_internal(
    mutasi_id,
    created_by,
    conn,
    cur
):

    # =================================================
    # 1. AMBIL HEADER MUTASI
    # =================================================
    mutasi = get_mutasi_header(
        mutasi_id,
        conn,
        cur
    )

    if not mutasi:
        raise Exception(
            "Data header mutasi tidak ditemukan"
        )

    ruangan_asal_id = mutasi["ruangan_asal_id"]
    ruangan_tujuan_id = mutasi["ruangan_tujuan_id"]

    if ruangan_asal_id == ruangan_tujuan_id:
        raise Exception(
            "Ruangan asal dan tujuan tidak boleh sama"
        )

    # =================================================
    # 2. AMBIL NILAI FIFO PER BARANG
    # =================================================
    detail_mutasi = get_nilai_mutasi_fifo(
        mutasi_id,
        conn,
        cur
    )

    if not detail_mutasi:
        raise Exception(
            "Log FIFO mutasi tidak ditemukan"
        )

    total_nilai = sum(
        item["total_nilai"]
        for item in detail_mutasi
    )

    if total_nilai <= 0:
        raise Exception(
            "Total nilai FIFO mutasi tidak valid"
        )

    # =================================================
    # 3. BUAT HEADER JURNAL
    # =================================================
    source_table = "obat_mutasi_trx"

    jurnal_trx_id = insert_jurnal_trx(
        jurnal_jenis_kode="PERSEDIAAN",
        source_table=source_table,
        source_id=mutasi_id,
        tanggal_jurnal=mutasi["tanggal_mutasi"],
        created_by=created_by,
        conn=conn,
        cur=cur
    )

    # =================================================
    # 4. CEK JURNAL DUPLIKAT
    # =================================================
    if jurnal_trx_id is None:

        cur.execute("""
            SELECT jrt.jurnal_rekening_trx_id
            FROM jurnal_rekening_trx jrt
            JOIN jurnal_jenis_mst jj
                ON jj.jurnal_jenis_id = jrt.jurnal_jenis_id
            WHERE jj.jurnal_jenis_kode = 'PERSEDIAAN'
              AND jrt.source_table = %s
              AND jrt.source_id = %s
            LIMIT 1
        """, (
            source_table,
            mutasi_id
        ))

        existing = cur.fetchone()

        if not existing:
            raise Exception(
                "Jurnal mutasi sudah terdeteksi "
                "tetapi header tidak ditemukan"
            )

        return existing[0]

    # =================================================
    # 5. AMBIL JENIS JURNAL
    # =================================================
    cur.execute("""
        SELECT jurnal_jenis_id
        FROM jurnal_rekening_trx
        WHERE jurnal_rekening_trx_id = %s
        LIMIT 1
    """, (jurnal_trx_id,))

    row_jenis = cur.fetchone()

    if not row_jenis:
        raise Exception(
            "Jenis jurnal tidak ditemukan"
        )

    jurnal_jenis_id = row_jenis[0]

    # =================================================
    # 6. PROSES MAPPING DAN DETAIL PER BARANG
    # =================================================
    status_jurnal = "DRAFT_COMPLETE"
    error_list = []
    urutan = 1

    for item in detail_mutasi:

        mutasi_detail_id = item["mutasi_detail_id"]
        obat_id = item["obat_id"]
        kategori_id = item["obat_kategori_id"]
        nilai = item["total_nilai"]

        if nilai <= 0:
            continue

        # =============================================
        # MAPPING MASUK
        # ID 4 = MUTASI MASUK
        # RUANGAN TUJUAN
        # COA DEBIT
        # =============================================
        mapping_masuk = get_jurnal_persediaan_map(
            transaksi_persediaan_id=4,
            obat_kategori_id=kategori_id,
            ruangan_id=ruangan_tujuan_id,
            conn=conn,
            cur=cur,
            jurnal_jenis_id=jurnal_jenis_id
        )

        # =============================================
        # MAPPING KELUAR
        # ID 5 = MUTASI KELUAR
        # RUANGAN ASAL
        # COA KREDIT
        # =============================================
        mapping_keluar = get_jurnal_persediaan_map(
            transaksi_persediaan_id=5,
            obat_kategori_id=kategori_id,
            ruangan_id=ruangan_asal_id,
            conn=conn,
            cur=cur,
            jurnal_jenis_id=jurnal_jenis_id
        )

        coa_debit_id = (
            mapping_masuk["coa_debit_id"]
            if mapping_masuk else None
        )

        coa_kredit_id = (
            mapping_keluar["coa_kredit_id"]
            if mapping_keluar else None
        )

        # =============================================
        # VALIDASI MAPPING
        # =============================================
        if not coa_debit_id:

            status_jurnal = "DRAFT_INCOMPLETE"

            error_list.append(
                f"MAPPING_MUTASI_MASUK_NOT_FOUND:"
                f"DETAIL_{mutasi_detail_id}:"
                f"OBAT_{obat_id}:"
                f"KATEGORI_{kategori_id}:"
                f"RUANGAN_{ruangan_tujuan_id}"
            )

        if not coa_kredit_id:

            status_jurnal = "DRAFT_INCOMPLETE"

            error_list.append(
                f"MAPPING_MUTASI_KELUAR_NOT_FOUND:"
                f"DETAIL_{mutasi_detail_id}:"
                f"OBAT_{obat_id}:"
                f"KATEGORI_{kategori_id}:"
                f"RUANGAN_{ruangan_asal_id}"
            )

        # =============================================
        # DETAIL DEBIT
        # PERSEDIAAN RUANGAN TUJUAN
        # =============================================
        insert_jurnal_detail_row(
            jurnal_trx_id=jurnal_trx_id,
            jurnal_coa_id=coa_debit_id,
            debit=nilai,
            kredit=0,
            urutan=urutan,
            created_by=created_by,
            conn=conn,
            cur=cur
        )

        urutan += 1

        # =============================================
        # DETAIL KREDIT
        # PERSEDIAAN RUANGAN ASAL
        # =============================================
        insert_jurnal_detail_row(
            jurnal_trx_id=jurnal_trx_id,
            jurnal_coa_id=coa_kredit_id,
            debit=0,
            kredit=nilai,
            urutan=urutan,
            created_by=created_by,
            conn=conn,
            cur=cur
        )

        urutan += 1

    # =================================================
    # 7. UPDATE STATUS JURNAL
    # BATASI ERROR MESSAGE MAKSIMAL 255 KARAKTER
    # =================================================

    error_message = None

    if error_list:
        error_message = " | ".join(error_list)

        if len(error_message) > 255:
            error_message = error_message[:252] + "..."

    update_jurnal_status(
        jurnal_trx_id,
        status=status_jurnal,
        conn=conn,
        cur=cur,
        error_message=error_message
    )

    return jurnal_trx_id


# =====================================================
# API: CREATE JURNAL PERSEDIAAN MUTASI
# =====================================================
@jurnal_persediaan_bp.route(
    "/persediaan/mutasi",
    methods=["POST"]
)
def create_jurnal_persediaan_mutasi():

    payload = request.get_json() or {}

    mutasi_id = payload.get("mutasi_id")

    if not mutasi_id:
        return jsonify({
            "success": False,
            "message": "mutasi_id wajib diisi"
        }), 400

    conn = get_db()
    cur = conn.cursor()

    try:

        # =============================================
        # AMBIL HEADER MUTASI
        # =============================================
        mutasi = get_mutasi_header(
            mutasi_id,
            conn,
            cur
        )

        if not mutasi:
            raise Exception(
                "Data mutasi tidak ditemukan"
            )

        created_by = mutasi["users_id"]

        # =============================================
        # PROSES JURNAL
        # =============================================
        jurnal_trx_id = (
            create_jurnal_persediaan_mutasi_internal(
                mutasi_id=mutasi_id,
                created_by=created_by,
                conn=conn,
                cur=cur
            )
        )

        conn.commit()

        return jsonify({
            "success": True,
            "message": "Jurnal persediaan mutasi berhasil diproses",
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


# =====================================================
# HELPER: AMBIL HEADER PEMAKAIAN RUANGAN
# =====================================================
def get_pemakaian_ruangan_header(
    pemakaian_id,
    conn,
    cur
):
    cur.execute("""
        SELECT
            obat_pemakaian_ruangan_id,
            tanggal_pemakaian,
            ruangan_id,
            users_id
        FROM obat_pemakaian_ruangan_trx
        WHERE obat_pemakaian_ruangan_id = %s
          AND status = TRUE
        LIMIT 1
    """, (pemakaian_id,))

    row = cur.fetchone()

    if not row:
        return None

    return {
        "pemakaian_id": row[0],
        "tanggal_pemakaian": row[1],
        "ruangan_id": row[2],
        "users_id": row[3]
    }


# =====================================================
# HELPER: AMBIL NILAI FIFO PEMAKAIAN PER BARANG
# SUMBER: obat_batch_pemakaian_ruangan
# =====================================================
def get_nilai_pemakaian_fifo(
    pemakaian_id,
    conn,
    cur
):
    cur.execute("""
        SELECT
            d.pemakaian_ruangan_detail_id,
            d.obat_id,
            o.obat_kategori_id,
            COALESCE(
                SUM(
                    bpr.qty_keluar * bpr.harga_beli
                ),
                0
            ) AS total_nilai
        FROM obat_pemakaian_ruangan_detail d
        JOIN obat_mst o
            ON o.obat_id = d.obat_id
        JOIN obat_batch_pemakaian_ruangan bpr
            ON bpr.pemakaian_ruangan_detail_id =
               d.pemakaian_ruangan_detail_id
        WHERE d.obat_pemakaian_ruangan_id = %s
        GROUP BY
            d.pemakaian_ruangan_detail_id,
            d.obat_id,
            o.obat_kategori_id
        ORDER BY
            d.pemakaian_ruangan_detail_id
    """, (pemakaian_id,))

    rows = cur.fetchall()

    return [
        {
            "pemakaian_ruangan_detail_id": row[0],
            "obat_id": row[1],
            "obat_kategori_id": row[2],
            "total_nilai": float(row[3] or 0)
        }
        for row in rows
    ]


# =====================================================
# INTERNAL:
# CREATE JURNAL PERSEDIAAN PEMAKAIAN OBAT RUANGAN
# KONSEP MENGIKUTI JURNAL PERSEDIAAN MUTASI
# =====================================================
def create_jurnal_pemakaian_ruangan_internal(
    pemakaian_id,
    created_by,
    conn,
    cur
):

    # =================================================
    # 1. AMBIL HEADER PEMAKAIAN
    # =================================================
    pemakaian = get_pemakaian_ruangan_header(
        pemakaian_id,
        conn,
        cur
    )

    if not pemakaian:
        raise Exception(
            "Data header pemakaian obat ruangan tidak ditemukan"
        )

    ruangan_id = pemakaian["ruangan_id"]

    # =================================================
    # 2. AMBIL NILAI FIFO PER BARANG
    # SUMBER: obat_batch_pemakaian_ruangan
    # =================================================
    detail_pemakaian = get_nilai_pemakaian_fifo(
        pemakaian_id,
        conn,
        cur
    )

    if not detail_pemakaian:
        raise Exception(
            "Log FIFO pemakaian obat ruangan tidak ditemukan"
        )

    total_nilai = sum(
        item["total_nilai"]
        for item in detail_pemakaian
    )

    if total_nilai <= 0:
        raise Exception(
            "Total nilai FIFO pemakaian obat tidak valid"
        )

    # =================================================
    # 3. BUAT HEADER JURNAL
    # =================================================
    source_table = "obat_pemakaian_ruangan_trx"

    jurnal_trx_id = insert_jurnal_trx(
        jurnal_jenis_kode="PERSEDIAAN",
        source_table=source_table,
        source_id=pemakaian_id,
        tanggal_jurnal=pemakaian["tanggal_pemakaian"],
        created_by=created_by,
        conn=conn,
        cur=cur
    )

    # =================================================
    # 4. CEK JURNAL DUPLIKAT
    # MENGIKUTI POLA JURNAL MUTASI
    # =================================================
    if jurnal_trx_id is None:

        cur.execute("""
            SELECT jrt.jurnal_rekening_trx_id
            FROM jurnal_rekening_trx jrt
            JOIN jurnal_jenis_mst jj
                ON jj.jurnal_jenis_id = jrt.jurnal_jenis_id
            WHERE jj.jurnal_jenis_kode = 'PERSEDIAAN'
              AND jrt.source_table = %s
              AND jrt.source_id = %s
            LIMIT 1
        """, (
            source_table,
            pemakaian_id
        ))

        existing = cur.fetchone()

        if not existing:
            raise Exception(
                "Jurnal pemakaian sudah terdeteksi "
                "tetapi header tidak ditemukan"
            )

        return existing[0]

    # =================================================
    # 5. AMBIL JENIS JURNAL
    # =================================================
    cur.execute("""
        SELECT jurnal_jenis_id
        FROM jurnal_rekening_trx
        WHERE jurnal_rekening_trx_id = %s
        LIMIT 1
    """, (jurnal_trx_id,))

    row_jenis = cur.fetchone()

    if not row_jenis:
        raise Exception(
            "Jenis jurnal pemakaian tidak ditemukan"
        )

    jurnal_jenis_id = row_jenis[0]

    # =================================================
    # 6. PROSES MAPPING DAN DETAIL PER BARANG
    # TRANSAKSI PERSEDIAAN ID 3 = PEMAKAIAN
    # =================================================
    status_jurnal = "DRAFT_COMPLETE"
    error_list = []
    urutan = 1

    for item in detail_pemakaian:

        detail_id = item["pemakaian_ruangan_detail_id"]
        obat_id = item["obat_id"]
        kategori_id = item["obat_kategori_id"]
        nilai = item["total_nilai"]

        if nilai <= 0:
            continue

        # =============================================
        # MAPPING PEMAKAIAN
        # ID 3 = PEMAKAIAN
        # BERDASARKAN KATEGORI DAN RUANGAN
        # =============================================
        mapping = get_jurnal_persediaan_map(
            transaksi_persediaan_id=3,
            obat_kategori_id=kategori_id,
            ruangan_id=ruangan_id,
            conn=conn,
            cur=cur,
            jurnal_jenis_id=jurnal_jenis_id
        )

        coa_debit_id = (
            mapping["coa_debit_id"]
            if mapping else None
        )

        coa_kredit_id = (
            mapping["coa_kredit_id"]
            if mapping else None
        )

        # =============================================
        # VALIDASI MAPPING DEBIT
        # =============================================
        if not coa_debit_id:

            status_jurnal = "DRAFT_INCOMPLETE"

            error_list.append(
                f"MAPPING_PEMAKAIAN_DEBIT_NOT_FOUND:"
                f"DETAIL_{detail_id}:"
                f"OBAT_{obat_id}:"
                f"KATEGORI_{kategori_id}:"
                f"RUANGAN_{ruangan_id}"
            )

        # =============================================
        # VALIDASI MAPPING KREDIT
        # =============================================
        if not coa_kredit_id:

            status_jurnal = "DRAFT_INCOMPLETE"

            error_list.append(
                f"MAPPING_PEMAKAIAN_KREDIT_NOT_FOUND:"
                f"DETAIL_{detail_id}:"
                f"OBAT_{obat_id}:"
                f"KATEGORI_{kategori_id}:"
                f"RUANGAN_{ruangan_id}"
            )

        # =============================================
        # DETAIL DEBIT
        # BEBAN PEMAKAIAN OBAT
        # TETAP INSERT MESKIPUN MAPPING KOSONG
        # =============================================
        insert_jurnal_detail_row(
            jurnal_trx_id=jurnal_trx_id,
            jurnal_coa_id=coa_debit_id,
            debit=nilai,
            kredit=0,
            urutan=urutan,
            created_by=created_by,
            conn=conn,
            cur=cur
        )

        urutan += 1

        # =============================================
        # DETAIL KREDIT
        # PERSEDIAAN OBAT RUANGAN
        # TETAP INSERT MESKIPUN MAPPING KOSONG
        # =============================================
        insert_jurnal_detail_row(
            jurnal_trx_id=jurnal_trx_id,
            jurnal_coa_id=coa_kredit_id,
            debit=0,
            kredit=nilai,
            urutan=urutan,
            created_by=created_by,
            conn=conn,
            cur=cur
        )

        urutan += 1

    # =================================================
    # 7. UPDATE STATUS JURNAL
    # BATASI ERROR MESSAGE MAKSIMAL 255 KARAKTER
    # =================================================
    error_message = None

    if error_list:

        error_message = " | ".join(error_list)

        if len(error_message) > 255:
            error_message = error_message[:252] + "..."

    update_jurnal_status(
        jurnal_trx_id,
        status=status_jurnal,
        conn=conn,
        cur=cur,
        error_message=error_message
    )

    return jurnal_trx_id
