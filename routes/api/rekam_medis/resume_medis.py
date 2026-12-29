from flask import Blueprint, request, jsonify, session
from extensions.db import get_db
from psycopg2.extras import RealDictCursor
import os
import base64
import uuid
from datetime import datetime

resume_medis_bp = Blueprint(
    "resume_medis_api",
    __name__,
    url_prefix="/api/rekam_medis"
)

# =====================================================
# SEARCH PASIEN (AUTOCOMPLETE)
# =====================================================
@resume_medis_bp.route("/pasien/search", methods=["GET"])
def search_pasien():
    keyword = request.args.get("q", "").strip()

    if not keyword:
        return jsonify([])

    conn = get_db()
    cur = conn.cursor()

    like = f"%{keyword}%"

    cur.execute("""
        SELECT 
            pasien_id,
            no_rm,
            nama_lengkap,
            tanggal_lahir,
            jenis_kelamin
        FROM pasien_mst
        WHERE no_rm ILIKE %s
           OR nama_lengkap ILIKE %s
        ORDER BY nama_lengkap ASC
        LIMIT 10
    """, (like, like))

    rows = cur.fetchall()
    cur.close()
    conn.close()

    return jsonify([
        {
            "pasien_id": r[0],
            "no_rm": r[1],
            "nama": r[2],
            "tgl_lahir": r[3].strftime("%Y-%m-%d") if r[3] else None,
            "jk": r[4]
        }
        for r in rows
    ])


# =====================================================
# DETAIL PASIEN
# =====================================================
@resume_medis_bp.route("/pasien/<int:pasien_id>/detail", methods=["GET"])
def detail_pasien(pasien_id):
    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT 
            p.pasien_id,
            p.no_rm,
            p.nama_lengkap,
            p.tanggal_lahir,
            p.jenis_kelamin,
            p.alamat,
            p.no_telepon,

            kel.nama_kelurahan,
            kec.nama_kecamatan,
            kk.nama_kotakabupaten,
            prov.nama_provinsi

        FROM pasien_mst p

        LEFT JOIN kelurahan_mst kel 
            ON kel.kelurahan_id = p.kelurahan_id

        LEFT JOIN kecamatan_mst kec 
            ON kec.kecamatan_id = kel.kecamatan_id

        LEFT JOIN kotakabupaten_mst kk 
            ON kk.kotakabupaten_id = kec.kotakabupaten_id

        LEFT JOIN provinsi_mst prov 
            ON prov.provinsi_id = kk.provinsi_id

        WHERE p.pasien_id = %s
    """, (pasien_id,))

    row = cur.fetchone()
    cur.close()
    conn.close()

    if not row:
        return jsonify({"error": "Pasien tidak ditemukan"}), 404

    # 🔥 gabungkan alamat
    alamat = row[5] or ""

    wilayah = []
    if row[7]:
        wilayah.append(row[7])  # kelurahan
    if row[8]:
        wilayah.append(row[8])  # kecamatan
    if row[9]:
        wilayah.append(row[9])  # kota/kabupaten
    if row[10]:
        wilayah.append(row[10]) # provinsi

    if wilayah:
        alamat = alamat + ", " + ", ".join(wilayah)

    return jsonify({
        "pasien_id": row[0],
        "no_rm": row[1],
        "nama": row[2],
        "tgl_lahir": row[3].strftime("%Y-%m-%d") if row[3] else None,
        "jk": row[4],
        "alamat": alamat,
        "no_hp": row[6]
    })


# =====================================================
# RIWAYAT KUNJUNGAN PASIEN
# =====================================================
@resume_medis_bp.route("/pasien/<int:pasien_id>/kunjungan", methods=["GET"])
def riwayat_kunjungan(pasien_id):

    start_date = request.args.get("start_date")
    end_date = request.args.get("end_date")

    conn = get_db()
    cur = conn.cursor()

    query = """
        SELECT
            k.kunjungan_id,
            k.nomor_kunjungan,
            k.tanggal_kunjungan,
            r.ruangan_nama,
            TRIM(
                COALESCE(d.gelar_depan || ' ', '') ||
                d.nama_dokter ||
                COALESCE(' ' || d.gelar_belakang, '')
            ) AS nama_dokter,
            k.pasien_id,
            umur,
            cm.cara_bayar_nama,
            k.dokter_id,
            d.tanda_tangan
        FROM kunjungan_trx k
        JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
        LEFT JOIN dokter_mst d ON d.dokter_id = k.dokter_id
        JOIN cara_bayar_mst cm ON cm.cara_bayar_id = k.cara_bayar_id
        WHERE k.pasien_id = %s
          AND k.batal_periksa_id IS NULL
    """

    params = [pasien_id]

    if start_date and end_date:
        query += " AND DATE(k.tanggal_kunjungan) BETWEEN %s AND %s"
        params.extend([start_date, end_date])

    query += " ORDER BY k.tanggal_kunjungan DESC"

    cur.execute(query, tuple(params))
    rows = cur.fetchall()

    cur.close()
    conn.close()

    return jsonify([
        {
            "kunjungan_id": r[0],
            "nomor_kunjungan": r[1],
            "tanggal": r[2].strftime("%Y-%m-%d %H:%M:%S") if r[2] else None,
            "ruangan": r[3],
            "dokter": r[4],
            "pasien_id": r[5],
            "umur": r[6],
            "cara_bayar": r[7],
            "dokter_id": r[8],
            "tanda_tangan": r[9]   # ini path file PNG
        }
        for r in rows
    ])

# =====================================================
# SAVE RESUME MEDIS (HEADER + DIAGNOSA + TINDAKAN)
# =====================================================
@resume_medis_bp.route("/resume/save", methods=["POST"])
def save_resume():
    data = request.json

    conn = get_db()
    cur = conn.cursor()

    try:
        # ==========================================
        # CEK TTD MASTER DOKTER
        # ==========================================
        cur.execute("""
            SELECT tanda_tangan
            FROM dokter_mst
            WHERE dokter_id = %s
        """, (data["dokter_id"],))

        dokter_row = cur.fetchone()
        ttd_master = dokter_row[0] if dokter_row else None

        ttd_final = None

        # ==========================================
        # JIKA MASTER BELUM ADA → AMBIL DARI CANVAS
        # ==========================================
        if not ttd_master and data.get("ttd_path"):
        
            base64_data = data["ttd_path"]
        
            if "base64," in base64_data:
                header, encoded = base64_data.split("base64,", 1)
        
                dokter_id = data["dokter_id"]
        
                # 🔥 Ambil nama dokter dari DB
                cur.execute("""
                    SELECT nama_dokter
                    FROM dokter_mst
                    WHERE dokter_id = %s
                """, (dokter_id,))
                row = cur.fetchone()
                nama_dokter = row[0] if row else "dokter"
        
                # 🔥 Bersihkan nama (hindari spasi & karakter aneh)
                import re
                nama_clean = re.sub(r'[^a-zA-Z0-9]', '_', nama_dokter)
        
                # 🔥 Folder tujuan sesuai keinginan kamu
                folder_path = os.path.join(
                    "static",
                    "images",
                    "tanda_tangan",
                    "dokter"
                )
                os.makedirs(folder_path, exist_ok=True)
        
                # 🔥 Nama file sesuai format
                filename = f"{dokter_id}_{nama_clean}.png"
                file_path = os.path.join(folder_path, filename)
        
                # 🔥 Simpan / replace file
                with open(file_path, "wb") as f:
                    f.write(base64.b64decode(encoded))
        
                ttd_final = f"/static/images/tanda_tangan/dokter/{filename}"
        
                # 🔥 Update master dokter
                cur.execute("""
                    UPDATE dokter_mst
                    SET tanda_tangan = %s
                    WHERE dokter_id = %s
                """, (ttd_final, dokter_id))

        # ==========================================
        # JIKA MASTER SUDAH ADA
        # ==========================================
        elif ttd_master:
            ttd_final = ttd_master

        # ==========================================
        # INSERT RESUME HEADER
        # ==========================================
        cur.execute("""
            INSERT INTO resume_medis_trx (
                kunjungan_id,
                pasien_id,
                dokter_id,
                ruangan_id,
                tanggal_resume,
                dokter_nama,
                poli_nama,
                cara_bayar_nama,
                anamnesis,
                pemeriksaan_fisik,
                laboratorium,     -- 🔥 TAMBAH INI
                terapi,
                tindak_lanjut,
                ttd_path,
                status,
                users_id
            )
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
            RETURNING resume_id
        """, (
            data["kunjungan_id"],
            data["pasien_id"],
            data["dokter_id"],
            data.get("ruangan_id"),
            data["tanggal_resume"],
            data.get("dokter_nama"),
            data.get("poli_nama"),
            data.get("cara_bayar_nama"),
            data.get("anamnesis"),
            data.get("pemeriksaan_fisik"),
            data.get("laboratorium"),   # 🔥 TAMBAH INI
            data.get("terapi"),
            data.get("tindak_lanjut"),
            ttd_final,
            data.get("status", "draft"),
            data.get("users_id")
        ))

        resume_id = cur.fetchone()[0]

        # ==========================================
        # INSERT DIAGNOSA
        # ==========================================
        for d in data.get("diagnosa", []):
            cur.execute("""
                INSERT INTO resume_medis_diagnosa_trx (
                    resume_id,
                    jenis,
                    nama_diagnosa,
                    kode_icd10
                )
                VALUES (%s,%s,%s,%s)
            """, (
                resume_id,
                d["jenis"],
                d["nama_diagnosa"],
                d["kode_icd10"]
            ))

        # ==========================================
        # INSERT TINDAKAN
        # ==========================================
        for t in data.get("tindakan", []):
            cur.execute("""
                INSERT INTO resume_medis_tindakan_trx (
                    resume_id,
                    nama_tindakan,
                    kode_icd9
                )
                VALUES (%s,%s,%s)
            """, (
                resume_id,
                t["nama_tindakan"],
                t["kode_icd9"]
            ))

        conn.commit()

        return jsonify({
            "success": True,
            "resume_id": resume_id,
            "ttd_path": ttd_final
        })

    except Exception as e:
        conn.rollback()
        return jsonify({
            "success": False,
            "error": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()



# =====================================================
# GET RESUME BY KUNJUNGAN ID
# =====================================================
@resume_medis_bp.route("/resume/<int:kunjungan_id>", methods=["GET"])
def get_resume(kunjungan_id):

    conn = get_db()
    cur = conn.cursor(cursor_factory=RealDictCursor)

    try:
        # ======================
        # CEK HEADER
        # ======================
        cur.execute("""
            SELECT r.*, d.tanda_tangan AS dokter_ttd_master
            FROM resume_medis_trx r
            LEFT JOIN dokter_mst d ON d.dokter_id = r.dokter_id
            WHERE r.kunjungan_id = %s
        """, (kunjungan_id,))
        header = cur.fetchone()

        if not header:
            return jsonify({"exists": False})

        resume_id = header["resume_id"]

        # ======================
        # AMBIL DIAGNOSA
        # ======================
        cur.execute("""
            SELECT jenis, nama_diagnosa, kode_icd10
            FROM resume_medis_diagnosa_trx
            WHERE resume_id = %s
            ORDER BY resume_diagnosa_id
        """, (resume_id,))
        diagnosa = cur.fetchall()

        # ======================
        # AMBIL TINDAKAN
        # ======================
        cur.execute("""
            SELECT nama_tindakan, kode_icd9
            FROM resume_medis_tindakan_trx
            WHERE resume_id = %s
            ORDER BY resume_tindakan_id
        """, (resume_id,))
        tindakan = cur.fetchall()

        return jsonify({
            "exists": True,
            "header": header,
            "diagnosa": diagnosa,
            "tindakan": tindakan
        })

    except Exception as e:
        return jsonify({
            "exists": False,
            "error": str(e)
        }), 500

    finally:
        cur.close()
        conn.close()


# =====================================================
# STATUS RESUME BY KUNJUNGAN ID (untuk badge tab)
# =====================================================
@resume_medis_bp.route("/resume/status/<int:kunjungan_id>", methods=["GET"])
def resume_status(kunjungan_id):
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT resume_id, status, verifikasi_dokter, verifikasi_dokter_nama, verifikasi_dokter_at
            FROM resume_medis_trx
            WHERE kunjungan_id = %s
        """, (kunjungan_id,))
        row = cur.fetchone()
        if row:
            return jsonify({
                "exists": True,
                "resume_id": row[0],
                "status": row[1],
                "verifikasi_dokter": row[2],
                "verifikasi_dokter_nama": row[3],
                "verifikasi_dokter_at": row[4].strftime("%Y-%m-%d %H:%M:%S") if row[4] else None
            })
        return jsonify({"exists": False})
    finally:
        cur.close(); conn.close()


# =====================================================
# RIWAYAT RESUME PASIEN (exclud kunjungan aktif)
# =====================================================
@resume_medis_bp.route("/resume/riwayat/<int:pasien_id>", methods=["GET"])
def resume_riwayat(pasien_id):
    exclude_kunjungan = request.args.get("exclude_kunjungan", type=int)
    conn = get_db()
    cur = conn.cursor(cursor_factory=RealDictCursor)
    try:
        sql = """
            SELECT
                r.resume_id, r.kunjungan_id, r.tanggal_resume,
                r.dokter_nama, r.poli_nama, r.cara_bayar_nama,
                r.anamnesis, r.pemeriksaan_fisik, r.terapi, r.tindak_lanjut,
                r.laboratorium, r.radiologi,
                r.diagnosa_sekunder, r.icd10_utama, r.riwayat_alergi,
                r.nama_operasi, r.cara_keluar, r.keadaan_keluar, r.dirujuk_ke,
                r.verifikasi_dokter, r.verifikasi_dokter_nama, r.verifikasi_dokter_at,
                r.status,
                k.nomor_kunjungan
            FROM resume_medis_trx r
            LEFT JOIN kunjungan_trx k ON k.kunjungan_id = r.kunjungan_id
            WHERE r.pasien_id = %s
        """
        params = [pasien_id]
        if exclude_kunjungan:
            sql += " AND r.kunjungan_id != %s"
            params.append(exclude_kunjungan)
        sql += " ORDER BY r.tanggal_resume DESC LIMIT 20"
        cur.execute(sql, tuple(params))
        rows = cur.fetchall()

        result = []
        for row in rows:
            d = dict(row)
            for f in ["tanggal_resume", "verifikasi_dokter_at"]:
                if d.get(f):
                    d[f] = d[f].strftime("%Y-%m-%d %H:%M:%S")
            result.append(d)
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    finally:
        cur.close(); conn.close()


# =====================================================
# TARIK DATA DARI SOAP & TINDAKAN
# =====================================================
@resume_medis_bp.route("/resume/tarik-soap/<int:kunjungan_id>", methods=["GET"])
def tarik_soap(kunjungan_id):
    conn = get_db()
    cur = conn.cursor(cursor_factory=RealDictCursor)
    try:
        # Anamnesa & Alergi terbaru yang terisi
        cur.execute("""
            SELECT sa.anamnesa, sa.alergi_obat, sa.alergi_makanan
            FROM soap_trx s
            JOIN soap_anamnesa_trx sa ON sa.soap_id = s.soap_id
            WHERE s.kunjungan_id = %s
              AND (
                  COALESCE(TRIM(sa.anamnesa), '') <> ''
                  OR COALESCE(TRIM(sa.alergi_obat), '') <> ''
                  OR COALESCE(TRIM(sa.alergi_makanan), '') <> ''
              )
            ORDER BY s.tanggal_soap DESC, s.soap_id DESC
            LIMIT 1
        """, (kunjungan_id,))
        anamnesa_row = cur.fetchone() or {}

        # Instruksi / Edukasi terbaru yang terisi
        cur.execute("""
            SELECT se.instruksi_edukasi
            FROM soap_trx s
            JOIN soap_edukasi_trx se ON se.soap_id = s.soap_id
            WHERE s.kunjungan_id = %s
              AND COALESCE(TRIM(se.instruksi_edukasi), '') <> ''
            ORDER BY s.tanggal_soap DESC, s.soap_id DESC
            LIMIT 1
        """, (kunjungan_id,))
        edukasi_row = cur.fetchone() or {}

        alergi_parts = []
        if anamnesa_row.get("alergi_obat") and str(anamnesa_row["alergi_obat"]).strip().lower() not in ("tidak", "tidak ada", "-"):
            alergi_parts.append(f"Obat: {anamnesa_row['alergi_obat']}")
        if anamnesa_row.get("alergi_makanan") and str(anamnesa_row["alergi_makanan"]).strip().lower() not in ("tidak", "tidak ada", "-"):
            alergi_parts.append(f"Makanan: {anamnesa_row['alergi_makanan']}")
        riwayat_alergi = "; ".join(alergi_parts)
        tindak_lanjut = edukasi_row.get("instruksi_edukasi") or ""

        # Pemeriksaan fisik terbaru yang terisi dari soap_fisik_trx
        cur.execute("""
            SELECT sf.td_sistolik, sf.td_diastolik, sf.nadi, sf.suhu, sf.rr,
                   sf.saturasi, sf.bb, sf.tb, sf.catatan_fisik
            FROM soap_trx s
            JOIN soap_fisik_trx sf ON sf.soap_id = s.soap_id
            WHERE s.kunjungan_id = %s
              AND (
                  sf.td_sistolik IS NOT NULL OR sf.td_diastolik IS NOT NULL
                  OR sf.nadi IS NOT NULL OR sf.suhu IS NOT NULL OR sf.rr IS NOT NULL
                  OR sf.saturasi IS NOT NULL OR sf.bb IS NOT NULL OR sf.tb IS NOT NULL
                  OR COALESCE(TRIM(sf.catatan_fisik), '') <> ''
              )
            ORDER BY s.tanggal_soap DESC, s.soap_id DESC
            LIMIT 1
        """, (kunjungan_id,))
        fisik = cur.fetchone() or {}

        fisik_parts = []
        if fisik.get("td_sistolik") or fisik.get("td_diastolik"):
            fisik_parts.append(f"TD: {fisik.get('td_sistolik') or '-'}/{fisik.get('td_diastolik') or '-'} mmHg")
        if fisik.get("nadi"): fisik_parts.append(f"Nadi: {fisik['nadi']} x/mnt")
        if fisik.get("suhu"): fisik_parts.append(f"Suhu: {fisik['suhu']} °C")
        if fisik.get("rr"): fisik_parts.append(f"RR: {fisik['rr']} x/mnt")
        if fisik.get("saturasi"): fisik_parts.append(f"SpO2: {fisik['saturasi']}%")
        if fisik.get("bb"): fisik_parts.append(f"BB: {fisik['bb']} kg")
        if fisik.get("tb"): fisik_parts.append(f"TB: {fisik['tb']} cm")
        if fisik.get("catatan_fisik"): fisik_parts.append(str(fisik["catatan_fisik"]))
        pemfis_text = "\n".join(fisik_parts)

        # Diagnosa ICD-10 dari soap_diagnosa_icd10_trx (mendukung CPPT & standalone)
        cur.execute("""
            SELECT dx.diagnosa_x_nama, dx.diagnosa_x_kode, d.kelompok
            FROM soap_diagnosa_icd10_trx d
            LEFT JOIN soap_trx s ON s.soap_id = d.soap_id
            JOIN diagnosa_x_mst dx ON dx.diagnosa_x_id = d.diagnosa_x_id
            WHERE COALESCE(d.kunjungan_id, s.kunjungan_id) = %s
            ORDER BY
                CASE WHEN LOWER(COALESCE(d.kelompok, '')) IN ('utama', 'primer') THEN 0 ELSE 1 END,
                COALESCE(d.tanggal_input, s.tanggal_soap) DESC NULLS LAST
        """, (kunjungan_id,))
        diagnosa_rows = cur.fetchall()

        diagnosa_utama = ""
        icd10_utama = ""
        diagnosa_sekunder_list = []
        for d in diagnosa_rows:
            kelompok = (d.get("kelompok") or "").strip().lower()
            nama_dx = d.get("diagnosa_x_nama") or ""
            kode_dx = d.get("diagnosa_x_kode") or ""
            if kelompok in ("", "utama", "primer"):
                if not diagnosa_utama:
                    diagnosa_utama = nama_dx
                    icd10_utama = kode_dx
                else:
                    diagnosa_sekunder_list.append(f"{nama_dx} ({kode_dx})" if kode_dx else nama_dx)
            else:
                diagnosa_sekunder_list.append(f"{nama_dx} ({kode_dx})" if kode_dx else nama_dx)

        # Tindakan dari kunjungan_detail & ICD-9
        cur.execute("""
            SELECT tm.tindakan_nama
            FROM kunjungan_detail kd
            JOIN tindakan_mst tm ON tm.tindakan_id = kd.tindakan_id
            WHERE kd.kunjungan_id = %s
            ORDER BY kd.kunjungan_detail_id ASC
        """, (kunjungan_id,))
        tindakan_rows = cur.fetchall()
        tindakan_list = [t["tindakan_nama"] for t in tindakan_rows if t.get("tindakan_nama")]

        cur.execute("""
            SELECT ix.diagnosa_ix_nama, ix.diagnosa_ix_kode
            FROM soap_diagnosa_icd9_trx d
            LEFT JOIN soap_trx s ON s.soap_id = d.soap_id
            JOIN diagnosa_ix_mst ix ON ix.diagnosa_ix_id = d.diagnosa_ix_id
            WHERE COALESCE(d.kunjungan_id, s.kunjungan_id) = %s
        """, (kunjungan_id,))
        for ix in cur.fetchall():
            if ix.get("diagnosa_ix_nama"):
                tindakan_list.append(f"{ix['diagnosa_ix_nama']} ({ix['diagnosa_ix_kode']})" if ix.get("diagnosa_ix_kode") else ix["diagnosa_ix_nama"])

        # E-Resep / Terapi (mendukung SOAP-linked & standalone Rawat Inap)
        cur.execute("""
            SELECT o.nama_obat, d.qty_diminta, d.signa
            FROM eresep_trx e
            LEFT JOIN soap_trx s ON s.soap_id = e.soap_id
            JOIN eresep_detail d ON d.eresep_id = e.eresep_id
            JOIN obat_mst o ON o.obat_id = d.obat_id
            WHERE COALESCE(e.kunjungan_id, s.kunjungan_id) = %s
            ORDER BY e.eresep_id DESC, d.detail_id ASC
        """, (kunjungan_id,))
        terapi_list = []
        for r in cur.fetchall():
            part = r.get("nama_obat") or ""
            meta = []
            if r.get("qty_diminta"): meta.append(f"qty {r['qty_diminta']}")
            if r.get("signa"): meta.append(str(r["signa"]))
            if meta:
                part += f" ({', '.join(meta)})"
            if part:
                terapi_list.append(part)

        # Lab order (mendukung SOAP-linked & standalone Rawat Inap)
        cur.execute("""
            SELECT p.nama_pemeriksaan
            FROM lab_order_trx lo
            LEFT JOIN soap_trx s ON s.soap_id = lo.soap_id
            JOIN lab_order_detail d ON d.lab_order_id = lo.lab_order_id
            JOIN lab_pemeriksaan_mst p ON p.lab_pemeriksaan_id = d.pemeriksaan_lab_id
            WHERE COALESCE(lo.kunjungan_id, s.kunjungan_id) = %s
            ORDER BY lo.lab_order_id ASC, d.lab_order_detail_id ASC
        """, (kunjungan_id,))
        lab_list = list(dict.fromkeys(l["nama_pemeriksaan"] for l in cur.fetchall() if l.get("nama_pemeriksaan")))

        # Radiologi order (mendukung SOAP-linked & standalone Rawat Inap)
        cur.execute("""
            SELECT rt.radiologi_tindakan_nama
            FROM radiologi_order_trx ro
            LEFT JOIN soap_trx s ON s.soap_id = ro.soap_id
            JOIN radiologi_order_detail rod ON rod.radiologi_order_id = ro.radiologi_order_id
            JOIN radiologi_tindakan_mst rt ON rt.radiologi_tindakan_id = rod.radiologi_tindakan_id
            WHERE COALESCE(ro.kunjungan_id, s.kunjungan_id) = %s
            ORDER BY ro.radiologi_order_id ASC, rod.radiologi_order_detail_id ASC
        """, (kunjungan_id,))
        rad_list = list(dict.fromkeys(r["radiologi_tindakan_nama"] for r in cur.fetchall() if r.get("radiologi_tindakan_nama")))

        # Info kunjungan (mendukung Rawat Inap via kunjungan_inap_trx)
        cur.execute("""
            SELECT
                TRIM(COALESCE(COALESCE(dinap.gelar_depan, d.gelar_depan)||' ','') || COALESCE(dinap.nama_dokter, d.nama_dokter, '') || COALESCE(' '||COALESCE(dinap.gelar_belakang, d.gelar_belakang),'')) AS dokter_nama,
                COALESCE(rinap.ruangan_nama, r.ruangan_nama) AS poli_nama,
                cb.cara_bayar_nama,
                k.tanggal_kunjungan,
                COALESCE(kit.dpjp1_id, k.dokter_id) AS dokter_id,
                COALESCE(kit.ruangan_id, k.ruangan_id) AS ruangan_id
            FROM kunjungan_trx k
            LEFT JOIN kunjungan_inap_trx kit ON kit.kunjungan_inap_id = k.kunjungan_inap_id
            LEFT JOIN dokter_mst d ON d.dokter_id = k.dokter_id
            LEFT JOIN dokter_mst dinap ON dinap.dokter_id = kit.dpjp1_id
            LEFT JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
            LEFT JOIN ruangan_mst rinap ON rinap.ruangan_id = kit.ruangan_id
            LEFT JOIN cara_bayar_mst cb ON cb.cara_bayar_id = k.cara_bayar_id
            WHERE k.kunjungan_id = %s
        """, (kunjungan_id,))
        kunjungan = cur.fetchone() or {}
        k_dict = dict(kunjungan) if kunjungan else {}
        tgl_kunj = k_dict.get("tanggal_kunjungan")

        return jsonify({
            "anamnesis": anamnesa_row.get("anamnesa") or "",
            "riwayat_alergi": riwayat_alergi,
            "pemeriksaan_fisik": pemfis_text,
            "terapi": "\n".join(terapi_list),
            "tindak_lanjut": tindak_lanjut,
            "laboratorium": "\n".join(lab_list),
            "radiologi": "\n".join(rad_list),
            "diagnosa_utama": diagnosa_utama,
            "icd10_utama": icd10_utama,
            "diagnosa_sekunder": "\n".join(diagnosa_sekunder_list),
            "nama_operasi": "\n".join(tindakan_list),
            "dokter_nama": k_dict.get("dokter_nama") or "",
            "poli_nama": k_dict.get("poli_nama") or "",
            "cara_bayar_nama": k_dict.get("cara_bayar_nama") or "",
            "dokter_id": k_dict.get("dokter_id"),
            "ruangan_id": k_dict.get("ruangan_id"),
            "tanggal_resume": tgl_kunj.strftime("%Y-%m-%dT%H:%M") if tgl_kunj else datetime.now().strftime("%Y-%m-%dT%H:%M"),
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    finally:
        cur.close(); conn.close()


# =====================================================
# UPSERT RESUME (INSERT ON CONFLICT UPDATE)
# =====================================================
@resume_medis_bp.route("/resume/upsert", methods=["POST"])
def upsert_resume():
    data = request.json
    conn = get_db()
    cur = conn.cursor()
    try:
        # Fallback dokter_id / ruangan_id dari kunjungan_trx & users_id dari session
        dokter_id = data.get("dokter_id")
        ruangan_id = data.get("ruangan_id")
        users_id = data.get("users_id") or session.get("users_id")
        if not dokter_id or not ruangan_id:
            cur.execute("SELECT dokter_id, ruangan_id FROM kunjungan_trx WHERE kunjungan_id = %s", (data["kunjungan_id"],))
            krow = cur.fetchone()
            if krow:
                dokter_id = dokter_id or krow[0]
                ruangan_id = ruangan_id or krow[1]

        # Ambil TTD dokter dari master
        ttd_final = None
        if dokter_id:
            cur.execute("SELECT tanda_tangan FROM dokter_mst WHERE dokter_id = %s", (dokter_id,))
            row = cur.fetchone()
            ttd_master = row[0] if row else None

            if not ttd_master and data.get("ttd_path"):
                b64 = data["ttd_path"]
                if "base64," in b64:
                    _, encoded = b64.split("base64,", 1)
                    cur.execute("SELECT nama_dokter FROM dokter_mst WHERE dokter_id = %s", (dokter_id,))
                    nr = cur.fetchone()
                    nama_clean = __import__("re").sub(r"[^a-zA-Z0-9]", "_", nr[0] if nr else "dokter")
                    folder = os.path.join("static", "images", "tanda_tangan", "dokter")
                    os.makedirs(folder, exist_ok=True)
                    fname = f"{dokter_id}_{nama_clean}.png"
                    with open(os.path.join(folder, fname), "wb") as f:
                        f.write(base64.b64decode(encoded))
                    ttd_final = f"/static/images/tanda_tangan/dokter/{fname}"
                    cur.execute("UPDATE dokter_mst SET tanda_tangan=%s WHERE dokter_id=%s", (ttd_final, dokter_id))
            else:
                ttd_final = ttd_master

        cur.execute("""
            INSERT INTO resume_medis_trx (
                kunjungan_id, pasien_id, dokter_id, ruangan_id, tanggal_resume,
                dokter_nama, poli_nama, cara_bayar_nama,
                anamnesis, pemeriksaan_fisik, laboratorium, radiologi,
                terapi, tindak_lanjut, ttd_path, status, users_id,
                diagnosa_sekunder, icd10_utama, riwayat_alergi, nama_operasi,
                cara_keluar, keadaan_keluar, dirujuk_ke,
                tanggal_masuk, tanggal_pulang, created_at, updated_at
            )
            VALUES (
                %(kunjungan_id)s, %(pasien_id)s, %(dokter_id)s, %(ruangan_id)s, %(tanggal_resume)s,
                %(dokter_nama)s, %(poli_nama)s, %(cara_bayar_nama)s,
                %(anamnesis)s, %(pemeriksaan_fisik)s, %(laboratorium)s, %(radiologi)s,
                %(terapi)s, %(tindak_lanjut)s, %(ttd_path)s, %(status)s, %(users_id)s,
                %(diagnosa_sekunder)s, %(icd10_utama)s, %(riwayat_alergi)s, %(nama_operasi)s,
                %(cara_keluar)s, %(keadaan_keluar)s, %(dirujuk_ke)s,
                %(tanggal_masuk)s, %(tanggal_pulang)s, NOW(), NOW()
            )
            ON CONFLICT (kunjungan_id) DO UPDATE SET
                dokter_id = EXCLUDED.dokter_id,
                ruangan_id = EXCLUDED.ruangan_id,
                tanggal_resume = EXCLUDED.tanggal_resume,
                dokter_nama = EXCLUDED.dokter_nama,
                poli_nama = EXCLUDED.poli_nama,
                cara_bayar_nama = EXCLUDED.cara_bayar_nama,
                anamnesis = EXCLUDED.anamnesis,
                pemeriksaan_fisik = EXCLUDED.pemeriksaan_fisik,
                laboratorium = EXCLUDED.laboratorium,
                radiologi = EXCLUDED.radiologi,
                terapi = EXCLUDED.terapi,
                tindak_lanjut = EXCLUDED.tindak_lanjut,
                ttd_path = COALESCE(EXCLUDED.ttd_path, resume_medis_trx.ttd_path),
                status = EXCLUDED.status,
                diagnosa_sekunder = EXCLUDED.diagnosa_sekunder,
                icd10_utama = EXCLUDED.icd10_utama,
                riwayat_alergi = EXCLUDED.riwayat_alergi,
                nama_operasi = EXCLUDED.nama_operasi,
                cara_keluar = EXCLUDED.cara_keluar,
                keadaan_keluar = EXCLUDED.keadaan_keluar,
                dirujuk_ke = EXCLUDED.dirujuk_ke,
                tanggal_masuk = EXCLUDED.tanggal_masuk,
                tanggal_pulang = EXCLUDED.tanggal_pulang,
                updated_at = NOW()
            RETURNING resume_id
        """, {
            "kunjungan_id": data["kunjungan_id"],
            "pasien_id": data["pasien_id"],
            "dokter_id": dokter_id,
            "ruangan_id": ruangan_id,
            "tanggal_resume": data.get("tanggal_resume"),
            "dokter_nama": data.get("dokter_nama"),
            "poli_nama": data.get("poli_nama"),
            "cara_bayar_nama": data.get("cara_bayar_nama"),
            "anamnesis": data.get("anamnesis"),
            "pemeriksaan_fisik": data.get("pemeriksaan_fisik"),
            "laboratorium": data.get("laboratorium"),
            "radiologi": data.get("radiologi"),
            "terapi": data.get("terapi"),
            "tindak_lanjut": data.get("tindak_lanjut"),
            "ttd_path": ttd_final,
            "status": data.get("status", "draft"),
            "users_id": users_id,
            "diagnosa_sekunder": data.get("diagnosa_sekunder"),
            "icd10_utama": data.get("icd10_utama"),
            "riwayat_alergi": data.get("riwayat_alergi"),
            "nama_operasi": data.get("nama_operasi"),
            "cara_keluar": data.get("cara_keluar") or None,
            "keadaan_keluar": data.get("keadaan_keluar") or None,
            "dirujuk_ke": data.get("dirujuk_ke"),
            "tanggal_masuk": data.get("tanggal_masuk") or None,
            "tanggal_pulang": data.get("tanggal_pulang") or None,
        })

        resume_id = cur.fetchone()[0]

        # Upsert diagnosa & tindakan (delete+insert)
        cur.execute("DELETE FROM resume_medis_diagnosa_trx WHERE resume_id = %s", (resume_id,))
        for d in data.get("diagnosa", []):
            cur.execute("""
                INSERT INTO resume_medis_diagnosa_trx (resume_id, jenis, nama_diagnosa, kode_icd10)
                VALUES (%s,%s,%s,%s)
            """, (resume_id, d.get("jenis","utama"), d.get("nama_diagnosa"), d.get("kode_icd10")))

        cur.execute("DELETE FROM resume_medis_tindakan_trx WHERE resume_id = %s", (resume_id,))
        for t in data.get("tindakan", []):
            cur.execute("""
                INSERT INTO resume_medis_tindakan_trx (resume_id, nama_tindakan, kode_icd9)
                VALUES (%s,%s,%s)
            """, (resume_id, t.get("nama_tindakan"), t.get("kode_icd9")))

        conn.commit()
        return jsonify({"success": True, "resume_id": resume_id, "ttd_path": ttd_final})

    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "error": str(e)}), 500
    finally:
        cur.close(); conn.close()


# =====================================================
# VERIFIKASI DOKTER DPJP (TANDA TANGAN DIGITAL)
# =====================================================
@resume_medis_bp.route("/resume/verifikasi/<int:resume_id>", methods=["POST"])
def verifikasi_resume(resume_id):
    conn = get_db()
    cur = conn.cursor(cursor_factory=RealDictCursor)
    try:
        payload = request.get_json(silent=True) or {}
        users_id = session.get("users_id") or payload.get("users_id")

        cur.execute("""
            SELECT r.verifikasi_dokter,
                   COALESCE(r.dokter_id, k.dokter_id) AS dokter_id,
                   r.dokter_nama, r.ttd_path,
                   d.tanda_tangan AS dokter_ttd_master,
                   d.nama_dokter AS master_nama_dokter,
                   TRIM(CONCAT_WS(' ',
                       NULLIF(TRIM(d.gelar_depan), ''),
                       NULLIF(TRIM(d.nama_dokter), ''),
                       NULLIF(TRIM(d.gelar_belakang), '')
                   )) AS master_nama_lengkap
            FROM resume_medis_trx r
            LEFT JOIN kunjungan_trx k ON k.kunjungan_id = r.kunjungan_id
            LEFT JOIN dokter_mst d ON d.dokter_id = COALESCE(r.dokter_id, k.dokter_id)
            WHERE r.resume_id = %s
        """, (resume_id,))
        current = cur.fetchone()
        if not current:
            return jsonify({"error": "Resume tidak ditemukan"}), 404

        # Tentukan nama verifikator DPJP dari dokter_mst, fallback ke resume.dokter_nama / pegawai_mst
        nama_verifikator = (current.get("master_nama_lengkap") or "").strip() or (current.get("dokter_nama") or "").strip()
        if not nama_verifikator and users_id:
            cur.execute("""
                SELECT p.nama_lengkap
                FROM users_mst u
                LEFT JOIN pegawai_mst p ON p.pegawai_id = u.pegawai_id
                WHERE u.users_id = %s
            """, (users_id,))
            row2 = cur.fetchone()
            if row2 and row2.get("nama_lengkap"):
                nama_verifikator = row2["nama_lengkap"].strip()
        if not nama_verifikator:
            nama_verifikator = session.get("display_name") or session.get("username") or "Dokter DPJP"

        if current["verifikasi_dokter"] and payload.get("action") != "sign":
            # Batalkan verifikasi
            cur.execute("""
                UPDATE resume_medis_trx
                SET verifikasi_dokter = FALSE,
                    verifikasi_dokter_nama = NULL,
                    verifikasi_dokter_at = NULL,
                    updated_at = NOW()
                WHERE resume_id = %s
            """, (resume_id,))
            conn.commit()
            return jsonify({"success": True, "verified": False, "nama": None, "at": None, "ttd_path": current.get("ttd_path")})

        # Proses TTD Digital DPJP
        ttd_final = current.get("ttd_path") or current.get("dokter_ttd_master")
        ttd_base64 = payload.get("ttd_base64")
        if ttd_base64 and "base64," in ttd_base64:
            _, encoded = ttd_base64.split("base64,", 1)
            import re
            dokter_id = current.get("dokter_id") or 0
            raw_nama = current.get("master_nama_dokter") or current.get("dokter_nama") or nama_verifikator or "dokter"
            nama_clean = re.sub(r"[^a-zA-Z0-9]", "_", raw_nama)
            folder = os.path.join("static", "images", "tanda_tangan", "dokter")
            os.makedirs(folder, exist_ok=True)
            fname = f"{dokter_id}_{nama_clean}.png" if dokter_id else f"resume_{resume_id}_{nama_clean}.png"
            with open(os.path.join(folder, fname), "wb") as f:
                f.write(base64.b64decode(encoded))
            ttd_final = f"/static/images/tanda_tangan/dokter/{fname}"
            if dokter_id:
                cur.execute("UPDATE dokter_mst SET tanda_tangan = %s WHERE dokter_id = %s", (ttd_final, dokter_id))

        if not ttd_final:
            return jsonify({"success": False, "error": "Tanda tangan digital DPJP wajib diisi"}), 400

        # Jika nama_verifikator masih fallback 'dokter', gunakan dokter_nama pada resume jika ada
        if nama_verifikator == "dokter" and current.get("dokter_nama"):
            nama_verifikator = current["dokter_nama"]

        cur.execute("""
            UPDATE resume_medis_trx
            SET verifikasi_dokter = TRUE,
                verifikasi_dokter_nama = %s,
                verifikasi_dokter_at = NOW(),
                ttd_path = %s,
                updated_at = NOW()
            WHERE resume_id = %s
            RETURNING verifikasi_dokter_at
        """, (nama_verifikator, ttd_final, resume_id))
        row = cur.fetchone()
        conn.commit()
        return jsonify({
            "success": True,
            "verified": True,
            "nama": nama_verifikator,
            "at": row["verifikasi_dokter_at"].strftime("%Y-%m-%d %H:%M:%S") if row else None,
            "ttd_path": ttd_final
        })

    except Exception as e:
        conn.rollback()
        return jsonify({"error": str(e)}), 500
    finally:
        cur.close(); conn.close()
