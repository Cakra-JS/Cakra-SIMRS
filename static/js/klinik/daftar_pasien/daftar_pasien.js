

console.log("deleteSOAP loaded:", typeof deleteSOAP);

// ================= STORAGE =================
let sortNoAntrian = "asc";
let diagnosa10List = [];
let diagnosa9List = [];
let resepList = [];
let currentKunjunganID = null; // 🔥 penting utk SOAP
let editingSoapId = null;
let SOAP_TEMPLATE = "";
let currentPasienMeta = null; // 🔥 WAJIB UNTUK RIWAYAT & TINDAKAN
let orderLabList = [];
let initialDiagnosa10 = "[]";
let initialDiagnosa9 = "[]";
let resepLocked = false;
let labLocked = false;
let selectedKunjunganId = null;


async function loadKesadaranFisik() {

    const select = document.getElementById("inputKesadaran");
    if (!select) return;

    try {
        const res = await fetch("/api/soap/master/kesadaran-fisik");
        const data = await res.json();

        select.innerHTML = `<option value="">-- Pilih --</option>`;

        data.forEach(k => {
            select.innerHTML += `
                <option value="${k.id}">
                    ${k.nama}
                </option>
            `;
        });

    } catch (err) {
        console.error("Gagal load kesadaran fisik", err);
    }
}

function startSoapLoading() {
    const loading = document.getElementById("soap-loading");
    const btnSave = document.getElementById("btnSaveSOAP");

    if (btnSave) btnSave.disabled = true;
    if (loading) {
    loading.style.display = "flex";
    loading.classList.add("show"); // 🔥 INI TAMBAHAN
    }


    // 🔥 KUNCI SCROLL
    document.body.style.overflow = "hidden";
}

function isEmpty(val) {
  return val === null || val === undefined || val === "" || val === 0;
}


function stopSoapLoading() {
    const loading = document.getElementById("soap-loading");
    const btnSave = document.getElementById("btnSaveSOAP");

    if (btnSave) btnSave.disabled = false;
    if (loading) loading.style.display = "none";

    // 🔓 BUKA SCROLL LAGI
    document.body.style.overflow = "auto";
}



function formatDateSOAP() {
    const d = new Date();
    const pad = n => n.toString().padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T`
         + `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}



// ================= DOM READY =================
document.addEventListener("DOMContentLoaded", () => {
    setDefaultTanggal();
    loadFilters();
    loadPasien();
    initSOAPPopup();
    initCollapsibleSOAP();


    document.getElementById("filterSearch").addEventListener("keyup", () => {
        clearTimeout(window.typingTimer);
        window.typingTimer = setTimeout(loadPasien, 300);
    });

    ["filterStart", "filterEnd"].forEach(id => {
        document.getElementById(id).addEventListener("change", loadPasien);
    });

    document.getElementById("closePanelBtn").addEventListener("click", closePanelPeriksa);
});

document.addEventListener("DOMContentLoaded", () => {
    const btn = document.getElementById("btnCloseViewSOAP");
    if (btn) {
        btn.onclick = () => {
            document.getElementById("viewSOAPPopup")?.classList.add("hidden");
        };
    }
});


document.addEventListener("click", (e) => {
  const btn = e.target.closest("#btnRiwayat");
  if (!btn) return;

  if (!currentPasienMeta?.pasien_id || !currentKunjunganID) {
    console.warn("Pasien / kunjungan belum siap");
    return;
  }

  openRiwayatPopup(currentPasienMeta.pasien_id, true);
});

function openPanelPeriksa(d) {

    const status = (d.status || "").toUpperCase();

    // =========================
    // CEK STATUS LUNAS
    // =========================
    if (status === "LUNAS") {
        return Swal.fire({
            icon: "info",
            title: "Transaksi Ditutup",
            text: "Pasien sudah LUNAS dan tidak dapat diperiksa kembali.",
            didOpen: () => {
                document.querySelector('.swal2-container').style.zIndex = '99999';
            }
        });
    }

    // =========================
    // MASUK PEMERIKSAAN (SATUSEHAT)
    // =========================
    kirimMasukPemeriksaan(d.kunjunganid);

    // =========================
    // STATE GLOBAL
    // =========================
    currentKunjunganID = d.kunjunganid;

    currentPasienMeta = {
        pasien_id: d.pasienid,
        nama: d.nama,
        no_rm: d.rm,

        // 🔥 METADATA WAJIB UNTUK TINDAKAN
        ruanganid: d.ruanganid,
        instalasiid: d.instalasiid,
        dokterid: d.dokterid,
        carabayarid: d.carabayarid,
        penjaminid: d.penjaminid,
        kelasid: d.kelasid
    };

    console.log("STATE:", currentPasienMeta, currentKunjunganID);

    // Set context for Resume Medis & Odontogram tabs
    if (typeof window._resumeSetContext === 'function') {
        window._resumeSetContext(d.kunjunganid, d.pasienid);
    }
    if (typeof window.initOdontogramForVisit === 'function') {
        window.initOdontogramForVisit(d.kunjunganid, d.pasienid, d.ruangan);
    }
    if (typeof window.initPeriodontalForVisit === 'function') {
        window.initPeriodontalForVisit(d.kunjunganid, d.pasienid, d.ruangan);
    }

    // =========================
    // RESET TINDAKAN
    // =========================
    const tbody = document.getElementById("tbodyTindakan");
    if (tbody) tbody.innerHTML = "";

    const totalEl = document.getElementById("totalBiayaTindakan");
    if (totalEl) totalEl.innerText = "0";

    // =========================
    // PINDAH KE TAB CATATAN
    // =========================
    const tabCatatan = document.querySelector('[data-tab="tabCatatan"]');
    if (tabCatatan) tabCatatan.click();

    // =========================
    // ISI PANEL HEADER
    // =========================
    panelPasienNama.innerText = d.nama;
    panelPasienRM.innerText = d.rm;
    panelPasienRuangan.innerText = d.ruangan;
    panelPasienDokter.innerText = d.dokter;
    panelPasienCaraBayar.innerText = d.carabayar;
    panelPasienPenjamin.innerText = d.penjamin;
    panelPasienUmur.innerText = d.umur;
    panelPasienKunjungan.innerText = d.kunjungan;
    panelPasienTanggal.innerText = d.tanggal;

    // =========================
    // TAMPILKAN PANEL
    // =========================
    panelPeriksa.classList.remove("hidden");
    setTimeout(() => panelPeriksa.classList.add("show"), 10);

    // =========================
    // LOAD DATA
    // =========================
    loadTindakan(currentKunjunganID);
    loadSOAPHistory(currentKunjunganID);

    if (typeof loadAsesmenAwalTab === "function") {
        loadAsesmenAwalTab(currentKunjunganID);
    }

    // LOAD RIWAYAT BHP / BMHP BERDASARKAN KUNJUNGAN AKTIF
    if (typeof window.loadRiwayatBMHP === "function") {
        window.loadRiwayatBMHP();
    }
}
// ================= FILTER =================
function setDefaultTanggal() {
    const today = new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Jakarta"});
    filterStart.value = today;
    filterEnd.value = today;
}

async function loadFilters() {
    try {
        const res = await fetch("/api/klinik/filter");
        const data = await res.json();

        window._klinikRuanganList = data.ruangan || [];
        window._klinikDokterList = data.dokter || [];

        filterRuangan.innerHTML = `<option value="">Semua Ruangan</option>`;
        window._klinikRuanganList.forEach(r => filterRuangan.innerHTML += `<option value="${r.id}">${r.nama}</option>`);

        const filterPenjamin = document.getElementById("filterPenjamin");
        if (filterPenjamin) {
            filterPenjamin.innerHTML = `<option value="">Semua Penjamin</option>`;
            (data.penjamin || []).forEach(p => {
                filterPenjamin.innerHTML += `<option value="${p.id}">${p.nama}</option>`;
            });
        }

        if (data.default_ruangan_id) {
            filterRuangan.value = String(data.default_ruangan_id);
        }

        if (typeof syncDokterDropdownByRuangan === "function") {
            syncDokterDropdownByRuangan(filterRuangan.value);
        } else {
            filterDokter.innerHTML = `<option value="">Semua Dokter</option>`;
            window._klinikDokterList.forEach(d => filterDokter.innerHTML += `<option value="${d.id}">${d.nama}</option>`);
        }

        if (typeof renderRuanganTabs === "function") renderRuanganTabs();
        if (typeof refreshRuanganTabCounts === "function") refreshRuanganTabCounts();
        if (data.default_ruangan_id && typeof loadPasien === "function") {
            loadPasien();
        }

    } catch (err) { console.error(err); }
}

// ================= LOAD PASIEN =================

async function loadPasien() {
    if (typeof syncActiveRuanganTab === "function") syncActiveRuanganTab();
    if (typeof refreshRuanganTabCounts === "function") refreshRuanganTabCounts();
    const filterPenjaminVal = document.getElementById("filterPenjamin")?.value || "";
    const url = `/api/klinik/pasien?search=${encodeURIComponent(filterSearch.value)}
        &ruangan=${filterRuangan.value}
        &dokter=${filterDokter.value}
        &penjamin=${encodeURIComponent(filterPenjaminVal)}
        &start_date=${filterStart.value}
        &end_date=${filterEnd.value}
        &sort_antrian=${sortNoAntrian}`;

    try {
        const res = await fetch(url);
        const data = await res.json();
        const tbody = pasienKlinikTableBody;

        tbody.innerHTML = data.length
            ? ""
            : `<tr><td colspan="15" style="padding:0; border-bottom:none;">
                <div class="empty-state-box">
                    <div class="empty-state-icon">🩺</div>
                    <div class="empty-state-title">Belum ada pasien pada periode atau poliklinik ini</div>
                    <div class="empty-state-desc">Ubah rentang tanggal, pilih poliklinik lain, atau reset filter untuk melihat daftar kunjungan pasien.</div>
                    <div class="empty-state-actions">
                        <button type="button" class="btn-empty-reset" id="btnEmptyResetFilter">🔄 Reset Filter</button>
                        <button type="button" class="btn-empty-all" id="btnEmptyAllRuangan">🏥 Lihat Semua Ruangan</button>
                    </div>
                </div>
            </td></tr>`;

        data.forEach(row => {
            const status = row.status_antrian?.toUpperCase() || "-";
            const isLunas = status === "LUNAS";
            const isSudahPulang = status === "SUDAH PULANG";
            const isMenungguAdmisi = status === "MENUNGGU ADMISI";
            const isAntrian = status === "ANTRIAN";
            const isSedangDirawatInap = status === "SEDANG DIRAWAT INAP";

            const badgeClass = {
                "ANTRIAN": "status-antrian",
                "DIPANGGIL": "status-dipanggil",
                "SUDAH DIPERIKSA": "status-selesai",
                "BATAL": "status-batal",
                "LUNAS": "status-lunas"
            }[status] || "status-antrian";

            const btnPeriksa = (isLunas || isSudahPulang || isMenungguAdmisi || isSedangDirawatInap)
                ? `
                    <button class="btn-periksa disabled"
                        title="Transaksi sudah LUNAS"
                        disabled>
                        🩺
                    </button>
                  `
                : `
                    <button class="btn-periksa"
                        data-pasienid="${row.pasien_id}"
                        data-status="${row.status_antrian}"
                        data-nama="${row.nama_lengkap}"
                        data-rm="${row.no_rm}"
                        data-umur="${row.umur}"
                        data-ruangan="${row.ruangan}"
                        data-ruanganid="${row.ruangan_id}"
                        data-dokter="${row.dokter}"
                        data-dokterid="${row.dokter_id}"
                        data-carabayar="${row.carabayar}"
                        data-carabayarid="${row.cara_bayar_id}"
                        data-penjamin="${row.penjamin}"
                        data-penjaminid="${row.penjamin_id}"
                        data-kelasid="${row.kelas_pelayanan_id}"
                        data-instalasid="${row.instalasi_id}"
                        data-kunjungan="${row.nomor_kunjungan}"
                        data-tanggal="${row.tanggal}"
                        data-kunjunganid="${row.kunjungan_id}"
                        data-instalasiid="${row.instalasi_id}">
                        🩺
                    </button>
                  `;

            tbody.innerHTML += `
                <tr>
                    <td style="text-align:center;">
                        <button class="btn-call"
                            data-id="${row.kunjungan_id}"
                            data-nomor="${row.nomor_antrian}"
                            data-nama="${row.nama_lengkap}"
                            data-umur="${row.umur}"
                            data-ruang="${row.ruangan}"
                            data-status="${row.status_antrian}">
                            🔊
                        </button>
                    </td>

                    <td>${
                        !filterRuangan.value && typeof getPoliShortLabel === "function"
                            ? `<span class="antrian-poli-tag">${getPoliShortLabel(row.ruangan)} #${row.nomor_antrian}</span>`
                            : row.nomor_antrian
                    }</td>
                    <td>${row.tanggal}</td>
                    <td>
                        <div>${row.nomor_kunjungan}</div>
                        ${(() => {
                            const pj = (row.penjamin || "").trim().toUpperCase();
                            const isNonPribadi = pj !== "" && pj !== "-" && pj !== "PRIBADI" && pj !== "UMUM";
                            if (!isNonPribadi) return "";
                            return `<div class="sep-mini-badge ${row.no_sep ? "sep-ok" : "sep-warn"}" data-kunjungan-id="${row.kunjungan_id}" title="Klik untuk lihat / isi info SEP (${row.sep_status || "Belum Ada"})">${row.no_sep ? `SEP: ${row.no_sep}` : "⚠ Belum ada SEP"}</div>`;
                        })()}
                    </td>
                    <td>${
                        !filterRuangan.value
                            ? `<span class="poli-badge poli-color-${(row.ruangan_id || 0) % 6}">${row.ruangan}</span>`
                            : row.ruangan
                    }</td>

                    <td>
                        <a href="#" class="link-riwayat-rm"
                            data-pasienid="${row.pasien_id}"
                            title="Lihat seluruh riwayat SOAP pasien">
                            ${row.no_rm}
                        </a>
                    </td>

                    <td>${row.nama_lengkap}</td>
                    <td>${row.umur}</td>
                    <td>${row.dokter}</td>
                    <td>${row.penjamin}</td>

                    <!-- INFORM CONSENT -->
                    <td style="text-align:center;">
                        <button class="btn-inform-consent ${row.has_inform_consent ? 'filled' : ''}"
                            title="${row.has_inform_consent ? 'Inform Consent (Sudah Diisi)' : 'Isi Inform Consent'}"
                            data-kunjunganid="${row.kunjungan_id}"
                            data-pasienid="${row.pasien_id}">
                            ${row.has_inform_consent ? '📄✓' : '📄'}
                        </button>
                    </td>

                    <!-- ANTRIAN -->
                    <td>
                        <span class="status-badge ${badgeClass}">
                            ${status}
                        </span>
                    </td>

                    <!-- RENCANA PASIEN -->
                    <td style="text-align:center; white-space:nowrap;">
                        ${
                            isSudahPulang || isMenungguAdmisi || isAntrian || isSedangDirawatInap
                            ? `
                                <button class="btn-tindak-lanjut disabled"
                                    title="Pasien sudah pulang"
                                    disabled>
                                    📋
                                </button>
                              `
                            : `
                                <button class="btn-tindak-lanjut"
                                    title="Rencana Pasien"
                                    data-id="${row.kunjungan_id}"
                                    data-rm="${row.no_rm}"
                                    data-nama="${row.nama_lengkap}"
                                    data-ruangan="${row.ruangan}"
                                    data-dokter="${row.dokter}"
                                    data-kunjungan="${row.nomor_kunjungan}"
                                    data-tanggal="${row.tanggal}"
                                    data-penjamin="${row.penjamin}"
                                    data-status_antrian="${row.status_antrian}">
                                    📋
                                </button>
                              `
                        }
                        <button type="button"
                            class="sk-mini-btn ${row.has_surat_kontrol ? "filled" : ""}"
                            data-kunjungan-id="${row.kunjungan_id}"
                            title="${row.has_surat_kontrol ? "Lihat / Cetak Surat Kontrol (Sudah dibuat)" : "Buat Surat Kontrol"}">
                            📅
                        </button>
                    </td>

                    <!-- AKSI -->
                    <td style="text-align:center;">
                        ${row.batal_periksa_id ? `<span style="color:#94a3b8; font-size:12px;">-</span>` : btnPeriksa}
                    </td>

                    <!-- BATAL PERIKSA -->
                    <td style="text-align:center;">
                        ${
                            row.batal_periksa_id
                            ? `<span class="badge-batal-periksa" title="Alasan: ${row.batal_alasan || '-'} | Approval: ${row.batal_approver || '-'}">BATAL</span>`
                            : (isLunas
                                ? `<span style="color:#94a3b8; font-size:12px;">-</span>`
                                : `<button type="button" class="btn-batal-periksa" data-kunjunganid="${row.kunjungan_id}" title="Batal Periksa">🚫 Batal</button>`)
                        }
                    </td>
                </tr>
            `;
        });

    } catch (err) {
        console.error("❌ loadPasien error:", err);
    }
}


// ================= PANEL =================
document.addEventListener("click", e => {
    if (!e.target.classList.contains("btn-periksa")) return;

    const d = e.target.dataset;

    if ((d.status || "").toUpperCase() === "LUNAS") {
        return Swal.fire("Info", "Transaksi sudah ditutup", "info");
    }

    openPanelPeriksa(d);
});




// ================= LOAD SOAP HISTORY =================
async function loadSOAPHistory(kunjungan_id) {
    const container = document.getElementById("soapListContainer");
    const emptyNote = document.querySelector(".placeholder-note");

    container.innerHTML = "Loading...";

    function formatTanggalIndo(tanggal) {
        if (!tanggal) return "-";

        const parts = String(tanggal).split(" ");
        if (parts.length < 5) return tanggal;

        const day = parts[1];
        const monthEng = parts[2].replace(",", "");
        const year = parts[3];
        const time = parts[4];

        const bulanMap = {
            Jan: "Januari", Feb: "Februari", Mar: "Maret", Apr: "April",
            May: "Mei", Jun: "Juni", Jul: "Juli", Aug: "Agustus",
            Sep: "September", Oct: "Oktober", Nov: "November", Dec: "Desember"
        };

        return `${day} ${bulanMap[monthEng] || monthEng} ${year} pukul ${time}`;
    }

    try {
        const res = await fetch(`/api/soap/list/${kunjungan_id}`);
        const data = await res.json();

        if (!data.length) {
            container.innerHTML = "";
            emptyNote.style.display = "block";
            document.getElementById("iconViewSOAP")?.classList.add("hidden");
            return;
        }

        emptyNote.style.display = "none";

        const escapeSOAP = (val) => String(val ?? "").replace(/[&<>"']/g, ch => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
        })[ch]);

        const normalizeSOAPText = (val) => {
            return String(val ?? "")
                .replace(/\r\n/g, "\n")
                .replace(/\n{2,}/g, "\n")
                .trim();
        };

        renderCPPTTable(container, data, {
            defaultCollapsed: true,
            onRefresh: () => loadSOAPHistory(currentKunjunganID),
            showPatientHeader: false
        });

        const iconView = document.getElementById("iconViewSOAP");
        if (iconView) {
            iconView.onclick = () => openSOAPViewer(currentKunjunganID);
            iconView.classList.remove("hidden");
        }
    } catch (err) {
        console.error("Load SOAP gagal:", err);
        container.innerHTML = "<div class='soap-empty'>Gagal mengambil riwayat SOAP!</div>";
    }
}

function renderCPPTTable(container, data, opts = {}) {
    const {
        defaultCollapsed = true,
        onRefresh = null,
        showPatientHeader = false
    } = opts;

    const escapeSOAP = (val) => String(val ?? "").replace(/[&<>"']/g, ch => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[ch]);

    const normalizeSOAPText = (val) => String(val ?? "")
        .replace(/\r\n/g, "\n")
        .replace(/\n{2,}/g, "\n")
        .trim();

    const formatTanggalIndoLocal = (tanggal) => {
        if (!tanggal) return "-";
        const parts = String(tanggal).split(" ");
        if (parts.length < 5) return tanggal;
        const bulanMap = {
            Jan: "Januari", Feb: "Februari", Mar: "Maret", Apr: "April",
            May: "Mei", Jun: "Juni", Jul: "Juli", Aug: "Agustus",
            Sep: "September", Oct: "Oktober", Nov: "November", Dec: "Desember"
        };
        return `${parts[1]} ${bulanMap[parts[2].replace(",", "")] || parts[2]} ${parts[3]} pukul ${parts[4]}`;
    };

    const copyToClipboard = async (text, btnEl) => {
        if (!text) return;
        try {
            await navigator.clipboard.writeText(text);
            if (btnEl) {
                const orig = btnEl.innerHTML;
                btnEl.innerHTML = "✓ Tersalin";
                btnEl.classList.add("copied");
                setTimeout(() => {
                    btnEl.innerHTML = orig;
                    btnEl.classList.remove("copied");
                }, 1500);
            }
        } catch {
            alert("Gagal menyalin teks ke clipboard.");
        }
    };

    const patientStripHTML = showPatientHeader ? `
        <div class="soap-context-bar" style="margin-bottom:12px;">
            <div class="soap-ctx-item"><span class="soap-ctx-lbl">Pasien</span><strong>${escapeSOAP(document.getElementById("panelPasienNama")?.innerText || "-")}</strong></div>
            <div class="soap-ctx-item"><span class="soap-ctx-lbl">No. RM / Kunjungan</span><strong>${escapeSOAP(document.getElementById("panelPasienRM")?.innerText || "-")} / ${escapeSOAP(document.getElementById("panelPasienKunjungan")?.innerText || "-")}</strong></div>
            <div class="soap-ctx-item"><span class="soap-ctx-lbl">Umur</span><strong>${escapeSOAP(document.getElementById("panelPasienUmur")?.innerText || "-")}</strong></div>
            <div class="soap-ctx-item"><span class="soap-ctx-lbl">Poli / Ruangan</span><strong>${escapeSOAP(document.getElementById("panelPasienRuangan")?.innerText || "-")}</strong></div>
            <div class="soap-ctx-item"><span class="soap-ctx-lbl">Dokter</span><strong>${escapeSOAP(document.getElementById("panelPasienDokter")?.innerText || "-")}</strong></div>
            <div class="soap-ctx-item"><span class="soap-ctx-lbl">Cara Bayar</span><strong>${escapeSOAP(document.getElementById("panelPasienCaraBayar")?.innerText || "-")}</strong></div>
        </div>
    ` : "";

    container.innerHTML = `
        ${patientStripHTML}
        <div class="soap-bulk-toggle-bar">
            <span class="soap-bulk-count">${data.length} catatan CPPT / SOAP</span>
            <div class="soap-bulk-btns">
                <button type="button" class="soap-bulk-btn js-cppt-expand-all">Buka Semua</button>
                <button type="button" class="soap-bulk-btn js-cppt-collapse-all">Tutup Semua</button>
            </div>
        </div>
        <div class="cppt-table-wrap">
            <table class="cppt-table">
                <thead>
                    <tr>
                        <th style="width:14%;">Tanggal / Waktu</th>
                        <th style="width:14%;">PPA</th>
                        <th style="width:38%;">SOAP</th>
                        <th style="width:18%;">Instruksi PPA</th>
                        <th style="width:16%;">Verifikasi DPJP</th>
                    </tr>
                </thead>
                <tbody>
                    ${data.map((item) => {
                        const isCollapsed = defaultCollapsed;
                        const fisik = item.fisik || {};
                        const ppaName = item.dokter_nama || item.nama_ppa || item.created_by_name || "-";
                        const ppaRole = item.profesi || (item.dokter_nama ? "Dokter" : "Petugas");

                        const ttvChips = [];
                        const ttvPlain = [];
                        if (fisik.td_sistolik || fisik.td_diastolik) {
                            ttvChips.push(`<span><b>TD</b> ${fisik.td_sistolik || 0}/${fisik.td_diastolik || 0} mmHg</span>`);
                            ttvPlain.push(`TD ${fisik.td_sistolik || 0}/${fisik.td_diastolik || 0} mmHg`);
                        }
                        if (fisik.nadi) { ttvChips.push(`<span><b>Nadi</b> ${fisik.nadi} x/m</span>`); ttvPlain.push(`Nadi ${fisik.nadi}`); }
                        if (fisik.rr) { ttvChips.push(`<span><b>RR</b> ${fisik.rr} x/m</span>`); ttvPlain.push(`RR ${fisik.rr}`); }
                        if (fisik.suhu) { ttvChips.push(`<span><b>Suhu</b> ${Number(fisik.suhu).toFixed(1).replace(".", ",")}°C</span>`); ttvPlain.push(`Suhu ${fisik.suhu}°C`); }
                        if (fisik.saturasi) { ttvChips.push(`<span><b>SpO2</b> ${fisik.saturasi}%</span>`); ttvPlain.push(`SpO2 ${fisik.saturasi}%`); }
                        if (fisik.bb || fisik.tb) { ttvChips.push(`<span><b>BB/TB</b> ${fisik.bb || 0}/${fisik.tb || 0}</span>`); ttvPlain.push(`BB/TB ${fisik.bb || 0}/${fisik.tb || 0}`); }
                        if (fisik.imt) ttvChips.push(`<span><b>IMT</b> ${Number(fisik.imt).toFixed(1).replace(".", ",")} (${getIMTStatus(fisik.imt)})</span>`);
                        if (fisik.kesadaran_nama) ttvChips.push(`<span><b>Kesadaran</b> ${escapeSOAP(fisik.kesadaran_nama)}</span>`);
                        if (fisik.gcs_e || fisik.gcs_v || fisik.gcs_m) {
                            ttvChips.push(`<span><b>GCS</b> E${fisik.gcs_e || "-"}V${fisik.gcs_v || "-"}M${fisik.gcs_m || "-"}</span>`);
                        }
                        if (fisik.skala_nyeri) ttvChips.push(`<span><b>Nyeri</b> ${escapeSOAP(fisik.skala_nyeri)}</span>`);

                        const catatanFisikClean = normalizeSOAPText(fisik.catatan_fisik);
                        const anamnesaClean = normalizeSOAPText(item.anamnesa);
                        const instruksiClean = normalizeSOAPText(item.instruksi_edukasi);

                        const hasSubjektif = !!(anamnesaClean || item.alergi_obat || item.alergi_makanan);
                        const hasObjektif = !!(ttvChips.length || catatanFisikClean);
                        const hasAsesmen = !!(item.diagnosa10?.length || item.diagnosa9?.length);

                        const sPlain = [
                            anamnesaClean,
                            item.alergi_obat ? `Alergi Obat: ${item.alergi_obat}` : "",
                            item.alergi_makanan ? `Alergi Makanan: ${item.alergi_makanan}` : ""
                        ].filter(Boolean).join(" | ");
                        const oPlain = [...ttvPlain, catatanFisikClean].filter(Boolean).join(" | ");
                        const aPlain = [
                            ...(item.diagnosa10 || []).map(d => `${d.kode} ${d.nama}`),
                            ...(item.diagnosa9 || []).map(d => `ICD-9 ${d.kode} ${d.nama}`)
                        ].join("; ");
                        const pPlain = [
                            ...(item.resep || []).map(r => `${r.nama} ${r.qty} (${r.signa})`),
                            instruksiClean ? `Instruksi: ${instruksiClean}` : ""
                        ].filter(Boolean).join("; ");

                        const allPlain = [
                            `[${formatTanggalIndoLocal(item.tanggal)} - ${item.ruangan || "-"}]`,
                            sPlain ? `S: ${sPlain}` : "",
                            oPlain ? `O: ${oPlain}` : "",
                            aPlain ? `A: ${aPlain}` : "",
                            pPlain ? `P: ${pPlain}` : ""
                        ].filter(Boolean).join("\n");

                        const previewText = anamnesaClean
                            ? (anamnesaClean.length > 75 ? anamnesaClean.slice(0, 75) + "..." : anamnesaClean)
                            : (aPlain || oPlain || "Klik Buka untuk melihat detail SOAP");

                        return `
                        <tr class="cppt-row soap-summary-card ${isCollapsed ? "is-collapsed" : ""}" data-soap-id="${item.soap_id}">
                            <td class="cppt-col-tgl">
                                <div class="cppt-date">${escapeSOAP(formatTanggalIndoLocal(item.tanggal))}</div>
                                <div class="cppt-unit">${escapeSOAP(item.ruangan || "-")}</div>
                                <button type="button" class="cppt-mini-btn cppt-copy-btn" data-copy="${escapeSOAP(allPlain)}" title="Salin seluruh catatan SOAP">
                                    📋 Salin Semua
                                </button>
                            </td>
                            <td class="cppt-col-ppa">
                                <div class="cppt-ppa-name">${escapeSOAP(ppaName)}</div>
                                <div class="cppt-ppa-role">${escapeSOAP(ppaRole)}</div>
                                <div class="cppt-row-actions">
                                    ${CAN_EDIT ? `<button type="button" class="cppt-quiet-btn" onclick="editSOAP(${item.soap_id})" title="Edit SOAP">Edit</button>` : ""}
                                    ${CAN_DELETE ? `<button type="button" class="cppt-quiet-btn cppt-quiet-del" onclick="deleteSOAP(${item.soap_id})" title="Hapus SOAP">Hapus</button>` : ""}
                                </div>
                            </td>
                            <td class="cppt-col-soap">
                                <div class="cppt-soap-head">
                                    <div class="cppt-soap-preview">${escapeSOAP(previewText)}</div>
                                    <button type="button" class="cppt-mini-btn soap-toggle-btn soap-collapse-trigger" aria-expanded="${!isCollapsed}">
                                        <span class="soap-toggle-icon">${isCollapsed ? "▸" : "▾"}</span>
                                        <span class="soap-toggle-label">${isCollapsed ? "Buka" : "Tutup"}</span>
                                    </button>
                                </div>
                                <div class="cppt-soap-detail">
                                    ${hasSubjektif ? `
                                        <div class="cppt-soap-sec">
                                            <div class="cppt-sec-lbl">
                                                <span><b>S</b> (Subjektif)</span>
                                                ${sPlain ? `<button type="button" class="cppt-copy-inline cppt-copy-btn" data-copy="${escapeSOAP(sPlain)}">Salin S</button>` : ""}
                                            </div>
                                            ${anamnesaClean ? `<div class="soap-prose">${escapeSOAP(anamnesaClean).replace(/\n/g, "<br>")}</div>` : ""}
                                            ${(item.alergi_obat || item.alergi_makanan) ? `
                                                <div class="soap-chip-row">
                                                    ${item.alergi_obat ? `<span class="soap-chip soap-chip-warn">Alergi Obat: ${escapeSOAP(item.alergi_obat)}</span>` : ""}
                                                    ${item.alergi_makanan ? `<span class="soap-chip soap-chip-warn">Alergi Makanan: ${escapeSOAP(item.alergi_makanan)}</span>` : ""}
                                                </div>
                                            ` : ""}
                                        </div>
                                    ` : ""}
                                    ${hasObjektif ? `
                                        <div class="cppt-soap-sec">
                                            <div class="cppt-sec-lbl">
                                                <span><b>O</b> (Objektif)</span>
                                                ${oPlain ? `<button type="button" class="cppt-copy-inline cppt-copy-btn" data-copy="${escapeSOAP(oPlain)}">Salin O</button>` : ""}
                                            </div>
                                            ${ttvChips.length ? `<div class="soap-ttv-chips">${ttvChips.join("")}</div>` : ""}
                                            ${catatanFisikClean ? `<div class="soap-prose soap-prose-muted">${escapeSOAP(catatanFisikClean).replace(/\n/g, "<br>")}</div>` : ""}
                                        </div>
                                    ` : ""}
                                    ${hasAsesmen ? `
                                        <div class="cppt-soap-sec">
                                            <div class="cppt-sec-lbl">
                                                <span><b>A</b> (Asesmen)</span>
                                                ${aPlain ? `<button type="button" class="cppt-copy-inline cppt-copy-btn" data-copy="${escapeSOAP(aPlain)}">Salin A</button>` : ""}
                                            </div>
                                            ${item.diagnosa10?.length ? `
                                                <div class="soap-chip-row">
                                                    ${item.diagnosa10.map(d => `<span class="soap-chip soap-chip-icd"><b>${escapeSOAP(d.kode)}</b> ${escapeSOAP(d.nama)} <em>(${escapeSOAP(d.kelompok)})</em></span>`).join("")}
                                                </div>
                                            ` : ""}
                                            ${item.diagnosa9?.length ? `
                                                <div class="soap-chip-row" style="margin-top:4px;">
                                                    ${item.diagnosa9.map(d => `<span class="soap-chip soap-chip-icd9"><b>ICD-9 ${escapeSOAP(d.kode)}</b> ${escapeSOAP(d.nama)}</span>`).join("")}
                                                </div>
                                            ` : ""}
                                        </div>
                                    ` : ""}
                                    <div class="cppt-soap-sec">
                                        <div class="cppt-sec-lbl">
                                            <span><b>P</b> (Plan &amp; Penunjang)</span>
                                            ${pPlain ? `<button type="button" class="cppt-copy-inline cppt-copy-btn" data-copy="${escapeSOAP(pPlain)}">Salin P</button>` : ""}
                                        </div>
                                        ${item.resep?.length ? `
                                            <div class="soap-plan-sub">
                                                <div class="soap-plan-sub-head">
                                                    <strong>Resep Obat</strong>
                                                    ${item.resep_sudah_proses ? `<span class="badge-farmasi">✔ Farmasi (${escapeSOAP(item.no_penjualan)})</span>` : ""}
                                                </div>
                                                <div class="soap-resep-list">
                                                    ${item.resep.map(r => {
                                                        if (!r.is_racikan) {
                                                            return `<div class="soap-resep-item">• ${escapeSOAP(r.nama)} <b>${escapeSOAP(r.qty)}</b> <span class="muted">(${escapeSOAP(r.signa)})</span></div>`;
                                                        }
                                                        return `
                                                            <div class="soap-resep-item">• <strong>${escapeSOAP(r.nama)}</strong> <b>${escapeSOAP(r.qty)}</b> <span class="muted">(${escapeSOAP(r.signa)})</span></div>
                                                            <div class="racikan-items">${r.items.map(i => `<div>- ${escapeSOAP(i.nama)} ${escapeSOAP(i.qty)}</div>`).join("")}</div>
                                                        `;
                                                    }).join("")}
                                                </div>
                                            </div>
                                        ` : ""}
                                        <div class="soap-section soap-lab" data-soap-id="${item.soap_id}"></div>
                                        <div class="soap-section soap-radiologi" data-soap-id="${item.soap_id}"></div>
                                    </div>
                                </div>
                            </td>
                            <td class="cppt-col-instruksi">
                                ${instruksiClean ? `
                                    <div class="cppt-instruksi-text">${escapeSOAP(instruksiClean).replace(/\n/g, "<br>")}</div>
                                    <button type="button" class="cppt-mini-btn cppt-copy-btn" data-copy="${escapeSOAP(instruksiClean)}">📋 Salin Instruksi</button>
                                ` : `<span class="cppt-empty-text">-</span>`}
                            </td>
                            <td class="cppt-col-verif">
                                <div class="cppt-verif-line">
                                    ${item.verifikasi_dokter ? `
                                        <div class="cppt-verif-status verified">✓ Terverifikasi: <b>${escapeSOAP(item.verifikasi_dokter_nama || "-")}</b></div>
                                        <div class="cppt-verif-time">${escapeSOAP(item.verifikasi_dokter_at || "")}</div>
                                        <button type="button" class="cppt-quiet-btn soap-verif-btn" data-soap-id="${item.soap_id}" data-jenis="dokter" data-next="false">Batalkan</button>
                                    ` : `
                                        <div class="cppt-verif-status pending">Belum Verifikasi DPJP</div>
                                        <button type="button" class="cppt-quiet-btn cppt-quiet-primary soap-verif-btn" data-soap-id="${item.soap_id}" data-jenis="dokter" data-next="true">✓ Verifikasi DPJP</button>
                                    `}
                                </div>
                                <div class="cppt-verif-line cppt-verif-sub">
                                    ${item.verifikasi_perawat ? `
                                        <span class="cppt-verif-status verified">Perawat: ✓ ${escapeSOAP(item.verifikasi_perawat_nama || "-")}</span>
                                        <button type="button" class="cppt-quiet-link soap-verif-btn" data-soap-id="${item.soap_id}" data-jenis="perawat" data-next="false">Batal</button>
                                    ` : `
                                        <span class="cppt-verif-status muted">Perawat: Belum</span>
                                        <button type="button" class="cppt-quiet-link soap-verif-btn" data-soap-id="${item.soap_id}" data-jenis="perawat" data-next="true">Verifikasi</button>
                                    `}
                                </div>
                            </td>
                        </tr>
                        `;
                    }).join("")}
                </tbody>
            </table>
        </div>
    `;

    container.querySelectorAll(".cppt-copy-btn").forEach(btn => {
        btn.addEventListener("click", () => copyToClipboard(btn.dataset.copy, btn));
    });

    const setCardCollapsed = (card, collapsed) => {
        card.classList.toggle("is-collapsed", collapsed);
        const btn = card.querySelector(".soap-toggle-btn");
        if (btn) {
            btn.setAttribute("aria-expanded", String(!collapsed));
            const icon = btn.querySelector(".soap-toggle-icon");
            const label = btn.querySelector(".soap-toggle-label");
            if (icon) icon.textContent = collapsed ? "▸" : "▾";
            if (label) label.textContent = collapsed ? "Buka" : "Tutup";
        }
    };

    container.querySelectorAll(".soap-collapse-trigger").forEach(trigger => {
        trigger.addEventListener("click", () => {
            const card = trigger.closest(".soap-summary-card");
            if (card) setCardCollapsed(card, !card.classList.contains("is-collapsed"));
        });
    });

    container.querySelector(".js-cppt-expand-all")?.addEventListener("click", () => {
        container.querySelectorAll(".soap-summary-card").forEach(c => setCardCollapsed(c, false));
    });

    container.querySelector(".js-cppt-collapse-all")?.addEventListener("click", () => {
        container.querySelectorAll(".soap-summary-card").forEach(c => setCardCollapsed(c, true));
    });

    container.querySelectorAll(".soap-verif-btn").forEach(btn => {
        btn.addEventListener("click", async () => {
            const soapId = btn.dataset.soapId;
            const jenis = btn.dataset.jenis;
            const nextStatus = btn.dataset.next === "true";

            btn.disabled = true;
            try {
                const resVer = await fetch(`/api/soap/verifikasi/${soapId}`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ jenis, status: nextStatus })
                });
                const resJson = await resVer.json();
                if (!resVer.ok || !resJson.success) {
                    Swal.fire("Gagal!", resJson.msg || "Gagal memproses verifikasi", "error");
                    btn.disabled = false;
                    return;
                }
                if (typeof onRefresh === "function") await onRefresh();
            } catch (e) {
                console.error(e);
                Swal.fire("Gagal!", "Terjadi kesalahan jaringan", "error");
                btn.disabled = false;
            }
        });
    });

    container.querySelectorAll(".soap-lab").forEach(el => {
        loadLabBySOAP(el, el.dataset.soapId);
    });

    container.querySelectorAll(".soap-radiologi").forEach(el => {
        loadRadiologiBySOAP(el, el.dataset.soapId);
    });
}




function closePanelPeriksa() {
    panelPeriksa.classList.remove("show");
    setTimeout(() => panelPeriksa.classList.add("hidden"), 200);
}

// ================= ALERGI =================
function initAlergiToggle(scope) {
    ["alergiObat", "alergiMakanan"].forEach(group => {
        const radios = scope.querySelectorAll(`input[name="${group}"]`);
        const txt = scope.querySelector(`#input${group.charAt(0).toUpperCase() + group.slice(1)}`);
        if (!txt) return;

        radios.forEach(r => r.addEventListener("change", () => {
            txt.classList.toggle("hidden", r.value !== "ya");
            if (r.value !== "ya") txt.value = "";
        }));
    });
}

// ================= PEMERIKSAAN FISIK ENTER NAV =================
// ================= PEMERIKSAAN FISIK ENTER NAV =================
function setupPemeriksaanFisikNavigation(scope) {
    const fields = [
        "#inputTD_Sistolik",
        "#inputTD_Diastolik",
        "#inputNadi",
        "#inputRR",
        "#inputSuhu",
        "#inputBB",
        "#inputTB",
        "#inputCatatanFisik"
    ];

    fields.forEach((sel, i) => {
        const field = scope.querySelector(sel);
        const next = scope.querySelector(fields[i + 1]);
        if (!field) return;

        field.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
                if (e.target.tagName === "TEXTAREA") return;

                e.preventDefault();

                // 🔥 Delay kecil agar formatter selesai dulu
                setTimeout(() => {
                    if (next) {
                        next.focus();
                        next.select && next.select();
                    }
                }, 30);
            }
        });
    });
}


// ================= AUTOCOMPLETE ICD =================
function setupSOAPAutocomplete(scope) {

    const configs = [
        {
            input: "#diagnosaXInput",
            dropdown: "#diagnosaXDropdown",
            url: "/api/diagnosa_x/search",
            list: () => diagnosa10List
        },
        {
            input: "#diagnosaIXInput",
            dropdown: "#diagnosaIXDropdown",
            url: "/api/diagnosa_ix/search",
            list: () => diagnosa9List
        }
    ];

    configs.forEach(cfg => {

        const input = scope.querySelector(cfg.input);
        const dropdown = scope.querySelector(cfg.dropdown);
        if (!input || !dropdown) return;

        let controller = null;
        let items = [];
        let currentIndex = -1;

        async function search() {
            const keyword = input.value.trim();

            if (keyword.length < 2) {
                dropdown.style.display = "none";
                dropdown.innerHTML = "";
                items = [];
                currentIndex = -1;
                return;
            }

            if (controller) controller.abort();
            controller = new AbortController();

            try {
                const res = await fetch(
                    `${cfg.url}?q=${encodeURIComponent(keyword)}`,
                    { signal: controller.signal }
                );

                if (!res.ok) return;

                items = await res.json();
                dropdown.innerHTML = "";
                currentIndex = -1;

                if (!items.length) {
                    dropdown.style.display = "none";
                    return;
                }

                items.forEach((item, i) => {
                    const div = document.createElement("div");
                    div.className = "diag-item";
                    div.textContent = `${item.kode} - ${item.nama}`;
                    div.onclick = () => select(i);
                    dropdown.appendChild(div);
                });

                dropdown.style.display = "block";

            } catch (err) {
                if (err.name !== "AbortError") console.error(err);
            }
        }

        function select(i) {
            if (!items[i]) return;

            const list = cfg.list();

            // 🔥 CEK DUPLICATE DULU
            if (list.some(d => Number(d.id) === Number(items[i].id))) {
                alert("Diagnosa sudah ada!");
                return;
            }
        
            const sudahAdaUtama = list.some(d => d.kelompok === "utama");
        
            list.push({
                ...items[i],
                kelompok: sudahAdaUtama ? "sekunder" : "utama"
            });
        
            renderDiagnosaTables();
            input.value = "";
            dropdown.style.display = "none";
        }

        function highlight() {
            const opts = dropdown.querySelectorAll(".diag-item");
            opts.forEach(o => o.classList.remove("active"));

            if (opts[currentIndex]) {
                opts[currentIndex].classList.add("active");
                opts[currentIndex].scrollIntoView({ block: "nearest" });
            }
        }

        // 🔍 INPUT
        input.addEventListener("input", search);

        // ⌨️ KEYBOARD NAVIGATION
        input.addEventListener("keydown", e => {
            if (dropdown.style.display !== "block") return;

            if (e.key === "ArrowDown") {
                currentIndex = Math.min(currentIndex + 1, items.length - 1);
                highlight();
                e.preventDefault();
            }

            if (e.key === "ArrowUp") {
                currentIndex = Math.max(currentIndex - 1, 0);
                highlight();
                e.preventDefault();
            }

            if (e.key === "Enter") {
                if (currentIndex >= 0) select(currentIndex);
                else if (items.length) select(0);
                e.preventDefault();
            }
        });

        // klik luar → tutup
        document.addEventListener("click", e => {
            if (!input.contains(e.target) && !dropdown.contains(e.target)) {
                dropdown.style.display = "none";
            }
        });
    });
}



function renderDiagnosaTables() {
    renderTable("#diagnosa10TableBody", diagnosa10List, true);
    renderTable("#diagnosa9TableBody", diagnosa9List, true);
    autoOpenDiagnosaIfFilled();
}

function renderTable(selector, list, showKelompok) {
    const tb = document.querySelector(selector);
    if (!tb) return;

    if (!list.length) {
        tb.innerHTML = `<tr><td colspan="${showKelompok ? 5 : 4}" style="text-align:center;">Belum ada data</td></tr>`;
        return;
    }

    tb.innerHTML = list.map((e, i) => `
        <tr>
            <td>${i + 1}</td>
            <td>${e.kode}</td>
            <td>${e.nama}</td>
            ${showKelompok ? `
            <td>
                <select class="kelompok-select" onchange="updateKelompokDiagnosa('${selector}', ${i}, this.value)">
                    <option value="utama" ${e.kelompok === "utama" ? "selected" : ""}>Diagnosa Utama</option>
                    <option value="sekunder" ${e.kelompok === "sekunder" ? "selected" : ""}>Diagnosa Sekunder</option>
                </select>
            </td>` : ""}
            <td><button class="btn-hapus-row" onclick="removeDiagnosa('${selector}', ${i})">🗑</button></td>
        </tr>
    `).join("");
}

function updateKelompokDiagnosa(selector, i, v) {

    const list = selector.includes("10") 
        ? diagnosa10List 
        : diagnosa9List;

    // 🔥 Jika pilih "utama"
    if (v === "utama") {

        const alreadyUtama = list.some((item, index) => 
            item.kelompok === "utama" && index !== i
        );

        if (alreadyUtama) {
            alert("Diagnosa Utama hanya boleh satu!");
            
            // Kembalikan ke sekunder
            list[i].kelompok = "sekunder";
            renderDiagnosaTables();
            return;
        }
    }

    list[i].kelompok = v;
}

function removeDiagnosa(selector, i) {
    (selector.includes("10") ? diagnosa10List : diagnosa9List).splice(i, 1);
    renderDiagnosaTables();
}

// ================= AUTOCOMPLETE OBAT =================
function setupObatAutocomplete(scope) {
    const input   = scope.querySelector("#inputNamaObat");
    const dropdown = scope.querySelector("#dropdownObat");
    const qty     = scope.querySelector("#inputJumlahObat");
    const signa   = scope.querySelector("#inputDosis");

    if (!input || !dropdown || !qty || !signa) return;

    let currentIndex = -1;
    let items = [];

    // ================= SEARCH OBAT =================
    async function search() {
        const q = input.value.trim();
        if (!q) {
            dropdown.style.display = "none";
            return;
        }

        const res = await fetch(`/api/obat/search?q=${encodeURIComponent(q)}`);
        items = await res.json();

        dropdown.innerHTML = "";
        currentIndex = -1;

        items.forEach((item, i) => {
            const opt = document.createElement("div");
            opt.className = "dropdown-item";
            opt.innerHTML = `
                ${item.nama}
                <span style="float:right;font-size:11px;">Stok:${item.stok}</span>
            `;
            opt.onclick = () => select(i);
            dropdown.appendChild(opt);
        });

        dropdown.style.display = items.length ? "block" : "none";
    }

    // ================= SELECT ITEM =================
    function select(i) {
        if (!items[i]) return;
        input.value = items[i].nama;
        input.dataset.obatId = items[i].id;
        dropdown.style.display = "none";
        // 🔥 WAJIB delay + fokus ke QTY BARIS YANG BENAR
        
        setTimeout(() => {
            qty.removeAttribute("disabled"); // jaga-jaga
            qty.focus();
            qty.select();
        }, 50);
    }


    // ================= HIGHLIGHT =================
    function highlight() {
        const opts = dropdown.querySelectorAll(".dropdown-item");
        opts.forEach(o => o.classList.remove("active"));
        if (opts[currentIndex]) {
            opts[currentIndex].classList.add("active");
            opts[currentIndex].scrollIntoView({ block: "nearest" });
        }
    }

    // ================= INPUT EVENTS =================
    input.addEventListener("input", search);

    input.addEventListener("keydown", e => {
        if (dropdown.style.display !== "block") return;

        if (e.key === "ArrowDown") {
            currentIndex = Math.min(currentIndex + 1, items.length - 1);
            highlight();
            e.preventDefault();
        }

        if (e.key === "ArrowUp") {
            currentIndex = Math.max(currentIndex - 1, 0);
            highlight();
            e.preventDefault();
        }

        if (e.key === "Enter") {
            if (currentIndex >= 0) select(currentIndex);
            else if (items.length > 0) select(0);
            e.preventDefault();
        }
    });

    // ================= ENTER FLOW =================
    // Enter di Qty → ke Signa
    qty.addEventListener("keydown", e => {
        if (e.key === "Enter") {
            e.preventDefault();
            signa.focus();
            signa.select();
        }
    });

    // Enter di Signa → simpan obat
    signa.addEventListener("keydown", e => {
        if (e.key === "Enter") {
            e.preventDefault();
            addObat();
        }
    });

    // ================= SIMPAN OBAT =================
    function addObat() {

        if (resepLocked) {
            alert("Resep sudah diverifikasi, tidak bisa diubah");
            return;
        }
        const id    = input.dataset.obatId;
        const nama  = input.value.trim();
        const q     = parseInt(qty.value);
        const s     = signa.value.trim();

        if (!id) return alert("Pilih obat dari daftar");
        if (!q || q <= 0) return alert("Qty wajib diisi");
        if (!s) return alert("Signa wajib diisi");

        resepList.push({ id, nama, qty: q, signa: s });
        renderResep();

        // reset input
        input.value = "";
        qty.value = "";
        signa.value = "";
        delete input.dataset.obatId;

        input.focus();
    }

    // ================= CLICK OUTSIDE =================
    document.addEventListener("click", e => {
        if (!scope.contains(e.target)) {
            dropdown.style.display = "none";
        }
    });
}

function setupObatAutocompleteRacikan(row) {
    const inputObat     = row.querySelector(".inputRacikanObat");
    const dropdown      = row.querySelector(".autocomplete-dropdown");
    const inputKekuatan = row.querySelector(".inputRacikanKekuatan");
    const inputQty      = row.querySelector(".inputRacikanQty");
    const inputTotal    = row.querySelector(".inputRacikanTotalKekuatan");


    if (!input || !qty || !dropdown) return;

    let items = [];
    let currentIndex = -1;

    async function search() {
        const q = input.value.trim();
        if (!q) {
            dropdown.style.display = "none";
            return;
        }

        const res = await fetch(`/api/obat/search?q=${encodeURIComponent(q)}`);
        items = await res.json();

        dropdown.innerHTML = "";
        currentIndex = -1;

        items.forEach((item, i) => {
            const div = document.createElement("div");
            div.className = "dropdown-item";
            div.innerHTML = `
                ${item.nama}
                <span style="float:right;font-size:11px;">Stok:${item.stok}</span>
            `;
            div.onclick = () => select(i);
            dropdown.appendChild(div);
        });

        dropdown.style.display = items.length ? "block" : "none";
    }

    function select(i) {
        if (!items[i]) return;

        input.value = items[i].nama;
        input.dataset.obatId = items[i].id;
        dropdown.style.display = "none";

        // 🔥 Fokus ke QTY
        setTimeout(() => {
            qty.focus();
            qty.select();
        }, 50);
    }

    input.addEventListener("input", search);

    input.addEventListener("keydown", e => {
        if (dropdown.style.display !== "block") return;

        if (e.key === "ArrowDown") {
            currentIndex = Math.min(currentIndex + 1, items.length - 1);
            highlight();
            e.preventDefault();
        }

        if (e.key === "ArrowUp") {
            currentIndex = Math.max(currentIndex - 1, 0);
            highlight();
            e.preventDefault();
        }

        if (e.key === "Enter") {
            if (currentIndex >= 0) select(currentIndex);
            else if (items.length) select(0);
            e.preventDefault();
        }
    });

    function highlight() {
        const opts = dropdown.querySelectorAll(".dropdown-item");
        opts.forEach(o => o.classList.remove("active"));
        if (opts[currentIndex]) {
            opts[currentIndex].classList.add("active");
            opts[currentIndex].scrollIntoView({ block: "nearest" });
        }
    }
}




function bindObatAutocompleteSingle(input, dropdown, onSelect) {
    let currentIndex = -1;
    let items = [];

    async function search() {
        const q = input.value.trim();
        if (!q) {
            dropdown.style.display = "none";
            return;
        }

        const res = await fetch(`/api/obat/search?q=${encodeURIComponent(q)}`);
        const data = await res.json();

        dropdown.innerHTML = "";
        items = data;
        currentIndex = -1;

        data.forEach((item, i) => {
            const opt = document.createElement("div");
            opt.className = "dropdown-item";
            opt.innerHTML = `
                ${item.nama}
                <span style="float:right;font-size:11px;">Stok:${item.stok}</span>
            `;
            opt.onclick = () => select(i);
            dropdown.appendChild(opt);
        });

        dropdown.style.display = data.length ? "block" : "none";
    }

    function select(i) {
        if (!items[i]) return;
        onSelect(items[i]);
        dropdown.style.display = "none";
    }

    function highlight() {
        const opts = dropdown.querySelectorAll(".dropdown-item");
        opts.forEach(o => o.classList.remove("active"));
        if (opts[currentIndex]) {
            opts[currentIndex].classList.add("active");
            opts[currentIndex].scrollIntoView({ block: "nearest" });
        }
    }

    input.addEventListener("input", search);

    input.addEventListener("keydown", e => {
        if (dropdown.style.display !== "block") return;

        if (e.key === "ArrowDown") {
            currentIndex = Math.min(currentIndex + 1, items.length - 1);
            highlight();
            e.preventDefault();
        }
        if (e.key === "ArrowUp") {
            currentIndex = Math.max(currentIndex - 1, 0);
            highlight();
            e.preventDefault();
        }
        if (e.key === "Enter") {
            if (currentIndex >= 0) select(currentIndex);
            else if (items.length) select(0);
            e.preventDefault();
        }
    });

    document.addEventListener("click", e => {
        if (!input.contains(e.target) && !dropdown.contains(e.target)) {
            dropdown.style.display = "none";
        }
    });
}

function buildResepView() {
    const view = [];
    const racikanMap = {};

    resepList.forEach((r, index) => {
        if (!r.is_racikan) {
            view.push({
                type: "single",
                index,
                data: r
            });
        } else {
            if (!racikanMap[r.racikan_group_id]) {
                racikanMap[r.racikan_group_id] = {
                    type: "racikan",
                    group_id: r.racikan_group_id,
                    nama: r.nama_racikan,
                    signa: r.signa,
                    qty: r.qty,
                    indexes: []
                };
                view.push(racikanMap[r.racikan_group_id]);
            }
            racikanMap[r.racikan_group_id].indexes.push(index);
        }
    });

    return view;
}

function renderResep() {
    const tb = document.querySelector("#tableResepBody");
    if (!tb) return;

    if (!resepList.length) {
        tb.innerHTML = `<tr><td colspan="5" style="text-align:center;">Belum ada resep</td></tr>`;
        return;
    }

    const view = buildResepView();

    tb.innerHTML = view.map((row, i) => {
        if (row.type === "single") {
            const r = row.data;
            return `
                <tr>
                    <td>${i + 1}</td>
                    <td>${r.nama}</td>
                    <td class="editable" data-index="${row.index}" data-field="qty">${r.qty}</td>
                    <td class="editable" data-index="${row.index}" data-field="signa">${r.signa.toUpperCase()}</td>
                    <td>
                        <button class="btn-hapus-row"
                            ${resepLocked ? "disabled style='opacity:0.5;cursor:not-allowed'" : ""}
                            onclick="removeResep(${row.index})">
                            🗑
                        </button>
                    </td>
                </tr>
            `;
        } else {
            return `
                <tr class="row-racikan">
                    <td>${i + 1}</td>
                    <td><strong>${row.nama.toUpperCase()}</strong> <small>(Racikan)</small></td>
                    <td>${row.qty}</td>
                    <td>${row.signa.toUpperCase()}</td>
                    <td>
                        <button class="btn-hapus-row"
                            ${resepLocked ? "disabled style='opacity:0.5;cursor:not-allowed'" : ""}
                            onclick="removeRacikan(${row.group_id})">
                            🗑
                        </button>
                    </td>
                </tr>
            `;
        }
    }).join("");

    enableEditableCells();
}


function removeResep(i) {
    if (resepLocked) {
        Swal.fire({
            toast: true,
            position: "top-end",
            icon: "warning",
            title: "Resep sudah diverifikasi",
            showConfirmButton: false,
            timer: 2000
        });
        return;
    }

    resepList.splice(i, 1);
    renderResep();
}

function enableEditableCells() {

    if (resepLocked) return;
    document.querySelectorAll("#tableResepBody td.editable").forEach(cell => {
        cell.onclick = () => {
            if (cell.querySelector("input")) return;

            const index = cell.dataset.index;
            const field = cell.dataset.field;
            const oldVal = resepList[index][field];

            const input = document.createElement("input");
            input.type = field === "qty" ? "number" : "text";
            input.value = oldVal;
            input.style.width = "90%";
            input.step = field === "qty" ? "0.01" : undefined;
            input.inputMode = field === "qty" ? "decimal" : undefined;

            cell.innerHTML = "";
            cell.appendChild(input);
            input.focus();
            input.select();

            function save() {
                const raw = input.value.trim().replace(",", ".");
                const num = Number(raw);

                if (isNaN(num)) {
                    cancel();
                    return;
                }

                if (field === "qty" && num <= 0) {
                    cancel();
                    return;
                }

                // 🔥 paksa 2 angka di belakang koma
                const fixed = field === "qty"
                    ? num.toFixed(2)
                    : raw;

                // simpan ke data
                resepList[index][field] = fixed;

                // render ke cell
                cell.innerHTML = fixed;
            }

            function cancel() {
                cell.innerHTML = oldVal;
            }

            input.addEventListener("keydown", e => {
                if (e.key === "Enter") save();
                if (e.key === "Escape") cancel();
            });

            input.addEventListener("blur", save);
        };
    });
}


// ================= POPUP SOAP =================
function initSOAPPopup() {
    const popup = popupSOAP;
    const body = popupSOAPBody;
    const addBtn = btnAddSOAP;
    

    // simpan template awal
    SOAP_TEMPLATE = body.innerHTML;

    addBtn.onclick = async () => {
        editingSoapId = null;

        // reset tombol
        document.getElementById("btnSaveSOAP").classList.remove("hidden");
        const chkVd = document.getElementById("chkVerifDokter");
        const chkVp = document.getElementById("chkVerifPerawat");
        if (chkVd) chkVd.checked = false;
        if (chkVp) chkVp.checked = false;
        document.getElementById("btnUpdateSOAP").classList.add("hidden");

        // inject ulang isi popup
        body.innerHTML = SOAP_TEMPLATE;
        setupLabAutocomplete(body);
        setupRadiologiAutocomplete(body);
        initLabListPopup(body);
        initCollapsibleSOAP();

        // reset data
        resetSOAPLabState();

        resepList = [];

        renderDiagnosaTables();
        renderResep();
        // 🔥 LOAD DIAGNOSA TERAKHIR
        // 🔥 LOAD DIAGNOSA PER KUNJUNGAN (bukan per SOAP)
        if (currentKunjunganID) {
            try {
                const res = await fetch(`/api/soap/list/${currentKunjunganID}`);
                const data = await res.json();
            
                // kumpulkan semua diagnosa dari seluruh SOAP kunjungan ini
                let allDiagnosa10 = [];
                let allDiagnosa9 = [];
            
                data.forEach(s => {
                    if (s.diagnosa10?.length) {
                        s.diagnosa10.forEach(d => {
                            if (!allDiagnosa10.some(x => x.id === d.id)) {
                                allDiagnosa10.push(d);
                            }
                        });
                    }
                
                    if (s.diagnosa9?.length) {
                        s.diagnosa9.forEach(d => {
                            if (!allDiagnosa9.some(x => x.id === d.id)) {
                                allDiagnosa9.push(d);
                            }
                        });
                    }
                });
            
                diagnosa10List = JSON.parse(JSON.stringify(allDiagnosa10));
                diagnosa9List  = JSON.parse(JSON.stringify(allDiagnosa9));
            
                initialDiagnosa10 = JSON.stringify(
                    [...diagnosa10List].sort((a,b)=>a.id-b.id)
                );
            
                initialDiagnosa9 = JSON.stringify(
                    [...diagnosa9List].sort((a,b)=>a.id-b.id)
                );
            
                renderDiagnosaTables();
            
            } catch (err) {
                console.error("Gagal load diagnosa:", err);
            }
        }
        // set tanggal default
        const tanggalInput = body.querySelector("#inputTanggalSOAP");
        if (tanggalInput) {
            tanggalInput.value = formatDateSOAP();
        }

        /* =========================
           INIT LOGIC RESEP
        ========================== */

        // toggle non-racikan / racikan
        initResepToggle(body);

        // aktifkan tombol "+ Tambah Obat Racikan"
        initTambahObatRacikan(body);
        initHeaderRacikanNavigation();


        // pastikan minimal ada 1 baris racikan saat mode racikan
        const list = body.querySelector("#racikanKomposisiList");
        if (list && list.children.length === 0) {
            tambahBarisObatRacikan(list);
        }

        // aktifkan tombol "✓ Tambahkan Racikan ke Resep"
        const btnSimpanRacikan = body.querySelector("#btnSimpanRacikan");
        if (btnSimpanRacikan) {
            btnSimpanRacikan.onclick = simpanRacikanKeResep;
        }

        /* =========================
           INIT SECTION LAIN
        ========================== */

        popup.style.display = "flex";
        popup.classList.remove("hidden");
        document.body.style.overflow = "hidden";

        initAlergiToggle(body);
        setupSOAPAutocomplete(body);
        setupObatAutocomplete(body);
        setupPemeriksaanFisikNavigation(body);
        setupPemeriksaanFisikCustomFlow(body);
        populateSOAPContextBar();
        if (document.getElementById("inputRiwayatPenyakit")) document.getElementById("inputRiwayatPenyakit").value = "";
        if (document.getElementById("inputRiwayatPengobatan")) document.getElementById("inputRiwayatPengobatan").value = "";
        updateSOAPSectionBadges();
        syncSOAPVerifStyles();
        
        loadKesadaranFisik();
        loadPPADropdown();
        if (typeof pullAsesmenAwalIntoSOAP === "function") {
            setTimeout(() => pullAsesmenAwalIntoSOAP(currentKunjunganID, { silent: true }), 250);
        }
        

        // rebind tombol simpan SOAP
        setTimeout(() => {
            const btnSave = document.querySelector("#btnSaveSOAP");
            if (btnSave) {
                btnSave.onclick = saveSOAP;
            }
        }, 100);
    };


    // tombol close popup
    const closeBtn = btnCloseSOAP;
    if (closeBtn) {
        closeBtn.onclick = () => {
            popup.classList.add("hidden");
            popup.style.display = "none";
            document.body.style.overflow = "auto";
        };
    }
}


function initCollapsibleSOAP() {
    const sections = document.querySelectorAll(".form-section.collapsible");

    sections.forEach((sec, i) => {
        const header = sec.querySelector(".toggle-section");

        // default: semua tutup
        sec.classList.remove("active");

        header.addEventListener("click", () => {
            sec.classList.toggle("active");
        });
    });
}

// ================= ANTRIAN SUARA =================
async function panggilAntrian(id, nomor, nama, ruang) {
    await fetch(`/api/klinik/panggil/${id}`, { method: "POST" });
    const v = new SpeechSynthesisUtterance(
        `Nomor antrian ${nomor}, atas nama ${nama}, menuju ${ruang}`
    );
    v.lang = "id-ID";
    speechSynthesis.speak(v);
    loadPasien();
}

function toInt(v) {
    if (v === null || v === undefined) return null;
    v = String(v).trim();
    return v === "" ? null : parseInt(v);
}

function toFloat(v) {
    if (v === null || v === undefined) return null;
    v = String(v).trim().replace(",", ".");
    return v === "" ? null : parseFloat(v);
}

// ================= SAVE SOAP =================
async function saveSOAP() {
    startSoapLoading(); // 🔥 WAJIB PALING ATAS

    // 🔥 FORMAT ULANG SUHU / BB / TB SEBELUM VALIDASI & KIRIM
    ["inputSuhu", "inputBB", "inputTB"].forEach(id => {
        const el = document.getElementById(id);
        if (!el || !el.value) return;

        let v = el.value.replace(/\./g, ",").replace(/[^0-9,]/g, "");
        let parts = v.split(",");

        if (parts.length > 2) {
            parts = [parts[0], parts.slice(1).join("")];
        }

        if (parts[1]) {
            if (parts[1].length === 1) parts[1] += "0";
            else if (parts[1].length > 2) parts[1] = parts[1].slice(0, 2);
        }

        if (parts[1] !== undefined && parts[1].length === 0) {
            parts.pop();
        }

        el.value = parts.join(",");
    });

    // ================= VALIDASI SOAP MINIMAL 1 TERISI =================

    const anamnesaVal = buildCombinedAnamnesa();
    const instruksiEdukasiVal =
        document.getElementById("inputInstruksiEdukasi")?.value.trim() || "";

    const fisikFields = [
        "inputKesadaran",
        "inputGCS_E",
        "inputGCS_V",
        "inputGCS_M",

        "inputTD_Sistolik",
        "inputTD_Diastolik",
        "inputNadi",
        "inputRR",
        "inputSuhu",
        "inputBB",
        "inputTB",
        "inputCatatanFisik"
    ];

    const fisikTerisi = fisikFields.some(id => {
        const el = document.getElementById(id);
        return el && el.value && el.value.toString().trim() !== "" && el.value !== "0";
    });

    const diagnosaTerisi =
        diagnosa10List.length > 0 || diagnosa9List.length > 0;

    const resepTerisi = resepList.length > 0;

    const labTerisi =
        typeof orderLabList !== "undefined" && orderLabList.length > 0;

    const radiologiTerisi =
        typeof orderRadList !== "undefined" && orderRadList.length > 0;

    if (
        !anamnesaVal &&
        !fisikTerisi &&
        !diagnosaTerisi &&
        !resepTerisi &&
        !labTerisi &&
        !radiologiTerisi &&
        !instruksiEdukasiVal
    ) {
        stopSoapLoading();
        return Swal.fire({
            icon: "warning",
            title: "SOAP Kosong",
            text: "Minimal salah satu dari Anamnesa, Pemeriksaan Fisik, Diagnosa, Resep, Pemeriksaan Lab, atau Pemeriksaan Radiologi harus diisi.",
            didOpen: () => {
                document.querySelector(".swal2-container").style.zIndex = "99999";
            }
        });
    }

    // ================= VALIDASI DIAGNOSA =================

    const utama10 = diagnosa10List.filter(d => d.kelompok === "utama");
    if (utama10.length > 1) {
        stopSoapLoading();
        return Swal.fire("Validasi", "Diagnosa Utama hanya boleh satu", "warning");
    }

    const ids10 = diagnosa10List.map(d => Number(d.id));
    if (new Set(ids10).size !== ids10.length) {
        stopSoapLoading();
        return Swal.fire("Validasi", "Tidak boleh ada ICD-10 yang sama", "warning");
    }

    const utama9 = diagnosa9List.filter(d => d.kelompok === "utama");
    if (utama9.length > 1) {
        stopSoapLoading();
        return Swal.fire("Validasi", "Tindakan Utama hanya boleh satu", "warning");
    }

    const ids9 = diagnosa9List.map(d => Number(d.id));
    if (new Set(ids9).size !== ids9.length) {
        stopSoapLoading();
        return Swal.fire("Validasi", "Tidak boleh ada ICD-9 yang sama", "warning");
    }

    // ================= PAYLOAD =================

    const kunjungan_id = currentKunjunganID;

    const suhuVal = document.getElementById("inputSuhu").value;
    const bbVal = document.getElementById("inputBB").value;
    const tbVal = document.getElementById("inputTB").value;

    const current10 = JSON.stringify([...diagnosa10List].sort((a, b) => a.id - b.id));
    const current9 = JSON.stringify([...diagnosa9List].sort((a, b) => a.id - b.id));

    const isDiagnosa10Changed = current10 !== initialDiagnosa10;
    const isDiagnosa9Changed = current9 !== initialDiagnosa9;

    const payload = {
        kunjungan_id,
        ppa_pegawai_id: document.getElementById("inputPPAPegawai")?.value || null,
        tanggal_soap: document.getElementById("inputTanggalSOAP").value,
        anamnesa: anamnesaVal,
        alergi_obat: document.getElementById("inputAlergiObat").value,
        alergi_makanan: document.getElementById("inputAlergiMakanan").value,
        instruksi_edukasi: instruksiEdukasiVal,

        fisik: {

    // 🔵 FIELD BARU
    kesadaran_fisik_id: toInt(document.getElementById("inputKesadaran")?.value),

    gcs_e: toInt(document.getElementById("inputGCS_E")?.value),
    gcs_v: toInt(document.getElementById("inputGCS_V")?.value),
    gcs_m: toInt(document.getElementById("inputGCS_M")?.value),

    saturasi: toInt(document.getElementById("inputSaturasi")?.value),
    skala_nyeri: toInt(document.getElementById("inputSkalaNyeri")?.value),

    imt: toFloat(document.getElementById("inputIMT")?.value),

    // 🔵 FIELD LAMA
    td_sistolik: toInt(document.getElementById("inputTD_Sistolik")?.value),
    td_diastolik: toInt(document.getElementById("inputTD_Diastolik")?.value),

    nadi: toInt(document.getElementById("inputNadi")?.value),
    rr: toInt(document.getElementById("inputRR")?.value),

    suhu: toFloat(suhuVal),
    bb: toFloat(bbVal),
    tb: toFloat(tbVal),

    catatan_fisik:
        document.getElementById("inputCatatanFisik")?.value?.trim() || null
},

        diagnosa10: isDiagnosa10Changed ? diagnosa10List : [],
        diagnosa9: isDiagnosa9Changed ? diagnosa9List : [],
        resep: resepList,

        has_lab: orderLabList.length > 0,

        orderLabList: orderLabList
        .filter(lab => lab && lab.pemeriksaan_lab_id)
        .map(lab => ({
            pemeriksaan_lab_id: Number(lab.pemeriksaan_lab_id),
            tarif: Number(lab.tarif || 0),
            qty: Number(lab.qty || 1),
            catatan: lab.catatan || ""
        })),

    // ==============================
    // ORDER RADIOLOGI
    // ==============================
    orderRadiologiList: orderRadList
        .filter(rad =>
            rad &&
            rad.radiologi_tindakan_id &&
            rad.tindakan_id &&
            rad.tarif_tindakan_id
        )
        .map(rad => ({
            radiologi_tindakan_id: Number(rad.radiologi_tindakan_id),
            tindakan_id: Number(rad.tindakan_id),
            tarif_tindakan_id: Number(rad.tarif_tindakan_id),
            qty: Number(rad.qty || 1),
            catatan: rad.catatan || ""
        })),
    verifikasi_dokter: document.getElementById("chkVerifDokter")?.checked || false,
    verifikasi_perawat: document.getElementById("chkVerifPerawat")?.checked || false
    };

    try {

        console.log("DEBUG payload.resep:", payload.resep);

        const res = await fetch("/api/soap/save", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });

        const json = await res.json();

        if (!json.success) {
            stopSoapLoading();
            return Swal.fire("Gagal!", json.msg || "Terjadi kesalahan!", "error");
        }

        Swal.fire({
            icon: "success",
            title: "Berhasil Menyimpan SOAP!",
            html: `
                Catatan SOAP telah berhasil disimpan.<br>
                <small>Kode SOAP: <b>${json.soap_id}</b></small>
            `,
            confirmButtonText: "OK",
            didOpen: () => {
                document.querySelector(".swal2-container").style.zIndex = "99999";
            }
        }).then(() => {

            stopSoapLoading();

            const popup = document.getElementById("popupSOAP");
            popup.classList.add("hidden");
            popup.style.display = "none";
            document.body.style.overflow = "auto";

            panelPeriksa.classList.remove("hidden");
            panelPeriksa.classList.add("show");

            loadPasien();
            loadSOAPHistory(currentKunjunganID);

            diagnosa10List = [];
            diagnosa9List = [];
            resepList = [];
            orderRadList = [];
        });

    } catch (err) {

        stopSoapLoading();
        console.error(err);
        Swal.fire("Error", "Gagal simpan SOAP!", "error");

    }
}

// ================= TAB NAVIGATION =================
document.querySelectorAll(".tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {

        // Remove active class from all tab buttons
        document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");

        const target = btn.getAttribute("data-tab");

        // Hide all contents
        document.querySelectorAll(".tab-content").forEach(sec => sec.classList.remove("active"));

        // Show target tab
        document.getElementById(target).classList.add("active");
    });
});


// ================= AUTOCOMPLETE TINDAKAN POLI =================
function setupSingleTindakanAutocomplete(input) {
    const dropdown = input.parentElement.querySelector(".autocomplete-dropdown");
    if (!dropdown) {
        console.error("Autocomplete dropdown tidak ditemukan", input);
        return;
    }

    // 🔥 PENTING: CEGAH DROPDOWN LANGSUNG TERTUTUP
    input.addEventListener("click", (e) => {
        e.stopPropagation();
    });

    dropdown.addEventListener("click", (e) => {
        e.stopPropagation();
    });

    let items = [];
    let currentIndex = -1;

    async function search() {
        const q = input.value.trim();
        if (!q) {
            dropdown.style.display = "none";
            return;
        }

        const res = await fetch(
            `/api/klinik/tarif?kunjungan_id=${currentKunjunganID}&q=${encodeURIComponent(q)}`
        );
        const data = await res.json();

        items = data;
        currentIndex = -1;
        dropdown.innerHTML = "";

        data.forEach((item, i) => {
            const opt = document.createElement("div");
            opt.classList.add("dropdown-item");
            opt.innerHTML = `
                ${item.nama}
                <span style="float:right;font-size:11px;">
                    ${item.tarif ? `Rp ${item.tarif.toLocaleString()}` : ""}
                </span>
            `;
            opt.onclick = () => select(i);
            dropdown.appendChild(opt);
        });

        dropdown.style.display = data.length ? "block" : "none";
    }

    function select(i) {
        if (!items[i]) return;

        input.value = items[i].nama;
        input.dataset.tarif = items[i].tarif;
        input.dataset.tindakanId = items[i].id;
        dropdown.style.display = "none";

        const row = input.closest("tr");
        const qtyInput = row.querySelector(".qty-input");
        const tariff = Number(items[i].tarif);
        const qty = Number(qtyInput.value || 1);

        row.children[5].innerText = `Rp ${tariff.toLocaleString()}`;
        row.children[6].innerText = `Rp ${(tariff * qty).toLocaleString()}`;
        calculateTotalBiaya();

        qtyInput.focus();
        qtyInput.select();

        // === INSERT KE DB (DEFAULT QTY = 1) ===
        insertTindakan({
            kunjungan_id: currentKunjunganID,
            tindakan_id: items[i].id,
            tarif: tariff,
            qty: 1,
            row: row
        });
    }

    input.addEventListener("input", search);

    input.addEventListener("keydown", (e) => {
        if (dropdown.style.display !== "block") return;

        if (e.key === "ArrowDown") {
            currentIndex = Math.min(currentIndex + 1, items.length - 1);
            highlight();
            e.preventDefault();
        }

        if (e.key === "ArrowUp") {
            currentIndex = Math.max(currentIndex - 1, 0);
            highlight();
            e.preventDefault();
        }

        if (e.key === "Enter") {
            if (currentIndex >= 0) select(currentIndex);
            else if (items.length > 0) select(0);
            e.preventDefault();
        }
    });

    function highlight() {
        const opts = dropdown.querySelectorAll(".dropdown-item");
        opts.forEach(o => o.classList.remove("active"));
        if (opts[currentIndex]) {
            opts[currentIndex].classList.add("active");
            opts[currentIndex].scrollIntoView({ block: "nearest" });
        }
    }

    // klik di luar → tutup dropdown
    document.addEventListener("click", () => {
        dropdown.style.display = "none";
    });
}


async function insertTindakan(payload) {
    try {
        const row = payload.row;
        const tanggal = row.querySelector(".input-tgl")?.value;

        // 🔒 VALIDASI MINIMAL (aman, tidak ganggu API)
        if (!tanggal) {
            return Swal.fire({
                icon: "warning",
                title: "Tanggal kosong",
                text: "Tanggal tindakan wajib diisi",
                didOpen: () => {
                    document.querySelector(".swal2-container").style.zIndex = "99999";
                }
            });
        }

        const res = await fetch("/api/klinik/tindakan/insert", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                // ==================
                // DATA UTAMA
                // ==================
                kunjungan_id: payload.kunjungan_id,
                tindakan_id: payload.tindakan_id,
                qty: payload.qty,

                // ==================
                // METADATA WAJIB API
                // ==================
                ruangan_id: currentPasienMeta.ruanganid,
                instalasi_id: currentPasienMeta.instalasiid,
                dokter_id: currentPasienMeta.dokterid,
                cara_bayar_id: currentPasienMeta.carabayarid,
                penjamin_id: currentPasienMeta.penjaminid,
                kelas_pelayanan_id: currentPasienMeta.kelasid,
                tanggal: tanggal
            })
        });

        const data = await res.json();

        if (!data.success) {
            return Swal.fire({
                icon: "error",
                title: "Gagal menyimpan tindakan",
                text: data.msg || "Terjadi kesalahan",
                didOpen: () => {
                    document.querySelector(".swal2-container").style.zIndex = "99999";
                }
            });
        }

        
        // 🔥 SIMPAN DETAIL ID (UNTUK UPDATE QTY / DELETE)
        row.dataset.detailId = data.detail_id;
        console.log("DETAIL ID TINDAKAN:", data.detail_id);

        const jurnalRes = await fetch("/api/akuntansi/jurnal/piutang", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                source_table: "kunjungan_detail",
                source_id: data.detail_id,
                created_by: window.current_user || "SYSTEM"
            })
        });
        
        const jurnalData = await jurnalRes.json();
        
        console.log("RESPONS JURNAL PIUTANG:", jurnalRes.status, jurnalData);

        // =====================================================
        // BUAT JURNAL PIUTANG (SAMA SEPERTI AUTO CHARGE PENDAFTARAN)
        // =====================================================
        fetch("/api/akuntansi/jurnal/piutang", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                source_table: "kunjungan_detail",
                source_id: data.detail_id,
                created_by: window.current_user || "SYSTEM"
            })
        })
        .then(async res => {
            const jurnal = await res.json();
        
            if (!res.ok || !jurnal.success) {
                console.warn("⚠️ Gagal membuat jurnal PIUTANG tindakan:", jurnal);
                return;
            }
        
            console.log("✅ Jurnal PIUTANG tindakan berhasil dibuat:", jurnal);
        })
        .catch(err => {
            console.warn("⚠️ Error create jurnal PIUTANG:", err);
        });


    } catch (err) {
        console.error("insertTindakan error:", err);

        Swal.fire({
            icon: "error",
            title: "Error",
            text: "Tidak bisa menyimpan tindakan",
            didOpen: () => {
                document.querySelector(".swal2-container").style.zIndex = "99999";
            }
        });
    }
}

document.addEventListener("change", async (e) => {
    if (!e.target.classList.contains("qty-input")) return;

    const row = e.target.closest("tr");
    const detailId = row.dataset.detailId;
    const qty = Number(e.target.value);

    if (!detailId) return; // belum insert
    if (!qty || qty <= 0) return;

    const res = await fetch("/api/klinik/tindakan/update-qty", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            detail_id: detailId,
            qty: qty
        })
    });

    const json = await res.json();

    if (!json.success) {
        return Swal.fire({
            icon: "error",
            title: "Gagal Mengubah Qty",
            text: json.msg || "Perubahan tidak tersimpan",
            didOpen: () => {
                document.querySelector(".swal2-container").style.zIndex = "99999";
            }
        });
    }

    // update UI total
    const tarif = Number(
        row.querySelector(".input-tindakan")?.dataset?.tarif || 0
    );

    row.children[6].innerText =
        `Rp ${(tarif * qty).toLocaleString()}`;

    calculateTotalBiaya();
});
// ================= TINDAKAN TABLE INIT =================

document.querySelector('[data-tab="tabTindakan"]').addEventListener("click", () => {
    const tbody = document.getElementById("tbodyTindakan");

    if (tbody.dataset.locked === "1") return;

    // 🔥 SETUP AUTOCOMPLETE UNTUK BARIS YANG SUDAH ADA
    tbody.querySelectorAll(".input-tindakan").forEach(input => {
        if (!input.dataset.autocompleteBound) {
            setupSingleTindakanAutocomplete(input);
            input.dataset.autocompleteBound = "1";
        }
    });

    if (tbody.children.length <= 1) {
        tbody.innerHTML = "";
        addEmptyTindakanRow();
    }
});


// ================= JAM LOKAL WIB =================
function getLocalDateTime() {
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset()); 
    return now.toISOString().slice(0, 16);
}


function addEmptyTindakanRow() {
    const tbody = document.getElementById("tbodyTindakan");

    const now = getLocalDateTime();
    const dokterName = panelPasienDokter.innerText;

    const tr = document.createElement("tr");
    tr.dataset.paid = "0";
    tr.innerHTML = `
        <td style="text-align:center;">${tbody.children.length + 1}</td>
        <td><input type="datetime-local" class="input-tgl" value="${now}"></td>
        <td style="position:relative;">
            <div style="display:flex; gap:5px; align-items:center;">
                <input type="text" class="input-tindakan" placeholder="Nama tindakan..." style="flex:1;">
                <button type="button" class="bmhp-btn-lookup btn-open-tindakan-modal" title="Cari dari Daftar Tindakan">🔍</button>
            </div>
            <div class="autocomplete-dropdown" style="display:none;"></div>
        </td>
        <td><input type="text" class="input-dokter" value="${dokterName}"></td>
        <td><input type="number" class="input-qty qty-input" min="1" value="1"></td>
        <td class="text-right">-</td>
        <td class="text-right">-</td>
        <td style="text-align:center;"><button class="btn-del-row">🗑</button></td>
    `;

    tbody.appendChild(tr);

    setupSingleTindakanAutocomplete(tr.querySelector(".input-tindakan"));

    return tr; // ⬅ penting agar EnterQty bisa fokus ke baris baru
}





// ================= HITUNG TOTAL BIAYA =================
function calculateTotalBiaya() {
    let total = 0;
    document.querySelectorAll("#tbodyTindakan tr").forEach(tr => {
        const val = tr.children[6].innerText.replace(/\D/g, "");
        total += Number(val || 0);
    });

    document.getElementById("totalBiayaTindakan").innerText = total.toLocaleString();
}

function closePanelPeriksa() {
    panelPeriksa.classList.remove("show");
    setTimeout(() => panelPeriksa.classList.add("hidden"), 200);

    // RESET TINDAKAN & TOTAL
    document.getElementById("tbodyTindakan").innerHTML = "";
    document.getElementById("totalBiayaTindakan").innerText = "0";
}
async function loadTindakan(kunjunganId) {
    const res = await fetch(
        `/api/klinik/tindakan/list?kunjungan_id=${kunjunganId}`
    );
    const json = await res.json();

    const tbody = document.getElementById("tbodyTindakan");
    tbody.innerHTML = "";

    let total = 0;
    let kunjunganSudahDibayar = false;

    json.data.forEach((d, i) => {

        // 🔥 SATU-SATUNYA SUMBER STATUS BAYAR
        const isPaid = String(d.is_paid) === "1";

        // 🔒 GLOBAL LOCK KUNJUNGAN
        if (isPaid) {
            kunjunganSudahDibayar = true;
        }

        total += d.subtotal;

        // 🔒 QTY CELL
        const qtyCell = isPaid
            ? `
                <td class="qty-locked" title="Tindakan sudah dibayar">
                    ${d.qty}
                </td>
              `
            : `
                <td class="editable-qty"
                    data-detail-id="${d.detail_id}"
                    data-tarif="${d.harga}">
                    ${d.qty}
                </td>
              `;

        // 🗑 DELETE BUTTON
        const deleteCell = isPaid
            ? `<span title="Sudah dibayar">🔒</span>`
            : `<button class="btn-del-tindakan" data-id="${d.detail_id}">🗑</button>`;

        tbody.innerHTML += `
        <tr data-detail-id="${d.detail_id}"
            data-paid="${isPaid ? 1 : 0}">
            <td>${i + 1}</td>
            <td>${d.tanggal}</td>
            <td>${d.nama_tindakan}</td>
            <td>${d.dokter}</td>

            ${qtyCell}

            <td class="text-right">Rp ${d.harga.toLocaleString()}</td>
            <td class="text-right">Rp ${d.subtotal.toLocaleString()}</td>
            <td style="text-align:center;">
                ${deleteCell}
            </td>
        </tr>`;
    });

    document.getElementById("totalBiayaTindakan").innerText =
        total.toLocaleString();

    tbody.dataset.locked = kunjunganSudahDibayar ? "1" : "0";



    // 🔒 BARIS BARU HANYA JIKA BELUM ADA YANG PAID
    if (!kunjunganSudahDibayar) {
        addEmptyTindakanRow();
    }
}





function pad(num) {
    return num.toString().padStart(2, '0');
}

function getCurrentDateTime() {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} `
         + `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
async function deleteSOAP(id) {
    console.log("DELETE SOAP CLICKED, ID =", id);

    // ==============================
    // STEP 1 → CEK (PAKAI MODE CHECK)
    // ==============================
    let jsonCheck;

    try {
        const resCheck = await fetch(`/soap/delete/${id}?check=1`, {
            method: "DELETE"
        });
        jsonCheck = await resCheck.json();
    } catch (err) {
        console.error("Gagal cek status SOAP:", err);
        return Swal.fire({
            icon: "error",
            title: "Error",
            text: "Gagal cek status SOAP"
        });
    }

    if (jsonCheck.blocked) {
        return Swal.fire({
            icon: "error",
            title: "Tidak Bisa Dihapus",
            text: jsonCheck.msg || "SOAP tidak dapat dihapus"
        });
    }

    // ==============================
    // STEP 2 → KONFIRMASI
    // ==============================
    const confirmDlg = await Swal.fire({
        icon: "warning",
        title: "Hapus SOAP?",
        text: "SOAP akan dihapus permanen.",
        showCancelButton: true,
        confirmButtonText: "Hapus",
        cancelButtonText: "Batal",
        reverseButtons: true
    });

    if (!confirmDlg.isConfirmed) return;

    // ==============================
    // STEP 3 → DELETE BENERAN
    // ==============================
    let jsonDelete;

    try {
        const resDelete = await fetch(`/soap/delete/${id}`, {
            method: "DELETE"
        });
        jsonDelete = await resDelete.json();
    } catch (err) {
        console.error("Gagal hapus SOAP:", err);
        return Swal.fire({
            icon: "error",
            title: "Error",
            text: "Gagal menghapus SOAP"
        });
    }

    if (!jsonDelete.success) {
        return Swal.fire({
            icon: "error",
            title: "Gagal!",
            text: jsonDelete.msg || "Terjadi kesalahan."
        });
    }

    // ==============================
    // SUCCESS
    // ==============================
    Swal.fire({
        icon: "success",
        title: "Berhasil!",
        text: "SOAP berhasil dihapus."
    }).then(() => {
        loadSOAPHistory(currentKunjunganID);
    });
}

async function openSOAPViewer(kunjungan_id) {
    const popup = document.getElementById("viewSOAPPopup");
    const body = document.getElementById("viewSOAPBody");

    popup.classList.remove("hidden");
    body.innerHTML = "Loading...";

    try {
        const res = await fetch(`/api/soap/list/${kunjungan_id}`);
        const data = await res.json();

        if (!Array.isArray(data) || data.length === 0) {
            body.innerHTML = "<p style='text-align:center;'>Belum ada data SOAP</p>";
            return;
        }

        renderCPPTTable(body, data, {
            defaultCollapsed: false,
            onRefresh: () => openSOAPViewer(kunjungan_id),
            showPatientHeader: true
        });
    } catch (err) {
        console.error(err);
        body.innerHTML = "Gagal memuat data SOAP!";
    }
}




function formatSOAPDate(tanggal) {
    const d = new Date(tanggal);
    return d.toLocaleString("id-ID", {
        day: "2-digit",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

function toInputDateTimeLocal(tanggal) {
    if (!tanggal) return "";
    const d = new Date(tanggal);
    return d.toISOString().slice(0, 16);
}
async function editSOAP(id) {

    // ==============================
    // 🔥 CEK KE BACKEND (SAMA PERSIS KAYAK DELETE)
    // ==============================
    let jsonCheck;

    try {
        const resCheck = await fetch(`/api/soap/check-edit/${id}`);
        jsonCheck = await resCheck.json();

        console.log("CHECK EDIT:", jsonCheck);

    } catch (err) {
        console.error("Gagal cek status SOAP:", err);
        return Swal.fire({
            icon: "error",
            title: "Error",
            text: "Gagal cek status SOAP"
        });
    }

    // 🔥 BLOCK
    if (jsonCheck.blocked) {
        return Swal.fire({
            icon: "error",
            title: "Tidak Bisa Edit",
            text: jsonCheck.msg || "SOAP tidak dapat diedit"
        });
    }

    // ==============================
    // 🔥 LANJUT EDIT
    // ==============================
    console.log("EDIT SOAP =", id);
    editingSoapId = id;

    const popup = popupSOAP;
    const body = popupSOAPBody;

    // 🔥 reset template
    body.innerHTML = SOAP_TEMPLATE;

    // tombol
    document.getElementById("btnSaveSOAP").classList.add("hidden");
    document.getElementById("btnUpdateSOAP").classList.remove("hidden");

    popup.classList.remove("hidden");
    popup.style.display = "flex";
    document.body.style.overflow = "hidden";

    // ================= INIT UI =================
    initAlergiToggle(body);
    setupSOAPAutocomplete(body);
    setupObatAutocomplete(body);
    setupPemeriksaanFisikNavigation(body);
    setupPemeriksaanFisikCustomFlow(body);
    setupLabAutocomplete(body);
    initLabListPopup(body);
    initCollapsibleSOAP();

    await loadKesadaranFisik();

    // ================= LOAD DATA =================
    const res = await fetch(`/api/soap/detail/${id}`);
    const data = await res.json();

    // ================= 🔥 FIX LOCK =================
    resepLocked = data.resep_sudah_proses === true;

    if (data.lab && data.lab.length > 0) {
        const LOCK_STATUS = ["SELESAI", "VERIFIKASI"];
        labLocked = data.lab.some(l => LOCK_STATUS.includes(l.status_antrian));
    } else {
        labLocked = false;
    }

    console.log("RESEP LOCK =", resepLocked);
    console.log("LAB LOCK =", labLocked);
    console.log("LAB DATA:", data.lab);
    console.log("DATA EDIT:", data);

    const set = (sel, val) => {
        const el = document.querySelector(sel);
        if (!el) return;
        el.value = (val === null || val === undefined) ? "" : val;
    };

    // ================= HEADER =================
    set("#inputTanggalSOAP", toInputDateTimeLocal(data.tanggal_soap));
    loadPPADropdown(data.ppa_pegawai_id);
    set("#inputAnamnesa", data.anamnesa);
    set("#inputAlergiObat", data.alergi_obat);
    set("#inputAlergiMakanan", data.alergi_makanan);

    // ================= EDUKASI =================
    set("#inputInstruksiEdukasi", data.instruksi_edukasi);

    // ================= VERIFIKASI =================
    const chkVdEdit = document.getElementById("chkVerifDokter");
    const chkVpEdit = document.getElementById("chkVerifPerawat");
    if (chkVdEdit) chkVdEdit.checked = !!data.verifikasi_dokter;
    if (chkVpEdit) chkVpEdit.checked = !!data.verifikasi_perawat;
    populateSOAPContextBar();
    syncSOAPVerifStyles();
    setTimeout(updateSOAPSectionBadges, 150);

    // ================= FISIK =================
    if (data.fisik) {
        const f = data.fisik;

        set("#inputTD_Sistolik", f.td_sistolik);
        set("#inputTD_Diastolik", f.td_diastolik);
        set("#inputNadi", f.nadi);
        set("#inputRR", f.rr);
        set("#inputSuhu", f.suhu);
        set("#inputBB", f.bb);
        set("#inputTB", f.tb);
        set("#inputCatatanFisik", f.catatan_fisik);

        set("#inputKesadaran", f.kesadaran_fisik_id);
        set("#inputGCS_E", f.gcs_e);
        set("#inputGCS_V", f.gcs_v);
        set("#inputGCS_M", f.gcs_m);
        set("#inputSaturasi", f.saturasi);
        set("#inputSkalaNyeri", f.skala_nyeri);

        if (f.imt != null) {
            set("#inputIMT", Number(f.imt).toFixed(2).replace(".", ","));
        }

        hitungIMT();
    }

    // ================= DIAGNOSA =================
    diagnosa10List = data.diagnosa10 || [];
    diagnosa9List  = data.diagnosa9  || [];
    renderDiagnosaTables();

    // ================= RESEP =================
    resepList = (data.resep || []).map(r => ({
        detail_id: r.detail_id,
        id: r.id,
        nama: r.nama,
        qty: r.qty,
        signa: r.signa
    }));
    renderResep();

    // ================= LAB =================
    orderLabList = (data.lab || []).map(l => ({
        detail_id: l.detail_id,
        id: l.pemeriksaan_lab_id,
        pemeriksaan_lab_id: l.pemeriksaan_lab_id,
        kelompok: l.kelompok,
        nama: l.nama,
        tarif: l.tarif,
        qty: l.qty || 1,
        catatan: l.catatan || ""
    }));

    renderOrderLab();

    // ================= LOCK UI =================
    setTimeout(() => {
        if (resepLocked) lockResepUI();
        if (labLocked) lockLabUI();
    }, 100);

    // ================= AUTO OPEN =================
    setTimeout(() => {
        autoOpenAllSectionIfFilled();
    }, 300);

    // ================= UPDATE BUTTON =================
    document.getElementById("btnUpdateSOAP").onclick = updateSOAP;
}


function lockResepUI() {
    document.querySelector("#inputNamaObat").disabled = true;
    document.querySelector("#inputJumlahObat").disabled = true;
    document.querySelector("#inputDosis").disabled = true;

    document.querySelectorAll("#tableResepBody .btn-hapus-row")
        .forEach(btn => btn.disabled = true);
}

function lockLabUI() {
    const input = document.querySelector("#inputPemeriksaanLab");
    if (input) input.disabled = true;

    document.querySelectorAll("#tableLab .btn-hapus-row")
        .forEach(btn => btn.disabled = true);
}

async function deleteResep(detail_id, index) {

    // 1️⃣ Jika resep baru (belum tersimpan di DB)
    if (!detail_id) {
        resepList.splice(index, 1);
        return renderResep();
    }

    // 2️⃣ Cek ke backend apakah resep boleh dihapus
    const check = await fetch(`/api/soap/resep/check/${detail_id}`);
    const js = await check.json();

    if (js.blocked) {
        return Swal.fire({
            icon: "error",
            title: "Tidak Bisa Dihapus",
            text: js.msg,
            didOpen: () => {
                document.querySelector(".swal2-container").style.zIndex = "99999";
            }
        });
    }

    // 3️⃣ Konfirmasi hapus
    const ok = await Swal.fire({
        icon: "warning",
        title: "Hapus Resep?",
        text: "Resep ini akan dihapus permanen.",
        showCancelButton: true,
        confirmButtonText: "Hapus",
        cancelButtonText: "Batal",
        reverseButtons: true,
        didOpen: () => {
            document.querySelector(".swal2-container").style.zIndex = "99999";
        }
    });

    if (!ok.isConfirmed) return;

    // 4️⃣ Lanjut hapus di backend
    const res = await fetch(`/api/soap/resep/delete/${detail_id}`, {
        method: "DELETE"
    });

    const json = await res.json();

    if (!json.success) {
        return Swal.fire({
            icon: "error",
            title: "Gagal Menghapus",
            text: json.msg,
            didOpen: () => {
                document.querySelector(".swal2-container").style.zIndex = "99999";
            }
        });
    }

    // 5️⃣ Notifikasi sukses
    await Swal.fire({
        icon: "success",
        title: "Berhasil",
        text: "Resep berhasil dihapus.",
        didOpen: () => {
            document.querySelector(".swal2-container").style.zIndex = "99999";
        }
    });

    // 6️⃣ Hapus dari list lokal dan render ulang
    resepList.splice(index, 1);
    renderResep();
}

async function updateSOAP() {

    if (!editingSoapId) return;

    function toNullIfEmpty(val) {
        return val === "" ? null : val;
    }

    const current10 = JSON.stringify(
        [...diagnosa10List].sort((a,b)=>a.id-b.id)
    );

    const current9 = JSON.stringify(
        [...diagnosa9List].sort((a,b)=>a.id-b.id)
    );

    const isDiagnosa10Changed = current10 !== initialDiagnosa10;
    const isDiagnosa9Changed  = current9 !== initialDiagnosa9;

    hitungIMT(); // 🔥 WAJIB TAMBAH INI
    console.log("IMT FINAL =", document.getElementById("inputIMT")?.value);

    const payload = {
        soap_id: editingSoapId,
        ppa_pegawai_id: document.getElementById("inputPPAPegawai")?.value || null,

        tanggal_soap: document.getElementById("inputTanggalSOAP").value,
        anamnesa: buildCombinedAnamnesa(),

        alergi_obat: document.getElementById("inputAlergiObat").value,
        alergi_makanan: document.getElementById("inputAlergiMakanan").value,

        // 🔵 EDUKASI
        instruksi_edukasi:
            document.getElementById("inputInstruksiEdukasi")?.value || null,

        fisik: {

            // 🔵 FIELD BARU
            kesadaran_fisik_id: toNullIfEmpty(
                document.getElementById("inputKesadaran")?.value
            ),

            gcs_e: toNullIfEmpty(
                document.getElementById("inputGCS_E")?.value
            ),

            gcs_v: toNullIfEmpty(
                document.getElementById("inputGCS_V")?.value
            ),

            gcs_m: toNullIfEmpty(
                document.getElementById("inputGCS_M")?.value
            ),

            saturasi: toNullIfEmpty(
                document.getElementById("inputSaturasi")?.value
            ),

            skala_nyeri: toNullIfEmpty(
                document.getElementById("inputSkalaNyeri")?.value
            ),

            imt: toNullIfEmpty(
                document.getElementById("inputIMT")?.value
            ),

            // 🔵 FIELD LAMA
            td_sistolik: toNullIfEmpty(
                document.getElementById("inputTD_Sistolik").value
            ),

            td_diastolik: toNullIfEmpty(
                document.getElementById("inputTD_Diastolik").value
            ),

            nadi: toNullIfEmpty(
                document.getElementById("inputNadi").value
            ),

            rr: toNullIfEmpty(
                document.getElementById("inputRR").value
            ),

            suhu: toNullIfEmpty(
                document.getElementById("inputSuhu").value
            ),

            bb: toNullIfEmpty(
                document.getElementById("inputBB").value
            ),

            tb: toNullIfEmpty(
                document.getElementById("inputTB").value
            ),

            catatan_fisik:
                document.getElementById("inputCatatanFisik").value || null
        },

        diagnosa10: isDiagnosa10Changed ? diagnosa10List : [],
        diagnosa9:  isDiagnosa9Changed  ? diagnosa9List  : [],

        resep: resepList,

        orderLabList: orderLabList,
        verifikasi_dokter: document.getElementById("chkVerifDokter")?.checked || false,
        verifikasi_perawat: document.getElementById("chkVerifPerawat")?.checked || false
    };

    const res = await fetch(`/api/soap/update/${editingSoapId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
    });

    const json = await res.json();

    if (!json.success) {
        return Swal.fire("Gagal!", json.msg, "error");
    }

    await Swal.fire({
        icon: "success",
        title: "Berhasil",
        text: "SOAP berhasil diperbarui",
        didOpen: () => {
            document.querySelector('.swal2-container').style.zIndex = '99999';
        }
    });

    popupSOAP.classList.add("hidden");
    popupSOAP.style.display = "none";
    document.body.style.overflow = "auto";

    loadSOAPHistory(currentKunjunganID);
}

function kirimMasukPemeriksaan(kunjungan_id) {
    if (!kunjungan_id) return;

    fetch("/api/klinik/kunjungan/masuk_pemeriksaan", {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            kunjungan_id: kunjungan_id
        })
    })
    .then(res => res.json())
    .then(resp => {
        if (!resp.success) {
            console.warn("SATUSEHAT masuk pemeriksaan gagal:", resp.msg);
        }
    })
    .catch(err => {
        console.error("Error kirim masuk pemeriksaan:", err);
    });
}

function renderRiwayatItem(item) {
  return `
    <div class="soap-card riwayat-card"
         onclick="openRiwayatSOAP(${item.kunjungan_id})">

      <div>
        📅 ${item.nomor_kunjungan} |
        ${item.tanggal} |
        ${item.ruangan} |
        👨‍⚕️ ${item.dokter || "-"}
      </div>

      <div>
        <strong>Diagnosa:</strong> ${item.diagnosa || "-"}
      </div>

      <div style="margin-top:6px;color:#16a34a;">
        Klik untuk lihat SOAP
      </div>
    </div>
  `;
}




function closeRiwayatPopup() {
  const popup = document.getElementById("popupRiwayat");
  popup?.classList.add("hidden");

  // kalau SOAP tidak terbuka, baru buka scroll
  if (document.getElementById("popupSOAP")?.classList.contains("hidden")) {
    document.body.style.overflow = "auto";
  }
}


document.addEventListener("keydown", e => {
  if (e.key === "Escape") {
    document.getElementById("popupRiwayat")?.classList.add("hidden");
  }
});



let _riwayatAllVisits = [];

function renderRiwayatEmpty(container, message, subtext) {
  container.innerHTML = `
    <div class="riwayat-empty-card">
      <div class="empty-icon">🩺</div>
      <strong style="font-size:14.5px; color:#102A43;">${message}</strong>
      <span style="font-size:12.5px; color:#64748B; max-width:420px;">${subtext}</span>
    </div>
  `;
}

function renderRiwayatCards() {
  const container = document.getElementById("riwayatContainer");
  if (!container) return;

  const ruangVal = document.getElementById("riwayatFilterRuangan")?.value || "";
  const periodeDays = Number(document.getElementById("riwayatFilterPeriode")?.value || 0);
  const keyword = (document.getElementById("riwayatFilterSearch")?.value || "").trim().toLowerCase();

  let cutoffDate = null;
  if (periodeDays > 0) {
    cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - periodeDays);
  }

  const filtered = _riwayatAllVisits.filter(k => {
    if (ruangVal && k.ruangan !== ruangVal) return false;
    if (cutoffDate && k.tanggal_iso) {
      const d = new Date(k.tanggal_iso);
      if (!isNaN(d) && d < cutoffDate) return false;
    }
    if (keyword) {
      const diagText = (k.diagnosa_list || []).map(x => `${x.kode} ${x.nama}`).join(" ");
      const s = k.soap_summary || {};
      const hay = `${k.nomor_kunjungan} ${k.ruangan} ${k.dokter} ${diagText} ${s.anamnesa || ""} ${s.catatan_fisik || ""} ${s.instruksi || ""}`.toLowerCase();
      if (!hay.includes(keyword)) return false;
    }
    return true;
  });

  if (!filtered.length) {
    const hasAnyPrev = _riwayatAllVisits.some(k => !k.is_current);
    renderRiwayatEmpty(
      container,
      hasAnyPrev ? "Tidak ada riwayat sesuai filter" : "Pasien Baru — Belum Ada Riwayat Kunjungan Sebelumnya",
      hasAnyPrev
        ? "Coba ubah filter ruangan, rentang waktu, atau kata kunci pencarian."
        : "Ini adalah kunjungan pertama pasien yang tercatat di sistem. Ringkasan kunjungan akan tampil di sini pada kunjungan berikutnya."
    );
    return;
  }

  container.innerHTML = filtered.map(k => {
    const s = k.soap_summary || {};
    const diags = k.diagnosa_list || [];
    const tindakans = k.tindakan_list || [];
    const hasSoap = k.ada_soap !== false;

    const diagHtml = diags.length
      ? diags.map(d => `<span class="riwayat-diag-chip">${d.kode} · ${d.nama}</span>`).join("")
      : `<span style="color:#94A3B8;">Belum ada diagnosa ICD-10</span>`;

    const soapHtml = hasSoap
      ? `
        <div class="riwayat-soap-grid">
          <div class="riwayat-soap-cell">
            <small>Keluhan (S)</small>
            <span>${(s.anamnesa || "-").slice(0, 140)}</span>
          </div>
          <div class="riwayat-soap-cell">
            <small>Pemeriksaan (O)</small>
            <span>${([s.vital, s.catatan_fisik].filter(Boolean).join(" • ") || "-").slice(0, 140)}</span>
          </div>
          <div class="riwayat-soap-cell">
            <small>Rencana / Terapi (P)</small>
            <span>${(s.instruksi || "-").slice(0, 140)}</span>
          </div>
        </div>
      `
      : `<div style="font-size:12px; color:#94A3B8; font-style:italic;">Belum ada catatan SOAP / CPPT pada kunjungan ini.</div>`;

    const pills = [];
    if (tindakans.length) {
      pills.push(`<span class="riwayat-info-pill pill-green">🩺 Tindakan: ${tindakans.slice(0, 3).join(", ")}${tindakans.length > 3 ? ` +${tindakans.length - 3}` : ""}</span>`);
    }
    if (k.resep_count > 0) pills.push(`<span class="riwayat-info-pill pill-amber">💊 Resep (${k.resep_count} item)</span>`);
    if (k.has_lab) pills.push(`<span class="riwayat-info-pill">🧪 Order Lab</span>`);
    if (k.has_rad) pills.push(`<span class="riwayat-info-pill">🩻 Order Radiologi</span>`);

    return `
      <div class="kunjungan-group riwayat-visit-card ${k.is_current ? "is-current" : ""}" data-kunjungan-id="${k.kunjungan_id}">
        <div class="riwayat-card-head">
          <div class="riwayat-card-meta">
            <span class="riwayat-badge-no">${k.nomor_kunjungan || `#${k.kunjungan_id}`}</span>
            <span>📅 ${k.tanggal}</span>
            <span class="riwayat-badge-poli">${k.ruangan || "-"}</span>
            <span>👨‍⚕️ ${k.dokter || "-"}</span>
            <span>💳 ${k.cara_bayar || "-"}${k.penjamin && k.penjamin !== "-" ? ` (${k.penjamin})` : ""}</span>
          </div>
          <span class="${k.is_current ? "riwayat-badge-current" : "riwayat-badge-prev"}">
            ${k.is_current ? "Kunjungan Aktif" : "Kunjungan Sebelumnya"}
          </span>
        </div>

        <div class="riwayat-card-body">
          <div class="riwayat-diag-row">
            <strong style="font-size:12px; color:#475569;">Diagnosa:</strong>
            ${diagHtml}
          </div>
          ${soapHtml}
          ${pills.length ? `<div class="riwayat-pills-row">${pills.join("")}</div>` : ""}
        </div>

        <div class="riwayat-card-actions">
          <button type="button" class="btn-riwayat-detail kunjungan-header" aria-expanded="false" onclick="toggleRiwayatKunjungan(this)">
            👁 Lihat Detail
          </button>
          ${!k.is_current && hasSoap ? `
            <button type="button" class="btn-riwayat-copy" onclick="copyRiwayatToCurrentSOAP(${k.kunjungan_id})">
              📋 Salin ke SOAP
            </button>
          ` : ""}
        </div>

        <div class="kunjungan-soap-list" hidden data-loaded="false" data-kunjungan-id="${k.kunjungan_id}" style="padding:0 14px 12px 14px;">
          ${!hasSoap ? "<p style='color:#64748B; font-size:12px;'>Tidak ada data SOAP</p>" : ""}
        </div>
      </div>
    `;
  }).join("");
}

async function copyRiwayatToCurrentSOAP(sourceKunjunganId) {
  const visit = _riwayatAllVisits.find(v => String(v.kunjungan_id) === String(sourceKunjunganId));
  if (!visit) return;
  const s = visit.soap_summary || {};

  closeRiwayatPopup();
  document.querySelector('.tab-btn[data-tab="tabCatatan"]')?.click();

  const soapModal = document.getElementById("popupSOAP");
  const addBtn = document.getElementById("btnAddSOAP");
  if (soapModal && soapModal.classList.contains("hidden") && addBtn && typeof addBtn.onclick === "function") {
    await addBtn.onclick();
  }

  const anamEl = document.getElementById("inputAnamnesa");
  const fisikEl = document.getElementById("inputCatatanFisik");
  const instEl = document.getElementById("inputInstruksiEdukasi");

  if (anamEl && s.anamnesa) {
    anamEl.value = anamEl.value ? `${anamEl.value.trim()}\n${s.anamnesa}` : s.anamnesa;
    anamEl.dispatchEvent(new Event("input", { bubbles: true }));
  }
  if (fisikEl && s.catatan_fisik) {
    fisikEl.value = fisikEl.value ? `${fisikEl.value.trim()}\n${s.catatan_fisik}` : s.catatan_fisik;
    fisikEl.dispatchEvent(new Event("input", { bubbles: true }));
  }
  if (instEl && s.instruksi) {
    instEl.value = instEl.value ? `${instEl.value.trim()}\n${s.instruksi}` : s.instruksi;
    instEl.dispatchEvent(new Event("input", { bubbles: true }));
  }

  Swal.fire({
    icon: "success",
    title: "Tersalin ke CPPT",
    text: `Ringkasan dari ${visit.nomor_kunjungan} disalin ke Form CPPT kunjungan aktif.`,
    timer: 1800,
    showConfirmButton: false
  });
}

async function openRiwayatPopup(pasienId, excludeCurrent = true) {
  const popup = document.getElementById("popupRiwayat");
  const container = document.getElementById("riwayatContainer");
  const filterBar = document.getElementById("riwayatFilterBar");
  const subHeader = document.getElementById("riwayatSubHeader");

  popup.classList.remove("hidden");
  if (filterBar) filterBar.classList.add("hidden");
  if (subHeader) subHeader.textContent = "";
  container.innerHTML = "<p style='padding:16px;'>Memuat riwayat kunjungan...</p>";

  try {
    const url = currentKunjunganID
      ? `/api/klinik/pasien/${pasienId}/riwayat?current_kunjungan_id=${currentKunjunganID}`
      : `/api/klinik/pasien/${pasienId}/riwayat`;

    const res = await fetch(url);
    if (!res.ok) throw new Error("Gagal mengambil riwayat kunjungan");

    const allVisits = await res.json();
    if (!Array.isArray(allVisits) || !allVisits.length) {
      _riwayatAllVisits = [];
      renderRiwayatEmpty(
        container,
        "Pasien Baru — Belum Ada Riwayat Kunjungan",
        "Belum ada catatan kunjungan sebelumnya untuk pasien ini."
      );
      return;
    }

    _riwayatAllVisits = excludeCurrent ? allVisits.filter(v => !v.is_current) : allVisits;
    const activeVisit = allVisits.find(v => v.is_current);
    const prevCount = allVisits.filter(v => !v.is_current).length;

    if (subHeader) {
      subHeader.textContent = activeVisit
        ? `Kunjungan Aktif: ${activeVisit.nomor_kunjungan} (${activeVisit.ruangan}) • ${prevCount} kunjungan sebelumnya`
        : `${prevCount} riwayat kunjungan tercatat`;
    }

    if (!_riwayatAllVisits.length) {
      renderRiwayatEmpty(
        container,
        "Belum Ada Riwayat Kunjungan Sebelumnya",
        activeVisit
          ? `Kunjungan aktif saat ini (${activeVisit.nomor_kunjungan}) adalah kunjungan pertama pasien ini.`
          : "Pasien baru pertama kali berkunjung."
      );
      return;
    }

    if (filterBar) {
      filterBar.classList.remove("hidden");
      const ruangSel = document.getElementById("riwayatFilterRuangan");
      if (ruangSel) {
        const unikRuangan = [...new Set(_riwayatAllVisits.map(v => v.ruangan).filter(Boolean))];
        ruangSel.innerHTML = `<option value="">Semua Ruangan / Unit</option>` +
          unikRuangan.map(r => `<option value="${r}">${r}</option>`).join("");
        ruangSel.onchange = renderRiwayatCards;
      }
      const perSel = document.getElementById("riwayatFilterPeriode");
      if (perSel) {
        perSel.value = "";
        perSel.onchange = renderRiwayatCards;
      }
      const srchEl = document.getElementById("riwayatFilterSearch");
      if (srchEl) {
        srchEl.value = "";
        srchEl.oninput = renderRiwayatCards;
      }
    }

    renderRiwayatCards();
  } catch (e) {
    console.error("RIWAYAT KUNJUNGAN ERROR:", e);
    container.innerHTML = "<p style='padding:16px; color:#dc2626;'>Gagal memuat riwayat kunjungan.</p>";
  }
}
async function toggleRiwayatKunjungan(header, forceLoad = false) {
  const group = header.closest(".kunjungan-group");
  const list = group?.querySelector(".kunjungan-soap-list");

  if (!group || !list) return;

  const sedangTerbuka = !list.hidden;

  if (!forceLoad && sedangTerbuka) {
    list.hidden = true;
    header.setAttribute("aria-expanded", "false");

    const icon = header.querySelector(".riwayat-toggle-icon");
    if (icon) icon.textContent = "▶";

    return;
  }

  list.hidden = false;
  header.setAttribute("aria-expanded", "true");

  const icon = header.querySelector(".riwayat-toggle-icon");
  if (icon) icon.textContent = "▼";

  // Jika sudah pernah dimuat, tidak perlu memanggil API lagi.
  if (list.dataset.loaded === "true") return;

  // Cegah request ganda saat diklik berkali-kali.
  if (list.dataset.loading === "true") return;

  list.dataset.loading = "true";
  list.innerHTML = "<p>Memuat detail SOAP...</p>";

  try {
    const kunjunganId = list.dataset.kunjunganId;

    const soapRes = await fetch(`/api/soap/list/${kunjunganId}`);
    if (!soapRes.ok) {
      throw new Error("Gagal mengambil detail SOAP");
    }

    const soaps = await soapRes.json();

    if (!Array.isArray(soaps) || !soaps.length) {
      list.innerHTML = "<p>Tidak ada data SOAP</p>";
      list.dataset.loaded = "true";
      return;
    }

    // Render seluruh SOAP dalam kunjungan.
    list.innerHTML = soaps.map(soap => `
      <div class="riwayat-soap-card">
        ${renderSOAPFull(soap)}
      </div>
    `).join("");

    // ==========================================
    // LOAD LAB
    // ==========================================
    const labElements = list.querySelectorAll(".soap-lab");

    await Promise.all(
      Array.from(labElements).map(el => {
        const soapId = el.dataset.soapId;

        return soapId
          ? loadLabBySOAP(el, soapId)
          : Promise.resolve();
      })
    );

    // ==========================================
    // LOAD RADIOLOGI
    // ==========================================
    const radiologiElements = list.querySelectorAll(".soap-radiologi");

    await Promise.all(
      Array.from(radiologiElements).map(el => {
        const soapId = el.dataset.soapId;

        return soapId
          ? loadRadiologiBySOAP(el, soapId)
          : Promise.resolve();
      })
    );

    list.dataset.loaded = "true";

  } catch (e) {
    console.error("SOAP RIWAYAT ERROR:", e);

    list.innerHTML = `
      <p>Gagal memuat detail SOAP.</p>
      <button type="button"
              onclick="toggleRiwayatKunjungan(
                this.closest('.kunjungan-group').querySelector('.kunjungan-header'),
                true
              )">
        Coba lagi
      </button>
    `;

  } finally {
    list.dataset.loading = "false";
  }
}


async function toggleRiwayatSOAP(header) {
    const grup = header.closest(".kunjungan-group");
    if (!grup) return;

    const daftarSOAP = grup.querySelector(".kunjungan-soap-list");
    const toggle = header.querySelector(".kunjungan-toggle");
    const sedangTerbuka = daftarSOAP.style.display !== "none";

    if (sedangTerbuka) {
        daftarSOAP.style.display = "none";
        header.setAttribute("aria-expanded", "false");

        if (toggle) toggle.textContent = "▶";
        return;
    }

    daftarSOAP.style.display = "block";
    header.setAttribute("aria-expanded", "true");

    if (toggle) toggle.textContent = "▼";

    // Jangan mengambil ulang SOAP jika sudah pernah dimuat.
    if (grup.dataset.loaded === "true") return;

    await loadDetailRiwayatSOAP(grup);
}

async function loadDetailRiwayatSOAP(grup) {
    const kunjunganId = grup.dataset.kunjunganId;
    const daftarSOAP = grup.querySelector(".kunjungan-soap-list");

    if (!kunjunganId || !daftarSOAP) return;

    if (grup.dataset.loaded === "true") return;

    daftarSOAP.innerHTML = "<p>Memuat SOAP...</p>";

    try {
        const res = await fetch(`/api/soap/list/${kunjunganId}`);

        if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
        }

        const soaps = await res.json();

        if (!Array.isArray(soaps) || soaps.length === 0) {
            daftarSOAP.innerHTML = "<p>Tidak ada data SOAP.</p>";
            grup.dataset.loaded = "true";
            return;
        }

        // Render seluruh SOAP
        daftarSOAP.innerHTML = soaps.map(soap => `
            <div class="riwayat-soap-card">
                ${renderSOAPFull(soap)}
            </div>
        `).join("");

        // Tandai sudah dimuat
        grup.dataset.loaded = "true";

        // =========================
        // LOAD LAB
        // =========================
        const elemenLab = daftarSOAP.querySelectorAll(".soap-lab");

        await Promise.all(
            Array.from(elemenLab).map(el => {
                const soapId = el.dataset.soapId;

                if (!soapId) return Promise.resolve();

                return loadLabBySOAP(el, soapId);
            })
        );

        // =========================
        // LOAD RADIOLOGI
        // =========================
        const elemenRadiologi = daftarSOAP.querySelectorAll(".soap-radiologi");

        await Promise.all(
            Array.from(elemenRadiologi).map(el => {
                const soapId = el.dataset.soapId;

                if (!soapId) return Promise.resolve();

                return loadRadiologiBySOAP(el, soapId);
            })
        );

    } catch (err) {
        console.error("SOAP LOAD ERROR:", err);

        daftarSOAP.innerHTML = `
            <p>Gagal memuat SOAP.
                <button type="button"
                        onclick="retryDetailRiwayatSOAP(this)">
                    Coba lagi
                </button>
            </p>
        `;
    }
}


async function retryDetailRiwayatSOAP(button) {
    const grup = button.closest(".kunjungan-group");
    if (!grup) return;

    grup.dataset.loaded = "false";
    await loadDetailRiwayatSOAP(grup);
}


function renderSOAPDetail(list) {
  const body = document.getElementById("viewSOAPBody");

  body.innerHTML = list.map(item => {

    const f = item.fisik || {};
    const kiri = [];
    const kanan = [];
    
    // ================= LEFT =================
    if (f.td_sistolik != null && f.td_diastolik != null)
      kiri.push(`TD: ${f.td_sistolik}/${f.td_diastolik}`);
    
    if (f.nadi != null) kiri.push(`Nadi: ${f.nadi}`);
    if (f.rr != null) kiri.push(`RR: ${f.rr}`);
    
    if (f.bb != null && f.tb != null)
      kiri.push(`BB/TB: ${f.bb}/${f.tb}`);
    
    if (f.kesadaran_nama)
      kiri.push(`Kesadaran: ${f.kesadaran_nama}`);
    
    if (f.gcs_e || f.gcs_v || f.gcs_m)
      kiri.push(`GCS: E${f.gcs_e || "-"} V${f.gcs_v || "-"} M${f.gcs_m || "-"}`);
    
    
    // ================= RIGHT =================
    if (f.saturasi != null)
      kanan.push(`Saturasi: ${f.saturasi}%`);
    
    if (f.skala_nyeri != null)
      kanan.push(`Skala Nyeri: ${f.skala_nyeri}`);
    
    if (f.suhu != null)
      kanan.push(`Suhu: ${Number(f.suhu).toFixed(2).replace(".", ",")}`);
    
    if (f.imt != null)
      kanan.push(`IMT: ${Number(f.imt).toFixed(2).replace(".", ",")}`);

    return `
      <div class="soap-card">

        <strong>
          SOAP - ${item.ruangan} -
          ${new Date(item.tanggal).toLocaleString("id-ID")}
        </strong>

        ${item.anamnesa ? `
          <div class="soap-text">
            <strong>Anamnesa:</strong><br>
            ${item.anamnesa}
          </div>
        ` : ""}

        ${(kiri.length || kanan.length) ? `
          <div class="soap-section">
            <strong>Pemeriksaan Fisik:</strong>

            <div class="soap-fisik-grid">
              <div class="fisik-col">
                ${kiri.join("<br>")}
              </div>
              <div class="fisik-col">
                ${kanan.join("<br>")}
              </div>
            </div>
          </div>
        ` : ""}

        ${f.catatan_fisik ? `
          <div class="soap-text">
            <em>Keterangan Fisik:</em><br>
            ${f.catatan_fisik}
          </div>
        ` : ""}

        ${item.resep?.length ? `
          <div class="soap-section">
            <strong>Resep:</strong>

            ${item.resep_sudah_proses ? `
              <span class="badge-farmasi">
                <span class="icon">✔</span>
                Sudah Di Verifikasi Farmasi (${item.no_penjualan})
              </span>
            ` : ""}

            <br>

            ${item.resep.map(r => {

              if (!r.is_racikan) {
                return `<div>• ${r.nama} ${r.qty} (${r.signa})</div>`;
              }

              return `
                <div>
                  • <strong>${r.nama}</strong> ${r.qty} (${r.signa})
                </div>
                <div style="margin-left:20px;">
                  ${r.items.map(i =>
                    `<div>- ${i.nama} ${i.qty}</div>`
                  ).join("")}
                </div>
              `;
            }).join("")}

          </div>
        ` : ""}

        <!-- 🔥 LAB -->
        <div class="soap-section soap-lab"
             data-soap-id="${item.soap_id}">
        </div>

        <div class="soap-section soap-radiologi"
             data-soap-id="${item.soap_id}">
        </div>

        ${item.instruksi_edukasi?.trim() ? `
          <div class="soap-section">
            <strong>Instruksi / Edukasi:</strong><br>
            ${item.instruksi_edukasi.replace(/\n/g,"<br>")}
          </div>
        ` : ""}

      </div>
    `;
  }).join("");

  // 🔥 load LAB setelah render
  list.forEach(item => {
    loadLabBySOAP(item.soap_id);
  });
}



function formatSOAPDate(tanggal) {
  const d = new Date(tanggal);
  return d.toLocaleString("id-ID", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function showViewSOAPPopup() {
  document.getElementById("viewSOAPPopup")
    .classList.remove("hidden");
}
function renderSOAPFull(item) {
  const f = item.fisik || {};

  const kiri = [];
  const kanan = [];

  // ================= LEFT =================
  if (f.td_sistolik && f.td_diastolik)
    kiri.push(`TD : ${f.td_sistolik}/${f.td_diastolik}`);

  if (f.nadi) kiri.push(`Nadi : ${f.nadi}`);
  if (f.rr) kiri.push(`RR : ${f.rr}`);

  if (f.bb) kiri.push(`BB : ${f.bb}`);
  if (f.tb) kiri.push(`TB : ${f.tb}`);

  if (f.kesadaran_nama)
    kiri.push(`Kesadaran : ${f.kesadaran_nama}`);

  if (f.gcs_e || f.gcs_v || f.gcs_m) {
    kiri.push(
      `GCS : E ${f.gcs_e || "-"} V ${f.gcs_v || "-"} M ${f.gcs_m || "-"}`
    );
  }

  // ================= RIGHT =================
  if (f.saturasi)
    kanan.push(`Saturasi : ${f.saturasi}%`);

  if (f.skala_nyeri)
    kanan.push(`Skala Nyeri : ${f.skala_nyeri}`);

  if (f.suhu) {
    kanan.push(
      `Suhu : ${Number(f.suhu).toFixed(2).replace(".", ",")}°C`
    );
  }

  if (f.imt) {
    const imtVal = Number(f.imt);
    const imtText = imtVal.toFixed(2).replace(".", ",");
    const status = getIMTStatus(imtVal);

    kanan.push(`IMT : ${imtText} (${status})`);
  }

  return `
    <div class="soap-card">

      <div class="soap-header">
        <strong>✍ SOAP - ${item.ruangan}</strong><br>
        <small>📅 ${formatSOAPDate(item.tanggal)}</small>
      </div>

      ${item.anamnesa ? `
        <div class="soap-section soap-multiline">
          <strong>Anamnesa:</strong><br>
          ${item.anamnesa}
        </div>
      ` : ""}

      ${(item.alergi_obat || item.alergi_makanan) ? `
        <div class="soap-section">
          <strong>Alergi:</strong><br>
          ${item.alergi_obat ? `• Obat: ${item.alergi_obat}<br>` : ""}
          ${item.alergi_makanan ? `• Makanan: ${item.alergi_makanan}` : ""}
        </div>
      ` : ""}

      ${(kiri.length || kanan.length) ? `
        <div class="soap-section">
          <strong>Pemeriksaan Fisik:</strong>

          <div class="soap-fisik-grid">
            <div class="fisik-col">
              ${kiri.join("<br>")}
            </div>
            <div class="fisik-col">
              ${kanan.join("<br>")}
            </div>
          </div>
        </div>
      ` : ""}

      ${f.catatan_fisik ? `
        <div class="soap-section soap-multiline">
          <em>Keterangan Fisik:</em><br>
          ${f.catatan_fisik}
        </div>
      ` : ""}

      ${item.diagnosa10?.length ? `
        <div class="soap-section">
          <strong>Diagnosa ICD-10:</strong><br>
          ${item.diagnosa10.map(d =>
            `• ${d.kode} - ${d.nama} (${d.kelompok})`
          ).join("<br>")}
        </div>
      ` : ""}

      ${item.diagnosa9?.length ? `
        <div class="soap-section">
          <strong>Tindakan ICD-9:</strong><br>
          ${item.diagnosa9.map(d =>
            `• ${d.kode} - ${d.nama} (${d.kelompok})`
          ).join("<br>")}
        </div>
      ` : ""}

      ${item.resep?.length ? `
        <div class="soap-section">
          <strong>Resep:</strong>
          ${item.resep_sudah_proses ? `
            <span class="badge-farmasi">
              ✔ Sudah Di Verifikasi Farmasi (${item.no_penjualan})
            </span>
          ` : ""}
          <br>

          ${item.resep.map(r => {
            if (!r.is_racikan) {
              return `• ${r.nama} ${r.qty} (${r.signa})<br>`;
            }

            return `
              • <strong>${r.nama}</strong> ${r.qty} (${r.signa})<br>
              <div style="margin-left:20px;">
                ${r.items.map(i =>
                  `- ${i.nama} ${i.qty}<br>`
                ).join("")}
              </div>
            `;
          }).join("")}
        </div>
      ` : ""}

      <!-- HASIL LABORATORIUM -->
      <div class="soap-section soap-lab"
           data-soap-id="${item.soap_id}">
      </div>

      <!-- HASIL RADIOLOGI -->
      <div class="soap-section soap-radiologi"
           data-soap-id="${item.soap_id}">
      </div>

      ${item.instruksi_edukasi?.trim() ? `
        <div class="soap-section soap-multiline">
          <strong>Instruksi / Edukasi:</strong><br>
          ${item.instruksi_edukasi.replace(/\n/g, "<br>")}
        </div>
      ` : ""}

    </div>
  `;
}

function renderPemeriksaanFisik(fisik) {
  if (!fisik) return "";

  const rows = [];

  if (fisik.td_sistolik != null && fisik.td_diastolik != null) {
    rows.push(`TD ${fisik.td_sistolik}/${fisik.td_diastolik}`);
  }

  if (fisik.nadi != null) rows.push(`Nadi ${fisik.nadi}`);
  if (fisik.rr != null) rows.push(`RR ${fisik.rr}`);

  if (fisik.suhu != null)
    rows.push(`Suhu ${Number(fisik.suhu).toFixed(2).replace(".", ",")}`);

  if (fisik.bb != null && fisik.tb != null) {
    rows.push(`BB/TB ${fisik.bb}/${fisik.tb}`);
  }

  // 🔵 FIELD BARU
 if (fisik.imt != null) {
  const imtVal = Number(fisik.imt);
  const imtText = imtVal.toFixed(2).replace(".", ",");
  const status = getIMTStatus(imtVal);

  rows.push(`IMT ${imtText} (${status})`);
}

  if (fisik.saturasi != null) {
    rows.push(`Saturasi ${fisik.saturasi}%`);
  }

  if (fisik.skala_nyeri != null) {
    rows.push(`Skala Nyeri ${fisik.skala_nyeri}`);
  }

  if (fisik.kesadaran_nama) {
    rows.push(`Kesadaran ${fisik.kesadaran_nama}`);
    }

  if (fisik.gcs_e || fisik.gcs_v || fisik.gcs_m) {
    rows.push(
      `GCS E${fisik.gcs_e || "-"} V${fisik.gcs_v || "-"} M${fisik.gcs_m || "-"}`
    );
  }

  if (fisik.catatan_fisik) {
    rows.push(`Keterangan: ${fisik.catatan_fisik}`);
  }

  if (rows.length === 0) return "";

  return `
    <div class="soap-section">
      <strong>Pemeriksaan Fisik:</strong><br>
      ${rows.join(", ")}
    </div>
  `;
}

document.addEventListener("DOMContentLoaded", () => {
    const th = document.getElementById("thNoAntrian");
    const icon = document.getElementById("sortIcon");

    if (!th) return;

    th.addEventListener("click", () => {
        sortNoAntrian = sortNoAntrian === "asc" ? "desc" : "asc";
        icon.textContent = sortNoAntrian === "asc" ? "↑" : "↓";
        loadPasien();
    });
});

document.addEventListener("click", e => {
  const link = e.target.closest(".link-riwayat-rm");
  if (!link) return;

  e.preventDefault();

  const pasienId = link.dataset.pasienid;
  if (!pasienId) return;

  openRiwayatPopup(pasienId, false);

});

document.addEventListener("keydown", (e) => {
    if (!e.target.classList.contains("qty-input")) return;
    if (e.key !== "Enter") return;

    const row = e.target.closest("tr");

    // 🔴 SUDAH DIBAYAR → LANGSUNG GAGAL
    const isPaid = String(row.dataset.paid) === "1";
if (isPaid) {
    e.preventDefault();
    return Swal.fire({
        icon: "error",
        title: "Tidak Bisa Melanjutkan",
        text: "Tindakan sudah dibayar.",
        didOpen: () => {
            document.querySelector(".swal2-container").style.zIndex = "99999";
        }
    });
}



    e.preventDefault();

    if (!row.dataset.detailId) {
        return Swal.fire({
            icon: "warning",
            title: "Tindakan belum tersimpan",
            text: "Pilih tindakan terlebih dahulu",
            didOpen: () => {
                document.querySelector(".swal2-container").style.zIndex = "99999";
            }
        });
    }

    const newRow = addEmptyTindakanRow();
    setTimeout(() => {
        newRow.querySelector(".input-tindakan")?.focus();
    }, 50);
});

document.addEventListener("click", async (e) => {
    const btn = e.target.closest(".btn-del-tindakan");
    if (!btn) return;

    const row = btn.closest("tr");
    const detailId = row.dataset.detailId;
    if (!detailId) return;

    // 🔴 SUDAH DIBAYAR → LANGSUNG GAGAL
    const isPaid = String(row.dataset.paid) === "1";
    if (isPaid) {
        return Swal.fire({
            icon: "error",
            title: "Gagal Menghapus!",
            text: "Tindakan sudah dibayar, tidak dapat dihapus.",
            didOpen: () => {
                document.querySelector(".swal2-container").style.zIndex = "99999";
            }
        });
    }

    // 🟢 BELUM DIBAYAR → CONFIRM
    const confirm = await Swal.fire({
        icon: "warning",
        title: "Hapus Tindakan?",
        html: `
            Apakah Anda yakin ingin menghapus data tindakan ini?<br>
            <small>Data biaya komponen juga akan terhapus otomatis.</small>
        `,
        showCancelButton: true,
        confirmButtonText: "Ya, Hapus",
        cancelButtonText: "Batal",
        reverseButtons: true,
        didOpen: () => {
            document.querySelector(".swal2-container").style.zIndex = "99999";
        }
    });

    if (!confirm.isConfirmed) return;

    const res = await fetch("/api/klinik/tindakan/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ detail_id: detailId })
    });

    const data = await res.json();
    if (!data.success) {
        return Swal.fire({
            icon: "error",
            title: "Gagal Menghapus!",
            text: data.msg || "Tidak dapat menghapus tindakan.",
            didOpen: () => {
                document.querySelector(".swal2-container").style.zIndex = "99999";
            }
        });
    }

    row.remove();
    calculateTotalBiaya();
});



document.addEventListener("click", async (e) => {
    const cell = e.target.closest(".editable-qty");
    if (!cell) return;

    const row = cell.closest("tr");
    const detailId = row.dataset.detailId;
    const isPaid = String(row.dataset.paid) === "1";

    // 🔴 SUDAH DIBAYAR
    if (isPaid) {
        return Swal.fire({
            icon: "error",
            title: "Tidak Bisa Mengubah Qty",
            text: "Tindakan sudah dibayar.",
            didOpen: () => {
                document.querySelector(".swal2-container").style.zIndex = "99999";
            }
        });
    }

    // ❌ cegah double input
    if (cell.querySelector("input")) return;

    const oldQty = Number(cell.innerText.trim());
    const tarif = Number(cell.dataset.tarif);

    const input = document.createElement("input");
    input.type = "number";
    input.min = 1;
    input.value = oldQty;
    input.style.width = "60px";

    cell.innerHTML = "";
    cell.appendChild(input);
    input.focus();
    input.select();

    async function save() {
        const newQty = Number(input.value);

        if (!newQty || newQty <= 0 || newQty === oldQty) {
            cell.innerText = oldQty;
            return;
        }

        try {
            const res = await fetch("/api/klinik/tindakan/update-qty", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    detail_id: detailId,
                    qty: newQty
                })
            });

            const json = await res.json();
            if (!json.success) throw new Error();

            cell.innerText = newQty;
            row.children[6].innerText =
                `Rp ${(tarif * newQty).toLocaleString()}`;

            calculateTotalBiaya();
        } catch {
            cell.innerText = oldQty;
            Swal.fire({
                icon: "error",
                title: "Gagal Mengubah Qty",
                text: "Tindakan Sudah Di Bayar",
                didOpen: () => {
                    document.querySelector(".swal2-container").style.zIndex = "99999";
                }
            });
        }
    }

    input.addEventListener("blur", save);
    input.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter") save();
        if (ev.key === "Escape") cell.innerText = oldQty;
    });
});

// ================= SPEAKER ANTRIAN (FINAL LOGIC) =================
document.addEventListener("click", async (e) => {
    const btn = e.target.closest(".btn-call");
    if (!btn) return;

    const id     = btn.dataset.id;
    const nomor  = btn.dataset.nomor;
    const nama   = btn.dataset.nama;
    const ruang  = btn.dataset.ruang;
    const status = (btn.dataset.status || "").toUpperCase();

    // ❌ LUNAS → STOP
    if (status === "LUNAS") {
        return Swal.fire({
            icon: "info",
            title: "Tidak Bisa Dipanggil",
            text: "Pasien sudah LUNAS"
        });
    }

    // 🔁 SELAIN ANTRIAN → JANGAN UPDATE DB
    if (status !== "ANTRIAN") {
        // 🔊 RECALL (TANPA UPDATE DB)
        const v = new SpeechSynthesisUtterance(
            `Nomor antrian ${nomor}, atas nama ${nama}, menuju ${ruang}`
        );
        v.lang = "id-ID";
        speechSynthesis.speak(v);
        return;
    }


    // 🔥 HANYA ANTRIAN → UPDATE DB
    const res = await fetch(`/api/klinik/panggil/${id}`, {
        method: "POST"
    });

    const json = await res.json();

    if (!json.success) {
        return Swal.fire("Gagal", json.msg || "Status tidak valid", "warning");
    }
    // 🔊 SUARA SETELAH UPDATE DB (ANTRIAN)
    const v = new SpeechSynthesisUtterance(
        `Nomor antrian ${nomor}, atas nama ${nama}, menuju ${ruang}`
    );
    v.lang = "id-ID";
    speechSynthesis.speak(v);
    loadPasien();
    });

// ================= TOGGLE JENIS OBAT (NON RACIKAN / RACIKAN) =================
document.addEventListener("DOMContentLoaded", () => {

    const radios = document.querySelectorAll('input[name="jenis_obat"]');
    const formNon = document.getElementById("form-non-racikan");
    const formRacik = document.getElementById("form-racikan");

    if (!radios.length || !formNon || !formRacik) return;

    function switchJenisObat(val) {
        if (val === "racikan") {
            formNon.classList.add("hidden");
            formRacik.classList.remove("hidden");

            // 🔒 optional safety: clear input non-racikan
            clearNonRacikanInput();
        } else {
            formRacik.classList.add("hidden");
            formNon.classList.remove("hidden");

            // 🔒 optional safety: clear input racikan
            clearRacikanInput();
        }
    }

    radios.forEach(radio => {
        radio.addEventListener("change", (e) => {
            switchJenisObat(e.target.value);
        });
    });

    // default state (aman walau reload popup)
    switchJenisObat(
        document.querySelector('input[name="jenis_obat"]:checked')?.value || "non"
    );
});


// ================= CLEAR INPUT (OPTIONAL, AMAN) =================
function clearNonRacikanInput() {
    const nama = document.getElementById("inputNamaObat");
    const qty = document.getElementById("inputJumlahObat");
    const signa = document.getElementById("inputDosis");

    if (nama) {
        nama.value = "";
        delete nama.dataset.obatId;
    }
    if (qty) qty.value = "";
    if (signa) signa.value = "";
}

function clearRacikanInput() {
    const nama = document.getElementById("inputNamaRacikan");
    const qty = document.getElementById("inputJumlahRacikan");
    const signa = document.getElementById("inputSignaRacikan");
    const list = document.getElementById("racikanKomposisiList");

    if (nama) nama.value = "";
    if (qty) qty.value = "";
    if (signa) signa.value = "";
    if (list) list.innerHTML = "";
}

// ================= INIT E-RESEP TOGGLE =================
function initResepToggle(scope = document) {
    const radios = scope.querySelectorAll('input[name="jenis_obat"]');
    const formNon = scope.querySelector("#form-non-racikan");
    const formRacik = scope.querySelector("#form-racikan");

    if (!radios.length || !formNon || !formRacik) {
        console.warn("⚠️ E-Resep toggle belum siap");
        return;
    }

    function switchJenis(val) {
        if (val === "racikan") {
            formNon.classList.add("hidden");
            formRacik.classList.remove("hidden");
        } else {
            formRacik.classList.add("hidden");
            formNon.classList.remove("hidden");
        }
        // ❗ PENTING: TIDAK ADA RESET DATA RESEP DI SINI
    }

    radios.forEach(radio => {
        radio.addEventListener("change", e => {
            switchJenis(e.target.value);
        });
    });

    // 🔥 SET DEFAULT SESUAI RADIO TERPILIH
    const checked = scope.querySelector('input[name="jenis_obat"]:checked');
    switchJenis(checked ? checked.value : "non");
}


// ================= TAMBAH BARIS OBAT RACIKAN =================
function initTambahObatRacikan(scope = document) {
    const btnTambah = scope.querySelector("#btnTambahKomposisi");
    const list = scope.querySelector("#racikanKomposisiList");

    if (!btnTambah || !list) {
        console.warn("⚠️ tombol / list racikan belum ada");
        return;
    }

    btnTambah.onclick = () => {
        tambahBarisObatRacikan(list);
    };
}
function tambahBarisObatRacikan(container) {
    const row = document.createElement("div");
    row.className = "tindakan-row-inline racikan-row";
    row.style.marginTop = "6px";

    row.innerHTML = `
        <label>Nama Obat</label>

        <div class="diagnosa-input-wrapper" style="flex:2; position:relative;">
            <input
                type="text"
                class="inputRacikanObat"
                placeholder="Cari nama obat..."
                autocomplete="off"
            >
            <div class="autocomplete-dropdown"></div>
        </div>

        <input type="text" class="inputRacikanKekuatan" placeholder="Kekuatan" style="flex:0.6;" disabled>
        <input type="text" class="inputRacikanSatuan" placeholder="Satuan" style="flex:0.6;" disabled>

        <input type="number" class="inputRacikanQty" placeholder="Qty" style="flex:0.5;">
        <input type="text" class="inputRacikanJumlahKekuatan" placeholder="Total" style="flex:0.7;" disabled>

        <button type="button" class="btn-del-row">🗑</button>
    `;

    const inputObat   = row.querySelector(".inputRacikanObat");
    const inputQty    = row.querySelector(".inputRacikanQty");
    const dropdown    = row.querySelector(".autocomplete-dropdown");
    const inputKek    = row.querySelector(".inputRacikanKekuatan");
    const inputSat    = row.querySelector(".inputRacikanSatuan");
    const inputTotal  = row.querySelector(".inputRacikanJumlahKekuatan");

    let items = [];
    let currentIndex = -1;

    // ================= AUTOCOMPLETE =================
    bindObatAutocompleteSingle(
        inputObat,
        dropdown,
        (item) => {
            inputObat.value = item.nama;
            inputObat.dataset.obatId = item.id;

            inputKek.value = item.kekuatan ?? 0;
            inputSat.value = item.satuan_kekuatan ?? "";

            inputQty.value = "";
            inputTotal.value = "";

            dropdown.style.display = "none";
            inputQty.focus();
        },
        (list) => {
            items = list;
            currentIndex = -1;
        }
    );

    // ================= KEYBOARD NAV DROPDOWN =================
    inputObat.addEventListener("keydown", (e) => {
        if (dropdown.style.display !== "block") return;

        if (e.key === "ArrowDown") {
            currentIndex = Math.min(currentIndex + 1, items.length - 1);
            highlight();
            e.preventDefault();
        }

        if (e.key === "ArrowUp") {
            currentIndex = Math.max(currentIndex - 1, 0);
            highlight();
            e.preventDefault();
        }

        if (e.key === "Enter") {
            e.preventDefault();
            const item = items[currentIndex >= 0 ? currentIndex : 0];
            if (!item) return;

            inputObat.value = item.nama;
            inputObat.dataset.obatId = item.id;
            inputKek.value = item.kekuatan ?? 0;
            inputSat.value = item.satuan_kekuatan ?? "";

            dropdown.style.display = "none";
            inputQty.focus();
        }
    });

    function highlight() {
        const opts = dropdown.querySelectorAll(".autocomplete-item");
        opts.forEach(o => o.classList.remove("active"));
        if (opts[currentIndex]) {
            opts[currentIndex].classList.add("active");
            opts[currentIndex].scrollIntoView({ block: "nearest" });
        }
    }

    // ================= HITUNG JUMLAH KEKUATAN =================
    inputQty.addEventListener("input", () => {
        const qty = parseFloat(inputQty.value.replace(",", "."));
        const kek = parseFloat(inputKek.value);

        if (!isNaN(qty) && !isNaN(kek)) {
            inputTotal.value = qty * kek;
        } else {
            inputTotal.value = "";
        }
    });


    // ================= ENTER QTY → TAMBAH BARIS BARU =================
    inputQty.addEventListener("keyup", (e) => {
        if (e.key !== "Enter") return;

        e.preventDefault();

        const qty = parseFloat(inputQty.value.replace(",", "."));
        if (isNaN(qty) || qty <= 0) return;

        tambahBarisObatRacikan(list);

        const nextRow = container.lastElementChild;
        const nextInput = nextRow?.querySelector(".inputRacikanObat");

        if (nextInput) {
            setTimeout(() => nextInput.focus(), 50);
        }
    });

    // ================= DELETE =================
    row.querySelector(".btn-del-row").onclick = () => row.remove();

    container.appendChild(row);
}






// ================= AUTOCOMPLETE OBAT RACIKAN =================
function setupAutocompleteRacikan(input, dropdown) {
    let debounceTimer;

    input.addEventListener("input", () => {
        const keyword = input.value.trim();
        dropdown.innerHTML = "";
        dropdown.style.display = "none";

        if (keyword.length < 2) return;

        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
            fetch(`/api/obat/search?q=${encodeURIComponent(keyword)}`)
                .then(res => res.json())
                .then(res => {
                    if (!res.success || !res.data.length) return;

                    dropdown.innerHTML = "";
                    dropdown.style.display = "block";

                    res.data.forEach(obat => {
                        const item = document.createElement("div");
                        item.className = "autocomplete-item";
                        item.textContent = obat.nama_obat;

                        item.onclick = () => {
                            input.value = obat.nama_obat;
                            input.dataset.obatId = obat.obat_id;
                            dropdown.innerHTML = "";
                            dropdown.style.display = "none";
                        };

                        dropdown.appendChild(item);
                    });
                });
        }, 300);
    });

    document.addEventListener("click", (e) => {
        if (!dropdown.contains(e.target) && e.target !== input) {
            dropdown.style.display = "none";
        }
    });
}

function tambahBarisObatRacikan(container) {
    const row = document.createElement("div");
    row.className = "tindakan-row-inline racikan-row";
    row.style.marginTop = "6px";

    row.innerHTML = `
        <label>Nama Obat</label>

        <div class="diagnosa-input-wrapper" style="flex:3; position:relative;">
            <input type="text"
                   class="inputRacikanObat"
                   placeholder="Cari nama obat..."
                   autocomplete="off">
            <div class="autocomplete-dropdown"></div>
        </div>

        <input type="text"
               class="inputRacikanKekuatan"
               placeholder="Kekuatan"
               style="flex:1;"
               readonly>

        <input type="number"
               class="inputRacikanQty"
               placeholder="Qty"
               style="flex:0.8;"
               min="1">

        <span style="padding:0 6px; font-weight:bold;">=</span>

        <input type="text"
               class="inputRacikanTotalKekuatan"
               placeholder="Total"
               style="flex:1;"
               readonly>

        <button type="button" class="btn-del-row">🗑</button>
    `;

    const inputObat  = row.querySelector(".inputRacikanObat");
    const dropdown   = row.querySelector(".autocomplete-dropdown");
    const inputKek   = row.querySelector(".inputRacikanKekuatan");
    const inputQty   = row.querySelector(".inputRacikanQty");
    const inputTotal = row.querySelector(".inputRacikanTotalKekuatan");

    // ================= AUTOCOMPLETE =================
    bindObatAutocompleteSingle(inputObat, dropdown, (item) => {
        inputObat.value = item.nama;
        inputObat.dataset.obatId = item.id;

        inputKek.value = `${item.kekuatan || ""} ${item.satuan_kekuatan || ""}`.trim();

        inputQty.value = "";
        inputTotal.value = "";

        setTimeout(() => {
            inputQty.focus();
            inputQty.select();
        }, 30);
    });

    // ================= HITUNG TOTAL =================
    inputQty.addEventListener("input", () => {
        const qty = parseFloat(inputQty.value);
        const kek = parseFloat(inputKek.value);

        if (!isNaN(qty) && !isNaN(kek)) {
            inputTotal.value = qty * kek;
        } else {
            inputTotal.value = "";
        }
    });

    // ================= ENTER QTY → BARIS BARU =================
    inputQty.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
            e.preventDefault();

            // jangan tambah baris kalau qty kosong
            if (!inputQty.value) return;

            tambahBarisObatRacikan(container);

            // fokus ke nama obat baris baru
            setTimeout(() => {
                const next = container.querySelector(
                    ".racikan-row:last-child .inputRacikanObat"
                );
                if (next) next.focus();
            }, 30);
        }
    });

    // ================= DELETE =================
    row.querySelector(".btn-del-row").onclick = () => row.remove();

    container.appendChild(row);
}


function simpanRacikanKeResep() {
    const namaRacikan = document.getElementById("inputNamaRacikan").value.trim();
    const jumlahInput = document.getElementById("inputJumlahRacikan").value;
    const signa = document.getElementById("inputSignaRacikan").value.trim() || "-";
    const racikanGroupId = Date.now();

    if (!namaRacikan || !jumlahInput) {
        alert("Nama racikan & jumlah wajib diisi");
        return;
    }

    const qtyRacikanNum = Number(parseFloat(jumlahInput.replace(",", ".")).toFixed(2));

    if (isNaN(qtyRacikanNum) || qtyRacikanNum <= 0) {
        alert("Jumlah racikan tidak valid");
        return;
    }

    const rows = document.querySelectorAll(".racikan-row");
    if (rows.length === 0) {
        alert("Komposisi racikan belum ada");
        return;
    }

    // ===============================
    // AMBIL KOMPOSISI RACIKAN
    // ===============================
    const komposisi = [];

    rows.forEach(row => {
        const inputObat  = row.querySelector(".inputRacikanObat");
        const inputQty   = row.querySelector(".inputRacikanQty");
        const inputKek   = row.querySelector(".inputRacikanKekuatan");
        const inputTotal = row.querySelector(".inputRacikanTotalKekuatan");

        const obatId = inputObat?.dataset.obatId;
        const nama   = inputObat?.value;
        const qtyRaw = inputQty?.value;
        const kekRaw = inputKek?.value;
        const totalRaw = inputTotal?.value;

        if (!obatId || !qtyRaw) return;

        const qty = Number(parseFloat(qtyRaw.replace(",", ".")).toFixed(2));
        if (isNaN(qty) || qty <= 0) return;

        let satuan = null;
        if (kekRaw) {
            satuan = kekRaw.replace(/[0-9.,\s]/g, "").toUpperCase() || null;
        }

        komposisi.push({
            obatId,
            nama,
            qty,
            total_kekuatan: totalRaw
                ? Number(parseFloat(totalRaw.replace(",", ".")).toFixed(2))
                : null,
            satuan_kekuatan: satuan
        });
    });

    if (komposisi.length === 0) {
        alert("Komposisi racikan tidak valid");
        return;
    }

    // ===============================
    // PUSH KE RESEP LIST (INI YANG KE API)
    // ===============================
    komposisi.forEach(item => {
        resepList.push({
            id: item.obatId,
            nama: item.nama,

            qty: item.qty,

            // 🔥 PASTI MASUK DB
            qty_racikan: qtyRacikanNum,

            signa: signa,

            is_racikan: true,
            racikan_group_id: racikanGroupId,
            nama_racikan: namaRacikan,

            kekuatan_total: item.total_kekuatan,
            satuan_kekuatan: item.satuan_kekuatan
        });
    });

    // ===============================
    // TAMPILKAN DI TABLE RESEP
    // ===============================
    const tbody = document.getElementById("tableResepBody");

    if (tbody.querySelector("td[colspan]")) {
        tbody.innerHTML = "";
    }

    const no = tbody.children.length + 1;

    const tr = document.createElement("tr");
    tr.classList.add("row-racikan");
    tr.dataset.racikanGroupId = racikanGroupId;

    tr.dataset.racikan = JSON.stringify({
        nama: namaRacikan,
        jumlah: qtyRacikanNum,
        signa,
        items: komposisi
    });

    tr.innerHTML = `
        <td>${no}</td>
        <td class="racikan-link" style="cursor:pointer;">
            <strong>${namaRacikan.toUpperCase()}</strong>
            <small>(Racikan)</small>
        </td>
        <td>${qtyRacikanNum}</td>
        <td class="col-signa">${signa.toUpperCase()}</td>
        <td><button class="btn-del-row">🗑</button></td>
    `;

    tr.querySelector(".btn-del-row").onclick = () => {
        const groupId = Number(tr.dataset.racikanGroupId);
        
        // 🔥 HAPUS SEMUA ITEM RACIKAN DARI DATA
        resepList = resepList.filter(
            r => r.racikan_group_id !== groupId
        );
    
        // 🔥 HAPUS BARIS TABEL
        tr.remove();
    
        console.log("SETELAH DELETE RACIKAN:", resepList);
    };

    tr.querySelector(".racikan-link").onclick = () => {
        bukaPopupDetailRacikan(tr.dataset.racikan);
    };

    tbody.appendChild(tr);

    // ===============================
    // RESET FORM
    // ===============================
    document.getElementById("inputNamaRacikan").value = "";
    document.getElementById("inputJumlahRacikan").value = "";
    document.getElementById("inputSignaRacikan").value = "";
    document.getElementById("racikanKomposisiList").innerHTML = "";
    tambahBarisObatRacikan(document.getElementById("racikanKomposisiList"));

    console.log("SETELAH SIMPAN RACIKAN:", JSON.stringify(resepList, null, 2));
}


function bukaPopupDetailRacikan(dataJson) {
    let data;

    // 🔐 parse data racikan
    try {
        data = JSON.parse(dataJson);
    } catch (e) {
        console.error("❌ Data racikan rusak:", e);
        return;
    }

    const {
        nama,
        jumlah,
        signa,
        items = []
    } = data;

    // 🧾 render baris komposisi
    let rowsHtml = "";
    items.forEach((item, index) => {
        rowsHtml += `
            <tr>
                <td style="text-align:center;">${index + 1}</td>
                <td style="word-break:break-word;">${item.nama}</td>
                <td style="text-align:center;">${item.kekuatan || "-"}</td>
                <td style="text-align:center;">${item.qty}</td>
                <td style="text-align:center;">${item.total_kekuatan || "-"}</td>
            </tr>
        `;

    });

    // 🔔 popup detail
    Swal.fire({
        title: "Detail Racikan",
        html: `
            <div class="racikan-detail-box" style="text-align:left;">
                <div class="racikan-info" style="margin-bottom:12px; line-height:1.6;">
                    <div><strong>Nama Racikan:</strong> ${nama.toUpperCase()}</div>
                    <div><strong>Jumlah:</strong> ${jumlah}</div>
                    <div><strong>Signa:</strong> ${signa.toUpperCase()}</div>
                </div>

                <table class="racikan-detail-table"
                       style="width:100%; border-collapse:collapse; table-layout:fixed;"
                       border="1">
                    <thead style="background:#f3f4f6;">
                        <tr>
                            <th style="width:40px;">No</th>
                            <th>Nama Obat</th>
                            <th style="width:100px;">Kekuatan</th>
                            <th style="width:70px;">Qty</th>
                            <th style="width:100px;">Total</th>
                        </tr>
                    </thead>

                    <tbody>
                        ${rowsHtml || `
                            <tr>
                                <td colspan="4" style="text-align:center;">Tidak ada komposisi</td>
                            </tr>
                        `}
                    </tbody>
                </table>
            </div>
        `,
        width: 720,
        confirmButtonText: "Tutup",
        backdrop: true,
        allowOutsideClick: true,

        // 🔥 pastikan popup PALING DEPAN
        didOpen: () => {
            const swalContainer = document.querySelector(".swal2-container");
            if (swalContainer) {
                swalContainer.style.zIndex = "30000";
            }
        }
    });
}

function initHeaderRacikanNavigation() {
    const nama = document.getElementById("inputNamaRacikan");
    const jumlah = document.getElementById("inputJumlahRacikan");
    const signa = document.getElementById("inputSignaRacikan");

    if (!nama || !jumlah || !signa) return;
    if (nama.dataset.navInit) return; // 🔒 guard

    nama.dataset.navInit = "1";

    nama.addEventListener("keydown", e => {
        if (e.key === "Enter") {
            e.preventDefault();
            jumlah.focus();
        }
    });

    jumlah.addEventListener("keydown", e => {
        if (e.key === "Enter") {
            e.preventDefault();
            signa.focus();
        }
    });

    signa.addEventListener("keydown", e => {
        if (e.key === "Enter") {
            e.preventDefault();

            const firstObat = document.querySelector(
                "#racikanKomposisiList .inputRacikanObat"
            );
            if (firstObat) firstObat.focus();
        }
    });
}

function removeRacikan(groupId) {
    if (resepLocked) return;
    resepList = resepList.filter(r => r.racikan_group_id !== groupId);
    renderResep();
}

function setupLabAutocomplete(scope) {
    const input    = scope.querySelector("#inputLab");
    const dropdown = scope.querySelector("#dropdownLab");

    if (!input || !dropdown) return;

    let currentIndex = -1;
    let items = [];

    // ================= SEARCH LAB =================
    async function search() {
        const q = input.value.trim();
        if (!q) {
            dropdown.style.display = "none";
            return;
        }

        const res = await fetch(
            `/api/klinik/tarif/lab?kunjungan_id=${currentKunjunganID}&q=${encodeURIComponent(q)}`
        );
        items = await res.json();

        dropdown.innerHTML = "";
        currentIndex = -1;

        items.forEach((item, i) => {
            const opt = document.createElement("div");
            opt.className = "dropdown-item";

            const kelompok =
                item.kelompok_lab ||
                item.nama_kelompok_lab ||
                item.kelompok ||
                "";

            opt.innerHTML = `
                ${kelompok} - ${item.kode} - ${item.nama}
                <span style="float:right;font-size:11px;">
                    Rp ${Number(item.tarif || 0).toLocaleString("id-ID")}
                </span>
            `;

            opt.onclick = () => select(i);
            dropdown.appendChild(opt);
        });

        dropdown.style.display = items.length ? "block" : "none";
    }

    // ================= SELECT LAB (INTI) =================
    function select(i) {
        if (!items[i]) return;

        const item = items[i];

        // 🔥 VALIDASI DUPLIKAT
        // 🔥 VALIDASI DUPLIKAT BERDASARKAN TINDAKAN LAB
        // 🔥 VALIDASI DUPLIKAT BERDASARKAN TINDAKAN LAB
        // 🔥 VALIDASI DUPLIKAT BERDASARKAN TINDAKAN LAB
       // 🔥 VALIDASI DUPLIKAT BERDASARKAN TINDAKAN LAB
        if (
            orderLabList.some(
                l => String(l.tindakan_id) === String(item.tindakan_id)
            )
        ) {
            Swal.fire({
                icon: "warning",
                title: "Pemeriksaan lab sudah ada",
                text: "Silakan pilih pemeriksaan lain",
                confirmButtonText: "OK",
            
                // 🔥 KUNCI BIAR MUNCUL DI ATAS POPUP SOAP
                target: document.body,
                backdrop: true,
            
                didOpen: () => {
                    const c = document.querySelector(".swal2-container");
                    if (c) c.style.zIndex = "999999";
                }
            });
            return;
        }

        if (labLocked) {
            alert("Lab sudah diverifikasi, tidak bisa ditambah");
            return;
        }



        // 🔥 TAMBAH KE STATE
        orderLabList.push({
            id: item.pemeriksaan_lab_id,
            pemeriksaan_lab_id: item.pemeriksaan_lab_id, // 🔥 INI KUNCI
            kelompok:
                item.kelompok_lab ||
                item.nama_kelompok_lab ||
                item.kelompok ||
                "",
            nama: item.nama,
            tarif: Number(item.tarif || 0),
            tindakan_id: item.tindakan_id,
            tarif_tindakan_id: item.tarif_tindakan_id,
            komponen: item.komponen || []
        });

        // 🔥 RENDER KE GRID
        renderOrderLab();

        // 🔥 SINKRON CHECKBOX DI POPUP LAB
        const chk = document.querySelector(
            `.lab-checkbox[data-id="${item.pemeriksaan_lab_id}"]`
        );
        if (chk) chk.checked = true;

        // 🔥 RESET INPUT
        input.value = "";
        dropdown.style.display = "none";
        currentIndex = -1;
        input.focus();

        console.log("LAB DITAMBAHKAN VIA AUTOCOMPLETE:", item);
    }

    // ================= HIGHLIGHT =================
    function highlight() {
        const opts = dropdown.querySelectorAll(".dropdown-item");
        opts.forEach(o => o.classList.remove("active"));
        if (opts[currentIndex]) {
            opts[currentIndex].classList.add("active");
            opts[currentIndex].scrollIntoView({ block: "nearest" });
        }
    }

    // ================= INPUT EVENTS =================
    input.addEventListener("input", search);

    input.addEventListener("keydown", e => {
        if (dropdown.style.display !== "block") return;

        if (e.key === "ArrowDown") {
            currentIndex = Math.min(currentIndex + 1, items.length - 1);
            highlight();
            e.preventDefault();
        }

        if (e.key === "ArrowUp") {
            currentIndex = Math.max(currentIndex - 1, 0);
            highlight();
            e.preventDefault();
        }

        if (e.key === "Enter") {
            if (currentIndex >= 0) select(currentIndex);
            else if (items.length > 0) select(0);
            e.preventDefault();
        }
    });

    // ================= CLICK OUTSIDE =================
    document.addEventListener("click", e => {
        if (!scope.contains(e.target)) {
            dropdown.style.display = "none";
        }
    });
}

function initLabListPopup(scope) {
    if (!scope) return;

    const btnOpen  = scope.querySelector("#btnOpenLabList");
    const modal    = document.getElementById("modalLabList");

    if (!btnOpen || !modal) {
        console.warn("initLabListPopup: element belum lengkap");
        return;
    }

    const closeBtn  = modal.querySelector("#btnCloseLabList");
    const container = modal.querySelector("#labListContainer");

    btnOpen.onclick = async () => {
        modal.classList.remove("hidden");
        container.innerHTML = "Loading...";

        const res = await fetch(
            `/api/klinik/tarif/lab?kunjungan_id=${currentKunjunganID}&q=`
        );
        const data = await res.json();

        // ================= GROUPING =================
        const groups = {};
        data.forEach(item => {
            const g = item.kelompok_lab || "Lainnya";
            if (!groups[g]) groups[g] = [];
            groups[g].push(item);
        });

        container.innerHTML = "";

        // ================= RENDER =================
        Object.entries(groups).forEach(([groupName, items]) => {
            const groupDiv = document.createElement("div");
            groupDiv.className = "lab-group";

            groupDiv.innerHTML = `<h4>${groupName}</h4>`;

            items.forEach(item => {
                const row = document.createElement("label");
                row.className = "lab-item";

                row.innerHTML = `
                    <input
                        type="checkbox"
                        class="lab-checkbox"
                        data-id="${item.pemeriksaan_lab_id}"
                        data-kode="${item.kode}"
                        data-nama="${item.nama}"
                        data-kelompok="${item.kelompok_lab}"
                        data-tindakan-id="${item.tindakan_id}"
                        data-tarif="${item.tarif}"
                        data-tarif-tindakan-id="${item.tarif_tindakan_id}"
                        data-komponen='${JSON.stringify(item.komponen || [])}'
                    />

                    <span class="lab-text">
                        ${item.kode} - ${item.nama}
                    </span>

                    <span class="lab-tarif">
                        Rp ${item.tarif.toLocaleString("id-ID")}
                    </span>
                `;

                groupDiv.appendChild(row);
            });

            container.appendChild(groupDiv);
        });

        // ================= 🔥 EVENT CHECKBOX (FIX UTAMA) =================
        container.querySelectorAll(".lab-checkbox").forEach(chk => {
            chk.addEventListener("change", function () {

                const id = Number(this.dataset.id);

                if (!id) return; // 🔥 guard penting

                const data = {
                    id: id,
                    pemeriksaan_lab_id: id,
                    nama: this.dataset.nama,
                    kode: this.dataset.kode,
                    kelompok: this.dataset.kelompok,
                    tarif: Number(this.dataset.tarif),
                    tindakan_id: this.dataset.tindakanId,
                    tarif_tindakan_id: this.dataset.tarifTindakanId,
                    komponen: JSON.parse(this.dataset.komponen || "[]"),
                    qty: 1
                };

                if (this.checked) {
                    if (!orderLabList.some(l => String(l.id) === String(data.id))) {
                        orderLabList.push(data);
                    }
                } else {
                    orderLabList = orderLabList.filter(
                        l => String(l.id) !== String(data.id)
                    );
                }

                console.log("orderLabList:", orderLabList);

                renderOrderLab(); // 🔥 trigger grid
            });
        });

        // ================= 🔥 SINKRON CHECKBOX =================
        setTimeout(() => {
            container.querySelectorAll(".lab-checkbox").forEach(chk => {
                chk.checked = orderLabList.some(
                    l => String(l.id) === String(chk.dataset.id)
                );
            });
        }, 50);
    };

    closeBtn.onclick = () => {
        modal.classList.add("hidden");
    };
}


async function openLabListPopup() {
    const res = await fetch(
        `/api/klinik/tarif/lab?kunjungan_id=${currentKunjunganID}`
    );
    const data = await res.json();

    const html = data.map(item => `
        <div class="lab-item"
             onclick="selectLabFromPopup(${item.pemeriksaan_lab_id}, '${item.nama}', ${item.tarif})">
            <b>${item.kelompok}</b> - ${item.kode} - ${item.nama}
            <span style="float:right">Rp ${item.tarif.toLocaleString()}</span>
        </div>
    `).join("");

    Swal.fire({
        title: "Daftar Pemeriksaan Laboratorium",
        html,
        width: 700,
        showConfirmButton: false
    });
}

document.addEventListener("change", e => {
    const chk = e.target;
    if (!chk.classList.contains("lab-checkbox")) return;

    const data = {
        pemeriksaan_lab_id: Number(chk.dataset.id),   // 🔥 FIX
        tindakan_id: chk.dataset.tindakanId,
        tarif_tindakan_id: chk.dataset.tarifTindakanId,
        kelompok: chk.closest(".lab-group")?.querySelector("h4")?.innerText || "",
        nama: chk.dataset.nama,
        tarif: Number(chk.dataset.tarif),
        qty: 1,
        catatan: "",
        komponen: JSON.parse(chk.dataset.komponen || "[]")
    };

    if (chk.checked) {
        if (
            !orderLabList.some(
                l => String(l.pemeriksaan_lab_id) === String(data.pemeriksaan_lab_id)
            )
        ) {
            orderLabList.push(data);
        }
    } else {
        orderLabList = orderLabList.filter(
            l => String(l.pemeriksaan_lab_id) !== String(data.pemeriksaan_lab_id)
        );
    }

    renderOrderLab();
});
function renderOrderLab() {
    const tbody = document.getElementById("tableLabBody");
    if (!tbody) return;

    if (!orderLabList.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="4" style="text-align:center;">
                    Belum ada order lab
                </td>
            </tr>`;
        return;
    }

    tbody.innerHTML = orderLabList.map((l, i) => `
        <tr>
            <td>${i + 1}</td>
            <td>${l.kelompok || "-"}</td>
            <td>${l.nama}</td>
            <td>
                <button 
                    ${labLocked ? "disabled style='opacity:0.5;cursor:not-allowed'" : ""} 
                    onclick="${labLocked ? '' : `hapusOrderLab(${l.pemeriksaan_lab_id})`}">
                    🗑
                </button>
            </td>
        </tr>
    `).join("");
}
function hapusOrderLab(id) {
    console.log("KLIK HAPUS MASUK SINI", id, labLocked);

    if (labLocked) {
        alert("Lab sudah diverifikasi, tidak bisa diubah");
        return;
    }

    orderLabList = orderLabList.filter(
        l => String(l.pemeriksaan_lab_id) !== String(id)
    );

    const chk = document.querySelector(`.lab-checkbox[data-id="${id}"]`);
    if (chk) chk.checked = false;

    renderOrderLab();
}
function resetSOAPLabState() {
    // 🔥 kosongkan state
    orderLabList = [];

    // 🔥 render ulang grid lab (jadi "Belum ada order lab")
    renderOrderLab();

    // 🔥 clear input autocomplete lab
    const inputLab = document.querySelector("#inputLab");
    if (inputLab) inputLab.value = "";

    // 🔥 uncheck semua checkbox lab (popup)
    document.querySelectorAll(".lab-checkbox").forEach(chk => {
        chk.checked = false;
    });
}
async function loadLabBySOAP(container, soapId) {
    try {
        const res = await fetch(`/api/soap/lab/${soapId}`);
        const data = await res.json();
        

        if (!data) {
            container.innerHTML = "";
            return;
        }

        let html = `
            <strong>Laboratorium:</strong>
            ${
                data.lab_sudah_proses
                ? `
                    <span class="badge-farmasi">
                        <span class="icon">✔</span> 
                        Sudah Diverifikasi Lab (${data.nomor_order_lab})
                    </span>
                  `
                : ` ${data.nomor_order_lab}`
            }
            <br>
        `;

        // =====================================================
        // ⏳ BELUM VERIFIED → TETAP PAKAI LOGIC LAMA (detail)
        // =====================================================
        if (!data.lab_sudah_proses && data.detail && data.detail.length) {
            html += data.detail.map(l =>
                `• ${l.nama} ${l.qty || ""}`
            ).join("<br>");
        }

        // =====================================================
        // ✅ SUDAH VERIFIED → PAKAI groups (HASIL PARAMETER)
        // =====================================================
        if (data.lab_sudah_proses && data.groups) {

            data.groups.forEach(group => {

                html += `<div style="margin-top:4px;"><strong>${group.nama_jenis}</strong></div>`;

                group.pemeriksaan.forEach(p => {

                    html += `<div style="margin-left:10px;"><strong>${p.nama_pemeriksaan}</strong></div>`;

                    p.detail.forEach(d => {

                        html += `
                                <div class="lab-row ${
                                    d.flag === 'H' ? 'lab-high' :
                                    d.flag === 'L' ? 'lab-low' :
                                    d.flag === 'N' ? 'lab-normal' :
                                    ''
                                }">
                                <div class="lab-col-nama">${d.nama_detail}</div>
                                <div class="lab-col-nilai">${d.nilai} ${d.satuan || ""}</div>
                                <div class="lab-col-normal">${d.nilai_normal || ""}</div>
                                <div class="lab-col-flag">${d.flag || ""}</div>
                            </div>
                        `;
                    });

                });

            });

        }

        container.innerHTML = html;

    } catch (err) {
        console.error("LAB LOAD ERROR:", err);
    }
}



async function loadRadiologiBySOAP(container, soapId) {
    try {
        const res = await fetch(`/api/soap/radiologi/${soapId}`);

        if (!res.ok) {
            throw new Error("Gagal mengambil data Radiologi");
        }

        const data = await res.json();

        
        if (
            !data ||
            !Array.isArray(data.detail) ||
            data.detail.length === 0
        ) {
            container.innerHTML = "";
            return;
        }


        const escapeHTML = (value) => {
            return String(value ?? "").replace(/[&<>"']/g, char => ({
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#39;"
            })[char]);
        };

        const normalizeText = (val) => {
            return String(val ?? "")
                .replace(/\r\n/g, "\n")
                .replace(/[ \t]+\n/g, "\n")
                .replace(/\n{2,}/g, "\n")
                .trim();
        };

        let html = `
            <div class="rad-soap-header-bar">
                <div class="rad-soap-header-left">
                    <strong>Radiologi</strong>
                    ${data.nomor_order_radiologi ? `<span class="rad-order-no">${escapeHTML(data.nomor_order_radiologi)}</span>` : ""}
                </div>
                ${
                    data.radiologi_sudah_proses
                        ? `<span class="rad-status-badge rad-status-done">✔ Sudah Diproses</span>`
                        : `<span class="rad-status-badge rad-status-wait">⏳ Menunggu Hasil</span>`
                }
            </div>

            <div class="rad-soap-grid">
        `;

        // Daftar pemeriksaan Radiologi (kompak per item)
        data.detail.forEach((rad, index) => {

            const hasilPemeriksaan = Array.isArray(rad.hasil_pemeriksaan)
                ? rad.hasil_pemeriksaan
                : [];
            const hasResult = hasilPemeriksaan.length > 0;

            const hasilBlocks = hasilPemeriksaan.map(hasil => {
                const hText = normalizeText(hasil.hasil);
                const kText = normalizeText(hasil.kesimpulan);
                const ketText = normalizeText(hasil.keterangan);
                const isLong = (hText.length + kText.length) > 120 || hText.split("\n").length > 2 || kText.split("\n").length > 2;

                return `
                    <div class="rad-item-result ${isLong ? "rad-collapsible is-collapsed" : ""}">
                        <div class="rad-result-lines">
                            ${hText ? `<div class="rad-line"><strong>Hasil:</strong> ${escapeHTML(hText).replace(/\n/g, " • ")}</div>` : ""}
                            ${kText ? `<div class="rad-line"><strong>Kesimpulan:</strong> ${escapeHTML(kText).replace(/\n/g, " • ")}</div>` : ""}
                            ${ketText ? `<div class="rad-line"><strong>Ket:</strong> ${escapeHTML(ketText)}</div>` : ""}
                        </div>
                        ${isLong ? `<button type="button" class="rad-expand-btn">Lihat selengkapnya</button>` : ""}
                    </div>
                `;
            }).join("");

            html += `
                <div class="rad-soap-card">
                    <div class="rad-card-top">
                        <div class="rad-card-title">
                            <span>${escapeHTML(rad.nama || "-")}</span>
                            <span class="rad-item-badge ${hasResult ? "done" : "pending"}">
                                ${hasResult ? "Selesai" : "Menunggu Hasil"}
                            </span>
                        </div>
                        <button
                            type="button"
                            class="btn-toggle-foto-rad"
                            data-index="${index}"
                            title="Lihat Detail &amp; Foto Radiologi"
                        >
                            👁 Detail
                        </button>
                    </div>

                    ${
                        hasResult
                            ? hasilBlocks
                            : `<div class="rad-item-empty">Hasil pemeriksaan belum tersedia</div>`
                    }

                    <div
                        class="rad-soap-foto"
                        data-index="${index}"
                        hidden
                    ></div>
                </div>
            `;
        });

        html += `</div>`;

        container.innerHTML = html;

        container.querySelectorAll(".rad-expand-btn").forEach(btn => {
            btn.addEventListener("click", () => {
                const box = btn.closest(".rad-collapsible");
                if (!box) return;
                const collapsed = box.classList.toggle("is-collapsed");
                btn.textContent = collapsed ? "Lihat selengkapnya" : "Tutup";
            });
        });
        console.log(
            "JUMLAH TOMBOL MATA:",
            container.querySelectorAll(".btn-toggle-foto-rad").length
        );

        
        // =================================================
        // POPUP FOTO RADIOLOGI
        // Foto tampil dalam popup ketika ikon mata diklik
        // =================================================

        container.querySelectorAll(".btn-toggle-foto-rad")
            .forEach(btn => {

                btn.addEventListener("click", () => {

                    const index = Number(btn.dataset.index);
                    const rad = data.detail[index];

                    const hasilPemeriksaan = Array.isArray(rad.hasil_pemeriksaan)
                        ? rad.hasil_pemeriksaan
                        : [];

                    const fotos = hasilPemeriksaan.flatMap(hasil =>
                        Array.isArray(hasil.foto) ? hasil.foto : []
                    );

                    // Hapus popup sebelumnya jika masih ada
                    const popupLama = document.getElementById("popupFotoRadiologi");
                    if (popupLama) popupLama.remove();

                    // Buat popup utama
                    const popup = document.createElement("div");
                    popup.id = "popupFotoRadiologi";

                    popup.style.cssText = `
                        position:fixed;
                        inset:0;
                        z-index:999999;
                        background:rgba(0,0,0,0.65);
                        display:flex;
                        align-items:center;
                        justify-content:center;
                        padding:20px;
                        box-sizing:border-box;
                    `;

                    // Konten popup
                    const content = document.createElement("div");

                    content.style.cssText = `
                        background:#fff;
                        width:900px;
                        max-width:95%;
                        max-height:90vh;
                        overflow-y:auto;
                        border-radius:12px;
                        padding:20px;
                        box-sizing:border-box;
                        box-shadow:0 10px 40px rgba(0,0,0,.3);
                    `;

                    // Header popup
                    const header = document.createElement("div");

                    header.style.cssText = `
                        display:flex;
                        justify-content:space-between;
                        align-items:center;
                        border-bottom:1px solid #e5e7eb;
                        padding-bottom:12px;
                        margin-bottom:15px;
                    `;

                    const title = document.createElement("div");

                    title.innerHTML = `
                        <strong style="font-size:17px;color:#084772;">
                            Foto Hasil Radiologi
                        </strong>
                        <div style="font-size:13px;color:#64748b;margin-top:4px;">
                            ${escapeHTML(rad.nama || "-")}
                        </div>
                    `;

                    const btnClose = document.createElement("button");

                    btnClose.type = "button";
                    btnClose.innerHTML = "&times;";

                    btnClose.style.cssText = `
                        border:none;
                        background:#fee2e2;
                        color:#dc2626;
                        width:34px;
                        height:34px;
                        border-radius:7px;
                        font-size:25px;
                        cursor:pointer;
                        line-height:1;
                    `;

                    header.appendChild(title);
                    header.appendChild(btnClose);

                    // Gallery foto
                    const gallery = document.createElement("div");

                    gallery.style.cssText = `
                        display:grid;
                        grid-template-columns:repeat(auto-fit,minmax(220px,1fr));
                        gap:15px;
                    `;

                    if (!fotos.length) {

                        gallery.innerHTML = `
                            <div style="
                                grid-column:1/-1;
                                text-align:center;
                                padding:40px 15px;
                                color:#64748b;
                            ">
                                <div style="font-size:35px;">📷</div>
                                <strong>Foto belum tersedia</strong>
                            </div>
                        `;

                    } else {

                        fotos.forEach((foto, fotoIndex) => {

                            const card = document.createElement("div");

                            card.style.cssText = `
                                border:1px solid #e2e8f0;
                                border-radius:9px;
                                padding:10px;
                                background:#f8fafc;
                            `;

                            const img = document.createElement("img");

                            img.src = foto.foto_url;
                            img.alt = foto.keterangan || foto.nama_file || "Foto Radiologi";
                            img.loading = "lazy";

                            img.style.cssText = `
                                width:100%;
                                height:220px;
                                object-fit:contain;
                                background:#fff;
                                border-radius:6px;
                                cursor:zoom-in;
                            `;

                            // Klik foto untuk membuka ukuran penuh
                            img.addEventListener("click", () => {
                                window.open(img.src, "_blank");
                            });

                            const caption = document.createElement("div");

                            caption.style.cssText = `
                                font-size:12px;
                                color:#475569;
                                margin-top:8px;
                                word-break:break-word;
                            `;

                            caption.textContent =
                                foto.keterangan ||
                                foto.nama_file ||
                                `Foto ${fotoIndex + 1}`;

                            card.appendChild(img);
                            card.appendChild(caption);

                            gallery.appendChild(card);
                        });
                    }

                    content.appendChild(header);
                    content.appendChild(gallery);
                    popup.appendChild(content);

                    document.body.appendChild(popup);

                    // Fungsi tutup popup
                    function tutupPopup() {
                        popup.remove();
                        document.removeEventListener("keydown", handleEscape);
                    }

                    btnClose.addEventListener("click", tutupPopup);

                    // Tutup jika klik area luar popup
                    popup.addEventListener("click", event => {
                        if (event.target === popup) {
                            tutupPopup();
                        }
                    });

                    // Tutup dengan tombol ESC
                    function handleEscape(event) {
                        if (event.key === "Escape") {
                            tutupPopup();
                        }
                    }

                    document.addEventListener("keydown", handleEscape);

                });
            });


    } catch (err) {
        console.error("RADIOLOGI LOAD ERROR:", err);

        container.innerHTML = `
            <strong>Radiologi:</strong>
            <span style="color:#dc2626;">
                Gagal memuat data
            </span>
        `;
    }
}



document.getElementById("btnExportExcel")
.addEventListener("click", () => {

    const params = new URLSearchParams({
        search: filterSearch.value,
        ruangan: filterRuangan.value,
        dokter: filterDokter.value,
        penjamin: document.getElementById("filterPenjamin")?.value || "",
        start_date: filterStart.value,
        end_date: filterEnd.value
    });

    window.open(
        `/api/klinik/pasien/export_excel?${params}`,
        "_blank"
    );
});


function hitungIMT() {

    const bb = parseFloat(document.getElementById("inputBB")?.value.replace(",", "."));
    const tb = parseFloat(document.getElementById("inputTB")?.value.replace(",", "."));

    const imtInput = document.getElementById("inputIMT");
    const statusEl = document.getElementById("imtStatus");

    if (!bb || !tb) {
        if (imtInput) imtInput.value = "";
        if (statusEl) statusEl.innerText = "";
        return;
    }

    const tbMeter = tb / 100;
    const imt = bb / (tbMeter * tbMeter);

    // isi nilai IMT
    if (imtInput) {
        imtInput.value = imt.toFixed(2).replace(".", ",");
    }

    // tentukan status IMT
    let status = "";
    let color = "";

    if (imt < 18.5) {
        status = "Kurus";
        color = "#3498db";
    } 
    else if (imt < 25) {
        status = "Normal";
        color = "#27ae60";
    } 
    else if (imt < 30) {
        status = "Overweight";
        color = "#f39c12";
    } 
    else {
        status = "Obesitas";
        color = "#e74c3c";
    }

    // tampilkan status di sebelah kanan
    if (statusEl) {
        statusEl.innerText = status;
        statusEl.style.fontWeight = "600";
        statusEl.style.marginLeft = "8px";
        statusEl.style.color = color;
    }
}

document.addEventListener("input", function(e){
    if(e.target.id === "inputBB" || e.target.id === "inputTB"){
        hitungIMT();
    }
});

function getIMTStatus(imt){
    if(!imt) return "";

    if(imt < 18.5) return "Kurus";
    if(imt < 25) return "Normal";
    if(imt < 30) return "Overweight";
    return "Obesitas";
}

function setupPemeriksaanFisikCustomFlow(scope) {
    const el = sel => scope.querySelector(sel);

    const kesadaran   = el("#inputKesadaran");
    const saturasi    = el("#inputSaturasi");
    const gcsE        = el("#inputGCS_E");
    const gcsV        = el("#inputGCS_V");
    const gcsM        = el("#inputGCS_M");
    const skalaNyeri  = el("#inputSkalaNyeri");
    const tdSistolik  = el("#inputTD_Sistolik");
    const tdDiastolik = el("#inputTD_Diastolik");

    
    if (skalaNyeri) {
    
        // saat user ketik
        skalaNyeri.addEventListener("input", () => {
            let val = skalaNyeri.value.replace(/[^0-9]/g, "");
        
            if (val === "") {
                skalaNyeri.value = "";
                return;
            }
        
            val = parseInt(val);
        
            if (val > 10) val = 10;
            if (val < 0) val = 0;
        
            skalaNyeri.value = val;
        });
    
        // saat keluar dari field (biar makin aman)
        skalaNyeri.addEventListener("blur", () => {
            let val = parseInt(skalaNyeri.value);
        
            if (isNaN(val)) {
                skalaNyeri.value = "";
                return;
            }
        
            if (val > 10) skalaNyeri.value = 10;
            if (val < 0) skalaNyeri.value = 0;
        });
    }

    function focusNext(to) {
        if (!to) return;
        setTimeout(() => {
            to.focus();
            to.select && to.select();
        }, 20);
    }

    function bindEnter(from, to) {
        if (!from || !to) return;

        from.addEventListener("keydown", e => {
            if (e.key === "Enter") {
                e.preventDefault();
                focusNext(to);
            }
        });
    }

    // 🔥 KHUSUS SELECT → pakai CHANGE
    if (kesadaran && saturasi) {
        kesadaran.addEventListener("change", () => {
            focusNext(saturasi);
        });
    }

    // 🔥 fallback kalau user tekan Enter di select
    bindEnter(kesadaran, saturasi);

    // 🔥 URUTAN LANJUT
    bindEnter(saturasi, gcsE);
    bindEnter(gcsE, gcsV);
    bindEnter(gcsV, gcsM);
    bindEnter(gcsM, skalaNyeri);
    bindEnter(skalaNyeri, tdSistolik);
    bindEnter(tdSistolik, tdDiastolik);
}

function autoOpenDiagnosaIfFilled() {
    const section = document.querySelector(".diagnosa-section");
    if (!section) return;

    const hasData = diagnosa10List.length > 0 || diagnosa9List.length > 0;

    if (hasData) {
        section.classList.add("open");
    } else {
        section.classList.remove("open");
    }
}

function autoOpenAllSectionIfFilled() {

    document.querySelectorAll(".form-section.collapsible").forEach(section => {

        const content = section.querySelector(".form-content");
        if (!content) return;

        let hasValue = false;

        const inputs = content.querySelectorAll("input, textarea, select");

        inputs.forEach(el => {
            if (el.value && el.value.toString().trim() !== "") {
                hasValue = true;
            }
        });

        // 🔥 KHUSUS DIAGNOSA (WAJIB)
        if (section.innerText.includes("Diagnosa")) {
            if (diagnosa10List.length || diagnosa9List.length) {
                hasValue = true;
            }
        }

        if (hasValue) {
            section.classList.add("active");
        }
    });
}
function removeLab(i) {
    if (labLocked) {
        Swal.fire({
            icon: "warning",
            title: "Tidak bisa dihapus",
            text: "Lab sudah diverifikasi",
            confirmButtonText: "OK"
        });
        return;
    }

    orderLabList.splice(i, 1);
    renderOrderLab();
}
// AKSI RENCANA PULANG


document.addEventListener("click", (e) => {
    const btn = e.target.closest(".btn-tindak-lanjut");
    if (!btn) return;

    const d = btn.dataset;

    // isi ke popup
    document.getElementById("infoRM").innerText = d.rm;
    document.getElementById("infoNama").innerText = d.nama;
    document.getElementById("infoRuangan").innerText = d.ruangan;
    document.getElementById("infoDokter").innerText = d.dokter;
    document.getElementById("infoKunjungan").innerText = d.kunjungan;
    document.getElementById("infoTanggal").innerText = d.tanggal;
    document.getElementById("infoPenjamin").innerText = d.penjamin || "-";

    openRencanaPulangPopup(d.id, d.status_antrian);
});

function setDefaultTanggalPulang() {
    const input = document.getElementById("tanggalPulang");
    const now = new Date();

    const pad = n => n.toString().padStart(2, "0");

    input.value =
        now.getFullYear() + "-" +
        pad(now.getMonth() + 1) + "-" +
        pad(now.getDate()) + "T" +
        pad(now.getHours()) + ":" +
        pad(now.getMinutes());
}

document.addEventListener("change", async function(e) {
    if (e.target.id !== "caraPulangSelect") return;

    const val = e.target.value;
    const section = document.getElementById("rujukanSection");

    if (val === "DIRUJUK") {
        section.style.display = "block";

        await loadJenisRujukan();
    } else {
        section.style.display = "none";
    }
});


setDefaultTanggalPulang();
async function openRencanaPulangPopup(kunjunganId, status_antrian) {

    const popup = document.getElementById("popupRencanaPulang");
    const selectCara = document.getElementById("selectCaraPulang");
    const selectKondisi = document.getElementById("selectKondisiPulang");
    const rowKondisi = document.getElementById("rowKondisi");

    // 🔥 rujukan
    const rujukanSection = document.getElementById("rujukanSection");
    const selectJenisRujukan = document.getElementById("jenisRujukanSelect");
    const selectRujukanKeluar = document.getElementById("rujukanKeluarSelect");

    // 🔥 kontrol
    const kontrolSection = document.getElementById("kontrolSection");
    const selectRuanganKontrol = document.getElementById("ruanganKontrol");
    const inputTanggalKontrol = document.getElementById("tanggalKontrol");
    const selectDokterKontrol = document.getElementById("dokterKontrol"); // 🔥 TAMBAHAN

    // 🔥 tanggal
    const inputTanggal = document.getElementById("tanggalPulang");
    const labelTanggal = document.getElementById("labelTanggal");
    const formTanggal = inputTanggal.parentElement;

    popup.classList.remove("hidden");

    const inputKeterangan = document.getElementById("keteranganPulang");

    // ================= RESET =================
    selectCara.innerHTML = `<option value="">-- Pilih Cara Pulang --</option>`;
    selectKondisi.innerHTML = `<option value="">-- Pilih Kondisi --</option>`;
    
    // 🔥 reset keterangan
    inputKeterangan.value = "";
    
    // reset rujukan
    rujukanSection.style.display = "none";
    selectJenisRujukan.innerHTML = `<option value="">-- Pilih Jenis --</option>`;
    selectRujukanKeluar.innerHTML = `<option value="">-- Pilih Tujuan --</option>`;
    
    // reset kontrol
    kontrolSection.style.display = "none";
    selectRuanganKontrol.innerHTML = `<option value="">-- Pilih Ruangan --</option>`;
    inputTanggalKontrol.value = "";
    selectDokterKontrol.innerHTML = `<option value="">-- Pilih Dokter --</option>`;

    // reset rawat inap
    const rawatInapSection = document.getElementById("rawatInapSection");
    const btnPrintPRI = document.getElementById("btnPrintPengantarRI");
    if (rawatInapSection) rawatInapSection.style.display = "none";
    if (btnPrintPRI) btnPrintPRI.style.display = "none";
    
    formTanggal.style.display = "none";
    rowKondisi.style.display = "none";

    setDefaultTanggalPulang();

    // ================= LOAD CARA PULANG =================
    try {
        const res = await fetch("/api/master/cara-pulang");
        const data = await res.json();

        let filtered = data;

        // 🔥 RULE: selain LUNAS → hanya RAWAT INAP
        if ((status_antrian || "").trim().toUpperCase() !== "LUNAS") {
            filtered = data.filter(item =>
                item.nama.toUpperCase().includes("RAWAT INAP")
            );
        }

        filtered.forEach(item => {
            selectCara.innerHTML += `
                <option value="${item.id}">
                    ${item.nama}
                </option>
            `;
        });

    } catch (err) {
        console.error("Gagal load cara pulang", err);
    }

    // ================= EVENT CHANGE CARA =================
    selectCara.onchange = async function () {

        const id = this.value;
        const text = this.options[this.selectedIndex]?.text.toUpperCase() || "";

        formTanggal.style.display = id ? "block" : "none";
        

        if (text.includes("PULANG")) labelTanggal.innerText = "Tanggal Pulang";
        else if (text.includes("MENINGGAL")) labelTanggal.innerText = "Tanggal Meninggal";
        else if (text.includes("RUJUK")) labelTanggal.innerText = "Tanggal Rujuk";
        else if (text.includes("RAWAT")) labelTanggal.innerText = "Tanggal Rawat Inap";
        else labelTanggal.innerText = "Tanggal";

        // ================= RUJUK =================
        if (text.includes("RAWAT")) {
            if (rawatInapSection) rawatInapSection.style.display = "block";
            if (btnPrintPRI) btnPrintPRI.style.display = "inline-block";
            if (typeof loadPengantarRawatInap === "function") loadPengantarRawatInap(kunjunganId);
        } else {
            if (rawatInapSection) rawatInapSection.style.display = "none";
            if (btnPrintPRI) btnPrintPRI.style.display = "none";
        }

        if (text.includes("RUJUK")) {

            rujukanSection.style.display = "block";

            try {
                const res = await fetch("/api/master/jenis-rujukan");
                const data = await res.json();

                selectJenisRujukan.innerHTML = `<option value="">-- Pilih Jenis --</option>`;

                data.forEach(j => {
                    selectJenisRujukan.innerHTML += `
                        <option value="${j.id}">
                            ${j.nama}
                        </option>
                    `;
                });

            } catch (err) {
                console.error("Gagal load jenis rujukan", err);
            }

        } else {
            rujukanSection.style.display = "none";
        }

        // ================= LOAD TUJUAN RUJUKAN =================
        selectJenisRujukan.onchange = async function () {

            const jenisId = this.value;
            if (!jenisId) return;

            try {
                const res = await fetch(`/api/master/rujukan-keluar?jenis_id=${jenisId}`);
                const data = await res.json();

                selectRujukanKeluar.innerHTML = `<option value="">-- Pilih Tujuan --</option>`;

                data.forEach(r => {
                    selectRujukanKeluar.innerHTML += `
                        <option value="${r.id}">
                            ${r.nama}
                        </option>
                    `;
                });

            } catch (err) {
                console.error("Gagal load rujukan keluar", err);
            }
        };

        // ================= KONDISI =================
        const showKondisi =
            id && (text.includes("PULANG") || text.includes("MENINGGAL"));

        if (!showKondisi) {
            rowKondisi.style.display = "none";
            kontrolSection.style.display = "none";
            return;
        }

        rowKondisi.style.display = "grid";

        selectKondisi.innerHTML = `<option>Loading...</option>`;

        try {
            const res = await fetch(`/api/master/cara-pulang/${id}/kondisi`);
            const data = await res.json();

            selectKondisi.innerHTML = `<option value="">-- Pilih Kondisi --</option>`;

            data.forEach(item => {
                selectKondisi.innerHTML += `
                    <option value="${item.id}">
                        ${item.nama}
                    </option>
                `;
            });

        } catch (err) {
            console.error("Gagal load kondisi", err);
        }

        // ================= EVENT KONDISI =================
        selectKondisi.onchange = async function () {

            const textKondisi = this.options[this.selectedIndex]?.text.toUpperCase() || "";

            if (textKondisi.includes("BELUM")) {

                kontrolSection.style.display = "block";

                const now = new Date();
                now.setDate(now.getDate() + 1);

                const pad = n => n.toString().padStart(2, "0");

                inputTanggalKontrol.value =
                    now.getFullYear() + "-" +
                    pad(now.getMonth() + 1) + "-" +
                    pad(now.getDate());

                try {
                    const res = await fetch("/api/master/ruangan");
                    const data = await res.json();

                    selectRuanganKontrol.innerHTML = `<option value="">-- Pilih Ruangan --</option>`;

                    data.forEach(r => {
                        selectRuanganKontrol.innerHTML += `
                            <option value="${r.id}">
                                ${r.nama}
                            </option>
                        `;
                    });

                } catch (err) {
                    console.error("Gagal load ruangan", err);
                }

            } else {
                kontrolSection.style.display = "none";
            }
        };
    };

    // ================= 🔥 LOAD DOKTER =================
    async function loadDokterByJadwal() {

        const ruanganId = selectRuanganKontrol.value;
        const tanggal = inputTanggalKontrol.value;

        if (!ruanganId || !tanggal) return;

        const hari = getNamaHari(tanggal);

        try {
            const res = await fetch(`/api/master/jadwal-dokter?ruangan_id=${ruanganId}&hari=${hari}`);
            const data = await res.json();

            selectDokterKontrol.innerHTML = `<option value="">-- Pilih Dokter --</option>`;

            data.forEach(d => {
                selectDokterKontrol.innerHTML += `
                    <option value="${d.dokter_id}">
                        ${d.dokter_nama} (${d.jam_mulai} - ${d.jam_selesai})
                    </option>
                `;
            });

        } catch (err) {
            console.error("Gagal load dokter", err);
        }
    }

    // 🔥 trigger
    selectRuanganKontrol.onchange = loadDokterByJadwal;
    inputTanggalKontrol.onchange = loadDokterByJadwal;

    // ================= SIMPAN =================
    document.getElementById("btnSimpanRencana").onclick = () => {
        simpanRencanaPulang(kunjunganId);
    };
    
    loadCaraBayarRencana();
    initCaraBayarListener();
}
async function simpanRencanaPulang(kunjunganId) {

    const kondisi = document.getElementById("selectKondisiPulang").value;

    const payload = {
        kunjungan_id: kunjunganId,
        kunjungan_nginap_id: null,

        cara_pulang_id: document.getElementById("selectCaraPulang").value,
        kondisi_pulang_id: kondisi,
        keterangan: document.getElementById("keteranganPulang").value,
        tanggal_pulang: document.getElementById("tanggalPulang").value,

        // 🔥 TAMBAHAN RENCANA KONTROL
        ruangan_kontrol_id: document.getElementById("ruanganKontrol")?.value || null,
        dokter_kontrol_id: document.getElementById("dokterKontrol")?.value || null,
        cara_bayar_id: document.getElementById("carabayarRujukan")?.value || null,
        penjamin_id: document.getElementById("penjaminRujukan")?.value || null,
        tanggal_kontrol: document.getElementById("tanggalKontrol")?.value || null,

        // sementara optional
        nomor_antrian: null
    };

    // ================= VALIDASI =================
    if (!payload.kunjungan_id) {
        Swal.fire("Error", "Kunjungan tidak ada", "error");
        return;
    }

    if (!payload.cara_pulang_id) {
        Swal.fire("Error", "Cara pulang wajib dipilih", "error");
        return;
    }

    if (!payload.tanggal_pulang) {
        Swal.fire("Error", "Tanggal pulang wajib diisi", "error");
        return;
    }

    const rawatInapSec = document.getElementById("rawatInapSection");
    if (rawatInapSec && rawatInapSec.style.display !== "none" && typeof savePengantarRawatInap === "function") {
        const priOk = await savePengantarRawatInap(true);
        if (!priOk) return;
    }

    // 🔥 VALIDASI KHUSUS RENCANA KONTROL
    const kondisiText = document.getElementById("selectKondisiPulang")
        .selectedOptions[0]?.text?.toUpperCase();

    if (kondisiText === "BELUM SEMBUH") {

        if (!payload.tanggal_kontrol) {
            Swal.fire("Error", "Tanggal kontrol wajib diisi", "error");
            return;
        }

        if (!payload.dokter_kontrol_id) {
            Swal.fire("Error", "Dokter kontrol wajib dipilih", "error");
            return;
        }

        if (!payload.cara_bayar_id) {
            Swal.fire("Error", "Cara bayar wajib dipilih", "error");
            return;
        }
    }

    // ================= LOADING =================
    Swal.fire({
        title: "Menyimpan...",
        text: "Sedang memproses data rencana pulang",
        allowOutsideClick: false,
        didOpen: () => Swal.showLoading()
    });

    try {
        const res = await fetch("/api/klinik/rencana-pulang", {
            method: "POST",
            credentials: "include",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(payload)
        });

        if (!res.ok) {
            const text = await res.text();
            console.error("Response error:", text);

            Swal.fire("Error", "Gagal request: " + res.status, "error");
            return;
        }

        const result = await res.json();

        Swal.close();

        if (result.success) {
            Swal.fire({
                icon: "success",
                title: "Berhasil",
                text: result.msg,
                timer: 1500,
                showConfirmButton: false
            });

            document.getElementById("popupRencanaPulang").classList.add("hidden");
            loadPasien();

        } else {
            Swal.fire("Gagal", result.msg, "error");
        }

    } catch (err) {
        console.error("Fetch error:", err);

        Swal.close();
        Swal.fire("Error", "Gagal koneksi ke server", "error");
    }
}

function getNamaHari(dateString) {
    const hariList = [
        "Minggu", "Senin", "Selasa", "Rabu",
        "Kamis", "Jumat", "Sabtu"
    ];

    const date = new Date(dateString);
    return hariList[date.getDay()];
}

function closeRencanaPulang() {
    document.getElementById("popupRencanaPulang").classList.add("hidden");
}

async function loadCaraBayarRencana() {
    const select = document.getElementById("carabayarRujukan");

    if (!select) {
        console.error("select cara bayar tidak ditemukan (ID)");
        return;
    }

    try {
        const res = await fetch("/api/pendaftaran/pasien/options");
        const data = await res.json();

        select.innerHTML = `<option value="">-- Pilih Cara Bayar --</option>`;

        data.carabayar.forEach(item => {
            const opt = document.createElement("option");
            opt.value = item.cara_bayar_id;
            opt.textContent = item.cara_bayar_nama;
            select.appendChild(opt);
        });

    } catch (err) {
        console.error("ERROR load cara bayar:", err);
    }
}


function initCaraBayarListener() {
    const selectCara = document.getElementById("carabayarRujukan");
    const penjaminSelect = document.getElementById("penjaminRujukan");
    const rowNoSurat = document.getElementById("rowNoSuratKontrol");
    const inputNoSurat = document.getElementById("noSuratKontrol");

    if (!selectCara || !penjaminSelect) {
        console.error("Element cara bayar / penjamin tidak ditemukan");
        return;
    }

    // 🔥 reset event biar tidak numpuk
    selectCara.onchange = null;

    selectCara.onchange = async function () {

        const caraBayarId = this.value;
        const caraBayarText = this.options[this.selectedIndex]?.text || "";

        // =========================
        // 🔥 SHOW / HIDE NO SURAT
        // =========================
        if (rowNoSurat) {
            if (caraBayarText.toUpperCase() !== "UMUM" && caraBayarId) {
                rowNoSurat.style.display = "grid";
            } else {
                rowNoSurat.style.display = "none";
                if (inputNoSurat) inputNoSurat.value = "";
            }
        }

        // =========================
        // 🔥 LOAD PENJAMIN
        // =========================
        penjaminSelect.innerHTML = `<option value="">-- Pilih Penjamin --</option>`;
        if (!caraBayarId) return;

        try {
            const res = await fetch(`/api/pendaftaran/pasien/penjamin?cara_bayar_id=${caraBayarId}`);
            const list = await res.json();

            list.forEach(item => {
                const opt = document.createElement("option");
                opt.value = item.penjamin_id;
                opt.textContent = item.penjamin_nama;
                penjaminSelect.appendChild(opt);
            });

        } catch (err) {
            console.error("ERROR load penjamin:", err);
        }
    };
}

document.getElementById("btnSuratSehat").addEventListener("click", function () {
    openSuratSehat();
});


async function openSuratSehat() {

    if (!currentKunjunganID) {
        alert("Pilih kunjungan dulu");
        return;
    }

    const res = await fetch(`/api/klinik/surat-sehat/get/${currentKunjunganID}`);
    const json = await res.json();

    if (!json.success) {
        alert("Gagal ambil data");
        return;
    }

    const d = json.data;
    const f = d.fisik || {};

    // ================= HELPER =================
    function setText(id, value) {
        const el = document.getElementById(id);
        if (el) {
            el.innerText = (value !== null && value !== undefined && value !== "")
                ? value
                : "-";
        }
    }

    function setSrc(id, value) {
        const el = document.getElementById(id);
        if (el) el.src = value || "";
    }

    // ================= FORMAT TANGGAL =================
    function formatTanggalIndo(dateStr, kota = null) {
        const bulan = [
            "Januari","Februari","Maret","April","Mei","Juni",
            "Juli","Agustus","September","Oktober","November","Desember"
        ];

        const d = new Date(dateStr);
        const tanggal = `${d.getDate()} ${bulan[d.getMonth()]} ${d.getFullYear()}`;

        return kota ? `${kota.toUpperCase()}, ${tanggal}` : tanggal;
    }

    // ================= PASIEN =================
    setText("p_nama", d.pasien.nama);
    setText("p_umur", d.pasien.umur);
    setText("p_pekerjaan", d.pasien.pekerjaan);
    setText("p_alamat", d.pasien.alamat);

    // ================= FISIK (KIRI) =================
    setText("p_tb", f.tb);
    setText("p_bb", f.bb);
    setText("p_td", f.td);
    setText("p_nadi", f.nadi);
    setText("p_rr", f.rr);
    setText("p_kesadaran", f.kesadaran);
    setText("p_gcs", f.gcs);

    // ================= FISIK (KANAN) =================
    setText("p_saturasi", f.saturasi);
    setText("p_nyeri", f.skala_nyeri);
    setText("p_suhu", f.suhu);
    setText("p_imt", f.imt);
    setText("p_keterangan", f.keterangan);

    // ================= DOKTER =================
    setText("p_dokter", d.dokter);
    setSrc("p_ttd", d.ttd);

    // ================= HEADER + TANGGAL =================
    try {
        const rsRes = await fetch("/api/admin/profil_rs/get");
        const rsJson = await rsRes.json();

        if (rsJson.success && rsJson.data) {
            const rs = rsJson.data;

            setText("ssNamaKlinik", rs.nama_rs);
            setText("ssAlamatKlinik", rs.alamat);
            setText("ssKelurahanKlinik", rs.kelurahan_label);
            setSrc("ssLogoRS", rs.logo_icon);

            setText("p_tanggal", d.tanggal);
        } else {
            setText("p_tanggal", formatTanggalIndo(d.tanggal));
        }

    } catch (err) {
        console.error("Gagal ambil profil RS:", err);
        setText("p_tanggal", formatTanggalIndo(d.tanggal));
    }

    // ================= SHOW POPUP =================
    document.getElementById("popupSuratSehat").classList.remove("hidden");
}

function printSuratSehat() {
    window.print();
}

function closeSuratSehat() {
    console.log("CLICK CLOSE"); // debug
    document.getElementById("popupSuratSehat").classList.add("hidden");
}

document.getElementById("btnSuratSakit").addEventListener("click", function () {
    openSuratSakit();
});

async function openSuratSakit() {

    if (!currentKunjunganID) {
        alert("Pilih kunjungan dulu");
        return;
    }

    const res = await fetch(`/api/klinik/surat-sakit/get/${currentKunjunganID}`);
    const json = await res.json();

    if (!json.success) {
        alert("Gagal ambil data");
        return;
    }

    const d = json.data;

    // ================= HELPER =================
    function setText(id, value) {
        const el = document.getElementById(id);
        if (el) {
            el.innerText = (value !== null && value !== undefined && value !== "")
                ? value
                : "-";
        }
    }

    function setSrc(id, value) {
        const el = document.getElementById(id);
        if (el) el.src = value || "";
    }

    function formatTanggalIndo(dateStr, kota = null) {
        const bulan = [
            "Januari","Februari","Maret","April","Mei","Juni",
            "Juli","Agustus","September","Oktober","November","Desember"
        ];

        const d = new Date(dateStr);
        const tanggal = `${d.getDate()} ${bulan[d.getMonth()]} ${d.getFullYear()}`;

        return kota ? `${kota.toUpperCase()}, ${tanggal}` : tanggal;
    }

    // ================= PASIEN =================
    setText("ss_nama", d.pasien.nama);
    setText("ss_umur", d.pasien.umur);
    setText("ss_pekerjaan", d.pasien.pekerjaan);
    setText("ss_alamat", d.pasien.alamat);

    // ================= DIAGNOSA =================
    setText("ss_diagnosa", d.diagnosa);

    // ================= DOKTER =================
    setText("ss_dokter", d.dokter);
    setSrc("ss_ttd", d.ttd);

    // ================= HEADER + TANGGAL =================
    try {
        const rsRes = await fetch("/api/admin/profil_rs/get");
        const rsJson = await rsRes.json();

        if (rsJson.success && rsJson.data) {
            const rs = rsJson.data;

            // 🔥 FIX: pakai ID khusus surat sakit
            setText("ssNamaKlinik_sakit", rs.nama_rs);
            setText("ssAlamatKlinik_sakit", rs.alamat);
            setText("ssKelurahanKlinik_sakit", rs.kelurahan_label);
            setSrc("ssLogoRS_sakit", rs.logo_icon);

            setText("ss_tanggal", d.tanggal);

        } else {
            setText("ss_tanggal", formatTanggalIndo(d.tanggal));
        }

    } catch (err) {
        console.error("Gagal ambil profil RS:", err);
        setText("ss_tanggal", formatTanggalIndo(d.tanggal));
    }

    // ================= SHOW POPUP =================
    document.getElementById("popupSuratSakit").classList.remove("hidden");
}

function printSuratSakit() {
    window.print();
}

function closeSuratSakit() {
    document.getElementById("popupSuratSakit").classList.add("hidden");
}


// ==========================================
// STATE ORDER RADIOLOGI
// ==========================================
let orderRadList = [];

// ==========================================
// AUTOCOMPLETE RADIOLOGI
// ==========================================


function setupRadiologiAutocomplete(scope) {

    const input = scope.querySelector("#inputRad");
    const dropdown = scope.querySelector("#dropdownRad");
    const tableBody = scope.querySelector("#tableRadBody");
    const btnOpenRadList = scope.querySelector("#btnOpenRadList");

    if (!input || !dropdown || !tableBody) return;

    let items = [];
    let currentIndex = -1;

    // ======================================
    // FORMAT DATA RADIOLOGI
    // ======================================
    function flattenRadiologi(data) {
        const hasil = [];

        (data || []).forEach(modalitas => {
            (modalitas.tindakan || []).forEach(tindakan => {
                hasil.push({
                    radiologi_modalitas_id: modalitas.radiologi_modalitas_id,
                    radiologi_modalitas_nama: modalitas.radiologi_modalitas_nama,
                    radiologi_tindakan_id: tindakan.radiologi_tindakan_id,
                    tindakan_id: tindakan.tindakan_id,
                    nama: tindakan.radiologi_tindakan_nama,
                    dicom_modality: tindakan.radiologi_tindakan_dicom_modality,
                    tarif_tindakan_id: tindakan.tarif_tindakan_id,
                    tarif: Number(tindakan.tarif_total || 0),
                    template_hasil: tindakan.template_hasil,
                    template_kesimpulan: tindakan.template_kesimpulan,
                    komponen: tindakan.komponen || []
                });
            });
        });

        return hasil;
    }

    // ======================================
    // AMBIL DATA API
    // ======================================
    async function loadRadiologi(q = "") {
        const res = await fetch(
            `/api/soap/radiologi?q=${encodeURIComponent(q)}`
        );

        const json = await res.json();

        if (!res.ok || !json.success) {
            throw new Error(json.msg || "Gagal mengambil data Radiologi");
        }

        return flattenRadiologi(json.data);
    }

    // ======================================
    // AUTOCOMPLETE SAAT MENGETIK
    // ======================================
    async function search() {
        const q = input.value.trim();

        if (!q) {
            dropdown.style.display = "none";
            return;
        }

        try {
            items = await loadRadiologi(q);
            currentIndex = -1;

            dropdown.innerHTML = "";

            if (!items.length) {
                dropdown.innerHTML = `
                    <div class="dropdown-item">
                        Pemeriksaan tidak ditemukan
                    </div>
                `;
                dropdown.style.display = "block";
                return;
            }

            items.forEach((item, i) => {
                const opt = document.createElement("div");
                opt.className = "dropdown-item";

                opt.innerHTML = `
                    <div>
                        <strong>${item.nama}</strong>
                        <small style="display:block;color:#64748b;">
                            ${item.radiologi_modalitas_nama || ""}
                        </small>
                    </div>
                    <span>
                        Rp ${item.tarif.toLocaleString("id-ID")}
                    </span>
                `;

                opt.onclick = () => select(i);
                dropdown.appendChild(opt);
            });

            dropdown.style.display = "block";

        } catch (err) {
            console.error("Pencarian Radiologi:", err);
            dropdown.innerHTML = `
                <div class="dropdown-item">Gagal mengambil data</div>
            `;
            dropdown.style.display = "block";
        }
    }

    // ======================================
    // PILIH PEMERIKSAAN
    // ======================================
    function select(i) {
        const item = items[i];
        if (!item) return;

        const sudahAda = orderRadList.some(
            r => String(r.radiologi_tindakan_id) ===
                 String(item.radiologi_tindakan_id)
        );

        if (sudahAda) {
            Swal.fire({
                icon: "warning",
                title: "Pemeriksaan sudah dipilih",
                text: item.nama
            });
            return;
        }

        orderRadList.push({
            ...item,
            qty: 1
        });

        renderOrderRadiologi();

        input.value = "";
        dropdown.style.display = "none";
        input.focus();
    }

    // ======================================
    // RENDER TABEL ORDER
    // ======================================
    function renderOrderRadiologi() {
        if (!orderRadList.length) {
            tableBody.innerHTML = `
                <tr>
                    <td colspan="3" style="text-align:center;">
                        Belum ada order radiologi
                    </td>
                </tr>
            `;
            return;
        }

        tableBody.innerHTML = orderRadList.map((item, i) => `
            <tr>
                <td>${i + 1}</td>
                <td>
                    <strong>${item.nama}</strong>
                    <small style="display:block;color:#64748b;">
                        ${item.radiologi_modalitas_nama}
                        - Rp ${item.tarif.toLocaleString("id-ID")}
                    </small>
                </td>
                <td>
                    <button type="button"
                        class="btn-hapus"
                        onclick="hapusOrderRadiologi(${i})">
                        Hapus
                    </button>
                </td>
            </tr>
        `).join("");
    }

    // ======================================
    // EVENT INPUT
    // ======================================
    input.addEventListener("input", search);

    input.addEventListener("keydown", e => {
        if (dropdown.style.display !== "block") return;

        const opts = dropdown.querySelectorAll(".dropdown-item");

        if (e.key === "ArrowDown") {
            currentIndex = Math.min(currentIndex + 1, opts.length - 1);
            highlight();
            e.preventDefault();
        }

        if (e.key === "ArrowUp") {
            currentIndex = Math.max(currentIndex - 1, 0);
            highlight();
            e.preventDefault();
        }

        if (e.key === "Enter") {
            if (currentIndex >= 0 && opts[currentIndex]) {
                opts[currentIndex].click();
            } else if (items.length) {
                select(0);
            }
            e.preventDefault();
        }

        if (e.key === "Escape") {
            dropdown.style.display = "none";
        }
    });

    function highlight() {
        const opts = dropdown.querySelectorAll(".dropdown-item");
        opts.forEach(o => o.classList.remove("active"));

        if (opts[currentIndex]) {
            opts[currentIndex].classList.add("active");
            opts[currentIndex].scrollIntoView({ block: "nearest" });
        }
    }

    // ======================================
    // TUTUP AUTOCOMPLETE
    // ======================================
    document.addEventListener("click", e => {
        const wrapper = scope.querySelector(".radiologi-input-wrapper");

        if (wrapper && !wrapper.contains(e.target)) {
            dropdown.style.display = "none";
        }
    });

    // ======================================
    // IKON DAFTAR RADIOLOGI
    // BUKA MODAL, BUKAN DROPDOWN
    // ======================================
    if (btnOpenRadList) {
        btnOpenRadList.addEventListener("click", function(e) {
            e.preventDefault();
            e.stopPropagation();

            bukaPopupDaftarRadiologi();
        });
    }

}

// ==========================================
// POPUP DAFTAR RADIOLOGI
// ==========================================
async function bukaPopupDaftarRadiologi() {

    const modal = document.getElementById("modalRadList");
    const container = document.getElementById("radListContainer");

    if (!modal || !container) {
        console.error("Elemen modalRadList atau radListContainer belum tersedia");
        return;
    }

    modal.classList.remove("hidden");
    container.innerHTML = "<p>Memuat daftar pemeriksaan...</p>";

    try {
        const res = await fetch("/api/soap/radiologi?q=");
        const json = await res.json();

        if (!res.ok || !json.success) {
            throw new Error(json.msg || "Gagal mengambil daftar Radiologi");
        }

        const daftar = [];

        (json.data || []).forEach(modalitas => {
            (modalitas.tindakan || []).forEach(tindakan => {
                daftar.push({
                    radiologi_modalitas_id: modalitas.radiologi_modalitas_id,
                    radiologi_modalitas_nama: modalitas.radiologi_modalitas_nama,
                    radiologi_tindakan_id: tindakan.radiologi_tindakan_id,
                    tindakan_id: tindakan.tindakan_id,
                    nama: tindakan.radiologi_tindakan_nama,
                    dicom_modality: tindakan.radiologi_tindakan_dicom_modality,
                    tarif_tindakan_id: tindakan.tarif_tindakan_id,
                    tarif: Number(tindakan.tarif_total || 0),
                    template_hasil: tindakan.template_hasil,
                    template_kesimpulan: tindakan.template_kesimpulan,
                    komponen: tindakan.komponen || []
                });
            });
        });

        if (!daftar.length) {
            container.innerHTML = "<p>Belum ada pemeriksaan Radiologi.</p>";
            return;
        }

        // Kelompokkan berdasarkan modalitas
        const kelompok = {};

        daftar.forEach(item => {
            const nama = item.radiologi_modalitas_nama || "Lainnya";

            if (!kelompok[nama]) kelompok[nama] = [];
            kelompok[nama].push(item);
        });

        container.innerHTML = Object.entries(kelompok).map(([nama, list]) => `
            <div class="rad-group">
                <h4>${nama}</h4>

                ${list.map(item => {
                    const checked = orderRadList.some(
                        r => String(r.radiologi_tindakan_id) ===
                             String(item.radiologi_tindakan_id)
                    );

                    return `
                        <label class="rad-list-item">
                            <input type="checkbox"
                                class="rad-checkbox"
                                ${checked ? "checked" : ""}
                                data-id="${item.radiologi_tindakan_id}">
                            <span>
                                <strong>${item.nama}</strong>
                                <small>
                                    ${item.dicom_modality || ""}
                                    - Rp ${item.tarif.toLocaleString("id-ID")}
                                </small>
                            </span>
                        </label>
                    `;
                }).join("")}
            </div>
        `).join("");

        // Simpan referensi data untuk event checkbox
        container.querySelectorAll(".rad-checkbox").forEach(chk => {
            chk.addEventListener("change", function() {
                const item = daftar.find(
                    r => String(r.radiologi_tindakan_id) === this.dataset.id
                );

                if (!item) return;

                if (this.checked) {
                    const exists = orderRadList.some(
                        r => String(r.radiologi_tindakan_id) ===
                             String(item.radiologi_tindakan_id)
                    );

                    if (!exists) {
                        orderRadList.push({ ...item, qty: 1 });
                    }
                } else {
                    orderRadList = orderRadList.filter(
                        r => String(r.radiologi_tindakan_id) !==
                             String(item.radiologi_tindakan_id)
                    );
                }

                const tbody = document.getElementById("tableRadBody");
                if (tbody) {
                    renderOrderRadiologiGlobal(tbody);
                }
            });
        });

    } catch (err) {
        console.error("Popup Radiologi:", err);
        container.innerHTML = `<p>Gagal memuat daftar: ${err.message}</p>`;
    }
}

// ==========================================
// RENDER ORDER RADIOLOGI DARI POPUP
// ==========================================
function renderOrderRadiologiGlobal(tableBody) {

    if (!orderRadList.length) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="3" style="text-align:center;">
                    Belum ada order radiologi
                </td>
            </tr>
        `;
        return;
    }

    tableBody.innerHTML = orderRadList.map((item, i) => `
        <tr>
            <td>${i + 1}</td>
            <td>
                <strong>${item.nama}</strong>
                <small style="display:block;color:#64748b;">
                    ${item.radiologi_modalitas_nama}
                    - Rp ${item.tarif.toLocaleString("id-ID")}
                </small>
            </td>
            <td>
                <button type="button" class="btn-hapus"
                    onclick="hapusOrderRadiologi(${i})">
                    Hapus
                </button>
            </td>
        </tr>
    `).join("");
}

// ==========================================
// TUTUP POPUP RADIOLOGI
// ==========================================
function tutupPopupDaftarRadiologi() {
    document.getElementById("modalRadList")?.classList.add("hidden");
}

// ==========================================
// HAPUS ORDER RADIOLOGI
// ==========================================
function hapusOrderRadiologi(index) {

    orderRadList.splice(index, 1);

    const tableBody = document.getElementById("tableRadBody");

    if (!tableBody) return;

    if (!orderRadList.length) {

        tableBody.innerHTML = `
            <tr>
                <td colspan="3" style="text-align:center;">
                    Belum ada order radiologi
                </td>
            </tr>
        `;

        return;
    }

    tableBody.innerHTML = orderRadList.map((item, i) => `

        <tr>
            <td>${i + 1}</td>

            <td>
                <strong>${item.nama}</strong>
                <small style="display:block;color:#64748b;">
                    ${item.radiologi_modalitas_nama}
                    - Rp ${item.tarif.toLocaleString("id-ID")}
                </small>
            </td>

            <td>
                <button
                    type="button"
                    class="btn-hapus"
                    onclick="hapusOrderRadiologi(${i})">
                    Hapus
                </button>
            </td>
        </tr>

    `).join("");
}


/* ================================================================
   RESUME MEDIS — JavaScript Module v1.0.0
   ================================================================ */

// ── State ───────────────────────────────────────────────────────
let _resumeKunjunganId  = null;
let _resumePasienId     = null;
let _resumeId           = null;   // null = belum ada
let _resumeTtdMaster    = null;   // path TTD tersimpan (resume / dokter_mst)
let _resumeDokterNama   = '-';
let _ttdHasDrawn        = false;
let _ttdUseMaster       = false;

// ── Helper: safe HTML (whitelist <br> only) ───────────────────
function safeResumeHtml(str) {
    if (!str) return '-';
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/&lt;br\s*\/?&gt;/gi, '<br>')
        .replace(/\n/g, '<br>');
}

function safeResumeText(str) {
    if (!str) return '-';
    return String(str).trim();
}

function caraKeluarLabel(v) {
    const map = {1:'Diijinkan Pulang',2:'Melarikan Diri',3:'Pindah Rumah Sakit',4:'Pulang Atas Permintaan Sendiri',5:'Dirujuk Ke...'};
    return v ? (map[+v] || v) : '-';
}
function keadaanKeluarLabel(v) {
    const map = {1:'Sembuh',2:'Membaik',3:'Belum Sembuh',4:'Meninggal < 48 Jam'};
    return v ? (map[+v] || v) : '-';
}

// ── Load & Render Resume Tab ──────────────────────────────────
async function loadResumeMedisTab(kunjungan_id, pasien_id) {
    _resumeKunjunganId = kunjungan_id;
    _resumePasienId    = pasien_id;
    _resumeId          = null;

    // Reset UI
    document.getElementById('resumeKunjunganCard').classList.add('hidden');
    document.getElementById('resumeEmpty').style.display = 'block';
    document.getElementById('resumeRiwayatSection').classList.add('hidden');
    document.getElementById('btnCetakResume').classList.add('hidden');
    document.getElementById('btnBuatResume').textContent = '+ Buat Resume';

    try {
        const [statusRes, riwayatRes] = await Promise.all([
            fetch(`/api/rekam_medis/resume/status/${kunjungan_id}`).then(r => r.json()),
            fetch(`/api/rekam_medis/resume/riwayat/${pasien_id}?exclude_kunjungan=${kunjungan_id}`).then(r => r.json())
        ]);

        // Badge
        updateResumeBadge(statusRes.exists);

        if (statusRes.exists) {
            _resumeId = statusRes.resume_id;
            // Load full detail
            const detail = await fetch(`/api/rekam_medis/resume/${kunjungan_id}`).then(r => r.json());
            if (detail.exists) renderResumeCard(detail.header, detail.diagnosa || []);
            document.getElementById('btnBuatResume').textContent = '✏ Edit Resume';
            document.getElementById('btnCetakResume').classList.remove('hidden');
        }

        // Riwayat
        if (Array.isArray(riwayatRes) && riwayatRes.length > 0) {
            renderRiwayatResume(riwayatRes);
        }
    } catch (err) {
        console.error('loadResumeMedisTab error:', err);
    }
}

function updateResumeBadge(exists) {
    const badge = document.getElementById('badgeResume');
    if (!badge) return;
    badge.classList.remove('hidden', 'tab-badge-ok', 'tab-badge-empty');
    if (exists) {
        badge.textContent = 'Sudah Dibuat';
        badge.classList.add('tab-badge-ok');
    } else {
        badge.textContent = 'Belum Diisi';
        badge.classList.add('tab-badge-empty');
    }
}

function renderResumeCard(h, diagnosa) {
    // Header fields
    _resumeTtdMaster  = h.ttd_path || h.dokter_ttd_master || null;
    _resumeDokterNama = h.dokter_nama || '-';
    document.getElementById('rcPoli').textContent   = h.poli_nama || '-';
    document.getElementById('rcDokter').textContent = _resumeDokterNama;
    document.getElementById('rcTanggal').textContent = h.tanggal_resume ? h.tanggal_resume.substring(0,10) : '-';
    document.getElementById('rcCaraBayar').textContent = h.cara_bayar_nama || '-';

    // Clinical fields (safe HTML rendering)
    const setHtml = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.innerHTML = safeResumeHtml(val);
    };

    setHtml('rcAnamnesis',    h.anamnesis);
    setHtml('rcAlergi',       h.riwayat_alergi);
    setHtml('rcFisik',        h.pemeriksaan_fisik);
    setHtml('rcDiagnosaSekunder', h.diagnosa_sekunder);
    setHtml('rcOperasi',      h.nama_operasi);
    setHtml('rcLab',          h.laboratorium);
    setHtml('rcRadio',        h.radiologi);
    setHtml('rcPenunjangLain','');
    setHtml('rcTerapi',       h.terapi);
    setHtml('rcTindakLanjut', h.tindak_lanjut);

    document.getElementById('rcDiagnosaUtama').textContent = '';
    if (h.icd10_utama) {
        // Find utama from diagnosa array OR h.icd10_utama
        const utama = diagnosa.find(d => d.jenis === 'utama' || d.jenis === null || d.jenis === '');
        const nama = utama ? utama.nama_diagnosa : '';
        document.getElementById('rcDiagnosaUtama').textContent = `${nama}${h.icd10_utama ? ' (' + h.icd10_utama + ')' : ''}`;
    } else {
        const utama = diagnosa.find(d => !d.jenis || d.jenis === 'utama');
        document.getElementById('rcDiagnosaUtama').textContent = utama ? `${utama.nama_diagnosa} (${utama.kode_icd10 || ''})`.trim() : '-';
    }

    document.getElementById('rcCaraKeluar').textContent   = caraKeluarLabel(h.cara_keluar);
    document.getElementById('rcKeadaanKeluar').textContent = keadaanKeluarLabel(h.keadaan_keluar);
    document.getElementById('rcDirujuk').textContent       = h.dirujuk_ke || '-';

    // Verifikasi bar
    renderResumeVerifBar(h);

    // Show card, hide empty
    document.getElementById('resumeKunjunganCard').classList.remove('hidden');
    document.getElementById('resumeEmpty').style.display = 'none';
}

function renderResumeVerifBar(h) {
    const verifBar   = document.getElementById('resumeVerifBar');
    const verifEmpty = document.getElementById('resumeVerifEmpty');
    const ttdImg     = document.getElementById('resumeVerifTtdImg');
    if (h.verifikasi_dokter) {
        verifBar.classList.remove('hidden');
        verifEmpty.classList.add('hidden');
        document.getElementById('resumeVerifNama').textContent = h.verifikasi_dokter_nama || '-';
        document.getElementById('resumeVerifAt').textContent   = h.verifikasi_dokter_at ? h.verifikasi_dokter_at.substring(0,16) : '-';
        if (ttdImg && h.ttd_path) {
            ttdImg.src = h.ttd_path + '?t=' + Date.now();
            ttdImg.classList.remove('hidden');
        } else if (ttdImg) {
            ttdImg.classList.add('hidden');
        }
    } else {
        verifBar.classList.add('hidden');
        verifEmpty.classList.remove('hidden');
        if (ttdImg) ttdImg.classList.add('hidden');
    }
}

function renderRiwayatResume(list) {
    const container = document.getElementById('resumeRiwayatList');
    container.innerHTML = list.map((r, i) => `
        <div class="riwayat-item">
            <div class="riwayat-toggle" onclick="toggleRiwayatItem(this)">
                <div class="riwayat-toggle-left">
                    <span class="riwayat-toggle-poli">${r.poli_nama || '-'}</span>
                    <span class="riwayat-toggle-date">📅 ${r.tanggal_resume ? r.tanggal_resume.substring(0,10) : '-'}</span>
                    ${r.verifikasi_dokter ? '<span class="tab-badge tab-badge-ok">✔ Terverifikasi</span>' : ''}
                </div>
                <span class="riwayat-toggle-arrow">▼</span>
            </div>
            <div class="riwayat-body">
                <div class="riwayat-body-grid">
                    <div class="riwayat-field"><label>Dokter</label><div>${r.dokter_nama || '-'}</div></div>
                    <div class="riwayat-field"><label>Cara Bayar</label><div>${r.cara_bayar_nama || '-'}</div></div>
                    <div class="riwayat-field"><label>Anamnesis</label><div>${safeResumeHtml(r.anamnesis)}</div></div>
                    <div class="riwayat-field"><label>Pemeriksaan Fisik</label><div>${safeResumeHtml(r.pemeriksaan_fisik)}</div></div>
                    <div class="riwayat-field"><label>Terapi</label><div>${safeResumeHtml(r.terapi)}</div></div>
                    <div class="riwayat-field"><label>Tindak Lanjut</label><div>${safeResumeHtml(r.tindak_lanjut)}</div></div>
                </div>
            </div>
        </div>
    `).join('');
    document.getElementById('resumeRiwayatSection').classList.remove('hidden');
}

function toggleRiwayatItem(toggleEl) {
    const body = toggleEl.nextElementSibling;
    const arrow = toggleEl.querySelector('.riwayat-toggle-arrow');
    body.classList.toggle('open');
    arrow.textContent = body.classList.contains('open') ? '▲' : '▼';
}

// ── Tarik Data SOAP ───────────────────────────────────────────
async function tarikDataSOAP() {
    if (!_resumeKunjunganId) return;
    try {
        const data = await fetch(`/api/rekam_medis/resume/tarik-soap/${_resumeKunjunganId}`).then(r => r.json());
        if (data.error) { alert('Gagal tarik data: ' + data.error); return; }
        fillResumeModal(data);
        openResumeModal();
    } catch (err) {
        alert('Error tarik data SOAP: ' + err.message);
    }
}

// ── Modal Form ────────────────────────────────────────────────
function openResumeModal(prefill) {
    if (prefill) fillResumeModal(prefill);
    document.getElementById('modalResumeMedis').classList.remove('hidden');
    document.getElementById('modalResumeTitle').textContent = _resumeId ? 'Edit Resume Medis' : 'Buat Resume Medis';
}

function closeResumeModal() {
    document.getElementById('modalResumeMedis').classList.add('hidden');
}

function fillResumeModal(d) {
    const set = (id, val) => { const el = document.getElementById(id); if (el) el.value = val || ''; };
    set('mrf_tanggal',           d.tanggal_resume || '');
    set('mrf_cara_bayar',        d.cara_bayar_nama || '');
    set('mrf_dokter_nama',       d.dokter_nama || '');
    set('mrf_poli',              d.poli_nama || '');
    set('mrf_anamnesis',         d.anamnesis || '');
    set('mrf_alergi',            d.riwayat_alergi || '');
    set('mrf_fisik',             d.pemeriksaan_fisik || '');
    set('mrf_diagnosa_utama',    d.diagnosa_utama || d.anamnesis_diagnosa || '');
    set('mrf_icd10_utama',       d.icd10_utama || '');
    set('mrf_diagnosa_sekunder', d.diagnosa_sekunder || '');
    set('mrf_operasi',           d.nama_operasi || '');
    set('mrf_laboratorium',      d.laboratorium || '');
    set('mrf_radiologi',         d.radiologi || '');
    set('mrf_penunjang_lain',    d.penunjang_lain || '');
    set('mrf_terapi',            d.terapi || '');
    set('mrf_tindak_lanjut',     d.tindak_lanjut || '');
    if (d.cara_keluar) document.getElementById('mrf_cara_keluar').value = d.cara_keluar;
    if (d.keadaan_keluar) document.getElementById('mrf_keadaan_keluar').value = d.keadaan_keluar;
    set('mrf_dirujuk', d.dirujuk_ke || '');
}

async function fillModalFromExisting() {
    if (!_resumeKunjunganId) return;
    const detail = await fetch(`/api/rekam_medis/resume/${_resumeKunjunganId}`).then(r => r.json());
    if (!detail.exists) return;
    const h = detail.header;
    // Map header fields to modal fields
    fillResumeModal({
        tanggal_resume:    h.tanggal_resume ? h.tanggal_resume.substring(0,16) : '',
        cara_bayar_nama:   h.cara_bayar_nama,
        dokter_nama:       h.dokter_nama,
        poli_nama:         h.poli_nama,
        anamnesis:         h.anamnesis,
        riwayat_alergi:    h.riwayat_alergi,
        pemeriksaan_fisik: h.pemeriksaan_fisik,
        diagnosa_utama:    (detail.diagnosa || []).find(d => !d.jenis || d.jenis === 'utama')?.nama_diagnosa || '',
        icd10_utama:       h.icd10_utama,
        diagnosa_sekunder: h.diagnosa_sekunder,
        nama_operasi:      h.nama_operasi,
        laboratorium:      h.laboratorium,
        radiologi:         h.radiologi,
        terapi:            h.terapi,
        tindak_lanjut:     h.tindak_lanjut,
        cara_keluar:       h.cara_keluar,
        keadaan_keluar:    h.keadaan_keluar,
        dirujuk_ke:        h.dirujuk_ke,
    });
}

async function simpanResume() {
    if (!_resumeKunjunganId || !_resumePasienId) return;
    const val = id => document.getElementById(id)?.value;

    const payload = {
        kunjungan_id:     _resumeKunjunganId,
        pasien_id:        _resumePasienId,
        tanggal_resume:   val('mrf_tanggal'),
        cara_bayar_nama:  val('mrf_cara_bayar'),
        dokter_nama:      val('mrf_dokter_nama'),
        poli_nama:        val('mrf_poli'),
        anamnesis:        val('mrf_anamnesis'),
        riwayat_alergi:   val('mrf_alergi'),
        pemeriksaan_fisik:val('mrf_fisik'),
        icd10_utama:      val('mrf_icd10_utama'),
        diagnosa_sekunder:val('mrf_diagnosa_sekunder'),
        nama_operasi:     val('mrf_operasi'),
        laboratorium:     val('mrf_laboratorium'),
        radiologi:        val('mrf_radiologi'),
        penunjang_lain:   val('mrf_penunjang_lain'),
        terapi:           val('mrf_terapi'),
        tindak_lanjut:    val('mrf_tindak_lanjut'),
        cara_keluar:      val('mrf_cara_keluar') || null,
        keadaan_keluar:   val('mrf_keadaan_keluar') || null,
        dirujuk_ke:       val('mrf_dirujuk'),
        status:           'final',
        diagnosa:         [{
            jenis:         'utama',
            nama_diagnosa: val('mrf_diagnosa_utama'),
            kode_icd10:    val('mrf_icd10_utama')
        }].filter(d => d.nama_diagnosa)
    };

    const btn = document.getElementById('btnSimpanResume');
    btn.disabled = true;
    btn.textContent = 'Menyimpan...';

    try {
        const res = await fetch('/api/rekam_medis/resume/upsert', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(payload)
        });
        const result = await res.json();
        if (result.success) {
            _resumeId = result.resume_id;
            closeResumeModal();
            await loadResumeMedisTab(_resumeKunjunganId, _resumePasienId);
        } else {
            alert('Gagal simpan: ' + (result.error || 'Unknown error'));
        }
    } catch (err) {
        alert('Error: ' + err.message);
    } finally {
        btn.disabled = false;
        btn.textContent = '💾 Simpan Resume';
    }
}

// ── Verifikasi Dokter DPJP (Tanda Tangan Digital) ─────────────
let _ttdCanvasInitialized = false;

function initTtdCanvas() {
    const canvas = document.getElementById('ttdResumeCanvas');
    if (!canvas) return;

    // Resize canvas buffer to match CSS display size
    const rect = canvas.getBoundingClientRect();
    canvas.width  = rect.width  || 480;
    canvas.height = rect.height || 190;

    const ctx = canvas.getContext('2d');
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth   = 2.2;
    ctx.lineCap     = 'round';
    ctx.lineJoin    = 'round';

    if (_ttdCanvasInitialized) return;
    _ttdCanvasInitialized = true;

    let drawing = false;

    const getPos = (e) => {
        const r = canvas.getBoundingClientRect();
        const clientX = e.touches ? e.touches[0].clientX : e.clientX;
        const clientY = e.touches ? e.touches[0].clientY : e.clientY;
        return {
            x: (clientX - r.left) * (canvas.width / r.width),
            y: (clientY - r.top)  * (canvas.height / r.height)
        };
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

    canvas.addEventListener('mousedown', startDraw);
    canvas.addEventListener('mousemove', moveDraw);
    window.addEventListener('mouseup', endDraw);

    canvas.addEventListener('touchstart', startDraw, { passive: false });
    canvas.addEventListener('touchmove', moveDraw, { passive: false });
    canvas.addEventListener('touchend', endDraw);
}

function clearTtdCanvas() {
    const canvas = document.getElementById('ttdResumeCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    _ttdHasDrawn = false;
}

function showTtdMasterMode() {
    _ttdUseMaster = true;
    document.getElementById('ttdMasterPreviewWrap').classList.remove('hidden');
    document.getElementById('ttdCanvasWrap').classList.add('hidden');
}

function showTtdCanvasMode() {
    _ttdUseMaster = false;
    document.getElementById('ttdMasterPreviewWrap').classList.add('hidden');
    document.getElementById('ttdCanvasWrap').classList.remove('hidden');
    const btnMaster = document.getElementById('btnTtdPakaiMaster');
    if (btnMaster) {
        btnMaster.classList.toggle('hidden', !_resumeTtdMaster);
    }
    requestAnimationFrame(() => {
        initTtdCanvas();
        clearTtdCanvas();
    });
}

function openTtdResumeModal() {
    if (!_resumeId) return;
    document.getElementById('ttdModalDokterNama').textContent = _resumeDokterNama || '-';
    document.getElementById('modalTtdResume').classList.remove('hidden');

    if (_resumeTtdMaster) {
        document.getElementById('ttdMasterPreviewImg').src = _resumeTtdMaster + '?t=' + Date.now();
        showTtdMasterMode();
    } else {
        showTtdCanvasMode();
    }
}

function closeTtdResumeModal() {
    document.getElementById('modalTtdResume').classList.add('hidden');
}

async function submitTtdVerifikasi() {
    if (!_resumeId) return;

    const payload = { action: 'sign' };
    if (_ttdUseMaster && _resumeTtdMaster) {
        payload.use_master = true;
    } else {
        if (!_ttdHasDrawn) {
            alert('Silakan bubuhkan tanda tangan digital DPJP terlebih dahulu.');
            return;
        }
        const canvas = document.getElementById('ttdResumeCanvas');
        payload.ttd_base64 = canvas.toDataURL('image/png');
    }

    const btn = document.getElementById('btnTtdSubmit');
    btn.disabled = true;
    btn.textContent = 'Memverifikasi...';

    try {
        const res = await fetch(`/api/rekam_medis/resume/verifikasi/${_resumeId}`, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(payload)
        });
        const result = await res.json();
        if (result.success) {
            if (result.ttd_path) _resumeTtdMaster = result.ttd_path;
            closeTtdResumeModal();
            renderResumeVerifBar({
                verifikasi_dokter:       result.verified,
                verifikasi_dokter_nama:  result.nama,
                verifikasi_dokter_at:    result.at,
                ttd_path:                result.ttd_path
            });
            updateResumeBadge(true);
        } else {
            alert('Gagal verifikasi: ' + (result.error || 'Unknown error'));
        }
    } catch (err) {
        alert('Error: ' + err.message);
    } finally {
        btn.disabled = false;
        btn.textContent = '✔ Verifikasi & Tandatangani';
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
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ action: 'cancel' })
        });
        const result = await res.json();
        if (result.success) {
            renderResumeVerifBar({
                verifikasi_dokter:       result.verified,
                verifikasi_dokter_nama:  result.nama,
                verifikasi_dokter_at:    result.at,
                ttd_path:                result.ttd_path
            });
            updateResumeBadge(true);
        } else {
            alert('Gagal membatalkan verifikasi: ' + result.error);
        }
    } catch (err) {
        alert('Error: ' + err.message);
    }
}

// ── Print Resume Medis ────────────────────────────────────────
function cetakResumeMedis() {
    if (!_resumeId) return;
    window.open(`/klinik/print/resume-medis/${_resumeId}`, '_blank');
}

// ── Hook into Tab System ──────────────────────────────────────
document.addEventListener('DOMContentLoaded', function() {

    // Tab switching — resume needs lazy load
    document.querySelectorAll('.tab-btn[data-tab="tabResume"]').forEach(btn => {
        btn.addEventListener('click', () => {
            if (_resumeKunjunganId) {
                loadResumeMedisTab(_resumeKunjunganId, _resumePasienId);
            }
        });
    });

    // Buttons
    document.getElementById('btnTarikSOAP')?.addEventListener('click', tarikDataSOAP);
    document.getElementById('btnCetakResume')?.addEventListener('click', cetakResumeMedis);
    document.getElementById('btnBuatResume')?.addEventListener('click', async () => {
        if (_resumeId) await fillModalFromExisting();
        openResumeModal();
    });
    document.getElementById('btnBatalResume')?.addEventListener('click', closeResumeModal);
    document.getElementById('btnTutupModalResume')?.addEventListener('click', closeResumeModal);
    document.getElementById('btnSimpanResume')?.addEventListener('click', simpanResume);
    document.getElementById('btnVerifResume')?.addEventListener('click', () => verifikasiResume(false));
    document.getElementById('btnBatalVerifResume')?.addEventListener('click', () => verifikasiResume(true));

    // Modal TTD Digital DPJP
    document.getElementById('btnTtdClose')?.addEventListener('click', closeTtdResumeModal);
    document.getElementById('btnTtdBatal')?.addEventListener('click', closeTtdResumeModal);
    document.getElementById('btnTtdClear')?.addEventListener('click', clearTtdCanvas);
    document.getElementById('btnTtdGambarUlang')?.addEventListener('click', showTtdCanvasMode);
    document.getElementById('btnTtdPakaiMaster')?.addEventListener('click', showTtdMasterMode);
    document.getElementById('btnTtdSubmit')?.addEventListener('click', submitTtdVerifikasi);
    document.getElementById('modalTtdResume')?.addEventListener('click', function(e) {
        if (e.target === this) closeTtdResumeModal();
    });

    // Close modal on overlay click
    document.getElementById('modalResumeMedis')?.addEventListener('click', function(e) {
        if (e.target === this) closeResumeModal();
    });
});

// ── Called from openPanelPeriksa / tab switch ─────────────────
// Expose so the existing openPanelPeriksa can call it:
window._resumeSetContext = function(kunjungan_id, pasien_id) {
    _resumeKunjunganId = kunjungan_id;
    _resumePasienId    = pasien_id;
    _resumeId          = null;
    if (kunjungan_id) {
        fetch(`/api/rekam_medis/resume/status/${kunjungan_id}`)
            .then(r => r.json())
            .then(res => updateResumeBadge(!!res.exists))
            .catch(() => {});
    }
};


/* =====================================================
   INFORMED CONSENT (RM. 029/FORM/RM/VI/2022)
   ===================================================== */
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

async function openInformConsentModal(kunjunganId) {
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

        // Pemberian Informasi
        document.getElementById("ic_dpjp").value = c.dpjp || p.nama_dokter || "";
        document.getElementById("ic_pemberi_informasi").value = c.pemberi_informasi || p.nama_dokter || "";
        document.getElementById("ic_penerima_informasi").value = c.penerima_informasi || p.nama_lengkap || "";

        // 11 baris informasi
        IC_INFO_KEYS.forEach(([infoKey, cekKey]) => {
            let defaultVal = "";
            if (!json.exists && infoKey === "info_diagnosa") defaultVal = p.default_diagnosa || "";
            if (!json.exists && infoKey === "info_tindakan") defaultVal = p.default_tindakan || "";
            document.getElementById(`ic_${infoKey}`).value = c[infoKey] ?? defaultVal;
            document.getElementById(`ic_${cekKey}`).checked = Boolean(c[cekKey]);
        });

        // Persetujuan Tindakan Medis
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
        const todayStr = now.toISOString().slice(0, 10);
        const timeStr = now.toTimeString().slice(0, 5);
        document.getElementById("ic_tanggal_persetujuan").value = c.tanggal_persetujuan || todayStr;
        document.getElementById("ic_pukul_persetujuan").value = c.pukul_persetujuan || timeStr;

        // Nama penanda tangan
        document.getElementById("ic_nama_dokter_ttd").value = c.nama_dokter_ttd || p.nama_dokter || "";
        document.getElementById("ic_nama_pasien_wali_ttd").value = c.nama_pasien_wali_ttd || p.nama_lengkap || "";
        document.getElementById("ic_hub_kel_pasien_wali").value = c.hub_kel_pasien_wali || "Yang Bersangkutan";
        document.getElementById("ic_nama_saksi_1").value = c.nama_saksi_1 || "";
        document.getElementById("ic_hub_kel_saksi_1").value = c.hub_kel_saksi_1 || "";
        document.getElementById("ic_nama_saksi_2").value = c.nama_saksi_2 || "";
        document.getElementById("ic_perawat_saksi_2").value = c.perawat_saksi_2 || "";

        // Load TTD canvas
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
}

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
        // Tandai tombol di tabel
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

document.addEventListener("click", (e) => {
    const icBtn = e.target.closest(".btn-inform-consent");
    if (icBtn) {
        const kid = icBtn.dataset.kunjunganid;
        if (kid) openInformConsentModal(kid);
        return;
    }

    const clearBtn = e.target.closest("[data-clear-pad]");
    if (clearBtn) {
        clearICPad(clearBtn.dataset.clearPad);
    }
});

function closeInformConsentModal() {
    const modal = document.getElementById("modalInformConsent");
    if (modal) modal.classList.add("hidden");
    document.body.classList.remove("ic-no-scroll");
}

document.getElementById("btnCloseICModal")?.addEventListener("click", closeInformConsentModal);

document.getElementById("btnBatalIC")?.addEventListener("click", closeInformConsentModal);

document.getElementById("modalInformConsent")?.addEventListener("click", (e) => {
    if (e.target.id === "modalInformConsent") {
        closeInformConsentModal();
    }
});

document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
        const modal = document.getElementById("modalInformConsent");
        if (modal && !modal.classList.contains("hidden")) {
            closeInformConsentModal();
        }
    }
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
    if (saved) {
        window.open(`/klinik/print/inform-consent/${kid}`, "_blank");
    }
});


/* =====================================================
   UPGRADE TAMBAH CATATAN SOAP (KONTEKS, NAVIGASI, BADGE)
   ===================================================== */
function populateSOAPContextBar() {
    const txt = (id) => document.getElementById(id)?.innerText?.trim() || "-";
    const set = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val || "-";
    };

    set("soapCtxNama", txt("panelPasienNama"));
    const rm = txt("panelPasienRM");
    const kunj = txt("panelPasienKunjungan");
    set("soapCtxRM", kunj && kunj !== "-" ? `${rm} / ${kunj}` : rm);
    set("soapCtxUmur", txt("panelPasienUmur"));
    set("soapCtxRuangan", txt("panelPasienRuangan"));
    set("soapCtxDokter", txt("panelPasienDokter"));

    const cb = txt("panelPasienCaraBayar");
    const pen = txt("panelPasienPenjamin");
    set("soapCtxBayar", pen && pen !== "-" && pen !== cb ? `${cb} (${pen})` : cb);
}

function buildCombinedAnamnesa() {
    const utama = document.getElementById("inputAnamnesa")?.value.trim() || "";
    const rPenyakit = document.getElementById("inputRiwayatPenyakit")?.value.trim() || "";
    const rObat = document.getElementById("inputRiwayatPengobatan")?.value.trim() || "";

    const parts = [];
    if (utama) parts.push(utama);
    if (rPenyakit && !utama.includes(rPenyakit)) parts.push(`Riwayat Penyakit: ${rPenyakit}`);
    if (rObat && !utama.includes(rObat)) parts.push(`Riwayat Pengobatan: ${rObat}`);
    return parts.join("\n");
}

function setSOAPBadge(badgeId, isFilled, emptyLabel = "Opsional") {
    const el = document.getElementById(badgeId);
    if (!el) return;
    el.classList.remove("badge-filled", "badge-empty", "badge-optional");
    if (isFilled) {
        el.textContent = "Terisi";
        el.classList.add("badge-filled");
    } else if (emptyLabel === "Kosong") {
        el.textContent = "Kosong";
        el.classList.add("badge-empty");
    } else {
        el.textContent = "Opsional";
        el.classList.add("badge-optional");
    }
}

function updateSOAPSectionBadges() {
    const val = (id) => document.getElementById(id)?.value?.trim() || "";

    const sFilled = !!(
        val("inputAnamnesa") ||
        val("inputRiwayatPenyakit") ||
        val("inputRiwayatPengobatan") ||
        val("inputAlergiObat") ||
        val("inputAlergiMakanan")
    );
    setSOAPBadge("badgeSecS", sFilled, "Kosong");

    const oIds = [
        "inputKesadaran", "inputGCS_E", "inputGCS_V", "inputGCS_M",
        "inputTD_Sistolik", "inputTD_Diastolik", "inputNadi", "inputRR",
        "inputSuhu", "inputBB", "inputTB", "inputSaturasi", "inputSkalaNyeri",
        "inputCatatanFisik"
    ];
    const oFilled = oIds.some((id) => val(id) !== "");
    setSOAPBadge("badgeSecO", oFilled, "Opsional");

    const aFilled = (
        (typeof diagnosa10List !== "undefined" && diagnosa10List.length > 0) ||
        (typeof diagnosa9List !== "undefined" && diagnosa9List.length > 0) ||
        document.querySelectorAll("#tabelDiagnosaX tbody tr, #tabelDiagnosaIX tbody tr").length > 0
    );
    setSOAPBadge("badgeSecA", aFilled, "Opsional");

    const pFilled = (
        val("inputInstruksiEdukasi") !== "" ||
        document.querySelectorAll("#tabelTindakan tbody tr, #tabelResep tbody tr, #tabelLab tbody tr, #tabelRadiologi tbody tr").length > 0
    );
    setSOAPBadge("badgeSecP", pFilled, "Opsional");
}

function syncSOAPVerifStyles() {
    const chkD = document.getElementById("chkVerifDokter");
    const lblD = document.getElementById("lblVerifDokter");
    const chkP = document.getElementById("chkVerifPerawat");
    const lblP = document.getElementById("lblVerifPerawat");
    if (lblD && chkD) lblD.classList.toggle("is-checked", chkD.checked);
    if (lblP && chkP) lblP.classList.toggle("is-checked", chkP.checked);
}

// Update badges & verif styles secara live saat user mengetik/klik di dalam popupSOAP
document.getElementById("popupSOAPBody")?.addEventListener("input", updateSOAPSectionBadges);
document.getElementById("popupSOAPBody")?.addEventListener("change", updateSOAPSectionBadges);
document.getElementById("chkVerifDokter")?.addEventListener("change", syncSOAPVerifStyles);
document.getElementById("chkVerifPerawat")?.addEventListener("change", syncSOAPVerifStyles);

// Navigasi cepat & Buka/Tutup Semua di modal Tambah Catatan SOAP
document.addEventListener("click", (e) => {
    const pill = e.target.closest(".soap-nav-pill[data-jump-sec]");
    if (pill) {
        const sec = document.getElementById(pill.dataset.jumpSec);
        if (sec) {
            sec.classList.add("active");
            sec.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        return;
    }

    if (e.target.id === "btnSoapModalExpandAll") {
        document.querySelectorAll("#popupSOAP .form-section.collapsible").forEach((s) => s.classList.add("active"));
        return;
    }

    if (e.target.id === "btnSoapModalCollapseAll") {
        document.querySelectorAll("#popupSOAP .form-section.collapsible").forEach((s) => s.classList.remove("active"));
        return;
    }
});

// Salin Subjective dari SOAP sebelumnya
document.getElementById("btnCopyPrevSOAP")?.addEventListener("click", async () => {
    const kid = typeof currentKunjunganID !== "undefined" ? currentKunjunganID : null;
    if (!kid) return;

    const btn = document.getElementById("btnCopyPrevSOAP");
    btn.disabled = true;
    btn.textContent = "Memuat...";

    try {
        const res = await fetch(`/api/soap/list/${kid}`);
        const list = await res.json();

        if (!Array.isArray(list) || list.length === 0) {
            alert("Belum ada catatan SOAP sebelumnya pada kunjungan ini.");
            return;
        }

        const prev = list[0];
        if (prev.anamnesa) {
            document.getElementById("inputAnamnesa").value = prev.anamnesa;
        }

        const applyAllergy = (radioName, inputId, val) => {
            const clean = (val || "").trim();
            const targetVal = clean ? "ya" : "tidak";
            const radio = document.querySelector(`input[name="${radioName}"][value="${targetVal}"]`);
            if (radio) {
                radio.checked = true;
                radio.dispatchEvent(new Event("change", { bubbles: true }));
            }
            const inp = document.getElementById(inputId);
            if (inp) {
                inp.value = clean;
                inp.classList.toggle("hidden", !clean);
            }
        };

        applyAllergy("alergiObat", "inputAlergiObat", prev.alergi_obat);
        applyAllergy("alergiMakanan", "inputAlergiMakanan", prev.alergi_makanan);
        updateSOAPSectionBadges();
    } catch (err) {
        console.error("Copy prev SOAP error:", err);
        alert("Gagal menyalin SOAP sebelumnya.");
    } finally {
        btn.disabled = false;
        btn.textContent = "📋 Salin dari SOAP Sebelumnya";
    }
});


let _ppaMasterCache = null;

async function loadPPADropdown(selectedId = null) {
    const select = document.getElementById("inputPPAPegawai");
    if (!select) return;

    try {
        if (!_ppaMasterCache) {
            const res = await fetch("/api/soap/master/ppa");
            _ppaMasterCache = await res.json();
        }

        select.innerHTML = '<option value="">-- Pilih PPA (Dokter / Perawat) --</option>';
        (_ppaMasterCache || []).forEach((p) => {
            const opt = document.createElement("option");
            opt.value = p.pegawai_id;
            opt.textContent = p.profesi ? `${p.nama_lengkap} (${p.profesi})` : p.nama_lengkap;
            select.appendChild(opt);
        });

        if (selectedId) {
            select.value = String(selectedId);
        }
    } catch (err) {
        console.error("Gagal load PPA dropdown:", err);
    }
}


/* =====================================================
   TAB & MODAL ASESMEN AWAL RAWAT JALAN (RM. 003B-RJ)
   ===================================================== */
let _aaContext = null;
const _aaPadState = {};

function initAASignaturePads() {
    ["aaPadPerawat", "aaPadDokter", "aaPadLokasiNyeri"].forEach((canvasId) => {
        const canvas = document.getElementById(canvasId);
        if (!canvas || canvas.dataset.aaInit) return;
        canvas.dataset.aaInit = "1";

        const ctx = canvas.getContext("2d");
        const isBodyMap = canvasId === "aaPadLokasiNyeri";
        ctx.lineWidth = isBodyMap ? 6 : 2;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.strokeStyle = isBodyMap ? "rgba(220, 38, 38, 0.55)" : "#182848";

        let drawing = false;
        _aaPadState[canvasId] = false;

        const getPos = (e) => {
            const rect = canvas.getBoundingClientRect();
            const cx = e.touches ? e.touches[0].clientX : e.clientX;
            const cy = e.touches ? e.touches[0].clientY : e.clientY;
            return {
                x: (cx - rect.left) * (canvas.width / rect.width),
                y: (cy - rect.top) * (canvas.height / rect.height),
            };
        };

        const start = (e) => {
            drawing = true;
            _aaPadState[canvasId] = true;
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
    });
}

function clearAAPad(canvasId) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
    _aaPadState[canvasId] = false;
}

function loadAAPadImage(canvasId, dataUrl) {
    clearAAPad(canvasId);
    if (!dataUrl) return;
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const img = new Image();
    img.onload = () => {
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        _aaPadState[canvasId] = true;
    };
    img.src = dataUrl;
}

function getAAPadDataUrl(canvasId) {
    if (!_aaPadState[canvasId]) return "";
    const canvas = document.getElementById(canvasId);
    return canvas ? canvas.toDataURL("image/png") : "";
}

function updateAsesmenAwalBadge(exists) {
    const badge = document.getElementById("badgeAsesmenAwal");
    if (!badge) return;
    badge.classList.remove("hidden", "tab-badge-empty", "tab-badge-ok");
    if (exists) {
        badge.textContent = "Sudah Diisi";
        badge.classList.add("tab-badge-ok");
    } else {
        badge.textContent = "Belum Diisi";
        badge.classList.add("tab-badge-empty");
    }
}

async function loadAsesmenAwalTab(kunjunganId) {
    if (!kunjunganId) return;
    const emptyEl = document.getElementById("asesmenEmptyState");
    const cardEl = document.getElementById("asesmenSummaryCard");
    const btnCetak = document.getElementById("btnCetakAsesmen");
    const btnIsi = document.getElementById("btnIsiAsesmen");

    try {
        const res = await fetch(`/api/klinik/asesmen-awal/${kunjunganId}`);
        const json = await res.json();
        if (!json.success) return;

        _aaContext = json;
        updateAsesmenAwalBadge(json.exists);

        if (!json.exists || !json.asesmen) {
            emptyEl?.classList.remove("hidden");
            cardEl?.classList.add("hidden");
            btnCetak?.classList.add("hidden");
            if (btnIsi) btnIsi.textContent = "+ Isi Asesmen Awal";
            return;
        }

        const a = json.asesmen;
        const p = json.pasien;
        emptyEl?.classList.add("hidden");
        cardEl?.classList.remove("hidden");
        btnCetak?.classList.remove("hidden");
        if (btnIsi) btnIsi.textContent = "✎ Edit Asesmen Awal";

        const setTxt = (id, val) => {
            const el = document.getElementById(id);
            if (el) el.textContent = val || "-";
        };

        setTxt("aaSumPoli", p.ruangan_nama);
        setTxt("aaSumPPA", `Perawat: ${a.perawat_nama || "-"} | Dokter: ${a.dokter_nama || p.nama_dokter || "-"}`);
        setTxt("aaSumTanggal", a.tanggal_asesmen || "-");
        setTxt("aaSumKeluhan", a.keluhan_utama);
        setTxt("aaSumAlergi", a.riwayat_alergi === "Ya" && a.detail_alergi ? `Ya (${a.detail_alergi})` : (a.riwayat_alergi || "Tidak"));
        setTxt("aaSumRPS", a.riwayat_penyakit_sekarang);
        setTxt("aaSumRPD", [a.riwayat_penyakit_dahulu, a.riwayat_penyakit_keluarga ? `Keluarga: ${a.riwayat_penyakit_keluarga}` : ""].filter(Boolean).join(" | "));
        setTxt("aaSumObat", a.riwayat_pengobatan);

        const ttvParts = [];
        if (a.kesadaran) ttvParts.push(`Kesadaran: ${a.kesadaran}`);
        if (a.gcs) ttvParts.push(`GCS: ${a.gcs}`);
        if (a.td_sistolik || a.td_diastolik) ttvParts.push(`TD: ${a.td_sistolik || "-"}/${a.td_diastolik || "-"} mmHg`);
        if (a.nadi) ttvParts.push(`Nadi: ${a.nadi} x/m`);
        if (a.rr) ttvParts.push(`RR: ${a.rr} x/m`);
        if (a.suhu) ttvParts.push(`Suhu: ${a.suhu}°C`);
        if (a.spo2) ttvParts.push(`SpO2: ${a.spo2}%`);
        if (a.bb || a.tb) ttvParts.push(`BB/TB: ${a.bb || "-"} kg / ${a.tb || "-"} cm`);
        if (a.imt) ttvParts.push(`IMT: ${a.imt}`);
        setTxt("aaSumTTV", ttvParts.join(" • "));

        const nyeriInfo = a.ada_keluhan_nyeri === "Ya"
            ? `Ya — ${a.metode_nyeri || "NRS"} (Skala ${a.skala_nyeri ?? 0}/10${a.kategori_nyeri ? ", " + a.kategori_nyeri : ""}${a.flacc_kategori ? ", FLACC: " + a.flacc_kategori : ""})`
              + (a.lokasi_nyeri ? ` | Lokasi: ${a.lokasi_nyeri}` : "")
              + (a.karakteristik_nyeri ? ` | Karakteristik: ${a.karakteristik_nyeri}` : "")
              + (a.keterangan_nyeri ? ` | Ket: ${a.keterangan_nyeri}` : "")
            : "Tidak ada keluhan nyeri (Skala 0/10)";
        setTxt("aaSumNyeri", nyeriInfo);
        setTxt("aaSumSkrining", `Jatuh: ${a.risiko_jatuh || "-"} | Fungsional: ${a.status_fungsional || "-"} | Gizi: ${a.skrining_gizi || "-"} | Psikososial: ${a.status_psikososial || "-"}`);
        setTxt("aaSumFisikMedis", a.pemeriksaan_fisik_medis);
        setTxt("aaSumDiagnosis", [a.diagnosis_kerja, a.diagnosis_banding ? `DD: ${a.diagnosis_banding}` : ""].filter(Boolean).join(" | "));
        setTxt("aaSumRencana", [a.rencana_terapi, a.rencana_penunjang ? `Penunjang: ${a.rencana_penunjang}` : ""].filter(Boolean).join(" | "));
        setTxt("aaSumEdukasi", a.edukasi_dokter);
    } catch (err) {
        console.error("loadAsesmenAwalTab error:", err);
    }
}

function calcAAIMT() {
    const bb = parseFloat(document.getElementById("aa_bb")?.value);
    const tb = parseFloat(document.getElementById("aa_tb")?.value);
    const imtEl = document.getElementById("aa_imt");
    if (!imtEl) return;
    if (bb > 0 && tb > 0) {
        const m = tb / 100;
        imtEl.value = (bb / (m * m)).toFixed(1);
    } else {
        imtEl.value = "";
    }
}

function openAsesmenAwalModal() {
    initAASignaturePads();
    if (!_aaContext) return;
    const p = _aaContext.pasien;
    const a = _aaContext.asesmen || {};

    document.getElementById("aa_kunjungan_id").value = p.kunjungan_id;
    document.getElementById("aa_pasien_id").value = p.pasien_id;
    document.getElementById("aa_no_rm").textContent = p.no_rm || "-";
    document.getElementById("aa_nama").textContent = p.nama_lengkap || "-";
    document.getElementById("aa_tgl_lahir").textContent = p.tanggal_lahir || "-";
    document.getElementById("aa_jk").textContent = p.jenis_kelamin || "-";
    document.getElementById("aa_poli_dokter").textContent = `${p.ruangan_nama || "-"} / ${p.nama_dokter || "-"}`;

    const setVal = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.value = val ?? "";
    };

    const nowLocal = new Date();
    nowLocal.setMinutes(nowLocal.getMinutes() - nowLocal.getTimezoneOffset());
    const defaultDt = nowLocal.toISOString().slice(0, 16);

    setVal("aa_tanggal_asesmen", a.tanggal_asesmen ? a.tanggal_asesmen.replace(" ", "T").slice(0, 16) : defaultDt);
    setVal("aa_perawat_nama", a.perawat_nama || "");
    setVal("aa_dokter_nama", a.dokter_nama || p.nama_dokter || "");
    setVal("aa_keluhan_utama", a.keluhan_utama);
    setVal("aa_rps", a.riwayat_penyakit_sekarang);
    setVal("aa_rpd", a.riwayat_penyakit_dahulu);
    setVal("aa_rpk", a.riwayat_penyakit_keluarga);
    setVal("aa_riwayat_alergi", a.riwayat_alergi || "Tidak");
    setVal("aa_detail_alergi", a.detail_alergi);
    setVal("aa_riwayat_pengobatan", a.riwayat_pengobatan);
    setVal("aa_kesadaran", a.kesadaran);
    setVal("aa_gcs", a.gcs);
    setVal("aa_td_sistolik", a.td_sistolik);
    setVal("aa_td_diastolik", a.td_diastolik);
    setVal("aa_nadi", a.nadi);
    setVal("aa_rr", a.rr);
    setVal("aa_suhu", a.suhu);
    setVal("aa_spo2", a.spo2);
    setVal("aa_bb", a.bb);
    setVal("aa_tb", a.tb);
    setVal("aa_imt", a.imt);
    setVal("aa_skala_nyeri", a.skala_nyeri ?? 0);
    setVal("aa_lokasi_nyeri", a.lokasi_nyeri);
    setVal("aa_karakteristik_nyeri", a.karakteristik_nyeri);
    setVal("aa_keterangan_nyeri", a.keterangan_nyeri);
    const adaNyeri = a.ada_keluhan_nyeri || ((a.skala_nyeri ?? 0) > 0 ? "Ya" : "Tidak");
    const rAda = document.querySelector(`input[name="aa_ada_nyeri"][value="${adaNyeri}"]`);
    if (rAda) rAda.checked = true;
    const metodeNyeri = a.metode_nyeri || "NRS / VAS / Wong-Baker FACES";
    const rMet = document.querySelector(`input[name="aa_metode_nyeri"][value="${metodeNyeri}"]`);
    if (rMet) rMet.checked = true;
    document.querySelectorAll('input[name="aa_kategori_nyeri"]').forEach(r => { r.checked = (r.value === (a.kategori_nyeri || "")); });
    document.querySelectorAll('input[name="aa_flacc_kategori"]').forEach(r => { r.checked = (r.value === (a.flacc_kategori || "")); });
    document.querySelectorAll('input[name="aa_nyeri_berpindah"]').forEach(r => { r.checked = (r.value === (a.nyeri_berpindah || "")); });
    document.querySelectorAll('input[name="aa_durasi_nyeri"]').forEach(r => { r.checked = (r.value === (a.durasi_nyeri || "")); });
    document.querySelectorAll('input[name="aa_frekuensi_nyeri"]').forEach(r => { r.checked = (r.value === (a.frekuensi_nyeri || "")); });
    document.querySelectorAll('input[name="aa_sering_nyeri"]').forEach(r => { r.checked = (r.value === (a.sering_nyeri || "")); });
    document.querySelectorAll('input[name="aa_lama_nyeri"]').forEach(r => { r.checked = (r.value === (a.lama_nyeri || "")); });

    const rasaSet = new Set((a.rasa_nyeri || "").split(",").map(s => s.trim()).filter(Boolean));
    document.querySelectorAll('input[name="aa_rasa_nyeri"]').forEach(c => { c.checked = rasaSet.has(c.value); });

    const faktorSet = new Set((a.faktor_nyeri || "").split(",").map(s => s.trim()).filter(Boolean));
    document.querySelectorAll('input[name="aa_faktor_nyeri"]').forEach(c => { c.checked = faktorSet.has(c.value); });

    loadAAPadImage("aaPadLokasiNyeri", a.lokasi_nyeri_img || "");
    setNyeriScore(a.skala_nyeri ?? 0, false);
    toggleAdaNyeriUI();
    setVal("aa_risiko_jatuh", a.risiko_jatuh || "Tidak Berisiko");
    setVal("aa_status_fungsional", a.status_fungsional || "Mandiri");
    setVal("aa_skrining_gizi", a.skrining_gizi || "Normal");
    setVal("aa_status_psikososial", a.status_psikososial || "Tenang");
    setVal("aa_edukasi_kebutuhan", a.edukasi_kebutuhan);
    setVal("aa_pemeriksaan_fisik_medis", a.pemeriksaan_fisik_medis);
    setVal("aa_diagnosis_kerja", a.diagnosis_kerja);
    setVal("aa_diagnosis_banding", a.diagnosis_banding);
    setVal("aa_rencana_terapi", a.rencana_terapi);
    setVal("aa_rencana_penunjang", a.rencana_penunjang);
    setVal("aa_edukasi_dokter", a.edukasi_dokter);

    loadAAPadImage("aaPadPerawat", a.ttd_perawat || "");
    loadAAPadImage("aaPadDokter", a.ttd_dokter || (!_aaContext.exists ? (p.dokter_ttd_master || "") : ""));

    document.getElementById("modalAsesmenAwal").classList.remove("hidden");
    document.body.classList.add("ic-no-scroll");
}

function closeAsesmenAwalModal() {
    document.getElementById("modalAsesmenAwal")?.classList.add("hidden");
    document.body.classList.remove("ic-no-scroll");
}

async function saveAsesmenAwal() {
    const val = (id) => document.getElementById(id)?.value ?? "";
    const payload = {
        kunjungan_id: Number(val("aa_kunjungan_id")),
        pasien_id: Number(val("aa_pasien_id")),
        tanggal_asesmen: val("aa_tanggal_asesmen"),
        perawat_nama: val("aa_perawat_nama").trim(),
        dokter_nama: val("aa_dokter_nama").trim(),
        keluhan_utama: val("aa_keluhan_utama").trim(),
        riwayat_penyakit_sekarang: val("aa_rps").trim(),
        riwayat_penyakit_dahulu: val("aa_rpd").trim(),
        riwayat_penyakit_keluarga: val("aa_rpk").trim(),
        riwayat_alergi: val("aa_riwayat_alergi"),
        detail_alergi: val("aa_detail_alergi").trim(),
        riwayat_pengobatan: val("aa_riwayat_pengobatan").trim(),
        kesadaran: val("aa_kesadaran").trim(),
        gcs: val("aa_gcs").trim(),
        td_sistolik: val("aa_td_sistolik"),
        td_diastolik: val("aa_td_diastolik"),
        nadi: val("aa_nadi"),
        rr: val("aa_rr"),
        suhu: val("aa_suhu"),
        spo2: val("aa_spo2"),
        bb: val("aa_bb"),
        tb: val("aa_tb"),
        imt: val("aa_imt"),
        skala_nyeri: val("aa_skala_nyeri"),
        ada_keluhan_nyeri: document.querySelector('input[name="aa_ada_nyeri"]:checked')?.value || "Tidak",
        metode_nyeri: document.querySelector('input[name="aa_metode_nyeri"]:checked')?.value || "NRS / VAS / Wong-Baker FACES",
        kategori_nyeri: document.querySelector('input[name="aa_kategori_nyeri"]:checked')?.value || "",
        flacc_kategori: document.querySelector('input[name="aa_flacc_kategori"]:checked')?.value || "",
        keterangan_nyeri: val("aa_keterangan_nyeri").trim(),
        lokasi_nyeri: val("aa_lokasi_nyeri").trim(),
        lokasi_nyeri_img: getAAPadDataUrl("aaPadLokasiNyeri"),
        nyeri_berpindah: document.querySelector('input[name="aa_nyeri_berpindah"]:checked')?.value || "",
        durasi_nyeri: document.querySelector('input[name="aa_durasi_nyeri"]:checked')?.value || "",
        rasa_nyeri: Array.from(document.querySelectorAll('input[name="aa_rasa_nyeri"]:checked')).map(c => c.value).join(", "),
        frekuensi_nyeri: document.querySelector('input[name="aa_frekuensi_nyeri"]:checked')?.value || "",
        sering_nyeri: document.querySelector('input[name="aa_sering_nyeri"]:checked')?.value || "",
        lama_nyeri: document.querySelector('input[name="aa_lama_nyeri"]:checked')?.value || "",
        faktor_nyeri: Array.from(document.querySelectorAll('input[name="aa_faktor_nyeri"]:checked')).map(c => c.value).join(", "),
        karakteristik_nyeri: val("aa_karakteristik_nyeri").trim(),
        risiko_jatuh: val("aa_risiko_jatuh"),
        status_fungsional: val("aa_status_fungsional"),
        skrining_gizi: val("aa_skrining_gizi"),
        status_psikososial: val("aa_status_psikososial"),
        edukasi_kebutuhan: val("aa_edukasi_kebutuhan").trim(),
        pemeriksaan_fisik_medis: val("aa_pemeriksaan_fisik_medis").trim(),
        diagnosis_kerja: val("aa_diagnosis_kerja").trim(),
        diagnosis_banding: val("aa_diagnosis_banding").trim(),
        rencana_terapi: val("aa_rencana_terapi").trim(),
        rencana_penunjang: val("aa_rencana_penunjang").trim(),
        edukasi_dokter: val("aa_edukasi_dokter").trim(),
        ttd_perawat: getAAPadDataUrl("aaPadPerawat"),
        ttd_dokter: getAAPadDataUrl("aaPadDokter"),
    };

    const btn = document.getElementById("btnSimpanAA");
    btn.disabled = true;
    btn.textContent = "Menyimpan...";

    try {
        const res = await fetch("/api/klinik/asesmen-awal/upsert", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        });
        const json = await res.json();
        if (!json.success) {
            alert(json.message || "Gagal menyimpan Asesmen Awal");
            return false;
        }
        await loadAsesmenAwalTab(payload.kunjungan_id);
        closeAsesmenAwalModal();
        if (typeof Swal !== "undefined") {
            Swal.fire({
                icon: "success",
                title: "Berhasil Disimpan",
                text: "Asesmen Awal Rawat Jalan (RM. 003B-RJ) berhasil disimpan.",
                timer: 2000,
                showConfirmButton: false,
                didOpen: () => {
                    const c = document.querySelector(".swal2-container");
                    if (c) c.style.zIndex = "99999";
                }
            });
        } else {
            alert("Asesmen Awal berhasil disimpan!");
        }
        return true;
    } catch (err) {
        console.error("saveAsesmenAwal error:", err);
        if (typeof Swal !== "undefined") {
            Swal.fire({
                icon: "error",
                title: "Gagal Menyimpan",
                text: "Terjadi kesalahan saat menyimpan Asesmen Awal.",
                didOpen: () => {
                    const c = document.querySelector(".swal2-container");
                    if (c) c.style.zIndex = "99999";
                }
            });
        } else {
            alert("Gagal menyimpan Asesmen Awal.");
        }
        return false;
    } finally {
        btn.disabled = false;
        btn.textContent = "💾 Simpan Asesmen Awal";
    }
}

document.getElementById("btnIsiAsesmen")?.addEventListener("click", openAsesmenAwalModal);
document.getElementById("btnCloseAAModal")?.addEventListener("click", closeAsesmenAwalModal);
document.getElementById("btnBatalAA")?.addEventListener("click", closeAsesmenAwalModal);
document.getElementById("modalAsesmenAwal")?.addEventListener("click", (e) => {
    if (e.target.id === "modalAsesmenAwal") closeAsesmenAwalModal();
});
document.getElementById("aa_bb")?.addEventListener("input", calcAAIMT);
document.getElementById("aa_tb")?.addEventListener("input", calcAAIMT);
document.getElementById("btnSimpanAA")?.addEventListener("click", saveAsesmenAwal);

document.getElementById("btnCetakAsesmen")?.addEventListener("click", () => {
    const kid = _aaContext?.pasien?.kunjungan_id;
    if (kid) window.open(`/klinik/print/asesmen-awal/${kid}`, "_blank");
});

document.getElementById("btnPrintAA")?.addEventListener("click", async () => {
    const kid = document.getElementById("aa_kunjungan_id")?.value;
    if (!kid) return;
    const saved = await saveAsesmenAwal();
    if (saved) window.open(`/klinik/print/asesmen-awal/${kid}`, "_blank");
});

document.getElementById("btnTarikSOAPAsesmen")?.addEventListener("click", async () => {
    const kid = document.getElementById("aa_kunjungan_id")?.value;
    if (!kid) return;
    try {
        const res = await fetch(`/api/klinik/asesmen-awal/tarik-soap/${kid}`);
        const json = await res.json();
        if (!json.success) {
            alert(json.message || "Belum ada data SOAP");
            return;
        }
        const d = json.data;
        const setIf = (id, v) => {
            const el = document.getElementById(id);
            if (el && v !== null && v !== undefined && String(v) !== "") el.value = v;
        };
        setIf("aa_keluhan_utama", d.keluhan_utama);
        setIf("aa_riwayat_alergi", d.riwayat_alergi);
        setIf("aa_detail_alergi", d.detail_alergi);
        setIf("aa_kesadaran", d.kesadaran);
        setIf("aa_gcs", d.gcs);
        setIf("aa_td_sistolik", d.td_sistolik);
        setIf("aa_td_diastolik", d.td_diastolik);
        setIf("aa_nadi", d.nadi);
        setIf("aa_rr", d.rr);
        setIf("aa_suhu", d.suhu);
        setIf("aa_spo2", d.spo2);
        setIf("aa_bb", d.bb);
        setIf("aa_tb", d.tb);
        setIf("aa_imt", d.imt);
        setIf("aa_skala_nyeri", d.skala_nyeri);
        setIf("aa_pemeriksaan_fisik_medis", d.pemeriksaan_fisik_medis);
        setIf("aa_diagnosis_kerja", d.diagnosis_kerja);
        setIf("aa_edukasi_dokter", d.edukasi_dokter);
        calcAAIMT();
    } catch (err) {
        console.error("tarikSOAPAsesmen error:", err);
    }
});

document.addEventListener("click", (e) => {
    const clr = e.target.closest("[data-clear-pad]");
    if (clr && (clr.dataset.clearPad === "aaPadPerawat" || clr.dataset.clearPad === "aaPadDokter")) {
        clearAAPad(clr.dataset.clearPad);
    }
});


/* =====================================================
   WONG-BAKER FACES / NRS / FLACC INTERACTION
   ===================================================== */
function setNyeriScore(score, autoSetYa = true) {
    const s = Math.max(0, Math.min(10, parseInt(score, 10) || 0));
    const hidden = document.getElementById("aa_skala_nyeri");
    if (hidden) hidden.value = s;

    document.querySelectorAll("#aaScaleNums .nyeri-num-btn").forEach((btn) => {
        btn.classList.toggle("active", Number(btn.dataset.score) === s);
    });

    const faceTarget = s === 0 ? 0 : s <= 2 ? 2 : s <= 4 ? 4 : s <= 6 ? 6 : s <= 8 ? 8 : 10;
    document.querySelectorAll("#aaFacesRow .nyeri-face-card").forEach((card) => {
        card.classList.toggle("active", Number(card.dataset.score) === faceTarget);
    });

    const catVal = s >= 7 ? "Nyeri Berat (7-10)" : s >= 4 ? "Nyeri Sedang (4-6)" : s >= 1 ? "Nyeri Ringan (1-3)" : "";
    document.querySelectorAll('input[name="aa_kategori_nyeri"]').forEach((r) => {
        r.checked = (r.value === catVal);
    });

    if (autoSetYa && s > 0) {
        const yaRadio = document.querySelector('input[name="aa_ada_nyeri"][value="Ya"]');
        if (yaRadio) yaRadio.checked = true;
        toggleAdaNyeriUI();
    }
}

function toggleAdaNyeriUI() {
    const val = document.querySelector('input[name="aa_ada_nyeri"]:checked')?.value || "Tidak";
    const wrap = document.getElementById("aaNyeriDetailWrap");
    if (!wrap) return;
    wrap.classList.toggle("is-disabled", val === "Tidak");
    if (val === "Tidak") {
        setNyeriScore(0, false);
    }
}

document.addEventListener("click", (e) => {
    const numBtn = e.target.closest("#aaScaleNums .nyeri-num-btn");
    if (numBtn) {
        setNyeriScore(numBtn.dataset.score, true);
        return;
    }
    const faceCard = e.target.closest("#aaFacesRow .nyeri-face-card");
    if (faceCard) {
        setNyeriScore(faceCard.dataset.score, true);
    }
});

document.querySelectorAll('input[name="aa_ada_nyeri"]').forEach((r) => {
    r.addEventListener("change", toggleAdaNyeriUI);
});

document.getElementById("btnClearBodyMap")?.addEventListener("click", () => {
    clearAAPad("aaPadLokasiNyeri");
});


// Tarik data dari Asesmen Awal (RM. 003B-RJ) ke Form Tambah/Edit SOAP
async function pullAsesmenAwalIntoSOAP(kid, { silent = false } = {}) {
    if (!kid) return;

    const btn = document.getElementById("btnTarikAsesmenKeSOAP");
    if (btn && !silent) {
        btn.disabled = true;
        btn.textContent = "Memuat...";
    }

    try {
        const res = await fetch(`/api/klinik/asesmen-awal/${kid}`);
        const json = await res.json();

        const diagHintEl = document.getElementById("soapAsesmenDiagHint");
        if (diagHintEl) {
            diagHintEl.classList.add("hidden");
            diagHintEl.textContent = "";
        }

        if (!json.success || !json.exists || !json.asesmen) {
            if (!silent) {
                if (typeof Swal !== "undefined") {
                    Swal.fire({
                        icon: "info",
                        title: "Asesmen Awal Belum Diisi",
                        text: "Belum ada data Asesmen Awal pada kunjungan ini.",
                        didOpen: () => {
                            const c = document.querySelector(".swal2-container");
                            if (c) c.style.zIndex = "99999";
                        }
                    });
                } else {
                    alert("Belum ada data Asesmen Awal pada kunjungan ini.");
                }
            }
            return;
        }

        const a = json.asesmen;
        const setVal = (id, v) => {
            const el = document.getElementById(id);
            if (el && v !== null && v !== undefined && String(v).trim() !== "") {
                el.value = v;
            }
        };

        // S — Anamnesa, Riwayat & Alergi
        setVal("inputAnamnesa", a.keluhan_utama);
        const rPenyakit = [
            a.riwayat_penyakit_sekarang ? `RPS: ${a.riwayat_penyakit_sekarang}` : "",
            a.riwayat_penyakit_dahulu ? `RPD: ${a.riwayat_penyakit_dahulu}` : "",
            a.riwayat_penyakit_keluarga ? `RPK: ${a.riwayat_penyakit_keluarga}` : ""
        ].filter(Boolean).join("; ");
        setVal("inputRiwayatPenyakit", rPenyakit);
        setVal("inputRiwayatPengobatan", a.riwayat_pengobatan);

        if (a.riwayat_alergi === "Ya" && a.detail_alergi) {
            const rYa = document.querySelector('input[name="alergiObat"][value="ya"]');
            if (rYa) {
                rYa.checked = true;
                rYa.dispatchEvent(new Event("change", { bubbles: true }));
            }
            const inpAlergi = document.getElementById("inputAlergiObat");
            if (inpAlergi) {
                inpAlergi.value = a.detail_alergi;
                inpAlergi.classList.remove("hidden");
            }
        }

        // O — Tanda Vital & Fisik
        if (a.kesadaran) {
            const selKes = document.getElementById("inputKesadaran");
            if (selKes) {
                const targetLower = a.kesadaran.toLowerCase();
                for (const opt of selKes.options) {
                    if (opt.textContent.toLowerCase().includes(targetLower)) {
                        selKes.value = opt.value;
                        break;
                    }
                }
            }
        }

        if (a.gcs) {
            const m = String(a.gcs).match(/E\s*(\d+).*V\s*(\d+).*M\s*(\d+)/i);
            if (m) {
                setVal("inputGCS_E", m[1]);
                setVal("inputGCS_V", m[2]);
                setVal("inputGCS_M", m[3]);
            }
        }

        setVal("inputTD_Sistolik", a.td_sistolik);
        setVal("inputTD_Diastolik", a.td_diastolik);
        setVal("inputNadi", a.nadi);
        setVal("inputRR", a.rr);
        setVal("inputSuhu", a.suhu !== null && a.suhu !== undefined ? String(a.suhu).replace(".", ",") : "");
        setVal("inputSaturasi", a.spo2);
        setVal("inputBB", a.bb !== null && a.bb !== undefined ? String(a.bb).replace(".", ",") : "");
        setVal("inputTB", a.tb !== null && a.tb !== undefined ? String(a.tb).replace(".", ",") : "");
        setVal("inputIMT", a.imt !== null && a.imt !== undefined ? String(a.imt).replace(".", ",") : "");
        setVal("inputSkalaNyeri", a.skala_nyeri);
        setVal("inputCatatanFisik", a.pemeriksaan_fisik_medis);

        if (typeof hitungIMT === "function") hitungIMT();

        // A — Referensi Diagnosa dari Asesmen Awal
        if (diagHintEl && (a.diagnosis_kerja || a.diagnosis_banding)) {
            const diagText = [
                a.diagnosis_kerja ? `Diagnosis Kerja (Asesmen Awal): ${a.diagnosis_kerja}` : "",
                a.diagnosis_banding ? `Diagnosis Banding: ${a.diagnosis_banding}` : ""
            ].filter(Boolean).join(" | ");
            diagHintEl.textContent = diagText;
            diagHintEl.classList.remove("hidden");
        }

        // P — Edukasi
        setVal("inputInstruksiEdukasi", a.edukasi_dokter || a.edukasi_kebutuhan);

        if (typeof updateSOAPSectionBadges === "function") updateSOAPSectionBadges();

        if (!silent && typeof Swal !== "undefined") {
            Swal.fire({
                icon: "success",
                title: "Data Asesmen Ditarik",
                text: "Data S, O, referensi A, dan Edukasi berhasil diisi dari Asesmen Awal.",
                timer: 1600,
                showConfirmButton: false,
                didOpen: () => {
                    const c = document.querySelector(".swal2-container");
                    if (c) c.style.zIndex = "99999";
                }
            });
        }
    } catch (err) {
        console.error("pullAsesmenAwalIntoSOAP error:", err);
        if (!silent) alert("Gagal menarik data Asesmen Awal.");
    } finally {
        if (btn && !silent) {
            btn.disabled = false;
            btn.textContent = "⬇ Tarik Asesmen";
        }
    }
}

document.getElementById("btnTarikAsesmenKeSOAP")?.addEventListener("click", () => {
    const kid = typeof currentKunjunganID !== "undefined" ? currentKunjunganID : null;
    pullAsesmenAwalIntoSOAP(kid, { silent: false });
});


/* =====================================================
   FORMULIR PENGANTAR RAWAT INAP (RM. 014-REV. 2)
   ===================================================== */
const _priPadState = {};

function initPRISignaturePads() {
    ["priPadAdmisi", "priPadDokter"].forEach((canvasId) => {
        const canvas = document.getElementById(canvasId);
        if (!canvas || canvas.dataset.priInit) return;
        canvas.dataset.priInit = "1";

        const ctx = canvas.getContext("2d");
        ctx.lineWidth = 2;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.strokeStyle = "#182848";

        let drawing = false;
        _priPadState[canvasId] = false;

        const getPos = (e) => {
            const rect = canvas.getBoundingClientRect();
            const cx = e.touches ? e.touches[0].clientX : e.clientX;
            const cy = e.touches ? e.touches[0].clientY : e.clientY;
            return {
                x: (cx - rect.left) * (canvas.width / rect.width),
                y: (cy - rect.top) * (canvas.height / rect.height),
            };
        };

        const start = (e) => {
            drawing = true;
            _priPadState[canvasId] = true;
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
    });
}

function clearPRIPad(canvasId) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
    _priPadState[canvasId] = false;
}

function loadPRIPadImage(canvasId, dataUrl) {
    clearPRIPad(canvasId);
    if (!dataUrl) return;
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const img = new Image();
    img.onload = () => {
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        _priPadState[canvasId] = true;
    };
    img.src = dataUrl;
}

function getPRIPadDataUrl(canvasId) {
    if (!_priPadState[canvasId]) return "";
    const canvas = document.getElementById(canvasId);
    return canvas ? canvas.toDataURL("image/png") : "";
}

async function loadPengantarRawatInap(kunjunganId) {
    initPRISignaturePads();
    try {
        const res = await fetch(`/api/klinik/pengantar-rawat-inap/${kunjunganId}`);
        const json = await res.json();
        if (!json.success) return;

        const p = json.pasien;
        const d = json.pengantar || {};

        document.getElementById("pri_kunjungan_id").value = p.kunjungan_id;
        document.getElementById("pri_pasien_id").value = p.pasien_id;

        const selRuang = document.getElementById("pri_ruang_perawatan");
        if (selRuang) {
            selRuang.innerHTML = '<option value="">-- Pilih Ruang Perawatan --</option>';
            (json.ruang_list || []).forEach((nama) => {
                const opt = document.createElement("option");
                opt.value = nama;
                opt.textContent = nama;
                selRuang.appendChild(opt);
            });
            selRuang.value = d.ruang_perawatan || "";
        }

        const jalur = d.jalur_masuk || "Rawat Jalan";
        const rJalur = document.querySelector(`input[name="pri_jalur_masuk"][value="${jalur}"]`);
        if (rJalur) rJalur.checked = true;

        document.getElementById("pri_dpjp").value = d.dpjp || p.nama_dokter || "";
        document.getElementById("pri_diagnosis").value = d.diagnosis || p.default_diagnosis || "";
        document.getElementById("pri_rencana_tindakan").value = d.rencana_tindakan || p.default_tindakan || "";
        document.getElementById("pri_kamar_perawatan").value = d.kamar_perawatan || "";
        document.getElementById("pri_pembiayaan").value = d.pembiayaan || p.pembiayaan_default || "";
        document.getElementById("pri_petugas_pemesan_kamar").value = d.petugas_pemesan_kamar || "";
        document.getElementById("pri_konfirmasi_pesan_kamar").value = d.konfirmasi_pesan_kamar || "";

        const today = new Date().toISOString().slice(0, 10);
        document.getElementById("pri_tanggal_surat").value = d.tanggal_surat || today;
        document.getElementById("pri_petugas_admisi_nama").value = d.petugas_admisi_nama || "";
        document.getElementById("pri_dokter_pengirim_nama").value = d.dokter_pengirim_nama || p.nama_dokter || "";

        loadPRIPadImage("priPadAdmisi", d.ttd_petugas_admisi || "");
        loadPRIPadImage("priPadDokter", d.ttd_dokter_pengirim || (!json.exists ? (p.dokter_ttd_master || "") : ""));
    } catch (err) {
        console.error("loadPengantarRawatInap error:", err);
    }
}

async function savePengantarRawatInap(silent = false) {
    const val = (id) => document.getElementById(id)?.value ?? "";
    const payload = {
        kunjungan_id: Number(val("pri_kunjungan_id")),
        pasien_id: Number(val("pri_pasien_id")),
        jalur_masuk: document.querySelector('input[name="pri_jalur_masuk"]:checked')?.value || "Rawat Jalan",
        diagnosis: val("pri_diagnosis").trim(),
        rencana_tindakan: val("pri_rencana_tindakan").trim(),
        dpjp: val("pri_dpjp").trim(),
        ruang_perawatan: val("pri_ruang_perawatan"),
        kamar_perawatan: val("pri_kamar_perawatan").trim(),
        pembiayaan: val("pri_pembiayaan").trim(),
        petugas_pemesan_kamar: val("pri_petugas_pemesan_kamar").trim(),
        konfirmasi_pesan_kamar: val("pri_konfirmasi_pesan_kamar").trim(),
        tanggal_surat: val("pri_tanggal_surat"),
        petugas_admisi_nama: val("pri_petugas_admisi_nama").trim(),
        ttd_petugas_admisi: getPRIPadDataUrl("priPadAdmisi"),
        dokter_pengirim_nama: val("pri_dokter_pengirim_nama").trim(),
        ttd_dokter_pengirim: getPRIPadDataUrl("priPadDokter"),
    };

    try {
        const res = await fetch("/api/klinik/pengantar-rawat-inap/upsert", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        });
        const json = await res.json();
        if (!json.success) {
            if (!silent) Swal.fire("Gagal", json.message || "Gagal menyimpan Pengantar Rawat Inap", "error");
            return false;
        }
        return true;
    } catch (err) {
        console.error("savePengantarRawatInap error:", err);
        if (!silent) Swal.fire("Gagal", "Terjadi kesalahan saat menyimpan Pengantar Rawat Inap", "error");
        return false;
    }
}

document.getElementById("btnPrintPengantarRI")?.addEventListener("click", async () => {
    const kid = document.getElementById("pri_kunjungan_id")?.value;
    if (!kid) return;
    const ok = await savePengantarRawatInap(false);
    if (ok) window.open(`/klinik/print/pengantar-rawat-inap/${kid}`, "_blank");
});

document.addEventListener("click", (e) => {
    const clr = e.target.closest("[data-clear-pad]");
    if (clr && (clr.dataset.clearPad === "priPadAdmisi" || clr.dataset.clearPad === "priPadDokter")) {
        clearPRIPad(clr.dataset.clearPad);
    }
});


/* =====================================================
   BATAL PERIKSA (ALASAN + APPROVAL MANAGER)
   ===================================================== */
let _bpManagersCache = null;

async function loadBPManagers() {
    const sel = document.getElementById("bp_approver_pegawai_id");
    if (!sel) return;
    try {
        if (!_bpManagersCache) {
            const res = await fetch("/api/klinik/batal-periksa/managers");
            const json = await res.json();
            _bpManagersCache = json.success ? (json.data || []) : [];
        }
        sel.innerHTML = '<option value="">-- Pilih Atasan (Manager) --</option>';
        _bpManagersCache.forEach((m) => {
            const opt = document.createElement("option");
            opt.value = m.pegawai_id;
            opt.textContent = `${m.nama_lengkap} (${m.nama_jabatan})`;
            sel.appendChild(opt);
        });
    } catch (err) {
        console.error("loadBPManagers error:", err);
    }
}

async function openBatalPeriksaModal(kunjunganId) {
    const modal = document.getElementById("modalBatalPeriksa");
    if (!modal) return;

    const alertEl = document.getElementById("bpBlockedAlert");
    const formWrap = document.getElementById("bpFormWrap");
    const submitBtn = document.getElementById("btnSubmitBatalPeriksa");

    document.getElementById("bp_kunjungan_id").value = kunjunganId;
    document.getElementById("bp_alasan").value = "";
    alertEl.classList.add("hidden");
    alertEl.innerHTML = "";
    formWrap.style.display = "block";
    submitBtn.disabled = false;

    await loadBPManagers();

    try {
        const res = await fetch(`/api/klinik/batal-periksa/cek/${kunjunganId}`);
        const json = await res.json();
        if (!json.success) {
            Swal.fire("Gagal", json.message || "Gagal memeriksa status kunjungan", "error");
            return;
        }

        document.getElementById("bp_no_rm").textContent = json.no_rm || "-";
        document.getElementById("bp_nama").textContent = json.nama_lengkap || "-";
        document.getElementById("bp_kunjungan").textContent = json.nomor_kunjungan || "-";

        if (!json.allowed) {
            alertEl.innerHTML = `<strong>Tidak dapat melakukan Batal Periksa:</strong><ul style="margin:6px 0 0 18px;">${json.blocked_reasons.map(r => `<li>${r}</li>`).join("")}</ul>`;
            alertEl.classList.remove("hidden");
            formWrap.style.display = "none";
            submitBtn.disabled = true;
        }

        modal.classList.remove("hidden");
        document.body.classList.add("ic-no-scroll");
    } catch (err) {
        console.error("openBatalPeriksaModal error:", err);
        Swal.fire("Error", "Gagal memuat data Batal Periksa", "error");
    }
}

function closeBatalPeriksaModal() {
    document.getElementById("modalBatalPeriksa")?.classList.add("hidden");
    document.body.classList.remove("ic-no-scroll");
}

document.addEventListener("click", (e) => {
    const btn = e.target.closest(".btn-batal-periksa");
    if (btn && btn.dataset.kunjunganid) {
        openBatalPeriksaModal(btn.dataset.kunjunganid);
    }
});

document.getElementById("btnCloseBPModal")?.addEventListener("click", closeBatalPeriksaModal);
document.getElementById("btnCancelBPModal")?.addEventListener("click", closeBatalPeriksaModal);
document.getElementById("modalBatalPeriksa")?.addEventListener("click", (e) => {
    if (e.target.id === "modalBatalPeriksa") closeBatalPeriksaModal();
});

document.getElementById("btnSubmitBatalPeriksa")?.addEventListener("click", async () => {
    const kunjungan_id = Number(document.getElementById("bp_kunjungan_id").value);
    const approver_pegawai_id = document.getElementById("bp_approver_pegawai_id").value;
    const alasan = document.getElementById("bp_alasan").value.trim();

    if (!approver_pegawai_id) {
        Swal.fire({ icon: "warning", title: "Approval Wajib", text: "Pilih atasan (Manager) terlebih dahulu.", didOpen: () => { const c = document.querySelector(".swal2-container"); if (c) c.style.zIndex = "99999"; } });
        return;
    }
    if (!alasan) {
        Swal.fire({ icon: "warning", title: "Alasan Wajib", text: "Tuliskan alasan batal periksa.", didOpen: () => { const c = document.querySelector(".swal2-container"); if (c) c.style.zIndex = "99999"; } });
        return;
    }

    const btn = document.getElementById("btnSubmitBatalPeriksa");
    btn.disabled = true;
    btn.textContent = "Memproses...";

    try {
        const res = await fetch("/api/klinik/batal-periksa/submit", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ kunjungan_id, approver_pegawai_id, alasan }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
            Swal.fire({ icon: "error", title: "Ditolak", text: json.message || "Gagal membatalkan pemeriksaan", didOpen: () => { const c = document.querySelector(".swal2-container"); if (c) c.style.zIndex = "99999"; } });
            return;
        }

        closeBatalPeriksaModal();
        if (typeof loadPasien === "function") loadPasien();
        Swal.fire({
            icon: "success",
            title: "Berhasil",
            text: "Pemeriksaan pasien telah dibatalkan.",
            timer: 1800,
            showConfirmButton: false
        });
    } catch (err) {
        console.error("submit batal periksa error:", err);
        Swal.fire("Error", "Terjadi kesalahan jaringan", "error");
    } finally {
        btn.disabled = false;
        btn.textContent = "🚫 Konfirmasi Batal Periksa";
    }
});


// ============================================================
// FILTER PENJAMIN, INFO SEP & SURAT KONTROL BPJS
// ============================================================
(function initSepAndSuratKontrol() {
    const filterPenjaminEl = document.getElementById("filterPenjamin");
    if (filterPenjaminEl) {
        filterPenjaminEl.addEventListener("change", () => {
            if (typeof loadPasien === "function") loadPasien();
        });
    }

    // Delegasi klik badge SEP & tombol mini Surat Kontrol pada tabel Daftar Pasien
    document.addEventListener("click", (e) => {
        const sepBadge = e.target.closest(".sep-mini-badge");
        if (sepBadge) {
            const kunjunganId = sepBadge.dataset.kunjunganId;
            if (kunjunganId) openSEPModal(kunjunganId);
            return;
        }
        const skBtn = e.target.closest(".sk-mini-btn");
        if (skBtn) {
            const kunjunganId = skBtn.dataset.kunjunganId;
            if (kunjunganId) openSuratKontrolModal(kunjunganId);
            return;
        }
    });

    // Tombol Surat Kontrol di tab Catatan / Resume Pemeriksaan
    const btnSuratKontrolToolbar = document.getElementById("btnSuratKontrol");
    if (btnSuratKontrolToolbar) {
        btnSuratKontrolToolbar.addEventListener("click", () => {
            if (!currentKunjunganID) {
                Swal.fire("Info", "Pilih kunjungan pasien terlebih dahulu.", "info");
                return;
            }
            openSuratKontrolModal(currentKunjunganID);
        });
    }

    // ================= MODAL SEP =================
    const modalSEP = document.getElementById("modalSEPInfo");
    const closeSEPModal = () => {
        if (modalSEP) {
            modalSEP.classList.add("hidden");
            modalSEP.style.display = "none";
        }
    };
    document.getElementById("btnCloseSEPModal")?.addEventListener("click", closeSEPModal);
    document.getElementById("btnCancelSEPModal")?.addEventListener("click", closeSEPModal);

    async function openSEPModal(kunjunganId) {
        if (!modalSEP) return;
        try {
            const res = await fetch(`/api/klinik/sep/${kunjunganId}`);
            const json = await res.json();
            if (!res.ok || !json.success) {
                Swal.fire("Error", json.message || "Gagal memuat data SEP", "error");
                return;
            }
            const p = json.pasien || {};
            const s = json.sep || {};

            document.getElementById("sep_kunjungan_id").value = p.kunjungan_id || kunjunganId;
            document.getElementById("sep_pasien_id").value = p.pasien_id || "";
            document.getElementById("sep_disp_rm").textContent = p.no_rm || "-";
            document.getElementById("sep_disp_nama").textContent = p.nama_lengkap || "-";
            document.getElementById("sep_disp_kunjungan").textContent = p.nomor_kunjungan || "-";
            document.getElementById("sep_disp_penjamin").textContent = p.penjamin || "-";

            document.getElementById("sep_no_sep").value = s.no_sep || "";
            document.getElementById("sep_tgl_sep").value = s.tgl_sep || new Date().toISOString().slice(0, 10);
            document.getElementById("sep_no_kartu").value = s.no_kartu || "";
            document.getElementById("sep_status_validasi").value = s.status_validasi || "VALID";
            document.getElementById("sep_jenis_pelayanan").value = s.jenis_pelayanan || "Rawat Jalan";
            document.getElementById("sep_poli_tujuan").value = s.poli_tujuan || p.ruangan_nama || "";
            document.getElementById("sep_diagnosa_awal").value = s.diagnosa_awal || "";

            modalSEP.classList.remove("hidden");
            modalSEP.style.display = "flex";
        } catch (err) {
            console.error("openSEPModal error:", err);
            Swal.fire("Error", "Terjadi kesalahan saat mengambil data SEP", "error");
        }
    }

    document.getElementById("btnSimpanSEP")?.addEventListener("click", async () => {
        const kunjungan_id = document.getElementById("sep_kunjungan_id").value;
        const pasien_id = document.getElementById("sep_pasien_id").value;
        const no_sep = document.getElementById("sep_no_sep").value.trim();

        if (!no_sep) {
            Swal.fire({ icon: "warning", title: "Nomor SEP Wajib", text: "Masukkan nomor SEP terlebih dahulu.", didOpen: () => { const c = document.querySelector(".swal2-container"); if (c) c.style.zIndex = "99999"; } });
            return;
        }

        const btn = document.getElementById("btnSimpanSEP");
        btn.disabled = true;
        btn.textContent = "Menyimpan...";
        try {
            const res = await fetch("/api/klinik/sep/upsert", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    kunjungan_id,
                    pasien_id,
                    no_sep,
                    tgl_sep: document.getElementById("sep_tgl_sep").value || null,
                    no_kartu: document.getElementById("sep_no_kartu").value.trim(),
                    status_validasi: document.getElementById("sep_status_validasi").value,
                    jenis_pelayanan: document.getElementById("sep_jenis_pelayanan").value,
                    poli_tujuan: document.getElementById("sep_poli_tujuan").value.trim(),
                    diagnosa_awal: document.getElementById("sep_diagnosa_awal").value.trim(),
                }),
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                Swal.fire({ icon: "error", title: "Gagal", text: json.message || "Gagal menyimpan SEP", didOpen: () => { const c = document.querySelector(".swal2-container"); if (c) c.style.zIndex = "99999"; } });
                return;
            }
            closeSEPModal();
            if (typeof loadPasien === "function") loadPasien();
            Swal.fire({ icon: "success", title: "Tersimpan", text: "Informasi SEP berhasil disimpan.", timer: 1500, showConfirmButton: false });
        } catch (err) {
            console.error("saveSEP error:", err);
            Swal.fire("Error", "Terjadi kesalahan jaringan", "error");
        } finally {
            btn.disabled = false;
            btn.textContent = "💾 Simpan SEP";
        }
    });

    // ================= MODAL SURAT KONTROL =================
    const modalSK = document.getElementById("modalSuratKontrol");
    let skPadHasDrawn = false;

    function initSKPad() {
        const canvas = document.getElementById("skPadDokter");
        if (!canvas || canvas.dataset.skInit) return;
        canvas.dataset.skInit = "1";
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
                y: (cy - rect.top) * (canvas.height / rect.height),
            };
        };
        const start = (e) => {
            drawing = true;
            skPadHasDrawn = true;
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

        const clearBtn = document.querySelector('[data-clear-pad="skPadDokter"]');
        if (clearBtn) {
            clearBtn.addEventListener("click", () => {
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                skPadHasDrawn = false;
            });
        }
    }

    function drawDataUrlToSKPad(dataUrl) {
        const canvas = document.getElementById("skPadDokter");
        if (!canvas) return;
        const ctx = canvas.getContext("2d");
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        skPadHasDrawn = false;
        if (!dataUrl) return;
        const img = new Image();
        img.onload = () => {
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            skPadHasDrawn = true;
        };
        img.src = dataUrl;
    }

    const closeSKModal = () => {
        if (modalSK) {
            modalSK.classList.add("hidden");
            modalSK.style.display = "none";
        }
    };
    document.getElementById("btnCloseSKModal")?.addEventListener("click", closeSKModal);
    document.getElementById("btnCancelSKModal")?.addEventListener("click", closeSKModal);

    async function openSuratKontrolModal(kunjunganId) {
        if (!modalSK) return;
        initSKPad();
        try {
            const res = await fetch(`/api/klinik/surat-kontrol/${kunjunganId}`);
            const json = await res.json();
            if (!res.ok || !json.success) {
                Swal.fire("Error", json.message || "Gagal memuat data Surat Kontrol", "error");
                return;
            }
            const p = json.pasien || {};
            const sk = json.surat_kontrol || {};

            document.getElementById("sk_kunjungan_id").value = p.kunjungan_id || kunjunganId;
            document.getElementById("sk_pasien_id").value = p.pasien_id || "";
            document.getElementById("sk_disp_rm").textContent = p.no_rm || "-";
            document.getElementById("sk_disp_nama").textContent = p.nama_lengkap || "-";
            document.getElementById("sk_disp_penjamin").textContent = p.penjamin || "-";
            document.getElementById("sk_disp_kunjungan").textContent = p.nomor_kunjungan || "-";

            // Isi dropdown poli & dokter tujuan
            const poliSel = document.getElementById("sk_poli_tujuan");
            poliSel.innerHTML = `<option value="">-- Pilih Poli Tujuan --</option>`;
            (json.poli_list || []).forEach((r) => {
                poliSel.innerHTML += `<option value="${r.nama}">${r.nama}</option>`;
            });

            const dokSel = document.getElementById("sk_dokter_tujuan");
            dokSel.innerHTML = `<option value="">-- Pilih Dokter Tujuan --</option>`;
            (json.dokter_list || []).forEach((d) => {
                dokSel.innerHTML += `<option value="${d.nama}">${d.nama}</option>`;
            });

            document.getElementById("sk_nomor_surat").value = sk.nomor_surat || "";
            document.getElementById("sk_tanggal_kontrol").value = sk.tanggal_kontrol || p.default_tgl_kontrol || "";
            document.getElementById("sk_no_sep").value = sk.no_sep || p.default_no_sep || "";
            document.getElementById("sk_no_kartu").value = sk.no_kartu || p.default_no_kartu || "";
            poliSel.value = sk.poli_tujuan || p.default_poli_tujuan || "";
            dokSel.value = sk.dokter_tujuan || p.default_dokter_tujuan || "";
            document.getElementById("sk_diagnosa").value = sk.diagnosa || p.default_diagnosa || "";
            document.getElementById("sk_rencana").value = sk.rencana_tindak_lanjut || p.default_keterangan || "";

            drawDataUrlToSKPad(sk.ttd_dokter || p.dokter_ttd_master || "");
            modalSK.classList.remove("hidden");
            modalSK.style.display = "flex";
        } catch (err) {
            console.error("openSuratKontrolModal error:", err);
            Swal.fire("Error", "Terjadi kesalahan saat mengambil data Surat Kontrol", "error");
        }
    }

    async function saveSuratKontrol(openPrintAfter = false) {
        const kunjungan_id = document.getElementById("sk_kunjungan_id").value;
        const pasien_id = document.getElementById("sk_pasien_id").value;
        const tanggal_kontrol = document.getElementById("sk_tanggal_kontrol").value;
        const poli_tujuan = document.getElementById("sk_poli_tujuan").value;
        const dokter_tujuan = document.getElementById("sk_dokter_tujuan").value;

        if (!tanggal_kontrol) {
            Swal.fire({ icon: "warning", title: "Tanggal Wajib", text: "Pilih tanggal rencana kontrol terlebih dahulu.", didOpen: () => { const c = document.querySelector(".swal2-container"); if (c) c.style.zIndex = "99999"; } });
            return;
        }
        if (!poli_tujuan || !dokter_tujuan) {
            Swal.fire({ icon: "warning", title: "Poli & Dokter Wajib", text: "Pilih poli tujuan dan dokter tujuan.", didOpen: () => { const c = document.querySelector(".swal2-container"); if (c) c.style.zIndex = "99999"; } });
            return;
        }

        const canvas = document.getElementById("skPadDokter");
        const ttd_dokter = skPadHasDrawn && canvas ? canvas.toDataURL("image/png") : "";

        const btn = document.getElementById("btnSimpanSK");
        btn.disabled = true;
        btn.textContent = "Menyimpan...";
        try {
            const res = await fetch("/api/klinik/surat-kontrol/upsert", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    kunjungan_id,
                    pasien_id,
                    nomor_surat: document.getElementById("sk_nomor_surat").value.trim(),
                    no_sep: document.getElementById("sk_no_sep").value.trim(),
                    no_kartu: document.getElementById("sk_no_kartu").value.trim(),
                    tanggal_kontrol,
                    poli_tujuan,
                    dokter_tujuan,
                    diagnosa: document.getElementById("sk_diagnosa").value.trim(),
                    rencana_tindak_lanjut: document.getElementById("sk_rencana").value.trim(),
                    ttd_dokter,
                }),
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                Swal.fire({ icon: "error", title: "Gagal", text: json.message || "Gagal menyimpan Surat Kontrol", didOpen: () => { const c = document.querySelector(".swal2-container"); if (c) c.style.zIndex = "99999"; } });
                return;
            }
            if (json.nomor_surat) {
                document.getElementById("sk_nomor_surat").value = json.nomor_surat;
            }
            if (typeof loadPasien === "function") loadPasien();

            if (openPrintAfter) {
                window.open(`/klinik/print/surat-kontrol/${kunjungan_id}`, "_blank");
            } else {
                closeSKModal();
                Swal.fire({ icon: "success", title: "Tersimpan", text: "Surat Kontrol berhasil disimpan.", timer: 1500, showConfirmButton: false });
            }
        } catch (err) {
            console.error("saveSuratKontrol error:", err);
            Swal.fire("Error", "Terjadi kesalahan jaringan", "error");
        } finally {
            btn.disabled = false;
            btn.textContent = "💾 Simpan Surat Kontrol";
        }
    }

    document.getElementById("btnSimpanSK")?.addEventListener("click", () => saveSuratKontrol(false));
    document.getElementById("btnPrintSKModal")?.addEventListener("click", () => saveSuratKontrol(true));
})();


// ============================================================
// QUICK TABS RUANGAN, SINKRONISASI DOKTER & PEMBEDA VISUAL
// ============================================================
function getPoliShortLabel(ruanganNama) {
    const clean = (ruanganNama || "").trim().toUpperCase();
    if (!clean) return "POLI";
    const stripped = clean.replace(/^KLINIK\s+/, "").replace(/^POLI\s+/, "");
    return stripped.slice(0, 6);
}

function syncDokterDropdownByRuangan(ruanganId) {
    if (!filterDokter) return;
    const allDokter = window._klinikDokterList || [];
    const prevVal = filterDokter.value;
    const list = ruanganId
        ? allDokter.filter(d => !d.ruangan_ids || d.ruangan_ids.map(String).includes(String(ruanganId)))
        : allDokter;

    filterDokter.innerHTML = `<option value="">Semua Dokter</option>`;
    list.forEach(d => {
        filterDokter.innerHTML += `<option value="${d.id}">${d.nama}</option>`;
    });

    if (prevVal && list.some(d => String(d.id) === String(prevVal))) {
        filterDokter.value = prevVal;
    } else {
        filterDokter.value = "";
    }
}

function renderRuanganTabs() {
    const bar = document.getElementById("ruanganTabsBar");
    if (!bar) return;
    const ruangans = window._klinikRuanganList || [];
    const counts = window._klinikRuanganCounts || { total: 0, counts: {} };
    const activeVal = filterRuangan ? String(filterRuangan.value || "") : "";

    let html = `
        <button type="button" class="ruangan-tab ${activeVal === "" ? "active" : ""}" data-ruangan-id="">
            <span>Semua Ruangan</span>
            <span class="ruangan-tab-count" id="tabCountAll">${counts.total || 0}</span>
        </button>
    `;

    ruangans.forEach(r => {
        const rid = String(r.id);
        const cnt = (counts.counts && counts.counts[rid]) || 0;
        const zeroCls = cnt === 0 ? " is-zero" : "";
        html += `
            <button type="button" class="ruangan-tab${activeVal === rid ? " active" : ""}${zeroCls}" data-ruangan-id="${rid}">
                <span>${r.nama}</span>
                <span class="ruangan-tab-count" data-tab-count="${rid}">${cnt}</span>
            </button>
        `;
    });

    bar.innerHTML = html;
    const allBtn = bar.querySelector('.ruangan-tab[data-ruangan-id=""]');
    if (allBtn) allBtn.classList.toggle("is-zero", (counts.total || 0) === 0);
}

function syncActiveRuanganTab() {
    const bar = document.getElementById("ruanganTabsBar");
    if (!bar || !filterRuangan) return;
    const activeVal = String(filterRuangan.value || "");
    bar.querySelectorAll(".ruangan-tab").forEach(btn => {
        btn.classList.toggle("active", (btn.dataset.ruanganId || "") === activeVal);
    });
}

async function refreshRuanganTabCounts() {
    try {
        const penjaminVal = document.getElementById("filterPenjamin")?.value || "";
        const params = new URLSearchParams({
            start_date: filterStart?.value || "",
            end_date: filterEnd?.value || "",
            search: filterSearch?.value || "",
            penjamin: penjaminVal,
        });
        const res = await fetch(`/api/klinik/ruangan-counts?${params}`);
        if (!res.ok) return;
        const json = await res.json();
        window._klinikRuanganCounts = json;

        const allTotal = json.total || 0;
        const allEl = document.getElementById("tabCountAll");
        if (allEl) {
            allEl.textContent = allTotal;
            allEl.closest(".ruangan-tab")?.classList.toggle("is-zero", allTotal === 0);
        }

        document.querySelectorAll("[data-tab-count]").forEach(el => {
            const rid = el.dataset.tabCount;
            const cnt = (json.counts && json.counts[rid]) || 0;
            el.textContent = cnt;
            el.closest(".ruangan-tab")?.classList.toggle("is-zero", cnt === 0);
        });
    } catch (err) {
        console.error("refreshRuanganTabCounts error:", err);
    }
}

document.addEventListener("click", (e) => {
    if (e.target.closest("#btnEmptyResetFilter")) {
        if (typeof setDefaultTanggal === "function") setDefaultTanggal();
        if (filterSearch) filterSearch.value = "";
        if (filterRuangan) filterRuangan.value = "";
        const fp = document.getElementById("filterPenjamin");
        if (fp) fp.value = "";
        syncDokterDropdownByRuangan("");
        syncActiveRuanganTab();
        loadPasien();
        return;
    }
    if (e.target.closest("#btnEmptyAllRuangan")) {
        if (filterRuangan) filterRuangan.value = "";
        syncDokterDropdownByRuangan("");
        syncActiveRuanganTab();
        loadPasien();
    }
});

document.addEventListener("DOMContentLoaded", () => {
    const tabsBar = document.getElementById("ruanganTabsBar");
    if (tabsBar) {
        tabsBar.addEventListener("click", (e) => {
            const btn = e.target.closest(".ruangan-tab");
            if (!btn || !filterRuangan) return;
            const rid = btn.dataset.ruanganId || "";
            if (String(filterRuangan.value) === rid) return;
            filterRuangan.value = rid;
            syncDokterDropdownByRuangan(rid);
            syncActiveRuanganTab();
            loadPasien();
        });
    }

    if (typeof filterRuangan !== "undefined" && filterRuangan) {
        filterRuangan.addEventListener("change", () => {
            syncDokterDropdownByRuangan(filterRuangan.value);
            syncActiveRuanganTab();
        });
    }
});


// ============================================================
// INPUT BHP & BMHP RUANGAN (GROUPED ITEM MASTER + FEFO + DEBOUNCE + KEYBOARD/BARCODE)
// ============================================================

(function initBmhpUiPreview() {
    // ==========================================
    // STATE
    // ==========================================
    let selectedItem = null;
    let currentRuanganID = null;
    let bmhpRows = [];
    let currentDropdownItems = [];
    let activeDdIndex = -1;
    let searchTimer = null;
    let searchRequestNo = 0;
    let modalRequestNo = 0;
    let modalItems = [];
    let modalPage = 1;

    const API_SEARCH_BMHP = "/api/obat/search_bmhp";

    const searchEl = document.getElementById("bmhpSearchInput");
    const ddEl = document.getElementById("bmhpSearchDropdown");
    const stokEl = document.getElementById("bmhpStokDisplay");
    const qtyEl = document.getElementById("bmhpQtyInput");
    const tagihEl = document.getElementById("bmhpStatusTagih");
    const tbodyEl = document.getElementById("bmhpTableBody");
    const totalEl = document.getElementById("bmhpTotalBiaya");
    const badgeEl = document.getElementById("bmhpRuanganBadge");

    const modalEl = document.getElementById("modalPilihBmhp");
    const modalBody = document.getElementById("bmhpModalTableBody");
    const modalCount = document.getElementById("bmhpModalCountInfo");

    if (!searchEl || !tbodyEl) return;
    const API_HARGA_BMHP = "/api/obat/hitung_harga_bmhp";

    async function fetchHargaBmhp(obatId, qty) {
        const kunjunganId = getKunjunganId();

        const params = new URLSearchParams({
            obat_id: obatId,
            kunjungan_id: kunjunganId,
            qty: qty
        });

        const response = await fetch(
            `${API_HARGA_BMHP}?${params.toString()}`
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "Gagal menghitung harga BHP/BMHP."
            );
        }

        return result;
    }

    function formatRupiah(value) {
        return Number(value || 0).toLocaleString("id-ID", {
            minimumFractionDigits: 0,
            maximumFractionDigits: 2
        });
    }

    // ==========================================
    // HELPER
    // ==========================================
    function escapeHtml(value) {
        return String(value ?? "").replace(/[&<>"']/g, char => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        })[char]);
    }

    function formatQty(value) {
        return Number(value || 0).toFixed(2);
    }

    function getKunjunganId() {
        return typeof currentKunjunganID !== "undefined"
            ? currentKunjunganID
            : null;
    }

    function getNamaItem(item) {
        let nama = item.nama || "";

        if (item.kekuatan) {
            nama += " " + item.kekuatan;
        }

        if (item.satuan_kekuatan) {
            nama += " " + item.satuan_kekuatan;
        }

        return nama;
    }

    function updateRoomBadge(ruanganId) {
        if (badgeEl) {
            badgeEl.textContent = `🏥 Ruangan ID: ${ruanganId}`;
        }
    }

    function resetSelection() {
        selectedItem = null;

        if (stokEl) stokEl.value = "";
        if (qtyEl) qtyEl.value = 1;
    }

    // ==========================================
    // API GET STOK BHP / BMHP
    // ==========================================
    async function fetchBmhp(keyword = "") {
        const kunjunganId = getKunjunganId();

        if (!kunjunganId) {
            throw new Error("Kunjungan pasien belum dipilih.");
        }

        const params = new URLSearchParams({
            kunjungan_id: kunjunganId,
            q: keyword
        });

        const response = await fetch(
            `${API_SEARCH_BMHP}?${params.toString()}`
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "Gagal mengambil stok BHP/BMHP."
            );
        }

        currentRuanganID = result.ruangan_id;
        updateRoomBadge(result.ruangan_id);
        

        return result.data || [];
    }

    // ==========================================
    // RENDER AUTOCOMPLETE
    // ==========================================
    async function renderDropdown(keyword) {
        const kw = keyword.trim();

        const requestNo = ++searchRequestNo;

        currentDropdownItems = [];
        activeDdIndex = -1;

        if (kw.length < 2) {
            ddEl.innerHTML = `
                <div class="bmhp-dd-header">
                    Ketik minimal 2 karakter untuk mencari BHP/BMHP.
                </div>
            `;
            ddEl.classList.remove("hidden");
            return;
        }

        ddEl.innerHTML = `
            <div class="bmhp-dd-item">Memuat stok ruangan...</div>
        `;

        ddEl.classList.remove("hidden");

        try {
            const items = await fetchBmhp(kw);

            // Abaikan respons pencarian lama
            if (requestNo !== searchRequestNo) return;

            currentDropdownItems = items;
            activeDdIndex = items.length ? 0 : -1;

            if (!items.length) {
                ddEl.innerHTML = `
                    <div class="bmhp-dd-header">
                        Hasil pencarian
                    </div>
                    <div class="bmhp-dd-item">
                        Barang tidak ditemukan di ruangan ini.
                    </div>
                `;
                return;
            }

            ddEl.innerHTML = `
                <div class="bmhp-dd-header">
                    Hasil Pencarian (${items.length} item)
                </div>

                ${items.map((item, index) => `
                    <div class="bmhp-dd-item ${index === 0 ? "active" : ""}"
                         data-dd-idx="${index}">
                        <div>
                            <strong>${escapeHtml(getNamaItem(item))}</strong>

                            <div style="color:#64748B;font-size:11px;">
                                ID: ${item.id}
                                • Stok: ${Number(item.stok || 0)}
                            </div>
                        </div>
                    </div>
                `).join("")}
            `;

        } catch (error) {
            if (requestNo !== searchRequestNo) return;

            console.error("GET stok BMHP:", error);

            ddEl.innerHTML = `
                <div class="bmhp-dd-item" style="color:#dc2626;">
                    ${escapeHtml(error.message)}
                </div>
            `;
        }
    }

    // ==========================================
    // PILIH BARANG
    // ==========================================
    function selectBmhp(item) {
        if (!item) return;

        selectedItem = item;

        searchEl.value = getNamaItem(item);

        if (stokEl) {
            stokEl.value = formatQty(item.stok);
        }

        if (qtyEl) {
            qtyEl.value = "1.00";
            qtyEl.step = "0.01";
            qtyEl.min = "0.01";
        }

        ddEl.classList.add("hidden");

        qtyEl?.focus();
        qtyEl?.select();
    }

    // ==========================================
    // TAMBAH KE DAFTAR PEMAKAIAN (LOKAL)
    // BELUM INSERT DATABASE
    // ==========================================
    async function addBmhpRow(item, qty, tagih) {
        if (!item) return false;

        // ==========================================
        // CEK DUPLIKAT BERDASARKAN OBAT ID
        // ==========================================
        const obatId = Number(item.id ?? item.obat_id);

        const indexDuplicate = bmhpRows.findIndex(row =>
            Number(row.id ?? row.obat_id) === obatId
        );

        
        if (indexDuplicate !== -1) {
        
            Swal.fire({
                icon: "warning",
                title: "Obat Sudah Ditambahkan",
                text: `${getNamaItem(item)} sudah ada dalam daftar pemakaian BHP/BMHP.`,
                confirmButtonText: "OK"
            }).then((result) => {
            
                if (!result.isConfirmed) return;
            
                const targetRow = tbodyEl.querySelector(
                    `tr[data-obat-id="${obatId}"]`
                );
            
                if (!targetRow) {
                    console.warn("Baris duplikat tidak ditemukan:", obatId);
                    return;
                }
            
                // Scroll ke baris obat
                targetRow.scrollIntoView({
                    behavior: "smooth",
                    block: "center"
                });
            
                // Sorot merah berkedip
                const cells = targetRow.querySelectorAll("td");
                let count = 0;
            
                const timer = setInterval(() => {
                
                    const warna = count % 2 === 0
                        ? "#FCA5A5"
                        : "#FEE2E2";
                
                    cells.forEach(td => {
                        td.style.backgroundColor = warna;
                    });
                
                    count++;
                
                    if (count >= 6) {
                        clearInterval(timer);
                    
                        cells.forEach(td => {
                            td.style.transition = "background-color 0.5s ease";
                            td.style.backgroundColor = "";
                        });
                    }
                
                }, 300);
            
            });
        
            return false;
        }


        // ==========================================
        // VALIDASI QTY
        // ==========================================
        const stok = Number(item.stok || 0);
        const jumlah = Number(qty || 0);

        if (jumlah <= 0) {
            Swal.fire("Validasi", "Qty harus lebih dari 0.", "warning");
            return false;
        }

        if (jumlah > stok) {
            Swal.fire(
                "Stok Tidak Cukup",
                `Stok tersedia hanya ${stok.toFixed(2)}.`,
                "warning"
            );
            return false;
        }

        // ==========================================
        // HITUNG HARGA FIFO
        // ==========================================
        let tarif;

        try {
            tarif = await fetchHargaBmhp(obatId, jumlah);
        } catch (error) {
            await Swal.fire(
                "Gagal Menghitung Harga",
                error.message,
                "warning"
            );
            return false;
        }

        // ==========================================
        // VALIDASI TAGIHAN
        // ==========================================
        if (tagih !== "TAGIH") {
            Swal.fire(
                "Belum Diaktifkan",
                "Saat ini integrasi difokuskan pada BHP/BMHP yang ditagihkan ke pasien.",
                "info"
            );
            return false;
        }

        // ==========================================
        // TAMBAHKAN BARANG
        // ==========================================
        bmhpRows.push({
            id: obatId,
            nama: getNamaItem(item),
            kekuatan: item.kekuatan,
            satuan: item.satuan_kekuatan,
            stok: stok,
            qty: jumlah,
            tagih: tagih,

            harga: Number(tarif.harga),
            ppn_rp: Number(tarif.ppn_rp),
            subtotal: Number(tarif.subtotal)
        });

        return true;
    }


    // ==========================================
    // RENDER TABEL
    // ==========================================

    function renderTable() {
        if (!bmhpRows.length) {
            tbodyEl.innerHTML = `
                <tr>
                    <td colspan="9" class="bmhp-empty-row">
                        Belum ada BHP/BMHP yang dipilih.
                    </td>
                </tr>
            `;

            if (totalEl) totalEl.textContent = "Belum dihitung";
            return;
        }

        tbodyEl.innerHTML = bmhpRows.map((item, index) => `
            <tr data-obat-id="${Number(item.id ?? item.obat_id)}">
                <td>${index + 1}</td>

                <td>
                    <strong>${escapeHtml(item.nama)}</strong>
                    <br>
                    <small style="color:#64748B;">
                        ID: ${item.id}
                    </small>
                </td>

                <td>${Number(item.stok || 0).toFixed(2)}</td>

                <td>
                    <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        max="${Number(item.stok || 0).toFixed(2)}"
                        value="${Number(item.qty || 0).toFixed(2)}"
                        class="bmhp-row-qty"
                        data-idx="${index}"
                        style="width:75px;height:28px;text-align:center;"
                    >
                </td>

                <td>${escapeHtml(item.satuan || "-")}</td>

                <td style="text-align:right;">
                    Rp ${formatRupiah(item.harga)}
                </td>

                <td style="text-align:right;font-weight:700;">
                    Rp ${formatRupiah(item.subtotal)}
                </td>

                <td>
                    <span class="status-badge status-antrian">
                        Ditagih
                    </span>
                </td>

                <td>
                    <button
                        type="button"
                        class="bmhp-del-row"
                        data-idx="${index}"
                        style="border:none;background:#FEE2E2;color:#B91C1C;border-radius:6px;padding:4px 8px;"
                    >
                        🗑
                    </button>
                </td>
            </tr>
        `).join("");

        // Harga belum disediakan oleh API GET stok
        const totalBiaya = bmhpRows.reduce(
            (total, item) => total + Number(item.subtotal || 0),
            0
        );

        if (totalEl) {
            totalEl.textContent = `Rp ${formatRupiah(totalBiaya)}`;
        }
    }



    // ==========================================
    // EVENT AUTOCOMPLETE
    // ==========================================
    searchEl.addEventListener("focus", () => {
        if (searchEl.value.trim().length >= 2) {
            renderDropdown(searchEl.value);
        }
    });

    searchEl.addEventListener("input", () => {
        clearTimeout(searchTimer);

        resetSelection();

        searchTimer = setTimeout(() => {
            renderDropdown(searchEl.value);
        }, 300);
    });

    searchEl.addEventListener("keydown", e => {
        if (!currentDropdownItems.length) {
            if (e.key === "Enter") e.preventDefault();
            return;
        }

        if (e.key === "ArrowDown") {
            e.preventDefault();

            activeDdIndex =
                (activeDdIndex + 1) % currentDropdownItems.length;
        }

        else if (e.key === "ArrowUp") {
            e.preventDefault();

            activeDdIndex =
                (activeDdIndex - 1 + currentDropdownItems.length)
                % currentDropdownItems.length;
        }

        else if (e.key === "Enter") {
            e.preventDefault();

            selectBmhp(currentDropdownItems[activeDdIndex]);
            return;
        }

        else if (e.key === "Escape") {
            ddEl.classList.add("hidden");
            return;
        }

        ddEl.querySelectorAll(".bmhp-dd-item[data-dd-idx]")
            .forEach((element, index) => {
                element.classList.toggle(
                    "active",
                    index === activeDdIndex
                );
            });
    });

    ddEl.addEventListener("click", e => {
        const element = e.target.closest("[data-dd-idx]");
        if (!element) return;

        selectBmhp(
            currentDropdownItems[Number(element.dataset.ddIdx)]
        );
    });

    // ==========================================
    // TOMBOL TAMBAH
    // ==========================================
    document.getElementById("btnTambahBmhp")
        ?.addEventListener("click", async () => {

            if (!selectedItem) {
                Swal.fire(
                    "Pilih BHP/BMHP",
                    "Silakan pilih barang terlebih dahulu.",
                    "warning"
                );
                return;
            }

            const valid = await validasiQtyBmhp();

            if (!valid) return;

            const qty = Number(qtyEl.value);
            const tagih = tagihEl?.value || "TAGIH";

            const berhasil = await addBmhpRow(
                selectedItem,
                qty,
                tagih
            );

            if (!berhasil) return;

            resetSelection();
            searchEl.value = "";

            renderTable();
            searchEl.focus();
        });

    // ==========================================
    // UBAH QTY
    // ==========================================
    tbodyEl.addEventListener("change", async e => {
        const input = e.target.closest(".bmhp-row-qty");
        if (!input) return;

        const index = Number(input.dataset.idx);
        const row = bmhpRows[index];

        if (!row) return;

        const qty = Number(input.value);

        if (qty <= 0 || qty > row.stok) {
            await Swal.fire(
                "Qty Tidak Valid",
                `Jumlah harus antara 0.01 sampai ${formatQty(row.stok)}.`,
                "warning"
            );

            input.value = row.qty;
            return;
        }

        try {
            input.disabled = true;

            const tarif = await fetchHargaBmhp(row.id, qty);

            row.qty = qty;
            row.harga = Number(tarif.harga);
            row.ppn_rp = Number(tarif.ppn_rp);
            row.subtotal = Number(tarif.subtotal);

            renderTable();

        } catch (error) {
            await Swal.fire(
                "Gagal Menghitung Harga",
                error.message,
                "warning"
            );

            input.value = formatQty(row.qty);

        } finally {
            input.disabled = false;
        }
    });

    // ==========================================
    // HAPUS BARIS
    // ==========================================
    tbodyEl.addEventListener("click", e => {
        const button = e.target.closest(".bmhp-del-row");
        if (!button) return;

        bmhpRows.splice(Number(button.dataset.idx), 1);
        renderTable();
    });

    // ==========================================
    // MODAL DAFTAR BAHAN MEDIS
    // SUMBER TETAP DARI API
    // ==========================================
    async function loadModalBmhp(keyword = "") {
        const requestNo = ++modalRequestNo;

        if (modalBody) {
            modalBody.innerHTML = `
                <tr>
                    <td colspan="5" style="text-align:center;padding:20px;">
                        Memuat data stok ruangan...
                    </td>
                </tr>
            `;
        }

        try {
            const items = await fetchBmhp(keyword);

            if (requestNo !== modalRequestNo) return;

            modalItems = items;
            modalPage = 1;

            renderModalBmhp();

        } catch (error) {
            if (requestNo !== modalRequestNo) return;

            if (modalBody) {
                modalBody.innerHTML = `
                    <tr>
                        <td colspan="5" style="text-align:center;color:red;">
                            ${escapeHtml(error.message)}
                        </td>
                    </tr>
                `;
            }
        }
    }

    async function validasiQtyBmhp() {
        if (!selectedItem || !qtyEl) return true;

        const stok = Number(selectedItem.stok || 0);
        const qty = Number(qtyEl.value || 0);

        if (qty <= 0) {
            await Swal.fire({
                icon: "warning",
                title: "Qty Tidak Valid",
                text: "Jumlah pemakaian harus lebih dari 0."
            });

            qtyEl.value = "1.00";
            qtyEl.focus();
            return false;
        }

        if (qty > stok) {
            await Swal.fire({
                icon: "warning",
                title: "Stok Tidak Mencukupi",
                html: `
                    Stok tersedia: <b>${formatQty(stok)}</b><br>
                    Qty yang diminta: <b>${formatQty(qty)}</b><br><br>
                    Qty akan disesuaikan dengan stok maksimal.
                `,
                confirmButtonText: "OK"
            });

            qtyEl.value = formatQty(stok);
            qtyEl.focus();
            qtyEl.select();

            return false;
        }

        return true;
    }

    function renderModalBmhp() {
        if (!modalBody) return;

        const keyword = (
            document.getElementById("bmhpColFilterNama")?.value || ""
        ).trim().toLowerCase();

        const filtered = modalItems.filter(item =>
            getNamaItem(item).toLowerCase().includes(keyword) ||
            String(item.id).includes(keyword)
        );

        const pageSize = Number(
            document.getElementById("bmhpModalPageSize")?.value || 10
        );

        const totalPages = Math.max(
            1,
            Math.ceil(filtered.length / pageSize)
        );

        modalPage = Math.min(modalPage, totalPages);

        const start = (modalPage - 1) * pageSize;
        const rows = filtered.slice(start, start + pageSize);

        if (modalCount) {
            modalCount.textContent =
                `Menampilkan ${filtered.length ? start + 1 : 0}-${Math.min(start + pageSize, filtered.length)} dari ${filtered.length} hasil.`;
        }

        modalBody.innerHTML = rows.length
            ? rows.map(item => `
                <tr>
                    <td style="text-align:center;">
                        <button
                            type="button"
                            class="bmhp-pick-check"
                            data-id="${item.id}"
                        >✔</button>
                    </td>

                    <td>
                        <strong>${escapeHtml(getNamaItem(item))}</strong>
                        <div style="font-size:11px;color:#64748B;">
                            ID: ${item.id}
                        </div>
                    </td>

                    <td>${escapeHtml(item.satuan_kekuatan || "-")}</td>
                    <td>-</td>

                    <td style="text-align:right;font-weight:700;">
                        ${Number(item.stok || 0)}
                    </td>
                </tr>
            `).join("")
            : `
                <tr>
                    <td colspan="5" style="text-align:center;padding:20px;">
                        Barang tidak ditemukan.
                    </td>
                </tr>
            `;

        const pagination = document.getElementById(
            "bmhpModalPagination"
        );

        if (pagination) {
            pagination.innerHTML = `
                <button type="button"
                    class="bmhp-pg-btn"
                    data-pg="${modalPage - 1}"
                    ${modalPage <= 1 ? "disabled" : ""}>‹</button>

                <span style="padding:5px 10px;">
                    ${modalPage} / ${totalPages}
                </span>

                <button type="button"
                    class="bmhp-pg-btn"
                    data-pg="${modalPage + 1}"
                    ${modalPage >= totalPages ? "disabled" : ""}>›</button>
            `;
        }
    }

    document.getElementById("btnOpenModalBmhp")
        ?.addEventListener("click", () => {

            if (!getKunjunganId()) {
                Swal.fire("Pilih Pasien", "Kunjungan belum dipilih.", "warning");
                return;
            }

            modalEl?.classList.remove("hidden");

            const filterNama = document.getElementById(
                "bmhpColFilterNama"
            );

            if (filterNama) filterNama.value = "";

            loadModalBmhp("");
        });

    document.getElementById("btnCloseModalBmhp")
        ?.addEventListener("click", () => {
            modalEl?.classList.add("hidden");
        });

    document.getElementById("bmhpColFilterNama")
        ?.addEventListener("input", () => {
            modalPage = 1;
            renderModalBmhp();
        });

    document.getElementById("bmhpModalPageSize")
        ?.addEventListener("change", () => {
            modalPage = 1;
            renderModalBmhp();
        });

    document.getElementById("bmhpModalPagination")
        ?.addEventListener("click", e => {
            const button = e.target.closest("[data-pg]");
            if (!button || button.disabled) return;

            modalPage = Number(button.dataset.pg);
            renderModalBmhp();
        });

    modalBody?.addEventListener("click", e => {
        const button = e.target.closest(".bmhp-pick-check");
        if (!button) return;

        const item = modalItems.find(
            x => Number(x.id) === Number(button.dataset.id)
        );

        if (!item) return;

        selectBmhp(item);
        modalEl?.classList.add("hidden");
    });

    
    // ==========================================
    // SIMPAN TRANSAKSI BHP / BMHP
    // ==========================================
    document.getElementById("btnSimpanBmhp")
        ?.addEventListener("click", async function () {

            const btn = this;
            const originalHtml = btn.innerHTML;

            // ==================================
            // VALIDASI KUNJUNGAN
            // ==================================
            const kunjunganId = getKunjunganId();

            if (!kunjunganId) {
                Swal.fire(
                    "Peringatan",
                    "Pilih pasien terlebih dahulu.",
                    "warning"
                );
                return;
            }

            // ==================================
            // VALIDASI DETAIL
            // ==================================
            if (!bmhpRows.length) {
                Swal.fire(
                    "Peringatan",
                    "Belum ada BHP/BMHP yang ditambahkan.",
                    "warning"
                );
                return;
            }

            for (const row of bmhpRows) {
                if (!row.id || Number(row.qty) <= 0) {
                    Swal.fire(
                        "Validasi",
                        "Pastikan obat dan jumlah pemakaian sudah benar.",
                        "warning"
                    );
                    return;
                }
            }

            // ==================================
            // KONFIRMASI
            // ==================================
            const konfirmasi = await Swal.fire({
                title: "Simpan Pemakaian BHP/BMHP?",
                text: `Jumlah item: ${bmhpRows.length}`,
                icon: "question",
                showCancelButton: true,
                confirmButtonText: "Ya, Simpan",
                cancelButtonText: "Batal"
            });

            if (!konfirmasi.isConfirmed) return;

            // ==================================
            // PAYLOAD
            // TANPA FIELD STATUS
            // ==================================
            const payload = {
                header: {
                    kunjungan_id: kunjunganId,
                    keterangan: "Pemakaian BHP/BMHP"
                },

                items: bmhpRows.map(row => ({
                    obat_id: Number(row.id),
                    qty: Number(row.qty)
                }))
            };

            try {

                // ==================================
                // LOADING
                // ==================================
                btn.disabled = true;
                btn.innerHTML = "Menyimpan...";

                // ==================================
                // REQUEST API
                // ==================================
                const response = await fetch(
                    "/api/obat/penjualan_bhp/simpan",
                    {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json"
                        },
                        body: JSON.stringify(payload)
                    }
                );

                const result = await response.json();

                if (!response.ok || !result.success) {
                    throw new Error(
                        result.message || "Gagal menyimpan BHP/BMHP."
                    );
                }

                // ==================================
                // BERHASIL
                // ==================================
                await Swal.fire({
                    icon: "success",
                    title: "Transaksi Berhasil",
                    html: `
                        Nomor Transaksi:<br>
                        <strong>${escapeHtml(result.no_penjualan)}</strong>
                        <br><br>
                        Total: <strong>Rp ${formatRupiah(result.grand_total)}</strong>
                    `,
                    confirmButtonText: "OK"
                });

                // ==================================
                // RESET DATA INPUT
                // ==================================
                bmhpRows = [];
                selectedItem = null;

                searchEl.value = "";

                resetSelection();
                renderTable();

                // ==================================
                // REFRESH RIWAYAT BHP / BMHP
                // BERDASARKAN KUNJUNGAN AKTIF
                // ==================================
                await loadRiwayatBMHP();

            } catch (error) {

                console.error("ERROR SIMPAN BHP/BMHP:", error);

                Swal.fire(
                    "Gagal Menyimpan",
                    error.message,
                    "error"
                );

            } finally {

                btn.disabled = false;
                btn.innerHTML = originalHtml;

            }
        });


    // ==========================================
    // RESET KETIKA KUNJUNGAN BERGANTI
    // ==========================================
    document.addEventListener("click", e => {
        if (
            e.target.closest(".btn-periksa") ||
            e.target.closest('[data-tab="tabTindakan"]')
        ) {
            setTimeout(() => {
                resetSelection();
                selectedItem = null;
                currentDropdownItems = [];
                searchEl.value = "";
                ddEl.classList.add("hidden");
                renderTable();
            }, 100);
        }

        if (!e.target.closest(".bmhp-search-wrap")) {
            ddEl.classList.add("hidden");
        }
    });


    function highlightBmhpDuplicate(obatId) {
    
        const rows = tbodyEl.querySelectorAll("tr");
    
        const targetRow = [...rows].find(row => {
            const id = row.dataset.obatId ||
                row.querySelector("small")?.textContent.match(/ID:\s*(\d+)/)?.[1];
        
            return Number(id) === Number(obatId);
        });
    
        if (!targetRow) {
            console.warn("Baris obat tidak ditemukan:", obatId);
            return;
        }
    
        // Scroll ke baris obat
        targetRow.scrollIntoView({
            behavior: "smooth",
            block: "center"
        });
    
        const cells = targetRow.querySelectorAll("td");
    
        // Bersihkan efek sebelumnya
        cells.forEach(td => {
            td.style.transition = "none";
            td.style.backgroundColor = "";
        });
    
        // Paksa browser melakukan repaint
        void targetRow.offsetWidth;
    
        // Efek merah berkedip
        let count = 0;
    
        const flash = setInterval(() => {
            const color = count % 2 === 0 ? "#FCA5A5" : "#FEE2E2";
        
            cells.forEach(td => {
                td.style.transition = "background-color 0.2s ease";
                td.style.backgroundColor = color;
            });
        
            count++;
        
            if (count >= 6) {
                clearInterval(flash);
            
                cells.forEach(td => {
                    td.style.transition = "background-color 0.5s ease";
                    td.style.backgroundColor = "";
                });
            }
        
        }, 300);
    }


    renderTable();
    qtyEl?.addEventListener("change", validasiQtyBmhp);
    qtyEl?.addEventListener("blur", validasiQtyBmhp);


    const API_RIWAYAT_BMHP = "/api/klinik/bmhp/riwayat";

    let riwayatBmhpRows = [];
    

    async function loadRiwayatBMHP() {
        const kunjunganId = getKunjunganId();
        
        if (!kunjunganId) {
            riwayatBmhpRows = [];
            renderRiwayatBMHP();
            return;
        }
    
        const tbodyRiwayat = document.getElementById("bmhpRiwayatBody");
    
        if (tbodyRiwayat) {
            tbodyRiwayat.innerHTML = `
                <tr>
                    <td colspan="9" style="text-align:center;padding:15px;">
                        Memuat riwayat BHP/BMHP...
                    </td>
                </tr>
            `;
        }
    
        try {
            // Ambil ID ruangan dari API stok berdasarkan kunjungan
            if (!currentRuanganID) {
                await fetchBmhp("");
            }
        
            if (!currentRuanganID) {
                throw new Error("Ruangan pasien belum diketahui.");
            }
        
            const params = new URLSearchParams({
                kunjungan_id: kunjunganId,
                ruangan_id: currentRuanganID
            });
        
            const response = await fetch(
                `${API_RIWAYAT_BMHP}?${params.toString()}`
            );
        
            const result = await response.json();
        
            if (!response.ok || !result.success) {
                throw new Error(
                    result.message || "Gagal mengambil riwayat BHP/BMHP."
                );
            }
        
            if (Number(getKunjunganId()) !== Number(kunjunganId)) {
                return;
            }
        
            riwayatBmhpRows = result.data || [];
        
            renderRiwayatBMHP();
        
        } catch (error) {
            console.error("GET RIWAYAT BMHP:", error);
        
            if (tbodyRiwayat) {
                tbodyRiwayat.innerHTML = `
                    <tr>
                        <td colspan="9"
                            style="text-align:center;color:#dc2626;padding:15px;">
                            ${escapeHtml(error.message)}
                        </td>
                    </tr>
                `;
            }
        }
    }

    // Agar fungsi bisa diakses dari luar IIFE
    window.loadRiwayatBMHP = loadRiwayatBMHP;

    function renderRiwayatBMHP() {
        const tbody = document.getElementById("bmhpRiwayatBody");

        if (!tbody) return;

        if (!riwayatBmhpRows.length) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="9" style="text-align:center;padding:15px;">
                        Belum ada riwayat pemberian BHP/BMHP pada kunjungan ini.
                    </td>
                </tr>
            `;
            return;
        }

        tbody.innerHTML = riwayatBmhpRows.map((item, index) => `
            <tr>
                <td>${index + 1}</td>
            
                <td>
                    <strong>${escapeHtml(item.nama_ruangan || "-")}</strong>
                </td>
            
                <td>
                    <strong>${escapeHtml(item.nama_obat)}</strong>
                    <br>
                    <small>${escapeHtml(item.kode_obat || "-")}</small>
                </td>
            
                <td>${Number(item.qty || 0)}</td>
            
                <td style="text-align:right;">
                    Rp ${formatRupiah(item.harga_jual)}
                </td>
            
                <td style="text-align:right;">
                    Rp ${formatRupiah(item.ppn_rp)}
                </td>
            
                <td style="text-align:right;font-weight:700;">
                    Rp ${formatRupiah(item.subtotal)}
                </td>
            
                <td>${escapeHtml(item.no_penjualan || "-")}</td>
            
                <td style="text-align:center;">
                    ${CAN_DELETE ? `
                        <img
                            src="/static/icons/hapus.png"
                            alt="Hapus"
                            title="Hapus transaksi BHP/BMHP"
                            onclick="hapusPenjualanBMHP(${Number(item.obat_penjualan_bhp_id)})"
                            style="width:22px;height:22px;cursor:pointer;"
                        >
                    ` : "-"}
                </td>
            </tr>
        `).join("");
    }
    // ==========================================
    // HAPUS TRANSAKSI BHP / BMHP
    // CEK STATUS PEMBAYARAN SAAT IKON DIKLIK
    // ==========================================
    
    async function hapusPenjualanBMHP(obatPenjualanBhpId) {
    
        try {
        
            // ==========================================
            // AMBIL ULANG DATA TERBARU DARI DATABASE
            // ==========================================
            const kunjunganId = getKunjunganId();
        
            if (!kunjunganId) {
                throw new Error("Kunjungan pasien belum dipilih.");
            }
        
            // Pastikan ID ruangan tersedia
            if (!currentRuanganID) {
                await fetchBmhp("");
            }
        
            if (!currentRuanganID) {
                throw new Error("Ruangan pasien belum diketahui.");
            }
        
            // Kirim kunjungan_id dan ruangan_id
            const params = new URLSearchParams({
                kunjungan_id: kunjunganId,
                ruangan_id: currentRuanganID
            });
        
            const responseCek = await fetch(
                `${API_RIWAYAT_BMHP}?${params.toString()}`
            );
        
            const resultCek = await responseCek.json();
        
            if (!responseCek.ok || !resultCek.success) {
                throw new Error(
                    resultCek.message || "Gagal memeriksa status pembayaran."
                );
            }
        
            // Cari transaksi berdasarkan ID dari data terbaru
            const itemTerbaru = (resultCek.data || []).find(
                row => Number(row.obat_penjualan_bhp_id) ===
                       Number(obatPenjualanBhpId)
            );
        
            if (!itemTerbaru) {
                await Swal.fire(
                    "Data Tidak Ditemukan",
                    "Transaksi BHP/BMHP sudah tidak ditemukan.",
                    "warning"
                );
            
                await loadRiwayatBMHP();
                return;
            }
        
            // ==========================================
            // CEK PEMBAYARAN TERBARU
            // ==========================================
            if (
                itemTerbaru.pembayaran_kunjungan_id !== null &&
                itemTerbaru.pembayaran_kunjungan_id !== undefined
            ) {
            
                await Swal.fire(
                    "Tidak Bisa Dihapus",
                    "Data BHP tidak bisa dihapus karena sudah dibayar kasir.",
                    "warning"
                );
            
                // Perbarui tampilan riwayat
                await loadRiwayatBMHP();
                return;
            }
        
            // ==========================================
            // KONFIRMASI HAPUS
            // ==========================================
            const konfirmasi = await Swal.fire({
                title: "Hapus Transaksi?",
                text: "Data obat akan dihapus?",
                icon: "warning",
                showCancelButton: true,
                confirmButtonText: "Ya, Hapus",
                cancelButtonText: "Tidak",
                confirmButtonColor: "#dc2626"
            });
        
            if (!konfirmasi.isConfirmed) return;
        
            // ==========================================
            // REQUEST DELETE API
            // ==========================================
            const response = await fetch(
                `/api/obat/penjualan_bhp/hapus/${obatPenjualanBhpId}`,
                {
                    method: "DELETE"
                }
            );
        
            const result = await response.json();
        
            if (!response.ok || !result.success) {
                throw new Error(
                    result.message || "Gagal menghapus transaksi BHP/BMHP."
                );
            }
        
            // ==========================================
            // NOTIFIKASI BERHASIL
            // ==========================================
            await Swal.fire(
                "Berhasil",
                result.message || "Transaksi BHP/BMHP berhasil dihapus.",
                "success"
            );
        
            // ==========================================
            // REFRESH RIWAYAT
            // ==========================================
            await loadRiwayatBMHP();
        
        } catch (error) {
        
            console.error("ERROR HAPUS BMHP:", error);
        
            await Swal.fire(
                "Gagal Menghapus",
                error.message,
                "error"
            );
        }
    }

    window.hapusPenjualanBMHP = hapusPenjualanBMHP;
})();



// ============================================================
// MODAL TABEL DAFTAR TINDAKAN (FILTER + PAGINATION + PICK ✔)
// ============================================================
(function initTindakanModalPicker() {
    const modal = document.getElementById("modalPilihTindakan");
    if (!modal) return;

    let allTindakan = [];
    let activeRow = null;
    let page = 1;

    function renderModal() {
        const tbody = document.getElementById("tindakanModalTableBody");
        const countInfo = document.getElementById("tindakanModalCountInfo");
        const pagEl = document.getElementById("tindakanModalPagination");
        if (!tbody) return;

        const kw = (document.getElementById("tindakanColFilterNama")?.value || "").trim().toLowerCase();
        const pageSize = Number(document.getElementById("tindakanModalPageSize")?.value || 10);

        const filtered = allTindakan.filter(t => !kw || (t.nama || "").toLowerCase().includes(kw));
        const total = filtered.length;
        const totalPages = Math.max(1, Math.ceil(total / pageSize));
        if (page > totalPages) page = totalPages;
        const startIdx = (page - 1) * pageSize;
        const slice = filtered.slice(startIdx, startIdx + pageSize);

        if (countInfo) {
            countInfo.textContent = total
                ? `Menampilkan ${startIdx + 1}-${Math.min(startIdx + pageSize, total)} dari ${total} hasil.`
                : `Menampilkan 0 hasil.`;
        }

        tbody.innerHTML = slice.length
            ? slice.map(item => `
                <tr>
                    <td style="text-align:center;">
                        <button type="button" class="bmhp-pick-check tindakan-pick-btn" data-id="${item.id}" data-nama="${(item.nama || "").replace(/"/g, "&quot;")}" data-tarif="${item.tarif || 0}" title="Pilih ${item.nama}">✔</button>
                    </td>
                    <td><strong>${item.nama}</strong></td>
                    <td style="text-align:right; font-weight:700;">Rp ${Number(item.tarif || 0).toLocaleString("id-ID")}</td>
                </tr>
            `).join("")
            : `<tr><td colspan="3" style="text-align:center; padding:20px; color:#64748B;">Tindakan tidak ditemukan.</td></tr>`;

        if (pagEl) {
            let pgHtml = `<button type="button" class="bmhp-pg-btn" data-pg="${page - 1}" ${page <= 1 ? "disabled" : ""}>‹</button>`;
            for (let p = 1; p <= totalPages; p++) {
                pgHtml += `<button type="button" class="bmhp-pg-btn ${p === page ? "active" : ""}" data-pg="${p}">${p}</button>`;
            }
            pgHtml += `<button type="button" class="bmhp-pg-btn" data-pg="${page + 1}" ${page >= totalPages ? "disabled" : ""}>›</button>`;
            pagEl.innerHTML = pgHtml;
        }
    }

    document.addEventListener("click", async (e) => {
        const btn = e.target.closest(".btn-open-tindakan-modal");
        if (!btn) return;
        if (!currentKunjunganID) {
            Swal.fire("Info", "Pilih kunjungan pasien terlebih dahulu.", "info");
            return;
        }
        activeRow = btn.closest("tr");
        const inputEl = activeRow?.querySelector(".input-tindakan");
        if (document.getElementById("tindakanColFilterNama")) {
            document.getElementById("tindakanColFilterNama").value = inputEl?.value || "";
        }
        page = 1;
        modal.classList.remove("hidden");

        const tbody = document.getElementById("tindakanModalTableBody");
        if (tbody) tbody.innerHTML = `<tr><td colspan="3" style="text-align:center; padding:18px; color:#64748B;">Memuat daftar tindakan...</td></tr>`;

        try {
            const res = await fetch(`/api/klinik/tarif?kunjungan_id=${currentKunjunganID}&q=`);
            allTindakan = await res.json();
            renderModal();
            document.getElementById("tindakanColFilterNama")?.focus();
        } catch (err) {
            console.error("load tindakan modal error:", err);
            if (tbody) tbody.innerHTML = `<tr><td colspan="3" style="text-align:center; color:#dc2626; padding:18px;">Gagal memuat daftar tindakan.</td></tr>`;
        }
    });

    document.getElementById("btnCloseModalTindakan")?.addEventListener("click", () => {
        modal.classList.add("hidden");
    });

    document.getElementById("tindakanColFilterNama")?.addEventListener("input", () => { page = 1; renderModal(); });
    document.getElementById("tindakanModalPageSize")?.addEventListener("change", () => { page = 1; renderModal(); });

    document.getElementById("tindakanModalPagination")?.addEventListener("click", (e) => {
        const btn = e.target.closest(".bmhp-pg-btn[data-pg]");
        if (!btn || btn.disabled) return;
        page = Number(btn.dataset.pg);
        renderModal();
    });

    document.getElementById("tindakanModalTableBody")?.addEventListener("click", (e) => {
        const pick = e.target.closest(".tindakan-pick-btn");
        if (!pick || !activeRow) return;

        const id = pick.dataset.id;
        const nama = pick.dataset.nama;
        const tariff = Number(pick.dataset.tarif || 0);

        const input = activeRow.querySelector(".input-tindakan");
        const qtyInput = activeRow.querySelector(".qty-input") || activeRow.querySelector(".input-qty");
        const dropdown = activeRow.querySelector(".autocomplete-dropdown");
        const qty = Number(qtyInput?.value || 1);

        if (input) {
            input.value = nama;
            input.dataset.tarif = tariff;
            input.dataset.tindakanId = id;
        }
        if (dropdown) dropdown.style.display = "none";

        activeRow.children[5].innerText = `Rp ${tariff.toLocaleString()}`;
        activeRow.children[6].innerText = `Rp ${(tariff * qty).toLocaleString()}`;
        if (typeof calculateTotalBiaya === "function") calculateTotalBiaya();

        modal.classList.add("hidden");
        qtyInput?.focus();
        qtyInput?.select();

        if (typeof insertTindakan === "function") {
            insertTindakan({
                kunjungan_id: currentKunjunganID,
                tindakan_id: id,
                tarif: tariff,
                qty: 1,
                row: activeRow,
            });
        }
    });
})();


// ============================================================
// INTEGRASI PAKET PEMERIKSAAN KE TRANSAKSI KLINIK
// ============================================================
(function initKlinikPaketApply() {
    const selPaket = document.getElementById("selectPaketKunjungan");
    const btnApply = document.getElementById("btnApplyPaketKunjungan");
    if (!selPaket || !btnApply) return;

    async function loadKlinikPakets() {
        if (!currentKunjunganID) return;
        try {
            const res = await fetch(`/api/klinik/paket/list?kunjungan_id=${currentKunjunganID}`);
            const json = await res.json();
            if (!json.success) return;
            const list = json.data || [];
            selPaket.innerHTML = `<option value="">-- Pilih Paket Pemeriksaan (${list.length}) --</option>` +
                list.map(p => `<option value="${p.paket_id}">${p.nama_paket} (Rp ${Number(p.harga_paket || 0).toLocaleString("id-ID")})</option>`).join("");
        } catch (err) {
            console.error("loadKlinikPakets error:", err);
        }
    }

    document.addEventListener("click", (e) => {
        if (e.target.closest('[data-tab="tabTindakan"]') || e.target.closest(".btn-periksa")) {
            setTimeout(loadKlinikPakets, 80);
        }
    });

    btnApply.addEventListener("click", async () => {
        const paket_id = selPaket.value;
        if (!currentKunjunganID) {
            Swal.fire("Info", "Pilih kunjungan pasien terlebih dahulu.", "info");
            return;
        }
        if (!paket_id) {
            Swal.fire("Pilih Paket", "Pilih Paket Pemeriksaan terlebih dahulu.", "warning");
            return;
        }

        btnApply.disabled = true;
        btnApply.textContent = "Menerapkan...";
        try {
            const res = await fetch("/api/klinik/paket/apply", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ kunjungan_id: currentKunjunganID, paket_id }),
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                Swal.fire("Gagal", json.message || "Gagal menerapkan paket", "error");
                return;
            }

            if (typeof loadTindakan === "function") loadTindakan(currentKunjunganID);

            const bmhpCount = (json.bmhp_items || []).length;
            const obatCount = (json.obat_items || []).length;
            const obatNote = obatCount ? ` & ${obatCount} obat siap di-resepkan` : "";

            Swal.fire({
                icon: "success",
                title: "Paket Diterapkan",
                text: `${json.inserted_tindakan} tindakan masuk ke Daftar Tindakan, ${bmhpCount} BMHP siap disesuaikan di panel BMHP${obatNote}.`,
                timer: 2200,
                showConfirmButton: false,
            });
        } catch (err) {
            console.error("applyPaket error:", err);
            Swal.fire("Error", "Terjadi kesalahan jaringan", "error");
        } finally {
            btnApply.disabled = false;
            btnApply.textContent = "📦 Terapkan Paket";
        }
    });
})();
