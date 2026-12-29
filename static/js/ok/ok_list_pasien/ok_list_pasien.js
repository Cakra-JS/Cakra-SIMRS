
/* =====================================================
   KAMAR OPERASI - DAFTAR PASIEN
   DSmartHealth
   Tampilan Card mengikuti Casemix
===================================================== */

const okListPasienState = {
    page: 1,
    perPage: 20,
    totalPages: 0,
    totalData: 0,
    sudahTampil: false,
    sedangMemuat: false,
    controller: null,
    filterAktif: null
};

const OK_LIST_API = "/api/ok/daftar-pasien";

const OK_PERMISSION = {
    can_view: typeof CAN_VIEW !== "undefined" ? CAN_VIEW : false,
    can_add: typeof CAN_ADD !== "undefined" ? CAN_ADD : false,
    can_edit: typeof CAN_EDIT !== "undefined" ? CAN_EDIT : false,
    can_delete: typeof CAN_DELETE !== "undefined" ? CAN_DELETE : false
};


/* =====================================================
   INITIALIZE
===================================================== */

document.addEventListener("DOMContentLoaded", function () {
    initOkListPasien();
});

function initOkListPasien() {
    kosongkanTampilanOk();

    initFilterTanggalOk();
    initEventFilterOk();
    initEventPaginationOk();
    initEventAksiPasienOk();

    if (!OK_PERMISSION.can_view) {
        const container = okElement("okTbodyPasien");

        if (container) {
            container.innerHTML = `
                <div class="ok-empty-state">
                    <div class="ok-empty-icon">
                        <i class="fas fa-lock"></i>
                    </div>
                    <strong>Akses tidak tersedia</strong>
                    <span>Anda tidak memiliki akses untuk melihat data pasien operasi.</span>
                </div>
            `;
        }

        console.log("Permission CAN_VIEW:", OK_PERMISSION.can_view);
        return;
    }

    okListPasienState.filterAktif = getFilterOk();
    okListPasienState.sudahTampil = true;

    loadDaftarPasienOk(1);
}


/* =====================================================
   ELEMENT HELPER
===================================================== */

function okElement(id) {
    return document.getElementById(id);
}

function setTextOk(id, value) {
    const element = okElement(id);

    if (element) {
        element.textContent = value;
    }
}

function setNilaiOk(id, value) {
    setTextOk(id, formatAngkaOk(value));
}

function setDisabledOk(id, disabled) {
    const element = okElement(id);

    if (element) {
        element.disabled = disabled;
    }
}


/* =====================================================
   FORMAT DATA
===================================================== */

function formatAngkaOk(value) {
    return Number(value || 0).toLocaleString("id-ID");
}

function escapeHtmlOk(value) {
    return String(value ?? "").replace(/[&<>"']/g, function (char) {
        return {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        }[char];
    });
}

function formatTanggalOk(value, withTime = false) {
    if (!value) return "-";

    const tanggal = String(value).substring(0, 10);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) {
        return value;
    }

    const [tahun, bulan, hari] = tanggal.split("-");
    const tanggalFormat = `${hari}/${bulan}/${tahun}`;

    if (!withTime) {
        return tanggalFormat;
    }

    const waktu = String(value).match(/(\d{2}):(\d{2})/);

    return waktu
        ? `${tanggalFormat} ${waktu[1]}:${waktu[2]}`
        : tanggalFormat;
}

function tanggalHariIniOk() {
    const sekarang = new Date();

    const tahun = sekarang.getFullYear();
    const bulan = String(sekarang.getMonth() + 1).padStart(2, "0");
    const hari = String(sekarang.getDate()).padStart(2, "0");

    return `${tahun}-${bulan}-${hari}`;
}

function tanggalKeISOOk(value) {
    if (!value) return "";

    const tanggal = String(value).trim();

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
   FILTER TANGGAL
   DEFAULT HARI INI
===================================================== */

function initFilterTanggalOk() {
    const tanggalAwal = okElement("okFilterTanggalMulai");
    const tanggalAkhir = okElement("okFilterTanggalSelesai");

    const hariIni = tanggalHariIniOk();

    if (tanggalAwal && !tanggalAwal.value) {
        tanggalAwal.value = hariIni;
    }

    if (tanggalAkhir && !tanggalAkhir.value) {
        tanggalAkhir.value = hariIni;
    }

    [tanggalAwal, tanggalAkhir].forEach(function (input) {
        if (!input) return;

        input.addEventListener("keydown", function (e) {
            if (e.key === "Enter") {
                e.preventDefault();
                tampilkanDaftarPasienOk();
            }
        });
    });
}


/* =====================================================
   KOSONGKAN TAMPILAN AWAL
===================================================== */

function kosongkanTampilanOk() {
    const container = okElement("okTbodyPasien");

    if (container) {
        container.innerHTML = "";
    }

    setNilaiOk("okSummaryTotal", 0);
    setNilaiOk("okSummaryRencana", 0);
    setNilaiOk("okSummarySelesai", 0);
    setNilaiOk("okSummaryHariIni", 0);

    setTextOk("okJumlahData", "0");
    setTextOk("okDataAwal", "0");
    setTextOk("okDataAkhir", "0");
    setTextOk("okDataTotal", "0");
    setTextOk("okHalamanAktif", "1");

    setDisabledOk("btnOkPrev", true);
    setDisabledOk("btnOkNext", true);
}


/* =====================================================
   EVENT FILTER
===================================================== */

function initEventFilterOk() {
    const btnCari = okElement("btnOkFilter");
    const btnReset = okElement("btnOkResetFilter");
    const btnRefresh = okElement("btnOkRefresh");
    const pencarian = okElement("okFilterPencarian");
    const status = okElement("okFilterStatus");

    if (btnCari) {
        btnCari.addEventListener("click", tampilkanDaftarPasienOk);
    }

    if (btnReset) {
        btnReset.addEventListener("click", resetFilterOk);
    }

    if (btnRefresh) {
        btnRefresh.addEventListener("click", function () {
            if (!okListPasienState.sudahTampil) return;

            loadDaftarPasienOk(okListPasienState.page);
        });
    }

    if (pencarian) {
        pencarian.addEventListener("keydown", function (e) {
            if (e.key !== "Enter") return;

            e.preventDefault();
            tampilkanDaftarPasienOk();
        });
    }

    if (status) {
        status.addEventListener("keydown", function (e) {
            if (e.key === "Enter") {
                e.preventDefault();
                tampilkanDaftarPasienOk();
            }
        });
    }
}


/* =====================================================
   RESET FILTER
===================================================== */

function resetFilterOk() {
    if (okListPasienState.controller) {
        okListPasienState.controller.abort();
        okListPasienState.controller = null;
    }

    const hariIni = tanggalHariIniOk();

    const tanggalAwal = okElement("okFilterTanggalMulai");
    const tanggalAkhir = okElement("okFilterTanggalSelesai");
    const pencarian = okElement("okFilterPencarian");
    const status = okElement("okFilterStatus");

    if (tanggalAwal) tanggalAwal.value = hariIni;
    if (tanggalAkhir) tanggalAkhir.value = hariIni;
    if (pencarian) pencarian.value = "";
    if (status) status.value = "";

    okListPasienState.sedangMemuat = false;
    okListPasienState.filterAktif = getFilterOk();
    okListPasienState.sudahTampil = true;
    okListPasienState.page = 1;
    okListPasienState.totalPages = 0;
    okListPasienState.totalData = 0;

    loadDaftarPasienOk(1);
}


/* =====================================================
   AMBIL FILTER
===================================================== */

function getFilterOk() {
    return {
        start_date: tanggalKeISOOk(
            okElement("okFilterTanggalMulai")?.value || ""
        ),

        end_date: tanggalKeISOOk(
            okElement("okFilterTanggalSelesai")?.value || ""
        ),

        status: okElement("okFilterStatus")?.value || "",

        search: okElement("okFilterPencarian")?.value.trim() || ""
    };
}


/* =====================================================
   VALIDASI FILTER
===================================================== */

function validasiFilterOk(filter) {
    const awalInput =
        okElement("okFilterTanggalMulai")?.value.trim() || "";

    const akhirInput =
        okElement("okFilterTanggalSelesai")?.value.trim() || "";

    if (awalInput && !filter.start_date) {
        return "Format tanggal mulai tidak valid.";
    }

    if (akhirInput && !filter.end_date) {
        return "Format tanggal selesai tidak valid.";
    }

    if (
        filter.start_date &&
        filter.end_date &&
        filter.start_date > filter.end_date
    ) {
        return "Tanggal mulai tidak boleh melebihi tanggal selesai.";
    }

    return "";
}


/* =====================================================
   TOMBOL TAMPILKAN
===================================================== */

function tampilkanDaftarPasienOk() {
    if (!OK_PERMISSION.can_view) return;

    const filter = getFilterOk();
    const error = validasiFilterOk(filter);

    if (error) {
        tampilkanPesanOk(error, "warning");
        return;
    }

    okListPasienState.filterAktif = filter;
    okListPasienState.page = 1;
    okListPasienState.sudahTampil = true;

    loadDaftarPasienOk(1);
}


/* =====================================================
   LOAD DAFTAR PASIEN KAMAR OPERASI
===================================================== */

async function loadDaftarPasienOk(page = 1) {
    const container = okElement("okTbodyPasien");

    if (!container || !OK_PERMISSION.can_view) return;

    if (okListPasienState.controller) {
        okListPasienState.controller.abort();
    }

    const filter = okListPasienState.filterAktif || getFilterOk();

    const params = new URLSearchParams({
        start_date: filter.start_date || "",
        end_date: filter.end_date || "",
        status: filter.status || "",
        search: filter.search || "",
        page: String(page),
        per_page: String(okListPasienState.perPage)
    });

    const controller = new AbortController();

    okListPasienState.controller = controller;
    okListPasienState.sedangMemuat = true;

    tampilkanLoadingOk();

    try {
        const response = await fetch(
            `${OK_LIST_API}/list?${params.toString()}`,
            {
                method: "GET",
                headers: {
                    "Accept": "application/json"
                },
                credentials: "same-origin",
                signal: controller.signal
            }
        );

        let result;

        try {
            result = await response.json();
        } catch (e) {
            throw new Error("Respons server tidak valid.");
        }

        if (!response.ok || result.success !== true) {
            throw new Error(
                result.message || "Gagal mengambil daftar pasien Kamar Operasi."
            );
        }

        if (okListPasienState.controller !== controller) return;

        const pagination = result.pagination || {};

        okListPasienState.page = Number(pagination.page || page);
        okListPasienState.totalPages = Number(pagination.total_pages || 0);
        okListPasienState.totalData = Number(pagination.total_data || 0);

        renderSummaryOk(result.summary || {});
        renderDaftarPasienOk(result.data || []);
        renderPaginationOk(pagination);

    } catch (error) {
        if (error.name === "AbortError") return;

        console.error("ERROR LOAD DAFTAR PASIEN OK:", error);

        tampilkanErrorOk(error.message);

    } finally {
        if (okListPasienState.controller === controller) {
            okListPasienState.sedangMemuat = false;
            okListPasienState.controller = null;

            setDisabledOk("btnOkFilter", false);
            setDisabledOk("btnOkRefresh", false);
        }
    }
}


/* =====================================================
   LOADING
===================================================== */

function tampilkanLoadingOk() {
    const container = okElement("okTbodyPasien");

    if (!container) return;

    container.innerHTML = `
        <div class="ok-loading-state">
            <div class="ok-loading-spinner">
                <i class="fas fa-spinner fa-spin"></i>
            </div>
            <strong>Memuat data pasien...</strong>
            <span>Mohon tunggu sebentar.</span>
        </div>
    `;

    setDisabledOk("btnOkFilter", true);
    setDisabledOk("btnOkRefresh", true);
    setDisabledOk("btnOkPrev", true);
    setDisabledOk("btnOkNext", true);
}


/* =====================================================
   ERROR
===================================================== */

function tampilkanErrorOk(message) {
    const container = okElement("okTbodyPasien");

    if (!container) return;

    container.innerHTML = `
        <div class="ok-empty-state ok-error-state">
            <div class="ok-empty-icon">
                <i class="fas fa-exclamation-triangle"></i>
            </div>
            <strong>Gagal mengambil data pasien</strong>
            <span>${escapeHtmlOk(message || "Terjadi kesalahan.")}</span>
        </div>
    `;

    setDisabledOk("btnOkFilter", false);
    setDisabledOk("btnOkRefresh", false);
    setDisabledOk("btnOkPrev", true);
    setDisabledOk("btnOkNext", true);

    tampilkanPesanOk(message || "Gagal memuat data.", "error");
}


/* =====================================================
   PESAN
===================================================== */

function tampilkanPesanOk(pesan, icon = "error") {
    if (typeof Swal !== "undefined") {
        Swal.fire({
            icon: icon,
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

function renderSummaryOk(summary) {
    setNilaiOk("okSummaryTotal", summary.total_pasien);
    setNilaiOk("okSummaryRencana", summary.total_rencana);
    setNilaiOk("okSummarySelesai", summary.total_selesai);
    setNilaiOk("okSummaryHariIni", summary.jadwal_hari_ini);
}


/* =====================================================
   RENDER DAFTAR PASIEN CARD
===================================================== */

function renderDaftarPasienOk(data) {
    const container = okElement("okTbodyPasien");

    if (!container) return;

    container.innerHTML = "";

    if (!Array.isArray(data) || data.length === 0) {
        tampilkanDataKosongOk();
        setTextOk("okJumlahData", "0");
        return;
    }

    data.forEach(function (item, index) {
        container.insertAdjacentHTML(
            "beforeend",
            renderCardPasienOk(item, index)
        );
    });

    setTextOk(
        "okJumlahData",
        formatAngkaOk(okListPasienState.totalData)
    );
}


/* =====================================================
   RENDER CARD PASIEN OPERASI
===================================================== */

function renderCardPasienOk(item, index) {
    const pasien = item.pasien || {};
    const kunjungan = item.kunjungan || {};
    const ruangan = item.ruangan || {};
    const dokter = item.dokter || {};

    const nomor = (
        (okListPasienState.page - 1) *
        okListPasienState.perPage
    ) + index + 1;

    const okId = escapeHtmlOk(item.ok_rencana_operasi_id || "");

    const nomorRencana = escapeHtmlOk(
        item.ok_nomor_rencana || "-"
    );

    const tanggalRencana = escapeHtmlOk(
        formatTanggalOk(item.tanggal_rencana_operasi, true)
    );

    const nomorKunjungan = escapeHtmlOk(
        kunjungan.nomor_kunjungan || "-"
    );

    const nomorRM = escapeHtmlOk(
        pasien.no_rm || "-"
    );

    const namaPasien = escapeHtmlOk(
        pasien.nama || "-"
    );

    const umur = escapeHtmlOk(
        pasien.umur !== null && pasien.umur !== undefined
            ? pasien.umur
            : "-"
    );

    const namaRuangan = escapeHtmlOk(
        ruangan.nama || "-"
    );

    const namaDokter = escapeHtmlOk(
        dokter.nama || "-"
    );

    const detailOperasi = escapeHtmlOk(
        item.detail_operasi || "-"
    );

    const status = renderStatusOk(item.status);

    return `
        <article
            class="ok-patient-card"
            data-ok-id="${okId}"
        >

            <!-- HEADER CARD -->
            <div class="ok-patient-header">

                <div class="ok-patient-identity">

                    <div class="ok-patient-avatar">
                        <i class="fas fa-user-injured"></i>
                    </div>

                    <div class="ok-patient-main">

                        <h4>${namaPasien}</h4>

                        <div class="ok-patient-number">
                            <span>RM: <strong>${nomorRM}</strong></span>
                            <span class="ok-separator">·</span>
                            <span>Umur: ${umur}</span>
                        </div>

                        <div class="ok-patient-detail">
                            <span>
                                <i class="fas fa-hospital"></i>
                                ${namaRuangan}
                            </span>

                            <span class="ok-separator">·</span>

                            <span>
                                <i class="fas fa-user-md"></i>
                                ${namaDokter}
                            </span>
                        </div>

                    </div>

                </div>

                <!-- AKSI DAN STATUS DI KANAN -->
                <div class="ok-header-right">
                    <div class="ok-patient-status">
                        ${status}
                    </div>

                    <div class="ok-action-group">
                        ${renderAksiPasienOk(item)}
                    </div>

                    

                </div>

            </div>


            <!-- INFORMASI OPERASI -->
            <div class="ok-patient-info-grid">

                <div class="ok-patient-info-item">
                    <span class="ok-info-label">
                        <i class="fas fa-clipboard-list"></i>
                        Nomor Rencana
                    </span>
                    <strong>${nomorRencana}</strong>
                </div>

                <div class="ok-patient-info-item">
                    <span class="ok-info-label">
                        <i class="fas fa-calendar-alt"></i>
                        Tanggal Rencana
                    </span>
                    <strong>${tanggalRencana}</strong>
                </div>

                <div class="ok-patient-info-item">
                    <span class="ok-info-label">
                        <i class="fas fa-hospital-user"></i>
                        Nomor Kunjungan
                    </span>
                    <strong>${nomorKunjungan}</strong>
                </div>

            </div>


            <!-- DETAIL OPERASI + IKON PELAYANAN -->
            <div class="ok-operation-access-row">

                <!-- DETAIL OPERASI DI KIRI -->
                <div class="ok-operation-detail">
                    <strong>${detailOperasi}</strong>
                </div>

                <!-- IKON PELAYANAN DI KANAN -->
                <div class="ok-operation-access">
                    ${renderAksiOperasiOk(item)}
                </div>

            </div>


            <!-- FOOTER CARD -->
            <div class="ok-patient-footer">

                <div class="ok-patient-index">
                    <span class="ok-index-number">${nomor}</span>
                    <span>Data pasien operasi</span>
                </div>

            </div>

        </article>
    `;
}


/* =====================================================
   DATA KOSONG
===================================================== */

function tampilkanDataKosongOk() {
    const container = okElement("okTbodyPasien");

    if (!container) return;

    container.innerHTML = `
        <div class="ok-empty-state">
            <div class="ok-empty-icon">
                <i class="fas fa-user-injured"></i>
            </div>
            <strong>Belum ada data pasien</strong>
            <span>Data pasien rencana operasi akan ditampilkan di sini.</span>
        </div>
    `;
}


/* =====================================================
   STATUS OPERASI
===================================================== */

function renderStatusOk(status) {
    const value = String(status || "").toUpperCase();

    const daftarStatus = {
        RENCANA: ["Rencana", "ok-status-rencana"],
        PROSES: ["Proses", "ok-status-proses"],
        SELESAI: ["Selesai", "ok-status-selesai"],
        BATAL: ["Batal", "ok-status-batal"]
    };

    const item = daftarStatus[value] || [
        value || "-",
        "ok-status-default"
    ];

    return `
        <span class="ok-status ${item[1]}">
            ${escapeHtmlOk(item[0])}
        </span>
    `;
}


/* =====================================================
   AKSI PASIEN
===================================================== */

function renderAksiPasienOk(item) {
    const okId = escapeHtmlOk(
        item.ok_rencana_operasi_id || ""
    );

    const aksi = [];

    if (OK_PERMISSION.can_view) {
        aksi.push(`
            <button
                type="button"
                class="ok-btn-action ok-btn-view"
                data-action="view"
                data-ok-id="${okId}"
                title="Lihat Detail"
            >
                <img src="${ICON_DETAIL}" alt="Detail">
            </button>
        `);
    }

    if (OK_PERMISSION.can_edit) {
        aksi.push(`
            <button
                type="button"
                class="ok-btn-action ok-btn-edit"
                data-action="edit"
                data-ok-id="${okId}"
                title="Edit"
            >
                <img src="${ICON_EDIT}" alt="Edit">
            </button>
        `);
    }

    if (OK_PERMISSION.can_delete) {
        aksi.push(`
            <button
                type="button"
                class="ok-btn-action ok-btn-delete"
                data-action="delete"
                data-ok-id="${okId}"
                title="Hapus"
            >
                <img src="${ICON_DELETE}" alt="Hapus">
            </button>
        `);
    }

    return aksi.join("");
}


/* =====================================================
   EVENT AKSI PASIEN
   DETAIL / EDIT / HAPUS
===================================================== */

function initEventAksiPasienOk() {
    const container = okElement("okTbodyPasien");

    if (!container) return;

    container.addEventListener("click", function (e) {
        const button = e.target.closest(".ok-btn-action");

        if (!button || !container.contains(button)) return;

        const okId = button.dataset.okId;
        const action = button.dataset.action;

        if (!okId) return;

        if (action === "view" && OK_PERMISSION.can_view) {
            document.dispatchEvent(
                new CustomEvent("ok:lihat-detail", {
                    detail: {
                        ok_rencana_operasi_id: okId
                    }
                })
            );
        }

        if (action === "edit" && OK_PERMISSION.can_edit) {
            document.dispatchEvent(
                new CustomEvent("ok:edit-rencana", {
                    detail: {
                        ok_rencana_operasi_id: okId
                    }
                })
            );
        }

        if (action === "delete" && OK_PERMISSION.can_delete) {
            window.hapusOrderOk(okId);
        }
    });
}


/* =====================================================
   PAGINATION
===================================================== */

function initEventPaginationOk() {
    const btnPrev = okElement("btnOkPrev");
    const btnNext = okElement("btnOkNext");

    if (btnPrev) {
        btnPrev.addEventListener("click", function () {
            if (okListPasienState.page <= 1) return;

            loadDaftarPasienOk(okListPasienState.page - 1);
        });
    }

    if (btnNext) {
        btnNext.addEventListener("click", function () {
            if (
                okListPasienState.page >=
                okListPasienState.totalPages
            ) {
                return;
            }

            loadDaftarPasienOk(okListPasienState.page + 1);
        });
    }
}


function renderPaginationOk(pagination) {
    const page = Number(pagination.page || 1);
    const totalPages = Number(pagination.total_pages || 0);
    const totalData = Number(pagination.total_data || 0);

    const perPage = Number(
        pagination.per_page || okListPasienState.perPage
    );

    const mulai = totalData > 0
        ? ((page - 1) * perPage) + 1
        : 0;

    const sampai = Math.min(page * perPage, totalData);

    setTextOk("okDataAwal", formatAngkaOk(mulai));
    setTextOk("okDataAkhir", formatAngkaOk(sampai));
    setTextOk("okDataTotal", formatAngkaOk(totalData));

    setTextOk("okHalamanAktif", String(page));

    setDisabledOk(
        "btnOkPrev",
        pagination.has_previous !== true
    );

    setDisabledOk(
        "btnOkNext",
        pagination.has_next !== true
    );

    setDisabledOk("btnOkFilter", false);
    setDisabledOk("btnOkRefresh", false);
}


/* =====================================================
   HAPUS ORDER KAMAR OPERASI
===================================================== */

window.hapusOrderOk = async function (id) {

    if (!id) return;

    try {

        // 1. KONFIRMASI HAPUS
        const konfirmasi = await Swal.fire({
            icon: "warning",
            title: "Hapus Order Operasi?",
            text: "Order beserta detail tindakannya akan dihapus.",
            showCancelButton: true,
            confirmButtonText: "Ya, Hapus",
            cancelButtonText: "Batal",
            confirmButtonColor: "#dc3545",
            reverseButtons: true,
            allowOutsideClick: false
        });

        if (!konfirmasi.isConfirmed) return;

        // 2. DELETE MENGGUNAKAN API YANG SAMA
        const response = await fetch(
            `/api/soap/bedah-central/delete/${id}`,
            {
                method: "DELETE",
                headers: {
                    "Content-Type": "application/json"
                },
                credentials: "same-origin"
            }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {

            if (
                response.status === 400 &&
                String(result.msg || "").toUpperCase().includes("STATUS")
            ) {
                await Swal.fire(
                    "Tidak Dapat Dihapus",
                    "Hanya bisa hapus jika status masih RENCANA.",
                    "warning"
                );
                return;
            }

            throw new Error(
                result.msg || "Gagal menghapus order."
            );
        }

        // 3. NOTIFIKASI BERHASIL
        await Swal.fire({
            icon: "success",
            title: "Berhasil!",
            text: "Order rencana operasi berhasil dihapus.",
            confirmButtonText: "OK",
            confirmButtonColor: "#198754"
        });

        // 4. RELOAD DAFTAR PASIEN OK
        await loadDaftarPasienOk(okListPasienState.page);

    } catch (error) {

        console.error("HAPUS ORDER KAMAR OPERASI:", error);

        if (typeof Swal !== "undefined") {
            Swal.fire(
                "Gagal!",
                error.message,
                "error"
            );
        } else {
            alert(error.message);
        }

    }

};


/* =====================================================
   AKSES OPERASI - IKON MENU KAMAR OPERASI
   UI ONLY - BELUM DIHUBUNGKAN KE API
===================================================== */



function renderAksiOperasiOk(item) {

    const daftarAksi = [
        {
            label: "Verifikasi Rencana Operasi",
            icon: "📋",
            action: "verifikasi"
        },
        {
            label: "Penerimaan Pasien",
            icon: "🏥",
            action: "penerimaan"
        },
        {
            label: "Asesmen Pra Bedah",
            icon: "🩺",
            action: "asesmen-pra-bedah"
        },
        {
            label: "Asesmen Pra Anestesi",
            icon: "💉",
            action: "asesmen-pra-anestesi"
        },
        {
            label: "Pengkajian Pra Induksi",
            icon: "✍️",
            action: "pengkajian-pra-induksi"
        },
        {
            label: "Checklist Pre Operasi",
            icon: "📋",
            action: "checklist-pre-operasi"
        },
        {
            label: "Sign In",
            icon: "📝",
            action: "sign-in"
        },
        {
            label: "Time Out",
            icon: "⏱️",
            action: "time-out"
        },
        {
            label: "Sign Out",
            icon: "🚪",
            action: "sign-out"
        },
        {
            label: "Catatan Anestesi & Sedasi",
            icon: "💉",
            action: "catatan-anestesi"
        },
        
        { label: "Tindakan Bedah & Prosedur Invasif Anestesi Lokal", icon: "🏥" },
        { label: "Catatan Perawatan Ruang Pulih", icon: "🩺" },
        { label: "Laporan Operasi", icon: "📄" },
        { label: "Persetujuan", icon: "✍️" },
        { label: "Penolakan", icon: "❌" },
        { label: "Detail Persetujuan", icon: "📑" },
        { label: "Monitoring Transfusi Darah", icon: "🩸" }
    ];

    const orderId = item.ok_rencana_operasi_id || "";

    const kunjunganId =
        item.kunjungan_id ||
        item.kunjungan?.kunjungan_id ||
        "";

    return `
        <div class="ok-access-section">
            <div class="ok-access-grid">

                ${daftarAksi.map(aksi => {

                    const isVerifikasi = aksi.action === "verifikasi";
                    const isPenerimaan =  aksi.action === "penerimaan"
                    const isAsesmenPraBedah =  aksi.action === "asesmen-pra-bedah"
                    const isAsesmenPraAnestesi = aksi.action === "asesmen-pra-anestesi";
                    const isPengkajianPraInduksi = aksi.action === "pengkajian-pra-induksi";
                    const isCheklistPreOperasi = aksi.action === "checklist-pre-operasi";
                    const isSignIn = aksi.action === "sign-in";
                    const isTimeOut = aksi.action === "time-out";
                    const isSignOut = aksi.action === "sign-out";
                    const isCatatanAnestesi = aksi.action === "catatan-anestesi";


                    let actionClass = "";

                    if (isVerifikasi) {
                        actionClass = "btn-ok-verifikasi-rencana";
                    }else if (isPenerimaan) {
                        actionClass = "btn-ok-penerimaan";
                    }else if (isAsesmenPraBedah) {
                        actionClass = "btn-ok-asesmen-pra-bedah";
                    }else if (isAsesmenPraAnestesi) {
                        actionClass = "btn-ok-asesmen-pra-anestesi";
                    }else if (isPengkajianPraInduksi) {
                        actionClass = "btn-ok-pengkajian-pra-induksi";
                    }else if (isCheklistPreOperasi) {
                        actionClass = "btn-ok-checklist-pre-operasi";
                    }else if (isSignIn) {
                        actionClass = "btn-ok-sign-in";
                    } else if (isTimeOut) {
                        actionClass = "btn-ok-time-out";
                    }
                    else if (isSignOut) {
                        actionClass = "btn-ok-sign-out";
                    }
                    else if (isCatatanAnestesi) {
                        actionClass = "btn-ok-catatan-anestesi";
                    }
                    

                    return `
                        <div
                            class="ok-access-item ${actionClass}"

                            ${isVerifikasi || isPenerimaan || isAsesmenPraBedah || isAsesmenPraAnestesi 
                                || isPengkajianPraInduksi || isCheklistPreOperasi || isSignIn || isTimeOut || isSignOut || isCatatanAnestesi ? `
                                data-ok-id="${escapeHtmlOk(orderId)}"
                                data-ok-rencana-operasi-id="${escapeHtmlOk(orderId)}"
                                data-kunjungan-id="${escapeHtmlOk(kunjunganId)}"
                                role="button"
                                tabindex="0"
                            ` : ""}

                            title="${escapeHtmlOk(aksi.label)}"
                        >
                            <div class="ok-access-icon-box icon-blue">
                                <span>${aksi.icon}</span>
                            </div>

                            <span class="ok-access-label">
                                ${escapeHtmlOk(aksi.label)}
                            </span>
                        </div>
                    `;

                }).join("")}

            </div>
        </div>
    `;
}
