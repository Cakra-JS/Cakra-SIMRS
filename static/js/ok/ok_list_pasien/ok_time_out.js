
/* ============================================================
   DSMARTHEALTH
   BEDAH CENTRAL - TIME OUT
   File: ok_time_out.js

   TAHAP 1:
   - UI POPUP
   - CHECKLIST TIME OUT
   - BELUM TERHUBUNG API / DATABASE
============================================================ */

(() => {
    "use strict";
    const API_BASE = "/api/ok/daftar-pasien";
    const API_DOKTER = "/api/admin/master_dokter/list";

    // ========================================================
    // STATE
    // ========================================================

    let currentRencanaOperasiId = null;
    let timeOutData = null;
    let isLoading = false;
    let timeOutTransactionId = null;

    // ========================================================
    // HELPER
    // ========================================================

    function escapeHtml(value) {
        return String(value ?? "").replace(/[&<>"']/g, char => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        })[char]);
    }

    function getTanggalSekarang() {
        const now = new Date();
        const offset = now.getTimezoneOffset() * 60000;

        return new Date(now.getTime() - offset)
            .toISOString()
            .slice(0, 16);
    }

    function notify(message, type = "info") {
        if (window.Swal) {
            return Swal.fire({
                title: type === "success" ? "Berhasil" : "Informasi",
                text: message,
                icon: type,
                confirmButtonText: "Mengerti",
                confirmButtonColor: "#0875a9"
            });
        }

        alert(message);
    }

    // ========================================================
    // GET DATA TIME OUT - MENGGUNAKAN API SIGN IN
    // ========================================================
    async function loadTimeOut(okRencanaOperasiId) {

        if (!okRencanaOperasiId || isLoading) return;

        currentRencanaOperasiId = okRencanaOperasiId;
        isLoading = true;

        openModal();

        try {

            const response = await fetch(
                `${API_BASE}/time-out/${encodeURIComponent(okRencanaOperasiId)}`,
                {
                    method: "GET",
                    credentials: "same-origin",
                    headers: {
                        "Accept": "application/json"
                    }
                }
            );

            const result = await response.json().catch(() => {
                throw new Error(
                    `Respons API bukan JSON. HTTP ${response.status}`
                );
            });

            if (!response.ok || !result.success) {
                throw new Error(
                    result.msg || result.message ||
                    "Gagal mengambil data Time Out."
                );
            }

            timeOutData = result.data;

            timeOutTransactionId =
                result.data.time_out?.ok_time_out_id || null;

            renderTimeOutPopup(result.data);

        } catch (error) {

            console.error("[OK TIME OUT]", error);
            await notify(error.message, "error");

        } finally {
            isLoading = false;
        }
    }

    // ========================================================
    // DATA CHECKLIST TIME OUT
    // ========================================================

    function getChecklistTimeOut() {
        return [
            {
                nomor: "1",
                judul: "Konfirmasi seluruh anggota tim telah memperkenalkan nama dan perannya masing-masing",
                tipe: "status"
            },
            {
                nomor: "2",
                judul: "Dokter bedah, dokter anestesi dan perawat melakukan konfirmasi secara verbal",
                tipe: "sub",
                children: [
                    "Nama pasien",
                    "Prosedur",
                    "Lokasi dimana insisi akan dibuat/posisi"
                ]
            },
            {
                nomor: "3",
                judul: "Apakah antibiotik profilaksis sudah diberikan 30 menit sebelumnya",
                tipe: "antibiotik",
                children: [
                    {
                        label: "Nama antibiotik yang diberikan",
                        field: "nama_antibiotik",
                        placeholder: "Masukkan nama antibiotik"
                    },
                    {
                        label: "Dosis antibiotik yang diberikan",
                        field: "dosis_antibiotik",
                        placeholder: "Masukkan dosis antibiotik"
                    }
                ]
            },
            {
                nomor: "4",
                judul: "Antisipasi Kejadian Kritis",
                tipe: "antisipasi",
                children: [
                    {
                        label: "Review dokter bedah : langkah apa yang akan dilakukan, lamanya operasi, antisipasi kehilangan darah?",
                        field: "review_dokter_bedah",
                        placeholder: "Masukkan hasil review dokter bedah"
                    },
                    {
                        label: "Review tim anestesi : apakah ada hal khusus yang perlu diperhatikan pasien?",
                        field: "review_anestesi",
                        placeholder: "Masukkan hasil review tim anestesi"
                    },
                    {
                        label: "Review tim perawat : apakah peralatan sudah steril adalah alat-alat yang perlu diperhatikan khusus atau dalam masalah?",
                        field: "review_perawat",
                        placeholder: "Masukkan hasil review tim perawat"
                    }
                ]
            },
            {
                nomor: "5",
                judul: "Apakah foto Rontgen/CT-Scan dan MR telah ditayangkan",
                tipe: "status"
            }
        ];
    }

    // ========================================================
    // RENDER CHECKLIST
    // ========================================================

    function renderChecklist() {
        const checklist = getChecklistTimeOut();

        return checklist.map((item, index) => {

            let content = "";

            if (item.tipe === "status") {

                content = `
                    <div class="ok-timeout-status">
                        <label class="ok-timeout-status-option">
                            <input
                                type="radio"
                                name="timeout_status_${index}"
                                value="SUDAH"
                            >
                        </label>

                        <label class="ok-timeout-status-option">
                            <input
                                type="radio"
                                name="timeout_status_${index}"
                                value="BELUM"
                            >
                        </label>
                    </div>
                `;

            } else if (item.tipe === "sub") {

                content = `
                    <div class="ok-timeout-sub-list">

                        ${item.children.map((child, childIndex) => `
                            <div class="ok-timeout-sub-row">

                                <span class="ok-timeout-sub-label">
                                    - ${escapeHtml(child)}
                                </span>

                                <div class="ok-timeout-status">
                                    <label class="ok-timeout-status-option">
                                        <input
                                            type="radio"
                                            name="timeout_status_${index}_${childIndex}"
                                            value="SUDAH"
                                        >
                                    </label>

                                    <label class="ok-timeout-status-option">
                                        <input
                                            type="radio"
                                            name="timeout_status_${index}_${childIndex}"
                                            value="BELUM"
                                        >
                                    </label>
                                </div>

                            </div>
                        `).join("")}

                    </div>
                `;

            } else if (item.tipe === "antibiotik") {

                content = `
                    <div class="ok-timeout-input-list">

                        ${item.children.map(child => `
                            <div class="ok-timeout-input-group">

                                <label>
                                    - ${escapeHtml(child.label)}
                                </label>

                                <textarea
                                    class="ok-timeout-textarea"
                                    name="${child.field}"
                                    rows="2"
                                    placeholder="${escapeHtml(child.placeholder)}"
                                ></textarea>

                            </div>
                        `).join("")}

                    </div>
                `;

            } else if (item.tipe === "antisipasi") {

                content = `
                    <div class="ok-timeout-input-list">

                        ${item.children.map(child => `
                            <div class="ok-timeout-input-group">

                                <label>
                                    - ${escapeHtml(child.label)}
                                </label>

                                <textarea
                                    class="ok-timeout-textarea"
                                    name="${child.field}"
                                    rows="2"
                                    placeholder="${escapeHtml(child.placeholder)}"
                                ></textarea>

                            </div>
                        `).join("")}

                    </div>
                `;
            }

            return `
                <div class="ok-timeout-checklist-row">

                    <div class="ok-timeout-number">
                        ${item.nomor}
                    </div>

                    <div class="ok-timeout-question">

                        <div class="ok-timeout-question-title">
                            ${escapeHtml(item.judul)}
                        </div>

                        ${content}

                    </div>

                </div>
            `;

        }).join("");
    }

    // ========================================================
    // RENDER INFORMASI PASIEN
    // ========================================================

    function renderInformasiPasien(data = {}) {

        const informasi = [
            {
                label: "Nomor RM",
                value: data.no_rm || "-"
            },
            {
                label: "Nama Pasien",
                value: data.nama_pasien || "-"
            },
            {
                label: "No. Kunjungan",
                value: data.nomor_kunjungan || "-"
            },
            {
                label: "No. Rencana",
                value: data.ok_nomor_rencana || "-"
            },
            {
                label: "Dokter Operator",
                value: data.dokter_nama || "-"
            },
            {
                label: "Ruangan Asal",
                value: data.ruangan_nama || "-"
            }
        ];

        return `
            <div class="ok-timeout-section">

                <div class="ok-timeout-section-header">
                    <i class="fas fa-user-injured"></i>
                    Informasi Pasien dan Rencana Operasi
                </div>

                <div class="ok-timeout-patient-grid">

                    ${informasi.map(item => `
                        <div class="ok-timeout-patient-item">

                            <span class="ok-timeout-patient-label">
                                ${escapeHtml(item.label)}
                            </span>

                            <strong class="ok-timeout-patient-value">
                                ${escapeHtml(item.value)}
                            </strong>

                        </div>
                    `).join("")}

                </div>

            </div>
        `;
    }

    // ========================================================
    // RENDER HEADER CHECKLIST
    // ========================================================

    function renderHeaderChecklist() {
        return `
            <div class="ok-timeout-checklist-header">

                <div>
                    <h4>
                        <i class="fas fa-clipboard-check"></i>
                        Checklist Keselamatan Time Out
                    </h4>

                    <p>
                        Konfirmasi keselamatan sebelum insisi / tindakan
                    </p>
                </div>

                <span class="ok-timeout-badge">
                    5 Pemeriksaan
                </span>

            </div>

            <div class="ok-timeout-table-heading">

                <div class="ok-timeout-heading-question">
                    Pemeriksaan Keselamatan
                </div>

                <div class="ok-timeout-heading-status">
                    <span>Sudah</span>
                    <span>Belum</span>
                </div>

            </div>
        `;
    }

    // ========================================================
    // RENDER IDENTITAS PETUGAS
    // ========================================================
    function renderPetugas() {
        const petugas = [
            {
                label: "Perawat Sirkuler",
                name: "perawat_sirkuler",
                idName: "pegawai_id",
                icon: "fa-user-nurse"
            },
            {
                label: "Dokter Bedah",
                name: "dokter_bedah",
                idName: "dokter_bedah_id",
                icon: "fa-user-md"
            },
            {
                label: "Dokter Anestesi",
                name: "dokter_anestesi",
                idName: "dokter_anestesi_id",
                icon: "fa-user-md"
            }
        ];

        return `
            <div class="ok-timeout-section">
                <div class="ok-timeout-section-header">
                    <i class="fas fa-users"></i>
                    Identitas Tim Operasi
                </div>

                <div class="ok-timeout-officer-grid">
                    ${petugas.map(item => `
                        <div class="ok-timeout-officer-item">
                            <label>
                                ${escapeHtml(item.label)}
                                <span>*</span>
                            </label>

                            <div class="ok-timeout-officer-input">
                                <i class="fas ${item.icon}"></i>

                                <input
                                    type="text"
                                    name="${item.name}"
                                    placeholder="Pilih ${escapeHtml(item.label)}"
                                    autocomplete="off"
                                >

                                <input
                                    type="hidden"
                                    name="${item.idName}"
                                >

                                <button
                                    type="button"
                                    class="ok-timeout-officer-search"
                                    title="Pilih ${escapeHtml(item.label)}"
                                >
                                    <i class="fas fa-list"></i>
                                </button>
                            </div>

                            <div class="ok-timeout-suggestions"></div>
                        </div>
                    `).join("")}
                </div>
            </div>
        `;
    }

    async function setupPetugasPicker(root) {

        // =========================================
        // AMBIL MASTER PEGAWAI UNTUK PERAWAT
        // =========================================
        const responsePegawai = await fetch(`${API_BASE}/pegawai`);
        const resultPegawai = await responsePegawai.json();

        if (!responsePegawai.ok || !resultPegawai.success) {
            throw new Error("Gagal mengambil data pegawai.");
        }

        const daftarPegawai = resultPegawai.data || [];

        // =========================================
        // AMBIL MASTER DOKTER DARI DOKTER_MST
        // ENDPOINT SAMA DENGAN VERIFIKASI
        // =========================================
        const responseDokter = await fetch("/api/admin/master_dokter/list");
        const resultDokter = await responseDokter.json();

        if (!responseDokter.ok || !resultDokter.success) {
            throw new Error(resultDokter.message || "Gagal mengambil master dokter.");
        }

        const daftarDokter = (resultDokter.data || []).filter(
            dokter => dokter.status === true
        );

        // =========================================
        // HELPER FORMAT NAMA DOKTER
        // =========================================
        function formatNamaDokter(dokter) {
            return [
                dokter.gelar_depan,
                dokter.nama_dokter,
                dokter.gelar_belakang
            ].filter(Boolean).join(" ").trim();
        }

        // =========================================
        // AUTOCOMPLETE PERAWAT SIRKULER
        // =========================================
        function initPickerPegawai() {

            const item = root.querySelector(
                '[name="perawat_sirkuler"]'
            )?.closest(".ok-timeout-officer-item");
        
            if (!item) return;
        
            const input = item.querySelector('[name="perawat_sirkuler"]');
            const hidden = item.querySelector('[name="pegawai_id"]');
            const dropdown = item.querySelector(".ok-timeout-suggestions");
            const tombol = item.querySelector(".ok-timeout-officer-search");
        
            if (!input || !hidden || !dropdown || !tombol) return;
        
            let indexAktif = -1;
        
            function tampilkan(keyword = "") {
                const cari = keyword.toLowerCase().trim();
            
                const hasil = daftarPegawai.filter(p =>
                    (p.nama_lengkap || "").toLowerCase().includes(cari) ||
                    (p.nip || "").toLowerCase().includes(cari)
                );
            
                indexAktif = -1;
            
                dropdown.innerHTML = hasil.length
                    ? hasil.map(p => `
                        <div class="ok-timeout-suggestion-item"
                             data-id="${p.pegawai_id}"
                             data-nama="${escapeHtml(p.nama_lengkap || "")}">
                            <strong>${escapeHtml(p.nama_lengkap || "")}</strong>
                            <small>${escapeHtml(p.nip || "")}</small>
                        </div>
                    `).join("")
                    : `<div class="ok-timeout-suggestion-empty">
                           Pegawai tidak ditemukan
                       </div>`;
                    
                const rect = input.getBoundingClientRect();
                    
                dropdown.style.position = "fixed";
                dropdown.style.left = `${rect.left}px`;
                dropdown.style.top = `${rect.bottom + 4}px`;
                dropdown.style.width = `${rect.width}px`;
                dropdown.style.zIndex = "999999";
                dropdown.style.display = "block";
            }
        
            function perbaruiPilihan() {
                const options = dropdown.querySelectorAll(
                    ".ok-timeout-suggestion-item"
                );
            
                options.forEach((option, index) => {
                    option.classList.toggle("active", index === indexAktif);
                
                    if (index === indexAktif) {
                        option.scrollIntoView({ block: "nearest" });
                    }
                });
            }
        
            function pilihPegawai(option) {
                if (!option) return;
            
                input.value = option.dataset.nama;
                hidden.value = option.dataset.id;
            
                dropdown.style.display = "none";
                indexAktif = -1;
            }
        
            input.addEventListener("focus", () => {
                tampilkan(input.value);
            });
        
            input.addEventListener("input", () => {
                hidden.value = "";
                tampilkan(input.value);
            });
        
            input.addEventListener("keydown", event => {
                const options = dropdown.querySelectorAll(
                    ".ok-timeout-suggestion-item"
                );
            
                if (event.key === "ArrowDown") {
                    if (!options.length) return;
                
                    event.preventDefault();
                    indexAktif = Math.min(indexAktif + 1, options.length - 1);
                    perbaruiPilihan();
                }
            
                else if (event.key === "ArrowUp") {
                    if (!options.length) return;
                
                    event.preventDefault();
                    indexAktif = Math.max(indexAktif - 1, 0);
                    perbaruiPilihan();
                }
            
                else if (event.key === "Enter") {
                    if (indexAktif >= 0 && options[indexAktif]) {
                        event.preventDefault();
                        pilihPegawai(options[indexAktif]);
                    }
                }
            
                else if (event.key === "Escape") {
                    dropdown.style.display = "none";
                    indexAktif = -1;
                }
            });
        
            tombol.addEventListener("click", () => {
                input.focus();
                tampilkan("");
            });
        
            dropdown.addEventListener("click", event => {
                const pilihan = event.target.closest(
                    ".ok-timeout-suggestion-item"
                );
            
                if (pilihan) pilihPegawai(pilihan);
            });
        }

        // =========================================
        // AUTOCOMPLETE DOKTER BEDAH & ANESTESI
        // =========================================
        function initPickerDokter(namaField, idField) {

            const item = root.querySelector(
                `[name="${namaField}"]`
            )?.closest(".ok-timeout-officer-item");
        
            if (!item) return;
        
            const input = item.querySelector(`[name="${namaField}"]`);
            const hidden = item.querySelector(`[name="${idField}"]`);
            const dropdown = item.querySelector(".ok-timeout-suggestions");
            const tombol = item.querySelector(".ok-timeout-officer-search");
        
            if (!input || !hidden || !dropdown || !tombol) return;
        
            let indexAktif = -1;
        
            function tampilkan(keyword = "") {
                const cari = keyword.toLowerCase().trim();
            
                const hasil = daftarDokter.filter(dokter =>
                    formatNamaDokter(dokter).toLowerCase().includes(cari)
                );
            
                indexAktif = -1;
            
                dropdown.innerHTML = hasil.length
                    ? hasil.map(dokter => `
                        <div class="ok-timeout-suggestion-item"
                             data-id="${dokter.dokter_id}"
                             data-nama="${escapeHtml(formatNamaDokter(dokter))}">
                            <strong>${escapeHtml(formatNamaDokter(dokter))}</strong>
                        </div>
                    `).join("")
                    : `<div class="ok-timeout-suggestion-empty">
                           Dokter tidak ditemukan
                       </div>`;
                    
                const rect = input.getBoundingClientRect();
                    
                dropdown.style.position = "fixed";
                dropdown.style.left = `${rect.left}px`;
                dropdown.style.top = `${rect.bottom + 4}px`;
                dropdown.style.width = `${rect.width}px`;
                dropdown.style.zIndex = "999999";
                dropdown.style.display = "block";
            }
        
            function perbaruiPilihan() {
                const options = dropdown.querySelectorAll(
                    ".ok-timeout-suggestion-item"
                );
            
                options.forEach((option, index) => {
                    option.classList.toggle("active", index === indexAktif);
                
                    if (index === indexAktif) {
                        option.scrollIntoView({ block: "nearest" });
                    }
                });
            }
        
            function pilihDokter(option) {
                if (!option) return;
            
                input.value = option.dataset.nama;
                hidden.value = option.dataset.id;
            
                dropdown.style.display = "none";
                indexAktif = -1;
            }
        
            input.addEventListener("focus", () => {
                tampilkan(input.value);
            });
        
            input.addEventListener("input", () => {
                hidden.value = "";
                tampilkan(input.value);
            });
        
            input.addEventListener("keydown", event => {
                const options = dropdown.querySelectorAll(
                    ".ok-timeout-suggestion-item"
                );
            
                if (event.key === "ArrowDown") {
                    if (!options.length) return;
                
                    event.preventDefault();
                
                    indexAktif = Math.min(indexAktif + 1, options.length - 1);
                    perbaruiPilihan();
                }
            
                else if (event.key === "ArrowUp") {
                    if (!options.length) return;
                
                    event.preventDefault();
                
                    indexAktif = Math.max(indexAktif - 1, 0);
                    perbaruiPilihan();
                }
            
                else if (event.key === "Enter") {
                    if (indexAktif >= 0 && options[indexAktif]) {
                        event.preventDefault();
                        pilihDokter(options[indexAktif]);
                    }
                }
            
                else if (event.key === "Escape") {
                    dropdown.style.display = "none";
                    indexAktif = -1;
                }
            });
        
            tombol.addEventListener("click", () => {
                input.focus();
                tampilkan("");
            });
        
            dropdown.addEventListener("click", event => {
                const option = event.target.closest(".ok-timeout-suggestion-item");
                if (option) pilihDokter(option);
            });
        }

        initPickerPegawai();

        initPickerDokter("dokter_bedah", "dokter_bedah_id");
        initPickerDokter("dokter_anestesi", "dokter_anestesi_id");

        // Tutup dropdown jika klik di luar input
        root.addEventListener("click", event => {
            root.querySelectorAll(".ok-timeout-suggestions").forEach(dropdown => {
                if (!dropdown.parentElement.contains(event.target)) {
                    dropdown.style.display = "none";
                }
            });
        });
    }

    // ========================================================
    // OPEN MODAL
    // ========================================================    
    function openModal() {
        document.getElementById("okTimeOutModal")?.remove();
        document.removeEventListener("keydown", handleEscape);

        const overlay = document.createElement("div");
        overlay.id = "okTimeOutModal";
        overlay.className = "ok-timeout-overlay";
        overlay.innerHTML = `
            <div class="ok-timeout-modal">
                <div class="ok-timeout-header">
                    <div class="ok-timeout-header-icon">
                        <i class="fas fa-stopwatch"></i>
                    </div>
                    <div class="ok-timeout-header-info">
                        <h3>Time Out - Kamar Operasi</h3>
                        <p>Checklist keselamatan sebelum insisi / tindakan</p>
                    </div>
                    <button type="button" class="ok-timeout-close" data-timeout-close title="Tutup">
                        &times;
                    </button>
                </div>
                <div class="ok-timeout-body" id="okTimeOutContent">
                    <div id="okTimeOutInformasiPasien">
                        ${renderInformasiPasien(timeOutData || {})}
                    </div>
                    <div class="ok-timeout-section">
                        <div class="ok-timeout-section-header">
                            <i class="fas fa-clock"></i>
                            Waktu Pelaksanaan Time Out
                        </div>
                        <div class="ok-timeout-time-group">
                            <label for="timeoutTanggal">
                                Tanggal dan Waktu <span>*</span>
                            </label>
                            <input
                                type="datetime-local"
                                id="timeoutTanggal"
                                name="tanggal_time_out"
                                value="${getTanggalSekarang()}"
                            >
                        </div>
                    </div>
                    <div class="ok-timeout-section">
                        ${renderHeaderChecklist()}
                        <div class="ok-timeout-checklist">
                            ${renderChecklist()}
                        </div>
                    </div>
                    ${renderPetugas()}
                </div>
                <div class="ok-timeout-footer">
                    <div class="ok-timeout-footer-info">
                        <i class="fas fa-info-circle"></i>
                        Pemeriksaan keselamatan pasien sebelum tindakan operasi.
                    </div>
                    <div class="ok-timeout-footer-actions">
                        <button
                            type="button"
                            class="ok-timeout-btn ok-timeout-btn-secondary"
                            data-timeout-close
                        >
                            Tutup
                        </button>
                        <button
                            type="button"
                            class="ok-timeout-btn ok-timeout-btn-primary"
                            id="btnSimpanTimeOut"
                        >
                            <i class="fas fa-check"></i>
                            Simpan Time Out
                        </button>
                    </div>
                </div>
            </div>
        `;

        document.body.appendChild(overlay);
        setupPetugasPicker(overlay).catch(error => {
            console.error("[TIME OUT PEGAWAI]", error);
            notify(error.message, "error");
        });

        overlay.addEventListener("click", function(event) {
            if (
                event.target === overlay ||
                event.target.closest("[data-timeout-close]")
            ) {
                closeModal();
            }
        });

        document.addEventListener("keydown", handleEscape);
    }


    // ========================================================
    // CLOSE MODAL
    // ========================================================

    function closeModal() {
        document.getElementById("okTimeOutModal")?.remove();
        document.removeEventListener("keydown", handleEscape);

        currentRencanaOperasiId = null;
        timeOutData = null;
        timeOutTransactionId = null;
    }

    // ========================================================
    // ESCAPE
    // ========================================================

    function handleEscape(event) {

        if (event.key === "Escape") {
            closeModal();
        }

    }

    // ========================================================
    // SIMPAN UI SEMENTARA
    // BELUM TERHUBUNG API
    // ========================================================

    async function simpanTimeOut() {
    await prosesSimpanUpdateTimeOut("POST");
}

async function updateTimeOut() {
    await prosesSimpanUpdateTimeOut("PUT");
}

    async function prosesSimpanUpdateTimeOut(method) {

        const button = document.getElementById("btnSimpanTimeOut");

        if (!button || button.disabled) return;

        let payload;

        try {
            payload = collectTimeOutPayload();
        } catch (error) {
            await notify(error.message, "warning");
            return;
        }

        const isUpdate = method === "PUT";
        if (isUpdate && !timeOutTransactionId) {
            await notify(
                "ID transaksi Time Out tidak ditemukan. Silakan buka ulang data Time Out.",
                "warning"
            );
            return;
        }

        const konfirmasi = await Swal.fire({
            icon: "question",
            title: isUpdate ? "Update Time Out?" : "Simpan Time Out?",
            text: isUpdate
                ? "Apakah perubahan data Time Out sudah benar?"
                : "Apakah data Time Out sudah benar dan siap disimpan?",
            showCancelButton: true,
            confirmButtonText: isUpdate ? "Ya, Update" : "Ya, Simpan",
            cancelButtonText: "Periksa Kembali",
            confirmButtonColor: "#0875a9",
            reverseButtons: true
        });

        if (!konfirmasi.isConfirmed) return;

        button.disabled = true;
        button.textContent = isUpdate ? "Memperbarui..." : "Menyimpan...";

        try {

            const url = isUpdate
                ? `${API_BASE}/time-out/update/${timeOutTransactionId}`
                : `${API_BASE}/time-out/simpan`;

            const response = await fetch(url, {
                method,
                credentials: "same-origin",
                headers: {
                    "Content-Type": "application/json",
                    "Accept": "application/json"
                },
                body: JSON.stringify(payload)
            });

            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(
                    result.msg || result.message ||
                    "Gagal menyimpan Time Out."
                );
            }

            await Swal.fire({
                icon: "success",
                title: isUpdate ? "Update Berhasil" : "Time Out Berhasil",
                text: result.msg || "Data Time Out berhasil disimpan.",
                confirmButtonText: "Selesai",
                confirmButtonColor: "#0875a9"
            });

            closeModal();

            if (typeof window.loadPasienOK === "function") {
                window.loadPasienOK();
            }

        } catch (error) {

            console.error("[TIME OUT]", error);

            await Swal.fire({
                icon: "error",
                title: "Gagal",
                text: error.message,
                confirmButtonColor: "#0875a9"
            });

        } finally {

            if (button.isConnected) {
                button.disabled = false;
                button.textContent = isUpdate
                    ? "Update Time Out"
                    : "Simpan Time Out";
            }
        }
    }

    // ========================================================
    // EVENT BUTTON TIME OUT
    // ========================================================
    
    document.addEventListener("click", function(event) {
    
        const button = event.target.closest(".btn-ok-time-out");
    
        if (!button) return;
    
        event.preventDefault();
    
        const id = button.dataset.okRencanaOperasiId;
    
        if (!id) {
            notify("ID rencana operasi tidak ditemukan.", "warning");
            return;
        }
    
        window.openTimeOutOperasi(id);
    
    });

    // ========================================================
    // PUBLIC FUNCTION
    // ========================================================

    window.openTimeOutOperasi = function(okRencanaOperasiId) {
        loadTimeOut(okRencanaOperasiId);
    };

    window.closeTimeOutOperasi = closeModal;

    
    function renderTimeOutPopup(data) {
        const content = document.getElementById("okTimeOutContent");
        if (!content) return;

        const rencana = data.rencana_operasi || {};
        const timeout = data.time_out || {};

        const informasi = content.querySelector(".ok-timeout-section");

        if (informasi) {
            informasi.outerHTML = renderInformasiPasien(rencana);
        }

        // =========================================
        // ISI TANGGAL TIME OUT
        // =========================================
        if (timeout.tanggal_time_out) {
            const tanggal = String(timeout.tanggal_time_out).replace(" ", "T");
            const inputTanggal = document.getElementById("timeoutTanggal");

            if (inputTanggal) {
                inputTanggal.value = tanggal.slice(0, 16);
            }
        }

        // =========================================
        // ISI IDENTITAS PETUGAS
        // =========================================
        const isiPetugas = (idName, namaName, idValue, namaValue) => {
            const idInput = content.querySelector(`[name="${idName}"]`);
            const namaInput = content.querySelector(`[name="${namaName}"]`);

            if (idInput) {
                idInput.value = idValue || "";
            }

            if (namaInput) {
                namaInput.value = namaValue || "";
            }
        };

        isiPetugas(
            "pegawai_id",
            "perawat_sirkuler",
            timeout.pegawai_id,
            timeout.perawat_sirkuler_nama
        );

        isiPetugas(
            "dokter_bedah_id",
            "dokter_bedah",
            timeout.dokter_bedah_id,
            timeout.dokter_bedah_nama
        );

        isiPetugas(
            "dokter_anestesi_id",
            "dokter_anestesi",
            timeout.dokter_anestesi_id,
            timeout.dokter_anestesi_nama
        );

        // =========================================
        // ISI CHECKLIST YANG SUDAH TERSIMPAN
        // =========================================
        (data.checklist || []).forEach(item => {
            let name = null;

            if (item.kode_pemeriksaan === "KONFIRMASI_ANGGOTA_TIM") {
                name = "timeout_status_0";

            } else if (item.kode_pemeriksaan === "KONFIRMASI_VERBAL") {
                const map = {
                    NAMA_PASIEN: "timeout_status_1_0",
                    PROSEDUR: "timeout_status_1_1",
                    LOKASI_INSISI: "timeout_status_1_2"
                };

                name = map[item.kode_sub_pemeriksaan];

            } else if (item.kode_pemeriksaan === "KONFIRMASI_PENCITRAAN") {
                name = "timeout_status_4";
            }

            if (name && item.status_pemeriksaan) {
                const radio = content.querySelector(
                    `input[name="${name}"][value="${item.status_pemeriksaan}"]`
                );

                if (radio) {
                    radio.checked = true;
                }
            }

            // =====================================
            // ISI JAWABAN TEXT CHECKLIST
            // =====================================
            const jawabanMap = {
                NAMA_ANTIBIOTIK: "nama_antibiotik",
                DOSIS_ANTIBIOTIK: "dosis_antibiotik",
                REVIEW_DOKTER_BEDAH: "review_dokter_bedah",
                REVIEW_ANESTESI: "review_anestesi",
                REVIEW_PERAWAT: "review_perawat"
            };

            const field = jawabanMap[item.kode_sub_pemeriksaan];

            if (field && item.jawaban) {
                const input = content.querySelector(`[name="${field}"]`);

                if (input) {
                    input.value = item.jawaban;
                }
            }
        });

        // =========================================
        // TOMBOL SIMPAN / UPDATE
        // =========================================
        const button = document.getElementById("btnSimpanTimeOut");
        if (!button) return;

        button.disabled = false;

        if (timeout.sudah_tersimpan) {
            button.innerHTML = '<i class="fas fa-save"></i> Update Time Out';
            button.onclick = updateTimeOut;
        } else {
            button.innerHTML = '<i class="fas fa-check"></i> Simpan Time Out';
            button.onclick = simpanTimeOut;
        }
    }


    function collectTimeOutPayload() {

        const tanggal = document.getElementById("timeoutTanggal")?.value;

        const pegawaiId = document.querySelector(
            '[name="pegawai_id"]'
        )?.value;

        const dokterBedahId = document.querySelector(
            '[name="dokter_bedah_id"]'
        )?.value;

        const dokterAnestesiId = document.querySelector(
            '[name="dokter_anestesi_id"]'
        )?.value;

        const okVerifikasiId =
            timeOutData?.verifikasi?.ok_verifikasi_id;

        if (
            !tanggal ||
            !pegawaiId ||
            !dokterBedahId ||
            !dokterAnestesiId ||
            !okVerifikasiId
        ) {
            throw new Error(
                "Tanggal, verifikasi, perawat sirkuler, dokter bedah, dan dokter anestesi wajib diisi."
            );
        }

        const getStatus = (name) =>
            document.querySelector(
                `input[name="${name}"]:checked`
            )?.value || null;

        const getJawaban = (name) =>
            document.querySelector(`[name="${name}"]`)?.value?.trim() || null;

        const checklist = [
            {
                kode_pemeriksaan: "KONFIRMASI_ANGGOTA_TIM",
                kode_sub_pemeriksaan: null,
                status_pemeriksaan: getStatus("timeout_status_0"),
                jawaban: null
            },

            {
                kode_pemeriksaan: "KONFIRMASI_VERBAL",
                kode_sub_pemeriksaan: "NAMA_PASIEN",
                status_pemeriksaan: getStatus("timeout_status_1_0"),
                jawaban: null
            },
            {
                kode_pemeriksaan: "KONFIRMASI_VERBAL",
                kode_sub_pemeriksaan: "PROSEDUR",
                status_pemeriksaan: getStatus("timeout_status_1_1"),
                jawaban: null
            },
            {
                kode_pemeriksaan: "KONFIRMASI_VERBAL",
                kode_sub_pemeriksaan: "LOKASI_INSISI",
                status_pemeriksaan: getStatus("timeout_status_1_2"),
                jawaban: null
            },

            {
                kode_pemeriksaan: "ANTIBIOTIK_PROFILAKSIS",
                kode_sub_pemeriksaan: "NAMA_ANTIBIOTIK",
                status_pemeriksaan: null,
                jawaban: getJawaban("nama_antibiotik")
            },
            {
                kode_pemeriksaan: "ANTIBIOTIK_PROFILAKSIS",
                kode_sub_pemeriksaan: "DOSIS_ANTIBIOTIK",
                status_pemeriksaan: null,
                jawaban: getJawaban("dosis_antibiotik")
            },

            {
                kode_pemeriksaan: "ANTISIPASI_KEJADIAN_KRITIS",
                kode_sub_pemeriksaan: "REVIEW_DOKTER_BEDAH",
                status_pemeriksaan: null,
                jawaban: getJawaban("review_dokter_bedah")
            },
            {
                kode_pemeriksaan: "ANTISIPASI_KEJADIAN_KRITIS",
                kode_sub_pemeriksaan: "REVIEW_ANESTESI",
                status_pemeriksaan: null,
                jawaban: getJawaban("review_anestesi")
            },
            {
                kode_pemeriksaan: "ANTISIPASI_KEJADIAN_KRITIS",
                kode_sub_pemeriksaan: "REVIEW_PERAWAT",
                status_pemeriksaan: null,
                jawaban: getJawaban("review_perawat")
            },

            {
                kode_pemeriksaan: "KONFIRMASI_PENCITRAAN",
                kode_sub_pemeriksaan: null,
                status_pemeriksaan: getStatus("timeout_status_4"),
                jawaban: null
            }
        ];

        const belumDiisi = checklist.filter(item =>
            !item.status_pemeriksaan && !item.jawaban
        );

        if (belumDiisi.length) {
            throw new Error(
                "Masih ada checklist Time Out yang belum diisi."
            );
        }

        return {
            ok_rencana_operasi_id: currentRencanaOperasiId,
            ok_verifikasi_id: Number(okVerifikasiId),
            pegawai_id: Number(pegawaiId),
            dokter_bedah_id: Number(dokterBedahId),
            dokter_anestesi_id: Number(dokterAnestesiId),
            tanggal_time_out: tanggal,
            checklist: checklist
        };
    }

})();
