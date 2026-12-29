
/* =========================================================
   DSMARTheALTH
   BUKU BESAR
   HEADER, MASTER COA, DAN LAPORAN
========================================================= */

let dataBukuBesarTerakhir = null;
/* =========================================================
   KONFIGURASI API
========================================================= */

const API_BUKU_BESAR = '/api/akuntansi/buku-besar';


/* =========================================================
   ELEMENT HEADER
========================================================= */

const filterStart = document.getElementById('filterStart');
const filterEnd = document.getElementById('filterEnd');
const filterCOA = document.getElementById('filterCOA');
const filterSearch = document.getElementById('filterSearch');

const btnFilterBukuBesar = document.getElementById('btnFilterBukuBesar');
const btnResetBukuBesar = document.getElementById('btnResetBukuBesar');


/* =========================================================
   ELEMENT LAPORAN
========================================================= */

const loadingBukuBesar = document.getElementById('loadingBukuBesar');
const emptyBukuBesar = document.getElementById('emptyBukuBesar');
const listBukuBesar = document.getElementById('listBukuBesar');


/* =========================================================
   ELEMENT SUMMARY
   Elemen dibuat opsional agar tidak error jika ID
   belum tersedia pada HTML.
========================================================= */

const totalRekeningBukuBesar =
    document.getElementById('totalRekeningBukuBesar');

const totalSaldoAwal =
    document.getElementById('totalSaldoAwal');

const totalDebit =
    document.getElementById('totalDebit');

const totalKredit =
    document.getElementById('totalKredit');

const totalSaldoAkhir =
    document.getElementById('totalSaldoAkhir');


/* =========================================================
   FORMAT TANGGAL LOKAL
   MENGIKUTI TANGGAL KOMPUTER
========================================================= */

function getTanggalHariIni() {

    const sekarang = new Date();

    const tahun = sekarang.getFullYear();

    const bulan = String(
        sekarang.getMonth() + 1
    ).padStart(2, '0');

    const tanggal = String(
        sekarang.getDate()
    ).padStart(2, '0');

    return `${tahun}-${bulan}-${tanggal}`;
}


/* =========================================================
   FORMAT RUPIAH
========================================================= */

function formatRupiahBukuBesar(value) {

    const angka = Number(value || 0);

    return new Intl.NumberFormat('id-ID', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    }).format(angka);

}


/* =========================================================
   FORMAT ANGKA TANPA RUPIAH
========================================================= */

function formatAngkaBukuBesar(value) {

    return new Intl.NumberFormat('id-ID', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    }).format(Number(value || 0));

}


/* =========================================================
   ESCAPE HTML
========================================================= */

function escapeHTMLBukuBesar(value) {

    return String(value ?? '').replace(/[&<>"']/g, function (char) {

        const entities = {
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#039;'
        };

        return entities[char];

    });

}


/* =========================================================
   DEFAULT TANGGAL HEADER
   AWAL = HARI INI
   AKHIR = HARI INI
========================================================= */

function setDefaultTanggalBukuBesar() {

    const hariIni = getTanggalHariIni();

    if (filterStart) {
        filterStart.value = hariIni;
    }

    if (filterEnd) {
        filterEnd.value = hariIni;
    }

}


/* =========================================================
   VALIDASI PERIODE
========================================================= */

function validasiPeriodeBukuBesar() {

    const tanggalAwal = filterStart?.value;
    const tanggalAkhir = filterEnd?.value;

    if (!tanggalAwal || !tanggalAkhir) {

        Swal.fire({
            icon: 'warning',
            title: 'Periode Belum Lengkap',
            text: 'Silakan tentukan tanggal awal dan tanggal akhir.'
        });

        return false;
    }

    if (tanggalAwal > tanggalAkhir) {

        Swal.fire({
            icon: 'warning',
            title: 'Periode Tidak Valid',
            text: 'Tanggal awal tidak boleh melebihi tanggal akhir.'
        });

        return false;
    }

    return true;
}


/* =========================================================
   AMBIL PARAMETER FILTER
========================================================= */

function getFilterBukuBesar() {

    return {
        tanggal_awal: filterStart?.value || '',
        tanggal_akhir: filterEnd?.value || '',
        rekening_coa_id: filterCOA?.value || '',
        pencarian: filterSearch?.value.trim() || ''
    };

}


/* =========================================================
   TAMPILKAN LOADING
========================================================= */

function tampilkanLoadingBukuBesar(status) {

    if (loadingBukuBesar) {
        loadingBukuBesar.style.display = status ? 'block' : 'none';
    }

    if (btnFilterBukuBesar) {
        btnFilterBukuBesar.disabled = status;
    }

}


/* =========================================================
   SEMBUNYIKAN HASIL LAPORAN
========================================================= */

function sembunyikanHasilBukuBesar() {

    if (listBukuBesar) {
        listBukuBesar.innerHTML = '';
    }

    if (emptyBukuBesar) {
        emptyBukuBesar.style.display = 'none';
    }

}


/* =========================================================
   RESET SUMMARY
========================================================= */

function resetSummaryBukuBesar() {

    if (totalRekeningBukuBesar) {
        totalRekeningBukuBesar.textContent = '0';
    }

    if (totalSaldoAwal) {
        totalSaldoAwal.textContent = '0,00';
    }

    if (totalDebit) {
        totalDebit.textContent = '0,00';
    }

    if (totalKredit) {
        totalKredit.textContent = '0,00';
    }

    if (totalSaldoAkhir) {
        totalSaldoAkhir.textContent = '0,00';
    }

}


/* =========================================================
   RESET HEADER
========================================================= */

function resetHeaderBukuBesar() {

    setDefaultTanggalBukuBesar();

    if (filterCOA) {
        filterCOA.value = '';
    }

    if (filterSearch) {
        filterSearch.value = '';
    }

    sembunyikanHasilBukuBesar();

    resetSummaryBukuBesar();

}


/* =========================================================
   API MASTER COA
   DIPANGGIL SAAT MENU DIBUKA
========================================================= */

async function loadCOABukuBesar() {

    if (!filterCOA) {
        return;
    }

    try {

        filterCOA.innerHTML = `
            <option value="">Semua Rekening</option>
        `;

        const response = await fetch(`${API_BUKU_BESAR}/coa`, {
            method: 'GET',
            headers: {
                'Accept': 'application/json'
            }
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || 'Gagal mengambil master rekening.'
            );
        }

        const data = result.data || [];

        data.forEach(function (coa) {

            const option = document.createElement('option');

            option.value = coa.jurnal_coa_id;

            option.textContent =
                `${coa.jurnal_coa_code} - ${coa.jurnal_coa_nama}`;

            filterCOA.appendChild(option);

        });

    } catch (error) {

        console.error('ERROR LOAD COA BUKU BESAR:', error);

        Swal.fire({
            icon: 'error',
            title: 'Gagal Memuat Rekening',
            text: error.message
        });

    }

}


/* =========================================================
   API LAPORAN BUKU BESAR
   HANYA DIPANGGIL SAAT TOMBOL TAMPILKAN DIKLIK
========================================================= */

async function loadBukuBesar() {

    if (!validasiPeriodeBukuBesar()) {
        return;
    }

    const filter = getFilterBukuBesar();

    sembunyikanHasilBukuBesar();

    resetSummaryBukuBesar();

    tampilkanLoadingBukuBesar(true);

    try {

        const params = new URLSearchParams({
            tanggal_awal: filter.tanggal_awal,
            tanggal_akhir: filter.tanggal_akhir,
            rekening_coa_id: filter.rekening_coa_id,
            pencarian: filter.pencarian
        });

        const response = await fetch(
            `${API_BUKU_BESAR}/list?${params.toString()}`,
            {
                method: 'GET',
                headers: {
                    'Accept': 'application/json'
                }
            }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {

            throw new Error(
                result.message || 'Gagal mengambil laporan Buku Besar.'
            );

        }
        dataBukuBesarTerakhir = result;

        renderSummaryBukuBesar(result);

        renderListBukuBesar(result.data || []);

    } catch (error) {

        console.error('ERROR LOAD BUKU BESAR:', error);

        Swal.fire({
            icon: 'error',
            title: 'Gagal Memuat Buku Besar',
            text: error.message
        });

    } finally {

        tampilkanLoadingBukuBesar(false);

    }

}


/* =========================================================
   RENDER SUMMARY
========================================================= */

function renderSummaryBukuBesar(result) {

    const summary = result.summary || {};

    if (totalRekeningBukuBesar) {
        totalRekeningBukuBesar.textContent =
            result.total_rekening || 0;
    }

    if (totalSaldoAwal) {
        totalSaldoAwal.textContent =
            formatAngkaBukuBesar(summary.total_saldo_awal);
    }

    if (totalDebit) {
        totalDebit.textContent =
            formatAngkaBukuBesar(summary.total_debit);
    }

    if (totalKredit) {
        totalKredit.textContent =
            formatAngkaBukuBesar(summary.total_kredit);
    }

    if (totalSaldoAkhir) {
        totalSaldoAkhir.textContent =
            formatAngkaBukuBesar(summary.total_saldo_akhir);
    }

}



/* =========================================================
   RENDER LIST BUKU BESAR
   SETIAP COA DITAMPILKAN DALAM CARD TERPISAH
========================================================= */

function renderListBukuBesar(data) {

    if (!listBukuBesar) return;

    if (!data || data.length === 0) {
        listBukuBesar.innerHTML = '';

        if (emptyBukuBesar) {
            emptyBukuBesar.style.display = 'block';
        }
        return;
    }

    if (emptyBukuBesar) {
        emptyBukuBesar.style.display = 'none';
    }

    listBukuBesar.innerHTML = data.map(function (akun) {

        const transaksi = akun.transaksi || [];

        const barisTransaksi = transaksi.length
            ? transaksi.map(function (trx) {
                return `
                    <tr>
                        <td>${escapeHTMLBukuBesar(trx.tanggal)}</td>
                        <td>${escapeHTMLBukuBesar(trx.no_jurnal)}</td>
                        <td>${escapeHTMLBukuBesar(trx.jenis_jurnal)}</td>
                        <td>${escapeHTMLBukuBesar(trx.keterangan)}</td>
                        <td>${escapeHTMLBukuBesar(trx.referensi)}</td>
                        <td class="text-end">${formatAngkaBukuBesar(trx.debit)}</td>
                        <td class="text-end">${formatAngkaBukuBesar(trx.kredit)}</td>
                        <td class="text-end">${formatAngkaBukuBesar(trx.saldo)}</td>
                    </tr>
                `;
            }).join('')
            : `
                <tr>
                    <td colspan="8" class="text-center">
                        Tidak ada transaksi dalam periode ini.
                    </td>
                </tr>
            `;

        return `
            <div class="buku-besar-card">

                <div class="rekening-header">
                    <div>
                        <strong>${escapeHTMLBukuBesar(akun.kode_coa)}</strong>
                        <span>${escapeHTMLBukuBesar(akun.nama_coa)}</span>
                    </div>

                    <div class="rekening-saldo-awal">
                        <small>Saldo Awal</small>
                        <strong>${formatAngkaBukuBesar(akun.saldo_awal)}</strong>
                    </div>
                </div>

                <div class="table-responsive">
                    <table class="table buku-besar-table">

                        <thead>
                            <tr>
                                <th>Tanggal</th>
                                <th>No. Jurnal</th>
                                <th>Jenis Jurnal</th>
                                <th>Keterangan</th>
                                <th>Referensi</th>
                                <th class="text-end">Debit</th>
                                <th class="text-end">Kredit</th>
                                <th class="text-end">Saldo</th>
                            </tr>
                        </thead>

                        <tbody>
                            ${barisTransaksi}
                        </tbody>

                        <tfoot>
                            <tr class="total-row">
                                <td colspan="5" class="text-end">
                                    Total Mutasi
                                </td>
                                <td class="text-end">
                                    ${formatAngkaBukuBesar(akun.total_debit)}
                                </td>
                                <td class="text-end">
                                    ${formatAngkaBukuBesar(akun.total_kredit)}
                                </td>
                                <td></td>
                            </tr>

                            <tr class="saldo-akhir-row">
                                <td colspan="7" class="text-end">
                                    Saldo Akhir
                                </td>
                                <td class="text-end">
                                    ${formatAngkaBukuBesar(akun.saldo_akhir)}
                                </td>
                            </tr>
                        </tfoot>

                    </table>
                </div>

            </div>
        `;

    }).join('');
}




/* =========================================================
   EVENT TOMBOL TAMPILKAN
========================================================= */

if (btnFilterBukuBesar) {

    btnFilterBukuBesar.addEventListener('click', function () {

        loadBukuBesar();

    });

}


/* =========================================================
   EVENT TOMBOL RESET
========================================================= */

if (btnResetBukuBesar) {

    btnResetBukuBesar.addEventListener('click', function () {

        resetHeaderBukuBesar();

    });

}


/* =========================================================
   ENTER PADA PENCARIAN
   SAMA DENGAN KLIK TAMPILKAN
========================================================= */

if (filterSearch) {

    filterSearch.addEventListener('keydown', function (event) {

        if (event.key === 'Enter') {

            event.preventDefault();

            loadBukuBesar();

        }

    });

}


/* =========================================================
   INISIALISASI
========================================================= */

document.addEventListener('DOMContentLoaded', function () {

    // 1. Set tanggal awal dan akhir ke hari ini
    setDefaultTanggalBukuBesar();

    // 2. Ambil master COA untuk dropdown
    loadCOABukuBesar();

    // 3. Tidak memanggil loadBukuBesar() di sini.
    //    Laporan hanya tampil setelah tombol Tampilkan diklik.

});

/* =====================================================
   CETAK PDF BUKU BESAR
   METODE GAMBAR MANUAL MENGGUNAKAN jsPDF
   A4 LANDSCAPE

   PERBAIKAN:
   1. TANPA AUTOTABLE
   2. TEPAT 8 KOLOM
   3. TANPA GARIS VERTIKAL
   4. TANPA KOLOM KOSONG DI KANAN
   5. HEADER BIRU UTUH
   6. TOTAL MUTASI DAN SALDO AKHIR CENTER
   7. RINGKASAN 5 KOLOM SAMA LEBAR
   8. SUPPORT MULTI HALAMAN
===================================================== */

function cetakPDFBukuBesar() {

    // =====================================================
    // 1. VALIDASI DATA
    // =====================================================

    if (!dataBukuBesarTerakhir) {
        Swal.fire({
            icon: 'warning',
            title: 'Data Belum Tersedia',
            text: 'Silakan tampilkan laporan Buku Besar terlebih dahulu.'
        });
        return;
    }

    const data = dataBukuBesarTerakhir.data || [];
    const periode = dataBukuBesarTerakhir.periode || {};
    const summary = dataBukuBesarTerakhir.summary || {};

    if (!data.length) {
        Swal.fire({
            icon: 'warning',
            title: 'Tidak Ada Data',
            text: 'Tidak ada data Buku Besar yang dapat dicetak.'
        });
        return;
    }

    // =====================================================
    // 2. VALIDASI jsPDF
    // =====================================================

    if (!window.jspdf || !window.jspdf.jsPDF) {
        Swal.fire({
            icon: 'error',
            title: 'Library PDF Tidak Tersedia',
            text: 'Periksa file jsPDF di static/js.'
        });
        return;
    }

    const { jsPDF } = window.jspdf;

    const doc = new jsPDF({
        orientation: 'landscape',
        unit: 'mm',
        format: 'a4',
        compress: true
    });

    // =====================================================
    // 3. KONFIGURASI HALAMAN
    // =====================================================

    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    const marginLeft = 10;
    const marginRight = 10;
    const marginTop = 28;
    const marginBottom = 15;

    const tableWidth = pageWidth - marginLeft - marginRight;

    const warnaHeader = [8, 71, 114];
    const warnaTotal = [235, 242, 248];
    const warnaSaldo = [220, 232, 243];
    const warnaRingkasan = [245, 248, 250];

    const warnaTeks = [65, 65, 65];
    const warnaGaris = [220, 225, 230];

    const tanggalAwal = periode.tanggal_awal || '';
    const tanggalAkhir = periode.tanggal_akhir || '';

    // =====================================================
    // 4. DEFINISI 8 KOLOM
    // TOTAL LEBAR = 277 MM
    // =====================================================

    const lebarKolom = [
        20,
        23,
        27,
        64,
        47,
        32,
        32,
        32
    ];

    const judulKolom = [
        'Tanggal',
        'No. Jurnal',
        'Jenis Jurnal',
        'Keterangan',
        'Referensi',
        'Debit',
        'Kredit',
        'Saldo'
    ];

    const posisiKolom = [];

    let posisiX = marginLeft;

    lebarKolom.forEach(function (lebar) {
        posisiKolom.push(posisiX);
        posisiX += lebar;
    });

    // Validasi agar tidak ada lebar kolom berlebih
    if (Math.abs(
        lebarKolom.reduce((a, b) => a + b, 0) - tableWidth
    ) > 0.01) {

        Swal.fire({
            icon: 'error',
            title: 'Kesalahan Lebar Tabel',
            text: 'Total lebar kolom tidak sesuai dengan halaman PDF.'
        });

        return;
    }

    // =====================================================
    // 5. FORMAT ANGKA DAN TANGGAL
    // =====================================================

    function formatAngka(value) {

        return new Intl.NumberFormat('id-ID', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        }).format(Number(value || 0));

    }

    function formatTanggal(value) {

        if (!value) return '-';

        const tanggal = String(value);

        if (tanggal.includes('/')) {
            return tanggal;
        }

        const parts = tanggal.split('-');

        if (parts.length === 3) {
            return `${parts[2]}/${parts[1]}/${parts[0]}`;
        }

        return tanggal;
    }

    // =====================================================
    // 6. HEADER HALAMAN
    // =====================================================

    function gambarHeaderHalaman() {

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(15);
        doc.setTextColor(25, 25, 25);

        doc.text(
            'LAPORAN BUKU BESAR',
            pageWidth / 2,
            12,
            { align: 'center' }
        );

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(65, 65, 65);

        doc.text(
            `Periode: ${formatTanggal(tanggalAwal)} s/d ${formatTanggal(tanggalAkhir)}`,
            pageWidth / 2,
            18,
            { align: 'center' }
        );

        doc.setDrawColor(180, 180, 180);
        doc.setLineWidth(0.2);

        doc.line(
            marginLeft,
            22,
            pageWidth - marginRight,
            22
        );
    }

    // =====================================================
    // 7. FUNGSI BARU HALAMAN
    // =====================================================

    let currentY = marginTop;

    function halamanBaru() {

        doc.addPage();

        gambarHeaderHalaman();

        currentY = marginTop;
    }

    gambarHeaderHalaman();

    // =====================================================
    // 8. GAMBAR IDENTITAS REKENING
    // =====================================================

    function gambarIdentitasRekening(akun) {

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(30, 50, 65);

        doc.text(
            `${akun.kode_coa || '-'} - ${akun.nama_coa || '-'}`,
            marginLeft,
            currentY
        );

        currentY += 6;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(...warnaTeks);

        doc.text(
            `Saldo Awal: ${formatAngka(akun.saldo_awal)}`,
            marginLeft,
            currentY
        );

        currentY += 5;
    }

    // =====================================================
    // 9. GAMBAR HEADER TABEL MANUAL
    // SATU RECTANGLE BIRU UTUH
    // =====================================================

    function gambarHeaderTabel() {

        const tinggiHeader = 8;

        doc.setFillColor(...warnaHeader);

        // Satu bidang utuh, bukan delapan bidang
        doc.rect(
            marginLeft,
            currentY,
            tableWidth,
            tinggiHeader,
            'F'
        );

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(255, 255, 255);

        judulKolom.forEach(function (judul, i) {

            const x = posisiKolom[i];
            const lebar = lebarKolom[i];

            doc.text(
                judul,
                x + lebar / 2,
                currentY + 5.1,
                { align: 'center' }
            );

        });

        currentY += tinggiHeader;
    }

    // =====================================================
    // 10. GAMBAR SATU BARIS TRANSAKSI
    // TANPA GARIS VERTIKAL
    // =====================================================

    function gambarBarisTransaksi(trx) {

        const nilai = [
            formatTanggal(trx.tanggal),
            trx.no_jurnal || '-',
            trx.jenis_jurnal || '-',
            trx.keterangan || '-',
            trx.referensi || '-',
            formatAngka(trx.debit),
            formatAngka(trx.kredit),
            formatAngka(trx.saldo)
        ];

        const teksKolom = [];

        let tinggiMaksimal = 0;

        nilai.forEach(function (teks, i) {

            const lebarTeks = lebarKolom[i] - 4;

            const hasilSplit = doc.splitTextToSize(
                String(teks),
                lebarTeks
            );

            teksKolom.push(hasilSplit);

            if (hasilSplit.length > tinggiMaksimal) {
                tinggiMaksimal = hasilSplit.length;
            }

        });

        const tinggiBaris = Math.max(
            8,
            tinggiMaksimal * 3.3 + 4
        );

        // Isi baris putih
        doc.setFillColor(255, 255, 255);

        doc.rect(
            marginLeft,
            currentY,
            tableWidth,
            tinggiBaris,
            'F'
        );

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(...warnaTeks);

        nilai.forEach(function (teks, i) {

            const x = posisiKolom[i];
            const lebar = lebarKolom[i];

            let align = 'left';
            let textX = x + 2;

            if (i <= 2) {
                align = 'center';
                textX = x + lebar / 2;
            }

            if (i >= 5) {
                align = 'right';
                textX = x + lebar - 2;
            }

            const tinggiTeks = teksKolom[i].length * 3.3;
            const posisiTeksY =
                currentY + (tinggiBaris - tinggiTeks) / 2 + 2.4;

            doc.text(
                teksKolom[i],
                textX,
                posisiTeksY,
                { align: align }
            );

        });

        // Satu garis horizontal penuh
        doc.setDrawColor(...warnaGaris);
        doc.setLineWidth(0.15);

        doc.line(
            marginLeft,
            currentY + tinggiBaris,
            marginLeft + tableWidth,
            currentY + tinggiBaris
        );

        currentY += tinggiBaris;
    }

    // =====================================================
    // 11. FOOTER TOTAL MUTASI DAN SALDO AKHIR
    // =====================================================

    function gambarFooterRekening(akun) {

        const tinggiTotal = 8;
        const tinggiSaldo = 8;

        // ---------------------------------------------
        // TOTAL MUTASI
        // ---------------------------------------------

        doc.setFillColor(...warnaTotal);

        doc.rect(
            marginLeft,
            currentY,
            tableWidth,
            tinggiTotal,
            'F'
        );

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(...warnaTeks);

        // Label di tengah area lima kolom pertama
        const areaLabelTotal =
            lebarKolom[0] +
            lebarKolom[1] +
            lebarKolom[2] +
            lebarKolom[3] +
            lebarKolom[4];

        doc.text(
            'TOTAL MUTASI',
            marginLeft + areaLabelTotal / 2,
            currentY + 5.1,
            { align: 'center' }
        );

        // Debit
        doc.text(
            formatAngka(akun.total_debit),
            posisiKolom[5] + lebarKolom[5] - 2,
            currentY + 5.1,
            { align: 'right' }
        );

        // Kredit
        doc.text(
            formatAngka(akun.total_kredit),
            posisiKolom[6] + lebarKolom[6] - 2,
            currentY + 5.1,
            { align: 'right' }
        );

        currentY += tinggiTotal;

        // ---------------------------------------------
        // SALDO AKHIR
        // ---------------------------------------------

        doc.setFillColor(...warnaSaldo);

        doc.rect(
            marginLeft,
            currentY,
            tableWidth,
            tinggiSaldo,
            'F'
        );

        // Label di tengah area tujuh kolom pertama
        const areaLabelSaldo = tableWidth - lebarKolom[7];

        doc.text(
            'SALDO AKHIR',
            marginLeft + areaLabelSaldo / 2,
            currentY + 5.1,
            { align: 'center' }
        );

        // Nilai saldo akhir
        doc.text(
            formatAngka(akun.saldo_akhir),
            posisiKolom[7] + lebarKolom[7] - 2,
            currentY + 5.1,
            { align: 'right' }
        );

        currentY += tinggiSaldo + 9;
    }

    // =====================================================
    // 12. CETAK SELURUH REKENING
    // =====================================================

    data.forEach(function (akun) {

        const transaksi = akun.transaksi || [];

        // Sisakan ruang untuk identitas dan header
        if (currentY + 28 > pageHeight - marginBottom) {
            halamanBaru();
        }

        gambarIdentitasRekening(akun);

        gambarHeaderTabel();

        // ---------------------------------------------
        // DATA TRANSAKSI
        // ---------------------------------------------

        if (transaksi.length) {

            transaksi.forEach(function (trx) {

                // Hitung tinggi baris sebelum menggambar
                const nilai = [
                    formatTanggal(trx.tanggal),
                    trx.no_jurnal || '-',
                    trx.jenis_jurnal || '-',
                    trx.keterangan || '-',
                    trx.referensi || '-',
                    formatAngka(trx.debit),
                    formatAngka(trx.kredit),
                    formatAngka(trx.saldo)
                ];

                let tinggiMaksimal = 0;

                nilai.forEach(function (teks, i) {

                    const split = doc.splitTextToSize(
                        String(teks),
                        lebarKolom[i] - 4
                    );

                    tinggiMaksimal = Math.max(
                        tinggiMaksimal,
                        split.length
                    );
                });

                const tinggiBaris = Math.max(
                    8,
                    tinggiMaksimal * 3.3 + 4
                );

                // Sisakan tempat untuk footer
                const kebutuhan =
                    tinggiBaris + 16 + marginBottom;

                if (currentY + kebutuhan > pageHeight) {

                    halamanBaru();

                    // Header tabel ditampilkan kembali
                    gambarHeaderTabel();
                }

                gambarBarisTransaksi(trx);

            });

        } else {

            const trxKosong = {
                tanggal: '',
                no_jurnal: '-',
                jenis_jurnal: '-',
                keterangan: 'Tidak ada transaksi dalam periode ini.',
                referensi: '-',
                debit: 0,
                kredit: 0,
                saldo: akun.saldo_awal
            };

            gambarBarisTransaksi(trxKosong);
        }

        // ---------------------------------------------
        // PASTIKAN FOOTER TIDAK TERPOTONG
        // ---------------------------------------------

        if (
            currentY + 16 >
            pageHeight - marginBottom
        ) {

            halamanBaru();
        }

        gambarFooterRekening(akun);

    });

    // =====================================================
    // 13. RINGKASAN BUKU BESAR
    // =====================================================

    const tinggiJudulRingkasan = 7;
    const tinggiHeaderRingkasan = 11;
    const tinggiIsiRingkasan = 11;

    const kebutuhanRingkasan =
        tinggiJudulRingkasan +
        tinggiHeaderRingkasan +
        tinggiIsiRingkasan +
        5;

    if (
        currentY + kebutuhanRingkasan >
        pageHeight - marginBottom
    ) {

        halamanBaru();
    }

    // ---------------------------------------------
    // JUDUL RINGKASAN
    // ---------------------------------------------

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(30, 50, 65);

    doc.text(
        'RINGKASAN BUKU BESAR',
        marginLeft,
        currentY + 5
    );

    currentY += tinggiJudulRingkasan;

    // ---------------------------------------------
    // DATA RINGKASAN
    // ---------------------------------------------

    const judulRingkasan = [
        'Jumlah Rekening',
        'Total Saldo Awal',
        'Total Debit',
        'Total Kredit',
        'Total Saldo Akhir'
    ];

    const nilaiRingkasan = [
        String(
            dataBukuBesarTerakhir.total_rekening || data.length
        ),
        formatAngka(summary.total_saldo_awal),
        formatAngka(summary.total_debit),
        formatAngka(summary.total_kredit),
        formatAngka(summary.total_saldo_akhir)
    ];

    const lebarRingkasan = tableWidth / 5;

    // ---------------------------------------------
    // HEADER RINGKASAN
    // SATU BIDANG BIRU UTUH
    // ---------------------------------------------

    doc.setFillColor(...warnaHeader);

    doc.rect(
        marginLeft,
        currentY,
        tableWidth,
        tinggiHeaderRingkasan,
        'F'
    );

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);

    judulRingkasan.forEach(function (judul, i) {

        const x =
            marginLeft +
            i * lebarRingkasan;

        doc.text(
            judul,
            x + lebarRingkasan / 2,
            currentY + 6.5,
            { align: 'center' }
        );

    });

    currentY += tinggiHeaderRingkasan;

    // ---------------------------------------------
    // ISI RINGKASAN
    // ---------------------------------------------

    doc.setFillColor(...warnaRingkasan);

    doc.rect(
        marginLeft,
        currentY,
        tableWidth,
        tinggiIsiRingkasan,
        'F'
    );

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...warnaTeks);

    nilaiRingkasan.forEach(function (nilai, i) {

        const x =
            marginLeft +
            i * lebarRingkasan;

        doc.text(
            nilai,
            x + lebarRingkasan / 2,
            currentY + 7,
            { align: 'center' }
        );

    });

    currentY += tinggiIsiRingkasan;

    // =====================================================
    // 14. NOMOR HALAMAN
    // =====================================================

    const totalHalaman = doc.internal.getNumberOfPages();

    for (let i = 1; i <= totalHalaman; i++) {

        doc.setPage(i);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(80, 80, 80);

        doc.text(
            `Halaman ${i} dari ${totalHalaman}`,
            pageWidth - marginRight,
            pageHeight - 7,
            { align: 'right' }
        );
    }

    // =====================================================
    // 15. SIMPAN PDF
    // =====================================================

    const namaFile =
        `Buku_Besar_${tanggalAwal}_${tanggalAkhir}.pdf`;

    doc.save(namaFile);
}




/* =====================================================
   EVENT TOMBOL CETAK PDF
   MENGGUNAKAN PERMISSION CAN_VIEW
===================================================== */

const btnCetakBukuBesar =
    document.getElementById('btnCetakBukuBesar');

if (btnCetakBukuBesar) {

    btnCetakBukuBesar.addEventListener('click', function () {

        // CEK HAK AKSES VIEW
        if (
            typeof CAN_VIEW_BUKU_BESAR !== 'undefined' &&
            !CAN_VIEW_BUKU_BESAR
        ) {

            Swal.fire({
                icon: 'warning',
                title: 'Akses Ditolak',
                text: 'Anda tidak memiliki izin untuk melihat Buku Besar.'
            });

            return;
        }

        cetakPDFBukuBesar();

    });

}