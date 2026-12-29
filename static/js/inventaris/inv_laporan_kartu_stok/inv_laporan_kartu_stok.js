
/* =========================================================
   LAPORAN KARTU STOK - DSMartHealth
   Endpoint:
   /api/inventaris/laporan_kartu_stok
========================================================= */

const API_KARTU_STOK =
    "/api/inventaris/laporan_kartu_stok";

let kartuStokData = [];
let kartuStokSaldoAwal = [];
let kartuStokRuangan = [];
let kartuStokBarang = [];

let kartuStokDataTampil = [];


/* =========================================================
   HELPER
========================================================= */

function kartuStokEl(id) {
    return document.getElementById(id);
}


function kartuStokEscape(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}


function kartuStokNumber(value) {
    const number = Number(value ?? 0);
    return Number.isFinite(number) ? number : 0;
}


function kartuStokFormatAngka(value) {
    return kartuStokNumber(value).toLocaleString("id-ID", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 4
    });
}


function kartuStokFormatTanggal(value) {
    if (!value) return "-";

    const tanggal = String(value).substring(0, 10);
    const parts = tanggal.split("-");

    if (parts.length !== 3) return tanggal;

    return `${parts[2]}/${parts[1]}/${parts[0]}`;
}


function kartuStokTanggalHariIni() {
    const now = new Date();
    const tahun = now.getFullYear();
    const bulan = String(now.getMonth() + 1).padStart(2, "0");
    const hari = String(now.getDate()).padStart(2, "0");

    return `${tahun}-${bulan}-${hari}`;
}


function kartuStokTanggalAwalBulan() {
    const now = new Date();
    const tahun = now.getFullYear();
    const bulan = String(now.getMonth() + 1).padStart(2, "0");

    return `${tahun}-${bulan}-01`;
}


async function kartuStokRequest(url, options = {}) {
    const response = await fetch(url, {
        credentials: "same-origin",
        ...options,
        headers: {
            "Content-Type": "application/json",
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


/* =========================================================
   NOTIFIKASI
========================================================= */

function kartuStokNotifikasi(message, type = "error") {
    if (typeof Swal !== "undefined") {
        Swal.fire({
            icon: type,
            title: type === "success" ? "Berhasil" : "Informasi",
            text: message,
            confirmButtonText: "OK"
        });
        return;
    }

    alert(message);
}


/* =========================================================
   LOADING
========================================================= */

function kartuStokLoading(status) {
    const tombolCari = kartuStokEl("invKartuStok_btnCari");

    if (!tombolCari) return;

    if (status) {
        tombolCari.disabled = true;
        tombolCari.innerHTML =
            '<i class="fas fa-spinner fa-spin"></i> Memuat...';
    } else {
        tombolCari.disabled = false;
        tombolCari.innerHTML =
            '<i class="fas fa-search"></i> Tampilkan';
    }
}


/* =========================================================
   INISIALISASI TANGGAL
========================================================= */

function initTanggalKartuStok() {
    const tanggalMulai =
        kartuStokEl("invKartuStok_filterTanggalMulai");

    const tanggalAkhir =
        kartuStokEl("invKartuStok_filterTanggalAkhir");

    if (!tanggalMulai.value) {
        tanggalMulai.value = kartuStokTanggalAwalBulan();
    }

    if (!tanggalAkhir.value) {
        tanggalAkhir.value = kartuStokTanggalHariIni();
    }
}


/* =========================================================
   LOAD RUANGAN BERDASARKAN ROLE
========================================================= */

async function loadRuanganKartuStok() {
    const select = kartuStokEl("invKartuStok_filterRuangan");

    select.innerHTML =
        '<option value="">Memuat ruangan...</option>';

    try {
        const result = await kartuStokRequest(
            `${API_KARTU_STOK}/ruangan/list`
        );

        kartuStokRuangan = result.data || [];

        select.innerHTML =
            '<option value="">Pilih Ruangan</option>';

        kartuStokRuangan.forEach(item => {
            const option = document.createElement("option");

            option.value = item.ruangan_id;
            option.textContent = item.ruangan_nama;

            select.appendChild(option);
        });

        if (kartuStokRuangan.length === 1) {
            select.value = kartuStokRuangan[0].ruangan_id;
        }

    } catch (error) {
        select.innerHTML =
            '<option value="">Gagal memuat ruangan</option>';

        kartuStokNotifikasi(error.message);
    }
}


/* =========================================================
   LOAD MASTER BARANG
   Digunakan untuk mendapatkan satuan dan konversi.
========================================================= */

async function loadMasterBarangKartuStok() {
    try {
        const result = await kartuStokRequest(
            `${API_KARTU_STOK}/barang/list`
        );

        kartuStokBarang = result.data || [];

    } catch (error) {
        console.error("Gagal memuat master barang:", error);
        kartuStokBarang = [];
    }
}


function kartuStokCariMasterBarang(invBarangId) {
    return kartuStokBarang.find(item =>
        Number(item.inv_barang_id) === Number(invBarangId)
    );
}


function kartuStokKonversi(invBarangId) {
    const barang = kartuStokCariMasterBarang(invBarangId);

    const konversi = kartuStokNumber(
        barang?.konversi_satuan
    );

    return konversi > 0 ? konversi : 1;
}


function kartuStokNamaSatuanBesar(invBarangId) {
    const barang = kartuStokCariMasterBarang(invBarangId);

    return barang?.satuan_besar || "Satuan Besar";
}


function kartuStokNamaSatuanKecil(invBarangId) {
    const barang = kartuStokCariMasterBarang(invBarangId);

    return barang?.satuan_kecil || "Satuan Kecil";
}


/* =========================================================
   LOAD DATA KARTU STOK
========================================================= */

async function loadKartuStok() {
    const ruanganId =
        kartuStokEl("invKartuStok_filterRuangan").value;

    const tanggalAwal =
        kartuStokEl("invKartuStok_filterTanggalMulai").value;

    const tanggalAkhir =
        kartuStokEl("invKartuStok_filterTanggalAkhir").value;

    if (!ruanganId) {
        kartuStokNotifikasi("Silakan pilih ruangan terlebih dahulu.");
        return;
    }

    if (!tanggalAwal || !tanggalAkhir) {
        kartuStokNotifikasi("Tanggal awal dan tanggal akhir wajib diisi.");
        return;
    }

    if (tanggalAwal > tanggalAkhir) {
        kartuStokNotifikasi(
            "Tanggal mulai tidak boleh melebihi tanggal akhir."
        );
        return;
    }

    const params = new URLSearchParams({
        ruangan_id: ruanganId,
        tanggal_awal: tanggalAwal,
        tanggal_akhir: tanggalAkhir
    });

    kartuStokLoading(true);

    try {
        const result = await kartuStokRequest(
            `${API_KARTU_STOK}/list?${params.toString()}`
        );

        kartuStokData = result.data || [];
        kartuStokSaldoAwal = result.saldo_awal || [];

        renderKartuStok();

    } catch (error) {
        kartuStokData = [];
        kartuStokSaldoAwal = [];

        renderKartuStok();

        kartuStokNotifikasi(error.message);

    } finally {
        kartuStokLoading(false);
    }
}


/* =========================================================
   FILTER DATA DI FRONTEND
========================================================= */

function filterKartuStok() {
    const jenis =
        kartuStokEl("invKartuStok_filterJenisTransaksi").value;

    const keyword =
        kartuStokEl("invKartuStok_filterPencarian")
            .value.trim().toLowerCase();

    kartuStokDataTampil = kartuStokData.filter(item => {

        let cocokJenis = true;

        if (jenis === "PENERIMAAN") {
            cocokJenis = item.jenis_transaksi === "PENERIMAAN";
        }

        if (jenis === "PEMAKAIAN") {
            cocokJenis = item.jenis_transaksi === "PEMAKAIAN";
        }

        if (jenis === "MUTASI") {
            cocokJenis =
                item.jenis_transaksi === "MUTASI MASUK" ||
                item.jenis_transaksi === "MUTASI KELUAR";
        }

        const teksBarang = [
            item.kode_barang,
            item.nama_barang
        ].join(" ").toLowerCase();

        const cocokKeyword =
            !keyword || teksBarang.includes(keyword);

        return cocokJenis && cocokKeyword;
    });

    return kartuStokDataTampil;
}


/* =========================================================
   SALDO AWAL
========================================================= */

function kartuStokAmbilSaldoAwal(invBarangId) {
    return kartuStokSaldoAwal.find(item =>
        Number(item.inv_barang_id) === Number(invBarangId)
    ) || {
        saldo_awal: 0,
        nilai_saldo_awal: 0
    };
}


/* =========================================================
   MEMBUAT DAFTAR BARANG
========================================================= */

function kartuStokDaftarBarang(data) {
    const daftar = new Map();

    data.forEach(item => {
        const id = Number(item.inv_barang_id);

        if (!daftar.has(id)) {
            daftar.set(id, {
                inv_barang_id: id,
                kode_barang: item.kode_barang,
                nama_barang: item.nama_barang
            });
        }
    });

    kartuStokSaldoAwal.forEach(item => {
        const id = Number(item.inv_barang_id);

        if (!daftar.has(id)) {
            daftar.set(id, {
                inv_barang_id: id,
                kode_barang: item.kode_barang,
                nama_barang: item.nama_barang
            });
        }
    });

    return Array.from(daftar.values()).sort((a, b) =>
        String(a.nama_barang || "").localeCompare(
            String(b.nama_barang || ""),
            "id"
        )
    );
}


/* =========================================================
   RENDER BARIS SALDO AWAL
========================================================= */

function kartuStokRenderBarisSaldoAwal(barang) {
    const saldo = kartuStokAmbilSaldoAwal(
        barang.inv_barang_id
    );

    const konversi = kartuStokKonversi(
        barang.inv_barang_id
    );

    const saldoKecil = kartuStokNumber(saldo.saldo_awal);
    const saldoBesar = saldoKecil / konversi;

    return `
        <tr class="baris-saldo-awal">
            <td class="text-center">-</td>

            <td>
                <span class="badge badge-secondary">
                    SALDO AWAL
                </span>
            </td>

            <td>-</td>

            <td>
                <strong>${kartuStokEscape(barang.nama_barang)}</strong>
                <small class="d-block text-muted">
                    ${kartuStokEscape(barang.kode_barang || "")}
                </small>
            </td>

            <td>Saldo sebelum periode laporan</td>

            <td class="text-right">-</td>
            <td class="text-right">-</td>

            <td class="text-right">
                ${kartuStokFormatAngka(saldoBesar)}
            </td>

            <td class="text-right">-</td>
            <td class="text-right">-</td>

            <td class="text-right">
                ${kartuStokFormatAngka(saldoKecil)}
            </td>
        </tr>
    `;
}


/* =========================================================
   RENDER BARIS TRANSAKSI
========================================================= */

function kartuStokRenderBarisTransaksi(item) {
    const konversi = kartuStokKonversi(item.inv_barang_id);

    const masukKecil = kartuStokNumber(item.qty_masuk);
    const keluarKecil = kartuStokNumber(item.qty_keluar);
    const saldoKecil = kartuStokNumber(item.saldo_qty);

    const masukBesar = masukKecil / konversi;
    const keluarBesar = keluarKecil / konversi;
    const saldoBesar = saldoKecil / konversi;

    let badgeClass = "badge-secondary";

    if (item.jenis_transaksi === "PENERIMAAN") {
        badgeClass = "badge-success";
    } else if (item.jenis_transaksi === "PEMAKAIAN") {
        badgeClass = "badge-danger";
    } else if (item.jenis_transaksi === "MUTASI MASUK") {
        badgeClass = "badge-info";
    } else if (item.jenis_transaksi === "MUTASI KELUAR") {
        badgeClass = "badge-warning";
    }

    const tanggal = kartuStokFormatTanggal(item.tanggal);

    return `
        <tr>
            <td class="text-center">${tanggal}</td>

            <td>
                <span class="badge ${badgeClass}">
                    ${kartuStokEscape(item.jenis_transaksi)}
                </span>
            </td>

            <td>
                ${kartuStokEscape(item.nomor_transaksi || "-")}
            </td>

            <td>
                <strong>${kartuStokEscape(item.nama_barang)}</strong>
                <small class="d-block text-muted">
                    ${kartuStokEscape(item.kode_barang || "")}
                </small>
            </td>

            <td class="kolom-keterangan">
                ${kartuStokEscape(item.keterangan || "-")}
            </td>

            <td class="text-right">
                ${masukKecil > 0
                    ? kartuStokFormatAngka(masukBesar)
                    : "-"}
            </td>

            <td class="text-right">
                ${keluarKecil > 0
                    ? kartuStokFormatAngka(keluarBesar)
                    : "-"}
            </td>

            <td class="text-right font-weight-bold">
                ${kartuStokFormatAngka(saldoBesar)}
            </td>

            <td class="text-right">
                ${masukKecil > 0
                    ? kartuStokFormatAngka(masukKecil)
                    : "-"}
            </td>

            <td class="text-right">
                ${keluarKecil > 0
                    ? kartuStokFormatAngka(keluarKecil)
                    : "-"}
            </td>

            <td class="text-right font-weight-bold">
                ${kartuStokFormatAngka(saldoKecil)}
            </td>
        </tr>
    `;
}


/* =========================================================
   RENDER TABEL
========================================================= */

function renderKartuStok() {
    const tbody =
        kartuStokEl("invKartuStok_tabelBody");

    const empty =
        kartuStokEl("invKartuStok_kondisiKosong");

    const footer =
        kartuStokEl("invKartuStok_tabelFooter");

    const data = filterKartuStok();
    const daftarBarang = kartuStokDaftarBarang(data);

    let html = "";

    daftarBarang.forEach(barang => {
        html += kartuStokRenderBarisSaldoAwal(barang);

        const transaksiBarang = data.filter(item =>
            Number(item.inv_barang_id) ===
            Number(barang.inv_barang_id)
        );

        transaksiBarang.forEach(item => {
            html += kartuStokRenderBarisTransaksi(item);
        });
    });

    tbody.innerHTML = html;

    const adaData = daftarBarang.length > 0;

    empty.style.display = adaData ? "none" : "block";
    tbody.style.display = adaData ? "" : "none";
    footer.style.display = adaData ? "" : "none";

    updateRingkasanKartuStok(data, daftarBarang);
    updateTotalKartuStok(data);

    kartuStokEl("invKartuStok_labelJumlahData").textContent =
        `${data.length} data transaksi`;
}


/* =========================================================
   RINGKASAN
========================================================= */

function updateRingkasanKartuStok(data, daftarBarang) {
    kartuStokEl("invKartuStok_totalBarang").textContent =
        kartuStokFormatAngka(daftarBarang.length);

    kartuStokEl("invKartuStok_totalTransaksi").textContent =
        kartuStokFormatAngka(data.length);

    /*
       API saat ini tidak mengirim nomor_batch atau ID batch
       pada hasil kartu stok. Karena itu total batch tidak
       dihitung dengan angka perkiraan.
    */
    kartuStokEl("invKartuStok_totalBatch").textContent = "-";
}


/* =========================================================
   TOTAL MASUK DAN KELUAR
========================================================= */

function updateTotalKartuStok(data) {
    let totalMasukKecil = 0;
    let totalKeluarKecil = 0;

    let totalMasukBesar = 0;
    let totalKeluarBesar = 0;

    // Ambil total transaksi sesuai filter
    data.forEach(item => {
        const konversi = kartuStokKonversi(item.inv_barang_id);

        const masuk = kartuStokNumber(item.qty_masuk);
        const keluar = kartuStokNumber(item.qty_keluar);

        totalMasukKecil += masuk;
        totalKeluarKecil += keluar;

        totalMasukBesar += masuk / konversi;
        totalKeluarBesar += keluar / konversi;
    });

    // =========================================
    // HITUNG SALDO AKHIR SETIAP BARANG
    // Menggunakan seluruh transaksi, bukan
    // hanya transaksi yang sedang difilter.
    // =========================================

    const saldoTerakhir = new Map();

    kartuStokData.forEach(item => {
        const id = Number(item.inv_barang_id);

        saldoTerakhir.set(id, kartuStokNumber(item.saldo_qty));
    });

    let totalStokKecil = 0;
    let totalStokBesar = 0;

    // Hitung saldo hanya untuk barang yang tampil
    const daftarBarang = kartuStokDaftarBarang(data);

    daftarBarang.forEach(barang => {
        const id = Number(barang.inv_barang_id);

        let saldoKecil;

        if (saldoTerakhir.has(id)) {
            saldoKecil = saldoTerakhir.get(id);
        } else {
            const saldoAwal = kartuStokAmbilSaldoAwal(id);
            saldoKecil = kartuStokNumber(saldoAwal.saldo_awal);
        }

        const konversi = kartuStokKonversi(id);

        totalStokKecil += saldoKecil;
        totalStokBesar += saldoKecil / konversi;
    });

    // =========================================
    // TAMPILKAN TOTAL
    // =========================================

    kartuStokEl("invKartuStok_totalMasukBesar").textContent =
        kartuStokFormatAngka(totalMasukBesar);

    kartuStokEl("invKartuStok_totalKeluarBesar").textContent =
        kartuStokFormatAngka(totalKeluarBesar);

    kartuStokEl("invKartuStok_totalMasukKecil").textContent =
        kartuStokFormatAngka(totalMasukKecil);

    kartuStokEl("invKartuStok_totalKeluarKecil").textContent =
        kartuStokFormatAngka(totalKeluarKecil);

    kartuStokEl("invKartuStok_totalStokBesar").textContent =
        kartuStokFormatAngka(totalStokBesar);

    kartuStokEl("invKartuStok_totalStokKecil").textContent =
        kartuStokFormatAngka(totalStokKecil);
}


/* =========================================================
   RESET FILTER
========================================================= */

function resetFilterKartuStok() {
    kartuStokEl("invKartuStok_filterTanggalMulai").value =
        kartuStokTanggalAwalBulan();

    kartuStokEl("invKartuStok_filterTanggalAkhir").value =
        kartuStokTanggalHariIni();

    kartuStokEl("invKartuStok_filterJenisTransaksi").value = "";

    kartuStokEl("invKartuStok_filterPencarian").value = "";

    kartuStokData = [];
    kartuStokSaldoAwal = [];
    kartuStokDataTampil = [];

    renderKartuStok();
}


/* =========================================================
   CETAK LAPORAN
========================================================= */

function cetakKartuStok() {
    const container =
        kartuStokEl("invKartuStok_tabelBody");

    if (!container || !container.innerHTML.trim()) {
        kartuStokNotifikasi("Tidak ada data untuk dicetak.");
        return;
    }

    const ruanganSelect =
        kartuStokEl("invKartuStok_filterRuangan");

    const ruanganNama =
        ruanganSelect.options[ruanganSelect.selectedIndex]?.text || "-";

    const tanggalAwal =
        kartuStokEl("invKartuStok_filterTanggalMulai").value;

    const tanggalAkhir =
        kartuStokEl("invKartuStok_filterTanggalAkhir").value;

    const jenis =
        kartuStokEl("invKartuStok_filterJenisTransaksi");

    const jenisNama =
        jenis.options[jenis.selectedIndex]?.text || "Semua Transaksi";

    const tabel = document.querySelector(
        ".inv-kartu-stok-table"
    );

    const printWindow = window.open("", "_blank");

    if (!printWindow) {
        kartuStokNotifikasi(
            "Pop-up diblokir browser. Izinkan pop-up untuk mencetak."
        );
        return;
    }

    printWindow.document.write(`
        <!DOCTYPE html>
        <html lang="id">
        <head>
            <meta charset="UTF-8">
            <title>Laporan Kartu Stok</title>

            <style>
                body {
                    font-family: Arial, sans-serif;
                    font-size: 11px;
                    color: #222;
                    padding: 20px;
                }

                h2 {
                    margin: 0 0 5px;
                    text-align: center;
                }

                .subjudul {
                    text-align: center;
                    margin-bottom: 20px;
                }

                .info {
                    margin-bottom: 15px;
                    line-height: 1.7;
                }

                table {
                    width: 100%;
                    border-collapse: collapse;
                }

                th, td {
                    border: 1px solid #777;
                    padding: 6px;
                    vertical-align: middle;
                }

                th {
                    background: #eee;
                    text-align: center;
                }

                .text-center {
                    text-align: center;
                }

                .text-right {
                    text-align: right;
                }

                .text-muted {
                    color: #555;
                }

                .font-weight-bold,
                strong {
                    font-weight: bold;
                }

                .badge {
                    font-weight: bold;
                }

                .baris-saldo-awal {
                    background: #f1f3f5;
                }

                small {
                    font-size: 9px;
                }

                @media print {
                    body {
                        padding: 0;
                    }

                    thead {
                        display: table-header-group;
                    }

                    tr {
                        page-break-inside: avoid;
                    }
                }
            </style>
        </head>

        <body>
            <h2>LAPORAN KARTU STOK</h2>

            <div class="subjudul">
                Riwayat Pergerakan dan Saldo Persediaan Barang
            </div>

            <div class="info">
                <strong>Ruangan:</strong>
                ${kartuStokEscape(ruanganNama)}
                <br>

                <strong>Periode:</strong>
                ${kartuStokFormatTanggal(tanggalAwal)}
                s.d.
                ${kartuStokFormatTanggal(tanggalAkhir)}
                <br>

                <strong>Jenis Transaksi:</strong>
                ${kartuStokEscape(jenisNama)}
            </div>

            ${tabel.outerHTML}

            <script>
                window.onload = function() {
                    window.print();
                };
            <\/script>
        </body>
        </html>
    `);

    printWindow.document.close();
}


/* =========================================================
   EVENT LISTENER
========================================================= */

function initEventKartuStok() {
    kartuStokEl("invKartuStok_btnCari")
        .addEventListener("click", loadKartuStok);

    kartuStokEl("invKartuStok_btnRefresh")
        .addEventListener("click", loadKartuStok);

    kartuStokEl("invKartuStok_btnReset")
        .addEventListener("click", resetFilterKartuStok);

    kartuStokEl("invKartuStok_btnCetak")
        .addEventListener("click", cetakKartuStok);

    kartuStokEl("invKartuStok_filterJenisTransaksi")
        .addEventListener("change", renderKartuStok);

    kartuStokEl("invKartuStok_filterPencarian")
        .addEventListener("input", renderKartuStok);

    kartuStokEl("invKartuStok_filterRuangan")
        .addEventListener("change", () => {
            kartuStokData = [];
            kartuStokSaldoAwal = [];
            renderKartuStok();
        });
}


/* =========================================================
   INIT
========================================================= */

document.addEventListener("DOMContentLoaded", async function() {
    initTanggalKartuStok();

    initEventKartuStok();

    await loadRuanganKartuStok();

    await loadMasterBarangKartuStok();

    renderKartuStok();
});
