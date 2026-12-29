
const btnFace = document.getElementById("btnFace");
const btnFinger = document.getElementById("btnFinger");
const imgBarcodeMJKN = document.getElementById("imgBarcodeMJKN");

const faceStatus = document.getElementById("faceStatus");
const fingerStatus = document.getElementById("fingerStatus");
const bpjsStatus = document.getElementById("bpjsStatus");
// ======================================================
// SMARTHEALTH
// ANJUNGAN PENDAFTARAN MANDIRI
// PART 1
// ======================================================

"use strict";

// ======================================================
// ELEMENT
// ======================================================

const txtKeyword = document.getElementById("keyword");

const btnCari = document.getElementById("btnCari");

const resultCard = document.getElementById("resultCard");

const bpjsCard = document.getElementById("bpjsCard");

const successCard = document.getElementById("successCard");

const btnLanjut = document.getElementById("btnLanjut");

const btnCetak = document.getElementById("btnCetak");
// ======================================================
// VIRTUAL KEYBOARD
// ======================================================

const virtualKeyboard = document.getElementById("virtualKeyboard");

const vkButtons = document.querySelectorAll(".vk-key");
// ======================================================
// LABEL HASIL
// ======================================================
const lblNomorRK = document.getElementById("nomor_rencana_kontrol");

const lblNama = document.getElementById("nama_pasien");

const lblRM = document.getElementById("no_rm");

const lblNik = document.getElementById("nik");

const lblPoli = document.getElementById("poli");

const lblDokter = document.getElementById("dokter");

const lblTanggal = document.getElementById("tgl_kontrol");

const lblAntrian = document.getElementById("nomor_antrian");

const lblPenjamin = document.getElementById("penjamin");

// ======================================================
// VARIABLE GLOBAL
// ======================================================

let currentData = null;

// ======================================================
// INIT
// ======================================================

document.addEventListener("DOMContentLoaded", init);


// ======================================================
// LOAD PROFIL RUMAH SAKIT
// ======================================================

async function loadProfilRS() {

    try {

        const response = await fetch("/api/admin/profil_rs/get");
        const result = await response.json();

        if (!result.success || !result.data) {
            return;
        }

        const profil = result.data;

        // Nama Rumah Sakit
        const namaRS = document.getElementById("namaRS");
        if (namaRS) {
            namaRS.textContent = profil.nama_rs || "";
        }

        // Logo Rumah Sakit
        const logoRS = document.getElementById("logoRS");
        if (logoRS && profil.logo_full) {
            logoRS.src = profil.logo_full;
        }

        // Judul Browser (opsional)
        document.title = `${profil.nama_rs} - Anjungan Pendaftaran Mandiri`;

    } catch (err) {

        console.error("Gagal memuat Profil RS", err);

    }

}

async function init() {
    await loadProfilRS();
    bindEvents();
    bindVirtualKeyboard();
    resetForm();
    txtKeyword.focus();
}
async function mulaiFaceRecognition() {

    faceStatus.textContent = "Membuka aplikasi Frista...";
    bpjsStatus.textContent = "Menghubungkan ke SmartHealth Client...";

    try {

        // Ambil informasi SmartHealth Client
        const infoResponse = await fetch("http://127.0.0.1:8787/info");
        const info = await infoResponse.json();

        if (!infoResponse.ok || !info.success) {
            throw new Error("SmartHealth Client tidak aktif.");
        }

        const response = await fetch(
            "/api/pendaftaran/anjungan_mandiri/face",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    nomor_identitas: currentData.nomor_identitas,
                    anjungan_id: info.anjungan_id
                })
            }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.message || "Terjadi kesalahan.");
        }

        faceStatus.textContent = "Frista telah dibuka";
        bpjsStatus.textContent = "Silakan lakukan verifikasi wajah di aplikasi Frista.";

    } catch (err) {

        faceStatus.textContent = "Gagal membuka Frista";
        bpjsStatus.textContent = err.message;

        Swal.fire({
            icon: "error",
            title: "Face Recognition",
            text: err.message,
            confirmButtonText: "OK"
        });

    }

}

async function mulaiFingerprint() {

    fingerStatus.textContent = "Membuka aplikasi Fingerprint...";
    bpjsStatus.textContent = "Menghubungkan ke SmartHealth Client...";

    try {

        // Ambil informasi SmartHealth Client
        const infoResponse = await fetch("http://127.0.0.1:8787/info");
        const info = await infoResponse.json();

        if (!infoResponse.ok || !info.success) {
            throw new Error("SmartHealth Client tidak aktif.");
        }

        const response = await fetch(
            "/api/pendaftaran/anjungan_mandiri/fingerprint",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    nomor_identitas: currentData.nomor_identitas,
                    anjungan_id: info.anjungan_id
                })
            }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.message || "Terjadi kesalahan.");
        }

        fingerStatus.textContent = "Aplikasi Fingerprint telah dibuka";
        bpjsStatus.textContent = "Silakan lakukan verifikasi sidik jari.";

    } catch (err) {

        fingerStatus.textContent = "Gagal membuka Fingerprint";
        bpjsStatus.textContent = err.message;

        Swal.fire({
            icon: "error",
            title: "Fingerprint",
            text: err.message,
            confirmButtonText: "OK"
        });

    }

}

// ======================================================
// EVENTS
// ======================================================

function bindEvents() {

    btnCari.addEventListener("click", cariData);

    btnFace.addEventListener("click", mulaiFaceRecognition);

    btnFinger.addEventListener("click", mulaiFingerprint);

    txtKeyword.addEventListener("keypress", function (e) {

        if (e.key === "Enter") {

            cariData();

        }

    });

}

// ======================================================
// VIRTUAL KEYBOARD
// ======================================================

function bindVirtualKeyboard() {

    vkButtons.forEach(btn => {

        btn.addEventListener("click", function () {

            const key = this.textContent.trim();

            // Backspace
            if (this.classList.contains("vk-back")) {

                txtKeyword.value =
                    txtKeyword.value.slice(0, -1);

                txtKeyword.focus();

                return;

            }

            // Clear
            if (this.classList.contains("vk-clear")) {

                txtKeyword.value = "";

                txtKeyword.focus();

                return;

            }

            // Tambah karakter
            txtKeyword.value += key;

            txtKeyword.focus();

        });

    });

}

// ======================================================
// CARI DATA
// ======================================================
async function cariData() {

    const keyword = txtKeyword.value.trim();

    if (keyword === "") {

        Swal.fire({

            icon: "warning",

            title: "Peringatan",

            text: "Silakan masukkan Nomor Rencana Kontrol, NIK atau Nomor Rekam Medis.",

            confirmButtonText: "OK"

        });

        txtKeyword.focus();

        return;

    }

    showLoading();

    try {

        const response = await fetch(

            "/api/pendaftaran/anjungan_mandiri/cari?q=" +

            encodeURIComponent(keyword)

        );

        const result = await response.json();
        console.log(result);

        hideLoading();

        if (!result.success) {

            showError(result.message);

            return;

        }

        currentData = result;

        // ======================================
        // Load Auto Charge
        // ======================================
        await loadAutoCharge(
            currentData.ruangan_id,
            currentData.cara_bayar_id
        );

        await tampilkanData(currentData);

        // ======================================
        // Scroll ke hasil pencarian
        // ======================================
        setTimeout(() => {

            resultCard.scrollIntoView({

                behavior: "smooth",

                block: "start"

            });

        }, 200);

    }

    catch (err) {

        console.error(err);

        hideLoading();

        showError("Tidak dapat terhubung ke server.");

    }

}

// ======================================================
// LOADING
// ======================================================

function showLoading(text = "Sedang mencari jadwal kontrol...") {

    Swal.fire({

        title: "Mohon Tunggu",

        text: text,

        allowOutsideClick: false,

        allowEscapeKey: false,

        showConfirmButton: false,

        didOpen: () => {

            Swal.showLoading();

        }

    });

}

// ======================================================
// HIDE LOADING
// ======================================================

function hideLoading() {

    Swal.close();

}

// ======================================================
// RESET
// ======================================================

function resetForm() {

    currentData = null;

    txtKeyword.value = "";

    resultCard.style.display = "none";

    bpjsCard.style.display = "none";

    successCard.style.display = "none";

}

// ======================================================
// ERROR
// ======================================================

function showError(message) {

    resultCard.style.display = "none";

    Swal.fire({
        icon: "warning",
        title: "Pencarian Gagal",
        text: message,
        confirmButtonText: "OK",
        confirmButtonColor: "#0d6efd",
        allowOutsideClick: false
    });

}
// ======================================================
// FORMAT TANGGAL
// ======================================================

function formatTanggal(tanggal) {

    if (!tanggal) return "-";

    const d = new Date(tanggal);

    return d.toLocaleDateString("id-ID", {

        day: "2-digit",

        month: "long",

        year: "numeric"

    });

}

// ======================================================
// TAMPILKAN DATA PASIEN
// ======================================================

async function tampilkanData(data) {

    lblNomorRK.textContent = data.nomor_rencana_kontrol || "-";
    lblNama.textContent = data.nama_lengkap || "-";
    lblRM.textContent = data.no_rm || "-";
    lblNik.textContent = data.nomor_identitas || "-";
    lblPoli.textContent = data.ruangan || "-";
    lblDokter.textContent = data.dokter || "-";
    lblTanggal.textContent = formatTanggal(data.tanggal_kontrol);
    lblAntrian.textContent = data.nomor_antrian || "-";

    lblPenjamin.textContent = data.penjamin || "-";

    lblPenjamin.classList.remove(
        "badge-bpjs",
        "badge-umum",
        "badge-asuransi"
    );

    const penjamin = (data.cara_bayar || "").toUpperCase();

    if (penjamin.includes("BPJS")) {
        lblPenjamin.classList.add("badge-bpjs");
    } else if (penjamin.includes("UMUM")) {
        lblPenjamin.classList.add("badge-umum");
    } else {
        lblPenjamin.classList.add("badge-asuransi");
    }

    resultCard.style.display = "block";
    resultCard.classList.add("fade-enter");
    successCard.style.display = "none";

    if (penjamin.includes("BPJS")) {

        bpjsCard.style.display = "block";
        await loadBarcodeMJKN();

        btnLanjut.style.display = "none";

    } else {

        bpjsCard.style.display = "none";

        btnLanjut.style.display = "block";
        btnLanjut.textContent = "Check-In";

    }

    window.scrollTo({
        top: resultCard.offsetTop - 20,
        behavior: "smooth"
    });

}

// ======================================================
// LOAD AUTO CHARGE
// ======================================================
async function loadAutoCharge(ruanganId, caraBayarId) {

    if (!ruanganId || !caraBayarId) {

        window._AUTO_CHARGE_LIST = [];
        return [];

    }

    try {

        const response = await fetch(
            `/api/pendaftaran/pasien/auto_charge?ruangan_id=${ruanganId}&cara_bayar_id=${caraBayarId}`
        );

        if (!response.ok) {

            throw new Error("Gagal mengambil Auto Charge.");

        }

        const data = await response.json();

        window._AUTO_CHARGE_LIST = Array.isArray(data) ? data : [];

        console.log("AUTO CHARGE :", window._AUTO_CHARGE_LIST);

        return window._AUTO_CHARGE_LIST;

    }
    catch (err) {

        console.error("AUTO CHARGE ERROR :", err);

        window._AUTO_CHARGE_LIST = [];

        return [];

    }

}
// ======================================================
// RESET LABEL
// ======================================================

function resetLabel() {
    lblNomorRK.textContent = "-";
    lblNama.textContent = "-";
    lblRM.textContent = "-";
    lblNik.textContent = "-";
    lblPoli.textContent = "-";
    lblDokter.textContent = "-";
    lblTanggal.textContent = "-";
    lblAntrian.textContent = "-";
    lblPenjamin.textContent = "-";
    lblPenjamin.classList.remove(
        "badge-bpjs",
        "badge-umum",
        "badge-asuransi"
    );

}

// ======================================================
// UPDATE RESET FORM
// ======================================================

const _resetForm = resetForm;
resetForm = function () {
    currentData = null;
    txtKeyword.value = "";
    resetLabel();
    resultCard.style.display = "none";
    bpjsCard.style.display = "none";
    successCard.style.display = "none";
};

// ======================================================
// FOCUS KEMBALI SETELAH ERROR
// ======================================================
const _showError = showError;

showError = function (message) {

    Swal.fire({
        icon: "warning",
        title: "Pencarian Gagal",
        text: message,
        confirmButtonText: "OK",
        confirmButtonColor: "#0B6E99",
        allowOutsideClick: false
    }).then(() => {

        resetLabel();

        resultCard.style.display = "none";

        txtKeyword.focus();

        txtKeyword.select();

    });

};

// ======================================================
// PART 3
// LANJUTKAN KE VERIFIKASI
// ======================================================

bindButtonEvents();

function bindButtonEvents() {

    btnLanjut.addEventListener("click", lanjutkanCheckin);

    btnCetak.addEventListener("click", cetakBukti);

}

// ======================================================
// LANJUTKAN
// ======================================================

function lanjutkanCheckin() {

    if (!currentData) {

        showError("Data pasien belum tersedia.");
        return;

    }

    prosesCheckin();

}

// ======================================================
// PANEL BPJS
// ======================================================

async function tampilkanPanelBPJS() {

    resultCard.style.display = "none";

    bpjsCard.style.display = "block";

    successCard.style.display = "none";

    updateStatusBPJS("Menunggu Verifikasi...");

    await loadBarcodeMJKN();

}

// ======================================================
// STATUS BPJS
// ======================================================

function updateStatusBPJS(text) {

    const lbl = document.getElementById("bpjsStatus");

    lbl.textContent = text;

}

// ======================================================
// PROSES CHECKIN
// ======================================================
async function prosesCheckin() {

    if (!currentData) {

        Swal.fire({
            icon: "warning",
            title: "Peringatan",
            text: "Data pasien belum tersedia.",
            confirmButtonText: "OK"
        });

        return;

    }

    Swal.fire({

        title: "Mohon Tunggu",

        text: "Sedang melakukan Check-In...",

        allowOutsideClick: false,

        allowEscapeKey: false,

        showConfirmButton: false,

        didOpen: () => {

            Swal.showLoading();

        }

    });

    try {

        // =========================================
        // Tanggal Kunjungan
        // =========================================

        const now = new Date();

        const pad = n => String(n).padStart(2, "0");

        const tanggalKunjungan =
            `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;

        // =========================================
        // FormData
        // =========================================

        const fd = new FormData();

        Object.entries(currentData).forEach(([key, value]) => {

            if (value !== null && value !== undefined && value !== "") {

                fd.set(key, value);

            }

        });

        fd.set("tanggal_kunjungan", tanggalKunjungan);
        fd.set("umur", hitungUmur(currentData.tanggal_lahir));
        fd.set("kasuspenyakit_id", "1");

        if (currentData.rencana_kontrol_id) {
            fd.set("rencana_kontrol_id", currentData.rencana_kontrol_id);
        }

        if (currentData.antrian_id) {
            fd.set("antrian_id", currentData.antrian_id);
        }

        // =========================================
        // SIMPAN KUNJUNGAN
        // =========================================

        const response = await fetch(
            "/api/pendaftaran/pasien/kunjungan/save",
            {
                method: "POST",
                body: fd
            }
        );

        const result = await response.json();
        console.log(result);

        Swal.close();

        // =========================================
        // KUNJUNGAN AKTIF
        // =========================================

        if (result.status === "blocked") {

            Swal.fire({
                icon: "warning",
                title: "Kunjungan Masih Aktif",
                html: `
                    <b>No. Kunjungan :</b><br>${result.data.nomor_kunjungan}<br><br>
                    <b>Ruangan :</b><br>${result.data.ruangan_nama}<br><br>
                    Pasien masih memiliki kunjungan aktif.
                `,
                confirmButtonText: "OK"
            });

            return;

        }

        // =========================================
        // ERROR
        // =========================================

        if (!response.ok || result.status !== "success") {

            Swal.fire({
                icon: "error",
                title: "Check-In Gagal",
                text: result.message || "Terjadi kesalahan.",
                confirmButtonText: "OK"
            });

            return;

        }

        // =========================================
        // SUCCESS
        // =========================================

        currentData.kunjungan_id = result.kunjungan_id;
        currentData.nomor_kunjungan = result.nomor_kunjungan;
        currentData.nomor_antrian = result.nomor_antrian || currentData.nomor_antrian;
        currentData.tanggal_kunjungan = tanggalKunjungan.replace("T", " ") + ":00";

        // =========================================
        // AUTO CHARGE
        // =========================================

        if (window._AUTO_CHARGE_LIST?.length) {

            const tglTindakan =
                tanggalKunjungan.replace("T", " ") + ":00";

            const respTindakan = await fetch(
                "/api/klinik/tindakan/save",
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({

                        kunjungan_id: result.kunjungan_id,

                        tindakan: window._AUTO_CHARGE_LIST.map(t => ({

                            id: t.id,
                            kelas_pelayanan_id: t.kelas_pelayanan_id,
                            cara_bayar_id: currentData.cara_bayar_id,
                            penjamin_id: currentData.penjamin_id,
                            ruangan_id: currentData.ruangan_id,
                            instalasi_id: 1,
                            dokter_id: currentData.dokter_id,
                            qty: 1,
                            tanggal: tglTindakan

                        }))

                    })

                }
            );

            const resTindakan = await respTindakan.json();

            // =========================================
            // JURNAL PIUTANG
            // =========================================

            if (
                resTindakan.success &&
                Array.isArray(resTindakan.kunjungan_detail_ids)
            ) {

                for (const kdId of resTindakan.kunjungan_detail_ids) {

                    fetch(
                        "/api/akuntansi/jurnal/piutang",
                        {
                            method: "POST",
                            headers: {
                                "Content-Type": "application/json"
                            },
                            body: JSON.stringify({

                                source_table: "kunjungan_detail",
                                source_id: kdId,
                                created_by: "ANJUNGAN"

                            })

                        }
                    ).catch(err => {

                        console.warn(
                            "Gagal create jurnal:",
                            err
                        );

                    });

                }

            }

        }

        // =========================================
        // BERHASIL
        // =========================================

        checkinBerhasil();

    }
    catch (err) {

        Swal.close();

        console.error(err);

        Swal.fire({
            icon: "error",
            title: "Error",
            text: "Tidak dapat terhubung ke server.",
            confirmButtonText: "OK"
        });

    }

}
// ======================================================
// CHECKIN BERHASIL
// ======================================================

function checkinBerhasil() {

    resultCard.style.display = "none";

    bpjsCard.style.display = "none";

    successCard.style.display = "block";

}

// ======================================================
// CETAK
// ======================================================

function cetakBukti() {

    if (!currentData) return;

    document.getElementById("printNamaRS").textContent = namaRS.textContent;
    document.getElementById("printNama").textContent = currentData.nama_lengkap || "-";
    document.getElementById("printRM").textContent = currentData.no_rm || "-";
    document.getElementById("printPoli").textContent = currentData.ruangan || "-";
    document.getElementById("printDokter").textContent = currentData.dokter || "-";
    document.getElementById("printAntrian").textContent = currentData.nomor_antrian || "-";
    document.getElementById("printKunjungan").textContent = currentData.nomor_kunjungan || "-";
    document.getElementById("printTanggal").textContent =
    currentData.tanggal_kunjungan || "-";
    document.getElementById("printPenjamin").textContent = currentData.penjamin || "-";

    const printArea = document.getElementById("printArea");

    printArea.style.display = "block";

    setTimeout(() => {

        window.print();

        printArea.style.display = "none";

    }, 100);

}

async function cekRencanaKontrol() {

    if (!currentData?.pasien_id) return;

    const tanggalISO = currentData.tanggal_kunjungan
        ? currentData.tanggal_kunjungan.split("T")[0]
        : new Date().toISOString().split("T")[0];

    const resp = await fetch("/api/pendaftaran/pasien/cek_rk_by_pasien", {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            pasien_id: currentData.pasien_id,
            tanggal_kunjungan: tanggalISO
        })
    });

    const res = await resp.json();

    if (!res.has_rk) return;

    currentData.ruangan_id   = res.ruangan_id;
    currentData.dokter_id    = res.dokter_id;
    currentData.cara_bayar_id = res.cara_bayar_id;
    currentData.penjamin_id   = res.penjamin_id;

    currentData.is_rencana_kontrol = true;

    Swal.fire({
        icon: "info",
        title: "Menggunakan Rencana Kontrol",
        html: `
            No RK : <b>${res.nomor_rk}</b><br>
            Tanggal : ${res.tanggal_kontrol}
        `,
        timer: 2000,
        showConfirmButton: false
    });

}

/* ======================================================
   HITUNG UMUR
====================================================== */
function hitungUmur(tglLahir) {

    if (!tglLahir) return "";

    const lahir = new Date(tglLahir);

    if (isNaN(lahir.getTime())) return "";

    const now = new Date();

    let y = now.getFullYear() - lahir.getFullYear();
    let m = now.getMonth() - lahir.getMonth();
    let d = now.getDate() - lahir.getDate();

    if (d < 0) {
        m--;
        d += new Date(now.getFullYear(), now.getMonth(), 0).getDate();
    }

    if (m < 0) {
        y--;
        m += 12;
    }

    return `${y} tahun ${m} bulan ${d} hari`;

}

// ======================================================
// ESC
// ======================================================

document.addEventListener("keydown", function(e){

    if(e.key==="Escape"){

        resetForm();

        txtKeyword.focus();

    }

});

// ======================================================
// F2
// ======================================================

document.addEventListener("keydown", function(e){

    if(e.key==="F2"){

        e.preventDefault();

        txtKeyword.focus();

        txtKeyword.select();

    }

});

// ======================================================
// AUTO FOCUS
// ======================================================

window.addEventListener("click", function () {

    // Jika hasil pencarian sedang tampil,
    // jangan pindahkan fokus ke textbox
    if (resultCard.style.display !== "none") {
        return;
    }

    txtKeyword.focus();

});

async function loadBarcodeMJKN() {

    try {

        const response = await fetch("/api/admin/konfigurasi_bpjs/get");

        const result = await response.json();

        console.log(result);

        const img = document.getElementById("imgBarcodeMJKN");

        console.log(img);

        console.log(result.data.barcode_mjkn);

        img.src = result.data.barcode_mjkn;

        console.log(img.src);

    } catch (err) {

        console.error(err);

    }

}

// ======================================================
// DEBUG
// ======================================================

console.log("SmartHealth Anjungan Mandiri Loaded.");


// ======================================================
// KIOSK BERANDA, MOBILE JKN 3-STEP FLOW, MODE CHIPS & IDLE RESET
// ======================================================
(function initKioskUpgrade() {
    const homeSec = document.getElementById("kioskHomeSection");
    const mjknSec = document.getElementById("mjknSection");
    const searchCard = document.getElementById("searchCard");
    const btnHome = document.getElementById("btnKioskHome");
    const idlePill = document.getElementById("kioskIdlePill");
    const idleSecEl = document.getElementById("kioskIdleSec");

    if (!homeSec) return;

    let activeFlow = "HOME";
    let idleCounter = 60;
    let idleInterval = null;
    let mjknSelected = null;
    let mjknCheckedInData = null;

    function resetIdleTimer() {
        idleCounter = 60;
        if (idleSecEl) idleSecEl.textContent = "60";
    }

    function startIdleWatcher() {
        if (idleInterval) clearInterval(idleInterval);
        idleInterval = setInterval(() => {
            if (activeFlow === "HOME") {
                idlePill?.classList.add("hidden");
                return;
            }
            idlePill?.classList.remove("hidden");
            idleCounter -= 1;
            if (idleSecEl) idleSecEl.textContent = String(Math.max(0, idleCounter));
            if (idleCounter <= 0) {
                goHome();
            }
        }, 1000);
    }

    function goHome() {
        activeFlow = "HOME";
        homeSec.classList.remove("hidden");
        mjknSec?.classList.add("hidden");
        searchCard?.classList.add("hidden");
        if (resultCard) resultCard.style.display = "none";
        if (bpjsCard) bpjsCard.style.display = "none";
        if (successCard) successCard.style.display = "none";
        btnHome?.classList.add("hidden");
        idlePill?.classList.add("hidden");

        // Bersihkan input agar data pasien sebelumnya tidak tertinggal
        if (txtKeyword) txtKeyword.value = "";
        const mjIn = document.getElementById("mjknKeyword");
        if (mjIn) mjIn.value = "";
        mjknSelected = null;
        mjknCheckedInData = null;
        setMjknStep(1);
    }

    function openFlow(flow) {
        activeFlow = flow;
        homeSec.classList.add("hidden");
        btnHome?.classList.remove("hidden");
        resetIdleTimer();
        if (flow === "MJKN") {
            mjknSec?.classList.remove("hidden");
            searchCard?.classList.add("hidden");
            setMjknStep(1);
            document.getElementById("mjknKeyword")?.focus();
        } else if (flow === "KONTROL") {
            searchCard?.classList.remove("hidden");
            mjknSec?.classList.add("hidden");
            txtKeyword?.focus();
        }
    }

    function setMjknStep(step) {
        document.querySelectorAll(".mjkn-step").forEach(el => {
            el.classList.toggle("active", Number(el.dataset.step) === step);
        });
        [1, 2, 3].forEach(n => {
            document.getElementById(`mjknStep${n}`)?.classList.toggle("hidden", n !== step);
        });
    }

    // Build alphanumeric touch keypad for Mobile JKN
    function buildMjknKeypad() {
        const pad = document.getElementById("mjknKeypad");
        if (!pad) return;
        const keys = [
            "1", "2", "3", "4", "5", "6", "7", "8", "9", "0",
            "Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P",
            "A", "S", "D", "F", "G", "H", "J", "K", "L", "-",
            "Z", "X", "C", "V", "B", "N", "M"
        ];
        pad.innerHTML = keys.map(k => `<button type="button" class="mjkn-key" data-k="${k}">${k}</button>`).join("") +
            `<button type="button" class="mjkn-key key-back" data-act="back">⌫ Hapus</button>` +
            `<button type="button" class="mjkn-key key-clear" data-act="clear">C</button>`;

        pad.addEventListener("click", (e) => {
            const btn = e.target.closest(".mjkn-key");
            if (!btn) return;
            const inp = document.getElementById("mjknKeyword");
            if (!inp) return;
            resetIdleTimer();
            if (btn.dataset.act === "back") {
                inp.value = inp.value.slice(0, -1);
            } else if (btn.dataset.act === "clear") {
                inp.value = "";
            } else if (btn.dataset.k) {
                inp.value += btn.dataset.k;
            }
            inp.focus();
        });
    }

    async function checkBridgingStatus() {
        const pill = document.getElementById("kioskBridgingPill");
        if (!pill) return;
        try {
            const res = await fetch("/api/pendaftaran/anjungan_mandiri/bridging-status");
            const json = await res.json();
            if (json.ok) {
                pill.className = "kiosk-pill pill-ok";
                pill.textContent = "● Bridging Normal";
            } else {
                pill.className = "kiosk-pill pill-err";
                pill.textContent = `⚠ Gangguan Bridging (${json.recent_errors} error)`;
            }
        } catch {
            pill.className = "kiosk-pill pill-ok";
        }
    }

    async function cariReservasiMJKN() {
        const q = (document.getElementById("mjknKeyword")?.value || "").trim();
        if (!q) {
            alert("Masukkan Kode Booking Mobile JKN, NIK, atau No. RM terlebih dahulu.");
            return;
        }
        const btn = document.getElementById("btnCariMJKN");
        if (btn) { btn.disabled = true; btn.textContent = "Mencari..."; }
        try {
            const res = await fetch(`/api/pendaftaran/anjungan_mandiri/mjkn/cari?kode_booking=${encodeURIComponent(q)}`);
            const json = await res.json();
            if (!res.ok || !json.success) {
                alert(json.message || "Reservasi tidak ditemukan.");
                return;
            }
            mjknSelected = json.data;
            document.getElementById("mjknConfKode").textContent = mjknSelected.kode_booking || "-";
            document.getElementById("mjknConfStatus").textContent = mjknSelected.status_reservasi || "TERJADWAL";
            document.getElementById("mjknConfNama").textContent = mjknSelected.nama_tampil || "-";
            document.getElementById("mjknConfRM").textContent = mjknSelected.no_rm || "-";
            document.getElementById("mjknConfPoli").textContent = mjknSelected.poli || "-";
            document.getElementById("mjknConfDokter").textContent = mjknSelected.dokter || "-";
            document.getElementById("mjknConfJadwal").textContent = `${mjknSelected.tanggal || "-"} • ${mjknSelected.jam || "-"}`;
            document.getElementById("mjknConfPenjamin").textContent = mjknSelected.penjamin || "BPJS";
            setMjknStep(2);
        } catch (err) {
            console.error("cariReservasiMJKN error:", err);
            alert("Gagal menghubungi server.");
        } finally {
            if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa fa-search"></i> Cari Reservasi Mobile JKN'; }
        }
    }

    async function konfirmasiCheckinMJKN() {
        if (!mjknSelected) return;
        const btn = document.getElementById("btnMjknConfirm");
        if (btn) { btn.disabled = true; btn.textContent = "Memproses Check-in..."; }
        try {
            const res = await fetch("/api/pendaftaran/anjungan_mandiri/mjkn/checkin", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    kunjungan_id: mjknSelected.kunjungan_id,
                    rencana_kontrol_id: mjknSelected.rencana_kontrol_id,
                    kode_booking: mjknSelected.kode_booking,
                }),
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                alert(json.message || "Gagal melakukan check-in.");
                return;
            }
            mjknCheckedInData = json.data;
            document.getElementById("mjknDoneAntrian").textContent = mjknCheckedInData.nomor_antrian || "-";
            document.getElementById("mjknDonePoli").textContent = mjknCheckedInData.poli || "-";
            document.getElementById("mjknDoneDokter").textContent = mjknCheckedInData.dokter || "-";
            document.getElementById("mjknDoneNama").textContent = mjknCheckedInData.nama_tampil || "-";
            document.getElementById("mjknDoneRM").textContent = mjknCheckedInData.no_rm || "-";
            document.getElementById("mjknDoneKunjungan").textContent = mjknCheckedInData.nomor_kunjungan || "-";
            setMjknStep(3);
        } catch (err) {
            console.error("konfirmasiCheckinMJKN error:", err);
            alert("Gagal melakukan check-in.");
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = "✅ Konfirmasi Check-in"; }
        }
    }

    document.addEventListener("DOMContentLoaded", () => {
        buildMjknKeypad();
        checkBridgingStatus();
        startIdleWatcher();

        ["click", "keydown", "touchstart", "input"].forEach(evt => {
            document.addEventListener(evt, resetIdleTimer, { passive: true });
        });

        document.getElementById("btnFlowMJKN")?.addEventListener("click", () => openFlow("MJKN"));
        document.getElementById("btnFlowKontrol")?.addEventListener("click", () => openFlow("KONTROL"));
        btnHome?.addEventListener("click", goHome);

        // Mode chips pada Cari Jadwal Kontrol
        document.getElementById("kontrolModeChips")?.addEventListener("click", (e) => {
            const chip = e.target.closest(".kiosk-chip");
            if (!chip) return;
            document.querySelectorAll("#kontrolModeChips .kiosk-chip").forEach(c => c.classList.remove("active"));
            chip.classList.add("active");
            if (txtKeyword && chip.dataset.placeholder) {
                txtKeyword.placeholder = chip.dataset.placeholder;
            }
            if (chip.dataset.mode === "RK" && txtKeyword && txtKeyword.value === "") {
                txtKeyword.value = "RK-";
            }
            txtKeyword?.focus();
        });

        document.getElementById("btnCariMJKN")?.addEventListener("click", cariReservasiMJKN);
        document.getElementById("mjknKeyword")?.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
                e.preventDefault();
                cariReservasiMJKN();
            }
        });
        document.getElementById("btnMjknBack1")?.addEventListener("click", () => setMjknStep(1));
        document.getElementById("btnMjknConfirm")?.addEventListener("click", konfirmasiCheckinMJKN);
        document.getElementById("btnMjknFinish")?.addEventListener("click", goHome);
        document.getElementById("btnMjknPrint")?.addEventListener("click", () => {
            if (!mjknCheckedInData) return;
            document.getElementById("printNamaRS").textContent = document.getElementById("namaRS")?.textContent || "DSmartHealth";
            document.getElementById("printNama").textContent = mjknCheckedInData.nama_tampil || "-";
            document.getElementById("printRM").textContent = mjknCheckedInData.no_rm || "-";
            document.getElementById("printPoli").textContent = mjknCheckedInData.poli || "-";
            document.getElementById("printDokter").textContent = mjknCheckedInData.dokter || "-";
            document.getElementById("printAntrian").textContent = mjknCheckedInData.nomor_antrian || "-";
            document.getElementById("printKunjungan").textContent = mjknCheckedInData.nomor_kunjungan || "-";
            document.getElementById("printTanggal").textContent = new Date().toLocaleDateString("id-ID");
            document.getElementById("printPenjamin").textContent = "BPJS / Mobile JKN";
            window.print();
        });
    });
})();
