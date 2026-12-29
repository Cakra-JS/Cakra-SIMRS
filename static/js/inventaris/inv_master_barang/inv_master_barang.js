
/* =====================================================
   MASTER BARANG INVENTARIS - DSmartHealth
===================================================== */

// =====================================================
// VARIABEL GLOBAL
// =====================================================
let timerSearchMasterBarang = null;
let dataFilterJenisBarang = [];
let dataFilterKategoriBarang = [];
let dataFilterTipeBarang = [];

// =====================================================
// DOCUMENT READY
// =====================================================
document.addEventListener("DOMContentLoaded", function () {
    initFilterMasterBarang();
    initListMasterBarang();
});

// =====================================================
// INISIALISASI FILTER MASTER BARANG
// =====================================================
function initFilterMasterBarang() {
    const jenis = document.getElementById("inv_filterJenis");
    const kategori = document.getElementById("inv_filterKategori");
    const tipe = document.getElementById("inv_filterTipe");
    const status = document.getElementById("inv_filterStatus");
    const search = document.getElementById("inv_filterSearch");

    // FILTER JENIS
    if (jenis) {
        jenis.addEventListener("change", function () {
            renderFilterKategoriBarang();
            loadListMasterBarang();
        });
    }

    // FILTER KATEGORI
    if (kategori) {
        kategori.addEventListener("change", loadListMasterBarang);
    }

    // FILTER TIPE
    if (tipe) {
        tipe.addEventListener("change", loadListMasterBarang);
    }

    // FILTER STATUS
    if (status) {
        status.addEventListener("change", loadListMasterBarang);
    }

    // PENCARIAN BARANG
    if (search) {
        search.addEventListener("input", function () {
            clearTimeout(timerSearchMasterBarang);
            timerSearchMasterBarang = setTimeout(loadListMasterBarang, 350);
        });
    }

    loadFilterMasterBarang();
}

// =====================================================
// LOAD MASTER FILTER BARANG
// =====================================================
async function loadFilterMasterBarang() {
    try {
        const response = await fetch("/api/inventaris/master_barang/filter");

        if (!response.ok) {
            throw new Error("Gagal mengambil master filter barang.");
        }

        const result = await response.json();

        if (result.status !== "success") {
            throw new Error(result.message || "Gagal mengambil data filter.");
        }

        const data = result.data || {};

        dataFilterJenisBarang = data.jenis || [];
        dataFilterKategoriBarang = data.kategori || [];
        dataFilterTipeBarang = data.tipe || [];

        renderFilterJenisBarang();
        renderFilterKategoriBarang();
        renderFilterTipeBarang();

    } catch (error) {
        console.error("ERROR LOAD FILTER MASTER BARANG:", error);
    }
}

// =====================================================
// RENDER FILTER JENIS BARANG
// =====================================================
function renderFilterJenisBarang() {
    const select = document.getElementById("inv_filterJenis");
    if (!select) return;

    select.innerHTML = `<option value="">Semua Jenis</option>`;

    dataFilterJenisBarang.forEach(item => {
        const option = document.createElement("option");
        option.value = item.id;
        option.textContent = item.nama;
        select.appendChild(option);
    });
}

// =====================================================
// RENDER FILTER KATEGORI BARANG
// =====================================================
function renderFilterKategoriBarang() {
    const select = document.getElementById("inv_filterKategori");
    if (!select) return;

    const jenisId = document.getElementById("inv_filterJenis")?.value || "";

    const kategoriList = jenisId
        ? dataFilterKategoriBarang.filter(item =>
            String(item.jenis_id) === String(jenisId)
        )
        : dataFilterKategoriBarang;

    select.innerHTML = `<option value="">Semua Kategori</option>`;

    kategoriList.forEach(item => {
        const option = document.createElement("option");
        option.value = item.id;
        option.textContent = item.nama;
        select.appendChild(option);
    });
}

// =====================================================
// RENDER FILTER TIPE BARANG
// =====================================================
function renderFilterTipeBarang() {
    const select = document.getElementById("inv_filterTipe");
    if (!select) return;

    select.innerHTML = `<option value="">Semua Tipe</option>`;

    dataFilterTipeBarang.forEach(item => {
        const option = document.createElement("option");
        option.value = item.id;
        option.textContent = item.nama;
        select.appendChild(option);
    });
}

// =====================================================
// INISIALISASI LIST MASTER BARANG
// =====================================================
function initListMasterBarang() {
    loadListMasterBarang();
}

// =====================================================
// LOAD DATA MASTER BARANG
// =====================================================
async function loadListMasterBarang() {
    const tbody = document.getElementById("inv_listBarang");
    const empty = document.getElementById("inv_emptyState");

    if (!tbody) return;

    tbody.innerHTML = `
        <tr>
            <td colspan="13" class="text-center">Memuat data master barang...</td>
        </tr>
    `;

    if (empty) empty.style.display = "none";

    try {
        // AMBIL PARAMETER FILTER
        const jenis = document.getElementById("inv_filterJenis")?.value || "";
        const kategori = document.getElementById("inv_filterKategori")?.value || "";
        const tipe = document.getElementById("inv_filterTipe")?.value || "";
        const search = document.getElementById("inv_filterSearch")?.value.trim() || "";
        const status = document.getElementById("inv_filterStatus")?.value || "";

        // SUSUN PARAMETER API
        const params = new URLSearchParams();

        if (jenis) params.append("jenis_id", jenis);
        if (kategori) params.append("kategori_id", kategori);
        if (tipe) params.append("tipe_id", tipe);
        if (search) params.append("q", search);

        if (status === "true") {
            params.append("status", "aktif");
        } else if (status === "false") {
            params.append("status", "nonaktif");
        }

        // REQUEST API
        const response = await fetch(
            `/api/inventaris/master_barang/list?${params.toString()}`
        );

        if (!response.ok) {
            throw new Error("Gagal mengambil data master barang.");
        }

        const result = await response.json();

        if (result.status !== "success") {
            throw new Error(result.message || "Gagal mengambil data barang.");
        }

        renderListMasterBarang(result.data || []);

    } catch (error) {
        console.error("ERROR GET MASTER BARANG:", error);

        tbody.innerHTML = `
            <tr>
                <td colspan="13" class="text-center">
                    Gagal mengambil data master barang.
                </td>
            </tr>
        `;

        if (empty) empty.style.display = "none";
    }
}

// =====================================================
// RENDER LIST MASTER BARANG
// =====================================================
function renderListMasterBarang(data) {
    const tbody = document.getElementById("inv_listBarang");
    const empty = document.getElementById("inv_emptyState");

    if (!tbody) return;

    tbody.innerHTML = "";

    if (!data.length) {
        if (empty) empty.style.display = "block";
        return;
    }

    if (empty) empty.style.display = "none";

    data.forEach((item, index) => {
        const tr = document.createElement("tr");

        const statusLabel = item.status ? "Aktif" : "Nonaktif";
        const statusClass = item.status ? "aktif" : "nonaktif";
        const penyusutan = item.dapat_disusutkan ? "Ya" : "Tidak";

        const umurEkonomis = item.umur_ekonomis ||
            (item.umur_ekonomis_bulan
                ? `${item.umur_ekonomis_bulan} Bulan`
                : "-");

        // AKSI
        let aksi = `<span class="text-muted">-</span>`;

        // RENDER ROW
        tr.innerHTML = `
            <td class="text-center">${index + 1}</td>
            <td>${escapeHtmlMasterBarang(item.kode_barang)}</td>
            <td>${escapeHtmlMasterBarang(item.nama_barang)}</td>
            <td>${escapeHtmlMasterBarang(item.jenis || "-")}</td>
            <td>${escapeHtmlMasterBarang(item.kategori || "-")}</td>
            <td>${escapeHtmlMasterBarang(item.tipe || "-")}</td>
            <td>${escapeHtmlMasterBarang(item.satuan_besar || "-")}</td>
            <td>${escapeHtmlMasterBarang(item.satuan_kecil || "-")}</td>
            <td class="text-center">${formatKonversiMasterBarang(item.konversi_satuan)}</td>
            <td class="text-center">${penyusutan}</td>
            <td class="text-center">${escapeHtmlMasterBarang(umurEkonomis)}</td>
            <td>
                <span class="inv-status ${statusClass}">
                    ${statusLabel}
                </span>
            </td>
            <td class="text-center">
                <div class="aksi-container">${aksi}</div>
            </td>
        `;

        tbody.appendChild(tr);
    });
}

// =====================================================
// FORMAT KONVERSI SATUAN
// =====================================================
function formatKonversiMasterBarang(nilai) {
    return Number(nilai || 0).toLocaleString("id-ID", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 4
    });
}

// =====================================================
// ESCAPE HTML
// =====================================================
function escapeHtmlMasterBarang(value) {
    if (value === null || value === undefined) return "";

    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}
