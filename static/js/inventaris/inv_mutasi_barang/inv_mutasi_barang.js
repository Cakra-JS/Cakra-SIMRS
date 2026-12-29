
/* =======================================================
   MUTASI BARANG - INVENTARIS
   DSmartHealth
======================================================= */

/* =======================================================
   INITIALIZE MUTASI BARANG
======================================================= */

document.addEventListener("DOMContentLoaded", function() {
    initTanggalFilterMutasi();
    initTanggalMutasi();
    loadRuanganMutasi();
    initModalMutasi();
    initTambahBarangMutasi();
    initSimpanMutasi();
    initFilterDaftarMutasi();
    loadDaftarMutasi();

});

/* =======================================================
   DEFAULT TANGGAL = HARI INI
======================================================= */

function todayLocalMutasi() {
    const d = new Date();

    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");

    return `${yyyy}-${mm}-${dd}`;
}

/* =======================================================
   SET DEFAULT TANGGAL FILTER
======================================================= */

function initTanggalFilterMutasi() {
    const start = document.getElementById("invMutasi_filterTanggalMulai");
    const end = document.getElementById("invMutasi_filterTanggalSelesai");

    if (start && !start.value) {
        start.value = todayLocalMutasi();
    }

    if (end && !end.value) {
        end.value = todayLocalMutasi();
    }
}

/* =======================================================
   DEFAULT TANGGAL MUTASI = HARI INI
======================================================= */

function initTanggalMutasi() {
    const tanggalMutasi = document.getElementById("invMutasi_tanggalTransaksi");

    if (!tanggalMutasi) return;

    const now = new Date();

    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");

    const hh = String(now.getHours()).padStart(2, "0");
    const mi = String(now.getMinutes()).padStart(2, "0");

    tanggalMutasi.value = `${yyyy}-${mm}-${dd}T${hh}:${mi}`;
}


/* =======================================================
   LOAD MASTER RUANGAN
======================================================= */

/* =======================================================
   LOAD MASTER RUANGAN TUJUAN
======================================================= */

async function loadRuanganMutasi() {
    const tujuan = document.getElementById("invMutasi_ruanganTujuan");

    if (!tujuan) return;

    try {
        const response = await fetch(
            "/api/inventaris/mutasi_barang/ruangan/list"
        );

        const result = await response.json();

        if (!response.ok || result.status !== "success") {
            throw new Error(
                result.message || "Gagal mengambil data ruangan."
            );
        }

        const data = result.data || [];

        const ruanganAsalId = String(
            window.INV_MUTASI_RUANGAN_ASAL_ID || ""
        );

        tujuan.innerHTML = '<option value="">Pilih ruangan tujuan</option>';

        data.forEach(function(item) {

            // Ruangan asal tidak boleh menjadi tujuan
            if (String(item.ruangan_id) === ruanganAsalId) {
                return;
            }

            const option = document.createElement("option");
            option.value = item.ruangan_id;
            option.textContent = item.ruangan_nama;

            tujuan.appendChild(option);
        });

    } catch (error) {
        console.error("ERROR LOAD RUANGAN MUTASI:", error);
        alert(error.message);
    }
}

/* =======================================================
   VALIDASI RUANGAN TUJUAN
======================================================= */

function initValidasiRuanganMutasi() {
    const tujuan = document.getElementById("invMutasi_ruanganTujuan");

    if (!tujuan) return;

    tujuan.addEventListener("change", function() {
        const ruanganAsalId = String(
            window.INV_MUTASI_RUANGAN_ASAL_ID || ""
        );

        if (tujuan.value && tujuan.value === ruanganAsalId) {
            alert("Ruangan tujuan tidak boleh sama dengan ruangan asal.");
            tujuan.value = "";
        }
    });
}

/* =======================================================
   INITIALIZE MODAL MUTASI
======================================================= */

function initModalMutasi() {
    const btnBuka = document.getElementById("invMutasi_btnBukaModal");
    const btnTutup = document.getElementById("invMutasi_btnTutupModal");
    const btnBatal = document.getElementById("invMutasi_btnBatal");
    const modal = document.getElementById("invMutasi_modalForm");

    if (!modal) return;

    if (btnBuka) {
        btnBuka.addEventListener("click", function() {
            bukaModalMutasi();
        });
    }

    if (btnTutup) {
        btnTutup.addEventListener("click", function() {
            tutupModalMutasi();
        });
    }

    if (btnBatal) {
        btnBatal.addEventListener("click", function() {
            tutupModalMutasi();
        });
    }

    modal.addEventListener("click", function(e) {
        if (e.target === modal) {
            tutupModalMutasi();
        }
    });

    document.addEventListener("keydown", function(e) {
        if (e.key === "Escape" && modal.style.display !== "none") {
            tutupModalMutasi();
        }
    });
}

/* =======================================================
   BUKA MODAL MUTASI
======================================================= */

/* =======================================================
   BUKA MODAL MUTASI
======================================================= */

function bukaModalMutasi() {
    const modal = document.getElementById("invMutasi_modalForm");

    if (!modal) return;

    modal.style.display = "flex";

    initTanggalMutasi();

    // Reset detail saat membuka transaksi baru
    dataDetailMutasi = [];

    // Langsung sediakan satu baris kosong
    tambahBarisKosongMutasi();
}

/* =======================================================
   TUTUP MODAL MUTASI
======================================================= */

function tutupModalMutasi() {
    const modal = document.getElementById("invMutasi_modalForm");

    if (!modal) return;

    modal.style.display = "none";
}

/* =======================================================
   STATE DETAIL BARANG MUTASI
======================================================= */

let dataDetailMutasi = [];

/* =======================================================
   INITIALIZE TAMBAH BARANG MUTASI
======================================================= */

function initTambahBarangMutasi() {
    const btn = document.getElementById("invMutasi_btnTambahBarang");

    if (!btn) return;

    btn.addEventListener("click", function() {
        tambahBarisKosongMutasi();
    });
}

/* =======================================================
   TAMBAH BARIS KOSONG MUTASI
======================================================= */

function tambahBarisKosongMutasi() {
    const tbody = document.getElementById("invMutasi_tabelDetailBody");

    if (!tbody) return;

    const index = dataDetailMutasi.length;

    dataDetailMutasi.push({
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
        qty_mutasi: 0,
        satuan_mutasi_id: null
    });

    renderDetailMutasi();

    const inputNama = tbody.querySelector(
        `.invMutasi_namaInput[data-index="${index}"]`
    );

    if (inputNama) inputNama.focus();
}





/* =======================================================
   EVENT ESCAPE
======================================================= */

function eventEscapePopupMutasi(e) {
    if (e.key === "Escape" && popupMutasiAktif) {
        tutupPopupCariBarangMutasi();
    }
}


/* =======================================================
   CARI BARANG DARI API
======================================================= */

async function cariBarangMutasi(keyword) {
    const hasil = document.getElementById("invMutasi_hasilCariBarang");

    if (!hasil) return;

    hasil.innerHTML = `
        <div class="inv-mutasi-search-empty">
            Sedang mencari barang...
        </div>
    `;

    try {
        const ruanganAsalId = window.INV_MUTASI_RUANGAN_ASAL_ID || 12;

        const params = new URLSearchParams({
            ruangan_id: ruanganAsalId,
            q: keyword
        });

        const response = await fetch(
            `/api/inventaris/mutasi_barang/barang/search?${params}`
        );

        const result = await response.json();

        if (!response.ok || result.status !== "success") {
            throw new Error(result.message || "Gagal mencari barang.");
        }

        tampilkanHasilCariMutasi(result.data || []);

    } catch (error) {
        console.error("ERROR CARI BARANG MUTASI:", error);

        hasil.innerHTML = `
            <div class="inv-mutasi-search-empty">
                ${escapeMutasiHTML(error.message)}
            </div>
        `;
    }
}


/* =======================================================
   TAMPILKAN HASIL PENCARIAN
======================================================= */

function tampilkanHasilCariMutasi(data) {
    const hasil = document.getElementById("invMutasi_hasilCariBarang");

    if (!hasil) return;

    hasil.innerHTML = "";
    indexHasilMutasi = -1;

    const barangTersedia = data.filter(function(item) {
        return !dataDetailMutasi.some(function(detail) {
            return Number(detail.inv_barang_id) === Number(item.inv_barang_id);
        });
    });

    if (barangTersedia.length === 0) {
        hasil.innerHTML = `
            <div class="inv-mutasi-search-empty">
                Barang tidak ditemukan atau sudah ditambahkan.
            </div>
        `;
        return;
    }

    barangTersedia.forEach(function(item, index) {
        const div = document.createElement("div");

        div.className = "inv-mutasi-search-item";
        div.dataset.index = index;

        div.innerHTML = `
            <strong>${escapeMutasiHTML(item.nama_barang)}</strong>
            <small>
                ${escapeMutasiHTML(item.kode_barang)}
                | Stok: ${formatAngkaMutasi(item.stok_besar)}
                ${escapeMutasiHTML(item.satuan_besar)}
            </small>
        `;

        div.addEventListener("click", function() {
            pilihBarangMutasi(item);
        });

        hasil.appendChild(div);
    });

    window.HASIL_CARI_MUTASI = barangTersedia;
}


/* =======================================================
   NAVIGASI KEYBOARD POPUP
======================================================= */

function navigasiPopupMutasi(e) {
    const hasil = document.getElementById("invMutasi_hasilCariBarang");

    if (!hasil) return;

    const items = hasil.querySelectorAll(".inv-mutasi-search-item");

    if (!items.length) return;

    if (e.key === "ArrowDown") {
        e.preventDefault();

        indexHasilMutasi = Math.min(
            indexHasilMutasi + 1,
            items.length - 1
        );

    } else if (e.key === "ArrowUp") {
        e.preventDefault();

        indexHasilMutasi = Math.max(
            indexHasilMutasi - 1,
            0
        );

    } else if (e.key === "Enter") {
        e.preventDefault();

        if (indexHasilMutasi >= 0 && window.HASIL_CARI_MUTASI) {
            pilihBarangMutasi(
                window.HASIL_CARI_MUTASI[indexHasilMutasi]
            );
        }

        return;

    } else {
        return;
    }

    items.forEach(function(item, index) {
        item.classList.toggle(
            "active",
            index === indexHasilMutasi
        );
    });

    if (items[indexHasilMutasi]) {
        items[indexHasilMutasi].scrollIntoView({
            block: "nearest"
        });
    }
}



/* =======================================================
   RENDER TABEL DETAIL MUTASI
======================================================= */

/* =======================================================
   RENDER TABEL DETAIL MUTASI
======================================================= */

function renderDetailMutasi() {
    const tbody = document.getElementById("invMutasi_tabelDetailBody");

    if (!tbody) return;

    tbody.innerHTML = "";

    dataDetailMutasi.forEach(function(item, index) {
        const tr = document.createElement("tr");

        // =================================================
        // BARIS BARANG BELUM DIPILIH
        // =================================================

        if (!item.inv_barang_id) {
            tr.innerHTML = `
                <td>${index + 1}</td>
                <td>-</td>
                <td>
                    <input
                        type="text"
                        class="invMutasi_namaInput"
                        data-index="${index}"
                        placeholder="Ketik nama / kode barang..."
                        autocomplete="off"
                        style="width:100%; min-width:200px;"
                    >
                </td>
                <td>-</td>
                <td>-</td>
                <td>
                    <input
                        type="number"
                        class="invMutasi_qtyInput"
                        data-index="${index}"
                        disabled
                        placeholder="0"
                        style="width:100px"
                    >
                </td>
                <td>-</td>
                <td>
                    <button type="button"
                            class="btn-secondary"
                            onclick="hapusDetailMutasi(${index})">
                        ✕
                    </button>
                </td>
            `;

            tbody.appendChild(tr);
            return;
        }

        // =================================================
        // BARANG SUDAH DIPILIH
        // =================================================

        const opsiSatuan = `
            <option value="${item.satuan_besar_id}">
                ${escapeMutasiHTML(item.satuan_besar)}
            </option>
            ${
                Number(item.satuan_kecil_id) !== Number(item.satuan_besar_id)
                ? `<option value="${item.satuan_kecil_id}">
                    ${escapeMutasiHTML(item.satuan_kecil)}
                   </option>`
                : ""
            }
        `;

        tr.innerHTML = `
            <td>${index + 1}</td>
            <td>${escapeMutasiHTML(item.kode_barang)}</td>
            <td>${escapeMutasiHTML(item.nama_barang)}</td>
            <td>${escapeMutasiHTML(item.satuan_besar)}</td>
            <td class="invMutasi_stokTersedia">
                ${formatAngkaMutasi(item.stok_besar)}
                ${escapeMutasiHTML(item.satuan_besar)}
            </td>
            <td>
                <input
                    type="number"
                    class="invMutasi_qtyInput"
                    data-index="${index}"
                    min="0"
                    max="${item.stok_besar}"
                    step="any"
                    value="${item.qty_mutasi || ""}"
                    placeholder="0"
                    style="width:100px"
                >
            </td>
            <td>
                <select
                    class="invMutasi_satuanInput"
                    data-index="${index}">
                    ${opsiSatuan}
                </select>
            </td>
            <td>
                <button type="button"
                        class="btn-secondary"
                        onclick="hapusDetailMutasi(${index})">
                    ✕
                </button>
            </td>
        `;

        tbody.appendChild(tr);
    });

    // =====================================================
    // INITIALIZE AUTOCOMPLETE SETIAP BARIS KOSONG
    // =====================================================

    tbody.querySelectorAll(".invMutasi_namaInput").forEach(function(input) {
        initAutocompleteBarisMutasi(input);
    });

    // =====================================================
    // EVENT QTY MUTASI
    // =====================================================

    tbody.querySelectorAll(".invMutasi_qtyInput:not(:disabled)").forEach(function(input) {

        input.addEventListener("input", function() {
            const index = Number(this.dataset.index);
            const item = dataDetailMutasi[index];

            if (!item || !item.inv_barang_id) return;

            const select = tbody.querySelector(
                `.invMutasi_satuanInput[data-index="${index}"]`
            );

            const satuanId = Number(select.value);

            const stokMaksimal =
                satuanId === Number(item.satuan_kecil_id)
                    ? Number(item.stok_kecil)
                    : Number(item.stok_besar);

            let qty = Number(this.value || 0);

            if (qty < 0) qty = 0;

            if (qty > stokMaksimal) {
                alert("Qty mutasi melebihi stok tersedia.");
                qty = stokMaksimal;
                this.value = qty;
            }

            item.qty_mutasi = qty;
            item.satuan_mutasi_id = satuanId;

            hitungRingkasanMutasi();
        });

        // ENTER QTY = TAMBAH BARIS BARU
        input.addEventListener("keydown", function(e) {
            if (e.key !== "Enter") return;

            e.preventDefault();

            const index = Number(this.dataset.index);
            const item = dataDetailMutasi[index];

            if (!item || !item.inv_barang_id) return;

            if (Number(item.qty_mutasi) <= 0) {
                alert("Qty mutasi harus lebih dari 0.");
                this.focus();
                return;
            }

            tambahBarisKosongMutasi();
        });
    });

    // =====================================================
    // EVENT PERUBAHAN SATUAN
    // =====================================================

    tbody.querySelectorAll(".invMutasi_satuanInput").forEach(function(select) {
        select.addEventListener("change", function() {
            const index = Number(this.dataset.index);
            const item = dataDetailMutasi[index];

            item.satuan_mutasi_id = Number(this.value);
            item.qty_mutasi = 0;

            const qtyInput = tbody.querySelector(
                `.invMutasi_qtyInput[data-index="${index}"]`
            );

            if (qtyInput) {
                qtyInput.value = "";
            }

            const stokMaksimal =
                Number(this.value) === Number(item.satuan_kecil_id)
                    ? item.stok_kecil
                    : item.stok_besar;

            const stokCell = tbody.rows[index].querySelector(
                ".invMutasi_stokTersedia"
            );

            if (stokCell) {
                const satuanNama =
                    Number(this.value) === Number(item.satuan_kecil_id)
                        ? item.satuan_kecil
                        : item.satuan_besar;

                stokCell.textContent =
                    `${formatAngkaMutasi(stokMaksimal)} ${satuanNama}`;
            }

            hitungRingkasanMutasi();

            if (qtyInput) qtyInput.focus();
        });
    });

    hitungRingkasanMutasi();
}


/* =======================================================
   HAPUS DETAIL BARANG
======================================================= */

function hapusDetailMutasi(index) {
    dataDetailMutasi.splice(index, 1);
    renderDetailMutasi();
}


/* =======================================================
   HITUNG RINGKASAN MUTASI
======================================================= */

function hitungRingkasanMutasi() {

    const detailTerpilih = dataDetailMutasi.filter(function(item) {
        return item.inv_barang_id !== null;
    });

    const totalQty = detailTerpilih.reduce(function(total, item) {
        return total + Number(item.qty_mutasi || 0);
    }, 0);

    const totalStok = detailTerpilih.reduce(function(total, item) {
        return total + Number(item.stok_besar || 0);
    }, 0);

    const elStok = document.getElementById("invMutasi_totalStokTersedia");
    const elQty = document.getElementById("invMutasi_totalQtyMutasi");

    if (elStok) elStok.value = formatAngkaMutasi(totalStok);
    if (elQty) elQty.value = formatAngkaMutasi(totalQty);

    const asal = document.getElementById("invMutasi_ringkasanAsal");
    const tujuan = document.getElementById("invMutasi_ringkasanTujuan");
    const jenis = document.getElementById("invMutasi_ringkasanJumlahJenis");
    const total = document.getElementById("invMutasi_ringkasanTotalQty");

    if (asal) {
        asal.textContent =
            document.getElementById("invMutasi_ruanganAsal").value || "-";
    }

    if (tujuan) {
        const select = document.getElementById("invMutasi_ruanganTujuan");
        tujuan.textContent = select.options[select.selectedIndex]?.text || "-";
    }

    if (jenis) jenis.textContent = detailTerpilih.length;
    if (total) total.textContent = formatAngkaMutasi(totalQty);
}


/* =======================================================
   FORMAT ANGKA
======================================================= */

function formatAngkaMutasi(value) {
    return Number(value || 0).toLocaleString("id-ID", {
        maximumFractionDigits: 2
    });
}


/* =======================================================
   ESCAPE HTML
======================================================= */

function escapeMutasiHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, function(char) {
        return {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        }[char];
    });
}

/* =======================================================
   INITIALIZE AUTOCOMPLETE BARIS MUTASI
======================================================= */

function initAutocompleteBarisMutasi(input) {

    input.addEventListener("input", function() {
        clearTimeout(input._timerCari);

        const keyword = this.value.trim();

        if (keyword.length < 2) {
            tutupDropdownBarangMutasi();
            return;
        }

        input._timerCari = setTimeout(function() {
            cariAutocompleteBarangMutasi(input, keyword);
        }, 300);
    });

    input.addEventListener("keydown", function(e) {

        const dropdown = document.getElementById(
            "invMutasi_dropdownAutocomplete"
        );

        const items = dropdown
            ? dropdown.querySelectorAll(".invMutasi_autocompleteItem")
            : [];

        if (e.key === "ArrowDown" && items.length) {
            e.preventDefault();

            window.indexAutocompleteMutasi = Math.min(
                (window.indexAutocompleteMutasi ?? -1) + 1,
                items.length - 1
            );

            updateNavigasiAutocompleteMutasi(items);
        }

        else if (e.key === "ArrowUp" && items.length) {
            e.preventDefault();

            window.indexAutocompleteMutasi = Math.max(
                (window.indexAutocompleteMutasi ?? 0) - 1,
                0
            );

            updateNavigasiAutocompleteMutasi(items);
        }

        else if (e.key === "Enter") {
            e.preventDefault();

            if (items.length) {
                const index = window.indexAutocompleteMutasi ?? 0;
                const item = window.hasilAutocompleteMutasi?.[index];

                if (item) {
                    pilihAutocompleteBarangMutasi(input, item);
                }
            }
        }

        else if (e.key === "Escape") {
            tutupDropdownBarangMutasi();
        }
    });
}


/* =======================================================
   CARI AUTOCOMPLETE BARANG
======================================================= */

async function cariAutocompleteBarangMutasi(input, keyword) {

    try {
        const ruanganAsalId = window.INV_MUTASI_RUANGAN_ASAL_ID || 12;

        const params = new URLSearchParams({
            ruangan_id: ruanganAsalId,
            q: keyword
        });

        const response = await fetch(
            `/api/inventaris/mutasi_barang/barang/search?${params}`
        );

        const result = await response.json();

        if (!response.ok || result.status !== "success") {
            throw new Error(result.message || "Gagal mencari barang.");
        }

        if (!input.isConnected || input.value.trim() !== keyword) return;

        const data = (result.data || []).filter(function(item) {
            return !dataDetailMutasi.some(function(detail) {
                return Number(detail.inv_barang_id) === Number(item.inv_barang_id);
            });
        });

        tampilkanDropdownBarangMutasi(input, data);

    } catch (error) {
        console.error("ERROR AUTOCOMPLETE MUTASI:", error);
    }
}


/* =======================================================
   TAMPILKAN DROPDOWN AUTOCOMPLETE
======================================================= */

function tampilkanDropdownBarangMutasi(input, data) {

    tutupDropdownBarangMutasi();

    const dropdown = document.createElement("div");

    dropdown.id = "invMutasi_dropdownAutocomplete";

    dropdown.style.cssText = `
        position: fixed;
        z-index: 1000000;
        background: #ffffff;
        border: 1px solid #cbd5e1;
        border-radius: 8px;
        box-shadow: 0 8px 25px rgba(0,0,0,.18);
        max-height: 260px;
        overflow-y: auto;
        min-width: 250px;
    `;

    const rect = input.getBoundingClientRect();

    dropdown.style.left = `${rect.left}px`;
    dropdown.style.top = `${rect.bottom + 3}px`;
    dropdown.style.width = `${rect.width}px`;

    window.hasilAutocompleteMutasi = data;
    window.indexAutocompleteMutasi = 0;

    if (!data.length) {
        dropdown.innerHTML = `
            <div style="padding:12px;color:#64748b;text-align:center">
                Barang tidak ditemukan atau sudah ditambahkan.
            </div>
        `;
    }

    data.forEach(function(item, index) {

        const div = document.createElement("div");

        div.className = "invMutasi_autocompleteItem";

        div.style.cssText = `
            padding: 11px 13px;
            cursor: pointer;
            border-bottom: 1px solid #e5e7eb;
            font-size: 13px;
        `;

        div.innerHTML = `
            <strong style="display:block;color:#075985">
                ${escapeMutasiHTML(item.nama_barang)}
            </strong>
            <small style="color:#64748b">
                ${escapeMutasiHTML(item.kode_barang)}
                | Stok ${formatAngkaMutasi(item.stok_besar)}
                ${escapeMutasiHTML(item.satuan_besar)}
            </small>
        `;

        div.addEventListener("mouseenter", function() {
            window.indexAutocompleteMutasi = index;
            updateNavigasiAutocompleteMutasi(
                dropdown.querySelectorAll(".invMutasi_autocompleteItem")
            );
        });

        div.addEventListener("mousedown", function(e) {
            e.preventDefault();
            pilihAutocompleteBarangMutasi(input, item);
        });

        dropdown.appendChild(div);
    });

    document.body.appendChild(dropdown);

    updateNavigasiAutocompleteMutasi(
        dropdown.querySelectorAll(".invMutasi_autocompleteItem")
    );

    window.addEventListener("scroll", posisiDropdownMutasi, true);
    window.addEventListener("resize", posisiDropdownMutasi);
}


/* =======================================================
   UPDATE POSISI DROPDOWN
======================================================= */

function posisiDropdownMutasi() {
    const input = document.querySelector(".invMutasi_namaInput:focus");
    const dropdown = document.getElementById(
        "invMutasi_dropdownAutocomplete"
    );

    if (!input || !dropdown) return;

    const rect = input.getBoundingClientRect();

    dropdown.style.left = `${rect.left}px`;
    dropdown.style.top = `${rect.bottom + 3}px`;
    dropdown.style.width = `${rect.width}px`;
}


/* =======================================================
   NAVIGASI DROPDOWN
======================================================= */

function updateNavigasiAutocompleteMutasi(items) {
    items.forEach(function(item, index) {
        const aktif = index === window.indexAutocompleteMutasi;

        item.style.background = aktif ? "#e0f2fe" : "#ffffff";
    });
}


/* =======================================================
   PILIH BARANG AUTOCOMPLETE
======================================================= */

function pilihAutocompleteBarangMutasi(input, item) {

    const index = Number(input.dataset.index);

    const sudahAda = dataDetailMutasi.some(function(detail) {
        return Number(detail.inv_barang_id) === Number(item.inv_barang_id);
    });

    if (sudahAda) {
        alert("Barang tersebut sudah ditambahkan.");
        return;
    }

    dataDetailMutasi[index] = {
        inv_barang_id: item.inv_barang_id,
        kode_barang: item.kode_barang,
        nama_barang: item.nama_barang,
        stok_besar: Number(item.stok_besar || 0),
        stok_kecil: Number(item.stok_kecil || 0),
        satuan_besar: item.satuan_besar,
        satuan_kecil: item.satuan_kecil,
        satuan_besar_id: item.satuan_besar_id,
        satuan_kecil_id: item.satuan_kecil_id,
        konversi_satuan: Number(item.konversi_satuan || 1),
        qty_mutasi: 0,
        satuan_mutasi_id: item.satuan_besar_id
    };

    tutupDropdownBarangMutasi();

    renderDetailMutasi();

    const qtyInput = document.querySelector(
        `.invMutasi_qtyInput[data-index="${index}"]`
    );

    if (qtyInput) qtyInput.focus();
}


/* =======================================================
   TUTUP DROPDOWN
======================================================= */

function tutupDropdownBarangMutasi() {
    const dropdown = document.getElementById(
        "invMutasi_dropdownAutocomplete"
    );

    if (dropdown) dropdown.remove();

    window.removeEventListener("scroll", posisiDropdownMutasi, true);
    window.removeEventListener("resize", posisiDropdownMutasi);

    window.hasilAutocompleteMutasi = [];
    window.indexAutocompleteMutasi = -1;
}


/* =======================================================
   INITIALIZE SIMPAN MUTASI
======================================================= */

function initSimpanMutasi() {
    const btn = document.getElementById("invMutasi_btnSimpan");

    if (!btn) return;

    btn.addEventListener("click", function() {
        simpanMutasiBarang();
    });
}

/* =======================================================
   SIMPAN MUTASI BARANG
======================================================= */


/* =====================================================
   SIMPAN MUTASI BARANG
===================================================== */
async function simpanMutasiBarang() {

    const btn = document.getElementById("invMutasi_btnSimpan");

    const tanggal = document.getElementById("invMutasi_tanggalTransaksi");
    const asal = document.getElementById("invMutasi_ruanganAsalId");
    const tujuan = document.getElementById("invMutasi_ruanganTujuan");
    const keterangan = document.getElementById("invMutasi_keterangan");

    const detailTerpilih = dataDetailMutasi.filter(function(item) {
        return item.inv_barang_id !== null;
    });

    // =================================================
    // VALIDASI TANGGAL
    // =================================================

    if (!tanggal?.value) {
        await Swal.fire({
            icon: "warning",
            title: "Tanggal Belum Diisi",
            text: "Tanggal mutasi wajib diisi.",
            confirmButtonColor: "#084772"
        });

        tanggal?.focus();
        return;
    }

    // =================================================
    // VALIDASI RUANGAN TUJUAN
    // =================================================

    if (!tujuan?.value) {
        await Swal.fire({
            icon: "warning",
            title: "Ruangan Tujuan Belum Dipilih",
            text: "Silakan pilih ruangan tujuan terlebih dahulu.",
            confirmButtonColor: "#084772"
        });

        tujuan?.focus();
        return;
    }

    // =================================================
    // VALIDASI DETAIL BARANG
    // =================================================

    if (!detailTerpilih.length) {
        await Swal.fire({
            icon: "warning",
            title: "Barang Belum Ditambahkan",
            text: "Tambahkan minimal satu barang mutasi.",
            confirmButtonColor: "#084772"
        });

        return;
    }

    // =================================================
    // VALIDASI QTY
    // =================================================

    for (let i = 0; i < detailTerpilih.length; i++) {

        const item = detailTerpilih[i];

        if (Number(item.qty_mutasi) <= 0) {

            await Swal.fire({
                icon: "warning",
                title: "Qty Mutasi Tidak Valid",
                text: `Qty mutasi barang ${item.nama_barang} harus lebih dari 0.`,
                confirmButtonColor: "#084772"
            });

            return;
        }
    }

    // =================================================
    // PAYLOAD
    // =================================================

    const payload = {
        tanggal_mutasi: tanggal.value,
        ruangan_asal_id: Number(
            asal?.value || window.INV_MUTASI_RUANGAN_ASAL_ID
        ),
        ruangan_tujuan_id: Number(tujuan.value),
        keterangan: keterangan?.value || "",
        detail: detailTerpilih.map(function(item) {
            return {
                inv_barang_id: item.inv_barang_id,
                qty_mutasi: Number(item.qty_mutasi),
                satuan_mutasi_id: item.satuan_mutasi_id
            };
        })
    };

    try {

        // =================================================
        // LOADING
        // =================================================

        if (btn) {
            btn.disabled = true;
            btn.textContent = "Menyimpan...";
        }

        Swal.fire({
            title: "Menyimpan Mutasi...",
            text: "Mohon tunggu, sedang memproses pemindahan stok barang.",
            allowOutsideClick: false,
            allowEscapeKey: false,
            showConfirmButton: false,
            didOpen: () => Swal.showLoading()
        });

        // =================================================
        // REQUEST API
        // =================================================

        const response = await fetch(
            "/api/inventaris/mutasi_barang/save",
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

        if (!response.ok || result.status !== "success") {
            throw new Error(
                result.message || "Gagal menyimpan mutasi barang."
            );
        }

        Swal.close();

        // =================================================
        // BERHASIL
        // =================================================

        await Swal.fire({
            icon: "success",
            title: "Mutasi Berhasil Disimpan",
            html: `
                <p>Transaksi mutasi barang berhasil disimpan.</p>
                <p>
                    Nomor Mutasi:
                    <strong>
                        ${escapeMutasiHTML(
                            result.data?.nomor_mutasi || "-"
                        )}
                    </strong>
                </p>
            `,
            confirmButtonText: "OK",
            confirmButtonColor: "#084772"
        });

        // =================================================
        // TUTUP MODAL
        // =================================================

        tutupModalMutasi();

        // Reset detail transaksi
        dataDetailMutasi = [];

        renderDetailMutasi();

        // =================================================
        // REFRESH DAFTAR MUTASI
        // =================================================

        if (typeof loadDaftarMutasi === "function") {
            await loadDaftarMutasi();
        }

    } catch (error) {

        Swal.close();

        console.error("ERROR SIMPAN MUTASI:", error);

        await Swal.fire({
            icon: "error",
            title: "Gagal Menyimpan",
            text: error.message || "Terjadi kesalahan saat menyimpan mutasi barang.",
            confirmButtonText: "OK",
            confirmButtonColor: "#084772"
        });

    } finally {

        if (btn) {
            btn.disabled = false;
            btn.innerHTML = "💾 Simpan Mutasi";
        }
    }
}


/* =======================================================
   FILTER DAFTAR MUTASI
======================================================= */

function initFilterDaftarMutasi() {
    const tanggalMulai = document.getElementById("invMutasi_filterTanggalMulai");
    const tanggalSelesai = document.getElementById("invMutasi_filterTanggalSelesai");
    const pencarian = document.getElementById("invMutasi_filterPencarian");

    if (tanggalMulai) {
        tanggalMulai.addEventListener("change", loadDaftarMutasi);
    }

    if (tanggalSelesai) {
        tanggalSelesai.addEventListener("change", loadDaftarMutasi);
    }

    if (pencarian) {
        let timer;

        pencarian.addEventListener("input", function() {
            clearTimeout(timer);
            timer = setTimeout(loadDaftarMutasi, 400);
        });
    }
}

/* =======================================================
   LOAD DAFTAR MUTASI BARANG
======================================================= */

async function loadDaftarMutasi() {
    const tbody = document.getElementById("invMutasi_tabelDaftar");

    if (!tbody) return;

    const tanggalMulai = document.getElementById("invMutasi_filterTanggalMulai")?.value || "";
    const tanggalSelesai = document.getElementById("invMutasi_filterTanggalSelesai")?.value || "";
    const pencarian = document.getElementById("invMutasi_filterPencarian")?.value || "";

    const params = new URLSearchParams({
        start_date: tanggalMulai,
        end_date: tanggalSelesai,
        q: pencarian
    });

    try {
        tbody.innerHTML = `
            <tr>
                <td colspan="9" style="text-align:center;">
                    Memuat data mutasi...
                </td>
            </tr>
        `;

        const response = await fetch(
            `/api/inventaris/mutasi_barang/list?${params.toString()}`
        );

        const result = await response.json();

        if (!response.ok || result.status !== "success") {
            throw new Error(result.message || "Gagal mengambil daftar mutasi.");
        }

        renderDaftarMutasi(result.data || []);

    } catch (error) {
        console.error("ERROR LOAD DAFTAR MUTASI:", error);

        tbody.innerHTML = `
            <tr>
                <td colspan="9" style="text-align:center;color:red;">
                    ${escapeMutasiHTML(error.message)}
                </td>
            </tr>
        `;
    }
}

/* =======================================================
   RENDER DAFTAR MUTASI BARANG
======================================================= */
/* =======================================================
   RENDER DAFTAR MUTASI BARANG
======================================================= */

function renderDaftarMutasi(data) {
    const tbody = document.getElementById("invMutasi_tabelDaftar");
    const kondisiKosong = document.getElementById("invMutasi_kondisiKosong");

    if (!tbody) return;

    tbody.innerHTML = "";

    if (!data || !data.length) {
        if (kondisiKosong) {
            kondisiKosong.style.display = "block";
        }
        return;
    }

    if (kondisiKosong) {
        kondisiKosong.style.display = "none";
    }

    const permissions = window.PERMISSIONS_MUTASI_BARANG || {};

    data.forEach(function(item, index) {
        const tr = document.createElement("tr");

        const tanggal = formatTanggalMutasi(item.tanggal_mutasi);

        let tombolAksi = "";

        // DETAIL
        if (permissions.can_view) {
            tombolAksi += `
                <button type="button"
                    class="btn-icon btn-detail"
                    title="Detail Mutasi"
                    onclick="lihatDetailMutasi(${Number(item.inv_mutasi_barang_id)})">
                    <img src="/static/icons/resep.png" alt="Detail">
                </button>
            `;
        }

        // HAPUS
        if (permissions.can_delete) {
            tombolAksi += `
                <button type="button"
                    class="btn-icon btn-hapus"
                    title="Hapus Mutasi"
                    onclick="hapusMutasiBarang(${Number(item.inv_mutasi_barang_id)})">
                    <img src="/static/icons/hapus.png" alt="Hapus">
                </button>
            `;
        }

        tr.innerHTML = `
            <td>${index + 1}</td>
            <td>${escapeMutasiHTML(item.nomor_mutasi || "-")}</td>
            <td>${escapeMutasiHTML(tanggal)}</td>
            <td>${escapeMutasiHTML(item.ruangan_asal || "-")}</td>
            <td>${escapeMutasiHTML(item.ruangan_tujuan || "-")}</td>
            <td>${formatAngkaMutasi(item.jumlah_jenis_barang || 0)}</td>
            <td>${escapeMutasiHTML(String(item.user_nama  || "-"))}</td>
            <td>
                <div class="invMutasi_aksi">
                    ${tombolAksi || "-"}
                </div>
            </td>
        `;

        tbody.appendChild(tr);
    });
}

/* =======================================================
   FORMAT TANGGAL MUTASI INDONESIA
======================================================= */
/* =======================================================
   FORMAT TANGGAL MUTASI INDONESIA
======================================================= */

function formatTanggalMutasi(tanggal) {
    if (!tanggal) return "-";

    const nilai = String(tanggal).trim();

    // Ambil tanggal dan jam langsung dari string PostgreSQL
    const match = nilai.match(
        /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/
    );

    if (match) {
        const [, tahun, bulan, hari, jam, menit] = match;

        return `${hari}/${bulan}/${tahun} ${jam}:${menit}`;
    }

    // Fallback jika format tanggal berbeda
    const date = new Date(nilai);

    if (isNaN(date.getTime())) {
        console.warn("Format tanggal mutasi tidak dikenali:", tanggal);
        return "-";
    }

    return [
        String(date.getDate()).padStart(2, "0"),
        String(date.getMonth() + 1).padStart(2, "0"),
        date.getFullYear()
    ].join("/") +
    ` ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/* =======================================================
   DETAIL MUTASI BARANG
======================================================= */

async function lihatDetailMutasi(invMutasiBarangId) {

    if (!invMutasiBarangId) {
        alert("ID mutasi tidak valid.");
        return;
    }

    try {

        const response = await fetch(
            `/api/inventaris/mutasi_barang/detail/${invMutasiBarangId}`
        );

        const result = await response.json();

        if (!response.ok || result.status !== "success") {
            throw new Error(
                result.message || "Gagal mengambil detail mutasi."
            );
        }

        renderPopupDetailMutasi(result.data);

    } catch (error) {

        console.error("ERROR DETAIL MUTASI:", error);
        alert(error.message);

    }
}

/* =======================================================
   RENDER POPUP DETAIL MUTASI
======================================================= */

function renderPopupDetailMutasi(data) {

    const header = data.header || {};
    const detail = data.detail || [];

    let modal = document.getElementById("invMutasi_modalDetail");

    if (!modal) {

        modal = document.createElement("div");
        modal.id = "invMutasi_modalDetail";
        modal.className = "modal-overlay mutasi-modal";

        document.body.appendChild(modal);
    }

    const tanggal = header.tanggal_mutasi
        ? new Date(header.tanggal_mutasi).toLocaleString("id-ID")
        : "-";

    let htmlDetail = "";

    if (!detail.length) {

        htmlDetail = `
            <tr>
                <td colspan="6" class="text-center">
                    Belum ada detail barang.
                </td>
            </tr>
        `;

    } else {

        detail.forEach(function(item, index) {

            let htmlBatch = "";

            const batchFIFO = item.batch_fifo || [];

            if (batchFIFO.length) {

                htmlBatch = batchFIFO.map(function(batch, batchIndex) {

                    return `
                        <tr>
                            <td>${batchIndex + 1}</td>
                            <td>${escapeMutasiHTML(batch.nomor_batch || "-")}</td>
                            <td>${formatAngkaMutasi(batch.qty_mutasi || 0)}</td>
                            <td>${formatAngkaMutasi(batch.harga_perolehan || 0)}</td>
                            <td>${formatAngkaMutasi(batch.qty_mutasi_besar || 0)}</td>
                            <td>${formatAngkaMutasi(batch.qty_mutasi_kecil || 0)}</td>
                            <td>${formatAngkaMutasi(batch.konversi_satuan || 0)}</td>
                        </tr>
                    `;

                }).join("");

            } else {

                htmlBatch = `
                    <tr>
                        <td colspan="7" class="text-center">
                            Tidak ada riwayat batch FIFO.
                        </td>
                    </tr>
                `;
            }

            htmlDetail += `
                <tr>
                    <td>${index + 1}</td>
                    <td>${escapeMutasiHTML(item.kode_barang || "-")}</td>
                    <td>${escapeMutasiHTML(item.nama_barang || "-")}</td>
                    <td>${formatAngkaMutasi(item.qty_mutasi || 0)}</td>
                    <td>${escapeMutasiHTML(String(item.satuan_id || "-"))}</td>
                </tr>

                <tr class="invMutasi_detailBatchRow">
                    <td colspan="6">
                        <div class="invMutasi_detailBatch">

                            <h4>
                                Riwayat FIFO - ${escapeMutasiHTML(item.nama_barang || "-")}
                            </h4>

                            <div class="table-responsive">
                                <table class="table-detail-mutasi">
                                    <thead>
                                        <tr>
                                            <th>No</th>
                                            <th>Nomor Batch</th>
                                            <th>Qty Diambil</th>
                                            <th>Harga Perolehan</th>
                                            <th>Qty Besar</th>
                                            <th>Qty Kecil</th>
                                            <th>Konversi</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        ${htmlBatch}
                                    </tbody>
                                </table>
                            </div>

                        </div>
                    </td>
                </tr>
            `;

        });

    }

    modal.innerHTML = `
        <div class="mutasi-detail-container">

            <div class="mutasi-detail-header">
                <div>
                    <h3>Detail Mutasi Barang</h3>
                    <p>Informasi dokumen dan rincian perpindahan stok</p>
                </div>

                <button type="button"
                    class="mutasi-detail-close"
                    onclick="tutupPopupDetailMutasi()">
                    &times;
                </button>
            </div>

            <div class="mutasi-detail-content">

                <div class="mutasi-detail-section">

                    <h4>Informasi Mutasi</h4>

                    <div class="mutasi-detail-grid">

                        <div class="mutasi-detail-field">
                            <label>No. Mutasi</label>
                            <strong>
                                ${escapeMutasiHTML(header.nomor_mutasi || "-")}
                            </strong>
                        </div>

                        <div class="mutasi-detail-field">
                            <label>Tanggal Mutasi</label>
                            <strong>${escapeMutasiHTML(tanggal)}</strong>
                        </div>

                        <div class="mutasi-detail-field">
                            <label>Ruangan Asal</label>
                            <strong>
                                ${escapeMutasiHTML(header.ruangan_asal || "-")}
                            </strong>
                        </div>

                        <div class="mutasi-detail-field">
                            <label>Ruangan Tujuan</label>
                            <strong>
                                ${escapeMutasiHTML(header.ruangan_tujuan || "-")}
                            </strong>
                        </div>

                        <div class="mutasi-detail-field">
                            <label>Nama Pegawai</label>
                            <strong>
                                ${escapeMutasiHTML(String(header.user_nama || "-"))}
                            </strong>
                        </div>


                        <div class="mutasi-detail-field full">
                            <label>Keterangan</label>
                            <strong>
                                ${escapeMutasiHTML(header.keterangan || "-")}
                            </strong>
                        </div>

                    </div>

                </div>

                <div class="mutasi-detail-section">

                    <h4>Detail Barang Mutasi</h4>

                    <div class="table-responsive">
                        <table class="table-detail-mutasi">

                            <thead>
                                <tr>
                                    <th>No</th>
                                    <th>Kode Barang</th>
                                    <th>Nama Barang</th>
                                    <th>Qty Mutasi</th>
                                    <th>Satuan ID</th>
                                </tr>
                            </thead>

                            <tbody>
                                ${htmlDetail}
                            </tbody>

                        </table>
                    </div>

                </div>

            </div>

            <div class="mutasi-detail-footer">
                <button type="button"
                    class="btn-secondary"
                    onclick="tutupPopupDetailMutasi()">
                    Tutup
                </button>
            </div>

        </div>
    `;

    modal.style.display = "flex";

    modal.onclick = function(e) {
        if (e.target === modal) {
            tutupPopupDetailMutasi();
        }
    };

    document.addEventListener("keydown", handleEscapeDetailMutasi);

}

/* =======================================================
   TUTUP POPUP DETAIL MUTASI
======================================================= */

function tutupPopupDetailMutasi() {

    const modal = document.getElementById("invMutasi_modalDetail");

    if (modal) {
        modal.style.display = "none";
    }

    document.removeEventListener("keydown", handleEscapeDetailMutasi);
}

/* =======================================================
   ESCAPE POPUP DETAIL
======================================================= */

function handleEscapeDetailMutasi(e) {

    if (e.key === "Escape") {
        tutupPopupDetailMutasi();
    }
}

/* =====================================================
   HELPER ESCAPE HTML
===================================================== */
function escapeHtmlMutasi(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}


/* =====================================================
   VERIFIKASI HAPUS MUTASI BARANG
===================================================== */
async function hapusMutasiBarang(mutasiId) {
    const permissions = window.PERMISSIONS_MUTASI_BARANG || {};

    if (!permissions.can_delete) {
        Swal.fire({
            icon: "warning",
            title: "Akses Ditolak",
            text: "Anda tidak memiliki hak akses untuk menghapus mutasi barang."
        });
        return;
    }

    Swal.fire({
        title: "Memeriksa Stok...",
        text: "Mohon tunggu, sedang memeriksa stok di ruangan tujuan.",
        allowOutsideClick: false,
        allowEscapeKey: false,
        showConfirmButton: false,
        didOpen: () => Swal.showLoading()
    });

    try {
        const response = await fetch(
            `/api/inventaris/mutasi_barang/${mutasiId}/verifikasi-hapus`,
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
                result.message || "Gagal melakukan verifikasi mutasi barang."
            );
        }

        Swal.close();

        tampilkanPopupVerifikasiMutasiBarang(result);

    } catch (error) {
        Swal.close();

        console.error("ERROR VERIFIKASI HAPUS MUTASI:", error);

        Swal.fire({
            icon: "error",
            title: "Verifikasi Gagal",
            text: error.message || "Terjadi kesalahan saat memeriksa stok mutasi barang."
        });
    }
}


/* =====================================================
   POPUP HASIL VERIFIKASI STOK MUTASI BARANG
===================================================== */
function tampilkanPopupVerifikasiMutasiBarang(data) {
    const detail = data.detail || [];
    const bolehHapus = data.boleh_hapus === true;

    const formatQty = value => Number(value || 0).toLocaleString("id-ID", {
        maximumFractionDigits: 4
    });

    const rows = detail.map((item, index) => {
        const stokSesuai = item.stok_sesuai === true;
        const statusText = stokSesuai ? "SESUAI" : "STOK TIDAK SESUAI";
        const statusClass = stokSesuai ? "success" : "danger";

        return `
            <tr>
                <td>${index + 1}</td>
                <td>
                    <strong>${escapeHtmlMutasi(item.kode_barang)}</strong><br>
                    ${escapeHtmlMutasi(item.nama_barang)}
                </td>
                <td>${escapeHtmlMutasi(item.nomor_batch || "-")}</td>
                <td>${formatQty(item.qty_mutasi)}</td>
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
        title: "Verifikasi Mutasi Barang",
        icon: bolehHapus ? "success" : "warning",
        width: "1100px",
        customClass: {
            popup: "swal-verifikasi-stok"
        },
        html: `
            <div class="verifikasi-header">
                <div class="verifikasi-info">
                    <small>No. Mutasi</small>
                    <strong>${escapeHtmlMutasi(data.nomor_mutasi)}</strong>
                </div>

                <div class="verifikasi-info">
                    <small>Ruangan Asal</small>
                    <strong>${escapeHtmlMutasi(data.ruangan_asal)}</strong>
                </div>

                <div class="verifikasi-info">
                    <small>Ruangan Tujuan</small>
                    <strong>${escapeHtmlMutasi(data.ruangan_tujuan)}</strong>
                </div>

                <div class="verifikasi-info">
                    <small>Tanggal Mutasi</small>
                    <strong>${escapeHtmlMutasi(data.tanggal_mutasi)}</strong>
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
                            <th>Qty Mutasi</th>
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
                    ${bolehHapus
                        ? "Mutasi Dapat Dihapus"
                        : "Mutasi Tidak Dapat Dihapus"
                    }
                </strong>

                <p>
                    ${
                        bolehHapus
                            ? "Seluruh stok hasil mutasi masih utuh di ruangan tujuan. Mutasi dapat dihapus dan stok akan dikembalikan ke ruangan asal."
                            : "Terdapat stok hasil mutasi yang sudah digunakan, berubah, atau tidak dapat diidentifikasi secara tepat. Mutasi tidak boleh dihapus."
                    }
                </p>
            </div>
        `,
        showCancelButton: true,
        showConfirmButton: bolehHapus,
        confirmButtonText: "Hapus Mutasi",
        cancelButtonText: "Tutup",
        confirmButtonColor: "#084772",
        cancelButtonColor: "#64748b",
        reverseButtons: false,
        focusCancel: true
    }).then(result => {
        if (result.isConfirmed && bolehHapus) {
            prosesHapusMutasiBarang(data.inv_mutasi_barang_id);
        }
    });
}


/* =====================================================
   PROSES DELETE MUTASI BARANG
===================================================== */
async function prosesHapusMutasiBarang(mutasiId) {
    const permissions = window.PERMISSIONS_MUTASI_BARANG || {};

    if (!permissions.can_delete) {
        Swal.fire({
            icon: "warning",
            title: "Akses Ditolak",
            text: "Anda tidak memiliki hak akses untuk menghapus mutasi barang."
        });
        return;
    }

    Swal.fire({
        title: "Menghapus Mutasi...",
        text: "Sedang mengembalikan stok ke ruangan asal dan menghapus transaksi mutasi.",
        allowOutsideClick: false,
        allowEscapeKey: false,
        showConfirmButton: false,
        didOpen: () => Swal.showLoading()
    });

    try {
        const response = await fetch(
            `/api/inventaris/mutasi_barang/${mutasiId}/hapus`,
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
                result.message || "Gagal menghapus mutasi barang."
            );
        }

        await Swal.fire({
            icon: "success",
            title: "Berhasil Dihapus",
            text: result.message || "Mutasi barang berhasil dihapus dan stok dikembalikan ke ruangan asal.",
            confirmButtonText: "OK",
            confirmButtonColor: "#084772"
        });

        // REFRESH DAFTAR MUTASI
        await loadDaftarMutasi();

    } catch (error) {
        console.error("ERROR DELETE MUTASI BARANG:", error);

        Swal.fire({
            icon: "error",
            title: "Gagal Menghapus",
            text: error.message || "Terjadi kesalahan saat menghapus mutasi barang."
        });
    }
}

