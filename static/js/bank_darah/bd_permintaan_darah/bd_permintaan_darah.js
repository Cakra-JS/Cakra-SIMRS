
/* =========================================================
   DSMARTHEALTH - PERMINTAAN DARAH PASIEN
   UI JAVASCRIPT
   Tanpa API, AJAX, database, dan data dummy
   ========================================================= */

document.addEventListener("DOMContentLoaded", function () {
    "use strict";
    function setDefaultTanggalFilter() {
        const tanggalHariIni = new Date();
        const tahun = tanggalHariIni.getFullYear();
        const bulan = String(tanggalHariIni.getMonth() + 1).padStart(2, "0");
        const tanggal = String(tanggalHariIni.getDate()).padStart(2, "0");

        const hariIni = `${tahun}-${bulan}-${tanggal}`;

        document.getElementById("filterTanggalMulai").value = hariIni;
        document.getElementById("filterTanggalAkhir").value = hariIni;
    }
    setDefaultTanggalFilter();

    /* =====================================================
       GET DAFTAR PERMINTAAN DARAH
    ===================================================== */

    let dataPermintaanDarah = [];

    async function loadDaftarPermintaanDarah() {

        if (!el.tbodyPermintaanDarah) return;

        el.tbodyPermintaanDarah.innerHTML = `
            <tr>
                <td colspan="10" class="empty-cell">
                    Memuat data permintaan darah...
                </td>
            </tr>
        `;

        const params = new URLSearchParams({
            tanggal_mulai: getElementValue(el.filterTanggalMulai),
            tanggal_akhir: getElementValue(el.filterTanggalAkhir),
            status: getElementValue(el.filterStatus),
            q: getElementValue(el.filterPencarian)
        });

        try {
            const response = await fetch(
                `/api/bank-darah/permintaan/list?${params.toString()}`
            );

            const result = await response.json();

            if (!response.ok || result.status !== "success") {
                throw new Error(
                    result.message || "Gagal mengambil daftar permintaan."
                );
            }

            dataPermintaanDarah = result.data || [];

            renderDaftarPermintaanDarah();
            renderRingkasanPermintaanDarah(result.ringkasan || {});

        } catch (error) {
            console.error("Error GET daftar permintaan:", error);

            el.tbodyPermintaanDarah.innerHTML = `
                <tr>
                    <td colspan="10" class="empty-cell">
                        Gagal memuat data permintaan darah.
                    </td>
                </tr>
            `;

            showMessage(error.message);
        }
    }

    /* =====================================================
       RENDER TABEL PERMINTAAN
    ===================================================== */  
    function renderDaftarPermintaanDarah() {

        if (!el.tbodyPermintaanDarah) return;

        if (!dataPermintaanDarah.length) {
            el.tbodyPermintaanDarah.innerHTML = `
                <tr>
                    <td colspan="12" class="empty-cell">
                        Belum ada data permintaan darah.
                    </td>
                </tr>
            `;

            if (el.infoJumlahData) {
                el.infoJumlahData.textContent = "Menampilkan 0 data";
            }

            return;
        }

        const permission = window.BD_PERMISSION || {};

        function renderTombolAksi(item, status) {

            const id = item.bd_permintaan_ruangan_id;
            let tombol = "";

            // Lihat detail
            if (permission.can_view) {
                tombol += `
                    <button
                        type="button"
                        class="bd-action-btn"
                        title="Lihat Detail"
                        data-action="detail-permintaan"
                        data-id="${id}">
                        <i class="fas fa-eye"></i>
                    </button>
                `;
            }

            // Verifikasi
            if (permission.can_verify && status === "DIAJUKAN") {
                tombol += `
                    <button
                        type="button"
                        class="bd-action-btn"
                        title="Verifikasi Permintaan"
                        data-action="verifikasi-permintaan"
                        data-id="${id}">
                        <i class="fas fa-clipboard-check"></i>
                    </button>
                `;
            }

            // Crossmatch
            if (permission.can_crossmatch && status === "VERIFIKASI") {
                tombol += `
                    <button
                        type="button"
                        class="bd-action-btn"
                        title="Proses Crossmatch"
                        data-action="crossmatch-permintaan"
                        data-id="${id}">
                        <i class="fas fa-vials"></i>
                    </button>
                `;
            }

            // Distribusi
            if (permission.can_distribute && status === "SIAP_DISTRIBUSI") {
                tombol += `
                    <button
                        type="button"
                        class="bd-action-btn"
                        title="Distribusi Darah"
                        data-action="distribusi-permintaan"
                        data-id="${id}">
                        <i class="fas fa-truck"></i>
                    </button>
                `;
            }

            // Penerimaan
            if (permission.can_receive && status === "DISTRIBUSI") {
                tombol += `
                    <button
                        type="button"
                        class="bd-action-btn"
                        title="Konfirmasi Penerimaan"
                        data-action="penerimaan-permintaan"
                        data-id="${id}">
                        <i class="fas fa-box-open"></i>
                    </button>
                `;
            }

            return tombol || "-";
        }

        el.tbodyPermintaanDarah.innerHTML =
            dataPermintaanDarah.map((item, index) => {

                const tanggal = item.tanggal_permintaan
                    ? new Date(item.tanggal_permintaan).toLocaleString(
                        "id-ID",
                        {
                            day: "2-digit",
                            month: "2-digit",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit"
                        }
                    )
                    : "-";

                const status = String(
                    item.status_permintaan || ""
                ).toUpperCase();

                const classStatus = status
                    .toLowerCase()
                    .replace(/_/g, "-");

                const prioritas = String(
                    item.prioritas || "BIASA"
                ).toUpperCase();

                return `
                    <tr>
                        <td>${index + 1}</td>

                        <td>
                            <strong>
                                ${escapeHTML(item.nomor_permintaan)}
                            </strong>
                        </td>

                        <td>${escapeHTML(tanggal)}</td>

                        <td>
                            <strong>
                                ${escapeHTML(item.nama_pasien)}
                            </strong>
                            <small>
                                ${escapeHTML(item.no_rm)}
                            </small>
                        </td>

                        <td>
                            ${escapeHTML(item.instalasi_nama || "-")}
                        </td>

                        <td>
                            ${escapeHTML(item.ruangan_nama || "-")}
                        </td>

                        <td>
                            ${escapeHTML(item.komponen_darah)}
                        </td>

                        <td class="text-center">
                            ${Number(item.jumlah_kantong || 0)} kantong
                        </td>

                        <td>
                            <span class="badge-prioritas ${prioritas.toLowerCase()}">
                                ${escapeHTML(prioritas)}
                            </span>
                        </td>

                        <td>
                            ${escapeHTML(item.pegawai_pengaju || "-")}
                        </td>

                        <td>
                            <span class="badge-status ${classStatus}">
                                ${escapeHTML(status.replace(/_/g, " "))}
                            </span>
                        </td>

                        <td class="text-center">
                            <div class="bd-action-group">
                                ${renderTombolAksi(item, status)}
                            </div>
                        </td>
                    </tr>
                `;
            }).join("");

        if (el.infoJumlahData) {
            el.infoJumlahData.textContent =
                `Menampilkan ${dataPermintaanDarah.length} data`;
        }
    }




    /* =====================================================
       RENDER KARTU RINGKASAN
    ===================================================== */

    function renderRingkasanPermintaanDarah(data) {

        if (el.totalPermintaan) {
            el.totalPermintaan.textContent =
                Number(data.total_permintaan || 0);
        }

        if (el.totalMenunggu) {
            el.totalMenunggu.textContent =
                Number(data.menunggu_verifikasi || 0);
        }

        if (el.totalCrossmatch) {
            el.totalCrossmatch.textContent =
                Number(data.proses_crossmatch || 0);
        }

        if (el.totalSelesai) {
            el.totalSelesai.textContent =
                Number(data.selesai || 0);
        }
    }


    /* =====================================================
       DETAIL PERMINTAAN DARAH
    ===================================================== */

    function formatTanggalDetail(value, tampilkanJam = true) {
        if (!value) return "-";

        const tanggal = new Date(value);

        if (isNaN(tanggal.getTime())) return "-";

        return tanggal.toLocaleString("id-ID", {
            day: "2-digit",
            month: "long",
            year: "numeric",
            ...(tampilkanJam
                ? {
                    hour: "2-digit",
                    minute: "2-digit"
                }
                : {})
        });
    }


    function tampilkanFieldDetail(label, value) {
        return `
            <div class="bd-detail-field">
                <label>${label}</label>
                <div>${escapeHTML(
                    value === null || value === undefined || value === ""
                        ? "-"
                        : String(value)
                )}</div>
            </div>
        `;
    }


    
function renderDetailPermintaanDarah(data) {

    // =====================================================
    // DETAIL KOMPONEN YANG DIMINTA
    // =====================================================
    const detailKomponen = (data.detail || []).map((item, index) => `
        <tr>
            <td>${index + 1}</td>
            <td><strong>${escapeHTML(item.kode_komponen || "-")}</strong></td>
            <td>${escapeHTML(item.nama_komponen || "-")}</td>
            <td>${escapeHTML(item.nama_lain || "-")}</td>
            <td class="text-center">
                ${Number(item.jumlah_kantong || 0)} kantong
            </td>
        </tr>
    `).join("");

    // =====================================================
    // STATUS PERMINTAAN
    // =====================================================
    const status = String(data.status_permintaan || "")
        .replace(/_/g, " ");

    // =====================================================
    // DATA VERIFIKASI DAN KANTONG TERPILIH
    // =====================================================
    const verifikasi = data.verifikasi || null;

    const daftarKantong = verifikasi?.kantong || [];

    const tabelKantong = daftarKantong.map((item, index) => `
        <tr>
            <td>${index + 1}</td>
            <td>
                <strong>${escapeHTML(item.nomor_kantong || "-")}</strong>
            </td>
            <td>${escapeHTML(item.nama_komponen || "-")}</td>
            <td>${escapeHTML(item.golongan_darah || "-")}${escapeHTML(item.rhesus || "")}</td>
            <td class="text-center">
                ${Number(item.volume_ml || 0).toLocaleString("id-ID")} ml
            </td>
        </tr>
    `).join("");

    // =====================================================
    // DATA CROSSMATCH
    // =====================================================
    const crossmatch = data.crossmatch || null;

    const detailCrossmatch = crossmatch?.detail || [];

    const tabelCrossmatch = detailCrossmatch.map((item, index) => `
        <tr>
            <td>${index + 1}</td>
            <td>
                <strong>${escapeHTML(item.nomor_kantong || "-")}</strong>
            </td>
            <td>${escapeHTML(item.nama_komponen || "-")}</td>
            <td class="text-center">${escapeHTML(item.anti_a || "-")}</td>
            <td class="text-center">${escapeHTML(item.anti_b || "-")}</td>
            <td class="text-center">${escapeHTML(item.anti_d || "-")}</td>
            <td>${escapeHTML(item.kesimpulan_golongan_darah || "-")}</td>
            <td>
                <strong>${escapeHTML(item.hasil_crossmatch || "-")}</strong>
            </td>
        </tr>
    `).join("");

    // =====================================================
    // RENDER DETAIL
    // =====================================================
    el.detailPermintaanContent.innerHTML = `
        <div class="bd-detail-container">

            <!-- INFORMASI PERMINTAAN -->
            <section class="bd-detail-section">
                <div class="bd-detail-section-title">
                    <i class="fas fa-file-medical"></i>
                    Informasi Permintaan
                </div>

                <div class="bd-detail-grid">
                    ${tampilkanFieldDetail("Nomor Permintaan", data.nomor_permintaan)}
                    ${tampilkanFieldDetail(
                        "Tanggal Permintaan",
                        formatTanggalDetail(data.tanggal_permintaan)
                    )}
                    ${tampilkanFieldDetail("Status Permintaan", status)}
                    ${tampilkanFieldDetail("Prioritas", data.prioritas)}
                    ${tampilkanFieldDetail(
                        "Target Waktu Dibutuhkan",
                        formatTanggalDetail(data.target_waktu_dibutuhkan)
                    )}
                    ${tampilkanFieldDetail("Pegawai Mengajukan", data.pegawai_pengaju)}
                </div>
            </section>

            <!-- IDENTITAS PASIEN -->
            <section class="bd-detail-section">
                <div class="bd-detail-section-title">
                    <i class="fas fa-user-injured"></i>
                    Identitas Pasien
                </div>

                <div class="bd-detail-grid">
                    ${tampilkanFieldDetail("Nomor RM", data.no_rm)}
                    ${tampilkanFieldDetail("Nama Pasien", data.nama_pasien)}
                    ${tampilkanFieldDetail(
                        "Tanggal Lahir",
                        formatTanggalDetail(data.tanggal_lahir, false)
                    )}
                    ${tampilkanFieldDetail("Jenis Kelamin", data.jenis_kelamin)}
                    ${tampilkanFieldDetail("Golongan Darah", data.golongan_darah)}
                </div>
            </section>

            <!-- INFORMASI KUNJUNGAN -->
            <section class="bd-detail-section">
                <div class="bd-detail-section-title">
                    <i class="fas fa-hospital"></i>
                    Informasi Kunjungan
                </div>

                <div class="bd-detail-grid">
                    ${tampilkanFieldDetail("Nomor Kunjungan", data.nomor_kunjungan)}
                    ${tampilkanFieldDetail(
                        "Jenis Pelayanan / Instalasi",
                        data.instalasi_nama
                    )}
                    ${tampilkanFieldDetail("Ruangan Asal", data.ruangan_nama)}
                    ${tampilkanFieldDetail("Dokter Penanggung Jawab", data.nama_dokter)}
                </div>
            </section>

            <!-- DATA KLINIS -->
            <section class="bd-detail-section">
                <div class="bd-detail-section-title">
                    <i class="fas fa-heartbeat"></i>
                    Pemeriksaan Klinis
                </div>

                <div class="bd-detail-grid">
                    ${tampilkanFieldDetail("Hemoglobin (Hb)", data.hemoglobin)}
                    ${tampilkanFieldDetail("Hematokrit (Ht)", data.hematokrit)}
                    ${tampilkanFieldDetail("Trombosit", data.trombosit)}
                    ${tampilkanFieldDetail("Diagnosis", data.diagnosis)}
                </div>

                <div class="bd-detail-full">
                    ${tampilkanFieldDetail("Indikasi Transfusi", data.indikasi_transfusi)}
                </div>

                <div class="bd-detail-full">
                    ${tampilkanFieldDetail("Catatan Tambahan", data.catatan_tambahan)}
                </div>
            </section>

            <!-- KEBUTUHAN KOMPONEN DARAH -->
            <section class="bd-detail-section">
                <div class="bd-detail-section-title">
                    <i class="fas fa-tint"></i>
                    Kebutuhan Komponen Darah
                </div>

                <div class="table-container">
                    <table class="list-table">
                        <thead>
                            <tr>
                                <th>No.</th>
                                <th>Kode</th>
                                <th>Komponen Darah</th>
                                <th>Nama Lain</th>
                                <th class="text-center">Jumlah</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${detailKomponen || `
                                <tr>
                                    <td colspan="5" class="empty-cell">
                                        Tidak ada detail komponen darah.
                                    </td>
                                </tr>
                            `}
                        </tbody>
                        <tfoot>
                            <tr>
                                <th colspan="4" class="text-right">
                                    Total Kebutuhan
                                </th>
                                <th class="text-center">
                                    ${Number(data.total_kantong || 0)} kantong
                                </th>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </section>

            <!-- VERIFIKASI PERMINTAAN -->
            <section class="bd-detail-section">
                <div class="bd-detail-section-title">
                    <i class="fas fa-clipboard-check"></i>
                    Verifikasi dan Pemilihan Kantong
                </div>

                ${
                    verifikasi ? `
                        <div class="bd-detail-grid">
                            ${tampilkanFieldDetail(
                                "Petugas Verifikasi",
                                verifikasi.nama_petugas
                            )}
                            ${tampilkanFieldDetail(
                                "Tanggal Verifikasi",
                                formatTanggalDetail(verifikasi.tanggal_verifikasi)
                            )}
                            ${tampilkanFieldDetail(
                                "Jumlah Kantong Dipilih",
                                `${daftarKantong.length} kantong`
                            )}
                        </div>

                        <div class="table-container">
                            <table class="list-table">
                                <thead>
                                    <tr>
                                        <th>No.</th>
                                        <th>Nomor Kantong</th>
                                        <th>Komponen Darah</th>
                                        <th>Golongan Darah</th>
                                        <th class="text-center">Volume</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${tabelKantong || `
                                        <tr>
                                            <td colspan="5" class="empty-cell">
                                                Belum ada kantong yang dipilih.
                                            </td>
                                        </tr>
                                    `}
                                </tbody>
                            </table>
                        </div>
                    ` : `
                        <div class="empty-cell">
                            <i class="fas fa-info-circle"></i>
                            Permintaan belum diverifikasi atau belum ada kantong yang dipilih.
                        </div>
                    `
                }
            </section>

            <!-- HASIL CROSSMATCH -->
            <section class="bd-detail-section">
                <div class="bd-detail-section-title">
                    <i class="fas fa-vials"></i>
                    Pemeriksaan Crossmatch
                </div>

                ${
                    crossmatch ? `
                        <div class="bd-detail-grid">
                            ${tampilkanFieldDetail(
                                "Petugas Crossmatch",
                                crossmatch.nama_petugas
                            )}
                            ${tampilkanFieldDetail(
                                "Tanggal Pemeriksaan",
                                formatTanggalDetail(crossmatch.tanggal_pemeriksaan)
                            )}
                            ${tampilkanFieldDetail(
                                "Nomor Pemeriksaan",
                                crossmatch.bd_crossmatch_id
                            )}
                        </div>

                        <div class="bd-detail-full">
                            ${tampilkanFieldDetail(
                                "Catatan Crossmatch",
                                crossmatch.catatan_crossmatch
                            )}
                        </div>

                        <div class="table-container">
                            <table class="list-table">
                                <thead>
                                    <tr>
                                        <th>No.</th>
                                        <th>Nomor Kantong</th>
                                        <th>Komponen Darah</th>
                                        <th class="text-center">Anti-A</th>
                                        <th class="text-center">Anti-B</th>
                                        <th class="text-center">Anti-D</th>
                                        <th>Kesimpulan Golongan Darah</th>
                                        <th>Hasil Crossmatch</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${tabelCrossmatch || `
                                        <tr>
                                            <td colspan="8" class="empty-cell">
                                                Belum ada detail hasil crossmatch.
                                            </td>
                                        </tr>
                                    `}
                                </tbody>
                            </table>
                        </div>
                    ` : `
                        <div class="empty-cell">
                            <i class="fas fa-info-circle"></i>
                            Pemeriksaan crossmatch belum dilakukan.
                        </div>
                    `
                }
            </section>

        </div>
    `;
}

   
    async function bukaDetailPermintaanDarah(permintaanId) {

        if (!el.modalDetailPermintaan || !el.detailPermintaanContent) {
            console.error("Elemen modal detail tidak ditemukan.");
            return;
        }

        // Buka modal menggunakan helper yang sudah ada
        showModal(el.modalDetailPermintaan);

        el.detailPermintaanContent.innerHTML = `
            <div class="empty-state">
                <i class="fas fa-spinner fa-spin"></i>
                <strong>Memuat detail permintaan darah...</strong>
            </div>
        `;

        try {
            const response = await fetch(
                `/api/bank-darah/permintaan/${encodeURIComponent(permintaanId)}/detail`
            );

            const result = await response.json();

            if (!response.ok || result.status !== "success") {
                throw new Error(
                    result.message || "Gagal mengambil detail permintaan darah."
                );
            }

            renderDetailPermintaanDarah(result.data);

        } catch (error) {
            console.error("Error detail permintaan darah:", error);

            el.detailPermintaanContent.innerHTML = `
                <div class="empty-state">
                    <strong>Gagal memuat detail permintaan darah.</strong>
                    <p>${escapeHTML(error.message)}</p>
                </div>
            `;

            showMessage(error.message);
        }
    }



    function tutupDetailPermintaanDarah() {
        if (el.modalDetailPermintaan) {
            el.modalDetailPermintaan.style.display = "none";
        }
    }


    /* =====================================================
       ELEMENT
    ===================================================== */

    const el = {
        btnTambahPermintaan: document.getElementById("btnTambahPermintaan"),
        btnCloseModalPermintaan: document.getElementById("btnCloseModalPermintaan"),
        btnBatalPermintaan: document.getElementById("btnBatalPermintaan"),
        btnSimpanPermintaan: document.getElementById("btnSimpanPermintaan"),

        btnTambahKomponen: document.getElementById("btnTambahKomponen"),
        btnCloseKomponen: document.getElementById("btnCloseKomponen"),
        btnBatalKomponen: document.getElementById("btnBatalKomponen"),
        btnSimpanKomponen: document.getElementById("btnSimpanKomponen"),

        btnCloseDetailPermintaan: document.getElementById("btnCloseDetailPermintaan"),
        btnTutupDetailPermintaan: document.getElementById("btnTutupDetailPermintaan"),

        btnResetFilter: document.getElementById("btnResetFilter"),
        btnCariPermintaan: document.getElementById("btnCariPermintaan"),

        modalPermintaanDarah: document.getElementById("modalPermintaanDarah"),
        modalKomponenDarah: document.getElementById("modalKomponenDarah"),
        modalDetailPermintaan: document.getElementById("modalDetailPermintaan"),

        formPermintaanDarah: document.getElementById("formPermintaanDarah"),

        tbodyDetailKomponen: document.getElementById("tbodyDetailKomponen"),
        tbodyPermintaanDarah: document.getElementById("tbodyPermintaanDarah"),

        detailPermintaanContent: document.getElementById("detailPermintaanContent"),

        komponenDarah: document.getElementById("komponenDarah"),
        cariKomponenDarah: document.getElementById("cariKomponenDarah"),
        komponenAbo: document.getElementById("komponenAbo"),
        komponenRhesus: document.getElementById("komponenRhesus"),
        komponenJumlah: document.getElementById("komponenJumlah"),
        komponenVolume: document.getElementById("komponenVolume"),

        pasienNoRm: document.getElementById("pasienNoRm"),
        pasienNama: document.getElementById("pasienNama"),
        pasienTanggalLahir: document.getElementById("pasienTanggalLahir"),
        pasienJenisKelamin: document.getElementById("pasienJenisKelamin"),
        pasienGolonganDarah: document.getElementById("pasienGolonganDarah"),

        kunjunganId: document.getElementById("kunjunganId"),
        jenisPelayanan: document.getElementById("jenisPelayanan"),
        ruanganAsal: document.getElementById("ruanganAsal"),
        dokterPj: document.getElementById("dokterPj"),

        filterTanggalMulai: document.getElementById("filterTanggalMulai"),
        filterTanggalAkhir: document.getElementById("filterTanggalAkhir"),
        filterStatus: document.getElementById("filterStatus"),
        filterPencarian: document.getElementById("filterPencarian"),

        totalPermintaan: document.getElementById("totalPermintaan"),
        totalMenunggu: document.getElementById("totalMenunggu"),
        totalCrossmatch: document.getElementById("totalCrossmatch"),
        totalSelesai: document.getElementById("totalSelesai"),

        infoJumlahData: document.getElementById("infoJumlahData"),
        paginationPermintaanDarah: document.getElementById("paginationPermintaanDarah")
    };


    /* =====================================================
       STATE UI
    ===================================================== */

    let daftarKomponen = [];
    let komponenEditIndex = null;
    let dataKomponenKantong = [];

    let pasienTerpilih = null;
    let daftarKunjunganPasien = [];
    let dataPasienTerakhir = [];
    let timerPencarianPasien = null;
    let indexSuggestAktif = -1;


    /* =====================================================
       UTILITIES
    ===================================================== */

    function getElementValue(element) {
        return element ? element.value.trim() : "";
    }

    function setElementValue(element, value = "") {
        if (element) {
            element.value = value;
        }
    }

    function showModal(modal) {
        if (!modal) return;

        modal.style.display = "flex";
        modal.classList.add("show");
        document.body.style.overflow = "hidden";
    }

    function hideModal(modal) {
        if (!modal) return;

        modal.style.display = "none";
        modal.classList.remove("show");

        const modalTerbuka = document.querySelector(
            ".modal-overlay.show"
        );

        if (!modalTerbuka) {
            document.body.style.overflow = "";
        }
    }

    function closeAllModal() {
        hideModal(el.modalPermintaanDarah);
        hideModal(el.modalKomponenDarah);
        hideModal(el.modalDetailPermintaan);
    }

    function showMessage(message, icon = "warning", title = "Perhatian") {
        Swal.fire({
            icon: icon,
            title: title,
            text: message,
            confirmButtonText: "OK"
        });
    }

    function escapeHTML(value) {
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


    /* =====================================================
       MODAL PERMINTAAN
    ===================================================== */

    function bukaModalPermintaan() {
        resetFormPermintaan();

        showModal(el.modalPermintaanDarah);

        if (el.pasienNoRm) {
            el.pasienNoRm.focus();
        }
    }

    function tutupModalPermintaan() {
        hideModal(el.modalPermintaanDarah);
    }

    function resetFormPermintaan() {
        if (el.formPermintaanDarah) {
            el.formPermintaanDarah.reset();
        }

        setElementValue(document.getElementById("permintaanId"));

        setElementValue(el.pasienNoRm);
        setElementValue(el.pasienNama);
        setElementValue(el.pasienTanggalLahir);
        setElementValue(el.pasienJenisKelamin);
        setElementValue(el.pasienGolonganDarah);

        setElementValue(document.getElementById("jenisPelayanan"));
        setElementValue(document.getElementById("ruanganAsal"));
        setElementValue(document.getElementById("dokterPj"));

        if (el.kunjunganId) {
            el.kunjunganId.value = "";
        }

        if (el.detailPermintaanContent) {
            el.detailPermintaanContent.innerHTML = "";
        }

        daftarKomponen = [];
        komponenEditIndex = null;
        pasienTerpilih = null;
        daftarKunjunganPasien = [];
        dataPasienTerakhir = [];

        renderTabelKomponen();

        const suggestPasien = document.getElementById("suggestPasien");

        if (suggestPasien) {
            suggestPasien.innerHTML = "";
            suggestPasien.style.display = "none";
        }

        const judul = document.getElementById("judulModalPermintaan");

        if (judul) {
            judul.textContent = "Buat Permintaan Darah";
        }

        if (el.btnSimpanPermintaan) {
            el.btnSimpanPermintaan.textContent = "Simpan Permintaan";
        }
    }

    /* =====================================================
       GET KOMPONEN DAN STOK KANTONG DARAH
    ===================================================== */
    async function loadKomponenKantong() {
        if (!el.komponenDarah) return;

        el.komponenDarah.innerHTML = `
            <div class="empty-state">Memuat komponen darah...</div>
        `;

        try {
            const response = await fetch(
                "/api/bank-darah/permintaan/komponen-kantong"
            );

            const result = await response.json();

            if (!response.ok || result.status !== "success") {
                throw new Error(
                    result.message || "Gagal mengambil komponen darah."
                );
            }

            dataKomponenKantong = result.data || [];

            renderKomponenKantong();

        } catch (error) {
            console.error("Error GET komponen darah:", error);

            el.komponenDarah.innerHTML = `
                <div class="empty-state">
                    Gagal memuat komponen darah.
                </div>
            `;

            showMessage(error.message);
        }
    }

    
    function renderKomponenKantong() {
        if (!el.komponenDarah) return;

        const keyword = getElementValue(el.cariKomponenDarah).toLowerCase();

        const dataFilter = dataKomponenKantong.filter(item =>
            String(item.nama_komponen || "")
                .toLowerCase()
                .includes(keyword)
        );

        if (!dataFilter.length) {
            el.komponenDarah.innerHTML = `
                <div class="empty-state">
                    Komponen darah tidak ditemukan.
                </div>
            `;
            return;
        }

        el.komponenDarah.innerHTML = dataFilter.map(item => {

            const daftarKantong = Array.isArray(item.daftar_kantong)
                ? item.daftar_kantong
                : [];

            // Kelompokkan stok berdasarkan ABO dan Rhesus
            const kelompokStok = {};

            daftarKantong.forEach(kantong => {
                const golongan = String(kantong.golongan_darah || "-");
                const rhesus = String(kantong.rhesus || "-");
                const key = `${golongan}_${rhesus}`;

                if (!kelompokStok[key]) {
                    kelompokStok[key] = {
                        golongan,
                        rhesus,
                        jumlah: 0,
                        volume: 0
                    };
                }

                kelompokStok[key].jumlah += 1;
                kelompokStok[key].volume += Number(
                    kantong.volume_sisa_ml || 0
                );
            });

            const rincianStok = Object.values(kelompokStok);

            const jumlahKantong = daftarKantong.length;

            const totalVolume = daftarKantong.reduce(
                (total, kantong) =>
                    total + Number(kantong.volume_sisa_ml || 0),
                0
            );

            const tersedia = jumlahKantong > 0;

            return `
                <div class="item-komponen-darah">

                    <div class="komponen-darah-header">

                        <label class="komponen-pilihan">
                            <input
                                type="checkbox"
                                class="checkbox-komponen-darah"
                                value="${item.bd_komponen_darah_id}"
                                data-komponen-id="${item.bd_komponen_darah_id}"
                                data-komponen="${escapeHTML(item.nama_komponen)}"
                            >

                            <strong>
                                ${escapeHTML(item.nama_komponen)}
                            </strong>
                        </label>

                        <span class="${tersedia ? "tersedia" : "tidak-tersedia"}">
                            ${tersedia
                                ? `${jumlahKantong} kantong tersedia`
                                : "Stok kosong"}
                        </span>

                    </div>

                    <div class="info-stok-komponen">

                        <div class="info-stok-item">
                            <small>Jumlah Kantong</small>
                            <strong>${jumlahKantong} kantong</strong>
                        </div>

                        <div class="info-stok-item">
                            <small>Total Volume</small>
                            <strong>
                                ${totalVolume.toLocaleString("id-ID")} ml
                            </strong>
                        </div>

                    </div>

                    ${
                        rincianStok.length
                            ? `
                                <div class="rincian-stok-komponen">
                                    ${rincianStok.map(stok => `
                                        <div class="rincian-stok-item">
                                            <span>
                                                Golongan ${escapeHTML(stok.golongan)}
                                                ${escapeHTML(stok.rhesus)}
                                            </span>

                                            <strong>
                                                ${stok.jumlah} kantong
                                                (${stok.volume.toLocaleString("id-ID")} ml)
                                            </strong>
                                        </div>
                                    `).join("")}
                                </div>
                            `
                            : `
                                <div class="empty-stok-komponen">
                                    Belum ada stok tersedia untuk komponen ini.
                                </div>
                            `
                    }

                </div>
            `;

        }).join("");
    }

    el.cariKomponenDarah?.addEventListener("input", function () {
        renderKomponenKantong();
    });



    /* =====================================================
       MODAL KOMPONEN DARAH
    ===================================================== */

    async function bukaModalKomponen() {
        resetFormKomponen();

        showModal(el.modalKomponenDarah);

        await loadKomponenKantong();

        el.cariKomponenDarah?.focus();
    }

    function tutupModalKomponen() {
        hideModal(el.modalKomponenDarah);
        komponenEditIndex = null;
    }

    function resetFormKomponen() {
        if (el.cariKomponenDarah) {
            el.cariKomponenDarah.value = "";
        }

        setElementValue(el.komponenAbo);
        setElementValue(el.komponenRhesus);
        setElementValue(el.komponenJumlah, "1");
        setElementValue(el.komponenVolume);
    }


    /* =====================================================
       VALIDASI KOMPONEN
    ===================================================== */

    function validasiKomponen() {
        if (!el.komponenDarah) {
            showMessage("Elemen daftar komponen darah tidak ditemukan.");
            return false;
        }

        const checkboxTerpilih = el.komponenDarah.querySelectorAll(
            ".checkbox-komponen-darah:checked"
        );

        if (checkboxTerpilih.length === 0) {
            showMessage("Silakan pilih minimal satu komponen darah.");
            return false;
        }

        return true;
    }


    /* =====================================================
       SIMPAN KOMPONEN KE STATE UI
    ===================================================== */
    function simpanKomponen() {
        if (!validasiKomponen()) return;

        const checkboxTerpilih = el.komponenDarah.querySelectorAll(
            ".checkbox-komponen-darah:checked"
        );

        const dataTerpilih = Array.from(checkboxTerpilih).map(checkbox => ({
            bd_komponen_darah_id: Number(checkbox.value),
            nama: checkbox.dataset.komponen || "",
            abo: "",
            rhesus: "",
            jumlah: 1
        }));

        if (dataTerpilih.length === 0) {
            showMessage("Silakan pilih minimal satu komponen darah.");
            return;
        }

        daftarKomponen.push(...dataTerpilih);

        renderTabelKomponen();
        tutupModalKomponen();
    }


    /* =====================================================
       RENDER TABEL KOMPONEN
    ===================================================== */    
    function renderTabelKomponen() {
        if (!el.tbodyDetailKomponen) return;
        
        if (daftarKomponen.length === 0) {
            el.tbodyDetailKomponen.innerHTML = `
                <tr class="empty-row">
                    <td colspan="3">
                        Belum ada komponen darah ditambahkan.
                    </td>
                </tr>
            `;
            return;
        }
    
        el.tbodyDetailKomponen.innerHTML = daftarKomponen.map(
            (item, index) => {
                // Cari stok berdasarkan ID komponen darah
                const dataStok = dataKomponenKantong.find(stok =>
                    Number(stok.bd_komponen_darah_id) ===
                    Number(item.bd_komponen_darah_id)
                );
            
                const jumlahStok = Number(dataStok?.jumlah_kantong || 0);
                const tersedia = Boolean(dataStok?.tersedia) && jumlahStok > 0;
            
                return `
                    <tr>
                        <td>
                            <div class="komponen-detail-info">
                                <strong>${escapeHTML(item.nama)}</strong>
            
                                <span class="badge-stok-komponen ${tersedia ? "tersedia" : "tidak-tersedia"}">
                                    ${tersedia
                                        ? `${jumlahStok} kantong tersedia`
                                        : "Stok kosong"}
                                </span>
                            </div>
                        </td>
                                    
                        <td>
                            <input
                                type="number"
                                class="input-komponen-detail jumlah-komponen"
                                data-action="ubah-jumlah"
                                data-index="${index}"
                                min="1"
                                step="1"
                                value="${Number(item.jumlah) || 1}">
                        </td>
                                    
                        <td>
                            <div class="bd-action-group">
                                <button
                                    type="button"
                                    class="bd-action-delete"
                                    data-action="hapus-komponen"
                                    data-index="${index}"
                                    title="Hapus komponen">
                                    ✕
                                </button>
                            </div>
                        </td>
                    </tr>
                `;
            }
        ).join("");
    }




    /* =====================================================
       EDIT DAN HAPUS KOMPONEN
    ===================================================== */

    function editKomponen(index) {
        if (!daftarKomponen[index]) return;

        bukaModalKomponen(index);
    }

    async function hapusKomponen(index) {
        if (!daftarKomponen[index]) return;

        const hasil = await Swal.fire({
            icon: "warning",
            title: "Hapus Komponen?",
            text: "Komponen darah ini akan dihapus dari daftar.",
            showCancelButton: true,
            confirmButtonText: "Ya, Hapus",
            cancelButtonText: "Batal",
            confirmButtonColor: "#dc2626"
        });

        if (!hasil.isConfirmed) return;

        daftarKomponen.splice(index, 1);

        renderTabelKomponen();
    }

    if (el.tbodyDetailKomponen) {
        el.tbodyDetailKomponen.addEventListener("click", function (event) {
            const button = event.target.closest("[data-action]");

            if (!button) return;

            const index = Number(button.dataset.index);

            if (button.dataset.action === "edit-komponen") {
                editKomponen(index);
            }

            if (button.dataset.action === "hapus-komponen") {
                hapusKomponen(index);
            }
        });
    }


    /* =====================================================
       VALIDASI FORM PERMINTAAN
    ===================================================== */

    function validasiFormPermintaan() {
        if (!getElementValue(el.pasienNoRm)) {
            showMessage("Nomor rekam medis harus diisi.");
            el.pasienNoRm?.focus();
            return false;
        }

        if (!getElementValue(el.pasienNama)) {
            showMessage("Data pasien belum dipilih.");
            el.pasienNoRm?.focus();
            return false;
        }

        if (!getElementValue(el.kunjunganId)) {
            showMessage("Silakan pilih kunjungan pasien.");
            el.kunjunganId?.focus();
            return false;
        }

        if (daftarKomponen.length === 0) {
            showMessage("Tambahkan minimal satu komponen darah.");
            return false;
        }

        // Validasi jenis komponen dan jumlah kantong
        const komponenTidakValid = daftarKomponen.some(item =>
            !item.bd_komponen_darah_id ||
            !Number.isInteger(Number(item.jumlah)) ||
            Number(item.jumlah) < 1
        );

        if (komponenTidakValid) {
            showMessage(
                "Pastikan setiap komponen darah memiliki jumlah kantong minimal 1."
            );
            return false;
        }

        const indikasiTransfusi = document.getElementById("indikasiTransfusi");

        if (!getElementValue(indikasiTransfusi)) {
            showMessage("Indikasi transfusi harus diisi.");
            indikasiTransfusi?.focus();
            return false;
        }

        return true;
    }


    /* =====================================================
       SIMPAN PERMINTAAN - UI SAJA
    ===================================================== */
    async function simpanPermintaan() {
        // Validasi form
        if (!validasiFormPermintaan()) {
            return;
        }

        // Pastikan pasien dipilih dari autocomplete
        if (!pasienTerpilih || !pasienTerpilih.kunjungan_id) {
            await Swal.fire({
                icon: "warning",
                title: "Pasien Belum Dipilih",
                text: "Silakan pilih pasien dan kunjungan dari hasil pencarian.",
                confirmButtonText: "OK"
            });

            el.pasienNoRm?.focus();
            return;
        }

        const indikasiTransfusi = document.getElementById("indikasiTransfusi");
        const nilaiHb = document.getElementById("nilaiHb");
        const nilaiHt = document.getElementById("nilaiHt");
        const nilaiTrombosit = document.getElementById("nilaiTrombosit");
        const diagnosisPasien = document.getElementById("diagnosisPasien");
        const catatanPermintaan = document.getElementById("catatanPermintaan");
        const prioritasPermintaan = document.getElementById("prioritasPermintaan");
        const targetWaktu = document.getElementById("targetWaktu");

        const payload = {
            kunjungan_id: Number(pasienTerpilih.kunjungan_id),
            hemoglobin: getElementValue(nilaiHb) || null,
            hematokrit: getElementValue(nilaiHt) || null,
            trombosit: getElementValue(nilaiTrombosit) || null,
            diagnosis: getElementValue(diagnosisPasien),
            indikasi_transfusi: getElementValue(indikasiTransfusi),
            catatan_tambahan: getElementValue(catatanPermintaan),
            prioritas: getElementValue(prioritasPermintaan) || "BIASA",
            target_waktu: getElementValue(targetWaktu) || null,

            detail: daftarKomponen.map(item => ({
                bd_komponen_darah_id: Number(item.bd_komponen_darah_id),
                jumlah: Number(item.jumlah)
            }))
        };

        // Konfirmasi sebelum menyimpan
        const konfirmasi = await Swal.fire({
            icon: "question",
            title: "Ajukan Permintaan Darah?",
            text: "Pastikan data pasien dan komponen darah yang diminta sudah benar.",
            showCancelButton: true,
            confirmButtonText: "Ya, Ajukan",
            cancelButtonText: "Periksa Kembali",
            reverseButtons: true,
            focusCancel: true
        });

        if (!konfirmasi.isConfirmed) {
            return;
        }

        // Cegah pengiriman berulang
        if (el.btnSimpanPermintaan) {
            el.btnSimpanPermintaan.disabled = true;
            el.btnSimpanPermintaan.textContent = "Menyimpan...";
        }

        // Tampilkan loading
        Swal.fire({
            title: "Menyimpan Permintaan",
            text: "Mohon tunggu, data sedang diproses...",
            allowOutsideClick: false,
            allowEscapeKey: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });

        try {
            const response = await fetch(
                "/api/bank-darah/permintaan/simpan",
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify(payload)
                }
            );

            const result = await response.json();

            if (!response.ok || result.status !== "success") {
                throw new Error(
                    result.message || "Gagal menyimpan permintaan darah."
                );
            }

            // Tutup modal dan reset form
            tutupModalPermintaan();
            resetFormPermintaan();

            // Notifikasi berhasil
            await Swal.fire({
                icon: "success",
                title: "Permintaan Berhasil Diajukan",
                html: `
                    <div style="text-align:center;">
                        <p>Permintaan darah berhasil disimpan.</p>
                        <div style="
                            padding: 10px;
                            background: #f0fdf4;
                            border-radius: 8px;
                            margin: 12px 0;
                        ">
                            <strong style="font-size: 16px; color: #15803d;">
                                ${escapeHTML(result.data.nomor_permintaan)}
                            </strong>
                        </div>
                        <p>Status: <strong>DIAJUKAN</strong></p>
                    </div>
                `,
                confirmButtonText: "OK"
            });

            console.info("Permintaan darah berhasil disimpan:", result.data);

        } catch (error) {
            console.error("Error simpan permintaan darah:", error);

            Swal.fire({
                icon: "error",
                title: "Gagal Menyimpan",
                text: error.message || "Terjadi kesalahan saat menyimpan permintaan darah.",
                confirmButtonText: "Tutup"
            });

        } finally {
            if (el.btnSimpanPermintaan) {
                el.btnSimpanPermintaan.disabled = false;
                el.btnSimpanPermintaan.textContent = "Simpan Permintaan";
            }
        }
    }


    if (el.formPermintaanDarah) {
        el.formPermintaanDarah.addEventListener("submit", function (event) {
            event.preventDefault();
            simpanPermintaan();
        });
    }


    /* =====================================================
       MODAL DETAIL
    ===================================================== */

    function bukaModalDetail(permintaanId) {
        bukaDetailPermintaanDarah(permintaanId);
    }
    
    function tutupModalDetail() {
        hideModal(el.modalDetailPermintaan);
    }


    /* =====================================================
       FILTER
    ===================================================== */

    function resetFilter() {

        setDefaultTanggalFilter();

        setElementValue(el.filterStatus);
        setElementValue(el.filterPencarian);

        loadDaftarPermintaanDarah();
    }


    function cariPermintaan() {

        const mulai = getElementValue(el.filterTanggalMulai);
        const akhir = getElementValue(el.filterTanggalAkhir);

        if (mulai && akhir && mulai > akhir) {
            showMessage(
                "Tanggal mulai tidak boleh melebihi tanggal akhir."
            );
            el.filterTanggalMulai?.focus();
            return;
        }

        loadDaftarPermintaanDarah();
    }


    /* =====================================================
       EVENT MODAL PERMINTAAN
    ===================================================== */

    el.btnTambahPermintaan?.addEventListener(
        "click",
        bukaModalPermintaan
    );

    el.btnCloseModalPermintaan?.addEventListener(
        "click",
        tutupModalPermintaan
    );

    el.btnBatalPermintaan?.addEventListener(
        "click",
        tutupModalPermintaan
    );


    /* =====================================================
       EVENT MODAL KOMPONEN
    ===================================================== */

    el.btnTambahKomponen?.addEventListener(
        "click",
        function () {
            bukaModalKomponen();
        }
    );

    el.btnCloseKomponen?.addEventListener(
        "click",
        tutupModalKomponen
    );

    el.btnBatalKomponen?.addEventListener(
        "click",
        tutupModalKomponen
    );

    el.btnSimpanKomponen?.addEventListener(
        "click",
        simpanKomponen
    );


    /* =====================================================
       EVENT MODAL DETAIL
    ===================================================== */

    el.btnCloseDetailPermintaan?.addEventListener(
        "click",
        tutupModalDetail
    );

    el.btnTutupDetailPermintaan?.addEventListener(
        "click",
        tutupModalDetail
    );
    // Klik tombol detail pada tabel permintaan darah
    el.tbodyPermintaanDarah?.addEventListener("click", function (event) {
    
        const tombol = event.target.closest(
            '[data-action="detail-permintaan"]'
        );
    
        if (!tombol) return;
    
        const permintaanId = tombol.dataset.id;
    
        if (!permintaanId) {
            showMessage("ID permintaan darah tidak ditemukan.");
            return;
        }
    
        bukaModalDetail(permintaanId);
    });


    /* =====================================================
       EVENT FILTER
    ===================================================== */

    el.btnResetFilter?.addEventListener(
        "click",
        resetFilter
    );

    el.btnCariPermintaan?.addEventListener(
        "click",
        cariPermintaan
    );


    /* =====================================================
       TUTUP MODAL KLIK AREA LUAR
    ===================================================== */

    [
        el.modalPermintaanDarah,
        el.modalKomponenDarah,
        el.modalDetailPermintaan
    ].forEach(function (modal) {
        modal?.addEventListener("click", function (event) {
            if (event.target !== modal) return;

            hideModal(modal);
        });
    });


    /* =====================================================
       TUTUP MODAL DENGAN TOMBOL ESC
    ===================================================== */

    document.addEventListener("keydown", function (event) {
        if (event.key !== "Escape") return;

        const modalAktif = document.querySelector(
            ".modal-overlay.show"
        );

        if (modalAktif) {
            hideModal(modalAktif);
        }
    });


    
    /* =====================================================
       AUTOCOMPLETE PASIEN
    ===================================================== */
    
    const suggestPasien = document.getElementById("suggestPasien");
    
    async function cariKunjunganPasien(keyword) {
        try {
            const response = await fetch(
                `/api/bank-darah/permintaan/pasien/kunjungan/search?q=${encodeURIComponent(keyword)}`
            );

            const result = await response.json();

            if (!response.ok || result.status !== "success") {
                throw new Error(
                    result.message || "Gagal mencari pasien dan kunjungan."
                );
            }

            return result.data || [];

        } catch (error) {
            console.error("Error pencarian kunjungan pasien:", error);
            showMessage("Gagal mengambil data pasien dan kunjungan.");
            return [];
        }
    }
    
    function renderSuggestPasien(data) {
        if (!suggestPasien) return;

        dataPasienTerakhir = data;
        indexSuggestAktif = -1;

        if (!data.length) {
            suggestPasien.innerHTML = `
                <div class="suggest-empty">
                    Pasien tidak ditemukan.
                </div>
            `;
            suggestPasien.style.display = "block";
            return;
        }

        suggestPasien.innerHTML = data.map((pasien, index) => `
            <div class="suggest-item"
                 data-index="${index}">
                <strong>${escapeHTML(pasien.nama_pasien)}</strong>
                <span>
                    No. RM: ${escapeHTML(pasien.no_rm)}
                </span>
            </div>
        `).join("");

        suggestPasien.style.display = "block";
    }
    function updateSuggestAktif() {
        const items = suggestPasien.querySelectorAll(".suggest-item");

        items.forEach((item, index) => {
            if (index === indexSuggestAktif) {
                item.style.backgroundColor = "#e8f1ff";
                item.style.borderLeft = "3px solid #2563eb";
                item.scrollIntoView({
                    block: "nearest"
                });
            } else {
                item.style.backgroundColor = "";
                item.style.borderLeft = "";
            }
        });
    }

    function pilihSuggestAktif() {
        if (
            indexSuggestAktif < 0 ||
            indexSuggestAktif >= dataPasienTerakhir.length
        ) {
            return;
        }

        const pasien = dataPasienTerakhir[indexSuggestAktif];

        if (pasien) {
            pilihPasien(pasien);
        }
    }
    
    
    function pilihPasien(pasien) {
        pasienTerpilih = pasien;

        setElementValue(el.pasienNoRm, pasien.no_rm);
        setElementValue(el.pasienNama, pasien.nama_pasien);
        setElementValue(el.pasienTanggalLahir, pasien.tanggal_lahir);
        setElementValue(el.pasienJenisKelamin, pasien.jenis_kelamin);
        setElementValue(el.pasienGolonganDarah, pasien.golongan_darah);

        suggestPasien.innerHTML = "";
        suggestPasien.style.display = "none";

        // Simpan data kunjungan pasien yang dipilih.
        daftarKunjunganPasien = [pasien];

        // Isi nomor kunjungan ke input text.
        setElementValue(el.kunjunganId, pasien.nomor_kunjungan);

        // Tampilkan informasi kunjungan.
        tampilkanInformasiKunjungan(pasien.kunjungan_id);
    }

    function tampilkanInformasiKunjungan(kunjunganId) {
        const kunjungan = daftarKunjunganPasien.find(
            item => String(item.kunjungan_id) === String(kunjunganId)
        );

        if (!kunjungan) {
            setElementValue(el.jenisPelayanan);
            setElementValue(el.ruanganAsal);
            setElementValue(el.dokterPj);
            return;
        }

        setElementValue(el.jenisPelayanan, kunjungan.jenis_pelayanan);
        setElementValue(el.ruanganAsal, kunjungan.ruangan_nama);
        setElementValue(el.dokterPj, kunjungan.nama_dokter);
    }

    if (el.pasienNoRm && suggestPasien) {

        el.pasienNoRm.addEventListener("keydown", function (event) {
            const items = suggestPasien.querySelectorAll(".suggest-item");

            if (!items.length || suggestPasien.style.display === "none") {
                return;
            }
        
            if (event.key === "ArrowDown") {
                event.preventDefault();
            
                indexSuggestAktif++;
            
                if (indexSuggestAktif >= items.length) {
                    indexSuggestAktif = 0;
                }
            
                updateSuggestAktif();
            }
        
            else if (event.key === "ArrowUp") {
                event.preventDefault();
            
                indexSuggestAktif--;
            
                if (indexSuggestAktif < 0) {
                    indexSuggestAktif = items.length - 1;
                }
            
                updateSuggestAktif();
            }
        
            else if (event.key === "Enter") {
                if (indexSuggestAktif >= 0) {
                    event.preventDefault();
                    pilihSuggestAktif();
                }
            }
        
            else if (event.key === "Escape") {
                suggestPasien.innerHTML = "";
                suggestPasien.style.display = "none";
                indexSuggestAktif = -1;
            }
        });

        el.pasienNoRm.addEventListener("input", function () {
            const keyword = this.value.trim();

            pasienTerpilih = null;
            daftarKunjunganPasien = [];
            dataPasienTerakhir = [];

            setElementValue(el.pasienNama);
            setElementValue(el.pasienTanggalLahir);
            setElementValue(el.pasienJenisKelamin);
            setElementValue(el.pasienGolonganDarah);
            setElementValue(el.jenisPelayanan);
            setElementValue(el.ruanganAsal);
            setElementValue(el.dokterPj);
            setElementValue(el.kunjunganId);
            clearTimeout(timerPencarianPasien);

            if (keyword.length < 2) {
                suggestPasien.innerHTML = "";
                suggestPasien.style.display = "none";
                return;
            }

            timerPencarianPasien = setTimeout(async function () {
                const data = await cariKunjunganPasien(keyword);

                if (el.pasienNoRm.value.trim() !== keyword) return;

                renderSuggestPasien(data);
            }, 350);
        });

        suggestPasien.addEventListener("click", function (event) {
            const item = event.target.closest(".suggest-item");

            if (!item) return;

            const index = Number(item.dataset.index);
            const pasien = dataPasienTerakhir[index];

            if (pasien) {
                pilihPasien(pasien);
            }
        });
    }



    /* =====================================================
       INITIAL STATE
    ===================================================== */

    renderTabelKomponen();

    if (el.infoJumlahData) {
        el.infoJumlahData.textContent = "Menampilkan 0 data";
    }

    if (el.tbodyPermintaanDarah) {
        el.tbodyPermintaanDarah.innerHTML = `
            <tr>
                <td colspan="10" class="empty-cell">
                    Belum ada data permintaan darah.
                </td>
            </tr>
        `;
    }

    console.info(
        "DSmartHealth - UI Permintaan Darah berhasil diinisialisasi."
    );

});
