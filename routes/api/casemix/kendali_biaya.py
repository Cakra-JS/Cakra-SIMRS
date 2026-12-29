from datetime import datetime
from flask import Blueprint, jsonify, request, session
from extensions.db import get_db

kendali_biaya_api = Blueprint("kendali_biaya_api", __name__)

_KB_SCHEMA_READY = False

# Seed referensi tarif INA-CBGs rawat inap (Kelas 3, 2, 1 - Regional 1 RS Tipe C/B indikatif; dapat disesuaikan RS)
DEFAULT_INACBG_REFS = [
    # (kode_base, deskripsi, icd10_prefixes, is_bedah, tarif_k3, tarif_k2, tarif_k1)
    ("A-4-10", "Infeksi Bakteri / Demam Tifoid / Sepsis Ringan", "A01,A02,A41,R50", False, 3450000, 4140000, 4830000),
    ("K-4-17", "Gastroenteritis & Diare Akut (GEA)", "A09,K52", False, 2850000, 3420000, 3990000),
    ("A-4-13", "Demam Berdarah Dengue (DBD) / Infeksi Virus", "A90,A91,A97,B34", False, 3150000, 3780000, 4410000),
    ("J-4-16", "Pneumonia & Infeksi Saluran Napas Bawah", "J12,J13,J15,J18,J20,J22", False, 4950000, 5940000, 6930000),
    ("J-4-17", "PPOK / Asma Eksaserbasi Akut", "J44,J45,J46", False, 4100000, 4920000, 5740000),
    ("I-4-12", "Gagal Jantung / Hipertensi Rawat Inap", "I10,I11,I20,I21,I50", False, 5650000, 6780000, 7910000),
    ("G-4-14", "Stroke / Gangguan Serebrovaskular", "I61,I63,I64", False, 7450000, 8940000, 10430000),
    ("E-4-10", "Diabetes Melitus & Gangguan Metabolik", "E10,E11,E14", False, 4250000, 5100000, 5950000),
    ("N-4-12", "Infeksi Saluran Kemih / Nefrolitiasis", "N17,N18,N20,N39", False, 3750000, 4500000, 5250000),
    ("K-1-13", "Prosedur Apendektomi / Herniotomi / Bedah Abdomen", "K35,K36,K40,K80", True, 6850000, 8220000, 9590000),
    ("O-6-13", "Persalinan Normal Pervaginam", "O80", False, 2450000, 2940000, 3430000),
    ("O-6-10", "Operasi Sectio Caesarea (SC)", "O82", True, 5600000, 6720000, 7840000),
    ("S-1-10", "Tindakan Ortopedi / Trauma / Fraktur", "S0,S1,S2,S3,S4,S5,S6,S7,S8,S9,T", True, 7900000, 9480000, 11060000),
    ("Z-4-00", "Perawatan Medis Umum Rawat Inap (Estimasi Standar)", "*", False, 3200000, 3840000, 4480000),
]


def _to_int(val):
    if val in (None, "", "null", "undefined"):
        return None
    try:
        return int(val)
    except Exception:
        return None


def _to_float(val):
    if val in (None, "", "null", "undefined"):
        return 0.0
    try:
        return float(val)
    except Exception:
        return 0.0


def _fmt_dt(val):
    if not val:
        return "-"
    if isinstance(val, str):
        return val[:16]
    return val.strftime("%Y-%m-%d %H:%M")


def _parse_kelas_rawat(kelas_nama):
    txt = str(kelas_nama or "").upper()
    if "III" in txt or "3" in txt:
        return 3
    if "II" in txt or "2" in txt:
        return 2
    if "I" in txt or "1" in txt or "VIP" in txt or "ICU" in txt:
        return 1
    return 3


def _daily_room_fallback_rate(kelas_nama):
    txt = str(kelas_nama or "").upper()
    if "ICU" in txt or "NICU" in txt or "PICU" in txt or "HCU" in txt:
        return 1100000.0
    if "VIP" in txt or "VVIP" in txt:
        return 750000.0
    if "III" in txt or "3" in txt:
        return 175000.0
    if "II" in txt or "2" in txt:
        return 300000.0
    if "I" in txt or "1" in txt:
        return 450000.0
    return 250000.0


def ensure_kendali_biaya_schema(cur):
    """Create INA-CBGs reference tariff & cost-control override tables and register Casemix menu."""
    global _KB_SCHEMA_READY
    if _KB_SCHEMA_READY:
        return

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS master_tarif_inacbg (
            id SERIAL PRIMARY KEY,
            kode_cbg VARCHAR(30) NOT NULL,
            deskripsi_cbg VARCHAR(255) NOT NULL,
            icd10_patterns TEXT NOT NULL DEFAULT '*',
            is_bedah BOOLEAN NOT NULL DEFAULT FALSE,
            kelas_rawat INTEGER NOT NULL DEFAULT 3,
            severity_level INTEGER NOT NULL DEFAULT 1,
            tarif_cbg NUMERIC(14, 2) NOT NULL DEFAULT 0,
            updated_at TIMESTAMP DEFAULT NOW(),
            UNIQUE (kode_cbg, kelas_rawat, severity_level)
        )
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS tr_casemix_kendali_biaya (
            id SERIAL PRIMARY KEY,
            kunjungan_id INTEGER NOT NULL UNIQUE,
            kode_cbg VARCHAR(30) DEFAULT '',
            deskripsi_cbg VARCHAR(255) DEFAULT '',
            kelas_rawat INTEGER DEFAULT 3,
            tarif_inacbg NUMERIC(14, 2) NOT NULL DEFAULT 0,
            sumber_tarif VARCHAR(40) DEFAULT 'REFERENSI_CBG',
            catatan_kendali TEXT DEFAULT '',
            updated_by VARCHAR(150) DEFAULT '',
            updated_at TIMESTAMP DEFAULT NOW()
        )
        """
    )

    cur.execute("SELECT COUNT(*) FROM master_tarif_inacbg")
    cnt_row = cur.fetchone()
    if not cnt_row or int(cnt_row[0] or 0) == 0:
        for base_code, desc, patterns, is_bedah, t3, t2, t1 in DEFAULT_INACBG_REFS:
            for kelas_num, base_tarif in ((3, t3), (2, t2), (1, t1)):
                for sev, mult in ((1, 1.0), (2, 1.28), (3, 1.65)):
                    roman = {1: "I", 2: "II", 3: "III"}[sev]
                    full_code = f"{base_code}-{roman}"
                    cur.execute(
                        """
                        INSERT INTO master_tarif_inacbg (
                            kode_cbg, deskripsi_cbg, icd10_patterns, is_bedah, kelas_rawat, severity_level, tarif_cbg
                        ) VALUES (%s, %s, %s, %s, %s, %s, %s)
                        ON CONFLICT (kode_cbg, kelas_rawat, severity_level) DO NOTHING
                        """,
                        (full_code, desc, patterns, is_bedah, kelas_num, sev, round(base_tarif * mult, 0)),
                    )

    # Auto-register Dashboard Kendali Biaya as a dedicated menu in Casemix module sidebar
    cur.execute("SAVEPOINT sp_kb_menu")
    try:
        cur.execute(
            """
            SELECT m.modul_id, COALESCE(m.menu_group, 'Informasi')
            FROM menu_mst m
            WHERE m.route = 'casemix.casemix_daftar_pasien'
            LIMIT 1
            """
        )
        mrow = cur.fetchone()
        if not mrow:
            cur.execute(
                """
                SELECT modul_id, 'Informasi'
                FROM modul_mst
                WHERE LOWER(COALESCE(modul_nama, '')) LIKE '%%casemix%%'
                LIMIT 1
                """
            )
            mrow = cur.fetchone()
        modul_id = int(mrow[0]) if mrow and mrow[0] else 19
        grp_name = mrow[1] if mrow and mrow[1] else "Informasi"

        cur.execute(
            "SELECT menu_id FROM menu_mst WHERE route = %s LIMIT 1",
            ("casemix.kendali_biaya",),
        )
        existing = cur.fetchone()
        if existing:
            menu_id = existing[0]
            cur.execute(
                """
                UPDATE menu_mst
                SET modul_id = %s,
                    menu_nama = 'Dashboard Kendali Biaya',
                    menu_group = %s,
                    urut = 20
                WHERE menu_id = %s
                """,
                (modul_id, grp_name, menu_id),
            )
        else:
            cur.execute(
                """
                INSERT INTO menu_mst (modul_id, menu_nama, route, icon, menu_group, urut)
                VALUES (%s, %s, %s, %s, %s, 20)
                RETURNING menu_id
                """,
                (modul_id, "Dashboard Kendali Biaya", "casemix.kendali_biaya", "dashboard.png", grp_name),
            )
            ins = cur.fetchone()
            menu_id = ins[0] if ins else None

        if menu_id:
            cur.execute(
                """
                INSERT INTO role_menu_map (role_id, menu_id, can_view, can_add, can_edit, can_delete)
                SELECT DISTINCT
                    rm.role_id,
                    %s,
                    TRUE,
                    TRUE,
                    TRUE,
                    FALSE
                FROM role_modul_map rm
                WHERE rm.modul_id = %s
                ON CONFLICT (role_id, menu_id) DO NOTHING
                """,
                (menu_id, modul_id),
            )
        cur.execute("RELEASE SAVEPOINT sp_kb_menu")
    except Exception:
        cur.execute("ROLLBACK TO SAVEPOINT sp_kb_menu")

    _KB_SCHEMA_READY = True


def _classify_warning(pct):
    """Evaluate billing ratio vs INA-CBGs ceiling (80% warning, >100% over-limit)."""
    if pct > 100.0:
        return {
            "level": "OVER_LIMIT",
            "label": "Over-Limit (>100%)",
            "tone": "danger",
            "short": "Melebihi Tarif CBG",
        }
    if pct >= 80.0:
        return {
            "level": "WASPADA",
            "label": "Waspada (80-100%)",
            "tone": "warn",
            "short": "Mendekati Plafon CBG",
        }
    return {
        "level": "AMAN",
        "label": "Aman (<80%)",
        "tone": "good",
        "short": "Dalam Batas Aman",
    }


def _resolve_cbg_estimate(cur, icd10_list, icd9_list, kelas_rawat, override_row=None):
    """Determine estimated INA-CBGs code and tariff from manual/E-Klaim override or ICD-10/ICD-9."""
    if override_row and float(override_row[2] or 0) > 0:
        return {
            "kode_cbg": override_row[0] or "CBG-CUSTOM",
            "deskripsi_cbg": override_row[1] or "Tarif Simulasi INA-CBGs",
            "tarif_cbg": float(override_row[2] or 0),
            "sumber_tarif": override_row[3] or "MANUAL_CASEMIX",
            "catatan_kendali": override_row[4] or "",
            "severity_level": 1,
            "has_primer": bool(icd10_list),
        }

    if not icd10_list:
        return {
            "kode_cbg": "-",
            "deskripsi_cbg": "Diagnosa Primer (ICD-10) belum diinput",
            "tarif_cbg": 0.0,
            "sumber_tarif": "BELUM_ADA_DIAGNOSA",
            "catatan_kendali": "",
            "severity_level": 1,
            "has_primer": False,
        }

    # Find primary ICD-10 (or first ICD-10)
    primer = next((d for d in icd10_list if "PRIMER" in str(d["kelompok"]).upper() or "UTAMA" in str(d["kelompok"]).upper()), icd10_list[0])
    primer_code = str(primer["kode"] or "").strip().upper()
    sekunder_count = max(0, len(icd10_list) - 1)
    has_icd9 = len(icd9_list) > 0

    severity = 1
    if sekunder_count >= 2:
        severity = 3
    elif sekunder_count == 1 or has_icd9:
        severity = 2

    cur.execute(
        """
        SELECT kode_cbg, deskripsi_cbg, icd10_patterns, is_bedah, tarif_cbg
        FROM master_tarif_inacbg
        WHERE kelas_rawat = %s
          AND severity_level = %s
        ORDER BY CASE WHEN icd10_patterns = '*' THEN 1 ELSE 0 END ASC, id ASC
        """,
        (kelas_rawat, severity),
    )
    refs = cur.fetchall()
    chosen = None
    fallback = None

    for kode_cbg, deskripsi, patterns_str, is_bedah, tarif_val in refs:
        pats = [p.strip().upper() for p in str(patterns_str or "").split(",") if p.strip()]
        if "*" in pats:
            fallback = (kode_cbg, deskripsi, float(tarif_val or 0))
            continue
        if any(primer_code.startswith(p) for p in pats):
            chosen = (kode_cbg, deskripsi, float(tarif_val or 0))
            # If surgical ICD-9 exists, prefer surgical CBG row if multiple match
            if has_icd9 == bool(is_bedah):
                break

    # If no specific code matched, bump standard medical/surgical estimate when ICD-9 procedure present
    if not chosen and fallback:
        base_tarif = fallback[2]
        if has_icd9:
            base_tarif = round(base_tarif * 1.35, 0)
        chosen = (fallback[0], fallback[1], base_tarif)

    if not chosen:
        chosen = ("Z-4-00-I", "Estimasi Standar Rawat Inap", 3200000.0)

    return {
        "kode_cbg": chosen[0],
        "deskripsi_cbg": chosen[1],
        "tarif_cbg": float(chosen[2] or 0),
        "sumber_tarif": "REFERENSI_CBG",
        "catatan_kendali": "",
        "severity_level": severity,
        "has_primer": True,
    }


def compute_visit_kendali_biaya(cur, kunjungan_id):
    """Compute real-time accrued billing breakdown vs INA-CBGs estimate for a visit."""
    cur.execute(
        """
        SELECT
            k.kunjungan_id,
            k.nomor_kunjungan,
            k.tanggal_kunjungan,
            p.no_rm,
            p.nama_lengkap,
            COALESCE(cb.cara_bayar_nama, '-') AS cara_bayar,
            COALESCE(pj.penjamin_nama, '-') AS penjamin,
            k.kunjungan_inap_id,
            COALESCE(r.ruangan_nama, '-') AS ruangan_nama,
            COALESCE(kp.kelas_pelayanan_nama, 'Kelas III') AS kelas_nama,
            COALESCE(kit.tanggal_inap, k.tanggal_kunjungan) AS masuk_dt,
            kit.tanggal_pulang,
            TRIM(
                COALESCE(d.gelar_depan || ' ', '') ||
                COALESCE(d.nama_dokter, '-') ||
                COALESCE(' ' || d.gelar_belakang, '')
            ) AS dpjp_nama
        FROM kunjungan_trx k
        JOIN pasien_mst p ON p.pasien_id = k.pasien_id
        LEFT JOIN cara_bayar_mst cb ON cb.cara_bayar_id = k.cara_bayar_id
        LEFT JOIN penjamin_mst pj ON pj.penjamin_id = k.penjamin_id
        LEFT JOIN kunjungan_inap_trx kit ON kit.kunjungan_inap_id = k.kunjungan_inap_id
        LEFT JOIN ruangan_mst r ON r.ruangan_id = COALESCE(kit.ruangan_id, k.ruangan_id)
        LEFT JOIN kelas_pelayanan_mst kp ON kp.kelas_pelayanan_id = COALESCE(kit.kelas_pelayanan_id, r.kelas_pelayanan_id)
        LEFT JOIN dokter_mst d ON d.dokter_id = COALESCE(kit.dpjp1_id, k.dokter_id)
        WHERE k.kunjungan_id = %s
        LIMIT 1
        """,
        (kunjungan_id,),
    )
    v = cur.fetchone()
    if not v:
        return None

    (
        kid, no_kunj, tgl_kunj, no_rm, nama_pasien,
        cara_bayar, penjamin, inap_id, ruangan_nama,
        kelas_nama, masuk_dt, tgl_pulang, dpjp_nama,
    ) = v

    # Check SEP safely via savepoint
    no_sep = ""
    sep_kelas = ""
    cur.execute("SAVEPOINT sp_kb_sep")
    try:
        cur.execute(
            """
            SELECT COALESCE(no_sep, ''), COALESCE(kls_rawat::text, '')
            FROM sep_trx
            WHERE kunjungan_id = %s
            ORDER BY sep_id DESC
            LIMIT 1
            """,
            (kid,),
        )
        sr = cur.fetchone()
        if sr:
            no_sep = sr[0] or ""
            sep_kelas = sr[1] or ""
        cur.execute("RELEASE SAVEPOINT sp_kb_sep")
    except Exception:
        cur.execute("ROLLBACK TO SAVEPOINT sp_kb_sep")

    is_bpjs = (
        "BPJS" in str(cara_bayar).upper()
        or "BPJS" in str(penjamin).upper()
        or "JKN" in str(penjamin).upper()
        or bool(no_sep)
    )
    kelas_rawat = _parse_kelas_rawat(sep_kelas or kelas_nama)

    # 1. Billing Tindakan, Lab, Radiologi, Kamar yang sudah di-posting ke kunjungan_detail
    cur.execute(
        """
        SELECT
            COALESCE(t.tindakan_nama, 'Tindakan'),
            COALESCE(NULLIF(kd.subtotal, 0), kd.jumlah * kd.harga, 0) AS nilai
        FROM kunjungan_detail kd
        LEFT JOIN tindakan_mst t ON t.tindakan_id = kd.tindakan_id
        WHERE kd.kunjungan_id = %s
        """,
        (kid,),
    )
    biaya_kamar = 0.0
    biaya_tindakan = 0.0
    biaya_lab = 0.0
    biaya_rad = 0.0

    for t_nama, nilai in cur.fetchall():
        amt = float(nilai or 0)
        low = str(t_nama or "").lower()
        if any(w in low for w in ("kamar", "akomodasi", "rawat inap", "icu", "ruang")):
            biaya_kamar += amt
        elif any(w in low for w in ("lab", "darah", "hematologi", "kimia", "urine", "patologi")):
            biaya_lab += amt
        elif any(w in low for w in ("rad", "rontgen", "x-ray", "usg", "ct scan", "mri", "thorax")):
            biaya_rad += amt
        else:
            biaya_tindakan += amt

    # Accrued room days fallback if no kamar posted in kunjungan_detail yet
    kamar_is_estimasi = False
    lama_hari = 1
    if inap_id and masuk_dt:
        end_ref = tgl_pulang or datetime.now()
        d_m = masuk_dt.date() if isinstance(masuk_dt, datetime) else masuk_dt
        d_k = end_ref.date() if isinstance(end_ref, datetime) else end_ref
        lama_hari = max(1, (d_k - d_m).days)
        if biaya_kamar <= 0:
            biaya_kamar = float(lama_hari * _daily_room_fallback_rate(kelas_nama))
            kamar_is_estimasi = True

    # 2. Biaya Obat (E-Resep)
    cur.execute(
        """
        SELECT COALESCE(SUM(op.grand_total), 0)
        FROM eresep_trx et
        JOIN obat_penjualan_trx op ON op.obat_penjualan_id = et.obat_penjualan_id
        WHERE et.kunjungan_id = %s
        """,
        (kid,),
    )
    biaya_obat = float((cur.fetchone() or [0])[0] or 0)

    # 3. Biaya BHP / BMHP
    cur.execute(
        """
        SELECT COALESCE(SUM(bd.subtotal), 0)
        FROM obat_penjualan_bhp_trx bh
        JOIN obat_penjualan_bhp_detail bd ON bd.obat_penjualan_bhp_id = bh.obat_penjualan_bhp_id
        WHERE bh.kunjungan_id = %s
        """,
        (kid,),
    )
    biaya_bhp = float((cur.fetchone() or [0])[0] or 0)

    total_billing = round(biaya_kamar + biaya_tindakan + biaya_obat + biaya_lab + biaya_rad + biaya_bhp, 0)

    # 4. ICD-10 & ICD-9 from Diagnosa tab
    cur.execute(
        """
        SELECT
            dx.diagnosa_x_kode,
            dx.diagnosa_x_nama,
            COALESCE(t.kelompok_diagnosa, 'Sekunder')
        FROM soap_diagnosa_icd10_trx t
        JOIN diagnosa_x_mst dx ON dx.diagnosa_x_id = t.diagnosa_x_id
        WHERE t.kunjungan_id = %s
        ORDER BY
            CASE WHEN LOWER(COALESCE(t.kelompok_diagnosa, '')) LIKE '%primer%' THEN 0 ELSE 1 END ASC,
            t.id ASC
        """,
        (kid,),
    )
    icd10_list = [
        {"kode": r[0] or "", "nama": r[1] or "", "kelompok": r[2] or "Sekunder"}
        for r in cur.fetchall()
    ]

    cur.execute(
        """
        SELECT d9.diagnosa_ix_kode, d9.diagnosa_ix_nama
        FROM soap_diagnosa_icd9_trx t
        JOIN diagnosa_ix_mst d9 ON d9.diagnosa_ix_id = t.diagnosa_ix_id
        WHERE t.kunjungan_id = %s
        ORDER BY t.id ASC
        """,
        (kid,),
    )
    icd9_list = [
        {"kode": r[0] or "", "nama": r[1] or ""}
        for r in cur.fetchall()
    ]

    # 5. Override / simulated CBG tariff
    cur.execute(
        """
        SELECT kode_cbg, deskripsi_cbg, tarif_inacbg, sumber_tarif, catatan_kendali
        FROM tr_casemix_kendali_biaya
        WHERE kunjungan_id = %s
        LIMIT 1
        """,
        (kid,),
    )
    override_row = cur.fetchone()
    cbg = _resolve_cbg_estimate(cur, icd10_list, icd9_list, kelas_rawat, override_row=override_row)

    tarif_cbg = float(cbg["tarif_cbg"] or 0)
    pct = round((total_billing / tarif_cbg) * 100.0, 1) if tarif_cbg > 0 else 0.0
    selisih = round(tarif_cbg - total_billing, 0) if tarif_cbg > 0 else 0.0
    warn = _classify_warning(pct) if tarif_cbg > 0 else {
        "level": "NO_CBG",
        "label": "Menunggu Diagnosa ICD-10",
        "tone": "muted",
        "short": "Belum Ada Estimasi CBG",
    }

    # Saran konstruktif untuk DPJP & Casemix
    saran = []
    if not cbg["has_primer"]:
        saran.append("Input Diagnosa Primer (ICD-10) di tab Diagnosa untuk menghitung estimasi plafon INA-CBGs.")
    elif warn["level"] == "OVER_LIMIT":
        saran.append("Total billing telah melebihi estimasi tarif INA-CBGs. Koordinasikan dengan tim Casemix untuk review diagnosis sekunder/komplikasi (ICD-10) atau prosedur (ICD-9) yang belum dikoding.")
        if biaya_obat > total_billing * 0.35:
            saran.append("Pos biaya Obat cukup dominan (>35%); evaluasi kesesuaian obat dengan FORNAS.")
    elif warn["level"] == "WASPADA":
        saran.append("Billing mendekati plafon INA-CBGs (>=80%). Pantau efisiensi order penunjang & obat pulang serta lengkapi koding diagnosis sekunder.")
    else:
        saran.append("Billing berjalan masih berada dalam batas aman tarif INA-CBGs.")

    return {
        "kunjungan_id": kid,
        "nomor_kunjungan": no_kunj or "-",
        "no_rm": no_rm or "-",
        "nama_pasien": nama_pasien or "-",
        "cara_bayar": cara_bayar,
        "penjamin": penjamin,
        "no_sep": no_sep,
        "is_bpjs": is_bpjs,
        "ruangan": ruangan_nama,
        "kelas_nama": kelas_nama,
        "kelas_rawat": kelas_rawat,
        "dpjp": (dpjp_nama or "-").strip() or "-",
        "lama_hari": lama_hari,
        "tanggal_masuk": _fmt_dt(masuk_dt),
        "tanggal_pulang": _fmt_dt(tgl_pulang),
        "breakdown": {
            "kamar": round(biaya_kamar, 0),
            "kamar_is_estimasi": kamar_is_estimasi,
            "tindakan": round(biaya_tindakan, 0),
            "obat": round(biaya_obat, 0),
            "laboratorium": round(biaya_lab, 0),
            "radiologi": round(biaya_rad, 0),
            "bhp": round(biaya_bhp, 0),
        },
        "total_billing": total_billing,
        "kode_cbg": cbg["kode_cbg"],
        "deskripsi_cbg": cbg["deskripsi_cbg"],
        "tarif_inacbg": tarif_cbg,
        "sumber_tarif": cbg["sumber_tarif"],
        "severity_level": cbg["severity_level"],
        "catatan_kendali": cbg["catatan_kendali"],
        "persentase": pct,
        "selisih": selisih,
        "status": warn,
        "icd10": icd10_list,
        "icd9": icd9_list,
        "saran": saran,
    }


@kendali_biaya_api.route("/api/casemix/kendali-biaya/pasien/<int:kunjungan_id>", methods=["GET"])
def get_kendali_biaya_pasien(kunjungan_id):
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    conn = None
    cur = None
    try:
        conn = get_db()
        cur = conn.cursor()
        ensure_kendali_biaya_schema(cur)
        conn.commit()

        data = compute_visit_kendali_biaya(cur, kunjungan_id)
        if not data:
            return jsonify({"success": False, "msg": "Kunjungan tidak ditemukan"}), 404
        return jsonify({"success": True, "data": data})
    except Exception as e:
        if conn:
            try:
                conn.rollback()
            except Exception:
                pass
        return jsonify({"success": False, "msg": str(e)}), 500
    finally:
        if cur:
            try:
                cur.close()
            except Exception:
                pass
        if conn:
            try:
                conn.close()
            except Exception:
                pass


@kendali_biaya_api.route("/api/casemix/kendali-biaya/pasien/<int:kunjungan_id>/set-tarif", methods=["POST"])
def set_tarif_kendali_biaya(kunjungan_id):
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    body = request.get_json() or {}
    kode_cbg = (body.get("kode_cbg") or "").strip().upper()
    deskripsi = (body.get("deskripsi_cbg") or "Simulasi / Override Tarif Casemix").strip()
    tarif_val = _to_float(body.get("tarif_inacbg"))
    kelas_rawat = _to_int(body.get("kelas_rawat")) or 3
    catatan = (body.get("catatan_kendali") or "").strip()
    reset_auto = bool(body.get("reset_auto", False))
    actor = session.get("display_name") or session.get("username") or "Casemix"

    conn = None
    cur = None
    try:
        conn = get_db()
        cur = conn.cursor()
        ensure_kendali_biaya_schema(cur)

        if reset_auto:
            cur.execute("DELETE FROM tr_casemix_kendali_biaya WHERE kunjungan_id = %s", (kunjungan_id,))
        else:
            if tarif_val <= 0:
                return jsonify({"success": False, "msg": "Nominal tarif INA-CBGs harus lebih dari 0"}), 400
            cur.execute(
                """
                INSERT INTO tr_casemix_kendali_biaya (
                    kunjungan_id, kode_cbg, deskripsi_cbg, kelas_rawat, tarif_inacbg,
                    sumber_tarif, catatan_kendali, updated_by, updated_at
                )
                VALUES (%s, %s, %s, %s, %s, 'MANUAL_CASEMIX', %s, %s, NOW())
                ON CONFLICT (kunjungan_id) DO UPDATE
                SET kode_cbg = EXCLUDED.kode_cbg,
                    deskripsi_cbg = EXCLUDED.deskripsi_cbg,
                    kelas_rawat = EXCLUDED.kelas_rawat,
                    tarif_inacbg = EXCLUDED.tarif_inacbg,
                    sumber_tarif = 'MANUAL_CASEMIX',
                    catatan_kendali = EXCLUDED.catatan_kendali,
                    updated_by = EXCLUDED.updated_by,
                    updated_at = NOW()
                """,
                (kunjungan_id, kode_cbg or "CBG-SIMULASI", deskripsi, kelas_rawat, tarif_val, catatan, actor),
            )
        conn.commit()
        updated = compute_visit_kendali_biaya(cur, kunjungan_id)
        return jsonify({"success": True, "data": updated, "msg": "Estimasi tarif INA-CBGs berhasil diperbarui."})
    except Exception as e:
        if conn:
            try:
                conn.rollback()
            except Exception:
                pass
        return jsonify({"success": False, "msg": str(e)}), 400
    finally:
        if cur:
            try:
                cur.close()
            except Exception:
                pass
        if conn:
            try:
                conn.close()
            except Exception:
                pass


@kendali_biaya_api.route("/api/casemix/kendali-biaya/batch", methods=["POST"])
def batch_kendali_biaya():
    """Return Kendali Biaya summary map for a list of kunjungan_ids (used by Casemix Daftar Pasien cards)."""
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    body = request.get_json() or {}
    ids = [i for i in (_to_int(x) for x in (body.get("kunjungan_ids") or [])) if i]
    if not ids:
        return jsonify({"success": True, "map": {}})

    conn = None
    cur = None
    try:
        conn = get_db()
        cur = conn.cursor()
        ensure_kendali_biaya_schema(cur)
        conn.commit()

        result_map = {}
        for kid in ids[:50]:
            res = compute_visit_kendali_biaya(cur, kid)
            if res and res["is_bpjs"]:
                result_map[str(kid)] = res
        return jsonify({"success": True, "map": result_map})
    except Exception as e:
        if conn:
            try:
                conn.rollback()
            except Exception:
                pass
        return jsonify({"success": False, "msg": str(e)}), 500
    finally:
        if cur:
            try:
                cur.close()
            except Exception:
                pass
        if conn:
            try:
                conn.close()
            except Exception:
                pass


@kendali_biaya_api.route("/api/casemix/kendali-biaya/dashboard", methods=["GET"])
def dashboard_kendali_biaya():
    """Aggregate all active / recent BPJS inpatient visits ranked highest cost-to-CBG ratio first."""
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    status_filter = (request.args.get("status") or "").strip().upper()
    ruangan_id = _to_int(request.args.get("ruangan_id"))
    q = (request.args.get("q") or "").strip()
    scope = (request.args.get("scope") or "SEMUA").strip().upper()

    conn = None
    cur = None
    try:
        conn = get_db()
        cur = conn.cursor()
        ensure_kendali_biaya_schema(cur)
        conn.commit()

        cur.execute(
            """
            SELECT ruangan_id, ruangan_nama
            FROM ruangan_mst
            WHERE instalasi_id = 5
              AND COALESCE(status, TRUE) = TRUE
            ORDER BY ruangan_nama ASC
            """
        )
        ruangan_list = [{"id": r[0], "nama": r[1]} for r in cur.fetchall()]

        where = [
            "k.batal_periksa_id IS NULL",
            """(
                UPPER(COALESCE(cb.cara_bayar_nama, '')) LIKE '%%BPJS%%'
                OR UPPER(COALESCE(pj.penjamin_nama, '')) LIKE '%%BPJS%%'
                OR UPPER(COALESCE(pj.penjamin_nama, '')) LIKE '%%JKN%%'
            )""",
        ]
        params = []
        if scope == "AKTIF":
            where.append("kit.tanggal_pulang IS NULL")
        elif scope == "PULANG":
            where.append("kit.tanggal_pulang IS NOT NULL")
        if ruangan_id:
            where.append("kit.ruangan_id = %s")
            params.append(ruangan_id)
        if q:
            like = f"%{q}%"
            where.append("(p.no_rm ILIKE %s OR p.nama_lengkap ILIKE %s OR k.nomor_kunjungan ILIKE %s)")
            params.extend([like, like, like])

        cur.execute(
            f"""
            SELECT k.kunjungan_id
            FROM kunjungan_inap_trx kit
            JOIN kunjungan_trx k ON k.kunjungan_id = kit.kunjungan_id
            JOIN pasien_mst p ON p.pasien_id = k.pasien_id
            LEFT JOIN cara_bayar_mst cb ON cb.cara_bayar_id = k.cara_bayar_id
            LEFT JOIN penjamin_mst pj ON pj.penjamin_id = k.penjamin_id
            WHERE {' AND '.join(where)}
            ORDER BY kit.tanggal_inap DESC NULLS LAST, kit.kunjungan_inap_id DESC
            LIMIT 120
            """,
            tuple(params),
        )
        k_ids = [r[0] for r in cur.fetchall()]

        all_rows = []
        kpi = {"total": 0, "aman": 0, "waspada": 0, "over_limit": 0, "no_cbg": 0, "total_defisit": 0.0}

        for kid in k_ids:
            item = compute_visit_kendali_biaya(cur, kid)
            if not item:
                continue
            lvl = item["status"]["level"]
            kpi["total"] += 1
            if lvl == "AMAN":
                kpi["aman"] += 1
            elif lvl == "WASPADA":
                kpi["waspada"] += 1
            elif lvl == "OVER_LIMIT":
                kpi["over_limit"] += 1
                if item["selisih"] < 0:
                    kpi["total_defisit"] += abs(item["selisih"])
            else:
                kpi["no_cbg"] += 1

            if status_filter and lvl != status_filter:
                continue
            all_rows.append(item)

        # Prioritaskan pasien dengan rasio % terbesar di paling atas
        all_rows.sort(key=lambda x: (x["persentase"], x["total_billing"]), reverse=True)

        return jsonify({
            "success": True,
            "kpi": kpi,
            "items": all_rows,
            "ruangan_list": ruangan_list,
        })
    except Exception as e:
        if conn:
            try:
                conn.rollback()
            except Exception:
                pass
        return jsonify({"success": False, "msg": str(e)}), 500
    finally:
        if cur:
            try:
                cur.close()
            except Exception:
                pass
        if conn:
            try:
                conn.close()
            except Exception:
                pass
