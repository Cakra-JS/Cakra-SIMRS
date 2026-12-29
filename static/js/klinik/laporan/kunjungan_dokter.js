// ==========================================================
// LAPORAN KUNJUNGAN DOKTER
// ==========================================================

const BASE_URL = "/api/klinik/laporan/kunjungan_dokter";

let chartDokter = null;
let chartPoli = null;
let chartTrend = null;

// ==========================================================
// ELEMENT
// ==========================================================

const tglAwal = document.getElementById("tglAwal");
const tglAkhir = document.getElementById("tglAkhir");

const filterRuangan = document.getElementById("filterRuangan");
const filterDokter = document.getElementById("filterDokter");
const filterPenjamin = document.getElementById("filterPenjamin");

const btnCari = document.getElementById("btnCari");
const btnReset = document.getElementById("btnReset");

// Summary
const totalDokter = document.getElementById("totalDokter");
const totalKunjungan = document.getElementById("totalKunjungan");
const pasienBaru = document.getElementById("pasienBaru");
const pasienLama = document.getElementById("pasienLama");
const rataHari = document.getElementById("rataHari");

// Table
const tableBody = document.getElementById("tableBody");

// Modal
const modalDetail = document.getElementById("modalDetail");
const btnClose = document.getElementById("btnClose");

// ==========================================================
// FORMAT
// ==========================================================

function formatAngka(value) {

    return Number(value || 0).toLocaleString("id-ID");

}

function formatTanggal(value) {

    if (!value) return "";

    const d = new Date(value);

    return d.toLocaleDateString("id-ID");

}

// ==========================================================
// LOADING
// ==========================================================

function showLoading(text = "Memuat data...") {

    Swal.fire({

        title: text,

        allowOutsideClick: false,

        didOpen: () => {

            Swal.showLoading();

        }

    });

}

function hideLoading() {

    Swal.close();

}

// ==========================================================
// PARAMETER FILTER
// ==========================================================

function getFilterParams() {

    const params = new URLSearchParams();

    if (tglAwal.value)
        params.append("tgl_awal", tglAwal.value);

    if (tglAkhir.value)
        params.append("tgl_akhir", tglAkhir.value);

    if (filterRuangan.value)
        params.append("ruangan_id", filterRuangan.value);

    if (filterDokter.value)
        params.append("dokter_id", filterDokter.value);

    if (filterPenjamin.value)
        params.append("penjamin_id", filterPenjamin.value);

    return params.toString();

}

// ==========================================================
// LOAD FILTER MASTER
// ==========================================================

async function loadFilter() {

    try {

        const res = await fetch(`${BASE_URL}/filter`);

        const json = await res.json();

        if (json.status !== "success")
            return;

        // --------------------------
        // POLI
        // --------------------------

        filterRuangan.innerHTML =
            `<option value="">Semua Poli</option>`;

        json.poli.forEach(item => {

            filterRuangan.innerHTML +=
                `<option value="${item.id}">
                    ${item.nama}
                </option>`;

        });

        // --------------------------
        // DOKTER
        // --------------------------

        filterDokter.innerHTML =
            `<option value="">Semua Dokter</option>`;

        json.dokter.forEach(item => {

            filterDokter.innerHTML +=
                `<option value="${item.id}">
                    ${item.nama}
                </option>`;

        });

        // --------------------------
        // PENJAMIN
        // --------------------------

        filterPenjamin.innerHTML =
            `<option value="">Semua Penjamin</option>`;

        json.penjamin.forEach(item => {

            filterPenjamin.innerHTML +=
                `<option value="${item.id}">
                    ${item.nama}
                </option>`;

        });

    }

    catch (err) {

        console.error(err);

    }

}

// ==========================================================
// LOAD SUMMARY
// ==========================================================

async function loadSummary() {

    try {

        const res = await fetch(

            `${BASE_URL}/summary?${getFilterParams()}`

        );

        const json = await res.json();

        if (json.status !== "success")
            return;

        totalDokter.textContent =
            formatAngka(json.total_dokter);

        totalKunjungan.textContent =
            formatAngka(json.total_kunjungan);

        pasienBaru.textContent =
            formatAngka(json.pasien_baru);

        pasienLama.textContent =
            formatAngka(json.pasien_lama);

        rataHari.textContent =
            json.rata_hari;

    }

    catch (err) {

        console.error(err);

    }

}

// ==========================================================
// LOAD DASHBOARD
// ==========================================================
async function loadDashboard() {

    showLoading();

    try {

        await loadSummary();

        await loadChartDokter();

        await loadChartPoli();

        await loadTrend();

        await loadTable();

    } catch (err) {

        console.error(err);

        Swal.fire({

            icon: "error",

            title: "Terjadi Kesalahan",

            text: "Gagal memuat dashboard."

        });

    } finally {

        hideLoading();

    }

}

// ==========================================================
// RESET FILTER
// ==========================================================

function resetFilter() {

    const today = new Date().toISOString().substring(0,10);

    tglAwal.value = today;

    tglAkhir.value = today;

    filterRuangan.value = "";

    filterDokter.value = "";

    filterPenjamin.value = "";

    loadDashboard();

}

// ==========================================================
// EVENT
// ==========================================================

btnCari.addEventListener("click", () => {

    loadDashboard();

});

btnReset.addEventListener("click", () => {

    resetFilter();

});

btnClose.addEventListener("click", () => {

    modalDetail.classList.add("hidden");

});

// ==========================================================
// INIT
// ==========================================================

window.addEventListener("DOMContentLoaded", async () => {

    const today = new Date().toISOString().substring(0,10);

    tglAwal.value = today;

    tglAkhir.value = today;

    await loadFilter();

    await loadDashboard();

});

// ==========================================================
// CHART DOKTER
// ==========================================================

async function loadChartDokter() {

    try {

        const res = await fetch(
            `${BASE_URL}/chart_dokter?${getFilterParams()}`
        );

        const json = await res.json();

        if (json.status !== "success")
            return;

        const categories = json.data.map(x => x.dokter);
        const series = json.data.map(x => x.jumlah);

        if (chartDokter) {
            chartDokter.destroy();
        }

        chartDokter = new ApexCharts(

            document.querySelector("#chartDokter"),

            {

                chart: {

                    type: "bar",

                    height: 380,

                    toolbar: {
                        show: false
                    }

                },

                plotOptions: {

                    bar: {

                        horizontal: true,

                        borderRadius: 4

                    }

                },

                series: [{

                    name: "Kunjungan",

                    data: series

                }],

                xaxis: {

                    categories: categories

                },

                dataLabels: {

                    enabled: true

                },

                noData: {

                    text: "Tidak ada data"

                }

            }

        );

        chartDokter.render();

    }

    catch (err) {

        console.error(err);

    }

}

// ==========================================================
// CHART POLI
// ==========================================================

async function loadChartPoli() {

    try {

        const res = await fetch(
            `${BASE_URL}/chart_poli?${getFilterParams()}`
        );

        const json = await res.json();

        if (json.status !== "success")
            return;

        const labels = json.data.map(x => x.poli);
        const series = json.data.map(x => x.jumlah);

        if (chartPoli) {

            chartPoli.destroy();

        }

        chartPoli = new ApexCharts(

            document.querySelector("#chartPoli"),

            {

                chart: {

                    type: "donut",

                    height: 380

                },

                labels: labels,

                series: series,

                legend: {

                    position: "bottom"

                },

                dataLabels: {

                    enabled: true

                },

                plotOptions: {

                    pie: {

                        donut: {

                            size: "68%",

                            labels: {

                                show: true,

                                total: {

                                    show: true,

                                    label: "Total",

                                    formatter: function () {

                                        return formatAngka(json.total);

                                    }

                                }

                            }

                        }

                    }

                },

                noData: {

                    text: "Tidak ada data"

                }

            }

        );

        chartPoli.render();

    }

    catch (err) {

        console.error(err);

    }

}

// ==========================================================
// CHART TREND
// ==========================================================

async function loadTrend() {

    try {

        const res = await fetch(
            `${BASE_URL}/trend?${getFilterParams()}`
        );

        const json = await res.json();

        if (json.status !== "success")
            return;

        const categories =
            json.data.map(x => x.tanggal);

        const series =
            json.data.map(x => x.jumlah);

        if (chartTrend) {

            chartTrend.destroy();

        }

        chartTrend = new ApexCharts(

            document.querySelector("#chartTrend"),

            {

                chart: {

                    type: "line",

                    height: 350,

                    zoom: {

                        enabled: false

                    },

                    toolbar: {

                        show: false

                    }

                },

                stroke: {

                    curve: "smooth",

                    width: 3

                },

                markers: {

                    size: 4

                },

                series: [{

                    name: "Kunjungan",

                    data: series

                }],

                xaxis: {

                    categories: categories

                },

                yaxis: {

                    forceNiceScale: true

                },

                noData: {

                    text: "Tidak ada data"

                }

            }

        );

        chartTrend.render();

    }

    catch (err) {

        console.error(err);

    }

}

// ==========================================================
// LOAD TABLE
// ==========================================================

async function loadTable() {

    try {

        const res = await fetch(
            `${BASE_URL}/list?${getFilterParams()}`
        );

        const json = await res.json();

        if (json.status !== "success")
            return;

        tableBody.innerHTML = "";

        if (json.data.length === 0) {

            tableBody.innerHTML = `
                <tr>
                    <td colspan="10"
                        style="text-align:center;padding:30px;">
                        Tidak ada data
                    </td>
                </tr>
            `;

            return;
        }

        json.data.forEach(item => {

            tableBody.innerHTML += `

            <tr>

                <td>${item.no}</td>

                <td>${item.dokter}</td>

                <td>${item.poli}</td>

                <td style="text-align:center;">
                    ${formatAngka(item.pasien_baru)}
                </td>

                <td style="text-align:center;">
                    ${formatAngka(item.pasien_lama)}
                </td>

                <td style="text-align:center;">
                    ${formatAngka(item.bpjs)}
                </td>

                <td style="text-align:center;">
                    ${formatAngka(item.umum)}
                </td>

                <td style="text-align:center;">
                    ${formatAngka(item.asuransi)}
                </td>

                <td style="text-align:center;font-weight:bold;">
                    ${formatAngka(item.total)}
                </td>

                <td>

                    <button
                        class="btn-primary btn-detail"
                        onclick="loadDetail(${item.dokter_id})">

                        Detail

                    </button>

                </td>

            </tr>

            `;

        });

    }

    catch(err){

        console.error(err);

    }

}

// ==========================================================
// DETAIL
// ==========================================================

async function loadDetail(dokterId){

    try{

        showLoading("Memuat Detail...");

        const res = await fetch(

            `${BASE_URL}/detail?dokter_id=${dokterId}&${getFilterParams()}`

        );

        const json = await res.json();

        hideLoading();

        if(json.status!=="success")
            return;

        // ==========================================
        // SUMMARY
        // ==========================================

        document.getElementById("detailTotal").textContent =
            formatAngka(json.summary.total);

        document.getElementById("detailBaru").textContent =
            formatAngka(json.summary.pasien_baru);

        document.getElementById("detailLama").textContent =
            formatAngka(json.summary.pasien_lama);

        document.getElementById("detailBpjs").textContent =
            formatAngka(json.summary.bpjs);

        document.getElementById("detailUmum").textContent =
            formatAngka(json.summary.umum);

        // ==========================================
        // TABLE
        // ==========================================

        const tbody =
            document.getElementById("detailTable");

        tbody.innerHTML="";

        if(json.detail.length===0){

            tbody.innerHTML=`

                <tr>

                    <td colspan="5"
                        style="text-align:center;padding:25px;">

                        Tidak ada data

                    </td>

                </tr>

            `;

        }

        else{

            json.detail.forEach(item=>{

                tbody.innerHTML +=`

                <tr>

                    <td>${item.no_rm}</td>

                    <td>${item.nama_pasien}</td>

                    <td>${item.tanggal}</td>

                    <td>${item.poli}</td>

                    <td>${item.cara_bayar}</td>

                </tr>

                `;

            });

        }

        modalDetail.classList.remove("hidden");

    }

    catch(err){

        hideLoading();

        console.error(err);

    }

}