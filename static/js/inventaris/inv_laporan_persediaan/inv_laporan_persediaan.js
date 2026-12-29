
/* =====================================================
   LAPORAN PERSEDIAAN BARANG - INVENTARIS
   DSMartHealth
   LAPORAN PERIODE
===================================================== */

const API_LAPORAN_PERSEDIAAN = "/api/inventaris/laporan/persediaan";

let loadingLaporanPersediaan = false;
let dataLaporanPersediaan = [];

let masterFilterPersediaan = {
    ruangan: [],
    jenis: [],
    kategori: [],
    tipe: []
};


/* =====================================================
   INITIALIZATION
===================================================== */

document.addEventListener("DOMContentLoaded", async function() {

    initEventLaporanPersediaan();
    initTanggalPersediaan();

    await loadMasterFilterPersediaan();
    await loadLaporanPersediaan();

});


/* =====================================================
   HELPER
===================================================== */

function formatAngkaPersediaan(value) {

    return Number(value || 0).toLocaleString("id-ID", {
        maximumFractionDigits: 4
    });

}


function formatRupiahPersediaan(value) {

    return "Rp " + Number(value || 0).toLocaleString("id-ID", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });

}


function escapePersediaanHTML(value) {

    return String(value ?? "").replace(/[&<>"']/g, function(char) {

        return {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        }[char];

    });

}


function getElementPersediaan(id) {

    return document.getElementById(id);

}


async function fetchPersediaan(url) {

    const response = await fetch(url, {
        method: "GET",
        headers: {
            "Accept": "application/json"
        }
    });

    const result = await response.json();

    if (!response.ok || result.status !== "success") {
        throw new Error(result.message || "Permintaan data gagal.");
    }

    return result;

}


/* =====================================================
   TANGGAL PERIODE

   ID SESUAI HTML:
   invLaporanPersediaan_tanggalMulai
   invLaporanPersediaan_tanggalAkhir
===================================================== */

function initTanggalPersediaan() {

    const tanggalMulai = getElementPersediaan(
        "invLaporanPersediaan_tanggalMulai"
    );

    const tanggalAkhir = getElementPersediaan(
        "invLaporanPersediaan_tanggalAkhir"
    );

    const today = new Date();

    const tanggalHariIni = [
        today.getFullYear(),
        String(today.getMonth() + 1).padStart(2, "0"),
        String(today.getDate()).padStart(2, "0")
    ].join("-");

    const tanggalAwalBulan = [
        today.getFullYear(),
        String(today.getMonth() + 1).padStart(2, "0"),
        "01"
    ].join("-");

    if (tanggalMulai && !tanggalMulai.value) {
        tanggalMulai.value = tanggalAwalBulan;
    }

    if (tanggalAkhir && !tanggalAkhir.value) {
        tanggalAkhir.value = tanggalHariIni;
    }

}


function getTanggalPersediaan() {

    const tanggalMulai = getElementPersediaan(
        "invLaporanPersediaan_tanggalMulai"
    )?.value || "";

    const tanggalAkhir = getElementPersediaan(
        "invLaporanPersediaan_tanggalAkhir"
    )?.value || "";

    return {
        tanggalMulai,
        tanggalAkhir
    };

}


function validasiTanggalPersediaan() {

    const {
        tanggalMulai,
        tanggalAkhir
    } = getTanggalPersediaan();

    if (!tanggalMulai || !tanggalAkhir) {

        tampilkanErrorPersediaan(
            "Tanggal mulai dan tanggal akhir wajib diisi."
        );

        return false;

    }

    if (tanggalMulai > tanggalAkhir) {

        tampilkanErrorPersediaan(
            "Tanggal mulai tidak boleh lebih besar dari tanggal akhir."
        );

        return false;

    }

    return true;

}


function formatTanggalPersediaan(value) {

    if (!value) return "-";

    const parts = String(value).split("-");

    if (parts.length !== 3) return value;

    return `${parts[2]}-${parts[1]}-${parts[0]}`;

}


/* =====================================================
   EVENT
===================================================== */

function initEventLaporanPersediaan() {

    getElementPersediaan("invLaporanPersediaan_btnCari")
        ?.addEventListener("click", loadDataFilterPersediaan);

    getElementPersediaan("invLaporanPersediaan_btnReset")
        ?.addEventListener("click", resetFilterPersediaan);

    getElementPersediaan("invLaporanPersediaan_btnRefresh")
        ?.addEventListener("click", refreshLaporanPersediaan);

    getElementPersediaan("invLaporanPersediaan_btnCetak")
        ?.addEventListener("click", cetakLaporanPersediaan);

    getElementPersediaan("invLaporanPersediaan_filterPencarian")
        ?.addEventListener("keydown", function(event) {

            if (event.key === "Enter") {
                event.preventDefault();
                loadDataFilterPersediaan();
            }

        });

    getElementPersediaan("invLaporanPersediaan_filterJenis")
        ?.addEventListener("change", function() {

            renderKategoriPersediaan(this.value);

            const kategori = getElementPersediaan(
                "invLaporanPersediaan_filterKategori"
            );

            if (kategori) {
                kategori.value = "";
            }

        });

}


/* =====================================================
   LOAD MASTER FILTER
   ENDPOINT: /filter
===================================================== */

async function loadMasterFilterPersediaan() {

    try {

        const result = await fetchPersediaan(
            `${API_LAPORAN_PERSEDIAAN}/filter`
        );

        masterFilterPersediaan = result.data || {
            ruangan: [],
            jenis: [],
            kategori: [],
            tipe: []
        };

        renderOptionPersediaan(
            "invLaporanPersediaan_filterRuangan",
            masterFilterPersediaan.ruangan,
            "ruangan_id",
            "ruangan_nama",
            "Semua Ruangan"
        );

        renderOptionPersediaan(
            "invLaporanPersediaan_filterJenis",
            masterFilterPersediaan.jenis,
            "inv_barang_jenis_id",
            "nama_jenis",
            "Semua Jenis"
        );

        renderKategoriPersediaan("");

        renderOptionPersediaan(
            "invLaporanPersediaan_filterTipe",
            masterFilterPersediaan.tipe,
            "inv_barang_tipe_id",
            "nama_tipe",
            "Semua Tipe"
        );

    } catch (error) {

        console.error("ERROR LOAD MASTER FILTER:", error);
        tampilkanErrorPersediaan(error.message);

    }

}


/* =====================================================
   RENDER OPTION SELECT
===================================================== */

function renderOptionPersediaan(
    elementId,
    data,
    valueField,
    labelField,
    defaultLabel
) {

    const select = getElementPersediaan(elementId);

    if (!select) return;

    let html = `
        <option value="">
            ${escapePersediaanHTML(defaultLabel)}
        </option>
    `;

    (data || []).forEach(function(item) {

        const value = item[valueField];
        const label = item[labelField];

        if (value === null || value === undefined || !label) {
            return;
        }

        html += `
            <option value="${escapePersediaanHTML(value)}">
                ${escapePersediaanHTML(label)}
            </option>
        `;

    });

    select.innerHTML = html;

}


/* =====================================================
   RENDER KATEGORI BERDASARKAN JENIS
===================================================== */

function renderKategoriPersediaan(jenisId = "") {

    const kategori = masterFilterPersediaan.kategori || [];

    const dataKategori = jenisId
        ? kategori.filter(item =>
            String(item.inv_barang_jenis_id) === String(jenisId)
        )
        : kategori;

    renderOptionPersediaan(
        "invLaporanPersediaan_filterKategori",
        dataKategori,
        "inv_barang_kategori_id",
        "nama_kategori",
        "Semua Kategori"
    );

}


/* =====================================================
   PARAMETER FILTER
===================================================== */

function buildParamsPersediaan() {

    const params = new URLSearchParams();

    const {
        tanggalMulai,
        tanggalAkhir
    } = getTanggalPersediaan();

    params.append("tanggal_mulai", tanggalMulai);
    params.append("tanggal_akhir", tanggalAkhir);

    const ruanganId = getElementPersediaan(
        "invLaporanPersediaan_filterRuangan"
    )?.value || "";

    const jenisId = getElementPersediaan(
        "invLaporanPersediaan_filterJenis"
    )?.value || "";

    const kategoriId = getElementPersediaan(
        "invLaporanPersediaan_filterKategori"
    )?.value || "";

    const tipeId = getElementPersediaan(
        "invLaporanPersediaan_filterTipe"
    )?.value || "";

    const pencarian = getElementPersediaan(
        "invLaporanPersediaan_filterPencarian"
    )?.value.trim() || "";

    if (ruanganId) {
        params.append("ruangan_id", ruanganId);
    }

    if (jenisId) {
        params.append("jenis_id", jenisId);
    }

    if (kategoriId) {
        params.append("kategori_id", kategoriId);
    }

    if (tipeId) {
        params.append("tipe_id", tipeId);
    }

    if (pencarian) {
        params.append("q", pencarian);
    }

    return params;

}


/* =====================================================
   LOAD LAPORAN AWAL
===================================================== */

async function loadLaporanPersediaan() {

    if (loadingLaporanPersediaan) return;

    if (!validasiTanggalPersediaan()) return;

    loadingLaporanPersediaan = true;

    tampilkanLoadingPersediaan();

    try {

        const params = buildParamsPersediaan();

        const result = await fetchPersediaan(
            `${API_LAPORAN_PERSEDIAAN}/list?${params.toString()}`
        );

        renderLaporanPersediaan(result);

    } catch (error) {

        console.error("ERROR LOAD LAPORAN PERSEDIAAN:", error);
        tampilkanErrorPersediaan(error.message);

    } finally {

        loadingLaporanPersediaan = false;

    }

}


/* =====================================================
   LOAD LAPORAN BERDASARKAN FILTER
===================================================== */

async function loadDataFilterPersediaan() {

    if (loadingLaporanPersediaan) return;

    if (!validasiTanggalPersediaan()) return;

    loadingLaporanPersediaan = true;

    tampilkanLoadingPersediaan();

    try {

        const params = buildParamsPersediaan();

        const result = await fetchPersediaan(
            `${API_LAPORAN_PERSEDIAAN}/list?${params.toString()}`
        );

        renderLaporanPersediaan(result);

    } catch (error) {

        console.error("ERROR FILTER LAPORAN PERSEDIAAN:", error);
        tampilkanErrorPersediaan(error.message);

    } finally {

        loadingLaporanPersediaan = false;

    }

}


/* =====================================================
   RESET FILTER
===================================================== */

async function resetFilterPersediaan() {

    const filterIds = [
        "invLaporanPersediaan_filterRuangan",
        "invLaporanPersediaan_filterJenis",
        "invLaporanPersediaan_filterKategori",
        "invLaporanPersediaan_filterTipe",
        "invLaporanPersediaan_filterPencarian"
    ];

    filterIds.forEach(function(id) {

        const element = getElementPersediaan(id);

        if (element) {
            element.value = "";
        }

    });

    const tanggalMulai = getElementPersediaan(
        "invLaporanPersediaan_tanggalMulai"
    );

    const tanggalAkhir = getElementPersediaan(
        "invLaporanPersediaan_tanggalAkhir"
    );

    if (tanggalMulai) tanggalMulai.value = "";
    if (tanggalAkhir) tanggalAkhir.value = "";

    initTanggalPersediaan();

    renderKategoriPersediaan("");

    await loadLaporanPersediaan();

}


/* =====================================================
   REFRESH LAPORAN
===================================================== */

async function refreshLaporanPersediaan() {

    if (loadingLaporanPersediaan) return;

    const btn = getElementPersediaan(
        "invLaporanPersediaan_btnRefresh"
    );

    if (btn) btn.disabled = true;

    try {

        await loadMasterFilterPersediaan();
        await loadLaporanPersediaan();

    } finally {

        if (btn) btn.disabled = false;

    }

}


/* =====================================================
   RENDER LAPORAN
===================================================== */

function renderLaporanPersediaan(result) {

    const data = result.data || [];
    const summary = result.summary || {};

    dataLaporanPersediaan = data;

    renderRingkasanPersediaan(summary, data);
    renderTabelPersediaan(data);
    renderFooterPersediaan(data);

    const labelJumlah = getElementPersediaan(
        "invLaporanPersediaan_labelJumlahData"
    );

    if (labelJumlah) {

        labelJumlah.textContent =
            `${formatAngkaPersediaan(result.total ?? data.length)} data`;

    }

    const kondisiKosong = getElementPersediaan(
        "invLaporanPersediaan_kondisiKosong"
    );

    if (kondisiKosong) {
        kondisiKosong.style.display = data.length === 0 ? "block" : "none";
    }

}


/* =====================================================
   RINGKASAN
===================================================== */

function renderRingkasanPersediaan(summary, data) {

    const totalBarang = getElementPersediaan(
        "invLaporanPersediaan_totalBarang"
    );

    const totalBatch = getElementPersediaan(
        "invLaporanPersediaan_totalBatch"
    );

    const totalNilai = getElementPersediaan(
        "invLaporanPersediaan_totalNilai"
    );

    const nilaiPersediaan = Number(
        summary.total_nilai_persediaan || 0
    );

    if (totalBarang) {

        totalBarang.textContent = formatAngkaPersediaan(
            summary.total_barang ?? data.length
        );

    }

    if (totalBatch) {

        totalBatch.textContent = formatAngkaPersediaan(
            summary.total_batch ?? 0
        );

    }

    if (totalNilai) {

        totalNilai.textContent =
            formatRupiahPersediaan(nilaiPersediaan);

    }

}


/* =====================================================
   RENDER TABEL
   7 KOLOM IDENTITAS
   8 KOLOM SATUAN BESAR
   8 KOLOM SATUAN KECIL
   TOTAL = 23 KOLOM
===================================================== */

function renderTabelPersediaan(data) {

    const tbody = getElementPersediaan(
        "invLaporanPersediaan_tabelBody"
    );

    if (!tbody) return;

    if (!data.length) {

        tbody.innerHTML = `
            <tr>
                <td colspan="23" class="text-center">
                    Tidak ada data persediaan pada periode ini.
                </td>
            </tr>
        `;

        return;

    }

    tbody.innerHTML = data.map(function(item, index) {

        const kode = escapePersediaanHTML(
            item.kode_barang || "-"
        );

        const nama = escapePersediaanHTML(
            item.nama_barang || "-"
        );

        const jenis = escapePersediaanHTML(
            item.nama_jenis || "-"
        );

        const kategori = escapePersediaanHTML(
            item.nama_kategori || "-"
        );

        const tipe = escapePersediaanHTML(
            item.nama_tipe || "-"
        );

        const ruangan = escapePersediaanHTML(
            item.ruangan_nama || "-"
        );

        const satuanBesar = item.satuan_besar || "";
        const satuanKecil = item.satuan_kecil || "";

        return `
            <tr>

                <td class="text-center">${index + 1}</td>

                <td>${kode}</td>

                <td>${nama}</td>

                <td>${jenis}</td>

                <td>${kategori}</td>

                <td>${tipe}</td>

                <td>${ruangan}</td>


                <!-- SATUAN BESAR -->

                <td class="text-right">
                    ${formatAngkaPersediaan(item.saldo_awal_besar)}
                    ${escapePersediaanHTML(satuanBesar)}
                </td>

                <td class="text-right">
                    ${formatRupiahPersediaan(item.persediaan_saldo_awal_besar)}
                </td>

                <td class="text-right">
                    ${formatAngkaPersediaan(item.qty_masuk_besar)}
                    ${escapePersediaanHTML(satuanBesar)}
                </td>

                <td class="text-right">
                    ${formatRupiahPersediaan(item.persediaan_masuk_besar)}
                </td>

                <td class="text-right">
                    ${formatAngkaPersediaan(item.qty_keluar_besar)}
                    ${escapePersediaanHTML(satuanBesar)}
                </td>

                <td class="text-right">
                    ${formatRupiahPersediaan(item.persediaan_keluar_besar)}
                </td>

                <td class="text-right">
                    ${formatAngkaPersediaan(item.saldo_akhir_besar)}
                    ${escapePersediaanHTML(satuanBesar)}
                </td>

                <td class="text-right">
                    ${formatRupiahPersediaan(item.persediaan_akhir_besar)}
                </td>


                <!-- SATUAN KECIL -->

                <td class="text-right">
                    ${formatAngkaPersediaan(item.saldo_awal_kecil)}
                    ${escapePersediaanHTML(satuanKecil)}
                </td>

                <td class="text-right">
                    ${formatRupiahPersediaan(item.persediaan_saldo_awal_kecil)}
                </td>

                <td class="text-right">
                    ${formatAngkaPersediaan(item.qty_masuk_kecil)}
                    ${escapePersediaanHTML(satuanKecil)}
                </td>

                <td class="text-right">
                    ${formatRupiahPersediaan(item.persediaan_masuk_kecil)}
                </td>

                <td class="text-right">
                    ${formatAngkaPersediaan(item.qty_keluar_kecil)}
                    ${escapePersediaanHTML(satuanKecil)}
                </td>

                <td class="text-right">
                    ${formatRupiahPersediaan(item.persediaan_keluar_kecil)}
                </td>

                <td class="text-right">
                    ${formatAngkaPersediaan(item.saldo_akhir_kecil)}
                    ${escapePersediaanHTML(satuanKecil)}
                </td>

                <td class="text-right">
                    ${formatRupiahPersediaan(item.persediaan_akhir_kecil)}
                </td>

            </tr>
        `;

    }).join("");

}


/* =====================================================
   FOOTER TOTAL
===================================================== */

function renderFooterPersediaan(data) {

    const total = {
        besarNilaiAwal: 0,
        besarNilaiMasuk: 0,
        besarNilaiKeluar: 0,
        besarNilaiAkhir: 0,

        kecilNilaiAwal: 0,
        kecilNilaiMasuk: 0,
        kecilNilaiKeluar: 0,
        kecilNilaiAkhir: 0
    };

    data.forEach(function(item) {

        total.besarNilaiAwal += Number(
            item.persediaan_saldo_awal_besar || 0
        );

        total.besarNilaiMasuk += Number(
            item.persediaan_masuk_besar || 0
        );

        total.besarNilaiKeluar += Number(
            item.persediaan_keluar_besar || 0
        );

        total.besarNilaiAkhir += Number(
            item.persediaan_akhir_besar || 0
        );


        total.kecilNilaiAwal += Number(
            item.persediaan_saldo_awal_kecil || 0
        );

        total.kecilNilaiMasuk += Number(
            item.persediaan_masuk_kecil || 0
        );

        total.kecilNilaiKeluar += Number(
            item.persediaan_keluar_kecil || 0
        );

        total.kecilNilaiAkhir += Number(
            item.persediaan_akhir_kecil || 0
        );

    });


    // Qty tidak dijumlahkan karena satuan barang berbeda-beda.
    const qtyFooterIds = [
        "invLaporanPersediaan_besarSaldoAwal",
        "invLaporanPersediaan_besarQtyMasuk",
        "invLaporanPersediaan_besarQtyKeluar",
        "invLaporanPersediaan_besarSaldoAkhir",

        "invLaporanPersediaan_kecilSaldoAwal",
        "invLaporanPersediaan_kecilQtyMasuk",
        "invLaporanPersediaan_kecilQtyKeluar",
        "invLaporanPersediaan_kecilSaldoAkhir"
    ];

    qtyFooterIds.forEach(function(id) {

        const element = getElementPersediaan(id);

        if (element) {
            element.textContent = "—";
        }

    });


    const nilaiFooter = {
        invLaporanPersediaan_besarNilaiAwal: total.besarNilaiAwal,
        invLaporanPersediaan_besarNilaiMasuk: total.besarNilaiMasuk,
        invLaporanPersediaan_besarNilaiKeluar: total.besarNilaiKeluar,
        invLaporanPersediaan_besarNilaiAkhir: total.besarNilaiAkhir,

        invLaporanPersediaan_kecilNilaiAwal: total.kecilNilaiAwal,
        invLaporanPersediaan_kecilNilaiMasuk: total.kecilNilaiMasuk,
        invLaporanPersediaan_kecilNilaiKeluar: total.kecilNilaiKeluar,
        invLaporanPersediaan_kecilNilaiAkhir: total.kecilNilaiAkhir
    };

    Object.entries(nilaiFooter).forEach(function([id, value]) {

        const element = getElementPersediaan(id);

        if (element) {
            element.textContent = formatRupiahPersediaan(value);
        }

    });


    // Total nilai akhir hanya dihitung satu kali.
    const totalNilai = getElementPersediaan(
        "invLaporanPersediaan_totalNilai"
    );

    if (totalNilai) {
        totalNilai.textContent = formatRupiahPersediaan(
            total.kecilNilaiAkhir
        );
    }

}


/* =====================================================
   LOADING
===================================================== */

function tampilkanLoadingPersediaan() {

    const tbody = getElementPersediaan(
        "invLaporanPersediaan_tabelBody"
    );

    const kondisiKosong = getElementPersediaan(
        "invLaporanPersediaan_kondisiKosong"
    );

    const labelJumlah = getElementPersediaan(
        "invLaporanPersediaan_labelJumlahData"
    );

    if (tbody) {

        tbody.innerHTML = `
            <tr class="loading-row">
                <td colspan="23" class="text-center">
                    Memuat laporan persediaan...
                </td>
            </tr>
        `;

    }

    if (kondisiKosong) {
        kondisiKosong.style.display = "none";
    }

    if (labelJumlah) {
        labelJumlah.textContent = "Memuat data...";
    }

}


/* =====================================================
   ERROR
===================================================== */

function tampilkanErrorPersediaan(message) {

    const tbody = getElementPersediaan(
        "invLaporanPersediaan_tabelBody"
    );

    const labelJumlah = getElementPersediaan(
        "invLaporanPersediaan_labelJumlahData"
    );

    const kondisiKosong = getElementPersediaan(
        "invLaporanPersediaan_kondisiKosong"
    );

    if (tbody) {

        tbody.innerHTML = `
            <tr>
                <td colspan="23" class="text-center">
                    Gagal memuat data:
                    ${escapePersediaanHTML(message)}
                </td>
            </tr>
        `;

    }

    if (labelJumlah) {
        labelJumlah.textContent = "Gagal memuat data";
    }

    if (kondisiKosong) {
        kondisiKosong.style.display = "none";
    }

    if (typeof Swal !== "undefined") {

        Swal.fire({
            icon: "error",
            title: "Gagal Memuat Laporan",
            text: message,
            confirmButtonColor: "#084772"
        });

    } else {

        alert(
            "Gagal memuat laporan persediaan:\n" + message
        );

    }

}


/* =====================================================
   CETAK LAPORAN
===================================================== */

function cetakLaporanPersediaan() {

    if (!dataLaporanPersediaan.length) {

        alert("Tidak ada data laporan untuk dicetak.");
        return;

    }

    const tabel = document.querySelector(
        ".laporan-persediaan-table"
    );

    if (!tabel) {

        alert("Tabel laporan persediaan tidak ditemukan.");
        return;

    }

    const totalBarang = getElementPersediaan(
        "invLaporanPersediaan_totalBarang"
    )?.textContent || "0";

    const totalBatch = getElementPersediaan(
        "invLaporanPersediaan_totalBatch"
    )?.textContent || "0";

    const totalNilai = getElementPersediaan(
        "invLaporanPersediaan_totalNilai"
    )?.textContent || "Rp 0";

    const tanggalCetak = new Date().toLocaleDateString(
        "id-ID",
        {
            day: "2-digit",
            month: "long",
            year: "numeric"
        }
    );

    const {
        tanggalMulai,
        tanggalAkhir
    } = getTanggalPersediaan();

    const filterRuangan = getElementPersediaan(
        "invLaporanPersediaan_filterRuangan"
    );

    const filterJenis = getElementPersediaan(
        "invLaporanPersediaan_filterJenis"
    );

    const filterKategori = getElementPersediaan(
        "invLaporanPersediaan_filterKategori"
    );

    const filterTipe = getElementPersediaan(
        "invLaporanPersediaan_filterTipe"
    );

    const namaRuangan =
        filterRuangan?.selectedOptions[0]?.text || "Semua Ruangan";

    const namaJenis =
        filterJenis?.selectedOptions[0]?.text || "Semua Jenis";

    const namaKategori =
        filterKategori?.selectedOptions[0]?.text || "Semua Kategori";

    const namaTipe =
        filterTipe?.selectedOptions[0]?.text || "Semua Tipe";

    const tabelClone = tabel.cloneNode(true);

    const printWindow = window.open("", "_blank");

    if (!printWindow) {

        alert(
            "Pop-up diblokir browser. Izinkan pop-up untuk mencetak laporan."
        );

        return;

    }

    printWindow.document.write(`
        <!DOCTYPE html>
        <html lang="id">

        <head>
            <meta charset="UTF-8">

            <title>Laporan Persediaan Barang</title>

            <style>

                @page {
                    size: A3 landscape;
                    margin: 10mm;
                }

                * {
                    box-sizing: border-box;
                }

                body {
                    margin: 0;
                    padding: 20px;
                    color: #222;
                    font-family: Arial, sans-serif;
                    font-size: 9px;
                }

                .header {
                    text-align: center;
                    padding-bottom: 12px;
                    border-bottom: 2px solid #222;
                    margin-bottom: 15px;
                }

                .header h1 {
                    margin: 0;
                    font-size: 19px;
                    font-weight: 700;
                }

                .header h2 {
                    margin: 5px 0 0;
                    font-size: 14px;
                    font-weight: 600;
                }

                .header p {
                    margin: 5px 0 0;
                    font-size: 10px;
                }

                .info {
                    display: flex;
                    justify-content: space-between;
                    margin-bottom: 12px;
                    line-height: 1.6;
                }

                .filter-info {
                    margin-bottom: 12px;
                    padding: 8px;
                    border: 1px solid #ccc;
                    line-height: 1.6;
                }

                .summary {
                    display: flex;
                    gap: 12px;
                    margin-bottom: 15px;
                }

                .summary-item {
                    flex: 1;
                    padding: 9px;
                    border: 1px solid #ccc;
                }

                .summary-item span {
                    display: block;
                    margin-bottom: 5px;
                    color: #555;
                    font-size: 9px;
                }

                .summary-item strong {
                    font-size: 13px;
                }

                table {
                    width: 100%;
                    border-collapse: collapse;
                    font-size: 7px;
                }

                thead {
                    display: table-header-group;
                }

                tr {
                    page-break-inside: avoid;
                }

                th, td {
                    padding: 5px 4px;
                    border: 1px solid #777;
                    vertical-align: middle;
                }

                th {
                    background: #e9eef3 !important;
                    color: #222;
                    font-weight: 700;
                    text-align: center;
                    -webkit-print-color-adjust: exact;
                    print-color-adjust: exact;
                }

                td {
                    color: #222;
                }

                tfoot th {
                    background: #eef2f5 !important;
                    font-weight: 700;
                    -webkit-print-color-adjust: exact;
                    print-color-adjust: exact;
                }

                .footer {
                    margin-top: 25px;
                    display: flex;
                    justify-content: flex-end;
                    text-align: center;
                }

                .signature {
                    width: 190px;
                }

                .signature .space {
                    height: 55px;
                }

            </style>
        </head>

        <body>

            <div class="header">
                <h1>DSmartHealth</h1>
                <h2>LAPORAN PERSEDIAAN BARANG</h2>
                <p>Laporan mutasi dan nilai persediaan barang inventaris</p>
            </div>

            <div class="info">

                <div>
                    <strong>Periode:</strong>
                    ${escapePersediaanHTML(formatTanggalPersediaan(tanggalMulai))}
                    s.d.
                    ${escapePersediaanHTML(formatTanggalPersediaan(tanggalAkhir))}
                </div>

                <div>
                    <strong>Tanggal Cetak:</strong>
                    ${escapePersediaanHTML(tanggalCetak)}
                </div>

            </div>

            <div class="filter-info">

                <strong>Filter Laporan:</strong><br>

                Ruangan: ${escapePersediaanHTML(namaRuangan)} |

                Jenis: ${escapePersediaanHTML(namaJenis)} |

                Kategori: ${escapePersediaanHTML(namaKategori)} |

                Tipe: ${escapePersediaanHTML(namaTipe)}

            </div>

            <div class="summary">

                <div class="summary-item">
                    <span>Total Jenis Barang</span>
                    <strong>${escapePersediaanHTML(totalBarang)}</strong>
                </div>

                <div class="summary-item">
                    <span>Total Batch</span>
                    <strong>${escapePersediaanHTML(totalBatch)}</strong>
                </div>

                <div class="summary-item">
                    <span>Total Nilai Persediaan</span>
                    <strong>${escapePersediaanHTML(totalNilai)}</strong>
                </div>

            </div>

            ${tabelClone.outerHTML}

            <div class="footer">

                <div class="signature">

                    <div>Petugas,</div>

                    <div class="space"></div>

                    <strong>(................................)</strong>

                </div>

            </div>

        </body>

        </html>
    `);

    printWindow.document.close();

    printWindow.onload = function() {

        printWindow.focus();
        printWindow.print();

    };

}
