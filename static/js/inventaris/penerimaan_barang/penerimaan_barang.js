
/* =======================================================
   PENERIMAAN BARANG - GUDANG UMUM
   DSmartHealth
======================================================= */


/* =======================================================
   INITIALIZE PENERIMAAN BARANG
======================================================= */

document.addEventListener("DOMContentLoaded", function() {
    initTanggalFilter();
    initTanggalMasuk();
    initFormatRupiah();
    initModalPenerimaan();
    initPopupPilihBarang();
    initAutocompleteSupplier();
    initMasterPPH();
    initListPenerimaanBarang();

});


/* =======================================================
   DEFAULT TANGGAL = HARI INI
======================================================= */

function todayLocal() {

    const d = new Date();

    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");

    return `${yyyy}-${mm}-${dd}`;

}


/* =======================================================
   SET DEFAULT TANGGAL FILTER
======================================================= */

function initTanggalFilter() {

    const start = document.getElementById("barang_filterStart");
    const end   = document.getElementById("barang_filterEnd");

    if (start && !start.value) {
        start.value = todayLocal();
    }

    if (end && !end.value) {
        end.value = todayLocal();
    }

}


/* =======================================================
   DEFAULT TANGGAL TERIMA = HARI INI
======================================================= */

function initTanggalMasuk() {

    const tanggalMasuk = document.getElementById(
        "barang_tanggal_masuk"
    );

    if (!tanggalMasuk) return;

    const now = new Date();

    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");

    const hh = String(now.getHours()).padStart(2, "0");
    const mi = String(now.getMinutes()).padStart(2, "0");

    tanggalMasuk.value = `${yyyy}-${mm}-${dd}T${hh}:${mi}`;

}


/* =======================================================
   FORMAT RUPIAH
   2 ANGKA DI BELAKANG KOMA
======================================================= */

function toRawNumber(v) {

    if (typeof v === "number") {
        return v || 0;
    }

    return parseFloat(
        String(v || "0")
            .replace(/\./g, "")
            .replace(",", ".")
    ) || 0;

}


function formatRupiah(val) {

    return Number(val || 0).toLocaleString("id-ID", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });

}


/* =======================================================
   EVENT FORMAT INPUT RUPIAH
======================================================= */

function initFormatRupiah() {

    document.addEventListener("input", e => {

        if (!e.target.classList.contains("uang")) return;

        e.target.dataset.raw = toRawNumber(e.target.value);

    });


    document.addEventListener("blur", e => {

        if (!e.target.classList.contains("uang")) return;

        const raw = toRawNumber(e.target.value);

        e.target.dataset.raw = raw;
        e.target.value = formatRupiah(raw);

    }, true);

}


/* =======================================================
   MODAL PENERIMAAN BARANG
======================================================= */


/* =======================================================
   BUKA MODAL PENERIMAAN
======================================================= */
function openModalPenerimaan() {
    const modal = document.getElementById("barang_modalPenerimaan");
    if (!modal) return;

    modal.style.display = "flex";
    pastikanBarisDetailBarang();
}


/* =======================================================
   TUTUP MODAL PENERIMAAN
======================================================= */

function closeModalPenerimaan() {

    const modal = document.getElementById(
        "barang_modalPenerimaan"
    );

    if (!modal) return;

    modal.style.display = "none";

}


/* =======================================================
   INIT EVENT MODAL PENERIMAAN
======================================================= */
function initModalPenerimaan() {
    const btnOpen = document.getElementById("barang_btnOpenModal");
    const btnClose = document.getElementById("barang_btnCloseModal");
    const btnBatal = document.getElementById("barang_btnBatal");
    const modal = document.getElementById("barang_modalPenerimaan");

    // BUKA MODAL
    if (btnOpen) {
        btnOpen.addEventListener("click", function() {
            openModalPenerimaan();

            const tbody = document.getElementById("barang_detailBody");
            if (tbody && tbody.children.length === 0) {
                tambahBarisDetailBarang();
            }
        });
    }

    // TUTUP MODAL
    if (btnClose) {
        btnClose.addEventListener("click", closeModalPenerimaan);
    }

    // BATAL
    if (btnBatal) {
        btnBatal.addEventListener("click", closeModalPenerimaan);
    }

    // KLIK AREA LUAR MODAL
    if (modal) {
        modal.addEventListener("click", function(e) {
            if (e.target === modal) {
                closeModalPenerimaan();
            }
        });
    }

    // SIMPAN PENERIMAAN BARANG
    const btnSimpan = document.getElementById("barang_btnSimpan");
    
    if (btnSimpan) {
        btnSimpan.addEventListener("click", simpanPenerimaanBarang);
    }
}

/* =======================================================
   POPUP PILIH BARANG INVENTARIS
======================================================= */


/* =======================================================
   BUKA POPUP PILIH BARANG
======================================================= */

function openPopupPilihBarang() {

    const modal = document.getElementById(
        "barang_modalPilihBarang"
    );

    if (!modal) return;

    modal.style.display = "flex";

    const input = document.getElementById(
        "barang_cariBarang"
    );

    if (input) {
        input.value = "";
        input.focus();
    }

}


/* =======================================================
   TUTUP POPUP PILIH BARANG
======================================================= */

function closePopupPilihBarang() {

    const modal = document.getElementById(
        "barang_modalPilihBarang"
    );

    if (!modal) return;

    modal.style.display = "none";

}


/* =======================================================
   INIT EVENT TAMBAH BARANG
======================================================= */

function initPopupPilihBarang() {
    const btnTambah = document.getElementById("barang_btnAddBarang");
    const tbody = document.getElementById("barang_detailBody");

    // TAMBAH BARANG
    if (btnTambah) {
        btnTambah.addEventListener("click", function() {
            const row = tambahBarisDetailBarang();
            row?.querySelector(".barang-nama")?.focus();
        });
    }

    // HAPUS BARANG
    if (tbody) {
        tbody.addEventListener("click", function(e) {
            const btnHapus = e.target.closest(".btn-hapus-detail");
            if (!btnHapus) return;

            const row = btnHapus.closest(".barang-detail-row");
            if (!row) return;

            // HAPUS DROPDOWN AUTOCOMPLETE MILIK BARIS
            const rowId = row.dataset.rowId;
            const dropdown = document.querySelector(
                `.barang-suggest-list[data-row-id="${rowId}"]`
            );

            if (dropdown) dropdown.remove();

            // HAPUS BARIS
            row.remove();

            // UPDATE NOMOR DAN TOTAL
            updateNomorBarisBarang();
            hitungTotalPenerimaanBarang();
        });
    }
}


/* =======================================================
   DETAIL BARANG INVENTARIS
======================================================= */

let nomorBarisBarang = 0;

/* =======================================================
   BUAT BARIS DETAIL BARANG
======================================================= */

function tambahBarisDetailBarang() {
    const tbody = document.getElementById("barang_detailBody");
    if (!tbody) return;

    const empty = document.getElementById("barang_detailEmpty");
    if (empty) empty.remove();

    nomorBarisBarang++;

    const row = document.createElement("tr");
    row.className = "barang-detail-row";
    row.dataset.rowId = nomorBarisBarang;

    row.innerHTML = `
        <td class="text-center nomor-detail">${tbody.querySelectorAll(".barang-detail-row").length + 1}</td>
        <td><input type="text" class="barang-kode" readonly placeholder="Otomatis"></td>
        <td>
            <div class="barang-autocomplete">
                <input type="text" class="barang-nama" autocomplete="off" placeholder="Cari kode / nama barang">
                <div class="barang-suggest-list"></div>
            </div>
            <input type="hidden" class="barang-id">
        </td>
        <td><input type="text" class="barang-tipe" readonly></td>
        <td><input type="text" class="barang-satuan-besar" readonly></td>
        <td><input type="text" class="barang-satuan-kecil" readonly></td>
        <td><input type="text" class="barang-konversi" readonly></td>
        <td><input type="number" class="barang-qty" min="0" step="any" value="1"></td>
        <td><input type="text" class="uang barang-harga" value="0"></td>
        <td><input type="number" class="barang-diskon-persen" min="0" max="100" step="any" value="0"></td>
        <td><input type="text" class="uang barang-diskon-rp" value="0" readonly></td>
        <td><input type="number" class="barang-ppn-persen" min="0" step="any" value="0"></td>
        <td><input type="text" class="uang barang-ppn-rp" value="0" readonly></td>
        <td><input type="text" class="uang barang-subtotal" value="0" readonly></td>
        <td class="text-center">
            <button type="button" class="btn-hapus-detail" title="Hapus barang">✕</button>
        </td>
    `;

    tbody.appendChild(row);

    initAutocompleteBarang(row);
    updateNomorBarisBarang();

    return row;
}


/* =======================================================
   PASTIKAN MINIMAL SATU BARIS
======================================================= */

function pastikanBarisDetailBarang() {
    const tbody = document.getElementById("barang_detailBody");
    if (!tbody) return;

    if (!tbody.querySelector(".barang-detail-row")) {
        tambahBarisDetailBarang();
    }
}

/* =======================================================
   UPDATE NOMOR BARIS
======================================================= */

function updateNomorBarisBarang() {
    const rows = document.querySelectorAll(
        "#barang_detailBody .barang-detail-row"
    );

    rows.forEach((row, index) => {
        row.querySelector(".nomor-detail").textContent = index + 1;
    });
}


/* =======================================================
   INIT AUTOCOMPLETE BARANG INVENTARIS
======================================================= */

function initAutocompleteBarang(row) {
    const input = row.querySelector(".barang-nama");
    const suggestions = row.querySelector(".barang-suggest-list");

    if (!input || !suggestions) return;

    let timer = null;
    let hasilBarang = [];
    let activeIndex = -1;

    // PINDAHKAN DROPDOWN KE BODY
    document.body.appendChild(suggestions);

    // POSISIKAN DROPDOWN SESUAI INPUT
    function updatePosisiDropdown() {
        if (suggestions.style.display === "none") return;

        const rect = input.getBoundingClientRect();

        suggestions.style.top = `${rect.bottom + 3}px`;
        suggestions.style.left = `${rect.left}px`;
        suggestions.style.width = `${rect.width}px`;
    }

    // UPDATE POSISI SAAT SCROLL DAN RESIZE
    window.addEventListener("scroll", updatePosisiDropdown, true);
    window.addEventListener("resize", updatePosisiDropdown);

    // EVENT KETIK BARANG
    input.addEventListener("input", function() {
        const keyword = this.value.trim();

        row.querySelector(".barang-id").value = "";
        row.querySelector(".barang-kode").value = "";
        row.querySelector(".barang-tipe").value = "";
        row.querySelector(".barang-satuan-besar").value = "";
        row.querySelector(".barang-satuan-kecil").value = "";
        row.querySelector(".barang-konversi").value = "";

        clearTimeout(timer);

        if (keyword.length < 2) {
            suggestions.innerHTML = "";
            suggestions.style.display = "none";
            return;
        }

        timer = setTimeout(async function() {
            try {
                const response = await fetch(
                    `/api/inventaris/penerimaan_barang/barang/search?q=${encodeURIComponent(keyword)}`
                );

                if (!response.ok) {
                    throw new Error("Gagal mencari barang");
                }

                const result = await response.json();

                hasilBarang = Array.isArray(result)
                    ? result
                    : (result.data || result.results || result.barang || []);

                renderAutocompleteBarang(
                    hasilBarang,
                    suggestions,
                    pilihBarang
                );

                activeIndex = -1;
                updatePosisiDropdown();

            } catch (error) {
                console.error("Pencarian barang:", error);

                suggestions.innerHTML = `
                    <div class="barang-suggest-empty">
                        Gagal mengambil data barang.
                    </div>
                `;

                suggestions.style.display = "block";
                updatePosisiDropdown();
            }
        }, 300);
    });

    // PILIH BARANG
    function pilihBarang(barang) {
        row.querySelector(".barang-id").value = barang.id || "";
        row.querySelector(".barang-kode").value = barang.kode || "";
        row.querySelector(".barang-tipe").value = barang.tipe || "";
        row.querySelector(".barang-satuan-besar").value = barang.satuan_besar || "";
        row.querySelector(".barang-satuan-kecil").value = barang.satuan_kecil || "";
        row.querySelector(".barang-konversi").value = barang.konversi_satuan || 1;

        input.value = barang.nama || "";

        suggestions.innerHTML = "";
        suggestions.style.display = "none";

        // PINDAH FOKUS KE QTY
        setTimeout(() => {
            const qty = row.querySelector(".barang-qty");
            qty?.focus();
            qty?.select();
        }, 50);
    }
    // NAVIGASI KEYBOARD AUTOCOMPLETE
    input.addEventListener("keydown", function(e) {
        const items = suggestions.querySelectorAll(".barang-suggest-item");
        const dropdownAktif = suggestions.style.display !== "none" && items.length > 0;

        if (e.key === "ArrowDown" && dropdownAktif) {
            e.preventDefault();
            activeIndex = activeIndex < items.length - 1 ? activeIndex + 1 : 0;
        } else if (e.key === "ArrowUp" && dropdownAktif) {
            e.preventDefault();
            activeIndex = activeIndex > 0 ? activeIndex - 1 : items.length - 1;
        } else if (e.key === "Enter") {
            e.preventDefault();

            if (activeIndex >= 0 && hasilBarang[activeIndex]) {
                pilihBarang(hasilBarang[activeIndex]);
            } else if (hasilBarang.length === 1) {
                pilihBarang(hasilBarang[0]);
            } else if (hasilBarang.length > 1) {
                activeIndex = 0;
                items[0]?.classList.add("active");
                pilihBarang(hasilBarang[0]);
            }

            return;
        } else if (e.key === "Escape") {
            suggestions.style.display = "none";
            activeIndex = -1;
            return;
        } else {
            return;
        }

        items.forEach((item, index) => {
            item.classList.toggle("active", index === activeIndex);
        });

        items[activeIndex]?.scrollIntoView({ block: "nearest" });
    });

    // TUTUP DROPDOWN SAAT INPUT KEHILANGAN FOKUS
    input.addEventListener("blur", function() {
        setTimeout(() => {
            suggestions.style.display = "none";
        }, 150);
    });
    initNavigasiEnterBarang(row);
    initPerhitunganDetailBarang(row);
}

/* =======================================================
   RENDER HASIL AUTOCOMPLETE BARANG
======================================================= */

function renderAutocompleteBarang(data, container, onSelect) {
    container.innerHTML = "";

    if (!data.length) {
        container.innerHTML = `
            <div class="barang-suggest-empty">Barang tidak ditemukan.</div>
        `;
        container.style.display = "block";
        return;
    }

    data.forEach(function(barang) {
        const item = document.createElement("div");
        item.className = "barang-suggest-item";

        item.innerHTML = `
            <strong></strong>
            <small></small>
        `;

        item.querySelector("strong").textContent =
            `${barang.kode || "-"} - ${barang.nama || "-"}`;

        item.querySelector("small").textContent =
            `${barang.tipe || "-"} | ${barang.satuan_besar || "-"} / ${barang.satuan_kecil || "-"}`;

        item.addEventListener("mousedown", function(e) {
            e.preventDefault();
            onSelect(barang);
        });

        container.appendChild(item);
    });

    container.style.display = "block";
}

/* =======================================================
   AUTOCOMPLETE SUPPLIER INVENTARIS
======================================================= */

let supplierSearchTimer = null;
let activeSupplierIndex = -1;
let supplierHasilData = [];


/* =======================================================
   CARI SUPPLIER INVENTARIS
======================================================= */
function cariSupplierInventaris(keyword) {
    const suggestions = document.getElementById("barang_supplier_suggestions");
    if (!suggestions) return;

    clearTimeout(supplierSearchTimer);

    if (keyword.length < 2) {
        suggestions.innerHTML = "";
        suggestions.style.display = "none";
        return;
    }

    supplierSearchTimer = setTimeout(async function() {
        try {
            const response = await fetch(
                `/api/inventaris/penerimaan_barang/supplier/search?q=${encodeURIComponent(keyword)}`
            );

            if (!response.ok) {
                throw new Error("Gagal mengambil data supplier");
            }

            const result = await response.json();
            const data = Array.isArray(result)
                ? result
                : (result.data || result.results || result.suppliers || []);

            renderHasilSupplier(data);

        } catch (error) {
            console.error("Error pencarian supplier:", error);

            suggestions.innerHTML = `
                <div class="suggest-empty">
                    Gagal mengambil data supplier.
                </div>
            `;
            suggestions.style.display = "block";
        }
    }, 300);
}



/* =======================================================
   TAMPILKAN HASIL SUPPLIER
======================================================= */

function renderHasilSupplier(data) {
    const suggestions = document.getElementById("barang_supplier_suggestions");
    if (!suggestions) return;

    suggestions.innerHTML = "";
    supplierHasilData = data || [];
    activeSupplierIndex = -1;

    if (!supplierHasilData.length) {
        suggestions.innerHTML = `<div class="suggest-empty">Supplier tidak ditemukan.</div>`;
        suggestions.style.display = "block";
        return;
    }

    supplierHasilData.forEach(function(supplier, index) {
        const item = document.createElement("div");
        item.className = "suggest-item";
        item.dataset.index = index;
        item.innerHTML = `
            <div class="suggest-main">
                <strong></strong>
                <small></small>
            </div>
            <div class="suggest-detail"></div>
        `;

        item.querySelector("strong").textContent = `${supplier.kode || "-"} - ${supplier.nama || "-"}`;
        item.querySelector("small").textContent = supplier.alamat || "-";
        item.querySelector(".suggest-detail").textContent = supplier.no_telp || "";

        item.addEventListener("click", function() {
            pilihSupplierInventaris(supplier);
        });

        suggestions.appendChild(item);
    });

    suggestions.style.display = "block";
}


/* =======================================================
   PILIH SUPPLIER
======================================================= */
function pilihSupplierInventaris(supplier) {
    const input = document.getElementById("barang_supplier_input");
    const supplierId = document.getElementById("barang_supplier_id");
    const suggestions = document.getElementById("barang_supplier_suggestions");
    const supplierInfo = document.getElementById("barang_supplier_info");

    if (!input || !supplierId) return;

    // ISI SUPPLIER TERPILIH
    input.value = supplier.nama || "";
    supplierId.value = supplier.id || "";

    // TAMPILKAN INFORMASI SUPPLIER
    document.getElementById("barang_supplier_nama").textContent = supplier.nama || "-";
    document.getElementById("barang_supplier_kode").textContent = supplier.kode || "-";
    document.getElementById("barang_supplier_alamat").textContent = supplier.alamat || "-";
    document.getElementById("barang_supplier_no_telp").textContent = supplier.no_telp || "-";

    if (supplierInfo) {
        supplierInfo.style.display = "grid";
    }

    // TUTUP AUTOCOMPLETE
    if (suggestions) {
        suggestions.innerHTML = "";
        suggestions.style.display = "none";
    }
}



/* =======================================================
   INIT AUTOCOMPLETE SUPPLIER
======================================================= */

function initAutocompleteSupplier() {
    const input = document.getElementById("barang_supplier_input");
    const supplierId = document.getElementById("barang_supplier_id");
    const suggestions = document.getElementById("barang_supplier_suggestions");
    const supplierInfo = document.getElementById("barang_supplier_info");

    if (!input) return;

    // EVENT KETIK SUPPLIER
    input.addEventListener("input", function() {
        const keyword = this.value.trim();

        if (supplierId) supplierId.value = "";
        if (supplierInfo) supplierInfo.style.display = "none";

        activeSupplierIndex = -1;
        cariSupplierInventaris(keyword);
    });

    // EVENT KEYBOARD: ATAS, BAWAH, ENTER, ESCAPE
    input.addEventListener("keydown", navigasiSupplier);

    // SEMBUNYIKAN HASIL JIKA KLIK DI LUAR SUPPLIER
    document.addEventListener("click", function(e) {
        if (!e.target.closest(".supplier-row")) {
            if (suggestions) suggestions.style.display = "none";
            activeSupplierIndex = -1;
        }
    });
}

/* =======================================================
   NAVIGASI KEYBOARD AUTOCOMPLETE SUPPLIER
======================================================= */

function navigasiSupplier(e) {
    const suggestions = document.getElementById("barang_supplier_suggestions");
    if (!suggestions || suggestions.style.display === "none") return;

    const items = suggestions.querySelectorAll(".suggest-item");
    if (!items.length) return;

    if (e.key === "ArrowDown") {
        e.preventDefault();
        activeSupplierIndex = activeSupplierIndex < items.length - 1
            ? activeSupplierIndex + 1
            : 0;
    } else if (e.key === "ArrowUp") {
        e.preventDefault();
        activeSupplierIndex = activeSupplierIndex > 0
            ? activeSupplierIndex - 1
            : items.length - 1;
    } else if (e.key === "Enter") {
        if (activeSupplierIndex < 0) return;
        e.preventDefault();
        pilihSupplierInventaris(supplierHasilData[activeSupplierIndex]);
        return;
    } else if (e.key === "Escape") {
        e.preventDefault();
        suggestions.style.display = "none";
        activeSupplierIndex = -1;
        return;
    } else {
        return;
    }

    items.forEach((item, index) => {
        item.classList.toggle("active", index === activeSupplierIndex);
    });

    items[activeSupplierIndex].scrollIntoView({
        block: "nearest"
    });
}


function hitungTotalPenerimaanBarang() {
    const rows = document.querySelectorAll(
        "#barang_detailBody .barang-detail-row"
    );

    let totalHarga = 0;
    let totalDiskon = 0;
    let totalPPN = 0;

    rows.forEach(row => {
        const qty = angkaBarang(row.querySelector(".barang-qty")?.value);
        const harga = angkaBarang(row.querySelector(".barang-harga")?.value);
        const diskonRp = angkaBarang(row.querySelector(".barang-diskon-rp")?.value);
        const ppnRp = angkaBarang(row.querySelector(".barang-ppn-rp")?.value);

        totalHarga += qty * harga;
        totalDiskon += diskonRp;
        totalPPN += ppnRp;
    });

    // HITUNG DPP
    const totalDPP = Math.max(0, totalHarga - totalDiskon);

    // AMBIL TARIF PPH DARI MASTER
    const tarifPPH = Number(
        document.getElementById("barang_tarif_pph")?.value || 0
    );

    // HITUNG PPH
    const totalPPH = totalDPP * tarifPPH / 100;

    // TOTAL SEBELUM PPH
    const subtotal = totalHarga - totalDiskon + totalPPN;

    // TOTAL AKHIR SETELAH PPH
    const totalPenerimaan = subtotal - totalPPH;

    const setNilai = (id, nilai) => {
        const el = document.getElementById(id);
        if (!el) return;

        if (el.tagName === "STRONG") {
            el.textContent = "Rp " + formatAngkaBarang(nilai);
        } else {
            el.value = formatAngkaBarang(nilai);
        }
    };

    // TOTAL TABEL
    setNilai("barang_tot_harga", totalHarga);
    setNilai("barang_tot_diskon_rp", totalDiskon);
    setNilai("barang_tot_ppn_rp", totalPPN);
    setNilai("barang_tot_subtotal", subtotal);

    // RINGKASAN PENERIMAAN
    setNilai("barang_summary_harga", totalHarga);
    setNilai("barang_summary_diskon", totalDiskon);
    setNilai("barang_summary_ppn", totalPPN);
    setNilai("barang_summary_pph", totalPPH);
    setNilai("barang_summary_total", totalPenerimaan);
}


function angkaBarang(value) {
    if (value === null || value === undefined || value === "") return 0;

    let angka = String(value).replace(/[^\d.,-]/g, "");

    if (angka.includes(",")) {
        angka = angka.replace(/\./g, "").replace(",", ".");
    } else {
        angka = angka.replace(/\./g, "");
    }

    return parseFloat(angka) || 0;
}

function formatAngkaBarang(value) {
    return new Intl.NumberFormat("id-ID", {
        maximumFractionDigits: 2
    }).format(value || 0);
}

function initPerhitunganDetailBarang(row) {
    const qty = row.querySelector(".barang-qty");
    const harga = row.querySelector(".barang-harga");
    const diskonPersen = row.querySelector(".barang-diskon-persen");
    const diskonRp = row.querySelector(".barang-diskon-rp");
    const ppnPersen = row.querySelector(".barang-ppn-persen");
    const ppnRp = row.querySelector(".barang-ppn-rp");
    const subtotal = row.querySelector(".barang-subtotal");

    function hitung() {
        const jumlah = Math.max(0, angkaBarang(qty.value));
        const hargaSatuan = Math.max(0, angkaBarang(harga.value));
        const diskon = Math.min(100, Math.max(0, angkaBarang(diskonPersen.value)));
        const ppn = Math.max(0, angkaBarang(ppnPersen.value));

        const totalHarga = jumlah * hargaSatuan;
        const nilaiDiskon = totalHarga * diskon / 100;
        const dasarPPN = totalHarga - nilaiDiskon;
        const nilaiPPN = dasarPPN * ppn / 100;
        const nilaiSubtotal = dasarPPN + nilaiPPN;

        diskonRp.value = formatAngkaBarang(nilaiDiskon);
        ppnRp.value = formatAngkaBarang(nilaiPPN);
        subtotal.value = formatAngkaBarang(nilaiSubtotal);

        hitungTotalPenerimaanBarang();
    }

    [qty, harga, diskonPersen, ppnPersen].forEach(input => {
        if (!input) return;

        input.addEventListener("input", hitung);
        input.addEventListener("change", hitung);
    });

    hitung();
}


function initNavigasiEnterBarang(row) {
    const qty = row.querySelector(".barang-qty");
    const harga = row.querySelector(".barang-harga");
    const diskon = row.querySelector(".barang-diskon-persen");
    const ppn = row.querySelector(".barang-ppn-persen");

    const navigasi = [
        { el: qty, next: harga },
        { el: harga, next: diskon },
        { el: diskon, next: ppn }
    ];

    navigasi.forEach(item => {
        if (!item.el) return;

        item.el.addEventListener("keydown", function(e) {
            if (e.key !== "Enter") return;

            e.preventDefault();
            item.next?.focus();
            item.next?.select?.();
        });
    });

    if (ppn) {
        ppn.addEventListener("keydown", function(e) {
            if (e.key !== "Enter") return;

            e.preventDefault();

            const rowBaru = tambahBarisDetailBarang();

            if (rowBaru) {
                const namaBarang = rowBaru.querySelector(".barang-nama");
                namaBarang?.focus();
            }
        });
    }
}

// =========================================
// LOAD MASTER PPH
// =========================================


async function initMasterPPH() {
    const select = document.getElementById("barang_jenis_pph");
    const tarifInput = document.getElementById("barang_tarif_pph");

    if (!select || !tarifInput) return;

    try {
        const response = await fetch(
            "/api/inventaris/penerimaan_barang/master-pph"
        );

        if (!response.ok) {
            throw new Error("Gagal mengambil master PPh");
        }

        const result = await response.json();

        select.innerHTML = `
            <option value="">Pilih Jenis PPh</option>
        `;

        result.forEach(pph => {
            const tarif = Number(pph.tarif || 0);
            const option = document.createElement("option");

            option.value = pph.id;
            option.textContent = `${pph.nama} (${formatAngkaBarang(tarif)}%)`;
            option.dataset.tarif = tarif;
            option.dataset.dasar = pph.dasar_perhitungan || "DPP";

            select.appendChild(option);
        });

    } catch (error) {
        console.error("Gagal load Master PPh:", error);
        select.innerHTML = `
            <option value="">Gagal memuat Master PPh</option>
        `;
    }

    // EVENT PILIH JENIS PPH
    select.addEventListener("change", function() {
        const selected = this.options[this.selectedIndex];

        if (!this.value) {
            tarifInput.value = "0";
        } else {
            tarifInput.value = String(Number(selected.dataset.tarif || 0));
        }

        hitungTotalPenerimaanBarang();
    });
}


/* =====================================================
   SIMPAN PENERIMAAN BARANG INVENTARIS
===================================================== */

async function simpanPenerimaanBarang() {
    const btn = document.getElementById("barang_btnSimpan");
    const supplierId = document.getElementById("barang_supplier_id")?.value;
    const tanggalMasuk = document.getElementById("barang_tanggal_masuk")?.value;
    const nomorFaktur = document.getElementById("barang_nomor_faktur")?.value.trim();
    const keterangan = document.getElementById("barang_keterangan")?.value.trim();
    const jenisPPH = document.getElementById("barang_jenis_pph")?.value || null;
    const tarifPPH = angkaBarang(document.getElementById("barang_tarif_pph")?.value);
    const rows = document.querySelectorAll("#barang_detailBody .barang-detail-row");

    // ==========================================
    // VALIDASI HEADER
    // ==========================================
    if (!supplierId) {
        await Swal.fire({
            icon: "warning",
            title: "Supplier Belum Dipilih",
            text: "Silakan pilih supplier terlebih dahulu.",
            confirmButtonText: "Mengerti"
        });
        return;
    }

    if (!tanggalMasuk) {
        await Swal.fire({
            icon: "warning",
            title: "Tanggal Belum Diisi",
            text: "Tanggal masuk wajib diisi.",
            confirmButtonText: "Mengerti"
        });
        return;
    }

    if (!rows.length) {
        await Swal.fire({
            icon: "warning",
            title: "Detail Masih Kosong",
            text: "Tambahkan minimal satu barang pada detail penerimaan.",
            confirmButtonText: "Mengerti"
        });
        return;
    }

    // ==========================================
    // VALIDASI DETAIL
    // ==========================================
    const detail = [];
    let errorValidasi = "";

    rows.forEach((row, index) => {
        if (errorValidasi) return;

        const barangId = row.querySelector(".barang-id")?.value;
        const qtyBesar = angkaBarang(row.querySelector(".barang-qty")?.value);
        const hargaBesar = angkaBarang(row.querySelector(".barang-harga")?.value);
        const diskonPersen = angkaBarang(row.querySelector(".barang-diskon-persen")?.value);
        const ppnPersen = angkaBarang(row.querySelector(".barang-ppn-persen")?.value);

        if (!barangId) {
            errorValidasi = `Barang pada baris ${index + 1} belum dipilih.`;
            return;
        }

        if (qtyBesar <= 0) {
            errorValidasi = `Qty pada baris ${index + 1} harus lebih dari 0.`;
            return;
        }

        if (hargaBesar < 0) {
            errorValidasi = `Harga pada baris ${index + 1} tidak valid.`;
            return;
        }

        if (diskonPersen < 0 || diskonPersen > 100) {
            errorValidasi = `Diskon pada baris ${index + 1} tidak valid.`;
            return;
        }

        if (ppnPersen < 0 || ppnPersen > 100) {
            errorValidasi = `PPN pada baris ${index + 1} tidak valid.`;
            return;
        }

        detail.push({
            inv_barang_id: Number(barangId),
            qty_besar: qtyBesar,
            harga_besar: hargaBesar,
            diskon_persen: diskonPersen,
            ppn_persen: ppnPersen
        });
    });

    if (errorValidasi) {
        await Swal.fire({
            icon: "warning",
            title: "Validasi Detail Barang",
            text: errorValidasi,
            confirmButtonText: "Mengerti"
        });
        return;
    }

    // ==========================================
    // PAYLOAD
    // ==========================================
    const payload = {
        supplier_id: Number(supplierId),
        nomor_faktur: nomorFaktur || null,
        tanggal_masuk: tanggalMasuk,
        jenis_pph_id: jenisPPH ? Number(jenisPPH) : null,
        tarif_pph: tarifPPH,
        keterangan: keterangan || null,
        detail: detail
    };

    // ==========================================
    // KONFIRMASI SIMPAN
    // ==========================================
    const konfirmasi = await Swal.fire({
        icon: "question",
        title: "Simpan Penerimaan Barang?",
        text: "Pastikan seluruh data penerimaan barang sudah benar.",
        showCancelButton: true,
        confirmButtonText: "Ya, Simpan",
        cancelButtonText: "Periksa Kembali",
        confirmButtonColor: "#084772",
        cancelButtonColor: "#64748b",
        reverseButtons: true
    });

    if (!konfirmasi.isConfirmed) return;

    // ==========================================
    // LOADING
    // ==========================================
    if (btn) {
        btn.disabled = true;
        btn.dataset.oldText = btn.innerHTML;
        btn.innerHTML = "Menyimpan...";
    }

    Swal.fire({
        title: "Menyimpan Penerimaan",
        text: "Mohon tunggu, data sedang diproses.",
        allowOutsideClick: false,
        allowEscapeKey: false,
        didOpen: () => {
            Swal.showLoading();
        }
    });

    try {
        const response = await fetch(
            "/api/inventaris/penerimaan_barang/save",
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
            throw new Error(
                result.message || "Gagal menyimpan penerimaan barang."
            );
        }

        // ==========================================
        // BERHASIL
        // ==========================================
        Swal.close();

        closeModalPenerimaan();

        if (typeof loadPenerimaanBarang === "function") {
            loadPenerimaanBarang();
        } else if (typeof loadDaftarPenerimaanBarang === "function") {
            loadDaftarPenerimaanBarang();
        }

        await Swal.fire({
            icon: "success",
            title: "Berhasil!",
            html: `
                <p>${escapeHtmlBarang(result.message || "Penerimaan barang berhasil disimpan.")}</p>
                <div style="
                    background:#f0f9ff;
                    border:1px solid #bae6fd;
                    border-radius:8px;
                    padding:12px;
                    margin-top:12px;
                ">
                    <small style="color:#64748b;">Nomor Penerimaan</small>
                    <div style="
                        color:#084772;
                        font-size:17px;
                        font-weight:700;
                        margin-top:5px;
                    ">
                        ${escapeHtmlBarang(
                            result.nomor_penerimaan ||
                            result.data?.nomor_penerimaan ||
                            "-"
                        )}
                    </div>
                </div>
            `,
            confirmButtonText: "Selesai",
            confirmButtonColor: "#084772"
        });

    } catch (error) {
        console.error("ERROR SIMPAN PENERIMAAN BARANG:", error);

        Swal.close();

        await Swal.fire({
            icon: "error",
            title: "Gagal Menyimpan",
            text: error.message || "Terjadi kesalahan saat menyimpan penerimaan barang.",
            confirmButtonText: "Tutup",
            confirmButtonColor: "#084772"
        });

    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = btn.dataset.oldText || "Simpan";
        }
    }
}


/* =====================================================
   GET LIST PENERIMAAN BARANG
===================================================== */

let timerSearchPenerimaanBarang = null;

function initListPenerimaanBarang() {
    const start = document.getElementById("barang_filterStart");
    const end = document.getElementById("barang_filterEnd");
    const search = document.getElementById("barang_filterSearch");

    if (start) {
        start.addEventListener("change", loadPenerimaanBarang);
    }

    if (end) {
        end.addEventListener("change", loadPenerimaanBarang);
    }

    if (search) {
        search.addEventListener("input", function() {
            clearTimeout(timerSearchPenerimaanBarang);
            timerSearchPenerimaanBarang = setTimeout(
                loadPenerimaanBarang,
                350
            );
        });
    }

    loadPenerimaanBarang();
}

/* =====================================================
   LOAD DATA PENERIMAAN BARANG
===================================================== */

async function loadPenerimaanBarang() {
    const tbody = document.getElementById("barang_listPenerimaan");
    const empty = document.getElementById("barang_emptyState");
    const start = document.getElementById("barang_filterStart")?.value;
    const end = document.getElementById("barang_filterEnd")?.value;
    const search = document.getElementById("barang_filterSearch")?.value.trim() || "";

    if (!tbody) return;

    tbody.innerHTML = `
        <tr>
            <td colspan="13" class="text-center">
                Memuat data penerimaan...
            </td>
        </tr>
    `;

    try {
        const params = new URLSearchParams();

        if (start) params.append("start", start);
        if (end) params.append("end", end);
        if (search) params.append("q", search);

        const response = await fetch(
            `/api/inventaris/penerimaan_barang?${params.toString()}`
        );

        if (!response.ok) {
            throw new Error("Gagal mengambil data penerimaan barang.");
        }

        const result = await response.json();

        if (result.status !== "success") {
            throw new Error(
                result.message || "Gagal mengambil data penerimaan barang."
            );
        }

        renderListPenerimaanBarang(result.data || []);

    } catch (error) {
        console.error("ERROR GET PENERIMAAN BARANG:", error);

        tbody.innerHTML = `
            <tr>
                <td colspan="13" class="text-center text-danger">
                    Gagal mengambil data penerimaan barang.
                </td>
            </tr>
        `;

        if (empty) {
            empty.style.display = "none";
        }

        Swal.fire({
            icon: "error",
            title: "Gagal Memuat Data",
            text: error.message || "Terjadi kesalahan saat mengambil data penerimaan barang.",
            confirmButtonText: "Tutup",
            confirmButtonColor: "#084772"
        });
    }
}



function formatAngkaDetailBarang(value) {
    return Number(value || 0).toLocaleString("id-ID", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

function formatRupiahDetailBarang(value) {
    const angka = Number(value || 0);

    return `
        <span class="detail-rupiah">
            <span class="rupiah-prefix">Rp</span>
            <span class="rupiah-value">
                ${angka.toLocaleString("id-ID", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2
                })}
            </span>
        </span>
    `;
}

/* =====================================================
   FORMAT RUPIAH LIST
===================================================== */

function formatRupiahPenerimaanBarang(nilai) {
    return "Rp " + Number(nilai || 0).toLocaleString("id-ID", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2
    });
}

/* =====================================================
   RENDER LIST PENERIMAAN BARANG
===================================================== */

function renderListPenerimaanBarang(data) {
    const tbody = document.getElementById("barang_listPenerimaan");
    const empty = document.getElementById("barang_emptyState");

    if (!tbody) return;

    tbody.innerHTML = "";

    if (!data.length) {
        if (empty) empty.style.display = "block";
        return;
    }

    if (empty) empty.style.display = "none";

    const permissions = window.PERMISSIONS_BARANG || {};

    data.forEach((item, index) => {
        const tr = document.createElement("tr");
        const id = Number(item.inv_penerimaan_barang_id);
        const status = item.status_pembayaran || "Belum Dibayar";

        // =============================================
        // STATUS PEMBAYARAN
        // =============================================
        let statusClass = "belum-dibayar";

        if (status === "Lunas") {
            statusClass = "lunas";
        } else if (status === "Belum Lunas") {
            statusClass = "sebagian";
        }

        // =============================================
        // AKSI BERDASARKAN HAK AKSES DAN STATUS
        // =============================================
        let aksi = "";

        // DETAIL - can_view
        if (permissions.can_view) {
            aksi += `
                <img src="/static/icons/resep.png"
                     class="aksi-icon"
                     title="Detail Penerimaan"
                     onclick="lihatDetailPenerimaanBarang(${id})">
            `;
        }

        // PEMBAYARAN - can_add
        // Muncul jika Belum Dibayar atau Belum Lunas
        if (
            permissions.can_add &&
            (status === "Belum Dibayar" || status === "Belum Lunas")
        ) {
            aksi += `
                <span class="aksi-icon-wrapper"
                      title="Pembayaran Supplier"
                      onclick="bukaPembayaranSupplierBarang(${id})">
                    <i class="fas fa-money-bill-wave aksi-icon-payment"></i>
                </span>
            `;
        }

        // RETUR - can_add
        // Hanya muncul jika pembayaran sudah Lunas
        if (
            permissions.can_add &&
            status === "Lunas"
        ) {
            aksi += `
                <img src="/static/icons/mutasi_obat.png"
                     class="aksi-icon"
                     title="Retur Penerimaan Barang"
                     onclick="returPenerimaanBarang(${id})">
            `;
        }

        // HAPUS - can_delete
        // Hanya muncul jika Belum Dibayar
        if (
            permissions.can_delete &&
            status === "Belum Dibayar"
        ) {
            aksi += `
                <img src="/static/icons/hapus.png"
                     class="aksi-icon"
                     title="Hapus Penerimaan"
                     onclick="hapusPenerimaanBarang(${id})">
            `;
        }

        if (!aksi) {
            aksi = `<span class="text-muted">-</span>`;
        }

        // =============================================
        // RENDER ROW
        // =============================================
        tr.innerHTML = `
            <td class="text-center">${index + 1}</td>
            <td>${escapeHtmlBarang(item.nomor_penerimaan)}</td>
            <td>${escapeHtmlBarang(item.tanggal_terima)}</td>
            <td>${escapeHtmlBarang(item.supplier)}</td>
            <td>${escapeHtmlBarang(item.nomor_faktur || "-")}</td>
            <td class="text-end">${formatRupiahPenerimaanBarang(item.total_harga)}</td>
            <td class="text-end">${formatRupiahPenerimaanBarang(item.total_diskon)}</td>
            <td class="text-end">${formatRupiahPenerimaanBarang(item.total_ppn)}</td>
            <td class="text-end">${formatRupiahPenerimaanBarang(item.total_pph)}</td>
            <td class="text-end fw-bold">${formatRupiahPenerimaanBarang(item.total_nilai)}</td>
            <td>${escapeHtmlBarang(item.user)}</td>
            <td>
                <span class="inv-status ${statusClass}">
                    ${escapeHtmlBarang(status)}
                </span>
            </td>
            <td>
                <div class="aksi-container">
                    ${aksi}
                </div>
            </td>
        `;

        tbody.appendChild(tr);
    });
}

/* =====================================================
   ESCAPE HTML
===================================================== */
function escapeHtmlBarang(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}


/* =====================================================
   DETAIL PENERIMAAN BARANG
===================================================== */

async function lihatDetailPenerimaanBarang(id) {
    Swal.fire({
        title: "Memuat Detail Penerimaan...",
        allowOutsideClick: false,
        didOpen: () => Swal.showLoading()
    });

    try {
        const response = await fetch(
            `/api/inventaris/penerimaan_barang/${id}/detail`
        );

        const result = await response.json();

        if (!response.ok || result.status !== "success") {
            throw new Error(
                result.message || "Gagal mengambil detail penerimaan barang."
            );
        }

        const header = result.header || {};
        const summary = result.summary || {};
        const detail = result.data || [];

        // FORMAT RUPIAH DETAIL - WAJIB 2 ANGKA DESIMAL
        const rupiah = value => formatRupiahDetailBarang(value);

        // FORMAT QTY DETAIL - WAJIB 2 ANGKA DESIMAL
        const formatQty = value => formatAngkaDetailBarang(value);

        // =============================================
        // INFORMASI HEADER
        // =============================================
        const headerHTML = `
            <div class="detail-barang-header">
                <div class="detail-barang-info">
                    <div class="detail-barang-item">
                        <label>No. Penerimaan</label>
                        <strong>${escapeHtmlBarang(header.nomor_penerimaan)}</strong>
                    </div>
                    <div class="detail-barang-item">
                        <label>Tanggal Terima</label>
                        <strong>${escapeHtmlBarang(header.tanggal_masuk)}</strong>
                    </div>
                    <div class="detail-barang-item">
                        <label>Supplier</label>
                        <strong>${escapeHtmlBarang(header.supplier)}</strong>
                    </div>
                    <div class="detail-barang-item">
                        <label>Kode Supplier</label>
                        <strong>${escapeHtmlBarang(header.supplier_kode || "-")}</strong>
                    </div>
                    <div class="detail-barang-item">
                        <label>Nomor Faktur</label>
                        <strong>${escapeHtmlBarang(header.nomor_faktur || "-")}</strong>
                    </div>
                    <div class="detail-barang-item">
                        <label>Nomor Telepon</label>
                        <strong>${escapeHtmlBarang(header.supplier_no_telp || "-")}</strong>
                    </div>
                    <div class="detail-barang-item detail-barang-full">
                        <label>Alamat Supplier</label>
                        <strong>${escapeHtmlBarang(header.supplier_alamat || "-")}</strong>
                    </div>
                    <div class="detail-barang-item">
                        <label>Jenis PPh</label>
                        <strong>${escapeHtmlBarang(header.jenis_pph || "-")}</strong>
                    </div>
                    <div class="detail-barang-item">
                        <label>Tarif PPh</label>
                        <strong>${Number(header.tarif_pph || 0)}%</strong>
                    </div>
                    <div class="detail-barang-item">
                        <label>User</label>
                        <strong>${escapeHtmlBarang(header.user || "-")}</strong>
                    </div>
                    <div class="detail-barang-item detail-barang-full">
                        <label>Keterangan</label>
                        <strong>${escapeHtmlBarang(header.keterangan || "-")}</strong>
                    </div>
                </div>
            </div>
        `;

        // =============================================
        // RINGKASAN KEUANGAN
        // =============================================
        const summaryHTML = `
            <div class="detail-barang-summary">
                <div class="detail-summary-card">
                    <label>Total Harga</label>
                    <strong>${rupiah(summary.total_harga)}</strong>
                </div>
                <div class="detail-summary-card">
                    <label>Total Diskon</label>
                    <strong>${rupiah(summary.total_diskon)}</strong>
                </div>
                <div class="detail-summary-card">
                    <label>Total PPN</label>
                    <strong>${rupiah(summary.total_ppn)}</strong>
                </div>
                <div class="detail-summary-card">
                    <label>Total PPh</label>
                    <strong>${rupiah(summary.total_pph)}</strong>
                </div>
                <div class="detail-summary-card highlight">
                    <label>Total Nilai Penerimaan</label>
                    <strong>${rupiah(summary.total_nilai)}</strong>
                </div>
            </div>
        `;

        // =============================================
        // TABEL DETAIL BARANG
        // =============================================
        let detailHTML = "";

        if (detail.length) {
            detailHTML = detail.map(item => `
                <tr>
                    <td class="text-center">${item.no}</td>
                    <td>${escapeHtmlBarang(item.kode_barang)}</td>
                    <td class="text-start">${escapeHtmlBarang(item.nama_barang)}</td>
                    <td>${escapeHtmlBarang(item.tipe)}</td>

                    <td class="text-end">${formatQty(item.qty_besar)}</td>
                    <td>${escapeHtmlBarang(item.satuan_besar)}</td>
                    <td class="text-end">${rupiah(item.harga_besar)}</td>

                    <td class="text-end">${formatQty(item.qty_kecil)}</td>
                    <td>${escapeHtmlBarang(item.satuan_kecil)}</td>
                    <td class="text-end">${rupiah(item.harga_kecil)}</td>

                    <td class="text-end">${formatQty(item.konversi_satuan || 1)}</td>

                    <td class="text-end">${formatQty(item.diskon_persen)}%</td>
                    <td class="text-end">${rupiah(item.diskon_rp)}</td>

                    <td class="text-end">${formatQty(item.ppn_persen)}%</td>
                    <td class="text-end">${rupiah(item.ppn_rp)}</td>

                    <td class="text-end fw-bold">${rupiah(item.subtotal)}</td>
                </tr>
            `).join("");
        } else {
            detailHTML = `
                <tr>
                    <td colspan="16" class="text-center">
                        Tidak ada detail barang
                    </td>
                </tr>
            `;
        }

        const tableHTML = `
            <div class="detail-barang-table-wrapper">
                <table class="detail-barang-table">
                    <thead>
                        <tr>
                            <th rowspan="2">No.</th>
                            <th rowspan="2">Kode Barang</th>
                            <th rowspan="2">Nama Barang</th>
                            <th rowspan="2">Tipe</th>
                            <th colspan="3">Satuan Besar</th>
                            <th colspan="3">Satuan Kecil</th>
                            <th rowspan="2">Konversi</th>
                            <th colspan="2">Diskon</th>
                            <th colspan="2">PPN</th>
                            <th rowspan="2">Subtotal</th>
                        </tr>
                        <tr>
                            <th>Qty</th>
                            <th>Satuan</th>
                            <th>Harga</th>
                            <th>Qty</th>
                            <th>Satuan</th>
                            <th>Harga</th>
                            <th>%</th>
                            <th>Rupiah</th>
                            <th>%</th>
                            <th>Rupiah</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${detailHTML}
                    </tbody>
                </table>
            </div>
        `;

        // =============================================
        // TAMPILKAN POPUP
        // =============================================
        Swal.fire({
            title: "Detail Penerimaan Barang",
            html: `
                <div class="detail-barang-popup">
                    ${headerHTML}

                    <div class="detail-barang-section-title">
                        Ringkasan Penerimaan
                    </div>
                    ${summaryHTML}

                    <div class="detail-barang-section-title">
                        Rincian Barang
                    </div>
                    ${tableHTML}
                </div>
            `,
            width: "95%",
            confirmButtonText: "Tutup",
            confirmButtonColor: "#0D5B78",
            customClass: {
                popup: "popup-detail-penerimaan-barang"
            }
        });

    } catch (error) {
        console.error("ERROR DETAIL PENERIMAAN BARANG:", error);

        Swal.fire({
            icon: "error",
            title: "Gagal",
            text: error.message || "Terjadi kesalahan saat mengambil detail penerimaan barang.",
            confirmButtonText: "Tutup"
        });
    }
}



/* =====================================================
   VERIFIKASI HAPUS PENERIMAAN BARANG
===================================================== */
async function hapusPenerimaanBarang(penerimaanId) {
    const permissions = window.PERMISSIONS_BARANG || {};

    if (!permissions.can_delete) {
        Swal.fire({
            icon: "warning",
            title: "Akses Ditolak",
            text: "Anda tidak memiliki hak akses untuk menghapus penerimaan barang."
        });
        return;
    }

    Swal.fire({
        title: "Memeriksa Stok...",
        text: "Mohon tunggu, sedang memeriksa stok dan pencatatan aset.",
        allowOutsideClick: false,
        allowEscapeKey: false,
        showConfirmButton: false,
        didOpen: () => Swal.showLoading()
    });

    try {
        const response = await fetch(
            `/api/inventaris/penerimaan_barang/${penerimaanId}/verifikasi-hapus`,
            {
                method: "GET",
                headers: {
                    "Accept": "application/json"
                }
            }
        );

        const result = await response.json();

        if (!response.ok || result.status !== "success") {
            throw new Error(
                result.message || "Gagal melakukan verifikasi penerimaan barang."
            );
        }

        Swal.close();

        tampilkanPopupVerifikasiStokBarang(result);

    } catch (error) {
        Swal.close();

        console.error("ERROR VERIFIKASI HAPUS BARANG:", error);

        Swal.fire({
            icon: "error",
            title: "Verifikasi Gagal",
            text: error.message || "Terjadi kesalahan saat memeriksa stok barang."
        });
    }
}


/* =====================================================
   POPUP HASIL VERIFIKASI STOK PENERIMAAN BARANG
===================================================== */
function tampilkanPopupVerifikasiStokBarang(data) {
    const detail = data.detail || [];
    const bolehHapus = data.boleh_hapus === true;

    const formatQty = value => Number(value || 0).toLocaleString("id-ID", {
        maximumFractionDigits: 4
    });

    const rows = detail.map((item, index) => {
        const statusText = item.stok_sesuai ? "SESUAI" : "STOK TIDAK SESUAI";
        const statusClass = item.stok_sesuai ? "success" : "danger";

        return `
            <tr>
                <td>${index + 1}</td>
                <td>
                    <strong>${escapeHtmlBarang(item.kode_barang)}</strong><br>
                    ${escapeHtmlBarang(item.nama_barang)}
                </td>
                <td>${escapeHtmlBarang(item.nomor_batch || "-")}</td>
                <td>
                    ${formatQty(item.qty_besar)}
                    ${escapeHtmlBarang(item.satuan_besar)}
                </td>
                <td>
                    ${formatQty(item.qty_kecil)}
                    ${escapeHtmlBarang(item.satuan_kecil)}
                </td>
                <td>${formatQty(item.qty_masuk)}</td>
                <td>${formatQty(item.qty_sisa)}</td>
                <td>
                    <span class="verifikasi-status ${statusClass}">
                        ${statusText}
                    </span>
                </td>
            </tr>
        `;
    }).join("");

    Swal.fire({
        title: "Verifikasi Penerimaan Barang",
        icon: bolehHapus ? "success" : "warning",
        width: "1100px",
        customClass: {
            popup: "swal-verifikasi-stok"
        },
        html: `
            <div class="verifikasi-header">
                <div class="verifikasi-info">
                    <small>No. Penerimaan</small>
                    <strong>${escapeHtmlBarang(data.nomor_penerimaan)}</strong>
                </div>
                <div class="verifikasi-info">
                    <small>Supplier</small>
                    <strong>${escapeHtmlBarang(data.supplier)}</strong>
                </div>
                <div class="verifikasi-info">
                    <small>Tanggal Terima</small>
                    <strong>${escapeHtmlBarang(data.tanggal_masuk)}</strong>
                </div>
            </div>

            <div class="verifikasi-summary-count">
                <span>
                    Total Detail:
                    <strong>${data.total_detail || 0}</strong>
                </span>
                <span>
                    Sesuai:
                    <strong class="text-success">${data.total_sesuai || 0}</strong>
                </span>
                <span>
                    Tidak Sesuai:
                    <strong class="text-danger">${data.total_tidak_sesuai || 0}</strong>
                </span>
            </div>

            <div class="verifikasi-table-wrapper">
                <table class="verifikasi-table">
                    <thead>
                        <tr>
                            <th>No</th>
                            <th>Barang</th>
                            <th>Nomor Batch</th>
                            <th>Qty Besar</th>
                            <th>Qty Kecil</th>
                            <th>Qty Masuk</th>
                            <th>Qty Sisa</th>
                            <th>Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${rows}
                    </tbody>
                </table>
            </div>

            <div class="verifikasi-summary ${bolehHapus ? "success" : "danger"}">
                <strong>
                    ${bolehHapus ? "Penerimaan Dapat Dihapus" : "Penerimaan Tidak Dapat Dihapus"}
                </strong>
                <p>
                    ${
                        bolehHapus
                            ? "Seluruh stok batch masih utuh dan sesuai dengan jumlah penerimaan. Penerimaan dapat dilanjutkan untuk dihapus."
                            : "Terdapat stok batch yang sudah digunakan atau jumlah stok tidak sesuai. Penerimaan tidak boleh dihapus."
                    }
                </p>
            </div>
        `,
        showCancelButton: true,
        showConfirmButton: bolehHapus,
        confirmButtonText: "Hapus Penerimaan",
        cancelButtonText: "Tutup",
        confirmButtonColor: "#084772",
        cancelButtonColor: "#64748b",
        reverseButtons: false,
        focusCancel: true
    }).then(result => {
        if (result.isConfirmed && bolehHapus) {
            prosesHapusPenerimaanBarang(data.inv_penerimaan_barang_id);
        }
    });
}


/* =====================================================
   PROSES DELETE PENERIMAAN BARANG
===================================================== */
async function prosesHapusPenerimaanBarang(penerimaanId) {
    const permissions = window.PERMISSIONS_BARANG || {};

    if (!permissions.can_delete) {
        Swal.fire({
            icon: "warning",
            title: "Akses Ditolak",
            text: "Anda tidak memiliki hak akses untuk menghapus penerimaan barang."
        });
        return;
    }

    Swal.fire({
        title: "Menghapus Penerimaan...",
        text: "Sedang menghapus data penerimaan dan batch stok.",
        allowOutsideClick: false,
        allowEscapeKey: false,
        showConfirmButton: false,
        didOpen: () => Swal.showLoading()
    });

    try {
        const response = await fetch(
            `/api/inventaris/penerimaan_barang/${penerimaanId}/hapus`,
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
                result.message || "Gagal menghapus penerimaan barang."
            );
        }

        await Swal.fire({
            icon: "success",
            title: "Berhasil Dihapus",
            text: result.message || "Penerimaan barang berhasil dihapus.",
            confirmButtonText: "OK",
            confirmButtonColor: "#084772"
        });

        // REFRESH DAFTAR PENERIMAAN
        loadPenerimaanBarang();

    } catch (error) {
        console.error("ERROR DELETE PENERIMAAN BARANG:", error);

        Swal.fire({
            icon: "error",
            title: "Gagal Menghapus",
            text: error.message || "Terjadi kesalahan saat menghapus penerimaan barang."
        });
    }
}
