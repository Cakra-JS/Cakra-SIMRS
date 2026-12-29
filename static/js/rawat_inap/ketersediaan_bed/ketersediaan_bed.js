let _kbData = null;
let _kbAutoTimer = null;

function escKb(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

async function loadKetersediaanBed() {
    try {
        const res = await fetch("/api/rawat_inap/ketersediaan-bed");
        const data = await res.json();
        if (!data.success) return;
        _kbData = data;

        const updEl = document.getElementById("kbLastUpdated");
        if (updEl) updEl.textContent = data.updated_at || "-";

        const s = data.summary || {};
        document.getElementById("kbSumTotal").textContent = s.total ?? 0;
        document.getElementById("kbSumTersedia").textContent = s.tersedia ?? 0;
        document.getElementById("kbSumTerisi").textContent = s.terisi ?? 0;
        document.getElementById("kbSumClean").textContent = s.dibersihkan ?? 0;
        document.getElementById("kbSumRusak").textContent = s.rusak ?? 0;

        document.getElementById("kbPctTersedia").textContent = `${s.pct_tersedia ?? 0}%`;
        document.getElementById("kbPctTerisi").textContent = `${s.pct_terisi ?? 0}%`;
        document.getElementById("kbPctClean").textContent = `${s.pct_dibersihkan ?? 0}%`;
        document.getElementById("kbPctRusak").textContent = `${s.pct_rusak ?? 0}%`;

        populateKbFilters(data.rooms || []);
        renderKbClassSummary(data.by_class || []);
        renderKbRooms();
    } catch (err) {
        console.error("loadKetersediaanBed error:", err);
    }
}

function populateKbFilters(rooms) {
    const selRuang = document.getElementById("kbFilterRuangan");
    const selKelas = document.getElementById("kbFilterKelas");
    if (selRuang && selRuang.options.length <= 1) {
        rooms.forEach((r) => {
            selRuang.innerHTML += `<option value="${r.ruangan_id}">${escKb(r.ruangan_nama)}</option>`;
        });
    }
    if (selKelas && selKelas.options.length <= 1) {
        const kelasSet = [...new Set(rooms.map((r) => r.kelas_nama).filter(Boolean))];
        kelasSet.forEach((k) => {
            selKelas.innerHTML += `<option value="${escKb(k)}">${escKb(k)}</option>`;
        });
    }
}

function renderKbClassSummary(classes) {
    const el = document.getElementById("kbClassList");
    if (!el) return;
    if (!classes.length) {
        el.innerHTML = `<div style="color:#94a3b8; font-size:12.5px; padding:12px 0;">Belum ada data kelas</div>`;
        return;
    }
    el.innerHTML = classes.map((c) => `
        <div class="kb-class-row">
            <div class="kb-class-nums">
                <span>${escKb(c.kelas_nama)}</span>
                <span style="text-align:right; color:#15803d;">${c.tersedia}</span>
                <span style="text-align:right;">${c.total}</span>
            </div>
            <div class="kb-class-bar">
                <div class="kb-class-bar-fill" style="width:${c.persen}%;"></div>
            </div>
        </div>
    `).join("");
}

function getBedVisual(bucket, statusBed) {
    if (bucket === "TERSEDIA") {
        return { icoClass: "kb-ico-tersedia", icon: "🛏️", pillClass: "pill-TERSEDIA", pillText: "TERSEDIA" };
    }
    if (bucket === "TERISI") {
        return { icoClass: "kb-ico-terisi", icon: "🛏️", pillClass: "pill-TERISI", pillText: "TERISI" };
    }
    if (bucket === "CLEANING_RESERVED") {
        const txt = statusBed === "RESERVED" ? "RESERVED" : "✓ DIBERSIHKAN";
        return { icoClass: "kb-ico-clean", icon: "🧹", pillClass: "pill-CLEANING_RESERVED", pillText: txt };
    }
    return { icoClass: "kb-ico-rusak", icon: "🛏️", pillClass: "pill-RUSAK", pillText: `⚠ ${statusBed || "RUSAK"}` };
}

function renderKbRooms() {
    const container = document.getElementById("kbBangsalContainer");
    if (!container || !_kbData) return;

    const fRuang = document.getElementById("kbFilterRuangan")?.value || "";
    const fKelas = document.getElementById("kbFilterKelas")?.value || "";
    const fStatus = document.getElementById("kbFilterStatus")?.value || "";

    const filteredRooms = (_kbData.rooms || []).filter((r) => {
        if (fRuang && String(r.ruangan_id) !== fRuang) return false;
        if (fKelas && r.kelas_nama !== fKelas) return false;
        return true;
    });

    if (!filteredRooms.length) {
        container.innerHTML = `<div class="kb-loading">Tidak ada bangsal/ruangan yang sesuai filter.</div>`;
        return;
    }

    const html = filteredRooms.map((r) => {
        const cards = [];
        (r.kamars || []).forEach((km) => {
            (km.beds || []).forEach((b) => {
                if (fStatus && b.bucket !== fStatus) return;
                const vis = getBedVisual(b.bucket, b.status_bed);
                const isAvail = b.bucket === "TERSEDIA";
                const patientHtml = b.pasien ? `
                    <div class="kb-bed-patient">
                        <div class="kb-bp-name">${escKb(b.pasien.nama_lengkap)}</div>
                        <div class="kb-bp-sub">${escKb(b.pasien.umur || "-")} • RM ${escKb(b.pasien.no_rm)}</div>
                    </div>
                ` : "";
                const bookingHtml = isAvail ? `
                    <button type="button" class="kb-btn-booking"
                        onclick="event.stopPropagation(); openKbBedModal(${r.ruangan_id}, ${km.kamar_id}, ${b.bed_id})">
                        📅 Booking
                    </button>
                ` : "";

                cards.push(`
                    <div class="kb-bed-card ${isAvail ? "is-tersedia" : ""}"
                        onclick="openKbBedModal(${r.ruangan_id}, ${km.kamar_id}, ${b.bed_id})">
                        <div class="kb-bed-top">
                            <div class="kb-bed-ico ${vis.icoClass}">${vis.icon}</div>
                            <div class="kb-bed-meta">
                                <div class="kb-bed-kamar">Kamar ${escKb(km.kamar_kode)}</div>
                                <div class="kb-bed-no">Bed ${escKb(b.no_bed)}</div>
                                <div class="kb-bed-kelas">${escKb(r.kelas_nama)}</div>
                            </div>
                            <span class="kb-status-pill ${vis.pillClass}">${escKb(vis.pillText)}</span>
                        </div>
                        ${patientHtml}
                        ${bookingHtml}
                    </div>
                `);
            });
        });

        if (!cards.length) return "";
        return `
            <section>
                <h3 class="kb-bangsal-title">BANGSAL ${escKb(r.ruangan_nama)} (${escKb(r.kelas_nama)})</h3>
                <div class="kb-beds-grid-3">${cards.join("")}</div>
            </section>
        `;
    }).filter(Boolean).join("");

    container.innerHTML = html || `<div class="kb-loading">Tidak ada bed yang sesuai filter status.</div>`;
}

window.openKbBedModal = function (ruanganId, kamarId, bedId) {
    if (!_kbData) return;
    const room = (_kbData.rooms || []).find((r) => r.ruangan_id === ruanganId);
    const kamar = (room?.kamars || []).find((k) => k.kamar_id === kamarId);
    const bed = (kamar?.beds || []).find((b) => b.bed_id === bedId);
    if (!room || !kamar || !bed) return;

    document.getElementById("kb_modal_bed_id").value = bed.bed_id;
    document.getElementById("kbModalTitle").textContent = `Bed ${bed.no_bed} — Kamar ${kamar.kamar_kode}`;
    document.getElementById("kbModalSubtitle").textContent = `${room.ruangan_nama} (${room.kelas_nama})`;
    document.getElementById("kb_m_ruangan").textContent = room.ruangan_nama;
    document.getElementById("kb_m_kelas").textContent = room.kelas_nama;
    document.getElementById("kb_m_kamar_bed").textContent = `Kamar ${kamar.kamar_kode} / Bed ${bed.no_bed}`;
    document.getElementById("kb_m_status").textContent = bed.status_bed;

    const pBox = document.getElementById("kbPatientBox");
    const editBox = document.getElementById("kbStatusEditBox");
    if (bed.pasien) {
        document.getElementById("kb_p_rm").textContent = bed.pasien.no_rm;
        document.getElementById("kb_p_nama").textContent = bed.pasien.nama_lengkap;
        document.getElementById("kb_p_nokunj").textContent = bed.pasien.nomor_kunjungan;
        document.getElementById("kb_p_dokter").textContent = bed.pasien.dokter;
        document.getElementById("kb_p_penjamin").textContent = bed.pasien.penjamin;
        document.getElementById("kb_p_tgl").textContent = bed.pasien.tanggal_masuk;
        pBox?.classList.remove("hidden");
        editBox?.classList.add("hidden");
    } else {
        pBox?.classList.add("hidden");
        editBox?.classList.remove("hidden");
    }

    document.getElementById("modalBedDetail")?.classList.remove("hidden");
};

function closeKbModal() {
    document.getElementById("modalBedDetail")?.classList.add("hidden");
}

function setupAutoRefresh() {
    clearInterval(_kbAutoTimer);
    const chk = document.getElementById("kbAutoRefreshChk");
    const lbl = document.getElementById("kbAutoRefreshLabel");
    if (chk?.checked) {
        if (lbl) lbl.textContent = "Auto-Refresh: On (10s)";
        _kbAutoTimer = setInterval(loadKetersediaanBed, 10000);
    } else {
        if (lbl) lbl.textContent = "Auto-Refresh: Off";
    }
}

document.addEventListener("DOMContentLoaded", () => {
    document.getElementById("kbFilterRuangan")?.addEventListener("change", renderKbRooms);
    document.getElementById("kbFilterKelas")?.addEventListener("change", renderKbRooms);
    document.getElementById("kbFilterStatus")?.addEventListener("change", renderKbRooms);
    document.getElementById("kbAutoRefreshChk")?.addEventListener("change", setupAutoRefresh);
    document.getElementById("btnKbExport")?.addEventListener("click", () => window.print());

    document.getElementById("btnCloseKbModal")?.addEventListener("click", closeKbModal);
    document.getElementById("btnTutupKbModal")?.addEventListener("click", closeKbModal);
    document.getElementById("modalBedDetail")?.addEventListener("click", (e) => {
        if (e.target.id === "modalBedDetail") closeKbModal();
    });

    document.querySelectorAll(".kb-st-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
            const bed_id = Number(document.getElementById("kb_modal_bed_id").value);
            const status_bed = btn.dataset.status;
            const res = await fetch("/api/rawat_inap/ketersediaan-bed/status", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ bed_id, status_bed }),
            });
            const data = await res.json();
            if (!data.success) {
                alert(data.message || "Gagal mengubah status bed");
                return;
            }
            closeKbModal();
            loadKetersediaanBed();
        });
    });

    loadKetersediaanBed();
    setupAutoRefresh();
});
