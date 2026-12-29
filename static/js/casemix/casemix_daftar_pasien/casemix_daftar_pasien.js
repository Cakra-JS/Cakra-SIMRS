
/* =====================================================
   CASEMIX - DAFTAR PASIEN
   DSmartHealth
===================================================== */

const casemixState = {
    page: 1,
    perPage: 20,
    totalPages: 0,
    totalData: 0,
    sudahTampil: false,
    sedangMemuat: false,
    filterPenjaminLoaded: false,
    controller: null,
    filterAktif: null
};

const CASEMIX_API = "/api/casemix/daftar-pasien";

const CASEMIX_PERMISSION = window.CASEMIX_PERMISSIONS || {
    can_view: false,
    can_add: false,
    can_edit: false,
    can_delete: false
};

/* =====================================================
   INITIALIZE
===================================================== */

document.addEventListener("DOMContentLoaded", function() {
    initCasemixDaftarPasien();
});

function initCasemixDaftarPasien() {
    if (!window.CASEMIX_PERMISSIONS?.can_view) return;

    kosongkanTampilanCasemix();
    initFilterTanggalCasemix();
    initEventFilterCasemix();
    initEventPaginationCasemix();
    initEventAksiDokumenCasemix();
    initFilterPenjaminCasemix();
}

/* =====================================================
   ELEMENT HELPER
===================================================== */

function casemixElement(id) {
    return document.getElementById(`casemixDaftarPasien_${id}`);
}

function setTextCasemix(id, value) {
    const element = casemixElement(id);
    if (element) element.textContent = value;
}

function setNilaiCasemix(id, value) {
    setTextCasemix(id, formatAngkaCasemix(value));
}

function setDisabledCasemix(id, disabled) {
    const element = casemixElement(id);
    if (element) element.disabled = disabled;
}

/* =====================================================
   FORMAT DATA
===================================================== */

function formatAngkaCasemix(value) {
    return Number(value || 0).toLocaleString("id-ID");
}

function escapeHtmlCasemix(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function formatTanggalCasemix(value) {
    if (!value) return "-";

    const tanggal = String(value).substring(0, 10);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) {
        return tanggal;
    }

    const [tahun, bulan, hari] = tanggal.split("-");
    return `${hari}/${bulan}/${tahun}`;
}

/* =====================================================
   TANGGAL FILTER
===================================================== */

function initFilterTanggalCasemix() {
    const tanggalAwal = casemixElement("tanggalAwal");
    const tanggalAkhir = casemixElement("tanggalAkhir");

    [tanggalAwal, tanggalAkhir].forEach(input => {
        if (!input) return;

        input.addEventListener("keydown", function(e) {
            if (e.key === "Enter") {
                e.preventDefault();
                tampilkanDaftarCasemix();
            }
        });
    });
}

function tanggalKeISO(value) {
    if (!value) return "";

    const tanggal = value.trim();

    if (/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) {
        return tanggal;
    }

    const cocok = tanggal.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);

    if (cocok) {
        return `${cocok[3]}-${cocok[2]}-${cocok[1]}`;
    }

    return "";
}

/* =====================================================
   KOSONGKAN TAMPILAN AWAL
===================================================== */

function kosongkanTampilanCasemix() {
    const container = casemixElement("listContainer");
    const empty = casemixElement("kondisiKosong");

    if (container) container.innerHTML = "";
    if (empty) empty.style.display = "none";

    setNilaiCasemix("totalKunjungan", 0);
    setNilaiCasemix("totalBelumPulang", 0);
    setNilaiCasemix("totalSudahPulang", 0);
    setNilaiCasemix("totalPerluVerifikasi", 0);

    setTextCasemix("labelJumlahData", "0 data");
    setTextCasemix("infoPagination", "Menampilkan 0 data");
    setTextCasemix("labelHalaman", "Halaman 1");

    setDisabledCasemix("btnPrev", true);
    setDisabledCasemix("btnNext", true);
}

/* =====================================================
   EVENT FILTER
===================================================== */

function initEventFilterCasemix() {
    const btnCari = casemixElement("btnCari");
    const btnReset = casemixElement("btnReset");
    const btnRefresh = casemixElement("btnRefresh");
    const pencarian = casemixElement("filterPencarian");

    if (btnCari) {
        btnCari.addEventListener("click", tampilkanDaftarCasemix);
    }

    if (btnReset) {
        btnReset.addEventListener("click", resetFilterCasemix);
    }

    if (btnRefresh) {
        btnRefresh.addEventListener("click", function() {
            if (!casemixState.sudahTampil) return;
            loadDaftarCasemix(casemixState.page);
        });
    }

    if (pencarian) {
        pencarian.addEventListener("keydown", function(e) {
            if (e.key !== "Enter") return;

            e.preventDefault();
            tampilkanDaftarCasemix();
        });
    }
}

/* =====================================================
   RESET FILTER
===================================================== */

function resetFilterCasemix() {
    const daftarFilter = [
        "tanggalAwal",
        "tanggalAkhir",
        "filterPelayanan",
        "filterStatusPulang",
        "filterPenjamin",
        "filterStatus",
        "filterPencarian"
    ];

    daftarFilter.forEach(id => {
        const element = casemixElement(id);
        if (element) element.value = "";
    });

    if (casemixState.controller) {
        casemixState.controller.abort();
    }

    casemixState.controller = null;
    casemixState.sedangMemuat = false;
    casemixState.filterAktif = null;
    casemixState.sudahTampil = false;
    casemixState.page = 1;
    casemixState.totalPages = 0;
    casemixState.totalData = 0;

    kosongkanTampilanCasemix();
}

/* =====================================================
   FILTER PENJAMIN
   DIMUAT SAAT DROPDOWN DIGUNAKAN
===================================================== */

function initFilterPenjaminCasemix() {
    const select = casemixElement("filterPenjamin");
    if (!select) return;

    select.addEventListener("focus", function() {
        if (casemixState.filterPenjaminLoaded) return;
        loadFilterPenjaminCasemix();
    });
}

async function loadFilterPenjaminCasemix() {
    const select = casemixElement("filterPenjamin");
    if (!select) return;

    try {
        const response = await fetch(`${CASEMIX_API}/filter`, {
            method: "GET",
            headers: {
                "Accept": "application/json"
            }
        });

        const result = await response.json();

        if (!response.ok || result.success !== true) {
            throw new Error(result.message || "Gagal mengambil data penjamin.");
        }

        const nilaiTerpilih = select.value;

        select.innerHTML = '<option value="">Semua Penjamin</option>';

        (result.penjamin || []).forEach(item => {
            const option = document.createElement("option");
            option.value = item.id;
            option.textContent = item.nama || "-";
            select.appendChild(option);
        });

        select.value = nilaiTerpilih;
        casemixState.filterPenjaminLoaded = true;

    } catch (error) {
        console.error("ERROR FILTER CASEMIX:", error);
        tampilkanPesanCasemix("Gagal memuat penjamin: " + error.message);
    }
}

/* =====================================================
   AMBIL FILTER
===================================================== */

function getFilterCasemix() {
    return {
        start_date: tanggalKeISO(
            casemixElement("tanggalAwal")?.value || ""
        ),
        end_date: tanggalKeISO(
            casemixElement("tanggalAkhir")?.value || ""
        ),
        pelayanan: casemixElement("filterPelayanan")?.value || "",
        status_pulang: casemixElement("filterStatusPulang")?.value || "",
        penjamin: casemixElement("filterPenjamin")?.value || "",
        status: casemixElement("filterStatus")?.value || "",
        search: casemixElement("filterPencarian")?.value.trim() || ""
    };
}

/* =====================================================
   VALIDASI FILTER
===================================================== */

function validasiFilterCasemix(filter) {
    const awalInput = casemixElement("tanggalAwal")?.value.trim() || "";
    const akhirInput = casemixElement("tanggalAkhir")?.value.trim() || "";

    if (awalInput && !filter.start_date) {
        return "Format tanggal awal harus DD/MM/YYYY atau YYYY-MM-DD.";
    }

    if (akhirInput && !filter.end_date) {
        return "Format tanggal akhir harus DD/MM/YYYY atau YYYY-MM-DD.";
    }

    if (
        filter.start_date &&
        filter.end_date &&
        filter.start_date > filter.end_date
    ) {
        return "Tanggal awal tidak boleh melebihi tanggal akhir.";
    }

    return "";
}

/* =====================================================
   TOMBOL TAMPILKAN
===================================================== */

function tampilkanDaftarCasemix() {
    if (!CASEMIX_PERMISSION.can_view) return;

    const filter = getFilterCasemix();
    const error = validasiFilterCasemix(filter);

    if (error) {
        tampilkanPesanCasemix(error, "warning");
        return;
    }

    casemixState.filterAktif = filter;
    casemixState.page = 1;
    casemixState.sudahTampil = true;

    loadDaftarCasemix(1);
}

/* =====================================================
   LOAD DAFTAR PASIEN
===================================================== */

async function loadDaftarCasemix(page = 1) {
    const container = casemixElement("listContainer");
    if (!container || !CASEMIX_PERMISSION.can_view) return;

    if (casemixState.controller) {
        casemixState.controller.abort();
    }

    const filter = casemixState.filterAktif || getFilterCasemix();

    const params = new URLSearchParams({
        start_date: filter.start_date || "",
        end_date: filter.end_date || "",
        pelayanan: filter.pelayanan || "",
        status_pulang: filter.status_pulang || "",
        penjamin: filter.penjamin || "",
        search: filter.search || "",
        page: String(page),
        per_page: String(casemixState.perPage)
    });

    const controller = new AbortController();

    casemixState.controller = controller;
    casemixState.sedangMemuat = true;

    tampilkanLoadingCasemix();

    try {
        const response = await fetch(
            `${CASEMIX_API}/list?${params.toString()}`,
            {
                method: "GET",
                headers: {
                    "Accept": "application/json"
                },
                signal: controller.signal
            }
        );

        const result = await response.json();

        if (!response.ok || result.success !== true) {
            throw new Error(
                result.message || "Gagal mengambil daftar pasien Casemix."
            );
        }

        if (casemixState.controller !== controller) return;

        const pagination = result.pagination || {};

        casemixState.page = Number(pagination.page || page);
        casemixState.totalPages = Number(pagination.total_pages || 0);
        casemixState.totalData = Number(pagination.total_data || 0);

        renderSummaryCasemix(result.summary || {});
        renderDaftarCasemix(result.data || []);
        renderPaginationCasemix(pagination);

    } catch (error) {
        if (error.name === "AbortError") return;

        console.error("ERROR LOAD CASEMIX:", error);
        tampilkanErrorCasemix(error.message);

    } finally {
        if (casemixState.controller === controller) {
            casemixState.sedangMemuat = false;
            casemixState.controller = null;
        }
    }
}

/* =====================================================
   LOADING
===================================================== */

function tampilkanLoadingCasemix() {
    const container = casemixElement("listContainer");
    const empty = casemixElement("kondisiKosong");

    if (!container) return;

    if (empty) empty.style.display = "none";

    container.innerHTML = `
        <div class="casemix-loading">
            <span class="casemix-loading-spinner"></span>
            <span>Memuat data kunjungan pasien...</span>
        </div>
    `;

    setDisabledCasemix("btnCari", true);
    setDisabledCasemix("btnRefresh", true);
    setDisabledCasemix("btnPrev", true);
    setDisabledCasemix("btnNext", true);
}

/* =====================================================
   ERROR
===================================================== */

function tampilkanErrorCasemix(message) {
    const container = casemixElement("listContainer");
    const empty = casemixElement("kondisiKosong");

    if (!container) return;

    if (empty) empty.style.display = "none";

    container.innerHTML = `
        <div class="casemix-error-state">
            <strong>Gagal mengambil data</strong>
            <span>${escapeHtmlCasemix(message || "Terjadi kesalahan.")}</span>
        </div>
    `;

    setDisabledCasemix("btnCari", false);
    setDisabledCasemix("btnRefresh", false);
    setDisabledCasemix("btnPrev", true);
    setDisabledCasemix("btnNext", true);

    tampilkanPesanCasemix(message || "Gagal memuat data.", "error");
}

function tampilkanPesanCasemix(pesan, icon = "error") {
    if (typeof Swal !== "undefined") {
        Swal.fire({
            icon,
            title: icon === "warning" ? "Perhatian" : "Informasi",
            text: pesan,
            confirmButtonColor: "#084772"
        });
    } else {
        alert(pesan);
    }
}

/* =====================================================
   SUMMARY
===================================================== */

function renderSummaryCasemix(summary) {
    setNilaiCasemix("totalKunjungan", summary.total_kunjungan);
    setNilaiCasemix("totalBelumPulang", summary.belum_pulang);
    setNilaiCasemix("totalSudahPulang", summary.sudah_pulang);
    setNilaiCasemix("totalPerluVerifikasi", summary.perlu_verifikasi);
}

/* =====================================================
   RENDER CARD PASIEN
===================================================== */

function renderDaftarCasemix(data) {
    const container = casemixElement("listContainer");
    const empty = casemixElement("kondisiKosong");

    if (!container) return;

    container.innerHTML = "";

    if (!Array.isArray(data) || data.length === 0) {
        if (empty) empty.style.display = "block";

        setTextCasemix("labelJumlahData", "0 data");
        return;
    }

    if (empty) empty.style.display = "none";

    data.forEach(item => {
        container.insertAdjacentHTML(
            "beforeend",
            renderCardPasienCasemix(item)
        );
    });

    setTextCasemix(
        "labelJumlahData",
        `${formatAngkaCasemix(casemixState.totalData)} data`
    );
}

function renderCardPasienCasemix(item) {
    const pasien = item.pasien || {};
    const sep = item.sep || {};

    const nama = escapeHtmlCasemix(pasien.nama || "-");
    const noRM = escapeHtmlCasemix(pasien.no_rm || "-");
    const noSEP = escapeHtmlCasemix(sep.no_sep || "-");
    const umur = escapeHtmlCasemix(pasien.umur || "-");
    const nomorKunjungan = escapeHtmlCasemix(item.nomor_kunjungan || "-");
    const ruangan = escapeHtmlCasemix(item.ruangan || "-");
    const dokter = escapeHtmlCasemix(item.dokter || "-");
    const penjamin = escapeHtmlCasemix(item.penjamin || item.cara_bayar || "-");
    const tanggal = formatTanggalCasemix(item.tanggal_kunjungan);

    const jenisPelayanan = String(item.jenis_pelayanan || "RJ").toUpperCase();
    const labelPelayanan = jenisPelayanan === "RI" ? "Rawat Inap" : "Rawat Jalan";

    const statusPulang = renderStatusPulangCasemix(item.status_pulang);
    const statusCasemix = renderStatusCasemix(item.status_casemix);

    return `
        <article class="casemix-patient-card"
                 data-kunjungan-id="${escapeHtmlCasemix(item.kunjungan_id || "")}"
                 data-kunjungan-inap-id="${escapeHtmlCasemix(item.kunjungan_inap_id || "")}">

            <div class="casemix-patient-header">

                <div class="casemix-patient-identity">
                    <h4>${nama}</h4>

                    <div class="casemix-patient-number">
                        <span>RM: ${noRM}</span>
                        <span class="separator">·</span>
                        <span>SEP: ${noSEP}</span>
                    </div>

                    <div class="casemix-patient-detail">
                        <span>${escapeHtmlCasemix(labelPelayanan)}</span>
                        <span class="separator">·</span>
                        <span>${ruangan}</span>
                    </div>

                    <div class="casemix-patient-detail">
                        <span>Kunjungan: ${nomorKunjungan}</span>
                        <span class="separator">·</span>
                        <span>${escapeHtmlCasemix(tanggal)}</span>
                        <span class="separator">·</span>
                        <span>${umur}</span>
                    </div>

                    <div class="casemix-patient-detail">
                        <span>Dokter: ${dokter}</span>
                    </div>
                </div>

                <div class="casemix-patient-status">
                    ${statusPulang}
                    <span class="casemix-patient-penjamin">${penjamin}</span>
                    ${statusCasemix}
                </div>

            </div>

            <div class="casemix-patient-divider"></div>

            <div class="casemix-access-section">
                <div class="casemix-access-title">
                    AKSES DATA PASIEN
                </div>

                <div class="casemix-access-grid">
                    ${renderAksiDokumenCasemix(item)}
                </div>
            </div>

            <div class="casemix-patient-footer">
                <small>Klik ikon untuk membuka data kunjungan</small>
                <span class="casemix-grouping-status grouping-belum">
                    ${escapeHtmlCasemix(item.status_casemix || "Belum Verifikasi")}
                </span>
            </div>

        </article>
    `;
}

/* =====================================================
   STATUS PULANG
===================================================== */

function renderStatusPulangCasemix(status) {
    const value = String(status || "").toUpperCase();

    if (value === "SUDAH_PULANG") {
        return `
            <span class="casemix-badge badge-pulang">
                Sudah Pulang
            </span>
        `;
    }

    return `
        <span class="casemix-badge badge-belum-pulang">
            Belum Pulang
        </span>
    `;
}

/* =====================================================
   STATUS CASEMIX
===================================================== */

function renderStatusCasemix(status) {
    const daftarStatus = {
        BELUM_VERIFIKASI: ["Belum Verifikasi", "badge-belum"],
        VERIFIKASI: ["Verifikasi", "badge-verifikasi"],
        BERKAS_TIDAK_LENGKAP: ["Berkas Tidak Lengkap", "badge-belum"],
        SIAP_CODING: ["Siap Coding", "badge-verifikasi"],
        SUDAH_CODING: ["Sudah Coding", "badge-verifikasi"],
        SUDAH_GROUPING: ["Sudah Grouping", "badge-pulang"],
        SIAP_KLAIM: ["Siap Klaim", "badge-pulang"],
        PENDING: ["Pending", "badge-belum"]
    };

    const value = String(status || "BELUM_VERIFIKASI").toUpperCase();
    const item = daftarStatus[value] || ["Belum Verifikasi", "badge-belum"];

    return `
        <span class="casemix-badge ${item[1]}">
            ${escapeHtmlCasemix(item[0])}
        </span>
    `;
}

/* =====================================================
   AKSI DOKUMEN
===================================================== */

function renderAksiDokumenCasemix(item) {
    const dokumen = item.dokumen || {};

    const daftarAksi = [
        { action: "idrg", label: "iDRG", icon: "▤", status: "status-kosong" },
        { action: "inacbg", label: "INA-CBG", icon: "▥", status: "status-kosong" },
        { action: "berkas", label: "Berkas", icon: "▣", status: "status-perhatian" },
        { action: "lab", label: "Lab", icon: "⚗", status: statusDokumenCasemix(dokumen.laboratorium) },
        { action: "radiologi", label: "Radiologi", icon: "⌗", status: statusDokumenCasemix(dokumen.radiologi) },
        { action: "operasi", label: "Operasi", icon: "▤", status: statusDokumenCasemix(dokumen.operasi) },
        { action: "cppt", label: "CPPT", icon: "✚", status: statusDokumenCasemix(dokumen.cppt ?? dokumen.soap) },
        { action: "resume", label: "Resume", icon: "▤", status: statusDokumenCasemix(dokumen.resume) },
        { action: "icd10", label: "ICD-10", icon: "◇", status: statusDokumenCasemix(dokumen.icd10) },
        { action: "icd9", label: "ICD-9", icon: "⌁", status: statusDokumenCasemix(dokumen.icd9) },
        { action: "sep", label: "SEP", icon: "♧", status: statusDokumenCasemix(dokumen.sep) },
        { action: "resep", label: "Resep", icon: "◇", status: statusDokumenCasemix(dokumen.resep) },
        { action: "billing", label: "Billing", icon: "▱", status: statusDokumenCasemix(dokumen.billing ?? dokumen.pembayaran) }
    ];

    return daftarAksi.map(aksi => `
        <button type="button"
                class="casemix-access-item"
                data-action="${aksi.action}"
                data-status="${aksi.status}"
                data-kunjungan-id="${escapeHtmlCasemix(item.kunjungan_id || "")}"
                data-kunjungan-inap-id="${escapeHtmlCasemix(item.kunjungan_inap_id || "")}"
                title="${aksi.label}"
                aria-label="${aksi.label}">

            <span class="access-icon ${aksi.status}">
                ${aksi.icon}
            </span>

            <span>${aksi.label}</span>
        </button>
    `).join("");
}

function statusDokumenCasemix(tersedia) {
    if (tersedia === true) return "status-lengkap";
    if (tersedia === null) return "status-perhatian";
    return "status-kosong";
}

/* =====================================================
   EVENT AKSI DOKUMEN
===================================================== */


function initEventAksiDokumenCasemix() {

    // Hindari listener terpasang berulang
    if (window._casemixAksiListener) return;

    window._casemixAksiListener = true;

    document.addEventListener("click", function(e) {

        const button = e.target.closest(
            ".casemix-access-item"
        );

        if (!button) return;

        const data = {
            action: button.dataset.action,
            kunjungan_id: button.dataset.kunjunganId,
            kunjungan_inap_id:
                button.dataset.kunjunganInapId || null
        };

        console.log("CASEMIX CLICK:", data);

        if (!data.kunjungan_id) {
            console.error("ID kunjungan tidak ditemukan.");
            return;
        }

        bukaAksiDokumenCasemix(data);

    });

}


/* =====================================================
   BUKA AKSI DOKUMEN
===================================================== */

function bukaAksiDokumenCasemix(data) {
    const daftarAksi = {
        idrg: "Grouping iDRG",
        inacbg: "Grouping INA-CBG",
        berkas: "Kelengkapan Berkas",
        lab: "Laboratorium",
        radiologi: "Radiologi",
        operasi: "Laporan Operasi",
        cppt: "CPPT",
        resume: "Resume Medis",
        icd10: "Diagnosis ICD-10",
        icd9: "Prosedur ICD-9-CM",
        sep: "SEP BPJS",
        resep: "E-Resep",
        billing: "Billing"
    };

    const namaAksi = daftarAksi[data.action] || "Dokumen";

    // Gunakan variabel permission yang benar
    if (!CASEMIX_PERMISSION.can_view) {
        console.warn("Akses Casemix tidak diizinkan.");
        return;
    }

    // POPUP iDRG
    if (data.action === "idrg") {
        console.log("Membuka popup iDRG:", data);

        if (typeof openIdrgCasemix !== "function") {
            console.error("Fungsi openIdrgCasemix belum tersedia.");
            alert("Fungsi popup iDRG belum dimuat.");
            return;
        }

        openIdrgCasemix(data);
        return;
    }

    // POPUP INA-CBG
    if (data.action === "inacbg") {

        if (typeof openInacbgCasemix !== "function") {
            console.error("Fungsi openInacbgCasemix belum tersedia.");
            alert("JS INA-CBG belum dimuat.");
            return;
        }

        openInacbgCasemix(data);
        return;
    }

    // POPUP LABORATORIUM
    if (data.action === "lab") {
        openLabCasemix(data.kunjungan_id);
        return;
    }

    // POPUP RADIOLOGI
    if (data.action === "radiologi") {
        if (typeof openRadiologiCasemix !== "function") {
            console.error("Fungsi openRadiologiCasemix belum tersedia.");
            alert("Fungsi popup Radiologi belum dimuat.");
            return;
        }

        openRadiologiCasemix(data.kunjungan_id);
        return;
    }

    document.dispatchEvent(
        new CustomEvent("casemix:open-document", {
            detail: {
                ...data,
                nama: namaAksi,
                permissions: window.CASEMIX_PERMISSIONS
            }
        })
    );
}

/* =====================================================
   PAGINATION
===================================================== */

function initEventPaginationCasemix() {
    const btnPrev = casemixElement("btnPrev");
    const btnNext = casemixElement("btnNext");

    if (btnPrev) {
        btnPrev.addEventListener("click", function() {
            if (casemixState.page <= 1) return;
            loadDaftarCasemix(casemixState.page - 1);
        });
    }

    if (btnNext) {
        btnNext.addEventListener("click", function() {
            if (casemixState.page >= casemixState.totalPages) return;
            loadDaftarCasemix(casemixState.page + 1);
        });
    }
}

function renderPaginationCasemix(pagination) {
    const page = Number(pagination.page || 1);
    const totalPages = Number(pagination.total_pages || 0);
    const totalData = Number(pagination.total_data || 0);
    const perPage = Number(pagination.per_page || casemixState.perPage);

    const mulai = totalData > 0
        ? ((page - 1) * perPage) + 1
        : 0;

    const sampai = Math.min(page * perPage, totalData);

    setTextCasemix(
        "infoPagination",
        `Menampilkan ${formatAngkaCasemix(mulai)} - ${formatAngkaCasemix(sampai)} dari ${formatAngkaCasemix(totalData)} data`
    );

    setTextCasemix(
        "labelHalaman",
        `Halaman ${page} dari ${totalPages || 1}`
    );

    setDisabledCasemix("btnPrev", pagination.has_previous !== true);
    setDisabledCasemix("btnNext", pagination.has_next !== true);
    setDisabledCasemix("btnCari", false);
    setDisabledCasemix("btnRefresh", false);
}

/* =====================================================
   LOAD PROFIL KLINIK CASEMIX
   Digunakan bersama oleh seluruh dokumen Casemix
===================================================== */

let CASEMIX_PROFIL = null;

async function loadProfilCasemix(forceReload = false) {

    // Gunakan cache jika profil sudah pernah diambil
    if (CASEMIX_PROFIL && !forceReload) {
        return CASEMIX_PROFIL;
    }

    try {
        const response = await fetch(
            "/api/admin/profil_rs/get",
            {
                method: "GET",
                headers: {
                    "Accept": "application/json"
                },
                credentials: "same-origin"
            }
        );

        const result = await response.json();

        if (!response.ok || !result.success || !result.data) {
            console.warn("Profil klinik belum tersedia");
            return null;
        }

        CASEMIX_PROFIL = result.data;

        return CASEMIX_PROFIL;

    } catch (error) {
        console.error("Gagal mengambil profil klinik:", error);
        return null;
    }
}


/* =====================================================
   CASEMIX - LABORATORIUM
   POPUP LAPORAN HASIL LABORATORIUM
===================================================== */

let casemixLabData = null;
let casemixLabController = null;
let casemixLabProfil = null;

/* =====================================================
   HELPER FORMAT DAN ESCAPE
===================================================== */

function escapeHtmlLabCasemix(value) {
    if (value === null || value === undefined) return "-";

    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function nilaiLabCasemix(obj, keys, fallback = "-") {
    if (!obj) return fallback;

    for (const key of keys) {
        if (
            obj[key] !== undefined &&
            obj[key] !== null &&
            String(obj[key]).trim() !== ""
        ) {
            return obj[key];
        }
    }

    return fallback;
}

function formatTanggalLabCasemix(value, withTime = true) {
    if (!value) return "-";

    const tanggalNormal = String(value).replace(
        /(\.\d{3})\d+/,
        "$1"
    );

    const tanggal = new Date(tanggalNormal);

    if (isNaN(tanggal.getTime())) return value;

    return new Intl.DateTimeFormat("id-ID", {
        day: "2-digit",
        month: "long",
        year: "numeric",
        ...(withTime ? {
            hour: "2-digit",
            minute: "2-digit",
            hourCycle: "h23"
        } : {})
    }).format(tanggal);
}

function formatNilaiRujukanLabCasemix(detail) {
    const min = detail.nilai_normal_min;
    const max = detail.nilai_normal_max;

    if (min == null && max == null) return "-";
    if (min == null) return `≤ ${max}`;
    if (max == null) return `≥ ${min}`;

    return `${min} - ${max}`;
}

/* =====================================================
   AMBIL HEADER PASIEN BERDASARKAN ORDER
===================================================== */

/* =====================================================
   HEADER LAB CASEMIX
   MENYESUAIKAN STRUKTUR JSON API
===================================================== */

function getHeaderLabCasemix(result, item) {

    // Header utama berasal dari setiap hasil laboratorium.
    // API mengirim item.header dengan struktur bertingkat.
    let header = item?.header || null;

    // Fallback: cari header berdasarkan lab_order_id.
    if (!header) {
        const headers = result.header || result.headers || [];
        const orderId = item?.lab_order_id;

        if (Array.isArray(headers)) {
            header = headers.find(h =>
                Number(h.lab_order_id) === Number(orderId)
            ) || null;
        } else if (headers && typeof headers === "object") {
            header = headers[orderId] || headers;
        }
    }

    if (!header) return {};

    const pasien = header.pasien || {};
    const kunjungan = header.kunjungan || {};
    const laboratorium = header.laboratorium || {};

    // Ratakan struktur bertingkat agar fungsi render
    // dapat membaca field secara langsung.
    return {
        ...pasien,
        ...kunjungan,
        ...laboratorium,

        no_rm: pasien.no_rm,
        nama_lengkap: pasien.nama,
        jenis_kelamin: pasien.jenis_kelamin,
        tanggal_lahir: pasien.tanggal_lahir,

        umur: kunjungan.umur,
        nomor_kunjungan: kunjungan.no_kunjungan,

        nomor_order_lab: laboratorium.no_permintaan,
        ruangan_nama: laboratorium.ruangan,
        nama_dokter: laboratorium.dokter,

        tanggal_order: laboratorium.tanggal_permintaan,
        tanggal_hasil: laboratorium.tanggal_pemeriksaan
    };
}


/* =====================================================
   BUKA POPUP DAN AMBIL DATA
===================================================== */

async function openLabCasemix(kunjunganId) {
    if (
        typeof CASEMIX_PERMISSION !== "undefined" &&
        !CASEMIX_PERMISSION.can_view
    ) {
        return;
    }

    const modal = document.getElementById("casemixLabModal");
    const content = document.getElementById("casemixLabContent");
    const identitas = document.getElementById("casemixLabIdentitas");
    const btnPrint = document.getElementById("casemixLabBtnPrintAll");

    if (!modal || !content) return;

    if (casemixLabController) {
        casemixLabController.abort();
    }

    const controller = new AbortController();
    casemixLabController = controller;

    casemixLabData = null;
    casemixLabProfil = null;

    modal.style.display = "block";
    document.body.style.overflow = "hidden";

    if (identitas) {
        identitas.textContent = `Nomor kunjungan: ${kunjunganId}`;
    }

    if (btnPrint) btnPrint.disabled = true;

    content.innerHTML = `
        <div class="casemix-loading">
            Memuat hasil laboratorium...
        </div>
    `;

    try {
        const response = await fetch(
            `/api/casemix/daftar-pasien/laboratorium/${encodeURIComponent(kunjunganId)}`,
            {
                method: "GET",
                headers: {
                    "Accept": "application/json"
                },
                credentials: "same-origin",
                signal: controller.signal
            }
        );

        const result = await response.json();

        if (!response.ok || result.success !== true) {
            throw new Error(
                result.message || "Gagal mengambil hasil laboratorium."
            );
        }

        if (casemixLabController !== controller) return;

        casemixLabData = result;

        /*
         * Profil dari API Casemix digunakan terlebih dahulu.
         * Jika tidak tersedia, gunakan fungsi profil bersama.
         */
        casemixLabProfil = result.profil || null;

        if (!casemixLabProfil && typeof loadProfilCasemix === "function") {
            casemixLabProfil = await loadProfilCasemix();
        }

        if (casemixLabController !== controller) return;

        if (identitas) {
            const hasilPertama = Array.isArray(result.hasil)
                ? result.hasil[0]
                : null;

            const header = getHeaderLabCasemix(result, hasilPertama);

            const nomorKunjungan =
                header.nomor_kunjungan ||
                header.no_kunjungan ||
                "-";

            identitas.textContent = `Nomor kunjungan: ${nomorKunjungan}`;
        }

        if (!result.ada_laboratorium) {
            content.innerHTML = `
                <div class="casemix-lab-empty">
                    <strong>Kunjungan laboratorium tidak ada</strong>
                    <span>
                        Tidak ditemukan pemeriksaan laboratorium
                        pada kunjungan ini.
                    </span>
                </div>
            `;

            return;
        }

        const hasil = Array.isArray(result.hasil)
            ? result.hasil
            : [];

        if (btnPrint) {
            btnPrint.disabled = hasil.length === 0;
        }

        renderLabCasemix(result);

    } catch (error) {
        if (error.name === "AbortError") return;

        console.error("ERROR LAB CASEMIX:", error);

        content.innerHTML = `
            <div class="casemix-lab-empty">
                <strong>Gagal memuat hasil laboratorium</strong>
                <span>${escapeHtmlLabCasemix(error.message)}</span>
            </div>
        `;

    } finally {
        if (casemixLabController === controller) {
            casemixLabController = null;
        }
    }
}

/* =====================================================
   TUTUP POPUP
===================================================== */

function closeLabCasemix() {
    if (casemixLabController) {
        casemixLabController.abort();
        casemixLabController = null;
    }

    const modal = document.getElementById("casemixLabModal");

    if (modal) {
        modal.style.display = "none";
    }

    document.body.style.overflow = "";
}

/* =====================================================
   RENDER SEMUA HASIL LABORATORIUM
===================================================== */

function renderLabCasemix(result) {
    const content = document.getElementById("casemixLabContent");
    const hasil = result.hasil || [];

    if (!hasil.length) {
        content.innerHTML = `
            <div class="casemix-lab-empty">
                <strong>Hasil laboratorium belum tersedia</strong>
                <span>
                    Order laboratorium ditemukan, tetapi belum ada
                    hasil pemeriksaan.
                </span>
            </div>
        `;

        return;
    }

    content.innerHTML = hasil.map((item, index) => {
        const header = getHeaderLabCasemix(result, item);

        return renderLabReportCasemix(
            item,
            header,
            index,
            hasil.length
        );
    }).join("");
}

/* =====================================================
   RENDER DOKUMEN LAPORAN
===================================================== */

function renderLabReportCasemix(item, header, index, total) {
    const profil = casemixLabProfil || {};

    const namaRS = nilaiLabCasemix(
        profil,
        ["nama_rs"],
        "NAMA KLINIK"
    );

    const alamatRS = nilaiLabCasemix(
        profil,
        ["alamat"]
    );

    const wilayahRS = nilaiLabCasemix(
        profil,
        ["kelurahan_label"]
    );

    const teleponRS = nilaiLabCasemix(
        profil,
        ["no_telp"]
    );

    const emailRS = nilaiLabCasemix(
        profil,
        ["email"]
    );

    const logo = nilaiLabCasemix(
        profil,
        ["logo_full"],
        ""
    );

    const nomorRM = nilaiLabCasemix(
        header,
        ["no_rm", "nomor_rm", "pasien_no_rm"]
    );

    const namaPasien = nilaiLabCasemix(
        header,
        ["nama_lengkap", "nama_pasien", "pasien_nama"]
    );

    const jenisKelamin = nilaiLabCasemix(
        header,
        ["jenis_kelamin", "pasien_jenis_kelamin"]
    );

    const tanggalLahir = nilaiLabCasemix(
        header,
        ["tanggal_lahir", "pasien_tanggal_lahir"]
    );

    const umur = nilaiLabCasemix(
        header,
        ["umur", "usia"]
    );

    const nomorKunjungan = nilaiLabCasemix(
        header,
        ["nomor_kunjungan", "no_kunjungan"],
        item.kunjungan_id || "-"
    );

    const nomorOrder = nilaiLabCasemix(
        header,
        ["nomor_order_lab"],
        item.nomor_order_lab || "-"
    );

    const ruangan = nilaiLabCasemix(
        header,
        ["ruangan_nama", "nama_ruangan"]
    );

    const dokter = nilaiLabCasemix(
        header,
        ["nama_dokter", "dokter_nama"]
    );

    const tanggalOrder = nilaiLabCasemix(
        header,
        ["tanggal_order"],
        item.tanggal_hasil
    );

    const tanggalHasil = item.tanggal_hasil || item.created_at;

    const tanggalCetak = formatTanggalLabCasemix(
        tanggalHasil,
        false
    );


    return `
        <section
            class="casemix-lab-order lab-report"
            data-lab-hasil-id="${Number(item.lab_hasil_id)}"
        >

            <!-- HEADER KLINIK -->
            <div class="lab-report-header">

                <div class="lab-report-logo">
                    ${
                        logo
                            ? `<img src="${escapeHtmlLabCasemix(logo)}"
                                    alt="Logo Klinik">`
                            : ""
                    }
                </div>

                <div class="lab-report-clinic">
                    <h2>${escapeHtmlLabCasemix(namaRS)}</h2>
                    <p>${escapeHtmlLabCasemix(alamatRS)}</p>
                    <p>${escapeHtmlLabCasemix(wilayahRS)}</p>
                    <p>
                        Telp: ${escapeHtmlLabCasemix(teleponRS)}
                        ${emailRS !== "-" ? ` | Email: ${escapeHtmlLabCasemix(emailRS)}` : ""}
                    </p>
                </div>

            </div>

            <!-- JUDUL LAPORAN -->
            <div class="lab-report-title">
                HASIL PEMERIKSAAN LABORATORIUM
            </div>

            <!-- IDENTITAS PASIEN -->
            <div class="lab-report-identitas">

                <table>
                    <tr>
                        <td>No. RM</td>
                        <td>:</td>
                        <td>${escapeHtmlLabCasemix(nomorRM)}</td>
                    </tr>
                    <tr>
                        <td>Nama Pasien</td>
                        <td>:</td>
                        <td>${escapeHtmlLabCasemix(namaPasien)}</td>
                    </tr>
                    <tr>
                        <td>Jenis Kelamin</td>
                        <td>:</td>
                        <td>${escapeHtmlLabCasemix(jenisKelamin)}</td>
                    </tr>
                </table>

                <table>
                    <tr>
                        <td>Tgl. Lahir</td>
                        <td>:</td>
                        <td>${escapeHtmlLabCasemix(tanggalLahir)}</td>
                    </tr>
                    <tr>
                        <td>Umur</td>
                        <td>:</td>
                        <td>${escapeHtmlLabCasemix(umur)}</td>
                    </tr>
                    <tr>
                        <td>No. Kunjungan</td>
                        <td>:</td>
                        <td>${escapeHtmlLabCasemix(nomorKunjungan)}</td>
                    </tr>
                </table>

                <table>
                    <tr>
                        <td>No. Order</td>
                        <td>:</td>
                        <td>${escapeHtmlLabCasemix(nomorOrder)}</td>
                    </tr>
                    <tr>
                        <td>Ruangan</td>
                        <td>:</td>
                        <td>${escapeHtmlLabCasemix(ruangan)}</td>
                    </tr>
                    <tr>
                        <td>Dokter</td>
                        <td>:</td>
                        <td>${escapeHtmlLabCasemix(dokter)}</td>
                    </tr>
                </table>

            </div>

            <!-- INFORMASI PEMERIKSAAN -->
            <div class="lab-report-info">
                <div>
                    <strong>Tanggal Order:</strong>
                    ${escapeHtmlLabCasemix(
                        formatTanggalLabCasemix(tanggalOrder)
                    )}
                </div>
                
                <div>
                    <strong>Tanggal Hasil:</strong>
                    ${escapeHtmlLabCasemix(
                        formatTanggalLabCasemix(tanggalHasil)
                    )}
                </div>
            </div>

            <!-- TABEL HASIL -->
            ${renderLabGroupsCasemix(
                item.groups,
                item.lab_hasil_id
            )}

            <!-- TANDA TANGAN -->
            <div class="lab-report-signature">

                <div class="lab-report-signature-content">

                    <div>
                        ${escapeHtmlLabCasemix(tanggalCetak)}
                    </div>

                    <div>
                        Dokter Pemeriksa
                    </div>

                    <div class="lab-report-signature-space"></div>

                    <div class="lab-report-signature-name">
                        ${escapeHtmlLabCasemix(dokter)}
                    </div>

                </div>

            </div>

            <!-- TOMBOL CETAK PER HALAMAN -->
            <div class="lab-report-page-action no-print">
                <button
                    type="button"
                    class="btn-print-lab-page"
                    onclick="printLabOrderCasemix(${Number(item.lab_hasil_id)})">
                    <i class="fas fa-print"></i>
                    Cetak Hasil Ini
                </button>
            </div>

        </section>
    `;
}

/* =====================================================
   RENDER KELOMPOK DAN JENIS PEMERIKSAAN
===================================================== */


/* =====================================================
   RENDER TABEL GABUNGAN HASIL LABORATORIUM
===================================================== */

function renderLabGroupsCasemix(groups, hasilId) {

    if (!Array.isArray(groups) || !groups.length) {
        return `
            <div class="casemix-lab-empty">
                Detail hasil pemeriksaan belum tersedia.
            </div>
        `;
    }

    let rows = "";

    groups.forEach(kelompok => {

        (kelompok.jenis || []).forEach(jenis => {

            // Baris kategori / jenis pemeriksaan
            rows += `
                <tr class="lab-table-category">
                    <td colspan="5">
                        ${escapeHtmlLabCasemix(jenis.nama_jenis)}
                    </td>
                </tr>
            `;

            (jenis.pemeriksaan || []).forEach(pemeriksaan => {

                // Baris nama pemeriksaan
                rows += `
                    <tr class="lab-table-exam">
                        <td colspan="5">
                            ${escapeHtmlLabCasemix(
                                pemeriksaan.nama_pemeriksaan
                            )}
                        </td>
                    </tr>
                `;

                // Baris detail hasil
                (pemeriksaan.detail || []).forEach(detail => {

                    const flag = String(
                        detail.flag || ""
                    ).toUpperCase();

                    let flagClass = "lab-flag-normal";
                    let flagLabel = flag || "-";

                    if (flag === "H") {
                        flagClass = "lab-flag-high";
                    } else if (flag === "L") {
                        flagClass = "lab-flag-low";
                    } else if (flag === "N") {
                        flagClass = "lab-flag-normal";
                    }

                    rows += `
                        <tr class="lab-table-detail">

                            <td class="lab-detail-name">
                                ${escapeHtmlLabCasemix(
                                    detail.nama_detail
                                )}
                            </td>

                            <td class="lab-detail-value ${flagClass}">
                                ${escapeHtmlLabCasemix(
                                    detail.nilai ?? "-"
                                )}
                            </td>

                            <td>
                                ${escapeHtmlLabCasemix(
                                    detail.satuan || "-"
                                )}
                            </td>

                            <td>
                                ${escapeHtmlLabCasemix(
                                    formatNilaiRujukanLabCasemix(detail)
                                )}
                            </td>

                            <td class="lab-detail-flag ${flagClass}">
                                ${escapeHtmlLabCasemix(flagLabel)}
                            </td>

                        </tr>
                    `;
                });
            });
        });
    });

    return `
        <div class="lab-report-section">

            <table class="casemix-lab-table lab-report-table lab-table-combined">

                <thead>
                    <tr>
                        <th>Pemeriksaan</th>
                        <th>Nilai</th>
                        <th>Satuan</th>
                        <th>Nilai Rujukan</th>
                        <th>Keterangan</th>
                    </tr>
                </thead>

                <tbody>
                    ${rows}
                </tbody>

            </table>

        </div>
    `;
}

/* =====================================================
   FUNGSI LAMA DIPERTAHANKAN UNTUK KOMPATIBILITAS
===================================================== */

function renderLabDetailTableCasemix(details) {
    if (!Array.isArray(details) || !details.length) {
        return "";
    }

    return details.map(detail => {
        const flag = String(detail.flag || "").toUpperCase();

        const flagClass =
            flag === "H" ? "lab-flag-high" :
            flag === "L" ? "lab-flag-low" :
            "lab-flag-normal";

        return `
            <tr class="lab-table-detail">
                <td class="lab-detail-name">
                    ${escapeHtmlLabCasemix(detail.nama_detail)}
                </td>
                <td class="lab-detail-value ${flagClass}">
                    ${escapeHtmlLabCasemix(detail.nilai ?? "-")}
                </td>
                <td>${escapeHtmlLabCasemix(detail.satuan || "-")}</td>
                <td>${escapeHtmlLabCasemix(
                    formatNilaiRujukanLabCasemix(detail)
                )}</td>
                <td class="lab-detail-flag ${flagClass}">
                    ${escapeHtmlLabCasemix(flag || "-")}
                </td>
            </tr>
        `;
    }).join("");
}


/* =====================================================
   CETAK SATU PEMERIKSAAN
===================================================== */

function printLabItemCasemix(button) {
    const exam = button.closest(".casemix-lab-exam");
    if (!exam) return;

    const report = exam.closest(".lab-report");
    if (!report) return;

    const clone = report.cloneNode(true);

    clone.querySelectorAll(".no-print, button").forEach(el => {
        el.remove();
    });

    const targetExam = clone.querySelector(
        `.casemix-lab-exam[data-lab-exam-index="${exam.dataset.labExamIndex}"]`
    );

    if (!targetExam) return;

    /*
     * Pada cetak satu pemeriksaan, bagian pemeriksaan lainnya
     * dihilangkan. Header pasien dan tanda tangan tetap disertakan.
     */
    clone.querySelectorAll(".casemix-lab-exam").forEach(el => {
        if (el !== targetExam) {
            el.remove();
        }
    });

    clone.querySelectorAll(".lab-report-section").forEach(section => {
        if (
            !section.querySelector(".casemix-lab-exam") &&
            !section.querySelector(".casemix-lab-table")
        ) {
            section.remove();
        }
    });

    printLabDocumentCasemix(
        clone.outerHTML,
        "Hasil Laboratorium"
    );
}

/* =====================================================
   CETAK SATU HASIL LABORATORIUM
===================================================== */

function printLabOrderCasemix(hasilId) {
    if (!casemixLabData || !Array.isArray(casemixLabData.hasil)) {
        return;
    }

    const item = casemixLabData.hasil.find(
        data => Number(data.lab_hasil_id) === Number(hasilId)
    );

    if (!item) return;

    const header = getHeaderLabCasemix(casemixLabData, item);

    const temp = document.createElement("div");

    temp.innerHTML = renderLabReportCasemix(
        item,
        header,
        0,
        1
    );

    const report = temp.querySelector(".lab-report");

    if (!report) return;

    report.querySelectorAll(".no-print, button").forEach(el => {
        el.remove();
    });

    printLabDocumentCasemix(
        report.outerHTML,
        "Hasil Laboratorium"
    );
}

/* =====================================================
   CETAK SEMUA HASIL
===================================================== */

function printLabCasemix() {
    if (!casemixLabData || !casemixLabData.hasil?.length) {
        if (typeof tampilkanPesanCasemix === "function") {
            tampilkanPesanCasemix(
                "Tidak ada hasil laboratorium yang dapat dicetak."
            );
        }

        return;
    }

    const content = casemixLabData.hasil.map((item, index) => {
        const header = getHeaderLabCasemix(casemixLabData, item);

        return renderLabReportCasemix(
            item,
            header,
            index,
            casemixLabData.hasil.length
        );
    }).join("");

    printLabDocumentCasemix(
        content,
        "Seluruh Hasil Laboratorium"
    );
}

/* =====================================================
   WINDOW CETAK
===================================================== */

function printLabDocumentCasemix(content, title) {
    const printWindow = window.open(
        "",
        "_blank",
        "width=1000,height=750"
    );

    if (!printWindow) {
        if (typeof tampilkanPesanCasemix === "function") {
            tampilkanPesanCasemix(
                "Izinkan pop-up browser untuk mencetak hasil laboratorium.",
                "warning"
            );
        }
        return;
    }

    printWindow.document.open();

    printWindow.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8">
            <title>${escapeHtmlLabCasemix(title)}</title>

            <style>
                @page {
                    size: A4 portrait;
                    margin: 12mm;
                }

                * {
                    box-sizing: border-box;
                    -webkit-print-color-adjust: exact !important;
                    print-color-adjust: exact !important;
                }

                body {
                    margin: 0;
                    padding: 0;
                    background: #fff;
                    color: #111;
                    font-family: Arial, Helvetica, sans-serif;
                    font-size: 11px;
                }

                /* HALAMAN LAPORAN */
                .lab-report {
                    width: 100%;
                    margin: 0 0 10mm;
                    padding: 0;
                    border: 0;
                    box-shadow: none;
                    page-break-after: always;
                }

                .lab-report:last-child {
                    page-break-after: auto;
                }

                /* HEADER KLINIK */
                .lab-report-header {
                    display: flex;
                    align-items: center;
                    gap: 18px;
                    padding-bottom: 14px;
                    margin-bottom: 15px;
                    border-bottom: 3px double #084772;
                }

                .lab-report-logo {
                    width: 85px;
                    min-width: 85px;
                    height: 85px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }

                .lab-report-logo img {
                    max-width: 100%;
                    max-height: 85px;
                    object-fit: contain;
                }

                .lab-report-clinic {
                    flex: 1;
                    text-align: center;
                }

                .lab-report-clinic h2 {
                    margin: 0 0 5px;
                    font-size: 19px;
                    text-transform: uppercase;
                }

                .lab-report-clinic p {
                    margin: 2px 0;
                    font-size: 10px;
                    line-height: 1.5;
                }

                /* JUDUL */
                .lab-report-title {
                    margin: 18px 0;
                    padding-bottom: 8px;
                    border-bottom: 2px solid #084772;
                    text-align: center;
                    color: #084772;
                    font-size: 15px;
                    font-weight: bold;
                    text-decoration: underline;
                }

                /* IDENTITAS PASIEN */
                .lab-report-identitas {
                    display: grid;
                    grid-template-columns: repeat(3, 1fr);
                    gap: 8px 20px;
                    margin: 15px 0 20px;
                    padding: 12px;
                    border: 1px solid #084772;
                }

                .lab-report-identitas table {
                    width: 100%;
                    border-collapse: collapse;
                }

                .lab-report-identitas td {
                    padding: 3px 2px;
                    vertical-align: top;
                    font-size: 10px;
                }

                .lab-report-identitas td:first-child {
                    white-space: nowrap;
                }

                /* TANGGAL */
                .lab-report-info {
                    display: flex;
                    justify-content: space-between;
                    gap: 12px;
                    margin-bottom: 12px;
                    font-size: 10px;
                    color: #084772;
                }

                /* SECTION */
                .lab-report-section {
                    margin-top: 15px;
                    page-break-inside: avoid;
                }

                .lab-report-section-title {
                    margin: 0 0 7px;
                    font-size: 11px;
                    font-weight: bold;
                }

                .casemix-lab-exam {
                    margin-top: 12px;
                    page-break-inside: avoid;
                }

                .casemix-lab-exam-header {
                    margin-bottom: 7px;
                    padding-bottom: 5px;
                    border-bottom: 1px solid #777;
                }

                /* =================================
                   TABEL HASIL LABORATORIUM
                ================================= */

                .lab-table-combined {
                    width: 100% !important;
                    border-collapse: collapse !important;
                    table-layout: fixed !important;
                    font-size: 10px !important;
                }

                .lab-table-combined th,
                .lab-table-combined td {
                    border: 1px solid #333 !important;
                    padding: 8px 10px !important;
                    vertical-align: middle !important;
                    overflow-wrap: anywhere;
                }

                /* LEBAR KOLOM */
                .lab-table-combined th:nth-child(1),
                .lab-table-combined td:nth-child(1) {
                    width: 32% !important;
                }

                .lab-table-combined th:nth-child(2),
                .lab-table-combined td:nth-child(2) {
                    width: 14% !important;
                }

                .lab-table-combined th:nth-child(3),
                .lab-table-combined td:nth-child(3) {
                    width: 14% !important;
                }

                .lab-table-combined th:nth-child(4),
                .lab-table-combined td:nth-child(4) {
                    width: 19% !important;
                }

                .lab-table-combined th:nth-child(5),
                .lab-table-combined td:nth-child(5) {
                    width: 21% !important;
                }

                /* HEADER TABEL */
                .lab-table-combined thead th {
                    background: #084772 !important;
                    color: #ffffff !important;
                    border-color: #084772 !important;
                    text-align: center !important;
                    font-weight: bold !important;
                }

                /* KATEGORI - TINGKAT 1 */
                .lab-table-combined tr.lab-table-category td {
                    padding-left: 12px !important;
                    background: #DCECF6 !important;
                    color: #084772 !important;
                    font-weight: bold !important;
                    text-align: left !important;
                }

                /* NAMA PEMERIKSAAN - TINGKAT 2 */
                .lab-table-combined tr.lab-table-exam td {
                    padding-left: 24px !important;
                    background: #F0F6FA !important;
                    color: #084772 !important;
                    font-weight: bold !important;
                    text-align: left !important;
                }

                /* DETAIL HASIL - TINGKAT 3 */
                .lab-table-combined tr.lab-table-detail td.lab-detail-name {
                    padding-left: 40px !important;
                }
                    /* Center kolom Satuan dan Nilai Rujukan saat print */
                .casemix-lab-table td:nth-child(3),
                .casemix-lab-table td:nth-child(4) {
                    text-align: center !important;
                }

                /* NILAI HASIL */
                .lab-table-combined td:nth-child(2) {
                    text-align: center !important;
                }

                /* KETERANGAN */
                .lab-table-combined td:nth-child(5) {
                    text-align: center !important;
                }

                /* WARNA FLAG HASIL */
                .lab-table-combined .lab-flag-normal {
                    color: #15803D !important;
                    font-weight: bold !important;
                }

                .lab-table-combined .lab-flag-low {
                    color: #2563EB !important;
                    font-weight: bold !important;
                }

                .lab-table-combined .lab-flag-high {
                    color: #DC2626 !important;
                    font-weight: bold !important;
                }

                /* TANDA TANGAN */
                .lab-report-signature {
                    display: flex;
                    justify-content: flex-end;
                    margin-top: 35px;
                    page-break-inside: avoid;
                }

                .lab-report-signature-content {
                    width: 220px;
                    text-align: center;
                    font-size: 10px;
                    line-height: 1.5;
                }

                .lab-report-signature-space {
                    height: 65px;
                }

                .lab-report-signature-name {
                    font-weight: bold;
                    text-decoration: underline;
                }

                /* SEMBUNYIKAN TOMBOL */
                .no-print,
                button {
                    display: none !important;
                }

                @media print {
                    html,
                    body {
                        background: #ffffff !important;
                        -webkit-print-color-adjust: exact !important;
                        print-color-adjust: exact !important;
                    }
                }
            </style>
        </head>

        <body>
            ${content}
        </body>
        </html>
    `);

    printWindow.document.close();

    const images = Array.from(printWindow.document.images);

    Promise.all(
        images.map(img => {
            if (img.complete) return Promise.resolve();

            return new Promise(resolve => {
                img.onload = resolve;
                img.onerror = resolve;
            });
        })
    ).then(() => {
        printWindow.focus();

        setTimeout(() => {
            printWindow.print();
        }, 300);
    });
}


/* =====================================================
   CASEMIX - RADIOLOGI
   Mengikuti pola popup dan dokumen Laboratorium.
   Tambahan khusus Radiologi: tombol ikon untuk melihat foto.
===================================================== */

let casemixRadiologiData = null;
let casemixRadiologiController = null;
let casemixRadiologiProfil = null;

/* =========================
   HELPER
========================= */

function escapeHtmlRadiologiCasemix(value) {
    if (value === null || value === undefined || value === "") return "-";
    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function nilaiRadiologiCasemix(obj, keys, fallback = "-") {
    if (!obj) return fallback;

    for (const key of keys) {
        if (
            obj[key] !== undefined &&
            obj[key] !== null &&
            String(obj[key]).trim() !== ""
        ) {
            return obj[key];
        }
    }
    return fallback;
}

function formatTanggalRadiologiCasemix(value, withTime = true) {
    if (!value) return "-";

    const text = String(value);
    const match = text.match(
        /^(\d{2})-(\d{2})-(\d{4})(?:\s+(\d{2}):(\d{2}))?/
    );

    if (match) {
        const bulan = [
            "Januari", "Februari", "Maret", "April", "Mei", "Juni",
            "Juli", "Agustus", "September", "Oktober", "November", "Desember"
        ];

        const tgl = `${match[1]} ${bulan[Number(match[2]) - 1] || match[2]} ${match[3]}`;

        return withTime && match[4]
            ? `${tgl} ${match[4]}:${match[5]}`
            : tgl;
    }

    const date = new Date(text);
    if (Number.isNaN(date.getTime())) return text;

    return new Intl.DateTimeFormat("id-ID", {
        day: "2-digit",
        month: "long",
        year: "numeric",
        ...(withTime
            ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }
            : {})
    }).format(date);
}

function getHeaderRadiologiCasemix(result, item) {
    if (item?.header) return item.header;

    const headers = result?.header || result?.headers || [];
    const orderId = item?.radiologi_order_id;

    if (Array.isArray(headers)) {
        return headers.find(h =>
            Number(h.radiologi_order_id) === Number(orderId)
        ) || {};
    }

    return headers?.[orderId] || {};
}

function flattenHeaderRadiologiCasemix(header) {
    const pasien = header?.pasien || {};
    const kunjungan = header?.kunjungan || {};
    const radiologi = header?.radiologi || {};

    return {
        ...pasien,
        ...kunjungan,
        ...radiologi,

        no_rm: pasien.no_rm,
        nama_lengkap: pasien.nama,
        jenis_kelamin: pasien.jenis_kelamin,
        tanggal_lahir: pasien.tanggal_lahir,

        umur: kunjungan.umur,
        nomor_kunjungan: kunjungan.no_kunjungan,

        nomor_order_radiologi: radiologi.nomor_order_radiologi,
        ruangan_nama: radiologi.ruangan,
        dokter_pengirim: radiologi.dokter_pengirim,
        dokter_radiologi: radiologi.dokter_radiologi,
        tanggal_permintaan: radiologi.tanggal_permintaan,
        tanggal_verifikasi: radiologi.tanggal_verifikasi
    };
}

/* =========================
   BUKA POPUP & AMBIL DATA
========================= */

async function openRadiologiCasemix(kunjunganId) {

    if (
        typeof CASEMIX_PERMISSION !== "undefined" &&
        !CASEMIX_PERMISSION.can_view
    ) return;

    const modal = document.getElementById("casemixRadiologiModal");
    const content = document.getElementById("casemixRadiologiContent");
    const identitas = document.getElementById("casemixRadiologiIdentitas");
    const btnPrint = document.getElementById("casemixRadiologiBtnPrintAll");

    if (!modal || !content) {
        console.error("Elemen popup Radiologi tidak ditemukan.");
        return;
    }

    if (casemixRadiologiController) {
        casemixRadiologiController.abort();
    }

    const controller = new AbortController();

    casemixRadiologiController = controller;
    casemixRadiologiData = null;
    casemixRadiologiProfil = null;

    modal.style.display = "block";
    document.body.style.overflow = "hidden";

    if (identitas) {
        identitas.textContent = `Nomor kunjungan: ${kunjunganId}`;
    }

    if (btnPrint) btnPrint.disabled = true;

    content.innerHTML = `
        <div class="casemix-loading">
            Memuat hasil radiologi...
        </div>
    `;

    try {
        const response = await fetch(
            `/api/casemix/daftar-pasien/radiologi/${encodeURIComponent(kunjunganId)}`,
            {
                method: "GET",
                headers: {
                    "Accept": "application/json"
                },
                credentials: "same-origin",
                signal: controller.signal
            }
        );

        const result = await response.json();

        if (!response.ok || result.success !== true) {
            throw new Error(
                result.message || "Gagal mengambil hasil radiologi."
            );
        }

        if (casemixRadiologiController !== controller) return;

        casemixRadiologiData = result;
        casemixRadiologiProfil = result.profil || null;

        if (
            !casemixRadiologiProfil &&
            typeof loadProfilCasemix === "function"
        ) {
            casemixRadiologiProfil = await loadProfilCasemix();
        }

        if (casemixRadiologiController !== controller) return;

        const hasilPertama = result.hasil?.[0] || null;

        const header = flattenHeaderRadiologiCasemix(
            getHeaderRadiologiCasemix(result, hasilPertama)
        );

        if (identitas) {
            identitas.textContent = hasilPertama
                ? `${header.nama_lengkap || "Pasien"} | No. RM: ${header.no_rm || "-"} | Kunjungan: ${header.nomor_kunjungan || kunjunganId}`
                : `Nomor kunjungan: ${kunjunganId}`;
        }

        renderRadiologiCasemix(result);

        if (btnPrint) {
            btnPrint.disabled = !(result.hasil || []).length;
        }

    } catch (error) {

        if (error.name === "AbortError") return;

        console.error(
            "Gagal memuat hasil Radiologi Casemix:",
            error
        );

        content.innerHTML = `
            <div class="casemix-lab-empty">
                <strong>Gagal memuat hasil radiologi</strong>
                <span>${escapeHtmlRadiologiCasemix(error.message)}</span>
            </div>
        `;

        if (btnPrint) btnPrint.disabled = true;
    }
}

function closeRadiologiCasemix() {

    if (casemixRadiologiController) {
        casemixRadiologiController.abort();
        casemixRadiologiController = null;
    }

    const modal = document.getElementById("casemixRadiologiModal");

    if (modal) modal.style.display = "none";

    closeFotoRadiologiCasemix();

    document.body.style.overflow = "";
}


/* =========================
   RENDER HASIL
========================= */

function renderRadiologiCasemix(result) {

    const content = document.getElementById("casemixRadiologiContent");
    if (!content) return;

    const hasil = Array.isArray(result.hasil)
        ? result.hasil
        : [];

    if (!hasil.length) {

        const adaOrder = (result.order || []).length > 0;

        content.innerHTML = `
            <div class="casemix-lab-empty">
                <strong>
                    ${adaOrder
                        ? "Hasil radiologi belum tersedia"
                        : "Tidak ada order radiologi"}
                </strong>

                <span>
                    ${adaOrder
                        ? "Order radiologi ditemukan, tetapi hasil pemeriksaan belum tersedia atau belum diverifikasi."
                        : "Tidak ditemukan order radiologi pada kunjungan ini."}
                </span>
            </div>
        `;

        return;
    }

    content.innerHTML = hasil.map((item, index) =>
        renderRadiologiReportCasemix(
            item,
            flattenHeaderRadiologiCasemix(
                getHeaderRadiologiCasemix(result, item)
            ),
            index,
            hasil.length
        )
    ).join("");

    // Delegasi klik tombol foto.
    content.onclick = function(event) {

        const button = event.target.closest(
            ".js-radiologi-view-photo"
        );

        if (!button) return;

        lihatFotoRadiologiCasemix(
            button.dataset.fotoUrl,
            button.dataset.fotoCaption || "Foto hasil radiologi"
        );
    };
}


function renderRadiologiReportCasemix(item, header, index, total) {

    const profil = casemixRadiologiProfil || {};

    const detailList = Array.isArray(item.detail)
        ? item.detail
        : [];

    const namaRS = nilaiRadiologiCasemix(
        profil, ["nama_rs"], "NAMA KLINIK"
    );

    const alamatRS = nilaiRadiologiCasemix(
        profil, ["alamat"]
    );

    const wilayahRS = nilaiRadiologiCasemix(
        profil, ["kelurahan_label"]
    );

    const teleponRS = nilaiRadiologiCasemix(
        profil, ["no_telp"]
    );

    const emailRS = nilaiRadiologiCasemix(
        profil, ["email"]
    );

    const logo = nilaiRadiologiCasemix(
        profil, ["logo_full"], ""
    );

    const nomorRM = nilaiRadiologiCasemix(
        header, ["no_rm"]
    );

    const namaPasien = nilaiRadiologiCasemix(
        header, ["nama_lengkap"]
    );

    const jenisKelamin = nilaiRadiologiCasemix(
        header, ["jenis_kelamin"]
    );

    const tanggalLahir = nilaiRadiologiCasemix(
        header, ["tanggal_lahir"]
    );

    const umur = nilaiRadiologiCasemix(
        header, ["umur"]
    );

    const nomorKunjungan = nilaiRadiologiCasemix(
        header, ["nomor_kunjungan"]
    );

    const nomorOrder = nilaiRadiologiCasemix(
        header, ["nomor_order_radiologi"]
    );

    const ruangan = nilaiRadiologiCasemix(
        header, ["ruangan_nama"]
    );

    const dokterPengirim = nilaiRadiologiCasemix(
        header, ["dokter_pengirim"]
    );

    const dokterRadiologi = nilaiRadiologiCasemix(
        header, ["dokter_radiologi"]
    );

    const tanggalPermintaan = nilaiRadiologiCasemix(
    header, ["tanggal_permintaan"]
    );
    
    const tanggalHasil = nilaiRadiologiCasemix(
        header,
        ["tanggal_hasil", "tanggal_verifikasi"]
    );

    // =====================================================
    // DETAIL HASIL PEMERIKSAAN
    // =====================================================

    const detailHtml = detailList.map((detail, detailIndex) => {

        const foto = Array.isArray(detail.foto)
            ? detail.foto.filter(g => g.foto_url)
            : [];

        const fotoHtml = foto.length ? `
            <div class="radiologi-card-foto no-print">
                ${foto.map((gambar, fotoIndex) => `
                    <button
                        type="button"
                        class="radiologi-btn-foto js-radiologi-view-photo"
                        data-foto-url="${escapeHtmlRadiologiCasemix(gambar.foto_url)}"
                        data-foto-caption="${escapeHtmlRadiologiCasemix(
                            gambar.keterangan ||
                            gambar.nama_file ||
                            `Foto ${fotoIndex + 1}`
                        )}">
                        <i class="fas fa-image"></i>
                        Gambar ${fotoIndex + 1}
                    </button>
                `).join("")}
            </div>
        ` : "";

        return `
            <div class="casemix-radiologi-exam">

                <div class="casemix-radiologi-exam-header">

                    <div class="radiologi-exam-identitas">

                        <span class="radiologi-exam-nomor">
                            PEMERIKSAAN ${detailIndex + 1}
                        </span>

                        <strong>
                            ${escapeHtmlRadiologiCasemix(detail.tindakan)}
                        </strong>

                    </div>

                    <div class="radiologi-exam-actions">

                        ${fotoHtml}

                        <span class="radiologi-modalitas-badge">
                            ${escapeHtmlRadiologiCasemix(detail.modalitas)}
                        </span>

                    </div>

                </div>

                <div class="casemix-radiologi-exam-body">

                    <div class="radiologi-field">

                        <label>Hasil / Expertise</label>

                        <div class="radiologi-field-content">
                            ${formatTeksRadiologiCasemix(detail.hasil)}
                        </div>

                    </div>

                    <div class="radiologi-field">

                        <label>Kesimpulan</label>

                        <div class="radiologi-field-content radiologi-field-kesimpulan">
                            ${formatTeksRadiologiCasemix(detail.kesimpulan)}
                        </div>

                    </div>

                    <div class="radiologi-field">

                        <label>Saran</label>

                        <div class="radiologi-field-content radiologi-field-saran">
                            ${formatTeksRadiologiCasemix(detail.keterangan)}
                        </div>

                    </div>

                </div>

            </div>
        `;

    }).join("");

    // =====================================================
    // TEMPLATE LAPORAN RADIOLOGI
    // =====================================================

    return `
        <section
            class="casemix-lab-order lab-report casemix-radiologi-report"
            data-radiologi-order-id="${Number(item.radiologi_order_id) || 0}">

            <div class="lab-report-header">

                <div class="lab-report-logo">
                    ${logo
                        ? `<img src="${escapeHtmlRadiologiCasemix(logo)}" alt="Logo Klinik">`
                        : ""}
                </div>

                <div class="lab-report-clinic">

                    <h2>
                        ${escapeHtmlRadiologiCasemix(namaRS)}
                    </h2>

                    <p>
                        ${escapeHtmlRadiologiCasemix(alamatRS)}
                    </p>

                    <p>
                        ${escapeHtmlRadiologiCasemix(wilayahRS)}
                    </p>

                    <p>
                        Telp: ${escapeHtmlRadiologiCasemix(teleponRS)}
                        ${emailRS !== "-"
                            ? ` | Email: ${escapeHtmlRadiologiCasemix(emailRS)}`
                            : ""}
                    </p>

                </div>

            </div>

            <div class="lab-report-title">
                HASIL PEMERIKSAAN RADIOLOGI
            </div>

            <div class="lab-report-identitas">

                <table>
                    <tr>
                        <td>No. RM</td>
                        <td>:</td>
                        <td>${escapeHtmlRadiologiCasemix(nomorRM)}</td>
                    </tr>

                    <tr>
                        <td>Nama Pasien</td>
                        <td>:</td>
                        <td>${escapeHtmlRadiologiCasemix(namaPasien)}</td>
                    </tr>

                    <tr>
                        <td>Jenis Kelamin</td>
                        <td>:</td>
                        <td>${escapeHtmlRadiologiCasemix(jenisKelamin)}</td>
                    </tr>
                </table>

                <table>
                    <tr>
                        <td>Tgl. Lahir</td>
                        <td>:</td>
                        <td>${escapeHtmlRadiologiCasemix(tanggalLahir)}</td>
                    </tr>

                    <tr>
                        <td>Umur</td>
                        <td>:</td>
                        <td>${escapeHtmlRadiologiCasemix(umur)}</td>
                    </tr>

                    <tr>
                        <td>No. Kunjungan</td>
                        <td>:</td>
                        <td>${escapeHtmlRadiologiCasemix(nomorKunjungan)}</td>
                    </tr>
                </table>

                <table>
                    <tr>
                        <td>No. Order</td>
                        <td>:</td>
                        <td>${escapeHtmlRadiologiCasemix(nomorOrder)}</td>
                    </tr>

                    <tr>
                        <td>Ruangan</td>
                        <td>:</td>
                        <td>${escapeHtmlRadiologiCasemix(ruangan)}</td>
                    </tr>

                    <tr>
                        <td>Dokter Pengirim</td>
                        <td>:</td>
                        <td>${escapeHtmlRadiologiCasemix(dokterPengirim)}</td>
                    </tr>
                </table>

            </div>

            <div class="lab-report-info">
                <span>
                    Tanggal Permintaan:
                    ${escapeHtmlRadiologiCasemix(tanggalPermintaan)}
                </span>

                <span>
                    Tanggal Hasil:
                    ${escapeHtmlRadiologiCasemix(tanggalHasil)}
                </span>
            </div>

            <div class="radiologi-dokter-pemeriksa">
                <strong>Dokter Radiologi:</strong>
                ${escapeHtmlRadiologiCasemix(dokterRadiologi)}
            </div>

            <div class="lab-report-section">

                <div class="radiologi-section-heading">
                    Hasil Pemeriksaan Per Tindakan
                </div>

                ${detailHtml ||
                    '<div class="radiologi-tanpa-foto">Belum ada detail hasil pemeriksaan.</div>'}

            </div>

            <div class="radiologi-report-signature">
                <div class="radiologi-report-signature-content">

                    <div>
                        ${escapeHtmlRadiologiCasemix(
                            formatTanggalRadiologiCasemix(tanggalHasil, false)
                        )}
                    </div>
                    
                    <div>Dokter Radiologi</div>
                    
                    <div class="radiologi-report-signature-space"></div>
                    
                    <div class="radiologi-report-signature-name">
                        ${escapeHtmlRadiologiCasemix(dokterRadiologi)}
                    </div>
                    
                </div>
            </div>

            <div class="radiologi-report-footer">

                <span>
                    Dokumen hasil pemeriksaan radiologi
                </span>

                <span>
                    ${index + 1} / ${total}
                </span>

            </div>

        </section>
    `;
}


function formatTeksRadiologiCasemix(value) {
    if (!value) return "<span>-</span>";

    return escapeHtmlRadiologiCasemix(value)
        .replace(/\r?\n/g, "<br>");
}


/* =========================
   PREVIEW FOTO
========================= */

function lihatFotoRadiologiCasemix(url, caption = "") {

    if (!url) return;

    let viewer = document.getElementById(
        "casemixRadiologiFotoViewer"
    );

    if (!viewer) {

        viewer = document.createElement("div");

        viewer.id = "casemixRadiologiFotoViewer";

        viewer.className =
            "casemix-radiologi-foto-viewer no-print";

        viewer.innerHTML = `
            <div
                class="casemix-radiologi-foto-backdrop"
                onclick="closeFotoRadiologiCasemix()">
            </div>

            <div class="casemix-radiologi-foto-dialog">

                <div class="casemix-radiologi-foto-header">

                    <span id="casemixRadiologiFotoCaption"></span>

                    <button
                        type="button"
                        onclick="closeFotoRadiologiCasemix()"
                        aria-label="Tutup">
                        &times;
                    </button>

                </div>

                <div class="casemix-radiologi-foto-body">

                    <img
                        id="casemixRadiologiFotoImage"
                        src=""
                        alt="Foto hasil radiologi">

                </div>

            </div>
        `;

        document.body.appendChild(viewer);
    }

    const image = document.getElementById(
        "casemixRadiologiFotoImage"
    );

    const label = document.getElementById(
        "casemixRadiologiFotoCaption"
    );

    if (image) image.src = url;

    if (label) {
        label.textContent = caption || "Foto hasil radiologi";
    }

    viewer.style.display = "flex";
}

function closeFotoRadiologiCasemix() {

    const viewer = document.getElementById(
        "casemixRadiologiFotoViewer"
    );

    if (viewer) {

        viewer.style.display = "none";

        const image = document.getElementById(
            "casemixRadiologiFotoImage"
        );

        if (image) image.src = "";
    }
}

/* =========================
   CETAK SEMUA HASIL
========================= */

function printRadiologiCasemix() {

    if (
        !casemixRadiologiData ||
        !casemixRadiologiData.hasil?.length
    ) {

        if (typeof tampilkanPesanCasemix === "function") {

            tampilkanPesanCasemix(
                "Tidak ada hasil radiologi yang dapat dicetak."
            );

        } else {

            alert(
                "Tidak ada hasil radiologi yang dapat dicetak."
            );
        }

        return;
    }

    const content = casemixRadiologiData.hasil.map(
        (item, index) => {

            const header = flattenHeaderRadiologiCasemix(
                getHeaderRadiologiCasemix(
                    casemixRadiologiData,
                    item
                )
            );

            return renderRadiologiReportCasemix(
                item,
                header,
                index,
                casemixRadiologiData.hasil.length
            );

        }
    ).join("");

    printRadiologiDocumentCasemix(
        content,
        "Seluruh Hasil Radiologi"
    );
}

function printRadiologiDocumentCasemix(content, title) {

    const printWindow = window.open(
        "",
        "_blank",
        "width=1000,height=750"
    );

    if (!printWindow) {
        if (typeof tampilkanPesanCasemix === "function") {
            tampilkanPesanCasemix(
                "Izinkan pop-up browser untuk mencetak hasil radiologi.",
                "warning"
            );
        } else {
            alert("Izinkan pop-up browser untuk mencetak hasil radiologi.");
        }
        return;
    }

    printWindow.document.open();

    printWindow.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8">
            <title>${escapeHtmlRadiologiCasemix(title)}</title>

            <style>

                @page {
                    size: A4 portrait;
                    margin: 12mm;
                }

                * {
                    box-sizing: border-box;
                    -webkit-print-color-adjust: exact !important;
                    print-color-adjust: exact !important;
                }

                body {
                    margin: 0;
                    padding: 0;
                    background: #fff;
                    color: #263746;
                    font-family: Arial, Helvetica, sans-serif;
                    font-size: 11px;
                }

                .lab-report {
                    width: 100%;
                    margin: 0 0 10mm;
                    padding: 0;
                    border: 0;
                    box-shadow: none;
                    page-break-after: always;
                }

                .lab-report:last-child {
                    page-break-after: auto;
                }

                /* HEADER KLINIK */

                .lab-report-header {
                    display: flex;
                    align-items: center;
                    gap: 18px;
                    padding-bottom: 14px;
                    margin-bottom: 15px;
                    border-bottom: 3px double #084772;
                }

                .lab-report-logo {
                    width: 85px;
                    min-width: 85px;
                    height: 85px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }

                .lab-report-logo img {
                    max-width: 100%;
                    max-height: 85px;
                    object-fit: contain;
                }

                .lab-report-clinic {
                    flex: 1;
                    text-align: center;
                }

                .lab-report-clinic h2 {
                    margin: 0 0 5px;
                    font-size: 19px;
                    text-transform: uppercase;
                }

                .lab-report-clinic p {
                    margin: 2px 0;
                    font-size: 10px;
                    line-height: 1.5;
                }

                /* JUDUL LAPORAN */

                .lab-report-title {
                    margin: 18px 0;
                    padding-bottom: 8px;
                    border-bottom: 2px solid #084772;
                    text-align: center;
                    color: #084772;
                    font-size: 15px;
                    font-weight: bold;
                    text-decoration: underline;
                }

                /* IDENTITAS PASIEN */

                .lab-report-identitas {
                    display: grid;
                    grid-template-columns: repeat(3, 1fr);
                    gap: 8px 20px;
                    margin: 15px 0 20px;
                    padding: 12px;
                    border: 1px solid #084772;
                }

                .lab-report-identitas table {
                    width: 100%;
                    border-collapse: collapse;
                }

                .lab-report-identitas td {
                    padding: 3px 2px;
                    vertical-align: top;
                    font-size: 10px;
                }

                .lab-report-identitas td:first-child {
                    white-space: nowrap;
                }

                /* INFORMASI ORDER */

                .lab-report-info {
                    display: flex;
                    justify-content: space-between;
                    gap: 12px;
                    margin-bottom: 12px;
                    font-size: 10px;
                    color: #084772;
                }

                .lab-report-section {
                    margin-top: 15px;
                }

                .lab-report-section-title {
                    margin: 0 0 7px;
                    font-size: 11px;
                    font-weight: bold;
                }

                /* KARTU PEMERIKSAAN RADIOLOGI */

                .casemix-radiologi-exam {
                    margin-top: 14px;
                    padding: 0 12px 12px;
                    border: 1px solid #d6e1e7;
                    border-radius: 9px;
                    background: #fff;
                    page-break-inside: avoid;
                }

                /* HEADER PEMERIKSAAN */

                .casemix-radiologi-exam-header {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    gap: 12px;
                    margin: 0 -12px 12px;
                    padding: 13px 14px;
                    background: #edf7fd;
                    border-bottom: 1px solid #d6e6ef;
                    border-radius: 8px 8px 0 0;
                }

                /* LABEL PEMERIKSAAN 1 */

                .casemix-radiologi-exam-header > div:first-child {
                    display: flex;
                    flex-direction: column;
                    align-items: flex-start;
                    gap: 3px;
                }

                .casemix-radiologi-exam-header > div:first-child span {
                    display: block;
                    padding: 0;
                    margin: 0;
                    border: 0;
                    border-radius: 0;
                    background: transparent;
                    color: #1685b5;
                    font-size: 9px;
                    font-weight: bold;
                    line-height: 1.4;
                }

                .casemix-radiologi-exam-header > div:first-child strong {
                    display: block;
                    margin: 0;
                    padding: 0;
                    border: 0;
                    background: transparent;
                    color: #164b68;
                    font-size: 11px;
                    font-weight: bold;
                    line-height: 1.5;
                }

                /* BADGE MODALITAS */

                .casemix-radiologi-exam-header > span {
                    display: inline-block;
                    flex-shrink: 0;
                    padding: 6px 10px;
                    border: 1px solid #d4e1e9;
                    border-radius: 6px;
                    background: #fff;
                    color: #405365;
                    font-size: 10px;
                    white-space: nowrap;
                }

                /* HASIL PEMERIKSAAN */

                .radiologi-hasil-label {
                    margin: 8px 0 4px;
                    font-weight: bold;
                    font-size: 10px;
                    color: #34495e;
                }

                .radiologi-hasil-text {
                    white-space: pre-wrap;
                    overflow-wrap: anywhere;
                    line-height: 1.55;
                    font-size: 10px;
                    color: #263746;
                }

                /* FOTO RADIOLOGI */

                .radiologi-foto-toolbar {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 8px;
                    margin-top: 8px;
                }

                .radiologi-foto-toolbar img {
                    max-width: 100%;
                    height: auto;
                    object-fit: contain;
                }

                /* DOKTER RADIOLOGI */

                .radiologi-dokter-pemeriksa {
                    margin: 10px 0;
                    font-size: 10px;
                }

                /* FOOTER */

                .radiologi-report-footer {
                    display: flex;
                    justify-content: space-between;
                    margin-top: 20px;
                    padding-top: 7px;
                    border-top: 1px solid #084772;
                    font-size: 9px;
                    color: #64748b;
                }

                .no-print,
                button {
                    display: none !important;
                }

                /* TANDA TANGAN DOKTER RADIOLOGI */
                .radiologi-report-signature {
                    display: flex !important;
                    justify-content: flex-end !important;
                    width: 100%;
                    margin-top: 35px;
                    margin-bottom: 15px;
                    page-break-inside: avoid;
                    break-inside: avoid;
                }

                .radiologi-report-signature-content {
                    display: block;
                    width: 220px;
                    min-height: 105px;
                    text-align: center;
                    font-size: 10px;
                    line-height: 1.5;
                    color: #263746;
                }

                .radiologi-report-signature-space {
                    height: 65px;
                }

                .radiologi-report-signature-name {
                    font-weight: bold;
                    text-decoration: underline;
                }

                @media print {
                    html,
                    body {
                        background: #fff !important;
                    }

                    .casemix-radiologi-exam {
                        break-inside: avoid;
                    }
                }

            </style>
        </head>

        <body>
            ${content}
        </body>
        </html>
    `);

    printWindow.document.close();

    const images = Array.from(
        printWindow.document.images
    );

    Promise.all(
        images.map(img => {

            if (img.complete) {
                return Promise.resolve();
            }

            return new Promise(resolve => {
                img.onload = resolve;
                img.onerror = resolve;
            });

        })
    ).then(() => {

        printWindow.focus();

        setTimeout(() => {
            printWindow.print();
        }, 300);

    });
}



/* =====================================================
   CASEMIX - POPUP IDRG (DUMMY / TAHAP AWAL)
===================================================== */

function openIdrgCasemix(data = {}) {

    if (!CASEMIX_PERMISSION.can_view) return;

    let modal = document.getElementById("casemixIdrgModal");

    // Buat modal jika belum tersedia
    if (!modal) {
        modal = document.createElement("div");
        modal.id = "casemixIdrgModal";
        modal.className = "casemix-idrg-modal";

        document.body.appendChild(modal);
    }

    const formatRupiah = value =>
        "Rp " + Number(value || 0).toLocaleString("id-ID");

    const kelompok = [
        ["Prosedur Non Bedah", 0],
        ["Tenaga Ahli", 0],
        ["Radiologi", 0],
        ["Rehabilitasi", 0],
        ["Obat", 0],
        ["Alkes", 0],
        ["Prosedur Bedah", 0],
        ["Keperawatan", 0],
        ["Laboratorium", 0],
        ["Kamar / Akomodasi", 0],
        ["Obat Kronis", 0],
        ["BMHP", 0],
        ["Konsultasi", 0],
        ["Penunjang", 0],
        ["Pelayanan Darah", 0],
        ["Rawat Intensif", 0],
        ["Obat Kemoterapi", 0],
        ["Sewa Alat", 0],
        ["Lain-lain", 0]
    ];

    const totalBiaya = kelompok.reduce(
        (total, item) => total + item[1], 0
    );

    const kolomKiri = kelompok.slice(0, 9);
    const kolomKanan = kelompok.slice(9);

    const renderBiaya = (items, offset) => items.map((item, index) => `
        <div class="casemix-idrg-cost-row">
            <span class="cost-number">${offset + index + 1}.</span>
            <strong>${item[0]}</strong>
            <b>${formatRupiah(item[1])}</b>
        </div>
    `).join("");

    const pasienCard = document.querySelector(
        `[data-kunjungan-id="${CSS.escape(String(data.kunjungan_id || ""))}"]`
    )?.closest(".casemix-patient-card, .casemix-patient-item, article");

    const namaPasien =
        pasienCard?.querySelector("h3, h4, .casemix-patient-name")
            ?.textContent.trim() || "Data Pasien";

    modal.innerHTML = `
        <div class="casemix-idrg-backdrop"
             data-idrg-close></div>

        <div class="casemix-idrg-dialog">

            <div class="casemix-idrg-header">
                <div class="casemix-idrg-header-icon">▤</div>

                <div class="casemix-idrg-header-title">
                    <h3>iDRG — Casemix Management</h3>
                    <p>Persiapan data, kelengkapan klinis, biaya, dan grouping pasien</p>
                </div>

                <span class="casemix-idrg-draft">DRAFT</span>

                <button type="button"
                        class="casemix-idrg-close"
                        data-idrg-close>&times;</button>
            </div>

            <div class="casemix-idrg-body">

                <!-- IDENTITAS PASIEN -->
                <div class="casemix-idrg-patient">

                    <div class="casemix-idrg-patient-main">
                        <div class="casemix-idrg-patient-avatar">●</div>
                        <div>
                            <h3>${escapeHtmlCasemix(namaPasien)}</h3>
                            <p>
                                Kunjungan ID:
                                ${escapeHtmlCasemix(data.kunjungan_id || "-")}
                            </p>
                        </div>
                    </div>

                    <div class="casemix-idrg-patient-info">
                        <span>Nomor Kunjungan</span>
                        <strong>${escapeHtmlCasemix(data.kunjungan_id || "-")}</strong>
                    </div>

                    <div class="casemix-idrg-patient-info">
                        <span>Dokter</span>
                        <strong>-</strong>
                    </div>

                    <div class="casemix-idrg-patient-info">
                        <span>Penjamin</span>
                        <strong>-</strong>
                    </div>

                    <div class="casemix-idrg-patient-service">
                        Casemix
                    </div>

                </div>

                <!-- A DAN B -->
                <div class="casemix-idrg-top-grid">

                    <!-- A. DATA KLINIS -->
                    <section class="casemix-idrg-panel">

                        <div class="casemix-idrg-panel-header">
                            <i>✚</i>
                            <h4>A. Data Klinis</h4>
                        </div>

                        <div class="casemix-idrg-panel-body">

                            <div class="casemix-idrg-clinical-group">
                                <div class="casemix-idrg-group-title">
                                    <i class="status-lengkap">●</i>
                                    Diagnosis ICD-10
                                </div>

                                <div class="casemix-idrg-code-row">
                                    <span class="casemix-idrg-code-type utama">Utama</span>
                                    <strong>-</strong>
                                    <span>Belum ada data diagnosis</span>
                                </div>
                            </div>

                            <div class="casemix-idrg-clinical-group">
                                <div class="casemix-idrg-group-title">
                                    <i class="status-perhatian">●</i>
                                    Prosedur ICD-9
                                </div>

                                <div class="casemix-idrg-code-row">
                                    <span class="casemix-idrg-code-type utama">Utama</span>
                                    <strong>-</strong>
                                    <span>Belum ada data prosedur</span>
                                </div>
                            </div>

                            <div class="casemix-idrg-summary-row">
                                <i class="status-kosong">●</i>
                                <strong>Pemeriksaan SOAP</strong>
                                <span>Belum dimuat</span>
                            </div>

                            <div class="casemix-idrg-summary-row">
                                <i class="status-kosong">●</i>
                                <strong>Data Tindakan</strong>
                                <span>Belum dimuat</span>
                            </div>

                        </div>
                    </section>

                    <!-- B. DOKUMEN -->
                    <section class="casemix-idrg-panel">

                        <div class="casemix-idrg-panel-header">
                            <i>▤</i>
                            <h4>B. Dokumen Pendukung</h4>
                        </div>

                        <div class="casemix-idrg-panel-body">

                            ${[
                                "Hasil Laboratorium",
                                "Hasil Radiologi",
                                "Resume Medis",
                                "Berkas Pendukung",
                                "SEP"
                            ].map(nama => `
                                <div class="casemix-idrg-document-row">
                                    <i class="status-kosong">●</i>
                                    <strong>${nama}</strong>
                                    <span class="casemix-idrg-status warning">
                                        Belum dimuat
                                    </span>
                                    <button type="button" disabled>
                                        Lihat
                                    </button>
                                </div>
                            `).join("")}

                        </div>
                    </section>

                </div>

                <!-- C. RINCIAN BIAYA -->
                <section class="casemix-idrg-panel casemix-idrg-cost-panel">

                    <div class="casemix-idrg-cost-heading">
                        <i>▤</i>
                        <h4>C. Rincian Biaya</h4>
                    </div>

                    <div class="casemix-idrg-cost-grid">

                        <div class="casemix-idrg-cost-column">
                            ${renderBiaya(kolomKiri, 0)}
                        </div>

                        <div class="casemix-idrg-cost-column">
                            ${renderBiaya(kolomKanan, 9)}
                        </div>

                    </div>

                    <div class="casemix-idrg-total-cost">
                        <div>
                            <i>▦</i>
                            <strong>Total Biaya</strong>
                        </div>
                        <strong>${formatRupiah(totalBiaya)}</strong>
                    </div>

                </section>

                <!-- D. HASIL GROUPING -->
                <section class="casemix-idrg-panel casemix-idrg-result-panel">

                    <div class="casemix-idrg-cost-heading">
                        <i>▥</i>
                        <h4>D. Hasil Grouping iDRG</h4>
                    </div>

                    <div class="casemix-idrg-result-grid">

                        <div class="casemix-idrg-result-item">
                            <span>Status Grouping</span>
                            <strong class="casemix-idrg-result-badge">
                                Belum Diproses
                            </strong>
                        </div>

                        <div class="casemix-idrg-result-item">
                            <span>Kode DRG</span>
                            <strong>—</strong>
                        </div>

                        <div class="casemix-idrg-result-item">
                            <span>Deskripsi DRG</span>
                            <strong>—</strong>
                        </div>

                        <div class="casemix-idrg-result-item">
                            <span>Tarif iDRG</span>
                            <strong>Rp —</strong>
                        </div>

                    </div>
                </section>

            </div>

            <div class="casemix-idrg-footer">

                <button type="button"
                        class="casemix-idrg-btn-print"
                        disabled>
                    Cetak Ringkasan
                </button>

                <button type="button"
                        class="casemix-idrg-btn-close"
                        data-idrg-close>
                    Tutup
                </button>

                <button type="button"
                        class="casemix-idrg-btn-grouping"
                        disabled
                        title="Grouping belum diaktifkan">
                    ▶ Validasi & Grouping iDRG
                </button>

            </div>

        </div>
    `;

    modal.style.display = "block";
    document.body.style.overflow = "hidden";

    // Tutup popup
    modal.querySelectorAll("[data-idrg-close]").forEach(button => {
        button.addEventListener("click", closeIdrgCasemix);
    });

    // Tutup dengan tombol ESC
    modal._escHandler = function(e) {
        if (e.key === "Escape") {
            closeIdrgCasemix();
        }
    };

    document.addEventListener("keydown", modal._escHandler);
}

function closeIdrgCasemix() {
    const modal = document.getElementById("casemixIdrgModal");

    if (!modal) return;

    modal.style.display = "none";
    document.body.style.overflow = "";

    if (modal._escHandler) {
        document.removeEventListener("keydown", modal._escHandler);
        modal._escHandler = null;
    }
}
