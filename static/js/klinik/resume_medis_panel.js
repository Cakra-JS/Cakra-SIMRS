/* ================================================================
   RESUME MEDIS RAWAT DARURAT (STANDAR RAWAT JALAN)
   ================================================================ */
let _resumeKunjunganId = null;
let _resumePasienId = null;
let _resumeId = null;
let _resumeTtdMaster = null;
let _resumeDokterNama = "-";
let _ttdHasDrawn = false;
let _ttdUseMaster = false;
let _ttdCanvasInitialized = false;

function safeResumeHtml(str) {
    if (!str) return "-";
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/&lt;br\s*\/?&gt;/gi, "<br>")
        .replace(/\n/g, "<br>");
}

function caraKeluarLabel(v) {
    const map = { 1: "Diijinkan Pulang", 2: "Melarikan Diri", 3: "Pindah Rumah Sakit", 4: "Pulang Atas Permintaan Sendiri", 5: "Dirujuk Ke..." };
    return v ? (map[+v] || v) : "-";
}

function keadaanKeluarLabel(v) {
    const map = { 1: "Sembuh", 2: "Membaik", 3: "Belum Sembuh", 4: "Meninggal < 48 Jam" };
    return v ? (map[+v] || v) : "-";
}

function updateResumeBadge(exists) {
    const badge = document.getElementById("badgeResume");
    if (!badge) return;
    badge.classList.remove("hidden", "tab-badge-ok", "tab-badge-empty");
    if (exists) {
        badge.textContent = "Sudah Dibuat";
        badge.classList.add("tab-badge-ok");
    } else {
        badge.textContent = "Belum Diisi";
        badge.classList.add("tab-badge-empty");
    }
}

async function loadResumeMedisTab(kunjungan_id, pasien_id) {
    _resumeKunjunganId = kunjungan_id;
    _resumePasienId = pasien_id;
    _resumeId = null;

    document.getElementById("resumeKunjunganCard")?.classList.add("hidden");
    const emptyEl = document.getElementById("resumeEmpty");
    if (emptyEl) emptyEl.style.display = "block";
    document.getElementById("resumeRiwayatSection")?.classList.add("hidden");
    document.getElementById("btnCetakResume")?.classList.add("hidden");
    const btnBuat = document.getElementById("btnBuatResume");
    if (btnBuat) btnBuat.textContent = "+ Buat Resume";

    try {
        const [statusRes, riwayatRes] = await Promise.all([
            fetch(`/api/rekam_medis/resume/status/${kunjungan_id}`).then(r => r.json()),
            fetch(`/api/rekam_medis/resume/riwayat/${pasien_id}?exclude_kunjungan=${kunjungan_id}`).then(r => r.json())
        ]);

        updateResumeBadge(statusRes.exists);

        if (statusRes.exists) {
            _resumeId = statusRes.resume_id;
            const detail = await fetch(`/api/rekam_medis/resume/${kunjungan_id}`).then(r => r.json());
            if (detail.exists) renderResumeCard(detail.header, detail.diagnosa || []);
            if (btnBuat) btnBuat.textContent = "✏ Edit Resume";
            document.getElementById("btnCetakResume")?.classList.remove("hidden");
        }

        if (Array.isArray(riwayatRes) && riwayatRes.length > 0) {
            renderRiwayatResume(riwayatRes);
        }
    } catch (err) {
        console.error("loadResumeMedisTab error:", err);
    }
}

function renderResumeCard(h, diagnosa) {
    _resumeTtdMaster = h.ttd_path || h.dokter_ttd_master || null;
    _resumeDokterNama = h.dokter_nama || "-";
    document.getElementById("rcPoli").textContent = h.poli_nama || "-";
    document.getElementById("rcDokter").textContent = _resumeDokterNama;
    document.getElementById("rcTanggal").textContent = h.tanggal_resume ? h.tanggal_resume.substring(0, 10) : "-";
    document.getElementById("rcCaraBayar").textContent = h.cara_bayar_nama || "-";

    const setHtml = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.innerHTML = safeResumeHtml(val);
    };

    setHtml("rcAnamnesis", h.anamnesis);
    setHtml("rcAlergi", h.riwayat_alergi);
    setHtml("rcFisik", h.pemeriksaan_fisik);
    setHtml("rcDiagnosaSekunder", h.diagnosa_sekunder);
    setHtml("rcOperasi", h.nama_operasi);
    setHtml("rcLab", h.laboratorium);
    setHtml("rcRadio", h.radiologi);
    setHtml("rcPenunjangLain", h.penunjang_lain || "");
    setHtml("rcTerapi", h.terapi);
    setHtml("rcTindakLanjut", h.tindak_lanjut);

    const diagEl = document.getElementById("rcDiagnosaUtama");
    if (diagEl) {
        const utama = diagnosa.find(d => !d.jenis || d.jenis === "utama");
        if (h.icd10_utama) {
            const nama = utama ? utama.nama_diagnosa : "";
            diagEl.textContent = `${nama}${h.icd10_utama ? " (" + h.icd10_utama + ")" : ""}`.trim();
        } else {
            diagEl.textContent = utama ? `${utama.nama_diagnosa} (${utama.kode_icd10 || ""})`.trim() : "-";
        }
    }

    document.getElementById("rcCaraKeluar").textContent = caraKeluarLabel(h.cara_keluar);
    document.getElementById("rcKeadaanKeluar").textContent = keadaanKeluarLabel(h.keadaan_keluar);
    document.getElementById("rcDirujuk").textContent = h.dirujuk_ke || "-";

    renderResumeVerifBar(h);
    document.getElementById("resumeKunjunganCard")?.classList.remove("hidden");
    const emptyEl = document.getElementById("resumeEmpty");
    if (emptyEl) emptyEl.style.display = "none";
}

function renderResumeVerifBar(h) {
    const verifBar = document.getElementById("resumeVerifBar");
    const verifEmpty = document.getElementById("resumeVerifEmpty");
    const ttdImg = document.getElementById("resumeVerifTtdImg");
    if (h.verifikasi_dokter) {
        verifBar?.classList.remove("hidden");
        verifEmpty?.classList.add("hidden");
        document.getElementById("resumeVerifNama").textContent = h.verifikasi_dokter_nama || "-";
        document.getElementById("resumeVerifAt").textContent = h.verifikasi_dokter_at ? h.verifikasi_dokter_at.substring(0, 16) : "-";
        if (ttdImg && h.ttd_path) {
            ttdImg.src = h.ttd_path + "?t=" + Date.now();
            ttdImg.classList.remove("hidden");
        } else if (ttdImg) {
            ttdImg.classList.add("hidden");
        }
    } else {
        verifBar?.classList.add("hidden");
        verifEmpty?.classList.remove("hidden");
        ttdImg?.classList.add("hidden");
    }
}

function toggleRiwayatItem(toggleEl) {
    const body = toggleEl.nextElementSibling;
    const arrow = toggleEl.querySelector(".riwayat-toggle-arrow");
    body.classList.toggle("open");
    arrow.textContent = body.classList.contains("open") ? "▲" : "▼";
}
window.toggleRiwayatItem = toggleRiwayatItem;

function renderRiwayatResume(list) {
    const container = document.getElementById("resumeRiwayatList");
    if (!container) return;
    container.innerHTML = list.map((r) => `
        <div class="riwayat-item">
            <div class="riwayat-toggle" onclick="toggleRiwayatItem(this)">
                <div class="riwayat-toggle-left">
                    <span class="riwayat-toggle-poli">${r.poli_nama || "-"}</span>
                    <span class="riwayat-toggle-date">📅 ${r.tanggal_resume ? r.tanggal_resume.substring(0, 10) : "-"}</span>
                    ${r.verifikasi_dokter ? '<span class="tab-badge tab-badge-ok">✔ Terverifikasi</span>' : ""}
                </div>
                <span class="riwayat-toggle-arrow">▼</span>
            </div>
            <div class="riwayat-body">
                <div class="riwayat-body-grid">
                    <div class="riwayat-field"><label>Dokter</label><div>${r.dokter_nama || "-"}</div></div>
                    <div class="riwayat-field"><label>Cara Bayar</label><div>${r.cara_bayar_nama || "-"}</div></div>
                    <div class="riwayat-field"><label>Anamnesis</label><div>${safeResumeHtml(r.anamnesis)}</div></div>
                    <div class="riwayat-field"><label>Pemeriksaan Fisik</label><div>${safeResumeHtml(r.pemeriksaan_fisik)}</div></div>
                    <div class="riwayat-field"><label>Terapi</label><div>${safeResumeHtml(r.terapi)}</div></div>
                    <div class="riwayat-field"><label>Tindak Lanjut</label><div>${safeResumeHtml(r.tindak_lanjut)}</div></div>
                </div>
            </div>
        </div>
    `).join("");
    document.getElementById("resumeRiwayatSection")?.classList.remove("hidden");
}

function fillResumeModal(d) {
    const set = (id, val) => { const el = document.getElementById(id); if (el) el.value = val || ""; };
    set("mrf_tanggal", d.tanggal_resume || "");
    set("mrf_cara_bayar", d.cara_bayar_nama || "");
    set("mrf_dokter_nama", d.dokter_nama || "");
    set("mrf_poli", d.poli_nama || "");
    set("mrf_anamnesis", d.anamnesis || "");
    set("mrf_alergi", d.riwayat_alergi || "");
    set("mrf_fisik", d.pemeriksaan_fisik || "");
    set("mrf_diagnosa_utama", d.diagnosa_utama || d.anamnesis_diagnosa || "");
    set("mrf_icd10_utama", d.icd10_utama || "");
    set("mrf_diagnosa_sekunder", d.diagnosa_sekunder || "");
    set("mrf_operasi", d.nama_operasi || "");
    set("mrf_laboratorium", d.laboratorium || "");
    set("mrf_radiologi", d.radiologi || "");
    set("mrf_penunjang_lain", d.penunjang_lain || "");
    set("mrf_terapi", d.terapi || "");
    set("mrf_tindak_lanjut", d.tindak_lanjut || "");
    if (d.cara_keluar) document.getElementById("mrf_cara_keluar").value = d.cara_keluar;
    if (d.keadaan_keluar) document.getElementById("mrf_keadaan_keluar").value = d.keadaan_keluar;
    set("mrf_dirujuk", d.dirujuk_ke || "");
}

function openResumeModal(prefill) {
    if (prefill) {
        fillResumeModal({
            tanggal_resume: prefill.tanggal_resume || formatDateSOAP(),
            cara_bayar_nama: prefill.cara_bayar_nama || document.getElementById("panelPasienCaraBayar")?.textContent || "",
            dokter_nama: prefill.dokter_nama || document.getElementById("panelPasienDokter")?.textContent || "",
            poli_nama: prefill.poli_nama || document.getElementById("panelPasienRuangan")?.textContent || "",
            ...prefill,
        });
    } else if (!_resumeId) {
        fillResumeModal({
            tanggal_resume: formatDateSOAP(),
            cara_bayar_nama: document.getElementById("panelPasienCaraBayar")?.textContent || "",
            dokter_nama: document.getElementById("panelPasienDokter")?.textContent || "",
            poli_nama: document.getElementById("panelPasienRuangan")?.textContent || "",
        });
    }
    document.getElementById("modalResumeMedis")?.classList.remove("hidden");
    const titleEl = document.getElementById("modalResumeTitle");
    if (titleEl) titleEl.textContent = _resumeId ? "Edit Resume Medis" : "Buat Resume Medis";
}

function closeResumeModal() {
    document.getElementById("modalResumeMedis")?.classList.add("hidden");
}

async function tarikDataSOAP() {
    if (!_resumeKunjunganId) {
        Swal.fire("Pilih Pasien", "Silakan pilih pasien terlebih dahulu.", "warning");
        return;
    }
    try {
        const res = await fetch(`/api/rekam_medis/resume/tarik-soap/${_resumeKunjunganId}`);
        const data = await res.json();
        if (!res.ok || data.error) {
            Swal.fire("Gagal", "Gagal tarik data: " + (data.error || `HTTP ${res.status}`), "error");
            return;
        }
        openResumeModal(data);
    } catch (err) {
        Swal.fire("Error", "Error tarik data SOAP: " + err.message, "error");
    }
}

async function fillModalFromExisting() {
    if (!_resumeKunjunganId) return;
    const detail = await fetch(`/api/rekam_medis/resume/${_resumeKunjunganId}`).then(r => r.json());
    if (!detail.exists) return;
    const h = detail.header;
    fillResumeModal({
        tanggal_resume: h.tanggal_resume ? h.tanggal_resume.substring(0, 16) : "",
        cara_bayar_nama: h.cara_bayar_nama,
        dokter_nama: h.dokter_nama,
        poli_nama: h.poli_nama,
        anamnesis: h.anamnesis,
        riwayat_alergi: h.riwayat_alergi,
        pemeriksaan_fisik: h.pemeriksaan_fisik,
        diagnosa_utama: (detail.diagnosa || []).find(d => !d.jenis || d.jenis === "utama")?.nama_diagnosa || "",
        icd10_utama: h.icd10_utama,
        diagnosa_sekunder: h.diagnosa_sekunder,
        nama_operasi: h.nama_operasi,
        laboratorium: h.laboratorium,
        radiologi: h.radiologi,
        penunjang_lain: h.penunjang_lain,
        terapi: h.terapi,
        tindak_lanjut: h.tindak_lanjut,
        cara_keluar: h.cara_keluar,
        keadaan_keluar: h.keadaan_keluar,
        dirujuk_ke: h.dirujuk_ke,
    });
}

async function simpanResume() {
    if (!_resumeKunjunganId || !_resumePasienId) return;
    const val = id => document.getElementById(id)?.value;

    const payload = {
        kunjungan_id: _resumeKunjunganId,
        pasien_id: _resumePasienId,
        tanggal_resume: val("mrf_tanggal"),
        cara_bayar_nama: val("mrf_cara_bayar"),
        dokter_nama: val("mrf_dokter_nama"),
        poli_nama: val("mrf_poli"),
        anamnesis: val("mrf_anamnesis"),
        riwayat_alergi: val("mrf_alergi"),
        pemeriksaan_fisik: val("mrf_fisik"),
        icd10_utama: val("mrf_icd10_utama"),
        diagnosa_sekunder: val("mrf_diagnosa_sekunder"),
        nama_operasi: val("mrf_operasi"),
        laboratorium: val("mrf_laboratorium"),
        radiologi: val("mrf_radiologi"),
        penunjang_lain: val("mrf_penunjang_lain"),
        terapi: val("mrf_terapi"),
        tindak_lanjut: val("mrf_tindak_lanjut"),
        cara_keluar: val("mrf_cara_keluar") || null,
        keadaan_keluar: val("mrf_keadaan_keluar") || null,
        dirujuk_ke: val("mrf_dirujuk"),
        status: "final",
        diagnosa: [{
            jenis: "utama",
            nama_diagnosa: val("mrf_diagnosa_utama"),
            kode_icd10: val("mrf_icd10_utama"),
        }].filter(d => d.nama_diagnosa),
    };

    const btn = document.getElementById("btnSimpanResume");
    btn.disabled = true;
    btn.textContent = "Menyimpan...";

    try {
        const res = await fetch("/api/rekam_medis/resume/upsert", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        });
        const result = await res.json();
        if (result.success) {
            _resumeId = result.resume_id;
            closeResumeModal();
            await loadResumeMedisTab(_resumeKunjunganId, _resumePasienId);
            Swal.fire({ icon: "success", title: "Tersimpan", text: "Resume Medis berhasil disimpan.", timer: 1400, showConfirmButton: false });
        } else {
            Swal.fire("Gagal", result.error || "Gagal simpan resume", "error");
        }
    } catch (err) {
        Swal.fire("Error", err.message, "error");
    } finally {
        btn.disabled = false;
        btn.textContent = "💾 Simpan Resume";
    }
}

function initTtdCanvas() {
    const canvas = document.getElementById("ttdResumeCanvas");
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width || 480;
    canvas.height = rect.height || 190;
    const ctx = canvas.getContext("2d");
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (_ttdCanvasInitialized) return;
    _ttdCanvasInitialized = true;

    let drawing = false;
    const getPos = (e) => {
        const r = canvas.getBoundingClientRect();
        const cx = e.touches ? e.touches[0].clientX : e.clientX;
        const cy = e.touches ? e.touches[0].clientY : e.clientY;
        return { x: (cx - r.left) * (canvas.width / r.width), y: (cy - r.top) * (canvas.height / r.height) };
    };
    const startDraw = (e) => {
        e.preventDefault();
        drawing = true;
        _ttdHasDrawn = true;
        const p = getPos(e);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
    };
    const moveDraw = (e) => {
        if (!drawing) return;
        e.preventDefault();
        const p = getPos(e);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
    };
    const endDraw = () => { drawing = false; };
    canvas.addEventListener("mousedown", startDraw);
    canvas.addEventListener("mousemove", moveDraw);
    window.addEventListener("mouseup", endDraw);
    canvas.addEventListener("touchstart", startDraw, { passive: false });
    canvas.addEventListener("touchmove", moveDraw, { passive: false });
    canvas.addEventListener("touchend", endDraw);
}

function clearTtdCanvas() {
    const canvas = document.getElementById("ttdResumeCanvas");
    if (!canvas) return;
    canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
    _ttdHasDrawn = false;
}

function showTtdMasterMode() {
    _ttdUseMaster = true;
    document.getElementById("ttdMasterPreviewWrap")?.classList.remove("hidden");
    document.getElementById("ttdCanvasWrap")?.classList.add("hidden");
}

function showTtdCanvasMode() {
    _ttdUseMaster = false;
    document.getElementById("ttdMasterPreviewWrap")?.classList.add("hidden");
    document.getElementById("ttdCanvasWrap")?.classList.remove("hidden");
    document.getElementById("btnTtdPakaiMaster")?.classList.toggle("hidden", !_resumeTtdMaster);
    requestAnimationFrame(() => {
        initTtdCanvas();
        clearTtdCanvas();
    });
}

function openTtdResumeModal() {
    if (!_resumeId) return;
    document.getElementById("ttdModalDokterNama").textContent = _resumeDokterNama || "-";
    document.getElementById("modalTtdResume")?.classList.remove("hidden");
    if (_resumeTtdMaster) {
        document.getElementById("ttdMasterPreviewImg").src = _resumeTtdMaster + "?t=" + Date.now();
        showTtdMasterMode();
    } else {
        showTtdCanvasMode();
    }
}

function closeTtdResumeModal() {
    document.getElementById("modalTtdResume")?.classList.add("hidden");
}

async function submitTtdVerifikasi() {
    if (!_resumeId) return;
    const payload = { action: "sign" };
    if (_ttdUseMaster && _resumeTtdMaster) {
        payload.use_master = true;
    } else {
        if (!_ttdHasDrawn) {
            Swal.fire("TTD Wajib", "Silakan bubuhkan tanda tangan digital DPJP terlebih dahulu.", "warning");
            return;
        }
        payload.ttd_base64 = document.getElementById("ttdResumeCanvas").toDataURL("image/png");
    }

    const btn = document.getElementById("btnTtdSubmit");
    btn.disabled = true;
    btn.textContent = "Memverifikasi...";
    try {
        const res = await fetch(`/api/rekam_medis/resume/verifikasi/${_resumeId}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        });
        const result = await res.json();
        if (result.success) {
            if (result.ttd_path) _resumeTtdMaster = result.ttd_path;
            closeTtdResumeModal();
            renderResumeVerifBar({
                verifikasi_dokter: result.verified,
                verifikasi_dokter_nama: result.nama,
                verifikasi_dokter_at: result.at,
                ttd_path: result.ttd_path,
            });
            updateResumeBadge(true);
        } else {
            Swal.fire("Gagal", result.error || "Gagal verifikasi", "error");
        }
    } catch (err) {
        Swal.fire("Error", err.message, "error");
    } finally {
        btn.disabled = false;
        btn.textContent = "✔ Verifikasi & Tandatangani";
    }
}

async function verifikasiResume(batalkan) {
    if (!_resumeId) return;
    if (!batalkan) {
        openTtdResumeModal();
        return;
    }
    try {
        const res = await fetch(`/api/rekam_medis/resume/verifikasi/${_resumeId}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "cancel" }),
        });
        const result = await res.json();
        if (result.success) {
            renderResumeVerifBar({
                verifikasi_dokter: result.verified,
                verifikasi_dokter_nama: result.nama,
                verifikasi_dokter_at: result.at,
                ttd_path: result.ttd_path,
            });
            updateResumeBadge(true);
        }
    } catch (err) {
        Swal.fire("Error", err.message, "error");
    }
}

document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll('.tab-btn[data-tab="tabResume"]').forEach(btn => {
        btn.addEventListener("click", () => {
            if (_resumeKunjunganId) loadResumeMedisTab(_resumeKunjunganId, _resumePasienId);
        });
    });
    document.getElementById("btnTarikSOAP")?.addEventListener("click", tarikDataSOAP);
    document.getElementById("btnCetakResume")?.addEventListener("click", () => {
        if (_resumeId) window.open(`/klinik/print/resume-medis/${_resumeId}`, "_blank");
    });
    document.getElementById("btnBuatResume")?.addEventListener("click", async () => {
        if (_resumeId) await fillModalFromExisting();
        openResumeModal();
    });
    document.getElementById("btnBatalResume")?.addEventListener("click", closeResumeModal);
    document.getElementById("btnTutupModalResume")?.addEventListener("click", closeResumeModal);
    document.getElementById("btnSimpanResume")?.addEventListener("click", simpanResume);
    document.getElementById("btnVerifResume")?.addEventListener("click", () => verifikasiResume(false));
    document.getElementById("btnBatalVerifResume")?.addEventListener("click", () => verifikasiResume(true));
    document.getElementById("btnTtdClose")?.addEventListener("click", closeTtdResumeModal);
    document.getElementById("btnTtdBatal")?.addEventListener("click", closeTtdResumeModal);
    document.getElementById("btnTtdClear")?.addEventListener("click", clearTtdCanvas);
    document.getElementById("btnTtdGambarUlang")?.addEventListener("click", showTtdCanvasMode);
    document.getElementById("btnTtdPakaiMaster")?.addEventListener("click", showTtdMasterMode);
    document.getElementById("btnTtdSubmit")?.addEventListener("click", submitTtdVerifikasi);
});


window.loadResumeMedisTab = loadResumeMedisTab;
