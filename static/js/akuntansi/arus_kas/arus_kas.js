
/* =========================================================
   LAPORAN ARUS KAS - DSMARTHEALTH

   API:
   /api/akuntansi/arus-kas/list

   PARAMETER:
   - tanggal_awal
   - tanggal_akhir
========================================================= */


/* =========================================================
   KONFIGURASI
========================================================= */

const API_ARUS_KAS =
    "/api/akuntansi/arus-kas/list";


/* =========================================================
   STATE
========================================================= */

let dataArusKas = null;


/* =========================================================
   HELPER: ELEMENT
========================================================= */

function elArusKas(id) {
    return document.getElementById(id);
}


/* =========================================================
   HELPER: FORMAT RUPIAH
========================================================= */

function formatRupiahArusKas(value) {

    const angka = Number(value || 0);

    return "Rp " + angka.toLocaleString("id-ID", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 0
    });

}


/* =========================================================
   HELPER: FORMAT TANGGAL
========================================================= */

function formatTanggalArusKas(tanggal) {

    if (!tanggal) return "-";

    const parts = tanggal.split("-");

    if (parts.length !== 3) return tanggal;

    return `${parts[2]}-${parts[1]}-${parts[0]}`;

}


/* =========================================================
   HELPER: LOADING
========================================================= */

function tampilkanLoadingArusKas(status) {

    const loading = elArusKas("loadingArusKas");

    const empty = elArusKas("emptyArusKas");

    const list = elArusKas("listArusKas");

    if (loading) {
        loading.style.display = status ? "flex" : "none";
    }

    if (status) {

        if (empty) empty.style.display = "none";

        if (list) list.style.display = "none";

    }

}


/* =========================================================
   HELPER: RESET TAMPILAN
========================================================= */

function resetTampilanArusKas() {

    const empty = elArusKas("emptyArusKas");

    const list = elArusKas("listArusKas");

    const loading = elArusKas("loadingArusKas");

    if (empty) empty.style.display = "block";

    if (list) list.style.display = "none";

    if (loading) loading.style.display = "none";

}


/* =========================================================
   HELPER: TAMPILKAN PESAN
========================================================= */

function pesanArusKas(message, type = "error") {

    if (typeof Swal !== "undefined") {

        Swal.fire({
            icon: type,
            title: type === "success" ? "Berhasil" : "Informasi",
            text: message
        });

    } else {

        alert(message);

    }

}


/* =========================================================
   HELPER: ESCAPE HTML
========================================================= */

function escapeHtmlArusKas(value) {

    return String(value ?? "").replace(/[&<>"']/g, function(char) {

        const map = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        };

        return map[char];

    });

}


/* =========================================================
   HELPER: FORMAT NOMINAL TABEL

   Nilai positif = kas masuk
   Nilai negatif = kas keluar
========================================================= */

function formatNominalArusKas(value) {

    const angka = Number(value || 0);

    if (angka < 0) {

        return "(" + formatRupiahArusKas(Math.abs(angka)) + ")";

    }

    return formatRupiahArusKas(angka);

}


/* =========================================================
   HELPER: RENDER DETAIL AKTIVITAS
========================================================= */

function renderDetailArusKas(tbodyId, data) {

    const tbody = elArusKas(tbodyId);

    if (!tbody) return;

    tbody.innerHTML = "";

    if (!Array.isArray(data) || data.length === 0) {

        tbody.innerHTML = `
            <tr>
                <td colspan="2" class="text-center text-muted">
                    Tidak ada transaksi pada periode ini.
                </td>
            </tr>
        `;

        return;

    }

    data.forEach(item => {

        const uraian = escapeHtmlArusKas(item.uraian);

        const jumlah = Number(item.jumlah || 0);

        const warna = jumlah < 0
            ? "text-danger"
            : "text-success";

        const tr = document.createElement("tr");

        tr.innerHTML = `
            <td>${uraian}</td>

            <td class="text-end ${warna}">
                ${formatNominalArusKas(jumlah)}
            </td>
        `;

        tbody.appendChild(tr);

    });

}


/* =========================================================
   HELPER: SET NILAI ELEMENT
========================================================= */

function setNilaiArusKas(id, value) {

    const element = elArusKas(id);

    if (!element) return;

    element.textContent = formatRupiahArusKas(value);

}


/* =========================================================
   HELPER: RENDER SUMMARY
========================================================= */

function renderSummaryArusKas(summary) {

    if (!summary) return;

    setNilaiArusKas(
        "saldoKasAwal",
        summary.saldo_awal
    );

    setNilaiArusKas(
        "saldoKasAkhir",
        summary.saldo_akhir
    );

    setNilaiArusKas(
        "totalKasMasuk",
        summary.total_kas_masuk
    );

    setNilaiArusKas(
        "totalKasKeluar",
        summary.total_kas_keluar
    );

    setNilaiArusKas(
        "rekapOperasi",
        summary.arus_operasi
    );

    setNilaiArusKas(
        "rekapInvestasi",
        summary.arus_investasi
    );

    setNilaiArusKas(
        "rekapPendanaan",
        summary.arus_pendanaan
    );

    setNilaiArusKas(
        "kenaikanPenurunanKas",
        summary.kenaikan_penurunan
    );

    setNilaiArusKas(
        "rekapSaldoAwal",
        summary.saldo_awal
    );

    setNilaiArusKas(
        "rekapKenaikanPenurunanKas",
        summary.kenaikan_penurunan
    );

    setNilaiArusKas(
        "rekapSaldoAkhir",
        summary.saldo_akhir
    );

    setNilaiArusKas(
        "totalArusKasOperasi",
        summary.arus_operasi
    );

    setNilaiArusKas(
        "totalArusKasInvestasi",
        summary.arus_investasi
    );

    setNilaiArusKas(
        "totalArusKasPendanaan",
        summary.arus_pendanaan
    );

}


/* =========================================================
   HELPER: RENDER PERIODE
========================================================= */

function renderPeriodeArusKas(periode) {

    if (!periode) return;

    const awal = formatTanggalArusKas(
        periode.tanggal_awal
    );

    const akhir = formatTanggalArusKas(
        periode.tanggal_akhir
    );

    const teks = `${awal} s/d ${akhir}`;

    const infoAwal = elArusKas("infoTanggalAwalArusKas");

    const infoAkhir = elArusKas("infoTanggalAkhirArusKas");

    const periodeElement = elArusKas("periodeArusKas");

    const footer = elArusKas("footerPeriodeArusKas");

    if (infoAwal) infoAwal.textContent = awal;

    if (infoAkhir) infoAkhir.textContent = akhir;

    if (periodeElement) periodeElement.textContent = teks;

    if (footer) footer.textContent = teks;

}


/* =========================================================
   HELPER: STATUS LAPORAN
========================================================= */

function renderStatusArusKas(summary) {

    const status = elArusKas("statusArusKas");

    if (!status) return;

    const belumDiklasifikasikan = Number(
        summary?.belum_terklasifikasi || 0
    );

    if (Math.abs(belumDiklasifikasikan) >= 0.01) {

        status.textContent = "Ada transaksi belum terklasifikasi";

        status.className = "badge bg-warning text-dark";

    } else {

        status.textContent = "Laporan berhasil dimuat";

        status.className = "badge bg-success";

    }

}


/* =========================================================
   HELPER: RENDER SELURUH LAPORAN
========================================================= */

function renderLaporanArusKas(response) {

    if (!response || response.success !== true) {

        throw new Error(
            response?.message || "Data laporan arus kas tidak valid."
        );

    }

    const summary = response.summary || {};

    const data = response.data || {};

    dataArusKas = response;

    renderPeriodeArusKas(response.periode);

    renderDetailArusKas(
        "tbodyArusKasOperasi",
        data.operasi
    );

    renderDetailArusKas(
        "tbodyArusKasInvestasi",
        data.investasi
    );

    renderDetailArusKas(
        "tbodyArusKasPendanaan",
        data.pendanaan
    );

    renderSummaryArusKas(summary);

    renderStatusArusKas(summary);

    const empty = elArusKas("emptyArusKas");

    const list = elArusKas("listArusKas");

    if (empty) empty.style.display = "none";

    if (list) list.style.display = "block";

}


/* =========================================================
   API: LOAD LAPORAN ARUS KAS
========================================================= */

async function loadLaporanArusKas() {

    const tanggalAwal = elArusKas("tanggal_awal")?.value;

    const tanggalAkhir = elArusKas("tanggal_akhir")?.value;

    if (!tanggalAwal || !tanggalAkhir) {

        pesanArusKas(
            "Silakan isi tanggal awal dan tanggal akhir laporan."
        );

        return;

    }

    if (tanggalAwal > tanggalAkhir) {

        pesanArusKas(
            "Tanggal awal tidak boleh melebihi tanggal akhir."
        );

        return;

    }

    tampilkanLoadingArusKas(true);

    const tombol = elArusKas("btnTampilkanArusKas");

    if (tombol) {

        tombol.disabled = true;

        tombol.dataset.originalText = tombol.innerHTML;

        tombol.innerHTML = `
            <i class="fas fa-spinner fa-spin"></i>
            Memuat...
        `;

    }

    try {

        const params = new URLSearchParams({

            tanggal_awal: tanggalAwal,

            tanggal_akhir: tanggalAkhir

        });

        const response = await fetch(
            `${API_ARUS_KAS}?${params.toString()}`,
            {
                method: "GET",
                headers: {
                    "Accept": "application/json"
                },
                credentials: "same-origin"
            }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {

            throw new Error(
                result.message || "Gagal mengambil laporan arus kas."
            );

        }

        renderLaporanArusKas(result);

    } catch (error) {

        console.error(
            "Error load laporan arus kas:",
            error
        );

        dataArusKas = null;

        resetTampilanArusKas();

        pesanArusKas(
            error.message || "Terjadi kesalahan saat mengambil data."
        );

    } finally {

        tampilkanLoadingArusKas(false);

        if (tombol) {

            tombol.disabled = false;

            tombol.innerHTML =
                tombol.dataset.originalText ||
                '<i class="fas fa-search"></i> Tampilkan';

        }

    }

}


/* =========================================================
   RESET FILTER ARUS KAS
========================================================= */

function resetFilterArusKas() {

    const awal = elArusKas("tanggal_awal");

    const akhir = elArusKas("tanggal_akhir");

    if (awal) awal.value = "";

    if (akhir) akhir.value = "";

    dataArusKas = null;

    [
        "infoTanggalAwalArusKas",
        "infoTanggalAkhirArusKas",
        "footerPeriodeArusKas",
        "periodeArusKas"
    ].forEach(id => {

        const element = elArusKas(id);

        if (element) element.textContent = "-";

    });

    const daftarNilai = [

        "saldoKasAwal",
        "saldoKasAkhir",

        "totalKasMasuk",
        "totalKasKeluar",

        "rekapOperasi",
        "rekapInvestasi",
        "rekapPendanaan",

        "kenaikanPenurunanKas",

        "rekapSaldoAwal",
        "rekapKenaikanPenurunanKas",
        "rekapSaldoAkhir",

        "totalArusKasOperasi",
        "totalArusKasInvestasi",
        "totalArusKasPendanaan"

    ];

    daftarNilai.forEach(id => {

        const element = elArusKas(id);

        if (element) {
            element.textContent = "Rp 0";
        }

    });

    [
        "tbodyArusKasOperasi",
        "tbodyArusKasInvestasi",
        "tbodyArusKasPendanaan"
    ].forEach(id => {

        const tbody = elArusKas(id);

        if (tbody) tbody.innerHTML = "";

    });

    const status = elArusKas("statusArusKas");

    if (status) {

        status.textContent = "-";

        status.className = "";

    }

    resetTampilanArusKas();

}


/* =========================================================
   CETAK LAPORAN ARUS KAS
========================================================= */

function printLaporanArusKas() {

    if (!dataArusKas) {

        pesanArusKas(
            "Silakan tampilkan laporan terlebih dahulu."
        );

        return;

    }

    window.print();

}


/* =========================================================
   DEFAULT TANGGAL HARI INI (ZONA WIB)
========================================================= */

function setDefaultTanggalArusKas() {

    const tanggalWIB = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Jakarta",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).format(new Date());

    const tanggalAwal = elArusKas("tanggal_awal");

    const tanggalAkhir = elArusKas("tanggal_akhir");

    if (tanggalAwal) {
        tanggalAwal.value = tanggalWIB;
    }

    if (tanggalAkhir) {
        tanggalAkhir.value = tanggalWIB;
    }

}


/* =========================================================
   EVENT LISTENER
========================================================= */

document.addEventListener("DOMContentLoaded", function() {

    // =============================================
    // TOMBOL TAMPILKAN
    // =============================================

    const btnTampilkan = elArusKas(
        "btnTampilkanArusKas"
    );

    if (btnTampilkan) {

        btnTampilkan.addEventListener(
            "click",
            loadLaporanArusKas
        );

    }


    // =============================================
    // TOMBOL RESET
    // =============================================

    const btnReset = elArusKas(
        "btnResetArusKas"
    );

    if (btnReset) {

        btnReset.addEventListener(
            "click",
            resetFilterArusKas
        );

    }


    // =============================================
    // TOMBOL CETAK
    // =============================================

    const btnPrint = elArusKas(
        "btnPrintArusKas"
    );

    if (btnPrint) {

        btnPrint.addEventListener(
            "click",
            printLaporanArusKas
        );

    }


    // =============================================
    // ENTER PADA INPUT TANGGAL
    // =============================================

    [
        "tanggal_awal",
        "tanggal_akhir"
    ].forEach(id => {

        const input = elArusKas(id);

        if (!input) return;

        input.addEventListener("keydown", function(event) {

            if (event.key === "Enter") {

                event.preventDefault();

                loadLaporanArusKas();

            }

        });

    });


    // =============================================
    // DEFAULT TANGGAL HARI INI
    // =============================================

    setDefaultTanggalArusKas();


    // =============================================
    // TAMPILAN AWAL
    // =============================================

    resetTampilanArusKas();

});
