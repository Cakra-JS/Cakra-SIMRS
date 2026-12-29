/* =========================================================
   DSMARTHEALTH - LAPORAN ASET
   API: /api/inventaris/laporan_aset
========================================================= */

const API_LAPORAN_ASET = "/api/inventaris/laporan_aset";
const ASET_PER_PAGE = 50;

let laporanAsetData = [];
let laporanAsetRuangan = [];
let laporanAsetPagination = {
    page: 1,
    per_page: ASET_PER_PAGE,
    total: 0,
    total_pages: 0
};

/* =========================================================
   HELPER
========================================================= */

function laporanAsetEl(id) {
    return document.getElementById(id);
}

function laporanAsetEscape(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function laporanAsetNumber(value) {
    const number = Number(value ?? 0);
    return Number.isFinite(number) ? number : 0;
}

function laporanAsetFormatAngka(value) {
    return laporanAsetNumber(value).toLocaleString("id-ID", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2
    });
}

function laporanAsetFormatRupiah(value) {
    return `Rp ${laporanAsetFormatAngka(value)}`;
}

function laporanAsetFormatTanggal(value) {
    if (!value) return "-";

    const tanggal = String(value).substring(0, 10);
    const bagian = tanggal.split("-");

    if (bagian.length !== 3) return tanggal;

    return `${bagian[2]}/${bagian[1]}/${bagian[0]}`;
}


async function laporanAsetRequest(url) {
    const response = await fetch(url, {
        method: "GET",
        credentials: "same-origin",
        headers: {
            "Accept": "application/json"
        }
    });

    const responseText = await response.text();

    let result;

    try {
        result = JSON.parse(responseText);
    } catch (error) {
        console.error("RESPONS API BUKAN JSON:", {
            url: url,
            status: response.status,
            statusText: response.statusText,
            response: responseText.substring(0, 1000)
        });

        throw new Error(
            `API tidak mengirim JSON. HTTP ${response.status}. ` +
            `URL: ${url}. Periksa Console (F12) untuk melihat respons server.`
        );
    }

    
    if (!response.ok || result.status !== "success") {
        console.error("ERROR API LAPORAN ASET:", result);

        const pesan = [
            result.message || "Gagal mengambil laporan aset.",
            result.detail || ""
        ].filter(Boolean).join("\n");

        throw new Error(pesan);
    }


    return result;
}

function laporanAsetTanggalHariIni() {
    const now = new Date();

    const tahun = now.getFullYear();
    const bulan = String(now.getMonth() + 1).padStart(2, "0");
    const tanggal = String(now.getDate()).padStart(2, "0");

    return `${tahun}-${bulan}-${tanggal}`;
}


/* =========================================================
   NOTIFIKASI
========================================================= */

function laporanAsetNotifikasi(message, type = "error") {
    if (typeof Swal !== "undefined") {
        Swal.fire({
            icon: type,
            title: type === "success" ? "Berhasil" : "Informasi",
            text: message,
            confirmButtonText: "OK"
        });
        return;
    }

    alert(message);
}

/* =========================================================
   LOADING
========================================================= */

function laporanAsetLoading(status) {
    const tombolCari = laporanAsetEl("invLaporanAset_btnCari");
    const tombolRefresh = laporanAsetEl("invLaporanAset_btnRefresh");

    if (tombolCari) {
        tombolCari.disabled = status;
        tombolCari.innerHTML = status
            ? '<i class="fas fa-spinner fa-spin"></i> Memuat...'
            : '🔍 Tampilkan';
    }

    if (tombolRefresh) {
        tombolRefresh.disabled = status;
    }
}

/* =========================================================
   LOAD RUANGAN
========================================================= */

async function loadRuanganLaporanAset() {
    const select = laporanAsetEl("invLaporanAset_filterRuangan");

    if (!select) return;

    select.innerHTML = '<option value="">Memuat ruangan...</option>';

    try {
        const result = await laporanAsetRequest(
            `${API_LAPORAN_ASET}/ruangan/list`
        );

        laporanAsetRuangan = result.data || [];
        select.innerHTML = '<option value="">Semua Ruangan</option>';

        laporanAsetRuangan.forEach(item => {
            const option = document.createElement("option");
            option.value = item.ruangan_id;
            option.textContent = item.ruangan_nama;
            select.appendChild(option);
        });
    } catch (error) {
        select.innerHTML = '<option value="">Gagal memuat ruangan</option>';
        laporanAsetNotifikasi(error.message);
    }
}

/* =========================================================
   PARAMETER FILTER
========================================================= */

function laporanAsetAmbilFilter() {
    return {
        q: laporanAsetEl("invLaporanAset_filterPencarian").value.trim(),
        ruangan_id: laporanAsetEl("invLaporanAset_filterRuangan").value,
        tanggal_awal: laporanAsetEl("invLaporanAset_tanggalAwal").value,
        tanggal_akhir: laporanAsetEl("invLaporanAset_tanggalAkhir").value,

        // Tanggal batas perhitungan penyusutan
        tanggal_cutoff: laporanAsetEl("invLaporanAset_tanggalCutoff").value,

        dapat_disusutkan: laporanAsetEl("invLaporanAset_filterPenyusutan").value
    };
}
function laporanAsetValidasiFilter(filter) {
    if (
        filter.tanggal_awal &&
        filter.tanggal_akhir &&
        filter.tanggal_awal > filter.tanggal_akhir
    ) {
        laporanAsetNotifikasi(
            "Tanggal perolehan awal tidak boleh melebihi tanggal akhir."
        );
        return false;
    }

    return true;
}

function laporanAsetBuatUrl(page = 1) {
    const filter = laporanAsetAmbilFilter();
    const params = new URLSearchParams();

    Object.entries(filter).forEach(([key, value]) => {
        if (value !== "") params.set(key, value);
    });

    params.set("page", page);
    params.set("per_page", ASET_PER_PAGE);

    return `${API_LAPORAN_ASET}/list?${params.toString()}`;
}

/* =========================================================
   LOAD DATA ASET
========================================================= */

async function loadLaporanAset(page = 1) {
    const filter = laporanAsetAmbilFilter();

    if (!laporanAsetValidasiFilter(filter)) return;

    laporanAsetLoading(true);
    laporanAsetTampilkanLoading();

    try {
        const result = await laporanAsetRequest(
            laporanAsetBuatUrl(page)
        );

        laporanAsetData = result.data || [];
        laporanAsetPagination = result.pagination || {
            page: 1,
            per_page: ASET_PER_PAGE,
            total: laporanAsetData.length,
            total_pages: 1
        };

        renderLaporanAset();
    } catch (error) {
        laporanAsetData = [];
        laporanAsetPagination = {
            page: 1,
            per_page: ASET_PER_PAGE,
            total: 0,
            total_pages: 0
        };

        renderLaporanAset();
        laporanAsetNotifikasi(error.message);
    } finally {
        laporanAsetLoading(false);
    }
}

function laporanAsetTampilkanLoading() {
    const tbody = laporanAsetEl("invLaporanAset_tabelBody");

    tbody.innerHTML = `
        <tr class="loading-row">
            <td colspan="11" class="text-center">
                <i class="fas fa-spinner fa-spin"></i> Memuat data aset...
            </td>
        </tr>
    `;
}

/* =========================================================
   FORMAT INFORMASI PENYUSUTAN
========================================================= */

function laporanAsetTampilkanUmur(item) {
    if (item.umur_ekonomis) {
        return laporanAsetEscape(item.umur_ekonomis);
    }

    if (item.umur_ekonomis_bulan) {
        const bulan = Number(item.umur_ekonomis_bulan);

        if (bulan % 12 === 0) {
            return `${bulan / 12} Tahun`;
        }

        return `${bulan} Bulan`;
    }

    return "-";
}


function laporanAsetTampilkanResidu(item) {
    if (
        item.nilai_residu === null ||
        item.nilai_residu === undefined ||
        item.nilai_residu === ""
    ) {
        return "-";
    }

    return laporanAsetFormatRupiah(item.nilai_residu);
}


function laporanAsetTampilkanNilai(item, field) {
    const value = item[field];

    if (value === null || value === undefined || value === "") {
        return "-";
    }

    return laporanAsetFormatRupiah(value);
}

/* =========================================================
   RENDER BARIS
========================================================= */

function laporanAsetRenderBaris(item, index) {
    const nomorAset =
        item.nomor_aset ||
        item.kode_aset ||
        item.inv_aset_id ||
        "-";

    const lokasi = item.ruangan_nama || "Belum ditempatkan";
    const namaBarang = item.nama_barang || "-";
    const kodeBarang = item.kode_barang || "-";
    const dapatDisusutkan = item.dapat_disusutkan === true;

    const statusPenyusutan = dapatDisusutkan
        ? '<span class="badge badge-success">Disusutkan</span>'
        : '<span class="badge badge-secondary">Tidak disusutkan</span>';

    return `
        <tr>
            <td class="text-center">${index}</td>
            <td>
                <strong>${laporanAsetEscape(nomorAset)}</strong>
            </td>
            <td>${laporanAsetEscape(kodeBarang)}</td>
            <td>
                <strong>${laporanAsetEscape(namaBarang)}</strong>
                <small class="d-block text-muted">${statusPenyusutan}</small>
            </td>
            <td>${laporanAsetEscape(lokasi)}</td>
            <td class="text-center">
                ${laporanAsetFormatTanggal(item.tanggal_perolehan)}
            </td>
            <td class="text-right">
                ${laporanAsetFormatRupiah(item.harga_perolehan)}
            </td>
            <td class="text-center">
                <strong>${laporanAsetTampilkanUmur(item)}</strong>
                <small class="d-block text-muted">
                    ${laporanAsetEscape(item.nama_metode || "-")}
                </small>
            </td>
            <td class="text-right">
                ${laporanAsetTampilkanResidu(item)}
            </td>
            <td class="text-right">
                ${laporanAsetTampilkanNilai(item, "akumulasi_penyusutan")}
            </td>
            <td class="text-right font-weight-bold">
                ${laporanAsetTampilkanNilai(item, "nilai_buku")}
            </td>
        </tr>
    `;
}

/* =========================================================
   RENDER TABEL
========================================================= */

function renderLaporanAset() {
    const tbody = laporanAsetEl("invLaporanAset_tabelBody");
    const empty = laporanAsetEl("invLaporanAset_kondisiKosong");
    const footer = laporanAsetEl("invLaporanAset_tabelFooter");

    if (!laporanAsetData.length) {
        tbody.innerHTML = "";
        tbody.style.display = "none";
        footer.style.display = "none";
        empty.style.display = "block";
    } else {
        const nomorAwal =
            ((laporanAsetPagination.page - 1) *
                laporanAsetPagination.per_page) + 1;

        tbody.innerHTML = laporanAsetData.map((item, index) =>
            laporanAsetRenderBaris(item, nomorAwal + index)
        ).join("");

        tbody.style.display = "";
        footer.style.display = "";
        empty.style.display = "none";
    }

    laporanAsetUpdateRingkasan();
    laporanAsetUpdateFooter();
    laporanAsetUpdatePagination();
}

/* =========================================================
   RINGKASAN
========================================================= */

function laporanAsetUpdateRingkasan() {
    const totalAset = laporanAsetPagination.total || 0;

    const totalDisusutkan = laporanAsetData.filter(item =>
        item.dapat_disusutkan === true
    ).length;

    const totalPerolehan = laporanAsetData.reduce((total, item) =>
        total + laporanAsetNumber(item.harga_perolehan), 0
    );

    laporanAsetEl("invLaporanAset_totalAset").textContent =
        laporanAsetFormatAngka(totalAset);

    laporanAsetEl("invLaporanAset_totalDisusutkan").textContent =
        laporanAsetFormatAngka(totalDisusutkan);

    laporanAsetEl("invLaporanAset_totalNilaiPerolehan").textContent =
        laporanAsetFormatRupiah(totalPerolehan);

    laporanAsetEl("invLaporanAset_labelJumlahData").textContent =
        `${laporanAsetFormatAngka(totalAset)} data`;
}

/* =========================================================
   FOOTER TOTAL
========================================================= */

function laporanAsetUpdateFooter() {
    const totalPerolehan = laporanAsetData.reduce((total, item) =>
        total + laporanAsetNumber(item.harga_perolehan), 0
    );

    const totalResidu = laporanAsetData.reduce((total, item) =>
        total + laporanAsetNumber(item.nilai_residu), 0
    );

    const totalPenyusutan = laporanAsetData.reduce((total, item) =>
        total + laporanAsetNumber(item.akumulasi_penyusutan), 0
    );

    const totalNilaiBuku = laporanAsetData.reduce((total, item) =>
        total + laporanAsetNumber(item.nilai_buku), 0
    );

    laporanAsetEl("invLaporanAset_totalFooterPerolehan").textContent =
        laporanAsetFormatRupiah(totalPerolehan);

    laporanAsetEl("invLaporanAset_totalFooterResidu").textContent =
        laporanAsetFormatRupiah(totalResidu);

    laporanAsetEl("invLaporanAset_totalFooterPenyusutan").textContent =
        laporanAsetFormatRupiah(totalPenyusutan);

    laporanAsetEl("invLaporanAset_totalFooterNilaiBuku").textContent =
        laporanAsetFormatRupiah(totalNilaiBuku);
}

/* =========================================================
   PAGINATION
========================================================= */

function laporanAsetUpdatePagination() {
    const page = laporanAsetPagination.page || 1;
    const totalPages = laporanAsetPagination.total_pages || 0;
    const total = laporanAsetPagination.total || 0;
    const perPage = laporanAsetPagination.per_page || ASET_PER_PAGE;

    const mulai = total ? ((page - 1) * perPage) + 1 : 0;
    const akhir = Math.min(page * perPage, total);

    laporanAsetEl("invLaporanAset_infoPagination").textContent =
        `Menampilkan ${laporanAsetFormatAngka(mulai)}-${laporanAsetFormatAngka(akhir)} dari ${laporanAsetFormatAngka(total)} data`;

    laporanAsetEl("invLaporanAset_labelHalaman").textContent =
        `Halaman ${page} dari ${totalPages || 1}`;

    laporanAsetEl("invLaporanAset_btnPrev").disabled =
        page <= 1 || totalPages === 0;

    laporanAsetEl("invLaporanAset_btnNext").disabled =
        page >= totalPages || totalPages === 0;
}

/* =========================================================
   RESET FILTER
========================================================= */
function resetFilterLaporanAset() {

    const tanggalAwal = laporanAsetEl(
        "invLaporanAset_tanggalAwal"
    );

    const tanggalAkhir = laporanAsetEl(
        "invLaporanAset_tanggalAkhir"
    );

    const tanggalCutoff = laporanAsetEl(
        "invLaporanAset_tanggalCutoff"
    );

    // Kosongkan tanggal perolehan
    tanggalAwal._flatpickr.clear();
    tanggalAkhir._flatpickr.clear();

    // Cutoff kembali ke hari ini
    tanggalCutoff._flatpickr.setDate(
        laporanAsetTanggalHariIni(),
        false
    );

    laporanAsetEl("invLaporanAset_filterRuangan").value = "";
    laporanAsetEl("invLaporanAset_filterPenyusutan").value = "";
    laporanAsetEl("invLaporanAset_filterPencarian").value = "";

    loadLaporanAset(1);
}

/* =========================================================
   CETAK LAPORAN
========================================================= */

function cetakLaporanAset() {
    if (!laporanAsetData.length) {
        laporanAsetNotifikasi("Tidak ada data aset untuk dicetak.");
        return;
    }

    const tabel = document.querySelector(".laporan-aset-table");

    if (!tabel) {
        laporanAsetNotifikasi("Tabel laporan aset tidak ditemukan.");
        return;
    }

    const filter = laporanAsetAmbilFilter();
    const selectRuangan = laporanAsetEl("invLaporanAset_filterRuangan");

    const namaRuangan =
        selectRuangan.options[selectRuangan.selectedIndex]?.text ||
        "Semua Ruangan";

    const printWindow = window.open("", "_blank");

    if (!printWindow) {
        laporanAsetNotifikasi(
            "Pop-up diblokir browser. Izinkan pop-up untuk mencetak."
        );
        return;
    }

    printWindow.document.write(`
        <!DOCTYPE html>
        <html lang="id">
        <head>
            <meta charset="UTF-8">
            <title>Laporan Aset</title>
            <style>
                body {
                    font-family: Arial, sans-serif;
                    font-size: 10px;
                    color: #222;
                    padding: 20px;
                }

                h2 {
                    margin: 0 0 5px;
                    text-align: center;
                }

                .subjudul {
                    margin-bottom: 18px;
                    text-align: center;
                }

                .info {
                    margin-bottom: 14px;
                    line-height: 1.7;
                }

                table {
                    width: 100%;
                    border-collapse: collapse;
                }

                th, td {
                    padding: 6px;
                    border: 1px solid #777;
                    vertical-align: middle;
                }

                th {
                    background: #eee;
                    text-align: center;
                }

                .text-center {
                    text-align: center;
                }

                .text-right {
                    text-align: right;
                }

                .text-muted {
                    color: #555;
                }

                .badge {
                    font-weight: bold;
                }

                small {
                    font-size: 9px;
                }

                @media print {
                    body {
                        padding: 0;
                    }

                    thead {
                        display: table-header-group;
                    }

                    tr {
                        page-break-inside: avoid;
                    }
                }
            </style>
        </head>
        <body>
            <h2>LAPORAN ASET</h2>

            <div class="subjudul">
                Daftar Aset dan Informasi Nilai Perolehan
            </div>

            <div class="info">
                <strong>Ruangan:</strong>
                ${laporanAsetEscape(namaRuangan)}
                <br>

                <strong>Tanggal Perolehan:</strong>
                ${filter.tanggal_awal
                    ? laporanAsetFormatTanggal(filter.tanggal_awal)
                    : "Semua"}
                s.d.
                ${filter.tanggal_akhir
                    ? laporanAsetFormatTanggal(filter.tanggal_akhir)
                    : "Semua"}
                <br>

                <strong>Pencarian:</strong>
                ${laporanAsetEscape(filter.q || "-")}
                <br>

                <strong>Status Penyusutan:</strong>
                ${filter.dapat_disusutkan === "true"
                    ? "Dapat Disusutkan"
                    : filter.dapat_disusutkan === "false"
                        ? "Tidak Disusutkan"
                        : "Semua"}
            </div>

            ${tabel.outerHTML}

            <script>
                window.onload = function() {
                    window.print();
                };
            <\/script>
        </body>
        </html>
    `);

    printWindow.document.close();
}

/* =========================================================
   EVENT LISTENER
========================================================= */

function initEventLaporanAset() {
    laporanAsetEl("invLaporanAset_btnCari")
        .addEventListener("click", () => loadLaporanAset(1));

    laporanAsetEl("invLaporanAset_btnRefresh")
        .addEventListener("click", () => {
            loadLaporanAset(laporanAsetPagination.page || 1);
        });

    laporanAsetEl("invLaporanAset_btnReset")
        .addEventListener("click", resetFilterLaporanAset);

    laporanAsetEl("invLaporanAset_btnCetak")
        .addEventListener("click", cetakLaporanAset);

    laporanAsetEl("invLaporanAset_btnPrev")
        .addEventListener("click", () => {
            if (laporanAsetPagination.page > 1) {
                loadLaporanAset(laporanAsetPagination.page - 1);
            }
        });

    laporanAsetEl("invLaporanAset_btnNext")
        .addEventListener("click", () => {
            if (
                laporanAsetPagination.page <
                laporanAsetPagination.total_pages
            ) {
                loadLaporanAset(laporanAsetPagination.page + 1);
            }
        });

    laporanAsetEl("invLaporanAset_filterPencarian")
        .addEventListener("keydown", event => {
            if (event.key === "Enter") {
                event.preventDefault();
                loadLaporanAset(1);
            }
        });
}

/* =========================================================
   INIT
========================================================= */

/* =========================================================
   INIT DATEPICKER
========================================================= */

function initTanggalLaporanAset() {

    if (typeof flatpickr === "undefined") {
        console.error("Flatpickr belum dimuat!");
        return;
    }

    const konfigurasi = {
        locale: "id",
        altInput: true,
        altFormat: "d/m/Y",
        dateFormat: "Y-m-d",
        allowInput: true
    };

    const daftarTanggal = [
        "invLaporanAset_tanggalAwal",
        "invLaporanAset_tanggalAkhir",
        "invLaporanAset_tanggalCutoff"
    ];

    daftarTanggal.forEach(id => {

        const input = laporanAsetEl(id);

        if (!input) {
            console.error("Input tanggal tidak ditemukan:", id);
            return;
        }

        if (!input._flatpickr) {
            flatpickr(input, konfigurasi);
        }
    });
}


/* =========================================================
   INIT HALAMAN
========================================================= */

document.addEventListener("DOMContentLoaded", async function() {

    // 1. Aktifkan Flatpickr
    initTanggalLaporanAset();

    // 2. Default tanggal cutoff = hari ini
    const inputCutoff = laporanAsetEl(
        "invLaporanAset_tanggalCutoff"
    );

    if (inputCutoff && inputCutoff._flatpickr) {
        inputCutoff._flatpickr.setDate(
            laporanAsetTanggalHariIni(),
            false
        );
    }

    // 3. Event listener
    initEventLaporanAset();

    // 4. Muat data
    await loadRuanganLaporanAset();
    await loadLaporanAset(1);
});

function initTanggalLaporanAset() {
    const konfigurasi = {
        locale: "id",
        altInput: true,
        altFormat: "d/m/Y",
        dateFormat: "Y-m-d",
        allowInput: true
    };

    [
        "invLaporanAset_tanggalAwal",
        "invLaporanAset_tanggalAkhir",
        "invLaporanAset_tanggalCutoff"
    ].forEach(id => {
        const input = laporanAsetEl(id);

        if (input && !input._flatpickr) {
            flatpickr(input, konfigurasi);
        }
    });
}