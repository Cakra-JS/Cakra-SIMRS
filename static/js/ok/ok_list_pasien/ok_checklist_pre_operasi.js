/* =========================================================
   DSMARTHEALTH - BEDAH CENTRAL
   RM 037 - CHECKLIST PRE OPERASI
   UI ONLY - API / DATABASE MENYUSUL
========================================================= */

const okChecklistPreOperasiState = {
    modal: null,
    orderId: null,
    tombolPemanggil: null,
    sedangMemuat: false,
    mode: "INSERT"
};

const OK_CHECKLIST_PRE_OPERASI_ITEMS = [
    { key: "surat_izin_operasi_anestesi", label: "Surat izin operasi dan anestesi" },
    { key: "dokumen_medis_pasien", label: "Dokumen medik pasien" },
    { key: "persiapan_darah_lab", label: "Persiapan darah labu" },
    { key: "premedikasi", label: "Premedikasi" },
    { key: "obat", label: "Obat" },
    { key: "jam_diberikan", label: "Jam diberikan", type: "time" },
    { key: "tanda_vital", label: "TD / HR / RR / S", type: "vital" },
    { key: "puasa_mulai_jam", label: "Puasa mulai jam", type: "time" },
    { key: "lavement", label: "Lavement tinggi/rendah" },
    { key: "cukur", label: "Persiapan kulit - Cukur" },
    { key: "mandi_chlorhexidine", label: "Mandi Chlorhexidine 2%" },
    { key: "cat_kuku_make_up", label: "Cat kuku / make up" },
    { key: "prothese_gigi_palsu", label: "Prothese / Gigi palsu" },
    { key: "perhiasan", label: "Perhiasan" },
    { key: "laboratorium", label: "Lab" },
    { key: "rontgen_ct_usg", label: "Rontgen / CT-Scan / USG" },
    { key: "ekg_tanggal", label: "EKG tanggal", type: "date" },
    { key: "iv_chat_no", label: "IV Chat No." },
    { key: "jenis_cairan_infus", label: "Jenis Cairan Infus" },
    { key: "kateter_urine", label: "Kateter Urine" },
    { key: "alergi_obat", label: "Alergi Obat, bila ya sebutkan nama obat" },
    { key: "riwayat_asthma", label: "Riwayat Asthma" },
    { key: "lain_lain", label: "Lain-lain" }
];
const API_CHECKLIST_PRE_OPERASI =
    "/api/soap/bedah-central/checklist-pre-operasi/detail";

const API_PENERIMAAN_CHECKLIST =
    "/api/soap/bedah-central/penerimaan/detail";

document.addEventListener("DOMContentLoaded", initChecklistPreOperasi);

function initChecklistPreOperasi() {
    buatModalChecklistPreOperasi();
    initEventChecklistPreOperasi();
}

/* =========================================================
   HELPER
========================================================= */

function elChecklist(id) {
    return document.getElementById(id);
}

function escapeChecklist(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function valueChecklist(id) {
    return elChecklist(id)?.value?.trim() ?? "";
}

function setTextChecklist(id, value) {
    const el = elChecklist(id);
    if (el) el.value = value ?? "";
}

function notifikasiChecklist(type, message) {
    if (typeof Swal === "undefined") {
        console[type === "error" ? "error" : "log"](message);
        return;
    }

    return Swal.fire({
        icon: type || "info",
        title: type === "error" ? "Terjadi Kesalahan" :
               type === "success" ? "Berhasil" :
               type === "warning" ? "Perhatian" : "Informasi",
        text: message,
        confirmButtonText: "OK",
        heightAuto: false
    });
}

/* =========================================================
   GET DATA CHECKLIST PRE OPERASI
========================================================= */

async function getDataChecklistPreOperasi(orderId) {

    try {

        const response = await fetch(
            `${API_CHECKLIST_PRE_OPERASI}/${orderId}`,
            {
                method: "GET",
                headers: {
                    "Accept": "application/json"
                },
                credentials: "same-origin"
            }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.msg || "Gagal mengambil data checklist."
            );
        }

        return result.data;

    } catch (error) {

        console.error(
            "[GET CHECKLIST PRE OPERASI]",
            error
        );

        throw error;
    }
}
/* =========================================================
   ISI FORM DARI RESPONSE API
========================================================= */

function isiDataChecklistPreOperasi(data) {

    if (!data) return;

    const pasien = data.pasien || {};
    const operasi = data.operasi || {};

    // =====================================================
    // IDENTITAS PASIEN
    // =====================================================

    setTextChecklist(
        "checklist_no_rm",
        pasien.no_rm
    );

    setTextChecklist(
        "checklist_nama_pasien",
        pasien.nama_lengkap
    );

    setTextChecklist(
        "checklist_tanggal_lahir",
        pasien.tanggal_lahir
    );

    setTextChecklist(
        "checklist_jenis_kelamin",
        pasien.jenis_kelamin
    );

    setTextChecklist(
        "checklist_alamat",
        pasien.alamat
    );

    // =====================================================
    // INFORMASI OPERASI
    // =====================================================

    setTextChecklist(
        "checklist_diagnosis_operasi",
        (operasi.detail_tindakan || [])
            .map(item => item.keterangan)
            .filter(Boolean)
            .join(", ")
    );

    setTextChecklist(
        "checklist_tanggal_jam_operasi",
        data.tanggal_rencana_operasi
    );

    setTextChecklist(
        "checklist_dokter_bedah",
        operasi.dokter_bedah
    );

    setTextChecklist(
        "checklist_dokter_anestesi",
        operasi.dokter_anestesi
    );

    setTextChecklist(
        "checklist_rencana_tindakan",
        (operasi.detail_tindakan || [])
            .map(item => item.keterangan)
            .filter(Boolean)
            .join(", ")
    );

    // =====================================================
    // HIDDEN ID
    // =====================================================

    setTextChecklist(
        "checklist_ok_rencana_operasi_id",
        data.ok_rencana_operasi_id
    );

    // =====================================================
    // SUBTITLE
    // =====================================================

    const subtitle = elChecklist(
        "checklistPreOperasiSubTitle"
    );

    if (subtitle) {
        subtitle.textContent =
            `${data.ok_nomor_rencana || ""} · Bedah Central`;
    }

}

/* =========================================================
   GET DATA PENERIMAAN / SERAH TERIMA BEDAH CENTRAL
========================================================= */

async function getDataPenerimaanChecklist(orderId) {

    const response = await fetch(
        `${API_PENERIMAAN_CHECKLIST}/${orderId}`,
        {
            method: "GET",
            headers: {
                "Accept": "application/json"
            },
            credentials: "same-origin"
        }
    );

    const result = await response.json();

    if (!response.ok || !result.success) {
        throw new Error(
            result.msg || "Gagal mengambil data penerimaan pasien."
        );
    }

    // Belum ada transaksi serah terima
    if (!result.exists || !result.data) {
        return null;
    }

    return result.data;
}

/* =========================================================
   HELPER ISI CHECKLIST DARI DATA PENERIMAAN
========================================================= */

function setStatusChecklist(key, status) {

    if (status === null || status === undefined) return;

    const value = status ? "YA" : "TIDAK";

    const radio = document.querySelector(
        `input[name="checklist_${key}_status"][value="${value}"]`
    );

    if (radio) {
        radio.checked = true;
    }
}


function setKeteranganChecklist(key, value) {

    if (value === null || value === undefined || value === "") {
        return;
    }

    const input = elChecklist(
        `checklist_${key}_keterangan`
    );

    if (input) {
        input.value = value;
    }
}


function formatTanggalChecklist(value) {

    if (!value) return "";

    // Menghindari pergeseran tanggal akibat timezone
    return String(value).substring(0, 10);
}


/* =========================================================
   ISI DATA PENERIMAAN KE CHECKLIST PRE OPERASI
========================================================= */

function isiPenerimaanKeChecklist(data) {

    if (!data) return;

    const kondisi = data.kondisi_klinis || {};
    const catatan = data.catatan || {};
    const persiapan = data.persiapan || [];

    // =====================================================
    // 1. TANDA VITAL
    // =====================================================

    const td = [
        kondisi.td_sistolik,
        kondisi.td_diastolik
    ].every(v => v !== null && v !== undefined && v !== "")
        ? `${kondisi.td_sistolik}/${kondisi.td_diastolik}`
        : "";

    setTextChecklist("checklist_td", td);
    setTextChecklist("checklist_hr", kondisi.nadi);
    setTextChecklist("checklist_rr", kondisi.respirasi);
    setTextChecklist("checklist_suhu", kondisi.suhu);

    const keteranganVital = [];

    if (kondisi.spo2 !== null && kondisi.spo2 !== undefined) {
        keteranganVital.push(`SpO2: ${kondisi.spo2}`);
    }

    if (kondisi.skala_nyeri !== null && kondisi.skala_nyeri !== undefined) {
        keteranganVital.push(`Skala nyeri: ${kondisi.skala_nyeri}`);
    }

    if (kondisi.kesadaran_id) {
        keteranganVital.push(`Kesadaran ID: ${kondisi.kesadaran_id}`);
    }

    if (kondisi.kondisi_umum_id) {
        keteranganVital.push(`Kondisi umum ID: ${kondisi.kondisi_umum_id}`);
    }

    setKeteranganChecklist(
        "tanda_vital",
        keteranganVital.join(" | ")
    );

    // Tanda vital tersedia dari transaksi penerimaan
    const adaVital = Object.values(kondisi).some(
        value => value !== null && value !== undefined && value !== ""
    );

    if (adaVital) {
        setStatusChecklist("tanda_vital", true);
    }

    // =====================================================
    // 2. PEMETAAN PERSIAPAN
    // =====================================================

    const mappingPersiapan = {
        identitas: "dokumen_medis_pasien",
        consent_operasi: "surat_izin_operasi_anestesi",
        consent_anestesi: "surat_izin_operasi_anestesi",
        puasa: "puasa_mulai_jam",
        akses_iv: "iv_chat_no",
        persiapan_kulit: "cukur",
        alergi: "alergi_obat",
        perhiasan: "perhiasan"
    };

    const statusGabungan = {};

    persiapan.forEach(item => {

        const key = mappingPersiapan[item.kode_persiapan];

        if (!key) return;

        if (!statusGabungan[key]) {
            statusGabungan[key] = [];
        }

        statusGabungan[key].push(Boolean(item.status));

    });

    Object.entries(statusGabungan).forEach(([key, statuses]) => {

        // Jika satu item mewakili beberapa persiapan,
        // semuanya harus YA agar hasilnya YA.
        setStatusChecklist(
            key,
            statuses.every(Boolean)
        );

    });

    // =====================================================
    // 3. CATATAN OBAT DAN KELUHAN
    // =====================================================

    setKeteranganChecklist(
        "obat",
        catatan.obat_terakhir
    );

    const catatanLain = [
        catatan.keluhan,
        catatan.catatan_tambahan
    ].filter(Boolean).join(" | ");

    setKeteranganChecklist(
        "lain_lain",
        catatanLain
    );

    // =====================================================
    // 4. PETUGAS SERAH TERIMA
    // =====================================================

    setTextChecklist(
        "checklist_diserahkan_oleh",
        data.pegawai_pengirim_nama
    );

    // Isi petugas penerima jika API mengembalikan datanya
    const namaPenerima =
        data.penerimaan?.nama_petugas_penerima ||
        data.penerimaan?.pegawai_penerima_nama ||
        "";

    setTextChecklist(
        "checklist_diterima_oleh",
        namaPenerima
    );

    // =====================================================
    // 5. TANGGAL SERAH TERIMA
    // =====================================================

    setTextChecklist(
        "checklist_tempat_tanggal",
        formatTanggalChecklist(data.tanggal_serah_terima)
    );

}
/* =========================================================
   HTML BUILDER
========================================================= */


function renderItemChecklistPreOperasi(item, index) {

    const detailBelow = [
        "laboratorium",
        "rontgen_ct_usg",
        "ekg_tanggal"
    ].includes(item.key);

    // KHUSUS ITEM 7: TANDA VITAL
    if (item.type === "vital") {
        return `
            <div class="ok-checklist-row ok-checklist-row-vital"
                data-checklist-key="${item.key}">

                <div class="ok-checklist-label">
                    <span class="ok-checklist-number">${index + 1}.</span>
                    <label>${escapeChecklist(item.label)}</label>
                </div>

                <div class="ok-checklist-vital-content">

                    <div class="ok-checklist-vital-top">

                        <div class="ok-checklist-choice">
                            <label class="ok-check-option">
                                <input type="radio"
                                    name="checklist_${item.key}_status"
                                    value="YA">
                                <span>Ya</span>
                            </label>

                            <label class="ok-check-option">
                                <input type="radio"
                                    name="checklist_${item.key}_status"
                                    value="TIDAK">
                                <span>Tidak</span>
                            </label>
                        </div>

                        <div class="ok-checklist-vital-grid">

                            <label>Sistolik
                                <input type="number"
                                    id="checklist_td_sistolik"
                                    placeholder="120">
                            </label>

                            <label>Diastolik
                                <input type="number"
                                    id="checklist_td_diastolik"
                                    placeholder="80">
                            </label>

                            <label>HR
                                <input type="number"
                                    id="checklist_hr"
                                    placeholder="80">
                            </label>

                            <label>RR
                                <input type="number"
                                    id="checklist_rr"
                                    placeholder="20">
                            </label>

                            <label>Suhu
                                <input type="text"
                                    id="checklist_suhu"
                                    placeholder="36,5">
                            </label>

                        </div>

                    </div>

                    <div class="ok-checklist-vital-description">
                        <input type="text"
                            class="ok-checklist-input"
                            id="checklist_${item.key}_keterangan"
                            placeholder="Keterangan tanda vital...">
                    </div>

                </div>
            </div>`;
    }

    let extra = "";

    if (item.type === "time") {
        extra = `
            <input type="time"
                class="ok-checklist-input ok-checklist-extra"
                id="checklist_${item.key}_value"
                aria-label="${escapeChecklist(item.label)}">`;

    } else if (item.type === "date") {
        extra = `
            <input type="date"
                class="ok-checklist-input ok-checklist-extra"
                id="checklist_${item.key}_value"
                aria-label="${escapeChecklist(item.label)}">`;
    }

    return `
        <div class="ok-checklist-row ${detailBelow ? 'ok-checklist-row-detail-below' : ''}"
            data-checklist-key="${item.key}">

            <div class="ok-checklist-label">
                <span class="ok-checklist-number">${index + 1}.</span>
                <label>${escapeChecklist(item.label)}</label>
            </div>

            <div class="ok-checklist-controls">

                <div class="ok-checklist-choice">
                    <label class="ok-check-option">
                        <input type="radio"
                            name="checklist_${item.key}_status"
                            value="YA">
                        <span>Ya</span>
                    </label>

                    <label class="ok-check-option">
                        <input type="radio"
                            name="checklist_${item.key}_status"
                            value="TIDAK">
                        <span>Tidak</span>
                    </label>
                </div>

                <div class="ok-checklist-detail">
                    ${extra}

                    <input type="text"
                        class="ok-checklist-input"
                        id="checklist_${item.key}_keterangan"
                        placeholder="Keterangan...">
                </div>

            </div>
        </div>`;
}


/* =========================================================
   MODAL
========================================================= */

function buatModalChecklistPreOperasi() {

    if (elChecklist("modalChecklistPreOperasi")) {
        okChecklistPreOperasiState.modal =
            elChecklist("modalChecklistPreOperasi");
        return;
    }

    const checklistRows = OK_CHECKLIST_PRE_OPERASI_ITEMS
        .map(renderItemChecklistPreOperasi)
        .join("");

    const html = `
    <div class="ok-checklist-overlay" id="modalChecklistPreOperasi">

        <div class="ok-checklist-modal">

            <!-- HEADER -->
            <div class="ok-checklist-header">

                <div class="ok-checklist-header-title">

                    <div class="ok-checklist-header-icon">
                        <i class="fas fa-clipboard-check"></i>
                    </div>

                    <div>
                        <h3>Checklist Pre Operasi</h3>
                        <span id="checklistPreOperasiSubTitle">
                            RM 037 · Bedah Central
                        </span>
                    </div>

                </div>

                <button type="button"
                    class="ok-checklist-close"
                    id="btnTutupChecklistPreOperasi">

                    <i class="fas fa-times"></i>

                </button>

            </div>

            <!-- BODY -->
            <div class="ok-checklist-body">

                <form id="formChecklistPreOperasi" autocomplete="off">

                    <input type="hidden"
                        id="checklist_ok_rencana_operasi_id">

                    <input type="hidden"
                        id="checklist_ok_checklist_pre_operasi_id">

                    <!-- IDENTITAS PASIEN -->
                    <section class="ok-checklist-section">

                        <div class="ok-checklist-section-title">
                            <i class="fas fa-user-injured"></i>
                            Identitas Pasien
                        </div>

                        <div class="ok-checklist-identity-grid">

                            <div class="ok-checklist-field">
                                <label>No. RM</label>
                                <input id="checklist_no_rm" readonly>
                            </div>

                            <div class="ok-checklist-field">
                                <label>Nama</label>
                                <input id="checklist_nama_pasien" readonly>
                            </div>

                            <div class="ok-checklist-field">
                                <label>Tgl Lahir</label>
                                <input id="checklist_tanggal_lahir" readonly>
                            </div>

                            <div class="ok-checklist-field">
                                <label>Jenis Kelamin</label>
                                <input id="checklist_jenis_kelamin" readonly>
                            </div>

                            <div class="ok-checklist-field full">
                                <label>Alamat</label>
                                <input id="checklist_alamat" readonly>
                            </div>

                        </div>

                    </section>

                    <!-- INFORMASI OPERASI -->
                    <section class="ok-checklist-section">

                        <div class="ok-checklist-section-title">
                            <i class="fas fa-procedures"></i>
                            Informasi Operasi
                        </div>

                        <div class="ok-checklist-operation-grid">

                            <div class="ok-checklist-field full">
                                <label>Diagnosis Operasi</label>
                                <input id="checklist_diagnosis_operasi"
                                    placeholder="Diagnosis operasi...">
                            </div>

                            <div class="ok-checklist-field">
                                <label>Tanggal / Jam Operasi</label>
                                <input id="checklist_tanggal_jam_operasi"
                                    readonly>
                            </div>

                            <div class="ok-checklist-field">
                                <label>Dokter Bedah</label>
                                <input id="checklist_dokter_bedah" readonly>
                            </div>

                            <div class="ok-checklist-field">
                                <label>Dokter Anestesi</label>
                                <input id="checklist_dokter_anestesi" readonly>
                            </div>

                            <div class="ok-checklist-field full">
                                <label>Rencana Tindakan</label>
                                <input id="checklist_rencana_tindakan" readonly>
                            </div>

                        </div>

                    </section>

                    <!-- PEMERIKSAAN PRE OPERASI -->
                    <section class="ok-checklist-section">

                        <div class="ok-checklist-section-title">
                            <i class="fas fa-list-check"></i>
                            Pemeriksaan Pre Operasi
                        </div>

                        <div class="ok-checklist-list">
                            ${checklistRows}
                        </div>

                    </section>

                    <!-- SERAH TERIMA -->
                    <section class="ok-checklist-section">

                        <div class="ok-checklist-section-title">
                            <i class="fas fa-people-arrows-left-right"></i>
                            Serah Terima
                        </div>

                        
                        <div class="ok-checklist-handover-grid">
                        
                            <div class="ok-checklist-handover-card">
                        
                                <h4>Diterima Oleh</h4>
                        
                                <div class="ok-checklist-handover-field">
                                    <label>Nama Petugas</label>
                                    <input id="checklist_diterima_oleh"
                                        placeholder="Nama petugas penerima">
                                </div>
                        
                                <div class="ok-checklist-signature">
                                    <span>Tanda tangan penerima</span>
                                    <div class="ok-checklist-signature-space"></div>
                                </div>
                        
                            </div>
                        
                            <div class="ok-checklist-handover-card">
                        
                                <h4>Diserahkan Oleh</h4>
                        
                                <div class="ok-checklist-handover-field">
                                    <label>Nama Petugas</label>
                                    <input id="checklist_diserahkan_oleh"
                                        placeholder="Nama petugas penyerah">
                                </div>
                        
                                <div class="ok-checklist-signature">
                                    <span>Tanda tangan penyerah</span>
                                    <div class="ok-checklist-signature-space"></div>
                                </div>
                        
                            </div>
                        
                        </div>


                        <div class="ok-checklist-date-place">
                            <label>Tanggal Serah Terima</label>
                            <input
                                type="date"
                                id="checklist_tempat_tanggal">
                        </div>

                    </section>

                </form>

            </div>

            <!-- FOOTER -->
            <div class="ok-checklist-footer">

                <span class="ok-checklist-footer-note"
                    id="checklistPreOperasiMode">
                    Form RM 037
                </span>

                <div class="ok-checklist-footer-actions">

                    <button type="button"
                        class="btn-checklist-secondary"
                        id="btnBatalChecklistPreOperasi">
                        Tutup
                    </button>

                    <button type="button"
                        class="btn-checklist-primary"
                        id="btnSimpanChecklistPreOperasi">
                        <i class="fas fa-save"></i>
                        Simpan Checklist
                    </button>

                </div>

            </div>

        </div>
    </div>`;

    document.body.insertAdjacentHTML("beforeend", html);

    okChecklistPreOperasiState.modal =
        elChecklist("modalChecklistPreOperasi");
}

/* =========================================================
   EVENT DAN MODAL
========================================================= */

function initEventChecklistPreOperasi() {

    // Tombol close di header
    elChecklist("btnTutupChecklistPreOperasi")
        ?.addEventListener("click", tutupChecklistPreOperasi);

    // Tombol tutup di footer
    elChecklist("btnBatalChecklistPreOperasi")
        ?.addEventListener("click", tutupChecklistPreOperasi);

    // Mencegah submit form secara default
    elChecklist("formChecklistPreOperasi")
        ?.addEventListener("submit", event => {
            event.preventDefault();
        });

    // Tutup modal menggunakan tombol Escape
    document.addEventListener("keydown", event => {

        if (
            event.key === "Escape" &&
            okChecklistPreOperasiState.modal?.classList.contains("show")
        ) {
            tutupChecklistPreOperasi();
        }

    });

    // Event tombol pemanggil dari daftar pasien
    document.addEventListener("click", event => {

        const button = event.target.closest(
            ".btn-ok-checklist-pre-operasi"
        );

        if (!button) return;

        const orderId =
            button.dataset.okRencanaOperasiId ||
            button.dataset.okId;

        if (!orderId) {

            notifikasiChecklist(
                "warning",
                "ID Rencana Operasi tidak ditemukan."
            );

            return;
        }

        bukaChecklistPreOperasi(orderId, button);

    });

    // Tombol simpan sementara untuk tahap UI
    elChecklist("btnSimpanChecklistPreOperasi")
        ?.addEventListener("click", () => {

            notifikasiChecklist(
                "info",
                "Tampilan RM 037 sudah siap. Proses penyimpanan akan dihubungkan setelah tabel dan API dibuat."
            );

        });

}

/* =========================================================
   BUKA MODAL
========================================================= */

async function bukaChecklistPreOperasi(orderId, tombol = null) {

    if (!orderId) {

        notifikasiChecklist(
            "warning",
            "Nomor rencana operasi tidak ditemukan."
        );

        return;
    }

    // Cegah request berulang
    if (okChecklistPreOperasiState.sedangMemuat) {
        return;
    }

    buatModalChecklistPreOperasi();

    resetChecklistPreOperasi();

    okChecklistPreOperasiState.orderId = orderId;
    okChecklistPreOperasiState.tombolPemanggil = tombol;
    okChecklistPreOperasiState.sedangMemuat = true;

    setTextChecklist(
        "checklist_ok_rencana_operasi_id",
        orderId
    );

    // Tampilkan modal
    okChecklistPreOperasiState.modal.classList.add("show");

    document.body.classList.add("ok-checklist-open");

    // Loading pada subtitle
    const subtitle = elChecklist(
        "checklistPreOperasiSubTitle"
    );

    if (subtitle) {
        subtitle.textContent = "Memuat data pasien...";
    }

    try {

        // GET IDENTITAS DAN INFORMASI OPERASI
        const dataChecklist = await getDataChecklistPreOperasi(orderId);
            
        isiDataChecklistPreOperasi(dataChecklist);
            
        // GET DATA PENERIMAAN PASIEN
        const dataPenerimaan = await getDataPenerimaanChecklist(orderId);
            
        // Isi jika transaksi penerimaan sudah tersedia
        if (dataPenerimaan) {
        
            isiPenerimaanKeChecklist(dataPenerimaan);
        
        } else {
        
            console.info(
                "[CHECKLIST PRE OPERASI] Belum ada data penerimaan pasien."
            );
        
        }

    } catch (error) {

        console.error(error);

        notifikasiChecklist(
            "error",
            error.message || "Gagal memuat data Checklist Pre Operasi."
        );

        tutupChecklistPreOperasi();

    } finally {

        okChecklistPreOperasiState.sedangMemuat = false;

    }

}

/* =========================================================
   TUTUP MODAL
========================================================= */

function tutupChecklistPreOperasi() {

    okChecklistPreOperasiState.modal?.classList.remove("show");

    document.body.classList.remove("ok-checklist-open");

}


/* =========================================================
   RESET FORM
========================================================= */

function resetChecklistPreOperasi() {

    elChecklist("formChecklistPreOperasi")?.reset();

    okChecklistPreOperasiState.mode = "INSERT";

    okChecklistPreOperasiState.orderId = null;

    setTextChecklist(
        "checklist_ok_checklist_pre_operasi_id",
        ""
    );

    const mode = elChecklist("checklistPreOperasiMode");

    if (mode) {
        mode.textContent = "Form RM 037";
    }

}