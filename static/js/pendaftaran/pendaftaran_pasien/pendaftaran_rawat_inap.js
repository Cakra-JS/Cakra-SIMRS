function formatRupiah(angka) {

    return "Rp. " +
        Number(angka).toLocaleString("id-ID");

}
document.addEventListener("DOMContentLoaded", function () {
    

    // ======================================================
    // ELEMENT
    // ======================================================
    const inputNik = document.querySelector('[name="no_rm"]');
    const suggestRm = document.getElementById("suggest_rm");

    // hidden
    const pasienIdInput = document.getElementById("pasien_id");
    const kunjunganIdInput = document.getElementById("kunjungan_id");

    // ======================================================
    // VALIDASI ELEMENT
    // ======================================================
    if (!inputNik) {
        console.error("Field no_rm tidak ditemukan");
        return;
    }

    // ======================================================
    // AUTOCOMPLETE PASIEN MENUNGGU ADMISI
    // ======================================================
    inputNik.addEventListener("input", async function () {

        const keyword = this.value.trim();

        if (keyword.length < 1) {
            suggestRm.style.display = "none";
            suggestRm.innerHTML = "";
            return;
        }

        try {

            const response = await fetch(
                `/api/pendaftaran/rawat_inap/search_pasien?search=${encodeURIComponent(keyword)}`
            );

            const data = await response.json();

            suggestRm.innerHTML = "";

            if (!data.length) {
                suggestRm.style.display = "none";
                return;
            }

            data.forEach(item => {

                const div = document.createElement("div");

                div.className = "suggest-item";

                div.innerHTML = `
                    <strong>${item.no_rm}</strong>
                    - ${item.label}
                `;

                // ==================================================
                // PILIH PASIEN
                // ==================================================
                div.addEventListener("click", async function () {

                    // isi field no rm
                    inputNik.value = item.no_rm;

                    // hidden
                    pasienIdInput.value = item.pasien_id;
                    kunjunganIdInput.value = item.kunjungan_id;

                    // hide suggest
                    suggestRm.style.display = "none";
                    suggestRm.innerHTML = "";

                    // load detail pasien
                    await loadPasien(item.kunjungan_id);

                });

                suggestRm.appendChild(div);

            });

            suggestRm.style.display = "block";

        } catch (err) {

            console.error("Autocomplete pasien gagal:", err);

        }

    });

    let _masterOptionsPromise = null;
    function loadMasterOptionsPasien() {
        if (_masterOptionsPromise) return _masterOptionsPromise;
        _masterOptionsPromise = fetch("/api/pendaftaran/rawat_inap/options")
            .then(res => res.json())
            .then(data => {
                const fill = (name, list, key, label) => {
                    const sel = document.querySelector(`select[name='${name}']`);
                    if (!sel) return;
                    sel.innerHTML = "<option value=''>-- Pilih --</option>";
                    (list || []).forEach(item => {
                        sel.innerHTML += `<option value="${item[key]}">${item[label]}</option>`;
                    });
                };

                fill("identitas_id", data.identitas, "identitas_id", "nama_identitas");
                fill("pendidikan_id", data.pendidikan, "pendidikan_id", "nama_pendidikan");
                fill("pekerjaan_id", data.pekerjaan, "pekerjaan_id", "nama_pekerjaan");
                fill("statusperkawinan_id", data.statusperkawinan, "statusperkawinan_id", "nama_status");
                fill("agama_id", data.agama, "agama_id", "nama_agama");
            })
            .catch(err => {
                console.error("Gagal load master options pasien:", err);
                _masterOptionsPromise = null;
            });
        return _masterOptionsPromise;
    }

    // Load options langsung saat halaman dibuka
    loadMasterOptionsPasien();

    // ======================================================
    // LOAD DETAIL PASIEN
    // ======================================================
    async function loadPasien(kunjunganId) {

    try {
        await loadMasterOptionsPasien();

        const response = await fetch(
            `/api/pendaftaran/rawat_inap/cari_pasien?kunjungan_id=${kunjunganId}`
        );

        const result = await response.json();

        console.log(result);

        if (!result.found) {

            Swal.fire({
                icon: "warning",
                title: "Pasien tidak ditemukan"
            });

            return;
        }

        // ==================================================
        // IDENTITAS PASIEN
        // ==================================================
        pasienIdInput.value = result.pasien_id || "";
        if (kunjunganIdInput) kunjunganIdInput.value = result.kunjungan_id || kunjunganId || "";

        document.querySelector('[name="no_rm"]').value =
            result.no_rm || "";

        document.querySelector('[name="identitas_id"]').value =
            result.identitas_id || "";

        document.querySelector('[name="nomor_identitas"]').value =
            result.nomor_identitas || "";

        document.querySelector('[name="nama_lengkap"]').value =
            result.nama_lengkap || "";

        document.querySelector('[name="jenis_kelamin"]').value =
            result.jenis_kelamin || "";

        document.querySelector('[name="tempat_lahir"]').value =
            result.tempat_lahir || "";

        document.querySelector('[name="tanggal_lahir"]').value =
            result.tanggal_lahir || "";

        document.querySelector('[name="alamat"]').value =
            result.alamat || "";

        document.querySelector('[name="pendidikan_id"]').value =
            result.pendidikan_id || "";

        document.querySelector('[name="pekerjaan_id"]').value =
            result.pekerjaan_id || "";

        document.querySelector('[name="statusperkawinan_id"]').value =
            result.statusperkawinan_id || "";

        document.querySelector('[name="agama_id"]').value =
            result.agama_id || "";

        document.querySelector('[name="golongan_darah"]').value =
            result.golongan_darah || "";

        document.querySelector('[name="no_telepon"]').value =
            result.no_telepon || "";

        document.querySelector('[name="email"]').value =
            result.email || "";

        document.querySelector('[name="nama_ibu"]').value =
            result.nama_ibu || "";

        document.querySelector('[name="nama_penanggung_jawab"]').value =
            result.nama_penanggung_jawab || "";

        document.querySelector('[name="hp_penanggung_jawab"]').value =
            result.hp_penanggung_jawab || "";

        // ==================================================
        // KELURAHAN
        // ==================================================
        document.getElementById("kelurahan_id").value =
            result.kelurahan_id || "";

        document.getElementById("kelurahan_input").value =
            result.kelurahan_label || "";

        // ==================================================
        // DATA KUNJUNGAN
        // ==================================================

        // kasus penyakit
        document.querySelector('[name="kasuspenyakit_id"]').value =
            result.kasuspenyakit_id || "";

        // cara bayar
        document.querySelector('[name="cara_bayar_id"]').value =
            result.cara_bayar_id || "";

        // load penjamin dulu
        await loadPenjamin(result.cara_bayar_id);

        // baru isi penjamin
        document.querySelector('[name="penjamin_id"]').value =
            result.penjamin_id || "";

        // dokter pengirim
        document.querySelector('[name="dokter_penerima"]').value =
        result.dokter_pengirim || "";

        // hidden dokter pengirim
        const dokterPengirimId = document.getElementById(
            "dokter_pengirim_id"
        );

        if (dokterPengirimId) {

            dokterPengirimId.value =
                result.dokter_id || "";
        }

    } catch (err) {

        console.error("Load pasien gagal:", err);

        Swal.fire({
            icon: "error",
            title: "Gagal load pasien"
        });

    }

}

    // ======================================================
    // HIDE SUGGESTION
    // ======================================================
    document.addEventListener("click", function (e) {
    
        if (
            !inputNik.contains(e.target) &&
            !suggestRm.contains(e.target)
        ) {
        
            suggestRm.style.display = "none";
        
        }
    
    });
    
    // TAMBAH DI SINI
    const tglAdmisi = document.getElementById("tanggal_admisi");
    
    if (tglAdmisi) {
    
        const t = new Date();
    
        const pad = v => String(v).padStart(2, "0");
    
        tglAdmisi.value =
            `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}T${pad(t.getHours())}:${pad(t.getMinutes())}`;
    }
    // ======================================================
    // LOAD RUANGAN RAWAT INAP
    // ======================================================
    async function loadRuangan() {

        try {

            const response = await fetch(
                "/api/pendaftaran/rawat_inap/get_ruangan"
            );

            const data = await response.json();

            ruanganSelect.innerHTML =
                '<option value="">-- Pilih --</option>';

            data.forEach(item => {

                ruanganSelect.innerHTML += `
                    <option
                        value="${item.ruangan_id}"
                        data-kelas-id="${item.kelas_pelayanan_id}"
                        data-kelas-nama="${item.kelas_pelayanan_nama}">

                        ${item.ruangan_nama}
                    </option>
                `;
            });

        } catch (err) {

            console.error("Load ruangan gagal:", err);

        }

    }

    // LOAD AWAL
    loadRuangan();

    // ======================================================
    // LOAD KAMAR BERDASARKAN RUANGAN
    // ======================================================
    const ruanganSelect = document.querySelector('[name="ruangan_id"]');
    const kamarSelect = document.querySelector('[name="kamar_id"]');
    const acList = document.getElementById("ac_list");
    const acTotal = document.querySelector(".ac-total");

    // ======================================================
    // LOAD AUTO CHARGE
    // ======================================================
    async function loadAutoCharge() {
    
        const ruanganId =
            ruanganSelect?.value;
    
        const caraBayarId =
            caraBayarSelect?.value;
    
        // reset
        acList.innerHTML = "";
    
        acTotal.textContent =
            "Total: Rp. 0";
    
        window._AUTO_CHARGE_LIST = [];
    
        if (!ruanganId || !caraBayarId) {
            return;
        }
    
        try {
        
            const response = await fetch(
                `/api/pendaftaran/rawat_inap/auto_charge?ruangan_id=${ruanganId}&cara_bayar_id=${caraBayarId}`
            );
        
            const data = await response.json();
        
            console.log("AUTO CHARGE:", data);
        
            window._AUTO_CHARGE_LIST = data;
        
            let total = 0;
        
            data.forEach(item => {
            
                total += Number(item.harga);
            
                acList.innerHTML += `
                    <div class="ac-item">
                        • <b>${item.nama}</b>
                        — ${formatRupiah(item.harga)}
                    </div>
                `;
            });
        
            acTotal.textContent =
                `Total: ${formatRupiah(total)}`;
        
        } catch (err) {
        
            console.error(
                "Load auto charge gagal:",
                err
            );
        
        }
    
    }

    if (ruanganSelect && kamarSelect) {

        ruanganSelect.addEventListener("change", async function () {

            const ruanganId = this.value;
            // ==================================================
            // AUTO ISI KELAS PELAYANAN
            // ==================================================
            const selectedOption =
                this.options[this.selectedIndex];

            const kelasId =
                selectedOption.dataset.kelasId;

            const kelasNama =
                selectedOption.dataset.kelasNama;

            const kelasSelect = document.querySelector(
                '[name="kelas_pelayanan_id"]'
            );

            if (kelasSelect && kelasId) {
            
                kelasSelect.innerHTML = `
                    <option value="${kelasId}">
                        ${kelasNama}
                    </option>
                `;
            }

            kamarSelect.innerHTML =
                '<option value="">Loading...</option>';

            if (!ruanganId) {

                kamarSelect.innerHTML =
                    '<option value="">-- Pilih --</option>';

                return;
            }

            try {

                const response = await fetch(
                    `/api/pendaftaran/rawat_inap/get_kamar?ruangan_id=${ruanganId}`
                );

                const data = await response.json();

                kamarSelect.innerHTML =
                    '<option value="">-- Pilih --</option>';

                data.forEach(item => {

                    kamarSelect.innerHTML += `
                        <option value="${item.kamar_id}">
                            ${item.label}
                        </option>
                    `;
                });

            } catch (err) {

                console.error("Load kamar gagal:", err);

                kamarSelect.innerHTML =
                    '<option value="">Gagal load kamar</option>';
            }

            // reload auto charge
            loadAutoCharge();

            });

        // =====================================================
        // LOAD BED BERDASARKAN KAMAR
        // =====================================================

        const kamarSelect = document.querySelector('[name="kamar_id"]');
        const bedSelect = document.querySelector('[name="bed_id"]');

        kamarSelect.addEventListener("change", async function () {
        
            const kamarId = this.value;
        
            bedSelect.innerHTML =
                '<option value="">-- Pilih Bed --</option>';
        
            if (!kamarId) return;
        
            try {
            
                const response = await fetch(
                    `/api/pendaftaran/rawat_inap/get_bed?kamar_id=${kamarId}`
                );
            
                const data = await response.json();
            
                data.forEach(bed => {
                
                    const option = document.createElement("option");
                
                    option.value = bed.bed_id;
                
                    option.textContent =
                        `${bed.no_bed} (${bed.status_bed})`;
                
                    bedSelect.appendChild(option);
                
                });
            
            } catch (err) {
            
                console.error("Gagal load bed:", err);
            
            }
        
        });

    }

        // ======================================================
    // LOAD KASUS PENYAKIT
    // ======================================================
    async function loadKasusPenyakit() {

        try {

            const response = await fetch(
                "/api/pendaftaran/rawat_inap/get_kasus_penyakit"
            );

            const data = await response.json();

            const select = document.querySelector(
                '[name="kasuspenyakit_id"]'
            );

            select.innerHTML =
                '<option value="">-- Pilih --</option>';

            data.forEach(item => {

                select.innerHTML += `
                    <option value="${item.id}">
                        ${item.nama}
                    </option>
                `;
            });

        } catch (err) {

            console.error("Load kasus penyakit gagal:", err);

        }

    }

    // ======================================================
    // LOAD CARA BAYAR
    // ======================================================
    async function loadCaraBayar() {

        try {

            const response = await fetch(
                "/api/pendaftaran/rawat_inap/get_cara_bayar"
            );

            const data = await response.json();

            const select = document.querySelector(
                '[name="cara_bayar_id"]'
            );

            select.innerHTML =
                '<option value="">-- Pilih --</option>';

            data.forEach(item => {

                select.innerHTML += `
                    <option value="${item.id}">
                        ${item.nama}
                    </option>
                `;
            });

        } catch (err) {

            console.error("Load cara bayar gagal:", err);

        }

    }

    // ======================================================
    // LOAD PENJAMIN
    // ======================================================
    async function loadPenjamin(caraBayarId) {

        const penjaminSelect = document.querySelector(
            '[name="penjamin_id"]'
        );

        penjaminSelect.innerHTML =
            '<option value="">Loading...</option>';

        if (!caraBayarId) {

            penjaminSelect.innerHTML =
                '<option value="">-- Pilih --</option>';

            return;
        }

        try {

            const response = await fetch(
                `/api/pendaftaran/rawat_inap/get_penjamin?cara_bayar_id=${caraBayarId}`
            );

            const data = await response.json();

            penjaminSelect.innerHTML =
                '<option value="">-- Pilih --</option>';

            data.forEach(item => {

                penjaminSelect.innerHTML += `
                    <option value="${item.id}">
                        ${item.nama}
                    </option>
                `;
            });

        } catch (err) {

            console.error("Load penjamin gagal:", err);

        }

    }

    // ======================================================
    // EVENT CARA BAYAR
    // ======================================================
    const caraBayarSelect = document.querySelector(
        '[name="cara_bayar_id"]'
    );

    if (caraBayarSelect) {

        caraBayarSelect.addEventListener(
            "change",
            function () {

                loadPenjamin(this.value);
                loadAutoCharge();

            }
        );

    }

    // ======================================================
    // LOAD AWAL
    // ======================================================
    loadKasusPenyakit();
    loadCaraBayar();


    // ======================================================
    // AUTOCOMPLETE DPJP
    // ======================================================
    async function setupDPJPAutocomplete(
        inputId,
        hiddenId,
        suggestId
    ) {

        const input = document.getElementById(inputId);
        const hidden = document.getElementById(hiddenId);
        const suggestBox = document.getElementById(suggestId);

        if (!input || !suggestBox) return;

        input.addEventListener("input", async function () {

            const keyword = this.value.trim();

            if (keyword.length < 1) {

                suggestBox.innerHTML = "";
                suggestBox.style.display = "none";

                return;
            }

            try {

                const response = await fetch(
                    `/api/pendaftaran/rawat_inap/get_dpjp?q=${encodeURIComponent(keyword)}`
                );

                const data = await response.json();

                suggestBox.innerHTML = "";

                if (!data.length) {

                    suggestBox.innerHTML = `
                        <div class="suggest-item">
                            Tidak ditemukan
                        </div>
                    `;

                    suggestBox.style.display = "block";

                    return;
                }

                data.forEach(item => {

                    const div = document.createElement("div");

                    div.className = "suggest-item";

                    div.textContent = item.nama_dokter;

                    div.addEventListener("click", function () {

                        input.value = item.nama_dokter;
                        hidden.value = item.dokter_id;

                        suggestBox.innerHTML = "";
                        suggestBox.style.display = "none";

                    });

                    suggestBox.appendChild(div);

                });

                suggestBox.style.display = "block";

            } catch (err) {

                console.error("Autocomplete DPJP gagal:", err);

            }

        });

        document.addEventListener("click", function (e) {

            if (
                !suggestBox.contains(e.target) &&
                e.target !== input
            ) {

                suggestBox.style.display = "none";

            }

        });

    }

    // ======================================================
    // INIT DPJP
    // ======================================================
    setupDPJPAutocomplete(
        "dpjp1_input",
        "dpjp1_id",
        "suggest_dpjp1"
    );

    setupDPJPAutocomplete(
        "dpjp2_input",
        "dpjp2_id",
        "suggest_dpjp2"
    );

    // ======================================================
// SIMPAN RAWAT INAP
// ======================================================
const btnSave = document.getElementById("btnSaveRawatInap");

if (btnSave) {

    btnSave.addEventListener("click", async function () {

        try {

            // ==================================================
            // AMBIL DATA FORM
            // ==================================================
            const payload = {

                kunjungan_id:
                    document.getElementById("kunjungan_id").value,

                pasien_id:
                    document.getElementById("pasien_id").value,

                ruangan_id:
                    document.querySelector('[name="ruangan_id"]').value,

                kamar_id:
                    document.querySelector('[name="kamar_id"]').value,

                bed_id:
                    document.querySelector('[name="bed_id"]').value,

                kelas_pelayanan_id:
                    document.querySelector('[name="kelas_pelayanan_id"]').value,

                tanggal_inap:
                    document.getElementById("tanggal_admisi").value,

                rencana_pulang:
                    document.getElementById("rencana_pulang")?.value || null,

                kasuspenyakit_id:
                    document.querySelector('[name="kasuspenyakit_id"]').value || null,

                cara_bayar_id:
                    document.querySelector('[name="cara_bayar_id"]').value || null,

                penjamin_id:
                    document.querySelector('[name="penjamin_id"]').value || null,

                dokter_pengirim_id:
                    document.getElementById("dokter_pengirim_id").value || null,

                dpjp1_id:
                    document.getElementById("dpjp1_id").value,

                dpjp2_id:
                    document.getElementById("dpjp2_id")?.value || null,

                sep_id:
                    document.getElementById("sep_id")?.value || null,

                keterangan:
                    document.querySelector('[name="keterangan"]')?.value || null
            };

            // ==================================================
            // VALIDASI
            // ==================================================
            if (!payload.kunjungan_id) {

                Swal.fire({
                    icon: "warning",
                    title: "Pilih pasien terlebih dahulu"
                });

                return;
            }

            if (!payload.ruangan_id) {

                Swal.fire({
                    icon: "warning",
                    title: "Ruangan wajib dipilih"
                });

                return;
            }

            if (!payload.kamar_id) {

                Swal.fire({
                    icon: "warning",
                    title: "Kamar wajib dipilih"
                });

                return;
            }

            if (!payload.bed_id) {

                Swal.fire({
                    icon: "warning",
                    title: "Bed wajib dipilih"
                });

                return;
            }

            if (!payload.dpjp1_id) {

                Swal.fire({
                    icon: "warning",
                    title: "DPJP wajib dipilih"
                });

                return;
            }

            // ==================================================
            // LOADING
            // ==================================================
            Swal.fire({
                title: "Menyimpan rawat inap...",
                html: "Mohon tunggu",
                allowOutsideClick: false,
                allowEscapeKey: false,
                didOpen: () => {
                    Swal.showLoading();
                }
            });

            // ==================================================
            // FETCH SAVE
            // ==================================================
            const response = await fetch(
                "/api/pendaftaran/rawat_inap/save",
                {
                    method: "POST",

                    headers: {
                        "Content-Type": "application/json"
                    },

                    body: JSON.stringify(payload)
                }
            );

            const result = await response.json();

            console.log("SAVE RESULT:", result);

            // ==================================================
            // ERROR
            // ==================================================
            if (!response.ok || !result.success) {

                Swal.fire({
                    icon: "error",
                    title: "Gagal",
                    text: result.message || "Terjadi kesalahan"
                });

                return;
            }

            // ==================================================
            // SUCCESS
            // ==================================================
            Swal.fire({
                icon: "success",
                title: "Berhasil",
                text: "Pasien berhasil masuk rawat inap",
                timer: 2000,
                showConfirmButton: false
            });
            if (typeof loadAntrianAdmisi === "function") loadAntrianAdmisi(false);

            // ==================================================
            // OPTIONAL RESET FORM
            // ==================================================
            // location.reload();

        } catch (err) {

            console.error("Save rawat inap gagal:", err);

            Swal.fire({
                icon: "error",
                title: "Error",
                text: err.message
            });

        }

    });

}

// ======================================================
// NOTIFIKASI PASIEN MENUNGGU ADMISI RAWAT INAP
// ======================================================
let _prevAdmisiIds = new Set();
let _firstAdmisiLoad = true;

async function loadAntrianAdmisi(showToastOnNew = true) {
    const box = document.getElementById("admisiNotifBox");
    const listEl = document.getElementById("admisiNotifList");
    const countEl = document.getElementById("admisiNotifCount");
    if (!box || !listEl) return;

    try {
        const res = await fetch("/api/pendaftaran/rawat_inap/antrian_admisi");
        const json = await res.json();
        if (!json.success) return;

        const data = json.data || [];
        if (countEl) countEl.textContent = data.length;

        if (data.length === 0) {
            box.style.display = "none";
            listEl.innerHTML = "";
            _prevAdmisiIds = new Set();
            _firstAdmisiLoad = false;
            return;
        }

        box.style.display = "block";

        const esc = (s) => {
            const d = document.createElement("div");
            d.textContent = s ?? "";
            return d.innerHTML;
        };

        const currentIds = new Set(data.map(d => d.kunjungan_id));
        if (!_firstAdmisiLoad && showToastOnNew) {
            const baru = data.filter(d => !_prevAdmisiIds.has(d.kunjungan_id));
            if (baru.length > 0 && typeof Swal !== "undefined") {
                Swal.fire({
                    toast: true,
                    position: "top-end",
                    icon: "info",
                    title: "Pasien Baru Menunggu Rawat Inap",
                    text: `${baru[0].no_rm} — ${baru[0].nama_lengkap} (${baru[0].ruangan_asal})`,
                    showConfirmButton: false,
                    timer: 5000,
                    timerProgressBar: true
                });
            }
        }
        _prevAdmisiIds = currentIds;
        _firstAdmisiLoad = false;

        listEl.innerHTML = data.map(item => `
            <div class="admisi-notif-item">
                <div class="admisi-item-info">
                    <strong>${esc(item.no_rm)} — ${esc(item.nama_lengkap)}</strong>
                    <span>Poli Asal: <b>${esc(item.ruangan_asal)}</b></span>
                    <span>Dokter: <b>${esc(item.dokter_pengirim)}</b></span>
                    ${item.ruang_perawatan ? `<span>Rencana Ruang: <b>${esc(item.ruang_perawatan)}${item.kamar_perawatan ? " / " + esc(item.kamar_perawatan) : ""}</b></span>` : ""}
                    <span style="color:#64748b; font-size:11.5px;">🕒 ${esc(item.waktu_pengajuan)}</span>
                </div>
                <div class="admisi-item-actions">
                    ${item.has_pengantar ? `<button type="button" class="admisi-btn-surat" onclick="window.open('/klinik/print/pengantar-rawat-inap/${item.kunjungan_id}', '_blank')">📄 Pengantar</button>` : ""}
                    <button type="button" class="admisi-btn-pilih js-daftar-admisi" data-kid="${item.kunjungan_id}">Daftarkan →</button>
                </div>
            </div>
        `).join("");

        listEl.querySelectorAll(".js-daftar-admisi").forEach(btn => {
            btn.addEventListener("click", async () => {
                const kid = btn.dataset.kid;
                if (!kid) return;
                if (kunjunganIdInput) kunjunganIdInput.value = kid;
                await loadPasien(kid);
                document.getElementById("formAddPasien")?.scrollIntoView({ behavior: "smooth", block: "start" });
            });
        });
    } catch (err) {
        console.error("loadAntrianAdmisi error:", err);
    }
}

document.getElementById("btnRefreshAdmisi")?.addEventListener("click", () => loadAntrianAdmisi(false));
loadAntrianAdmisi(false);
setInterval(() => loadAntrianAdmisi(true), 5000);

});



