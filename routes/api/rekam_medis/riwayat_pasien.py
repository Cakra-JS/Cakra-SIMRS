from flask import Blueprint, jsonify, request, session
from extensions.db import get_db

riwayat_pasien_bp = Blueprint("riwayat_pasien", __name__)


def _fmt_dt(val):
    if val is None:
        return None
    return val.strftime("%Y-%m-%d %H:%M") if hasattr(val, "strftime") else str(val)


def _fmt_date(val):
    if val is None:
        return None
    return val.strftime("%Y-%m-%d") if hasattr(val, "strftime") else str(val)


@riwayat_pasien_bp.route("/api/rekam-medis/pasien/<int:pasien_id>/riwayat", methods=["GET"])
def get_riwayat_pasien(pasien_id):
    if "user_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    instalasi_id = request.args.get("instalasi_id", type=int)
    limit = min(max(request.args.get("limit", default=50, type=int) or 50, 1), 100)

    conn = get_db()
    cur = conn.cursor()

    try:
        # 1. Identitas Pasien
        cur.execute("""
            SELECT pasien_id, no_rm, nama_lengkap, jenis_kelamin, tanggal_lahir,
                   alamat, golongan_darah, no_telepon
            FROM pasien_mst
            WHERE pasien_id = %s
        """, (pasien_id,))
        prow = cur.fetchone()
        if not prow:
            return jsonify({"success": False, "message": "Pasien tidak ditemukan"}), 404

        pasien = {
            "pasien_id": prow[0],
            "no_rm": prow[1] or "-",
            "nama_lengkap": prow[2] or "-",
            "jenis_kelamin": prow[3] or "-",
            "tanggal_lahir": _fmt_date(prow[4]) or "-",
            "alamat": prow[5] or "-",
            "golongan_darah": prow[6] or "-",
            "no_telepon": prow[7] or "-",
        }

        # 2. Kumpulkan riwayat alergi lintas kunjungan (untuk alert anti-human-error)
        alergi_set = []
        seen_alergi = set()

        def _add_alergi(label, sumber):
            txt = (label or "").strip()
            if not txt or txt.lower() in ("-", "tidak", "tidak ada", "none", "null"):
                return
            key = txt.lower()
            if key not in seen_alergi:
                seen_alergi.add(key)
                alergi_set.append({"keterangan": txt, "sumber": sumber})

        cur.execute("""
            SELECT riwayat_alergi FROM triase_igd_trx
            WHERE pasien_id = %s AND COALESCE(TRIM(riwayat_alergi), '') <> ''
            ORDER BY triase_id DESC LIMIT 10
        """, (pasien_id,))
        for (alg,) in cur.fetchall():
            _add_alergi(alg, "Triase IGD")

        cur.execute("""
            SELECT detail_alergi, riwayat_alergi FROM asesmen_awal_rj_trx
            WHERE pasien_id = %s AND riwayat_alergi ILIKE 'ya'
            ORDER BY asesmen_id DESC LIMIT 10
        """, (pasien_id,))
        for det, flag in cur.fetchall():
            _add_alergi(det or flag, "Asesmen Awal")

        cur.execute("""
            SELECT sa.alergi_obat, sa.alergi_makanan
            FROM soap_anamnesa_trx sa
            JOIN soap_trx s ON s.soap_id = sa.soap_id
            JOIN kunjungan_trx k ON k.kunjungan_id = s.kunjungan_id
            WHERE k.pasien_id = %s
              AND (COALESCE(TRIM(sa.alergi_obat), '') <> '' OR COALESCE(TRIM(sa.alergi_makanan), '') <> '')
            ORDER BY sa.soap_anamnesa_id DESC LIMIT 10
        """, (pasien_id,))
        for a_obat, a_makan in cur.fetchall():
            if a_obat:
                _add_alergi(f"Obat: {a_obat}", "CPPT/SOAP")
            if a_makan:
                _add_alergi(f"Makanan: {a_makan}", "CPPT/SOAP")

        # 3. Daftar kunjungan pasien
        sql_k = """
            SELECT
                k.kunjungan_id,
                k.nomor_kunjungan,
                k.tanggal_kunjungan,
                k.instalasi_id,
                COALESCE(ins.instalasi_nama, '-') AS instalasi_nama,
                COALESCE(r.ruangan_nama, '-') AS ruangan_nama,
                TRIM(COALESCE(d.gelar_depan || ' ', '') || COALESCE(d.nama_dokter, '-') || COALESCE(' ' || d.gelar_belakang, '')) AS nama_dokter,
                COALESCE(cb.cara_bayar_nama, '-') AS cara_bayar_nama,
                COALESCE(k.status_kunjungan, '-') AS status_kunjungan
            FROM kunjungan_trx k
            LEFT JOIN instalasi_mst ins ON ins.instalasi_id = k.instalasi_id
            LEFT JOIN ruangan_mst r ON r.ruangan_id = k.ruangan_id
            LEFT JOIN dokter_mst d ON d.dokter_id = k.dokter_id
            LEFT JOIN cara_bayar_mst cb ON cb.cara_bayar_id = k.cara_bayar_id
            WHERE k.pasien_id = %s
              AND k.batal_periksa_id IS NULL
        """
        params = [pasien_id]
        if instalasi_id:
            sql_k += " AND k.instalasi_id = %s"
            params.append(instalasi_id)
        sql_k += " ORDER BY k.tanggal_kunjungan DESC, k.kunjungan_id DESC LIMIT %s"
        params.append(limit)

        cur.execute(sql_k, tuple(params))
        k_rows = cur.fetchall()

        if not k_rows:
            return jsonify({
                "success": True,
                "pasien": pasien,
                "alergi": alergi_set,
                "riwayat": [],
            })

        kunjungan_ids = [r[0] for r in k_rows]

        # 4. Bulk load semua data klinis berdasarkan kunjungan_ids
        # 4a. Triase IGD
        triase_map = {}
        cur.execute("""
            SELECT kunjungan_id, kategori_triase, waktu_triase, keluhan_utama,
                   td_sistolik, td_diastolik, nadi, rr, suhu, spo2,
                   gcs_e, gcs_v, gcs_m, skala_nyeri, petugas_nama, jenis_kasus, risiko_jatuh
            FROM triase_igd_trx
            WHERE kunjungan_id = ANY(%s)
        """, (kunjungan_ids,))
        for r in cur.fetchall():
            triase_map[r[0]] = {
                "kategori_triase": r[1],
                "waktu_triase": _fmt_dt(r[2]),
                "keluhan_utama": r[3] or "-",
                "td": f"{r[4]}/{r[5]}" if r[4] and r[5] else "-",
                "nadi": r[6],
                "rr": r[7],
                "suhu": float(r[8]) if r[8] is not None else None,
                "spo2": r[9],
                "gcs": f"E{r[10]} V{r[11]} M{r[12]}" if r[10] is not None else "-",
                "skala_nyeri": r[13],
                "petugas_nama": r[14] or "-",
                "jenis_kasus": r[15] or "-",
                "risiko_jatuh": r[16] or "-",
            }

        # 4b. Asesmen Awal
        asesmen_map = {}
        cur.execute("""
            SELECT kunjungan_id, asesmen_id, tanggal_asesmen, jenis_asesmen,
                   perawat_nama, dokter_nama, keluhan_utama, diagnosis_kerja, rencana_terapi
            FROM asesmen_awal_rj_trx
            WHERE kunjungan_id = ANY(%s)
            ORDER BY asesmen_id DESC
        """, (kunjungan_ids,))
        for r in cur.fetchall():
            if r[0] not in asesmen_map:
                asesmen_map[r[0]] = {
                    "asesmen_id": r[1],
                    "tanggal_asesmen": _fmt_dt(r[2]),
                    "jenis_asesmen": r[3] or "Umum",
                    "perawat_nama": r[4] or "-",
                    "dokter_nama": r[5] or "-",
                    "keluhan_utama": r[6] or "-",
                    "diagnosis_kerja": r[7] or "-",
                    "rencana_terapi": r[8] or "-",
                    "print_url": f"/klinik/print/asesmen-awal/{r[0]}",
                }

        # 4c. CPPT / SOAP
        soap_map = {kid: [] for kid in kunjungan_ids}
        cur.execute("""
            SELECT s.kunjungan_id, s.soap_id, s.tanggal_soap,
                   TRIM(COALESCE(d.gelar_depan || ' ', '') || COALESCE(d.nama_dokter, '-') || COALESCE(' ' || d.gelar_belakang, '')) AS dokter_nama,
                   sa.anamnesa, sa.alergi_obat, sa.alergi_makanan,
                   sf.td_sistolik, sf.td_diastolik, sf.nadi, sf.rr, sf.suhu, sf.saturasi, sf.skala_nyeri,
                   sf.catatan_fisik, COALESCE(s.verifikasi_dokter, FALSE), COALESCE(s.verifikasi_perawat, FALSE)
            FROM soap_trx s
            LEFT JOIN dokter_mst d ON d.dokter_id = s.dokter_id
            LEFT JOIN soap_anamnesa_trx sa ON sa.soap_id = s.soap_id
            LEFT JOIN soap_fisik_trx sf ON sf.soap_id = s.soap_id
            WHERE s.kunjungan_id = ANY(%s)
            ORDER BY s.tanggal_soap DESC, s.soap_id DESC
        """, (kunjungan_ids,))
        for r in cur.fetchall():
            soap_map[r[0]].append({
                "soap_id": r[1],
                "tanggal_soap": _fmt_dt(r[2]),
                "dokter_nama": r[3] or "-",
                "anamnesa": r[4] or "-",
                "alergi_obat": r[5] or "",
                "alergi_makanan": r[6] or "",
                "td": f"{r[7]}/{r[8]}" if r[7] and r[8] else "-",
                "nadi": r[9],
                "rr": r[10],
                "suhu": float(r[11]) if r[11] is not None else None,
                "spo2": r[12],
                "skala_nyeri": r[13],
                "catatan_fisik": r[14] or "-",
                "verifikasi_dokter": bool(r[15]),
                "verifikasi_perawat": bool(r[16]),
            })

        # 4d. Diagnosis ICD-10
        diag_map = {kid: [] for kid in kunjungan_ids}
        cur.execute("""
            SELECT COALESCE(sd.kunjungan_id, s.kunjungan_id), dx.diagnosa_x_kode, dx.diagnosa_x_nama, COALESCE(sd.kelompok, 'utama')
            FROM soap_diagnosa_icd10_trx sd
            LEFT JOIN soap_trx s ON s.soap_id = sd.soap_id
            JOIN diagnosa_x_mst dx ON dx.diagnosa_x_id = sd.diagnosa_x_id
            WHERE COALESCE(sd.kunjungan_id, s.kunjungan_id) = ANY(%s)
            ORDER BY (CASE WHEN sd.kelompok = 'utama' THEN 0 ELSE 1 END), sd.id ASC
        """, (kunjungan_ids,))
        for kid, kode, nama, kel in cur.fetchall():
            diag_map[kid].append({
                "kode": kode or "-",
                "nama": nama or "-",
                "kelompok": kel,
            })

        # 4e. Laboratorium
        lab_map = {kid: [] for kid in kunjungan_ids}
        cur.execute("""
            SELECT lo.kunjungan_id, lo.lab_order_id, lo.nomor_order_lab, lo.tanggal_order,
                   lo.status_antrian,
                   TRIM(COALESCE(d.gelar_depan || ' ', '') || COALESCE(d.nama_dokter, '-') || COALESCE(' ' || d.gelar_belakang, '')) AS dokter_nama,
                   EXISTS(SELECT 1 FROM lab_hasil_trx lh WHERE lh.lab_kunjungan_id = lo.lab_kunjungan_id) AS ada_hasil,
                   STRING_AGG(COALESCE(lp.nama_pemeriksaan, '-'), ', ' ORDER BY lod.lab_order_detail_id) AS items
            FROM lab_order_trx lo
            LEFT JOIN dokter_mst d ON d.dokter_id = lo.dokter_id
            LEFT JOIN lab_order_detail lod ON lod.lab_order_id = lo.lab_order_id
            LEFT JOIN lab_pemeriksaan_mst lp ON lp.lab_pemeriksaan_id = lod.pemeriksaan_lab_id
            WHERE lo.kunjungan_id = ANY(%s)
            GROUP BY lo.kunjungan_id, lo.lab_order_id, lo.nomor_order_lab, lo.tanggal_order,
                     lo.status_antrian, d.gelar_depan, d.nama_dokter, d.gelar_belakang, lo.lab_kunjungan_id
            ORDER BY lo.tanggal_order DESC
        """, (kunjungan_ids,))
        for r in cur.fetchall():
            lab_map[r[0]].append({
                "lab_order_id": r[1],
                "nomor_order": r[2] or "-",
                "tanggal": _fmt_dt(r[3]),
                "status": r[4] or "-",
                "dokter_nama": r[5] or "-",
                "ada_hasil": bool(r[6]),
                "items": r[7] or "-",
            })

        # 4f. Radiologi
        rad_map = {kid: [] for kid in kunjungan_ids}
        cur.execute("""
            SELECT ro.kunjungan_id, ro.radiologi_order_id, ro.nomor_order_radiologi, ro.tanggal_order,
                   ro.status_antrian,
                   TRIM(COALESCE(d.gelar_depan || ' ', '') || COALESCE(d.nama_dokter, '-') || COALESCE(' ' || d.gelar_belakang, '')) AS dokter_nama,
                   STRING_AGG(COALESCE(rt.radiologi_tindakan_nama, '-'), ', ' ORDER BY rod.radiologi_order_detail_id) AS items
            FROM radiologi_order_trx ro
            LEFT JOIN dokter_mst d ON d.dokter_id = ro.dokter_id
            LEFT JOIN radiologi_order_detail rod ON rod.radiologi_order_id = ro.radiologi_order_id
            LEFT JOIN radiologi_tindakan_mst rt ON rt.radiologi_tindakan_id = rod.radiologi_tindakan_id
            WHERE ro.kunjungan_id = ANY(%s)
            GROUP BY ro.kunjungan_id, ro.radiologi_order_id, ro.nomor_order_radiologi, ro.tanggal_order,
                     ro.status_antrian, d.gelar_depan, d.nama_dokter, d.gelar_belakang
            ORDER BY ro.tanggal_order DESC
        """, (kunjungan_ids,))
        for r in cur.fetchall():
            rad_map[r[0]].append({
                "radiologi_order_id": r[1],
                "nomor_order": r[2] or "-",
                "tanggal": _fmt_dt(r[3]),
                "status": r[4] or "-",
                "dokter_nama": r[5] or "-",
                "items": r[6] or "-",
            })

        # 4g. Tindakan (kunjungan_detail)
        tindakan_map = {kid: [] for kid in kunjungan_ids}
        laporan_set = set()
        cur.execute("SELECT to_regclass('public.laporan_tindakan_medis_trx')")
        if cur.fetchone()[0]:
            cur.execute("""
                SELECT kunjungan_detail_id
                FROM laporan_tindakan_medis_trx
                WHERE kunjungan_id = ANY(%s)
            """, (kunjungan_ids,))
            laporan_set = {r[0] for r in cur.fetchall()}

        cur.execute("""
            SELECT kd.kunjungan_id, kd.kunjungan_detail_id, COALESCE(tm.tindakan_nama, '-'),
                   kd.jumlah, kd.subtotal, kd.tanggal_tindakan,
                   TRIM(COALESCE(d.gelar_depan || ' ', '') || COALESCE(d.nama_dokter, '-') || COALESCE(' ' || d.gelar_belakang, '')) AS dokter_nama
            FROM kunjungan_detail kd
            LEFT JOIN tindakan_mst tm ON tm.tindakan_id = kd.tindakan_id
            LEFT JOIN dokter_mst d ON d.dokter_id = kd.dokter_id
            WHERE kd.kunjungan_id = ANY(%s)
              AND kd.lab_kunjungan_detail_id IS NULL
              AND kd.radiologi_kunjungan_detail_id IS NULL
            ORDER BY kd.tanggal_tindakan DESC, kd.kunjungan_detail_id DESC
        """, (kunjungan_ids,))
        for r in cur.fetchall():
            did = r[1]
            tindakan_map[r[0]].append({
                "detail_id": did,
                "nama_tindakan": r[2],
                "jumlah": r[3] or 1,
                "subtotal": float(r[4]) if r[4] is not None else 0,
                "tanggal": _fmt_dt(r[5]),
                "dokter_nama": r[6] or "-",
                "has_laporan": did in laporan_set,
                "print_url": f"/klinik/print/laporan-tindakan/{did}",
            })

        # 4h. Terapi / e-Resep
        resep_map = {kid: [] for kid in kunjungan_ids}
        cur.execute("""
            SELECT er.kunjungan_id, er.eresep_id, COALESCE(er.nomor_eresep, er.no_resep, '-'),
                   er.tanggal_eresep, er.status_antrian,
                   COALESCE(NULLIF(ed.nama_racikan, ''), om.nama_obat, '-') AS nama_obat,
                   ed.qty_diminta, ed.signa, COALESCE(ed.is_racikan, FALSE)
            FROM eresep_trx er
            LEFT JOIN eresep_detail ed ON ed.eresep_id = er.eresep_id
            LEFT JOIN obat_mst om ON om.obat_id = ed.obat_id
            WHERE er.kunjungan_id = ANY(%s)
            ORDER BY er.tanggal_eresep DESC, er.eresep_id DESC, ed.detail_id ASC
        """, (kunjungan_ids,))
        resep_group = {}
        for r in cur.fetchall():
            kid, eid = r[0], r[1]
            if eid not in resep_group:
                obj = {
                    "eresep_id": eid,
                    "nomor_eresep": r[2],
                    "tanggal": _fmt_dt(r[3]),
                    "status": r[4] or "-",
                    "items": [],
                }
                resep_group[eid] = obj
                resep_map[kid].append(obj)
            if r[5] and r[5] != "-":
                resep_group[eid]["items"].append({
                    "nama_obat": r[5],
                    "qty": float(r[6]) if r[6] is not None else 0,
                    "signa": r[7] or "-",
                    "is_racikan": bool(r[8]),
                })

        # 4i. Pemakaian Bahan (BMHP)
        bmhp_map = {kid: [] for kid in kunjungan_ids}
        cur.execute("""
            SELECT bt.kunjungan_id, bt.no_penjualan, bt.tanggal_penjualan,
                   COALESCE(om.nama_obat, '-') AS nama_obat, bd.qty
            FROM obat_penjualan_bhp_trx bt
            JOIN obat_penjualan_bhp_detail bd ON bd.obat_penjualan_bhp_id = bt.obat_penjualan_bhp_id
            LEFT JOIN obat_mst om ON om.obat_id = bd.obat_id
            WHERE bt.kunjungan_id = ANY(%s)
            ORDER BY bt.tanggal_penjualan DESC, bd.obat_penjualan_bhp_detail_id ASC
        """, (kunjungan_ids,))
        for kid, no_p, tgl, nama_o, qty in cur.fetchall():
            bmhp_map[kid].append({
                "no_penjualan": no_p or "-",
                "tanggal": _fmt_dt(tgl),
                "nama_obat": nama_o,
                "qty": float(qty) if qty is not None else 0,
            })

        # 4j. Konsul / Transfer Intra RS
        transfer_map = {kid: [] for kid in kunjungan_ids}
        cur.execute("""
            SELECT kunjungan_id, transfer_id, ruang_asal, pindah_ke_ruang, tgl_jam_pindah,
                   dokter_konsulen_1, alasan_pindah
            FROM transfer_intra_rs_trx
            WHERE kunjungan_id = ANY(%s)
            ORDER BY transfer_id DESC
        """, (kunjungan_ids,))
        for r in cur.fetchall():
            transfer_map[r[0]].append({
                "transfer_id": r[1],
                "ruang_asal": r[2] or "-",
                "pindah_ke_ruang": r[3] or "-",
                "tgl_jam_pindah": _fmt_dt(r[4]),
                "dokter_konsulen": r[5] or "-",
                "alasan_pindah": r[6] or "-",
                "print_url": f"/klinik/print/transfer-intra-rs/{r[1]}",
            })

        # 4k. Inform Consent
        ic_map = {}
        cur.execute("""
            SELECT kunjungan_id, informed_consent_id, persetujuan_tindakan,
                   dpjp, penerima_informasi, tanggal_persetujuan
            FROM informed_consent_trx
            WHERE kunjungan_id = ANY(%s)
        """, (kunjungan_ids,))
        for r in cur.fetchall():
            ic_map[r[0]] = {
                "exists": True,
                "informed_consent_id": r[1],
                "persetujuan_tindakan": r[2] or "-",
                "dpjp": r[3] or "-",
                "penerima_informasi": r[4] or "-",
                "tanggal_persetujuan": _fmt_date(r[5]),
                "print_url": f"/klinik/print/inform-consent/{r[0]}",
            }

        # 4l. Surat Kontrol
        sk_map = {}
        cur.execute("""
            SELECT kunjungan_id, nomor_surat, tanggal_kontrol, poli_tujuan
            FROM surat_kontrol_klinik_trx
            WHERE kunjungan_id = ANY(%s)
        """, (kunjungan_ids,))
        for r in cur.fetchall():
            sk_map[r[0]] = {
                "exists": True,
                "nomor_surat": r[1] or "-",
                "tanggal_kontrol": _fmt_date(r[2]),
                "poli_tujuan": r[3] or "-",
                "print_url": f"/klinik/print/surat-kontrol/{r[0]}",
            }

        # 4m. Resume Medis
        resume_map = {}
        cur.execute("""
            SELECT kunjungan_id, resume_id, status, COALESCE(verifikasi_dokter, FALSE),
                   cara_keluar, keadaan_keluar, icd10_utama, terapi
            FROM resume_medis_trx
            WHERE kunjungan_id = ANY(%s)
        """, (kunjungan_ids,))
        for r in cur.fetchall():
            resume_map[r[0]] = {
                "exists": True,
                "resume_id": r[1],
                "status": r[2] or "draft",
                "verifikasi_dokter": bool(r[3]),
                "cara_keluar": r[4] or "-",
                "keadaan_keluar": r[5] or "-",
                "icd10_utama": r[6] or "-",
                "terapi": r[7] or "-",
                "print_url": f"/klinik/print/resume-medis/{r[1]}",
            }

        # 4m-bis. SPRI (Surat Pengantar Rawat Inap)
        spri_map = {}
        cur.execute("SELECT to_regclass('public.pengantar_rawat_inap_trx')")
        if cur.fetchone()[0]:
            cur.execute("""
                SELECT DISTINCT kunjungan_id
                FROM pengantar_rawat_inap_trx
                WHERE kunjungan_id = ANY(%s)
            """, (kunjungan_ids,))
            for (kid_spri,) in cur.fetchall():
                spri_map[kid_spri] = {
                    "exists": True,
                    "print_url": f"/klinik/print/pengantar-rawat-inap/{kid_spri}",
                }

        # 4m-ter. Surat Kematian (Pemulasaraan Jenazah)
        kematian_map = {}
        cur.execute("SELECT to_regclass('public.pj_kematian_trx'), to_regclass('public.pj_episode_trx'), to_regclass('public.pj_surat_trx')")
        reg_km = cur.fetchone()
        if all(reg_km):
            cur.execute("""
                SELECT k.kunjungan_id, s.id, COALESCE(s.nomor, '-'), k.waktu_meninggal
                FROM pj_kematian_trx k
                JOIN pj_episode_trx e ON e.kematian_id = k.kematian_id
                LEFT JOIN pj_surat_trx s ON s.episode_id = e.episode_id
                WHERE k.kunjungan_id = ANY(%s) AND COALESCE(k.aktif, TRUE) = TRUE
                ORDER BY s.id DESC NULLS LAST
            """, (kunjungan_ids,))
            for r in cur.fetchall():
                if r[0] not in kematian_map:
                    kematian_map[r[0]] = {
                        "exists": True,
                        "surat_id": r[1],
                        "nomor": r[2],
                        "waktu_meninggal": _fmt_dt(r[3]),
                        "print_url": f"/pemulasaraan_jenazah/cetak/surat/{r[1]}" if r[1] else None,
                    }

        # 4m-quat. Patologi Anatomi (PA)
        pa_map = {kid: [] for kid in kunjungan_ids}
        cur.execute("SELECT to_regclass('public.pa_order_trx')")
        if cur.fetchone()[0]:
            cur.execute("""
                SELECT kunjungan_id, pa_order_id, nomor_order_pa, jenis_pemeriksaan,
                       lokasi_jaringan, status_antrian
                FROM pa_order_trx
                WHERE kunjungan_id = ANY(%s)
                ORDER BY pa_order_id DESC
            """, (kunjungan_ids,))
            for r in cur.fetchall():
                pa_map[r[0]].append({
                    "pa_order_id": r[1],
                    "nomor_order_pa": r[2] or "-",
                    "jenis_pemeriksaan": r[3] or "-",
                    "lokasi_jaringan": r[4] or "-",
                    "status_antrian": r[5] or "MENUNGGU",
                    "print_url": f"/klinik/print/patologi-anatomi/{r[1]}",
                })

        # 4m-quin. Rujukan Balik
        rb_map = {}
        cur.execute("SELECT to_regclass('public.rujukan_balik_trx')")
        if cur.fetchone()[0]:
            cur.execute("""
                SELECT kunjungan_id, rujukan_balik_id
                FROM rujukan_balik_trx
                WHERE kunjungan_id = ANY(%s)
                ORDER BY rujukan_balik_id DESC
            """, (kunjungan_ids,))
            for kid_rb, rid_rb in cur.fetchall():
                if kid_rb not in rb_map:
                    rb_map[kid_rb] = {
                        "exists": True,
                        "rujukan_id": rid_rb,
                        "print_url": f"/klinik/print/rujukan-balik/{rid_rb}",
                    }

        # 4m-sex. Indikasi Masuk ICU (RM. 048)
        icu_map = {}
        cur.execute("SELECT to_regclass('public.indikasi_masuk_icu_trx')")
        if cur.fetchone()[0]:
            cur.execute("""
                SELECT kunjungan_id, indikasi_icu_id
                FROM indikasi_masuk_icu_trx
                WHERE kunjungan_id = ANY(%s)
            """, (kunjungan_ids,))
            for kid_icu, iid_icu in cur.fetchall():
                icu_map[kid_icu] = {
                    "exists": True,
                    "indikasi_icu_id": iid_icu,
                    "print_url": f"/klinik/print/indikasi-icu/{kid_icu}",
                }

        # 4m-sept. Lembar Observasi EWS (RM. 051)
        ews_map = {}
        cur.execute("SELECT to_regclass('public.ews_observasi_trx')")
        if cur.fetchone()[0]:
            cur.execute("""
                SELECT t.kunjungan_id, COUNT(d.ews_detail_id), MAX(d.total_score)
                FROM ews_observasi_trx t
                JOIN ews_observasi_detail d ON d.ews_trx_id = t.ews_trx_id
                WHERE t.kunjungan_id = ANY(%s) AND t.status = TRUE
                GROUP BY t.kunjungan_id
            """, (kunjungan_ids,))
            for kid_ews, cnt_ews, max_sc in cur.fetchall():
                if cnt_ews and cnt_ews > 0:
                    ews_map[kid_ews] = {
                        "exists": True,
                        "count": int(cnt_ews),
                        "max_score": int(max_sc or 0),
                        "print_url": f"/klinik/print/ews/{kid_ews}",
                    }

        # 4m-oct. Surat Pernyataan Kronologi Kejadian (Klaim BPJS)
        sk_kron_map = {}
        cur.execute("SELECT to_regclass('public.surat_kronologi_trx')")
        if cur.fetchone()[0]:
            cur.execute("""
                SELECT kunjungan_id, kronologi_id, jenis_kejadian
                FROM surat_kronologi_trx
                WHERE kunjungan_id = ANY(%s) AND status = TRUE
            """, (kunjungan_ids,))
            for kid_sk, k_id, j_kej in cur.fetchall():
                sk_kron_map[kid_sk] = {
                    "exists": True,
                    "kronologi_id": k_id,
                    "jenis_kejadian": j_kej or "",
                    "print_url": f"/klinik/print/surat-kronologi/{kid_sk}",
                }

        # 4m-nov. Catatan Pemberian Obat (RM. 023)
        po_map = {}
        cur.execute("SELECT to_regclass('public.pemberian_obat_trx')")
        if cur.fetchone()[0]:
            cur.execute("""
                SELECT t.kunjungan_id, COUNT(j.jadwal_id)
                FROM pemberian_obat_trx t
                JOIN pemberian_obat_jadwal_detail j ON j.pemberian_trx_id = t.pemberian_trx_id
                WHERE t.kunjungan_id = ANY(%s) AND t.status = TRUE AND j.status = TRUE
                GROUP BY t.kunjungan_id
            """, (kunjungan_ids,))
            for kid_po, cnt_po in cur.fetchall():
                if cnt_po and cnt_po > 0:
                    po_map[kid_po] = {
                        "exists": True,
                        "count": int(cnt_po),
                        "print_url": f"/klinik/print/pemberian-obat/{kid_po}",
                    }

        # 4n. Rincian Pembayaran
        bayar_map = {}
        cur.execute("""
            SELECT kunjungan_id, COUNT(*), COALESCE(SUM(total_dibayar), 0)
            FROM pembayaran_kunjungan_trx
            WHERE kunjungan_id = ANY(%s)
            GROUP BY kunjungan_id
        """, (kunjungan_ids,))
        for kid, cnt, total in cur.fetchall():
            bayar_map[kid] = {
                "exists": cnt > 0,
                "total_dibayar": float(total or 0),
            }

        # 5. Susun response per kunjungan
        riwayat = []
        for k in k_rows:
            kid = k[0]
            riwayat.append({
                "kunjungan_id": kid,
                "nomor_kunjungan": k[1] or "-",
                "tanggal_kunjungan": _fmt_dt(k[2]),
                "instalasi_id": k[3],
                "instalasi_nama": k[4],
                "ruangan_nama": k[5],
                "nama_dokter": k[6],
                "cara_bayar_nama": k[7],
                "status_kunjungan": k[8],
                "triase": triase_map.get(kid),
                "asesmen_awal": asesmen_map.get(kid),
                "soap": soap_map.get(kid, []),
                "diagnosis": diag_map.get(kid, []),
                "lab": lab_map.get(kid, []),
                "radiologi": rad_map.get(kid, []),
                "tindakan": tindakan_map.get(kid, []),
                "terapi": resep_map.get(kid, []),
                "bmhp": bmhp_map.get(kid, []),
                "transfer": transfer_map.get(kid, []),
                "inform_consent": ic_map.get(kid, {"exists": False}),
                "surat_kontrol": sk_map.get(kid, {"exists": False}),
                "resume_medis": resume_map.get(kid, {"exists": False}),
                "spri": spri_map.get(kid, {"exists": False}),
                "surat_kematian": kematian_map.get(kid, {"exists": False}),
                "pa_orders": pa_map.get(kid, []),
                "rujukan_balik": rb_map.get(kid, {"exists": False}),
                "indikasi_icu": icu_map.get(kid, {"exists": False}),
                "ews": ews_map.get(kid, {"exists": False}),
                "surat_kronologi": sk_kron_map.get(kid, {"exists": False}),
                "pemberian_obat": po_map.get(kid, {"exists": False}),
                "pembayaran": bayar_map.get(kid, {"exists": False, "total_dibayar": 0}),
            })

        return jsonify({
            "success": True,
            "pasien": pasien,
            "alergi": alergi_set,
            "riwayat": riwayat,
        })

    except Exception as e:
        print("[ERROR GET RIWAYAT PASIEN]", e)
        return jsonify({"success": False, "message": "Gagal memuat riwayat pasien"}), 500
    finally:
        cur.close()
        conn.close()
