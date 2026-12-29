// =====================================================
// STATE
// =====================================================
let masterPenjaminJasaDokter = [];
let dokterJasaTerpilih = null;
let timerCariDokterJasa = null;

// =====================================================
// INIT
// =====================================================
document.addEventListener("DOMContentLoaded", () => {

    document.addEventListener("click", function (event) {
        const tombol = event.target.closest(".btn-detail-jasa");

        if (!tombol) return;

        const pengajuanId = tombol.dataset.id;

        if (!pengajuanId) return;

        bukaDetailPengajuanJasaDokter(pengajuanId);
    });

    loadPeriodeJasaDokter();

    // Buka popup pengajuan
    const btnBuat = document.getElementById(
        "btnBuatPengajuanJasaDokter"
    );

    btnBuat?.addEventListener("click", () => {
        bukaPopupJasaDokter();
    });

    // Tutup popup
    document.getElementById(
        "btnTutupModalJasaDokter"
    )?.addEventListener("click", tutupPopupJasaDokter);

    document.getElementById(
        "btnBatalPengajuanJasaDokter"
    )?.addEventListener("click", tutupPopupJasaDokter);

    // Klik overlay untuk menutup popup
    const modal = document.getElementById(
        "modalBuatPengajuanJasaDokter"
    );

    modal?.addEventListener("click", (e) => {
        if (e.target === modal) {
            tutupPopupJasaDokter();
        }
    });

    // Tutup popup dengan Escape
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
            tutupPopupJasaDokter();
        }
    });

    // Periode popup berubah
    document.getElementById(
        "modalPeriodeJasaDokter"
    )?.addEventListener("change", updateTanggalPeriodePopup);

    // Cara bayar berubah, filter penjamin
    document.getElementById(
        "modalCaraBayarJasaDokter"
    )?.addEventListener("change", filterPenjaminJasaDokter);

    // Input pencarian dokter
    document.getElementById(
        "modalNamaDokterJasa"
    )?.addEventListener("input", () => {
        clearTimeout(timerCariDokterJasa);

        // Jika nama diedit, dokter harus dipilih ulang
        dokterJasaTerpilih = null;

        timerCariDokterJasa = setTimeout(() => {
            cariDokterJasa();
        }, 300);
    });

    // Tombol lookup dokter
    document.getElementById(
        "btnLookupDokterJasa"
    )?.addEventListener("click", cariDokterJasa);

    // Tombol cari rincian
    document.getElementById(
        "btnCariRincianJasaDokter"
    )?.addEventListener("click", cariRincianJasaDokter);

    // Tombol tampilkan daftar pengajuan
    document.getElementById("btnTampilkanJasaDokter")
        ?.addEventListener("click", tampilkanDaftarPengajuanJasaDokter);

    // Pencarian dokter pada tabel daftar
    document.getElementById("cariDokterJasa")
        ?.addEventListener("input", renderDaftarPengajuanJasaDokter);
    
    
const inputAdjustment = document.getElementById(
    "modalAdjustmentFeeJasa"
);

inputAdjustment?.addEventListener("input", () => {
    // Izinkan angka dan satu koma
    let nilai = inputAdjustment.value.replace(/[^\d,]/g, "");

    const posisiKoma = nilai.indexOf(",");
    if (posisiKoma !== -1) {
        nilai =
            nilai.substring(0, posisiKoma + 1) +
            nilai.substring(posisiKoma + 1).replace(/,/g, "");
    }

    inputAdjustment.value = nilai;

    hitungTotalPengajuanJasaDokter();
});

inputAdjustment?.addEventListener("blur", () => {
    const nilai = inputAdjustment.value.trim();

    const angka = Number(
        nilai.replace(/\./g, "").replace(",", ".")
    ) || 0;

    inputAdjustment.value = angka.toLocaleString("id-ID", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2
    });

    hitungTotalPengajuanJasaDokter();
});


    // Tombol simpan
    document.getElementById(
        "btnSimpanPengajuanJasaDokter"
    )?.addEventListener("click", simpanPengajuanJasaDokter);
});

// =====================================================
// HELPER API
// =====================================================
async function fetchJasaDokter(url) {
    const response = await fetch(url, {
        method: "GET",
        credentials: "same-origin",
        headers: {
            Accept: "application/json"
        }
    });

    const result = await response.json();

    if (!response.ok || result.success !== true) {
        throw new Error(
            result.message || "Gagal mengambil data dari server."
        );
    }

    return result.data || [];
}

// =====================================================
// LOAD DATA PERIODE HALAMAN UTAMA
// =====================================================
async function loadPeriodeJasaDokter() {
    const select = document.getElementById(
        "filterPeriodeJasaDokter"
    );

    const inputMulai = document.getElementById(
        "tanggalMulaiPeriodeJasaDokter"
    );

    const inputAkhir = document.getElementById(
        "tanggalAkhirPeriodeJasaDokter"
    );

    if (!select) return;

    select.innerHTML = `
        <option value="">Memuat periode...</option>
    `;

    select.disabled = true;

    try {
        const data = await fetchJasaDokter(
            "/api/hrd/pengajuan-jasa-dokter/periode"
        );

        select.innerHTML = `
            <option value="">-- Pilih Periode --</option>
        `;

        data.forEach((periode) => {
            const option = document.createElement("option");

            option.value = periode.hr_periode_jasa_dokter_id;
            option.textContent = periode.nama_periode;

            option.dataset.tanggalMulai =
                periode.tanggal_mulai || "";

            option.dataset.tanggalSelesai =
                periode.tanggal_selesai || "";

            select.appendChild(option);
        });

        select.disabled = false;

        // Saat periode utama dipilih, update tanggal
        select.addEventListener("change", () => {
            const option = select.selectedOptions[0];

            inputMulai.value =
                option?.dataset.tanggalMulai || "";

            inputAkhir.value =
                option?.dataset.tanggalSelesai || "";
        });

    } catch (error) {
        console.error("Load periode jasa dokter gagal:", error);

        select.innerHTML = `
            <option value="">Gagal memuat periode</option>
        `;

        Swal.fire(
            "Error",
            error.message || "Gagal load periode jasa dokter.",
            "error"
        );
    }
}

// =====================================================
// BUKA POPUP PENGAJUAN
// =====================================================
async function bukaPopupJasaDokter() {
    const modal = document.getElementById(
        "modalBuatPengajuanJasaDokter"
    );

    modal.style.display = "flex";
    document.body.classList.add("jasa-modal-open");

    // Set tanggal pengajuan ke waktu lokal browser
    const inputTanggal = document.getElementById(
        "modalTanggalPengajuanJasa"
    );

    if (inputTanggal) {
        const now = new Date();

        inputTanggal.value = new Date(
            now.getTime() - now.getTimezoneOffset() * 60000
        ).toISOString().slice(0, 16);
    }

    // Reset pilihan dokter pada popup
    dokterJasaTerpilih = null;

    // Load dropdown popup
    await loadDropdownJasaDokter();

    // Salin periode halaman utama ke popup
    salinPeriodeUtamaKePopup();
}

// =====================================================
// TUTUP POPUP
// =====================================================
function tutupPopupJasaDokter() {
    const modal = document.getElementById(
        "modalBuatPengajuanJasaDokter"
    );

    if (!modal) return;

    modal.style.display = "none";
    document.body.classList.remove("jasa-modal-open");

    tutupHasilDokterJasa();
}

// =====================================================
// LOAD DROPDOWN POPUP
// =====================================================
async function loadDropdownJasaDokter() {
    try {
        const data = await fetchJasaDokter(
            "/api/hrd/pengajuan-jasa-dokter/dropdown"
        );

        renderDropdownJasaDokter(
            "modalJenisJasaDokter",
            data.jenis_jasa || [],
            "komponen_tarif_id",
            "nama_komponen",
            "-- Pilih Jenis Jasa --"
        );

        renderDropdownJasaDokter(
            "modalCaraBayarJasaDokter",
            data.cara_bayar || [],
            "cara_bayar_id",
            "cara_bayar_nama",
            "-- Pilih Cara Bayar --"
        );

        renderDropdownJasaDokter(
            "modalInstalasiJasaDokter",
            data.instalasi || [],
            "instalasi_id",
            "instalasi_nama",
            "-- Pilih Instalasi --"
        );

        masterPenjaminJasaDokter = data.penjamin || [];

        filterPenjaminJasaDokter();

    } catch (error) {
        console.error("Load dropdown jasa dokter gagal:", error);

        Swal.fire(
            "Error",
            error.message || "Gagal load dropdown jasa dokter.",
            "error"
        );
    }
}

// =====================================================
// RENDER DROPDOWN
// =====================================================
function renderDropdownJasaDokter(
    elementId,
    list,
    valueField,
    labelField,
    placeholder
) {
    const select = document.getElementById(elementId);

    if (!select) return;

    select.innerHTML = "";

    const optionAwal = document.createElement("option");
    optionAwal.value = "";
    optionAwal.textContent = placeholder;
    select.appendChild(optionAwal);

    list.forEach((item) => {
        const option = document.createElement("option");

        option.value = item[valueField];
        option.textContent = item[labelField];

        select.appendChild(option);
    });
}

// =====================================================
// FILTER PENJAMIN BERDASARKAN CARA BAYAR
// =====================================================
function filterPenjaminJasaDokter() {
    const caraBayar = document.getElementById(
        "modalCaraBayarJasaDokter"
    );

    const caraBayarId = caraBayar?.value || "";

    const listPenjamin = caraBayarId
        ? masterPenjaminJasaDokter.filter((item) =>
            String(item.cara_bayar_id) === String(caraBayarId)
        )
        : masterPenjaminJasaDokter;

    renderDropdownJasaDokter(
        "modalPenjaminJasaDokter",
        listPenjamin,
        "penjamin_id",
        "penjamin_nama",
        "-- Pilih Penjamin --"
    );
}

// =====================================================
// SALIN PERIODE HALAMAN UTAMA KE POPUP
// =====================================================
function salinPeriodeUtamaKePopup() {
    const selectUtama = document.getElementById(
        "filterPeriodeJasaDokter"
    );

    const selectPopup = document.getElementById(
        "modalPeriodeJasaDokter"
    );

    if (!selectUtama || !selectPopup) return;

    selectPopup.innerHTML = "";

    Array.from(selectUtama.options).forEach((optionUtama) => {
        const optionPopup = document.createElement("option");

        optionPopup.value = optionUtama.value;
        optionPopup.textContent = optionUtama.textContent;

        optionPopup.dataset.tanggalMulai =
            optionUtama.dataset.tanggalMulai || "";

        optionPopup.dataset.tanggalSelesai =
            optionUtama.dataset.tanggalSelesai || "";

        selectPopup.appendChild(optionPopup);
    });

    selectPopup.value = selectUtama.value;

    updateTanggalPeriodePopup();
}

// =====================================================
// UPDATE TANGGAL PERIODE POPUP
// =====================================================
function updateTanggalPeriodePopup() {
    const select = document.getElementById(
        "modalPeriodeJasaDokter"
    );

    const inputMulai = document.getElementById(
        "modalTanggalMulaiJasaDokter"
    );

    const inputAkhir = document.getElementById(
        "modalTanggalAkhirJasaDokter"
    );

    if (!select) return;

    const option = select.selectedOptions[0];

    if (inputMulai) {
        inputMulai.value =
            option?.dataset.tanggalMulai || "";
    }

    if (inputAkhir) {
        inputAkhir.value =
            option?.dataset.tanggalSelesai || "";
    }
}

// =====================================================
// CARI DOKTER
// API: GET /dokter?q=
// =====================================================
async function cariDokterJasa() {
    const input = document.getElementById(
        "modalNamaDokterJasa"
    );

    if (!input) return;

    const q = input.value.trim();

    if (q.length < 2) {
        tutupHasilDokterJasa();
        return;
    }

    try {
        const list = await fetchJasaDokter(
            `/api/hrd/pengajuan-jasa-dokter/dokter?q=${encodeURIComponent(q)}`
        );

        renderHasilDokterJasa(list);

    } catch (error) {
        console.error("Pencarian dokter gagal:", error);
    }
}

// =====================================================
// RENDER HASIL AUTOCOMPLETE DOKTER
// =====================================================
function renderHasilDokterJasa(list) {
    const input = document.getElementById(
        "modalNamaDokterJasa"
    );

    if (!input) return;

    let container = document.getElementById(
        "hasilAutocompleteDokterJasa"
    );

    if (!container) {
        container = document.createElement("div");
        container.id = "hasilAutocompleteDokterJasa";

        Object.assign(container.style, {
            position: "absolute",
            left: "0",
            right: "0",
            top: "100%",
            zIndex: "9999",
            background: "#fff",
            border: "1px solid #ddd",
            maxHeight: "220px",
            overflowY: "auto",
            display: "none"
        });

        input.parentElement.style.position = "relative";
        input.parentElement.appendChild(container);
    }

    container.innerHTML = "";

    if (!list.length) {
        container.textContent = "Dokter tidak ditemukan";
        container.style.display = "block";
        return;
    }

    list.forEach((dokter) => {
        const item = document.createElement("div");

        item.textContent =
            dokter.nama_lengkap || dokter.nama_dokter;

        Object.assign(item.style, {
            padding: "9px 12px",
            cursor: "pointer"
        });

        item.addEventListener("click", () => {
            input.value =
                dokter.nama_lengkap || dokter.nama_dokter;

            dokterJasaTerpilih = dokter;

            container.style.display = "none";
        });

        container.appendChild(item);
    });

    container.style.display = "block";
}

// =====================================================
// TUTUP HASIL AUTOCOMPLETE
// =====================================================
function tutupHasilDokterJasa() {
    const container = document.getElementById(
        "hasilAutocompleteDokterJasa"
    );

    if (container) {
        container.style.display = "none";
    }
}


// =====================================================
// CARI RINCIAN PELAYANAN JASA DOKTER
// =====================================================
async function cariRincianJasaDokter() {
    const tanggalMulai = document.getElementById(
        "modalTanggalMulaiJasaDokter"
    )?.value;

    const tanggalAkhir = document.getElementById(
        "modalTanggalAkhirJasaDokter"
    )?.value;

    const jenisJasaId = document.getElementById(
        "modalJenisJasaDokter"
    )?.value;

    const penjaminId = document.getElementById(
        "modalPenjaminJasaDokter"
    )?.value;

    const instalasiId = document.getElementById(
        "modalInstalasiJasaDokter"
    )?.value;

    if (!tanggalMulai || !tanggalAkhir) {
        Swal.fire(
            "Tanggal belum lengkap",
            "Isi tanggal mulai dan tanggal akhir periode.",
            "warning"
        );
        return;
    }

    if (tanggalMulai > tanggalAkhir) {
        Swal.fire(
            "Rentang tanggal tidak valid",
            "Tanggal mulai tidak boleh melewati tanggal akhir.",
            "warning"
        );
        return;
    }

    if (!dokterJasaTerpilih || !dokterJasaTerpilih.dokter_id) {
        Swal.fire(
            "Dokter belum dipilih",
            "Cari dokter, lalu pilih dokter dari daftar autocomplete.",
            "warning"
        );
        return;
    }

    const params = new URLSearchParams();

    params.set("tanggal_mulai", tanggalMulai);
    params.set("tanggal_akhir", tanggalAkhir);
    params.set("dokter_id", dokterJasaTerpilih.dokter_id);

    if (jenisJasaId) {
        params.set("jenis_jasa_id", jenisJasaId);
    }

    if (penjaminId) {
        params.set("penjamin_id", penjaminId);
    }

    if (instalasiId) {
        params.set("instalasi_id", instalasiId);
    }

    try {
        Swal.fire({
            title: "Memuat rincian jasa dokter...",
            allowOutsideClick: false,
            didOpen: () => Swal.showLoading()
        });

        const response = await fetch(
            `/api/hrd/pengajuan-jasa-dokter/rincian?${params.toString()}`,
            {
                method: "GET",
                credentials: "same-origin",
                headers: {
                    "Accept": "application/json"
                }
            }
        );

        const result = await response.json();

        if (!response.ok || result.success === false) {
            throw new Error(
                result.message ||
                `Gagal mengambil rincian. HTTP ${response.status}`
            );
        }

        const data = Array.isArray(result.data) ? result.data : [];

        // Simpan rincian hasil pencarian
        window.rincianJasaDokterTerpilih = data;

        // Tutup loading
        Swal.close();

        // Tampilkan data ke tabel dan hitung total
        renderTabelRincianJasaDokter(data);

        // Beri informasi hasil pencarian
        Swal.fire({
            icon: "success",
            title: "Rincian berhasil dimuat",
            text: `Ditemukan ${data.length} rincian pelayanan.`,
            timer: 1500,
            showConfirmButton: false
        });

    } catch (error) {
        Swal.close();

        console.error("Error cari rincian jasa dokter:", error);

        Swal.fire(
            "Gagal mengambil rincian",
            error.message || "Terjadi kesalahan saat mengambil data.",
            "error"
        );
    }
}

// =====================================================
// RENDER TABEL RINCIAN PELAYANAN JASA DOKTER
// =====================================================
function renderTabelRincianJasaDokter(data) {
    const tbody = document.getElementById("tbodyRincianJasaDokter");

    if (!tbody) {
        console.error("Elemen tbodyRincianJasaDokter tidak ditemukan.");
        return;
    }

    const rincian = Array.isArray(data) ? data : [];
    const inputAdjustment = document.getElementById(
    "modalAdjustmentFeeJasa"
    );
    
    // Pertahankan nilai adjustment yang sudah diinput
    const adjustmentSebelumnya = inputAdjustment
        ? inputAdjustment.value
        : "Rp0";

    // Format angka menjadi Rupiah
    const formatRupiah = (nilai) => {
        const angka = Number(nilai ?? 0);
        
        return angka.toLocaleString("id-ID", {
            style: "currency",
            currency: "IDR",
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    };

    // Format tanggal dari API
    const formatTanggal = (nilai) => {
        if (!nilai) return "-";

        const tanggal = new Date(nilai);

        if (Number.isNaN(tanggal.getTime())) {
            return String(nilai);
        }

        return new Intl.DateTimeFormat("id-ID", {
            timeZone: "Asia/Jakarta",
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hourCycle: "h23"
        }).format(tanggal).replace(/\./g, ":");
    };

    // Amankan teks sebelum dimasukkan ke HTML
    const escapeHTML = (nilai) => {
        return String(nilai ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    };

    if (rincian.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="17">
                    <div class="jasa-modal-empty">
                        <div class="jasa-modal-empty-icon">▦</div>
                        <h4>Tidak ada rincian pelayanan</h4>
                        <p>Tidak ditemukan pelayanan sesuai filter pencarian.</p>
                    </div>
                </td>
            </tr>
        `;

        // Kosongkan total pada footer tabel
        document.getElementById("modalTotalTarifJasa").textContent = "Rp0";
        document.getElementById("modalTotalJasaDokter").textContent = "Rp0";
        document.getElementById("modalTotalPengajuanJasa").textContent = "Rp0";

        // Kosongkan total pada bagian Data Pengajuan
        document.getElementById("modalTotalTarifPengajuan").value = "Rp0";
        document.getElementById("modalTotalJasaPengajuan").value = "Rp0";
        document.getElementById("modalAdjustmentFeeJasa").value = "Rp0";
        document.getElementById("modalTotalPajakPengajuanJasa").value = "Rp0";
        document.getElementById("modalTotalPengajuanFinalJasa").value = "Rp0";

        return;
    }

    let totalTarif = 0;
    let totalJasa = 0;
    let totalPengajuan = 0;

    tbody.innerHTML = rincian.map((item, index) => {
        const jumlahTarif = Number(item.jumlah_tarif) || 0;
        const jumlahJasa = Number(item.jumlah_jasa) || 0;
        const jumlahPengajuan = Number(item.jumlah_pengajuan) || 0;

        totalTarif += jumlahTarif;
        totalJasa += jumlahJasa;
        totalPengajuan += jumlahPengajuan;

        return `
            <tr>
                <td>${index + 1}</td>
                <td>${escapeHTML(formatTanggal(item.tanggal_pembayaran))}</td>
                <td>${escapeHTML(item.no_pembayaran || "-")}</td>
                <td>${escapeHTML(formatTanggal(item.tanggal_pendaftaran))}</td>
                <td>${escapeHTML(item.no_pendaftaran || "-")}</td>
                <td>${escapeHTML(item.cara_bayar || "-")}</td>
                <td>${escapeHTML(item.penjamin || "-")}</td>
                <td>${escapeHTML(item.instalasi || "-")}</td>
                <td>${escapeHTML(item.no_rekam_medis || "-")}</td>
                <td>${escapeHTML(item.nama_pasien || "-")}</td>
                <td>${escapeHTML(formatTanggal(item.tanggal_tindakan))}</td>
                <td>${escapeHTML(item.kelas_pelayanan || "-")}</td>
                <td>${escapeHTML(item.nama_tindakan || "-")}</td>
                <td>${escapeHTML(item.komponen_tarif || "-")}</td>
                <td class="text-end">${formatRupiah(jumlahTarif)}</td>
                <td class="text-end">${formatRupiah(jumlahJasa)}</td>
                <td class="text-end">${formatRupiah(jumlahPengajuan)}</td>
            </tr>
        `;
    }).join("");

    // Update total di footer tabel
    document.getElementById("modalTotalTarifJasa").textContent =
        formatRupiah(totalTarif);

    document.getElementById("modalTotalJasaDokter").textContent =
        formatRupiah(totalJasa);


    document.getElementById("modalTotalPengajuanJasa").textContent =
        formatRupiah(totalPengajuan);

    
    // Update ringkasan pada bagian Data Pengajuan
    document.getElementById("modalTotalTarifPengajuan").value =
        formatRupiah(totalTarif);

    document.getElementById("modalTotalJasaPengajuan").value =
        formatRupiah(totalJasa);

    // Pertahankan nilai adjustment yang sudah diinput
    if (inputAdjustment) {
        inputAdjustment.value =
            adjustmentSebelumnya || "Rp0";
    }

    document.getElementById("modalTotalPajakPengajuanJasa").value =
        "Rp0";

    // Hitung total jasa + adjustment fee
    hitungTotalPengajuanJasaDokter();

}


function hitungTotalPengajuanJasaDokter() {
    const inputJasa = document.getElementById(
        "modalTotalJasaPengajuan"
    );

    const inputAdjustment = document.getElementById(
        "modalAdjustmentFeeJasa"
    );

    const inputTotal = document.getElementById(
        "modalTotalPengajuanFinalJasa"
    );

    if (!inputJasa || !inputAdjustment || !inputTotal) return;

    // Baca total jasa: Rp3.295.000,00
    const bacaRupiah = (nilai) => {
        const bersih = String(nilai ?? "")
            .replace(/Rp/gi, "")
            .replace(/\s/g, "")
            .replace(/\./g, "")
            .replace(",", ".");

        return Number(bersih) || 0;
    };

    // Adjustment: input koma adalah desimal,
    // sedangkan titik adalah pemisah ribuan.
    const bacaAdjustment = (nilai) => {
        const bersih = String(nilai ?? "")
            .replace(/\s/g, "")
            .replace(/\./g, "")
            .replace(",", ".");

        return Number(bersih) || 0;
    };

    const totalJasa = bacaRupiah(inputJasa.value);
    const adjustment = bacaAdjustment(inputAdjustment.value);

    const totalAkhir = totalJasa + adjustment;

    inputTotal.value = totalAkhir.toLocaleString("id-ID", {
        style: "currency",
        currency: "IDR",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

 // =====================================================
 // SIMPAN PENGAJUAN JASA DOKTER
 // POST /api/hrd/pengajuan-jasa-dokter/simpan
 // =====================================================
async function simpanPengajuanJasaDokter() {
    const tombol = document.getElementById(
        "btnSimpanPengajuanJasaDokter"
    );

    // Ambil data form
    const periodeId = document.getElementById(
        "modalPeriodeJasaDokter"
    )?.value;

    const tanggalPengajuan = document.getElementById(
        "modalTanggalPengajuanJasa"
    )?.value;

    const totalTarifInput = document.getElementById(
        "modalTotalTarifPengajuan"
    )?.value;

    const totalJasaInput = document.getElementById(
        "modalTotalJasaPengajuan"
    )?.value;

    const adjustmentInput = document.getElementById(
        "modalAdjustmentFeeJasa"
    )?.value;

    const totalPajakInput = document.getElementById(
        "modalTotalPajakPengajuanJasa"
    )?.value;

    const totalPengajuanInput = document.getElementById(
        "modalTotalPengajuanFinalJasa"
    )?.value;

    const rincian = window.rincianJasaDokterTerpilih || [];

    // Validasi form
    if (!periodeId) {
        Swal.fire("Periode belum dipilih", "Silakan pilih periode jasa dokter.", "warning");
        return;
    }

    if (!dokterJasaTerpilih?.dokter_id) {
        Swal.fire("Dokter belum dipilih", "Silakan pilih dokter terlebih dahulu.", "warning");
        return;
    }

    if (!tanggalPengajuan) {
        Swal.fire("Tanggal belum diisi", "Tanggal pengajuan wajib diisi.", "warning");
        return;
    }

    if (!rincian.length) {
        Swal.fire("Rincian kosong", "Cari rincian pelayanan terlebih dahulu.", "warning");
        return;
    }

    // Konversi format Rupiah Indonesia menjadi angka
    function angkaRupiah(nilai) {
        const bersih = String(nilai ?? "")
            .replace(/Rp/gi, "")
            .replace(/\s/g, "")
            .replace(/\./g, "")
            .replace(",", ".");

        const angka = Number(bersih);

        if (!Number.isFinite(angka)) {
            throw new Error("Ada nilai nominal yang tidak valid.");
        }

        return angka;
    }

    // Kirim hanya ID komponen yang dipilih dari hasil API rincian
    const detail = rincian.map((item) => ({
        kunjungan_detail_komponen_id:
            Number(item.kunjungan_detail_komponen_id)
    }));

    if (detail.some(
        (item) =>
            !Number.isSafeInteger(item.kunjungan_detail_komponen_id) ||
            item.kunjungan_detail_komponen_id <= 0
    )) {
        Swal.fire(
            "Rincian tidak valid",
            "ID komponen kunjungan tidak ditemukan. Silakan cari ulang rincian.",
            "error"
        );
        return;
    }

    let payload;

    try {
        payload = {
            hr_periode_jasa_dokter_id: Number(periodeId),
            dokter_id: Number(dokterJasaTerpilih.dokter_id),
            tanggal_pengajuan: tanggalPengajuan,
            total_tarif: angkaRupiah(totalTarifInput),
            total_jasa: angkaRupiah(totalJasaInput),
            adjustment_fee: angkaRupiah(adjustmentInput),
            total_pajak: angkaRupiah(totalPajakInput),
            total_pengajuan: angkaRupiah(totalPengajuanInput),
            rincian: detail
        };
    } catch (error) {
        Swal.fire("Nominal tidak valid", error.message, "error");
        return;
    }

    if (tombol) tombol.disabled = true;

    try {
        Swal.fire({
            title: "Menyimpan pengajuan...",
            text: "Mohon tunggu, data sedang diproses.",
            allowOutsideClick: false,
            allowEscapeKey: false,
            didOpen: () => Swal.showLoading()
        });

        const response = await fetch(
            "/api/hrd/pengajuan-jasa-dokter/simpan",
            {
                method: "POST",
                credentials: "same-origin",
                headers: {
                    "Content-Type": "application/json",
                    "Accept": "application/json"
                },
                body: JSON.stringify(payload)
            }
        );

        const result = await response.json();

        if (!response.ok || result.success !== true) {
            throw new Error(
                result.message ||
                `Gagal menyimpan pengajuan. HTTP ${response.status}`
            );
        }

        Swal.close();

        // Kosongkan rincian agar tidak terkirim ulang
        window.rincianJasaDokterTerpilih = [];

        tutupPopupJasaDokter();

        await Swal.fire({
            icon: "success",
            title: "Pengajuan berhasil disimpan",
            html: `
                <p>Nomor pengajuan:</p>
                <strong>${String(
                    result.data?.no_pengajuan || "-"
                ).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</strong>
                <p>Jumlah rincian: ${Number(
                    result.data?.jumlah_detail || detail.length
                )}</p>
            `,
            confirmButtonText: "OK"
        });

    } catch (error) {
        Swal.close();

        console.error("Simpan pengajuan jasa dokter gagal:", error);

        Swal.fire(
            "Gagal menyimpan pengajuan",
            error.message || "Terjadi kesalahan saat menyimpan data.",
            "error"
        );

    } finally {
        if (tombol) tombol.disabled = false;
    }
}


/* =====================================================
   DAFTAR PENGAJUAN JASA DOKTER
===================================================== */

let daftarPengajuanJasaDokter = [];

async function tampilkanDaftarPengajuanJasaDokter() {
    const periodeId = document.getElementById(
        "filterPeriodeJasaDokter"
    )?.value;

    const tbody = document.getElementById(
        "tbodyPengajuanJasaDokter"
    );

    if (!periodeId) {
        Swal.fire(
            "Periode belum dipilih",
            "Silakan pilih periode pengajuan terlebih dahulu.",
            "warning"
        );
        return;
    }

    try {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" style="text-align:center;padding:25px">
                    Memuat daftar pengajuan...
                </td>
            </tr>
        `;

        const response = await fetch(
            `/api/hrd/pengajuan-jasa-dokter/daftar?hr_periode_jasa_dokter_id=${encodeURIComponent(periodeId)}`,
            {
                method: "GET",
                credentials: "same-origin",
                headers: { Accept: "application/json" }
            }
        );

        const result = await response.json();

        if (!response.ok || result.success !== true) {
            throw new Error(
                result.message || "Gagal mengambil daftar pengajuan."
            );
        }

        daftarPengajuanJasaDokter = Array.isArray(result.data)
            ? result.data
            : [];

        // Label periode
        const select = document.getElementById(
            "filterPeriodeJasaDokter"
        );

        const periodeNama =
            select?.selectedOptions[0]?.textContent || "-";

        const tanggalMulai = document.getElementById(
            "tanggalMulaiPeriodeJasaDokter"
        )?.value || "";

        const tanggalAkhir = document.getElementById(
            "tanggalAkhirPeriodeJasaDokter"
        )?.value || "";

        document.getElementById(
            "labelPeriodeJasaDokter"
        ).textContent =
            `${periodeNama}: ${tanggalMulai} s/d ${tanggalAkhir}`;

        renderDaftarPengajuanJasaDokter();
        updateRingkasanPengajuanJasaDokter();

    } catch (error) {
        console.error("Gagal memuat daftar pengajuan:", error);

        tbody.innerHTML = `
            <tr>
                <td colspan="6" style="text-align:center;padding:25px">
                    Gagal memuat daftar pengajuan.
                </td>
            </tr>
        `;

        Swal.fire(
            "Gagal memuat data",
            error.message || "Terjadi kesalahan saat mengambil data.",
            "error"
        );
    }
}


function renderDaftarPengajuanJasaDokter() {
    const tbody = document.getElementById(
        "tbodyPengajuanJasaDokter"
    );

    if (!tbody) return;

    const kataKunci = (
        document.getElementById("cariDokterJasa")?.value || ""
    ).trim().toLowerCase();

    const data = (daftarPengajuanJasaDokter || []).filter(item =>
        String(item.nama_dokter || "").toLowerCase().includes(kataKunci) ||
        String(item.no_pengajuan || "").toLowerCase().includes(kataKunci)
    );

    const escapeHTML = nilai =>
        String(nilai ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");

    const rupiah = nilai =>
        Number(nilai ?? 0).toLocaleString("id-ID", {
            style: "currency",
            currency: "IDR",
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });

    if (!data.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="11">
                    <div class="jasa-empty-state">
                        <div class="jasa-empty-icon">▦</div>
                        <h4>Data pengajuan tidak ditemukan</h4>
                        <p>Ubah kata kunci pencarian atau pilih periode lain.</p>
                    </div>
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = data.map((item, index) => `
        <tr>
            <td>${index + 1}</td>

            <td>
                ${escapeHTML(item.nama_periode || "-")}
            </td>

            <td>
                <strong>${escapeHTML(item.nama_dokter || "-")}</strong>
                <div style="font-size:12px;color:#64748b">
                    ${escapeHTML(item.no_pengajuan || "-")}
                </div>
            </td>

            <td>
                ${item.kode_objek_pajak_id != null
                    ? escapeHTML(item.kode_objek_pajak_id)
                    : "-"}
            </td>

            <td class="text-end">
                ${rupiah(item.total_tarif)}
            </td>

            <td class="text-end">
                ${rupiah(item.total_jasa)}
            </td>

            <td class="text-end">
                ${rupiah(item.adjustment_fee)}
            </td>

            <td class="text-end">
                ${rupiah(item.total_pajak)}
            </td>

            <td class="text-end">
                <strong>${rupiah(item.total_pengajuan)}</strong>
            </td>

            <td>
                <span class="jasa-status-badge">
                    ${escapeHTML(item.status || "Sudah Diajukan")}
                </span>
            </td>

            <td>
                <div class="employee-actions">
                    <button
                        type="button"
                        class="btn-icon btn-detail-jasa"
                        data-id="${Number(item.hr_pengajuan_jasa_dokter_id)}"
                        title="Lihat rincian pengajuan"
                    >
                        <span>▤</span>
                    </button>
                            
                    ${CAN_EDIT ? `
                        <button
                            type="button"
                            class="btn-icon btn-edit-jasa"
                            data-id="${Number(item.hr_pengajuan_jasa_dokter_id)}"
                            title="Edit pengajuan jasa dokter"
                        >
                            <img
                                src="/static/icons/pencil.png"
                                alt="Edit"
                            >
                        </button>
                    ` : ""}
                    
                    ${CAN_DELETE ? `
                        <button
                            type="button"
                            class="btn-icon btn-delete-jasa"
                            data-id="${Number(item.hr_pengajuan_jasa_dokter_id)}"
                            title="Hapus pengajuan jasa dokter"
                        >
                            <img
                                src="/static/icons/hapus.png"
                                alt="Hapus"
                            >
                        </button>
                    ` : ""}
                </div>
            </td>
        </tr>
    `).join("");
}


function updateRingkasanPengajuanJasaDokter() {
    const data = daftarPengajuanJasaDokter || [];

    // Jumlah dokter unik yang sudah memiliki pengajuan
    const totalDokter = new Set(
        data.map(item => String(item.dokter_id))
    ).size;

    // Jumlah pengajuan dokter yang sudah tersimpan
    const totalSudahDiajukan = totalDokter;

    // Total pengajuan termasuk adjustment fee dan pajak
    const totalEstimasi = data.reduce(
        (total, item) => total + Number(item.total_pengajuan || 0),
        0
    );

    // Total jasa dokter saja
    const totalJasa = data.reduce(
        (total, item) => total + Number(item.total_jasa || 0),
        0
    );

    const formatRupiah = nilai =>
        Number(nilai ?? 0).toLocaleString("id-ID", {
            style: "currency",
            currency: "IDR",
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });

    document.getElementById("totalDokterJasa").textContent =
        totalDokter;

    document.getElementById("totalSudahDiajukanJasa").textContent =
        totalSudahDiajukan;

    // Belum diajukan belum dapat dihitung dari endpoint daftar saja.
    document.getElementById("totalBelumDiajukanJasa").textContent =
        "—";

    document.getElementById("totalEstimasiJasaDokter").textContent =
        formatRupiah(totalEstimasi);
}



async function bukaDetailPengajuanJasaDokter(pengajuanId) {
    try {
        Swal.fire({
            title: "Memuat Detail Pengajuan...",
            allowOutsideClick: false,
            didOpen: () => Swal.showLoading()
        });

        const response = await fetch(
            `/api/hrd/pengajuan-jasa-dokter/detail/${encodeURIComponent(pengajuanId)}`,
            {
                method: "GET",
                headers: { "Accept": "application/json" },
                credentials: "same-origin"
            }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "Gagal mengambil detail pengajuan."
            );
        }

        const header = result.data.header;
        const rincian = result.data.rincian || [];

        const rupiah = (nilai) =>
            new Intl.NumberFormat("id-ID", {
                style: "currency",
                currency: "IDR",
                maximumFractionDigits: 0
            }).format(Number(nilai) || 0);

        const aman = (nilai) =>
            String(nilai ?? "-")
                .replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;")
                .replace(/"/g, "&quot;")
                .replace(/'/g, "&#039;");

        const tanggal = (nilai) => {
            if (!nilai) return "-";
            const bagian = String(nilai).substring(0, 10).split("-");
            return bagian.length === 3
                ? `${bagian[2]}-${bagian[1]}-${bagian[0]}`
                : String(nilai);
        };

        const baris = rincian.map((item, index) => `
            <tr>
                <td>${index + 1}</td>
                <td>${aman(item.nama_komponen)}</td>
                <td>${aman(item.ruangan_nama)}</td>
                <td>${aman(item.kelas_pelayanan_nama)}</td>
                <td>${aman(item.tindakan_nama)}</td>
                <td style="text-align:right">${rupiah(item.jumlah_tarif)}</td>
                <td style="text-align:right">${rupiah(item.jumlah_jasa)}</td>
            </tr>
        `).join("");

        Swal.fire({
            title: "Detail Pengajuan Jasa Dokter",
            width: "1100px",
            confirmButtonText: "Tutup",
            confirmButtonColor: "#084772",
            html: `
                <div style="text-align:left;font-size:13px">
                    
                    <div class="detail-jasa-header">
                        <div class="detail-jasa-info">
                            <span class="label">No. Pengajuan</span>
                            <span class="value">${aman(header.no_pengajuan)}</span>
                        </div>

                        <div class="detail-jasa-info">
                            <span class="label">Tanggal Pengajuan</span>
                            <span class="value">${tanggal(header.tanggal_pengajuan)}</span>
                        </div>

                        <div class="detail-jasa-info">
                            <span class="label">Periode</span>
                            <span class="value">${aman(header.nama_periode)}</span>
                        </div>

                        <div class="detail-jasa-info">
                            <span class="label">Dokter</span>
                            <span class="value">${aman(header.nama_dokter)}</span>
                        </div>
                    </div>


                    <div style="overflow-x:auto">
                        <table style="width:100%;border-collapse:collapse;white-space:nowrap">
                            <thead>
                                <tr style="background:#084772;color:white">
                                    <th style="padding:8px">No.</th>
                                    <th style="padding:8px">Komponen Jasa</th>
                                    <th style="padding:8px">Ruangan</th>
                                    <th style="padding:8px">Kelas Pelayanan</th>
                                    <th style="padding:8px">Tindakan</th>
                                    <th style="padding:8px">Jumlah Tarif</th>
                                    <th style="padding:8px">Jumlah Jasa</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${baris || `
                                    <tr><td colspan="7">Tidak ada rincian.</td></tr>
                                `}
                            </tbody>
                        </table>
                    </div>

                    <div style="margin-top:16px;text-align:right;line-height:2">
                        
                        <div class="detail-jasa-summary">
                            <table>
                                <tbody>
                                    <tr>
                                        <td>Total Tarif</td>
                                        <td>${rupiah(header.total_tarif)}</td>
                                    </tr>
                                    <tr>
                                        <td>Total Jasa</td>
                                        <td>${rupiah(header.total_jasa)}</td>
                                    </tr>
                                    <tr>
                                        <td>Adjustment Fee</td>
                                        <td>${rupiah(header.adjustment_fee)}</td>
                                    </tr>
                                    <tr>
                                        <td>Total Pajak</td>
                                        <td>${rupiah(header.total_pajak)}</td>
                                    </tr>
                                    <tr class="grand-total">
                                        <td>Total Pengajuan</td>
                                        <td>${rupiah(header.total_pengajuan)}</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>

                    </div>
                </div>
            `
        });

    } catch (error) {
        console.error("Detail pengajuan jasa dokter:", error);

        Swal.fire({
            icon: "error",
            title: "Gagal",
            text: error.message || "Gagal memuat detail pengajuan."
        });
    }
}
