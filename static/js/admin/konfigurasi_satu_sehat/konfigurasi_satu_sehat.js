
document.addEventListener("DOMContentLoaded", function () {

    // =====================================================
    // ELEMENT SATU SEHAT
    // =====================================================

    const form = document.getElementById("formConfigSatuSehat");
    const toggle = document.getElementById("is_active");
    const statusLabel = document.getElementById("status_label");
    const btnTestConnection = document.getElementById("btnTestConnection");

    const loadingOverlay = document.getElementById("loadingOverlay");


    // =====================================================
    // ELEMENT INA-CBG
    // =====================================================

    const formEklaim = document.getElementById("formConfigEklaim");
    const toggleEklaim = document.getElementById("eklaim_status");
    const statusLabelEklaim = document.getElementById("eklaim_status_label");

    const btnTestEklaim = document.getElementById("btnTestConnectionEklaim");
    const btnToggleKey = document.getElementById("btnToggleEncryptionKey");

    const inputEncryptionKey = document.getElementById("eklaim_encryption_key");
    const connectionResult = document.getElementById("eklaimConnectionResult");


    // =====================================================
    // HELPER LOADING
    // =====================================================

    function showLoading(message = "Memproses konfigurasi...") {

        loadingOverlay.querySelector("p").textContent = message;
        loadingOverlay.style.display = "flex";

    }

    function hideLoading() {
        loadingOverlay.style.display = "none";
    }


    // =====================================================
    // SWEET ALERT
    // =====================================================

    function showMessage(icon, title, message) {

        Swal.fire({
            icon: icon,
            title: title,
            text: message
        });

    }


    // =====================================================
    // LOAD CONFIG SATU SEHAT
    // =====================================================

    function loadConfigSatuSehat() {

        fetch("/api/admin/konfigurasi_satu_sehat/get", {
            credentials: "same-origin"
        })
        .then(res => res.json())
        .then(res => {

            if (!res.success || !res.data) return;

            const data = res.data;

            form.environment.value = data.environment || "";
            form.client_id.value = data.client_id || "";
            form.client_secret.value = data.client_secret || "";
            form.oauth_url.value = data.oauth_url || "";
            form.fhir_base_url.value = data.fhir_base_url || "";
            form.organization_id.value = data.organization_id || "";

            toggle.checked = data.is_active === true;

            updateStatusLabel();

        })
        .catch(err => {
            console.error("LOAD CONFIG SATU SEHAT:", err);
        });

    }


    // =====================================================
    // STATUS SATU SEHAT
    // =====================================================

    function updateStatusLabel() {

        if (toggle.checked) {

            statusLabel.textContent = "Aktif";
            statusLabel.classList.remove("status-off");
            statusLabel.classList.add("status-on");

        } else {

            statusLabel.textContent = "Nonaktif";
            statusLabel.classList.remove("status-on");
            statusLabel.classList.add("status-off");

        }

    }

    toggle.addEventListener("change", updateStatusLabel);


    // =====================================================
    // SIMPAN CONFIG SATU SEHAT
    // =====================================================

    form.addEventListener("submit", function (e) {

        e.preventDefault();

        const formData = new FormData(form);

        showLoading("Menyimpan konfigurasi Satu Sehat...");

        fetch("/api/admin/konfigurasi_satu_sehat/update", {
            method: "POST",
            credentials: "same-origin",
            body: formData
        })
        .then(res => res.json())
        .then(res => {

            hideLoading();

            if (res.success) {
                showMessage("success", "Berhasil", res.message);
            } else {
                showMessage("error", "Gagal", res.message || "Terjadi kesalahan.");
            }

        })
        .catch(err => {

            hideLoading();

            console.error(err);

            showMessage("error", "Error", "Tidak dapat terhubung ke server.");

        });

    });


    // =====================================================
    // TEST CONNECTION SATU SEHAT
    // =====================================================

    btnTestConnection.addEventListener("click", function () {

        Swal.fire({
            title: "Testing koneksi Satu Sehat...",
            allowOutsideClick: false,
            didOpen: () => Swal.showLoading()
        });

        fetch("/api/admin/konfigurasi_satu_sehat/test-connection", {
            method: "GET",
            credentials: "same-origin"
        })
        .then(res => res.json())
        .then(data => {

            Swal.close();

            if (data.success) {
                showMessage("success", "Berhasil", data.message);
            } else {
                showMessage("error", "Gagal", data.message);
            }

        })
        .catch(err => {

            Swal.close();

            showMessage("error", "Error", err.toString());

        });

    });


    // =====================================================
    // LOAD CONFIG INA-CBG / E-KLAIM
    // =====================================================

    function loadConfigEklaim() {

        fetch("/api/casemix/inacbg/eklaim/config", {
            method: "GET",
            credentials: "same-origin"
        })
        .then(res => res.json())
        .then(res => {

            if (!res.success) {
                console.error("GET CONFIG EKLAIM:", res.message);
                return;
            }

            // Belum ada konfigurasi
            if (!res.configured || !res.data) {

                formEklaim.server_url.value = "";
                inputEncryptionKey.value = "";
                inputEncryptionKey.placeholder = "Masukkan Encryption Key";

                toggleEklaim.checked = false;

                updateStatusEklaim();

                return;
            }

            const data = res.data;

            // URL SERVER
            formEklaim.server_url.value = data.server_url || "";

            // ENCRYPTION KEY
            inputEncryptionKey.value = data.encryption_key || "";
            inputEncryptionKey.placeholder = data.encryption_key
                ? ""
                : "Masukkan Encryption Key";

            // STATUS BRIDGING
            toggleEklaim.checked = data.status === true;

            updateStatusEklaim();

            console.log("KONFIGURASI E-KLAIM BERHASIL DIMUAT");

        })
        .catch(err => {

            console.error("LOAD CONFIG EKLAIM:", err);

        });

    }


    // =====================================================
    // STATUS INA-CBG
    // =====================================================

    function updateStatusEklaim() {

        if (toggleEklaim.checked) {

            statusLabelEklaim.textContent = "Aktif";
            statusLabelEklaim.classList.remove("status-off");
            statusLabelEklaim.classList.add("status-on");

        } else {

            statusLabelEklaim.textContent = "Nonaktif";
            statusLabelEklaim.classList.remove("status-on");
            statusLabelEklaim.classList.add("status-off");

        }

    }

    toggleEklaim.addEventListener("change", updateStatusEklaim);


    // =====================================================
    // TAMPILKAN / SEMBUNYIKAN ENCRYPTION KEY
    // =====================================================

    btnToggleKey.addEventListener("click", function () {

        const isPassword = inputEncryptionKey.type === "password";

        inputEncryptionKey.type = isPassword ? "text" : "password";

        btnToggleKey.addEventListener("click", function () {

            const isPassword = inputEncryptionKey.type === "password";
                
            inputEncryptionKey.type = isPassword ? "text" : "password";
                
            btnToggleKey.textContent = isPassword ? "🙈" : "👁";
                
        });

    });


    // =====================================================
    // SIMPAN CONFIG INA-CBG
    // =====================================================

    formEklaim.addEventListener("submit", function (e) {

        e.preventDefault();

        const serverUrl = formEklaim.server_url.value.trim();
        const encryptionKey = inputEncryptionKey.value.trim();

        if (!serverUrl) {
            showMessage("warning", "Perhatian", "URL Server E-Klaim wajib diisi.");
            return;
        }

        // Key boleh kosong jika sudah tersimpan sebelumnya.
        // Backend harus mempertahankan key lama saat input kosong.

        const formData = new FormData();

        formData.append("server_url", serverUrl);
        formData.append("status", toggleEklaim.checked ? "true" : "false");

        if (encryptionKey) {
            formData.append("encryption_key", encryptionKey);
        }

        showLoading("Menyimpan konfigurasi INA-CBG...");

        fetch("/api/admin/konfigurasi_eklaim/update", {
            method: "POST",
            credentials: "same-origin",
            body: formData
        })
        .then(res => res.json())
        .then(res => {

            hideLoading();

            if (res.success) {

                inputEncryptionKey.value = "";

                showMessage("success", "Berhasil", res.message);

                loadConfigEklaim();

            } else {

                showMessage(
                    "error",
                    "Gagal",
                    res.message || "Gagal menyimpan konfigurasi."
                );

            }

        })
        .catch(err => {

            hideLoading();

            console.error("SIMPAN EKLAIM:", err);

            showMessage("error", "Error", "Tidak dapat menghubungi server.");

        });

    });


    // =====================================================
    // TEST CONNECTION INA-CBG
    // =====================================================

    btnTestEklaim.addEventListener("click", function () {

        if (!toggleEklaim.checked) {

            showMessage(
                "warning",
                "Bridging Nonaktif",
                "Aktifkan status bridging terlebih dahulu."
            );

            return;

        }

        Swal.fire({
            title: "Menghubungkan ke E-Klaim...",
            html: "Sedang menguji komunikasi Web Service.",
            allowOutsideClick: false,
            didOpen: () => Swal.showLoading()
        });

        fetch("/api/casemix/inacbg/eklaim/test-connection", {
            method: "POST",
            credentials: "same-origin",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({})
        })
        .then(async res => {

            const data = await res.json();

            Swal.close();

            if (data.success) {

                connectionResult.innerHTML = `
                    <div class="connection-result-title">
                        Status Koneksi E-Klaim
                    </div>

                    <div class="connection-result-body">
                        <span class="status-badge status-connected">
                            TERHUBUNG
                        </span>

                        <span class="connection-message">
                            ${escapeHtml(data.message)}
                        </span>
                    </div>
                `;

                showMessage("success", "Koneksi Berhasil", data.message);

            } else {

                connectionResult.innerHTML = `
                    <div class="connection-result-title">
                        Status Koneksi E-Klaim
                    </div>

                    <div class="connection-result-body">
                        <span class="status-badge status-failed">
                            GAGAL
                        </span>

                        <span class="connection-message">
                            ${escapeHtml(data.message || "Koneksi gagal.")}
                        </span>
                    </div>
                `;

                showMessage(
                    "error",
                    "Koneksi Gagal",
                    data.message || "Gagal menghubungi E-Klaim."
                );

            }

        })
        .catch(err => {

            Swal.close();

            console.error("TEST CONNECTION EKLAIM:", err);

            showMessage("error", "Error", err.toString());

        });

    });


    // =====================================================
    // HELPER ESCAPE HTML
    // =====================================================

    function escapeHtml(value) {

        const div = document.createElement("div");

        div.textContent = value || "";

        return div.innerHTML;

    }


    // =====================================================
    // INITIALIZE
    // =====================================================

    loadConfigSatuSehat();
    loadConfigEklaim();

});
