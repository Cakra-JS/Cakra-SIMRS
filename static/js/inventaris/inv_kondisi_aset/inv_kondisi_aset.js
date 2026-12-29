/* =========================================================
   KONDISI ASET - DSmartHealth
   File : inv_kondisi_aset.js
   API  : /api/inventaris/kondisi_aset
========================================================= */

const API_KONDISI_ASET = "/api/inventaris/kondisi_aset";

let kondisiAsetPage = 1;
let kondisiAsetPerPage = 50;
let kondisiAsetTotalPages = 1;
let kondisiAsetTimer = null;
let kondisiAsetDataAset = [];
let kondisiAsetAsetTerpilih = null;
let kondisiAsetFiles = [];


/* =========================================================
   INITIALIZE
========================================================= */

document.addEventListener("DOMContentLoaded", function () {
    initKondisiAset();
});


async function initKondisiAset() {
    initEventKondisiAset();
    setTanggalDefaultKondisiAset();

    await loadMasterStatusKondisiAset();

    initAutocompleteAsetKondisi();

    loadListKondisiAset();
}


/* =========================================================
   HELPER
========================================================= */

function elKondisi(id) {
    return document.getElementById(id);
}


function escapeHtmlKondisi(value) {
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


function tanggalHariIniKondisi() {
    const now = new Date();

    const tahun = now.getFullYear();
    const bulan = String(now.getMonth() + 1).padStart(2, "0");
    const hari = String(now.getDate()).padStart(2, "0");

    return `${tahun}-${bulan}-${hari}`;
}


function formatTanggalKondisi(value) {
    if (!value) return "-";

    const tanggal = String(value).substring(0, 10);
    const bagian = tanggal.split("-");

    if (bagian.length !== 3) return value;

    return `${bagian[2]}-${bagian[1]}-${bagian[0]}`;
}


function getPermissionKondisiAset() {
    return window.INV_KONDISI_ASET || {};
}


async function fetchKondisiAset(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        headers: {
            Accept: "application/json",
            ...(options.headers || {})
        }
    });

    let result;

    try {
        result = await response.json();
    } catch (error) {
        throw new Error("Respons server tidak valid.");
    }

    if (!response.ok || result.status !== "success") {
        throw new Error(
            result.message || `Terjadi kesalahan (${response.status}).`
        );
    }

    return result;
}


function tampilkanErrorKondisiAset(judul, error) {
    console.error(judul, error);

    Swal.fire({
        icon: "error",
        title: judul,
        text: error.message || "Terjadi kesalahan.",
        confirmButtonColor: "#084772"
    });
}


function badgeStatusKondisi(kode, nama) {
    const classMap = {
        NORMAL: "normal",
        RUSAK_RINGAN: "rusak-ringan",
        RUSAK_BERAT: "rusak-berat",
        DIHAPUSKAN: "dihapuskan"
    };

    const status = String(kode || "NORMAL").toUpperCase();
    const className = classMap[status] || "normal";
    const label = nama || "Aktif / Normal";

    return `
        <span class="inv-kondisi-badge ${className}">
            ${escapeHtmlKondisi(label)}
        </span>
    `;
}


/* =========================================================
   TANGGAL DEFAULT
========================================================= */

function setTanggalDefaultKondisiAset() {
    const tanggalAwal = elKondisi("invKondisi_tanggalAwal");
    const tanggalAkhir = elKondisi("invKondisi_tanggalAkhir");
    const tanggalStatus = elKondisi("invKondisi_tanggalStatus");

    if (tanggalAwal && !tanggalAwal.value) {
        tanggalAwal.value = tanggalHariIniKondisi();
    }

    if (tanggalAkhir && !tanggalAkhir.value) {
        tanggalAkhir.value = tanggalHariIniKondisi();
    }

    if (tanggalStatus && !tanggalStatus.value) {
        tanggalStatus.value = tanggalHariIniKondisi();
    }
}


/* =========================================================
   EVENT HALAMAN
========================================================= */
function initEventKondisiAset() {
    const btnTambah = elKondisi("invKondisi_btnTambah");
    const btnTutup = elKondisi("invKondisi_btnTutup");
    const btnBatal = elKondisi("invKondisi_btnBatal");
    const btnSimpan = elKondisi("invKondisi_btnSimpan");

    const btnTutupDetail = elKondisi("invKondisi_btnTutupDetail");
    const btnTutupDetailFooter = elKondisi("invKondisi_btnTutupDetailFooter");

    const btnCari = elKondisi("invKondisi_btnCari");
    const btnReset = elKondisi("invKondisi_btnReset");

    const form = elKondisi("invKondisi_form");
    const pencarian = elKondisi("invKondisi_pencarian");

    const btnPrev = elKondisi("invKondisi_btnPrev");
    const btnNext = elKondisi("invKondisi_btnNext");

    // =====================================================
    // TOMBOL MODAL
    // =====================================================

    if (btnTambah) {
        btnTambah.addEventListener("click", bukaModalKondisiAset);
    }

    if (btnTutup) {
        btnTutup.addEventListener("click", tutupModalKondisiAset);
    }

    if (btnBatal) {
        btnBatal.addEventListener("click", tutupModalKondisiAset);
    }

    if (btnSimpan) {
        btnSimpan.addEventListener("click", simpanKondisiAset);
    }

    if (form) {
        form.addEventListener("submit", function (event) {
            event.preventDefault();
            simpanKondisiAset();
        });
    }

    // =====================================================
    // TOMBOL DETAIL
    // =====================================================

    if (btnTutupDetail) {
        btnTutupDetail.addEventListener(
            "click",
            tutupDetailKondisiAset
        );
    }

    if (btnTutupDetailFooter) {
        btnTutupDetailFooter.addEventListener(
            "click",
            tutupDetailKondisiAset
        );
    }

    // =====================================================
    // FILTER DATA
    // =====================================================

    if (btnCari) {
        btnCari.addEventListener("click", function () {
            kondisiAsetPage = 1;
            loadListKondisiAset();
        });
    }

    if (btnReset) {
        btnReset.addEventListener(
            "click",
            resetFilterKondisiAset
        );
    }

    if (pencarian) {
        pencarian.addEventListener("keydown", function (event) {
            if (event.key === "Enter") {
                event.preventDefault();
                kondisiAsetPage = 1;
                loadListKondisiAset();
            }
        });
    }

    const tanggalAwal = elKondisi("invKondisi_tanggalAwal");
    const tanggalAkhir = elKondisi("invKondisi_tanggalAkhir");
    const filterStatus = elKondisi("invKondisi_filterStatus");

    [tanggalAwal, tanggalAkhir, filterStatus].forEach(input => {
        if (!input) return;

        input.addEventListener("change", function () {
            kondisiAsetPage = 1;
            loadListKondisiAset();
        });
    });

    // =====================================================
    // PAGINATION
    // =====================================================

    if (btnPrev) {
        btnPrev.addEventListener("click", function () {
            if (kondisiAsetPage <= 1) return;

            kondisiAsetPage--;
            loadListKondisiAset();
        });
    }

    if (btnNext) {
        btnNext.addEventListener("click", function () {
            if (kondisiAsetPage >= kondisiAsetTotalPages) return;

            kondisiAsetPage++;
            loadListKondisiAset();
        });
    }

    // =====================================================
    // KLIK AREA MODAL
    // =====================================================
    
    const modal = elKondisi("invKondisi_modal");
    const modalDetail = elKondisi("invKondisi_modalDetail");
    
    // Modal tambah kondisi aset tidak ditutup saat klik area luar.
    // Penutupan hanya melalui tombol silang atau Batal.
    
    // Modal detail tetap bisa ditutup dengan klik area luar.
    if (modalDetail) {
        modalDetail.addEventListener("click", function (event) {
            if (event.target === modalDetail) {
                tutupDetailKondisiAset();
            }
        });
    }

    // =====================================================
    // KLIK DETAIL PADA TABEL
    // =====================================================

    const tbody = elKondisi("invKondisi_tbody");

    if (tbody) {
        tbody.addEventListener("click", function (event) {
            const button = event.target.closest("[data-detail-aset]");

            if (!button) return;

            const id = Number(button.dataset.detailAset);

            if (id) {
                lihatDetailKondisiAset(id);
            }
        });
    }

    // =====================================================
    // NAVIGASI KEYBOARD STATUS KONDISI
    // =====================================================

    const selectStatus = elKondisi("invKondisi_status");
    const inputTanggal = elKondisi("invKondisi_tanggalStatus");
    const inputKeterangan = elKondisi("invKondisi_keterangan");

    // Setelah status dipilih dan dikonfirmasi,
    // langsung pindah ke tanggal dan buka kalender.
    if (selectStatus && inputTanggal) {
        selectStatus.addEventListener("change", function () {
            if (!this.value) return;

            requestAnimationFrame(() => {
                inputTanggal.focus();

                try {
                    if (typeof inputTanggal.showPicker === "function") {
                        inputTanggal.showPicker();
                    }
                } catch (error) {
                    console.warn(
                        "Kalender tanggal tidak dapat dibuka:",
                        error
                    );
                }
            });
        });
    }

    // ENTER pada tanggal pindah ke keterangan.
    if (inputTanggal && inputKeterangan) {
        inputTanggal.addEventListener("keydown", function (event) {
            if (event.key !== "Enter") return;

            event.preventDefault();
            inputKeterangan.focus();
        });
    }

    // =====================================================
    // UPLOAD DOKUMEN
    // =====================================================

    initUploadDokumenKondisiAset();
}



/* =========================================================
   RESET FILTER
========================================================= */

function resetFilterKondisiAset() {
    const tanggalAwal = elKondisi("invKondisi_tanggalAwal");
    const tanggalAkhir = elKondisi("invKondisi_tanggalAkhir");
    const filterStatus = elKondisi("invKondisi_filterStatus");
    const pencarian = elKondisi("invKondisi_pencarian");

    if (tanggalAwal) tanggalAwal.value = "";
    if (tanggalAkhir) tanggalAkhir.value = "";
    if (filterStatus) filterStatus.value = "";
    if (pencarian) pencarian.value = "";

    kondisiAsetPage = 1;

    loadListKondisiAset();
}


/* =========================================================
   MASTER STATUS KONDISI
========================================================= */

async function loadMasterStatusKondisiAset() {
    const select = elKondisi("invKondisi_status");

    if (!select) return;

    try {
        const result = await fetchKondisiAset(
            `${API_KONDISI_ASET}/status/list`
        );

        const data = result.data || [];

        select.innerHTML = `
            <option value="">Pilih Kondisi</option>
        `;

        data.forEach(item => {
            const option = document.createElement("option");

            // API simpan membutuhkan ID master, bukan kode status.
            option.value = item.inv_status_kondisi_id;
            option.textContent = item.nama_kondisi;
            option.dataset.kode = item.kode_kondisi;

            select.appendChild(option);
        });

    } catch (error) {
        tampilkanErrorKondisiAset(
            "Gagal Memuat Status Kondisi",
            error
        );
    }
}


/* =========================================================
   DAFTAR ASET UNTUK DROPDOWN
========================================================= */

async function loadDaftarAsetKondisi(keyword = "") {
    const select = elKondisi("invKondisi_asetId");

    if (!select) return;

    try {
        const params = new URLSearchParams();

        if (keyword) {
            params.append("q", keyword);
        }

        const result = await fetchKondisiAset(
            `${API_KONDISI_ASET}/aset/list?${params.toString()}`
        );

        kondisiAsetDataAset = result.data || [];

        const selectedValue = select.value;

        select.innerHTML = `
            <option value="">Pilih Aset</option>
        `;

        kondisiAsetDataAset.forEach(item => {
            const option = document.createElement("option");

            option.value = item.inv_aset_id;

            option.textContent =
                `${item.nomor_aset || item.inv_aset_id} - ` +
                `${item.nama_barang || "-"}`;

            select.appendChild(option);
        });

        if (selectedValue) {
            select.value = selectedValue;
        }

    } catch (error) {
        tampilkanErrorKondisiAset(
            "Gagal Memuat Daftar Aset",
            error
        );
    }
}


/* =========================================================
   MODAL TAMBAH KONDISI
========================================================= */

function bukaModalKondisiAset() {
    const permission = getPermissionKondisiAset();

    if (!permission.can_add) {
        Swal.fire({
            icon: "warning",
            title: "Akses Ditolak",
            text: "Anda tidak memiliki akses untuk menambah kondisi aset.",
            confirmButtonColor: "#084772"
        });

        return;
    }

    resetFormKondisiAset();

    const modal = elKondisi("invKondisi_modal");

    if (modal) {
        modal.style.display = "flex";
        modal.classList.add("show");
    }
}


function tutupModalKondisiAset() {
    const modal = elKondisi("invKondisi_modal");

    if (modal) {
        modal.style.display = "none";
        modal.classList.remove("show");
    }
}



function resetFormKondisiAset() {
    const form = elKondisi("invKondisi_form");

    if (form) {
        form.reset();
    }

    // Reset aset terpilih.
    kondisiAsetAsetTerpilih = null;
    kondisiAsetSelectedIndex = -1;

    const inputAset = elKondisi("kondisi_aset_input");
    const hiddenAset = elKondisi("kondisi_aset_id");

    if (inputAset) {
        inputAset.value = "";
    }

    if (hiddenAset) {
        hiddenAset.value = "";
    }

    // Tutup dropdown autocomplete.
    tutupAutocompleteAsetKondisi();

    // Reset tanggal ke hari ini.
    const tanggal = elKondisi("invKondisi_tanggalStatus");

    if (tanggal) {
        tanggal.value = tanggalHariIniKondisi();
    }

    // Reset ID transaksi.
    const trxId = elKondisi("invKondisi_trxId");

    if (trxId) {
        trxId.value = "";
    }

    // Reset judul modal.
    const title = elKondisi("invKondisi_modalTitle");

    if (title) {
        title.textContent = "Tambah Kondisi Aset";
    }

    // Reset status kondisi.
    const selectStatus = elKondisi("invKondisi_status");

    if (selectStatus) {
        selectStatus.value = "";
    }

    // Reset dokumen pendukung.
    resetDokumenKondisiAset();
}



/* =========================================================
   SIMPAN KONDISI ASET
========================================================= */


async function simpanKondisiAset() {
    const permission = getPermissionKondisiAset();

    if (!permission.can_add) {
        Swal.fire({
            icon: "warning",
            title: "Akses Ditolak",
            text: "Anda tidak memiliki akses untuk menyimpan kondisi aset.",
            confirmButtonColor: "#084772"
        });

        return;
    }

    // =====================================================
    // AMBIL DATA FORM
    // =====================================================

    const asetId = elKondisi("kondisi_aset_id")?.value;
    const tanggal = elKondisi("invKondisi_tanggalStatus")?.value;
    const statusId = elKondisi("invKondisi_status")?.value;
    const keterangan =
        elKondisi("invKondisi_keterangan")?.value.trim() || "";

    // =====================================================
    // VALIDASI FORM
    // =====================================================

    if (!asetId) {
        Swal.fire({
            icon: "warning",
            title: "Aset Belum Dipilih",
            text: "Silakan cari dan pilih aset terlebih dahulu.",
            confirmButtonColor: "#084772"
        });

        return;
    }

    if (!tanggal) {
        Swal.fire({
            icon: "warning",
            title: "Tanggal Belum Diisi",
            text: "Tanggal status wajib diisi.",
            confirmButtonColor: "#084772"
        });

        return;
    }

    if (!statusId) {
        Swal.fire({
            icon: "warning",
            title: "Status Belum Dipilih",
            text: "Silakan pilih status kondisi aset.",
            confirmButtonColor: "#084772"
        });

        return;
    }

    // =====================================================
    // VALIDASI ASET TERPILIH
    // =====================================================

    const aset = kondisiAsetAsetTerpilih;

    if (
        !aset ||
        Number(aset.inv_aset_id) !== Number(asetId)
    ) {
        Swal.fire({
            icon: "warning",
            title: "Aset Tidak Valid",
            text: "Silakan pilih kembali aset dari hasil pencarian.",
            confirmButtonColor: "#084772"
        });

        return;
    }

    if (!aset.ruangan_id) {
        Swal.fire({
            icon: "warning",
            title: "Lokasi Aset Tidak Ditemukan",
            text: "Aset belum memiliki ruangan/lokasi aktif pada data stok.",
            confirmButtonColor: "#084772"
        });

        return;
    }

    // =====================================================
    // VALIDASI DOKUMEN
    // =====================================================

    const daftarFile = Array.isArray(kondisiAsetFiles)
        ? kondisiAsetFiles
        : [];

    const maxUkuran = 10 * 1024 * 1024;
    const maxJumlahFile = 10;

    const tipeDiizinkan = [
        "image/jpeg",
        "image/png",
        "application/pdf"
    ];

    if (daftarFile.length > maxJumlahFile) {
        Swal.fire({
            icon: "warning",
            title: "Terlalu Banyak File",
            text: `Maksimal ${maxJumlahFile} dokumen dalam satu perubahan kondisi.`,
            confirmButtonColor: "#084772"
        });

        return;
    }

    for (const file of daftarFile) {

        if (!tipeDiizinkan.includes(file.type)) {
            Swal.fire({
                icon: "warning",
                title: "Format File Tidak Didukung",
                text: `${file.name} bukan PDF, JPG, JPEG, atau PNG.`,
                confirmButtonColor: "#084772"
            });

            return;
        }

        if (file.size > maxUkuran) {
            Swal.fire({
                icon: "warning",
                title: "Ukuran File Terlalu Besar",
                text: `${file.name} melebihi batas 10 MB.`,
                confirmButtonColor: "#084772"
            });

            return;
        }
    }

    // =====================================================
    // KONFIRMASI
    // =====================================================

    const konfirmasi = await Swal.fire({
        icon: "question",
        title: "Simpan Kondisi Aset?",
        html: `
            <div style="text-align:left;font-size:13px;">
                <p><b>Aset:</b> ${escapeHtmlKondisi(
                    aset.nama_barang || "-"
                )}</p>

                <p><b>Tanggal:</b> ${formatTanggalKondisi(tanggal)}</p>

                <p><b>Dokumen:</b> ${daftarFile.length} file</p>

                <p>Perubahan akan disimpan sebagai riwayat baru.</p>
            </div>
        `,
        showCancelButton: true,
        confirmButtonText: "Ya, Simpan",
        cancelButtonText: "Batal",
        confirmButtonColor: "#084772",
        cancelButtonColor: "#64748b",
        reverseButtons: true
    });

    if (!konfirmasi.isConfirmed) return;

    // =====================================================
    // SIAPKAN FORMDATA
    // =====================================================

    const formData = new FormData();

    formData.append("inv_aset_id", asetId);
    formData.append("inv_status_kondisi_id", statusId);
    formData.append("ruangan_id", aset.ruangan_id);
    formData.append("tanggal_status", tanggal);
    formData.append("keterangan", keterangan);

    // Lampiran multiple
    daftarFile.forEach(file => {
        formData.append("dokumen[]", file);
    });

    // =====================================================
    // PROSES SIMPAN
    // =====================================================

    const btnSimpan = elKondisi("invKondisi_btnSimpan");

    if (btnSimpan) {
        btnSimpan.disabled = true;
    }

    Swal.fire({
        title: "Menyimpan Data",
        text: "Sedang menyimpan kondisi dan dokumen pendukung...",
        allowOutsideClick: false,
        allowEscapeKey: false,
        didOpen: () => Swal.showLoading()
    });

    try {

        const result = await fetchKondisiAset(
            `${API_KONDISI_ASET}/simpan`,
            {
                method: "POST",
                body: formData
            }
        );

        Swal.close();

        tutupModalKondisiAset();

        resetFormKondisiAset();

        await Swal.fire({
            icon: "success",
            title: "Berhasil",
            text: result.message ||
                "Kondisi aset dan dokumen berhasil disimpan.",
            confirmButtonColor: "#084772"
        });

        kondisiAsetPage = 1;

        await loadListKondisiAset();

    } catch (error) {

        Swal.close();

        tampilkanErrorKondisiAset(
            "Gagal Menyimpan Kondisi Aset",
            error
        );

    } finally {

        if (btnSimpan) {
            btnSimpan.disabled = false;
        }
    }
}



/* =========================================================
   LOAD LIST KONDISI ASET
========================================================= */

async function loadListKondisiAset() {
    const tbody = elKondisi("invKondisi_tbody");

    if (!tbody) return;

    tbody.innerHTML = `
        <tr>
            <td colspan="8" class="text-center">
                Memuat data...
            </td>
        </tr>
    `;

    const tanggalAwal =
        elKondisi("invKondisi_tanggalAwal")?.value || "";

    const tanggalAkhir =
        elKondisi("invKondisi_tanggalAkhir")?.value || "";

    const status =
        elKondisi("invKondisi_filterStatus")?.value || "";

    const keyword =
        elKondisi("invKondisi_pencarian")?.value.trim() || "";

    const params = new URLSearchParams();

    params.append("page", kondisiAsetPage);
    params.append("per_page", kondisiAsetPerPage);

    if (tanggalAwal) {
        params.append("tanggal_awal", tanggalAwal);
    }

    if (tanggalAkhir) {
        params.append("tanggal_akhir", tanggalAkhir);
    }

    if (status) {
        params.append("status", status);
    }

    if (keyword) {
        params.append("q", keyword);
    }

    try {
        const result = await fetchKondisiAset(
            `${API_KONDISI_ASET}/list?${params.toString()}`
        );

        renderListKondisiAset(result.data || []);
        renderPaginationKondisiAset(result.pagination || {});

    } catch (error) {
        console.error("ERROR LOAD KONDISI ASET:", error);

        tbody.innerHTML = `
            <tr>
                <td colspan="8" class="text-center text-danger">
                    Gagal memuat data kondisi aset.
                </td>
            </tr>
        `;

        tampilkanErrorKondisiAset(
            "Gagal Memuat Data",
            error
        );
    }
}


/* =========================================================
   RENDER TABEL
========================================================= */


function renderListKondisiAset(data) {
    const tbody = elKondisi("invKondisi_tbody");

    if (!tbody) return;

    tbody.innerHTML = "";

    if (!data.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="8" class="text-center">
                    Tidak ada data kondisi aset.
                </td>
            </tr>
        `;

        return;
    }

    const permission = getPermissionKondisiAset();

    data.forEach((item, index) => {
        const nomor = (
            (kondisiAsetPage - 1) * kondisiAsetPerPage
        ) + index + 1;

        const tr = document.createElement("tr");

        const nomorAset =
            item.nomor_aset || item.inv_aset_id || "-";

        const kategori =
            item.kategori_nama ||
            item.nama_kategori ||
            "-";

        const alasan =
            item.keterangan || "-";

        let tombolAksi = "-";

        if (permission.can_view) {
            tombolAksi = `
                <button
                    type="button"
                    class="btn-icon btn-detail-kondisi"
                    data-detail-aset="${Number(item.inv_aset_id)}"
                    title="Lihat Riwayat">
                    <img
                        src="/static/icons/folder.png"
                        alt="Lihat"
                        class="icon-aksi-kondisi">
                </button>
            `;
        }

        tr.innerHTML = `
            <td class="text-center">${nomor}</td>

            <td>
                ${escapeHtmlKondisi(nomorAset)}
            </td>

            <td>
                ${escapeHtmlKondisi(item.nama_barang || "-")}
            </td>

            <td>
                ${escapeHtmlKondisi(kategori)}
            </td>

            <td>
                ${formatTanggalKondisi(item.tanggal_status)}
            </td>

            <td>
                ${badgeStatusKondisi(
                    item.kode_kondisi,
                    item.nama_kondisi
                )}
            </td>

            <td>
                ${escapeHtmlKondisi(alasan)}
            </td>

            <td class="text-center">
                ${tombolAksi}
            </td>
        `;

        tbody.appendChild(tr);
    });
}



/* =========================================================
   PAGINATION
========================================================= */

function renderPaginationKondisiAset(pagination) {
    const info = elKondisi("invKondisi_infoPagination");
    const label = elKondisi("invKondisi_labelHalaman");
    const btnPrev = elKondisi("invKondisi_btnPrev");
    const btnNext = elKondisi("invKondisi_btnNext");

    const page = Number(pagination.page || 1);
    const total = Number(pagination.total || 0);
    const totalPages = Number(pagination.total_pages || 1);

    kondisiAsetTotalPages = Math.max(totalPages, 1);

    if (info) {
        info.textContent = `Menampilkan ${total} data`;
    }

    if (label) {
        label.textContent = `Halaman ${page} dari ${kondisiAsetTotalPages}`;
    }

    if (btnPrev) {
        btnPrev.disabled = page <= 1;
    }

    if (btnNext) {
        btnNext.disabled = page >= kondisiAsetTotalPages;
    }
}


/* =========================================================
   DETAIL RIWAYAT ASET
========================================================= */

async function lihatDetailKondisiAset(invAsetId) {
    const permission = getPermissionKondisiAset();

    if (!permission.can_view) {
        Swal.fire({
            icon: "warning",
            title: "Akses Ditolak",
            text: "Anda tidak memiliki akses untuk melihat detail aset.",
            confirmButtonColor: "#084772"
        });

        return;
    }

    Swal.fire({
        title: "Memuat Riwayat",
        text: "Mohon tunggu...",
        allowOutsideClick: false,
        didOpen: () => Swal.showLoading()
    });

    try {
        const result = await fetchKondisiAset(
            `${API_KONDISI_ASET}/detail/${invAsetId}`
        );

        Swal.close();

        const data = result.data || {};
        const aset = data.aset || {};
        const riwayat = data.riwayat || [];

        elKondisi("invKondisi_detailKode").textContent =
            aset.nomor_aset || aset.inv_aset_id || "-";

        elKondisi("invKondisi_detailNama").textContent =
            aset.nama_barang || "-";

        elKondisi("invKondisi_detailKategori").textContent =
            aset.kategori_nama || aset.nama_kategori || "-";

        elKondisi("invKondisi_detailStatus").innerHTML =
            badgeStatusKondisi(
                aset.kode_kondisi,
                aset.nama_kondisi
            );

        renderTimelineKondisiAset(riwayat);

        const modal = elKondisi("invKondisi_modalDetail");

        if (modal) {
            modal.style.display = "flex";
            modal.classList.add("show");
        }

    } catch (error) {
        Swal.close();

        tampilkanErrorKondisiAset(
            "Gagal Memuat Detail Aset",
            error
        );
    }
}


/* =========================================================
   RENDER TIMELINE RIWAYAT KONDISI ASET
========================================================= */

function renderTimelineKondisiAset(riwayat) {
    const container = elKondisi("invKondisi_timeline");

    if (!container) return;

    container.innerHTML = "";

    if (!riwayat.length) {
        container.innerHTML = `
            <div class="empty-state">
                Belum ada riwayat perubahan kondisi aset.
                Aset masih berstatus Aktif / Normal.
            </div>
        `;
        return;
    }

    riwayat.forEach(item => {
        const div = document.createElement("div");
        div.className = "kondisi-history-item";

        const dokumenList = Array.isArray(item.dokumen_list)
            ? item.dokumen_list
            : [];

        const tombolDokumen = dokumenList.length
            ? `
                <div class="kondisi-history-attachments">
                    <span class="attachment-label">
                        <i class="fas fa-paperclip"></i>
                        Dokumen Pendukung (${dokumenList.length})
                    </span>

                    <div class="attachment-list">
                        ${dokumenList.map((dokumen, index) => {
                            const path = dokumen.path_file || "";
                            const namaFile = path.split("/").pop() || "Dokumen";
                            const ekstensi = namaFile.split(".").pop().toLowerCase();
                            const isImage = ["jpg", "jpeg", "png", "webp"].includes(ekstensi);

                            return `
                                <button type="button"
                                    class="btn-kondisi-dokumen"
                                    data-kondisi-path="${encodeURIComponent(path)}"
                                    data-kondisi-image="${isImage ? "1" : "0"}"
                                    title="${escapeHtmlKondisi(namaFile)}">

                                    <i class="fas ${
                                        isImage
                                            ? "fa-image"
                                            : "fa-file-pdf"
                                    }"></i>

                                    <span>
                                        ${isImage ? "Lihat Foto" : "Lihat Dokumen"}
                                        ${index + 1}
                                    </span>
                                </button>
                            `;
                        }).join("")}
                    </div>
                </div>
            `
            : "";

        div.innerHTML = `
            <div class="kondisi-history-marker"></div>

            <div class="kondisi-history-content">

                <div class="kondisi-history-top">
                    <strong>
                        ${escapeHtmlKondisi(item.nama_kondisi || "-")}
                    </strong>

                    <span>
                        ${formatTanggalKondisi(item.tanggal_status)}
                    </span>
                </div>

                <div class="kondisi-history-room">
                    Ruangan:
                    ${escapeHtmlKondisi(item.ruangan_nama || "-")}
                </div>

                <p>
                    ${escapeHtmlKondisi(
                        item.keterangan || "Tidak ada keterangan."
                    )}
                </p>

                ${tombolDokumen}

            </div>
        `;

        container.appendChild(div);
    });

    // Event tombol foto dan dokumen
    container.querySelectorAll(".btn-kondisi-dokumen")
        .forEach(button => {
            button.addEventListener("click", function () {
                const path = decodeURIComponent(
                    this.dataset.kondisiPath
                );

                const isImage = this.dataset.kondisiImage === "1";

                bukaPreviewDokumenKondisiAset(path, isImage);
            });
        });
}


/* =========================================================
   PREVIEW FOTO / DOKUMEN
========================================================= */


function bukaPreviewDokumenKondisiAset(path, isImage) {
    if (!path) {
        Swal.fire("Dokumen Tidak Ditemukan", "Path file kosong.", "warning");
        return;
    }

    // Path file disimpan relatif terhadap folder static.
    const url = "/static/" + path.replace(/^\/+/, "");

    // Gunakan ID berbeda dari preview upload.
    let modal = document.getElementById(
        "invKondisi_lightboxDokumen"
    );

    if (!modal) {
        modal = document.createElement("div");
        modal.id = "invKondisi_lightboxDokumen";
        modal.className = "kondisi-preview-overlay";
        document.body.appendChild(modal);
    }

    modal.innerHTML = `
        <div class="kondisi-preview-box">

            <div class="kondisi-preview-header">
                <strong>
                    ${isImage ? "Preview Foto Kondisi Aset" : "Preview Dokumen"}
                </strong>

                <button type="button"
                    class="kondisi-preview-close"
                    title="Tutup">
                    &times;
                </button>
            </div>

            <div class="kondisi-preview-body">
                ${
                    isImage
                        ? `
                            <img src="${url}"
                                alt="Foto kondisi aset"
                                onerror="
                                    this.style.display='none';
                                    this.parentElement.innerHTML +=
                                    '<p style=color:red>Foto gagal dimuat. Periksa lokasi file.</p>';
                                ">
                        `
                        : `
                            <iframe src="${url}"
                                title="Preview dokumen"></iframe>
                        `
                }
            </div>

        </div>
    `;

    modal.style.display = "flex";

    // Tombol tutup.
    modal.querySelector(".kondisi-preview-close")
        .addEventListener("click", function () {
            modal.style.display = "none";
            modal.innerHTML = "";
        });

    // Klik area gelap untuk menutup.
    modal.addEventListener("click", function (event) {
        if (event.target === modal) {
            modal.style.display = "none";
            modal.innerHTML = "";
        }
    });
}


/* =========================================================
   TUTUP MODAL DETAIL
========================================================= */

function tutupDetailKondisiAset() {
    const modal = elKondisi("invKondisi_modalDetail");

    if (modal) {
        modal.style.display = "none";
        modal.classList.remove("show");
    }
}


/* =========================================================
   UPLOAD DOKUMEN - MULTIPLE FILE + CTRL V
========================================================= */

function initUploadDokumenKondisiAset() {

    const dropzone = elKondisi("invKondisi_dropzone");
    const input = elKondisi("invKondisi_dokumen");
    const btnPilih = elKondisi("invKondisi_btnPilihFile");

    if (!dropzone || !input) return;

    btnPilih?.addEventListener("click", function (event) {
        event.stopPropagation();
        input.click();
    });

    dropzone.addEventListener("click", function (event) {
        if (event.target.closest("button")) return;
        input.click();
    });

    input.addEventListener("change", function () {
        tambahFileKondisiAset(Array.from(this.files || []));
        this.value = "";
    });

    // CTRL + V untuk gambar dari clipboard.
    document.addEventListener("paste", function (event) {

        const modal = elKondisi("invKondisi_modal");

        if (!modal || !modal.classList.contains("show")) return;

        const clipboardItems = event.clipboardData?.items || [];
        const files = [];

        for (const item of clipboardItems) {
            if (item.type.startsWith("image/")) {
                const file = item.getAsFile();

                if (file) {
                    const ext = file.type.split("/")[1] || "png";

                    files.push(new File(
                        [file],
                        `gambar-clipboard-${Date.now()}.${ext}`,
                        { type: file.type }
                    ));
                }
            }
        }

        if (files.length) {
            event.preventDefault();
            tambahFileKondisiAset(files);

            Swal.fire({
                toast: true,
                position: "top-end",
                icon: "success",
                title: `${files.length} gambar berhasil ditempel`,
                showConfirmButton: false,
                timer: 1800
            });
        }
    });

    // Drag and drop.
    dropzone.addEventListener("dragover", function (event) {
        event.preventDefault();
        this.classList.add("active");
    });

    dropzone.addEventListener("dragleave", function () {
        this.classList.remove("active");
    });

    dropzone.addEventListener("drop", function (event) {
        event.preventDefault();
        this.classList.remove("active");

        tambahFileKondisiAset(
            Array.from(event.dataTransfer.files || [])
        );
    });
}


function tambahFileKondisiAset(files) {

    const allowed = [
        "image/jpeg",
        "image/png",
        "application/pdf"
    ];

    const maxSize = 10 * 1024 * 1024;

    files.forEach(file => {

        if (!allowed.includes(file.type)) {
            Swal.fire({
                icon: "warning",
                title: "Format Tidak Didukung",
                text: `${file.name} bukan PDF, JPG, JPEG, atau PNG.`,
                confirmButtonColor: "#084772"
            });
            return;
        }

        if (file.size > maxSize) {
            Swal.fire({
                icon: "warning",
                title: "Ukuran File Terlalu Besar",
                text: `${file.name} melebihi batas 10 MB.`,
                confirmButtonColor: "#084772"
            });
            return;
        }

        const duplicate = kondisiAsetFiles.some(existing =>
            existing.name === file.name &&
            existing.size === file.size &&
            existing.lastModified === file.lastModified
        );

        if (!duplicate) {
            kondisiAsetFiles.push(file);
        }
    });

    renderPreviewDokumenKondisiAset();
}


function renderPreviewDokumenKondisiAset() {

    const container = elKondisi("invKondisi_previewDokumen");

    if (!container) return;

    container.innerHTML = "";

    kondisiAsetFiles.forEach((file, index) => {

        const item = document.createElement("div");
        item.className = "kondisi-preview-item";

        let preview = "";

        if (file.type.startsWith("image/")) {

            const imageUrl = URL.createObjectURL(file);

            preview = `
                <img src="${imageUrl}" alt="Preview">
            `;

        } else {

            preview = `
                <div class="kondisi-preview-pdf">
                    <i class="fas fa-file-pdf"></i>
                    <small>PDF</small>
                </div>
            `;
        }

        item.innerHTML = `
            ${preview}

            <button type="button"
                    class="kondisi-preview-hapus"
                    title="Hapus file">
                <i class="fas fa-times"></i>
            </button>

            <div class="kondisi-preview-nama"
                 title="${escapeHtmlKondisi(file.name)}">
                ${escapeHtmlKondisi(file.name)}
            </div>
        `;

        item.querySelector(".kondisi-preview-hapus")
            .addEventListener("click", function () {
                kondisiAsetFiles.splice(index, 1);
                renderPreviewDokumenKondisiAset();
            });

        container.appendChild(item);
    });
}


function resetDokumenKondisiAset() {

    kondisiAsetFiles = [];

    const input = elKondisi("invKondisi_dokumen");

    if (input) input.value = "";

    renderPreviewDokumenKondisiAset();
}


/* =========================================================
   AUTOCOMPLETE PENCARIAN ASET
========================================================= */

let kondisiAsetSelectedIndex = -1;

function initAutocompleteAsetKondisi() {
    const input = elKondisi("kondisi_aset_input");
    const hidden = elKondisi("kondisi_aset_id");
    const dropdown = elKondisi("kondisi_aset_suggestions");

    if (!input || !hidden || !dropdown) {
        console.error("Elemen autocomplete aset tidak ditemukan.");
        return;
    }

    // Pencarian ketika pengguna mengetik.
    input.addEventListener("input", function () {
        clearTimeout(kondisiAsetTimer);

        hidden.value = "";
        kondisiAsetAsetTerpilih = null;
        kondisiAsetSelectedIndex = -1;

        const keyword = this.value.trim();

        if (keyword.length < 2) {
            tutupAutocompleteAsetKondisi();
            return;
        }

        kondisiAsetTimer = setTimeout(() => {
            cariAsetKondisi(keyword);
        }, 300);
    });

    // Navigasi keyboard.
    input.addEventListener("keydown", function (event) {
        const items = dropdown.querySelectorAll(
            ".kondisi-autocomplete-item"
        );

        if (event.key === "ArrowDown") {
            if (!items.length) return;

            event.preventDefault();

            kondisiAsetSelectedIndex++;

            if (kondisiAsetSelectedIndex >= items.length) {
                kondisiAsetSelectedIndex = 0;
            }

            updatePilihanAutocompleteAset();
        }

        else if (event.key === "ArrowUp") {
            if (!items.length) return;

            event.preventDefault();

            kondisiAsetSelectedIndex--;

            if (kondisiAsetSelectedIndex < 0) {
                kondisiAsetSelectedIndex = items.length - 1;
            }

            updatePilihanAutocompleteAset();
        }

        else if (event.key === "Enter") {
            if (items.length && kondisiAsetSelectedIndex >= 0) {
                event.preventDefault();

                const aset = kondisiAsetDataAset[
                    kondisiAsetSelectedIndex
                ];

                if (aset) {
                    pilihAsetKondisi(aset);
                }
            }
        }

        else if (event.key === "Escape") {
            tutupAutocompleteAsetKondisi();
        }
    });

    // Tutup dropdown ketika klik di luar area pencarian.
    document.addEventListener("click", function (event) {
        if (!event.target.closest(".kondisi-field-aset")) {
            tutupAutocompleteAsetKondisi();
        }
    });
}


/* =========================================================
   REQUEST PENCARIAN ASET
========================================================= */

async function cariAsetKondisi(keyword) {
    const dropdown = elKondisi("kondisi_aset_suggestions");

    if (!dropdown) return;

    dropdown.style.display = "block";
    dropdown.innerHTML = `
        <div class="kondisi-autocomplete-empty">
            Mencari aset...
        </div>
    `;

    try {
        const result = await fetchKondisiAset(
            `${API_KONDISI_ASET}/aset/list?q=${encodeURIComponent(keyword)}`
        );

        kondisiAsetDataAset = result.data || [];
        kondisiAsetSelectedIndex = -1;

        renderAutocompleteAsetKondisi(
            kondisiAsetDataAset
        );

    } catch (error) {
        console.error("ERROR AUTOCOMPLETE ASET:", error);

        dropdown.innerHTML = `
            <div class="kondisi-autocomplete-empty">
                Gagal mengambil data aset.
            </div>
        `;

        dropdown.style.display = "block";
    }
}


/* =========================================================
   RENDER HASIL PENCARIAN
========================================================= */

function renderAutocompleteAsetKondisi(data) {
    const dropdown = elKondisi("kondisi_aset_suggestions");

    if (!dropdown) return;

    dropdown.innerHTML = "";

    if (!data.length) {
        dropdown.innerHTML = `
            <div class="kondisi-autocomplete-empty">
                Aset tidak ditemukan.
            </div>
        `;

        dropdown.style.display = "block";
        return;
    }

    data.forEach((item, index) => {
        const button = document.createElement("button");

        button.type = "button";
        button.className = "kondisi-autocomplete-item";

        button.innerHTML = `
            <strong>
                ${escapeHtmlKondisi(
                    item.nomor_aset || item.inv_aset_id
                )}
                - ${escapeHtmlKondisi(item.nama_barang || "-")}
            </strong>

            <small>
                Kode: ${escapeHtmlKondisi(item.kode_barang || "-")}
                |
                Ruangan: ${escapeHtmlKondisi(item.ruangan_nama || "-")}
            </small>
        `;

        // Mousedown agar pilihan tidak hilang saat input blur.
        button.addEventListener("mousedown", function (event) {
            event.preventDefault();
            pilihAsetKondisi(item);
        });

        dropdown.appendChild(button);
    });

    dropdown.style.display = "block";
}


/* =========================================================
   UPDATE PILIHAN KEYBOARD
========================================================= */

function updatePilihanAutocompleteAset() {
    const dropdown = elKondisi("kondisi_aset_suggestions");
    const items = dropdown?.querySelectorAll(
        ".kondisi-autocomplete-item"
    );

    if (!items) return;

    items.forEach((item, index) => {
        item.classList.toggle(
            "active",
            index === kondisiAsetSelectedIndex
        );
    });

    const selected = items[kondisiAsetSelectedIndex];

    selected?.scrollIntoView({
        block: "nearest"
    });
}


/* =========================================================
   PILIH ASET
========================================================= */


function pilihAsetKondisi(item) {
    const input = elKondisi("kondisi_aset_input");
    const hidden = elKondisi("kondisi_aset_id");
    const status = elKondisi("invKondisi_status");

    if (!input || !hidden) return;

    // Simpan aset terpilih.
    kondisiAsetAsetTerpilih = item;

    hidden.value = item.inv_aset_id;

    input.value =
        `${item.nomor_aset || item.inv_aset_id} - ${item.nama_barang || "-"}`;

    // Tutup hasil autocomplete.
    tutupAutocompleteAsetKondisi();

    // Pindah ke dropdown status dan langsung buka.
    if (status) {
        status.focus();

        try {
            if (typeof status.showPicker === "function") {
                status.showPicker();
            } else {
                status.click();
            }
        } catch (error) {
            console.warn("Dropdown status tidak dapat dibuka:", error);
            status.focus();
        }
    }
}



/* =========================================================
   TUTUP DROPDOWN
========================================================= */

function tutupAutocompleteAsetKondisi() {
    const dropdown = elKondisi("kondisi_aset_suggestions");

    if (dropdown) {
        dropdown.style.display = "none";
        dropdown.innerHTML = "";
    }

    kondisiAsetSelectedIndex = -1;
}
