/* =========================================================
   DSMARTHEALTH
   BEDAH CENTRAL
   ASESMEN PRA ANESTESI / PRA SEDASI
   RM 035 - PRISCILLA MEDICAL CENTER
========================================================= */


/* =========================================================
   STATE
========================================================= */

const okAsesmenPraAnestesiState = {
    modal: null,
    sedangMemuat: false,
    sedangMenyimpan: false,
    sedangUpdate: false,

    dataPasien: null,
    penunjang: [],
    tombolPemanggil: null,

    mode: "INSERT",
    asesmenId: null
};


const OK_ASESMEN_PRA_ANESTESI_API =
    "/api/ok/asesmen-pra-anestesi";


/* =========================================================
   INITIALIZE
========================================================= */

document.addEventListener("DOMContentLoaded", function () {
    initAsesmenPraAnestesi();
});
function elAsesmenAnestesi(id) {
    return document.getElementById(id);
}


// Ambil nilai input biasa
function nilaiAsesmenAnestesi(id) {
    const element = elAsesmenAnestesi(id);
    return element ? element.value.trim() : "";
}


// Ambil teks tanpa menghilangkan spasi dan baris baru
function teksAsesmenAnestesi(id) {
    const element = elAsesmenAnestesi(id);
    return element ? element.value : "";
}

function initAsesmenPraAnestesi() {
    buatModalAsesmenPraAnestesi();
    initEventAsesmenPraAnestesi();
}


/* =========================================================
   HELPER ELEMENT
========================================================= */

function elAsesmenAnestesi(id) {
    return document.getElementById(id);
}


function teksAsesmenAnestesi(id) {
    const element = elAsesmenAnestesi(id);
    return element ? element.value : "";
}


function escapeHtmlAnestesi(value) {
    return String(value ?? "").replace(/[&<>"']/g, function (char) {
        return {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        }[char];
    });
}


function setValueAnestesi(id, value) {
    const element = elAsesmenAnestesi(id);

    if (element) {
        element.value = value ?? "";
    }
}


function setRadioAnestesi(name, value) {
    const radios = document.querySelectorAll(
        `input[name="${name}"]`
    );

    radios.forEach(function (radio) {
        radio.checked =
            String(radio.value) === String(value);
    });
}


function getRadioAnestesi(name) {
    const checked = document.querySelector(
        `input[name="${name}"]:checked`
    );

    return checked ? checked.value : "";
}


function formatTanggalAnestesi(value) {
    if (!value) return "";

    const tanggal = String(value).substring(0, 10);
    const bagian = tanggal.split("-");

    if (bagian.length !== 3) return value;

    return `${bagian[2]}-${bagian[1]}-${bagian[0]}`;
}


function radioBool(name) {
    const value = getRadioAnestesi(name);

    if (value === "YA" || value === "true") return true;
    if (value === "TIDAK" || value === "false") return false;

    return null;
}


function numberOrNull(id) {
    const value = nilaiAsesmenAnestesi(id);

    if (value === "") return null;

    const number = Number(value);

    return Number.isFinite(number) ? number : null;
}


async function bacaResponseJsonAnestesi(response) {
    const text = await response.text();

    try {
        return JSON.parse(text);
    } catch (error) {
        console.error("RESPONS API BUKAN JSON:", text);

        throw new Error(
            "Respons server bukan JSON. Periksa endpoint API dan log Flask."
        );
    }
}


/* =========================================================
   MODAL HTML
========================================================= */

function buatModalAsesmenPraAnestesi() {

    if (elAsesmenAnestesi("modalAsesmenPraAnestesi")) {
        return;
    }

    const html = `

        <div
            class="ok-asesmen-anestesi-overlay"
            id="modalAsesmenPraAnestesi"
        >

            <div class="ok-asesmen-anestesi-modal">

                <!-- HEADER -->
                <div class="ok-asesmen-anestesi-header">

                    <div class="ok-asesmen-anestesi-header-title">

                        <div class="ok-asesmen-anestesi-icon">
                            <i class="fas fa-syringe"></i>
                        </div>

                        <div>
                            <h3>Asesmen Pra Anestesi / Pra Sedasi</h3>
                            <span>RM 035 · Bedah Central</span>
                        </div>

                    </div>

                    <button
                        type="button"
                        class="ok-asesmen-anestesi-close"
                        id="btnTutupAsesmenPraAnestesi"
                    >
                        <i class="fas fa-times"></i>
                    </button>

                </div>


                <!-- BODY -->
                <div class="ok-asesmen-anestesi-body">

                    <form
                        id="formAsesmenPraAnestesi"
                        autocomplete="off"
                    >

                        <!-- HIDDEN -->
                        <input type="hidden" id="anestesi_ok_rencana_operasi_id">
                        <input type="hidden" id="anestesi_ok_asesmen_pra_anestesi_id">
                        <input type="hidden" id="anestesi_kunjungan_id">
                        <input type="hidden" id="anestesi_kunjungan_inap_id">
                        <input type="hidden" id="anestesi_pasien_id">
                        <input type="hidden" id="anestesi_dokter_anestesi_id">


                        <!-- ================================================= -->
                        <!-- IDENTITAS PASIEN DAN RENCANA OPERASI -->
                        <!-- ================================================= -->

                        <div class="ok-anestesi-top-grid">

                            <!-- IDENTITAS PASIEN -->
                            <div class="ok-anestesi-section">

                                <div class="ok-anestesi-section-title">
                                    <i class="fas fa-user-injured"></i>
                                    Identitas Pasien
                                </div>

                                <div class="ok-anestesi-identity-grid">

                                    <div class="ok-anestesi-field">
                                        <label>No. RM</label>
                                        <input
                                            type="text"
                                            id="anestesi_no_rm"
                                            readonly
                                        >
                                    </div>

                                    <div class="ok-anestesi-field">
                                        <label>Nama Pasien</label>
                                        <input
                                            type="text"
                                            id="anestesi_nama_pasien"
                                            readonly
                                        >
                                    </div>

                                    <div class="ok-anestesi-field">
                                        <label>Tanggal Lahir</label>
                                        <input
                                            type="text"
                                            id="anestesi_tanggal_lahir"
                                            readonly
                                        >
                                    </div>

                                    <div class="ok-anestesi-field">
                                        <label>Jenis Kelamin</label>
                                        <input
                                            type="text"
                                            id="anestesi_jenis_kelamin"
                                            readonly
                                        >
                                    </div>

                                    <div class="ok-anestesi-field ok-anestesi-full">
                                        <label>Alamat</label>
                                        <input
                                            type="text"
                                            id="anestesi_alamat"
                                            readonly
                                        >
                                    </div>

                                </div>

                            </div>


                            <!-- RENCANA OPERASI -->
                            <div class="ok-anestesi-section">

                                <div class="ok-anestesi-section-title">
                                    <i class="fas fa-clipboard-list"></i>
                                    Rencana Operasi
                                </div>

                                <div class="ok-anestesi-field">
                                    <label>Nomor Rencana Operasi</label>
                                    <input
                                        type="text"
                                        id="anestesi_nomor_rencana"
                                        readonly
                                    >
                                </div>

                            </div>

                        </div>


                        <!-- ================================================= -->
                        <!-- AREA UTAMA -->
                        <!-- ================================================= -->

                        <div class="ok-anestesi-main-grid">


                            <!-- ================================================= -->
                            <!-- RIWAYAT DAN PERSIAPAN -->
                            <!-- ================================================= -->

                            <div class="ok-anestesi-section">

                                <div class="ok-anestesi-section-title">
                                    <i class="fas fa-notes-medical"></i>
                                    Riwayat dan Persiapan
                                </div>


                                <!-- RIWAYAT PENYAKIT -->
                                <div class="ok-anestesi-field">
                                    <label>Riwayat Penyakit</label>
                                    <textarea
                                        id="anestesi_riwayat_penyakit"
                                        rows="2"
                                        placeholder="Tuliskan riwayat penyakit pasien..."
                                    ></textarea>
                                </div>

                                <div class="ok-anestesi-field">
                                    <label>Riwayat Penyakit Keluarga</label>
                                    <textarea
                                        id="anestesi_riwayat_penyakit_keluarga"
                                        rows="2"
                                        placeholder="Tuliskan riwayat penyakit keluarga..."
                                    ></textarea>
                                </div>

                                <div class="ok-anestesi-field">
                                    <label>Riwayat Anestesi</label>
                                    <textarea
                                        id="anestesi_riwayat_anestesi"
                                        rows="2"
                                        placeholder="Tuliskan riwayat anestesi sebelumnya..."
                                    ></textarea>
                                </div>


                                <!-- RIWAYAT ALERGI -->
                                <div class="ok-anestesi-choice-row">

                                    <div class="ok-anestesi-choice-label">
                                        Riwayat Alergi
                                    </div>

                                    <div class="ok-anestesi-radio-row">

                                        <label>
                                            <input
                                                type="radio"
                                                name="anestesi_alergi"
                                                value="TIDAK"
                                            >
                                            Tidak
                                        </label>

                                        <label>
                                            <input
                                                type="radio"
                                                name="anestesi_alergi"
                                                value="YA"
                                            >
                                            Ya
                                        </label>

                                    </div>

                                    <div class="ok-anestesi-field">
                                        <label>Jenis Alergi</label>
                                        <textarea
                                            id="anestesi_jenis_alergi"
                                            rows="3"
                                            placeholder="Sebutkan jenis alergi..."
                                        ></textarea>
                                    </div>

                                </div>


                                <!-- RIWAYAT MEROKOK -->
                                <div class="ok-anestesi-choice-row">

                                    <div class="ok-anestesi-choice-label">
                                        Riwayat Merokok
                                    </div>

                                    <div class="ok-anestesi-radio-row">

                                        <label>
                                            <input
                                                type="radio"
                                                name="anestesi_merokok"
                                                value="TIDAK"
                                            >
                                            Tidak
                                        </label>

                                        <label>
                                            <input
                                                type="radio"
                                                name="anestesi_merokok"
                                                value="YA"
                                            >
                                            Ya
                                        </label>

                                    </div>

                                    <div class="ok-anestesi-field">
                                        <label>Jumlah / Keterangan</label>
                                        <input
                                            type="text"
                                            id="anestesi_jumlah_merokok"
                                            placeholder="Contoh: 1 bungkus per hari"
                                        >
                                    </div>

                                </div>


                                <!-- MAKAN TERAKHIR -->
                                <div class="ok-anestesi-choice-row">

                                    <div class="ok-anestesi-choice-label">
                                        Makan Terakhir
                                    </div>

                                    <div class="ok-anestesi-radio-row">

                                        <label>
                                            <input
                                                type="radio"
                                                name="anestesi_makan_terakhir"
                                                value="TIDAK"
                                            >
                                            Tidak
                                        </label>

                                        <label>
                                            <input
                                                type="radio"
                                                name="anestesi_makan_terakhir"
                                                value="YA"
                                            >
                                            Ya
                                        </label>

                                    </div>

                                    <div class="ok-anestesi-inline-grid">

                                        <div class="ok-anestesi-field">
                                            <label>Jam Makan Terakhir</label>
                                            <input
                                                type="time"
                                                id="anestesi_jam_makan_terakhir"
                                            >
                                        </div>

                                        <div class="ok-anestesi-field">
                                            <label>Jumlah / Keterangan</label>
                                            <input
                                                type="text"
                                                id="anestesi_jumlah_makan_terakhir"
                                                placeholder="Contoh: 1 porsi nasi"
                                            >
                                        </div>

                                    </div>

                                </div>

                            </div>


                            <!-- ================================================= -->
                            <!-- PEMERIKSAAN FISIK DAN TANDA VITAL -->
                            <!-- ================================================= -->

                            <div class="ok-anestesi-right-column">

                                <!-- PEMERIKSAAN FISIK -->
                                <div class="ok-anestesi-section">

                                    <div class="ok-anestesi-section-title">
                                        <i class="fas fa-stethoscope"></i>
                                        Pemeriksaan Fisik
                                    </div>

                                    <div class="ok-anestesi-grid">

                                        <div class="ok-anestesi-field">
                                            <label>Gigi</label>
                                            <textarea
                                                id="anestesi_pemeriksaan_gigi"
                                                rows="2"
                                            ></textarea>
                                        </div>

                                        <div class="ok-anestesi-field">
                                            <label>Jalan Napas</label>
                                            <textarea
                                                id="anestesi_pemeriksaan_jalan_napas"
                                                rows="2"
                                            ></textarea>
                                        </div>

                                        <div class="ok-anestesi-field">
                                            <label>Jantung</label>
                                            <textarea
                                                id="anestesi_pemeriksaan_jantung"
                                                rows="2"
                                            ></textarea>
                                        </div>

                                        <div class="ok-anestesi-field">
                                            <label>Paru</label>
                                            <textarea
                                                id="anestesi_pemeriksaan_paru"
                                                rows="2"
                                            ></textarea>
                                        </div>

                                        <div class="ok-anestesi-field">
                                            <label>Ekstremitas</label>
                                            <textarea
                                                id="anestesi_pemeriksaan_ekstremitas"
                                                rows="2"
                                            ></textarea>
                                        </div>

                                        <div class="ok-anestesi-field">
                                            <label>Lain-lain</label>
                                            <textarea
                                                id="anestesi_pemeriksaan_lain"
                                                rows="2"
                                            ></textarea>
                                        </div>

                                    </div>

                                </div>


                                <!-- TANDA VITAL -->
                                <div class="ok-anestesi-section">

                                    <div class="ok-anestesi-section-title">
                                        <i class="fas fa-heartbeat"></i>
                                        Tanda Vital
                                    </div>

                                    <div class="ok-anestesi-vital-grid">
                                        
                                        <div class="ok-anestesi-field">
                                            <label>Tekanan Darah (mmHg)</label>
                                        
                                            <div class="ok-anestesi-td-wrapper">
                                                <input
                                                    type="number"
                                                    id="anestesi_td_sistolik"
                                                    placeholder="Sistolik"
                                                    min="0"
                                                >
                                        
                                                <span class="ok-anestesi-td-separator">/</span>
                                        
                                                <input
                                                    type="number"
                                                    id="anestesi_td_diastolik"
                                                    placeholder="Diastolik"
                                                    min="0"
                                                >
                                            </div>
                                        </div>


                                        <div class="ok-anestesi-field">
                                            <label>Nadi (/menit)</label>
                                            <input
                                                type="number"
                                                id="anestesi_frekuensi_nadi"
                                                min="0"
                                                step="0.01"
                                                placeholder="x/menit"
                                            >
                                        </div>

                                        <div class="ok-anestesi-field">
                                            <label>RR (/menit)</label>
                                            <input
                                                type="number"
                                                id="anestesi_frekuensi_napas"
                                                min="0"
                                                step="0.01"
                                                placeholder="x/menit"
                                            >
                                        </div>

                                        <div class="ok-anestesi-field">
                                            <label>Suhu (°C)</label>
                                            <input
                                                type="number"
                                                id="anestesi_suhu"
                                                step="0.01"
                                                placeholder="36.5"
                                            >
                                        </div>

                                        <div class="ok-anestesi-field">
                                            <label>Skor Nyeri (0–10)</label>
                                            <input
                                                type="text"
                                                id="anestesi_skor_nyeri"
                                                placeholder="0 - 10"
                                            >
                                        </div>

                                    </div>

                                </div>

                            </div>

                        </div>


                        <!-- ================================================= -->
                        <!-- PEMERIKSAAN PENUNJANG -->
                        <!-- ================================================= -->                        
                        <div class="ok-anestesi-section">

                            <div class="ok-anestesi-section-title">
                                <i class="fas fa-microscope"></i>
                                Pemeriksaan Penunjang
                            </div>

                            <div class="ok-anestesi-grid">

                                <!-- LABORATORIUM -->
                                <div class="ok-anestesi-field">
                                    <label>
                                        <i class="fas fa-flask"></i>
                                        Laboratorium
                                    </label>
                                    <div
                                        id="anestesi_hasil_laboratorium"
                                        class="ok-anestesi-hasil-penunjang"
                                    >
                                        <div class="text-muted">
                                            Hasil laboratorium akan ditampilkan otomatis.
                                        </div>
                                    </div>
                                </div>

                                <!-- EKG -->
                                <div class="ok-anestesi-field">
                                    <label>EKG</label>
                                    <textarea
                                        id="anestesi_penunjang_ekg"
                                        rows="3"
                                        placeholder="Hasil / catatan EKG..."
                                    ></textarea>
                                </div>

                                <!-- RADIOLOGI -->
                                <div class="ok-anestesi-field">
                                    <label>
                                        <i class="fas fa-x-ray"></i>
                                        Radiologi
                                    </label>
                                    <div
                                        id="anestesi_hasil_radiologi"
                                        class="ok-anestesi-hasil-penunjang"
                                    >
                                        <div class="text-muted">
                                            Hasil radiologi akan ditampilkan otomatis.
                                        </div>
                                    </div>
                                </div>

                                <!-- LAIN-LAIN -->
                                <div class="ok-anestesi-field">
                                    <label>Lain-lain</label>
                                    <textarea
                                        id="anestesi_penunjang_lain"
                                        rows="3"
                                    ></textarea>
                                </div>

                            </div>

                        </div>



                        <!-- ================================================= -->
                        <!-- PERSETUJUAN -->
                        <!-- ================================================= -->

                        <div class="ok-anestesi-section">

                            <div class="ok-anestesi-section-title">
                                <i class="fas fa-clipboard-check"></i>
                                Asesmen dan Persetujuan
                            </div>

                            <div class="ok-anestesi-field">

                                <label>
                                    Setuju dilakukan operasi / tindakan kedokteran?
                                </label>

                                <div class="ok-anestesi-radio-row">

                                    <label>
                                        <input
                                            type="radio"
                                            name="anestesi_persetujuan"
                                            value="SETUJU"
                                        >
                                        Setuju
                                    </label>

                                    <label>
                                        <input
                                            type="radio"
                                            name="anestesi_persetujuan"
                                            value="TIDAK_SETUJU"
                                        >
                                        Tidak Setuju
                                    </label>

                                </div>

                            </div>

                        </div>


                        <!-- ================================================= -->
                        <!-- RENCANA ANESTESI DAN LAIN-LAIN -->
                        <!-- ================================================= -->

                        <div class="ok-anestesi-bottom-grid">


                            <!-- RENCANA ANESTESI -->
                            <div class="ok-anestesi-section">

                                <div class="ok-anestesi-section-title">
                                    <i class="fas fa-syringe"></i>
                                    Rencana Anestesi
                                </div>

                                <div class="ok-anestesi-checkbox-grid">

                                    <label>
                                        <input
                                            type="checkbox"
                                            id="anestesi_rencana_umum"
                                        >
                                        Umum
                                    </label>

                                    <label>
                                        <input
                                            type="checkbox"
                                            id="anestesi_rencana_mac"
                                        >
                                        MAC
                                    </label>

                                    <label>
                                        <input
                                            type="checkbox"
                                            id="anestesi_rencana_nerve_block"
                                        >
                                        Nerve Block
                                    </label>

                                    <label>
                                        <input
                                            type="checkbox"
                                            id="anestesi_rencana_regional"
                                        >
                                        Regional
                                    </label>

                                    <label>
                                        <input
                                            type="checkbox"
                                            id="anestesi_rencana_teknik_khusus"
                                        >
                                        Teknik Khusus
                                    </label>

                                </div>

                                <div class="ok-anestesi-grid">

                                    <div class="ok-anestesi-field">
                                        <label>Jenis Regional</label>
                                        <input
                                            type="text"
                                            id="anestesi_jenis_regional"
                                            placeholder="Jenis regional..."
                                        >
                                    </div>

                                    <div class="ok-anestesi-field">
                                        <label>Jenis Teknik Khusus</label>
                                        <input
                                            type="text"
                                            id="anestesi_jenis_teknik_khusus"
                                            placeholder="Jenis teknik khusus..."
                                        >
                                    </div>

                                </div>

                            </div>


                            <!-- LAIN-LAIN -->
                            <div class="ok-anestesi-section">

                                <div class="ok-anestesi-section-title">
                                    <i class="fas fa-list-ul"></i>
                                    Lain-lain
                                </div>

                                <div class="ok-anestesi-grid">

                                    <div class="ok-anestesi-field">
                                        <label>Klasifikasi ASA</label>

                                        <select id="anestesi_klasifikasi_asa">
                                            <option value="">Pilih ASA...</option>
                                            <option value="ASA I">ASA I</option>
                                            <option value="ASA II">ASA II</option>
                                            <option value="ASA III">ASA III</option>
                                            <option value="ASA IV">ASA IV</option>
                                            <option value="ASA V">ASA V</option>
                                            <option value="ASA VI">ASA VI</option>
                                        </select>
                                    </div>

                                    <div class="ok-anestesi-field">
                                        <label>Kebutuhan Ruang ICU</label>

                                        <div class="ok-anestesi-radio-row">

                                            <label>
                                                <input
                                                    type="radio"
                                                    name="anestesi_kebutuhan_icu"
                                                    value="TIDAK"
                                                >
                                                Tidak
                                            </label>

                                            <label>
                                                <input
                                                    type="radio"
                                                    name="anestesi_kebutuhan_icu"
                                                    value="YA"
                                                >
                                                Ya
                                            </label>

                                        </div>

                                    </div>

                                    <div class="ok-anestesi-field">
                                        <label>Alasan Kebutuhan ICU</label>
                                        <textarea
                                            id="anestesi_alasan_icu"
                                            rows="2"
                                            placeholder="Tuliskan alasan..."
                                        ></textarea>
                                    </div>

                                    <div class="ok-anestesi-field">
                                        <label>Kebutuhan Darah</label>
                                        <input
                                            type="text"
                                            id="anestesi_kebutuhan_darah"
                                            placeholder="Jenis / jumlah..."
                                        >
                                    </div>

                                    <div class="ok-anestesi-field">
                                        <label>Puasa</label>
                                        <input
                                            type="text"
                                            id="anestesi_puasa"
                                            placeholder="Contoh: 6 jam"
                                        >
                                    </div>

                                    <div class="ok-anestesi-field">
                                        <label>Obat Anestesi yang Digunakan</label>
                                        <textarea
                                            id="anestesi_obat_anestesi"
                                            rows="2"
                                            placeholder="Tuliskan obat anestesi..."
                                        ></textarea>
                                    </div>

                                    <div class="ok-anestesi-field ok-anestesi-full">
                                        <label>Catatan Khusus</label>
                                        <textarea
                                            id="anestesi_catatan_khusus"
                                            rows="2"
                                            placeholder="Tuliskan catatan khusus..."
                                        ></textarea>
                                    </div>

                                </div>

                            </div>

                        </div>


                        <!-- DOKTER ANESTESI -->
                        <div class="ok-anestesi-section">

                            <div class="ok-anestesi-section-title">
                                <i class="fas fa-user-md"></i>
                                Dokter Anestesi
                            </div>

                            <div class="ok-anestesi-dokter-row">

                                <label for="anestesi_dokter_nama">
                                    Dokter Anestesi
                                </label>

                                <div class="ok-anestesi-dokter-picker">

                                    <input
                                        type="hidden"
                                        id="anestesi_dokter_anestesi_id"
                                    >

                                    <input
                                        type="text"
                                        id="anestesi_dokter_nama"
                                        placeholder="Cari nama dokter anestesi..."
                                        autocomplete="off"
                                    >

                                    <div
                                        id="anestesi_dokter_suggestions"
                                        class="ok-anestesi-dokter-suggestions"
                                    ></div>

                                </div>

                            </div>

                        </div>

                    </form>

                </div>


                <!-- FOOTER -->
                <div class="ok-asesmen-anestesi-footer">

                    <button
                        type="button"
                        class="ok-anestesi-btn secondary"
                        id="btnBatalAsesmenPraAnestesi"
                    >
                        <i class="fas fa-times"></i>
                        Tutup
                    </button>

                    <button
                        type="button"
                        class="ok-anestesi-btn primary"
                        id="btnSimpanAsesmenPraAnestesi"
                    >
                        <i class="fas fa-save"></i>
                        Simpan Asesmen
                    </button>

                    <button
                        type="button"
                        class="ok-anestesi-btn primary"
                        id="btnUpdateAsesmenPraAnestesi"
                        style="display:none;"
                    >
                        <i class="fas fa-edit"></i>
                        Update Asesmen
                    </button>

                </div>

            </div>

        </div>

    `;

    document.body.insertAdjacentHTML("beforeend", html);

    okAsesmenPraAnestesiState.modal =
        elAsesmenAnestesi("modalAsesmenPraAnestesi");

}


/* =========================================================
   GET DETAIL ASESMEN
========================================================= */

async function getDetailAsesmenPraAnestesi(orderId) {

    try {

        const url =
            `${OK_ASESMEN_PRA_ANESTESI_API}/detail/${encodeURIComponent(orderId)}`;

        console.log("GET ASESMEN PRA ANESTESI:", url);

        const response = await fetch(url, {
            method: "GET",
            credentials: "same-origin",
            headers: {
                "Accept": "application/json"
            }
        });

        const result = await bacaResponseJsonAnestesi(response);

        console.log("HTTP STATUS:", response.status);
        console.log("RESPONS DETAIL ASESMEN:", result);

        if (!response.ok || !result.success) {

            throw new Error(
                result.detail ||
                result.msg ||
                `Gagal mengambil data. HTTP ${response.status}`
            );
        }

        if (!result.data) {
            throw new Error("Data asesmen tidak ditemukan dalam respons server.");
        }

        return {
            ...result.data,
            exists: result.exists,
            mode: result.mode
        };

    } catch (error) {

        console.error(
            "GET DETAIL ASESMEN PRA ANESTESI:",
            error
        );

        throw error;
    }
}


/* =========================================================
   GET REFERENSI SOAP UNTUK ASESMEN PRA ANESTESI
========================================================= */

async function getReferensiSoapAnestesi(orderId) {

    try {

        const response = await fetch(
            `${OK_ASESMEN_PRA_ANESTESI_API}/referensi-soap/${orderId}`,
            {
                method: "GET",
                credentials: "same-origin",
                headers: {
                    "Accept": "application/json"
                }
            }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.msg || "Gagal mengambil referensi SOAP."
            );
        }

        console.log(
            "REFERENSI SOAP ASESMEN ANESTESI:",
            result.data
        );

        return result.data || {};

    } catch (error) {

        console.error(
            "GET REFERENSI SOAP ANESTESI:",
            error
        );

        throw error;

    }

}


/* ============================================================
   HASIL PENUNJANG LABORATORIUM DAN RADIOLOGI
============================================================ */

async function muatHasilPenunjangAnestesi() {

    const dataPenunjang = Array.isArray(
        okAsesmenPraAnestesiState.penunjang
    )
        ? okAsesmenPraAnestesiState.penunjang
        : [];

    const containerLab = document.getElementById(
        "anestesi_hasil_laboratorium"
    );

    const containerRad = document.getElementById(
        "anestesi_hasil_radiologi"
    );

    if (!containerLab || !containerRad) return;

    const daftarLab = dataPenunjang.filter(item =>
        String(item.sumber_penunjang || "").toUpperCase() === "LABORATORIUM"
    );

    const daftarRad = dataPenunjang.filter(item =>
        String(item.sumber_penunjang || "").toUpperCase() === "RADIOLOGI"
    );

    containerLab.innerHTML = `
        <div class="ok-penerimaan-hasil-loading">
            Memuat hasil laboratorium...
        </div>
    `;

    containerRad.innerHTML = `
        <div class="ok-penerimaan-hasil-loading">
            Memuat hasil radiologi...
        </div>
    `;

    async function ambilHasil(jenis, orderId) {

        const response = await fetch(
            `/api/soap/serah-terima/penunjang/${jenis}/${encodeURIComponent(orderId)}`,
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
                result.msg || "Hasil pemeriksaan tidak tersedia."
            );
        }

        return result.data;
    }

    const hasilLab = await Promise.all(
        daftarLab.map(async item => {
            try {
                return {
                    nomor: item.nama_pemeriksaan,
                    data: await ambilHasil("LAB", item.penunjang_id)
                };
            } catch (error) {
                return {
                    nomor: item.nama_pemeriksaan,
                    error: error.message
                };
            }
        })
    );

    const hasilRad = await Promise.all(
        daftarRad.map(async item => {
            try {
                return {
                    nomor: item.nama_pemeriksaan,
                    data: await ambilHasil("RAD", item.penunjang_id)
                };
            } catch (error) {
                return {
                    nomor: item.nama_pemeriksaan,
                    error: error.message
                };
            }
        })
    );

    containerLab.innerHTML = hasilLab.length
        ? hasilLab.map(item => item.error
            ? `<div class="ok-penerimaan-hasil-error">${escapeHtmlAnestesi(item.error)}</div>`
            : `<div class="ok-anestesi-hasil-item">
                    <strong>${escapeHtmlAnestesi(item.nomor || "Laboratorium")}</strong>
                    ${renderHasilLabAnestesi(item.data)}
               </div>`
        ).join("")
        : `<div class="text-muted">Tidak ada hasil laboratorium.</div>`;

    containerRad.innerHTML = hasilRad.length
        ? hasilRad.map(item => item.error
            ? `<div class="ok-penerimaan-hasil-error">${escapeHtmlAnestesi(item.error)}</div>`
            : `<div class="ok-anestesi-hasil-item">
                    <strong>${escapeHtmlAnestesi(item.nomor || "Radiologi")}</strong>
                    ${renderHasilRadiologiAnestesi(item.data)}
               </div>`
        ).join("")
        : `<div class="text-muted">Tidak ada hasil radiologi.</div>`;
}

function renderHasilLabAnestesi(data) {

    const groups = Array.isArray(data?.groups)
        ? data.groups
        : [];

    if (!groups.length) {
        return `
            <div class="ok-anestesi-hasil-kosong">
                Hasil laboratorium tidak tersedia.
            </div>
        `;
    }

    let html = "";

    groups.forEach(group => {

        html += `
            <div class="ok-anestesi-lab-group">
                <strong>
                    ${escapeHtmlAnestesi(group.nama_jenis || "-")}
                </strong>
            </div>
        `;

        (group.pemeriksaan || []).forEach(pemeriksaan => {

            html += `
                <div class="ok-anestesi-lab-pemeriksaan">
                    ${escapeHtmlAnestesi(
                        pemeriksaan.nama_pemeriksaan || "-"
                    )}
                </div>
            `;

            (pemeriksaan.detail || []).forEach(detail => {

                const flag = String(
                    detail.flag || ""
                ).toUpperCase();

                const classFlag =
                    flag === "H" ? "lab-high" :
                    flag === "L" ? "lab-low" :
                    flag === "N" ? "lab-normal" : "";

                html += `
                    <div class="ok-anestesi-lab-row ${classFlag}">

                        <div class="ok-anestesi-lab-nama">
                            ${escapeHtmlAnestesi(
                                detail.nama_detail || "-"
                            )}
                        </div>

                        <div class="ok-anestesi-lab-nilai">
                            <strong>
                                ${escapeHtmlAnestesi(
                                    detail.nilai ?? "-"
                                )}
                            </strong>
                            ${escapeHtmlAnestesi(
                                detail.satuan || ""
                            )}
                        </div>

                        <div class="ok-anestesi-lab-normal">
                            ${escapeHtmlAnestesi(
                                detail.nilai_normal || "-"
                            )}
                        </div>

                        <div class="ok-anestesi-lab-flag">
                            ${escapeHtmlAnestesi(
                                detail.flag || ""
                            )}
                        </div>

                    </div>
                `;

            });

        });

    });

    return `
        <div class="ok-anestesi-lab-wrapper">

            <div class="ok-anestesi-lab-header">
                <div>Parameter</div>
                <div>Hasil</div>
                <div>Nilai Normal</div>
                <div>Flag</div>
            </div>

            ${html}

        </div>
    `;
}

function renderHasilRadiologiAnestesi(data) {

    const detail = Array.isArray(data?.detail)
        ? data.detail
        : [];

    if (!detail.length) {
        return `
            <div class="ok-anestesi-hasil-kosong">
                Hasil radiologi tidak tersedia.
            </div>
        `;
    }

    let html = "";

    detail.forEach(rad => {

        html += `
            <div class="ok-anestesi-rad-card">

                <div class="ok-anestesi-rad-title">
                    <strong>
                        ${escapeHtmlAnestesi(rad.nama || "-")}
                    </strong>
                </div>
        `;

        const hasilList = Array.isArray(rad.hasil_pemeriksaan)
            ? rad.hasil_pemeriksaan
            : [];

        hasilList.forEach(hasil => {

            html += `
                <div class="ok-anestesi-rad-result">

                    ${hasil.hasil ? `
                        <div class="ok-anestesi-rad-line">
                            <strong>Hasil:</strong>
                            ${escapeHtmlAnestesi(hasil.hasil)}
                        </div>
                    ` : ""}

                    ${hasil.kesimpulan ? `
                        <div class="ok-anestesi-rad-line">
                            <strong>Kesimpulan:</strong>
                            ${escapeHtmlAnestesi(hasil.kesimpulan)}
                        </div>
                    ` : ""}

                    ${hasil.keterangan ? `
                        <div class="ok-anestesi-rad-line">
                            <strong>Keterangan:</strong>
                            ${escapeHtmlAnestesi(hasil.keterangan)}
                        </div>
                    ` : ""}

                </div>
            `;

            const fotoList = Array.isArray(hasil.foto)
                ? hasil.foto
                : [];

            if (fotoList.length) {

                html += `
                    <div class="ok-anestesi-rad-foto-grid">
                `;

                fotoList.forEach(foto => {

                    const url =
                        foto.foto_url ||
                        foto.url ||
                        foto.gambar_url;

                    if (!url) return;

                    html += `
                        <div class="ok-anestesi-rad-foto">

                            <img
                                src="${escapeHtmlAnestesi(url)}"
                                alt="${escapeHtmlAnestesi(
                                    foto.nama || "Foto Radiologi"
                                )}"
                                loading="lazy"
                                onclick="window.open(this.src, '_blank')"
                            >

                            <small>
                                ${escapeHtmlAnestesi(
                                    foto.nama_file ||
                                    foto.nama ||
                                    foto.gambar_nama ||
                                    "Foto Radiologi"
                                )}
                            </small>

                        </div>
                    `;

                });

                html += `</div>`;
            }

        });

        html += `</div>`;

    });

    return `
        <div class="ok-anestesi-rad-wrapper">
            ${html}
        </div>
    `;
}

/* =========================================================
   BANTUAN DATA IDENTITAS
========================================================= */

function ambilDataTombolAnestesi(tombol) {

    if (!tombol) return {};
        return {
        pasien_id: tombol.dataset.pasienId || "",
        no_rm: tombol.dataset.noRm || "",
        nama_pasien: tombol.dataset.namaPasien || "",
        tanggal_lahir: tombol.dataset.tanggalLahir || "",
        jenis_kelamin: tombol.dataset.jenisKelamin || "",
        alamat: tombol.dataset.alamat || "",
        dokter_anestesi_id: tombol.dataset.dokterAnestesiId || "",
        dokter_anestesi_nama: tombol.dataset.dokterAnestesiNama || ""
    };
}


function normalisasiBooleanAnestesi(value) {

    if (value === true || value === 1 || value === "1" || value === "true") {
        return true;
    }

    if (value === false || value === 0 || value === "0" || value === "false") {
        return false;
    }

    return null;
}


function formatJamAnestesi(value) {

    if (!value) return "";

    return String(value).substring(0, 5);
}


/* =========================================================
   BUKA MODAL
========================================================= */
async function bukaAsesmenPraAnestesi(orderId, tombolPemanggil = null) {

    if (!orderId) {
        tampilkanPesanAnestesi(
            "Nomor rencana operasi tidak ditemukan.",
            "warning"
        );
        return;
    }

    if (okAsesmenPraAnestesiState.sedangMemuat) {
        return;
    }

    try {

        okAsesmenPraAnestesiState.sedangMemuat = true;
        okAsesmenPraAnestesiState.tombolPemanggil = tombolPemanggil;

        // ====================================================
        // AMBIL DETAIL ASESMEN DARI API
        // ====================================================

        const data = await getDetailAsesmenPraAnestesi(orderId);

        let referensiSoap = {};

        if (!data.exists) {
            referensiSoap = await getReferensiSoapAnestesi(orderId);
        }

        resetFormAsesmenPraAnestesi();

        const order = data.rencana_operasi || {};
        const pasien = data.pasien || {};
        const asesmen = data.asesmen || {};
        const referensi = data.referensi || {};

        const dataTombol = ambilDataTombolAnestesi(
            tombolPemanggil
        );


        // ====================================================
        // PREFILL SOAP - HANYA ASESMEN BARU
        // ====================================================

        if (!data.exists) {

            // Riwayat penyakit
            setValueAnestesi(
                "anestesi_riwayat_penyakit",
                referensiSoap.anamnesa || ""
            );

            // Riwayat alergi
            const daftarAlergi = [
                referensiSoap.alergi_obat
                    ? `Obat: ${referensiSoap.alergi_obat}`
                    : "",

                referensiSoap.alergi_makanan
                    ? `Makanan: ${referensiSoap.alergi_makanan}`
                    : ""
            ].filter(Boolean);

            const adaAlergi = daftarAlergi.length > 0;

            setValueAnestesi(
                "anestesi_jenis_alergi",
                daftarAlergi.join("\n")
            );

            setRadioAnestesi(
                "anestesi_alergi",
                adaAlergi ? "YA" : "TIDAK"
            );

            const inputJenisAlergi = elAsesmenAnestesi(
                "anestesi_jenis_alergi"
            );

            if (inputJenisAlergi) {
                inputJenisAlergi.disabled = !adaAlergi;

                if (!adaAlergi) {
                    inputJenisAlergi.value = "";
                }
            }


            // Default riwayat merokok
            setRadioAnestesi(
                "anestesi_merokok",
                "TIDAK"
            );

            const inputJumlahMerokok = elAsesmenAnestesi(
                "anestesi_jumlah_merokok"
            );

            if (inputJumlahMerokok) {
                inputJumlahMerokok.disabled = true;
                inputJumlahMerokok.value = "";
            }


            // Default makan terakhir
            setRadioAnestesi(
                "anestesi_makan_terakhir",
                "TIDAK"
            );

            const inputJamMakan = elAsesmenAnestesi(
                "anestesi_jam_makan_terakhir"
            );

            const inputJumlahMakan = elAsesmenAnestesi(
                "anestesi_jumlah_makan_terakhir"
            );

            if (inputJamMakan) {
                inputJamMakan.disabled = true;
                inputJamMakan.value = "";
            }

            if (inputJumlahMakan) {
                inputJumlahMakan.disabled = true;
                inputJumlahMakan.value = "";
            }

        }


        // ====================================================
        // IDENTITAS RENCANA OPERASI
        // ====================================================

        setValueAnestesi(
            "anestesi_ok_rencana_operasi_id",
            order.ok_rencana_operasi_id || orderId
        );

        setValueAnestesi(
            "anestesi_kunjungan_id",
            order.kunjungan_id || ""
        );

        setValueAnestesi(
            "anestesi_kunjungan_inap_id",
            order.kunjungan_inap_id || ""
        );

        setValueAnestesi(
            "anestesi_pasien_id",
            pasien.pasien_id ||
            order.pasien_id ||
            dataTombol.pasien_id ||
            ""
        );

        setValueAnestesi(
            "anestesi_nomor_rencana",
            order.ok_nomor_rencana || ""
        );


        // ====================================================
        // IDENTITAS PASIEN
        // PRIORITAS DATA API DATABASE
        // ====================================================

        setValueAnestesi(
            "anestesi_no_rm",
            pasien.no_rm ||
            dataTombol.no_rm ||
            ""
        );

        setValueAnestesi(
            "anestesi_nama_pasien",
            pasien.nama_lengkap ||
            dataTombol.nama_pasien ||
            ""
        );

        setValueAnestesi(
            "anestesi_tanggal_lahir",
            formatTanggalAnestesi(
                pasien.tanggal_lahir ||
                dataTombol.tanggal_lahir
            )
        );

        setValueAnestesi(
            "anestesi_jenis_kelamin",
            pasien.jenis_kelamin ||
            dataTombol.jenis_kelamin ||
            ""
        );

        setValueAnestesi(
            "anestesi_alamat",
            pasien.alamat ||
            dataTombol.alamat ||
            ""
        );


        // ====================================================
        // DOKTER ANESTESI
        // PRIORITAS ASESMEN YANG SUDAH TERSIMPAN
        // ====================================================

        setValueAnestesi(
            "anestesi_dokter_anestesi_id",
            asesmen.dokter_anestesi_id ||
            dataTombol.dokter_anestesi_id ||
            ""
        );

        setValueAnestesi(
            "anestesi_dokter_nama",
            asesmen.dokter_anestesi_nama ||
            dataTombol.dokter_anestesi_nama ||
            ""
        );


        // ====================================================
        // PREFILL TANDA VITAL DARI SERAH TERIMA
        // HANYA JIKA ASESMEN BELUM TERSIMPAN
        // ====================================================

        if (!data.exists && referensi.serah_terima) {

            const serah = referensi.serah_terima;

            setValueAnestesi(
                "anestesi_td_sistolik",
                serah.td_sistolik ?? ""
            );

            setValueAnestesi(
                "anestesi_td_diastolik",
                serah.td_diastolik ?? ""
            );

            setValueAnestesi(
                "anestesi_frekuensi_nadi",
                serah.nadi ?? ""
            );

            setValueAnestesi(
                "anestesi_frekuensi_napas",
                serah.respirasi ?? ""
            );

            setValueAnestesi(
                "anestesi_suhu",
                serah.suhu ?? ""
            );

            setValueAnestesi(
                "anestesi_skor_nyeri",
                serah.skala_nyeri ?? ""
            );

        }


        // ====================================================
        // PENUNJANG DARI SERAH TERIMA
        // ====================================================

        okAsesmenPraAnestesiState.penunjang =
            Array.isArray(data.penunjang)
                ? data.penunjang
                : [];


        // ====================================================
        // SIMPAN DATA KE STATE
        // ====================================================

        okAsesmenPraAnestesiState.dataPasien = data;


        // ====================================================
        // TENTUKAN MODE INSERT / UPDATE
        // ====================================================

        const sudahAda = Boolean(
            data.exists &&
            asesmen.ok_asesmen_pra_anestesi_id
        );

        okAsesmenPraAnestesiState.mode =
            sudahAda ? "UPDATE" : "INSERT";

        okAsesmenPraAnestesiState.asesmenId =
            sudahAda
                ? asesmen.ok_asesmen_pra_anestesi_id
                : null;


        // ====================================================
        // JIKA ASESMEN SUDAH ADA
        // ISI SELURUH FORM DARI DATABASE
        // ====================================================

        if (sudahAda) {

            isiFormAsesmenPraAnestesi(asesmen);

            // Pulihkan ID dokter anestesi
            setValueAnestesi(
                "anestesi_dokter_anestesi_id",
                asesmen.dokter_anestesi_id || ""
            );

            // Pulihkan nama dokter anestesi
            setValueAnestesi(
                "anestesi_dokter_nama",
                asesmen.dokter_anestesi_nama || ""
            );

        }


        // ====================================================
        // TOMBOL SIMPAN / UPDATE
        // ====================================================

        const btnSimpan = elAsesmenAnestesi(
            "btnSimpanAsesmenPraAnestesi"
        );

        const btnUpdate = elAsesmenAnestesi(
            "btnUpdateAsesmenPraAnestesi"
        );

        if (btnSimpan) {
            btnSimpan.style.display = sudahAda ? "none" : "";
        }

        if (btnUpdate) {
            btnUpdate.style.display = sudahAda ? "" : "none";
        }


        // ====================================================
        // TAMPILKAN MODAL
        // ===================================================
        bukaModalAnestesi();

        await muatHasilPenunjangAnestesi();


    } catch (error) {

        console.error(
            "BUKA ASESMEN PRA ANESTESI:",
            error
        );

        tampilkanPesanAnestesi(
            error.message,
            "error"
        );

    } finally {

        okAsesmenPraAnestesiState.sedangMemuat = false;

    }

}


/* =========================================================
   ISI FORM DARI DATA DATABASE
========================================================= */

function isiFormAsesmenPraAnestesi(data) {

    data = data || {};

    // ====================================================
    // IDENTITAS PASIEN DAN RENCANA OPERASI
    // ====================================================

    const dataPasien =
        okAsesmenPraAnestesiState.dataPasien || {};

    const pasien = dataPasien.pasien || {};
    const order = dataPasien.rencana_operasi || {};

    setValueAnestesi(
        "anestesi_ok_rencana_operasi_id",
        order.ok_rencana_operasi_id || ""
    );

    setValueAnestesi(
        "anestesi_kunjungan_id",
        order.kunjungan_id || ""
    );

    setValueAnestesi(
        "anestesi_kunjungan_inap_id",
        order.kunjungan_inap_id || ""
    );

    setValueAnestesi(
        "anestesi_pasien_id",
        pasien.pasien_id || order.pasien_id || ""
    );

    setValueAnestesi(
        "anestesi_no_rm",
        pasien.no_rm || ""
    );

    setValueAnestesi(
        "anestesi_nama_pasien",
        pasien.nama_lengkap || ""
    );

    setValueAnestesi(
        "anestesi_tanggal_lahir",
        formatTanggalAnestesi(pasien.tanggal_lahir)
    );

    setValueAnestesi(
        "anestesi_alamat",
        pasien.alamat || ""
    );

    setValueAnestesi(
        "anestesi_nomor_rencana",
        order.ok_nomor_rencana || ""
    );


    // ====================================================
    // PEMETAAN DATA ASESMEN
    // ====================================================

    const mapping = {

        anestesi_riwayat_penyakit:
            "riwayat_penyakit",

        anestesi_riwayat_penyakit_keluarga:
            "riwayat_penyakit_keluarga",

        anestesi_riwayat_anestesi:
            "riwayat_anestesi",

        anestesi_jenis_alergi:
            "jenis_alergi",

        anestesi_jumlah_merokok:
            "jumlah_merokok",

        anestesi_jam_makan_terakhir:
            "jam_makan_terakhir",

        anestesi_jumlah_makan_terakhir:
            "jumlah_makan_terakhir",

        anestesi_pemeriksaan_gigi:
            "pemeriksaan_gigi",

        anestesi_pemeriksaan_jalan_napas:
            "pemeriksaan_jalan_nafas",

        anestesi_pemeriksaan_jantung:
            "pemeriksaan_jantung",

        anestesi_pemeriksaan_paru:
            "pemeriksaan_paru",

        anestesi_pemeriksaan_ekstremitas:
            "pemeriksaan_ekstermitas",

        anestesi_pemeriksaan_lain:
            "pemeriksaan_lain_lain",

        anestesi_frekuensi_nadi:
            "frekuensi_nadi",

        anestesi_frekuensi_napas:
            "frekuensi_nafas",

        anestesi_suhu:
            "suhu",

        anestesi_skor_nyeri:
            "skor_nyeri",

        anestesi_jenis_regional:
            "jenis_anestesi_regional",

        anestesi_jenis_teknik_khusus:
            "jenis_teknik_khusus",

        anestesi_puasa:
            "puasa",

        anestesi_kebutuhan_darah:
            "kebutuhan_darah",

        anestesi_alasan_icu:
            "alasan_icu",

        anestesi_klasifikasi_asa:
            "klasifikasi_asa",

        anestesi_obat_anestesi:
            "obat_anestesi_yang_digunakan",

        anestesi_catatan_khusus:
            "catatan_khusus"

    };


    Object.entries(mapping).forEach(function ([elementId, field]) {

        let value = data[field];

        if (elementId === "anestesi_jam_makan_terakhir") {
            value = formatJamAnestesi(value);
        }

        setValueAnestesi(
            elementId,
            value ?? ""
        );

    });


    // ====================================================
    // TEKANAN DARAH (SISTOLIK / DIASTOLIK)
    // ====================================================

    setValueAnestesi(
        "anestesi_td_sistolik",
        data.td_sistolik ?? ""
    );

    setValueAnestesi(
        "anestesi_td_diastolik",
        data.td_diastolik ?? ""
    );


    // ====================================================
    // RADIO BOOLEAN
    // ====================================================

    function nilaiRadioBoolean(value) {

        const hasil = normalisasiBooleanAnestesi(value);

        if (hasil === true) return "YA";
        if (hasil === false) return "TIDAK";

        return "";
    }


    setRadioAnestesi(
        "anestesi_alergi",
        nilaiRadioBoolean(data.riwayat_alergi)
    );

    setRadioAnestesi(
        "anestesi_merokok",
        nilaiRadioBoolean(data.riwayat_merokok)
    );

    setRadioAnestesi(
        "anestesi_makan_terakhir",
        nilaiRadioBoolean(data.makan_terakhir)
    );

    setRadioAnestesi(
        "anestesi_persetujuan",
        data.keputusan_operasi || ""
    );

    setRadioAnestesi(
        "anestesi_kebutuhan_icu",
        nilaiRadioBoolean(data.kebutuhan_icu)
    );


    // ====================================================
    // CHECKBOX RENCANA ANESTESI
    // ====================================================

    const checkboxMapping = {

        anestesi_rencana_umum:
            data.anestesi_umum,

        anestesi_rencana_mac:
            data.anestesi_mac,

        anestesi_rencana_nerve_block:
            data.anestesi_nerve_blok,

        anestesi_rencana_regional:
            data.anestesi_regional,

        anestesi_rencana_teknik_khusus:
            data.anestesi_teknik_khusus

    };


    Object.entries(checkboxMapping).forEach(function ([id, value]) {

        const element = elAsesmenAnestesi(id);

        if (element) {
            element.checked =
                normalisasiBooleanAnestesi(value) === true;
        }

    });

}



/* =========================================================
   RESET FORM
========================================================= */

function resetFormAsesmenPraAnestesi() {

    const form = elAsesmenAnestesi(
        "formAsesmenPraAnestesi"
    );

    if (form) {
        form.reset();
    }

    okAsesmenPraAnestesiState.asesmenId = null;
    okAsesmenPraAnestesiState.mode = "INSERT";
    okAsesmenPraAnestesiState.penunjang = [];

    const hiddenId = elAsesmenAnestesi(
        "anestesi_ok_asesmen_pra_anestesi_id"
    );

    if (hiddenId) {
        hiddenId.value = "";
    }

}


/* =========================================================
   BUKA MODAL
========================================================= */

function bukaModalAnestesi() {

    const modal = elAsesmenAnestesi(
        "modalAsesmenPraAnestesi"
    );

    if (!modal) return;

    modal.classList.add("active");

    document.body.classList.add(
        "ok-asesmen-anestesi-open"
    );

}


/* =========================================================
   TUTUP MODAL
========================================================= */

function tutupModalAnestesi() {

    const modal = elAsesmenAnestesi(
        "modalAsesmenPraAnestesi"
    );

    if (!modal) return;

    modal.classList.remove("active");

    document.body.classList.remove(
        "ok-asesmen-anestesi-open"
    );

}


/* =========================================================
   EVENT LISTENER
========================================================= */

function initEventAsesmenPraAnestesi() {

    const btnTutup = elAsesmenAnestesi(
        "btnTutupAsesmenPraAnestesi"
    );

    const btnBatal = elAsesmenAnestesi(
        "btnBatalAsesmenPraAnestesi"
    );

    const btnSimpan = elAsesmenAnestesi(
        "btnSimpanAsesmenPraAnestesi"
    );

    const btnUpdate = elAsesmenAnestesi(
        "btnUpdateAsesmenPraAnestesi"
    );


    if (btnTutup) {
        btnTutup.addEventListener(
            "click",
            tutupModalAnestesi
        );
    }

    if (btnBatal) {
        btnBatal.addEventListener(
            "click",
            tutupModalAnestesi
        );
    }

    if (btnSimpan) {
        btnSimpan.addEventListener(
            "click",
            simpanAsesmenPraAnestesi
        );
    }

    if (btnUpdate) {
        btnUpdate.addEventListener(
            "click",
            updateAsesmenPraAnestesi
        );
    }


    // ====================================================
    // EVENT DELEGATION TOMBOL ASESMEN
    // ====================================================

    document.addEventListener("click", function (event) {

        const tombol = event.target.closest(
            ".btn-ok-asesmen-pra-anestesi"
        );

        if (!tombol) return;

        const orderId =
            tombol.dataset.okRencanaOperasiId ||
            tombol.dataset.orderId ||
            tombol.dataset.id;

        if (!orderId) {

            tampilkanPesanAnestesi(
                "ID rencana operasi tidak ditemukan.",
                "warning"
            );

            return;
        }

        bukaAsesmenPraAnestesi(
            orderId,
            tombol
        );

    });


    // ====================================================
    // KONDISI RADIO ALERGI
    // ====================================================

    document.querySelectorAll(
        'input[name="anestesi_alergi"]'
    ).forEach(function (radio) {

        radio.addEventListener("change", function () {

            const input = elAsesmenAnestesi(
                "anestesi_jenis_alergi"
            );

            if (!input) return;

            input.disabled = this.value !== "YA";

            if (this.value !== "YA") {
                input.value = "";
            }

        });

    });


    // ====================================================
    // KONDISI RADIO MEROKOK
    // ====================================================

    document.querySelectorAll(
        'input[name="anestesi_merokok"]'
    ).forEach(function (radio) {

        radio.addEventListener("change", function () {

            const input = elAsesmenAnestesi(
                "anestesi_jumlah_merokok"
            );

            if (!input) return;

            input.disabled = this.value !== "YA";

            if (this.value !== "YA") {
                input.value = "";
            }

        });

    });


    // ====================================================
    // KONDISI MAKAN TERAKHIR
    // ====================================================

    document.querySelectorAll(
        'input[name="anestesi_makan_terakhir"]'
    ).forEach(function (radio) {

        radio.addEventListener("change", function () {

            const jam = elAsesmenAnestesi(
                "anestesi_jam_makan_terakhir"
            );

            const jumlah = elAsesmenAnestesi(
                "anestesi_jumlah_makan_terakhir"
            );

            const disabled = this.value !== "YA";

            if (jam) jam.disabled = disabled;
            if (jumlah) jumlah.disabled = disabled;

            if (disabled) {
                if (jam) jam.value = "";
                if (jumlah) jumlah.value = "";
            }

        });

    });

    initAutocompleteDokterAnestesi();

}

/* =========================================================
   AMBIL DATA FORM
========================================================= */

function collectAsesmenPraAnestesi() {

    const orderId = nilaiAsesmenAnestesi(
        "anestesi_ok_rencana_operasi_id"
    );

    if (!orderId) {
        tampilkanPesanAnestesi(
            "Nomor rencana operasi tidak ditemukan.",
            "warning"
        );

        return null;
    }

    const payload = {

        ok_rencana_operasi_id: Number(orderId),

        // RIWAYAT PENYAKIT
        riwayat_penyakit:
            teksAsesmenAnestesi("anestesi_riwayat_penyakit") || null,

        riwayat_penyakit_keluarga:
            teksAsesmenAnestesi("anestesi_riwayat_penyakit_keluarga") || null,

        riwayat_anestesi:
            teksAsesmenAnestesi("anestesi_riwayat_anestesi") || null,


        // ALERGI
        riwayat_alergi:
            radioBool("anestesi_alergi"),

        jenis_alergi:
            teksAsesmenAnestesi("anestesi_jenis_alergi") || null,


        // MEROKOK
        riwayat_merokok:
            radioBool("anestesi_merokok"),

        jumlah_merokok:
            nilaiAsesmenAnestesi("anestesi_jumlah_merokok") || null,


        // MAKAN TERAKHIR
        makan_terakhir:
            radioBool("anestesi_makan_terakhir"),

        jam_makan_terakhir:
            nilaiAsesmenAnestesi("anestesi_jam_makan_terakhir") || null,

        jumlah_makan_terakhir:
            nilaiAsesmenAnestesi("anestesi_jumlah_makan_terakhir") || null,


        // PEMERIKSAAN FISIK
        pemeriksaan_gigi:
            nilaiAsesmenAnestesi("anestesi_pemeriksaan_gigi") || null,

        pemeriksaan_jalan_nafas:
            nilaiAsesmenAnestesi("anestesi_pemeriksaan_jalan_napas") || null,

        pemeriksaan_jantung:
            nilaiAsesmenAnestesi("anestesi_pemeriksaan_jantung") || null,

        pemeriksaan_paru:
            nilaiAsesmenAnestesi("anestesi_pemeriksaan_paru") || null,

        pemeriksaan_ekstermitas:
            nilaiAsesmenAnestesi("anestesi_pemeriksaan_ekstremitas") || null,

        pemeriksaan_lain_lain:
            nilaiAsesmenAnestesi("anestesi_pemeriksaan_lain") || null,


        // TANDA VITAL
        td_sistolik:
            numberOrNull("anestesi_td_sistolik"),

        td_diastolik:
            numberOrNull("anestesi_td_diastolik"),

        frekuensi_nadi:
            numberOrNull("anestesi_frekuensi_nadi"),

        frekuensi_nafas:
            numberOrNull("anestesi_frekuensi_napas"),

        suhu:
            numberOrNull("anestesi_suhu"),

        skor_nyeri:
            nilaiAsesmenAnestesi("anestesi_skor_nyeri") || null,


        // PERSETUJUAN OPERASI
        keputusan_operasi:
            getRadioAnestesi("anestesi_persetujuan") || null,


        // RENCANA ANESTESI
        anestesi_umum:
            Boolean(elAsesmenAnestesi("anestesi_rencana_umum")?.checked),

        anestesi_mac:
            Boolean(elAsesmenAnestesi("anestesi_rencana_mac")?.checked),

        anestesi_nerve_blok:
            Boolean(elAsesmenAnestesi("anestesi_rencana_nerve_block")?.checked),

        anestesi_regional:
            Boolean(elAsesmenAnestesi("anestesi_rencana_regional")?.checked),

        jenis_anestesi_regional:
            nilaiAsesmenAnestesi("anestesi_jenis_regional") || null,

        anestesi_teknik_khusus:
            Boolean(elAsesmenAnestesi("anestesi_rencana_teknik_khusus")?.checked),

        jenis_teknik_khusus:
            nilaiAsesmenAnestesi("anestesi_jenis_teknik_khusus") || null,


        // PUASA DAN DARAH
        puasa:
            nilaiAsesmenAnestesi("anestesi_puasa") || null,

        kebutuhan_darah:
            nilaiAsesmenAnestesi("anestesi_kebutuhan_darah") || null,


        // KEBUTUHAN ICU
        kebutuhan_icu:
            radioBool("anestesi_kebutuhan_icu"),

        alasan_icu:
            teksAsesmenAnestesi("anestesi_alasan_icu") || null,


        // ASA DAN OBAT
        klasifikasi_asa:
            nilaiAsesmenAnestesi("anestesi_klasifikasi_asa") || null,

        obat_anestesi_yang_digunakan:
            teksAsesmenAnestesi("anestesi_obat_anestesi") || null,


        // CATATAN
        catatan_khusus:
            teksAsesmenAnestesi("anestesi_catatan_khusus") || null,


        // DOKTER ANESTESI
        dokter_anestesi_id:
            nilaiAsesmenAnestesi("anestesi_dokter_anestesi_id") || null,


        // DETAIL PENUNJANG
        penunjang: Array.isArray(okAsesmenPraAnestesiState.penunjang)
            ? okAsesmenPraAnestesiState.penunjang
            : []

    };

    return payload;
}



/* =========================================================
   VALIDASI FORM
========================================================= */

function validasiAsesmenPraAnestesi(payload) {

    if (!payload.ok_rencana_operasi_id) {
        return "Nomor rencana operasi tidak ditemukan.";
    }

    if (!payload.klasifikasi_asa) {
        return "Klasifikasi ASA belum dipilih.";
    }

    return "";

}


/* =========================================================
   SIMPAN ASESMEN
========================================================= */

async function simpanAsesmenPraAnestesi() {

    if (okAsesmenPraAnestesiState.sedangMenyimpan) {
        return;
    }

    const payload = collectAsesmenPraAnestesi();

    if (!payload) return;

    // Debug payload sebelum dikirim
    console.log(
        "PAYLOAD SIMPAN ASESMEN PRA ANESTESI:",
        payload
    );

    const error = validasiAsesmenPraAnestesi(payload);

    if (error) {

        tampilkanPesanAnestesi(
            error,
            "warning"
        );

        return;
    }


    const button = elAsesmenAnestesi(
        "btnSimpanAsesmenPraAnestesi"
    );

    try {

        okAsesmenPraAnestesiState.sedangMenyimpan = true;

        if (button) {

            button.disabled = true;

            button.innerHTML = `
                <i class="fas fa-spinner fa-spin"></i>
                Menyimpan...
            `;

        }


        const response = await fetch(
            `${OK_ASESMEN_PRA_ANESTESI_API}/simpan`,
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


        const result = await bacaResponseJsonAnestesi(response);

        if (!response.ok || !result.success) {

            throw new Error(
                result.msg || "Gagal menyimpan asesmen pra anestesi."
            );

        }


        await tampilkanBerhasilAnestesi(
            result.msg || "Asesmen pra anestesi berhasil disimpan."
        );


        tutupModalAnestesi();

        document.dispatchEvent(
            new CustomEvent(
                "ok:asesmen-pra-anestesi:tersimpan",
                {
                    detail: result.data || result
                }
            )
        );


    } catch (error) {

        console.error(
            "SIMPAN ASESMEN PRA ANESTESI:",
            error
        );

        tampilkanPesanAnestesi(
            error.message,
            "error"
        );

    } finally {

        okAsesmenPraAnestesiState.sedangMenyimpan = false;

        if (button) {

            button.disabled = false;

            button.innerHTML = `
                <i class="fas fa-save"></i>
                Simpan Asesmen
            `;

        }

    }

}


/* =========================================================
   UPDATE ASESMEN
========================================================= */

async function updateAsesmenPraAnestesi() {

    if (okAsesmenPraAnestesiState.sedangUpdate) {
        return;
    }

    if (
        okAsesmenPraAnestesiState.mode !== "UPDATE" ||
        !okAsesmenPraAnestesiState.asesmenId
    ) {

        tampilkanPesanAnestesi(
            "Data asesmen yang akan diperbarui tidak ditemukan.",
            "warning"
        );

        return;
    }


    const payload = collectAsesmenPraAnestesi();

    if (!payload) return;

    const error = validasiAsesmenPraAnestesi(payload);

    if (error) {

        tampilkanPesanAnestesi(
            error,
            "warning"
        );

        return;
    }


    const button = elAsesmenAnestesi(
        "btnUpdateAsesmenPraAnestesi"
    );

    try {

        okAsesmenPraAnestesiState.sedangUpdate = true;

        if (button) {

            button.disabled = true;

            button.innerHTML = `
                <i class="fas fa-spinner fa-spin"></i>
                Memperbarui...
            `;

        }


        const response = await fetch(
            `${OK_ASESMEN_PRA_ANESTESI_API}/update/${okAsesmenPraAnestesiState.asesmenId}`,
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


        const result = await bacaResponseJsonAnestesi(response);

        if (!response.ok || !result.success) {

            throw new Error(
                result.msg || "Gagal memperbarui asesmen pra anestesi."
            );

        }


        await tampilkanBerhasilAnestesi(
            result.msg || "Asesmen pra anestesi berhasil diperbarui."
        );


        tutupModalAnestesi();

        document.dispatchEvent(
            new CustomEvent(
                "ok:asesmen-pra-anestesi:tersimpan",
                {
                    detail: result.data || result
                }
            )
        );


    } catch (error) {

        console.error(
            "UPDATE ASESMEN PRA ANESTESI:",
            error
        );

        tampilkanPesanAnestesi(
            error.message,
            "error"
        );

    } finally {

        okAsesmenPraAnestesiState.sedangUpdate = false;

        if (button) {

            button.disabled = false;

            button.innerHTML = `
                <i class="fas fa-edit"></i>
                Update Asesmen
            `;

        }

    }

}
/* =========================================================
   UPDATE ASESMEN
========================================================= */

async function updateAsesmenPraAnestesi() {

    if (okAsesmenPraAnestesiState.sedangUpdate) {
        return;
    }

    if (
        okAsesmenPraAnestesiState.mode !== "UPDATE" ||
        !okAsesmenPraAnestesiState.asesmenId
    ) {

        tampilkanPesanAnestesi(
            "Data asesmen yang akan diperbarui tidak ditemukan.",
            "warning"
        );

        return;
    }


    const asesmenId = okAsesmenPraAnestesiState.asesmenId;

    const payload = collectAsesmenPraAnestesi();

    if (!payload) return;

    const error = validasiAsesmenPraAnestesi(payload);

    if (error) {

        tampilkanPesanAnestesi(
            error,
            "warning"
        );

        return;
    }


    const button = elAsesmenAnestesi(
        "btnUpdateAsesmenPraAnestesi"
    );


    try {

        okAsesmenPraAnestesiState.sedangUpdate = true;

        if (button) {

            button.disabled = true;

            button.innerHTML = `
                <i class="fas fa-spinner fa-spin"></i>
                Memperbarui...
            `;

        }


        const response = await fetch(
            `${OK_ASESMEN_PRA_ANESTESI_API}/update/${asesmenId}`,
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


        const result = await bacaResponseJsonAnestesi(response);

        if (!response.ok || !result.success) {

            throw new Error(
                result.msg || "Gagal memperbarui asesmen pra anestesi."
            );

        }


        await tampilkanBerhasilAnestesi(
            result.msg || "Asesmen pra anestesi berhasil diperbarui."
        );


        tutupModalAnestesi();

        document.dispatchEvent(
            new CustomEvent(
                "ok:asesmen-pra-anestesi:tersimpan",
                {
                    detail: result.data || result
                }
            )
        );


    } catch (error) {

        console.error(
            "UPDATE ASESMEN PRA ANESTESI:",
            error
        );

        tampilkanPesanAnestesi(
            error.message,
            "error"
        );

    } finally {

        okAsesmenPraAnestesiState.sedangUpdate = false;

        if (button) {

            button.disabled = false;

            button.innerHTML = `
                <i class="fas fa-edit"></i>
                Update Asesmen
            `;

        }

    }

}


/* =========================================================
   NOTIFIKASI
========================================================= */

function tampilkanPesanAnestesi(pesan, icon = "error") {

    if (typeof Swal !== "undefined") {

        Swal.fire({
            icon: icon,
            title: icon === "warning"
                ? "Perhatian"
                : "Informasi",
            text: pesan,
            confirmButtonColor: "#084772"
        });

    } else {

        alert(pesan);

    }

}


async function tampilkanBerhasilAnestesi(pesan) {

    if (typeof Swal !== "undefined") {

        await Swal.fire({
            icon: "success",
            title: "Berhasil",
            text: pesan,
            confirmButtonText: "OK",
            confirmButtonColor: "#084772"
        });

    } else {

        alert(pesan);

    }

}

/* =========================================================
   AUTOCOMPLETE DOKTER ANESTESI
   API: /api/ok/asesmen-pra-anestesi/cari-dokter
========================================================= */


function initAutocompleteDokterAnestesi() {

    const input = elAsesmenAnestesi("anestesi_dokter_nama");
    const hidden = elAsesmenAnestesi("anestesi_dokter_anestesi_id");
    const dropdown = elAsesmenAnestesi("anestesi_dokter_suggestions");

    if (!input || !hidden || !dropdown) return;

    if (input.dataset.autocompleteInit === "1") return;
    input.dataset.autocompleteInit = "1";

    let timer = null;
    let requestSequence = 0;
    let activeIndex = -1;

    input.readOnly = false;

    // =====================================================
    // RESET NAVIGASI KEYBOARD
    // =====================================================

    function resetActiveDokter() {

        activeIndex = -1;

        dropdown.querySelectorAll(
            ".ok-anestesi-dokter-option"
        ).forEach(option => {
            option.classList.remove("active");
        });

    }


    // =====================================================
    // UPDATE DOKTER AKTIF
    // =====================================================

    function updateActiveDokter(index) {

        const options = dropdown.querySelectorAll(
            ".ok-anestesi-dokter-option"
        );

        if (!options.length) {
            activeIndex = -1;
            return;
        }

        if (index < 0) {
            index = options.length - 1;
        }

        if (index >= options.length) {
            index = 0;
        }

        activeIndex = index;

        options.forEach((option, i) => {

            option.classList.toggle(
                "active",
                i === activeIndex
            );

        });

        options[activeIndex].scrollIntoView({
            block: "nearest",
            behavior: "auto"
        });

    }


    // =====================================================
    // PILIH DOKTER
    // =====================================================

    function pilihDokterAnestesi(option) {

        if (!option) return;

        hidden.value = option.dataset.id || "";
        input.value = option.dataset.nama || "";

        clearTimeout(timer);

        dropdown.innerHTML = "";
        dropdown.classList.remove("active");

        activeIndex = -1;

    }


    // =====================================================
    // PENCARIAN DOKTER
    // =====================================================

    input.addEventListener("input", function () {

        const keyword = input.value.trim();

        // Batalkan pilihan sebelumnya jika teks berubah.
        hidden.value = "";

        clearTimeout(timer);

        const sequence = ++requestSequence;

        resetActiveDokter();

        if (keyword.length < 2) {

            dropdown.innerHTML = "";
            dropdown.classList.remove("active");

            return;
        }

        timer = setTimeout(async function () {

            try {

                dropdown.innerHTML = `
                    <div class="ok-anestesi-dokter-empty">
                        Mencari dokter...
                    </div>
                `;

                dropdown.classList.add("active");

                const response = await fetch(
                    `/api/ok/asesmen-pra-anestesi/cari-dokter?q=${encodeURIComponent(keyword)}`,
                    {
                        method: "GET",
                        headers: {
                            "Accept": "application/json"
                        },
                        credentials: "same-origin"
                    }
                );

                const result = await response.json();

                // Abaikan respons pencarian yang sudah kedaluwarsa.
                if (sequence !== requestSequence) return;

                if (!response.ok || !result.success) {
                    throw new Error(
                        result.msg || "Gagal mencari dokter."
                    );
                }

                const daftarDokter = Array.isArray(result.data)
                    ? result.data
                    : [];

                if (!daftarDokter.length) {

                    dropdown.innerHTML = `
                        <div class="ok-anestesi-dokter-empty">
                            Dokter tidak ditemukan.
                        </div>
                    `;

                    return;
                }

                dropdown.innerHTML = daftarDokter.map(dokter => {

                    const nama = escapeHtmlAnestesi(
                        dokter.nama_lengkap || ""
                    );

                    return `
                        <div
                            class="ok-anestesi-dokter-option"
                            data-id="${escapeHtmlAnestesi(dokter.dokter_id)}"
                            data-nama="${nama}"
                        >
                            ${nama}
                        </div>
                    `;

                }).join("");

                activeIndex = -1;

            } catch (error) {

                if (sequence !== requestSequence) return;

                console.error(
                    "[AUTOCOMPLETE DOKTER ANESTESI]",
                    error
                );

                dropdown.innerHTML = `
                    <div class="ok-anestesi-dokter-empty">
                        ${escapeHtmlAnestesi(error.message)}
                    </div>
                `;

            }

        }, 300);

    });


    // =====================================================
    // KLIK PILIH DOKTER
    // =====================================================

    dropdown.addEventListener("click", function (event) {

        const option = event.target.closest(
            ".ok-anestesi-dokter-option"
        );

        if (!option) return;

        pilihDokterAnestesi(option);

    });


    // =====================================================
    // NAVIGASI KEYBOARD
    // =====================================================

    input.addEventListener("keydown", function (event) {

        const options = dropdown.querySelectorAll(
            ".ok-anestesi-dokter-option"
        );

        // PANAH BAWAH
        if (event.key === "ArrowDown") {

            if (!dropdown.classList.contains("active")) return;

            if (!options.length) return;

            event.preventDefault();

            updateActiveDokter(activeIndex + 1);

        }

        // PANAH ATAS
        else if (event.key === "ArrowUp") {

            if (!dropdown.classList.contains("active")) return;

            if (!options.length) return;

            event.preventDefault();

            updateActiveDokter(activeIndex - 1);

        }

        // ENTER UNTUK MEMILIH
        else if (event.key === "Enter") {

            if (
                dropdown.classList.contains("active") &&
                options.length > 0
            ) {

                event.preventDefault();

                const selected = options[activeIndex];

                if (selected) {
                    pilihDokterAnestesi(selected);
                }

            }

        }

        // ESCAPE UNTUK MENUTUP
        else if (event.key === "Escape") {

            dropdown.classList.remove("active");

            resetActiveDokter();

        }

    });


    // =====================================================
    // TUTUP DROPDOWN KETIKA KLIK DI LUAR
    // =====================================================

    document.addEventListener("click", function (event) {

        if (
            !input.contains(event.target) &&
            !dropdown.contains(event.target)
        ) {

            dropdown.classList.remove("active");

            resetActiveDokter();

        }

    });


    // =====================================================
    // FOKUS KEMBALI KE INPUT
    // =====================================================

    input.addEventListener("focus", function () {

        if (input.value.trim().length >= 2 && !hidden.value) {
            input.dispatchEvent(new Event("input"));
        }

    });

}



/* =========================================================
   GLOBAL FUNCTION
   UNTUK KEBUTUHAN PEMANGGILAN DARI MODUL LAIN
========================================================= */

window.bukaAsesmenPraAnestesi =
    bukaAsesmenPraAnestesi;

window.tutupModalAnestesi =
    tutupModalAnestesi;