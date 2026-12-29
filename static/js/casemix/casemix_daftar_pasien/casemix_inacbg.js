
/* ============================================================
   CASEMIX - INA-CBG
   DSmartHealth
   UI ONLY - BELUM TERHUBUNG API / DATABASE
============================================================ */

const CASEMIX_INACBG = {
    modalId: "casemixInacbgModal",
    activeData: null,
    previousOverflow: "",
    escHandler: null
};

/* ============================================================
   MASTER KOMPONEN BIAYA
   18 KOMPONEN TARIF_RS
============================================================ */

const INACBG_KOMPONEN_BIAYA = [
    "Prosedur Non Bedah",
    "Prosedur Bedah",
    "Konsultasi",
    "Tenaga Ahli",
    "Keperawatan",
    "Penunjang",
    "Radiologi",
    "Laboratorium",
    "Pelayanan Darah",
    "Rehabilitasi",
    "Kamar / Akomodasi",
    "Rawat Intensif",
    "Obat",
    "Obat Kronis",
    "Obat Kemoterapi",
    "Alat Kesehatan",
    "BMHP",
    "Sewa Alat"
];

/* ============================================================
   HELPER
============================================================ */

function escapeHtmlInacbg(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function formatRupiahInacbg(value) {
    if (value === null || value === undefined || value === "") {
        return "Rp —";
    }

    return "Rp " + Number(value).toLocaleString("id-ID");
}

function placeholderInacbg(label = "Belum tersedia") {
    return `
        <span class="casemix-inacbg-empty">
            ${escapeHtmlInacbg(label)}
        </span>
    `;
}

/* ============================================================
   RENDER INPUT FIELD
============================================================ */

function renderFieldInacbg({
    label,
    id,
    type = "text",
    placeholder = "",
    required = false,
    readonly = false,
    options = false
}) {
    const requiredMark = required
        ? `<span class="required-mark">*</span>`
        : "";

    let control = "";

    if (options) {
        const optionHtml = Array.isArray(options)
            ? options.map(item => `
                <option value="${escapeHtmlInacbg(item.value)}">
                    ${escapeHtmlInacbg(item.label)}
                </option>
            `).join("")
            : "";

        control = `
            <select id="${id}" name="${id}">
                <option value="">Pilih...</option>
                ${optionHtml}
            </select>
        `;
    } else {
        control = `
            <input
                type="${type}"
                id="${id}"
                name="${id}"
                placeholder="${escapeHtmlInacbg(placeholder)}"
                ${required ? "required" : ""}
                ${readonly ? "readonly" : ""}
            >
        `;
    }

    return `
        <div class="casemix-inacbg-field">
            <label for="${id}">
                ${label} ${requiredMark}
            </label>
            ${control}
        </div>
    `;
}

/* ============================================================
   RENDER PANEL HEADING
============================================================ */

function headingPanelInacbg(icon, title, subtitle = "") {
    return `
        <div class="casemix-inacbg-panel-heading">
            <span class="panel-icon">${icon}</span>

            <div class="panel-heading-text">
                <h4>${title}</h4>
                ${subtitle
                    ? `<small>${subtitle}</small>`
                    : ""}
            </div>
        </div>
    `;
}

/* ============================================================
   HEADER IDENTITAS PASIEN
============================================================ */

function renderIdentitasInacbg() {
    return `
        <section class="casemix-inacbg-patient">

            <div class="casemix-inacbg-patient-main">

                <div class="casemix-inacbg-avatar">
                    <span>●</span>
                </div>

                <div class="patient-identity">
                    <h3>-</h3>
                    <p>RM: -</p>
                </div>

            </div>

            <div class="casemix-inacbg-patient-info">
                <span>Nomor Kunjungan</span>
                <strong>-</strong>
            </div>

            <div class="casemix-inacbg-patient-info">
                <span>Jenis Kunjungan</span>
                <strong>-</strong>
            </div>

            <div class="casemix-inacbg-patient-info">
                <span>Tanggal Masuk</span>
                <strong>-</strong>
            </div>

            <div class="casemix-inacbg-patient-info">
                <span>Tanggal Pulang</span>
                <strong>-</strong>
            </div>

            <div class="casemix-inacbg-patient-service">
                INA-CBG
            </div>

            <div class="casemix-inacbg-patient-secondary">

                <div>
                    <span>Dokter DPJP</span>
                    <strong>-</strong>
                </div>

                <div>
                    <span>Penjamin</span>
                    <strong>-</strong>
                </div>

                <div class="casemix-inacbg-field">
                    <label for="inacbg-nomor-asuransi">Nomor Peserta</label>
                    <input
                        type="text"
                        id="inacbg-nomor-asuransi"
                        name="nomor_asuransi"
                        placeholder="Masukkan nomor peserta"
                    >
                </div>

                <div class="casemix-inacbg-field">
                    <label for="inacbg-nomor-sep">Nomor SEP</label>
                    <input
                        type="text"
                        id="inacbg-nomor-sep"
                        name="nomor_sep"
                        placeholder="Masukkan nomor SEP"
                    >
                </div>

            </div>

        </section>
    `;
}

/* ============================================================
   PROGRESS TAHAP KLAIM
============================================================ */

function renderProgressInacbg() {
    const tahapan = [
        ["1", "iDRG"],
        ["2", "INA-CBG"],
        ["3", "Finalisasi"],
        ["4", "Kirim Klaim"]
    ];

    return `
        <section class="casemix-inacbg-progress">

            ${tahapan.map((item, index) => `
                <div class="casemix-inacbg-progress-item">

                    <div class="progress-number">
                        ${item[0]}
                    </div>

                    <span>${item[1]}</span>

                </div>

                ${index < tahapan.length - 1
                    ? `<div class="progress-line"></div>`
                    : ""}

            `).join("")}

        </section>
    `;
}

/* ============================================================
   TAB NAVIGATION
============================================================ */

function renderTabsInacbg() {
    const tabs = [
        ["data", "▤", "Data Klaim"],
        ["history", "◷", "Riwayat Klaim"],
        ["log", "▧", "Log Web Service"],
        ["attachment", "📎", "Attachment"],
        ["print", "▣", "Hasil Cetak"]
    ];

    return `
        <nav class="casemix-inacbg-tabs">

            ${tabs.map((tab, index) => `
                <button
                    type="button"
                    class="casemix-inacbg-tab ${index === 0 ? "active" : ""}"
                    data-inacbg-tab="${tab[0]}">

                    <span>${tab[1]}</span>
                    ${tab[2]}

                </button>
            `).join("")}

        </nav>
    `;
}

/* ============================================================
   A. INFORMASI ADMINISTRASI KLAIM
============================================================ */

function renderAdministrasiInacbg() {
    return `
        <section class="casemix-inacbg-panel">

            ${headingPanelInacbg(
                "▤",
                "A. Informasi Administrasi Klaim"
            )}

            <div class="casemix-inacbg-panel-body">

                <div class="casemix-inacbg-form-grid">

                    ${renderFieldInacbg({
                        label: "Kelas Hak",
                        id: "inacbg-kelas-hak",
                        required: true,
                        options: true
                    })}

                    ${renderFieldInacbg({
                        label: "Kelas Rawat",
                        id: "inacbg-kelas-rawat",
                        required: true,
                        options: true
                    })}

                    ${renderFieldInacbg({
                        label: "Umur",
                        id: "inacbg-umur",
                        placeholder: "Umur pasien"
                    })}

                    ${renderFieldInacbg({
                        label: "Cara Masuk",
                        id: "inacbg-cara-masuk",
                        required: true,
                        options: true
                    })}

                    ${renderFieldInacbg({
                        label: "LOS (Hari)",
                        id: "inacbg-los",
                        type: "number",
                        required: true
                    })}

                    ${renderFieldInacbg({
                        label: "Berat Lahir (gram)",
                        id: "inacbg-berat-lahir",
                        type: "number"
                    })}

                    ${renderFieldInacbg({
                        label: "Cara Pulang",
                        id: "inacbg-cara-pulang",
                        required: true,
                        options: true
                    })}

                    ${renderFieldInacbg({
                        label: "Jenis Tarif",
                        id: "inacbg-jenis-tarif",
                        required: true,
                        options: true
                    })}

                    ${renderFieldInacbg({
                        label: "Pasien TB",
                        id: "inacbg-pasien-tb",
                        options: true
                    })}

                </div>

            </div>

        </section>
    `;
}

/* ============================================================
   B. INFORMASI KLINIS TAMBAHAN
============================================================ */
// ============================================================
// PILIH SOAP UNTUK SUMBER TEKANAN DARAH
// ============================================================

async function bukaPilihSoapTekananDarah() {
    const kunjunganId = CASEMIX_INACBG.activeData?.kunjungan_id;

    if (!kunjunganId) {
        Swal.fire({
            icon: "warning",
            title: "Perhatian",
            text: "ID kunjungan tidak ditemukan."
        });
        return;
    }

    try {
        const response = await fetch(`/api/soap/list/${kunjunganId}`, {
            method: "GET",
            headers: {
                "Accept": "application/json",
                "X-Requested-With": "XMLHttpRequest"
            }
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const data = await response.json();

        if (!Array.isArray(data)) {
            throw new Error(data.msg || "Format data SOAP tidak valid.");
        }

        // Hanya SOAP yang memiliki nilai tekanan darah
        const daftarSoap = data.filter(soap =>
            soap.fisik &&
            soap.fisik.td_sistolik !== null &&
            soap.fisik.td_sistolik !== undefined &&
            soap.fisik.td_diastolik !== null &&
            soap.fisik.td_diastolik !== undefined
        );

        if (!daftarSoap.length) {
            Swal.fire({
                icon: "info",
                title: "Data Tidak Ditemukan",
                text: "Belum ada data tekanan darah pada SOAP kunjungan ini.",
                confirmButtonText: "Mengerti",
                confirmButtonColor: "#0b7895"
            });
            return;
        }

        tampilkanModalPilihSoapTekananDarah(daftarSoap);

    } catch (error) {
        console.error("[CASEMIX SOAP]", error);

        Swal.fire({
            icon: "error",
            title: "Gagal Mengambil Data",
            text: error.message || "Terjadi kesalahan saat mengambil data SOAP.",
            confirmButtonText: "Tutup",
            confirmButtonColor: "#dc3545"
        });
    }
}


// ============================================================
// MODAL PILIH SOAP TEKANAN DARAH
// ============================================================

function tampilkanModalPilihSoapTekananDarah(daftarSoap) {

    document.getElementById("modalPilihSoapTekananDarah")?.remove();

    const escapeHtml = value => String(value ?? "-").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);

    const modal = document.createElement("div");
    modal.id = "modalPilihSoapTekananDarah";
    modal.className = "casemix-soap-picker-overlay";

    modal.innerHTML = `
        <div class="casemix-soap-picker">

            <div class="casemix-soap-picker-header">
                <div>
                    <h3>Pilih Tekanan Darah dari SOAP</h3>
                    <small>Pilih salah satu catatan pemeriksaan pasien</small>
                </div>

                <button type="button" class="soap-picker-close">&times;</button>
            </div>

            <div class="casemix-soap-picker-body">

                <div class="casemix-soap-picker-info">
                    Ditemukan ${daftarSoap.length} catatan SOAP dengan data tekanan darah.
                </div>

                <div class="casemix-soap-picker-list">

                    ${daftarSoap.map((soap, index) => `
                        <div class="casemix-soap-picker-item">

                            <div class="soap-picker-item-top">
                                <div>
                                    <strong>${escapeHtml(soap.ruangan)}</strong>
                                    <span>${escapeHtml(soap.profesi || "Petugas")} - ${escapeHtml(soap.nama_ppa || "Tidak diketahui")}</span>
                                </div>

                                <span class="soap-picker-date">
                                    ${escapeHtml(soap.tanggal)}
                                </span>
                            </div>

                            <div class="soap-picker-vitals">
                                <div>
                                    <small>TD Sistolik</small>
                                    <strong>${escapeHtml(soap.fisik.td_sistolik)} mmHg</strong>
                                </div>

                                <div>
                                    <small>TD Diastolik</small>
                                    <strong>${escapeHtml(soap.fisik.td_diastolik)} mmHg</strong>
                                </div>
                            </div>

                            <div class="soap-picker-footer">
                                <span>${escapeHtml(soap.anamnesa || "Tidak ada anamnesa")}</span>

                                <button
                                    type="button"
                                    class="soap-picker-select"
                                    data-soap-index="${index}">
                                    Pilih Tekanan Darah
                                </button>
                            </div>

                        </div>
                    `).join("")}

                </div>

            </div>
        </div>
    `;

    document.body.appendChild(modal);

    modal.querySelector(".soap-picker-close").addEventListener("click", () => {
        modal.remove();
    });

    modal.addEventListener("click", event => {
        if (event.target === modal) {
            modal.remove();
        }
    });

    modal.querySelectorAll(".soap-picker-select").forEach(button => {
        button.addEventListener("click", () => {

            const index = Number(button.dataset.soapIndex);
            const soap = daftarSoap[index];

            if (!soap) return;

            const modalCasemix = document.getElementById(
                CASEMIX_INACBG.modalId
            );

            const sistolik = modalCasemix?.querySelector(
                "#inacbg-td-sistolik"
            );

            const diastolik = modalCasemix?.querySelector(
                "#inacbg-td-diastolik"
            );

            if (!sistolik || !diastolik) {
                alert("Kolom tekanan darah tidak ditemukan.");
                return;
            }

            // Isi kedua kolom sekaligus
            sistolik.value = soap.fisik.td_sistolik;
            diastolik.value = soap.fisik.td_diastolik;

            sistolik.dispatchEvent(new Event("input", { bubbles: true }));
            diastolik.dispatchEvent(new Event("input", { bubbles: true }));

            modal.remove();
        });
    });
}


function renderKlinisTambahanInacbg() {
    return `
        <section class="casemix-inacbg-panel">

            ${headingPanelInacbg(
                "♧",
                "B. Informasi Klinis Tambahan"
            )}

            <div class="casemix-inacbg-panel-body">

                <div class="casemix-inacbg-form-grid">

                    <div class="casemix-inacbg-td-group">

                        ${renderFieldInacbg({
                            label: "TD Sistolik (mmHg)",
                            id: "inacbg-td-sistolik",
                            type: "number"
                        })}
                    
                        ${renderFieldInacbg({
                            label: "TD Diastolik (mmHg)",
                            id: "inacbg-td-diastolik",
                            type: "number"
                        })}
                    
                        <button
                            type="button"
                            id="btnPilihSoapTekananDarah"
                            class="casemix-inacbg-btn-secondary casemix-inacbg-btn-pencil"
                            title="Pilih tekanan darah dari SOAP">
                            <img
                                src="/static/icons/pencil.png"
                                alt="Pilih SOAP">
                        </button>
                    
                    </div>
                    
                    ${renderFieldInacbg({
                        label: "ADL Sub Acute",
                        id: "inacbg-adl-sub-acute",
                        options: true
                    })}
                
                    ${renderFieldInacbg({
                        label: "ADL Chronic",
                        id: "inacbg-adl-chronic",
                        options: true
                    })}
                
                </div>

            </div>

        </section>
    `;
}

/* ============================================================
   C. PERAWATAN INTENSIF
============================================================ */

function renderPerawatanIntensifInacbg() {
    return `
        <section class="casemix-inacbg-panel">

            ${headingPanelInacbg(
                "▣",
                "C. Perawatan Intensif (ICU/ICCU)"
            )}

            <div class="casemix-inacbg-panel-body">

                <div class="casemix-inacbg-switch-row">

                    <label for="inacbg-perawatan-icu">
                        Perawatan ICU
                    </label>

                    <input
                        type="checkbox"
                        id="inacbg-perawatan-icu"
                        class="casemix-inacbg-switch"
                    >

                </div>

                <div class="casemix-inacbg-form-grid">

                    ${renderFieldInacbg({
                        label: "Lama Rawat ICU (Hari)",
                        id: "inacbg-lama-rawat-icu",
                        type: "number"
                    })}

                    <div class="casemix-inacbg-switch-row">
                        <label for="inacbg-ventilator">
                            Penggunaan Ventilator
                        </label>

                        <input
                            type="checkbox"
                            id="inacbg-ventilator"
                            class="casemix-inacbg-switch"
                        >
                    </div>

                    ${renderFieldInacbg({
                        label: "Mulai Ventilator",
                        id: "inacbg-ventilator-mulai",
                        type: "datetime-local"
                    })}

                    ${renderFieldInacbg({
                        label: "Selesai Ventilator",
                        id: "inacbg-ventilator-selesai",
                        type: "datetime-local"
                    })}

                </div>

            </div>

        </section>
    `;
}

/* ============================================================
   D. INFORMASI NAIK KELAS
============================================================ */

function renderNaikKelasInacbg() {
    return `
        <section class="casemix-inacbg-panel">

            ${headingPanelInacbg(
                "⇧",
                "D. Informasi Naik Kelas"
            )}

            <div class="casemix-inacbg-panel-body">

                <div class="casemix-inacbg-switch-row">

                    <label for="inacbg-naik-kelas">
                        Naik Kelas
                    </label>

                    <input
                        type="checkbox"
                        id="inacbg-naik-kelas"
                        class="casemix-inacbg-switch"
                    >

                </div>

                <div class="casemix-inacbg-form-grid">

                    ${renderFieldInacbg({
                        label: "Kelas Tujuan",
                        id: "inacbg-kelas-tujuan",
                        options: true
                    })}

                    ${renderFieldInacbg({
                        label: "Lama Rawat Naik Kelas (Hari)",
                        id: "inacbg-lama-naik-kelas",
                        type: "number"
                    })}

                    ${renderFieldInacbg({
                        label: "Penanggung Biaya",
                        id: "inacbg-penanggung-biaya",
                        options: true
                    })}

                    ${renderFieldInacbg({
                        label: "Persentase Tambahan (%)",
                        id: "inacbg-persentase-tambahan",
                        type: "number"
                    })}

                </div>

            </div>

        </section>
    `;
}

/* ============================================================
   E. INFORMASI PERSALINAN DAN BAYI
============================================================ */

function renderPersalinanInacbg() {
    return `
        <section class="casemix-inacbg-panel">

            <div class="casemix-inacbg-panel-heading">
                <span class="panel-icon">♙</span>
                <div class="panel-heading-text">
                    <h4>E. Informasi Persalinan & Bayi</h4>
                </div>
                <input
                    type="checkbox"
                    id="inacbg-persalinan-aktif"
                    class="casemix-inacbg-switch"
                >
            </div>

            <div class="casemix-inacbg-panel-body">
                <div class="casemix-inacbg-form-grid">

                    ${renderFieldInacbg({
                        label: "Usia Kehamilan (Minggu)",
                        id: "inacbg-usia-kehamilan",
                        type: "number"
                    })}

                    ${renderFieldInacbg({
                        label: "Gravida",
                        id: "inacbg-gravida",
                        type: "number"
                    })}

                    ${renderFieldInacbg({
                        label: "Partus",
                        id: "inacbg-partus",
                        type: "number"
                    })}

                    ${renderFieldInacbg({
                        label: "Abortus",
                        id: "inacbg-abortus",
                        type: "number"
                    })}

                    ${renderFieldInacbg({
                        label: "Onset Kontraksi",
                        id: "inacbg-onset-kontraksi",
                        options: [
                            { value: "spontan", label: "Spontan" },
                            { value: "induksi", label: "Induksi" },
                            { value: "non_spontan_non_induksi", label: "Non Spontan Non Induksi" }
                        ]
                    })}

                    ${renderFieldInacbg({
                        label: "Metode Persalinan",
                        id: "inacbg-metode-persalinan",
                        options: [
                            { value: "vaginal", label: "Vaginal" },
                            { value: "sc", label: "Sectio Caesarea (SC)" }
                        ]
                    })}

                    ${renderFieldInacbg({
                        label: "Tanggal & Jam Persalinan",
                        id: "inacbg-delivery-dttm",
                        type: "datetime-local"
                    })}

                    ${renderFieldInacbg({
                        label: "Letak Janin",
                        id: "inacbg-letak-janin",
                        options: [
                            { value: "kepala", label: "Kepala" },
                            { value: "sungsang", label: "Sungsang" },
                            { value: "lintang", label: "Lintang" }
                        ]
                    })}

                    ${renderFieldInacbg({
                        label: "Kondisi Bayi",
                        id: "inacbg-kondisi-bayi",
                        options: [
                            { value: "livebirth", label: "Live Birth" },
                            { value: "stillbirth", label: "Still Birth" }
                        ]
                    })}

                    ${renderFieldInacbg({
                        label: "Bantuan Manual",
                        id: "inacbg-use-manual",
                        options: [
                            { value: "0", label: "Tidak" },
                            { value: "1", label: "Ya" }
                        ]
                    })}

                    ${renderFieldInacbg({
                        label: "Penggunaan Forcep",
                        id: "inacbg-use-forcep",
                        options: [
                            { value: "0", label: "Tidak" },
                            { value: "1", label: "Ya" }
                        ]
                    })}

                    ${renderFieldInacbg({
                        label: "Penggunaan Vacuum",
                        id: "inacbg-use-vacuum",
                        options: [
                            { value: "0", label: "Tidak" },
                            { value: "1", label: "Ya" }
                        ]
                    })}

                    ${renderFieldInacbg({
                        label: "Appearance - Menit 1",
                        id: "inacbg-apgar-1-appearance",
                        type: "number"
                    })}

                    ${renderFieldInacbg({
                        label: "Pulse - Menit 1",
                        id: "inacbg-apgar-1-pulse",
                        type: "number"
                    })}

                    ${renderFieldInacbg({
                        label: "Grimace - Menit 1",
                        id: "inacbg-apgar-1-grimace",
                        type: "number"
                    })}

                    ${renderFieldInacbg({
                        label: "Activity - Menit 1",
                        id: "inacbg-apgar-1-activity",
                        type: "number"
                    })}

                    ${renderFieldInacbg({
                        label: "Respiration - Menit 1",
                        id: "inacbg-apgar-1-respiration",
                        type: "number"
                    })}

                    ${renderFieldInacbg({
                        label: "Appearance - Menit 5",
                        id: "inacbg-apgar-5-appearance",
                        type: "number"
                    })}

                    ${renderFieldInacbg({
                        label: "Pulse - Menit 5",
                        id: "inacbg-apgar-5-pulse",
                        type: "number"
                    })}

                    ${renderFieldInacbg({
                        label: "Grimace - Menit 5",
                        id: "inacbg-apgar-5-grimace",
                        type: "number"
                    })}

                    ${renderFieldInacbg({
                        label: "Activity - Menit 5",
                        id: "inacbg-apgar-5-activity",
                        type: "number"
                    })}

                    ${renderFieldInacbg({
                        label: "Respiration - Menit 5",
                        id: "inacbg-apgar-5-respiration",
                        type: "number"
                    })}

                    ${renderFieldInacbg({
                        label: "SHK Spesimen Diambil",
                        id: "inacbg-shk-ambil",
                        options: [
                            { value: "ya", label: "Ya" },
                            { value: "tidak", label: "Tidak" }
                        ]
                    })}

                    ${renderFieldInacbg({
                        label: "Lokasi Pengambilan SHK",
                        id: "inacbg-shk-lokasi",
                        options: [
                            { value: "tumit", label: "Tumit" },
                            { value: "vena", label: "Vena" }
                        ]
                    })}

                    ${renderFieldInacbg({
                        label: "Alasan SHK Tidak Diambil",
                        id: "inacbg-shk-alasan",
                        options: [
                            { value: "tidak-dapat", label: "Tidak Dapat" },
                            { value: "akses-sulit", label: "Akses Sulit" }
                        ]
                    })}

                    ${renderFieldInacbg({
                        label: "Tanggal & Jam Pengambilan SHK",
                        id: "inacbg-shk-dttm",
                        type: "datetime-local"
                    })}

                </div>
            </div>
        </section>
    `;
}

/* ============================================================
   F. PARAMETER KHUSUS LAINNYA
============================================================ */
function renderParameterKhususInacbg() {
    
    return `
        <section class="casemix-inacbg-panel">

            ${headingPanelInacbg(
                "▦",
                "F. Parameter Khusus Lainnya"
            )}

            <div class="casemix-inacbg-panel-body">

                <div class="casemix-inacbg-form-grid">

                    ${renderFieldInacbg({
                        label: "Jumlah Kantong Darah",
                        id: "inacbg-kantong-darah",
                        type: "number",
                        placeholder: "Jumlah kantong darah"
                    })}

                    ${renderFieldInacbg({
                        label: "Pemberian Alteplase",
                        id: "inacbg-alteplase",
                        options: true
                    })}

                    ${renderFieldInacbg({
                        label: "Jenis Identitas No. Kartu",
                        id: "inacbg-jenis-identitas",
                        options: true
                    })}

                    ${renderFieldInacbg({
                        label: "Status Bayi Baru Lahir",
                        id: "inacbg-status-bayi",
                        options: true
                    })}

                    ${renderFieldInacbg({
                        label: "Tarif Poli Eksekutif",
                        id: "inacbg-tarif-poli-eksekutif",
                        type: "number",
                        placeholder: "Masukkan tarif"
                    })}

                    ${renderFieldInacbg({
                        label: "COB (Coordination of Benefit)",
                        id: "inacbg-cob",
                        options: [ { value: "#", label: "Tidak Menggunakan COB" }]
                    })}

                </div>

                <div class="casemix-inacbg-sitb">

                    ${renderFieldInacbg({
                        label: "Nomor Register SITB",
                        id: "inacbg-nomor-sitb",
                        placeholder: "Nomor Register SITB"
                    })}

                    <button
                        type="button"
                        class="casemix-inacbg-btn-secondary"
                        id="inacbg-btn-verifikasi-sitb">
                        ✓ Verifikasi SITB
                    </button>

                </div>

            </div>

        </section>
    `;
}

/* ============================================================
   G. DATA KLINIS / CODING
============================================================ */

function renderDataKlinisInacbg() {
    return `
        <section class="casemix-inacbg-panel casemix-inacbg-coding-panel">

            ${headingPanelInacbg(
                "▤",
                "G. Data Klinis (Coding)"
            )}

            <div class="casemix-inacbg-panel-body">

                <div class="casemix-inacbg-subtabs">

                    <button
                        type="button"
                        class="active"
                        data-inacbg-coding-tab="diagnosis">
                        Diagnosis (ICD-10)
                    </button>

                    <button
                        type="button"
                        data-inacbg-coding-tab="prosedur">
                        Prosedur (ICD-9-CM)
                    </button>

                </div>

                <!-- TAB DIAGNOSIS -->
                <div
                    class="casemix-inacbg-coding-content"
                    data-inacbg-coding-content="diagnosis">

                    <div class="casemix-inacbg-table-wrapper">

                        <table class="casemix-inacbg-table">

                            <thead>
                                <tr>
                                    <th>#</th>
                                    <th>Kode ICD-10</th>
                                    <th>Nama Diagnosis</th>
                                    <th>Tipe</th>

                                </tr>
                            </thead>

                            <tbody id="inacbgDiagnosisBody">
                                <tr>
                                    <td colspan="4" class="empty-row">
                                        Memuat data diagnosis...
                                    </td>
                                </tr>
                            </tbody>

                        </table>

                    </div>

                    <div class="casemix-inacbg-coding-actions">

                        <button
                            type="button"
                            class="casemix-inacbg-btn-secondary"
                            disabled>
                            + Tambah Diagnosis
                        </button>

                        <button
                            type="button"
                            class="casemix-inacbg-btn-secondary"
                            disabled>
                            ⌕ Cari ICD-10
                        </button>

                    </div>

                </div>

                <!-- TAB PROSEDUR -->
                <div
                    class="casemix-inacbg-coding-content"
                    data-inacbg-coding-content="prosedur"
                    hidden>

                    <div class="casemix-inacbg-table-wrapper">

                        <table class="casemix-inacbg-table">

                            <thead>
                                <tr>
                                    <th>#</th>
                                    <th>Kode ICD-9-CM</th>
                                    <th>Nama Prosedur</th>
                                    <th>Tipe</th>
                                </tr>
                            </thead>

                            <tbody id="inacbgProsedurBody">
                                <tr>
                                    <td colspan="4" class="empty-row">
                                        Memuat data prosedur...
                                    </td>
                                </tr>
                            </tbody>

                        </table>

                    </div>

                    <div class="casemix-inacbg-coding-actions">

                        <button
                            type="button"
                            class="casemix-inacbg-btn-secondary"
                            disabled>
                            + Tambah Prosedur
                        </button>

                        <button
                            type="button"
                            class="casemix-inacbg-btn-secondary"
                            disabled>
                            ⌕ Cari ICD-9-CM
                        </button>

                    </div>

                </div>

            </div>

        </section>
    `;
}

/* ============================================================
   H. DOKUMEN PENDUKUNG
============================================================ */

function renderDokumenInacbg() {
    const daftar = [
        ["laboratorium", "Hasil Laboratorium"],
        ["radiologi", "Hasil Radiologi"],
        ["resume", "Resume Medis"],
        ["berkas", "Berkas Pendukung"],
        ["sep", "SEP"]
    ];

    return `
        <section class="casemix-inacbg-panel">

            ${headingPanelInacbg(
                "⌁",
                "H. Dokumen Pendukung"
            )}

            <div class="casemix-inacbg-panel-body">

                ${daftar.map(([key, nama]) => {
                    const bisaDilihat = [
                        "laboratorium",
                        "radiologi"
                    ].includes(key);

                    return `
                        <div class="casemix-inacbg-document-row">

                            <span class="document-status">●</span>

                            <strong>${nama}</strong>

                            <span class="casemix-inacbg-status">
                                ${bisaDilihat ? "Siap dilihat" : "Belum dimuat"}
                            </span>

                            <button
                                type="button"
                                ${bisaDilihat ? "" : "disabled"}
                                data-inacbg-document="${key}">
                                Lihat
                            </button>

                        </div>
                    `;
                }).join("")}

            </div>

        </section>
    `;
}

/* ============================================================
   I. RINCIAN BIAYA
   18 KOMPONEN TARIF_RS
============================================================ */
function renderRincianBiayaInacbg() {

    const kiri = INACBG_KOMPONEN_BIAYA.slice(0, 9);
    const kanan = INACBG_KOMPONEN_BIAYA.slice(9);

    const renderKolom = (items, startIndex) => `
        <div class="casemix-inacbg-cost-column">

            ${items.map((nama, index) => {
                const costIndex = startIndex + index;

                return `
                    <div class="casemix-inacbg-cost-row">

                        <span class="cost-number">
                            ${costIndex + 1}.
                        </span>

                        <label>
                            ${nama}
                        </label>

                        <div class="cost-input-wrap">
                            <span>Rp</span>

                            <input
                                type="text"
                                inputmode="numeric"
                                class="inacbg-cost-input"
                                data-cost-index="${costIndex}"
                                data-cost-id=""
                                data-cost-name="${nama}"
                                value="0"
                                aria-label="${nama}"
                            >
                        </div>

                    </div>
                `;
            }).join("")}

        </div>
    `;

    return `
        <section class="casemix-inacbg-panel casemix-inacbg-cost-panel">

            ${headingPanelInacbg(
                "▤",
                "I. Rincian Biaya Rumah Sakit",
                "Breakdown komponen tarif rumah sakit"
            )}
            
            <div
                class="inacbg-unmapped-indicator"
                id="inacbg-unmapped-indicator"
                hidden>
            
                <div class="inacbg-unmapped-info">
                    <span class="inacbg-unmapped-icon">!</span>
            
                    <div>
                        <strong>Ada tindakan belum di-mapping</strong>
                        <small id="inacbg-unmapped-count">
                            0 tindakan belum di-mapping
                        </small>
                    </div>
                </div>
            
                <button
                    type="button"
                    class="inacbg-unmapped-edit"
                    data-inacbg-open-mapping
                    title="Mapping tindakan">
                    ✎
                </button>
            
            </div>

            <div class="casemix-inacbg-panel-body">

                <div class="casemix-inacbg-cost-grid">

                    ${renderKolom(kiri, 0)}

                    ${renderKolom(kanan, 9)}

                </div>

                <div class="casemix-inacbg-total-cost">

                    <strong>Total Biaya Rumah Sakit</strong>

                    <strong id="inacbg-total-biaya">
                        Rp 0
                    </strong>

                </div>

            </div>

        </section>
    `;
}

async function loadRincianBiayaInacbg(kunjunganId) {

    const modal = document.getElementById(
        CASEMIX_INACBG.modalId
    );

    if (!modal || !kunjunganId) {
        console.error("Kunjungan ID tidak tersedia.");
        return;
    }

    console.log("GET RINCIAN BIAYA INA-CBG:", kunjunganId);

    try {

        const response = await fetch(
            `/api/casemix/inacbg/tindakan/${kunjunganId}`,
            {
                method: "GET",
                headers: {
                    "Accept": "application/json"
                }
            }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "Gagal mengambil rincian biaya."
            );
        }

        const data = result.data || {};
        const kelompok = data.kelompok || [];

        // NORMALISASI NAMA KELOMPOK
        const normalisasiNama = nama => String(nama || "")
            .toLowerCase()
            .replace(/[^a-z0-9]/g, "");

        // ALIAS NAMA KOMPONEN
        const aliasKelompok = {
            "alatkesehatan": "alkes",
            "alkes": "alkes"
        };

        const mapBiaya = new Map();

        kelompok.forEach(item => {

            const nama = normalisasiNama(
                item.kelompok_bpjs_nama
            );

            const key = aliasKelompok[nama] || nama;

            mapBiaya.set(
                key,
                {
                    id: item.kelompok_bpjs_id,
                    nama: item.kelompok_bpjs_nama,
                    total: Number(item.total_biaya || 0)
                }
            );

        });

        // ISI NILAI KOMPONEN UI
        const inputs = modal.querySelectorAll(
            ".inacbg-cost-input"
        );

        let totalBiaya = 0;

        inputs.forEach(input => {

            const namaUI = normalisasiNama(
                input.dataset.costName
            );

            const key = aliasKelompok[namaUI] || namaUI;

            const item = mapBiaya.get(key);

            const nominal = item
                ? item.total
                : 0;

            input.value = nominal.toLocaleString("id-ID");

            input.dataset.rawValue = nominal;

            input.dataset.costId = item
                ? item.id
                : "";

            totalBiaya += nominal;

        });

        // UPDATE TOTAL
        const totalElement = modal.querySelector(
            "#inacbg-total-biaya"
        );

        if (totalElement) {
            totalElement.textContent =
                "Rp " + totalBiaya.toLocaleString("id-ID");
        }

        // SIMPAN DATA UNTUK GROUPING
        CASEMIX_INACBG.rincianBiaya = {
            kunjungan_id: data.kunjungan_id,
            kelompok: kelompok,
            tindakan: data.tindakan || [],
            total_tindakan: Number(data.total_tindakan || 0),
            total_biaya_kelompok: Number(
                data.total_biaya_kelompok || 0
            ),
            total_belum_mapping: Number(
                data.total_belum_mapping || 0
            ),
            jumlah_belum_mapping: Number(
                data.jumlah_belum_mapping || 0
            )
        };
        updateIndikatorMappingInacbg(data);

        console.log(
            "RINCIAN BIAYA INA-CBG:",
            CASEMIX_INACBG.rincianBiaya
        );

        console.log(
            "TOTAL BIAYA UI:",
            totalBiaya
        );

    } catch (error) {

        console.error(
            "ERROR LOAD RINCIAN BIAYA INA-CBG:",
            error
        );

    }
}

/* ============================================================
   INDIKATOR TINDAKAN BELUM MAPPING
============================================================ */

function updateIndikatorMappingInacbg(data = {}) {

    const modal = document.getElementById(
        CASEMIX_INACBG.modalId
    );

    if (!modal) return;

    const indicator = modal.querySelector(
        "#inacbg-unmapped-indicator"
    );

    const countElement = modal.querySelector(
        "#inacbg-unmapped-count"
    );

    if (!indicator || !countElement) return;

    const tindakan = data.tindakan || [];

    // Ambil hanya tindakan yang belum mapping
    // dan kelompokkan berdasarkan tindakan_id
    const grouped = new Map();

    tindakan
        .filter(item => item.status_mapping === "BELUM_MAPPING")
        .forEach(item => {

            const id = Number(item.tindakan_id);

            if (!grouped.has(id)) {
                grouped.set(id, {
                    tindakan_id: id,
                    tindakan_nama: item.tindakan_nama,
                    jumlah_transaksi: 0,
                    total_biaya: 0
                });
            }

            const current = grouped.get(id);

            current.jumlah_transaksi += 1;
            current.total_biaya += Number(item.subtotal || 0);

        });

    const daftar = Array.from(grouped.values());

    indicator.hidden = daftar.length === 0;

    countElement.textContent =
        `${daftar.length} tindakan belum di-mapping`;

    CASEMIX_INACBG.tindakanBelumMapping = daftar;

    console.log(
        "TINDAKAN BELUM MAPPING:",
        daftar
    );
}

async function loadMasterKelompokBPJSInacbg() {

    const response = await fetch(
        "/api/casemix/inacbg/kelompok-bpjs",
        {
            method: "GET",
            headers: {
                "Accept": "application/json"
            }
        }
    );

    const result = await response.json();

    if (!response.ok || !result.success) {
        throw new Error(
            result.message || "Gagal mengambil kelompok BPJS."
        );
    }

    return result.data || [];
}
/* ============================================================
   POPUP DAFTAR TINDAKAN BELUM MAPPING
============================================================ */

async function bukaPopupMappingTindakanInacbg() {

    const modal = document.getElementById(
        CASEMIX_INACBG.modalId
    );

    if (!modal) return;

    const daftar =
        CASEMIX_INACBG.tindakanBelumMapping || [];

    if (!daftar.length) {
        alert("Tidak ada tindakan yang perlu di-mapping.");
        return;
    }

    let popup = modal.querySelector(
        "#inacbg-popup-mapping-tindakan"
    );

    if (!popup) {
        popup = document.createElement("div");
        popup.id = "inacbg-popup-mapping-tindakan";
        popup.className = "inacbg-mapping-modal";
        modal.appendChild(popup);
    }

    popup.hidden = false;

    popup.innerHTML = `
        <div class="inacbg-mapping-backdrop"
             data-inacbg-close-mapping>
        </div>

        <div class="inacbg-mapping-dialog">

            <div class="inacbg-mapping-header">
                <div>
                    <h3>Mapping Tindakan</h3>
                    <p>
                        Daftar tindakan yang belum memiliki
                        kelompok BPJS
                    </p>
                </div>

                <button
                    type="button"
                    class="inacbg-mapping-close"
                    data-inacbg-close-mapping>
                    &times;
                </button>
            </div>

            <div class="inacbg-mapping-body">
                <div class="inacbg-mapping-loading">
                    Mengambil master kelompok BPJS...
                </div>
            </div>

        </div>
    `;

    try {

        const kelompok = await loadMasterKelompokBPJSInacbg();

        if (!popup.isConnected) return;

        const body = popup.querySelector(
            ".inacbg-mapping-body"
        );

        body.innerHTML = `
            <table class="inacbg-mapping-table">

                <thead>
                    <tr>
                        <th>No.</th>
                        <th>Nama Tindakan</th>
                        <th>Jumlah Transaksi</th>
                        <th>Total Biaya</th>
                        <th>Kelompok BPJS</th>
                        <th>Aksi</th>
                    </tr>
                </thead>

                <tbody>
                    ${daftar.map((item, index) => `

                        <tr data-tindakan-id="${Number(item.tindakan_id)}">

                            <td>${index + 1}</td>

                            <td>
                                <strong>
                                    ${escapeHtmlInacbg(item.tindakan_nama)}
                                </strong>
                            </td>

                            <td>
                                ${Number(item.jumlah_transaksi || 0)}
                            </td>

                            <td>
                                ${formatRupiahInacbg(item.total_biaya)}
                            </td>

                            <td>
                                <select
                                    class="inacbg-mapping-select"
                                    data-mapping-kelompok>
                                    <option value="">
                                        Pilih Kelompok BPJS
                                    </option>

                                    ${kelompok.map(k => `
                                        <option value="${Number(k.kelompok_bpjs_id)}">
                                            ${escapeHtmlInacbg(k.kelompok_bpjs_nama)}
                                        </option>
                                    `).join("")}
                                </select>
                            </td>

                            <td>
                                <button
                                    type="button"
                                    class="inacbg-mapping-save"
                                    data-mapping-save
                                    data-tindakan-id="${Number(item.tindakan_id)}">
                                    Simpan
                                </button>
                            </td>

                        </tr>

                    `).join("")}
                </tbody>

            </table>
        `;

        // Event tombol simpan
        body.querySelectorAll("[data-mapping-save]")
            .forEach(button => {

                button.addEventListener("click", async function() {

                    const tindakanId = Number(
                        this.dataset.tindakanId
                    );

                    const row = this.closest("tr");

                    const select = row.querySelector(
                        "[data-mapping-kelompok]"
                    );

                    const kelompokId = Number(select.value);

                    if (!kelompokId) {

                        Swal.fire({
                            title: "Kelompok BPJS Belum Dipilih",
                            text: "Silakan pilih kelompok BPJS terlebih dahulu.",
                            icon: "warning",
                            confirmButtonText: "Mengerti",
                            confirmButtonColor: "#0d819f"
                        }).then(() => {
                            select.focus();
                        });
                    
                        return;
                    }

                    await simpanMappingTindakanInacbg(
                        tindakanId,
                        kelompokId,
                        this
                    );

                });

            });

    } catch (error) {

        console.error("ERROR POPUP MAPPING:", error);

        const body = popup.querySelector(
            ".inacbg-mapping-body"
        );

        if (body) {
            body.innerHTML = `
                <div class="inacbg-mapping-error">
                    Gagal mengambil master kelompok BPJS.
                    <br>
                    ${escapeHtmlInacbg(error.message)}
                </div>
            `;
        }
    }
}
async function simpanMappingTindakanInacbg(
    tindakanId,
    kelompokId,
    button
) {

    // =====================================================
    // VALIDASI
    // =====================================================

    if (!kelompokId || Number(kelompokId) <= 0) {

        await Swal.fire({
            title: "Kelompok BPJS Belum Dipilih",
            text: "Silakan pilih kelompok BPJS terlebih dahulu.",
            icon: "warning",
            confirmButtonText: "Mengerti",
            confirmButtonColor: "#0d819f"
        });

        return;
    }

    // =====================================================
    // KONFIRMASI
    // =====================================================

    const konfirmasi = await Swal.fire({
        title: "Simpan Mapping?",
        text: "Kelompok BPJS untuk tindakan ini akan diperbarui.",
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Ya, Simpan",
        cancelButtonText: "Batal",
        confirmButtonColor: "#0d819f",
        cancelButtonColor: "#64748b",
        reverseButtons: true
    });

    if (!konfirmasi.isConfirmed) return;

    const originalText = button.textContent;

    button.disabled = true;
    button.textContent = "Menyimpan...";

    // =====================================================
    // LOADING
    // =====================================================

    Swal.fire({
        title: "Menyimpan Mapping",
        html: "Sedang memperbarui kelompok BPJS tindakan...",
        allowOutsideClick: false,
        allowEscapeKey: false,
        showConfirmButton: false,
        didOpen: () => {
            Swal.showLoading();
        }
    });

    try {

        // =================================================
        // POST MAPPING
        // =================================================

        const response = await fetch(
            "/api/casemix/inacbg/mapping-tindakan",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Accept": "application/json"
                },
                body: JSON.stringify({
                    tindakan_id: tindakanId,
                    kelompok_bpjs_id: kelompokId
                })
            }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "Gagal menyimpan mapping."
            );
        }

        // =================================================
        // RELOAD RINCIAN BIAYA DAN INDIKATOR
        // =================================================

        const kunjunganId =
            CASEMIX_INACBG.rincianBiaya?.kunjungan_id;

        if (kunjunganId) {
            await loadRincianBiayaInacbg(kunjunganId);
        }

        // =================================================
        // CEK SISA TINDAKAN BELUM MAPPING
        // =================================================

        const sisaMapping =
            CASEMIX_INACBG.tindakanBelumMapping || [];

        const modal = document.getElementById(
            CASEMIX_INACBG.modalId
        );

        const popup = modal?.querySelector(
            "#inacbg-popup-mapping-tindakan"
        );

        // =================================================
        // SEMUA SUDAH MAPPING
        // =================================================

        if (sisaMapping.length === 0) {

            if (popup) {
                popup.hidden = true;
            }

            await Swal.fire({
                title: "Mapping Selesai!",
                text: "Semua tindakan sudah memiliki kelompok BPJS.",
                icon: "success",
                confirmButtonText: "OK",
                confirmButtonColor: "#0d819f"
            });

            return;
        }

        // =================================================
        // MASIH ADA TINDAKAN BELUM MAPPING
        // =================================================

        await Swal.fire({
            title: "Berhasil!",
            text: result.message || "Mapping tindakan berhasil disimpan.",
            icon: "success",
            confirmButtonText: "Lanjutkan",
            confirmButtonColor: "#0d819f"
        });

        // Refresh daftar tanpa menutup popup
        await bukaPopupMappingTindakanInacbg();

    } catch (error) {

        console.error(
            "ERROR SIMPAN MAPPING:",
            error
        );

        await Swal.fire({
            title: "Gagal Menyimpan!",
            text: error.message || "Terjadi kesalahan saat menyimpan mapping.",
            icon: "error",
            confirmButtonText: "Tutup",
            confirmButtonColor: "#dc2626"
        });

        button.disabled = false;
        button.textContent = originalText;
    }
}
/* ============================================================
   J. HASIL GROUPING
============================================================ */

function renderHasilGroupingInacbg() {
    return `
        <section class="casemix-inacbg-panel casemix-inacbg-result-panel">

            ${headingPanelInacbg(
                "▥",
                "J. Hasil Grouping"
            )}

            <div class="casemix-inacbg-panel-body">

                <div class="casemix-inacbg-result-grid">

                    <div class="casemix-inacbg-result-card idrg">

                        <div class="result-card-heading">
                            <strong>iDRG</strong>
                        </div>

                        <div class="result-card-content">

                            <div>
                                <span>Kode iDRG</span>
                                <strong>-</strong>
                            </div>

                            <div>
                                <span>Deskripsi</span>
                                <strong>-</strong>
                            </div>

                            <div>
                                <span>Tarif iDRG</span>
                                <strong>Rp —</strong>
                            </div>

                            <div>
                                <span>Status</span>
                                <strong>-</strong>
                            </div>

                        </div>

                    </div>

                    <div class="casemix-inacbg-result-card inacbg">

                        <div class="result-card-heading">
                            <strong>INA-CBG</strong>
                        </div>

                        <div class="result-card-content">

                            <div>
                                <span>Kode INA-CBG</span>
                                <strong>-</strong>
                            </div>

                            <div>
                                <span>Deskripsi</span>
                                <strong>-</strong>
                            </div>

                            <div>
                                <span>Tarif INA-CBG</span>
                                <strong>Rp —</strong>
                            </div>

                            <div>
                                <span>Status</span>
                                <strong>-</strong>
                            </div>

                        </div>

                    </div>

                </div>

                <div class="casemix-inacbg-special-cmg">

                    <h5>Special CMG</h5>

                    <div class="empty-row">
                        Belum ada data Special CMG.
                    </div>

                </div>

            </div>

        </section>
    `;
}

/* ============================================================
   K. RIWAYAT DAN STATUS KLAIM
============================================================ */

function renderRiwayatGroupingInacbg() {
    return `
        <section class="casemix-inacbg-panel casemix-inacbg-history-panel">

            ${headingPanelInacbg(
                "◷",
                "K. Riwayat & Status Klaim"
            )}

            <div class="casemix-inacbg-panel-body">

                <div class="casemix-inacbg-table-wrapper">

                    <table class="casemix-inacbg-table">

                        <thead>
                            <tr>
                                <th>Tanggal</th>
                                <th>Tahap Proses</th>
                                <th>Keterangan</th>
                                <th>User</th>
                            </tr>
                        </thead>

                        <tbody>

                            <tr>
                                <td colspan="4" class="empty-row">
                                    Belum ada riwayat proses klaim.
                                </td>
                            </tr>

                        </tbody>

                    </table>

                </div>

            </div>

        </section>
    `;
}

/* ============================================================
   TAB CONTENT TAMBAHAN
============================================================ */

function renderTabContentInacbg() {
    return `
        <div class="casemix-inacbg-extra-tab" data-inacbg-extra="history" hidden>
            <div class="casemix-inacbg-empty-panel">
                <h4>Riwayat Klaim</h4>
                <p>Belum ada data riwayat klaim.</p>
            </div>
        </div>

        <div class="casemix-inacbg-extra-tab" data-inacbg-extra="log" hidden>
            <div class="casemix-inacbg-empty-panel">
                <h4>Log Web Service</h4>
                <p>Belum ada data log Web Service.</p>
            </div>
        </div>

        <div class="casemix-inacbg-extra-tab" data-inacbg-extra="attachment" hidden>
            <div class="casemix-inacbg-empty-panel">
                <h4>Attachment</h4>
                <p>Belum ada attachment.</p>
            </div>
        </div>

        <div class="casemix-inacbg-extra-tab" data-inacbg-extra="print" hidden>
            <div class="casemix-inacbg-empty-panel">
                <h4>Hasil Cetak</h4>
                <p>Belum ada hasil cetak.</p>
            </div>
        </div>
    `;
}

/* ============================================================
   RENDER SELURUH DATA KLAIM
============================================================ */

function renderDataKlaimInacbg() {
    return `
        <div class="casemix-inacbg-data-content" data-inacbg-main-content>

            <div class="casemix-inacbg-section-grid section-grid-top">

                ${renderAdministrasiInacbg()}

                ${renderKlinisTambahanInacbg()}

                ${renderPerawatanIntensifInacbg()}

            </div>

            <div class="casemix-inacbg-section-grid section-grid-middle">

                ${renderNaikKelasInacbg()}

                ${renderPersalinanInacbg()}

                ${renderParameterKhususInacbg()}

            </div>

            <div class="casemix-inacbg-section-grid section-grid-bottom">

                ${renderDataKlinisInacbg()}

                ${renderDokumenInacbg()}

                ${renderRincianBiayaInacbg()}

            </div>

            <div class="casemix-inacbg-section-grid section-grid-result">

                ${renderHasilGroupingInacbg()}

                ${renderRiwayatGroupingInacbg()}

            </div>

        </div>
    `;
}

/* ============================================================
   FOOTER
============================================================ */

function renderFooterInacbg() {
    return `
        <div class="casemix-inacbg-footer">

            <button
                type="button"
                class="casemix-inacbg-btn-secondary"
                data-inacbg-print>
                ▣ Cetak Ringkasan
            </button>

            <button
                type="button"
                class="casemix-inacbg-btn-secondary"
                data-inacbg-save
                disabled>
                ▣ Simpan Draft
            </button>

            <button
                type="button"
                class="casemix-inacbg-btn-secondary"
                data-inacbg-final
                disabled>
                ✓ Finalisasi Klaim
            </button>

            <button
                type="button"
                class="casemix-inacbg-btn-grouping"
                data-inacbg-grouping>
                ▶ Validasi & Grouping INA-CBG
            </button>

        </div>
    `;
}

/* ============================================================
   OPEN POPUP INA-CBG
============================================================ */

function openInacbgCasemix(data = {}) {

    if (!window.CASEMIX_PERMISSIONS?.can_view) {
        console.warn("Akses INA-CBG tidak diizinkan.");
        return;
    }

    if (!data.kunjungan_id) {
        console.error("kunjungan_id tidak ditemukan.", data);
        alert("Data kunjungan tidak valid.");
        return;
    }

    CASEMIX_INACBG.activeData = data;

    let modal = document.getElementById(
        CASEMIX_INACBG.modalId
    );

    if (!modal) {
        modal = document.createElement("div");
        modal.id = CASEMIX_INACBG.modalId;
        modal.className = "casemix-inacbg-modal";

        document.body.appendChild(modal);
    }

    modal.innerHTML = `

        <div
            class="casemix-inacbg-backdrop"
            data-inacbg-close>
        </div>

        <div class="casemix-inacbg-dialog">

            <!-- HEADER -->

            <header class="casemix-inacbg-header">

                <div class="casemix-inacbg-header-icon">
                    ▣
                </div>

                <div class="casemix-inacbg-header-title">

                    <h3>INA-CBG — Casemix Management</h3>

                    <p>
                        Manajemen Klaim INA-CBG / iDRG
                        (Kemenkes & BPJS Kesehatan)
                    </p>

                </div>

                <span class="casemix-inacbg-draft">
                    DRAFT
                </span>

                <button
                    type="button"
                    class="casemix-inacbg-close"
                    data-inacbg-close>
                    &times;
                </button>

            </header>

            <!-- IDENTITAS DAN PROGRESS -->

            <div class="casemix-inacbg-top-header">

                ${renderIdentitasInacbg()}

                ${renderProgressInacbg()}

            </div>

            <!-- TAB -->

            ${renderTabsInacbg()}

            <!-- BODY -->

            <div class="casemix-inacbg-body">

                <div data-inacbg-tab-panel="data">

                    ${renderDataKlaimInacbg()}

                </div>

                ${renderTabContentInacbg()}

            </div>

            <!-- FOOTER -->

            ${renderFooterInacbg()}

        </div>
    `;

    CASEMIX_INACBG.previousOverflow =
        document.body.style.overflow;

    modal.style.display = "block";
    document.body.style.overflow = "hidden";

    initEventInacbg(modal);

    // EVENT PILIH SOAP TEKANAN DARAH
    const btnPilihSoap = modal.querySelector(
        "#btnPilihSoapTekananDarah"
    );

    if (btnPilihSoap) {
        btnPilihSoap.addEventListener("click", function (e) {
            e.preventDefault();
            e.stopPropagation();

            console.log("[CASEMIX] Tombol pensil diklik");

            bukaPilihSoapTekananDarah();
        });

        console.log("[CASEMIX] Event tombol pensil berhasil dipasang");
    } else {
        console.error("[CASEMIX] Tombol pensil tidak ditemukan");
    }

    loadDataPasienInacbg(data.kunjungan_id);
    loadRincianBiayaInacbg(data.kunjungan_id);
    loadDataCodingInacbg(data.kunjungan_id);
}

/* ============================================================
   GET DATA PASIEN INA-CBG DARI API
============================================================ */

function formatTanggalInacbg(value) {
    if (!value) return "-";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "-";

    return date.toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric"
    });
}


async function loadDataPasienInacbg(kunjunganId) {

    const modal = document.getElementById(
        CASEMIX_INACBG.modalId
    );

    if (!modal || !kunjunganId) {
        console.error("Kunjungan ID INA-CBG tidak ditemukan.");
        return;
    }

    console.log("GET DATA PASIEN INA-CBG:", kunjunganId);

    try {

        const response = await fetch(
            `/api/casemix/inacbg/pasien/${kunjunganId}`,
            {
                method: "GET",
                headers: {
                    "Accept": "application/json"
                }
            }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "Gagal mengambil data pasien."
            );
        }

        // Pastikan popup belum berganti kunjungan
        if (
            !modal.isConnected ||
            CASEMIX_INACBG.activeData?.kunjungan_id != kunjunganId
        ) {
            return;
        }

        const pasien = result.data;

        console.log("DATA PASIEN INA-CBG:", pasien);

        // ==========================================
        // IDENTITAS PASIEN
        // ==========================================

        const nama = modal.querySelector(
            ".patient-identity h3"
        );

        const noRM = modal.querySelector(
            ".patient-identity p"
        );

        if (nama) {
            nama.textContent = pasien.nama_lengkap || "-";
        }

        if (noRM) {
            noRM.textContent = `RM: ${pasien.no_rm || "-"}`;
        }

        // ==========================================
        // INFORMASI KUNJUNGAN
        // ==========================================

        const info = modal.querySelectorAll(
            ".casemix-inacbg-patient-info strong"
        );

        if (info[0]) {
            info[0].textContent =
                pasien.nomor_kunjungan || "-";
        }

        if (info[1]) {
            info[1].textContent =
                pasien.jenis_kunjungan || "-";
        }

        if (info[2]) {
            info[2].textContent =
                formatTanggalInacbg(pasien.tanggal_masuk);
        }

        if (info[3]) {
            info[3].textContent =
                formatTanggalInacbg(pasien.tanggal_pulang);
        }

        // ==========================================
        // DOKTER DPJP DAN PENJAMIN
        // ==========================================

        const secondary = modal.querySelectorAll(
            ".casemix-inacbg-patient-secondary > div"
        );

        if (secondary[0]) {
            const dokter = secondary[0].querySelector("strong");

            if (dokter) {
                dokter.textContent = pasien.nama_dokter || "-";
            }
        }

        if (secondary[1]) {
            const penjamin = secondary[1].querySelector("strong");

            if (penjamin) {
                penjamin.textContent = pasien.penjamin_nama || "-";
            }
        }

        // ==========================================
        // NOMOR PESERTA
        // ==========================================

        const nomorPeserta = modal.querySelector(
            "#inacbg-nomor-asuransi"
        );

        if (nomorPeserta) {
            nomorPeserta.value = pasien.nomor_asuransi || "";
        }

        // ==========================================
        // NOMOR SEP
        // ==========================================

        const nomorSEP = modal.querySelector(
            "#inacbg-nomor-sep"
        );

        if (nomorSEP) {
            nomorSEP.value = pasien.no_sep || "";
        }

        // ==========================================
        // KELAS HAK
        // ==========================================

        const kelasHak = modal.querySelector(
            "#inacbg-kelas-hak"
        );

        if (kelasHak) {
            kelasHak.value = pasien.hak_kelas || "";
        }

        // ==========================================
        // UMUR PANEL A
        // ==========================================

        const umur = modal.querySelector(
            "#inacbg-umur"
        );

        if (umur) {
            umur.value = pasien.umur ?? "";
        }

        // ==========================================
        // INFORMASI KEPULANGAN
        // Data disimpan untuk kebutuhan berikutnya
        // ==========================================

        console.log("INFORMASI KEPULANGAN:", {
            tanggal_pulang: pasien.tanggal_pulang,
            cara_pulang_id: pasien.cara_pulang_id,
            cara_pulang_kode: pasien.cara_pulang_kode,
            cara_pulang_nama: pasien.cara_pulang_nama,
            kondisi_pulang_id: pasien.kondisi_pulang_id,
            kondisi_pulang_kode: pasien.kondisi_pulang_kode,
            kondisi_pulang_nama: pasien.kondisi_pulang_nama,
            discharge_status: pasien.discharge_status
        });

        // ==========================================
        // SIMPAN DATA API
        // ==========================================

        CASEMIX_INACBG.activeData = {
            ...CASEMIX_INACBG.activeData,
            ...pasien
        };

        console.log("DATA PASIEN BERHASIL DIMUAT.");

    } catch (error) {

        console.error(
            "ERROR GET DATA PASIEN INA-CBG:",
            error
        );

        alert(
            "Gagal mengambil data pasien INA-CBG: " +
            error.message
        );

    }
}

// ============================================================
// LOAD DATA DIAGNOSIS ICD-10 & PROSEDUR ICD-9 DARI SOAP
// ============================================================
async function loadDataCodingInacbg(kunjunganId) {

    const diagnosisBody = document.getElementById("inacbgDiagnosisBody");
    const prosedurBody = document.getElementById("inacbgProsedurBody");

    if (!kunjunganId) {
        console.warn("[CASEMIX] kunjungan_id tidak tersedia");
        return;
    }

    if (!diagnosisBody || !prosedurBody) {
        console.warn("[CASEMIX] Tabel diagnosis/prosedur tidak ditemukan");
        return;
    }

    try {
        const response = await fetch(`/api/soap/list/${kunjunganId}`, {
            method: "GET",
            headers: {
                "X-Requested-With": "XMLHttpRequest"
            }
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const data = await response.json();

        // API SOAP mengembalikan array langsung
        if (!Array.isArray(data)) {
            throw new Error(data.msg || "Format data SOAP tidak valid");
        }

        // Gabungkan diagnosis dari seluruh SOAP
        const semuaDiagnosis = data.flatMap(soap =>
            (soap.diagnosa10 || []).map(item => ({
                ...item,
                soap_id: soap.soap_id
            }))
        );

        // Gabungkan prosedur dari seluruh SOAP
        const semuaProsedur = data.flatMap(soap =>
            (soap.diagnosa9 || []).map(item => ({
                ...item,
                soap_id: soap.soap_id
            }))
        );

        // ====================================================
        // RENDER DIAGNOSIS ICD-10
        // ====================================================
        if (semuaDiagnosis.length === 0) {
            diagnosisBody.innerHTML = `
                <tr>
                    <td colspan="5" class="empty-row">
                        Belum ada data diagnosis.
                    </td>
                </tr>
            `;
        } else {
            diagnosisBody.innerHTML = semuaDiagnosis.map((item, index) => `
                <tr>
                    <td>${index + 1}</td>
                    <td>${item.kode || "-"}</td>
                    <td>${item.nama || "-"}</td>
                    <td>${item.kelompok || "-"}</td>
                    
                </tr>
            `).join("");
        }

        // ====================================================
        // RENDER PROSEDUR ICD-9-CM
        // ====================================================
        if (semuaProsedur.length === 0) {
            prosedurBody.innerHTML = `
                <tr>
                    <td colspan="5" class="empty-row">
                        Belum ada data prosedur.
                    </td>
                </tr>
            `;
        } else {
            prosedurBody.innerHTML = semuaProsedur.map((item, index) => `
                <tr>
                    <td>${index + 1}</td>
                    <td>${item.kode || "-"}</td>
                    <td>${item.nama || "-"}</td>
                    <td>${item.kelompok || "-"}</td>
                </tr>
            `).join("");
        }

        console.log("[CASEMIX] Data coding berhasil dimuat", {
            diagnosis: semuaDiagnosis.length,
            prosedur: semuaProsedur.length
        });

    } catch (error) {
        console.error("[CASEMIX] Gagal memuat data coding:", error);

        diagnosisBody.innerHTML = `
            <tr>
                <td colspan="5" class="empty-row">
                    Gagal memuat data diagnosis.
                </td>
            </tr>
        `;

        prosedurBody.innerHTML = `
            <tr>
                <td colspan="5" class="empty-row">
                    Gagal memuat data prosedur.
                </td>
            </tr>
        `;
    }
}
/* ============================================================
   DROPDOWN PARAMETER KHUSUS INA-CBG
============================================================ */
function initDropdownParameterKhususInacbg(modal) {

    const isiDropdown = (id, options) => {

        const select = modal.querySelector(`#${id}`);

        if (!select) return;

        select.innerHTML = `
            <option value="">Pilih...</option>
            ${options.map(item => `
                <option value="${item.value}">
                    ${item.label}
                </option>
            `).join("")}
        `;
    };

    // ========================================================
    // PEMBERIAN ALTEPLASE
    // ========================================================
    isiDropdown("inacbg-alteplase", [
        {
            value: "1",
            label: "Ya"
        },
        {
            value: "0",
            label: "Tidak"
        }
    ]);

    // ========================================================
    // JENIS IDENTITAS NOMOR KARTU
    // ========================================================
    isiDropdown("inacbg-jenis-identitas", [
        {
            value: "nik",
            label: "NIK"
        },
        {
            value: "kitas",
            label: "KITAS"
        },
        {
            value: "paspor",
            label: "Paspor"
        },
        {
            value: "kartu_jkn",
            label: "Kartu JKN"
        },
        {
            value: "kk",
            label: "Kartu Keluarga"
        },
        {
            value: "unhcr",
            label: "UNHCR"
        },
        {
            value: "kelurahan",
            label: "Surat Keterangan Kelurahan"
        },
        {
            value: "dinsos",
            label: "Dinas Sosial"
        },
        {
            value: "dinkes",
            label: "Dinas Kesehatan"
        },
        {
            value: "sjp",
            label: "SJP"
        },
        {
            value: "klaim_ibu",
            label: "Klaim Ibu"
        },
        {
            value: "lainnya",
            label: "Lainnya"
        }
    ]);

    // ========================================================
    // STATUS BAYI BARU LAHIR
    // ========================================================
    isiDropdown("inacbg-status-bayi", [
        {
            value: "1",
            label: "Tanpa Kelainan"
        },
        {
            value: "2",
            label: "Dengan Kelainan"
        }
    ]);

    // ========================================================
    // COB
    // ========================================================
    // Daftar COB akan diisi dari konfigurasi E-Klaim.
    isiDropdown("inacbg-cob", []);

}
/* ============================================================
   EVENT POPUP
============================================================ */
function initEventInacbg(modal) {

    /* CLOSE POPUP UTAMA */

    modal.querySelectorAll("[data-inacbg-close]").forEach(button => {
        button.addEventListener("click", closeInacbgCasemix);
    });

    if (CASEMIX_INACBG.escHandler) {
        document.removeEventListener(
            "keydown",
            CASEMIX_INACBG.escHandler
        );
    }

    CASEMIX_INACBG.escHandler = function(event) {

        if (event.key === "Escape") {

            const popup = modal.querySelector(
                "#inacbg-popup-mapping-tindakan"
            );

            if (popup && !popup.hidden) {
                popup.hidden = true;
                return;
            }

            closeInacbgCasemix();
        }

    };

    document.addEventListener(
        "keydown",
        CASEMIX_INACBG.escHandler
    );


    /* TAB UTAMA */

    modal.querySelectorAll("[data-inacbg-tab]").forEach(button => {

        button.addEventListener("click", function() {

            const target = this.dataset.inacbgTab;

            modal.querySelectorAll("[data-inacbg-tab]")
                .forEach(tab => tab.classList.remove("active"));

            this.classList.add("active");

            const mainPanel = modal.querySelector(
                "[data-inacbg-tab-panel='data']"
            );

            const extraPanels = modal.querySelectorAll(
                "[data-inacbg-extra]"
            );

            if (mainPanel) {
                mainPanel.hidden = target !== "data";
            }

            extraPanels.forEach(panel => {
                panel.hidden =
                    panel.dataset.inacbgExtra !== target;
            });

        });

    });


    /* TAB CODING */

    modal.querySelectorAll("[data-inacbg-coding-tab]")
        .forEach(button => {

            button.addEventListener("click", function() {

                const target = this.dataset.inacbgCodingTab;

                modal.querySelectorAll("[data-inacbg-coding-tab]")
                    .forEach(tab => tab.classList.remove("active"));

                this.classList.add("active");

                modal.querySelectorAll("[data-inacbg-coding-content]")
                    .forEach(panel => {
                        panel.hidden =
                            panel.dataset.inacbgCodingContent !== target;
                    });

            });

        });


    /* TOTAL RINCIAN BIAYA */

    modal.querySelectorAll(".inacbg-cost-input")
        .forEach(input => {

            input.addEventListener(
                "input",
                hitungTotalBiayaInacbg
            );

        });

    /* EVENT VALIDASI & GROUPING INA-CBG */
    const btnGrouping = modal.querySelector(
        "[data-inacbg-grouping]"
    );
    
    btnGrouping?.addEventListener("click", function () {
        prosesValidasiGroupingInacbg(modal, this);
    });


    /* BUKA POPUP MAPPING TINDAKAN */

    modal.querySelector("[data-inacbg-open-mapping]")
        ?.addEventListener("click", function() {

            bukaPopupMappingTindakanInacbg();

        });


    /* TUTUP POPUP MAPPING TINDAKAN */

    modal.addEventListener("click", function(event) {

        if (event.target.closest("[data-inacbg-close-mapping]")) {

            const popup = modal.querySelector(
                "#inacbg-popup-mapping-tindakan"
            );

            if (popup) {
                popup.hidden = true;
            }

        }

    });


    /* CETAK */

    modal.querySelector("[data-inacbg-print]")
        ?.addEventListener("click", function() {

            window.print();

        });

    // =====================================================
    // DOKUMEN PENDUKUNG - LABORATORIUM & RADIOLOGI
    // =====================================================

    modal.querySelectorAll("[data-inacbg-document]").forEach(button => {

        button.addEventListener("click", function() {

            const jenis = this.dataset.inacbgDocument;

            const kunjunganId =
                CASEMIX_INACBG.activeData?.kunjungan_id;

            if (!kunjunganId) {
                Swal.fire({
                    title: "Data Tidak Ditemukan",
                    text: "Nomor kunjungan tidak tersedia.",
                    icon: "warning",
                    confirmButtonColor: "#0d819f"
                });
                return;
            }

            if (jenis === "laboratorium") {

                if (typeof window.openLabCasemix === "function") {
                    window.openLabCasemix(kunjunganId);
                } else {
                    console.error("openLabCasemix belum tersedia.");
                }

                return;
            }

            if (jenis === "radiologi") {

                if (typeof window.openRadiologiCasemix === "function") {
                    window.openRadiologiCasemix(kunjunganId);
                } else {
                    console.error("openRadiologiCasemix belum tersedia.");
                }

            }

        });

    });


    /* SWITCH UI */

    initSwitchInacbg(modal);
    initDropdownParameterKhususInacbg(modal);

}

/* ============================================================
   SWITCH FIELD KHUSUS
============================================================ */

function initSwitchInacbg(modal) {

    const pasangan = [
        {
            switchId: "inacbg-perawatan-icu",
            target: [
                "inacbg-lama-rawat-icu"
            ]
        },
        {
            switchId: "inacbg-ventilator",
            target: [
                "inacbg-ventilator-mulai",
                "inacbg-ventilator-selesai"
            ]
        },
        {
            switchId: "inacbg-naik-kelas",
            target: [
                "inacbg-kelas-tujuan",
                "inacbg-lama-naik-kelas",
                "inacbg-penanggung-biaya",
                "inacbg-persentase-tambahan"
            ]
        },
        {
            switchId: "inacbg-persalinan-aktif",
            target: [
                "inacbg-usia-kehamilan",
                "inacbg-gravida",
                "inacbg-partus",
                "inacbg-abortus",
                "inacbg-onset-kontraksi",
                "inacbg-metode-persalinan",
                "inacbg-delivery-dttm",
                "inacbg-letak-janin",
                "inacbg-kondisi-bayi",
                "inacbg-use-manual",
                "inacbg-use-forcep",
                "inacbg-use-vacuum",

                "inacbg-apgar-1-appearance",
                "inacbg-apgar-1-pulse",
                "inacbg-apgar-1-grimace",
                "inacbg-apgar-1-activity",
                "inacbg-apgar-1-respiration",

                "inacbg-apgar-5-appearance",
                "inacbg-apgar-5-pulse",
                "inacbg-apgar-5-grimace",
                "inacbg-apgar-5-activity",
                "inacbg-apgar-5-respiration",

                "inacbg-shk-ambil",
                "inacbg-shk-lokasi",
                "inacbg-shk-alasan",
                "inacbg-shk-dttm"
            ]
        }
    ];

    pasangan.forEach(item => {

        const checkbox = modal.querySelector(
            `#${item.switchId}`
        );

        if (!checkbox) return;

        const update = () => {

            item.target.forEach(id => {

                const field = modal.querySelector(`#${id}`);

                if (!field) return;

                field.disabled = !checkbox.checked;

                field.closest(".casemix-inacbg-field")
                    ?.classList.toggle(
                        "field-disabled",
                        !checkbox.checked
                    );

            });

        };

        checkbox.addEventListener("change", update);

        update();

    });

}


/* ============================================================
   HITUNG TOTAL BIAYA
   HANYA BERDASARKAN INPUT UI
============================================================ */

function hitungTotalBiayaInacbg() {

    const modal = document.getElementById(
        CASEMIX_INACBG.modalId
    );

    if (!modal) return;

    const inputs = modal.querySelectorAll(
        ".inacbg-cost-input"
    );

    let total = 0;
    let adaNilai = false;

    inputs.forEach(input => {

        const angka = Number(
            String(input.value || "").replace(/[^\d]/g, "")
        );

        if (input.value.trim() !== "") {
            adaNilai = true;
            total += angka;
        }

    });

    const output = modal.querySelector(
        "#inacbg-total-biaya"
    );

    if (!output) return;

    output.textContent = adaNilai
        ? formatRupiahInacbg(total)
        : "Rp —";

}

/* ============================================================
   CLOSE POPUP
============================================================ */

function closeInacbgCasemix() {

    const modal = document.getElementById(
        CASEMIX_INACBG.modalId
    );

    if (!modal) return;

    modal.style.display = "none";

    document.body.style.overflow =
        CASEMIX_INACBG.previousOverflow;

    if (CASEMIX_INACBG.escHandler) {

        document.removeEventListener(
            "keydown",
            CASEMIX_INACBG.escHandler
        );

        CASEMIX_INACBG.escHandler = null;

    }

    CASEMIX_INACBG.activeData = null;
}

/* ============================================================
   PUBLIC FUNCTION
   UNTUK UPDATE HASIL GROUPING NANTI
============================================================ */

function updateHasilGroupingInacbg(data = {}) {

    const modal = document.getElementById(
        CASEMIX_INACBG.modalId
    );

    if (!modal || !data) return;

    const panel = modal.querySelector(
        ".casemix-inacbg-result-panel"
    );

    if (!panel) return;

    const wrapper = document.createElement("div");

    wrapper.innerHTML = `
        <div class="casemix-inacbg-result-update">
            ${escapeHtmlInacbg(data.status || "")}
        </div>
    `;

    panel.querySelector(".casemix-inacbg-panel-body")
        ?.appendChild(wrapper.firstElementChild);

}
/* ============================================================
   VALIDASI & GROUPING INA-CBG
============================================================ */
async function prosesValidasiGroupingInacbg(modal, button) {

    if (!modal || !button) return;

    const pasien = CASEMIX_INACBG.activeData || {};

    const nilai = id =>
        modal.querySelector(`#${id}`)?.value?.trim() || "";

    const angka = id => {
        const value = nilai(id);
        return value === "" ? null : Number(value);
    };

    const aktif = id =>
        modal.querySelector(`#${id}`)?.checked === true;

    const nomorSEP = nilai("inacbg-nomor-sep") || pasien.no_sep || "";
    const nomorKartu = nilai("inacbg-nomor-asuransi") || pasien.nomor_asuransi || "";
    const nomorRM = String(pasien.no_rm || "").trim();
    const namaPasien = String(pasien.nama_lengkap || "").trim();
    const tanggalLahir = String(
        pasien.tanggal_lahir || pasien.tgl_lahir || ""
    ).trim();

    const genderRaw = pasien.gender ?? pasien.jenis_kelamin;
    let gender = Number(genderRaw);

    if (typeof genderRaw === "string") {
        const jk = genderRaw.trim().toLowerCase();

        if (["l", "laki-laki", "laki laki", "male"].includes(jk)) gender = 1;
        else if (["p", "perempuan", "female"].includes(jk)) gender = 2;
    }

    if (!nomorSEP || !nomorKartu || !nomorRM ||
        !namaPasien || !tanggalLahir || ![1, 2].includes(gender)) {

        Swal.fire({
            icon: "warning",
            title: "Data Klaim Belum Lengkap",
            text: "Pastikan data identitas dan SEP sudah tersedia.",
            confirmButtonColor: "#0b7895"
        });
        return;
    }

    const konfirmasi = await Swal.fire({
        icon: "question",
        title: "Validasi & Grouping INA-CBG",
        text: "Registrasi dan pengiriman data klaim ke E-Klaim akan dijalankan.",
        showCancelButton: true,
        confirmButtonText: "Lanjutkan",
        cancelButtonText: "Batal",
        confirmButtonColor: "#0b7895"
    });

    if (!konfirmasi.isConfirmed) return;

    const teksTombol = button.innerHTML;

    async function postJSON(url, body) {
        const response = await fetch(url, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Accept": "application/json",
                "X-Requested-With": "XMLHttpRequest"
            },
            body: JSON.stringify(body)
        });

        const hasil = await response.json();

        if (!response.ok || !hasil.success) {
            throw new Error(hasil.message || `Gagal mengakses ${url}`);
        }

        return hasil;
    }

    try {
        button.disabled = true;
        button.innerHTML = "Memproses...";

        Swal.fire({
            title: "Memproses Klaim",
            text: "Registrasi klaim ke E-Klaim...",
            allowOutsideClick: false,
            allowEscapeKey: false,
            didOpen: () => Swal.showLoading()
        });

        // ====================================================
        // TAHAP 1: NEW CLAIM
        // ====================================================

        await postJSON(
            "/api/casemix/inacbg/eklaim/new-claim",
            {
                nomor_kartu: nomorKartu,
                nomor_sep: nomorSEP,
                nomor_rm: nomorRM,
                nama_pasien: namaPasien,
                tgl_lahir: tanggalLahir,
                gender: gender
            }
        );

        // ====================================================
        // TAHAP 2: SIAPKAN DATA DARI MODAL
        // ====================================================

        const dataKlaim = {
            nomor_sep: nomorSEP,
            payor_id: pasien.eklaim_payor_id,
            payor_cd: pasien.eklaim_payor_cd,
            cob_cd: pasien.eklaim_cob_cd || null,

            kelas_rawat: nilai("inacbg-kelas-rawat"),
            cara_masuk: nilai("inacbg-cara-masuk"),

            tgl_masuk: pasien.tgl_masuk || pasien.tanggal_masuk || "",
            tgl_pulang: pasien.tgl_pulang || pasien.tanggal_pulang || "",

            sistole: angka("inacbg-td-sistolik"),
            diastole: angka("inacbg-td-diastolik"),

            nama_dokter: String(pasien.nama_dokter || "").trim(),

            tarif_rs: Object.fromEntries(
                Array.from(
                    modal.querySelectorAll(".inacbg-cost-input")
                ).map(input => [
                    input.dataset.costName,
                    Number(input.dataset.rawValue || 0)
                ])
            )
        };

        // ====================================================
        // C. PERAWATAN INTENSIF / ICU
        // ====================================================

        if (aktif("inacbg-perawatan-icu")) {
            dataKlaim.icu_indikator = "1";

            const lamaICU = angka("inacbg-lama-rawat-icu");

            if (lamaICU !== null) {
                dataKlaim.icu_los = lamaICU;
            }
        }

        // ====================================================
        // VENTILATOR
        // ====================================================

        if (aktif("inacbg-ventilator")) {
            const mulaiVentilator = nilai("inacbg-ventilator-mulai");
            const selesaiVentilator = nilai("inacbg-ventilator-selesai");

            dataKlaim.ventilator = {
                use_ind: "1",
                start_dttm: mulaiVentilator,
                stop_dttm: selesaiVentilator
            };

            if (mulaiVentilator && selesaiVentilator) {
                const mulai = new Date(mulaiVentilator);
                const selesai = new Date(selesaiVentilator);

                const durasiJam = Math.ceil(
                    (selesai - mulai) / (1000 * 60 * 60)
                );

                dataKlaim.ventilator_hour = Math.max(0, durasiJam);
            }
        }

        // ====================================================
        // D. INFORMASI NAIK KELAS
        // ====================================================

        if (aktif("inacbg-naik-kelas")) {
            dataKlaim.upgrade_class_ind = "1";

            dataKlaim.upgrade_class_class =
                nilai("inacbg-kelas-tujuan");

            dataKlaim.upgrade_class_los =
                angka("inacbg-lama-naik-kelas");

            dataKlaim.upgrade_class_payor =
                nilai("inacbg-penanggung-biaya");

            dataKlaim.add_payment_pct =
                angka("inacbg-persentase-tambahan");
        }

        
        // ====================================================
        // E. INFORMASI PERSALINAN DAN BAYI
        // ====================================================

        if (aktif("inacbg-persalinan-aktif")) {
            const usiaKehamilan = angka("inacbg-usia-kehamilan");
            const gravida = angka("inacbg-gravida");
            const partus = angka("inacbg-partus");
            const abortus = angka("inacbg-abortus");
            const onsetKontraksi = nilai("inacbg-onset-kontraksi");
        
            const metodePersalinan = nilai("inacbg-metode-persalinan");
            const tanggalPersalinan = nilai("inacbg-delivery-dttm");
            const letakJanin = nilai("inacbg-letak-janin");
            const kondisiBayi = nilai("inacbg-kondisi-bayi");
        
            const shkAmbil = nilai("inacbg-shk-ambil");
            const shkLokasi = nilai("inacbg-shk-lokasi");
            const shkAlasan = nilai("inacbg-shk-alasan");
            const shkTanggal = nilai("inacbg-shk-dttm");
        
            const formatTanggalEkl = (tanggal) => {
                if (!tanggal) return "";
                return tanggal.replace("T", " ") +
                    (tanggal.length === 16 ? ":00" : "");
            };
        
            const delivery = {
                delivery_sequence: "1",
                delivery_method: metodePersalinan,
                delivery_dttm: formatTanggalEkl(tanggalPersalinan),
                letak_janin: letakJanin,
                kondisi: kondisiBayi,
                use_manual: nilai("inacbg-use-manual"),
                use_forcep: nilai("inacbg-use-forcep"),
                use_vacuum: nilai("inacbg-use-vacuum")
            };
        
            if (shkAmbil !== "") {
                delivery.shk_spesimen_ambil = shkAmbil;
            
                if (shkAmbil === "ya") {
                    if (shkLokasi !== "") {
                        delivery.shk_lokasi = shkLokasi;
                    }
                
                    if (shkTanggal !== "") {
                        delivery.shk_spesimen_dttm =
                            formatTanggalEkl(shkTanggal);
                    }
                } else if (shkAlasan !== "") {
                    delivery.shk_alasan = shkAlasan;
                }
            }
        
            dataKlaim.persalinan = {
                usia_kehamilan: usiaKehamilan,
                gravida: gravida,
                partus: partus,
                abortus: abortus,
                onset_kontraksi: onsetKontraksi,
                delivery: [delivery]
            };
        }

        // ====================================================
        // APGAR
        // ====================================================

        const apgarMenit1 = {
            appearance: angka("inacbg-apgar-1-appearance"),
            pulse: angka("inacbg-apgar-1-pulse"),
            grimace: angka("inacbg-apgar-1-grimace"),
            activity: angka("inacbg-apgar-1-activity"),
            respiration: angka("inacbg-apgar-1-respiration")
        };

        const apgarMenit5 = {
            appearance: angka("inacbg-apgar-5-appearance"),
            pulse: angka("inacbg-apgar-5-pulse"),
            grimace: angka("inacbg-apgar-5-grimace"),
            activity: angka("inacbg-apgar-5-activity"),
            respiration: angka("inacbg-apgar-5-respiration")
        };

        const adaApgar =
            Object.values(apgarMenit1).some(v => v !== null) ||
            Object.values(apgarMenit5).some(v => v !== null);

        if (adaApgar) {
            dataKlaim.apgar = {
                menit_1: apgarMenit1,
                menit_5: apgarMenit5
            };
        }

        // ====================================================
        // F. PARAMETER KHUSUS LAINNYA
        // ====================================================

        const kantongDarah = angka("inacbg-kantong-darah");

        if (kantongDarah !== null) {
            dataKlaim.kantong_darah = kantongDarah;
        }

        const alteplase = nilai("inacbg-alteplase");

        if (alteplase !== "") {
            dataKlaim.alteplase_ind = alteplase;
        }

        const jenisIdentitas = nilai("inacbg-jenis-identitas");

        if (jenisIdentitas !== "") {
            dataKlaim.nomor_kartu_t = jenisIdentitas;
        }

        const statusBayi = nilai("inacbg-status-bayi");

        if (statusBayi !== "") {
            dataKlaim.bayi_lahir_status_cd = statusBayi;
        }

        const tarifPoliEksekutif = nilai("inacbg-tarif-poli-eksekutif");

        if (tarifPoliEksekutif !== "") {
            dataKlaim.tarif_poli_eks = tarifPoliEksekutif;
        }

        const cob = nilai("inacbg-cob");

        if (cob !== "") {
            dataKlaim.cob_cd = cob;
        }

        const nomorSITB = nilai("inacbg-nomor-sitb");

        if (nomorSITB !== "") {
            dataKlaim.nomor_register_sitb = nomorSITB;
        }

        // ====================================================
        // TAHAP 3: SET CLAIM DATA
        // ====================================================

        Swal.update({
            title: "Mengirim Data Klaim",
            text: "Mengirim data administrasi dan klinis ke E-Klaim..."
        });

        const hasilSetData = await postJSON(
            "/api/casemix/inacbg/eklaim/set-claim-data",
            {
                nomor_sep: nomorSEP,
                data: dataKlaim
            }
        );

        await Swal.fire({
            icon: "success",
            title: "Set Claim Data Berhasil",
            text: hasilSetData.message || "Data klaim berhasil dikirim.",
            confirmButtonColor: "#0b7895"
        });

    } catch (error) {
        console.error(
            "[CASEMIX INA-CBG] Validasi & Grouping:",
            error
        );

        await Swal.fire({
            icon: "error",
            title: "Proses Klaim Gagal",
            text: error.message || "Terjadi kesalahan saat memproses klaim.",
            confirmButtonColor: "#dc3545"
        });

    } finally {
        button.disabled = false;
        button.innerHTML = teksTombol;
    }
}
/* ============================================================
   EXPORT FUNCTION
============================================================ */

window.openInacbgCasemix = openInacbgCasemix;
window.closeInacbgCasemix = closeInacbgCasemix;
window.updateHasilGroupingInacbg = updateHasilGroupingInacbg;
