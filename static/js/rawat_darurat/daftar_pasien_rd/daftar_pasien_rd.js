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
let orderPaList = [];
let orderRadList = [];
let initialDiagnosa10 = "[]";
let initialDiagnosa9 = "[]";


async function loadKesadaranFisik() {

    const select = document.getElementById("inputKesadaran");
    if (!select) return;

    try {
        const res = await fetch("/api/master/kesadaran-fisik");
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
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T`
        + `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}



// ================= DOM READY =================
document.addEventListener("DOMContentLoaded", () => {
    setDefaultTanggal();
    loadFilters();
    loadPasien();
    initSOAPPopup();


    document.getElementById("filterSearch").addEventListener("keyup", () => {
        clearTimeout(window.typingTimer);
        window.typingTimer = setTimeout(loadPasien, 300);
    });

    ["filterStart", "filterEnd", "filterRuangan", "filterDokter", "filterPenjamin"].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.addEventListener("change", loadPasien);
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
    setTimeout(() => {
        if (typeof window.evaluateSuratKronologiTrigger === "function") {
            window.evaluateSuratKronologiTrigger();
        }
        document.getElementById("pemberianObatBlock")?.classList.add("hidden");
        document.getElementById("btnTogglePemberianObatSubtab")?.classList.remove("soap-action-primary");
        document.getElementById("btnTogglePemberianObatSubtab")?.classList.add("soap-action-outline");
        if (typeof window.loadPemberianObat === "function") {
            window.loadPemberianObat(currentKunjunganID);
        }
    }, 350);

    // =========================
    // ISI PANEL HEADER
    // =========================
    panelPasienNama.innerText = d.nama;
    panelPasienRM.innerText = d.rm;
    panelPasienRuangan.innerText = d.ruangan;
    panelPasienDokter.innerText = d.dokter;
    panelPasienCaraBayar.innerText = d.carabayar;
    panelPasienPenjamin.innerText = d.penjamin;
    const panelUmurEl = document.getElementById("panelPasienUmur");
    if (panelUmurEl) panelUmurEl.innerText = d.umur || "-";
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
    if (typeof loadEwsObservasi === "function") loadEwsObservasi(currentKunjunganID);
    if (typeof loadTroliEmergencyPasien === "function") loadTroliEmergencyPasien(currentKunjunganID);
    if (typeof loadTriaseIGD === "function") loadTriaseIGD(currentKunjunganID);
    if (typeof loadAsesmenAwalTab === "function") loadAsesmenAwalTab(currentKunjunganID);
    if (typeof loadResumeMedisTab === "function") loadResumeMedisTab(currentKunjunganID, d.pasienid);
    const roomBadge = document.getElementById("bmhpRuanganBadge");
    if (roomBadge) roomBadge.textContent = `🏥 Ruangan: ${d.ruangan || "-"}`;
    if (typeof loadRiwayatBMHP === "function") loadRiwayatBMHP();
}
// ================= FILTER =================
function setDefaultTanggal() {
    const today = new Date().toLocaleDateString("en-CA", {
        timeZone: "Asia/Jakarta"
    });
    filterStart.value = today;
    filterEnd.value = today;
}

async function loadFilters() {
    try {
        const res = await fetch("/api/rawat_darurat/filter");
        const data = await res.json();

        filterRuangan.innerHTML = `<option value="">Semua Ruangan</option>`;
        filterDokter.innerHTML = `<option value="">Semua Dokter</option>`;
        const filterPenjaminEl = document.getElementById("filterPenjamin");
        if (filterPenjaminEl) {
            filterPenjaminEl.innerHTML = `<option value="">Semua Penjamin</option>`;
            (data.penjamin || []).forEach(p => {
                filterPenjaminEl.innerHTML += `<option value="${p.id}">${p.nama}</option>`;
            });
        }

        (data.ruangan || []).forEach(r => filterRuangan.innerHTML += `<option value="${r.id}">${r.nama}</option>`);
        (data.dokter || []).forEach(d => filterDokter.innerHTML += `<option value="${d.id}">${d.nama}</option>`);

    } catch (err) { console.error(err); }
}

// ================= LOAD PASIEN =================
async function loadPasien() {
    const filterPenjaminEl = document.getElementById("filterPenjamin");
    const url = `/api/rawat_darurat/pasien?search=${encodeURIComponent(filterSearch.value)}
        &ruangan=${filterRuangan.value}
        &dokter=${filterDokter.value}
        &penjamin=${filterPenjaminEl ? filterPenjaminEl.value : ""}
        &start_date=${filterStart.value}
        &end_date=${filterEnd.value}
        &sort_antrian=${sortNoAntrian}`; // 🔥 TAMBAHAN SAJA

    try {
        const res = await fetch(url);
        const data = await res.json();
        const tbody = pasienKlinikTableBody;

        tbody.innerHTML = data.length
            ? ""
            : `<tr><td colspan="15" style="padding:0; border-bottom:none;">
                <div class="empty-state-box">
                    <div class="empty-state-icon">🩺</div>
                    <div class="empty-state-title">Belum ada pasien pada periode atau ruangan ini</div>
                    <div class="empty-state-desc">Ubah rentang tanggal, pilih ruangan lain, atau reset filter untuk melihat daftar kunjungan pasien Rawat Darurat.</div>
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
                        data-umur="${row.umur || "-"}"
                        data-ruang="${row.ruangan}"
                        data-status="${row.status_antrian}">
                        🔊
                        </button>
                    </td>
                    <td>${row.nomor_antrian}</td>
                    <td>${row.tanggal}</td>
                    <td>
                        <div>${row.nomor_kunjungan}</div>
                        ${(() => {
                    const pj = (row.penjamin || "").trim().toUpperCase();
                    const isNonPribadi = pj !== "" && pj !== "-" && pj !== "PRIBADI" && pj !== "UMUM";
                    if (!isNonPribadi) return "";
                    return `<div class="sep-mini-badge ${row.no_sep ? "sep-ok" : "sep-warn"}" data-kunjungan-id="${row.kunjungan_id}" title="Klik untuk lihat / isi info SEP (${row.sep_status || "Belum Ada"})">${row.no_sep ? `SEP: ${row.no_sep}` : "⚠ Belum ada SEP"}</div>`;
                })()}
                        ${row.kategori_triase ? `<div class="triase-mini-badge triase-badge-${row.kategori_triase.toLowerCase()}">Triase: ${row.kategori_triase}</div>` : ""}
                    </td>
                    <td>${!filterRuangan.value
                    ? `<span class="poli-badge poli-color-${(row.ruangan_id || 0) % 6}">${row.ruangan}</span>`
                    : row.ruangan
                }</td>
                    <td>
                        <a href="#" class="link-riwayat-rm" data-pasienid="${row.pasien_id}"
                        title="Lihat seluruh riwayat SOAP pasien">${row.no_rm}</a>
                    </td>
                    <td>${row.nama_lengkap}</td>
                    <td>${row.umur || "-"}</td>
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
                    <td style="text-align:center; white-space:nowrap;">
                        ${isSudahPulang || isMenungguAdmisi || isAntrian || isSedangDirawatInap
                    ? `
                                <button class="btn-tindak-lanjut disabled"
                                    title="Tindak lanjut belum tersedia / pasien sudah pulang"
                                    disabled>
                                    📋
                                </button>
                              `
                    : `
                                <button class="btn-tindak-lanjut"
                                    title="Rencana Pasien / Tindak Lanjut"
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
                    <td style="text-align:center;">
                        ${row.batal_periksa_id ? `<span style="color:#94a3b8; font-size:12px;">-</span>` : btnPeriksa}
                        <span data-pj-kunjungan="${row.kunjungan_id}"></span>
                    </td>
                    <td style="text-align:center;">
                        ${row.batal_periksa_id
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
        console.error(err);
        container.innerHTML = "Gagal mengambil riwayat SOAP!";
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
}



function closePanelPeriksa() {
    panelPeriksa.classList.remove("show");
    panelPeriksa.classList.add("hidden");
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
            url: "/api/diagnosa_x_rd/search",
            list: () => diagnosa10List
        },
        {
            input: "#diagnosaIXInput",
            dropdown: "#diagnosaIXDropdown",
            url: "/api/diagnosa_ix_rd/search",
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
    if (typeof window.evaluateSuratKronologiTrigger === "function") {
        window.evaluateSuratKronologiTrigger();
    }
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
    const input = scope.querySelector("#inputNamaObat");
    const dropdown = scope.querySelector("#dropdownObat");
    const qty = scope.querySelector("#inputJumlahObat");
    const signa = scope.querySelector("#inputDosis");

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

        const res = await fetch(`/api/obat_rd/search?q=${encodeURIComponent(q)}`);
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
        const id = input.dataset.obatId;
        const nama = input.value.trim();
        const q = parseInt(qty.value);
        const s = signa.value.trim();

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
    const inputObat = row.querySelector(".inputRacikanObat");
    const dropdown = row.querySelector(".autocomplete-dropdown");
    const inputKekuatan = row.querySelector(".inputRacikanKekuatan");
    const inputQty = row.querySelector(".inputRacikanQty");
    const inputTotal = row.querySelector(".inputRacikanTotalKekuatan");


    if (!input || !qty || !dropdown) return;

    let items = [];
    let currentIndex = -1;

    async function search() {
        const q = input.value.trim();
        if (!q) {
            dropdown.style.display = "none";
            return;
        }

        const res = await fetch(`/api/obat_rd/search?q=${encodeURIComponent(q)}`);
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

        const res = await fetch(`/api/obat_rd/search?q=${encodeURIComponent(q)}`);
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
                        <button class="btn-hapus-row" onclick="removeResep(${row.index})">🗑</button>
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
                        <button class="btn-hapus-row" onclick="removeRacikan(${row.group_id})">🗑</button>
                    </td>
                </tr>
            `;
        }
    }).join("");

    enableEditableCells();
}


function removeResep(i) {
    resepList.splice(i, 1);
    renderResep();
}

function enableEditableCells() {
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
        document.getElementById("btnUpdateSOAP").classList.add("hidden");

        // inject ulang isi popup
        body.innerHTML = SOAP_TEMPLATE;
        setupLabAutocomplete(body);
        initLabListPopup(body);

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
                diagnosa9List = JSON.parse(JSON.stringify(allDiagnosa9));

                initialDiagnosa10 = JSON.stringify(
                    [...diagnosa10List].sort((a, b) => a.id - b.id)
                );

                initialDiagnosa9 = JSON.stringify(
                    [...diagnosa9List].sort((a, b) => a.id - b.id)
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

        loadKesadaranFisik().then(() => {
            if (window._currentTriaseData) {
                const tr = window._currentTriaseData;
                const setIfEmpty = (sel, val) => {
                    const el = body.querySelector(sel);
                    if (el && (el.value === "" || el.value === null) && val !== null && val !== undefined && val !== "") {
                        el.value = val;
                    }
                };
                setIfEmpty("#inputAnamnesa", tr.keluhan_utama);
                setIfEmpty("#inputKesadaran", tr.kesadaran_fisik_id);
                setIfEmpty("#inputGCS_E", tr.gcs_e);
                setIfEmpty("#inputGCS_V", tr.gcs_v);
                setIfEmpty("#inputGCS_M", tr.gcs_m);
                setIfEmpty("#inputTD_Sistolik", tr.td_sistolik);
                setIfEmpty("#inputTD_Diastolik", tr.td_diastolik);
                setIfEmpty("#inputNadi", tr.nadi);
                setIfEmpty("#inputRR", tr.rr);
                setIfEmpty("#inputSuhu", tr.suhu);
                setIfEmpty("#inputSaturasi", tr.spo2);
                setIfEmpty("#inputSkalaNyeri", tr.skala_nyeri);
                if (tr.riwayat_alergi) {
                    const radioYa = body.querySelector('input[name="alergiObat"][value="ya"]');
                    const txtAlergi = body.querySelector("#inputAlergiObat");
                    if (radioYa && txtAlergi && !txtAlergi.value) {
                        radioYa.checked = true;
                        txtAlergi.classList.remove("hidden");
                        txtAlergi.value = tr.riwayat_alergi;
                    }
                }
            }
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

    const diagnosaTerisi =
        diagnosa10List.length > 0 || diagnosa9List.length > 0;

    const resepTerisi = resepList.length > 0;

    const labTerisi =
        (typeof orderLabList !== "undefined" && orderLabList.length > 0) ||
        (typeof orderPaList !== "undefined" && orderPaList.length > 0) ||
        (typeof orderRadList !== "undefined" && orderRadList.length > 0);

    if (
        !anamnesaVal &&
        !fisikTerisi &&
        !diagnosaTerisi &&
        !resepTerisi &&
        !labTerisi &&
        !instruksiEdukasiVal
    ) {
        stopSoapLoading();
        return Swal.fire({
            icon: "warning",
            title: "SOAP Kosong",
            text: "Minimal salah satu dari Anamnesa, Pemeriksaan Fisik, Diagnosa, Resep, atau Pemeriksaan Lab harus diisi.",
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
        tanggal_soap: document.getElementById("inputTanggalSOAP").value,
        ppa_pegawai_id: document.getElementById("inputPPAPegawai")?.value || null,
        verif_dokter: !!document.getElementById("chkVerifDokter")?.checked,
        verif_perawat: !!document.getElementById("chkVerifPerawat")?.checked,
        anamnesa: typeof buildCombinedAnamnesa === "function" ? (buildCombinedAnamnesa() || anamnesaVal) : anamnesaVal,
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

        orderPaList: orderPaList.map(pa => ({
            jenis_pemeriksaan: pa.jenis_pemeriksaan,
            lokasi_jaringan: pa.lokasi_jaringan,
            cara_pengambilan: pa.cara_pengambilan,
            cairan_fiksasi: pa.cairan_fiksasi,
            waktu_pengambilan: pa.waktu_pengambilan,
            diagnosis_klinis: pa.diagnosis_klinis,
            keterangan_klinis: pa.keterangan_klinis
        })),

        orderRadiologiList: orderRadList.map(rad => ({
            radiologi_tindakan_id: Number(rad.radiologi_tindakan_id),
            tindakan_id: Number(rad.tindakan_id),
            tarif_tindakan_id: Number(rad.tarif_tindakan_id),
            qty: Number(rad.qty || 1),
            harga: Number(rad.tarif || 0),
            catatan: rad.catatan || ""
        }))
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
            `/api/rawat_darurat/tarif?kunjungan_id=${currentKunjunganID}&q=${encodeURIComponent(q)}`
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

        const res = await fetch("/api/rawat_darurat/tindakan/insert", {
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

    const res = await fetch("/api/rawat_darurat/tindakan/update-qty", {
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
        `/api/rawat_darurat/tindakan/list?kunjungan_id=${kunjunganId}`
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
            : `<button type="button" class="btn-del-tindakan" data-id="${d.detail_id}" title="Hapus tindakan">🗑️ Hapus</button>`;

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
                <div style="display:inline-flex; align-items:center; gap:6px; justify-content:center;">
                    <button type="button" class="rwy-cell-btn has-data btn-print-ltm"
                        data-detail-id="${d.detail_id}"
                        title="Laporan Pelaksanaan Tindakan Medis (RM. 077)">🖨️</button>
                    ${deleteCell}
                </div>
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
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} `
        + `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}


async function deleteSOAP(id) {
    console.log("DELETE SOAP CLICKED, ID =", id);

    // STEP 1 → cek dulu ke backend: apakah SOAP boleh dihapus?
    const resCheck = await fetch(`/soap/delete/${id}`, { method: "DELETE" });
    const jsonCheck = await resCheck.json();

    // 🔥 CASE 1 → SOAP TIDAK BOLEH DIHAPUS (punya resep yg diverifikasi)
    if (jsonCheck.blocked) {
        return Swal.fire({
            icon: "error",
            title: "Tidak Bisa Dihapus",
            text: jsonCheck.msg,
            confirmButtonText: "OK",
            didOpen: () => {
                document.querySelector('.swal2-container').style.zIndex = '99999';
            }
        });
    }

    // 🔥 CASE 2 → SOAP BOLEH DIHAPUS → tampilkan konfirmasi
    const confirmDlg = await Swal.fire({
        icon: "warning",
        title: "Hapus SOAP?",
        text: "SOAP akan dihapus permanen.",
        showCancelButton: true,
        confirmButtonText: "Hapus",
        cancelButtonText: "Batal",
        reverseButtons: true,
        didOpen: () => {
            document.querySelector('.swal2-container').style.zIndex = '99999';
        }
    });

    if (!confirmDlg.isConfirmed) return;

    // STEP 2 → lakukan penghapusan (karena sudah dikonfirmasi)
    const resDelete = await fetch(`/soap/delete/${id}`, { method: "DELETE" });
    const jsonDelete = await resDelete.json();

    if (!jsonDelete.success) {
        return Swal.fire({
            icon: "error",
            title: "Gagal!",
            text: jsonDelete.msg || "Terjadi kesalahan.",
            didOpen: () => {
                document.querySelector('.swal2-container').style.zIndex = '99999';
            }
        });
    }

    // 🔥 SUCCESS
    Swal.fire({
        icon: "success",
        title: "Berhasil!",
        text: "SOAP berhasil dihapus.",
        didOpen: () => {
            document.querySelector('.swal2-container').style.zIndex = '99999';
        }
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
                            ${f.catatan_fisik.replace(/\n/g, "<br>")}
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
            // EDUKASI
            // ==========================
            const edukasiHTML = item.instruksi_edukasi?.trim()
                ? `
                    <div class="soap-section">
                        <strong>Instruksi / Edukasi:</strong><br>
                        ${item.instruksi_edukasi.replace(/\n/g, "<br>")}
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

                </div>
            `;
        }).join("");

        // =====================
        // LOAD LAB
        // =====================
        body.querySelectorAll(".soap-lab").forEach(el => {
            loadLabBySOAP(el, el.dataset.soapId);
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
    console.log("EDIT SOAP =", id);
    editingSoapId = id;

    const popup = popupSOAP;
    const body = popupSOAPBody;

    // reload template form
    body.innerHTML = SOAP_TEMPLATE;

    // tombol
    document.getElementById("btnSaveSOAP").classList.add("hidden");
    document.getElementById("btnUpdateSOAP").classList.remove("hidden");

    popup.classList.remove("hidden");
    popup.style.display = "flex";
    document.body.style.overflow = "hidden";

    // init UI
    initAlergiToggle(body);
    setupSOAPAutocomplete(body);
    setupObatAutocomplete(body);
    setupPemeriksaanFisikNavigation(body);
    setupPemeriksaanFisikCustomFlow(body);

    // 🔥 load dropdown kesadaran dulu
    await loadKesadaranFisik();

    // ================= LOAD DATA =================
    const res = await fetch(`/api/soap/detail/${id}`);
    const data = await res.json();

    const set = (sel, val) => {
        const el = document.querySelector(sel);
        if (!el) return;

        if (val === null || val === undefined) {
            el.value = "";
        } else {
            el.value = val;
        }
    };

    // ================= HEADER =================
    set("#inputTanggalSOAP", toInputDateTimeLocal(data.tanggal_soap));
    set("#inputAnamnesa", data.anamnesa);
    set("#inputAlergiObat", data.alergi_obat);
    set("#inputAlergiMakanan", data.alergi_makanan);

    // ================= EDUKASI =================
    set("#inputInstruksiEdukasi", data.instruksi_edukasi);

    // ================= PEMERIKSAAN FISIK =================
    if (data.fisik) {

        const f = data.fisik;

        // field lama
        set("#inputTD_Sistolik", f.td_sistolik);
        set("#inputTD_Diastolik", f.td_diastolik);
        set("#inputNadi", f.nadi);
        set("#inputRR", f.rr);
        set("#inputSuhu", f.suhu);
        set("#inputBB", f.bb);
        set("#inputTB", f.tb);
        set("#inputCatatanFisik", f.catatan_fisik);

        // 🔥 field baru
        set("#inputKesadaran", f.kesadaran_fisik_id);
        set("#inputGCS_E", f.gcs_e);
        set("#inputGCS_V", f.gcs_v);
        set("#inputGCS_M", f.gcs_m);
        set("#inputSaturasi", f.saturasi);
        set("#inputSkalaNyeri", f.skala_nyeri);

        // format IMT
        if (f.imt != null) {
            set("#inputIMT", Number(f.imt).toFixed(2).replace(".", ","));
        }
        hitungIMT();
    }

    // ================= DIAGNOSA =================
    diagnosa10List = data.diagnosa10 || [];
    diagnosa9List = data.diagnosa9 || [];

    // ================= RESEP =================
    resepList = (data.resep || []).map(r => ({
        detail_id: r.detail_id,
        id: r.id,
        nama: r.nama,
        qty: r.qty,
        signa: r.signa
    }));

    renderDiagnosaTables();
    renderResep();

    // ================= UPDATE BUTTON =================
    document.getElementById("btnUpdateSOAP").onclick = updateSOAP;
}


function removeResep(i) {
    resepList.splice(i, 1);
    renderResep();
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
        [...diagnosa10List].sort((a, b) => a.id - b.id)
    );

    const current9 = JSON.stringify(
        [...diagnosa9List].sort((a, b) => a.id - b.id)
    );

    const isDiagnosa10Changed = current10 !== initialDiagnosa10;
    const isDiagnosa9Changed = current9 !== initialDiagnosa9;

    const payload = {
        soap_id: editingSoapId,

        tanggal_soap: document.getElementById("inputTanggalSOAP").value,
        ppa_pegawai_id: document.getElementById("inputPPAPegawai")?.value || null,
        verif_dokter: !!document.getElementById("chkVerifDokter")?.checked,
        verif_perawat: !!document.getElementById("chkVerifPerawat")?.checked,
        anamnesa: typeof buildCombinedAnamnesa === "function" ? (buildCombinedAnamnesa() || document.getElementById("inputAnamnesa").value) : document.getElementById("inputAnamnesa").value,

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
        diagnosa9: isDiagnosa9Changed ? diagnosa9List : [],

        resep: resepList,

        orderLabList: orderLabList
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

    fetch("/api/rawat_darurat/kunjungan/masuk_pemeriksaan", {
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

/*function openRiwayatPopup(pasienId) {
  const popup = document.getElementById("popupRiwayat");
  const container = document.getElementById("riwayatContainer");

  popup.classList.remove("hidden");
  container.innerHTML = "Loading...";

  fetch(`/api/klinik/soap/list/${currentKunjunganID}`)
    .then(res => res.json())
    .then(data => {
      if (!data.length) {
        container.innerHTML = "<p>Tidak ada data SOAP</p>";
        return;
      }

      container.innerHTML = data.map(renderSOAPFull).join("");
    })
    .catch(() => {
      container.innerHTML = "Gagal memuat SOAP";
    });
}*/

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
            ? `/api/rawat_darurat/pasien/${pasienId}/riwayat?exclude_kunjungan_id=${currentKunjunganID}`
            : `/api/rawat_darurat/pasien/${pasienId}/riwayat`;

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

        ${item.instruksi_edukasi?.trim() ? `
          <div class="soap-section">
            <strong>Instruksi / Edukasi:</strong><br>
            ${item.instruksi_edukasi.replace(/\n/g, "<br>")}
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

    const res = await fetch("/api/rawat_darurat/tindakan/delete", {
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
            const res = await fetch("/api/rawat_darurat/tindakan/update-qty", {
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

    const id = btn.dataset.id;
    const nomor = btn.dataset.nomor;
    const nama = btn.dataset.nama;
    const ruang = btn.dataset.ruang;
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
    const res = await fetch(`/api/rawat_darurat/panggil/${id}`, {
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

    const inputObat = row.querySelector(".inputRacikanObat");
    const inputQty = row.querySelector(".inputRacikanQty");
    const dropdown = row.querySelector(".autocomplete-dropdown");
    const inputKek = row.querySelector(".inputRacikanKekuatan");
    const inputSat = row.querySelector(".inputRacikanSatuan");
    const inputTotal = row.querySelector(".inputRacikanJumlahKekuatan");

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
            fetch(`/api/obat_rd/search?q=${encodeURIComponent(keyword)}`)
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

    const inputObat = row.querySelector(".inputRacikanObat");
    const dropdown = row.querySelector(".autocomplete-dropdown");
    const inputKek = row.querySelector(".inputRacikanKekuatan");
    const inputQty = row.querySelector(".inputRacikanQty");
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
        const inputObat = row.querySelector(".inputRacikanObat");
        const inputQty = row.querySelector(".inputRacikanQty");
        const inputKek = row.querySelector(".inputRacikanKekuatan");
        const inputTotal = row.querySelector(".inputRacikanTotalKekuatan");

        const obatId = inputObat?.dataset.obatId;
        const nama = inputObat?.value;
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
    resepList = resepList.filter(r => r.racikan_group_id !== groupId);
    renderResep();
}

function setupLabAutocomplete(scope) {
    const input = scope.querySelector("#inputLab");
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
            `/api/rawat_darurat/tarif/lab?kunjungan_id=${currentKunjunganID}&q=${encodeURIComponent(q)}`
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



        // 🔥 TAMBAH KE STATE
        orderLabList.push({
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

    const btnOpen = scope.querySelector("#btnOpenLabList");
    const btnOpenPA = scope.querySelector("#btnOpenPAList");
    const modal = document.getElementById("modalLabList");

    if (!btnOpen || !modal) {
        console.warn("initLabListPopup: element belum lengkap");
        return;
    }

    const closeBtn = modal.querySelector("#btnCloseLabList");
    const container = modal.querySelector("#labListContainer");

    btnOpen.onclick = async () => {
        modal.classList.remove("hidden");
        // Pastikan tab Lab Klinik aktif saat dibuka via Daftar Lab Klinik
        modal.querySelectorAll(".lab-modal-tab-btn").forEach(b => b.classList.remove("active"));
        modal.querySelectorAll(".lab-tab-pane").forEach(p => p.classList.add("hidden"));
        modal.querySelector('.lab-modal-tab-btn[data-labtab="labTabKlinik"]')?.classList.add("active");
        document.getElementById("labTabKlinik")?.classList.remove("hidden");
        container.innerHTML = "Loading...";

        const res = await fetch(
            `/api/rawat_darurat/tarif/lab?kunjungan_id=${currentKunjunganID}&q=`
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
        // (agar lab yang sudah masuk grid tetap tercentang)
        setTimeout(() => {
            document.querySelectorAll(".lab-checkbox").forEach(chk => {
                chk.checked = orderLabList.some(l => l.id === chk.dataset.id);
            });
        }, 50);
    };

    closeBtn.onclick = () => {
        modal.classList.add("hidden");
    };

    if (btnOpenPA) {
        btnOpenPA.onclick = () => {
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

    // ================= TAB SWITCHING LAB KLINIK vs PATOLOGI ANATOMI =================
    if (!modal.dataset.paTabsInit) {
        modal.dataset.paTabsInit = "1";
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

            checkedExams.forEach(jenis => {
                orderPaList.push({
                    uid: `pa_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                    jenis_pemeriksaan: jenis,
                    lokasi_jaringan: lokasi,
                    cara_pengambilan: cara,
                    cairan_fiksasi: fiksasi,
                    waktu_pengambilan: waktu,
                    diagnosis_klinis: diag,
                    keterangan_klinis: ket
                });
            });

            // Reset checkbox & detail form PA
            document.querySelectorAll(".pa-exam-chk").forEach(el => { el.checked = false; });
            if (document.getElementById("paLokasiJaringan")) document.getElementById("paLokasiJaringan").value = "";
            if (document.getElementById("paDiagnosisKlinis")) document.getElementById("paDiagnosisKlinis").value = "";
            if (document.getElementById("paKeteranganKlinis")) document.getElementById("paKeteranganKlinis").value = "";

            renderOrderLab();
            if (typeof updateSOAPBadges === "function") updateSOAPBadges();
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
}







async function openLabListPopup() {
    const res = await fetch(
        `/api/rawat_darurat/tarif/lab?kunjungan_id=${currentKunjunganID}`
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

    if (!orderLabList.length && !orderPaList.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="4" style="text-align:center;">
                    Belum ada order lab
                </td>
            </tr>`;
        return;
    }

    let no = 1;
    const rowsLab = orderLabList.map(l => `
        <tr>
            <td>${no++}</td>
            <td>${l.kelompok}</td>
            <td>${l.nama}</td>
            <td>
                <button type="button" class="btn-hapus-row" title="Hapus order lab"
                    onclick="hapusOrderLab('${l.id}')">🗑️ Hapus</button>
            </td>
        </tr>
    `).join("");

    const rowsPa = orderPaList.map(pa => `
        <tr>
            <td>${no++}</td>
            <td><span class="badge-pa-order">PA</span> Patologi Anatomi</td>
            <td>
                <strong>${pa.jenis_pemeriksaan}</strong>
                <div style="font-size:11.5px; color:#475569; margin-top:2px;">
                    Lokasi: ${pa.lokasi_jaringan} | Cara: ${pa.cara_pengambilan} | Fiksasi: ${pa.cairan_fiksasi}
                    ${pa.diagnosis_klinis ? `| Dx: ${pa.diagnosis_klinis}` : ""}
                </div>
            </td>
            <td>
                <div style="display:flex; gap:6px; justify-content:center;">
                    <button type="button" class="rwy-cell-btn has-data" title="Cetak RM. 065"
                        onclick="cetakOrderPA('${pa.uid}')">🖨️</button>
                    <button type="button" class="btn-hapus-row" title="Hapus order PA"
                        onclick="hapusOrderPA('${pa.uid}')">🗑️ Hapus</button>
                </div>
            </td>
        </tr>
    `).join("");

    tbody.innerHTML = rowsLab + rowsPa;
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
    if (typeof updateSOAPBadges === "function") updateSOAPBadges();
}
function hapusOrderLab(id) {
    orderLabList = orderLabList.filter(l => l.id !== id);

    const chk = document.querySelector(`.lab-checkbox[data-id="${id}"]`);
    if (chk) chk.checked = false;

    renderOrderLab();
}
function resetSOAPLabState() {
    // 🔥 kosongkan state
    orderLabList = [];
    orderPaList = [];
    orderRadList = [];
    if (typeof renderOrderRadiologi === "function") renderOrderRadiologi();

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
            ${data.lab_sudah_proses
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
                                <div class="lab-row ${d.flag === 'H' ? 'lab-high' :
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
            penjamin: document.getElementById("filterPenjamin")?.value || "",
            start_date: filterStart.value,
            end_date: filterEnd.value
        });

        window.open(
            `/api/rawat_darurat/pasien/export_excel?${params}`,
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

document.addEventListener("input", function (e) {
    if (e.target.id === "inputBB" || e.target.id === "inputTB") {
        hitungIMT();
    }
});

function getIMTStatus(imt) {
    if (!imt) return "";

    if (imt < 18.5) return "Kurus";
    if (imt < 25) return "Normal";
    if (imt < 30) return "Overweight";
    return "Obesitas";
}

function setupPemeriksaanFisikCustomFlow(scope) {
    const el = sel => scope.querySelector(sel);

    const kesadaran = el("#inputKesadaran");
    const saturasi = el("#inputSaturasi");
    const gcsE = el("#inputGCS_E");
    const gcsV = el("#inputGCS_V");
    const gcsM = el("#inputGCS_M");
    const skalaNyeri = el("#inputSkalaNyeri");
    const tdSistolik = el("#inputTD_Sistolik");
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

// ============================================================
// EMPTY STATE ACTIONS, INFO SEP & BATAL PERIKSA (STANDAR RAWAT JALAN)
// ============================================================
document.addEventListener("click", (e) => {
    if (e.target.closest("#btnEmptyResetFilter")) {
        setDefaultTanggal();
        filterSearch.value = "";
        filterRuangan.value = "";
        filterDokter.value = "";
        const fp = document.getElementById("filterPenjamin");
        if (fp) fp.value = "";
        loadPasien();
        return;
    }
    if (e.target.closest("#btnEmptyAllRuangan")) {
        filterRuangan.value = "";
        loadPasien();
        return;
    }
});

(function initRDSepAndBatalPeriksa() {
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
            document.getElementById("sep_status_validasi").value = s.status_validasi || "TERCATAT";
            document.getElementById("sep_jenis_pelayanan").value = s.jenis_pelayanan || "Rawat Darurat";
            document.getElementById("sep_poli_tujuan").value = s.poli_tujuan || p.ruangan_nama || "";
            document.getElementById("sep_diagnosa_awal").value = s.diagnosa_awal || "";

            modalSEP.classList.remove("hidden");
            modalSEP.style.display = "flex";
        } catch (err) {
            console.error("openSEPModal error:", err);
            Swal.fire("Error", "Terjadi kesalahan saat mengambil data SEP", "error");
        }
    }

    document.addEventListener("click", (e) => {
        const sepBadge = e.target.closest(".sep-mini-badge");
        if (sepBadge && sepBadge.dataset.kunjunganId) {
            openSEPModal(sepBadge.dataset.kunjunganId);
        }
    });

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

    document.addEventListener("click", (e) => {
        const skBtn = e.target.closest(".sk-mini-btn");
        if (skBtn && skBtn.dataset.kunjunganId) {
            openSuratKontrolModal(skBtn.dataset.kunjunganId);
        }
    });

    document.getElementById("btnSuratKontrol")?.addEventListener("click", () => {
        if (!currentKunjunganID) {
            Swal.fire("Info", "Pilih kunjungan pasien terlebih dahulu.", "info");
            return;
        }
        openSuratKontrolModal(currentKunjunganID);
    });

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
// TINDAK LANJUT / RENCANA PULANG (STANDAR RAWAT JALAN)
// ============================================================
document.addEventListener("click", (e) => {
    const btn = e.target.closest(".btn-tindak-lanjut");
    if (!btn) return;
    const d = btn.dataset;

    document.getElementById("infoRM").innerText = d.rm || "-";
    document.getElementById("infoNama").innerText = d.nama || "-";
    document.getElementById("infoRuangan").innerText = d.ruangan || "-";
    document.getElementById("infoDokter").innerText = d.dokter || "-";
    document.getElementById("infoKunjungan").innerText = d.kunjungan || "-";
    document.getElementById("infoTanggal").innerText = d.tanggal || "-";
    document.getElementById("infoPenjamin").innerText = d.penjamin || "-";

    openRencanaPulangPopup(d.id, d.status_antrian);
});

function setDefaultTanggalPulang() {
    const input = document.getElementById("tanggalPulang");
    if (!input) return;
    const now = new Date();
    const pad = n => n.toString().padStart(2, "0");
    input.value =
        now.getFullYear() + "-" +
        pad(now.getMonth() + 1) + "-" +
        pad(now.getDate()) + "T" +
        pad(now.getHours()) + ":" +
        pad(now.getMinutes());
}

function getNamaHari(dateString) {
    const hariList = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
    const date = new Date(dateString);
    return hariList[date.getDay()];
}

function closeRencanaPulang() {
    document.getElementById("popupRencanaPulang")?.classList.add("hidden");
}

async function loadCaraBayarRencana() {
    const select = document.getElementById("carabayarRujukan");
    if (!select) return;
    try {
        const res = await fetch("/api/pendaftaran/pasien/options");
        const data = await res.json();
        select.innerHTML = `<option value="">-- Pilih Cara Bayar --</option>`;
        (data.carabayar || []).forEach(item => {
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
    if (!selectCara || !penjaminSelect) return;

    selectCara.onchange = async function () {
        const caraBayarId = this.value;
        const caraBayarText = this.options[this.selectedIndex]?.text || "";
        if (rowNoSurat) {
            if (caraBayarText.toUpperCase() !== "UMUM" && caraBayarId) {
                rowNoSurat.style.display = "grid";
            } else {
                rowNoSurat.style.display = "none";
                if (inputNoSurat) inputNoSurat.value = "";
            }
        }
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

async function openRencanaPulangPopup(kunjunganId, status_antrian) {
    const popup = document.getElementById("popupRencanaPulang");
    const selectCara = document.getElementById("selectCaraPulang");
    const selectKondisi = document.getElementById("selectKondisiPulang");
    const rowKondisi = document.getElementById("rowKondisi");
    const rujukanSection = document.getElementById("rujukanSection");
    const selectJenisRujukan = document.getElementById("jenisRujukanSelect");
    const selectRujukanKeluar = document.getElementById("rujukanKeluarSelect");
    const kontrolSection = document.getElementById("kontrolSection");
    const selectRuanganKontrol = document.getElementById("ruanganKontrol");
    const inputTanggalKontrol = document.getElementById("tanggalKontrol");
    const selectDokterKontrol = document.getElementById("dokterKontrol");
    const inputTanggal = document.getElementById("tanggalPulang");
    const labelTanggal = document.getElementById("labelTanggal");
    const formTanggal = inputTanggal.parentElement;
    const inputKeterangan = document.getElementById("keteranganPulang");

    popup.classList.remove("hidden");

    selectCara.innerHTML = `<option value="">-- Pilih Cara Pulang --</option>`;
    selectKondisi.innerHTML = `<option value="">-- Pilih Kondisi --</option>`;
    inputKeterangan.value = "";
    rujukanSection.style.display = "none";
    selectJenisRujukan.innerHTML = `<option value="">-- Pilih Jenis --</option>`;
    selectRujukanKeluar.innerHTML = `<option value="">-- Pilih Tujuan --</option>`;
    kontrolSection.style.display = "none";
    selectRuanganKontrol.innerHTML = `<option value="">-- Pilih Ruangan --</option>`;
    inputTanggalKontrol.value = "";
    selectDokterKontrol.innerHTML = `<option value="">-- Pilih Dokter --</option>`;
    formTanggal.style.display = "none";
    rowKondisi.style.display = "none";
    setDefaultTanggalPulang();

    try {
        const res = await fetch("/api/master/cara-pulang");
        const data = await res.json();
        let filtered = data;
        if ((status_antrian || "").trim().toUpperCase() !== "LUNAS") {
            filtered = data.filter(item => item.nama.toUpperCase().includes("RAWAT INAP"));
        }
        filtered.forEach(item => {
            selectCara.innerHTML += `<option value="${item.id}">${item.nama}</option>`;
        });
    } catch (err) {
        console.error("Gagal load cara pulang", err);
    }

    selectCara.onchange = async function () {
        const id = this.value;
        const text = this.options[this.selectedIndex]?.text.toUpperCase() || "";
        formTanggal.style.display = id ? "grid" : "none";

        if (text.includes("PULANG")) labelTanggal.innerText = "Tanggal Pulang";
        else if (text.includes("MENINGGAL")) labelTanggal.innerText = "Tanggal Meninggal";
        else if (text.includes("RUJUK")) labelTanggal.innerText = "Tanggal Rujuk";
        else if (text.includes("RAWAT")) labelTanggal.innerText = "Tanggal Rawat Inap";
        else labelTanggal.innerText = "Tanggal";

        if (text.includes("RUJUK")) {
            rujukanSection.style.display = "block";
            try {
                const res = await fetch("/api/master/jenis-rujukan");
                const data = await res.json();
                selectJenisRujukan.innerHTML = `<option value="">-- Pilih Jenis --</option>`;
                data.forEach(j => {
                    selectJenisRujukan.innerHTML += `<option value="${j.id}">${j.nama}</option>`;
                });
            } catch (err) {
                console.error("Gagal load jenis rujukan", err);
            }
        } else {
            rujukanSection.style.display = "none";
        }

        selectJenisRujukan.onchange = async function () {
            const jenisId = this.value;
            if (!jenisId) return;
            try {
                const res = await fetch(`/api/master/rujukan-keluar?jenis_id=${jenisId}`);
                const data = await res.json();
                selectRujukanKeluar.innerHTML = `<option value="">-- Pilih Tujuan --</option>`;
                data.forEach(r => {
                    selectRujukanKeluar.innerHTML += `<option value="${r.id}">${r.nama}</option>`;
                });
            } catch (err) {
                console.error("Gagal load rujukan keluar", err);
            }
        };

        const showKondisi = id && (text.includes("PULANG") || text.includes("MENINGGAL"));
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
                selectKondisi.innerHTML += `<option value="${item.id}">${item.nama}</option>`;
            });
        } catch (err) {
            console.error("Gagal load kondisi", err);
        }

        selectKondisi.onchange = async function () {
            const textKondisi = this.options[this.selectedIndex]?.text.toUpperCase() || "";
            if (textKondisi.includes("BELUM")) {
                kontrolSection.style.display = "block";
                const now = new Date();
                now.setDate(now.getDate() + 1);
                const pad = n => n.toString().padStart(2, "0");
                inputTanggalKontrol.value = now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate());
                try {
                    const res = await fetch("/api/master/ruangan");
                    const data = await res.json();
                    selectRuanganKontrol.innerHTML = `<option value="">-- Pilih Ruangan --</option>`;
                    data.forEach(r => {
                        selectRuanganKontrol.innerHTML += `<option value="${r.id}">${r.nama}</option>`;
                    });
                } catch (err) {
                    console.error("Gagal load ruangan", err);
                }
            } else {
                kontrolSection.style.display = "none";
            }
        };
    };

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
                selectDokterKontrol.innerHTML += `<option value="${d.dokter_id}">${d.dokter_nama} (${d.jam_mulai} - ${d.jam_selesai})</option>`;
            });
        } catch (err) {
            console.error("Gagal load dokter", err);
        }
    }

    selectRuanganKontrol.onchange = loadDokterByJadwal;
    inputTanggalKontrol.onchange = loadDokterByJadwal;

    document.getElementById("btnSimpanRencana").onclick = () => simpanRencanaPulang(kunjunganId);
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
        ruangan_kontrol_id: document.getElementById("ruanganKontrol")?.value || null,
        dokter_kontrol_id: document.getElementById("dokterKontrol")?.value || null,
        cara_bayar_id: document.getElementById("carabayarRujukan")?.value || null,
        penjamin_id: document.getElementById("penjaminRujukan")?.value || null,
        tanggal_kontrol: document.getElementById("tanggalKontrol")?.value || null,
        nomor_antrian: null
    };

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

    const kondisiText = document.getElementById("selectKondisiPulang").selectedOptions[0]?.text?.toUpperCase();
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
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        if (!res.ok) {
            Swal.fire("Error", "Gagal request: " + res.status, "error");
            return;
        }
        const result = await res.json();
        Swal.close();
        if (result.success) {
            Swal.fire({ icon: "success", title: "Berhasil", text: result.msg, timer: 1500, showConfirmButton: false });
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

// ============================================================
// TRIASE IGD (LOAD, SIMPAN, INTEGRASI TABEL & AUTO-FILL CPPT)
// ============================================================
window._currentTriaseData = null;

async function loadTriaseKesadaranOptions() {
    const sel = document.getElementById("triaseKesadaran");
    if (!sel || sel.dataset.loaded === "1") return;
    try {
        const res = await fetch("/api/master/kesadaran-fisik");
        const data = await res.json();
        sel.innerHTML = `<option value="">-- Pilih Kesadaran --</option>`;
        (data || []).forEach(k => {
            sel.innerHTML += `<option value="${k.id}">${k.nama}</option>`;
        });
        sel.dataset.loaded = "1";
    } catch (err) {
        console.error("Gagal load kesadaran triase:", err);
    }
}

function selectTriaseCategory(kategori) {
    const kat = (kategori || "").toUpperCase();
    document.getElementById("triaseKategori").value = kat;
    document.querySelectorAll(".triase-cat-btn").forEach(btn => {
        btn.classList.toggle("selected", btn.dataset.kategori === kat);
    });
}

function updateTriaseBadgeUI(kategori, updatedAt, petugasNama) {
    const badge = document.getElementById("badgeTriase");
    const metaEl = document.getElementById("triaseSavedMeta");
    const kat = (kategori || "").toUpperCase();

    if (badge) {
        badge.className = "tab-badge";
        if (kat === "MERAH") {
            badge.classList.add("triase-badge-merah");
            badge.textContent = "Merah";
        } else if (kat === "KUNING") {
            badge.classList.add("triase-badge-kuning");
            badge.textContent = "Kuning";
        } else if (kat === "HIJAU") {
            badge.classList.add("triase-badge-hijau");
            badge.textContent = "Hijau";
        } else if (kat === "HITAM") {
            badge.classList.add("triase-badge-hitam");
            badge.textContent = "Hitam";
        } else {
            badge.classList.add("tab-badge-empty");
            badge.textContent = "Belum Triase";
        }
    }

    if (metaEl) {
        metaEl.textContent = kat && updatedAt ? `• Tersimpan (${updatedAt} oleh ${petugasNama || "Petugas"})` : "";
    }
}

window._triaseManualOverride = false;

function updateTriaseGCSTotal() {
    const e = parseInt(document.getElementById("triaseGCSE")?.value);
    const v = parseInt(document.getElementById("triaseGCSV")?.value);
    const m = parseInt(document.getElementById("triaseGCSM")?.value);
    const totalEl = document.getElementById("triaseGCSTotal");
    if (!totalEl) return;

    totalEl.className = "triase-gcs-total";
    if (!isNaN(e) && !isNaN(v) && !isNaN(m)) {
        const sum = e + v + m;
        totalEl.textContent = `Total: ${sum}`;
        if (sum < 9) totalEl.classList.add("gcs-crit");
        else if (sum <= 13) totalEl.classList.add("gcs-mod");
        else totalEl.classList.add("gcs-ok");
    } else {
        totalEl.textContent = "Total: -";
    }
}

function validateTriaseVitalsRange() {
    const warns = [];
    const spo2 = document.getElementById("triaseSpO2")?.value;
    const nyeri = document.getElementById("triaseSkalaNyeri")?.value;
    const gcsE = document.getElementById("triaseGCSE")?.value;
    const gcsV = document.getElementById("triaseGCSV")?.value;
    const gcsM = document.getElementById("triaseGCSM")?.value;

    if (spo2 !== "" && (Number(spo2) < 0 || Number(spo2) > 100)) warns.push("SpO2 harus antara 0–100%.");
    if (nyeri !== "" && (Number(nyeri) < 0 || Number(nyeri) > 10)) warns.push("Skala Nyeri harus antara 0–10.");
    if (gcsE !== "" && (Number(gcsE) < 1 || Number(gcsE) > 4)) warns.push("GCS E harus antara 1–4.");
    if (gcsV !== "" && (Number(gcsV) < 1 || Number(gcsV) > 5)) warns.push("GCS V harus antara 1–5.");
    if (gcsM !== "" && (Number(gcsM) < 1 || Number(gcsM) > 6)) warns.push("GCS M harus antara 1–6.");

    const warnEl = document.getElementById("triaseVitalWarn");
    if (warnEl) {
        if (warns.length) {
            warnEl.textContent = "⚠ " + warns.join(" ");
            warnEl.classList.remove("hidden");
        } else {
            warnEl.textContent = "";
            warnEl.classList.add("hidden");
        }
    }
    return warns;
}

function updateTriaseSuggestionFromChecklist(autoApply = true) {
    const checked = Array.from(document.querySelectorAll(".triase-crit-cb:checked"));
    const banner = document.getElementById("triaseSuggestBanner");
    if (!checked.length) {
        if (banner) {
            banner.className = "triase-suggest-pill hidden";
            banner.textContent = "";
        }
        return;
    }

    const cats = checked.map(cb => cb.dataset.cat);
    let suggested = "HIJAU";
    if (cats.includes("HITAM")) suggested = "HITAM";
    else if (cats.includes("MERAH")) suggested = "MERAH";
    else if (cats.includes("KUNING")) suggested = "KUNING";

    if (banner) {
        banner.className = `triase-suggest-pill triase-badge-${suggested.toLowerCase()}`;
        banner.textContent = `Saran Otomatis: ${suggested} (Klik untuk terapkan)`;
        banner.dataset.suggested = suggested;
    }

    if (autoApply && !window._triaseManualOverride) {
        selectTriaseCategory(suggested);
    }
}

async function loadTriaseIGD(kunjunganId) {
    window._currentTriaseData = null;
    window._triaseManualOverride = false;
    await loadTriaseKesadaranOptions();

    // Reset form
    selectTriaseCategory("");
    document.getElementById("triaseWaktu").value = formatDateSOAP();
    document.getElementById("triaseCaraDatang").value = "";
    const jkEl = document.getElementById("triaseJenisKasus");
    if (jkEl) jkEl.value = "";
    document.getElementById("triaseKondisiMasuk").value = "";
    const rjEl = document.getElementById("triaseRisikoJatuh");
    if (rjEl) rjEl.value = "Tidak";
    document.getElementById("triaseKeluhan").value = "";
    document.querySelectorAll(".triase-crit-cb").forEach(cb => cb.checked = false);
    updateTriaseSuggestionFromChecklist(false);
    document.getElementById("triaseKesadaran").value = "";
    document.getElementById("triaseGCSE").value = "";
    document.getElementById("triaseGCSV").value = "";
    document.getElementById("triaseGCSM").value = "";
    updateTriaseGCSTotal();
    document.getElementById("triaseTDSistolik").value = "";
    document.getElementById("triaseTDDiastolik").value = "";
    document.getElementById("triaseNadi").value = "";
    document.getElementById("triaseRR").value = "";
    document.getElementById("triaseSuhu").value = "";
    document.getElementById("triaseSpO2").value = "";
    document.getElementById("triaseSkalaNyeri").value = "";
    validateTriaseVitalsRange();
    const chkTrauma = document.getElementById("triaseIsTrauma");
    if (chkTrauma) chkTrauma.checked = false;
    document.getElementById("triaseTraumaFields")?.classList.add("hidden");
    const jKecEl = document.getElementById("triaseJenisKecelakaan");
    if (jKecEl) jKecEl.value = "";
    const lokEl = document.getElementById("triaseLokasiKejadian");
    if (lokEl) lokEl.value = "";
    document.getElementById("triaseWaktuKejadian").value = "";
    document.getElementById("triaseMekanismeTrauma").value = "";
    document.getElementById("triaseAlergi").value = "";
    updateTriaseBadgeUI("", "", "");

    if (!kunjunganId) return;

    try {
        const res = await fetch(`/api/rawat_darurat/triase/${kunjunganId}`);
        const json = await res.json();
        if (!res.ok || !json.success || !json.data) return;

        const d = json.data;
        window._currentTriaseData = d;
        window._triaseManualOverride = true;
        selectTriaseCategory(d.kategori_triase);
        if (d.waktu_triase) document.getElementById("triaseWaktu").value = d.waktu_triase;
        document.getElementById("triaseCaraDatang").value = d.cara_datang || "";
        if (jkEl) jkEl.value = d.jenis_kasus || "";
        document.getElementById("triaseKondisiMasuk").value = d.kondisi_masuk || "";
        if (rjEl) rjEl.value = d.risiko_jatuh || "Tidak";
        document.getElementById("triaseKeluhan").value = d.keluhan_utama || "";
        const savedKrit = Array.isArray(d.kriteria_triase) ? d.kriteria_triase : [];
        document.querySelectorAll(".triase-crit-cb").forEach(cb => {
            cb.checked = savedKrit.includes(cb.value);
        });
        updateTriaseSuggestionFromChecklist(false);
        if (d.kesadaran_fisik_id) document.getElementById("triaseKesadaran").value = d.kesadaran_fisik_id;
        document.getElementById("triaseGCSE").value = d.gcs_e ?? "";
        document.getElementById("triaseGCSV").value = d.gcs_v ?? "";
        document.getElementById("triaseGCSM").value = d.gcs_m ?? "";
        updateTriaseGCSTotal();
        document.getElementById("triaseTDSistolik").value = d.td_sistolik ?? "";
        document.getElementById("triaseTDDiastolik").value = d.td_diastolik ?? "";
        document.getElementById("triaseNadi").value = d.nadi ?? "";
        document.getElementById("triaseRR").value = d.rr ?? "";
        document.getElementById("triaseSuhu").value = d.suhu ?? "";
        document.getElementById("triaseSpO2").value = d.spo2 ?? "";
        document.getElementById("triaseSkalaNyeri").value = d.skala_nyeri ?? "";
        validateTriaseVitalsRange();
        if (chkTrauma) chkTrauma.checked = !!d.is_trauma;
        document.getElementById("triaseTraumaFields")?.classList.toggle("hidden", !d.is_trauma);
        if (jKecEl) jKecEl.value = d.jenis_kecelakaan || "";
        if (lokEl) lokEl.value = d.lokasi_kejadian || "";
        document.getElementById("triaseWaktuKejadian").value = d.waktu_kejadian || "";
        document.getElementById("triaseMekanismeTrauma").value = d.mekanisme_trauma || "";
        document.getElementById("triaseAlergi").value = d.riwayat_alergi || "";
        updateTriaseBadgeUI(d.kategori_triase, d.updated_at, d.petugas_nama);
    } catch (err) {
        console.error("loadTriaseIGD error:", err);
    }
}

document.addEventListener("click", (e) => {
    const catBtn = e.target.closest(".triase-cat-btn");
    if (catBtn && catBtn.dataset.kategori) {
        window._triaseManualOverride = true;
        selectTriaseCategory(catBtn.dataset.kategori);
        return;
    }
    const suggestPill = e.target.closest("#triaseSuggestBanner");
    if (suggestPill && suggestPill.dataset.suggested) {
        selectTriaseCategory(suggestPill.dataset.suggested);
    }
});

document.addEventListener("change", (e) => {
    if (e.target.classList.contains("triase-crit-cb")) {
        updateTriaseSuggestionFromChecklist(true);
    }
});

["triaseGCSE", "triaseGCSV", "triaseGCSM", "triaseSpO2", "triaseSkalaNyeri"].forEach(id => {
    document.getElementById(id)?.addEventListener("input", () => {
        updateTriaseGCSTotal();
        validateTriaseVitalsRange();
    });
});

document.getElementById("triaseIsTrauma")?.addEventListener("change", (e) => {
    document.getElementById("triaseTraumaFields")?.classList.toggle("hidden", !e.target.checked);
    if (typeof window.evaluateSuratKronologiTrigger === "function") {
        window.evaluateSuratKronologiTrigger();
    }
});

document.getElementById("btnSimpanTriase")?.addEventListener("click", async () => {
    if (!currentKunjunganID) {
        Swal.fire("Info", "Pilih kunjungan pasien terlebih dahulu.", "info");
        return;
    }
    const kategori = document.getElementById("triaseKategori").value;
    if (!kategori) {
        Swal.fire("Kategori Triase Wajib", "Pilih kategori kegawatan (Merah / Kuning / Hijau / Hitam).", "warning");
        return;
    }
    const keluhan = document.getElementById("triaseKeluhan").value.trim();
    const kriteriaList = Array.from(document.querySelectorAll(".triase-crit-cb:checked")).map(cb => cb.value);
    if (!keluhan && !kriteriaList.length) {
        Swal.fire("Data Awal Wajib", "Isi Keluhan Utama Singkat atau centang minimal satu Kriteria Klinis.", "warning");
        return;
    }
    const rangeWarns = validateTriaseVitalsRange();
    if (rangeWarns.length) {
        Swal.fire("Periksa Input Tanda Vital", rangeWarns.join(" "), "warning");
        return;
    }

    const kesSel = document.getElementById("triaseKesadaran");
    const payload = {
        kunjungan_id: currentKunjunganID,
        pasien_id: currentPasienMeta?.pasien_id || null,
        kategori_triase: kategori,
        waktu_triase: document.getElementById("triaseWaktu").value || null,
        cara_datang: document.getElementById("triaseCaraDatang").value,
        jenis_kasus: document.getElementById("triaseJenisKasus")?.value || "",
        kondisi_masuk: document.getElementById("triaseKondisiMasuk").value.trim(),
        risiko_jatuh: document.getElementById("triaseRisikoJatuh")?.value || "Tidak",
        keluhan_utama: keluhan,
        kriteria_triase: kriteriaList,
        kesadaran_fisik_id: kesSel.value || null,
        kesadaran_nama: kesSel.value ? (kesSel.options[kesSel.selectedIndex]?.text || "") : "",
        gcs_e: document.getElementById("triaseGCSE").value || null,
        gcs_v: document.getElementById("triaseGCSV").value || null,
        gcs_m: document.getElementById("triaseGCSM").value || null,
        td_sistolik: document.getElementById("triaseTDSistolik").value || null,
        td_diastolik: document.getElementById("triaseTDDiastolik").value || null,
        nadi: document.getElementById("triaseNadi").value || null,
        rr: document.getElementById("triaseRR").value || null,
        suhu: document.getElementById("triaseSuhu").value || null,
        spo2: document.getElementById("triaseSpO2").value || null,
        skala_nyeri: document.getElementById("triaseSkalaNyeri").value || null,
        is_trauma: !!document.getElementById("triaseIsTrauma")?.checked,
        jenis_kecelakaan: document.getElementById("triaseJenisKecelakaan")?.value || "",
        lokasi_kejadian: document.getElementById("triaseLokasiKejadian")?.value.trim() || "",
        waktu_kejadian: document.getElementById("triaseWaktuKejadian").value || null,
        mekanisme_trauma: document.getElementById("triaseMekanismeTrauma").value.trim(),
        riwayat_alergi: document.getElementById("triaseAlergi").value.trim(),
    };

    const btn = document.getElementById("btnSimpanTriase");
    btn.disabled = true;
    btn.textContent = "Menyimpan...";
    try {
        const res = await fetch("/api/rawat_darurat/triase/upsert", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
            Swal.fire("Gagal", json.message || "Gagal menyimpan triase", "error");
            return;
        }
        window._currentTriaseData = payload;
        const nowStr = new Date().toLocaleString("id-ID", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
        updateTriaseBadgeUI(kategori, nowStr, "Petugas IGD");
        loadPasien();
        Swal.fire({ icon: "success", title: "Triase Tersimpan", text: `Kategori ${kategori} berhasil disimpan dan disinkronkan ke Daftar Pasien & CPPT.`, timer: 1600, showConfirmButton: false });
    } catch (err) {
        console.error("saveTriase error:", err);
        Swal.fire("Error", "Terjadi kesalahan jaringan", "error");
    } finally {
        btn.disabled = false;
        btn.textContent = "💾 Simpan Triase";
    }
});

// ============================================================
// ASESMEN AWAL KEPERAWATAN & MEDIS IGD (TERINTEGRASI TRIASE)
// ============================================================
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

        renderAAKhususSummary(a.jenis_asesmen || [], a.data_khusus || {});
    } catch (err) {
        console.error("loadAsesmenAwalTab error:", err);
    }
}

const AA_KHUSUS_SECTIONS = {
    NEONATUS: "aaSecNeonatus",
    ANAK: "aaSecAnak",
    MATERNITAS: "aaSecMaternitas",
    GERIATRI: "aaSecGeriatri",
    PENYAKIT_MENULAR: "aaSecMenular",
    TERMINAL: "aaSecTerminal",
};

function syncAAKhususVisibility() {
    const selected = Array.from(document.querySelectorAll(".aa-jenis-cb:checked")).map(cb => cb.value);
    Object.entries(AA_KHUSUS_SECTIONS).forEach(([key, secId]) => {
        document.getElementById(secId)?.classList.toggle("hidden", !selected.includes(key));
    });
}

function detectAAJenisFromContext(pasien) {
    const detected = [];
    const hintParts = [];

    if (pasien?.tanggal_lahir && pasien.tanggal_lahir !== "-") {
        const dob = new Date(pasien.tanggal_lahir);
        if (!isNaN(dob.getTime())) {
            const now = new Date();
            const diffDays = Math.floor((now - dob) / (1000 * 60 * 60 * 24));
            const ageYears = diffDays / 365.25;
            if (diffDays <= 28) {
                detected.push("NEONATUS");
                hintParts.push(`Neonatus (${diffDays} hari)`);
            } else if (ageYears < 18) {
                detected.push("ANAK");
                hintParts.push(`Anak (${Math.floor(ageYears)} thn)`);
            } else if (ageYears >= 60) {
                detected.push("GERIATRI");
                hintParts.push(`Geriatri (${Math.floor(ageYears)} thn)`);
            }
        }
    }

    if (window._currentTriaseData?.jenis_kasus === "Obsgyn") {
        detected.push("MATERNITAS");
        hintParts.push("Triase: Obsgyn");
    }

    const hintEl = document.getElementById("aaAutoDetectHint");
    if (hintEl) {
        if (hintParts.length) {
            hintEl.textContent = `Auto-deteksi: ${hintParts.join(" • ")}`;
            hintEl.classList.remove("hidden");
        } else {
            hintEl.textContent = "";
            hintEl.classList.add("hidden");
        }
    }
    return detected;
}

function populateAAKhususFields(jenisList = [], dataKhusus = {}) {
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v ?? ""; };
    const jenisSet = new Set(Array.isArray(jenisList) ? jenisList : []);
    document.querySelectorAll(".aa-jenis-cb").forEach(cb => {
        cb.checked = jenisSet.has(cb.value);
    });

    const neo = dataKhusus.neonatus || {};
    set("aa_neo_gestasi", neo.gestasi);
    set("aa_neo_cara_lahir", neo.cara_lahir);
    set("aa_neo_apgar", neo.apgar);
    set("aa_neo_bb_lahir", neo.bb_lahir);
    set("aa_neo_ketuban", neo.ketuban);
    set("aa_neo_refleks", neo.refleks);
    set("aa_neo_tali_pusat", neo.tali_pusat);
    set("aa_neo_ikterus", neo.ikterus);

    const anak = dataKhusus.anak || {};
    set("aa_anak_imunisasi", anak.imunisasi);
    set("aa_anak_wali", anak.wali);
    set("aa_anak_tumbang", anak.tumbang);
    set("aa_anak_gizi", anak.gizi);

    const mat = dataKhusus.maternitas || {};
    set("aa_mat_gpa", mat.gpa);
    set("aa_mat_hpht", mat.hpht);
    set("aa_mat_uk", mat.uk);
    set("aa_mat_tfu_djj", mat.tfu_djj);
    set("aa_mat_his", mat.his);
    set("aa_mat_ketuban", mat.ketuban);
    set("aa_mat_vt", mat.vt);

    const ger = dataKhusus.geriatri || {};
    set("aa_ger_adl", ger.adl);
    set("aa_ger_kognitif", ger.kognitif);
    set("aa_ger_polifarmasi", ger.polifarmasi);
    set("aa_ger_caregiver", ger.caregiver);

    const men = dataKhusus.menular || {};
    set("aa_men_gejala", men.gejala);
    set("aa_men_kontak", men.kontak);
    set("aa_men_isolasi", men.isolasi);
    set("aa_men_ruang", men.ruang);

    const term = dataKhusus.terminal || {};
    set("aa_term_gejala", term.gejala);
    set("aa_term_dnr", term.dnr);
    set("aa_term_spiritual", term.spiritual);
    set("aa_term_keluarga", term.keluarga);

    syncAAKhususVisibility();
}

function collectAAKhususPayload() {
    const val = (id) => document.getElementById(id)?.value?.trim() || "";
    const jenis_asesmen = Array.from(document.querySelectorAll(".aa-jenis-cb:checked")).map(cb => cb.value);
    const data_khusus = {};

    if (jenis_asesmen.includes("NEONATUS")) {
        data_khusus.neonatus = {
            gestasi: val("aa_neo_gestasi"), cara_lahir: val("aa_neo_cara_lahir"), apgar: val("aa_neo_apgar"),
            bb_lahir: val("aa_neo_bb_lahir"), ketuban: val("aa_neo_ketuban"), refleks: val("aa_neo_refleks"),
            tali_pusat: val("aa_neo_tali_pusat"), ikterus: val("aa_neo_ikterus"),
        };
    }
    if (jenis_asesmen.includes("ANAK")) {
        data_khusus.anak = {
            imunisasi: val("aa_anak_imunisasi"), wali: val("aa_anak_wali"),
            tumbang: val("aa_anak_tumbang"), gizi: val("aa_anak_gizi"),
        };
    }
    if (jenis_asesmen.includes("MATERNITAS")) {
        data_khusus.maternitas = {
            gpa: val("aa_mat_gpa"), hpht: val("aa_mat_hpht"), uk: val("aa_mat_uk"),
            tfu_djj: val("aa_mat_tfu_djj"), his: val("aa_mat_his"), ketuban: val("aa_mat_ketuban"), vt: val("aa_mat_vt"),
        };
    }
    if (jenis_asesmen.includes("GERIATRI")) {
        data_khusus.geriatri = {
            adl: val("aa_ger_adl"), kognitif: val("aa_ger_kognitif"),
            polifarmasi: val("aa_ger_polifarmasi"), caregiver: val("aa_ger_caregiver"),
        };
    }
    if (jenis_asesmen.includes("PENYAKIT_MENULAR")) {
        data_khusus.menular = {
            gejala: val("aa_men_gejala"), kontak: val("aa_men_kontak"),
            isolasi: val("aa_men_isolasi"), ruang: val("aa_men_ruang"),
        };
    }
    if (jenis_asesmen.includes("TERMINAL")) {
        data_khusus.terminal = {
            gejala: val("aa_term_gejala"), dnr: val("aa_term_dnr"),
            spiritual: val("aa_term_spiritual"), keluarga: val("aa_term_keluarga"),
        };
    }
    return { jenis_asesmen, data_khusus };
}

function renderAAKhususSummary(jenisList = [], dataKhusus = {}) {
    const wrap = document.getElementById("aaSumKhususWrap");
    const grid = document.getElementById("aaSumKhususGrid");
    if (!wrap || !grid) return;

    const jenis = Array.isArray(jenisList) ? jenisList : [];
    if (!jenis.length) {
        wrap.classList.add("hidden");
        grid.innerHTML = "";
        return;
    }

    const blocks = [];
    if (jenis.includes("NEONATUS") && dataKhusus.neonatus) {
        const d = dataKhusus.neonatus;
        blocks.push({ title: "Neonatus (0–28 Hari)", text: `Gestasi: ${d.gestasi || "-"} mgg | Lahir: ${d.cara_lahir || "-"} | APGAR: ${d.apgar || "-"} | BB Lahir: ${d.bb_lahir || "-"} gr | Refleks: ${d.refleks || "-"} | Ikterus: ${d.ikterus || "-"}` });
    }
    if (jenis.includes("ANAK") && dataKhusus.anak) {
        const d = dataKhusus.anak;
        blocks.push({ title: "Anak (< 18 Tahun)", text: `Imunisasi: ${d.imunisasi || "-"} | Wali: ${d.wali || "-"} | Tumbuh Kembang: ${d.tumbang || "-"} | Gizi: ${d.gizi || "-"}` });
    }
    if (jenis.includes("MATERNITAS") && dataKhusus.maternitas) {
        const d = dataKhusus.maternitas;
        blocks.push({ title: "Maternitas / Obstetri", text: `${d.gpa || "-"} | UK: ${d.uk || "-"} mgg | ${d.tfu_djj || "-"} | His: ${d.his || "-"} | Ketuban: ${d.ketuban || "-"} | VT: ${d.vt || "-"}` });
    }
    if (jenis.includes("GERIATRI") && dataKhusus.geriatri) {
        const d = dataKhusus.geriatri;
        blocks.push({ title: "Geriatri (≥ 60 Tahun)", text: `ADL: ${d.adl || "-"} | Kognitif: ${d.kognitif || "-"} | Polifarmasi: ${d.polifarmasi || "-"} | Caregiver: ${d.caregiver || "-"}` });
    }
    if (jenis.includes("PENYAKIT_MENULAR") && dataKhusus.menular) {
        const d = dataKhusus.menular;
        blocks.push({ title: "Penyakit Menular", text: `Gejala: ${d.gejala || "-"} | Kontak: ${d.kontak || "-"} | Isolasi: ${d.isolasi || "-"} | Ruang: ${d.ruang || "-"}` });
    }
    if (jenis.includes("TERMINAL") && dataKhusus.terminal) {
        const d = dataKhusus.terminal;
        blocks.push({ title: "Pasien Terminal", text: `Gejala: ${d.gejala || "-"} | DNR: ${d.dnr || "-"} | Spiritual: ${d.spiritual || "-"} | Keluarga: ${d.keluarga || "-"}` });
    }

    if (!blocks.length) {
        wrap.classList.add("hidden");
        grid.innerHTML = "";
        return;
    }

    grid.innerHTML = blocks.map(b => `
        <div class="resume-field">
            <label>${b.title}</label>
            <div class="resume-text-content">${b.text}</div>
        </div>
    `).join("");
    wrap.classList.remove("hidden");
}

document.addEventListener("change", (e) => {
    if (e.target.classList.contains("aa-jenis-cb")) {
        syncAAKhususVisibility();
    }
});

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

function applyTriaseToAsesmenModal({ forceOverwrite = false } = {}) {
    const tr = window._currentTriaseData;
    if (!tr) return false;

    const setIf = (id, v) => {
        const el = document.getElementById(id);
        if (!el || v === null || v === undefined || String(v).trim() === "") return;
        if (forceOverwrite || !String(el.value || "").trim()) {
            el.value = v;
        }
    };

    setIf("aa_keluhan_utama", tr.keluhan_utama);
    if (tr.riwayat_alergi) {
        const alSel = document.getElementById("aa_riwayat_alergi");
        if (alSel && (forceOverwrite || alSel.value === "Tidak")) alSel.value = "Ya";
        setIf("aa_detail_alergi", tr.riwayat_alergi);
    }

    const rpsParts = [];
    if (tr.cara_datang) rpsParts.push(`Cara datang: ${tr.cara_datang}`);
    if (tr.jenis_kasus) rpsParts.push(`Jenis kasus: ${tr.jenis_kasus}`);
    if (tr.kondisi_masuk) rpsParts.push(`Kondisi masuk: ${tr.kondisi_masuk}`);
    if (tr.is_trauma) {
        const traumaInfo = [tr.jenis_kecelakaan, tr.lokasi_kejadian, tr.mekanisme_trauma].filter(Boolean).join(" — ");
        if (traumaInfo) rpsParts.push(`Trauma: ${traumaInfo}`);
    }
    if (rpsParts.length) setIf("aa_rps", rpsParts.join(". "));

    setIf("aa_kesadaran", tr.kesadaran_nama);
    if (tr.gcs_e || tr.gcs_v || tr.gcs_m) {
        const gcsStr = `E${tr.gcs_e || "-"} V${tr.gcs_v || "-"} M${tr.gcs_m || "-"}`;
        setIf("aa_gcs", gcsStr);
    }
    setIf("aa_td_sistolik", tr.td_sistolik);
    setIf("aa_td_diastolik", tr.td_diastolik);
    setIf("aa_nadi", tr.nadi);
    setIf("aa_rr", tr.rr);
    setIf("aa_suhu", tr.suhu);
    setIf("aa_spo2", tr.spo2);

    if (tr.skala_nyeri !== null && tr.skala_nyeri !== undefined && tr.skala_nyeri !== "") {
        const s = Number(tr.skala_nyeri) || 0;
        if (s > 0 && (forceOverwrite || Number(document.getElementById("aa_skala_nyeri")?.value || 0) === 0)) {
            setNyeriScore(s, true);
        }
    }

    if (tr.risiko_jatuh === "Ya") {
        const rjEl = document.getElementById("aa_risiko_jatuh");
        if (rjEl && (forceOverwrite || rjEl.value === "Tidak Berisiko")) {
            rjEl.value = "Risiko Tinggi";
        }
    }
    return true;
}

let _aaPpaLoaded = false;

async function ensureAAPpaDropdowns(defaultPerawat = "", defaultDokter = "") {
    const selPerawat = document.getElementById("aa_perawat_nama");
    const selDokter = document.getElementById("aa_dokter_nama");
    if (!selPerawat || !selDokter) return;

    if (!_aaPpaLoaded) {
        try {
            const res = await fetch("/api/soap/master/ppa");
            const list = await res.json();
            if (Array.isArray(list)) {
                const perawatList = list.filter(x => /perawat|bidan/i.test(x.profesi || ""));
                const dokterList = list.filter(x => /dokter/i.test(x.profesi || ""));

                selPerawat.innerHTML = `<option value="">-- Pilih Perawat --</option>` +
                    perawatList.map(x => `<option value="${escRwy(x.nama_lengkap)}">${escRwy(x.nama_lengkap)}</option>`).join("");
                selDokter.innerHTML = `<option value="">-- Pilih Dokter DPJP --</option>` +
                    dokterList.map(x => `<option value="${escRwy(x.nama_lengkap)}">${escRwy(x.nama_lengkap)}</option>`).join("");
                _aaPpaLoaded = true;
            }
        } catch (e) {
            console.error("Gagal memuat master PPA:", e);
        }
    }

    const matchSelectVal = (sel, targetVal) => {
        const valTrim = (targetVal || "").trim();
        if (!valTrim) {
            sel.value = "";
            return;
        }
        const norm = (s) => s.toLowerCase().replace(/^dr\.?\s+/i, "").trim();
        const tNorm = norm(valTrim);
        const found = Array.from(sel.options).find(opt =>
            opt.value && (opt.value.toLowerCase() === valTrim.toLowerCase() || norm(opt.value) === tNorm)
        );
        if (found) {
            sel.value = found.value;
        } else {
            const opt = document.createElement("option");
            opt.value = valTrim;
            opt.textContent = valTrim;
            sel.appendChild(opt);
            sel.value = valTrim;
        }
    };

    matchSelectVal(selPerawat, defaultPerawat);
    matchSelectVal(selDokter, defaultDokter);
}

async function openAsesmenAwalModal() {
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
    await ensureAAPpaDropdowns(a.perawat_nama || "", a.dokter_nama || p.nama_dokter || "");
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

    if (!_aaContext.exists) {
        const autoJenis = detectAAJenisFromContext(p);
        populateAAKhususFields(autoJenis, {});
        applyTriaseToAsesmenModal({ forceOverwrite: false });
    } else {
        detectAAJenisFromContext(p);
        populateAAKhususFields(a.jenis_asesmen || [], a.data_khusus || {});
    }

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
        ...collectAAKhususPayload(),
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
        Swal.fire({
            icon: "success",
            title: "Berhasil Disimpan",
            text: "Asesmen Awal Rawat Darurat berhasil disimpan.",
            timer: 1800,
            showConfirmButton: false,
            didOpen: () => { const c = document.querySelector(".swal2-container"); if (c) c.style.zIndex = "99999"; }
        });
        return true;
    } catch (err) {
        console.error("saveAsesmenAwal error:", err);
        Swal.fire({
            icon: "error",
            title: "Gagal Menyimpan",
            text: "Terjadi kesalahan saat menyimpan Asesmen Awal.",
            didOpen: () => { const c = document.querySelector(".swal2-container"); if (c) c.style.zIndex = "99999"; }
        });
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

document.getElementById("btnTarikTriaseAsesmen")?.addEventListener("click", () => {
    if (!window._currentTriaseData) {
        Swal.fire({ icon: "info", title: "Belum Ada Triase", text: "Silakan isi dan simpan Triase terlebih dahulu.", didOpen: () => { const c = document.querySelector(".swal2-container"); if (c) c.style.zIndex = "99999"; } });
        return;
    }
    applyTriaseToAsesmenModal({ forceOverwrite: true });
    Swal.fire({ icon: "success", title: "Data Triase Ditarik", text: "Keluhan, tanda vital, nyeri, alergi, dan risiko jatuh dari Triase telah diisikan.", timer: 1400, showConfirmButton: false, didOpen: () => { const c = document.querySelector(".swal2-container"); if (c) c.style.zIndex = "99999"; } });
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

// ============================================================
// CPPT / TAMBAH SOAP MODAL ENHANCEMENTS (STANDAR RAWAT JALAN)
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
        (typeof diagnosa10List !== "undefined" && diagnosa10List.length > 0) ||
        (typeof diagnosa9List !== "undefined" && diagnosa9List.length > 0)
    );
    setSOAPBadge("badgeSecA", aFilled, "Opsional");

    const pFilled = (
        val("inputInstruksiEdukasi") !== "" ||
        (typeof resepList !== "undefined" && resepList.length > 0) ||
        (typeof orderLabList !== "undefined" && orderLabList.length > 0) ||
        (typeof orderPaList !== "undefined" && orderPaList.length > 0) ||
        (typeof orderRadList !== "undefined" && orderRadList.length > 0)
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

document.getElementById("popupSOAPBody")?.addEventListener("input", updateSOAPSectionBadges);
document.getElementById("popupSOAPBody")?.addEventListener("change", updateSOAPSectionBadges);
document.getElementById("chkVerifDokter")?.addEventListener("change", syncSOAPVerifStyles);
document.getElementById("chkVerifPerawat")?.addEventListener("change", syncSOAPVerifStyles);

document.addEventListener("click", (e) => {
    const toggle = e.target.closest("#popupSOAP .toggle-section");
    if (toggle) {
        const sec = toggle.closest(".form-section.collapsible");
        if (sec) sec.classList.toggle("active");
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

    if (e.target.id === "btnSoapModalExpandAll") {
        document.querySelectorAll("#popupSOAP .form-section.collapsible").forEach((s) => s.classList.add("active"));
        return;
    }

    if (e.target.id === "btnSoapModalCollapseAll") {
        document.querySelectorAll("#popupSOAP .form-section.collapsible").forEach((s) => s.classList.remove("active"));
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

// ============================================================
// MODAL TABEL DAFTAR TINDAKAN IGD (FILTER + PAGINATION + PICK ✔)
// ============================================================
(function initRDTindakanModalPicker() {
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
            const res = await fetch(`/api/rawat_darurat/tarif?kunjungan_id=${currentKunjunganID}&q=`);
            allTindakan = await res.json();
            renderModal();
            document.getElementById("tindakanColFilterNama")?.focus();
        } catch (err) {
            console.error("load tindakan modal error:", err);
            if (tbody) tbody.innerHTML = `<tr><td colspan="3" style="text-align:center; color:#dc2626; padding:18px;">Gagal memuat daftar tindakan.</td></tr>`;
        }
    });

    document.getElementById("btnCloseModalTindakan")?.addEventListener("click", () => modal.classList.add("hidden"));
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
// PAKET PEMERIKSAAN IGD
// ============================================================
(function initRDPaketApply() {
    const selPaket = document.getElementById("selectPaketKunjungan");
    const btnApply = document.getElementById("btnApplyPaketKunjungan");
    if (!selPaket || !btnApply) return;

    async function loadRDPakets() {
        if (!currentKunjunganID) return;
        try {
            const res = await fetch(`/api/klinik/paket/list?kunjungan_id=${currentKunjunganID}`);
            const json = await res.json();
            if (!json.success) return;
            const list = json.data || [];
            selPaket.innerHTML = `<option value="">-- Pilih Paket Pemeriksaan (${list.length}) --</option>` +
                list.map(p => `<option value="${p.paket_id}">${p.nama_paket} (Rp ${Number(p.harga_paket || 0).toLocaleString("id-ID")})</option>`).join("");
        } catch (err) {
            console.error("loadRDPakets error:", err);
        }
    }

    document.addEventListener("click", (e) => {
        if (e.target.closest('[data-tab="tabTindakan"]') || e.target.closest(".btn-periksa")) {
            setTimeout(loadRDPakets, 80);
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

// ============================================================
// INPUT BHP & BMHP RUANGAN (FEFO) + MODAL BAHAN MEDIS + RIWAYAT
// ============================================================
(function initRDBmhpModule() {
    const searchInput = document.getElementById("bmhpSearchInput");
    const dropdown = document.getElementById("bmhpSearchDropdown");
    const stokDisplay = document.getElementById("bmhpStokDisplay");
    const qtyInput = document.getElementById("bmhpQtyInput");
    const statusSelect = document.getElementById("bmhpStatusTagih");
    const btnTambah = document.getElementById("btnTambahBmhp");
    const tbodyDraft = document.getElementById("bmhpTableBody");
    const totalBiayaEl = document.getElementById("bmhpTotalBiaya");
    const btnSimpan = document.getElementById("btnSimpanBmhp");
    const tbodyRiwayat = document.getElementById("bmhpRiwayatBody");
    const modalEl = document.getElementById("modalPilihBmhp");

    if (!searchInput || !tbodyDraft) return;

    let selectedItem = null;
    let draftRows = [];
    let riwayatRows = [];
    let modalItems = [];
    let modalPage = 1;
    let currentRuanganID = null;

    const escapeHtml = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
    }[c]));
    const fmtRp = (v) => Number(v || 0).toLocaleString("id-ID", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

    async function fetchBmhp(keyword = "") {
        if (!currentKunjunganID) return [];
        const params = new URLSearchParams({ kunjungan_id: currentKunjunganID, q: keyword });
        const res = await fetch(`/api/obat/search_bmhp?${params.toString()}`);
        const json = await res.json();
        if (!res.ok || !json.success) throw new Error(json.message || "Gagal mengambil stok BHP/BMHP.");
        currentRuanganID = json.ruangan_id;
        return json.data || [];
    }

    async function fetchHargaBmhp(obatId, qty) {
        const params = new URLSearchParams({ obat_id: obatId, kunjungan_id: currentKunjunganID, qty });
        const res = await fetch(`/api/obat/hitung_harga_bmhp?${params.toString()}`);
        const json = await res.json();
        if (!res.ok || !json.success) throw new Error(json.message || "Gagal menghitung harga BHP/BMHP.");
        return json;
    }

    function renderDraft() {
        if (!draftRows.length) {
            tbodyDraft.innerHTML = `<tr><td colspan="9" class="bmhp-empty-row">Belum ada BHP / BMHP yang diinput untuk kunjungan ini.</td></tr>`;
            if (totalBiayaEl) totalBiayaEl.textContent = "Rp 0";
            return;
        }
        let total = 0;
        tbodyDraft.innerHTML = draftRows.map((row, idx) => {
            const sub = row.status === "PAKET" ? 0 : Number(row.subtotal || 0);
            total += sub;
            return `
                <tr>
                    <td>${idx + 1}</td>
                    <td><strong>${escapeHtml(row.nama)}</strong></td>
                    <td>${Number(row.stok || 0)}</td>
                    <td><input type="number" class="bmhp-draft-qty" data-idx="${idx}" min="1" value="${row.qty}" style="width:65px; height:28px; padding:0 6px; border:1px solid #cbd5e1; border-radius:6px;"></td>
                    <td>${escapeHtml(row.satuan || "-")}</td>
                    <td>Rp ${fmtRp(row.harga)}</td>
                    <td><strong>Rp ${fmtRp(sub)}</strong></td>
                    <td>${row.status === "PAKET" ? "Include Paket" : "Ditagihkan"}</td>
                    <td style="text-align:center;"><button type="button" class="btn-del-row bmhp-draft-del" data-idx="${idx}">🗑</button></td>
                </tr>
            `;
        }).join("");
        if (totalBiayaEl) totalBiayaEl.textContent = `Rp ${fmtRp(total)}`;
    }

    async function addBmhpItem(item, qtyVal) {
        const qty = Math.max(1, Number(qtyVal || 1));
        if (Number(item.stok || 0) < qty) {
            Swal.fire("Stok Tidak Cukup", `Stok tersedia: ${item.stok || 0}`, "warning");
            return;
        }
        const hargaData = await fetchHargaBmhp(item.id || item.obat_id, qty);
        draftRows.push({
            id: item.id || item.obat_id,
            nama: item.nama || item.obat_nama,
            stok: item.stok || 0,
            satuan: item.satuan || item.satuan_kecil || "-",
            qty,
            harga: Number(hargaData.harga_satuan || item.harga || 0),
            subtotal: Number(hargaData.subtotal || 0),
            status: statusSelect?.value || "TAGIH",
        });
        renderDraft();
        selectedItem = null;
        searchInput.value = "";
        if (stokDisplay) stokDisplay.value = "";
        if (qtyInput) qtyInput.value = "1";
    }

    let searchTimer = null;
    searchInput.addEventListener("input", () => {
        clearTimeout(searchTimer);
        const kw = searchInput.value.trim();
        selectedItem = null;
        if (kw.length < 2) {
            dropdown?.classList.add("hidden");
            return;
        }
        searchTimer = setTimeout(async () => {
            try {
                const items = await fetchBmhp(kw);
                if (!dropdown) return;
                if (!items.length) {
                    dropdown.innerHTML = `<div class="bmhp-dd-item"><span>Tidak ditemukan</span></div>`;
                } else {
                    dropdown.innerHTML = items.map((it, i) => `
                        <div class="bmhp-dd-item" data-idx="${i}">
                            <div>
                                <strong>${escapeHtml(it.nama || it.obat_nama)}</strong>
                                <div style="font-size:11px; color:#64748b;">Stok: ${it.stok || 0} ${escapeHtml(it.satuan || "")}</div>
                            </div>
                            <span class="bmhp-dd-fefo">ED: ${escapeHtml(it.expired_date || "-")}</span>
                        </div>
                    `).join("");
                    dropdown._items = items;
                }
                dropdown.classList.remove("hidden");
            } catch (err) {
                console.error("BMHP search error:", err);
            }
        }, 250);
    });

    dropdown?.addEventListener("click", (e) => {
        const row = e.target.closest(".bmhp-dd-item[data-idx]");
        if (!row || !dropdown._items) return;
        const item = dropdown._items[Number(row.dataset.idx)];
        if (!item) return;
        selectedItem = item;
        searchInput.value = item.nama || item.obat_nama || "";
        if (stokDisplay) stokDisplay.value = item.stok ?? 0;
        dropdown.classList.add("hidden");
        qtyInput?.focus();
    });

    btnTambah?.addEventListener("click", async () => {
        if (!selectedItem) {
            Swal.fire("Pilih BMHP", "Pilih item BHP/BMHP dari pencarian atau Daftar Bahan Medis.", "warning");
            return;
        }
        try {
            await addBmhpItem(selectedItem, qtyInput?.value || 1);
        } catch (err) {
            Swal.fire("Error", err.message, "error");
        }
    });

    tbodyDraft.addEventListener("change", async (e) => {
        const inp = e.target.closest(".bmhp-draft-qty");
        if (!inp) return;
        const idx = Number(inp.dataset.idx);
        const qty = Math.max(1, Number(inp.value || 1));
        const row = draftRows[idx];
        if (!row) return;
        try {
            const h = await fetchHargaBmhp(row.id, qty);
            row.qty = qty;
            row.harga = Number(h.harga_satuan || row.harga);
            row.subtotal = Number(h.subtotal || row.harga * qty);
            renderDraft();
        } catch (err) {
            Swal.fire("Error", err.message, "error");
        }
    });

    tbodyDraft.addEventListener("click", (e) => {
        const del = e.target.closest(".bmhp-draft-del");
        if (!del) return;
        draftRows.splice(Number(del.dataset.idx), 1);
        renderDraft();
    });

    document.querySelectorAll(".bmhp-item-chip").forEach(chip => {
        chip.addEventListener("click", () => {
            searchInput.value = chip.dataset.kode || "";
            searchInput.dispatchEvent(new Event("input"));
            searchInput.focus();
        });
    });

    // Modal Daftar Bahan Medis
    function renderBmhpModal() {
        const tbody = document.getElementById("bmhpModalTableBody");
        const countInfo = document.getElementById("bmhpModalCountInfo");
        const pagEl = document.getElementById("bmhpModalPagination");
        if (!tbody) return;

        const kw = (document.getElementById("bmhpColFilterNama")?.value || "").trim().toLowerCase();
        const sat = document.getElementById("bmhpColFilterSatuan")?.value || "";
        const sum = document.getElementById("bmhpColFilterSumber")?.value || "";
        const pageSize = Number(document.getElementById("bmhpModalPageSize")?.value || 10);

        const filtered = modalItems.filter(it => {
            const nama = (it.nama || it.obat_nama || "").toLowerCase();
            const kode = (it.kode || it.obat_kode || "").toLowerCase();
            if (kw && !nama.includes(kw) && !kode.includes(kw)) return false;
            if (sat && (it.satuan || it.satuan_kecil || "") !== sat) return false;
            if (sum && (it.sumber_dana || "") !== sum) return false;
            return true;
        });

        const total = filtered.length;
        const totalPages = Math.max(1, Math.ceil(total / pageSize));
        if (modalPage > totalPages) modalPage = totalPages;
        const startIdx = (modalPage - 1) * pageSize;
        const slice = filtered.slice(startIdx, startIdx + pageSize);

        if (countInfo) {
            countInfo.textContent = total
                ? `Menampilkan ${startIdx + 1}-${Math.min(startIdx + pageSize, total)} dari ${total} hasil.`
                : "Menampilkan 0 hasil.";
        }

        tbody.innerHTML = slice.length
            ? slice.map((it, idx) => `
                <tr>
                    <td style="text-align:center;"><button type="button" class="bmhp-pick-check bmhp-modal-pick" data-idx="${startIdx + idx}">✔</button></td>
                    <td><strong>${escapeHtml(it.nama || it.obat_nama)}</strong></td>
                    <td>${escapeHtml(it.satuan || it.satuan_kecil || "-")}</td>
                    <td>${escapeHtml(it.sumber_dana || "-")}</td>
                    <td style="text-align:right; font-weight:700;">${Number(it.stok || 0)}</td>
                </tr>
            `).join("")
            : `<tr><td colspan="5" style="text-align:center; padding:20px; color:#64748B;">Bahan medis tidak ditemukan.</td></tr>`;
        tbody._filtered = filtered;

        if (pagEl) {
            let pgHtml = `<button type="button" class="bmhp-pg-btn" data-pg="${modalPage - 1}" ${modalPage <= 1 ? "disabled" : ""}>‹</button>`;
            for (let p = 1; p <= totalPages; p++) {
                pgHtml += `<button type="button" class="bmhp-pg-btn ${p === modalPage ? "active" : ""}" data-pg="${p}">${p}</button>`;
            }
            pgHtml += `<button type="button" class="bmhp-pg-btn" data-pg="${modalPage + 1}" ${modalPage >= totalPages ? "disabled" : ""}>›</button>`;
            pagEl.innerHTML = pgHtml;
        }
    }

    document.getElementById("btnOpenModalBmhp")?.addEventListener("click", async () => {
        if (!currentKunjunganID) {
            Swal.fire("Info", "Pilih kunjungan pasien terlebih dahulu.", "info");
            return;
        }
        modalEl?.classList.remove("hidden");
        const tbody = document.getElementById("bmhpModalTableBody");
        if (tbody) tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:18px;">Memuat bahan medis...</td></tr>`;
        try {
            modalItems = await fetchBmhp("__ALL__");
            const satSel = document.getElementById("bmhpColFilterSatuan");
            const sumSel = document.getElementById("bmhpColFilterSumber");
            if (satSel) {
                const sats = [...new Set(modalItems.map(i => i.satuan || i.satuan_kecil).filter(Boolean))];
                satSel.innerHTML = `<option value="">- Pilih -</option>` + sats.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
            }
            if (sumSel) {
                const sums = [...new Set(modalItems.map(i => i.sumber_dana).filter(Boolean))];
                sumSel.innerHTML = `<option value="">- Pilih -</option>` + sums.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
            }
            modalPage = 1;
            renderBmhpModal();
        } catch (err) {
            if (tbody) tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:#dc2626; padding:18px;">${escapeHtml(err.message)}</td></tr>`;
        }
    });

    document.getElementById("btnCloseModalBmhp")?.addEventListener("click", () => modalEl?.classList.add("hidden"));
    ["bmhpColFilterNama", "bmhpColFilterSatuan", "bmhpColFilterSumber", "bmhpModalPageSize"].forEach(id => {
        document.getElementById(id)?.addEventListener(id === "bmhpColFilterNama" ? "input" : "change", () => {
            modalPage = 1;
            renderBmhpModal();
        });
    });
    document.getElementById("bmhpModalPagination")?.addEventListener("click", (e) => {
        const btn = e.target.closest(".bmhp-pg-btn[data-pg]");
        if (!btn || btn.disabled) return;
        modalPage = Number(btn.dataset.pg);
        renderBmhpModal();
    });
    document.getElementById("bmhpModalTableBody")?.addEventListener("click", async (e) => {
        const pick = e.target.closest(".bmhp-modal-pick");
        const tbody = document.getElementById("bmhpModalTableBody");
        if (!pick || !tbody?._filtered) return;
        const item = tbody._filtered[Number(pick.dataset.idx)];
        if (!item) return;
        modalEl?.classList.add("hidden");
        try {
            await addBmhpItem(item, 1);
        } catch (err) {
            Swal.fire("Error", err.message, "error");
        }
    });

    // Simpan BMHP
    btnSimpan?.addEventListener("click", async () => {
        if (!currentKunjunganID) return Swal.fire("Info", "Pilih kunjungan pasien terlebih dahulu.", "info");
        if (!draftRows.length) return Swal.fire("Kosong", "Tambahkan minimal satu item BHP/BMHP.", "warning");

        const konf = await Swal.fire({
            title: "Simpan Pemakaian BHP/BMHP?",
            text: `Jumlah item: ${draftRows.length}`,
            icon: "question",
            showCancelButton: true,
            confirmButtonText: "Ya, Simpan",
            cancelButtonText: "Batal"
        });
        if (!konf.isConfirmed) return;

        btnSimpan.disabled = true;
        btnSimpan.textContent = "Menyimpan...";
        try {
            const res = await fetch("/api/obat/penjualan_bhp/simpan", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    header: { kunjungan_id: currentKunjunganID, keterangan: "Pemakaian BHP/BMHP IGD" },
                    items: draftRows.map(r => ({ obat_id: Number(r.id), qty: Number(r.qty) }))
                })
            });
            const json = await res.json();
            if (!res.ok || !json.success) throw new Error(json.message || "Gagal menyimpan BHP/BMHP.");

            draftRows = [];
            renderDraft();
            await loadRiwayatBMHP();
            Swal.fire({ icon: "success", title: "Tersimpan", text: `No. Transaksi: ${json.no_penjualan || "-"}`, timer: 1600, showConfirmButton: false });
        } catch (err) {
            Swal.fire("Gagal", err.message, "error");
        } finally {
            btnSimpan.disabled = false;
            btnSimpan.textContent = "💾 Simpan Pemakaian BMHP";
        }
    });

    async function loadRiwayatBMHP() {
        if (!currentKunjunganID || !tbodyRiwayat) return;
        try {
            const rid = currentRuanganID || currentPasienMeta?.ruanganid;
            if (!rid) return;
            const params = new URLSearchParams({ kunjungan_id: currentKunjunganID, ruangan_id: rid });
            const res = await fetch(`/api/klinik/bmhp/riwayat?${params.toString()}`);
            const json = await res.json();
            if (!res.ok || !json.success) return;
            riwayatRows = json.data || [];
            if (!riwayatRows.length) {
                tbodyRiwayat.innerHTML = `<tr><td colspan="9" class="bmhp-empty-row">Belum ada riwayat pemberian BHP/BMHP.</td></tr>`;
                return;
            }
            tbodyRiwayat.innerHTML = riwayatRows.map((r, i) => `
                <tr>
                    <td>${i + 1}</td>
                    <td>${escapeHtml(r.ruangan_nama || "-")}</td>
                    <td><strong>${escapeHtml(r.obat_nama || "-")}</strong></td>
                    <td>${Number(r.qty || 0)}</td>
                    <td>Rp ${fmtRp(r.harga_jual)}</td>
                    <td>Rp ${fmtRp(r.ppn_nominal)}</td>
                    <td><strong>Rp ${fmtRp(r.subtotal)}</strong></td>
                    <td>${escapeHtml(r.no_penjualan || "-")}</td>
                    <td style="text-align:center;">
                        ${r.pembayaran_kunjungan_id ? `<span style="font-size:11px; color:#15803d; font-weight:700;">Lunas</span>` : `<button type="button" class="btn-del-row bmhp-riwayat-del" data-id="${r.obat_penjualan_bhp_id}">🗑</button>`}
                    </td>
                </tr>
            `).join("");
        } catch (err) {
            console.error("loadRiwayatBMHP error:", err);
        }
    }
    window.loadRiwayatBMHP = loadRiwayatBMHP;

    tbodyRiwayat?.addEventListener("click", async (e) => {
        const del = e.target.closest(".bmhp-riwayat-del");
        if (!del) return;
        const id = del.dataset.id;
        const konf = await Swal.fire({ title: "Hapus Transaksi BHP?", icon: "warning", showCancelButton: true, confirmButtonText: "Ya, Hapus", cancelButtonText: "Batal", confirmButtonColor: "#dc2626" });
        if (!konf.isConfirmed) return;
        try {
            const res = await fetch(`/api/obat/penjualan_bhp/hapus/${id}`, { method: "DELETE" });
            const json = await res.json();
            if (!res.ok || !json.success) throw new Error(json.message || "Gagal menghapus transaksi.");
            await loadRiwayatBMHP();
            Swal.fire({ icon: "success", title: "Dihapus", timer: 1200, showConfirmButton: false });
        } catch (err) {
            Swal.fire("Gagal", err.message, "error");
        }
    });
})();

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
    if (prefill) fillResumeModal(prefill);
    else if (!_resumeId) {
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
    if (!_resumeKunjunganId) return;
    try {
        const data = await fetch(`/api/rekam_medis/resume/tarik-soap/${_resumeKunjunganId}`).then(r => r.json());
        if (data.error) {
            Swal.fire("Gagal", "Gagal tarik data: " + data.error, "error");
            return;
        }
        fillResumeModal(data);
        openResumeModal();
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
    if (clearBtn && Object.values(IC_PAD_MAP).includes(clearBtn.dataset.clearPad)) {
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
   MODAL / DRAWER DETAIL RIWAYAT PASIEN
   ===================================================== */
let _rwyRawData = [];
let _rwyActiveFilterInstalasi = "";

function escRwy(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

async function openRiwayatPasienModal(pasienId) {
    if (!pasienId) {
        alert("Pasien belum dipilih.");
        return;
    }
    const modal = document.getElementById("modalRiwayatPasien");
    if (!modal) return;
    modal.classList.remove("hidden");
    document.body.classList.add("ic-no-scroll");
    document.getElementById("rwyDetailPanel")?.classList.add("hidden");
    await fetchAndRenderRiwayat(pasienId);
}

function closeRiwayatPasienModal() {
    document.getElementById("modalRiwayatPasien")?.classList.add("hidden");
    document.body.classList.remove("ic-no-scroll");
}

async function fetchAndRenderRiwayat(pasienId) {
    const tbody = document.getElementById("rwyTableBody");
    if (tbody) {
        tbody.innerHTML = `<tr><td colspan="10" class="rwy-empty">Memuat detail riwayat pasien...</td></tr>`;
    }
    try {
        const res = await fetch(`/api/rekam-medis/pasien/${pasienId}/riwayat`);
        const json = await res.json();
        if (!json.success) {
            if (tbody) tbody.innerHTML = `<tr><td colspan="10" class="rwy-empty">${escRwy(json.message || "Gagal memuat data")}</td></tr>`;
            return;
        }
        const p = json.pasien || {};
        document.getElementById("rwyNoRM").textContent = p.no_rm || "-";
        document.getElementById("rwyNama").textContent = p.nama_lengkap || "-";
        document.getElementById("rwyTglLahir").textContent = p.tanggal_lahir || "-";
        document.getElementById("rwyJK").textContent = p.jenis_kelamin || "-";
        document.getElementById("rwyGolDarah").textContent = p.golongan_darah || "-";
        document.getElementById("rwyAlamat").textContent = p.alamat || "-";

        const alergiBox = document.getElementById("rwyAlergiBox");
        const alergi = json.alergi || [];
        if (alergi.length > 0) {
            alergiBox.className = "rwy-alergi-box rwy-alergi-danger";
            alergiBox.innerHTML = `<strong>⚠ PERINGATAN ALERGI TERCATAT:</strong>` +
                alergi.map(a => `<div>• ${escRwy(a.keterangan)} <small>(${escRwy(a.sumber)})</small></div>`).join("");
        } else {
            alergiBox.className = "rwy-alergi-box rwy-alergi-safe";
            alergiBox.innerHTML = `<strong>✓ Riwayat Alergi:</strong> <span>Tidak ada catatan alergi obat/makanan pada kunjungan sebelumnya.</span>`;
        }

        _rwyRawData = json.riwayat || [];
        renderRiwayatTable();
    } catch (err) {
        console.error("fetchAndRenderRiwayat error:", err);
        if (tbody) tbody.innerHTML = `<tr><td colspan="10" class="rwy-empty">Terjadi kesalahan saat memuat riwayat pasien.</td></tr>`;
    }
}

function renderRiwayatTable() {
    const tbody = document.getElementById("rwyTableBody");
    if (!tbody) return;

    const q = (document.getElementById("rwySearchInput")?.value || "").trim().toLowerCase();
    const filtered = _rwyRawData.filter(row => {
        if (_rwyActiveFilterInstalasi && String(row.instalasi_id) !== String(_rwyActiveFilterInstalasi)) {
            return false;
        }
        if (!q) return true;
        const hay = JSON.stringify(row).toLowerCase();
        return hay.includes(q);
    });

    if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="10" class="rwy-empty">Tidak ada data riwayat kunjungan yang sesuai.</td></tr>`;
        return;
    }

    tbody.innerHTML = filtered.map(row => {
        const isCurrent = String(row.kunjungan_id) === String(currentKunjunganID);
        const triaseBadge = row.triase
            ? `<span class="rwy-triase-tag rwy-triase-${escRwy(row.triase.kategori_triase)}">${escRwy(row.triase.kategori_triase)}</span>`
            : "";

        // Kajian & SOAP
        const btnTriase = row.triase
            ? `<button type="button" class="rwy-cell-btn has-data" onclick="showRiwayatDetail(${row.kunjungan_id}, 'triase')">🚨 Triase</button>`
            : (String(row.instalasi_id) === "2" ? `<span class="rwy-cell-btn warn-data">🚨 Belum Triase</span>` : "");
        const btnAA = row.asesmen_awal
            ? `<button type="button" class="rwy-cell-btn has-data" onclick="showRiwayatDetail(${row.kunjungan_id}, 'asesmen')">📋 Asesmen</button>`
            : `<span class="rwy-cell-btn no-data">📋 Asesmen -</span>`;
        const btnSoap = row.soap.length > 0
            ? `<button type="button" class="rwy-cell-btn has-data" onclick="showRiwayatDetail(${row.kunjungan_id}, 'soap')">🩺 SOAP (${row.soap.length})</button>`
            : `<span class="rwy-cell-btn warn-data">🩺 SOAP (0)</span>`;

        // Penunjang
        const labHtml = row.lab.length > 0
            ? `<button type="button" class="rwy-cell-btn has-data" onclick="showRiwayatDetail(${row.kunjungan_id}, 'lab')">🧪 Lab (${row.lab.length})</button><div style="font-size:11px; color:#475569; margin-top:2px;">${escRwy(row.lab.map(l => l.items).join("; "))}</div>`
            : `<span class="rwy-cell-btn no-data">🧪 Lab -</span>`;
        const paPenunjangHtml = (row.pa_orders && row.pa_orders.length > 0)
            ? `<div style="margin-top:4px;"><span class="badge-pa-order">PA (${row.pa_orders.length})</span> <span style="font-size:11px; color:#5b21b6;">${escRwy(row.pa_orders.map(p => `${p.jenis_pemeriksaan} (${p.lokasi_jaringan})`).join("; "))}</span></div>`
            : "";
        const radHtml = row.radiologi.length > 0
            ? `<button type="button" class="rwy-cell-btn has-data" onclick="showRiwayatDetail(${row.kunjungan_id}, 'radiologi')">🩻 Rad (${row.radiologi.length})</button><div style="font-size:11px; color:#475569; margin-top:2px;">${escRwy(row.radiologi.map(r => r.items).join("; "))}</div>`
            : `<span class="rwy-cell-btn no-data">🩻 Rad -</span>`;

        // Pelayanan (4 sub-kolom)
        const tdTindakan = row.tindakan.length > 0
            ? `<button type="button" class="rwy-cell-btn has-data" onclick="showRiwayatDetail(${row.kunjungan_id}, 'tindakan')">⚡ ${row.tindakan.length}</button>`
            : `<span class="rwy-cell-btn no-data">-</span>`;
        const tdTerapi = row.terapi.length > 0
            ? `<button type="button" class="rwy-cell-btn has-data" onclick="showRiwayatDetail(${row.kunjungan_id}, 'terapi')">💊 ${row.terapi.length}</button>`
            : `<span class="rwy-cell-btn no-data">-</span>`;
        const tdBmhp = row.bmhp.length > 0
            ? `<button type="button" class="rwy-cell-btn has-data" onclick="showRiwayatDetail(${row.kunjungan_id}, 'bmhp')">🩹 ${row.bmhp.length}</button>`
            : `<span class="rwy-cell-btn no-data">-</span>`;
        const tdKonsul = row.transfer.length > 0
            ? `<button type="button" class="rwy-cell-btn has-data" onclick="showRiwayatDetail(${row.kunjungan_id}, 'transfer')">🔁 ${row.transfer.length}</button>`
            : `<span class="rwy-cell-btn no-data">-</span>`;

        // Diagnosis
        const diagHtml = row.diagnosis.length > 0
            ? row.diagnosis.map(d => `<div><strong>${escRwy(d.kode)}</strong> ${escRwy(d.nama)}</div>`).join("")
            : `<span style="color:#94a3b8;">Belum ada diagnosa</span>`;

        // Dokumen & Legal (langsung cetak dokumen yang tersedia)
        const icPrintUrl = row.inform_consent?.print_url || `/klinik/print/inform-consent/${row.kunjungan_id}`;
        const icBtn = row.inform_consent?.exists
            ? `<a href="${escRwy(icPrintUrl)}" target="_blank" class="rwy-cell-btn has-data" style="text-decoration:none;" title="Cetak Inform Consent (RM. 029)">🖨️ Inform Consent ✓</a>`
            : `<a href="${escRwy(icPrintUrl)}" target="_blank" class="rwy-cell-btn warn-data" style="text-decoration:none;" title="Cetak Form Inform Consent (Belum Diisi)">🖨️ Inform Consent</a>`;
        const resumeBtn = row.resume_medis?.exists
            ? `<a href="${escRwy(row.resume_medis.print_url)}" target="_blank" class="rwy-cell-btn has-data" style="text-decoration:none;" title="Cetak Resume Medis">🖨️ Resume Medis</a>`
            : `<span class="rwy-cell-btn warn-data">📑 Resume -</span>`;
        const spriBtn = row.spri?.exists
            ? `<a href="${escRwy(row.spri.print_url)}" target="_blank" class="rwy-cell-btn has-data" style="text-decoration:none;" title="Cetak Surat Pengantar Rawat Inap (SPRI)">🖨️ SPRI</a>`
            : "";
        const kematianBtn = row.surat_kematian?.exists
            ? (row.surat_kematian.print_url
                ? `<a href="${escRwy(row.surat_kematian.print_url)}" target="_blank" class="rwy-cell-btn warn-data" style="text-decoration:none;" title="Cetak Surat Keterangan Kematian">🖨️ Surat Kematian</a>`
                : `<span class="rwy-cell-btn warn-data" title="Catatan kematian tersedia (${escRwy(row.surat_kematian.waktu_meninggal || '-')})">🕊️ Kematian Tercatat</span>`)
            : "";
        const paBtns = (row.pa_orders || []).map(pa =>
            `<a href="${escRwy(pa.print_url)}" target="_blank" class="rwy-cell-btn has-data" style="text-decoration:none; background:#f5f3ff; border-color:#c4b5fd; color:#5b21b6;" title="Cetak Form Patologi Anatomi RM. 065 (${escRwy(pa.jenis_pemeriksaan)})">🖨️ PA: ${escRwy(pa.nomor_order_pa)}</a>`
        ).join("");
        const aaPrintBtn = row.asesmen_awal?.print_url
            ? `<a href="${escRwy(row.asesmen_awal.print_url)}" target="_blank" class="rwy-cell-btn has-data" style="text-decoration:none;" title="Cetak Asesmen Awal">🖨️ Asesmen</a>`
            : "";
        const skBtn = row.surat_kontrol?.exists
            ? `<a href="${escRwy(row.surat_kontrol.print_url)}" target="_blank" class="rwy-cell-btn has-data" style="text-decoration:none;" title="Cetak Surat Kontrol">🖨️ Kontrol</a>`
            : "";
        const rbBtn = row.rujukan_balik?.exists
            ? `<a href="${escRwy(row.rujukan_balik.print_url)}" target="_blank" class="rwy-cell-btn has-data" style="text-decoration:none;" title="Cetak Rujukan Balik">🖨️ Rujukan Balik</a>`
            : "";
        const ltmBtns = (row.tindakan || []).filter(t => t.has_laporan && t.print_url).map(t =>
            `<a href="${escRwy(t.print_url)}" target="_blank" class="rwy-cell-btn has-data" style="text-decoration:none;" title="Cetak Laporan Tindakan Medis: ${escRwy(t.nama_tindakan)}">🖨️ RM. 077</a>`
        ).join("");
        const icuBtn = row.indikasi_icu?.exists
            ? `<a href="${escRwy(row.indikasi_icu.print_url)}" target="_blank" class="rwy-cell-btn has-data" style="text-decoration:none; background:#f5f3ff; border-color:#c4b5fd; color:#5b21b6;" title="Cetak Indikasi Masuk ICU (RM. 048)">🖨️ Indikasi ICU</a>`
            : "";
        const ewsBtn = row.ews?.exists
            ? `<a href="${escRwy(row.ews.print_url)}" target="_blank" class="rwy-cell-btn has-data" style="text-decoration:none;" title="Cetak Lembar Observasi EWS (RM. 051)">🖨️ EWS (${row.ews.count})</a>`
            : "";
        const kronologiBtn = row.surat_kronologi?.exists
            ? `<a href="${escRwy(row.surat_kronologi.print_url)}" target="_blank" class="rwy-cell-btn has-data" style="text-decoration:none; background:#fef3c7; border-color:#fcd34d; color:#92400e;" title="Cetak Surat Kronologi Kejadian (Klaim BPJS)">🖨️ Kronologi</a>`
            : "";
        const poBtn = row.pemberian_obat?.exists
            ? `<a href="${escRwy(row.pemberian_obat.print_url)}" target="_blank" class="rwy-cell-btn has-data" style="text-decoration:none;" title="Cetak Catatan Pemberian Obat (RM. 023)">🖨️ Obat (${row.pemberian_obat.count})</a>`
            : "";
        const bayarBtn = row.pembayaran?.exists
            ? `<span class="rwy-cell-btn has-data">💳 Lunas/Ada</span>`
            : `<span class="rwy-cell-btn no-data">💳 Belum Bayar</span>`;

        return `
            <tr class="${isCurrent ? 'rwy-row-active' : ''}">
                <td>
                    ${isCurrent ? '<div class="rwy-badge-now">KUNJUNGAN SAAT INI</div>' : ''}
                    <div><strong>${escRwy(row.nomor_kunjungan)}</strong></div>
                    <div style="color:#475569;">${escRwy(row.tanggal_kunjungan || '-')}</div>
                    <div>${triaseBadge}<span class="rwy-badge-unit">${escRwy(row.instalasi_nama)} • ${escRwy(row.ruangan_nama)}</span></div>
                </td>
                <td>
                    <div style="display:flex; flex-wrap:wrap; gap:3px;">${btnTriase}${btnAA}${btnSoap}</div>
                </td>
                <td>
                    <div style="margin-bottom:4px;">${labHtml}${paPenunjangHtml}</div>
                    <div>${radHtml}</div>
                </td>
                <td style="text-align:center;">${tdTindakan}</td>
                <td style="text-align:center;">${tdTerapi}</td>
                <td style="text-align:center;">${tdBmhp}</td>
                <td style="text-align:center;">${tdKonsul}</td>
                <td>${diagHtml}</td>
                <td>
                    <div><strong>${escRwy(row.nama_dokter)}</strong></div>
                    <div style="color:#64748b; font-size:11px;">${escRwy(row.cara_bayar_nama)}</div>
                </td>
                <td>
                    <div style="display:flex; flex-wrap:wrap; gap:4px;">${icBtn}${spriBtn}${icuBtn}${ewsBtn}${poBtn}${kronologiBtn}${kematianBtn}${paBtns}${ltmBtns}${resumeBtn}${aaPrintBtn}${skBtn}${rbBtn}${bayarBtn}</div>
                </td>
            </tr>
        `;
    }).join("");
}

window.showRiwayatDetail = function(kunjunganId, category) {
    const row = _rwyRawData.find(r => String(r.kunjungan_id) === String(kunjunganId));
    if (!row) return;
    const panel = document.getElementById("rwyDetailPanel");
    const titleEl = document.getElementById("rwyDetailTitle");
    const bodyEl = document.getElementById("rwyDetailContent");
    if (!panel || !titleEl || !bodyEl) return;

    let title = `Detail (${row.nomor_kunjungan})`;
    let html = "";

    if (category === "triase" && row.triase) {
        const t = row.triase;
        title = `Triase IGD — ${row.nomor_kunjungan}`;
        html = `<div><strong>Kategori:</strong> ${escRwy(t.kategori_triase)} | <strong>Waktu:</strong> ${escRwy(t.waktu_triase)} | <strong>Petugas:</strong> ${escRwy(t.petugas_nama)}</div>
                <div><strong>Keluhan:</strong> ${escRwy(t.keluhan_utama)}</div>
                <div><strong>Vital:</strong> GCS ${escRwy(t.gcs)} | TD ${escRwy(t.td)} mmHg | Nadi ${escRwy(t.nadi ?? '-')} | RR ${escRwy(t.rr ?? '-')} | Suhu ${escRwy(t.suhu ?? '-')} °C | SpO2 ${escRwy(t.spo2 ?? '-')}% | Nyeri ${escRwy(t.skala_nyeri ?? '-')}</div>`;
    } else if (category === "asesmen" && row.asesmen_awal) {
        const a = row.asesmen_awal;
        title = `Asesmen Awal (${a.jenis_asesmen}) — ${row.nomor_kunjungan}`;
        html = `<div><strong>Perawat:</strong> ${escRwy(a.perawat_nama)} | <strong>Dokter:</strong> ${escRwy(a.dokter_nama)} | <strong>Tgl:</strong> ${escRwy(a.tanggal_asesmen)}</div>
                <div><strong>Keluhan Utama:</strong> ${escRwy(a.keluhan_utama)}</div>
                <div><strong>Diagnosis Kerja:</strong> ${escRwy(a.diagnosis_kerja)}</div>
                <div><strong>Rencana Terapi:</strong> ${escRwy(a.rencana_terapi)}</div>`;
    } else if (category === "soap") {
        title = `Catatan CPPT / SOAP — ${row.nomor_kunjungan}`;
        html = `<ul class="rwy-mini-list">` + row.soap.map(s => `
            <li>
                <strong>${escRwy(s.tanggal_soap)}</strong> (${escRwy(s.dokter_nama)})
                ${s.verifikasi_dokter ? '✅ Verif Dokter' : ''} ${s.verifikasi_perawat ? '✅ Verif Perawat' : ''}<br>
                <em>S:</em> ${escRwy(s.anamnesa)} |
                <em>O:</em> TD ${escRwy(s.td)}, Nadi ${escRwy(s.nadi ?? '-')}, RR ${escRwy(s.rr ?? '-')}, Suhu ${escRwy(s.suhu ?? '-')}, SpO2 ${escRwy(s.spo2 ?? '-')}% (${escRwy(s.catatan_fisik)})
            </li>`).join("") + `</ul>`;
    } else if (category === "lab") {
        title = `Order Laboratorium — ${row.nomor_kunjungan}`;
        html = `<ul class="rwy-mini-list">` + row.lab.map(l =>
            `<li><strong>${escRwy(l.nomor_order)}</strong> (${escRwy(l.tanggal)}) — Dokter: ${escRwy(l.dokter_nama)} — Status: <strong>${escRwy(l.status)}</strong> ${l.ada_hasil ? '✅ Hasil Tersedia' : '⏳ Belum Ada Hasil'}<br>Pemeriksaan: ${escRwy(l.items)}</li>`
        ).join("") + `</ul>`;
    } else if (category === "radiologi") {
        title = `Order Radiologi — ${row.nomor_kunjungan}`;
        html = `<ul class="rwy-mini-list">` + row.radiologi.map(r =>
            `<li><strong>${escRwy(r.nomor_order)}</strong> (${escRwy(r.tanggal)}) — Dokter: ${escRwy(r.dokter_nama)} — Status: <strong>${escRwy(r.status)}</strong><br>Pemeriksaan: ${escRwy(r.items)}</li>`
        ).join("") + `</ul>`;
    } else if (category === "tindakan") {
        title = `Daftar Tindakan — ${row.nomor_kunjungan}`;
        html = `<ul class="rwy-mini-list">` + row.tindakan.map(t =>
            `<li>
                <strong>${escRwy(t.nama_tindakan)}</strong> (Qty: ${escRwy(t.jumlah)}) — Dokter: ${escRwy(t.dokter_nama)} — ${escRwy(t.tanggal)}
                ${t.print_url ? `<a href="${escRwy(t.print_url)}" target="_blank" class="rwy-cell-btn has-data" style="text-decoration:none; margin-left:6px;" title="Cetak Laporan Tindakan Medis (RM. 077)">🖨️ Cetak RM. 077</a>` : ""}
            </li>`
        ).join("") + `</ul>`;
    } else if (category === "terapi") {
        title = `Terapi / e-Resep — ${row.nomor_kunjungan}`;
        html = row.terapi.map(er => `
            <div style="margin-bottom:8px;">
                <strong>${escRwy(er.nomor_eresep)}</strong> (${escRwy(er.tanggal)}) — Status: ${escRwy(er.status)}
                <ul class="rwy-mini-list">
                    ${er.items.map(it => `<li>${escRwy(it.nama_obat)} — Qty: ${escRwy(it.qty)} — Signa: <strong>${escRwy(it.signa)}</strong></li>`).join("")}
                </ul>
            </div>`).join("");
    } else if (category === "bmhp") {
        title = `Pemakaian Bahan (BMHP) — ${row.nomor_kunjungan}`;
        html = `<ul class="rwy-mini-list">` + row.bmhp.map(b =>
            `<li><strong>${escRwy(b.nama_obat)}</strong> — Qty: ${escRwy(b.qty)} (${escRwy(b.no_penjualan)}, ${escRwy(b.tanggal)})</li>`
        ).join("") + `</ul>`;
    } else if (category === "transfer") {
        title = `Konsul / Transfer Intra RS — ${row.nomor_kunjungan}`;
        html = `<ul class="rwy-mini-list">` + row.transfer.map(t =>
            `<li>${escRwy(t.ruang_asal)} → <strong>${escRwy(t.pindah_ke_ruang)}</strong> (${escRwy(t.tgl_jam_pindah)}) | Konsulen: ${escRwy(t.dokter_konsulen)} | Alasan: ${escRwy(t.alasan_pindah)}</li>`
        ).join("") + `</ul>`;
    } else if (category === "ic" && row.inform_consent?.exists) {
        const ic = row.inform_consent;
        title = `Inform Consent — ${row.nomor_kunjungan}`;
        html = `<div><strong>Tindakan:</strong> ${escRwy(ic.persetujuan_tindakan)} | <strong>DPJP:</strong> ${escRwy(ic.dpjp)} | <strong>Penerima:</strong> ${escRwy(ic.penerima_informasi)} | <strong>Tgl:</strong> ${escRwy(ic.tanggal_persetujuan)}</div>
                <div style="margin-top:6px;"><a href="/klinik/print/inform-consent/${row.kunjungan_id}" target="_blank" class="rwy-cell-btn has-data">🖨️ Buka Cetak RM. 029</a></div>`;
    } else if (category === "resume" && row.resume_medis?.exists) {
        const rm = row.resume_medis;
        title = `Resume Medis — ${row.nomor_kunjungan}`;
        html = `<div><strong>Status:</strong> ${escRwy(rm.status)} ${rm.verifikasi_dokter ? '✅ Terverifikasi' : ''} | <strong>Cara Keluar:</strong> ${escRwy(rm.cara_keluar)} (${escRwy(rm.keadaan_keluar)})</div>
                <div><strong>ICD-10 Utama:</strong> ${escRwy(rm.icd10_utama)} | <strong>Terapi:</strong> ${escRwy(rm.terapi)}</div>
                <div style="margin-top:6px;"><a href="/klinik/print/resume-medis/${rm.resume_id}" target="_blank" class="rwy-cell-btn has-data">🖨️ Buka Cetak Resume</a></div>`;
    } else if (category === "sk" && row.surat_kontrol?.exists) {
        const sk = row.surat_kontrol;
        title = `Surat Kontrol — ${row.nomor_kunjungan}`;
        html = `<div><strong>No. Surat:</strong> ${escRwy(sk.nomor_surat)} | <strong>Tgl Kontrol:</strong> ${escRwy(sk.tanggal_kontrol)} | <strong>Poli Tujuan:</strong> ${escRwy(sk.poli_tujuan)}</div>`;
    }

    titleEl.textContent = title;
    bodyEl.innerHTML = html || "<div>Tidak ada detail tambahan.</div>";
    panel.classList.remove("hidden");
};

document.getElementById("btnRiwayatPasien")?.addEventListener("click", () => {
    openRiwayatPasienModal(currentPasienMeta?.pasien_id);
});

document.getElementById("btnCloseRiwayatModal")?.addEventListener("click", closeRiwayatPasienModal);

document.getElementById("modalRiwayatPasien")?.addEventListener("click", (e) => {
    if (e.target.id === "modalRiwayatPasien") closeRiwayatPasienModal();
});

document.getElementById("btnCloseRwyDetail")?.addEventListener("click", () => {
    document.getElementById("rwyDetailPanel")?.classList.add("hidden");
});

document.getElementById("btnRefreshRiwayat")?.addEventListener("click", () => {
    if (currentPasienMeta?.pasien_id) fetchAndRenderRiwayat(currentPasienMeta.pasien_id);
});

document.getElementById("rwySearchInput")?.addEventListener("input", renderRiwayatTable);

document.querySelectorAll("#rwyUnitPills .rwy-pill").forEach(btn => {
    btn.addEventListener("click", () => {
        document.querySelectorAll("#rwyUnitPills .rwy-pill").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        _rwyActiveFilterInstalasi = btn.dataset.instalasi || "";
        renderRiwayatTable();
    });
});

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
    const initQ = document.getElementById("inputNamaObat")?.value?.trim() || "";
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
   RADIOLOGI: AUTOCOMPLETE + MODAL PAGING SERVER-SIDE
   ===================================================== */
let _radModalPage = 1;
let _radModalTotalPages = 1;
let _radModalTimer = null;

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
    renderOrderRadiologi();
    if (typeof updateSOAPBadges === "function") updateSOAPBadges();
}

function renderOrderRadiologi() {
    const tbody = document.getElementById("tableRadBody");
    if (!tbody) return;
    if (!orderRadList.length) {
        tbody.innerHTML = `<tr><td colspan="3" style="text-align:center;">Belum ada order radiologi</td></tr>`;
        return;
    }
    tbody.innerHTML = orderRadList.map((item, idx) => `
        <tr>
            <td>${idx + 1}</td>
            <td>
                <strong>${escRwy(item.nama)}</strong>
                <small style="display:block; color:#64748b;">
                    ${escRwy(item.radiologi_modalitas_nama)} — Rp ${Number(item.tarif || 0).toLocaleString("id-ID")}
                </small>
            </td>
            <td style="text-align:center;">
                <button type="button" class="btn-hapus-row" title="Hapus order radiologi" onclick="hapusOrderRadiologi(${idx})">🗑️ Hapus</button>
            </td>
        </tr>
    `).join("");
}

window.hapusOrderRadiologi = function(index) {
    orderRadList.splice(index, 1);
    renderOrderRadiologi();
    if (typeof updateSOAPBadges === "function") updateSOAPBadges();
};

function openRadiologiPickerModal() {
    _radModalPage = 1;
    const modal = document.getElementById("modalPilihRadiologi");
    if (!modal) return;
    modal.classList.remove("hidden");
    const searchEl = document.getElementById("radModalSearch");
    if (searchEl) {
        searchEl.value = document.getElementById("inputRad")?.value?.trim() || "";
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

        tbody.innerHTML = rows.map((item, idx) => {
            const isSelected = orderRadList.some(r => String(r.radiologi_tindakan_id) === String(item.radiologi_tindakan_id));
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
                    addOrderRadiologi(chosen);
                    closeRadiologiPickerModal();
                }
            });
        });

        tbody.querySelectorAll("tr[data-rad-idx]").forEach(tr => {
            tr.addEventListener("dblclick", () => {
                const chosen = rows[Number(tr.dataset.radIdx)];
                if (chosen) {
                    addOrderRadiologi(chosen);
                    closeRadiologiPickerModal();
                }
            });
        });
    } catch (err) {
        console.error("loadRadiologiPickerPage error:", err);
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:18px;">Terjadi kesalahan saat memuat daftar radiologi.</td></tr>`;
    }
}

document.getElementById("btnOpenRadModal")?.addEventListener("click", openRadiologiPickerModal);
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

/* =====================================================
   LAPORAN PELAKSANAAN TINDAKAN MEDIS (RM. 077)
   ===================================================== */
function computeLtmDuration() {
    const d1 = document.getElementById("ltm_tanggal_mulai")?.value;
    const t1 = document.getElementById("ltm_waktu_mulai")?.value;
    const d2 = document.getElementById("ltm_tanggal_selesai")?.value;
    const t2 = document.getElementById("ltm_waktu_selesai")?.value;
    const durEl = document.getElementById("ltm_durasi");
    if (!d1 || !t1 || !d2 || !t2 || !durEl) return;
    const start = new Date(`${d1}T${t1}`);
    const end = new Date(`${d2}T${t2}`);
    const diffMin = Math.round((end - start) / 60000);
    if (isNaN(diffMin) || diffMin < 0) return;
    if (diffMin < 60) {
        durEl.value = `${diffMin} menit`;
    } else {
        const jam = Math.floor(diffMin / 60);
        const sisa = diffMin % 60;
        durEl.value = sisa ? `${jam} jam ${sisa} menit` : `${jam} jam`;
    }
}

async function openLaporanTindakanModal(detailId) {
    const modal = document.getElementById("modalLaporanTindakan");
    if (!modal || !detailId) return;
    try {
        const res = await fetch(`/api/klinik/laporan-tindakan/${detailId}`);
        const json = await res.json();
        if (!json.success) {
            alert(json.message || "Gagal memuat data tindakan medis");
            return;
        }
        const p = json.pasien || {};
        const l = json.laporan || {};

        document.getElementById("ltm_kunjungan_detail_id").value = l.kunjungan_detail_id || detailId;
        document.getElementById("ltm_kunjungan_id").value = l.kunjungan_id || currentKunjunganID || "";
        document.getElementById("ltm_pasien_id").value = p.pasien_id || "";
        document.getElementById("ltm_no_rm").textContent = p.no_rm || "-";
        document.getElementById("ltm_nama").textContent = p.nama_lengkap || "-";
        document.getElementById("ltm_tgl_lahir").textContent = p.tanggal_lahir || "-";
        document.getElementById("ltm_jk").textContent = p.jk_code || "-";
        document.getElementById("ltm_alamat").textContent = p.alamat || "-";

        document.getElementById("ltm_tanggal_mulai").value = l.tanggal_mulai || "";
        document.getElementById("ltm_waktu_mulai").value = l.waktu_mulai || "";
        document.getElementById("ltm_tanggal_selesai").value = l.tanggal_selesai || "";
        document.getElementById("ltm_waktu_selesai").value = l.waktu_selesai || "";
        document.getElementById("ltm_ruang_tindakan").value = l.ruang_tindakan || "";
        document.getElementById("ltm_durasi").value = l.durasi || "";
        document.getElementById("ltm_pelaksana_tindakan").value = l.pelaksana_tindakan || "";
        document.getElementById("ltm_asisten_tindakan").value = l.asisten_tindakan || "";
        document.getElementById("ltm_nama_tindakan").value = l.nama_tindakan || "";
        document.getElementById("ltm_diagnosis_indikasi").value = l.diagnosis_indikasi || "";
        document.getElementById("ltm_komplikasi").value = l.komplikasi || "";
        document.getElementById("ltm_laporan_tindakan").value = l.laporan_tindakan || "";

        modal.classList.remove("hidden");
        document.body.classList.add("ic-no-scroll");
    } catch (err) {
        console.error("openLaporanTindakanModal error:", err);
        alert("Terjadi kesalahan saat membuka form laporan tindakan.");
    }
}

function closeLaporanTindakanModal() {
    document.getElementById("modalLaporanTindakan")?.classList.add("hidden");
    document.body.classList.remove("ic-no-scroll");
}

async function saveLaporanTindakan() {
    const payload = {
        kunjungan_detail_id: Number(document.getElementById("ltm_kunjungan_detail_id").value),
        kunjungan_id: Number(document.getElementById("ltm_kunjungan_id").value),
        pasien_id: Number(document.getElementById("ltm_pasien_id").value) || null,
        tanggal_mulai: document.getElementById("ltm_tanggal_mulai").value,
        waktu_mulai: document.getElementById("ltm_waktu_mulai").value,
        tanggal_selesai: document.getElementById("ltm_tanggal_selesai").value,
        waktu_selesai: document.getElementById("ltm_waktu_selesai").value,
        ruang_tindakan: document.getElementById("ltm_ruang_tindakan").value.trim(),
        durasi: document.getElementById("ltm_durasi").value.trim(),
        pelaksana_tindakan: document.getElementById("ltm_pelaksana_tindakan").value.trim(),
        asisten_tindakan: document.getElementById("ltm_asisten_tindakan").value.trim(),
        nama_tindakan: document.getElementById("ltm_nama_tindakan").value.trim(),
        diagnosis_indikasi: document.getElementById("ltm_diagnosis_indikasi").value.trim(),
        komplikasi: document.getElementById("ltm_komplikasi").value.trim(),
        laporan_tindakan: document.getElementById("ltm_laporan_tindakan").value.trim()
    };

    const btn = document.getElementById("btnSimpanLTM");
    if (btn) {
        btn.disabled = true;
        btn.textContent = "Menyimpan...";
    }
    try {
        const res = await fetch("/api/klinik/laporan-tindakan/upsert", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        const json = await res.json();
        if (!json.success) {
            alert(json.message || "Gagal menyimpan laporan tindakan medis");
            return false;
        }
        if (typeof Swal !== "undefined") {
            Swal.fire({
                icon: "success",
                title: "Berhasil Disimpan",
                text: "Laporan Pelaksanaan Tindakan Medis (RM. 077) tersimpan.",
                timer: 1600,
                showConfirmButton: false,
                didOpen: () => {
                    const c = document.querySelector(".swal2-container");
                    if (c) c.style.zIndex = "99999";
                }
            });
        }
        return true;
    } catch (err) {
        console.error("saveLaporanTindakan error:", err);
        alert("Gagal menyimpan laporan tindakan medis.");
        return false;
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.textContent = "💾 Simpan Laporan";
        }
    }
}

document.addEventListener("click", (e) => {
    const btn = e.target.closest(".btn-print-ltm");
    if (btn) {
        const did = btn.dataset.detailId;
        if (did) openLaporanTindakanModal(did);
    }
});

["ltm_tanggal_mulai", "ltm_waktu_mulai", "ltm_tanggal_selesai", "ltm_waktu_selesai"].forEach(id => {
    document.getElementById(id)?.addEventListener("change", computeLtmDuration);
});

document.getElementById("btnCloseLTMModal")?.addEventListener("click", closeLaporanTindakanModal);
document.getElementById("btnBatalLTM")?.addEventListener("click", closeLaporanTindakanModal);
document.getElementById("modalLaporanTindakan")?.addEventListener("click", (e) => {
    if (e.target.id === "modalLaporanTindakan") closeLaporanTindakanModal();
});
document.getElementById("btnSimpanLTM")?.addEventListener("click", saveLaporanTindakan);
document.getElementById("btnPrintLTM")?.addEventListener("click", async () => {
    const did = document.getElementById("ltm_kunjungan_detail_id").value;
    if (!did) return;
    const ok = await saveLaporanTindakan();
    if (ok) {
        window.open(`/klinik/print/laporan-tindakan/${did}`, "_blank");
    }
});

/* =====================================================
   INDIKASI PASIEN MASUK ICU (RM. 048/FORM/RM/VI/2022)
   ===================================================== */
let _icuPadHasStroke = false;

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

async function openIndikasiIcuModal(kunjunganId) {
    if (!kunjunganId) {
        alert("Kunjungan pasien belum dipilih.");
        return;
    }
    initIcuSignaturePad();
    const modal = document.getElementById("modalIndikasiICU");
    if (!modal) return;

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
        document.body.classList.add("ic-no-scroll");
    } catch (err) {
        console.error("openIndikasiIcuModal error:", err);
        alert("Terjadi kesalahan saat memuat Indikasi Masuk ICU.");
    }
}

function closeIndikasiIcuModal() {
    document.getElementById("modalIndikasiICU")?.classList.add("hidden");
    document.body.classList.remove("ic-no-scroll");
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
        if (typeof Swal !== "undefined") {
            Swal.fire({
                icon: "success",
                title: "Berhasil Disimpan",
                text: "Form Indikasi Masuk ICU (RM. 048) berhasil disimpan.",
                timer: 1600,
                showConfirmButton: false,
                didOpen: () => {
                    const c = document.querySelector(".swal2-container");
                    if (c) c.style.zIndex = "99999";
                }
            });
        }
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

document.getElementById("btnIndikasiICU")?.addEventListener("click", () => {
    openIndikasiIcuModal(currentKunjunganID);
});
document.getElementById("btnCloseICUModal")?.addEventListener("click", closeIndikasiIcuModal);
document.getElementById("btnBatalICU")?.addEventListener("click", closeIndikasiIcuModal);
document.getElementById("btnClearICUPad")?.addEventListener("click", clearIcuPad);
document.getElementById("modalIndikasiICU")?.addEventListener("click", (e) => {
    if (e.target.id === "modalIndikasiICU") closeIndikasiIcuModal();
});
document.getElementById("btnSimpanICU")?.addEventListener("click", saveIndikasiIcu);
document.getElementById("btnPrintICU")?.addEventListener("click", async () => {
    const kid = document.getElementById("icu_kunjungan_id").value;
    if (!kid) return;
    const ok = await saveIndikasiIcu();
    if (ok) {
        window.open(`/klinik/print/indikasi-icu/${kid}`, "_blank");
    }
});

/* =====================================================
   LEMBAR OBSERVASI EWS (RM. 051/FORM/RM/VI/2022)
   ===================================================== */
function calcEwsClientScores() {
    const rrVal = document.getElementById("ews_rr")?.value;
    const spo2Val = document.getElementById("ews_spo2")?.value;
    const o2Val = document.getElementById("ews_o2")?.value === "1";
    const tdVal = document.getElementById("ews_td")?.value;
    const nadiVal = document.getElementById("ews_nadi")?.value;
    const kesVal = document.getElementById("ews_kesadaran")?.value || "A";
    const suhuVal = document.getElementById("ews_suhu")?.value;

    let sRr = 0;
    if (rrVal !== "" && rrVal !== undefined) {
        const rr = Number(rrVal);
        if (rr >= 25) sRr = 3;
        else if (rr >= 21) sRr = 2;
        else if (rr >= 12) sRr = 0;
        else if (rr >= 9) sRr = 1;
        else sRr = 3;
    }

    let sSpo2 = 0;
    if (spo2Val !== "" && spo2Val !== undefined) {
        const sp = Number(spo2Val);
        if (sp >= 96) sSpo2 = 0;
        else if (sp >= 94) sSpo2 = 1;
        else if (sp >= 92) sSpo2 = 2;
        else sSpo2 = 3;
    }

    const sO2 = o2Val ? 2 : 0;

    let sTd = 0;
    if (tdVal !== "" && tdVal !== undefined) {
        const td = Number(tdVal);
        if (td >= 220) sTd = 3;
        else if (td >= 111) sTd = 0;
        else if (td >= 101) sTd = 1;
        else if (td >= 91) sTd = 2;
        else sTd = 3;
    }

    let sNadi = 0;
    if (nadiVal !== "" && nadiVal !== undefined) {
        const nd = Number(nadiVal);
        if (nd >= 131) sNadi = 3;
        else if (nd >= 111) sNadi = 2;
        else if (nd >= 91) sNadi = 1;
        else if (nd >= 51) sNadi = 0;
        else if (nd >= 41) sNadi = 1;
        else sNadi = 3;
    }

    const sKes = kesVal === "A" ? 0 : 3;

    let sSuhu = 0;
    if (suhuVal !== "" && suhuVal !== undefined) {
        const sh = Number(suhuVal);
        if (sh >= 39.1) sSuhu = 2;
        else if (sh >= 38.1) sSuhu = 1;
        else if (sh >= 36.1) sSuhu = 0;
        else if (sh >= 35.1) sSuhu = 1;
        else sSuhu = 3;
    }

    const setBadge = (id, sc) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.textContent = sc;
        el.className = `ews-mini-sc ews-sc-${sc}`;
    };
    setBadge("ewsScRr", sRr);
    setBadge("ewsScSpo2", sSpo2);
    setBadge("ewsScO2", sO2);
    setBadge("ewsScTd", sTd);
    setBadge("ewsScNadi", sNadi);
    setBadge("ewsScKes", sKes);
    setBadge("ewsScSuhu", sSuhu);

    const total = sRr + sSpo2 + sO2 + sTd + sNadi + sKes + sSuhu;
    const totEl = document.getElementById("ewsPreviewTotal");
    if (totEl) {
        totEl.textContent = total;
        const cls = total >= 7 ? "ews-sc-3" : (total >= 5 ? "ews-sc-2" : (total >= 1 ? "ews-sc-1" : "ews-sc-0"));
        totEl.className = `ews-score-pill ${cls}`;
    }
}

async function loadEwsObservasi(kunjunganId) {
    const wrap = document.getElementById("ewsMatrixContainer");
    const riskBadge = document.getElementById("ewsRiskBadge");
    const alertStrip = document.getElementById("ewsAlertStrip");
    const alertText = document.getElementById("ewsAlertText");
    if (!wrap || !kunjunganId) return;

    try {
        const res = await fetch(`/api/rawat_darurat/ews/${kunjunganId}`);
        const json = await res.json();
        if (!json.success) return;

        const details = json.details || [];
        const badgeCount = document.getElementById("badgeEwsCount");
        if (badgeCount) {
            badgeCount.textContent = details.length;
            if (!details.length) {
                badgeCount.className = "ews-risk-badge ews-risk-none";
            } else {
                const last = details[details.length - 1];
                const has3 = [
                    last.skor_pernapasan, last.skor_saturasi, last.skor_oksigen,
                    last.skor_td_sistolik, last.skor_nadi, last.skor_kesadaran, last.skor_suhu
                ].some(s => Number(s) === 3);
                badgeCount.className = `ews-risk-badge ${(last.total_score >= 7 || has3) ? "ews-risk-high" : (last.total_score >= 1 ? "ews-risk-med" : "ews-risk-low")}`;
            }
        }
        if (!details.length) {
            if (riskBadge) {
                riskBadge.className = "ews-risk-badge ews-risk-none";
                riskBadge.textContent = "Belum Ada Observasi";
            }
            alertStrip?.classList.add("hidden");
            wrap.innerHTML = `<div class="ews-empty">Belum ada data observasi EWS pada kunjungan ini. Klik <strong>+ Tambah Observasi</strong> untuk mulai memantau.</div>`;
            return;
        }

        const latest = details[details.length - 1];
        const hasScore3 = [
            latest.skor_pernapasan, latest.skor_saturasi, latest.skor_oksigen,
            latest.skor_td_sistolik, latest.skor_nadi, latest.skor_kesadaran, latest.skor_suhu
        ].some(s => Number(s) === 3);

        if (riskBadge) {
            if (latest.total_score >= 7 || hasScore3) {
                riskBadge.className = "ews-risk-badge ews-risk-high";
                riskBadge.textContent = `Skor Terakhir: ${latest.total_score} (Risiko Tinggi${hasScore3 ? " • Ada Skor 3" : ""})`;
            } else if (latest.total_score >= 5) {
                riskBadge.className = "ews-risk-badge ews-risk-med";
                riskBadge.textContent = `Skor Terakhir: ${latest.total_score} (Risiko Sedang)`;
            } else if (latest.total_score >= 1) {
                riskBadge.className = "ews-risk-badge ews-risk-med";
                riskBadge.textContent = `Skor Terakhir: ${latest.total_score} (Risiko Rendah)`;
            } else {
                riskBadge.className = "ews-risk-badge ews-risk-low";
                riskBadge.textContent = `Skor Terakhir: 0 (Normal / Stabil)`;
            }
        }

        if (alertStrip && alertText) {
            if (latest.total_score >= 5 || hasScore3) {
                alertText.innerHTML = `<strong>⚠ Peringatan Klinis EWS:</strong> Observasi terakhir (${escRwy(latest.waktu_observasi)}) mencatat <strong>Total Score ${latest.total_score}</strong>${hasScore3 ? " dengan parameter skor 3" : ""}. Pertimbangkan eskalasi ke dokter DPJP / ICU.`;
                alertStrip.classList.remove("hidden");
            } else {
                alertStrip.classList.add("hidden");
            }
        }

        const scPill = (val, sc) => {
            const c = Number(sc) >= 3 ? "ews-sc-3" : (Number(sc) === 2 ? "ews-sc-2" : (Number(sc) === 1 ? "ews-sc-1" : "ews-sc-0"));
            return `${escRwy(val)} <span class="ews-score-pill ${c}">${sc}</span>`;
        };

        const headers = details.map(d =>
            `<th>${d.is_pengkajian_awal ? '<span style="background:#f59e0b; color:#fff; padding:1px 5px; border-radius:4px; font-size:10px;">Awal</span><br>' : ''}${escRwy(d.tgl_short)} ${escRwy(d.jam_short)}</th>`
        ).join("");

        const buildRow = (label, fn) => `<tr><td>${label}</td>${details.map(d => `<td>${fn(d)}</td>`).join("")}</tr>`;

        wrap.innerHTML = `
            <table class="ews-ui-table">
                <thead>
                    <tr>
                        <th style="min-width:155px;">Parameter EWS</th>
                        ${headers}
                    </tr>
                </thead>
                <tbody>
                    ${buildRow("Pernapasan (x/mnt)", d => scPill(d.pernapasan ?? "-", d.skor_pernapasan))}
                    ${buildRow("Saturasi Oksigen (%)", d => scPill(d.saturasi_oksigen ?? "-", d.skor_saturasi))}
                    ${buildRow("Pemberian Oksigen", d => scPill(d.pemberian_oksigen ? "Ya" : "Tidak", d.skor_oksigen))}
                    ${buildRow("TD Sistolik (mmHg)", d => scPill(d.td_sistolik ?? "-", d.skor_td_sistolik))}
                    ${buildRow("Nadi (x/mnt)", d => scPill(d.nadi ?? "-", d.skor_nadi))}
                    ${buildRow("Kesadaran (AVPU)", d => scPill(d.kesadaran_kode || "A", d.skor_kesadaran))}
                    ${buildRow("Suhu (°C)", d => scPill(d.suhu ?? "-", d.skor_suhu))}
                    <tr style="background:#f8fafc; font-weight:700;">
                        <td>TOTAL SCORE</td>
                        ${details.map(d => {
                            const c = d.total_score >= 7 ? "ews-sc-3" : (d.total_score >= 5 ? "ews-sc-2" : (d.total_score >= 1 ? "ews-sc-1" : "ews-sc-0"));
                            return `<td><span class="ews-score-pill ${c}" style="font-size:12.5px;">${d.total_score}</span></td>`;
                        }).join("")}
                    </tr>
                    <tr>
                        <td>Aksi</td>
                        ${details.map(d => `<td><button type="button" class="btn-hapus-row" title="Hapus observasi ini" onclick="hapusEwsDetail(${d.ews_detail_id})">🗑️ Hapus</button></td>`).join("")}
                    </tr>
                </tbody>
            </table>
        `;
    } catch (err) {
        console.error("loadEwsObservasi error:", err);
    }
}

window.hapusEwsDetail = async function(detailId) {
    if (!confirm("Hapus kolom observasi EWS ini?")) return;
    try {
        const res = await fetch(`/api/rawat_darurat/ews/detail/${detailId}`, { method: "DELETE" });
        const json = await res.json();
        if (json.success && currentKunjunganID) {
            await loadEwsObservasi(currentKunjunganID);
        }
    } catch (err) {
        console.error("hapusEwsDetail error:", err);
    }
};

document.getElementById("btnEwsToggleForm")?.addEventListener("click", () => {
    const card = document.getElementById("ewsInputCard");
    if (!card) return;
    card.classList.toggle("hidden");
    if (!card.classList.contains("hidden")) {
        const wEl = document.getElementById("ews_waktu");
        if (wEl && !wEl.value) {
            const now = new Date();
            now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
            wEl.value = now.toISOString().slice(0, 16);
        }
        calcEwsClientScores();
    }
});

document.getElementById("btnEwsCancel")?.addEventListener("click", () => {
    document.getElementById("ewsInputCard")?.classList.add("hidden");
});

document.getElementById("btnEwsTarikTTV")?.addEventListener("click", async () => {
    if (!currentKunjunganID) return;
    try {
        const res = await fetch(`/api/rawat_darurat/ews/${currentKunjunganID}/latest-ttv`);
        const json = await res.json();
        if (!json.success) {
            alert(json.message || "Belum ada data TTV untuk ditarik.");
            return;
        }
        const t = json.ttv || {};
        document.getElementById("ewsInputCard")?.classList.remove("hidden");
        const wEl = document.getElementById("ews_waktu");
        if (wEl && !wEl.value) {
            const now = new Date();
            now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
            wEl.value = now.toISOString().slice(0, 16);
        }
        if (t.pernapasan !== "") document.getElementById("ews_rr").value = t.pernapasan;
        if (t.saturasi_oksigen !== "") document.getElementById("ews_spo2").value = t.saturasi_oksigen;
        if (t.td_sistolik !== "") document.getElementById("ews_td").value = t.td_sistolik;
        if (t.nadi !== "") document.getElementById("ews_nadi").value = t.nadi;
        if (t.suhu !== "") document.getElementById("ews_suhu").value = t.suhu;
        if (t.kesadaran_kode) document.getElementById("ews_kesadaran").value = t.kesadaran_kode;
        calcEwsClientScores();
        if (typeof Swal !== "undefined") {
            Swal.fire({
                icon: "info",
                title: "TTV Ditarik",
                text: `Data tanda vital diambil dari ${json.sumber}.`,
                timer: 1400,
                showConfirmButton: false
            });
        }
    } catch (err) {
        console.error("btnEwsTarikTTV error:", err);
    }
});

["ews_rr", "ews_spo2", "ews_o2", "ews_td", "ews_nadi", "ews_kesadaran", "ews_suhu"].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
        el.addEventListener("input", calcEwsClientScores);
        el.addEventListener("change", calcEwsClientScores);
    }
});

document.getElementById("btnEwsSave")?.addEventListener("click", async () => {
    if (!currentKunjunganID) return;
    const payload = {
        kunjungan_id: currentKunjunganID,
        waktu_observasi: (document.getElementById("ews_waktu")?.value || "").replace("T", " "),
        is_pengkajian_awal: document.getElementById("ews_is_awal")?.checked || false,
        pernapasan: document.getElementById("ews_rr")?.value,
        saturasi_oksigen: document.getElementById("ews_spo2")?.value,
        pemberian_oksigen: document.getElementById("ews_o2")?.value === "1",
        td_sistolik: document.getElementById("ews_td")?.value,
        nadi: document.getElementById("ews_nadi")?.value,
        kesadaran_kode: document.getElementById("ews_kesadaran")?.value || "A",
        suhu: document.getElementById("ews_suhu")?.value
    };

    const btn = document.getElementById("btnEwsSave");
    if (btn) {
        btn.disabled = true;
        btn.textContent = "Menyimpan...";
    }
    try {
        const res = await fetch("/api/rawat_darurat/ews/add", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        const json = await res.json();
        if (!json.success) {
            alert(json.message || "Gagal menyimpan observasi EWS.");
            return;
        }
        document.getElementById("ewsInputCard")?.classList.add("hidden");
        document.getElementById("ews_is_awal").checked = false;
        await loadEwsObservasi(currentKunjunganID);
    } catch (err) {
        console.error("saveEws error:", err);
        alert("Terjadi kesalahan saat menyimpan EWS.");
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.textContent = "💾 Simpan Observasi EWS";
        }
    }
});

document.getElementById("btnEwsPrint")?.addEventListener("click", () => {
    if (!currentKunjunganID) return;
    window.open(`/klinik/print/ews/${currentKunjunganID}`, "_blank");
});

document.getElementById("btnEwsQuickSoap")?.addEventListener("click", () => {
    document.getElementById("btnAddSOAP")?.click();
});

document.getElementById("btnToggleEwsSubtab")?.addEventListener("click", () => {
    const ewsBlock = document.getElementById("ewsObservasiBlock");
    const poBlock = document.getElementById("pemberianObatBlock");
    const soapPane = document.getElementById("cpptSoapPane");
    const btn = document.getElementById("btnToggleEwsSubtab");
    const btnPo = document.getElementById("btnTogglePemberianObatSubtab");
    if (!ewsBlock || !soapPane) return;
    const openingEws = ewsBlock.classList.contains("hidden");
    if (openingEws) {
        ewsBlock.classList.remove("hidden");
        poBlock?.classList.add("hidden");
        soapPane.classList.add("hidden");
        btn?.classList.remove("soap-action-outline");
        btn?.classList.add("soap-action-primary");
        btnPo?.classList.remove("soap-action-primary");
        btnPo?.classList.add("soap-action-outline");
    } else {
        ewsBlock.classList.add("hidden");
        soapPane.classList.remove("hidden");
        btn?.classList.remove("soap-action-primary");
        btn?.classList.add("soap-action-outline");
    }
});

/* =====================================================
   AMBIL DARI TROLI EMERGENCY DI PANEL PASIEN IGD
   ===================================================== */
let _teModalItems = [];

async function loadTroliEmergencyPasien(kunjunganId) {
    const box = document.getElementById("troliEmergencyPasienBox");
    const tbody = document.getElementById("tbodyTroliPasien");
    if (!box || !tbody || !kunjunganId) return;
    try {
        const res = await fetch(`/api/rawat_darurat/troli_emergency/kunjungan/${kunjunganId}`);
        const json = await res.json();
        const rows = json.data || [];
        if (!rows.length) {
            box.style.display = "none";
            tbody.innerHTML = "";
            return;
        }
        box.style.display = "block";
        tbody.innerHTML = rows.map(r => `
            <tr>
                <td>${escRwy(r.tanggal)}</td>
                <td>${escRwy(r.nama_troli)}</td>
                <td><strong>${escRwy(r.nama_obat)}</strong></td>
                <td style="text-align:right;"><strong>${r.qty}</strong> ${escRwy(r.satuan)}</td>
                <td>${escRwy(r.catatan || "-")}</td>
                <td>${escRwy(r.petugas)}</td>
            </tr>
        `).join("");
    } catch (e) {
        console.error("loadTroliEmergencyPasien error:", e);
    }
}

async function openAmbilTroliModal() {
    if (!currentKunjunganID) return;
    const modal = document.getElementById("modalAmbilTroliEmergency");
    const sel = document.getElementById("te_modal_troli_id");
    if (!modal || !sel) return;

    try {
        const res = await fetch("/api/rawat_darurat/troli_emergency/troli");
        const json = await res.json();
        const trolis = json.data || [];
        if (!trolis.length) {
            alert("Belum ada Troli Emergency yang terdaftar. Silakan tambahkan dulu di menu Troli Emergency.");
            return;
        }
        sel.innerHTML = trolis.map(t =>
            `<option value="${t.troli_id}">${escRwy(t.kode_troli)} — ${escRwy(t.nama_troli)} (${escRwy(t.status_segel)})</option>`
        ).join("");
        document.getElementById("te_modal_search").value = "";
        document.getElementById("te_modal_keterangan").value = "";
        modal.classList.remove("hidden");
        await loadTroliItemsForModal();
    } catch (e) {
        console.error("openAmbilTroliModal error:", e);
    }
}

async function loadTroliItemsForModal() {
    const troliId = document.getElementById("te_modal_troli_id")?.value;
    const tbody = document.getElementById("te_modal_tbody");
    if (!troliId || !tbody) return;
    const q = (document.getElementById("te_modal_search")?.value || "").trim();
    const res = await fetch(`/api/rawat_darurat/troli_emergency/${troliId}/items?q=${encodeURIComponent(q)}`);
    const json = await res.json();
    _teModalItems = (json.data || []).filter(it => it.qty_tersedia > 0);
    if (!_teModalItems.length) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:16px; color:#64748b;">Tidak ada item tersedia di troli ini.</td></tr>`;
        return;
    }
    tbody.innerHTML = _teModalItems.map(it => `
        <tr>
            <td><strong>${escRwy(it.nama_obat)}</strong> <small>(${escRwy(it.satuan)})</small></td>
            <td>${escRwy(it.no_batch)}</td>
            <td>${escRwy(it.tgl_expired)}</td>
            <td style="text-align:right;"><strong>${it.qty_tersedia}</strong></td>
            <td style="text-align:center;">
                <input type="number" class="te-ambil-qty" data-detail-id="${it.troli_detail_id}" min="0" max="${it.qty_tersedia}" step="1" value="" placeholder="0"
                    style="width:70px; padding:4px 6px; border:1px solid #cbd5e1; border-radius:5px; text-align:right;">
            </td>
            <td>
                <input type="text" class="te-ambil-catatan" data-detail-id="${it.troli_detail_id}" placeholder="Opsional..."
                    style="width:100%; padding:4px 6px; border:1px solid #cbd5e1; border-radius:5px;">
            </td>
        </tr>
    `).join("");
}

document.getElementById("btnAmbilTroliEmergency")?.addEventListener("click", openAmbilTroliModal);
document.getElementById("btnCloseTroliModal")?.addEventListener("click", () => document.getElementById("modalAmbilTroliEmergency")?.classList.add("hidden"));
document.getElementById("btnBatalTroliModal")?.addEventListener("click", () => document.getElementById("modalAmbilTroliEmergency")?.classList.add("hidden"));
document.getElementById("te_modal_troli_id")?.addEventListener("change", loadTroliItemsForModal);
document.getElementById("te_modal_search")?.addEventListener("input", loadTroliItemsForModal);

document.getElementById("btnSimpanTroliPemakaian")?.addEventListener("click", async () => {
    const troliId = document.getElementById("te_modal_troli_id")?.value;
    const items = [];
    document.querySelectorAll(".te-ambil-qty").forEach(inp => {
        const qty = Number(inp.value || 0);
        if (qty > 0) {
            const did = inp.dataset.detailId;
            const cat = document.querySelector(`.te-ambil-catatan[data-detail-id="${did}"]`)?.value?.trim() || "";
            items.push({ troli_detail_id: Number(did), qty, catatan: cat });
        }
    });
    if (!items.length) {
        alert("Isi jumlah (Qty) minimal 1 item yang diambil dari troli.");
        return;
    }

    const payload = {
        troli_id: Number(troliId),
        kunjungan_id: currentKunjunganID,
        pasien_id: currentPasienMeta?.pasien_id || null,
        keterangan: document.getElementById("te_modal_keterangan")?.value?.trim() || "",
        items
    };
    const res = await fetch("/api/rawat_darurat/troli_emergency/pemakaian", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
    });
    const json = await res.json();
    if (!json.success) {
        alert(json.message || "Gagal mencatat pemakaian troli");
        return;
    }
    document.getElementById("modalAmbilTroliEmergency")?.classList.add("hidden");
    await loadTroliEmergencyPasien(currentKunjunganID);
    if (typeof Swal !== "undefined") {
        Swal.fire({
            icon: "success",
            title: "Tercatat dari Troli Emergency",
            text: json.message,
            timer: 2600,
            showConfirmButton: false
        });
    } else {
        alert(json.message);
    }
});

// Autocomplete cepat di #inputRad
(function initRadiologiAutocompleteRD() {
    const input = document.getElementById("inputRad");
    const dropdown = document.getElementById("dropdownRad");
    if (!input || !dropdown) return;
    let acTimer = null;
    input.addEventListener("input", () => {
        clearTimeout(acTimer);
        const q = input.value.trim();
        if (!q) {
            dropdown.style.display = "none";
            return;
        }
        acTimer = setTimeout(async () => {
            try {
                const res = await fetch(`/api/radiologi_rd/list?q=${encodeURIComponent(q)}&page=1&per_page=15`);
                const json = await res.json();
                const items = json.data || [];
                dropdown.innerHTML = "";
                if (!items.length) {
                    dropdown.innerHTML = `<div class="dropdown-item">Pemeriksaan tidak ditemukan</div>`;
                    dropdown.style.display = "block";
                    return;
                }
                items.forEach(item => {
                    const div = document.createElement("div");
                    div.className = "dropdown-item";
                    div.innerHTML = `<strong>${escRwy(item.nama)}</strong> <span style="float:right; font-size:11px; color:#475569;">${escRwy(item.radiologi_modalitas_nama)} • Rp ${Number(item.tarif || 0).toLocaleString("id-ID")}</span>`;
                    div.addEventListener("click", () => {
                        addOrderRadiologi(item);
                        input.value = "";
                        dropdown.style.display = "none";
                    });
                    dropdown.appendChild(div);
                });
                dropdown.style.display = "block";
            } catch (e) {
                console.error("Autocomplete rad error:", e);
            }
        }, 200);
    });
    document.addEventListener("click", (e) => {
        if (!dropdown.contains(e.target) && e.target !== input) {
            dropdown.style.display = "none";
        }
    });
})();

// ===========================================================
// PEMICU OTOMATIS SURAT KRONOLOGI KEJADIAN (KLAIM BPJS)
// ===========================================================
window.evaluateSuratKronologiTrigger = async function () {
    const banner = document.getElementById("bpjsKronologiAlertBanner");
    if (!banner || !currentKunjunganID) return;

    const caraBayar = (document.getElementById("panelPasienCaraBayar")?.textContent || "").toUpperCase();
    const penjamin = (document.getElementById("panelPasienPenjamin")?.textContent || "").toUpperCase();
    const isBpjs = caraBayar.includes("BPJS") || penjamin.includes("BPJS");

    const isTraumaChecked = !!document.getElementById("triaseIsTrauma")?.checked;
    const hasTraumaIcd = Array.isArray(diagnosa10List) && diagnosa10List.some((d) =>
        /^([ST]\d{2}|[VWXY]\d{2})/i.test(String(d.kode || "").trim())
    );

    if (!isBpjs || (!isTraumaChecked && !hasTraumaIcd)) {
        banner.classList.add("hidden");
        return;
    }

    banner.classList.remove("hidden");
    const txtEl = document.getElementById("bpjsKronologiAlertText");
    const btnBuat = document.getElementById("btnBannerSuratKronologi");
    const btnCetak = document.getElementById("btnBannerCetakKronologi");

    try {
        const res = await fetch(`/api/rawat_darurat/surat_kronologi/${currentKunjunganID}`);
        const data = await res.json();
        if (data.success && data.kronologi?.kronologi_id) {
            banner.style.background = "#dcfce7";
            banner.style.borderColor = "#22c55e";
            if (txtEl) {
                txtEl.style.color = "#166534";
                txtEl.textContent = "✅ Surat Kronologi Kejadian (Klaim BPJS) sudah tersimpan untuk kunjungan ini.";
            }
            if (btnBuat) btnBuat.textContent = "✏️ Edit Surat Kronologi";
            if (btnCetak) {
                btnCetak.href = `/klinik/print/surat-kronologi/${currentKunjunganID}`;
                btnCetak.classList.remove("hidden");
            }
        } else {
            banner.style.background = "#fef3c7";
            banner.style.borderColor = "#f59e0b";
            if (txtEl) {
                txtEl.style.color = "#92400e";
                txtEl.textContent = "⚠️ Pasien BPJS dengan kasus Trauma / Cedera (ICD-10 S00–T98 / V01–Y98): lengkapi Surat Kronologi Kejadian agar klaim tidak pending.";
            }
            if (btnBuat) btnBuat.textContent = "📝 Buat Surat Kronologi";
            btnCetak?.classList.add("hidden");
        }
    } catch (err) {
        console.error("evaluateSuratKronologiTrigger error:", err);
    }
};

document.getElementById("btnSuratKronologiHeader")?.addEventListener("click", () => {
    if (currentKunjunganID && typeof window.openSuratKronologiModal === "function") {
        window.openSuratKronologiModal(currentKunjunganID);
    }
});

document.getElementById("btnBannerSuratKronologi")?.addEventListener("click", () => {
    if (currentKunjunganID && typeof window.openSuratKronologiModal === "function") {
        window.openSuratKronologiModal(currentKunjunganID);
    }
});



