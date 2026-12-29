
/* =========================================================
   DSMARTHEALTH
   ASESMEN PRA BEDAH
   Formulir ERM PMC
========================================================= */

const okAsesmenPraBedahState = {
    modal: null,
    sedangMenyimpan: false,
    sedangUpdate: false,
    dataPasien: null,
    asesmenId: null,
    mode: "INSERT"
};

document.addEventListener("DOMContentLoaded", () => {
    initOkAsesmenPraBedah();
});

function initOkAsesmenPraBedah() {
    buatModalAsesmenPraBedah();
    initEventAsesmenPraBedah();
}

/* =========================================================
   GET DETAIL ASESMEN PRA BEDAH
========================================================= */
async function getDetailAsesmenPraBedah(orderId) {

    try {

        const response = await fetch(
            `/api/ok/asesmen-pra-bedah/detail/${orderId}`,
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
                result.msg || "Gagal mengambil data pasien."
            );
        }

        console.log(
            "DETAIL ASESMEN PRA BEDAH:",
            result
        );

        // Gabungkan exists dengan data agar bisa dibaca
        // langsung oleh bukaAsesmenPraBedah()
        return {
            ...result.data,
            exists: result.exists
        };

    } catch (error) {

        console.error(
            "GET DETAIL ASESMEN PRA BEDAH:",
            error
        );

        throw error;
    }
}
/* =========================================================
   HELPER
========================================================= */

function elAsesmen(id) {
    return document.getElementById(id);
}

function escapeAsesmen(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[c]);
}

function tanggalSekarangAsesmen() {
    const d = new Date();

    return [
        d.getFullYear(),
        String(d.getMonth() + 1).padStart(2, "0"),
        String(d.getDate()).padStart(2, "0")
    ].join("-");
}

function jamSekarangAsesmen() {
    const d = new Date();

    return [
        String(d.getHours()).padStart(2, "0"),
        String(d.getMinutes()).padStart(2, "0")
    ].join(":");
}





/* =========================================================
   MODAL
========================================================= */

function buatModalAsesmenPraBedah() {

    if (elAsesmen("modalOkAsesmenPraBedah")) return;

    const html = `
        <div id="modalOkAsesmenPraBedah"
             class="ok-asesmen-modal"
             aria-hidden="true">

            <div class="ok-asesmen-backdrop"></div>

            <div class="ok-asesmen-dialog">

                <!-- HEADER -->
                <div class="ok-asesmen-header">

                    <div class="ok-asesmen-header-icon">
                        <i class="fas fa-user-md"></i>
                    </div>

                    <div class="ok-asesmen-header-title">
                        <h3>Asesmen Pra Bedah</h3>
                        <span>Dokumentasi Rekam Medis Elektronik - IBS</span>
                    </div>

                    <button type="button"
                            class="ok-asesmen-close"
                            id="btnCloseAsesmenPraBedah">
                        <i class="fas fa-times"></i>
                    </button>

                </div>

                <!-- BODY -->
                <div class="ok-asesmen-body">

                    <form id="formOkAsesmenPraBedah">

                        <input type="hidden"
                               id="okAsesmenRencanaId">

                        <input type="hidden"
                               id="okAsesmenKunjunganId">

                        <input type="hidden"
                               id="okAsesmenPasienId">

                        <!-- IDENTITAS PASIEN -->
                        <section class="ok-asesmen-section">

                            <div class="ok-asesmen-section-title">
                                <i class="fas fa-id-card"></i>
                                Identitas Pasien
                            </div>

                            <div class="ok-asesmen-identity-grid">

                                <div class="ok-asesmen-field">
                                    <label>Nomor RM</label>
                                    <input
                                        type="text"
                                        id="okAsesmenNoRM"
                                        readonly
                                    >
                                </div>

                                <div class="ok-asesmen-field">
                                    <label>Nama Pasien</label>
                                    <input
                                        type="text"
                                        id="okAsesmenNama"
                                        readonly
                                    >
                                </div>

                                <div class="ok-asesmen-field">
                                    <label>Tanggal Lahir</label>
                                    <input
                                        type="text"
                                        id="okAsesmenTglLahir"
                                        readonly
                                    >
                                </div>

                                <div class="ok-asesmen-field">
                                    <label>Umur</label>
                                    <input
                                        type="text"
                                        id="okAsesmenUmur"
                                        readonly
                                    >
                                </div>

                                <div class="ok-asesmen-field full">
                                    <label>Alamat</label>
                                    <input
                                        type="text"
                                        id="okAsesmenAlamat"
                                        readonly
                                    >
                                </div>

                            </div>

                        </section>

                        <!-- INFORMASI ASESMEN -->
                        <section class="ok-asesmen-section">

                            <div class="ok-asesmen-section-title">
                                <i class="fas fa-calendar-check"></i>
                                Informasi Asesmen
                            </div>

                            <div class="ok-asesmen-info-grid">

                                <div class="ok-asesmen-field">
                                    <label>Tanggal</label>
                                    <input
                                        type="date"
                                        id="okAsesmenTanggal"
                                        required
                                    >
                                </div>

                                <div class="ok-asesmen-field">
                                    <label>Jam</label>
                                    <input
                                        type="time"
                                        id="okAsesmenJam"
                                        required
                                    >
                                </div>

                                <div class="ok-asesmen-field">
                                    <label>Ruang</label>
                                    <input
                                        type="text"
                                        id="okAsesmenRuang"
                                        readonly
                                        placeholder="Ruangan pasien"
                                    >
                                </div>

                            </div>

                        </section>

                        <!-- ASESMEN KLINIS -->
                        <section class="ok-asesmen-section">

                            <div class="ok-asesmen-section-title">
                                <i class="fas fa-stethoscope"></i>
                                Asesmen Klinis Pra Bedah
                            </div>

                            <div class="ok-asesmen-clinical-grid">

                                <div class="ok-asesmen-field">
                                    <label>
                                        Diagnosis Pra Operatif
                                        <span class="required">*</span>
                                    </label>

                                    <textarea id="okAsesmenDiagnosis"
                                              rows="3"
                                              required
                                              placeholder="Masukkan diagnosis pra operatif..."></textarea>
                                </div>

                                <div class="ok-asesmen-field">
                                    <label>
                                        Timing Tindakan
                                        <span class="required">*</span>
                                    </label>

                                    <textarea id="okAsesmenTiming"
                                              rows="3"
                                              required
                                              placeholder="Masukkan timing tindakan..."></textarea>
                                </div>

                                <div class="ok-asesmen-field full">
                                    <label>
                                        Indikasi Tindakan
                                        <span class="required">*</span>
                                    </label>

                                    <textarea id="okAsesmenIndikasi"
                                              rows="3"
                                              required
                                              placeholder="Jelaskan indikasi tindakan operasi..."></textarea>
                                </div>

                                <div class="ok-asesmen-field full">
                                    <label>
                                        Rencana Tindakan
                                        <span class="required">*</span>
                                    </label>

                                    <textarea id="okAsesmenRencana"
                                              rows="3"
                                              required
                                              placeholder="Tuliskan rencana tindakan..."></textarea>
                                </div>

                                <div class="ok-asesmen-field full">
                                    <label>
                                        Prosedur Tindakan
                                    </label>

                                    <textarea id="okAsesmenProsedur"
                                              rows="3"
                                              placeholder="Jelaskan prosedur tindakan..."></textarea>
                                </div>

                                <div class="ok-asesmen-field full">
                                    <label>
                                        Alternatif Lain
                                    </label>

                                    <textarea id="okAsesmenAlternatif"
                                              rows="3"
                                              placeholder="Tuliskan alternatif tindakan lain..."></textarea>
                                </div>

                                <div class="ok-asesmen-field full">
                                    <label>
                                        Risiko/Komplikasi dan Kemungkinan
                                        Perdarahan Intra Operasi
                                    </label>

                                    <textarea id="okAsesmenRisiko"
                                              rows="4"
                                              placeholder="Tuliskan risiko, komplikasi dan kemungkinan perdarahan..."></textarea>
                                </div>

                                <div class="ok-asesmen-field full">
                                    <label>
                                        Pemantauan Khusus Pasca Tindakan
                                    </label>

                                    <textarea id="okAsesmenPemantauan"
                                              rows="3"
                                              placeholder="Tuliskan pemantauan khusus setelah tindakan..."></textarea>
                                </div>

                            </div>

                        </section>

                        <!-- DPJP -->
                        <section class="ok-asesmen-section">

                            <div class="ok-asesmen-section-title">
                                <i class="fas fa-user-doctor"></i>
                                Dokter Penanggung Jawab Pelayanan
                            </div>

                            <div class="ok-asesmen-grid">

                                <div class="ok-asesmen-field full">
                                    <label>DPJP</label>

                                    <input
                                        type="text"
                                        id="okAsesmenDPJP"
                                        placeholder="Nama dokter penanggung jawab"
                                    >
                                </div>

                            </div>

                            <div class="ok-asesmen-signature">

                                <div class="ok-asesmen-signature-box">
                                    <span>Cilacap, tanggal asesmen</span>
                                    <strong>DPJP</strong>

                                    <div class="ok-asesmen-signature-space">
                                        Tanda tangan
                                    </div>

                                    <div class="ok-asesmen-signature-name">
                                        (Nama dan Gelar Dokter)
                                    </div>
                                </div>

                            </div>

                        </section>

                    </form>

                </div>

                <!-- FOOTER -->
                <div class="ok-asesmen-footer">

                    <span class="ok-asesmen-footer-info">
                        <i class="fas fa-info-circle"></i>
                        Pastikan asesmen telah diisi dengan benar.
                    </span>

                    <div class="ok-asesmen-footer-actions">

                        <button type="button"
                                class="ok-asesmen-btn secondary"
                                id="btnBatalAsesmenPraBedah">
                            Tutup
                        </button>

                        <button type="button"
                                class="ok-asesmen-btn primary"
                                id="btnSimpanAsesmenPraBedah">
                            <i class="fas fa-save"></i>
                            Simpan Asesmen
                        </button>

                        <button type="button"
                                class="ok-asesmen-btn primary"
                                id="btnUpdateAsesmenPraBedah"
                                style="display:none;">
                            <i class="fas fa-edit"></i>
                            Update Asesmen
                        </button>

                    </div>

                </div>

            </div>

        </div>
    `;

    document.body.insertAdjacentHTML("beforeend", html);

    okAsesmenPraBedahState.modal =
        elAsesmen("modalOkAsesmenPraBedah");
}

/* =========================================================
   OPEN MODAL
========================================================= */

function bukaAsesmenPraBedah(data) {

    if (!data) return;

    const modal = elAsesmen(
        "modalOkAsesmenPraBedah"
    );

    if (!modal) return;

    const pasien = data.pasien || {};
    const kunjungan = data.kunjungan || {};
    const ruangan = data.ruangan || {};
    const dokter = data.dokter || {};
    const asesmen = data.asesmen || {};

    // =========================================
    // RESET FORM
    // =========================================

    const form = elAsesmen("formOkAsesmenPraBedah");

    if (form) {
        form.reset();
    }

    // =========================================
    // IDENTIFIKASI MODE INSERT / UPDATE
    // =========================================

    const sudahAda = Boolean(
        data.exists &&
        asesmen.ok_asesmen_pra_bedah_id
    );

    okAsesmenPraBedahState.mode =
        sudahAda ? "UPDATE" : "INSERT";

    okAsesmenPraBedahState.asesmenId =
        sudahAda
            ? asesmen.ok_asesmen_pra_bedah_id
            : null;

    // =========================================
    // ATUR TOMBOL SIMPAN DAN UPDATE
    // =========================================

    const btnSimpan = elAsesmen(
        "btnSimpanAsesmenPraBedah"
    );

    const btnUpdate = elAsesmen(
        "btnUpdateAsesmenPraBedah"
    );

    if (btnSimpan) {
        btnSimpan.style.display =
            sudahAda ? "none" : "";
    }

    if (btnUpdate) {
        btnUpdate.style.display =
            sudahAda ? "" : "none";
    }

    // =========================================
    // IDENTITAS TRANSAKSI
    // =========================================

    elAsesmen("okAsesmenRencanaId").value =
        data.ok_rencana_operasi_id || "";

    elAsesmen("okAsesmenKunjunganId").value =
        data.kunjungan_id ||
        kunjungan.kunjungan_id || "";

    elAsesmen("okAsesmenPasienId").value =
        data.pasien_id ||
        pasien.pasien_id || "";

    // =========================================
    // IDENTITAS PASIEN
    // =========================================

    elAsesmen("okAsesmenNoRM").value =
        pasien.no_rm || "";

    elAsesmen("okAsesmenNama").value =
        pasien.nama || "";

    elAsesmen("okAsesmenTglLahir").value =
        pasien.tanggal_lahir || "";

    elAsesmen("okAsesmenUmur").value =
        pasien.umur || "";

    elAsesmen("okAsesmenAlamat").value =
        pasien.alamat || "";

    // =========================================
    // INFORMASI ASESMEN
    // =========================================

    elAsesmen("okAsesmenTanggal").value =
        tanggalSekarangAsesmen();

    elAsesmen("okAsesmenJam").value =
        jamSekarangAsesmen();

    // =========================================
    // RUANGAN PASIEN
    // READ ONLY - DARI API GET
    // =========================================

    const inputRuangan = elAsesmen(
        "okAsesmenRuang"
    );

    if (inputRuangan) {
        inputRuangan.value =
            String(ruangan.nama || "").trim();
    }

    // =========================================
    // DOKTER PENANGGUNG JAWAB
    // =========================================

    elAsesmen("okAsesmenDPJP").value =
        String(dokter.nama || "").trim();

    // =========================================
    // ISI ASESMEN JIKA TRANSAKSI SUDAH ADA
    // =========================================

    if (sudahAda) {

        const nilai = (field) => {
            return String(
                asesmen[field] ?? ""
            ).trim();
        };

        elAsesmen("okAsesmenDiagnosis").value =
            nilai("diagnosis_pra_operatif");

        elAsesmen("okAsesmenTiming").value =
            nilai("timing_tindakan");

        elAsesmen("okAsesmenIndikasi").value =
            nilai("indikasi_tindakan");

        elAsesmen("okAsesmenRencana").value =
            nilai("rencana_tindakan");

        elAsesmen("okAsesmenProsedur").value =
            nilai("prosedur_tindakan");

        elAsesmen("okAsesmenAlternatif").value =
            nilai("alternatif_lain");

        elAsesmen("okAsesmenRisiko").value =
            nilai("risiko_komplikasi_perdarahan");

        elAsesmen("okAsesmenPemantauan").value =
            nilai("pemantauan_khusus_pasca_tindakan");

        // =====================================
        // TANGGAL DAN JAM ASESMEN TERSIMPAN
        // =====================================

        if (asesmen.tanggal_asesmen) {

            const tanggalJam =
                String(asesmen.tanggal_asesmen)
                    .replace("T", " ");

            const [tanggal, jam] =
                tanggalJam.split(" ");

            elAsesmen("okAsesmenTanggal").value =
                tanggal || tanggalSekarangAsesmen();

            elAsesmen("okAsesmenJam").value =
                jam
                    ? jam.substring(0, 5)
                    : jamSekarangAsesmen();
        }
    }

    // =========================================
    // SIMPAN DATA PASIEN AKTIF
    // =========================================

    okAsesmenPraBedahState.dataPasien = data;

    // =========================================
    // TAMPILKAN MODAL
    // =========================================

    modal.classList.add("active");

    modal.setAttribute("aria-hidden", "false");

    document.body.classList.add("ok-asesmen-open");

    // =========================================
    // HILANGKAN FOKUS OTOMATIS
    // =========================================

    requestAnimationFrame(() => {

        if (document.activeElement instanceof HTMLElement) {
            document.activeElement.blur();
        }

    });

}


function tutupAsesmenPraBedah() {

    const modal = elAsesmen("modalOkAsesmenPraBedah");

    if (!modal) return;

    modal.classList.remove("active");
    modal.setAttribute("aria-hidden", "true");

    document.body.classList.remove("ok-asesmen-open");
}

/* =========================================================
   EVENT
========================================================= */

function initEventAsesmenPraBedah() {

    document.addEventListener("click", async function(e) {

        const trigger = e.target.closest(
            ".btn-ok-asesmen-pra-bedah"
        );

        if (trigger) {

            e.preventDefault();

            if (trigger.dataset.loading === "true") {
                return;
            }

            const orderId =
                trigger.dataset.okRencanaOperasiId ||
                trigger.dataset.okId;

            if (!orderId) {
                alert("ID rencana operasi tidak ditemukan.");
                return;
            }

            trigger.dataset.loading = "true";

            try {

                // Ambil data dari API
                const data = await getDetailAsesmenPraBedah(
                    orderId
                );

                // Buka popup dengan hasil GET
                bukaAsesmenPraBedah(data);

            } catch (error) {

                if (typeof Swal !== "undefined") {
                    await Swal.fire(
                        "Gagal Mengambil Data",
                        error.message,
                        "error"
                    );
                } else {
                    alert(error.message);
                }

            } finally {

                trigger.dataset.loading = "false";

            }

            return;
        }

        if (
            e.target.closest("#btnCloseAsesmenPraBedah") ||
            e.target.closest("#btnBatalAsesmenPraBedah")
        ) {
            tutupAsesmenPraBedah();
            return;
        }

        if (
            e.target.classList.contains(
                "ok-asesmen-backdrop"
            )
        ) {
            tutupAsesmenPraBedah();
            return;
        }

        if (
            e.target.closest("#btnSimpanAsesmenPraBedah")
        ) {
            simpanAsesmenPraBedah();
            return;
        }
        
        if (
            e.target.closest("#btnUpdateAsesmenPraBedah")
        ) {
            updateAsesmenPraBedah();
            return;
        }

    });

    document.addEventListener("keydown", function(e) {

        if (
            e.key === "Escape" &&
            elAsesmen("modalOkAsesmenPraBedah")
                ?.classList.contains("active")
        ) {
            tutupAsesmenPraBedah();
        }

    });

}


/* =========================================================
   COLLECT PAYLOAD
========================================================= */


function collectAsesmenPraBedah() {

    const form = elAsesmen("formOkAsesmenPraBedah");

    if (!form.reportValidity()) {
        return null;
    }

    return {
        ok_rencana_operasi_id:
            elAsesmen("okAsesmenRencanaId").value,

        tanggal:
            elAsesmen("okAsesmenTanggal").value,

        jam:
            elAsesmen("okAsesmenJam").value,

        diagnosis_pra_operatif:
            elAsesmen("okAsesmenDiagnosis").value.trim(),

        timing_tindakan:
            elAsesmen("okAsesmenTiming").value.trim(),

        indikasi_tindakan:
            elAsesmen("okAsesmenIndikasi").value.trim(),

        rencana_tindakan:
            elAsesmen("okAsesmenRencana").value.trim(),

        prosedur_tindakan:
            elAsesmen("okAsesmenProsedur").value.trim(),

        alternatif_lain:
            elAsesmen("okAsesmenAlternatif").value.trim(),

        risiko_komplikasi_perdarahan:
            elAsesmen("okAsesmenRisiko").value.trim(),

        pemantauan_khusus_pasca_tindakan:
            elAsesmen("okAsesmenPemantauan").value.trim()
    };
}


/* =========================================================
   SIMPAN
   EVENT DISEDIAKAN UNTUK INTEGRASI API BERIKUTNYA
========================================================= */


async function simpanAsesmenPraBedah() {

    if (okAsesmenPraBedahState.sedangMenyimpan) {
        return;
    }

    const payload = collectAsesmenPraBedah();

    if (!payload) return;

    if (!payload.ok_rencana_operasi_id) {
        alert("ID rencana operasi tidak ditemukan.");
        return;
    }

    const button = elAsesmen("btnSimpanAsesmenPraBedah");

    try {

        okAsesmenPraBedahState.sedangMenyimpan = true;

        if (button) {
            button.disabled = true;
            button.innerHTML = `
                <i class="fas fa-spinner fa-spin"></i>
                Menyimpan...
            `;
        }

        const response = await fetch(
            "/api/ok/asesmen-pra-bedah/simpan",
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

        if (!response.ok || !result.success) {
            throw new Error(
                result.msg || "Gagal menyimpan asesmen pra bedah."
            );
        }

        console.log(
            "ASESMEN PRA BEDAH BERHASIL DISIMPAN:",
            result.data
        );

        if (typeof Swal !== "undefined") {

            await Swal.fire({
                icon: "success",
                title: "Berhasil Disimpan",
                text: result.msg || "Asesmen pra bedah berhasil disimpan.",
                confirmButtonText: "OK"
            });

        } else {

            alert(
                result.msg || "Asesmen pra bedah berhasil disimpan."
            );

        }

        // Tutup modal setelah berhasil
        tutupAsesmenPraBedah();

        // Beri tahu halaman jika ada komponen lain yang perlu diperbarui
        document.dispatchEvent(
            new CustomEvent(
                "ok:asesmen-pra-bedah:tersimpan",
                {
                    detail: result.data
                }
            )
        );

        return result.data;

    } catch (error) {

        console.error(
            "ERROR SIMPAN ASESMEN PRA BEDAH:",
            error
        );

        if (typeof Swal !== "undefined") {

            await Swal.fire({
                icon: "error",
                title: "Gagal Menyimpan",
                text: error.message || "Terjadi kesalahan saat menyimpan asesmen."
            });

        } else {

            alert(error.message);

        }

    } finally {

        okAsesmenPraBedahState.sedangMenyimpan = false;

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
   UPDATE ASESMEN PRA BEDAH
========================================================= */

async function updateAsesmenPraBedah() {

    if (okAsesmenPraBedahState.sedangUpdate) {
        return;
    }

    // Pastikan mode UPDATE
    if (
        okAsesmenPraBedahState.mode !== "UPDATE" ||
        !okAsesmenPraBedahState.asesmenId
    ) {
        alert("Data asesmen yang akan diperbarui tidak ditemukan.");
        return;
    }

    const payload = collectAsesmenPraBedah();

    if (!payload) return;

    const button = elAsesmen("btnUpdateAsesmenPraBedah");

    try {

        okAsesmenPraBedahState.sedangUpdate = true;

        if (button) {
            button.disabled = true;
            button.innerHTML = `
                <i class="fas fa-spinner fa-spin"></i>
                Memperbarui...
            `;
        }

        // Kirim ke endpoint simpan yang menggunakan ON CONFLICT DO UPDATE
        const response = await fetch(
            "/api/ok/asesmen-pra-bedah/simpan",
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

        if (!response.ok || !result.success) {
            throw new Error(
                result.msg || "Gagal memperbarui asesmen pra bedah."
            );
        }

        console.log(
            "ASESMEN PRA BEDAH BERHASIL DIPERBARUI:",
            result.data
        );

        if (typeof Swal !== "undefined") {

            await Swal.fire({
                icon: "success",
                title: "Berhasil Diperbarui",
                text: result.msg || "Asesmen pra bedah berhasil diperbarui.",
                confirmButtonText: "OK"
            });

        } else {

            alert(
                result.msg || "Asesmen pra bedah berhasil diperbarui."
            );

        }

        tutupAsesmenPraBedah();

        document.dispatchEvent(
            new CustomEvent(
                "ok:asesmen-pra-bedah:tersimpan",
                {
                    detail: result.data
                }
            )
        );

        return result.data;

    } catch (error) {

        console.error(
            "ERROR UPDATE ASESMEN PRA BEDAH:",
            error
        );

        if (typeof Swal !== "undefined") {

            await Swal.fire({
                icon: "error",
                title: "Gagal Memperbarui",
                text: error.message
            });

        } else {

            alert(error.message);

        }

    } finally {

        okAsesmenPraBedahState.sedangUpdate = false;

        if (button) {
            button.disabled = false;
            button.innerHTML = `
                <i class="fas fa-edit"></i>
                Update Asesmen
            `;
        }

    }
}
