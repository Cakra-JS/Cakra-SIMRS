document.addEventListener("DOMContentLoaded", function () {

    setDefaultTanggalGMT7();
   
    loadSupplierFilter();
    initEventHitungPembayaranSupplier();

    document.getElementById("btnFilter")
        ?.addEventListener("click", tampilkanTagihanSupplier);

    document.getElementById("btnResetFilter")
        ?.addEventListener("click", resetFilterTagihan);

    document.getElementById("filterPencarian")
        ?.addEventListener("input", filterTabelTagihan);

    document.getElementById("filterSupplier")
        ?.addEventListener("change", filterTabelTagihan);

    document.getElementById("filterUnitPenerimaan")
        ?.addEventListener("change", filterTabelTagihan);

    document.getElementById("filterStatusTagihan")
        ?.addEventListener("change", filterTabelTagihan);

    document.getElementById("btnSimpanPembayaran")
        ?.addEventListener("click", simpanPembayaranSupplier);

});

function formatNominalSupplier(value) {
    return "Rp " + Number(value || 0).toLocaleString("id-ID", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}
function setDefaultTanggalGMT7() {

    const sekarang = new Date();

    // Ambil tanggal berdasarkan zona waktu Indonesia
    const tanggalHariIni = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Jakarta",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).format(sekarang);

    // Default tanggal mulai dan selesai = hari ini
    document.getElementById("filterTanggalMulai").value = tanggalHariIni;
    document.getElementById("filterTanggalSelesai").value = tanggalHariIni;

    // Default tanggal pembayaran
    const tanggalPembayaran = document.getElementById("tanggalPembayaran");
    if (tanggalPembayaran) {
        tanggalPembayaran.value = tanggalHariIni;
    }

    // Default tanggal referensi
    const tanggalReferensi = document.getElementById("tanggalReferensi");
    if (tanggalReferensi) {
        tanggalReferensi.value = tanggalHariIni;
    }
}

// =====================================================
// LOAD MASTER SUPPLIER
// =====================================================
// =====================================================
// LOAD MASTER SUPPLIER
// =====================================================
async function loadSupplierFilter() {

    const select = document.getElementById("filterSupplier");

    if (!select) return;

    select.innerHTML = `
        <option value="">Memuat Supplier...</option>
    `;

    try {

        const response = await fetch(
            "/api/keuangan/pembayaran-supplier/supplier/list"
        );

        const result = await response.json();

        if (!response.ok || result.status !== "success") {
            throw new Error(
                result.message || "Gagal mengambil data supplier"
            );
        }

        select.innerHTML = `
            <option value="">Semua Supplier</option>
        `;

        (result.data || []).forEach(item => {

            const option = document.createElement("option");

            option.value = item.supplier_id;
            option.textContent = item.supplier_nama;

            select.appendChild(option);

        });

        console.log(
            "Master supplier berhasil dimuat:",
            result.data
        );

    } catch (error) {

        console.error("Gagal memuat supplier:", error);

        select.innerHTML = `
            <option value="">Gagal Memuat Supplier</option>
        `;

    }
}
// =====================================================
// VARIABEL DATA TAGIHAN SUPPLIER
// =====================================================

let DATA_TAGIHAN_SUPPLIER = [];





// =====================================================
// TAMPILKAN TAGIHAN SUPPLIER
// =====================================================
async function tampilkanTagihanSupplier() {

    const tanggalMulai = document.getElementById("filterTanggalMulai").value;
    const tanggalSelesai = document.getElementById("filterTanggalSelesai").value;

    const unit = document.getElementById("filterUnitPenerimaan").value;

    if (!tanggalMulai || !tanggalSelesai) {
        alert("Tanggal awal dan tanggal akhir wajib diisi.");
        return;
    }

    if (tanggalMulai > tanggalSelesai) {
        alert("Tanggal awal tidak boleh melebihi tanggal akhir.");
        return;
    }

    const tbody = document.getElementById("tbodyTagihanPenerimaan");

    tbody.innerHTML = `
        <tr>
            <td colspan="11" class="empty-state">
                Memuat data tagihan...
            </td>
        </tr>
    `;

    try {

        const params = new URLSearchParams({
            start: tanggalMulai,
            end: tanggalSelesai
        });

        // Filter unit opsional
        if (unit) {
            params.append("unit", unit);
        }

        const response = await fetch(
            `/api/keuangan/pembayaran-supplier/tagihan/list?${params.toString()}`
        );

        if (!response.ok) {
            throw new Error(`HTTP Error ${response.status}`);
        }

        const result = await response.json();

        if (result.status !== "success") {
            throw new Error(
                result.message || "Gagal mengambil data tagihan."
            );
        }

        // Simpan data tagihan
        DATA_TAGIHAN_SUPPLIER = result.data || [];

        // Dropdown supplier TIDAK diubah di sini
        // Master supplier tetap berasal dari supplier_mst

        // Tampilkan berdasarkan filter
        filterTabelTagihan();

    } catch (error) {

        console.error("Gagal memuat tagihan supplier:", error);

        DATA_TAGIHAN_SUPPLIER = [];

        tbody.innerHTML = `
            <tr>
                <td colspan="11" class="empty-state">
                    Gagal mengambil data tagihan.
                </td>
            </tr>
        `;

        document.getElementById("totalDataTagihan").textContent = "0 data";

        updateSummaryTagihan([]);

        alert("Gagal mengambil data tagihan supplier: " + error.message);
    }

}
// =====================================================
// RENDER AKSI TAGIHAN SUPPLIER
// =====================================================
function renderActionTagihanSupplier(item) {

    console.log("DATA TAGIHAN SUPPLIER:", item);

    if (!window.PERMISSIONS?.can_add) {
        return "";
    }

    return `
        <button
            type="button"
            class="btn-action"
            title="Detail Tagihan Supplier"
            onclick="detailTagihanSupplier(
                '${item.unit_penerimaan}',
                ${Number(item.penerimaan_id)}
            )">
            <img src="/static/icons/bayar.png" alt="Bayar">
        </button>
    `;
}
// =====================================================
// ISI FILTER SUPPLIER
// =====================================================

function isiFilterSupplier(data) {

    const select = document.getElementById("filterSupplier");

    const nilaiLama = select.value;

    const supplierMap = new Map();

    data.forEach(item => {

        if (item.supplier_id && item.supplier) {
            supplierMap.set(
                String(item.supplier_id),
                item.supplier
            );
        }

    });

    select.innerHTML = `
        <option value="">Semua Supplier</option>
    `;

    [...supplierMap.entries()]
        .sort((a, b) => a[1].localeCompare(b[1], "id"))
        .forEach(([id, nama]) => {

            const option = document.createElement("option");

            option.value = id;
            option.textContent = nama;

            select.appendChild(option);

        });

    // Pertahankan pilihan supplier sebelumnya jika masih tersedia
    if (supplierMap.has(nilaiLama)) {
        select.value = nilaiLama;
    }

}


// =====================================================
// FILTER TABEL TAGIHAN
// =====================================================
function filterTabelTagihan() {

    const pencarian = document
        .getElementById("filterPencarian")
        .value.trim()
        .toLowerCase();

    const supplierId = document.getElementById("filterSupplier").value;

    const status = document.getElementById("filterStatusTagihan").value;

    const unit = document.getElementById("filterUnitPenerimaan").value;

    let data = [...DATA_TAGIHAN_SUPPLIER];

    // =========================================
    // FILTER PENCARIAN
    // =========================================
    if (pencarian) {

        data = data.filter(item => {

            const teks = [
                item.nomor_penerimaan,
                item.nomor_faktur,
                item.supplier,
                item.unit_penerimaan
            ].join(" ").toLowerCase();

            return teks.includes(pencarian);

        });

    }

    // =========================================
    // FILTER SUPPLIER
    // =========================================
    if (supplierId) {

        data = data.filter(item =>
            String(item.supplier_id) === String(supplierId)
        );

    }

    // =========================================
    // FILTER UNIT PENERIMAAN
    // =========================================
    if (unit) {

        data = data.filter(item =>
            String(item.unit_penerimaan || "").toUpperCase() === unit.toUpperCase()
        );

    }

    // =========================================
    // FILTER STATUS TAGIHAN
    // SEMENTARA: BELUM ADA TABEL PEMBAYARAN
    // =========================================
    if (status) {

        if (status === "BELUM_DIBAYAR") {
            // Semua tagihan dianggap belum dibayar sementara
        } else {
            data = [];
        }

    }
    // =========================================
    // RENDER TABEL TAGIHAN
    // =========================================
    renderTagihanSupplier(data);

}



// =====================================================
// RENDER TABEL TAGIHAN PENERIMAAN
// =====================================================

function renderTagihanSupplier(data) {
    const tbody = document.getElementById("tbodyTagihanPenerimaan");

    document.getElementById("totalDataTagihan").textContent = `${data.length} data`;

    if (!data.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="11" class="empty-state">
                    Tidak ada data tagihan sesuai filter.
                </td>
            </tr>
        `;
        updateSummaryTagihan([]);
        return;
    }

    tbody.innerHTML = data.map((item, index) => {
        const totalTagihan = Number(item.total_nilai || 0);
        const sudahDibayar = Number(item.total_dibayarkan || 0);
        const sisaTagihan = Math.max(0, totalTagihan - sudahDibayar);

        let statusPembayaran = "Belum Dibayar";

        if (sudahDibayar > 0 && sisaTagihan > 0) {
            statusPembayaran = "Belum Lunas";
        } else if (sisaTagihan === 0 && sudahDibayar > 0) {
            statusPembayaran = "Lunas";
        }

        const statusClass = {
            "Belum Dibayar": "status-belum-dibayar",
            "Belum Lunas": "status-belum-lunas",
            "Lunas": "status-lunas"
        }[statusPembayaran] || "status-belum-dibayar";

        const unit = String(item.unit_penerimaan || "-").toUpperCase();

        const namaUnit = {
            FARMASI: "Gudang Farmasi",
            INVENTARIS: "Gudang Inventaris",
            GIZI: "Gizi",
            BANK_DARAH: "Bank Darah"
        }[unit] || unit;

        return `
            <tr>
                <td>${index + 1}</td>
                <td>${escapeHTML(namaUnit)}</td>
                <td>${escapeHTML(item.tanggal_terima || "-")}</td>
                <td>${escapeHTML(item.nomor_penerimaan || "-")}</td>
                <td>${escapeHTML(item.nomor_faktur || "-")}</td>
                <td>${escapeHTML(item.supplier || "-")}</td>
                <td class="text-right">${formatNominalSupplier(totalTagihan)}</td>
                <td class="text-right">${formatNominalSupplier(sudahDibayar)}</td>
                <td class="text-right">${formatNominalSupplier(sisaTagihan)}</td>
                <td>
                    <span class="status-badge ${statusClass}">
                        ${statusPembayaran}
                    </span>
                </td>
                <td class="text-center">
                    ${renderActionTagihanSupplier(item)}
                </td>
            </tr>
        `;
    }).join("");

    updateSummaryTagihan(data);
}




// =====================================================
// UPDATE RINGKASAN TAGIHAN
// =====================================================


function updateSummaryTagihan(data) {

    const totalHutang = data.reduce(
        (total, item) => total + Number(item.total_nilai || 0),
        0
    );

    const totalDibayar = data.reduce(
        (total, item) => total + Number(item.total_dibayarkan || 0),
        0
    );

    const sisaHutang = data.reduce(
        (total, item) => total + Math.max(
            0,
            Number(item.total_nilai || 0) -
            Number(item.total_dibayarkan || 0)
        ),
        0
    );

    document.getElementById("summaryTotalHutang").textContent =
        formatNominalSupplier(totalHutang);

    document.getElementById("summaryTotalDibayar").textContent =
        formatNominalSupplier(totalDibayar);

    document.getElementById("summarySisaHutang").textContent =
        formatNominalSupplier(sisaHutang);

    document.getElementById("summaryPembayaranPeriode").textContent =
        formatNominalSupplier(0);

}



// =====================================================
// RESET FILTER TAGIHAN
// =====================================================

function resetFilterTagihan() {

    setDefaultTanggalGMT7();

    document.getElementById("filterPencarian").value = "";

    document.getElementById("filterSupplier").value = "";

    document.getElementById("filterStatus").value = "";

    document.getElementById("filterUnitPenerimaan").value = "";

    document.getElementById("filterStatusTagihan").value = "";

    // Reset tidak otomatis mengambil data
    kosongkanTabelTagihan();

}

function aturFormPembayaranSupplier(isLunas) {

    const modal = document.getElementById("modalDetailTagihanSupplier");

    if (!modal) return;

    // Disable seluruh input pembayaran
    modal.querySelectorAll("input, select, textarea").forEach(el => {
        el.disabled = isLunas;
    });

    // Tombol tambah metode pembayaran
    const btnTambah = modal.querySelector(
        "#btnTambahMetodePembayaran"
    );

    if (btnTambah) {
        btnTambah.disabled = isLunas;
    }

    // Tombol simpan pembayaran
    const btnSimpan = modal.querySelector(
        "#btnSimpanPembayaran"
    );

    if (btnSimpan) {
        btnSimpan.style.display = isLunas ? "none" : "";
    }

}
// =====================================================
// DETAIL TAGIHAN SUPPLIER
// =====================================================
async function detailTagihanSupplier(unitPenerimaan, penerimaanId) {
    const modal = document.getElementById("modalDetailTagihanSupplier");
    const tbody = document.getElementById("tbodyDetailBarangSupplier");
    if (!modal || !tbody) return;

    const unitAsli = String(unitPenerimaan || "").toUpperCase().trim();
    const unit = unitAsli === "APOTEK" ? "FARMASI" : unitAsli;
    const id = Number(penerimaanId);

    if (!["FARMASI", "INVENTARIS", "GIZI", "BANK_DARAH"].includes(unit) || !id || id <= 0) {
        Swal.fire({
            icon: "warning",
            title: "Perhatian",
            text: "Unit atau ID penerimaan tidak valid."
        });
        return;
    }

    window.PEMBAYARAN_SUPPLIER_AKTIF = {
        unit_penerimaan: unit,
        penerimaan_id: id
    };

    tbody.innerHTML = `
        <tr>
            <td colspan="11" class="empty-state">Memuat detail penerimaan...</td>
        </tr>
    `;

    modal.style.display = "flex";
    modal.setAttribute("aria-hidden", "false");

    try {
        // AMBIL DETAIL TAGIHAN
        const response = await fetch(
            `/api/keuangan/pembayaran-supplier/tagihan/detail/${encodeURIComponent(unit)}/${id}`
        );
        const result = await response.json();

        if (!response.ok || result.status !== "success") {
            throw new Error(result.message || "Gagal mengambil detail tagihan supplier.");
        }

        const header = result.header || {};
        const summary = result.summary || {};
        const data = result.data || [];

        // SIMPAN NILAI ASLI DARI DATABASE
        window.TOTAL_NILAI_TAGIHAN_SUPPLIER = Number(summary.total_nilai || 0);

        // LOAD METODE DAN HISTORY PEMBAYARAN
        await loadMetodePembayaranSupplier();
        await loadHistoryPembayaranSupplier(unit, id);

        // CEK STATUS LUNAS
        const totalTagihan = Number(summary.total_nilai || 0);
        const totalDibayar = Number(window.TOTAL_PEMBAYARAN_SEBELUMNYA_SUPPLIER || 0);
        const isLunas = totalTagihan > 0 && totalDibayar >= totalTagihan;

        aturFormPembayaranSupplier(isLunas);

        // HEADER INFORMASI PENERIMAAN
        document.getElementById("detailTagihanUnit").textContent =
            unitAsli === "APOTEK" ? "APOTEK" : (header.unit_penerimaan || unit);

        document.getElementById("detailTagihanNomor").textContent = header.nomor_penerimaan || "-";
        document.getElementById("detailTagihanTanggal").textContent = header.tanggal_terima || "-";
        document.getElementById("detailTagihanFaktur").textContent = header.nomor_faktur || "-";
        document.getElementById("detailTagihanSupplier").textContent = header.supplier || "-";

        // INFORMASI PENERIMA
        const namaPenerima = document.getElementById("namaPenerima");
        const alamatPenerima = document.getElementById("alamatPenerima");
        const untukPembayaran = document.getElementById("untukPembayaran");

        if (namaPenerima) {
            namaPenerima.value = header.supplier || "";
            namaPenerima.disabled = true;
        }

        if (alamatPenerima) {
            alamatPenerima.value = "";
            alamatPenerima.disabled = true;
        }

        if (untukPembayaran) {
            untukPembayaran.disabled = false;
        }

        document.getElementById("detailTagihanKeterangan").textContent = header.keterangan || "-";
        document.getElementById("detailTagihanJumlahItem").textContent = summary.jumlah_item || 0;

        // RENDER DETAIL BARANG
        if (!data.length) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="11" class="empty-state">Tidak ada detail barang.</td>
                </tr>
            `;
        } else {
            tbody.innerHTML = data.map((item, index) => {
                const kodeBarang = item.kode_obat || item.kode_barang || "-";
                const namaBarang = item.nama_obat || item.nama_barang || "-";
                const qty = Number(item.qty_masuk ?? item.qty_besar ?? 0);
                const harga = Number(item.harga_satuan ?? item.harga_besar ?? item.harga ?? 0);

                return `
                    <tr>
                        <td>${index + 1}</td>
                        <td>${escapeHTML(kodeBarang)}</td>
                        <td>${escapeHTML(namaBarang)}</td>
                        <td>${escapeHTML(item.nomor_batch || "-")}</td>
                        <td>${escapeHTML(item.exp_date || "-")}</td>
                        <td class="text-right">${qty}</td>
                        <td class="text-right">${formatNominalSupplier(harga)}</td>
                        <td class="text-right">${formatNominalSupplier(item.diskon_rp)}</td>
                        <td class="text-right">${formatNominalSupplier(item.ppn_rp)}</td>
                        <td class="text-right">${formatNominalSupplier(item.pph_rp)}</td>
                        <td class="text-right">${formatNominalSupplier(item.sub_total ?? item.subtotal)}</td>
                    </tr>
                `;
            }).join("");
        }

        // HITUNG TOTAL RINCIAN BARANG
        const totalHarga = data.reduce((total, item) => {
            const harga = Number(item.harga_satuan ?? item.harga_besar ?? item.harga ?? 0);
            const qty = Number(item.qty_masuk ?? item.qty_besar ?? 0);
            return total + (harga * qty);
        }, 0);

        const totalDiskon = data.reduce((total, item) => total + Number(item.diskon_rp || 0), 0);
        const totalPPN = data.reduce((total, item) => total + Number(item.ppn_rp || 0), 0);
        const totalPPh = data.reduce((total, item) => total + Number(item.pph_rp || 0), 0);

        // RINGKASAN TAGIHAN
        document.getElementById("detailTagihanTotalItem").textContent = summary.jumlah_item || 0;
        document.getElementById("detailTagihanTotalQty").textContent = Number(summary.total_qty || 0);
        document.getElementById("detailTagihanTotalHarga").textContent = formatNominalSupplier(totalHarga);
        document.getElementById("detailTagihanTotalDiskon").textContent = formatNominalSupplier(totalDiskon);
        document.getElementById("detailTagihanTotalPPN").textContent = formatNominalSupplier(totalPPN);
        document.getElementById("detailTagihanTotalPPh").textContent = formatNominalSupplier(totalPPh);
        document.getElementById("detailTagihanTotalNilai").textContent = formatNominalSupplier(summary.total_nilai || 0);

        // HITUNG ULANG RINGKASAN PEMBAYARAN
        initEventHitungPembayaranSupplier();
        hitungRingkasanPembayaranSupplier();

    } catch (error) {
        console.error("Gagal mengambil detail tagihan:", error);

        tbody.innerHTML = `
            <tr>
                <td colspan="11" class="empty-state">Gagal memuat detail tagihan.</td>
            </tr>
        `;

        Swal.fire({
            icon: "error",
            title: "Gagal",
            text: error.message
        });
    }
}

async function loadMetodePembayaranSupplier() {

    const container = document.getElementById(
        "containerDetailMetodePembayaran"
    );

    if (!container) return;

    container.innerHTML = `
        <div class="empty-state">
            Memuat metode pembayaran...
        </div>
    `;

    try {

        const response = await fetch(
            "/api/keuangan/pembayaran-supplier/metode-pembayaran"
        );

        const result = await response.json();

        if (!response.ok || result.status !== "success") {
            throw new Error(
                result.message || "Gagal mengambil metode pembayaran."
            );
        }

        window.MASTER_METODE_PEMBAYARAN_SUPPLIER =
            result.data || [];

        if (!result.data || !result.data.length) {
            container.innerHTML = `
                <div class="empty-state">
                    Belum ada metode pembayaran aktif.
                </div>
            `;
            return;
        }

        renderMetodePembayaranSupplier(result.data);

    } catch (error) {

        console.error("Gagal memuat metode pembayaran:", error);

        container.innerHTML = `
            <div class="empty-state">
                Gagal memuat metode pembayaran.
            </div>
        `;

        Swal.fire({
            icon: "error",
            title: "Gagal",
            text: error.message
        });

    }
}


function renderMetodePembayaranSupplier(data) {

    const container = document.getElementById(
        "containerDetailMetodePembayaran"
    );

    if (!container) return;

    // Simpan master metode pembayaran
    window.MASTER_METODE_PEMBAYARAN_SUPPLIER = data || [];

    // Tampilkan satu baris pertama
    container.innerHTML = "";

    tambahBarisMetodePembayaranSupplier();

    // Event perubahan metode pembayaran
    container.onchange = function (e) {

        if (e.target.name !== "cara_bayar_keluar_id") return;

        const row = e.target.closest(".payment-method-item");
        if (!row) return;

        const metodeId = Number(e.target.value);

        const metode = window.MASTER_METODE_PEMBAYARAN_SUPPLIER.find(
            item => Number(item.cara_bayar_keluar_id) === metodeId
        );

        const selectChannel = row.querySelector(
            '[name="cara_bayar_keluar_detail_id"]'
        );

        if (!selectChannel) return;

        const detail = metode ? metode.detail || [] : [];

        selectChannel.innerHTML = `
            <option value="">Pilih Channel</option>
            ${detail.map(item => `
                <option value="${item.cara_bayar_keluar_detail_id}">
                    ${escapeHTML(item.nama)}
                </option>
            `).join("")}
        `;
        selectChannel.disabled = detail.length === 0;
    };

    // Tombol tambah metode pembayaran
    const btnTambah = document.getElementById(
        "btnTambahMetodePembayaran"
    );

    if (btnTambah) {

        btnTambah.onclick = function () {
            tambahBarisMetodePembayaranSupplier();
        };

    }
}


// =====================================================
// TAMBAH BARIS METODE PEMBAYARAN
// =====================================================
function tambahBarisMetodePembayaranSupplier() {

    const container = document.getElementById(
        "containerDetailMetodePembayaran"
    );

    if (!container) return;

    const data = window.MASTER_METODE_PEMBAYARAN_SUPPLIER || [];

    const optionsMetode = data.map(metode => `
        <option value="${metode.cara_bayar_keluar_id}">
            ${escapeHTML(metode.nama)}
        </option>
    `).join("");

    const row = document.createElement("div");

    row.className = "payment-method-item";

    row.innerHTML = `
        <!-- METODE PEMBAYARAN -->
        <div class="form-group">
            <label>Metode Pembayaran</label>

            <select
                class="form-control"
                name="cara_bayar_keluar_id">

                <option value="">Pilih Metode Pembayaran</option>
                ${optionsMetode}

            </select>
        </div>

        <!-- CHANNEL PEMBAYARAN -->
        <div class="form-group">
            <label>Channel Pembayaran</label>

            <select
                class="form-control"
                name="cara_bayar_keluar_detail_id"
                disabled>

                <option value="">Pilih Channel</option>

            </select>
        </div>

        <!-- JUMLAH PEMBAYARAN -->
        <div class="form-group">
            <label>Jumlah Pembayaran</label>

            <input
                type="text"
                inputmode="decimal"
                class="form-control"
                name="jumlah"
                placeholder="Masukkan jumlah pembayaran"
                value="0,00">
        </div>
    `;

    container.appendChild(row);

    // Hitung ulang ringkasan pembayaran
    hitungRingkasanPembayaranSupplier();
}


// =====================================================
// TUTUP MODAL DETAIL TAGIHAN SUPPLIER
// =====================================================

function tutupModalDetailTagihanSupplier() {

    const modal = document.getElementById("modalDetailTagihanSupplier");

    if (!modal) return;

    modal.style.display = "none";
    modal.setAttribute("aria-hidden", "true");

}

// =====================================================
// HELPER FORMAT
// =====================================================

function formatRupiah(value) {
    return new Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: "IDR",
        minimumFractionDigits: 0,
        maximumFractionDigits: 0
    }).format(Number(value) || 0);
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

async function loadHistoryPembayaranSupplier(unitPenerimaan, penerimaanId) {
    const section = document.getElementById("sectionHistoryPembayaranSupplier");
    const container = document.getElementById("containerHistoryPembayaranSupplier");
    if (!section || !container) return;

    // RESET HISTORY
    section.style.display = "none";
    container.innerHTML = "";
    window.TOTAL_PEMBAYARAN_SEBELUMNYA_SUPPLIER = 0;

    try {
        // AMBIL HISTORY PEMBAYARAN
        const unit = String(unitPenerimaan || "").toUpperCase().trim();
        const id = Number(penerimaanId);

        if (!["FARMASI", "INVENTARIS", "GIZI", "BANK_DARAH"].includes(unit) || !id || id <= 0) {
            throw new Error("Unit atau ID penerimaan tidak valid.");
        }

        const response = await fetch(
            `/api/keuangan/pembayaran-supplier/history/${encodeURIComponent(unit)}/${id}`
        );
        const result = await response.json();

        if (!response.ok || result.status !== "success") {
            throw new Error(result.message || "Gagal mengambil history pembayaran supplier.");
        }

        const data = result.data || [];

        // JIKA BELUM ADA HISTORY
        if (!data.length) {
            section.style.display = "none";
            return;
        }

        // TOTAL PEMBAYARAN SEBELUMNYA
        const totalPembayaranSebelumnya = Number(result.total_pembayaran_sebelumnya || 0);
        window.TOTAL_PEMBAYARAN_SEBELUMNYA_SUPPLIER = totalPembayaranSebelumnya;

        // RENDER HISTORY
        container.innerHTML = `
            <div class="table-responsive">
                <table class="table table-bordered table-sm">
                    <thead>
                        <tr>
                            <th>No</th>
                            <th>No. Penyetoran</th>
                            <th>Tanggal Pembayaran</th>
                            <th>Metode Pembayaran</th>
                            <th class="text-right">Jumlah Dibayar</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${data.map((item, index) => {
                            const detail = item.detail || [];

                            if (!detail.length) {
                                return `
                                    <tr>
                                        <td>${index + 1}</td>
                                        <td>${escapeHTML(item.nomor_penyetoran || "-")}</td>
                                        <td>${escapeHTML(item.tanggal_pembayaran || "-")}</td>
                                        <td>-</td>
                                        <td class="text-right">${formatNominalSupplier(item.total_dibayarkan || 0)}</td>
                                    </tr>
                                `;
                            }

                            return detail.map((metode, detailIndex) => `
                                <tr>
                                    ${detailIndex === 0 ? `
                                        <td rowspan="${detail.length}">${index + 1}</td>
                                        <td rowspan="${detail.length}">${escapeHTML(item.nomor_penyetoran || "-")}</td>
                                        <td rowspan="${detail.length}">${escapeHTML(item.tanggal_pembayaran || "-")}</td>
                                    ` : ""}
                                    <td>
                                        ${escapeHTML(metode.metode_pembayaran || "-")}
                                        ${metode.channel_pembayaran ? ` - ${escapeHTML(metode.channel_pembayaran)}` : ""}
                                    </td>
                                    <td class="text-right">${formatNominalSupplier(metode.jumlah || 0)}</td>
                                </tr>
                            `).join("");
                        }).join("")}
                    </tbody>
                    <tfoot>
                        <tr>
                            <th colspan="4" class="text-right">Total Pembayaran Sebelumnya</th>
                            <th class="text-right">${formatNominalSupplier(totalPembayaranSebelumnya)}</th>
                        </tr>
                    </tfoot>
                </table>
            </div>
        `;

        // TAMPILKAN HISTORY
        section.style.display = "block";

    } catch (error) {
        console.error("Gagal mengambil history pembayaran supplier:", error);
        section.style.display = "none";

        Swal.fire({
            icon: "error",
            title: "Gagal",
            text: error.message
        });
    }
}



function hitungRingkasanPembayaranSupplier() {

    // =========================================
    // HELPER KONVERSI ANGKA
    // =========================================

    function parseNominal(value) {

        if (value === null || value === undefined || value === "") {
            return 0;
        }

        let angka = String(value)
            .replace(/Rp/gi, "")
            .replace(/\s/g, "")
            .replace(/[^\d,.-]/g, "");

        // Format Indonesia: 57.720,00
        if (angka.includes(",")) {
            angka = angka
                .replace(/\./g, "")
                .replace(",", ".");
        } else {
            angka = angka.replace(/\./g, "");
        }

        const hasil = Number(angka);

        return Number.isFinite(hasil) ? hasil : 0;
    }

    // =========================================
    // HELPER FORMAT ANGKA
    // =========================================

    function formatNominal(value) {
        return Number(value || 0).toLocaleString("id-ID", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    }

    // =========================================
    // AMBIL ELEMENT
    // =========================================

    const elTotalKeseluruhan =
        document.getElementById("totalKeseluruhan");

    const elTotalUangMuka =
        document.getElementById("totalUangMuka");

    const elTotalTagihan =
        document.getElementById("totalTagihanPembayaran");

    const elPembulatan =
        document.getElementById("jumlahPembulatan");

    const elJumlahPembayaran =
        document.getElementById("jumlahPembayaran");

    const elAdministrasi =
        document.getElementById("biayaAdministrasi");

    const elOngkosKirim =
        document.getElementById("biayaOngkosKirim");

    const elSisaTagihan =
        document.getElementById("totalSisaTagihan");

    if (
        !elTotalKeseluruhan ||
        !elTotalUangMuka ||
        !elTotalTagihan ||
        !elPembulatan ||
        !elJumlahPembayaran ||
        !elAdministrasi ||
        !elOngkosKirim ||
        !elSisaTagihan
    ) {
        return;
    }

    // =========================================
    // 1. TOTAL KESELURUHAN
    // Ambil dari ringkasan penerimaan
    // =========================================

    const totalKeseluruhan = Number(
        window.TOTAL_NILAI_TAGIHAN_SUPPLIER || 0
    );

    // =========================================
    // 2. TOTAL UANG MUKA
    // Sementara belum digunakan
    // =========================================

    const totalUangMuka = 0;

    // =========================================
    // 3. TOTAL PEMBAYARAN SEBELUMNYA
    // Dari API history
    // =========================================

    const pembayaranSebelumnya = Number(
        window.TOTAL_PEMBAYARAN_SEBELUMNYA_SUPPLIER || 0
    );

    // =========================================
    // 4. TOTAL TAGIHAN
    // =========================================

    const totalTagihan =
        totalKeseluruhan -
        totalUangMuka -
        pembayaranSebelumnya;

    // =========================================
    // 5. JUMLAH PEMBULATAN
    // =========================================

    const jumlahPembulatan = parseNominal(
        elPembulatan.value
    );

    // =========================================
    // 6. TOTAL PEMBAYARAN SAAT INI
    // Jumlah semua metode pembayaran
    // =========================================

    const inputJumlah = document.querySelectorAll(
        '#containerDetailMetodePembayaran input[name="jumlah"]'
    );

    let totalDibayarkan = 0;

    inputJumlah.forEach(input => {
        totalDibayarkan += parseNominal(input.value);
    });

    // =========================================
    // 7. BIAYA ADMINISTRASI
    // =========================================

    const biayaAdministrasi = parseNominal(
        elAdministrasi.value
    );

    // =========================================
    // 8. BIAYA ONGKOS KIRIM
    // =========================================

    const biayaOngkosKirim = parseNominal(
        elOngkosKirim.value
    );

    // =========================================
    // 9. TOTAL SISA TAGIHAN
    // =========================================

    const totalSisaTagihan =
        totalTagihan +
        jumlahPembulatan +
        biayaAdministrasi +
        biayaOngkosKirim -
        totalDibayarkan;

    // =========================================
    // 10. TAMPILKAN HASIL
    // =========================================

    elTotalKeseluruhan.value =
        formatNominal(totalKeseluruhan);

    elTotalUangMuka.value =
        formatNominal(totalUangMuka);

    elTotalTagihan.value =
        formatNominal(totalTagihan);

    elJumlahPembayaran.value =
        formatNominal(totalDibayarkan);

    elSisaTagihan.value =
        formatNominal(totalSisaTagihan);

}


// =====================================================
// EVENT HITUNG OTOMATIS PEMBAYARAN SUPPLIER
// =====================================================

function initEventHitungPembayaranSupplier() {

    const form = document.getElementById(
        "formPembayaranSupplier"
    );

    if (!form || form.dataset.hitungInitialized === "true") {
        return;
    }

    form.dataset.hitungInitialized = "true";

    form.addEventListener("input", function(e) {

        if (
            e.target.name === "jumlah" ||
            [
                "jumlahPembulatan",
                "biayaAdministrasi",
                "biayaOngkosKirim"
            ].includes(e.target.id)
        ) {
            hitungRingkasanPembayaranSupplier();
        }

    });

}


function parseNominalSupplier(value) {

    if (value === null || value === undefined || value === "") {
        return 0;
    }

    let angka = String(value)
        .replace(/Rp/gi, "")
        .replace(/\s/g, "")
        .replace(/[^0-9,.-]/g, "");

    if (angka.includes(",")) {
        angka = angka
            .replace(/\./g, "")
            .replace(",", ".");
    } else {
        angka = angka.replace(/\./g, "");
    }

    const hasil = Number(angka);

    return Number.isFinite(hasil) ? hasil : 0;
}

// =====================================================
// SIMPAN PEMBAYARAN SUPPLIER
// =====================================================
async function simpanPembayaranSupplier() {
    const btnSimpan = document.getElementById("btnSimpanPembayaran");
    const context = window.PEMBAYARAN_SUPPLIER_AKTIF;

    if (!context || !context.penerimaan_id) {
        Swal.fire({
            icon: "warning",
            title: "Perhatian",
            text: "Data penerimaan belum dipilih."
        });
        return;
    }

    // =================================================
    // 1. AMBIL DATA HEADER
    // =================================================
    const tanggalPembayaran = document.getElementById("tanggalPembayaran").value;

    if (!tanggalPembayaran) {
        Swal.fire({
            icon: "warning",
            title: "Perhatian",
            text: "Tanggal pembayaran wajib diisi."
        });
        return;
    }

    // =================================================
    // 2. AMBIL DETAIL METODE PEMBAYARAN
    // =================================================
    const rows = document.querySelectorAll("#containerDetailMetodePembayaran .payment-method-item");
    const metode = [];

    for (const row of rows) {
        const caraBayarId = row.querySelector('[name="cara_bayar_keluar_id"]')?.value;
        const channelId = row.querySelector('[name="cara_bayar_keluar_detail_id"]')?.value;
        const jumlah = parseNominalSupplier(row.querySelector('[name="jumlah"]')?.value);

        if (!caraBayarId || !channelId) {
            Swal.fire({
                icon: "warning",
                title: "Perhatian",
                text: "Metode dan channel pembayaran wajib dipilih."
            });
            return;
        }

        if (jumlah <= 0) {
            Swal.fire({
                icon: "warning",
                title: "Perhatian",
                text: "Nominal pembayaran harus lebih dari nol."
            });
            return;
        }

        metode.push({
            cara_bayar_keluar_id: Number(caraBayarId),
            cara_bayar_keluar_detail_id: Number(channelId),
            jumlah: jumlah
        });
    }

    if (!metode.length) {
        Swal.fire({
            icon: "warning",
            title: "Perhatian",
            text: "Tambahkan minimal satu metode pembayaran."
        });
        return;
    }

    // =================================================
    // 3. AMBIL RINGKASAN PEMBAYARAN
    // =================================================
    const totalUangMuka = parseNominalSupplier(
        document.getElementById("totalUangMuka").value
    );
    const jumlahPembulatan = parseNominalSupplier(
        document.getElementById("jumlahPembulatan").value
    );
    const biayaAdministrasi = parseNominalSupplier(
        document.getElementById("biayaAdministrasi").value
    );
    const biayaOngkosKirim = parseNominalSupplier(
        document.getElementById("biayaOngkosKirim").value
    );

    // =================================================
    // 4. AMBIL INFORMASI PENERIMA
    // =================================================
    const namaPenerima = document.getElementById("namaPenerima").value.trim();
    const alamatPenerima = document.getElementById("alamatPenerima").value.trim();
    const untukPembayaran = document.getElementById("untukPembayaran").value.trim();
    const keterangan = document.getElementById("keteranganPembayaran").value.trim();

    // =================================================
    // 5. SUSUN PAYLOAD
    // NOMOR PEMBAYARAN DIBUAT OLEH TRIGGER DATABASE
    // =================================================
    const payload = {
        tanggal_pembayaran: tanggalPembayaran,
        unit_penerimaan: context.unit_penerimaan,
        penerimaan_id: Number(context.penerimaan_id),
        total_uang_muka: totalUangMuka,
        jumlah_pembulatan: jumlahPembulatan,
        biaya_administrasi: biayaAdministrasi,
        biaya_ongkos_kirim: biayaOngkosKirim,
        nama_penerima: namaPenerima,
        alamat_penerima: alamatPenerima,
        untuk_pembayaran: untukPembayaran,
        keterangan: keterangan,
        metode: metode
    };

    // =================================================
    // 6. KONFIRMASI SIMPAN
    // =================================================
    const konfirmasi = await Swal.fire({
        icon: "question",
        title: "Simpan Pembayaran?",
        text: "Pastikan seluruh rincian pembayaran sudah benar.",
        showCancelButton: true,
        confirmButtonText: "Ya, Simpan",
        cancelButtonText: "Batal"
    });

    if (!konfirmasi.isConfirmed) return;

    // =================================================
    // 7. KIRIM KE API
    // =================================================
    try {
        btnSimpan.disabled = true;
        btnSimpan.textContent = "Menyimpan...";

        const response = await fetch(
            "/api/keuangan/pembayaran-supplier/simpan",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(payload)
            }
        );

        const result = await response.json();

        if (!response.ok || result.status !== "success") {
            throw new Error(result.message || "Gagal menyimpan pembayaran supplier.");
        }

        // =================================================
        // 8. BERHASIL
        // =================================================
        const nomorPembayaran = result.data?.nomor_pembayaran || "-";

        await Swal.fire({
            icon: "success",
            title: "Berhasil",
            html: `
                Pembayaran supplier berhasil disimpan.
                <br><br>
                <strong>Nomor Pembayaran:</strong>
                ${escapeHTML(nomorPembayaran)}
            `,
            confirmButtonText: "OK"
        });

        tutupModalDetailTagihanSupplier();

        // MUAT ULANG DAFTAR TAGIHAN
        await tampilkanTagihanSupplier();

        // HAPUS KONTEKS PENERIMAAN AKTIF
        window.PEMBAYARAN_SUPPLIER_AKTIF = null;

    } catch (error) {
        console.error("Gagal menyimpan pembayaran supplier:", error);

        Swal.fire({
            icon: "error",
            title: "Gagal",
            text: error.message
        });

    } finally {
        btnSimpan.disabled = false;
        btnSimpan.textContent = "Simpan Pembayaran";
    }
}