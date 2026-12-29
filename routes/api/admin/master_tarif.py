from flask import Blueprint, jsonify, request
from extensions.db import get_db

master_tarif_api = Blueprint(
    "master_tarif_api",
    __name__,
    url_prefix="/api/admin/master_tarif"
)

# =====================================================
# LIST TARIF
# =====================================================

@master_tarif_api.route("/list", methods=["GET"])
def list_tarif():

    conn = get_db()
    cur = conn.cursor()

    try:

        search = request.args.get("search", "").strip()
        status = request.args.get("status")

        page = int(request.args.get("page", 1))
        limit = int(request.args.get("limit", 50))

        offset = (page - 1) * limit

        query = """
            SELECT
                tt.tarif_tindakan_id,
                t.tindakan_nama,
                kp.kelas_pelayanan_nama,
                cb.cara_bayar_nama,
                tt.tarif_total,
                tt.status,
                COALESCE(t.auto_charge, FALSE) AS auto_charge
            FROM tarif_tindakan_mst tt
            JOIN tindakan_mst t 
                ON t.tindakan_id = tt.tindakan_id
            JOIN kelas_pelayanan_mst kp 
                ON kp.kelas_pelayanan_id = tt.kelas_pelayanan_id
            JOIN cara_bayar_mst cb 
                ON cb.cara_bayar_id = tt.cara_bayar_id
            WHERE 1=1
        """

        params = []

        # =========================================
        # FILTER SEARCH
        # =========================================
        if search:
            query += """
                AND (
                    t.tindakan_nama ILIKE %s
                )
            """
            params.append(f"%{search}%")

        # =========================================
        # FILTER STATUS
        # =========================================
        if status in ["true", "false"]:
            query += " AND tt.status = %s"
            params.append(status == "true")

        # =========================================
        # ORDER
        # =========================================
        query += """
            ORDER BY 
                t.tindakan_nama ASC,
                kp.kelas_pelayanan_nama ASC
        """

        # =========================================
        # PAGINATION
        # =========================================
        query += " LIMIT %s OFFSET %s"
        params.append(limit)
        params.append(offset)

        cur.execute(query, params)

        rows = cur.fetchall()

        data = []

        for r in rows:
            data.append({
                "tarif_tindakan_id": r[0],
                "tindakan": r[1],
                "kelas": r[2],
                "cara_bayar": r[3],
                "total": float(r[4]) if r[4] else 0,
                "status": bool(r[5]),
                "auto_charge": bool(r[6])
            })

        # =========================================
        # TOTAL DATA
        # =========================================
        count_query = """
            SELECT COUNT(*)
            FROM tarif_tindakan_mst tt
            JOIN tindakan_mst t 
                ON t.tindakan_id = tt.tindakan_id
            WHERE 1=1
        """

        count_params = []

        if search:
            count_query += " AND t.tindakan_nama ILIKE %s"
            count_params.append(f"%{search}%")

        if status in ["true", "false"]:
            count_query += " AND tt.status = %s"
            count_params.append(status == "true")

        cur.execute(count_query, count_params)
        total = cur.fetchone()[0]

        return jsonify({
            "success": True,
            "page": page,
            "limit": limit,
            "total": total,
            "data": data
        })

    except Exception as e:

        return jsonify({
            "success": False,
            "message": str(e)
        })

    finally:

        cur.close()
        conn.close()

# =====================================================
# GET DETAIL TARIF
# =====================================================

@master_tarif_api.route("/get/<int:id>", methods=["GET"])
def get_tarif(id):

    conn = get_db()
    cur = conn.cursor()

    try:

        # =========================================
        # AMBIL DATA TARIF + MASTER TINDAKAN
        # =========================================
        cur.execute("""
            SELECT
                tt.tarif_tindakan_id,
                tt.tindakan_id,
                t.tindakan_nama,

                tt.kelas_pelayanan_id,
                tt.cara_bayar_id,
                tt.status,

                t.kategori_tindakan_id,
                t.kelompok_bpjs_id,
                t.kelompok_keuangan_id,
                COALESCE(t.auto_charge, FALSE) AS auto_charge

            FROM tarif_tindakan_mst tt
            JOIN tindakan_mst t
                ON t.tindakan_id = tt.tindakan_id
            WHERE tt.tarif_tindakan_id = %s
        """, (id,))

        row = cur.fetchone()

        if not row:
            return jsonify({
                "success": False,
                "message": "Data tidak ditemukan"
            })

        tarif_id = row[0]

        data = {
            "tarif_tindakan_id": tarif_id,
            "tindakan_id": row[1],
            "tindakan_nama": row[2],

            "kelas_pelayanan_id": row[3],
            "cara_bayar_id": row[4],
            "status": row[5],

            "kategori_tindakan_id": row[6],
            "kelompok_bpjs_id": row[7],
            "kelompok_keuangan_id": row[8],
            "auto_charge": bool(row[9]),

            "komponen": []
        }

        # =========================================
        # AMBIL KOMPONEN TARIF
        # =========================================
        cur.execute("""
            SELECT
                tk.komponen_tarif_id,
                k.nama_komponen,
                tk.jumlah
            FROM tarif_tindakan_komponen tk
            JOIN komponen_tarif_mst k
                ON k.komponen_tarif_id = tk.komponen_tarif_id
            WHERE tk.tarif_tindakan_id = %s
        """, (tarif_id,))

        rows = cur.fetchall()

        for r in rows:
            data["komponen"].append({
                "komponen_id": r[0],
                "nama": r[1],
                "jumlah": float(r[2])
            })

        return jsonify({
            "success": True,
            "data": data
        })

    except Exception as e:

        return jsonify({
            "success": False,
            "message": str(e)
        })

    finally:

        cur.close()
        conn.close()



# =====================================================
# SAVE TARIF (INSERT / UPDATE)
# SMART UPDATE KOMPONEN DAN RUANGAN
# =====================================================

@master_tarif_api.route("/save", methods=["POST"])
def save_tarif():

    conn = get_db()
    cur = conn.cursor()

    try:

        data = request.get_json() or {}

        tarif_id = data.get("tarif_tindakan_id")

        tindakan_id = data.get("tindakan_id")
        kelas_pelayanan_id = data.get("kelas_pelayanan_id")
        cara_bayar_id = data.get("cara_bayar_id")

        kategori_tindakan_id = data.get("kategori_tindakan_id") or None
        kelompok_bpjs_id = data.get("kelompok_bpjs_id") or None
        kelompok_keuangan_id = data.get("kelompok_keuangan_id") or None

        status = data.get("status", True)

        # AUTO CHARGE
        auto_charge = bool(data.get("auto_charge", False))

        komponen = data.get("komponen", [])
        ruangan = data.get("ruangan", [])

        # =====================================
        # VALIDASI
        # =====================================

        if not tindakan_id or not kelas_pelayanan_id or not cara_bayar_id:
            return jsonify({
                "success": False,
                "message": "Tindakan, kelas pelayanan, dan cara bayar wajib dipilih"
            })

        if not komponen:
            return jsonify({
                "success": False,
                "message": "Minimal 1 komponen tarif"
            })

        if not ruangan:
            return jsonify({
                "success": False,
                "message": "Minimal pilih 1 ruangan"
            })

        # Validasi komponen
        komponen_ids = [
            int(k["komponen_id"]) for k in komponen
        ]

        if len(komponen_ids) != len(set(komponen_ids)):
            return jsonify({
                "success": False,
                "message": "Komponen tarif tidak boleh duplikat"
            })

        total = sum(float(k["jumlah"]) for k in komponen)

        tindakan_id = int(tindakan_id)
        kelas_pelayanan_id = int(kelas_pelayanan_id)
        cara_bayar_id = int(cara_bayar_id)

        new_ruangan = set(int(r) for r in ruangan)

        # =====================================
        # UPDATE MASTER TINDAKAN
        # =====================================

        cur.execute("""
            UPDATE tindakan_mst
            SET
                kategori_tindakan_id = %s,
                kelompok_bpjs_id = %s,
                kelompok_keuangan_id = %s,
                auto_charge = %s
            WHERE tindakan_id = %s
        """, (
            kategori_tindakan_id,
            kelompok_bpjs_id,
            kelompok_keuangan_id,
            auto_charge,
            tindakan_id
        ))

        # =====================================
        # CARI TARIF BERDASARKAN KOMBINASI
        # =====================================

        if tarif_id:

            cur.execute("""
                SELECT tarif_tindakan_id
                FROM tarif_tindakan_mst
                WHERE tarif_tindakan_id = %s
                FOR UPDATE
            """, (tarif_id,))

            row = cur.fetchone()

            if row:
                tarif_id = row[0]

            else:
                tarif_id = None

        if not tarif_id:

            cur.execute("""
                SELECT tarif_tindakan_id
                FROM tarif_tindakan_mst
                WHERE tindakan_id = %s
                  AND kelas_pelayanan_id = %s
                  AND cara_bayar_id = %s
                FOR UPDATE
            """, (
                tindakan_id,
                kelas_pelayanan_id,
                cara_bayar_id
            ))

            row = cur.fetchone()

            if row:
                tarif_id = row[0]

        # =====================================
        # INSERT / UPDATE MASTER TARIF
        # =====================================

        if not tarif_id:

            action = "insert"

            cur.execute("""
                INSERT INTO tarif_tindakan_mst
                (
                    tindakan_id,
                    kelas_pelayanan_id,
                    cara_bayar_id,
                    tarif_total,
                    status
                )
                VALUES (%s, %s, %s, %s, %s)
                RETURNING tarif_tindakan_id
            """, (
                tindakan_id,
                kelas_pelayanan_id,
                cara_bayar_id,
                total,
                status
            ))

            tarif_id = cur.fetchone()[0]

        else:

            action = "update"

            cur.execute("""
                UPDATE tarif_tindakan_mst
                SET
                    tindakan_id = %s,
                    kelas_pelayanan_id = %s,
                    cara_bayar_id = %s,
                    tarif_total = %s,
                    status = %s
                WHERE tarif_tindakan_id = %s
            """, (
                tindakan_id,
                kelas_pelayanan_id,
                cara_bayar_id,
                total,
                status,
                tarif_id
            ))

        # =====================================
        # SMART UPDATE KOMPONEN TARIF
        # =====================================

        # Ambil komponen yang sudah tersimpan
        cur.execute("""
            SELECT
                komponen_tarif_id
            FROM tarif_tindakan_komponen
            WHERE tarif_tindakan_id = %s
        """, (tarif_id,))

        old_komponen = {
            int(r[0]) for r in cur.fetchall()
        }

        new_komponen = set(komponen_ids)

        # Komponen yang sudah tidak dipilih
        delete_komponen = old_komponen - new_komponen

        # Komponen yang baru ditambahkan
        insert_komponen = new_komponen - old_komponen

        # Hapus komponen yang dihilangkan dari form
        for komponen_id in delete_komponen:

            cur.execute("""
                DELETE FROM tarif_tindakan_komponen
                WHERE tarif_tindakan_id = %s
                  AND komponen_tarif_id = %s
            """, (
                tarif_id,
                komponen_id
            ))

        # Update jumlah komponen lama
        for k in komponen:

            komponen_id = int(k["komponen_id"])
            jumlah = float(k["jumlah"])

            if komponen_id in old_komponen:

                cur.execute("""
                    UPDATE tarif_tindakan_komponen
                    SET jumlah = %s
                    WHERE tarif_tindakan_id = %s
                      AND komponen_tarif_id = %s
                """, (
                    jumlah,
                    tarif_id,
                    komponen_id
                ))

            else:

                # Insert komponen baru
                cur.execute("""
                    INSERT INTO tarif_tindakan_komponen
                    (
                        tarif_tindakan_id,
                        komponen_tarif_id,
                        jumlah
                    )
                    VALUES (%s, %s, %s)
                """, (
                    tarif_id,
                    komponen_id,
                    jumlah
                ))

        # =====================================
        # SMART UPDATE RUANGAN PER KELAS
        # =====================================

        # Ambil mapping lama khusus kelas yang dipilih
        cur.execute("""
            SELECT tr.ruangan_id
            FROM tindakan_ruangan_map tr
            JOIN ruangan_mst r
                ON r.ruangan_id = tr.ruangan_id
            WHERE tr.tindakan_id = %s
              AND r.kelas_pelayanan_id = %s
              AND tr.status = true
        """, (
            tindakan_id,
            kelas_pelayanan_id
        ))

        old_ruangan = {
            int(r[0]) for r in cur.fetchall()
        }

        # Ruangan yang dihapus
        delete_ruangan = old_ruangan - new_ruangan

        # Ruangan yang baru ditambahkan
        insert_ruangan = new_ruangan - old_ruangan

        # Hapus mapping ruangan lama
        for ruangan_id in delete_ruangan:

            cur.execute("""
                DELETE FROM tindakan_ruangan_map
                WHERE tindakan_id = %s
                  AND ruangan_id = %s
            """, (
                tindakan_id,
                ruangan_id
            ))

        # Tambahkan mapping ruangan baru
        for ruangan_id in insert_ruangan:

            cur.execute("""
                INSERT INTO tindakan_ruangan_map
                (
                    tindakan_id,
                    ruangan_id,
                    status
                )
                VALUES (%s, %s, true)
            """, (
                tindakan_id,
                ruangan_id
            ))

        # =====================================
        # COMMIT
        # =====================================

        conn.commit()

        return jsonify({
            "success": True,
            "action": action,
            "tarif_tindakan_id": tarif_id,
            "total": total,
            "message": (
                "Tarif berhasil ditambahkan"
                if action == "insert"
                else "Tarif berhasil diperbarui"
            )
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
# DELETE TARIF
# =====================================================
@master_tarif_api.route("/delete/<int:id>", methods=["DELETE"])
def delete_tarif(id):

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        DELETE FROM tarif_tindakan_mst
        WHERE tarif_tindakan_id = %s
    """, (id,))

    conn.commit()

    cur.close()
    conn.close()

    return jsonify({
        "success": True
    })


# =====================================================
# LIST KOMPONEN TARIF
# =====================================================
@master_tarif_api.route("/komponen", methods=["GET"])
def list_komponen():

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            komponen_tarif_id,
            nama_komponen
        FROM komponen_tarif_mst
        WHERE status = true
        ORDER BY nama_komponen
    """)

    rows = cur.fetchall()

    data = []

    for r in rows:
        data.append({
            "komponen_id": r[0],
            "nama": r[1]
        })

    cur.close()
    conn.close()

    return jsonify({
        "success": True,
        "data": data
    })


# =====================================================
# LIST TINDAKAN
# =====================================================

# =====================================================
# LIST / SEARCH TINDAKAN
# =====================================================
@master_tarif_api.route("/tindakan", methods=["GET"])
def list_tindakan():

    conn = get_db()
    cur = conn.cursor()

    try:
        keyword = request.args.get("q", "").strip()

        cur.execute("""
            SELECT
                tindakan_id,
                tindakan_nama
            FROM tindakan_mst
            WHERE status = true
              AND (
                    tindakan_nama ILIKE %s
                    OR CAST(tindakan_id AS TEXT) LIKE %s
              )
            ORDER BY tindakan_nama ASC
            LIMIT 20
        """, (
            f"%{keyword}%",
            f"{keyword}%"
        ))

        rows = cur.fetchall()

        data = []

        for r in rows:
            data.append({
                "tindakan_id": r[0],
                "tindakan_nama": r[1]
            })

        return jsonify({
            "success": True,
            "data": data
        })

    except Exception as e:
        return jsonify({
            "success": False,
            "message": str(e)
        })

    finally:
        cur.close()
        conn.close()



# =====================================================
# LIST KELAS PELAYANAN
# =====================================================
@master_tarif_api.route("/kelas_pelayanan", methods=["GET"])
def list_kelas_pelayanan():

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            kelas_pelayanan_id,
            kelas_pelayanan_nama
        FROM kelas_pelayanan_mst
        WHERE status = true
        ORDER BY kelas_pelayanan_nama
    """)

    rows = cur.fetchall()

    data = []

    for r in rows:
        data.append({
            "kelas_pelayanan_id": r[0],
            "kelas_pelayanan_nama": r[1]
        })

    cur.close()
    conn.close()

    return jsonify({
        "success": True,
        "data": data
    })

# =====================================================
# LIST CARA BAYAR
# =====================================================
@master_tarif_api.route("/cara_bayar", methods=["GET"])
def list_cara_bayar():

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            cara_bayar_id,
            cara_bayar_nama
        FROM cara_bayar_mst
        WHERE status = true
        ORDER BY cara_bayar_nama
    """)

    rows = cur.fetchall()

    data = []

    for r in rows:
        data.append({
            "cara_bayar_id": r[0],
            "cara_bayar_nama": r[1]
        })

    cur.close()
    conn.close()

    return jsonify({
        "success": True,
        "data": data
    })


# =====================================================
# LIST RUANGAN BERDASARKAN KELAS PELAYANAN
# =====================================================
@master_tarif_api.route("/ruangan", methods=["GET"])
def list_ruangan():

    conn = get_db()
    cur = conn.cursor()

    try:

        kelas_id = request.args.get("kelas_pelayanan_id")

        # Validasi kelas pelayanan
        if not kelas_id:
            return jsonify({
                "success": False,
                "message": "Kelas pelayanan belum dipilih",
                "data": []
            }), 400

        cur.execute("""
            SELECT
                r.ruangan_id,
                r.ruangan_nama,
                i.instalasi_nama
            FROM ruangan_mst r
            JOIN instalasi_mst i
                ON i.instalasi_id = r.instalasi_id
            WHERE r.status = true
              AND r.instalasi_id IS NOT NULL
              AND r.kelas_pelayanan_id = %s
            ORDER BY
                i.instalasi_nama,
                r.ruangan_nama
        """, (kelas_id,))

        rows = cur.fetchall()

        data = []

        for r in rows:
            data.append({
                "ruangan_id": r[0],
                "ruangan_nama": r[1],
                "instalasi_nama": r[2]
            })

        return jsonify({
            "success": True,
            "data": data
        })

    except Exception as e:

        return jsonify({
            "success": False,
            "message": str(e),
            "data": []
        }), 500

    finally:
        cur.close()
        conn.close()


# =====================================================
# GET RUANGAN BERDASARKAN TARIF
# =====================================================
@master_tarif_api.route("/ruangan_by_tarif/<int:tarif_id>", methods=["GET"])
def get_ruangan_by_tarif(tarif_id):

    conn = get_db()
    cur = conn.cursor()

    try:

        cur.execute("""
            SELECT ruangan_id
            FROM tindakan_ruangan_map
            WHERE tarif_tindakan_id = %s
              AND status = true
        """, (tarif_id,))

        rows = cur.fetchall()

        data = [r[0] for r in rows]

        return jsonify({
            "success": True,
            "data": data
        })

    except Exception as e:

        return jsonify({
            "success": False,
            "message": str(e)
        })

    finally:

        cur.close()
        conn.close()

# =====================================================
# GET RUANGAN BERDASARKAN TINDAKAN
# =====================================================
@master_tarif_api.route("/ruangan_by_tindakan/<int:tindakan_id>", methods=["GET"])
def get_ruangan_by_tindakan(tindakan_id):

    conn = get_db()
    cur = conn.cursor()

    try:

        cur.execute("""
            SELECT ruangan_id
            FROM tindakan_ruangan_map
            WHERE tindakan_id = %s
              AND status = true
        """, (tindakan_id,))

        data = [r[0] for r in cur.fetchall()]

        return jsonify({
            "success": True,
            "data": data
        })

    except Exception as e:

        return jsonify({
            "success": False,
            "message": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()

@master_tarif_api.route("/kategori_tindakan", methods=["GET"])
def list_kategori_tindakan():

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            kategori_tindakan_id,
            kategori_tindakan_nama
        FROM kategori_tindakan_mst
        WHERE status = true
        ORDER BY kategori_tindakan_nama
    """)

    rows = cur.fetchall()

    data=[]

    for r in rows:
        data.append({
            "kategori_tindakan_id": r[0],
            "kategori_tindakan_nama": r[1]
        })

    cur.close()
    conn.close()

    return jsonify({
        "success": True,
        "data": data
    })


@master_tarif_api.route("/kelompok_bpjs", methods=["GET"])
def list_kelompok_bpjs():

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            kelompok_bpjs_id,
            kelompok_bpjs_nama
        FROM kelompok_bpjs_mst
        ORDER BY kelompok_bpjs_nama
    """)

    rows = cur.fetchall()

    data=[]

    for r in rows:
        data.append({
            "kelompok_bpjs_id": r[0],
            "kelompok_bpjs_nama": r[1]
        })

    cur.close()
    conn.close()

    return jsonify({
        "success": True,
        "data": data
    })


@master_tarif_api.route("/kelompok_keuangan", methods=["GET"])
def list_kelompok_keuangan():

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            kelompok_keuangan_id,
            kelompok_keuangan_nama
        FROM kelompok_keuangan_mst
        ORDER BY kelompok_keuangan_nama
    """)

    rows = cur.fetchall()

    data=[]

    for r in rows:
        data.append({
            "kelompok_keuangan_id": r[0],
            "kelompok_keuangan_nama": r[1]
        })

    cur.close()
    conn.close()

    return jsonify({
        "success": True,
        "data": data
    })



@master_tarif_api.route("/tindakan/save", methods=["POST"])
def save_tindakan():

    conn = get_db()
    cur = conn.cursor()

    try:

        data = request.json

        nama = data.get("tindakan_nama")
        kategori = data.get("kategori_tindakan_id") or None
        bpjs = data.get("kelompok_bpjs_id") or None
        keuangan = data.get("kelompok_keuangan_id") or None

        # AUTO CHARGE
        auto_charge = bool(data.get("auto_charge", False))

        if not nama:
            return jsonify({
                "success": False,
                "message": "Nama tindakan wajib diisi"
            })

        cur.execute("""
            INSERT INTO tindakan_mst
            (
                tindakan_nama,
                kategori_tindakan_id,
                kelompok_bpjs_id,
                kelompok_keuangan_id,
                auto_charge,
                status
            )
            VALUES (%s,%s,%s,%s,%s,true)
            RETURNING tindakan_id
        """,(
            nama,
            kategori,
            bpjs,
            keuangan,
            auto_charge
        ))

        tindakan_id = cur.fetchone()[0]

        conn.commit()

        return jsonify({
            "success": True,
            "tindakan_id": tindakan_id
        })

    except Exception as e:

        conn.rollback()

        return jsonify({
            "success": False,
            "message": str(e)
        })

    finally:

        cur.close()
        conn.close()




# =====================================================
# GET DATA TINDAKAN BERDASARKAN KELAS DAN CARA BAYAR
# =====================================================
@master_tarif_api.route("/get_by_tindakan/<int:tindakan_id>", methods=["GET"])
def get_by_tindakan(tindakan_id):

    conn = get_db()
    cur = conn.cursor()

    try:

        kelas_id = request.args.get("kelas_pelayanan_id")
        cara_bayar_id = request.args.get("cara_bayar_id")

        # =========================================
        # AMBIL DATA TINDAKAN DAN TARIF SESUAI KOMBINASI
        # =========================================
        cur.execute("""
            SELECT
                tt.tarif_tindakan_id,
                t.tindakan_id,
                t.tindakan_nama,

                tt.kelas_pelayanan_id,
                tt.cara_bayar_id,
                tt.tarif_total,
                tt.status,

                t.kategori_tindakan_id,
                t.kelompok_bpjs_id,
                t.kelompok_keuangan_id,
                COALESCE(t.auto_charge, FALSE) AS auto_charge

            FROM tindakan_mst t

            LEFT JOIN tarif_tindakan_mst tt
                ON tt.tindakan_id = t.tindakan_id
                AND tt.kelas_pelayanan_id = %s
                AND tt.cara_bayar_id = %s

            WHERE t.tindakan_id = %s

            LIMIT 1
        """, (
            kelas_id,
            cara_bayar_id,
            tindakan_id
        ))

        row = cur.fetchone()

        if not row:
            return jsonify({
                "success": False,
                "message": "Data tindakan tidak ditemukan"
            })

        tarif_id = row[0]

        data = {
            "tarif_tindakan_id": tarif_id,
            "tindakan_id": row[1],
            "tindakan_nama": row[2],

            "kelas_pelayanan_id": row[3],
            "cara_bayar_id": row[4],
            "tarif_total": float(row[5]) if row[5] is not None else 0,
            "status": row[6],

            "kategori_tindakan_id": row[7],
            "kelompok_bpjs_id": row[8],
            "kelompok_keuangan_id": row[9],
            "auto_charge": bool(row[10]),

            "komponen": []
        }

        # =========================================
        # AMBIL KOMPONEN TARIF JIKA SUDAH ADA
        # =========================================
        if tarif_id:

            cur.execute("""
                SELECT
                    tk.komponen_tarif_id,
                    k.nama_komponen,
                    tk.jumlah

                FROM tarif_tindakan_komponen tk

                JOIN komponen_tarif_mst k
                    ON k.komponen_tarif_id = tk.komponen_tarif_id

                WHERE tk.tarif_tindakan_id = %s

                ORDER BY tk.komponen_tarif_id
            """, (tarif_id,))

            rows = cur.fetchall()

            for r in rows:
                data["komponen"].append({
                    "komponen_id": r[0],
                    "nama": r[1],
                    "jumlah": float(r[2])
                })

        return jsonify({
            "success": True,
            "data": data
        })

    except Exception as e:

        conn.rollback()

        return jsonify({
            "success": False,
            "message": str(e)
        })

    finally:

        cur.close()
        conn.close()