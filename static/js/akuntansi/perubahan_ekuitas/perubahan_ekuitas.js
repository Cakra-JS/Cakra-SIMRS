
/* =========================================================
   LAPORAN PERUBAHAN EKUITAS
   DSMartHealth
========================================================= */

const API_PERUBAHAN_EKUITAS =
    "/api/akuntansi/perubahan-ekuitas";

let dataPerubahanEkuitas = null;


/* =========================================================
   HELPER ELEMENT
========================================================= */

function elPerubahanEkuitas(id) {
    return document.getElementById(id);
}


/* =========================================================
   FORMAT RUPIAH
========================================================= */

function formatRupiahEkuitas(nilai) {

    const angka = Number(nilai || 0);

    return angka.toLocaleString("id-ID", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}


/* =========================================================
   FORMAT TANGGAL
========================================================= */

function formatTanggalEkuitas(tanggal) {

    if (!tanggal) return "-";

    const parts = tanggal.split("-");

    if (parts.length !== 3) return tanggal;

    return `${parts[2]}-${parts[1]}-${parts[0]}`;
}


/* =========================================================
   DEFAULT TANGGAL HARI INI
   TIMEZONE ASIA/JAKARTA
========================================================= */

function setDefaultTanggalPerubahanEkuitas() {

    const tanggalHariIni = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Jakarta",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).format(new Date());

    const tanggalAwal = elPerubahanEkuitas("filterTanggalAwal");
    const tanggalAkhir = elPerubahanEkuitas("filterTanggalAkhir");

    if (tanggalAwal) {
        tanggalAwal.value = tanggalHariIni;
    }

    if (tanggalAkhir) {
        tanggalAkhir.value = tanggalHariIni;
    }
}


/* =========================================================
   LOADING
========================================================= */

function tampilkanLoadingPerubahanEkuitas(status) {

    const loading = elPerubahanEkuitas("loadingPerubahanEkuitas");
    const list = elPerubahanEkuitas("listPerubahanEkuitas");
    const empty = elPerubahanEkuitas("emptyPerubahanEkuitas");
    const summary = elPerubahanEkuitas("grandTotalPerubahanEkuitas");

    if (loading) {
        loading.style.display = status ? "flex" : "none";
    }

    if (status) {
        if (list) list.style.display = "none";
        if (empty) empty.style.display = "none";
        if (summary) summary.style.display = "none";
    }
}


/* =========================================================
   RESET TAMPILAN LAPORAN
========================================================= */

function resetTampilanPerubahanEkuitas() {

    dataPerubahanEkuitas = null;

    const list = elPerubahanEkuitas("listPerubahanEkuitas");
    const empty = elPerubahanEkuitas("emptyPerubahanEkuitas");
    const summary = elPerubahanEkuitas("grandTotalPerubahanEkuitas");

    if (list) list.style.display = "block";
    if (empty) empty.style.display = "none";
    if (summary) summary.style.display = "block";

    const nilaiIds = [
        "nilaiEkuitasAwal",
        "nilaiPenambahanModal",
        "nilaiLabaBersih",
        "totalPenambahanEkuitas",
        "nilaiPenguranganModal",
        "totalPenguranganEkuitas",
        "nilaiEkuitasAkhir",
        "summaryEkuitasAwal",
        "summaryPenambahanEkuitas",
        "summaryPenguranganEkuitas",
        "summaryLabaBersih",
        "summaryEkuitasAkhir"
    ];

    nilaiIds.forEach(id => {
        const el = elPerubahanEkuitas(id);
        if (el) el.textContent = "0,00";
    });

    const periode = elPerubahanEkuitas("infoPeriodeEkuitas");
    const footer = elPerubahanEkuitas("footerPeriodeEkuitas");

    if (periode) periode.textContent = "-";
    if (footer) footer.textContent = "Laporan Perubahan Ekuitas";
}


/* =========================================================
   PESAN
========================================================= */

function pesanPerubahanEkuitas(pesan, tipe = "info") {

    if (typeof Swal !== "undefined") {

        Swal.fire({
            icon: tipe,
            title: tipe === "error" ? "Gagal" : "Informasi",
            text: pesan,
            confirmButtonColor: "#084772"
        });

    } else {

        alert(pesan);

    }
}


/* =========================================================
   SET NILAI ELEMENT
========================================================= */

function setNilaiPerubahanEkuitas(id, nilai) {

    const el = elPerubahanEkuitas(id);

    if (!el) return;

    el.textContent = formatRupiahEkuitas(nilai);
}


/* =========================================================
   RENDER TABEL PERUBAHAN EKUITAS
========================================================= */

function renderTabelPerubahanEkuitas(data) {

    setNilaiPerubahanEkuitas(
        "nilaiEkuitasAwal",
        data.ekuitas_awal
    );

    setNilaiPerubahanEkuitas(
        "nilaiPenambahanModal",
        data.penambahan_modal
    );

    setNilaiPerubahanEkuitas(
        "nilaiLabaBersih",
        data.laba_bersih
    );

    setNilaiPerubahanEkuitas(
        "totalPenambahanEkuitas",
        data.total_penambahan_ekuitas
    );

    setNilaiPerubahanEkuitas(
        "nilaiPenguranganModal",
        data.pengurangan_modal
    );

    setNilaiPerubahanEkuitas(
        "totalPenguranganEkuitas",
        data.total_pengurangan_ekuitas
    );

    setNilaiPerubahanEkuitas(
        "nilaiEkuitasAkhir",
        data.ekuitas_akhir
    );
}


/* =========================================================
   RENDER SUMMARY
========================================================= */

function renderSummaryPerubahanEkuitas(data) {

    setNilaiPerubahanEkuitas(
        "summaryEkuitasAwal",
        data.ekuitas_awal
    );

    setNilaiPerubahanEkuitas(
        "summaryPenambahanEkuitas",
        data.total_penambahan_ekuitas
    );

    setNilaiPerubahanEkuitas(
        "summaryPenguranganEkuitas",
        data.total_pengurangan_ekuitas
    );

    setNilaiPerubahanEkuitas(
        "summaryLabaBersih",
        data.laba_bersih
    );

    setNilaiPerubahanEkuitas(
        "summaryEkuitasAkhir",
        data.ekuitas_akhir
    );
}


/* =========================================================
   RENDER PERIODE
========================================================= */

function renderPeriodePerubahanEkuitas(periode) {

    const tanggalAwal = formatTanggalEkuitas(
        periode.tanggal_awal
    );

    const tanggalAkhir = formatTanggalEkuitas(
        periode.tanggal_akhir
    );

    const teksPeriode = `${tanggalAwal} s/d ${tanggalAkhir}`;

    const info = elPerubahanEkuitas("infoPeriodeEkuitas");
    const footer = elPerubahanEkuitas("footerPeriodeEkuitas");

    if (info) {
        info.textContent = teksPeriode;
    }

    if (footer) {
        footer.textContent = `Periode Laporan: ${teksPeriode}`;
    }
}


/* =========================================================
   RENDER LAPORAN
========================================================= */

function renderLaporanPerubahanEkuitas(response) {

    if (!response || !response.success || !response.data) {
        throw new Error(
            response?.message || "Data laporan tidak valid."
        );
    }

    const data = response.data;

    dataPerubahanEkuitas = response;

    renderTabelPerubahanEkuitas(data);

    renderSummaryPerubahanEkuitas(data);

    renderPeriodePerubahanEkuitas(response.periode);

    const list = elPerubahanEkuitas("listPerubahanEkuitas");
    const empty = elPerubahanEkuitas("emptyPerubahanEkuitas");
    const summary = elPerubahanEkuitas("grandTotalPerubahanEkuitas");

    if (list) list.style.display = "block";
    if (empty) empty.style.display = "none";
    if (summary) summary.style.display = "block";
}


/* =========================================================
   LOAD LAPORAN PERUBAHAN EKUITAS
========================================================= */

async function loadLaporanPerubahanEkuitas() {

    const tanggalAwal = elPerubahanEkuitas("filterTanggalAwal")?.value;
    const tanggalAkhir = elPerubahanEkuitas("filterTanggalAkhir")?.value;

    if (!tanggalAwal || !tanggalAkhir) {
        pesanPerubahanEkuitas(
            "Tanggal awal dan tanggal akhir wajib diisi.",
            "warning"
        );
        return;
    }

    if (tanggalAwal > tanggalAkhir) {
        pesanPerubahanEkuitas(
            "Tanggal awal tidak boleh melebihi tanggal akhir.",
            "warning"
        );
        return;
    }

    tampilkanLoadingPerubahanEkuitas(true);

    try {

        const params = new URLSearchParams({
            tanggal_awal: tanggalAwal,
            tanggal_akhir: tanggalAkhir
        });

        const response = await fetch(
            `${API_PERUBAHAN_EKUITAS}/list?${params.toString()}`,
            {
                method: "GET",
                headers: {
                    "Accept": "application/json"
                }
            }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "Gagal mengambil laporan perubahan ekuitas."
            );
        }

        renderLaporanPerubahanEkuitas(result);

    } catch (error) {

        console.error(
            "Error Laporan Perubahan Ekuitas:",
            error
        );

        resetTampilanPerubahanEkuitas();

        pesanPerubahanEkuitas(
            error.message || "Terjadi kesalahan saat mengambil laporan.",
            "error"
        );

    } finally {

        tampilkanLoadingPerubahanEkuitas(false);

    }
}


/* =========================================================
   RESET FILTER
========================================================= */

function resetFilterPerubahanEkuitas() {

    setDefaultTanggalPerubahanEkuitas();

    resetTampilanPerubahanEkuitas();
}


/* =========================================================
   CETAK PDF
========================================================= */

function printLaporanPerubahanEkuitas() {

    if (!dataPerubahanEkuitas) {
        pesanPerubahanEkuitas(
            "Silakan tampilkan laporan terlebih dahulu.",
            "warning"
        );
        return;
    }

    window.print();
}


/* =========================================================
   EXPORT EXCEL
========================================================= */

function exportLaporanPerubahanEkuitas() {

    if (!dataPerubahanEkuitas) {
        pesanPerubahanEkuitas(
            "Silakan tampilkan laporan terlebih dahulu.",
            "warning"
        );
        return;
    }

    const data = dataPerubahanEkuitas.data;

    const tanggalAwal = formatTanggalEkuitas(
        dataPerubahanEkuitas.periode.tanggal_awal
    );

    const tanggalAkhir = formatTanggalEkuitas(
        dataPerubahanEkuitas.periode.tanggal_akhir
    );

    const baris = [
        ["LAPORAN PERUBAHAN EKUITAS"],
        [`Periode: ${tanggalAwal} s/d ${tanggalAkhir}`],
        [],
        ["Uraian", "Jumlah (Rp)"],
        ["Saldo Ekuitas Awal", data.ekuitas_awal],
        ["PENAMBAHAN EKUITAS", ""],
        ["Penambahan Modal", data.penambahan_modal],
        ["Laba Bersih Periode Berjalan", data.laba_bersih],
        ["Total Penambahan Ekuitas", data.total_penambahan_ekuitas],
        ["PENGURANGAN EKUITAS", ""],
        ["Pengurangan Modal / Prive / Dividen", data.pengurangan_modal],
        ["Total Pengurangan Ekuitas", data.total_pengurangan_ekuitas],
        ["SALDO EKUITAS AKHIR", data.ekuitas_akhir]
    ];

    const csv = "\uFEFF" + baris.map(row =>
        row.map(value => {
            const text = String(value ?? "");
            return `"${text.replace(/"/g, '""')}"`;
        }).join(";")
    ).join("\r\n");

    const blob = new Blob(
        [csv],
        { type: "text/csv;charset=utf-8;" }
    );

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;
    link.download = `Laporan_Perubahan_Ekuitas_${dataPerubahanEkuitas.periode.tanggal_awal}_${dataPerubahanEkuitas.periode.tanggal_akhir}.csv`;

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    URL.revokeObjectURL(url);
}


/* =========================================================
   DOM CONTENT LOADED
========================================================= */

document.addEventListener("DOMContentLoaded", function () {

    // DEFAULT TANGGAL HARI INI
    setDefaultTanggalPerubahanEkuitas();

    // RESET TAMPILAN AWAL
    resetTampilanPerubahanEkuitas();


    // =============================================
    // BUTTON TAMPILKAN
    // =============================================

    const btnTampilkan = elPerubahanEkuitas(
        "btnFilterPerubahanEkuitas"
    );

    if (btnTampilkan) {
        btnTampilkan.addEventListener("click", function () {
            loadLaporanPerubahanEkuitas();
        });
    }


    // =============================================
    // BUTTON RESET
    // =============================================

    const btnReset = elPerubahanEkuitas(
        "btnResetPerubahanEkuitas"
    );

    if (btnReset) {
        btnReset.addEventListener("click", function () {
            resetFilterPerubahanEkuitas();
        });
    }


    // =============================================
    // BUTTON CETAK PDF
    // =============================================

    const btnCetak = elPerubahanEkuitas(
        "btnCetakPerubahanEkuitas"
    );

    if (btnCetak) {
        btnCetak.addEventListener("click", function () {
            printLaporanPerubahanEkuitas();
        });
    }


    // =============================================
    // BUTTON EXPORT EXCEL
    // =============================================

    const btnExport = elPerubahanEkuitas(
        "btnExportPerubahanEkuitas"
    );

    if (btnExport) {
        btnExport.addEventListener("click", function () {
            exportLaporanPerubahanEkuitas();
        });
    }


    // =============================================
    // ENTER PADA TANGGAL
    // =============================================

    [
        "filterTanggalAwal",
        "filterTanggalAkhir"
    ].forEach(id => {

        const input = elPerubahanEkuitas(id);

        if (input) {
            input.addEventListener("keydown", function (event) {

                if (event.key === "Enter") {
                    loadLaporanPerubahanEkuitas();
                }

            });
        }

    });

});
