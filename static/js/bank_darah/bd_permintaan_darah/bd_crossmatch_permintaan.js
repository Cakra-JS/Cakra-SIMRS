
/* =========================================================
   DSMARTHEALTH - CROSSMATCH PERMINTAAN DARAH
   UI ONLY - BELUM TERHUBUNG KE PROSES SIMPAN
========================================================= */

document.addEventListener("DOMContentLoaded", function () {
    "use strict";

    const tbodyPermintaanDarah = document.getElementById(
        "tbodyPermintaanDarah"
    );

    if (!tbodyPermintaanDarah) return;

    let dataCrossmatchAktif = null;
    let permintaanCrossmatchAktif = null;
    let hasilPemeriksaanKantong = {};

    /* =====================================================
       UTILITIES
    ===================================================== */

    function escapeHTML(value) {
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

    function formatTanggal(value) {
        if (!value) return "-";

        const tanggal = new Date(value);

        if (isNaN(tanggal.getTime())) return "-";

        return tanggal.toLocaleString("id-ID", {
            day: "2-digit",
            month: "long",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit"
        });
    }

    function tampilkanPesanCrossmatch(pesan, icon = "info") {
        Swal.fire({
            icon: icon,
            title: "Informasi Crossmatch",
            text: pesan,
            confirmButtonText: "OK"
        });
    }

    /* =====================================================
       INFORMASI PASIEN
    ===================================================== */

    function renderInformasiPasien(data) {
        return `
            <section class="bd-crossmatch-section">

                <div class="bd-crossmatch-section-title">
                    <i class="fas fa-user-injured"></i>
                    Informasi Pasien
                </div>

                <div class="bd-crossmatch-info-grid">

                    <div class="bd-crossmatch-info-item">
                        <label>Nomor Permintaan</label>
                        <strong>
                            ${escapeHTML(data.nomor_permintaan || "-")}
                        </strong>
                    </div>

                    <div class="bd-crossmatch-info-item">
                        <label>Tanggal Permintaan</label>
                        <strong>
                            ${formatTanggal(data.tanggal_permintaan)}
                        </strong>
                    </div>

                    <div class="bd-crossmatch-info-item">
                        <label>Nama Pasien</label>
                        <strong>
                            ${escapeHTML(data.nama_pasien || "-")}
                        </strong>
                    </div>

                    <div class="bd-crossmatch-info-item">
                        <label>Nomor RM</label>
                        <strong>
                            ${escapeHTML(data.no_rm || "-")}
                        </strong>
                    </div>

                    <div class="bd-crossmatch-info-item">
                        <label>Ruangan</label>
                        <strong>
                            ${escapeHTML(data.ruangan_nama || "-")}
                        </strong>
                    </div>

                    <div class="bd-crossmatch-info-item">
                        <label>Dokter</label>
                        <strong>
                            ${escapeHTML(data.nama_dokter || "-")}
                        </strong>
                    </div>

                    <div class="bd-crossmatch-info-item">
                        <label>Golongan Darah</label>
                        <strong>
                            ${escapeHTML(data.golongan_darah || "-")}
                        </strong>
                    </div>

                    <div class="bd-crossmatch-info-item">
                        <label>Rhesus</label>
                        <strong>
                            ${escapeHTML(data.rhesus || "-")}
                        </strong>
                    </div>

                </div>

            </section>
        `;
    }

    /* =====================================================
       INFORMASI PERMINTAAN
    ===================================================== */

    function renderInformasiPermintaan(data) {
        const detail = Array.isArray(data.detail)
            ? data.detail
            : [];

        return `
            <section class="bd-crossmatch-section">

                <div class="bd-crossmatch-section-title">
                    <i class="fas fa-file-medical"></i>
                    Rincian Permintaan Darah
                </div>

                <div class="bd-crossmatch-table-wrapper">

                    <table class="bd-crossmatch-table">
                        <thead>
                            <tr>
                                <th>No.</th>
                                <th>Kode</th>
                                <th>Komponen Darah</th>
                                <th>Jumlah Diminta</th>
                            </tr>
                        </thead>

                        <tbody>
                            ${
                                detail.length
                                    ? detail.map((item, index) => `
                                        <tr>
                                            <td>${index + 1}</td>
                                            <td>
                                                ${escapeHTML(item.kode_komponen || "-")}
                                            </td>
                                            <td>
                                                ${escapeHTML(item.nama_komponen || "-")}
                                            </td>
                                            <td class="text-center">
                                                ${Number(item.jumlah_kantong || 0)}
                                                Kantong
                                            </td>
                                        </tr>
                                    `).join("")
                                    : `
                                        <tr>
                                            <td colspan="4" class="bd-crossmatch-empty">
                                                Tidak ada rincian permintaan.
                                            </td>
                                        </tr>
                                    `
                            }
                        </tbody>
                    </table>

                </div>

            </section>
        `;
    }

    /* =====================================================
       DAFTAR KANTONG HASIL VERIFIKASI
    ===================================================== */
    
    function renderDaftarKantong(data) {
        const kantong = Array.isArray(data) ? data : [];

        return `
            <section class="bd-crossmatch-section">

                <div class="bd-crossmatch-section-title">
                    <i class="fas fa-tint"></i>
                    Daftar Kantong Darah Hasil Verifikasi
                </div>

                <div class="bd-crossmatch-info">
                    Kantong darah yang sudah dipilih dan diverifikasi
                    oleh petugas Bank Darah akan ditampilkan pada bagian ini.
                </div>

                <div class="bd-crossmatch-table-wrapper">
                    <table class="bd-crossmatch-table">
                        <thead>
                            <tr>
                                <th>No.</th>
                                <th>Nomor Kantong</th>
                                <th>Komponen</th>
                                <th>Golongan Darah</th>
                                <th>Rhesus</th>
                                <th>Volume</th>
                                <th>Hasil Crossmatch</th>
                                <th>Aksi</th>
                            </tr>
                        </thead>

                        <tbody id="bdCrossmatchTbodyKantong">
                            ${
                                kantong.length
                                    ? kantong.map((item, index) => `
                                        <tr>
                                            <td>${index + 1}</td>
                                            <td>${escapeHTML(item.nomor_kantong || "-")}</td>
                                            <td>${escapeHTML(item.nama_komponen || "-")}</td>
                                            <td>${escapeHTML(item.golongan_darah || "-")}</td>
                                            <td>${escapeHTML(item.rhesus || "-")}</td>
                                            <td class="text-center">
                                                ${Number(item.volume_alokasi_ml || item.volume_ml || 0)} ml
                                            </td>
                                            <td class="text-center"
                                                id="statusCrossmatch-${Number(item.bd_permintaan_kantong_id)}">
                                                <span class="badge bg-secondary">
                                                    Belum Diperiksa
                                                </span>
                                            </td>
                                            <td class="text-center">
                                                <button
                                                    type="button"
                                                    class="btn btn-sm btn-primary"
                                                    data-action="periksa-crossmatch"
                                                    data-id="${Number(item.bd_permintaan_kantong_id)}"
                                                >
                                                    <i class="fas fa-vials"></i>
                                                    Periksa
                                                </button>
                                            </td>
                                        </tr>
                                    `).join("")
                                    : `
                                        <tr>
                                            <td colspan="8" class="bd-crossmatch-empty">
                                                Belum ada kantong hasil verifikasi.
                                            </td>
                                        </tr>
                                    `
                            }
                        </tbody>
                    </table>
                </div>

            </section>
        `;
    }
  
    
    function bukaFormPemeriksaanCrossmatch(kantongId) {
        if (!dataCrossmatchAktif) return;

        const kantong = dataCrossmatchAktif.kantong.find(
            item => Number(item.bd_permintaan_kantong_id) === Number(kantongId)
        );

        if (!kantong) {
            tampilkanPesanCrossmatch(
                "Data kantong tidak ditemukan.",
                "warning"
            );
            return;
        }

        const container = document.getElementById(
            "bdFormPemeriksaanCrossmatch"
        );

        if (!container) return;

        const id = Number(kantongId);

        const hasilSebelumnya = hasilPemeriksaanKantong[id] || {};

        container.innerHTML = `
            <section class="bd-crossmatch-section">

                <div class="bd-crossmatch-section-title">
                    <i class="fas fa-vials"></i>
                    Form Pemeriksaan Kantong
                </div>

                <div class="bd-crossmatch-info-grid">

                    <div class="bd-crossmatch-info-item">
                        <label>Nomor Kantong</label>
                        <strong>
                            ${escapeHTML(kantong.nomor_kantong || "-")}
                        </strong>
                    </div>

                    <div class="bd-crossmatch-info-item">
                        <label>Komponen</label>
                        <strong>
                            ${escapeHTML(kantong.nama_komponen || "-")}
                        </strong>
                    </div>

                    <div class="bd-crossmatch-info-item">
                        <label>Golongan Darah</label>
                        <strong>
                            ${escapeHTML(kantong.golongan_darah || "-")}
                            ${escapeHTML(kantong.rhesus || "")}
                        </strong>
                    </div>

                    <div class="bd-crossmatch-info-item">
                        <label>Volume</label>
                        <strong>
                            ${Number(
                                kantong.volume_alokasi_ml ||
                                kantong.volume_ml || 0
                            )} ml
                        </strong>
                    </div>

                </div>

                <div class="bd-crossmatch-pengujian">

                    <div class="bd-crossmatch-subtitle">
                        Pengujian Golongan Darah ABO & Rhesus
                    </div>

                    <div class="bd-crossmatch-pengujian-grid">

                        ${["A", "B", "D"].map(kode => `
                            <div class="bd-crossmatch-pengujian-row">

                                <label>Anti-${kode} *</label>

                                <div class="bd-crossmatch-radio-group">

                                    <label>
                                        <input
                                            type="radio"
                                            name="anti${kode}"
                                            value="POSITIF"
                                            ${hasilSebelumnya[`anti${kode}`] === "POSITIF" ? "checked" : ""}
                                        >
                                        Positif (+)
                                    </label>

                                    <label>
                                        <input
                                            type="radio"
                                            name="anti${kode}"
                                            value="NEGATIF"
                                            ${hasilSebelumnya[`anti${kode}`] === "NEGATIF" ? "checked" : ""}
                                        >
                                        Negatif (-)
                                    </label>

                                </div>

                            </div>
                        `).join("")}

                    </div>

                    <div class="bd-crossmatch-kesimpulan"
                        style="
                            display: grid;
                            grid-template-columns: repeat(2, minmax(0, 1fr));
                            gap: 20px;
                        ">

                        <div class="bd-crossmatch-kesimpulan-item">

                            <label for="kesimpulanGolonganDarah">
                                Kesimpulan
                            </label>

                            <input
                                type="text"
                                id="kesimpulanGolonganDarah"
                                class="form-control"
                                readonly
                                value="${escapeHTML(hasilSebelumnya.kesimpulan || "")}"
                                placeholder="Hasil otomatis"
                            >

                        </div>

                        <div class="bd-crossmatch-kesimpulan-item">

                            <label for="hasilCrossmatchKantong">
                                Hasil Crossmatch
                                <span class="text-danger">*</span>
                            </label>

                            <select
                                id="hasilCrossmatchKantong"
                                class="form-control"
                            >

                                <option value="">
                                    -- Pilih Hasil Crossmatch --
                                </option>

                                <option
                                    value="KOMPATIBEL"
                                    ${hasilSebelumnya.hasil_crossmatch === "KOMPATIBEL" ? "selected" : ""}
                                >
                                    Kompatibel
                                </option>

                                <option
                                    value="TIDAK_KOMPATIBEL"
                                    ${hasilSebelumnya.hasil_crossmatch === "TIDAK_KOMPATIBEL" ? "selected" : ""}
                                >
                                    Tidak Kompatibel
                                </option>

                            </select>

                        </div>

                    </div>

                </div>

            </section>
        `;

        container.style.display = "block";

        // Hitung kesimpulan golongan darah
        function hitungKesimpulan() {

            const antiA = container.querySelector(
                'input[name="antiA"]:checked'
            )?.value;

            const antiB = container.querySelector(
                'input[name="antiB"]:checked'
            )?.value;

            const antiD = container.querySelector(
                'input[name="antiD"]:checked'
            )?.value;

            const inputKesimpulan = container.querySelector(
                "#kesimpulanGolonganDarah"
            );

            const inputHasilCrossmatch = container.querySelector(
                "#hasilCrossmatchKantong"
            );

            if (!antiA || !antiB || !antiD) {

                inputKesimpulan.value = "";

                delete hasilPemeriksaanKantong[id];

                perbaruiStatusKantong(id);

                return;
            }

            let abo = "O";

            if (antiA === "POSITIF" && antiB === "POSITIF") {
                abo = "AB";
            } else if (antiA === "POSITIF") {
                abo = "A";
            } else if (antiB === "POSITIF") {
                abo = "B";
            }

            const kesimpulan =
                `${abo}${antiD === "POSITIF" ? "+" : "-"}`;

            inputKesimpulan.value = kesimpulan;

            hasilPemeriksaanKantong[id] = {
                bd_permintaan_kantong_id: id,
                antiA: antiA,
                antiB: antiB,
                antiD: antiD,
                kesimpulan: kesimpulan,
                hasil_crossmatch: inputHasilCrossmatch.value || ""
            };

            perbaruiStatusKantong(id);
        }

        // Perubahan hasil Anti-A, Anti-B dan Anti-D
        container.querySelectorAll(
            'input[name="antiA"], input[name="antiB"], input[name="antiD"]'
        ).forEach(radio => {

            radio.addEventListener("change", hitungKesimpulan);

        });

        // Perubahan hasil kompatibilitas per kantong
        container.querySelector(
            "#hasilCrossmatchKantong"
        ).addEventListener("change", function () {

            if (hasilPemeriksaanKantong[id]) {

                hasilPemeriksaanKantong[id].hasil_crossmatch = this.value;

            }

            perbaruiStatusKantong(id);

        });

        // Perbarui tampilan status jika data sebelumnya sudah lengkap
        if (
            hasilSebelumnya.antiA &&
            hasilSebelumnya.antiB &&
            hasilSebelumnya.antiD
        ) {
            perbaruiStatusKantong(id);
        }

        container.scrollIntoView({
            behavior: "smooth",
            block: "nearest"
        });
    }


    // ======================================================
    // UPDATE STATUS PEMERIKSAAN KANTONG
    // ======================================================

    function perbaruiStatusKantong(kantongId) {

        const id = Number(kantongId);

        const hasil = hasilPemeriksaanKantong[id];

        const cell = document.getElementById(
            `statusCrossmatch-${id}`
        );

        if (!cell) return;

        const pemeriksaanLengkap =
            hasil &&
            hasil.antiA &&
            hasil.antiB &&
            hasil.antiD &&
            hasil.kesimpulan &&
            hasil.hasil_crossmatch;

        if (pemeriksaanLengkap) {

            const kompatibel =
                hasil.hasil_crossmatch === "KOMPATIBEL";

            cell.innerHTML = `
                <span class="badge ${kompatibel ? "bg-success" : "bg-danger"}">
                    ${kompatibel ? "Kompatibel" : "Tidak Kompatibel"}
                </span>
            `;

        } else {

            cell.innerHTML = `
                <span class="badge bg-secondary">
                    Belum Diperiksa
                </span>
            `;

        }
    }



    /* =====================================================
       FORM CATATAN CROSSMATCH
    ===================================================== */

    function renderCatatanCrossmatch() {
        return `
            <section class="bd-crossmatch-section">

                <div class="bd-crossmatch-section-title">
                    <i class="fas fa-notes-medical"></i>
                    Catatan Pemeriksaan Crossmatch
                </div>

                <div class="bd-crossmatch-form-group">
                    <label for="bdCatatanCrossmatch">
                        Catatan / Keterangan
                    </label>

                    <textarea
                        id="bdCatatanCrossmatch"
                        rows="3"
                        placeholder="Masukkan catatan pemeriksaan crossmatch..."
                    ></textarea>
                </div>

            </section>
        `;
    }

    /* =====================================================
       RENDER UTAMA CROSSMATCH
    ===================================================== */

    function renderCrossmatchPermintaan(data, daftarKantong) {
        return `
            <div class="bd-crossmatch-container">
        
                <div class="bd-crossmatch-header-info">
                    <div class="bd-crossmatch-header-icon">
                        <i class="fas fa-vials"></i>
                    </div>
        
                    <div>
                        <strong>Proses Crossmatch Darah</strong>
                        <p>
                            Pemeriksaan kecocokan darah pasien
                            dengan kantong darah yang telah diverifikasi.
                        </p>
                    </div>
                </div>
        
                ${renderInformasiPasien(data)}
        
                ${renderInformasiPermintaan(data)}
        
                ${renderDaftarKantong(daftarKantong)}
        
                <!-- FORM PEMERIKSAAN CROSSMATCH -->
                <div
                    id="bdFormPemeriksaanCrossmatch"
                    style="display:none;"
                ></div>
        
                ${renderCatatanCrossmatch()}
        
            </div>
        `;
    }

    /* =====================================================
       SIMPAN HASIL CROSSMATCH
    ===================================================== */

    async function simpanHasilCrossmatch() {

        if (!dataCrossmatchAktif || !permintaanCrossmatchAktif) {
            throw new Error("Data permintaan Crossmatch tidak tersedia.");
        }

        const daftarKantong = dataCrossmatchAktif.kantong || [];

        if (!daftarKantong.length) {
            throw new Error("Belum ada kantong darah yang diperiksa.");
        }

        const detail = [];

        for (const kantong of daftarKantong) {

            const kantongId = Number(kantong.bd_permintaan_kantong_id);

            const hasil = hasilPemeriksaanKantong[kantongId];

            if (
                !hasil ||
                !hasil.antiA ||
                !hasil.antiB ||
                !hasil.antiD ||
                !hasil.kesimpulan ||
                !hasil.hasil_crossmatch
            ) {
                throw new Error(
                    `Pemeriksaan kantong ${kantong.nomor_kantong || kantongId} belum lengkap.`
                );
            }

            detail.push({
                bd_permintaan_kantong_id: kantongId,
                antiA: hasil.antiA,
                antiB: hasil.antiB,
                antiD: hasil.antiD,
                kesimpulan: hasil.kesimpulan,
                hasil_crossmatch: hasil.hasil_crossmatch
            });
        }

        const catatan = document.getElementById(
            "bdCatatanCrossmatch"
        )?.value.trim() || "";

        const response = await fetch(
            `/api/bank-darah/permintaan/${encodeURIComponent(permintaanCrossmatchAktif)}/crossmatch`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    catatan_crossmatch: catatan,
                    detail: detail
                })
            }
        );

        const result = await response.json();

        if (!response.ok || result.status !== "success") {
            throw new Error(
                result.message || "Gagal menyimpan hasil Crossmatch."
            );
        }

        return result;
    }

    /* =====================================================
       BUKA CROSSMATCH
    ===================================================== */

    async function bukaCrossmatchPermintaan(permintaanId) {
        if (!permintaanId) return;

        permintaanCrossmatchAktif = Number(permintaanId);

        if (
            !Number.isInteger(permintaanCrossmatchAktif) ||
            permintaanCrossmatchAktif <= 0
        ) {
            tampilkanPesanCrossmatch(
                "ID permintaan darah tidak valid.",
                "warning"
            );
            return;
        }

        dataCrossmatchAktif = null;

        const modalCrossmatch = Swal.fire({
            title: "Crossmatch Permintaan Darah",
            html: `
                <div class="bd-crossmatch-loading">
                    <i class="fas fa-spinner fa-spin"></i>
                    <p>Memuat detail permintaan dan kantong darah...</p>
                </div>
            `,
            width: "1100px",
            showConfirmButton: false,
            showCloseButton: true,
            allowOutsideClick: false,
            allowEscapeKey: true,
            didOpen: function () {
                Swal.showLoading();
            }
        });

        try {
            // =================================================
            // 1. AMBIL DETAIL PERMINTAAN
            // =================================================

            const urlDetail =
                `/api/bank-darah/permintaan/${encodeURIComponent(permintaanCrossmatchAktif)}/detail`;

            const responseDetail = await fetch(urlDetail);
            const resultDetail = await responseDetail.json();

            if (!responseDetail.ok || resultDetail.status !== "success") {
                throw new Error(
                    resultDetail.message || "Gagal mengambil detail permintaan."
                );
            }

            // =================================================
            // 2. AMBIL KANTONG HASIL VERIFIKASI
            // =================================================

            const urlKantong =
                `/api/bank-darah/permintaan/${encodeURIComponent(permintaanCrossmatchAktif)}/kantong-crossmatch`;

            const responseKantong = await fetch(urlKantong);
            const resultKantong = await responseKantong.json();

            if (!responseKantong.ok || resultKantong.status !== "success") {
                throw new Error(
                    resultKantong.message || "Gagal mengambil daftar kantong."
                );
            }

            // =================================================
            // 3. SIMPAN DATA AKTIF
            // =================================================

            dataCrossmatchAktif = {
                permintaan: resultDetail.data,
                kantong: resultKantong.data.kantong || []
            };

            // =================================================
            // 4. TAMPILKAN CROSSMATCH
            // =================================================

            Swal.hideLoading();

            Swal.update({
                title: "Crossmatch Permintaan Darah",

                html: renderCrossmatchPermintaan(
                    resultDetail.data,
                    resultKantong.data.kantong || []
                ),
            
                width: "1100px",
            
                showConfirmButton: true,
                confirmButtonText: '<i class="fas fa-save"></i> Simpan Crossmatch',
            
                showCancelButton: true,
                cancelButtonText: "Tutup",
            
                reverseButtons: false,
                focusCancel: false,
            
                showLoaderOnConfirm: true,
            
                preConfirm: async function () {
                
                    try {
                    
                        const result = await simpanHasilCrossmatch();
                    
                        return result;
                    
                    } catch (error) {
                    
                        Swal.showValidationMessage(error.message);
                    
                        return false;
                    }
                }
                        });

            // Tunggu hasil klik Simpan atau Tutup
            const hasilModal = await modalCrossmatch;

            // Notifikasi hanya muncul jika penyimpanan berhasil
            if (hasilModal.isConfirmed) {

                Swal.fire({
                    icon: "success",
                    title: "Berhasil!",
                    text: hasilModal.value?.message ||
                          "Hasil Crossmatch berhasil disimpan.",
                    confirmButtonText: "OK"
                });

            }

            console.log(
                "Data Crossmatch:",
                dataCrossmatchAktif
            );

        } catch (error) {
            console.error("Error membuka crossmatch:", error);

            Swal.fire({
                icon: "error",
                title: "Gagal Memuat Crossmatch",
                text: error.message,
                confirmButtonText: "OK"
            });
        }
    }

    /* =====================================================
       EVENT TOMBOL CROSSMATCH
       KHUSUS FILE INI
    ===================================================== */

    tbodyPermintaanDarah.addEventListener("click", function (event) {
        const tombol = event.target.closest(
            '[data-action="crossmatch-permintaan"]'
        );

        if (!tombol) return;

        event.preventDefault();

        const permintaanId = tombol.dataset.id;

        if (!permintaanId) {
            tampilkanPesanCrossmatch(
                "ID permintaan darah tidak ditemukan.",
                "warning"
            );
            return;
        }

        bukaCrossmatchPermintaan(permintaanId);
    });



    document.addEventListener("click", function (event) {

        // =========================================
        // TOMBOL PERIKSA KANTONG
        // =========================================
        const tombolPeriksa = event.target.closest(
            '[data-action="periksa-crossmatch"]'
        );

        if (tombolPeriksa) {
            event.preventDefault();

            const kantongId = tombolPeriksa.dataset.id;

            if (!kantongId) {
                tampilkanPesanCrossmatch(
                    "ID kantong tidak ditemukan.",
                    "warning"
                );
                return;
            }

            bukaFormPemeriksaanCrossmatch(kantongId);
            return;
        }

        // =========================================
        // TOMBOL BATAL PEMERIKSAAN
        // =========================================
        if (event.target.closest("#btnBatalFormCrossmatch")) {
            const container = document.getElementById(
                "bdFormPemeriksaanCrossmatch"
            );

            if (container) {
                container.style.display = "none";
                container.innerHTML = "";
            }
        }

    });

});


