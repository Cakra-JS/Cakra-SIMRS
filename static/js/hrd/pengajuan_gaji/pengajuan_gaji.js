// ============================================================
// PENGAJUAN GAJI - DSmartHealth
// Disesuaikan dengan pengajuan_gaji.html
// ============================================================

"use strict";

const API_PENGAJUAN_GAJI = "/api/hrd/pengajuan_gaji";

let daftarPeriodeGaji = [];
let daftarPegawaiGaji = [];
let daftarKomponenGaji = [];

let periodeGajiAktif = null;
let pegawaiGajiAktif = null;
let rincianGajiAktif = [];

let modePopupPengajuan = "ADD";
let timerCariPegawaiGaji = null;
let rekapPresensiAktif = null;


// ============================================================
// HELPER
// ============================================================

function gajiEl(id) {
    return document.getElementById(id);
}

function gajiFormatRupiah(value) {
    const number = Number(value || 0);

    return new Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: "IDR",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    }).format(number);
}
function gajiFormatAngka(value) {
    return new Intl.NumberFormat("id-ID", {
        maximumFractionDigits: 2
    }).format(Number(value || 0));
}

function gajiEscapeHtml(value) {
    return String(value ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}

function gajiTampilkanPesan(message, icon = "info") {
    if (typeof Swal !== "undefined") {
        Swal.fire({
            icon,
            text: message,
            confirmButtonText: "OK"
        });
    } else {
        alert(message);
    }
}

async function gajiRequest(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        headers: {
            ...(options.headers || {}),
            ...(options.body ? { "Content-Type": "application/json" } : {})
        }
    });

    let result;

    try {
        result = await response.json();
    } catch (error) {
        throw new Error(`Server mengembalikan respons tidak valid (HTTP ${response.status})`);
    }

    if (!response.ok || result.success === false) {
        throw new Error(result.message || `Permintaan gagal (HTTP ${response.status})`);
    }

    // Pola response API proyek: {success, message, data}
    return Object.prototype.hasOwnProperty.call(result, "data")
        ? result.data
        : result;
}

function gajiSetLoading(button, loading, loadingText = "Memproses...") {
    if (!button) return;

    if (loading) {
        if (!button.dataset.originalHtml) {
            button.dataset.originalHtml = button.innerHTML;
        }

        button.disabled = true;
        button.innerHTML = loadingText;
    } else {
        button.disabled = false;

        if (button.dataset.originalHtml) {
            button.innerHTML = button.dataset.originalHtml;
            delete button.dataset.originalHtml;
        }
    }
}

function gajiKonfirmasi(message) {
    if (typeof Swal !== "undefined") {
        return Swal.fire({
            icon: "question",
            text: message,
            showCancelButton: true,
            confirmButtonText: "Ya, lanjutkan",
            cancelButtonText: "Batal"
        }).then(result => result.isConfirmed);
    }

    return Promise.resolve(confirm(message));
}

function gajiSetText(id, value) {
    const element = gajiEl(id);

    if (element) {
        element.textContent = value ?? "";
    }
}

function gajiSetValue(id, value) {
    const element = gajiEl(id);

    if (element) {
        element.value = value ?? "";
    }
}


// ============================================================
// INIT
// ============================================================

document.addEventListener("DOMContentLoaded", () => {
    initPengajuanGaji();
});

async function initPengajuanGaji() {
    pasangEventPengajuanGaji();
    resetRingkasanPengajuanGaji();
    await muatMasterPeriodeGaji();
}

function pasangEventPengajuanGaji() {
    gajiEl("filterPeriodeGaji")?.addEventListener("change", onPeriodeGajiChange);

    gajiEl("cariPegawaiGaji")?.addEventListener("input", () => {
        clearTimeout(timerCariPegawaiGaji);

        timerCariPegawaiGaji = setTimeout(() => {
            filterPegawaiGaji();
        }, 250);
    });

    gajiEl("pilihPegawaiPengajuan")?.addEventListener(
        "change",
        onPilihPegawaiModalChange
    );

    gajiEl("tbodyPengajuanGaji")?.addEventListener("click", onAksiTabelPegawai);
}


// ============================================================
// MASTER PERIODE
// GET /api/hrd/pengajuan_gaji/periode
// ============================================================

async function muatMasterPeriodeGaji() {
    const select = gajiEl("filterPeriodeGaji");

    if (!select) {
        console.error("Elemen #filterPeriodeGaji tidak ditemukan di HTML");
        return;
    }

    select.innerHTML = `<option value="">Memuat periode...</option>`;

    try {
        const data = await gajiRequest(`${API_PENGAJUAN_GAJI}/periode`);

        daftarPeriodeGaji = Array.isArray(data) ? data : [];

        select.innerHTML = `<option value="">-- Pilih Periode Gaji --</option>`;

        daftarPeriodeGaji.forEach(period => {
            const option = document.createElement("option");

            option.value = period.hr_periode_gaji_id;
            option.textContent = period.nama_periode || "Periode";

            option.dataset.tanggalMulai = period.tanggal_mulai || "";
            option.dataset.tanggalSelesai = period.tanggal_selesai || "";

            select.appendChild(option);
        });

        if (daftarPeriodeGaji.length === 0) {
            gajiTampilkanPesan("Master periode gaji belum memiliki data.", "warning");
        }
    } catch (error) {
        select.innerHTML = `<option value="">Gagal memuat periode</option>`;
        console.error("Gagal memuat master periode:", error);
        gajiTampilkanPesan(error.message, "error");
    }
}

async function onPeriodeGajiChange() {
    const periodeId = gajiEl("filterPeriodeGaji")?.value;

    periodeGajiAktif = null;
    daftarPegawaiGaji = [];

    gajiSetValue("filterTanggalMulai", "");
    gajiSetValue("filterTanggalSelesai", "");
    gajiSetText("labelPeriodeGaji", "Pilih periode gaji, lalu klik Tampilkan.");

    resetRingkasanPengajuanGaji();
    renderTabelPegawaiPengajuanGaji([]);

    if (!periodeId) {
        return;
    }

    const periode = daftarPeriodeGaji.find(
        item => String(item.hr_periode_gaji_id) === String(periodeId)
    );

    if (!periode) {
        gajiTampilkanPesan("Periode yang dipilih tidak ditemukan.", "error");
        return;
    }

    periodeGajiAktif = periode;

    gajiSetValue("filterTanggalMulai", periode.tanggal_mulai || "");
    gajiSetValue("filterTanggalSelesai", periode.tanggal_selesai || "");

    gajiSetText(
        "labelPeriodeGaji",
        `${periode.nama_periode || "Periode"}: ${periode.tanggal_mulai || "-"} s/d ${periode.tanggal_selesai || "-"}`
    );
}


// ============================================================
// TAMPILKAN PEGAWAI BERDASARKAN PERIODE
//
// Endpoint rekap periode belum tersedia pada API sebelumnya.
// Fungsi ini mencoba endpoint yang semestinya disediakan backend:
// GET /api/hrd/pengajuan_gaji/pegawai-periode?periode_id=...
//
// Jika endpoint itu belum dibuat, tampilkan pesan dan jangan
// mengarang rekap presensi/estimasi gaji.
// ============================================================


async function muatPegawaiPengajuanGaji() {
    const periodeId = gajiEl("filterPeriodeGaji")?.value;
    const button = gajiEl("btnTampilkanPegawai");
    const tbody = gajiEl("tbodyPengajuanGaji");

    if (!periodeId) {
        gajiTampilkanPesan(
            "Pilih periode gaji terlebih dahulu.",
            "warning"
        );
        return;
    }

    periodeGajiAktif = daftarPeriodeGaji.find(
        item =>
            String(item.hr_periode_gaji_id) === String(periodeId)
    ) || null;

    if (!periodeGajiAktif) {
        gajiTampilkanPesan(
            "Periode gaji tidak ditemukan.",
            "error"
        );
        return;
    }

    // Tampilkan periode yang dipilih
    gajiSetText(
        "labelPeriodeGaji",
        `${periodeGajiAktif.nama_periode || "Periode"}: ` +
        `${periodeGajiAktif.tanggal_mulai || "-"} s/d ` +
        `${periodeGajiAktif.tanggal_selesai || "-"}`
    );

    // Loading
    if (button) {
        button.disabled = true;
        button.textContent = "Memuat...";
    }

    if (tbody) {
        tbody.innerHTML = `
            <tr>
                <td colspan="12" class="table-empty">
                    Memuat transaksi pengajuan gaji...
                </td>
            </tr>
        `;
    }

    try {
        const response = await fetch(
            `/api/hrd/pengajuan_gaji/transaksi?hr_periode_gaji_id=${encodeURIComponent(periodeId)}`,
            {
                method: "GET",
                headers: {
                    "Accept": "application/json"
                }
            }
        );

        const result = await response.json();

        if (!response.ok || result.success === false) {
            throw new Error(
                result.message || "Gagal mengambil transaksi pengajuan gaji."
            );
        }

        // Ambil array data dari respons API
        const data = Array.isArray(result.data)
            ? result.data
            : [];

        daftarPegawaiGaji = data;

        // Render tabel transaksi
        renderTabelTransaksiPengajuanGaji(data);

        // Ringkasan sementara di-reset.
        // Berikutnya kita sesuaikan agar dihitung dari transaksi API.
        resetRingkasanPengajuanGaji();

    } catch (error) {
        console.error(
            "Error muat transaksi pengajuan gaji:",
            error
        );

        daftarPegawaiGaji = [];

        if (tbody) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="12" class="table-empty">
                        Gagal memuat data pengajuan gaji.
                        Silakan periksa API atau koneksi server.
                    </td>
                </tr>
            `;
        }

        gajiTampilkanPesan(
            error.message || "Gagal memuat transaksi pengajuan gaji.",
            "error"
        );

    } finally {
        if (button) {
            button.disabled = false;
            button.textContent = "Tampilkan";
        }
    }
}


// =====================================================
// RENDER TABEL TRANSAKSI PENGAJUAN GAJI
// =====================================================

function renderTabelTransaksiPengajuanGaji(data) {
    const tbody = gajiEl("tbodyPengajuanGaji");

    if (!tbody) return;

    if (!data.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="12" class="table-empty">
                    <div class="calendar-empty">
                        <div class="calendar-empty-icon">▦</div>
                        <h4>Belum ada transaksi pengajuan gaji</h4>
                        <p>
                            Belum ditemukan transaksi untuk periode ini.
                        </p>
                    </div>
                </td>
            </tr>
        `;
        return;
    }

    const formatRupiah = value => {
        const angka = Number(value ?? 0);

        return angka.toLocaleString("id-ID", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    };

    const escapeHTML = value => {
        return String(value ?? "").replace(/[&<>"']/g, char => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        }[char]));
    };

    tbody.innerHTML = data.map((item, index) => `
        <tr>
            <td>${index + 1}</td>

            <td>${escapeHTML(item.nama_periode)}</td>

            <td>${escapeHTML(item.nama_pegawai)}</td>

            <td>${escapeHTML(item.nip)}</td>

            <td class="text-end">
                Rp${formatRupiah(
                    item.total_penerimaan_sebelum_potongan
                )}
            </td>

            <td class="text-end">
                Rp${formatRupiah(
                    item.total_potongan_terlambat
                )}
            </td>

            <td class="text-end">
                Rp${formatRupiah(
                    item.penerimaan_setelah_potongan_terlambat
                )}
            </td>

            <td class="text-end">
                Rp${formatRupiah(item.total_potongan)}
            </td>

            <td class="text-end">
                Rp${formatRupiah(item.pph21)}
            </td>

            <td class="text-end">
                Rp${formatRupiah(item.gaji_bersih)}
            </td>

            <td>
                <span class="status-pengajuan">
                    ${escapeHTML(item.status || "Sudah Diajukan")}
                </span>
            </td>

            <td>
                <button
                    type="button"
                    class="btn-detail-pengajuan"
                    data-id="${Number(item.hr_pengajuan_gaji_id)}"
                    title="Lihat Slip Gaji"
                    aria-label="Lihat Slip Gaji"
                >
                    🧾
                </button>

                ${CAN_DELETE ? `
                    <button
                        type="button"
                        class="btn-hapus-pengajuan"
                        data-id="${Number(item.hr_pengajuan_gaji_id)}"
                        title="Hapus Pengajuan Gaji"
                        aria-label="Hapus Pengajuan Gaji"
                    >
                        <img src="/static/icons/hapus.png" alt="" width="16" height="16">
                    </button>
                ` : ""}
            </td>
        </tr>
    `).join("");
}



// ============================================================
// RENDER TABEL PEGAWAI
//
// Struktur data yang diharapkan dari endpoint pegawai-periode:
// {
//   pegawai_id, nama_pegawai, nip,
//   hadir, alpa, izin, sakit,
//   estimasi_penerimaan, estimasi_potongan, estimasi_bersih,
//   status_pengajuan, pengajuan_gaji_id
// }
// ============================================================

function renderTabelPegawaiPengajuanGaji(data) {
    const tbody = gajiEl("tbodyPengajuanGaji");

    if (!tbody) {
        console.error("Elemen #tbodyPengajuanGaji tidak ditemukan");
        return;
    }

    if (!Array.isArray(data) || data.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="12" class="table-empty">
                    <div class="calendar-empty">
                        <div class="calendar-empty-icon">▦</div>
                        <h4>Data pegawai belum ditampilkan</h4>
                        <p>
                            Pilih periode gaji, lalu klik Tampilkan
                            untuk memuat daftar pegawai.
                        </p>
                    </div>
                </td>
            </tr>
        `;
        return;
    }

    const template = gajiEl("templateBarisPengajuanGaji");

    if (!template) {
        console.error("Template #templateBarisPengajuanGaji tidak ditemukan");
        return;
    }

    tbody.innerHTML = "";

    data.forEach((pegawai, index) => {
        const fragment = template.content.cloneNode(true);
        const row = fragment.querySelector(".row-pengajuan-gaji");

        row.dataset.pegawaiId = pegawai.pegawai_id ?? "";
        row.dataset.pengajuanId = pegawai.pengajuan_gaji_id ?? "";

        row.querySelector(".kolom-nomor").textContent = index + 1;

        row.querySelector(".employee-name").textContent =
            pegawai.nama_pegawai || pegawai.nama || "-";

        row.querySelector(".employee-nip").textContent =
            pegawai.nip ? `NIP: ${pegawai.nip}` : "";

        row.querySelector(".kolom-nip").textContent = pegawai.nip || "-";

        row.querySelector(".kolom-hadir").textContent =
            gajiFormatAngka(pegawai.hadir);

        row.querySelector(".kolom-alpa").textContent =
            gajiFormatAngka(pegawai.alpa);

        row.querySelector(".kolom-izin").textContent =
            gajiFormatAngka(pegawai.izin);

        row.querySelector(".kolom-sakit").textContent =
            gajiFormatAngka(pegawai.sakit);

        row.querySelector(".kolom-penerimaan").textContent =
            gajiFormatRupiah(pegawai.estimasi_penerimaan);

        row.querySelector(".kolom-potongan").textContent =
            gajiFormatRupiah(pegawai.estimasi_potongan);

        row.querySelector(".kolom-bersih").textContent =
            gajiFormatRupiah(pegawai.estimasi_bersih);

        const statusElement = row.querySelector(".status-pengajuan");

        statusElement.textContent =
            pegawai.status_pengajuan || "Belum Diajukan";

        statusElement.dataset.status =
            pegawai.status_pengajuan || "BELUM";

        const detailButton = row.querySelector(".btn-detail-gaji");
        detailButton.dataset.aksi = "detail";

        const editButton = row.querySelector(".btn-edit-pengajuan");
        if (editButton) {
            editButton.dataset.aksi = "edit";
        }

        const deleteButton = row.querySelector(".btn-delete-pengajuan");
        if (deleteButton) {
            deleteButton.dataset.aksi = "delete";
        }

        tbody.appendChild(fragment);
    });

    filterPegawaiGaji();
}


// ============================================================
// FILTER TABEL PEGAWAI
// ============================================================

function filterPegawaiGaji() {
    const keyword = (gajiEl("cariPegawaiGaji")?.value || "")
        .trim()
        .toLowerCase();

    const tbody = gajiEl("tbodyPengajuanGaji");

    if (!tbody) return;

    tbody.querySelectorAll(".row-pengajuan-gaji").forEach(row => {
        const text = row.textContent.toLowerCase();
        row.style.display = text.includes(keyword) ? "" : "none";
    });
}


// ============================================================
// RINGKASAN DASHBOARD
// ============================================================

function resetRingkasanPengajuanGaji() {
    gajiSetText("totalPegawaiGaji", "0");
    gajiSetText("totalSudahDiajukan", "0");
    gajiSetText("totalBelumDiajukan", "0");
    gajiSetText("totalEstimasiGaji", "Rp0");
}

function updateRingkasanPengajuanGaji(data) {
    const totalPegawai = data.length;

    const sudahDiajukan = data.filter(item => {
        const status = String(item.status_pengajuan || "").toUpperCase();

        return status === "DIAJUKAN" ||
            status === "SUDAH DIAJUKAN" ||
            status === "APPROVED" ||
            status === "TERAJUKAN";
    }).length;

    const belumDiajukan = totalPegawai - sudahDiajukan;

    const totalEstimasi = data.reduce(
        (sum, item) => sum + Number(item.estimasi_bersih || 0),
        0
    );

    gajiSetText("totalPegawaiGaji", gajiFormatAngka(totalPegawai));
    gajiSetText("totalSudahDiajukan", gajiFormatAngka(sudahDiajukan));
    gajiSetText("totalBelumDiajukan", gajiFormatAngka(belumDiajukan));
    gajiSetText("totalEstimasiGaji", gajiFormatRupiah(totalEstimasi));
}


// ============================================================
// MODAL: BUKA PENGAJUAN BARU
// ============================================================

async function bukaPopupPengajuan() {
    if (!periodeGajiAktif) {
        gajiTampilkanPesan(
            "Pilih periode gaji dan klik Tampilkan terlebih dahulu.",
            "warning"
        );
        return;
    }

    modePopupPengajuan = "ADD";
    pegawaiGajiAktif = null;
    rincianGajiAktif = [];

    gajiSetValue("pengajuanGajiId", "");
    gajiSetValue("pengajuanPegawaiId", "");

    gajiSetText("judulPopupPengajuanGaji", "Pengajuan Gaji Pegawai");
    gajiSetText("subjudulPopupPengajuanGaji", "Pilih pegawai dan tinjau komponen gajinya.");

    gajiSetText("infoPeriodeGaji", periodeGajiAktif.nama_periode || "-");
    gajiSetText(
        "infoRentangPresensi",
        `${periodeGajiAktif.tanggal_mulai || "-"} s/d ${periodeGajiAktif.tanggal_selesai || "-"}`
    );

    resetDetailModalPengajuanGaji();
    await muatPilihanPegawaiModal();

    tampilkanPopupPengajuan();
}

// ============================================================
// RENDER IDENTITAS PEGAWAI DI MODAL PENGAJUAN GAJI
// ============================================================
function renderIdentitasPegawaiPengajuan(pegawai) {
    const field = {
        identitasNip: pegawai?.nip,
        identitasNama: pegawai?.nama_pegawai || pegawai?.nama_lengkap,
        identitasJenisKelamin: formatJenisKelamin(pegawai?.jenis_kelamin),
        identitasTanggalLahir: pegawai?.tanggal_lahir,
        identitasProfesi: pegawai?.nama_profesi || pegawai?.profesi,
        identitasJabatan: pegawai?.nama_jabatan || pegawai?.jabatan,
        identitasTelepon: pegawai?.no_hp || pegawai?.telepon,
        identitasEmail: pegawai?.email
    };

    Object.entries(field).forEach(([id, value]) => {
        const el = document.getElementById(id);
        if (el) {
            el.textContent = value || "-";
        }
    });
}
// ============================================================
// AUTOCOMPLETE PEGAWAI DI MODAL PENGAJUAN GAJI
// GET /api/hrd/pengajuan_gaji/pegawai?q=
// ============================================================
async function muatPilihanPegawaiModal() {
    const select = gajiEl("pilihPegawaiPengajuan");

    if (!select) return;

    // Jangan membuat autocomplete duplikat jika fungsi dipanggil lagi.
    const wrapperSudahAda = select.parentNode?.querySelector(
        ".autocomplete-pegawai-gaji"
    );

    if (wrapperSudahAda) {
        return;
    }

    // Buat wrapper autocomplete
    const wrapper = document.createElement("div");
    wrapper.className = "autocomplete-pegawai-gaji";
    wrapper.style.position = "relative";
    wrapper.style.width = "100%";

    const input = document.createElement("input");
    input.type = "text";
    input.id = "cariPegawaiPengajuan";
    input.placeholder = "Cari nama pegawai atau NIP...";
    input.autocomplete = "off";
    input.className = select.className;
    input.style.width = "100%";
    input.style.boxSizing = "border-box";

    const hasil = document.createElement("div");
    hasil.id = "hasilCariPegawaiPengajuan";
    hasil.style.position = "absolute";
    hasil.style.top = "100%";
    hasil.style.left = "0";
    hasil.style.right = "0";
    hasil.style.zIndex = "9999";
    hasil.style.background = "#fff";
    hasil.style.border = "1px solid #d5deea";
    hasil.style.borderRadius = "6px";
    hasil.style.maxHeight = "220px";
    hasil.style.overflowY = "auto";
    hasil.style.boxShadow = "0 4px 12px rgba(0,0,0,.12)";
    hasil.style.display = "none";

    // Select tetap dipertahankan agar handler lama tetap bekerja.
    select.style.display = "none";
    select.parentNode.insertBefore(wrapper, select);
    wrapper.appendChild(input);
    wrapper.appendChild(hasil);

    let timerCari = null;

    function tampilkanHasil(pegawai) {
        hasil.innerHTML = "";

        if (!pegawai.length) {
            hasil.innerHTML = `
                <div style="padding:10px;color:#64748b">
                    Pegawai tidak ditemukan
                </div>
            `;
            hasil.style.display = "block";
            return;
        }

        pegawai.forEach(item => {
            const opsi = document.createElement("div");
            opsi.style.padding = "9px 12px";
            opsi.style.cursor = "pointer";
            opsi.style.borderBottom = "1px solid #eef2f7";

            const nama = item.nama_pegawai || item.nama_lengkap || "";
            const nip = item.nip || "";

            opsi.textContent = nip
                ? `${nama} (${nip})`
                : nama;

            opsi.addEventListener("mouseenter", () => {
                opsi.style.background = "#f1f7ff";
            });

            opsi.addEventListener("mouseleave", () => {
                opsi.style.background = "#fff";
            });

            opsi.addEventListener("click", () => {
                select.innerHTML = "";

                const option = document.createElement("option");
                option.value = item.pegawai_id;
                option.textContent = opsi.textContent;
                option.selected = true;
                select.appendChild(option);
                select.dataset.pegawaiData = JSON.stringify(item);

                renderIdentitasPegawaiPengajuan(item);

                input.value = opsi.textContent;
                hasil.style.display = "none";

                // Picu event change untuk handler rincian gaji yang sudah ada.
                select.dispatchEvent(
                    new Event("change", { bubbles: true })
                );
            });

            hasil.appendChild(opsi);
        });

        hasil.style.display = "block";
    }

    input.addEventListener("input", () => {
        clearTimeout(timerCari);

        // Kosongkan pegawai terpilih saat teks pencarian berubah.
        select.innerHTML = "";
        delete select.dataset.pegawaiData;
        renderIdentitasPegawaiPengajuan(null);
        input.dataset.pegawaiId = "";
        hasil.innerHTML = "";
        hasil.style.display = "none";

        const q = input.value.trim();

        if (q.length < 2) return;

        timerCari = setTimeout(async () => {
            try {
                const url =
                    `${API_PENGAJUAN_GAJI}/pegawai?q=${encodeURIComponent(q)}`;

                const response = await gajiRequest(url);

                // gajiRequest bisa mengembalikan array langsung
                // atau JSON yang berisi properti data.
                const pegawai = Array.isArray(response)
                    ? response
                    : Array.isArray(response?.data)
                        ? response.data
                        : [];

                tampilkanHasil(pegawai);
            } catch (error) {
                hasil.innerHTML = `
                    <div style="padding:10px;color:#dc2626">
                        Gagal mencari pegawai
                    </div>
                `;
                hasil.style.display = "block";

                gajiTampilkanPesan(
                    error.message || "Gagal mencari pegawai",
                    "error"
                );
            }
        }, 300);
    });

    input.addEventListener("focus", () => {
        if (
            input.value.trim().length >= 2 &&
            hasil.children.length
        ) {
            hasil.style.display = "block";
        }
    });

    // Tutup hasil saat klik di luar autocomplete.
    document.addEventListener("click", event => {
        if (!wrapper.contains(event.target)) {
            hasil.style.display = "none";
        }
    });
}



// ============================================================
// PILIH PEGAWAI PADA MODAL
// ============================================================

async function onPilihPegawaiModalChange() {
    const pegawaiId = gajiEl("pilihPegawaiPengajuan")?.value;

    pegawaiGajiAktif = null;
    rincianGajiAktif = [];

    gajiSetValue("pengajuanPegawaiId", pegawaiId || "");

    resetDetailPresensiModal();
    renderRincianKomponenGaji([]);

    if (!pegawaiId) {
        return;
    }

    const option = gajiEl("pilihPegawaiPengajuan")
        ?.selectedOptions?.[0];

    pegawaiGajiAktif = {
        pegawai_id: Number(pegawaiId),
        nama_pegawai: option?.textContent || ""
    };

    await muatKomponenGajiPegawai(pegawaiId);
}


// ============================================================
// LOAD KOMPONEN PEGAWAI
// GET /api/hrd/pengajuan_gaji/pegawai/<id>/komponen
// ============================================================

async function muatKomponenGajiPegawai(pegawaiId) {
    renderRincianKomponenGaji([]);
    await muatRekapPresensiPegawai(pegawaiId);

    try {
        const data = await gajiRequest(
            `${API_PENGAJUAN_GAJI}/pegawai/${encodeURIComponent(pegawaiId)}/komponen`
        );

        daftarKomponenGaji = Array.isArray(data) ? data : [];

        // API komponen mapping hanya berisi nilai komponen.
        // Jumlah hari dan rekap presensi belum disediakan oleh API ini.
        const hariHadir = Number(rekapPresensiAktif?.jumlah_hadir || 0);

        rincianGajiAktif = daftarKomponenGaji.map(item => {
            const harian =
                String(item.satuan_perhitungan || "").toUpperCase() === "HARI";
        
            return {
                ...item,
                jumlah_hari: harian ? hariHadir : 0,
                nominal: harian
                    ? Number(item.nilai || 0) * hariHadir
                    : Number(item.nilai || 0)
            };
        });

        renderRincianKomponenGaji(rincianGajiAktif);
        hitungTotalModalGaji();
    } catch (error) {
        console.error("Gagal memuat komponen gaji pegawai:", error);
        gajiTampilkanPesan(error.message, "error");
    }

}


// ============================================================
// RENDER RINCIAN KOMPONEN DALAM MODAL
// Dikelompokkan berdasarkan kolom penerimaan:
// true  = Penerimaan
// false = Potongan
// ============================================================
function renderRincianKomponenGaji(data) {
    const tbody = gajiEl("tbodyRincianKomponenGaji");
    if (!tbody) return;

    function isPenerimaan(item) {
        return (
            item.penerimaan === true ||
            item.penerimaan === 1 ||
            String(item.penerimaan).toLowerCase() === "true"
        );
    }

    if (!Array.isArray(data) || data.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="5" class="table-empty">
                    Belum ada komponen gaji yang dimapping ke pegawai.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = "";

    // Buat grup penerimaan dan potongan.
    const grupPenerimaan = data
        .map((item, index) => ({ item, index }))
        .filter(({ item }) => isPenerimaan(item));

    const grupPotongan = data
        .map((item, index) => ({ item, index }))
        .filter(({ item }) => !isPenerimaan(item));

    function renderHeaderGrup(judul, jenis) {
        const tr = document.createElement("tr");
        tr.className = `row-header-grup-komponen ${jenis}`;

        tr.innerHTML = `
            <td colspan="5">${judul}</td>
        `;

        tbody.appendChild(tr);
    }

    function renderBarisKomponen(item, index) {
        const satuan = String(
            item.satuan_perhitungan || "BULAN"
        ).toUpperCase();

        const harian = satuan === "HARI";
        const penerimaan = isPenerimaan(item);
        const row = document.createElement("tr");

        row.dataset.index = index;
        row.dataset.komponenId = item.hr_komponen_gaji_id;
        row.dataset.kode = item.kode_gaji || "";
        row.dataset.satuan = satuan;
        row.dataset.penerimaan = penerimaan ? "1" : "0";

        // Simpan tarif asli untuk perhitungan.
        item.nilai_asli = Number(item.nilai || 0);

        const inputNilai = `
            <input
                type="text"
                inputmode="decimal"
                class="form-control input-nilai-komponen-modal"
                value="${gajiFormatAngkaIndonesia(item.nilai_asli)}"
                ${CAN_EDIT || CAN_ADD ? "" : "readonly"}
            >
        `;

        const gajiCell = penerimaan
            ? inputNilai
            : `<span class="nilai-komponen-kosong"></span>`;

        const potonganCell = !penerimaan
            ? inputNilai
            : `<span class="nilai-komponen-kosong"></span>`;

        row.innerHTML = `
            <td class="nama-komponen-menjorok">
                ${gajiEscapeHtml(item.nama_gaji || item.kode_gaji || "-")}
            </td>

            <td>
                ${
                    harian
                        ? `<input
                                type="number"
                                class="form-control input-hari-komponen-modal"
                                min="0"
                                step="1"
                                value="${Number(item.jumlah_hari || 0)}"
                                ${CAN_EDIT || CAN_ADD ? "" : "readonly"}
                           >`
                        : `<span>1</span>`
                }
            </td>

            <td>${gajiEscapeHtml(harian ? "HARI" : "BULAN")}</td>

            <td class="kolom-gaji-komponen">
                ${gajiCell}
            </td>

            <td class="kolom-potongan-komponen">
                ${potonganCell}
            </td>
        `;

        row.querySelector(".input-nilai-komponen-modal")
            ?.addEventListener("input", () => {
                const input = row.querySelector(
                    ".input-nilai-komponen-modal"
                );

                item.nilai_asli = gajiParseAngkaIndonesia(input?.value);
                item.nilai = item.nilai_asli;

                hitungEstimasiBarisKomponen(row);
            });

        row.querySelector(".input-hari-komponen-modal")
            ?.addEventListener("input", () => {
                hitungEstimasiBarisKomponen(row);
            });

        tbody.appendChild(row);
    }

    // Render grup penerimaan dahulu.
    if (grupPenerimaan.length > 0) {
        renderHeaderGrup("PENERIMAAN", "grup-penerimaan");

        grupPenerimaan.forEach(({ item, index }) => {
            renderBarisKomponen(item, index);
        });
    }

    // Lalu render grup potongan.
    if (grupPotongan.length > 0) {
        renderHeaderGrup("POTONGAN", "grup-potongan");

        grupPotongan.forEach(({ item, index }) => {
            renderBarisKomponen(item, index);
        });
    }
}

function renderCardPegawaiPengajuan(pegawai) {
    const card = document.getElementById("cardPegawaiPengajuan");
    if (!card) return;

    if (!pegawai) {
        card.innerHTML = "";
        card.classList.add("hidden");
        return;
    }

    const nama = pegawai.nama_pegawai || pegawai.nama || "-";
    const nip = pegawai.nip || "-";
    const profesi = pegawai.nama_profesi || pegawai.profesi || "-";
    const ruangan = pegawai.ruangan_nama || pegawai.nama_ruangan || "-";
    const status = pegawai.status_pegawai || pegawai.status || "-";
    const noHp = pegawai.no_hp || pegawai.telepon || "-";

    card.innerHTML = `
        <div class="card-pegawai-header">
            <div class="card-pegawai-avatar">
                <i class="fas fa-user"></i>
            </div>
            <div>
                <div class="card-pegawai-nama">${gajiEscapeHtml(String(nama))}</div>
                <div class="card-pegawai-nip">NIP: ${gajiEscapeHtml(String(nip))}</div>
            </div>
        </div>

        <div class="card-pegawai-info">
            <div>
                <span>Profesi</span>
                <strong>${gajiEscapeHtml(String(profesi))}</strong>
            </div>
            <div>
                <span>Ruangan</span>
                <strong>${gajiEscapeHtml(String(ruangan))}</strong>
            </div>
            <div>
                <span>Status</span>
                <strong>${gajiEscapeHtml(String(status))}</strong>
            </div>
            <div>
                <span>No. HP</span>
                <strong>${gajiEscapeHtml(String(noHp))}</strong>
            </div>
        </div>
    `;

    card.classList.remove("hidden");
}


function hitungEstimasiBarisKomponen(row) {
    const index = Number(row.dataset.index);
    const item = rincianGajiAktif[index];

    if (!item) return;

    const jumlahHari = Number(
        row.querySelector(".input-hari-komponen-modal")?.value || 0
    );

    const harian = row.dataset.satuan === "HARI";

    // Pakai tarif asli, bukan nilai bersih yang terlihat di input.
    const tarifAsli = Number(item.nilai_asli ?? item.nilai ?? 0);

    item.nilai = tarifAsli;
    item.jumlah_hari = harian ? jumlahHari : 1;
    item.nominal_bruto = harian
        ? tarifAsli * jumlahHari
        : tarifAsli;
    item.nominal = item.nominal_bruto;

    // Tidak menampilkan bruto/nominal tambahan di kolom lain.
    // Hitung ulang untuk memperbarui nilai bersih pada input.
    hitungTotalModalGaji();
}



// ============================================================
// TOTAL MODAL
// ============================================================

let timerHitungGaji = null;
let hitungGajiRequestId = 0;

async function hitungTotalModalGaji() {
    let penerimaan = 0;
    let potongan = 0;

    // Hitung lokal dari tarif asli dan Qty.
    rincianGajiAktif.forEach((item, index) => {
        const row = gajiEl("tbodyRincianKomponenGaji")
            ?.querySelector(`tr[data-index="${index}"]`);

        const isTM =
            /tunjangan\s*makan|uang\s*makan/i.test(
                String(item.nama_gaji || "")
            ) ||
            /^TM$/i.test(String(item.kode_gaji || ""));

        const isTT =
            /tunjangan\s*transport|transportasi/i.test(
                String(item.nama_gaji || "")
            ) ||
            /^TT$/i.test(String(item.kode_gaji || ""));

        // TM/TT: ambil tarif asli dari item.nilai_asli.
        // Komponen lain: ambil nilai dari input yang sedang diedit.
        const tarif = (isTM || isTT)
            ? Number(item.nilai_asli ?? item.nilai ?? 0)
            : gajiParseAngkaIndonesia(
                row?.querySelector(".input-nilai-komponen-modal")?.value
            );

        const jumlah = Number(
            row?.querySelector(".input-hari-komponen-modal")?.value ??
            item.jumlah_hari ??
            1
        );

        const harian =
            String(item.satuan_perhitungan || "").toUpperCase() === "HARI";

        const nominal = harian ? tarif * jumlah : tarif;

        item.nilai = tarif;
        item.jumlah_hari = harian ? jumlah : 1;
        item.nominal_bruto = nominal;
        item.nominal = nominal;
        delete item.nominal_final;

        const isPenerimaan =
            item.penerimaan === true ||
            item.penerimaan === 1 ||
            String(item.penerimaan).toLowerCase() === "true";

        if (isPenerimaan) {
            penerimaan += nominal;
        } else {
            potongan += nominal;
        }
    });

    gajiSetText("detailTotalPenerimaan", gajiFormatRupiah(penerimaan));
    gajiSetText("detailTotalPotongan", gajiFormatRupiah(potongan));
    gajiSetText("detailGajiBersih", gajiFormatRupiah(penerimaan - potongan));

    gajiSetText(
        "detailTotalPenerimaanTabel",
        "Rp " + gajiFormatAngkaIndonesia(penerimaan)
    );
    gajiSetText(
        "detailTotalPotonganTabel",
        "Rp " + gajiFormatAngkaIndonesia(potongan)
    );

    const periodeId =
        periodeGajiAktif?.hr_periode_gaji_id ||
        gajiEl("filterPeriodeGaji")?.value;

    const pegawaiId =
        pegawaiGajiAktif?.pegawai_id ||
        gajiEl("pengajuanPegawaiId")?.value;

    if (!periodeId || !pegawaiId) return;

    const hariKomponen = {
        TM: Number(rekapPresensiAktif?.TM || 0),
        TT: Number(rekapPresensiAktif?.TT || 0)
    };

    clearTimeout(timerHitungGaji);

    timerHitungGaji = setTimeout(async () => {
        const requestId = ++hitungGajiRequestId;

        try {
            const hasil = await gajiRequest(
                `${API_PENGAJUAN_GAJI}/hitung`,
                {
                    method: "POST",
                    body: JSON.stringify({
                        hr_periode_gaji_id: Number(periodeId),
                        pegawai_id: Number(pegawaiId),
                        hari_komponen: hariKomponen
                    })
                }
            );

            if (requestId !== hitungGajiRequestId) return;

            // Respons API punya struktur { data: { rincian, total_penerimaan, ... } }
            const dataHitung = hasil.data || hasil;

            // Cocokkan nominal API dengan komponen pegawai yang sudah dimuat.
            const rincianApi = Array.isArray(dataHitung.rincian)
                ? dataHitung.rincian
                : [];

            const nominalByKode = new Map(
                rincianApi.map(item => [
                    String(item.kode_gaji || "").trim().toUpperCase(),
                    Number(item.nominal ?? item.nilai_satuan ?? 0)
                ])
            );

            // Update komponen yang sudah ada saja—tidak menambah baris.
            rincianGajiAktif.forEach((item, index) => {
                const kode = String(item.kode_gaji || "").trim().toUpperCase();
            
                if (!nominalByKode.has(kode)) return;
            
                const nominalApi = nominalByKode.get(kode);
            
                item.nominal = nominalApi;
                item.nominal_bruto = nominalApi;
                item.nilai = nominalApi;
            
                const row = gajiEl("tbodyRincianKomponenGaji")
                    ?.querySelector(`tr[data-index="${index}"]`);
            
                const input = row?.querySelector(".input-nilai-komponen-modal");
            
                if (input) {
                    input.value = gajiFormatAngkaIndonesia(nominalApi);
                }
            });

            const totalPenerimaan = Number(dataHitung.total_penerimaan || 0);
            const totalPotongan = Number(dataHitung.total_potongan || 0);
            const gajiBersih = Number(dataHitung.gaji_bersih || 0);
            

            gajiSetText("detailTotalPenerimaan", gajiFormatRupiah(totalPenerimaan));
            gajiSetText("detailTotalPotongan", gajiFormatRupiah(totalPotongan));
            gajiSetText("detailGajiBersih", gajiFormatRupiah(gajiBersih));
            gajiSetText(
                "detailTotalPenerimaanTabel",
                "Rp " + gajiFormatAngkaIndonesia(totalPenerimaan)
            );
            gajiSetText(
                "detailTotalPotonganTabel",
                "Rp " + gajiFormatAngkaIndonesia(totalPotongan)
            );

            const rincianPotongan =
                hasil.potongan_terlambat?.rincian || [];

            const nominalTerlambat = {};

            rincianPotongan.forEach(item => {
                nominalTerlambat[item.kode_kategori] =
                    Number(item.nominal_potongan || 0);
            });

            const totalTerlambat = Number(
                hasil.potongan_terlambat?.total_potongan || 0
            );
           
            gajiSetText(
    "detailTotalBruto",
    "Rp " + gajiFormatAngkaIndonesia(
        totalPenerimaan +
        totalTerlambat +
        Number(nominalTerlambat["1_sampai_15_menit"] || 0)
    )
);
            
            gajiSetText(
                "detailPotonganTerlambat",
                "Rp " + gajiFormatAngkaIndonesia(totalTerlambat)
            );
            
            gajiSetText(
                "detailPotonganLainnya",
                "Rp " + gajiFormatAngkaIndonesia(
                    Math.max(0, totalPotongan - totalTerlambat)
                )
            );
            
            gajiSetText(
                "detailGajiBersih",
                "Rp " + gajiFormatAngkaIndonesia(gajiBersih)
            );
            
            gajiSetText(
                "potonganTerlambatKurang1",
                "Rp " + gajiFormatAngkaIndonesia(nominalTerlambat.kurang_1_menit || 0)
            );
            
            gajiSetText(
                "potonganTerlambatLebih1",
                "Rp " + gajiFormatAngkaIndonesia(
                    nominalTerlambat["1_sampai_15_menit"] || 0
                )
            );
            
            gajiSetText(
                "potonganTerlambatLebih15",
                "Rp " + gajiFormatAngkaIndonesia(nominalTerlambat.lebih_15_menit || 0)
            );
            
            gajiSetText(
                "potonganTotalTerlambat",
                "Rp " + gajiFormatAngkaIndonesia(totalTerlambat)
            );

            const itemTM = rincianGajiAktif.find(item =>
                /tunjangan\s*makan|uang\s*makan/i.test(
                    String(item.nama_gaji || "")
                ) ||
                /^TM$/i.test(String(item.kode_gaji || ""))
            );

            const itemTT = rincianGajiAktif.find(item =>
                /tunjangan\s*transport|transportasi/i.test(
                    String(item.nama_gaji || "")
                ) ||
                /^TT$/i.test(String(item.kode_gaji || ""))
            );

            function brutoKomponenHarian(item) {
                if (!item) return 0;

                const index = rincianGajiAktif.indexOf(item);
                const row = gajiEl("tbodyRincianKomponenGaji")
                    ?.querySelector(`tr[data-index="${index}"]`);

                const tarifAsli = Number(
                    item.nilai_asli ?? item.nilai ?? 0
                );

                const hari = Number(
                    row?.querySelector(".input-hari-komponen-modal")?.value ??
                    item.jumlah_hari ??
                    0
                );

                return tarifAsli * hari;
            }

            const brutoTM = brutoKomponenHarian(itemTM);
            const brutoTT = brutoKomponenHarian(itemTT);
            const brutoGabungan = brutoTM + brutoTT;

            if (brutoGabungan > 0) {
                const potonganTM =
                    totalTerlambat * (brutoTM / brutoGabungan);

                const potonganTT = totalTerlambat - potonganTM;

                const bersihTM = Math.round(brutoTM - potonganTM);
                const bersihTT = Math.round(brutoTT - potonganTT);

                if (itemTM) {
                    itemTM.nominal_final = bersihTM;
                    itemTM.nominal = bersihTM;
                }

                if (itemTT) {
                    itemTT.nominal_final = bersihTT;
                    itemTT.nominal = bersihTT;
                }

                // Tampilkan nilai bersih langsung di input tarif,
                // sesuai kotak yang kamu tandai.
                [
                    { item: itemTM, nominal: bersihTM },
                    { item: itemTT, nominal: bersihTT }
                ].forEach(({ item, nominal }) => {
                    if (!item) return;

                    const index = rincianGajiAktif.indexOf(item);
                    const row = gajiEl("tbodyRincianKomponenGaji")
                        ?.querySelector(`tr[data-index="${index}"]`);

                    const input = row?.querySelector(
                        ".input-nilai-komponen-modal"
                    );

                    if (input) {
                        input.value = gajiFormatAngkaIndonesia(nominal);
                    }
                });


                // Hitung ulang total berdasarkan nominal final baris komponen
                let totalPenerimaanBaris = 0;
                let totalPotonganBaris = 0;

                rincianGajiAktif.forEach(item => {
                    const isPenerimaan =
                        item.penerimaan === true ||
                        item.penerimaan === 1 ||
                        String(item.penerimaan).toLowerCase() === "true";

                    const nominal = Number(
                        item.nominal_final ??
                        item.nominal ??
                        item.nominal_bruto ??
                        0
                    );

                    if (isPenerimaan) {
                        totalPenerimaanBaris += nominal;
                    } else {
                        totalPotonganBaris += nominal;
                    }
                });

                const gajiBersihBaris =
                    totalPenerimaanBaris - totalPotonganBaris;

                gajiSetText(
                    "detailTotalPenerimaan",
                    gajiFormatRupiah(totalPenerimaanBaris)
                );
                gajiSetText(
                    "detailTotalPotongan",
                    gajiFormatRupiah(totalPotonganBaris)
                );
                gajiSetText(
                    "detailGajiBersih",
                    gajiFormatRupiah(gajiBersihBaris)
                );
                gajiSetText(
                    "detailTotalPenerimaanTabel",
                    gajiFormatRupiah(totalPenerimaanBaris)
                );
                gajiSetText(
                    "detailTotalPotonganTabel",
                    gajiFormatRupiah(totalPotonganBaris)
                );
            }
        } catch (error) {
            console.error("Gagal menghitung gaji melalui API:", error);
        }
    }, 250);
}


// ============================================================
// DETAIL PRESENSI MODAL
//
// Belum ada endpoint rekap presensi pada API pengajuan gaji
// yang sebelumnya dibuat. Jadi jangan menampilkan angka
// presensi seolah-olah berasal dari database.
// ============================================================

function resetDetailPresensiModal() {
    gajiSetText("presensiTotalHariKerja", "-");
    gajiSetText("presensiAlpa", "-");
    gajiSetText("presensiCuti", "-");
    gajiSetText("presensiIzin", "-");
    gajiSetText("presensiSakit", "-");
    gajiSetText("presensiTotalKehadiran", "-");

    const notice = gajiEl("presensiBelumDijadwalkanNotice");
    if (notice) notice.remove();
}

async function muatRekapPresensiPegawai(pegawaiId) {
    resetDetailPresensiModal();
    rekapPresensiAktif = null;
    const periodeId =
        periodeGajiAktif?.hr_periode_gaji_id ||
        gajiEl("filterPeriodeGaji")?.value;

    if (!pegawaiId || !periodeId) return;

    try {
        const url =
            `${API_PENGAJUAN_GAJI}/rekap-presensi` +
            `?pegawai_id=${encodeURIComponent(pegawaiId)}` +
            `&periode_id=${encodeURIComponent(periodeId)}`;

        const rekap = await gajiRequest(url);
        rekapPresensiAktif = rekap;

        // =========================================
        // REKAP KEHADIRAN
        // =========================================
        gajiSetText("presensiTotalHariKerja", rekap.jumlah_jadwal ?? 0);
        gajiSetText("presensiAlpa", rekap.jumlah_alpa ?? 0);
        gajiSetText("presensiCuti", rekap.jumlah_cuti ?? 0);
        gajiSetText("presensiIzin", rekap.jumlah_izin ?? 0);
        gajiSetText("presensiSakit", rekap.jumlah_sakit ?? 0);
        gajiSetText("presensiTotalKehadiran", rekap.jumlah_hadir ?? 0);

        // =========================================
        // JUMLAH HARI TERLAMBAT PER KATEGORI
        // =========================================
        const terlambatKurang1 =
            Number(rekap.jumlah_terlambat_kurang_1_menit || 0);

        const terlambatLebih1 =
            Number(rekap.jumlah_terlambat_lebih_1_menit || 0);

        const terlambatLebih15 =
            Number(rekap.jumlah_terlambat_lebih_15_menit || 0);

        gajiSetText(
            "presensiTerlambatKurang1",
            terlambatKurang1
        );

        gajiSetText(
            "presensiTerlambatLebih1",
            terlambatLebih1
        );

        gajiSetText(
            "presensiTerlambatLebih15",
            terlambatLebih15
        );

        // =========================================
        // TOTAL KETERLAMBATAN
        // =========================================
        const totalTerlambat =
            terlambatKurang1 +
            terlambatLebih1 +
            terlambatLebih15;

        gajiSetText(
            "presensiTotalTerlambat",
            totalTerlambat
        );

        // =========================================
        // NOTICE PRESENSI BELUM DIJADWALKAN
        // =========================================
        const panel = gajiEl("presensiTotalHariKerja")
            ?.closest(".pengajuan-panel");

        // Hapus notice lama agar tidak muncul berulang
        const noticeLama = gajiEl("presensiBelumDijadwalkanNotice");
        if (noticeLama) {
            noticeLama.remove();
        }

        if (panel && rekap.ada_presensi_belum_dijadwalkan) {
            const notice = document.createElement("div");

            notice.id = "presensiBelumDijadwalkanNotice";
            notice.style.cssText =
                "margin-top:10px;padding:8px 10px;border-radius:6px;" +
                "background:#fff7ed;color:#9a3412;font-size:13px";

            notice.textContent =
                "Ada presensi belum dijadwalkan pada periode ini.";

            const grid = panel.querySelector(".detail-presensi-grid");

            if (grid) {
                grid.insertAdjacentElement("afterend", notice);
            }
        }

    } catch (error) {
        console.error("Gagal memuat rekap presensi:", error);

        gajiTampilkanPesan(
            `Gagal memuat rekap presensi: ${error.message}`,
            "error"
        );
    }
}

function resetDetailModalPengajuanGaji() {
    resetDetailPresensiModal();

    gajiSetText("detailTotalPenerimaan", "Rp0");
    gajiSetText("detailTotalPotongan", "Rp0");
    gajiSetText("detailGajiBersih", "Rp0");

    renderRincianKomponenGaji([]);
}


// ============================================================
// AKSI DETAIL / SLIP / EDIT / DELETE PADA TABEL
// ============================================================

// ============================================================
// AKSI DETAIL / SLIP / EDIT / DELETE PADA TABEL
// ============================================================

async function onAksiTabelPegawai(event) {
    // Tombol slip transaksi
    const tombolSlip = event.target.closest(".btn-detail-pengajuan");

    if (tombolSlip) {
        const pengajuanId = Number(tombolSlip.dataset.id);

        if (!pengajuanId) {
            gajiTampilkanPesan("ID pengajuan gaji tidak valid.", "warning");
            return;
        }

        await lihatSlipPengajuanGaji(pengajuanId);
        return;
    }

    // Tombol aksi pada baris pengajuan pegawai
    const button = event.target.closest("button[data-aksi]");
    if (!button) return;

    const row = button.closest(".row-pengajuan-gaji");
    if (!row) return;

    const pegawaiId = row.dataset.pegawaiId;
    const pengajuanId = row.dataset.pengajuanId;
    const aksi = button.dataset.aksi;

    if (aksi === "detail") {
        await bukaDetailPengajuanGaji(pegawaiId);
    } else if (aksi === "edit") {
        await bukaEditPengajuanGaji(pegawaiId, pengajuanId);
    } else if (aksi === "delete") {
        await hapusPengajuanGaji(pengajuanId);
    }
}

// ============================================================
// LIHAT SLIP PENGAJUAN GAJI TERSIMPAN
// ============================================================

async function lihatSlipPengajuanGaji(pengajuanId) {
    const modal = gajiEl("popupDetailPengajuanGaji");
    const isi = gajiEl("isiSlipPengajuanGaji");

    if (!modal || !isi) {
        console.error("Modal slip gaji tidak ditemukan di HTML.");
        gajiTampilkanPesan("Modal slip gaji tidak ditemukan.", "error");
        return;
    }

    modal.classList.remove("hidden");
    isi.innerHTML = `<p>Memuat detail slip gaji...</p>`;

    try {
        const data = await gajiRequest(
            `${API_PENGAJUAN_GAJI}/transaksi/${encodeURIComponent(pengajuanId)}`
        );

        renderSlipPengajuanGaji(data);

    } catch (error) {
        console.error("Gagal memuat slip gaji:", error);

        isi.innerHTML = `
            <div class="gaji-info-note">
                ${gajiEscapeHtml(error.message || "Gagal memuat slip gaji.")}
            </div>
        `;
    }
}


// ============================================================
// RENDER SLIP GAJI
// ============================================================

function renderSlipPengajuanGaji(data) {
    const isi = gajiEl("isiSlipPengajuanGaji");
    if (!isi) return;

    const pegawai = data.pegawai || {};
    const periode = data.periode || {};
    const pengajuan = data.pengajuan || {};
    const ringkasan = data.ringkasan || {};
    const presensi = data.rekap_presensi || {};
    const rincian = Array.isArray(data.rincian) ? data.rincian : [];

    const tanggal = value => {
        if (!value) return "-";

        const parts = String(value).slice(0, 10).split("-");
        return parts.length === 3
            ? `${parts[2]}/${parts[1]}/${parts[0]}`
            : String(value);
    };

    const uang = value => gajiFormatRupiah(value);

    // true = masuk kolom Gaji, false = masuk kolom Potongan.
    // API dapat mengirim boolean atau nilai 1/0.
    const nilaiPenerimaan = item => {
        const nilai = item.penerimaan;

        if (
            nilai === true ||
            nilai === 1 ||
            nilai === "true" ||
            nilai === "1"
        ) {
            return true;
        }

        if (
            nilai === false ||
            nilai === 0 ||
            nilai === "false" ||
            nilai === "0"
        ) {
            return false;
        }

        return null;
    };

    // Tabel tunggal: Deskripsi | Gaji | Potongan.
    const renderTabelKomponen = () => {
        const baris = rincian.map(item => {
            const jenis = nilaiPenerimaan(item);
            const nama = gajiEscapeHtml(
                item.nama_gaji || item.kode_gaji || "-"
            );
            const nominal = uang(item.nominal);

            return `
                <tr>
                    <td>${nama}</td>
                    <td class="slip-nominal">
                        ${jenis === true ? nominal : ""}
                    </td>
                    <td class="slip-nominal">
                        ${jenis === false ? nominal : ""}
                    </td>
                </tr>
            `;
        }).join("");

        return `
            <div class="slip-tabel-komponen-wrap">
                <table class="slip-tabel-komponen">
                    <thead>
                        <tr>
                            <th>Deskripsi</th>
                            <th class="slip-nominal">Gaji</th>
                            <th class="slip-nominal">Potongan</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${baris}

                        <tr class="slip-tabel-total">
                            <td>Total</td>
                            <td class="slip-nominal">
                                ${uang(ringkasan.total_penerimaan)}
                            </td>
                            <td class="slip-nominal">
                                ${uang(ringkasan.total_potongan)}
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
        `;
    };

    isi.innerHTML = `
        <div class="slip-gaji">

            <!-- IDENTITAS PEGAWAI -->
            <div class="slip-gaji-identitas">
                <div>
                    <span>Nama Pegawai</span>
                    <strong>${gajiEscapeHtml(pegawai.nama_pegawai || "-")}</strong>
                </div>
                <div>
                    <span>NIP</span>
                    <strong>${gajiEscapeHtml(pegawai.nip || "-")}</strong>
                </div>
                <div>
                    <span>Jabatan</span>
                    <strong>${gajiEscapeHtml(pegawai.nama_jabatan || "-")}</strong>
                </div>
                <div>
                    <span>Profesi</span>
                    <strong>${gajiEscapeHtml(pegawai.nama_profesi || "-")}</strong>
                </div>
                <div>
                    <span>Ruangan</span>
                    <strong>${gajiEscapeHtml(pegawai.ruangan_nama || "-")}</strong>
                </div>
                <div>
                    <span>Periode Gaji</span>
                    <strong>${gajiEscapeHtml(periode.nama_periode || "-")}</strong>
                </div>
                <div>
                    <span>Tanggal Periode</span>
                    <strong>
                        ${tanggal(periode.tanggal_mulai)}
                        s/d
                        ${tanggal(periode.tanggal_selesai)}
                    </strong>
                </div>
                <div>
                    <span>Status</span>
                    <strong>${gajiEscapeHtml(pengajuan.status || "-")}</strong>
                </div>
            </div>

            <!-- REKAP PRESENSI -->
            <h4 class="slip-subjudul">Rekap Presensi</h4>

            <div class="slip-presensi-grid">
                <div>
                    <span>Jadwal</span>
                    <strong>${gajiFormatAngka(presensi.jumlah_jadwal)}</strong>
                </div>
                <div>
                    <span>Hadir</span>
                    <strong>${gajiFormatAngka(presensi.jumlah_hadir)}</strong>
                </div>
                <div>
                    <span>Izin</span>
                    <strong>${gajiFormatAngka(presensi.jumlah_izin)}</strong>
                </div>
                <div>
                    <span>Sakit</span>
                    <strong>${gajiFormatAngka(presensi.jumlah_sakit)}</strong>
                </div>
                <div>
                    <span>Cuti</span>
                    <strong>${gajiFormatAngka(presensi.jumlah_cuti)}</strong>
                </div>
                <div>
                    <span>Alpa</span>
                    <strong>${gajiFormatAngka(presensi.jumlah_alpa)}</strong>
                </div>
                <div>
                    <span>Terlambat &lt; 1 menit</span>
                    <strong>${gajiFormatAngka(presensi.terlambat_kurang_1_menit)}</strong>
                </div>
                <div>
                    <span>Terlambat 1–15 menit</span>
                    <strong>${gajiFormatAngka(presensi.terlambat_1_sampai_15_menit)}</strong>
                </div>
                <div>
                    <span>Terlambat &gt; 15 menit</span>
                    <strong>${gajiFormatAngka(presensi.terlambat_lebih_15_menit)}</strong>
                </div>
            </div>

            <!-- RINCIAN KOMPONEN: SATU TABEL -->
            <h4 class="slip-subjudul">Rincian Komponen Gaji</h4>

            ${renderTabelKomponen()}

            <!-- RINGKASAN TOTAL: DUA GRUP -->
<div class="slip-gaji-total">

    <div class="slip-gaji-ringkasan-grid">

        <!-- KIRI: PENERIMAAN -->
        <div class="slip-gaji-ringkasan-grup">
            <h4>Penerimaan</h4>

            <div>
                <span>Penerimaan Sebelum Potongan</span>
                <strong>${uang(ringkasan.total_penerimaan_sebelum_potongan)}</strong>
            </div>

            <div>
                <span>Total Penerimaan</span>
                <strong>${uang(ringkasan.total_penerimaan)}</strong>
            </div>
        </div>

        <!-- KANAN: POTONGAN -->
        <div class="slip-gaji-ringkasan-grup">
            <h4>Potongan</h4>

            <div>
                <span>Potongan Keterlambatan</span>
                <strong>${uang(ringkasan.total_potongan_terlambat)}</strong>
            </div>

            <div>
                <span>Total Potongan</span>
                <strong>${uang(ringkasan.total_potongan)}</strong>
            </div>

            <div>
                <span>PPh 21</span>
                <strong>${uang(ringkasan.pph21)}</strong>
            </div>
        </div>

    </div>

    <!-- GAJI BERSIH -->
    <div class="slip-gaji-bersih">
        <span>Gaji Bersih</span>
        <strong>${uang(ringkasan.gaji_bersih)}</strong>
    </div>

</div>

        </div>
    `;
}
// ============================================================
// TUTUP MODAL SLIP
// ============================================================

function tutupPopupDetailPengajuanGaji() {
    gajiEl("popupDetailPengajuanGaji")?.classList.add("hidden");
}

async function bukaDetailPengajuanGaji(pegawaiId) {
    if (!periodeGajiAktif) {
        gajiTampilkanPesan("Pilih periode terlebih dahulu.", "warning");
        return;
    }

    modePopupPengajuan = "DETAIL";

    gajiSetValue("pengajuanGajiId", "");
    gajiSetValue("pengajuanPegawaiId", pegawaiId);

    gajiSetText("judulPopupPengajuanGaji", "Rincian Gaji Pegawai");
    gajiSetText("subjudulPopupPengajuanGaji", "Rincian komponen gaji pegawai.");

    gajiSetText("infoPeriodeGaji", periodeGajiAktif.nama_periode || "-");
    gajiSetText(
        "infoRentangPresensi",
        `${periodeGajiAktif.tanggal_mulai || "-"} s/d ${periodeGajiAktif.tanggal_selesai || "-"}`
    );

    await muatPilihanPegawaiModal();

    gajiSetValue("pilihPegawaiPengajuan", pegawaiId);
    await muatKomponenGajiPegawai(pegawaiId);

    // Detail hanya baca; sembunyikan tombol pengajuan/update.
    gajiEl("btnSimpanPengajuanGaji")?.classList.add("hidden");
    gajiEl("btnUpdatePengajuanGaji")?.classList.add("hidden");

    tampilkanPopupPengajuan();
}

async function bukaEditPengajuanGaji(pegawaiId, pengajuanId) {
    gajiTampilkanPesan(
        "Fungsi edit pengajuan belum dapat disambungkan: API transaksi pengajuan gaji belum tersedia.",
        "warning"
    );
}

async function hapusPengajuanGaji(pengajuanId) {
    if (!pengajuanId) {
        gajiTampilkanPesan(
            "ID transaksi pengajuan tidak tersedia. Belum ada API transaksi untuk menghapus pengajuan.",
            "warning"
        );
        return;
    }

    gajiTampilkanPesan(
        "API penghapusan transaksi pengajuan gaji belum tersedia.",
        "warning"
    );
}


// ============================================================
// SIMPAN PENGAJUAN GAJI PER PERIODE
// Menggunakan hasil hitung yang sudah ada; tidak menghitung ulang.
// ============================================================

let sedangSimpanPengajuanGaji = false;

async function simpanPengajuanGaji() {
    // Cegah double-click
    if (sedangSimpanPengajuanGaji) return;

    const tombol = gajiEl("btnSimpanPengajuanGaji");

    const periodeId =
        periodeGajiAktif?.hr_periode_gaji_id ||
        gajiEl("filterPeriodeGaji")?.value;

    const pegawaiId =
        pegawaiGajiAktif?.pegawai_id ||
        gajiEl("pengajuanPegawaiId")?.value;

    // Validasi periode dan pegawai
    if (!periodeId || !pegawaiId) {
        gajiTampilkanPesan(
            "Pilih periode gaji dan pegawai terlebih dahulu.",
            "warning"
        );
        return;
    }

    // Validasi rincian komponen
    if (!Array.isArray(rincianGajiAktif) || rincianGajiAktif.length === 0) {
        gajiTampilkanPesan(
            "Rincian komponen gaji belum tersedia.",
            "warning"
        );
        return;
    }

    // Bentuk detail dari hasil perhitungan yang sudah tersedia.
    // Tidak menjalankan perhitungan gaji ulang.
    const detail = rincianGajiAktif
        .filter(item => item.hr_komponen_gaji_id)
        .map(item => ({
            hr_komponen_gaji_id: Number(item.hr_komponen_gaji_id),
            qty: Number(item.jumlah_hari || 1),
            nominal: Number(
                item.nominal_final ??
                item.nominal ??
                item.nominal_bruto ??
                item.nilai ??
                0
            )
        }));

    if (detail.length === 0) {
        gajiTampilkanPesan(
            "Komponen gaji tidak memiliki ID yang valid.",
            "warning"
        );
        return;
    }

    // Ambil TOTAL BRUTO dari nilai yang sudah ditampilkan di modal.
    // Sumbernya detailTotalBruto, bukan detailTotalPenerimaan.
    const teksTotalBruto =
        gajiEl("detailTotalBruto")?.textContent || "0";

    const totalPenerimaanSebelumPotongan =
        gajiParseAngkaIndonesia(
            teksTotalBruto.replace(/[^\d.,-]/g, "")
        );

    // Ambil potongan keterlambatan dari tampilan modal.
    const teksPotonganTerlambat =
        gajiEl("detailPotonganTerlambat")?.textContent || "0";

    const totalPotonganTerlambat =
        gajiParseAngkaIndonesia(
            teksPotonganTerlambat.replace(/[^\d.,-]/g, "")
        );

    // Payload untuk API transaksi pengajuan gaji
    const payload = {
        hr_periode_gaji_id: Number(periodeId),
        pegawai_id: Number(pegawaiId),

        total_penerimaan_sebelum_potongan:
            totalPenerimaanSebelumPotongan,

        total_potongan_terlambat: totalPotonganTerlambat,
        pph21: 0,
        detail
    };

    // Kunci proses sebelum konfirmasi untuk mencegah klik berulang.
    sedangSimpanPengajuanGaji = true;
    gajiSetLoading(tombol, true, "Menyimpan...");

    try {
        const konfirmasi = await gajiKonfirmasi(
            "Simpan pengajuan gaji pegawai ini?"
        );

        if (!konfirmasi) return;

        if (typeof Swal !== "undefined") {
            Swal.fire({
                title: "Menyimpan pengajuan gaji...",
                allowOutsideClick: false,
                allowEscapeKey: false,
                didOpen: () => Swal.showLoading()
            });
        }

        await gajiRequest(`${API_PENGAJUAN_GAJI}/simpan`, {
            method: "POST",
            body: JSON.stringify(payload)
        });

        if (typeof Swal !== "undefined") {
            Swal.close();
        }

        await gajiTampilkanPesan(
            "Pengajuan gaji berhasil disimpan.",
            "success"
        );

        tutupPopupPengajuan();

    } catch (error) {
        if (typeof Swal !== "undefined") {
            Swal.close();
        }

        console.error("Gagal menyimpan pengajuan gaji:", error);

        gajiTampilkanPesan(
            error.message ||
                "Terjadi kesalahan saat menyimpan pengajuan gaji.",
            "error"
        );

    } finally {
        sedangSimpanPengajuanGaji = false;
        gajiSetLoading(tombol, false);
    }
}

async function updatePengajuanGaji() {
    gajiTampilkanPesan(
        "Belum bisa memperbarui pengajuan per periode. Backend perlu endpoint transaksi/slip gaji terlebih dahulu.",
        "warning"
    );
}


// ============================================================
// POPUP OPEN / CLOSE
// ============================================================

function tampilkanPopupPengajuan() {
    gajiEl("popupPengajuanGaji")?.classList.remove("hidden");
}

function tutupPopupPengajuan() {
    gajiEl("popupPengajuanGaji")?.classList.add("hidden");

    gajiEl("btnSimpanPengajuanGaji")?.classList.remove("hidden");

    // Tombol update hanya ditampilkan untuk mode edit dan izin edit.
    if (modePopupPengajuan !== "EDIT") {
        gajiEl("btnUpdatePengajuanGaji")?.classList.add("hidden");
    }
}

function gajiFormatAngkaIndonesia(value) {
    return Number(value || 0).toLocaleString("id-ID", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

function gajiParseAngkaIndonesia(value) {
    const angka = String(value || "")
        .trim()
        .replace(/\./g, "")
        .replace(",", ".");

    return Number(angka) || 0;
}

function formatJenisKelamin(value) {
    const jk = String(value || "").trim().toUpperCase();

    if (jk === "L") return "Laki-Laki";
    if (jk === "P") return "Perempuan";

    return value || "-";
}

