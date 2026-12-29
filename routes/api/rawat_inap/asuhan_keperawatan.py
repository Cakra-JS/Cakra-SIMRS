from datetime import datetime
from io import BytesIO
from flask import Blueprint, jsonify, request, send_file, session
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from extensions.db import get_db

asuhan_keperawatan_api = Blueprint("asuhan_keperawatan_api", __name__)

_ASKEP_SCHEMA_READY = False


def _to_int(val):
    if val in (None, "", "null", "undefined"):
        return None
    try:
        return int(val)
    except Exception:
        return None


def _parse_bool(val, default=True):
    if val is None or val == "":
        return default
    if isinstance(val, bool):
        return val
    s = str(val).strip().lower()
    if s in ("1", "true", "ya", "aktif", "yes"):
        return True
    if s in ("0", "false", "tidak", "nonaktif", "tidak aktif", "no"):
        return False
    return default


# ============================================================
# TAB CONFIGURATION (9 MASTER TAB ASUHAN KEPERAWATAN)
# ============================================================
ASKEP_TABS = {
    "diagnosa": {
        "label": "Diagnosa Keperawatan",
        "table": "askep_diagnosa_mst",
        "pk": "diagnosa_keperawatan_id",
        "has_diag_fk": False,
        "has_kode": True,
        "kode_col": "kode_diagnosa",
        "nama_col": "nama_diagnosa",
        "col_headers": ["Kode Diagnosa", "Diagnosa Keperawatan", "Deskripsi"],
        "col_keys": ["col1", "col2", "col3"],
    },
    "batas_karakteristik": {
        "label": "Batas Karakteristik",
        "table": "askep_batas_karakteristik_mst",
        "pk": "id",
        "has_diag_fk": True,
        "has_kode": False,
        "nama_col": "nama_item",
        "col_headers": ["Diagnosa Keperawatan", "Batas Karakteristik", "Deskripsi / Keterangan"],
        "col_keys": ["col1", "col2", "col3"],
    },
    "faktor_risiko": {
        "label": "Faktor Risiko",
        "table": "askep_faktor_risiko_mst",
        "pk": "id",
        "has_diag_fk": True,
        "has_kode": False,
        "nama_col": "nama_item",
        "col_headers": ["Diagnosa Keperawatan", "Faktor Risiko", "Deskripsi / Keterangan"],
        "col_keys": ["col1", "col2", "col3"],
    },
    "faktor_berhubungan": {
        "label": "Faktor yang Berhubungan",
        "table": "askep_faktor_berhubungan_mst",
        "pk": "id",
        "has_diag_fk": True,
        "has_kode": False,
        "nama_col": "nama_item",
        "col_headers": ["Diagnosa Keperawatan", "Faktor yang Berhubungan", "Deskripsi / Keterangan"],
        "col_keys": ["col1", "col2", "col3"],
    },
    "tujuan": {
        "label": "Tujuan",
        "table": "askep_tujuan_mst",
        "pk": "id",
        "has_diag_fk": True,
        "has_kode": True,
        "kode_col": "kode",
        "nama_col": "nama_item",
        "col_headers": ["Diagnosa Keperawatan", "Tujuan / Luaran (SLKI/NOC)", "Target / Ekspektasi"],
        "col_keys": ["col1", "col2", "col3"],
    },
    "kriteria_hasil": {
        "label": "Kriteria Dan Hasil",
        "table": "askep_kriteria_hasil_mst",
        "pk": "id",
        "has_diag_fk": True,
        "parent_col": "tujuan_id",
        "parent_table": "askep_tujuan_mst",
        "has_kode": False,
        "nama_col": "nama_item",
        "col_headers": ["Diagnosa Keperawatan", "Kriteria Dan Hasil", "Skala / Indikator"],
        "col_keys": ["col1", "col2", "col3"],
    },
    "tanda_gejala": {
        "label": "Tanda Gejala",
        "table": "askep_tanda_gejala_mst",
        "pk": "id",
        "has_diag_fk": True,
        "has_kategori": True,
        "has_kode": False,
        "nama_col": "nama_item",
        "col_headers": ["Diagnosa Keperawatan", "Tanda & Gejala", "Kategori / Keterangan"],
        "col_keys": ["col1", "col2", "col3"],
    },
    "intervensi": {
        "label": "Intervensi",
        "table": "askep_intervensi_mst",
        "pk": "id",
        "has_diag_fk": True,
        "has_kode": True,
        "kode_col": "kode",
        "nama_col": "nama_item",
        "col_headers": ["Diagnosa Keperawatan", "Intervensi (SIKI/NIC)", "Deskripsi / Panduan"],
        "col_keys": ["col1", "col2", "col3"],
    },
    "implementasi": {
        "label": "Implementasi Keperawatan",
        "table": "askep_implementasi_mst",
        "pk": "id",
        "has_diag_fk": True,
        "parent_col": "intervensi_id",
        "parent_table": "askep_intervensi_mst",
        "has_kode": False,
        "nama_col": "nama_item",
        "col_headers": ["Diagnosa Keperawatan", "Implementasi Keperawatan", "Tindakan / Keterangan"],
        "col_keys": ["col1", "col2", "col3"],
    },
}


def ensure_asuhan_keperawatan_schema(cur, seed_defaults=True):
    """Ensure all 9 Asuhan Keperawatan master tables, starter data, and sidebar menu exist."""
    global _ASKEP_SCHEMA_READY
    if _ASKEP_SCHEMA_READY:
        return

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS askep_diagnosa_mst (
            diagnosa_keperawatan_id SERIAL PRIMARY KEY,
            kode_diagnosa VARCHAR(30) NOT NULL,
            nama_diagnosa VARCHAR(255) NOT NULL,
            deskripsi TEXT DEFAULT '',
            aktif BOOLEAN NOT NULL DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT NOW(),
            updated_at TIMESTAMP DEFAULT NOW()
        )
        """
    )

    for tbl in (
        "askep_batas_karakteristik_mst",
        "askep_faktor_risiko_mst",
        "askep_faktor_berhubungan_mst",
    ):
        cur.execute(
            f"""
            CREATE TABLE IF NOT EXISTS {tbl} (
                id SERIAL PRIMARY KEY,
                diagnosa_keperawatan_id INTEGER REFERENCES askep_diagnosa_mst(diagnosa_keperawatan_id) ON DELETE SET NULL,
                nama_item VARCHAR(255) NOT NULL,
                deskripsi TEXT DEFAULT '',
                aktif BOOLEAN NOT NULL DEFAULT TRUE,
                created_at TIMESTAMP DEFAULT NOW(),
                updated_at TIMESTAMP DEFAULT NOW()
            )
            """
        )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS askep_tujuan_mst (
            id SERIAL PRIMARY KEY,
            diagnosa_keperawatan_id INTEGER REFERENCES askep_diagnosa_mst(diagnosa_keperawatan_id) ON DELETE SET NULL,
            kode VARCHAR(30) DEFAULT '',
            nama_item VARCHAR(255) NOT NULL,
            deskripsi TEXT DEFAULT '',
            aktif BOOLEAN NOT NULL DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT NOW(),
            updated_at TIMESTAMP DEFAULT NOW()
        )
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS askep_kriteria_hasil_mst (
            id SERIAL PRIMARY KEY,
            diagnosa_keperawatan_id INTEGER REFERENCES askep_diagnosa_mst(diagnosa_keperawatan_id) ON DELETE SET NULL,
            tujuan_id INTEGER REFERENCES askep_tujuan_mst(id) ON DELETE SET NULL,
            nama_item VARCHAR(255) NOT NULL,
            deskripsi TEXT DEFAULT '',
            aktif BOOLEAN NOT NULL DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT NOW(),
            updated_at TIMESTAMP DEFAULT NOW()
        )
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS askep_tanda_gejala_mst (
            id SERIAL PRIMARY KEY,
            diagnosa_keperawatan_id INTEGER REFERENCES askep_diagnosa_mst(diagnosa_keperawatan_id) ON DELETE SET NULL,
            kategori VARCHAR(80) DEFAULT 'Mayor - Subjektif',
            nama_item VARCHAR(255) NOT NULL,
            deskripsi TEXT DEFAULT '',
            aktif BOOLEAN NOT NULL DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT NOW(),
            updated_at TIMESTAMP DEFAULT NOW()
        )
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS askep_intervensi_mst (
            id SERIAL PRIMARY KEY,
            diagnosa_keperawatan_id INTEGER REFERENCES askep_diagnosa_mst(diagnosa_keperawatan_id) ON DELETE SET NULL,
            kode VARCHAR(30) DEFAULT '',
            nama_item VARCHAR(255) NOT NULL,
            deskripsi TEXT DEFAULT '',
            aktif BOOLEAN NOT NULL DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT NOW(),
            updated_at TIMESTAMP DEFAULT NOW()
        )
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS askep_implementasi_mst (
            id SERIAL PRIMARY KEY,
            diagnosa_keperawatan_id INTEGER REFERENCES askep_diagnosa_mst(diagnosa_keperawatan_id) ON DELETE SET NULL,
            intervensi_id INTEGER REFERENCES askep_intervensi_mst(id) ON DELETE SET NULL,
            nama_item VARCHAR(255) NOT NULL,
            deskripsi TEXT DEFAULT '',
            aktif BOOLEAN NOT NULL DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT NOW(),
            updated_at TIMESTAMP DEFAULT NOW()
        )
        """
    )

    # Auto-register menu "Master Asuhan Keperawatan" in Rawat Inap (modul_id = 14)
    cur.execute("SAVEPOINT sp_askep_menu")
    try:
        cur.execute(
            "SELECT menu_id FROM menu_mst WHERE route = %s LIMIT 1",
            ("rawat_inap.asuhan_keperawatan",),
        )
        if not cur.fetchone():
            cur.execute(
                """
                SELECT GREATEST(COALESCE(MAX(urut), 90), 90) + 1
                FROM menu_mst
                WHERE modul_id = 14
                """
            )
            next_urut = (cur.fetchone() or [91])[0]
            cur.execute(
                """
                INSERT INTO menu_mst (modul_id, menu_nama, route, icon, menu_group, urut)
                VALUES (14, %s, %s, %s, %s, %s)
                RETURNING menu_id
                """,
                (
                    "Master Asuhan Keperawatan",
                    "rawat_inap.asuhan_keperawatan",
                    "askep.png",
                    "Master Data",
                    next_urut,
                ),
            )
            new_menu_row = cur.fetchone()
            if new_menu_row:
                new_menu_id = new_menu_row[0]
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
        cur.execute("RELEASE SAVEPOINT sp_askep_menu")
    except Exception:
        cur.execute("ROLLBACK TO SAVEPOINT sp_askep_menu")

    if seed_defaults:
        _seed_starter_askep_data(cur)

    _ASKEP_SCHEMA_READY = True


def _seed_starter_askep_data(cur):
    """Populate initial standard nursing master items only when askep_diagnosa_mst is empty."""
    cur.execute("SAVEPOINT sp_askep_seed")
    try:
        cur.execute("SELECT COUNT(*) FROM askep_diagnosa_mst")
        cnt = (cur.fetchone() or [0])[0]
        if cnt and cnt > 0:
            cur.execute("RELEASE SAVEPOINT sp_askep_seed")
            return

        starter_diagnoses = [
            ("00105", "Diskontinuitas pemberian ASI", "Berhentinya kontinuitas pemberian ASI yg dpt mengganggu keberhasilan menyusui"),
            ("00013", "Diare", "Pengeluaran feses yang sering, lunak, dan tidak berbentuk"),
            ("00029", "Penurunan curah jantung", "Ketidakadekuatan jantung memompa darah untuk memenuhi kebutuhan metabolisme tubuh"),
            ("00027", "Defisit Volume Cairan", "Penurunan cairan intravaskuler, interstisial, dan/atau intraseluler"),
            ("00298", "Intoleransi aktivitas", "Ketidakcukupan energi untuk melakukan aktivitas sehari-hari"),
            ("00108", "Defisit perawatan diri : mandi", "Hambatan kemampuan untuk melakukan atau menyelesaikan aktivitas mandi secara mandiri"),
            ("00102", "Defisit perawatan diri : makan", "Hambatan kemampuan untuk melakukan atau menyelesaikan aktivitas makan secara mandiri"),
            ("00126", "Defisit Pengetahuan", "Ketiadaan atau kurangnya informasi kognitif yang berkaitan dengan topik tertentu"),
            ("00082", "Hambatan mobilitas fisik", "Keterbatasan dalam gerakan fisik dari satu atau lebih ekstremitas secara mandiri"),
            ("00124", "Putus asa", "Kondisi subjektif individu yang melihat keterbatasan alternatif atau pilihan pribadi yang tersedia"),
            ("00132", "Nyeri Akut", "Pengalaman sensorik atau emosional yang berkaitan dengan kerusakan jaringan aktual atau fungsional"),
            ("00007", "Hipertermia", "Suhu tubuh meningkat di atas rentang normal tubuh"),
            ("00032", "Ketidakefektifan Pola Napas", "Inspirasi dan/atau ekspirasi yang tidak memberikan ventilasi adekuat"),
        ]

        diag_id_by_kode = {}
        for kode, nama, desc in starter_diagnoses:
            cur.execute(
                """
                INSERT INTO askep_diagnosa_mst (kode_diagnosa, nama_diagnosa, deskripsi, aktif)
                VALUES (%s, %s, %s, TRUE)
                RETURNING diagnosa_keperawatan_id
                """,
                (kode, nama, desc),
            )
            diag_id_by_kode[kode] = cur.fetchone()[0]

        for kode, nama_bk, desc in [
            ("00013", "Nyeri abdomen dan bising usus hiperaktif", "Defekasi lebih dari 3 kali dalam 24 jam dengan konsistensi feses cair"),
            ("00027", "Membran mukosa kering dan turgor kulit menurun", "Penurunan haluaran urine dan peningkatan frekuensi nadi"),
            ("00132", "Pasien mengeluh nyeri dan tampak meringis", "Skala nyeri >= 4, bersikap protektif, gelisah"),
            ("00007", "Suhu tubuh di atas nilai normal (> 37,5 C)", "Kulit terasa hangat dan kemerahan"),
        ]:
            cur.execute(
                "INSERT INTO askep_batas_karakteristik_mst (diagnosa_keperawatan_id, nama_item, deskripsi) VALUES (%s, %s, %s)",
                (diag_id_by_kode[kode], nama_bk, desc),
            )

        for kode, nama_fr, desc in [
            ("00027", "Kehilangan cairan aktif melalui saluran cerna", "Muntah berulang atau diare masif"),
            ("00029", "Perubahan irama, frekuensi, atau kontraktilitas jantung", "Riwayat penyakit kardiovaskuler"),
            ("00082", "Penurunan kekuatan otot dan kekakuan sendi", "Tirah baring lama pasca tindakan/penyakit akut"),
        ]:
            cur.execute(
                "INSERT INTO askep_faktor_risiko_mst (diagnosa_keperawatan_id, nama_item, deskripsi) VALUES (%s, %s, %s)",
                (diag_id_by_kode[kode], nama_fr, desc),
            )

        for kode, nama_fb, desc in [
            ("00013", "Proses infeksi atau iritasi gastrointestinal", "Inflamasi mukosa usus atau malabsorpsi"),
            ("00132", "Agen pencedera fisiologis / fisik", "Inflamasi, iskemia, atau luka pasca operasi"),
            ("00126", "Kurang terpapar informasi kesehatan", "Ketidakfamiliaran terhadap sumber informasi medis"),
        ]:
            cur.execute(
                "INSERT INTO askep_faktor_berhubungan_mst (diagnosa_keperawatan_id, nama_item, deskripsi) VALUES (%s, %s, %s)",
                (diag_id_by_kode[kode], nama_fb, desc),
            )

        tujuan_map = {}
        for kode, kd_tuj, nama_tuj, desc in [
            ("00013", "L.04033", "Eliminasi Fekal Membaik", "Setelah dilakukan intervensi 3x24 jam diharapkan eliminasi fekal membaik"),
            ("00027", "L.03020", "Status Cairan Membaik", "Setelah dilakukan intervensi 1x24 jam diharapkan keseimbangan cairan terpenuhi"),
            ("00132", "L.08066", "Tingkat Nyeri Menurun", "Setelah dilakukan intervensi 3x24 jam diharapkan keluhan nyeri menurun"),
            ("00007", "L.14134", "Termoregulasi Membaik", "Setelah dilakukan intervensi 1x24 jam diharapkan suhu tubuh dalam rentang normal"),
        ]:
            cur.execute(
                "INSERT INTO askep_tujuan_mst (diagnosa_keperawatan_id, kode, nama_item, deskripsi) VALUES (%s, %s, %s, %s) RETURNING id",
                (diag_id_by_kode[kode], kd_tuj, nama_tuj, desc),
            )
            tujuan_map[kode] = cur.fetchone()[0]

        for kode, nama_kh, desc in [
            ("00013", "Konsistensi feses membaik dan frekuensi defekasi menurun", "Skor target: 5 (Membaik)"),
            ("00027", "Turgor kulit membaik, membran mukosa lembab", "Skor target: 5 (Membaik); Intake = Output"),
            ("00132", "Keluhan nyeri menurun dan ekspresi wajah rileks", "Skor nyeri <= 2 (skala 0-10)"),
            ("00007", "Suhu tubuh normal 36,5 C - 37,2 C", "Menggigil menurun dan akral hangat"),
        ]:
            cur.execute(
                "INSERT INTO askep_kriteria_hasil_mst (diagnosa_keperawatan_id, tujuan_id, nama_item, deskripsi) VALUES (%s, %s, %s, %s)",
                (diag_id_by_kode[kode], tujuan_map.get(kode), nama_kh, desc),
            )

        for kode, kat, nama_tg, desc in [
            ("00013", "Mayor - Objektif", "Defekasi lebih dari 3 kali dalam 24 jam", "Feses lembek atau cair"),
            ("00132", "Mayor - Subjektif", "Mengeluh nyeri", "Pasien menyampaikan lokasi, durasi, dan intensitas nyeri"),
            ("00007", "Mayor - Objektif", "Suhu tubuh di atas nilai normal", "Takikardia atau takipnea menyertai demam"),
        ]:
            cur.execute(
                "INSERT INTO askep_tanda_gejala_mst (diagnosa_keperawatan_id, kategori, nama_item, deskripsi) VALUES (%s, %s, %s, %s)",
                (diag_id_by_kode[kode], kat, nama_tg, desc),
            )

        interv_map = {}
        for kode, kd_int, nama_int, desc in [
            ("00013", "I.03101", "Manajemen Diare", "Observasi identifikasi penyebab diare, pantau warna/volume/frekuensi feses, kolaborasi pemberian cairan IV & obat antidiare"),
            ("00027", "I.03116", "Manajemen Hipovolemia", "Periksa tanda dan gejala hipovolemia, monitor intake dan output cairan, berikan asupan cairan oral/IV"),
            ("00132", "I.08238", "Manajemen Nyeri", "Identifikasi PQRST nyeri, ajarkan teknik nonfarmakologis relaksasi napas dalam, kolaborasi pemberian analgetik"),
            ("00007", "I.15506", "Manajemen Hipertermia", "Monitor suhu tubuh berkala, longgarkan pakaian, lakukan kompres hangat, kolaborasi antipiretik"),
        ]:
            cur.execute(
                "INSERT INTO askep_intervensi_mst (diagnosa_keperawatan_id, kode, nama_item, deskripsi) VALUES (%s, %s, %s, %s) RETURNING id",
                (diag_id_by_kode[kode], kd_int, nama_int, desc),
            )
            interv_map[kode] = cur.fetchone()[0]

        for kode, nama_imp, desc in [
            ("00013", "Memantau frekuensi, konsistensi, dan volume BAB setiap shift", "Dokumentasikan karakteristik feses dan tanda dehidrasi pada CPPT"),
            ("00027", "Menghitung balance cairan intake-output per 24 jam", "Evaluasi kecukupan rehidrasi oral maupun parenteral"),
            ("00132", "Melakukan pengkajian skala nyeri ulang 1 jam pasca intervensi", "Latih relaksasi napas dalam dan berikan posisi nyaman"),
            ("00007", "Mengukur suhu aksila tiap 4 jam dan memberikan kompres hangat", "Evaluasi respons penurunan suhu setelah pemberian antipiretik"),
        ]:
            cur.execute(
                "INSERT INTO askep_implementasi_mst (diagnosa_keperawatan_id, intervensi_id, nama_item, deskripsi) VALUES (%s, %s, %s, %s)",
                (diag_id_by_kode[kode], interv_map.get(kode), nama_imp, desc),
            )

        cur.execute("RELEASE SAVEPOINT sp_askep_seed")
    except Exception:
        cur.execute("ROLLBACK TO SAVEPOINT sp_askep_seed")


# ============================================================
# QUERY BUILDER PER TAB
# ============================================================
def _build_select_parts(tab_key):
    cfg = ASKEP_TABS[tab_key]
    tbl = cfg["table"]

    if tab_key == "diagnosa":
        select_sql = """
            SELECT
                m.diagnosa_keperawatan_id AS item_id,
                m.kode_diagnosa AS col1,
                m.nama_diagnosa AS col2,
                COALESCE(m.deskripsi, '') AS col3,
                m.aktif AS aktif,
                NULL::INTEGER AS diagnosa_keperawatan_id,
                '' AS diagnosa_label,
                m.kode_diagnosa AS kode_raw,
                m.nama_diagnosa AS nama_raw,
                NULL::INTEGER AS parent_id,
                '' AS parent_label,
                '' AS kategori_raw
            FROM askep_diagnosa_mst m
        """
        col1_expr = "COALESCE(m.kode_diagnosa, '')"
        col2_expr = "COALESCE(m.nama_diagnosa, '')"
        col3_expr = "COALESCE(m.deskripsi, '')"
    elif tab_key == "kriteria_hasil":
        select_sql = """
            SELECT
                m.id AS item_id,
                TRIM(BOTH ' ' FROM COALESCE(d.kode_diagnosa || ' - ', '') || COALESCE(d.nama_diagnosa, '-')) AS col1,
                m.nama_item AS col2,
                CASE
                    WHEN COALESCE(t.nama_item, '') <> '' AND COALESCE(m.deskripsi, '') <> '' THEN t.nama_item || ' • ' || m.deskripsi
                    WHEN COALESCE(t.nama_item, '') <> '' THEN t.nama_item
                    ELSE COALESCE(m.deskripsi, '')
                END AS col3,
                m.aktif AS aktif,
                m.diagnosa_keperawatan_id,
                TRIM(BOTH ' ' FROM COALESCE(d.kode_diagnosa || ' - ', '') || COALESCE(d.nama_diagnosa, '')) AS diagnosa_label,
                '' AS kode_raw,
                m.nama_item AS nama_raw,
                m.tujuan_id AS parent_id,
                COALESCE(t.nama_item, '') AS parent_label,
                '' AS kategori_raw
            FROM askep_kriteria_hasil_mst m
            LEFT JOIN askep_diagnosa_mst d ON d.diagnosa_keperawatan_id = m.diagnosa_keperawatan_id
            LEFT JOIN askep_tujuan_mst t ON t.id = m.tujuan_id
        """
        col1_expr = "COALESCE(d.kode_diagnosa, '') || ' ' || COALESCE(d.nama_diagnosa, '')"
        col2_expr = "COALESCE(m.nama_item, '')"
        col3_expr = "COALESCE(t.nama_item, '') || ' ' || COALESCE(m.deskripsi, '')"
    elif tab_key == "tanda_gejala":
        select_sql = """
            SELECT
                m.id AS item_id,
                TRIM(BOTH ' ' FROM COALESCE(d.kode_diagnosa || ' - ', '') || COALESCE(d.nama_diagnosa, '-')) AS col1,
                m.nama_item AS col2,
                CASE
                    WHEN COALESCE(m.kategori, '') <> '' AND COALESCE(m.deskripsi, '') <> '' THEN '[' || m.kategori || '] ' || m.deskripsi
                    WHEN COALESCE(m.kategori, '') <> '' THEN m.kategori
                    ELSE COALESCE(m.deskripsi, '')
                END AS col3,
                m.aktif AS aktif,
                m.diagnosa_keperawatan_id,
                TRIM(BOTH ' ' FROM COALESCE(d.kode_diagnosa || ' - ', '') || COALESCE(d.nama_diagnosa, '')) AS diagnosa_label,
                '' AS kode_raw,
                m.nama_item AS nama_raw,
                NULL::INTEGER AS parent_id,
                '' AS parent_label,
                COALESCE(m.kategori, 'Mayor - Subjektif') AS kategori_raw
            FROM askep_tanda_gejala_mst m
            LEFT JOIN askep_diagnosa_mst d ON d.diagnosa_keperawatan_id = m.diagnosa_keperawatan_id
        """
        col1_expr = "COALESCE(d.kode_diagnosa, '') || ' ' || COALESCE(d.nama_diagnosa, '')"
        col2_expr = "COALESCE(m.nama_item, '')"
        col3_expr = "COALESCE(m.kategori, '') || ' ' || COALESCE(m.deskripsi, '')"
    elif tab_key == "implementasi":
        select_sql = """
            SELECT
                m.id AS item_id,
                TRIM(BOTH ' ' FROM COALESCE(d.kode_diagnosa || ' - ', '') || COALESCE(d.nama_diagnosa, '-')) AS col1,
                m.nama_item AS col2,
                CASE
                    WHEN COALESCE(iv.nama_item, '') <> '' AND COALESCE(m.deskripsi, '') <> '' THEN iv.nama_item || ' • ' || m.deskripsi
                    WHEN COALESCE(iv.nama_item, '') <> '' THEN iv.nama_item
                    ELSE COALESCE(m.deskripsi, '')
                END AS col3,
                m.aktif AS aktif,
                m.diagnosa_keperawatan_id,
                TRIM(BOTH ' ' FROM COALESCE(d.kode_diagnosa || ' - ', '') || COALESCE(d.nama_diagnosa, '')) AS diagnosa_label,
                '' AS kode_raw,
                m.nama_item AS nama_raw,
                m.intervensi_id AS parent_id,
                COALESCE(iv.nama_item, '') AS parent_label,
                '' AS kategori_raw
            FROM askep_implementasi_mst m
            LEFT JOIN askep_diagnosa_mst d ON d.diagnosa_keperawatan_id = m.diagnosa_keperawatan_id
            LEFT JOIN askep_intervensi_mst iv ON iv.id = m.intervensi_id
        """
        col1_expr = "COALESCE(d.kode_diagnosa, '') || ' ' || COALESCE(d.nama_diagnosa, '')"
        col2_expr = "COALESCE(m.nama_item, '')"
        col3_expr = "COALESCE(iv.nama_item, '') || ' ' || COALESCE(m.deskripsi, '')"
    else:
        kode_expr = "COALESCE(m.kode, '')" if cfg.get("has_kode") else "''"
        select_sql = f"""
            SELECT
                m.id AS item_id,
                TRIM(BOTH ' ' FROM COALESCE(d.kode_diagnosa || ' - ', '') || COALESCE(d.nama_diagnosa, '-')) AS col1,
                CASE
                    WHEN {kode_expr} <> '' THEN '[' || {kode_expr} || '] ' || m.nama_item
                    ELSE m.nama_item
                END AS col2,
                COALESCE(m.deskripsi, '') AS col3,
                m.aktif AS aktif,
                m.diagnosa_keperawatan_id,
                TRIM(BOTH ' ' FROM COALESCE(d.kode_diagnosa || ' - ', '') || COALESCE(d.nama_diagnosa, '')) AS diagnosa_label,
                {kode_expr} AS kode_raw,
                m.nama_item AS nama_raw,
                NULL::INTEGER AS parent_id,
                '' AS parent_label,
                '' AS kategori_raw
            FROM {tbl} m
            LEFT JOIN askep_diagnosa_mst d ON d.diagnosa_keperawatan_id = m.diagnosa_keperawatan_id
        """
        col1_expr = "COALESCE(d.kode_diagnosa, '') || ' ' || COALESCE(d.nama_diagnosa, '')"
        col2_expr = f"{kode_expr} || ' ' || COALESCE(m.nama_item, '')"
        col3_expr = "COALESCE(m.deskripsi, '')"

    return select_sql, col1_expr, col2_expr, col3_expr


def _query_tab_rows(cur, tab_key, args, paginate=True):
    cfg = ASKEP_TABS[tab_key]
    pk = cfg["pk"]
    select_sql, col1_expr, col2_expr, col3_expr = _build_select_parts(tab_key)

    where_clauses = ["1=1"]
    params = []

    col1 = (args.get("col1") or "").strip()
    col2 = (args.get("col2") or "").strip()
    col3 = (args.get("col3") or "").strip()
    aktif_raw = (args.get("aktif") or "").strip().lower()
    diag_id = _to_int(args.get("diagnosa_id"))
    q = (args.get("q") or "").strip()

    if col1:
        where_clauses.append(f"{col1_expr} ILIKE %s")
        params.append(f"%{col1}%")
    if col2:
        where_clauses.append(f"{col2_expr} ILIKE %s")
        params.append(f"%{col2}%")
    if col3:
        where_clauses.append(f"{col3_expr} ILIKE %s")
        params.append(f"%{col3}%")
    if aktif_raw in ("1", "true", "aktif"):
        where_clauses.append("m.aktif = TRUE")
    elif aktif_raw in ("0", "false", "nonaktif", "tidak aktif"):
        where_clauses.append("m.aktif = FALSE")

    if diag_id:
        col_diag = "m.diagnosa_keperawatan_id"
        where_clauses.append(f"{col_diag} = %s")
        params.append(diag_id)

    if q:
        where_clauses.append(f"({col1_expr} ILIKE %s OR {col2_expr} ILIKE %s OR {col3_expr} ILIKE %s)")
        like_q = f"%{q}%"
        params.extend([like_q, like_q, like_q])

    where_sql = " WHERE " + " AND ".join(where_clauses)

    sort_dir = "DESC" if (args.get("sort") or "").lower() == "desc" else "ASC"
    order_col = "m.kode_diagnosa" if tab_key == "diagnosa" else f"m.{pk}"

    count_from = select_sql.split("FROM ", 1)[1]
    cur.execute(f"SELECT COUNT(*) FROM {count_from} {where_sql}", tuple(params))
    total = (cur.fetchone() or [0])[0]

    limit_sql = ""
    page = max(1, _to_int(args.get("page")) or 1)
    per_page = min(200, max(1, _to_int(args.get("per_page")) or 10))
    if paginate:
        offset = (page - 1) * per_page
        limit_sql = " LIMIT %s OFFSET %s"
        query_params = list(params) + [per_page, offset]
    else:
        query_params = list(params)

    cur.execute(
        f"{select_sql} {where_sql} ORDER BY {order_col} {sort_dir}, m.{pk} {sort_dir} {limit_sql}",
        tuple(query_params),
    )
    rows = []
    for r in cur.fetchall():
        rows.append({
            "id": r[0],
            "col1": r[1] or "-",
            "col2": r[2] or "-",
            "col3": r[3] or "-",
            "aktif": bool(r[4]),
            "diagnosa_keperawatan_id": r[5],
            "diagnosa_label": r[6] or "",
            "kode": r[7] or "",
            "nama": r[8] or "",
            "parent_id": r[9],
            "parent_label": r[10] or "",
            "kategori": r[11] or "",
            "deskripsi_raw": r[3] if tab_key not in ("kriteria_hasil", "tanda_gejala", "implementasi") else "",
        })

    return rows, total, page, per_page


# ============================================================
# ROUTES
# ============================================================
@asuhan_keperawatan_api.route("/api/rawat_inap/asuhan_keperawatan/options", methods=["GET"])
def askep_options():
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_asuhan_keperawatan_schema(cur)
        conn.commit()

        cur.execute(
            """
            SELECT diagnosa_keperawatan_id, kode_diagnosa, nama_diagnosa, aktif
            FROM askep_diagnosa_mst
            ORDER BY kode_diagnosa ASC, nama_diagnosa ASC
            """
        )
        diagnosa_list = [
            {"id": r[0], "kode": r[1], "nama": r[2], "aktif": bool(r[3])}
            for r in cur.fetchall()
        ]

        cur.execute(
            """
            SELECT id, diagnosa_keperawatan_id, kode, nama_item, aktif
            FROM askep_tujuan_mst
            ORDER BY id ASC
            """
        )
        tujuan_list = [
            {"id": r[0], "diagnosa_keperawatan_id": r[1], "kode": r[2] or "", "nama": r[3], "aktif": bool(r[4])}
            for r in cur.fetchall()
        ]

        cur.execute(
            """
            SELECT id, diagnosa_keperawatan_id, kode, nama_item, aktif
            FROM askep_intervensi_mst
            ORDER BY id ASC
            """
        )
        intervensi_list = [
            {"id": r[0], "diagnosa_keperawatan_id": r[1], "kode": r[2] or "", "nama": r[3], "aktif": bool(r[4])}
            for r in cur.fetchall()
        ]

        tab_counts = {}
        for key, cfg in ASKEP_TABS.items():
            cur.execute(f"SELECT COUNT(*) FROM {cfg['table']}")
            tab_counts[key] = (cur.fetchone() or [0])[0]

        return jsonify({
            "success": True,
            "diagnosa_list": diagnosa_list,
            "tujuan_list": tujuan_list,
            "intervensi_list": intervensi_list,
            "tab_counts": tab_counts,
        })
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "msg": str(e)}), 500
    finally:
        cur.close()
        conn.close()


@asuhan_keperawatan_api.route("/api/rawat_inap/asuhan_keperawatan/<string:tab>/list", methods=["GET"])
def askep_list(tab):
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401
    if tab not in ASKEP_TABS:
        return jsonify({"success": False, "msg": "Tab tidak valid"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_asuhan_keperawatan_schema(cur)
        conn.commit()

        rows, total, page, per_page = _query_tab_rows(cur, tab, request.args, paginate=True)
        total_pages = max(1, (total + per_page - 1) // per_page)
        return jsonify({
            "success": True,
            "tab": tab,
            "label": ASKEP_TABS[tab]["label"],
            "headers": ASKEP_TABS[tab]["col_headers"],
            "items": rows,
            "total": total,
            "page": page,
            "per_page": per_page,
            "total_pages": total_pages,
        })
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "msg": str(e)}), 500
    finally:
        cur.close()
        conn.close()


@asuhan_keperawatan_api.route("/api/rawat_inap/asuhan_keperawatan/<string:tab>/<int:item_id>", methods=["GET"])
def askep_detail(tab, item_id):
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401
    if tab not in ASKEP_TABS:
        return jsonify({"success": False, "msg": "Tab tidak valid"}), 400

    cfg = ASKEP_TABS[tab]
    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_asuhan_keperawatan_schema(cur)
        conn.commit()

        if tab == "diagnosa":
            cur.execute(
                """
                SELECT diagnosa_keperawatan_id, kode_diagnosa, nama_diagnosa, COALESCE(deskripsi, ''), aktif
                FROM askep_diagnosa_mst
                WHERE diagnosa_keperawatan_id = %s
                """,
                (item_id,),
            )
            r = cur.fetchone()
            if not r:
                return jsonify({"success": False, "msg": "Data tidak ditemukan"}), 404
            item = {
                "id": r[0],
                "kode": r[1],
                "nama": r[2],
                "deskripsi": r[3],
                "aktif": bool(r[4]),
            }
        else:
            extra_sel = []
            if cfg.get("has_kode"):
                extra_sel.append("COALESCE(m.kode, '')")
            else:
                extra_sel.append("''")
            if cfg.get("parent_col"):
                extra_sel.append(f"m.{cfg['parent_col']}")
            else:
                extra_sel.append("NULL::INTEGER")
            if cfg.get("has_kategori"):
                extra_sel.append("COALESCE(m.kategori, 'Mayor - Subjektif')")
            else:
                extra_sel.append("''")

            cur.execute(
                f"""
                SELECT
                    m.id,
                    m.diagnosa_keperawatan_id,
                    TRIM(BOTH ' ' FROM COALESCE(d.kode_diagnosa || ' - ', '') || COALESCE(d.nama_diagnosa, '')),
                    m.nama_item,
                    COALESCE(m.deskripsi, ''),
                    m.aktif,
                    {', '.join(extra_sel)}
                FROM {cfg['table']} m
                LEFT JOIN askep_diagnosa_mst d ON d.diagnosa_keperawatan_id = m.diagnosa_keperawatan_id
                WHERE m.id = %s
                """,
                (item_id,),
            )
            r = cur.fetchone()
            if not r:
                return jsonify({"success": False, "msg": "Data tidak ditemukan"}), 404
            item = {
                "id": r[0],
                "diagnosa_keperawatan_id": r[1],
                "diagnosa_label": r[2] or "",
                "nama": r[3],
                "deskripsi": r[4],
                "aktif": bool(r[5]),
                "kode": r[6] or "",
                "parent_id": r[7],
                "kategori": r[8] or "",
            }

        return jsonify({"success": True, "item": item})
    except Exception as e:
        return jsonify({"success": False, "msg": str(e)}), 500
    finally:
        cur.close()
        conn.close()


@asuhan_keperawatan_api.route("/api/rawat_inap/asuhan_keperawatan/<string:tab>/save", methods=["POST"])
def askep_save(tab):
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401
    if tab not in ASKEP_TABS:
        return jsonify({"success": False, "msg": "Tab tidak valid"}), 400

    cfg = ASKEP_TABS[tab]
    data = request.get_json() or {}
    nama = (data.get("nama") or "").strip()
    kode = (data.get("kode") or "").strip()
    deskripsi = (data.get("deskripsi") or "").strip()
    aktif = _parse_bool(data.get("aktif"), default=True)
    diag_id = _to_int(data.get("diagnosa_keperawatan_id"))
    parent_id = _to_int(data.get("parent_id"))
    kategori = (data.get("kategori") or "Mayor - Subjektif").strip()

    if tab == "diagnosa" and not kode:
        return jsonify({"success": False, "msg": "Kode Diagnosa wajib diisi"}), 400
    if not nama:
        return jsonify({"success": False, "msg": f"Nama {cfg['label']} wajib diisi"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_asuhan_keperawatan_schema(cur)

        if tab == "diagnosa":
            cur.execute(
                "SELECT 1 FROM askep_diagnosa_mst WHERE LOWER(TRIM(kode_diagnosa)) = LOWER(TRIM(%s))",
                (kode,),
            )
            if cur.fetchone():
                conn.rollback()
                return jsonify({"success": False, "msg": f"Kode diagnosa {kode} sudah terdaftar"}), 400
            cur.execute(
                """
                INSERT INTO askep_diagnosa_mst (kode_diagnosa, nama_diagnosa, deskripsi, aktif)
                VALUES (%s, %s, %s, %s)
                RETURNING diagnosa_keperawatan_id
                """,
                (kode, nama, deskripsi, aktif),
            )
            new_id = cur.fetchone()[0]
        else:
            cols = ["diagnosa_keperawatan_id", "nama_item", "deskripsi", "aktif"]
            vals = [diag_id, nama, deskripsi, aktif]
            if cfg.get("has_kode"):
                cols.append("kode")
                vals.append(kode)
            if cfg.get("parent_col"):
                cols.append(cfg["parent_col"])
                vals.append(parent_id)
            if cfg.get("has_kategori"):
                cols.append("kategori")
                vals.append(kategori)

            placeholders = ", ".join(["%s"] * len(cols))
            cur.execute(
                f"INSERT INTO {cfg['table']} ({', '.join(cols)}) VALUES ({placeholders}) RETURNING id",
                tuple(vals),
            )
            new_id = cur.fetchone()[0]

        conn.commit()
        return jsonify({"success": True, "id": new_id, "msg": f"{cfg['label']} berhasil ditambahkan"})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "msg": str(e)}), 400
    finally:
        cur.close()
        conn.close()


@asuhan_keperawatan_api.route("/api/rawat_inap/asuhan_keperawatan/<string:tab>/<int:item_id>", methods=["PUT"])
def askep_update(tab, item_id):
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401
    if tab not in ASKEP_TABS:
        return jsonify({"success": False, "msg": "Tab tidak valid"}), 400

    cfg = ASKEP_TABS[tab]
    data = request.get_json() or {}
    nama = (data.get("nama") or "").strip()
    kode = (data.get("kode") or "").strip()
    deskripsi = (data.get("deskripsi") or "").strip()
    aktif = _parse_bool(data.get("aktif"), default=True)
    diag_id = _to_int(data.get("diagnosa_keperawatan_id"))
    parent_id = _to_int(data.get("parent_id"))
    kategori = (data.get("kategori") or "Mayor - Subjektif").strip()

    if tab == "diagnosa" and not kode:
        return jsonify({"success": False, "msg": "Kode Diagnosa wajib diisi"}), 400
    if not nama:
        return jsonify({"success": False, "msg": f"Nama {cfg['label']} wajib diisi"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_asuhan_keperawatan_schema(cur)

        if tab == "diagnosa":
            cur.execute(
                """
                SELECT 1
                FROM askep_diagnosa_mst
                WHERE LOWER(TRIM(kode_diagnosa)) = LOWER(TRIM(%s))
                  AND diagnosa_keperawatan_id <> %s
                """,
                (kode, item_id),
            )
            if cur.fetchone():
                conn.rollback()
                return jsonify({"success": False, "msg": f"Kode diagnosa {kode} sudah digunakan"}), 400
            cur.execute(
                """
                UPDATE askep_diagnosa_mst
                SET kode_diagnosa = %s,
                    nama_diagnosa = %s,
                    deskripsi = %s,
                    aktif = %s,
                    updated_at = NOW()
                WHERE diagnosa_keperawatan_id = %s
                RETURNING diagnosa_keperawatan_id
                """,
                (kode, nama, deskripsi, aktif, item_id),
            )
        else:
            sets = [
                "diagnosa_keperawatan_id = %s",
                "nama_item = %s",
                "deskripsi = %s",
                "aktif = %s",
                "updated_at = NOW()",
            ]
            vals = [diag_id, nama, deskripsi, aktif]
            if cfg.get("has_kode"):
                sets.append("kode = %s")
                vals.append(kode)
            if cfg.get("parent_col"):
                sets.append(f"{cfg['parent_col']} = %s")
                vals.append(parent_id)
            if cfg.get("has_kategori"):
                sets.append("kategori = %s")
                vals.append(kategori)
            vals.append(item_id)

            cur.execute(
                f"UPDATE {cfg['table']} SET {', '.join(sets)} WHERE id = %s RETURNING id",
                tuple(vals),
            )

        if not cur.fetchone():
            conn.rollback()
            return jsonify({"success": False, "msg": "Data tidak ditemukan"}), 404

        conn.commit()
        return jsonify({"success": True, "msg": f"{cfg['label']} berhasil diperbarui"})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "msg": str(e)}), 400
    finally:
        cur.close()
        conn.close()


@asuhan_keperawatan_api.route("/api/rawat_inap/asuhan_keperawatan/<string:tab>/<int:item_id>/toggle", methods=["PATCH"])
def askep_toggle(tab, item_id):
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401
    if tab not in ASKEP_TABS:
        return jsonify({"success": False, "msg": "Tab tidak valid"}), 400

    cfg = ASKEP_TABS[tab]
    pk = cfg["pk"]
    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_asuhan_keperawatan_schema(cur)
        cur.execute(
            f"""
            UPDATE {cfg['table']}
            SET aktif = NOT aktif,
                updated_at = NOW()
            WHERE {pk} = %s
            RETURNING aktif
            """,
            (item_id,),
        )
        row = cur.fetchone()
        if not row:
            conn.rollback()
            return jsonify({"success": False, "msg": "Data tidak ditemukan"}), 404

        conn.commit()
        new_aktif = bool(row[0])
        return jsonify({
            "success": True,
            "aktif": new_aktif,
            "msg": f"Status diubah menjadi {'Aktif' if new_aktif else 'Tidak Aktif'}",
        })
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "msg": str(e)}), 400
    finally:
        cur.close()
        conn.close()


@asuhan_keperawatan_api.route("/api/rawat_inap/asuhan_keperawatan/<string:tab>/<int:item_id>", methods=["DELETE"])
def askep_delete(tab, item_id):
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401
    if tab not in ASKEP_TABS:
        return jsonify({"success": False, "msg": "Tab tidak valid"}), 400

    cfg = ASKEP_TABS[tab]
    pk = cfg["pk"]
    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_asuhan_keperawatan_schema(cur)
        cur.execute(f"DELETE FROM {cfg['table']} WHERE {pk} = %s RETURNING {pk}", (item_id,))
        if not cur.fetchone():
            conn.rollback()
            return jsonify({"success": False, "msg": "Data tidak ditemukan"}), 404
        conn.commit()
        return jsonify({"success": True, "msg": f"{cfg['label']} berhasil dihapus"})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "msg": str(e)}), 400
    finally:
        cur.close()
        conn.close()


# ============================================================
# EXPORT EXCEL & PDF PER TAB
# ============================================================
@asuhan_keperawatan_api.route("/api/rawat_inap/asuhan_keperawatan/<string:tab>/export/excel", methods=["GET"])
def askep_export_excel(tab):
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401
    if tab not in ASKEP_TABS:
        return jsonify({"success": False, "msg": "Tab tidak valid"}), 400

    cfg = ASKEP_TABS[tab]
    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_asuhan_keperawatan_schema(cur)
        conn.commit()
        rows, _, _, _ = _query_tab_rows(cur, tab, request.args, paginate=False)
    finally:
        cur.close()
        conn.close()

    wb = Workbook()
    ws = wb.active
    ws.title = cfg["label"][:31]

    header_fill = PatternFill(start_color="0E5A51", end_color="0E5A51", fill_type="solid")
    header_font = Font(bold=True, color="FFFFFF", size=11)
    title_font = Font(bold=True, color="0E5A51", size=14)
    thin = Border(
        left=Side(style="thin", color="CBD5E1"),
        right=Side(style="thin", color="CBD5E1"),
        top=Side(style="thin", color="CBD5E1"),
        bottom=Side(style="thin", color="CBD5E1"),
    )

    ws["A1"] = f"Master Asuhan Keperawatan - {cfg['label']}"
    ws["A1"].font = title_font
    ws["A2"] = f"Diekspor: {datetime.now().strftime('%d-%m-%Y %H:%M')}"

    headers = ["No"] + cfg["col_headers"] + ["Status"]
    for c_idx, h_text in enumerate(headers, start=1):
        cell = ws.cell(row=4, column=c_idx, value=h_text)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = thin

    for idx, item in enumerate(rows, start=1):
        r_idx = 4 + idx
        vals = [idx, item["col1"], item["col2"], item["col3"], "Aktif" if item["aktif"] else "Tidak Aktif"]
        for c_idx, val in enumerate(vals, start=1):
            cell = ws.cell(row=r_idx, column=c_idx, value=val)
            cell.border = thin
            cell.alignment = Alignment(
                horizontal="center" if c_idx in (1, 5) else "left",
                vertical="top",
                wrap_text=True,
            )

    widths = [6, 30, 38, 48, 14]
    for i, w in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(i)].width = w

    out = BytesIO()
    wb.save(out)
    out.seek(0)
    filename = f"master_askep_{tab}_{datetime.now().strftime('%Y%m%d_%H%M')}.xlsx"
    return send_file(
        out,
        as_attachment=True,
        download_name=filename,
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )


@asuhan_keperawatan_api.route("/api/rawat_inap/asuhan_keperawatan/<string:tab>/export/pdf", methods=["GET"])
def askep_export_pdf(tab):
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401
    if tab not in ASKEP_TABS:
        return jsonify({"success": False, "msg": "Tab tidak valid"}), 400

    cfg = ASKEP_TABS[tab]
    conn = get_db()
    cur = conn.cursor()
    try:
        ensure_asuhan_keperawatan_schema(cur)
        conn.commit()
        rows, _, _, _ = _query_tab_rows(cur, tab, request.args, paginate=False)
    finally:
        cur.close()
        conn.close()

    out = BytesIO()
    doc = SimpleDocTemplate(
        out,
        pagesize=landscape(A4),
        leftMargin=12 * mm,
        rightMargin=12 * mm,
        topMargin=12 * mm,
        bottomMargin=12 * mm,
    )
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("AskepTitle", parent=styles["Heading2"], textColor=colors.HexColor("#0e5a51"), fontSize=14, spaceAfter=4)
    sub_style = ParagraphStyle("AskepSub", parent=styles["Normal"], textColor=colors.HexColor("#475569"), fontSize=9, spaceAfter=8)
    cell_style = ParagraphStyle("AskepCell", parent=styles["Normal"], fontSize=8.5, leading=11)
    hdr_style = ParagraphStyle("AskepHdr", parent=styles["Normal"], fontSize=9, leading=11, textColor=colors.white, fontName="Helvetica-Bold")

    elements = [
        Paragraph(f"Master Asuhan Keperawatan &mdash; {cfg['label']}", title_style),
        Paragraph(f"Dicetak pada {datetime.now().strftime('%d-%m-%Y %H:%M')} | Total data: {len(rows)}", sub_style),
        Spacer(1, 2 * mm),
    ]

    headers = ["No"] + cfg["col_headers"] + ["Aktif"]
    table_data = [[Paragraph(h, hdr_style) for h in headers]]

    for idx, item in enumerate(rows, start=1):
        table_data.append([
            Paragraph(str(idx), cell_style),
            Paragraph(str(item["col1"] or "-").replace("&", "&amp;").replace("<", "&lt;"), cell_style),
            Paragraph(str(item["col2"] or "-").replace("&", "&amp;").replace("<", "&lt;"), cell_style),
            Paragraph(str(item["col3"] or "-").replace("&", "&amp;").replace("<", "&lt;"), cell_style),
            Paragraph("Aktif" if item["aktif"] else "Tidak Aktif", cell_style),
        ])

    if len(table_data) == 1:
        table_data.append([Paragraph("-", cell_style), Paragraph("Belum ada data", cell_style), Paragraph("-", cell_style), Paragraph("-", cell_style), Paragraph("-", cell_style)])

    col_widths = [14 * mm, 62 * mm, 76 * mm, 96 * mm, 24 * mm]
    tbl = Table(table_data, colWidths=col_widths, repeatRows=1)
    tbl.setStyle(
        TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0e5a51")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f4fbf9")]),
            ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cbd5e1")),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ("LEFTPADDING", (0, 0), (-1, -1), 6),
            ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ])
    )
    elements.append(tbl)
    doc.build(elements)
    out.seek(0)

    filename = f"master_askep_{tab}_{datetime.now().strftime('%Y%m%d_%H%M')}.pdf"
    return send_file(out, as_attachment=True, download_name=filename, mimetype="application/pdf")


# ============================================================
# TEMPLATE & IMPORT EXCEL MASSAL PER TAB
# ============================================================
def _import_template_spec(tab_key):
    """Return template (headers, sample_row, col_widths) for a given tab."""
    if tab_key == "diagnosa":
        return (
            ["Kode Diagnosa*", "Diagnosa Keperawatan*", "Deskripsi", "Status Aktif"],
            ["00004", "Ketidakefektifan Perfusi Jaringan Perifer", "Penurunan sirkulasi darah ke perifer yang dapat mengganggu kesehatan", "Aktif"],
            [20, 38, 52, 16],
        )
    if tab_key in ("tujuan", "intervensi"):
        lbl = "Tujuan / Luaran*" if tab_key == "tujuan" else "Nama Intervensi*"
        sample_kd = "L.04033" if tab_key == "tujuan" else "I.03101"
        sample_nm = "Eliminasi Fekal Membaik" if tab_key == "tujuan" else "Manajemen Diare"
        return (
            ["Kode / Nama Diagnosa Keperawatan", "Kode Item", lbl, "Deskripsi / Panduan", "Status Aktif"],
            ["00013", sample_kd, sample_nm, "Contoh keterangan target atau langkah tindakan", "Aktif"],
            [32, 16, 38, 48, 16],
        )
    if tab_key in ("kriteria_hasil", "implementasi"):
        parent_hdr = "Nama Tujuan (Opsional)" if tab_key == "kriteria_hasil" else "Nama Intervensi (Opsional)"
        item_hdr = "Kriteria Dan Hasil*" if tab_key == "kriteria_hasil" else "Implementasi Keperawatan*"
        sample_nm = "Konsistensi feses membaik" if tab_key == "kriteria_hasil" else "Pantau frekuensi & konsistensi feses"
        return (
            ["Kode / Nama Diagnosa Keperawatan", parent_hdr, item_hdr, "Deskripsi / Keterangan", "Status Aktif"],
            ["00013", "", sample_nm, "Skor target 5 / dilakukan setiap shift", "Aktif"],
            [32, 28, 38, 44, 16],
        )
    if tab_key == "tanda_gejala":
        return (
            ["Kode / Nama Diagnosa Keperawatan", "Kategori (Mayor/Minor - Subjektif/Objektif)", "Tanda & Gejala*", "Deskripsi / Keterangan", "Status Aktif"],
            ["00013", "Mayor - Objektif", "Defekasi lebih dari 3 kali dalam 24 jam", "Feses lembek atau cair", "Aktif"],
            [32, 34, 38, 42, 16],
        )
    label_item = ASKEP_TABS[tab_key]["label"]
    return (
        ["Kode / Nama Diagnosa Keperawatan", f"Nama {label_item}*", "Deskripsi / Keterangan", "Status Aktif"],
        ["00013", f"Contoh {label_item}", "Keterangan atau rincian klinis", "Aktif"],
        [32, 40, 48, 16],
    )


def _norm_cell_str(val):
    if val is None:
        return ""
    if isinstance(val, float) and val.is_integer():
        return str(int(val))
    return str(val).strip()


def _resolve_diagnosa_id(cur, raw_diag):
    raw = _norm_cell_str(raw_diag)
    if not raw or raw == "-":
        return None
    kode_candidate = raw.split(" - ", 1)[0].strip() if " - " in raw else raw
    cur.execute(
        """
        SELECT diagnosa_keperawatan_id
        FROM askep_diagnosa_mst
        WHERE LOWER(TRIM(kode_diagnosa)) = LOWER(%s)
           OR LOWER(TRIM(nama_diagnosa)) = LOWER(%s)
           OR LOWER(TRIM(nama_diagnosa)) = LOWER(%s)
        LIMIT 1
        """,
        (kode_candidate, raw, raw.split(" - ", 1)[1].strip() if " - " in raw else raw),
    )
    row = cur.fetchone()
    return row[0] if row else None


def _resolve_parent_id(cur, parent_table, raw_parent, diag_id=None):
    raw = _norm_cell_str(raw_parent)
    if not raw or raw == "-":
        return None
    if diag_id:
        cur.execute(
            f"""
            SELECT id
            FROM {parent_table}
            WHERE diagnosa_keperawatan_id = %s
              AND (LOWER(TRIM(COALESCE(kode, ''))) = LOWER(%s) OR LOWER(TRIM(nama_item)) = LOWER(%s))
            LIMIT 1
            """,
            (diag_id, raw, raw),
        )
        row = cur.fetchone()
        if row:
            return row[0]
    cur.execute(
        f"""
        SELECT id
        FROM {parent_table}
        WHERE LOWER(TRIM(COALESCE(kode, ''))) = LOWER(%s) OR LOWER(TRIM(nama_item)) = LOWER(%s)
        LIMIT 1
        """,
        (raw, raw),
    )
    row = cur.fetchone()
    return row[0] if row else None


def _detect_import_layout(ws, tab_key):
    """Find header row index and semantic column positions, supporting both Template and Export Excel files."""
    keywords = {
        "kode", "diagnosa", "batas", "faktor", "tujuan", "kriteria",
        "tanda", "intervensi", "implementasi", "deskripsi", "status", "aktif", "kategori", "nama"
    }
    header_row_idx = 1
    raw_headers = []
    for r_idx in range(1, min(11, ws.max_row + 1)):
        vals = [_norm_cell_str(ws.cell(row=r_idx, column=c).value) for c in range(1, min(12, ws.max_column + 1))]
        lows = [v.lower() for v in vals if v]
        if len(lows) >= 2 and any(any(kw in cell for kw in keywords) for cell in lows):
            header_row_idx = r_idx
            raw_headers = vals
            break

    while raw_headers and not raw_headers[-1]:
        raw_headers.pop()

    # Check whether column 1 is Export's "No" column
    offset = 0
    if raw_headers and raw_headers[0].lower().strip("*") in ("no", "no.", "nomor"):
        offset = 1
    effective_headers = [h.lower() for h in raw_headers[offset:]]

    # Build positional defaults (matching template / export layout)
    col_map = {}
    if tab_key == "diagnosa":
        col_map = {"kode": offset, "nama": offset + 1, "deskripsi": offset + 2, "aktif": offset + 3}
    elif len(effective_headers) >= 5 and tab_key in ("tujuan", "intervensi"):
        col_map = {"diag": offset, "kode": offset + 1, "nama": offset + 2, "deskripsi": offset + 3, "aktif": offset + 4}
    elif len(effective_headers) >= 5 and tab_key in ("kriteria_hasil", "implementasi"):
        col_map = {"diag": offset, "parent": offset + 1, "nama": offset + 2, "deskripsi": offset + 3, "aktif": offset + 4}
    elif len(effective_headers) >= 5 and tab_key == "tanda_gejala":
        col_map = {"diag": offset, "kategori": offset + 1, "nama": offset + 2, "deskripsi": offset + 3, "aktif": offset + 4}
    else:
        col_map = {"diag": offset, "nama": offset + 1, "deskripsi": offset + 2, "aktif": offset + 3}

    # Refine from header labels if clearly matched
    for idx, hdr in enumerate(raw_headers):
        if idx < offset:
            continue
        if "status" in hdr or "aktif" in hdr:
            col_map["aktif"] = idx
        elif "deskripsi" in hdr or "keterangan" in hdr or "panduan" in hdr or "target" in hdr or "skala" in hdr:
            col_map["deskripsi"] = idx
        elif "kategori" in hdr:
            col_map["kategori"] = idx
        elif tab_key == "diagnosa":
            if "kode" in hdr:
                col_map["kode"] = idx
            elif "diagnosa" in hdr or "nama" in hdr:
                col_map["nama"] = idx
        else:
            if "kode item" in hdr:
                col_map["kode"] = idx
            elif "diagnosa" in hdr and idx == offset:
                col_map["diag"] = idx
            elif tab_key == "kriteria_hasil" and "nama tujuan" in hdr:
                col_map["parent"] = idx
            elif tab_key == "implementasi" and "nama intervensi" in hdr:
                col_map["parent"] = idx

    return header_row_idx, col_map


@asuhan_keperawatan_api.route("/api/rawat_inap/asuhan_keperawatan/<string:tab>/import/template", methods=["GET"])
def askep_import_template(tab):
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401
    if tab not in ASKEP_TABS:
        return jsonify({"success": False, "msg": "Tab tidak valid"}), 400

    cfg = ASKEP_TABS[tab]
    headers, sample_row, widths = _import_template_spec(tab)

    wb = Workbook()
    ws = wb.active
    ws.title = f"Template_{tab[:20]}"

    header_fill = PatternFill(start_color="0E5A51", end_color="0E5A51", fill_type="solid")
    header_font = Font(bold=True, color="FFFFFF", size=11)
    sample_fill = PatternFill(start_color="F0FDF9", end_color="F0FDF9", fill_type="solid")
    thin = Border(
        left=Side(style="thin", color="CBD5E1"),
        right=Side(style="thin", color="CBD5E1"),
        top=Side(style="thin", color="CBD5E1"),
        bottom=Side(style="thin", color="CBD5E1"),
    )

    for c_idx, h_text in enumerate(headers, start=1):
        cell = ws.cell(row=1, column=c_idx, value=h_text)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = thin

    for c_idx, s_val in enumerate(sample_row, start=1):
        cell = ws.cell(row=2, column=c_idx, value=s_val)
        cell.fill = sample_fill
        cell.border = thin
        cell.alignment = Alignment(vertical="top", wrap_text=True)

    for i, w in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(i)].width = w

    if tab != "diagnosa":
        conn = get_db()
        cur = conn.cursor()
        try:
            ensure_asuhan_keperawatan_schema(cur)
            conn.commit()
            cur.execute("SELECT kode_diagnosa, nama_diagnosa FROM askep_diagnosa_mst ORDER BY kode_diagnosa ASC")
            ref_rows = cur.fetchall()
        finally:
            cur.close()
            conn.close()

        ws_ref = wb.create_sheet("Ref Diagnosa")
        ws_ref.cell(row=1, column=1, value="Kode Diagnosa").font = Font(bold=True, color="FFFFFF")
        ws_ref.cell(row=1, column=1).fill = header_fill
        ws_ref.cell(row=1, column=2, value="Diagnosa Keperawatan").font = Font(bold=True, color="FFFFFF")
        ws_ref.cell(row=1, column=2).fill = header_fill
        for idx, (kd, nm) in enumerate(ref_rows, start=2):
            ws_ref.cell(row=idx, column=1, value=kd)
            ws_ref.cell(row=idx, column=2, value=nm)
        ws_ref.column_dimensions["A"].width = 20
        ws_ref.column_dimensions["B"].width = 48

    out = BytesIO()
    wb.save(out)
    out.seek(0)
    filename = f"template_import_askep_{tab}.xlsx"
    return send_file(
        out,
        as_attachment=True,
        download_name=filename,
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )


@asuhan_keperawatan_api.route("/api/rawat_inap/asuhan_keperawatan/<string:tab>/import", methods=["POST"])
def askep_import_excel(tab):
    if "users_id" not in session:
        return jsonify({"success": False, "msg": "Unauthorized"}), 401
    if tab not in ASKEP_TABS:
        return jsonify({"success": False, "msg": "Tab tidak valid"}), 400

    upload = request.files.get("file")
    if not upload or not upload.filename:
        return jsonify({"success": False, "msg": "Pilih file Excel (.xlsx) terlebih dahulu."}), 400
    if not upload.filename.lower().endswith(".xlsx"):
        return jsonify({"success": False, "msg": "Format file harus .xlsx (Excel Workbook)."}), 400

    mode = (request.form.get("mode") or "skip").strip().lower()
    if mode not in ("skip", "upsert"):
        mode = "skip"

    try:
        wb = load_workbook(filename=BytesIO(upload.read()), data_only=True)
        ws = wb.active
    except Exception as e:
        return jsonify({"success": False, "msg": f"File Excel tidak dapat dibaca: {e}"}), 400

    cfg = ASKEP_TABS[tab]
    header_row_idx, col_map = _detect_import_layout(ws, tab)

    def cell_at(row_idx, key):
        c_idx = col_map.get(key)
        if c_idx is None:
            return ""
        return _norm_cell_str(ws.cell(row=row_idx, column=c_idx + 1).value)

    conn = get_db()
    cur = conn.cursor()
    inserted = 0
    updated = 0
    skipped = 0
    errors = []
    total_rows = 0

    try:
        ensure_asuhan_keperawatan_schema(cur)

        for r_idx in range(header_row_idx + 1, ws.max_row + 1):
            row_vals = [_norm_cell_str(ws.cell(row=r_idx, column=c).value) for c in range(1, min(10, ws.max_column + 1))]
            if not any(row_vals):
                continue

            total_rows += 1
            cur.execute("SAVEPOINT sp_import_row")
            try:
                aktif_raw = cell_at(r_idx, "aktif")
                aktif = _parse_bool(aktif_raw, default=True)
                deskripsi = cell_at(r_idx, "deskripsi")
                if deskripsi == "-":
                    deskripsi = ""

                if tab == "diagnosa":
                    kode = cell_at(r_idx, "kode")
                    nama = cell_at(r_idx, "nama")
                    if not kode or not nama:
                        raise ValueError("Kode Diagnosa dan Diagnosa Keperawatan wajib diisi")

                    cur.execute(
                        "SELECT diagnosa_keperawatan_id FROM askep_diagnosa_mst WHERE LOWER(TRIM(kode_diagnosa)) = LOWER(%s) LIMIT 1",
                        (kode,),
                    )
                    existing = cur.fetchone()
                    if existing:
                        if mode == "upsert":
                            cur.execute(
                                """
                                UPDATE askep_diagnosa_mst
                                SET nama_diagnosa = %s,
                                    deskripsi = %s,
                                    aktif = %s,
                                    updated_at = NOW()
                                WHERE diagnosa_keperawatan_id = %s
                                """,
                                (nama, deskripsi, aktif, existing[0]),
                            )
                            updated += 1
                        else:
                            skipped += 1
                    else:
                        cur.execute(
                            """
                            INSERT INTO askep_diagnosa_mst (kode_diagnosa, nama_diagnosa, deskripsi, aktif)
                            VALUES (%s, %s, %s, %s)
                            """,
                            (kode, nama, deskripsi, aktif),
                        )
                        inserted += 1
                else:
                    diag_raw = cell_at(r_idx, "diag")
                    diag_id = _resolve_diagnosa_id(cur, diag_raw)
                    kode_item = cell_at(r_idx, "kode") if cfg.get("has_kode") else ""
                    nama_item = cell_at(r_idx, "nama")

                    # Dukungan file hasil Export Excel yang formatnya "[L.04033] Nama Luaran"
                    if cfg.get("has_kode") and not kode_item and nama_item.startswith("[") and "]" in nama_item:
                        bracket_end = nama_item.find("]")
                        kode_item = nama_item[1:bracket_end].strip()
                        nama_item = nama_item[bracket_end + 1:].strip()

                    if not nama_item:
                        raise ValueError(f"Kolom Nama {cfg['label']} wajib diisi")

                    parent_id = None
                    if cfg.get("parent_col"):
                        parent_id = _resolve_parent_id(cur, cfg["parent_table"], cell_at(r_idx, "parent"), diag_id)

                    kategori = cell_at(r_idx, "kategori") or "Mayor - Subjektif"

                    # Duplicate check by (diagnosa_keperawatan_id IS NOT DISTINCT FROM, LOWER(nama_item))
                    cur.execute(
                        f"""
                        SELECT id
                        FROM {cfg['table']}
                        WHERE diagnosa_keperawatan_id IS NOT DISTINCT FROM %s
                          AND LOWER(TRIM(nama_item)) = LOWER(%s)
                        LIMIT 1
                        """,
                        (diag_id, nama_item),
                    )
                    existing = cur.fetchone()
                    if existing:
                        if mode == "upsert":
                            sets = ["deskripsi = %s", "aktif = %s", "updated_at = NOW()"]
                            vals = [deskripsi, aktif]
                            if cfg.get("has_kode"):
                                sets.append("kode = %s")
                                vals.append(kode_item)
                            if cfg.get("parent_col"):
                                sets.append(f"{cfg['parent_col']} = %s")
                                vals.append(parent_id)
                            if cfg.get("has_kategori"):
                                sets.append("kategori = %s")
                                vals.append(kategori)
                            vals.append(existing[0])
                            cur.execute(f"UPDATE {cfg['table']} SET {', '.join(sets)} WHERE id = %s", tuple(vals))
                            updated += 1
                        else:
                            skipped += 1
                    else:
                        cols = ["diagnosa_keperawatan_id", "nama_item", "deskripsi", "aktif"]
                        vals = [diag_id, nama_item, deskripsi, aktif]
                        if cfg.get("has_kode"):
                            cols.append("kode")
                            vals.append(kode_item)
                        if cfg.get("parent_col"):
                            cols.append(cfg["parent_col"])
                            vals.append(parent_id)
                        if cfg.get("has_kategori"):
                            cols.append("kategori")
                            vals.append(kategori)
                        placeholders = ", ".join(["%s"] * len(cols))
                        cur.execute(f"INSERT INTO {cfg['table']} ({', '.join(cols)}) VALUES ({placeholders})", tuple(vals))
                        inserted += 1

                cur.execute("RELEASE SAVEPOINT sp_import_row")
            except Exception as row_err:
                cur.execute("ROLLBACK TO SAVEPOINT sp_import_row")
                errors.append({"row": r_idx, "reason": str(row_err)})

        conn.commit()
        return jsonify({
            "success": True,
            "total_rows": total_rows,
            "inserted": inserted,
            "updated": updated,
            "skipped": skipped,
            "errors": errors[:50],
            "msg": f"Import selesai: {inserted} ditambahkan, {updated} diperbarui, {skipped} dilewati.",
        })
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "msg": str(e)}), 500
    finally:
        cur.close()
        conn.close()
