let _icuTimer = null;
let _icuPadHasStroke = false;
let _icuPage = 1;
let _icuTotalPages = 1;

function escIcu(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

async function loadIndikasiIcuList() {
    const tbody = document.getElementById("tbodyIndikasiIcu");
    if (!tbody) return;
    const q = (document.getElementById("icuSearchInput")?.value || "").trim();
    const status = document.getElementById("icuStatusFilter")?.value || "";
    const startDate = document.getElementById("icuStartDate")?.value || "";
    const endDate = document.getElementById("icuEndDate")?.value || "";
    const perPage = Number(document.getElementById("icuPerPage")?.value || 20);
    tbody.innerHTML = `<tr><td colspan="9" class="icu-empty">Memuat daftar pasien IGD...</td></tr>`;

    try {
        const res = await fetch(
            `/api/rawat_darurat/indikasi-icu/list?q=${encodeURIComponent(q)}&status=${encodeURIComponent(status)}&start_date=${encodeURIComponent(startDate)}&end_date=${encodeURIComponent(endDate)}&page=${_icuPage}&per_page=${perPage}`
        );
        const json = await res.json();
        if (!json.success) {
            tbody.innerHTML = `<tr><td colspan="9" class="icu-empty">${escIcu(json.message || "Gagal memuat data")}</td></tr>`;
            return;
        }
        _icuPage = json.page || 1;
        _icuTotalPages = json.total_pages || 1;
        const total = json.total || 0;
        const startNo = total === 0 ? 0 : (_icuPage - 1) * perPage + 1;
        const endNo = Math.min(_icuPage * perPage, total);

        const infoEl = document.getElementById("icuListInfo");
        const pageEl = document.getElementById("icuPageInfo");
        const prevBtn = document.getElementById("btnIcuPrev");
        const nextBtn = document.getElementById("btnIcuNext");
        if (infoEl) infoEl.textContent = total ? `Menampilkan ${startNo}–${endNo} dari ${total} kunjungan` : "0 kunjungan ditemukan";
        if (pageEl) pageEl.textContent = `Halaman ${_icuPage} / ${_icuTotalPages}`;
        if (prevBtn) prevBtn.disabled = _icuPage <= 1;
        if (nextBtn) nextBtn.disabled = _icuPage >= _icuTotalPages;

        const rows = json.data || [];
        if (!rows.length) {
            tbody.innerHTML = `<tr><td colspan="9" class="icu-empty">Tidak ada kunjungan IGD pada rentang tanggal ini.</td></tr>`;
            return;
        }
        tbody.innerHTML = rows.map((row, idx) => {
            let badges = "";
            if (!row.exists) {
                badges = `<span class="icu-badge icu-badge-empty">Belum Diisi</span>`;
            } else {
                if (row.prioritas_1) badges += `<span class="icu-badge icu-badge-p1">Prioritas 1</span>`;
                if (row.prioritas_2) badges += `<span class="icu-badge icu-badge-p2">Prioritas 2</span>`;
                if (row.prioritas_3) badges += `<span class="icu-badge icu-badge-p3">Prioritas 3</span>`;
                if (row.pengecualian_dnr) badges += `<span class="icu-badge icu-badge-exc">DNR</span>`;
                if (row.pengecualian_vegetatif) badges += `<span class="icu-badge icu-badge-exc">Vegetatif</span>`;
                if (!badges) badges = `<span class="icu-badge icu-badge-p3">Sudah Diisi</span>`;
            }

            const cetakBtn = row.exists
                ? `<a href="/klinik/print/indikasi-icu/${row.kunjungan_id}" target="_blank" class="icu-btn-cetak">🖨️ RM. 048</a>`
                : "";

            return `
                <tr>
                    <td style="text-align:center;">${startNo + idx}</td>
                    <td><strong>${escIcu(row.nomor_kunjungan)}</strong></td>
                    <td>${escIcu(row.tanggal_kunjungan)}</td>
                    <td><code>${escIcu(row.no_rm)}</code></td>
                    <td><strong>${escIcu(row.nama_lengkap)}</strong></td>
                    <td>${escIcu(row.diagnosa_medis)}</td>
                    <td>${escIcu(row.nama_dokter)}</td>
                    <td>${badges}</td>
                    <td style="text-align:center; white-space:nowrap;">
                        <button type="button" class="icu-btn-action" onclick="openIndikasiIcuModal(${row.kunjungan_id})">
                            ${row.exists ? "✏️ Edit" : "📝 Isi Indikasi"}
                        </button>
                        ${cetakBtn}
                    </td>
                </tr>
            `;
        }).join("");
    } catch (err) {
        console.error("loadIndikasiIcuList error:", err);
        tbody.innerHTML = `<tr><td colspan="9" class="icu-empty">Terjadi kesalahan saat memuat data.</td></tr>`;
    }
}

function initIcuSignaturePad() {
    const canvas = document.getElementById("icuPadDokter");
    if (!canvas || canvas.dataset.icuInit) return;
    canvas.dataset.icuInit = "1";
    const ctx = canvas.getContext("2d");
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#182848";

    let drawing = false;
    const getPos = (e) => {
        const rect = canvas.getBoundingClientRect();
        const cx = e.touches ? e.touches[0].clientX : e.clientX;
        const cy = e.touches ? e.touches[0].clientY : e.clientY;
        return {
            x: (cx - rect.left) * (canvas.width / rect.width),
            y: (cy - rect.top) * (canvas.height / rect.height)
        };
    };
    const start = (e) => {
        drawing = true;
        _icuPadHasStroke = true;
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
    const end = () => { drawing = false; };
    canvas.addEventListener("mousedown", start);
    canvas.addEventListener("mousemove", move);
    window.addEventListener("mouseup", end);
    canvas.addEventListener("touchstart", start, { passive: false });
    canvas.addEventListener("touchmove", move, { passive: false });
    canvas.addEventListener("touchend", end);
}

function clearIcuPad() {
    const canvas = document.getElementById("icuPadDokter");
    if (!canvas) return;
    canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
    _icuPadHasStroke = false;
}

function loadIcuPadImage(dataUrl) {
    clearIcuPad();
    if (!dataUrl) return;
    const canvas = document.getElementById("icuPadDokter");
    if (!canvas) return;
    const img = new Image();
    img.onload = () => {
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        _icuPadHasStroke = true;
    };
    img.src = dataUrl;
}

window.openIndikasiIcuModal = async function(kunjunganId) {
    initIcuSignaturePad();
    const modal = document.getElementById("modalIndikasiICU");
    if (!modal || !kunjunganId) return;

    try {
        const res = await fetch(`/api/rawat_darurat/indikasi-icu/${kunjunganId}`);
        const json = await res.json();
        if (!json.success) {
            alert(json.message || "Gagal memuat form Indikasi Masuk ICU");
            return;
        }
        const p = json.pasien || {};
        const icu = json.icu || {};

        document.getElementById("icu_kunjungan_id").value = p.kunjungan_id || kunjunganId;
        document.getElementById("icu_pasien_id").value = p.pasien_id || "";
        document.getElementById("icu_no_rm").textContent = p.no_rm || "-";
        document.getElementById("icu_nama").textContent = p.nama_lengkap || "-";
        document.getElementById("icu_tgl_lahir").textContent = p.tanggal_lahir || "-";
        document.getElementById("icu_jk").textContent = p.jk_code || "-";
        document.getElementById("icu_ruang").textContent = p.ruangan_nama || "-";

        document.getElementById("icu_diagnosa_medis").value = icu.diagnosa_medis || "";
        document.getElementById("icu_dokter_pj").value = icu.dokter_pj || p.nama_dokter || "";
        document.getElementById("icu_prioritas_1").checked = Boolean(icu.prioritas_1);
        document.getElementById("icu_prioritas_2").checked = Boolean(icu.prioritas_2);
        document.getElementById("icu_prioritas_3").checked = Boolean(icu.prioritas_3);
        document.getElementById("icu_pengecualian_dnr").checked = Boolean(icu.pengecualian_dnr);
        document.getElementById("icu_pengecualian_vegetatif").checked = Boolean(icu.pengecualian_vegetatif);
        document.getElementById("icu_tanggal_periksa").value = icu.tanggal_periksa || "";
        document.getElementById("icu_pukul_periksa").value = icu.pukul_periksa || "";
        document.getElementById("icu_dokter_pemeriksa").value = icu.dokter_pemeriksa || p.nama_dokter || "";
        loadIcuPadImage(icu.ttd_dokter || "");

        modal.classList.remove("hidden");
    } catch (err) {
        console.error("openIndikasiIcuModal error:", err);
        alert("Terjadi kesalahan saat memuat Indikasi Masuk ICU.");
    }
};

function closeIndikasiIcuModal() {
    document.getElementById("modalIndikasiICU")?.classList.add("hidden");
}

async function saveIndikasiIcu() {
    const canvas = document.getElementById("icuPadDokter");
    const payload = {
        kunjungan_id: Number(document.getElementById("icu_kunjungan_id").value),
        pasien_id: Number(document.getElementById("icu_pasien_id").value) || null,
        diagnosa_medis: document.getElementById("icu_diagnosa_medis").value.trim(),
        dokter_pj: document.getElementById("icu_dokter_pj").value.trim(),
        prioritas_1: document.getElementById("icu_prioritas_1").checked,
        prioritas_2: document.getElementById("icu_prioritas_2").checked,
        prioritas_3: document.getElementById("icu_prioritas_3").checked,
        pengecualian_dnr: document.getElementById("icu_pengecualian_dnr").checked,
        pengecualian_vegetatif: document.getElementById("icu_pengecualian_vegetatif").checked,
        tanggal_periksa: document.getElementById("icu_tanggal_periksa").value,
        pukul_periksa: document.getElementById("icu_pukul_periksa").value,
        dokter_pemeriksa: document.getElementById("icu_dokter_pemeriksa").value.trim(),
        ttd_dokter: (_icuPadHasStroke && canvas) ? canvas.toDataURL("image/png") : ""
    };

    const btn = document.getElementById("btnSimpanICU");
    if (btn) {
        btn.disabled = true;
        btn.textContent = "Menyimpan...";
    }
    try {
        const res = await fetch("/api/rawat_darurat/indikasi-icu/upsert", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        const json = await res.json();
        if (!json.success) {
            alert(json.message || "Gagal menyimpan Indikasi Masuk ICU");
            return false;
        }
        await loadIndikasiIcuList();
        return true;
    } catch (err) {
        console.error("saveIndikasiIcu error:", err);
        alert("Gagal menyimpan Indikasi Masuk ICU.");
        return false;
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.textContent = "💾 Simpan Indikasi ICU";
        }
    }
}

document.addEventListener("DOMContentLoaded", () => {
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    const todayStr = now.toISOString().slice(0, 10);
    const sEl = document.getElementById("icuStartDate");
    const eEl = document.getElementById("icuEndDate");
    if (sEl && !sEl.value) sEl.value = todayStr;
    if (eEl && !eEl.value) eEl.value = todayStr;

    loadIndikasiIcuList();
    document.getElementById("btnRefreshIcuList")?.addEventListener("click", () => {
        _icuPage = 1;
        loadIndikasiIcuList();
    });
    document.getElementById("icuStartDate")?.addEventListener("change", () => {
        _icuPage = 1;
        loadIndikasiIcuList();
    });
    document.getElementById("icuEndDate")?.addEventListener("change", () => {
        _icuPage = 1;
        loadIndikasiIcuList();
    });
    document.getElementById("icuStatusFilter")?.addEventListener("change", () => {
        _icuPage = 1;
        loadIndikasiIcuList();
    });
    document.getElementById("icuPerPage")?.addEventListener("change", () => {
        _icuPage = 1;
        loadIndikasiIcuList();
    });
    document.getElementById("btnIcuPrev")?.addEventListener("click", () => {
        if (_icuPage > 1) {
            _icuPage -= 1;
            loadIndikasiIcuList();
        }
    });
    document.getElementById("btnIcuNext")?.addEventListener("click", () => {
        if (_icuPage < _icuTotalPages) {
            _icuPage += 1;
            loadIndikasiIcuList();
        }
    });
    document.getElementById("icuSearchInput")?.addEventListener("input", () => {
        clearTimeout(_icuTimer);
        _icuTimer = setTimeout(() => {
            _icuPage = 1;
            loadIndikasiIcuList();
        }, 250);
    });
    document.getElementById("btnCloseICUModal")?.addEventListener("click", closeIndikasiIcuModal);
    document.getElementById("btnBatalICU")?.addEventListener("click", closeIndikasiIcuModal);
    document.getElementById("btnClearICUPad")?.addEventListener("click", clearIcuPad);
    document.getElementById("modalIndikasiICU")?.addEventListener("click", (e) => {
        if (e.target.id === "modalIndikasiICU") closeIndikasiIcuModal();
    });
    document.getElementById("btnSimpanICU")?.addEventListener("click", async () => {
        const ok = await saveIndikasiIcu();
        if (ok) closeIndikasiIcuModal();
    });
    document.getElementById("btnPrintICU")?.addEventListener("click", async () => {
        const kid = document.getElementById("icu_kunjungan_id").value;
        if (!kid) return;
        const ok = await saveIndikasiIcu();
        if (ok) window.open(`/klinik/print/indikasi-icu/${kid}`, "_blank");
    });
});
