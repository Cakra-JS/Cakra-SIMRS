document.addEventListener("DOMContentLoaded", function () {
    initTanggalFilterPemakaian();
    initTanggalPemakaian();
    initModalPemakaian();
    initTambahBarangPemakaian();
    initSimpanPemakaian();
    initFilterDaftarPemakaian();
    initEventRuanganPemakaian();
    loadRuanganPemakaian();
    loadDaftarPemakaian();
});

let dataDetailPemakaian = [];
let indexAutocompletePemakaian = -1;
let timerFilterPemakaian = null;

function todayLocalPemakaian() {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
}

function initTanggalFilterPemakaian() {
    const start = document.getElementById("invPemakaian_filterTanggalMulai");
    const end = document.getElementById("invPemakaian_filterTanggalSelesai");
    if (start && !start.value) start.value = todayLocalPemakaian();
    if (end && !end.value) end.value = todayLocalPemakaian();
}

function initTanggalPemakaian() {
    const el = document.getElementById("invPemakaian_tanggalTransaksi");
    if (!el) return;
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");
    const hh = String(now.getHours()).padStart(2, "0");
    const mi = String(now.getMinutes()).padStart(2, "0");
    el.value = `${yyyy}-${mm}-${dd}T${hh}:${mi}`;
}

function formatAngkaPemakaian(value) {
    return Number(value || 0).toLocaleString("id-ID", { maximumFractionDigits: 4 });
}

function escapePemakaianHTML(value) {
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

function formatTanggalPemakaian(value) {
    if (!value) return "-";
    const raw = String(value).trim();
    const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
    if (match) {
        const [, tahun, bulan, hari, jam, menit] = match;
        return jam ? `${hari}/${bulan}/${tahun} ${jam}:${menit}` : `${hari}/${bulan}/${tahun}`;
    }
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return "-";
    return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function tampilkanPesanPemakaian(icon, title, text) {
    if (typeof Swal !== "undefined") {
        return Swal.fire({
            icon,
            title,
            text,
            confirmButtonColor: "#084772"
        });
    }
    alert(`${title}\n${text}`);
}

async function loadRuanganPemakaian() {
    const select = document.getElementById("invPemakaian_ruangan");
    if (!select) return;
    select.innerHTML = '<option value="">Memuat ruangan...</option>';
    try {
        const response = await fetch("/api/inventaris/pemakaian_barang/ruangan/list", {
            headers: { "Accept": "application/json" }
        });
        const result = await response.json();
        if (!response.ok || result.status !== "success") {
            throw new Error(result.message || "Gagal mengambil daftar ruangan.");
        }
        select.innerHTML = '<option value="">Pilih ruangan</option>';
        (result.data || []).forEach(function (item) {
            const option = document.createElement("option");
            option.value = item.ruangan_id;
            option.textContent = item.ruangan_nama;
            select.appendChild(option);
        });
        updateRingkasanPemakaian();
    } catch (error) {
        console.error("ERROR LOAD RUANGAN PEMAKAIAN:", error);
        select.innerHTML = '<option value="">Gagal memuat ruangan</option>';
        tampilkanPesanPemakaian("error", "Gagal Memuat Ruangan", error.message);
    }
}

function initEventRuanganPemakaian() {
    const select = document.getElementById("invPemakaian_ruangan");
    if (!select) return;
    select.addEventListener("change", function () {
        if (dataDetailPemakaian.some(item => item.inv_barang_id)) {
            dataDetailPemakaian = [];
            tutupDropdownBarangPemakaian();
            renderDetailPemakaian();
        }
        updateRingkasanPemakaian();
    });
}

function initModalPemakaian() {
    const btnBuka = document.getElementById("invPemakaian_btnBukaModal");
    const btnTutup = document.getElementById("invPemakaian_btnTutupModal");
    const btnBatal = document.getElementById("invPemakaian_btnBatal");
    const modal = document.getElementById("invPemakaian_modalForm");
    if (!modal) return;
    if (btnBuka) {
        btnBuka.addEventListener("click", function () {
            if (window.PERMISSIONS_PEMAKAIAN_BARANG && !window.PERMISSIONS_PEMAKAIAN_BARANG.can_add) {
                tampilkanPesanPemakaian("warning", "Akses Ditolak", "Anda tidak memiliki hak akses untuk menambah pemakaian barang.");
                return;
            }
            bukaModalPemakaian();
        });
    }
    if (btnTutup) btnTutup.addEventListener("click", tutupModalPemakaian);
    if (btnBatal) btnBatal.addEventListener("click", tutupModalPemakaian);
    modal.addEventListener("click", function (e) {
        if (e.target === modal) tutupModalPemakaian();
    });
    document.addEventListener("keydown", function (e) {
        if (e.key === "Escape") {
            tutupDropdownBarangPemakaian();
            if (modal.style.display !== "none") tutupModalPemakaian();
        }
    });
}

function bukaModalPemakaian() {
    const modal = document.getElementById("invPemakaian_modalForm");
    if (!modal) return;
    dataDetailPemakaian = [];
    tutupDropdownBarangPemakaian();
    const nomor = document.getElementById("invPemakaian_nomorDokumen");
    const keterangan = document.getElementById("invPemakaian_keterangan");
    if (nomor) nomor.value = "";
    if (keterangan) keterangan.value = "";
    initTanggalPemakaian();
    modal.style.display = "flex";
    tambahBarisKosongPemakaian();
    updateRingkasanPemakaian();
}

function tutupModalPemakaian() {
    const modal = document.getElementById("invPemakaian_modalForm");
    if (modal) modal.style.display = "none";
    tutupDropdownBarangPemakaian();
}

function initTambahBarangPemakaian() {
    const btn = document.getElementById("invPemakaian_btnTambahBarang");
    if (!btn) return;
    btn.addEventListener("click", function () {
        if (!getRuanganPemakaianId()) {
            tampilkanPesanPemakaian("warning", "Ruangan Belum Dipilih", "Pilih ruangan terlebih dahulu sebelum mencari barang.");
            document.getElementById("invPemakaian_ruangan")?.focus();
            return;
        }
        tambahBarisKosongPemakaian();
    });
}

function tambahBarisKosongPemakaian() {
    const tbody = document.getElementById("invPemakaian_tabelDetailBody");
    if (!tbody) return;
    const index = dataDetailPemakaian.length;
    dataDetailPemakaian.push({
        inv_barang_id: null,
        kode_barang: "",
        nama_barang: "",
        stok_besar: 0,
        stok_kecil: 0,
        satuan_besar: "",
        satuan_kecil: "",
        satuan_besar_id: null,
        satuan_kecil_id: null,
        konversi_satuan: 1,
        qty_pemakaian: 0,
        satuan_pemakaian_id: null
    });
    renderDetailPemakaian();
    const input = tbody.querySelector(`.invPemakaian_namaInput[data-index="${index}"]`);
    if (input) input.focus();
}

function hapusDetailPemakaian(index) {
    dataDetailPemakaian.splice(index, 1);
    renderDetailPemakaian();
}

function getRuanganPemakaianId() {
    return document.getElementById("invPemakaian_ruangan")?.value || "";
}

function initAutocompleteBarisPemakaian(input) {
    input.addEventListener("input", function () {
        clearTimeout(input._timerCari);
        const keyword = input.value.trim();
        if (keyword.length < 2) {
            tutupDropdownBarangPemakaian();
            return;
        }
        input._timerCari = setTimeout(function () {
            cariAutocompleteBarangPemakaian(input, keyword);
        }, 300);
    });
    input.addEventListener("keydown", function (e) {
        const dropdown = document.getElementById("invPemakaian_dropdownAutocomplete");
        const items = dropdown ? dropdown.querySelectorAll(".invPemakaian_autocompleteItem") : [];
        if (!items.length) {
            if (e.key === "Escape") tutupDropdownBarangPemakaian();
            return;
        }
        if (e.key === "ArrowDown") {
            e.preventDefault();
            indexAutocompletePemakaian = Math.min(indexAutocompletePemakaian + 1, items.length - 1);
            updateNavigasiAutocompletePemakaian(items);
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            indexAutocompletePemakaian = Math.max(indexAutocompletePemakaian - 1, 0);
            updateNavigasiAutocompletePemakaian(items);
        } else if (e.key === "Enter") {
            e.preventDefault();
            const item = window.hasilAutocompletePemakaian?.[Math.max(indexAutocompletePemakaian, 0)];
            if (item) pilihAutocompleteBarangPemakaian(input, item);
        } else if (e.key === "Escape") {
            tutupDropdownBarangPemakaian();
        }
    });
}

async function cariAutocompleteBarangPemakaian(input, keyword) {
    const ruanganId = getRuanganPemakaianId();
    if (!ruanganId) {
        tampilkanPesanPemakaian("warning", "Ruangan Belum Dipilih", "Pilih ruangan terlebih dahulu.");
        input.value = "";
        return;
    }
    try {
        const params = new URLSearchParams({ ruangan_id: ruanganId, q: keyword });
        const response = await fetch(`/api/inventaris/pemakaian_barang/barang/search?${params.toString()}`, {
            headers: { "Accept": "application/json" }
        });
        const result = await response.json();
        if (!response.ok || result.status !== "success") {
            throw new Error(result.message || "Gagal mencari barang.");
        }
        if (!input.isConnected || input.value.trim() !== keyword || getRuanganPemakaianId() !== String(ruanganId)) return;
        const data = (result.data || []).filter(function (item) {
            return !dataDetailPemakaian.some(function (detail) {
                return Number(detail.inv_barang_id) === Number(item.inv_barang_id);
            });
        });
        tampilkanDropdownBarangPemakaian(input, data);
    } catch (error) {
        console.error("ERROR AUTOCOMPLETE PEMAKAIAN:", error);
        tampilkanDropdownBarangPemakaian(input, [], error.message);
    }
}
function tampilkanDropdownBarangPemakaian(input, data, errorMessage = "") {
    tutupDropdownBarangPemakaian();
    const dropdown = document.createElement("div");
    dropdown.id = "invPemakaian_dropdownAutocomplete";
    dropdown.style.cssText = `
        position:fixed;
        z-index:1000000;
        background:#fff;
        border:1px solid #cbd5e1;
        border-radius:8px;
        box-shadow:0 8px 25px rgba(0,0,0,.18);
        max-height:260px;
        overflow-y:auto;
        min-width:250px;
    `;
    window.hasilAutocompletePemakaian = data;
    indexAutocompletePemakaian = data.length ? 0 : -1;
    if (errorMessage || !data.length) {
        const message = errorMessage || "Barang tidak ditemukan atau stok kosong.";
        dropdown.innerHTML = `
            <div style="padding:12px;color:#64748b;text-align:center">
                ${escapePemakaianHTML(message)}
            </div>`;
    } else {
        data.forEach(function (item, index) {
            const div = document.createElement("div");
            div.className = "invPemakaian_autocompleteItem";
            div.style.cssText = `
                padding:11px 13px;
                cursor:pointer;
                border-bottom:1px solid #e5e7eb;
                font-size:13px;
            `;
            div.innerHTML = `
                <strong style="display:block;color:#075985">
                    ${escapePemakaianHTML(item.nama_barang)}
                </strong>
                <small style="color:#64748b">
                    ${escapePemakaianHTML(item.kode_barang)}
                    | Stok ${formatAngkaPemakaian(item.stok_besar)}
                    ${escapePemakaianHTML(item.satuan_besar)}
                    (${formatAngkaPemakaian(item.stok_kecil)}
                    ${escapePemakaianHTML(item.satuan_kecil)})
                </small>`;
            div.addEventListener("mouseenter", function () {
                indexAutocompletePemakaian = index;
                updateNavigasiAutocompletePemakaian(
                    dropdown.querySelectorAll(".invPemakaian_autocompleteItem")
                );
            });
            div.addEventListener("mousedown", function (e) {
                e.preventDefault();
                pilihAutocompleteBarangPemakaian(input, item);
            });
            dropdown.appendChild(div);
        });
    }
    document.body.appendChild(dropdown);
    posisiDropdownPemakaian(input, dropdown);
    updateNavigasiAutocompletePemakaian(
        dropdown.querySelectorAll(".invPemakaian_autocompleteItem")
    );
    window._posisiDropdownPemakaian = function () {
        const activeInput = document.querySelector(".invPemakaian_namaInput:focus");
        const activeDropdown = document.getElementById("invPemakaian_dropdownAutocomplete");
        if (activeInput && activeDropdown) {
            posisiDropdownPemakaian(activeInput, activeDropdown);
        }
    };
    window.addEventListener("scroll", window._posisiDropdownPemakaian, true);
    window.addEventListener("resize", window._posisiDropdownPemakaian);
}

function posisiDropdownPemakaian(input, dropdown) {
    const rect = input.getBoundingClientRect();
    dropdown.style.left = `${rect.left}px`;
    dropdown.style.top = `${rect.bottom + 3}px`;
    dropdown.style.width = `${rect.width}px`;
}

function updateNavigasiAutocompletePemakaian(items) {
    items.forEach(function (item, index) {
        const active = index === indexAutocompletePemakaian;
        item.style.background = active ? "#e0f2fe" : "#fff";
    });
    if (items[indexAutocompletePemakaian]) {
        items[indexAutocompletePemakaian].scrollIntoView({ block: "nearest" });
    }
}

function pilihAutocompleteBarangPemakaian(input, item) {
    const index = Number(input.dataset.index);
    const alreadyExists = dataDetailPemakaian.some(function (detail, i) {
        return i !== index && Number(detail.inv_barang_id) === Number(item.inv_barang_id);
    });
    if (alreadyExists) {
        tampilkanPesanPemakaian(
            "warning",
            "Barang Sudah Ditambahkan",
            "Barang tersebut sudah ada di daftar pemakaian."
        );
        return;
    }
    dataDetailPemakaian[index] = {
        inv_barang_id: item.inv_barang_id,
        kode_barang: item.kode_barang,
        nama_barang: item.nama_barang,
        stok_besar: Number(item.stok_besar || 0),
        stok_kecil: Number(item.stok_kecil || 0),
        satuan_besar: item.satuan_besar || "",
        satuan_kecil: item.satuan_kecil || "",
        satuan_besar_id: item.satuan_besar_id,
        satuan_kecil_id: item.satuan_kecil_id,
        konversi_satuan: Number(item.konversi_satuan || 1),
        qty_pemakaian: 0,
        satuan_pemakaian_id: item.satuan_besar_id
    };
    tutupDropdownBarangPemakaian();
    renderDetailPemakaian();
    const qtyInput = document.querySelector(
        `.invPemakaian_qtyInput[data-index="${index}"]`
    );
    if (qtyInput) qtyInput.focus();
}

function tutupDropdownBarangPemakaian() {
    const dropdown = document.getElementById("invPemakaian_dropdownAutocomplete");
    if (dropdown) dropdown.remove();
    if (window._posisiDropdownPemakaian) {
        window.removeEventListener("scroll", window._posisiDropdownPemakaian, true);
        window.removeEventListener("resize", window._posisiDropdownPemakaian);
        delete window._posisiDropdownPemakaian;
    }
    window.hasilAutocompletePemakaian = [];
    indexAutocompletePemakaian = -1;
}

function renderDetailPemakaian() {
    const tbody = document.getElementById("invPemakaian_tabelDetailBody");
    if (!tbody) return;
    tbody.innerHTML = "";
    dataDetailPemakaian.forEach(function (item, index) {
        const tr = document.createElement("tr");
        if (!item.inv_barang_id) {
            tr.innerHTML = `
                <td>${index + 1}</td>
                <td>-</td>
                <td>
                    <input type="text"
                        class="invPemakaian_namaInput"
                        data-index="${index}"
                        placeholder="Ketik nama / kode barang..."
                        autocomplete="off"
                        style="width:100%;min-width:200px;">
                </td>
                <td>-</td>
                <td>-</td>
                <td>
                    <input type="number"
                        class="invPemakaian_qtyInput"
                        data-index="${index}"
                        disabled
                        placeholder="0"
                        style="width:100px">
                </td>
                <td>-</td>
                <td>
                    <button type="button" class="btn-secondary"
                        onclick="hapusDetailPemakaian(${index})">✕</button>
                </td>`;
            tbody.appendChild(tr);
            return;
        }
        const opsiSatuan = `
            <option value="${item.satuan_besar_id}">
                ${escapePemakaianHTML(item.satuan_besar)}
            </option>
            ${
                Number(item.satuan_kecil_id) !== Number(item.satuan_besar_id)
                    ? `<option value="${item.satuan_kecil_id}">
                        ${escapePemakaianHTML(item.satuan_kecil)}
                       </option>`
                    : ""
            }`;
        tr.innerHTML = `
            <td>${index + 1}</td>
            <td>${escapePemakaianHTML(item.kode_barang)}</td>
            <td>${escapePemakaianHTML(item.nama_barang)}</td>
            <td>${escapePemakaianHTML(item.satuan_besar)}</td>
            <td class="invPemakaian_stokTersedia">
                ${formatAngkaPemakaian(item.stok_besar)}
                ${escapePemakaianHTML(item.satuan_besar)}
            </td>
            <td>
                <input type="number"
                    class="invPemakaian_qtyInput"
                    data-index="${index}"
                    min="0"
                    step="any"
                    value="${item.qty_pemakaian || ""}"
                    placeholder="0"
                    style="width:100px">
            </td>
            <td>
                <select class="invPemakaian_satuanInput" data-index="${index}">
                    ${opsiSatuan}
                </select>
            </td>
            <td>
                <button type="button" class="btn-secondary"
                    onclick="hapusDetailPemakaian(${index})">✕</button>
            </td>`;
        tbody.appendChild(tr);
    });
    tbody.querySelectorAll(".invPemakaian_namaInput").forEach(function (input) {
        initAutocompleteBarisPemakaian(input);
    });
    tbody.querySelectorAll(".invPemakaian_qtyInput:not(:disabled)").forEach(function (input) {
        input.addEventListener("input", function () {
            const index = Number(this.dataset.index);
            const item = dataDetailPemakaian[index];
            if (!item || !item.inv_barang_id) return;
            const select = tbody.querySelector(
                `.invPemakaian_satuanInput[data-index="${index}"]`
            );
            const satuanId = Number(select.value);
            const stokMaksimal = satuanId === Number(item.satuan_kecil_id)
                ? Number(item.stok_kecil)
                : Number(item.stok_besar);
            let qty = Number(this.value || 0);
            if (qty < 0) qty = 0;
            if (qty > stokMaksimal) {
                tampilkanPesanPemakaian(
                    "warning",
                    "Stok Tidak Mencukupi",
                    `Stok tersedia hanya ${formatAngkaPemakaian(stokMaksimal)}.`
                );
                qty = stokMaksimal;
                this.value = qty;
            }
            item.qty_pemakaian = qty;
            item.satuan_pemakaian_id = satuanId;
            updateRingkasanPemakaian();
        });
        input.addEventListener("keydown", function (e) {
            if (e.key !== "Enter") return;
            e.preventDefault();
            const index = Number(this.dataset.index);
            const item = dataDetailPemakaian[index];
            if (!item || !item.inv_barang_id) return;
            if (Number(item.qty_pemakaian) <= 0) {
                tampilkanPesanPemakaian(
                    "warning",
                    "Qty Belum Valid",
                    "Qty pemakaian harus lebih dari 0."
                );
                this.focus();
                return;
            }
            tambahBarisKosongPemakaian();
        });
    });
    tbody.querySelectorAll(".invPemakaian_satuanInput").forEach(function (select) {
        select.addEventListener("change", function () {
            const index = Number(this.dataset.index);
            const item = dataDetailPemakaian[index];
            if (!item) return;
            item.satuan_pemakaian_id = Number(this.value);
            item.qty_pemakaian = 0;
            const qtyInput = tbody.querySelector(
                `.invPemakaian_qtyInput[data-index="${index}"]`
            );
            if (qtyInput) qtyInput.value = "";
            const isSmall = Number(this.value) === Number(item.satuan_kecil_id);
            const stock = isSmall ? item.stok_kecil : item.stok_besar;
            const unitName = isSmall ? item.satuan_kecil : item.satuan_besar;
            const stockCell = tbody.rows[index]?.querySelector(".invPemakaian_stokTersedia");
            if (stockCell) {
                stockCell.textContent = `${formatAngkaPemakaian(stock)} ${unitName}`;
            }
            updateRingkasanPemakaian();
            if (qtyInput) qtyInput.focus();
        });
    });
    updateRingkasanPemakaian();
}
function updateRingkasanPemakaian() {
    const selected = dataDetailPemakaian.filter(item => item.inv_barang_id);
    const totalQty = selected.reduce(function (total, item) {
        return total + Number(item.qty_pemakaian || 0);
    }, 0);
    const totalStok = selected.reduce(function (total, item) {
        const isSmall = Number(item.satuan_pemakaian_id) === Number(item.satuan_kecil_id);
        return total + Number(isSmall ? item.stok_kecil : item.stok_besar);
    }, 0);
    const elStok = document.getElementById("invPemakaian_totalStokTersedia");
    const elQty = document.getElementById("invPemakaian_totalQtyPemakaian");
    if (elStok) elStok.value = formatAngkaPemakaian(totalStok);
    if (elQty) elQty.value = formatAngkaPemakaian(totalQty);
    const select = document.getElementById("invPemakaian_ruangan");
    const roomSummary = document.getElementById("invPemakaian_ringkasanRuangan");
    const jenis = document.getElementById("invPemakaian_ringkasanJumlahJenis");
    const total = document.getElementById("invPemakaian_ringkasanTotalQty");
    if (roomSummary) {
        roomSummary.textContent = select?.options[select.selectedIndex]?.text || "-";
        if (!select?.value) roomSummary.textContent = "-";
    }
    if (jenis) jenis.textContent = selected.length;
    if (total) total.textContent = formatAngkaPemakaian(totalQty);
}

function initSimpanPemakaian() {
    const btn = document.getElementById("invPemakaian_btnSimpan");
    if (!btn) return;
    btn.addEventListener("click", simpanPemakaianBarang);
}

async function simpanPemakaianBarang() {
    const btn = document.getElementById("invPemakaian_btnSimpan");
    const tanggal = document.getElementById("invPemakaian_tanggalTransaksi");
    const ruangan = document.getElementById("invPemakaian_ruangan");
    const keterangan = document.getElementById("invPemakaian_keterangan");
    const detail = dataDetailPemakaian.filter(item => item.inv_barang_id);
    if (!tanggal?.value) {
        await tampilkanPesanPemakaian("warning", "Tanggal Belum Diisi", "Tanggal pemakaian wajib diisi.");
        tanggal?.focus();
        return;
    }
    if (!ruangan?.value) {
        await tampilkanPesanPemakaian("warning", "Ruangan Belum Dipilih", "Silakan pilih ruangan terlebih dahulu.");
        ruangan?.focus();
        return;
    }
    if (!detail.length) {
        await tampilkanPesanPemakaian("warning", "Barang Belum Ditambahkan", "Tambahkan minimal satu barang pemakaian.");
        return;
    }
    for (const item of detail) {
        if (Number(item.qty_pemakaian) <= 0) {
            await tampilkanPesanPemakaian("warning", "Qty Pemakaian Tidak Valid", `Qty barang ${item.nama_barang} harus lebih dari 0.`);
            return;
        }
        const max = Number(item.satuan_pemakaian_id) === Number(item.satuan_kecil_id)
            ? Number(item.stok_kecil)
            : Number(item.stok_besar);
        if (Number(item.qty_pemakaian) > max) {
            await tampilkanPesanPemakaian("warning", "Stok Tidak Mencukupi", `Qty ${item.nama_barang} melebihi stok tersedia.`);
            return;
        }
    }
    const payload = {
        tanggal_pemakaian: tanggal.value,
        ruangan_id: Number(ruangan.value),
        keterangan: keterangan?.value || "",
        detail: detail.map(function (item) {
            return {
                inv_barang_id: Number(item.inv_barang_id),
                qty_pemakaian: Number(item.qty_pemakaian),
                satuan_pemakaian_id: Number(item.satuan_pemakaian_id)
            };
        })
    };
    try {
        if (btn) {
            btn.disabled = true;
            btn.textContent = "Menyimpan...";
        }
        if (typeof Swal !== "undefined") {
            Swal.fire({
                title: "Menyimpan Pemakaian...",
                text: "Mohon tunggu, sedang memproses pengurangan stok FIFO.",
                allowOutsideClick: false,
                allowEscapeKey: false,
                showConfirmButton: false,
                didOpen: () => Swal.showLoading()
            });
        }
        const response = await fetch("/api/inventaris/pemakaian_barang/save", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Accept": "application/json"
            },
            body: JSON.stringify(payload)
        });
        const result = await response.json();
        if (!response.ok || result.status !== "success") {
            throw new Error(result.message || "Gagal menyimpan pemakaian barang.");
        }
        if (typeof Swal !== "undefined") Swal.close();
        await tampilkanPesanPemakaian(
            "success",
            "Pemakaian Berhasil Disimpan",
            `Nomor Pemakaian: ${result.data?.nomor_pemakaian || "-"}`
        );
        tutupModalPemakaian();
        dataDetailPemakaian = [];
        renderDetailPemakaian();
        await loadDaftarPemakaian();
    } catch (error) {
        if (typeof Swal !== "undefined") Swal.close();
        console.error("ERROR SIMPAN PEMAKAIAN BARANG:", error);
        await tampilkanPesanPemakaian("error", "Gagal Menyimpan", error.message || "Terjadi kesalahan saat menyimpan pemakaian.");
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = "💾 Simpan Pemakaian";
        }
    }
}

function initFilterDaftarPemakaian() {
    const start = document.getElementById("invPemakaian_filterTanggalMulai");
    const end = document.getElementById("invPemakaian_filterTanggalSelesai");
    const search = document.getElementById("invPemakaian_filterPencarian");
    if (start) start.addEventListener("change", loadDaftarPemakaian);
    if (end) end.addEventListener("change", loadDaftarPemakaian);
    if (search) {
        search.addEventListener("input", function () {
            clearTimeout(timerFilterPemakaian);
            timerFilterPemakaian = setTimeout(loadDaftarPemakaian, 400);
        });
    }
}

async function loadDaftarPemakaian() {
    const tbody = document.getElementById("invPemakaian_tabelDaftar");
    if (!tbody) return;
    const start = document.getElementById("invPemakaian_filterTanggalMulai")?.value || "";
    const end = document.getElementById("invPemakaian_filterTanggalSelesai")?.value || "";
    const q = document.getElementById("invPemakaian_filterPencarian")?.value || "";
    const params = new URLSearchParams({ start_date: start, end_date: end, q });
    try {
        tbody.innerHTML = `
            <tr><td colspan="7" style="text-align:center">
                Memuat data pemakaian...
            </td></tr>`;
        const response = await fetch(`/api/inventaris/pemakaian_barang/list?${params.toString()}`, {
            headers: { "Accept": "application/json" }
        });
        const result = await response.json();
        if (!response.ok || result.status !== "success") {
            throw new Error(result.message || "Gagal mengambil daftar pemakaian.");
        }
        renderDaftarPemakaian(result.data || []);
    } catch (error) {
        console.error("ERROR LOAD DAFTAR PEMAKAIAN:", error);
        tbody.innerHTML = `
            <tr><td colspan="7" style="text-align:center;color:red">
                ${escapePemakaianHTML(error.message)}
            </td></tr>`;
    }
}


function renderDaftarPemakaian(data) {
    const tbody = document.getElementById("invPemakaian_tabelDaftar");
    const empty = document.getElementById("invPemakaian_kondisiKosong");
    if (!tbody) return;

    tbody.innerHTML = "";

    if (!data.length) {
        if (empty) empty.style.display = "block";
        return;
    }

    if (empty) empty.style.display = "none";

    const permissions = window.PERMISSIONS_PEMAKAIAN_BARANG || {};

    data.forEach(function (item, index) {
        const id = Number(item.inv_pemakaian_ruangan_id);
        let actions = "";

        if (permissions.can_view) {
            actions += `
                <button type="button"
                    class="btn-icon btn-detail"
                    title="Detail Pemakaian"
                    onclick="lihatDetailPemakaian(${id})">
                    <img src="/static/icons/resep.png" alt="Detail">
                </button>`;
        }

        if (permissions.can_delete) {
            actions += `
                <button type="button"
                    class="btn-icon btn-delete"
                    title="Hapus Pemakaian"
                    onclick="hapusPemakaianBarang(${id})">
                    <img src="/static/icons/hapus.png" alt="Hapus">
                </button>`;
        }

        const tr = document.createElement("tr");

        tr.innerHTML = `
            <td>${index + 1}</td>
            <td>${escapePemakaianHTML(item.nomor_pemakaian || "-")}</td>
            <td>${escapePemakaianHTML(formatTanggalPemakaian(item.tanggal_pemakaian))}</td>
            <td>${escapePemakaianHTML(item.ruangan_nama || "-")}</td>
            <td>${formatAngkaPemakaian(item.jumlah_jenis_barang || 0)}</td>
            <td>${escapePemakaianHTML(item.user_nama || "-")}</td>
            <td>
                <div class="invPemakaian_aksi">
                    ${actions || "-"}
                </div>
            </td>`;

        tbody.appendChild(tr);
    });
}


async function hapusPemakaianBarang(id) {
    if (!id) {
        tampilkanPesanPemakaian(
            "warning",
            "ID Tidak Valid",
            "ID pemakaian barang tidak valid."
        );
        return;
    }

    const permissions = window.PERMISSIONS_PEMAKAIAN_BARANG || {};

    if (!permissions.can_delete) {
        tampilkanPesanPemakaian(
            "warning",
            "Akses Ditolak",
            "Anda tidak memiliki hak akses untuk menghapus pemakaian barang."
        );
        return;
    }

    try {
        if (typeof Swal !== "undefined") {
            Swal.fire({
                title: "Memuat Detail...",
                text: "Mengambil data pemakaian barang.",
                allowOutsideClick: false,
                showConfirmButton: false,
                didOpen: () => Swal.showLoading()
            });
        }

        const response = await fetch(
            `/api/inventaris/pemakaian_barang/detail/${id}`,
            {
                headers: { "Accept": "application/json" }
            }
        );

        const result = await response.json();

        if (!response.ok || result.status !== "success") {
            throw new Error(
                result.message || "Gagal mengambil detail pemakaian."
            );
        }

        if (typeof Swal !== "undefined") Swal.close();

        tampilkanPopupHapusPemakaian(result.data || {});

    } catch (error) {
        if (typeof Swal !== "undefined") Swal.close();

        console.error("ERROR DETAIL HAPUS PEMAKAIAN:", error);

        tampilkanPesanPemakaian(
            "error",
            "Gagal Memuat Detail",
            error.message
        );
    }
}


function tampilkanPopupHapusPemakaian(data) {
    const header = data.header || {};
    const detail = data.detail || [];

    const rows = detail.length
        ? detail.map(function (item, index) {
            return `
                <tr>
                    <td>${index + 1}</td>
                    <td>${escapePemakaianHTML(item.kode_barang || "-")}</td>
                    <td>${escapePemakaianHTML(item.nama_barang || "-")}</td>
                    <td style="text-align:right">
                        ${formatAngkaPemakaian(item.qty_pemakaian || 0)}
                    </td>
                    <td>${escapePemakaianHTML(item.nama_satuan || "-")}</td>
                </tr>`;
        }).join("")
        : `
            <tr>
                <td colspan="5" style="text-align:center">
                    Tidak ada detail barang.
                </td>
            </tr>`;

    Swal.fire({
        title: "Konfirmasi Hapus Pemakaian",
        html: `
            <div style="text-align:left;font-size:13px">
                <div style="
                    background:#f8fafc;
                    padding:12px;
                    border-radius:8px;
                    margin-bottom:15px;
                ">
                    <table style="width:100%;border-collapse:collapse">
                        <tr>
                            <td style="padding:5px">No. Pemakaian</td>
                            <td style="padding:5px"><strong>
                                ${escapePemakaianHTML(header.nomor_pemakaian || "-")}
                            </strong></td>
                        </tr>
                        <tr>
                            <td style="padding:5px">Tanggal</td>
                            <td style="padding:5px">
                                ${escapePemakaianHTML(formatTanggalPemakaian(header.tanggal_pemakaian))}
                            </td>
                        </tr>
                        <tr>
                            <td style="padding:5px">Ruangan</td>
                            <td style="padding:5px">
                                ${escapePemakaianHTML(header.ruangan_nama || "-")}
                            </td>
                        </tr>
                        <tr>
                            <td style="padding:5px">Petugas</td>
                            <td style="padding:5px">
                                ${escapePemakaianHTML(header.user_nama || "-")}
                            </td>
                        </tr>
                        <tr>
                            <td style="padding:5px">Keterangan</td>
                            <td style="padding:5px">
                                ${escapePemakaianHTML(header.keterangan || "-")}
                            </td>
                        </tr>
                    </table>
                </div>
        
                <strong>Rincian Barang yang Akan Dihapus</strong>
        
                <div style="overflow-x:auto;margin-top:8px">
                    <table class="pemakaian-hapus-table">
                        <thead>
                            <tr>
                                <th>No</th>
                                <th>Kode</th>
                                <th>Nama Barang</th>
                                <th>Qty</th>
                                <th>Satuan</th>
                            </tr>
                        </thead>
                        <tbody>${rows}</tbody>
                    </table>
                </div>
        
                <p class="pemakaian-hapus-warning">
                    Apakah Anda yakin ingin menghapus transaksi pemakaian ini?
                </p>
            </div>
        `,
        icon: "warning",
        width: 650,
        customClass: {
            popup: "swal-pemakaian-hapus"
        },
        showCancelButton: true,
        confirmButtonText: "Ya, Hapus Pemakaian",
        cancelButtonText: "Batal",
        confirmButtonColor: "#dc2626",
        cancelButtonColor: "#64748b",
        reverseButtons: true
    }).then(function (result) {
        if (result.isConfirmed) {
            prosesHapusPemakaianBarang(
                header.inv_pemakaian_ruangan_id
            );
        }
    });
    
}


async function prosesHapusPemakaianBarang(id) {
    const permissions = window.PERMISSIONS_PEMAKAIAN_BARANG || {};

    if (!permissions.can_delete) {
        tampilkanPesanPemakaian(
            "warning",
            "Akses Ditolak",
            "Anda tidak memiliki hak akses untuk menghapus pemakaian barang."
        );
        return;
    }

    try {
        Swal.fire({
            title: "Menghapus Pemakaian...",
            text: "Mohon tunggu.",
            allowOutsideClick: false,
            allowEscapeKey: false,
            showConfirmButton: false,
            didOpen: () => Swal.showLoading()
        });

        const response = await fetch(
            `/api/inventaris/pemakaian_barang/${id}/hapus`,
            {
                method: "DELETE",
                headers: {
                    "Accept": "application/json"
                }
            }
        );

        const result = await response.json();

        if (!response.ok || result.status !== "success") {
            throw new Error(
                result.message || "Gagal menghapus pemakaian barang."
            );
        }

        await Swal.fire({
            icon: "success",
            title: "Berhasil Dihapus",
            text: result.message || "Transaksi pemakaian barang berhasil dihapus.",
            confirmButtonColor: "#084772"
        });

        await loadDaftarPemakaian();

    } catch (error) {
        console.error("ERROR HAPUS PEMAKAIAN:", error);

        Swal.fire({
            icon: "error",
            title: "Gagal Menghapus",
            text: error.message || "Terjadi kesalahan saat menghapus pemakaian.",
            confirmButtonColor: "#084772"
        });
    }
}

async function lihatDetailPemakaian(id) {
    if (!id) {
        tampilkanPesanPemakaian("warning", "ID Tidak Valid", "ID pemakaian barang tidak valid.");
        return;
    }
    try {
        const response = await fetch(`/api/inventaris/pemakaian_barang/detail/${id}`, {
            headers: { "Accept": "application/json" }
        });
        const result = await response.json();
        if (!response.ok || result.status !== "success") {
            throw new Error(result.message || "Gagal mengambil detail pemakaian.");
        }
        renderPopupDetailPemakaian(result.data || {});
    } catch (error) {
        console.error("ERROR DETAIL PEMAKAIAN:", error);
        tampilkanPesanPemakaian("error", "Gagal Memuat Detail", error.message);
    }
}

function renderPopupDetailPemakaian(data) {
    const header = data.header || {};
    const detail = data.detail || [];
    let modal = document.getElementById("invPemakaian_modalDetail");
    if (!modal) {
        modal = document.createElement("div");
        modal.id = "invPemakaian_modalDetail";
        modal.className = "modal-overlay pemakaian-modal";
        document.body.appendChild(modal);
    }
    const rows = detail.length
        ? detail.map(function (item, index) {
            const batch = item.batch_fifo || [];
            const batchRows = batch.length
                ? batch.map(function (b, i) {
                    return `
                        <tr>
                            <td>${i + 1}</td>
                            <td>${escapePemakaianHTML(b.nomor_batch || "-")}</td>
                            <td>${formatAngkaPemakaian(b.qty_pemakaian || 0)} ${escapePemakaianHTML(b.satuan_id || "")}</td>
                            <td>${formatAngkaPemakaian(b.qty_pemakaian_besar || 0)}</td>
                            <td>${formatAngkaPemakaian(b.qty_pemakaian_kecil || 0)}</td>
                            <td>${formatAngkaPemakaian(b.harga_perolehan || 0)}</td>
                            <td>${formatAngkaPemakaian(b.konversi_satuan || 0)}</td>
                        </tr>`;
                }).join("")
                : `<tr><td colspan="7" style="text-align:center">Tidak ada riwayat batch FIFO.</td></tr>`;
            return `
                <tr>
                    <td>${index + 1}</td>
                    <td>${escapePemakaianHTML(item.kode_barang || "-")}</td>
                    <td>${escapePemakaianHTML(item.nama_barang || "-")}</td>
                    <td>${formatAngkaPemakaian(item.qty_pemakaian || 0)}</td>
                    <td>${escapePemakaianHTML(item.nama_satuan || "-")}</td>
                </tr>
                <tr>
                    <td colspan="5">
                        <div class="pemakaian-detail-batch" style="padding:12px;background:#f8fafc;border-radius:8px;margin:4px 0 12px;">
                            <strong>Riwayat FIFO - ${escapePemakaianHTML(item.nama_barang || "-")}</strong>
                            <div style="overflow-x:auto;margin-top:8px">
                                <table class="table-detail-pemakaian" style="width:100%;border-collapse:collapse">
                                    <thead>
                                        <tr>
                                            <th>No</th>
                                            <th>Nomor Batch</th>
                                            <th>Qty Diambil</th>
                                            <th>Qty Besar</th>
                                            <th>Qty Kecil</th>
                                            <th>Harga Perolehan</th>
                                            <th>Konversi</th>
                                        </tr>
                                    </thead>
                                    <tbody>${batchRows}</tbody>
                                </table>
                            </div>
                        </div>
                    </td>
                </tr>`;
        }).join("")
        : `<tr><td colspan="5" style="text-align:center">Belum ada detail barang.</td></tr>`;
    modal.innerHTML = `
        <div class="mutasi-detail-container" style="max-width:1100px">
            <div class="mutasi-detail-header">
                <div>
                    <h3>Detail Pemakaian Barang</h3>
                    <p>Informasi dokumen dan rincian penggunaan stok barang</p>
                </div>
                <button type="button" class="mutasi-detail-close" onclick="tutupPopupDetailPemakaian()">&times;</button>
            </div>
            <div class="mutasi-detail-content">
                <div class="mutasi-detail-section">
                    <h4>Informasi Pemakaian</h4>
                    <div class="mutasi-detail-grid">
                        <div class="mutasi-detail-field">
                            <label>No. Pemakaian</label>
                            <strong>${escapePemakaianHTML(header.nomor_pemakaian || "-")}</strong>
                        </div>
                        <div class="mutasi-detail-field">
                            <label>Tanggal Pemakaian</label>
                            <strong>${escapePemakaianHTML(formatTanggalPemakaian(header.tanggal_pemakaian))}</strong>
                        </div>
                        <div class="mutasi-detail-field">
                            <label>Ruangan</label>
                            <strong>${escapePemakaianHTML(header.ruangan_nama || "-")}</strong>
                        </div>
                        <div class="mutasi-detail-field">
                            <label>Nama Pegawai</label>
                            <strong>${escapePemakaianHTML(header.user_nama || "-")}</strong>
                        </div>
                        <div class="mutasi-detail-field full">
                            <label>Keterangan</label>
                            <strong>${escapePemakaianHTML(header.keterangan || "-")}</strong>
                        </div>
                    </div>
                </div>
                <div class="mutasi-detail-section">
                    <h4>Detail Barang Pemakaian</h4>
                    <div style="overflow-x:auto">
                        <table class="table-detail-mutasi">
                            <thead>
                                <tr>
                                    <th>No</th>
                                    <th>Kode Barang</th>
                                    <th>Nama Barang</th>
                                    <th>Qty Pemakaian</th>
                                    <th>Satuan</th>
                                </tr>
                            </thead>
                            <tbody>${rows}</tbody>
                        </table>
                    </div>
                </div>
            </div>
            <div class="mutasi-detail-footer">
                <button type="button" class="btn-secondary" onclick="tutupPopupDetailPemakaian()">Tutup</button>
            </div>
        </div>`;
    modal.style.display = "flex";
    modal.onclick = function (e) {
        if (e.target === modal) tutupPopupDetailPemakaian();
    };
    document.addEventListener("keydown", handleEscapeDetailPemakaian);
}

function tutupPopupDetailPemakaian() {
    const modal = document.getElementById("invPemakaian_modalDetail");
    if (modal) modal.style.display = "none";
    document.removeEventListener("keydown", handleEscapeDetailPemakaian);
}

function handleEscapeDetailPemakaian(e) {
    if (e.key === "Escape") tutupPopupDetailPemakaian();
}