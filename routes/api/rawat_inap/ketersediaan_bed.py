from datetime import datetime
from flask import Blueprint, jsonify, request, session
from extensions.db import get_db

ketersediaan_bed_bp = Blueprint("ketersediaan_bed", __name__)

_ALLOWED_STATUS = {
    "TERSEDIA",
    "TERISI",
    "CLEANING",
    "RESERVED",
    "RUSAK",
    "MAINTENANCE",
}


def _classify_status(raw_status):
    st = (raw_status or "TERSEDIA").strip().upper()
    if st in ("TERSEDIA", "KOSONG"):
        return "TERSEDIA"
    if st == "TERISI":
        return "TERISI"
    if st in ("CLEANING", "PEMBERSIHAN", "RESERVED", "BOOKING"):
        return "CLEANING_RESERVED"
    if st in ("RUSAK", "MAINTENANCE", "PERBAIKAN"):
        return "RUSAK"
    return "TERSEDIA"


def _get_profil_rs(cur):
    cur.execute("""
        SELECT nama_rs, alamat, no_telp, COALESCE(NULLIF(logo_icon, ''), logo_full, '')
        FROM profil_rs
        ORDER BY profil_rs_id ASC
        LIMIT 1
    """)
    r = cur.fetchone()
    if not r:
        return {
            "nama_rs": "DSmartHealth Hospital",
            "alamat": "",
            "telepon": "",
            "logo_url": "",
        }
    logo = r[3] or ""
    if logo and not logo.startswith("/") and not logo.startswith("http"):
        logo = f"/static/{logo}"
    return {
        "nama_rs": r[0] or "DSmartHealth Hospital",
        "alamat": r[1] or "",
        "telepon": r[2] or "",
        "logo_url": logo,
    }


def _build_bed_availability(include_patient_details=False):
    conn = get_db()
    cur = conn.cursor()
    try:
        profil = _get_profil_rs(cur)

        cur.execute("""
            SELECT
                r.ruangan_id,
                r.ruangan_nama,
                COALESCE(kp.kelas_pelayanan_nama, 'Reguler') AS kelas_nama,
                km.kamar_id,
                km.kamar_kode,
                b.bed_id,
                b.no_bed,
                COALESCE(b.status_bed, 'TERSEDIA') AS status_bed
            FROM ruangan_mst r
            LEFT JOIN kelas_pelayanan_mst kp ON kp.kelas_pelayanan_id = r.kelas_pelayanan_id
            LEFT JOIN kamar_mst km ON km.ruangan_id = r.ruangan_id AND COALESCE(km.status, TRUE) = TRUE
            LEFT JOIN bed_mst b ON b.kamar_id = km.kamar_id AND COALESCE(b.is_active, TRUE) = TRUE
            WHERE r.instalasi_id = 5
              AND COALESCE(r.status, TRUE) = TRUE
            ORDER BY r.ruangan_nama ASC, km.kamar_kode ASC NULLS LAST, b.no_bed ASC NULLS LAST
        """)
        rows = cur.fetchall()

        # Jika tampilan internal, ambil data pasien aktif per bed_id
        occupants = {}
        if include_patient_details:
            cur.execute("""
                SELECT DISTINCT ON (kk.bed_id)
                    kk.bed_id,
                    kk.kunjungan_id,
                    kk.kunjungan_inap_id,
                    k.nomor_kunjungan,
                    p.no_rm,
                    p.nama_lengkap,
                    COALESCE(k.umur, '-') AS umur,
                    TRIM(COALESCE(d.gelar_depan || ' ', '') || COALESCE(d.nama_dokter, '-') || COALESCE(' ' || d.gelar_belakang, '')) AS nama_dokter,
                    COALESCE(pj.penjamin_nama, cb.cara_bayar_nama, '-') AS penjamin,
                    TO_CHAR(kk.tanggal_masuk, 'YYYY-MM-DD HH24:MI') AS tgl_masuk
                FROM kunjungan_inap_kamar_trx kk
                JOIN kunjungan_inap_trx kit ON kit.kunjungan_inap_id = kk.kunjungan_inap_id
                JOIN kunjungan_trx k ON k.kunjungan_id = kk.kunjungan_id
                JOIN pasien_mst p ON p.pasien_id = kk.pasien_id
                LEFT JOIN dokter_mst d ON d.dokter_id = kit.dpjp1_id
                LEFT JOIN penjamin_mst pj ON pj.penjamin_id = k.penjamin_id
                LEFT JOIN cara_bayar_mst cb ON cb.cara_bayar_id = k.cara_bayar_id
                WHERE kk.tanggal_keluar IS NULL
                  AND k.batal_periksa_id IS NULL
                  AND kk.bed_id IS NOT NULL
                ORDER BY kk.bed_id, kk.tanggal_masuk DESC, kk.kunjungan_kamar_id DESC
            """)
            for occ in cur.fetchall():
                occupants[occ[0]] = {
                    "kunjungan_id": occ[1],
                    "kunjungan_inap_id": occ[2],
                    "nomor_kunjungan": occ[3] or "-",
                    "no_rm": occ[4] or "-",
                    "nama_lengkap": occ[5] or "-",
                    "umur": occ[6] or "-",
                    "dokter": occ[7] or "-",
                    "penjamin": occ[8] or "-",
                    "tanggal_masuk": occ[9] or "-",
                }

        rooms_map = {}
        class_map = {}
        summary = {
            "total": 0,
            "tersedia": 0,
            "terisi": 0,
            "cleaning_reserved": 0,
            "dibersihkan": 0,
            "rusak": 0,
        }

        for r_id, r_nama, kelas_nama, km_id, km_kode, bed_id, no_bed, raw_st in rows:
            if r_id not in rooms_map:
                rooms_map[r_id] = {
                    "ruangan_id": r_id,
                    "ruangan_nama": r_nama,
                    "kelas_nama": kelas_nama,
                    "total": 0,
                    "tersedia": 0,
                    "terisi": 0,
                    "cleaning_reserved": 0,
                    "rusak": 0,
                    "kamars_map": {},
                }
            rm = rooms_map[r_id]
            if km_id and km_id not in rm["kamars_map"]:
                rm["kamars_map"][km_id] = {
                    "kamar_id": km_id,
                    "kamar_kode": km_kode or "-",
                    "beds": [],
                }

            if bed_id:
                bucket = _classify_status(raw_st)
                st_norm = (raw_st or "TERSEDIA").strip().upper()

                summary["total"] += 1
                rm["total"] += 1
                if kelas_nama not in class_map:
                    class_map[kelas_nama] = {"kelas_nama": kelas_nama, "tersedia": 0, "total": 0}
                class_map[kelas_nama]["total"] += 1

                if bucket == "TERSEDIA":
                    summary["tersedia"] += 1
                    rm["tersedia"] += 1
                    class_map[kelas_nama]["tersedia"] += 1
                elif bucket == "TERISI":
                    summary["terisi"] += 1
                    rm["terisi"] += 1
                elif bucket == "CLEANING_RESERVED":
                    summary["cleaning_reserved"] += 1
                    summary["dibersihkan"] += 1
                    rm["cleaning_reserved"] += 1
                else:
                    summary["rusak"] += 1
                    rm["rusak"] += 1

                bed_obj = {
                    "bed_id": bed_id,
                    "no_bed": no_bed or "-",
                    "status_bed": st_norm,
                    "bucket": bucket,
                }
                if include_patient_details:
                    bed_obj["pasien"] = occupants.get(bed_id)
                rm["kamars_map"][km_id]["beds"].append(bed_obj)

        rooms = []
        for rm in rooms_map.values():
            total = rm["total"]
            okupansi = round((rm["terisi"] / total) * 100) if total > 0 else 0
            rooms.append({
                "ruangan_id": rm["ruangan_id"],
                "ruangan_nama": rm["ruangan_nama"],
                "kelas_nama": rm["kelas_nama"],
                "total": total,
                "tersedia": rm["tersedia"],
                "terisi": rm["terisi"],
                "cleaning_reserved": rm["cleaning_reserved"],
                "rusak": rm["rusak"],
                "okupansi_persen": okupansi,
                "kamars": list(rm["kamars_map"].values()),
            })

        tot = summary["total"] or 0
        summary["okupansi_persen"] = round((summary["terisi"] / tot) * 100, 1) if tot > 0 else 0
        summary["pct_tersedia"] = round((summary["tersedia"] / tot) * 100, 1) if tot > 0 else 0
        summary["pct_terisi"] = round((summary["terisi"] / tot) * 100, 1) if tot > 0 else 0
        summary["pct_dibersihkan"] = round((summary["dibersihkan"] / tot) * 100, 1) if tot > 0 else 0
        summary["pct_rusak"] = round((summary["rusak"] / tot) * 100, 1) if tot > 0 else 0

        by_class = [
            {
                "kelas_nama": c["kelas_nama"],
                "tersedia": c["tersedia"],
                "total": c["total"],
                "persen": round((c["tersedia"] / c["total"]) * 100, 1) if c["total"] > 0 else 0,
            }
            for c in class_map.values()
        ]

        return {
            "success": True,
            "updated_at": datetime.now().strftime("%H:%M:%S"),
            "profil": profil,
            "summary": summary,
            "by_class": by_class,
            "rooms": rooms,
        }
    finally:
        cur.close()
        conn.close()


@ketersediaan_bed_bp.route("/api/rawat_inap/ketersediaan-bed", methods=["GET"])
def get_ketersediaan_bed_internal():
    if "users_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401
    return jsonify(_build_bed_availability(include_patient_details=True))


@ketersediaan_bed_bp.route("/api/public/display-bed", methods=["GET"])
def get_display_bed_public():
    # Publik (TV ruang tunggu): dilarang mengembalikan data sensitif pasien
    return jsonify(_build_bed_availability(include_patient_details=False))


@ketersediaan_bed_bp.route("/api/rawat_inap/ketersediaan-bed/status", methods=["POST"])
def update_status_bed_internal():
    if "users_id" not in session and "role_id" not in session:
        return jsonify({"success": False, "message": "Unauthorized"}), 401

    data = request.get_json(silent=True) or {}
    bed_id = data.get("bed_id")
    new_status = (data.get("status_bed") or "").strip().upper()
    if not bed_id or new_status not in _ALLOWED_STATUS:
        return jsonify({"success": False, "message": "bed_id atau status_bed tidak valid"}), 400

    conn = get_db()
    cur = conn.cursor()
    try:
        if new_status != "TERISI":
            cur.execute("""
                SELECT 1
                FROM kunjungan_inap_kamar_trx kk
                JOIN kunjungan_trx k ON k.kunjungan_id = kk.kunjungan_id
                WHERE kk.bed_id = %s
                  AND kk.tanggal_keluar IS NULL
                  AND k.batal_periksa_id IS NULL
                LIMIT 1
            """, (bed_id,))
            if cur.fetchone():
                return jsonify({
                    "success": False,
                    "message": "Bed masih ditempati pasien aktif. Gunakan Mutasi/Pulang/Batal Rawat Inap terlebih dahulu."
                }), 400

        cur.execute("""
            UPDATE bed_mst
            SET status_bed = %s,
                updated_at = NOW()
            WHERE bed_id = %s
            RETURNING bed_id, status_bed
        """, (new_status, bed_id))
        updated = cur.fetchone()
        if not updated:
            return jsonify({"success": False, "message": "Bed tidak ditemukan"}), 404
        conn.commit()
        return jsonify({"success": True, "bed_id": updated[0], "status_bed": updated[1]})
    except Exception as e:
        conn.rollback()
        return jsonify({"success": False, "message": str(e)}), 500
    finally:
        cur.close()
        conn.close()
