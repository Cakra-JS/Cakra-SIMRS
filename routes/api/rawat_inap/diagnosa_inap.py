from flask import Blueprint, jsonify, request, session

from extensions.db import get_db
from routes.api.soap.soap import ensure_standalone_diagnosa_schema, to_int


diagnosa_inap_api = Blueprint("diagnosa_inap_api", __name__)


def _resolve_inap_context(cur, kunjungan_id, kunjungan_inap_id=None):
    cur.execute(
        "SELECT kunjungan_id FROM kunjungan_trx WHERE kunjungan_id = %s",
        (kunjungan_id,),
    )
    if not cur.fetchone():
        raise ValueError("Kunjungan tidak ditemukan")

    if kunjungan_inap_id:
        cur.execute(
            """
            SELECT kunjungan_inap_id
            FROM kunjungan_inap_trx
            WHERE kunjungan_inap_id = %s AND kunjungan_id = %s
            """,
            (kunjungan_inap_id, kunjungan_id),
        )
        if not cur.fetchone():
            raise ValueError("Data kunjungan Rawat Inap tidak ditemukan")


def _get_table_meta(kind):
    if kind == "icd10":
        return {
            "trx_table": "soap_diagnosa_icd10_trx",
            "fk_col": "diagnosa_x_id",
            "mst_table": "diagnosa_x_mst",
            "kode_col": "diagnosa_x_kode",
            "nama_col": "diagnosa_x_nama",
            "ss_col": "satusehat_condition_id",
            "label": "ICD-10",
        }
    if kind == "icd9":
        return {
            "trx_table": "soap_diagnosa_icd9_trx",
            "fk_col": "diagnosa_ix_id",
            "mst_table": "diagnosa_ix_mst",
            "kode_col": "diagnosa_ix_kode",
            "nama_col": "diagnosa_ix_nama",
            "ss_col": "satusehat_procedure_id",
            "label": "ICD-9",
        }
    return None


@diagnosa_inap_api.route("/api/rawat_inap/diagnosa/<int:kunjungan_id>", methods=["GET"])
def list_diagnosa_rawat_inap(kunjungan_id):
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_standalone_diagnosa_schema(cur)
        conn.commit()

        # Ambil semua tautan many-to-many dari tr_cppt_diagnosa untuk kunjungan ini
        cur.execute(
            """
            SELECT p.jenis, p.diagnosa_trx_id, p.soap_id, s.tanggal_soap
            FROM tr_cppt_diagnosa p
            LEFT JOIN soap_trx s ON s.soap_id = p.soap_id
            WHERE p.kunjungan_id = %s
            ORDER BY p.soap_id ASC
            """,
            (kunjungan_id,),
        )
        pivot_links = {}
        for p_jenis, p_trx_id, p_soap_id, p_tgl in cur.fetchall():
            pivot_links.setdefault((p_jenis, p_trx_id), []).append({
                "soap_id": p_soap_id,
                "tanggal": p_tgl.strftime("%Y-%m-%d %H:%M") if p_tgl else "",
            })

        result = {}
        for kind in ("icd10", "icd9"):
            meta = _get_table_meta(kind)
            cur.execute(
                f"""
                SELECT
                    d.id,
                    d.{meta['fk_col']},
                    m.{meta['kode_col']},
                    m.{meta['nama_col']},
                    COALESCE(NULLIF(LOWER(d.kelompok), ''), CASE WHEN d.diagnosa_utama THEN 'utama' ELSE 'sekunder' END) AS kelompok,
                    COALESCE(d.diagnosa_utama, FALSE),
                    COALESCE(d.tanggal_input, s.tanggal_soap),
                    COALESCE(NULLIF(pg.nama_lengkap, ''), NULLIF(pg2.nama_lengkap, ''), u.username, '-'),
                    d.soap_id,
                    s.tanggal_soap,
                    COALESCE(d.is_standalone, FALSE),
                    d.{meta['ss_col']}
                FROM {meta['trx_table']} d
                JOIN {meta['mst_table']} m
                    ON m.{meta['fk_col']} = d.{meta['fk_col']}
                LEFT JOIN soap_trx s
                    ON s.soap_id = d.soap_id
                LEFT JOIN users_mst u
                    ON u.users_id = d.users_id
                LEFT JOIN pegawai_mst pg
                    ON pg.pegawai_id = COALESCE(d.ppa_pegawai_id, u.pegawai_id)
                LEFT JOIN pegawai_mst pg2
                    ON pg2.pegawai_id = s.ppa_pegawai_id
                WHERE COALESCE(d.kunjungan_id, s.kunjungan_id) = %s
                ORDER BY
                    CASE
                        WHEN LOWER(COALESCE(d.kelompok, '')) = 'utama' THEN 0
                        WHEN LOWER(COALESCE(d.kelompok, '')) = 'sekunder' THEN 1
                        ELSE 2
                    END,
                    d.id DESC
                """,
                (kunjungan_id,),
            )
            items_out = []
            for r in cur.fetchall():
                links = list(pivot_links.get((kind, r[0]), []))
                if r[8] is not None and not any(l["soap_id"] == r[8] for l in links):
                    links.insert(0, {
                        "soap_id": r[8],
                        "tanggal": r[9].strftime("%Y-%m-%d %H:%M") if r[9] else "",
                    })
                soap_ids = [l["soap_id"] for l in links]
                primary_link = links[0] if links else None
                items_out.append({
                    "trx_id": r[0],
                    "id": r[1],
                    "kode": r[2] or "-",
                    "nama": r[3] or "-",
                    "kelompok": r[4] or "sekunder",
                    "diagnosa_utama": bool(r[5]),
                    "tanggal": r[6].strftime("%Y-%m-%d %H:%M") if r[6] else "-",
                    "penginput": r[7] or "-",
                    "soap_id": primary_link["soap_id"] if primary_link else None,
                    "soap_tanggal": primary_link["tanggal"] if primary_link else "",
                    "soap_ids": soap_ids,
                    "soap_links": links,
                    "is_standalone": bool(r[10]),
                    "satusehat_id": r[11],
                })
            result[kind] = items_out

        return jsonify({"success": True, **result})

    except Exception as e:
        print("ERROR LIST DIAGNOSA RAWAT INAP:", e)
        return jsonify({"success": False, "msg": str(e)}), 500
    finally:
        cur.close()
        conn.close()


@diagnosa_inap_api.route("/api/rawat_inap/diagnosa/save", methods=["POST"])
def save_standalone_diagnosa():
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    data = request.get_json() or {}
    kunjungan_id = to_int(data.get("kunjungan_id"))
    kunjungan_inap_id = to_int(data.get("kunjungan_inap_id"))
    kind = (data.get("jenis") or "").strip().lower()
    items = data.get("items") or []

    meta = _get_table_meta(kind)
    if not kunjungan_id:
        return jsonify({"success": False, "msg": "kunjungan_id wajib diisi"}), 400
    if not meta:
        return jsonify({"success": False, "msg": "Jenis diagnosa tidak valid (icd10 / icd9)"}), 400
    if not isinstance(items, list) or not items:
        return jsonify({"success": False, "msg": f"Pilih minimal 1 {meta['label']} terlebih dahulu"}), 400

    valid_kelompok = {"utama", "sekunder", "komplikasi"}
    cleaned = []
    seen_ids = set()
    utama_incoming = 0

    for item in items:
        diag_id = to_int(item.get("id"))
        kel = (item.get("kelompok") or "sekunder").strip().lower()
        if kel == "primer":
            kel = "utama"
        if not diag_id:
            return jsonify({"success": False, "msg": f"ID {meta['label']} tidak valid"}), 400
        if kel not in valid_kelompok:
            return jsonify({"success": False, "msg": "Kelompok diagnosa harus utama, sekunder, atau komplikasi"}), 400
        if diag_id in seen_ids:
            return jsonify({"success": False, "msg": f"Terdapat kode {meta['label']} ganda dalam daftar draft"}), 400
        seen_ids.add(diag_id)
        if kel == "utama":
            utama_incoming += 1
        cleaned.append((diag_id, kel))

    if utama_incoming > 1:
        return jsonify({"success": False, "msg": f"{meta['label']} Utama (Primer) hanya boleh satu dalam satu kunjungan"}), 400

    user_id = session.get("users_id")
    ppa_pegawai_id = to_int(data.get("ppa_pegawai_id")) or to_int(session.get("pegawai_id"))

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_standalone_diagnosa_schema(cur)
        _resolve_inap_context(cur, kunjungan_id, kunjungan_inap_id)

        cur.execute(
            f"""
            SELECT d.{meta['fk_col']}, LOWER(COALESCE(d.kelompok, ''))
            FROM {meta['trx_table']} d
            LEFT JOIN soap_trx s ON s.soap_id = d.soap_id
            WHERE COALESCE(d.kunjungan_id, s.kunjungan_id) = %s
            """,
            (kunjungan_id,),
        )
        existing_rows = cur.fetchall()
        existing_ids = {r[0] for r in existing_rows}
        has_existing_utama = any(r[1] == "utama" for r in existing_rows)

        for diag_id, kel in cleaned:
            if diag_id in existing_ids:
                conn.rollback()
                return jsonify({
                    "success": False,
                    "msg": f"Kode {meta['label']} tersebut sudah terdaftar pada kunjungan ini",
                }), 400
            if kel == "utama" and has_existing_utama:
                conn.rollback()
                return jsonify({
                    "success": False,
                    "msg": f"Sudah ada {meta['label']} Utama (Primer) pada kunjungan ini. Pilih Sekunder/Komplikasi atau ubah lewat tombol Jadikan Utama pada tabel riwayat.",
                }), 400

        inserted_ids = []
        for diag_id, kel in cleaned:
            cur.execute(
                f"""
                INSERT INTO {meta['trx_table']} (
                    soap_id,
                    kunjungan_id,
                    kunjungan_inap_id,
                    users_id,
                    ppa_pegawai_id,
                    {meta['fk_col']},
                    diagnosa_utama,
                    kelompok,
                    tanggal_input,
                    is_standalone
                )
                VALUES (NULL, %s, %s, %s, %s, %s, %s, %s, NOW(), TRUE)
                RETURNING id
                """,
                (
                    kunjungan_id,
                    kunjungan_inap_id,
                    user_id,
                    ppa_pegawai_id,
                    diag_id,
                    kel == "utama",
                    kel,
                ),
            )
            inserted_ids.append(cur.fetchone()[0])

        conn.commit()
        return jsonify({
            "success": True,
            "inserted_ids": inserted_ids,
            "msg": f"{len(inserted_ids)} {meta['label']} berhasil disimpan",
        })

    except ValueError as ve:
        conn.rollback()
        return jsonify({"success": False, "msg": str(ve)}), 404
    except Exception as e:
        conn.rollback()
        print("ERROR SAVE STANDALONE DIAGNOSA:", e)
        return jsonify({"success": False, "msg": str(e)}), 400
    finally:
        cur.close()
        conn.close()


@diagnosa_inap_api.route("/api/rawat_inap/diagnosa/<string:kind>/<int:trx_id>/kelompok", methods=["PUT"])
def update_diagnosa_kelompok(kind, trx_id):
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    meta = _get_table_meta(kind.lower())
    if not meta:
        return jsonify({"success": False, "msg": "Jenis diagnosa tidak valid"}), 400

    data = request.get_json() or {}
    kel = (data.get("kelompok") or "").strip().lower()
    if kel == "primer":
        kel = "utama"
    if kel not in {"utama", "sekunder", "komplikasi"}:
        return jsonify({"success": False, "msg": "Kelompok harus utama, sekunder, atau komplikasi"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_standalone_diagnosa_schema(cur)

        cur.execute(
            f"""
            SELECT d.id, COALESCE(d.kunjungan_id, s.kunjungan_id)
            FROM {meta['trx_table']} d
            LEFT JOIN soap_trx s ON s.soap_id = d.soap_id
            WHERE d.id = %s
            FOR UPDATE OF d
            """,
            (trx_id,),
        )
        row = cur.fetchone()
        if not row:
            conn.rollback()
            return jsonify({"success": False, "msg": "Data diagnosa tidak ditemukan"}), 404

        kunjungan_id = row[1]

        if kel == "utama" and kunjungan_id:
            cur.execute(
                f"""
                UPDATE {meta['trx_table']} d
                SET kelompok = 'sekunder',
                    diagnosa_utama = FALSE
                WHERE d.id <> %s
                  AND LOWER(COALESCE(d.kelompok, '')) = 'utama'
                  AND COALESCE(
                      d.kunjungan_id,
                      (SELECT s.kunjungan_id FROM soap_trx s WHERE s.soap_id = d.soap_id)
                  ) = %s
                """,
                (trx_id, kunjungan_id),
            )

        cur.execute(
            f"""
            UPDATE {meta['trx_table']}
            SET kelompok = %s,
                diagnosa_utama = %s
            WHERE id = %s
            """,
            (kel, kel == "utama", trx_id),
        )

        conn.commit()
        return jsonify({"success": True, "msg": f"Kelompok {meta['label']} diperbarui"})

    except Exception as e:
        conn.rollback()
        print("ERROR UPDATE KELOMPOK DIAGNOSA:", e)
        return jsonify({"success": False, "msg": str(e)}), 400
    finally:
        cur.close()
        conn.close()


@diagnosa_inap_api.route("/api/rawat_inap/diagnosa/<string:kind>/<int:trx_id>", methods=["DELETE"])
def delete_standalone_diagnosa(kind, trx_id):
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    meta = _get_table_meta(kind.lower())
    if not meta:
        return jsonify({"success": False, "msg": "Jenis diagnosa tidak valid"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_standalone_diagnosa_schema(cur)

        cur.execute(
            f"""
            SELECT d.id, d.soap_id, COALESCE(d.is_standalone, FALSE), d.{meta['ss_col']}
            FROM {meta['trx_table']} d
            WHERE d.id = %s
            FOR UPDATE
            """,
            (trx_id,),
        )
        row = cur.fetchone()
        if not row:
            conn.rollback()
            return jsonify({"success": False, "msg": "Data diagnosa tidak ditemukan"}), 404

        if not row[2]:
            conn.rollback()
            return jsonify({
                "success": False,
                "msg": "Diagnosa dibuat langsung di catatan SOAP lama dan hanya dapat diubah dari Edit CPPT terkait.",
            }), 400

        cur.execute(
            """
            SELECT soap_id
            FROM tr_cppt_diagnosa
            WHERE jenis = %s AND diagnosa_trx_id = %s
            ORDER BY soap_id ASC
            """,
            (kind.lower(), trx_id),
        )
        linked_ids = [r[0] for r in cur.fetchall()]
        if row[1] is not None and row[1] not in linked_ids:
            linked_ids.insert(0, row[1])

        if linked_ids:
            conn.rollback()
            cppt_label = ", ".join(f"#{sid}" for sid in linked_ids)
            return jsonify({
                "success": False,
                "msg": f"Diagnosa masih tertaut pada CPPT {cppt_label}. Lepas tautannya di Edit CPPT terkait terlebih dahulu sebelum menghapus.",
            }), 400

        if row[3] is not None:
            conn.rollback()
            return jsonify({
                "success": False,
                "msg": "Diagnosa sudah terkirim ke SatuSehat dan tidak dapat dihapus.",
            }), 400

        cur.execute(f"DELETE FROM {meta['trx_table']} WHERE id = %s", (trx_id,))
        conn.commit()
        return jsonify({"success": True, "msg": f"Data {meta['label']} berhasil dihapus"})

    except Exception as e:
        conn.rollback()
        print("ERROR DELETE STANDALONE DIAGNOSA:", e)
        return jsonify({"success": False, "msg": str(e)}), 400
    finally:
        cur.close()
        conn.close()
