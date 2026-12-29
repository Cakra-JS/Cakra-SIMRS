
/* =====================================================
   NERACA SALDO
   DSMART HEALTH
   DATA DIMUAT HANYA SAAT TOMBOL TAMPILKAN DIKLIK
===================================================== */

document.addEventListener("DOMContentLoaded", function () {
    initNeracaSaldo();
});


/* =====================================================
   KONFIGURASI
===================================================== */

const API_NERACA_SALDO =
    "/api/akuntansi/neraca-saldo/list";

let dataNeracaSaldo = [];

let periodeNeracaSaldo = {
    tanggal_awal: "",
    tanggal_akhir: ""
};

let neracaSaldoSudahDimuat = false;


/* =====================================================
   HELPER ELEMENT
===================================================== */

function elNeracaSaldo(id) {
    return document.getElementById(id);
}


/* =====================================================
   FORMAT ANGKA
===================================================== */

function formatRupiahNeracaSaldo(value) {
    return Number(value || 0).toLocaleString("id-ID", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}


/* =====================================================
   FORMAT TANGGAL
===================================================== */

function formatTanggalNeracaSaldo(value) {
    if (!value) return "-";

    const parts = String(value).split("-");

    if (parts.length !== 3) return value;

    return `${parts[2]}/${parts[1]}/${parts[0]}`;
}


/* =====================================================
   TANGGAL HARI INI
===================================================== */

function tanggalHariIniNeracaSaldo() {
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
   TANGGAL AWAL BULAN
===================================================== */

function tanggalAwalBulanNeracaSaldo() {
    const sekarang = new Date();

    const tahun = sekarang.getFullYear();

    const bulan = String(
        sekarang.getMonth() + 1
    ).padStart(2, "0");

    return `${tahun}-${bulan}-01`;
}


/* =====================================================
   1. INISIALISASI
===================================================== */

function initNeracaSaldo() {

    const filterStart = elNeracaSaldo("filterStart");
    const filterEnd = elNeracaSaldo("filterEnd");

    const btnFilter = elNeracaSaldo(
        "btnFilterNeracaSaldo"
    );

    const btnReset = elNeracaSaldo(
        "btnResetNeracaSaldo"
    );

    const btnCetak = elNeracaSaldo(
        "btnCetakNeracaSaldo"
    );

    const btnExport = elNeracaSaldo(
        "btnExportNeracaSaldo"
    );

    const filterSearch = elNeracaSaldo(
        "filterSearch"
    );


    // =============================================
    // DEFAULT PERIODE BULAN BERJALAN
    // =============================================

    if (filterStart && !filterStart.value) {
        filterStart.value =
            tanggalAwalBulanNeracaSaldo();
    }

    if (filterEnd && !filterEnd.value) {
        filterEnd.value =
            tanggalHariIniNeracaSaldo();
    }


    // =============================================
    // TOMBOL TAMPILKAN
    // =============================================

    if (btnFilter) {
        btnFilter.addEventListener(
            "click",
            loadNeracaSaldo
        );
    }


    // =============================================
    // TOMBOL RESET
    // =============================================

    if (btnReset) {
        btnReset.addEventListener(
            "click",
            resetNeracaSaldo
        );
    }


    // =============================================
    // PENCARIAN
    // =============================================

    if (filterSearch) {
        filterSearch.addEventListener(
            "input",
            function () {

                if (!neracaSaldoSudahDimuat) return;

                renderNeracaSaldo();

            }
        );
    }


    // =============================================
    // TOMBOL CETAK
    // =============================================

    if (btnCetak) {
        btnCetak.addEventListener(
            "click",
            cetakNeracaSaldo
        );
    }


    // =============================================
    // TOMBOL EXPORT
    // =============================================

    if (btnExport) {
        btnExport.addEventListener(
            "click",
            exportNeracaSaldo
        );
    }


    // =============================================
    // KONDISI AWAL HALAMAN
    // TIDAK ADA REQUEST API
    // =============================================

    dataNeracaSaldo = [];

    neracaSaldoSudahDimuat = false;

    kosongkanTampilanAwalNeracaSaldo();

}


/* =====================================================
   2. KONDISI AWAL HALAMAN
===================================================== */

function kosongkanTampilanAwalNeracaSaldo() {

    const list = elNeracaSaldo(
        "listNeracaSaldo"
    );

    const empty = elNeracaSaldo(
        "emptyNeracaSaldo"
    );

    const loading = elNeracaSaldo(
        "loadingNeracaSaldo"
    );


    if (loading) {
        loading.style.display = "none";
    }

    if (list) {
        list.innerHTML = "";
        list.style.display = "none";
    }

    if (empty) {
        empty.style.display = "block";
        empty.textContent =
            "Silakan pilih periode laporan, kemudian klik Tampilkan.";
    }


    // Informasi periode

    setTextNeracaSaldo(
        "infoPeriode",
        "-"
    );

    setTextNeracaSaldo(
        "infoJumlahRekening",
        "0"
    );

    setTextNeracaSaldo(
        "footerJumlahRekening",
        "0"
    );


    // Summary

    updateSummaryNeracaSaldo([]);

}


/* =====================================================
   3. LOADING
===================================================== */

function showLoadingNeracaSaldo() {

    const loading = elNeracaSaldo(
        "loadingNeracaSaldo"
    );

    const empty = elNeracaSaldo(
        "emptyNeracaSaldo"
    );

    const list = elNeracaSaldo(
        "listNeracaSaldo"
    );


    if (loading) loading.style.display = "block";

    if (empty) empty.style.display = "none";

    if (list) list.style.display = "none";

}


function hideLoadingNeracaSaldo() {

    const loading = elNeracaSaldo(
        "loadingNeracaSaldo"
    );

    if (loading) {
        loading.style.display = "none";
    }

}


/* =====================================================
   4. LOAD DATA API
   HANYA DIPANGGIL DARI TOMBOL TAMPILKAN
===================================================== */

async function loadNeracaSaldo() {

    const tanggalAwal = elNeracaSaldo(
        "filterStart"
    )?.value;

    const tanggalAkhir = elNeracaSaldo(
        "filterEnd"
    )?.value;


    // =============================================
    // VALIDASI TANGGAL
    // =============================================

    if (!tanggalAwal || !tanggalAkhir) {

        tampilkanPesanNeracaSaldo(
            "Tanggal awal dan tanggal akhir wajib diisi."
        );

        return;
    }


    if (tanggalAwal > tanggalAkhir) {

        tampilkanPesanNeracaSaldo(
            "Tanggal awal tidak boleh melebihi tanggal akhir."
        );

        return;
    }


    periodeNeracaSaldo = {
        tanggal_awal: tanggalAwal,
        tanggal_akhir: tanggalAkhir
    };


    showLoadingNeracaSaldo();


    try {

        const params = new URLSearchParams({
            tanggal_awal: tanggalAwal,
            tanggal_akhir: tanggalAkhir
        });


        const response = await fetch(
            `${API_NERACA_SALDO}?${params.toString()}`,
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
                "Gagal mengambil data Neraca Saldo."
            );

        }


        // =============================================
        // SIMPAN DATA
        // =============================================

        dataNeracaSaldo = Array.isArray(json.data)
            ? json.data
            : [];

        neracaSaldoSudahDimuat = true;


        // =============================================
        // UPDATE INFORMASI
        // =============================================

        updateInfoNeracaSaldo(json);


        // =============================================
        // RENDER TABEL
        // =============================================

        renderNeracaSaldo();


    } catch (error) {

        console.error(
            "Error Neraca Saldo:",
            error
        );

        dataNeracaSaldo = [];

        neracaSaldoSudahDimuat = false;

        tampilkanPesanNeracaSaldo(
            error.message ||
            "Terjadi kesalahan saat mengambil data."
        );

        updateSummaryNeracaSaldo([]);

    } finally {

        hideLoadingNeracaSaldo();

    }

}


/* =====================================================
   5. UPDATE INFORMASI PERIODE
===================================================== */

function updateInfoNeracaSaldo(json) {

    const awal = formatTanggalNeracaSaldo(
        json.periode?.tanggal_awal
    );

    const akhir = formatTanggalNeracaSaldo(
        json.periode?.tanggal_akhir
    );


    setTextNeracaSaldo(
        "infoPeriode",
        `${awal} s/d ${akhir}`
    );


    setTextNeracaSaldo(
        "infoJumlahRekening",
        Number(json.total_rekening || 0).toLocaleString("id-ID")
    );


    setTextNeracaSaldo(
        "footerJumlahRekening",
        Number(json.total_rekening || 0).toLocaleString("id-ID")
    );

}


/* =====================================================
   6. RENDER TABEL NERACA SALDO
===================================================== */

function renderNeracaSaldo() {

    const list = elNeracaSaldo(
        "listNeracaSaldo"
    );

    const empty = elNeracaSaldo(
        "emptyNeracaSaldo"
    );


    if (!list) return;


    const keyword = (
        elNeracaSaldo("filterSearch")?.value || ""
    ).trim().toLowerCase();


    // =============================================
    // FILTER PENCARIAN
    // =============================================

    const filteredData = dataNeracaSaldo.filter(item => {

        if (!keyword) return true;

        const kode = String(
            item.kode_coa || ""
        ).toLowerCase();

        const nama = String(
            item.nama_coa || ""
        ).toLowerCase();

        return (
            kode.includes(keyword) ||
            nama.includes(keyword)
        );

    });


    // =============================================
    // DATA KOSONG
    // =============================================

    if (filteredData.length === 0) {

        list.innerHTML = "";
        list.style.display = "none";

        if (empty) {

            empty.style.display = "block";

            empty.textContent = keyword
                ? "Rekening tidak ditemukan."
                : "Belum ada data Neraca Saldo pada periode ini.";

        }

        updateSummaryNeracaSaldo([]);

        updateJumlahRekeningNeracaSaldo(0);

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

            <table class="neraca-saldo-table">

                <thead>

                    <tr>

                        <th rowspan="2">No</th>

                        <th rowspan="2">Kode Rekening</th>

                        <th rowspan="2">Nama Rekening</th>

                        <th colspan="2">Saldo Awal</th>

                        <th colspan="2">Mutasi</th>

                        <th colspan="2">Saldo Akhir</th>

                    </tr>

                    <tr>

                        <th>Debit</th>
                        <th>Kredit</th>

                        <th>Debit</th>
                        <th>Kredit</th>

                        <th>Debit</th>
                        <th>Kredit</th>

                    </tr>

                </thead>

                <tbody>

    `;


    // =============================================
    // ISI TABEL
    // =============================================

    filteredData.forEach((item, index) => {

        html += `

            <tr>

                <td class="text-center">
                    ${index + 1}
                </td>

                <td class="kode-coa">
                    ${escapeHtmlNeracaSaldo(item.kode_coa)}
                </td>

                <td class="nama-coa">
                    ${escapeHtmlNeracaSaldo(item.nama_coa)}
                </td>

                <td class="text-end">
                    ${formatRupiahNeracaSaldo(item.saldo_awal_debit)}
                </td>

                <td class="text-end">
                    ${formatRupiahNeracaSaldo(item.saldo_awal_kredit)}
                </td>

                <td class="text-end">
                    ${formatRupiahNeracaSaldo(item.mutasi_debit)}
                </td>

                <td class="text-end">
                    ${formatRupiahNeracaSaldo(item.mutasi_kredit)}
                </td>

                <td class="text-end">
                    ${formatRupiahNeracaSaldo(item.saldo_akhir_debit)}
                </td>

                <td class="text-end">
                    ${formatRupiahNeracaSaldo(item.saldo_akhir_kredit)}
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
    // SUMMARY
    // =============================================

    updateSummaryNeracaSaldo(filteredData);

    updateJumlahRekeningNeracaSaldo(
        filteredData.length
    );

}


/* =====================================================
   7. HITUNG SUMMARY
===================================================== */

function hitungSummaryNeracaSaldo(data) {

    const summary = {

        saldo_awal_debit: 0,
        saldo_awal_kredit: 0,

        mutasi_debit: 0,
        mutasi_kredit: 0,

        saldo_akhir_debit: 0,
        saldo_akhir_kredit: 0

    };


    data.forEach(item => {

        summary.saldo_awal_debit += Number(
            item.saldo_awal_debit || 0
        );

        summary.saldo_awal_kredit += Number(
            item.saldo_awal_kredit || 0
        );

        summary.mutasi_debit += Number(
            item.mutasi_debit || 0
        );

        summary.mutasi_kredit += Number(
            item.mutasi_kredit || 0
        );

        summary.saldo_akhir_debit += Number(
            item.saldo_akhir_debit || 0
        );

        summary.saldo_akhir_kredit += Number(
            item.saldo_akhir_kredit || 0
        );

    });


    return summary;

}


/* =====================================================
   8. UPDATE SUMMARY KE HTML
===================================================== */

function updateSummaryNeracaSaldo(data = dataNeracaSaldo) {

    const summary = hitungSummaryNeracaSaldo(data);


    setTextNeracaSaldo(
        "totalSaldoAwalDebit",
        formatRupiahNeracaSaldo(summary.saldo_awal_debit)
    );

    setTextNeracaSaldo(
        "totalSaldoAwalKredit",
        formatRupiahNeracaSaldo(summary.saldo_awal_kredit)
    );

    setTextNeracaSaldo(
        "totalMutasiDebit",
        formatRupiahNeracaSaldo(summary.mutasi_debit)
    );

    setTextNeracaSaldo(
        "totalMutasiKredit",
        formatRupiahNeracaSaldo(summary.mutasi_kredit)
    );

    setTextNeracaSaldo(
        "totalSaldoAkhirDebit",
        formatRupiahNeracaSaldo(summary.saldo_akhir_debit)
    );

    setTextNeracaSaldo(
        "totalSaldoAkhirKredit",
        formatRupiahNeracaSaldo(summary.saldo_akhir_kredit)
    );

}


/* =====================================================
   9. UPDATE JUMLAH REKENING
===================================================== */

function updateJumlahRekeningNeracaSaldo(total) {

    setTextNeracaSaldo(
        "infoJumlahRekening",
        Number(total || 0).toLocaleString("id-ID")
    );

    setTextNeracaSaldo(
        "footerJumlahRekening",
        Number(total || 0).toLocaleString("id-ID")
    );

}


/* =====================================================
   10. SET TEXT
===================================================== */

function setTextNeracaSaldo(id, value) {

    const element = elNeracaSaldo(id);

    if (element) {
        element.textContent = value;
    }

}


/* =====================================================
   11. TAMPILKAN PESAN
===================================================== */

function tampilkanPesanNeracaSaldo(pesan) {

    const list = elNeracaSaldo(
        "listNeracaSaldo"
    );

    const empty = elNeracaSaldo(
        "emptyNeracaSaldo"
    );


    if (list) {
        list.innerHTML = "";
        list.style.display = "none";
    }

    if (empty) {
        empty.style.display = "block";
        empty.textContent = pesan;
    }

    hideLoadingNeracaSaldo();

}


/* =====================================================
   12. RESET FILTER
===================================================== */

function resetNeracaSaldo() {

    const filterStart = elNeracaSaldo(
        "filterStart"
    );

    const filterEnd = elNeracaSaldo(
        "filterEnd"
    );

    const filterSearch = elNeracaSaldo(
        "filterSearch"
    );


    if (filterStart) {
        filterStart.value =
            tanggalAwalBulanNeracaSaldo();
    }

    if (filterEnd) {
        filterEnd.value =
            tanggalHariIniNeracaSaldo();
    }

    if (filterSearch) {
        filterSearch.value = "";
    }


    // =============================================
    // RESET DATA
    // TIDAK MEMANGGIL API
    // =============================================

    dataNeracaSaldo = [];

    neracaSaldoSudahDimuat = false;

    periodeNeracaSaldo = {
        tanggal_awal: "",
        tanggal_akhir: ""
    };

    kosongkanTampilanAwalNeracaSaldo();

}


/* =====================================================
   13. CETAK NERACA SALDO
===================================================== */

function cetakNeracaSaldo() {

    if (!neracaSaldoSudahDimuat || !dataNeracaSaldo.length) {

        alert("Silakan tampilkan data Neraca Saldo terlebih dahulu.");

        return;
    }


    const keyword = (
        elNeracaSaldo("filterSearch")?.value || ""
    ).trim().toLowerCase();


    const data = dataNeracaSaldo.filter(item => {

        if (!keyword) return true;

        return (
            String(item.kode_coa || "").toLowerCase().includes(keyword) ||
            String(item.nama_coa || "").toLowerCase().includes(keyword)
        );

    });


    const summary = hitungSummaryNeracaSaldo(data);


    let rows = "";

    data.forEach((item, index) => {

        rows += `

            <tr>

                <td>${index + 1}</td>

                <td>${escapeHtmlNeracaSaldo(item.kode_coa)}</td>

                <td>${escapeHtmlNeracaSaldo(item.nama_coa)}</td>

                <td class="angka">
                    ${formatRupiahNeracaSaldo(item.saldo_awal_debit)}
                </td>

                <td class="angka">
                    ${formatRupiahNeracaSaldo(item.saldo_awal_kredit)}
                </td>

                <td class="angka">
                    ${formatRupiahNeracaSaldo(item.mutasi_debit)}
                </td>

                <td class="angka">
                    ${formatRupiahNeracaSaldo(item.mutasi_kredit)}
                </td>

                <td class="angka">
                    ${formatRupiahNeracaSaldo(item.saldo_akhir_debit)}
                </td>

                <td class="angka">
                    ${formatRupiahNeracaSaldo(item.saldo_akhir_kredit)}
                </td>

            </tr>

        `;

    });


    const tanggalAwal = formatTanggalNeracaSaldo(
        periodeNeracaSaldo.tanggal_awal
    );

    const tanggalAkhir = formatTanggalNeracaSaldo(
        periodeNeracaSaldo.tanggal_akhir
    );


    const printWindow = window.open("", "_blank");


    if (!printWindow) {

        alert("Popup diblokir browser. Izinkan popup untuk mencetak laporan.");

        return;
    }


    printWindow.document.write(`

        <!DOCTYPE html>

        <html lang="id">

        <head>

            <meta charset="UTF-8">

            <title>Laporan Neraca Saldo</title>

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
                    padding: 6px 5px;
                }

                th {
                    background: #eeeeee;
                    text-align: center;
                }

                td.angka {
                    text-align: right;
                    white-space: nowrap;
                }

                tfoot td {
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

            <h2>LAPORAN NERACA SALDO</h2>

            <div class="periode">
                Periode ${tanggalAwal} s/d ${tanggalAkhir}
            </div>

            <table>

                <thead>

                    <tr>

                        <th rowspan="2">No</th>
                        <th rowspan="2">Kode Rekening</th>
                        <th rowspan="2">Nama Rekening</th>

                        <th colspan="2">Saldo Awal</th>
                        <th colspan="2">Mutasi</th>
                        <th colspan="2">Saldo Akhir</th>

                    </tr>

                    <tr>

                        <th>Debit</th>
                        <th>Kredit</th>

                        <th>Debit</th>
                        <th>Kredit</th>

                        <th>Debit</th>
                        <th>Kredit</th>

                    </tr>

                </thead>

                <tbody>
                    ${rows}
                </tbody>

                <tfoot>

                    <tr>

                        <td colspan="3">TOTAL</td>

                        <td class="angka">
                            ${formatRupiahNeracaSaldo(summary.saldo_awal_debit)}
                        </td>

                        <td class="angka">
                            ${formatRupiahNeracaSaldo(summary.saldo_awal_kredit)}
                        </td>

                        <td class="angka">
                            ${formatRupiahNeracaSaldo(summary.mutasi_debit)}
                        </td>

                        <td class="angka">
                            ${formatRupiahNeracaSaldo(summary.mutasi_kredit)}
                        </td>

                        <td class="angka">
                            ${formatRupiahNeracaSaldo(summary.saldo_akhir_debit)}
                        </td>

                        <td class="angka">
                            ${formatRupiahNeracaSaldo(summary.saldo_akhir_kredit)}
                        </td>

                    </tr>

                </tfoot>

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
   14. EXPORT CSV
===================================================== */

function exportNeracaSaldo() {

    if (!neracaSaldoSudahDimuat || !dataNeracaSaldo.length) {

        alert("Silakan tampilkan data Neraca Saldo terlebih dahulu.");

        return;
    }


    const keyword = (
        elNeracaSaldo("filterSearch")?.value || ""
    ).trim().toLowerCase();


    const data = dataNeracaSaldo.filter(item => {

        if (!keyword) return true;

        return (
            String(item.kode_coa || "").toLowerCase().includes(keyword) ||
            String(item.nama_coa || "").toLowerCase().includes(keyword)
        );

    });


    const summary = hitungSummaryNeracaSaldo(data);


    const rows = [];


    rows.push([
        "LAPORAN NERACA SALDO"
    ]);

    rows.push([
        "Periode",
        periodeNeracaSaldo.tanggal_awal,
        "s/d",
        periodeNeracaSaldo.tanggal_akhir
    ]);

    rows.push([]);


    rows.push([

        "No",
        "Kode Rekening",
        "Nama Rekening",

        "Saldo Awal Debit",
        "Saldo Awal Kredit",

        "Mutasi Debit",
        "Mutasi Kredit",

        "Saldo Akhir Debit",
        "Saldo Akhir Kredit"

    ]);


    data.forEach((item, index) => {

        rows.push([

            index + 1,

            item.kode_coa || "",

            item.nama_coa || "",

            Number(item.saldo_awal_debit || 0),

            Number(item.saldo_awal_kredit || 0),

            Number(item.mutasi_debit || 0),

            Number(item.mutasi_kredit || 0),

            Number(item.saldo_akhir_debit || 0),

            Number(item.saldo_akhir_kredit || 0)

        ]);

    });


    rows.push([

        "",
        "",
        "TOTAL",

        summary.saldo_awal_debit,
        summary.saldo_awal_kredit,

        summary.mutasi_debit,
        summary.mutasi_kredit,

        summary.saldo_akhir_debit,
        summary.saldo_akhir_kredit

    ]);


    const csv = rows.map(row => {

        return row.map(value => {

            const text = String(value ?? "");

            return `"${text.replace(/"/g, '""')}"`;

        }).join(";");

    }).join("\r\n");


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
        `Neraca_Saldo_${periodeNeracaSaldo.tanggal_awal}_${periodeNeracaSaldo.tanggal_akhir}.csv`;


    document.body.appendChild(link);

    link.click();

    document.body.removeChild(link);


    URL.revokeObjectURL(url);

}


/* =====================================================
   15. ESCAPE HTML
===================================================== */

function escapeHtmlNeracaSaldo(value) {

    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");

}
