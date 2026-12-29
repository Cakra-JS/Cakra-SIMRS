

console.log("deleteSOAP loaded:", typeof deleteSOAP);

// ================= STORAGE =================
let sortNoAntrian = "asc";
let diagnosa10List = [];
let diagnosa9List = [];
let resepList = [];
let currentKunjunganID = null;
let currentKunjunganInapID = null; // 🔥 penting utk SOAP
let editingSoapId = null;
let SOAP_TEMPLATE = "";
let currentPasienMeta = null; // 🔥 WAJIB UNTUK RIWAYAT & TINDAKAN
let orderLabList = [];
let orderPaList = [];
let initialDiagnosa10 = "[]";
let initialDiagnosa9 = "[]";
let resepLocked = false;
let labLocked = false;
let selectedKunjunganId = null;
let radLocked = false;

function escRwy(str) {
    return String(str ?? "").replace(/[&<>"']/g, ch => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[ch]);
}

function setPeriodeDefault() {
    const hariIni = new Date();

    const tanggalAwal = new Date(hariIni);
    tanggalAwal.setMonth(tanggalAwal.getMonth() - 3);

    const formatTanggal = (tanggal) => {
        const tahun = tanggal.getFullYear();
        const bulan = String(tanggal.getMonth() + 1).padStart(2, "0");
        const hari = String(tanggal.getDate()).padStart(2, "0");

        return `${tahun}-${bulan}-${hari}`;
    };

    filterStart.value = formatTanggal(tanggalAwal);
    filterEnd.value = formatTanggal(hariIni);
}


function formatTanggalJamIndo(dateStr) {
    if (!dateStr) return null;

    const bulan = [
        "Januari", "Februari", "Maret", "April",
        "Mei", "Juni", "Juli", "Agustus",
        "September", "Oktober", "November", "Desember"
    ];

    const value = String(dateStr).trim();
    const [tanggal, jam] = value.split(/[T ]/);

    const [tahun, bulanKe, hari] = tanggal.split("-").map(Number);

    if (!tahun || !bulanKe || !hari) return dateStr;

    const hasilTanggal = `${hari} ${bulan[bulanKe - 1]} ${tahun}`;
    const hasilJam = jam ? jam.substring(0, 5) : "";

    return hasilJam
        ? `${hasilTanggal} ${hasilJam}`
        : hasilTanggal;
}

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
    setPeriodeDefault();
    loadFilters();
    loadPasien();
    initSOAPPopup();
    initCollapsibleSOAP();
    initModalMutasi();
    initDropdownMutasi();


    document.getElementById("filterSearch").addEventListener("keyup", () => {
        clearTimeout(window.typingTimer);
        window.typingTimer = setTimeout(loadPasien, 300);
    });

    ["filterStart", "filterEnd", "filterRuangan", "filterDokter", "filterPenjamin"].forEach(id => {
        document.getElementById(id)?.addEventListener("change", loadPasien);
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
    currentKunjunganInapID = d.kunjunganinapid;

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
    const umurEl = document.getElementById("panelPasienUmur");
    if (umurEl) umurEl.innerText = d.umur || "-";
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
    if (typeof window.loadAsesmenAwalTab === "function") {
        window.loadAsesmenAwalTab(currentKunjunganID);
    }
    if (typeof window.loadResumeMedisTab === "function") {
        window.loadResumeMedisTab(currentKunjunganID, d.pasienid);
    }
    document.getElementById("ewsObservasiBlock")?.classList.add("hidden");
    document.getElementById("btnToggleEwsSubtab")?.classList.remove("soap-action-primary");
    document.getElementById("btnToggleEwsSubtab")?.classList.add("soap-action-outline");
    if (typeof window.loadEwsObservasi === "function") {
        window.loadEwsObservasi(currentKunjunganID);
    }
    if (typeof window.refreshKendaliBiayaInap === "function") {
        window.refreshKendaliBiayaInap(currentKunjunganID);
    }
    document.getElementById("pemberianObatBlock")?.classList.add("hidden");
    document.getElementById("cpptSoapPane")?.classList.remove("hidden");
    document.getElementById("btnTogglePemberianObatSubtab")?.classList.remove("soap-action-primary");
    document.getElementById("btnTogglePemberianObatSubtab")?.classList.add("soap-action-outline");
    if (typeof window.loadPemberianObat === "function") {
        window.loadPemberianObat(currentKunjunganID);
    }
    if (window.RIOrders && typeof window.RIOrders.loadOrders === "function") {
        window.RIOrders.loadOrders(currentKunjunganID);
    }
    if (window.RIDiagnosa && typeof window.RIDiagnosa.loadDiagnosa === "function") {
        window.RIDiagnosa.loadDiagnosa(currentKunjunganID);
    }
}
// ================= FILTER =================


async function loadFilters() {
    try {
        const res = await fetch("/api/rawat_inap/filter");
        const data = await res.json();

        filterRuangan.innerHTML = `<option value="">Semua Ruangan</option>`;
        filterDokter.innerHTML = `<option value="">Semua Dokter</option>`;
        const filterPenjaminEl = document.getElementById("filterPenjamin");
        if (filterPenjaminEl) filterPenjaminEl.innerHTML = `<option value="">Semua Penjamin</option>`;

        (data.ruangan || []).forEach(r => filterRuangan.innerHTML += `<option value="${r.id}">${r.nama}</option>`);
        (data.dokter || []).forEach(d => filterDokter.innerHTML += `<option value="${d.id}">${d.nama}</option>`);
        if (filterPenjaminEl) {
            (data.penjamin || []).forEach(p => filterPenjaminEl.innerHTML += `<option value="${p.id}">${p.nama}</option>`);
        }

    } catch (err) { console.error(err); }
}


// ================= LOAD PASIEN =================

async function loadPasien() {
    const filterPenjaminEl = document.getElementById("filterPenjamin");
    const url = `/api/rawat_inap/pasien?search=${encodeURIComponent(filterSearch.value)}`
        + `&ruangan=${encodeURIComponent(filterRuangan.value)}`
        + `&dokter=${encodeURIComponent(filterDokter.value)}`
        + `&penjamin=${encodeURIComponent(filterPenjaminEl?.value || "")}`
        + `&start_date=${encodeURIComponent(filterStart.value)}`
        + `&end_date=${encodeURIComponent(filterEnd.value)}`
        + `&sort_antrian=${encodeURIComponent(sortNoAntrian)}`;

    try {
        const res = await fetch(url);
        const data = await res.json();
        const tbody = pasienKlinikTableBody;

        tbody.innerHTML = data.length
            ? ""
            : `<tr><td colspan="16" style="text-align:center;">Tidak ada pasien ditemukan</td></tr>`;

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

            // ================= TOMBOL PERIKSA =================
            const btnPeriksa = (isLunas || isSudahPulang || isMenungguAdmisi)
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
                        data-umur="${row.umur || "-"}"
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
                        data-kunjunganinapid="${row.kunjungan_inap_id}"
                        data-instalasiid="${row.instalasi_id}">
                        🩺
                    </button>
                  `;

            // ================= TOMBOL MUTASI =================
            const btnMutasi = isSedangDirawatInap
                ? `
                    <button type="button"
                        class="btn-mutasi-inap"
                        title="Pindah Ruangan / Rawat Inap"

                        data-pasienid="${row.pasien_id ?? ''}"
                        data-rm="${row.no_rm ?? ''}"
                        data-nama="${row.nama_lengkap ?? ''}"

                        data-ruangan="${row.ruangan ?? ''}"
                        data-ruanganid="${row.ruangan_id ?? ''}"

                        data-kamarid="${row.kamar_id ?? ''}"
                        data-kamarkode="${row.kamar_kode ?? ''}"
                        data-bedid="${row.bed_id ?? ''}"
                        data-nobed="${row.no_bed ?? ''}"
                        data-kelaskamarid="${row.kelas_kamar_id ?? ''}"
                        data-tanggalmasukkamar="${row.tanggal_masuk_kamar ?? ''}"

                        data-dokter="${row.dokter ?? ''}"
                        data-kunjungan="${row.nomor_kunjungan ?? ''}"
                        data-kunjunganid="${row.kunjungan_id ?? ''}"
                        data-kunjunganinapid="${row.kunjungan_inap_id ?? ''}">

                        🔄
                    </button>
                `
                : "";

            // ================= TABEL PASIEN =================
            tbody.innerHTML += `
                <tr>
                    <td style="text-align:center;">
                        <button class="btn-call"
                            data-id="${row.kunjungan_id}"
                            data-nomor="${row.nomor_antrian}"
                            data-nama="${row.nama_lengkap}"
                            data-ruang="${row.ruangan}"
                            data-status="${row.status_antrian}">
                            🔊
                        </button>
                    </td>

                    <td>${row.nomor_antrian}</td>
                    <td>${row.tanggal_masuk_kamar || '-'}</td>
                    <td>${row.tanggal}</td>
                    <td>
                        <div>${row.nomor_kunjungan}</div>
                        ${(() => {
                            const pj = (row.penjamin || "").trim().toUpperCase();
                            const isNonPribadi = pj !== "" && pj !== "-" && pj !== "PRIBADI" && pj !== "UMUM";
                            if (!isNonPribadi) return "";
                            return `<div class="sep-mini-badge ${row.no_sep ? "sep-ok" : "sep-warn"}" title="Info SEP (${row.sep_status || "Belum Ada"})">${row.no_sep ? `SEP: ${row.no_sep}` : "⚠ Belum ada SEP"}</div>`;
                        })()}
                    </td>
                    <td>
                        <div class="inap-lokasi-ruangan">
                            <span class="poli-badge poli-color-${(row.ruangan_id || 0) % 6}">${row.ruangan || '-'}</span>
                        </div>
                        <div class="inap-lokasi-detail">
                            <span>Kamar: ${row.kamar_kode || '-'}</span>
                            <span>Bed: ${row.no_bed || '-'}</span>
                        </div>
                    </td>

                    <td>
                        <a href="#"
                            class="link-riwayat-rm"
                            data-pasienid="${row.pasien_id}"
                            title="Lihat seluruh riwayat SOAP pasien">
                            ${row.no_rm}
                        </a>
                    </td>

                    <td>${row.nama_lengkap}</td>
                    <td>${row.umur || '-'}</td>
                    <td>${row.dokter}</td>
                    <td>${row.penjamin}</td>

                    <td style="text-align:center;">
                        <button type="button" class="btn-inform-consent ${row.has_inform_consent ? 'filled' : ''}"
                            title="${row.has_inform_consent ? 'Inform Consent (Sudah Diisi)' : 'Inform Consent (Belum Diisi)'}"
                            data-kunjunganid="${row.kunjungan_id}"
                            data-pasienid="${row.pasien_id}">
                            ${row.has_inform_consent ? '📄✓' : '📄'}
                        </button>
                    </td>

                    <td>
                        <span class="status-badge ${badgeClass}">
                            ${status}
                        </span>
                    </td>

                    <td style="text-align:center;">
                        ${
                            isSudahPulang || isMenungguAdmisi || isAntrian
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
                    </td>

                    <td style="text-align:center; white-space:nowrap;">
                        ${row.batal_periksa_id ? `<span style="color:#94a3b8; font-size:12px;">-</span>` : btnPeriksa}
                        ${row.batal_periksa_id ? "" : btnMutasi}
                        <span data-pj-kunjungan="${row.kunjungan_id}"></span>
                    </td>
                    <td style="text-align:center;">
                        ${row.batal_periksa_id
                            ? `<span class="badge-batal-periksa" title="Alasan: ${row.batal_alasan || '-'} | Approval: ${row.batal_approver || '-'}">BATAL</span>`
                            : ((isLunas || isSudahPulang)
                                ? `<span style="color:#94a3b8; font-size:12px;">-</span>`
                                : `<button type="button" class="btn-batal-periksa" data-kunjunganid="${row.kunjungan_id}" title="Batal Rawat Inap">🚫 Batal</button>`)}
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

        return `${day} ${bulanMap[monthEng] || monthEng} ${year} ${time}`;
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

        renderCPPTTableInap(container, data, {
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
        console.error(err);
        container.innerHTML = "Gagal mengambil riwayat SOAP!";
    }
}

function renderCPPTTableInap(container, data, opts = {}) {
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
            <div class="soap-ctx-item"><span class="soap-ctx-lbl">Ruangan</span><strong>${escapeSOAP(document.getElementById("panelPasienRuangan")?.innerText || "-")}</strong></div>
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
                        const catatanAssessmentClean = normalizeSOAPText(item.catatan_assessment);
                        const anamnesaClean = normalizeSOAPText(item.anamnesa);
                        const instruksiClean = normalizeSOAPText(item.instruksi_edukasi);

                        const hasSubjektif = !!(anamnesaClean || item.alergi_obat || item.alergi_makanan);
                        const hasObjektif = !!(ttvChips.length || catatanFisikClean);
                        const hasAsesmen = !!(item.diagnosa10?.length || item.diagnosa9?.length || catatanAssessmentClean);

                        const sPlain = [
                            anamnesaClean,
                            item.alergi_obat ? `Alergi Obat: ${item.alergi_obat}` : "",
                            item.alergi_makanan ? `Alergi Makanan: ${item.alergi_makanan}` : ""
                        ].filter(Boolean).join(" | ");
                        const oPlain = [...ttvPlain, catatanFisikClean].filter(Boolean).join(" | ");
                        const aPlain = [
                            ...(item.diagnosa10 || []).map(d => `${d.kode} ${d.nama}`),
                            ...(item.diagnosa9 || []).map(d => `ICD-9 ${d.kode} ${d.nama}`),
                            catatanAssessmentClean
                        ].filter(Boolean).join("; ");
                        const pPlain = [
                            ...(item.resep || []).map(r => `${r.nama} ${r.qty} (${r.signa})`),
                            ...(item.pa_orders || []).map(pa => `[PA] ${pa.jenis_pemeriksaan} (${pa.lokasi_jaringan || "-"})`),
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
                                            ${catatanAssessmentClean ? `<div class="cppt-soap-text" style="margin-top:6px;">${formatSOAPMultiline(catatanAssessmentClean)}</div>` : ""}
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
                                        ${item.pa_orders?.length ? `
                                            <div class="soap-plan-sub" style="margin-top:6px;">
                                                <div class="soap-plan-sub-head">
                                                    <strong>Patologi Anatomi (PA)</strong>
                                                </div>
                                                <div class="soap-resep-list">
                                                    ${item.pa_orders.map(pa => `
                                                        <div class="soap-resep-item">
                                                            • <strong>${escapeSOAP(pa.jenis_pemeriksaan || "-")}</strong>
                                                            <span class="muted">(${escapeSOAP(pa.lokasi_jaringan || "-")})</span>
                                                            ${pa.nomor_order_pa ? `<span class="badge-pa-order" style="margin-left:4px;">${escapeSOAP(pa.nomor_order_pa)}</span>` : ""}
                                                        </div>
                                                    `).join("")}
                                                </div>
                                            </div>
                                        ` : ""}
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
                Swal.fire("Error", "Terjadi kesalahan saat verifikasi", "error");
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
    if (typeof updateSOAPSectionBadges === "function") updateSOAPSectionBadges();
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

    // Tombol + Tambah Non Racikan
    scope.querySelector("#btnTambahObatNonRacik")?.addEventListener("click", () => {
        addObat();
    });

    // Tombol Daftar Obat (Tabel Paging)
    scope.querySelector("#btnOpenObatModal")?.addEventListener("click", () => {
        if (resepLocked) {
            alert("Resep sudah diverifikasi, tidak bisa diubah");
            return;
        }
        openObatPickerModal((chosen) => {
            input.value = chosen.nama;
            input.dataset.obatId = chosen.id;
            dropdown.style.display = "none";
            setTimeout(() => {
                qty.removeAttribute("disabled");
                qty.focus();
                qty.select();
            }, 50);
        });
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
    if (typeof updateSOAPSectionBadges === "function") updateSOAPSectionBadges();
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

        // reset tombol & header
        const titleEl = popup.querySelector(".popup-header h3");
        if (titleEl) titleEl.textContent = "Tambah CPPT";
        document.getElementById("btnSaveSOAP").classList.remove("hidden");
        document.getElementById("btnUpdateSOAP").classList.add("hidden");
        const chkVd = document.getElementById("chkVerifDokter");
        const chkVp = document.getElementById("chkVerifPerawat");
        if (chkVd) chkVd.checked = false;
        if (chkVp) chkVp.checked = false;
        if (typeof syncSOAPVerifStyles === "function") syncSOAPVerifStyles();

        resepLocked = false;
        labLocked = false;
        radLocked = false;

        // inject ulang isi popup
        body.innerHTML = SOAP_TEMPLATE;

        // reset data
        resetSOAPLabState();

        resepList = [];
        diagnosa10List = [];
        diagnosa9List = [];
        initialDiagnosa10 = "[]";
        initialDiagnosa9 = "[]";

        // set tanggal default
        const tanggalInput = body.querySelector("#inputTanggalSOAP");
        if (tanggalInput) {
            tanggalInput.value = formatDateSOAP();
        }

        /* =========================
           INIT SECTION & TARIK DATA
        ========================== */

        popup.style.display = "flex";
        popup.classList.remove("hidden");
        document.body.style.overflow = "hidden";

        initAlergiToggle(body);
        setupPemeriksaanFisikNavigation(body);
        setupPemeriksaanFisikCustomFlow(body);

        if (window.RIDiagnosa) {
            window.RIDiagnosa.loadDiagnosa(currentKunjunganID).then(() => {
                window.RIDiagnosa.renderPullPanel(null);
                if (typeof updateSOAPSectionBadges === "function") updateSOAPSectionBadges();
            });
        }
        if (window.RIOrders) {
            window.RIOrders.loadOrders(currentKunjunganID).then(() => {
                window.RIOrders.renderPullPanel(null);
                if (typeof updateSOAPSectionBadges === "function") updateSOAPSectionBadges();
            });
        }
        
        loadKesadaranFisik().then(() => {
            if (typeof updateSOAPSectionBadges === "function") updateSOAPSectionBadges();
        });
        if (typeof populateSOAPContextBar === "function") populateSOAPContextBar();
        if (typeof loadPPADropdown === "function") loadPPADropdown();
        if (typeof updateSOAPSectionBadges === "function") updateSOAPSectionBadges();
        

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
    // Toggle section ditangani secara delegasi pada dokumen untuk #popupSOAP .toggle-section
    // agar section default (S & O active) pada template tetap terjaga dan tidak double-toggle.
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

    const anamnesaVal = document.getElementById("inputAnamnesa").value.trim();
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

    const catatanAssessmentVal =
        document.getElementById("inputCatatanAssessment")?.value?.trim() || "";

    const diagnosaTerisi =
        diagnosa10List.length > 0 ||
        diagnosa9List.length > 0 ||
        catatanAssessmentVal !== "" ||
        (window.RIDiagnosa && typeof window.RIDiagnosa.hasPullSelection === "function"
            ? window.RIDiagnosa.hasPullSelection()
            : false);

    const resepTerisi = resepList.length > 0;

    const labTerisi =
        (typeof orderLabList !== "undefined" && orderLabList.length > 0) ||
        (typeof orderPaList !== "undefined" && orderPaList.length > 0);
    
    const radiologiTerisi =
        typeof orderRadList !== "undefined" && orderRadList.length > 0;

    const pulledTerisi =
        window.RIOrders && typeof window.RIOrders.hasPullSelection === "function"
            ? window.RIOrders.hasPullSelection()
            : false;

    if (
        !anamnesaVal &&
        !(document.getElementById("inputRiwayatPenyakit")?.value.trim()) &&
        !(document.getElementById("inputRiwayatPengobatan")?.value.trim()) &&
        !fisikTerisi &&
        !diagnosaTerisi &&
        !resepTerisi &&
        !labTerisi &&
        !radiologiTerisi &&
        !pulledTerisi &&
        !instruksiEdukasiVal
    ) {
        stopSoapLoading();
        return Swal.fire({
            icon: "warning",
            title: "SOAP Kosong",
            text: "Minimal salah satu dari Anamnesa, Pemeriksaan Fisik, Diagnosa, Order Penunjang/Resep yang ditarik, atau Instruksi harus diisi.",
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
        kunjungan_inap_id: currentKunjunganInapID,
        tanggal_soap: document.getElementById("inputTanggalSOAP").value,
        ppa_pegawai_id: document.getElementById("inputPPAPegawai")?.value || null,
        verifikasi_dokter: !!document.getElementById("chkVerifDokter")?.checked,
        verifikasi_perawat: !!document.getElementById("chkVerifPerawat")?.checked,
        anamnesa: typeof buildCombinedAnamnesa === "function" ? (buildCombinedAnamnesa() || anamnesaVal) : anamnesaVal,
        alergi_obat: document.getElementById("inputAlergiObat").value,
        alergi_makanan: document.getElementById("inputAlergiMakanan").value,
        catatan_assessment: catatanAssessmentVal || null,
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

        orderPaList: orderPaList.map(pa => ({
            jenis_pemeriksaan: pa.jenis_pemeriksaan,
            lokasi_jaringan: pa.lokasi_jaringan,
            cara_pengambilan: pa.cara_pengambilan,
            cairan_fiksasi: pa.cairan_fiksasi,
            waktu_pengambilan: pa.waktu_pengambilan,
            diagnosis_klinis: pa.diagnosis_klinis,
            keterangan_klinis: pa.keterangan_klinis
        })),
        
        // ================= RADIOLOGI =================
        has_radiologi: orderRadList.length > 0,
        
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

        linked_orders: window.RIOrders && typeof window.RIOrders.getSelectedLinkPayload === "function"
            ? window.RIOrders.getSelectedLinkPayload()
            : {},

        linked_diagnosa: window.RIDiagnosa && typeof window.RIDiagnosa.getSelectedLinkPayload === "function"
            ? window.RIDiagnosa.getSelectedLinkPayload()
            : {}
    };

    try {

        console.log("DEBUG payload.resep:", payload.resep);
        console.log("DEBUG KUNJUNGAN ID:", payload.kunjungan_id);
        console.log("DEBUG KUNJUNGAN INAP ID:", payload.kunjungan_inap_id);
        console.log("DEBUG RUANGAN / SOAP:", payload);
        console.log("DEBUG ORDER RADIOLOGI:", payload.orderRadiologiList);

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
            if (window.RIOrders && typeof window.RIOrders.loadOrders === "function") {
                window.RIOrders.loadOrders(currentKunjunganID);
            }
            if (window.RIDiagnosa && typeof window.RIDiagnosa.loadDiagnosa === "function") {
                window.RIDiagnosa.loadDiagnosa(currentKunjunganID);
            }

            diagnosa10List = [];
            diagnosa9List = [];
            resepList = [];
            orderLabList = [];
            orderPaList = [];
            orderRadList = [];
        });

    } catch (err) {

        stopSoapLoading();
        console.error(err);
        Swal.fire("Error", "Gagal simpan SOAP!", "error");

    }
}

// ================= KENDALI BIAYA BPJS (RAWAT INAP ERM) =================
window.refreshKendaliBiayaInap = async function (kid) {
    const kunjunganId = kid || currentKunjunganID;
    const banner = document.getElementById("kbInapBanner");
    if (!banner || !kunjunganId || !window.KendaliBiayaUI) return;

    try {
        const res = await window.KendaliBiayaUI.apiFetch("/api/casemix/kendali-biaya/pasien/" + kunjunganId);
        const d = res.data;
        if (!d || !d.is_bpjs) {
            banner.className = "kb-strip hidden";
            banner.innerHTML = "";
            return;
        }
        const tone = (d.status && d.status.tone) || "muted";
        banner.className = "kb-strip tone-" + tone;
        banner.innerHTML = window.KendaliBiayaUI.renderStripContent(d, true);
    } catch (_err) {
        banner.className = "kb-strip hidden";
    }
};

document.addEventListener("click", function (e) {
    const btn = e.target.closest("#kbInapBanner button[data-kb-open-detail]");
    if (!btn || !window.KendaliBiayaUI) return;
    const kid = Number(btn.getAttribute("data-kb-open-detail"));
    window.KendaliBiayaUI.openDetailModal(kid, function () {
        if (typeof window.refreshKendaliBiayaInap === "function") {
            window.refreshKendaliBiayaInap(kid);
        }
    });
});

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
    let searchTimer = null;

    async function search() {
        const q = input.value.trim();

        dropdown.innerHTML = '<div class="dropdown-item" style="color:#64748b;cursor:default;">Mencari tindakan...</div>';
        dropdown.style.display = "block";

        try {
            const headers = { "X-DSH-REQUEST": "1" };
            if (window.DSH_CSRF_TOKEN) {
                headers["X-CSRF-Token"] = window.DSH_CSRF_TOKEN;
            }
            const res = await fetch(
                `/api/rawat_inap/tarif?kunjungan_id=${encodeURIComponent(currentKunjunganID || "")}&q=${encodeURIComponent(q)}`,
                { headers }
            );
            if (!res.ok) {
                throw new Error("HTTP " + res.status);
            }
            const data = await res.json();

            items = Array.isArray(data) ? data : [];
            currentIndex = -1;
            dropdown.innerHTML = "";

            if (!items.length) {
                dropdown.innerHTML = '<div class="dropdown-item" style="color:#64748b;cursor:default;">Tindakan tidak ditemukan</div>';
                dropdown.style.display = "block";
                return;
            }

            items.forEach((item, i) => {
                const opt = document.createElement("div");
                opt.classList.add("dropdown-item");
                const tarifTxt = item.tarif ? `Rp ${Number(item.tarif).toLocaleString("id-ID")}` : "Rp 0";
                opt.innerHTML = `
                    <span>${item.nama}</span>
                    <span style="font-size:11px;opacity:0.85;">${tarifTxt}</span>
                `;
                opt.onclick = () => select(i);
                dropdown.appendChild(opt);
            });

            dropdown.style.display = "block";
        } catch (err) {
            console.error("Autocomplete tindakan error:", err);
            dropdown.innerHTML = '<div class="dropdown-item" style="color:#dc2626;cursor:default;">Gagal memuat daftar tindakan</div>';
            dropdown.style.display = "block";
        }
    }

    function select(i) {
        if (!items[i]) return;

        input.value = items[i].nama;
        input.dataset.tarif = items[i].tarif || 0;
        input.dataset.tindakanId = items[i].id;
        dropdown.style.display = "none";

        const row = input.closest("tr");
        const qtyInput = row.querySelector(".qty-input") || row.querySelector(".input-qty");
        const tariff = Number(items[i].tarif || 0);
        const qty = Number((qtyInput && qtyInput.value) || 1);

        row.children[5].innerText = `Rp ${tariff.toLocaleString("id-ID")}`;
        row.children[6].innerText = `Rp ${(tariff * qty).toLocaleString("id-ID")}`;
        calculateTotalBiaya();

        if (qtyInput) {
            qtyInput.focus();
            qtyInput.select();
        }

        // === INSERT KE DB (DEFAULT QTY = 1) ===
        insertTindakan({
            kunjungan_id: currentKunjunganID,
            tindakan_id: items[i].id,
            tarif_tindakan_id: items[i].tarif_tindakan_id || null,
            kelas_pelayanan_id: items[i].kelas_pelayanan_id || currentPasienMeta.kelasid,
            tarif: tariff,
            qty: qty,
            row: row
        });
    }

    input.addEventListener("input", () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(search, 160);
    });

    input.addEventListener("focus", () => {
        if (!items.length || input.value.trim()) {
            search();
        }
    });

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
                tarif_tindakan_id: payload.tarif_tindakan_id || null,
                qty: payload.qty,

                // ==================
                // METADATA WAJIB API
                // ==================
                ruangan_id: currentPasienMeta.ruanganid,
                instalasi_id: currentPasienMeta.instalasiid,
                dokter_id: currentPasienMeta.dokterid,
                cara_bayar_id: currentPasienMeta.carabayarid,
                penjamin_id: currentPasienMeta.penjaminid,
                kelas_pelayanan_id: payload.kelas_pelayanan_id || currentPasienMeta.kelasid,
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

        if (typeof window.refreshKendaliBiayaInap === "function") {
            window.refreshKendaliBiayaInap(currentKunjunganID);
        }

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
            <input type="text" class="input-tindakan" placeholder="Nama tindakan...">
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
        if (window.RIOrders && typeof window.RIOrders.loadOrders === "function") {
            window.RIOrders.loadOrders(currentKunjunganID);
        }
        if (window.RIDiagnosa && typeof window.RIDiagnosa.loadDiagnosa === "function") {
            window.RIDiagnosa.loadDiagnosa(currentKunjunganID);
        }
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

        body.innerHTML = data.map(item => {

            const anamnesaHTML =
                item.anamnesa && item.anamnesa.trim()
                ? `
                    <div class="soap-text">
                        <strong>Anamnesa:</strong><br>
                        ${item.anamnesa}
                    </div>
                  `
                : "";

            // ==========================
            // PEMERIKSAAN FISIK
            // ==========================
            let fisikHTML = "";

            if (item.fisik) {
                const f = item.fisik;
            
                const kiri = [];
                const kanan = [];
            
                // ================= LEFT =================
                if (f.td_sistolik != null && f.td_diastolik != null)
                    kiri.push(`TD: ${f.td_sistolik}/${f.td_diastolik}`);
            
                if (f.nadi != null) kiri.push(`Nadi: ${f.nadi}`);
                if (f.rr != null) kiri.push(`RR: ${f.rr}`);

                if (f.bb != null && f.tb != null)
                    kiri.push(`BB/TB: ${f.bb}/${f.tb}`);
            
                if (f.kesadaran_nama && f.kesadaran_nama.trim() !== "")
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
            
                if (f.imt != null) {
                    const imtVal = Number(f.imt);
                    const imtText = imtVal.toFixed(2).replace(".", ",");
                    const status = getIMTStatus(imtVal);
                    kanan.push(`IMT: ${imtText} (${status})`);
                }
            
                // ================= RENDER =================
                if (kiri.length || kanan.length) {
                    fisikHTML += `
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
                    `;
                }
            
                // ================= CATATAN =================
                if (f.catatan_fisik) {
                    fisikHTML += `
                        <div class="soap-text">
                            <em>Keterangan Fisik:</em><br>
                            ${f.catatan_fisik.replace(/\n/g,"<br>")}
                        </div>
                    `;
                }
            }

            // ==========================
            // DIAGNOSA ICD-10
            // ==========================
            const diagnosa10HTML = item.diagnosa10?.length
                ? `
                    <div class="soap-section">
                        <strong>Diagnosa ICD-10:</strong><br>
                        ${item.diagnosa10.map(d =>
                            `• ${d.kode} - ${d.nama} (${d.kelompok})`
                        ).join("<br>")}
                    </div>
                  `
                : "";

            // ==========================
            // RESEP
            // ==========================
            const resepHTML = item.resep?.length
                ? `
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
                  `
                : "";

            // ==========================
            // LAB
            // ==========================
            const labHTML = `
                <div class="soap-section soap-lab"
                     data-soap-id="${item.soap_id}">
                </div>
            `;

            // ==========================
            // RADIOLOGI
            // ==========================
            const radiologiHTML = `
                <div class="soap-section soap-radiologi"
                     data-soap-id="${item.soap_id}">
                </div>
            `;

            // ==========================
            // EDUKASI
            // ==========================
            const edukasiHTML = item.instruksi_edukasi?.trim()
                ? `
                    <div class="soap-section">
                        <strong>Instruksi / Edukasi:</strong><br>
                        ${item.instruksi_edukasi.replace(/\n/g,"<br>")}
                    </div>
                  `
                : "";

            return `
                <div class="soap-card">
                    <h3>SOAP - ${item.ruangan || "-"} - ${formatSOAPDate(item.tanggal)}</h3>

                    ${anamnesaHTML}
                    ${fisikHTML}
                    ${diagnosa10HTML}
                    ${resepHTML}
                    ${edukasiHTML}
                    ${labHTML}
                    ${radiologiHTML}

                </div>
            `;
        }).join("");

        // =====================
        // LOAD LAB
        // =====================
        body.querySelectorAll(".soap-lab").forEach(el => {
            loadLabBySOAP(el, el.dataset.soapId);
        });

        // =====================
        // LOAD RADIOLOGI
        // =====================
        body.querySelectorAll(".soap-radiologi").forEach(el => {
            loadRadiologiBySOAP(el, el.dataset.soapId);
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
    const titleEl = popup.querySelector(".popup-header h3");
    if (titleEl) titleEl.textContent = "Edit CPPT";
    document.getElementById("btnSaveSOAP").classList.add("hidden");
    document.getElementById("btnUpdateSOAP").classList.remove("hidden");

    popup.classList.remove("hidden");
    popup.style.display = "flex";
    document.body.style.overflow = "hidden";

    // ================= INIT UI =================
    initAlergiToggle(body);
    setupSOAPAutocomplete(body);
    setupPemeriksaanFisikNavigation(body);
    setupPemeriksaanFisikCustomFlow(body);

    if (typeof populateSOAPContextBar === "function") populateSOAPContextBar();

    if (window.RIDiagnosa) {
        window.RIDiagnosa.loadDiagnosa(currentKunjunganID).then(() => {
            window.RIDiagnosa.renderPullPanel(id);
            if (typeof updateSOAPSectionBadges === "function") updateSOAPSectionBadges();
        });
    }
    if (window.RIOrders) {
        window.RIOrders.loadOrders(currentKunjunganID).then(() => {
            window.RIOrders.renderPullPanel(id);
            if (typeof updateSOAPSectionBadges === "function") updateSOAPSectionBadges();
        });
    }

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
    if (typeof loadPPADropdown === "function") loadPPADropdown(data.ppa_pegawai_id);
    set("#inputAnamnesa", data.anamnesa);
    set("#inputAlergiObat", data.alergi_obat);
    set("#inputAlergiMakanan", data.alergi_makanan);

    const syncAlergiEdit = (radioName, inputId, val) => {
        const clean = String(val || "").trim();
        const radio = document.querySelector(`input[name="${radioName}"][value="${clean ? "ya" : "tidak"}"]`);
        if (radio) radio.checked = true;
        const inp = document.getElementById(inputId);
        if (inp) inp.classList.toggle("hidden", !clean);
    };
    syncAlergiEdit("alergiObat", "inputAlergiObat", data.alergi_obat);
    syncAlergiEdit("alergiMakanan", "inputAlergiMakanan", data.alergi_makanan);

    // ================= VERIFIKASI =================
    const chkVdEdit = document.getElementById("chkVerifDokter");
    const chkVpEdit = document.getElementById("chkVerifPerawat");
    if (chkVdEdit) chkVdEdit.checked = !!data.verifikasi_dokter;
    if (chkVpEdit) chkVpEdit.checked = !!data.verifikasi_perawat;
    if (typeof syncSOAPVerifStyles === "function") syncSOAPVerifStyles();

    // ================= EDUKASI & ASSESSMENT =================
    set("#inputCatatanAssessment", data.catatan_assessment);
    set("#inputInstruksiEdukasi", data.instruksi_edukasi);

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

    // ================= DIAGNOSA (NON-STANDALONE LEGACY SAJA) =================
    diagnosa10List = (data.diagnosa10 || []).filter(d => !d.is_standalone);
    diagnosa9List  = (data.diagnosa9  || []).filter(d => !d.is_standalone);
    initialDiagnosa10 = JSON.stringify([...diagnosa10List].sort((a, b) => a.id - b.id));
    initialDiagnosa9 = JSON.stringify([...diagnosa9List].sort((a, b) => a.id - b.id));

    // ================= RESEP =================
    resepList = (data.resep || []).map(r => ({
        detail_id: r.detail_id,
        id: r.id,
        nama: r.nama,
        qty: r.qty,
        signa: r.signa
    }));
    renderResep();

    // ================= LAB & PA =================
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
    orderPaList = (data.pa_orders || []).map(pa => ({
        uid: `pa_${pa.pa_order_id}`,
        pa_order_id: pa.pa_order_id,
        jenis_pemeriksaan: pa.jenis_pemeriksaan,
        lokasi_jaringan: pa.lokasi_jaringan,
        cara_pengambilan: pa.cara_pengambilan,
        cairan_fiksasi: pa.cairan_fiksasi,
        waktu_pengambilan: pa.waktu_pengambilan,
        diagnosis_klinis: pa.diagnosis_klinis,
        keterangan_klinis: pa.keterangan_klinis
    }));

    renderOrderLab();
    if (typeof renderOrderRadiologi === "function") renderOrderRadiologi(body);
    if (typeof updateSOAPSectionBadges === "function") updateSOAPSectionBadges();

    // ================= LOCK UI =================
    setTimeout(() => {
        if (resepLocked) lockResepUI();
        if (labLocked) lockLabUI();
    }, 100);

    // ================= AUTO OPEN =================
    setTimeout(() => {
        autoOpenAllSectionIfFilled();
        if (typeof updateSOAPSectionBadges === "function") updateSOAPSectionBadges();
    }, 300);

    // ================= UPDATE BUTTON =================
    document.getElementById("btnUpdateSOAP").onclick = updateSOAP;
}


function lockResepUI() {
    const namaEl = document.querySelector("#inputNamaObat");
    const jmlEl = document.querySelector("#inputJumlahObat");
    const dosisEl = document.querySelector("#inputDosis");
    const btnAddEl = document.querySelector("#btnTambahObatNonRacik");
    const btnModalEl = document.querySelector("#btnOpenObatModal");
    if (namaEl) namaEl.disabled = true;
    if (jmlEl) jmlEl.disabled = true;
    if (dosisEl) dosisEl.disabled = true;
    if (btnAddEl) btnAddEl.disabled = true;
    if (btnModalEl) btnModalEl.disabled = true;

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

        tanggal_soap: document.getElementById("inputTanggalSOAP").value,
        ppa_pegawai_id: document.getElementById("inputPPAPegawai")?.value || null,
        verifikasi_dokter: !!document.getElementById("chkVerifDokter")?.checked,
        verifikasi_perawat: !!document.getElementById("chkVerifPerawat")?.checked,
        anamnesa: typeof buildCombinedAnamnesa === "function"
            ? (buildCombinedAnamnesa() || document.getElementById("inputAnamnesa").value)
            : document.getElementById("inputAnamnesa").value,

        alergi_obat: document.getElementById("inputAlergiObat").value,
        alergi_makanan: document.getElementById("inputAlergiMakanan").value,
        catatan_assessment: document.getElementById("inputCatatanAssessment")?.value?.trim() || null,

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

        diagnosa10: diagnosa10List,
        diagnosa9:  diagnosa9List,

        resep: resepList,

        orderLabList: orderLabList,

        linked_orders: window.RIOrders && typeof window.RIOrders.getSelectedLinkPayload === "function"
            ? window.RIOrders.getSelectedLinkPayload()
            : {},
        unlink_orders: window.RIOrders && typeof window.RIOrders.getUnlinkPayload === "function"
            ? window.RIOrders.getUnlinkPayload(editingSoapId)
            : {},
        linked_diagnosa: window.RIDiagnosa && typeof window.RIDiagnosa.getSelectedLinkPayload === "function"
            ? window.RIDiagnosa.getSelectedLinkPayload()
            : {},
        unlink_diagnosa: window.RIDiagnosa && typeof window.RIDiagnosa.getUnlinkPayload === "function"
            ? window.RIDiagnosa.getUnlinkPayload(editingSoapId)
            : {}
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
    if (window.RIOrders && typeof window.RIOrders.loadOrders === "function") {
        window.RIOrders.loadOrders(currentKunjunganID);
    }
    if (window.RIDiagnosa && typeof window.RIDiagnosa.loadDiagnosa === "function") {
        window.RIDiagnosa.loadDiagnosa(currentKunjunganID);
    }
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

async function openRiwayatPopup(pasienId, excludeCurrent = true) {
  const popup = document.getElementById("popupRiwayat");
  const container = document.getElementById("riwayatContainer");

  popup.classList.remove("hidden");
  container.innerHTML = "<p>Loading...</p>";

  try {
    const url = excludeCurrent
      ? `/api/rawat_inap/pasien/${pasienId}/riwayat?exclude_kunjungan_id=${currentKunjunganID}`
      : `/api/rawat_inap/pasien/${pasienId}/riwayat`;

    const res = await fetch(url);
    const kunjunganList = await res.json();

    if (!Array.isArray(kunjunganList) || !kunjunganList.length) {
      container.innerHTML = "<p>Tidak ada riwayat kunjungan</p>";
      return;
    }

    let html = "";

    for (const k of kunjunganList) {

      const soapRes = await fetch(`/api/soap/list/${k.kunjungan_id}`);
      const soaps = await soapRes.json();

      if (!Array.isArray(soaps) || !soaps.length) continue;

      html += `
        <div class="kunjungan-group">

          <div class="kunjungan-header">
            <div class="kunjungan-meta">
              <span class="kunjungan-no">
                ${k.nomor_kunjungan || `Kunjungan #${k.kunjungan_id}`}
              </span>
              <span class="kunjungan-tgl">📅 ${k.tanggal}</span>
              <span class="kunjungan-ruangan">${k.ruangan}</span>
              <span class="kunjungan-dokter">👨‍⚕️ ${k.dokter || "-"}</span>
            </div>
          </div>

          <div class="kunjungan-soap-list">
            ${soaps.map(soap => `
              <div class="riwayat-soap-card">
                ${renderSOAPFull(soap)}
              </div>
            `).join("")}
          </div>

        </div>
      `;
    }

    container.innerHTML = html || "<p>Tidak ada data SOAP</p>";

    // LOAD LAB PER SOAP
    container.querySelectorAll(".soap-lab").forEach(el => {
      const soapId = el.dataset.soapId;
      loadLabBySOAP(el, soapId);
    });

  } catch (e) {
    console.error(e);
    container.innerHTML = "Gagal memuat riwayat";
  }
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

        <!-- HASIL RADIOLOGI -->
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

  if (f.gcs_e || f.gcs_v || f.gcs_m)
    kiri.push(`GCS : E ${f.gcs_e || "-"} V ${f.gcs_v || "-"} M ${f.gcs_m || "-"}`);


  // ================= RIGHT =================
  if (f.saturasi)
    kanan.push(`Saturasi : ${f.saturasi}%`);

  if (f.skala_nyeri)
    kanan.push(`Skala Nyeri : ${f.skala_nyeri}`);

  if (f.suhu)
    kanan.push(`Suhu : ${Number(f.suhu).toFixed(2).replace(".", ",")}°C`);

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

      <div class="soap-section soap-lab"
           data-soap-id="${item.soap_id}">
      </div>

      ${item.instruksi_edukasi?.trim() ? `
        <div class="soap-section soap-multiline">
          <strong>Instruksi / Edukasi:</strong><br>
          ${item.instruksi_edukasi.replace(/\n/g,"<br>")}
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

    const res = await fetch("/api/rawat_inap/tindakan/delete", {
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
            const res = await fetch("/api/rawat_inap/tindakan/update-qty", {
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

function initSharedLabModal() {
    const modal = document.getElementById("modalLabList");
    if (!modal || modal.dataset.paTabsInit === "1") return;
    modal.dataset.paTabsInit = "1";

    const closeBtn = modal.querySelector("#btnCloseLabList");
    if (closeBtn) {
        closeBtn.onclick = () => {
            modal.classList.add("hidden");
        };
    }

    modal.querySelectorAll(".lab-modal-tab-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            modal.querySelectorAll(".lab-modal-tab-btn").forEach(b => b.classList.remove("active"));
            modal.querySelectorAll(".lab-tab-pane").forEach(p => p.classList.add("hidden"));
            btn.classList.add("active");
            const target = document.getElementById(btn.dataset.labtab);
            if (target) target.classList.remove("hidden");

            if (btn.dataset.labtab === "labTabPA") {
                const wEl = document.getElementById("paWaktuPengambilan");
                if (wEl && !wEl.value) {
                    const now = new Date();
                    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
                    wEl.value = now.toISOString().slice(0, 16);
                }
            }
        });
    });

    document.getElementById("btnTambahOrderPA")?.addEventListener("click", () => {
        const checkedExams = Array.from(document.querySelectorAll(".pa-exam-chk:checked"))
            .map(el => el.value);
        if (!checkedExams.length) {
            alert("Pilih minimal satu jenis pemeriksaan Patologi Anatomi.");
            return;
        }
        const lokasi = (document.getElementById("paLokasiJaringan")?.value || "").trim();
        if (!lokasi) {
            alert("Lokasi Jaringan / Organ wajib diisi untuk pemeriksaan Patologi Anatomi.");
            document.getElementById("paLokasiJaringan")?.focus();
            return;
        }
        const cara = document.getElementById("paCaraPengambilan")?.value || "";
        const fiksasi = document.getElementById("paCairanFiksasi")?.value || "";
        const waktu = document.getElementById("paWaktuPengambilan")?.value || "";
        const diag = (document.getElementById("paDiagnosisKlinis")?.value || "").trim();
        const ket = (document.getElementById("paKeteranganKlinis")?.value || "").trim();

        const addedPa = checkedExams.map(jenis => ({
            uid: `pa_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            jenis_pemeriksaan: jenis,
            lokasi_jaringan: lokasi,
            cara_pengambilan: cara,
            cairan_fiksasi: fiksasi,
            waktu_pengambilan: waktu,
            diagnosis_klinis: diag,
            keterangan_klinis: ket
        }));

        document.querySelectorAll(".pa-exam-chk").forEach(el => { el.checked = false; });
        if (document.getElementById("paLokasiJaringan")) document.getElementById("paLokasiJaringan").value = "";
        if (document.getElementById("paDiagnosisKlinis")) document.getElementById("paDiagnosisKlinis").value = "";
        if (document.getElementById("paKeteranganKlinis")) document.getElementById("paKeteranganKlinis").value = "";

        if (window._riLabModalTarget === "standalone" && window.RIOrders && typeof window.RIOrders.handlePAAddFromModal === "function") {
            window.RIOrders.handlePAAddFromModal(addedPa);
        } else {
            addedPa.forEach(item => orderPaList.push(item));
            renderOrderLab();
        }
        modal.classList.add("hidden");
    });

    document.getElementById("btnPrintDraftPA")?.addEventListener("click", () => {
        if (!currentKunjunganID) return;
        const checkedExams = Array.from(document.querySelectorAll(".pa-exam-chk:checked"))
            .map(el => el.value)
            .join(", ");
        const params = new URLSearchParams({
            kunjungan_id: currentKunjunganID,
            jenis_pemeriksaan: checkedExams,
            lokasi_jaringan: (document.getElementById("paLokasiJaringan")?.value || "").trim(),
            cara_pengambilan: document.getElementById("paCaraPengambilan")?.value || "",
            cairan_fiksasi: document.getElementById("paCairanFiksasi")?.value || "",
            waktu_pengambilan: document.getElementById("paWaktuPengambilan")?.value || "",
            diagnosis_klinis: (document.getElementById("paDiagnosisKlinis")?.value || "").trim(),
            keterangan_klinis: (document.getElementById("paKeteranganKlinis")?.value || "").trim()
        });
        window.open(`/klinik/print/patologi-anatomi/preview?${params.toString()}`, "_blank");
    });
}
initSharedLabModal();

function initLabListPopup(scope) {
    initSharedLabModal();
    if (!scope) return;

    const btnOpen   = scope.querySelector("#btnOpenLabList");
    const btnOpenPA = scope.querySelector("#btnOpenPAList");
    const modal     = document.getElementById("modalLabList");

    if (!btnOpen || !modal) {
        return;
    }

    const container = modal.querySelector("#labListContainer");

    btnOpen.onclick = async () => {
        window._riLabModalTarget = "soap";
        modal.classList.remove("hidden");
        modal.querySelectorAll(".lab-modal-tab-btn").forEach(b => b.classList.remove("active"));
        modal.querySelectorAll(".lab-tab-pane").forEach(p => p.classList.add("hidden"));
        modal.querySelector('.lab-modal-tab-btn[data-labtab="labTabKlinik"]')?.classList.add("active");
        document.getElementById("labTabKlinik")?.classList.remove("hidden");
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

        // ================= 🔥 SINKRON CHECKBOX =================
        setTimeout(() => {
            container.querySelectorAll(".lab-checkbox").forEach(chk => {
                chk.checked = orderLabList.some(
                    l => String(l.pemeriksaan_lab_id || l.id) === String(chk.dataset.id)
                );
            });
        }, 50);
    };

    if (btnOpenPA) {
        btnOpenPA.onclick = () => {
            window._riLabModalTarget = "soap";
            modal.classList.remove("hidden");
            modal.querySelectorAll(".lab-modal-tab-btn").forEach(b => b.classList.remove("active"));
            modal.querySelectorAll(".lab-tab-pane").forEach(p => p.classList.add("hidden"));
            modal.querySelector('.lab-modal-tab-btn[data-labtab="labTabPA"]')?.classList.add("active");
            document.getElementById("labTabPA")?.classList.remove("hidden");
            const wEl = document.getElementById("paWaktuPengambilan");
            if (wEl && !wEl.value) {
                const now = new Date();
                now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
                wEl.value = now.toISOString().slice(0, 16);
            }
        };
    }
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

    const id = Number(chk.dataset.id);
    if (!id) return;

    const data = {
        id: id,
        pemeriksaan_lab_id: id,
        kode: chk.dataset.kode || "",
        tindakan_id: chk.dataset.tindakanId,
        tarif_tindakan_id: chk.dataset.tarifTindakanId,
        kelompok: chk.dataset.kelompok || chk.closest(".lab-group")?.querySelector("h4")?.innerText || "",
        nama: chk.dataset.nama,
        tarif: Number(chk.dataset.tarif),
        qty: 1,
        catatan: "",
        komponen: JSON.parse(chk.dataset.komponen || "[]")
    };

    if (window._riLabModalTarget === "standalone" && window.RIOrders && typeof window.RIOrders.handleLabCheckboxChange === "function") {
        window.RIOrders.handleLabCheckboxChange(chk, data);
        return;
    }

    if (chk.checked) {
        if (
            !orderLabList.some(
                l => String(l.pemeriksaan_lab_id || l.id) === String(data.pemeriksaan_lab_id)
            )
        ) {
            orderLabList.push(data);
        }
    } else {
        orderLabList = orderLabList.filter(
            l => String(l.pemeriksaan_lab_id || l.id) !== String(data.pemeriksaan_lab_id)
        );
    }

    renderOrderLab();
});
function renderOrderLab() {
    const tbody = document.getElementById("tableLabBody");
    if (!tbody) return;

    if (!orderLabList.length && !orderPaList.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="4" style="text-align:center;">
                    Belum ada order lab
                </td>
            </tr>`;
        if (typeof updateSOAPSectionBadges === "function") updateSOAPSectionBadges();
        return;
    }

    let no = 1;
    const rowsLab = orderLabList.map(l => `
        <tr>
            <td>${no++}</td>
            <td>${escRwy(l.kelompok || "-")}</td>
            <td>${escRwy(l.nama)}</td>
            <td>
                <button
                    type="button"
                    class="btn-hapus-row"
                    title="Hapus order lab"
                    ${labLocked ? "disabled style='opacity:0.5;cursor:not-allowed'" : ""}
                    onclick="${labLocked ? "" : `hapusOrderLab(${l.pemeriksaan_lab_id || l.id})`}">
                    🗑️ Hapus
                </button>
            </td>
        </tr>
    `).join("");

    const rowsPa = orderPaList.map(pa => `
        <tr>
            <td>${no++}</td>
            <td><span class="badge-pa-order">PA</span> Patologi Anatomi</td>
            <td>
                <strong>${escRwy(pa.jenis_pemeriksaan)}</strong>
                <div style="font-size:11.5px; color:#475569; margin-top:2px;">
                    Lokasi: ${escRwy(pa.lokasi_jaringan)} | Cara: ${escRwy(pa.cara_pengambilan)} | Fiksasi: ${escRwy(pa.cairan_fiksasi)}
                    ${pa.diagnosis_klinis ? `| Dx: ${escRwy(pa.diagnosis_klinis)}` : ""}
                </div>
            </td>
            <td>
                <div style="display:flex; gap:6px; justify-content:center;">
                    <button type="button" class="rwy-cell-btn has-data" title="Cetak RM. 065"
                        onclick="cetakOrderPA('${escRwy(pa.uid)}')">🖨️</button>
                    <button type="button" class="btn-hapus-row" title="Hapus order PA"
                        onclick="hapusOrderPA('${escRwy(pa.uid)}')">🗑️ Hapus</button>
                </div>
            </td>
        </tr>
    `).join("");

    tbody.innerHTML = rowsLab + rowsPa;
    if (typeof updateSOAPSectionBadges === "function") updateSOAPSectionBadges();
}
function cetakOrderPA(uid) {
    const pa = orderPaList.find(p => p.uid === uid);
    if (!pa || !currentKunjunganID) return;
    if (pa.pa_order_id) {
        window.open(`/klinik/print/patologi-anatomi/${pa.pa_order_id}`, "_blank");
        return;
    }
    const params = new URLSearchParams({
        kunjungan_id: currentKunjunganID,
        jenis_pemeriksaan: pa.jenis_pemeriksaan || "",
        lokasi_jaringan: pa.lokasi_jaringan || "",
        cara_pengambilan: pa.cara_pengambilan || "",
        cairan_fiksasi: pa.cairan_fiksasi || "",
        waktu_pengambilan: pa.waktu_pengambilan || "",
        diagnosis_klinis: pa.diagnosis_klinis || "",
        keterangan_klinis: pa.keterangan_klinis || ""
    });
    window.open(`/klinik/print/patologi-anatomi/preview?${params.toString()}`, "_blank");
}
function hapusOrderPA(uid) {
    orderPaList = orderPaList.filter(p => p.uid !== uid);
    renderOrderLab();
}
function hapusOrderLab(id) {
    console.log("KLIK HAPUS MASUK SINI", id, labLocked);

    if (labLocked) {
        alert("Lab sudah diverifikasi, tidak bisa diubah");
        return;
    }

    orderLabList = orderLabList.filter(
        l => String(l.pemeriksaan_lab_id || l.id) !== String(id)
    );

    const chk = document.querySelector(`.lab-checkbox[data-id="${id}"]`);
    if (chk) chk.checked = false;

    renderOrderLab();
}
function resetSOAPLabState() {
    // 🔥 kosongkan state
    orderLabList = [];
    orderPaList = [];
    orderRadList = [];

    // 🔥 render ulang grid lab & radiologi
    renderOrderLab();
    if (typeof renderOrderRadiologi === "function") renderOrderRadiologi(document);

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
        // ⏳ BELUM VERIFIED → TETAP TAMPILKAN detail
        // =====================================================
        if (data.detail && data.detail.length) {
            html += `<div style="margin-top:4px;">` + data.detail.map(l =>
                `• ${l.nama} ${l.qty || ""}`
            ).join("<br>") + `</div>`;
        }

        // =====================================================
        // ✅ SUDAH VERIFIED → PAKAI groups (HASIL PARAMETER)
        // =====================================================
        if (data.groups && data.groups.length) {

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

document.getElementById("btnExportExcel")
.addEventListener("click", () => {

    const params = new URLSearchParams({
        search: filterSearch.value,
        ruangan: filterRuangan.value,
        dokter: filterDokter.value,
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

    const hasPull =
        window.RIDiagnosa && typeof window.RIDiagnosa.hasPullSelection === "function"
            ? window.RIDiagnosa.hasPullSelection()
            : false;
    const hasCatatanA = !!(document.getElementById("inputCatatanAssessment")?.value?.trim());
    const hasData = diagnosa10List.length > 0 || diagnosa9List.length > 0 || hasPull || hasCatatanA;

    section.classList.remove("open");
    if (hasData) {
        section.classList.add("active");
    } else {
        section.classList.remove("active");
    }
}

function autoOpenAllSectionIfFilled() {

    document.querySelectorAll(".form-section.collapsible").forEach(section => {

        const content = section.querySelector(".form-content");
        if (!content) return;

        let hasValue = false;

        const inputs = content.querySelectorAll("input, textarea, select");

        inputs.forEach(el => {
            if (el.type === "checkbox" || el.type === "radio") {
                if (el.checked) hasValue = true;
                return;
            }
            if (el.value && el.value.toString().trim() !== "") {
                hasValue = true;
            }
        });

        // 🔥 KHUSUS DIAGNOSA
        if (section.dataset.sec === "A" || section.classList.contains("diagnosa-section")) {
            const hasPullDiag =
                window.RIDiagnosa && typeof window.RIDiagnosa.hasPullSelection === "function"
                    ? window.RIDiagnosa.hasPullSelection()
                    : false;
            if (diagnosa10List.length || diagnosa9List.length || hasPullDiag) {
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
// MODAL MUTASI RAWAT INAP - UI ONLY
// ==========================================

function initModalMutasi() {

    const modal = document.getElementById("modalMutasiInap");
    if (!modal) return;

    // ==========================================
    // INPUT JAM 24 JAM
    // ==========================================
    const inputJam = document.getElementById("mutasiJam");

    inputJam.type = "text";
    inputJam.placeholder = "HH:mm";
    inputJam.maxLength = 5;
    inputJam.inputMode = "numeric";

    inputJam.addEventListener("input", function () {
        let value = this.value.replace(/\D/g, "").substring(0, 4);

        if (value.length > 2) {
            value = value.substring(0, 2) + ":" + value.substring(2);
        }

        this.value = value;
    });

    // ==========================================
    // TUTUP MODAL
    // ==========================================
    const tutup = () => {
        modal.style.display = "none";
        document.body.style.overflow = "";
    };

    document.getElementById("btnCloseMutasi")
        ?.addEventListener("click", tutup);

    document.getElementById("btnBatalMutasi")
        ?.addEventListener("click", tutup);

    modal.addEventListener("click", e => {
        if (e.target === modal) tutup();
    });

    // ==========================================
    // BUKA MODAL MUTASI
    // ==========================================
    document.addEventListener("click", e => {

        const btn = e.target.closest(".btn-mutasi-inap");
        if (!btn) return;

        // INFORMASI PASIEN
        document.getElementById("mutasiNoRM").textContent =
            btn.dataset.rm || "-";

        document.getElementById("mutasiNamaPasien").textContent =
            btn.dataset.nama || "-";

        document.getElementById("mutasiNoKunjungan").textContent =
            btn.dataset.kunjungan || "-";

        document.getElementById("mutasiDokter").textContent =
            btn.dataset.dokter || "-";

        // MUAT RIWAYAT RUANGAN PASIEN
        loadRiwayatRuanganMutasi(modal.dataset.kunjunganinapid);

        // SIMPAN IDENTITAS PASIEN
        modal.dataset.pasienid =
            btn.dataset.pasienid || "";

        modal.dataset.kunjunganid =
            btn.dataset.kunjunganid || "";

        modal.dataset.kunjunganinapid =
            btn.dataset.kunjunganinapid || "";

        modal.dataset.ruanganasalid =
            btn.dataset.ruanganid || "";

        modal.dataset.kamarasalid =
            btn.dataset.kamarid || "";

        modal.dataset.bedasalid =
            btn.dataset.bedid || "";

        modal.dataset.kelaskamarasalid =
            btn.dataset.kelaskamarid || "";

        // TANGGAL DAN JAM SEKARANG
        const now = new Date();
        const pad = n => String(n).padStart(2, "0");

        document.getElementById("mutasiTanggal").value =
            `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

        inputJam.value =
            `${pad(now.getHours())}:${pad(now.getMinutes())}`;

        // RESET PILIHAN TUJUAN
        document.getElementById("mutasiRuanganTujuan").value = "";
        document.getElementById("mutasiKelasTujuan").value = "";
        document.getElementById("mutasiBedTujuan").value = "";
        document.getElementById("mutasiAlasan").value = "";

        // TAMPILKAN MODAL
        modal.style.display = "flex";
        document.body.style.overflow = "hidden";

        // MUAT PILIHAN RUANGAN
        loadRuanganMutasi();
        // MUAT RIWAYAT RUANGAN PASIEN
        loadRiwayatRuanganMutasi(
            modal.dataset.kunjunganinapid
        );
    });

   
    // ==========================================
    // SIMPAN MUTASI RAWAT INAP
    // ==========================================
    document.getElementById("btnProsesMutasi")
        ?.addEventListener("click", async () => {

            const ruanganTujuan = document.getElementById("mutasiRuanganTujuan");
            const kelasTujuan = document.getElementById("mutasiKelasTujuan");
            const bedTujuan = document.getElementById("mutasiBedTujuan");
            const tanggal = document.getElementById("mutasiTanggal");
            const jam = document.getElementById("mutasiJam");
            const alasan = document.getElementById("mutasiAlasan");

            // ==================================
            // VALIDASI
            // ==================================
            const wajib = [
                [ruanganTujuan, "Ruangan tujuan"],
                [kelasTujuan, "Kelas perawatan"],
                [bedTujuan, "Kamar / Bed tujuan"],
                [tanggal, "Tanggal pindah"],
                [jam, "Jam pindah"]
            ];

            for (const [elemen, label] of wajib) {
                if (!elemen || !elemen.value.trim()) {
                    Swal.fire("Belum Lengkap", `${label} wajib diisi.`, "warning");
                    return;
                }
            }

            if (!/^([01]\d|2[0-3]):([0-5]\d)$/.test(jam.value)) {
                Swal.fire(
                    "Format Jam Tidak Valid",
                    "Gunakan format 24 jam HH:mm.",
                    "warning"
                );
                return;
            }

            const kunjunganInapId = document.getElementById("modalMutasiInap")
                .dataset.kunjunganinapid;

            if (!kunjunganInapId) {
                Swal.fire("Error", "ID kunjungan rawat inap tidak ditemukan.", "error");
                return;
            }

            // ==================================
            // KONFIRMASI MUTASI
            // ==================================
            const konfirmasi = await Swal.fire({
                icon: "question",
                title: "Konfirmasi Mutasi",
                text: "Apakah Anda yakin akan memindahkan pasien ke kamar tujuan?",
                showCancelButton: true,
                confirmButtonText: "Ya, Pindahkan",
                cancelButtonText: "Batal"
            });

            if (!konfirmasi.isConfirmed) return;

            // ==================================
            // PAYLOAD
            // ==================================
            const payload = {
                kunjungan_inap_id: kunjunganInapId,
                ruangan_tujuan_id: ruanganTujuan.value,
                kelas_pelayanan_id: kelasTujuan.value,
                bed_tujuan_id: bedTujuan.value,
                tanggal_pindah: tanggal.value,
                jam_pindah: jam.value,
                alasan: alasan.value
            };

            // ==================================
            // SIMPAN KE API
            // ==================================
            try {

                Swal.fire({
                    title: "Menyimpan Mutasi...",
                    text: "Mohon tunggu",
                    allowOutsideClick: false,
                    didOpen: () => Swal.showLoading()
                });

                const res = await fetch("/api/rawat_inap/mutasi/simpan", {
                    method: "POST",
                    credentials: "include",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify(payload)
                });

                const result = await res.json();

                if (!res.ok || !result.success) {
                    throw new Error(result.message || "Mutasi gagal disimpan");
                }

                await Swal.fire({
                    icon: "success",
                    title: "Mutasi Berhasil",
                    text: result.message,
                    timer: 1800,
                    showConfirmButton: false
                });

                // TUTUP MODAL
                document.getElementById("modalMutasiInap").style.display = "none";
                document.body.style.overflow = "";

                // REFRESH DAFTAR PASIEN
                loadPasien();

            } catch (err) {

                console.error("ERROR SIMPAN MUTASI:", err);

                Swal.fire({
                    icon: "error",
                    title: "Mutasi Gagal",
                    text: err.message || "Terjadi kesalahan saat menyimpan mutasi."
                });

            }
        });

}




async function loadRuanganMutasi() {
    const select = document.getElementById("mutasiRuanganTujuan");
    const selectKelas = document.getElementById("mutasiKelasTujuan");
    const selectBed = document.getElementById("mutasiBedTujuan");

    select.innerHTML = `<option value="">Memuat ruangan...</option>`;
    select.disabled = true;

    selectKelas.innerHTML = `<option value="">-- Otomatis --</option>`;
    selectKelas.disabled = true;

    selectBed.innerHTML = `<option value="">-- Pilih Kamar / Bed --</option>`;
    selectBed.disabled = true;

    try {
        const res = await fetch("/api/rawat_inap/mutasi/ruangan");

        if (!res.ok) {
            throw new Error("Gagal mengambil data ruangan");
        }

        const data = await res.json();

        dataRuanganMutasi = data;

        const ruanganUnik = [
            ...new Map(
                data.map(row => [
                    String(row.ruangan_id),
                    row
                ])
            ).values()
        ];

        select.innerHTML = `<option value="">-- Pilih Ruangan --</option>`;

        ruanganUnik.forEach(row => {
            select.innerHTML += `
                <option value="${row.ruangan_id}">
                    ${row.ruangan_nama}
                </option>
            `;
        });

        select.disabled = false;

    } catch (err) {
        console.error("Load ruangan mutasi:", err);

        select.innerHTML = `
            <option value="">Gagal memuat ruangan</option>
        `;
    }
}
async function loadRiwayatRuanganMutasi(kunjunganInapId) {

    const container = document.getElementById("mutasiRiwayatRuangan");

    if (!container || !kunjunganInapId) return;

    container.innerHTML = "<p>Memuat riwayat ruangan...</p>";

    try {

        const res = await fetch(
            `/api/rawat_inap/mutasi/riwayat/${kunjunganInapId}`,
            { credentials: "include" }
        );

        const result = await res.json();

        if (!res.ok || !result.success) {
            throw new Error(result.message || "Gagal mengambil riwayat ruangan");
        }

        const data = result.data || [];

        if (!data.length) {
            container.innerHTML = "<p>Belum ada riwayat ruangan.</p>";
            return;
        }

        const formatTanggal = (value) => {

            if (!value) return "-";

            const tanggal = new Date(value);

            return tanggal.toLocaleString("id-ID", {
                day: "2-digit",
                month: "long",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
                hour12: false
            }).replace(/\./g, ":").replace(" pukul ", " ");
        };

        container.innerHTML = data.map(item => `
            <div class="mutasi-riwayat-item">

                <div>
                    <small>Ruangan</small>
                    <strong>${item.ruangan_nama || "-"}</strong>
                </div>

                <div>
                    <small>Kamar / Bed</small>
                    <strong>
                        ${item.kamar_kode || "-"} / Bed ${item.no_bed || "-"}
                    </strong>
                </div>

                <div>
                    <small>Tanggal Masuk Kamar</small>
                    <strong>${formatTanggal(item.tanggal_masuk)}</strong>
                </div>

                <div>
                    <small>Tanggal Keluar Kamar</small>
                    <strong>${formatTanggal(item.tanggal_keluar)}</strong>
                </div>

            </div>
        `).join("");

    } catch (err) {

        console.error("ERROR RIWAYAT MUTASI:", err);

        container.innerHTML = "<p>Gagal memuat riwayat ruangan.</p>";
    }
}
let dataRuanganMutasi = [];

function initDropdownMutasi() {

    const selectRuangan = document.getElementById("mutasiRuanganTujuan");
    const selectKelas = document.getElementById("mutasiKelasTujuan");
    const selectBed = document.getElementById("mutasiBedTujuan");

    if (!selectRuangan || !selectKelas || !selectBed) return;

    selectRuangan.addEventListener("change", function () {

        const ruanganId = this.value;

        selectKelas.innerHTML =
            `<option value="">-- Otomatis --</option>`;

        selectBed.innerHTML =
            `<option value="">-- Pilih Kamar / Bed --</option>`;

        selectKelas.disabled = true;
        selectBed.disabled = true;

        if (!ruanganId) return;

        // DATA SESUAI RUANGAN YANG DIPILIH
        const dataTerpilih = dataRuanganMutasi.filter(row =>
            String(row.ruangan_id) === String(ruanganId)
        );

        if (!dataTerpilih.length) return;

        // ================= KELAS OTOMATIS =================
        const kelas = dataTerpilih[0];

        selectKelas.innerHTML = `
            <option value="${kelas.kelas_pelayanan_id || ''}">
                ${kelas.kelas_pelayanan_nama || '-'}
            </option>
        `;

        selectKelas.disabled = true;

        // ================= DAFTAR KAMAR DAN BED =================
        const daftarBed = dataTerpilih.filter(row =>
            row.kamar_id && row.bed_id
        );

        selectBed.innerHTML =
            `<option value="">-- Pilih Kamar / Bed --</option>`;

        daftarBed.forEach(row => {

            const status = String(
                row.status_ketersediaan || row.status_bed || ""
            ).toUpperCase();

            const tersedia = status === "TERSEDIA";
            const terisi = status === "TERISI";

            let keterangan = "";

            if (terisi) {
                keterangan =
                    `TERISI: ${row.nama_penghuni || '-'} (${row.rm_penghuni || '-'})`;
            } else if (tersedia) {
                keterangan = "TERSEDIA";
            } else {
                keterangan = status || "TIDAK TERSEDIA";
            }

            selectBed.innerHTML += `
                <option
                    value="${row.bed_id}"
                    data-kamarid="${row.kamar_id}"
                    data-kamarkode="${row.kamar_kode || ''}"
                    data-nobed="${row.no_bed || ''}"
                    ${!tersedia ? "disabled" : ""}>

                    Kamar ${row.kamar_kode || '-'}
                    — Bed ${row.no_bed || '-'}
                    — ${keterangan}

                </option>
            `;
        });

        if (daftarBed.length === 0) {
            selectBed.innerHTML = `
                <option value="">Belum ada data kamar / bed</option>
            `;
        }

        // Dropdown tetap aktif agar bed terisi bisa dilihat
        selectBed.disabled = daftarBed.length === 0;
    });
}


// ==========================================
// STATE RADIOLOGI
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
                    radiologi_modalitas_id:
                        modalitas.radiologi_modalitas_id,

                    radiologi_modalitas_nama:
                        modalitas.radiologi_modalitas_nama,

                    radiologi_tindakan_id:
                        tindakan.radiologi_tindakan_id,

                    tindakan_id:
                        tindakan.tindakan_id,

                    nama:
                        tindakan.radiologi_tindakan_nama,

                    dicom_modality:
                        tindakan.radiologi_tindakan_dicom_modality,

                    tarif_tindakan_id:
                        tindakan.tarif_tindakan_id,

                    tarif:
                        Number(tindakan.tarif_total || 0),

                    template_hasil:
                        tindakan.template_hasil,

                    template_kesimpulan:
                        tindakan.template_kesimpulan,

                    komponen:
                        tindakan.komponen || []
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
            throw new Error(
                json.msg || "Gagal mengambil data Radiologi"
            );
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
                <div class="dropdown-item">
                    Gagal mengambil data
                </div>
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

        if (radLocked) {
            Swal.fire({
                icon: "warning",
                title: "Order sudah diverifikasi",
                text: "Pemeriksaan Radiologi tidak dapat ditambahkan."
            });
            return;
        }

        const sudahAda = orderRadList.some(
            r =>
                String(r.radiologi_tindakan_id) ===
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
        currentIndex = -1;
        input.focus();
    }

    // ======================================
    // EVENT INPUT
    // ======================================
    input.addEventListener("input", search);

    input.addEventListener("keydown", e => {

        if (dropdown.style.display !== "block") return;

        const opts = dropdown.querySelectorAll(".dropdown-item");

        if (e.key === "ArrowDown") {

            currentIndex = Math.min(
                currentIndex + 1,
                opts.length - 1
            );

            highlight();
            e.preventDefault();
        }

        if (e.key === "ArrowUp") {

            currentIndex = Math.max(
                currentIndex - 1,
                0
            );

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

    // ======================================
    // HIGHLIGHT DROPDOWN
    // ======================================
    function highlight() {

        const opts = dropdown.querySelectorAll(".dropdown-item");

        opts.forEach(o => o.classList.remove("active"));

        if (opts[currentIndex]) {

            opts[currentIndex].classList.add("active");

            opts[currentIndex].scrollIntoView({
                block: "nearest"
            });
        }
    }

    // ======================================
    // TUTUP AUTOCOMPLETE
    // ======================================
    document.addEventListener("click", e => {

        const wrapper = scope.querySelector(
            ".radiologi-input-wrapper"
        );

        if (wrapper && !wrapper.contains(e.target)) {
            dropdown.style.display = "none";
        }
    });

    // ======================================
    // IKON DAFTAR RADIOLOGI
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
// MODAL DAFTAR RADIOLOGI
// ==========================================
function initRadListPopup(scope) {

    if (!scope) return;

    const btnOpen = scope.querySelector("#btnOpenRadList");
    const modal = document.getElementById("modalRadList");

    if (!btnOpen || !modal) {
        console.warn("initRadListPopup: elemen belum lengkap");
        return;
    }

    const closeBtn = modal.querySelector("#btnCloseRadList");
    const closeBottom = modal.querySelector("#btnCloseRadListBottom");
    const container = modal.querySelector("#radListContainer");

    function closeModal() {
        modal.classList.add("hidden");
    }

    btnOpen.onclick = async () => {

        modal.classList.remove("hidden");
        container.innerHTML = "Memuat daftar pemeriksaan...";

        try {

            const res = await fetch("/api/soap/radiologi?q=");
            const json = await res.json();

            if (!res.ok || !json.success) {
                throw new Error(json.msg || "Gagal mengambil data radiologi");
            }

            const data = json.data || [];

            if (!data.length) {
                container.innerHTML = "<p>Belum ada pemeriksaan radiologi.</p>";
                return;
            }

            container.innerHTML = "";

            data.forEach(modalitas => {

                const group = document.createElement("div");
                group.className = "lab-group";

                group.innerHTML = `
                    <div class="lab-group-title">
                        ${modalitas.radiologi_modalitas_nama}
                    </div>
                `;

                (modalitas.tindakan || []).forEach(tindakan => {

                    const sudahDipilih = orderRadList.some(
                        item =>
                            String(item.radiologi_tindakan_id) ===
                            String(tindakan.radiologi_tindakan_id)
                    );

                    const label = document.createElement("label");
                    label.className = "lab-item";

                    label.innerHTML = `
                        <input
                            type="checkbox"
                            class="rad-checkbox"
                            ${sudahDipilih ? "checked" : ""}
                        >

                        <span class="lab-text">
                            ${tindakan.radiologi_tindakan_nama}
                        </span>

                        <span class="lab-tarif">
                            Rp ${Number(tindakan.tarif_total || 0).toLocaleString("id-ID")}
                        </span>
                    `;

                    const checkbox = label.querySelector(".rad-checkbox");

                    checkbox.onchange = () => {

                        if (checkbox.checked) {

                            const duplicate = orderRadList.some(
                                item =>
                                    String(item.radiologi_tindakan_id) ===
                                    String(tindakan.radiologi_tindakan_id)
                            );

                            if (!duplicate) {
                                orderRadList.push({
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
                                    komponen: tindakan.komponen || [],
                                    qty: 1
                                });
                            }

                        } else {

                            orderRadList = orderRadList.filter(
                                item =>
                                    String(item.radiologi_tindakan_id) !==
                                    String(tindakan.radiologi_tindakan_id)
                            );

                        }

                        renderOrderRadiologi(scope);
                    };

                    group.appendChild(label);

                });

                container.appendChild(group);

            });

        } catch (err) {

            console.error("Gagal memuat radiologi:", err);
            container.innerHTML = "<p>Gagal mengambil daftar pemeriksaan radiologi.</p>";

        }
    };

    closeBtn.onclick = closeModal;
    closeBottom.onclick = closeModal;
}

// ==========================================
// RENDER ORDER RADIOLOGI
// ==========================================
function renderOrderRadiologi(scope = document) {

    const root = scope || document;
    const tableBody = root.querySelector("#tableRadBody") || document.querySelector("#tableRadBody");

    if (!tableBody) return;

    if (!orderRadList.length) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="3" style="text-align:center;">
                    Belum ada order radiologi
                </td>
            </tr>
        `;
        if (typeof updateSOAPSectionBadges === "function") updateSOAPSectionBadges();
        return;
    }

    tableBody.innerHTML = orderRadList.map((item, i) => `
        <tr>
            <td>${i + 1}</td>

            <td>
                <strong>${escRwy(item.nama)}</strong>
                <small style="display:block;color:#64748b;">
                    ${escRwy(item.radiologi_modalitas_nama)}
                    - Rp ${Number(item.tarif || 0).toLocaleString("id-ID")}
                </small>
            </td>

            <td style="text-align:center;">
                <button
                    type="button"
                    class="btn-hapus-row"
                    title="Hapus order radiologi"
                    onclick="hapusOrderRadiologi(${i})">
                    🗑️ Hapus
                </button>
            </td>
        </tr>
    `).join("");

    if (typeof updateSOAPSectionBadges === "function") updateSOAPSectionBadges();
}

// ==========================================
// HAPUS ORDER RADIOLOGI
// ==========================================
function hapusOrderRadiologi(index) {

    orderRadList.splice(index, 1);

    const body = document.querySelector("#popupSOAPBody") || document;
    renderOrderRadiologi(body);

    // Sinkronkan checkbox modal
    const modal = document.getElementById("modalRadList");

    if (modal) {
        modal.querySelectorAll(".rad-checkbox").forEach(checkbox => {
            const label = checkbox.closest(".lab-item");
            const nama = label?.querySelector(".lab-text")?.textContent.trim();

            checkbox.checked = orderRadList.some(
                item => item.nama === nama
            );
        });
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

        let html = `
            <strong>Radiologi:</strong>
            ${
                data.radiologi_sudah_proses
                    ? `<span class="badge-farmasi">
                           ✔ Sudah Diproses
                       </span>`
                    : `<span style="color:#059669;">
                           ⏳ Menunggu Pemeriksaan
                       </span>`
            }
            <br>
            ${escapeHTML(data.nomor_order_radiologi || "")}
            <br>

            <div class="rad-soap-list">
        `;

        // Daftar pemeriksaan Radiologi
        data.detail.forEach((rad, index) => {

            const hasilPemeriksaan = Array.isArray(rad.hasil_pemeriksaan)
                ? rad.hasil_pemeriksaan
                : [];

            html += `
                <div class="rad-soap-item"
                     style="margin:10px 0;">

                    <div style="
                        display:flex;
                        align-items:center;
                        gap:8px;
                        font-weight:600;
                    ">
                        <span>• ${escapeHTML(rad.nama || "-")}</span>

                        <button
                            type="button"
                            class="btn-toggle-foto-rad"
                            data-index="${index}"
                            title="Lihat foto"
                            style="
                                display:inline-flex !important;
                                align-items:center !important;
                                justify-content:center !important;
                                visibility:visible !important;
                                opacity:1 !important;
                                width:30px;
                                height:30px;
                                min-width:30px;
                                border:1px solid #bfdbfe !important;
                                border-radius:6px;
                                background:#eff6ff !important;
                                color:#2563eb !important;
                                cursor:pointer;
                                padding:0;
                                font-size:19px;
                                line-height:1;
                                flex-shrink:0;
                            "
                        >
                            👁
                        </button>
                    </div>

                    ${
                        hasilPemeriksaan.length
                            ? hasilPemeriksaan.map(hasil => `
                                <div style="
                                    margin:6px 0 10px 20px;
                                    font-weight:normal;
                                ">
                                    ${
                                        hasil.hasil
                                            ? `
                                                <div style="margin-bottom:5px;">
                                                    <strong>Hasil:</strong>
                                                    <div style="
                                                        white-space:pre-wrap;
                                                        margin-top:3px;
                                                    ">${escapeHTML(hasil.hasil)}</div>
                                                </div>
                                            `
                                            : ""
                                    }

                                    ${
                                        hasil.kesimpulan
                                            ? `
                                                <div style="margin-bottom:5px;">
                                                    <strong>Kesimpulan:</strong>
                                                    <div style="
                                                        white-space:pre-wrap;
                                                        margin-top:3px;
                                                    ">${escapeHTML(hasil.kesimpulan)}</div>
                                                </div>
                                            `
                                            : ""
                                    }

                                    ${
                                        hasil.keterangan
                                            ? `
                                                <div>
                                                    <strong>Keterangan:</strong>
                                                    ${escapeHTML(hasil.keterangan)}
                                                </div>
                                            `
                                            : ""
                                    }
                                </div>
                            `).join("")
                            : `
                                <div style="
                                    margin:5px 0 5px 20px;
                                    color:#999;
                                    font-weight:normal;
                                ">
                                    Hasil pemeriksaan belum tersedia
                                </div>
                            `
                    }

                    <div
                        class="rad-soap-foto"
                        data-index="${index}"
                        hidden
                        style="margin:8px 0 12px 20px;"
                    ></div>

                </div>
            `;
        });

        html += `</div>`;

        container.innerHTML = html;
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

// ============================================================
// CPPT / TAMBAH SOAP MODAL ENHANCEMENTS (DISAMAKAN DENGAN RAWAT DARURAT)
// ============================================================
function populateSOAPContextBar() {
    const txt = (id) => document.getElementById(id)?.textContent?.trim() || "-";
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
    setSOAPBadge("badgeSecO", oIds.some((id) => val(id) !== ""), "Opsional");

    const aFilled = (
        val("inputCatatanAssessment") !== "" ||
        (typeof diagnosa10List !== "undefined" && diagnosa10List.length > 0) ||
        (typeof diagnosa9List !== "undefined" && diagnosa9List.length > 0) ||
        (window.RIDiagnosa && typeof window.RIDiagnosa.hasPullSelection === "function" && window.RIDiagnosa.hasPullSelection())
    );
    setSOAPBadge("badgeSecA", aFilled, "Opsional");

    const pFilled = (
        val("inputInstruksiEdukasi") !== "" ||
        (typeof resepList !== "undefined" && resepList.length > 0) ||
        (typeof orderLabList !== "undefined" && orderLabList.length > 0) ||
        (typeof orderPaList !== "undefined" && orderPaList.length > 0) ||
        (typeof orderRadList !== "undefined" && orderRadList.length > 0) ||
        (window.RIOrders && typeof window.RIOrders.hasPullSelection === "function" && window.RIOrders.hasPullSelection())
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

window.__riSoapHandlersBound = true;

document.getElementById("popupSOAPBody")?.addEventListener("input", updateSOAPSectionBadges);
document.getElementById("popupSOAPBody")?.addEventListener("change", updateSOAPSectionBadges);
document.getElementById("chkVerifDokter")?.addEventListener("change", syncSOAPVerifStyles);
document.getElementById("chkVerifPerawat")?.addEventListener("change", syncSOAPVerifStyles);

document.addEventListener("click", (e) => {
    const toggle = e.target.closest("#popupSOAP .toggle-section");
    if (toggle) {
        const sec = toggle.closest(".form-section.collapsible");
        if (sec) {
            const isExpanded = sec.classList.contains("active") || sec.classList.contains("open");
            sec.classList.remove("open");
            sec.classList.toggle("active", !isExpanded);
        }
        return;
    }

    const pill = e.target.closest(".soap-nav-pill[data-jump-sec]");
    if (pill) {
        const sec = document.getElementById(pill.dataset.jumpSec);
        if (sec) {
            sec.classList.add("active");
            sec.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        return;
    }

    if (e.target.closest("#btnSoapModalExpandAll")) {
        document.querySelectorAll("#popupSOAP .form-section.collapsible").forEach((s) => {
            s.classList.remove("open");
            s.classList.add("active");
        });
        return;
    }

    if (e.target.closest("#btnSoapModalCollapseAll")) {
        document.querySelectorAll("#popupSOAP .form-section.collapsible").forEach((s) => {
            s.classList.remove("active", "open");
        });
        return;
    }

    if (e.target.closest("#btnCopyPrevSOAP")) {
        (async () => {
            const kid = typeof currentKunjunganID !== "undefined" ? currentKunjunganID : null;
            if (!kid) return;
            const btn = document.getElementById("btnCopyPrevSOAP");
            btn.disabled = true;
            btn.textContent = "Memuat...";
            try {
                const res = await fetch(`/api/soap/list/${kid}`);
                const list = await res.json();
                if (!Array.isArray(list) || list.length === 0) {
                    Swal.fire({ icon: "info", title: "Kosong", text: "Belum ada catatan SOAP sebelumnya pada kunjungan ini.", didOpen: () => { const c = document.querySelector(".swal2-container"); if (c) c.style.zIndex = "99999"; } });
                    return;
                }
                const prev = list[0];
                if (prev.anamnesa) document.getElementById("inputAnamnesa").value = prev.anamnesa;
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
            } finally {
                btn.disabled = false;
                btn.textContent = "📋 Salin dari SOAP Sebelumnya";
            }
        })();
        return;
    }

    if (e.target.closest("#btnTarikAsesmenKeSOAP")) {
        (async () => {
            const kid = typeof currentKunjunganID !== "undefined" ? currentKunjunganID : null;
            if (!kid) return;
            const btn = document.getElementById("btnTarikAsesmenKeSOAP");
            btn.disabled = true;
            btn.textContent = "Memuat...";
            try {
                const res = await fetch(`/api/klinik/asesmen-awal/${kid}`);
                const json = await res.json();
                if (!json.success || !json.exists || !json.asesmen) {
                    Swal.fire({ icon: "info", title: "Belum Ada Asesmen", text: "Asesmen Awal belum diisi pada kunjungan ini.", didOpen: () => { const c = document.querySelector(".swal2-container"); if (c) c.style.zIndex = "99999"; } });
                    return;
                }
                const a = json.asesmen;
                const setVal = (id, v) => {
                    const el = document.getElementById(id);
                    if (el && v !== null && v !== undefined && String(v) !== "") el.value = v;
                };
                setVal("inputAnamnesa", a.keluhan_utama);
                setVal("inputRiwayatPenyakit", [a.riwayat_penyakit_sekarang, a.riwayat_penyakit_dahulu].filter(Boolean).join(" | "));
                setVal("inputRiwayatPengobatan", a.riwayat_pengobatan);
                setVal("inputTD_Sistolik", a.td_sistolik);
                setVal("inputTD_Diastolik", a.td_diastolik);
                setVal("inputNadi", a.nadi);
                setVal("inputRR", a.rr);
                setVal("inputSuhu", a.suhu);
                setVal("inputSaturasi", a.spo2);
                setVal("inputBB", a.bb);
                setVal("inputTB", a.tb);
                setVal("inputSkalaNyeri", a.skala_nyeri);
                setVal("inputCatatanFisik", a.pemeriksaan_fisik_medis);
                setVal("inputInstruksiEdukasi", a.edukasi_dokter);
                if (a.riwayat_alergi === "Ya" && a.detail_alergi) {
                    const radioYa = document.querySelector('input[name="alergiObat"][value="ya"]');
                    const txt = document.getElementById("inputAlergiObat");
                    if (radioYa && txt) {
                        radioYa.checked = true;
                        txt.classList.remove("hidden");
                        txt.value = a.detail_alergi;
                    }
                }
                updateSOAPSectionBadges();
                Swal.fire({ icon: "success", title: "Berhasil", text: "Data Asesmen Awal ditarik ke CPPT.", timer: 1400, showConfirmButton: false, didOpen: () => { const c = document.querySelector(".swal2-container"); if (c) c.style.zIndex = "99999"; } });
            } catch (err) {
                console.error("tarikAsesmenKeSOAP error:", err);
            } finally {
                btn.disabled = false;
                btn.textContent = "⬇ Tarik Asesmen";
            }
        })();
        return;
    }

    if (e.target.closest("#btnOpenRadModal")) {
        openRadiologiPickerModal();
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
        if (selectedId) select.value = String(selectedId);
    } catch (err) {
        console.error("Gagal load PPA dropdown:", err);
    }
}

/* =====================================================
   MODAL PILIH OBAT (SERVER-SIDE PAGINATION)
   ===================================================== */
let _obatModalPage = 1;
let _obatModalTotalPages = 1;
let _obatModalCallback = null;
let _obatModalTimer = null;
let _obatModalAbort = null;
let _obatModalLoaded = false;

function renderObatModalEmptyPrompt() {
    const tbody = document.getElementById("obatModalTableBody");
    const infoEl = document.getElementById("obatModalInfo");
    const pageInfoEl = document.getElementById("obatModalPageInfo");
    const prevBtn = document.getElementById("btnObatPrev");
    const nextBtn = document.getElementById("btnObatNext");
    if (tbody) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:26px; color:#64748b;">
            Ketik minimal <strong>2 karakter</strong> nama/kode obat, tekan <strong>Enter</strong>, atau klik <strong>🔍 Tampilkan</strong> untuk memuat daftar obat.
        </td></tr>`;
    }
    if (infoEl) infoEl.textContent = "Menunggu pencarian...";
    if (pageInfoEl) pageInfoEl.textContent = "Halaman - / -";
    if (prevBtn) prevBtn.disabled = true;
    if (nextBtn) nextBtn.disabled = true;
}

function openObatPickerModal(onSelect) {
    _obatModalCallback = typeof onSelect === "function" ? onSelect : null;
    _obatModalPage = 1;
    _obatModalLoaded = false;
    const modal = document.getElementById("modalPilihObat");
    if (!modal) return;
    modal.classList.remove("hidden");
    const searchEl = document.getElementById("obatModalSearch");
    const initQ = (typeof onSelect === "function" ? document.getElementById("ordInputNamaObat")?.value : document.getElementById("inputNamaObat")?.value)?.trim() || "";
    if (searchEl) {
        searchEl.value = initQ;
        setTimeout(() => searchEl.focus(), 60);
    }
    if (initQ.length >= 2) {
        loadObatPickerPage();
    } else {
        renderObatModalEmptyPrompt();
    }
}

function closeObatPickerModal() {
    document.getElementById("modalPilihObat")?.classList.add("hidden");
}

async function loadObatPickerPage() {
    const tbody = document.getElementById("obatModalTableBody");
    const infoEl = document.getElementById("obatModalInfo");
    const pageInfoEl = document.getElementById("obatModalPageInfo");
    const prevBtn = document.getElementById("btnObatPrev");
    const nextBtn = document.getElementById("btnObatNext");
    if (!tbody) return;

    const q = (document.getElementById("obatModalSearch")?.value || "").trim();
    const perPage = Number(document.getElementById("obatModalPerPage")?.value || 15);
    const stokOnly = document.getElementById("obatModalStokOnly")?.checked ? "1" : "0";

    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:18px;">Memuat daftar obat...</td></tr>`;

    if (_obatModalAbort) {
        _obatModalAbort.abort();
    }
    _obatModalAbort = new AbortController();

    try {
        const res = await fetch(
            `/api/obat_rd/list?q=${encodeURIComponent(q)}&page=${_obatModalPage}&per_page=${perPage}&stok_only=${stokOnly}`,
            { signal: _obatModalAbort.signal }
        );
        const json = await res.json();
        if (!json.success) {
            tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:18px;">Gagal memuat daftar obat</td></tr>`;
            return;
        }
        _obatModalLoaded = true;

        _obatModalPage = json.page || 1;
        _obatModalTotalPages = json.total_pages || 1;
        const rows = json.data || [];
        const total = json.total || 0;
        const startNo = total === 0 ? 0 : (_obatModalPage - 1) * perPage + 1;
        const endNo = Math.min(_obatModalPage * perPage, total);

        if (infoEl) infoEl.textContent = total ? `Menampilkan ${startNo}–${endNo} dari ${total} obat` : "0 obat ditemukan";
        if (pageInfoEl) pageInfoEl.textContent = `Halaman ${_obatModalPage} / ${_obatModalTotalPages}`;
        if (prevBtn) prevBtn.disabled = _obatModalPage <= 1;
        if (nextBtn) nextBtn.disabled = _obatModalPage >= _obatModalTotalPages;

        if (!rows.length) {
            tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:18px; color:#64748b;">Tidak ada obat yang cocok.</td></tr>`;
            return;
        }

        tbody.innerHTML = rows.map((item, idx) => {
            const kekStr = item.kekuatan ? `${item.kekuatan} ${item.satuan_kekuatan || ""}`.trim() : "-";
            const stokCls = item.stok > 0 ? "obat-stok-ok" : "obat-stok-empty";
            return `
                <tr data-obat-idx="${idx}">
                    <td>${startNo + idx}</td>
                    <td><code>${escRwy(item.kode)}</code></td>
                    <td><strong>${escRwy(item.nama)}</strong></td>
                    <td>${escRwy(kekStr)}</td>
                    <td style="text-align:center;">
                        <span class="obat-stok-badge ${stokCls}">${item.stok}</span>
                    </td>
                    <td style="text-align:center;">
                        <button type="button" class="obat-btn-pilih" data-obat-idx="${idx}">Pilih</button>
                    </td>
                </tr>
            `;
        }).join("");

        tbody.querySelectorAll(".obat-btn-pilih").forEach(btn => {
            btn.addEventListener("click", () => {
                const chosen = rows[Number(btn.dataset.obatIdx)];
                if (chosen && _obatModalCallback) _obatModalCallback(chosen);
                closeObatPickerModal();
            });
        });

        tbody.querySelectorAll("tr[data-obat-idx]").forEach(tr => {
            tr.addEventListener("dblclick", () => {
                const chosen = rows[Number(tr.dataset.obatIdx)];
                if (chosen && _obatModalCallback) _obatModalCallback(chosen);
                closeObatPickerModal();
            });
        });
    } catch (err) {
        if (err && err.name === "AbortError") return;
        console.error("loadObatPickerPage error:", err);
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:18px;">Terjadi kesalahan saat memuat daftar obat.</td></tr>`;
    }
}

document.getElementById("btnCloseObatModal")?.addEventListener("click", closeObatPickerModal);
document.getElementById("modalPilihObat")?.addEventListener("click", (e) => {
    if (e.target.id === "modalPilihObat") closeObatPickerModal();
});
document.getElementById("obatModalSearch")?.addEventListener("input", () => {
    clearTimeout(_obatModalTimer);
    const val = (document.getElementById("obatModalSearch")?.value || "").trim();
    if (val.length === 0) {
        _obatModalLoaded = false;
        renderObatModalEmptyPrompt();
        return;
    }
    if (val.length < 2) return;
    _obatModalTimer = setTimeout(() => {
        _obatModalPage = 1;
        loadObatPickerPage();
    }, 250);
});
document.getElementById("obatModalSearch")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
        e.preventDefault();
        clearTimeout(_obatModalTimer);
        _obatModalPage = 1;
        loadObatPickerPage();
    }
});
document.getElementById("btnObatTriggerSearch")?.addEventListener("click", () => {
    clearTimeout(_obatModalTimer);
    _obatModalPage = 1;
    loadObatPickerPage();
});
document.getElementById("obatModalStokOnly")?.addEventListener("change", () => {
    if (!_obatModalLoaded) return;
    _obatModalPage = 1;
    loadObatPickerPage();
});
document.getElementById("obatModalPerPage")?.addEventListener("change", () => {
    if (!_obatModalLoaded) return;
    _obatModalPage = 1;
    loadObatPickerPage();
});
document.getElementById("btnObatPrev")?.addEventListener("click", () => {
    if (_obatModalPage > 1) {
        _obatModalPage -= 1;
        loadObatPickerPage();
    }
});
document.getElementById("btnObatNext")?.addEventListener("click", () => {
    if (_obatModalPage < _obatModalTotalPages) {
        _obatModalPage += 1;
        loadObatPickerPage();
    }
});

/* =====================================================
   RADIOLOGI: MODAL PAGING SERVER-SIDE
   ===================================================== */
let _radModalPage = 1;
let _radModalTotalPages = 1;
let _radModalTimer = null;
let _radModalCallback = null;
let _radModalSelectedList = null;

function addOrderRadiologi(item) {
    if (!item || !item.radiologi_tindakan_id) return;
    if (orderRadList.some(r => String(r.radiologi_tindakan_id) === String(item.radiologi_tindakan_id))) {
        alert("Pemeriksaan radiologi tersebut sudah ada dalam daftar order.");
        return;
    }
    orderRadList.push({
        radiologi_tindakan_id: item.radiologi_tindakan_id,
        tindakan_id: item.tindakan_id,
        tarif_tindakan_id: item.tarif_tindakan_id,
        nama: item.nama,
        radiologi_modalitas_nama: item.radiologi_modalitas_nama || "-",
        tarif: Number(item.tarif || 0),
        qty: 1,
        catatan: ""
    });
    renderOrderRadiologi(document);
}

function openRadiologiPickerModal(onSelect, selectedList, initQuery) {
    _radModalCallback = typeof onSelect === "function" ? onSelect : null;
    _radModalSelectedList = Array.isArray(selectedList) ? selectedList : null;
    _radModalPage = 1;
    const modal = document.getElementById("modalPilihRadiologi");
    if (!modal) return;
    modal.classList.remove("hidden");
    const searchEl = document.getElementById("radModalSearch");
    if (searchEl) {
        searchEl.value = typeof initQuery === "string" ? initQuery : (document.getElementById("inputRad")?.value?.trim() || "");
        setTimeout(() => searchEl.focus(), 60);
    }
    loadRadiologiPickerPage();
}

function closeRadiologiPickerModal() {
    document.getElementById("modalPilihRadiologi")?.classList.add("hidden");
}

async function loadRadiologiPickerPage() {
    const tbody = document.getElementById("radModalTableBody");
    const infoEl = document.getElementById("radModalInfo");
    const pageInfoEl = document.getElementById("radModalPageInfo");
    const prevBtn = document.getElementById("btnRadPrev");
    const nextBtn = document.getElementById("btnRadNext");
    const modSelect = document.getElementById("radModalModalitas");
    if (!tbody) return;

    const q = (document.getElementById("radModalSearch")?.value || "").trim();
    const perPage = Number(document.getElementById("radModalPerPage")?.value || 15);
    const modId = modSelect?.value || "";

    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:18px;">Memuat daftar radiologi...</td></tr>`;

    try {
        const res = await fetch(
            `/api/radiologi_rd/list?q=${encodeURIComponent(q)}&modalitas_id=${encodeURIComponent(modId)}&page=${_radModalPage}&per_page=${perPage}`
        );
        const json = await res.json();
        if (!json.success) {
            tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:18px;">Gagal memuat daftar radiologi</td></tr>`;
            return;
        }

        if (modSelect && modSelect.options.length <= 1 && Array.isArray(json.modalitas)) {
            json.modalitas.forEach(m => {
                const opt = document.createElement("option");
                opt.value = m.id;
                opt.textContent = m.nama;
                modSelect.appendChild(opt);
            });
        }

        _radModalPage = json.page || 1;
        _radModalTotalPages = json.total_pages || 1;
        const rows = json.data || [];
        const total = json.total || 0;
        const startNo = total === 0 ? 0 : (_radModalPage - 1) * perPage + 1;
        const endNo = Math.min(_radModalPage * perPage, total);

        if (infoEl) infoEl.textContent = total ? `Menampilkan ${startNo}–${endNo} dari ${total} tindakan` : "0 tindakan ditemukan";
        if (pageInfoEl) pageInfoEl.textContent = `Halaman ${_radModalPage} / ${_radModalTotalPages}`;
        if (prevBtn) prevBtn.disabled = _radModalPage <= 1;
        if (nextBtn) nextBtn.disabled = _radModalPage >= _radModalTotalPages;

        if (!rows.length) {
            tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:18px; color:#64748b;">Tidak ada tindakan radiologi yang cocok.</td></tr>`;
            return;
        }

        const activeSelected = _radModalSelectedList || orderRadList;
        tbody.innerHTML = rows.map((item, idx) => {
            const isSelected = activeSelected.some(r => String(r.radiologi_tindakan_id) === String(item.radiologi_tindakan_id));
            return `
                <tr data-rad-idx="${idx}">
                    <td>${startNo + idx}</td>
                    <td>${escRwy(item.radiologi_modalitas_nama)}</td>
                    <td><strong>${escRwy(item.nama)}</strong></td>
                    <td style="text-align:center;"><code>${escRwy(item.dicom_modality)}</code></td>
                    <td style="text-align:right; white-space:nowrap;">Rp ${Number(item.tarif || 0).toLocaleString("id-ID")}</td>
                    <td style="text-align:center;">
                        <button type="button" class="${isSelected ? 'rwy-cell-btn has-data' : 'obat-btn-pilih'} rad-btn-pilih" data-rad-idx="${idx}">
                            ${isSelected ? '✓ Terpilih' : 'Pilih'}
                        </button>
                    </td>
                </tr>
            `;
        }).join("");

        tbody.querySelectorAll(".rad-btn-pilih").forEach(btn => {
            btn.addEventListener("click", () => {
                const chosen = rows[Number(btn.dataset.radIdx)];
                if (chosen) {
                    if (typeof _radModalCallback === "function") _radModalCallback(chosen);
                    else addOrderRadiologi(chosen);
                    closeRadiologiPickerModal();
                }
            });
        });

        tbody.querySelectorAll("tr[data-rad-idx]").forEach(tr => {
            tr.addEventListener("dblclick", () => {
                const chosen = rows[Number(tr.dataset.radIdx)];
                if (chosen) {
                    if (typeof _radModalCallback === "function") _radModalCallback(chosen);
                    else addOrderRadiologi(chosen);
                    closeRadiologiPickerModal();
                }
            });
        });
    } catch (err) {
        console.error("loadRadiologiPickerPage error:", err);
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:18px;">Terjadi kesalahan saat memuat daftar radiologi.</td></tr>`;
    }
}

document.getElementById("btnCloseRadModal")?.addEventListener("click", closeRadiologiPickerModal);
document.getElementById("modalPilihRadiologi")?.addEventListener("click", (e) => {
    if (e.target.id === "modalPilihRadiologi") closeRadiologiPickerModal();
});
document.getElementById("radModalSearch")?.addEventListener("input", () => {
    clearTimeout(_radModalTimer);
    _radModalTimer = setTimeout(() => {
        _radModalPage = 1;
        loadRadiologiPickerPage();
    }, 250);
});
document.getElementById("radModalModalitas")?.addEventListener("change", () => {
    _radModalPage = 1;
    loadRadiologiPickerPage();
});
document.getElementById("radModalPerPage")?.addEventListener("change", () => {
    _radModalPage = 1;
    loadRadiologiPickerPage();
});
document.getElementById("btnRadPrev")?.addEventListener("click", () => {
    if (_radModalPage > 1) {
        _radModalPage -= 1;
        loadRadiologiPickerPage();
    }
});
document.getElementById("btnRadNext")?.addEventListener("click", () => {
    if (_radModalPage < _radModalTotalPages) {
        _radModalPage += 1;
        loadRadiologiPickerPage();
    }
});