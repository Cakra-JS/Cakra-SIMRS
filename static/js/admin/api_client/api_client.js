
/* =========================================================
   DSMARTHEALTH - MANAJEMEN API CLIENT
   File: static/js/api_client.js
========================================================= */

"use strict";

/* =========================================================
   KONFIGURASI API
========================================================= */

const API_CLIENT_URL = "/api/integrasi/clients";

let apiClientData = [];
let apiClientSelectedId = null;

/* =========================================================
   HELPER ELEMENT
========================================================= */

function apiEl(id) {
    return document.getElementById(id);
}

function apiEscape(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

/* =========================================================
   NOTIFIKASI
========================================================= */

function apiNotify(message, type = "info") {
    if (typeof Swal !== "undefined") {
        return Swal.fire({
            icon: type,
            title:
                type === "success" ? "Berhasil" :
                type === "error" ? "Terjadi Kesalahan" :
                type === "warning" ? "Perhatian" : "Informasi",
            text: message,
            confirmButtonColor: "#084772"
        });
    }

    alert(message);
    return Promise.resolve();
}

async function apiConfirm(message, confirmText = "Ya, Lanjutkan") {
    if (typeof Swal !== "undefined") {
        const result = await Swal.fire({
            icon: "warning",
            text: message,
            showCancelButton: true,
            confirmButtonText: confirmText,
            cancelButtonText: "Batal",
            confirmButtonColor: "#084772",
            cancelButtonColor: "#64748b"
        });

        return result.isConfirmed;
    }

    return confirm(message);
}

/* =========================================================
   HTTP REQUEST
========================================================= */

async function apiRequest(url, options = {}) {
    const config = {
        credentials: "same-origin",
        ...options,
        headers: {
            ...(options.headers || {})
        }
    };

    if (config.body && typeof config.body !== "string") {
        config.headers["Content-Type"] = "application/json";
        config.body = JSON.stringify(config.body);
    }

    const response = await fetch(url, config);

    let result;

    try {
        result = await response.json();
    } catch {
        throw new Error("Server memberikan respons yang tidak valid.");
    }

    if (!response.ok) {
        throw new Error(
            result.message ||
            result.error ||
            `Request gagal (${response.status})`
        );
    }

    if (result.success === false || result.status === "forbidden") {
        throw new Error(
            result.message ||
            "Permintaan tidak dapat diproses."
        );
    }

    return result;
}

/* =========================================================
   FORMAT TANGGAL
========================================================= */

function formatTanggalApi(value) {
    if (!value) return "-";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "-";
    }

    return new Intl.DateTimeFormat("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    }).format(date);
}

/* =========================================================
   LOAD DATA API CLIENT
========================================================= */

async function loadApiClient() {
    const tbody = apiEl("tbodyApiClient");

    if (tbody) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" style="text-align:center;padding:30px;">
                    <i class="fas fa-spinner fa-spin"></i>
                    Memuat data server...
                </td>
            </tr>
        `;
    }

    try {
        const result = await apiRequest(API_CLIENT_URL);

        apiClientData = Array.isArray(result.data)
            ? result.data
            : [];

        renderApiClient();
        updateApiClientStats();

    } catch (error) {
        console.error("Load API Client:", error);

        if (tbody) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="6" style="text-align:center;padding:30px;color:#dc2626;">
                        Gagal memuat data: ${apiEscape(error.message)}
                    </td>
                </tr>
            `;
        }

        apiNotify(error.message, "error");
    }
}

/* =========================================================
   UPDATE STATISTIK
========================================================= */

function updateApiClientStats() {
    const total = apiClientData.length;

    const active = apiClientData.filter(item =>
        item.is_active === true ||
        item.is_active === "true" ||
        item.is_active === 1
    ).length;

    const inactive = total - active;

    if (apiEl("statTotalClient")) {
        apiEl("statTotalClient").textContent = total;
    }

    if (apiEl("statActiveClient")) {
        apiEl("statActiveClient").textContent = active;
    }

    if (apiEl("statInactiveClient")) {
        apiEl("statInactiveClient").textContent = inactive;
    }

    if (apiEl("totalApiClient")) {
        apiEl("totalApiClient").textContent = `${total} server`;
    }
}

/* =========================================================
   STATUS CLIENT
========================================================= */

function isApiClientActive(item) {
    return (
        item.is_active === true ||
        item.is_active === "true" ||
        item.is_active === 1
    );
}

/* =========================================================
   RENDER TABEL
========================================================= */

function renderApiClient() {
    const tbody = apiEl("tbodyApiClient");

    if (!tbody) return;

    const search = (
        apiEl("searchApiClient")?.value || ""
    ).toLowerCase().trim();

    const filtered = apiClientData.filter(item => {
        const nama = String(item.client_name || "").toLowerCase();
        const key = String(item.api_key || "").toLowerCase();

        return nama.includes(search) || key.includes(search);
    });

    if (apiEl("totalApiClient")) {
        apiEl("totalApiClient").textContent =
            `${filtered.length} server`;
    }

    if (filtered.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6">
                    <div class="api-empty">
                        <i class="fas fa-server"></i>
                        <strong>Belum ada API Client</strong>
                        <span>
                            ${search
                                ? "Tidak ditemukan server yang sesuai."
                                : "Silakan tambahkan server eksternal terlebih dahulu."}
                        </span>
                    </div>
                </td>
            </tr>
        `;

        return;
    }

    tbody.innerHTML = filtered.map((item, index) => {
        const active = isApiClientActive(item);

        const statusHTML = active
            ? `<span class="status-badge active">Aktif</span>`
            : `<span class="status-badge inactive">Nonaktif</span>`;

        const apiKey = String(item.api_key || "");
        const maskedKey = apiKey.length > 15
            ? `${apiKey.substring(0, 12)}...`
            : apiKey;

        return `
            <tr>
                <td>${index + 1}</td>

                <td>
                    <span class="client-name">
                        ${apiEscape(item.client_name || "-")}
                    </span>
                </td>

                <td>
                    <span class="client-key"
                          title="${apiEscape(apiKey)}">
                        ${apiEscape(maskedKey)}
                    </span>
                </td>

                <td>
                    ${statusHTML}
                </td>

                <td>
                    ${apiEscape(formatTanggalApi(item.created_at))}
                </td>

                <td>
                    <div class="api-actions">

                        <button type="button"
                            class="btn-api-action btn-toggle"
                            title="${active ? "Nonaktifkan server" : "Aktifkan server"}"
                            onclick="toggleApiClientStatus(${Number(item.api_client_id)}, ${!active})">

                            <i class="fas ${active ? "fa-ban" : "fa-check-circle"}"></i>
                            ${active ? "Nonaktifkan" : "Aktifkan"}
                        </button>

                        <button type="button"
                            class="btn-api-action btn-regenerate"
                            title="Regenerate API Key dan Secret"
                            onclick="openRegenerateModal(${Number(item.api_client_id)})">

                            <i class="fas fa-sync-alt"></i>
                            Regenerate
                        </button>

                    </div>
                </td>
            </tr>
        `;
    }).join("");
}

/* =========================================================
   PENCARIAN
========================================================= */

function setupSearchApiClient() {
    const search = apiEl("searchApiClient");

    if (!search || search.dataset.initialized === "true") {
        return;
    }

    search.dataset.initialized = "true";

    search.addEventListener("input", renderApiClient);
}

/* =========================================================
   MODAL TAMBAH SERVER
========================================================= */


function openModalApiClient() {
    const modal = document.getElementById("modalApiClient");
    const form = document.getElementById("formApiClient");

    if (!modal) {
        console.error("Modal #modalApiClient tidak ditemukan!");
        return;
    }

    if (form) {
        form.reset();
    }

    modal.style.display = "flex";
    modal.classList.add("show");

    document.body.style.overflow = "hidden";

    setTimeout(() => {
        document.getElementById("clientName")?.focus();
    }, 150);
}

function closeModalApiClient() {
    const modal = document.getElementById("modalApiClient");

    if (!modal) return;

    modal.classList.remove("show");
    modal.style.display = "none";

    document.body.style.overflow = "";

    document.getElementById("formApiClient")?.reset();
}


/* =========================================================
   SIMPAN API CLIENT BARU
========================================================= */

async function saveApiClient(event) {
    if (event) {
        event.preventDefault();
    }

    const inputName = apiEl("clientName");
    const button = apiEl("btnSaveApiClient");

    const clientName = inputName?.value.trim();

    if (!clientName) {
        await apiNotify("Nama server harus diisi.", "warning");
        inputName?.focus();
        return;
    }

    if (button?.disabled) return;

    const originalText = button?.innerHTML;

    if (button) {
        button.disabled = true;
        button.innerHTML = `
            <i class="fas fa-spinner fa-spin"></i>
            Menyimpan...
        `;
    }

    try {
        const result = await apiRequest(API_CLIENT_URL, {
            method: "POST",
            body: {
                client_name: clientName
            }
        });

        const credential = result.data;

        if (!credential?.api_key || !credential?.api_secret) {
            throw new Error(
                "Server berhasil merespons, tetapi credential tidak lengkap."
            );
        }

        closeModalApiClient();

        showApiCredential({
            client_name: credential.client_name || clientName,
            api_key: credential.api_key,
            api_secret: credential.api_secret
        });

        await loadApiClient();

    } catch (error) {
        console.error("Save API Client:", error);
        await apiNotify(error.message, "error");

    } finally {
        if (button) {
            button.disabled = false;
            button.innerHTML = originalText || "Simpan";
        }
    }
}

/* =========================================================
   TAMPILKAN CREDENTIAL
========================================================= */

function showApiCredential(data) {
    const modal = apiEl("modalApiCredential");

    if (apiEl("credentialClientName")) {
        apiEl("credentialClientName").value =
            data.client_name || "";
    }

    if (apiEl("credentialApiKey")) {
        apiEl("credentialApiKey").value =
            data.api_key || "";
    }

    if (apiEl("credentialApiSecret")) {
        apiEl("credentialApiSecret").value =
            data.api_secret || "";

        apiEl("credentialApiSecret").type = "password";
    }

    if (modal) {
        modal.classList.add("show");
        modal.style.display = "flex";
    }
}

/* =========================================================
   TUTUP MODAL CREDENTIAL
========================================================= */

function closeCredentialModal() {
    const modal = apiEl("modalApiCredential");

    if (modal) {
        modal.classList.remove("show");
        modal.style.display = "none";
    }

    // Hapus secret dari tampilan setelah modal ditutup.
    if (apiEl("credentialApiSecret")) {
        apiEl("credentialApiSecret").value = "";
        apiEl("credentialApiSecret").type = "password";
    }

    if (apiEl("credentialApiKey")) {
        apiEl("credentialApiKey").value = "";
    }

    if (apiEl("credentialClientName")) {
        apiEl("credentialClientName").value = "";
    }
}

/* =========================================================
   TOGGLE SECRET
========================================================= */

function toggleCredentialSecret() {
    const input = apiEl("credentialApiSecret");

    if (!input) return;

    input.type = input.type === "password"
        ? "text"
        : "password";
}

/* =========================================================
   COPY CREDENTIAL
========================================================= */

async function copyCredential(elementId) {
    const input = apiEl(elementId);

    if (!input || !input.value) {
        await apiNotify("Data credential tidak tersedia.", "warning");
        return;
    }

    try {
        await navigator.clipboard.writeText(input.value);
        await apiNotify("Credential berhasil disalin.", "success");

    } catch (error) {
        input.select();
        input.setSelectionRange(0, input.value.length);

        try {
            document.execCommand("copy");
            await apiNotify("Credential berhasil disalin.", "success");
        } catch {
            await apiNotify("Gagal menyalin credential.", "error");
        }
    }
}

/* =========================================================
   AKTIF / NONAKTIF SERVER
========================================================= */

async function toggleApiClientStatus(clientId, newStatus) {
    const item = apiClientData.find(row =>
        Number(row.api_client_id) === Number(clientId)
    );

    if (!item) {
        await apiNotify("Data server tidak ditemukan.", "error");
        return;
    }

    const action = newStatus ? "mengaktifkan" : "menonaktifkan";

    const confirmed = await apiConfirm(
        `Apakah kamu yakin ingin ${action} server "${item.client_name}"?`
    );

    if (!confirmed) return;

    try {
        await apiRequest(
            `${API_CLIENT_URL}/${clientId}/status`,
            {
                method: "POST",
                body: {
                    is_active: newStatus
                }
            }
        );

        await apiNotify(
            `Server berhasil ${newStatus ? "diaktifkan" : "dinonaktifkan"}.`,
            "success"
        );

        await loadApiClient();

    } catch (error) {
        console.error("Toggle API Client:", error);
        await apiNotify(error.message, "error");
    }
}

/* =========================================================
   MODAL REGENERATE
========================================================= */

function openRegenerateModal(clientId) {
    const item = apiClientData.find(row =>
        Number(row.api_client_id) === Number(clientId)
    );

    if (!item) {
        apiNotify("Data server tidak ditemukan.", "error");
        return;
    }

    apiClientSelectedId = Number(clientId);

    if (apiEl("regenerateClientId")) {
        apiEl("regenerateClientId").value = clientId;
    }

    const modal = apiEl("modalRegenerateApi");

    if (modal) {
        modal.classList.add("show");
        modal.style.display = "flex";
    }
}

function closeRegenerateModal() {
    const modal = apiEl("modalRegenerateApi");

    if (modal) {
        modal.classList.remove("show");
        modal.style.display = "none";
    }

    apiClientSelectedId = null;

    if (apiEl("regenerateClientId")) {
        apiEl("regenerateClientId").value = "";
    }
}

/* =========================================================
   KONFIRMASI REGENERATE
========================================================= */

async function confirmRegenerateApi() {
    const clientId = Number(
        apiEl("regenerateClientId")?.value ||
        apiClientSelectedId
    );

    if (!clientId) {
        await apiNotify("Server belum dipilih.", "warning");
        return;
    }

    const button = apiEl("btnConfirmRegenerateApi");
    const originalText = button?.innerHTML;

    if (button?.disabled) return;

    if (button) {
        button.disabled = true;
        button.innerHTML = `
            <i class="fas fa-spinner fa-spin"></i>
            Memproses...
        `;
    }

    try {
        const result = await apiRequest(
            `${API_CLIENT_URL}/${clientId}/regenerate`,
            {
                method: "POST",
                body: {}
            }
        );

        const credential = result.data;

        if (!credential?.api_key || !credential?.api_secret) {
            throw new Error(
                "Credential baru tidak lengkap dari server."
            );
        }

        closeRegenerateModal();

        showApiCredential({
            client_name: credential.client_name || "",
            api_key: credential.api_key,
            api_secret: credential.api_secret
        });

        await loadApiClient();

    } catch (error) {
        console.error("Regenerate API Client:", error);
        await apiNotify(error.message, "error");

    } finally {
        if (button) {
            button.disabled = false;
            button.innerHTML = originalText || "Regenerate";
        }
    }
}

/* =========================================================
   REFRESH DATA
========================================================= */

function refreshApiClient() {
    loadApiClient();
}

/* =========================================================
   TUTUP MODAL KLIK DI LUAR
========================================================= */

function setupApiClientModalEvents() {
    const modalIds = [
        "modalApiClient",
        "modalApiCredential",
        "modalRegenerateApi"
    ];

    modalIds.forEach(id => {
        const modal = apiEl(id);

        if (!modal || modal.dataset.initialized === "true") {
            return;
        }

        modal.dataset.initialized = "true";

        modal.addEventListener("click", function (event) {
            if (event.target !== modal) return;

            if (id === "modalApiClient") {
                closeModalApiClient();
            } else if (id === "modalApiCredential") {
                closeCredentialModal();
            } else if (id === "modalRegenerateApi") {
                closeRegenerateModal();
            }
        });
    });
}

/* =========================================================
   INITIALIZATION
========================================================= */

function initApiClient() {
    setupSearchApiClient();
    setupApiClientModalEvents();
    loadApiClient();
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initApiClient);
} else {
    initApiClient();
}
