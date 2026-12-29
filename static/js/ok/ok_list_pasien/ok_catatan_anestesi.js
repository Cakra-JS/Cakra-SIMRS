/* ============================================================
   DSMARTHEALTH
   BEDAH CENTRAL - CATATAN ANESTESI & SEDASI
   File: ok_catatan_anestesi.js

   Tahap ini khusus UI:
   - 6 tab catatan anestesi & sedasi
   - Form asesmen, monitoring, data akhir
   - Tabel input BMHP dan Resep
   - Belum memanggil API / menyimpan ke database
============================================================ */

(() => {
    "use strict";

    const MODAL_ID = "modalOkCatatanAnestesi";
    let activeTab = "titik-keselamatan";
    let currentRencanaOperasiId = null;

    const TABS = [
        { id: "titik-keselamatan", label: "Daftar Titik Keselamatan Pasien", short: "Keselamatan", icon: "fa-shield-heart" },
        { id: "pra-induksi", label: "Asesmen Pra Induksi", short: "Pra Induksi", icon: "fa-clipboard-list" },
        { id: "durante", label: "Durante Operasi", short: "Durante", icon: "fa-heart-pulse" },
        { id: "data-akhir", label: "Data Akhir Anestesi", short: "Data Akhir", icon: "fa-file-medical" },
        { id: "bmhp", label: "Pemakaian BMHP", short: "BMHP", icon: "fa-box-open" },
        { id: "resep", label: "Resep", short: "Resep", icon: "fa-prescription" }
    ];

    const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);

    function field(label, name, type = "text", placeholder = "", options = null, extra = "") {
        const control = options
            ? `<select name="${name}" ${extra}>
                    <option value="">Pilih ${esc(label)}</option>
                    ${options.map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join("")}
               </select>`
            : type === "textarea"
                ? `<textarea name="${name}" rows="3" placeholder="${esc(placeholder)}" ${extra}></textarea>`
                : `<input type="${type}" name="${name}" placeholder="${esc(placeholder || label)}" ${extra}>`;

        return `<div class="oka-field">
                    <label>${esc(label)}</label>
                    ${control}
                </div>`;
    }

    function check(label, name) {
        return `<label class="oka-check">
                    <input type="checkbox" name="${name}">
                    <span>${esc(label)}</span>
                </label>`;
    }

    function radioGroup(label, name, values) {
        return `<div class="oka-field">
                    <label>${esc(label)}</label>
                    <div class="oka-radio-row">
                        ${values.map(v => `
                            <label>
                                <input type="radio" name="${name}" value="${esc(v)}">
                                <span>${esc(v)}</span>
                            </label>
                        `).join("")}
                    </div>
                </div>`;
    }

    function section(title, description = "") {
        return `<div class="oka-section-title">
                    <div>
                        <h4>${esc(title)}</h4>
                        ${description ? `<p>${esc(description)}</p>` : ""}
                    </div>
                </div>`;
    }

    function renderKeselamatan() {
        const groups = [
            {
                title: "Konfirmasi Persiapan Operasi",
                items: [
                    ["Izin operasi telah tersedia dan sesuai", "izin_operasi"],
                    ["Suplai oksigen / silinder oksigen tersedia", "suplai_oksigen"],
                    ["Elektroda EKG telah terpasang", "elektroda_ekg"],
                    ["Kateter urine telah diperiksa / dipasang sesuai indikasi", "kateter_urine"],
                    ["Perhiasan pasien telah dilepas", "perhiasan"],
                    ["Rambut dan area operasi telah dipersiapkan", "rambut"],
                    ["Gigi palsu / benda lepasan telah diperiksa", "gigi_palsu"]
                ]
            },
            {
                title: "Akses Intravena",
                items: [
                    ["Ukuran kanula IV telah sesuai", "ukuran_kanula"],
                    ["Lokasi pemasangan kanula IV telah diperiksa", "lokasi_kanula"],
                    ["Fiksasi dan kelancaran akses IV telah diperiksa", "akses_iv"]
                ]
            },
            {
                title: "Mesin dan Peralatan Anestesi",
                items: [
                    ["Pemeriksaan mesin anestesi telah dilakukan", "mesin_anestesi"],
                    ["Sirkuit dan koneksi gas telah diperiksa", "sirkuit_gas"],
                    ["Monitor pasien telah siap digunakan", "monitor_pasien"],
                    ["Peralatan bantuan jalan napas tersedia", "alat_jalan_napas"]
                ]
            }
        ];

        return `
            ${section(
                "Daftar Titik Keselamatan Pasien",
                "Konfirmasi kesiapan pasien, akses, dan peralatan sebelum anestesi."
            )}

            ${groups.map((g, i) => `
                <div class="oka-card">
                    <h5>${esc(g.title)}</h5>

                    <div class="oka-check-grid">
                        ${g.items.map(x => check(x[0], x[1])).join("")}
                    </div>

                    ${i === 1 ? `
                        <div class="oka-grid oka-grid-2">
                            ${field("Petugas pemasang kanula IV", "petugas_pemasang_iv")}
                            ${field("Waktu pemasangan", "waktu_pemasangan_iv", "datetime-local")}
                        </div>
                    ` : ""}

                    ${i === 2 ? radioGroup(
                        "Status akhir mesin anestesi",
                        "status_mesin_anestesi",
                        ["Siap digunakan", "Belum siap"]
                    ) : ""}
                </div>
            `).join("")}

            <div class="oka-grid oka-grid-2">
                ${field("Catatan keselamatan", "catatan_keselamatan", "textarea", "Catatan tambahan...")}
                ${field("Petugas yang melakukan pemeriksaan", "petugas_pemeriksaan")}
            </div>
        `;
    }

    function renderPraInduksi() {
        return `
            ${section(
                "Asesmen Pra Induksi",
                "Dokumentasikan kondisi pasien dan rencana anestesi sebelum induksi."
            )}

            <div class="oka-card">
                <h5>Status Fisik dan Kondisi Pasien</h5>

                <div class="oka-grid oka-grid-4">
                    ${field(
                        "Status fisik ASA",
                        "asa",
                        "text",
                        "Pilih ASA",
                        ["ASA I", "ASA II", "ASA III", "ASA IV", "ASA V", "ASA VI"]
                    )}

                    ${field("Berat badan (kg)", "berat_badan", "number", "kg", null, 'step="0.1" min="0"')}
                    ${field("Tekanan darah", "tekanan_darah_pra", "text", "Contoh: 120/80")}
                    ${field("Nadi (x/menit)", "nadi_pra", "number", "Nadi")}
                    ${field("Suhu (°C)", "suhu_pra", "number", "Suhu", null, 'step="0.1"')}
                    ${field("Hemoglobin (g/dL)", "hb_pra", "number", "Hb", null, 'step="0.1"')}
                    ${field("Frekuensi napas (/menit)", "rr_pra", "number", "RR")}
                    ${field("SpO₂ (%)", "spo2_pra", "number", "SpO2")}
                </div>
            </div>

            <div class="oka-card">
                <h5>Rencana Anestesi</h5>

                <div class="oka-grid oka-grid-3">
                    ${field(
                        "Jenis anestesi",
                        "jenis_anestesi",
                        "text",
                        "Pilih jenis",
                        ["Umum", "Regional", "Lokal", "Sedasi", "Kombinasi"]
                    )}

                    ${field("Teknik anestesi", "teknik_anestesi", "text", "Teknik anestesi")}
                    ${field("Rencana posisi pasien", "posisi_pasien", "text", "Posisi pasien")}
                    ${field("Rencana operasi", "rencana_operasi", "text", "Rencana operasi")}
                    ${field("Rencana spesimen", "rencana_spesimen", "text", "Jenis spesimen / tidak ada")}
                    ${field("Risiko anestesi", "risiko_anestesi", "text", "Risiko yang teridentifikasi")}
                </div>

                ${field(
                    "Hasil asesmen pra induksi",
                    "hasil_asesmen_pra_induksi",
                    "textarea",
                    "Tuliskan hasil asesmen..."
                )}
            </div>

            <div class="oka-card">
                <h5>Premedikasi</h5>

                <div class="oka-grid oka-grid-3">
                    ${field("Nama obat", "premedikasi_obat", "text", "Nama obat")}
                    ${field("Dosis / jumlah", "premedikasi_dosis", "text", "Dosis dan satuan")}
                    ${field("Jam pemberian", "premedikasi_jam", "time")}
                </div>

                ${field("Catatan premedikasi", "catatan_premedikasi", "textarea", "Catatan...")}
            </div>
        `;
    }

    function renderDurante() {
        return `
            ${section(
                "Durante Operasi",
                "Catat pemantauan kondisi pasien secara berkala selama tindakan."
            )}

            <div class="oka-card">
                <div class="oka-toolbar">
                    <div>
                        <h5>Monitoring Anestesi</h5>
                        <p>Tambahkan baris sesuai waktu observasi.</p>
                    </div>

                    <button type="button" class="oka-btn oka-btn-primary" id="okaTambahMonitoring">
                        <i class="fas fa-plus"></i> Tambah Observasi
                    </button>
                </div>

                <div class="oka-table-wrap">
                    <table class="oka-table" id="okaTabelMonitoring">
                        <thead>
                            <tr>
                                <th>Jam</th>
                                <th>TD</th>
                                <th>Nadi</th>
                                <th>RR</th>
                                <th>SpO₂</th>
                                <th>EtCO₂</th>
                                <th>Suhu</th>
                                <th>Kesadaran</th>
                                <th>Urine</th>
                                <th>Catatan</th>
                                <th></th>
                            </tr>
                        </thead>

                        <tbody>
                            ${monitoringRow()}
                        </tbody>
                    </table>
                </div>
            </div>

            <div class="oka-card">
                <h5>Status Selama Tindakan</h5>

                <div class="oka-grid oka-grid-3">
                    ${field(
                        "Status anestesi / sedasi",
                        "status_anestesi_durante",
                        "text",
                        "Pilih status",
                        ["Stabil", "Perlu pemantauan", "Ada komplikasi"]
                    )}

                    ${field(
                        "Status tindakan bedah",
                        "status_bedah_durante",
                        "text",
                        "Pilih status",
                        ["Berlangsung", "Selesai", "Dihentikan"]
                    )}

                    ${field(
                        "Jenis respirasi",
                        "jenis_respirasi",
                        "text",
                        "Pilih jenis",
                        ["Spontan", "Terkontrol", "Dibantu"]
                    )}
                </div>

                ${field(
                    "Catatan selama operasi",
                    "catatan_durante",
                    "textarea",
                    "Catatan kondisi dan kejadian selama operasi..."
                )}
            </div>

            <div class="oka-card">
                <h5>Obat, Inhalasi, dan Cairan</h5>

                <div class="oka-grid oka-grid-3">
                    ${field("Agen inhalasi", "agen_inhalasi", "text", "Nama agen inhalasi")}
                    ${field("Obat anestesi yang digunakan", "obat_anestesi", "textarea", "Nama obat, dosis, dan waktu")}
                    ${field("Obat intramuskular", "obat_intramuskular", "textarea", "Nama obat dan dosis")}
                    ${field("Cairan masuk", "cairan_masuk", "number", "Jumlah (ml)", null, 'min="0" step="1"')}
                    ${field("Jenis cairan", "jenis_cairan", "text", "Jenis cairan")}
                    ${field("Catatan pemberian", "catatan_pemberian_cairan", "text", "Catatan")}
                </div>
            </div>
        `;
    }

    function monitoringRow() {
        return `
            <tr>
                <td><input type="time" name="monitor_jam[]"></td>
                <td><input type="text" name="monitor_td[]" placeholder="120/80"></td>
                <td><input type="number" name="monitor_nadi[]" placeholder="x/menit"></td>
                <td><input type="number" name="monitor_rr[]" placeholder="x/menit"></td>
                <td><input type="number" name="monitor_spo2[]" placeholder="%"></td>
                <td><input type="number" name="monitor_etco2[]" placeholder="mmHg"></td>
                <td><input type="number" name="monitor_suhu[]" placeholder="°C" step="0.1"></td>
                <td><input type="text" name="monitor_kesadaran[]" placeholder="Kesadaran"></td>
                <td><input type="number" name="monitor_urine[]" placeholder="ml"></td>
                <td><input type="text" name="monitor_catatan[]" placeholder="Catatan"></td>
                <td>
                    <button type="button" class="oka-icon-btn oka-hapus-baris" title="Hapus baris">
                        <i class="fas fa-trash"></i>
                    </button>
                </td>
            </tr>
        `;
    }
        function renderDataAkhir() {
        return `
            ${section(
                "Data Akhir Anestesi",
                "Isi waktu, durasi, dan rekapitulasi setelah anestesi dan tindakan selesai."
            )}

            <div class="oka-card">
                <h5>Waktu dan Durasi</h5>

                <div class="oka-grid oka-grid-4">
                    ${field("Mulai anestesi / sedasi", "mulai_anestesi", "datetime-local")}
                    ${field("Selesai anestesi / sedasi", "selesai_anestesi", "datetime-local")}
                    ${field("Lama anestesi", "lama_anestesi", "text", "Durasi")}
                    ${field("Mulai tindakan bedah", "mulai_bedah", "datetime-local")}
                    ${field("Selesai tindakan bedah", "selesai_bedah", "datetime-local")}
                    ${field("Lama pembedahan", "lama_pembedahan", "text", "Durasi")}
                </div>
            </div>

            <div class="oka-card">
                <h5>Rekapitulasi Cairan dan Perdarahan</h5>

                <div class="oka-grid oka-grid-3">
                    ${field("Jumlah urine (ml)", "jumlah_urine", "number", "ml", null, 'min="0" step="1"')}
                    ${field("Jumlah perdarahan (ml)", "jumlah_perdarahan", "number", "ml", null, 'min="0" step="1"')}
                    ${field("Jumlah cairan masuk (ml)", "jumlah_cairan_masuk", "number", "ml", null, 'min="0" step="1"')}
                    ${field("Jumlah cairan keluar lain (ml)", "jumlah_cairan_keluar", "number", "ml", null, 'min="0" step="1"')}
                </div>

                ${field(
                    "Catatan akhir anestesi",
                    "catatan_akhir_anestesi",
                    "textarea",
                    "Kondisi pasien dan catatan akhir..."
                )}
            </div>
        `;
    }

    function renderItemTable(type) {
        const isBmhp = type === "bmhp";

        const title = isBmhp
            ? "Daftar Pemakaian BMHP"
            : "Daftar Resep";

        const cols = isBmhp
            ? ["Nama BMHP", "Jumlah", "Satuan", "Keterangan"]
            : ["Nama obat", "Dosis", "Rute", "Frekuensi", "Jumlah", "Keterangan"];

        const inputs = isBmhp
            ? `
                <td><input name="bmhp_nama[]" placeholder="Nama BMHP"></td>
                <td><input name="bmhp_jumlah[]" type="number" min="0" step="1"></td>
                <td><input name="bmhp_satuan[]" placeholder="Satuan"></td>
                <td><input name="bmhp_keterangan[]" placeholder="Keterangan"></td>
            `
            : `
                <td><input name="resep_nama[]" placeholder="Nama obat"></td>
                <td><input name="resep_dosis[]" placeholder="Dosis"></td>
                <td><input name="resep_rute[]" placeholder="Rute"></td>
                <td><input name="resep_frekuensi[]" placeholder="Frekuensi"></td>
                <td><input name="resep_jumlah[]" type="number" min="0" step="1"></td>
                <td><input name="resep_keterangan[]" placeholder="Keterangan"></td>
            `;

        return `
            ${section(
                title,
                isBmhp
                    ? "Masukkan bahan medis habis pakai yang digunakan selama pelayanan."
                    : "Masukkan obat yang diresepkan terkait pelayanan anestesi."
            )}

            <div class="oka-card">
                <div class="oka-toolbar">
                    <div>
                        <h5>${title}</h5>
                        <p>Gunakan tombol tambah untuk menambahkan item.</p>
                    </div>

                    <button
                        type="button"
                        class="oka-btn oka-btn-primary"
                        data-oka-add-row="${type}"
                    >
                        <i class="fas fa-plus"></i> Tambah Item
                    </button>
                </div>

                <div class="oka-table-wrap">
                    <table class="oka-table">
                        <thead>
                            <tr>
                                ${cols.map(c => `<th>${c}</th>`).join("")}
                                <th></th>
                            </tr>
                        </thead>

                        <tbody data-oka-tbody="${type}">
                            <tr>
                                ${inputs}
                                <td>
                                    <button type="button" class="oka-icon-btn oka-hapus-baris" title="Hapus baris">
                                        <i class="fas fa-trash"></i>
                                    </button>
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>

                ${
                    isBmhp
                        ? field("Catatan pemakaian BMHP", "catatan_bmhp", "textarea", "Catatan tambahan...")
                        : field("Catatan resep", "catatan_resep", "textarea", "Catatan untuk resep...")
                }
            </div>
        `;
    }

    function renderTabContent(tabId) {
        switch (tabId) {
            case "titik-keselamatan":
                return renderKeselamatan();

            case "pra-induksi":
                return renderPraInduksi();

            case "durante":
                return renderDurante();

            case "data-akhir":
                return renderDataAkhir();

            case "bmhp":
                return renderItemTable("bmhp");

            case "resep":
                return renderItemTable("resep");

            default:
                return "";
        }
    }

    function injectStyle() {
        if (document.getElementById("okaStyle")) return;

        const style = document.createElement("style");
        style.id = "okaStyle";

        style.textContent = `
            #${MODAL_ID} {
                position: fixed;
                inset: 0;
                z-index: 10080;
                background: rgba(8,25,40,.68);
                display: none;
                align-items: center;
                justify-content: center;
                padding: 18px;
            }

            #${MODAL_ID}.show {
                display: flex;
            }

            #${MODAL_ID} * {
                box-sizing: border-box;
            }

            .oka-dialog {
                width: min(1500px,98vw);
                height: min(94vh,1000px);
                background: #f4f8fb;
                border-radius: 15px;
                display: flex;
                flex-direction: column;
                overflow: hidden;
                box-shadow: 0 18px 60px rgba(0,0,0,.28);
                font-family: Arial,sans-serif;
                color: #203344;
            }

            .oka-header {
                padding: 18px 24px;
                background: linear-gradient(to bottom,#084772 0%,#0EA5E9 100%);
                color: #fff;
                display: flex;
                justify-content: space-between;
                align-items: center;
                gap: 16px;
            }

            .oka-header h3 {
                margin: 0;
                font-size: 21px;
                font-weight: 700;
            }

            .oka-header p {
                margin: 5px 0 0;
                font-size: 13px;
                opacity: .9;
            }

            .oka-close {
                border: 0;
                background: rgba(255,255,255,.16);
                color: #fff;
                border-radius: 8px;
                width: 38px;
                height: 38px;
                font-size: 22px;
                cursor: pointer;
            }

            .oka-patient {
                display: flex;
                gap: 18px;
                flex-wrap: wrap;
                padding: 10px 24px;
                background: #e8f3fa;
                border-bottom: 1px solid #d3e4ef;
                font-size: 13px;
            }

            .oka-patient strong {
                color: #084772;
                margin-right: 5px;
            }

            .oka-tabs {
                display: flex;
                gap: 6px;
                padding: 10px 16px 0;
                background: #fff;
                border-bottom: 1px solid #dce6ed;
                overflow-x: auto;
            }

            .oka-tab {
                border: 0;
                background: transparent;
                padding: 12px 14px;
                color: #526879;
                font-size: 13px;
                font-weight: 700;
                white-space: nowrap;
                border-bottom: 3px solid transparent;
                cursor: pointer;
            }

            .oka-tab.active {
                color: #0876ad;
                border-color: #0ea5e9;
                background: #f0f9fe;
                border-radius: 8px 8px 0 0;
            }

            .oka-body {
                padding: 20px 24px;
                overflow: auto;
                flex: 1;
                min-height: 0;
            }

            .oka-section-title {
                display: flex;
                justify-content: space-between;
                align-items: center;
                margin-bottom: 15px;
            }

            .oka-section-title h4 {
                font-size: 19px;
                color: #084772;
                margin: 0;
            }

            .oka-section-title p {
                font-size: 13px;
                color: #687d8d;
                margin: 5px 0 0;
            }

            .oka-card {
                background: #fff;
                border: 1px solid #dce7ef;
                border-radius: 11px;
                padding: 17px;
                margin-bottom: 15px;
                box-shadow: 0 2px 7px rgba(22,62,88,.04);
            }

            .oka-card h5 {
                font-size: 15px;
                color: #145779;
                margin: 0 0 14px;
            }

            .oka-grid {
                display: grid;
                gap: 14px;
            }

            .oka-grid-2 {
                grid-template-columns: repeat(2,minmax(0,1fr));
            }

            .oka-grid-3 {
                grid-template-columns: repeat(3,minmax(0,1fr));
            }

            .oka-grid-4 {
                grid-template-columns: repeat(4,minmax(0,1fr));
            }

            .oka-field {
                display: flex;
                flex-direction: column;
                gap: 7px;
                min-width: 0;
            }

            .oka-field>label {
                font-size: 13px;
                font-weight: 700;
                color: #425b6d;
            }

            .oka-field input,
            .oka-field select,
            .oka-field textarea,
            .oka-table input {
                width: 100%;
                min-width: 0;
                border: 1px solid #cbd9e3;
                border-radius: 7px;
                background: #fff;
                padding: 10px 11px;
                font-size: 14px;
                color: #263b4b;
                outline: none;
            }

            .oka-field input:focus,
            .oka-field select:focus,
            .oka-field textarea:focus,
            .oka-table input:focus {
                border-color: #0ea5e9;
                box-shadow: 0 0 0 3px rgba(14,165,233,.12);
            }

            .oka-field textarea {
                resize: vertical;
                min-height: 76px;
            }

            .oka-check-grid {
                display: grid;
                grid-template-columns: repeat(2,minmax(0,1fr));
                gap: 12px;
            }

            .oka-check {
                display: flex;
                align-items: flex-start;
                gap: 9px;
                font-size: 13px;
                color: #405869;
                line-height: 1.45;
            }

            .oka-check input {
                width: 17px;
                height: 17px;
                accent-color: #0784bd;
                flex: none;
                margin: 0;
            }

            .oka-radio-row {
                display: flex;
                gap: 16px;
                flex-wrap: wrap;
            }

            .oka-radio-row label {
                display: flex;
                align-items: center;
                gap: 7px;
                font-size: 13px;
            }

            .oka-radio-row input {
                accent-color: #0784bd;
            }
        `;

        document.head.appendChild(style);
    }
        // Lanjutan CSS
    function injectStyleLanjutan() {
        const style = document.getElementById("okaStyle");
        if (!style) return;

        style.textContent += `
            .oka-toolbar {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 12px;
                margin-bottom: 14px;
            }

            .oka-toolbar h5 {
                margin: 0 0 4px;
            }

            .oka-toolbar p {
                margin: 0;
                color: #718493;
                font-size: 12px;
            }

            .oka-btn {
                border: 0;
                border-radius: 7px;
                padding: 10px 14px;
                font-weight: 700;
                font-size: 13px;
                cursor: pointer;
            }

            .oka-btn-primary {
                background: #087caf;
                color: white;
            }

            .oka-btn-secondary {
                background: #e8f1f6;
                color: #31566d;
            }

            .oka-table-wrap {
                width: 100%;
                overflow: auto;
            }

            .oka-table {
                border-collapse: collapse;
                width: 100%;
                min-width: 950px;
            }

            .oka-table th {
                background: #edf5f9;
                color: #31566d;
                text-align: left;
                font-size: 12px;
                padding: 10px;
                border-bottom: 1px solid #d8e4ec;
                white-space: nowrap;
            }

            .oka-table td {
                padding: 7px;
                border-bottom: 1px solid #e7eef3;
            }

            .oka-table input {
                min-width: 75px;
                padding: 8px;
                font-size: 12px;
            }

            .oka-icon-btn {
                border: 0;
                background: #fff0f0;
                color: #c0392b;
                border-radius: 6px;
                padding: 8px 10px;
                cursor: pointer;
            }

            .oka-footer {
                padding: 13px 22px;
                background: #fff;
                border-top: 1px solid #dce6ed;
                display: flex;
                justify-content: space-between;
                align-items: center;
                gap: 12px;
            }

            .oka-footer-note {
                font-size: 12px;
                color: #748694;
            }

            .oka-footer-actions {
                display: flex;
                gap: 8px;
            }

            @media(max-width:900px) {
                .oka-grid-4,
                .oka-grid-3 {
                    grid-template-columns: repeat(2,minmax(0,1fr));
                }

                .oka-body {
                    padding: 15px;
                }

                .oka-patient {
                    padding: 10px 15px;
                }
            }

            @media(max-width:600px) {
                #${MODAL_ID} {
                    padding: 0;
                }

                .oka-dialog {
                    width: 100vw;
                    height: 100dvh;
                    border-radius: 0;
                }

                .oka-header {
                    padding: 14px;
                }

                .oka-header h3 {
                    font-size: 17px;
                }

                .oka-grid-2,
                .oka-grid-3,
                .oka-grid-4,
                .oka-check-grid {
                    grid-template-columns: 1fr;
                }

                .oka-tabs {
                    padding-left: 8px;
                }

                .oka-tab {
                    padding: 10px;
                    font-size: 12px;
                }

                .oka-footer {
                    align-items: flex-start;
                    flex-direction: column;
                }

                .oka-footer-actions {
                    width: 100%;
                }

                .oka-footer-actions button {
                    flex: 1;
                }
            }
        `;
    }

    function ensureModal() {
        let modal = document.getElementById(MODAL_ID);

        if (modal) return modal;

        injectStyle();
        injectStyleLanjutan();

        modal = document.createElement("div");
        modal.id = MODAL_ID;

        modal.innerHTML = `
            <div class="oka-dialog" role="dialog" aria-modal="true" aria-labelledby="okaTitle">

                <div class="oka-header">
                    <div>
                        <h3 id="okaTitle">
                            <i class="fas fa-syringe"></i>
                            Catatan Anestesi & Sedasi
                        </h3>
                        <p>Bedah Central · Rekam tindakan anestesi dan sedasi</p>
                    </div>

                    <button
                        type="button"
                        class="oka-close"
                        data-oka-close
                        aria-label="Tutup"
                    >
                        &times;
                    </button>
                </div>

                <div class="oka-patient" id="okaPatientInfo">
                    <span>
                        <strong>ID Rencana Operasi:</strong> -
                    </span>
                </div>

                <nav class="oka-tabs" id="okaTabs"></nav>

                <div class="oka-body" id="okaBody"></div>

                <div class="oka-footer">
                    <span class="oka-footer-note">
                        Tampilan UI — integrasi API dan penyimpanan belum dibuat.
                    </span>

                    <div class="oka-footer-actions">
                        <button
                            type="button"
                            class="oka-btn oka-btn-secondary"
                            data-oka-close
                        >
                            Tutup
                        </button>

                        <button
                            type="button"
                            class="oka-btn oka-btn-primary"
                            id="okaBtnSimpan"
                        >
                            <i class="fas fa-save"></i>
                            Simpan Catatan
                        </button>
                    </div>
                </div>

            </div>
        `;

        document.body.appendChild(modal);

        return modal;
    }

    function renderTabs() {
        const nav = document.getElementById("okaTabs");

        if (!nav) return;

        nav.innerHTML = TABS.map(t => `
            <button
                type="button"
                class="oka-tab ${activeTab === t.id ? "active" : ""}"
                data-oka-tab="${t.id}"
            >
                <i class="fas ${t.icon}"></i>
                ${esc(t.label)}
            </button>
        `).join("");
    }

    function renderContent() {
        const body = document.getElementById("okaBody");

        if (!body) return;

        body.innerHTML = renderTabContent(activeTab);
    }

    function showModal(rencanaId, info = {}) {
        currentRencanaOperasiId = rencanaId || null;

        activeTab = TABS[0].id;

        const modal = ensureModal();

        const patient = document.getElementById("okaPatientInfo");

        patient.innerHTML = `
            <span>
                <strong>ID Rencana Operasi:</strong>
                ${esc(rencanaId || "-")}
            </span>

            <span>
                <strong>Pasien:</strong>
                ${esc(info.namaPasien || info.nama_pasien || "-")}
            </span>

            <span>
                <strong>No. RM:</strong>
                ${esc(info.noRm || info.no_rm || "-")}
            </span>
        `;

        renderTabs();
        renderContent();

        modal.classList.add("show");

        document.body.style.overflow = "hidden";
    }

    function closeModal() {
        const modal = document.getElementById(MODAL_ID);

        if (modal) {
            modal.classList.remove("show");
        }

        document.body.style.overflow = "";
    }

    function initEvents() {
        if (document.documentElement.dataset.okaEventsReady === "1") {
            return;
        }

        document.documentElement.dataset.okaEventsReady = "1";

        document.addEventListener("click", event => {

            // Pindah tab
            const tab = event.target.closest("[data-oka-tab]");

            if (tab) {
                activeTab = tab.dataset.okaTab;

                renderTabs();
                renderContent();

                return;
            }

            // Tutup modal
            if (event.target.closest("[data-oka-close]")) {
                closeModal();
                return;
            }

            // Tambah observasi monitoring
            if (event.target.closest("#okaTambahMonitoring")) {
                document
                    .querySelector("#okaTabelMonitoring tbody")
                    ?.insertAdjacentHTML("beforeend", monitoringRow());

                return;
            }

            // Tambah baris BMHP / resep
            const addRow = event.target.closest("[data-oka-add-row]");

            if (addRow) {
                const type = addRow.dataset.okaAddRow;

                const tbody = document.querySelector(
                    `[data-oka-tbody="${type}"]`
                );

                if (!tbody) return;

                const first = tbody.querySelector("tr");

                if (first) {
                    const clone = first.cloneNode(true);

                    clone.querySelectorAll("input").forEach(input => {
                        input.value = "";
                    });

                    tbody.appendChild(clone);
                }

                return;
            }

            // Hapus baris tabel
            if (event.target.closest(".oka-hapus-baris")) {
                const row = event.target.closest("tr");
                const tbody = row?.parentElement;

                if (row && tbody) {
                    if (tbody.querySelectorAll("tr").length > 1) {
                        row.remove();
                    } else {
                        row.querySelectorAll("input").forEach(input => {
                            input.value = "";
                        });
                    }
                }

                return;
            }

            // Tombol simpan sementara
            if (event.target.closest("#okaBtnSimpan")) {

                if (window.Swal) {
                    Swal.fire({
                        title: "UI belum terhubung ke penyimpanan",
                        text: "Form Catatan Anestesi & Sedasi sudah ditampilkan. API dan proses simpan belum dibuat pada tahap ini.",
                        icon: "info",
                        confirmButtonText: "Mengerti",
                        confirmButtonColor: "#0875a9"
                    });
                } else {
                    alert(
                        "UI sudah siap. API dan proses simpan belum dibuat pada tahap ini."
                    );
                }
            }

            // Klik backdrop
            if (event.target.id === MODAL_ID) {
                closeModal();
            }

        });

        document.addEventListener("keydown", event => {
            if (event.key === "Escape") {
                closeModal();
            }
        });
    }

    // Dipanggil dari menu aksi Catatan Anestesi & Sedasi di daftar pasien OK.
    window.openCatatanAnestesiOperasi = function(okRencanaOperasiId, info = {}) {
        showModal(okRencanaOperasiId, info);
    };

    window.closeCatatanAnestesiOperasi = closeModal;

    // Delegasi klik pada item aksi di daftar pasien.
    document.addEventListener("click", event => {

        const item = event.target.closest(".btn-ok-catatan-anestesi");

        if (!item) return;

        const id =
            item.dataset.okRencanaOperasiId ||
            item.dataset.okId;

        if (!id) {
            console.warn(
                "[OK CATATAN ANESTESI] ID rencana operasi tidak ditemukan."
            );

            return;
        }

        event.preventDefault();

        window.openCatatanAnestesiOperasi(id);
    });

    initEvents();

})();