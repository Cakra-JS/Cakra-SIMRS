from flask import Blueprint, request, jsonify, session
from extensions.db import get_db
from datetime import datetime, timezone, timedelta

from routes.api.satu_sehat.condition_keluhan_utama_satusehat import (
    send_condition_keluhan_utama_from_db
)
from routes.api.satu_sehat.pemeriksaan_fisik_satusehat import (
    send_pemeriksaan_fisik_from_db
)

from routes.api.satu_sehat.diagnosis_satusehat import (
    send_diagnosis_icd10_from_db,
    send_procedure_icd9_from_db
)

from routes.api.satu_sehat.eresep_satusehat import (
    send_eresep_from_db
)

from routes.api.satu_sehat.alergy_makanan_satusehat import (
    send_allergy_makanan_from_db
)


from routes.api.satu_sehat.alergy_obat_satusehat import (
    send_allergy_obat_from_db
)

from routes.api.satu_sehat.servicerequest_satusehat import (
    send_service_request_from_order
)


soap_api = Blueprint("soap_api", __name__)

_PA_TABLE_READY = False
_STANDALONE_ORDER_SCHEMA_READY = False
_STANDALONE_DIAGNOSA_SCHEMA_READY = False


def ensure_pa_order_table(cur):
    cur.execute("""
        CREATE TABLE IF NOT EXISTS pa_order_trx (
            pa_order_id SERIAL PRIMARY KEY,
            soap_id INTEGER,
            kunjungan_id INTEGER NOT NULL,
            pasien_id INTEGER,
            dokter_id INTEGER,
            users_id INTEGER,
            nomor_order_pa VARCHAR(40),
            tanggal_order TIMESTAMP DEFAULT NOW(),
            jenis_pemeriksaan VARCHAR(150) NOT NULL,
            lokasi_jaringan VARCHAR(200),
            cara_pengambilan VARCHAR(120),
            cairan_fiksasi VARCHAR(120),
            diagnosis_klinis TEXT,
            keterangan_klinis TEXT,
            waktu_pengambilan TIMESTAMP,
            status_antrian VARCHAR(40) DEFAULT 'MENUNGGU',
            is_standalone BOOLEAN DEFAULT FALSE,
            created_at TIMESTAMP DEFAULT NOW()
        )
    """)


def ensure_standalone_order_schema(cur):
    """Ensure soap_id is nullable and is_standalone flag exists on order tables."""
    global _STANDALONE_ORDER_SCHEMA_READY
    ensure_pa_order_table(cur)
    if _STANDALONE_ORDER_SCHEMA_READY:
        return

    for table_name in ("eresep_trx", "lab_order_trx", "radiologi_order_trx", "pa_order_trx"):
        cur.execute("SAVEPOINT sp_standalone_drop_nn")
        try:
            cur.execute(f"ALTER TABLE {table_name} ALTER COLUMN soap_id DROP NOT NULL")
            cur.execute("RELEASE SAVEPOINT sp_standalone_drop_nn")
        except Exception:
            cur.execute("ROLLBACK TO SAVEPOINT sp_standalone_drop_nn")

        cur.execute(f"ALTER TABLE {table_name} ADD COLUMN IF NOT EXISTS is_standalone BOOLEAN DEFAULT FALSE")

    _STANDALONE_ORDER_SCHEMA_READY = True


def ensure_standalone_diagnosa_schema(cur):
    """Ensure standalone diagnosa columns, many-to-many CPPT pivot, and catatan_assessment exist."""
    global _STANDALONE_DIAGNOSA_SCHEMA_READY
    if _STANDALONE_DIAGNOSA_SCHEMA_READY:
        return

    for table_name in ("soap_diagnosa_icd10_trx", "soap_diagnosa_icd9_trx"):
        cur.execute("SAVEPOINT sp_diag_drop_nn")
        try:
            cur.execute(f"ALTER TABLE {table_name} ALTER COLUMN soap_id DROP NOT NULL")
            cur.execute("RELEASE SAVEPOINT sp_diag_drop_nn")
        except Exception:
            cur.execute("ROLLBACK TO SAVEPOINT sp_diag_drop_nn")

        cur.execute(f"ALTER TABLE {table_name} ADD COLUMN IF NOT EXISTS kunjungan_id INTEGER")
        cur.execute(f"ALTER TABLE {table_name} ADD COLUMN IF NOT EXISTS kunjungan_inap_id INTEGER")
        cur.execute(f"ALTER TABLE {table_name} ADD COLUMN IF NOT EXISTS users_id INTEGER")
        cur.execute(f"ALTER TABLE {table_name} ADD COLUMN IF NOT EXISTS ppa_pegawai_id INTEGER")
        cur.execute(f"ALTER TABLE {table_name} ADD COLUMN IF NOT EXISTS tanggal_input TIMESTAMP DEFAULT NOW()")
        cur.execute(f"ALTER TABLE {table_name} ADD COLUMN IF NOT EXISTS is_standalone BOOLEAN DEFAULT FALSE")

    cur.execute("ALTER TABLE soap_trx ADD COLUMN IF NOT EXISTS catatan_assessment TEXT")
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS tr_cppt_diagnosa (
            cppt_diagnosa_id SERIAL PRIMARY KEY,
            soap_id INTEGER NOT NULL,
            kunjungan_id INTEGER NOT NULL,
            jenis VARCHAR(10) NOT NULL,
            diagnosa_trx_id INTEGER NOT NULL,
            created_at TIMESTAMP DEFAULT NOW(),
            UNIQUE (soap_id, jenis, diagnosa_trx_id)
        )
        """
    )
    cur.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_tr_cppt_diagnosa_kunjungan
        ON tr_cppt_diagnosa (kunjungan_id, jenis, diagnosa_trx_id)
        """
    )

    for table_name, jenis in (("soap_diagnosa_icd10_trx", "icd10"), ("soap_diagnosa_icd9_trx", "icd9")):
        cur.execute(
            f"""
            INSERT INTO tr_cppt_diagnosa (soap_id, kunjungan_id, jenis, diagnosa_trx_id, created_at)
            SELECT soap_id, kunjungan_id, %s, id, COALESCE(tanggal_input, NOW())
            FROM {table_name}
            WHERE soap_id IS NOT NULL
              AND kunjungan_id IS NOT NULL
            ON CONFLICT (soap_id, jenis, diagnosa_trx_id) DO NOTHING
            """,
            (jenis,),
        )

    _STANDALONE_DIAGNOSA_SCHEMA_READY = True


_DIAGNOSA_TABLES = (
    ("icd10_ids", "soap_diagnosa_icd10_trx", "icd10"),
    ("icd9_ids", "soap_diagnosa_icd9_trx", "icd9"),
)


def _sync_fallback_diagnosa_soap_id(cur, table_name, jenis, trx_ids):
    """Keep d.soap_id pointing to the earliest remaining pivot link (or NULL if none)."""
    if not trx_ids:
        return
    cur.execute(
        f"""
        UPDATE {table_name} d
        SET soap_id = (
            SELECT p.soap_id
            FROM tr_cppt_diagnosa p
            WHERE p.jenis = %s
              AND p.diagnosa_trx_id = d.id
            ORDER BY p.soap_id ASC
            LIMIT 1
        )
        WHERE d.id = ANY(%s)
          AND COALESCE(d.is_standalone, FALSE) = TRUE
        """,
        (jenis, trx_ids),
    )


def _link_diagnosa_to_soap(cur, soap_id, kunjungan_id, linked_diagnosa):
    """Link visit diagnosa rows to a SOAP record (many-to-many via tr_cppt_diagnosa)."""
    if not isinstance(linked_diagnosa, dict):
        return

    for key, table_name, jenis in _DIAGNOSA_TABLES:
        trx_ids = _clean_int_list(linked_diagnosa.get(key))
        if not trx_ids:
            continue
        cur.execute(
            f"""
            INSERT INTO tr_cppt_diagnosa (soap_id, kunjungan_id, jenis, diagnosa_trx_id)
            SELECT %s, %s, %s, d.id
            FROM {table_name} d
            WHERE d.id = ANY(%s)
              AND d.kunjungan_id = %s
            ON CONFLICT (soap_id, jenis, diagnosa_trx_id) DO NOTHING
            """,
            (soap_id, kunjungan_id, jenis, trx_ids, kunjungan_id),
        )
        cur.execute(
            f"""
            UPDATE {table_name}
            SET soap_id = %s
            WHERE id = ANY(%s)
              AND kunjungan_id = %s
              AND soap_id IS NULL
            """,
            (soap_id, trx_ids, kunjungan_id),
        )


def _unlink_diagnosa_from_soap(cur, soap_id, kunjungan_id, unlink_diagnosa):
    """Detach standalone diagnosa links for a specific CPPT without affecting other CPPT links."""
    if not isinstance(unlink_diagnosa, dict):
        return

    for key, table_name, jenis in _DIAGNOSA_TABLES:
        trx_ids = _clean_int_list(unlink_diagnosa.get(key))
        if not trx_ids:
            continue
        cur.execute(
            """
            DELETE FROM tr_cppt_diagnosa
            WHERE soap_id = %s
              AND kunjungan_id = %s
              AND jenis = %s
              AND diagnosa_trx_id = ANY(%s)
            """,
            (soap_id, kunjungan_id, jenis, trx_ids),
        )
        _sync_fallback_diagnosa_soap_id(cur, table_name, jenis, trx_ids)


def _clean_int_list(values):
    result = []
    for v in values or []:
        iv = to_int(v)
        if iv and iv not in result:
            result.append(iv)
    return result


def _link_orders_to_soap(cur, soap_id, kunjungan_id, linked_orders):
    """Attach standalone unlinked orders (soap_id IS NULL) to a SOAP record."""
    if not isinstance(linked_orders, dict):
        return [], []

    resep_ids = _clean_int_list(linked_orders.get("resep_ids"))
    lab_ids = _clean_int_list(linked_orders.get("lab_ids"))
    pa_ids = _clean_int_list(linked_orders.get("pa_ids"))
    rad_ids = _clean_int_list(linked_orders.get("radiologi_ids"))

    linked_resep = []
    linked_lab = []

    if resep_ids:
        cur.execute(
            """
            UPDATE eresep_trx
            SET soap_id = %s
            WHERE eresep_id = ANY(%s)
              AND kunjungan_id = %s
              AND soap_id IS NULL
            RETURNING eresep_id
            """,
            (soap_id, resep_ids, kunjungan_id),
        )
        linked_resep = [r[0] for r in cur.fetchall()]

    if lab_ids:
        cur.execute(
            """
            UPDATE lab_order_trx
            SET soap_id = %s
            WHERE lab_order_id = ANY(%s)
              AND kunjungan_id = %s
              AND soap_id IS NULL
            RETURNING lab_order_id
            """,
            (soap_id, lab_ids, kunjungan_id),
        )
        linked_lab = [r[0] for r in cur.fetchall()]

    if pa_ids:
        cur.execute(
            """
            UPDATE pa_order_trx
            SET soap_id = %s
            WHERE pa_order_id = ANY(%s)
              AND kunjungan_id = %s
              AND soap_id IS NULL
            """,
            (soap_id, pa_ids, kunjungan_id),
        )

    if rad_ids:
        cur.execute(
            """
            UPDATE radiologi_order_trx
            SET soap_id = %s
            WHERE radiologi_order_id = ANY(%s)
              AND kunjungan_id = %s
              AND soap_id IS NULL
            """,
            (soap_id, rad_ids, kunjungan_id),
        )

    return linked_resep, linked_lab


def _unlink_orders_from_soap(cur, soap_id, kunjungan_id, unlink_orders):
    """Detach standalone orders from a SOAP record without deleting the order."""
    if not isinstance(unlink_orders, dict):
        return

    resep_ids = _clean_int_list(unlink_orders.get("resep_ids"))
    lab_ids = _clean_int_list(unlink_orders.get("lab_ids"))
    pa_ids = _clean_int_list(unlink_orders.get("pa_ids"))
    rad_ids = _clean_int_list(unlink_orders.get("radiologi_ids"))

    for ids, table, pk in (
        (resep_ids, "eresep_trx", "eresep_id"),
        (lab_ids, "lab_order_trx", "lab_order_id"),
        (pa_ids, "pa_order_trx", "pa_order_id"),
        (rad_ids, "radiologi_order_trx", "radiologi_order_id"),
    ):
        if ids:
            cur.execute(
                f"""
                UPDATE {table}
                SET soap_id = NULL
                WHERE {pk} = ANY(%s)
                  AND kunjungan_id = %s
                  AND soap_id = %s
                  AND COALESCE(is_standalone, FALSE) = TRUE
                """,
                (ids, kunjungan_id, soap_id),
            )

def to_int(val):
    if val in ("", None):
        return None
    try:
        return int(val)
    except:
        return None

def to_float(val):
    if val in ("", None):
        return None
    try:
        return float(str(val).replace(",", "."))
    except:
        return None


def _resolve_dokter_verifikator(cur, dokter_id=None, soap_id=None, kunjungan_id=None):
    """Ambil (dokter_id, nama_lengkap_dokter) dari tabel dokter_mst."""
    target_dokter_id = to_int(dokter_id)
    if not target_dokter_id and soap_id:
        cur.execute("""
            SELECT COALESCE(s.dokter_id, k.dokter_id)
            FROM soap_trx s
            LEFT JOIN kunjungan_trx k ON k.kunjungan_id = s.kunjungan_id
            WHERE s.soap_id = %s
        """, (soap_id,))
        r = cur.fetchone()
        if r:
            target_dokter_id = r[0]
    if not target_dokter_id and kunjungan_id:
        cur.execute("SELECT dokter_id FROM kunjungan_trx WHERE kunjungan_id = %s", (kunjungan_id,))
        r = cur.fetchone()
        if r:
            target_dokter_id = r[0]

    if not target_dokter_id:
        return None, None

    cur.execute("""
        SELECT
            dokter_id,
            TRIM(CONCAT_WS(' ',
                NULLIF(TRIM(gelar_depan), ''),
                TRIM(nama_dokter),
                NULLIF(TRIM(gelar_belakang), '')
            )) AS nama_lengkap
        FROM dokter_mst
        WHERE dokter_id = %s
    """, (target_dokter_id,))
    drow = cur.fetchone()
    if drow:
        return drow[0], drow[1]
    return target_dokter_id, None


def _resolve_perawat_verifikator(cur, user_id):
    """Ambil nama perawat/petugas dari pegawai_mst (via users_mst) atau session."""
    if user_id:
        cur.execute("""
            SELECT p.pegawai_id, p.nama_lengkap
            FROM users_mst u
            LEFT JOIN pegawai_mst p ON p.pegawai_id = u.pegawai_id
            WHERE u.users_id = %s
        """, (user_id,))
        prow = cur.fetchone()
        if prow and prow[1]:
            return prow[0] or user_id, prow[1]
    fallback = session.get("display_name") or session.get("username") or "Perawat"
    return user_id, fallback

# ==============================
# SIMPAN SOAP KUNJUNGAN
# ==============================
@soap_api.route("/api/soap/save", methods=["POST"])
def save_soap():
    data = request.json
    user_id = session.get("users_id")

    tanggal_soap = data.get("tanggal_soap")
    if not user_id:
        return jsonify({"success": False, "msg": "Sesi habis / tidak ada users_id"}), 401

    kunjungan_id = data.get("kunjungan_id")
    if not kunjungan_id:
        return jsonify({"success": False, "msg": "Kunjungan tidak valid"}), 400

    kunjungan_inap_id = to_int(data.get("kunjungan_inap_id"))

    conn = get_db()
    cur = conn.cursor()

    try:
        ensure_standalone_order_schema(cur)
        ensure_standalone_diagnosa_schema(cur)

        # 1️⃣ Ambil info kunjungan (untuk resep kalau ada)
        cur.execute("""
            SELECT dokter_id, ruangan_id, pasien_id, satusehat_encounter_id
            FROM kunjungan_trx
            WHERE kunjungan_id = %s
        """, (kunjungan_id,))
        row = cur.fetchone()

        if not row:
            return jsonify({"success": False, "msg": "Kunjungan tidak ditemukan"}), 404

        dokter_id, ruangan_asal_id, pasien_id, encounter_id = row
        # =================================================
        # TENTUKAN RUANGAN BERDASARKAN JENIS KUNJUNGAN
        # =================================================

        if kunjungan_inap_id:
            # RAWAT INAP: ambil ruangan dari kunjungan_inap_trx
            cur.execute("""
                SELECT ruangan_id
                FROM kunjungan_inap_trx
                WHERE kunjungan_inap_id = %s
                  AND kunjungan_id = %s
            """, (kunjungan_inap_id, kunjungan_id))

            row_inap = cur.fetchone()

            if not row_inap:
                raise Exception("Data kunjungan Rawat Inap tidak ditemukan")

            ruangan_asal_id = row_inap[0]

        # Jika kunjungan_inap_id NULL,
        # ruangan_asal_id tetap menggunakan kunjungan_trx.ruangan_id
        tanggal_soap_str = data.get("tanggal_soap")

        # 🔥 Parsing tanggal dari frontend
        if tanggal_soap_str:
            try:
                tanggal = datetime.strptime(tanggal_soap_str, "%Y-%m-%dT%H:%M")
            except:
                tanggal = datetime.now()  # fallback jika salah format
        else:
            tanggal = datetime.now()  # fallback jika tidak diisi


        verif_dokter = bool(data.get("verifikasi_dokter"))
        verif_perawat = bool(data.get("verifikasi_perawat"))
        vd_id, vd_nama = _resolve_dokter_verifikator(cur, dokter_id=dokter_id, kunjungan_id=kunjungan_id) if verif_dokter else (None, None)
        if verif_dokter and not vd_nama:
            vd_nama = session.get("display_name") or session.get("username") or "Dokter"
        vp_id, vp_nama = _resolve_perawat_verifikator(cur, user_id) if verif_perawat else (None, None)

        ppa_pegawai_id = to_int(data.get("ppa_pegawai_id"))
        catatan_assessment = (data.get("catatan_assessment") or "").strip() or None

        # 2️⃣ Insert ke soap_trx
        cur.execute("""
            INSERT INTO soap_trx (
                kunjungan_id,
                kunjungan_inap_id,
                dokter_id,
                users_id,
                ppa_pegawai_id,
                catatan_assessment,
                tanggal_soap,
                ruangan_id,
                verifikasi_dokter,
                verifikasi_dokter_by,
                verifikasi_dokter_nama,
                verifikasi_dokter_at,
                verifikasi_perawat,
                verifikasi_perawat_by,
                verifikasi_perawat_nama,
                verifikasi_perawat_at
            )
            VALUES (
                %s,%s,%s,%s,%s,%s,%s,%s,
                %s,%s,%s, CASE WHEN %s THEN NOW()::timestamp(0) ELSE NULL END,
                %s,%s,%s, CASE WHEN %s THEN NOW()::timestamp(0) ELSE NULL END
            )
            RETURNING soap_id
        """, (
            kunjungan_id,
            kunjungan_inap_id,
            dokter_id,
            user_id,
            ppa_pegawai_id,
            catatan_assessment,
            tanggal,
            ruangan_asal_id,
            verif_dokter,
            vd_id if verif_dokter else None,
            vd_nama if verif_dokter else None,
            verif_dokter,
            verif_perawat,
            vp_id if verif_perawat else None,
            vp_nama if verif_perawat else None,
            verif_perawat
        ))

        soap_id = cur.fetchone()[0]

        # 3️⃣ Anamnesa
        cur.execute("""
            INSERT INTO soap_anamnesa_trx (soap_id, anamnesa, alergi_obat, alergi_makanan)
            VALUES (%s,%s,%s,%s)
        """, (
            soap_id,
            data.get("anamnesa", ""),
            data.get("alergi_obat", ""),
            data.get("alergi_makanan", "")
        ))

        # 4️⃣ Pemeriksaan Fisik
        fisik = data.get("fisik") or {}

        cur.execute("""
        INSERT INTO soap_fisik_trx
        (
            soap_id,
            kesadaran_fisik_id,
            gcs_e,
            gcs_v,
            gcs_m,
            saturasi,
            skala_nyeri,
            imt,
            td_sistolik,
            td_diastolik,
            nadi,
            rr,
            suhu,
            bb,
            tb,
            catatan_fisik
        )
        VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
        """, (
            soap_id,

            # field baru
            to_int(fisik.get("kesadaran_fisik_id")),
            to_int(fisik.get("gcs_e")),
            to_int(fisik.get("gcs_v")),
            to_int(fisik.get("gcs_m")),
            to_int(fisik.get("saturasi")),
            to_int(fisik.get("skala_nyeri")),
            to_float(fisik.get("imt")),

            # field lama
            to_int(fisik.get("td_sistolik") or data.get("td_sistolik")),
            to_int(fisik.get("td_diastolik") or data.get("td_diastolik")),
            to_int(fisik.get("nadi") or data.get("nadi")),
            to_int(fisik.get("rr") or data.get("rr")),
            to_float(fisik.get("suhu") or data.get("suhu")),
            to_float(fisik.get("bb") or data.get("bb")),
            to_float(fisik.get("tb") or data.get("tb")),
            fisik.get("catatan_fisik") or data.get("catatan_fisik")
        ))

        # 4.5️⃣ Instruksi / Edukasi
        instruksi_edukasi = data.get("instruksi_edukasi")

        if instruksi_edukasi:
            cur.execute("""
                INSERT INTO soap_edukasi_trx
                (soap_id, instruksi_edukasi)
                VALUES (%s,%s)
            """, (
                soap_id,
                instruksi_edukasi
            ))

        # ==============================
        # 5️⃣ VALIDASI & INSERT ICD-10
        # ==============================
        diagnosa10 = data.get("diagnosa10", [])

        # ❌ Tidak boleh lebih dari 1 utama
        utama_count_10 = sum(1 for d in diagnosa10 if d.get("kelompok") == "utama")
        if utama_count_10 > 1:
            raise Exception("Diagnosa Utama hanya boleh satu")

        # ❌ Tidak boleh duplicate dalam 1 SOAP
        ids_10 = [d.get("id") for d in diagnosa10]
        if len(ids_10) != len(set(ids_10)):
            raise Exception("Tidak boleh ada diagnosa ICD-10 yang sama dalam satu SOAP")

        # ✅ Insert ICD-10
        for d in diagnosa10:
            cur.execute("""
                INSERT INTO soap_diagnosa_icd10_trx
                    (soap_id, kunjungan_id, kunjungan_inap_id, users_id, ppa_pegawai_id, diagnosa_x_id, diagnosa_utama, kelompok, tanggal_input, is_standalone)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,NOW(),FALSE)
            """, (
                soap_id,
                kunjungan_id,
                kunjungan_inap_id,
                user_id,
                ppa_pegawai_id,
                d["id"],
                d["kelompok"] == "utama",
                d["kelompok"]
            ))


        # ==============================
        # 6️⃣ VALIDASI & INSERT ICD-9
        # ==============================
        diagnosa9 = data.get("diagnosa9", [])

        # ❌ Tidak boleh lebih dari 1 utama
        utama_count_9 = sum(1 for d in diagnosa9 if d.get("kelompok") == "utama")
        if utama_count_9 > 1:
            raise Exception("Tindakan Utama hanya boleh satu")

        # ❌ Tidak boleh duplicate dalam 1 SOAP
        ids_9 = [d.get("id") for d in diagnosa9]
        if len(ids_9) != len(set(ids_9)):
            raise Exception("Tidak boleh ada tindakan ICD-9 yang sama dalam satu SOAP")

        # ✅ Insert ICD-9
        for d in diagnosa9:
            cur.execute("""
                INSERT INTO soap_diagnosa_icd9_trx
                    (soap_id, kunjungan_id, kunjungan_inap_id, users_id, ppa_pegawai_id, diagnosa_ix_id, diagnosa_utama, kelompok, tanggal_input, is_standalone)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,NOW(),FALSE)
            """, (
                soap_id,
                kunjungan_id,
                kunjungan_inap_id,
                user_id,
                ppa_pegawai_id,
                d["id"],
                d["kelompok"] == "utama",
                d["kelompok"]
            ))
        # ==============================
        # 7️⃣ E-RESEP (OPSIONAL)
        # ==============================
        resep = data.get("resep", [])
        
        if resep:
            today = datetime.now().date()
        
            ruangan_tujuan_id = 4  # FARMASI
        
            # =====================================================
            # STEP 1: Ambil / increment COUNTER (atomic, per ruangan)
            # =====================================================
            cur.execute("""
                INSERT INTO eresep_counter
                    (tanggal, ruangan_tujuan_id, last_no_antrian, last_no_eresep)
                VALUES (%s, %s, 1, 1)
                ON CONFLICT (tanggal, ruangan_tujuan_id)
                DO UPDATE
                SET last_no_antrian = eresep_counter.last_no_antrian + 1
                RETURNING last_no_antrian, last_no_eresep;
            """, (today, ruangan_tujuan_id))
        
            row = cur.fetchone()
        
            no_antrian = row[0]
            last_seq = row[1]
        
            # =====================================================
            # STEP 2: Generate nomor e-resep
            # =====================================================
            nomor_eresep = f"ER-{today.strftime('%Y%m%d')}-{last_seq:04d}"
        
            # =====================================================
            # STEP 3: Increment nomor e-resep
            # =====================================================
            cur.execute("""
                UPDATE eresep_counter
                SET last_no_eresep = last_no_eresep + 1
                WHERE tanggal = %s
                  AND ruangan_tujuan_id = %s
            """, (today, ruangan_tujuan_id))
        
            # =====================================================
            # STEP 4: Insert ke eresep_trx
            # =====================================================
            cur.execute("""
                INSERT INTO eresep_trx
                (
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
                    tanggal_eresep
                )
                VALUES (
                    %s,%s,%s,%s,%s,
                    'ANTRIAN',
                    %s,%s,
                    %s,%s,%s,%s
                )
                RETURNING eresep_id
            """, (
                kunjungan_id,
                kunjungan_inap_id,
                dokter_id,
                pasien_id,
                user_id,
                ruangan_asal_id,
                ruangan_tujuan_id,
                soap_id,
                no_antrian,
                nomor_eresep,
                tanggal_soap
            ))
            
            eresep_id = cur.fetchone()[0]
        
            # =====================================================
            # RESPONSE TIME
            # TASK 5 = SELESAI POLI
            # TASK 6 = ANTRIAN FARMASI
            # =====================================================
            cur.execute("""
                INSERT INTO response_time_trx (
                    kunjungan_id,
                    pasien_id,
                    task_id,
                    task_name,
                    waktu,
                    created_at
                )
                SELECT
                    %s,
                    %s,
                    x.task_id,
                    x.task_name,
                    NOW(),
                    NOW()
                FROM (
                    VALUES
                        (5, 'SELESAI POLI'),
                        (6, 'ANTRIAN FARMASI')
                ) AS x(task_id, task_name)
                WHERE NOT EXISTS (
                    SELECT 1
                    FROM response_time_trx r
                    WHERE r.kunjungan_id = %s
                      AND r.task_id = x.task_id
                )
            """, (
                kunjungan_id,
                pasien_id,
                kunjungan_id
            ))
        
            # =====================================================
            # STEP 5: Insert detail resep
            # =====================================================
            for r in resep:
            
                qty_racikan = None
        
                if r.get("is_racikan") and r.get("qty_racikan") is not None:
                    qty_racikan = float(r["qty_racikan"])
        
                cur.execute("""
                    INSERT INTO eresep_detail
                        (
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
                    VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                """, (
                    eresep_id,
                    r["id"],
                    float(r["qty"]),
                    float(r["qty_racikan"])
                        if r.get("is_racikan")
                        and r.get("qty_racikan") is not None
                        else None,
                    r["signa"],
                    r.get("is_racikan", False),
                    r.get("racikan_group_id"),
                    r.get("nama_racikan"),
                    r.get("kekuatan_total"),
                    r.get("satuan_kekuatan")
                ))
        # ==============================
        # 8️⃣ LAB ORDER (OPSIONAL)
        # ==============================
        lab_list = data.get("orderLabList", [])
        has_lab = data.get("has_lab", False)

        # ❌ USER NGAKU ISI LAB TAPI DATA KOSONG → GAGAL TOTAL
        if has_lab and not lab_list:
            raise Exception("LAB dipilih tapi data LAB kosong / tidak valid")

        # ❌ VALIDASI STRUKTUR DATA LAB
        for i, lab in enumerate(lab_list):
            if not lab.get("pemeriksaan_lab_id"):
                raise Exception(f"LAB index {i} tidak punya pemeriksaan_lab_id")
            if lab.get("tarif") is None:
                raise Exception(f"LAB index {i} tidak punya tarif")

        # ✅ HANYA MASUK SINI JIKA DATA LAB VALID
        if lab_list:
            today = datetime.now().date()
            ruangan_tujuan_id = 6  # LABORATORIUM

            # =====================================================
            # STEP 1: COUNTER LAB (ATOMIC)
            # =====================================================
            cur.execute("""
                INSERT INTO lab_order_counter (tanggal, ruangan_tujuan_id, last_no)
                VALUES (%s, %s, 1)
                ON CONFLICT (tanggal, ruangan_tujuan_id)
                DO UPDATE
                SET last_no = lab_order_counter.last_no + 1
                RETURNING last_no;
            """, (today, ruangan_tujuan_id))

            last_no = cur.fetchone()[0]

            # =====================================================
            # STEP 2: NOMOR ORDER LAB
            # =====================================================
            nomor_order_lab = f"LB-{today.strftime('%Y%m%d')}-{last_no:04d}"

            # =====================================================
            # STEP 3: INSERT HEADER
            # =====================================================
            cur.execute("""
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
                    created_at
                )
                VALUES (
                    %s,%s,%s,%s,%s,
                    %s,%s,
                    'ANTRIAN',
                    %s,
                    NOW(),
                    NOW()
                )
                RETURNING lab_order_id
            """, (
                soap_id,
                kunjungan_id,
                pasien_id,
                dokter_id,
                user_id,
                ruangan_asal_id,
                ruangan_tujuan_id,
                nomor_order_lab
            ))

            lab_order_id = cur.fetchone()[0]

            # =====================================================
            # STEP 4: INSERT DETAIL (WAJIB MASUK)
            # =====================================================
            for lab in lab_list:
                cur.execute("""
                    INSERT INTO lab_order_detail
                        (
                            lab_order_id,
                            pemeriksaan_lab_id,
                            qty,
                            harga,
                            catatan
                        )
                    VALUES (%s,%s,%s,%s,%s)
                """, (
                    lab_order_id,
                    int(lab["pemeriksaan_lab_id"]),
                    int(lab.get("qty", 1)),
                    float(lab["tarif"]),
                    lab.get("catatan", "")
                ))

        # ==============================
        # 8b PATOLOGI ANATOMI ORDER (TERPISAH DARI LAB KLINIK)
        # ==============================
        pa_list = data.get("orderPaList", [])
        if pa_list:
            ensure_pa_order_table(cur)
            today_pa = datetime.now().date()
            cur.execute("SELECT COUNT(*) FROM pa_order_trx WHERE DATE(tanggal_order) = %s", (today_pa,))
            seq_pa = (cur.fetchone()[0] or 0) + 1
            for idx_pa, pa in enumerate(pa_list):
                jenis_pa = (pa.get("jenis_pemeriksaan") or "").strip()
                if not jenis_pa:
                    raise Exception(f"Patologi Anatomi index {idx_pa} tidak punya jenis_pemeriksaan")
                nomor_order_pa = f"PA-{today_pa.strftime('%Y%m%d')}-{(seq_pa + idx_pa):04d}"
                waktu_ambil = pa.get("waktu_pengambilan") or None
                cur.execute("""
                    INSERT INTO pa_order_trx (
                        soap_id, kunjungan_id, pasien_id, dokter_id, users_id,
                        nomor_order_pa, tanggal_order, jenis_pemeriksaan,
                        lokasi_jaringan, cara_pengambilan, cairan_fiksasi,
                        diagnosis_klinis, keterangan_klinis, waktu_pengambilan,
                        status_antrian, created_at
                    ) VALUES (
                        %s, %s, %s, %s, %s,
                        %s, NOW(), %s,
                        %s, %s, %s,
                        %s, %s, %s,
                        'MENUNGGU', NOW()
                    )
                """, (
                    soap_id,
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
                ))

        # ==============================
        # 9️⃣ RADIOLOGI ORDER (OPSIONAL)
        # ==============================
        # Frontend dapat mengirim orderRadiologiList atau orderRadList.
        radiologi_list = data.get("orderRadiologiList") or data.get("orderRadList") or []

        # Validasi struktur data Radiologi
        if not isinstance(radiologi_list, list):
            raise Exception("Format order Radiologi tidak valid")

        for i, rad in enumerate(radiologi_list):
            if not rad.get("radiologi_tindakan_id"):
                raise Exception(f"Radiologi index {i} tidak punya radiologi_tindakan_id")
            if not rad.get("tindakan_id"):
                raise Exception(f"Radiologi index {i} tidak punya tindakan_id")
            if not rad.get("tarif_tindakan_id"):
                raise Exception(f"Radiologi index {i} tidak punya tarif_tindakan_id")
            if int(rad.get("qty") or 1) <= 0:
                raise Exception(f"Qty Radiologi index {i} harus lebih dari 0")

        radiologi_order_id = None
        nomor_order_radiologi = None

        if radiologi_list:
            today = datetime.now().date()
            ruangan_tujuan_radiologi_id = 11  # RADIOLOGI

            # STEP 1: COUNTER RADIOLOGI (ATOMIC, PER TANGGAL & RUANGAN)
            cur.execute("""
                INSERT INTO radiologi_order_counter
                    (tanggal, ruangan_tujuan_id, last_no)
                VALUES (%s, %s, 1)
                ON CONFLICT (tanggal, ruangan_tujuan_id)
                DO UPDATE
                SET last_no = radiologi_order_counter.last_no + 1
                RETURNING last_no;
            """, (today, ruangan_tujuan_radiologi_id))

            no_antrian_radiologi = cur.fetchone()[0]
            nomor_order_radiologi = (
                f"RAD-{today.strftime('%Y%m%d')}-{no_antrian_radiologi:04d}"
            )

            # STEP 2: HEADER ORDER RADIOLOGI
            cur.execute("""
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
                    created_at
                )
                VALUES (
                    %s,%s,%s,%s,%s,%s,
                    %s,%s,
                    'ANTRIAN',
                    %s,%s,
                    NOW(),NOW()
                )
                RETURNING radiologi_order_id
            """, (
                soap_id,
                kunjungan_id,
                kunjungan_inap_id,
                pasien_id,
                dokter_id,
                user_id,
                ruangan_asal_id,
                ruangan_tujuan_radiologi_id,
                no_antrian_radiologi,
                nomor_order_radiologi
            ))

            radiologi_order_id = cur.fetchone()[0]

            # STEP 3: DETAIL & SNAPSHOT TARIF DARI MASTER DATABASE
            for rad in radiologi_list:
                radiologi_tindakan_id = int(rad["radiologi_tindakan_id"])
                tindakan_id = int(rad["tindakan_id"])
                tarif_tindakan_id = int(rad["tarif_tindakan_id"])
                qty = int(rad.get("qty") or 1)

                # Jangan percaya harga dari browser; ambil tarif aktif dari DB.
                cur.execute("""
                    SELECT tarif_total
                    FROM tarif_tindakan_mst
                    WHERE tarif_tindakan_id = %s
                      AND tindakan_id = %s
                      AND status = TRUE
                    LIMIT 1
                """, (tarif_tindakan_id, tindakan_id))

                tarif_row = cur.fetchone()
                if not tarif_row:
                    raise Exception(
                        f"Tarif Radiologi tidak ditemukan/ tidak aktif "
                        f"(tindakan_id={tindakan_id})"
                    )

                harga = float(tarif_row[0] or 0)
                subtotal = harga * qty

                cur.execute("""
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
                    VALUES (%s,%s,%s,%s,%s,%s,%s,%s,NOW())
                    RETURNING radiologi_order_detail_id
                """, (
                    radiologi_order_id,
                    radiologi_tindakan_id,
                    tindakan_id,
                    tarif_tindakan_id,
                    qty,
                    harga,
                    subtotal,
                    rad.get("catatan") or ""
                ))

                radiologi_order_detail_id = cur.fetchone()[0]

                # Simpan komponen tarif sebagai snapshot nominal.
                cur.execute("""
                    SELECT komponen_tarif_id, jumlah
                    FROM tarif_tindakan_komponen
                    WHERE tarif_tindakan_id = %s
                    ORDER BY komponen_tarif_id
                """, (tarif_tindakan_id,))

                komponen_rows = cur.fetchall()

                for komponen_id, jumlah in komponen_rows:
                    harga_satuan = float(jumlah or 0)
                    subtotal_komponen = harga_satuan * qty

                    cur.execute("""
                        INSERT INTO radiologi_order_detail_komponen (
                            radiologi_order_detail_id,
                            komponen_tarif_id,
                            harga_satuan,
                            subtotal,
                            created_at
                        )
                        VALUES (%s,%s,%s,%s,NOW())
                    """, (
                        radiologi_order_detail_id,
                        komponen_id,
                        harga_satuan,
                        subtotal_komponen
                    ))

        linked_resep_ids, linked_lab_ids = _link_orders_to_soap(
            cur, soap_id, kunjungan_id, data.get("linked_orders")
        )
        _link_diagnosa_to_soap(cur, soap_id, kunjungan_id, data.get("linked_diagnosa"))

        # 🔥 UPDATE STATUS ANTRIAN → SEDANG DIPERIKSA
        cur.execute("""
        UPDATE kunjungan_trx
        SET status_antrian = 'SEDANG DIPERIKSA',
            updated_at = NOW()
        WHERE kunjungan_id = %s
          AND status_antrian = 'ANTRIAN'
        """, (kunjungan_id,))

        conn.commit()

        # ======================================================
        # DEFAULT VALUE (BIAR AMAN DI RESPONSE)
        # ======================================================
        ok_cond = ok_fisik = ok_icd10 = ok_icd9 = ok_resep = True
        ok_allergy_makanan = ok_allergy_obat = True
        ok_lab_sr = True

        res_cond = res_fisik = res_icd10 = res_icd9 = res_resep = None
        res_allergy_makanan = res_allergy_obat = None
        res_lab_sr = None

        # ======================================================
        # 🚀 SATUSEHAT (HANYA JALAN JIKA ADA ENCOUNTER)
        # ======================================================
        if encounter_id:
        
            print("[SATUSEHAT] jalan")

            ok_cond, res_cond = send_condition_keluhan_utama_from_db(soap_id)
            ok_fisik, res_fisik = send_pemeriksaan_fisik_from_db(soap_id)
            ok_icd10, res_icd10 = send_diagnosis_icd10_from_db(soap_id)
            ok_icd9, res_icd9 = send_procedure_icd9_from_db(soap_id)
            ok_resep, res_resep = send_eresep_from_db(soap_id)
            ok_allergy_makanan, res_allergy_makanan = send_allergy_makanan_from_db(soap_id)
            ok_allergy_obat, res_allergy_obat = send_allergy_obat_from_db(soap_id)

            # 🔥 LAB SERVICE REQUEST
            if lab_list:
                try:
                    ok_lab_sr, res_lab_sr = send_service_request_from_order(lab_order_id)
                except Exception as e:
                    ok_lab_sr = False
                    res_lab_sr = str(e)

            for lid in linked_lab_ids:
                try:
                    send_service_request_from_order(lid)
                except Exception as e:
                    print("[SATUSEHAT LINKED LAB SR ERROR]", e)

            # ======================================================
            # LOG ERROR (MINIMAL)
            # ======================================================
            if not ok_cond:
                print("[SATUSEHAT CONDITION ERROR]", res_cond)

            if not ok_fisik:
                print("[SATUSEHAT FISIK ERROR]", res_fisik)

            if not ok_icd10:
                print("[SATUSEHAT ICD10 ERROR]", res_icd10)

            if not ok_icd9:
                print("[SATUSEHAT ICD9 ERROR]", res_icd9)

            if not ok_resep:
                print("[SATUSEHAT RESEP ERROR]", res_resep)

            if not ok_allergy_makanan:
                print("[SATUSEHAT ALLERGY MAKANAN ERROR]", res_allergy_makanan)

            if not ok_allergy_obat:
                print("[SATUSEHAT ALLERGY OBAT ERROR]", res_allergy_obat)

            if not ok_lab_sr:
                print("[SATUSEHAT LAB SR ERROR]", res_lab_sr)

        else:
            print("[SATUSEHAT] skip (encounter belum ada)")

        # ======================================================
        # RESPONSE
        # ======================================================
        cur.close()
        conn.close()

        return jsonify({
            "success": True,
            "soap_id": soap_id,
            "nomor_order_radiologi": nomor_order_radiologi,
            "radiologi_order_id": radiologi_order_id,
            "satusehat": {
                "condition": ok_cond,
                "fisik": ok_fisik,
                "icd10": ok_icd10,
                "icd9": ok_icd9,
                "resep": ok_resep,
                "allergy_makanan": ok_allergy_makanan,
                "allergy_obat": ok_allergy_obat,
                "lab_service_request": ok_lab_sr
            }
        })

    except Exception as e:
        try:
            conn.rollback()
        except:
            pass
        
        try:
            cur.close()
            conn.close()
        except:
            pass
        
        print("[ERROR SAVE SOAP]:", e)
    
        return jsonify({
            "success": False,
            "msg": str(e)
        }), 400

# ==============================
# GET LIST SOAP by kunjungan_id
# ==============================
@soap_api.route("/api/soap/list/<int:kunjungan_id>", methods=["GET"])
def list_soap(kunjungan_id):

    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()

    try:
        ensure_standalone_diagnosa_schema(cur)
        conn.commit()
        # 1️⃣ Ambil SEMUA SOAP + anamnesa + fisik + edukasi
        cur.execute("""
            SELECT
                s.soap_id,
                s.tanggal_soap,
                r.ruangan_nama,

                a.anamnesa,
                a.alergi_obat,
                a.alergi_makanan,

                f.kesadaran_fisik_id,
                k.nama_kesadaran,
                f.gcs_e,
                f.gcs_v,
                f.gcs_m,
                f.saturasi,
                f.skala_nyeri,
                f.imt,

                f.td_sistolik,
                f.td_diastolik,
                f.nadi,
                f.rr,
                f.suhu,
                f.bb,
                f.tb,
                f.catatan_fisik,

                e.instruksi_edukasi,

                COALESCE(s.verifikasi_dokter, FALSE),
                s.verifikasi_dokter_nama,
                s.verifikasi_dokter_at,
                COALESCE(s.verifikasi_perawat, FALSE),
                s.verifikasi_perawat_nama,
                s.verifikasi_perawat_at,
                s.ppa_pegawai_id,
                pg.nama_lengkap,
                pr.nama_profesi,
                s.catatan_assessment

            FROM soap_trx s
            LEFT JOIN soap_anamnesa_trx a ON a.soap_id = s.soap_id
            LEFT JOIN soap_fisik_trx f ON f.soap_id = s.soap_id
            LEFT JOIN soap_edukasi_trx e ON e.soap_id = s.soap_id
            LEFT JOIN ruangan_mst r ON r.ruangan_id = s.ruangan_id
            LEFT JOIN kesadaran_fisik_mst k 
            ON k.kesadaran_fisik_id = f.kesadaran_fisik_id
            LEFT JOIN pegawai_mst pg ON pg.pegawai_id = s.ppa_pegawai_id
            LEFT JOIN profesi_mst pr ON pr.profesi_id = pg.profesi_id
                    

            WHERE s.kunjungan_id = %s
            ORDER BY s.tanggal_soap DESC
        """, (kunjungan_id,))

        soap_rows = cur.fetchall()

        if not soap_rows:
            return jsonify([])

        soap_ids = [r[0] for r in soap_rows]
        # =========================
        # 🔥 LAB ORDER (TAMBAHAN DOANG)
        # =========================
        cur.execute("""
            SELECT 
                lo.soap_id,
                lo.status_antrian,
                d.pemeriksaan_lab_id,
                p.nama_pemeriksaan,
                jp.nama_jenis,  -- 🔥 INI KELOMPOK YANG BENAR
                d.qty,
                d.harga,
                d.catatan
            FROM lab_order_trx lo
            JOIN lab_order_detail d 
                ON d.lab_order_id = lo.lab_order_id
            JOIN lab_pemeriksaan_mst p 
                ON p.lab_pemeriksaan_id = d.pemeriksaan_lab_id
            LEFT JOIN lab_jenis_pemeriksaan_mst jp
                ON jp.lab_jenis_pemeriksaan_id = p.lab_jenis_pemeriksaan_id
            WHERE lo.soap_id = ANY(%s)
        """, (soap_ids,))

        lab_map = {}
        for r in cur.fetchall():
            lab_map.setdefault(r[0], []).append({
                "status": r[1],
                "pemeriksaan_lab_id": r[2],
                "nama": r[3],
                "kelompok": r[4],  # 🔥 TAMBAH INI
                "qty": r[5],
                "tarif": r[6],
                "catatan": r[7]
            })

        # =========================
        # ICD-10 (supports many-to-many via tr_cppt_diagnosa + legacy d.soap_id)
        # =========================
        cur.execute("""
            SELECT DISTINCT
                COALESCE(p.soap_id, d.soap_id) AS linked_soap_id,
                d.diagnosa_x_id,
                dx.diagnosa_x_kode,
                dx.diagnosa_x_nama,
                d.kelompok,
                d.id,
                COALESCE(d.is_standalone, FALSE)
            FROM soap_diagnosa_icd10_trx d
            LEFT JOIN tr_cppt_diagnosa p
              ON p.jenis = 'icd10' AND p.diagnosa_trx_id = d.id
            JOIN diagnosa_x_mst dx ON dx.diagnosa_x_id = d.diagnosa_x_id
            WHERE COALESCE(p.soap_id, d.soap_id) = ANY(%s)
            ORDER BY linked_soap_id, d.id
        """, (soap_ids,))

        icd10_map = {}
        for r in cur.fetchall():
            icd10_map.setdefault(r[0], []).append({
                "id": r[1],
                "kode": r[2],
                "nama": r[3],
                "kelompok": r[4],
                "trx_id": r[5],
                "is_standalone": bool(r[6]),
            })

        # =========================
        # ICD-9 (supports many-to-many via tr_cppt_diagnosa + legacy d.soap_id)
        # =========================
        cur.execute("""
            SELECT DISTINCT
                COALESCE(p.soap_id, d.soap_id) AS linked_soap_id,
                d.diagnosa_ix_id,
                ix.diagnosa_ix_kode,
                ix.diagnosa_ix_nama,
                d.kelompok,
                d.id,
                COALESCE(d.is_standalone, FALSE)
            FROM soap_diagnosa_icd9_trx d
            LEFT JOIN tr_cppt_diagnosa p
              ON p.jenis = 'icd9' AND p.diagnosa_trx_id = d.id
            JOIN diagnosa_ix_mst ix
                ON ix.diagnosa_ix_id = d.diagnosa_ix_id
            WHERE COALESCE(p.soap_id, d.soap_id) = ANY(%s)
            ORDER BY linked_soap_id, d.id
        """, (soap_ids,))

        icd9_map = {}
        for r in cur.fetchall():
            icd9_map.setdefault(r[0], []).append({
                "id": r[1],
                "kode": r[2],
                "nama": r[3],
                "kelompok": r[4],
                "trx_id": r[5],
                "is_standalone": bool(r[6]),
            })

        # =========================
        # E-RESEP HEADER
        # =========================
        cur.execute("""
            SELECT 
                e.soap_id,
                e.eresep_id,
                e.obat_penjualan_id,
                p.no_penjualan
            FROM eresep_trx e
            LEFT JOIN obat_penjualan_trx p
                ON p.obat_penjualan_id = e.obat_penjualan_id
            WHERE e.soap_id = ANY(%s)
        """, (soap_ids,))

        eresep_rows = cur.fetchall()

        eresep_ids = [r[1] for r in eresep_rows if r[1]]
        penjualan_ids = [r[2] for r in eresep_rows if r[2]]

        resep_map = {}
        status_map = {}
        no_penjualan_map = {}

        # =========================
        # DETAIL RESEP (BELUM PENJUALAN)
        # =========================
        detail_map = {}

        if eresep_ids:
            cur.execute("""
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
                ORDER BY d.is_racikan, d.racikan_group_id
            """, (eresep_ids,))

            for r in cur.fetchall():
                detail_map.setdefault(r[0], []).append(r)

        # =========================
        # DETAIL PENJUALAN
        # =========================
        penjualan_map = {}

        if penjualan_ids:
            cur.execute("""
                SELECT
                    d.obat_penjualan_id,
                    d.is_racikan,
                    d.racikan_group_id,
                    d.nama_racikan,
                    o.nama_obat,
                    d.qty,
                    d.signa
                FROM obat_penjualan_detail d
                JOIN obat_mst o ON o.obat_id = d.obat_id
                WHERE d.obat_penjualan_id = ANY(%s)
                ORDER BY d.is_racikan, d.racikan_group_id
            """, (penjualan_ids,))

            for r in cur.fetchall():
                penjualan_map.setdefault(r[0], []).append(r)

        # =========================
        # BUILD RESEP MAP
        # =========================
        for soap_id, eresep_id, obat_penjualan_id, no_penjualan in eresep_rows:

            if obat_penjualan_id:
                status_map[soap_id] = True
                no_penjualan_map[soap_id] = no_penjualan
                rows = penjualan_map.get(obat_penjualan_id, [])
            else:
                status_map.setdefault(soap_id, False)
                rows = detail_map.get(eresep_id, [])

            racikan_map = {}
            non_racikan_list = []

            for r in rows:

                is_racikan = r[1]
                group_id = r[2]
                nama_racikan = r[3]
                nama_obat = r[4]
                qty = r[5]
                signa = r[6] if obat_penjualan_id else r[7]

                if not is_racikan:
                    non_racikan_list.append({
                        "nama": nama_obat,
                        "qty": qty,
                        "signa": signa
                    })
                else:
                    if group_id not in racikan_map:
                        racikan_map[group_id] = {
                            "nama": nama_racikan,
                            "qty": qty,
                            "signa": signa,
                            "items": []
                        }

                    racikan_map[group_id]["items"].append({
                        "nama": nama_obat,
                        "qty": qty
                    })

            for item in non_racikan_list:
                resep_map.setdefault(soap_id, []).append(item)

            for racikan in racikan_map.values():
                resep_map.setdefault(soap_id, []).append({
                    "nama": racikan["nama"],
                    "qty": racikan["qty"],
                    "signa": racikan["signa"],
                    "is_racikan": True,
                    "items": racikan["items"]
                })

        # =========================
        # PATOLOGI ANATOMI MAP
        # =========================
        pa_map = {}
        try:
            ensure_pa_order_table(cur)
            cur.execute("""
                SELECT soap_id, pa_order_id, nomor_order_pa, jenis_pemeriksaan,
                       lokasi_jaringan, cara_pengambilan, cairan_fiksasi,
                       diagnosis_klinis, keterangan_klinis, waktu_pengambilan, status_antrian
                FROM pa_order_trx
                WHERE soap_id = ANY(%s)
                ORDER BY pa_order_id ASC
            """, (soap_ids,))
            for pr in cur.fetchall():
                pa_map.setdefault(pr[0], []).append({
                    "pa_order_id": pr[1],
                    "nomor_order_pa": pr[2],
                    "jenis_pemeriksaan": pr[3],
                    "lokasi_jaringan": pr[4] or "",
                    "cara_pengambilan": pr[5] or "",
                    "cairan_fiksasi": pr[6] or "",
                    "diagnosis_klinis": pr[7] or "",
                    "keterangan_klinis": pr[8] or "",
                    "waktu_pengambilan": pr[9].strftime("%Y-%m-%d %H:%M") if pr[9] else "",
                    "status_antrian": pr[10] or "MENUNGGU",
                })
        except Exception as pa_err:
            print("[WARN PA MAP]", pa_err)

        # =========================
        # FINAL JSON
        # =========================
        result = []

        for r in soap_rows:

            soap_id = r[0]

            result.append({
                "resep_sudah_proses": status_map.get(soap_id, False),
                "no_penjualan": no_penjualan_map.get(soap_id),

                "soap_id": soap_id,
                "tanggal": r[1].strftime("%Y-%m-%d %H:%M:%S") if r[1] else None,
                "ruangan": r[2],
                "ppa_pegawai_id": r[29],
                "nama_ppa": r[30] or "",
                "profesi": r[31] or "",

                "anamnesa": r[3] or "",
                "alergi_obat": r[4] or "",
                "alergi_makanan": r[5] or "",

                "instruksi_edukasi": r[22] or "",

                "fisik": {
                    "kesadaran_fisik_id": r[6],
                    "kesadaran_nama": r[7],
                    "gcs_e": r[8],
                    "gcs_v": r[9],
                    "gcs_m": r[10],
                    "saturasi": r[11],
                    "skala_nyeri": r[12],
                    "imt": r[13],
                
                    "td_sistolik": r[14],
                    "td_diastolik": r[15],
                    "nadi": r[16],
                    "rr": r[17],
                    "suhu": r[18],
                    "bb": r[19],
                    "tb": r[20],
                    "catatan_fisik": r[21] or ""
                },

                "diagnosa10": icd10_map.get(soap_id, []),
                "diagnosa9": icd9_map.get(soap_id, []),
                "catatan_assessment": r[32] or "",
                "resep": resep_map.get(soap_id, []),
                "lab": lab_map.get(soap_id, []),
                "pa_orders": pa_map.get(soap_id, []),

                "verifikasi_dokter": bool(r[23]),
                "verifikasi_dokter_nama": r[24] or "",
                "verifikasi_dokter_at": r[25].strftime("%Y-%m-%d %H:%M:%S") if r[25] else None,
                "verifikasi_perawat": bool(r[26]),
                "verifikasi_perawat_nama": r[27] or "",
                "verifikasi_perawat_at": r[28].strftime("%Y-%m-%d %H:%M:%S") if r[28] else None

            })

        return jsonify(result)

    except Exception as e:
        print("[ERROR SOAP LIST]:", e)
        return jsonify({"success": False, "msg": "Gagal ambil SOAP"}), 500

    finally:
        cur.close()
        conn.close()

#Delete Soap#
@soap_api.route("/api/soap/delete/<int:id>", methods=["DELETE"])
def delete_soap(id):
    from flask import request

    check_only = request.args.get("check") == "1"  # 🔥 MODE CHECK

    conn = get_db()
    cur = conn.cursor()

    try:
        ensure_standalone_order_schema(cur)
        ensure_standalone_diagnosa_schema(cur)

        # =========================
        # 1️⃣ CEK RESEP (hanya yang terikat langsung ke SOAP, bukan standalone)
        # =========================
        cur.execute("""
            SELECT obat_penjualan_id
            FROM eresep_trx
            WHERE soap_id = %s
              AND COALESCE(is_standalone, FALSE) = FALSE
            LIMIT 1
        """, (id,))
        trx = cur.fetchone()

        if trx and trx[0] is not None:
            return jsonify({
                "success": False,
                "blocked": True,
                "msg": "SOAP tidak dapat dihapus karena resep telah diverifikasi farmasi."
            }), 200

        # =========================
        # 2️⃣ CEK LAB (hanya yang terikat langsung ke SOAP, bukan standalone)
        # =========================
        cur.execute("""
            SELECT status_antrian
            FROM lab_order_trx
            WHERE soap_id = %s
              AND COALESCE(is_standalone, FALSE) = FALSE
            LIMIT 1
        """, (id,))
        
        lab = cur.fetchone()
        
        if lab:
            status = lab[0]
            if status != 'ANTRIAN':
                return jsonify({
                    "success": False,
                    "blocked": True,
                    "msg": f"SOAP tidak dapat dihapus karena lab sudah {status}."
                }), 200

        # =========================
        # 🔥 MODE CHECK → STOP DI SINI
        # =========================
        if check_only:
            return jsonify({
                "success": True,
                "blocked": False
            })

        # ==============================
        # 3️⃣ HAPUS CHILD TABLE
        # ==============================

        # anamnesa
        cur.execute("DELETE FROM soap_anamnesa_trx WHERE soap_id = %s", (id,))

        # fisik
        cur.execute("DELETE FROM soap_fisik_trx WHERE soap_id = %s", (id,))

        # edukasi
        cur.execute("DELETE FROM soap_edukasi_trx WHERE soap_id = %s", (id,))

        # diagnosa (lepas tautan pivot CPPT ini + sinkron fallback soap_id, hapus non-standalone)
        for _key, table_name, jenis in _DIAGNOSA_TABLES:
            cur.execute(
                """
                SELECT diagnosa_trx_id
                FROM tr_cppt_diagnosa
                WHERE soap_id = %s AND jenis = %s
                """,
                (id, jenis),
            )
            linked_trx_ids = [row[0] for row in cur.fetchall()]
            cur.execute(
                f"SELECT id FROM {table_name} WHERE soap_id = %s AND COALESCE(is_standalone, FALSE) = TRUE",
                (id,),
            )
            for row in cur.fetchall():
                if row[0] not in linked_trx_ids:
                    linked_trx_ids.append(row[0])

            cur.execute(
                "DELETE FROM tr_cppt_diagnosa WHERE soap_id = %s AND jenis = %s",
                (id, jenis),
            )
            _sync_fallback_diagnosa_soap_id(cur, table_name, jenis, linked_trx_ids)

        cur.execute("DELETE FROM soap_diagnosa_icd10_trx WHERE soap_id = %s AND COALESCE(is_standalone, FALSE) = FALSE", (id,))
        cur.execute("DELETE FROM soap_diagnosa_icd9_trx WHERE soap_id = %s AND COALESCE(is_standalone, FALSE) = FALSE", (id,))

        # ==============================
        # LEPAS ORDER STANDALONE (JANGAN DIHAPUS)
        # ==============================
        for tbl in ("eresep_trx", "lab_order_trx", "radiologi_order_trx", "pa_order_trx"):
            cur.execute(
                f"UPDATE {tbl} SET soap_id = NULL WHERE soap_id = %s AND COALESCE(is_standalone, FALSE) = TRUE",
                (id,),
            )

        # ==============================
        # RESEP
        # ==============================

        cur.execute("""
            DELETE FROM eresep_detail
            WHERE eresep_id IN (
                SELECT eresep_id
                FROM eresep_trx
                WHERE soap_id = %s
                  AND COALESCE(is_standalone, FALSE) = FALSE
            )
        """, (id,))

        cur.execute("DELETE FROM eresep_trx WHERE soap_id = %s AND COALESCE(is_standalone, FALSE) = FALSE", (id,))

        # ==============================
        # LAB ORDER
        # ==============================

        cur.execute("""
            DELETE FROM lab_order_detail
            WHERE lab_order_id IN (
                SELECT lab_order_id
                FROM lab_order_trx
                WHERE soap_id = %s
                  AND COALESCE(is_standalone, FALSE) = FALSE
                  AND status_antrian = 'ANTRIAN'
            )
        """, (id,))

        cur.execute("DELETE FROM lab_order_trx WHERE soap_id = %s AND COALESCE(is_standalone, FALSE) = FALSE", (id,))

        # ==============================
        # 4️⃣ HAPUS SOAP
        # ==============================
        cur.execute("DELETE FROM soap_trx WHERE soap_id = %s", (id,))

        conn.commit()

        return jsonify({
            "success": True,
            "msg": "SOAP berhasil dihapus"
        })

    except Exception as e:
        conn.rollback()
        print("[ERR DELETE SOAP]", e)

        return jsonify({
            "success": False,
            "msg": "Gagal menghapus SOAP"
        }), 500

    finally:
        cur.close()
        conn.close()

@soap_api.route("/api/soap/detail/<int:soap_id>", methods=["GET"])
def soap_detail(soap_id):
    conn = get_db()
    cur = conn.cursor()

    try:
        ensure_standalone_diagnosa_schema(cur)
        conn.commit()
        # 1️⃣ Ambil header SOAP
        cur.execute("""
            SELECT 
                s.soap_id,
                s.kunjungan_id,
                s.tanggal_soap,

                a.anamnesa,
                a.alergi_obat,
                a.alergi_makanan,

                f.kesadaran_fisik_id,
                f.gcs_e,
                f.gcs_v,
                f.gcs_m,
                f.saturasi,
                f.skala_nyeri,
                f.imt,

                f.td_sistolik,
                f.td_diastolik,
                f.nadi,
                f.rr,
                f.suhu,
                f.bb,
                f.tb,
                f.catatan_fisik,

                e.instruksi_edukasi,

                COALESCE(s.verifikasi_dokter, FALSE),
                s.verifikasi_dokter_nama,
                s.verifikasi_dokter_at,
                COALESCE(s.verifikasi_perawat, FALSE),
                s.verifikasi_perawat_nama,
                s.verifikasi_perawat_at,
                s.ppa_pegawai_id,
                s.catatan_assessment

            FROM soap_trx s
            LEFT JOIN soap_anamnesa_trx a ON s.soap_id = a.soap_id
            LEFT JOIN soap_fisik_trx f ON s.soap_id = f.soap_id
            LEFT JOIN soap_edukasi_trx e ON s.soap_id = e.soap_id
            WHERE s.soap_id = %s
        """, (soap_id,))
        
        row = cur.fetchone()

        if not row:
            return jsonify({
                "success": False,
                "msg": "SOAP tidak ditemukan"
            }), 404


        # =========================
        # 2️⃣ Diagnosa ICD-10
        # =========================
        cur.execute("""
            SELECT DISTINCT d.diagnosa_x_id, dx.diagnosa_x_kode, dx.diagnosa_x_nama, d.kelompok, d.id, COALESCE(d.is_standalone, FALSE)
            FROM soap_diagnosa_icd10_trx d
            LEFT JOIN tr_cppt_diagnosa p
              ON p.jenis = 'icd10' AND p.diagnosa_trx_id = d.id
            JOIN diagnosa_x_mst dx ON dx.diagnosa_x_id = d.diagnosa_x_id
            WHERE COALESCE(p.soap_id, d.soap_id) = %s
            ORDER BY d.id
        """, (soap_id,))

        diagnosa10 = [
            {
                "id": r[0],
                "kode": r[1],
                "nama": r[2],
                "kelompok": r[3],
                "trx_id": r[4],
                "is_standalone": bool(r[5]),
            }
            for r in cur.fetchall()
        ]


        # =========================
        # 3️⃣ Diagnosa ICD-9
        # =========================
        cur.execute("""
            SELECT DISTINCT d.diagnosa_ix_id, ix.diagnosa_ix_kode, ix.diagnosa_ix_nama, d.kelompok, d.id, COALESCE(d.is_standalone, FALSE)
            FROM soap_diagnosa_icd9_trx d
            LEFT JOIN tr_cppt_diagnosa p
              ON p.jenis = 'icd9' AND p.diagnosa_trx_id = d.id
            JOIN diagnosa_ix_mst ix ON ix.diagnosa_ix_id = d.diagnosa_ix_id
            WHERE COALESCE(p.soap_id, d.soap_id) = %s
            ORDER BY d.id
        """, (soap_id,))

        diagnosa9 = [
            {
                "id": r[0],
                "kode": r[1],
                "nama": r[2],
                "kelompok": r[3],
                "trx_id": r[4],
                "is_standalone": bool(r[5]),
            }
            for r in cur.fetchall()
        ]


        # =========================
        # 4️⃣ Resep
        # =========================
        cur.execute("""
            SELECT 
                d.detail_id,
                d.obat_id,
                o.nama_obat,
                d.qty_diminta,
                d.signa
            FROM eresep_detail d
            JOIN eresep_trx e ON e.eresep_id = d.eresep_id
            JOIN obat_mst o ON o.obat_id = d.obat_id
            WHERE e.soap_id = %s
        """, (soap_id,))

        resep = [
            {
                "detail_id": r[0],
                "id": r[1],
                "nama": r[2],
                "qty": r[3],
                "signa": r[4]
            }
            for r in cur.fetchall()
        ]

        # =========================
        # 5️⃣ LAB
        # =========================
        cur.execute("""
            SELECT 
                lo.status_antrian,
                d.pemeriksaan_lab_id,
                p.nama_pemeriksaan,
                jp.nama_jenis, -- 🔥 TAMBAH INI
                d.qty,
                d.harga,
                d.catatan
            FROM lab_order_trx lo
            JOIN lab_order_detail d ON d.lab_order_id = lo.lab_order_id
            JOIN lab_pemeriksaan_mst p ON p.lab_pemeriksaan_id = d.pemeriksaan_lab_id
            LEFT JOIN lab_jenis_pemeriksaan_mst jp
                ON jp.lab_jenis_pemeriksaan_id = p.lab_jenis_pemeriksaan_id
            WHERE lo.soap_id = %s
        """, (soap_id,))
        
        lab = [
            {
                "status_antrian": r[0],
                "pemeriksaan_lab_id": r[1],
                "nama": r[2],
                "kelompok": r[3],  # 🔥 TAMBAH INI
                "qty": r[4],
                "tarif": r[5],
                "catatan": r[6]
            }
            for r in cur.fetchall()
        ]
        

        ensure_pa_order_table(cur)
        cur.execute("""
            SELECT pa_order_id, nomor_order_pa, jenis_pemeriksaan, lokasi_jaringan,
                   cara_pengambilan, cairan_fiksasi, diagnosis_klinis, keterangan_klinis,
                   waktu_pengambilan, status_antrian
            FROM pa_order_trx
            WHERE soap_id = %s
            ORDER BY pa_order_id ASC
        """, (soap_id,))
        pa_orders = [
            {
                "pa_order_id": r[0],
                "nomor_order_pa": r[1],
                "jenis_pemeriksaan": r[2],
                "lokasi_jaringan": r[3] or "",
                "cara_pengambilan": r[4] or "",
                "cairan_fiksasi": r[5] or "",
                "diagnosis_klinis": r[6] or "",
                "keterangan_klinis": r[7] or "",
                "waktu_pengambilan": r[8].strftime("%Y-%m-%d %H:%M") if r[8] else "",
                "status_antrian": r[9] or "MENUNGGU",
            }
            for r in cur.fetchall()
        ]

        cur.close()
        conn.close()


        return jsonify({
            "success": True,
            "soap_id": row[0],
            "kunjungan_id": row[1],
            "tanggal_soap": row[2],

            "anamnesa": row[3],
            "alergi_obat": row[4],
            "alergi_makanan": row[5],

            "fisik": {
                "kesadaran_fisik_id": row[6],
                "gcs_e": row[7],
                "gcs_v": row[8],
                "gcs_m": row[9],
                "saturasi": row[10],
                "skala_nyeri": row[11],
                "imt": row[12],

                "td_sistolik": row[13],
                "td_diastolik": row[14],
                "nadi": row[15],
                "rr": row[16],
                "suhu": row[17],
                "bb": row[18],
                "tb": row[19],
                "catatan_fisik": row[20]
            },

            "instruksi_edukasi": row[21],

            "diagnosa10": diagnosa10,
            "diagnosa9": diagnosa9,
            "resep": resep,
            "lab": lab,
            "pa_orders": pa_orders,

            "verifikasi_dokter": bool(row[22]),
            "verifikasi_dokter_nama": row[23] or "",
            "verifikasi_dokter_at": row[24].strftime("%Y-%m-%d %H:%M:%S") if row[24] else None,
            "verifikasi_perawat": bool(row[25]),
            "verifikasi_perawat_nama": row[26] or "",
            "verifikasi_perawat_at": row[27].strftime("%Y-%m-%d %H:%M:%S") if row[27] else None,
            "ppa_pegawai_id": row[28],
            "catatan_assessment": row[29] or ""
        })
        


    except Exception as e:
        print("[ERROR SOAP DETAIL]:", e)

        return jsonify({
            "success": False,
            "msg": "Gagal mengambil detail SOAP"
        }), 500

@soap_api.route("/api/soap/resep/check/<int:detail_id>", methods=["GET"])
def check_resep_delete(detail_id):
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT e.penjualan_resep_id
            FROM eresep_detail d
            JOIN eresep_trx e ON d.eresep_id = e.eresep_id
            WHERE d.detail_id = %s
        """, (detail_id,))
        
        row = cur.fetchone()
        cur.close()
        conn.close()

        if not row:
            return jsonify({"success": False, "msg": "Data resep tidak ditemukan"}), 404

        if row[0] is not None:
            return jsonify({
                "success": False,
                "blocked": True,
                "msg": "Resep tidak dapat dihapus karena sudah diverifikasi farmasi."
            })

        return jsonify({"success": True, "blocked": False})

    except Exception as e:
        print("ERROR CHECK DELETE RESEP:", e)
        return jsonify({"success": False, "msg": "Gagal memeriksa resep"}), 500

@soap_api.route("/api/soap/resep/delete/<int:detail_id>", methods=["DELETE"])
def delete_resep(detail_id):
    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute("DELETE FROM eresep_detail WHERE detail_id = %s", (detail_id,))
        conn.commit()

        cur.close()
        conn.close()

        return jsonify({"success": True, "msg": "Resep berhasil dihapus"})

    except Exception as e:
        conn.rollback()
        print("ERROR DELETE RESEP:", e)
        return jsonify({"success": False, "msg": "Gagal menghapus resep"}), 500
    


# =========================================================
# UPDATE SOAP
# Tetap mengikuti struktur existing
# =========================================================
@soap_api.route("/api/soap/update/<int:soap_id>", methods=["PUT"])
def update_soap(soap_id):
    data = request.get_json() or {}

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()
        ensure_standalone_order_schema(cur)
        ensure_standalone_diagnosa_schema(cur)

        # =================================================
        # VALIDASI SOAP
        # =================================================
        cur.execute("""
            SELECT soap_id, kunjungan_id
            FROM soap_trx
            WHERE soap_id = %s
            FOR UPDATE
        """, (soap_id,))

        soap_row = cur.fetchone()
        if not soap_row:
            conn.rollback()
            return jsonify({
                "success": False,
                "msg": "Data SOAP tidak ditemukan"
            }), 404
        kunjungan_id_soap = soap_row[1]

        # =================================================
        # VALIDASI RESEP
        # Jika resep terikat langsung sudah diproses/terjual, jangan edit SOAP
        # =================================================
        cur.execute("""
            SELECT 1
            FROM eresep_trx
            WHERE soap_id = %s
              AND COALESCE(is_standalone, FALSE) = FALSE
              AND obat_penjualan_id IS NOT NULL
            LIMIT 1
        """, (soap_id,))

        if cur.fetchone():
            conn.rollback()
            return jsonify({
                "success": False,
                "msg": "SOAP tidak dapat diedit karena resep sudah diproses farmasi"
            }), 400

        # =================================================
        # VALIDASI LABORATORIUM
        # Mengikuti indikator proses pada soap_lab()
        # =================================================
        cur.execute("""
            SELECT 1
            FROM lab_order_trx
            WHERE soap_id = %s
              AND COALESCE(is_standalone, FALSE) = FALSE
              AND lab_kunjungan_id IS NOT NULL
            LIMIT 1
        """, (soap_id,))

        if cur.fetchone():
            conn.rollback()
            return jsonify({
                "success": False,
                "msg": "SOAP tidak dapat diedit karena pemeriksaan laboratorium sudah diproses"
            }), 400

        # =================================================
        # HEADER
        # =================================================
        cur.execute("""
            UPDATE soap_trx
            SET tanggal_soap = %s
            WHERE soap_id = %s
        """, (data.get("tanggal_soap"), soap_id))

        # =================================================
        # ANAMNESA
        # =================================================
        cur.execute("""
            UPDATE soap_anamnesa_trx
            SET anamnesa = %s,
                alergi_obat = %s,
                alergi_makanan = %s
            WHERE soap_id = %s
        """, (
            data.get("anamnesa"),
            data.get("alergi_obat"),
            data.get("alergi_makanan"),
            soap_id
        ))

        if "ppa_pegawai_id" in data:
            cur.execute("""
                UPDATE soap_trx
                SET ppa_pegawai_id = %s
                WHERE soap_id = %s
            """, (to_int(data.get("ppa_pegawai_id")), soap_id))

        if "catatan_assessment" in data:
            cur.execute("""
                UPDATE soap_trx
                SET catatan_assessment = %s
                WHERE soap_id = %s
            """, ((data.get("catatan_assessment") or "").strip() or None, soap_id))

        if "verifikasi_dokter" in data or "verifikasi_perawat" in data:
            v_uid = session.get("users_id")
            if "verifikasi_dokter" in data:
                vd = bool(data.get("verifikasi_dokter"))
                if vd:
                    vd_id, vd_nama = _resolve_dokter_verifikator(cur, dokter_id=data.get("dokter_id"), soap_id=soap_id)
                    if not vd_nama:
                        vd_nama = session.get("display_name") or session.get("username") or "Dokter"
                    cur.execute("""
                        UPDATE soap_trx
                        SET verifikasi_dokter = TRUE,
                            verifikasi_dokter_by = COALESCE(verifikasi_dokter_by, %s),
                            verifikasi_dokter_nama = COALESCE(verifikasi_dokter_nama, %s),
                            verifikasi_dokter_at = COALESCE(verifikasi_dokter_at, NOW()::timestamp(0))
                        WHERE soap_id = %s
                    """, (vd_id or v_uid, vd_nama, soap_id))
                else:
                    cur.execute("""
                        UPDATE soap_trx
                        SET verifikasi_dokter = FALSE,
                            verifikasi_dokter_by = NULL,
                            verifikasi_dokter_nama = NULL,
                            verifikasi_dokter_at = NULL
                        WHERE soap_id = %s
                    """, (soap_id,))
            if "verifikasi_perawat" in data:
                vp = bool(data.get("verifikasi_perawat"))
                if vp:
                    vp_id, vp_nama = _resolve_perawat_verifikator(cur, v_uid)
                    cur.execute("""
                        UPDATE soap_trx
                        SET verifikasi_perawat = TRUE,
                            verifikasi_perawat_by = COALESCE(verifikasi_perawat_by, %s),
                            verifikasi_perawat_nama = COALESCE(verifikasi_perawat_nama, %s),
                            verifikasi_perawat_at = COALESCE(verifikasi_perawat_at, NOW()::timestamp(0))
                        WHERE soap_id = %s
                    """, (vp_id, vp_nama, soap_id))
                else:
                    cur.execute("""
                        UPDATE soap_trx
                        SET verifikasi_perawat = FALSE,
                            verifikasi_perawat_by = NULL,
                            verifikasi_perawat_nama = NULL,
                            verifikasi_perawat_at = NULL
                        WHERE soap_id = %s
                    """, (soap_id,))

        # =================================================
        # FISIK
        # =================================================
        fisik = data.get("fisik") or {}

        def val(v):
            return v if v not in ("", None) else None

        ada_fisik = any(
            v is not None and v != ""
            for v in [
                fisik.get("kesadaran_fisik_id"),
                fisik.get("gcs_e"),
                fisik.get("gcs_v"),
                fisik.get("gcs_m"),
                fisik.get("saturasi"),
                fisik.get("skala_nyeri"),
                fisik.get("imt"),
                fisik.get("td_sistolik"),
                fisik.get("td_diastolik"),
                fisik.get("nadi"),
                fisik.get("rr"),
                fisik.get("suhu"),
                fisik.get("bb"),
                fisik.get("tb"),
                fisik.get("catatan_fisik")
            ]
        )

        if ada_fisik:
            cur.execute("""
                UPDATE soap_fisik_trx
                SET kesadaran_fisik_id = %s,
                    gcs_e = %s,
                    gcs_v = %s,
                    gcs_m = %s,
                    saturasi = %s,
                    skala_nyeri = %s,
                    imt = %s,
                    td_sistolik = %s,
                    td_diastolik = %s,
                    nadi = %s,
                    rr = %s,
                    suhu = %s,
                    bb = %s,
                    tb = %s,
                    catatan_fisik = %s
                WHERE soap_id = %s
            """, (
                to_int(val(fisik.get("kesadaran_fisik_id"))),
                to_int(val(fisik.get("gcs_e"))),
                to_int(val(fisik.get("gcs_v"))),
                to_int(val(fisik.get("gcs_m"))),
                to_int(val(fisik.get("saturasi") or data.get("saturasi"))),
                to_int(val(fisik.get("skala_nyeri"))),
                to_float(val(fisik.get("imt") or data.get("imt"))),
                to_int(val(fisik.get("td_sistolik") or data.get("td_sistolik"))),
                to_int(val(fisik.get("td_diastolik") or data.get("td_diastolik"))),
                to_int(val(fisik.get("nadi") or data.get("nadi"))),
                to_int(val(fisik.get("rr") or data.get("rr"))),
                to_float(val(fisik.get("suhu") or data.get("suhu"))),
                to_float(val(fisik.get("bb") or data.get("bb"))),
                to_float(val(fisik.get("tb") or data.get("tb"))),
                fisik.get("catatan_fisik") or data.get("catatan_fisik"),
                soap_id
            ))

        # =================================================
        # EDUKASI
        # =================================================
        instruksi_edukasi = data.get("instruksi_edukasi")

        if instruksi_edukasi is not None:
            cur.execute("""
                SELECT soap_edukasi_id
                FROM soap_edukasi_trx
                WHERE soap_id = %s
            """, (soap_id,))

            row = cur.fetchone()

            if row:
                cur.execute("""
                    UPDATE soap_edukasi_trx
                    SET instruksi_edukasi = %s
                    WHERE soap_id = %s
                """, (instruksi_edukasi, soap_id))
            else:
                cur.execute("""
                    INSERT INTO soap_edukasi_trx
                        (soap_id, instruksi_edukasi)
                    VALUES (%s, %s)
                """, (soap_id, instruksi_edukasi))

        # =================================================
        # RESET DATA DIAGNOSA NON-STANDALONE DAN RESEP
        # =================================================
        cur.execute("""
            DELETE FROM soap_diagnosa_icd10_trx
            WHERE soap_id = %s
              AND COALESCE(is_standalone, FALSE) = FALSE
        """, (soap_id,))

        cur.execute("""
            DELETE FROM soap_diagnosa_icd9_trx
            WHERE soap_id = %s
              AND COALESCE(is_standalone, FALSE) = FALSE
        """, (soap_id,))

        cur.execute("""
            DELETE FROM eresep_detail
            WHERE eresep_id IN (
                SELECT eresep_id
                FROM eresep_trx
                WHERE soap_id = %s
                  AND COALESCE(is_standalone, FALSE) = FALSE
            )
        """, (soap_id,))

        # =================================================
        # INSERT DIAGNOSA ICD-10 (NON-STANDALONE)
        # =================================================
        for d in data.get("diagnosa10", []):
            cur.execute("""
                INSERT INTO soap_diagnosa_icd10_trx
                    (soap_id, kunjungan_id, diagnosa_x_id, diagnosa_utama, kelompok, is_standalone)
                VALUES (%s, %s, %s, %s, %s, FALSE)
            """, (
                soap_id,
                kunjungan_id_soap,
                d["id"],
                d["kelompok"] == "utama",
                d["kelompok"]
            ))

        # =================================================
        # INSERT DIAGNOSA ICD-9 (NON-STANDALONE)
        # =================================================
        for d in data.get("diagnosa9", []):
            cur.execute("""
                INSERT INTO soap_diagnosa_icd9_trx
                    (soap_id, kunjungan_id, diagnosa_ix_id, diagnosa_utama, kelompok, is_standalone)
                VALUES (%s, %s, %s, %s, %s, FALSE)
            """, (
                soap_id,
                kunjungan_id_soap,
                d["id"],
                d["kelompok"] == "utama",
                d["kelompok"]
            ))

        # =================================================
        # INSERT RESEP
        # Tetap mengikuti struktur existing
        # =================================================
        for r in data.get("resep", []):
            cur.execute("""
                INSERT INTO eresep_detail
                    (eresep_id, obat_id, qty_diminta, signa)
                SELECT eresep_id, %s, %s, %s
                FROM eresep_trx
                WHERE soap_id = %s
                  AND COALESCE(is_standalone, FALSE) = FALSE
            """, (
                r["id"],
                r["qty"],
                r["signa"],
                soap_id
            ))

        _unlink_orders_from_soap(cur, soap_id, kunjungan_id_soap, data.get("unlink_orders"))
        _link_orders_to_soap(cur, soap_id, kunjungan_id_soap, data.get("linked_orders"))
        _unlink_diagnosa_from_soap(cur, soap_id, kunjungan_id_soap, data.get("unlink_diagnosa"))
        _link_diagnosa_to_soap(cur, soap_id, kunjungan_id_soap, data.get("linked_diagnosa"))

        # =================================================
        # COMMIT
        # =================================================
        conn.commit()

        return jsonify({
            "success": True,
            "msg": "SOAP berhasil diupdate"
        })

    except Exception as e:
        if conn:
            conn.rollback()

        print("[ERROR UPDATE SOAP]:", e)

        return jsonify({
            "success": False,
            "msg": str(e)
        }), 400

    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()

@soap_api.route("/api/soap/lab/<int:soap_id>", methods=["GET"])
def soap_lab(soap_id):

    conn = get_db()
    cur = conn.cursor()

    # 1️⃣ Ambil semua order lab untuk SOAP ini (mendukung 1 atau banyak order standalone)
    cur.execute("""
        SELECT lab_order_id, lab_kunjungan_id, nomor_order_lab
        FROM lab_order_trx
        WHERE soap_id = %s
        ORDER BY lab_order_id ASC
    """, (soap_id,))
    orders = cur.fetchall()

    if not orders:
        cur.close()
        conn.close()
        return jsonify(None)

    nomor_list = [o[2] for o in orders if o[2]]
    nomor_order_lab = ", ".join(nomor_list) if nomor_list else orders[0][2]

    verified_kunjungan_ids = [o[1] for o in orders if o[1]]
    unverified_order_ids = [o[0] for o in orders if not o[1]]

    result_groups = []
    if verified_kunjungan_ids:
        cur.execute("""
            SELECT lab_hasil_id
            FROM lab_hasil_trx
            WHERE lab_kunjungan_id = ANY(%s)
        """, (verified_kunjungan_ids,))
        hasil_ids = [r[0] for r in cur.fetchall()]

        if hasil_ids:
            cur.execute("""
                SELECT
                    jp.nama_jenis,
                    p.lab_pemeriksaan_id,
                    p.nama_pemeriksaan,
                    pd.lab_pemeriksaan_detail_id,
                    pd.nama_detail,
                    d.nilai_hasil,
                    d.satuan_hasil,
                    d.nilai_normal_min,
                    d.nilai_normal_max,
                    d.flag
                FROM lab_hasil_detail d
                JOIN lab_pemeriksaan_detail_mst pd
                    ON pd.lab_pemeriksaan_detail_id = d.lab_pemeriksaan_detail_id
                JOIN lab_pemeriksaan_mst p
                    ON p.lab_pemeriksaan_id = pd.lab_pemeriksaan_id
                JOIN lab_jenis_pemeriksaan_mst jp
                    ON jp.lab_jenis_pemeriksaan_id = p.lab_jenis_pemeriksaan_id
                WHERE d.lab_hasil_id = ANY(%s)
                ORDER BY
                    jp.nama_jenis,
                    p.urutan_tampil,
                    pd.urutan_tampil
            """, (hasil_ids,))

            groups = {}
            for r in cur.fetchall():
                nama_jenis = r[0]
                pemeriksaan_id = r[1]
                nama_pemeriksaan = r[2]
                nama_detail = r[4]
                nilai = r[5]
                satuan = r[6]
                normal_min = r[7]
                normal_max = r[8]
                flag = r[9]

                nilai_normal = None
                if normal_min is not None and normal_max is not None:
                    nilai_normal = f"{normal_min} - {normal_max}"

                if nama_jenis not in groups:
                    groups[nama_jenis] = {}

                if pemeriksaan_id not in groups[nama_jenis]:
                    groups[nama_jenis][pemeriksaan_id] = {
                        "nama_pemeriksaan": nama_pemeriksaan,
                        "detail": []
                    }

                groups[nama_jenis][pemeriksaan_id]["detail"].append({
                    "nama_detail": nama_detail,
                    "nilai": nilai,
                    "satuan": satuan,
                    "nilai_normal": nilai_normal,
                    "flag": flag
                })

            for nama_jenis, pemeriksaan_map in groups.items():
                result_groups.append({
                    "nama_jenis": nama_jenis,
                    "pemeriksaan": list(pemeriksaan_map.values())
                })

    unverified_detail = []
    if unverified_order_ids:
        cur.execute("""
            SELECT
                lj.nama_jenis,
                lp.nama_pemeriksaan
            FROM lab_order_detail lod
            JOIN lab_pemeriksaan_mst lp
                ON lp.lab_pemeriksaan_id = lod.pemeriksaan_lab_id
            JOIN lab_jenis_pemeriksaan_mst lj
                ON lj.lab_jenis_pemeriksaan_id = lp.lab_jenis_pemeriksaan_id
            WHERE lod.lab_order_id = ANY(%s)
            ORDER BY lj.nama_jenis, lp.nama_pemeriksaan
        """, (unverified_order_ids,))
        unverified_detail = [
            {"kelompok": r[0], "nama": r[1]}
            for r in cur.fetchall()
        ]

    cur.close()
    conn.close()

    if len(orders) == 1 and verified_kunjungan_ids and not result_groups:
        return jsonify(None)

    all_verified = bool(verified_kunjungan_ids) and not unverified_order_ids
    return jsonify({
        "nomor_order_lab": nomor_order_lab,
        "lab_sudah_proses": all_verified,
        "groups": result_groups,
        "detail": unverified_detail,
    })
    

@soap_api.route("/api/soap/master/ppa", methods=["GET"])
def get_master_ppa():
    """Ambil daftar pegawai Dokter & Perawat aktif dari pegawai_mst untuk dropdown PPA."""
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT p.pegawai_id, p.nama_lengkap, COALESCE(pr.nama_profesi, '') AS nama_profesi
            FROM pegawai_mst p
            LEFT JOIN profesi_mst pr ON pr.profesi_id = p.profesi_id
            WHERE LOWER(COALESCE(p.status, '')) IN ('true', 'aktif', '1')
              AND (
                  pr.profesi_id IN (1, 2)
                  OR pr.nama_profesi ILIKE '%dokter%'
                  OR pr.nama_profesi ILIKE '%perawat%'
              )
            ORDER BY pr.profesi_id ASC, p.nama_lengkap ASC
        """)
        rows = cur.fetchall()
        return jsonify([
            {
                "pegawai_id": r[0],
                "nama_lengkap": r[1],
                "profesi": r[2]
            }
            for r in rows
        ])
    except Exception as e:
        print("[ERROR MASTER PPA]", e)
        return jsonify([])
    finally:
        cur.close()
        conn.close()


@soap_api.route("/api/soap/master/kesadaran-fisik", methods=["GET"])
def get_kesadaran_fisik():

    conn = get_db()
    cur = conn.cursor()

    try:
        cur.execute("""
            SELECT kesadaran_fisik_id, nama_kesadaran
            FROM kesadaran_fisik_mst
            ORDER BY kesadaran_fisik_id
        """)

        rows = cur.fetchall()

        result = [
            {
                "id": r[0],
                "nama": r[1]
            }
            for r in rows
        ]

        return jsonify(result)

    except Exception as e:
        print("[ERROR MASTER KESADARAN]", e)
        return jsonify([])

    finally:
        cur.close()
        conn.close()


@soap_api.route("/api/soap/check-edit/<int:soap_id>", methods=["GET"])
def check_edit_soap(soap_id):
    conn = get_db()
    cur = conn.cursor()

    try:
        ensure_standalone_order_schema(cur)
        ensure_standalone_diagnosa_schema(cur)

        # 🔥 CEK RESEP SUDAH PROSES (abaikan standalone order)
        cur.execute("""
            SELECT 1
            FROM eresep_trx
            WHERE soap_id = %s
              AND COALESCE(is_standalone, FALSE) = FALSE
              AND obat_penjualan_id IS NOT NULL
            LIMIT 1
        """, (soap_id,))

        if cur.fetchone():
            return jsonify({
                "blocked": True,
                "msg": "SOAP tidak dapat diedit karena resep sudah diverifikasi."
            })

        # 🔥 CEK LAB (abaikan standalone order)
        cur.execute("""
            SELECT 1
            FROM lab_order_trx
            WHERE soap_id = %s
              AND COALESCE(is_standalone, FALSE) = FALSE
              AND status_antrian NOT IN ('ANTRIAN')
            LIMIT 1
        """, (soap_id,))

        if cur.fetchone():
            return jsonify({
                "blocked": True,
                "msg": "SOAP tidak dapat diedit karena LAB sudah diproses."
            })

        return jsonify({
            "blocked": False
        })

    except Exception as e:
        print("ERROR CHECK EDIT:", e)
        return jsonify({
            "blocked": True,
            "msg": "Gagal validasi edit"
        }), 500

    finally:
        cur.close()
        conn.close()



# ==========================================
# GET DAFTAR TINDAKAN RADIOLOGI + TARIF
# ==========================================
@soap_api.route("/api/soap/radiologi", methods=["GET"])
def get_daftar_radiologi():

    if "users_id" not in session:
        return jsonify({
            "success": False,
            "msg": "Unauthorized"
        }), 401

    conn = get_db()
    cur = conn.cursor()

    try:
        keyword = request.args.get("q", "").strip()

        cur.execute("""
            SELECT
                rm.radiologi_modalitas_id,
                rm.radiologi_modalitas_kode,
                rm.radiologi_modalitas_nama,

                rt.radiologi_tindakan_id,
                rt.tindakan_id,
                rt.radiologi_tindakan_nama,
                rt.radiologi_tindakan_dicom_modality,
                rt.radiologi_tindakan_template_hasil,
                rt.radiologi_tindakan_template_kesimpulan,

                tt.tarif_tindakan_id,
                tt.tarif_total,

                kt.komponen_tarif_id,
                kt.nama_komponen,
                tk.jumlah

            FROM radiologi_tindakan_mst rt

            JOIN radiologi_modalitas_mst rm
                ON rm.radiologi_modalitas_id =
                   rt.radiologi_modalitas_id

            JOIN tarif_tindakan_mst tt
                ON tt.tindakan_id = rt.tindakan_id

            LEFT JOIN tarif_tindakan_komponen tk
                ON tk.tarif_tindakan_id =
                   tt.tarif_tindakan_id

            LEFT JOIN komponen_tarif_mst kt
                ON kt.komponen_tarif_id =
                   tk.komponen_tarif_id

            WHERE rt.radiologi_tindakan_status = TRUE
              AND rm.radiologi_modalitas_status = TRUE
              AND tt.status = TRUE
              AND tt.kelas_pelayanan_id = 7
              AND tt.cara_bayar_id = 1

              AND (
                    %s = ''
                    OR rt.radiologi_tindakan_nama ILIKE %s
                    OR rm.radiologi_modalitas_nama ILIKE %s
              )

            ORDER BY
                rm.radiologi_modalitas_id,
                rt.radiologi_tindakan_nama,
                kt.komponen_tarif_id

        """, (
            keyword,
            f"%{keyword}%",
            f"%{keyword}%"
        ))

        rows = cur.fetchall()

        # ==================================
        # GROUP MODALITAS DAN TINDAKAN
        # ==================================

        modalitas_map = {}

        for r in rows:

            modalitas_id = r[0]
            tindakan_id = r[3]

            if modalitas_id not in modalitas_map:
                modalitas_map[modalitas_id] = {
                    "radiologi_modalitas_id": modalitas_id,
                    "radiologi_modalitas_kode": r[1],
                    "radiologi_modalitas_nama": r[2],
                    "tindakan": [],
                    "_tindakan_map": {}
                }

            tindakan_map = modalitas_map[modalitas_id]["_tindakan_map"]

            if tindakan_id not in tindakan_map:

                tindakan_map[tindakan_id] = {
                    "radiologi_tindakan_id": r[3],
                    "tindakan_id": r[4],
                    "radiologi_tindakan_nama": r[5],
                    "radiologi_tindakan_dicom_modality": r[6],

                    "template_hasil": r[7],
                    "template_kesimpulan": r[8],

                    "tarif_tindakan_id": r[9],
                    "tarif_total": float(r[10]),

                    "komponen": []
                }

                modalitas_map[modalitas_id]["tindakan"].append(
                    tindakan_map[tindakan_id]
                )

            # DETAIL KOMPONEN TARIF
            if r[11] is not None:

                tindakan_map[tindakan_id]["komponen"].append({
                    "komponen_tarif_id": r[11],
                    "nama_komponen": r[12],
                    "jumlah": float(r[13])
                })

        # Hapus map internal sebelum response
        result = []

        for modalitas in modalitas_map.values():
            modalitas.pop("_tindakan_map")
            result.append(modalitas)

        return jsonify({
            "success": True,
            "data": result
        })

    except Exception as e:

        print("[ERROR GET RADIOLOGI SOAP]:", e)

        return jsonify({
            "success": False,
            "msg": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()



@soap_api.route("/api/soap/radiologi/<int:soap_id>", methods=["GET"])
def soap_radiologi(soap_id):

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # ======================================================
        # 1. AMBIL HEADER ORDER RADIOLOGI (1 atau banyak)
        # ======================================================
        cur.execute("""
            SELECT
                radiologi_order_id,
                nomor_order_radiologi,
                status_antrian,
                no_antrian,
                tanggal_order,
                keterangan,
                ruangan_asal_id,
                ruangan_tujuan_id
            FROM radiologi_order_trx
            WHERE soap_id = %s
            ORDER BY radiologi_order_id ASC
        """, (soap_id,))

        orders = cur.fetchall()

        if not orders:
            return jsonify(None)

        order = orders[-1]
        (
            radiologi_order_id,
            nomor_order_radiologi,
            status_antrian,
            no_antrian,
            tanggal_order,
            keterangan,
            ruangan_asal_id,
            ruangan_tujuan_id
        ) = order
        radiologi_order_ids = [o[0] for o in orders]
        nomor_list_rad = [o[1] for o in orders if o[1]]
        if nomor_list_rad:
            nomor_order_radiologi = ", ".join(nomor_list_rad)

        # ======================================================
        # 2. AMBIL DETAIL ORDER + KOMPONEN TARIF
        # ======================================================
        cur.execute("""
            SELECT
                rod.radiologi_order_detail_id,
                rod.radiologi_tindakan_id,
                rod.tindakan_id,
                rod.tarif_tindakan_id,
                rod.qty,
                rod.harga,
                rod.subtotal,
                rod.catatan,

                rt.radiologi_tindakan_nama,
                rt.radiologi_tindakan_dicom_modality,

                rm.radiologi_modalitas_id,
                rm.radiologi_modalitas_nama,

                rdk.radiologi_order_detail_komponen_id,
                rdk.komponen_tarif_id,
                kt.nama_komponen,
                rdk.harga_satuan,
                rdk.subtotal

            FROM radiologi_order_detail rod

            LEFT JOIN radiologi_tindakan_mst rt
                ON rt.radiologi_tindakan_id =
                   rod.radiologi_tindakan_id

            LEFT JOIN radiologi_modalitas_mst rm
                ON rm.radiologi_modalitas_id =
                   rt.radiologi_modalitas_id

            LEFT JOIN radiologi_order_detail_komponen rdk
                ON rdk.radiologi_order_detail_id =
                   rod.radiologi_order_detail_id

            LEFT JOIN komponen_tarif_mst kt
                ON kt.komponen_tarif_id =
                   rdk.komponen_tarif_id

            WHERE rod.radiologi_order_id = ANY(%s)

            ORDER BY
                rod.radiologi_order_detail_id,
                rdk.radiologi_order_detail_komponen_id
        """, (radiologi_order_ids,))

        rows = cur.fetchall()

        # ======================================================
        # 3. BUILD DATA DETAIL + KOMPONEN
        # ======================================================
        detail_map = {}

        for r in rows:

            detail_id = r[0]

            if detail_id not in detail_map:

                detail_map[detail_id] = {
                    "radiologi_order_detail_id": detail_id,

                    "radiologi_tindakan_id": r[1],
                    "tindakan_id": r[2],
                    "tarif_tindakan_id": r[3],

                    "qty": r[4] or 1,
                    "harga": float(r[5] or 0),
                    "subtotal": float(r[6] or 0),

                    "catatan": r[7],

                    "nama": r[8],
                    "dicom_modality": r[9],

                    "radiologi_modalitas_id": r[10],
                    "radiologi_modalitas_nama": r[11],

                    "komponen": [],
                    "hasil_pemeriksaan": []
                }

            # DETAIL KOMPONEN TARIF
            komponen_id = r[13]

            if komponen_id is not None:

                detail_map[detail_id]["komponen"].append({
                    "radiologi_order_detail_komponen_id": r[12],
                    "komponen_tarif_id": komponen_id,
                    "nama_komponen": r[14],
                    "harga_satuan": float(r[15] or 0),
                    "subtotal": float(r[16] or 0)
                })

        # ======================================================
        # 4. AMBIL HASIL VERIFIKASI RADIOLOGI + FOTO
        # Mengikuti relasi tabel pada verifikasi_radiologi.py
        # ======================================================
        cur.execute("""
            SELECT
                rkt.radiologi_kunjungan_id,
                rht.radiologi_hasil_id,
                rht.tanggal_hasil,

                rkd.radiologi_kunjungan_detail_id,
                rkd.radiologi_order_detail_id,

                rhd.radiologi_hasil_detail_id,
                rhd.tindakan_id,
                rhd.hasil,
                rhd.kesimpulan,
                rhd.keterangan,

                rhf.radiologi_hasil_foto_id,
                rhf.nama_file,
                rhf.foto_url,
                rhf.keterangan,
                rhf.urutan

            FROM radiologi_order_trx ro

            JOIN radiologi_kunjungan_trx rkt
                ON rkt.radiologi_order_id =
                   ro.radiologi_order_id

            JOIN radiologi_hasil_trx rht
                ON rht.radiologi_kunjungan_id =
                   rkt.radiologi_kunjungan_id

            JOIN radiologi_hasil_detail rhd
                ON rhd.radiologi_hasil_id =
                   rht.radiologi_hasil_id

            JOIN radiologi_kunjungan_detail rkd
                ON rkd.radiologi_kunjungan_detail_id =
                   rhd.radiologi_kunjungan_detail_id

            LEFT JOIN radiologi_order_detail rod
                ON rod.radiologi_order_detail_id =
                   rkd.radiologi_order_detail_id

            LEFT JOIN radiologi_hasil_foto rhf
                ON rhf.radiologi_hasil_detail_id =
                   rhd.radiologi_hasil_detail_id

            WHERE ro.radiologi_order_id = ANY(%s)

            ORDER BY
                rhd.radiologi_hasil_detail_id,
                rhf.urutan ASC,
                rhf.radiologi_hasil_foto_id ASC
        """, (radiologi_order_ids,))

        hasil_rows = cur.fetchall()

        hasil_map = {}

        radiologi_kunjungan_id = None
        radiologi_hasil_id = None
        tanggal_hasil = None

        for r in hasil_rows:

            radiologi_kunjungan_id = r[0]
            radiologi_hasil_id = r[1]
            tanggal_hasil = r[2]

            kunjungan_detail_id = r[3]
            order_detail_id = r[4]

            hasil_detail_id = r[5]
            tindakan_id = r[6]

            # ==================================================
            # CARI DETAIL ORDER YANG SESUAI
            # Utamakan radiologi_order_detail_id.
            # Jika kosong, gunakan tindakan_id.
            # ==================================================
            target_detail = None

            if order_detail_id in detail_map:
                target_detail = detail_map[order_detail_id]

            else:
                for item in detail_map.values():

                    if item["tindakan_id"] == tindakan_id:
                        target_detail = item
                        break

            if target_detail is None:
                continue

            # ==================================================
            # BUILD HASIL PEMERIKSAAN
            # ==================================================
            if hasil_detail_id not in hasil_map:

                hasil_map[hasil_detail_id] = {
                    "radiologi_hasil_detail_id": hasil_detail_id,
                    "radiologi_kunjungan_detail_id": kunjungan_detail_id,
                    "tindakan_id": tindakan_id,

                    "hasil": r[7] or "",
                    "kesimpulan": r[8] or "",
                    "keterangan": r[9] or "",

                    "foto": []
                }

                target_detail["hasil_pemeriksaan"].append(
                    hasil_map[hasil_detail_id]
                )

            # ==================================================
            # BUILD FOTO HASIL
            # ==================================================
            foto_id = r[10]

            if foto_id is not None:

                hasil_map[hasil_detail_id]["foto"].append({
                    "radiologi_hasil_foto_id": foto_id,
                    "nama_file": r[11],
                    "foto_url": r[12],
                    "keterangan": r[13] or "",
                    "urutan": r[14]
                })

        # ======================================================
        # 5. FORMAT RESPONSE
        # ======================================================
        detail = list(detail_map.values())

        status = (status_antrian or "").upper()

        sudah_proses = (
            status not in ("", "ANTRIAN")
        )

        return jsonify({
            "success": True,

            "radiologi_order_id": radiologi_order_id,
            "nomor_order_radiologi": nomor_order_radiologi,

            "status_antrian": status_antrian,
            "no_antrian": no_antrian,

            "tanggal_order": (
                tanggal_order.isoformat()
                if tanggal_order else None
            ),

            "keterangan": keterangan,

            "ruangan_asal_id": ruangan_asal_id,
            "ruangan_tujuan_id": ruangan_tujuan_id,

            "radiologi_sudah_proses": sudah_proses,

            "radiologi_kunjungan_id": radiologi_kunjungan_id,
            "radiologi_hasil_id": radiologi_hasil_id,

            "tanggal_hasil": (
                tanggal_hasil.isoformat()
                if tanggal_hasil else None
            ),

            "detail": detail
        })

    except Exception as e:

        if conn:
            conn.rollback()

        print("[ERROR SOAP RADIOLOGI]:", e)

        return jsonify({
            "success": False,
            "msg": "Gagal mengambil data order Radiologi"
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()


# ==============================================================
# VERIFIKASI DOKTER & PERAWAT PADA SOAP
# ==============================================================
@soap_api.route("/api/soap/verifikasi/<int:soap_id>", methods=["POST"])
def verifikasi_soap(soap_id):
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Sesi login telah berakhir"}), 401

    data = request.get_json() or {}
    jenis = str(data.get("jenis", "")).strip().lower()
    if jenis not in ("dokter", "perawat"):
        return jsonify({"success": False, "msg": "Jenis verifikasi tidak valid"}), 400

    status = bool(data.get("status", True))
    user_id = session.get("users_id")

    col_flag = f"verifikasi_{jenis}"
    col_by = f"verifikasi_{jenis}_by"
    col_nama = f"verifikasi_{jenis}_nama"
    col_at = f"verifikasi_{jenis}_at"

    conn = None
    cur = None
    try:
        conn = get_db()
        cur = conn.cursor()

        if status:
            if jenis == "dokter":
                verifier_id, verifier_name = _resolve_dokter_verifikator(
                    cur,
                    dokter_id=data.get("dokter_id"),
                    soap_id=soap_id
                )
                if not verifier_name:
                    verifier_name = session.get("display_name") or session.get("username") or "Dokter"
                if not verifier_id:
                    verifier_id = user_id
            else:
                verifier_id, verifier_name = _resolve_perawat_verifikator(cur, user_id)

            cur.execute(f"""
                UPDATE soap_trx
                SET {col_flag} = TRUE,
                    {col_by} = %s,
                    {col_nama} = %s,
                    {col_at} = NOW()::timestamp(0)
                WHERE soap_id = %s
                RETURNING {col_flag}, {col_nama}, {col_at}
            """, (verifier_id, verifier_name, soap_id))
        else:
            cur.execute(f"""
                UPDATE soap_trx
                SET {col_flag} = FALSE,
                    {col_by} = NULL,
                    {col_nama} = NULL,
                    {col_at} = NULL
                WHERE soap_id = %s
                RETURNING {col_flag}, {col_nama}, {col_at}
            """, (soap_id,))

        row = cur.fetchone()
        if not row:
            conn.rollback()
            return jsonify({"success": False, "msg": "Data SOAP tidak ditemukan"}), 404

        conn.commit()
        return jsonify({
            "success": True,
            "soap_id": soap_id,
            "jenis": jenis,
            "status": bool(row[0]),
            "nama": row[1] or "",
            "waktu": row[2].strftime("%Y-%m-%d %H:%M:%S") if row[2] else None
        })

    except Exception as e:
        if conn:
            conn.rollback()
        print("[ERROR VERIFIKASI SOAP]:", e)
        return jsonify({"success": False, "msg": "Gagal memproses verifikasi SOAP"}), 500
    finally:
        if cur:
            cur.close()
        if conn:
            conn.close()



# =========================================================
# SIMPAN RENCANA OPERASI BEDAH CENTRAL
# API TERPISAH DARI save_soap()
# =========================================================
@soap_api.route("/api/soap/save_bedah_central", methods=["POST"])
def save_soap_bedah_central():

    data = request.get_json(silent=True) or {}
    user_id = session.get("users_id")

    if not user_id:
        return jsonify({
            "success": False,
            "msg": "Sesi habis / users_id tidak ditemukan"
        }), 401

    conn = None
    cur = None

    try:
        # =====================================================
        # 1. VALIDASI INPUT
        # =====================================================

        kunjungan_id = to_int(data.get("kunjungan_id"))
        kunjungan_inap_id = to_int(data.get("kunjungan_inap_id"))

        tanggal_rencana_str = data.get("tanggal_rencana_operasi")
        detail_operasi = data.get("detail") or []

        if not kunjungan_id:
            raise Exception("Kunjungan pasien tidak ditemukan")

        if not tanggal_rencana_str:
            raise Exception("Tanggal dan jam rencana operasi wajib diisi")

        if not isinstance(detail_operasi, list) or not detail_operasi:
            raise Exception("Pilih minimal satu tindakan operasi")

        try:
            tanggal_rencana = datetime.fromisoformat(
                tanggal_rencana_str.replace("Z", "+00:00")
            )

            # Simpan waktu lokal Indonesia (WIB)
            if tanggal_rencana.tzinfo is not None:
                tanggal_rencana = tanggal_rencana.astimezone(
                    timezone(timedelta(hours=7))
                ).replace(tzinfo=None)

        except (ValueError, AttributeError):
            raise Exception("Format tanggal rencana operasi tidak valid")

        # Validasi detail tindakan
        for i, op in enumerate(detail_operasi):

            if not to_int(op.get("tindakan_id")):
                raise Exception(
                    f"Tindakan operasi baris {i + 1} tidak valid"
                )

            if not to_int(op.get("tarif_tindakan_id")):
                raise Exception(
                    f"Tarif operasi baris {i + 1} tidak valid"
                )

            qty = to_float(op.get("qty") or 1)

            if qty is None or qty <= 0:
                raise Exception(
                    f"Qty operasi baris {i + 1} tidak valid"
                )

        # =====================================================
        # 2. KONEKSI DATABASE
        # =====================================================

        conn = get_db()
        cur = conn.cursor()

        # =====================================================
        # 3. AMBIL DATA KUNJUNGAN
        # =====================================================

        cur.execute("""
            SELECT
                dokter_id,
                ruangan_id,
                pasien_id,
                cara_bayar_id,
                instalasi_id
            FROM kunjungan_trx
            WHERE kunjungan_id = %s
            LIMIT 1
        """, (kunjungan_id,))

        kunjungan = cur.fetchone()

        if not kunjungan:
            raise Exception("Data kunjungan pasien tidak ditemukan")

        (
            dokter_id,
            ruangan_id,
            pasien_id,
            cara_bayar_id,
            instalasi_id
        ) = kunjungan

        if not dokter_id:
            raise Exception("Dokter kunjungan tidak ditemukan")

        if not pasien_id:
            raise Exception("Pasien kunjungan tidak ditemukan")

        if not cara_bayar_id:
            raise Exception("Cara bayar kunjungan tidak ditemukan")

        if not instalasi_id:
            raise Exception("Instalasi kunjungan tidak ditemukan")

        # =====================================================
        # 4. VALIDASI RAWAT INAP
        # =====================================================

        if kunjungan_inap_id:

            cur.execute("""
                SELECT ruangan_id
                FROM kunjungan_inap_trx
                WHERE kunjungan_inap_id = %s
                  AND kunjungan_id = %s
                LIMIT 1
            """, (
                kunjungan_inap_id,
                kunjungan_id
            ))

            inap = cur.fetchone()

            if not inap:
                raise Exception(
                    "Data kunjungan rawat inap tidak ditemukan"
                )

            # Ruangan mengikuti ruangan rawat inap
            ruangan_id = inap[0]

        if not ruangan_id:
            raise Exception("Ruangan kunjungan tidak ditemukan")

        # =====================================================
        # 5. INSERT HEADER SOAP
        # =====================================================
        # SOAP dibuat khusus untuk transaksi Bedah Central.
        # Tidak mengambil SOAP dari endpoint soap_list.
        # =====================================================

        tanggal_soap = datetime.now()

        cur.execute("""
            INSERT INTO soap_trx (
                kunjungan_id,
                kunjungan_inap_id,
                dokter_id,
                users_id,
                tanggal_soap,
                ruangan_id
            )
            VALUES (%s, %s, %s, %s, %s, %s)
            RETURNING soap_id
        """, (
            kunjungan_id,
            kunjungan_inap_id,
            dokter_id,
            user_id,
            tanggal_soap,
            ruangan_id
        ))

        soap_id = cur.fetchone()[0]

        # =====================================================
        # 6. GENERATE ID RENCANA OPERASI
        # =====================================================

        cur.execute("""
            SELECT pg_advisory_xact_lock(781245)
        """)

        cur.execute("""
            SELECT COALESCE(MAX(ok_rencana_operasi_id), 0) + 1
            FROM ok_rencana_operasi_trx
        """)

        ok_rencana_operasi_id = cur.fetchone()[0]

        # =====================================================
        # 7. INSERT HEADER RENCANA OPERASI
        # =====================================================

        cur.execute("""
            INSERT INTO ok_rencana_operasi_trx (
                ok_rencana_operasi_id,
                ok_nomor_rencana,
                soap_id,
                tanggal_order,
                tanggal_rencana_operasi,
                kunjungan_id,
                kunjungan_inap_id,
                pasien_id,
                dokter_id,
                users_id,
                ruangan_id,
                cara_bayar_id,
                instalasi_id,
                status,
                created_at
            )
            VALUES (
                %s,
                NULL,
                %s,
                NOW(),
                %s,
                %s,
                %s,
                %s,
                %s,
                %s,
                %s,
                %s,
                %s,
                'RENCANA',
                NOW()
            )
            RETURNING ok_nomor_rencana
        """, (
            ok_rencana_operasi_id,
            soap_id,
            tanggal_rencana,
            kunjungan_id,
            kunjungan_inap_id,
            pasien_id,
            dokter_id,
            user_id,
            ruangan_id,
            cara_bayar_id,
            instalasi_id
        ))

        ok_nomor_rencana = cur.fetchone()[0]

        # =====================================================
        # 8. INSERT DETAIL OPERASI
        # =====================================================

        total_operasi = 0

        for op in detail_operasi:

            tindakan_id = to_int(op.get("tindakan_id"))
            tarif_tindakan_id = to_int(
                op.get("tarif_tindakan_id")
            )
            qty = to_float(op.get("qty") or 1)

            # ---------------------------------------------
            # Ambil tarif tindakan aktif
            # ---------------------------------------------

            cur.execute("""
                SELECT tarif_total
                FROM tarif_tindakan_mst
                WHERE tarif_tindakan_id = %s
                  AND tindakan_id = %s
                  AND status = TRUE
                LIMIT 1
            """, (
                tarif_tindakan_id,
                tindakan_id
            ))

            tarif_row = cur.fetchone()

            if not tarif_row:
                raise Exception(
                    "Tarif tindakan tidak ditemukan atau tidak aktif "
                    f"(tindakan_id={tindakan_id})"
                )

            harga = float(tarif_row[0] or 0)
            subtotal = harga * qty

            total_operasi += subtotal

            # ---------------------------------------------
            # Insert detail tindakan
            # ---------------------------------------------

            cur.execute("""
                INSERT INTO ok_rencana_operasi_detail_trx (
                    ok_rencana_operasi_id,
                    tindakan_id,
                    tarif_tindakan_id,
                    qty,
                    harga_satuan,
                    subtotal,
                    keterangan,
                    status,
                    created_at
                )
                VALUES (
                    %s, %s, %s, %s, %s, %s, %s, TRUE, NOW()
                )
                RETURNING ok_rencana_operasi_detail_id
            """, (
                ok_rencana_operasi_id,
                tindakan_id,
                tarif_tindakan_id,
                qty,
                harga,
                subtotal,
                op.get("keterangan") or ""
            ))

            detail_id = cur.fetchone()[0]

            # =================================================
            # 9. AMBIL KOMPONEN TARIF
            # =================================================

            cur.execute("""
                SELECT
                    t.komponen_tarif_id,
                    k.nama_komponen,
                    t.jumlah
                FROM tarif_tindakan_komponen t
                LEFT JOIN komponen_tarif_mst k
                    ON k.komponen_tarif_id = t.komponen_tarif_id
                WHERE t.tarif_tindakan_id = %s
                ORDER BY t.komponen_tarif_id
            """, (tarif_tindakan_id,))

            komponen_rows = cur.fetchall()

            # =================================================
            # 10. INSERT SNAPSHOT KOMPONEN TARIF
            # =================================================

            for komponen_id, nama_komponen, jumlah in komponen_rows:

                harga_komponen = float(jumlah or 0)
                subtotal_komponen = harga_komponen * qty

                cur.execute("""
                    INSERT INTO ok_rencana_operasi_detail_komponen (
                        ok_rencana_operasi_detail_id,
                        tarif_komponen_id,
                        nama_komponen,
                        harga_satuan,
                        qty,
                        subtotal,
                        created_at
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, NOW())
                """, (
                    detail_id,
                    komponen_id,
                    nama_komponen or "",
                    harga_komponen,
                    qty,
                    subtotal_komponen
                ))

        # =====================================================
        # 11. COMMIT TRANSAKSI
        # =====================================================
        # SOAP dan seluruh data rencana operasi tersimpan
        # bersama-sama. Jika terjadi error, semuanya rollback.
        # =====================================================

        conn.commit()

        return jsonify({
            "success": True,
            "msg": "Rencana operasi Bedah Central berhasil disimpan",

            "soap_id": soap_id,

            "ok_rencana_operasi_id": ok_rencana_operasi_id,
            "ok_nomor_rencana": ok_nomor_rencana,

            "kunjungan_id": kunjungan_id,
            "kunjungan_inap_id": kunjungan_inap_id,

            "tanggal_order": datetime.now().strftime(
                "%Y-%m-%d %H:%M:%S"
            ),

            "tanggal_rencana_operasi": tanggal_rencana.strftime(
                "%Y-%m-%d %H:%M:%S"
            ),

            "status": "RENCANA",
            "total_operasi": total_operasi

        }), 200

    except Exception as e:

        if conn:
            conn.rollback()

        print("[ERROR SAVE BEDAH CENTRAL]:", e)

        return jsonify({
            "success": False,
            "msg": str(e)
        }), 400

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()


# ============================================================
# GET RIWAYAT ORDER BEDAH CENTRAL BERDASARKAN KUNJUNGAN
# ============================================================

@soap_api.route(
    "/api/soap/bedah-central/list/<int:kunjungan_id>",
    methods=["GET"]
)
def get_riwayat_bedah_central(kunjungan_id):
    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # =====================================================
        # 1. AMBIL HEADER ORDER + DATA PASIEN, RUANGAN, DOKTER,
        #    KELAS PELAYANAN DAN KASUS PENYAKIT
        # =====================================================

        cur.execute("""
            SELECT
                o.ok_rencana_operasi_id,
                o.ok_nomor_rencana,
                o.soap_id,
                o.tanggal_order,
                o.tanggal_rencana_operasi,
                o.status,

                -- IDENTITAS PASIEN
                o.pasien_id,
                p.no_rm,
                p.nama_lengkap,

                -- RUANGAN
                o.ruangan_id,
                r.ruangan_nama,

                -- DOKTER OPERATOR
                o.dokter_id,
                TRIM(
                    CONCAT_WS(
                        ' ',
                        NULLIF(TRIM(d.gelar_depan), ''),
                        NULLIF(TRIM(d.nama_dokter), ''),
                        NULLIF(TRIM(d.gelar_belakang), '')
                    )
                ) AS nama_dokter,

                -- KELAS PELAYANAN
                CASE
                    WHEN o.kunjungan_inap_id IS NOT NULL
                        THEN ki.kelas_pelayanan_id
                    ELSE kd.kelas_pelayanan_id
                END AS kelas_pelayanan_id,

                kpm.kelas_pelayanan_nama,

                -- KASUS PENYAKIT
                CASE
                    WHEN o.kunjungan_inap_id IS NOT NULL
                        THEN ki.kasuspenyakit_id
                    ELSE kt.kasuspenyakit_id
                END AS kasuspenyakit_id,

                kp.kasuspenyakit_nama

            FROM ok_rencana_operasi_trx o

            -- PASIEN
            LEFT JOIN pasien_mst p
                ON p.pasien_id = o.pasien_id

            -- RUANGAN
            LEFT JOIN ruangan_mst r
                ON r.ruangan_id = o.ruangan_id

            -- DOKTER
            LEFT JOIN dokter_mst d
                ON d.dokter_id = o.dokter_id

            -- KUNJUNGAN RAWAT JALAN
            LEFT JOIN kunjungan_trx kt
                ON kt.kunjungan_id = o.kunjungan_id

            -- KUNJUNGAN RAWAT INAP
            LEFT JOIN kunjungan_inap_trx ki
                ON ki.kunjungan_inap_id = o.kunjungan_inap_id

            -- KELAS RAWAT JALAN
            LEFT JOIN LATERAL (
                SELECT
                    x.kelas_pelayanan_id
                FROM kunjungan_detail x
                WHERE x.kunjungan_id = o.kunjungan_id
                  AND x.kelas_pelayanan_id IS NOT NULL
                ORDER BY
                    x.tanggal_tindakan DESC NULLS LAST,
                    x.kunjungan_detail_id DESC
                LIMIT 1
            ) kd ON o.kunjungan_inap_id IS NULL

            -- MASTER KELAS PELAYANAN
            LEFT JOIN kelas_pelayanan_mst kpm
                ON kpm.kelas_pelayanan_id = CASE
                    WHEN o.kunjungan_inap_id IS NOT NULL
                        THEN ki.kelas_pelayanan_id
                    ELSE kd.kelas_pelayanan_id
                END

            -- MASTER KASUS PENYAKIT
            LEFT JOIN kasuspenyakit_mst kp
                ON kp.kasuspenyakit_id = CASE
                    WHEN o.kunjungan_inap_id IS NOT NULL
                        THEN ki.kasuspenyakit_id
                    ELSE kt.kasuspenyakit_id
                END

            WHERE o.kunjungan_id = %s

            ORDER BY
                o.tanggal_order DESC,
                o.ok_rencana_operasi_id DESC

        """, (kunjungan_id,))

        headers = cur.fetchall()
        hasil = []

        # =====================================================
        # 2. LOOP HEADER ORDER
        # =====================================================

        for row in headers:

            (
                order_id,
                nomor_rencana,
                soap_id,
                tanggal_order,
                tanggal_rencana,
                status,

                pasien_id,
                no_rm,
                nama_lengkap,

                ruangan_id,
                ruangan_nama,

                dokter_id,
                dokter_nama,

                kelas_pelayanan_id,
                kelas_pelayanan_nama,

                kasuspenyakit_id,
                kasuspenyakit_nama

            ) = row

            # =================================================
            # 3. AMBIL DETAIL TINDAKAN ORDER
            # =================================================

            cur.execute("""
                SELECT
                    ok_rencana_operasi_detail_id,
                    tindakan_id,
                    tarif_tindakan_id,
                    qty,
                    harga_satuan,
                    subtotal,
                    keterangan,
                    status

                FROM ok_rencana_operasi_detail_trx

                WHERE ok_rencana_operasi_id = %s

                ORDER BY ok_rencana_operasi_detail_id

            """, (order_id,))

            detail_rows = cur.fetchall()

            detail = []
            total_operasi = 0

            # =================================================
            # 4. LOOP DETAIL TINDAKAN
            # =================================================

            for d in detail_rows:

                (
                    detail_id,
                    tindakan_id,
                    tarif_tindakan_id,
                    qty,
                    harga,
                    subtotal,
                    keterangan,
                    status_detail

                ) = d

                subtotal = float(subtotal or 0)
                qty = float(qty or 0)
                harga = float(harga or 0)

                total_operasi += subtotal

                # =============================================
                # 5. AMBIL KOMPONEN TARIF SNAPSHOT
                # =============================================

                cur.execute("""
                    SELECT
                        d.tarif_komponen_id,
                        d.nama_komponen,
                        d.harga_satuan,
                        d.qty,
                        d.subtotal,
                        COALESCE(k.is_jasa_dokter, FALSE)
                            AS is_jasa_dokter

                    FROM ok_rencana_operasi_detail_komponen d

                    LEFT JOIN komponen_tarif_mst k
                        ON k.komponen_tarif_id =
                           d.tarif_komponen_id

                    WHERE d.ok_rencana_operasi_detail_id = %s

                    ORDER BY d.tarif_komponen_id

                """, (detail_id,))

                komponen_rows = cur.fetchall()

                komponen = []

                for komp in komponen_rows:

                    (
                        komponen_id,
                        nama_komponen,
                        harga_komponen,
                        qty_komponen,
                        subtotal_komponen,
                        is_jasa_dokter

                    ) = komp

                    komponen.append({

                        "komponen_id": komponen_id,
                        "nama": nama_komponen,

                        "harga_satuan": float(
                            harga_komponen or 0
                        ),

                        "qty": float(
                            qty_komponen or 0
                        ),

                        "jumlah": float(
                            subtotal_komponen or 0
                        ),

                        "is_jasa_dokter": bool(
                            is_jasa_dokter
                        )

                    })

                # =============================================
                # 6. MASUKKAN DETAIL + KOMPONEN
                # =============================================

                detail.append({

                    "ok_rencana_operasi_detail_id": detail_id,
                    "tindakan_id": tindakan_id,
                    "tarif_tindakan_id": tarif_tindakan_id,

                    "nama_operasi": (
                        keterangan or
                        f"Tindakan ID {tindakan_id}"
                    ),

                    "qty": qty,
                    "harga_satuan": harga,
                    "subtotal": subtotal,
                    "status": status_detail,

                    "komponen": komponen

                })

            # =================================================
            # 7. GABUNGKAN HEADER DAN DETAIL
            # =================================================

            hasil.append({

                "ok_rencana_operasi_id": order_id,
                "ok_nomor_rencana": nomor_rencana,
                "soap_id": soap_id,

                "tanggal_order": (
                    tanggal_order.strftime(
                        "%Y-%m-%d %H:%M:%S"
                    )
                    if tanggal_order else None
                ),

                "tanggal_rencana_operasi": (
                    tanggal_rencana.strftime(
                        "%Y-%m-%d %H:%M:%S"
                    )
                    if tanggal_rencana else None
                ),

                # IDENTITAS PASIEN
                "pasien_id": pasien_id,
                "no_rm": no_rm,
                "nama_lengkap": nama_lengkap,

                # RUANGAN
                "ruangan_id": ruangan_id,
                "ruangan_nama": ruangan_nama,

                # DOKTER
                "dokter_id": dokter_id,
                "dokter_nama": dokter_nama,

                # KELAS PELAYANAN
                "kelas_pelayanan_id": kelas_pelayanan_id,
                "kelas_pelayanan_nama": kelas_pelayanan_nama,

                # KASUS PENYAKIT
                "kasuspenyakit_id": kasuspenyakit_id,
                "kasuspenyakit_nama": kasuspenyakit_nama,

                "status": status,
                "total_operasi": total_operasi,

                # DETAIL TINDAKAN
                "detail": detail

            })

        # =====================================================
        # 8. RESPONSE
        # =====================================================

        return jsonify({

            "success": True,
            "data": hasil

        }), 200

    except Exception as e:

        print(
            "[ERROR GET RIWAYAT BEDAH CENTRAL]:",
            e
        )

        return jsonify({

            "success": False,
            "msg": str(e)

        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()



@soap_api.route(
    "/api/soap/bedah-central/serah-terima/list/<int:kunjungan_id>",
    methods=["GET"]
)
def get_list_serah_terima_bedah_central(kunjungan_id):

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # =====================================================
        # 1. AMBIL HEADER ORDER YANG SUDAH DIVERIFIKASI
        # =====================================================

        cur.execute("""
            SELECT
                o.ok_rencana_operasi_id,
                o.ok_nomor_rencana,
                o.soap_id,
                o.tanggal_order,
                o.tanggal_rencana_operasi,
                o.status,

                -- IDENTITAS PASIEN
                o.pasien_id,
                p.no_rm,
                p.nama_lengkap,

                -- RUANGAN
                o.ruangan_id,
                r.ruangan_nama,

                -- DOKTER OPERATOR
                o.dokter_id,
                TRIM(
                    CONCAT_WS(
                        ' ',
                        NULLIF(TRIM(d.gelar_depan), ''),
                        NULLIF(TRIM(d.nama_dokter), ''),
                        NULLIF(TRIM(d.gelar_belakang), '')
                    )
                ) AS nama_dokter,

                -- KELAS PELAYANAN
                CASE
                    WHEN o.kunjungan_inap_id IS NOT NULL
                        THEN ki.kelas_pelayanan_id
                    ELSE kd.kelas_pelayanan_id
                END AS kelas_pelayanan_id,

                kpm.kelas_pelayanan_nama,

                -- KASUS PENYAKIT
                CASE
                    WHEN o.kunjungan_inap_id IS NOT NULL
                        THEN ki.kasuspenyakit_id
                    ELSE kt.kasuspenyakit_id
                END AS kasuspenyakit_id,

                kp.kasuspenyakit_nama,

                -- INFORMASI VERIFIKASI
                v.ok_verifikasi_id,
                v.users_id AS verifikasi_users_id,
                v.tanggal_verifikasi,
                v.status AS status_verifikasi,
                v.keterangan AS keterangan_verifikasi

            FROM ok_rencana_operasi_trx o

            -- PASIEN
            LEFT JOIN pasien_mst p
                ON p.pasien_id = o.pasien_id

            -- RUANGAN
            LEFT JOIN ruangan_mst r
                ON r.ruangan_id = o.ruangan_id

            -- DOKTER
            LEFT JOIN dokter_mst d
                ON d.dokter_id = o.dokter_id

            -- KUNJUNGAN RAWAT JALAN
            LEFT JOIN kunjungan_trx kt
                ON kt.kunjungan_id = o.kunjungan_id

            -- KUNJUNGAN RAWAT INAP
            LEFT JOIN kunjungan_inap_trx ki
                ON ki.kunjungan_inap_id = o.kunjungan_inap_id

            -- KELAS RAWAT JALAN
            LEFT JOIN LATERAL (
                SELECT
                    x.kelas_pelayanan_id
                FROM kunjungan_detail x
                WHERE x.kunjungan_id = o.kunjungan_id
                  AND x.kelas_pelayanan_id IS NOT NULL
                ORDER BY
                    x.tanggal_tindakan DESC NULLS LAST,
                    x.kunjungan_detail_id DESC
                LIMIT 1
            ) kd ON o.kunjungan_inap_id IS NULL

            -- MASTER KELAS PELAYANAN
            LEFT JOIN kelas_pelayanan_mst kpm
                ON kpm.kelas_pelayanan_id = CASE
                    WHEN o.kunjungan_inap_id IS NOT NULL
                        THEN ki.kelas_pelayanan_id
                    ELSE kd.kelas_pelayanan_id
                END

            -- MASTER KASUS PENYAKIT
            LEFT JOIN kasuspenyakit_mst kp
                ON kp.kasuspenyakit_id = CASE
                    WHEN o.kunjungan_inap_id IS NOT NULL
                        THEN ki.kasuspenyakit_id
                    ELSE kt.kasuspenyakit_id
                END

            -- AMBIL VERIFIKASI TERAKHIR YANG BERSTATUS VERIFIKASI
            JOIN LATERAL (
                SELECT
                    ver.ok_verifikasi_id,
                    ver.users_id,
                    ver.tanggal_verifikasi,
                    ver.status,
                    ver.keterangan
                FROM ok_verifikasi_rencana_operasi ver
                WHERE ver.ok_rencana_operasi_id =
                      o.ok_rencana_operasi_id
                  AND UPPER(TRIM(ver.status)) = 'VERIFIKASI'
                ORDER BY
                    ver.tanggal_verifikasi DESC NULLS LAST,
                    ver.ok_verifikasi_id DESC
                LIMIT 1
            ) v ON TRUE

            WHERE o.kunjungan_id = %s

            ORDER BY
                o.tanggal_order DESC,
                o.ok_rencana_operasi_id DESC

        """, (kunjungan_id,))

        headers = cur.fetchall()
        hasil = []

        # =====================================================
        # 2. LOOP HEADER ORDER
        # =====================================================

        for row in headers:

            (
                order_id,
                nomor_rencana,
                soap_id,
                tanggal_order,
                tanggal_rencana,
                status,

                pasien_id,
                no_rm,
                nama_lengkap,

                ruangan_id,
                ruangan_nama,

                dokter_id,
                dokter_nama,

                kelas_pelayanan_id,
                kelas_pelayanan_nama,

                kasuspenyakit_id,
                kasuspenyakit_nama,

                ok_verifikasi_id,
                verifikasi_users_id,
                tanggal_verifikasi,
                status_verifikasi,
                keterangan_verifikasi

            ) = row

            # =================================================
            # 3. AMBIL DETAIL TINDAKAN ORDER
            # =================================================

            cur.execute("""
                SELECT
                    ok_rencana_operasi_detail_id,
                    tindakan_id,
                    tarif_tindakan_id,
                    qty,
                    harga_satuan,
                    subtotal,
                    keterangan,
                    status

                FROM ok_rencana_operasi_detail_trx

                WHERE ok_rencana_operasi_id = %s

                ORDER BY ok_rencana_operasi_detail_id

            """, (order_id,))

            detail_rows = cur.fetchall()

            detail = []
            total_operasi = 0

            # =================================================
            # 4. LOOP DETAIL TINDAKAN
            # =================================================

            for d in detail_rows:

                (
                    detail_id,
                    tindakan_id,
                    tarif_tindakan_id,
                    qty,
                    harga,
                    subtotal,
                    keterangan,
                    status_detail

                ) = d

                subtotal = float(subtotal or 0)
                qty = float(qty or 0)
                harga = float(harga or 0)

                total_operasi += subtotal

                # =============================================
                # 5. AMBIL KOMPONEN TARIF SNAPSHOT
                # =============================================

                cur.execute("""
                    SELECT
                        d.tarif_komponen_id,
                        d.nama_komponen,
                        d.harga_satuan,
                        d.qty,
                        d.subtotal,
                        COALESCE(k.is_jasa_dokter, FALSE)
                            AS is_jasa_dokter

                    FROM ok_rencana_operasi_detail_komponen d

                    LEFT JOIN komponen_tarif_mst k
                        ON k.komponen_tarif_id =
                           d.tarif_komponen_id

                    WHERE d.ok_rencana_operasi_detail_id = %s

                    ORDER BY d.tarif_komponen_id

                """, (detail_id,))

                komponen_rows = cur.fetchall()

                komponen = []

                for komp in komponen_rows:

                    (
                        komponen_id,
                        nama_komponen,
                        harga_komponen,
                        qty_komponen,
                        subtotal_komponen,
                        is_jasa_dokter

                    ) = komp

                    komponen.append({

                        "komponen_id": komponen_id,
                        "nama": nama_komponen,

                        "harga_satuan": float(
                            harga_komponen or 0
                        ),

                        "qty": float(
                            qty_komponen or 0
                        ),

                        "jumlah": float(
                            subtotal_komponen or 0
                        ),

                        "is_jasa_dokter": bool(
                            is_jasa_dokter
                        )

                    })

                # =============================================
                # 6. MASUKKAN DETAIL + KOMPONEN
                # =============================================

                detail.append({

                    "ok_rencana_operasi_detail_id": detail_id,
                    "tindakan_id": tindakan_id,
                    "tarif_tindakan_id": tarif_tindakan_id,

                    "nama_operasi": (
                        keterangan or
                        f"Tindakan ID {tindakan_id}"
                    ),

                    "qty": qty,
                    "harga_satuan": harga,
                    "subtotal": subtotal,
                    "status": status_detail,

                    "komponen": komponen

                })

            # =================================================
            # 7. GABUNGKAN HEADER DAN DETAIL
            # =================================================

            hasil.append({

                "ok_rencana_operasi_id": order_id,
                "ok_nomor_rencana": nomor_rencana,
                "soap_id": soap_id,

                "tanggal_order": (
                    tanggal_order.strftime(
                        "%Y-%m-%d %H:%M:%S"
                    )
                    if tanggal_order else None
                ),

                "tanggal_rencana_operasi": (
                    tanggal_rencana.strftime(
                        "%Y-%m-%d %H:%M:%S"
                    )
                    if tanggal_rencana else None
                ),

                # IDENTITAS PASIEN
                "pasien_id": pasien_id,
                "no_rm": no_rm,
                "nama_lengkap": nama_lengkap,

                # RUANGAN
                "ruangan_id": ruangan_id,
                "ruangan_nama": ruangan_nama,

                # DOKTER
                "dokter_id": dokter_id,
                "dokter_nama": dokter_nama,

                # KELAS PELAYANAN
                "kelas_pelayanan_id": kelas_pelayanan_id,
                "kelas_pelayanan_nama": kelas_pelayanan_nama,

                # KASUS PENYAKIT
                "kasuspenyakit_id": kasuspenyakit_id,
                "kasuspenyakit_nama": kasuspenyakit_nama,

                # STATUS ORDER
                "status": status,

                # INFORMASI VERIFIKASI
                "ok_verifikasi_id": ok_verifikasi_id,
                "verifikasi_users_id": verifikasi_users_id,
                "tanggal_verifikasi": (
                    tanggal_verifikasi.strftime(
                        "%Y-%m-%d %H:%M:%S"
                    )
                    if tanggal_verifikasi else None
                ),
                "status_verifikasi": status_verifikasi,
                "keterangan_verifikasi": keterangan_verifikasi,

                "total_operasi": total_operasi,

                # DETAIL TINDAKAN
                "detail": detail

            })

        # =====================================================
        # 8. RESPONSE
        # =====================================================

        return jsonify({

            "success": True,
            "data": hasil

        }), 200

    except Exception as e:

        print(
            "[ERROR GET LIST SERAH TERIMA BEDAH CENTRAL]:",
            e
        )

        return jsonify({

            "success": False,
            "msg": str(e)

        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()


# ============================================================
# DELETE ORDER BEDAH CENTRAL
# HANYA STATUS RENCANA YANG BOLEH DIHAPUS
# HAPUS JUGA SOAP_TRX YANG TERHUBUNG
# ============================================================

@soap_api.route(
    "/api/soap/bedah-central/delete/<int:ok_rencana_operasi_id>",
    methods=["DELETE"]
)
def delete_order_bedah_central(ok_rencana_operasi_id):

    conn = None
    cur = None

    try:
        # ====================================================
        # 1. VALIDASI LOGIN
        # ====================================================
        user_id = session.get("users_id")

        if not user_id:
            return jsonify({
                "success": False,
                "msg": "Sesi login sudah berakhir."
            }), 401

        conn = get_db()
        cur = conn.cursor()

        # ====================================================
        # 2. LOCK HEADER ORDER DAN AMBIL SOAP_ID
        # ====================================================
        cur.execute("""
            SELECT
                ok_rencana_operasi_id,
                ok_nomor_rencana,
                soap_id,
                status
            FROM ok_rencana_operasi_trx
            WHERE ok_rencana_operasi_id = %s
            FOR UPDATE
        """, (ok_rencana_operasi_id,))

        order = cur.fetchone()

        if not order:
            raise Exception("Order Bedah Central tidak ditemukan.")

        order_id, nomor_rencana, soap_id, status = order

        # ====================================================
        # 3. VALIDASI STATUS
        # ====================================================
        if str(status or "").strip().upper() != "RENCANA":
            raise Exception(
                "Hanya bisa hapus jika status masih RENCANA."
            )

        # ====================================================
        # 4. AMBIL DETAIL ORDER
        # ====================================================
        cur.execute("""
            SELECT ok_rencana_operasi_detail_id
            FROM ok_rencana_operasi_detail_trx
            WHERE ok_rencana_operasi_id = %s
        """, (order_id,))

        detail_rows = cur.fetchall()
        detail_ids = [row[0] for row in detail_rows]

        # ====================================================
        # 5. HAPUS KOMPONEN TARIF
        # ====================================================
        if detail_ids:
            cur.execute("""
                DELETE FROM ok_rencana_operasi_detail_komponen
                WHERE ok_rencana_operasi_detail_id = ANY(%s)
            """, (detail_ids,))

        # ====================================================
        # 6. HAPUS DETAIL TINDAKAN
        # ====================================================
        cur.execute("""
            DELETE FROM ok_rencana_operasi_detail_trx
            WHERE ok_rencana_operasi_id = %s
        """, (order_id,))

        # ====================================================
        # 7. HAPUS HEADER ORDER BEDAH CENTRAL
        # ====================================================
        cur.execute("""
            DELETE FROM ok_rencana_operasi_trx
            WHERE ok_rencana_operasi_id = %s
              AND UPPER(TRIM(status)) = 'RENCANA'
        """, (order_id,))

        if cur.rowcount != 1:
            raise Exception(
                "Order gagal dihapus atau status sudah berubah."
            )

        # ====================================================
        # 8. HAPUS SOAP_TRX YANG TERHUBUNG
        # ====================================================
        if soap_id:

            cur.execute("""
                DELETE FROM soap_trx
                WHERE soap_id = %s
            """, (soap_id,))

            if cur.rowcount != 1:
                raise Exception(
                    f"SOAP dengan ID {soap_id} gagal dihapus atau tidak ditemukan."
                )

        # ====================================================
        # 9. COMMIT
        # ====================================================
        conn.commit()

        return jsonify({
            "success": True,
            "msg": "Order Bedah Central dan SOAP berhasil dihapus.",
            "ok_rencana_operasi_id": order_id,
            "ok_nomor_rencana": nomor_rencana,
            "soap_id": soap_id
        }), 200

    except Exception as e:

        if conn:
            conn.rollback()

        pesan = str(e)

        print("[ERROR DELETE BEDAH CENTRAL]:", pesan)

        status_code = (
            404 if pesan == "Order Bedah Central tidak ditemukan."
            else 400
        )

        return jsonify({
            "success": False,
            "msg": pesan
        }), status_code

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()

# ============================================================
# GET GAMBAR ANATOMI BEDAH CENTRAL BERDASARKAN TINDAKAN
# ============================================================
@soap_api.route(
    "/api/soap/bedah-central/anatomi/<int:tindakan_id>",
    methods=["GET"]
)
def get_gambar_anatomi_bedah_central(tindakan_id):

    if "users_id" not in session:
        return jsonify({
            "success": False,
            "msg": "Unauthorized"
        }), 401

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # 1. AMBIL KELOMPOK ANATOMI DARI MASTER TINDAKAN
        cur.execute("""
            SELECT
                ot.ok_tindakan_id,
                ot.nama_operasi,
                ot.ok_anatomi_kelompok_id
            FROM ok_tindakan_mst ot
            WHERE ot.tindakan_id = %s
              AND ot.status = TRUE
            LIMIT 1
        """, (tindakan_id,))

        tindakan = cur.fetchone()

        if not tindakan or not tindakan[2]:
            return jsonify({
                "success": True,
                "data": [],
                "msg": "Tindakan belum memiliki kelompok anatomi"
            })

        ok_tindakan_id = tindakan[0]
        nama_operasi = tindakan[1]
        kelompok_id = tindakan[2]

        # 2. AMBIL SELURUH GAMBAR ANATOMI AKTIF
        cur.execute("""
            SELECT
                ok_anatomi_gambar_id,
                gambar_kode,
                gambar_nama,
                gambar_deskripsi,
                gambar_tipe,
                gambar_perspektif,
                gambar_file,
                gambar_lebar,
                gambar_tinggi,
                urutan
            FROM ok_anatomi_gambar_mst
            WHERE ok_anatomi_kelompok_id = %s
              AND status = TRUE
            ORDER BY urutan, ok_anatomi_gambar_id
        """, (kelompok_id,))

        rows = cur.fetchall()

        gambar = []

        for r in rows:
            gambar.append({
                "ok_anatomi_gambar_id": r[0],
                "gambar_kode": r[1],
                "gambar_nama": r[2],
                "gambar_deskripsi": r[3] or "",
                "gambar_tipe": r[4],
                "gambar_perspektif": r[5],
                "gambar_file": r[6],
                "gambar_url": (
                    "/static/" + r[6].lstrip("/")
                    if r[6] else None
                ),
                "gambar_lebar": r[7],
                "gambar_tinggi": r[8],
                "urutan": r[9]
            })

        return jsonify({
            "success": True,
            "ok_tindakan_id": ok_tindakan_id,
            "tindakan_id": tindakan_id,
            "nama_operasi": nama_operasi,
            "ok_anatomi_kelompok_id": kelompok_id,
            "data": gambar
        })

    except Exception as e:
        print("[ERROR GET GAMBAR ANATOMI BEDAH CENTRAL]:", e)

        return jsonify({
            "success": False,
            "msg": str(e)
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()



# ============================================================
# SERAH TERIMA BEDAH CENTRAL
# API PEMERIKSAAN PENUNJANG LABORATORIUM & RADIOLOGI
# ============================================================


# ------------------------------------------------------------
# 1. DAFTAR ORDER LAB DAN RADIOLOGI BERDASARKAN KUNJUNGAN
# ------------------------------------------------------------

@soap_api.route(
    "/api/soap/serah-terima/penunjang/<int:kunjungan_id>",
    methods=["GET"]
)
def get_penunjang_serah_terima(kunjungan_id):

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # ====================================================
        # LABORATORIUM
        # Hanya order yang sudah memiliki hasil pemeriksaan
        # ====================================================

        cur.execute("""
            SELECT
                lo.lab_order_id,
                lo.nomor_order_lab,
                lo.lab_kunjungan_id,
                lo.soap_id
            FROM lab_order_trx lo
            JOIN soap_trx s
                ON s.soap_id = lo.soap_id
            WHERE s.kunjungan_id = %s
              AND lo.lab_kunjungan_id IS NOT NULL
              AND EXISTS (
                  SELECT 1
                  FROM lab_hasil_trx lh
                  WHERE lh.lab_kunjungan_id = lo.lab_kunjungan_id
              )
            ORDER BY lo.lab_order_id DESC
        """, (kunjungan_id,))

        lab_rows = cur.fetchall()

        laboratorium = []

        for row in lab_rows:

            laboratorium.append({
                "lab_order_id": row[0],
                "nomor_order_lab": row[1],
                "lab_kunjungan_id": row[2],
                "soap_id": row[3],
                "tanggal_order": None
            })

        # ====================================================
        # RADIOLOGI
        # Hanya order yang sudah memiliki hasil pemeriksaan
        # ====================================================

        cur.execute("""
            SELECT
                ro.radiologi_order_id,
                ro.nomor_order_radiologi,
                ro.tanggal_order,
                ro.status_antrian
            FROM radiologi_order_trx ro
            WHERE ro.kunjungan_id = %s
              AND EXISTS (
                  SELECT 1
                  FROM radiologi_kunjungan_trx rkt
                  JOIN radiologi_hasil_trx rht
                    ON rht.radiologi_kunjungan_id =
                       rkt.radiologi_kunjungan_id
                  JOIN radiologi_hasil_detail rhd
                    ON rhd.radiologi_hasil_id =
                       rht.radiologi_hasil_id
                  WHERE rkt.radiologi_order_id =
                        ro.radiologi_order_id
              )
            ORDER BY ro.radiologi_order_id DESC
        """, (kunjungan_id,))

        rad_rows = cur.fetchall()

        radiologi = []

        for row in rad_rows:

            radiologi.append({
                "radiologi_order_id": row[0],
                "nomor_order_radiologi": row[1],
                "tanggal_order": (
                    row[2].isoformat() if row[2] else None
                ),
                "status_antrian": row[3]
            })

        return jsonify({
            "success": True,
            "laboratorium": laboratorium,
            "radiologi": radiologi
        })

    except Exception as e:

        print("[ERROR SERAH TERIMA PENUNJANG]:", e)

        return jsonify({
            "success": False,
            "msg": str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()


# ------------------------------------------------------------
# 2. DETAIL HASIL LAB PER ORDER
# ------------------------------------------------------------

@soap_api.route(
    "/api/soap/serah-terima/penunjang/LAB/<int:order_id>",
    methods=["GET"]
)
def get_detail_lab_serah_terima(order_id):

    conn = None
    cur = None

    try:

        conn = get_db()
        cur = conn.cursor()

        # ====================================================
        # VALIDASI ORDER DAN AMBIL LAB KUNJUNGAN
        # ====================================================

        cur.execute("""
            SELECT
                lab_order_id,
                lab_kunjungan_id,
                nomor_order_lab
            FROM lab_order_trx
            WHERE lab_order_id = %s
        """, (order_id,))

        order = cur.fetchone()

        if not order:
            return jsonify({
                "success": False,
                "msg": "Order laboratorium tidak ditemukan."
            }), 404

        lab_kunjungan_id = order[1]

        if not lab_kunjungan_id:
            return jsonify({
                "success": False,
                "msg": "Order laboratorium belum memiliki hasil."
            }), 404

        # ====================================================
        # AMBIL HEADER HASIL
        # ====================================================

        cur.execute("""
            SELECT lab_hasil_id
            FROM lab_hasil_trx
            WHERE lab_kunjungan_id = %s
            ORDER BY lab_hasil_id DESC
        """, (lab_kunjungan_id,))

        hasil_ids = [row[0] for row in cur.fetchall()]

        if not hasil_ids:
            return jsonify({
                "success": False,
                "msg": "Hasil laboratorium belum tersedia."
            }), 404

        # ====================================================
        # DETAIL HASIL LAB
        # MENGIKUTI STRUKTUR CPPT
        # ====================================================

        cur.execute("""
            SELECT
                jp.nama_jenis,
                p.lab_pemeriksaan_id,
                p.nama_pemeriksaan,
                pd.lab_pemeriksaan_detail_id,
                pd.nama_detail,
                d.nilai_hasil,
                d.satuan_hasil,
                d.nilai_normal_min,
                d.nilai_normal_max,
                d.flag

            FROM lab_hasil_detail d

            JOIN lab_pemeriksaan_detail_mst pd
                ON pd.lab_pemeriksaan_detail_id =
                   d.lab_pemeriksaan_detail_id

            JOIN lab_pemeriksaan_mst p
                ON p.lab_pemeriksaan_id =
                   pd.lab_pemeriksaan_id

            JOIN lab_jenis_pemeriksaan_mst jp
                ON jp.lab_jenis_pemeriksaan_id =
                   p.lab_jenis_pemeriksaan_id

            WHERE d.lab_hasil_id = ANY(%s)

            ORDER BY
                jp.nama_jenis,
                p.urutan_tampil,
                pd.urutan_tampil

        """, (hasil_ids,))

        rows = cur.fetchall()

        groups = {}

        for row in rows:

            nama_jenis = row[0]
            pemeriksaan_id = row[1]

            if nama_jenis not in groups:
                groups[nama_jenis] = {}

            if pemeriksaan_id not in groups[nama_jenis]:

                groups[nama_jenis][pemeriksaan_id] = {
                    "nama_pemeriksaan": row[2],
                    "detail": []
                }

            nilai_normal = None

            if row[7] is not None and row[8] is not None:
                nilai_normal = f"{row[7]} - {row[8]}"

            groups[nama_jenis][pemeriksaan_id]["detail"].append({

                "nama_detail": row[4],
                "nilai": row[5],
                "satuan": row[6],
                "nilai_normal": nilai_normal,
                "flag": row[9]

            })

        result_groups = []

        for nama_jenis, pemeriksaan_map in groups.items():

            result_groups.append({

                "nama_jenis": nama_jenis,

                "pemeriksaan": list(
                    pemeriksaan_map.values()
                )

            })

        return jsonify({

            "success": True,

            "data": {
                "lab_order_id": order[0],
                "nomor_order_lab": order[2],
                "groups": result_groups
            }

        })

    except Exception as e:

        print("[ERROR DETAIL LAB SERAH TERIMA]:", e)

        return jsonify({
            "success": False,
            "msg": str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()


# ------------------------------------------------------------
# 3. DETAIL HASIL RADIOLOGI PER ORDER
# TERMASUK FOTO HASIL
# ------------------------------------------------------------

@soap_api.route(
    "/api/soap/serah-terima/penunjang/RAD/<int:order_id>",
    methods=["GET"]
)
def get_detail_radiologi_serah_terima(order_id):

    conn = None
    cur = None

    try:

        conn = get_db()
        cur = conn.cursor()

        # ====================================================
        # VALIDASI HEADER ORDER
        # ====================================================

        cur.execute("""
            SELECT
                radiologi_order_id,
                nomor_order_radiologi,
                tanggal_order,
                status_antrian
            FROM radiologi_order_trx
            WHERE radiologi_order_id = %s
        """, (order_id,))

        order = cur.fetchone()

        if not order:
            return jsonify({
                "success": False,
                "msg": "Order radiologi tidak ditemukan."
            }), 404

        # ====================================================
        # DETAIL ORDER
        # ====================================================

        cur.execute("""
            SELECT
                rod.radiologi_order_detail_id,
                rod.radiologi_tindakan_id,
                rod.tindakan_id,
                rt.radiologi_tindakan_nama,
                rt.radiologi_tindakan_dicom_modality,
                rm.radiologi_modalitas_id,
                rm.radiologi_modalitas_nama

            FROM radiologi_order_detail rod

            LEFT JOIN radiologi_tindakan_mst rt
                ON rt.radiologi_tindakan_id =
                   rod.radiologi_tindakan_id

            LEFT JOIN radiologi_modalitas_mst rm
                ON rm.radiologi_modalitas_id =
                   rt.radiologi_modalitas_id

            WHERE rod.radiologi_order_id = %s

            ORDER BY rod.radiologi_order_detail_id

        """, (order_id,))

        detail_rows = cur.fetchall()

        detail_map = {}

        for row in detail_rows:

            detail_map[row[0]] = {

                "radiologi_order_detail_id": row[0],
                "radiologi_tindakan_id": row[1],
                "tindakan_id": row[2],
                "nama": row[3],
                "dicom_modality": row[4],
                "radiologi_modalitas_id": row[5],
                "radiologi_modalitas_nama": row[6],
                "hasil_pemeriksaan": []

            }

        # ====================================================
        # HASIL RADIOLOGI + FOTO
        # ====================================================

        cur.execute("""
            SELECT
                rkt.radiologi_kunjungan_id,
                rht.radiologi_hasil_id,
                rht.tanggal_hasil,

                rkd.radiologi_kunjungan_detail_id,
                rkd.radiologi_order_detail_id,

                rhd.radiologi_hasil_detail_id,
                rhd.tindakan_id,
                rhd.hasil,
                rhd.kesimpulan,
                rhd.keterangan,

                rhf.radiologi_hasil_foto_id,
                rhf.nama_file,
                rhf.foto_url,
                rhf.keterangan,
                rhf.urutan

            FROM radiologi_order_trx ro

            JOIN radiologi_kunjungan_trx rkt
                ON rkt.radiologi_order_id =
                   ro.radiologi_order_id

            JOIN radiologi_hasil_trx rht
                ON rht.radiologi_kunjungan_id =
                   rkt.radiologi_kunjungan_id

            JOIN radiologi_hasil_detail rhd
                ON rhd.radiologi_hasil_id =
                   rht.radiologi_hasil_id

            JOIN radiologi_kunjungan_detail rkd
                ON rkd.radiologi_kunjungan_detail_id =
                   rhd.radiologi_kunjungan_detail_id

            LEFT JOIN radiologi_hasil_foto rhf
                ON rhf.radiologi_hasil_detail_id =
                   rhd.radiologi_hasil_detail_id

            WHERE ro.radiologi_order_id = %s

            ORDER BY
                rhd.radiologi_hasil_detail_id,
                rhf.urutan,
                rhf.radiologi_hasil_foto_id

        """, (order_id,))

        hasil_rows = cur.fetchall()

        hasil_map = {}

        for row in hasil_rows:

            order_detail_id = row[4]
            tindakan_id = row[6]

            target = detail_map.get(order_detail_id)

            if not target:

                target = next(
                    (
                        item for item in detail_map.values()
                        if item["tindakan_id"] == tindakan_id
                    ),
                    None
                )

            if not target:
                continue

            hasil_detail_id = row[5]

            if hasil_detail_id not in hasil_map:

                hasil_map[hasil_detail_id] = {

                    "radiologi_hasil_detail_id": hasil_detail_id,
                    "radiologi_kunjungan_detail_id": row[3],
                    "tindakan_id": tindakan_id,

                    "hasil": row[7] or "",
                    "kesimpulan": row[8] or "",
                    "keterangan": row[9] or "",

                    "foto": []

                }

                target["hasil_pemeriksaan"].append(
                    hasil_map[hasil_detail_id]
                )

            # FOTO HASIL

            foto_id = row[10]

            if foto_id is not None:

                hasil_map[hasil_detail_id]["foto"].append({

                    "radiologi_hasil_foto_id": foto_id,
                    "nama_file": row[11],
                    "foto_url": row[12],
                    "keterangan": row[13] or "",
                    "urutan": row[14]

                })

        detail = list(detail_map.values())

        if not any(
            item["hasil_pemeriksaan"]
            for item in detail
        ):
            return jsonify({
                "success": False,
                "msg": "Hasil radiologi belum tersedia."
            }), 404

        return jsonify({

            "success": True,

            "data": {
                "radiologi_order_id": order[0],
                "nomor_order_radiologi": order[1],
                "tanggal_order": (
                    order[2].isoformat()
                    if order[2] else None
                ),
                "status_antrian": order[3],
                "detail": detail
            }

        })

    except Exception as e:

        print("[ERROR DETAIL RADIOLOGI SERAH TERIMA]:", e)

        return jsonify({
            "success": False,
            "msg": str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()

# ============================================================
# BEDAH CENTRAL - PETUGAS SERAH TERIMA
# AMBIL PEGAWAI BERDASARKAN USER LOGIN
# ============================================================

@soap_api.route(
    "/api/soap/bedah-central/petugas-login",
    methods=["GET"]
)
def get_petugas_login_bedah_central():

    conn = None
    cur = None

    try:
        users_id = session.get("users_id")

        if not users_id:
            return jsonify({
                "success": False,
                "msg": "Sesi login tidak ditemukan."
            }), 401

        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                u.users_id,
                u.pegawai_id,
                p.nama_lengkap,
                p.nip
            FROM users_mst u
            JOIN pegawai_mst p
                ON p.pegawai_id = u.pegawai_id
            WHERE u.users_id = %s
              AND u.status = TRUE
            LIMIT 1
        """, (users_id,))

        row = cur.fetchone()

        if not row:
            return jsonify({
                "success": False,
                "msg": "Pegawai yang terhubung dengan akun login tidak ditemukan."
            }), 404

        return jsonify({
            "success": True,
            "data": {
                "users_id": row[0],
                "pegawai_id": row[1],
                "nama_lengkap": row[2],
                "nip": row[3]
            }
        }), 200

    except Exception as e:

        print("[ERROR PETUGAS LOGIN BEDAH CENTRAL]:", e)

        return jsonify({
            "success": False,
            "msg": str(e)
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()


# ============================================================
# PENCARIAN PEGAWAI UNTUK PETUGAS SERAH TERIMA
# ============================================================

@soap_api.route(
    "/api/soap/bedah-central/cari-petugas",
    methods=["GET"]
)
def cari_petugas_bedah_central():

    conn = None
    cur = None

    try:
        keyword = request.args.get("q", "").strip()

        if len(keyword) < 2:
            return jsonify({
                "success": True,
                "data": []
            })

        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                pegawai_id,
                nama_lengkap,
                nip
            FROM pegawai_mst
            WHERE
                nama_lengkap ILIKE %s
                OR COALESCE(nip, '') ILIKE %s
            ORDER BY nama_lengkap
            LIMIT 20
        """, (
            f"%{keyword}%",
            f"%{keyword}%"
        ))

        rows = cur.fetchall()

        data = []

        for row in rows:
            data.append({
                "pegawai_id": row[0],
                "nama_lengkap": row[1],
                "nip": row[2]
            })

        return jsonify({
            "success": True,
            "data": data
        }), 200

    except Exception as e:

        print("[ERROR CARI PETUGAS BEDAH CENTRAL]:", e)

        return jsonify({
            "success": False,
            "msg": str(e)
        }), 500

    finally:
        if cur:
            cur.close()

        if conn:
            conn.close()


# ============================================================
# BEDAH CENTRAL - SIMPAN SERAH TERIMA PASIEN
# HEADER + SELURUH DETAIL DALAM SATU TRANSAKSI
# ============================================================

@soap_api.route(
    "/api/soap/bedah-central/serah-terima/simpan",
    methods=["POST"]
)
def simpan_serah_terima_bedah_central():

    conn = None
    cur = None

    try:
        # ====================================================
        # 1. VALIDASI LOGIN
        # ====================================================

        users_id = session.get("users_id")

        if not users_id:
            return jsonify({
                "success": False,
                "msg": "Sesi login sudah berakhir."
            }), 401

        payload = request.get_json(silent=True) or {}

        order_id = payload.get("ok_rencana_operasi_id")
        verifikasi_id = payload.get("ok_verifikasi_id")
        pegawai_id = payload.get("pegawai_pengirim_id")
        waktu_serah = payload.get("tanggal_serah_terima")

        if not order_id:
            raise ValueError("Rencana operasi wajib dipilih.")

        if not verifikasi_id:
            raise ValueError("Data verifikasi operasi tidak ditemukan.")

        if not pegawai_id:
            raise ValueError("Perawat pengirim wajib dipilih.")

        if not waktu_serah:
            raise ValueError("Tanggal dan jam serah terima wajib diisi.")

        # ====================================================
        # 2. AMBIL KONEKSI
        # ====================================================

        conn = get_db()
        cur = conn.cursor()

        # ====================================================
        # 3. LOCK DAN VALIDASI ORDER OPERASI
        # ====================================================

        cur.execute("""
            SELECT
                o.ok_rencana_operasi_id,
                o.kunjungan_id,
                o.kunjungan_inap_id,
                o.status
            FROM ok_rencana_operasi_trx o
            WHERE o.ok_rencana_operasi_id = %s
            FOR UPDATE
        """, (order_id,))

        order = cur.fetchone()

        if not order:
            raise ValueError("Rencana operasi tidak ditemukan.")

        order_id_db = order[0]
        status_order = str(order[3] or "").strip().upper()

        if status_order not in ("VERIFIKASI", "TERVERIFIKASI"):
            raise ValueError(
                "Rencana operasi belum berstatus verifikasi."
            )

        # ====================================================
        # 4. VALIDASI VERIFIKASI
        # ====================================================

        cur.execute("""
            SELECT ok_verifikasi_id
            FROM ok_verifikasi_rencana_operasi
            WHERE ok_verifikasi_id = %s
              AND ok_rencana_operasi_id = %s
              AND UPPER(TRIM(status)) = 'VERIFIKASI'
            LIMIT 1
        """, (verifikasi_id, order_id_db))

        if not cur.fetchone():
            raise ValueError(
                "Data verifikasi tidak sesuai dengan rencana operasi."
            )

        # ====================================================
        # 5. VALIDASI PEGAWAI PENGIRIM
        # ====================================================

        cur.execute("""
            SELECT pegawai_id
            FROM pegawai_mst
            WHERE pegawai_id = %s
            LIMIT 1
        """, (pegawai_id,))

        if not cur.fetchone():
            raise ValueError("Pegawai pengirim tidak ditemukan.")

        # ====================================================
        # 6. CEGAH SERAH TERIMA GANDA
        # ====================================================

        cur.execute("""
            SELECT ok_serah_terima_id
            FROM ok_serah_terima_trx
            WHERE ok_rencana_operasi_id = %s
            LIMIT 1
            FOR UPDATE
        """, (order_id_db,))

        if cur.fetchone():
            raise ValueError(
                "Serah terima untuk rencana operasi ini sudah tersimpan."
            )

        # ====================================================
        # 7. VALIDASI DATA CHECKLIST
        # ====================================================

        persiapan = payload.get("persiapan") or []

        kode_persiapan_valid = {
            "identitas",
            "consent_operasi",
            "consent_anestesi",
            "puasa",
            "akses_iv",
            "persiapan_kulit",
            "alergi",
            "perhiasan",
            "penunjang"
        }

        for item in persiapan:
            kode = item.get("kode_persiapan")

            if kode not in kode_persiapan_valid:
                raise ValueError(
                    f"Kode persiapan tidak valid: {kode}"
                )

        # ====================================================
        # 8. VALIDASI ALAT
        # ====================================================

        alat = payload.get("alat") or []

        jenis_alat_valid = {
            "infus",
            "oksigen",
            "kateter",
            "drain",
            "lainnya"
        }

        for item in alat:
            jenis = item.get("jenis_alat")

            if jenis not in jenis_alat_valid:
                raise ValueError(
                    f"Jenis alat tidak valid: {jenis}"
                )

        # ====================================================
        # 9. INSERT HEADER SERAH TERIMA
        # ====================================================

        kondisi = payload.get("kondisi_klinis") or {}
        catatan = payload.get("catatan") or {}

        cur.execute("""
            INSERT INTO ok_serah_terima_trx (
                ok_rencana_operasi_id,
                ok_verifikasi_id,

                td_sistolik,
                td_diastolik,
                nadi,
                respirasi,
                suhu,
                spo2,
                skala_nyeri,

                kesadaran_id,
                kondisi_umum_id,

                alat_lainnya,
                keluhan_khusus,
                obat_terakhir,
                catatan_tambahan,

                pegawai_pengirim_id,
                users_id,
                tanggal_serah_terima
            )
            VALUES (
                %s, %s,
                %s, %s, %s, %s, %s, %s, %s,
                %s, %s,
                %s, %s, %s, %s,
                %s, %s, %s
            )
            RETURNING ok_serah_terima_id
        """, (
            order_id_db,
            verifikasi_id,

            kondisi.get("td_sistolik") or None,
            kondisi.get("td_diastolik") or None,
            kondisi.get("nadi") or None,
            kondisi.get("respirasi") or None,
            kondisi.get("suhu") or None,
            kondisi.get("spo2") or None,
            kondisi.get("skala_nyeri") or None,

            kondisi.get("kesadaran_id") or None,
            kondisi.get("kondisi_umum_id") or None,

            payload.get("alat_lainnya") or None,
            catatan.get("keluhan") or None,
            catatan.get("obat_terakhir") or None,
            catatan.get("catatan_tambahan") or None,

            pegawai_id,
            users_id,
            waktu_serah
        ))

        header_row = cur.fetchone()
        serah_terima_id = header_row[0]

        # ====================================================
        # 10. INSERT DETAIL PERSIAPAN
        # ====================================================

        for item in persiapan:

            cur.execute("""
                INSERT INTO ok_serah_terima_persiapan_detail (
                    ok_serah_terima_id,
                    kode_persiapan,
                    status
                )
                VALUES (%s, %s, %s)
            """, (
                serah_terima_id,
                item["kode_persiapan"],
                bool(item.get("status", False))
            ))

        # ====================================================
        # 11. INSERT DETAIL ANATOMI
        # URL GAMBAR DISIMPAN SEBAGAI SNAPSHOT
        # ====================================================

        anatomi = payload.get("anatomi") or []

        for item in anatomi:

            gambar_id = item.get("ok_anatomi_gambar_id")

            if not gambar_id:
                raise ValueError(
                    "ID gambar anatomi tidak ditemukan."
                )

            # Ambil file gambar dari master.
            # URL transaksi tidak mengambil dari input browser.

            cur.execute("""
                SELECT
                    gambar_nama,
                    gambar_file
                FROM ok_anatomi_gambar_mst
                WHERE ok_anatomi_gambar_id = %s
                LIMIT 1
            """, (gambar_id,))

            gambar = cur.fetchone()

            if not gambar or not gambar[1]:
                raise ValueError(
                    f"Gambar anatomi ID {gambar_id} tidak ditemukan."
                )

            gambar_nama = gambar[0]
            gambar_url = "/static/" + gambar[1].lstrip("/")

            cur.execute("""
                INSERT INTO ok_serah_terima_anatomi_detail (
                    ok_serah_terima_id,
                    ok_anatomi_gambar_id,
                    gambar_url,
                    gambar_nama,
                    koordinat_x,
                    koordinat_y,
                    struktur_anatomi,
                    sisi_tubuh,
                    lokasi_keterangan,
                    catatan
                )
                VALUES (
                    %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s
                )
            """, (
                serah_terima_id,
                gambar_id,
                gambar_url,
                gambar_nama,
                item.get("koordinat_x"),
                item.get("koordinat_y"),
                item.get("struktur_anatomi"),
                item.get("sisi_tubuh"),
                item.get("lokasi_keterangan"),
                item.get("catatan")
            ))

        # ====================================================
        # 12. INSERT DETAIL PENUNJANG
        # SATU BARIS = SATU ORDER LAB ATAU RADIOLOGI
        # ====================================================

        penunjang = payload.get("penunjang") or []

        for item in penunjang:

            lab_order_id = item.get("lab_order_id")
            radiologi_order_id = item.get("radiologi_order_id")

            # Harus tepat satu ID yang terisi.
            if bool(lab_order_id) == bool(radiologi_order_id):
                raise ValueError(
                    "Referensi penunjang harus berupa satu order LAB "
                    "atau satu order radiologi."
                )

            cur.execute("""
                INSERT INTO ok_serah_terima_penunjang_detail (
                    ok_serah_terima_id,
                    lab_order_id,
                    radiologi_order_id
                )
                VALUES (%s, %s, %s)
            """, (
                serah_terima_id,
                lab_order_id or None,
                radiologi_order_id or None
            ))

        # ====================================================
        # 13. INSERT DETAIL ALAT
        # ====================================================

        for item in alat:

            cur.execute("""
                INSERT INTO ok_serah_terima_alat_detail (
                    ok_serah_terima_id,
                    jenis_alat,
                    keterangan,
                    status
                )
                VALUES (%s, %s, %s, %s)
            """, (
                serah_terima_id,
                item["jenis_alat"],
                item.get("keterangan"),
                bool(item.get("status", False))
            ))

        # ====================================================
        # 14. COMMIT
        # HANYA JIKA SELURUH INSERT BERHASIL
        # ====================================================

        conn.commit()

        return jsonify({
            "success": True,
            "msg": "Serah terima pasien berhasil disimpan.",
            "data": {
                "ok_serah_terima_id": serah_terima_id,
                "ok_rencana_operasi_id": order_id_db
            }
        }), 201

    except ValueError as e:

        if conn:
            conn.rollback()

        return jsonify({
            "success": False,
            "msg": str(e)
        }), 400

    except Exception as e:

        if conn:
            conn.rollback()

        print(
            "[ERROR SIMPAN SERAH TERIMA BEDAH CENTRAL]:",
            e
        )

        return jsonify({
            "success": False,
            "msg": "Terjadi kesalahan saat menyimpan serah terima pasien.",
            "detail": str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()





# ============================================================
# BEDAH CENTRAL - GET DETAIL SERAH TERIMA PASIEN
# AMBIL SELURUH DATA HEADER DAN DETAIL YANG SUDAH TERSIMPAN
# ============================================================

@soap_api.route(
    "/api/soap/bedah-central/serah-terima/detail/<int:order_id>",
    methods=["GET"]
)
def get_detail_serah_terima_bedah_central(order_id):

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # ====================================================
        # 1. HEADER SERAH TERIMA
        # ====================================================

        cur.execute("""
            SELECT
                st.ok_serah_terima_id,
                st.ok_rencana_operasi_id,
                st.ok_verifikasi_id,

                st.td_sistolik,
                st.td_diastolik,
                st.nadi,
                st.respirasi,
                st.suhu,
                st.spo2,
                st.skala_nyeri,

                st.kesadaran_id,
                st.kondisi_umum_id,

                st.alat_lainnya,
                st.keluhan_khusus,
                st.obat_terakhir,
                st.catatan_tambahan,

                st.pegawai_pengirim_id,
                pg.nama_lengkap AS pegawai_pengirim_nama,

                st.tanggal_serah_terima

            FROM ok_serah_terima_trx st

            LEFT JOIN pegawai_mst pg
                ON pg.pegawai_id = st.pegawai_pengirim_id

            WHERE st.ok_rencana_operasi_id = %s

            ORDER BY st.ok_serah_terima_id DESC
            LIMIT 1

        """, (order_id,))

        row = cur.fetchone()

        if not row:
            return jsonify({
                "success": True,
                "exists": False,
                "data": None,
                "msg": "Belum ada transaksi serah terima."
            }), 200

        (
            serah_terima_id,
            rencana_id,
            verifikasi_id,

            td_sistolik,
            td_diastolik,
            nadi,
            respirasi,
            suhu,
            spo2,
            skala_nyeri,

            kesadaran_id,
            kondisi_umum_id,

            alat_lainnya,
            keluhan,
            obat_terakhir,
            catatan_tambahan,

            pegawai_id,
            pegawai_nama,
            tanggal_serah

        ) = row

        # ====================================================
        # 2. DETAIL PERSIAPAN
        # ====================================================

        cur.execute("""
            SELECT
                ok_serah_terima_persiapan_id,
                kode_persiapan,
                status

            FROM ok_serah_terima_persiapan_detail

            WHERE ok_serah_terima_id = %s

            ORDER BY ok_serah_terima_persiapan_id

        """, (serah_terima_id,))

        persiapan = [
            {
                "ok_serah_terima_persiapan_id": r[0],
                "kode_persiapan": r[1],
                "status": bool(r[2])
            }
            for r in cur.fetchall()
        ]

        # ====================================================
        # 3. DETAIL ANATOMI
        # ====================================================

        cur.execute("""
            SELECT
                ok_serah_terima_anatomi_id,
                ok_anatomi_gambar_id,
                gambar_url,
                gambar_nama,
                koordinat_x,
                koordinat_y,
                struktur_anatomi,
                sisi_tubuh,
                lokasi_keterangan,
                catatan

            FROM ok_serah_terima_anatomi_detail

            WHERE ok_serah_terima_id = %s

            ORDER BY ok_serah_terima_anatomi_id

        """, (serah_terima_id,))

        anatomi = [
            {
                "ok_serah_terima_anatomi_id": r[0],
                "ok_anatomi_gambar_id": r[1],
                "gambar_url": r[2],
                "gambar_nama": r[3],

                "koordinat_x": (
                    float(r[4]) if r[4] is not None else None
                ),

                "koordinat_y": (
                    float(r[5]) if r[5] is not None else None
                ),

                "struktur_anatomi": r[6],
                "sisi_tubuh": r[7],
                "lokasi_keterangan": r[8],
                "catatan": r[9]
            }
            for r in cur.fetchall()
        ]

        # ====================================================
        # 4. DETAIL PENUNJANG
        # ====================================================

        cur.execute("""
            SELECT
                ok_serah_terima_penunjang_id,
                lab_order_id,
                radiologi_order_id

            FROM ok_serah_terima_penunjang_detail

            WHERE ok_serah_terima_id = %s

            ORDER BY ok_serah_terima_penunjang_id

        """, (serah_terima_id,))

        penunjang = [
            {
                "ok_serah_terima_penunjang_id": r[0],
                "lab_order_id": r[1],
                "radiologi_order_id": r[2]
            }
            for r in cur.fetchall()
        ]

        # ====================================================
        # 5. DETAIL ALAT
        # ====================================================

        cur.execute("""
            SELECT
                ok_serah_terima_alat_id,
                jenis_alat,
                keterangan,
                status

            FROM ok_serah_terima_alat_detail

            WHERE ok_serah_terima_id = %s

            ORDER BY ok_serah_terima_alat_id

        """, (serah_terima_id,))

        alat = [
            {
                "ok_serah_terima_alat_id": r[0],
                "jenis_alat": r[1],
                "keterangan": r[2],
                "status": bool(r[3])
            }
            for r in cur.fetchall()
        ]

        # ====================================================
        # 6. RESPONSE FINAL
        # ====================================================

        data = {

            # ID TRANSAKSI
            "ok_serah_terima_id": serah_terima_id,
            "ok_rencana_operasi_id": rencana_id,
            "ok_verifikasi_id": verifikasi_id,

            # KONDISI KLINIS
            "kondisi_klinis": {

                "td_sistolik": td_sistolik,
                "td_diastolik": td_diastolik,
                "nadi": nadi,
                "respirasi": respirasi,

                "suhu": (
                    float(suhu) if suhu is not None else None
                ),

                "spo2": spo2,
                "skala_nyeri": skala_nyeri,

                "kesadaran_id": kesadaran_id,
                "kondisi_umum_id": kondisi_umum_id
            },

            # DETAIL PERSIAPAN
            "persiapan": persiapan,

            # DETAIL ANATOMI
            "anatomi": anatomi,

            # DETAIL PENUNJANG
            "penunjang": penunjang,

            # DETAIL ALAT
            "alat": alat,

            "alat_lainnya": alat_lainnya,

            # CATATAN SERAH TERIMA
            "catatan": {

                "keluhan": keluhan,
                "obat_terakhir": obat_terakhir,
                "catatan_tambahan": catatan_tambahan

            },

            # PETUGAS PENGIRIM
            "pegawai_pengirim_id": pegawai_id,
            "pegawai_pengirim_nama": pegawai_nama,

            # TANGGAL DAN JAM SERAH TERIMA
            "tanggal_serah_terima": (
                tanggal_serah.isoformat(sep=" ")
                if tanggal_serah else None
            )

        }

        return jsonify({
            "success": True,
            "exists": True,
            "data": data
        }), 200

    except Exception as e:

        if conn:
            conn.rollback()

        print(
            "[ERROR GET DETAIL SERAH TERIMA BEDAH CENTRAL]:",
            e
        )

        return jsonify({
            "success": False,
            "exists": False,
            "data": None,
            "msg": "Gagal mengambil detail serah terima.",
            "detail": str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()




# ============================================================
# BEDAH CENTRAL - UPDATE SERAH TERIMA PASIEN
# UPDATE HEADER + REPLACE SELURUH DETAIL DALAM SATU TRANSAKSI
# ============================================================

@soap_api.route(
    "/api/soap/bedah-central/serah-terima/update/<int:serah_terima_id>",
    methods=["PUT"]
)
def update_serah_terima_bedah_central(serah_terima_id):

    conn = None
    cur = None

    try:

        # ====================================================
        # 1. VALIDASI LOGIN
        # ====================================================

        users_id = session.get("users_id")

        if not users_id:
            return jsonify({
                "success": False,
                "msg": "Sesi login sudah berakhir."
            }), 401

        payload = request.get_json(silent=True) or {}

        order_id = payload.get("ok_rencana_operasi_id")
        verifikasi_id = payload.get("ok_verifikasi_id")
        pegawai_id = payload.get("pegawai_pengirim_id")
        
        waktu_serah_input = payload.get("tanggal_serah_terima")
        
        if not waktu_serah_input:
            raise ValueError("Tanggal dan jam serah terima wajib diisi.")
        
        try:
            waktu_serah = datetime.strptime(
                waktu_serah_input,
                "%Y-%m-%dT%H:%M"
            )
        except (ValueError, TypeError):
            raise ValueError(
                "Format tanggal dan jam serah terima tidak valid."
            )


        if not order_id:
            raise ValueError("Rencana operasi wajib dipilih.")

        if not verifikasi_id:
            raise ValueError("Data verifikasi operasi tidak ditemukan.")

        if not pegawai_id:
            raise ValueError("Perawat pengirim wajib dipilih.")

        if not waktu_serah:
            raise ValueError("Tanggal dan jam serah terima wajib diisi.")

        # ====================================================
        # 2. KONEKSI DATABASE
        # ====================================================

        conn = get_db()
        cur = conn.cursor()

        # ====================================================
        # 3. LOCK HEADER SERAH TERIMA
        # ====================================================

        cur.execute("""
            SELECT
                ok_serah_terima_id,
                ok_rencana_operasi_id
            FROM ok_serah_terima_trx
            WHERE ok_serah_terima_id = %s
            FOR UPDATE
        """, (serah_terima_id,))

        transaksi = cur.fetchone()

        if not transaksi:
            raise ValueError(
                "Data serah terima yang akan diperbarui tidak ditemukan."
            )

        serah_terima_id_db = transaksi[0]
        order_id_db = transaksi[1]

        # Pastikan transaksi tidak tertukar dengan order lain
        if int(order_id_db) != int(order_id):
            raise ValueError(
                "Rencana operasi tidak sesuai dengan transaksi serah terima."
            )

        # ====================================================
        # 4. LOCK DAN VALIDASI ORDER OPERASI
        # ====================================================

        cur.execute("""
            SELECT
                o.ok_rencana_operasi_id,
                o.status
            FROM ok_rencana_operasi_trx o
            WHERE o.ok_rencana_operasi_id = %s
            FOR UPDATE
        """, (order_id_db,))

        order = cur.fetchone()

        if not order:
            raise ValueError("Rencana operasi tidak ditemukan.")

        status_order = str(order[1] or "").strip().upper()

        if status_order not in ("VERIFIKASI", "TERVERIFIKASI"):
            raise ValueError(
                "Rencana operasi belum berstatus verifikasi."
            )

        # ====================================================
        # 5. VALIDASI VERIFIKASI
        # ====================================================

        cur.execute("""
            SELECT ok_verifikasi_id
            FROM ok_verifikasi_rencana_operasi
            WHERE ok_verifikasi_id = %s
              AND ok_rencana_operasi_id = %s
              AND UPPER(TRIM(status)) = 'VERIFIKASI'
            LIMIT 1
        """, (verifikasi_id, order_id_db))

        if not cur.fetchone():
            raise ValueError(
                "Data verifikasi tidak sesuai dengan rencana operasi."
            )

        # ====================================================
        # 6. VALIDASI PEGAWAI PENGIRIM
        # ====================================================

        cur.execute("""
            SELECT pegawai_id
            FROM pegawai_mst
            WHERE pegawai_id = %s
            LIMIT 1
        """, (pegawai_id,))

        if not cur.fetchone():
            raise ValueError("Pegawai pengirim tidak ditemukan.")

        # ====================================================
        # 7. VALIDASI DATA DETAIL
        # ====================================================

        persiapan = payload.get("persiapan") or []
        anatomi = payload.get("anatomi") or []
        penunjang = payload.get("penunjang") or []
        alat = payload.get("alat") or []

        kode_persiapan_valid = {
            "identitas",
            "consent_operasi",
            "consent_anestesi",
            "puasa",
            "akses_iv",
            "persiapan_kulit",
            "alergi",
            "perhiasan",
            "penunjang"
        }

        for item in persiapan:

            kode = item.get("kode_persiapan")

            if kode not in kode_persiapan_valid:
                raise ValueError(
                    f"Kode persiapan tidak valid: {kode}"
                )

        jenis_alat_valid = {
            "infus",
            "oksigen",
            "kateter",
            "drain",
            "lainnya"
        }

        for item in alat:

            jenis = item.get("jenis_alat")

            if jenis not in jenis_alat_valid:
                raise ValueError(
                    f"Jenis alat tidak valid: {jenis}"
                )

        # Validasi referensi penunjang
        for item in penunjang:

            lab_order_id = item.get("lab_order_id")
            radiologi_order_id = item.get("radiologi_order_id")

            if bool(lab_order_id) == bool(radiologi_order_id):
                raise ValueError(
                    "Referensi penunjang harus berupa satu order LAB "
                    "atau satu order radiologi."
                )

        # ====================================================
        # 8. UPDATE HEADER SERAH TERIMA
        # ====================================================

        kondisi = payload.get("kondisi_klinis") or {}
        catatan = payload.get("catatan") or {}

        cur.execute("""
            UPDATE ok_serah_terima_trx
            SET
                ok_verifikasi_id = %s,

                td_sistolik = %s,
                td_diastolik = %s,
                nadi = %s,
                respirasi = %s,
                suhu = %s,
                spo2 = %s,
                skala_nyeri = %s,

                kesadaran_id = %s,
                kondisi_umum_id = %s,

                alat_lainnya = %s,
                keluhan_khusus = %s,
                obat_terakhir = %s,
                catatan_tambahan = %s,

                pegawai_pengirim_id = %s,
                users_id = %s,
                tanggal_serah_terima = %s

            WHERE ok_serah_terima_id = %s
        """, (

            verifikasi_id,

            kondisi.get("td_sistolik") or None,
            kondisi.get("td_diastolik") or None,
            kondisi.get("nadi") or None,
            kondisi.get("respirasi") or None,
            kondisi.get("suhu") or None,
            kondisi.get("spo2") or None,
            kondisi.get("skala_nyeri") or None,

            kondisi.get("kesadaran_id") or None,
            kondisi.get("kondisi_umum_id") or None,

            payload.get("alat_lainnya") or None,
            catatan.get("keluhan") or None,
            catatan.get("obat_terakhir") or None,
            catatan.get("catatan_tambahan") or None,

            pegawai_id,
            users_id,
            waktu_serah,

            serah_terima_id_db
        ))

        # ====================================================
        # 9. HAPUS DETAIL LAMA
        # ====================================================

        cur.execute("""
            DELETE FROM ok_serah_terima_persiapan_detail
            WHERE ok_serah_terima_id = %s
        """, (serah_terima_id_db,))

        cur.execute("""
            DELETE FROM ok_serah_terima_anatomi_detail
            WHERE ok_serah_terima_id = %s
        """, (serah_terima_id_db,))

        cur.execute("""
            DELETE FROM ok_serah_terima_penunjang_detail
            WHERE ok_serah_terima_id = %s
        """, (serah_terima_id_db,))

        cur.execute("""
            DELETE FROM ok_serah_terima_alat_detail
            WHERE ok_serah_terima_id = %s
        """, (serah_terima_id_db,))

        # ====================================================
        # 10. INSERT ULANG DETAIL PERSIAPAN
        # ====================================================

        for item in persiapan:

            cur.execute("""
                INSERT INTO ok_serah_terima_persiapan_detail (
                    ok_serah_terima_id,
                    kode_persiapan,
                    status
                )
                VALUES (%s, %s, %s)
            """, (
                serah_terima_id_db,
                item["kode_persiapan"],
                bool(item.get("status", False))
            ))

        # ====================================================
        # 11. INSERT ULANG DETAIL ANATOMI
        # ====================================================

        for item in anatomi:

            gambar_id = item.get("ok_anatomi_gambar_id")

            if not gambar_id:
                raise ValueError(
                    "ID gambar anatomi tidak ditemukan."
                )

            cur.execute("""
                SELECT
                    gambar_nama,
                    gambar_file
                FROM ok_anatomi_gambar_mst
                WHERE ok_anatomi_gambar_id = %s
                LIMIT 1
            """, (gambar_id,))

            gambar = cur.fetchone()

            if not gambar or not gambar[1]:
                raise ValueError(
                    f"Gambar anatomi ID {gambar_id} tidak ditemukan."
                )

            gambar_nama = gambar[0]
            gambar_url = "/static/" + gambar[1].lstrip("/")

            cur.execute("""
                INSERT INTO ok_serah_terima_anatomi_detail (
                    ok_serah_terima_id,
                    ok_anatomi_gambar_id,
                    gambar_url,
                    gambar_nama,
                    koordinat_x,
                    koordinat_y,
                    struktur_anatomi,
                    sisi_tubuh,
                    lokasi_keterangan,
                    catatan
                )
                VALUES (
                    %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s
                )
            """, (
                serah_terima_id_db,
                gambar_id,
                gambar_url,
                gambar_nama,
                item.get("koordinat_x"),
                item.get("koordinat_y"),
                item.get("struktur_anatomi"),
                item.get("sisi_tubuh"),
                item.get("lokasi_keterangan"),
                item.get("catatan")
            ))

        # ====================================================
        # 12. INSERT ULANG DETAIL PENUNJANG
        # ====================================================

        for item in penunjang:

            lab_order_id = item.get("lab_order_id")
            radiologi_order_id = item.get("radiologi_order_id")

            cur.execute("""
                INSERT INTO ok_serah_terima_penunjang_detail (
                    ok_serah_terima_id,
                    lab_order_id,
                    radiologi_order_id
                )
                VALUES (%s, %s, %s)
            """, (
                serah_terima_id_db,
                lab_order_id or None,
                radiologi_order_id or None
            ))

        # ====================================================
        # 13. INSERT ULANG DETAIL ALAT
        # ====================================================

        for item in alat:

            cur.execute("""
                INSERT INTO ok_serah_terima_alat_detail (
                    ok_serah_terima_id,
                    jenis_alat,
                    keterangan,
                    status
                )
                VALUES (%s, %s, %s, %s)
            """, (
                serah_terima_id_db,
                item["jenis_alat"],
                item.get("keterangan"),
                bool(item.get("status", False))
            ))

        # ====================================================
        # 14. COMMIT
        # ====================================================

        conn.commit()

        return jsonify({
            "success": True,
            "msg": "Data serah terima pasien berhasil diperbarui.",
            "data": {
                "ok_serah_terima_id": serah_terima_id_db,
                "ok_rencana_operasi_id": order_id_db
            }
        }), 200

    except ValueError as e:

        if conn:
            conn.rollback()

        return jsonify({
            "success": False,
            "msg": str(e)
        }), 400

    except Exception as e:

        if conn:
            conn.rollback()

        print(
            "[ERROR UPDATE SERAH TERIMA BEDAH CENTRAL]:",
            e
        )

        return jsonify({
            "success": False,
            "msg": "Terjadi kesalahan saat memperbarui serah terima pasien.",
            "detail": str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()



# ============================================================
# BEDAH CENTRAL - GET DETAIL PENERIMAAN PASIEN
#
# LOGIKA:
# 1. Cek transaksi penerimaan terlebih dahulu.
# 2. Jika ada, ambil header + checklist penerimaan.
# 3. Jika belum ada, ambil data pengiriman dari ruangan.
#
# Endpoint:
# GET /api/soap/bedah-central/penerimaan/detail/<order_id>
# ============================================================

@soap_api.route(
    "/api/soap/bedah-central/penerimaan/detail/<int:order_id>",
    methods=["GET"]
)
def get_detail_penerimaan_pasien_bedah_central(order_id):

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        # ====================================================
        # 1. CEK TRANSAKSI PENERIMAAN
        # ====================================================

        cur.execute("""
            SELECT
                p.ok_penerimaan_id,
                p.ok_rencana_operasi_id,
                p.ok_serah_terima_id,
                p.ok_verifikasi_id,
                p.pegawai_penerima_id,
                p.nama_petugas_penerima,
                p.tanggal_penerimaan,
                p.catatan_penerimaan,
                p.status_penerimaan,
                p.created_at,
                p.updated_at

            FROM ok_penerimaan_pasien_trx p

            WHERE p.ok_rencana_operasi_id = %s

            LIMIT 1
        """, (order_id,))

        row_penerimaan = cur.fetchone()

        penerimaan = None
        checklist = []

        # ====================================================
        # 2. JIKA TRANSAKSI PENERIMAAN SUDAH ADA
        # ====================================================

        if row_penerimaan:

            (
                penerimaan_id,
                rencana_id,
                serah_terima_id,
                verifikasi_id,
                pegawai_penerima_id,
                nama_petugas_penerima,
                tanggal_penerimaan,
                catatan_penerimaan,
                status_penerimaan,
                created_at,
                updated_at
            ) = row_penerimaan

            # -----------------------------------------------
            # AMBIL DETAIL CHECKLIST
            # -----------------------------------------------

            cur.execute("""
                SELECT
                    ok_penerimaan_detail_id,
                    kode_pemeriksaan,
                    nama_pemeriksaan,
                    wajib,
                    status_pemeriksaan,
                    catatan

                FROM ok_penerimaan_pasien_detail_trx

                WHERE ok_penerimaan_id = %s

                ORDER BY ok_penerimaan_detail_id
            """, (penerimaan_id,))

            checklist = [
                {
                    "ok_penerimaan_detail_id": r[0],
                    "kode_pemeriksaan": r[1],
                    "nama_pemeriksaan": r[2],
                    "wajib": bool(r[3]),
                    "status_pemeriksaan": r[4],
                    "catatan": r[5]
                }
                for r in cur.fetchall()
            ]

            penerimaan = {
                "ok_penerimaan_id": penerimaan_id,
                "ok_rencana_operasi_id": rencana_id,
                "ok_serah_terima_id": serah_terima_id,
                "ok_verifikasi_id": verifikasi_id,

                "pegawai_penerima_id": pegawai_penerima_id,
                "nama_petugas_penerima": nama_petugas_penerima,

                "tanggal_penerimaan": (
                    tanggal_penerimaan.isoformat(sep=" ")
                    if tanggal_penerimaan else None
                ),

                "catatan_penerimaan": catatan_penerimaan,
                "status_penerimaan": status_penerimaan,

                "created_at": (
                    created_at.isoformat(sep=" ")
                    if created_at else None
                ),

                "updated_at": (
                    updated_at.isoformat(sep=" ")
                    if updated_at else None
                ),

                "checklist": checklist
            }

        # ====================================================
        # 3. AMBIL DATA PENGIRIMAN DARI RUANGAN
        #
        # Data ini tetap diambil baik transaksi penerimaan
        # sudah ada maupun belum ada.
        # ====================================================

        cur.execute("""
            SELECT
                st.ok_serah_terima_id,
                st.ok_rencana_operasi_id,
                st.ok_verifikasi_id,

                st.td_sistolik,
                st.td_diastolik,
                st.nadi,
                st.respirasi,
                st.suhu,
                st.spo2,
                st.skala_nyeri,

                st.kesadaran_id,
                st.kondisi_umum_id,

                st.alat_lainnya,
                st.keluhan_khusus,
                st.obat_terakhir,
                st.catatan_tambahan,

                st.pegawai_pengirim_id,
                pg.nama_lengkap AS pegawai_pengirim_nama,

                st.tanggal_serah_terima

            FROM ok_serah_terima_trx st

            LEFT JOIN pegawai_mst pg
                ON pg.pegawai_id = st.pegawai_pengirim_id

            WHERE st.ok_rencana_operasi_id = %s

            ORDER BY st.ok_serah_terima_id DESC
            LIMIT 1

        """, (order_id,))

        row_serah = cur.fetchone()

        # ====================================================
        # 4. VALIDASI DATA PENGIRIMAN
        # ====================================================

        if not row_serah:

            return jsonify({
                "success": True,
                "exists": False,
                "penerimaan_exists": bool(penerimaan),
                "source": None,
                "data": None,
                "msg": "Belum ada transaksi pengiriman pasien dari ruangan."
            }), 200

        (
            serah_terima_id,
            rencana_id,
            verifikasi_id,

            td_sistolik,
            td_diastolik,
            nadi,
            respirasi,
            suhu,
            spo2,
            skala_nyeri,

            kesadaran_id,
            kondisi_umum_id,

            alat_lainnya,
            keluhan,
            obat_terakhir,
            catatan_tambahan,

            pegawai_id,
            pegawai_nama,
            tanggal_serah

        ) = row_serah

        # ====================================================
        # AMBIL NOMOR PERENCANAAN OPERASI
        # ====================================================

        cur.execute("""
            SELECT ok_nomor_rencana
            FROM ok_rencana_operasi_trx
            WHERE ok_rencana_operasi_id = %s
            LIMIT 1
        """, (rencana_id,))

        row_nomor_rencana = cur.fetchone()

        nomor_rencana = (
            row_nomor_rencana[0]
            if row_nomor_rencana and row_nomor_rencana[0]
            else "-"
        )

        # ====================================================
        # 5. DETAIL PERSIAPAN
        # ====================================================

        cur.execute("""
            SELECT
                ok_serah_terima_persiapan_id,
                kode_persiapan,
                status

            FROM ok_serah_terima_persiapan_detail

            WHERE ok_serah_terima_id = %s

            ORDER BY ok_serah_terima_persiapan_id
        """, (serah_terima_id,))

        persiapan = [
            {
                "ok_serah_terima_persiapan_id": r[0],
                "kode_persiapan": r[1],
                "status": bool(r[2])
            }
            for r in cur.fetchall()
        ]

        # ====================================================
        # 6. DETAIL ANATOMI
        # ====================================================

        cur.execute("""
            SELECT
                ok_serah_terima_anatomi_id,
                ok_anatomi_gambar_id,
                gambar_url,
                gambar_nama,
                koordinat_x,
                koordinat_y,
                struktur_anatomi,
                sisi_tubuh,
                lokasi_keterangan,
                catatan

            FROM ok_serah_terima_anatomi_detail

            WHERE ok_serah_terima_id = %s

            ORDER BY ok_serah_terima_anatomi_id
        """, (serah_terima_id,))

        anatomi = [
            {
                "ok_serah_terima_anatomi_id": r[0],
                "ok_anatomi_gambar_id": r[1],
                "gambar_url": r[2],
                "gambar_nama": r[3],

                "koordinat_x": (
                    float(r[4]) if r[4] is not None else None
                ),

                "koordinat_y": (
                    float(r[5]) if r[5] is not None else None
                ),

                "struktur_anatomi": r[6],
                "sisi_tubuh": r[7],
                "lokasi_keterangan": r[8],
                "catatan": r[9]
            }
            for r in cur.fetchall()
        ]

        # ====================================================
        # 7. DETAIL PENUNJANG
        # ====================================================
        
        cur.execute("""
            SELECT
                p.ok_serah_terima_penunjang_id,
                p.lab_order_id,
                p.radiologi_order_id,
        
                lab.nomor_order_lab,
                rad.nomor_order_radiologi
        
            FROM ok_serah_terima_penunjang_detail p
        
            LEFT JOIN lab_order_trx lab
                ON lab.lab_order_id = p.lab_order_id
        
            LEFT JOIN radiologi_order_trx rad
                ON rad.radiologi_order_id = p.radiologi_order_id
        
            WHERE p.ok_serah_terima_id = %s
        
            ORDER BY p.ok_serah_terima_penunjang_id
        """, (serah_terima_id,))
        
        penunjang = [
            {
                "ok_serah_terima_penunjang_id": r[0],
                "lab_order_id": r[1],
                "radiologi_order_id": r[2],
                "nomor_order_lab": r[3],
                "nomor_order_radiologi": r[4]
            }
            for r in cur.fetchall()
        ]

        # ====================================================
        # 8. DETAIL ALAT
        # ====================================================

        cur.execute("""
            SELECT
                ok_serah_terima_alat_id,
                jenis_alat,
                keterangan,
                status

            FROM ok_serah_terima_alat_detail

            WHERE ok_serah_terima_id = %s

            ORDER BY ok_serah_terima_alat_id
        """, (serah_terima_id,))

        alat = [
            {
                "ok_serah_terima_alat_id": r[0],
                "jenis_alat": r[1],
                "keterangan": r[2],
                "status": bool(r[3])
            }
            for r in cur.fetchall()
        ]

        # ====================================================
        # 9. SUSUN DATA PENGIRIMAN
        # ====================================================

        data = {

            "ok_serah_terima_id": serah_terima_id,
            "ok_rencana_operasi_id": rencana_id,
            "ok_nomor_rencana": nomor_rencana,
            "ok_verifikasi_id": verifikasi_id,

            "kondisi_klinis": {
                "td_sistolik": td_sistolik,
                "td_diastolik": td_diastolik,
                "nadi": nadi,
                "respirasi": respirasi,

                "suhu": (
                    float(suhu) if suhu is not None else None
                ),

                "spo2": spo2,
                "skala_nyeri": skala_nyeri,
                "kesadaran_id": kesadaran_id,
                "kondisi_umum_id": kondisi_umum_id
            },

            "persiapan": persiapan,
            "anatomi": anatomi,
            "penunjang": penunjang,
            "alat": alat,

            "alat_lainnya": alat_lainnya,

            "catatan": {
                "keluhan": keluhan,
                "obat_terakhir": obat_terakhir,
                "catatan_tambahan": catatan_tambahan
            },

            "pegawai_pengirim_id": pegawai_id,
            "pegawai_pengirim_nama": pegawai_nama,

            "tanggal_serah_terima": (
                tanggal_serah.isoformat(sep=" ")
                if tanggal_serah else None
            ),

            # DATA PENERIMAAN JIKA SUDAH ADA
            "penerimaan": penerimaan

        }

        # ====================================================
        # 10. RESPONSE FINAL
        # ====================================================

        return jsonify({
            "success": True,

            # Transaksi pengiriman ditemukan
            "exists": True,

            # Status transaksi penerimaan
            "penerimaan_exists": bool(penerimaan),

            # PENERIMAAN = sudah ada transaksi penerimaan
            # PENGIRIMAN = belum ada transaksi penerimaan
            "source": (
                "PENERIMAAN"
                if penerimaan
                else "PENGIRIMAN"
            ),

            "data": data

        }), 200

    except Exception as e:

        if conn:
            conn.rollback()

        print(
            "[ERROR GET PENERIMAAN PASIEN BEDAH CENTRAL]:",
            e
        )

        return jsonify({
            "success": False,
            "exists": False,
            "penerimaan_exists": False,
            "source": None,
            "data": None,
            "msg": "Gagal mengambil data penerimaan pasien.",
            "detail": str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()


# ============================================================
# BEDAH CENTRAL - GET MASTER CHECKLIST PENERIMAAN PASIEN
# ============================================================

@soap_api.route(
    "/api/soap/bedah-central/penerimaan/master-checklist",
    methods=["GET"]
)
def get_master_checklist_penerimaan_bedah_central():

    conn = None
    cur = None

    try:
        conn = get_db()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                ok_penerimaan_checklist_id,
                kode_pemeriksaan,
                nama_pemeriksaan,
                wajib,
                urutan

            FROM public.ok_penerimaan_checklist_mst

            WHERE aktif = TRUE

            ORDER BY urutan ASC,
                     ok_penerimaan_checklist_id ASC
        """)

        rows = cur.fetchall()

        checklist = [
            {
                "ok_penerimaan_checklist_id": row[0],
                "kode_pemeriksaan": row[1],
                "nama_pemeriksaan": row[2],
                "wajib": row[3],
                "urutan": row[4]
            }
            for row in rows
        ]

        return jsonify({
            "success": True,
            "msg": "Master checklist penerimaan berhasil diambil.",
            "total": len(checklist),
            "data": checklist
        }), 200

    except Exception as e:

        print(
            "[ERROR MASTER CHECKLIST PENERIMAAN OK]:",
            e
        )

        return jsonify({
            "success": False,
            "msg": "Gagal mengambil master checklist penerimaan.",
            "detail": str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()



# ============================================================
# BEDAH CENTRAL - SIMPAN PENERIMAAN PASIEN OK
#
# 1. Validasi transaksi serah terima.
# 2. Simpan/update header penerimaan.
# 3. Simpan ulang detail checklist.
# 4. Update status serah terima menjadi SUDAH DITERIMA.
# 5. Seluruh proses dalam satu transaksi database.
# ============================================================

@soap_api.route(
    "/api/soap/bedah-central/penerimaan/simpan/<int:serah_terima_id>",
    methods=["POST"]
)
def simpan_penerimaan_pasien_bedah_central(serah_terima_id):

    conn = None
    cur = None

    try:

        payload = request.get_json(silent=True) or {}

        # ====================================================
        # 1. VALIDASI PAYLOAD
        # ====================================================

        rencana_id = payload.get("ok_rencana_operasi_id")
        verifikasi_id = payload.get("ok_verifikasi_id")
        pegawai_id = payload.get("pegawai_penerima_id")
        nama_petugas = (payload.get("nama_petugas_penerima") or "").strip()
        tanggal_penerimaan = payload.get("tanggal_penerimaan")
        catatan_penerimaan = payload.get("catatan_penerimaan")
        status_penerimaan = payload.get("status_penerimaan")
        checklist = payload.get("checklist") or []

        if not rencana_id:
            raise ValueError("ID rencana operasi wajib diisi.")

        if not nama_petugas:
            raise ValueError("Nama petugas penerima wajib diisi.")

        if not tanggal_penerimaan:
            raise ValueError("Tanggal penerimaan wajib diisi.")

        if not pegawai_id:
            raise ValueError("Pegawai penerima wajib dipilih.")

        if status_penerimaan != "DITERIMA":
            raise ValueError("Status penerimaan tidak valid.")

        if not isinstance(checklist, list) or not checklist:
            raise ValueError("Checklist penerimaan belum diisi.")

        conn = get_db()
        cur = conn.cursor()

        # ====================================================
        # 2. VALIDASI TRANSAKSI SERAH TERIMA
        # ====================================================

        cur.execute("""
            SELECT
                ok_serah_terima_id,
                ok_rencana_operasi_id,
                ok_verifikasi_id,
                status

            FROM public.ok_serah_terima_trx

            WHERE ok_serah_terima_id = %s
            FOR UPDATE
        """, (serah_terima_id,))

        serah = cur.fetchone()

        if not serah:
            raise ValueError("Transaksi serah terima tidak ditemukan.")

        serah_id_db = serah[0]
        rencana_id_db = serah[1]
        verifikasi_id_db = serah[2]
        status_serah = serah[3]

        if int(rencana_id_db) != int(rencana_id):
            raise ValueError(
                "Rencana operasi tidak sesuai dengan transaksi serah terima."
            )

        if verifikasi_id and verifikasi_id_db:
            if int(verifikasi_id) != int(verifikasi_id_db):
                raise ValueError(
                    "Data verifikasi tidak sesuai dengan serah terima."
                )

        if status_serah == "SUDAH DITERIMA":
            raise ValueError(
                "Pasien sudah dikonfirmasi diterima di Kamar Operasi."
            )

        # ====================================================
        # 3. VALIDASI CHECKLIST BERDASARKAN MASTER
        # ====================================================

        checklist_valid = []
        kode_diproses = set()

        for item in checklist:

            kode = (item.get("kode_pemeriksaan") or "").strip()
            status = (item.get("status_pemeriksaan") or "").strip()
            catatan = (item.get("catatan") or "").strip()

            if not kode:
                raise ValueError("Kode pemeriksaan checklist tidak valid.")

            if kode in kode_diproses:
                raise ValueError(
                    f"Checklist {kode} dikirim lebih dari satu kali."
                )

            kode_diproses.add(kode)

            # Ambil aturan wajib/opsional dari master database.
            # Jangan menggunakan nilai "wajib" dari browser sebagai acuan.
            cur.execute("""
                SELECT
                    kode_pemeriksaan,
                    nama_pemeriksaan,
                    wajib
                FROM public.ok_penerimaan_checklist_mst
                WHERE kode_pemeriksaan = %s
                  AND aktif = TRUE
            """, (kode,))

            master = cur.fetchone()

            if not master:
                raise ValueError(
                    f"Master checklist {kode} tidak ditemukan atau tidak aktif."
                )

            kode_db, nama_db, wajib_db = master

            # Status yang diperbolehkan jika petugas memilih jawaban.
            status_diizinkan = ("SUDAH", "BELUM", "TIDAK BERLAKU")

            if wajib_db:
                # Checklist wajib harus dipilih dan harus SUDAH.
                if not status:
                    raise ValueError(
                        f"Pemeriksaan {nama_db} wajib diisi."
                    )

                if status not in status_diizinkan:
                    raise ValueError(
                        f"Status pemeriksaan {kode_db} tidak valid."
                    )

                if status != "SUDAH":
                    raise ValueError(
                        f"Pemeriksaan wajib {nama_db} harus berstatus SUDAH."
                    )

            else:
                # Checklist opsional boleh tidak dipilih.
                # Simpan status kosong sebagai TIDAK BERLAKU agar sesuai
                # dengan batasan status dan tetap tercatat di detail.
                if not status:
                    status = "TIDAK BERLAKU"
                elif status not in status_diizinkan:
                    raise ValueError(
                        f"Status pemeriksaan {kode_db} tidak valid."
                    )

            checklist_valid.append({
                "kode": kode_db,
                "nama": nama_db,
                "wajib": wajib_db,
                "status": status,
                "catatan": catatan
            })

        # Pastikan seluruh master aktif sudah dikirim.
        cur.execute("""
            SELECT kode_pemeriksaan, nama_pemeriksaan
            FROM public.ok_penerimaan_checklist_mst
            WHERE aktif = TRUE
        """)

        master_aktif = cur.fetchall()

        kode_aktif = {row[0] for row in master_aktif}

        kode_kirim = {item["kode"] for item in checklist_valid}

        belum_dikirim = kode_aktif - kode_kirim

        if belum_dikirim:
            raise ValueError(
                "Checklist belum lengkap: " +
                ", ".join(sorted(belum_dikirim))
            )

        # ====================================================
        # 4. CEK HEADER PENERIMAAN
        # ====================================================

        cur.execute("""
            SELECT ok_penerimaan_id

            FROM public.ok_penerimaan_pasien_trx

            WHERE ok_rencana_operasi_id = %s

            LIMIT 1
            FOR UPDATE
        """, (rencana_id_db,))

        row_penerimaan = cur.fetchone()

        if row_penerimaan:

            penerimaan_id = row_penerimaan[0]

            cur.execute("""
                UPDATE public.ok_penerimaan_pasien_trx
                SET
                    ok_serah_terima_id = %s,
                    ok_verifikasi_id = %s,
                    pegawai_penerima_id = %s,
                    nama_petugas_penerima = %s,
                    tanggal_penerimaan = %s,
                    catatan_penerimaan = %s,
                    status_penerimaan = 'DITERIMA',
                    updated_at = CURRENT_TIMESTAMP

                WHERE ok_penerimaan_id = %s
            """, (
                serah_id_db,
                verifikasi_id_db,
                pegawai_id,
                nama_petugas,
                tanggal_penerimaan,
                catatan_penerimaan,
                penerimaan_id
            ))

            # Hapus detail lama sebelum memasukkan detail terbaru.
            cur.execute("""
                DELETE FROM public.ok_penerimaan_pasien_detail_trx
                WHERE ok_penerimaan_id = %s
            """, (penerimaan_id,))

        else:

            cur.execute("""
                INSERT INTO public.ok_penerimaan_pasien_trx (
                    ok_rencana_operasi_id,
                    ok_serah_terima_id,
                    ok_verifikasi_id,
                    pegawai_penerima_id,
                    nama_petugas_penerima,
                    tanggal_penerimaan,
                    catatan_penerimaan,
                    status_penerimaan,
                    created_at,
                    updated_at
                )
                VALUES (
                    %s, %s, %s, %s, %s,
                    %s, %s, 'DITERIMA',
                    CURRENT_TIMESTAMP,
                    CURRENT_TIMESTAMP
                )
                RETURNING ok_penerimaan_id
            """, (
                rencana_id_db,
                serah_id_db,
                verifikasi_id_db,
                pegawai_id,
                nama_petugas,
                tanggal_penerimaan,
                catatan_penerimaan
            ))

            penerimaan_id = cur.fetchone()[0]

        # ====================================================
        # 5. INSERT DETAIL CHECKLIST
        # ====================================================

        for item in checklist_valid:

            cur.execute("""
                INSERT INTO public.ok_penerimaan_pasien_detail_trx (
                    ok_penerimaan_id,
                    kode_pemeriksaan,
                    nama_pemeriksaan,
                    wajib,
                    status_pemeriksaan,
                    catatan
                )
                VALUES (%s, %s, %s, %s, %s, %s)
            """, (
                penerimaan_id,
                item["kode"],
                item["nama"],
                item["wajib"],
                item["status"],
                item["catatan"]
            ))

        # ====================================================
        # 6. UPDATE STATUS SERAH TERIMA
        # ====================================================

        cur.execute("""
            UPDATE public.ok_serah_terima_trx
            SET
                status = 'SUDAH DITERIMA'
            WHERE ok_serah_terima_id = %s
        """, (serah_id_db,))

        if cur.rowcount != 1:
            raise ValueError(
                "Gagal memperbarui status transaksi serah terima."
            )

        # ====================================================
        # 7. COMMIT
        # ====================================================

        conn.commit()

        return jsonify({
            "success": True,
            "msg": "Pasien berhasil diterima di Kamar Operasi.",
            "data": {
                "ok_penerimaan_id": penerimaan_id,
                "ok_serah_terima_id": serah_id_db,
                "ok_rencana_operasi_id": rencana_id_db,
                "status_penerimaan": "DITERIMA",
                "status_serah_terima": "SUDAH DITERIMA"
            }
        }), 200

    except ValueError as e:

        if conn:
            conn.rollback()

        return jsonify({
            "success": False,
            "msg": str(e)
        }), 400

    except Exception as e:

        if conn:
            conn.rollback()

        print(
            "[ERROR SIMPAN PENERIMAAN BEDAH CENTRAL]:",
            e
        )

        return jsonify({
            "success": False,
            "msg": "Terjadi kesalahan saat menyimpan penerimaan pasien.",
            "detail": str(e)
        }), 500

    finally:

        if cur:
            cur.close()

        if conn:
            conn.close()
