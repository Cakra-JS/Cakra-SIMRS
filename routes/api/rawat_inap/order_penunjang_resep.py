from datetime import datetime
from flask import Blueprint, jsonify, request, session

from extensions.db import get_db
from routes.api.soap.soap import (
    ensure_pa_order_table,
    ensure_standalone_order_schema,
    to_int,
)


order_penunjang_resep_api = Blueprint("order_penunjang_resep_api", __name__)


def _resolve_visit_context(cur, kunjungan_id, kunjungan_inap_id=None):
    """Fetch kunjungan_trx & optional kunjungan_inap_trx metadata."""
    cur.execute(
        """
        SELECT dokter_id, ruangan_id, pasien_id
        FROM kunjungan_trx
        WHERE kunjungan_id = %s
        """,
        (kunjungan_id,),
    )
    row = cur.fetchone()
    if not row:
        raise ValueError("Kunjungan tidak ditemukan")

    dokter_id, ruangan_asal_id, pasien_id = row

    if kunjungan_inap_id:
        cur.execute(
            """
            SELECT ruangan_id, dpjp1_id
            FROM kunjungan_inap_trx
            WHERE kunjungan_inap_id = %s
              AND kunjungan_id = %s
            """,
            (kunjungan_inap_id, kunjungan_id),
        )
        inap_row = cur.fetchone()
        if not inap_row:
            raise ValueError("Data kunjungan Rawat Inap tidak ditemukan")
        ruangan_asal_id = inap_row[0] or ruangan_asal_id
        if inap_row[1]:
            dokter_id = inap_row[1]

    return dokter_id, ruangan_asal_id, pasien_id


@order_penunjang_resep_api.route("/api/rawat_inap/orders/<int:kunjungan_id>", methods=["GET"])
def list_orders_rawat_inap(kunjungan_id):
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_standalone_order_schema(cur)
        conn.commit()

        # -----------------------------------------------------
        # 1. E-RESEP
        # -----------------------------------------------------
        cur.execute(
            """
            SELECT
                e.eresep_id,
                e.nomor_eresep,
                e.tanggal_eresep,
                COALESCE(e.status_antrian, 'ANTRIAN'),
                e.obat_penjualan_id,
                p.no_penjualan,
                e.soap_id,
                s.tanggal_soap,
                COALESCE(e.is_standalone, FALSE)
            FROM eresep_trx e
            LEFT JOIN obat_penjualan_trx p
                ON p.obat_penjualan_id = e.obat_penjualan_id
            LEFT JOIN soap_trx s
                ON s.soap_id = e.soap_id
            WHERE e.kunjungan_id = %s
            ORDER BY e.tanggal_eresep DESC NULLS LAST, e.eresep_id DESC
            """,
            (kunjungan_id,),
        )
        resep_rows = cur.fetchall()
        eresep_ids = [r[0] for r in resep_rows]

        resep_detail_map = {}
        if eresep_ids:
            cur.execute(
                """
                SELECT
                    d.eresep_id,
                    d.is_racikan,
                    d.racikan_group_id,
                    d.nama_racikan,
                    o.nama_obat,
                    d.qty_diminta,
                    d.qty_diminta_racikan,
                    d.signa
                FROM eresep_detail d
                JOIN obat_mst o ON o.obat_id = d.obat_id
                WHERE d.eresep_id = ANY(%s)
                ORDER BY d.detail_id ASC
                """,
                (eresep_ids,),
            )
            for dr in cur.fetchall():
                resep_detail_map.setdefault(dr[0], []).append(dr)

        eresep_list = []
        for r in resep_rows:
            eid = r[0]
            raw_details = resep_detail_map.get(eid, [])
            items = []
            racikan_map = {}
            for dr in raw_details:
                is_racikan = bool(dr[1])
                group_id = dr[2]
                if not is_racikan:
                    items.append(
                        {
                            "is_racikan": False,
                            "nama": dr[4],
                            "qty": float(dr[5] or 0),
                            "signa": dr[7] or "",
                        }
                    )
                else:
                    if group_id not in racikan_map:
                        racikan_map[group_id] = {
                            "is_racikan": True,
                            "nama": dr[3] or "Racikan",
                            "qty": float(dr[6] or dr[5] or 0),
                            "signa": dr[7] or "",
                            "items": [],
                        }
                    racikan_map[group_id]["items"].append(
                        {"nama": dr[4], "qty": float(dr[5] or 0)}
                    )
            items.extend(racikan_map.values())

            eresep_list.append(
                {
                    "eresep_id": eid,
                    "nomor_eresep": r[1] or "-",
                    "tanggal": r[2].strftime("%Y-%m-%d %H:%M") if r[2] else "",
                    "status_antrian": r[3],
                    "sudah_proses": r[4] is not None,
                    "no_penjualan": r[5] or "",
                    "soap_id": r[6],
                    "soap_tanggal": r[7].strftime("%Y-%m-%d %H:%M") if r[7] else "",
                    "is_standalone": bool(r[8]),
                    "items": items,
                }
            )

        # -----------------------------------------------------
        # 2. LAB KLINIK
        # -----------------------------------------------------
        cur.execute(
            """
            SELECT
                l.lab_order_id,
                l.nomor_order_lab,
                l.tanggal_order,
                COALESCE(l.status_antrian, 'ANTRIAN'),
                l.lab_kunjungan_id,
                l.soap_id,
                s.tanggal_soap,
                COALESCE(l.is_standalone, FALSE)
            FROM lab_order_trx l
            LEFT JOIN soap_trx s
                ON s.soap_id = l.soap_id
            WHERE l.kunjungan_id = %s
            ORDER BY l.tanggal_order DESC NULLS LAST, l.lab_order_id DESC
            """,
            (kunjungan_id,),
        )
        lab_rows = cur.fetchall()
        lab_ids = [r[0] for r in lab_rows]

        lab_detail_map = {}
        if lab_ids:
            cur.execute(
                """
                SELECT
                    lod.lab_order_id,
                    lp.lab_pemeriksaan_id,
                    lj.nama_jenis,
                    lp.nama_pemeriksaan,
                    lod.qty,
                    lod.harga
                FROM lab_order_detail lod
                JOIN lab_pemeriksaan_mst lp
                    ON lp.lab_pemeriksaan_id = lod.pemeriksaan_lab_id
                LEFT JOIN lab_jenis_pemeriksaan_mst lj
                    ON lj.lab_jenis_pemeriksaan_id = lp.lab_jenis_pemeriksaan_id
                WHERE lod.lab_order_id = ANY(%s)
                ORDER BY lj.nama_jenis, lp.nama_pemeriksaan
                """,
                (lab_ids,),
            )
            for ld in cur.fetchall():
                lab_detail_map.setdefault(ld[0], []).append(
                    {
                        "pemeriksaan_lab_id": ld[1],
                        "kelompok": ld[2] or "-",
                        "nama": ld[3],
                        "qty": int(ld[4] or 1),
                        "tarif": float(ld[5] or 0),
                    }
                )

        lab_list = [
            {
                "lab_order_id": r[0],
                "nomor_order_lab": r[1] or "-",
                "tanggal": r[2].strftime("%Y-%m-%d %H:%M") if r[2] else "",
                "status_antrian": r[3],
                "sudah_proses": r[4] is not None or r[3] != "ANTRIAN",
                "soap_id": r[5],
                "soap_tanggal": r[6].strftime("%Y-%m-%d %H:%M") if r[6] else "",
                "is_standalone": bool(r[7]),
                "items": lab_detail_map.get(r[0], []),
            }
            for r in lab_rows
        ]

        # -----------------------------------------------------
        # 3. PATOLOGI ANATOMI (PA)
        # -----------------------------------------------------
        ensure_pa_order_table(cur)
        cur.execute(
            """
            SELECT
                pa.pa_order_id,
                pa.nomor_order_pa,
                pa.tanggal_order,
                pa.jenis_pemeriksaan,
                pa.lokasi_jaringan,
                pa.cara_pengambilan,
                pa.cairan_fiksasi,
                pa.diagnosis_klinis,
                pa.keterangan_klinis,
                pa.waktu_pengambilan,
                COALESCE(pa.status_antrian, 'MENUNGGU'),
                pa.soap_id,
                s.tanggal_soap,
                COALESCE(pa.is_standalone, FALSE)
            FROM pa_order_trx pa
            LEFT JOIN soap_trx s
                ON s.soap_id = pa.soap_id
            WHERE pa.kunjungan_id = %s
            ORDER BY pa.tanggal_order DESC NULLS LAST, pa.pa_order_id DESC
            """,
            (kunjungan_id,),
        )
        pa_list = [
            {
                "pa_order_id": r[0],
                "nomor_order_pa": r[1] or "-",
                "tanggal": r[2].strftime("%Y-%m-%d %H:%M") if r[2] else "",
                "jenis_pemeriksaan": r[3],
                "lokasi_jaringan": r[4] or "",
                "cara_pengambilan": r[5] or "",
                "cairan_fiksasi": r[6] or "",
                "diagnosis_klinis": r[7] or "",
                "keterangan_klinis": r[8] or "",
                "waktu_pengambilan": r[9].strftime("%Y-%m-%d %H:%M") if r[9] else "",
                "status_antrian": r[10],
                "sudah_proses": r[10] not in ("MENUNGGU", "ANTRIAN"),
                "soap_id": r[11],
                "soap_tanggal": r[12].strftime("%Y-%m-%d %H:%M") if r[12] else "",
                "is_standalone": bool(r[13]),
            }
            for r in cur.fetchall()
        ]

        # -----------------------------------------------------
        # 4. RADIOLOGI
        # -----------------------------------------------------
        cur.execute(
            """
            SELECT
                ro.radiologi_order_id,
                ro.nomor_order_radiologi,
                ro.tanggal_order,
                COALESCE(ro.status_antrian, 'ANTRIAN'),
                ro.soap_id,
                s.tanggal_soap,
                COALESCE(ro.is_standalone, FALSE)
            FROM radiologi_order_trx ro
            LEFT JOIN soap_trx s
                ON s.soap_id = ro.soap_id
            WHERE ro.kunjungan_id = %s
            ORDER BY ro.tanggal_order DESC NULLS LAST, ro.radiologi_order_id DESC
            """,
            (kunjungan_id,),
        )
        rad_rows = cur.fetchall()
        rad_ids = [r[0] for r in rad_rows]

        rad_detail_map = {}
        if rad_ids:
            cur.execute(
                """
                SELECT
                    rod.radiologi_order_id,
                    rod.radiologi_tindakan_id,
                    rt.radiologi_tindakan_nama,
                    rm.radiologi_modalitas_nama,
                    rod.qty,
                    rod.harga
                FROM radiologi_order_detail rod
                LEFT JOIN radiologi_tindakan_mst rt
                    ON rt.radiologi_tindakan_id = rod.radiologi_tindakan_id
                LEFT JOIN radiologi_modalitas_mst rm
                    ON rm.radiologi_modalitas_id = rt.radiologi_modalitas_id
                WHERE rod.radiologi_order_id = ANY(%s)
                ORDER BY rod.radiologi_order_detail_id ASC
                """,
                (rad_ids,),
            )
            for rd in cur.fetchall():
                rad_detail_map.setdefault(rd[0], []).append(
                    {
                        "radiologi_tindakan_id": rd[1],
                        "nama": rd[2] or "-",
                        "modalitas": rd[3] or "-",
                        "qty": int(rd[4] or 1),
                        "tarif": float(rd[5] or 0),
                    }
                )

        rad_list = [
            {
                "radiologi_order_id": r[0],
                "nomor_order_radiologi": r[1] or "-",
                "tanggal": r[2].strftime("%Y-%m-%d %H:%M") if r[2] else "",
                "status_antrian": r[3],
                "sudah_proses": r[3] != "ANTRIAN",
                "soap_id": r[4],
                "soap_tanggal": r[5].strftime("%Y-%m-%d %H:%M") if r[5] else "",
                "is_standalone": bool(r[6]),
                "items": rad_detail_map.get(r[0], []),
            }
            for r in rad_rows
        ]

        return jsonify(
            {
                "success": True,
                "eresep": eresep_list,
                "lab": lab_list,
                "pa": pa_list,
                "radiologi": rad_list,
            }
        )
    except Exception as e:
        conn.rollback()
        print("[ERROR LIST RI ORDERS]:", e)
        return jsonify({"success": False, "msg": "Gagal memuat daftar order"}), 500
    finally:
        cur.close()
        conn.close()


@order_penunjang_resep_api.route("/api/rawat_inap/orders/resep/save", methods=["POST"])
def save_standalone_resep():
    user_id = session.get("users_id")
    if not user_id:
        return jsonify({"success": False, "msg": "Sesi habis / tidak ada users_id"}), 401

    data = request.get_json(silent=True) or {}
    kunjungan_id = to_int(data.get("kunjungan_id"))
    kunjungan_inap_id = to_int(data.get("kunjungan_inap_id"))
    resep = data.get("resep") or []

    if not kunjungan_id:
        return jsonify({"success": False, "msg": "Kunjungan tidak valid"}), 400
    if not isinstance(resep, list) or not resep:
        return jsonify({"success": False, "msg": "Daftar obat e-resep masih kosong"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_standalone_order_schema(cur)
        dokter_id, ruangan_asal_id, pasien_id = _resolve_visit_context(
            cur, kunjungan_id, kunjungan_inap_id
        )

        tanggal_str = data.get("tanggal")
        try:
            tanggal_eresep = (
                datetime.strptime(tanggal_str, "%Y-%m-%dT%H:%M")
                if tanggal_str
                else datetime.now()
            )
        except Exception:
            tanggal_eresep = datetime.now()

        today = datetime.now().date()
        ruangan_tujuan_id = 4  # FARMASI

        cur.execute(
            """
            INSERT INTO eresep_counter
                (tanggal, ruangan_tujuan_id, last_no_antrian, last_no_eresep)
            VALUES (%s, %s, 1, 1)
            ON CONFLICT (tanggal, ruangan_tujuan_id)
            DO UPDATE
            SET last_no_antrian = eresep_counter.last_no_antrian + 1
            RETURNING last_no_antrian, last_no_eresep
            """,
            (today, ruangan_tujuan_id),
        )
        no_antrian, last_seq = cur.fetchone()
        nomor_eresep = f"ER-{today.strftime('%Y%m%d')}-{last_seq:04d}"

        cur.execute(
            """
            UPDATE eresep_counter
            SET last_no_eresep = last_no_eresep + 1
            WHERE tanggal = %s AND ruangan_tujuan_id = %s
            """,
            (today, ruangan_tujuan_id),
        )

        cur.execute(
            """
            INSERT INTO eresep_trx (
                kunjungan_id,
                kunjungan_inap_id,
                dokter_id,
                pasien_id,
                users_id,
                status_antrian,
                ruangan_asal_id,
                ruangan_tujuan_id,
                soap_id,
                no_antrian,
                nomor_eresep,
                tanggal_eresep,
                is_standalone
            )
            VALUES (%s, %s, %s, %s, %s, 'ANTRIAN', %s, %s, NULL, %s, %s, %s, TRUE)
            RETURNING eresep_id
            """,
            (
                kunjungan_id,
                kunjungan_inap_id,
                dokter_id,
                pasien_id,
                user_id,
                ruangan_asal_id,
                ruangan_tujuan_id,
                no_antrian,
                nomor_eresep,
                tanggal_eresep,
            ),
        )
        eresep_id = cur.fetchone()[0]

        for r in resep:
            qty_racikan = (
                float(r["qty_racikan"])
                if r.get("is_racikan") and r.get("qty_racikan") is not None
                else None
            )
            cur.execute(
                """
                INSERT INTO eresep_detail (
                    eresep_id,
                    obat_id,
                    qty_diminta,
                    qty_diminta_racikan,
                    signa,
                    is_racikan,
                    racikan_group_id,
                    nama_racikan,
                    kekuatan_total,
                    satuan_kekuatan
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    eresep_id,
                    r["id"],
                    float(r["qty"]),
                    qty_racikan,
                    r["signa"],
                    bool(r.get("is_racikan", False)),
                    r.get("racikan_group_id"),
                    r.get("nama_racikan"),
                    r.get("kekuatan_total"),
                    r.get("satuan_kekuatan"),
                ),
            )

        conn.commit()
        return jsonify(
            {
                "success": True,
                "eresep_id": eresep_id,
                "nomor_eresep": nomor_eresep,
            }
        )
    except Exception as e:
        conn.rollback()
        print("[ERROR SAVE STANDALONE RESEP]:", e)
        return jsonify({"success": False, "msg": str(e)}), 400
    finally:
        cur.close()
        conn.close()


@order_penunjang_resep_api.route("/api/rawat_inap/orders/resep/<int:eresep_id>", methods=["DELETE"])
def delete_standalone_resep(eresep_id):
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute(
            "SELECT obat_penjualan_id FROM eresep_trx WHERE eresep_id = %s",
            (eresep_id,),
        )
        row = cur.fetchone()
        if not row:
            return jsonify({"success": False, "msg": "Order resep tidak ditemukan"}), 404
        if row[0] is not None:
            return jsonify({"success": False, "msg": "Resep sudah diproses farmasi dan tidak dapat dihapus"}), 400

        cur.execute("DELETE FROM eresep_detail WHERE eresep_id = %s", (eresep_id,))
        cur.execute("DELETE FROM eresep_trx WHERE eresep_id = %s", (eresep_id,))
        conn.commit()
        return jsonify({"success": True})
    except Exception as e:
        conn.rollback()
        print("[ERROR DELETE STANDALONE RESEP]:", e)
        return jsonify({"success": False, "msg": "Gagal menghapus order resep"}), 500
    finally:
        cur.close()
        conn.close()


@order_penunjang_resep_api.route("/api/rawat_inap/orders/lab/save", methods=["POST"])
def save_standalone_lab_pa():
    user_id = session.get("users_id")
    if not user_id:
        return jsonify({"success": False, "msg": "Sesi habis / tidak ada users_id"}), 401

    data = request.get_json(silent=True) or {}
    kunjungan_id = to_int(data.get("kunjungan_id"))
    kunjungan_inap_id = to_int(data.get("kunjungan_inap_id"))
    lab_list = data.get("orderLabList") or []
    pa_list = data.get("orderPaList") or []

    if not kunjungan_id:
        return jsonify({"success": False, "msg": "Kunjungan tidak valid"}), 400
    if not lab_list and not pa_list:
        return jsonify({"success": False, "msg": "Pilih minimal satu pemeriksaan Lab atau PA"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_standalone_order_schema(cur)
        dokter_id, ruangan_asal_id, pasien_id = _resolve_visit_context(
            cur, kunjungan_id, kunjungan_inap_id
        )

        lab_order_id = None
        nomor_order_lab = None
        if lab_list:
            for i, lab in enumerate(lab_list):
                if not lab.get("pemeriksaan_lab_id"):
                    raise ValueError(f"LAB index {i} tidak valid")
                if lab.get("tarif") is None:
                    raise ValueError(f"LAB index {i} tidak punya tarif")

            today = datetime.now().date()
            ruangan_tujuan_id = 6  # LABORATORIUM
            cur.execute(
                """
                INSERT INTO lab_order_counter (tanggal, ruangan_tujuan_id, last_no)
                VALUES (%s, %s, 1)
                ON CONFLICT (tanggal, ruangan_tujuan_id)
                DO UPDATE SET last_no = lab_order_counter.last_no + 1
                RETURNING last_no
                """,
                (today, ruangan_tujuan_id),
            )
            last_no = cur.fetchone()[0]
            nomor_order_lab = f"LB-{today.strftime('%Y%m%d')}-{last_no:04d}"

            cur.execute(
                """
                INSERT INTO lab_order_trx (
                    soap_id,
                    kunjungan_id,
                    pasien_id,
                    dokter_id,
                    users_id,
                    ruangan_asal_id,
                    ruangan_tujuan_id,
                    status_antrian,
                    nomor_order_lab,
                    tanggal_order,
                    created_at,
                    is_standalone
                )
                VALUES (NULL, %s, %s, %s, %s, %s, %s, 'ANTRIAN', %s, NOW(), NOW(), TRUE)
                RETURNING lab_order_id
                """,
                (
                    kunjungan_id,
                    pasien_id,
                    dokter_id,
                    user_id,
                    ruangan_asal_id,
                    ruangan_tujuan_id,
                    nomor_order_lab,
                ),
            )
            lab_order_id = cur.fetchone()[0]

            for lab in lab_list:
                cur.execute(
                    """
                    INSERT INTO lab_order_detail (
                        lab_order_id,
                        pemeriksaan_lab_id,
                        qty,
                        harga,
                        catatan
                    )
                    VALUES (%s, %s, %s, %s, %s)
                    """,
                    (
                        lab_order_id,
                        int(lab["pemeriksaan_lab_id"]),
                        int(lab.get("qty", 1)),
                        float(lab["tarif"]),
                        lab.get("catatan", ""),
                    ),
                )

        pa_order_ids = []
        if pa_list:
            today_pa = datetime.now().date()
            cur.execute(
                "SELECT COUNT(*) FROM pa_order_trx WHERE DATE(tanggal_order) = %s",
                (today_pa,),
            )
            seq_pa = (cur.fetchone()[0] or 0) + 1
            for idx_pa, pa in enumerate(pa_list):
                jenis_pa = (pa.get("jenis_pemeriksaan") or "").strip()
                if not jenis_pa:
                    raise ValueError(f"Patologi Anatomi index {idx_pa} tidak punya jenis_pemeriksaan")
                nomor_order_pa = f"PA-{today_pa.strftime('%Y%m%d')}-{(seq_pa + idx_pa):04d}"
                waktu_ambil = pa.get("waktu_pengambilan") or None
                cur.execute(
                    """
                    INSERT INTO pa_order_trx (
                        soap_id, kunjungan_id, pasien_id, dokter_id, users_id,
                        nomor_order_pa, tanggal_order, jenis_pemeriksaan,
                        lokasi_jaringan, cara_pengambilan, cairan_fiksasi,
                        diagnosis_klinis, keterangan_klinis, waktu_pengambilan,
                        status_antrian, created_at, is_standalone
                    )
                    VALUES (
                        NULL, %s, %s, %s, %s,
                        %s, NOW(), %s,
                        %s, %s, %s,
                        %s, %s, %s,
                        'MENUNGGU', NOW(), TRUE
                    )
                    RETURNING pa_order_id
                    """,
                    (
                        kunjungan_id,
                        pasien_id,
                        dokter_id,
                        user_id,
                        nomor_order_pa,
                        jenis_pa,
                        (pa.get("lokasi_jaringan") or "").strip(),
                        (pa.get("cara_pengambilan") or "").strip(),
                        (pa.get("cairan_fiksasi") or "").strip(),
                        (pa.get("diagnosis_klinis") or "").strip(),
                        (pa.get("keterangan_klinis") or "").strip(),
                        waktu_ambil,
                    ),
                )
                pa_order_ids.append(cur.fetchone()[0])

        conn.commit()
        return jsonify(
            {
                "success": True,
                "lab_order_id": lab_order_id,
                "nomor_order_lab": nomor_order_lab,
                "pa_order_ids": pa_order_ids,
            }
        )
    except Exception as e:
        conn.rollback()
        print("[ERROR SAVE STANDALONE LAB/PA]:", e)
        return jsonify({"success": False, "msg": str(e)}), 400
    finally:
        cur.close()
        conn.close()


@order_penunjang_resep_api.route("/api/rawat_inap/orders/lab/<int:lab_order_id>", methods=["DELETE"])
def delete_standalone_lab(lab_order_id):
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute(
            "SELECT status_antrian, lab_kunjungan_id FROM lab_order_trx WHERE lab_order_id = %s",
            (lab_order_id,),
        )
        row = cur.fetchone()
        if not row:
            return jsonify({"success": False, "msg": "Order lab tidak ditemukan"}), 404
        if row[1] is not None or (row[0] or "ANTRIAN") != "ANTRIAN":
            return jsonify({"success": False, "msg": f"Order lab sudah {row[0]} dan tidak dapat dihapus"}), 400

        cur.execute("DELETE FROM lab_order_detail WHERE lab_order_id = %s", (lab_order_id,))
        cur.execute("DELETE FROM lab_order_trx WHERE lab_order_id = %s", (lab_order_id,))
        conn.commit()
        return jsonify({"success": True})
    except Exception as e:
        conn.rollback()
        print("[ERROR DELETE STANDALONE LAB]:", e)
        return jsonify({"success": False, "msg": "Gagal menghapus order lab"}), 500
    finally:
        cur.close()
        conn.close()


@order_penunjang_resep_api.route("/api/rawat_inap/orders/pa/<int:pa_order_id>", methods=["DELETE"])
def delete_standalone_pa(pa_order_id):
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute(
            "SELECT status_antrian FROM pa_order_trx WHERE pa_order_id = %s",
            (pa_order_id,),
        )
        row = cur.fetchone()
        if not row:
            return jsonify({"success": False, "msg": "Order PA tidak ditemukan"}), 404
        if (row[0] or "MENUNGGU") not in ("MENUNGGU", "ANTRIAN"):
            return jsonify({"success": False, "msg": f"Order PA sudah {row[0]} dan tidak dapat dihapus"}), 400

        cur.execute("DELETE FROM pa_order_trx WHERE pa_order_id = %s", (pa_order_id,))
        conn.commit()
        return jsonify({"success": True})
    except Exception as e:
        conn.rollback()
        print("[ERROR DELETE STANDALONE PA]:", e)
        return jsonify({"success": False, "msg": "Gagal menghapus order PA"}), 500
    finally:
        cur.close()
        conn.close()


@order_penunjang_resep_api.route("/api/rawat_inap/orders/radiologi/save", methods=["POST"])
def save_standalone_radiologi():
    user_id = session.get("users_id")
    if not user_id:
        return jsonify({"success": False, "msg": "Sesi habis / tidak ada users_id"}), 401

    data = request.get_json(silent=True) or {}
    kunjungan_id = to_int(data.get("kunjungan_id"))
    kunjungan_inap_id = to_int(data.get("kunjungan_inap_id"))
    rad_list = data.get("orderRadiologiList") or data.get("orderRadList") or []

    if not kunjungan_id:
        return jsonify({"success": False, "msg": "Kunjungan tidak valid"}), 400
    if not isinstance(rad_list, list) or not rad_list:
        return jsonify({"success": False, "msg": "Pilih minimal satu pemeriksaan radiologi"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_standalone_order_schema(cur)
        dokter_id, ruangan_asal_id, pasien_id = _resolve_visit_context(
            cur, kunjungan_id, kunjungan_inap_id
        )

        today = datetime.now().date()
        ruangan_tujuan_id = 11  # RADIOLOGI
        cur.execute(
            """
            INSERT INTO radiologi_order_counter (tanggal, ruangan_tujuan_id, last_no)
            VALUES (%s, %s, 1)
            ON CONFLICT (tanggal, ruangan_tujuan_id)
            DO UPDATE SET last_no = radiologi_order_counter.last_no + 1
            RETURNING last_no
            """,
            (today, ruangan_tujuan_id),
        )
        no_antrian = cur.fetchone()[0]
        nomor_order_radiologi = f"RAD-{today.strftime('%Y%m%d')}-{no_antrian:04d}"

        cur.execute(
            """
            INSERT INTO radiologi_order_trx (
                soap_id,
                kunjungan_id,
                kunjungan_inap_id,
                pasien_id,
                dokter_id,
                users_id,
                ruangan_asal_id,
                ruangan_tujuan_id,
                status_antrian,
                no_antrian,
                nomor_order_radiologi,
                tanggal_order,
                created_at,
                is_standalone
            )
            VALUES (NULL, %s, %s, %s, %s, %s, %s, %s, 'ANTRIAN', %s, %s, NOW(), NOW(), TRUE)
            RETURNING radiologi_order_id
            """,
            (
                kunjungan_id,
                kunjungan_inap_id,
                pasien_id,
                dokter_id,
                user_id,
                ruangan_asal_id,
                ruangan_tujuan_id,
                no_antrian,
                nomor_order_radiologi,
            ),
        )
        radiologi_order_id = cur.fetchone()[0]

        for rad in rad_list:
            radiologi_tindakan_id = int(rad["radiologi_tindakan_id"])
            tindakan_id = int(rad["tindakan_id"])
            tarif_tindakan_id = int(rad["tarif_tindakan_id"])
            qty = int(rad.get("qty") or 1)
            if qty <= 0:
                raise ValueError("Qty radiologi harus lebih dari 0")

            cur.execute(
                """
                SELECT tarif_total
                FROM tarif_tindakan_mst
                WHERE tarif_tindakan_id = %s
                  AND tindakan_id = %s
                  AND status = TRUE
                LIMIT 1
                """,
                (tarif_tindakan_id, tindakan_id),
            )
            tarif_row = cur.fetchone()
            if not tarif_row:
                raise ValueError(f"Tarif Radiologi tidak aktif (tindakan_id={tindakan_id})")

            harga = float(tarif_row[0] or 0)
            subtotal = harga * qty

            cur.execute(
                """
                INSERT INTO radiologi_order_detail (
                    radiologi_order_id,
                    radiologi_tindakan_id,
                    tindakan_id,
                    tarif_tindakan_id,
                    qty,
                    harga,
                    subtotal,
                    catatan,
                    created_at
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, NOW())
                RETURNING radiologi_order_detail_id
                """,
                (
                    radiologi_order_id,
                    radiologi_tindakan_id,
                    tindakan_id,
                    tarif_tindakan_id,
                    qty,
                    harga,
                    subtotal,
                    rad.get("catatan") or "",
                ),
            )
            radiologi_order_detail_id = cur.fetchone()[0]

            cur.execute(
                """
                SELECT komponen_tarif_id, jumlah
                FROM tarif_tindakan_komponen
                WHERE tarif_tindakan_id = %s
                ORDER BY komponen_tarif_id
                """,
                (tarif_tindakan_id,),
            )
            for komponen_id, jumlah in cur.fetchall():
                harga_satuan = float(jumlah or 0)
                cur.execute(
                    """
                    INSERT INTO radiologi_order_detail_komponen (
                        radiologi_order_detail_id,
                        komponen_tarif_id,
                        harga_satuan,
                        subtotal,
                        created_at
                    )
                    VALUES (%s, %s, %s, %s, NOW())
                    """,
                    (
                        radiologi_order_detail_id,
                        komponen_id,
                        harga_satuan,
                        harga_satuan * qty,
                    ),
                )

        conn.commit()
        return jsonify(
            {
                "success": True,
                "radiologi_order_id": radiologi_order_id,
                "nomor_order_radiologi": nomor_order_radiologi,
            }
        )
    except Exception as e:
        conn.rollback()
        print("[ERROR SAVE STANDALONE RADIOLOGI]:", e)
        return jsonify({"success": False, "msg": str(e)}), 400
    finally:
        cur.close()
        conn.close()


@order_penunjang_resep_api.route("/api/rawat_inap/orders/radiologi/<int:radiologi_order_id>", methods=["DELETE"])
def delete_standalone_radiologi(radiologi_order_id):
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute(
            "SELECT status_antrian FROM radiologi_order_trx WHERE radiologi_order_id = %s",
            (radiologi_order_id,),
        )
        row = cur.fetchone()
        if not row:
            return jsonify({"success": False, "msg": "Order radiologi tidak ditemukan"}), 404
        if (row[0] or "ANTRIAN") != "ANTRIAN":
            return jsonify({"success": False, "msg": f"Order radiologi sudah {row[0]} dan tidak dapat dihapus"}), 400

        cur.execute(
            """
            DELETE FROM radiologi_order_detail_komponen
            WHERE radiologi_order_detail_id IN (
                SELECT radiologi_order_detail_id
                FROM radiologi_order_detail
                WHERE radiologi_order_id = %s
            )
            """,
            (radiologi_order_id,),
        )
        cur.execute("DELETE FROM radiologi_order_detail WHERE radiologi_order_id = %s", (radiologi_order_id,))
        cur.execute("DELETE FROM radiologi_order_trx WHERE radiologi_order_id = %s", (radiologi_order_id,))
        conn.commit()
        return jsonify({"success": True})
    except Exception as e:
        conn.rollback()
        print("[ERROR DELETE STANDALONE RADIOLOGI]:", e)
        return jsonify({"success": False, "msg": "Gagal menghapus order radiologi"}), 500
    finally:
        cur.close()
        conn.close()
