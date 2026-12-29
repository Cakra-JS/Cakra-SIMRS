from flask import Blueprint, jsonify, request
from extensions.db import get_db

master_ruangan_api = Blueprint(
    "master_ruangan_api",
    __name__,
    url_prefix="/api/admin/master_ruangan"
)

# =====================================================
# LIST RUANGAN (JOIN 3 TABLE)
# =====================================================
@master_ruangan_api.route("/list", methods=["GET"])
def list_ruangan():

    conn = get_db()
    cur = conn.cursor()

    try:

        cur.execute("""
            SELECT
                r.ruangan_id,
                r.ruangan_nama,
                r.satusehat_id,
                r.instalasi_id,
                i.instalasi_nama,
                r.kelas_pelayanan_id,
                kp.kelas_pelayanan_nama,
                COALESCE(r.status, true) AS status,
                COALESCE(
                    (SELECT array_agg(drm.dokter_id ORDER BY drm.dokter_id)
                     FROM dokter_ruangan_map drm
                     WHERE drm.ruangan_id = r.ruangan_id),
                    ARRAY[]::integer[]
                ) AS dokter_ids
            FROM ruangan_mst r
            LEFT JOIN instalasi_mst i
                ON i.instalasi_id = r.instalasi_id
            LEFT JOIN kelas_pelayanan_mst kp
                ON kp.kelas_pelayanan_id = r.kelas_pelayanan_id
            ORDER BY
                COALESCE(r.status, true) DESC,
                i.instalasi_nama NULLS LAST,
                r.ruangan_nama
        """)

        rows = cur.fetchall()

        data = []

        for r in rows:
            data.append({
                "ruangan_id": r[0],
                "ruangan_nama": r[1],
                "satusehat_id": r[2],
                "instalasi_id": r[3],
                "instalasi_nama": r[4],
                "kelas_pelayanan_id": r[5],
                "kelas_pelayanan_nama": r[6],
                "status": bool(r[7]),
                "dokter_ids": list(r[8] or [])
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
# LIST INSTALASI
# =====================================================
@master_ruangan_api.route("/instalasi", methods=["GET"])
def list_instalasi():

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            instalasi_id,
            instalasi_nama,
            satusehat_organization_id,
            satusehat_organization_id AS satusehat_location_id
        FROM instalasi_mst
        WHERE status = true
        ORDER BY instalasi_nama
    """)

    rows = cur.fetchall()

    data = [{
        "instalasi_id": r[0],
        "instalasi_nama": r[1],
        "satusehat_organization_id": r[2],
        "satusehat_location_id": r[3]  # 🔥 INI PENTING
    } for r in rows]

    cur.close()
    conn.close()

    return jsonify({
        "success": True,
        "data": data
    })


# =====================================================
# LIST KELAS PELAYANAN
# =====================================================
@master_ruangan_api.route("/kelas", methods=["GET"])
def list_kelas():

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

    data = [{
        "kelas_pelayanan_id": r[0],
        "kelas_pelayanan_nama": r[1]
    } for r in rows]

    cur.close()
    conn.close()

    return jsonify({
        "success": True,
        "data": data
    })


# =====================================================
# UPDATE FIELD (GENERIC)
# =====================================================
@master_ruangan_api.route("/update-field", methods=["POST"])
def update_field():

    data = request.json

    ruangan_id = data.get("ruangan_id")
    field = data.get("field")
    value = data.get("value")

    # 🔒 whitelist field biar aman
    allowed_fields = [
        "instalasi_id",
        "kelas_pelayanan_id",
        "satusehat_id"
    ]

    if field not in allowed_fields:
        return jsonify({
            "success": False,
            "message": "Field tidak diizinkan"
        }), 400

    conn = get_db()
    cur = conn.cursor()

    try:

        query = f"""
            UPDATE ruangan_mst
            SET {field} = %s
            WHERE ruangan_id = %s
        """

        cur.execute(query, (value if value != "" else None, ruangan_id))

        conn.commit()

        return jsonify({
            "success": True,
            "message": "Data berhasil diperbarui"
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
# VALIDASI DATA (CEK SIAP SATUSEHAT)
# =====================================================
@master_ruangan_api.route("/validate", methods=["GET"])
def validate_ruangan():

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT
            ruangan_id,
            ruangan_nama,
            instalasi_id,
            kelas_pelayanan_id,
            satusehat_id
        FROM ruangan_mst
        WHERE status = true
    """)

    rows = cur.fetchall()

    result = []

    for r in rows:

        is_valid = True
        issues = []

        if not r[2]:
            is_valid = False
            issues.append("instalasi belum diisi")

        if not r[3]:
            is_valid = False
            issues.append("kelas belum diisi")

        if not r[4]:
            is_valid = False
            issues.append("satusehat_id kosong")

        result.append({
            "ruangan_id": r[0],
            "ruangan_nama": r[1],
            "valid": is_valid,
            "issues": issues
        })

    cur.close()
    conn.close()

    return jsonify({
        "success": True,
        "data": result
    })



# =====================================================
# LIST DOKTER / PPA AKTIF
# =====================================================
@master_ruangan_api.route("/dokter", methods=["GET"])
def list_dokter_master_ruangan():
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT
                dokter_id,
                TRIM(
                    COALESCE(NULLIF(TRIM(gelar_depan), '') || ' ', '') ||
                    nama_dokter ||
                    COALESCE(', ' || NULLIF(TRIM(gelar_belakang), ''), '')
                ) AS nama_lengkap
            FROM dokter_mst
            WHERE COALESCE(status, true) = true
            ORDER BY nama_dokter
        """)
        data = [{"dokter_id": r[0], "nama_dokter": r[1]} for r in cur.fetchall()]
        return jsonify({"success": True, "data": data})
    finally:
        cur.close()
        conn.close()


def _sync_dokter_ruangan(cur, ruangan_id, dokter_ids):
    """Replace dokter_ruangan_map entries for a ruangan_id."""
    cur.execute("DELETE FROM dokter_ruangan_map WHERE ruangan_id = %s", (ruangan_id,))
    clean_ids = []
    for d_id in (dokter_ids or []):
        try:
            val = int(d_id)
            if val not in clean_ids:
                clean_ids.append(val)
        except (TypeError, ValueError):
            continue
    for d_id in clean_ids:
        cur.execute(
            "INSERT INTO dokter_ruangan_map (dokter_id, ruangan_id) VALUES (%s, %s)",
            (d_id, ruangan_id),
        )


def _sync_role_klinik_access(cur, ruangan_id, instalasi_id, is_active):
    """Ensure active Rawat Jalan rooms are accessible in Daftar Pasien Klinik."""
    if str(instalasi_id) != "1" or not is_active:
        return
    cur.execute("""
        INSERT INTO role_klinik_map (role_id, ruangan_id)
        SELECT DISTINCT rkm.role_id, %s
        FROM role_klinik_map rkm
        JOIN ruangan_mst r ON r.ruangan_id = rkm.ruangan_id
        WHERE r.instalasi_id = 1
          AND NOT EXISTS (
              SELECT 1 FROM role_klinik_map ex
              WHERE ex.role_id = rkm.role_id AND ex.ruangan_id = %s
          )
    """, (ruangan_id, ruangan_id))


# =====================================================
# CREATE RUANGAN BARU
# =====================================================
@master_ruangan_api.route("/create", methods=["POST"])
def create_ruangan():
    data = request.get_json(silent=True) or {}
    ruangan_nama = (data.get("ruangan_nama") or "").strip()
    instalasi_id = data.get("instalasi_id")
    kelas_pelayanan_id = data.get("kelas_pelayanan_id")
    satusehat_id = (data.get("satusehat_id") or "").strip() or None
    status = bool(data.get("status", True))
    dokter_ids = data.get("dokter_ids") or []

    if not ruangan_nama:
        return jsonify({"success": False, "message": "Nama ruangan wajib diisi"}), 400
    if not instalasi_id:
        return jsonify({"success": False, "message": "Instalasi wajib dipilih"}), 400
    if not kelas_pelayanan_id:
        return jsonify({"success": False, "message": "Kelas pelayanan wajib dipilih"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute(
            "SELECT ruangan_id FROM ruangan_mst WHERE UPPER(TRIM(ruangan_nama)) = UPPER(%s) LIMIT 1",
            (ruangan_nama,),
        )
        if cur.fetchone():
            return jsonify({"success": False, "message": f"Ruangan '{ruangan_nama}' sudah terdaftar"}), 409

        cur.execute("""
            INSERT INTO ruangan_mst (
                ruangan_nama, instalasi_id, kelas_pelayanan_id, status, satusehat_id
            ) VALUES (%s, %s, %s, %s, %s)
            RETURNING ruangan_id
        """, (ruangan_nama, int(instalasi_id), int(kelas_pelayanan_id), status, satusehat_id))
        ruangan_id = cur.fetchone()[0]

        _sync_dokter_ruangan(cur, ruangan_id, dokter_ids)
        _sync_role_klinik_access(cur, ruangan_id, instalasi_id, status)

        conn.commit()
        return jsonify({
            "success": True,
            "message": "Ruangan berhasil ditambahkan",
            "ruangan_id": ruangan_id,
        })
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "message": str(e)}), 500
    finally:
        cur.close()
        conn.close()


# =====================================================
# UPDATE RUANGAN LENGKAP (NAMA, INSTALASI, KELAS, STATUS, DOKTER)
# =====================================================
@master_ruangan_api.route("/update", methods=["POST"])
def update_ruangan():
    data = request.get_json(silent=True) or {}
    ruangan_id = data.get("ruangan_id")
    ruangan_nama = (data.get("ruangan_nama") or "").strip()
    instalasi_id = data.get("instalasi_id")
    kelas_pelayanan_id = data.get("kelas_pelayanan_id")
    satusehat_id = (data.get("satusehat_id") or "").strip() or None
    status = bool(data.get("status", True))
    dokter_ids = data.get("dokter_ids")

    if not ruangan_id:
        return jsonify({"success": False, "message": "ruangan_id wajib diisi"}), 400
    if not ruangan_nama:
        return jsonify({"success": False, "message": "Nama ruangan wajib diisi"}), 400
    if not instalasi_id:
        return jsonify({"success": False, "message": "Instalasi wajib dipilih"}), 400
    if not kelas_pelayanan_id:
        return jsonify({"success": False, "message": "Kelas pelayanan wajib dipilih"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute(
            "SELECT ruangan_id FROM ruangan_mst WHERE UPPER(TRIM(ruangan_nama)) = UPPER(%s) AND ruangan_id <> %s LIMIT 1",
            (ruangan_nama, int(ruangan_id)),
        )
        if cur.fetchone():
            return jsonify({"success": False, "message": f"Ruangan '{ruangan_nama}' sudah digunakan"}), 409

        cur.execute("""
            UPDATE ruangan_mst
            SET ruangan_nama = %s,
                instalasi_id = %s,
                kelas_pelayanan_id = %s,
                satusehat_id = %s,
                status = %s
            WHERE ruangan_id = %s
        """, (ruangan_nama, int(instalasi_id), int(kelas_pelayanan_id), satusehat_id, status, int(ruangan_id)))

        if dokter_ids is not None:
            _sync_dokter_ruangan(cur, int(ruangan_id), dokter_ids)
        _sync_role_klinik_access(cur, int(ruangan_id), instalasi_id, status)

        conn.commit()
        return jsonify({"success": True, "message": "Data ruangan berhasil diperbarui"})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "message": str(e)}), 500
    finally:
        cur.close()
        conn.close()
