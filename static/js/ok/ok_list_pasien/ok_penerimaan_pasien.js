
/* ============================================================
   BEDAH CENTRAL - PENERIMAAN PASIEN
   File: ok_penerimaan_pasien.js
   DSmartHealth

   Menggunakan transaksi yang sama:
   ok_serah_terima_trx

   Tidak membuat transaksi pengiriman baru.
============================================================ */


/* ============================================================
   KONFIGURASI API
============================================================ */


const OK_PENERIMAAN_CONFIG = {
    API_DETAIL_PENERIMAAN:
        "/api/soap/bedah-central/penerimaan/detail",

    API_SIMPAN_PENERIMAAN:
        "/api/soap/bedah-central/penerimaan/simpan",
    
    API_MASTER_CHECKLIST:
        "/api/soap/bedah-central/penerimaan/master-checklist"
};



/* ============================================================
   STATE
============================================================ */

const okPenerimaanState = {
    orderId: null,
    kunjunganId: null,
    kunjunganInapId: null,

    serahTerimaId: null,
    verifikasiId: null,

    dataSerahTerima: null,
    masterChecklist: [],

    sedangMemuat: false,
    sedangMenyimpan: false
};


/* ============================================================
   LOAD MASTER CHECKLIST PENERIMAAN
============================================================ */

async function loadMasterChecklistPenerimaanOk() {

    const response = await fetch(
        OK_PENERIMAAN_CONFIG.API_MASTER_CHECKLIST,
        {
            method: "GET",
            headers: {
                "Accept": "application/json"
            },
            credentials: "same-origin"
        }
    );

    const result = await response.json();

    if (!response.ok) {
        throw new Error(
            result.msg ||
            result.message ||
            "Gagal mengambil master checklist."
        );
    }

    // Respons API kamu berbentuk { data: [...] }
    if (!Array.isArray(result.data)) {
        throw new Error("Format master checklist tidak valid.");
    }

    if (result.data.length === 0) {
        throw new Error("Master checklist belum memiliki data aktif.");
    }

    okPenerimaanState.masterChecklist = [...result.data].sort(
        (a, b) => Number(a.urutan) - Number(b.urutan)
    );

    return okPenerimaanState.masterChecklist;
}


/* ============================================================
   INITIALIZE EVENT
============================================================ */

document.addEventListener("DOMContentLoaded", function () {
    initEventPenerimaanPasienOk();
});


function initEventPenerimaanPasienOk() {

    // Event delegation agar tetap bekerja setelah card dirender ulang.
    document.addEventListener("click", function (event) {

        const tombol = event.target.closest(
            ".btn-ok-penerimaan"
        );

        if (!tombol) return;

        event.preventDefault();

        const orderId =
            tombol.dataset.okRencanaOperasiId ||
            tombol.dataset.okId;

        const kunjunganId =
            tombol.dataset.kunjunganId || "";

        const kunjunganInapId =
            tombol.dataset.kunjunganInapId || "";

        if (!orderId) {
            tampilkanPesanPenerimaanOk(
                "ID rencana operasi tidak ditemukan.",
                "warning"
            );
            return;
        }

        bukaPenerimaanPasienOk(
            Number(orderId),
            Number(kunjunganId) || null,
            Number(kunjunganInapId) || null
        );
    });

}


/* ============================================================
   HELPER
============================================================ */

function elementPenerimaanOk(id) {
    return document.getElementById(id);
}


function escapePenerimaanOk(value) {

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


function formatTanggalPenerimaanOk(value) {

    if (!value) return "-";

    const tanggal = new Date(value);

    if (Number.isNaN(tanggal.getTime())) {
        return value;
    }

    return tanggal.toLocaleString("id-ID", {
        day: "2-digit",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });

}


function waktuSekarangPenerimaanOk() {

    const sekarang = new Date();

    const tahun = sekarang.getFullYear();
    const bulan = String(sekarang.getMonth() + 1).padStart(2, "0");
    const hari = String(sekarang.getDate()).padStart(2, "0");

    const jam = String(sekarang.getHours()).padStart(2, "0");
    const menit = String(sekarang.getMinutes()).padStart(2, "0");

    return `${tahun}-${bulan}-${hari}T${jam}:${menit}`;

}


function tampilkanPesanPenerimaanOk(
    pesan,
    icon = "error"
) {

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


/* ============================================================
   BUKA POPUP PENERIMAAN PASIEN
============================================================ */


async function bukaPenerimaanPasienOk(
    orderId,
    kunjunganId = null,
    kunjunganInapId = null
) {

    if (okPenerimaanState.sedangMemuat) return;

    okPenerimaanState.orderId = orderId;
    okPenerimaanState.kunjunganId = kunjunganId;
    okPenerimaanState.kunjunganInapId = kunjunganInapId;

    okPenerimaanState.serahTerimaId = null;
    okPenerimaanState.verifikasiId = null;
    okPenerimaanState.dataSerahTerima = null;

    okPenerimaanState.sedangMemuat = true;

    try {

        // ================================================
        // 1. GET API PENERIMAAN
        // ================================================

        const response = await fetch(
            `${OK_PENERIMAAN_CONFIG.API_DETAIL_PENERIMAAN}/${orderId}`,
            {
                method: "GET",
                headers: {
                    "Accept": "application/json"
                },
                credentials: "same-origin"
            }
        );

        const result = await response.json();

        if (!response.ok || result.success !== true) {
            throw new Error(
                result.msg ||
                result.message ||
                "Gagal mengambil data penerimaan pasien."
            );
        }

        // ================================================
        // 2. VALIDASI PENGIRIMAN
        // ================================================

        if (!result.exists || !result.data) {
            throw new Error(
                result.msg ||
                "Ruangan belum mengirimkan pasien melalui serah terima."
            );
        }

        const data = result.data;

        if (!data.ok_serah_terima_id) {
            throw new Error(
                "ID transaksi serah terima tidak ditemukan."
            );
        }

        // ================================================
        // 3. SIMPAN STATE
        // ================================================

        okPenerimaanState.serahTerimaId =
            Number(data.ok_serah_terima_id);

        okPenerimaanState.verifikasiId =
            data.ok_verifikasi_id
                ? Number(data.ok_verifikasi_id)
                : null;

        okPenerimaanState.dataSerahTerima = data;

        // ================================================
        // 4. TAMPILKAN POPUP
        // ================================================
        await loadMasterChecklistPenerimaanOk();

        await renderPopupPenerimaanPasienOk(data);

    } catch (error) {

        console.error(
            "[PENERIMAAN PASIEN OK]",
            error
        );

        tampilkanPesanPenerimaanOk(
            error.message,
            "warning"
        );

    } finally {

        okPenerimaanState.sedangMemuat = false;

    }

}


function renderPenunjangPenerimaanOk(data = []) {

    if (!Array.isArray(data) || !data.length) {
        return `
            <section class="ok-penerimaan-section">

                <div class="ok-penerimaan-section-title">
                    <i class="fas fa-microscope"></i>
                    Pemeriksaan Penunjang
                </div>

                <div class="ok-penerimaan-muted">
                    Tidak ada pemeriksaan penunjang yang disertakan.
                </div>

            </section>
        `;
    }

    return `
        <section class="ok-penerimaan-section">

            <div class="ok-penerimaan-section-title">
                <i class="fas fa-microscope"></i>
                Pemeriksaan Penunjang dari Ruangan
            </div>

            <div class="ok-penerimaan-penunjang-list">

                ${data.map((item, index) => {

                    const labId = item.lab_order_id;
                    const radId = item.radiologi_order_id;

                    if (!labId && !radId) return "";

                    const jenis = labId ? "LAB" : "RAD";
                    const orderId = labId || radId;
                    const label = labId ? "Laboratorium" : "Radiologi";

                    // Nomor order untuk ditampilkan.
                    const nomorOrder = labId
                        ? item.nomor_order_lab
                        : item.nomor_order_radiologi;

                    return `
                        <div class="ok-penerimaan-penunjang-item">

                            <div class="ok-penerimaan-penunjang-header">

                                <!-- INFORMASI PENUNJANG -->
                                <div class="ok-penerimaan-penunjang-info">

                                    <span class="ok-penerimaan-penunjang-icon ${jenis.toLowerCase()}">
                                        <i class="fas ${labId ? "fa-vials" : "fa-x-ray"}"></i>
                                    </span>

                                    <div>
                                        <strong>${label}</strong>

                                        <small>
                                            Nomor Order:
                                            ${escapePenerimaanOk(nomorOrder || "-")}
                                        </small>
                                    </div>

                                </div>

                                <!-- TOMBOL LIHAT HASIL -->
                                <button
                                    type="button"
                                    class="ok-penerimaan-btn-hasil"
                                    data-jenis="${jenis}"
                                    data-order-id="${escapePenerimaanOk(orderId)}"
                                    onclick="lihatHasilPenunjangPenerimaanOk(this)"
                                >
                                    <i class="fas fa-eye"></i>
                                    Lihat Hasil
                                </button>

                            </div>

                            <!-- CONTAINER HASIL -->
                            <div class="ok-penerimaan-hasil-container"></div>

                        </div>
                    `;

                }).join("")}

            </div>

        </section>
    `;
}


async function lihatHasilPenunjangPenerimaanOk(button) {

    const jenis = button.dataset.jenis;
    const orderId = button.dataset.orderId;

    // Cari container dari parent utama item penunjang,
    // bukan dari parent tombol.
    const item = button.closest(
        ".ok-penerimaan-penunjang-item"
    );

    const container = item?.querySelector(
        ".ok-penerimaan-hasil-container"
    );

    if (!jenis || !orderId || !container) {
        console.error("[PENERIMAAN OK] Elemen penunjang tidak ditemukan.", {
            jenis,
            orderId,
            item,
            container
        });
        return;
    }

    // Jika hasil sedang terbuka, tutup.
    if (container.classList.contains("show")) {

        container.classList.remove("show");
        container.innerHTML = "";

        button.innerHTML = `
            <i class="fas fa-eye"></i>
            Lihat Hasil
        `;

        return;
    }

    // Tampilkan loading.
    container.classList.add("show");

    container.innerHTML = `
        <div class="ok-penerimaan-hasil-loading">
            <i class="fas fa-spinner fa-spin"></i>
            Memuat hasil pemeriksaan...
        </div>
    `;

    button.disabled = true;

    try {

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
                result.msg ||
                result.message ||
                "Hasil pemeriksaan tidak tersedia."
            );
        }

        // Render hasil sesuai jenis pemeriksaan.
        container.innerHTML = jenis === "LAB"
            ? renderHasilLabPenerimaanOk(result.data)
            : renderHasilRadiologiPenerimaanOk(result.data);

        button.innerHTML = `
            <i class="fas fa-chevron-up"></i>
            Tutup Hasil
        `;

    } catch (error) {

        console.error(
            "[PENERIMAAN OK] Gagal memuat hasil penunjang:",
            error
        );

        container.innerHTML = `
            <div class="ok-penerimaan-hasil-error">
                ${escapePenerimaanOk(error.message)}
            </div>
        `;

        button.innerHTML = `
            <i class="fas fa-chevron-up"></i>
            Tutup Hasil
        `;

    } finally {

        button.disabled = false;

    }
}



/* ============================================================
   RENDER POPUP
============================================================ */

async function renderPopupPenerimaanPasienOk(data) {

    const klinis = data.kondisi_klinis || {};
    const catatan = data.catatan || {};

    // =====================================================
    // AMBIL NAMA MASTER KESADARAN DAN KONDISI UMUM
    // =====================================================

    let namaKesadaran = "-";
    let namaKondisiUmum = "-";

    try {

        const [resKesadaran, resKondisiUmum] = await Promise.all([

            fetch("/api/master/kesadaran-fisik", {
                credentials: "same-origin"
            }),

            fetch("/api/master/kondisi-umum", {
                credentials: "same-origin"
            })

        ]);

        if (!resKesadaran.ok) {
            throw new Error("Gagal mengambil master kesadaran.");
        }

        if (!resKondisiUmum.ok) {
            throw new Error("Gagal mengambil master kondisi umum.");
        }

        const [masterKesadaran, masterKondisiUmum] =
            await Promise.all([
                resKesadaran.json(),
                resKondisiUmum.json()
            ]);

        // Cari nama berdasarkan ID
        const kesadaran = masterKesadaran.find(item =>
            String(item.id) === String(klinis.kesadaran_id)
        );

        const kondisiUmum = masterKondisiUmum.find(item =>
            String(item.id) === String(klinis.kondisi_umum_id)
        );

        namaKesadaran = kesadaran?.nama || "-";
        namaKondisiUmum = kondisiUmum?.nama || "-";

    } catch (error) {

        console.error(
            "[PENERIMAAN OK] Gagal memuat master kondisi klinis:",
            error
        );

        // Jangan tampilkan ID jika master gagal dimuat.
        namaKesadaran = "Master tidak tersedia";
        namaKondisiUmum = "Master tidak tersedia";

    }


    // =====================================================
    // HTML POPUP
    // =====================================================

    const html = `

        <div class="ok-penerimaan-wrapper">

            <!-- INFORMASI TRANSAKSI -->

            <div class="ok-penerimaan-section">

                <div class="ok-penerimaan-section-title">
                    <i class="fas fa-exchange-alt"></i>
                    Informasi Serah Terima dari Ruangan
                </div>

                <div class="ok-penerimaan-info-grid">

                    <div class="ok-penerimaan-info-item">
                        <span>Nomor Perencanaan</span>
                        <strong>
                            ${escapePenerimaanOk(data.ok_nomor_rencana || "-")}
                        </strong>
                    </div>

                    <div class="ok-penerimaan-info-item">
                        <span>Petugas Pengirim</span>
                        <strong>
                            ${escapePenerimaanOk(data.pegawai_pengirim_nama || "-")}
                        </strong>
                    </div>

                    <div class="ok-penerimaan-info-item">
                        <span>Waktu Pengiriman</span>
                        <strong>
                            ${escapePenerimaanOk(
                                formatTanggalPenerimaanOk(data.tanggal_serah_terima)
                            )}
                        </strong>
                    </div>
                        
                    <div class="ok-penerimaan-info-item">
                        <span>Status Penerimaan</span>
                        <strong class="ok-penerimaan-status-menunggu">
                            MENUNGGU PENERIMAAN OK
                        </strong>
                    </div>
                        
                </div>

            </div>


            <!-- KONDISI KLINIS -->

            <div class="ok-penerimaan-section">

                <div class="ok-penerimaan-section-title">
                    <i class="fas fa-heartbeat"></i>
                    Kondisi Klinis Saat Dikirim
                </div>

                <div class="ok-penerimaan-vital-grid">

                    ${renderVitalPenerimaanOk(
                        "Tekanan Darah",
                        `${klinis.td_sistolik ?? "-"} / ${klinis.td_diastolik ?? "-"} mmHg`
                    )}

                    ${renderVitalPenerimaanOk(
                        "Nadi",
                        `${klinis.nadi ?? "-"} x/menit`
                    )}

                    ${renderVitalPenerimaanOk(
                        "Respirasi",
                        `${klinis.respirasi ?? "-"} x/menit`
                    )}

                    ${renderVitalPenerimaanOk(
                        "Suhu",
                        `${klinis.suhu ?? "-"} °C`
                    )}

                    ${renderVitalPenerimaanOk(
                        "SpO2",
                        `${klinis.spo2 ?? "-"} %`
                    )}

                    ${renderVitalPenerimaanOk(
                        "Skala Nyeri",
                        klinis.skala_nyeri ?? "-"
                    )}

                    ${renderVitalPenerimaanOk(
                        "Kesadaran",
                        namaKesadaran
                    )}

                    ${renderVitalPenerimaanOk(
                        "Kondisi Umum",
                        namaKondisiUmum
                    )}

                </div>

            </div>


            <!-- CATATAN PENGIRIM -->

            <div class="ok-penerimaan-section">

                <div class="ok-penerimaan-section-title">
                    <i class="fas fa-notes-medical"></i>
                    Catatan dari Ruangan
                </div>

                <div class="ok-penerimaan-catatan-grid">

                    <div>
                        <label>Keluhan Khusus</label>
                        <div class="ok-penerimaan-readonly">
                            ${escapePenerimaanOk(catatan.keluhan || "-")}
                        </div>
                    </div>

                    <div>
                        <label>Obat Terakhir</label>
                        <div class="ok-penerimaan-readonly">
                            ${escapePenerimaanOk(
                                catatan.obat_terakhir || "-"
                            )}
                        </div>
                    </div>

                    <div>
                        <label>Catatan Tambahan</label>
                        <div class="ok-penerimaan-readonly">
                            ${escapePenerimaanOk(
                                catatan.catatan_tambahan || "-"
                            )}
                        </div>
                    </div>

                    <div>
                        <label>Alat / Perangkat Lainnya</label>
                        <div class="ok-penerimaan-readonly">
                            ${escapePenerimaanOk(
                                data.alat_lainnya || "-"
                            )}
                        </div>
                    </div>

                </div>

            </div>


            ${renderAlatPenerimaanOk(
                data.alat || [],
                data.alat_lainnya || ""
            )}

            ${renderPersiapanPenerimaanOk(
                data.persiapan || []
            )}
            ${renderPenunjangPenerimaanOk(
                data.penunjang || []
            )}

            ${renderAnatomiPenerimaanOk(
                data.anatomi || []
            )}


            <!-- CHECKLIST PENERIMAAN OK -->

            <div class="ok-penerimaan-section">

                <div class="ok-penerimaan-section-title">
                    <i class="fas fa-clipboard-check"></i>
                    Pemeriksaan Saat Pasien Diterima di OK
                </div>

                <div class="ok-penerimaan-info-note">
                    Periksa kondisi pasien dan kelengkapan dokumen
                    sebelum pasien dinyatakan diterima oleh Kamar Operasi.
                </div>

                <div class="ok-penerimaan-checklist">

                    ${renderChecklistPenerimaanOk(
                        data.penerimaan?.checklist || []
                    )}

                </div>

            </div>


            <!-- PETUGAS PENERIMA -->

            <div class="ok-penerimaan-section">

                <div class="ok-penerimaan-section-title">
                    <i class="fas fa-user-nurse"></i>
                    Petugas Penerima
                </div>

                <div class="ok-penerimaan-form-grid">

                    <div class="ok-penerimaan-form-group">
                        <label for="okPenerimaanNamaPetugas">
                            Nama Petugas Penerima
                            <span class="required">*</span>
                        </label>

                        <div class="ok-penerimaan-petugas-wrapper">

                            <input
                                type="text"
                                id="okPenerimaanNamaPetugas"
                                class="form-control"
                                placeholder="Cari nama petugas penerima..."
                                autocomplete="off"
                            >

                            <input
                                type="hidden"
                                id="okPenerimaanPegawaiId"
                            >

                            <div
                                id="okPenerimaanPetugasSuggestions"
                                class="ok-penerimaan-petugas-suggestions"
                            ></div>

                        </div>
                    </div>

                    <div class="ok-penerimaan-form-group">
                        <label for="okPenerimaanWaktu">
                            Tanggal dan Jam Penerimaan
                            <span class="required">*</span>
                        </label>

                        <input
                            type="datetime-local"
                            id="okPenerimaanWaktu"
                            class="form-control"
                            value="${waktuSekarangPenerimaanOk()}"
                        >
                    </div>

                    <div class="ok-penerimaan-form-group full">
                        <label for="okPenerimaanCatatan">
                            Catatan Penerimaan
                        </label>

                        <textarea
                            id="okPenerimaanCatatan"
                            class="form-control"
                            rows="3"
                            placeholder="Catatan kondisi pasien saat diterima..."
                        ></textarea>
                    </div>

                </div>

            </div>

            <div
                id="okPenerimaanError"
                class="ok-penerimaan-error"
                style="display:none"
            ></div>

        </div>

    `;


    // =====================================================
    // SWEETALERT
    // =====================================================

    await Swal.fire({

        title: "Penerimaan Pasien - Bedah Central",

        html: html,

        width: "1100px",

        showConfirmButton: true,

        confirmButtonText: `
            <i class="fas fa-check-circle"></i>
            Konfirmasi Penerimaan
        `,

        confirmButtonColor: "#087443",

        showCancelButton: true,

        cancelButtonText: "Tutup",

        cancelButtonColor: "#64748b",

        allowOutsideClick: false,

        heightAuto: false,

        customClass: {
            popup: "ok-penerimaan-popup",
            title: "ok-penerimaan-popup-title",
            htmlContainer: "ok-penerimaan-popup-content"
        },

        didOpen: async function () {

            // Muat identitas petugas login.
            await loadPetugasLoginPenerimaanOk();

        },

        preConfirm: async function () {

            return await simpanPenerimaanPasienOk();

        }

    });

}


/* ============================================================
   RENDER VITAL SIGN
============================================================ */

function renderVitalPenerimaanOk(label, value) {

    return `
        <div class="ok-penerimaan-vital-item">
            <span>${escapePenerimaanOk(label)}</span>
            <strong>${escapePenerimaanOk(value)}</strong>
        </div>
    `;

}


/* ============================================================
   RENDER ALAT DARI RUANGAN
============================================================ */

function renderAlatPenerimaanOk(data, alatLainnya = "") {

    const daftarAlat = [
        { kode: "infus", label: "Infus" },
        { kode: "oksigen", label: "Oksigen" },
        { kode: "kateter", label: "Kateter Urin" },
        { kode: "drain", label: "Drain" }
    ];

    const normalisasi = value =>
        String(value || "")
            .toLowerCase()
            .trim()
            .replace(/[_-]/g, " ");

    const cariAlat = kode => {

        return (data || []).find(item => {

            const jenis = normalisasi(item.jenis_alat);

            if (kode === "kateter") {
                return jenis.includes("kateter");
            }

            return jenis.includes(kode);

        });
    };

    const statusAlat = item => {

        if (!item) {
            return {
                checked: false,
                label: "TIDAK DILAPORKAN"
            };
        }

        const status = String(item.status || "").toUpperCase().trim();

        const checked = [
            "TERPASANG",
            "DIBAWA",
            "TERPASANG / DIBAWA",
            "YA",
            "SUDAH",
            "TRUE",
            "1"
        ].includes(status);

        return {
            checked,
            label: status || (checked ? "TERPASANG" : "TIDAK DILAPORKAN")
        };
    };

    const htmlAlat = daftarAlat.map(alat => {

        const item = cariAlat(alat.kode);
        const status = statusAlat(item);

        return `
            <label class="ok-penerimaan-alat-check-item">

                <span class="ok-penerimaan-alat-nama">
                    ${escapePenerimaanOk(alat.label)}
                </span>

                <span class="ok-penerimaan-alat-status">

                    <input
                        type="checkbox"
                        ${status.checked ? "checked" : ""}
                        disabled
                    >

                    <strong class="${status.checked ? "status-terpasang" : "status-tidak-terpasang"}">
                        ${escapePenerimaanOk(status.label)}
                    </strong>

                </span>

            </label>
        `;

    }).join("");

    // Alat lain di luar empat jenis utama
    const alatTambahan = (data || []).filter(item => {

        const jenis = normalisasi(item.jenis_alat);

        return !daftarAlat.some(alat => {
            if (alat.kode === "kateter") {
                return jenis.includes("kateter");
            }

            return jenis.includes(alat.kode);
        });

    });

    const htmlTambahan = alatTambahan.map(item => {

        const status = statusAlat(item);

        return `
            <label class="ok-penerimaan-alat-check-item">

                <span class="ok-penerimaan-alat-nama">
                    ${escapePenerimaanOk(item.jenis_alat || "Alat lainnya")}
                </span>

                <span class="ok-penerimaan-alat-status">

                    <input
                        type="checkbox"
                        ${status.checked ? "checked" : ""}
                        disabled
                    >

                    <strong>
                        ${escapePenerimaanOk(status.label)}
                    </strong>

                </span>

            </label>
        `;

    }).join("");

    return `

        <div class="ok-penerimaan-section">

            <div class="ok-penerimaan-section-title">
                <i class="fas fa-procedures"></i>
                Alat dan Kondisi Tambahan
            </div>

            <div class="ok-penerimaan-alat-grid">

                ${htmlAlat}
                ${htmlTambahan}

            </div>

            <div class="ok-penerimaan-alat-lainnya">

                <label>Alat Bantu Lainnya</label>

                <input
                    type="text"
                    class="form-control"
                    value="${escapePenerimaanOk(alatLainnya || "-")}"
                    readonly
                    disabled
                >

            </div>

        </div>

    `;
}
function renderHasilLabPenerimaanOk(data) {
    const groups = Array.isArray(data?.groups)
        ? data.groups
        : [];

    if (!groups.length) {
        return `<div class="ok-penerimaan-muted">
            Hasil laboratorium tidak tersedia.
        </div>`;
    }

    let html = "";

    groups.forEach(group => {
        html += `
            <div class="bc-st-lab-group">
                <strong>${escapePenerimaanOk(group.nama_jenis || "-")}</strong>
            </div>
        `;

        (group.pemeriksaan || []).forEach(pemeriksaan => {
            html += `
                <div class="bc-st-lab-pemeriksaan">
                    ${escapePenerimaanOk(pemeriksaan.nama_pemeriksaan || "-")}
                </div>
            `;

            (pemeriksaan.detail || []).forEach(detail => {
                const flag = String(detail.flag || "").toUpperCase();

                html += `
                    <div class="lab-row ${
                        flag === "H" ? "lab-high" :
                        flag === "L" ? "lab-low" :
                        flag === "N" ? "lab-normal" : ""
                    }">
                        <div class="lab-col-nama">
                            ${escapePenerimaanOk(detail.nama_detail || "-")}
                        </div>
                        <div class="lab-col-nilai">
                            ${escapePenerimaanOk(detail.nilai ?? "-")}
                            ${escapePenerimaanOk(detail.satuan || "")}
                        </div>
                        <div class="lab-col-normal">
                            ${escapePenerimaanOk(detail.nilai_normal || "-")}
                        </div>
                        <div class="lab-col-flag">
                            ${escapePenerimaanOk(detail.flag || "")}
                        </div>
                    </div>
                `;
            });
        });
    });

    return html;
}

function renderHasilRadiologiPenerimaanOk(data) {
    const detail = Array.isArray(data?.detail)
        ? data.detail
        : [];

    if (!detail.length) {
        return `<div class="ok-penerimaan-muted">
            Hasil radiologi tidak tersedia.
        </div>`;
    }

    let html = "";

    detail.forEach(rad => {
        html += `
            <div class="rad-soap-card">
                <div class="rad-card-top">
                    <div class="rad-card-title">
                        <strong>${escapePenerimaanOk(rad.nama || "-")}</strong>
                    </div>
                </div>
        `;

        const hasilList = Array.isArray(rad.hasil_pemeriksaan)
            ? rad.hasil_pemeriksaan
            : [];

        hasilList.forEach(hasil => {
            html += `
                <div class="rad-item-result">
                    ${hasil.hasil ? `
                        <div class="rad-line">
                            <strong>Hasil:</strong>
                            ${escapePenerimaanOk(hasil.hasil)}
                        </div>
                    ` : ""}

                    ${hasil.kesimpulan ? `
                        <div class="rad-line">
                            <strong>Kesimpulan:</strong>
                            ${escapePenerimaanOk(hasil.kesimpulan)}
                        </div>
                    ` : ""}

                    ${hasil.keterangan ? `
                        <div class="rad-line">
                            <strong>Keterangan:</strong>
                            ${escapePenerimaanOk(hasil.keterangan)}
                        </div>
                    ` : ""}
                </div>
            `;

            const fotoList = Array.isArray(hasil.foto)
                ? hasil.foto
                : [];

            if (fotoList.length) {
                html += `<div class="bc-st-rad-foto-grid">`;

                fotoList.forEach(foto => {
                    html += `
                        <div class="bc-st-rad-foto">
                            <img
                                src="${escapePenerimaanOk(foto.foto_url || "")}"
                                alt="${escapePenerimaanOk(foto.nama_file || "Foto Radiologi")}"
                                loading="lazy"
                                onclick="window.open(this.src, '_blank')"
                            >
                            <small>
                                ${escapePenerimaanOk(foto.keterangan || foto.nama_file || "")}
                            </small>
                        </div>
                    `;
                });

                html += `</div>`;
            }
        });

        html += `</div>`;
    });

    return html;
}

/* ============================================================
   RENDER PENANDAAN ANATOMI DARI RUANGAN
   READ ONLY - KHUSUS PENERIMAAN PASIEN OK
============================================================ */

function renderAnatomiPenerimaanOk(data) {

    if (!Array.isArray(data) || data.length === 0) {
        return "";
    }

    // Kelompokkan berdasarkan gambar anatomi
    const kelompokGambar = {};

    data.forEach(item => {
        const key = item.ok_anatomi_gambar_id;

        if (!kelompokGambar[key]) {
            kelompokGambar[key] = {
                gambar_url: item.gambar_url,
                gambar_nama: item.gambar_nama,
                markers: []
            };
        }

        kelompokGambar[key].markers.push(item);
    });

    const htmlGambar = Object.values(kelompokGambar)
        .map((gambar, index) => {

            const markers = gambar.markers.map((item, i) => {

                const x = Number(item.koordinat_x);
                const y = Number(item.koordinat_y);

                if (
                    !Number.isFinite(x) ||
                    !Number.isFinite(y) ||
                    x < 0 || x > 100 ||
                    y < 0 || y > 100
                ) {
                    return "";
                }

                return `
                    <div
                        class="ok-penerimaan-anatomi-marker"
                        style="
                            left:${x}%;
                            top:${y}%;
                        "
                        title="${escapePenerimaanOk(
                            item.struktur_anatomi || "Lokasi operasi"
                        )}"
                    >
                        ${i + 1}
                    </div>
                `;

            }).join("");

            const htmlDetail = gambar.markers.map((item, i) => `
                <div class="ok-penerimaan-anatomi-detail-item">

                    <strong>
                        ${i + 1}. ${escapePenerimaanOk(
                            item.struktur_anatomi || "Lokasi tidak disebutkan"
                        )}
                    </strong>

                    <div>
                        Sisi tubuh:
                        ${escapePenerimaanOk(item.sisi_tubuh || "-")}
                    </div>

                    <div>
                        Lokasi:
                        ${escapePenerimaanOk(item.lokasi_keterangan || "-")}
                    </div>

                    <div>
                        Catatan:
                        ${escapePenerimaanOk(item.catatan || "-")}
                    </div>

                </div>
            `).join("");

            return `
                <div class="ok-penerimaan-anatomi-card">

                    <div class="ok-penerimaan-anatomi-image-wrapper">

                        <img
                            src="${escapePenerimaanOk(gambar.gambar_url || "")}"
                            alt="${escapePenerimaanOk(gambar.gambar_nama || "Anatomi")}"
                            class="ok-penerimaan-anatomi-image"
                            onerror="this.style.display='none'; this.nextElementSibling.style.display='block';"
                        >

                        <div class="ok-penerimaan-anatomi-markers">
                            ${markers}
                        </div>

                        <div class="ok-penerimaan-anatomi-error">
                            Gambar anatomi tidak dapat ditampilkan.
                        </div>

                    </div>

                    <div class="ok-penerimaan-anatomi-detail">

                        <strong>
                            ${escapePenerimaanOk(
                                gambar.gambar_nama || `Gambar Anatomi ${index + 1}`
                            )}
                        </strong>

                        ${htmlDetail}

                    </div>

                </div>
            `;

        }).join("");

    return `
        <div class="ok-penerimaan-section">

            <div class="ok-penerimaan-section-title">
                <i class="fas fa-crosshairs"></i>
                Penandaan Lokasi Operasi dari Ruangan
            </div>

            <div class="ok-penerimaan-info-note">
                Berikut merupakan lokasi anatomi yang telah ditandai
                oleh petugas ruangan pengirim. Informasi ini hanya
                untuk dilihat dan tidak dapat diubah di bagian penerimaan OK.
            </div>

            <div class="ok-penerimaan-anatomi-list">
                ${htmlGambar}
            </div>

        </div>
    `;
}

/* ============================================================
   RENDER PERSIAPAN DARI RUANGAN
============================================================ */


function renderPersiapanPenerimaanOk(data) {

    if (!data || data.length === 0) {
        return "";
    }

    // Label disamakan dengan form Persiapan Pasien
    // pada modul Serah Terima Bedah Central.
    const labelPersiapan = {
        identitas: "Identitas pasien sudah diverifikasi",
        consent_operasi: "Informed consent operasi tersedia",
        consent_anestesi: "Informed consent anestesi tersedia",
        puasa: "Puasa sesuai instruksi",
        akses_iv: "Akses IV sudah terpasang",
        persiapan_kulit: "Persiapan area operasi",
        alergi: "Riwayat alergi sudah diinformasikan",
        perhiasan: "Perhiasan dan benda berharga diamankan",
        penunjang: "Pemeriksaan penunjang sudah diperiksa"
    };

    return `

        <div class="ok-penerimaan-section">

            <div class="ok-penerimaan-section-title">
                <i class="fas fa-clipboard-check"></i>
                Persiapan Pasien - Dilaporkan Ruangan
            </div>

            <div class="ok-penerimaan-info-note">
                Berikut merupakan checklist persiapan yang telah
                dilaporkan oleh ruangan pengirim. Data ini hanya
                untuk dilihat dan tidak dapat diubah oleh petugas OK.
            </div>

            <div class="ok-penerimaan-persiapan-grid">

                ${data.map(function(item) {

                    const kode = String(
                        item.kode_persiapan || ""
                    ).toLowerCase();

                    const sudah = (
                        item.status === true ||
                        item.status === 1 ||
                        item.status === "1" ||
                        item.status === "true"
                    );

                    const label =
                        labelPersiapan[kode] || kode;

                    return `

                        <label class="ok-penerimaan-persiapan-item">

                            <input
                                type="checkbox"
                                class="ok-penerimaan-persiapan-checkbox"
                                ${sudah ? "checked" : ""}
                                disabled
                            >

                            <span>
                                ${escapePenerimaanOk(label)}
                            </span>

                        </label>

                    `;

                }).join("")}

            </div>

        </div>

    `;

}



/* ============================================================
   RENDER CHECKLIST PENERIMAAN
============================================================ */




function renderChecklistPenerimaanOk(dataTersimpan = []) {

    const master = okPenerimaanState.masterChecklist || [];

    if (!master.length) {
        return `
            <div class="ok-penerimaan-muted">
                Master checklist tidak tersedia.
            </div>
        `;
    }

    return master.map(function (item) {

        const kode = String(item.kode_pemeriksaan || "");

        const tersimpan = dataTersimpan.find(
            d => d.kode_pemeriksaan === kode
        );

        const status = tersimpan?.status_pemeriksaan || "";
        const catatan = tersimpan?.catatan || "";

        const wajib = item.wajib === true ||
            item.wajib === 1 ||
            item.wajib === "1";

        const pilihan = [
            { value: "SUDAH", label: "Sudah", icon: "fa-check" },
            { value: "BELUM", label: "Belum", icon: "fa-times" },
            { value: "TIDAK BERLAKU", label: "Tidak Berlaku", icon: "fa-ban" }
        ];

        return `
            <div class="ok-penerimaan-check-item">

                <div class="ok-penerimaan-check-header">

                    <div class="ok-penerimaan-check-label">
                        <strong>
                            ${escapePenerimaanOk(item.nama_pemeriksaan || kode)}
                        </strong>

                        ${wajib
                            ? '<span class="required">Wajib</span>'
                            : '<span class="optional">Opsional</span>'
                        }
                    </div>

                    <div class="ok-penerimaan-check-options">

                        ${pilihan.map(function (opsi) {

                            const checked = status === opsi.value;

                            return `
                                <label class="ok-penerimaan-check-option ${checked ? "active " + opsi.value.toLowerCase().replaceAll(" ", "-") : ""}">

                                    <input
                                        type="radio"
                                        class="ok-penerimaan-check-radio"
                                        name="okPenerimaanStatus_${escapePenerimaanOk(kode)}"
                                        data-kode="${escapePenerimaanOk(kode)}"
                                        value="${opsi.value}"
                                        ${checked ? "checked" : ""}
                                    >

                                    <i class="fas ${opsi.icon}"></i>
                                    <span>${opsi.label}</span>

                                </label>
                            `;

                        }).join("")}

                    </div>

                </div>

                <input
                    type="text"
                    class="form-control ok-penerimaan-check-catatan"
                    data-kode="${escapePenerimaanOk(kode)}"
                    placeholder="Catatan (opsional)"
                    value="${escapePenerimaanOk(catatan)}"
                >

            </div>
        `;

    }).join("");
}





/* ============================================================
   LOAD PETUGAS LOGIN
============================================================ */

async function loadPetugasLoginPenerimaanOk() {

    const input = elementPenerimaanOk(
        "okPenerimaanNamaPetugas"
    );

    if (!input) return;

    try {

        const response = await fetch(
            "/api/ok/daftar-pasien/pegawai",
            {
                method: "GET",
                headers: {
                    "Accept": "application/json"
                },
                credentials: "same-origin"
            }
        );

        const result = await response.json();

        if (!response.ok || result.success !== true) {
            return;
        }

        const data = result.data || {};

        input.value =
            data.nama_lengkap ||
            data.nama ||
            "";

        // Simpan ID pegawai pada input.
        input.dataset.pegawaiId =
            data.pegawai_id || "";

        input.readOnly = true;

    } catch (error) {

        console.error(
            "[PETUGAS LOGIN PENERIMAAN]",
            error
        );

    }

}


/* ============================================================
   AMBIL CHECKLIST
============================================================ */




function collectChecklistPenerimaanOk() {

    const master = okPenerimaanState.masterChecklist || [];

    return master.map(function (item) {

        const kode = String(item.kode_pemeriksaan || "");

        const radioTerpilih = document.querySelector(
            `input[name="okPenerimaanStatus_${kode}"]:checked`
        );

        const catatan = document.querySelector(
            `.ok-penerimaan-check-catatan[data-kode="${kode}"]`
        )?.value.trim() || "";

        const wajib = item.wajib === true ||
            item.wajib === 1 ||
            item.wajib === "1";

        return {
            ok_penerimaan_checklist_id:
                item.ok_penerimaan_checklist_id,

            kode_pemeriksaan: kode,

            status_pemeriksaan:
                radioTerpilih?.value || "",

            wajib: wajib,

            catatan: catatan
        };

    });
}


/* ============================================================
   VALIDASI PENERIMAAN
============================================================ */



function validasiPenerimaanPasienOk() {

    const namaPetugas = elementPenerimaanOk(
        "okPenerimaanNamaPetugas"
    )?.value.trim();

    const pegawaiId = elementPenerimaanOk(
        "okPenerimaanPegawaiId"
    )?.value;

    const waktu = elementPenerimaanOk(
        "okPenerimaanWaktu"
    )?.value;

    if (!namaPetugas || !pegawaiId) {
        return "Petugas penerima harus dipilih dari daftar pegawai.";
    }

    if (!waktu) {
        return "Tanggal dan jam penerimaan wajib diisi.";
    }

    if (!okPenerimaanState.serahTerimaId) {
        return "ID transaksi serah terima tidak ditemukan.";
    }

    const checklist = collectChecklistPenerimaanOk();

    if (!checklist.length) {
        return "Checklist penerimaan belum tersedia.";
    }

    for (const item of checklist) {

        const wajib =
            item.wajib === true ||
            item.wajib === 1 ||
            item.wajib === "1";

        // Checklist opsional boleh tidak dipilih.
        if (!wajib) {
            continue;
        }

        // Checklist wajib harus dipilih.
        if (!item.status_pemeriksaan) {
            return `Checklist "${item.kode_pemeriksaan}" belum dipilih.`;
        }

        // Checklist wajib harus SUDAH.
        if (item.status_pemeriksaan !== "SUDAH") {
            return `Pemeriksaan wajib "${item.kode_pemeriksaan}" harus berstatus SUDAH.`;
        }
    }

    return "";
}


/* ============================================================
   SIMPAN PENERIMAAN PASIEN BEDAH CENTRAL
============================================================ */

async function simpanPenerimaanPasienOk() {

    if (okPenerimaanState.sedangMenyimpan) {
        return false;
    }

    // ========================================================
    // 1. VALIDASI FORM
    // ========================================================

    const error = validasiPenerimaanPasienOk();

    if (error) {

        notifikasiPenerimaanPasienOk(
            "warning",
            "Pemeriksaan Belum Lengkap",
            error
        );

        return false;
    }

    const data = okPenerimaanState.dataSerahTerima;

    if (!data || !okPenerimaanState.serahTerimaId) {

        notifikasiPenerimaanPasienOk(
            "warning",
            "Data Tidak Ditemukan",
            "Transaksi serah terima tidak ditemukan."
        );

        return false;
    }

    const pegawaiInput = elementPenerimaanOk(
        "okPenerimaanNamaPetugas"
    );

    const payload = {

        // RELASI TRANSAKSI LAMA
        ok_serah_terima_id:
            okPenerimaanState.serahTerimaId,

        ok_rencana_operasi_id:
            okPenerimaanState.orderId,

        ok_verifikasi_id:
            okPenerimaanState.verifikasiId,

        // PETUGAS PENERIMA
        pegawai_penerima_id:
            Number(
                elementPenerimaanOk("okPenerimaanPegawaiId")?.value
            ) || null,

        nama_petugas_penerima:
            pegawaiInput.value.trim(),

        // WAKTU PENERIMAAN
        tanggal_penerimaan:
            elementPenerimaanOk(
                "okPenerimaanWaktu"
            ).value,

        // CHECKLIST
        checklist:
            collectChecklistPenerimaanOk(),

        // CATATAN
        catatan_penerimaan:
            elementPenerimaanOk(
                "okPenerimaanCatatan"
            ).value.trim(),

        status_penerimaan: "DITERIMA"

    };

    okPenerimaanState.sedangMenyimpan = true;

    // ========================================================
    // 2. LOADING PADA POPUP YANG SAMA
    // ========================================================

    Swal.showLoading();

    try {

        const response = await fetch(
            `${OK_PENERIMAAN_CONFIG.API_SIMPAN_PENERIMAAN}/${okPenerimaanState.serahTerimaId}`,
            {
                method: "POST",

                headers: {
                    "Content-Type": "application/json",
                    "Accept": "application/json"
                },

                credentials: "same-origin",

                body: JSON.stringify(payload)
            }
        );

        const result = await response.json();

        if (!response.ok || result.success !== true) {

            throw new Error(
                result.msg ||
                result.message ||
                "Gagal menyimpan penerimaan pasien."
            );

        }

        // ====================================================
        // 3. SIMPAN BERHASIL
        // ====================================================

        // Simpan pesan sukses untuk notifikasi.
        okPenerimaanState.pesanSukses =
            result.msg ||
            "Pasien berhasil diterima oleh Kamar Operasi.";

        // Refresh daftar pasien OK.
        if (typeof loadDaftarPasienOk === "function") {

            await loadDaftarPasienOk(
                typeof okListPasienState !== "undefined"
                    ? okListPasienState.page || 1
                    : 1
            );

        }

        // ====================================================
        // 4. TUTUP POPUP DAN TAMPILKAN NOTIFIKASI SUKSES
        // ====================================================

        const pesanSukses = okPenerimaanState.pesanSukses;

        Swal.close();

        setTimeout(() => {

            notifikasiPenerimaanPasienOk(
                "success",
                "Berhasil Disimpan",
                pesanSukses
            );

            okPenerimaanState.pesanSukses = null;

        }, 300);

        // TRUE = popup penerimaan utama ditutup.
        return true;

    } catch (error) {

        console.error(
            "[SIMPAN PENERIMAAN PASIEN]",
            error
        );

        // Hentikan loading tanpa menutup popup utama.
        Swal.hideLoading();

        notifikasiPenerimaanPasienOk(
            "error",
            "Gagal Menyimpan",
            error.message
        );

        // FALSE = popup penerimaan tetap terbuka.
        return false;

    } finally {

        okPenerimaanState.sedangMenyimpan = false;

    }

}




/* ============================================================
   PUBLIC FUNCTION
============================================================ */

window.bukaPenerimaanPasienOk =
    bukaPenerimaanPasienOk;


async function loadMasterLabelPenerimaanOk() {

    const [resKesadaran, resKondisi] = await Promise.all([
        fetch("/api/master/kesadaran-fisik", {
            credentials: "same-origin"
        }),
        fetch("/api/master/kondisi-umum", {
            credentials: "same-origin"
        })
    ]);

    if (!resKesadaran.ok || !resKondisi.ok) {
        throw new Error("Gagal mengambil master kesadaran atau kondisi umum.");
    }

    const [dataKesadaran, dataKondisi] = await Promise.all([
        resKesadaran.json(),
        resKondisi.json()
    ]);

    return {
        kesadaran: new Map(
            dataKesadaran.map(item => [
                String(item.id),
                item.nama
            ])
        ),

        kondisiUmum: new Map(
            dataKondisi.map(item => [
                String(item.id),
                item.nama
            ])
        )
    };
}

async function loadPetugasLoginPenerimaanOk() {

    const input = elementPenerimaanOk(
        "okPenerimaanNamaPetugas"
    );

    const hidden = elementPenerimaanOk(
        "okPenerimaanPegawaiId"
    );

    if (!input || !hidden) return;

    try {

        input.value = "Memuat petugas login...";
        input.disabled = true;

        const response = await fetch(
            "/api/soap/bedah-central/petugas-login",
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
                result.msg || "Gagal mengambil petugas login."
            );
        }

        const pegawai = result.data || {};

        input.value = pegawai.nama_lengkap || "";
        hidden.value = pegawai.pegawai_id || "";

        input.disabled = false;
        input.placeholder = "Cari nama petugas penerima...";

        // Aktifkan autocomplete setelah identitas login dimuat.
        initAutocompletePetugasPenerimaanOk();

    } catch (error) {

        console.error(
            "[PETUGAS LOGIN PENERIMAAN OK]",
            error
        );

        input.value = "";
        hidden.value = "";

        input.disabled = false;
        input.placeholder = "Gagal memuat. Cari nama petugas...";

        initAutocompletePetugasPenerimaanOk();
    }
}


/* ============================================================
   AUTOCOMPLETE PETUGAS PENERIMAAN OK
   API: /api/soap/bedah-central/cari-petugas
============================================================ */

function initAutocompletePetugasPenerimaanOk() {

    const input = elementPenerimaanOk("okPenerimaanNamaPetugas");
    const hidden = elementPenerimaanOk("okPenerimaanPegawaiId");
    const dropdown = elementPenerimaanOk("okPenerimaanPetugasSuggestions");

    if (!input || !hidden || !dropdown) return;

    if (input.dataset.autocompleteInit === "1") return;
    input.dataset.autocompleteInit = "1";

    let timer = null;
    let requestSequence = 0;

    input.readOnly = false;

    input.addEventListener("input", function () {

        const keyword = input.value.trim();

        // Setiap perubahan nama membatalkan pilihan pegawai sebelumnya.
        hidden.value = "";
        clearTimeout(timer);

        const sequence = ++requestSequence;

        if (keyword.length < 2) {
            dropdown.innerHTML = "";
            dropdown.style.display = "none";
            return;
        }

        timer = setTimeout(async function () {

            try {

                const response = await fetch(
                    `/api/soap/bedah-central/cari-petugas?q=${encodeURIComponent(keyword)}`,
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
                    throw new Error(result.msg || "Gagal mencari pegawai.");
                }

                const data = result.data || [];

                if (!data.length) {
                    dropdown.innerHTML = `
                        <div class="ok-penerimaan-petugas-empty">
                            Pegawai tidak ditemukan.
                        </div>
                    `;
                    dropdown.style.display = "block";
                    return;
                }

                dropdown.innerHTML = data.map(item => `
                    <div
                        class="ok-penerimaan-petugas-option"
                        data-id="${escapePenerimaanOk(item.pegawai_id)}"
                        data-nama="${escapePenerimaanOk(item.nama_lengkap || "")}"
                    >
                        <strong>
                            ${escapePenerimaanOk(item.nama_lengkap || "-")}
                        </strong>
                        <small>
                            NIP: ${escapePenerimaanOk(item.nip || "-")}
                        </small>
                    </div>
                `).join("");

                dropdown.style.display = "block";

            } catch (error) {

                if (sequence !== requestSequence) return;

                console.error("[AUTOCOMPLETE PETUGAS OK]", error);

                dropdown.innerHTML = `
                    <div class="ok-penerimaan-petugas-empty">
                        Gagal mengambil data pegawai.
                    </div>
                `;

                dropdown.style.display = "block";
            }

        }, 300);
    });

    // Pilih pegawai dari dropdown.
    dropdown.addEventListener("click", function (event) {

        const option = event.target.closest(
            ".ok-penerimaan-petugas-option"
        );

        if (!option) return;

        input.value = option.dataset.nama;
        hidden.value = option.dataset.id;

        dropdown.innerHTML = "";
        dropdown.style.display = "none";
    });

    // Tutup dropdown jika klik di luar.
    document.addEventListener("click", function (event) {

        if (
            !input.contains(event.target) &&
            !dropdown.contains(event.target)
        ) {
            dropdown.style.display = "none";
        }

    });

}



function notifikasiPenerimaanPasienOk(icon, title, message) {

    let container = document.getElementById(
        "okPenerimaanToastContainer"
    );

    if (!container) {

        container = document.createElement("div");

        container.id = "okPenerimaanToastContainer";

        Object.assign(container.style, {
            position: "fixed",
            top: "25px",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: "2147483647",
            width: "min(480px, 90vw)",
            pointerEvents: "none"
        });

        document.body.appendChild(container);
    }

    const warna = icon === "error"
        ? "#dc2626"
        : icon === "success"
            ? "#15803d"
            : "#d97706";

    const toast = document.createElement("div");

    Object.assign(toast.style, {
        display: "flex",
        alignItems: "center",
        gap: "13px",
        padding: "15px 18px",
        marginBottom: "10px",
        background: "#ffffff",
        borderLeft: `5px solid ${warna}`,
        borderRadius: "10px",
        boxShadow: "0 5px 25px rgba(0,0,0,.22)",
        fontFamily: "Arial, sans-serif",
        opacity: "1",
        transition: "opacity .3s ease"
    });

    const simbol = document.createElement("div");

    simbol.textContent = icon === "error"
        ? "×"
        : icon === "success"
            ? "✓"
            : "!";

    Object.assign(simbol.style, {
        width: "35px",
        height: "35px",
        flexShrink: "0",
        borderRadius: "50%",
        background: `${warna}18`,
        color: warna,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: "23px",
        fontWeight: "bold"
    });

    const content = document.createElement("div");

    const heading = document.createElement("div");
    heading.textContent = title;

    Object.assign(heading.style, {
        fontWeight: "700",
        color: "#263445",
        marginBottom: "4px"
    });

    const description = document.createElement("div");
    description.textContent = message;

    Object.assign(description.style, {
        fontSize: "13px",
        color: "#64748b"
    });

    content.append(heading, description);
    toast.append(simbol, content);
    container.appendChild(toast);

    setTimeout(() => {

        toast.style.opacity = "0";

        setTimeout(() => {
            toast.remove();

            if (!container.children.length) {
                container.remove();
            }

        }, 300);

    }, 3500);
}
