
/* =====================================================
   STATE RADIOLOGI
===================================================== */

let selectedRadiologi = new Map();
let masterRadiologi = [];
// ==========================================
// STATE LAMPIRAN GAMBAR RADIOLOGI
// ==========================================
// Menyimpan file gambar berdasarkan hasil detail ID
let radiologiGambarPending = new Map();
// Menyimpan URL preview gambar
let radiologiGambarPreviewURL = new Map();
// Menyimpan gambar lama dari database
let radiologiGambarTersimpan = new Map();

// Menyimpan ID gambar lama yang ditandai untuk dihapus
let radiologiGambarDihapus = new Map();
// DATA UNTUK CETAK HASIL RADIOLOGI
let dataHeaderRadiologiCetak = null;
let dataDetailRadiologiCetak = [];

/* =====================================================
   DOCUMENT READY
===================================================== */

document.addEventListener("DOMContentLoaded", () => {

    const today = new Date().toLocaleDateString("en-CA", {
        timeZone: "Asia/Jakarta"
    });

    const filterStart = document.getElementById("filterStart");
    const filterEnd = document.getElementById("filterEnd");
    const filterSearch = document.getElementById("filterSearch");
    const filterStatus = document.getElementById("filterStatus");

    if (filterStart) filterStart.value = today;
    if (filterEnd) filterEnd.value = today;

    filterStart?.addEventListener("change", loadData);
    filterEnd?.addEventListener("change", loadData);
    filterSearch?.addEventListener("keyup", debounce(loadData, 500));
    filterStatus?.addEventListener("change", loadData);

    loadData();
});


/* =====================================================
   DEBOUNCE
===================================================== */

function debounce(fn, delay) {

    let t;

    return () => {
        clearTimeout(t);
        t = setTimeout(fn, delay);
    };
}


/* =====================================================
   LOAD DATA ORDER RADIOLOGI
===================================================== */

function loadData() {

    const start = document.getElementById("filterStart")?.value || "";
    const end = document.getElementById("filterEnd")?.value || "";
    const search = document.getElementById("filterSearch")?.value || "";
    const status = document.getElementById("filterStatus")?.value || "";

    const url =
        `/api/radiologi/order/list?` +
        `start_date=${encodeURIComponent(start)}` +
        `&end_date=${encodeURIComponent(end)}` +
        `&search=${encodeURIComponent(search)}` +
        `&status=${encodeURIComponent(status)}`;

    const tbody = document.getElementById("tbodyRadiologi");

    if (!tbody) return;

    tbody.innerHTML = `
        <tr>
            <td colspan="10" style="text-align:center">
                Memuat data...
            </td>
        </tr>
    `;

    fetch(url)
        .then(response => {
            if (!response.ok) {
                throw new Error("Gagal mengambil data order Radiologi");
            }

            return response.json();
        })
        .then(res => {

            tbody.innerHTML = "";

            if (!res.success || !res.data || res.data.length === 0) {
                tbody.innerHTML = `
                    <tr>
                        <td colspan="10" style="text-align:center">
                            Tidak ada data
                        </td>
                    </tr>
                `;
                return;
            }

            let no = 1;

            res.data.forEach(d => {

                const statusClass =
                    d.status === "ANTRIAN" ? "status-antrian" :
                    d.status === "PROSES"  ? "status-proses" :
                    d.status === "VERIFIED" ? "status-selesai" :
                    "status-batal";

                // =========================
                // AKSI
                // =========================

                let aksiHtml = "";

                // ICON VIEW HASIL
                if (d.status === "VERIFIED") {

                    aksiHtml += `
                        <img src="${ICON_DETAIL}"
                             class="action-icon"
                             title="Lihat Hasil Radiologi"
                             onclick="openDetail(${d.radiologi_order_id})">
                    `;
                }

                // ICON EDIT / VERIFIKASI
                if (
                    d.status !== "VERIFIED" &&
                    d.status !== "BATAL" &&
                    typeof CAN_EDIT !== "undefined" &&
                    CAN_EDIT
                ) {

                    aksiHtml += `
                        <img src="${ICON_EDIT}"
                             class="action-icon"
                             title="Verifikasi Radiologi"
                             onclick='openVerifikasiRadiologi(${JSON.stringify(d)})'>
                    `;
                }

                // ICON DELETE
                if (
                    typeof CAN_DELETE !== "undefined" &&
                    CAN_DELETE
                ) {

                    aksiHtml += `
                        <img src="${ICON_DELETE}"
                             class="action-icon danger"
                             title="Hapus"
                             onclick="deleteOrderRadiologi(${d.radiologi_order_id})">
                    `;
                }

                // =========================
                // RENDER ROW
                // =========================

                tbody.insertAdjacentHTML("beforeend", `
                    <tr>
                        <td>${no++}</td>
                        <td>${d.tanggal || "-"}</td>
                        <td>${d.ruangan || "-"}</td>
                        <td>${d.no_kunjungan || "-"}</td>
                        <td>${d.nomor_order_radiologi || "-"}</td>
                        <td>${d.no_rm || "-"}</td>
                        <td>${d.nama_pasien || "-"}</td>
                        <td>${d.dokter || "-"}</td>
                        <td>
                            <span class="${statusClass}">
                                ${d.status || "-"}
                            </span>
                        </td>
                        <td class="aksi-cell">
                            ${aksiHtml}
                        </td>
                    </tr>
                `);

            });

        })
        .catch(err => {

            console.error(err);

            tbody.innerHTML = `
                <tr>
                    <td colspan="10"
                        style="text-align:center;color:red">
                        Gagal memuat data Radiologi
                    </td>
                </tr>
            `;

        });
}


// ==========================================
// BUKA DETAIL HASIL RADIOLOGI
// ==========================================

async function openDetail(radiologiOrderId) {

    const popup = document.getElementById("popupHasilRadiologi");
    const container = document.getElementById("containerHasilPerTindakan");

    if (!popup || !container) return;

    // ==================================
    // RESET POPUP DAN DATA CETAK
    // ==================================

    popup.dataset.radiologiHasilId = "";
    popup.dataset.radiologiOrderId = radiologiOrderId;

    dataHeaderRadiologiCetak = null;
    dataDetailRadiologiCetak = [];

    container.innerHTML = `
        <div style="text-align:center;padding:25px;color:#64748b">
            <i class="fas fa-spinner fa-spin"></i>
            Memuat hasil pemeriksaan...
        </div>
    `;

    popup.style.display = "flex";

    try {

        // ==================================
        // 1. AMBIL HEADER HASIL RADIOLOGI
        // ==================================

        const responseHeader = await fetch(
            `/api/radiologi/verifikasi/hasil/header/${radiologiOrderId}`
        );

        const textHeader = await responseHeader.text();

        console.log("RESPONSE HEADER RADIOLOGI:", textHeader);

        let resHeader;

        try {
            resHeader = JSON.parse(textHeader);
        } catch {
            throw new Error(
                "Response header bukan JSON. Periksa URL API atau error Flask."
            );
        }

        if (!responseHeader.ok || !resHeader.success) {
            throw new Error(
                resHeader.message || "Gagal mengambil header hasil Radiologi"
            );
        }

        const h = resHeader.data;

        if (!h || !h.radiologi_hasil_id) {
            throw new Error("Data header hasil Radiologi tidak ditemukan");
        }

        // ==================================
        // SIMPAN HEADER UNTUK CETAK
        // ==================================

        dataHeaderRadiologiCetak = h;

        // Simpan ID header hasil
        popup.dataset.radiologiHasilId = h.radiologi_hasil_id;

        // ==================================
        // 2. IDENTITAS PASIEN
        // ==================================

        document.getElementById("hasil_rad_no_rm").value =
            h.no_rm || "";

        document.getElementById("hasil_rad_nama").value =
            h.nama_pasien || "";

        document.getElementById("hasil_rad_jenis_kelamin").value =
            h.jenis_kelamin || "";

        document.getElementById("hasil_rad_tgl_lahir").value =
            h.tanggal_lahir || "";

        document.getElementById("hasil_rad_umur").value =
            h.umur || "";

        // ==================================
        // 3. INFORMASI KUNJUNGAN
        // ==================================

        document.getElementById("hasil_rad_tgl_kunjungan").value =
            h.tanggal_kunjungan || "";

        document.getElementById("hasil_rad_no_kunjungan").value =
            h.no_kunjungan || "";

        document.getElementById("hasil_rad_ruangan").value =
            h.ruangan || "";

        // ==================================
        // 4. INFORMASI PERMINTAAN
        // ==================================

        document.getElementById("hasil_rad_dokter").value =
            h.dokter || "";

        document.getElementById("hasil_rad_nomor").value =
            h.nomor_order_radiologi || "";

        document.getElementById("hasil_rad_tgl_permintaan").value =
            h.tanggal_permintaan || "";

        document.getElementById("hasil_rad_tgl_pemeriksaan").value =
            h.tanggal_pemeriksaan || "";

        // ==================================
        // 5. AMBIL DETAIL HASIL RADIOLOGI
        // ==================================

        const responseDetail = await fetch(
            `/api/radiologi/verifikasi/hasil/detail/${radiologiOrderId}`
        );

        const textDetail = await responseDetail.text();

        console.log("RESPONSE DETAIL RADIOLOGI:", textDetail);

        let resDetail;

        try {
            resDetail = JSON.parse(textDetail);
        } catch {
            throw new Error(
                "Response detail bukan JSON. Periksa API detail Radiologi."
            );
        }

        if (!responseDetail.ok || !resDetail.success) {
            throw new Error(
                resDetail.message || "Gagal mengambil detail hasil Radiologi"
            );
        }

        // ==================================
        // SIMPAN DETAIL UNTUK CETAK
        // ==================================

        dataDetailRadiologiCetak = resDetail.data || [];

        // ==================================
        // 6. RENDER FORM PER TINDAKAN
        // ==================================

        renderFormHasilRadiologi(dataDetailRadiologiCetak);

        console.log(
            "DATA HEADER CETAK RADIOLOGI:",
            dataHeaderRadiologiCetak
        );

        console.log(
            "DATA DETAIL CETAK RADIOLOGI:",
            dataDetailRadiologiCetak
        );

    } catch (error) {

        console.error("ERROR OPEN DETAIL RADIOLOGI:", error);

        container.innerHTML = `
            <div style="
                padding:20px;
                text-align:center;
                color:#dc2626;
                background:#fef2f2;
                border-radius:8px;
            ">
                <i class="fas fa-exclamation-circle"></i>
                ${escapeHtmlRadiologi(error.message)}
            </div>
        `;

        Swal.fire({
            icon: "error",
            title: "Gagal",
            text: error.message || "Gagal membuka hasil Radiologi"
        });

    }
}


function renderFormHasilRadiologi(data) {

    const container = document.getElementById(
        "containerHasilPerTindakan"
    );

    if (!container) return;

    // Reset gambar sementara ketika membuka hasil baru
    resetRadiologiGambarPending();

    container.innerHTML = "";

    if (!Array.isArray(data) || data.length === 0) {

        container.innerHTML = `
            <div style="padding:25px;text-align:center;color:#64748b">
                <i class="fas fa-info-circle"></i>
                Belum ada tindakan Radiologi.
            </div>
        `;

        return;
    }

    data.forEach((d, index) => {

        const detailId = String(
            d.radiologi_hasil_detail_id
        );

        container.insertAdjacentHTML("beforeend", `

            <div class="rad-hasil-item"
                 data-hasil-detail-id="${detailId}">

                <div class="rad-hasil-item-header">

                    <div>
                        <span class="rad-hasil-nomor">
                            PEMERIKSAAN ${index + 1}
                        </span>

                        <strong>
                            ${escapeHtmlRadiologi(d.modalitas || "-")}
                        </strong>
                    </div>

                    <div class="rad-header-actions">

                        <button type="button"
                                class="btn-rad-gambar"
                                onclick="bukaPopupGambarRadiologi('${detailId}')">

                            <i class="fas fa-images"></i>

                            Gambar

                            <span class="rad-gambar-count"
                                  id="rad-gambar-count-${detailId}">
                                0
                            </span>

                        </button>

                        <span class="rad-hasil-tindakan">
                            ${escapeHtmlRadiologi(d.tindakan || "-")}
                        </span>

                    </div>

                </div>

                <div class="rad-hasil-item-body">

                    <div class="hasil-form-group">

                        <label>Hasil / Expertise</label>

                        <textarea
                            class="rad-detail-hasil"
                            rows="7"
                            placeholder="Masukkan hasil pemeriksaan...">${escapeHtmlRadiologi(d.hasil || "")}</textarea>

                    </div>

                    <div class="hasil-form-group">

                        <label>Kesimpulan</label>

                        <textarea
                            class="rad-detail-kesimpulan"
                            rows="4"
                            placeholder="Masukkan kesimpulan pemeriksaan...">${escapeHtmlRadiologi(d.kesimpulan || "")}</textarea>

                    </div>

                    <div class="hasil-form-group">

                        <label>Saran</label>

                        <textarea
                            class="rad-detail-keterangan"
                            rows="3"
                            placeholder="Masukkan saran pemeriksaan...">${escapeHtmlRadiologi(d.keterangan || "")}</textarea>

                    </div>

                </div>

            </div>

        `);

        // ==========================================
        // LOAD JUMLAH GAMBAR DARI DATABASE
        // BERDASARKAN HASIL DETAIL ID
        // ==========================================

        loadRadiologiGambar(detailId).then(gambar => {

            if (gambar === null) return;

            radiologiGambarTersimpan.set(
                detailId,
                gambar
            );

            updateRadiologiGambarCount(detailId);

        });

    });

}


// ==========================================
// ESCAPE HTML
// ==========================================

function escapeHtmlRadiologi(value) {

    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);

}

/* =====================================================
   LOAD DOKTER RADIOLOGI
===================================================== */

async function loadDokterRadiologi() {

    const select = document.getElementById("dokter_radiologi");

    if (!select) return;

    select.innerHTML = `
        <option value="">Memuat dokter...</option>
    `;

    try {

        const response = await fetch(
            "/api/radiologi/order/dokter-radiologi"
        );

        const res = await response.json();

        if (!response.ok || !res.success) {
            throw new Error(
                res.message || "Gagal mengambil dokter Radiologi"
            );
        }

        select.innerHTML = `
            <option value="">-- Pilih Dokter --</option>
        `;

        if (!res.data || res.data.length === 0) {

            select.innerHTML = `
                <option value="">Dokter Radiologi tidak tersedia</option>
            `;

            return;
        }

        res.data.forEach(dokter => {

            const option = document.createElement("option");

            option.value = dokter.dokter_id;
            option.textContent = dokter.nama_dokter;

            select.appendChild(option);

        });

        console.log(
            "DOKTER RADIOLOGI BERHASIL DIMUAT:",
            res.data
        );

    } catch (err) {

        console.error("ERROR LOAD DOKTER RADIOLOGI:", err);

        select.innerHTML = `
            <option value="">Gagal memuat dokter</option>
        `;

    }
}

/* =====================================================
   OPEN VERIFIKASI RADIOLOGI
===================================================== */
function openVerifikasiRadiologi(d) {

    console.log("DATA OPEN MODAL RADIOLOGI:", d);

    // =========================
    // TAMPILKAN DATA PASIEN
    // =========================

    const elNoRm = document.getElementById("v_rad_no_rm");
    const elNamaPasien = document.getElementById("v_rad_nama_pasien");
    const elDokter = document.getElementById("v_rad_dokter");
    const elNoKunjungan = document.getElementById("v_rad_no_kunjungan");
    const elNoOrder = document.getElementById("v_rad_no_order");

    if (!elNoRm || !elNamaPasien || !elNoOrder) {
        console.error("Elemen modal verifikasi Radiologi tidak ditemukan");
        return;
    }

    elNoRm.innerText = d.no_rm || "-";
    elNamaPasien.innerText = d.nama_pasien || "-";
    elDokter.innerText = d.dokter || "-";
    elNoKunjungan.innerText = d.no_kunjungan || "-";
    elNoOrder.innerText = d.nomor_order_radiologi || "-";

    // =========================
    // SIMPAN ID KE DATASET
    // DIPAKAI SAAT SIMPAN
    // =========================

    elNoRm.dataset.pasienId = d.pasien_id || "";

    elNoKunjungan.dataset.kunjunganId =
        d.kunjungan_id || "";

    elNoKunjungan.dataset.kunjunganInapId =
        d.kunjungan_inap_id || "";

    elNoOrder.dataset.radiologiOrderId =
        d.radiologi_order_id || "";

    // =========================
    // TANGGAL PERMINTAAN
    // =========================

    const tanggalPermintaan =
        document.getElementById("v_rad_tgl_permintaan");

    const separator =
        document.getElementById("rad_order_separator");

    if (d.tanggal) {

        tanggalPermintaan.innerText =
            formatTanggalPermintaan(d.tanggal);

        separator.style.display = "inline";

    } else {

        tanggalPermintaan.innerText = "";
        separator.style.display = "none";

    }

    // =========================
    // RUANGAN
    // =========================

    document.getElementById("v_rad_ruangan").innerText =
        d.ruangan || "-";

    // =========================
    // RESET GRID PEMERIKSAAN
    // =========================

    selectedRadiologi.clear();

    const selectedBody =
        document.getElementById("selectedRadiologiBody");

    const groupContainer =
        document.getElementById("radiologiGroupContainer");

    if (selectedBody) {
        selectedBody.innerHTML = `
            <tr>
                <td colspan="5" style="text-align:center;">
                    Memuat pemeriksaan...
                </td>
            </tr>
        `;
    }

    if (groupContainer) {
        groupContainer.innerHTML = "";
    }

    hitungTotalBiayaRadiologi();

    // =========================
    // SET TANGGAL VERIFIKASI
    // =========================

    setTanggalVerifikasiRadiologiNow();

    // =========================
    // BUKA MODAL
    // =========================

    document
        .getElementById("modalVerifikasiRadiologi")
        .classList.remove("hidden");


    // LOAD DATA DOKTER RADIOLOGI
    loadDokterRadiologi();

    // =========================
    // LOAD DETAIL ORDER + KOMPONEN
    // =========================

    loadRadiologiGrid(d.radiologi_order_id);
    loadMasterRadiologi(d.radiologi_order_id);

}

// =================================================
// LOAD DETAIL ORDER RADIOLOGI
// =================================================
/* =====================================================
   LOAD DETAIL ORDER RADIOLOGI
===================================================== */
/* =====================================================
   LOAD DETAIL ORDER RADIOLOGI
===================================================== */

function loadRadiologiGrid(radiologiOrderId) {

    const tbody =
        document.getElementById("selectedRadiologiBody");

    if (!tbody) return;

    tbody.innerHTML = `
        <tr>
            <td colspan="5" style="text-align:center;">
                Memuat pemeriksaan...
            </td>
        </tr>
    `;

    fetch(
        `/api/radiologi/order/detail?radiologi_order_id=${encodeURIComponent(radiologiOrderId)}`
    )
        .then(async response => {

            // BACA RESPONSE SERVER
            const result = await response.text();

            console.log(
                "STATUS DETAIL RADIOLOGI:",
                response.status
            );

            console.log(
                "RESPONSE DETAIL RADIOLOGI:",
                result
            );

            if (!response.ok) {
                throw new Error(result);
            }

            return JSON.parse(result);
        })
        .then(res => {

            if (!res.success) {
                throw new Error(
                    res.message || "Gagal mengambil detail Radiologi"
                );
            }

            // RESET STATE
            selectedRadiologi.clear();

            // MASUKKAN DETAIL + KOMPONEN
            (res.data || []).forEach(item => {

                const id = String(item.radiologi_order_detail_id);

                selectedRadiologi.set(id, {

                    id: id,

                    radiologi_order_detail_id:
                        item.radiologi_order_detail_id,

                    radiologi_order_id:
                        item.radiologi_order_id,

                    radiologi_tindakan_id:
                        item.radiologi_tindakan_id,

                    tindakan_id:
                        item.tindakan_id,

                    tarif_tindakan_id:
                        item.tarif_tindakan_id,

                    radiologi_modalitas_id:
                        item.radiologi_modalitas_id,

                    kelompok:
                        item.kelompok || "-",

                    modalitas_kode:
                        item.modalitas_kode || "-",

                    nama_pemeriksaan:
                        item.nama_pemeriksaan || "-",

                    tindakan_nama:
                        item.tindakan_nama || "-",

                    qty:
                        Number(item.qty || 0),

                    harga:
                        Number(item.harga || 0),

                    subtotal:
                        Number(item.subtotal || 0),

                    catatan:
                        item.catatan || "",

                    // KOMPONEN DISIMPAN, TIDAK DITAMPILKAN
                    komponen:
                        item.komponen || []

                });

            });

            // TAMPILKAN DETAIL
            renderSelectedRadiologiGrid();

            // SINKRONKAN CHECKBOX MASTER
            renderMasterRadiologi();

        })
        .catch(err => {

            console.error(
                "ERROR LOAD DETAIL RADIOLOGI:",
                err
            );

            tbody.innerHTML = `
                <tr>
                    <td colspan="5"
                        style="text-align:center;color:red;">
                        Gagal memuat detail pemeriksaan Radiologi
                    </td>
                </tr>
            `;

        });

}


/* =====================================================
   LOAD MASTER TINDAKAN RADIOLOGI
============/* =====================================================
   LOAD MASTER TINDAKAN RADIOLOGI
===================================================== */

function loadMasterRadiologi(radiologiOrderId) {

    const container =
        document.getElementById("radiologiGroupContainer");

    if (!container) return;

    container.innerHTML = `
        <div style="text-align:center;padding:15px;">
            Memuat daftar tindakan Radiologi...
        </div>
    `;

    fetch(
        `/api/radiologi/order/master-tindakan?radiologi_order_id=${encodeURIComponent(radiologiOrderId)}`
    )
        .then(async response => {

            // BACA RESPONSE DARI SERVER
            const result = await response.text();

            console.log(
                "STATUS MASTER RADIOLOGI:",
                response.status
            );

            console.log(
                "RESPONSE MASTER RADIOLOGI:",
                result
            );

            if (!response.ok) {
                throw new Error(result);
            }

            return JSON.parse(result);
        })
        .then(res => {

            if (!res.success) {
                throw new Error(
                    res.message || "Gagal mengambil master tindakan Radiologi"
                );
            }

            // SIMPAN DATA MASTER
            masterRadiologi = res.data || [];

            console.log(
                "MASTER TINDAKAN RADIOLOGI:",
                masterRadiologi
            );

            console.log(
                "KONTEKS TARIF RADIOLOGI:",
                res.context
            );

            // TAMPILKAN DAFTAR TINDAKAN
            renderMasterRadiologi();

        })
        .catch(err => {

            console.error(
                "ERROR LOAD MASTER RADIOLOGI:",
                err
            );

            container.innerHTML = `
                <div style="text-align:center;color:red;padding:15px;">
                    Gagal memuat daftar tindakan Radiologi
                </div>
            `;

        });

}


/* =====================================================
   CLOSE VERIFIKASI RADIOLOGI
===================================================== */

function closeVerifikasiRadiologi() {

    document
        .getElementById("modalVerifikasiRadiologi")
        .classList.add("hidden");

}


/* =====================================================
   ADD PEMERIKSAAN TERPILIH
===================================================== */

function addToSelectedRadiologi(item) {

    selectedRadiologi.set(String(item.id), item);

    renderSelectedRadiologiGrid();

}


/* =====================================================
   REMOVE PEMERIKSAAN TERPILIH
===================================================== */
/* =====================================================
   REMOVE PEMERIKSAAN TERPILIH
===================================================== */

function removeFromSelectedRadiologi(id) {

    // AMBIL DATA PEMERIKSAAN YANG AKAN DIHAPUS
    const selected = selectedRadiologi.get(String(id));

    if (!selected) return;

    const radiologiTindakanId =
        selected.radiologi_tindakan_id;

    // HAPUS DARI TABEL ATAS
    selectedRadiologi.delete(String(id));

    // CARI CHECKBOX MASTER BERDASARKAN TINDAKAN ID
    const checkbox = document.querySelector(
        `.radiologi-checkbox[data-radiologi-id="${radiologiTindakanId}"]`
    );

    // LEPAS CHECKBOX
    if (checkbox) {
        checkbox.checked = false;
    }

    // REFRESH TABEL DAN MASTER
    renderSelectedRadiologiGrid();
    renderMasterRadiologi();

}

/* =====================================================
   RENDER GRID PEMERIKSAAN TERPILIH
===================================================== */

function renderSelectedRadiologiGrid() {

    const tbody =
        document.getElementById("selectedRadiologiBody");

    if (!tbody) return;

    tbody.innerHTML = "";

    if (selectedRadiologi.size === 0) {

        tbody.innerHTML = `
            <tr>
                <td colspan="5"
                    style="text-align:center;color:#777;">
                    Tidak ada pemeriksaan
                </td>
            </tr>
        `;

        hitungTotalBiayaRadiologi();

        return;
    }

    let no = 1;

    selectedRadiologi.forEach(item => {

        tbody.insertAdjacentHTML("beforeend", `
            <tr>
                <td>${no++}</td>
                <td>${item.kelompok || "-"}</td>
                <td>${item.nama_pemeriksaan || "-"}</td>
                <td>${formatRupiahRadiologi(item.harga)}</td>
                <td style="text-align:center;">
                    <button type="button"
                            onclick="removeFromSelectedRadiologi('${item.id}')"
                            style="border:none;background:none;cursor:pointer;">
                        🗑️
                    </button>
                </td>
            </tr>
        `);

    });

    hitungTotalBiayaRadiologi();

}

// =================================================
// HITUNG TOTAL BIAYA RADIOLOGI
// =================================================

function hitungTotalBiayaRadiologi() {

    let total = 0;

    selectedRadiologi.forEach(item => {

        total += Number(item.subtotal || 0);

    });

    const totalEl =
        document.getElementById("totalBiayaRadiologi");

    if (totalEl) {

        totalEl.innerText =
            formatRupiahRadiologi(total);

    }

}


/* =====================================================
   FORMAT RUPIAH
===================================================== */

function formatRupiahRadiologi(angka) {

    return "Rp " + Number(angka || 0).toLocaleString("id-ID");

}


/* =====================================================
   TANGGAL VERIFIKASI SEKARANG
===================================================== */

function setTanggalVerifikasiRadiologiNow() {

    const input =
        document.getElementById("tgl_verifikasi_radiologi");

    if (!input) return;

    const now = new Date();

    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");
    const hh = String(now.getHours()).padStart(2, "0");
    const mi = String(now.getMinutes()).padStart(2, "0");

    input.value = `${yyyy}-${mm}-${dd}T${hh}:${mi}`;

}


/* =====================================================
   FORMAT TANGGAL PERMINTAAN
===================================================== */

function formatTanggalPermintaan(datetime) {

    if (!datetime) return "-";

    const d = new Date(datetime.replace(" ", "T"));

    if (isNaN(d.getTime())) return datetime;

    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const yyyy = d.getFullYear();

    const hh = String(d.getHours()).padStart(2, "0");
    const mi = String(d.getMinutes()).padStart(2, "0");

    return `${dd}-${mm}-${yyyy} ${hh}:${mi}`;

}


/* =====================================================
   DELETE ORDER RADIOLOGI
===================================================== */

function deleteOrderRadiologi(radiologiOrderId) {

    Swal.fire({
        icon: "warning",
        title: "Hapus Order Radiologi?",
        text: "Apakah Anda yakin ingin menghapus order ini?",
        showCancelButton: true,
        confirmButtonText: "Ya, Hapus",
        cancelButtonText: "Batal"
    }).then(result => {

        if (!result.isConfirmed) return;

        // Endpoint hapus akan disambungkan setelah API dibuat.
        Swal.fire({
            icon: "info",
            title: "Belum tersedia",
            text: "API hapus order Radiologi belum dibuat."
        });

    });

}

/* =====================================================
   SIMPAN VERIFIKASI RADIOLOGI
===================================================== */


/* =====================================================
   SIMPAN VERIFIKASI RADIOLOGI
===================================================== */

async function simpanVerifikasiRadiologi() {

    // =================================================
    // 1. VALIDASI PEMERIKSAAN TERPILIH
    // =================================================

    if (!(selectedRadiologi instanceof Map) || selectedRadiologi.size === 0) {
        Swal.fire({
            icon: "warning",
            title: "Perhatian",
            text: "Pilih minimal satu pemeriksaan Radiologi"
        });
        return;
    }

    // =================================================
    // 2. AMBIL ID ORDER
    // =================================================

    const elNoOrder = document.getElementById("v_rad_no_order");

    const radiologiOrderId =
        elNoOrder?.dataset.radiologiOrderId;

    if (!radiologiOrderId) {
        Swal.fire({
            icon: "error",
            title: "Data Tidak Valid",
            text: "ID Order Radiologi tidak ditemukan"
        });
        return;
    }

    // =================================================
    // 3. AMBIL DOKTER RADIOLOGI
    // =================================================

    const dokterSelect =
        document.getElementById("dokter_radiologi");

    const dokterRadiologiId =
        dokterSelect?.value;

    if (!dokterRadiologiId) {
        Swal.fire({
            icon: "warning",
            title: "Perhatian",
            text: "Silakan pilih dokter Radiologi"
        });

        dokterSelect?.focus();
        return;
    }

    // =================================================
    // 4. SUSUN DATA PEMERIKSAAN
    // =================================================

    const items = Array.from(selectedRadiologi.values()).map(item => ({

        radiologi_order_detail_id:
            item.radiologi_order_detail_id || null,

        radiologi_tindakan_id:
            item.radiologi_tindakan_id,

        tindakan_id:
            item.tindakan_id,

        tarif_tindakan_id:
            item.tarif_tindakan_id,

        qty:
            Number(item.qty || 1),

        harga:
            Number(item.harga || 0),

        subtotal:
            Number(item.subtotal || 0),

        catatan:
            item.catatan || "",

        komponen:
            Array.isArray(item.komponen)
                ? item.komponen.map(k => {

                    const hargaSatuan = Number(
                        k.harga_satuan ??
                        k.jumlah ??
                        k.harga ??
                        0
                    );

                    const subtotalKomponen = Number(
                        k.subtotal ??
                        (hargaSatuan * Number(item.qty || 1))
                    );

                    return {
                        tarif_detail_id:
                            k.tarif_detail_id || null,

                        komponen_tarif_id:
                            k.komponen_tarif_id,

                        harga_satuan:
                            hargaSatuan,

                        jumlah:
                            hargaSatuan,

                        subtotal:
                            subtotalKomponen
                    };

                })
                : []

    }));

    // =================================================
    // 5. VALIDASI DATA ITEM
    // =================================================

    const itemTidakValid = items.find(item =>
        !item.radiologi_tindakan_id ||
        !item.tindakan_id ||
        !item.tarif_tindakan_id ||
        item.qty <= 0
    );

    if (itemTidakValid) {
        Swal.fire({
            icon: "error",
            title: "Data Pemeriksaan Tidak Lengkap",
            text: "Ada pemeriksaan yang belum memiliki tindakan, tarif, atau jumlah yang valid."
        });
        return;
    }

    // =================================================
    // 6. VALIDASI KOMPONEN TARIF
    // =================================================

    for (const item of items) {

        const komponenTidakValid = item.komponen.find(k =>
            !k.komponen_tarif_id ||
            !Number.isFinite(k.harga_satuan) ||
            k.harga_satuan < 0
        );

        if (komponenTidakValid) {
            Swal.fire({
                icon: "error",
                title: "Komponen Tarif Tidak Valid",
                text: "Ada komponen tarif yang belum memiliki ID atau harga yang valid."
            });
            return;
        }
    }

    // =================================================
    // 7. KONFIRMASI VERIFIKASI
    // =================================================

    const totalBiaya = items.reduce(
        (total, item) => total + item.subtotal,
        0
    );

    const konfirmasi = await Swal.fire({
        icon: "question",
        title: "Verifikasi Radiologi?",
        html: `
            <div style="text-align:left">
                <p>Nomor Order:
                    <b>${radiologiOrderId}</b>
                </p>

                <p>Dokter Radiologi:
                    <b>${dokterSelect.selectedOptions[0]?.text || "-"}</b>
                </p>

                <p>Jumlah Pemeriksaan:
                    <b>${items.length}</b>
                </p>

                <p>Total Biaya:
                    <b>${formatRupiahRadiologi(totalBiaya)}</b>
                </p>

                <hr>

                <small>
                    Setelah diverifikasi, sistem akan otomatis
                    membuat draft hasil pemeriksaan Radiologi.
                </small>
            </div>
        `,
        showCancelButton: true,
        confirmButtonText: "Ya, Verifikasi",
        cancelButtonText: "Batal",
        confirmButtonColor: "#0EA5E9"
    });

    if (!konfirmasi.isConfirmed) return;

    // =================================================
    // 8. PAYLOAD
    // =================================================

    const payload = {
        radiologi_order_id: Number(radiologiOrderId),
        dokter_radiologi_id: Number(dokterRadiologiId),
        items: items
    };

    console.log(
        "PAYLOAD VERIFIKASI RADIOLOGI:",
        payload
    );

    // =================================================
    // 9. LOADING SWEETALERT
    // =================================================

    Swal.fire({
        title: "Menyimpan Verifikasi...",
        html: `
            <div style="padding:8px 0">
                <p style="margin-bottom:12px">
                    Sedang menyimpan pemeriksaan, komponen tarif,
                    dan membuat draft hasil Radiologi.
                </p>

                <div style="
                    width:100%;
                    height:7px;
                    background:#e2e8f0;
                    border-radius:10px;
                    overflow:hidden;
                ">
                    <div style="
                        width:40%;
                        height:100%;
                        background:#0EA5E9;
                        border-radius:10px;
                        animation:radLoading 1.2s infinite ease-in-out alternate;
                    "></div>
                </div>

                <style>
                    @keyframes radLoading {
                        from { transform:translateX(0); }
                        to { transform:translateX(150%); }
                    }
                </style>
            </div>
        `,
        allowOutsideClick: false,
        allowEscapeKey: false,
        showConfirmButton: false,
        didOpen: () => {
            Swal.showLoading();
        }
    });

    // =================================================
    // 10. KIRIM KE API
    // =================================================

    try {

        const response = await fetch(
            "/api/radiologi/verifikasi/simpan",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(payload)
            }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message ||
                "Gagal menyimpan verifikasi Radiologi"
            );
        }

        // =================================================
        // 11. AMBIL RESPONSE HASIL
        // =================================================

        const data = result.data || {};

        const radiologiKunjunganId =
            data.radiologi_kunjungan_id || "-";

        const radiologiHasilId =
            data.radiologi_hasil_id || "-";

        const totalPemeriksaan =
            data.total_pemeriksaan ?? items.length;

        const totalKomponen =
            data.total_komponen ?? 0;

        const totalHasilDetail =
            data.total_hasil_detail ?? 0;

        // =================================================
        // 12. BERHASIL
        // =================================================

        await Swal.fire({
            icon: "success",
            title: "Verifikasi Berhasil",
            html: `
                <div style="text-align:left">

                    <p>${result.message || "Verifikasi berhasil disimpan."}</p>

                    <hr>

                    <p>ID Verifikasi:
                        <b>${radiologiKunjunganId}</b>
                    </p>

                    <p>ID Header Hasil:
                        <b>${radiologiHasilId}</b>
                    </p>

                    <p>Total Pemeriksaan:
                        <b>${totalPemeriksaan}</b>
                    </p>

                    <p>Total Komponen Tarif:
                        <b>${totalKomponen}</b>
                    </p>

                    <p>Draft Detail Hasil:
                        <b>${totalHasilDetail}</b>
                    </p>

                    <hr>

                    <div style="
                        background:#ecfdf5;
                        padding:12px;
                        border-radius:8px;
                        color:#047857;
                        font-size:13px;
                    ">
                        <b>Berhasil!</b><br>
                        Draft hasil pemeriksaan Radiologi
                        sudah dibuat otomatis.
                    </div>

                </div>
            `,
            confirmButtonText: "OK",
            confirmButtonColor: "#0EA5E9"
        });

        // =================================================
        // 13. TUTUP MODAL
        // =================================================

        closeVerifikasiRadiologi();

        // =================================================
        // 14. RESET DATA
        // =================================================

        selectedRadiologi.clear();

        masterRadiologi = [];

        // =================================================
        // 15. REFRESH DAFTAR ORDER
        // =================================================

        loadData();

    } catch (error) {

        console.error(
            "ERROR SIMPAN VERIFIKASI RADIOLOGI:",
            error
        );

        Swal.fire({
            icon: "error",
            title: "Verifikasi Gagal",
            text: error.message ||
                "Terjadi kesalahan saat menyimpan verifikasi Radiologi",
            confirmButtonText: "Tutup"
        });

    }
}


// ==========================================
// SIMPAN HASIL RADIOLOGI
// ==========================================


async function simpanHasilRadiologi() {

    const popup = document.getElementById("popupHasilRadiologi");
    const radiologiHasilId = popup?.dataset.radiologiHasilId;

    if (!radiologiHasilId) {
        Swal.fire({
            icon: "warning",
            title: "Perhatian",
            text: "ID hasil Radiologi tidak ditemukan"
        });
        return;
    }

    // ==================================
    // AMBIL HASIL SETIAP TINDAKAN
    // ==================================

    const items = document.querySelectorAll(
        "#containerHasilPerTindakan .rad-hasil-item"
    );

    if (!items.length) {
        Swal.fire({
            icon: "warning",
            title: "Perhatian",
            text: "Tidak ada pemeriksaan Radiologi"
        });
        return;
    }

    const detail = [];

    items.forEach(item => {

        const detailId = item.dataset.hasilDetailId;

        const hasil = item.querySelector(".rad-detail-hasil")?.value || "";
        const kesimpulan = item.querySelector(".rad-detail-kesimpulan")?.value || "";
        const keterangan = item.querySelector(".rad-detail-keterangan")?.value || "";

        detail.push({
            radiologi_hasil_detail_id: Number(detailId),
            hasil: hasil,
            kesimpulan: kesimpulan,
            keterangan: keterangan
        });

    });

    // ==================================
    // VALIDASI ISIAN
    // ==================================

    const adaIsi = detail.some(d =>
        d.hasil.trim() ||
        d.kesimpulan.trim() ||
        d.keterangan.trim()
    );

    if (!adaIsi) {
        Swal.fire({
            icon: "warning",
            title: "Perhatian",
            text: "Silakan isi minimal satu hasil pemeriksaan"
        });
        return;
    }

    const btn = document.getElementById("btnSimpanHasilRadiologi");

    try {

        btn.disabled = true;
        btn.innerHTML = "Menyimpan...";

        const response = await fetch(
            "/api/radiologi/verifikasi/hasil/update",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    radiologi_hasil_id: Number(radiologiHasilId),
                    detail: detail
                })
            }
        );

        const res = await response.json();

        if (!response.ok || !res.success) {
            throw new Error(
                res.message || "Gagal menyimpan hasil Radiologi"
            );
        }

        await Swal.fire({
            icon: "success",
            title: "Berhasil",
            text: "Hasil seluruh pemeriksaan Radiologi berhasil disimpan",
            timer: 1800,
            showConfirmButton: false
        });

    } catch (error) {

        console.error(error);

        Swal.fire({
            icon: "error",
            title: "Gagal",
            text: error.message
        });

    } finally {

        btn.disabled = false;
        btn.innerHTML = `<i class="fas fa-save"></i> Simpan Hasil`;

    }
}

function closePopupHasilRadiologi() {

    const popup = document.getElementById("popupHasilRadiologi");

    if (popup) {
        popup.style.display = "none";
    }

}
/* =====================================================
   CLOSE POPUP RADIOLOGI
===================================================== */

function closePopupRadiologi() {

    document
        .getElementById("popupRadiologi")
        .classList.add("hidden");

}


/* =====================================================
   PRINT HASIL RADIOLOGI
===================================================== */

async function printHasilRadiologi() {

    // 1. Pastikan data hasil Radiologi tersedia
    if (!dataHeaderRadiologiCetak || !Array.isArray(dataDetailRadiologiCetak)) {
        Swal.fire({
            icon: "warning",
            title: "Perhatian",
            text: "Data hasil Radiologi belum tersedia."
        });
        return;
    }

    try {

        // ==========================================
        // 2. AMBIL PROFIL RS DAN TUNGGU SELESAI
        // ==========================================

        await loadProfilRSRadiologi();

        console.log(
            "PROFIL RS UNTUK CETAK:",
            profilRSRadiologi
        );

        // ==========================================
        // 3. RENDER TEMPLATE CETAK
        // ==========================================

        const berhasil = renderCetakHasilRadiologi();

        if (!berhasil) {
            Swal.fire({
                icon: "error",
                title: "Gagal",
                text: "Template cetak hasil Radiologi tidak dapat disiapkan."
            });
            return;
        }

        // ==========================================
        // 4. TUNGGU LOGO SELESAI DIMUAT
        // ==========================================

        const logo = document.getElementById("printRadLogoRS");

        if (logo && logo.src) {

            await new Promise(resolve => {

                if (logo.complete) {
                    resolve();
                    return;
                }

                logo.onload = resolve;
                logo.onerror = resolve;

            });

            if (logo.naturalWidth === 0) {
                console.error(
                    "Logo RS gagal dimuat:",
                    logo.src
                );
            }
        }

        // ==========================================
        // 5. CETAK
        // ==========================================

        window.print();

    } catch (error) {

        console.error(
            "ERROR CETAK HASIL RADIOLOGI:",
            error
        );

        Swal.fire({
            icon: "error",
            title: "Gagal",
            text: error.message || "Gagal menyiapkan cetak Radiologi."
        });

    }
}


/* =====================================================
   RENDER MASTER TINDAKAN RADIOLOGI
===================================================== */

function renderMasterRadiologi() {

    const container =
        document.getElementById("radiologiGroupContainer");

    if (!container) return;

    container.innerHTML = "";

    if (!masterRadiologi || masterRadiologi.length === 0) {

        container.innerHTML = `
            <div style="text-align:center;color:#777;padding:15px;">
                Tidak ada tindakan Radiologi
            </div>
        `;

        return;
    }

    // ==========================================
    // KELOMPOKKAN BERDASARKAN MODALITAS
    // ==========================================

    const kelompok = {};

    masterRadiologi.forEach(item => {

        const namaKelompok =
            item.kelompok || "Lainnya";

        if (!kelompok[namaKelompok]) {
            kelompok[namaKelompok] = [];
        }

        kelompok[namaKelompok].push(item);

    });

    // ==========================================
    // TAMPILKAN KELOMPOK
    // ==========================================

    Object.keys(kelompok).forEach(namaKelompok => {

        let html = `
            <div class="radiologi-group">

                <div class="radiologi-group-title">
                    ${namaKelompok}
                </div>

                <div class="radiologi-group-grid">
        `;

        kelompok[namaKelompok].forEach(item => {

            const radiologiTindakanId =
                Number(item.radiologi_tindakan_id);

            // CEK APAKAH SUDAH DIPILIH
            const sudahDipilih =
                Array.from(selectedRadiologi.values()).some(
                    selected =>
                        Number(selected.radiologi_tindakan_id) ===
                        radiologiTindakanId
                );

            const harga =
                Number(item.harga || 0);

            html += `
                <label class="radiologi-item">

                    <input
                        type="checkbox"
                        class="radiologi-checkbox"
                        data-radiologi-id="${radiologiTindakanId}"
                        ${sudahDipilih ? "checked" : ""}
                        onchange="toggleMasterRadiologi(
                            ${radiologiTindakanId},
                            this.checked
                        )"
                    >

                    <span class="radiologi-item-name">
                        ${item.nama_pemeriksaan || "-"}
                    </span>

                    <strong>
                        ${formatRupiahRadiologi(harga)}
                    </strong>

                </label>
            `;

        });

        html += `
                </div>
            </div>
        `;

        container.insertAdjacentHTML("beforeend", html);

    });

}

/* =====================================================
   TOGGLE MASTER TINDAKAN RADIOLOGI
===================================================== */
/* =====================================================
   TOGGLE MASTER TINDAKAN RADIOLOGI
===================================================== */

function toggleMasterRadiologi(radiologiTindakanId, checked) {

    const item = masterRadiologi.find(
        x => Number(x.radiologi_tindakan_id) ===
             Number(radiologiTindakanId)
    );

    if (!item) return;

    if (checked) {

        // CEK APAKAH SUDAH ADA DI TABEL ATAS
        const sudahAda = Array.from(selectedRadiologi.values()).some(
            selected =>
                Number(selected.radiologi_tindakan_id) ===
                Number(radiologiTindakanId)
        );

        // JIKA BELUM ADA, TAMBAHKAN
        if (!sudahAda) {

            const harga = Number(item.harga || 0);
            const key = `master-${radiologiTindakanId}`;

            selectedRadiologi.set(key, {

                id: key,

                radiologi_order_detail_id: null,
                radiologi_order_id: null,

                radiologi_tindakan_id: item.radiologi_tindakan_id,
                tindakan_id: item.tindakan_id,
                tarif_tindakan_id: item.tarif_tindakan_id,
                radiologi_modalitas_id: item.radiologi_modalitas_id,

                kelompok: item.kelompok || "-",
                modalitas_kode: item.modalitas_kode || "-",

                nama_pemeriksaan: item.nama_pemeriksaan || "-",
                tindakan_nama: item.tindakan_nama || "-",

                qty: 1,
                harga: harga,
                subtotal: harga,

                catatan: "",
                komponen: item.komponen || []

            });

        }

    } else {

        // HAPUS DARI TABEL ATAS BERDASARKAN TINDAKAN
        for (const [key, selected] of selectedRadiologi.entries()) {

            if (
                Number(selected.radiologi_tindakan_id) ===
                Number(radiologiTindakanId)
            ) {
                selectedRadiologi.delete(key);
            }

        }

    }

    // PERBARUI TABEL ATAS DAN CHECKBOX MASTER
    renderSelectedRadiologiGrid();
    renderMasterRadiologi();

}

/* =====================================================
   RESET GAMBAR SEMENTARA
===================================================== */
function resetRadiologiGambarPending() {

    // Hapus URL preview sementara
    radiologiGambarPreviewURL.forEach(urls => {
        urls.forEach(url => {
            URL.revokeObjectURL(url);
        });
    });

    radiologiGambarPreviewURL.clear();

    // Hapus gambar baru yang belum disimpan
    radiologiGambarPending.clear();

    // Hapus daftar foto yang ditandai untuk dihapus
    radiologiGambarDihapus.clear();

}


/* =====================================================
   INIT EVENT GAMBAR RADIOLOGI
===================================================== */

function initRadiologiGambarHandler() {

    const container = document.getElementById(
        "containerHasilPerTindakan"
    );

    if (!container || container.dataset.gambarHandler === "1") {
        return;
    }

    container.dataset.gambarHandler = "1";


    // ================================
    // COPY PASTE GAMBAR
    // ================================

    container.addEventListener("paste", function(e) {

        const zone = e.target.closest(".rad-gambar-dropzone");

        if (!zone) return;

        const detailId = zone.dataset.detailId;

        const items = Array.from(
            e.clipboardData?.items || []
        );

        const files = items
            .filter(item =>
                item.kind === "file" &&
                item.type.startsWith("image/")
            )
            .map(item => item.getAsFile())
            .filter(Boolean);

        if (files.length === 0) return;

        e.preventDefault();

        tambahRadiologiGambar(detailId, files);

    });


    // ================================
    // UPLOAD GAMBAR
    // ================================

    container.addEventListener("change", function(e) {

        if (!e.target.matches(".rad-gambar-input")) return;

        const detailId = e.target.dataset.detailId;

        const files = Array.from(e.target.files || []);

        tambahRadiologiGambar(detailId, files);

        // Reset supaya file yang sama bisa dipilih lagi
        e.target.value = "";

    });


    // ================================
    // FOCUS AREA PASTE
    // ================================

    container.addEventListener("click", function(e) {

        const zone = e.target.closest(".rad-gambar-dropzone");

        if (!zone) return;

        if (e.target.closest(".rad-gambar-upload-btn")) return;

        zone.focus();

    });


    // ================================
    // DRAG OVER
    // ================================

    container.addEventListener("dragover", function(e) {

        const zone = e.target.closest(".rad-gambar-dropzone");

        if (!zone) return;

        e.preventDefault();

        zone.classList.add("drag-over");

    });


    container.addEventListener("dragleave", function(e) {

        const zone = e.target.closest(".rad-gambar-dropzone");

        if (zone && !zone.contains(e.relatedTarget)) {
            zone.classList.remove("drag-over");
        }

    });


    // ================================
    // DROP GAMBAR
    // ================================

    container.addEventListener("drop", function(e) {

        const zone = e.target.closest(".rad-gambar-dropzone");

        if (!zone) return;

        e.preventDefault();

        zone.classList.remove("drag-over");

        const detailId = zone.dataset.detailId;

        const files = Array.from(
            e.dataTransfer?.files || []
        );

        tambahRadiologiGambar(detailId, files);

    });


    // ================================
    // HAPUS GAMBAR
    // ================================

    container.addEventListener("click", function(e) {

        const btn = e.target.closest(".rad-gambar-hapus");

        if (!btn) return;

        hapusRadiologiGambar(
            btn.dataset.detailId,
            Number(btn.dataset.index)
        );

    });

}


/* =====================================================
   TAMBAH GAMBAR KE STATE
===================================================== */
function tambahRadiologiGambar(detailId, files) {

    detailId = String(detailId);

    if (!detailId || !files || !files.length) return;

    const gambarValid = files.filter(file =>
        file instanceof File &&
        file.type.startsWith("image/")
    );

    if (!gambarValid.length) {

        Swal.fire({
            icon: "warning",
            title: "Format Tidak Valid",
            text: "File yang dipilih harus berupa gambar."
        });

        return;
    }

    if (!radiologiGambarPending.has(detailId)) {
        radiologiGambarPending.set(detailId, []);
    }

    const daftarGambar =
        radiologiGambarPending.get(detailId);

    daftarGambar.push(...gambarValid);

    // Refresh daftar gambar popup
    renderRadiologiGambarPopup(detailId);

    // Update jumlah gambar pada tombol
    updateRadiologiGambarCount(detailId);

}


/* =====================================================
   RENDER PREVIEW GAMBAR
===================================================== */

function renderRadiologiGambarPreview(detailId) {

    detailId = String(detailId);

    const container = document.querySelector(
        `.rad-gambar-preview[data-detail-id="${detailId}"]`
    );

    if (!container) return;

    // Hapus URL preview lama
    const oldUrls = radiologiGambarPreviewURL.get(detailId) || [];

    oldUrls.forEach(url => URL.revokeObjectURL(url));

    const daftarGambar =
        radiologiGambarPending.get(detailId) || [];

    if (!daftarGambar.length) {

        container.innerHTML = "";
        radiologiGambarPreviewURL.delete(detailId);

        return;
    }

    const urls = [];

    container.innerHTML = `
        <div class="rad-gambar-preview-header">
            <strong>Gambar Terlampir</strong>
            <span>${daftarGambar.length} gambar</span>
        </div>

        <div class="rad-gambar-grid"></div>
    `;

    const grid = container.querySelector(".rad-gambar-grid");

    daftarGambar.forEach((file, index) => {

        const url = URL.createObjectURL(file);

        urls.push(url);

        const card = document.createElement("div");

        card.className = "rad-gambar-card";

        card.innerHTML = `
    <img src="${url}" alt="Gambar Radiologi ${index + 1}">

    <button type="button"
            class="rad-popup-delete"
            title="Hapus gambar">
        <i class="fas fa-times"></i>
    </button>

    <div class="rad-popup-image-name">
        ${escapeHtmlRadiologi(file.name || "Clipboard Image")}
    </div>
`;

        grid.appendChild(card);

    });

    radiologiGambarPreviewURL.set(detailId, urls);

}


/* =====================================================
   HAPUS GAMBAR
===================================================== */
function hapusRadiologiGambar(detailId, index) {

    detailId = String(detailId);

    const daftarGambar =
        radiologiGambarPending.get(detailId);

    if (!daftarGambar || !daftarGambar[index]) return;

    daftarGambar.splice(index, 1);

    renderRadiologiGambarPopup(detailId);

    updateRadiologiGambarCount(detailId);

}

async function bukaPopupGambarRadiologi(detailId) {

    detailId = String(detailId);

    const gambar = await loadRadiologiGambar(detailId);

    if (gambar === null) return;

    radiologiGambarTersimpan.set(detailId, gambar);

    Swal.fire({

        title: "Lampiran Gambar Radiologi",

        width: 850,

        html: `
            <div class="rad-popup-upload">

                <div class="rad-popup-dropzone"
                     id="radPopupDropzone"
                     tabindex="0">

                    <i class="fas fa-cloud-upload-alt"></i>

                    <strong>
                        Paste gambar di sini (Ctrl + V)
                    </strong>

                    <span>
                        Copy gambar dari WhatsApp,
                        kemudian tekan Ctrl + V
                    </span>

                    <span>atau</span>

                    <label class="rad-popup-upload-btn">

                        <i class="fas fa-folder-open"></i>
                        Pilih Gambar

                        <input type="file"
                               id="radPopupFile"
                               accept="image/*"
                               multiple
                               hidden>

                    </label>

                    <small>
                        Bisa memilih beberapa gambar sekaligus
                    </small>

                </div>

                <div class="rad-popup-list"
                     id="radPopupList">
                </div>

            </div>
        `,

        showConfirmButton: true,
        confirmButtonText: "Selesai",
        confirmButtonColor: "#075985",

        preConfirm: async () => {

            const formData = new FormData();

            formData.append(
                "radiologi_hasil_detail_id",
                detailId
            );

            // ==========================================
            // ID FOTO LAMA YANG DIHAPUS
            // KHUSUS DETAIL INI
            // ==========================================

            const deletedIds = Array.from(
                radiologiGambarDihapus.get(detailId) || []
            );

            formData.append(
                "deleted_ids",
                JSON.stringify(deletedIds)
            );

            // ==========================================
            // GAMBAR BARU
            // ==========================================

            const gambarBaru =
                radiologiGambarPending.get(detailId) || [];

            gambarBaru.forEach(file => {
                formData.append("files", file);
            });

            try {

                Swal.showLoading();

                const response = await fetch(
                    "/api/radiologi/verifikasi/hasil/foto/simpan",
                    {
                        method: "POST",
                        body: formData
                    }
                );

                const result = await response.json();

                if (!response.ok || !result.success) {
                    throw new Error(
                        result.message || "Gagal menyimpan gambar"
                    );
                }

                // ==========================================
                // RESET STATE SETELAH BERHASIL DISIMPAN
                // ==========================================

                radiologiGambarPending.delete(detailId);

                radiologiGambarDihapus.delete(detailId);

                // ==========================================
                // LOAD ULANG FOTO DARI DATABASE
                // ==========================================

                const gambarTerbaru =
                    await loadRadiologiGambar(detailId);

                if (gambarTerbaru !== null) {

                    radiologiGambarTersimpan.set(
                        detailId,
                        gambarTerbaru
                    );

                }

                return true;

            } catch (error) {

                Swal.showValidationMessage(error.message);

                return false;
            }
        },

        showCancelButton: false,

        didOpen: () => {

            const popup = Swal.getPopup();

            const zone = popup.querySelector(
                "#radPopupDropzone"
            );

            const input = popup.querySelector(
                "#radPopupFile"
            );

            zone.focus();

            // UPLOAD GAMBAR
            input.addEventListener("change", e => {

                tambahRadiologiGambar(
                    detailId,
                    Array.from(e.target.files || [])
                );

                e.target.value = "";

            });

            // COPY PASTE GAMBAR
            popup.addEventListener("paste", e => {

                const files = Array.from(
                    e.clipboardData?.items || []
                )
                .filter(item =>
                    item.kind === "file" &&
                    item.type.startsWith("image/")
                )
                .map(item => item.getAsFile())
                .filter(Boolean);

                if (!files.length) return;

                e.preventDefault();

                tambahRadiologiGambar(
                    detailId,
                    files
                );

            });

            // FOKUS AREA PASTE
            zone.addEventListener("click", () => {
                zone.focus();
            });

            // DRAG OVER
            zone.addEventListener("dragover", e => {

                e.preventDefault();

                zone.classList.add("drag-over");

            });

            // DRAG LEAVE
            zone.addEventListener("dragleave", () => {

                zone.classList.remove("drag-over");

            });

            // DROP GAMBAR
            zone.addEventListener("drop", e => {

                e.preventDefault();

                zone.classList.remove("drag-over");

                tambahRadiologiGambar(
                    detailId,
                    Array.from(e.dataTransfer.files || [])
                );

            });

            renderRadiologiGambarPopup(detailId);

        },

        didClose: () => {

            updateRadiologiGambarCount(detailId);

        }

    });

}


function renderRadiologiGambarPopup(detailId) {

    const container = document.getElementById("radPopupList");

    if (!container) return;

    const key = String(detailId);

    // Foto lama dari database
    const gambarLama =
        radiologiGambarTersimpan.get(key) || [];

    // Foto baru yang belum disimpan
    const gambarBaru =
        radiologiGambarPending.get(key) || [];

    // Gabungkan jumlah foto yang masih ditampilkan
    const totalGambar = gambarLama.length + gambarBaru.length;

    container.innerHTML = `
        <div class="rad-popup-list-header">
            <strong>Daftar Gambar</strong>
            <span>${totalGambar} gambar</span>
        </div>

        <div class="rad-popup-grid"></div>
    `;

    const grid = container.querySelector(".rad-popup-grid");

    // ==========================================
    // 1. RENDER FOTO LAMA DARI DATABASE
    // ==========================================

    gambarLama.forEach((foto, index) => {

        const card = document.createElement("div");

        card.className = "rad-popup-image-card";

        card.innerHTML = `
            <img src="${foto.foto_url}"
                 class="rad-popup-thumbnail"
                 alt="Gambar Radiologi ${index + 1}">

            <img src="${ICON_DELETE}"
                 class="action-icon danger rad-popup-delete"
                 title="Hapus Gambar">

            <div class="rad-popup-image-name">
                ${escapeHtmlRadiologi(foto.nama_file)}
            </div>
        `;

        const thumbnail = card.querySelector(".rad-popup-thumbnail");

        // Preview foto lama menggunakan URL server
        thumbnail.addEventListener("dblclick", function(e) {

            e.preventDefault();
            e.stopPropagation();

            previewGambarRadiologi(foto.foto_url);

        });

        // Tandai foto lama untuk dihapus
        card.querySelector(".rad-popup-delete")
            .addEventListener("click", function(e) {

                e.stopPropagation();

                hapusRadiologiGambarLama(
                    detailId,
                    foto.radiologi_hasil_foto_id
                );

            });

        grid.appendChild(card);

    });

    // ==========================================
    // 2. RENDER FOTO BARU
    // ==========================================

    gambarBaru.forEach((file, index) => {

        const url = URL.createObjectURL(file);

        const card = document.createElement("div");

        card.className = "rad-popup-image-card";

        card.innerHTML = `
            <img src="${url}"
                 class="rad-popup-thumbnail"
                 alt="Gambar Radiologi ${index + 1}">

            <img src="${ICON_DELETE}"
                 class="action-icon danger rad-popup-delete"
                 title="Hapus Gambar">

            <div class="rad-popup-image-name">
                ${escapeHtmlRadiologi(file.name || "Clipboard Image")}
            </div>
        `;

        const thumbnail = card.querySelector(".rad-popup-thumbnail");

        thumbnail.addEventListener("dblclick", function(e) {

            e.preventDefault();
            e.stopPropagation();

            previewGambarRadiologi(file);

        });

        card.querySelector(".rad-popup-delete")
            .addEventListener("click", function(e) {

                e.stopPropagation();

                hapusRadiologiGambar(detailId, index);

            });

        grid.appendChild(card);

        thumbnail.addEventListener("load", function() {
            URL.revokeObjectURL(url);
        }, { once: true });

    });

}
function hapusRadiologiGambarLama(detailId, fotoId) {

    const key = String(detailId);
    const fotoKey = String(fotoId);

    // ==========================================
    // SIMPAN ID FOTO YANG DIHAPUS PER DETAIL
    // ==========================================

    if (!radiologiGambarDihapus.has(key)) {
        radiologiGambarDihapus.set(key, new Set());
    }

    radiologiGambarDihapus.get(key).add(fotoKey);

    // ==========================================
    // HILANGKAN FOTO DARI TAMPILAN
    // ==========================================

    const gambarLama =
        radiologiGambarTersimpan.get(key) || [];

    radiologiGambarTersimpan.set(
        key,
        gambarLama.filter(
            foto =>
                String(foto.radiologi_hasil_foto_id) !== fotoKey
        )
    );

    // Render ulang popup
    renderRadiologiGambarPopup(key);

}
async function loadRadiologiGambar(detailId) {

    try {

        const response = await fetch(
            `/api/radiologi/verifikasi/hasil/foto/${detailId}`
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.message || "Gagal mengambil gambar");
        }

        return result.data || [];

    } catch (error) {

        console.error("ERROR GET FOTO RADIOLOGI:", error);

        Swal.fire({
            icon: "error",
            title: "Gagal",
            text: error.message
        });

        return null;
    }
}


function updateRadiologiGambarCount(detailId) {

    const key = String(detailId);

    const el = document.getElementById(
        `rad-gambar-count-${key}`
    );

    if (!el) return;

    // Gambar lama yang sudah tersimpan di database
    const gambarLama =
        radiologiGambarTersimpan.get(key) || [];

    // Gambar baru yang belum disimpan
    const gambarBaru =
        radiologiGambarPending.get(key) || [];

    // Total gambar
    const totalGambar =
        gambarLama.length + gambarBaru.length;

    el.textContent = totalGambar;

}


// ==========================================
// PREVIEW GAMBAR RADIOLOGI UKURAN BESAR
// ==========================================
function previewGambarRadiologi(file) {

    console.log("MEMBUKA PREVIEW:", file);

    // Cegah preview bertumpuk
    if (document.getElementById("radImagePreviewOverlay")) {
        return;
    }

    const previewUrl = file instanceof File
        ? URL.createObjectURL(file)
        : file;

    const overlay = document.createElement("div");
    overlay.id = "radImagePreviewOverlay";

    // STYLE OVERLAY
    Object.assign(overlay.style, {
        position: "fixed",
        inset: "0",
        zIndex: "999999",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "25px",
        background: "rgba(0,0,0,0.88)"
    });

    const viewer = document.createElement("div");

    Object.assign(viewer.style, {
        position: "relative",
        width: "95vw",
        height: "92vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center"
    });

    // GAMBAR
    const img = document.createElement("img");

    img.src = previewUrl;
    img.alt = "Preview Gambar Radiologi";

    Object.assign(img.style, {
        maxWidth: "100%",
        maxHeight: "100%",
        objectFit: "contain",
        borderRadius: "6px"
    });

    // TOMBOL TUTUP
    const btnClose = document.createElement("button");

    btnClose.type = "button";
    btnClose.innerHTML = "&times;";
    btnClose.title = "Tutup";

    Object.assign(btnClose.style, {
        position: "absolute",
        top: "-10px",
        right: "-10px",
        width: "42px",
        height: "42px",
        border: "none",
        borderRadius: "50%",
        background: "#fff",
        color: "#333",
        fontSize: "32px",
        cursor: "pointer",
        zIndex: "2"
    });

    viewer.appendChild(img);
    viewer.appendChild(btnClose);
    overlay.appendChild(viewer);

    document.body.appendChild(overlay);

    console.log("PREVIEW OVERLAY BERHASIL DITAMBAHKAN");

    // FUNGSI TUTUP
    function tutupPreview() {

        overlay.remove();

        if (file instanceof File) {
            URL.revokeObjectURL(previewUrl);
        }

        document.removeEventListener("keydown", handleEscape);
    }

    // KLIK X
    btnClose.addEventListener("click", tutupPreview);

    // KLIK LUAR GAMBAR
    overlay.addEventListener("click", function(e) {

        if (e.target === overlay) {
            tutupPreview();
        }

    });

    // TOMBOL ESC
    function handleEscape(e) {

        if (e.key === "Escape") {
            tutupPreview();
        }

    }

    document.addEventListener("keydown", handleEscape);
}

// =====================================================
// RENDER TEMPLATE CETAK HASIL RADIOLOGI
// =====================================================

let profilRSRadiologi = null;
let promiseProfilRSRadiologi = null;

async function loadProfilRSRadiologi() {

    if (profilRSRadiologi) {
        return profilRSRadiologi;
    }

    if (promiseProfilRSRadiologi) {
        return promiseProfilRSRadiologi;
    }

    promiseProfilRSRadiologi = fetch("/api/admin/profil_rs/get")
        .then(res => {
            if (!res.ok) {
                throw new Error("Gagal mengambil profil RS");
            }

            return res.json();
        })
        .then(response => {

            if (!response.success || !response.data) {
                throw new Error("Data profil RS tidak ditemukan");
            }

            profilRSRadiologi = response.data;

            return profilRSRadiologi;
        })
        .catch(error => {
            promiseProfilRSRadiologi = null;
            throw error;
        });

    return promiseProfilRSRadiologi;
}

function renderCetakHasilRadiologi() {

    const header = dataHeaderRadiologiCetak;
    const detail = dataDetailRadiologiCetak || [];

    const container = document.getElementById("printRadiologiContainer");

    if (!container) {
        console.error("Container cetak Radiologi tidak ditemukan");
        return false;
    }

    if (!header) {
        console.error("Data header Radiologi belum tersedia");
        return false;
    }

    // =================================================
    // HELPER
    // =================================================
    const esc = (value) => {
        if (value === null || value === undefined || value === "") {
            return "-";
        }

        return String(value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    };

    const setText = (id, value) => {
        const el = document.getElementById(id);

        if (el) {
            el.textContent =
                value !== null && value !== undefined && value !== ""
                    ? value
                    : "-";
        }
    };

    // =================================================
    // 1. IDENTITAS FASILITAS KESEHATAN
    // =================================================
    const rs = profilRSRadiologi;

    if (rs) {

        setText("printRadNamaFaskes", rs.nama_rs);
        setText("printRadAlamat", rs.alamat);
        setText("printRadKontak", rs.kelurahan_label);

        const logoRS = document.getElementById("printRadLogoRS");

        if (logoRS) {

            if (rs.logo_icon) {
                logoRS.src = rs.logo_icon;
                logoRS.style.display = "block";
            } else {
                logoRS.removeAttribute("src");
                logoRS.style.display = "none";
            }
        }

    } else {
        console.warn("Profil RS belum tersedia untuk cetak Radiologi");
    }

    // =================================================
    // 2. NOMOR HASIL RADIOLOGI
    // =================================================
    setText(
        "printRadNomor",
        `Nomor Order: ${header.nomor_order_radiologi || "-"}`
    );

    // =================================================
    // 3. IDENTITAS PASIEN
    // =================================================
    const identitasPasien = `
        <table class="print-rad-table">
            <tr>
                <td width="25%">No. RM</td>
                <td width="3%">:</td>
                <td>${esc(header.no_rm)}</td>
            </tr>
            <tr>
                <td>Nama Pasien</td>
                <td>:</td>
                <td>${esc(header.nama_pasien)}</td>
            </tr>
            <tr>
                <td>Jenis Kelamin</td>
                <td>:</td>
                <td>${esc(header.jenis_kelamin)}</td>
            </tr>
            <tr>
                <td>Tanggal Lahir</td>
                <td>:</td>
                <td>${esc(header.tanggal_lahir)}</td>
            </tr>
            <tr>
                <td>Umur</td>
                <td>:</td>
                <td>${esc(header.umur)}</td>
            </tr>
        </table>
    `;

    const elIdentitas = document.getElementById(
        "printRadIdentitasPasien"
    );

    if (elIdentitas) {
        elIdentitas.innerHTML = identitasPasien;
    }

    // =================================================
    // 4. INFORMASI KUNJUNGAN
    // =================================================
    const informasiKunjungan = `
        <table class="print-rad-table">
            <tr>
                <td width="25%">No. Kunjungan</td>
                <td width="3%">:</td>
                <td>${esc(header.no_kunjungan)}</td>
            </tr>
            <tr>
                <td>Tanggal Kunjungan</td>
                <td>:</td>
                <td>${esc(header.tanggal_kunjungan)}</td>
            </tr>
            <tr>
                <td>Ruangan</td>
                <td>:</td>
                <td>${esc(header.ruangan)}</td>
            </tr>
        </table>
    `;

    const elKunjungan = document.getElementById(
        "printRadInformasiKunjungan"
    );

    if (elKunjungan) {
        elKunjungan.innerHTML = informasiKunjungan;
    }

    // =================================================
    // 5. INFORMASI PERMINTAAN
    // =================================================
    const informasiPermintaan = `
        <table class="print-rad-table">
            <tr>
                <td width="25%">Dokter Pengirim</td>
                <td width="3%">:</td>
                <td>${esc(header.dokter)}</td>
            </tr>
            <tr>
                <td>Tanggal Permintaan</td>
                <td>:</td>
                <td>${esc(header.tanggal_permintaan)}</td>
            </tr>
            <tr>
                <td>Tanggal Pemeriksaan</td>
                <td>:</td>
                <td>${esc(header.tanggal_pemeriksaan)}</td>
            </tr>
        </table>
    `;

    const elPermintaan = document.getElementById(
        "printRadInformasiPermintaan"
    );

    if (elPermintaan) {
        elPermintaan.innerHTML = informasiPermintaan;
    }

    // =================================================
    // 6. HASIL PEMERIKSAAN DALAM BENTUK TABEL
    // =================================================
    let htmlHasil = "";

    if (detail.length === 0) {

        htmlHasil = `
            <div class="print-rad-empty">
                Belum ada hasil pemeriksaan Radiologi.
            </div>
        `;

    } else {

        htmlHasil = `
            <table class="print-rad-hasil-table">

                <thead>
                    <tr>
                        <th width="5%">No</th>
                        <th width="19%">Jenis Pemeriksaan</th>
                        <th width="23%">Nama Pemeriksaan</th>
                        <th width="53%">Hasil / Expertise</th>
                    </tr>
                </thead>

                <tbody>

                    ${detail.map((d, index) => `
                        <tr>

                            <td class="text-center">
                                ${index + 1}
                            </td>

                            <td>
                                ${esc(d.modalitas)}
                            </td>

                            <td>
                                ${esc(d.tindakan)}
                            </td>

                            <td class="print-rad-hasil-cell">

                                <div class="print-rad-hasil-detail">

                                    <strong>Hasil / Expertise:</strong>

                                    <div>${esc(d.hasil)}</div>

                                </div>

                                <div class="print-rad-hasil-detail">

                                    <strong>Kesimpulan:</strong>

                                    <div>${esc(d.kesimpulan)}</div>

                                </div>

                                ${
                                    d.keterangan
                                    ? `
                                        <div class="print-rad-hasil-detail">

                                            <strong>Keterangan:</strong>

                                            <div>${esc(d.keterangan)}</div>

                                        </div>
                                    `
                                    : ""
                                }

                            </td>

                        </tr>
                    `).join("")}

                </tbody>

            </table>
        `;
    }

    const elHasil = document.getElementById(
        "printRadHasilTindakan"
    );

    if (elHasil) {
        elHasil.innerHTML = htmlHasil;
    }

    // =================================================
    // 7. TANDA TANGAN DOKTER RADIOLOGI
    // =================================================
    
    // =================================================
    // AMBIL NAMA KOTA / KABUPATEN DARI PROFIL RS
    // =================================================
    
    const labelWilayah = rs?.kelurahan_label || "";
    
    const wilayah = labelWilayah
        .split(",")
        .map(item => item.trim());
    
    // Cari bagian KOTA atau KABUPATEN
    const namaKota = wilayah.find(item =>
        item.toUpperCase().startsWith("KOTA ") ||
        item.toUpperCase().startsWith("KABUPATEN ")
    ) || "";
    
    // =================================================
    // =================================================
    // TANGGAL VERIFIKASI RADIOLOGI KHUSUS CETAKAN
    // =================================================

    const tanggalRaw = String(
        header.tanggal_verifikasi || ""
    ).trim();

    let tanggalVerifikasi = "";

    if (tanggalRaw) {

        // Ambil tanggal saja, buang jam
        const tanggalOnly = tanggalRaw.split(/[ T]/)[0];

        const parts = tanggalOnly.split(/[-/]/);

        let tahun, bulan, hari;

        if (parts[0].length === 4) {
            // Format YYYY-MM-DD
            [tahun, bulan, hari] = parts;
        } else {
            // Format DD-MM-YYYY
            [hari, bulan, tahun] = parts;
        }

        const namaBulan = [
            "Januari",
            "Februari",
            "Maret",
            "April",
            "Mei",
            "Juni",
            "Juli",
            "Agustus",
            "September",
            "Oktober",
            "November",
            "Desember"
        ];

        const indexBulan = Number(bulan) - 1;

        if (
            tahun &&
            hari &&
            indexBulan >= 0 &&
            indexBulan <= 11
        ) {
            tanggalVerifikasi =
                `${Number(hari)} ${namaBulan[indexBulan]} ${tahun}`;
        }
    }

    // Gabungkan kota dan tanggal
    const tanggalTtd = [
        namaKota,
        tanggalVerifikasi
    ].filter(Boolean).join(", ");

    setText(
        "printRadTanggalTtd",
        tanggalTtd
    );
    
    // =================================================
    // DOKTER RADIOLOGI YANG MEMVERIFIKASI
    // =================================================
    
    setText(
        "printRadDokter",
        header.dokter_radiologi
    );
    
    // =================================================
    // GAMBAR TANDA TANGAN
    // =================================================
    
    const imgTtd = document.getElementById(
        "printRadTtdImage"
    );
    
    const canvasWrapper = document.getElementById(
        "printRadTtdCanvasWrapper"
    );
    
    if (imgTtd) {
        imgTtd.removeAttribute("src");
        imgTtd.style.display = "none";
    }
    
    // Placeholder disembunyikan saat cetak
    if (canvasWrapper) {
        canvasWrapper.style.display = "none";
    }
    
    // =================================================
    // 8. LOG DATA CETAK
    // =================================================
    
    // =================================================
    // 8. LOG DATA CETAK
    // =================================================

    console.log("DATA CETAK RADIOLOGI:", {
        header: header,
        detail: detail,
        profilRS: rs,
        namaKota: namaKota,
        tanggalVerifikasi: tanggalVerifikasi,
        tanggalTtd: tanggalTtd,
        dokterRadiologi: header.dokter_radiologi
    });

    return true;
}
