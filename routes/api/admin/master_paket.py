from flask import Blueprint, jsonify, request, session
from extensions.db import get_db

master_paket_bp = Blueprint("master_paket_bp", __name__)


def _require_login():
    if "role_id" not in session and "user_id" not in session and "users_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401
    return None


@master_paket_bp.route("/api/admin/master_paket/options", methods=["GET"])
def get_paket_options():
    auth_err = _require_login()
    if auth_err:
        return auth_err

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT ruangan_id, ruangan_nama
            FROM ruangan_mst
            WHERE COALESCE(status, true) = true AND instalasi_id = 1
            ORDER BY ruangan_nama
        """)
        ruangan = [{"id": r[0], "nama": r[1]} for r in cur.fetchall()]

        cur.execute("""
            SELECT cara_bayar_id, cara_bayar_nama
            FROM cara_bayar_mst
            WHERE COALESCE(status, true) = true
            ORDER BY cara_bayar_id
        """)
        cara_bayar = [{"id": r[0], "nama": r[1]} for r in cur.fetchall()]

        cur.execute("""
            SELECT kelas_pelayanan_id, kelas_pelayanan_nama
            FROM kelas_pelayanan_mst
            WHERE COALESCE(status, true) = true
            ORDER BY kelas_pelayanan_id
        """)
        kelas = [{"id": r[0], "nama": r[1]} for r in cur.fetchall()]

        cur.execute("""
            SELECT t.tindakan_id, t.tindakan_nama,
                   COALESCE(
                       (SELECT MAX(tt.tarif_total)
                        FROM tarif_tindakan_mst tt
                        WHERE tt.tindakan_id = t.tindakan_id AND COALESCE(tt.status, true) = true),
                       0
                   ) AS tarif_ref
            FROM tindakan_mst t
            WHERE COALESCE(t.status, true) = true
            ORDER BY t.tindakan_nama
        """)
        tindakan = [
            {"id": r[0], "nama": r[1], "tarif_ref": float(r[2] or 0)}
            for r in cur.fetchall()
        ]

        cur.execute("""
            SELECT o.obat_id, COALESCE(o.kode_obat, ''), o.nama_obat,
                   COALESCE(s.nama_satuan, 'pcs') AS satuan
            FROM obat_mst o
            LEFT JOIN obat_satuan_mst s ON s.obat_satuan_id = o.satuan_kecil_id
            WHERE COALESCE(o.status, true) = true
            ORDER BY o.nama_obat
            LIMIT 1000
        """)
        obat_bmhp = [
            {"id": r[0], "kode": r[1], "nama": r[2], "satuan": r[3]}
            for r in cur.fetchall()
        ]

        return jsonify({
            "success": True,
            "ruangan": ruangan,
            "cara_bayar": cara_bayar,
            "kelas": kelas,
            "tindakan": tindakan,
            "obat_bmhp": obat_bmhp,
        })
    finally:
        cur.close()
        conn.close()


def _fetch_paket_items(cur, paket_ids):
    if not paket_ids:
        return {}, {}, {}

    tindakan_map = {}
    cur.execute("""
        SELECT pt.paket_id, pt.tindakan_id, tm.tindakan_nama, pt.qty,
               COALESCE(pt.harga_satuan_paket,
                   (SELECT MAX(tt.tarif_total) FROM tarif_tindakan_mst tt
                    WHERE tt.tindakan_id = pt.tindakan_id AND COALESCE(tt.status, true) = true),
                   0
               ) AS harga,
               pt.harga_satuan_paket
        FROM paket_tindakan_map pt
        JOIN tindakan_mst tm ON tm.tindakan_id = pt.tindakan_id
        WHERE pt.paket_id = ANY(%s)
        ORDER BY pt.paket_id, pt.urut, pt.paket_tindakan_id
    """, (paket_ids,))
    for r in cur.fetchall():
        tindakan_map.setdefault(r[0], []).append({
            "tindakan_id": r[1],
            "nama": r[2],
            "qty": int(r[3] or 1),
            "harga": float(r[4] or 0),
            "harga_satuan_paket": float(r[5]) if r[5] is not None else None,
        })

    bmhp_map = {}
    obat_map = {}
    cur.execute("""
        SELECT po.paket_id, po.obat_id, COALESCE(o.kode_obat, ''), o.nama_obat,
               po.jenis_item, po.qty, COALESCE(NULLIF(po.satuan, ''), s.nama_satuan, 'pcs'),
               COALESCE(po.signa, ''), COALESCE(po.is_ditagihkan, true)
        FROM paket_obat_bmhp_map po
        JOIN obat_mst o ON o.obat_id = po.obat_id
        LEFT JOIN obat_satuan_mst s ON s.obat_satuan_id = o.satuan_kecil_id
        WHERE po.paket_id = ANY(%s)
        ORDER BY po.paket_id, po.urut, po.paket_obat_id
    """, (paket_ids,))
    for r in cur.fetchall():
        item = {
            "obat_id": r[1],
            "kode": r[2],
            "nama": r[3],
            "jenis_item": r[4],
            "qty": float(r[5] or 1),
            "satuan": r[6],
            "signa": r[7],
            "is_ditagihkan": bool(r[8]),
        }
        if r[4] == "OBAT":
            obat_map.setdefault(r[0], []).append(item)
        else:
            bmhp_map.setdefault(r[0], []).append(item)

    return tindakan_map, bmhp_map, obat_map


@master_paket_bp.route("/api/admin/master_paket/list", methods=["GET"])
def list_paket():
    auth_err = _require_login()
    if auth_err:
        return auth_err

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT p.paket_id, p.kode_paket, p.nama_paket,
                   p.ruangan_id, COALESCE(r.ruangan_nama, 'Semua Ruangan') AS ruangan_nama,
                   p.cara_bayar_id, COALESCE(cb.cara_bayar_nama, '-') AS cara_bayar_nama,
                   p.kelas_pelayanan_id, COALESCE(kp.kelas_pelayanan_nama, '-') AS kelas_nama,
                   p.mode_harga, p.harga_paket, COALESCE(p.status, true) AS status
            FROM paket_pemeriksaan_mst p
            LEFT JOIN ruangan_mst r ON r.ruangan_id = p.ruangan_id
            LEFT JOIN cara_bayar_mst cb ON cb.cara_bayar_id = p.cara_bayar_id
            LEFT JOIN kelas_pelayanan_mst kp ON kp.kelas_pelayanan_id = p.kelas_pelayanan_id
            ORDER BY COALESCE(p.status, true) DESC, p.nama_paket
        """)
        rows = cur.fetchall()
        paket_ids = [r[0] for r in rows]
        tindakan_map, bmhp_map, obat_map = _fetch_paket_items(cur, paket_ids)

        data = []
        for r in rows:
            pid = r[0]
            t_items = tindakan_map.get(pid, [])
            b_items = bmhp_map.get(pid, [])
            o_items = obat_map.get(pid, [])
            auto_sum = sum(it["qty"] * it["harga"] for it in t_items)
            harga_final = auto_sum if r[9] == "OTOMATIS_SUM" else float(r[10] or 0)
            data.append({
                "paket_id": pid,
                "kode_paket": r[1],
                "nama_paket": r[2],
                "ruangan_id": r[3],
                "ruangan_nama": r[4],
                "cara_bayar_id": r[5],
                "cara_bayar_nama": r[6],
                "kelas_pelayanan_id": r[7],
                "kelas_nama": r[8],
                "mode_harga": r[9],
                "harga_paket": harga_final,
                "status": bool(r[11]),
                "tindakan_items": t_items,
                "bmhp_items": b_items,
                "obat_items": o_items,
            })

        return jsonify({"success": True, "data": data})
    finally:
        cur.close()
        conn.close()


@master_paket_bp.route("/api/admin/master_paket/save", methods=["POST"])
def save_paket():
    auth_err = _require_login()
    if auth_err:
        return auth_err

    data = request.get_json(silent=True) or {}
    paket_id = data.get("paket_id")
    kode_paket = (data.get("kode_paket") or "").strip()
    nama_paket = (data.get("nama_paket") or "").strip()
    ruangan_id = data.get("ruangan_id") or None
    cara_bayar_id = data.get("cara_bayar_id") or None
    kelas_pelayanan_id = data.get("kelas_pelayanan_id") or None
    mode_harga = (data.get("mode_harga") or "OTOMATIS_SUM").strip()
    harga_paket = float(data.get("harga_paket") or 0)
    status = bool(data.get("status", True))
    tindakan_items = data.get("tindakan_items") or []
    bmhp_items = data.get("bmhp_items") or []
    obat_items = data.get("obat_items") or []

    if not kode_paket or not nama_paket:
        return jsonify({"success": False, "message": "Kode paket dan nama paket wajib diisi"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        if paket_id:
            cur.execute("""
                UPDATE paket_pemeriksaan_mst
                SET kode_paket = %s, nama_paket = %s, ruangan_id = %s,
                    cara_bayar_id = %s, kelas_pelayanan_id = %s,
                    mode_harga = %s, harga_paket = %s, status = %s, updated_at = NOW()
                WHERE paket_id = %s
            """, (
                kode_paket, nama_paket,
                int(ruangan_id) if ruangan_id else None,
                int(cara_bayar_id) if cara_bayar_id else None,
                int(kelas_pelayanan_id) if kelas_pelayanan_id else None,
                mode_harga, harga_paket, status, int(paket_id),
            ))
            pid = int(paket_id)
            cur.execute("DELETE FROM paket_tindakan_map WHERE paket_id = %s", (pid,))
            cur.execute("DELETE FROM paket_obat_bmhp_map WHERE paket_id = %s", (pid,))
        else:
            cur.execute("""
                INSERT INTO paket_pemeriksaan_mst (
                    kode_paket, nama_paket, ruangan_id, cara_bayar_id, kelas_pelayanan_id,
                    mode_harga, harga_paket, status
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                RETURNING paket_id
            """, (
                kode_paket, nama_paket,
                int(ruangan_id) if ruangan_id else None,
                int(cara_bayar_id) if cara_bayar_id else None,
                int(kelas_pelayanan_id) if kelas_pelayanan_id else None,
                mode_harga, harga_paket, status,
            ))
            pid = cur.fetchone()[0]

        for idx, t in enumerate(tindakan_items, start=1):
            cur.execute("""
                INSERT INTO paket_tindakan_map (paket_id, tindakan_id, qty, harga_satuan_paket, urut)
                VALUES (%s, %s, %s, %s, %s)
            """, (
                pid, int(t["tindakan_id"]), int(t.get("qty") or 1),
                float(t["harga_satuan_paket"]) if t.get("harga_satuan_paket") not in (None, "") else None,
                idx,
            ))

        urut_counter = 1
        for b in bmhp_items:
            cur.execute("""
                INSERT INTO paket_obat_bmhp_map (paket_id, obat_id, jenis_item, qty, satuan, signa, is_ditagihkan, urut)
                VALUES (%s, %s, 'BMHP', %s, %s, '', %s, %s)
            """, (pid, int(b["obat_id"]), float(b.get("qty") or 1), b.get("satuan") or "", bool(b.get("is_ditagihkan", True)), urut_counter))
            urut_counter += 1

        for o in obat_items:
            cur.execute("""
                INSERT INTO paket_obat_bmhp_map (paket_id, obat_id, jenis_item, qty, satuan, signa, is_ditagihkan, urut)
                VALUES (%s, %s, 'OBAT', %s, %s, %s, %s, %s)
            """, (pid, int(o["obat_id"]), float(o.get("qty") or 1), o.get("satuan") or "", o.get("signa") or "", bool(o.get("is_ditagihkan", True)), urut_counter))
            urut_counter += 1

        conn.commit()
        return jsonify({"success": True, "paket_id": pid, "message": "Paket pemeriksaan berhasil disimpan"})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "message": str(e)}), 500
    finally:
        cur.close()
        conn.close()


@master_paket_bp.route("/api/admin/master_paket/toggle-status/<int:paket_id>", methods=["POST"])
def toggle_paket_status(paket_id):
    auth_err = _require_login()
    if auth_err:
        return auth_err

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            UPDATE paket_pemeriksaan_mst
            SET status = NOT COALESCE(status, true), updated_at = NOW()
            WHERE paket_id = %s
            RETURNING status
        """, (paket_id,))
        row = cur.fetchone()
        if not row:
            return jsonify({"success": False, "message": "Paket tidak ditemukan"}), 404
        conn.commit()
        return jsonify({"success": True, "status": bool(row[0])})
    finally:
        cur.close()
        conn.close()


# =====================================================
# ENDPOINT KLINIK: DAFTAR & APPLY PAKET PEMERIKSAAN
# =====================================================
@master_paket_bp.route("/api/klinik/paket/list", methods=["GET"])
def get_klinik_paket_list():
    auth_err = _require_login()
    if auth_err:
        return auth_err

    kunjungan_id = request.args.get("kunjungan_id")
    conn = get_db()
    cur = conn.cursor()
    try:
        ruangan_id = None
        if kunjungan_id:
            cur.execute("SELECT ruangan_id FROM kunjungan_trx WHERE kunjungan_id = %s", (int(kunjungan_id),))
            kr = cur.fetchone()
            if kr:
                ruangan_id = kr[0]

        query = """
            SELECT p.paket_id, p.kode_paket, p.nama_paket, p.mode_harga, p.harga_paket
            FROM paket_pemeriksaan_mst p
            WHERE COALESCE(p.status, true) = true
        """
        params = []
        if ruangan_id:
            query += " AND (p.ruangan_id IS NULL OR p.ruangan_id = %s)"
            params.append(ruangan_id)
        query += " ORDER BY p.nama_paket"

        cur.execute(query, tuple(params))
        rows = cur.fetchall()
        paket_ids = [r[0] for r in rows]
        tindakan_map, bmhp_map, obat_map = _fetch_paket_items(cur, paket_ids)

        data = []
        for r in rows:
            pid = r[0]
            t_items = tindakan_map.get(pid, [])
            b_items = bmhp_map.get(pid, [])
            o_items = obat_map.get(pid, [])
            auto_sum = sum(it["qty"] * it["harga"] for it in t_items)
            data.append({
                "paket_id": pid,
                "kode_paket": r[1],
                "nama_paket": r[2],
                "mode_harga": r[3],
                "harga_paket": auto_sum if r[3] == "OTOMATIS_SUM" else float(r[4] or 0),
                "tindakan_items": t_items,
                "bmhp_items": b_items,
                "obat_items": o_items,
            })
        return jsonify({"success": True, "data": data})
    finally:
        cur.close()
        conn.close()


@master_paket_bp.route("/api/klinik/paket/apply", methods=["POST"])
def apply_klinik_paket():
    auth_err = _require_login()
    if auth_err:
        return auth_err

    data = request.get_json(silent=True) or {}
    kunjungan_id = data.get("kunjungan_id")
    paket_id = data.get("paket_id")
    if not kunjungan_id or not paket_id:
        return jsonify({"success": False, "message": "kunjungan_id dan paket_id wajib diisi"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT ruangan_id, instalasi_id, dokter_id, cara_bayar_id, penjamin_id, kelas_pelayanan_id
            FROM kunjungan_trx
            WHERE kunjungan_id = %s
        """, (int(kunjungan_id),))
        kr = cur.fetchone()
        if not kr:
            return jsonify({"success": False, "message": "Kunjungan tidak ditemukan"}), 404
        ruangan_id, instalasi_id, dokter_id, cara_bayar_id, penjamin_id, kelas_id = kr
        user_id = session.get("users_id") or session.get("user_id") or 1

        tindakan_map, bmhp_map, obat_map = _fetch_paket_items(cur, [int(paket_id)])
        t_items = tindakan_map.get(int(paket_id), [])
        b_items = bmhp_map.get(int(paket_id), [])
        o_items = obat_map.get(int(paket_id), [])

        inserted_tindakan = 0
        for t in t_items:
            # Cari tarif spesifik kelas & cara bayar kunjungan, fallback ke referensi paket
            cur.execute("""
                SELECT tarif_total
                FROM tarif_tindakan_mst
                WHERE tindakan_id = %s
                  AND (%s IS NULL OR kelas_pelayanan_id = %s)
                  AND (%s IS NULL OR cara_bayar_id = %s)
                  AND COALESCE(status, true) = true
                LIMIT 1
            """, (t["tindakan_id"], kelas_id, kelas_id, cara_bayar_id, cara_bayar_id))
            tr = cur.fetchone()
            harga = float(tr[0]) if tr else float(t.get("harga_satuan_paket") or t.get("harga") or 0)

            cur.execute("""
                INSERT INTO kunjungan_detail (
                    kunjungan_id, tindakan_id, ruangan_id, instalasi_id,
                    dokter_id, users_id, cara_bayar_id, penjamin_id,
                    kelas_pelayanan_id, tanggal_tindakan, jumlah, harga
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, NOW(), %s, %s)
            """, (
                int(kunjungan_id), t["tindakan_id"], ruangan_id, instalasi_id,
                dokter_id, user_id, cara_bayar_id, penjamin_id,
                kelas_id, int(t.get("qty") or 1), harga,
            ))
            inserted_tindakan += 1

        conn.commit()
        return jsonify({
            "success": True,
            "inserted_tindakan": inserted_tindakan,
            "bmhp_items": b_items,
            "obat_items": o_items,
        })
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "message": str(e)}), 500
    finally:
        cur.close()
        conn.close()
