
/* =========================================================
   DSMARTHEALTH - BEDAH CENTRAL
   PENGKAJIAN PRA INDUKSI
========================================================= */

const OK_PRA_INDUKSI_API = "/api/ok/pengkajian-pra-induksi";

const okPraInduksiState = {
    modal: null,
    orderId: null,
    praInduksiId: null,
    praAnestesiId: null,
    mode: "INSERT",
    sedangMemuat: false,
    sedangMenyimpan: false,
    penunjang: [],
    dataPasien: null,
    dataRencana: null,
    dokterList: [],
    tombolPemanggil: null
};
/* =========================================================
   EVENT PEMANGGIL POPUP PRA INDUKSI
   TERINTEGRASI DENGAN ok_list_pasien.js
========================================================= */

document.addEventListener("click", function (e) {

    const button = e.target.closest(
        ".btn-ok-pengkajian-pra-induksi"
    );

    if (!button) return;

    const orderId =
        button.dataset.okRencanaOperasiId ||
        button.dataset.okId;

    if (!orderId) {
        notifikasiPra(
            "warning",
            "ID Rencana Operasi tidak ditemukan."
        );
        return;
    }

    bukaPraInduksi(orderId, button);

});
document.addEventListener("DOMContentLoaded", () => {
    initPraInduksi();

});

function initPraInduksi() {
    buatModalPraInduksi();
    initEventPraInduksi();
}

function elPra(id) {
    return document.getElementById(id);
}

function valPra(id) {
    return elPra(id)?.value?.trim() ?? "";
}

function setPra(id, value) {
    const el = elPra(id);
    if (el) el.value = value ?? "";
}

function escapePra(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function setRadioPra(name, value) {
    document.querySelectorAll(`input[name="${name}"]`).forEach(radio => {
        radio.checked = String(radio.value) === String(value);
    });
}

function getRadioPra(name) {
    return document.querySelector(`input[name="${name}"]:checked`)?.value ?? "";
}

function setCheckPra(id, value) {
    const el = elPra(id);
    if (el) el.checked = value === true || value === "true" || value === 1;
}

function setTextPra(id, value) {
    const el = elPra(id);
    if (el) el.textContent = value || "-";
}

function formatTanggalPra(value) {
    if (!value) return "-";
    const date = String(value).substring(0, 10).split("-");
    return date.length === 3 ? `${date[2]}-${date[1]}-${date[0]}` : value;
}

async function responsePra(response) {
    const text = await response.text();

    try {
        return JSON.parse(text);
    } catch {
        console.error("Respons API bukan JSON:", text);
        throw new Error("Respons server tidak valid. Periksa log Flask.");
    }
}

function notifikasiPra(type, message) {
    const icon = {
        success: "success",
        error: "error",
        warning: "warning",
        info: "info"
    }[type] || "info";

    return Swal.fire({
        icon,
        title: {
            success: "Berhasil",
            error: "Terjadi Kesalahan",
            warning: "Perhatian",
            info: "Informasi"
        }[icon],
        text: message,
        confirmButtonText: "OK",
        heightAuto: false,
        target: document.body,
        customClass: {
            container: "swal-pra-induksi-container"
        }
    });
}

/* =========================================================
   MODAL
========================================================= */

function buatModalPraInduksi() {
    if (elPra("modalPraInduksi")) return;

    const html = `
    <div class="ok-pra-induksi-overlay" id="modalPraInduksi">
        <div class="ok-pra-induksi-modal">

            <div class="ok-pra-induksi-header">
                <div class="ok-pra-induksi-header-title">
                    <div class="ok-pra-induksi-icon">
                        <i class="fas fa-clipboard-list"></i>
                    </div>
                    <div>
                        <h3>Pengkajian Pra Induksi</h3>
                        <span id="praInduksiSubTitle">Bedah Central</span>
                    </div>
                </div>
                <button type="button" class="ok-pra-induksi-close"
                    id="btnTutupPraInduksi">
                    <i class="fas fa-times"></i>
                </button>
            </div>

            <div class="ok-pra-induksi-body">
                <form id="formPraInduksi" autocomplete="off">

                    <input type="hidden" id="pra_ok_rencana_operasi_id">
                    <input type="hidden" id="pra_ok_pra_induksi_id">
                    <input type="hidden" id="pra_ok_asesmen_pra_anestesi_id">
                    <input type="hidden" id="pra_pasien_id">
                    <input type="hidden" id="pra_kunjungan_id">
                    <input type="hidden" id="pra_kunjungan_inap_id">
                    <input type="hidden" id="pra_dokter_anestesi_id">

                    <!-- IDENTITAS DAN RENCANA -->
                    <div class="ok-pra-top-grid">

                        <section class="ok-pra-section">
                            <div class="ok-pra-section-title">
                                <i class="fas fa-user-injured"></i>
                                Identitas Pasien
                            </div>

                            <div class="ok-pra-identity-grid">
                                <div class="ok-pra-inline-field">
                                    <label>No. RM</label>
                                    <input id="pra_no_rm" readonly>
                                </div>
                                <div class="ok-pra-inline-field">
                                    <label>Nama Pasien</label>
                                    <input id="pra_nama_pasien" readonly>
                                </div>
                                <div class="ok-pra-inline-field">
                                    <label>Tanggal Lahir</label>
                                    <input id="pra_tanggal_lahir" readonly>
                                </div>
                                <div class="ok-pra-inline-field">
                                    <label>Jenis Kelamin</label>
                                    <input id="pra_jenis_kelamin" readonly>
                                </div>
                                <div class="ok-pra-inline-field full">
                                    <label>Alamat</label>
                                    <input id="pra_alamat" readonly>
                                </div>
                            </div>
                        </section>

                        <section class="ok-pra-section">
                            <div class="ok-pra-section-title">
                                <i class="fas fa-procedures"></i>
                                Rencana Operasi
                            </div>

                            <div class="ok-pra-operation-grid">
                                <div class="ok-pra-inline-field full">
                                    <label>Nomor Rencana Operasi</label>
                                    <input id="pra_nomor_rencana" readonly>
                                </div>
                                <div class="ok-pra-inline-field">
                                    <label>Dokter Bedah</label>
                                    <input id="pra_dokter_bedah" readonly>
                                </div>
                                <div class="ok-pra-inline-field">
                                    <label>Dokter Anestesi</label>
                                    <input id="pra_dokter_anestesi" readonly>
                                </div>
                                <div class="ok-pra-inline-field full">
                                    <label>Rencana Tindakan</label>
                                    <input id="pra_rencana_tindakan" readonly>
                                </div>
                            </div>
                        </section>
                    </div>

                    <!-- AREA UTAMA -->
                    <div class="ok-pra-main-grid">

                        <!-- RIWAYAT -->
                        <section class="ok-pra-section">
                            <div class="ok-pra-section-title">
                                <i class="fas fa-notes-medical"></i>
                                Riwayat dan Persiapan
                            </div>

                            <div class="ok-pra-form-rows">

                                <div class="ok-pra-row">
                                    <label>Keluhan Utama</label>
                                    <textarea id="pra_keluhan_utama" rows="2"
                                        placeholder="Keluhan utama pasien..."></textarea>
                                </div>

                                <div class="ok-pra-row">
                                    <label>Riwayat Anestesi</label>
                                    <textarea id="pra_riwayat_anestesi" rows="2"
                                        placeholder="Riwayat anestesi sebelumnya..."></textarea>
                                </div>

                                
                                <div class="ok-pra-row">
                                    <label>Jenis Anestesi</label>

                                    <div class="ok-pra-check-group">
                                        <label>
                                            <input type="checkbox" id="pra_anestesi_umum">
                                            Umum
                                        </label>

                                        <label>
                                            <input type="checkbox" id="pra_anestesi_mac">
                                            MAC
                                        </label>

                                        <label>
                                            <input type="checkbox" id="pra_anestesi_nerve_blok">
                                            Nerve Block
                                        </label>

                                        <label>
                                            <input type="checkbox" id="pra_anestesi_regional">
                                            Regional
                                        </label>

                                        <label>
                                            <input type="checkbox" id="pra_anestesi_teknik_khusus">
                                            Teknik Khusus
                                        </label>
                                    </div>

                                    <div class="ok-pra-form-rows">
                                        <div class="ok-pra-row">
                                            <label>Jenis Regional</label>
                                            <input
                                                type="text"
                                                id="pra_jenis_anestesi_regional"
                                                placeholder="Jenis regional..."
                                            >
                                        </div>

                                        <div class="ok-pra-row">
                                            <label>Jenis Teknik Khusus</label>
                                            <input
                                                type="text"
                                                id="pra_jenis_teknik_khusus"
                                                placeholder="Jenis teknik khusus..."
                                            >
                                        </div>
                                    </div>
                                </div>


                                <div class="ok-pra-choice-row">
                                    <label>Riwayat Merokok</label>
                                    <div class="ok-pra-radio">
                                        <label><input type="radio" name="pra_merokok" value="TIDAK"> Tidak</label>
                                        <label><input type="radio" name="pra_merokok" value="YA"> Ya</label>
                                    </div>
                                    <input id="pra_riwayat_merokok"
                                        placeholder="Jumlah / keterangan">
                                </div>

                                <div class="ok-pra-choice-row">
                                    <label>Riwayat Alkohol</label>
                                    <div class="ok-pra-radio">
                                        <label><input type="radio" name="pra_alkohol" value="TIDAK"> Tidak</label>
                                        <label><input type="radio" name="pra_alkohol" value="YA"> Ya</label>
                                    </div>
                                    <input id="pra_riwayat_alkohol"
                                        placeholder="Jumlah / keterangan">
                                </div>

                                <div class="ok-pra-choice-row">
                                    <label>Riwayat Alergi</label>
                                    <div class="ok-pra-radio">
                                        <label><input type="radio" name="pra_alergi" value="TIDAK"> Tidak</label>
                                        <label><input type="radio" name="pra_alergi" value="YA"> Ya</label>
                                    </div>
                                    <textarea id="pra_jenis_alergi" rows="2"
                                        placeholder="Jenis alergi / keterangan"></textarea>
                                </div>

                                <div class="ok-pra-choice-row">
                                    <label>Persiapan Transfusi</label>
                                    <div class="ok-pra-radio">
                                        <label><input type="radio" name="pra_transfusi" value="TIDAK"> Tidak</label>
                                        <label><input type="radio" name="pra_transfusi" value="YA"> Ya</label>
                                    </div>
                                    <input id="pra_jenis_transfusi"
                                        placeholder="Jenis / jumlah darah">
                                </div>

                            </div>
                        </section>

                        <!-- PEMERIKSAAN FISIK -->
                        <div class="ok-pra-right-column">

                            <section class="ok-pra-section">
                                <div class="ok-pra-section-title">
                                    <i class="fas fa-stethoscope"></i>
                                    Pemeriksaan Fisik
                                </div>

                                <div class="ok-pra-physical-grid">
                                    <div class="ok-pra-row">
                                        <label>Jalan Napas</label>
                                        <textarea id="pra_jalan_nafas" rows="2"></textarea>
                                    </div>
                                    <div class="ok-pra-row">
                                        <label>Pemeriksaan Mulut</label>
                                        <textarea id="pra_pemeriksaan_mulut" rows="2"></textarea>
                                    </div>
                                    <div class="ok-pra-row">
                                        <label>Tenggorokan</label>
                                        <textarea id="pra_pemeriksaan_tenggorokan" rows="2"></textarea>
                                    </div>
                                    <div class="ok-pra-row">
                                        <label>Tulang Belakang</label>
                                        <textarea id="pra_kelainan_tulang_belakang" rows="2"></textarea>
                                    </div>
                                    <div class="ok-pra-row">
                                        <label>Jantung dan Paru</label>
                                        <textarea id="pra_kelainan_jantung_paru" rows="2"></textarea>
                                    </div>
                                    <div class="ok-pra-row">
                                        <label>Abdomen</label>
                                        <textarea id="pra_pemeriksaan_abdomen" rows="2"></textarea>
                                    </div>
                                </div>
                            </section>

                            <!-- TANDA VITAL -->
                            <section class="ok-pra-section">
                                <div class="ok-pra-section-title">
                                    <i class="fas fa-heartbeat"></i>
                                    Tanda Vital
                                </div>

                                <div class="ok-pra-vital-grid">
                                    <div class="ok-pra-inline-field">
                                        <label>Tekanan Darah</label>
                                        <div class="ok-pra-bp">
                                            <input type="number" id="pra_td_sistolik" placeholder="Sistolik">
                                            <span>/</span>
                                            <input type="number" id="pra_td_diastolik" placeholder="Diastolik">
                                            <small>mmHg</small>
                                        </div>
                                    </div>
                                    <div class="ok-pra-inline-field">
                                        <label>Nadi</label>
                                        <input type="number" id="pra_frekuensi_nadi" placeholder="/menit">
                                    </div>
                                    <div class="ok-pra-inline-field">
                                        <label>RR</label>
                                        <input type="number" id="pra_frekuensi_nafas" placeholder="/menit">
                                    </div>
                                    <div class="ok-pra-inline-field">
                                        <label>Suhu</label>
                                        <input type="number" step="0.1" id="pra_suhu" placeholder="°C">
                                    </div>
                                    <div class="ok-pra-inline-field">
                                        <label>SpO₂</label>
                                        <input type="number" id="pra_spo2" placeholder="%">
                                    </div>
                                    <div class="ok-pra-inline-field">
                                        <label>Berat Badan</label>
                                        <input type="number" step="0.1" id="pra_berat_badan" placeholder="kg">
                                    </div>
                                    <div class="ok-pra-inline-field">
                                        <label>Tinggi Badan</label>
                                        <input type="number" step="0.1" id="pra_tinggi_badan" placeholder="cm">
                                    </div>
                                    <div class="ok-pra-inline-field">
                                        <label>Skala Nyeri</label>
                                        <input type="number" min="0" max="10" id="pra_skala_nyeri" placeholder="0-10">
                                    </div>
                                </div>
                            </section>
                        </div>
                    </div>

                    <!-- PENUNJANG -->
                    <section class="ok-pra-section ok-pra-penunjang-section">
                        <div class="ok-pra-section-title">
                            <i class="fas fa-microscope"></i>
                            Pemeriksaan Penunjang
                        </div>

                        <div class="ok-pra-penunjang-grid">

                            <div class="ok-pra-penunjang-column">
                                <div class="ok-pra-penunjang-item">
                                    <label>Laboratorium</label>
                                    <div id="pra_hasil_laboratorium"
                                        class="ok-pra-hasil-container">
                                        <div class="ok-pra-empty">
                                            Hasil laboratorium akan ditampilkan otomatis.
                                        </div>
                                    </div>
                                </div>

                                <div class="ok-pra-penunjang-item">
                                    <label>Radiologi</label>
                                    <div id="pra_hasil_radiologi"
                                        class="ok-pra-hasil-container">
                                        <div class="ok-pra-empty">
                                            Hasil radiologi akan ditampilkan otomatis.
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div class="ok-pra-penunjang-column">
                                <div class="ok-pra-penunjang-item">
                                    <label>EKG</label>
                                    <textarea id="pra_penunjang_ekg" rows="3"
                                        placeholder="Hasil / catatan EKG..."></textarea>
                                </div>

                                <div class="ok-pra-penunjang-item">
                                    <label>Lain-lain</label>
                                    <textarea id="pra_penunjang_lain" rows="3"
                                        placeholder="Hasil pemeriksaan lainnya..."></textarea>
                                </div>
                            </div>
                        </div>
                    </section>

                    <!-- RENCANA -->
                    <div class="ok-pra-bottom-grid">

                        <section class="ok-pra-section">
                            <div class="ok-pra-section-title">
                                <i class="fas fa-clipboard-check"></i>
                                Penilaian dan Rencana Anestesi
                            </div>

                            <div class="ok-pra-form-rows">
                                <div class="ok-pra-row">
                                    <label>Klasifikasi ASA</label>
                                    <select id="pra_klasifikasi_asa">
                                        <option value="">Pilih ASA...</option>
                                        <option value="ASA I">ASA I</option>
                                        <option value="ASA II">ASA II</option>
                                        <option value="ASA III">ASA III</option>
                                        <option value="ASA IV">ASA IV</option>
                                        <option value="ASA V">ASA V</option>
                                        <option value="ASA VI">ASA VI</option>
                                    </select>
                                </div>

                                <div class="ok-pra-row">
                                    <label>Rencana Anestesi</label>
                                    <div class="ok-pra-check-group">
                                        <label><input type="checkbox" id="pra_rencana_anestesi_umum"> Umum</label>
                                        <label><input type="checkbox" id="pra_rencana_anestesi_spinal"> Spinal</label>
                                        <label><input type="checkbox" id="pra_rencana_anestesi_epidural"> Epidural</label>
                                    </div>
                                </div>

                                <div class="ok-pra-row">
                                    <label>Rencana Pemulihan</label>
                                    <div class="ok-pra-check-group">
                                        <label><input type="checkbox" id="pra_rencana_icu"> ICU</label>
                                        <label><input type="checkbox" id="pra_rencana_hcu"> HCU</label>
                                        <label><input type="checkbox" id="pra_rencana_ruang_perawatan"> Ruang Perawatan</label>
                                    </div>
                                </div>

                                <div class="ok-pra-row">
                                    <label>Manajemen Nyeri</label>
                                    <div class="ok-pra-check-group">
                                        <label><input type="checkbox" id="pra_rencana_nyeri_iv"> IV</label>
                                        <label><input type="checkbox" id="pra_rencana_nyeri_epidural"> Epidural</label>
                                        <label><input type="checkbox" id="pra_rencana_nyeri_pca"> PCA</label>
                                    </div>
                                </div>
                            </div>
                        </section>

                        <section class="ok-pra-section">
                            <div class="ok-pra-section-title">
                                <i class="fas fa-user-md"></i>
                                Dokter dan Catatan
                            </div>

                            <div class="ok-pra-form-rows">
                                <div class="ok-pra-row">
                                    <label>Dokter Anestesi</label>
                                    <input id="pra_dokter_anestesi_input" readonly>
                                </div>
                                <div class="ok-pra-row">
                                    <label>Tanggal Pengkajian</label>
                                    <input type="datetime-local" id="pra_tanggal_pengkajian">
                                </div>
                            </div>
                        </section>
                    </div>

                </form>
            </div>

            <div class="ok-pra-induksi-footer">
                <button type="button" class="ok-pra-btn secondary"
                    id="btnBatalPraInduksi">
                    <i class="fas fa-times"></i> Tutup
                </button>
                <button type="button" class="ok-pra-btn primary"
                    id="btnSimpanPraInduksi">
                    <i class="fas fa-save"></i> Simpan Pengkajian
                </button>
                <button type="button" class="ok-pra-btn primary"
                    id="btnUpdatePraInduksi" style="display:none">
                    <i class="fas fa-edit"></i> Update Pengkajian
                </button>
            </div>
        </div>
    </div>`;

    document.body.insertAdjacentHTML("beforeend", html);
    okPraInduksiState.modal = elPra("modalPraInduksi");
}

/* =========================================================
   EVENT
========================================================= */

function initEventPraInduksi() {
    elPra("btnTutupPraInduksi")?.addEventListener("click", tutupPraInduksi);
    elPra("btnBatalPraInduksi")?.addEventListener("click", tutupPraInduksi);

    elPra("btnSimpanPraInduksi")?.addEventListener("click", simpanPraInduksi);
    elPra("btnUpdatePraInduksi")?.addEventListener("click", updatePraInduksi);

    elPra("formPraInduksi")?.addEventListener("submit", event => {
        event.preventDefault();
    });

    document.addEventListener("keydown", event => {
        if (event.key === "Escape" &&
            okPraInduksiState.modal?.classList.contains("show")) {
            tutupPraInduksi();
        }
    });
    // Perubahan pilihan Ya/Tidak
    document.addEventListener("change", event => {
        if (
            event.target.matches(
                'input[name="pra_alkohol"], input[name="pra_transfusi"]'
            )
        ) {
            aturKeteranganRiwayatPra();
        }
    });
}

function tutupPraInduksi() {
    okPraInduksiState.modal?.classList.remove("show");
    document.body.classList.remove("ok-pra-induksi-open");
}

/* =========================================================
   BUKA MODAL DAN AMBIL DETAIL
========================================================= */

async function bukaPraInduksi(orderId, tombol = null) {
    if (!orderId) {
        notifikasiPra("warning", "Nomor order operasi tidak ditemukan.");
        return;
    }

    if (okPraInduksiState.sedangMemuat) return;

    okPraInduksiState.orderId = orderId;
    okPraInduksiState.tombolPemanggil = tombol;

    buatModalPraInduksi();
    resetFormPraInduksi();

    okPraInduksiState.modal.classList.add("show");
    document.body.classList.add("ok-pra-induksi-open");

    okPraInduksiState.sedangMemuat = true;
    tampilkanLoadingPra(true);

    try {
        const response = await fetch(
            `${OK_PRA_INDUKSI_API}/detail/${encodeURIComponent(orderId)}`,
            {
                method: "GET",
                credentials: "same-origin",
                headers: { "Accept": "application/json" }
            }
        );

        const result = await responsePra(response);

        if (!response.ok || !result.success) {
            throw new Error(result.msg || result.detail || "Gagal mengambil data Pra Induksi.");
        }

        if (result.requires_pra_anestesi) {
            tutupPraInduksi();
            notifikasiPra(
                "warning",
                result.msg || "Silakan lengkapi Pra Anestesi terlebih dahulu."
            );
            return;
        }

        const data = result.data || {};
        isiIdentitasPra(data);
        isiFormPraInduksi(data);

        okPraInduksiState.penunjang = data.penunjang || [];
        await muatPenunjangPraInduksi();

        aturModePraInduksi(data.exists === true || data.mode === "UPDATE");
    } catch (error) {
        console.error("BUKA PRA INDUKSI:", error);
        notifikasiPra("error", error.message);
    } finally {
        okPraInduksiState.sedangMemuat = false;
        tampilkanLoadingPra(false);
    }
}

/* =========================================================
   RESET
========================================================= */

function resetFormPraInduksi() {
    elPra("formPraInduksi")?.reset();

    okPraInduksiState.praInduksiId = null;
    okPraInduksiState.praAnestesiId = null;
    okPraInduksiState.penunjang = [];
    okPraInduksiState.dataPasien = null;
    okPraInduksiState.dataRencana = null;

    [
        "pra_ok_rencana_operasi_id",
        "pra_ok_pra_induksi_id",
        "pra_ok_asesmen_pra_anestesi_id",
        "pra_pasien_id",
        "pra_kunjungan_id",
        "pra_kunjungan_inap_id",
        "pra_dokter_anestesi_id"
    ].forEach(id => setPra(id, ""));

    ["pra_hasil_laboratorium", "pra_hasil_radiologi"].forEach(id => {
        const el = elPra(id);
        if (el) el.innerHTML = '<div class="ok-pra-empty">Belum ada data penunjang.</div>';
    });
}

function tampilkanLoadingPra(show) {
    const body = document.querySelector(".ok-pra-induksi-body");
    if (!body) return;
    body.classList.toggle("loading", show);
}

/* =========================================================
   IDENTITAS PASIEN DAN RENCANA OPERASI
========================================================= */

function isiIdentitasPra(data) {
    const pasien = data.pasien || {};
    const rencana = data.rencana_operasi || {};

    okPraInduksiState.dataPasien = pasien;
    okPraInduksiState.dataRencana = rencana;

    setPra("pra_pasien_id", pasien.pasien_id);
    setPra("pra_kunjungan_id", rencana.kunjungan_id);
    setPra("pra_kunjungan_inap_id", rencana.kunjungan_inap_id);
    setPra("pra_ok_rencana_operasi_id", rencana.ok_rencana_operasi_id);

    setPra("pra_no_rm", pasien.no_rm);
    setPra("pra_nama_pasien", pasien.nama_lengkap);
    setPra("pra_tanggal_lahir", formatTanggalPra(pasien.tanggal_lahir));
    setPra("pra_jenis_kelamin", pasien.jenis_kelamin);
    setPra("pra_alamat", pasien.alamat || pasien.alamat_lengkap);

    setPra("pra_nomor_rencana", rencana.ok_nomor_rencana);
    setPra("pra_dokter_bedah", rencana.dokter_bedah || rencana.nama_dokter_bedah);
    setPra("pra_dokter_anestesi", rencana.dokter_anestesi || rencana.nama_dokter_anestesi);
    setPra("pra_dokter_anestesi_input", rencana.dokter_anestesi || rencana.nama_dokter_anestesi);
    setPra("pra_dokter_anestesi_id", rencana.dokter_anestesi_id);
    setPra("pra_rencana_tindakan", rencana.nama_tindakan || rencana.rencana_tindakan);

    setTextPra(
        "praInduksiSubTitle",
        `RM ${pasien.no_rm || "-"} · Bedah Central`
    );
}

/* =========================================================
   ISI FORM
   Prioritas: data Pra Induksi tersimpan.
   Jika belum ada: gunakan Pra Anestesi sebagai nilai awal.
========================================================= */
function isiFormPraInduksi(data) {
    // =====================================================
    // SUMBER DATA
    // Prioritas: Pra Induksi tersimpan.
    // Jika belum ada: gunakan Pra Anestesi.
    // =====================================================

    const saved = data.pengkajian || null;
    const praAnestesi = data.asesmen_pra_anestesi || {};
    const sumber = saved || praAnestesi;

    okPraInduksiState.praInduksiId =
        saved?.ok_pra_induksi_id || null;

    okPraInduksiState.praAnestesiId =
        praAnestesi.ok_asesmen_pra_anestesi_id ||
        saved?.ok_asesmen_pra_anestesi_id ||
        null;

    setPra("pra_ok_pra_induksi_id", okPraInduksiState.praInduksiId);
    setPra("pra_ok_asesmen_pra_anestesi_id", okPraInduksiState.praAnestesiId);

    // =====================================================
    // DOKTER ANESTESI
    // =====================================================

    setPra(
        "pra_dokter_anestesi_input",
        praAnestesi.dokter_anestesi_nama ||
        sumber.dokter_anestesi_nama ||
        ""
    );

    setPra(
        "pra_dokter_anestesi_id",
        praAnestesi.dokter_anestesi_id ||
        sumber.dokter_anestesi_id ||
        ""
    );

    // =====================================================
    // FIELD FORM
    // =====================================================

    const fields = [
        "keluhan_utama",
        "jenis_alergi",
        "jenis_transfusi",
        "jenis_anestesi_regional",
        "jenis_teknik_khusus",
        "td_sistolik",
        "td_diastolik",
        "frekuensi_nadi",
        "suhu",
        "spo2",
        "frekuensi_nafas",
        "berat_badan",
        "tinggi_badan",
        "skala_nyeri",
        "klasifikasi_asa",
        "penunjang_ekg",
        "penunjang_lain",
        "tanggal_pengkajian"
    ];

    fields.forEach(field => {
        let value = sumber[field];

        if (field === "tanggal_pengkajian" && value) {
            value = String(value).replace(" ", "T").substring(0, 16);
        }

        setPra(`pra_${field}`, value);
    });

    // =====================================================
    // RIWAYAT ANESTESI
    // =====================================================

    setPra(
        "pra_riwayat_anestesi",
        saved?.riwayat_anestesi_keterangan ||
        praAnestesi.riwayat_anestesi ||
        ""
    );
    // KETERANGAN RIWAYAT MEROKOK
    setPra(
        "pra_riwayat_merokok",
        sumber.riwayat_merokok_detail || ""
    );

    // =====================================================
    // PEMERIKSAAN FISIK
    // =====================================================

    if (saved) {
        setPra("pra_jalan_nafas", saved.jalan_nafas);

        setPra(
            "pra_pemeriksaan_mulut",
            saved.keterangan_mulut || ""
        );

        setPra(
            "pra_pemeriksaan_tenggorokan",
            saved.keterangan_tenggorokan || ""
        );

        setPra(
            "pra_kelainan_tulang_belakang",
            saved.keterangan_tulang_belakang || ""
        );

        setPra(
            "pra_kelainan_jantung_paru",
            saved.keterangan_jantung_paru || ""
        );

        setPra(
            "pra_pemeriksaan_abdomen",
            saved.keterangan_abdomen || ""
        );

    } else {
        setPra(
            "pra_jalan_nafas",
            praAnestesi.pemeriksaan_jalan_nafas || ""
        );

        setPra(
            "pra_pemeriksaan_mulut",
            praAnestesi.pemeriksaan_gigi || ""
        );

        setPra("pra_pemeriksaan_tenggorokan", "");
        setPra("pra_kelainan_tulang_belakang", "");

        setPra(
            "pra_kelainan_jantung_paru",
            [
                praAnestesi.pemeriksaan_jantung
                    ? `Jantung: ${praAnestesi.pemeriksaan_jantung}`
                    : "",
                praAnestesi.pemeriksaan_paru
                    ? `Paru: ${praAnestesi.pemeriksaan_paru}`
                    : ""
            ].filter(Boolean).join("\n")
        );

        setPra("pra_pemeriksaan_abdomen", "");
    }

    // =====================================================
    // RADIO BUTTON
    // =====================================================

    const normalisasiStatus = value => {
        if (
            value === true ||
            value === 1 ||
            value === "1" ||
            String(value).toUpperCase() === "YA" ||
            String(value).toLowerCase() === "true"
        ) {
            return "YA";
        }

        return "TIDAK";
    };

    setRadioPra("pra_merokok", normalisasiStatus(sumber.riwayat_merokok));
    setRadioPra("pra_alkohol", normalisasiStatus(sumber.riwayat_alkohol));
    setRadioPra("pra_alergi", normalisasiStatus(sumber.riwayat_alergi));
    setRadioPra("pra_transfusi", normalisasiStatus(sumber.persiapan_transfusi));

    // =====================================================
    // KETERANGAN RIWAYAT
    // =====================================================

    setPra(
        "pra_riwayat_merokok",
        saved?.riwayat_merokok_detail ||
        praAnestesi.jumlah_merokok ||
        ""
    );

    setPra(
        "pra_riwayat_alkohol",
        saved && typeof saved.riwayat_alkohol_detail === "string"
            ? saved.riwayat_alkohol_detail
            : ""
    );

    setPra("pra_jenis_alergi", sumber.jenis_alergi || "");

    setPra(
        "pra_jenis_transfusi",
        saved && typeof saved.jenis_transfusi === "string"
            ? saved.jenis_transfusi
            : ""
    );

    // =========================================
    // RENCANA ANESTESI
    // =========================================
    
    setCheckPra(
        "pra_rencana_anestesi_umum",
        sumber.rencana_anestesi_umum
    );
    
    setCheckPra(
        "pra_rencana_anestesi_spinal",
        sumber.rencana_anestesi_spinal
    );
    
    setCheckPra(
        "pra_rencana_anestesi_epidural",
        sumber.rencana_anestesi_epidural
    );
    
    setCheckPra(
        "pra_anestesi_mac",
        sumber.rencana_anestesi_mac
    );
    
    setCheckPra(
        "pra_anestesi_nerve_blok",
        sumber.rencana_anestesi_nerve_block
    );
    
    setCheckPra(
        "pra_anestesi_regional",
        sumber.rencana_anestesi_regional
    );
    
    setCheckPra(
        "pra_anestesi_teknik_khusus",
        sumber.rencana_anestesi_teknik_khusus
    );

    // =====================================================
    // RENCANA PEMULIHAN
    // HANYA BOLEH SATU PILIHAN
    // =====================================================

    const pilihanPemulihan = [
        {
            id: "pra_rencana_icu",
            value: sumber.rencana_pemulihan_icu
        },
        {
            id: "pra_rencana_hcu",
            value: sumber.rencana_pemulihan_hcu
        },
        {
            id: "pra_rencana_ruang_perawatan",
            value: sumber.rencana_pemulihan_ruang_perawatan
        }
    ];

    // Kosongkan semua pilihan terlebih dahulu.
    pilihanPemulihan.forEach(item => {
        const element = elPra(item.id);
        if (element) element.checked = false;
    });

    // Ambil satu pilihan pertama yang bernilai true.
    const pemulihanTerpilih = pilihanPemulihan.find(item => {
        return (
            item.value === true ||
            item.value === 1 ||
            item.value === "1" ||
            item.value === "true"
        );
    });

    if (pemulihanTerpilih) {
        const element = elPra(pemulihanTerpilih.id);
        if (element) element.checked = true;
    }

    // =====================================================
    // MANAJEMEN NYERI
    // TETAP BOLEH LEBIH DARI SATU PILIHAN
    // =====================================================

    const checksNyeri = [
        "rencana_nyeri_iv",
        "rencana_nyeri_epidural",
        "rencana_nyeri_pca"
    ];

    checksNyeri.forEach(field => {
        setCheckPra(`pra_${field}`, sumber[field]);
    });

    // =====================================================
    // MODE AWAL
    // =====================================================

    setModeEditPraInduksi(false);
    aturKeteranganRiwayatPra();

    // Field tanpa pasangan sumber tetap bisa diisi.
    [
        "pra_pemeriksaan_tenggorokan",
        "pra_kelainan_tulang_belakang",
        "pra_pemeriksaan_abdomen"
    ].forEach(id => {
        const element = elPra(id);
        if (element) element.disabled = false;
    });

    // =====================================================
    // AKTIFKAN ATURAN SATU PILIHAN PEMULIHAN
    // =====================================================

    initRencanaPemulihanPra();
}


/* =========================================================
   MODE INSERT / UPDATE
========================================================= */

function aturModePraInduksi(isUpdate) {
    okPraInduksiState.mode = isUpdate ? "UPDATE" : "INSERT";

    elPra("btnSimpanPraInduksi").style.display = isUpdate ? "none" : "inline-flex";
    elPra("btnUpdatePraInduksi").style.display = isUpdate ? "inline-flex" : "none";
}

/* =========================================================
   PENUNJANG LABORATORIUM DAN RADIOLOGI
========================================================= */


async function muatPenunjangPraInduksi() {
    const data = Array.isArray(okPraInduksiState.penunjang)
        ? okPraInduksiState.penunjang
        : [];

    // =====================================================
    // FILTER PENUNJANG LABORATORIUM DAN RADIOLOGI
    // Mengikuti nama kolom tabel:
    // sumber_pemeriksaan
    // sumber_pemeriksaan_id
    // =====================================================

    const lab = data.filter(item =>
        String(item.sumber_pemeriksaan || "").toUpperCase() === "LABORATORIUM"
    );

    const rad = data.filter(item =>
        String(item.sumber_pemeriksaan || "").toUpperCase() === "RADIOLOGI"
    );

    // =====================================================
    // CONTAINER HASIL
    // =====================================================

    const containerLab = elPra("pra_hasil_laboratorium");
    const containerRad = elPra("pra_hasil_radiologi");

    if (!containerLab || !containerRad) return;

    containerLab.innerHTML =
        '<div class="ok-pra-loading">Memuat hasil laboratorium...</div>';

    containerRad.innerHTML =
        '<div class="ok-pra-loading">Memuat hasil radiologi...</div>';

    // =====================================================
    // AMBIL HASIL LABORATORIUM
    // =====================================================

    const hasilLab = await Promise.all(
        lab.map(async item => {
            try {
                const penunjangId = item.sumber_pemeriksaan_id;

                if (!penunjangId) {
                    throw new Error(
                        "ID pemeriksaan laboratorium tidak ditemukan."
                    );
                }

                const hasil = await ambilDetailPenunjangPra(
                    "LAB",
                    penunjangId
                );

                return {
                    item,
                    hasil
                };

            } catch (error) {
                console.error("GAGAL MEMUAT HASIL LAB:", error);

                return {
                    item,
                    error: error.message
                };
            }
        })
    );

    // =====================================================
    // AMBIL HASIL RADIOLOGI
    // =====================================================

    const hasilRad = await Promise.all(
        rad.map(async item => {
            try {
                const penunjangId = item.sumber_pemeriksaan_id;

                if (!penunjangId) {
                    throw new Error(
                        "ID pemeriksaan radiologi tidak ditemukan."
                    );
                }

                const hasil = await ambilDetailPenunjangPra(
                    "RAD",
                    penunjangId
                );

                return {
                    item,
                    hasil
                };

            } catch (error) {
                console.error("GAGAL MEMUAT HASIL RADIOLOGI:", error);

                return {
                    item,
                    error: error.message
                };
            }
        })
    );

    // =====================================================
    // TAMPILKAN HASIL LABORATORIUM
    // =====================================================

    containerLab.innerHTML = hasilLab.length
        ? hasilLab.map(renderLaboratoriumPra).join("")
        : '<div class="ok-pra-empty">Tidak ada pemeriksaan laboratorium.</div>';

    // =====================================================
    // TAMPILKAN HASIL RADIOLOGI
    // =====================================================

    containerRad.innerHTML = hasilRad.length
        ? hasilRad.map(renderRadiologiPra).join("")
        : '<div class="ok-pra-empty">Tidak ada pemeriksaan radiologi.</div>';
}


async function ambilDetailPenunjangPra(jenis, orderId) {
    if (!orderId) {
        throw new Error("Nomor pemeriksaan tidak tersedia.");
    }

    const response = await fetch(
        `/api/soap/serah-terima/penunjang/${jenis}/${encodeURIComponent(orderId)}`,
        {
            method: "GET",
            credentials: "same-origin",
            headers: {
                "Accept": "application/json"
            }
        }
    );

    const result = await responsePra(response);

    if (!response.ok || !result.success) {
        throw new Error(
            result.msg || "Hasil pemeriksaan tidak tersedia."
        );
    }

    return result.data || {};
}


function renderLaboratoriumPra(row) {

    if (row.error) {
        return `
            <div class="ok-pra-penunjang-card">
                <strong>
                    ${escapePra(row.item.nama_pemeriksaan || "Laboratorium")}
                </strong>

                <div class="ok-pra-error">
                    ${escapePra(row.error)}
                </div>
            </div>
        `;
    }

    const data = row.hasil || {};

    const groups = Array.isArray(data.groups)
        ? data.groups
        : [];

    if (!groups.length) {
        return `
            <div class="ok-pra-penunjang-card">
                <strong>
                    ${escapePra(row.item.nama_pemeriksaan || "Laboratorium")}
                </strong>

                <div class="ok-pra-empty">
                    Hasil laboratorium tidak tersedia.
                </div>
            </div>
        `;
    }

    let html = "";

    groups.forEach(group => {

        html += `
            <div class="ok-pra-lab-group">
                <strong>
                    ${escapePra(group.nama_jenis || "-")}
                </strong>
            </div>
        `;

        const pemeriksaan = Array.isArray(group.pemeriksaan)
            ? group.pemeriksaan
            : [];

        pemeriksaan.forEach(item => {

            html += `
                <div class="ok-pra-lab-pemeriksaan">
                    ${escapePra(item.nama_pemeriksaan || "-")}
                </div>
            `;

            const detail = Array.isArray(item.detail)
                ? item.detail
                : [];

            detail.forEach(hasil => {

                const flag = String(
                    hasil.flag || ""
                ).toUpperCase();

                const classFlag =
                    flag === "H" ? "lab-high" :
                    flag === "L" ? "lab-low" :
                    flag === "N" ? "lab-normal" : "";

                html += `
                    <div class="ok-pra-lab-row ${classFlag}">

                        <div class="ok-pra-lab-nama">
                            ${escapePra(hasil.nama_detail || "-")}
                        </div>

                        <div class="ok-pra-lab-nilai">
                            <strong>
                                ${escapePra(hasil.nilai ?? "-")}
                            </strong>

                            ${escapePra(hasil.satuan || "")}
                        </div>

                        <div class="ok-pra-lab-normal">
                            ${escapePra(hasil.nilai_normal || "-")}
                        </div>

                        <div class="ok-pra-lab-flag">
                            ${escapePra(hasil.flag || "")}
                        </div>

                    </div>
                `;
            });

        });

    });

    return `
        <div class="ok-pra-penunjang-card">

            <div class="ok-pra-penunjang-heading">
                <strong>
                    ${escapePra(row.item.nama_pemeriksaan || "Laboratorium")}
                </strong>
            </div>

            <div class="ok-pra-lab-wrapper">

                <div class="ok-pra-lab-header">
                    <div>Parameter</div>
                    <div>Hasil</div>
                    <div>Nilai Normal</div>
                    <div>Flag</div>
                </div>

                ${html}

            </div>

        </div>
    `;
}


function renderRadiologiPra(row) {

    if (row.error) {
        return `
            <div class="ok-pra-penunjang-card">
                <strong>
                    ${escapePra(row.item.nama_pemeriksaan || "Radiologi")}
                </strong>

                <div class="ok-pra-error">
                    ${escapePra(row.error)}
                </div>
            </div>
        `;
    }

    const data = row.hasil || {};

    const detail = Array.isArray(data.detail)
        ? data.detail
        : [];

    if (!detail.length) {
        return `
            <div class="ok-pra-penunjang-card">
                <strong>
                    ${escapePra(row.item.nama_pemeriksaan || "Radiologi")}
                </strong>

                <div class="ok-pra-empty">
                    Hasil radiologi tidak tersedia.
                </div>
            </div>
        `;
    }

    let html = "";

    detail.forEach(rad => {

        html += `
            <div class="ok-pra-rad-detail">

                <div class="ok-pra-rad-title">
                    <strong>
                        ${escapePra(rad.nama || "-")}
                    </strong>
                </div>
        `;

        const hasilList = Array.isArray(rad.hasil_pemeriksaan)
            ? rad.hasil_pemeriksaan
            : [];

        hasilList.forEach(hasil => {

            html += `
                <div class="ok-pra-rad-result">

                    ${hasil.hasil ? `
                        <div class="ok-pra-rad-line">
                            <strong>Hasil Pemeriksaan:</strong>
                            <p>${escapePra(hasil.hasil)}</p>
                        </div>
                    ` : ""}

                    ${hasil.kesimpulan ? `
                        <div class="ok-pra-rad-line">
                            <strong>Kesimpulan:</strong>
                            <p>${escapePra(hasil.kesimpulan)}</p>
                        </div>
                    ` : ""}

                    ${hasil.keterangan ? `
                        <div class="ok-pra-rad-line">
                            <strong>Keterangan:</strong>
                            <p>${escapePra(hasil.keterangan)}</p>
                        </div>
                    ` : ""}

                </div>
            `;

            // FOTO RADIOLOGI BERADA DI DALAM HASIL PEMERIKSAAN
            const fotoList = Array.isArray(hasil.foto)
                ? hasil.foto
                : [];

            if (fotoList.length) {

                html += `
                    <div class="ok-pra-rad-images">
                `;

                fotoList.forEach(foto => {

                    const url =
                        foto.foto_url ||
                        foto.url ||
                        foto.gambar_url;

                    if (!url) return;

                    html += `
                        <div class="ok-pra-rad-image">

                            <a
                                href="${escapePra(url)}"
                                target="_blank"
                                rel="noopener"
                            >
                                <img
                                    src="${escapePra(url)}"
                                    alt="${escapePra(
                                        foto.nama || "Foto Radiologi"
                                    )}"
                                    loading="lazy"
                                >
                            </a>

                            <small>
                                ${escapePra(
                                    foto.nama_file ||
                                    foto.nama ||
                                    foto.gambar_nama ||
                                    "Foto Radiologi"
                                )}
                            </small>

                        </div>
                    `;
                });

                html += `
                    </div>
                `;
            }

        });

        html += `
            </div>
        `;

    });

    return `
        <div class="ok-pra-penunjang-card ok-pra-rad-card">

            <div class="ok-pra-penunjang-heading">
                <strong>
                    ${escapePra(row.item.nama_pemeriksaan || "Radiologi")}
                </strong>
            </div>

            <div class="ok-pra-rad-wrapper">
                ${html}
            </div>

        </div>
    `;
}



/* =========================================================
   AMBIL PAYLOAD FORM
========================================================= */
function payloadPraInduksi() {
    return {
        ok_rencana_operasi_id: valPra("pra_ok_rencana_operasi_id"),
        ok_asesmen_pra_anestesi_id: valPra("pra_ok_asesmen_pra_anestesi_id"),

        // =========================================
        // DOKTER ANESTESI
        // =========================================

        dokter_anestesi_id: valPra("pra_dokter_anestesi_id") || null,

        // =========================================
        // RIWAYAT DAN PERSIAPAN
        // =========================================

        keluhan_utama: valPra("pra_keluhan_utama"),

        // Belum ada pilihan Ya/Tidak pada form Riwayat Anestesi
        riwayat_anestesi: null,
        riwayat_anestesi_keterangan: valPra("pra_riwayat_anestesi"),

        riwayat_merokok: getRadioPra("pra_merokok"),
        riwayat_merokok_detail: valPra("pra_riwayat_merokok"),
        riwayat_alkohol: getRadioPra("pra_alkohol"),
        riwayat_alkohol_detail: valPra("pra_riwayat_alkohol"),
        riwayat_alergi: getRadioPra("pra_alergi"),
        jenis_alergi: valPra("pra_jenis_alergi"),
        persiapan_transfusi: getRadioPra("pra_transfusi"),
        jenis_transfusi: valPra("pra_jenis_transfusi"),
        jenis_anestesi_regional: valPra("pra_jenis_anestesi_regional"),
        jenis_teknik_khusus: valPra("pra_jenis_teknik_khusus"),
        // =========================================
        // RENCANA ANESTESI
        // Mengambil checkbox dari HTML Rencana Anestesi
        // =========================================

        rencana_anestesi_umum:
            elPra("pra_rencana_anestesi_umum")?.checked ?? false,

        rencana_anestesi_spinal:
            elPra("pra_rencana_anestesi_spinal")?.checked ?? false,

        rencana_anestesi_epidural:
            elPra("pra_rencana_anestesi_epidural")?.checked ?? false,

        rencana_anestesi_mac:
            elPra("pra_anestesi_mac")?.checked ?? false,

        rencana_anestesi_nerve_block:
            elPra("pra_anestesi_nerve_blok")?.checked ?? false,

        rencana_anestesi_regional:
            elPra("pra_anestesi_regional")?.checked ?? false,

        rencana_anestesi_teknik_khusus:
            elPra("pra_anestesi_teknik_khusus")?.checked ?? false,

        // =========================================
        // TANDA VITAL
        // =========================================

        td_sistolik: valPra("pra_td_sistolik") || null,
        td_diastolik: valPra("pra_td_diastolik") || null,
        frekuensi_nadi: valPra("pra_frekuensi_nadi") || null,
        suhu: valPra("pra_suhu") || null,
        spo2: valPra("pra_spo2") || null,
        frekuensi_nafas: valPra("pra_frekuensi_nafas") || null,
        berat_badan: valPra("pra_berat_badan") || null,
        tinggi_badan: valPra("pra_tinggi_badan") || null,
        skala_nyeri: valPra("pra_skala_nyeri") || null,

        // =========================================
        // PEMERIKSAAN FISIK
        // BOOLEAN = STATUS
        // TEXT = KETERANGAN
        // =========================================

        jalan_nafas: valPra("pra_jalan_nafas"),

        pemeriksaan_mulut: null,
        keterangan_mulut: valPra("pra_pemeriksaan_mulut"),

        pemeriksaan_tenggorokan: null,
        keterangan_tenggorokan: valPra("pra_pemeriksaan_tenggorokan"),

        kelainan_tulang_belakang: null,
        keterangan_tulang_belakang: valPra("pra_kelainan_tulang_belakang"),

        kelainan_jantung_paru: null,
        keterangan_jantung_paru: valPra("pra_kelainan_jantung_paru"),

        pemeriksaan_abdomen: null,
        keterangan_abdomen: valPra("pra_pemeriksaan_abdomen"),

        // =========================================
        // KLASIFIKASI ASA
        // =========================================

        klasifikasi_asa: valPra("pra_klasifikasi_asa"),

        // =========================================
        // RENCANA PEMULIHAN
        // =========================================

        rencana_pemulihan_icu: elPra("pra_rencana_icu")?.checked || false,
        rencana_pemulihan_hcu: elPra("pra_rencana_hcu")?.checked || false,
        rencana_pemulihan_ruang_perawatan: elPra("pra_rencana_ruang_perawatan")?.checked || false,

        // =========================================
        // MANAJEMEN NYERI
        // =========================================

        rencana_nyeri_iv: elPra("pra_rencana_nyeri_iv")?.checked || false,
        rencana_nyeri_epidural: elPra("pra_rencana_nyeri_epidural")?.checked || false,
        rencana_nyeri_pca: elPra("pra_rencana_nyeri_pca")?.checked || false,

        // =========================================
        // PEMERIKSAAN PENUNJANG
        // =========================================

        // =========================================
        // DETAIL PEMERIKSAAN PENUNJANG
        // =========================================
            
        penunjang: (okPraInduksiState.penunjang || []).map(item => ({
            jenis_pemeriksaan: item.jenis_pemeriksaan || "LAIN_LAIN",
        
            sumber_pemeriksaan:
                item.sumber_pemeriksaan ||
                item.sumber_penunjang ||
                "",
        
            sumber_pemeriksaan_id:
                item.sumber_pemeriksaan_id ||
                item.penunjang_id ||
                null,
        
            keterangan:
                item.keterangan ||
                item.catatan ||
                null
        })),

        penunjang_ekg: valPra("pra_penunjang_ekg"),
        penunjang_lain: valPra("pra_penunjang_lain"),


        tanggal_pengkajian: valPra("pra_tanggal_pengkajian") || null
    };
}


function normalisasiBooleanPra(value) {
    if (value === true || value === 1 || value === "1") {
        return true;
    }

    if (value === false || value === 0 || value === "0") {
        return false;
    }

    if (value === "YA" || value === "ya") {
        return true;
    }

    if (value === "TIDAK" || value === "tidak" || value === "" || value == null) {
        return null;
    }

    return null;
}


function validasiPraInduksi(payload) {
    if (!payload.ok_rencana_operasi_id) {
        return "Rencana operasi tidak ditemukan.";
    }

    if (!payload.ok_asesmen_pra_anestesi_id) {
        return "Referensi Pra Anestesi tidak ditemukan.";
    }

    if (!payload.klasifikasi_asa) {
        return "Silakan pilih klasifikasi ASA.";
    }

    if (!payload.tanggal_pengkajian) {
        return "Tanggal Pengkajian wajib diisi.";
    }

    return "";
}

/* =========================================================
   SIMPAN
========================================================= */

async function simpanPraInduksi() {
    if (okPraInduksiState.sedangMenyimpan) return;

    const payload = payloadPraInduksi();
    console.log("CEK PAYLOAD JENIS ANESTESI:", {
        umum: payload.rencana_anestesi_umum,
        mac: payload.rencana_anestesi_mac,
        nerve_block: payload.rencana_anestesi_nerve_block,
        regional: payload.rencana_anestesi_regional,
        teknik_khusus: payload.rencana_anestesi_teknik_khusus
    });
    const error = validasiPraInduksi(payload);

    if (error) {
        Swal.fire({
            icon: "warning",
            title: "Pengkajian Belum Lengkap",
            text: error,
            confirmButtonText: "OK",
            heightAuto: false,
            target: document.body,
            didOpen: () => {
                const container = Swal.getContainer();
                if (container) {
                    container.style.zIndex = "20000";
                }
            }
        });
        return;
    }

    okPraInduksiState.sedangMenyimpan = true;
    tombolPraLoading(true);

    try {
        const response = await fetch(`${OK_PRA_INDUKSI_API}/simpan`, {
            method: "POST",
            credentials: "same-origin",
            headers: {
                "Content-Type": "application/json",
                "Accept": "application/json"
            },
            body: JSON.stringify(payload)
        });

        const result = await responsePra(response);

        if (!response.ok || !result.success) {
            throw new Error(result.msg || "Gagal menyimpan Pengkajian Pra Induksi.");
        }

        notifikasiPra("success", result.msg || "Pengkajian Pra Induksi berhasil disimpan.");

        if (result.data?.ok_pra_induksi_id) {
            okPraInduksiState.praInduksiId = result.data.ok_pra_induksi_id;
        }

        tutupPraInduksi();
    } catch (error) {
        console.error("SIMPAN PRA INDUKSI:", error);
        notifikasiPra("error", error.message);
    } finally {
        okPraInduksiState.sedangMenyimpan = false;
        tombolPraLoading(false);
    }
}

/* =========================================================
   UPDATE
========================================================= */

async function updatePraInduksi() {
    if (okPraInduksiState.sedangMenyimpan) return;

    const id = okPraInduksiState.praInduksiId ||
        valPra("pra_ok_pra_induksi_id");

    if (!id) {
        notifikasiPra("warning", "ID Pengkajian Pra Induksi tidak ditemukan.");
        return;
    }

    const payload = payloadPraInduksi();
    const error = validasiPraInduksi(payload);

    if (error) {
        notifikasiPra("warning", error);
        return;
    }

    okPraInduksiState.sedangMenyimpan = true;
    tombolPraLoading(true);

    try {
        const response = await fetch(
            `${OK_PRA_INDUKSI_API}/update/${encodeURIComponent(id)}`,
            {
                method: "PUT",
                credentials: "same-origin",
                headers: {
                    "Content-Type": "application/json",
                    "Accept": "application/json"
                },
                body: JSON.stringify(payload)
            }
        );

        const result = await responsePra(response);

        if (!response.ok || !result.success) {
            throw new Error(result.msg || "Gagal memperbarui Pengkajian Pra Induksi.");
        }

        notifikasiPra("success", result.msg || "Pengkajian Pra Induksi berhasil diperbarui.");
        tutupPraInduksi();
    } catch (error) {
        console.error("UPDATE PRA INDUKSI:", error);
        notifikasiPra("error", error.message);
    } finally {
        okPraInduksiState.sedangMenyimpan = false;
        tombolPraLoading(false);
    }
}

function tombolPraLoading(loading) {
    const simpan = elPra("btnSimpanPraInduksi");
    const update = elPra("btnUpdatePraInduksi");

    [simpan, update].forEach(button => {
        if (!button) return;
        button.disabled = loading;
        button.classList.toggle("loading", loading);
    });
}

/* =========================================================
   ALIAS PEMANGGIL
   Gunakan dari tombol daftar rencana operasi:
   onclick="bukaPraInduksi(orderId, this)"
========================================================= */

window.bukaPraInduksi = bukaPraInduksi;
window.tutupPraInduksi = tutupPraInduksi;



function setModeEditPraInduksi(enabled = false) {
    const modal = okPraInduksiState.modal;
    if (!modal) return;

    // Field yang berasal dari Pra Anestesi
    const fieldIds = [
        "pra_riwayat_anestesi",
        "pra_riwayat_merokok",
        "pra_jenis_alergi",
        "pra_jenis_anestesi_regional",
        "pra_jenis_teknik_khusus",
        "pra_td_sistolik",
        "pra_td_diastolik",
        "pra_frekuensi_nadi",
        "pra_suhu",
        "pra_frekuensi_nafas",
        "pra_jalan_nafas",
        "pra_pemeriksaan_mulut",
        "pra_kelainan_jantung_paru",
        "pra_klasifikasi_asa",
        "pra_penunjang_ekg",
        "pra_penunjang_lain",
        "pra_anestesi_umum",
        "pra_anestesi_mac",
        "pra_anestesi_nerve_blok",
        "pra_anestesi_regional",
        "pra_anestesi_teknik_khusus"
    ];

    fieldIds.forEach(id => {
        const element = modal.querySelector(`#${id}`);
        if (!element) return;

        element.disabled = !enabled;
    });
}

// =====================================================
// AKTIF / NONAKTIF KETERANGAN ALKOHOL DAN TRANSFUSI
// =====================================================

function aturKeteranganRiwayatPra() {
    const mapping = [
        {
            radio: "pra_alkohol",
            input: "pra_riwayat_alkohol"
        },
        {
            radio: "pra_transfusi",
            input: "pra_jenis_transfusi"
        }
    ];

    mapping.forEach(item => {
        const status = getRadioPra(item.radio);
        const input = elPra(item.input);

        if (!input) return;

        // Hanya aktif jika memilih YA.
        input.disabled = status !== "YA";
    });
}

function initRencanaPemulihanPra() {
    const pilihan = [
        "pra_rencana_icu",
        "pra_rencana_hcu",
        "pra_rencana_ruang_perawatan"
    ];

    pilihan.forEach(id => {
        const el = elPra(id);
        if (!el) return;

        el.onchange = function () {
            if (!this.checked) return;

            // Jika satu dipilih, dua lainnya dilepas.
            pilihan.forEach(idLain => {
                if (idLain === id) return;

                const elLain = elPra(idLain);
                if (elLain) elLain.checked = false;
            });
        };
    });
}