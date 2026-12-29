from datetime import date
from flask import Blueprint, jsonify, request, session
from extensions.db import get_db

troli_emergency_bp = Blueprint("troli_emergency", __name__)


def _fmt_dt(val):
    if val is None:
        return None
    return val.strftime("%Y-%m-%d %H:%M") if hasattr(val, "strftime") else str(val)


def _fmt_date(val):
    if val is None:
        return None
    return val.strftime("%Y-%m-%d") if hasattr(val, "strftime") else str(val)


@troli_emergency_bp.route("/api/rawat_darurat/troli_emergency/troli", methods=["GET"])
def list_troli_emergency():
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT
                t.troli_id,
                t.kode_troli,
                t.nama_troli,
                t.ruangan_id,
                COALESCE(r.ruangan_nama, 'RAWAT DARURAT') AS ruangan_nama,
                COALESCE(t.nomor_segel, '-') AS nomor_segel,
                t.status_segel,
                t.tgl_cek_terakhir,
                COUNT(d.troli_detail_id) FILTER (WHERE d.status = TRUE) AS total_items,
                COUNT(d.troli_detail_id) FILTER (WHERE d.status = TRUE AND d.qty_tersedia <= d.qty_min) AS low_stock_count,
                COUNT(d.troli_detail_id) FILTER (WHERE d.status = TRUE AND d.tgl_expired IS NOT NULL AND d.tgl_expired < CURRENT_DATE) AS expired_count,
                COUNT(d.troli_detail_id) FILTER (WHERE d.status = TRUE AND d.tgl_expired IS NOT NULL AND d.tgl_expired >= CURRENT_DATE AND d.tgl_expired <= CURRENT_DATE + INTERVAL '90 days') AS near_ed_count
            FROM troli_emergency_mst t
            LEFT JOIN ruangan_mst r ON r.ruangan_id = t.ruangan_id
            LEFT JOIN troli_emergency_detail d ON d.troli_id = t.troli_id
            WHERE t.status = TRUE
            GROUP BY t.troli_id, t.kode_troli, t.nama_troli, t.ruangan_id, r.ruangan_nama,
                     t.nomor_segel, t.status_segel, t.tgl_cek_terakhir
            ORDER BY t.troli_id ASC
        """)
        rows = cur.fetchall()
        data = [
            {
                "troli_id": r[0],
                "kode_troli": r[1],
                "nama_troli": r[2],
                "ruangan_id": r[3],
                "ruangan_nama": r[4],
                "nomor_segel": r[5],
                "status_segel": r[6],
                "tgl_cek_terakhir": _fmt_dt(r[7]) or "-",
                "total_items": int(r[8] or 0),
                "low_stock_count": int(r[9] or 0),
                "expired_count": int(r[10] or 0),
                "near_ed_count": int(r[11] or 0),
            }
            for r in rows
        ]
        return jsonify({"success": True, "data": data})
    except Exception as e:
        print("[ERROR LIST TROLI]", e)
        return jsonify({"success": False, "message": "Gagal memuat daftar troli"}), 500
    finally:
        cur.close()
        conn.close()


@troli_emergency_bp.route("/api/rawat_darurat/troli_emergency/troli/save", methods=["POST"])
def save_troli_emergency():
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    data = request.get_json(silent=True) or {}
    troli_id = data.get("troli_id")
    kode_troli = (data.get("kode_troli") or "").strip().upper()
    nama_troli = (data.get("nama_troli") or "").strip()
    ruangan_id = int(data.get("ruangan_id") or 2)
    nomor_segel = (data.get("nomor_segel") or "").strip()
    status_segel = (data.get("status_segel") or "TERSEGEL").strip().upper()

    if not kode_troli or not nama_troli:
        return jsonify({"success": False, "message": "Kode dan Nama Troli wajib diisi"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        if troli_id:
            cur.execute("""
                UPDATE troli_emergency_mst
                SET kode_troli = %s,
                    nama_troli = %s,
                    ruangan_id = %s,
                    nomor_segel = %s,
                    status_segel = %s,
                    updated_at = NOW()
                WHERE troli_id = %s
                RETURNING troli_id
            """, (kode_troli, nama_troli, ruangan_id, nomor_segel or None, status_segel, int(troli_id)))
            row = cur.fetchone()
            if not row:
                conn.rollback()
                return jsonify({"success": False, "message": "Troli tidak ditemukan"}), 404
            saved_id = row[0]
        else:
            cur.execute("SELECT 1 FROM troli_emergency_mst WHERE UPPER(kode_troli) = %s", (kode_troli,))
            if cur.fetchone():
                return jsonify({"success": False, "message": f"Kode troli {kode_troli} sudah digunakan"}), 400
            cur.execute("""
                INSERT INTO troli_emergency_mst (
                    kode_troli, nama_troli, ruangan_id, nomor_segel, status_segel,
                    tgl_cek_terakhir, status, created_at
                ) VALUES (%s, %s, %s, %s, %s, NOW(), TRUE, NOW())
                RETURNING troli_id
            """, (kode_troli, nama_troli, ruangan_id, nomor_segel or None, status_segel))
            saved_id = cur.fetchone()[0]
        conn.commit()
        return jsonify({"success": True, "troli_id": saved_id})
    except Exception as e:
        conn.rollback()
        print("[ERROR SAVE TROLI]", e)
        return jsonify({"success": False, "message": "Gagal menyimpan master troli"}), 500
    finally:
        cur.close()
        conn.close()


@troli_emergency_bp.route("/api/rawat_darurat/troli_emergency/troli/<int:troli_id>/cek", methods=["POST"])
def cek_kesiapan_troli(troli_id):
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    data = request.get_json(silent=True) or {}
    nomor_segel = (data.get("nomor_segel_baru") or "").strip()
    status_segel = (data.get("status_segel") or "TERSEGEL").strip().upper()
    keterangan = (data.get("keterangan") or "").strip() or "Cek kesiapan & segel troli"
    petugas_id = session.get("users_id") or session.get("user_id")

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            UPDATE troli_emergency_mst
            SET status_segel = %s,
                nomor_segel = COALESCE(NULLIF(%s, ''), nomor_segel),
                tgl_cek_terakhir = NOW(),
                updated_at = NOW()
            WHERE troli_id = %s
            RETURNING ruangan_id
        """, (status_segel, nomor_segel, troli_id))
        r = cur.fetchone()
        if not r:
            conn.rollback()
            return jsonify({"success": False, "message": "Troli tidak ditemukan"}), 404

        cur.execute("""
            INSERT INTO troli_emergency_trx (
                troli_id, jenis_trx, ruangan_id, nomor_segel_baru,
                petugas_id, keterangan, status, created_at
            ) VALUES (%s, 'CEK_HARIAN', %s, %s, %s, %s, TRUE, NOW())
        """, (troli_id, r[0], nomor_segel or None, petugas_id, keterangan))
        conn.commit()
        return jsonify({"success": True})
    except Exception as e:
        conn.rollback()
        print("[ERROR CEK TROLI]", e)
        return jsonify({"success": False, "message": "Gagal mencatat cek kesiapan troli"}), 500
    finally:
        cur.close()
        conn.close()


@troli_emergency_bp.route("/api/rawat_darurat/troli_emergency/<int:troli_id>/items", methods=["GET"])
def list_troli_items(troli_id):
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    q = (request.args.get("q") or "").strip()
    conn = get_db()
    cur = conn.cursor()
    try:
        params = [troli_id]
        q_sql = ""
        if q:
            like_q = f"%{q}%"
            q_sql = "AND (o.nama_obat ILIKE %s OR COALESCE(o.kode_obat, '') ILIKE %s OR COALESCE(d.no_batch, '') ILIKE %s)"
            params.extend([like_q, like_q, like_q])

        cur.execute(f"""
            SELECT
                d.troli_detail_id,
                d.troli_id,
                d.obat_id,
                COALESCE(o.kode_obat, '-') AS kode_obat,
                o.nama_obat,
                COALESCE(o.satuan_kekuatan, '') AS satuan,
                d.batch_id,
                COALESCE(d.no_batch, '-') AS no_batch,
                d.tgl_expired,
                d.qty_standar,
                d.qty_min,
                d.qty_tersedia
            FROM troli_emergency_detail d
            JOIN obat_mst o ON o.obat_id = d.obat_id
            WHERE d.troli_id = %s
              AND d.status = TRUE
              {q_sql}
            ORDER BY d.tgl_expired ASC NULLS LAST, o.nama_obat ASC
        """, tuple(params))
        today = date.today()
        items = []
        for r in cur.fetchall():
            ed = r[8]
            days_to_ed = (ed - today).days if ed else None
            if days_to_ed is not None and days_to_ed < 0:
                ed_status = "EXPIRED"
            elif days_to_ed is not None and days_to_ed <= 90:
                ed_status = "NEAR_ED"
            else:
                ed_status = "OK"

            qty_avail = float(r[11] or 0)
            qty_min = float(r[10] or 0)
            if qty_avail <= 0:
                stock_status = "HABIS"
            elif qty_avail <= qty_min:
                stock_status = "MINIMAL"
            else:
                stock_status = "OK"

            items.append({
                "troli_detail_id": r[0],
                "troli_id": r[1],
                "obat_id": r[2],
                "kode_obat": r[3],
                "nama_obat": r[4],
                "satuan": r[5] or "Unit",
                "batch_id": r[6],
                "no_batch": r[7],
                "tgl_expired": _fmt_date(ed) or "-",
                "days_to_ed": days_to_ed,
                "ed_status": ed_status,
                "qty_standar": float(r[9] or 0),
                "qty_min": qty_min,
                "qty_tersedia": qty_avail,
                "stock_status": stock_status,
            })
        return jsonify({"success": True, "data": items})
    except Exception as e:
        print("[ERROR LIST TROLI ITEMS]", e)
        return jsonify({"success": False, "message": "Gagal memuat item troli"}), 500
    finally:
        cur.close()
        conn.close()


@troli_emergency_bp.route("/api/rawat_darurat/troli_emergency/obat/search", methods=["GET"])
def search_obat_for_troli():
    if "user_id" not in session and "role_id" not in session:
        return jsonify([]), 401
    q = (request.args.get("q") or "").strip()
    if len(q) < 2:
        return jsonify([])

    conn = get_db()
    cur = conn.cursor()
    try:
        like_q = f"%{q}%"
        cur.execute("""
            SELECT
                o.obat_id,
                COALESCE(o.kode_obat, '-') AS kode_obat,
                o.nama_obat,
                COALESCE(o.satuan_kekuatan, 'Unit') AS satuan,
                b.obat_batch_id,
                b.nomor_batch,
                b.exp_date,
                COALESCE(b.qty_sisa, 0) AS qty_sisa
            FROM obat_mst o
            LEFT JOIN obat_batch_stok b
                ON b.obat_id = o.obat_id
                AND b.status = TRUE
                AND b.qty_sisa > 0
            WHERE COALESCE(o.status, TRUE) = TRUE
              AND (o.nama_obat ILIKE %s OR COALESCE(o.kode_obat, '') ILIKE %s)
            ORDER BY o.nama_obat ASC, b.exp_date ASC NULLS LAST
            LIMIT 25
        """, (like_q, like_q))
        return jsonify([
            {
                "obat_id": r[0],
                "kode_obat": r[1],
                "nama_obat": r[2],
                "satuan": r[3] or "Unit",
                "batch_id": r[4],
                "no_batch": r[5] or "",
                "tgl_expired": _fmt_date(r[6]) or "",
                "stok_batch": float(r[7] or 0),
            }
            for r in cur.fetchall()
        ])
    finally:
        cur.close()
        conn.close()


@troli_emergency_bp.route("/api/rawat_darurat/troli_emergency/item/add", methods=["POST"])
def add_troli_item():
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    data = request.get_json(silent=True) or {}
    troli_id = data.get("troli_id")
    obat_id = data.get("obat_id")
    if not troli_id or not obat_id:
        return jsonify({"success": False, "message": "Troli dan Obat wajib dipilih"}), 400

    qty_standar = float(data.get("qty_standar") or 0)
    qty_min = float(data.get("qty_min") or 0)
    qty_tersedia = float(data.get("qty_tersedia") or 0)
    no_batch = (data.get("no_batch") or "").strip() or None
    tgl_expired = data.get("tgl_expired") or None
    batch_id = data.get("batch_id") or None
    petugas_id = session.get("users_id") or session.get("user_id")

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("SELECT ruangan_id FROM troli_emergency_mst WHERE troli_id = %s", (int(troli_id),))
        trow = cur.fetchone()
        if not trow:
            return jsonify({"success": False, "message": "Troli tidak ditemukan"}), 404

        cur.execute("""
            INSERT INTO troli_emergency_detail (
                troli_id, obat_id, batch_id, no_batch, tgl_expired,
                qty_standar, qty_min, qty_tersedia, status, created_at
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, TRUE, NOW())
            RETURNING troli_detail_id
        """, (
            int(troli_id), int(obat_id), batch_id, no_batch, tgl_expired,
            qty_standar, qty_min, qty_tersedia
        ))
        detail_id = cur.fetchone()[0]

        if qty_tersedia > 0:
            cur.execute("""
                INSERT INTO troli_emergency_trx (
                    troli_id, jenis_trx, ruangan_id, petugas_id, keterangan, status, created_at
                ) VALUES (%s, 'RESTOCK', %s, %s, 'Pengisian item baru ke troli', TRUE, NOW())
                RETURNING troli_trx_id
            """, (int(troli_id), trow[0], petugas_id))
            trx_id = cur.fetchone()[0]
            cur.execute("""
                INSERT INTO troli_emergency_trx_detail (
                    troli_trx_id, troli_detail_id, obat_id, batch_id, qty, catatan, created_at
                ) VALUES (%s, %s, %s, %s, %s, 'Stok awal item troli', NOW())
            """, (trx_id, detail_id, int(obat_id), batch_id, qty_tersedia))

        conn.commit()
        return jsonify({"success": True, "troli_detail_id": detail_id})
    except Exception as e:
        conn.rollback()
        print("[ERROR ADD TROLI ITEM]", e)
        return jsonify({"success": False, "message": "Gagal menambah item troli"}), 500
    finally:
        cur.close()
        conn.close()


@troli_emergency_bp.route("/api/rawat_darurat/troli_emergency/item/<int:troli_detail_id>/restock", methods=["POST"])
def restock_troli_item(troli_detail_id):
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    data = request.get_json(silent=True) or {}
    qty_tambah = float(data.get("qty_tambah") or 0)
    if qty_tambah <= 0:
        return jsonify({"success": False, "message": "Jumlah restock harus lebih dari 0"}), 400

    no_batch = (data.get("no_batch") or "").strip() or None
    tgl_expired = data.get("tgl_expired") or None
    keterangan = (data.get("keterangan") or "").strip() or "Restock item troli emergency"
    petugas_id = session.get("users_id") or session.get("user_id")

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT d.troli_id, d.obat_id, d.batch_id, t.ruangan_id
            FROM troli_emergency_detail d
            JOIN troli_emergency_mst t ON t.troli_id = d.troli_id
            WHERE d.troli_detail_id = %s AND d.status = TRUE
            FOR UPDATE
        """, (troli_detail_id,))
        row = cur.fetchone()
        if not row:
            conn.rollback()
            return jsonify({"success": False, "message": "Item troli tidak ditemukan"}), 404

        cur.execute("""
            UPDATE troli_emergency_detail
            SET qty_tersedia = qty_tersedia + %s,
                no_batch = COALESCE(%s, no_batch),
                tgl_expired = COALESCE(%s, tgl_expired),
                updated_at = NOW()
            WHERE troli_detail_id = %s
        """, (qty_tambah, no_batch, tgl_expired, troli_detail_id))

        cur.execute("""
            INSERT INTO troli_emergency_trx (
                troli_id, jenis_trx, ruangan_id, petugas_id, keterangan, status, created_at
            ) VALUES (%s, 'RESTOCK', %s, %s, %s, TRUE, NOW())
            RETURNING troli_trx_id
        """, (row[0], row[3], petugas_id, keterangan))
        trx_id = cur.fetchone()[0]

        cur.execute("""
            INSERT INTO troli_emergency_trx_detail (
                troli_trx_id, troli_detail_id, obat_id, batch_id, qty, catatan, created_at
            ) VALUES (%s, %s, %s, %s, %s, %s, NOW())
        """, (trx_id, troli_detail_id, row[1], row[2], qty_tambah, keterangan))

        conn.commit()
        return jsonify({"success": True})
    except Exception as e:
        conn.rollback()
        print("[ERROR RESTOCK TROLI]", e)
        return jsonify({"success": False, "message": "Gagal melakukan restock item"}), 500
    finally:
        cur.close()
        conn.close()


@troli_emergency_bp.route("/api/rawat_darurat/troli_emergency/item/<int:troli_detail_id>", methods=["DELETE"])
def delete_troli_item(troli_detail_id):
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            UPDATE troli_emergency_detail
            SET status = FALSE, updated_at = NOW()
            WHERE troli_detail_id = %s
        """, (troli_detail_id,))
        conn.commit()
        return jsonify({"success": True})
    except Exception as e:
        conn.rollback()
        print("[ERROR DELETE TROLI ITEM]", e)
        return jsonify({"success": False, "message": "Gagal menghapus item troli"}), 500
    finally:
        cur.close()
        conn.close()


@troli_emergency_bp.route("/api/rawat_darurat/troli_emergency/pemakaian", methods=["POST"])
def simpan_pemakaian_troli():
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    data = request.get_json(silent=True) or {}
    troli_id = data.get("troli_id")
    kunjungan_id = data.get("kunjungan_id")
    pasien_id = data.get("pasien_id")
    items = data.get("items") or []
    keterangan = (data.get("keterangan") or "").strip() or "Pemakaian darurat pasien IGD"
    petugas_id = session.get("users_id") or session.get("user_id")

    if not troli_id or not kunjungan_id or not items:
        return jsonify({"success": False, "message": "Troli, kunjungan, dan minimal 1 item wajib diisi"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("SELECT ruangan_id FROM troli_emergency_mst WHERE troli_id = %s", (int(troli_id),))
        trow = cur.fetchone()
        if not trow:
            return jsonify({"success": False, "message": "Troli tidak ditemukan"}), 404

        cur.execute("""
            INSERT INTO troli_emergency_trx (
                troli_id, jenis_trx, kunjungan_id, pasien_id, ruangan_id,
                petugas_id, keterangan, status, created_at
            ) VALUES (%s, 'PEMAKAIAN', %s, %s, %s, %s, %s, TRUE, NOW())
            RETURNING troli_trx_id
        """, (int(troli_id), int(kunjungan_id), pasien_id, trow[0], petugas_id, keterangan))
        trx_id = cur.fetchone()[0]

        for it in items:
            td_id = int(it.get("troli_detail_id"))
            qty = float(it.get("qty") or 0)
            catatan = (it.get("catatan") or "").strip()
            if qty <= 0:
                raise ValueError("Qty pemakaian harus lebih dari 0")

            cur.execute("""
                SELECT d.obat_id, d.batch_id, d.qty_tersedia, o.nama_obat, COALESCE(o.satuan_kekuatan, 'Unit')
                FROM troli_emergency_detail d
                JOIN obat_mst o ON o.obat_id = d.obat_id
                WHERE d.troli_detail_id = %s AND d.troli_id = %s AND d.status = TRUE
                FOR UPDATE
            """, (td_id, int(troli_id)))
            drow = cur.fetchone()
            if not drow:
                raise ValueError("Item troli tidak ditemukan")
            if float(drow[2] or 0) < qty:
                raise ValueError(f"Stok troli untuk {drow[3]} tidak mencukupi (tersedia {drow[2]})")

            cur.execute("""
                UPDATE troli_emergency_detail
                SET qty_tersedia = qty_tersedia - %s,
                    updated_at = NOW()
                WHERE troli_detail_id = %s
            """, (qty, td_id))

            cur.execute("""
                INSERT INTO troli_emergency_trx_detail (
                    troli_trx_id, troli_detail_id, obat_id, batch_id, qty, satuan, catatan, created_at
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, NOW())
            """, (trx_id, td_id, drow[0], drow[1], qty, drow[4], catatan))

        # Tandai segel troli TERBUKA agar petugas ingat cek segel & restock
        cur.execute("""
            UPDATE troli_emergency_mst
            SET status_segel = 'TERBUKA',
                updated_at = NOW()
            WHERE troli_id = %s
        """, (int(troli_id),))

        conn.commit()
        return jsonify({
            "success": True,
            "troli_trx_id": trx_id,
            "message": "Pemakaian dari Troli Emergency berhasil dicatat. Status segel troli berubah menjadi TERBUKA (perlu restock/segel ulang)."
        })
    except ValueError as ve:
        conn.rollback()
        return jsonify({"success": False, "message": str(ve)}), 400
    except Exception as e:
        conn.rollback()
        print("[ERROR PEMAKAIAN TROLI]", e)
        return jsonify({"success": False, "message": "Gagal menyimpan pemakaian troli"}), 500
    finally:
        cur.close()
        conn.close()


@troli_emergency_bp.route("/api/rawat_darurat/troli_emergency/kunjungan/<int:kunjungan_id>", methods=["GET"])
def list_pemakaian_troli_kunjungan(kunjungan_id):
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT
                td.troli_trx_detail_id,
                tr.created_at,
                tm.nama_troli,
                o.nama_obat,
                td.qty,
                COALESCE(td.satuan, 'Unit'),
                COALESCE(td.catatan, ''),
                COALESCE(u.username, '-')
            FROM troli_emergency_trx tr
            JOIN troli_emergency_trx_detail td ON td.troli_trx_id = tr.troli_trx_id
            JOIN troli_emergency_mst tm ON tm.troli_id = tr.troli_id
            JOIN obat_mst o ON o.obat_id = td.obat_id
            LEFT JOIN users_mst u ON u.users_id = tr.petugas_id
            WHERE tr.kunjungan_id = %s
              AND tr.jenis_trx = 'PEMAKAIAN'
              AND tr.status = TRUE
            ORDER BY tr.created_at DESC, td.troli_trx_detail_id DESC
        """, (kunjungan_id,))
        return jsonify({
            "success": True,
            "data": [
                {
                    "id": r[0],
                    "tanggal": _fmt_dt(r[1]),
                    "nama_troli": r[2],
                    "nama_obat": r[3],
                    "qty": float(r[4] or 0),
                    "satuan": r[5],
                    "catatan": r[6],
                    "petugas": r[7],
                }
                for r in cur.fetchall()
            ],
        })
    finally:
        cur.close()
        conn.close()


@troli_emergency_bp.route("/api/rawat_darurat/troli_emergency/<int:troli_id>/logs", methods=["GET"])
def list_troli_logs(troli_id):
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT
                tr.troli_trx_id,
                tr.created_at,
                tr.jenis_trx,
                k.nomor_kunjungan,
                p.no_rm,
                p.nama_lengkap,
                tr.nomor_segel_baru,
                COALESCE(u.username, '-') AS petugas,
                COALESCE(tr.keterangan, ''),
                STRING_AGG(o.nama_obat || ' (' || td.qty || ')', ', ' ORDER BY td.troli_trx_detail_id) AS items_ringkas
            FROM troli_emergency_trx tr
            LEFT JOIN kunjungan_trx k ON k.kunjungan_id = tr.kunjungan_id
            LEFT JOIN pasien_mst p ON p.pasien_id = tr.pasien_id
            LEFT JOIN users_mst u ON u.users_id = tr.petugas_id
            LEFT JOIN troli_emergency_trx_detail td ON td.troli_trx_id = tr.troli_trx_id
            LEFT JOIN obat_mst o ON o.obat_id = td.obat_id
            WHERE tr.troli_id = %s AND tr.status = TRUE
            GROUP BY tr.troli_trx_id, tr.created_at, tr.jenis_trx, k.nomor_kunjungan,
                     p.no_rm, p.nama_lengkap, tr.nomor_segel_baru, u.username, tr.keterangan
            ORDER BY tr.created_at DESC, tr.troli_trx_id DESC
            LIMIT 50
        """, (troli_id,))
        return jsonify({
            "success": True,
            "data": [
                {
                    "troli_trx_id": r[0],
                    "tanggal": _fmt_dt(r[1]),
                    "jenis_trx": r[2],
                    "nomor_kunjungan": r[3] or "-",
                    "pasien": f"{r[4]} - {r[5]}" if r[4] and r[5] else "-",
                    "nomor_segel_baru": r[6] or "-",
                    "petugas": r[7],
                    "keterangan": r[8],
                    "items": r[9] or "-",
                }
                for r in cur.fetchall()
            ],
        })
    finally:
        cur.close()
        conn.close()
