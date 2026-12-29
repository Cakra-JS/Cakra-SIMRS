const IC_INFO_KEYS = [
    ["info_diagnosa", "cek_diagnosa"],
    ["info_dasar_diagnosa", "cek_dasar_diagnosa"],
    ["info_tindakan", "cek_tindakan"],
    ["info_indikasi", "cek_indikasi"],
    ["info_tata_cara", "cek_tata_cara"],
    ["info_tujuan", "cek_tujuan"],
    ["info_risiko", "cek_risiko"],
    ["info_komplikasi", "cek_komplikasi"],
    ["info_prognosis", "cek_prognosis"],
    ["info_alternatif", "cek_alternatif"],
    ["info_lain_lain", "cek_lain_lain"],
];

const IC_PAD_MAP = {
    ttd_info_dokter: "icPadInfoDokter",
    ttd_info_pasien: "icPadInfoPasien",
    ttd_dokter: "icPadDokter",
    ttd_pasien_wali: "icPadPasienWali",
    ttd_saksi_1: "icPadSaksi1",
    ttd_saksi_2: "icPadSaksi2",
};

const _icPadState = {};
let _icCurrentPasien = null;

function initICSignaturePads() {
    Object.values(IC_PAD_MAP).forEach((canvasId) => {
        const canvas = document.getElementById(canvasId);
        if (!canvas || canvas.dataset.icInit) return;
        canvas.dataset.icInit = "1";

        const ctx = canvas.getContext("2d");
        ctx.lineWidth = 2;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.strokeStyle = "#182848";

        let drawing = false;
        _icPadState[canvasId] = false;

        const getPos = (e) => {
            const rect = canvas.getBoundingClientRect();
            const clientX = e.touches ? e.touches[0].clientX : e.clientX;
            const clientY = e.touches ? e.touches[0].clientY : e.clientY;
            return {
                x: (clientX - rect.left) * (canvas.width / rect.width),
                y: (clientY - rect.top) * (canvas.height / rect.height),
            };
        };

        const start = (e) => {
            drawing = true;
            _icPadState[canvasId] = true;
            const p = getPos(e);
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            if (e.cancelable) e.preventDefault();
        };

        const move = (e) => {
            if (!drawing) return;
            const p = getPos(e);
            ctx.lineTo(p.x, p.y);
            ctx.stroke();
            if (e.cancelable) e.preventDefault();
        };

        const end = () => {
            drawing = false;
        };

        canvas.addEventListener("mousedown", start);
        canvas.addEventListener("mousemove", move);
        window.addEventListener("mouseup", end);
        canvas.addEventListener("touchstart", start, { passive: false });
        canvas.addEventListener("touchmove", move, { passive: false });
        canvas.addEventListener("touchend", end);
    });
}

function clearICPad(canvasId) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    _icPadState[canvasId] = false;
}

function loadICPadImage(canvasId, dataUrl) {
    clearICPad(canvasId);
    if (!dataUrl) return;
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const img = new Image();
    img.onload = () => {
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        _icPadState[canvasId] = true;
    };
    img.src = dataUrl;
}

function getICPadDataUrl(canvasId) {
    if (!_icPadState[canvasId]) return "";
    const canvas = document.getElementById(canvasId);
    return canvas ? canvas.toDataURL("image/png") : "";
}

window.openInformConsentModal = async function (kunjunganId) {
    initICSignaturePads();
    const modal = document.getElementById("modalInformConsent");
    if (!modal) return;

    try {
        const res = await fetch(`/api/klinik/inform-consent/${kunjunganId}`);
        const json = await res.json();
        if (!json.success) {
            alert(json.message || "Gagal memuat data Inform Consent");
            return;
        }

        const p = json.pasien;
        const c = json.consent || {};
        _icCurrentPasien = p;

        document.getElementById("ic_kunjungan_id").value = p.kunjungan_id;
        document.getElementById("ic_pasien_id").value = p.pasien_id;
        document.getElementById("ic_no_rm").textContent = p.no_rm || "-";
        document.getElementById("ic_nama").textContent = p.nama_lengkap || "-";
        document.getElementById("ic_tgl_lahir").textContent = p.tanggal_lahir || "-";
        document.getElementById("ic_jk").textContent = p.jenis_kelamin || "-";
        document.getElementById("ic_alamat").textContent = p.alamat || "-";

        document.getElementById("ic_dpjp").value = c.dpjp || p.nama_dokter || "";
        document.getElementById("ic_pemberi_informasi").value = c.pemberi_informasi || p.nama_dokter || "";
        document.getElementById("ic_penerima_informasi").value = c.penerima_informasi || p.nama_lengkap || "";

        IC_INFO_KEYS.forEach(([infoKey, cekKey]) => {
            let defaultVal = "";
            if (!json.exists && infoKey === "info_diagnosa") defaultVal = p.default_diagnosa || "";
            if (!json.exists && infoKey === "info_tindakan") defaultVal = p.default_tindakan || "";
            document.getElementById(`ic_${infoKey}`).value = c[infoKey] ?? defaultVal;
            document.getElementById(`ic_${cekKey}`).checked = Boolean(c[cekKey]);
        });

        document.getElementById("ic_penyetuju_nama").value = c.penyetuju_nama || p.nama_lengkap || "";
        document.getElementById("ic_penyetuju_umur").value = c.penyetuju_umur || p.umur_tahun || "";
        document.getElementById("ic_penyetuju_jk").value = c.penyetuju_jk || p.jenis_kelamin_label || "Laki-laki";
        document.getElementById("ic_penyetuju_alamat").value = c.penyetuju_alamat || p.alamat || "";
        document.getElementById("ic_persetujuan_tindakan").value = c.persetujuan_tindakan || p.default_tindakan || "";
        document.getElementById("ic_terhadap_hubungan").value = c.terhadap_hubungan || "Saya Sendiri";
        document.getElementById("ic_pasien_tindakan_nama").value = c.pasien_tindakan_nama || p.nama_lengkap || "";
        document.getElementById("ic_pasien_tindakan_umur").value = c.pasien_tindakan_umur || p.umur_tahun || "";
        document.getElementById("ic_pasien_tindakan_jk").value = c.pasien_tindakan_jk || p.jenis_kelamin_label || "Laki-laki";
        document.getElementById("ic_pasien_tindakan_alamat").value = c.pasien_tindakan_alamat || p.alamat || "";

        const now = new Date();
        document.getElementById("ic_tanggal_persetujuan").value = c.tanggal_persetujuan || now.toISOString().slice(0, 10);
        document.getElementById("ic_pukul_persetujuan").value = c.pukul_persetujuan || now.toTimeString().slice(0, 5);

        document.getElementById("ic_nama_dokter_ttd").value = c.nama_dokter_ttd || p.nama_dokter || "";
        document.getElementById("ic_nama_pasien_wali_ttd").value = c.nama_pasien_wali_ttd || p.nama_lengkap || "";
        document.getElementById("ic_hub_kel_pasien_wali").value = c.hub_kel_pasien_wali || "Yang Bersangkutan";
        document.getElementById("ic_nama_saksi_1").value = c.nama_saksi_1 || "";
        document.getElementById("ic_hub_kel_saksi_1").value = c.hub_kel_saksi_1 || "";
        document.getElementById("ic_nama_saksi_2").value = c.nama_saksi_2 || "";
        document.getElementById("ic_perawat_saksi_2").value = c.perawat_saksi_2 || "";

        Object.entries(IC_PAD_MAP).forEach(([fieldKey, canvasId]) => {
            const fallbackMaster = (!json.exists && (fieldKey === "ttd_info_dokter" || fieldKey === "ttd_dokter"))
                ? (p.dokter_ttd_master || "")
                : "";
            loadICPadImage(canvasId, c[fieldKey] || fallbackMaster);
        });

        modal.classList.remove("hidden");
        document.body.classList.add("ic-no-scroll");
    } catch (err) {
        console.error("Error openInformConsentModal:", err);
        alert("Terjadi kesalahan saat memuat Inform Consent.");
    }
};

async function saveInformConsent() {
    const payload = {
        kunjungan_id: Number(document.getElementById("ic_kunjungan_id").value),
        pasien_id: Number(document.getElementById("ic_pasien_id").value),
        dpjp: document.getElementById("ic_dpjp").value.trim(),
        pemberi_informasi: document.getElementById("ic_pemberi_informasi").value.trim(),
        penerima_informasi: document.getElementById("ic_penerima_informasi").value.trim(),
        penyetuju_nama: document.getElementById("ic_penyetuju_nama").value.trim(),
        penyetuju_umur: document.getElementById("ic_penyetuju_umur").value.trim(),
        penyetuju_jk: document.getElementById("ic_penyetuju_jk").value,
        penyetuju_alamat: document.getElementById("ic_penyetuju_alamat").value.trim(),
        persetujuan_tindakan: document.getElementById("ic_persetujuan_tindakan").value.trim(),
        terhadap_hubungan: document.getElementById("ic_terhadap_hubungan").value.trim(),
        pasien_tindakan_nama: document.getElementById("ic_pasien_tindakan_nama").value.trim(),
        pasien_tindakan_umur: document.getElementById("ic_pasien_tindakan_umur").value.trim(),
        pasien_tindakan_jk: document.getElementById("ic_pasien_tindakan_jk").value,
        pasien_tindakan_alamat: document.getElementById("ic_pasien_tindakan_alamat").value.trim(),
        tanggal_persetujuan: document.getElementById("ic_tanggal_persetujuan").value,
        pukul_persetujuan: document.getElementById("ic_pukul_persetujuan").value,
        nama_dokter_ttd: document.getElementById("ic_nama_dokter_ttd").value.trim(),
        nama_pasien_wali_ttd: document.getElementById("ic_nama_pasien_wali_ttd").value.trim(),
        hub_kel_pasien_wali: document.getElementById("ic_hub_kel_pasien_wali").value.trim(),
        nama_saksi_1: document.getElementById("ic_nama_saksi_1").value.trim(),
        hub_kel_saksi_1: document.getElementById("ic_hub_kel_saksi_1").value.trim(),
        nama_saksi_2: document.getElementById("ic_nama_saksi_2").value.trim(),
        perawat_saksi_2: document.getElementById("ic_perawat_saksi_2").value.trim(),
    };

    IC_INFO_KEYS.forEach(([infoKey, cekKey]) => {
        payload[infoKey] = document.getElementById(`ic_${infoKey}`).value.trim();
        payload[cekKey] = document.getElementById(`ic_${cekKey}`).checked;
    });

    Object.entries(IC_PAD_MAP).forEach(([fieldKey, canvasId]) => {
        payload[fieldKey] = getICPadDataUrl(canvasId);
    });

    const btn = document.getElementById("btnSimpanIC");
    btn.disabled = true;
    btn.textContent = "Menyimpan...";

    try {
        const res = await fetch("/api/klinik/inform-consent/upsert", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        });
        const json = await res.json();
        if (!json.success) {
            alert(json.message || "Gagal menyimpan Inform Consent");
            return false;
        }
        if (typeof Swal !== "undefined") {
            Swal.fire({
                icon: "success",
                title: "Berhasil Disimpan",
                text: "Inform Consent (RM. 029) berhasil disimpan.",
                timer: 1800,
                showConfirmButton: false,
                didOpen: () => {
                    const c = document.querySelector(".swal2-container");
                    if (c) c.style.zIndex = "99999";
                }
            });
        } else {
            alert("Inform Consent berhasil disimpan!");
        }
        const tableBtn = document.querySelector(`.btn-inform-consent[data-kunjunganid="${payload.kunjungan_id}"]`);
        if (tableBtn) {
            tableBtn.classList.add("filled");
            tableBtn.title = "Inform Consent (Sudah Diisi)";
            tableBtn.textContent = "📄✓";
        }
        return true;
    } catch (err) {
        console.error("saveInformConsent error:", err);
        alert("Gagal menyimpan Inform Consent.");
        return false;
    } finally {
        btn.disabled = false;
        btn.textContent = "💾 Simpan Inform Consent";
    }
}

function closeInformConsentModal() {
    document.getElementById("modalInformConsent")?.classList.add("hidden");
    document.body.classList.remove("ic-no-scroll");
}

document.addEventListener("DOMContentLoaded", () => {
    document.addEventListener("click", (e) => {
        const icBtn = e.target.closest(".btn-inform-consent");
        if (icBtn) {
            const kid = icBtn.dataset.kunjunganid;
            if (kid) window.openInformConsentModal(kid);
            return;
        }
        const clearBtn = e.target.closest("[data-clear-pad]");
        if (clearBtn && Object.values(IC_PAD_MAP).includes(clearBtn.dataset.clearPad)) {
            clearICPad(clearBtn.dataset.clearPad);
        }
    });

    document.getElementById("btnCloseICModal")?.addEventListener("click", closeInformConsentModal);
    document.getElementById("btnBatalIC")?.addEventListener("click", closeInformConsentModal);
    document.getElementById("modalInformConsent")?.addEventListener("click", (e) => {
        if (e.target.id === "modalInformConsent") closeInformConsentModal();
    });

    document.getElementById("btnICSameAsPatient")?.addEventListener("click", () => {
        if (!_icCurrentPasien) return;
        document.getElementById("ic_penyetuju_nama").value = _icCurrentPasien.nama_lengkap || "";
        document.getElementById("ic_penyetuju_umur").value = _icCurrentPasien.umur_tahun || "";
        document.getElementById("ic_penyetuju_jk").value = _icCurrentPasien.jenis_kelamin_label || "Laki-laki";
        document.getElementById("ic_penyetuju_alamat").value = _icCurrentPasien.alamat || "";
        document.getElementById("ic_terhadap_hubungan").value = "Saya Sendiri";
        document.getElementById("ic_pasien_tindakan_nama").value = _icCurrentPasien.nama_lengkap || "";
        document.getElementById("ic_pasien_tindakan_umur").value = _icCurrentPasien.umur_tahun || "";
        document.getElementById("ic_pasien_tindakan_jk").value = _icCurrentPasien.jenis_kelamin_label || "Laki-laki";
        document.getElementById("ic_pasien_tindakan_alamat").value = _icCurrentPasien.alamat || "";
    });

    document.getElementById("btnSimpanIC")?.addEventListener("click", saveInformConsent);
    document.getElementById("btnPrintIC")?.addEventListener("click", async () => {
        const kid = document.getElementById("ic_kunjungan_id").value;
        if (!kid) return;
        const saved = await saveInformConsent();
        if (saved) window.open(`/klinik/print/inform-consent/${kid}`, "_blank");
    });
});
