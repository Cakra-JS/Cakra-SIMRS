
/* ============================================================
   DSMARTHEALTH
   VERIFIKASI RENCANA OPERASI BEDAH CENTRAL

   File:
   ok_verifikasi_rencana_operasi.js

   Fitur:
   1. Ikon Verifikasi Rencana Operasi
   2. Popup Verifikasi
   3. Identitas Pasien
   4. Informasi Rencana Operasi
   5. Master Tindakan Bedah Central
   6. Komponen Tarif
   7. Persiapan Tim Operasi

   Catatan:
   - Belum melakukan penyimpanan verifikasi.
   - Tidak mengubah route order yang sudah berjalan.
============================================================ */


/* ============================================================
   KONFIGURASI
============================================================ */

const OK_VERIFIKASI_CONFIG = {

    API_RIWAYAT:"/api/soap/bedah-central/list",
    API_TARIF:"/api/klinik/tarif/bedah-central",
    API_DOKTER: "/api/admin/master_dokter/list",
    API_JOB_PETUGAS: "/api/ok/daftar-pasien/job-petugas",
    API_PEGAWAI: "/api/ok/daftar-pasien/pegawai",
    API_CEK_VERIFIKASI: "/api/ok/daftar-pasien/cek-verifikasi",
    API_DETAIL_VERIFIKASI: "/api/ok/daftar-pasien/detail-verifikasi"

};


/* ============================================================
   STATE
============================================================ */

const okVerifikasiState = {
    sudahOperasi: false,
    tindakanTerpilih: [],
    sedangMemuat: false,
    orderId: null,
    kunjunganId: null,
    dataOrder: null,
    dataPasien: null,
    dataTindakan: [],
    masterTindakan: [],
    komponenTarif: [],
    modalElement: null,
    daftarPegawai: [],
    masterJobPetugas: [],
    daftarPetugas: [],
    sudahVerifikasi: false,
    dataVerifikasi: null,
    dataDetailVerifikasi: null
};


/* ============================================================
   HELPER
============================================================ */

function okVerifikasiEscape(value) {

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


function okVerifikasiFormatAngka(value) {

    return Number(value || 0).toLocaleString("id-ID");

}


function okVerifikasiFormatRupiah(nilai) {
    const angka = Number(nilai || 0);

    return angka.toLocaleString("id-ID", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}


function okVerifikasiFormatTanggal(value) {

    if (!value) return "-";

    const tanggal = String(value);

    const cocok = tanggal.match(
        /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/
    );

    if (!cocok) return tanggal;

    const hasil = `${cocok[3]}/${cocok[2]}/${cocok[1]}`;

    if (cocok[4]) {
        return `${hasil} ${cocok[4]}:${cocok[5]}`;
    }

    return hasil;

}


function okVerifikasiPesan(message, type = "error") {

    if (typeof Swal !== "undefined") {

        Swal.fire({
            icon: type,
            title: type === "warning" ? "Perhatian" : "Informasi",
            text: message,
            confirmButtonColor: "#084772"
        });

    } else {

        alert(message);

    }

}


/* ============================================================
   INIT MODULE
============================================================ */

function initVerifikasiRencanaOperasiOk() {

    if (document.body.dataset.okVerifikasiInitialized === "1") {
        return;
    }

    document.body.dataset.okVerifikasiInitialized = "1";

    initEventVerifikasiRencanaOperasiOk();

    console.log(
        "[OK] Modul Verifikasi Rencana Operasi berhasil diinisialisasi"
    );

}


/* ============================================================
   EVENT DELEGATION IKON VERIFIKASI
============================================================ */


function initEventVerifikasiRencanaOperasiOk() {

    console.log("[OK VERIFIKASI] Event listener CAPTURE aktif");

    if (window.okVerifikasiClickInitialized) return;
    window.okVerifikasiClickInitialized = true;

    document.addEventListener("click", function (event) {

        const tombol = event.target.closest?.(
            ".btn-ok-verifikasi-rencana"
        );

        if (!tombol) return;

        console.log("[OK VERIFIKASI] TOMBOL DIKLIK");

        event.preventDefault();
        event.stopPropagation();

        const orderId = tombol.dataset.okId;
        const kunjunganId = tombol.dataset.kunjunganId;

        console.log("Order ID:", orderId);
        console.log("Kunjungan ID:", kunjunganId);

        if (!orderId || !kunjunganId) {
            okVerifikasiPesan(
                "ID rencana operasi atau kunjungan tidak ditemukan.",
                "warning"
            );
            return;
        }

        openVerifikasiRencanaOperasiOk(
            orderId,
            kunjunganId
        );

    }, true);
}



/* ============================================================
   RENDER IKON VERIFIKASI

   Panggil dari renderCardPasienOk(item).
============================================================ */

function renderIconVerifikasiRencanaOperasiOk(item) {

    const orderId =
        item.ok_rencana_operasi_id || "";

    const kunjunganId =
        item.kunjungan_id ||
        item.kunjungan?.kunjungan_id ||
        "";

    return `
        <button
            type="button"
            class="btn-ok-verifikasi-rencana"
            data-ok-id="${okVerifikasiEscape(orderId)}"
            data-kunjungan-id="${okVerifikasiEscape(kunjunganId)}"
            title="Verifikasi Rencana Operasi"
        >
            <span class="ok-verifikasi-button-icon">
                <i class="fas fa-clipboard-check"></i>
            </span>

            <span class="ok-verifikasi-button-text">
                Verifikasi Rencana Operasi
            </span>
        </button>
    `;

}


/* ============================================================
   BUKA POPUP VERIFIKASI
============================================================ */

async function openVerifikasiRencanaOperasiOk(
    orderId,
    kunjunganId
) {

    if (okVerifikasiState.sedangMemuat) return;

    okVerifikasiState.orderId = orderId;
    okVerifikasiState.kunjunganId = kunjunganId;

    okVerifikasiState.dataOrder = null;
    okVerifikasiState.dataTindakan = [];
    okVerifikasiState.masterTindakan = [];
    okVerifikasiState.komponenTarif = [];
    okVerifikasiState.sudahVerifikasi = false;
    okVerifikasiState.dataVerifikasi = null;
    okVerifikasiState.dataDetailVerifikasi = null;
    okVerifikasiState.daftarPetugas = [];
    okVerifikasiState.sudahOperasi = false;

    renderPopupVerifikasiRencanaOperasiOk();

    tampilkanLoadingVerifikasiOk();

    await loadDataVerifikasiRencanaOperasiOk(
        orderId,
        kunjunganId
    );

}

function renderFooterVerifikasiRencanaOperasiOk() {
    const footer = document.querySelector(
        "#modalVerifikasiRencanaOperasiOk .ok-verifikasi-footer-actions"
    );

    if (!footer) return;

    // Jika pasien sudah menjalani operasi
    if (okVerifikasiState.sudahOperasi) {
        footer.innerHTML = `
            <div class="ok-verifikasi-footer-locked-message">
                <i class="fas fa-lock"></i>
                <span>
                    Data tidak bisa di-update karena pasien sudah melakukan operasi.
                </span>
            </div>

            <button
                type="button"
                class="ok-verifikasi-btn-secondary"
                onclick="tutupPopupVerifikasiRencanaOperasiOk()"
            >
                Tutup
            </button>
        `;

        return;
    }

    // KONDISI LAMA: SUDAH / BELUM VERIFIKASI
    footer.innerHTML = `
        ${
            okVerifikasiState.sudahVerifikasi
                ? `
                    <button
                        type="button"
                        class="ok-verifikasi-btn-simpan"
                        onclick="updateVerifikasiRencanaOperasiOk()"
                    >
                        <i class="fas fa-save"></i>
                        Update Verifikasi
                    </button>
                `
                : `
                    <button
                        type="button"
                        class="ok-verifikasi-btn-simpan"
                        onclick="simpanVerifikasiRencanaOperasiOk()"
                    >
                        <i class="fas fa-save"></i>
                        Simpan Verifikasi
                    </button>
                `
        }

        <button
            type="button"
            class="ok-verifikasi-btn-secondary"
            onclick="tutupPopupVerifikasiRencanaOperasiOk()"
        >
            Tutup
        </button>
    `;
}

// =========================================================
// KUNCI SELURUH ISIAN JIKA PASIEN SUDAH OPERASI
// =========================================================
function kunciFormVerifikasiRencanaOperasiOk() {

    if (!okVerifikasiState.sudahOperasi) return;

    const content = document.getElementById("okVerifikasiContent");

    if (!content) return;

    // Nonaktifkan seluruh kontrol dalam popup
    content.querySelectorAll(
        "input, select, textarea, button"
    ).forEach(function (element) {

        element.disabled = true;
        element.setAttribute("aria-disabled", "true");

    });

    // Tutup dropdown autocomplete jika masih terbuka
    content.querySelectorAll(
        ".ok-verifikasi-dokter-dropdown, .ok-verifikasi-pegawai-dropdown"
    ).forEach(function (dropdown) {

        dropdown.style.display = "none";

    });

    content.classList.add("ok-verifikasi-form-locked");
}
/* ============================================================
   RENDER MODAL
============================================================ */
function renderPopupVerifikasiRencanaOperasiOk() {
    tutupPopupVerifikasiRencanaOperasiOk();

    const modal = document.createElement("div");
    modal.id = "modalVerifikasiRencanaOperasiOk";
    modal.className = "ok-verifikasi-modal-overlay";

    modal.innerHTML = `
        <div class="ok-verifikasi-modal">

            <!-- HEADER -->
            <div class="ok-verifikasi-header">
                <div class="ok-verifikasi-header-title">
                    <div class="ok-verifikasi-header-icon">
                        <i class="fas fa-clipboard-check"></i>
                    </div>
                    <div>
                        <h3>Verifikasi Rencana Operasi</h3>
                        <span>Pemeriksaan dan persiapan pelaksanaan operasi</span>
                    </div>
                </div>

                

                <button
                    type="button"
                    class="ok-verifikasi-close"
                    onclick="tutupPopupVerifikasiRencanaOperasiOk()"
                >
                    <i class="fas fa-times"></i>
                </button>
            </div>

            <!-- BODY -->
            
            <div id="okVerifikasiContent" style="display:none;">
            
                <!-- DATA RENCANA OPERASI -->
                <section class="ok-verifikasi-section">
                    <div class="ok-verifikasi-section-header">
                        <i class="fas fa-calendar-check"></i>
                        Data Rencana Operasi
                    </div>
                    <div id="okVerifikasiDataOrder" class="ok-verifikasi-data-grid"></div>
                </section>
            
            
                <!-- MASTER TINDAKAN -->
                <section class="ok-verifikasi-section">
                    <div class="ok-verifikasi-section-header">
                        <i class="fas fa-procedures"></i>
                        Daftar Tindakan Operasi
                    </div>
                    <div class="ok-verifikasi-search">
                        <div class="ok-verifikasi-search-input">
                            <i class="fas fa-search"></i>
                            <input
                                type="text"
                                id="okVerifikasiCariTindakan"
                                placeholder="Cari tindakan operasi..."
                                autocomplete="off"
                            >
                        </div>
                        <button
                            type="button"
                            class="ok-verifikasi-btn-refresh"
                            id="btnOkVerifikasiRefreshTindakan"
                            title="Muat ulang tindakan"
                        >
                            <i class="fas fa-sync-alt"></i>
                        </button>
                    </div>
                    <div
                        id="okVerifikasiMasterTindakan"
                        class="ok-verifikasi-master-container"
                    ></div>
                </section>
            
                <!-- DETAIL TINDAKAN ORDER -->
                <section class="ok-verifikasi-section">
                    <div class="ok-verifikasi-section-header">
                        <i class="fas fa-list-check"></i>
                        Tindakan dalam Rencana Operasi
                    </div>
                    <div class="ok-verifikasi-table-wrapper">
                        <table class="ok-verifikasi-table">
                            <thead>
                                <tr>
                                    <th width="50">No.</th>
                                    <th>Nama Tindakan</th>
                                    <th width="100">Qty</th>
                                    <th width="150">Tarif</th>
                                    <th width="150">Subtotal</th>
                                </tr>
                            </thead>
                            <tbody id="okVerifikasiDetailTindakan">
                                <tr>
                                    <td colspan="5" class="text-center">
                                        Belum ada data tindakan
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </section>
            
                <!-- KOMPONEN TARIF DAN TIM OPERASI -->
                <section class="ok-verifikasi-section">
                    <div class="ok-verifikasi-section-header">
                        <i class="fas fa-user-md"></i>
                        Komponen Tarif dan Tim Operasi
                    </div>
                    <div class="ok-verifikasi-info">
                        Daftar petugas mengikuti komponen tarif yang
                        tersimpan pada saat order operasi dibuat.
                    </div>
                    <div
                        id="okVerifikasiKomponenPetugas"
                        class="ok-verifikasi-komponen-grid"
                    >
                        <div class="ok-verifikasi-empty">
                            Komponen tarif belum tersedia.
                        </div>
                    </div>
                </section>
            
                
                <!-- PERSIAPAN OPERASI -->
                <section class="ok-verifikasi-section">
                    <div class="ok-verifikasi-section-header">
                        <i class="fas fa-user-nurse"></i>
                        Persiapan Operasi
                    </div>

                    <!-- FORM TAMBAH PETUGAS -->
                    <div class="ok-verifikasi-petugas-form">
                        <div class="ok-verifikasi-form-group">
                            <label for="okVerifikasiPilihPegawai">Pegawai</label>
                            <input
                                type="text"
                                id="okVerifikasiPilihPegawai"
                                placeholder="Cari nama pegawai..."
                                autocomplete="off"
                            >
                            <input type="hidden" id="okVerifikasiPegawaiId">
                        </div>

                        <div class="ok-verifikasi-form-group">
                            <label for="okVerifikasiPilihJob">Job / Peran</label>
                            <select id="okVerifikasiPilihJob">
                                <option value="">Memuat job petugas...</option>
                            </select>
                        </div>

                        <div class="ok-verifikasi-petugas-action">
                            <button
                                type="button"
                                id="btnTambahPetugasVerifikasiOk"
                                class="ok-verifikasi-btn-tambah-petugas"
                                onclick="tambahPetugasVerifikasiOk()"
                            >
                                <i class="fas fa-plus"></i>
                                Tambah Petugas
                            </button>
                        </div>
                    </div>

                    <!-- DAFTAR PETUGAS -->
                    <div class="ok-verifikasi-petugas-list-wrapper">
                        <div class="ok-verifikasi-petugas-list-header">
                            <strong>Daftar Petugas Operasi</strong>
                            <span id="okVerifikasiJumlahPetugas">0 Petugas</span>
                        </div>

                        <div class="table-responsive">
                            <table class="ok-verifikasi-petugas-table">
                                <thead>
                                    <tr>
                                        <th width="50">No.</th>
                                        <th>Nama Pegawai</th>
                                        <th>Job / Peran</th>
                                        <th width="90">Aksi</th>
                                    </tr>
                                </thead>
                                <tbody id="okVerifikasiDaftarPetugas">
                                    <tr>
                                        <td colspan="4" class="text-center">
                                            Belum ada petugas yang ditambahkan.
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <!-- KETERANGAN RENCANA -->
                    <div class="ok-verifikasi-form-group full-width ok-verifikasi-keterangan">
                        <label for="okVerifikasiKeteranganRencana">
                            Keterangan Rencana
                        </label>
                        <textarea
                            id="okVerifikasiKeteranganRencana"
                            rows="3"
                            placeholder="Masukkan keterangan rencana operasi..."
                        ></textarea>
                    </div>
                </section>

            </div>


            <!-- FOOTER -->
            <div class="ok-verifikasi-footer">
                <div class="ok-verifikasi-footer-info">
                    <i class="fas fa-info-circle"></i>
                    Verifikasi rencana operasi
                </div>

                <div class="ok-verifikasi-footer-actions"></div>
            </div>

        </div>
    `;

    document.body.appendChild(modal);
    okVerifikasiState.modalElement = modal;
    document.body.style.overflow = "hidden";

    initEventPopupVerifikasiOk();
}



/* ============================================================
   EVENT DALAM POPUP
============================================================ */

function initEventPopupVerifikasiOk() {

    const pencarian = document.getElementById(
        "okVerifikasiCariTindakan"
    );

    const refresh = document.getElementById(
        "btnOkVerifikasiRefreshTindakan"
    );

    if (pencarian) {

        pencarian.addEventListener("input", function () {

            renderMasterTindakanVerifikasiOk(
                this.value
            );

        });

    }

    if (refresh) {

        refresh.addEventListener("click", function () {

            loadMasterTindakanVerifikasiOk(
                okVerifikasiState.kunjunganId
            );

        });

    }

}


/* ============================================================
   TUTUP POPUP
============================================================ */

function tutupPopupVerifikasiRencanaOperasiOk() {

    const modal = document.getElementById(
        "modalVerifikasiRencanaOperasiOk"
    );

    if (modal) {
        modal.remove();
    }

    document.body.style.overflow = "";

    okVerifikasiState.modalElement = null;

}


/* ============================================================
   LOADING POPUP
============================================================ */

function tampilkanLoadingVerifikasiOk() {

    const loading = document.getElementById(
        "okVerifikasiLoading"
    );

    const content = document.getElementById(
        "okVerifikasiContent"
    );

    if (loading) loading.style.display = "flex";

    if (content) content.style.display = "none";

}


/* ============================================================
   LOAD DATA ORDER
   MENGGUNAKAN ROUTE RIWAYAT YANG SUDAH ADA
============================================================ */


async function loadDataVerifikasiRencanaOperasiOk(orderId, kunjunganId) {
    okVerifikasiState.sedangMemuat = true;

    try {
        // ========================================================
        // 1. AMBIL DATA RIWAYAT RENCANA OPERASI
        // ========================================================
        console.log(
            "[OK VERIFIKASI] Memanggil API RIWAYAT:",
            `${OK_VERIFIKASI_CONFIG.API_RIWAYAT}/${kunjunganId}`
        );

        const response = await fetch(
            `${OK_VERIFIKASI_CONFIG.API_RIWAYAT}/${encodeURIComponent(kunjunganId)}`,
            {
                method: "GET",
                headers: {
                    "Accept": "application/json"
                },
                credentials: "same-origin"
            }
        );

        const result = await response.json();

        if (!response.ok || result.success !== true) {
            throw new Error(
                result.msg || "Gagal mengambil data rencana operasi."
            );
        }

        const daftarOrder = result.data || [];

        const order = daftarOrder.find(function (item) {
            return String(item.ok_rencana_operasi_id) === String(orderId);
        });

        if (!order) {
            throw new Error("Data rencana operasi tidak ditemukan.");
        }

        console.log("[DATA ORDER]", order);
        console.log("[DOKTER PERUJUK]", order.dokter_id, order.dokter_nama);
        console.log("[KELAS PELAYANAN]", order.kelas_pelayanan_id, order.kelas_pelayanan_nama);

        okVerifikasiState.dataOrder = order;
        okVerifikasiState.dataTindakan = order.detail || [];

        // ========================================================
        // 2. CEK STATUS VERIFIKASI
        // ========================================================
        console.log(
            "[OK VERIFIKASI] Memeriksa status verifikasi:",
            orderId
        );

        const responseCek = await fetch(
            `${OK_VERIFIKASI_CONFIG.API_CEK_VERIFIKASI}/${encodeURIComponent(orderId)}`,
            {
                method: "GET",
                headers: {
                    "Accept": "application/json"
                },
                credentials: "same-origin"
            }
        );

        const resultCek = await responseCek.json();

        if (!responseCek.ok || resultCek.success !== true) {
            throw new Error(
                resultCek.message || "Gagal memeriksa status verifikasi."
            );
        }

        okVerifikasiState.sudahVerifikasi =
            resultCek.sudah_verifikasi === true;

        // TAMBAHAN: STATUS OPERASI
        okVerifikasiState.sudahOperasi =
            resultCek.sudah_operasi === true;

        renderFooterVerifikasiRencanaOperasiOk();

        okVerifikasiState.dataVerifikasi =
            resultCek.data?.verifikasi || null;

        console.log(
            "[OK VERIFIKASI] Status:",
            okVerifikasiState.sudahVerifikasi
                ? "SUDAH VERIFIKASI"
                : "BELUM VERIFIKASI"
        );

        console.log(
            "[OK VERIFIKASI] Sudah operasi:",
            okVerifikasiState.sudahOperasi
        );

        console.log(
            "[DATA VERIFIKASI]",
            okVerifikasiState.dataVerifikasi
        );

        // ========================================================
        // 3. AMBIL DETAIL TRANSAKSI JIKA SUDAH VERIFIKASI
        // ========================================================
        okVerifikasiState.dataDetailVerifikasi = null;

        if (okVerifikasiState.sudahVerifikasi) {
            await loadDetailVerifikasiRencanaOperasiOk(orderId);
        }

        // ========================================================
        // 3A. SIAPKAN DATA PETUGAS HASIL VERIFIKASI
        // ========================================================
        if (okVerifikasiState.sudahVerifikasi) {
            okVerifikasiState.daftarPetugas = (
                okVerifikasiState.dataDetailVerifikasi?.petugas || []
            ).map(function (item) {
                return {
                    ok_verifikasi_petugas_id: item.ok_verifikasi_petugas_id,
                    pegawai_id: item.pegawai_id,
                    nama_lengkap: item.nama_lengkap,
                    job_petugas_id: item.job_petugas_id,
                    job_petugas_nama: item.job_petugas_nama
                };
            });

            console.log(
                "[OK VERIFIKASI] Petugas hasil load:",
                okVerifikasiState.daftarPetugas
            );
        }

        const inputKeterangan = document.getElementById(
            "okVerifikasiKeteranganRencana"
        );

        if (inputKeterangan) {
            inputKeterangan.value = okVerifikasiState.sudahVerifikasi
                ? (
                    okVerifikasiState.dataDetailVerifikasi
                        ?.verifikasi?.keterangan || ""
                )
                : "";
        }

        // ========================================================
        // 4. AMBIL TINDAKAN_ID
        // ========================================================
        const sumberTindakan = okVerifikasiState.sudahVerifikasi
            ? (okVerifikasiState.dataDetailVerifikasi?.tindakan || [])
            : (order.detail || []);

        okVerifikasiState.tindakanTerpilih = sumberTindakan.map(function (item) {
            return String(item.tindakan_id);
        });

        console.log(
            "[OK VERIFIKASI] Tindakan terpilih:",
            okVerifikasiState.tindakanTerpilih
        );

        // ========================================================
        // 5. TAMPILKAN DATA ORDER
        // ========================================================
        renderDataOrderVerifikasiOk(order);

        // ========================================================
        // 6. LOAD MASTER TINDAKAN
        // ========================================================
        await loadMasterTindakanVerifikasiOk(kunjunganId);

        // ========================================================
        // 7. TAMPILKAN DETAIL TINDAKAN TERPILIH
        // ========================================================
        renderDetailTindakanTerpilihVerifikasiOk();

        // ========================================================
        // 8. TAMPILKAN KOMPONEN JASA DOKTER
        // ========================================================
        renderKomponenPetugasVerifikasiOk(order.detail || []);

        // ========================================================
        // 9. LOAD MASTER DOKTER
        // ========================================================
        await loadDokterVerifikasiOk();

        // ========================================================
        // 10. LOAD MASTER PEGAWAI DAN JOB PETUGAS
        // ========================================================
        await loadMasterPersiapanOperasiVerifikasiOk();

        initAutocompletePegawaiVerifikasiOk();

        // ========================================================
        // 11. RENDER DAFTAR PETUGAS AWAL
        // ========================================================
        renderDaftarPetugasVerifikasiOk();

        // ========================================================
        // 12. TAMPILKAN KOMPONEN JASA DOKTER
        // ========================================================
        renderKomponenPetugasVerifikasiOk(order.detail || []);

        initAutocompleteDokterVerifikasiOk();

        // ========================================================
        // 13. TAMPILKAN CONTENT POPUP
        // ========================================================
        const loading = document.getElementById("okVerifikasiLoading");
        const content = document.getElementById("okVerifikasiContent");
            
        if (loading) loading.style.display = "none";
        if (content) content.style.display = "block";
            
        // ========================================================
        // 14. KUNCI FORM JIKA PASIEN SUDAH MELAKUKAN OPERASI
        // ========================================================
        if (okVerifikasiState.sudahOperasi) {
            kunciFormVerifikasiRencanaOperasiOk();
        }
        
        // Render ulang footer sesuai status operasi
        renderFooterVerifikasiRencanaOperasiOk();
        
        } catch (error) {
            console.error(
                "[OK VERIFIKASI] Gagal memuat data:",
                error
            );
        
            const loading = document.getElementById("okVerifikasiLoading");
        
            if (loading) {
                loading.innerHTML = `
                    <i class="fas fa-exclamation-circle"></i>
                    <span>${okVerifikasiEscape(error.message)}</span>
                    <button
                        type="button"
                        onclick="loadDataVerifikasiRencanaOperasiOk(
                            '${okVerifikasiEscape(orderId)}',
                            '${okVerifikasiEscape(kunjunganId)}'
                        )"
                    >
                        Coba Lagi
                    </button>
                `;
            }
        } finally {
            okVerifikasiState.sedangMemuat = false;
        }
}




/* ============================================================
   RENDER DATA ORDER
============================================================ */

function renderDataOrderVerifikasiOk(order) {
    const container = document.getElementById("okVerifikasiDataOrder");
    if (!container) return;

    const data = [
        { label: "Nomor Rencana", value: order.ok_nomor_rencana },
        { label: "Tanggal Rencana", value: okVerifikasiFormatTanggal(order.tanggal_rencana_operasi) },
        { label: "Tanggal Order", value: okVerifikasiFormatTanggal(order.tanggal_order) },
        { label: "Ruangan", value: order.ruangan_nama },
        { label: "Status", value: order.status },
        { label: "Total Operasi", value: okVerifikasiFormatRupiah(order.total_operasi) },
        { label: "Kasus Penyakit", value: order.kasuspenyakit_nama },
        { label: "Kelas Pelayanan", value: order.kelas_pelayanan_nama },
        { label: "Dokter Perujuk", value: order.dokter_nama }
    ];

    container.innerHTML = data.map(function(item) {
        return `
            <div class="ok-verifikasi-data-item">
                <span>${okVerifikasiEscape(item.label)}</span>
                <strong>${okVerifikasiEscape(item.value || "-")}</strong>
            </div>
        `;
    }).join("");
}



/* ============================================================
   RENDER DETAIL TINDAKAN YANG SUDAH DIORDER
============================================================ */

function renderDetailTindakanVerifikasiOk(detail) {

    const container = document.getElementById(
        "okVerifikasiDetailTindakan"
    );

    if (!container) return;

    if (!Array.isArray(detail) || detail.length === 0) {

        container.innerHTML = `
            <tr>
                <td colspan="5" class="text-center">
                    Belum ada tindakan operasi.
                </td>
            </tr>
        `;

        return;

    }

    container.innerHTML = detail.map(function (item, index) {

        const nama = item.nama_operasi ||
            `Tindakan ID ${item.tindakan_id || "-"}`;

        const qty = Number(item.qty || 0);

        const harga = Number(item.harga_satuan || 0);

        const subtotal = Number(item.subtotal || 0);

        return `
            <tr>

                <td>${index + 1}</td>

                <td>
                    <strong>
                        ${okVerifikasiEscape(nama)}
                    </strong>
                </td>

                <td>${okVerifikasiFormatAngka(qty)}</td>

                <td>${okVerifikasiFormatRupiah(harga)}</td>

                <td>
                    <strong>
                        ${okVerifikasiFormatRupiah(subtotal)}
                    </strong>
                </td>

            </tr>
        `;

    }).join("");

}


/* ============================================================
   LOAD MASTER TINDAKAN BEDAH CENTRAL
   ROUTE:
   /api/klinik/tarif/bedah-central
============================================================ */

async function loadMasterTindakanVerifikasiOk(kunjunganId) {

    const container = document.getElementById(
        "okVerifikasiMasterTindakan"
    );

    if (container) {

        container.innerHTML = `
            <div class="ok-verifikasi-empty">
                <i class="fas fa-spinner fa-spin"></i>
                Memuat master tindakan...
            </div>
        `;

    }

    try {

        const params = new URLSearchParams({
            kunjungan_id: kunjunganId,
            q: ""
        });

        const response = await fetch(
            `${OK_VERIFIKASI_CONFIG.API_TARIF}?${params.toString()}`,
            {
                method: "GET",
                headers: {
                    "Accept": "application/json"
                },
                credentials: "same-origin"
            }
        );

        if (!response.ok) {

            throw new Error(
                "Gagal mengambil master tindakan Bedah Central."
            );

        }

        const result = await response.json();

        okVerifikasiState.masterTindakan =
            Array.isArray(result) ? result : [];

        renderMasterTindakanVerifikasiOk("");

    } catch (error) {

        console.error(
            "[OK VERIFIKASI] Master tindakan:",
            error
        );

        if (container) {

            container.innerHTML = `
                <div class="ok-verifikasi-empty ok-verifikasi-error">
                    <i class="fas fa-exclamation-circle"></i>
                    ${okVerifikasiEscape(error.message)}
                </div>
            `;

        }

    }

}


/* ============================================================
   RENDER MASTER TINDAKAN BERDASARKAN KEGIATAN
============================================================ */


function renderMasterTindakanVerifikasiOk(keyword = "") {

    const container = document.getElementById(
        "okVerifikasiMasterTindakan"
    );

    if (!container) return;

    const daftar = okVerifikasiState.masterTindakan || [];

    const terpilih = okVerifikasiState.tindakanTerpilih || [];

    const cari = String(keyword || "").toLowerCase().trim();

    const hasil = daftar.map(function (kelompok) {

        const tindakan = (kelompok.tindakan || []).filter(
            function (item) {

                const teks = [
                    item.nama_operasi,
                    item.tindakan_nama,
                    kelompok.nama_kegiatan
                ].join(" ").toLowerCase();

                return !cari || teks.includes(cari);

            }
        );

        return {
            ...kelompok,
            tindakan: tindakan
        };

    }).filter(function (kelompok) {

        return kelompok.tindakan.length > 0;

    });

    if (hasil.length === 0) {

        container.innerHTML = `
            <div class="ok-verifikasi-empty">
                <i class="fas fa-search"></i>
                Tindakan tidak ditemukan.
            </div>
        `;

        return;

    }

    container.innerHTML = hasil.map(function (kelompok) {

        return `

            <div class="ok-verifikasi-kelompok">

                <div class="ok-verifikasi-kelompok-header">

                    <i class="fas fa-folder-open"></i>

                    ${okVerifikasiEscape(
                        kelompok.nama_kegiatan || "Kegiatan Operasi"
                    )}

                </div>

                <div class="ok-verifikasi-tindakan-list">

                    ${kelompok.tindakan.map(function (item) {

                        const tindakanId = String(
                            item.tindakan_id || ""
                        );

                        const sudahDipilih = terpilih.includes(tindakanId);

                        return `

                            <label class="ok-verifikasi-tindakan-item">

                                <div class="ok-verifikasi-tindakan-info">

                                    <input
                                        type="checkbox"
                                        class="ok-verifikasi-checkbox-tindakan"
                                        data-tindakan-id="${okVerifikasiEscape(tindakanId)}"
                                        onchange="ubahPilihanTindakanVerifikasiOk(this)"
                                        ${sudahDipilih ? "checked" : ""}
                                    >

                                    <div>

                                        <strong>
                                            ${okVerifikasiEscape(
                                                item.nama_operasi || "-"
                                            )}
                                        </strong>

                                        <span>
                                            ${okVerifikasiEscape(
                                                item.tindakan_nama || ""
                                            )}
                                        </span>

                                    </div>

                                </div>

                                <div class="ok-verifikasi-tindakan-tarif">

                                    ${okVerifikasiFormatRupiah(
                                        item.tarif || 0
                                    )}

                                </div>

                            </label>

                        `;

                    }).join("")}

                </div>

            </div>

        `;

    }).join("");

}

/* ============================================================
   CHECKBOX TINDAKAN - HANYA BOLEH PILIH SATU
============================================================ */
function ubahPilihanTindakanVerifikasiOk(checkbox) {
    const tindakanId = String(checkbox.dataset.tindakanId || "");
    if (!tindakanId) return;

    if (checkbox.checked) {
        okVerifikasiState.tindakanTerpilih = [tindakanId];

        document.querySelectorAll(".ok-verifikasi-checkbox-tindakan").forEach(function (item) {
            if (item !== checkbox) item.checked = false;
        });
    } else {
        okVerifikasiState.tindakanTerpilih = [];
    }

    // UPDATE TABEL TINDAKAN
    renderDetailTindakanTerpilihVerifikasiOk();

    // UPDATE KOMPONEN JASA DOKTER
    renderKomponenPetugasVerifikasiOk(okVerifikasiState.dataTindakan);
    // AKTIFKAN ULANG AUTOCOMPLETE SETELAH KOMPONEN DIRENDER
    initAutocompleteDokterVerifikasiOk();

    console.log(
        "[OK VERIFIKASI] Tindakan terpilih:",
        okVerifikasiState.tindakanTerpilih
    );
}


/* ============================================================
   KOMPONEN TARIF DAN TIM OPERASI

   Data sumber:
   ok_rencana_operasi_detail_komponen

   Route GET riwayat yang sekarang belum mengirim komponen.
   Fungsi ini sudah disiapkan untuk membaca data komponen
   apabila route nantinya mengembalikan properti komponen.
============================================================ */


function renderKomponenPetugasVerifikasiOk(detail) {
    const container = document.getElementById("okVerifikasiKomponenPetugas");
    if (!container) return;

    // ========================================================
    // JIKA SUDAH DIVERIFIKASI
    // Gunakan data dari tabel verifikasi
    // ========================================================
    if (okVerifikasiState.sudahVerifikasi) {
        const daftarTindakan =
            okVerifikasiState.dataDetailVerifikasi?.tindakan || [];

        const semuaKomponen = [];

        daftarTindakan.forEach(function (item) {
            (item.komponen || []).forEach(function (komp) {

                // Tampilkan hanya komponen Jasa Dokter
                if (!komp.dokter_id) return;

                semuaKomponen.push({
                    // ID transaksi verifikasi
                    ok_verifikasi_tindakan_id:
                        item.ok_verifikasi_tindakan_id,

                    ok_verifikasi_komponen_id:
                        komp.ok_verifikasi_komponen_id,

                    // ID detail rencana operasi
                    detail_id: item.ok_rencana_operasi_detail_id,

                    // Data tindakan
                    tindakan_id: item.tindakan_id,
                    tindakan: item.nama_tindakan,

                    // ID master komponen tarif
                    tarif_komponen_id: komp.tarif_komponen_id,
                    komponen_id: komp.tarif_komponen_id,

                    nama: komp.nama_komponen,
                    jumlah: komp.subtotal,

                    // Dokter
                    dokter_id: komp.dokter_id
                });
            });
        });

        okVerifikasiState.komponenTarif = semuaKomponen;

        if (semuaKomponen.length === 0) {
            container.innerHTML = `
                <div class="ok-verifikasi-empty">
                    Tidak ada komponen Jasa Dokter yang tersimpan.
                </div>
            `;
            return;
        }

        container.innerHTML = semuaKomponen.map(function (item, index) {
            const dokter = (daftarDokterVerifikasiOk || []).find(function (d) {
                return String(d.dokter_id) === String(item.dokter_id);
            });

            return `
                <div class="ok-verifikasi-komponen-card">
                    <div class="ok-verifikasi-komponen-icon">
                        <i class="fas fa-user-md"></i>
                    </div>

                    <div class="ok-verifikasi-komponen-content">
                        <strong>${okVerifikasiEscape(item.nama)}</strong>
                        <span>${okVerifikasiEscape(item.tindakan)}</span>

                        <label>Dokter Penanggung Jawab</label>

                        <input
                            type="text"
                            class="ok-verifikasi-petugas-input"
                            data-komponen-index="${index}"
                            data-komponen-id="${item.tarif_komponen_id}"
                            data-verifikasi-tindakan-id="${item.ok_verifikasi_tindakan_id}"
                            data-verifikasi-komponen-id="${item.ok_verifikasi_komponen_id}"
                            data-dokter-id="${item.dokter_id}"
                            value="${okVerifikasiEscape(
                                dokter
                                    ? formatNamaDokterVerifikasiOk(dokter)
                                    : "Dokter ID " + item.dokter_id
                            )}"
                            autocomplete="off"

                        >
                    </div>
                </div>
            `;
        }).join("");

        return;
    }

    // ========================================================
    // TAMPILAN LAMA UNTUK YANG BELUM DIVERIFIKASI
    // Jangan ubah alur POST pertama
    // ========================================================
    const terpilih = okVerifikasiState.tindakanTerpilih || [];
    const semuaKomponen = [];

    const detailTerpilih = (detail || []).filter(function (item) {
        return terpilih.includes(String(item.tindakan_id));
    });

    detailTerpilih.forEach(function (item) {
        const komponen = item.komponen || item.komponen_tarif || [];

        komponen.forEach(function (komp) {
            if (komp.is_jasa_dokter !== true) return;

            semuaKomponen.push({
                detail_id: item.ok_rencana_operasi_detail_id,
                tindakan_id: item.tindakan_id,
                tindakan: item.nama_operasi,
                komponen_id: komp.komponen_id || komp.tarif_komponen_id,
                nama: komp.nama || komp.nama_komponen,
                jumlah: komp.jumlah || komp.subtotal || 0,
                is_jasa_dokter: true
            });
        });
    });

    okVerifikasiState.komponenTarif = semuaKomponen;

    if (semuaKomponen.length === 0) {
        container.innerHTML = `
            <div class="ok-verifikasi-empty">
                <i class="fas fa-info-circle"></i>
                Belum ada komponen jasa dokter dari tindakan yang dipilih.
            </div>
        `;
        return;
    }

    container.innerHTML = semuaKomponen.map(function (item, index) {
        return `
            <div class="ok-verifikasi-komponen-card">
                <div class="ok-verifikasi-komponen-icon">
                    <i class="fas fa-user-md"></i>
                </div>

                <div class="ok-verifikasi-komponen-content">
                    <strong>${okVerifikasiEscape(item.nama || "JASA DOKTER")}</strong>
                    <span>${okVerifikasiEscape(item.tindakan || "-")}</span>

                    <label>Dokter Penanggung Jawab</label>

                    <input
                        type="text"
                        class="ok-verifikasi-petugas-input"
                        data-komponen-index="${index}"
                        data-komponen-id="${item.komponen_id}"
                        placeholder="Pilih dokter..."
                        autocomplete="off"
                    >
                </div>
            </div>
        `;
    }).join("");
}



/* ============================================================
   AUTO INIT
============================================================ */

if (document.readyState === "loading") {

    document.addEventListener(
        "DOMContentLoaded",
        initVerifikasiRencanaOperasiOk
    );

} else {

    initVerifikasiRencanaOperasiOk();

}

/* ============================================================
   RENDER TABEL BERDASARKAN TINDAKAN YANG DICENTANG
============================================================ */


function renderDetailTindakanTerpilihVerifikasiOk() {
    const container = document.getElementById("okVerifikasiDetailTindakan");
    if (!container) return;

    const terpilih = okVerifikasiState.tindakanTerpilih || [];
    const master = okVerifikasiState.masterTindakan || [];

    const semuaMaster = [];

    master.forEach(function (kelompok) {
        (kelompok.tindakan || []).forEach(function (item) {
            semuaMaster.push(item);
        });
    });

    // Jika sudah diverifikasi, gunakan data transaksi verifikasi
    const detailLama = okVerifikasiState.sudahVerifikasi
        ? (okVerifikasiState.dataDetailVerifikasi?.tindakan || [])
        : (okVerifikasiState.dataTindakan || []);

    const daftarTindakan = terpilih.map(function (id) {
        const itemLama = detailLama.find(function (item) {
            return String(item.tindakan_id) === String(id);
        });

        const itemMaster = semuaMaster.find(function (item) {
            return String(item.tindakan_id) === String(id);
        });

        if (!itemLama && !itemMaster) return null;

        const sumber = itemLama || itemMaster;

        const qty = Number(sumber.qty || 1);
        const tarif = Number(
            sumber.harga_satuan ?? sumber.tarif ?? 0
        );

        return {
            ok_verifikasi_tindakan_id:
                sumber.ok_verifikasi_tindakan_id || null,

            ok_rencana_operasi_detail_id:
                sumber.ok_rencana_operasi_detail_id || null,

            tindakan_id: sumber.tindakan_id,
            nama_operasi:
                sumber.nama_tindakan ||
                sumber.nama_operasi ||
                sumber.tindakan_nama ||
                "-",
            qty: qty,
            harga_satuan: tarif,
            subtotal: Number(
                sumber.subtotal ?? (qty * tarif)
            )
        };
    }).filter(Boolean);

    if (daftarTindakan.length === 0) {
        container.innerHTML = "";
        return;
    }

    container.innerHTML = daftarTindakan.map(function (item, index) {
        return `
            <tr>
                <td>${index + 1}</td>
                <td>
                    <strong>${okVerifikasiEscape(item.nama_operasi)}</strong>
                </td>
                <td>${okVerifikasiFormatAngka(item.qty)}</td>
                <td>${okVerifikasiFormatRupiah(item.harga_satuan)}</td>
                <td>
                    <strong>${okVerifikasiFormatRupiah(item.subtotal)}</strong>
                </td>
            </tr>
        `;
    }).join("");
}


let daftarDokterVerifikasiOk = [];

const API_LIST_DOKTER_OK = OK_VERIFIKASI_CONFIG.API_DOKTER;

async function loadDokterVerifikasiOk() {
    try {
        const response = await fetch(API_LIST_DOKTER_OK);
        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.message || "Gagal mengambil data dokter");
        }

        daftarDokterVerifikasiOk = (result.data || []).filter(function (dokter) {
            return dokter.status === true;
        });

    } catch (error) {
        console.error("[OK VERIFIKASI] Gagal memuat dokter:", error);
        daftarDokterVerifikasiOk = [];
    }
}

function formatNamaDokterVerifikasiOk(dokter) {
    return [
        dokter.gelar_depan,
        dokter.nama_dokter,
        dokter.gelar_belakang
    ].filter(Boolean).join(" ").trim();
}

function initAutocompleteDokterVerifikasiOk() {
    document.querySelectorAll(".ok-verifikasi-petugas-input").forEach(function (input) {
        if (input.dataset.autocompleteInit === "1") return;
        input.dataset.autocompleteInit = "1";

        const wrapper = document.createElement("div");
        wrapper.className = "ok-verifikasi-dokter-wrapper";
        input.parentNode.insertBefore(wrapper, input);
        wrapper.appendChild(input);

        const dropdown = document.createElement("div");
        dropdown.className = "ok-verifikasi-dokter-dropdown";
        wrapper.appendChild(dropdown);

        let indexAktif = -1;

        function tampilkanDokter(keyword = "") {
            const cari = keyword.toLowerCase().trim();

            const hasil = daftarDokterVerifikasiOk.filter(function (dokter) {
                return formatNamaDokterVerifikasiOk(dokter)
                    .toLowerCase()
                    .includes(cari);
            });

            indexAktif = -1;

            if (!hasil.length) {
                dropdown.innerHTML = `
                    <div class="ok-verifikasi-dokter-empty">
                        Dokter tidak ditemukan
                    </div>
                `;
                dropdown.style.display = "block";
                return;
            }

            dropdown.innerHTML = hasil.map(function (dokter) {
                return `
                    <div class="ok-verifikasi-dokter-option"
                         data-dokter-id="${dokter.dokter_id}">
                        ${okVerifikasiEscape(formatNamaDokterVerifikasiOk(dokter))}
                    </div>
                `;
            }).join("");

            dropdown.style.display = "block";
        }

        function pilihDokter(option) {
            if (!option) return;

            const dokter = daftarDokterVerifikasiOk.find(function (item) {
                return String(item.dokter_id) === option.dataset.dokterId;
            });

            if (!dokter) return;

            input.value = formatNamaDokterVerifikasiOk(dokter);
            input.dataset.dokterId = String(dokter.dokter_id);
            dropdown.style.display = "none";
            indexAktif = -1;

            input.dispatchEvent(new Event("change", { bubbles: true }));
        }

        input.addEventListener("focus", function () {
            tampilkanDokter(input.value);
        });

        input.addEventListener("input", function () {
            // Hapus ID dokter lama saat nama mulai diubah
            delete input.dataset.dokterId;

            tampilkanDokter(input.value);
        });

        input.addEventListener("keydown", function (event) {
            const options = dropdown.querySelectorAll(
                ".ok-verifikasi-dokter-option"
            );

            if (event.key === "ArrowDown") {
                if (!options.length) return;

                event.preventDefault();
                indexAktif = Math.min(indexAktif + 1, options.length - 1);
                perbaruiPilihanAktif(options);
            }

            if (event.key === "ArrowUp") {
                if (!options.length) return;

                event.preventDefault();
                indexAktif = Math.max(indexAktif - 1, 0);
                perbaruiPilihanAktif(options);
            }

            if (event.key === "Enter") {
                if (dropdown.style.display !== "block") return;

                event.preventDefault();

                const index = indexAktif >= 0 ? indexAktif : 0;
                pilihDokter(options[index]);
            }

            if (event.key === "Escape") {
                dropdown.style.display = "none";
                indexAktif = -1;
            }
        });

        function perbaruiPilihanAktif(options) {
            options.forEach(function (option, index) {
                option.classList.toggle("active", index === indexAktif);
            });

            if (options[indexAktif]) {
                options[indexAktif].scrollIntoView({
                    block: "nearest"
                });
            }
        }

        dropdown.addEventListener("click", function (event) {
            const option = event.target.closest(
                ".ok-verifikasi-dokter-option"
            );

            if (!option) return;
            pilihDokter(option);
        });

        document.addEventListener("click", function (event) {
            if (!wrapper.contains(event.target)) {
                dropdown.style.display = "none";
                indexAktif = -1;
            }
        });
    });
}


/* ============================================================
   LOAD MASTER PEGAWAI DAN JOB PETUGAS
============================================================ */

async function loadMasterPersiapanOperasiVerifikasiOk() {
    try {
        const [responsePegawai, responseJob] = await Promise.all([
            fetch(OK_VERIFIKASI_CONFIG.API_PEGAWAI, {
                credentials: "same-origin"
            }),
            fetch(OK_VERIFIKASI_CONFIG.API_JOB_PETUGAS, {
                credentials: "same-origin"
            })
        ]);

        const resultPegawai = await responsePegawai.json();
        const resultJob = await responseJob.json();

        if (!responsePegawai.ok || !resultPegawai.success) {
            throw new Error("Gagal mengambil data pegawai.");
        }

        if (!responseJob.ok || !resultJob.success) {
            throw new Error("Gagal mengambil master job petugas.");
        }

        okVerifikasiState.daftarPegawai = resultPegawai.data || [];
        okVerifikasiState.masterJobPetugas = resultJob.data || [];

        const selectJob = document.getElementById(
            "okVerifikasiPilihJob"
        );

        if (selectJob) {
            selectJob.innerHTML = `
                <option value="">-- Pilih Job / Peran --</option>
                ${okVerifikasiState.masterJobPetugas.map(function (job) {
                    return `
                        <option value="${job.job_petugas_id}">
                            ${okVerifikasiEscape(job.job_petugas_nama)}
                        </option>
                    `;
                }).join("")}
            `;
        }

        console.log(
            "[OK VERIFIKASI] Master pegawai:",
            okVerifikasiState.daftarPegawai
        );

        console.log(
            "[OK VERIFIKASI] Master job:",
            okVerifikasiState.masterJobPetugas
        );

        return true;

    } catch (error) {
        console.error(
            "[OK VERIFIKASI] Gagal load master persiapan operasi:",
            error
        );

        okVerifikasiPesan(error.message);

        return false;
    }
}


/* ============================================================
   AUTOCOMPLETE PEGAWAI
============================================================ */

function initAutocompletePegawaiVerifikasiOk() {
    const input = document.getElementById("okVerifikasiPilihPegawai");
    const hiddenId = document.getElementById("okVerifikasiPegawaiId");

    if (!input || !hiddenId) return;
    if (input.dataset.autocompleteInit === "1") return;

    input.dataset.autocompleteInit = "1";

    const wrapper = document.createElement("div");
    wrapper.className = "ok-verifikasi-pegawai-wrapper";

    input.parentNode.insertBefore(wrapper, input);
    wrapper.appendChild(input);

    const dropdown = document.createElement("div");
    dropdown.className = "ok-verifikasi-pegawai-dropdown";
    wrapper.appendChild(dropdown);

    let indexAktif = -1;

    function tampilkanPegawai(keyword = "") {
        const cari = keyword.toLowerCase().trim();

        const hasil = (okVerifikasiState.daftarPegawai || [])
            .filter(function (pegawai) {
                return String(pegawai.nama_lengkap || "")
                    .toLowerCase()
                    .includes(cari);
            })
            .slice(0, 20);

        indexAktif = -1;

        if (!hasil.length) {
            dropdown.innerHTML = `
                <div class="ok-verifikasi-pegawai-empty">
                    Pegawai tidak ditemukan
                </div>
            `;
            dropdown.style.display = "block";
            return;
        }

        dropdown.innerHTML = hasil.map(function (pegawai) {
            return `
                <div
                    class="ok-verifikasi-pegawai-option"
                    data-pegawai-id="${pegawai.pegawai_id}"
                >
                    ${okVerifikasiEscape(pegawai.nama_lengkap)}
                </div>
            `;
        }).join("");

        dropdown.style.display = "block";
    }

    function pilihPegawai(option) {
        if (!option) return;

        const pegawai = okVerifikasiState.daftarPegawai.find(function (item) {
            return String(item.pegawai_id) === String(option.dataset.pegawaiId);
        });

        if (!pegawai) return;

        input.value = pegawai.nama_lengkap;
        hiddenId.value = pegawai.pegawai_id;

        dropdown.style.display = "none";
        indexAktif = -1;
    }

    input.addEventListener("focus", function () {
        tampilkanPegawai(input.value);
    });

    input.addEventListener("input", function () {
        hiddenId.value = "";
        tampilkanPegawai(input.value);
    });

    input.addEventListener("keydown", function (event) {
        const options = dropdown.querySelectorAll(
            ".ok-verifikasi-pegawai-option"
        );

        if (event.key === "ArrowDown") {
            if (!options.length) return;

            event.preventDefault();
            indexAktif = Math.min(indexAktif + 1, options.length - 1);
            perbaruiAktif(options);
        }

        if (event.key === "ArrowUp") {
            if (!options.length) return;

            event.preventDefault();
            indexAktif = Math.max(indexAktif - 1, 0);
            perbaruiAktif(options);
        }

        if (event.key === "Enter") {
            if (dropdown.style.display !== "block") return;

            event.preventDefault();

            const index = indexAktif >= 0 ? indexAktif : 0;
            pilihPegawai(options[index]);
        }

        if (event.key === "Escape") {
            dropdown.style.display = "none";
            indexAktif = -1;
        }
    });

    function perbaruiAktif(options) {
        options.forEach(function (option, index) {
            option.classList.toggle("active", index === indexAktif);
        });

        if (options[indexAktif]) {
            options[indexAktif].scrollIntoView({
                block: "nearest"
            });
        }
    }

    dropdown.addEventListener("click", function (event) {
        const option = event.target.closest(
            ".ok-verifikasi-pegawai-option"
        );

        if (option) pilihPegawai(option);
    });

    document.addEventListener("click", function (event) {
        if (!wrapper.contains(event.target)) {
            dropdown.style.display = "none";
            indexAktif = -1;
        }
    });
}


/* ============================================================
   TAMBAH PETUGAS OPERASI
============================================================ */

function tambahPetugasVerifikasiOk() {
    const pegawaiId = document.getElementById(
        "okVerifikasiPegawaiId"
    )?.value;

    const jobId = document.getElementById(
        "okVerifikasiPilihJob"
    )?.value;

    const inputPegawai = document.getElementById(
        "okVerifikasiPilihPegawai"
    );

    if (!pegawaiId) {
        okVerifikasiPesan("Silakan pilih pegawai dari daftar.", "warning");
        inputPegawai?.focus();
        return;
    }

    if (!jobId) {
        okVerifikasiPesan("Silakan pilih Job / Peran.", "warning");
        document.getElementById("okVerifikasiPilihJob")?.focus();
        return;
    }

    const pegawai = okVerifikasiState.daftarPegawai.find(function (item) {
        return String(item.pegawai_id) === String(pegawaiId);
    });

    const job = okVerifikasiState.masterJobPetugas.find(function (item) {
        return String(item.job_petugas_id) === String(jobId);
    });

    if (!pegawai || !job) {
        okVerifikasiPesan("Data pegawai atau job tidak ditemukan.", "error");
        return;
    }

    const sudahAda = okVerifikasiState.daftarPetugas.some(function (item) {
        return String(item.pegawai_id) === String(pegawaiId) &&
            String(item.job_petugas_id) === String(jobId);
    });

    if (sudahAda) {
        okVerifikasiPesan(
            "Pegawai tersebut sudah ditambahkan dengan job yang sama.",
            "warning"
        );
        return;
    }

    okVerifikasiState.daftarPetugas.push({
        pegawai_id: pegawai.pegawai_id,
        nama_lengkap: pegawai.nama_lengkap,
        job_petugas_id: job.job_petugas_id,
        job_petugas_nama: job.job_petugas_nama
    });

    // Reset form
    inputPegawai.value = "";
    document.getElementById("okVerifikasiPegawaiId").value = "";
    document.getElementById("okVerifikasiPilihJob").value = "";

    // Render daftar
    renderDaftarPetugasVerifikasiOk();
}

/* ============================================================
   RENDER DAFTAR PETUGAS
============================================================ */

function renderDaftarPetugasVerifikasiOk() {
    const tbody = document.getElementById(
        "okVerifikasiDaftarPetugas"
    );

    const jumlah = document.getElementById(
        "okVerifikasiJumlahPetugas"
    );

    if (!tbody) return;

    const daftar = okVerifikasiState.daftarPetugas || [];

    if (jumlah) {
        jumlah.textContent = `${daftar.length} Petugas`;
    }

    if (daftar.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="4" class="text-center">
                    Belum ada petugas yang ditambahkan.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = daftar.map(function (item, index) {
        return `
            <tr>
                <td>${index + 1}</td>
                <td>
                    <strong>
                        ${okVerifikasiEscape(item.nama_lengkap)}
                    </strong>
                </td>
                <td>
                    ${okVerifikasiEscape(item.job_petugas_nama)}
                </td>
                <td>
                    <button
                        type="button"
                        class="ok-verifikasi-btn-hapus-petugas"
                        onclick="hapusPetugasVerifikasiOk(${index})"
                        title="Hapus petugas"
                    >
                        <i class="fas fa-trash"></i>
                    </button>
                </td>
            </tr>
        `;
    }).join("");
}

/* ============================================================
   HAPUS PETUGAS DARI DAFTAR
============================================================ */

function hapusPetugasVerifikasiOk(index) {
    if (
        index < 0 ||
        index >= okVerifikasiState.daftarPetugas.length
    ) {
        return;
    }

    okVerifikasiState.daftarPetugas.splice(index, 1);

    renderDaftarPetugasVerifikasiOk();
}


/* ============================================================
   SIMPAN VERIFIKASI RENCANA OPERASI
============================================================ */

async function simpanVerifikasiRencanaOperasiOk() {
    const tombolSimpan = document.querySelector(
        ".ok-verifikasi-btn-simpan"
    );

    if (!okVerifikasiState.orderId) {
        okVerifikasiPesan("ID rencana operasi tidak ditemukan.", "warning");
        return;
    }

    // ========================================================
    // 1. VALIDASI TINDAKAN
    // ========================================================
    const tindakanTerpilih = (
        okVerifikasiState.tindakanTerpilih || []
    ).map(String);

    if (tindakanTerpilih.length === 0) {
        okVerifikasiPesan(
            "Pilih minimal satu tindakan operasi.",
            "warning"
        );
        return;
    }

    const daftarDetail = okVerifikasiState.dataTindakan || [];
    const daftarMaster = [];

    (okVerifikasiState.masterTindakan || []).forEach(kelompok => {
        (kelompok.tindakan || []).forEach(item => {
            daftarMaster.push(item);
        });
    });

    const daftarTindakan = [];

    for (const tindakanId of tindakanTerpilih) {
        const detailLama = daftarDetail.find(item =>
            String(item.tindakan_id) === tindakanId
        );

        const master = daftarMaster.find(item =>
            String(item.tindakan_id) === tindakanId
        );

        if (!detailLama && !master) {
            okVerifikasiPesan(
                "Data tindakan tidak ditemukan. Silakan muat ulang tindakan.",
                "warning"
            );
            return;
        }

        const sumber = detailLama || master;
        const namaTindakan =
            sumber.nama_operasi ||
            sumber.tindakan_nama ||
            "-";

        const qty = Number(sumber.qty || 1);
        const harga = Number(
            sumber.harga_satuan ?? sumber.tarif ?? 0
        );

        if (!namaTindakan || qty <= 0) {
            okVerifikasiPesan(
                `Data tindakan ${namaTindakan} belum lengkap.`,
                "warning"
            );
            return;
        }

        // Ambil komponen dari detail order
        const komponenAsli =
            detailLama?.komponen ||
            detailLama?.komponen_tarif ||
            [];

        const komponenPayload = [];

        // Komponen jasa dokter yang tampil di UI
        const komponenDokter = (
            okVerifikasiState.komponenTarif || []
        ).filter(item =>
            String(item.tindakan_id) === tindakanId
        );

        for (const komp of komponenAsli) {
            const namaKomponen =
                komp.nama ||
                komp.nama_komponen ||
                "-";

            const komponenId =
                komp.komponen_id ||
                komp.tarif_komponen_id ||
                null;

            const hargaKomponen = Number(
                komp.harga_satuan ??
                komp.tarif ??
                komp.jumlah ??
                komp.subtotal ??
                0
            );

            const qtyKomponen = Number(
                komp.qty || 1
            );

            let dokterId = null;

            // Jika komponen merupakan Jasa Dokter,
            // wajib memilih dokter pada input autocomplete.
            if (komp.is_jasa_dokter === true) {
                const indexDokter = komponenDokter.findIndex(item =>
                    String(item.komponen_id) === String(komponenId)
                );

                if (indexDokter < 0) {
                    okVerifikasiPesan(
                        `Komponen ${namaKomponen} belum memiliki pilihan dokter.`,
                        "warning"
                    );
                    return;
                }

                const itemDokter = komponenDokter[indexDokter];

                const inputDokter = document.querySelector(
                    `.ok-verifikasi-petugas-input[data-komponen-index="${(okVerifikasiState.komponenTarif || []).indexOf(itemDokter)}"]`
                );

                if (!inputDokter || !inputDokter.value.trim()) {
                    okVerifikasiPesan(
                        `Dokter untuk komponen ${namaKomponen} wajib dipilih.`,
                        "warning"
                    );
                    inputDokter?.focus();
                    return;
                }

                dokterId =
                    inputDokter.dataset.dokterId ||
                    inputDokter.dataset.dokterIdSelected ||
                    inputDokter.getAttribute("data-dokter-id");

                // Fallback: cocokkan nama input dengan master dokter
                if (!dokterId) {
                    const dokter = (daftarDokterVerifikasiOk || []).find(item => {
                        const nama = [
                            item.gelar_depan,
                            item.nama_dokter,
                            item.gelar_belakang
                        ].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();

                        return nama.toLowerCase() ===
                            inputDokter.value.trim().toLowerCase();
                    });

                    dokterId = dokter?.dokter_id || null;
                }

                if (!dokterId) {
                    okVerifikasiPesan(
                        `Pilih dokter dari daftar autocomplete untuk ${namaKomponen}.`,
                        "warning"
                    );
                    inputDokter.focus();
                    return;
                }
            }

            komponenPayload.push({
                tarif_komponen_id: komponenId,
                nama_komponen: namaKomponen,
                harga_satuan: hargaKomponen,
                qty: qtyKomponen,
                subtotal: Number(
                    komp.subtotal ??
                    (hargaKomponen * qtyKomponen)
                ),
                dokter_id: dokterId
            });
        }

        // Pastikan semua komponen dokter yang muncul di UI
        // sudah masuk ke payload.
        for (const itemDokter of komponenDokter) {
            const sudahAda = komponenPayload.some(komp =>
                String(komp.tarif_komponen_id) ===
                String(itemDokter.komponen_id)
            );

            if (!sudahAda) {
                okVerifikasiPesan(
                    `Komponen ${itemDokter.nama} belum ditemukan pada data tarif tindakan.`,
                    "warning"
                );
                return;
            }
        }

        daftarTindakan.push({
            ok_rencana_operasi_detail_id:
                detailLama?.ok_rencana_operasi_detail_id || null,
            tindakan_id: sumber.tindakan_id,
            nama_tindakan: namaTindakan,
            qty: qty,
            harga_satuan: harga,
            subtotal: Number(
                sumber.subtotal ?? (qty * harga)
            ),
            komponen: komponenPayload
        });
    }

    // ========================================================
    // 2. VALIDASI SEMUA INPUT DOKTER YANG TAMPIL
    // ========================================================
    const semuaInputDokter = document.querySelectorAll(
        "#okVerifikasiKomponenPetugas .ok-verifikasi-petugas-input"
    );

    for (const input of semuaInputDokter) {
        if (!input.value.trim()) {
            okVerifikasiPesan(
                "Semua komponen Jasa Dokter wajib diisi.",
                "warning"
            );
            input.focus();
            return;
        }
    }

    // ========================================================
    // 3. VALIDASI PETUGAS OPERASI
    // ========================================================
    const daftarPetugas = okVerifikasiState.daftarPetugas || [];

    if (daftarPetugas.length === 0) {
        okVerifikasiPesan(
            "Tambahkan minimal satu pegawai sebagai petugas operasi.",
            "warning"
        );
        document.getElementById(
            "okVerifikasiPilihPegawai"
        )?.focus();
        return;
    }

    // ========================================================
    // 4. AMBIL KETERANGAN
    // ========================================================
    const keterangan = document.getElementById(
        "okVerifikasiKeteranganRencana"
    )?.value.trim() || "";

    // ========================================================
    // 5. KONFIRMASI
    // ========================================================
    if (typeof Swal !== "undefined") {
        const konfirmasi = await Swal.fire({
            icon: "question",
            title: "Simpan Verifikasi?",
            text: "Pastikan tindakan, komponen tarif, dan petugas operasi sudah benar.",
            showCancelButton: true,
            confirmButtonText: "Ya, Simpan",
            cancelButtonText: "Periksa Kembali",
            confirmButtonColor: "#0d9488"
        });

        if (!konfirmasi.isConfirmed) return;
    } else {
        if (!confirm("Simpan verifikasi rencana operasi?")) return;
    }

    // ========================================================
    // 6. SIAPKAN PAYLOAD
    // ========================================================
    const payload = {
        ok_rencana_operasi_id: okVerifikasiState.orderId,
        keterangan: keterangan,

        petugas: daftarPetugas.map(item => ({
            pegawai_id: item.pegawai_id,
            job_petugas_id: item.job_petugas_id
        })),

        tindakan: daftarTindakan
    };

    console.log(
        "[OK VERIFIKASI] Payload simpan:",
        payload
    );

    // ========================================================
    // 7. KIRIM KE API
    // ========================================================
    try {
        if (tombolSimpan) {
            tombolSimpan.disabled = true;
            tombolSimpan.innerHTML =
                '<i class="fas fa-spinner fa-spin"></i> Menyimpan...';
        }

        const response = await fetch(
            "/api/ok/daftar-pasien/verifikasi-rencana-operasi",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Accept": "application/json"
                },
                credentials: "same-origin",
                body: JSON.stringify(payload)
            }
        );

        const result = await response.json();

        if (!response.ok || result.success !== true) {
            throw new Error(
                result.msg || "Gagal menyimpan verifikasi rencana operasi."
            );
        }

        // ====================================================
        // 8. BERHASIL
        // ====================================================
        if (typeof Swal !== "undefined") {
            await Swal.fire({
                icon: "success",
                title: "Berhasil",
                text: result.msg || "Verifikasi rencana operasi berhasil disimpan.",
                confirmButtonColor: "#0d9488"
            });
        } else {
            alert(result.msg || "Verifikasi berhasil disimpan.");
        }

        tutupPopupVerifikasiRencanaOperasiOk();

        // Muat ulang daftar pasien / daftar rencana jika tersedia
        if (typeof loadDaftarPasienOk === "function") {
            loadDaftarPasienOk();
        }

    } catch (error) {
        console.error(
            "[OK VERIFIKASI] Gagal menyimpan:",
            error
        );

        okVerifikasiPesan(error.message, "error");

    } finally {
        if (tombolSimpan) {
            tombolSimpan.disabled = false;
            tombolSimpan.innerHTML =
                '<i class="fas fa-save"></i> Simpan Verifikasi';
        }
    }
}



async function loadDetailVerifikasiRencanaOperasiOk(orderId) {
    const response = await fetch(
        `${OK_VERIFIKASI_CONFIG.API_DETAIL_VERIFIKASI}/${encodeURIComponent(orderId)}`,
        {
            method: "GET",
            headers: {
                "Accept": "application/json"
            },
            credentials: "same-origin"
        }
    );

    const result = await response.json();

    if (!response.ok || result.success !== true) {
        throw new Error(
            result.message || "Gagal mengambil detail verifikasi."
        );
    }

    okVerifikasiState.dataDetailVerifikasi = result.data;

    console.log(
        "[OK VERIFIKASI] Detail transaksi:",
        okVerifikasiState.dataDetailVerifikasi
    );

    return result.data;
}



async function updateVerifikasiRencanaOperasiOk() {
    const tombolSimpan = document.querySelector(
        ".ok-verifikasi-btn-simpan"
    );

    // ========================================================
    // HELPER SWEETALERT
    // ========================================================
    async function tampilkanValidasi(pesan) {
        await Swal.fire({
            icon: "warning",
            title: "Perhatian",
            text: pesan,
            confirmButtonText: "OK",
            confirmButtonColor: "#084772"
        });
    }

    // ========================================================
    // 1. VALIDASI ID VERIFIKASI
    // ========================================================
    const dataVerifikasi =
        okVerifikasiState.dataDetailVerifikasi?.verifikasi ||
        okVerifikasiState.dataVerifikasi;

    const verifikasiId = dataVerifikasi?.ok_verifikasi_id;

    if (!okVerifikasiState.orderId || !verifikasiId) {
        await tampilkanValidasi(
            "ID verifikasi atau ID rencana operasi tidak ditemukan. Silakan muat ulang data."
        );
        return;
    }

    // ========================================================
    // 2. VALIDASI TINDAKAN
    // ========================================================
    const tindakanTerpilih = (
        okVerifikasiState.tindakanTerpilih || []
    ).map(String);

    if (tindakanTerpilih.length === 0) {
        await tampilkanValidasi(
            "Pilih minimal satu tindakan operasi."
        );
        return;
    }

    const daftarOrder = okVerifikasiState.dataTindakan || [];
    const daftarVerifikasi =
        okVerifikasiState.dataDetailVerifikasi?.tindakan || [];

    const daftarMaster = [];

    (okVerifikasiState.masterTindakan || []).forEach(function (kelompok) {
        (kelompok.tindakan || []).forEach(function (item) {
            daftarMaster.push(item);
        });
    });

    const daftarTindakan = [];

    // ========================================================
    // 3. SIAPKAN DETAIL TINDAKAN DAN KOMPONEN
    // ========================================================
    for (const tindakanId of tindakanTerpilih) {

        const detailVerifikasi = daftarVerifikasi.find(function (item) {
            return String(item.tindakan_id) === tindakanId;
        });

        const detailOrder = daftarOrder.find(function (item) {
            return String(item.tindakan_id) === tindakanId;
        });

        const master = daftarMaster.find(function (item) {
            return String(item.tindakan_id) === tindakanId;
        });

        if (!detailVerifikasi && !detailOrder && !master) {
            await tampilkanValidasi(
                "Data tindakan tidak ditemukan. Silakan muat ulang tindakan."
            );
            return;
        }

        const sumber =
            detailVerifikasi ||
            detailOrder ||
            master;

        const namaTindakan =
            sumber.nama_tindakan ||
            sumber.nama_operasi ||
            sumber.tindakan_nama ||
            "-";

        const qty = Number(sumber.qty || 1);

        const harga = Number(
            sumber.harga_satuan ??
            sumber.tarif ??
            0
        );

        if (!namaTindakan || namaTindakan === "-" || qty <= 0) {
            await tampilkanValidasi(
                `Data tindakan ${namaTindakan} belum lengkap.`
            );
            return;
        }

        // Ambil komponen dari transaksi verifikasi lama
        // atau dari detail order untuk tindakan baru.
        const komponenAsli =
            detailVerifikasi?.komponen ||
            detailOrder?.komponen ||
            detailOrder?.komponen_tarif ||
            [];

        const komponenPayload = [];

        for (const komp of komponenAsli) {

            const namaKomponen =
                komp.nama_komponen ||
                komp.nama ||
                "-";

            const komponenId =
                komp.tarif_komponen_id ||
                komp.komponen_id ||
                null;

            if (!komponenId) {
                await tampilkanValidasi(
                    `ID komponen tarif ${namaKomponen} tidak ditemukan.`
                );
                return;
            }

            const hargaKomponen = Number(
                komp.harga_satuan ??
                komp.tarif ??
                komp.jumlah ??
                komp.subtotal ??
                0
            );

            const qtyKomponen = Number(komp.qty || 1);

            if (qtyKomponen <= 0) {
                await tampilkanValidasi(
                    `Qty komponen ${namaKomponen} tidak valid.`
                );
                return;
            }

            // Komponen jasa dokter:
            // pada data verifikasi dikenali dari dokter_id.
            // Pada data order dikenali dari is_jasa_dokter.
            const isJasaDokter =
                Boolean(komp.dokter_id) ||
                komp.is_jasa_dokter === true;

            let dokterId = komp.dokter_id || null;

            if (isJasaDokter) {

                const inputDokter = Array.from(
                    document.querySelectorAll(
                        "#okVerifikasiKomponenPetugas .ok-verifikasi-petugas-input"
                    )
                ).find(function (input) {
                    return (
                        String(input.dataset.verifikasiKomponenId || "") ===
                            String(komp.ok_verifikasi_komponen_id || "") &&
                        String(input.dataset.komponenId || "") ===
                            String(komponenId)
                    );
                });

                // Untuk komponen lama, pertahankan dokter sebelumnya
                // apabila input tidak tersedia.
                if (inputDokter) {
                    const dokterTerpilih = inputDokter.dataset.dokterId || null;

                    if (dokterTerpilih) {
                        dokterId = dokterTerpilih;
                    } else if (!dokterId && inputDokter.value.trim()) {

                        const dokter = (
                            daftarDokterVerifikasiOk || []
                        ).find(function (item) {
                            const nama = [
                                item.gelar_depan,
                                item.nama_dokter,
                                item.gelar_belakang
                            ]
                                .filter(Boolean)
                                .join(" ")
                                .replace(/\s+/g, " ")
                                .trim();

                            return nama.toLowerCase() ===
                                inputDokter.value.trim().toLowerCase();
                        });

                        dokterId = dokter?.dokter_id || null;
                    }
                }

                if (!dokterId) {
                    await tampilkanValidasi(
                        `Dokter untuk komponen ${namaKomponen} wajib dipilih.`
                    );

                    inputDokter?.focus();
                    return;
                }
            }

            komponenPayload.push({
                ok_verifikasi_komponen_id:
                    komp.ok_verifikasi_komponen_id || null,

                tarif_komponen_id: komponenId,
                nama_komponen: namaKomponen,
                harga_satuan: hargaKomponen,
                qty: qtyKomponen,

                subtotal: Number(
                    komp.subtotal ??
                    (hargaKomponen * qtyKomponen)
                ),

                dokter_id: dokterId
            });
        }

        daftarTindakan.push({
            ok_verifikasi_tindakan_id:
                detailVerifikasi?.ok_verifikasi_tindakan_id || null,

            ok_rencana_operasi_detail_id:
                detailVerifikasi?.ok_rencana_operasi_detail_id ||
                detailOrder?.ok_rencana_operasi_detail_id ||
                null,

            tindakan_id: sumber.tindakan_id,
            nama_tindakan: namaTindakan,
            qty: qty,
            harga_satuan: harga,

            subtotal: Number(
                sumber.subtotal ?? (qty * harga)
            ),

            komponen: komponenPayload
        });
    }

    // ========================================================
    // 4. VALIDASI INPUT DOKTER YANG TAMPIL
    // ========================================================
    const semuaInputDokter = document.querySelectorAll(
        "#okVerifikasiKomponenPetugas .ok-verifikasi-petugas-input"
    );

    for (const input of semuaInputDokter) {
        if (!input.value.trim()) {
            await tampilkanValidasi(
                "Semua komponen Jasa Dokter wajib diisi."
            );

            input.focus();
            return;
        }
    }

    // ========================================================
    // 5. VALIDASI PETUGAS OPERASI
    // ========================================================
    const daftarPetugas = okVerifikasiState.daftarPetugas || [];

    if (daftarPetugas.length === 0) {
        await tampilkanValidasi(
            "Tambahkan minimal satu pegawai sebagai petugas operasi."
        );

        document.getElementById(
            "okVerifikasiPilihPegawai"
        )?.focus();

        return;
    }

    for (const item of daftarPetugas) {
        if (!item.pegawai_id || !item.job_petugas_id) {
            await tampilkanValidasi(
                "Data pegawai atau Job / Peran petugas belum lengkap."
            );
            return;
        }
    }

    // ========================================================
    // 6. AMBIL KETERANGAN
    // ========================================================
    const keterangan = document.getElementById(
        "okVerifikasiKeteranganRencana"
    )?.value.trim() || "";

    // ========================================================
    // 7. SIAPKAN PAYLOAD UPDATE
    // ========================================================
    const payload = {
        ok_verifikasi_id: verifikasiId,
        ok_rencana_operasi_id: okVerifikasiState.orderId,
        keterangan: keterangan,

        petugas: daftarPetugas.map(function (item) {
            return {
                ok_verifikasi_petugas_id:
                    item.ok_verifikasi_petugas_id || null,

                pegawai_id: item.pegawai_id,
                job_petugas_id: item.job_petugas_id
            };
        }),

        tindakan: daftarTindakan
    };

    console.log(
        "[OK VERIFIKASI] Payload UPDATE:",
        payload
    );

    // ========================================================
    // 8. KONFIRMASI UPDATE
    // ========================================================
    const konfirmasi = await Swal.fire({
        icon: "question",
        title: "Perbarui Verifikasi?",
        html: `
            <div style="text-align:left">
                <p>Pastikan perubahan data berikut sudah benar:</p>
                <ul>
                    <li>Tindakan operasi</li>
                    <li>Komponen tarif dan dokter</li>
                    <li>Petugas operasi</li>
                    <li>Keterangan rencana</li>
                </ul>
                <p>Data verifikasi lama akan diperbarui.</p>
            </div>
        `,
        showCancelButton: true,
        confirmButtonText: "Ya, Perbarui",
        cancelButtonText: "Periksa Kembali",
        confirmButtonColor: "#0d9488",
        cancelButtonColor: "#64748b",
        reverseButtons: true
    });

    if (!konfirmasi.isConfirmed) return;

    // ========================================================
    // 9. KIRIM PUT KE BACKEND
    // ========================================================
    try {
        if (tombolSimpan) {
            tombolSimpan.disabled = true;
            tombolSimpan.innerHTML =
                '<i class="fas fa-spinner fa-spin"></i> Memperbarui...';
        }

        const response = await fetch(
            "/api/ok/daftar-pasien/update-verifikasi-rencana-operasi",
            {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json",
                    "Accept": "application/json"
                },
                credentials: "same-origin",
                body: JSON.stringify(payload)
            }
        );

        const result = await response.json();

        if (!response.ok || result.success !== true) {
            throw new Error(
                result.msg ||
                result.message ||
                "Gagal memperbarui verifikasi rencana operasi."
            );
        }

        // ====================================================
        // 10. BERHASIL
        // ====================================================
        await Swal.fire({
            icon: "success",
            title: "Berhasil",
            text: result.msg ||
                "Verifikasi rencana operasi berhasil diperbarui.",
            confirmButtonText: "OK",
            confirmButtonColor: "#0d9488"
        });

        tutupPopupVerifikasiRencanaOperasiOk();

        // Muat ulang daftar pasien jika tersedia.
        if (typeof loadDaftarPasienOk === "function") {
            loadDaftarPasienOk();
        }

    } catch (error) {
        console.error(
            "[OK VERIFIKASI] Gagal UPDATE:",
            error
        );

        await Swal.fire({
            icon: "error",
            title: "Gagal Memperbarui",
            text: error.message,
            confirmButtonText: "OK",
            confirmButtonColor: "#084772"
        });

    } finally {
        if (tombolSimpan) {
            tombolSimpan.disabled = false;
            tombolSimpan.innerHTML =
                '<i class="fas fa-save"></i> Simpan Verifikasi';
        }
    }
    // ========================================================
    // DAFTARKAN FUNGSI UPDATE KE WINDOW
    // ========================================================
    window.updateVerifikasiRencanaOperasiOk =
        updateVerifikasiRencanaOperasiOk;
}
