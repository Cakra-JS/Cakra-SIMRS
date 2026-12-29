/* ============================================================
   DSMARTHEALTH
   BEDAH CENTRAL - SIGN OUT
   File: ok_sign_out.js

   - GET DATA SIGN OUT
   - CHECKLIST SIGN OUT
   - AUTOCOMPLETE PETUGAS
   - SIMPAN SIGN OUT
   - UPDATE SIGN OUT
============================================================ */

(() => {
    "use strict";

    const API_BASE = "/api/ok/daftar-pasien";
    const API_DOKTER = "/api/admin/master_dokter/list";

    // ========================================================
    // STATE
    // ========================================================

    let currentRencanaOperasiId = null;
    let signOutData = null;
    let isLoading = false;
    let signOutTransactionId = null;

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
    // GET DATA SIGN OUT
    // ========================================================

    async function loadSignOut(okRencanaOperasiId) {

        if (!okRencanaOperasiId || isLoading) return;

        currentRencanaOperasiId = okRencanaOperasiId;
        isLoading = true;

        openModal();

        try {

            const response = await fetch(
                `${API_BASE}/sign-out/${encodeURIComponent(okRencanaOperasiId)}`,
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
                    "Gagal mengambil data Sign Out."
                );
            }

            signOutData = result.data;

            signOutTransactionId =
                result.data.sign_out?.ok_sign_out_id || null;

            renderSignOutPopup(result.data);

        } catch (error) {

            console.error("[OK SIGN OUT]", error);
            await notify(error.message, "error");

        } finally {
            isLoading = false;
        }
    }

    // ========================================================
    // DATA CHECKLIST SIGN OUT
    // ========================================================

    function getChecklistSignOut() {

        return [
            {
                nomor: "1",
                judul: "Perawat melakukan konfirmasi secara verbal dengan tim",
                tipe: "sub",
                children: [
                    {
                        label: "Prosedur telah dicatat",
                        kode: "PROSEDUR_DICATAT"
                    },
                    {
                        label: "Instrumen, sponge dan jarum telah dihitung",
                        kode: "HITUNG_INSTRUMEN"
                    },
                    {
                        label: "Spesimen telah diberi label (nama pasien dan asal jaringan)",
                        kode: "SPESIMEN_BERLABEL"
                    },
                    {
                        label: "Apakah ada masalah peralatan yang perlu diperhatikan?",
                        kode: "MASALAH_PERALATAN"
                    }
                ]
            },
            {
                nomor: "2",
                judul: "Operator, dokter bedah, dokter anestesi, dan perawat melakukan review masalah utama yang perlu diperhatikan untuk penyembuhan dan manajemen pasien selanjutnya",
                tipe: "status"
            },
            {
                nomor: "3",
                judul: "Hal yang perlu diperhatikan",
                tipe: "textarea",
                field: "catatan_bebas",
                placeholder: "Masukkan hal yang perlu diperhatikan..."
            }
        ];
    }

    // ========================================================
    // RENDER CHECKLIST
    // ========================================================

    function renderChecklist() {

        const checklist = getChecklistSignOut();

        return checklist.map((item, index) => {

            let content = "";

            // ---------------------------------------------
            // STATUS SUDAH / BELUM
            // ---------------------------------------------

            if (item.tipe === "status") {

                content = `
                    <div class="ok-signout-status">

                        <label class="ok-signout-status-option">
                            <input
                                type="radio"
                                name="signout_status_${index}"
                                value="SUDAH"
                            >
                        </label>

                        <label class="ok-signout-status-option">
                            <input
                                type="radio"
                                name="signout_status_${index}"
                                value="BELUM"
                            >
                        </label>

                    </div>
                `;

            }

            // ---------------------------------------------
            // SUB CHECKLIST
            // ---------------------------------------------

            else if (item.tipe === "sub") {

                content = `
                    <div class="ok-signout-sub-list">

                        ${item.children.map((child, childIndex) => `
                            <div class="ok-signout-sub-row">

                                <span class="ok-signout-sub-label">
                                    - ${escapeHtml(child.label)}
                                </span>

                                <div class="ok-signout-status">

                                    <label class="ok-signout-status-option">
                                        <input
                                            type="radio"
                                            name="signout_status_${index}_${childIndex}"
                                            value="SUDAH"
                                        >
                                    </label>

                                    <label class="ok-signout-status-option">
                                        <input
                                            type="radio"
                                            name="signout_status_${index}_${childIndex}"
                                            value="BELUM"
                                        >
                                    </label>

                                </div>

                            </div>
                        `).join("")}

                    </div>
                `;

            }

            // ---------------------------------------------
            // CATATAN BEBAS
            // ---------------------------------------------

            else if (item.tipe === "textarea") {

                content = `
                    <div class="ok-signout-input-list">

                        <div class="ok-signout-input-group">

                            <textarea
                                class="ok-signout-textarea"
                                name="${item.field}"
                                rows="3"
                                placeholder="${escapeHtml(item.placeholder)}"
                            ></textarea>

                        </div>

                    </div>
                `;
            }

            return `
                <div class="ok-signout-checklist-row">

                    <div class="ok-signout-number">
                        ${item.nomor}
                    </div>

                    <div class="ok-signout-question">

                        <div class="ok-signout-question-title">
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
            },
            {
                label: "Paviliun",
                value: data.paviliun_nama || data.paviliun || "-"
            },
            {
                label: "Kelas",
                value: data.kelas_nama || data.kelas || "-"
            },
            {
                label: "Tindakan",
                value: data.tindakan_nama ||
                    data.nama_tindakan ||
                    data.tindakan ||
                    "-"
            }
        ];

        return `
            <div class="ok-signout-section">

                <div class="ok-signout-section-header">
                    <i class="fas fa-user-injured"></i>
                    Informasi Pasien dan Rencana Operasi
                </div>

                <div class="ok-signout-patient-grid">

                    ${informasi.map(item => `
                        <div class="ok-signout-patient-item">

                            <span class="ok-signout-patient-label">
                                ${escapeHtml(item.label)}
                            </span>

                            <strong class="ok-signout-patient-value">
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
            <div class="ok-signout-checklist-header">

                <div>

                    <h4>
                        <i class="fas fa-clipboard-check"></i>
                        Checklist Keselamatan Sign Out
                    </h4>

                    <p>
                        Konfirmasi keselamatan pasien setelah tindakan operasi
                    </p>

                </div>

                <span class="ok-signout-badge">
                    3 Pemeriksaan
                </span>

            </div>

            <div class="ok-signout-table-heading">

                <div class="ok-signout-heading-question">
                    Pemeriksaan Keselamatan
                </div>

                <div class="ok-signout-heading-status">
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
            <div class="ok-signout-section">

                <div class="ok-signout-section-header">
                    <i class="fas fa-users"></i>
                    Identitas Tim Operasi
                </div>

                <div class="ok-signout-officer-grid">

                    ${petugas.map(item => `
                        <div class="ok-signout-officer-item">

                            <label>
                                ${escapeHtml(item.label)}
                                <span>*</span>
                            </label>

                            <div class="ok-signout-officer-input">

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
                                    class="ok-signout-officer-search"
                                    title="Pilih ${escapeHtml(item.label)}"
                                >
                                    <i class="fas fa-list"></i>
                                </button>

                            </div>

                            <div class="ok-signout-suggestions"></div>

                        </div>
                    `).join("")}

                </div>

            </div>
        `;
    }

        // ========================================================
    // AUTOCOMPLETE PETUGAS
    // ========================================================

    async function setupPetugasPicker(root) {

        // =========================================
        // AMBIL MASTER PEGAWAI
        // =========================================

        const responsePegawai = await fetch(
            `${API_BASE}/pegawai`,
            {
                credentials: "same-origin"
            }
        );

        const resultPegawai = await responsePegawai.json();

        if (!responsePegawai.ok || !resultPegawai.success) {
            throw new Error("Gagal mengambil data pegawai.");
        }

        const daftarPegawai = resultPegawai.data || [];

        // =========================================
        // AMBIL MASTER DOKTER
        // =========================================

        const responseDokter = await fetch(
            API_DOKTER,
            {
                credentials: "same-origin"
            }
        );

        const resultDokter = await responseDokter.json();

        if (!responseDokter.ok || !resultDokter.success) {
            throw new Error(
                resultDokter.message || "Gagal mengambil master dokter."
            );
        }

        const daftarDokter = (resultDokter.data || []).filter(
            dokter => dokter.status === true
        );

        // =========================================
        // FORMAT NAMA DOKTER
        // =========================================

        function formatNamaDokter(dokter) {

            return [
                dokter.gelar_depan,
                dokter.nama_dokter,
                dokter.gelar_belakang
            ].filter(Boolean).join(" ").trim();
        }

        // =========================================
        // PICKER PEGAWAI
        // =========================================

        function initPickerPegawai() {

            const item = root.querySelector(
                '[name="perawat_sirkuler"]'
            )?.closest(".ok-signout-officer-item");

            if (!item) return;

            const input = item.querySelector(
                '[name="perawat_sirkuler"]'
            );

            const hidden = item.querySelector(
                '[name="pegawai_id"]'
            );

            const dropdown = item.querySelector(
                ".ok-signout-suggestions"
            );

            const tombol = item.querySelector(
                ".ok-signout-officer-search"
            );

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
                        <div
                            class="ok-signout-suggestion-item"
                            data-id="${p.pegawai_id}"
                            data-nama="${escapeHtml(p.nama_lengkap || "")}"
                        >
                            <strong>
                                ${escapeHtml(p.nama_lengkap || "")}
                            </strong>
                            <small>
                                ${escapeHtml(p.nip || "")}
                            </small>
                        </div>
                    `).join("")
                    : `
                        <div class="ok-signout-suggestion-empty">
                            Pegawai tidak ditemukan
                        </div>
                    `;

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
                    ".ok-signout-suggestion-item"
                );

                options.forEach((option, index) => {

                    option.classList.toggle(
                        "active",
                        index === indexAktif
                    );

                    if (index === indexAktif) {
                        option.scrollIntoView({
                            block: "nearest"
                        });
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
                    ".ok-signout-suggestion-item"
                );

                if (event.key === "ArrowDown") {

                    if (!options.length) return;

                    event.preventDefault();

                    indexAktif = Math.min(
                        indexAktif + 1,
                        options.length - 1
                    );

                    perbaruiPilihan();

                } else if (event.key === "ArrowUp") {

                    if (!options.length) return;

                    event.preventDefault();

                    indexAktif = Math.max(
                        indexAktif - 1,
                        0
                    );

                    perbaruiPilihan();

                } else if (event.key === "Enter") {

                    if (indexAktif >= 0 && options[indexAktif]) {

                        event.preventDefault();

                        pilihPegawai(options[indexAktif]);
                    }

                } else if (event.key === "Escape") {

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
                    ".ok-signout-suggestion-item"
                );

                if (pilihan) {
                    pilihPegawai(pilihan);
                }
            });
        }

        // =========================================
        // PICKER DOKTER
        // =========================================

        function initPickerDokter(namaField, idField) {

            const item = root.querySelector(
                `[name="${namaField}"]`
            )?.closest(".ok-signout-officer-item");

            if (!item) return;

            const input = item.querySelector(
                `[name="${namaField}"]`
            );

            const hidden = item.querySelector(
                `[name="${idField}"]`
            );

            const dropdown = item.querySelector(
                ".ok-signout-suggestions"
            );

            const tombol = item.querySelector(
                ".ok-signout-officer-search"
            );

            if (!input || !hidden || !dropdown || !tombol) return;

            let indexAktif = -1;

            function tampilkan(keyword = "") {

                const cari = keyword.toLowerCase().trim();

                const hasil = daftarDokter.filter(dokter =>
                    formatNamaDokter(dokter)
                        .toLowerCase()
                        .includes(cari)
                );

                indexAktif = -1;

                dropdown.innerHTML = hasil.length
                    ? hasil.map(dokter => `
                        <div
                            class="ok-signout-suggestion-item"
                            data-id="${dokter.dokter_id}"
                            data-nama="${escapeHtml(formatNamaDokter(dokter))}"
                        >
                            <strong>
                                ${escapeHtml(formatNamaDokter(dokter))}
                            </strong>
                        </div>
                    `).join("")
                    : `
                        <div class="ok-signout-suggestion-empty">
                            Dokter tidak ditemukan
                        </div>
                    `;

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
                    ".ok-signout-suggestion-item"
                );

                options.forEach((option, index) => {

                    option.classList.toggle(
                        "active",
                        index === indexAktif
                    );

                    if (index === indexAktif) {
                        option.scrollIntoView({
                            block: "nearest"
                        });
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
                    ".ok-signout-suggestion-item"
                );

                if (event.key === "ArrowDown") {

                    if (!options.length) return;

                    event.preventDefault();

                    indexAktif = Math.min(
                        indexAktif + 1,
                        options.length - 1
                    );

                    perbaruiPilihan();

                } else if (event.key === "ArrowUp") {

                    if (!options.length) return;

                    event.preventDefault();

                    indexAktif = Math.max(
                        indexAktif - 1,
                        0
                    );

                    perbaruiPilihan();

                } else if (event.key === "Enter") {

                    if (indexAktif >= 0 && options[indexAktif]) {

                        event.preventDefault();

                        pilihDokter(options[indexAktif]);
                    }

                } else if (event.key === "Escape") {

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
                    ".ok-signout-suggestion-item"
                );

                if (pilihan) {
                    pilihDokter(pilihan);
                }
            });
        }

        initPickerPegawai();

        initPickerDokter(
            "dokter_bedah",
            "dokter_bedah_id"
        );

        initPickerDokter(
            "dokter_anestesi",
            "dokter_anestesi_id"
        );

        // =========================================
        // TUTUP DROPDOWN KLIK DI LUAR
        // =========================================

        root.addEventListener("click", event => {

            root.querySelectorAll(
                ".ok-signout-suggestions"
            ).forEach(dropdown => {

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

        document.getElementById("okSignOutModal")?.remove();
        
        document.removeEventListener("keydown", handleEscape);
        
        const overlay = document.createElement("div");
        
        overlay.id = "okSignOutModal";
        overlay.className = "ok-signout-overlay";
        
        overlay.innerHTML = `
        
            <div class="ok-signout-modal">
        
                <!-- HEADER -->
                <div class="ok-signout-header">
        
                    <div class="ok-signout-header-icon">
                        <i class="fas fa-door-open"></i>
                    </div>
        
                    <div class="ok-signout-header-info">
        
                        <h3>Sign Out - Kamar Operasi</h3>
        
                        <p>
                            Checklist keselamatan setelah tindakan operasi
                        </p>
        
                    </div>
        
                    <button
                        type="button"
                        class="ok-signout-close"
                        data-signout-close
                        title="Tutup"
                    >
                        &times;
                    </button>
        
                </div>
        
                <!-- BODY -->
                <div class="ok-signout-body" id="okSignOutContent">
        
                    <!-- INFORMASI PASIEN -->
                    <div id="okSignOutInformasiPasien">
                        ${renderInformasiPasien(signOutData || {})}
                    </div>
        
                    <!-- GROUP WAKTU DAN DIAGNOSA POST-OP -->
                    <div class="ok-signout-section">
        
                        <div class="ok-signout-section-header">
                            <i class="fas fa-clipboard-list"></i>
                            Informasi Pelaksanaan Sign Out
                        </div>
        
                        <div class="ok-signout-time-diagnosa-grid">
        
                            <!-- WAKTU SIGN OUT -->
                            <div class="ok-signout-time-group">
        
                                <label for="signoutTanggal">
                                    <i class="fas fa-clock"></i>
                                    Tanggal dan Waktu <span>*</span>
                                </label>
        
                                <input
                                    type="datetime-local"
                                    id="signoutTanggal"
                                    name="tanggal_sign_out"
                                    value="${getTanggalSekarang()}"
                                >
        
                            </div>
        
                            <!-- DIAGNOSA POST-OP -->
                            <div class="ok-signout-time-group">
        
                                <label for="signoutDiagnosaPostOp">
                                    <i class="fas fa-notes-medical"></i>
                                    Diagnosa Setelah Operasi
                                </label>
        
                                <input
                                    type="text"
                                    id="signoutDiagnosaPostOp"
                                    name="diagnosa_post_op"
                                    class="ok-signout-text-input"
                                    placeholder="Masukkan diagnosa post-op..."
                                    autocomplete="off"
                                >
        
                            </div>
        
                        </div>
        
                    </div>
        
                    <!-- CHECKLIST KESELAMATAN -->
                    <div class="ok-signout-section">
        
                        ${renderHeaderChecklist()}
        
                        <div class="ok-signout-checklist">
                            ${renderChecklist()}
                        </div>
        
                    </div>
        
                    <!-- IDENTITAS TIM OPERASI -->
                    ${renderPetugas()}
        
                </div>
        
                <!-- FOOTER -->
                <div class="ok-signout-footer">
        
                    <div class="ok-signout-footer-info">
                        <i class="fas fa-info-circle"></i>
                        Konfirmasi keselamatan pasien setelah tindakan operasi.
                    </div>
        
                    <div class="ok-signout-footer-actions">
        
                        <button
                            type="button"
                            class="ok-signout-btn ok-signout-btn-secondary"
                            data-signout-close
                        >
                            Tutup
                        </button>
        
                        <button
                            type="button"
                            class="ok-signout-btn ok-signout-btn-primary"
                            id="btnSimpanSignOut"
                        >
                            <i class="fas fa-check"></i>
                            Simpan Sign Out
                        </button>
        
                    </div>
        
                </div>
        
            </div>
        `;
        
        document.body.appendChild(overlay);
        
        // AUTOCOMPLETE PETUGAS
        setupPetugasPicker(overlay).catch(error => {
        
            console.error("[SIGN OUT PEGAWAI]", error);
        
            notify(error.message, "error");
        
        });
    
        // EVENT TUTUP MODAL
        overlay.addEventListener("click", function(event) {
        
            if (
                event.target === overlay ||
                event.target.closest("[data-signout-close]")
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

        document.getElementById("okSignOutModal")?.remove();

        document.removeEventListener("keydown", handleEscape);

        currentRencanaOperasiId = null;
        signOutData = null;
        signOutTransactionId = null;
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
    // SIMPAN SIGN OUT
    // ========================================================

    async function simpanSignOut() {
        await prosesSimpanUpdateSignOut("POST");
    }

    // ========================================================
    // UPDATE SIGN OUT
    // ========================================================

    async function updateSignOut() {
        await prosesSimpanUpdateSignOut("PUT");
    }

    // ========================================================
    // PROSES SIMPAN / UPDATE
    // ========================================================

    async function prosesSimpanUpdateSignOut(method) {

        const button = document.getElementById("btnSimpanSignOut");

        if (!button || button.disabled) return;

        let payload;

        try {

            payload = collectSignOutPayload();

        } catch (error) {

            await notify(error.message, "warning");

            return;
        }

        const isUpdate = method === "PUT";

        if (isUpdate && !signOutTransactionId) {

            await notify(
                "ID transaksi Sign Out tidak ditemukan. Silakan buka ulang data Sign Out.",
                "warning"
            );

            return;
        }

        const konfirmasi = await Swal.fire({

            icon: "question",

            title: isUpdate
                ? "Update Sign Out?"
                : "Simpan Sign Out?",

            text: isUpdate
                ? "Apakah perubahan data Sign Out sudah benar?"
                : "Apakah data Sign Out sudah benar dan siap disimpan?",

            showCancelButton: true,

            confirmButtonText: isUpdate
                ? "Ya, Update"
                : "Ya, Simpan",

            cancelButtonText: "Periksa Kembali",

            confirmButtonColor: "#0875a9",

            reverseButtons: true
        });

        if (!konfirmasi.isConfirmed) return;

        button.disabled = true;

        button.textContent = isUpdate
            ? "Memperbarui..."
            : "Menyimpan...";

        try {

            const url = isUpdate
                ? `${API_BASE}/sign-out/update/${signOutTransactionId}`
                : `${API_BASE}/sign-out/simpan`;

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
                    result.msg ||
                    result.message ||
                    "Gagal menyimpan Sign Out."
                );
            }

            await Swal.fire({

                icon: "success",

                title: isUpdate
                    ? "Update Berhasil"
                    : "Sign Out Berhasil",

                text: result.msg ||
                    "Data Sign Out berhasil disimpan.",

                confirmButtonText: "Selesai",

                confirmButtonColor: "#0875a9"

            });

            closeModal();

            if (typeof window.loadPasienOK === "function") {
                window.loadPasienOK();
            }

        } catch (error) {

            console.error("[SIGN OUT]", error);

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
                    ? "Update Sign Out"
                    : "Simpan Sign Out";
            }
        }
    }

        // ========================================================
    // EVENT BUTTON SIGN OUT
    // ========================================================

    document.addEventListener("click", function(event) {

        const button = event.target.closest(".btn-ok-sign-out");

        if (!button) return;

        event.preventDefault();

        const id = button.dataset.okRencanaOperasiId;

        if (!id) {

            notify(
                "ID rencana operasi tidak ditemukan.",
                "warning"
            );

            return;
        }

        window.openSignOutOperasi(id);

    });

    // ========================================================
    // PUBLIC FUNCTION
    // ========================================================

    window.openSignOutOperasi = function(okRencanaOperasiId) {
        loadSignOut(okRencanaOperasiId);
    };

    window.closeSignOutOperasi = closeModal;

    // ========================================================
    // RENDER DATA SIGN OUT
    // ========================================================

    function renderSignOutPopup(data) {

        const content = document.getElementById("okSignOutContent");

        if (!content) return;

        const rencana = data.rencana_operasi || {};
        const signout = data.sign_out || {};

        // =========================================
        // INFORMASI PASIEN
        // =========================================

        const informasi = content.querySelector(".ok-signout-section");

        if (informasi) {
            informasi.outerHTML = renderInformasiPasien(rencana);
        }

        // =========================================
        // ISI TANGGAL SIGN OUT
        // =========================================

        if (signout.tanggal_sign_out) {

            const tanggal = String(
                signout.tanggal_sign_out
            ).replace(" ", "T");

            const inputTanggal = document.getElementById(
                "signoutTanggal"
            );

            if (inputTanggal) {
                inputTanggal.value = tanggal.slice(0, 16);
            }
        }

        // =========================================
        // ISI DIAGNOSA POST-OP
        // =========================================

        const inputDiagnosa = content.querySelector(
            '[name="diagnosa_post_op"]'
        );

        if (inputDiagnosa) {
            inputDiagnosa.value = signout.diagnosa_post_op || "";
        }

        // =========================================
        // ISI IDENTITAS PETUGAS
        // =========================================

        const isiPetugas = (
            idName,
            namaName,
            idValue,
            namaValue
        ) => {

            const idInput = content.querySelector(
                `[name="${idName}"]`
            );

            const namaInput = content.querySelector(
                `[name="${namaName}"]`
            );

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
            signout.pegawai_id,
            signout.perawat_sirkuler_nama
        );

        isiPetugas(
            "dokter_bedah_id",
            "dokter_bedah",
            signout.dokter_bedah_id,
            signout.dokter_bedah_nama
        );

        isiPetugas(
            "dokter_anestesi_id",
            "dokter_anestesi",
            signout.dokter_anestesi_id,
            signout.dokter_anestesi_nama
        );

        // =========================================
        // ISI CHECKLIST TERSIMPAN
        // =========================================

        const statusMap = {

            "PROSEDUR_DICATAT": "signout_status_0_0",

            "HITUNG_INSTRUMEN": "signout_status_0_1",

            "SPESIMEN_BERLABEL": "signout_status_0_2",

            "MASALAH_PERALATAN": "signout_status_0_3",

            "REVIEW_PEMULIHAN": "signout_status_1"

        };

        const jawabanMap = {
            "CATATAN_BEBAS": "catatan_bebas"
        };

        (data.checklist || []).forEach(item => {

            const name = statusMap[item.kode_sub_pemeriksaan] ||
                statusMap[item.kode_pemeriksaan];

            if (name && item.status_pemeriksaan) {

                const radio = content.querySelector(
                    `input[name="${name}"][value="${item.status_pemeriksaan}"]`
                );

                if (radio) {
                    radio.checked = true;
                }
            }

            const field = jawabanMap[item.kode_sub_pemeriksaan] ||
                jawabanMap[item.kode_pemeriksaan];

            if (field && item.jawaban) {

                const input = content.querySelector(
                    `[name="${field}"]`
                );

                if (input) {
                    input.value = item.jawaban;
                }
            }
        });

        // =========================================
        // TOMBOL SIMPAN / UPDATE
        // =========================================

        const button = document.getElementById("btnSimpanSignOut");

        if (!button) return;

        button.disabled = false;

        if (signout.sudah_tersimpan) {

            button.innerHTML =
                '<i class="fas fa-save"></i> Update Sign Out';

            button.onclick = updateSignOut;

        } else {

            button.innerHTML =
                '<i class="fas fa-check"></i> Simpan Sign Out';

            button.onclick = simpanSignOut;
        }
    }

        // ========================================================
    // COLLECT PAYLOAD SIGN OUT
    // ========================================================

    function collectSignOutPayload() {

        const tanggal = document.getElementById(
            "signoutTanggal"
        )?.value;

        const diagnosaPostOp = document.querySelector(
            '[name="diagnosa_post_op"]'
        )?.value?.trim() || null;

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
        signOutData?.sign_out?.sudah_tersimpan
            ? signOutData.sign_out.ok_verifikasi_id
            : signOutData?.verifikasi?.ok_verifikasi_id;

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

        // =========================================
        // HELPER STATUS DAN JAWABAN
        // =========================================

        const getStatus = name =>
            document.querySelector(
                `input[name="${name}"]:checked`
            )?.value || null;

        const getJawaban = name =>
            document.querySelector(
                `[name="${name}"]`
            )?.value?.trim() || null;

        // =========================================
        // SUSUN CHECKLIST
        // =========================================

        const checklist = [

            // -------------------------------------
            // NOMOR 1 - KONFIRMASI VERBAL
            // -------------------------------------

            {
                kode_pemeriksaan: "KONFIRMASI_VERBAL",
                kode_sub_pemeriksaan: "PROSEDUR_DICATAT",
                status_pemeriksaan: getStatus("signout_status_0_0"),
                jawaban: null
            },

            {
                kode_pemeriksaan: "KONFIRMASI_VERBAL",
                kode_sub_pemeriksaan: "HITUNG_INSTRUMEN",
                status_pemeriksaan: getStatus("signout_status_0_1"),
                jawaban: null
            },

            {
                kode_pemeriksaan: "KONFIRMASI_VERBAL",
                kode_sub_pemeriksaan: "SPESIMEN_BERLABEL",
                status_pemeriksaan: getStatus("signout_status_0_2"),
                jawaban: null
            },

            {
                kode_pemeriksaan: "KONFIRMASI_VERBAL",
                kode_sub_pemeriksaan: "MASALAH_PERALATAN",
                status_pemeriksaan: getStatus("signout_status_0_3"),
                jawaban: null
            },

            // -------------------------------------
            // NOMOR 2 - REVIEW PEMULIHAN
            // -------------------------------------

            {
                kode_pemeriksaan: "REVIEW_PEMULIHAN",
                kode_sub_pemeriksaan: null,
                status_pemeriksaan: getStatus("signout_status_1"),
                jawaban: null
            },

            // -------------------------------------
            // NOMOR 3 - CATATAN BEBAS
            // -------------------------------------

            {
                kode_pemeriksaan: "CATATAN_BEBAS",
                kode_sub_pemeriksaan: null,
                status_pemeriksaan: null,
                jawaban: getJawaban("catatan_bebas")
            }

        ];

        // =========================================
        // VALIDASI CHECKLIST
        // =========================================

        const belumDiisi = checklist.filter(item =>
            !item.status_pemeriksaan && !item.jawaban
        );

        if (belumDiisi.length) {

            throw new Error(
                "Masih ada checklist Sign Out yang belum diisi."
            );
        }

        // =========================================
        // RETURN PAYLOAD
        // =========================================

        return {

            ok_rencana_operasi_id: currentRencanaOperasiId,

            ok_verifikasi_id: Number(okVerifikasiId),

            pegawai_id: Number(pegawaiId),

            dokter_bedah_id: Number(dokterBedahId),

            dokter_anestesi_id: Number(dokterAnestesiId),

            tanggal_sign_out: tanggal,

            diagnosa_post_op: diagnosaPostOp,

            checklist: checklist

        };
    }

})();