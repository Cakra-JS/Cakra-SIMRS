from flask import Blueprint, jsonify, request
from extensions.db import get_db

jadwal_dokter_api = Blueprint(
    "jadwal_dokter_api",
    __name__,
    url_prefix="/api/pendaftaran/jadwal_dokter"
)


@jadwal_dokter_api.route("/list", methods=["GET"])
def list_jadwal_dokter():
    try:
        conn = get_db()
        cur = conn.cursor()

        # ================= FILTER =================
        hari    = request.args.get("hari")
        dokter  = request.args.get("dokter_id")
        ruangan = request.args.get("ruangan_id")
        search  = request.args.get("search", "").strip()

        params = []
        filter_sql = ""

        if hari:
            filter_sql += " AND j.hari = %s"
            params.append(hari)

        if dokter:
            filter_sql += " AND j.dokter_id = %s"
            params.append(dokter)

        if ruangan:
            filter_sql += " AND j.ruangan_id = %s"
            params.append(ruangan)

        if search:
            filter_sql += """
                AND (
                    d.nama_dokter ILIKE %s
                )
            """
            params.append(f"%{search}%")

        # ================= QUERY =================
        cur.execute(f"""
            SELECT
                j.jadwal_id,
                j.hari,
                j.jam_mulai,
                j.jam_selesai,

                d.dokter_id,
                TRIM(
                    COALESCE(d.gelar_depan || ' ', '') ||
                    d.nama_dokter ||
                    COALESCE(' ' || d.gelar_belakang, '')
                ) AS nama_dokter,
                d.foto_url,

                r.ruangan_id,
                r.ruangan_nama

            FROM jadwal_dokter_mst j

            JOIN dokter_mst d 
                ON d.dokter_id = j.dokter_id

            JOIN ruangan_mst r 
                ON r.ruangan_id = j.ruangan_id

            WHERE 1=1
            AND d.status = true
            AND r.status = true
            and j.status = true
            {filter_sql}

            ORDER BY j.hari, j.jam_mulai
        """, params)

        rows = cur.fetchall()

        cur.close()
        conn.close()

        # ================= FORMAT =================
        hasil = []
        for r in rows:
            hasil.append({
                "jadwal_id": r[0],
                "hari": r[1],
                "jam_mulai": str(r[2]) if r[2] else "-",
                "jam_selesai": str(r[3]) if r[3] else "-",
                
                "dokter": {
                    "id": r[4],
                    "nama": r[5],
                    "foto_url": r[6]
                },
                
                "ruangan": {
                    "id": r[7],
                    "nama": r[8]
                }
            })

        return jsonify(hasil)

    except Exception as e:
        print("\n🔥 ERROR API JADWAL DOKTER:", e, "\n")
        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500
    

@jadwal_dokter_api.route("/dropdown/dokter", methods=["GET"])
def dropdown_dokter():
    try:
        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                dokter_id,
                TRIM(
                    COALESCE(gelar_depan || ' ', '') ||
                    nama_dokter ||
                    COALESCE(' ' || gelar_belakang, '')
                ) AS nama_dokter
            FROM dokter_mst
            WHERE status = true
            ORDER BY nama_dokter
        """)

        rows = cur.fetchall()

        cur.close()
        conn.close()

        return jsonify([
            {
                "id": r[0],
                "nama": r[1]
            } for r in rows
        ])

    except Exception as e:
        return jsonify({"error": str(e)}), 500
    
@jadwal_dokter_api.route("/dropdown/ruangan", methods=["GET"])
def dropdown_ruangan():
    try:
        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                ruangan_id,
                ruangan_nama
            FROM ruangan_mst
            WHERE status = true
            and instalasi_id = '1'
            ORDER BY ruangan_nama
        """)

        rows = cur.fetchall()

        cur.close()
        conn.close()

        return jsonify([
            {
                "id": r[0],
                "nama": r[1]
            } for r in rows
        ])

    except Exception as e:
        return jsonify({"error": str(e)}), 500
    


@jadwal_dokter_api.route("/create", methods=["POST"])
def create_jadwal():
    try:
        data = request.json

        dokter_id   = data.get("dokter_id")
        ruangan_id  = data.get("ruangan_id")
        hari        = data.get("hari")
        jam_mulai   = data.get("jam_mulai")
        jam_selesai = data.get("jam_selesai")

        # ================= VALIDASI BASIC =================
        if not all([dokter_id, ruangan_id, hari, jam_mulai, jam_selesai]):
            return jsonify({"message": "Semua field wajib diisi"}), 400

        if jam_mulai >= jam_selesai:
            return jsonify({"message": "Jam mulai harus lebih kecil dari jam selesai"}), 400

        conn = get_db()
        cur = conn.cursor()

        # ================= VALIDASI BENTROK =================
        cur.execute("""
            SELECT 1
            FROM jadwal_dokter_mst
            WHERE dokter_id = %s
              AND hari = %s
              AND (
                    jam_mulai < %s
                AND jam_selesai > %s
              )
            LIMIT 1
        """, (dokter_id, hari, jam_selesai, jam_mulai))

        bentrok = cur.fetchone()

        if bentrok:
            cur.close()
            conn.close()
            return jsonify({
                "message": "Jadwal bentrok dengan jadwal yang sudah ada"
            }), 400

        # ================= INSERT =================
        cur.execute("""
            INSERT INTO jadwal_dokter_mst (
                dokter_id,
                ruangan_id,
                hari,
                jam_mulai,
                jam_selesai
            )
            VALUES (%s, %s, %s, %s, %s)
            RETURNING jadwal_id
        """, (dokter_id, ruangan_id, hari, jam_mulai, jam_selesai))

        new_id = cur.fetchone()[0]

        conn.commit()
        cur.close()
        conn.close()

        return jsonify({
            "message": "Jadwal berhasil ditambahkan",
            "jadwal_id": new_id
        })

    except Exception as e:
        print("\n🔥 ERROR INSERT JADWAL:", e, "\n")
        return jsonify({"message": str(e)}), 500


@jadwal_dokter_api.route("/update/<int:jadwal_id>", methods=["POST"])
def update_jadwal(jadwal_id):
    try:
        data = request.json

        dokter_id   = data.get("dokter_id")
        ruangan_id  = data.get("ruangan_id")
        hari        = data.get("hari")
        jam_mulai   = data.get("jam_mulai")
        jam_selesai = data.get("jam_selesai")

        # ================= VALIDASI BASIC =================
        if not all([dokter_id, ruangan_id, hari, jam_mulai, jam_selesai]):
            return jsonify({"message": "Semua field wajib diisi"}), 400

        if jam_mulai >= jam_selesai:
            return jsonify({"message": "Jam mulai harus lebih kecil dari jam selesai"}), 400

        conn = get_db()
        cur = conn.cursor()

        # ================= VALIDASI BENTROK =================
        # 🔥 IMPORTANT: exclude dirinya sendiri
        cur.execute("""
            SELECT 1
            FROM jadwal_dokter_mst
            WHERE dokter_id = %s
              AND hari = %s
              AND jadwal_id != %s
              AND (
                    jam_mulai < %s
                AND jam_selesai > %s
              )
            LIMIT 1
        """, (dokter_id, hari, jadwal_id, jam_selesai, jam_mulai))

        bentrok = cur.fetchone()

        if bentrok:
            cur.close()
            conn.close()
            return jsonify({
                "message": "Jadwal bentrok dengan jadwal lain"
            }), 400

        # ================= UPDATE =================
        cur.execute("""
            UPDATE jadwal_dokter_mst
            SET dokter_id   = %s,
                ruangan_id  = %s,
                hari        = %s,
                jam_mulai   = %s,
                jam_selesai = %s
            WHERE jadwal_id = %s
        """, (dokter_id, ruangan_id, hari, jam_mulai, jam_selesai, jadwal_id))

        conn.commit()
        cur.close()
        conn.close()

        return jsonify({
            "message": "Jadwal berhasil diupdate"
        })

    except Exception as e:
        print("\n🔥 ERROR UPDATE JADWAL:", e, "\n")
        return jsonify({"message": str(e)}), 500
    

@jadwal_dokter_api.route("/delete/<int:jadwal_id>", methods=["DELETE"])
def delete_jadwal(jadwal_id):
    try:
        conn = get_db()
        cur = conn.cursor()

        # cek data ada
        cur.execute("""
            SELECT 1 FROM jadwal_dokter_mst
            WHERE jadwal_id = %s AND status = true
        """, (jadwal_id,))

        if not cur.fetchone():
            return jsonify({
                "message": "Data tidak ditemukan"
            }), 404

        # soft delete
        cur.execute("""
            UPDATE jadwal_dokter_mst
            SET status = false
            WHERE jadwal_id = %s
        """, (jadwal_id,))

        conn.commit()
        cur.close()
        conn.close()

        return jsonify({
            "message": "Jadwal berhasil dihapus"
        })

    except Exception as e:
        print("\n🔥 ERROR DELETE JADWAL:", e, "\n")
        return jsonify({"message": str(e)}), 500