from datetime import datetime
from flask import Blueprint, jsonify, request, session
from extensions.db import get_db
from routes.api.rawat_inap.asuhan_keperawatan import ensure_asuhan_keperawatan_schema

transaksi_askep_api = Blueprint("transaksi_askep_api", __name__)

_TRANSAKSI_ASKEP_SCHEMA_READY = False
_PASIEN_EXTRA_COLS_CACHE = None

DETAIL_CATEGORIES = (
    "batas_karakteristik",
    "faktor_risiko",
    "faktor_berhubungan",
    "tanda_gejala",
    "kriteria_hasil",
    "implementasi",
)


def _to_int(val):
    if val in (None, "", "null", "undefined"):
        return None
    try:
        return int(val)
    except Exception:
        return None


def _fmt_dt(val, with_seconds=False):
    if not val:
        return "-"
    if isinstance(val, str):
        return val
    return val.strftime("%Y-%m-%d %H:%M:%S" if with_seconds else "%Y-%m-%d %H:%M")


def ensure_transaksi_askep_schema(cur):
    """Ensure normalized Askep transaction tables and Rawat Inap sidebar menu exist."""
    global _TRANSAKSI_ASKEP_SCHEMA_READY
    if _TRANSAKSI_ASKEP_SCHEMA_READY:
        return

    ensure_asuhan_keperawatan_schema(cur)

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS tr_askep_pengkajian (
            askep_id SERIAL PRIMARY KEY,
            no_pengkajian VARCHAR(40) NOT NULL UNIQUE,
            kunjungan_id INTEGER NOT NULL,
            kunjungan_inap_id INTEGER,
            pasien_id INTEGER NOT NULL,
            tanggal_pengkajian TIMESTAMP NOT NULL DEFAULT NOW(),
            pegawai_id INTEGER,
            ref_anamnesa_source VARCHAR(20),
            ref_anamnesa_id INTEGER,
            ref_fisik_source VARCHAR(20),
            ref_fisik_id INTEGER,
            diagnosa_keperawatan_id INTEGER REFERENCES askep_diagnosa_mst(diagnosa_keperawatan_id) ON DELETE SET NULL,
            tujuan_id INTEGER REFERENCES askep_tujuan_mst(id) ON DELETE SET NULL,
            intervensi_id INTEGER REFERENCES askep_intervensi_mst(id) ON DELETE SET NULL,
            catatan_pengkajian TEXT DEFAULT '',
            evaluasi_soap TEXT DEFAULT '',
            status_askep VARCHAR(30) DEFAULT 'AKTIF',
            users_id INTEGER,
            created_at TIMESTAMP DEFAULT NOW(),
            updated_at TIMESTAMP DEFAULT NOW()
        )
        """
    )

    cur.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_tr_askep_pengkajian_kunjungan
        ON tr_askep_pengkajian (kunjungan_id, pasien_id, tanggal_pengkajian DESC)
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS tr_askep_pengkajian_detail (
            id SERIAL PRIMARY KEY,
            askep_id INTEGER NOT NULL REFERENCES tr_askep_pengkajian(askep_id) ON DELETE CASCADE,
            kategori VARCHAR(40) NOT NULL,
            master_item_id INTEGER NOT NULL,
            UNIQUE (askep_id, kategori, master_item_id)
        )
        """
    )

    # Kolom Verifikasi & Penguncian Audit Trail
    for alter_sql in (
        "ALTER TABLE tr_askep_pengkajian ADD COLUMN IF NOT EXISTS status_verifikasi VARCHAR(40) NOT NULL DEFAULT 'DRAFT'",
        "ALTER TABLE tr_askep_pengkajian ADD COLUMN IF NOT EXISTS no_verifikasi VARCHAR(40)",
        "ALTER TABLE tr_askep_pengkajian ADD COLUMN IF NOT EXISTS tanggal_verifikasi TIMESTAMP",
        "ALTER TABLE tr_askep_pengkajian ADD COLUMN IF NOT EXISTS petugas_verifikasi_id INTEGER",
        "ALTER TABLE tr_askep_pengkajian ADD COLUMN IF NOT EXISTS petugas_verifikasi_nama VARCHAR(150)",
        "ALTER TABLE tr_askep_pengkajian ADD COLUMN IF NOT EXISTS mengetahui_pegawai_id INTEGER",
        "ALTER TABLE tr_askep_pengkajian ADD COLUMN IF NOT EXISTS mengetahui_nama VARCHAR(150)",
        "ALTER TABLE tr_askep_pengkajian ADD COLUMN IF NOT EXISTS keterangan_verifikasi TEXT DEFAULT ''",
        "ALTER TABLE tr_askep_pengkajian ADD COLUMN IF NOT EXISTS batal_verifikasi_at TIMESTAMP",
        "ALTER TABLE tr_askep_pengkajian ADD COLUMN IF NOT EXISTS batal_verifikasi_by VARCHAR(150)",
    ):
        cur.execute(alter_sql)

    # Auto-register / place menu "Transaksi Asuhan Keperawatan" under group "Transaksi" (Rawat Inap modul_id = 14)
    cur.execute("SAVEPOINT sp_trx_askep_menu")
    try:
        cur.execute(
            "SELECT menu_id, menu_group FROM menu_mst WHERE route = %s LIMIT 1",
            ("rawat_inap.transaksi_askep",),
        )
        existing_menu = cur.fetchone()
        if existing_menu:
            if (existing_menu[1] or "").strip().lower() != "transaksi":
                cur.execute(
                    """
                    UPDATE menu_mst
                    SET menu_group = 'Transaksi',
                        menu_nama = 'Transaksi Asuhan Keperawatan',
                        urut = 50
                    WHERE menu_id = %s
                    """,
                    (existing_menu[0],),
                )
        else:
            cur.execute(
                """
                INSERT INTO menu_mst (modul_id, menu_nama, route, icon, menu_group, urut)
                VALUES (14, %s, %s, %s, %s, %s)
                RETURNING menu_id
                """,
                (
                    "Transaksi Asuhan Keperawatan",
                    "rawat_inap.transaksi_askep",
                    "askep.png",
                    "Transaksi",
                    50,
                ),
            )
            row = cur.fetchone()
            if row:
                new_menu_id = row[0]
                cur.execute(
                    """
                    INSERT INTO role_menu_map (role_id, menu_id, can_view, can_add, can_edit, can_delete)
                    SELECT DISTINCT role_id, %s, TRUE, TRUE, TRUE, TRUE
                    FROM role_modul_map
                    WHERE modul_id = 14
                    ON CONFLICT (role_id, menu_id) DO NOTHING
                    """,
                    (new_menu_id,),
                )
        cur.execute(
            """
            UPDATE menu_mst
            SET urut = 90
            WHERE route = %s
              AND COALESCE(urut, 0) < 90
            """,
            ("rawat_inap.asuhan_keperawatan",),
        )
        cur.execute("RELEASE SAVEPOINT sp_trx_askep_menu")
    except Exception:
        cur.execute("ROLLBACK TO SAVEPOINT sp_trx_askep_menu")

    _TRANSAKSI_ASKEP_SCHEMA_READY = True


def _get_pasien_columns(cur):
    global _PASIEN_EXTRA_COLS_CACHE
    if _PASIEN_EXTRA_COLS_CACHE is not None:
        return _PASIEN_EXTRA_COLS_CACHE
    try:
        cur.execute(
            """
            SELECT column_name
            FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'pasien_mst'
            """
        )
        cols = {r[0] for r in cur.fetchall()}
        if cols:
            _PASIEN_EXTRA_COLS_CACHE = cols
            return cols
    except Exception:
        pass
    return {"nama_penanggung_jawab", "hp_penanggung_jawab"}


def _generate_no_pengkajian(cur):
    today_prefix = f"ASK-{datetime.now().strftime('%Y%m%d')}-"
    cur.execute(
        """
        SELECT no_pengkajian
        FROM tr_askep_pengkajian
        WHERE no_pengkajian LIKE %s
        ORDER BY askep_id DESC
        LIMIT 1
        """,
        (f"{today_prefix}%",),
    )
    last_row = cur.fetchone()
    seq = 1
    if last_row and last_row[0]:
        try:
            seq = int(str(last_row[0]).rsplit("-", 1)[-1]) + 1
        except Exception:
            seq = 1
    return f"{today_prefix}{seq:04d}"


# ============================================================
# 1. PENCARIAN PASIEN / KUNJUNGAN RAWAT INAP (LIVE EMR)
# ============================================================
@transaksi_askep_api.route("/api/rawat_inap/transaksi_askep/pasien/search", methods=["GET"])
def askep_search_pasien():
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    q = (request.args.get("q") or "").strip()
    limit = min(40, max(5, _to_int(request.args.get("limit")) or 20))

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_transaksi_askep_schema(cur)
        conn.commit()

        where_extra = ""
        params = []
        if q:
            where_extra = """
                AND (
                    k.nomor_kunjungan ILIKE %s
                    OR p.no_rm ILIKE %s
                    OR p.nama_lengkap ILIKE %s
                    OR COALESCE(r.ruangan_nama, '') ILIKE %s
                )
            """
            like_q = f"%{q}%"
            params.extend([like_q, like_q, like_q, like_q])

        params.append(limit)
        cur.execute(
            f"""
            SELECT
                k.kunjungan_id,
                k.kunjungan_inap_id,
                k.nomor_kunjungan,
                k.tanggal_kunjungan,
                p.pasien_id,
                p.no_rm,
                p.nama_lengkap,
                COALESCE(p.jenis_kelamin, '-'),
                COALESCE(k.umur, '-'),
                COALESCE(r.ruangan_nama, r2.ruangan_nama, '-'),
                COALESCE(k.status_antrian, '-'),
                COALESCE(km.kamar_kode, ''),
                COALESCE(bm.no_bed, '')
            FROM kunjungan_trx k
            JOIN pasien_mst p ON p.pasien_id = k.pasien_id
            LEFT JOIN kunjungan_inap_trx kit ON kit.kunjungan_inap_id = k.kunjungan_inap_id
            LEFT JOIN ruangan_mst r ON r.ruangan_id = kit.ruangan_id
            LEFT JOIN ruangan_mst r2 ON r2.ruangan_id = k.ruangan_id
            LEFT JOIN LATERAL (
                SELECT kamar_id, bed_id
                FROM kunjungan_inap_kamar_trx kkt
                WHERE kkt.kunjungan_inap_id = kit.kunjungan_inap_id
                  AND kkt.tanggal_keluar IS NULL
                ORDER BY kkt.tanggal_masuk DESC, kkt.kunjungan_kamar_id DESC
                LIMIT 1
            ) kk ON TRUE
            LEFT JOIN kamar_mst km ON km.kamar_id = kk.kamar_id
            LEFT JOIN bed_mst bm ON bm.bed_id = kk.bed_id
            WHERE k.batal_periksa_id IS NULL
              AND (k.kunjungan_inap_id IS NOT NULL OR COALESCE(k.status_antrian, '') ILIKE '%%RAWAT INAP%%')
              {where_extra}
            ORDER BY k.tanggal_kunjungan DESC, k.kunjungan_id DESC
            LIMIT %s
            """,
            tuple(params),
        )
        items = [
            {
                "kunjungan_id": r[0],
                "kunjungan_inap_id": r[1],
                "nomor_kunjungan": r[2] or "-",
                "tanggal_kunjungan": _fmt_dt(r[3]),
                "pasien_id": r[4],
                "no_rm": r[5] or "-",
                "nama_lengkap": r[6] or "-",
                "jenis_kelamin": r[7] or "-",
                "umur": r[8] or "-",
                "ruangan": f"{r[9]}{' (' + r[11] + ' / Bed ' + r[12] + ')' if r[11] and r[12] else ''}",
                "status_antrian": r[10] or "-",
            }
            for r in cur.fetchall()
        ]
        return jsonify({"success": True, "items": items})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "msg": str(e)}), 500
    finally:
        cur.close()
        conn.close()


# ============================================================
# 2. AMBIL DATA INTEGRASI REKAM MEDIS PASIEN (TANPA DUPLIKASI)
# ============================================================
@transaksi_askep_api.route("/api/rawat_inap/transaksi_askep/pasien/context/<int:kunjungan_id>", methods=["GET"])
def askep_pasien_context(kunjungan_id):
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_transaksi_askep_schema(cur)
        conn.commit()

        p_cols = _get_pasien_columns(cur)
        pj_selects = [
            "COALESCE(p.nama_penanggung_jawab, '')" if "nama_penanggung_jawab" in p_cols else "''",
            "COALESCE(p.nik_penanggung_jawab, p.identitas_penanggung_jawab, '')" if ("nik_penanggung_jawab" in p_cols and "identitas_penanggung_jawab" in p_cols) else ("COALESCE(p.nik_penanggung_jawab, '')" if "nik_penanggung_jawab" in p_cols else ("COALESCE(p.identitas_penanggung_jawab, '')" if "identitas_penanggung_jawab" in p_cols else "''")),
            "COALESCE(p.jk_penanggung_jawab, '')" if "jk_penanggung_jawab" in p_cols else "''",
            "COALESCE(p.hubungan_penanggung_jawab, '')" if "hubungan_penanggung_jawab" in p_cols else "''",
            "p.tgl_lahir_penanggung_jawab" if "tgl_lahir_penanggung_jawab" in p_cols else "NULL",
            "COALESCE(p.telp_penanggung_jawab, '')" if "telp_penanggung_jawab" in p_cols else "''",
            "COALESCE(p.hp_penanggung_jawab, '')" if "hp_penanggung_jawab" in p_cols else "''",
            "COALESCE(p.alamat_penanggung_jawab, '')" if "alamat_penanggung_jawab" in p_cols else "''",
        ]

        cur.execute(
            f"""
            SELECT
                k.kunjungan_id,
                k.kunjungan_inap_id,
                k.nomor_kunjungan,
                k.tanggal_kunjungan,
                p.pasien_id,
                p.no_rm,
                p.nama_lengkap,
                COALESCE(k.umur, '-'),
                COALESCE(p.jenis_kelamin, '-'),
                COALESCE(r.ruangan_nama, r2.ruangan_nama, '-'),
                COALESCE(ag.nama_agama, '-'),
                COALESCE(p.alamat, '-'),
                COALESCE(sp.nama_status, '-'),
                COALESCE(km.kamar_kode, ''),
                COALESCE(bm.no_bed, ''),
                {', '.join(pj_selects)}
            FROM kunjungan_trx k
            JOIN pasien_mst p ON p.pasien_id = k.pasien_id
            LEFT JOIN kunjungan_inap_trx kit ON kit.kunjungan_inap_id = k.kunjungan_inap_id
            LEFT JOIN ruangan_mst r ON r.ruangan_id = kit.ruangan_id
            LEFT JOIN ruangan_mst r2 ON r2.ruangan_id = k.ruangan_id
            LEFT JOIN agama_mst ag ON ag.agama_id = p.agama_id
            LEFT JOIN statusperkawinan_mst sp ON sp.statusperkawinan_id = p.statusperkawinan_id
            LEFT JOIN LATERAL (
                SELECT kamar_id, bed_id
                FROM kunjungan_inap_kamar_trx kkt
                WHERE kkt.kunjungan_inap_id = kit.kunjungan_inap_id
                  AND kkt.tanggal_keluar IS NULL
                ORDER BY kkt.tanggal_masuk DESC, kkt.kunjungan_kamar_id DESC
                LIMIT 1
            ) kk ON TRUE
            LEFT JOIN kamar_mst km ON km.kamar_id = kk.kamar_id
            LEFT JOIN bed_mst bm ON bm.bed_id = kk.bed_id
            WHERE k.kunjungan_id = %s
            """,
            (kunjungan_id,),
        )
        vrow = cur.fetchone()
        if not vrow:
            return jsonify({"success": False, "msg": "Data kunjungan tidak ditemukan"}), 404

        ruangan_full = vrow[9] or "-"
        if vrow[13] and vrow[14]:
            ruangan_full = f"{ruangan_full} ({vrow[13]} / Bed {vrow[14]})"

        identitas = {
            "kunjungan_id": vrow[0],
            "kunjungan_inap_id": vrow[1],
            "no_pendaftaran": vrow[2] or "-",
            "tgl_pendaftaran": _fmt_dt(vrow[3]),
            "pasien_id": vrow[4],
            "no_rm": vrow[5] or "-",
            "nama_pasien": vrow[6] or "-",
            "umur": vrow[7] or "-",
            "jenis_kelamin": vrow[8] or "-",
            "ruangan": ruangan_full,
            "agama": vrow[10] or "-",
            "alamat_pasien": vrow[11] or "-",
            "status_perkawinan": vrow[12] or "-",
        }

        penanggung_jawab = {
            "nama": vrow[15] or "-",
            "no_identitas": vrow[16] or "-",
            "jenis_kelamin": vrow[17] or "-",
            "hubungan_keluarga": vrow[18] or "-",
            "tanggal_lahir": str(vrow[19]) if vrow[19] else "-",
            "no_telepon": vrow[20] or vrow[21] or "-",
            "no_mobile": vrow[21] or "-",
            "alamat": vrow[22] or "-",
        }

        # -----------------------------------------------------
        # RIWAYAT ANAMNESA (ASESMEN AWAL + SOAP — LIVE JOIN)
        # -----------------------------------------------------
        riwayat_anamnesa = []
        cur.execute(
            """
            SELECT
                asesmen_id,
                tanggal_asesmen,
                COALESCE(keluhan_utama, ''),
                COALESCE(riwayat_penyakit_sekarang, ''),
                COALESCE(riwayat_penyakit_dahulu, ''),
                COALESCE(riwayat_penyakit_keluarga, ''),
                COALESCE(riwayat_alergi, ''),
                COALESCE(detail_alergi, ''),
                COALESCE(riwayat_pengobatan, '')
            FROM asesmen_awal_rj_trx
            WHERE kunjungan_id = %s
            ORDER BY asesmen_id DESC
            """,
            (kunjungan_id,),
        )
        for r in cur.fetchall():
            alergi = f"{r[6]} ({r[7]})" if r[6] and r[7] else (r[6] or r[7] or "-")
            riwayat_anamnesa.append({
                "source": "asesmen_awal",
                "ref_id": r[0],
                "sumber_label": f"Asesmen Awal #{r[0]}",
                "tanggal": _fmt_dt(r[1]),
                "keluhan_utama": r[2] or "-",
                "keluhan_tambahan": r[3] or "-",
                "riwayat_terdahulu": r[4] or "-",
                "riwayat_keluarga": r[5] or "-",
                "riwayat_imunisasi": "-",
                "alergi_obat": alergi,
                "alergi_makanan": r[8] or "-",
            })

        cur.execute(
            """
            SELECT
                s.soap_id,
                s.tanggal_soap,
                COALESCE(sa.anamnesa, ''),
                COALESCE(sa.alergi_obat, ''),
                COALESCE(sa.alergi_makanan, '')
            FROM soap_trx s
            JOIN soap_anamnesa_trx sa ON sa.soap_id = s.soap_id
            WHERE s.kunjungan_id = %s
              AND (
                  COALESCE(TRIM(sa.anamnesa), '') <> ''
                  OR COALESCE(TRIM(sa.alergi_obat), '') <> ''
                  OR COALESCE(TRIM(sa.alergi_makanan), '') <> ''
              )
            ORDER BY s.tanggal_soap DESC, s.soap_id DESC
            """,
            (kunjungan_id,),
        )
        for r in cur.fetchall():
            riwayat_anamnesa.append({
                "source": "soap",
                "ref_id": r[0],
                "sumber_label": f"CPPT / SOAP #{r[0]}",
                "tanggal": _fmt_dt(r[1]),
                "keluhan_utama": r[2] or "-",
                "keluhan_tambahan": "-",
                "riwayat_terdahulu": "-",
                "riwayat_keluarga": "-",
                "riwayat_imunisasi": "-",
                "alergi_obat": r[3] or "Tidak Ada",
                "alergi_makanan": r[4] or "Tidak Ada",
            })

        # -----------------------------------------------------
        # RIWAYAT PEMERIKSAAN FISIK (ASESMEN AWAL + SOAP — LIVE JOIN)
        # -----------------------------------------------------
        riwayat_fisik = []
        cur.execute(
            """
            SELECT
                asesmen_id,
                tanggal_asesmen,
                COALESCE(kesadaran, '-'),
                bb,
                tb,
                td_sistolik,
                td_diastolik,
                nadi,
                suhu,
                rr,
                COALESCE(gcs, '-'),
                COALESCE(pemeriksaan_fisik_medis, '')
            FROM asesmen_awal_rj_trx
            WHERE kunjungan_id = %s
            ORDER BY asesmen_id DESC
            """,
            (kunjungan_id,),
        )
        for r in cur.fetchall():
            td = f"{r[5]}/{r[6]}" if r[5] is not None and r[6] is not None else "-"
            riwayat_fisik.append({
                "source": "asesmen_awal",
                "ref_id": r[0],
                "sumber_label": f"Asesmen Awal #{r[0]}",
                "tanggal": _fmt_dt(r[1]),
                "keadaan_umum": r[2] or "-",
                "bb": str(float(r[3])) if r[3] is not None else "-",
                "tb": str(float(r[4])) if r[4] is not None else "-",
                "tekanan_darah": td,
                "nadi": str(r[7]) if r[7] is not None else "-",
                "suhu": str(float(r[8])) if r[8] is not None else "-",
                "pernapasan": str(r[9]) if r[9] is not None else "-",
                "kesadaran_gcs": f"{r[2] or '-'} / GCS {r[10] or '-'}",
                "kelainan_tubuh": r[11] or "-",
            })

        cur.execute(
            """
            SELECT
                s.soap_id,
                s.tanggal_soap,
                COALESCE(k.nama_kesadaran, '-'),
                sf.bb,
                sf.tb,
                sf.td_sistolik,
                sf.td_diastolik,
                sf.nadi,
                sf.suhu,
                sf.rr,
                sf.gcs_e,
                sf.gcs_v,
                sf.gcs_m,
                COALESCE(sf.catatan_fisik, '')
            FROM soap_trx s
            JOIN soap_fisik_trx sf ON sf.soap_id = s.soap_id
            LEFT JOIN kesadaran_fisik_mst k ON k.kesadaran_fisik_id = sf.kesadaran_fisik_id
            WHERE s.kunjungan_id = %s
              AND (
                  sf.bb IS NOT NULL OR sf.tb IS NOT NULL OR sf.td_sistolik IS NOT NULL
                  OR sf.nadi IS NOT NULL OR sf.suhu IS NOT NULL OR sf.rr IS NOT NULL
                  OR COALESCE(TRIM(sf.catatan_fisik), '') <> ''
              )
            ORDER BY s.tanggal_soap DESC, s.soap_id DESC
            """,
            (kunjungan_id,),
        )
        for r in cur.fetchall():
            td = f"{r[5]}/{r[6]}" if r[5] is not None and r[6] is not None else "-"
            gcs_str = f"E{r[10] or '-'} V{r[11] or '-'} M{r[12] or '-'}" if (r[10] or r[11] or r[12]) else "-"
            riwayat_fisik.append({
                "source": "soap",
                "ref_id": r[0],
                "sumber_label": f"CPPT / SOAP #{r[0]}",
                "tanggal": _fmt_dt(r[1]),
                "keadaan_umum": r[2] or "-",
                "bb": str(float(r[3])) if r[3] is not None else "-",
                "tb": str(float(r[4])) if r[4] is not None else "-",
                "tekanan_darah": td,
                "nadi": str(r[7]) if r[7] is not None else "-",
                "suhu": str(float(r[8])) if r[8] is not None else "-",
                "pernapasan": str(r[9]) if r[9] is not None else "-",
                "kesadaran_gcs": f"{r[2] or '-'} / {gcs_str}",
                "kelainan_tubuh": r[13] or "-",
            })

        # -----------------------------------------------------
        # DATA PENUNJANG (LAB + RADIOLOGI — LIVE JOIN)
        # -----------------------------------------------------
        data_penunjang = []
        cur.execute(
            """
            SELECT
                lo.tanggal_order,
                lo.nomor_order_lab,
                COALESCE(lo.status_antrian, 'ANTRIAN'),
                STRING_AGG(COALESCE(lp.nama_pemeriksaan, '-'), ', ' ORDER BY lod.lab_order_detail_id)
            FROM lab_order_trx lo
            LEFT JOIN lab_order_detail lod ON lod.lab_order_id = lo.lab_order_id
            LEFT JOIN lab_pemeriksaan_mst lp ON lp.lab_pemeriksaan_id = lod.pemeriksaan_lab_id
            WHERE lo.kunjungan_id = %s
            GROUP BY lo.lab_order_id, lo.tanggal_order, lo.nomor_order_lab, lo.status_antrian
            ORDER BY lo.tanggal_order DESC
            """,
            (kunjungan_id,),
        )
        for r in cur.fetchall():
            data_penunjang.append({
                "tanggal": _fmt_dt(r[0]),
                "jenis": "Laboratorium",
                "uraian": f"[{r[1] or '-'}] {r[3] or '-'} (Status: {r[2]})",
            })

        cur.execute(
            """
            SELECT
                ro.tanggal_order,
                ro.nomor_order_radiologi,
                COALESCE(ro.status_antrian, 'ANTRIAN'),
                STRING_AGG(COALESCE(rt.radiologi_tindakan_nama, '-'), ', ' ORDER BY rod.radiologi_order_detail_id)
            FROM radiologi_order_trx ro
            LEFT JOIN radiologi_order_detail rod ON rod.radiologi_order_id = ro.radiologi_order_id
            LEFT JOIN radiologi_tindakan_mst rt ON rt.radiologi_tindakan_id = rod.radiologi_tindakan_id
            WHERE ro.kunjungan_id = %s
            GROUP BY ro.radiologi_order_id, ro.tanggal_order, ro.nomor_order_radiologi, ro.status_antrian
            ORDER BY ro.tanggal_order DESC
            """,
            (kunjungan_id,),
        )
        for r in cur.fetchall():
            data_penunjang.append({
                "tanggal": _fmt_dt(r[0]),
                "jenis": "Radiologi",
                "uraian": f"[{r[1] or '-'}] {r[3] or '-'} (Status: {r[2]})",
            })

        data_penunjang.sort(key=lambda x: x["tanggal"], reverse=True)

        return jsonify({
            "success": True,
            "identitas": identitas,
            "penanggung_jawab": penanggung_jawab,
            "riwayat_anamnesa": riwayat_anamnesa,
            "riwayat_fisik": riwayat_fisik,
            "data_penunjang": data_penunjang,
        })
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "msg": str(e)}), 500
    finally:
        cur.close()
        conn.close()


# ============================================================
# 3. MASTER DROPDOWNS & CASCADE (PERAWAT + DIAGNOSA ASKEP)
# ============================================================
@transaksi_askep_api.route("/api/rawat_inap/transaksi_askep/master/init", methods=["GET"])
def askep_trx_master_init():
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_transaksi_askep_schema(cur)
        conn.commit()

        cur.execute(
            """
            SELECT p.pegawai_id, p.nama_lengkap, COALESCE(pr.nama_profesi, '')
            FROM pegawai_mst p
            LEFT JOIN profesi_mst pr ON pr.profesi_id = p.profesi_id
            WHERE LOWER(COALESCE(p.status, '')) IN ('true', 'aktif', '1', 't')
              AND (
                  pr.profesi_id = 2
                  OR pr.nama_profesi ILIKE '%perawat%'
                  OR pr.nama_profesi ILIKE '%bidan%'
                  OR pr.nama_profesi ILIKE '%dokter%'
              )
            ORDER BY CASE WHEN pr.nama_profesi ILIKE '%perawat%' THEN 0 ELSE 1 END, p.nama_lengkap ASC
            """
        )
        pegawai_list = [
            {"pegawai_id": r[0], "nama_lengkap": r[1], "profesi": r[2]}
            for r in cur.fetchall()
        ]

        cur.execute(
            """
            SELECT diagnosa_keperawatan_id, kode_diagnosa, nama_diagnosa, COALESCE(deskripsi, '')
            FROM askep_diagnosa_mst
            WHERE aktif = TRUE
            ORDER BY kode_diagnosa ASC, nama_diagnosa ASC
            """
        )
        diagnosa_list = [
            {"id": r[0], "kode": r[1], "nama": r[2], "deskripsi": r[3]}
            for r in cur.fetchall()
        ]

        cur.execute(
            "SELECT u.pegawai_id, COALESCE(pg.nama_lengkap, u.username, '') FROM users_mst u LEFT JOIN pegawai_mst pg ON pg.pegawai_id = u.pegawai_id WHERE u.users_id = %s",
            (session.get("users_id"),),
        )
        u_row = cur.fetchone()
        default_pegawai_id = u_row[0] if u_row else None
        current_user_nama = (
            (u_row[1] if u_row and u_row[1] else None)
            or session.get("display_name")
            or session.get("username")
            or "-"
        )

        # Dropdown Mengetahui (Kepala Ruang / Katim / DPJP / Dokter / Perawat)
        cur.execute(
            """
            SELECT p.pegawai_id, p.nama_lengkap, COALESCE(pr.nama_profesi, '')
            FROM pegawai_mst p
            LEFT JOIN profesi_mst pr ON pr.profesi_id = p.profesi_id
            WHERE LOWER(COALESCE(p.status, '')) IN ('true', 'aktif', '1', 't')
            ORDER BY
                CASE
                    WHEN COALESCE(pr.nama_profesi, '') ILIKE '%kepala%' OR COALESCE(p.nama_lengkap, '') ILIKE '%kepala%' THEN 0
                    WHEN COALESCE(pr.nama_profesi, '') ILIKE '%dokter%' THEN 1
                    WHEN COALESCE(pr.nama_profesi, '') ILIKE '%perawat%' THEN 2
                    ELSE 3
                END,
                p.nama_lengkap ASC
            """
        )
        mengetahui_list = [
            {"pegawai_id": r[0], "nama_lengkap": r[1], "profesi": r[2]}
            for r in cur.fetchall()
        ]

        return jsonify({
            "success": True,
            "pegawai_list": pegawai_list,
            "mengetahui_list": mengetahui_list,
            "diagnosa_list": diagnosa_list,
            "default_pegawai_id": default_pegawai_id,
            "current_user_nama": current_user_nama,
            "can_batal_verifikasi": _is_kepala_ruang_or_admin(cur),
            "preview_no_verifikasi": _generate_no_verifikasi(cur),
        })
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "msg": str(e)}), 500
    finally:
        cur.close()
        conn.close()


@transaksi_askep_api.route("/api/rawat_inap/transaksi_askep/master/bundle/<int:diag_id>", methods=["GET"])
def askep_trx_master_bundle(diag_id):
    """Fetch all linked nursing care master options for a selected Diagnosa Keperawatan."""
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_transaksi_askep_schema(cur)
        conn.commit()

        bundle = {}
        for key, tbl in (
            ("batas_karakteristik", "askep_batas_karakteristik_mst"),
            ("faktor_risiko", "askep_faktor_risiko_mst"),
            ("faktor_berhubungan", "askep_faktor_berhubungan_mst"),
        ):
            cur.execute(
                f"""
                SELECT id, nama_item, COALESCE(deskripsi, '')
                FROM {tbl}
                WHERE aktif = TRUE
                  AND (diagnosa_keperawatan_id = %s OR diagnosa_keperawatan_id IS NULL)
                ORDER BY CASE WHEN diagnosa_keperawatan_id = %s THEN 0 ELSE 1 END, id ASC
                """,
                (diag_id, diag_id),
            )
            bundle[key] = [{"id": r[0], "nama": r[1], "deskripsi": r[2]} for r in cur.fetchall()]

        cur.execute(
            """
            SELECT id, COALESCE(kategori, 'Mayor - Subjektif'), nama_item, COALESCE(deskripsi, '')
            FROM askep_tanda_gejala_mst
            WHERE aktif = TRUE
              AND (diagnosa_keperawatan_id = %s OR diagnosa_keperawatan_id IS NULL)
            ORDER BY CASE WHEN diagnosa_keperawatan_id = %s THEN 0 ELSE 1 END, id ASC
            """,
            (diag_id, diag_id),
        )
        bundle["tanda_gejala"] = [
            {"id": r[0], "kategori": r[1], "nama": r[2], "deskripsi": r[3]}
            for r in cur.fetchall()
        ]

        cur.execute(
            """
            SELECT id, COALESCE(kode, ''), nama_item, COALESCE(deskripsi, '')
            FROM askep_tujuan_mst
            WHERE aktif = TRUE
              AND (diagnosa_keperawatan_id = %s OR diagnosa_keperawatan_id IS NULL)
            ORDER BY CASE WHEN diagnosa_keperawatan_id = %s THEN 0 ELSE 1 END, id ASC
            """,
            (diag_id, diag_id),
        )
        bundle["tujuan"] = [
            {"id": r[0], "kode": r[1], "nama": r[2], "deskripsi": r[3]}
            for r in cur.fetchall()
        ]

        cur.execute(
            """
            SELECT id, tujuan_id, nama_item, COALESCE(deskripsi, '')
            FROM askep_kriteria_hasil_mst
            WHERE aktif = TRUE
              AND (diagnosa_keperawatan_id = %s OR diagnosa_keperawatan_id IS NULL)
            ORDER BY CASE WHEN diagnosa_keperawatan_id = %s THEN 0 ELSE 1 END, id ASC
            """,
            (diag_id, diag_id),
        )
        bundle["kriteria_hasil"] = [
            {"id": r[0], "tujuan_id": r[1], "nama": r[2], "deskripsi": r[3]}
            for r in cur.fetchall()
        ]

        cur.execute(
            """
            SELECT id, COALESCE(kode, ''), nama_item, COALESCE(deskripsi, '')
            FROM askep_intervensi_mst
            WHERE aktif = TRUE
              AND (diagnosa_keperawatan_id = %s OR diagnosa_keperawatan_id IS NULL)
            ORDER BY CASE WHEN diagnosa_keperawatan_id = %s THEN 0 ELSE 1 END, id ASC
            """,
            (diag_id, diag_id),
        )
        bundle["intervensi"] = [
            {"id": r[0], "kode": r[1], "nama": r[2], "deskripsi": r[3]}
            for r in cur.fetchall()
        ]

        cur.execute(
            """
            SELECT id, intervensi_id, nama_item, COALESCE(deskripsi, '')
            FROM askep_implementasi_mst
            WHERE aktif = TRUE
              AND (diagnosa_keperawatan_id = %s OR diagnosa_keperawatan_id IS NULL)
            ORDER BY CASE WHEN diagnosa_keperawatan_id = %s THEN 0 ELSE 1 END, id ASC
            """,
            (diag_id, diag_id),
        )
        bundle["implementasi"] = [
            {"id": r[0], "intervensi_id": r[1], "nama": r[2], "deskripsi": r[3]}
            for r in cur.fetchall()
        ]

        return jsonify({"success": True, **bundle})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "msg": str(e)}), 500
    finally:
        cur.close()
        conn.close()


# ============================================================
# 4. CRUD TRANSAKSI ASKEP (TANPA DUPLIKASI DATA)
# ============================================================
@transaksi_askep_api.route("/api/rawat_inap/transaksi_askep/list/<int:kunjungan_id>", methods=["GET"])
def askep_trx_list(kunjungan_id):
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_transaksi_askep_schema(cur)
        conn.commit()

        cur.execute(
            """
            SELECT
                t.askep_id,
                t.no_pengkajian,
                t.tanggal_pengkajian,
                COALESCE(pg.nama_lengkap, u.username, '-'),
                t.diagnosa_keperawatan_id,
                COALESCE(d.kode_diagnosa, ''),
                COALESCE(d.nama_diagnosa, '-'),
                COALESCE(tj.nama_item, '-'),
                COALESCE(iv.nama_item, '-'),
                COALESCE(t.ref_anamnesa_source, ''),
                t.ref_anamnesa_id,
                COALESCE(t.ref_fisik_source, ''),
                t.ref_fisik_id,
                COALESCE(t.catatan_pengkajian, ''),
                COALESCE(t.evaluasi_soap, ''),
                COALESCE(t.status_askep, 'AKTIF'),
                COALESCE(t.status_verifikasi, 'DRAFT'),
                COALESCE(t.no_verifikasi, ''),
                t.tanggal_verifikasi,
                COALESCE(t.petugas_verifikasi_nama, ''),
                t.mengetahui_pegawai_id,
                COALESCE(t.mengetahui_nama, ''),
                COALESCE(t.keterangan_verifikasi, '')
            FROM tr_askep_pengkajian t
            LEFT JOIN pegawai_mst pg ON pg.pegawai_id = t.pegawai_id
            LEFT JOIN users_mst u ON u.users_id = t.users_id
            LEFT JOIN askep_diagnosa_mst d ON d.diagnosa_keperawatan_id = t.diagnosa_keperawatan_id
            LEFT JOIN askep_tujuan_mst tj ON tj.id = t.tujuan_id
            LEFT JOIN askep_intervensi_mst iv ON iv.id = t.intervensi_id
            WHERE t.kunjungan_id = %s
            ORDER BY t.tanggal_pengkajian DESC, t.askep_id DESC
            """,
            (kunjungan_id,),
        )
        rows = cur.fetchall()
        askep_ids = [r[0] for r in rows]

        detail_map = {}
        if askep_ids:
            cur.execute(
                """
                SELECT askep_id, kategori, master_item_id
                FROM tr_askep_pengkajian_detail
                WHERE askep_id = ANY(%s)
                """,
                (askep_ids,),
            )
            for aid, kat, mid in cur.fetchall():
                detail_map.setdefault(aid, {}).setdefault(kat, []).append(mid)

        items = []
        for r in rows:
            aid = r[0]
            items.append({
                "askep_id": aid,
                "no_pengkajian": r[1],
                "tanggal_pengkajian": _fmt_dt(r[2]),
                "perawat": r[3] or "-",
                "diagnosa_keperawatan_id": r[4],
                "diagnosa_label": f"{r[5]} - {r[6]}" if r[5] else r[6],
                "tujuan_label": r[7] or "-",
                "intervensi_label": r[8] or "-",
                "ref_anamnesa_source": r[9] or "",
                "ref_anamnesa_id": r[10],
                "ref_fisik_source": r[11] or "",
                "ref_fisik_id": r[12],
                "catatan_pengkajian": r[13] or "",
                "evaluasi_soap": r[14] or "",
                "status_askep": r[15] or "AKTIF",
                "status_verifikasi": r[16] or "DRAFT",
                "no_verifikasi": r[17] or "",
                "tanggal_verifikasi": _fmt_dt(r[18]),
                "petugas_verifikasi_nama": r[19] or "",
                "mengetahui_pegawai_id": r[20],
                "mengetahui_nama": r[21] or "",
                "keterangan_verifikasi": r[22] or "",
                "details": detail_map.get(aid, {}),
            })

        return jsonify({"success": True, "items": items})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "msg": str(e)}), 500
    finally:
        cur.close()
        conn.close()


@transaksi_askep_api.route("/api/rawat_inap/transaksi_askep/<int:askep_id>", methods=["GET"])
def askep_trx_detail(askep_id):
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_transaksi_askep_schema(cur)
        conn.commit()

        cur.execute(
            """
            SELECT
                askep_id,
                no_pengkajian,
                kunjungan_id,
                kunjungan_inap_id,
                pasien_id,
                tanggal_pengkajian,
                pegawai_id,
                COALESCE(ref_anamnesa_source, ''),
                ref_anamnesa_id,
                COALESCE(ref_fisik_source, ''),
                ref_fisik_id,
                diagnosa_keperawatan_id,
                tujuan_id,
                intervensi_id,
                COALESCE(catatan_pengkajian, ''),
                COALESCE(evaluasi_soap, ''),
                COALESCE(status_askep, 'AKTIF'),
                COALESCE(status_verifikasi, 'DRAFT'),
                COALESCE(no_verifikasi, ''),
                tanggal_verifikasi,
                COALESCE(petugas_verifikasi_nama, ''),
                mengetahui_pegawai_id,
                COALESCE(mengetahui_nama, ''),
                COALESCE(keterangan_verifikasi, '')
            FROM tr_askep_pengkajian
            WHERE askep_id = %s
            """,
            (askep_id,),
        )
        r = cur.fetchone()
        if not r:
            return jsonify({"success": False, "msg": "Transaksi Askep tidak ditemukan"}), 404

        cur.execute(
            "SELECT kategori, master_item_id FROM tr_askep_pengkajian_detail WHERE askep_id = %s",
            (askep_id,),
        )
        details = {}
        for kat, mid in cur.fetchall():
            details.setdefault(kat, []).append(mid)

        return jsonify({
            "success": True,
            "item": {
                "askep_id": r[0],
                "no_pengkajian": r[1],
                "kunjungan_id": r[2],
                "kunjungan_inap_id": r[3],
                "pasien_id": r[4],
                "tanggal_pengkajian": r[5].strftime("%Y-%m-%dT%H:%M") if r[5] else "",
                "pegawai_id": r[6],
                "ref_anamnesa_source": r[7] or "",
                "ref_anamnesa_id": r[8],
                "ref_fisik_source": r[9] or "",
                "ref_fisik_id": r[10],
                "diagnosa_keperawatan_id": r[11],
                "tujuan_id": r[12],
                "intervensi_id": r[13],
                "catatan_pengkajian": r[14] or "",
                "evaluasi_soap": r[15] or "",
                "status_askep": r[16] or "AKTIF",
                "status_verifikasi": r[17] or "DRAFT",
                "no_verifikasi": r[18] or "",
                "tanggal_verifikasi": _fmt_dt(r[19]),
                "petugas_verifikasi_nama": r[20] or "",
                "mengetahui_pegawai_id": r[21],
                "mengetahui_nama": r[22] or "",
                "keterangan_verifikasi": r[23] or "",
                "details": details,
            },
        })
    except Exception as e:
        return jsonify({"success": False, "msg": str(e)}), 500
    finally:
        cur.close()
        conn.close()


def _save_detail_links(cur, askep_id, details_dict):
    cur.execute("DELETE FROM tr_askep_pengkajian_detail WHERE askep_id = %s", (askep_id,))
    if not isinstance(details_dict, dict):
        return
    for kat in DETAIL_CATEGORIES:
        raw_ids = details_dict.get(kat) or []
        seen = set()
        for raw_id in raw_ids:
            mid = _to_int(raw_id)
            if not mid or mid in seen:
                continue
            seen.add(mid)
            cur.execute(
                """
                INSERT INTO tr_askep_pengkajian_detail (askep_id, kategori, master_item_id)
                VALUES (%s, %s, %s)
                ON CONFLICT (askep_id, kategori, master_item_id) DO NOTHING
                """,
                (askep_id, kat, mid),
            )


@transaksi_askep_api.route("/api/rawat_inap/transaksi_askep/save", methods=["POST"])
def askep_trx_save():
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    data = request.get_json() or {}
    kunjungan_id = _to_int(data.get("kunjungan_id"))
    pegawai_id = _to_int(data.get("pegawai_id"))
    diag_id = _to_int(data.get("diagnosa_keperawatan_id"))

    if not kunjungan_id:
        return jsonify({"success": False, "msg": "Silakan pilih pasien / No. Pendaftaran terlebih dahulu."}), 400
    if not pegawai_id:
        return jsonify({"success": False, "msg": "Nama Pegawai (Perawat) wajib dipilih."}), 400
    if not diag_id:
        return jsonify({"success": False, "msg": "Diagnosa Keperawatan wajib dipilih."}), 400

    tgl_str = (data.get("tanggal_pengkajian") or "").strip()
    try:
        tgl_pengkajian = datetime.strptime(tgl_str[:16], "%Y-%m-%dT%H:%M") if tgl_str else datetime.now()
    except Exception:
        tgl_pengkajian = datetime.now()

    ref_anam_src = (data.get("ref_anamnesa_source") or "").strip() or None
    ref_anam_id = _to_int(data.get("ref_anamnesa_id"))
    ref_fisik_src = (data.get("ref_fisik_source") or "").strip() or None
    ref_fisik_id = _to_int(data.get("ref_fisik_id"))
    tujuan_id = _to_int(data.get("tujuan_id"))
    intervensi_id = _to_int(data.get("intervensi_id"))
    catatan = (data.get("catatan_pengkajian") or "").strip()
    evaluasi = (data.get("evaluasi_soap") or "").strip()
    status_askep = (data.get("status_askep") or "AKTIF").strip().upper()
    if status_askep not in ("AKTIF", "SEBAGIAN", "TERATASI"):
        status_askep = "AKTIF"

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_transaksi_askep_schema(cur)

        cur.execute(
            "SELECT pasien_id, kunjungan_inap_id FROM kunjungan_trx WHERE kunjungan_id = %s",
            (kunjungan_id,),
        )
        k_row = cur.fetchone()
        if not k_row:
            conn.rollback()
            return jsonify({"success": False, "msg": "Kunjungan tidak ditemukan"}), 404
        pasien_id, kunjungan_inap_id = k_row

        # Anti-duplikasi: cegah pengkajian ganda pada kunjungan + diagnosa keperawatan yang sama jika masih AKTIF
        cur.execute(
            """
            SELECT askep_id, no_pengkajian
            FROM tr_askep_pengkajian
            WHERE kunjungan_id = %s
              AND diagnosa_keperawatan_id = %s
              AND status_askep = 'AKTIF'
            LIMIT 1
            """,
            (kunjungan_id, diag_id),
        )
        dup_row = cur.fetchone()
        if dup_row:
            conn.rollback()
            return jsonify({
                "success": False,
                "duplicate": True,
                "existing_askep_id": dup_row[0],
                "msg": f"Diagnosa keperawatan ini sudah memiliki Asuhan aktif ({dup_row[1]}) pada kunjungan ini. Silakan ubah transaksi yang ada agar tidak terjadi duplikasi data.",
            }), 409

        no_pengkajian = _generate_no_pengkajian(cur)
        cur.execute(
            """
            INSERT INTO tr_askep_pengkajian (
                no_pengkajian,
                kunjungan_id,
                kunjungan_inap_id,
                pasien_id,
                tanggal_pengkajian,
                pegawai_id,
                ref_anamnesa_source,
                ref_anamnesa_id,
                ref_fisik_source,
                ref_fisik_id,
                diagnosa_keperawatan_id,
                tujuan_id,
                intervensi_id,
                catatan_pengkajian,
                evaluasi_soap,
                status_askep,
                users_id
            )
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
            RETURNING askep_id
            """,
            (
                no_pengkajian,
                kunjungan_id,
                kunjungan_inap_id,
                pasien_id,
                tgl_pengkajian,
                pegawai_id,
                ref_anam_src,
                ref_anam_id,
                ref_fisik_src,
                ref_fisik_id,
                diag_id,
                tujuan_id,
                intervensi_id,
                catatan,
                evaluasi,
                status_askep,
                session.get("users_id"),
            ),
        )
        askep_id = cur.fetchone()[0]
        _save_detail_links(cur, askep_id, data.get("details"))

        conn.commit()
        return jsonify({
            "success": True,
            "askep_id": askep_id,
            "no_pengkajian": no_pengkajian,
            "msg": f"Transaksi Asuhan Perawat {no_pengkajian} berhasil disimpan.",
        })
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "msg": str(e)}), 400
    finally:
        cur.close()
        conn.close()


@transaksi_askep_api.route("/api/rawat_inap/transaksi_askep/<int:askep_id>", methods=["PUT"])
def askep_trx_update(askep_id):
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    data = request.get_json() or {}
    pegawai_id = _to_int(data.get("pegawai_id"))
    diag_id = _to_int(data.get("diagnosa_keperawatan_id"))

    if not pegawai_id:
        return jsonify({"success": False, "msg": "Nama Pegawai (Perawat) wajib dipilih."}), 400
    if not diag_id:
        return jsonify({"success": False, "msg": "Diagnosa Keperawatan wajib dipilih."}), 400

    tgl_str = (data.get("tanggal_pengkajian") or "").strip()
    try:
        tgl_pengkajian = datetime.strptime(tgl_str[:16], "%Y-%m-%dT%H:%M") if tgl_str else datetime.now()
    except Exception:
        tgl_pengkajian = datetime.now()

    ref_anam_src = (data.get("ref_anamnesa_source") or "").strip() or None
    ref_anam_id = _to_int(data.get("ref_anamnesa_id"))
    ref_fisik_src = (data.get("ref_fisik_source") or "").strip() or None
    ref_fisik_id = _to_int(data.get("ref_fisik_id"))
    tujuan_id = _to_int(data.get("tujuan_id"))
    intervensi_id = _to_int(data.get("intervensi_id"))
    catatan = (data.get("catatan_pengkajian") or "").strip()
    evaluasi = (data.get("evaluasi_soap") or "").strip()
    status_askep = (data.get("status_askep") or "AKTIF").strip().upper()
    if status_askep not in ("AKTIF", "SEBAGIAN", "TERATASI"):
        status_askep = "AKTIF"

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_transaksi_askep_schema(cur)

        cur.execute(
            "SELECT kunjungan_id, COALESCE(status_verifikasi, 'DRAFT') FROM tr_askep_pengkajian WHERE askep_id = %s FOR UPDATE",
            (askep_id,),
        )
        row = cur.fetchone()
        if not row:
            conn.rollback()
            return jsonify({"success": False, "msg": "Transaksi Askep tidak ditemukan"}), 404
        kunjungan_id, cur_verif_status = row
        if cur_verif_status == "TERVERIFIKASI":
            conn.rollback()
            return jsonify({
                "success": False,
                "locked": True,
                "msg": "Data sudah Telah Di Verifikasi dan terkunci (Audit Trail). Lakukan Batal Verifikasi oleh Kepala Ruang/Admin terlebih dahulu untuk mengubah.",
            }), 403

        if status_askep == "AKTIF":
            cur.execute(
                """
                SELECT no_pengkajian
                FROM tr_askep_pengkajian
                WHERE kunjungan_id = %s
                  AND diagnosa_keperawatan_id = %s
                  AND status_askep = 'AKTIF'
                  AND askep_id <> %s
                LIMIT 1
                """,
                (kunjungan_id, diag_id, askep_id),
            )
            dup = cur.fetchone()
            if dup:
                conn.rollback()
                return jsonify({
                    "success": False,
                    "msg": f"Diagnosa keperawatan ini sudah aktif di transaksi {dup[0]}.",
                }), 409

        cur.execute(
            """
            UPDATE tr_askep_pengkajian
            SET tanggal_pengkajian = %s,
                pegawai_id = %s,
                ref_anamnesa_source = %s,
                ref_anamnesa_id = %s,
                ref_fisik_source = %s,
                ref_fisik_id = %s,
                diagnosa_keperawatan_id = %s,
                tujuan_id = %s,
                intervensi_id = %s,
                catatan_pengkajian = %s,
                evaluasi_soap = %s,
                status_askep = %s,
                updated_at = NOW()
            WHERE askep_id = %s
            """,
            (
                tgl_pengkajian,
                pegawai_id,
                ref_anam_src,
                ref_anam_id,
                ref_fisik_src,
                ref_fisik_id,
                diag_id,
                tujuan_id,
                intervensi_id,
                catatan,
                evaluasi,
                status_askep,
                askep_id,
            ),
        )
        _save_detail_links(cur, askep_id, data.get("details"))

        conn.commit()
        return jsonify({"success": True, "msg": "Transaksi Asuhan Perawat berhasil diperbarui."})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "msg": str(e)}), 400
    finally:
        cur.close()
        conn.close()


@transaksi_askep_api.route("/api/rawat_inap/transaksi_askep/<int:askep_id>", methods=["DELETE"])
def askep_trx_delete(askep_id):
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_transaksi_askep_schema(cur)
        cur.execute(
            "SELECT COALESCE(status_verifikasi, 'DRAFT') FROM tr_askep_pengkajian WHERE askep_id = %s FOR UPDATE",
            (askep_id,),
        )
        row = cur.fetchone()
        if not row:
            conn.rollback()
            return jsonify({"success": False, "msg": "Transaksi Askep tidak ditemukan"}), 404
        if row[0] == "TERVERIFIKASI":
            conn.rollback()
            return jsonify({
                "success": False,
                "locked": True,
                "msg": "Data sudah Telah Di Verifikasi dan terkunci (Audit Trail). Lakukan Batal Verifikasi oleh Kepala Ruang/Admin terlebih dahulu untuk menghapus.",
            }), 403
        cur.execute("DELETE FROM tr_askep_pengkajian WHERE askep_id = %s RETURNING askep_id", (askep_id,))
        conn.commit()
        return jsonify({"success": True, "msg": "Transaksi Asuhan Keperawatan berhasil dihapus."})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "msg": str(e)}), 400
    finally:
        cur.close()
        conn.close()


# ============================================================
# 5. VERIFIKASI BERJENJANG & AUDIT LOCK
# ============================================================
def _generate_no_verifikasi(cur):
    prefix = f"VERIFASKEP{datetime.now().strftime('%y%m%d')}"
    cur.execute(
        """
        SELECT no_verifikasi
        FROM tr_askep_pengkajian
        WHERE no_verifikasi LIKE %s
        ORDER BY no_verifikasi DESC
        LIMIT 1
        """,
        (f"{prefix}%",),
    )
    last_row = cur.fetchone()
    seq = 1
    if last_row and last_row[0]:
        try:
            seq = int(str(last_row[0]).replace(prefix, "")) + 1
        except Exception:
            seq = 1
    return f"{prefix}{seq:03d}"


def _resolve_current_user_actor(cur):
    uid = session.get("users_id")
    cur.execute(
        """
        SELECT u.pegawai_id, COALESCE(pg.nama_lengkap, u.username, '')
        FROM users_mst u
        LEFT JOIN pegawai_mst pg ON pg.pegawai_id = u.pegawai_id
        WHERE u.users_id = %s
        """,
        (uid,),
    )
    row = cur.fetchone()
    peg_id = row[0] if row else None
    nama = (row[1] if row and row[1] else None) or session.get("display_name") or session.get("username") or "Petugas"
    return peg_id or uid, nama


def _is_kepala_ruang_or_admin(cur):
    if session.get("role_id") == 1:
        return True
    try:
        cur.execute(
            """
            SELECT COALESCE(r.role_nama, ''), COALESCE(pr.nama_profesi, '')
            FROM users_mst u
            LEFT JOIN role_mst r ON r.role_id = u.role_id
            LEFT JOIN pegawai_mst p ON p.pegawai_id = u.pegawai_id
            LEFT JOIN profesi_mst pr ON pr.profesi_id = p.profesi_id
            WHERE u.users_id = %s
            """,
            (session.get("users_id"),),
        )
        row = cur.fetchone()
        if row:
            combined = f"{row[0]} {row[1]}".lower()
            if any(k in combined for k in ("admin", "kepala", "karu", "katim", "supervisor")):
                return True
    except Exception:
        pass
    return False


@transaksi_askep_api.route("/api/rawat_inap/transaksi_askep/verifikasi/preview", methods=["GET"])
def askep_trx_verifikasi_preview():
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401
    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_transaksi_askep_schema(cur)
        conn.commit()
        _, actor_nama = _resolve_current_user_actor(cur)
        return jsonify({
            "success": True,
            "no_verifikasi": _generate_no_verifikasi(cur),
            "petugas_verifikasi_nama": actor_nama,
        })
    except Exception as e:
        return jsonify({"success": False, "msg": str(e)}), 500
    finally:
        cur.close()
        conn.close()


@transaksi_askep_api.route("/api/rawat_inap/transaksi_askep/<int:askep_id>/verifikasi", methods=["POST"])
def askep_trx_verifikasi(askep_id):
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    data = request.get_json() or {}
    mengetahui_id = _to_int(data.get("mengetahui_pegawai_id"))
    keterangan = (data.get("keterangan") or "").strip()
    tahap = (data.get("tahap") or "TERVERIFIKASI").strip().upper()
    if tahap not in ("MENUNGGU_MENGETAHUI", "TERVERIFIKASI"):
        tahap = "TERVERIFIKASI"

    if not mengetahui_id:
        return jsonify({"success": False, "msg": "Silakan pilih pejabat Mengetahui (Kepala Ruang / Katim / DPJP Keperawatan)."}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_transaksi_askep_schema(cur)
        cur.execute(
            "SELECT no_verifikasi, COALESCE(status_verifikasi, 'DRAFT') FROM tr_askep_pengkajian WHERE askep_id = %s FOR UPDATE",
            (askep_id,),
        )
        row = cur.fetchone()
        if not row:
            conn.rollback()
            return jsonify({"success": False, "msg": "Transaksi Askep tidak ditemukan"}), 404

        if row[1] == "TERVERIFIKASI":
            conn.rollback()
            return jsonify({"success": False, "msg": "Transaksi ini sudah Telah Di Verifikasi."}), 400

        cur.execute("SELECT nama_lengkap FROM pegawai_mst WHERE pegawai_id = %s", (mengetahui_id,))
        m_row = cur.fetchone()
        if not m_row:
            conn.rollback()
            return jsonify({"success": False, "msg": "Pegawai Mengetahui tidak ditemukan"}), 404
        mengetahui_nama = m_row[0]

        petugas_id, petugas_nama = _resolve_current_user_actor(cur)
        no_verif = row[0] or _generate_no_verifikasi(cur)

        cur.execute(
            """
            UPDATE tr_askep_pengkajian
            SET status_verifikasi = %s,
                no_verifikasi = %s,
                tanggal_verifikasi = NOW(),
                petugas_verifikasi_id = %s,
                petugas_verifikasi_nama = %s,
                mengetahui_pegawai_id = %s,
                mengetahui_nama = %s,
                keterangan_verifikasi = %s,
                updated_at = NOW()
            WHERE askep_id = %s
            """,
            (
                tahap,
                no_verif,
                petugas_id,
                petugas_nama,
                mengetahui_id,
                mengetahui_nama,
                keterangan,
                askep_id,
            ),
        )
        conn.commit()
        label_st = "Telah Di Verifikasi" if tahap == "TERVERIFIKASI" else "Menunggu Mengetahui"
        return jsonify({
            "success": True,
            "no_verifikasi": no_verif,
            "status_verifikasi": tahap,
            "msg": f"Verifikasi berhasil disimpan ({no_verif} — {label_st}).",
        })
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "msg": str(e)}), 400
    finally:
        cur.close()
        conn.close()


@transaksi_askep_api.route("/api/rawat_inap/transaksi_askep/<int:askep_id>/batal_verifikasi", methods=["POST"])
def askep_trx_batal_verifikasi(askep_id):
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_transaksi_askep_schema(cur)
        if not _is_kepala_ruang_or_admin(cur):
            conn.rollback()
            return jsonify({
                "success": False,
                "msg": "Hanya Kepala Ruang / Katim / Admin yang berwenang melakukan Batal Verifikasi.",
            }), 403

        _, actor_nama = _resolve_current_user_actor(cur)
        cur.execute(
            """
            UPDATE tr_askep_pengkajian
            SET status_verifikasi = 'DRAFT',
                batal_verifikasi_at = NOW(),
                batal_verifikasi_by = %s,
                updated_at = NOW()
            WHERE askep_id = %s
            RETURNING no_pengkajian
            """,
            (actor_nama, askep_id),
        )
        row = cur.fetchone()
        if not row:
            conn.rollback()
            return jsonify({"success": False, "msg": "Transaksi Askep tidak ditemukan"}), 404
        conn.commit()
        return jsonify({
            "success": True,
            "msg": f"Verifikasi pada {row[0]} dibatalkan. Data kembali ke status Belum Diverifikasi.",
        })
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "msg": str(e)}), 400
    finally:
        cur.close()
        conn.close()
