
/* ============================================================
   DSMARTHEALTH
   BEDAH CENTRAL - SIGN IN CHECKLIST
   File: ok_sign_in.js
============================================================ */

(() => {
    "use strict";

    const API_BASE = "/api/ok/daftar-pasien";

    let isLoading = false;
    let currentRencanaOperasiId = null;
    let signInData = null;

    // =========================================================
    // HELPER
    // =========================================================

    function escapeHtml(value) {
        return String(value ?? "").replace(/[&<>"']/g, char => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        })[char]);
    }

    function formatTanggal(value) {
        if (!value) return "-";

        const date = new Date(value);

        if (isNaN(date.getTime())) return value;

        return date.toLocaleString("id-ID", {
            day: "2-digit",
            month: "long",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit"
        });
    }

    function notify(message, type = "info") {
        const config = {
            title: "Informasi",
            icon: "info",
            confirmButtonText: "Mengerti"
        };

        if (type === "success") {
            config.title = "Berhasil";
            config.icon = "success";
        } else if (type === "error") {
            config.title = "Terjadi Kesalahan";
            config.icon = "error";
        } else if (type === "warning") {
            config.title = "Perhatian";
            config.icon = "warning";
        }

        if (window.Swal) {
            return Swal.fire({
                ...config,
                text: message,
                confirmButtonColor: "#0875a9",
                customClass: {
                    popup: "ok-swal-popup"
                }
            });
        }

        console.error("[OK SIGN IN]", message);
    }

    // =========================================================
    // OPEN MODAL
    // =========================================================

    function openModal() {
        closeModal();

        const overlay = document.createElement("div");
        overlay.id = "okSignInModal";
        overlay.className = "ok-sign-overlay";

        overlay.innerHTML = `
            <div class="ok-sign-modal">

                <div class="ok-sign-header">
                    <div class="ok-sign-header-info">
                        <h3>Sign In - Kamar Operasi</h3>
                        <p>Checklist keselamatan sebelum tindakan operasi</p>
                    </div>

                    <button type="button"
                            class="ok-sign-close"
                            data-sign-close>
                        &times;
                    </button>
                </div>

                <div class="ok-sign-body" id="okSignInContent">
                    <div class="ok-sign-loading">
                        Memuat data Sign In...
                    </div>
                </div>

                <div class="ok-sign-footer">
                    <div class="ok-sign-footer-info">
                        Pemeriksaan keselamatan pasien sebelum operasi.
                    </div>

                    <div class="ok-sign-footer-actions">
                        <button type="button"
                                class="ok-sign-btn ok-sign-btn-secondary"
                                data-sign-close>
                            Tutup
                        </button>

                        <button type="button"
                                class="ok-sign-btn ok-sign-btn-primary"
                                id="btnSimpanSignIn"
                                disabled>
                            Simpan Sign In
                        </button>
                    </div>
                </div>

            </div>
        `;

        document.body.appendChild(overlay);

        overlay.addEventListener("click", function(event) {
            if (
                event.target === overlay ||
                event.target.closest("[data-sign-close]")
            ) {
                closeModal();
            }
        });

        document.addEventListener("keydown", handleEscape);
    }

    function closeModal() {
        document.getElementById("okSignInModal")?.remove();

        document.removeEventListener("keydown", handleEscape);

        signInData = null;
    }

    function handleEscape(event) {
        if (event.key === "Escape") {
            closeModal();
        }
    }

    // =========================================================
    // RENDER INFORMASI PASIEN
    // =========================================================

    
    function renderInformasiPasien(data) {
        const rencana = data.rencana_operasi || {};
        const verifikasi = data.verifikasi || {};

        const informasi = [
            {
                label: "Nomor RM",
                value: rencana.no_rm
            },
            {
                label: "Nama Pasien",
                value: rencana.nama_pasien
            },
            {
                label: "No. Kunjungan",
                value: rencana.nomor_kunjungan
            },
            {
                label: "No. Rencana",
                value: rencana.ok_nomor_rencana
            },
            {
                label: "Dokter Operator",
                value: rencana.dokter_nama
            },
            {
                label: "Ruangan Asal",
                value: rencana.ruangan_nama
            },
            {
                label: "Tgl Verif",
                value: formatTanggal(verifikasi.tanggal_verifikasi)
            },
            {
                label: "Nomor Verifikasi",
                value: verifikasi.ok_verifikasi_id
            }
        ];

        return `
            <div class="ok-sign-section">

                <div class="ok-sign-section-title">
                    Informasi Pasien dan Rencana Operasi
                </div>

                <div class="ok-sign-patient-grid">

                    ${informasi.map(item => `
                        <div class="ok-sign-info-item">

                            <span class="ok-sign-info-label">
                                ${escapeHtml(item.label)}:
                            </span>

                            <div class="ok-sign-info-value">
                                ${escapeHtml(item.value || "-")}
                            </div>

                        </div>
                    `).join("")}

                </div>

            </div>
        `;
    }


    // =========================================================
    // RENDER CHECKLIST DARI MASTER DATABASE
    // =========================================================
    function renderChecklist(items) {
        if (!Array.isArray(items) || items.length === 0) {
            return `
                <div class="ok-sign-section">
                    <div class="ok-sign-section-title">
                        Checklist Keselamatan Sign In
                    </div>

                    <div class="ok-sign-empty">
                        Belum ada master checklist Sign In yang aktif.
                    </div>
                </div>
            `;
        }

        return `
            <div class="ok-sign-section">

                <div class="ok-sign-section-title">
                    Checklist Keselamatan Sign In

                    <span class="ok-sign-total-item">
                        ${items.length} pemeriksaan
                    </span>
                </div>

                <div class="ok-sign-checklist">

                    ${items.map((item, index) => {
                        const id = Number(item.checklist_item_id);

                        // Data hasil pemeriksaan sebelumnya
                        const hasilSebelumnya = item.hasil_pemeriksaan || "";
                        const catatanSebelumnya = item.catatan || "";

                        return `
                            <div class="ok-sign-item"
                                 data-checklist-item="${id}">

                                <div class="ok-sign-item-row">

                                    <div class="ok-sign-item-top">

                                        <div class="ok-sign-number">
                                            ${index + 1}
                                        </div>

                                        <div class="ok-sign-item-content">

                                            <div class="ok-sign-item-name">
                                                ${escapeHtml(item.item_nama)}

                                                ${item.is_wajib ? `
                                                    <span class="ok-sign-required">
                                                        WAJIB
                                                    </span>
                                                ` : ""}
                                            </div>

                                            ${item.item_keterangan ? `
                                                <div class="ok-sign-item-description">
                                                    ${escapeHtml(item.item_keterangan)}
                                                </div>
                                            ` : ""}

                                        </div>

                                    </div>

                                    <div class="ok-sign-answer">

                                        <label>
                                            <input type="radio"
                                                   name="sign_hasil_${id}"
                                                   value="YA"
                                                   ${hasilSebelumnya === "YA" ? "checked" : ""}>
                                            Ya
                                        </label>

                                        <label>
                                            <input type="radio"
                                                   name="sign_hasil_${id}"
                                                   value="TIDAK"
                                                   ${hasilSebelumnya === "TIDAK" ? "checked" : ""}>
                                            Tidak
                                        </label>

                                        <label>
                                            <input type="radio"
                                                   name="sign_hasil_${id}"
                                                   value="TIDAK_BERLAKU"
                                                   ${hasilSebelumnya === "TIDAK_BERLAKU" ? "checked" : ""}>
                                            Tidak Berlaku
                                        </label>

                                    </div>

                                </div>

                                <textarea
                                    class="ok-sign-note"
                                    name="sign_catatan_${id}"
                                    placeholder="Catatan pemeriksaan (opsional)..."
                                >${escapeHtml(catatanSebelumnya)}</textarea>

                            </div>
                        `;
                    }).join("")}

                </div>
            </div>
        `;
    }


    // =========================================================
    // AMBIL DATA CHECKLIST SIGN IN
    // =========================================================
    function collectChecklist() {

        const content = document.getElementById("okSignInContent");

        if (!content) {
            throw new Error("Form checklist tidak ditemukan.");
        }

        const items = content.querySelectorAll("[data-checklist-item]");
        const checklist = [];

        for (const item of items) {

            const checklistItemId = Number(
                item.dataset.checklistItem
            );

            const selected = item.querySelector(
                `input[name="sign_hasil_${checklistItemId}"]:checked`
            );

            const catatan = item.querySelector(
                `textarea[name="sign_catatan_${checklistItemId}"]`
            )?.value.trim() || "";

            const masterItem = signInData.checklist.find(
                x => Number(x.checklist_item_id) === checklistItemId
            );

            if (masterItem?.is_wajib && !selected) {
                throw new Error(
                    `Checklist wajib belum dijawab: ${masterItem.item_nama}`
                );
            }

            if (selected) {
                checklist.push({
                    checklist_item_id: checklistItemId,
                    hasil_pemeriksaan: selected.value,
                    catatan: catatan
                });
            }
        }

        if (!checklist.length) {
            throw new Error("Checklist belum diisi.");
        }

        return checklist;
    }



    // =========================================================
    // RENDER SELURUH POPUP
    // =========================================================

    function renderPopup(data) {
        signInData = data;

        const content = document.getElementById("okSignInContent");
        if (!content) return;

        content.innerHTML = `
            ${renderInformasiPasien(data)}
            ${renderChecklist(data.checklist)}
        `;

        const btnSimpan = document.getElementById("btnSimpanSignIn");

        if (btnSimpan) {
            btnSimpan.disabled = false;

            const sudahTersimpan = Boolean(
                data.sign_in?.sudah_tersimpan
            );

            if (sudahTersimpan) {
                btnSimpan.textContent = "Update Sign In";
                btnSimpan.onclick = updateSignIn;
            } else {
                btnSimpan.textContent = "Simpan Sign In";
                btnSimpan.onclick = simpanSignIn;
            }
        }
    }

    // =========================================================
    // GET DATA SIGN IN
    // =========================================================

    async function loadSignIn(okRencanaOperasiId) {
        if (!okRencanaOperasiId || isLoading) return;

        currentRencanaOperasiId = okRencanaOperasiId;

        isLoading = true;

        openModal();

        try {
            const response = await fetch(
                `${API_BASE}/sign-in/${encodeURIComponent(okRencanaOperasiId)}`,
                {
                    method: "GET",
                    credentials: "same-origin",
                    headers: {
                        "Accept": "application/json"
                    }
                }
            );

            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(
                    result.message || "Gagal mengambil data Sign In."
                );
            }

            renderPopup(result.data);

        } catch (error) {
            console.error("[OK SIGN IN]", error);

            const content = document.getElementById("okSignInContent");

            if (content) {
                content.innerHTML = `
                    <div class="ok-sign-error">

                        <div class="ok-sign-error-icon">
                            !
                        </div>

                        <div class="ok-sign-error-message">
                            ${escapeHtml(error.message)}
                        </div>

                        <button type="button"
                                class="ok-sign-btn ok-sign-btn-primary"
                                id="btnReloadSignIn">
                            Coba Lagi
                        </button>

                    </div>
                `;

                document.getElementById("btnReloadSignIn")
                    ?.addEventListener("click", function() {
                        loadSignIn(currentRencanaOperasiId);
                    });
            }

        } finally {
            isLoading = false;
        }
    }

    // =========================================================
    // EVENT BUTTON SIGN IN
    // =========================================================

    document.addEventListener("click", function(event) {

        const button = event.target.closest(".btn-ok-sign-in");

        if (!button) return;

        event.preventDefault();

        const id = button.dataset.okRencanaOperasiId;

        if (!id) {
            notify("ID rencana operasi tidak ditemukan.", "error");
            return;
        }

        loadSignIn(id);
    });

    // =========================================================
    // PUBLIC FUNCTION
    // =========================================================

    window.openSignInOperasi = function(okRencanaOperasiId) {
        loadSignIn(okRencanaOperasiId);
    };

    window.closeSignInOperasi = closeModal;

    // =========================================================
    // SIMPAN SIGN IN BEDAH CENTRAL
    // =========================================================

    async function simpanSignIn() {

        if (!currentRencanaOperasiId || !signInData) {
            await notify("Data rencana operasi tidak ditemukan.", "error");
            return;
        }

        if (!Array.isArray(signInData.tindakan) || signInData.tindakan.length === 0) {
            await notify("Data tindakan hasil verifikasi belum tersedia.", "error");
            return;
        }

        const button = document.getElementById("btnSimpanSignIn");

        if (!button || button.disabled) return;

        let checklist;

        // =========================================
        // VALIDASI CHECKLIST
        // =========================================
        try {
            checklist = collectChecklist();
        } catch (error) {
            await Swal.fire({
                icon: "warning",
                title: "Checklist Belum Lengkap",
                text: error.message,
                confirmButtonText: "Periksa Kembali",
                confirmButtonColor: "#0875a9"
            });
            return;
        }

        // =========================================
        // KONFIRMASI SIMPAN
        // =========================================
        const konfirmasi = await Swal.fire({
            icon: "question",
            title: "Simpan Sign In?",
            text: "Apakah seluruh pemeriksaan keselamatan pasien sudah benar dan siap disimpan?",
            showCancelButton: true,
            confirmButtonText: "Ya, Simpan",
            cancelButtonText: "Periksa Kembali",
            confirmButtonColor: "#0875a9",
            cancelButtonColor: "#64748b",
            reverseButtons: true,
            focusCancel: true
        });

        if (!konfirmasi.isConfirmed) return;

        button.disabled = true;
        button.textContent = "Menyimpan...";

        Swal.fire({
            title: "Menyimpan Sign In",
            text: "Mohon tunggu, data sedang diproses.",
            allowOutsideClick: false,
            allowEscapeKey: false,
            showConfirmButton: false,
            didOpen: () => Swal.showLoading()
        });

        try {

            const url = `${API_BASE}/sign-in/simpan`;

            const payload = {
                ok_rencana_operasi_id: currentRencanaOperasiId,
                checklist: checklist
            };

            console.log("[SIGN IN] URL:", url);
            console.log("[SIGN IN] Payload:", payload);

            const response = await fetch(url, {
                method: "POST",
                credentials: "same-origin",
                headers: {
                    "Content-Type": "application/json",
                    "Accept": "application/json"
                },
                body: JSON.stringify(payload)
            });

            // Baca respons sebagai teks agar error HTML juga terlihat
            const responseText = await response.text();

            console.log("[SIGN IN] HTTP Status:", response.status);
            console.log("[SIGN IN] Response:", responseText);

            let result;

            try {
                result = JSON.parse(responseText);
            } catch (parseError) {
                throw new Error(
                    `Respons server bukan JSON. HTTP ${response.status}: ` +
                    responseText.substring(0, 500)
                );
            }

            if (!response.ok || !result.success) {
                throw new Error(
                    result.msg ||
                    result.message ||
                    `Gagal menyimpan Sign In. HTTP ${response.status}`
                );
            }

            // =====================================
            // BERHASIL
            // =====================================
            await Swal.fire({
                icon: "success",
                title: "Sign In Berhasil",
                text: result.msg || "Checklist Sign In berhasil disimpan.",
                confirmButtonText: "Selesai",
                confirmButtonColor: "#0875a9"
            });

            closeModal();

            if (typeof window.loadPasienOK === "function") {
                window.loadPasienOK();
            }

        } catch (error) {

            console.error("[SIMPAN SIGN IN]", error);

            await Swal.fire({
                icon: "error",
                title: "Gagal Menyimpan",
                text: error.message || "Koneksi ke server gagal.",
                confirmButtonText: "Mengerti",
                confirmButtonColor: "#0875a9"
            });

        } finally {

            const btn = document.getElementById("btnSimpanSignIn");

            if (btn) {
                btn.disabled = false;
                btn.textContent = "Simpan Sign In";
            }
        }
    }


    // =========================================================
    // UPDATE SIGN IN BEDAH CENTRAL
    // =========================================================
    async function updateSignIn() {

        if (!currentRencanaOperasiId || !signInData) {
            await notify("Data rencana operasi tidak ditemukan.", "error");
            return;
        }

        const button = document.getElementById("btnSimpanSignIn");

        if (!button || button.disabled) return;

        let checklist;

        // =========================================
        // VALIDASI CHECKLIST
        // =========================================
        try {
            checklist = collectChecklist();

        } catch (error) {

            await Swal.fire({
                icon: "warning",
                title: "Checklist Belum Lengkap",
                text: error.message,
                confirmButtonText: "Periksa Kembali",
                confirmButtonColor: "#0875a9"
            });

            return;
        }

        // =========================================
        // KONFIRMASI UPDATE
        // =========================================
        const konfirmasi = await Swal.fire({
            icon: "question",
            title: "Update Sign In?",
            text: "Apakah perubahan checklist Sign In sudah benar?",
            showCancelButton: true,
            confirmButtonText: "Ya, Update",
            cancelButtonText: "Periksa Kembali",
            confirmButtonColor: "#0875a9",
            cancelButtonColor: "#64748b",
            reverseButtons: true,
            focusCancel: true
        });

        if (!konfirmasi.isConfirmed) return;

        // =========================================
        // PROSES UPDATE
        // =========================================
        button.disabled = true;
        button.textContent = "Memperbarui...";

        Swal.fire({
            title: "Memperbarui Sign In",
            text: "Mohon tunggu, data sedang diproses.",
            allowOutsideClick: false,
            allowEscapeKey: false,
            showConfirmButton: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });

        try {

            const response = await fetch(
                `${API_BASE}/sign-in/update`,
                {
                    method: "PUT",
                    credentials: "same-origin",
                    headers: {
                        "Content-Type": "application/json",
                        "Accept": "application/json"
                    },
                    body: JSON.stringify({
                        ok_rencana_operasi_id: currentRencanaOperasiId,
                        checklist: checklist
                    })
                }
            );

            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(
                    result.msg ||
                    result.message ||
                    "Gagal memperbarui Sign In."
                );
            }

            await Swal.fire({
                icon: "success",
                title: "Update Berhasil",
                text: result.msg || "Checklist Sign In berhasil diperbarui.",
                confirmButtonText: "Selesai",
                confirmButtonColor: "#0875a9"
            });

            closeModal();

            if (typeof window.loadPasienOK === "function") {
                window.loadPasienOK();
            }

        } catch (error) {

            console.error("[UPDATE SIGN IN]", error);

            await Swal.fire({
                icon: "error",
                title: "Gagal Update",
                text: error.message || "Terjadi kesalahan saat memperbarui Sign In.",
                confirmButtonText: "Mengerti",
                confirmButtonColor: "#0875a9"
            });

        } finally {

            const btn = document.getElementById("btnSimpanSignIn");

            if (btn) {
                btn.disabled = false;
                btn.textContent = "Update Sign In";
            }
        }
    }

})();
