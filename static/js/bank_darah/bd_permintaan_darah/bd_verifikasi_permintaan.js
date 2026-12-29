
/* =========================================================
   DSMARTHEALTH - VERIFIKASI & CROSSMATCH PERMINTAAN DARAH
   UI JAVASCRIPT - SWEETALERT2
   File terpisah dari bd_permintaan_darah.js
   Belum menyimpan transaksi / mengurangi stok
========================================================= */

document.addEventListener("DOMContentLoaded", function () {
    "use strict";
    let daftarKantongDarahTersedia = [];
    let kantongDarahDipilih = [];

    /* =====================================================
       ELEMENT
    ===================================================== */

    const tbodyPermintaanDarah = document.getElementById(
        "tbodyPermintaanDarah"
    );

    if (!tbodyPermintaanDarah) return;

    let dataPermintaanAktif = null;
    let permintaanIdAktif = permintaanId;

    /* =====================================================
       UTILITIES
    ===================================================== */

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

    function formatTanggal(value) {
        if (!value) return "-";

        const tanggal = new Date(value);

        if (isNaN(tanggal.getTime())) return "-";

        return tanggal.toLocaleString("id-ID", {
            day: "2-digit",
            month: "long",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit"
        });
    }

    function tampilkanPesan(message, icon = "info") {
        Swal.fire({
            icon: icon,
            title: "Informasi",
            text: message,
            confirmButtonText: "OK"
        });
    }

    function tampilkanPesanVerifikasi(pesan, tipe = "warning") {
        const popupUtama = Swal.getPopup();

        if (!popupUtama) return;

        // Hapus pesan sebelumnya jika masih ada
        document.getElementById("bdPopupPesanVerifikasi")?.remove();

        const konfigurasi = {
            warning: {
                icon: "fa-exclamation-triangle",
                judul: "Informasi",
                warna: "#f59e0b"
            },
            error: {
                icon: "fa-times-circle",
                judul: "Terjadi Kesalahan",
                warna: "#dc2626"
            },
            success: {
                icon: "fa-check-circle",
                judul: "Berhasil",
                warna: "#16a34a"
            }
        };

        const config = konfigurasi[tipe] || konfigurasi.warning;

        const overlay = document.createElement("div");
        overlay.id = "bdPopupPesanVerifikasi";
        overlay.className = "bd-popup-penolakan";

        overlay.innerHTML = `
            <div class="bd-popup-penolakan-card">

                <div class="bd-popup-penolakan-header">
                    <div class="bd-popup-penolakan-icon"
                         style="color:${config.warna}">
                        <i class="fas ${config.icon}"></i>
                    </div>

                    <div>
                        <h3>${config.judul}</h3>
                        <p>Verifikasi Permintaan Darah</p>
                    </div>
                </div>

                <div class="bd-popup-penolakan-info">
                    <p>${escapeHTML(pesan)}</p>
                </div>

                <div class="bd-popup-penolakan-actions">
                    <button
                        type="button"
                        class="bd-btn-konfirmasi-penolakan"
                        id="bdTutupPesanVerifikasi">
                        OK
                    </button>
                </div>

            </div>
        `;

        popupUtama.appendChild(overlay);

        overlay.querySelector("#bdTutupPesanVerifikasi")
            .addEventListener("click", function () {
                overlay.remove();
            });
    }

    /* =====================================================
       LOAD DETAIL PERMINTAAN
    ===================================================== */

    async function bukaVerifikasiPermintaan(permintaanId) {
        if (!permintaanId) return;
        permintaanIdAktif = Number(permintaanId);

        if (!Number.isInteger(permintaanIdAktif) || permintaanIdAktif <= 0) {
            tampilkanPesan(
                "ID permintaan darah tidak valid.",
                "error"
            );
            return;
        }

        dataPermintaanAktif = null;
        kantongDarahDipilih = [];

        Swal.fire({
            title: "Verifikasi Permintaan Darah Dari Ruangan",
            html: `
                <div class="bd-verifikasi-loading">
                    <i class="fas fa-spinner fa-spin"></i>
                    <p>Memuat detail permintaan darah...</p>
                </div>
            `,
            width: "1100px",
            showConfirmButton: false,
            showCloseButton: true,
            allowOutsideClick: false,
            allowEscapeKey: true,
            didOpen: function () {
                Swal.showLoading();
            }
        });

        try {
            const response = await fetch(
                `/api/bank-darah/permintaan/${encodeURIComponent(permintaanId)}/detail`
            );

            const result = await response.json();

            if (!response.ok || result.status !== "success") {
                throw new Error(
                    result.message || "Gagal mengambil detail permintaan."
                );
            }

            dataPermintaanAktif = result.data;

            Swal.hideLoading();           
            
            let modePenolakan = false;

            Swal.update({
                title: "Verifikasi Permintaan Darah",
                html: renderVerifikasiCrossmatch(result.data),
                width: "1100px",
            
                showConfirmButton: true,
                showDenyButton: true,
                showCancelButton: true,
            
                confirmButtonText: `
                    <i class="fas fa-save"></i>
                    Simpan Verifikasi Permintaan
                `,
            
                denyButtonText: `
                    <i class="fas fa-times-circle"></i>
                    Tolak Permintaan
                `,
            
                cancelButtonText: "Tutup",
            
                confirmButtonColor: "#2563eb",
                denyButtonColor: "#dc2626",
                cancelButtonColor: "#64748b",
            
                focusConfirm: false,
            
                preConfirm: function () {
                    simpanVerifikasi();
                    return false;
                },
            
                
                preDeny: function () {
                
                    // Cegah popup alasan dibuat berulang
                    if (document.getElementById("bdPopupPenolakan")) {
                        return false;
                    }
                
                    const popupUtama = Swal.getPopup();
                
                    if (!popupUtama) return false;
                
                    const nomorPermintaan =
                        dataPermintaanAktif?.nomor_permintaan || "-";
                
                    // Buat popup alasan penolakan di atas popup utama
                    const overlay = document.createElement("div");
                
                    overlay.id = "bdPopupPenolakan";
                    overlay.className = "bd-popup-penolakan";
                
                    overlay.innerHTML = `
                        <div class="bd-popup-penolakan-card">
                
                            <div class="bd-popup-penolakan-header">
                                <div class="bd-popup-penolakan-icon">
                                    <i class="fas fa-exclamation-triangle"></i>
                                </div>
                
                                <div>
                                    <h3>Tolak Permintaan Darah</h3>
                                    <p>Konfirmasi penolakan permintaan</p>
                                </div>
                            </div>
                
                            <div class="bd-popup-penolakan-info">
                                <strong>Permintaan akan ditolak.</strong>
                                <p>
                                    Nomor Permintaan:
                                    <b>${escapeHTML(nomorPermintaan)}</b>
                                </p>
                            </div>
                
                            <div class="bd-popup-penolakan-form">
                                <label for="bdAlasanPenolakan">
                                    Alasan Penolakan
                                    <span>*</span>
                                </label>
                
                                <textarea
                                    id="bdAlasanPenolakan"
                                    rows="4"
                                    placeholder="Tuliskan alasan penolakan permintaan darah..."
                                ></textarea>
                
                                <small>Alasan penolakan wajib diisi.</small>
                
                                <div
                                    id="bdValidasiPenolakan"
                                    class="bd-validasi-penolakan"
                                    style="display:none;">
                                </div>
                            </div>
                
                            <div class="bd-popup-penolakan-actions">
                
                                <button
                                    type="button"
                                    class="bd-btn-batal-penolakan"
                                    id="bdBatalPenolakan">
                                    Batal
                                </button>
                
                                <button
                                    type="button"
                                    class="bd-btn-konfirmasi-penolakan"
                                    id="bdKonfirmasiPenolakan">
                                    <i class="fas fa-times-circle"></i>
                                    Konfirmasi Penolakan
                                </button>
                
                            </div>
                
                        </div>
                    `;
                
                    popupUtama.appendChild(overlay);
                
                    // Fokus ke alasan
                    const textarea = overlay.querySelector(
                        "#bdAlasanPenolakan"
                    );
                
                    setTimeout(() => textarea.focus(), 100);
                
                    // Tombol batal: tutup overlay saja
                    overlay.querySelector("#bdBatalPenolakan")
                        .addEventListener("click", function () {
                            overlay.remove();
                        });
                    
                    // Tombol konfirmasi: UI saja, belum menyimpan
                    overlay.querySelector("#bdKonfirmasiPenolakan")
                        .addEventListener("click", function () {
                        
                            const alasan = textarea.value.trim();
                        
                            const validasi = overlay.querySelector(
                                "#bdValidasiPenolakan"
                            );
                        
                            if (!alasan) {
                                validasi.textContent =
                                    "Alasan penolakan wajib diisi.";
                            
                                validasi.style.display = "block";
                                textarea.focus();
                            
                                return;
                            }
                        
                            validasi.textContent =
                                "Alasan berhasil diisi. Proses penyimpanan belum diaktifkan.";
                        
                            validasi.style.display = "block";
                        });
                    
                    return false;
                }

            });
            setTimeout(() => {
                const btnTambah = document.getElementById(
                    "btnTambahKantongDarah"
                );
            
                if (btnTambah) {
                    btnTambah.addEventListener(
                        "click",
                        bukaPopupPilihKantong
                    );
                }
            }, 100);
        } catch (error) {
            console.error(
                "Error membuka verifikasi permintaan darah:",
                error
            );

            Swal.fire({
                icon: "error",
                title: "Gagal Memuat Data",
                text: error.message,
                confirmButtonText: "OK"
            });
        }
    }

    
    async function bukaPopupPilihKantong() {

        const btnTambah = document.getElementById(
            "btnTambahKantongDarah"
        );

        if (!btnTambah) return;

        // Pastikan popup utama masih aktif
        const popupUtama = Swal.getPopup();

        if (!popupUtama) return;

        // Cegah klik berulang
        if (btnTambah.disabled) return;

        const teksAwal = btnTambah.innerHTML;

        btnTambah.disabled = true;
        btnTambah.innerHTML = `
            <i class="fas fa-spinner fa-spin"></i>
            Memuat Stok...
        `;

        try {

            const response = await fetch(
                "/api/bank-darah/permintaan/komponen-kantong"
            );

            const result = await response.json();

            if (!response.ok || result.status !== "success") {
                throw new Error(
                    result.message || "Gagal mengambil stok kantong."
                );
            }

            daftarKantongDarahTersedia = result.data || [];

            // Popup utama tidak pernah ditutup.
            // Overlay pemilihan ditambahkan ke popup utama.
            await tampilkanPilihanKantong();

        } catch (error) {

            console.error(
                "Error mengambil stok kantong:",
                error
            );

            // Tampilkan pesan di popup utama, bukan Swal.fire()
            const pesan = document.createElement("div");

            pesan.className = "bd-verifikasi-info";
            pesan.style.color = "#dc2626";
            pesan.textContent = error.message;

            const container = popupUtama.querySelector(
                ".bd-verifikasi-container"
            );

            if (container) {
                container.prepend(pesan);
            }

        } finally {

            // Kembalikan tombol jika popup utama masih terbuka
            if (btnTambah.isConnected) {
                btnTambah.disabled = false;
                btnTambah.innerHTML = teksAwal;
            }
        }
    }

    
    async function tampilkanPilihanKantong() {

        document.getElementById("bdPopupPilihKantong")?.remove();

        const popupUtama = Swal.getPopup();
        if (!popupUtama) return;

        // Semua master komponen ditampilkan
        const semuaKomponen = daftarKantongDarahTersedia || [];

        if (!semuaKomponen.length) {
            tampilkanPesanOverlay(
                "Stok komponen darah belum tersedia."
            );
            return;
        }

        const htmlKomponen = semuaKomponen.map((komponen, index) => {

            const daftarKantong = komponen.daftar_kantong || [];
            const jumlah = daftarKantong.length;

            const htmlKantong = jumlah
                ? daftarKantong.map(kantong => {

                    const id = Number(
                        kantong.bd_penerimaan_darah_detail_id
                    );

                    const sudahDipilih = kantongDarahDipilih.some(
                        item =>
                            Number(item.bd_penerimaan_darah_detail_id) === id
                    );

                    return `
                        <label class="bd-item-pilih-kantong
                            ${sudahDipilih ? "sudah-dipilih" : ""}">

                            <input
                                type="checkbox"
                                class="bd-checkbox-kantong"
                                value="${id}"
                                data-komponen="${komponen.bd_komponen_darah_id}"
                                ${sudahDipilih ? "disabled checked" : ""}
                            >

                            <span class="bd-item-kantong-nomor">
                                ${escapeHTML(kantong.nomor_kantong)}
                            </span>

                            <span>
                                ${escapeHTML(kantong.golongan_darah)}
                                ${escapeHTML(kantong.rhesus)}
                            </span>

                            <span>
                                ${Number(kantong.volume_ml || 0)
                                    .toLocaleString("id-ID")} ml
                            </span>

                            <span>
                                ${escapeHTML(kantong.tanggal_kedaluwarsa || "-")}
                            </span>

                            <span class="bd-item-kantong-status">
                                ${sudahDipilih
                                    ? "Sudah dipilih"
                                    : "Tersedia"}
                            </span>

                        </label>
                    `;
                }).join("")
                : `
                    <div class="bd-komponen-tanpa-stok">
                        <i class="fas fa-box-open"></i>
                        Tidak ada kantong tersedia untuk komponen ini.
                    </div>
                `;

            return `
                <div class="bd-komponen-accordion">

                    <button type="button"
                        class="bd-komponen-accordion-header"
                        data-komponen-index="${index}">

                        <div class="bd-komponen-accordion-info">
                            <strong>
                                ${escapeHTML(komponen.nama_komponen)}
                            </strong>
                            <small>
                                ${escapeHTML(komponen.kode_komponen)}
                            </small>
                        </div>

                        <div class="bd-komponen-accordion-right">

                            <span class="bd-komponen-jumlah
                                ${jumlah ? "tersedia" : "kosong"}">
                                ${jumlah} kantong
                            </span>

                            <i class="fas fa-chevron-down"></i>

                        </div>
                    </button>

                    <div class="bd-komponen-accordion-content"
                        id="bdKomponenContent${index}">

                        ${jumlah ? `
                            <div class="bd-list-kantong-header">
                                <span>Nomor Kantong</span>
                                <span>Golongan</span>
                                <span>Volume</span>
                                <span>Kedaluwarsa</span>
                                <span>Status</span>
                            </div>
                        ` : ""}

                        ${htmlKantong}

                    </div>

                </div>
            `;
        }).join("");

        const overlay = document.createElement("div");

        overlay.id = "bdPopupPilihKantong";
        overlay.className = "bd-popup-pilih-kantong";

        overlay.innerHTML = `
            <div class="bd-popup-pilih-kantong-card">

                <div class="bd-popup-pilih-kantong-header">
                    <div>
                        <h3>Tambah Kantong Darah</h3>
                        <p>
                            Pilih kantong darah dari komponen yang tersedia.
                        </p>
                    </div>

                    <button type="button"
                        class="bd-popup-pilih-kantong-close"
                        id="btnTutupPilihKantong">
                        <i class="fas fa-times"></i>
                    </button>
                </div>

                <div class="bd-popup-pilih-kantong-body">

                    <div class="bd-list-komponen-kantong">
                        ${htmlKomponen}
                    </div>

                </div>

                <div class="bd-popup-pilih-kantong-footer">

                    <div class="bd-jumlah-pilihan-kantong">
                        <strong id="bdJumlahKantongDipilih">0</strong>
                        kantong dipilih
                    </div>

                    <div class="bd-popup-pilih-kantong-actions">

                        <button type="button"
                            class="bd-btn-konfirmasi-pilih-kantong"
                            id="btnKonfirmasiPilihKantong">
                            <i class="fas fa-plus"></i>
                            Tambahkan Kantong
                        </button>

                        <button type="button"
                            class="bd-btn-batal-pilih-kantong"
                            id="btnBatalPilihKantong">
                            Batal
                        </button>

                    </div>

                </div>

            </div>
        `;

        popupUtama.appendChild(overlay);

        // Accordion buka-tutup
        overlay.querySelectorAll(".bd-komponen-accordion-header")
            .forEach(button => {

                button.addEventListener("click", function () {

                    const index = this.dataset.komponenIndex;

                    const content = document.getElementById(
                        `bdKomponenContent${index}`
                    );

                    const sedangTerbuka = content.classList.contains("active");

                    content.classList.toggle("active", !sedangTerbuka);
                    this.classList.toggle("active", !sedangTerbuka);
                });
            });

        // Hitung jumlah checkbox dipilih
        function updateJumlahPilihan() {

            const jumlah = overlay.querySelectorAll(
                ".bd-checkbox-kantong:checked:not(:disabled)"
            ).length;

            const elJumlah = overlay.querySelector(
                "#bdJumlahKantongDipilih"
            );

            if (elJumlah) {
                elJumlah.textContent = jumlah;
            }
        }

        overlay.querySelectorAll(".bd-checkbox-kantong")
            .forEach(input => {
                input.addEventListener("change", updateJumlahPilihan);
            });

        // Tutup overlay saja
        function tutupOverlay() {
            overlay.remove();
        }

        overlay.querySelector("#btnTutupPilihKantong")
            .addEventListener("click", tutupOverlay);

        overlay.querySelector("#btnBatalPilihKantong")
            .addEventListener("click", tutupOverlay);

        // Konfirmasi pemilihan kantong
        overlay.querySelector("#btnKonfirmasiPilihKantong")
            .addEventListener("click", function () {

                const terpilih = overlay.querySelectorAll(
                    ".bd-checkbox-kantong:checked:not(:disabled)"
                );

                if (!terpilih.length) {
                    tampilkanPesanOverlay(
                        "Pilih minimal satu kantong darah."
                    );
                    return;
                }

                const kantongBaru = [];

                terpilih.forEach(input => {

                    const id = Number(input.value);
                    const komponenId = Number(input.dataset.komponen);

                    const komponen = semuaKomponen.find(
                        item =>
                            Number(item.bd_komponen_darah_id) === komponenId
                    );

                    const kantong = komponen?.daftar_kantong.find(
                        item =>
                            Number(item.bd_penerimaan_darah_detail_id) === id
                    );

                    if (!komponen || !kantong) return;

                    const sudahAda = kantongDarahDipilih.some(
                        item =>
                            Number(item.bd_penerimaan_darah_detail_id) === id
                    );

                    if (sudahAda) return;

                    kantongBaru.push({
                        ...kantong,
                        bd_komponen_darah_id: komponenId,
                        kode_komponen: komponen.kode_komponen,
                        nama_komponen: komponen.nama_komponen,
                        hasil_crossmatch: null
                    });
                });

                if (!kantongBaru.length) {
                    tampilkanPesanOverlay(
                        "Kantong yang dipilih sudah ada dalam daftar."
                    );
                    return;
                }

                kantongDarahDipilih.push(...kantongBaru);

                renderDaftarKantongDipilih();

                tutupOverlay();
            });
    }

    function renderDaftarKantongDipilih() {

        const container = Swal.getPopup()?.querySelector(
            "#bdDaftarKantongDipilih"
        );

        if (!container) return;

        if (!kantongDarahDipilih.length) {

            container.innerHTML = `
                <div class="bd-kantong-empty">
                    <i class="fas fa-box-open"></i>
                    <strong>Belum Ada Kantong Darah Dipilih</strong>
                    <span>
                        Silakan tambahkan kantong darah yang akan
                        diberikan kepada pasien.
                    </span>
                </div>
            `;

            return;
        }

        const rows = kantongDarahDipilih.map((kantong, index) => {

            return `
                <tr>
                    <td>${index + 1}</td>

                    <td>
                        <strong>
                            ${escapeHTML(kantong.nomor_kantong)}
                        </strong>
                    </td>

                    <td>
                        ${escapeHTML(kantong.kode_komponen)}
                        - ${escapeHTML(kantong.nama_komponen)}
                    </td>

                    <td>
                        ${escapeHTML(kantong.golongan_darah)}
                        ${escapeHTML(kantong.rhesus)}
                    </td>

                    <td>
                        ${Number(kantong.volume_ml || 0)
                            .toLocaleString("id-ID")} ml
                    </td>

                    <td>
                        ${escapeHTML(kantong.tanggal_kedaluwarsa || "-")}
                    </td>

                    <td>
                        <span class="bd-status-kantong-terpilih">
                            Dipilih
                        </span>
                    </td>

                    <td>
                        <button type="button"
                            class="bd-btn-hapus-kantong"
                            data-index="${index}"
                            title="Hapus kantong">
                            <i class="fas fa-trash"></i>
                        </button>
                    </td>
                </tr>
            `;
        }).join("");

        container.innerHTML = `
            <div class="bd-daftar-kantong-terpilih">

                <div class="bd-kantong-terpilih-summary">
                    <strong>Kantong Darah yang Dipilih</strong>
                    <span>
                        ${kantongDarahDipilih.length} kantong
                    </span>
                </div>

                <div class="bd-kantong-terpilih-table-wrapper">
                    <table class="bd-kantong-terpilih-table">

                        <thead>
                            <tr>
                                <th>No.</th>
                                <th>Nomor Kantong</th>
                                <th>Komponen</th>
                                <th>Golongan</th>
                                <th>Volume</th>
                                <th>Kedaluwarsa</th>
                                <th>Status</th>
                                <th>Aksi</th>
                            </tr>
                        </thead>

                        <tbody>
                            ${rows}
                        </tbody>

                    </table>
                </div>

            </div>
        `;

        // Event hapus kantong
        container.querySelectorAll(".bd-btn-hapus-kantong")
            .forEach(button => {

                button.addEventListener("click", function () {

                    const index = Number(this.dataset.index);

                    if (
                        !Number.isInteger(index) ||
                        index < 0 ||
                        index >= kantongDarahDipilih.length
                    ) {
                        return;
                    }

                    kantongDarahDipilih.splice(index, 1);

                    renderDaftarKantongDipilih();
                });
            });
    }

    // Pesan validasi tanpa menutup popup utama
    function tampilkanPesanOverlay(pesan) {

        const overlay = document.getElementById(
            "bdPopupPilihKantong"
        );

        if (!overlay) return;

        let notifikasi = overlay.querySelector(
            ".bd-pilih-kantong-notifikasi"
        );

        if (!notifikasi) {

            notifikasi = document.createElement("div");
            notifikasi.className = "bd-pilih-kantong-notifikasi";

            const body = overlay.querySelector(
                ".bd-popup-pilih-kantong-body"
            );

            body.prepend(notifikasi);
        }

        notifikasi.innerHTML = `
            <i class="fas fa-exclamation-circle"></i>
            ${escapeHTML(pesan)}
        `;
    }


    function hapusKantongDipilih(index) {
        kantongDarahDipilih.splice(index, 1);
        renderDaftarKantongDipilih();
    }

    /* =====================================================
       RENDER INFORMASI PASIEN
    ===================================================== */

    function renderInformasiPasien(data) {
        return `
            <section class="bd-verifikasi-section">

                <div class="bd-verifikasi-section-title">
                    <i class="fas fa-user-injured"></i>
                    Informasi Pasien
                </div>

                <div class="bd-verifikasi-info-grid">

                    <div class="bd-verifikasi-info-item">
                        <label>Nomor Permintaan</label>
                        <strong>
                            ${escapeHTML(data.nomor_permintaan || "-")}
                        </strong>
                    </div>

                    <div class="bd-verifikasi-info-item">
                        <label>Tanggal Permintaan</label>
                        <strong>
                            ${escapeHTML(formatTanggal(data.tanggal_permintaan))}
                        </strong>
                    </div>

                    <div class="bd-verifikasi-info-item">
                        <label>Nomor RM</label>
                        <strong>
                            ${escapeHTML(data.no_rm || "-")}
                        </strong>
                    </div>

                    <div class="bd-verifikasi-info-item">
                        <label>Nama Pasien</label>
                        <strong>
                            ${escapeHTML(data.nama_pasien || "-")}
                        </strong>
                    </div>

                    <div class="bd-verifikasi-info-item">
                        <label>Nomor Kunjungan</label>
                        <strong>
                            ${escapeHTML(data.nomor_kunjungan || "-")}
                        </strong>
                    </div>

                    <div class="bd-verifikasi-info-item">
                        <label>Ruangan Asal</label>
                        <strong>
                            ${escapeHTML(data.ruangan_nama || "-")}
                        </strong>
                    </div>

                    <div class="bd-verifikasi-info-item">
                        <label>Dokter Penanggung Jawab</label>
                        <strong>
                            ${escapeHTML(data.nama_dokter || "-")}
                        </strong>
                    </div>

                    <div class="bd-verifikasi-info-item">
                        <label>Golongan Darah Pasien</label>
                        <strong>
                            ${escapeHTML(data.golongan_darah || "-")}
                        </strong>
                    </div>

                </div>
            </section>
        `;
    }

    /* =====================================================
       RENDER PERMINTAAN KOMPONEN
    ===================================================== */

    function renderDaftarPermintaan(data) {
        const detail = Array.isArray(data.detail)
            ? data.detail
            : [];

        const rows = detail.map((item, index) => `
            <tr>
                <td>${index + 1}</td>

                <td>
                    <strong>
                        ${escapeHTML(item.kode_komponen || "-")}
                    </strong>
                </td>

                <td>
                    ${escapeHTML(item.nama_komponen || "-")}
                </td>

                <td class="text-center">
                    <strong>
                        ${Number(item.jumlah_kantong || 0)} kantong
                    </strong>
                </td>
            </tr>
        `).join("");

        return `
            <section class="bd-verifikasi-section">

                <div class="bd-verifikasi-section-title">
                    <i class="fas fa-file-medical"></i>
                    Permintaan dari Ruangan
                </div>

                <div class="bd-verifikasi-note">
                    Jumlah berikut merupakan kebutuhan yang diajukan
                    oleh ruangan. Penentuan nomor kantong dan jumlah
                    yang diberikan dilakukan oleh petugas Bank Darah.
                </div>

                <div class="table-container">
                    <table class="list-table">
                        <thead>
                            <tr>
                                <th>No.</th>
                                <th>Kode</th>
                                <th>Komponen Darah</th>
                                <th class="text-center">Jumlah Diminta</th>
                            </tr>
                        </thead>

                        <tbody>
                            ${rows || `
                                <tr>
                                    <td colspan="4" class="empty-cell">
                                        Tidak ada detail komponen darah.
                                    </td>
                                </tr>
                            `}
                        </tbody>
                    </table>
                </div>

            </section>
        `;
    }

    /* =====================================================
       RENDER PEMILIHAN KANTONG
    ===================================================== */

    function renderPemilihanKantong(data) {
        const detail = Array.isArray(data.detail)
            ? data.detail
            : [];

        return `
            <section class="bd-verifikasi-section">

                <div class="bd-verifikasi-section-title">
                    <i class="fas fa-tint"></i>
                    Penentuan Kantong Darah oleh Petugas
                </div>

                <div class="bd-verifikasi-note">
                    Pilih nomor kantong yang akan diberikan kepada pasien.
                    Setiap kantong harus menjalani pencatatan hasil crossmatch.
                </div>

                <div id="bdDaftarKantongCrossmatch">

                    ${detail.map((item, index) => `
                        <div class="bd-crossmatch-komponen"
                             data-komponen-index="${index}">

                            <div class="bd-crossmatch-komponen-header">
                                <div>
                                    <strong>
                                        ${escapeHTML(item.nama_komponen || "-")}
                                    </strong>

                                    <small>
                                        Jumlah diminta:
                                        ${Number(item.jumlah_kantong || 0)}
                                        kantong
                                    </small>
                                </div>
                            </div>

                            <div class="bd-crossmatch-table-wrapper">
                                <table class="list-table bd-crossmatch-table">
                                    <thead>
                                        <tr>
                                            <th>No.</th>
                                            <th>Nomor Kantong</th>
                                            <th>Golongan Darah</th>
                                            <th>Volume</th>
                                            <th>Hasil Crossmatch</th>
                                            <th>Keterangan</th>
                                        </tr>
                                    </thead>

                                    <tbody>
                                        <tr>
                                            <td colspan="6" class="empty-cell">
                                                Nomor kantong akan dipilih
                                                dari daftar stok Bank Darah.
                                            </td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>

                            <div class="bd-crossmatch-action">
                                <button
                                    type="button"
                                    class="btn-secondary bd-btn-tambah-kantong"
                                    data-komponen-index="${index}"
                                    disabled>
                                    <i class="fas fa-plus"></i>
                                    Tambah Kantong
                                </button>

                                <small>
                                    Pemilihan kantong akan diaktifkan
                                    setelah daftar stok dihubungkan.
                                </small>
                            </div>

                        </div>
                    `).join("")}

                </div>
            </section>
        `;
    }

    /* =====================================================
       RENDER CATATAN PETUGAS
    ===================================================== */

    function renderCatatanPetugas() {
        return `
            <section class="bd-verifikasi-section">

                <div class="bd-verifikasi-section-title">
                    <i class="fas fa-notes-medical"></i>
                    Catatan Petugas Bank Darah
                </div>

                <div class="bd-verifikasi-form-group">
                    <label for="bdCatatanVerifikasi">
                        Catatan / Keterangan
                    </label>

                    <textarea
                        id="bdCatatanVerifikasi"
                        rows="3"
                        placeholder="Masukkan catatan verifikasi permintaan darah..."></textarea>
                </div>

            </section>
        `;
    }

    /* =====================================================
       RENDER UTAMA
    ===================================================== */
    
    function renderVerifikasiCrossmatch(data) {
        return `
            <div class="bd-verifikasi-container">

                ${renderInformasiPasien(data)}

                <!-- PERMINTAAN DARI RUANGAN -->
                <section class="bd-verifikasi-section">

                    <div class="bd-verifikasi-section-title">
                        <i class="fas fa-file-medical"
                           style="color:#2563eb;"></i>
                        Permintaan dari Ruangan
                    </div>

                    <div class="bd-verifikasi-info">
                        Jumlah berikut merupakan kebutuhan yang diajukan
                        oleh ruangan. Petugas Bank Darah menentukan sendiri
                        kantong yang akan diberikan kepada pasien.
                    </div>

                    ${renderDaftarPermintaan(data)}

                </section>

                <!-- PENENTUAN KANTONG OLEH PETUGAS -->
                <section class="bd-verifikasi-section">

                    <div class="bd-verifikasi-section-title">
                        <i class="fas fa-tint"
                           style="color:#2563eb;"></i>
                        Penentuan Kantong Darah oleh Petugas
                    </div>

                    <div class="bd-verifikasi-info">
                        Pilih kantong darah berdasarkan stok yang tersedia.
                        Kantong yang diberikan tidak harus sama dengan
                        pilihan awal ruangan, tetapi harus sesuai kebutuhan
                        medis pasien.
                    </div>

                    <div id="bdDaftarKantongDipilih">

                        <div class="bd-kantong-empty">
                            <i class="fas fa-box-open"></i>
                            <strong>Belum Ada Kantong Darah Dipilih</strong>
                            <span>
                                Silakan tambahkan kantong darah yang akan
                                diberikan kepada pasien.
                            </span>
                        </div>

                    </div>

                    <div class="bd-kantong-toolbar">
                        <button
                            type="button"
                            class="bd-btn-tambah-kantong"
                            id="btnTambahKantongDarah">
                            <i class="fas fa-plus"></i>
                            Tambah Kantong
                        </button>

                        <span>
                            Penentuan nomor kantong dilakukan oleh
                            petugas Bank Darah.
                        </span>
                    </div>

                </section>

                ${renderCatatanPetugas()}

            </div>
        `;
    }



    /* =====================================================
       SIMPAN VERIFIKASI
       BELUM TERHUBUNG KE BACKEND
    ===================================================== */    
    async function simpanVerifikasi() {
        if (!dataPermintaanAktif || !permintaanIdAktif) {
            tampilkanPesanVerifikasi(
                "Data permintaan darah belum tersedia.",
                "warning"
            );
            return;
        }

        if (!kantongDarahDipilih.length) {
            tampilkanPesanVerifikasi(
                "Silakan pilih kantong darah terlebih dahulu.",
                "warning"
            );
            return;
        }

        // =================================================
        // DETAIL PERMINTAAN SEBAGAI REFERENSI
        // =================================================

        const detailPermintaan = Array.isArray(dataPermintaanAktif.detail)
            ? dataPermintaanAktif.detail
            : [];

        // =================================================
        // VALIDASI ID BATCH
        // =================================================

        const batchIds = kantongDarahDipilih.map(
            kantong => Number(kantong.bd_batch_kantong_stok_id)
        );

        if (
            batchIds.some(id => !Number.isInteger(id) || id <= 0) ||
            new Set(batchIds).size !== batchIds.length
        ) {
            tampilkanPesanVerifikasi(
                "ID batch tidak valid atau terdapat kantong yang dipilih lebih dari sekali.",
                "error"
            );
            return;
        }

        // =================================================
        // CEK PERBEDAAN DENGAN ORDER
        // Hanya informasi, tidak membatalkan verifikasi
        // =================================================

        const informasiPerbedaan = [];

        for (const item of detailPermintaan) {
            const komponenId = Number(item.bd_komponen_darah_id);
            const jumlahDiminta = Number(item.jumlah_kantong || 0);

            const jumlahDipilih = kantongDarahDipilih.filter(
                kantong =>
                    Number(kantong.bd_komponen_darah_id) === komponenId
            ).length;

            if (jumlahDipilih !== jumlahDiminta) {
                informasiPerbedaan.push(
                    `${item.nama_komponen}: diminta ${jumlahDiminta} kantong, dipilih ${jumlahDipilih} kantong.`
                );
            }
        }

        const komponenDiminta = detailPermintaan.map(
            item => Number(item.bd_komponen_darah_id)
        );

        const komponenTambahan = [
            ...new Set(
                kantongDarahDipilih
                    .filter(
                        kantong =>
                            !komponenDiminta.includes(
                                Number(kantong.bd_komponen_darah_id)
                            )
                    )
                    .map(kantong => kantong.nama_komponen || "Komponen lain")
            )
        ];

        if (komponenTambahan.length) {
            informasiPerbedaan.push(
                `Komponen tambahan yang dipilih: ${komponenTambahan.join(", ")}.`
            );
        }

        // =================================================
        // BENTUK DATA KANTONG AKTUAL
        // =================================================

        const detailVerifikasi = kantongDarahDipilih.map(kantong => {
            const detailCocok = detailPermintaan.find(
                item =>
                    Number(item.bd_komponen_darah_id) ===
                    Number(kantong.bd_komponen_darah_id)
            );

            return {
                bd_permintaan_ruangan_detail_id: detailCocok
                    ? Number(detailCocok.bd_permintaan_ruangan_detail_id)
                    : null,

                bd_batch_kantong_stok_id:
                    Number(kantong.bd_batch_kantong_stok_id)
            };
        });

        // =================================================
        // KONFIRMASI INFORMASI PERBEDAAN
        // =================================================

        if (informasiPerbedaan.length) {
            tampilkanPesanVerifikasi(
                "Perhatian: Pilihan kantong berbeda dengan permintaan ruangan.\n\n" +
                informasiPerbedaan.join("\n") +
                "\n\nPilihan kantong petugas tetap akan diproses.",
                "warning"
            );
        }

        // =================================================
        // PAYLOAD
        // =================================================

        const keterangan = document
            .getElementById("bdCatatanVerifikasi")
            ?.value.trim() || "";

        const payload = {
            keterangan_verifikasi: keterangan,
            detail: detailVerifikasi
        };

        // =================================================
        // SIMPAN VERIFIKASI
        // =================================================

        try {
            Swal.showLoading();

            const response = await fetch(
                `/api/bank-darah/permintaan/${encodeURIComponent(permintaanIdAktif)}/verifikasi`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify(payload)
                }
            );

            const responseText = await response.text();

            let result;

            try {
                result = JSON.parse(responseText);
            } catch (error) {
                console.error("Respons API bukan JSON:", responseText);
            
                throw new Error(
                    `Server mengembalikan HTML atau respons tidak valid. HTTP ${response.status}. Periksa Console dan Network.`
                );
            }

            if (!response.ok || result.status !== "success") {
                throw new Error(
                    result.message || "Gagal menyimpan verifikasi permintaan."
                );
            }

            await Swal.fire({
                icon: "success",
                title: "Verifikasi Berhasil",
                text: result.message ||
                    "Verifikasi permintaan darah berhasil disimpan.",
                confirmButtonText: "OK"
            });

            kantongDarahDipilih = [];
            dataPermintaanAktif = null;
            permintaanIdAktif = null;

            Swal.close();

            loadDaftarPermintaanDarah();

        } catch (error) {
            console.error("Error simpan verifikasi:", error);

            tampilkanPesanVerifikasi(
                error.message,
                "error"
            );
        }
    }


    /* =====================================================
       FORM PENOLAKAN PERMINTAAN
       UI SAJA - BELUM TERHUBUNG KE BACKEND
    ===================================================== */

    async function tampilkanFormPenolakan() {

        if (!dataPermintaanAktif) {
            tampilkanPesan(
                "Data permintaan darah belum tersedia.",
                "warning"
            );
            return;
        }

        const nomorPermintaan =
            dataPermintaanAktif.nomor_permintaan || "-";

        const hasil = await Swal.fire({
            title: "Tolak Permintaan Darah",

            html: `
                <div class="bd-penolakan-container">

                    <div class="bd-penolakan-info">
                        <i class="fas fa-exclamation-triangle"></i>

                        <div>
                            <strong>Konfirmasi Penolakan</strong>
                            <p>
                                Permintaan darah
                                <b>${escapeHTML(nomorPermintaan)}</b>
                                akan ditolak.
                            </p>
                        </div>
                    </div>

                    <div class="bd-verifikasi-form-group">
                        <label for="bdAlasanPenolakan">
                            Alasan Penolakan
                            <span class="bd-required">*</span>
                        </label>

                        <textarea
                            id="bdAlasanPenolakan"
                            rows="4"
                            placeholder="Tuliskan alasan penolakan permintaan darah..."
                        ></textarea>

                        <small>
                            Alasan penolakan wajib diisi.
                        </small>
                    </div>

                </div>
            `,

            width: "550px",

            showCancelButton: true,

            confirmButtonText: `
                <i class="fas fa-times-circle"></i>
                Konfirmasi Penolakan
            `,

            cancelButtonText: "Batal",

            confirmButtonColor: "#dc2626",
            cancelButtonColor: "#64748b",

            focusConfirm: false,

            preConfirm: function () {

                const alasan = document
                    .getElementById("bdAlasanPenolakan")
                    .value.trim();

                if (!alasan) {
                    Swal.showValidationMessage(
                        "Alasan penolakan wajib diisi."
                    );

                    return false;
                }

                return alasan;
            }
        });

        if (hasil.isConfirmed) {

            Swal.fire({
                icon: "info",
                title: "UI Penolakan Siap",
                html: `
                    <p>
                        Alasan penolakan sudah diisi.
                    </p>

                    <div class="bd-penolakan-preview">
                        ${escapeHTML(hasil.value)}
                    </div>

                    <small>
                        Penyimpanan penolakan belum diaktifkan.
                        Data belum dikirim ke server.
                    </small>
                `,
                confirmButtonText: "Mengerti",
                confirmButtonColor: "#2563eb"
            });

        }
    }


    /* =====================================================
       EVENT DELEGATION TOMBOL TABEL
    ===================================================== */

    tbodyPermintaanDarah.addEventListener("click", function (event) {
        const tombol = event.target.closest(
            '[data-action="verifikasi-permintaan"]' 
        );

        if (!tombol) return;

        event.preventDefault();

        const permintaanId = tombol.dataset.id;

        if (!permintaanId) {
            tampilkanPesan(
                "ID permintaan darah tidak ditemukan.",
                "warning"
            );
            return;
        }

        bukaVerifikasiPermintaan(permintaanId);
    });

});
