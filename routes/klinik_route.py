from flask import Blueprint, render_template, session, redirect, url_for, request
from extensions.db import get_db
from psycopg2.extras import RealDictCursor

class Permission:
    def __init__(self, can_add=False, can_edit=False, can_delete=False):
        self.can_add = can_add
        self.can_edit = can_edit
        self.can_delete = can_delete


klinik_bp = Blueprint("klinik", __name__, url_prefix="/klinik")


# ==========================
# PERMISSION HANDLER
# ==========================
def load_permissions(role_id, menu_route):
    conn = get_db()
    cur = conn.cursor()
    cur.execute("""
        SELECT rmm.can_add, rmm.can_edit, rmm.can_delete
        FROM role_menu_map rmm
        JOIN menu_mst m ON m.menu_id = rmm.menu_id
        WHERE rmm.role_id = %s AND m.route = %s
    """, (role_id, menu_route))
    row = cur.fetchone()
    cur.close()
    conn.close()

    if row:
        return Permission(*row)
    
    return Permission(False, False, False)


# ==========================
# LOAD MENU
# ==========================
def load_menu(role_id, modul_id):
    conn = get_db()
    cur = conn.cursor()
    cur.execute("""
        SELECT m.menu_id, m.menu_nama, m.route, m.icon,
               COALESCE(m.menu_group,'Tanpa Grup'),
               rmm.can_add, rmm.can_edit, rmm.can_delete
        FROM menu_mst m
        JOIN role_menu_map rmm ON rmm.menu_id = m.menu_id
        WHERE m.modul_id = %s AND rmm.role_id = %s AND rmm.can_view = TRUE
        ORDER BY m.urut
    """, (modul_id, role_id))

    rows = cur.fetchall()
    cur.close()
    conn.close()

    return [
        {
            "menu_id": r[0],
            "menu_nama": r[1],
            "route": r[2],
            "icon": r[3],
            "menu_group": r[4],
            "can_add": r[5],
            "can_edit": r[6],
            "can_delete": r[7]
        }
        for r in rows
    ]


# ==========================
# HALAMAN UTAMA KLINIK
# ==========================
@klinik_bp.route("/")
def klinik():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 4

    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "klinik/klinik.html",
        modul_nama="Klinik",
        modul_icon="klinik.png",
        menu_modul=menu_modul
    )


# ==========================
# HALAMAN DAFTAR PASIEN
# ==========================
@klinik_bp.route("/daftar_pasien")
def daftar_pasien():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 4

    permissions = load_permissions(role_id, "klinik.daftar_pasien") or Permission(False, False, False)
    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "klinik/daftar_pasien/daftar_pasien.html",
        modul_nama="Klinik",
        modul_icon="klinik.png",
        menu_modul=menu_modul,
        permissions=permissions
    )


# ==========================
# HALAMAN DISPLAY ANTRIAN
# ==========================
@klinik_bp.route("/display_antrian")
def display_antrian():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 4

    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "klinik/display_antrian/display_antrian.html",
        modul_nama="Display Antrian",
        modul_icon="klinik.png",
        menu_modul=menu_modul
    )


# ==========================
# HALAMAN KUNJUNGAN DOKTER
# ==========================
@klinik_bp.route("/kunjungan_dokter")
def kunjungan_dokter():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 4

    permissions = load_permissions(role_id, "klinik.kunjungan_dokter") or Permission(False, False, False)
    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "klinik/laporan/kunjungan_dokter.html",
        modul_nama="Klinik",
        modul_icon="klinik.png",
        menu_modul=menu_modul,
        permissions=permissions
    )


# ==========================
# PRINT RESUME MEDIS
# ==========================
@klinik_bp.route("/print/resume-medis/<int:resume_id>")
def print_resume_medis(resume_id):
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    conn = get_db()
    cur = conn.cursor(cursor_factory=RealDictCursor)

    try:
        # Header resume
        cur.execute("""
            SELECT
                r.*,
                COALESCE(r.ttd_path, d.tanda_tangan) AS ttd_path,
                p.no_rm, p.nama_lengkap, p.tanggal_lahir, p.jenis_kelamin,
                p.alamat,
                kel.nama_kelurahan, kec.nama_kecamatan, kk.nama_kotakabupaten, prov.nama_provinsi,
                k.nomor_kunjungan
            FROM resume_medis_trx r
            JOIN pasien_mst p ON p.pasien_id = r.pasien_id
            JOIN kunjungan_trx k ON k.kunjungan_id = r.kunjungan_id
            LEFT JOIN dokter_mst d ON d.dokter_id = r.dokter_id
            LEFT JOIN kelurahan_mst kel ON kel.kelurahan_id = p.kelurahan_id
            LEFT JOIN kecamatan_mst kec ON kec.kecamatan_id = kel.kecamatan_id
            LEFT JOIN kotakabupaten_mst kk ON kk.kotakabupaten_id = kec.kotakabupaten_id
            LEFT JOIN provinsi_mst prov ON prov.provinsi_id = kk.provinsi_id
            WHERE r.resume_id = %s
        """, (resume_id,))
        resume = cur.fetchone()

        if not resume:
            return "Resume tidak ditemukan", 404

        resume = dict(resume)

        # Alamat gabung
        alamat_parts = [resume.get("alamat", "") or ""]
        for f in ["nama_kelurahan", "nama_kecamatan", "nama_kotakabupaten", "nama_provinsi"]:
            if resume.get(f):
                alamat_parts.append(resume[f])
        resume["alamat_lengkap"] = ", ".join([p for p in alamat_parts if p])

        # Diagnosa & Tindakan
        cur.execute("""
            SELECT jenis, nama_diagnosa, kode_icd10
            FROM resume_medis_diagnosa_trx
            WHERE resume_id = %s ORDER BY resume_diagnosa_id
        """, (resume_id,))
        diagnosa = cur.fetchall()

        cur.execute("""
            SELECT nama_tindakan, kode_icd9
            FROM resume_medis_tindakan_trx
            WHERE resume_id = %s ORDER BY resume_tindakan_id
        """, (resume_id,))
        tindakan = cur.fetchall()

        # Profil RS
        cur.execute("SELECT * FROM profil_rs LIMIT 1")
        profil_row = cur.fetchone()
        profil = dict(profil_row) if profil_row else {}

    finally:
        cur.close()
        conn.close()

    cara_keluar_map = {
        1: "Diijinkan Pulang",
        2: "Melarikan Diri",
        3: "Pindah Rumah Sakit",
        4: "Pulang Atas Permintaan Sendiri",
        5: "Dirujuk Ke..."
    }
    keadaan_keluar_map = {
        1: "Sembuh",
        2: "Membaik",
        3: "Belum Sembuh",
        4: "Meninggal < 48 Jam"
    }

    return render_template(
        "klinik/print_resume_medis.html",
        resume=resume,
        diagnosa=diagnosa,
        tindakan=tindakan,
        profil=profil,
        cara_keluar_map=cara_keluar_map,
        keadaan_keluar_map=keadaan_keluar_map
    )


def _get_profil_rs():
    """Ambil data profil rumah sakit dari tabel profil_rs."""
    conn = get_db()
    cur = conn.cursor(cursor_factory=RealDictCursor)
    try:
        cur.execute("SELECT * FROM profil_rs LIMIT 1")
        row = cur.fetchone()
        return dict(row) if row else {}
    finally:
        cur.close()
        conn.close()


# ==========================
# PRINT INFORMED CONSENT
# ==========================
@klinik_bp.route("/print/inform-consent/<int:kunjungan_id>")
def print_inform_consent(kunjungan_id):
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    from routes.api.klinik.inform_consent import fetch_inform_consent_context

    ctx = fetch_inform_consent_context(kunjungan_id)
    if not ctx:
        return "Data kunjungan tidak ditemukan", 404

    return render_template(
        "klinik/print_inform_consent.html",
        pasien=ctx["pasien"],
        consent=ctx["consent"] or {},
        profil=_get_profil_rs()
    )


# ==========================
# PRINT PERMINTAAN PATOLOGI ANATOMI (RM. 065)
# ==========================
def _fetch_pa_pasien_info(cur, kunjungan_id):
    cur.execute("""
        SELECT
            p.no_rm,
            p.nama_lengkap,
            TO_CHAR(p.tanggal_lahir, 'DD-MM-YYYY') AS tgl_lahir,
            COALESCE(p.jenis_kelamin, '') AS jk,
            COALESCE(p.alamat, '-') AS alamat,
            TRIM(COALESCE(d.gelar_depan || ' ', '') || COALESCE(d.nama_dokter, '') || COALESCE(' ' || d.gelar_belakang, '')) AS dokter_nama,
            COALESCE(r.ruangan_nama, '-') AS ruangan_nama,
            COALESCE(k.umur, '') AS umur
        FROM kunjungan_trx k
        JOIN pasien_mst p ON p.pasien_id = k.pasien_id
        LEFT JOIN dokter_mst d ON d.dokter_id = k.dokter_id
        LEFT JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
        WHERE k.kunjungan_id = %s
    """, (kunjungan_id,))
    row = cur.fetchone()
    if not row:
        return None
    jk_raw = (row[3] or "").strip().upper()
    jk_code = "L" if jk_raw.startswith("L") else ("P" if jk_raw.startswith("P") else "")
    tgl_umur = f"{row[2] or '-'} / {row[7]}" if row[7] else (row[2] or "-")
    return {
        "no_rm": row[0] or "-",
        "nama_lengkap": row[1] or "-",
        "tanggal_lahir": tgl_umur,
        "jk_code": jk_code,
        "alamat": row[4] or "-",
        "dokter_nama": row[5] or "",
        "ruangan_nama": row[6] or "-",
    }


@klinik_bp.route("/print/patologi-anatomi/<int:pa_order_id>")
def print_patologi_anatomi_order(pa_order_id):
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    from extensions.db import get_db
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT pa.kunjungan_id, pa.nomor_order_pa,
                   TO_CHAR(pa.tanggal_order, 'DD-MM-YYYY HH24:MI'),
                   TO_CHAR(pa.tanggal_order, 'DD-MM-YYYY'),
                   pa.jenis_pemeriksaan, pa.lokasi_jaringan,
                   pa.cara_pengambilan, pa.cairan_fiksasi,
                   pa.diagnosis_klinis, pa.keterangan_klinis,
                   TO_CHAR(pa.waktu_pengambilan, 'DD-MM-YYYY HH24:MI'),
                   TRIM(COALESCE(d.gelar_depan || ' ', '') || COALESCE(d.nama_dokter, '') || COALESCE(' ' || d.gelar_belakang, '')) AS dokter_order
            FROM pa_order_trx pa
            LEFT JOIN dokter_mst d ON d.dokter_id = pa.dokter_id
            WHERE pa.pa_order_id = %s
        """, (pa_order_id,))
        row = cur.fetchone()
        if not row:
            return "Data order Patologi Anatomi tidak ditemukan", 404

        pinfo = _fetch_pa_pasien_info(cur, row[0])
        if not pinfo:
            return "Data kunjungan tidak ditemukan", 404

        pa_ctx = {
            "nomor_order_pa": row[1],
            "tanggal_order": row[2],
            "tanggal_cetak": row[3],
            "jenis_pemeriksaan": row[4] or "",
            "lokasi_jaringan": row[5] or "",
            "cara_pengambilan": row[6] or "",
            "cairan_fiksasi": row[7] or "",
            "diagnosis_klinis": row[8] or "",
            "keterangan_klinis": row[9] or "",
            "waktu_pengambilan": row[10] or "",
            "dokter_nama": row[11] or pinfo["dokter_nama"],
            "ruangan_nama": pinfo["ruangan_nama"],
            "spesialisasi": "",
            "hasil_penunjang": "",
        }
        return render_template(
            "klinik/print_patologi_anatomi.html",
            pasien=pinfo,
            pa=pa_ctx,
            profil=_get_profil_rs(),
        )
    finally:
        cur.close()
        conn.close()


@klinik_bp.route("/print/patologi-anatomi/preview")
def print_patologi_anatomi_preview():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    kunjungan_id = request.args.get("kunjungan_id", type=int)
    if not kunjungan_id:
        return "kunjungan_id wajib diisi", 400

    from extensions.db import get_db
    from datetime import datetime
    conn = get_db()
    cur = conn.cursor()
    try:
        pinfo = _fetch_pa_pasien_info(cur, kunjungan_id)
        if not pinfo:
            return "Data kunjungan tidak ditemukan", 404

        now_str = datetime.now().strftime("%d-%m-%Y %H:%M")
        today_str = datetime.now().strftime("%d-%m-%Y")
        waktu_raw = (request.args.get("waktu_pengambilan") or "").replace("T", " ")

        pa_ctx = {
            "nomor_order_pa": "DRAFT",
            "tanggal_order": now_str,
            "tanggal_cetak": today_str,
            "jenis_pemeriksaan": request.args.get("jenis_pemeriksaan", ""),
            "lokasi_jaringan": request.args.get("lokasi_jaringan", ""),
            "cara_pengambilan": request.args.get("cara_pengambilan", ""),
            "cairan_fiksasi": request.args.get("cairan_fiksasi", ""),
            "diagnosis_klinis": request.args.get("diagnosis_klinis", ""),
            "keterangan_klinis": request.args.get("keterangan_klinis", ""),
            "waktu_pengambilan": waktu_raw,
            "dokter_nama": pinfo["dokter_nama"],
            "ruangan_nama": pinfo["ruangan_nama"],
            "spesialisasi": "",
            "hasil_penunjang": "",
        }
        return render_template(
            "klinik/print_patologi_anatomi.html",
            pasien=pinfo,
            pa=pa_ctx,
            profil=_get_profil_rs(),
        )
    finally:
        cur.close()
        conn.close()


# ==========================
# PRINT ASESMEN AWAL RAWAT JALAN (RM. 003B-RJ)
# ==========================
@klinik_bp.route("/print/asesmen-awal/<int:kunjungan_id>")
def print_asesmen_awal(kunjungan_id):
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    from routes.api.klinik.asesmen_awal import fetch_asesmen_awal_context

    ctx = fetch_asesmen_awal_context(kunjungan_id)
    if not ctx:
        return "Data kunjungan tidak ditemukan", 404

    return render_template(
        "klinik/print_asesmen_awal.html",
        pasien=ctx["pasien"],
        asesmen=ctx["asesmen"] or {},
        profil=_get_profil_rs()
    )


# ==========================
# PRINT PENGANTAR RAWAT INAP (RM. 014-REV. 2/FORM/RM/V/2023)
# ==========================
@klinik_bp.route("/print/pengantar-rawat-inap/<int:kunjungan_id>")
def print_pengantar_rawat_inap(kunjungan_id):
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    from routes.api.klinik.pengantar_rawat_inap import fetch_pengantar_ri_context

    ctx = fetch_pengantar_ri_context(kunjungan_id)
    if not ctx:
        return "Data kunjungan tidak ditemukan", 404

    return render_template(
        "klinik/print_pengantar_rawat_inap.html",
        pasien=ctx["pasien"],
        pengantar=ctx["pengantar"] or {},
        profil=_get_profil_rs()
    )


# ==========================
# HALAMAN PASIEN BATAL PERIKSA
# ==========================
@klinik_bp.route("/pasien_batal_periksa")
def pasien_batal_periksa():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 4
    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "klinik/pasien_batal_periksa/pasien_batal_periksa.html",
        modul_nama="Pasien Batal Periksa",
        modul_icon="klinik.png",
        menu_modul=menu_modul
    )


@klinik_bp.route("/rujukan_balik")
def rujukan_balik():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 4

    permissions = load_permissions(role_id, "klinik.rujukan_balik") or Permission(False, False, False)
    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "klinik/rujukan_balik/rujukan_balik.html",
        modul_nama="Klinik",
        modul_icon="klinik.png",
        menu_modul=menu_modul,
        permissions=permissions
    )


# ==========================
# PRINT SURAT RUJUKAN BALIK
# ==========================
@klinik_bp.route("/print/rujukan-balik/<int:rujukan_id>")
def print_rujukan_balik(rujukan_id):
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    from routes.api.klinik.rujukan_balik import fetch_rujukan_balik_detail

    item = fetch_rujukan_balik_detail(rujukan_id)
    if not item:
        return "Surat Rujukan Balik tidak ditemukan", 404

    return render_template(
        "klinik/print_rujukan_balik.html",
        rb=item,
        profil=_get_profil_rs()
    )


# ==========================
# HALAMAN TRANSFER INTRA RS
# ==========================
@klinik_bp.route("/transfer_intra_rs")
def transfer_intra_rs():
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    role_id = session["role_id"]
    modul_id = 4
    menu_modul = load_menu(role_id, modul_id)

    return render_template(
        "klinik/transfer_intra_rs/transfer_intra_rs.html",
        modul_nama="Transfer Intra RS",
        modul_icon="klinik.png",
        menu_modul=menu_modul
    )


# ==========================
# PRINT TRANSFER INTRA RS (RM. 016/FORM/RM/VI/2022)
# ==========================
@klinik_bp.route("/print/transfer-intra-rs/<int:transfer_id>")
def print_transfer_intra_rs(transfer_id):
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    from routes.api.klinik.transfer_intra_rs import fetch_transfer_detail

    item = fetch_transfer_detail(transfer_id)
    if not item:
        return "Data transfer tidak ditemukan", 404

    return render_template(
        "klinik/print_transfer_intra_rs.html",
        tr=item,
        profil=_get_profil_rs()
    )


# ==========================
# PRINT SURAT KONTROL KLINIK
# ==========================
@klinik_bp.route("/print/surat-kontrol/<int:kunjungan_id>")
def print_surat_kontrol_klinik(kunjungan_id):
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    from routes.api.klinik.sep_surat_kontrol import fetch_surat_kontrol_context

    ctx = fetch_surat_kontrol_context(kunjungan_id)
    if not ctx:
        return "Data kunjungan tidak ditemukan", 404

    return render_template(
        "klinik/print_surat_kontrol.html",
        pasien=ctx["pasien"],
        sk=ctx["surat_kontrol"] or {},
        profil=_get_profil_rs()
    )


# ==========================
# PRINT LAPORAN PELAKSANAAN TINDAKAN MEDIS (RM. 077)
# ==========================
@klinik_bp.route("/print/laporan-tindakan/<int:kunjungan_detail_id>")
def print_laporan_tindakan(kunjungan_detail_id):
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    from routes.api.rawat_darurat.daftar_pasien_rd import fetch_laporan_tindakan_context
    ctx = fetch_laporan_tindakan_context(kunjungan_detail_id)
    if not ctx:
        return "Data tindakan medis tidak ditemukan", 404

    return render_template(
        "klinik/print_laporan_tindakan.html",
        pasien=ctx["pasien"],
        laporan=ctx["laporan"],
        profil=_get_profil_rs(),
    )


# ==========================
# PRINT INDIKASI PASIEN MASUK ICU (RM. 048)
# ==========================
@klinik_bp.route("/print/indikasi-icu/<int:kunjungan_id>")
def print_indikasi_icu(kunjungan_id):
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    from routes.api.rawat_darurat.daftar_pasien_rd import fetch_indikasi_icu_context
    ctx = fetch_indikasi_icu_context(kunjungan_id)
    if not ctx:
        return "Data kunjungan tidak ditemukan", 404

    return render_template(
        "klinik/print_indikasi_icu.html",
        pasien=ctx["pasien"],
        icu=ctx["icu"],
        profil=_get_profil_rs(),
    )


# ==========================
# PRINT LEMBAR OBSERVASI EWS (RM. 051)
# ==========================
@klinik_bp.route("/print/ews/<int:kunjungan_id>")
def print_ews_observasi(kunjungan_id):
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    from routes.api.rawat_darurat.daftar_pasien_rd import fetch_ews_context
    from datetime import datetime
    ctx = fetch_ews_context(kunjungan_id)
    if not ctx:
        return "Data kunjungan tidak ditemukan", 404

    return render_template(
        "klinik/print_ews.html",
        pasien=ctx["pasien"],
        details=ctx["details"],
        tanggal_cetak=datetime.now().strftime("%d-%m-%Y"),
        profil=_get_profil_rs(),
    )


# ==========================
# PRINT SURAT PERNYATAAN KRONOLOGI KEJADIAN (KLAIM BPJS)
# ==========================
@klinik_bp.route("/print/surat-kronologi/<int:kunjungan_id>")
def print_surat_kronologi(kunjungan_id):
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    from routes.api.rawat_darurat.surat_kronologi import fetch_surat_kronologi_context
    ctx = fetch_surat_kronologi_context(kunjungan_id)
    if not ctx:
        return "Data kunjungan tidak ditemukan", 404

    return render_template(
        "klinik/print_surat_kronologi.html",
        pasien=ctx["pasien"],
        kronologi=ctx["kronologi"],
        profil=_get_profil_rs(),
    )


# ==========================
# PRINT CATATAN PEMBERIAN OBAT (RM. 023)
# ==========================
@klinik_bp.route("/print/pemberian-obat/<int:kunjungan_id>")
def print_pemberian_obat(kunjungan_id):
    if "role_id" not in session:
        return redirect(url_for("auth.login"))

    from routes.api.rawat_darurat.pemberian_obat import fetch_pemberian_obat_context
    ctx = fetch_pemberian_obat_context(kunjungan_id)
    if not ctx:
        return "Data kunjungan tidak ditemukan", 404

    return render_template(
        "klinik/print_pemberian_obat.html",
        pasien=ctx["pasien"],
        dates=ctx["dates"],
        items=ctx["items"],
        profil=_get_profil_rs(),
    )