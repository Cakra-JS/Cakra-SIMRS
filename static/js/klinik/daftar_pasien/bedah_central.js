
/* ============================================================
   BEDAH CENTRAL - GET TARIF TINDAKAN OK
============================================================ */
(function () {

    const state = {
        kunjunganId: null,
        tindakanList: [],
        tindakanTerpilih: [],
        keyword: "",
        isLoading: false,
        okVerifikasiId: null,
        okSerahTerimaId: null
    };

    let searchTimer = null;
    let anatomiPenandaan = [];
    let anatomiMarkAktif = null;
    let anatomiNomorUrut = 0;

    // =========================
    // FORMAT RUPIAH
    // =========================
    function formatRupiah(value) {
        return "Rp " + Number(value || 0).toLocaleString("id-ID", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    }

    // =========================
    // ESCAPE HTML
    // =========================
    function escapeHtml(value) {
        return String(value ?? "").replace(/[&<>"']/g, ch => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[ch]);
    }

    // =========================
    // GET TARIF BEDAH CENTRAL
    // =========================
    async function loadTarifBedahCentral() {

        if (!state.kunjunganId) return;

        const container = document.getElementById("bedahCentralList");

        if (!container) {
            console.warn("Container bedahCentralList tidak ditemukan");
            return;
        }

        container.innerHTML = `
            <div style="padding:15px;text-align:center;color:#64748B;">
                Memuat daftar tindakan Bedah Central...
            </div>
        `;

        state.isLoading = true;

        try {

            const params = new URLSearchParams({
                kunjungan_id: state.kunjunganId,
                q: state.keyword
            });

            const res = await fetch(
                `/api/klinik/tarif/bedah-central?${params.toString()}`
            );

            if (!res.ok) {
                throw new Error(
                    `Gagal mengambil tarif Bedah Central. HTTP ${res.status}`
                );
            }

            const data = await res.json();

            state.tindakanList = Array.isArray(data) ? data : [];

            console.log(
                "Data GET Tarif Bedah Central:",
                state.tindakanList
            );

            renderTarifBedahCentral();

        } catch (err) {

            console.error("loadTarifBedahCentral error:", err);

            container.innerHTML = `
                <div style="padding:15px;text-align:center;color:#DC2626;">
                    Gagal mengambil daftar tarif Bedah Central.
                    <br>
                    ${escapeHtml(err.message)}
                </div>
            `;

        } finally {
            state.isLoading = false;
        }
    }

    // =========================
    // RENDER TARIF BEDAH CENTRAL
    // GROUP BY KEGIATAN OPERASI
    // =========================
    function renderTarifBedahCentral() {

        const container = document.getElementById("bedahCentralList");

        if (!container) return;

        if (!state.tindakanList.length) {

            container.innerHTML = `
                <div style="padding:20px;text-align:center;color:#64748B;">
                    Tidak ada tindakan Bedah Central yang tersedia.
                </div>
            `;

            return;
        }

        container.innerHTML = state.tindakanList.map(kelompok => {

            const daftarTindakan = kelompok.tindakan || [];

            return `
                <div class="bc-kelompok-card">

                    <div class="bc-kelompok-header">
                        <strong>
                            ${escapeHtml(kelompok.nama_kegiatan)}
                        </strong>

                        <span>
                            ${daftarTindakan.length} tindakan
                        </span>
                    </div>

                    <div class="bc-tindakan-list">

                        ${daftarTindakan.map(item => {

                            const terpilih = state.tindakanTerpilih.some(
                                x => String(x.ok_tindakan_id) ===
                                     String(item.ok_tindakan_id)
                            );

                            return `
                                <label class="bc-tindakan-item">

                                    <div class="bc-tindakan-info">

                                        <input
                                            type="checkbox"
                                            class="bc-tindakan-check"
                                            data-id="${escapeHtml(item.ok_tindakan_id)}"
                                            ${terpilih ? "checked" : ""}
                                        >

                                        <div class="bc-tindakan-nama">
                                            ${escapeHtml(item.nama_operasi)}
                                        </div>

                                    </div>

                                    <div class="bc-tindakan-tarif">
                                        ${formatRupiah(item.tarif)}
                                    </div>

                                </label>
                            `;

                        }).join("")}

                    </div>

                </div>
            `;

        }).join("");

    }

    // =========================
    // EVENT CHECKBOX TINDAKAN
    // =========================
    function initCheckboxBedahCentral() {

        const container = document.getElementById("bedahCentralList");

        if (!container || container.dataset.checkboxInit === "1") {
            return;
        }

        container.dataset.checkboxInit = "1";

        container.addEventListener("change", function (e) {

            const checkbox = e.target.closest(".bc-tindakan-check");

            if (!checkbox) return;

            const id = checkbox.dataset.id;

            let tindakan = null;

            // Cari tindakan dari seluruh kelompok
            state.tindakanList.forEach(kelompok => {

                const ditemukan = (kelompok.tindakan || []).find(
                    item => String(item.ok_tindakan_id) === String(id)
                );

                if (ditemukan) {
                    tindakan = {
                        ...ditemukan,
                        ok_kegiatan_operasi_id: kelompok.ok_kegiatan_operasi_id,
                        nama_kegiatan: kelompok.nama_kegiatan
                    };
                }

            });

            if (!tindakan) return;

            if (checkbox.checked) {

                const sudahAda = state.tindakanTerpilih.some(
                    x => String(x.ok_tindakan_id) === String(id)
                );

                if (!sudahAda) {
                    state.tindakanTerpilih.push(tindakan);
                }

            } else {

                state.tindakanTerpilih =
                    state.tindakanTerpilih.filter(
                        x => String(x.ok_tindakan_id) !== String(id)
                    );

            }

            console.log(
                "Tindakan Bedah Central Terpilih:",
                state.tindakanTerpilih
            );

        });

    }

    // =========================
    // SEARCH TARIF
    // =========================
    function initSearchBedahCentral() {

        const input = document.getElementById("bedahCentralSearch");

        if (!input || input.dataset.initialized === "1") return;

        input.dataset.initialized = "1";

        input.addEventListener("input", function () {

            clearTimeout(searchTimer);

            state.keyword = this.value.trim();

            searchTimer = setTimeout(() => {
                loadTarifBedahCentral();
            }, 300);

        });

    }

    // =========================
    // INIT BERDASARKAN KUNJUNGAN
    // =========================
    window.initBedahCentralForVisit = function (kunjunganId) {

        if (!kunjunganId) {
            console.warn("Kunjungan ID belum tersedia.");
            return;
        }

        // Hindari reset pilihan jika kunjungan masih sama
        const kunjunganBerubah =
            String(state.kunjunganId) !== String(kunjunganId);

        state.kunjunganId = kunjunganId;
        state.keyword = "";

        if (kunjunganBerubah) {
            state.tindakanTerpilih = [];
        }

        const input = document.getElementById("bedahCentralSearch");

        if (input) {
            input.value = "";
        }

        initSearchBedahCentral();
        initCheckboxBedahCentral();

        loadTarifBedahCentral();

    };

    // =========================
    // PUBLIC REFRESH
    // =========================
    window.loadTarifBedahCentral = loadTarifBedahCentral;

    // =========================
    // AMBIL TINDAKAN TERPILIH
    // UNTUK PROSES TRANSAKSI BERIKUTNYA
    // =========================
    window.getTindakanTerpilihBedahCentral = function () {
        return state.tindakanTerpilih;
    };

    // =========================
    // EVENT KLIK TAB BEDAH CENTRAL
    // =========================
    document.addEventListener("click", function (e) {

        const tab = e.target.closest('[data-tab="tabBedahCentral"]');

        if (!tab) return;

        if (
            typeof currentKunjunganID === "undefined" ||
            !currentKunjunganID
        ) {
            console.warn("Kunjungan aktif belum tersedia.");
            return;
        }

        // Inisialisasi daftar tindakan Bedah Central
        window.initBedahCentralForVisit(currentKunjunganID);

        // Otomatis tampilkan riwayat order
        if (typeof window.loadRiwayatBedahCentral === "function") {
            window.loadRiwayatBedahCentral();
        }

    });


    
    
    /* =====================================================
       BEDAH CENTRAL - SIMPAN RENCANA OPERASI
       KHUSUS ORDER BEDAH CENTRAL
       SOAP SUDAH TERSIMPAN SEBELUMNYA
    ===================================================== */


async function saveRencanaOperasiBedahCentral() {

    const tombol = document.getElementById("btnSimpanBedahCentral");

    // ==========================================
    // ESCAPE HTML
    // ==========================================

    const escapeHTML = (value) => {
        return String(value ?? "").replace(/[&<>"']/g, function (char) {
            return {
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#039;"
            }[char];
        });
    };

    try {

        // ==========================================
        // 1. VALIDASI KUNJUNGAN
        // ==========================================

        if (
            typeof currentKunjunganID === "undefined" ||
            !currentKunjunganID
        ) {
            throw new Error("Kunjungan pasien belum dipilih.");
        }

        // ==========================================
        // 2. VALIDASI TANGGAL RENCANA OPERASI
        // ==========================================

        const tanggalInput = document.getElementById(
            "ok_tanggal_rencana"
        );

        const tanggalRencana = tanggalInput?.value?.trim();

        if (!tanggalRencana) {
            tanggalInput?.focus();

            throw new Error(
                "Tanggal dan jam rencana operasi wajib diisi."
            );
        }

        const tanggalValid = new Date(tanggalRencana);

        if (Number.isNaN(tanggalValid.getTime())) {
            tanggalInput?.focus();

            throw new Error(
                "Tanggal dan jam rencana operasi tidak valid."
            );
        }

        // ==========================================
        // 3. AMBIL TINDAKAN BEDAH CENTRAL
        // ==========================================

        const tindakanTerpilih =
            window.getTindakanTerpilihBedahCentral?.() || [];

        if (
            !Array.isArray(tindakanTerpilih) ||
            tindakanTerpilih.length === 0
        ) {
            throw new Error(
                "Tindakan operasi wajib dipilih minimal satu."
            );
        }

        console.log(
            "TINDAKAN BEDAH CENTRAL TERPILIH:",
            tindakanTerpilih
        );

        // ==========================================
        // 4. MAPPING DETAIL OPERASI
        // ==========================================

        const detail = tindakanTerpilih.map(item => ({
            tindakan_id: item.tindakan_id ?? item.id,
            tarif_tindakan_id: item.tarif_tindakan_id,
            qty: Number(item.qty || 1),
            keterangan: item.keterangan || item.nama_operasi || ""
        }));

        // ==========================================
        // 5. VALIDASI DETAIL OPERASI
        // ==========================================

        detail.forEach((item, index) => {

            if (!item.tindakan_id) {
                throw new Error(
                    `Tindakan operasi baris ${index + 1} tidak memiliki tindakan_id.`
                );
            }

            if (!item.tarif_tindakan_id) {
                throw new Error(
                    `Tarif tindakan operasi baris ${index + 1} tidak ditemukan.`
                );
            }

            if (
                !Number.isFinite(item.qty) ||
                item.qty <= 0
            ) {
                throw new Error(
                    `Qty tindakan operasi baris ${index + 1} tidak valid.`
                );
            }

        });

        console.log("DETAIL YANG AKAN DISIMPAN:", detail);

        // ==========================================
        // 6. SIAPKAN DAFTAR NAMA TINDAKAN
        // ==========================================

        const daftarNamaTindakan = tindakanTerpilih.map((item, index) => ({
            nama:
                item.nama_operasi ||
                item.keterangan ||
                item.nama_tindakan ||
                `Tindakan ${index + 1}`,
            qty: Number(item.qty || 1)
        }));

        const htmlTindakan = daftarNamaTindakan.map((item, index) => `
            <div style="
                display:flex;
                align-items:flex-start;
                gap:10px;
                padding:8px 0;
                border-bottom:1px solid #eee;
                text-align:left;
            ">
                <span style="
                    min-width:22px;
                    color:#64748b;
                ">
                    ${index + 1}.
                </span>

                <div style="flex:1">
                    <strong>${escapeHTML(item.nama)}</strong>
                    ${
                        item.qty > 1
                            ? `<small style="color:#64748b"> (Qty: ${item.qty})</small>`
                            : ""
                    }
                </div>
            </div>
        `).join("");

        // ==========================================
        // 7. SIAPKAN PAYLOAD
        // ==========================================

        const payload = {
            kunjungan_id: Number(currentKunjunganID),

            // ID rawat inap jika tersedia
            kunjungan_inap_id:
                window.currentKunjunganInapID
                    ? Number(window.currentKunjunganInapID)
                    : null,

            tanggal_rencana_operasi: tanggalRencana,
            detail: detail
        };

        console.log("PAYLOAD BEDAH CENTRAL:", payload);

        // ==========================================
        // 8. KONFIRMASI PENYIMPANAN
        // ==========================================

        const konfirmasi = await Swal.fire({
            icon: "question",
            title: "Simpan Rencana Operasi?",
            html: `
                <div style="text-align:left">

                    <div style="
                        background:#f1f5f9;
                        padding:12px;
                        border-radius:8px;
                        margin-bottom:15px;
                    ">
                        <div style="
                            font-size:12px;
                            color:#64748b;
                            margin-bottom:5px;
                        ">
                            Tanggal & Jam Rencana Operasi
                        </div>

                        <strong style="font-size:15px">
                            ${escapeHTML(tanggalRencana.replace("T", " "))}
                        </strong>
                    </div>

                    <div style="margin-bottom:8px">
                        <strong>Daftar Tindakan Operasi</strong>
                    </div>

                    <div style="max-height:250px;overflow-y:auto">
                        ${htmlTindakan}
                    </div>

                </div>
            `,
            showCancelButton: true,
            confirmButtonText:
                '<i class="fas fa-save"></i> Ya, Simpan Order',
            cancelButtonText:
                '<i class="fas fa-times"></i> Batal',
            confirmButtonColor: "#0d6efd",
            cancelButtonColor: "#6c757d",
            reverseButtons: true,
            allowOutsideClick: false,
            heightAuto: false
        });

        if (!konfirmasi.isConfirmed) {
            return null;
        }

        // ==========================================
        // 9. NONAKTIFKAN TOMBOL
        // ==========================================

        if (tombol) {
            tombol.disabled = true;
            tombol.innerHTML = `
                <i class="fas fa-spinner fa-spin"></i>
                Menyimpan Order Bedah Central...
            `;
        }

        // ==========================================
        // 10. SIMPAN ORDER BEDAH CENTRAL
        // ==========================================

        const response = await fetch(
            "/api/soap/save_bedah_central",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Accept": "application/json"
                },
                body: JSON.stringify(payload)
            }
        );

        const result = await response.json();

        console.log("RESPONS SAVE BEDAH CENTRAL:", result);

        if (!response.ok || !result.success) {
            throw new Error(
                result.msg || "Gagal menyimpan order Bedah Central."
            );
        }

        // ==========================================
        // 11. INFORMASI BERHASIL
        // ==========================================

        const nomorRencana = result.ok_nomor_rencana || "-";

        const tanggalBerhasil =
            result.tanggal_rencana_operasi ||
            tanggalRencana;

        const htmlBerhasil = `
            <div style="text-align:left">

                <div style="
                    background:#f0fdf4;
                    border:1px solid #bbf7d0;
                    padding:12px;
                    border-radius:8px;
                    margin-bottom:15px;
                ">
                    <div style="
                        font-size:12px;
                        color:#64748b;
                        margin-bottom:5px;
                    ">
                        Nomor Rencana Operasi
                    </div>

                    <strong style="
                        font-size:18px;
                        color:#15803d;
                    ">
                        ${escapeHTML(nomorRencana)}
                    </strong>
                </div>

                <div style="margin-bottom:15px">
                    <div style="
                        font-size:12px;
                        color:#64748b;
                        margin-bottom:5px;
                    ">
                        Tanggal & Jam Rencana Operasi
                    </div>

                    <strong>
                        ${escapeHTML(String(tanggalBerhasil).replace("T", " "))}
                    </strong>
                </div>

                <div style="margin-bottom:8px">
                    <strong>Daftar Tindakan Operasi</strong>
                </div>

                ${htmlTindakan}

            </div>
        `;

        await Swal.fire({
            icon: "success",
            title: "Berhasil Disimpan!",
            html: htmlBerhasil,
            confirmButtonText: "OK",
            confirmButtonColor: "#198754",
            allowOutsideClick: false,
            heightAuto: false
        });

        // ==========================================
        // 12. REFRESH RIWAYAT ORDER
        // ==========================================

        if (typeof window.loadRiwayatBedahCentral === "function") {
            await window.loadRiwayatBedahCentral();
        }

        return result;

    } catch (error) {

        console.error(
            "ERROR SAVE ORDER BEDAH CENTRAL:",
            error
        );

        await Swal.fire({
            icon: "error",
            title: "Gagal Menyimpan",
            text: error.message,
            confirmButtonText: "Mengerti",
            confirmButtonColor: "#dc3545",
            heightAuto: false
        });

        return null;

    } finally {

        // ==========================================
        // 13. AKTIFKAN KEMBALI TOMBOL
        // ==========================================

        if (tombol) {
            tombol.disabled = false;
            tombol.innerHTML = `
                <i class="fas fa-save"></i>
                Simpan Rencana Operasi
            `;
        }
    }
}

window.saveRencanaOperasiBedahCentral =
    saveRencanaOperasiBedahCentral;




    

/* =====================================================
   RIWAYAT ORDER BEDAH CENTRAL
===================================================== */


window.loadRiwayatBedahCentral = async function () {

    const container = document.getElementById(
        "bedahCentralRiwayat"
    );

    if (!container || !currentKunjunganID) return;

    container.innerHTML = `
        <div class="text-center p-3">
            Memuat riwayat order...
        </div>
    `;

    try {

        const response = await fetch(
            `/api/soap/bedah-central/list/${currentKunjunganID}`
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.msg || "Gagal mengambil riwayat order."
            );
        }

        const orders = result.data || [];

        if (!orders.length) {
            container.innerHTML = `
                <div class="text-center p-3 text-muted">
                    Belum ada order rencana operasi.
                </div>
            `;
            return;
        }

        container.innerHTML = `
            <div class="table-responsive">
                <table class="table table-bordered table-hover table-sm">

                    <thead class="table-light">
                        <tr>
                            <th>No</th>
                            <th>Nomor Rencana</th>
                            <th>Ruangan</th>
                            <th>Tanggal Order</th>
                            <th>Tanggal Rencana</th>
                            <th>Detail Operasi</th>
                            <th>Total</th>
                            <th>Status</th>
                            <th>Aksi</th>
                        </tr>
                    </thead>

                    <tbody>
                        ${orders.map((order, index) => {

                            const detail = order.detail || [];

                            const status = String(
                                order.status || ""
                            ).trim().toUpperCase();

                            const bolehSerahTerima = [
                                "VERIFIKASI",
                                "TERVERIFIKASI"
                            ].includes(status);

                            return `
                                <tr>

                                    <td>
                                        ${index + 1}
                                    </td>

                                    <td>
                                        <strong>
                                            ${escapeHtml(order.ok_nomor_rencana || "-")}
                                        </strong>
                                    </td>

                                    <td>
                                        ${escapeHtml(order.ruangan_nama || "-")}
                                    </td>

                                    <td>
                                        ${escapeHtml(order.tanggal_order || "-")}
                                    </td>

                                    <td>
                                        ${escapeHtml(order.tanggal_rencana_operasi || "-")}
                                    </td>

                                    <td>
                                        <ul style="padding-left:18px;margin:0">
                                            ${detail.map(item => `
                                                <li>
                                                    ${escapeHtml(item.nama_operasi || "-")}
                                                    (${Number(item.qty || 1)})
                                                    - ${formatRupiah(item.subtotal)}
                                                </li>
                                            `).join("")}
                                        </ul>
                                    </td>

                                    <td>
                                        <strong>
                                            ${formatRupiah(order.total_operasi)}
                                        </strong>
                                    </td>

                                    <td>
                                        <span class="badge ${
                                            status === "RENCANA"
                                                ? "bg-warning text-dark"
                                                : "bg-secondary"
                                        }">
                                            ${escapeHtml(order.status || "-")}
                                        </span>
                                    </td>

                                    <td style="white-space:nowrap;text-align:center;">

                                        ${
                                            bolehSerahTerima
                                                ? `
                                                    <button
                                                        type="button"
                                                        class="btn-aksi-serah-terima"
                                                        onclick="openSerahTerimaBedahCentral(
                                                            ${Number(order.ok_rencana_operasi_id)},
                                                            '${escapeHtml(order.ok_nomor_rencana || "")}'
                                                        )"
                                                        title="Serah Terima Pasien">

                                                        <img
                                                            src="/static/icons/serah_terima.png"
                                                            alt="Serah Terima"
                                                            class="icon-aksi-serah-terima"
                                                        >

                                                    </button>
                                                `
                                                : ""
                                        }

                                        <button
                                            type="button"
                                            class="btn-aksi-hapus"
                                            onclick="hapusOrderBedahCentral(${Number(order.ok_rencana_operasi_id)})"
                                            ${status !== "RENCANA" ? "disabled" : ""}
                                            title="Hapus order">

                                            <img
                                                src="/static/icons/hapus.png"
                                                alt="Hapus"
                                                class="icon-aksi-hapus"
                                            >

                                        </button>

                                    </td>

                                </tr>
                            `;

                        }).join("")}
                    </tbody>

                </table>
            </div>
        `;

    } catch (error) {

        console.error(
            "LOAD RIWAYAT BEDAH CENTRAL:",
            error
        );

        container.innerHTML = `
            <div class="text-danger p-3">
                ${escapeHtml(error.message)}
            </div>
        `;

    }

};




/* =====================================================
   HAPUS ORDER BEDAH CENTRAL
===================================================== */


window.hapusOrderBedahCentral = async function (id) {

    if (!id) return;

    try {

        // ==========================================
        // 1. CEK STATUS ORDER TERLEBIH DAHULU
        // ==========================================

        const responseCek = await fetch(
            `/api/soap/bedah-central/list/${currentKunjunganID}`
        );

        const dataCek = await responseCek.json();

        if (!responseCek.ok || !dataCek.success) {
            throw new Error(
                dataCek.msg || "Gagal memeriksa status order."
            );
        }

        const order = (dataCek.data || []).find(
            item => Number(item.ok_rencana_operasi_id) === Number(id)
        );

        if (!order) {
            throw new Error("Order Bedah Central tidak ditemukan.");
        }

        // ==========================================
        // 2. HANYA STATUS RENCANA YANG BOLEH DIHAPUS
        // ==========================================

        if (
            String(order.status || "").trim().toUpperCase() !== "RENCANA"
        ) {

            await Swal.fire({

                icon: "warning",

                title: "Tidak Dapat Dihapus",

                text: "Hanya bisa hapus jika status masih RENCANA.",

                confirmButtonText: "Mengerti",

                confirmButtonColor: "#dc3545"

            });

            return;
        }

        // ==========================================
        // 3. KONFIRMASI HAPUS
        // ==========================================

        const konfirmasi = await Swal.fire({

            icon: "warning",

            title: "Hapus Order Operasi?",

            text: "Order beserta detail tindakannya akan dihapus.",

            showCancelButton: true,

            confirmButtonText: "Ya, Hapus",

            cancelButtonText: "Batal",

            confirmButtonColor: "#dc3545",

            reverseButtons: true,

            allowOutsideClick: false

        });

        if (!konfirmasi.isConfirmed) return;

        // ==========================================
        // 4. PROSES DELETE
        // ==========================================

        const response = await fetch(
            `/api/soap/bedah-central/delete/${id}`,
            {
                method: "DELETE",
                headers: {
                    "Content-Type": "application/json"
                }
            }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {

            // Jika status berubah setelah pengecekan
            if (
                response.status === 400 &&
                String(result.msg || "").toUpperCase().includes("STATUS")
            ) {
                await Swal.fire(
                    "Tidak Dapat Dihapus",
                    "Hanya bisa hapus jika status masih RENCANA.",
                    "warning"
                );

                await loadRiwayatBedahCentral();
                return;
            }

            throw new Error(
                result.msg || "Gagal menghapus order."
            );
        }

        // ==========================================
        // 5. NOTIFIKASI BERHASIL
        // ==========================================

        await Swal.fire({

            icon: "success",

            title: "Berhasil!",

            text: "Order rencana operasi berhasil dihapus.",

            confirmButtonText: "OK",

            confirmButtonColor: "#198754"

        });

        // Muat ulang riwayat
        await loadRiwayatBedahCentral();

    } catch (error) {

        console.error(
            "HAPUS ORDER BEDAH CENTRAL:",
            error
        );

        Swal.fire(
            "Gagal!",
            error.message,
            "error"
        );

    }

};


/* =====================================================
   BEDAH CENTRAL - POPUP SERAH TERIMA PASIEN
   UI ONLY - BELUM TERHUBUNG API / DATABASE
===================================================== */

/* =====================================================
   BEDAH CENTRAL - LOAD PEMERIKSAAN PENUNJANG
   LAB & RADIOLOGI
   Satu checkbox = satu nomor order
===================================================== */

async function loadPemeriksaanPenunjangSerahTerima() {

    const elLab = document.getElementById("bcSTListLaboratorium");
    const elRad = document.getElementById("bcSTListRadiologi");

    if (!elLab || !elRad) return;

    const kunjunganId =
        state.kunjunganId ||
        window.currentKunjunganID;

    if (!kunjunganId) {
        elLab.innerHTML = `<div class="text-muted">Kunjungan tidak ditemukan.</div>`;
        elRad.innerHTML = `<div class="text-muted">Kunjungan tidak ditemukan.</div>`;
        return;
    }

    elLab.innerHTML = `<div class="text-muted">Memuat data laboratorium...</div>`;
    elRad.innerHTML = `<div class="text-muted">Memuat data radiologi...</div>`;

    try {

        const response = await fetch(
            `/api/soap/serah-terima/penunjang/${kunjunganId}`
        );

        if (!response.ok) {
            throw new Error("Gagal mengambil pemeriksaan penunjang.");
        }

        const result = await response.json();

        if (!result.success) {
            throw new Error(result.msg || "Data pemeriksaan gagal dimuat.");
        }

        const laboratorium = Array.isArray(result.laboratorium)
            ? result.laboratorium
            : [];

        const radiologi = Array.isArray(result.radiologi)
            ? result.radiologi
            : [];

        // =================================================
        // RENDER ORDER LABORATORIUM
        // =================================================

        if (!laboratorium.length) {

            elLab.innerHTML = `
                <div class="bc-st-empty">
                    Belum ada hasil laboratorium terverifikasi.
                </div>
            `;

        } else {

            elLab.innerHTML = laboratorium.map(order => {

                const orderId = Number(order.lab_order_id);
                const nomor = escapeHtml(order.nomor_order_lab || "-");

                return `
                    <div class="bc-st-order-item">

                        <div class="bc-st-order-header">

                            <label class="bc-st-order-checkbox">
                                <input
                                    type="checkbox"
                                    class="bc-st-penunjang-checkbox"
                                    data-jenis="LAB"
                                    data-order-id="${orderId}"
                                    value="${orderId}"
                                >

                                <span class="bc-st-order-number">
                                    ${nomor}
                                </span>
                            </label>

                            <button
                                type="button"
                                class="bc-st-order-toggle"
                                data-jenis="LAB"
                                data-order-id="${orderId}"
                            >
                                <i class="fas fa-chevron-down"></i>
                                Lihat Hasil
                            </button>

                        </div>

                        <div
                            class="bc-st-order-meta">
                            ${escapeHtml(order.tanggal_order || "-")}
                            <span class="badge bg-success">
                                Terverifikasi
                            </span>
                        </div>

                        <div
                            class="bc-st-order-result"
                            id="bcSTResultLAB_${orderId}"
                        ></div>

                    </div>
                `;

            }).join("");

        }

        // =================================================
        // RENDER ORDER RADIOLOGI
        // =================================================

        if (!radiologi.length) {

            elRad.innerHTML = `
                <div class="bc-st-empty">
                    Belum ada hasil radiologi terverifikasi.
                </div>
            `;

        } else {

            elRad.innerHTML = radiologi.map(order => {

                const orderId = Number(order.radiologi_order_id);
                const nomor = escapeHtml(order.nomor_order_radiologi || "-");

                return `
                    <div class="bc-st-order-item">

                        <div class="bc-st-order-header">

                            <label class="bc-st-order-checkbox">
                                <input
                                    type="checkbox"
                                    class="bc-st-penunjang-checkbox"
                                    data-jenis="RAD"
                                    data-order-id="${orderId}"
                                    value="${orderId}"
                                >

                                <span class="bc-st-order-number">
                                    ${nomor}
                                </span>
                            </label>

                            <button
                                type="button"
                                class="bc-st-order-toggle"
                                data-jenis="RAD"
                                data-order-id="${orderId}"
                            >
                                <i class="fas fa-chevron-down"></i>
                                Lihat Hasil
                            </button>

                        </div>

                        <div class="bc-st-order-meta">
                            ${escapeHtml(order.tanggal_order || "-")}
                            <span class="badge bg-success">
                                Terverifikasi
                            </span>
                        </div>

                        <div
                            class="bc-st-order-result"
                            id="bcSTResultRAD_${orderId}"
                        ></div>

                    </div>
                `;

            }).join("");

        }

        // =================================================
        // EVENT TOGGLE HASIL ORDER
        // =================================================

        document.querySelectorAll(".bc-st-order-toggle").forEach(button => {

            button.addEventListener("click", async function () {

                const jenis = this.dataset.jenis;
                const orderId = this.dataset.orderId;

                const prefix = jenis === "LAB" ? "LAB" : "RAD";

                const resultEl = document.getElementById(
                    `bcSTResult${prefix}_${orderId}`
                );

                if (!resultEl) return;

                const sedangTampil = resultEl.classList.contains("show");

                if (sedangTampil) {

                    resultEl.classList.remove("show");

                    this.innerHTML = `
                        <i class="fas fa-chevron-down"></i>
                        Lihat Hasil
                    `;

                    return;
                }

                resultEl.classList.add("show");

                this.innerHTML = `
                    <i class="fas fa-spinner fa-spin"></i>
                    Memuat...
                `;

                try {

                    const detailResponse = await fetch(
                        `/api/soap/serah-terima/penunjang/${jenis}/${orderId}`
                    );

                    if (!detailResponse.ok) {
                        throw new Error("Gagal mengambil detail hasil.");
                    }

                    const detailData = await detailResponse.json();

                    if (!detailData.success) {
                        throw new Error(
                            detailData.msg || "Detail hasil tidak tersedia."
                        );
                    }

                    resultEl.innerHTML = jenis === "LAB"
                        ? renderHasilLabSerahTerima(detailData.data)
                        : renderHasilRadiologiSerahTerima(detailData.data);

                    this.innerHTML = `
                        <i class="fas fa-chevron-up"></i>
                        Tutup Hasil
                    `;

                } catch (error) {

                    console.error(error);

                    resultEl.innerHTML = `
                        <div class="text-danger">
                            ${escapeHtml(error.message)}
                        </div>
                    `;

                    this.innerHTML = `
                        <i class="fas fa-chevron-up"></i>
                        Tutup Hasil
                    `;

                }

            });

        });

    } catch (error) {

        console.error("PENUNJANG SERAH TERIMA:", error);

        elLab.innerHTML = `
            <div class="text-danger">
                ${escapeHtml(error.message)}
            </div>
        `;

        elRad.innerHTML = `
            <div class="text-danger">
                ${escapeHtml(error.message)}
            </div>
        `;

    }

}


// =====================================================
// RENDER HASIL LABORATORIUM
// Struktur mengikuti groups pada CPPT
// =====================================================

function renderHasilLabSerahTerima(data) {

    const groups = Array.isArray(data.groups)
        ? data.groups
        : [];

    if (!groups.length) {
        return `<div class="bc-st-empty">Hasil laboratorium tidak tersedia.</div>`;
    }

    let html = "";

    groups.forEach(group => {

        html += `
            <div class="bc-st-lab-group">
                <strong>${escapeHtml(group.nama_jenis || "-")}</strong>
            </div>
        `;

        (group.pemeriksaan || []).forEach(pemeriksaan => {

            html += `
                <div class="bc-st-lab-pemeriksaan">
                    ${escapeHtml(pemeriksaan.nama_pemeriksaan || "-")}
                </div>
            `;

            (pemeriksaan.detail || []).forEach(detail => {

                const flag = String(detail.flag || "").toUpperCase();

                html += `
                    <div class="lab-row ${
                        flag === "H" ? "lab-high" :
                        flag === "L" ? "lab-low" :
                        flag === "N" ? "lab-normal" : ""
                    }">

                        <div class="lab-col-nama">
                            ${escapeHtml(detail.nama_detail || "-")}
                        </div>

                        <div class="lab-col-nilai">
                            ${escapeHtml(detail.nilai ?? "-")}
                            ${escapeHtml(detail.satuan || "")}
                        </div>

                        <div class="lab-col-normal">
                            ${escapeHtml(detail.nilai_normal || "-")}
                        </div>

                        <div class="lab-col-flag">
                            ${escapeHtml(detail.flag || "")}
                        </div>

                    </div>
                `;

            });

        });

    });

    return html;
}


// =====================================================
// RENDER HASIL RADIOLOGI
// Struktur mengikuti hasil_pemeriksaan pada CPPT
// =====================================================

function renderHasilRadiologiSerahTerima(data) {

    const detail = Array.isArray(data.detail)
        ? data.detail
        : [];

    if (!detail.length) {
        return `<div class="bc-st-empty">Hasil radiologi tidak tersedia.</div>`;
    }

    let html = "";

    detail.forEach((rad, index) => {

        html += `
            <div class="rad-soap-card">

                <div class="rad-card-top">
                    <div class="rad-card-title">
                        <strong>${escapeHtml(rad.nama || "-")}</strong>
                    </div>
                </div>
        `;

        const hasilList = Array.isArray(rad.hasil_pemeriksaan)
            ? rad.hasil_pemeriksaan
            : [];

        hasilList.forEach(hasil => {

            html += `
                <div class="rad-item-result">

                    ${hasil.hasil ? `
                        <div class="rad-line">
                            <strong>Hasil:</strong>
                            ${escapeHtml(hasil.hasil)}
                        </div>
                    ` : ""}

                    ${hasil.kesimpulan ? `
                        <div class="rad-line">
                            <strong>Kesimpulan:</strong>
                            ${escapeHtml(hasil.kesimpulan)}
                        </div>
                    ` : ""}

                    ${hasil.keterangan ? `
                        <div class="rad-line">
                            <strong>Keterangan:</strong>
                            ${escapeHtml(hasil.keterangan)}
                        </div>
                    ` : ""}

                </div>
            `;

            const fotoList = Array.isArray(hasil.foto)
                ? hasil.foto
                : [];

            if (fotoList.length) {

                html += `<div class="bc-st-rad-foto-grid">`;

                fotoList.forEach(foto => {

                    html += `
                        <div class="bc-st-rad-foto">

                            <img
                                src="${escapeHtml(foto.foto_url || "")}"
                                alt="${escapeHtml(foto.nama_file || "Foto Radiologi")}"
                                loading="lazy"
                                onclick="window.open(this.src, '_blank')"
                            >

                            <small>
                                ${escapeHtml(foto.keterangan || foto.nama_file || "")}
                            </small>

                        </div>
                    `;

                });

                html += `</div>`;

            }

        });

        html += `</div>`;

    });

    return html;
}

window.openSerahTerimaBedahCentral = async function (
    orderId,
    nomorRencana
) {
    state.okVerifikasiId = null;

    if (!orderId) {
        Swal.fire({
            icon: "warning",
            title: "Data Tidak Valid",
            text: "ID rencana operasi tidak ditemukan."
        });
        return;
    }

    const html = `
        <div class="bc-st-container">

            <div class="bc-st-info">
                <div class="bc-st-info-header">
                    <i class="fas fa-user-injured"></i>
                    Informasi Rencana Operasi
                </div>

                <div class="bc-st-info-grid">

                    <div class="bc-st-info-item">
                        <label>Nomor Rencana</label>
                        <strong>${escapeHtml(nomorRencana || "-")}</strong>
                    </div>

                    <div class="bc-st-info-item">
                        <label>Nama Pasien</label>
                        <strong id="bcSTNamaPasien">-</strong>
                    </div>

                    <div class="bc-st-info-item">
                        <label>No. RM</label>
                        <strong id="bcSTNoRM">-</strong>
                    </div>

                    <div class="bc-st-info-item">
                        <label>Ruangan Asal</label>
                        <strong id="bcSTRuanganAsal">-</strong>
                    </div>

                    <div class="bc-st-info-item">
                        <label>Dokter Operator</label>
                        <strong id="bcSTDokterOperator">-</strong>
                    </div>

                </div>
            </div>

            <!-- 1. KONDISI KLINIS -->
            <div class="bc-st-section">
                <div class="bc-st-section-title">
                    <span class="bc-st-number">1</span>
                    Kondisi Klinis Pasien
                </div>

                <div class="bc-st-vital-grid">

                    <div class="bc-st-vital-item">
                        <label>Tekanan Darah (mmHg)</label>

                        <div class="bc-st-td-input">
                            <input type="number" id="bcSTTDSistolik">
                            <span>/</span>
                            <input type="number" id="bcSTTDDiastolik">
                        </div>
                    </div>

                    <div class="bc-st-vital-item">
                        <label>Nadi (x/menit)</label>
                        <input type="number" id="bcSTNadi">
                    </div>

                    <div class="bc-st-vital-item">
                        <label>Respirasi (x/menit)</label>
                        <input type="number" id="bcSTRespirasi">
                    </div>

                    <div class="bc-st-vital-item">
                        <label>Suhu (°C)</label>
                        <input type="number" step="0.1" id="bcSTSuhu">
                    </div>

                    <div class="bc-st-vital-item">
                        <label>SpO2 (%)</label>
                        <input type="number" id="bcSTSpO2">
                    </div>

                    <div class="bc-st-vital-item">
                        <label>Skala Nyeri (0-10)</label>
                        <input type="number" min="0" max="10" id="bcSTSkalaNyeri">
                    </div>

                    <div class="bc-st-vital-item">
                        <label>Kesadaran</label>
                        <select id="bcSTKesadaran">
                            <option value="">-- Pilih Kesadaran --</option>
                        </select>
                    </div>

                    <div class="bc-st-vital-item">
                        <label>Kondisi Umum</label>
                        <select id="bcSTKondisiUmum">
                            <option value="">-- Pilih Kondisi --</option>
                        </select>
                    </div>

                </div>
            </div>

            <!-- 2. PERSIAPAN PASIEN -->
            <div class="bc-st-section">
                <div class="bc-st-section-title">
                    <span class="bc-st-number">2</span>
                    Persiapan Pasien
                </div>

                <div class="bc-st-check-grid">
                    ${[
                        ["identitas", "Identitas pasien sudah diverifikasi"],
                        ["consent_operasi", "Informed consent operasi tersedia"],
                        ["consent_anestesi", "Informed consent anestesi tersedia"],
                        ["puasa", "Puasa sesuai instruksi"],
                        ["akses_iv", "Akses IV sudah terpasang"],
                        ["persiapan_kulit", "Persiapan area operasi"],
                        ["alergi", "Riwayat alergi sudah diinformasikan"],
                        ["perhiasan", "Perhiasan dan benda berharga diamankan"],
                        ["penunjang", "Pemeriksaan penunjang sudah diperiksa"]
                    ].map(([id, label]) => `
                        <label class="bc-st-check-item">
                            <input type="checkbox" id="bcSTPersiapan_${id}">
                            <span>${label}</span>
                        </label>
                    `).join("")}
                </div>
            </div>

            <!-- 3. PENANDAAN LOKASI OPERASI -->
            <div class="bc-st-section">
                <div class="bc-st-section-title">
                    <span class="bc-st-number">3</span>
                    Penandaan Lokasi Operasi
                </div>

                <div class="bc-st-marking">
                    <div class="bc-st-marking-info">
                        <i class="fas fa-map-marker-alt"></i>
                        <div>
                            <strong>Lokasi Operasi</strong>
                            <p>
                                Gambar anatomi dimuat otomatis
                                berdasarkan tindakan operasi.
                            </p>
                        </div>
                    </div>

                    <div class="bc-st-anatomy-placeholder"
                         id="bcSTAnatomiContainer">
                        <div class="bc-st-anatomi-loading">
                            <i class="fas fa-spinner fa-spin"></i>
                            Memuat gambar anatomi...
                        </div>
                    </div>

                </div>
            </div>

            <!-- 4. PEMERIKSAAN PENUNJANG -->
            <div class="bc-st-section">
                <div class="bc-st-section-title">
                    <span class="bc-st-number">4</span>
                    Pemeriksaan Penunjang
                </div>

                <div class="bc-st-exam-card">
                    <div class="bc-st-exam-header">
                        <strong>
                            <i class="fas fa-flask"></i> Laboratorium
                        </strong>
                        <span class="bc-st-exam-source">Order Kunjungan</span>
                    </div>

                    <div id="bcSTListLaboratorium" class="bc-st-exam-list">
                        <div class="bc-st-empty">
                            Memuat daftar order laboratorium...
                        </div>
                    </div>
                </div>

                <div class="bc-st-exam-card">
                    <div class="bc-st-exam-header">
                        <strong>
                            <i class="fas fa-x-ray"></i> Radiologi
                        </strong>
                        <span class="bc-st-exam-source">Order Kunjungan</span>
                    </div>

                    <div id="bcSTListRadiologi" class="bc-st-exam-list">
                        <div class="bc-st-empty">
                            Memuat daftar order radiologi...
                        </div>
                    </div>
                </div>

                <div class="bc-st-exam-note">
                    Checklist digunakan untuk memastikan hasil pemeriksaan
                    sudah tersedia dan diserahkan. Hasil tidak diinput ulang di sini.
                </div>
            </div>

            <!-- 5. ALAT DAN KONDISI TAMBAHAN -->
            <div class="bc-st-section">
                <div class="bc-st-section-title">
                    <span class="bc-st-number">5</span>
                    Alat dan Kondisi Tambahan
                </div>

                <div class="bc-st-grid bc-st-alat-grid">
                    ${[
                        ["infus", "Infus"],
                        ["oksigen", "Oksigen"],
                        ["kateter", "Kateter Urin"],
                        ["drain", "Drain"]
                    ].map(([id, label]) => `
                        <div class="bc-st-alat-item">

                            <label for="bcSTAlat_${id}">
                                ${label}
                            </label>

                            <div class="bc-st-alat-status">
                                <input
                                    type="checkbox"
                                    id="bcSTAlat_${id}"
                                    class="bc-st-alat-checkbox"
                                    value="ADA"
                                >

                                <span class="bc-st-alat-status-text active">
                                    TERPASANG
                                </span>
                            </div>

                        </div>
                    `).join("")}
                </div>

                <div class="bc-st-field">
                    <label>Alat Bantu Lainnya</label>
                    <input type="text" id="bcSTAlatLainnya"
                           placeholder="Sebutkan jika ada...">
                </div>
            </div>

            <!-- 6. CATATAN -->
            <div class="bc-st-section">
                <div class="bc-st-section-title">
                    <span class="bc-st-number">6</span>
                    Catatan Serah Terima
                </div>

                <div class="bc-st-field">
                    <label>Keluhan / Kondisi Khusus</label>
                    <textarea id="bcSTKeluhan" rows="2"
                              placeholder="Keluhan atau kondisi khusus pasien..."></textarea>
                </div>

                <div class="bc-st-field">
                    <label>Obat Terakhir yang Diberikan</label>
                    <textarea id="bcSTObatTerakhir" rows="2"
                              placeholder="Nama obat, dosis, dan waktu pemberian..."></textarea>
                </div>

                <div class="bc-st-field">
                    <label>Instruksi Dokter / Catatan Tambahan</label>
                    <textarea id="bcSTCatatan" rows="3"
                              placeholder="Masukkan catatan tambahan..."></textarea>
                </div>
            </div>

            <!-- 7. PETUGAS -->
            <div class="bc-st-section">
                <div class="bc-st-section-title">
                    <span class="bc-st-number">7</span>
                    Petugas Serah Terima
                </div>

                <div class="bc-st-grid">

                    <div class="bc-st-field">
                        <label>Perawat Pengirim</label>

                        <div class="bc-st-petugas-autocomplete">
                            <input
                                type="text"
                                id="bcSTPerawatPengirim"
                                placeholder="Memuat petugas..."
                                autocomplete="off"
                            >

                            <input
                                type="hidden"
                                id="bcSTPerawatPengirimId"
                                value=""
                            >

                            <div
                                id="bcSTPerawatPengirimSuggestions"
                                class="bc-st-petugas-suggestions">
                            </div>
                        </div>
                    </div>

                    <div class="bc-st-field">
                        <label>Tanggal dan Jam Serah Terima</label>

                        <input
                            type="datetime-local"
                            id="bcSTWaktu"
                            step="60"
                        >
                    </div>

                </div>

                <div class="bc-st-footer-note">
                    <i class="fas fa-info-circle"></i>
                    Setelah serah terima disimpan, perawat Kamar Operasi
                    melakukan pemeriksaan dan konfirmasi penerimaan secara terpisah.
                </div>
            </div>

            <!-- PESAN VALIDASI -->
            <div
                id="serahTerimaError"
                style="
                    display:none;
                    margin:12px 0;
                    padding:12px 16px;
                    border:1px solid #f5c2c7;
                    background:#f8d7da;
                    color:#842029;
                    border-radius:6px;
                    font-size:13px;
                    white-space:pre-line;
                    text-align:left;
                ">
            </div>

        </div>
    `;

    await Swal.fire({
        title: "Serah Terima Pasien Bedah Central",
        html: html,
        width: "1000px",

        showConfirmButton: true,
        confirmButtonText: "Tutup Popup",
        confirmButtonColor: "#64748b",

        showCancelButton: false,
        allowOutsideClick: false,
        heightAuto: false,

        customClass: {
            popup: "bc-st-popup",
            title: "bc-st-popup-title",
            htmlContainer: "bc-st-popup-content",
            confirmButton: "bc-st-popup-close"
        },

        // GET GAMBAR SETELAH POPUP SELESAI DIRENDER
        didOpen: async () => {

        // =============================================
        // 1. TOMBOL SIMPAN
        // =============================================

        const actions = Swal.getActions();

        if (actions) {

            const btnSimpan = document.createElement("button");

            btnSimpan.type = "button";
            btnSimpan.id = "btnSimpanSerahTerima";
            btnSimpan.className = "btn-simpan-serah-terima";

            btnSimpan.innerHTML = `
                <i class="fas fa-save"></i>
                Simpan Serah Terima
            `;

            btnSimpan.addEventListener("click", function () {
                window.simpanSerahTerimaBedahCentral(Number(orderId));
            });

            actions.insertBefore(btnSimpan, actions.firstChild);
        }

        // =============================================
        // 2. LOAD DEFAULT WAKTU
        // =============================================

        setWaktuSerahTerimaDefault();

        // =============================================
        // 3. LOAD MASTER
        // =============================================

        await Promise.all([
            loadMasterKesadaranBedahCentral(),
            loadMasterKondisiUmumBedahCentral()
        ]);

        // =============================================
        // 4. LOAD DATA POPUP
        // =============================================

        await Promise.all([
            loadInformasiRencanaSerahTerima(orderId),
            loadAnatomiBedahCentral(orderId),
            loadPemeriksaanPenunjangSerahTerima(),
            loadPetugasLoginBedahCentral()
        ]);

        // =============================================
        // 5. CEK DATA SERAH TERIMA TERSIMPAN
        // =============================================

        try {

            const response = await fetch(
                `/api/soap/bedah-central/serah-terima/detail/${Number(orderId)}`
            );

            const result = await response.json();

            if (!response.ok || !result.success) {

                console.error("[DETAIL SERAH TERIMA API]", result);

                throw new Error(
                    result.detail || result.msg ||
                    "Gagal mengambil data serah terima."
                );
            }

            if (result.exists && result.data) {

                isiFormSerahTerimaDariTransaksi(result.data);

                console.log(
                    "DATA SERAH TERIMA:",
                    result.data
                );

            } else {

                console.log(
                    "Belum ada data serah terima."
                );

            }

        } catch (error) {

            console.error("GET DETAIL SERAH TERIMA:", error);

            const errorBox = document.getElementById("serahTerimaError");

            if (errorBox) {
                errorBox.textContent = error.message;
                errorBox.style.display = "block";
            }
        }
    }
    });
};


// =====================================================
// GET GAMBAR ANATOMI BEDAH CENTRAL
// =====================================================

// =====================================================
// GET GAMBAR ANATOMI BEDAH CENTRAL
// ORDER ID -> DETAIL TINDAKAN -> GAMBAR ANATOMI
// =====================================================


async function loadAnatomiBedahCentral(orderId) {

    const container = document.getElementById(
        "bcSTAnatomiContainer"
    );

    if (!container) return;

    container.innerHTML = `
        <div class="bc-st-anatomi-loading">
            <i class="fas fa-spinner fa-spin"></i>
            Memuat gambar anatomi...
        </div>
    `;

    try {

        // =============================================
        // 1. AMBIL DETAIL ORDER
        // =============================================

        const responseOrder = await fetch(
            `/api/soap/bedah-central/list/${currentKunjunganID}`
        );

        const resultOrder = await responseOrder.json();

        if (!responseOrder.ok || !resultOrder.success) {
            throw new Error(
                resultOrder.msg || "Gagal mengambil detail order operasi."
            );
        }

        const order = (resultOrder.data || []).find(
            item =>
                Number(item.ok_rencana_operasi_id) === Number(orderId)
        );

        if (!order) {
            throw new Error("Order operasi tidak ditemukan.");
        }

        const detail = order.detail || [];

        if (!detail.length) {
            throw new Error("Detail tindakan operasi belum tersedia.");
        }

        // =============================================
        // 2. AMBIL TINDAKAN ID
        // =============================================

        const tindakanId = detail[0].tindakan_id;

        if (!tindakanId) {
            throw new Error("Tindakan ID tidak ditemukan.");
        }

        console.log(
            "TINDAKAN ID UNTUK ANATOMI:",
            tindakanId
        );

        // =============================================
        // 3. GET GAMBAR ANATOMI
        // =============================================

        const responseGambar = await fetch(
            `/api/soap/bedah-central/anatomi/${tindakanId}`
        );

        const resultGambar = await responseGambar.json();

        if (!responseGambar.ok || !resultGambar.success) {
            throw new Error(
                resultGambar.msg || "Gagal mengambil gambar anatomi."
            );
        }

        const gambar = resultGambar.data || [];

        if (!gambar.length) {
            container.innerHTML = `
                <div class="bc-st-empty">
                    Belum ada gambar anatomi untuk tindakan ini.
                </div>
            `;
            return;
        }

        // =============================================
        // 4. RENDER GAMBAR ANATOMI
        // =============================================

        anatomiPenandaan = [];
        anatomiMarkAktif = null;
        anatomiNomorUrut = 0;

        container.innerHTML = gambar.map(item => `
            <div class="bc-st-anatomi-item"
                 data-gambar-id="${Number(item.ok_anatomi_gambar_id)}">

                <div class="bc-st-anatomi-title">
                    <strong>
                        ${escapeHtml(item.gambar_nama || "Gambar Anatomi")}
                    </strong>

                    <small>
                        ${escapeHtml(item.gambar_perspektif || "")}
                    </small>
                </div>

                <div class="bc-st-anatomi-stage"
                     data-gambar-id="${Number(item.ok_anatomi_gambar_id)}">

                    <img
                        src="${escapeHtml(item.gambar_url || "")}"
                        alt="${escapeHtml(item.gambar_nama || "Anatomi")}"
                        class="bc-st-anatomi-image"
                        draggable="false"
                    >

                    <!-- FORM POPUP PENANDAAN -->
                    <div class="bc-st-mark-form"
                         id="bcSTMarkForm_${Number(item.ok_anatomi_gambar_id)}"
                         style="display:none;">

                        <div class="bc-st-mark-form-header">
                            <strong>
                                <i class="fas fa-map-marker-alt"></i>
                                Detail Penandaan Lokasi
                            </strong>

                            <span class="bc-st-mark-nomor"></span>
                        </div>

                        <div class="bc-st-mark-form-grid">

                            <div class="bc-st-field">
                                <label>Struktur Anatomi</label>
                                <input
                                    type="text"
                                    class="bc-st-mark-struktur"
                                    placeholder="Contoh: Kornea, Iris, Lensa..."
                                >
                            </div>

                            <div class="bc-st-field">
                                <label>Sisi Tubuh</label>
                                <select class="bc-st-mark-sisi">
                                    <option value="">Pilih Sisi</option>
                                    <option value="KANAN">Kanan (OD)</option>
                                    <option value="KIRI">Kiri (OS)</option>
                                    <option value="KEDUA">Kedua (OU)</option>
                                    <option value="TIDAK_BERLAKU">Tidak Berlaku</option>
                                </select>
                            </div>

                            <div class="bc-st-field">
                                <label>Lokasi / Keterangan</label>
                                <input
                                    type="text"
                                    class="bc-st-mark-lokasi"
                                    placeholder="Keterangan lokasi penandaan..."
                                >
                            </div>

                            <div class="bc-st-field">
                                <label>Catatan Tambahan</label>
                                <textarea
                                    class="bc-st-mark-catatan"
                                    rows="2"
                                    placeholder="Catatan tambahan..."
                                ></textarea>
                            </div>

                        </div>

                        <div class="bc-st-mark-form-actions">
                            <button type="button"
                                    class="btn btn-sm btn-secondary bc-st-mark-batal">
                                Batal
                            </button>

                            <button type="button"
                                    class="btn btn-sm btn-primary bc-st-mark-tambah">
                                <i class="fas fa-plus"></i>
                                Tambah Penandaan
                            </button>
                        </div>

                    </div>

                </div>

                <div class="bc-st-anatomi-description">
                    ${escapeHtml(item.gambar_deskripsi || "")}
                </div>

                <!-- FORM PENANDAAN -->
                <div class="bc-st-mark-form"
                     id="bcSTMarkForm_${Number(item.ok_anatomi_gambar_id)}"
                     style="display:none;">

                    <div class="bc-st-mark-form-header">
                        <strong>
                            <i class="fas fa-map-marker-alt"></i>
                            Detail Penandaan Lokasi
                        </strong>

                        <span class="bc-st-mark-nomor"></span>
                    </div>

                    <div class="bc-st-mark-form-grid">

                        <div class="bc-st-field">
                            <label>Struktur Anatomi</label>
                            <input
                                type="text"
                                class="bc-st-mark-struktur"
                                placeholder="Contoh: Kornea, Iris, Lensa..."
                            >
                        </div>

                        <div class="bc-st-field">
                            <label>Sisi Tubuh</label>
                            <select class="bc-st-mark-sisi">
                                <option value="">Pilih Sisi</option>
                                <option value="KANAN">Kanan (OD)</option>
                                <option value="KIRI">Kiri (OS)</option>
                                <option value="KEDUA">Kedua (OU)</option>
                                <option value="TIDAK_BERLAKU">Tidak Berlaku</option>
                            </select>
                        </div>

                        <div class="bc-st-field">
                            <label>Lokasi / Keterangan</label>
                            <input
                                type="text"
                                class="bc-st-mark-lokasi"
                                placeholder="Keterangan lokasi penandaan..."
                            >
                        </div>

                        <div class="bc-st-field">
                            <label>Catatan Tambahan</label>
                            <textarea
                                class="bc-st-mark-catatan"
                                rows="2"
                                placeholder="Catatan tambahan..."
                            ></textarea>
                        </div>

                    </div>

                    <div class="bc-st-mark-form-actions">
                        <button type="button"
                                class="btn btn-sm btn-secondary bc-st-mark-batal">
                            Batal
                        </button>

                        <button type="button"
                                class="btn btn-sm btn-primary bc-st-mark-tambah">
                            <i class="fas fa-plus"></i>
                            Tambah Penandaan
                        </button>
                    </div>

                </div>

                <!-- GRID PENANDAAN -->
                <div class="bc-st-mark-grid-wrapper">

                    <strong class="bc-st-mark-grid-title">
                        Daftar Penandaan
                    </strong>

                    <div class="table-responsive">
                        <table class="table table-bordered table-sm">
                            <thead>
                                <tr>
                                    <th width="50">No</th>
                                    <th>Struktur Anatomi</th>
                                    <th>Sisi</th>
                                    <th>Lokasi</th>
                                    <th>Koordinat</th>
                                    <th>Catatan</th>
                                    <th width="100">Aksi</th>
                                </tr>
                            </thead>

                            <tbody class="bc-st-mark-grid-body">
                                <tr>
                                    <td colspan="7" class="text-center text-muted">
                                        Belum ada penandaan.
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>

                </div>

            </div>
        `).join("");

        console.log("GAMBAR ANATOMI BERHASIL DIMUAT:", gambar);

    } catch (error) {

        console.error("GET GAMBAR ANATOMI:", error);

        container.innerHTML = `
            <div class="bc-st-empty text-danger">
                ${escapeHtml(error.message)}
            </div>
        `;
    }
}



// =====================================================
// PENANDAAN ANATOMI - EVENT KLIK GAMBAR
// =====================================================

function getAnatomiContainer() {
    return document.getElementById("bcSTAnatomiContainer");
}

// Event klik gambar
document.addEventListener("click", function (e) {

    const image = e.target.closest(".bc-st-anatomi-image");

    if (!image) return;

    const stage = image.closest(".bc-st-anatomi-stage");

    if (!stage) return;

    const rect = image.getBoundingClientRect();

    if (!rect.width || !rect.height) return;

    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;

    if (x < 0 || x > 100 || y < 0 || y > 100) return;

    const gambarId = Number(stage.dataset.gambarId);

    const item = stage.closest(".bc-st-anatomi-item");

    const form = item.querySelector(".bc-st-mark-form");

    // Nomor penandaan berikutnya untuk gambar ini
    const nomor = anatomiPenandaan.filter(
        x => Number(x.ok_anatomi_gambar_id) === gambarId
    ).length + 1;

    anatomiNomorUrut++;

    anatomiMarkAktif = {
        id: anatomiNomorUrut,
        ok_anatomi_gambar_id: gambarId,
        gambar_nama: item.querySelector(
            ".bc-st-anatomi-title strong"
        )?.textContent.trim() || "-",
        koordinat_x: Number(x.toFixed(2)),
        koordinat_y: Number(y.toFixed(2))
    };

    // Hapus marker sementara sebelumnya
    stage.querySelectorAll(".bc-st-anatomi-marker-pending")
        .forEach(marker => marker.remove());

    // Buat marker sementara
    const marker = document.createElement("div");
    

    marker.className =
        "bc-st-anatomi-marker bc-st-anatomi-marker-pending";
    marker.dataset.markId = String(anatomiMarkAktif.id);

    marker.style.left = `${anatomiMarkAktif.koordinat_x}%`;
    marker.style.top = `${anatomiMarkAktif.koordinat_y}%`;

    const nomorMarker = document.createElement("span");

    nomorMarker.textContent = nomor;

    marker.appendChild(nomorMarker);

    stage.appendChild(marker);

    // ======================================
    // TAMPILKAN POPUP DI SAMPING TITIK
    // ======================================

    form.style.display = "block";
    form.dataset.gambarId = gambarId;

    // Reset posisi awal
    form.style.left = "0px";
    form.style.top = "0px";

    // Ukuran dan posisi titik
    const titikX = (x / 100) * stage.clientWidth;
    const titikY = (y / 100) * stage.clientHeight;

    // Ukuran popup
    const formWidth = form.offsetWidth;
    const formHeight = form.offsetHeight;
    const stageWidth = stage.clientWidth;
    const stageHeight = stage.clientHeight;

    // Default: popup di sebelah kanan titik
    let posisiX = titikX + 22;
    let posisiY = titikY - 15;

    // Jika tidak cukup ruang di kanan, pindah ke kiri
    if (posisiX + formWidth > stageWidth) {
        posisiX = titikX - formWidth - 22;
    }

    // Batasi agar popup tidak keluar area gambar
    posisiX = Math.max(
        5,
        Math.min(posisiX, stageWidth - formWidth - 5)
    );

    // Jika terlalu bawah, tampilkan di atas titik
    if (posisiY + formHeight > stageHeight) {
        posisiY = titikY - formHeight - 20;
    }

    posisiY = Math.max(
        5,
        Math.min(posisiY, stageHeight - formHeight - 5)
    );

    form.style.left = `${posisiX}px`;
    form.style.top = `${posisiY}px`;

    form.querySelector(".bc-st-mark-nomor").textContent =
        `Titik ${nomor}`;

    // Kosongkan input
    form.querySelector(".bc-st-mark-struktur").value = "";
    form.querySelector(".bc-st-mark-sisi").value = "";
    form.querySelector(".bc-st-mark-lokasi").value = "";
    form.querySelector(".bc-st-mark-catatan").value = "";

    form.scrollIntoView({
        behavior: "smooth",
        block: "nearest"
    });

    form.querySelector(".bc-st-mark-struktur").focus();

    console.log("TITIK ANATOMI DIPILIH:", anatomiMarkAktif);

});


// =====================================================
// EVENT TAMBAH / BATAL PENANDAAN
// =====================================================

document.addEventListener("click", function (e) {

    const tombolTambah = e.target.closest(".bc-st-mark-tambah");
    const tombolBatal = e.target.closest(".bc-st-mark-batal");

    // -----------------------------------------
    // BATAL
    // -----------------------------------------

    if (tombolBatal) {

        const form = tombolBatal.closest(".bc-st-mark-form");

        const gambarId = Number(form.dataset.gambarId);

        const item = form.closest(".bc-st-anatomi-item");

        const stage = item.querySelector(".bc-st-anatomi-stage");

        stage.querySelectorAll(".bc-st-anatomi-marker-pending")
            .forEach(marker => marker.remove());

        form.style.display = "none";

        anatomiMarkAktif = null;

        return;
    }

    // -----------------------------------------
    // TAMBAH PENANDAAN
    // -----------------------------------------

    if (!tombolTambah) return;

    const form = tombolTambah.closest(".bc-st-mark-form");

    const gambarId = Number(form.dataset.gambarId);

    if (
        !anatomiMarkAktif ||
        Number(anatomiMarkAktif.ok_anatomi_gambar_id) !== gambarId
    ) {
        return;
    }

    const struktur = form.querySelector(
        ".bc-st-mark-struktur"
    ).value.trim();

    const sisi = form.querySelector(
        ".bc-st-mark-sisi"
    ).value;

    const lokasi = form.querySelector(
        ".bc-st-mark-lokasi"
    ).value.trim();

    const catatan = form.querySelector(
        ".bc-st-mark-catatan"
    ).value.trim();

    if (!struktur) {
        Swal.fire({
            icon: "warning",
            title: "Struktur Anatomi Wajib Diisi",
            text: "Silakan isi struktur anatomi yang ditandai."
        });

        form.querySelector(".bc-st-mark-struktur").focus();

        return;
    }

    if (!sisi) {
        Swal.fire({
            icon: "warning",
            title: "Sisi Tubuh Wajib Dipilih",
            text: "Silakan pilih sisi tubuh."
        });

        form.querySelector(".bc-st-mark-sisi").focus();

        return;
    }

    if (!lokasi) {
        Swal.fire({
            icon: "warning",
            title: "Lokasi Wajib Diisi",
            text: "Silakan isi keterangan lokasi penandaan."
        });

        form.querySelector(".bc-st-mark-lokasi").focus();

        return;
    }

    const data = {
        ...anatomiMarkAktif,
        struktur_anatomi: struktur,
        sisi_tubuh: sisi,
        lokasi_keterangan: lokasi,
        catatan: catatan
    };

    // Masukkan ke state sementara
    anatomiPenandaan.push(data);

    // Ubah marker sementara menjadi marker permanen
    const item = form.closest(".bc-st-anatomi-item");

    const stage = item.querySelector(".bc-st-anatomi-stage");

    const marker = stage.querySelector(
        ".bc-st-anatomi-marker-pending"
    );

    if (marker) {
        marker.classList.remove("bc-st-anatomi-marker-pending");
        marker.classList.add("bc-st-anatomi-marker-saved");
        marker.dataset.markId = String(data.id);
    }

    // Tutup form
    form.style.display = "none";

    anatomiMarkAktif = null;

    // Render grid
    renderGridPenandaanAnatomi(gambarId);

    console.log(
        "DATA PENANDAAN ANATOMI:",
        anatomiPenandaan
    );

});


// =====================================================
// RENDER GRID PENANDAAN ANATOMI
// =====================================================

function renderGridPenandaanAnatomi(gambarId) {

    const container = getAnatomiContainer();

    const item = container?.querySelector(
        `.bc-st-anatomi-item[data-gambar-id="${gambarId}"]`
    );

    if (!item) return;

    const tbody = item.querySelector(
        ".bc-st-mark-grid-body"
    );

    if (!tbody) return;

    const data = anatomiPenandaan.filter(
        x => Number(x.ok_anatomi_gambar_id) === Number(gambarId)
    );

    if (!data.length) {

        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="text-center text-muted">
                    Belum ada penandaan.
                </td>
            </tr>
        `;

        return;
    }

    tbody.innerHTML = data.map((row, index) => `
        <tr>
            <td>
                <strong>${index + 1}</strong>
            </td>

            <td>
                ${escapeHtml(row.struktur_anatomi)}
            </td>

            <td>
                ${escapeHtml(row.sisi_tubuh)}
            </td>

            <td>
                ${escapeHtml(row.lokasi_keterangan)}
            </td>

            <td>
                X: ${row.koordinat_x}%<br>
                Y: ${row.koordinat_y}%
            </td>

            <td>
                ${escapeHtml(row.catatan || "-")}
            </td>

            <td>
                <button
                    type="button"
                    class="bc-st-mark-hapus"
                    data-id="${row.id}"
                    title="Hapus Penandaan"
                    aria-label="Hapus Penandaan">

                    <img
                        src="/static/icons/hapus.png"
                        alt="Hapus"
                        class="icon-aksi-hapus"
                    >

                </button>
            </td>
        </tr>
    `).join("");

}


// =====================================================
// HAPUS PENANDAAN ANATOMI SEMENTARA
// =====================================================

document.addEventListener("click", function (e) {

    const tombolHapus = e.target.closest(".bc-st-mark-hapus");

    if (!tombolHapus) return;

    const id = Number(tombolHapus.dataset.id);

    const data = anatomiPenandaan.find(
        x => Number(x.id) === id
    );

    if (!data) return;

    anatomiPenandaan = anatomiPenandaan.filter(
        x => Number(x.id) !== id
    );

    const container = getAnatomiContainer();

    const item = container?.querySelector(
        `.bc-st-anatomi-item[data-gambar-id="${data.ok_anatomi_gambar_id}"]`
    );

    const stage = item?.querySelector(".bc-st-anatomi-stage");

    // Hapus marker yang sesuai
    if (stage) {

        const markers = stage.querySelectorAll(
            ".bc-st-anatomi-marker-saved"
        );

        const nomor = anatomiPenandaan.filter(
            x => Number(x.ok_anatomi_gambar_id) ===
                 Number(data.ok_anatomi_gambar_id)
        ).length;

        // Render ulang semua marker agar nomor tetap berurutan
        markers.forEach(marker => marker.remove());

        const dataGambar = anatomiPenandaan.filter(
            x => Number(x.ok_anatomi_gambar_id) ===
                 Number(data.ok_anatomi_gambar_id)
        );

        dataGambar.forEach((row, index) => {

            const marker = document.createElement("div");

            marker.className =
                "bc-st-anatomi-marker bc-st-anatomi-marker-saved";

            marker.style.left = `${row.koordinat_x}%`;
            marker.style.top = `${row.koordinat_y}%`;

            const span = document.createElement("span");

            span.textContent = index + 1;

            marker.appendChild(span);

            stage.appendChild(marker);

        });
    }

    renderGridPenandaanAnatomi(data.ok_anatomi_gambar_id);

    console.log(
        "PENANDAAN DIHAPUS:",
        anatomiPenandaan
    );

});

// =====================================================
// TOOLTIP INFORMASI PENANDAAN ANATOMI
// =====================================================

// Saat kursor masuk ke marker
document.addEventListener("mouseover", function (e) {

    const marker = e.target.closest(
        ".bc-st-anatomi-marker-saved"
    );

    if (!marker) return;

    const markId = Number(marker.dataset.markId);

    const data = anatomiPenandaan.find(
        item => Number(item.id) === markId
    );

    if (!data) return;

    const stage = marker.closest(".bc-st-anatomi-stage");

    if (!stage) return;

    // Hapus tooltip sebelumnya
    stage.querySelectorAll(".bc-st-mark-tooltip")
        .forEach(el => el.remove());

    // Buat tooltip
    const tooltip = document.createElement("div");

    tooltip.className = "bc-st-mark-tooltip";

    tooltip.innerHTML = `
        <div class="bc-st-mark-tooltip-header">
            <span>
                <i class="fas fa-map-marker-alt"></i>
                Detail Penandaan
            </span>

            <strong>Titik ${anatomiPenandaan
                .filter(item =>
                    Number(item.ok_anatomi_gambar_id) ===
                    Number(data.ok_anatomi_gambar_id)
                )
                .findIndex(item =>
                    Number(item.id) === markId
                ) + 1}</strong>
        </div>

        <div class="bc-st-mark-tooltip-body">

            <div class="bc-st-mark-tooltip-row">
                <label>Struktur Anatomi</label>
                <span>${escapeHtml(data.struktur_anatomi || "-")}</span>
            </div>

            <div class="bc-st-mark-tooltip-row">
                <label>Sisi Tubuh</label>
                <span>${escapeHtml(data.sisi_tubuh || "-")}</span>
            </div>

            <div class="bc-st-mark-tooltip-row">
                <label>Lokasi / Keterangan</label>
                <span>${escapeHtml(data.lokasi_keterangan || "-")}</span>
            </div>

            <div class="bc-st-mark-tooltip-row">
                <label>Koordinat</label>
                <span>
                    X: ${Number(data.koordinat_x).toFixed(2)}% /
                    Y: ${Number(data.koordinat_y).toFixed(2)}%
                </span>
            </div>

            <div class="bc-st-mark-tooltip-row">
                <label>Catatan Tambahan</label>
                <span>${escapeHtml(data.catatan || "-")}</span>
            </div>

        </div>
    `;

    stage.appendChild(tooltip);

    // Hitung posisi tooltip
    const markerRect = marker.getBoundingClientRect();
    const stageRect = stage.getBoundingClientRect();

    const markerX =
        markerRect.left - stageRect.left + markerRect.width / 2;

    const markerY =
        markerRect.top - stageRect.top + markerRect.height / 2;

    tooltip.style.display = "block";

    const tooltipWidth = tooltip.offsetWidth;
    const tooltipHeight = tooltip.offsetHeight;

    let left = markerX + 18;
    let top = markerY - 15;

    // Jika tidak cukup ruang di kanan, tampilkan di kiri
    if (left + tooltipWidth > stage.clientWidth) {
        left = markerX - tooltipWidth - 18;
    }

    // Batasi posisi horizontal
    left = Math.max(
        5,
        Math.min(left, stage.clientWidth - tooltipWidth - 5)
    );

    // Jika terlalu bawah, geser ke atas
    if (top + tooltipHeight > stage.clientHeight) {
        top = stage.clientHeight - tooltipHeight - 5;
    }

    top = Math.max(5, top);

    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;

});


// Saat kursor keluar dari marker
document.addEventListener("mouseout", function (e) {

    const marker = e.target.closest(
        ".bc-st-anatomi-marker-saved"
    );

    if (!marker) return;

    // Abaikan perpindahan ke elemen anak marker
    if (marker.contains(e.relatedTarget)) return;

    const stage = marker.closest(".bc-st-anatomi-stage");

    stage?.querySelectorAll(".bc-st-mark-tooltip")
        .forEach(el => el.remove());

});
async function loadMasterKesadaranBedahCentral() {

    const select = document.getElementById("bcSTKesadaran");

    if (!select) return;

    select.innerHTML = `
        <option value="">Memuat kesadaran...</option>
    `;

    try {

        const response = await fetch(
            "/api/master/kesadaran-fisik"
        );

        if (!response.ok) {
            throw new Error("Gagal mengambil master kesadaran.");
        }

        const data = await response.json();

        select.innerHTML = `
            <option value="">-- Pilih Kesadaran --</option>
        `;

        data.forEach(item => {

            const option = document.createElement("option");

            option.value = item.id;
            option.textContent = item.nama;

            select.appendChild(option);

        });

    } catch (error) {

        console.error("LOAD MASTER KESADARAN:", error);

        select.innerHTML = `
            <option value="">Gagal memuat kesadaran</option>
        `;

    }

}

async function loadMasterKondisiUmumBedahCentral() {

    const select = document.getElementById("bcSTKondisiUmum");

    if (!select) return;

    select.innerHTML = `
        <option value="">Memuat kondisi umum...</option>
    `;

    try {

        const response = await fetch(
            "/api/master/kondisi-umum"
        );

        if (!response.ok) {
            throw new Error("Gagal mengambil master kondisi umum.");
        }

        const data = await response.json();

        select.innerHTML = `
            <option value="">-- Pilih Kondisi --</option>
        `;

        data.forEach(item => {

            const option = document.createElement("option");

            option.value = item.id;
            option.textContent = item.nama;

            select.appendChild(option);

        });

    } catch (error) {

        console.error("LOAD MASTER KONDISI UMUM:", error);

        select.innerHTML = `
            <option value="">Gagal memuat kondisi umum</option>
        `;

    }
}




async function loadInformasiRencanaSerahTerima(orderId) {

    const ids = [
        "bcSTNomorRencana",
        "bcSTNamaPasien",
        "bcSTNoRM",
        "bcSTRuanganAsal",
        "bcSTDokterOperator"
    ];

    const setText = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.textContent = value || "-";
    };

    // Reset ID verifikasi
    state.okVerifikasiId = null;

    try {

        // =============================================
        // 1. AMBIL DATA DARI API KHUSUS SERAH TERIMA
        // =============================================

        const response = await fetch(
            `/api/soap/bedah-central/serah-terima/list/${currentKunjunganID}`
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.msg || "Gagal mengambil informasi rencana operasi."
            );
        }

        // =============================================
        // 2. CARI ORDER BERDASARKAN ID
        // =============================================

        const order = (result.data || []).find(item =>
            Number(item.ok_rencana_operasi_id) === Number(orderId)
        );

        if (!order) {
            throw new Error(
                "Rencana operasi terverifikasi tidak ditemukan."
            );
        }

        // =============================================
        // 3. SIMPAN ID VERIFIKASI KE STATE
        // TIDAK DITAMPILKAN DI HTML
        // =============================================

        state.okVerifikasiId = order.ok_verifikasi_id
            ? Number(order.ok_verifikasi_id)
            : null;

        // =============================================
        // 4. INFORMASI DEBUG
        // =============================================

        console.log("[SERAH TERIMA] HEADER ORDER:", order);

        console.log(
            "[SERAH TERIMA] OK VERIFIKASI ID:",
            state.okVerifikasiId
        );

        // =============================================
        // 5. TAMPILKAN INFORMASI HEADER
        // =============================================

        setText(
            "bcSTNomorRencana",
            order.ok_nomor_rencana
        );

        setText(
            "bcSTNamaPasien",
            order.nama_lengkap
        );

        setText(
            "bcSTNoRM",
            order.no_rm
        );

        setText(
            "bcSTRuanganAsal",
            order.ruangan_nama
        );

        setText(
            "bcSTDokterOperator",
            order.dokter_nama
        );

        // =============================================
        // 6. CEK TRANSAKSI SERAH TERIMA
        // =============================================

        const responseTransaksi = await fetch(
            `/api/soap/bedah-central/serah-terima/detail/${orderId}`
        );

        const resultTransaksi = await responseTransaksi.json();

        if (
            !responseTransaksi.ok ||
            !resultTransaksi.success
        ) {
            throw new Error(
                resultTransaksi.msg ||
                "Gagal memeriksa transaksi serah terima."
            );
        }

        // =============================================
        // 7. JIKA TRANSAKSI SUDAH ADA
        // =============================================

        if (resultTransaksi.data) {

            console.log(
                "[SERAH TERIMA] DATA TRANSAKSI:",
                resultTransaksi.data
            );

            // Isi seluruh form dari transaksi tersimpan
            isiFormSerahTerimaDariTransaksi(
                resultTransaksi.data
            );

        } else {

            // Belum ada transaksi
            // Form tetap menggunakan proses pengisian awal
            console.log(
                "[SERAH TERIMA] BELUM ADA TRANSAKSI"
            );

        }

    } catch (error) {

        console.error(
            "[SERAH TERIMA INFORMASI]:",
            error
        );

        state.okVerifikasiId = null;

        ids.forEach(id => setText(id, "-"));

    }
}



function isiFormSerahTerimaDariTransaksi(data) {

    if (!data) {
        console.warn("[SERAH TERIMA] Data transaksi kosong.");
        return;
    }

    console.log(
        "[SERAH TERIMA] MENGISI FORM DARI TRANSAKSI:",
        data
    );

    // =============================================
    // HELPER
    // =============================================

    const setValue = (id, value) => {
        const el = document.getElementById(id);
        if (el) {
            el.value = value ?? "";
        }
    };

    const setChecked = (id, value) => {
        const el = document.getElementById(id);
        if (el) {
            el.checked = Boolean(value);
        }
    };

    // =============================================
    // 1. ID TRANSAKSI DAN ID VERIFIKASI
    // =============================================

    state.okSerahTerimaId = data.ok_serah_terima_id
        ? Number(data.ok_serah_terima_id)
        : null;

    state.okVerifikasiId = data.ok_verifikasi_id
        ? Number(data.ok_verifikasi_id)
        : null;

    console.log(
        "[SERAH TERIMA] ID TRANSAKSI:",
        state.okSerahTerimaId
    );

    console.log(
        "[SERAH TERIMA] ID VERIFIKASI:",
        state.okVerifikasiId
    );

    // =============================================
    // 2. KONDISI KLINIS
    // =============================================

    const klinis = data.kondisi_klinis || {};

    setValue("bcSTTDSistolik", klinis.td_sistolik);
    setValue("bcSTTDDiastolik", klinis.td_diastolik);
    setValue("bcSTNadi", klinis.nadi);
    setValue("bcSTRespirasi", klinis.respirasi);
    setValue("bcSTSuhu", klinis.suhu);
    setValue("bcSTSpO2", klinis.spo2);
    setValue("bcSTSkalaNyeri", klinis.skala_nyeri);

    setValue("bcSTKesadaran", klinis.kesadaran_id);
    setValue("bcSTKondisiUmum", klinis.kondisi_umum_id);

    // =============================================
    // 3. CHECKLIST PERSIAPAN
    // =============================================

    const kodePersiapan = [
        "identitas",
        "consent_operasi",
        "consent_anestesi",
        "puasa",
        "akses_iv",
        "persiapan_kulit",
        "alergi",
        "perhiasan",
        "penunjang"
    ];

    // Reset semua checklist
    kodePersiapan.forEach(kode => {
        setChecked(`bcSTPersiapan_${kode}`, false);
    });

    // Isi berdasarkan transaksi
    (data.persiapan || []).forEach(item => {

        setChecked(
            `bcSTPersiapan_${item.kode_persiapan}`,
            item.status
        );

    });

    // =============================================
    // 4. ALAT DAN KONDISI TAMBAHAN
    // =============================================

    document.querySelectorAll(
        ".bc-st-alat-checkbox"
    ).forEach(el => {
        el.checked = false;
    });

    (data.alat || []).forEach(item => {

        if (item.jenis_alat === "lainnya") {
            return;
        }

        setChecked(
            `bcSTAlat_${item.jenis_alat}`,
            item.status
        );

    });

    setValue("bcSTAlatLainnya", data.alat_lainnya);

    // =============================================
    // 5. CATATAN
    // =============================================

    const catatan = data.catatan || {};

    setValue("bcSTKeluhan", catatan.keluhan);
    setValue("bcSTObatTerakhir", catatan.obat_terakhir);
    setValue("bcSTCatatan", catatan.catatan_tambahan);

    // =============================================
    // 6. PETUGAS PENGIRIM
    // =============================================

    setValue(
        "bcSTPerawatPengirimId",
        data.pegawai_pengirim_id
    );

    setValue(
        "bcSTPerawatPengirim",
        data.pegawai_pengirim_nama
    );

    
    // =============================================
    // 7. WAKTU SERAH TERIMA
    // =============================================
    
    if (data.tanggal_serah_terima) {
    
        const waktu = String(data.tanggal_serah_terima)
            .replace(" ", "T")
            .substring(0, 16);
    
        const inputWaktu = document.getElementById("bcSTWaktu");
    
        if (inputWaktu) {
            inputWaktu.value = waktu;
        }
    
        console.log(
            "[SERAH TERIMA] TANGGAL DARI DATABASE:",
            data.tanggal_serah_terima
        );
    
        console.log(
            "[SERAH TERIMA] TANGGAL DI INPUT:",
            inputWaktu?.value
        );
    }


    // =============================================
    // 8. KEMBALIKAN PENANDAAN ANATOMI
    // =============================================

    // Reset state penandaan sebelumnya
    anatomiPenandaan = [];
    anatomiMarkAktif = null;

    const container = getAnatomiContainer();

    // Hapus marker lama
    container?.querySelectorAll(
        ".bc-st-anatomi-marker-saved, .bc-st-anatomi-marker-pending"
    ).forEach(marker => marker.remove());

    const daftarAnatomi = Array.isArray(data.anatomi)
        ? data.anatomi
        : [];

    daftarAnatomi.forEach((item, index) => {

        const gambarId = Number(item.ok_anatomi_gambar_id);

        if (!gambarId) return;

        const stage = container?.querySelector(
            `.bc-st-anatomi-stage[data-gambar-id="${gambarId}"]`
        );

        if (!stage) {
            console.warn(
                "[SERAH TERIMA] Stage anatomi tidak ditemukan:",
                gambarId
            );
            return;
        }

        // ID sementara untuk kebutuhan marker dan tombol hapus
        anatomiNomorUrut++;

        const markId = anatomiNomorUrut;

        const row = {
            id: markId,
            ok_anatomi_gambar_id: gambarId,
            gambar_url: item.gambar_url,
            gambar_nama: item.gambar_nama,
            koordinat_x: Number(item.koordinat_x),
            koordinat_y: Number(item.koordinat_y),
            struktur_anatomi: item.struktur_anatomi,
            sisi_tubuh: item.sisi_tubuh,
            lokasi_keterangan: item.lokasi_keterangan,
            catatan: item.catatan
        };

        anatomiPenandaan.push(row);

        // Buat marker pada gambar
        const marker = document.createElement("div");

        marker.className =
            "bc-st-anatomi-marker bc-st-anatomi-marker-saved";

        marker.dataset.markId = String(markId);

        marker.style.left = `${row.koordinat_x}%`;
        marker.style.top = `${row.koordinat_y}%`;

        const nomor = document.createElement("span");

        nomor.textContent = String(
            anatomiPenandaan.filter(
                x => Number(x.ok_anatomi_gambar_id) === gambarId
            ).length
        );

        marker.appendChild(nomor);
        stage.appendChild(marker);

    });

    // Render ulang tabel penandaan setiap gambar
    const daftarGambar = [
        ...new Set(
            anatomiPenandaan.map(
                item => Number(item.ok_anatomi_gambar_id)
            )
        )
    ];

    daftarGambar.forEach(gambarId => {
        renderGridPenandaanAnatomi(gambarId);
    });

    console.log(
        "[SERAH TERIMA] PENANDAAN ANATOMI:",
        anatomiPenandaan
    );

    // =============================================
    // 9. KEMBALIKAN CHECKLIST PENUNJANG
    // =============================================

    // Reset seluruh checkbox penunjang
    document.querySelectorAll(
        ".bc-st-penunjang-checkbox"
    ).forEach(el => {
        el.checked = false;
    });

    const daftarPenunjang = Array.isArray(data.penunjang)
        ? data.penunjang
        : [];

    daftarPenunjang.forEach(item => {

        // Laboratorium
        if (item.lab_order_id) {

            const checkbox = document.querySelector(
                `.bc-st-penunjang-checkbox[data-jenis="LAB"][data-order-id="${Number(item.lab_order_id)}"]`
            );

            if (checkbox) {
                checkbox.checked = true;
            }
        }

        // Radiologi
        if (item.radiologi_order_id) {

            const checkbox = document.querySelector(
                `.bc-st-penunjang-checkbox[data-jenis="RAD"][data-order-id="${Number(item.radiologi_order_id)}"]`
            );

            if (checkbox) {
                checkbox.checked = true;
            }
        }

    });

    console.log(
        "[SERAH TERIMA] PENUNJANG:",
        daftarPenunjang
    );

    // =============================================
    // 10. SELESAI
    // =============================================

    console.log(
        "[SERAH TERIMA] FORM BERHASIL DIKEMBALIKAN:",
        data
    );

    console.log(
        "[SERAH TERIMA] MODE SIMPAN:",
        state.okSerahTerimaId ? "UPDATE" : "INSERT"
    );
}



// =====================================================
// GET OK VERIFIKASI ID SERAH TERIMA
// UNTUK KEBUTUHAN INSERT BERIKUTNYA
// =====================================================

window.getVerifikasiIdSerahTerimaBedahCentral = function () {
    return state.okVerifikasiId;
};

function setWaktuSerahTerimaDefault() {

    const input = document.getElementById("bcSTWaktu");

    if (!input) return;

    const now = new Date();

    const offset = now.getTimezoneOffset() * 60000;

    input.value = new Date(now.getTime() - offset)
        .toISOString()
        .slice(0, 16);
}

/* ============================================================
   PETUGAS SERAH TERIMA
   DEFAULT DARI USER LOGIN + AUTOCOMPLETE
============================================================ */

async function loadPetugasLoginBedahCentral() {

    const input = document.getElementById("bcSTPerawatPengirim");
    const hidden = document.getElementById("bcSTPerawatPengirimId");
    const suggestion = document.getElementById(
        "bcSTPerawatPengirimSuggestions"
    );

    if (!input || !hidden) return;

    try {

        input.value = "Memuat petugas...";
        input.disabled = true;

        const response = await fetch(
            "/api/soap/bedah-central/petugas-login"
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.msg || "Gagal mengambil petugas login."
            );
        }

        const pegawai = result.data;

        input.value = pegawai.nama_lengkap || "";
        hidden.value = pegawai.pegawai_id || "";

        input.disabled = false;
        input.placeholder = "Cari nama pegawai...";

        initAutocompletePetugasBedahCentral();

    } catch (error) {

        console.error("[PETUGAS SERAH TERIMA]", error);

        input.value = "";
        input.placeholder = "Petugas gagal dimuat";
        input.disabled = false;

        if (suggestion) {
            suggestion.innerHTML = "";
        }
    }
}


/* ============================================================
   AUTOCOMPLETE PEGAWAI
============================================================ */

function initAutocompletePetugasBedahCentral() {

    const input = document.getElementById("bcSTPerawatPengirim");
    const hidden = document.getElementById("bcSTPerawatPengirimId");
    const suggestion = document.getElementById(
        "bcSTPerawatPengirimSuggestions"
    );

    if (!input || !hidden || !suggestion) return;

    if (input.dataset.autocompleteInit === "1") return;

    input.dataset.autocompleteInit = "1";

    let timer = null;

    input.addEventListener("input", function () {

        const keyword = this.value.trim();

        // Jika nama diubah, pilihan pegawai sebelumnya tidak berlaku
        hidden.value = "";

        clearTimeout(timer);

        if (keyword.length < 2) {
            suggestion.innerHTML = "";
            suggestion.style.display = "none";
            return;
        }

        timer = setTimeout(async () => {

            try {

                const response = await fetch(
                    `/api/soap/bedah-central/cari-petugas?q=${encodeURIComponent(keyword)}`
                );

                const result = await response.json();

                if (!response.ok || !result.success) {
                    throw new Error(result.msg || "Pencarian gagal.");
                }

                const data = result.data || [];

                if (!data.length) {
                    suggestion.innerHTML = `
                        <div class="bc-st-petugas-empty">
                            Pegawai tidak ditemukan.
                        </div>
                    `;
                    suggestion.style.display = "block";
                    return;
                }

                suggestion.innerHTML = data.map(item => `
                    <div
                        class="bc-st-petugas-option"
                        data-id="${item.pegawai_id}"
                        data-nama="${escapeHtml(item.nama_lengkap || "")}"
                    >
                        <strong>${escapeHtml(item.nama_lengkap || "-")}</strong>
                        <small>${escapeHtml(item.nip || "-")}</small>
                    </div>
                `).join("");

                suggestion.style.display = "block";

            } catch (error) {

                console.error("[CARI PETUGAS]", error);

                suggestion.innerHTML = `
                    <div class="bc-st-petugas-empty">
                        Gagal mencari pegawai.
                    </div>
                `;

                suggestion.style.display = "block";
            }

        }, 300);
    });

    // Pilih pegawai
    suggestion.addEventListener("click", function (event) {

        const option = event.target.closest(
            ".bc-st-petugas-option"
        );

        if (!option) return;

        input.value = option.dataset.nama;
        hidden.value = option.dataset.id;

        suggestion.innerHTML = "";
        suggestion.style.display = "none";
    });

    // Tutup dropdown ketika klik di luar
    document.addEventListener("click", function (event) {

        if (
            !input.contains(event.target) &&
            !suggestion.contains(event.target)
        ) {
            suggestion.style.display = "none";
        }
    });
}

function collectSerahTerimaPayload(orderId) {

    const getValue = (id) => {
        const el = document.getElementById(id);
        return el ? el.value.trim() : "";
    };

    const getNumber = (id) => {
        const value = getValue(id);
        return value === "" ? null : Number(value);
    };

    // =========================================
    // KONDISI KLINIS
    // =========================================

    const kondisiKlinis = {
        td_sistolik: getNumber("bcSTTDSistolik"),
        td_diastolik: getNumber("bcSTTDDiastolik"),
        nadi: getNumber("bcSTNadi"),
        respirasi: getNumber("bcSTRespirasi"),
        suhu: getNumber("bcSTSuhu"),
        spo2: getNumber("bcSTSpO2"),
        skala_nyeri: getNumber("bcSTSkalaNyeri"),
        kesadaran_id: getValue("bcSTKesadaran") || null,
        kondisi_umum_id: getValue("bcSTKondisiUmum") || null
    };

    // =========================================
    // VALIDASI WAJIB KONDISI KLINIS
    // =========================================
    
    const wajibDiisi = [
        {
            id: "bcSTTDSistolik",
            label: "Tekanan darah sistolik"
        },
        {
            id: "bcSTTDDiastolik",
            label: "Tekanan darah diastolik"
        },
        {
            id: "bcSTNadi",
            label: "Nadi"
        },
        {
            id: "bcSTRespirasi",
            label: "Respirasi"
        },
        {
            id: "bcSTSuhu",
            label: "Suhu"
        },
        {
            id: "bcSTSpO2",
            label: "SpO2"
        },
        {
            id: "bcSTSkalaNyeri",
            label: "Skala nyeri"
        },
        {
            id: "bcSTKesadaran",
            label: "Kesadaran"
        },
        {
            id: "bcSTKondisiUmum",
            label: "Kondisi umum"
        }
    ];
    
    const belumDiisi = wajibDiisi.filter(item => {
        const el = document.getElementById(item.id);
        return !el || !el.value.trim();
    });
    
    if (belumDiisi.length > 0) {
        throw new Error(
            "Mohon lengkapi kondisi klinis pasien:\n- " +
            belumDiisi.map(item => item.label).join("\n- ")
        );
    }

    // =========================================
    // CHECKLIST PERSIAPAN
    // =========================================

    const kodePersiapan = [
        "identitas",
        "consent_operasi",
        "consent_anestesi",
        "puasa",
        "akses_iv",
        "persiapan_kulit",
        "alergi",
        "perhiasan",
        "penunjang"
    ];

    const persiapan = kodePersiapan.map(kode => ({
        kode_persiapan: kode,
        status: Boolean(
            document.getElementById(
                `bcSTPersiapan_${kode}`
            )?.checked
        )
    }));

    // =========================================
    // PENANDAAN ANATOMI
    // =========================================

    const anatomi = anatomiPenandaan.map(item => {

        const stage = document.querySelector(
            `.bc-st-anatomi-stage[data-gambar-id="${Number(item.ok_anatomi_gambar_id)}"]`
        );

        const image = stage?.querySelector(
            ".bc-st-anatomi-image"
        );

        const container = stage?.closest(
            ".bc-st-anatomi-item"
        );

        return {
            ok_anatomi_gambar_id: Number(
                item.ok_anatomi_gambar_id
            ),

            gambar_url: image?.getAttribute("src") || null,

            gambar_nama:
                container?.querySelector(
                    ".bc-st-anatomi-title strong"
                )?.textContent.trim() || null,

            koordinat_x: Number(item.koordinat_x),
            koordinat_y: Number(item.koordinat_y),

            struktur_anatomi: item.struktur_anatomi,
            sisi_tubuh: item.sisi_tubuh,
            lokasi_keterangan: item.lokasi_keterangan,
            catatan: item.catatan || null
        };
    });

    // =========================================
    // PENUNJANG LABORATORIUM DAN RADIOLOGI
    // =========================================

    const penunjang = [];

    document.querySelectorAll(
        ".bc-st-penunjang-checkbox:checked"
    ).forEach(el => {

        const jenis = el.dataset.jenis;
        const orderIdPenunjang = Number(
            el.dataset.orderId
        );

        if (!orderIdPenunjang) return;

        penunjang.push({
            lab_order_id:
                jenis === "LAB" ? orderIdPenunjang : null,

            radiologi_order_id:
                jenis === "RAD" ? orderIdPenunjang : null
        });
    });

    // =========================================
    // ALAT
    // =========================================

    const alat = [];

    document.querySelectorAll(
        ".bc-st-alat-checkbox"
    ).forEach(el => {

        alat.push({
            jenis_alat: el.id.replace("bcSTAlat_", ""),
            keterangan: null,
            status: Boolean(el.checked)
        });
    });

    // Alat lainnya berupa satu textbox
    const alatLainnya = getValue("bcSTAlatLainnya");

    if (alatLainnya) {
        alat.push({
            jenis_alat: "lainnya",
            keterangan: alatLainnya,
            status: true
        });
    }

    // =========================================
    // PETUGAS DAN WAKTU
    // =========================================

    const pegawaiId = getValue(
        "bcSTPerawatPengirimId"
    );

    const waktu = getValue("bcSTWaktu");

    // =========================================
    // VALIDASI
    // =========================================

    if (!orderId) {
        throw new Error("Rencana operasi tidak ditemukan.");
    }

    if (!state.okVerifikasiId) {
        throw new Error("Data verifikasi operasi tidak ditemukan.");
    }

    if (!pegawaiId) {
        throw new Error("Silakan pilih perawat pengirim.");
    }

    if (!waktu) {
        throw new Error("Tanggal serah terima wajib diisi.");
    }

    if (
        kondisiKlinis.skala_nyeri !== null &&
        (
            kondisiKlinis.skala_nyeri < 0 ||
            kondisiKlinis.skala_nyeri > 10
        )
    ) {
        throw new Error("Skala nyeri harus antara 0 sampai 10.");
    }

    if (
        kondisiKlinis.spo2 !== null &&
        (
            kondisiKlinis.spo2 < 0 ||
            kondisiKlinis.spo2 > 100
        )
    ) {
        throw new Error("SpO2 harus antara 0 sampai 100.");
    }

    // =========================================
    // PAYLOAD FINAL
    // =========================================

    return {
        ok_rencana_operasi_id: Number(orderId),

        ok_verifikasi_id: Number(
            state.okVerifikasiId
        ),

        pegawai_pengirim_id: Number(pegawaiId),

        tanggal_serah_terima: waktu,

        kondisi_klinis: kondisiKlinis,

        persiapan: persiapan,

        anatomi: anatomi,

        penunjang: penunjang,

        alat: alat,

        alat_lainnya: alatLainnya || null,

        catatan: {
            keluhan: getValue("bcSTKeluhan"),
            obat_terakhir: getValue("bcSTObatTerakhir"),
            catatan_tambahan: getValue("bcSTCatatan")
        }
    };
}


window.simpanSerahTerimaBedahCentral = async function(orderId) {

    const button = document.getElementById("btnSimpanSerahTerima");

    if (!button || button.disabled) return;

    let payload;
    const teksAwal = button.innerHTML;

    // =========================================
    // POPUP ALERT SERAH TERIMA
    // =========================================
    const tampilkanAlertSerahTerima = function(options) {

        return new Promise(resolve => {

            document.getElementById("bcSTAlertOverlay")?.remove();

            const overlay = document.createElement("div");
            overlay.id = "bcSTAlertOverlay";

            Object.assign(overlay.style, {
                position: "fixed",
                inset: "0",
                zIndex: "20000",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: "rgba(0, 0, 0, 0.45)",
                padding: "15px"
            });

            const popup = document.createElement("div");

            Object.assign(popup.style, {
                width: "100%",
                maxWidth: "420px",
                background: "#fff",
                borderRadius: "5px",
                padding: "30px 25px 22px",
                boxSizing: "border-box",
                textAlign: "center",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                boxShadow: "0 4px 20px rgba(0,0,0,.2)",
                fontFamily: "Arial, sans-serif"
            });

            // ICON
            const icon = document.createElement("div");

            const iconConfig = {
                warning: { symbol: "!", color: "#f8bb86" },
                error: { symbol: "×", color: "#f27474" },
                question: { symbol: "?", color: "#87adbd" },
                success: { symbol: "✓", color: "#a5dc86" }
            };

            const selectedIcon =
                iconConfig[options.icon] || iconConfig.warning;

            Object.assign(icon.style, {
                width: "72px",
                height: "72px",
                border: `3px solid ${selectedIcon.color}`,
                borderRadius: "50%",
                color: selectedIcon.color,
                fontSize: "52px",
                fontWeight: "300",
                lineHeight: "66px",
                textAlign: "center",
                marginBottom: "18px",
                flexShrink: "0"
            });

            icon.textContent = selectedIcon.symbol;

            // TITLE
            const title = document.createElement("h2");

            Object.assign(title.style, {
                fontSize: "25px",
                fontWeight: "600",
                color: "#545454",
                margin: "0 0 15px",
                lineHeight: "1.3"
            });

            title.textContent = options.title || "";

            // MESSAGE
            const message = document.createElement("div");

            Object.assign(message.style, {
                fontSize: "14px",
                color: "#545454",
                lineHeight: "1.6",
                whiteSpace: "pre-line",
                width: "100%",
                marginBottom: "22px",
                overflowWrap: "anywhere"
            });

            message.textContent = options.text || "";

            // BUTTONS
            const actions = document.createElement("div");

            Object.assign(actions.style, {
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                gap: "10px",
                width: "100%"
            });

            const selesai = (confirmed) => {
                overlay.remove();
                resolve({ isConfirmed: confirmed });
            };

            if (options.showCancelButton) {

                const cancel = document.createElement("button");

                cancel.type = "button";
                cancel.textContent =
                    options.cancelButtonText || "Batal";

                Object.assign(cancel.style, {
                    border: "none",
                    borderRadius: "4px",
                    padding: "11px 20px",
                    background: "#64748b",
                    color: "#fff",
                    fontWeight: "600",
                    cursor: "pointer"
                });

                cancel.addEventListener("click", () => selesai(false));

                actions.appendChild(cancel);
            }

            const confirm = document.createElement("button");

            confirm.type = "button";
            confirm.textContent =
                options.confirmButtonText || "Mengerti";

            Object.assign(confirm.style, {
                border: "none",
                borderRadius: "4px",
                padding: "11px 22px",
                background: options.confirmButtonColor || "#084772",
                color: "#fff",
                fontWeight: "600",
                cursor: "pointer"
            });

            confirm.addEventListener("click", () => selesai(true));

            actions.appendChild(confirm);

            popup.append(icon, title, message, actions);
            overlay.appendChild(popup);
            document.body.appendChild(overlay);
        });
    };

    // =========================================
    // 1. TENTUKAN MODE INSERT / UPDATE
    // =========================================

    const serahTerimaId = state.okSerahTerimaId
        ? Number(state.okSerahTerimaId)
        : null;

    const isUpdate = Boolean(serahTerimaId);

    const method = isUpdate ? "PUT" : "POST";

    const endpoint = isUpdate
        ? `/api/soap/bedah-central/serah-terima/update/${serahTerimaId}`
        : "/api/soap/bedah-central/serah-terima/simpan";

    console.log("[SERAH TERIMA] MODE:", isUpdate ? "UPDATE" : "INSERT");
    console.log("[SERAH TERIMA] ID:", serahTerimaId);
    console.log("[SERAH TERIMA] METHOD:", method);
    console.log("[SERAH TERIMA] ENDPOINT:", endpoint);

    // =========================================
    // 2. VALIDASI PAYLOAD
    // =========================================

    try {

        payload = collectSerahTerimaPayload(orderId);

        if (!payload) {
            throw new Error("Payload serah terima tidak ditemukan.");
        }

        if (!payload.ok_rencana_operasi_id) {
            throw new Error("ID rencana operasi tidak ditemukan.");
        }

        if (!payload.ok_verifikasi_id) {
            throw new Error("Verifikasi rencana operasi belum tersedia.");
        }

        if (!payload.pegawai_pengirim_id) {
            throw new Error("Petugas pengirim belum dipilih.");
        }

    } catch (error) {

        await tampilkanAlertSerahTerima({
            icon: "warning",
            title: "Validasi Data",
            text: error.message || "Mohon lengkapi data serah terima pasien.",
            confirmButtonText: "Mengerti",
            confirmButtonColor: "#084772"
        });

        return;
    }

    // =========================================
    // 3. KONFIRMASI
    // =========================================

    const konfirmasi = await tampilkanAlertSerahTerima({
        icon: "question",
        title: isUpdate
            ? "Update Serah Terima Pasien?"
            : "Simpan Serah Terima Pasien?",
        text: isUpdate
            ? "Data serah terima yang sudah ada akan diperbarui dengan data terbaru."
            : "Pastikan seluruh kondisi pasien dan checklist sudah benar.",
        showCancelButton: true,
        confirmButtonText: isUpdate ? "Ya, Update" : "Ya, Simpan",
        cancelButtonText: "Batal",
        confirmButtonColor: "#084772"
    });

    if (!konfirmasi.isConfirmed) return;

    // =========================================
    // 4. PROSES INSERT / UPDATE
    // =========================================

    try {

        button.disabled = true;

        button.innerHTML = `
            <i class="fas fa-spinner fa-spin"></i>
            ${isUpdate ? "Memperbarui..." : "Menyimpan..."}
        `;

        console.log("[SERAH TERIMA] PAYLOAD:", payload);

        const response = await fetch(endpoint, {
            method: method,
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(payload)
        });

        let result;

        try {
            result = await response.json();
        } catch (jsonError) {
            throw new Error(
                `Server mengembalikan respons tidak valid (HTTP ${response.status}).`
            );
        }

        console.log("[SERAH TERIMA] RESPONSE:", result);

        if (!response.ok || !result.success) {
            throw new Error(
                result.msg ||
                result.message ||
                `Gagal ${isUpdate ? "memperbarui" : "menyimpan"} serah terima.`
            );
        }

        // =====================================
        // 5. SIMPAN ID TRANSAKSI KE STATE
        // =====================================

        const idHasil =
            result.data?.ok_serah_terima_id ||
            result.ok_serah_terima_id ||
            serahTerimaId;

        if (idHasil) {
            state.okSerahTerimaId = Number(idHasil);
        }

        console.log(
            "[SERAH TERIMA] ID TRANSAKSI TERSIMPAN:",
            state.okSerahTerimaId
        );

        // =====================================
        // 6. BERHASIL
        // =====================================

        Swal.close();

        await Swal.fire({
            icon: "success",
            title: "Berhasil",
            text: result.msg ||
                result.message ||
                (
                    isUpdate
                        ? "Data serah terima berhasil diperbarui."
                        : "Data serah terima berhasil disimpan."
                ),
            confirmButtonText: "OK",
            confirmButtonColor: "#084772",
            heightAuto: false
        });

        // Kembalikan tombol
        button.disabled = false;
        button.innerHTML = teksAwal;

        // Refresh riwayat
        if (typeof loadRiwayatBedahCentral === "function") {
            await loadRiwayatBedahCentral();
        }

    } catch (error) {

        console.error("[SERAH TERIMA SIMPAN/UPDATE]:", error);

        button.disabled = false;
        button.innerHTML = teksAwal;

        await tampilkanAlertSerahTerima({
            icon: "error",
            title: "Gagal " + (isUpdate ? "Update" : "Menyimpan"),
            text: error.message ||
                "Terjadi kesalahan saat memproses serah terima.",
            confirmButtonText: "Tutup",
            confirmButtonColor: "#084772"
        });
    }
};


})();
