
/* =========================================================
   CALK - CATATAN ATAS LAPORAN KEUANGAN
   DSmartHealth
   DATA HANYA DIMUAT KETIKA TOMBOL TAMPILKAN DIKLIK
========================================================= */

"use strict";


/* =========================================================
   KONFIGURASI API
========================================================= */

const API_CALK = "/api/akuntansi/calk/list";


/* =========================================================
   DATA GLOBAL
========================================================= */

window.DATA_CALK = null;


/* =========================================================
   FORMAT RUPIAH
========================================================= */

function formatRupiahCalk(value) {

    const angka = Number(value || 0);

    return new Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: "IDR",
        minimumFractionDigits: 0,
        maximumFractionDigits: 0
    }).format(angka);
}


/* =========================================================
   FORMAT ANGKA
========================================================= */

function formatAngkaCalk(value) {

    return new Intl.NumberFormat("id-ID", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2
    }).format(Number(value || 0));
}


/* =========================================================
   ESCAPE HTML
========================================================= */

function escapeHtmlCalk(value) {

    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}


/* =========================================================
   FORMAT TANGGAL INDONESIA
========================================================= */

function formatTanggalCalk(value) {

    if (!value) return "-";

    const tanggal = new Date(value + "T00:00:00");

    if (isNaN(tanggal.getTime())) {
        return value;
    }

    return tanggal.toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "long",
        year: "numeric"
    });
}


/* =========================================================
   AMBIL ELEMENT
========================================================= */

function getElementCalk(id) {

    return document.getElementById(id);
}


/* =========================================================
   SET DEFAULT TANGGAL
   HANYA MENGISI FILTER, TIDAK MEMANGGIL API
========================================================= */

function setDefaultTanggalCalk() {

    const tanggalAwal = getElementCalk("filterTanggalAwalCalk");
    const tanggalAkhir = getElementCalk("filterTanggalAkhirCalk");

    if (!tanggalAwal || !tanggalAkhir) return;

    const sekarang = new Date();

    const tahun = sekarang.getFullYear();
    const bulan = String(sekarang.getMonth() + 1).padStart(2, "0");
    const hari = String(sekarang.getDate()).padStart(2, "0");

    const tanggalHariIni = `${tahun}-${bulan}-${hari}`;

    if (!tanggalAwal.value) {
        tanggalAwal.value = `${tahun}-${bulan}-01`;
    }

    if (!tanggalAkhir.value) {
        tanggalAkhir.value = tanggalHariIni;
    }
}


/* =========================================================
   SET LOADING
========================================================= */

function setLoadingCalk(status) {

    const loading = getElementCalk("loadingCalk");
    const container = getElementCalk("containerCalk");
    const empty = getElementCalk("emptyCalk");

    if (loading) {
        loading.style.display = status ? "flex" : "none";
    }

    if (status) {

        if (container) {
            container.style.display = "none";
        }

        if (empty) {
            empty.style.display = "none";
        }
    }
}


/* =========================================================
   KOSONGKAN TAMPILAN LAPORAN
========================================================= */

function kosongkanTampilanCalk() {

    const container = getElementCalk("containerCalk");
    const empty = getElementCalk("emptyCalk");

    if (container) {
        container.innerHTML = "";
        container.style.display = "none";
    }

    if (empty) {
        empty.innerHTML = "";
        empty.style.display = "none";
    }

    const loading = getElementCalk("loadingCalk");

    if (loading) {
        loading.style.display = "none";
    }

    window.DATA_CALK = null;

    updatePeriodeCalk(null);

    updateSummaryCalk({
        jumlah_catatan: 0,
        jumlah_bagian: 0
    });
}


/* =========================================================
   TAMPILKAN EMPTY STATE
========================================================= */

function tampilkanEmptyCalk(
    pesan = "Tidak ada data catatan atas laporan keuangan."
) {

    const container = getElementCalk("containerCalk");
    const empty = getElementCalk("emptyCalk");

    if (container) {
        container.innerHTML = "";
        container.style.display = "none";
    }

    if (empty) {

        empty.innerHTML = `
            <div class="empty-icon">
                <i class="fas fa-file-invoice"></i>
            </div>

            <div class="empty-title">
                Data Tidak Ditemukan
            </div>

            <div class="empty-description">
                ${escapeHtmlCalk(pesan)}
            </div>
        `;

        empty.style.display = "block";
    }
}


/* =========================================================
   TAMPILKAN ERROR
========================================================= */

function tampilkanErrorCalk(pesan) {

    const container = getElementCalk("containerCalk");
    const empty = getElementCalk("emptyCalk");

    if (container) {
        container.innerHTML = "";
        container.style.display = "none";
    }

    if (empty) {

        empty.innerHTML = `
            <div class="empty-icon">
                <i class="fas fa-exclamation-triangle"></i>
            </div>

            <div class="empty-title">
                Gagal Memuat Data
            </div>

            <div class="empty-description">
                ${escapeHtmlCalk(pesan)}
            </div>

            <button type="button"
                    class="btn-filter"
                    onclick="loadCalk()">
                <i class="fas fa-sync-alt"></i>
                Coba Lagi
            </button>
        `;

        empty.style.display = "block";
    }
}


/* =========================================================
   UPDATE PERIODE LAPORAN
========================================================= */

function updatePeriodeCalk(periode) {

    const infoPeriode = getElementCalk("infoPeriodeCalk");
    const summaryPeriode = getElementCalk("summaryPeriodeCalk");
    const footerPeriode = getElementCalk("footerPeriodeCalk");

    let teksPeriode = "-";

    if (
        periode &&
        periode.tanggal_awal &&
        periode.tanggal_akhir
    ) {

        teksPeriode =
            `${formatTanggalCalk(periode.tanggal_awal)} s/d ` +
            `${formatTanggalCalk(periode.tanggal_akhir)}`;
    }

    if (infoPeriode) {
        infoPeriode.textContent = teksPeriode;
    }

    if (summaryPeriode) {
        summaryPeriode.textContent = teksPeriode;
    }

    if (footerPeriode) {
        footerPeriode.textContent = teksPeriode;
    }
}


/* =========================================================
   UPDATE RINGKASAN CALK
========================================================= */

function updateSummaryCalk(summary) {

    summary = summary || {};

    const jumlahCatatan = getElementCalk("summaryJumlahCatatan");
    const jumlahBagian = getElementCalk("summaryJumlahBagian");

    if (jumlahCatatan) {

        jumlahCatatan.textContent = formatAngkaCalk(
            summary.jumlah_catatan || 0
        );
    }

    if (jumlahBagian) {

        jumlahBagian.textContent = formatAngkaCalk(
            summary.jumlah_bagian || 0
        );
    }
}


/* =========================================================
   RENDER TABEL RINCIAN CATATAN
========================================================= */

function renderTabelCalk(data) {

    if (!Array.isArray(data) || data.length === 0) {

        return `
            <div class="calk-empty-detail">
                Tidak ada rincian rekening pada bagian ini.
            </div>
        `;
    }

    let rows = "";

    data.forEach((item, index) => {

        rows += `
            <tr>

                <td class="text-center">
                    ${index + 1}
                </td>

                <td class="text-nowrap">
                    ${escapeHtmlCalk(item.kode_coa || "-")}
                </td>

                <td>
                    ${escapeHtmlCalk(item.nama_coa || "-")}
                </td>

                <td class="text-right">
                    ${formatRupiahCalk(item.saldo_awal)}
                </td>

                <td class="text-right">
                    ${formatRupiahCalk(item.total_debit)}
                </td>

                <td class="text-right">
                    ${formatRupiahCalk(item.total_kredit)}
                </td>

                <td class="text-right">
                    ${formatRupiahCalk(item.mutasi)}
                </td>

                <td class="text-right font-weight-bold">
                    ${formatRupiahCalk(item.saldo_akhir)}
                </td>

            </tr>
        `;
    });

    return `
        <div class="calk-table-wrapper">

            <table class="calk-table">

                <thead>

                    <tr>

                        <th rowspan="2" class="text-center">
                            No
                        </th>

                        <th rowspan="2">
                            Kode Rekening
                        </th>

                        <th rowspan="2">
                            Nama Rekening
                        </th>

                        <th rowspan="2" class="text-right">
                            Saldo Awal
                        </th>

                        <th colspan="2" class="text-center">
                            Mutasi
                        </th>

                        <th rowspan="2" class="text-right">
                            Saldo Mutasi
                        </th>

                        <th rowspan="2" class="text-right">
                            Saldo Akhir
                        </th>

                    </tr>

                    <tr>

                        <th class="text-right">
                            Debit
                        </th>

                        <th class="text-right">
                            Kredit
                        </th>

                    </tr>

                </thead>

                <tbody>
                    ${rows}
                </tbody>

            </table>

        </div>
    `;
}


/* =========================================================
   RENDER SELURUH BAGIAN CALK
========================================================= */

function renderCalk(sections) {

    const container = getElementCalk("containerCalk");
    const empty = getElementCalk("emptyCalk");

    if (!container) return;

    if (empty) {
        empty.style.display = "none";
    }

    if (!Array.isArray(sections) || sections.length === 0) {

        tampilkanEmptyCalk(
            "Tidak ada saldo akun pada periode yang dipilih."
        );

        return;
    }

    let html = "";

    sections.forEach((section, index) => {

        const nomorBagian = section.nomor_bagian || index + 1;

        const judul = section.judul || `Bagian ${nomorBagian}`;

        const deskripsi = section.deskripsi || "";

        const data = section.data || [];

        html += `

            <div class="calk-section">

                <div class="calk-section-header">

                    <div class="calk-section-number">
                        ${escapeHtmlCalk(nomorBagian)}
                    </div>

                    <div class="calk-section-title">

                        <h3>
                            ${escapeHtmlCalk(judul)}
                        </h3>

                        <span>
                            ${formatAngkaCalk(
                                section.total_catatan || data.length
                            )}
                            rekening
                        </span>

                    </div>

                </div>

                <div class="calk-section-body">

                    ${
                        deskripsi
                            ? `
                                <div class="calk-description">
                                    ${escapeHtmlCalk(deskripsi)}
                                </div>
                              `
                            : ""
                    }

                    ${renderTabelCalk(data)}

                </div>

            </div>

        `;
    });

    container.innerHTML = html;

    container.style.display = "block";
}


/* =========================================================
   LOAD DATA CALK
   HANYA DIPANGGIL SAAT TOMBOL TAMPILKAN DIKLIK
========================================================= */

async function loadCalk() {

    const tanggalAwal = getElementCalk("filterTanggalAwalCalk");
    const tanggalAkhir = getElementCalk("filterTanggalAkhirCalk");

    if (!tanggalAwal || !tanggalAkhir) {

        console.error(
            "Element filter tanggal CALK tidak ditemukan."
        );

        return;
    }

    const awal = tanggalAwal.value;
    const akhir = tanggalAkhir.value;

    // =============================================
    // VALIDASI TANGGAL
    // =============================================

    if (!awal || !akhir) {

        alert("Tanggal awal dan tanggal akhir wajib diisi.");

        return;
    }

    if (awal > akhir) {

        alert("Tanggal awal tidak boleh melebihi tanggal akhir.");

        return;
    }

    // =============================================
    // TAMPILKAN LOADING
    // =============================================

    setLoadingCalk(true);

    const btnFilter = getElementCalk("btnFilterCalk");

    if (btnFilter) {
        btnFilter.disabled = true;
    }

    try {

        // =============================================
        // REQUEST API
        // =============================================

        const params = new URLSearchParams({
            tanggal_awal: awal,
            tanggal_akhir: akhir
        });

        const response = await fetch(
            `${API_CALK}?${params.toString()}`,
            {
                method: "GET",
                credentials: "same-origin",
                headers: {
                    "Accept": "application/json"
                },
                cache: "no-store"
            }
        );

        if (response.status === 401) {

            window.location.href = "/login";

            return;
        }

        const result = await response.json();

        if (!response.ok || !result.success) {

            throw new Error(
                result.message || "Gagal mengambil data CALK."
            );
        }

        // =============================================
        // SIMPAN DATA GLOBAL
        // =============================================

        window.DATA_CALK = result;

        // =============================================
        // UPDATE PERIODE
        // =============================================

        updatePeriodeCalk(result.periode);

        // =============================================
        // UPDATE SUMMARY
        // =============================================

        updateSummaryCalk(result.summary);

        // =============================================
        // RENDER BAGIAN CALK
        // =============================================

        renderCalk(result.sections);

    } catch (error) {

        console.error("Gagal memuat CALK:", error);

        window.DATA_CALK = null;

        tampilkanErrorCalk(error.message);

    } finally {

        const loading = getElementCalk("loadingCalk");

        if (loading) {
            loading.style.display = "none";
        }

        if (btnFilter) {
            btnFilter.disabled = false;
        }
    }
}


/* =========================================================
   RESET FILTER CALK
   TIDAK MEMANGGIL API
========================================================= */

function resetFilterCalk() {

    const tanggalAwal = getElementCalk("filterTanggalAwalCalk");
    const tanggalAkhir = getElementCalk("filterTanggalAkhirCalk");

    if (tanggalAwal) {
        tanggalAwal.value = "";
    }

    if (tanggalAkhir) {
        tanggalAkhir.value = "";
    }

    setDefaultTanggalCalk();

    kosongkanTampilanCalk();
}


/* =========================================================
   EXPORT EXCEL
   FORMAT CSV UTF-8 BOM
========================================================= */

function exportExcelCalk() {

    const result = window.DATA_CALK;

    if (!result || !result.success) {

        alert("Silakan tampilkan laporan terlebih dahulu.");

        return;
    }

    const sections = result.sections || [];

    if (sections.length === 0) {

        alert("Data CALK masih kosong.");

        return;
    }

    const rows = [];

    // =============================================
    // JUDUL LAPORAN
    // =============================================

    rows.push([
        "CATATAN ATAS LAPORAN KEUANGAN"
    ]);

    rows.push([
        "Periode",
        result.periode?.tanggal_awal_format ||
            result.periode?.tanggal_awal || "",
        "s/d",
        result.periode?.tanggal_akhir_format ||
            result.periode?.tanggal_akhir || ""
    ]);

    rows.push([]);

    // =============================================
    // HEADER DAN DETAIL SETIAP BAGIAN
    // =============================================

    sections.forEach((section) => {

        rows.push([
            `BAGIAN ${section.nomor_bagian || ""}`,
            section.judul || ""
        ]);

        if (section.deskripsi) {
            rows.push([section.deskripsi]);
        }

        rows.push([
            "No",
            "Kode Rekening",
            "Nama Rekening",
            "Saldo Awal",
            "Debit",
            "Kredit",
            "Saldo Mutasi",
            "Saldo Akhir"
        ]);

        (section.data || []).forEach((item, index) => {

            rows.push([
                index + 1,
                item.kode_coa || "",
                item.nama_coa || "",
                Number(item.saldo_awal || 0),
                Number(item.total_debit || 0),
                Number(item.total_kredit || 0),
                Number(item.mutasi || 0),
                Number(item.saldo_akhir || 0)
            ]);

        });

        rows.push([]);
    });

    // =============================================
    // CSV ESCAPE
    // =============================================

    const csv = rows.map(row => {

        return row.map(value => {

            let text = String(value ?? "");

            text = text.replace(/"/g, '""');

            return `"${text}"`;

        }).join(";");

    }).join("\r\n");

    // =============================================
    // DOWNLOAD FILE
    // =============================================

    const blob = new Blob(
        ["\uFEFF" + csv],
        {
            type: "text/csv;charset=utf-8;"
        }
    );

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    const tanggal = new Date().toISOString().slice(0, 10);

    link.href = url;

    link.download = `CALK_${tanggal}.csv`;

    document.body.appendChild(link);

    link.click();

    document.body.removeChild(link);

    URL.revokeObjectURL(url);
}


/* =========================================================
   CETAK PDF
========================================================= */

function cetakCalk() {

    const result = window.DATA_CALK;

    if (!result || !result.success) {

        alert("Silakan tampilkan laporan terlebih dahulu.");

        return;
    }

    if (!result.sections || result.sections.length === 0) {

        alert("Data CALK masih kosong.");

        return;
    }

    window.print();
}


/* =========================================================
   EVENT LISTENER
========================================================= */

function initEventCalk() {

    const btnFilter = getElementCalk("btnFilterCalk");
    const btnReset = getElementCalk("btnResetCalk");
    const btnCetak = getElementCalk("btnCetakCalk");
    const btnExport = getElementCalk("btnExportCalk");

    // =============================================
    // TOMBOL TAMPILKAN
    // SATU-SATUNYA PEMICU REQUEST API
    // =============================================

    if (btnFilter) {

        btnFilter.addEventListener("click", function (event) {

            event.preventDefault();

            loadCalk();

        });

    }

    // =============================================
    // TOMBOL RESET
    // =============================================

    if (btnReset) {

        btnReset.addEventListener("click", function (event) {

            event.preventDefault();

            resetFilterCalk();

        });

    }

    // =============================================
    // TOMBOL CETAK PDF
    // =============================================

    if (btnCetak) {

        btnCetak.addEventListener("click", function (event) {

            event.preventDefault();

            cetakCalk();

        });

    }

    // =============================================
    // TOMBOL EXPORT EXCEL
    // =============================================

    if (btnExport) {

        btnExport.addEventListener("click", function (event) {

            event.preventDefault();

            exportExcelCalk();

        });

    }
}


/* =========================================================
   INITIALIZATION
   TIDAK ADA LOAD API OTOMATIS
========================================================= */

document.addEventListener("DOMContentLoaded", function () {

    // Isi tanggal filter saja
    setDefaultTanggalCalk();

    // Pasang event tombol
    initEventCalk();

    // Pastikan halaman awal kosong
    kosongkanTampilanCalk();

});
