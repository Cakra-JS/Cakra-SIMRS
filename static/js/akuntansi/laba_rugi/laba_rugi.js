
/* =====================================================
   LAPORAN LABA RUGI
   DSMARThealth
   HIERARKI COA LEVEL 1 - 5
===================================================== */

document.addEventListener("DOMContentLoaded", function () {
    initLabaRugi();
});


/* =====================================================
   1. KONFIGURASI
===================================================== */

const API_LABA_RUGI =
    "/api/akuntansi/laba-rugi/list";

let dataLabaRugi = [];

let periodeLabaRugi = {
    tanggal_awal: "",
    tanggal_akhir: ""
};

let labaRugiSudahDimuat = false;

let akunTerbukaLabaRugi = new Set();


/* =====================================================
   2. HELPER ELEMENT
===================================================== */

function elLabaRugi(id) {
    return document.getElementById(id);
}


/* =====================================================
   3. FORMAT RUPIAH
===================================================== */

function formatRupiahLabaRugi(value) {

    return Number(value || 0).toLocaleString("id-ID", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });

}


/* =====================================================
   4. FORMAT TANGGAL
===================================================== */

function formatTanggalLabaRugi(value) {

    if (!value) return "-";

    const parts = String(value).split("-");

    if (parts.length !== 3) return value;

    return `${parts[2]}/${parts[1]}/${parts[0]}`;

}


/* =====================================================
   5. TANGGAL HARI INI
===================================================== */

function tanggalHariIniLabaRugi() {

    const sekarang = new Date();

    const tahun = sekarang.getFullYear();

    const bulan = String(
        sekarang.getMonth() + 1
    ).padStart(2, "0");

    const tanggal = String(
        sekarang.getDate()
    ).padStart(2, "0");

    return `${tahun}-${bulan}-${tanggal}`;

}


/* =====================================================
   6. TANGGAL AWAL BULAN
===================================================== */

function tanggalAwalBulanLabaRugi() {

    const sekarang = new Date();

    const tahun = sekarang.getFullYear();

    const bulan = String(
        sekarang.getMonth() + 1
    ).padStart(2, "0");

    return `${tahun}-${bulan}-01`;

}


/* =====================================================
   7. INISIALISASI
===================================================== */

function initLabaRugi() {

    const filterStart = elLabaRugi(
        "filterStartLabaRugi"
    );

    const filterEnd = elLabaRugi(
        "filterEndLabaRugi"
    );

    const btnFilter = elLabaRugi(
        "btnFilterLabaRugi"
    );

    const btnReset = elLabaRugi(
        "btnResetLabaRugi"
    );

    const btnCetak = elLabaRugi(
        "btnCetakLabaRugi"
    );

    const btnExport = elLabaRugi(
        "btnExportLabaRugi"
    );

    const filterSearch = elLabaRugi(
        "filterSearchLabaRugi"
    );


    // =============================================
    // DEFAULT PERIODE
    // =============================================

    if (filterStart && !filterStart.value) {

        filterStart.value =
            tanggalAwalBulanLabaRugi();

    }

    if (filterEnd && !filterEnd.value) {

        filterEnd.value =
            tanggalHariIniLabaRugi();

    }


    // =============================================
    // TOMBOL TAMPILKAN
    // =============================================

    if (btnFilter) {

        btnFilter.addEventListener(
            "click",
            loadLabaRugi
        );

    }


    // =============================================
    // TOMBOL RESET
    // =============================================

    if (btnReset) {

        btnReset.addEventListener(
            "click",
            resetLabaRugi
        );

    }


    // =============================================
    // PENCARIAN
    // =============================================

    if (filterSearch) {

        filterSearch.addEventListener(
            "input",
            function () {

                if (!labaRugiSudahDimuat) return;

                akunTerbukaLabaRugi.clear();

                renderLabaRugi();

            }
        );

    }


    // =============================================
    // CETAK
    // =============================================

    if (btnCetak) {

        btnCetak.addEventListener(
            "click",
            cetakLabaRugi
        );

    }


    // =============================================
    // EXPORT
    // =============================================

    if (btnExport) {

        btnExport.addEventListener(
            "click",
            exportLabaRugi
        );

    }


    // =============================================
    // KONDISI AWAL
    // =============================================

    dataLabaRugi = [];

    labaRugiSudahDimuat = false;

    akunTerbukaLabaRugi.clear();

    kosongkanTampilanAwalLabaRugi();

}


/* =====================================================
   8. KONDISI AWAL HALAMAN
===================================================== */

function kosongkanTampilanAwalLabaRugi() {

    const list = elLabaRugi("listLabaRugi");

    const empty = elLabaRugi("emptyLabaRugi");

    const loading = elLabaRugi("loadingLabaRugi");


    if (loading) {
        loading.style.display = "none";
    }

    if (list) {
        list.innerHTML = "";
        list.style.display = "none";
    }

    if (empty) {

        empty.style.display = "flex";

        empty.innerHTML = `
            <i class="fas fa-file-invoice-dollar"></i>
            <p>
                Silakan pilih periode laporan,
                kemudian klik Tampilkan.
            </p>
        `;

    }


    setTextLabaRugi(
        "infoPeriodeLabaRugi",
        "-"
    );

    setTextLabaRugi(
        "infoJumlahRekeningLabaRugi",
        "0"
    );

    setTextLabaRugi(
        "footerJumlahRekeningLabaRugi",
        "0"
    );


    updateSummaryLabaRugi(null);

}


/* =====================================================
   9. LOADING
===================================================== */

function showLoadingLabaRugi() {

    const loading = elLabaRugi(
        "loadingLabaRugi"
    );

    const empty = elLabaRugi(
        "emptyLabaRugi"
    );

    const list = elLabaRugi(
        "listLabaRugi"
    );


    if (loading) {
        loading.style.display = "flex";
    }

    if (empty) {
        empty.style.display = "none";
    }

    if (list) {
        list.style.display = "none";
    }

}


function hideLoadingLabaRugi() {

    const loading = elLabaRugi(
        "loadingLabaRugi"
    );

    if (loading) {
        loading.style.display = "none";
    }

}


/* =====================================================
   10. LOAD DATA API
===================================================== */

async function loadLabaRugi() {

    const tanggalAwal = elLabaRugi(
        "filterStartLabaRugi"
    )?.value;

    const tanggalAkhir = elLabaRugi(
        "filterEndLabaRugi"
    )?.value;


    // =============================================
    // VALIDASI TANGGAL
    // =============================================

    if (!tanggalAwal || !tanggalAkhir) {

        tampilkanPesanLabaRugi(
            "Tanggal awal dan tanggal akhir wajib diisi."
        );

        return;

    }


    if (tanggalAwal > tanggalAkhir) {

        tampilkanPesanLabaRugi(
            "Tanggal awal tidak boleh melebihi tanggal akhir."
        );

        return;

    }


    periodeLabaRugi = {
        tanggal_awal: tanggalAwal,
        tanggal_akhir: tanggalAkhir
    };


    showLoadingLabaRugi();


    try {

        const params = new URLSearchParams({

            tanggal_awal: tanggalAwal,

            tanggal_akhir: tanggalAkhir

        });


        const response = await fetch(
            `${API_LABA_RUGI}?${params.toString()}`,
            {
                method: "GET",

                headers: {
                    "Accept": "application/json"
                },

                credentials: "same-origin"
            }
        );


        const json = await response.json();


        if (!response.ok || !json.success) {

            throw new Error(
                json.message ||
                "Gagal mengambil data Laba Rugi."
            );

        }


        // =============================================
        // SIMPAN DATA API
        // =============================================

        dataLabaRugi = Array.isArray(json.data)
            ? json.data
            : [];


        labaRugiSudahDimuat = true;

        akunTerbukaLabaRugi.clear();


        // =============================================
        // INFORMASI PERIODE
        // =============================================

        updateInfoLabaRugi(json);


        // =============================================
        // RENDER DATA
        // =============================================

        renderLabaRugi();


    } catch (error) {

        console.error(
            "Error Laba Rugi:",
            error
        );

        dataLabaRugi = [];

        labaRugiSudahDimuat = false;


        tampilkanPesanLabaRugi(
            error.message ||
            "Terjadi kesalahan saat mengambil data."
        );


        updateSummaryLabaRugi(null);


    } finally {

        hideLoadingLabaRugi();

    }

}


/* =====================================================
   11. UPDATE INFORMASI PERIODE
===================================================== */

function updateInfoLabaRugi(json) {

    const awal = formatTanggalLabaRugi(
        json.periode?.tanggal_awal
    );

    const akhir = formatTanggalLabaRugi(
        json.periode?.tanggal_akhir
    );


    setTextLabaRugi(
        "infoPeriodeLabaRugi",
        `${awal} s/d ${akhir}`
    );


    setTextLabaRugi(
        "infoJumlahRekeningLabaRugi",
        Number(json.total_rekening || 0).toLocaleString("id-ID")
    );


    setTextLabaRugi(
        "footerJumlahRekeningLabaRugi",
        Number(json.total_rekening || 0).toLocaleString("id-ID")
    );

}


/* =====================================================
   12. HELPER TREE COA
===================================================== */

function getChildrenLabaRugi(node) {

    return Array.isArray(node?.children)
        ? node.children
        : [];

}


function getKeyAkunLabaRugi(node) {

    return String(
        node?.jurnal_coa_id ??
        node?.kode_coa ??
        node?.nama_coa ??
        ""
    );

}


function hitungJumlahLeafLabaRugi(node) {

    const children = getChildrenLabaRugi(node);

    if (children.length === 0) {
        return 1;
    }

    return children.reduce(
        (total, child) => {
            return total + hitungJumlahLeafLabaRugi(child);
        },
        0
    );

}


function hitungJumlahLeafKelompokLabaRugi(kelompok) {

    const data = Array.isArray(kelompok?.data)
        ? kelompok.data
        : [];

    return data.reduce(
        (total, node) => {
            return total + hitungJumlahLeafLabaRugi(node);
        },
        0
    );

}


/* =====================================================
   13. FILTER TREE REKENING
===================================================== */

function filterNodeLabaRugi(node, keyword) {

    if (!keyword) {
        return node;
    }


    const kode = String(
        node.kode_coa || ""
    ).toLowerCase();

    const nama = String(
        node.nama_coa || ""
    ).toLowerCase();


    const cocok = (
        kode.includes(keyword) ||
        nama.includes(keyword)
    );


    // =============================================
    // JIKA INDUK COCOK
    // TAMPILKAN SELURUH ANAK
    // =============================================

    if (cocok) {
        return node;
    }


    // =============================================
    // FILTER ANAK
    // =============================================

    const children = getChildrenLabaRugi(node);

    const filteredChildren = children
        .map(child => filterNodeLabaRugi(child, keyword))
        .filter(Boolean);


    if (filteredChildren.length === 0) {
        return null;
    }


    // =============================================
    // HITUNG ULANG TOTAL DARI ANAK
    // =============================================

    const debit = filteredChildren.reduce(
        (total, child) => {
            return total + Number(child.debit || 0);
        },
        0
    );

    const kredit = filteredChildren.reduce(
        (total, child) => {
            return total + Number(child.kredit || 0);
        },
        0
    );

    const saldo = filteredChildren.reduce(
        (total, child) => {
            return total + Number(child.saldo || 0);
        },
        0
    );


    return {

        ...node,

        debit,

        kredit,

        saldo,

        children: filteredChildren

    };

}


/* =====================================================
   14. FILTER DATA KELOMPOK
===================================================== */

function getFilteredDataLabaRugi() {

    const keyword = (
        elLabaRugi("filterSearchLabaRugi")?.value || ""
    ).trim().toLowerCase();


    return dataLabaRugi.map(kelompok => {

        const daftarAkun = Array.isArray(kelompok.data)
            ? kelompok.data
            : [];


        const filteredAkun = daftarAkun
            .map(akun => filterNodeLabaRugi(akun, keyword))
            .filter(Boolean);


        const total = filteredAkun.reduce(
            (sum, akun) => {
                return sum + Number(akun.saldo || 0);
            },
            0
        );


        return {

            ...kelompok,

            data: filteredAkun,

            total

        };

    }).filter(kelompok => kelompok.data.length > 0);

}


/* =====================================================
   15. TOGGLE BUKA / TUTUP REKENING
===================================================== */

function toggleAkunLabaRugi(key) {

    if (akunTerbukaLabaRugi.has(key)) {

        akunTerbukaLabaRugi.delete(key);

    } else {

        akunTerbukaLabaRugi.add(key);

    }

    renderLabaRugi();

}


/* =====================================================
   16. BUKA SEMUA REKENING
===================================================== */

function bukaSemuaAkunLabaRugi(data) {

    data.forEach(kelompok => {

        (kelompok.data || []).forEach(akun => {

            bukaNodeLabaRugi(akun);

        });

    });

}


function bukaNodeLabaRugi(node) {

    const children = getChildrenLabaRugi(node);

    if (!children.length) return;


    akunTerbukaLabaRugi.add(
        getKeyAkunLabaRugi(node)
    );


    children.forEach(child => {

        bukaNodeLabaRugi(child);

    });

}


/* =====================================================
   17. TUTUP SEMUA REKENING
===================================================== */

function tutupSemuaAkunLabaRugi() {

    akunTerbukaLabaRugi.clear();

    renderLabaRugi();

}


/* =====================================================
   18. RENDER BARIS REKENING
===================================================== */

function renderBarisAkunLabaRugi(
    akun,
    nomor,
    depth = 0
) {

    const children = getChildrenLabaRugi(akun);

    const memilikiAnak = children.length > 0;

    const key = getKeyAkunLabaRugi(akun);

    const terbuka = akunTerbukaLabaRugi.has(key);

    const kode = escapeHtmlLabaRugi(
        akun.kode_coa
    );

    const nama = escapeHtmlLabaRugi(
        akun.nama_coa
    );


    const indent = depth * 22;


    let html = `

        <tr
            class="row-coa ${memilikiAnak ? "row-coa-parent" : "row-coa-detail"}"
            data-coa-key="${escapeHtmlLabaRugi(key)}"
        >

            <td class="text-center">
                ${memilikiAnak ? "" : nomor.value++}
            </td>

            <td class="kode-coa-cell">
                <div
                    class="coa-tree-content"
                    style="padding-left:${indent}px;"
                >

                    ${
                        memilikiAnak
                            ? `
                                <button
                                    type="button"
                                    class="btn-toggle-coa"
                                    data-coa-toggle="${escapeHtmlLabaRugi(key)}"
                                    title="${terbuka ? "Tutup detail" : "Lihat detail"}"
                                >
                                    <i class="fas fa-chevron-${terbuka ? "down" : "right"}"></i>
                                </button>
                            `
                            : `
                                <span class="coa-tree-space"></span>
                            `
                    }

                    <span class="coa-kode">
                        ${kode}
                    </span>

                </div>
            </td>

            <td class="nama-coa-cell">
                <div
                    class="coa-tree-content"
                    style="padding-left:${indent}px;"
                >
                    ${nama}
                </div>
            </td>

            <td class="text-end">
                ${formatRupiahLabaRugi(akun.debit)}
            </td>

            <td class="text-end">
                ${formatRupiahLabaRugi(akun.kredit)}
            </td>

            <td class="text-end">
                ${formatRupiahLabaRugi(akun.saldo)}
            </td>

        </tr>

    `;


    // =============================================
    // DETAIL ANAK
    // =============================================

    if (memilikiAnak && terbuka) {

        children.forEach(child => {

            html += renderBarisAkunLabaRugi(
                child,
                nomor,
                depth + 1
            );

        });

    }


    return html;

}


/* =====================================================
   19. RENDER LAPORAN LABA RUGI
===================================================== */

function renderLabaRugi() {

    const list = elLabaRugi("listLabaRugi");

    const empty = elLabaRugi("emptyLabaRugi");


    if (!list) return;


    const filteredData = getFilteredDataLabaRugi();


    // =============================================
    // HITUNG JUMLAH REKENING LEVEL 5
    // =============================================

    const totalRekening = filteredData.reduce(
        (total, kelompok) => {
            return total + hitungJumlahLeafKelompokLabaRugi(kelompok);
        },
        0
    );


    // =============================================
    // KONDISI DATA KOSONG
    // =============================================

    if (totalRekening === 0) {

        list.innerHTML = "";

        list.style.display = "none";


        if (empty) {

            empty.style.display = "flex";

            empty.innerHTML = `
                <i class="fas fa-file-invoice-dollar"></i>
                <p>
                    ${
                        elLabaRugi("filterSearchLabaRugi")?.value
                            ? "Rekening tidak ditemukan."
                            : "Belum ada transaksi pendapatan atau beban pada periode ini."
                    }
                </p>
            `;

        }


        updateSummaryLabaRugi(filteredData);

        updateJumlahRekeningLabaRugi(0);

        return;

    }


    if (empty) {
        empty.style.display = "none";
    }

    list.style.display = "block";


    // =============================================
    // HEADER TABEL
    // =============================================

    let html = `

        <div class="table-responsive">

            <table class="laba-rugi-table">

                <thead>

                    <tr>

                        <th style="width:55px;">
                            No
                        </th>

                        <th style="width:180px;">
                            Kode Rekening
                        </th>

                        <th>
                            Nama Rekening
                        </th>

                        <th style="width:190px;">
                            Debit
                        </th>

                        <th style="width:190px;">
                            Kredit
                        </th>

                        <th style="width:210px;">
                            Saldo
                        </th>

                    </tr>

                </thead>

                <tbody>

    `;


    // =============================================
    // ISI TABEL
    // =============================================

    filteredData.forEach(kelompok => {

        html += `

            <tr class="row-kategori">

                <td colspan="6">
                    ${escapeHtmlLabaRugi(kelompok.nama_kelompok)}
                </td>

            </tr>

        `;


        const nomor = {
            value: 1
        };


        kelompok.data.forEach(akun => {

            html += renderBarisAkunLabaRugi(
                akun,
                nomor,
                0
            );

        });


        // =========================================
        // SUBTOTAL KELOMPOK
        // =========================================

        html += `

            <tr class="row-subtotal">

                <td colspan="5">
                    TOTAL ${escapeHtmlLabaRugi(kelompok.nama_kelompok)}
                </td>

                <td class="text-end">
                    ${formatRupiahLabaRugi(kelompok.total)}
                </td>

            </tr>

        `;

    });


    html += `

                </tbody>

            </table>

        </div>

    `;


    list.innerHTML = html;


    // =============================================
    // EVENT TOGGLE
    // =============================================

    list.querySelectorAll("[data-coa-toggle]").forEach(button => {

        button.addEventListener("click", function () {

            const key = this.dataset.coaToggle;

            toggleAkunLabaRugi(key);

        });

    });


    // =============================================
    // UPDATE RINGKASAN
    // =============================================

    updateSummaryLabaRugi(filteredData);

    updateJumlahRekeningLabaRugi(totalRekening);

}


/* =====================================================
   20. HITUNG SUMMARY
===================================================== */

function hitungSummaryLabaRugi(data) {

    const summary = {

        total_pendapatan_operasional: 0,

        total_harga_pokok_pendapatan: 0,

        total_beban_operasional: 0,

        total_pendapatan_lain: 0,

        total_beban_lain: 0,

        laba_kotor: 0,

        laba_operasional: 0,

        total_pendapatan: 0,

        total_beban: 0,

        laba_rugi_bersih: 0,

        status: "IMPAS"

    };


    data.forEach(kelompok => {

        const kode = String(
            kelompok.kode_kelompok || ""
        );

        const total = Number(
            kelompok.total || 0
        );


        switch (kode) {

            case "4":

                summary.total_pendapatan_operasional += total;

                break;


            case "5":

                summary.total_harga_pokok_pendapatan += total;

                break;


            case "6":

                summary.total_beban_operasional += total;

                break;


            case "7":

                summary.total_pendapatan_lain += total;

                break;


            case "8":

                summary.total_beban_lain += total;

                break;

        }

    });


    // =============================================
    // TOTAL PENDAPATAN
    // =============================================

    summary.total_pendapatan = (
        summary.total_pendapatan_operasional
        + summary.total_pendapatan_lain
    );


    // =============================================
    // LABA KOTOR
    // =============================================

    summary.laba_kotor = (
        summary.total_pendapatan_operasional
        - summary.total_harga_pokok_pendapatan
    );


    // =============================================
    // LABA OPERASIONAL
    // =============================================

    summary.laba_operasional = (
        summary.laba_kotor
        - summary.total_beban_operasional
    );


    // =============================================
    // TOTAL BEBAN
    // =============================================

    summary.total_beban = (
        summary.total_harga_pokok_pendapatan
        + summary.total_beban_operasional
        + summary.total_beban_lain
    );


    // =============================================
    // LABA RUGI BERSIH
    // =============================================

    summary.laba_rugi_bersih = (
        summary.laba_operasional
        + summary.total_pendapatan_lain
        - summary.total_beban_lain
    );


    // =============================================
    // STATUS
    // =============================================

    if (summary.laba_rugi_bersih > 0) {

        summary.status = "LABA";

    } else if (summary.laba_rugi_bersih < 0) {

        summary.status = "RUGI";

    } else {

        summary.status = "IMPAS";

    }


    return summary;

}


/* =====================================================
   21. UPDATE SUMMARY HTML
===================================================== */

function updateSummaryLabaRugi(data) {

    const summary = data === null
        ? {
            total_pendapatan: 0,
            total_beban: 0,
            laba_rugi_bersih: 0,
            status: "-"
        }
        : hitungSummaryLabaRugi(data);


    setTextLabaRugi(
        "totalPendapatanLabaRugi",
        formatRupiahLabaRugi(summary.total_pendapatan)
    );


    setTextLabaRugi(
        "totalBebanLabaRugi",
        formatRupiahLabaRugi(summary.total_beban)
    );


    setTextLabaRugi(
        "totalLabaRugiBersih",
        formatRupiahLabaRugi(summary.laba_rugi_bersih)
    );


    const statusElement = elLabaRugi(
        "statusLabaRugi"
    );


    if (statusElement) {

        statusElement.textContent = summary.status;

        statusElement.classList.remove(
            "status-laba",
            "status-rugi"
        );


        if (summary.status === "LABA") {

            statusElement.classList.add(
                "status-laba"
            );

        } else if (summary.status === "RUGI") {

            statusElement.classList.add(
                "status-rugi"
            );

        }

    }

}


/* =====================================================
   22. UPDATE JUMLAH REKENING
===================================================== */

function updateJumlahRekeningLabaRugi(total) {

    setTextLabaRugi(
        "infoJumlahRekeningLabaRugi",
        Number(total || 0).toLocaleString("id-ID")
    );

    setTextLabaRugi(
        "footerJumlahRekeningLabaRugi",
        Number(total || 0).toLocaleString("id-ID")
    );

}


/* =====================================================
   23. SET TEXT
===================================================== */

function setTextLabaRugi(id, value) {

    const element = elLabaRugi(id);

    if (element) {
        element.textContent = value;
    }

}


/* =====================================================
   24. PESAN KOSONG / ERROR
===================================================== */

function tampilkanPesanLabaRugi(pesan) {

    const list = elLabaRugi("listLabaRugi");

    const empty = elLabaRugi("emptyLabaRugi");


    if (list) {

        list.innerHTML = "";

        list.style.display = "none";

    }


    if (empty) {

        empty.style.display = "flex";

        empty.innerHTML = `
            <i class="fas fa-exclamation-circle"></i>
            <p>${escapeHtmlLabaRugi(pesan)}</p>
        `;

    }


    hideLoadingLabaRugi();

}


/* =====================================================
   25. RESET FILTER
===================================================== */

function resetLabaRugi() {

    const filterStart = elLabaRugi(
        "filterStartLabaRugi"
    );

    const filterEnd = elLabaRugi(
        "filterEndLabaRugi"
    );

    const filterSearch = elLabaRugi(
        "filterSearchLabaRugi"
    );


    if (filterStart) {

        filterStart.value =
            tanggalAwalBulanLabaRugi();

    }

    if (filterEnd) {

        filterEnd.value =
            tanggalHariIniLabaRugi();

    }

    if (filterSearch) {

        filterSearch.value = "";

    }


    dataLabaRugi = [];

    labaRugiSudahDimuat = false;

    akunTerbukaLabaRugi.clear();

    periodeLabaRugi = {
        tanggal_awal: "",
        tanggal_akhir: ""
    };


    kosongkanTampilanAwalLabaRugi();

}


/* =====================================================
   26. HELPER: BENTUK DATA CETAK / EXPORT
===================================================== */

function flattenDataLabaRugi(data) {

    const rows = [];

    data.forEach(kelompok => {

        rows.push({
            tipe: "kelompok",
            nama: kelompok.nama_kelompok
        });


        const nomor = {
            value: 1
        };


        (kelompok.data || []).forEach(akun => {

            flattenNodeLabaRugi(
                akun,
                rows,
                nomor,
                0
            );

        });


        rows.push({

            tipe: "subtotal",

            nama: kelompok.nama_kelompok,

            saldo: Number(kelompok.total || 0)

        });

    });

    return rows;

}


function flattenNodeLabaRugi(
    node,
    rows,
    nomor,
    depth = 0
) {

    const children = getChildrenLabaRugi(node);

    const memilikiAnak = children.length > 0;


    rows.push({

        tipe: memilikiAnak ? "induk" : "detail",

        nomor: memilikiAnak ? "" : nomor.value++,

        kode: node.kode_coa || "",

        nama: node.nama_coa || "",

        debit: Number(node.debit || 0),

        kredit: Number(node.kredit || 0),

        saldo: Number(node.saldo || 0),

        depth

    });


    children.forEach(child => {

        flattenNodeLabaRugi(
            child,
            rows,
            nomor,
            depth + 1
        );

    });

}


/* =====================================================
   27. CETAK LAPORAN LABA RUGI
===================================================== */

function cetakLabaRugi() {

    if (!labaRugiSudahDimuat || !dataLabaRugi.length) {

        alert(
            "Silakan tampilkan data Laba Rugi terlebih dahulu."
        );

        return;

    }


    const filteredData = getFilteredDataLabaRugi();

    const summary = hitungSummaryLabaRugi(
        filteredData
    );


    if (!filteredData.length) {

        alert("Tidak ada data untuk dicetak.");

        return;

    }


    const flatRows = flattenDataLabaRugi(
        filteredData
    );


    let rows = "";


    flatRows.forEach(row => {

        if (row.tipe === "kelompok") {

            rows += `

                <tr class="kategori">

                    <td colspan="6">
                        ${escapeHtmlLabaRugi(row.nama)}
                    </td>

                </tr>

            `;

            return;

        }


        if (row.tipe === "subtotal") {

            rows += `

                <tr class="subtotal">

                    <td colspan="5">
                        TOTAL ${escapeHtmlLabaRugi(row.nama)}
                    </td>

                    <td class="angka">
                        ${formatRupiahLabaRugi(row.saldo)}
                    </td>

                </tr>

            `;

            return;

        }


        rows += `

            <tr class="${row.tipe === "induk" ? "induk" : ""}">

                <td>${row.nomor}</td>

                <td>
                    ${escapeHtmlLabaRugi(row.kode)}
                </td>

                <td style="padding-left:${12 + row.depth * 18}px;">
                    ${escapeHtmlLabaRugi(row.nama)}
                </td>

                <td class="angka">
                    ${formatRupiahLabaRugi(row.debit)}
                </td>

                <td class="angka">
                    ${formatRupiahLabaRugi(row.kredit)}
                </td>

                <td class="angka">
                    ${formatRupiahLabaRugi(row.saldo)}
                </td>

            </tr>

        `;

    });


    const printWindow = window.open(
        "",
        "_blank"
    );


    if (!printWindow) {

        alert(
            "Popup diblokir browser. Izinkan popup untuk mencetak laporan."
        );

        return;

    }


    const tanggalAwal = formatTanggalLabaRugi(
        periodeLabaRugi.tanggal_awal
    );

    const tanggalAkhir = formatTanggalLabaRugi(
        periodeLabaRugi.tanggal_akhir
    );


    printWindow.document.write(`

        <!DOCTYPE html>

        <html lang="id">

        <head>

            <meta charset="UTF-8">

            <title>Laporan Laba Rugi</title>

            <style>

                body {
                    font-family: Arial, sans-serif;
                    color: #222;
                    padding: 20px;
                }

                h2 {
                    text-align: center;
                    margin-bottom: 5px;
                }

                .periode {
                    text-align: center;
                    margin-bottom: 20px;
                    font-size: 13px;
                }

                table {
                    width: 100%;
                    border-collapse: collapse;
                    font-size: 10px;
                }

                th, td {
                    border: 1px solid #777;
                    padding: 7px 6px;
                }

                th {
                    background: #eeeeee;
                    text-align: center;
                }

                td.angka {
                    text-align: right;
                    white-space: nowrap;
                }

                .kategori td {
                    background: #eaf3f9;
                    color: #084772;
                    font-weight: bold;
                }

                .induk td {
                    font-weight: bold;
                    background: #f7f9fb;
                }

                .subtotal td {
                    background: #f0f6fa;
                    color: #084772;
                    font-weight: bold;
                }

                .summary {
                    margin-top: 20px;
                    width: 100%;
                    border-collapse: collapse;
                }

                .summary td {
                    padding: 8px;
                }

                .hasil {
                    font-weight: bold;
                    background: #eeeeee;
                }

                @page {
                    size: A4 landscape;
                    margin: 10mm;
                }

                @media print {
                    body {
                        padding: 0;
                    }
                }

            </style>

        </head>

        <body>

            <h2>LAPORAN LABA RUGI</h2>

            <div class="periode">
                Periode ${tanggalAwal} s/d ${tanggalAkhir}
            </div>

            <table>

                <thead>

                    <tr>

                        <th>No</th>

                        <th>Kode Rekening</th>

                        <th>Nama Rekening</th>

                        <th>Debit</th>

                        <th>Kredit</th>

                        <th>Saldo</th>

                    </tr>

                </thead>

                <tbody>

                    ${rows}

                </tbody>

            </table>


            <table class="summary">

                <tbody>

                    <tr>

                        <td>Total Pendapatan</td>

                        <td class="angka">
                            ${formatRupiahLabaRugi(summary.total_pendapatan)}
                        </td>

                    </tr>

                    <tr>

                        <td>Total Beban</td>

                        <td class="angka">
                            ${formatRupiahLabaRugi(summary.total_beban)}
                        </td>

                    </tr>

                    <tr class="hasil">

                        <td>Laba / Rugi Bersih (${summary.status})</td>

                        <td class="angka">
                            ${formatRupiahLabaRugi(summary.laba_rugi_bersih)}
                        </td>

                    </tr>

                </tbody>

            </table>


            <script>

                window.onload = function () {
                    window.print();
                };

            <\/script>

        </body>

        </html>

    `);


    printWindow.document.close();

}


/* =====================================================
   28. EXPORT CSV
   DAPAT DIBUKA DENGAN MICROSOFT EXCEL
===================================================== */

function exportLabaRugi() {

    if (!labaRugiSudahDimuat || !dataLabaRugi.length) {

        alert(
            "Silakan tampilkan data Laba Rugi terlebih dahulu."
        );

        return;

    }


    const filteredData = getFilteredDataLabaRugi();

    const summary = hitungSummaryLabaRugi(
        filteredData
    );


    if (!filteredData.length) {

        alert("Tidak ada data untuk diexport.");

        return;

    }


    const rows = [];


    // =============================================
    // JUDUL
    // =============================================

    rows.push([
        "LAPORAN LABA RUGI"
    ]);


    rows.push([

        "Periode",

        periodeLabaRugi.tanggal_awal,

        "s/d",

        periodeLabaRugi.tanggal_akhir

    ]);


    rows.push([]);


    // =============================================
    // HEADER
    // =============================================

    rows.push([

        "No",

        "Kode Rekening",

        "Nama Rekening",

        "Debit",

        "Kredit",

        "Saldo"

    ]);


    // =============================================
    // DATA HIERARKI
    // =============================================

    const flatRows = flattenDataLabaRugi(
        filteredData
    );


    flatRows.forEach(row => {

        if (row.tipe === "kelompok") {

            rows.push([

                "",

                "",

                row.nama,

                "",

                "",

                ""

            ]);

            return;

        }


        if (row.tipe === "subtotal") {

            rows.push([

                "",

                "",

                `TOTAL ${row.nama}`,

                "",

                "",

                Number(row.saldo || 0)

            ]);

            return;

        }


        rows.push([

            row.nomor,

            row.kode,

            `${"    ".repeat(row.depth)}${row.nama}`,

            Number(row.debit || 0),

            Number(row.kredit || 0),

            Number(row.saldo || 0)

        ]);

    });


    // =============================================
    // RINGKASAN
    // =============================================

    rows.push([]);

    rows.push([
        "RINGKASAN LABA RUGI"
    ]);

    rows.push([
        "Total Pendapatan",
        "",
        "",
        "",
        "",
        summary.total_pendapatan
    ]);

    rows.push([
        "Total Beban",
        "",
        "",
        "",
        "",
        summary.total_beban
    ]);

    rows.push([
        `Laba / Rugi Bersih (${summary.status})`,
        "",
        "",
        "",
        "",
        summary.laba_rugi_bersih
    ]);


    // =============================================
    // KONVERSI CSV
    // =============================================

    const csv = rows.map(row => {

        return row.map(value => {

            const text = String(value ?? "");

            return `"${text.replace(/"/g, '""')}"`;

        }).join(";");

    }).join("\r\n");


    // =============================================
    // DOWNLOAD
    // =============================================

    const blob = new Blob(
        ["\uFEFF" + csv],
        {
            type: "text/csv;charset=utf-8;"
        }
    );


    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");


    link.href = url;

    link.download =
        `Laba_Rugi_${periodeLabaRugi.tanggal_awal}_${periodeLabaRugi.tanggal_akhir}.csv`;


    document.body.appendChild(link);

    link.click();

    document.body.removeChild(link);


    URL.revokeObjectURL(url);

}


/* =====================================================
   29. ESCAPE HTML
===================================================== */

function escapeHtmlLabaRugi(value) {

    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");

}
