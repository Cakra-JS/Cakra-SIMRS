
document.addEventListener("DOMContentLoaded", async function () {

    // Default tanggal GMT+7
    setDefaultTanggalGMT7();

    // Load pilihan master jenis jurnal saja
    await loadMasterJenisJurnal();

    // Jangan load data jurnal otomatis saat halaman dibuka

    // Tombol Cari
    document.getElementById("btnCariJurnal")
        .addEventListener("click", function () {
            loadDataJurnal();
        });

    // Enter pada kolom pencarian
    document.getElementById("filterSearch")
        .addEventListener("keydown", function (e) {
            if (e.key === "Enter") {
                e.preventDefault();
                loadDataJurnal();
            }
        });

    // Checkbox pilih semua jurnal
    const checkAll = document.getElementById("checkSemuaJurnal");

    if (checkAll) {
        checkAll.addEventListener("change", function () {
            toggleSemuaJurnal(this.checked);
        });
    }

});



/* ===============================
   LOAD DATA JURNAL (DETAIL)
================================ */

let jurnalSearchController = null;

function loadDataJurnal() {
    const startDate = document.getElementById("filterStart").value;
    const endDate   = document.getElementById("filterEnd").value;
    const search    = document.getElementById("filterSearch").value.trim();
    const status    = document.getElementById("filterStatus").value;
    const jenis     = document.getElementById("filterJenis").value;

    const tbody = document.getElementById("tbodyJurnal");

    if (!startDate || !endDate) {
        Swal.fire(
            "Perhatian",
            "Tanggal jurnal wajib diisi",
            "warning"
        );
        return;
    }

    let url = `/api/akuntansi/jurnal/list?start_date=${encodeURIComponent(startDate)}&end_date=${encodeURIComponent(endDate)}`;

    if (search) {
        url += `&search=${encodeURIComponent(search)}`;
    }

    if (status) {
        url += `&status=${encodeURIComponent(status)}`;
    }

    if (jenis) {
        url += `&jenis=${encodeURIComponent(jenis)}`;
    }

    // Batalkan pencarian sebelumnya jika masih berjalan
    if (jurnalSearchController) {
        jurnalSearchController.abort();
    }

    jurnalSearchController = new AbortController();

    tbody.innerHTML = `
        <tr>
            <td colspan="13" style="text-align:center;">
                Memuat data jurnal...
            </td>
        </tr>
    `;

    fetch(url, {
        signal: jurnalSearchController.signal
    })
        .then(res => res.json())
        .then(res => {

            if (!res.success) {
                tbody.innerHTML = `
                    <tr>
                        <td colspan="13" style="text-align:center;color:red;">
                            ${res.message || "Gagal memuat data jurnal"}
                        </td>
                    </tr>
                `;
                return;
            }

            renderTabelJurnal(res.data || []);
        })
        .catch(error => {

            if (error.name === "AbortError") {
                return;
            }

            console.error("Load Data Jurnal:", error);

            tbody.innerHTML = `
                <tr>
                    <td colspan="13" style="text-align:center;color:red;">
                        Terjadi kesalahan saat mengambil data jurnal
                    </td>
                </tr>
            `;
        });
}



/* ===============================
   RENDER TABLE (DETAIL)
================================ */

function renderTabelJurnal(data) {
    const tbody = document.getElementById("tbodyJurnal");

    // Reset pilihan saat hasil filter berubah
    selectedJurnalPosting.clear();
    jurnalPostingTotals.clear();

    const checkAll = document.getElementById("checkSemuaJurnal");

    if (checkAll) {
        checkAll.checked = false;
        checkAll.indeterminate = false;
    }

    updatePostingToolbar();

    if (!data || data.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="10" style="text-align:center;">
                    Tidak ada data jurnal
                </td>
            </tr>
        `;
        return;
    }

    // GROUP BY jurnal_rekening_trx_id
    const grouped = {};

    data.forEach(row => {
        const id = row.jurnal_rekening_trx_id;

        if (!grouped[id]) {
            grouped[id] = [];
        }

        grouped[id].push(row);
    });

    // Simpan total debit dan kredit setiap jurnal
    Object.values(grouped).forEach(rows => {
        const id = Number(rows[0].jurnal_rekening_trx_id);

        const debit = rows.reduce(
            (total, row) => total + Number(row.debit || 0), 0
        );

        const kredit = rows.reduce(
            (total, row) => total + Number(row.kredit || 0), 0
        );

        jurnalPostingTotals.set(id, {
            debit: debit,
            kredit: kredit
        });
    });

    tbody.innerHTML = "";
    let no = 1;

    Object.values(grouped).forEach(rows => {
        const rowspan = rows.length;
        const first = rows[0];

        const isPosted = first.status === "POSTED";

        // Cek mapping COA
        const isBelumMappingGroup = rows.some(r =>
            !r.kode_coa ||
            r.kode_coa === "-" ||
            !r.nama_coa ||
            r.nama_coa === "BELUM DIMAPPING"
        );

        // Hanya DRAFT_COMPLETE yang dapat dipilih
        const canAdd =
            first.status === "DRAFT_COMPLETE" &&
            CAN_ADD;

        rows.forEach((row, idx) => {
            const isStart = idx === 0;
            const isEnd = idx === rows.length - 1;

            const rowClass = `
                ${isPosted ? "tr-posted" : ""}
                ${!isPosted && isBelumMappingGroup ? "tr-belum-mapping" : ""}
                ${isStart ? "group-start" : ""}
                ${isEnd ? "group-end" : ""}
            `;

            // Deteksi COA belum mapping
            const belumMapping =
                (
                    !row.kode_coa ||
                    row.kode_coa === "-" ||
                    !row.nama_coa ||
                    row.nama_coa === "BELUM DIMAPPING"
                );

            // =====================================
            // MAPPING PERSEDIAAN PENERIMAAN
            // =====================================
            const bisaMappingPersediaan =
                belumMapping &&
                row.source === "penerimaan_obat_detail";

            // =====================================
            // MAPPING PERSEDIAAN MUTASI
            // =====================================
            const bisaMappingMutasi =
                belumMapping &&
                row.source === "obat_mutasi_trx";
                
            // =====================================
            // MAPPING PERSEDIAAN PEMAKAIAN RUANGAN
            // =====================================
            const bisaMappingPemakaian =
                belumMapping &&
                row.source === "obat_pemakaian_ruangan_trx";    

            // =====================================
            // MAPPING PERSEDIAAN PENJUALAN
            // Bukan jurnal PIUTANG
            // =====================================
            const bisaMappingPersediaanPenjualan =
                belumMapping &&
                row.source === "obat_penjualan_detail" &&
                row.jenis_jurnal !== "PIUTANG";

            // =====================================
            // MAPPING PIUTANG KUNJUNGAN
            // =====================================
            const bisaMappingPiutang =
                belumMapping &&
                row.source === "kunjungan_detail";

            // =====================================
            // MAPPING PIUTANG OBAT
            // =====================================
            const bisaMappingPiutangObat =
                belumMapping &&
                row.jenis_jurnal === "PIUTANG" &&
                row.source === "obat_penjualan_detail";

            // =====================================
            // MAPPING TUSLAH
            // =====================================
            const bisaMappingTuslah =
                belumMapping &&
                row.jenis_jurnal === "PIUTANG" &&
                row.source === "obat_penjualan_tuslah";

            // =====================================
            // MAPPING EMBALASE
            // =====================================
            const bisaMappingEmbalase =
                belumMapping &&
                row.jenis_jurnal === "PIUTANG" &&
                row.source === "obat_penjualan_embalase";

            // =====================================
            // MAPPING JURNAL PEMBAYARAN
            // =====================================
            const bisaMappingPembayaran =
                belumMapping &&
                row.source === "pembayaran_kunjungan_trx";

            tbody.innerHTML += `
                <tr class="${rowClass}">

                    ${isStart ? `
                        <td rowspan="${rowspan}" class="va-middle">
                            ${no++}
                        </td>

                        <td rowspan="${rowspan}" class="va-middle">
                            ${row.tanggal_jurnal}
                        </td>

                        <td rowspan="${rowspan}" class="va-middle">
                            ${row.jenis_jurnal}
                        </td>

                        <td rowspan="${rowspan}" class="va-middle">
                            ${row.keterangan || "-"}
                        </td>

                        <td rowspan="${rowspan}" class="va-middle">
                            ${row.referensi || "-"}
                        </td>
                    ` : ""}

                    <td>${row.kode_coa || "-"}</td>

                    <td>
                    ${
                        bisaMappingPersediaan
                        ? `
                            <span
                                class="coa-belum-mapping"
                                onclick="bukaMappingPersediaan(${row.jurnal_rekening_trx_id})">
                                BELUM DIMAPPING
                            </span>
                        `
                        : bisaMappingMutasi
                        ? `
                            <span
                                class="coa-belum-mapping"
                                onclick="bukaMappingMutasi(${row.jurnal_rekening_trx_id})">
                                BELUM DIMAPPING
                            </span>
                        `
                        : bisaMappingPemakaian
                        ? `
                            <span
                                class="coa-belum-mapping"
                                onclick="bukaMappingPemakaian(${row.jurnal_rekening_trx_id})">
                                BELUM DIMAPPING
                            </span>
                        `
                        : bisaMappingPersediaanPenjualan
                        ? `
                            <span
                                class="coa-belum-mapping"
                                onclick="bukaMappingPersediaanPenjualan(${row.jurnal_rekening_trx_id})">
                                BELUM DIMAPPING
                            </span>
                        `
                        : bisaMappingTuslah
                        ? `
                            <span
                                class="coa-belum-mapping"
                                onclick="bukaMappingPenjualanTambahan(
                                    ${row.jurnal_rekening_trx_id},
                                    'TUSLAH'
                                )">
                                BELUM DIMAPPING
                            </span>
                        `
                        : bisaMappingEmbalase
                        ? `
                            <span
                                class="coa-belum-mapping"
                                onclick="bukaMappingPenjualanTambahan(
                                    ${row.jurnal_rekening_trx_id},
                                    'EMBALASE'
                                )">
                                BELUM DIMAPPING
                            </span>
                        `
                        : bisaMappingPiutangObat
                        ? `
                            <span
                                class="coa-belum-mapping"
                                onclick="bukaMappingPiutangObat(${row.jurnal_rekening_trx_id})">
                                BELUM DIMAPPING
                            </span>
                        `
                        : bisaMappingPembayaran
                        ? `
                            <span
                                class="coa-belum-mapping"
                                onclick="bukaMappingPembayaran(${row.jurnal_rekening_trx_id})">
                                BELUM DIMAPPING
                            </span>
                        `
                        : bisaMappingPiutang
                        ? `
                            <span
                                class="coa-belum-mapping"
                                onclick="bukaMappingPiutang(${row.jurnal_rekening_trx_id})">
                                BELUM DIMAPPING
                            </span>
                        `
                        : (row.nama_coa || "BELUM DIMAPPING")
                    }
                    </td>

                    <td class="nilai-cell">
                        <span class="rupiah">Rp</span>
                        <span class="angka">
                            ${formatRupiah(row.debit)}
                        </span>
                    </td>

                    <td class="nilai-cell">
                        <span class="rupiah">Rp</span>
                        <span class="angka">
                            ${formatRupiah(row.kredit)}
                        </span>
                    </td>

                    ${isStart ? `
                        <td rowspan="${rowspan}"
                            class="aksi-cell va-middle">

                            <div class="aksi-jurnal">

                                <img src="${ICON_DETAIL}"
                                     class="action-icon"
                                     title="Detail Jurnal"
                                     onclick="lihatDetailJurnal(
                                         ${row.jurnal_rekening_trx_id}
                                     )">

                                ${
                                    canAdd
                                    ? `
                                        <input
                                            type="checkbox"
                                            class="checkbox-posting"
                                            value="${row.jurnal_rekening_trx_id}"
                                            onchange="toggleJurnalPosting(
                                                ${row.jurnal_rekening_trx_id},
                                                this.checked
                                            )"
                                            title="Pilih jurnal untuk posting">
                                    `
                                    : ""
                                }

                            </div>
                        </td>
                    ` : ""}

                </tr>
            `;
        });
    });

    updatePostingToolbar();
}


/* ===============================
   HELPER
================================ */
function renderStatusBadge(status) {
    if (status === "DRAFT_INCOMPLETE") {
        return `<span class="status-draft-incomplete">Draft Incomplete</span>`;
    }
    if (status === "DRAFT_COMPLETE") {
        return `<span class="status-draft-complete">Draft Complete</span>`;
    }
    if (status === "POSTED") {
        return `<span class="status-posted">Posted</span>`;
    }
    return status;
}

function formatRupiah(value) {
    const number = Number(value) || 0;

    return number.toLocaleString("id-ID", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}


/* ===============================
   DEFAULT TANGGAL GMT+7
================================ */
function setDefaultTanggalGMT7() {
    const now = new Date();
    const GMT7_OFFSET = 7 * 60;
    const localOffset = now.getTimezoneOffset();
    const gmt7Time = new Date(now.getTime() + (GMT7_OFFSET + localOffset) * 60000);

    const yyyy = gmt7Time.getFullYear();
    const mm   = String(gmt7Time.getMonth() + 1).padStart(2, '0');
    const dd   = String(gmt7Time.getDate()).padStart(2, '0');

    const todayStr = `${yyyy}-${mm}-${dd}`;

    const filterStart = document.getElementById("filterStart");
    const filterEnd   = document.getElementById("filterEnd");

    if (filterStart) filterStart.value = todayStr;
    if (filterEnd)   filterEnd.value   = todayStr;
}


// =====================================================
// SELEKSI JURNAL UNTUK POSTING
// =====================================================

let selectedJurnalPosting = new Set();
let jurnalPostingTotals = new Map();

let jurnalPostingData = new Map();

function toggleJurnalPosting(id, checked) {
    id = Number(id);

    if (checked) {
        selectedJurnalPosting.add(id);
    } else {
        selectedJurnalPosting.delete(id);
    }

    updatePostingToolbar();
}

function toggleSemuaJurnal(checked) {
    document.querySelectorAll(".checkbox-posting").forEach(cb => {
        cb.checked = checked;

        const id = Number(cb.value);

        if (checked) {
            selectedJurnalPosting.add(id);
        } else {
            selectedJurnalPosting.delete(id);
        }
    });

    updatePostingToolbar();
}

function updatePostingToolbar() {
    const total = selectedJurnalPosting.size;

    const info = document.getElementById("jumlahJurnalTerpilih");
    const btn = document.getElementById("btnPostingTerpilih");

    let totalDebit = 0;
    let totalKredit = 0;

    // Hitung total dari jurnal yang dipilih
    selectedJurnalPosting.forEach(id => {
        const nilai = jurnalPostingTotals.get(Number(id));

        if (nilai) {
            totalDebit += nilai.debit;
            totalKredit += nilai.kredit;
        }
    });

    // Tampilkan jumlah jurnal
    if (info) {
        info.textContent = `${total} jurnal dipilih`;
    }

    // Tampilkan total debit
    const elDebit = document.getElementById("totalDebitPosting");

    if (elDebit) {
        elDebit.textContent = `Rp ${formatRupiah(totalDebit)}`;
    }

    // Tampilkan total kredit
    const elKredit = document.getElementById("totalKreditPosting");

    if (elKredit) {
        elKredit.textContent = `Rp ${formatRupiah(totalKredit)}`;
    }

    // Cek keseimbangan
    const seimbang = Math.abs(totalDebit - totalKredit) < 0.01;

    if (btn) {
        btn.disabled = total === 0 || !seimbang;
    }

    // Sinkronisasi checkbox pilih semua
    const checkAll = document.getElementById("checkSemuaJurnal");
    const checkboxes = document.querySelectorAll(".checkbox-posting");

    if (checkAll) {
        const tercentang = document.querySelectorAll(
            ".checkbox-posting:checked"
        ).length;

        checkAll.checked =
            checkboxes.length > 0 &&
            tercentang === checkboxes.length;

        checkAll.indeterminate =
            tercentang > 0 &&
            tercentang < checkboxes.length;
    }
}
async function postingJurnalTerpilih() {

    const jurnalIds = Array.from(selectedJurnalPosting);

    if (!jurnalIds.length) {
        Swal.fire("Perhatian", "Pilih jurnal terlebih dahulu", "warning");
        return;
    }

    // =================================
    // VALIDASI TOTAL DEBIT DAN KREDIT
    // =================================
    let totalDebit = 0;
    let totalKredit = 0;

    jurnalIds.forEach(id => {
        const jurnal = jurnalPostingTotals.get(Number(id));

        if (jurnal) {
            totalDebit += Number(jurnal.debit || 0);
            totalKredit += Number(jurnal.kredit || 0);
        }
    });

    // Pembulatan dua desimal
    totalDebit = Math.round(totalDebit * 100);
    totalKredit = Math.round(totalKredit * 100);

    if (totalDebit !== totalKredit) {
        Swal.fire({
            icon: "error",
            title: "Jurnal Tidak Balance",
            html: `
                <div style="text-align:left">
                    <p>Total Debit:
                        <b>Rp ${formatRupiah(totalDebit / 100)}</b>
                    </p>
                    <p>Total Kredit:
                        <b>Rp ${formatRupiah(totalKredit / 100)}</b>
                    </p>
                    <p style="color:#dc2626;font-weight:600">
                        Debit dan Kredit tidak balance.
                        Posting dibatalkan.
                    </p>
                </div>
            `
        });
        return;
    }

    // =================================
    // KONFIRMASI POSTING
    // =================================
    const konfirmasi = await Swal.fire({
        icon: "question",
        title: "Posting Jurnal?",
        html: `
            <p>${jurnalIds.length} jurnal akan diposting.</p>
            <p>Total Debit: <b>Rp ${formatRupiah(totalDebit / 100)}</b></p>
            <p>Total Kredit: <b>Rp ${formatRupiah(totalKredit / 100)}</b></p>
        `,
        showCancelButton: true,
        confirmButtonText: "Ya, Posting",
        cancelButtonText: "Batal",
        confirmButtonColor: "#087b45"
    });

    if (!konfirmasi.isConfirmed) return;

    // =================================
    // LOADING
    // =================================
    Swal.fire({
        title: "Memproses Posting...",
        text: "Mohon tunggu, jurnal sedang diproses.",
        allowOutsideClick: false,
        allowEscapeKey: false,
        didOpen: () => Swal.showLoading()
    });

    try {
        const response = await fetch("/api/akuntansi/jurnal/posting", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                jurnal_ids: jurnalIds
            })
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.message || "Posting jurnal gagal");
        }

        selectedJurnalPosting.clear();
        jurnalPostingTotals.clear();

        await Swal.fire({
            icon: "success",
            title: "Posting Berhasil",
            text: result.message || "Jurnal berhasil diposting.",
            confirmButtonColor: "#087b45"
        });

        loadDataJurnal();

    } catch (error) {
        Swal.fire({
            icon: "error",
            title: "Posting Gagal",
            text: error.message
        });
    }
}

// ==========================================
// BUKA POPUP MAPPING COA PERSEDIAAN
// ==========================================

async function bukaMappingPersediaan(jurnalId) {

    const modal = document.getElementById("modalMappingPersediaan");

    if (!modal) {
        console.error("Modal Mapping Persediaan tidak ditemukan");
        return;
    }

    // =================================
    // SIMPAN ID JURNAL
    // =================================

    document.getElementById("mappingJurnalId").value = jurnalId;

    // =================================
    // RESET INFORMASI
    // =================================

    document.getElementById("mappingJenisTransaksi").textContent = "Memuat...";
    document.getElementById("mappingRuangan").textContent = "Memuat...";
    document.getElementById("mappingKategoriObat").textContent = "Memuat...";

    // Reset jenis jurnal
    document.getElementById("mappingJenisJurnal").innerHTML =
        '<option value="">Memuat Jenis Jurnal...</option>';

    // Reset autocomplete COA
    resetAutocompleteCOA("Debit");
    resetAutocompleteCOA("Kredit");

    mappingCoaData = [];

    // Tampilkan modal
    modal.style.display = "flex";

    try {

        // =================================
        // AMBIL DATA DARI API
        // =================================

        const response = await fetch(
            `/api/akuntansi/jurnal/mapping-persediaan/detail/${jurnalId}`
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "Gagal mengambil data mapping"
            );
        }

        const data = result.data;


        // =================================
        // INFORMASI TRANSAKSI
        // =================================

        document.getElementById("mappingJenisTransaksi").textContent =
            data.jenis_transaksi || "-";

        document.getElementById("mappingRuangan").textContent =
            data.ruangan_nama || "-";

        document.getElementById("mappingKategoriObat").textContent =
            `${data.kode_obat || "-"} - ${data.nama_obat || "-"}`;

        // =================================
        // JENIS JURNAL
        // =================================

        const selectJenisJurnal =
            document.getElementById("mappingJenisJurnal");

        selectJenisJurnal.innerHTML =
            '<option value="">Pilih Jenis Jurnal</option>';

        (data.jenis_jurnal_list || []).forEach(jenis => {

            const option = document.createElement("option");

            option.value = jenis.jurnal_jenis_id;

            option.textContent =
                `${jenis.jurnal_jenis_kode} - ${jenis.jurnal_jenis_nama}`;

            selectJenisJurnal.appendChild(option);
        });

        // Pilih jenis jurnal sesuai transaksi
        if (data.jurnal_jenis_id) {
            selectJenisJurnal.value =
                String(data.jurnal_jenis_id);
        }

        // =================================
        // DAFTAR COA
        // =================================

        mappingCoaData = data.coa_list || [];

        // Inisialisasi autocomplete
        setupAutocompleteCOA("Debit");
        setupAutocompleteCOA("Kredit");

        // =================================
        // MAPPING SEBELUMNYA
        // =================================

        if (data.jurnal_coa_debit_id) {

            pilihCOA(
                "Debit",
                data.jurnal_coa_debit_id
            );

        }

        if (data.jurnal_coa_kredit_id) {

            pilihCOA(
                "Kredit",
                data.jurnal_coa_kredit_id
            );

        }

    } catch (error) {

        console.error("Mapping Persediaan:", error);

        Swal.fire({
            icon: "error",
            title: "Gagal",
            text: error.message
        });

        tutupMappingPersediaan();
    }
}



// ==========================================
// AUTOCOMPLETE COA PERSEDIAAN
// ==========================================

let mappingCoaData = [];


function resetAutocompleteCOA(tipe) {

    document.getElementById(`mappingCoa${tipe}Search`).value = "";
    document.getElementById(`mappingCoa${tipe}`).value = "";

    document.getElementById(`mappingCoa${tipe}List`).innerHTML = "";
    document.getElementById(`mappingCoa${tipe}List`).style.display = "none";
}


function setupAutocompleteCOA(tipe) {

    const input = document.getElementById(`mappingCoa${tipe}Search`);
    const hidden = document.getElementById(`mappingCoa${tipe}`);
    const list = document.getElementById(`mappingCoa${tipe}List`);

    let activeIndex = -1;
    let hasilPencarian = [];

    input.value = "";
    hidden.value = "";
    list.innerHTML = "";
    list.style.display = "none";

    // =================================
    // TAMPILKAN HASIL PENCARIAN
    // =================================

    function tampilkanHasil(keyword = "") {

        const cari = keyword.trim().toLowerCase();

        hasilPencarian = mappingCoaData.filter(coa => {

            const kode = String(coa.jurnal_coa_code || "").toLowerCase();
            const nama = String(coa.jurnal_coa_nama || "").toLowerCase();

            return kode.includes(cari) || nama.includes(cari);
        });

        activeIndex = -1;
        list.innerHTML = "";

        if (!hasilPencarian.length) {

            list.innerHTML = `
                <div class="mapping-autocomplete-empty">
                    COA tidak ditemukan
                </div>
            `;

            list.style.display = "block";
            return;
        }

        hasilPencarian.forEach((coa, index) => {

            const item = document.createElement("div");

            item.className = "mapping-autocomplete-item";

            item.innerHTML = `
                <strong>${escapeHTML(coa.jurnal_coa_code || "")}</strong>
                <span>${escapeHTML(coa.jurnal_coa_nama || "")}</span>
            `;

            item.addEventListener("mousedown", function(e) {
                e.preventDefault();
                pilihHasil(index);
            });

            list.appendChild(item);
        });

        list.style.display = "block";
    }

    // =================================
    // PILIH HASIL
    // =================================

    function pilihHasil(index) {

        const coa = hasilPencarian[index];

        if (!coa) return;

        input.value =
            `${coa.jurnal_coa_code} - ${coa.jurnal_coa_nama}`;

        hidden.value = coa.jurnal_coa_id;

        list.style.display = "none";
        activeIndex = -1;
    }

    // =================================
    // KEYBOARD NAVIGATION
    // =================================

    function updateActiveItem() {

        const items = list.querySelectorAll(
            ".mapping-autocomplete-item"
        );

        items.forEach((item, index) => {

            item.classList.toggle(
                "active",
                index === activeIndex
            );

            if (index === activeIndex) {
                item.scrollIntoView({
                    block: "nearest"
                });
            }
        });
    }

    input.oninput = function() {

        // Hapus ID pilihan lama ketika teks berubah
        hidden.value = "";

        tampilkanHasil(this.value);
    };

    input.onkeydown = function(e) {

        if (e.key === "ArrowDown") {

            if (list.style.display === "none") {
                tampilkanHasil(input.value);
            }

            if (hasilPencarian.length) {
                e.preventDefault();

                activeIndex++;

                if (activeIndex >= hasilPencarian.length) {
                    activeIndex = 0;
                }

                updateActiveItem();
            }

        } else if (e.key === "ArrowUp") {

            if (hasilPencarian.length) {
                e.preventDefault();

                activeIndex--;

                if (activeIndex < 0) {
                    activeIndex = hasilPencarian.length - 1;
                }

                updateActiveItem();
            }

        } else if (e.key === "Enter") {

            if (
                list.style.display !== "none" &&
                activeIndex >= 0
            ) {
                e.preventDefault();
                pilihHasil(activeIndex);
            }

        } else if (e.key === "Escape") {

            list.style.display = "none";
            activeIndex = -1;
        }
    };

    input.onfocus = function() {
        tampilkanHasil(this.value);
    };

    input.onblur = function() {
        setTimeout(() => {
            list.style.display = "none";
        }, 150);
    };
}


// ==========================================
// PILIH COA DARI ID MAPPING SEBELUMNYA
// ==========================================

function pilihCOA(tipe, coaId) {

    const coa = mappingCoaData.find(
        item => String(item.jurnal_coa_id) === String(coaId)
    );

    if (!coa) return;

    document.getElementById(`mappingCoa${tipe}`).value =
        coa.jurnal_coa_id;

    document.getElementById(`mappingCoa${tipe}Search`).value =
        `${coa.jurnal_coa_code} - ${coa.jurnal_coa_nama}`;
}


// ==========================================
// ESCAPE HTML
// ==========================================

function escapeHTML(value) {

    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}




// ==========================================
// TUTUP POPUP MAPPING
// ==========================================

function tutupMappingPersediaan() {

    const modal = document.getElementById("modalMappingPersediaan");

    if (modal) {
        modal.style.display = "none";
    }
}



async function simpanMappingPersediaan() {

    const jurnalId = document.getElementById("mappingJurnalId").value;
    const jurnalJenisId = document.getElementById("mappingJenisJurnal").value;
    const coaDebitId = document.getElementById("mappingCoaDebit").value;
    const coaKreditId = document.getElementById("mappingCoaKredit").value;

    // =================================
    // VALIDASI
    // =================================

    if (!jurnalId) {
        Swal.fire("Perhatian", "Jurnal belum dipilih.", "warning");
        return;
    }

    if (!jurnalJenisId) {
        Swal.fire("Perhatian", "Pilih jenis jurnal terlebih dahulu.", "warning");
        return;
    }

    if (!coaDebitId || !coaKreditId) {
        Swal.fire("Perhatian", "Pilih COA Debit dan Kredit terlebih dahulu.", "warning");
        return;
    }

    if (String(coaDebitId) === String(coaKreditId)) {
        Swal.fire("Perhatian", "COA Debit dan Kredit tidak boleh sama.", "warning");
        return;
    }

    // =================================
    // KONFIRMASI SIMPAN MAPPING
    // =================================

    const konfirmasi = await Swal.fire({
        icon: "question",
        title: "Simpan Mapping COA?",
        html: `
            <div style="text-align:left">
                <p>COA Debit:</p>
                <b>${escapeHTML(
                    document.getElementById("mappingCoaDebitSearch").value
                )}</b>

                <p style="margin-top:12px">COA Kredit:</p>
                <b>${escapeHTML(
                    document.getElementById("mappingCoaKreditSearch").value
                )}</b>
            </div>
        `,
        showCancelButton: true,
        confirmButtonText: "Ya, Simpan",
        cancelButtonText: "Batal",
        confirmButtonColor: "#087b45"
    });

    if (!konfirmasi.isConfirmed) return;

    // =================================
    // LOADING
    // =================================

    Swal.fire({
        title: "Menyimpan Mapping...",
        text: "Mohon tunggu, mapping COA sedang diproses.",
        allowOutsideClick: false,
        allowEscapeKey: false,
        didOpen: () => Swal.showLoading()
    });

    try {

        // =================================
        // AMBIL DETAIL TRANSAKSI
        // =================================

        const detailResponse = await fetch(
            `/api/akuntansi/jurnal/mapping-persediaan/detail/${jurnalId}`
        );

        const detailResult = await detailResponse.json();

        if (!detailResponse.ok || !detailResult.success) {
            throw new Error(
                detailResult.message || "Gagal mengambil detail transaksi."
            );
        }

        const detail = detailResult.data;

        // =================================
        // VALIDASI DETAIL TRANSAKSI
        // =================================

        if (!detail.obat_kategori_id || !detail.ruangan_id) {
            throw new Error(
                "Kategori obat atau ruangan tidak ditemukan."
            );
        }

        const transaksiPersediaanId = Number(
            detail.transaksi_persediaan_id
        );

        if (![1, 2].includes(transaksiPersediaanId)) {
            throw new Error(
                "Jenis transaksi persediaan tidak valid."
            );
        }

        // =================================
        // SIMPAN MAPPING
        // =================================

        const response = await fetch(
            "/api/akuntansi/jurnal/mapping-persediaan/simpan",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    jurnal_rekening_trx_id: jurnalId,
                    transaksi_persediaan_id: transaksiPersediaanId,
                    jurnal_jenis_id: jurnalJenisId,
                    jurnal_coa_debit_id: coaDebitId,
                    jurnal_coa_kredit_id: coaKreditId,
                    obat_kategori_id: detail.obat_kategori_id,
                    ruangan_id: detail.ruangan_id
                })
            }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "Gagal menyimpan mapping."
            );
        }

        // =================================
        // BERHASIL
        // =================================

        await Swal.fire({
            icon: "success",
            title: "Mapping Berhasil",
            text: result.message || "Mapping COA berhasil disimpan.",
            confirmButtonColor: "#087b45"
        });

        tutupMappingPersediaan();

        // Refresh tabel jurnal
        loadDataJurnal();

    } catch (error) {

        console.error("Simpan Mapping Persediaan:", error);

        Swal.fire({
            icon: "error",
            title: "Mapping Gagal",
            text: error.message
        });
    }
}




// =====================================================
// DATA COA MAPPING PIUTANG
// =====================================================

let mappingCoaPiutangData = [];


// =====================================================
// BUKA POPUP MAPPING COA PIUTANG
// =====================================================

async function bukaMappingPiutang(jurnalId) {

    const modal = document.getElementById("modalMappingPiutang");

    if (!modal) {
        console.error("Modal Mapping Piutang tidak ditemukan");
        return;
    }

    // Simpan ID jurnal
    document.getElementById("mappingPiutangJurnalId").value = jurnalId;

    // Reset informasi transaksi
    document.getElementById("mappingPiutangJenisTransaksi").textContent = "Memuat...";
    document.getElementById("mappingPiutangRuangan").textContent = "Memuat...";
    document.getElementById("mappingPiutangTindakan").textContent = "Memuat...";

    // Reset jenis jurnal
    document.getElementById("mappingPiutangJenisJurnal").innerHTML =
        '<option value="">Memuat Jenis Jurnal...</option>';

    // Reset autocomplete PIUTANG
    resetAutocompleteCOAPiutang("Debit");
    resetAutocompleteCOAPiutang("Kredit");

    mappingCoaPiutangData = [];

    // Tampilkan modal
    modal.style.display = "flex";

    try {

        const response = await fetch(
            `/api/akuntansi/jurnal/mapping-piutang/detail/${jurnalId}`
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "Gagal mengambil data mapping piutang"
            );
        }

        const data = result.data;

        // Informasi transaksi
        document.getElementById("mappingPiutangJenisTransaksi").textContent =
            data.jenis_transaksi || "-";

        document.getElementById("mappingPiutangRuangan").textContent =
            data.ruangan_nama || "-";

        document.getElementById("mappingPiutangTindakan").textContent =
            data.tindakan_nama || "-";

        // Jenis jurnal
        const selectJenisJurnal =
            document.getElementById("mappingPiutangJenisJurnal");

        selectJenisJurnal.innerHTML =
            '<option value="">Pilih Jenis Jurnal</option>';

        (data.jenis_jurnal_list || []).forEach(jenis => {

            const option = document.createElement("option");

            option.value = jenis.jurnal_jenis_id;

            option.textContent =
                `${jenis.jurnal_jenis_kode} - ${jenis.jurnal_jenis_nama}`;

            selectJenisJurnal.appendChild(option);
        });

        if (data.jurnal_jenis_id) {
            selectJenisJurnal.value = String(data.jurnal_jenis_id);
        }

        // Daftar COA khusus PIUTANG
        mappingCoaPiutangData = data.coa_list || [];

        setupAutocompleteCOAPiutang("Debit");
        setupAutocompleteCOAPiutang("Kredit");

        // Mapping sebelumnya
        if (data.jurnal_coa_debit_id) {
            pilihCOAPiutang("Debit", data.jurnal_coa_debit_id);
        }

        if (data.jurnal_coa_kredit_id) {
            pilihCOAPiutang("Kredit", data.jurnal_coa_kredit_id);
        }

    } catch (error) {

        console.error("Mapping Piutang:", error);

        Swal.fire({
            icon: "error",
            title: "Gagal",
            text: error.message
        });

        tutupMappingPiutang();
    }
}


// =====================================================
// RESET AUTOCOMPLETE COA PIUTANG
// =====================================================

function resetAutocompleteCOAPiutang(tipe) {

    document.getElementById(`mappingPiutangCoa${tipe}Search`).value = "";
    document.getElementById(`mappingPiutangCoa${tipe}`).value = "";

    const list = document.getElementById(`mappingPiutangCoa${tipe}List`);

    list.innerHTML = "";
    list.style.display = "none";
}


// =====================================================
// SETUP AUTOCOMPLETE COA PIUTANG
// =====================================================

function setupAutocompleteCOAPiutang(tipe) {

    const input = document.getElementById(`mappingPiutangCoa${tipe}Search`);
    const hidden = document.getElementById(`mappingPiutangCoa${tipe}`);
    const list = document.getElementById(`mappingPiutangCoa${tipe}List`);

    let activeIndex = -1;
    let hasilPencarian = [];

    input.value = "";
    hidden.value = "";
    list.innerHTML = "";
    list.style.display = "none";

    function tampilkanHasil(keyword = "") {

        const cari = keyword.trim().toLowerCase();

        hasilPencarian = mappingCoaPiutangData.filter(coa => {

            const kode = String(coa.jurnal_coa_code || "").toLowerCase();
            const nama = String(coa.jurnal_coa_nama || "").toLowerCase();

            return kode.includes(cari) || nama.includes(cari);
        });

        activeIndex = -1;
        list.innerHTML = "";

        if (!hasilPencarian.length) {

            list.innerHTML = `
                <div class="mapping-autocomplete-empty">
                    COA tidak ditemukan
                </div>
            `;

            list.style.display = "block";
            return;
        }

        hasilPencarian.forEach((coa, index) => {

            const item = document.createElement("div");

            item.className = "mapping-autocomplete-item";

            item.innerHTML = `
                <strong>${escapeHTML(coa.jurnal_coa_code || "")}</strong>
                <span>${escapeHTML(coa.jurnal_coa_nama || "")}</span>
            `;

            item.addEventListener("mousedown", function(e) {
                e.preventDefault();
                pilihHasil(index);
            });

            list.appendChild(item);
        });

        list.style.display = "block";
    }

    function pilihHasil(index) {

        const coa = hasilPencarian[index];

        if (!coa) return;

        input.value =
            `${coa.jurnal_coa_code} - ${coa.jurnal_coa_nama}`;

        hidden.value = coa.jurnal_coa_id;

        list.style.display = "none";
        activeIndex = -1;
    }

    function updateActiveItem() {

        const items = list.querySelectorAll(
            ".mapping-autocomplete-item"
        );

        items.forEach((item, index) => {

            item.classList.toggle(
                "active",
                index === activeIndex
            );

            if (index === activeIndex) {
                item.scrollIntoView({
                    block: "nearest"
                });
            }
        });
    }

    input.oninput = function() {

        hidden.value = "";

        tampilkanHasil(this.value);
    };

    input.onkeydown = function(e) {

        if (e.key === "ArrowDown") {

            if (list.style.display === "none") {
                tampilkanHasil(input.value);
            }

            if (hasilPencarian.length) {

                e.preventDefault();

                activeIndex++;

                if (activeIndex >= hasilPencarian.length) {
                    activeIndex = 0;
                }

                updateActiveItem();
            }

        } else if (e.key === "ArrowUp") {

            if (hasilPencarian.length) {

                e.preventDefault();

                activeIndex--;

                if (activeIndex < 0) {
                    activeIndex = hasilPencarian.length - 1;
                }

                updateActiveItem();
            }

        } else if (e.key === "Enter") {

            if (
                list.style.display !== "none" &&
                activeIndex >= 0
            ) {
                e.preventDefault();
                pilihHasil(activeIndex);
            }

        } else if (e.key === "Escape") {

            list.style.display = "none";
            activeIndex = -1;
        }
    };

    input.onfocus = function() {
        tampilkanHasil(this.value);
    };

    input.onblur = function() {
        setTimeout(() => {
            list.style.display = "none";
        }, 150);
    };
}


// =====================================================
// PILIH COA PIUTANG DARI MAPPING SEBELUMNYA
// =====================================================

function pilihCOAPiutang(tipe, coaId) {

    const coa = mappingCoaPiutangData.find(
        item => String(item.jurnal_coa_id) === String(coaId)
    );

    if (!coa) return;

    document.getElementById(`mappingPiutangCoa${tipe}`).value =
        coa.jurnal_coa_id;

    document.getElementById(`mappingPiutangCoa${tipe}Search`).value =
        `${coa.jurnal_coa_code} - ${coa.jurnal_coa_nama}`;
}


// =====================================================
// TUTUP POPUP MAPPING PIUTANG
// =====================================================

function tutupMappingPiutang() {

    const modal = document.getElementById("modalMappingPiutang");

    if (modal) {
        modal.style.display = "none";
    }
}


// =====================================================
// SIMPAN MAPPING PIUTANG
// =====================================================

async function simpanMappingPiutang() {

    const jurnalId =
        document.getElementById("mappingPiutangJurnalId").value;

    const jurnalJenisId =
        document.getElementById("mappingPiutangJenisJurnal").value;

    const coaDebitId =
        document.getElementById("mappingPiutangCoaDebit").value;

    const coaKreditId =
        document.getElementById("mappingPiutangCoaKredit").value;

    // Validasi
    if (!jurnalId) {
        Swal.fire("Perhatian", "Jurnal belum dipilih.", "warning");
        return;
    }

    if (!jurnalJenisId) {
        Swal.fire("Perhatian", "Pilih jenis jurnal terlebih dahulu.", "warning");
        return;
    }

    if (!coaDebitId || !coaKreditId) {
        Swal.fire("Perhatian", "Pilih COA Debit dan Kredit terlebih dahulu.", "warning");
        return;
    }

    if (String(coaDebitId) === String(coaKreditId)) {
        Swal.fire("Perhatian", "COA Debit dan Kredit tidak boleh sama.", "warning");
        return;
    }

    // Konfirmasi
    const konfirmasi = await Swal.fire({
        icon: "question",
        title: "Simpan Mapping COA Piutang?",
        html: `
            <div style="text-align:left">
                <p>COA Debit:</p>
                <b>${escapeHTML(
                    document.getElementById("mappingPiutangCoaDebitSearch").value
                )}</b>

                <p style="margin-top:12px">COA Kredit:</p>
                <b>${escapeHTML(
                    document.getElementById("mappingPiutangCoaKreditSearch").value
                )}</b>
            </div>
        `,
        showCancelButton: true,
        confirmButtonText: "Ya, Simpan",
        cancelButtonText: "Batal",
        confirmButtonColor: "#087b45"
    });

    if (!konfirmasi.isConfirmed) return;

    // Loading
    Swal.fire({
        title: "Menyimpan Mapping...",
        text: "Mohon tunggu, mapping COA piutang sedang diproses.",
        allowOutsideClick: false,
        allowEscapeKey: false,
        didOpen: () => Swal.showLoading()
    });

    try {

        const response = await fetch(
            "/api/akuntansi/jurnal/mapping-piutang/simpan",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    jurnal_rekening_trx_id: jurnalId,
                    jurnal_jenis_id: jurnalJenisId,
                    jurnal_coa_debit_id: coaDebitId,
                    jurnal_coa_kredit_id: coaKreditId
                })
            }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "Gagal menyimpan mapping piutang."
            );
        }

        await Swal.fire({
            icon: "success",
            title: "Mapping Berhasil",
            text: result.message || "Mapping COA piutang berhasil disimpan.",
            confirmButtonColor: "#087b45"
        });

        tutupMappingPiutang();

        // Refresh tabel jurnal
        loadDataJurnal();

    } catch (error) {

        console.error("Simpan Mapping Piutang:", error);

        Swal.fire({
            icon: "error",
            title: "Mapping Gagal",
            text: error.message
        });
    }
}



// =====================================================
// MAPPING COA PIUTANG OBAT / E-RESEP
// =====================================================

let mappingPiutangObatCoaData = [];
let mappingPiutangObatAdaPPN = false;


// =====================================================
// BUKA POPUP MAPPING PIUTANG OBAT
// =====================================================

async function bukaMappingPiutangObat(jurnalId) {

    const modal = document.getElementById(
        "modalMappingPiutangObat"
    );

    if (!modal) {
        console.error("Modal Mapping Piutang Obat tidak ditemukan");
        return;
    }

    document.getElementById(
        "mappingPiutangObatJurnalId"
    ).value = jurnalId;

    // Reset informasi
    document.getElementById(
        "mappingPiutangObatJenisTransaksi"
    ).textContent = "Memuat...";

    document.getElementById(
        "mappingPiutangObatRuangan"
    ).textContent = "Memuat...";

    document.getElementById(
        "mappingPiutangObatNama"
    ).textContent = "Memuat...";

    document.getElementById(
        "mappingPiutangObatJenisJurnal"
    ).innerHTML = '<option value="">Memuat...</option>';

    // Reset COA
    resetAutocompletePiutangObat("Debit");
    resetAutocompletePiutangObat("Kredit");
    resetAutocompletePiutangObat("Ppn");

    // Sembunyikan PPN sebelum data diterima
    document.getElementById(
        "mappingPiutangObatPpnGroup"
    ).style.display = "none";

    mappingPiutangObatCoaData = [];
    mappingPiutangObatAdaPPN = false;

    modal.style.display = "flex";

    try {

        const response = await fetch(
            `/api/akuntansi/jurnal/mapping-piutang-obat/detail/${jurnalId}`
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "Gagal mengambil detail mapping piutang obat."
            );
        }

        const data = result.data;

        // =====================================
        // INFORMASI TRANSAKSI
        // =====================================

        document.getElementById(
            "mappingPiutangObatJenisTransaksi"
        ).textContent = data.jenis_transaksi || "PENJUALAN OBAT";

        document.getElementById(
            "mappingPiutangObatRuangan"
        ).textContent = data.ruangan_nama || "-";

        document.getElementById(
            "mappingPiutangObatNama"
        ).textContent = data.nama_obat || "-";

        // =====================================
        // JENIS JURNAL
        // =====================================

        const selectJenis = document.getElementById(
            "mappingPiutangObatJenisJurnal"
        );

        selectJenis.innerHTML =
            '<option value="">Pilih Jenis Jurnal</option>';

        (data.jenis_jurnal_list || []).forEach(jenis => {

            const option = document.createElement("option");

            option.value = jenis.jurnal_jenis_id;

            option.textContent =
                `${jenis.jurnal_jenis_kode} - ${jenis.jurnal_jenis_nama}`;

            selectJenis.appendChild(option);
        });

        if (data.jurnal_jenis_id) {
            selectJenis.value = String(data.jurnal_jenis_id);
        }

        // =====================================
        // DATA COA
        // =====================================

        mappingPiutangObatCoaData = data.coa_list || [];

        setupAutocompletePiutangObat("Debit");
        setupAutocompletePiutangObat("Kredit");

        // =====================================
        // MAPPING SEBELUMNYA
        // =====================================

        if (data.jurnal_coa_debit_id) {
            pilihCOAPiutangObat(
                "Debit",
                data.jurnal_coa_debit_id
            );
        }

        if (data.jurnal_coa_kredit_id) {
            pilihCOAPiutangObat(
                "Kredit",
                data.jurnal_coa_kredit_id
            );
        }

        // =====================================
        // PPN DINAMIS
        // =====================================

        mappingPiutangObatAdaPPN =
            Number(data.total_ppn || 0) > 0;

        const ppnGroup = document.getElementById(
            "mappingPiutangObatPpnGroup"
        );

        if (mappingPiutangObatAdaPPN) {

            ppnGroup.style.display = "block";

            setupAutocompletePiutangObat("Ppn");

            if (data.jurnal_coa_ppn_id) {
                pilihCOAPiutangObat(
                    "Ppn",
                    data.jurnal_coa_ppn_id
                );
            }

        } else {

            ppnGroup.style.display = "none";

            resetAutocompletePiutangObat("Ppn");
        }

    } catch (error) {

        console.error(
            "Mapping Piutang Obat:",
            error
        );

        Swal.fire({
            icon: "error",
            title: "Gagal",
            text: error.message
        });

        tutupMappingPiutangObat();
    }
}


// =====================================================
// RESET AUTOCOMPLETE PIUTANG OBAT
// =====================================================

function resetAutocompletePiutangObat(tipe) {

    const search = document.getElementById(
        `mappingPiutangObatCoa${tipe}Search`
    );

    const hidden = document.getElementById(
        `mappingPiutangObatCoa${tipe}`
    );

    const list = document.getElementById(
        `mappingPiutangObatCoa${tipe}List`
    );

    if (search) search.value = "";
    if (hidden) hidden.value = "";

    if (list) {
        list.innerHTML = "";
        list.style.display = "none";
    }
}


// =====================================================
// AUTOCOMPLETE COA PIUTANG OBAT
// =====================================================

function setupAutocompletePiutangObat(tipe) {

    const input = document.getElementById(
        `mappingPiutangObatCoa${tipe}Search`
    );

    const hidden = document.getElementById(
        `mappingPiutangObatCoa${tipe}`
    );

    const list = document.getElementById(
        `mappingPiutangObatCoa${tipe}List`
    );

    let activeIndex = -1;
    let hasilPencarian = [];

    if (!input || !hidden || !list) return;

    input.value = "";
    hidden.value = "";
    list.innerHTML = "";
    list.style.display = "none";

    function tampilkanHasil(keyword = "") {

        const cari = keyword.trim().toLowerCase();

        hasilPencarian = mappingPiutangObatCoaData.filter(coa => {

            const kode = String(
                coa.jurnal_coa_code || ""
            ).toLowerCase();

            const nama = String(
                coa.jurnal_coa_nama || ""
            ).toLowerCase();

            return (
                kode.includes(cari) ||
                nama.includes(cari)
            );
        });

        activeIndex = -1;
        list.innerHTML = "";

        if (!hasilPencarian.length) {

            list.innerHTML = `
                <div class="mapping-autocomplete-empty">
                    COA tidak ditemukan
                </div>
            `;

            list.style.display = "block";
            return;
        }

        hasilPencarian.forEach((coa, index) => {

            const item = document.createElement("div");

            item.className = "mapping-autocomplete-item";

            item.innerHTML = `
                <strong>${escapeHTML(coa.jurnal_coa_code || "")}</strong>
                <span>${escapeHTML(coa.jurnal_coa_nama || "")}</span>
            `;

            item.addEventListener("mousedown", function(e) {

                e.preventDefault();

                pilihHasil(index);
            });

            list.appendChild(item);
        });

        list.style.display = "block";
    }

    function pilihHasil(index) {

        const coa = hasilPencarian[index];

        if (!coa) return;

        input.value =
            `${coa.jurnal_coa_code} - ${coa.jurnal_coa_nama}`;

        hidden.value = coa.jurnal_coa_id;

        list.style.display = "none";
        activeIndex = -1;
    }

    function updateActiveItem() {

        const items = list.querySelectorAll(
            ".mapping-autocomplete-item"
        );

        items.forEach((item, index) => {

            item.classList.toggle(
                "active",
                index === activeIndex
            );

            if (index === activeIndex) {
                item.scrollIntoView({
                    block: "nearest"
                });
            }
        });
    }

    input.oninput = function() {

        hidden.value = "";

        tampilkanHasil(this.value);
    };

    input.onkeydown = function(e) {

        if (e.key === "ArrowDown") {

            if (list.style.display === "none") {
                tampilkanHasil(input.value);
            }

            if (hasilPencarian.length) {

                e.preventDefault();

                activeIndex++;

                if (activeIndex >= hasilPencarian.length) {
                    activeIndex = 0;
                }

                updateActiveItem();
            }

        } else if (e.key === "ArrowUp") {

            if (hasilPencarian.length) {

                e.preventDefault();

                activeIndex--;

                if (activeIndex < 0) {
                    activeIndex = hasilPencarian.length - 1;
                }

                updateActiveItem();
            }

        } else if (e.key === "Enter") {

            if (
                list.style.display !== "none" &&
                activeIndex >= 0
            ) {
                e.preventDefault();
                pilihHasil(activeIndex);
            }

        } else if (e.key === "Escape") {

            list.style.display = "none";
            activeIndex = -1;
        }
    };

    input.onfocus = function() {
        tampilkanHasil(this.value);
    };

    input.onblur = function() {

        setTimeout(() => {
            list.style.display = "none";
        }, 150);
    };
}


// =====================================================
// PILIH COA PIUTANG OBAT
// =====================================================

function pilihCOAPiutangObat(tipe, coaId) {

    const coa = mappingPiutangObatCoaData.find(
        item =>
            String(item.jurnal_coa_id) === String(coaId)
    );

    if (!coa) return;

    document.getElementById(
        `mappingPiutangObatCoa${tipe}`
    ).value = coa.jurnal_coa_id;

    document.getElementById(
        `mappingPiutangObatCoa${tipe}Search`
    ).value =
        `${coa.jurnal_coa_code} - ${coa.jurnal_coa_nama}`;
}


// =====================================================
// TUTUP POPUP PIUTANG OBAT
// =====================================================

function tutupMappingPiutangObat() {

    const modal = document.getElementById(
        "modalMappingPiutangObat"
    );

    if (modal) {
        modal.style.display = "none";
    }
}


// =====================================================
// SIMPAN MAPPING PIUTANG OBAT
// =====================================================

async function simpanMappingPiutangObat() {

    const jurnalId = document.getElementById(
        "mappingPiutangObatJurnalId"
    ).value;

    const jurnalJenisId = document.getElementById(
        "mappingPiutangObatJenisJurnal"
    ).value;

    const coaDebitId = document.getElementById(
        "mappingPiutangObatCoaDebit"
    ).value;

    const coaKreditId = document.getElementById(
        "mappingPiutangObatCoaKredit"
    ).value;

    const coaPpnId = document.getElementById(
        "mappingPiutangObatCoaPpn"
    ).value;

    // =====================================
    // VALIDASI
    // =====================================

    if (!jurnalId) {
        Swal.fire(
            "Perhatian",
            "Jurnal belum dipilih.",
            "warning"
        );
        return;
    }

    if (!jurnalJenisId) {
        Swal.fire(
            "Perhatian",
            "Jenis jurnal belum dipilih.",
            "warning"
        );
        return;
    }

    if (!coaDebitId || !coaKreditId) {
        Swal.fire(
            "Perhatian",
            "COA Debit dan Kredit wajib dipilih.",
            "warning"
        );
        return;
    }

    if (String(coaDebitId) === String(coaKreditId)) {
        Swal.fire(
            "Perhatian",
            "COA Debit dan Kredit tidak boleh sama.",
            "warning"
        );
        return;
    }

    if (mappingPiutangObatAdaPPN && !coaPpnId) {
        Swal.fire(
            "Perhatian",
            "COA PPN Keluaran wajib dipilih karena transaksi memiliki PPN.",
            "warning"
        );
        return;
    }

    // =====================================
    // KONFIRMASI
    // =====================================

    let htmlKonfirmasi = `
        <div style="text-align:left">
            <p>COA Debit:</p>
            <b>${escapeHTML(
                document.getElementById(
                    "mappingPiutangObatCoaDebitSearch"
                ).value
            )}</b>

            <p style="margin-top:12px">COA Kredit:</p>
            <b>${escapeHTML(
                document.getElementById(
                    "mappingPiutangObatCoaKreditSearch"
                ).value
            )}</b>
    `;

    if (mappingPiutangObatAdaPPN) {

        htmlKonfirmasi += `
            <p style="margin-top:12px">COA PPN Keluaran:</p>
            <b>${escapeHTML(
                document.getElementById(
                    "mappingPiutangObatCoaPpnSearch"
                ).value
            )}</b>
        `;
    }

    htmlKonfirmasi += `</div>`;

    const konfirmasi = await Swal.fire({
        icon: "question",
        title: "Simpan Mapping Piutang Obat?",
        html: htmlKonfirmasi,
        showCancelButton: true,
        confirmButtonText: "Ya, Simpan",
        cancelButtonText: "Batal",
        confirmButtonColor: "#087b45"
    });

    if (!konfirmasi.isConfirmed) return;

    Swal.fire({
        title: "Menyimpan Mapping...",
        text: "Mohon tunggu, mapping COA sedang diproses.",
        allowOutsideClick: false,
        allowEscapeKey: false,
        didOpen: () => Swal.showLoading()
    });

    try {

        const response = await fetch(
            "/api/akuntansi/jurnal/mapping-piutang-obat/simpan",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({

                    jurnal_rekening_trx_id: jurnalId,

                    jurnal_jenis_id: jurnalJenisId,

                    jurnal_coa_debit_id: coaDebitId,

                    jurnal_coa_kredit_id: coaKreditId,

                    jurnal_coa_ppn_id: (
                        mappingPiutangObatAdaPPN
                        ? coaPpnId
                        : null
                    )
                })
            }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "Gagal menyimpan mapping piutang obat."
            );
        }

        await Swal.fire({
            icon: "success",
            title: "Mapping Berhasil",
            text: result.message || "Mapping piutang obat berhasil disimpan.",
            confirmButtonColor: "#087b45"
        });

        tutupMappingPiutangObat();

        loadDataJurnal();

    } catch (error) {

        console.error(
            "Simpan Mapping Piutang Obat:",
            error
        );

        Swal.fire({
            icon: "error",
            title: "Mapping Gagal",
            text: error.message
        });
    }
}



// =====================================================
// MAPPING COA PERSEDIAAN PENJUALAN OBAT
// =====================================================

let mappingPersediaanPenjualanCoaData = [];
let mappingPersediaanPenjualanObatKategoriId = null;
let mappingPersediaanPenjualanRuanganId = null;


// =====================================================
// BUKA POPUP MAPPING PERSEDIAAN PENJUALAN
// =====================================================

async function bukaMappingPersediaanPenjualan(jurnalId) {

    const modal = document.getElementById(
        "modalMappingPersediaanPenjualan"
    );

    if (!modal) {
        console.error("Modal Mapping Persediaan Penjualan tidak ditemukan");
        return;
    }

    document.getElementById(
        "mappingPersediaanPenjualanJurnalId"
    ).value = jurnalId;

    document.getElementById(
        "mappingPersediaanPenjualanJenisTransaksi"
    ).textContent = "Memuat...";

    document.getElementById(
        "mappingPersediaanPenjualanRuangan"
    ).textContent = "Memuat...";

    document.getElementById(
        "mappingPersediaanPenjualanObat"
    ).textContent = "Memuat...";

    document.getElementById(
        "mappingPersediaanPenjualanJenisJurnal"
    ).innerHTML = '<option value="">Memuat...</option>';

    resetAutocompletePersediaanPenjualan("Debit");
    resetAutocompletePersediaanPenjualan("Kredit");

    mappingPersediaanPenjualanCoaData = [];

    // RESET DATA TAMBAHAN
    mappingPersediaanPenjualanObatKategoriId = null;
    mappingPersediaanPenjualanRuanganId = null;

    modal.style.display = "flex";

    try {

        const response = await fetch(
            `/api/akuntansi/jurnal/mapping-persediaan-penjualan/detail/${jurnalId}`
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "Gagal mengambil detail persediaan penjualan."
            );
        }

        const data = result.data;

        // SIMPAN ID UNTUK PROSES MAPPING
        mappingPersediaanPenjualanObatKategoriId =
            data.obat_kategori_id || null;

        mappingPersediaanPenjualanRuanganId =
            data.ruangan_id || null;

        document.getElementById(
            "mappingPersediaanPenjualanJenisTransaksi"
        ).textContent = data.jenis_transaksi || "PENJUALAN OBAT";

        document.getElementById(
            "mappingPersediaanPenjualanRuangan"
        ).textContent = data.ruangan_nama || "-";

        document.getElementById(
            "mappingPersediaanPenjualanObat"
        ).textContent =
            `${data.kode_obat || "-"} - ${data.nama_obat || "-"}`;

        // JENIS JURNAL
        const selectJenis = document.getElementById(
            "mappingPersediaanPenjualanJenisJurnal"
        );

        selectJenis.innerHTML =
            '<option value="">Pilih Jenis Jurnal</option>';

        (data.jenis_jurnal_list || []).forEach(jenis => {

            const option = document.createElement("option");

            option.value = jenis.jurnal_jenis_id;

            option.textContent =
                `${jenis.jurnal_jenis_kode} - ${jenis.jurnal_jenis_nama}`;

            selectJenis.appendChild(option);
        });

        if (data.jurnal_jenis_id) {
            selectJenis.value = String(data.jurnal_jenis_id);
        }

        // DATA COA
        mappingPersediaanPenjualanCoaData = data.coa_list || [];

        setupAutocompletePersediaanPenjualan("Debit");
        setupAutocompletePersediaanPenjualan("Kredit");

        // MAPPING SEBELUMNYA
        if (data.jurnal_coa_debit_id) {
            pilihCOAPersediaanPenjualan(
                "Debit",
                data.jurnal_coa_debit_id
            );
        }

        if (data.jurnal_coa_kredit_id) {
            pilihCOAPersediaanPenjualan(
                "Kredit",
                data.jurnal_coa_kredit_id
            );
        }

    } catch (error) {

        console.error("Mapping Persediaan Penjualan:", error);

        Swal.fire({
            icon: "error",
            title: "Gagal",
            text: error.message
        });

        tutupMappingPersediaanPenjualan();
    }
}



// =====================================================
// RESET AUTOCOMPLETE PERSEDIAAN PENJUALAN
// =====================================================

function resetAutocompletePersediaanPenjualan(tipe) {

    const search = document.getElementById(
        `mappingPersediaanPenjualanCoa${tipe}Search`
    );

    const hidden = document.getElementById(
        `mappingPersediaanPenjualanCoa${tipe}`
    );

    const list = document.getElementById(
        `mappingPersediaanPenjualanCoa${tipe}List`
    );

    if (search) search.value = "";
    if (hidden) hidden.value = "";

    if (list) {
        list.innerHTML = "";
        list.style.display = "none";
    }
}


// =====================================================
// AUTOCOMPLETE COA PERSEDIAAN PENJUALAN
// =====================================================

function setupAutocompletePersediaanPenjualan(tipe) {

    const input = document.getElementById(
        `mappingPersediaanPenjualanCoa${tipe}Search`
    );

    const hidden = document.getElementById(
        `mappingPersediaanPenjualanCoa${tipe}`
    );

    const list = document.getElementById(
        `mappingPersediaanPenjualanCoa${tipe}List`
    );

    if (!input || !hidden || !list) return;

    let activeIndex = -1;
    let hasilPencarian = [];

    input.value = "";
    hidden.value = "";
    list.innerHTML = "";
    list.style.display = "none";

    function tampilkanHasil(keyword = "") {

        const cari = keyword.trim().toLowerCase();

        hasilPencarian = mappingPersediaanPenjualanCoaData.filter(coa => {

            const kode = String(
                coa.jurnal_coa_code || ""
            ).toLowerCase();

            const nama = String(
                coa.jurnal_coa_nama || ""
            ).toLowerCase();

            return kode.includes(cari) || nama.includes(cari);
        });

        activeIndex = -1;
        list.innerHTML = "";

        if (!hasilPencarian.length) {

            list.innerHTML = `
                <div class="mapping-autocomplete-empty">
                    COA tidak ditemukan
                </div>
            `;

            list.style.display = "block";
            return;
        }

        hasilPencarian.forEach((coa, index) => {

            const item = document.createElement("div");

            item.className = "mapping-autocomplete-item";

            item.innerHTML = `
                <strong>${escapeHTML(coa.jurnal_coa_code || "")}</strong>
                <span>${escapeHTML(coa.jurnal_coa_nama || "")}</span>
            `;

            item.addEventListener("mousedown", function(e) {
                e.preventDefault();
                pilihHasil(index);
            });

            list.appendChild(item);
        });

        list.style.display = "block";
    }

    function pilihHasil(index) {

        const coa = hasilPencarian[index];

        if (!coa) return;

        input.value =
            `${coa.jurnal_coa_code} - ${coa.jurnal_coa_nama}`;

        hidden.value = coa.jurnal_coa_id;

        list.style.display = "none";
        activeIndex = -1;
    }

    function updateActiveItem() {

        const items = list.querySelectorAll(
            ".mapping-autocomplete-item"
        );

        items.forEach((item, index) => {

            item.classList.toggle(
                "active",
                index === activeIndex
            );

            if (index === activeIndex) {
                item.scrollIntoView({
                    block: "nearest"
                });
            }
        });
    }

    input.oninput = function() {
        hidden.value = "";
        tampilkanHasil(this.value);
    };

    input.onkeydown = function(e) {

        if (e.key === "ArrowDown") {

            if (list.style.display === "none") {
                tampilkanHasil(input.value);
            }

            if (hasilPencarian.length) {
                e.preventDefault();

                activeIndex++;

                if (activeIndex >= hasilPencarian.length) {
                    activeIndex = 0;
                }

                updateActiveItem();
            }

        } else if (e.key === "ArrowUp") {

            if (hasilPencarian.length) {
                e.preventDefault();

                activeIndex--;

                if (activeIndex < 0) {
                    activeIndex = hasilPencarian.length - 1;
                }

                updateActiveItem();
            }

        } else if (e.key === "Enter") {

            if (
                list.style.display !== "none" &&
                activeIndex >= 0
            ) {
                e.preventDefault();
                pilihHasil(activeIndex);
            }

        } else if (e.key === "Escape") {

            list.style.display = "none";
            activeIndex = -1;
        }
    };

    input.onfocus = function() {
        tampilkanHasil(this.value);
    };

    input.onblur = function() {
        setTimeout(() => {
            list.style.display = "none";
        }, 150);
    };
}


// =====================================================
// PILIH COA PERSEDIAAN PENJUALAN
// =====================================================

function pilihCOAPersediaanPenjualan(tipe, coaId) {

    const coa = mappingPersediaanPenjualanCoaData.find(
        item => String(item.jurnal_coa_id) === String(coaId)
    );

    if (!coa) return;

    document.getElementById(
        `mappingPersediaanPenjualanCoa${tipe}`
    ).value = coa.jurnal_coa_id;

    document.getElementById(
        `mappingPersediaanPenjualanCoa${tipe}Search`
    ).value =
        `${coa.jurnal_coa_code} - ${coa.jurnal_coa_nama}`;
}


// =====================================================
// TUTUP POPUP PERSEDIAAN PENJUALAN
// =====================================================

function tutupMappingPersediaanPenjualan() {

    const modal = document.getElementById(
        "modalMappingPersediaanPenjualan"
    );

    if (modal) {
        modal.style.display = "none";
    }
}


// =====================================================
// SIMPAN MAPPING PERSEDIAAN PENJUALAN
// =====================================================

async function simpanMappingPersediaanPenjualan() {

    const jurnalId = document.getElementById(
        "mappingPersediaanPenjualanJurnalId"
    ).value;

    const jurnalJenisId = document.getElementById(
        "mappingPersediaanPenjualanJenisJurnal"
    ).value;

    const coaDebitId = document.getElementById(
        "mappingPersediaanPenjualanCoaDebit"
    ).value;

    const coaKreditId = document.getElementById(
        "mappingPersediaanPenjualanCoaKredit"
    ).value;

    // VALIDASI
    if (!jurnalId) {
        Swal.fire("Perhatian", "Jurnal belum dipilih.", "warning");
        return;
    }

    if (!jurnalJenisId) {
        Swal.fire("Perhatian", "Pilih jenis jurnal terlebih dahulu.", "warning");
        return;
    }

    if (!coaDebitId || !coaKreditId) {
        Swal.fire("Perhatian", "Pilih COA Debit dan Kredit terlebih dahulu.", "warning");
        return;
    }

    if (String(coaDebitId) === String(coaKreditId)) {
        Swal.fire("Perhatian", "COA Debit dan Kredit tidak boleh sama.", "warning");
        return;
    }

    // VALIDASI DATA PENDUKUNG
    if (
        !mappingPersediaanPenjualanObatKategoriId ||
        !mappingPersediaanPenjualanRuanganId
    ) {
        Swal.fire(
            "Perhatian",
            "Data kategori obat atau ruangan belum tersedia. Silakan buka ulang mapping.",
            "warning"
        );
        return;
    }

    // KONFIRMASI
    const konfirmasi = await Swal.fire({
        icon: "question",
        title: "Simpan Mapping Persediaan Penjualan?",
        html: `
            <div style="text-align:left">
                <p>COA Debit (HPP Penjualan):</p>
                <b>${escapeHTML(
                    document.getElementById(
                        "mappingPersediaanPenjualanCoaDebitSearch"
                    ).value
                )}</b>

                <p style="margin-top:12px">COA Kredit (Persediaan Obat):</p>
                <b>${escapeHTML(
                    document.getElementById(
                        "mappingPersediaanPenjualanCoaKreditSearch"
                    ).value
                )}</b>
            </div>
        `,
        showCancelButton: true,
        confirmButtonText: "Ya, Simpan",
        cancelButtonText: "Batal",
        confirmButtonColor: "#087b45"
    });

    if (!konfirmasi.isConfirmed) return;

    Swal.fire({
        title: "Menyimpan Mapping...",
        text: "Mohon tunggu, mapping persediaan penjualan sedang diproses.",
        allowOutsideClick: false,
        allowEscapeKey: false,
        didOpen: () => Swal.showLoading()
    });

    try {

        const response = await fetch(
            "/api/akuntansi/jurnal/mapping-persediaan-penjualan/simpan",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({

                    jurnal_rekening_trx_id: jurnalId,

                    // JENIS TRANSAKSI PERSEDIAAN
                    transaksi_persediaan_id: 2,

                    // JENIS JURNAL
                    jurnal_jenis_id: jurnalJenisId,

                    // COA
                    jurnal_coa_debit_id: coaDebitId,
                    jurnal_coa_kredit_id: coaKreditId,

                    // DATA PENDUKUNG
                    obat_kategori_id:
                        mappingPersediaanPenjualanObatKategoriId,

                    ruangan_id:
                        mappingPersediaanPenjualanRuanganId

                })
            }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "Gagal menyimpan mapping persediaan penjualan."
            );
        }

        await Swal.fire({
            icon: "success",
            title: "Mapping Berhasil",
            text: result.message || "Mapping persediaan penjualan berhasil disimpan.",
            confirmButtonColor: "#087b45"
        });

        tutupMappingPersediaanPenjualan();

        loadDataJurnal();

    } catch (error) {

        console.error(
            "Simpan Mapping Persediaan Penjualan:",
            error
        );

        Swal.fire({
            icon: "error",
            title: "Mapping Gagal",
            text: error.message
        });
    }
}




// =====================================================
// MAPPING COA PENJUALAN TAMBAHAN
// TUSLAH / EMBALASE
// =====================================================

let mappingPenjualanTambahanCoaData = [];


// =====================================================
// BUKA POPUP MAPPING TUSLAH / EMBALASE
// =====================================================
async function bukaMappingPenjualanTambahan(jurnalId, komponen) {

    komponen = String(komponen || "").toUpperCase();

    if (!["TUSLAH", "EMBALASE"].includes(komponen)) {
        Swal.fire("Perhatian", "Jenis transaksi tidak valid.", "warning");
        return;
    }

    const modal = document.getElementById(
        "modalMappingPenjualanTambahan"
    );

    if (!modal) {
        console.error("Modal Mapping Penjualan Tambahan tidak ditemukan");
        return;
    }

    document.getElementById(
        "mappingPenjualanTambahanJurnalId"
    ).value = jurnalId;

    document.getElementById(
        "mappingPenjualanTambahanJenis"
    ).value = komponen;

    document.getElementById(
        "mappingPenjualanTambahanJenisTransaksi"
    ).textContent = komponen;

    document.getElementById(
        "mappingPenjualanTambahanRuangan"
    ).textContent = "Memuat...";

    document.getElementById(
        "mappingPenjualanTambahanJenisJurnalText"
    ).textContent = "PIUTANG";

    document.getElementById(
        "mappingPenjualanTambahanJenisJurnal"
    ).innerHTML = '<option value="">Memuat...</option>';

    // Reset COA Debit dan Kredit
    resetAutocompletePenjualanTambahan();

    mappingPenjualanTambahanCoaData = [];

    modal.style.display = "flex";

    try {

        const response = await fetch(
            `/api/akuntansi/jurnal/mapping-penjualan-tambahan/detail/${jurnalId}?komponen=${komponen}`
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "Gagal mengambil detail mapping."
            );
        }

        const data = result.data;

        // =====================================
        // INFORMASI RUANGAN
        // =====================================
        document.getElementById(
            "mappingPenjualanTambahanRuangan"
        ).textContent = data.ruangan_nama || "-";

        // =====================================
        // JENIS JURNAL
        // =====================================
        const selectJenis = document.getElementById(
            "mappingPenjualanTambahanJenisJurnal"
        );

        selectJenis.innerHTML =
            '<option value="">Pilih Jenis Jurnal</option>';

        (data.jenis_jurnal_list || []).forEach(jenis => {

            const option = document.createElement("option");

            option.value = jenis.jurnal_jenis_id;

            option.textContent =
                `${jenis.jurnal_jenis_kode} - ${jenis.jurnal_jenis_nama}`;

            selectJenis.appendChild(option);
        });

        if (data.jurnal_jenis_id) {
            selectJenis.value = String(data.jurnal_jenis_id);
        }

        // =====================================
        // DATA MASTER COA
        // =====================================
        mappingPenjualanTambahanCoaData = data.coa_list || [];

        setupAutocompletePenjualanTambahan();

        // =====================================
        // ISI COA DEBIT DAN KREDIT
        // =====================================
        pilihCOAPenjualanTambahan(
            data.jurnal_coa_debit_id,
            data.jurnal_coa_kredit_id
        );

    } catch (error) {

        console.error("Mapping Penjualan Tambahan:", error);

        Swal.fire({
            icon: "error",
            title: "Gagal",
            text: error.message
        });

        tutupMappingPenjualanTambahan();
    }
}


// =====================================================
// RESET AUTOCOMPLETE
// =====================================================


function resetAutocompletePenjualanTambahan() {

    const fields = [
        {
            search: "mappingPenjualanTambahanCoaDebitSearch",
            hidden: "mappingPenjualanTambahanCoaDebit",
            list: "mappingPenjualanTambahanCoaDebitList"
        },
        {
            search: "mappingPenjualanTambahanCoaKreditSearch",
            hidden: "mappingPenjualanTambahanCoaKredit",
            list: "mappingPenjualanTambahanCoaKreditList"
        }
    ];

    fields.forEach(field => {

        const search = document.getElementById(field.search);
        const hidden = document.getElementById(field.hidden);
        const list = document.getElementById(field.list);

        if (search) {
            search.value = "";
        }

        if (hidden) {
            hidden.value = "";
        }

        if (list) {
            list.innerHTML = "";
            list.style.display = "none";
        }

    });
}



// =====================================================
// AUTOCOMPLETE COA KREDIT
// =====================================================

function setupAutocompletePenjualanTambahan() {

    const konfigurasi = [
        {
            inputId: "mappingPenjualanTambahanCoaDebitSearch",
            hiddenId: "mappingPenjualanTambahanCoaDebit",
            listId: "mappingPenjualanTambahanCoaDebitList"
        },
        {
            inputId: "mappingPenjualanTambahanCoaKreditSearch",
            hiddenId: "mappingPenjualanTambahanCoaKredit",
            listId: "mappingPenjualanTambahanCoaKreditList"
        }
    ];

    konfigurasi.forEach(config => {

        const input = document.getElementById(config.inputId);
        const hidden = document.getElementById(config.hiddenId);
        const list = document.getElementById(config.listId);

        if (!input || !hidden || !list) return;

        let activeIndex = -1;
        let hasilPencarian = [];

        input.value = "";
        hidden.value = "";
        list.innerHTML = "";
        list.style.display = "none";

        function tampilkanHasil(keyword = "") {

            const cari = keyword.trim().toLowerCase();

            hasilPencarian = mappingPenjualanTambahanCoaData.filter(coa => {

                const kode = String(
                    coa.jurnal_coa_code || ""
                ).toLowerCase();

                const nama = String(
                    coa.jurnal_coa_nama || ""
                ).toLowerCase();

                return kode.includes(cari) || nama.includes(cari);
            });

            activeIndex = -1;
            list.innerHTML = "";

            if (!hasilPencarian.length) {

                list.innerHTML = `
                    <div class="mapping-autocomplete-empty">
                        COA tidak ditemukan
                    </div>
                `;

                list.style.display = "block";
                return;
            }

            hasilPencarian.forEach((coa, index) => {

                const item = document.createElement("div");

                item.className = "mapping-autocomplete-item";

                item.innerHTML = `
                    <strong>${escapeHTML(coa.jurnal_coa_code || "")}</strong>
                    <span>${escapeHTML(coa.jurnal_coa_nama || "")}</span>
                `;

                item.addEventListener("mousedown", function(e) {
                    e.preventDefault();
                    pilihHasil(index);
                });

                list.appendChild(item);
            });

            list.style.display = "block";
        }

        function pilihHasil(index) {

            const coa = hasilPencarian[index];

            if (!coa) return;

            input.value =
                `${coa.jurnal_coa_code} - ${coa.jurnal_coa_nama}`;

            hidden.value = coa.jurnal_coa_id;

            list.style.display = "none";
            activeIndex = -1;
        }

        function updateActiveItem() {

            const items = list.querySelectorAll(
                ".mapping-autocomplete-item"
            );

            items.forEach((item, index) => {

                item.classList.toggle(
                    "active",
                    index === activeIndex
                );

                if (index === activeIndex) {
                    item.scrollIntoView({
                        block: "nearest"
                    });
                }
            });
        }

        input.oninput = function() {

            hidden.value = "";

            tampilkanHasil(this.value);
        };

        input.onkeydown = function(e) {

            if (e.key === "ArrowDown") {

                if (list.style.display === "none") {
                    tampilkanHasil(input.value);
                }

                if (hasilPencarian.length) {

                    e.preventDefault();

                    activeIndex++;

                    if (activeIndex >= hasilPencarian.length) {
                        activeIndex = 0;
                    }

                    updateActiveItem();
                }

            } else if (e.key === "ArrowUp") {

                if (hasilPencarian.length) {

                    e.preventDefault();

                    activeIndex--;

                    if (activeIndex < 0) {
                        activeIndex = hasilPencarian.length - 1;
                    }

                    updateActiveItem();
                }

            } else if (e.key === "Enter") {

                if (
                    list.style.display !== "none" &&
                    activeIndex >= 0
                ) {
                    e.preventDefault();
                    pilihHasil(activeIndex);
                }

            } else if (e.key === "Escape") {

                list.style.display = "none";
                activeIndex = -1;
            }
        };

        input.onfocus = function() {
            tampilkanHasil(this.value);
        };

        input.onblur = function() {

            setTimeout(() => {
                list.style.display = "none";
            }, 150);
        };

    });
}



// =====================================================
// PILIH COA DARI MAPPING SEBELUMNYA
// =====================================================

function pilihCOAPenjualanTambahan(coaDebitId, coaKreditId) {

    // =====================================
    // ISI COA DEBIT
    // =====================================
    if (coaDebitId) {

        const coaDebit = mappingPenjualanTambahanCoaData.find(
            item => String(item.jurnal_coa_id) === String(coaDebitId)
        );

        if (coaDebit) {

            document.getElementById(
                "mappingPenjualanTambahanCoaDebit"
            ).value = coaDebit.jurnal_coa_id;

            document.getElementById(
                "mappingPenjualanTambahanCoaDebitSearch"
            ).value =
                `${coaDebit.jurnal_coa_code} - ${coaDebit.jurnal_coa_nama}`;
        }
    }

    // =====================================
    // ISI COA KREDIT
    // =====================================
    if (coaKreditId) {

        const coaKredit = mappingPenjualanTambahanCoaData.find(
            item => String(item.jurnal_coa_id) === String(coaKreditId)
        );

        if (coaKredit) {

            document.getElementById(
                "mappingPenjualanTambahanCoaKredit"
            ).value = coaKredit.jurnal_coa_id;

            document.getElementById(
                "mappingPenjualanTambahanCoaKreditSearch"
            ).value =
                `${coaKredit.jurnal_coa_code} - ${coaKredit.jurnal_coa_nama}`;
        }
    }
}


// =====================================================
// TUTUP POPUP
// =====================================================

function tutupMappingPenjualanTambahan() {

    const modal = document.getElementById(
        "modalMappingPenjualanTambahan"
    );

    if (modal) {
        modal.style.display = "none";
    }
}


// =====================================================
// SIMPAN MAPPING TUSLAH / EMBALASE
// =====================================================
async function simpanMappingPenjualanTambahan() {

    const jurnalId = document.getElementById(
        "mappingPenjualanTambahanJurnalId"
    ).value;

    const komponen = document.getElementById(
        "mappingPenjualanTambahanJenis"
    ).value;

    const jurnalJenisId = document.getElementById(
        "mappingPenjualanTambahanJenisJurnal"
    ).value;

    const coaDebitId = document.getElementById(
        "mappingPenjualanTambahanCoaDebit"
    ).value;

    const coaKreditId = document.getElementById(
        "mappingPenjualanTambahanCoaKredit"
    ).value;

    // =====================================
    // VALIDASI
    // =====================================
    if (!jurnalId) {
        Swal.fire("Perhatian", "Jurnal belum dipilih.", "warning");
        return;
    }

    if (!["TUSLAH", "EMBALASE"].includes(komponen)) {
        Swal.fire("Perhatian", "Jenis transaksi tidak valid.", "warning");
        return;
    }

    if (!jurnalJenisId) {
        Swal.fire("Perhatian", "Pilih jenis jurnal.", "warning");
        return;
    }

    if (!coaDebitId) {
        Swal.fire("Perhatian", "Pilih COA Debit.", "warning");
        return;
    }

    if (!coaKreditId) {
        Swal.fire("Perhatian", "Pilih COA Kredit.", "warning");
        return;
    }

    if (String(coaDebitId) === String(coaKreditId)) {
        Swal.fire(
            "Perhatian",
            "COA Debit dan COA Kredit tidak boleh sama.",
            "warning"
        );
        return;
    }

    // =====================================
    // NAMA COA
    // =====================================
    const namaCoaDebit = document.getElementById(
        "mappingPenjualanTambahanCoaDebitSearch"
    ).value;

    const namaCoaKredit = document.getElementById(
        "mappingPenjualanTambahanCoaKreditSearch"
    ).value;

    // =====================================
    // KONFIRMASI
    // =====================================
    const konfirmasi = await Swal.fire({
        icon: "question",
        title: "Simpan Mapping COA?",
        html: `
            <div style="text-align:left">
                <p>Jenis Transaksi:</p>
                <b>${escapeHTML(komponen)}</b>

                <p style="margin-top:12px">COA Debit:</p>
                <b>${escapeHTML(namaCoaDebit)}</b>

                <p style="margin-top:12px">COA Kredit:</p>
                <b>${escapeHTML(namaCoaKredit)}</b>
            </div>
        `,
        showCancelButton: true,
        confirmButtonText: "Ya, Simpan",
        cancelButtonText: "Batal",
        confirmButtonColor: "#087b45"
    });

    if (!konfirmasi.isConfirmed) return;

    // =====================================
    // PROSES SIMPAN
    // =====================================
    Swal.fire({
        title: "Menyimpan Mapping...",
        text: "Mohon tunggu.",
        allowOutsideClick: false,
        allowEscapeKey: false,
        didOpen: () => Swal.showLoading()
    });

    try {

        const response = await fetch(
            "/api/akuntansi/jurnal/mapping-penjualan-tambahan/simpan",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    jurnal_rekening_trx_id: jurnalId,
                    transaksi_penjualan_tambahan: komponen,
                    jurnal_jenis_id: jurnalJenisId,
                    jurnal_coa_debit_id: coaDebitId,
                    jurnal_coa_kredit_id: coaKreditId
                })
            }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "Gagal menyimpan mapping."
            );
        }

        await Swal.fire({
            icon: "success",
            title: "Mapping Berhasil",
            text: result.message || "Mapping berhasil disimpan.",
            confirmButtonColor: "#087b45"
        });

        tutupMappingPenjualanTambahan();

        loadDataJurnal();

    } catch (error) {

        console.error(
            "Simpan Mapping Penjualan Tambahan:",
            error
        );

        Swal.fire({
            icon: "error",
            title: "Mapping Gagal",
            text: error.message
        });
    }
}


// =====================================================
// LOAD MASTER JENIS JURNAL
// =====================================================
async function loadMasterJenisJurnal() {
    const select = document.getElementById("filterJenis");

    if (!select) return;

    try {
        const response = await fetch(
            "/api/akuntansi/jurnal/master/jenis"
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "Gagal mengambil master jenis jurnal"
            );
        }

        select.innerHTML = `
            <option value="">Semua Jenis</option>
        `;

        result.data.forEach(item => {
            const option = document.createElement("option");

            option.value = item.jurnal_jenis_kode;
            option.textContent = item.jurnal_jenis_nama;

            select.appendChild(option);
        });

    } catch (error) {
        console.error("Load Master Jenis Jurnal:", error);
    }
}

// ==========================================
// BUKA POPUP MAPPING JURNAL PEMBAYARAN
// ==========================================

// ==========================================
// BUKA POPUP MAPPING JURNAL PEMBAYARAN
// ==========================================
let mappingCoaPembayaranData = [];
async function bukaMappingPembayaran(jurnalId) {

    const modal = document.getElementById("modalMappingPembayaran");

    if (!modal) {
        console.error("Modal Mapping Pembayaran tidak ditemukan");
        return;
    }

    document.getElementById("mappingPembayaranJurnalId").value = jurnalId;

    // =====================================
    // RESET INFORMASI
    // =====================================

    document.getElementById("mappingPembayaranJenisTransaksi").textContent = "Memuat...";
    document.getElementById("mappingPembayaranNomor").textContent = "Memuat...";
    document.getElementById("mappingPembayaranKunjungan").textContent = "Memuat...";
    document.getElementById("mappingPembayaranPasien").textContent = "Memuat...";
    document.getElementById("mappingPembayaranRuangan").textContent = "Memuat...";

    const container = document.getElementById("mappingPembayaranDetail");

    container.innerHTML = `
        <div class="mapping-empty">
            Memuat detail mapping pembayaran...
        </div>
    `;

    modal.style.display = "flex";

    try {

        // =====================================
        // AMBIL DATA DARI API
        // =====================================

        const response = await fetch(
            `/api/akuntansi/jurnal/mapping-pembayaran/detail/${jurnalId}`
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "Gagal mengambil data mapping pembayaran"
            );
        }

        const data = result.data;

        // =====================================
        // INFORMASI PEMBAYARAN
        // =====================================

        document.getElementById("mappingPembayaranJenisTransaksi").textContent =
            data.jenis_transaksi || "-";

        document.getElementById("mappingPembayaranNomor").textContent =
            data.nomor_pembayaran || "-";

        document.getElementById("mappingPembayaranKunjungan").textContent =
            data.nomor_kunjungan || "-";

        document.getElementById("mappingPembayaranPasien").textContent =
            `${data.no_rm || "-"} - ${data.nama_pasien || "-"}`;

        document.getElementById("mappingPembayaranRuangan").textContent =
            data.nama_ruangan || "-";

        // =====================================
        // MASTER COA PEMBAYARAN
        // =====================================

        mappingCoaPembayaranData = data.coa_list || [];

        const detailJurnal = data.detail_jurnal || [];

        if (!detailJurnal.length) {
            container.innerHTML = `
                <div class="mapping-empty">
                    Tidak ada detail jurnal pembayaran.
                </div>
            `;
            return;
        }

        if (!mappingCoaPembayaranData.length) {
            throw new Error("Daftar COA tidak tersedia");
        }

        // =====================================
        // RENDER DETAIL JURNAL
        // =====================================

        container.innerHTML = `
            <div class="mapping-pembayaran-table-wrapper">
                <table class="mapping-pembayaran-table">
                    <thead>
                        <tr>
                            <th width="50">No</th>
                            <th>Keterangan</th>
                            <th width="150">Debit</th>
                            <th width="150">Kredit</th>
                            <th width="320">Mapping COA</th>
                        </tr>
                    </thead>

                    <tbody>
                        ${detailJurnal.map((detail, index) => {

                            const coaTerpilih = mappingCoaPembayaranData.find(
                                coa =>
                                    Number(coa.jurnal_coa_id) ===
                                    Number(detail.jurnal_coa_id)
                            );

                            const nilaiCOA = coaTerpilih
                                ? `${coaTerpilih.jurnal_coa_code} - ${coaTerpilih.jurnal_coa_nama}`
                                : "";

                            return `
                                <tr>
                                    <td>${index + 1}</td>

                                    <td>
                                        ${escapeHTML(detail.keterangan || "-")}
                                    </td>

                                    <td class="nilai-cell">
                                        Rp ${formatRupiah(detail.debit)}
                                    </td>

                                    <td class="nilai-cell">
                                        Rp ${formatRupiah(detail.kredit)}
                                    </td>

                                    <td>
                                        <div class="mapping-pembayaran-coa-wrapper">

                                            <input
                                                type="text"
                                                class="mapping-pembayaran-coa-search"
                                                data-detail-id="${detail.jurnal_rekening_detail_id}"
                                                placeholder="Cari kode atau nama COA..."
                                                autocomplete="off"
                                                value="${escapeHTML(nilaiCOA)}">

                                            <input
                                                type="hidden"
                                                class="mapping-pembayaran-coa"
                                                data-detail-id="${detail.jurnal_rekening_detail_id}"
                                                value="${detail.jurnal_coa_id || ""}">

                                            <div
                                                class="mapping-pembayaran-coa-list"
                                                data-detail-id="${detail.jurnal_rekening_detail_id}"
                                                style="display:none;">
                                            </div>

                                        </div>
                                    </td>
                                </tr>
                            `;

                        }).join("")}
                    </tbody>
                </table>
            </div>
        `;

        // =====================================
        // INISIALISASI AUTOCOMPLETE COA
        // KHUSUS MAPPING PEMBAYARAN
        // =====================================

        detailJurnal.forEach(detail => {

            setupAutocompleteCOAPembayaran(
                detail.jurnal_rekening_detail_id
            );

        });

    } catch (error) {

        console.error("Mapping Pembayaran:", error);

        Swal.fire({
            icon: "error",
            title: "Gagal",
            text: error.message
        });

        tutupMappingPembayaran();
    }
}


// ==========================================
// SIMPAN MAPPING JURNAL PEMBAYARAN
// ==========================================

async function simpanMappingPembayaran() {

    // =====================================
    // AMBIL ID JURNAL
    // =====================================

    const jurnalId = Number(
        document.getElementById("mappingPembayaranJurnalId").value
    );

    if (!jurnalId || !Number.isInteger(jurnalId)) {
        Swal.fire({
            icon: "warning",
            title: "Perhatian",
            text: "ID jurnal pembayaran tidak ditemukan."
        });
        return;
    }

    // =====================================
    // AMBIL SELURUH DETAIL MAPPING
    // =====================================

    const selectCOA = document.querySelectorAll(
        "#mappingPembayaranDetail .mapping-pembayaran-coa"
    );

    if (!selectCOA.length) {
        Swal.fire({
            icon: "warning",
            title: "Perhatian",
            text: "Detail jurnal pembayaran tidak ditemukan."
        });
        return;
    }

    const detailMapping = [];
    const detailIdSet = new Set();

    let adaBelumMapping = false;
    let adaDetailTidakValid = false;

    selectCOA.forEach(select => {

        const detailId = Number(select.dataset.detailId);
        const coaId = Number(select.value);

        // Validasi ID detail dan COA
        if (
            !Number.isInteger(detailId) ||
            detailId <= 0 ||
            !Number.isInteger(coaId) ||
            coaId <= 0
        ) {
            adaBelumMapping = true;
            return;
        }

        // Pastikan tidak ada detail duplikat
        if (detailIdSet.has(detailId)) {
            adaDetailTidakValid = true;
            return;
        }

        detailIdSet.add(detailId);

        detailMapping.push({
            jurnal_rekening_detail_id: detailId,
            jurnal_coa_id: coaId
        });

    });

    // =====================================
    // VALIDASI MAPPING
    // =====================================

    if (adaDetailTidakValid) {
        Swal.fire({
            icon: "error",
            title: "Detail Tidak Valid",
            text: "Ditemukan ID detail jurnal yang duplikat."
        });
        return;
    }

    if (adaBelumMapping || detailMapping.length !== selectCOA.length) {
        Swal.fire({
            icon: "warning",
            title: "Mapping Belum Lengkap",
            text: "Silakan pilih COA untuk seluruh detail jurnal pembayaran."
        });
        return;
    }

    // =====================================
    // KONFIRMASI SIMPAN
    // =====================================

    const konfirmasi = await Swal.fire({
        icon: "question",
        title: "Simpan Mapping Pembayaran?",
        html: `
            <div style="text-align:left">
                <p>
                    Total detail:
                    <b>${detailMapping.length} baris</b>
                </p>
                <p>
                    Seluruh detail jurnal akan menggunakan
                    COA yang telah dipilih.
                </p>
            </div>
        `,
        showCancelButton: true,
        confirmButtonText: "Ya, Simpan",
        cancelButtonText: "Batal",
        confirmButtonColor: "#087b45"
    });

    if (!konfirmasi.isConfirmed) return;

    // =====================================
    // LOADING
    // =====================================

    Swal.fire({
        title: "Menyimpan Mapping...",
        text: "Mohon tunggu, mapping COA sedang diproses.",
        allowOutsideClick: false,
        allowEscapeKey: false,
        didOpen: () => Swal.showLoading()
    });

    try {

        // =====================================
        // KIRIM DATA KE API
        // =====================================

        const response = await fetch(
            "/api/akuntansi/jurnal/mapping-pembayaran/simpan",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    jurnal_rekening_trx_id: jurnalId,
                    detail_mapping: detailMapping
                })
            }
        );

        // =====================================
        // BACA RESPONS API
        // =====================================

        const responseText = await response.text();

        let result;

        try {
            result = responseText
                ? JSON.parse(responseText)
                : {};
        } catch (parseError) {
            throw new Error(
                `Respons API tidak valid (HTTP ${response.status}).`
            );
        }

        // =====================================
        // VALIDASI RESPONS API
        // =====================================

        if (!response.ok || !result.success) {
            throw new Error(
                result.message ||
                `Gagal menyimpan mapping pembayaran (HTTP ${response.status}).`
            );
        }

        // =====================================
        // BERHASIL
        // =====================================

        await Swal.fire({
            icon: "success",
            title: "Mapping Berhasil",
            text: result.message ||
                "Mapping jurnal pembayaran berhasil disimpan.",
            confirmButtonColor: "#087b45"
        });

        // Tutup popup setelah berhasil
        tutupMappingPembayaran();

        // Refresh tabel jurnal
        loadDataJurnal();

    } catch (error) {

        console.error(
            "Simpan Mapping Pembayaran:",
            error
        );

        Swal.fire({
            icon: "error",
            title: "Mapping Gagal",
            text: error.message ||
                "Terjadi kesalahan saat menyimpan mapping pembayaran."
        });

    }
}


function tutupMappingPembayaran() {
    const modal = document.getElementById("modalMappingPembayaran");

    if (modal) {
        modal.style.display = "none";
    }
}


/* =====================================================
   AUTOCOMPLETE COA MAPPING PEMBAYARAN
===================================================== */

function setupAutocompleteCOAPembayaran(detailId) {

    const container = document.getElementById(
        "mappingPembayaranDetail"
    );

    const input = container.querySelector(
        `.mapping-pembayaran-coa-search[data-detail-id="${detailId}"]`
    );

    const hidden = container.querySelector(
        `.mapping-pembayaran-coa[data-detail-id="${detailId}"]`
    );

    const list = container.querySelector(
        `.mapping-pembayaran-coa-list[data-detail-id="${detailId}"]`
    );

    if (!input || !hidden || !list) return;

    let activeIndex = -1;
    let hasilPencarian = [];

    function tampilkanHasil(keyword = "") {

        const cari = keyword.trim().toLowerCase();

        hasilPencarian = mappingCoaPembayaranData.filter(coa => {

            const kode = String(
                coa.jurnal_coa_code || ""
            ).toLowerCase();

            const nama = String(
                coa.jurnal_coa_nama || ""
            ).toLowerCase();

            return kode.includes(cari) || nama.includes(cari);
        });

        activeIndex = -1;
        list.innerHTML = "";

        if (!hasilPencarian.length) {

            list.innerHTML = `
                <div class="mapping-autocomplete-empty">
                    COA tidak ditemukan
                </div>
            `;

            list.style.display = "block";
            return;
        }

        hasilPencarian.forEach((coa, index) => {

            const item = document.createElement("div");

            item.className = "mapping-autocomplete-item";

            item.innerHTML = `
                <strong>${escapeHTML(coa.jurnal_coa_code || "")}</strong>
                <span>${escapeHTML(coa.jurnal_coa_nama || "")}</span>
            `;

            item.addEventListener("mousedown", function(e) {
                e.preventDefault();
                pilihCOAPembayaran(index);
            });

            list.appendChild(item);
        });

        list.style.display = "block";
    }

    function pilihCOAPembayaran(index) {

        const coa = hasilPencarian[index];

        if (!coa) return;

        input.value =
            `${coa.jurnal_coa_code} - ${coa.jurnal_coa_nama}`;

        hidden.value = coa.jurnal_coa_id;

        list.style.display = "none";
        activeIndex = -1;
    }

    function updateActiveItem() {

        const items = list.querySelectorAll(
            ".mapping-autocomplete-item"
        );

        items.forEach((item, index) => {

            item.classList.toggle(
                "active",
                index === activeIndex
            );

            if (index === activeIndex) {
                item.scrollIntoView({
                    block: "nearest"
                });
            }
        });
    }

    input.oninput = function() {

        hidden.value = "";

        tampilkanHasil(this.value);
    };

    input.onkeydown = function(e) {

        if (e.key === "ArrowDown") {

            if (list.style.display === "none") {
                tampilkanHasil(input.value);
            }

            if (hasilPencarian.length) {

                e.preventDefault();

                activeIndex++;

                if (activeIndex >= hasilPencarian.length) {
                    activeIndex = 0;
                }

                updateActiveItem();
            }

        } else if (e.key === "ArrowUp") {

            if (hasilPencarian.length) {

                e.preventDefault();

                activeIndex--;

                if (activeIndex < 0) {
                    activeIndex = hasilPencarian.length - 1;
                }

                updateActiveItem();
            }

        } else if (e.key === "Enter") {

            if (
                list.style.display !== "none" &&
                activeIndex >= 0
            ) {

                e.preventDefault();

                pilihCOAPembayaran(activeIndex);
            }

        } else if (e.key === "Escape") {

            list.style.display = "none";
            activeIndex = -1;
        }
    };

    input.onfocus = function() {
        tampilkanHasil(this.value);
    };

    input.onblur = function() {

        setTimeout(() => {
            list.style.display = "none";
        }, 150);

    };
}


// ==========================================
// BUKA POPUP MAPPING COA MUTASI PERSEDIAAN
// ==========================================

let mappingMutasiCoaData = [];
let mappingMutasiDaftarObat = [];

// Penanda apakah mapping per arah sudah terkunci
let mappingMutasiDebitLocked = false;
let mappingMutasiKreditLocked = false;

// =====================================================
// HELPER: KUNCI / BUKA INPUT AUTOCOMPLETE MUTASI
// =====================================================
function setLockAutocompleteMutasi(tipe, locked) {

    const search = document.getElementById(
        `mappingMutasiCoa${tipe}Search`
    );

    const hidden = document.getElementById(
        `mappingMutasiCoa${tipe}`
    );

    const list = document.getElementById(
        `mappingMutasiCoa${tipe}List`
    );

    if (search) {
        search.disabled = locked;
        search.dataset.mappingLocked = locked ? "true" : "false";

        search.style.background = locked ? "#e9ecef" : "";
        search.style.cursor = locked ? "not-allowed" : "";
    }

    if (hidden) {
        hidden.dataset.mappingLocked = locked ? "true" : "false";
    }

    if (list) {
        list.style.display = "none";
    }

    if (tipe === "Debit") {
        mappingMutasiDebitLocked = locked;
    } else {
        mappingMutasiKreditLocked = locked;
    }
}


// =====================================================
// HELPER: RESTORE DAN LOCK COA
// =====================================================
function restoreLockCOAMutasi(tipe, coaId) {

    if (!coaId) {
        resetAutocompleteCOAMutasi(tipe);
        setLockAutocompleteMutasi(tipe, false);
        return;
    }

    pilihCOAMutasi(tipe, coaId);

    setLockAutocompleteMutasi(tipe, true);
}


// =====================================================
// BUKA MODAL MAPPING MUTASI
// =====================================================
async function bukaMappingMutasi(jurnalId) {

    const modal = document.getElementById(
        "modalMappingMutasi"
    );

    if (!modal) {
        console.error("Modal Mapping Mutasi tidak ditemukan");
        return;
    }

    // =================================
    // SIMPAN ID JURNAL
    // =================================

    document.getElementById(
        "mappingMutasiJurnalId"
    ).value = jurnalId;

    // =================================
    // RESET INFORMASI TRANSAKSI
    // =================================

    document.getElementById(
        "mappingMutasiJenisTransaksi"
    ).textContent = "Memuat...";

    document.getElementById(
        "mappingMutasiNomor"
    ).textContent = "Memuat...";

    document.getElementById(
        "mappingMutasiRuanganAsal"
    ).textContent = "Memuat...";

    document.getElementById(
        "mappingMutasiRuanganTujuan"
    ).textContent = "Memuat...";

    document.getElementById(
        "mappingMutasiDaftarObat"
    ).innerHTML = `
        <div class="text-muted">
            Memuat daftar obat...
        </div>
    `;

    // =================================
    // RESET JENIS JURNAL
    // =================================

    const selectJenisJurnal = document.getElementById(
        "mappingMutasiJenisJurnal"
    );

    selectJenisJurnal.innerHTML =
        '<option value="">Memuat Jenis Jurnal...</option>';

    // =================================
    // RESET AUTOCOMPLETE
    // =================================

    resetAutocompleteCOAMutasi("Debit");
    resetAutocompleteCOAMutasi("Kredit");

    setLockAutocompleteMutasi("Debit", false);
    setLockAutocompleteMutasi("Kredit", false);

    mappingMutasiCoaData = [];
    mappingMutasiDaftarObat = [];

    // =================================
    // TAMPILKAN MODAL
    // =================================

    modal.style.display = "flex";

    try {

        // =================================
        // AMBIL DATA DARI API
        // =================================

        const response = await fetch(
            `/api/akuntansi/jurnal/mapping-mutasi/detail/${jurnalId}`
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message ||
                "Gagal mengambil data mapping mutasi."
            );
        }

        const data = result.data || {};

        // =================================
        // SIMPAN DATA MAPPING
        // =================================

        mappingMutasiDaftarObat =
            data.mapping_list || [];

        console.log(
            "DATA MAPPING MUTASI:",
            mappingMutasiDaftarObat
        );

        // =================================
        // INFORMASI TRANSAKSI
        // =================================

        document.getElementById(
            "mappingMutasiJenisTransaksi"
        ).textContent =
            data.jenis_transaksi || "Mutasi Persediaan";

        document.getElementById(
            "mappingMutasiNomor"
        ).textContent =
            data.mutasi_id || "-";

        document.getElementById(
            "mappingMutasiRuanganAsal"
        ).textContent =
            data.ruangan_asal_nama || "-";

        document.getElementById(
            "mappingMutasiRuanganTujuan"
        ).textContent =
            data.ruangan_tujuan_nama || "-";

        // =================================
        // DAFTAR OBAT
        // =================================

        const containerObat = document.getElementById(
            "mappingMutasiDaftarObat"
        );

        containerObat.innerHTML = "";

        if (mappingMutasiDaftarObat.length > 0) {

            mappingMutasiDaftarObat.forEach((kategori, index) => {

                const item = document.createElement("div");

                item.className = "mapping-mutasi-obat-item";

                item.innerHTML = `
                    <div>
                        <strong>
                            ${index + 1}. Kategori ID:
                            ${kategori.obat_kategori_id}
                        </strong>
                    </div>

                    <div>
                        Jumlah Item: ${kategori.jumlah_item || 0}
                    </div>

                    <div>
                        ${escapeHTML(kategori.daftar_obat || "-")}
                    </div>
                `;

                containerObat.appendChild(item);

            });

        } else {

            containerObat.innerHTML = `
                <div class="text-muted">
                    Tidak ada detail obat.
                </div>
            `;
        }

        // =================================
        // JENIS JURNAL
        // =================================

        selectJenisJurnal.innerHTML =
            '<option value="">Pilih Jenis Jurnal</option>';

        (data.jenis_jurnal_list || []).forEach(jenis => {

            const option = document.createElement("option");

            option.value = jenis.jurnal_jenis_id;

            option.textContent =
                `${jenis.jurnal_jenis_kode} - ${jenis.jurnal_jenis_nama}`;

            selectJenisJurnal.appendChild(option);

        });

        if (data.jurnal_jenis_id) {
            selectJenisJurnal.value =
                String(data.jurnal_jenis_id);
        }

        // =================================
        // DAFTAR COA LEVEL 5
        // =================================

        mappingMutasiCoaData =
            data.coa_list || [];

        setupAutocompleteCOAMutasi("Debit");
        setupAutocompleteCOAMutasi("Kredit");

        // =================================
        // AMBIL COA UNIK PER ARAH
        // =================================

        const daftarCoaDebit = [
            ...new Set(
                mappingMutasiDaftarObat
                    .map(item =>
                        item.masuk?.jurnal_coa_debit_id
                    )
                    .filter(id =>
                        id !== null &&
                        id !== undefined &&
                        id !== ""
                    )
                    .map(Number)
            )
        ];

        const daftarCoaKredit = [
            ...new Set(
                mappingMutasiDaftarObat
                    .map(item =>
                        item.keluar?.jurnal_coa_kredit_id
                    )
                    .filter(id =>
                        id !== null &&
                        id !== undefined &&
                        id !== ""
                    )
                    .map(Number)
            )
        ];

        // =================================
        // RESTORE COA DEBIT = MASUK
        // =================================

        if (daftarCoaDebit.length === 1) {

            restoreLockCOAMutasi(
                "Debit",
                daftarCoaDebit[0]
            );

        } else if (daftarCoaDebit.length === 0) {

            resetAutocompleteCOAMutasi("Debit");

            setLockAutocompleteMutasi(
                "Debit",
                false
            );

        } else {

            resetAutocompleteCOAMutasi("Debit");

            setLockAutocompleteMutasi(
                "Debit",
                true
            );

            console.warn(
                "COA Debit berbeda antar kategori:",
                daftarCoaDebit
            );
        }

        // =================================
        // RESTORE COA KREDIT = KELUAR
        // =================================

        if (daftarCoaKredit.length === 1) {

            restoreLockCOAMutasi(
                "Kredit",
                daftarCoaKredit[0]
            );

        } else if (daftarCoaKredit.length === 0) {

            resetAutocompleteCOAMutasi("Kredit");

            setLockAutocompleteMutasi(
                "Kredit",
                false
            );

        } else {

            resetAutocompleteCOAMutasi("Kredit");

            setLockAutocompleteMutasi(
                "Kredit",
                true
            );

            console.warn(
                "COA Kredit berbeda antar kategori:",
                daftarCoaKredit
            );
        }

        // =================================
        // PERINGATAN COA BERBEDA
        // =================================

        if (
            daftarCoaDebit.length > 1 ||
            daftarCoaKredit.length > 1
        ) {

            Swal.fire({
                icon: "warning",
                title: "Mapping COA Berbeda",
                text:
                    "Ditemukan COA berbeda antar kategori obat. " +
                    "Input terkait dikunci untuk mencegah mapping " +
                    "kategori tertukar."
            });
        }

        // =================================
        // DEBUG
        // =================================

        console.log(
            "MAPPING COA DEBIT:",
            daftarCoaDebit
        );

        console.log(
            "MAPPING COA KREDIT:",
            daftarCoaKredit
        );

        console.log(
            "DEBIT LOCKED:",
            mappingMutasiDebitLocked
        );

        console.log(
            "KREDIT LOCKED:",
            mappingMutasiKreditLocked
        );

    } catch (error) {

        console.error(
            "Mapping Mutasi:",
            error
        );

        Swal.fire({
            icon: "error",
            title: "Gagal",
            text: error.message
        });

        tutupMappingMutasi();
    }
}




// ==========================================
// AUTOCOMPLETE COA MUTASI PERSEDIAAN
// ==========================================

function resetAutocompleteCOAMutasi(tipe) {

    const input = document.getElementById(
        `mappingMutasiCoa${tipe}Search`
    );

    const hidden = document.getElementById(
        `mappingMutasiCoa${tipe}`
    );

    const list = document.getElementById(
        `mappingMutasiCoa${tipe}List`
    );

    if (!input || !hidden || !list) {
        console.error(`Elemen autocomplete COA Mutasi ${tipe} tidak ditemukan`);
        return;
    }

    input.value = "";
    hidden.value = "";

    list.innerHTML = "";
    list.style.display = "none";
}


// ==========================================
// SETUP AUTOCOMPLETE COA MUTASI
// ==========================================

function setupAutocompleteCOAMutasi(tipe) {

    const input = document.getElementById(
        `mappingMutasiCoa${tipe}Search`
    );

    const hidden = document.getElementById(
        `mappingMutasiCoa${tipe}`
    );

    const list = document.getElementById(
        `mappingMutasiCoa${tipe}List`
    );

    if (!input || !hidden || !list) {
        console.error(`Elemen autocomplete COA Mutasi ${tipe} tidak ditemukan`);
        return;
    }

    let activeIndex = -1;
    let hasilPencarian = [];

    input.value = "";
    hidden.value = "";
    list.innerHTML = "";
    list.style.display = "none";

    // =================================
    // TAMPILKAN HASIL PENCARIAN
    // =================================

    function tampilkanHasil(keyword = "") {

        const cari = keyword.trim().toLowerCase();

        hasilPencarian = mappingMutasiCoaData.filter(coa => {

            const kode = String(
                coa.jurnal_coa_code || ""
            ).toLowerCase();

            const nama = String(
                coa.jurnal_coa_nama || ""
            ).toLowerCase();

            return kode.includes(cari) || nama.includes(cari);
        });

        activeIndex = -1;
        list.innerHTML = "";

        if (!hasilPencarian.length) {

            list.innerHTML = `
                <div class="mapping-autocomplete-empty">
                    COA tidak ditemukan
                </div>
            `;

            list.style.display = "block";
            return;
        }

        hasilPencarian.forEach((coa, index) => {

            const item = document.createElement("div");

            item.className = "mapping-autocomplete-item";

            item.innerHTML = `
                <strong>${escapeHTML(coa.jurnal_coa_code || "")}</strong>
                <span>${escapeHTML(coa.jurnal_coa_nama || "")}</span>
            `;

            item.addEventListener("mousedown", function(e) {

                e.preventDefault();

                pilihHasil(index);
            });

            list.appendChild(item);
        });

        list.style.display = "block";
    }


    // =================================
    // PILIH HASIL COA
    // =================================

    function pilihHasil(index) {

        const coa = hasilPencarian[index];

        if (!coa) return;

        input.value =
            `${coa.jurnal_coa_code} - ${coa.jurnal_coa_nama}`;

        hidden.value = coa.jurnal_coa_id;

        list.style.display = "none";
        activeIndex = -1;
    }


    // =================================
    // KEYBOARD NAVIGATION
    // =================================

    function updateActiveItem() {

        const items = list.querySelectorAll(
            ".mapping-autocomplete-item"
        );

        items.forEach((item, index) => {

            item.classList.toggle(
                "active",
                index === activeIndex
            );

            if (index === activeIndex) {

                item.scrollIntoView({
                    block: "nearest"
                });

            }
        });
    }


    // =================================
    // INPUT PENCARIAN
    // =================================

    input.oninput = function() {

        // Hapus ID pilihan lama ketika teks berubah
        hidden.value = "";

        tampilkanHasil(this.value);
    };


    // =================================
    // KEYBOARD EVENT
    // =================================

    input.onkeydown = function(e) {

        if (e.key === "ArrowDown") {

            if (list.style.display === "none") {
                tampilkanHasil(input.value);
            }

            if (hasilPencarian.length) {

                e.preventDefault();

                activeIndex++;

                if (activeIndex >= hasilPencarian.length) {
                    activeIndex = 0;
                }

                updateActiveItem();
            }

        } else if (e.key === "ArrowUp") {

            if (hasilPencarian.length) {

                e.preventDefault();

                activeIndex--;

                if (activeIndex < 0) {
                    activeIndex = hasilPencarian.length - 1;
                }

                updateActiveItem();
            }

        } else if (e.key === "Enter") {

            if (
                list.style.display !== "none" &&
                activeIndex >= 0
            ) {

                e.preventDefault();

                pilihHasil(activeIndex);
            }

        } else if (e.key === "Escape") {

            list.style.display = "none";
            activeIndex = -1;
        }
    };


    // =================================
    // FOCUS DAN BLUR
    // =================================

    input.onfocus = function() {

        tampilkanHasil(this.value);
    };

    input.onblur = function() {

        setTimeout(() => {
            list.style.display = "none";
        }, 150);
    };
}


// ==========================================
// PILIH COA DARI ID MAPPING MUTASI
// ==========================================

function pilihCOAMutasi(tipe, coaId) {

    const coa = mappingMutasiCoaData.find(
        item =>
            String(item.jurnal_coa_id) === String(coaId)
    );

    if (!coa) return;

    document.getElementById(
        `mappingMutasiCoa${tipe}`
    ).value = coa.jurnal_coa_id;

    document.getElementById(
        `mappingMutasiCoa${tipe}Search`
    ).value =
        `${coa.jurnal_coa_code} - ${coa.jurnal_coa_nama}`;
}


// =====================================================
// TUTUP MODAL MAPPING MUTASI
// =====================================================
function tutupMappingMutasi() {
    const modal = document.getElementById('modalMappingMutasi');

    if (modal) {
        modal.classList.remove('show');
        modal.style.display = 'none';
    }

    // Reset ID jurnal
    const jurnalId = document.getElementById('mappingMutasiJurnalId');
    if (jurnalId) jurnalId.value = '';

    // Reset informasi transaksi
    const jenisTransaksi = document.getElementById('mappingMutasiJenisTransaksi');
    if (jenisTransaksi) jenisTransaksi.value = '';

    const nomor = document.getElementById('mappingMutasiNomor');
    if (nomor) nomor.value = '';

    const ruanganAsal = document.getElementById('mappingMutasiRuanganAsal');
    if (ruanganAsal) ruanganAsal.value = '';

    const ruanganTujuan = document.getElementById('mappingMutasiRuanganTujuan');
    if (ruanganTujuan) ruanganTujuan.value = '';

    const daftarObat = document.getElementById('mappingMutasiDaftarObat');
    if (daftarObat) daftarObat.innerHTML = '';

    // Reset jenis jurnal
    const jenisJurnal = document.getElementById('mappingMutasiJenisJurnal');
    if (jenisJurnal) jenisJurnal.innerHTML = '';

    // Reset autocomplete COA
    resetAutocompleteCOAMutasi('Debit');
    resetAutocompleteCOAMutasi('Kredit');

    // Reset data COA
    mappingMutasiCoaData = [];
}

// =====================================================
// SIMPAN MAPPING COA MUTASI PERSEDIAAN
// =====================================================

async function simpanMappingMutasi() {

    const jurnalId = document.getElementById(
        "mappingMutasiJurnalId"
    ).value;

    const jurnalJenisId = document.getElementById(
        "mappingMutasiJenisJurnal"
    ).value;

    const coaDebitId = document.getElementById(
        "mappingMutasiCoaDebit"
    ).value;

    const coaKreditId = document.getElementById(
        "mappingMutasiCoaKredit"
    ).value;

    // =================================
    // STATUS LOCK MAPPING
    // =================================

    const debitLocked = mappingMutasiDebitLocked === true;
    const kreditLocked = mappingMutasiKreditLocked === true;

    // Arah yang boleh disimpan hanya yang belum terkunci
    const simpanDebit = !debitLocked && Boolean(coaDebitId);
    const simpanKredit = !kreditLocked && Boolean(coaKreditId);

    // =================================
    // VALIDASI
    // =================================

    if (!jurnalId) {
        Swal.fire(
            "Peringatan",
            "ID jurnal tidak ditemukan.",
            "warning"
        );
        return;
    }

    if (!jurnalJenisId) {
        Swal.fire(
            "Peringatan",
            "Pilih jenis jurnal terlebih dahulu.",
            "warning"
        );
        return;
    }

    if (!mappingMutasiDaftarObat.length) {
        Swal.fire(
            "Peringatan",
            "Daftar obat mutasi tidak ditemukan.",
            "warning"
        );
        return;
    }

    if (!simpanDebit && !simpanKredit) {

        let pesan = "Tidak ada mapping baru yang perlu disimpan.";

        if (debitLocked && kreditLocked) {
            pesan = "COA MASUK dan KELUAR sudah memiliki mapping.";
        } else if (debitLocked) {
            pesan = "COA MASUK sudah tersimpan. Pilih COA KELUAR terlebih dahulu.";
        } else if (kreditLocked) {
            pesan = "COA KELUAR sudah tersimpan. Pilih COA MASUK terlebih dahulu.";
        }

        Swal.fire(
            "Informasi",
            pesan,
            "info"
        );

        return;
    }

    // =================================
    // AMBIL KATEGORI UNIK
    // =================================

    const kategoriObat = [
        ...new Set(
            mappingMutasiDaftarObat
                .filter(obat => obat.obat_kategori_id)
                .map(obat => Number(obat.obat_kategori_id))
        )
    ];

    if (!kategoriObat.length) {
        Swal.fire(
            "Peringatan",
            "obat_kategori_id tidak ditemukan pada daftar obat.",
            "warning"
        );
        return;
    }

    // =================================
    // VALIDASI INPUT GLOBAL
    // =================================

    if (kategoriObat.length > 1) {
        Swal.fire({
            icon: "warning",
            title: "Kategori Obat Berbeda",
            html: `
                Jurnal ini memiliki
                <b>${kategoriObat.length}</b> kategori obat.

                <br><br>

                Input COA saat ini masih berlaku
                untuk satu kategori saja.

                <br><br>

                Mapping tidak disimpan agar COA
                tidak salah diterapkan ke kategori lain.
            `
        });

        return;
    }

    // =================================
    // KONFIRMASI
    // =================================

    const arahMapping = [];

    if (simpanDebit) {
        arahMapping.push("MASUK (Debit)");
    }

    if (simpanKredit) {
        arahMapping.push("KELUAR (Kredit)");
    }

    const konfirmasi = await Swal.fire({
        icon: "question",
        title: "Simpan Mapping Mutasi?",
        html: `
            Mapping yang akan disimpan:

            <br><br>

            <b>${arahMapping.join("<br>")}</b>

            <br><br>

            Mapping yang sudah tersimpan
            tidak akan diubah.
        `,
        showCancelButton: true,
        confirmButtonText: "Ya, Simpan",
        cancelButtonText: "Batal"
    });

    if (!konfirmasi.isConfirmed) return;

    // =================================
    // LOADING TOMBOL
    // =================================

    const tombolSimpan = document.querySelector(
        "#modalMappingMutasi .btn-simpan-mapping"
    );

    if (tombolSimpan) {
        tombolSimpan.disabled = true;
        tombolSimpan.textContent = "Menyimpan...";
    }

    let berhasil = 0;
    const gagal = [];

    try {

        const kategoriId = kategoriObat[0];

        // =================================
        // HELPER SIMPAN MAPPING
        // =================================

        async function kirimMapping(arah, coaId) {

            const response = await fetch(
                "/api/akuntansi/jurnal/mapping-mutasi/simpan",
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        jurnal_rekening_trx_id: Number(jurnalId),
                        jurnal_jenis_id: Number(jurnalJenisId),
                        obat_kategori_id: kategoriId,
                        arah: arah,
                        jurnal_coa_id: Number(coaId)
                    })
                }
            );

            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(
                    result.message || `Gagal mapping ${arah}`
                );
            }

            berhasil++;
        }

        // =================================
        // SIMPAN MASUK = DEBIT
        // HANYA JIKA BELUM TERKUNCI
        // =================================

        if (simpanDebit) {

            try {

                await kirimMapping(
                    "MASUK",
                    coaDebitId
                );

            } catch (error) {

                gagal.push(
                    `MASUK (Debit): ${error.message}`
                );
            }
        }

        // =================================
        // SIMPAN KELUAR = KREDIT
        // HANYA JIKA BELUM TERKUNCI
        // =================================

        if (simpanKredit) {

            try {

                await kirimMapping(
                    "KELUAR",
                    coaKreditId
                );

            } catch (error) {

                gagal.push(
                    `KELUAR (Kredit): ${error.message}`
                );
            }
        }

        // =================================
        // REFRESH INFORMASI JURNAL
        // =================================

        if (berhasil > 0) {
            await loadDataJurnal();
        }

        // =================================
        // HASIL SIMPAN
        // =================================

        if (gagal.length) {

            await Swal.fire({
                icon: berhasil > 0 ? "warning" : "error",
                title: berhasil > 0
                    ? "Mapping Sebagian Berhasil"
                    : "Mapping Gagal",
                html: `
                    <div>
                        Berhasil: <b>${berhasil}</b>
                    </div>

                    <div>
                        Gagal: <b>${gagal.length}</b>
                    </div>

                    <hr>

                    <div style="text-align:left;font-size:12px;">
                        ${gagal.map(item => escapeHTML(item)).join("<br>")}
                    </div>
                `
            });

        } else {

            await Swal.fire({
                icon: "success",
                title: "Berhasil",
                text: `${berhasil} mapping COA berhasil disimpan.`,
                timer: 1800,
                showConfirmButton: false
            });

            tutupMappingMutasi();
        }

    } catch (error) {

        console.error(
            "Simpan Mapping Mutasi:",
            error
        );

        Swal.fire({
            icon: "error",
            title: "Gagal",
            text: error.message
        });

    } finally {

        if (tombolSimpan) {
            tombolSimpan.disabled = false;
            tombolSimpan.textContent = "Simpan Mapping";
        }
    }
}


// =====================================================
// MAPPING COA PEMAKAIAN OBAT RUANGAN
// =====================================================

let mappingPemakaianCoaData = [];
let mappingPemakaianDaftarObat = [];

let mappingPemakaianDebitLocked = false;
let mappingPemakaianKreditLocked = false;


// =====================================================
// HELPER LOCK AUTOCOMPLETE
// =====================================================

function setLockAutocompletePemakaian(tipe, locked) {

    const search = document.getElementById(
        `mappingPemakaianCoa${tipe}Search`
    );

    const hidden = document.getElementById(
        `mappingPemakaianCoa${tipe}`
    );

    const list = document.getElementById(
        `mappingPemakaianCoa${tipe}List`
    );

    if (search) {
        search.disabled = locked;
        search.dataset.mappingLocked = locked ? "true" : "false";
        search.style.background = locked ? "#e9ecef" : "";
        search.style.cursor = locked ? "not-allowed" : "";
    }

    if (hidden) {
        hidden.dataset.mappingLocked = locked ? "true" : "false";
    }

    if (list) {
        list.style.display = "none";
    }

    if (tipe === "Debit") {
        mappingPemakaianDebitLocked = locked;
    } else {
        mappingPemakaianKreditLocked = locked;
    }
}


// =====================================================
// RESET AUTOCOMPLETE
// =====================================================

function resetAutocompleteCOAPemakaian(tipe) {

    const input = document.getElementById(
        `mappingPemakaianCoa${tipe}Search`
    );

    const hidden = document.getElementById(
        `mappingPemakaianCoa${tipe}`
    );

    const list = document.getElementById(
        `mappingPemakaianCoa${tipe}List`
    );

    if (!input || !hidden || !list) {
        console.error(
            `Elemen autocomplete COA Pemakaian ${tipe} tidak ditemukan`
        );
        return;
    }

    input.value = "";
    hidden.value = "";

    list.innerHTML = "";
    list.style.display = "none";
}


// =====================================================
// SETUP AUTOCOMPLETE COA PEMAKAIAN
// =====================================================

function setupAutocompleteCOAPemakaian(tipe) {

    const input = document.getElementById(
        `mappingPemakaianCoa${tipe}Search`
    );

    const hidden = document.getElementById(
        `mappingPemakaianCoa${tipe}`
    );

    const list = document.getElementById(
        `mappingPemakaianCoa${tipe}List`
    );

    if (!input || !hidden || !list) {
        console.error(
            `Elemen autocomplete COA Pemakaian ${tipe} tidak ditemukan`
        );
        return;
    }

    let activeIndex = -1;
    let hasilPencarian = [];

    input.value = "";
    hidden.value = "";
    list.innerHTML = "";
    list.style.display = "none";

    // =============================================
    // TAMPILKAN HASIL
    // =============================================

    function tampilkanHasil(keyword = "") {

        const cari = keyword.trim().toLowerCase();

        hasilPencarian = mappingPemakaianCoaData.filter(coa => {

            const kode = String(
                coa.jurnal_coa_code || ""
            ).toLowerCase();

            const nama = String(
                coa.jurnal_coa_nama || ""
            ).toLowerCase();

            return kode.includes(cari) || nama.includes(cari);
        });

        activeIndex = -1;
        list.innerHTML = "";

        if (!hasilPencarian.length) {

            list.innerHTML = `
                <div class="mapping-autocomplete-empty">
                    COA tidak ditemukan
                </div>
            `;

            list.style.display = "block";
            return;
        }

        hasilPencarian.forEach((coa, index) => {

            const item = document.createElement("div");

            item.className = "mapping-autocomplete-item";

            item.innerHTML = `
                <strong>
                    ${escapeHTML(coa.jurnal_coa_code || "")}
                </strong>
                <span>
                    ${escapeHTML(coa.jurnal_coa_nama || "")}
                </span>
            `;

            item.addEventListener("mousedown", function(e) {
                e.preventDefault();
                pilihHasil(index);
            });

            list.appendChild(item);
        });

        list.style.display = "block";
    }

    // =============================================
    // PILIH COA
    // =============================================

    function pilihHasil(index) {

        const coa = hasilPencarian[index];

        if (!coa) return;

        input.value =
            `${coa.jurnal_coa_code} - ${coa.jurnal_coa_nama}`;

        hidden.value = coa.jurnal_coa_id;

        list.style.display = "none";
        activeIndex = -1;
    }

    // =============================================
    // KEYBOARD NAVIGATION
    // =============================================

    function updateActiveItem() {

        const items = list.querySelectorAll(
            ".mapping-autocomplete-item"
        );

        items.forEach((item, index) => {

            item.classList.toggle(
                "active",
                index === activeIndex
            );

            if (index === activeIndex) {
                item.scrollIntoView({
                    block: "nearest"
                });
            }
        });
    }

    // =============================================
    // INPUT
    // =============================================

    input.oninput = function() {

        hidden.value = "";

        tampilkanHasil(this.value);
    };

    input.onfocus = function() {
        tampilkanHasil(this.value);
    };

    input.onblur = function() {

        setTimeout(() => {
            list.style.display = "none";
        }, 150);
    };

    // =============================================
    // KEYBOARD
    // =============================================

    input.onkeydown = function(e) {

        if (e.key === "ArrowDown") {

            e.preventDefault();

            if (!hasilPencarian.length) return;

            activeIndex++;

            if (activeIndex >= hasilPencarian.length) {
                activeIndex = 0;
            }

            updateActiveItem();
        }

        else if (e.key === "ArrowUp") {

            e.preventDefault();

            if (!hasilPencarian.length) return;

            activeIndex--;

            if (activeIndex < 0) {
                activeIndex = hasilPencarian.length - 1;
            }

            updateActiveItem();
        }

        else if (e.key === "Enter") {

            if (activeIndex >= 0) {

                e.preventDefault();

                pilihHasil(activeIndex);
            }
        }

        else if (e.key === "Escape") {

            list.style.display = "none";
            activeIndex = -1;
        }
    };
}


// =====================================================
// PILIH COA BERDASARKAN ID
// =====================================================

function pilihCOAPemakaian(tipe, coaId) {

    const coa = mappingPemakaianCoaData.find(
        item => Number(item.jurnal_coa_id) === Number(coaId)
    );

    if (!coa) return;

    document.getElementById(
        `mappingPemakaianCoa${tipe}`
    ).value = coa.jurnal_coa_id;

    document.getElementById(
        `mappingPemakaianCoa${tipe}Search`
    ).value =
        `${coa.jurnal_coa_code} - ${coa.jurnal_coa_nama}`;
}


// =====================================================
// RESTORE DAN LOCK COA
// =====================================================

function restoreLockCOAPemakaian(tipe, coaId) {

    if (!coaId) {

        resetAutocompleteCOAPemakaian(tipe);

        setLockAutocompletePemakaian(
            tipe,
            false
        );

        return;
    }

    pilihCOAPemakaian(tipe, coaId);

    setLockAutocompletePemakaian(
        tipe,
        true
    );
}


// =====================================================
// BUKA MODAL MAPPING PEMAKAIAN
// =====================================================

async function bukaMappingPemakaian(jurnalId) {

    const modal = document.getElementById(
        "modalMappingPemakaian"
    );

    if (!modal) {
        console.error(
            "Modal Mapping Pemakaian tidak ditemukan"
        );
        return;
    }

    document.getElementById(
        "mappingPemakaianJurnalId"
    ).value = jurnalId;

    // =============================================
    // RESET INFORMASI
    // =============================================

    document.getElementById(
        "mappingPemakaianJenisTransaksi"
    ).textContent = "Memuat...";

    document.getElementById(
        "mappingPemakaianNomor"
    ).textContent = "Memuat...";

    document.getElementById(
        "mappingPemakaianRuangan"
    ).textContent = "Memuat...";

    document.getElementById(
        "mappingPemakaianDaftarObat"
    ).innerHTML = `
        <div class="text-muted">
            Memuat daftar obat...
        </div>
    `;

    // =============================================
    // RESET JENIS JURNAL
    // =============================================

    const selectJenisJurnal = document.getElementById(
        "mappingPemakaianJenisJurnal"
    );

    selectJenisJurnal.innerHTML =
        '<option value="">Memuat Jenis Jurnal...</option>';

    // =============================================
    // RESET AUTOCOMPLETE
    // =============================================

    resetAutocompleteCOAPemakaian("Debit");
    resetAutocompleteCOAPemakaian("Kredit");

    setLockAutocompletePemakaian("Debit", false);
    setLockAutocompletePemakaian("Kredit", false);

    mappingPemakaianCoaData = [];
    mappingPemakaianDaftarObat = [];

    // Tampilkan modal
    modal.style.display = "flex";

    try {

        // =============================================
        // AMBIL DATA DARI API
        // =============================================

        const url =
            `/api/akuntansi/jurnal/mapping-pemakaian-ruangan/detail/${jurnalId}`;

        const response = await fetch(url);

        const responseText = await response.text();

        console.log("URL:", url);
        console.log("HTTP STATUS:", response.status);
        console.log("RESPONSE SERVER:", responseText);

        let result;

        try {
            result = JSON.parse(responseText);
        } catch (error) {
            throw new Error(
                `Server tidak mengembalikan JSON. HTTP ${response.status}. ` +
                responseText.substring(0, 300)
            );
        }

        if (!response.ok || !result.success) {
            throw new Error(
                result.message ||
                "Gagal mengambil data mapping pemakaian."
            );
        }

        const data = result.data || {};

        mappingPemakaianDaftarObat =
            data.mapping_list || [];

        // =============================================
        // INFORMASI TRANSAKSI
        // =============================================

        document.getElementById(
            "mappingPemakaianJenisTransaksi"
        ).textContent =
            data.jenis_transaksi || "PEMAKAIAN OBAT RUANGAN";

        document.getElementById(
            "mappingPemakaianNomor"
        ).textContent =
            data.pemakaian_id || "-";

        document.getElementById(
            "mappingPemakaianRuangan"
        ).textContent =
            data.ruangan_nama || "-";

        // =============================================
        // DAFTAR OBAT
        // =============================================

        const containerObat = document.getElementById(
            "mappingPemakaianDaftarObat"
        );

        containerObat.innerHTML = "";

        if (mappingPemakaianDaftarObat.length > 0) {

            mappingPemakaianDaftarObat.forEach(
                (kategori, index) => {

                    const item = document.createElement("div");

                    item.className = "mapping-mutasi-obat-item";

                    item.innerHTML = `
                        <div>
                            <strong>
                                ${index + 1}. Kategori ID:
                                ${kategori.obat_kategori_id}
                            </strong>
                        </div>

                        <div>
                            Jumlah Item:
                            ${kategori.jumlah_item || 0}
                        </div>

                        <div>
                            ${escapeHTML(kategori.daftar_obat || "-")}
                        </div>
                    `;

                    containerObat.appendChild(item);
                }
            );

        } else {

            containerObat.innerHTML = `
                <div class="text-muted">
                    Tidak ada detail obat.
                </div>
            `;
        }

        // =============================================
        // JENIS JURNAL
        // =============================================

        selectJenisJurnal.innerHTML =
            '<option value="">Pilih Jenis Jurnal</option>';

        (data.jenis_jurnal_list || []).forEach(jenis => {

            const option = document.createElement("option");

            option.value = jenis.jurnal_jenis_id;

            option.textContent =
                `${jenis.jurnal_jenis_kode} - ${jenis.jurnal_jenis_nama}`;

            selectJenisJurnal.appendChild(option);
        });

        if (data.jurnal_jenis_id) {
            selectJenisJurnal.value =
                String(data.jurnal_jenis_id);
        }

        // =============================================
        // DAFTAR COA LEVEL 5
        // =============================================

        mappingPemakaianCoaData =
            data.coa_list || [];

        setupAutocompleteCOAPemakaian("Debit");
        setupAutocompleteCOAPemakaian("Kredit");

        // =============================================
        // AMBIL COA UNIK PER ARAH
        // =============================================

        const daftarCoaDebit = [
            ...new Set(
                mappingPemakaianDaftarObat
                    .map(item => item.jurnal_coa_debit_id)
                    .filter(id =>
                        id !== null &&
                        id !== undefined &&
                        id !== ""
                    )
                    .map(Number)
            )
        ];

        const daftarCoaKredit = [
            ...new Set(
                mappingPemakaianDaftarObat
                    .map(item => item.jurnal_coa_kredit_id)
                    .filter(id =>
                        id !== null &&
                        id !== undefined &&
                        id !== ""
                    )
                    .map(Number)
            )
        ];

        // =============================================
        // RESTORE COA DEBIT
        // =============================================

        if (daftarCoaDebit.length === 1) {

            restoreLockCOAPemakaian(
                "Debit",
                daftarCoaDebit[0]
            );

        } else if (daftarCoaDebit.length === 0) {

            resetAutocompleteCOAPemakaian("Debit");

            setLockAutocompletePemakaian(
                "Debit",
                false
            );

        } else {

            resetAutocompleteCOAPemakaian("Debit");

            setLockAutocompletePemakaian(
                "Debit",
                true
            );

            console.warn(
                "COA Debit berbeda antar kategori:",
                daftarCoaDebit
            );
        }

        // =============================================
        // RESTORE COA KREDIT
        // =============================================

        if (daftarCoaKredit.length === 1) {

            restoreLockCOAPemakaian(
                "Kredit",
                daftarCoaKredit[0]
            );

        } else if (daftarCoaKredit.length === 0) {

            resetAutocompleteCOAPemakaian("Kredit");

            setLockAutocompletePemakaian(
                "Kredit",
                false
            );

        } else {

            resetAutocompleteCOAPemakaian("Kredit");

            setLockAutocompletePemakaian(
                "Kredit",
                true
            );

            console.warn(
                "COA Kredit berbeda antar kategori:",
                daftarCoaKredit
            );
        }

        // =============================================
        // PERINGATAN COA BERBEDA
        // =============================================

        if (
            daftarCoaDebit.length > 1 ||
            daftarCoaKredit.length > 1
        ) {

            Swal.fire({
                icon: "warning",
                title: "Mapping COA Berbeda",
                text:
                    "Ditemukan COA berbeda antar kategori obat. " +
                    "Input terkait dikunci untuk mencegah mapping " +
                    "kategori tertukar."
            });
        }

    } catch (error) {

        console.error(
            "Mapping Pemakaian:",
            error
        );

        Swal.fire({
            icon: "error",
            title: "Gagal",
            text: error.message
        });

        tutupMappingPemakaian();
    }
}



// =====================================================
// TUTUP MODAL MAPPING PEMAKAIAN
// =====================================================

function tutupMappingPemakaian() {

    const modal = document.getElementById(
        "modalMappingPemakaian"
    );

    if (modal) {
        modal.classList.remove("show");
        modal.style.display = "none";
    }

    const jurnalId = document.getElementById(
        "mappingPemakaianJurnalId"
    );

    if (jurnalId) jurnalId.value = "";

    const jenisTransaksi = document.getElementById(
        "mappingPemakaianJenisTransaksi"
    );

    if (jenisTransaksi) jenisTransaksi.textContent = "";

    const nomor = document.getElementById(
        "mappingPemakaianNomor"
    );

    if (nomor) nomor.textContent = "";

    const ruangan = document.getElementById(
        "mappingPemakaianRuangan"
    );

    if (ruangan) ruangan.textContent = "";

    const daftarObat = document.getElementById(
        "mappingPemakaianDaftarObat"
    );

    if (daftarObat) daftarObat.innerHTML = "";

    const jenisJurnal = document.getElementById(
        "mappingPemakaianJenisJurnal"
    );

    if (jenisJurnal) jenisJurnal.innerHTML = "";

    resetAutocompleteCOAPemakaian("Debit");
    resetAutocompleteCOAPemakaian("Kredit");

    setLockAutocompletePemakaian("Debit", false);
    setLockAutocompletePemakaian("Kredit", false);

    mappingPemakaianCoaData = [];
    mappingPemakaianDaftarObat = [];
}


// =====================================================
// SIMPAN MAPPING COA PEMAKAIAN
// =====================================================

async function simpanMappingPemakaian() {

    const jurnalId = document.getElementById(
        "mappingPemakaianJurnalId"
    ).value;

    const jurnalJenisId = document.getElementById(
        "mappingPemakaianJenisJurnal"
    ).value;

    const coaDebitId = document.getElementById(
        "mappingPemakaianCoaDebit"
    ).value;

    const coaKreditId = document.getElementById(
        "mappingPemakaianCoaKredit"
    ).value;

    // =============================================
    // STATUS LOCK MAPPING
    // =============================================

    const debitLocked =
        mappingPemakaianDebitLocked === true;

    const kreditLocked =
        mappingPemakaianKreditLocked === true;

    const simpanDebit =
        !debitLocked && Boolean(coaDebitId);

    const simpanKredit =
        !kreditLocked && Boolean(coaKreditId);

    // =============================================
    // VALIDASI
    // =============================================

    if (!jurnalId) {
        Swal.fire(
            "Peringatan",
            "ID jurnal tidak ditemukan.",
            "warning"
        );
        return;
    }

    if (!jurnalJenisId) {
        Swal.fire(
            "Peringatan",
            "Pilih jenis jurnal terlebih dahulu.",
            "warning"
        );
        return;
    }

    if (!mappingPemakaianDaftarObat.length) {
        Swal.fire(
            "Peringatan",
            "Daftar obat pemakaian tidak ditemukan.",
            "warning"
        );
        return;
    }

    if (!simpanDebit && !simpanKredit) {

        let pesan =
            "Tidak ada mapping baru yang perlu disimpan.";

        if (debitLocked && kreditLocked) {
            pesan = "COA Debit dan Kredit sudah memiliki mapping.";
        } else if (debitLocked) {
            pesan =
                "COA Debit sudah tersimpan. Pilih COA Kredit.";
        } else if (kreditLocked) {
            pesan =
                "COA Kredit sudah tersimpan. Pilih COA Debit.";
        }

        Swal.fire(
            "Informasi",
            pesan,
            "info"
        );

        return;
    }

    // =============================================
    // AMBIL KATEGORI UNIK
    // =============================================

    const kategoriObat = [
        ...new Set(
            mappingPemakaianDaftarObat
                .filter(item => item.obat_kategori_id)
                .map(item => Number(item.obat_kategori_id))
        )
    ];

    if (!kategoriObat.length) {
        Swal.fire(
            "Peringatan",
            "obat_kategori_id tidak ditemukan.",
            "warning"
        );
        return;
    }

    // =============================================
    // VALIDASI KATEGORI
    // =============================================

    if (kategoriObat.length > 1) {

        Swal.fire({
            icon: "warning",
            title: "Kategori Obat Berbeda",
            html: `
                Jurnal ini memiliki
                <b>${kategoriObat.length}</b> kategori obat.

                <br><br>

                Input COA saat ini masih berlaku
                untuk satu kategori saja.

                <br><br>

                Mapping tidak disimpan agar COA
                tidak salah diterapkan ke kategori lain.
            `
        });

        return;
    }

    // =============================================
    // KONFIRMASI
    // =============================================

    const arahMapping = [];

    if (simpanDebit) {
        arahMapping.push("DEBIT (Beban Pemakaian Obat)");
    }

    if (simpanKredit) {
        arahMapping.push("KREDIT (Persediaan Obat Ruangan)");
    }

    const konfirmasi = await Swal.fire({
        icon: "question",
        title: "Simpan Mapping Pemakaian?",
        html: `
            Mapping yang akan disimpan:

            <br><br>

            <b>${arahMapping.join("<br>")}</b>

            <br><br>

            Mapping yang sudah tersimpan
            tidak akan diubah.
        `,
        showCancelButton: true,
        confirmButtonText: "Ya, Simpan",
        cancelButtonText: "Batal"
    });

    if (!konfirmasi.isConfirmed) return;

    // =============================================
    // LOADING TOMBOL
    // =============================================

    const tombolSimpan = document.querySelector(
        "#modalMappingPemakaian .btn-simpan-mapping"
    );

    if (tombolSimpan) {
        tombolSimpan.disabled = true;
        tombolSimpan.textContent = "Menyimpan...";
    }

    try {

        // =============================================
        // KIRIM MAPPING
        // =============================================

        const response = await fetch(
            "/api/akuntansi/jurnal/mapping-pemakaian-ruangan/simpan",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({

                    jurnal_rekening_trx_id:
                        Number(jurnalId),

                    jurnal_jenis_id:
                        Number(jurnalJenisId),

                    obat_kategori_id:
                        kategoriObat[0],

                    arah_debit:
                        simpanDebit,

                    jurnal_coa_debit_id:
                        simpanDebit ? Number(coaDebitId) : null,

                    arah_kredit:
                        simpanKredit,

                    jurnal_coa_kredit_id:
                        simpanKredit ? Number(coaKreditId) : null

                })
            }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message ||
                "Gagal menyimpan mapping pemakaian."
            );
        }

        // =============================================
        // REFRESH INFORMASI JURNAL
        // =============================================

        await loadDataJurnal();

        await Swal.fire({
            icon: "success",
            title: "Mapping Berhasil",
            text:
                result.message ||
                "Mapping COA pemakaian berhasil disimpan.",
            confirmButtonColor: "#087b45"
        });

        tutupMappingPemakaian();

    } catch (error) {

        console.error(
            "Simpan Mapping Pemakaian:",
            error
        );

        Swal.fire({
            icon: "error",
            title: "Mapping Gagal",
            text: error.message
        });

    } finally {

        if (tombolSimpan) {
            tombolSimpan.disabled = false;
            tombolSimpan.textContent = "Simpan Mapping";
        }
    }
}
