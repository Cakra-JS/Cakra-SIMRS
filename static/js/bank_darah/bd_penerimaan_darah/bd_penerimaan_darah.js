document.addEventListener("DOMContentLoaded", function () {
    const permissions = window.PERMISSIONS_BANK_DARAH || {};
    const modal = document.getElementById("bd_modalPenerimaan");
    const btnOpen = document.getElementById("bd_btnOpenModal");
    const btnClose = document.getElementById("bd_btnCloseModal");
    const btnBatal = document.getElementById("bd_btnBatal");
    const btnTambah = document.getElementById("bd_btnAddKantong");
    const btnSimpan = document.getElementById("bd_btnSimpan");
    const detailBody = document.getElementById("bd_detailBody");
    if (!modal || !detailBody) return;
    const el = (id) => document.getElementById(id);
    // =====================================================
    // MASTER KOMPONEN DARAH
    // =====================================================
    let masterKomponenDarah = [];
    let loadingMasterKomponen = null;
    // =====================================================
    // DEFAULT FILTER TANGGAL HARI INI
    // =====================================================

    function setDefaultTanggalPenerimaan() {

        const today = new Date();

        const tahun = today.getFullYear();
        const bulan = String(today.getMonth() + 1).padStart(2, "0");
        const tanggal = String(today.getDate()).padStart(2, "0");

        const tanggalHariIni = `${tahun}-${bulan}-${tanggal}`;

        if (el("bd_filterStart")) {
            el("bd_filterStart").value = tanggalHariIni;
        }

        if (el("bd_filterEnd")) {
            el("bd_filterEnd").value = tanggalHariIni;
        }
    }

    setDefaultTanggalPenerimaan();
    function formatRupiahDesimal(nilai) {
        return new Intl.NumberFormat("id-ID", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        }).format(Number(nilai) || 0);
    }

    async function loadMasterKomponenDarah() {
        if (masterKomponenDarah.length > 0) {
            return true;
        }
        if (loadingMasterKomponen) {
            return loadingMasterKomponen;
        }
        loadingMasterKomponen = (async () => {
            try {
                const response = await fetch(
                    "/api/bank-darah/penerimaan/master/komponen-darah"
                );
                if (!response.ok) {
                    throw new Error("Gagal mengambil master komponen darah.");
                }
                const data = await response.json();
                if (!Array.isArray(data)) {
                    throw new Error("Format data master komponen tidak sesuai.");
                }
                masterKomponenDarah = data;
                return true;

            } catch (error) {
                console.error("ERROR MASTER KOMPONEN DARAH:", error);
                alert("Gagal mengambil master komponen darah.");
                return false;
            } finally {
                loadingMasterKomponen = null;
            }
        })();
        return loadingMasterKomponen;
    }

    // =====================================================
    // LOAD MASTER KONDISI KANTONG
    // =====================================================
    let masterKondisiKantong = [];
    async function loadMasterKondisiKantong() {
        try {
            const response = await fetch(
                "/api/bank-darah/penerimaan/master/kondisi-kantong"
            );
            if (!response.ok) {
                throw new Error("Gagal mengambil master kondisi kantong");
            }      
            const data = await response.json();        
            masterKondisiKantong = Array.isArray(data) ? data : [];
            return true;       
        } catch (error) {
            console.error("ERROR LOAD MASTER KONDISI KANTONG:", error);
            masterKondisiKantong = [];
            return false;
        }
    }
    // =====================================================
    // PETUGAS PENERIMA BERDASARKAN USER LOGIN
    // =====================================================
    async function loadPetugasPenerima() {
        const inputPetugas = el("bd_petugas_penerima");
        if (!inputPetugas) return;
        try {
            const response = await fetch(
                "/api/bank-darah/penerimaan/petugas-login"
            );
            if (!response.ok) {
                throw new Error("Gagal mengambil data petugas login.");
            }
            const result = await response.json();
            if (result.status === "success") {
                inputPetugas.value = result.nama_petugas || "";
            } else {
                inputPetugas.value = "";
                console.error("DATA PETUGAS:", result.message);
            }

        } catch (error) {
            console.error("ERROR PETUGAS PENERIMA:", error);
            inputPetugas.value = "";
        }
    }
    // =====================================================
    // AUTOCOMPLETE SUPPLIER BANK DARAH
    // =====================================================
    
    const pmiInput = el("bd_pmi_input");
    const pmiId = el("bd_pmi_id");
    const pmiSuggestions = el("bd_pmi_suggestions");
    let daftarSupplierPMI = [];
    let indexSupplierAktif = -1;
    let timerSupplierPMI = null;
    // Tampilkan informasi supplier yang dipilih
    function pilihSupplierPMI(supplier) {
        if (!supplier) return;
        pmiId.value = supplier.id;
        pmiInput.value = supplier.nama;
        if (el("bd_pmi_nama")) {
            el("bd_pmi_nama").textContent = supplier.nama;
        }
        if (el("bd_pmi_kode")) {
            el("bd_pmi_kode").textContent = supplier.kode || "-";
        }
        if (el("bd_pmi_alamat")) {
            el("bd_pmi_alamat").textContent = supplier.alamat || "-";
        }
        if (el("bd_pmi_no_telp")) {
            el("bd_pmi_no_telp").textContent = supplier.no_telp || "-";
        }
        if (el("bd_pmi_info")) {
            el("bd_pmi_info").style.display = "block";
        }
        pmiSuggestions.innerHTML = "";
        pmiSuggestions.style.display = "none";
        daftarSupplierPMI = [];
        indexSupplierAktif = -1;
        // Fokus otomatis ke Nomor Dokumen
        el("bd_nomor_dokumen")?.focus();
    }
    // Render hasil pencarian
    function renderSupplierPMI(data) {
        daftarSupplierPMI = data;
        indexSupplierAktif = -1;
        pmiSuggestions.innerHTML = "";
        if (!data.length) {
            pmiSuggestions.innerHTML = `
                <div class="bd-pmi-empty">
                    Supplier tidak ditemukan
                </div>
            `;
            pmiSuggestions.style.display = "block";
            return;
        }
        data.forEach((supplier, index) => {
            const item = document.createElement("div"); 
            item.className = "bd-pmi-option";
            item.dataset.index = index;
            item.innerHTML = `
                <strong>${supplier.nama}</strong>
                <small>${supplier.kode || ""}</small>
            `;
            item.addEventListener("click", function () {
                pilihSupplierPMI(supplier);
            });
            pmiSuggestions.appendChild(item);
        });
        pmiSuggestions.style.display = "block";
    }
    // Tandai hasil yang sedang dipilih dengan keyboard
    function updateSupplierAktif() {
        const items = pmiSuggestions.querySelectorAll(".bd-pmi-option");
        items.forEach((item, index) => {
            item.classList.toggle(
                "active",
                index === indexSupplierAktif
            );
        });
        if (indexSupplierAktif >= 0) {
            items[indexSupplierAktif]?.scrollIntoView({
                block: "nearest"
            });
        }
    }
    
    // Pencarian ke API
    async function cariSupplierPMI(keyword) {
        try {
            const response = await fetch(
                `/api/bank-darah/penerimaan/supplier/search?q=${encodeURIComponent(keyword)}`
            );
        
            if (!response.ok) {
                throw new Error("Gagal mengambil data supplier.");
            }
        
            const data = await response.json();
        
            renderSupplierPMI(data);
        
        } catch (error) {
            console.error("ERROR AUTOCOMPLETE SUPPLIER:", error);
        
            pmiSuggestions.innerHTML = `
                <div class="bd-pmi-empty">
                    Gagal mengambil data supplier
                </div>
            `;
        
            pmiSuggestions.style.display = "block";
        }
    }
    
    
    // Event ketika mengetik
    pmiInput?.addEventListener("input", function () {
        const keyword = this.value.trim();
    
        // Supplier lama harus dipilih ulang jika teks berubah
        pmiId.value = "";
    
        if (el("bd_pmi_info")) {
            el("bd_pmi_info").style.display = "none";
        }
    
        clearTimeout(timerSupplierPMI);
    
        if (keyword.length < 1) {
            pmiSuggestions.innerHTML = "";
            pmiSuggestions.style.display = "none";
            return;
        }
    
        timerSupplierPMI = setTimeout(() => {
            cariSupplierPMI(keyword);
        }, 300);
    });
    
    
    // Navigasi keyboard
    pmiInput?.addEventListener("keydown", function (event) {
        if (event.key === "ArrowDown") {
            event.preventDefault();
        
            if (!daftarSupplierPMI.length) return;
        
            indexSupplierAktif++;
        
            if (indexSupplierAktif >= daftarSupplierPMI.length) {
                indexSupplierAktif = 0;
            }
        
            updateSupplierAktif();
        }
    
        else if (event.key === "ArrowUp") {
            event.preventDefault();
        
            if (!daftarSupplierPMI.length) return;
        
            indexSupplierAktif--;
        
            if (indexSupplierAktif < 0) {
                indexSupplierAktif = daftarSupplierPMI.length - 1;
            }
        
            updateSupplierAktif();
        }
    
        else if (event.key === "Enter") {
            event.preventDefault();
        
            if (indexSupplierAktif >= 0) {
                pilihSupplierPMI(
                    daftarSupplierPMI[indexSupplierAktif]
                );
            } else if (daftarSupplierPMI.length === 1) {
                pilihSupplierPMI(daftarSupplierPMI[0]);
            }
        }
    
        else if (event.key === "Escape") {
            pmiSuggestions.style.display = "none";
        }
    });


    function formatRupiah(value) {
        return new Intl.NumberFormat("id-ID").format(Number(value) || 0);
    }

    function angka(value) {
        return Number(String(value || "").replace(/[^\d]/g, "")) || 0;
    }
    function parseRupiahDesimal(value) {
        const angka = String(value || "")
            .replace(/\./g, "")
            .replace(",", ".");

        return Number(angka) || 0;
    }

    function tanggalSekarang() {
        const now = new Date();
        const offset = now.getTimezoneOffset();
        return new Date(now.getTime() - offset * 60000)
            .toISOString()
            .slice(0, 16);
    }

    async function openModalPenerimaanDarah() {
        modal.style.display = "flex";
        document.body.style.overflow = "hidden";

        // Ambil nama petugas dari session login
        loadPetugasPenerima();

        if (detailBody.children.length === 0) {
            await tambahBarisKantongDarah();
        }

        if (el("bd_tanggal_terima") && !el("bd_tanggal_terima").value) {
            el("bd_tanggal_terima").value = tanggalSekarang();
        }

        hitungRingkasanPenerimaan();
    }

    // ============================================================
    // LAMPIRAN DOKUMEN PENERIMAAN DARAH
    // ============================================================

    const lampiranDropzone = el("bd_lampiran_dropzone");
    const lampiranInput = el("bd_lampiran_input");
    const lampiranList = el("bd_lampiran_list");

    let daftarLampiran = [];

    const ekstensiLampiranDiizinkan = [
        "pdf", "xls", "xlsx", "doc", "docx",
        "jpg", "jpeg", "png"
    ];

    function validasiFileLampiran(file) {
        const nama = file.name || "";
        const ekstensi = nama.split(".").pop().toLowerCase();

        return ekstensiLampiranDiizinkan.includes(ekstensi);
    }

    function tambahFileLampiran(files) {
        if (!files || !files.length) return;

        let jumlahDitambahkan = 0;

        Array.from(files).forEach(file => {
            if (!validasiFileLampiran(file)) {
                console.warn("Format file tidak didukung:", file.name);
                return;
            }

            // Cegah file yang sama ditambahkan berulang
            const sudahAda = daftarLampiran.some(item =>
                item.file.name === file.name &&
                item.file.size === file.size &&
                item.file.lastModified === file.lastModified
            );

            if (sudahAda) return;

            daftarLampiran.push({
                id: crypto.randomUUID
                    ? crypto.randomUUID()
                    : `${Date.now()}-${Math.random()}`,
                file: file,
                previewUrl: file.type.startsWith("image/")
                    ? URL.createObjectURL(file)
                    : null
            });

            jumlahDitambahkan++;
        });

        renderDaftarLampiran();

        if (files.length > jumlahDitambahkan) {
            console.info(
                `${files.length - jumlahDitambahkan} file dilewati karena format tidak didukung atau duplikat.`
            );
        }
    }

    function formatUkuranFile(bytes) {
        if (bytes < 1024) return bytes + " B";
        if (bytes < 1024 * 1024) {
            return (bytes / 1024).toFixed(1) + " KB";
        }

        return (bytes / (1024 * 1024)).toFixed(2) + " MB";
    }

    function renderDaftarLampiran() {
        if (!lampiranList) return;

        lampiranList.innerHTML = "";

        daftarLampiran.forEach(item => {
            const file = item.file;

            const wrapper = document.createElement("div");
            wrapper.className = "bd-lampiran-item";

            // Preview gambar
            if (item.previewUrl) {
                const img = document.createElement("img");
                img.src = item.previewUrl;
                img.alt = file.name;
                img.className = "bd-lampiran-preview";
                wrapper.appendChild(img);
            } else {
                const icon = document.createElement("div");
                icon.className = "bd-lampiran-file-icon";
                icon.textContent = file.name.split(".").pop().toUpperCase();
                wrapper.appendChild(icon);
            }

            // Informasi file
            const info = document.createElement("div");
            info.className = "bd-lampiran-info";

            const nama = document.createElement("strong");
            nama.textContent = file.name;

            const ukuran = document.createElement("small");
            ukuran.textContent = formatUkuranFile(file.size);

            info.appendChild(nama);
            info.appendChild(ukuran);

            // Tombol hapus
            const btnHapus = document.createElement("button");
            btnHapus.type = "button";
            btnHapus.className = "bd-lampiran-hapus";
            btnHapus.textContent = "✕";
            btnHapus.title = "Hapus lampiran";
            btnHapus.dataset.id = item.id;

            wrapper.appendChild(info);
            wrapper.appendChild(btnHapus);

            lampiranList.appendChild(wrapper);
        });
    }

    function hapusLampiran(id) {
        const index = daftarLampiran.findIndex(item => item.id === id);

        if (index === -1) return;

        const item = daftarLampiran[index];

        if (item.previewUrl) {
            URL.revokeObjectURL(item.previewUrl);
        }

        daftarLampiran.splice(index, 1);

        renderDaftarLampiran();
    }

    function resetLampiran() {
        daftarLampiran.forEach(item => {
            if (item.previewUrl) {
                URL.revokeObjectURL(item.previewUrl);
            }
        });

        daftarLampiran = [];

        if (lampiranInput) {
            lampiranInput.value = "";
        }

        renderDaftarLampiran();
    }

    // Klik area upload
    lampiranDropzone?.addEventListener("click", function(event) {
        if (event.target.closest(".bd-lampiran-hapus")) return;
        lampiranInput?.click();
    });

    // Pilih file dari komputer
    lampiranInput?.addEventListener("change", function() {
        tambahFileLampiran(this.files);
        this.value = "";
    });

    // Drag & Drop
    lampiranDropzone?.addEventListener("dragover", function(event) {
        event.preventDefault();
        this.classList.add("bd-drag-active");
    });

    lampiranDropzone?.addEventListener("dragleave", function(event) {
        if (!this.contains(event.relatedTarget)) {
            this.classList.remove("bd-drag-active");
        }
    });

    lampiranDropzone?.addEventListener("drop", function(event) {
        event.preventDefault();
        this.classList.remove("bd-drag-active");

        tambahFileLampiran(event.dataTransfer.files);
    });

    // Paste gambar atau file dengan Ctrl + V
    document.addEventListener("paste", function(event) {
        if (modal.style.display === "none") return;

        const items = event.clipboardData?.items;
        if (!items) return;

        const files = [];

        Array.from(items).forEach(item => {
            if (item.kind === "file") {
                const file = item.getAsFile();
                if (file) files.push(file);
            }
        });

        if (files.length > 0) {
            const fileValid = files.some(validasiFileLampiran);

            if (fileValid) {
                event.preventDefault();
                tambahFileLampiran(files);
            }
        }
    });

    // Hapus lampiran
    lampiranList?.addEventListener("click", function(event) {
        const tombol = event.target.closest(".bd-lampiran-hapus");
        if (!tombol) return;

        hapusLampiran(tombol.dataset.id);
    });


    function closeModalPenerimaanDarah() {
        modal.style.display = "none";
        document.body.style.overflow = "";
    }

    async function tambahBarisKantongDarah() {

        const [komponenBerhasil, kondisiBerhasil] = await Promise.all([
            loadMasterKomponenDarah(),
            loadMasterKondisiKantong()
        ]);

        if (!komponenBerhasil || !kondisiBerhasil) return;

        const row = document.createElement("tr");
        row.className = "bd-detail-row";

        row.innerHTML = `
            <td class="bd-nomor-baris text-center"></td>

            <td>
                <input type="text" class="bd-nomor-kantong"
                    placeholder="Nomor kantong" required>
            </td>

            <td>
                <select class="bd-komponen" required>
                    <option value="">Pilih komponen</option>
                </select>
            </td>

            <td>
                <select class="bd-golongan-darah" required>
                    <option value="">Pilih Golongan</option>
                    <option value="A">A</option>
                    <option value="B">B</option>
                    <option value="AB">AB</option>
                    <option value="O">O</option>
                </select>
            </td>

            <td>
                <select class="bd-rhesus" required>
                    <option value="">Rh</option>
                    <option value="+">Positif (+)</option>
                    <option value="-">Negatif (-)</option>
                </select>
            </td>

            <td>
                <input type="number" class="bd-volume"
                    min="1" step="1" placeholder="0" required>
            </td>

            <td>
                <input type="date" class="bd-tanggal-koleksi" required>
            </td>

            <td>
                <input type="date" class="bd-tanggal-kedaluwarsa" required>
            </td>

            <td>
                <select class="bd-kondisi" required>
                    <option value="">Pilih kondisi</option>
                </select>
            </td>

            <td>
                <input type="text" class="bd-harga uang"
                    inputmode="decimal" placeholder="0,00">
            </td>

            <td>
                <select class="bd-hasil-verifikasi">
                    <option value="MENUNGGU">Menunggu</option>
                    <option value="SESUAI">Sesuai</option>
                    <option value="TIDAK_SESUAI">Tidak Sesuai</option>
                </select>
            </td>

            <td>
                <select class="bd-status-kantong">
                    <option value="KARANTINA" selected>Karantina</option>
                    <option value="TERSEDIA">Tersedia</option>
                    <option value="DITOLAK">Ditolak</option>
                </select>
            </td>

            <td class="text-center">
                <button type="button" class="bd-btn-hapus-detail"
                    title="Hapus kantong">✕</button>
            </td>
        `;

        // Isi dropdown dari master database
        const selectKomponen = row.querySelector(".bd-komponen");

        masterKomponenDarah.forEach((komponen) => {
            const option = document.createElement("option");

            option.value = komponen.id;
            option.textContent =
                `${komponen.nama} (${komponen.kode})`;

            selectKomponen.appendChild(option);
        });

        // Isi kondisi kantong dari master database
        const selectKondisi = row.querySelector(".bd-kondisi");

        masterKondisiKantong.forEach((kondisi) => {
            const option = document.createElement("option");
        
            option.value = kondisi.id;
            option.textContent = kondisi.nama;
        
            selectKondisi.appendChild(option);
        });

        detailBody.appendChild(row);

        updateNomorBarisKantong();
        hitungRingkasanPenerimaan();
    }


    function updateNomorBarisKantong() {
        const rows = detailBody.querySelectorAll(".bd-detail-row");

        rows.forEach((row, index) => {
            const nomor = row.querySelector(".bd-nomor-baris");
            if (nomor) nomor.textContent = index + 1;
        });
    }

    function hitungRingkasanPenerimaan() {
        const rows = detailBody.querySelectorAll(".bd-detail-row");
    
        let jumlahKantong = 0;
        let totalVolume = 0;
        let totalBiaya = 0;
        let menunggu = 0;
    
        rows.forEach((row) => {
            jumlahKantong++;
        
            totalVolume += Number(
                row.querySelector(".bd-volume")?.value || 0
            );
        
            totalBiaya += parseRupiahDesimal(
                row.querySelector(".bd-harga")?.value
            );
        
            const hasil = row.querySelector(".bd-hasil-verifikasi")?.value;
        
            if (hasil === "MENUNGGU") {
                menunggu++;
            }
        });
    
        // Total volume pada footer tabel
        if (el("bd_tot_volume")) {
            el("bd_tot_volume").value = formatRupiah(totalVolume);
        }
    
        // Total biaya pada footer tabel
        if (el("bd_tot_biaya")) {
            el("bd_tot_biaya").value = formatRupiahDesimal(totalBiaya);
        }
    
        // Ringkasan penerimaan
        if (el("bd_summary_jumlah")) {
            el("bd_summary_jumlah").textContent =
                jumlahKantong + " kantong";
        }
    
        if (el("bd_summary_volume")) {
            el("bd_summary_volume").textContent =
                formatRupiah(totalVolume) + " ml";
        }
    
        if (el("bd_summary_menunggu")) {
            el("bd_summary_menunggu").textContent = menunggu;
        }
    
        if (el("bd_summary_biaya")) {
            el("bd_summary_biaya").textContent =
                "Rp " + formatRupiahDesimal(totalBiaya);
        }
    }


    function hitungRingkasanPenerimaan() {
        const rows = detailBody.querySelectorAll(".bd-detail-row");

        let jumlah = 0;
        let totalVolume = 0;
        let totalBiaya = 0;
        let menunggu = 0;

        rows.forEach((row) => {
            jumlah++;
            totalVolume += Number(
                row.querySelector(".bd-volume")?.value || 0
            );
            totalBiaya += parseRupiahDesimal(
                row.querySelector(".bd-harga")?.value
            );
            const hasil = row.querySelector(".bd-hasil-verifikasi")?.value;
            if (hasil === "MENUNGGU") {
                menunggu++;
            }
        });
        if (el("bd_tot_volume")) {
            el("bd_tot_volume").value = formatRupiah(totalVolume);
        }
        if (el("bd_tot_biaya")) {
            el("bd_tot_biaya").value = formatRupiahDesimal(totalBiaya);
        }
        if (el("bd_summary_jumlah")) {
            el("bd_summary_jumlah").textContent = jumlah + " kantong";
        }
        if (el("bd_summary_volume")) {
            el("bd_summary_volume").textContent =
                formatRupiah(totalVolume) + " ml";
        }
        if (el("bd_summary_menunggu")) {
            el("bd_summary_menunggu").textContent = menunggu;
        }
        if (el("bd_summary_biaya")) {
            el("bd_summary_biaya").textContent =
                "Rp " + formatRupiahDesimal(totalBiaya);
        }
        if (el("bd_summary_total")) {
            el("bd_summary_total").textContent = jumlah + " kantong";
        }
    }

    function validasiPenerimaanDarah() {
        const wajib = [
            {
                id: "bd_pmi_id",
                pesan: "Silakan pilih PMI / UTD terlebih dahulu."
            },
            {
                id: "bd_nomor_dokumen",
                pesan: "Nomor dokumen pengiriman wajib diisi."
            },
            {
                id: "bd_tanggal_terima",
                pesan: "Tanggal dan jam penerimaan wajib diisi."
            }
        ];

        for (const item of wajib) {
            const input = el(item.id);

            if (!input || !input.value.trim()) {
                Swal.fire({
                    icon: "warning",
                    title: "Data Belum Lengkap",
                    text: item.pesan
                });

                input?.focus();
                return false;
            }
        }

        const rows = detailBody.querySelectorAll(".bd-detail-row");

        if (rows.length === 0) {
            Swal.fire({
                icon: "warning",
                title: "Detail Kantong Kosong",
                text: "Tambahkan minimal satu kantong darah."
            });
            return false;
        }

        for (let i = 0; i < rows.length; i++) {
            const row = rows[i];

            const nomor = row.querySelector(".bd-nomor-kantong");
            const komponen = row.querySelector(".bd-komponen");
            const abo = row.querySelector(".bd-golongan-darah");
            const rhesus = row.querySelector(".bd-rhesus");
            const volume = row.querySelector(".bd-volume");
            const tanggalKoleksi = row.querySelector(".bd-tanggal-koleksi");
            const tanggalExpired = row.querySelector(".bd-tanggal-kedaluwarsa");
            const kondisi = row.querySelector(".bd-kondisi");

            if (
                !nomor.value.trim() ||
                !komponen.value ||
                !abo.value ||
                !rhesus.value ||
                !volume.value ||
                !tanggalKoleksi.value ||
                !tanggalExpired.value ||
                !kondisi ||
                !kondisi.value
            ) {
                Swal.fire({
                    icon: "warning",
                    title: "Data Kantong Belum Lengkap",
                    text: "Lengkapi seluruh data wajib pada kantong nomor " + (i + 1) + "."
                });
                return false;
            }

            if (Number(volume.value) <= 0) {
                Swal.fire({
                    icon: "warning",
                    title: "Volume Tidak Valid",
                    text: "Volume kantong harus lebih dari 0."
                });

                volume.focus();
                return false;
            }

            if (tanggalExpired.value <= tanggalKoleksi.value) {
                Swal.fire({
                    icon: "warning",
                    title: "Tanggal Tidak Valid",
                    text: "Tanggal kedaluwarsa harus setelah tanggal pengambilan pada kantong nomor " + (i + 1) + "."
                });

                tanggalExpired.focus();
                return false;
            }
        }

        return true;
    }

    function resetFormPenerimaanDarah() {
        el("bd_formPenerimaan")?.reset();
        detailBody.innerHTML = "";
        [
            "bd_pmi_id",
            "bd_pmi_input",
            "bd_pmi_nama",
            "bd_pmi_kode",
            "bd_pmi_alamat",
            "bd_pmi_no_telp"
        ].forEach((id) => {
            const input = el(id);
            if (input) {
                if ("value" in input) input.value = "";
                if (input.tagName !== "INPUT") input.textContent = "-";
            }
        });
        if (el("bd_pmi_info")) {
            el("bd_pmi_info").style.display = "none";
        }
        if (el("bd_pmi_suggestions")) {
            el("bd_pmi_suggestions").innerHTML = "";
            el("bd_pmi_suggestions").style.display = "none";
        }
        if (el("bd_tot_volume")) el("bd_tot_volume").value = "";
        if (el("bd_tot_biaya")) el("bd_tot_biaya").value = "";
        hitungRingkasanPenerimaan();
        resetLampiran();
    }

    btnOpen?.addEventListener("click", openModalPenerimaanDarah);
    btnClose?.addEventListener("click", closeModalPenerimaanDarah);
    btnBatal?.addEventListener("click", function () {
        closeModalPenerimaanDarah();
    });
    btnTambah?.addEventListener("click", async function () {
        await tambahBarisKantongDarah();
    });
    detailBody.addEventListener("click", function (event) {
        const btnHapus = event.target.closest(".bd-btn-hapus-detail");
        if (!btnHapus) return;
        const row = btnHapus.closest(".bd-detail-row");
        row?.remove();
        updateNomorBarisKantong();
        hitungRingkasanPenerimaan();
        loadDaftarPenerimaanDarah();
    });

    detailBody.addEventListener("input", function (event) {
        if (
            event.target.matches(".bd-volume") ||
            event.target.matches(".bd-harga")
        ) {
            hitungRingkasanPenerimaan();
        }
    });

    detailBody.addEventListener("focusout", function (event) {
        if (event.target.matches(".bd-harga")) {
            const nilai = parseRupiahDesimal(event.target.value);        
            event.target.value = formatRupiahDesimal(nilai);        
            hitungRingkasanPenerimaan();
        }
    });

    detailBody.addEventListener("change", function (event) {
        if (event.target.matches(".bd-hasil-verifikasi")) {
            hitungRingkasanPenerimaan();
        }
    });

    // =====================================================
    // LOAD DAFTAR PENERIMAAN DARAH
    // =====================================================
    
    async function loadDaftarPenerimaanDarah() {

        const tbody = el("bd_listPenerimaan");
        const emptyState = el("bd_emptyState");

        if (!tbody) return;

        const start = el("bd_filterStart")?.value || "";
        const end = el("bd_filterEnd")?.value || "";
        const q = el("bd_filterSearch")?.value.trim() || "";

        const params = new URLSearchParams();

        if (start) params.append("start", start);
        if (end) params.append("end", end);
        if (q) params.append("q", q);

        const permissions = window.PERMISSIONS_BANK_DARAH || {};

        const formatAngka = (nilai) =>
            new Intl.NumberFormat("id-ID").format(
                Number(nilai) || 0
            );

        const formatRupiah = (nilai) =>
            "Rp " + new Intl.NumberFormat("id-ID", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
            }).format(Number(nilai) || 0);

        try {

            tbody.innerHTML = `
                <tr>
                    <td colspan="13" class="text-center">
                        Memuat data penerimaan...
                    </td>
                </tr>
            `;

            const response = await fetch(
                `/api/bank-darah/penerimaan/list?${params.toString()}`
            );

            const result = await response.json();

            if (!response.ok || result.status !== "success") {
                throw new Error(
                    result.message || "Gagal mengambil daftar penerimaan."
                );
            }

            const data = result.data || [];

            tbody.innerHTML = "";

            if (emptyState) {
                emptyState.style.display =
                    data.length === 0 ? "block" : "none";
            }

            if (data.length === 0) {
                return;
            }

            data.forEach((item, index) => {

                const tr = document.createElement("tr");

                const kolom = [
                    index + 1,
                    item.nomor_penerimaan,
                    item.tanggal_terima,
                    item.supplier,
                    item.nomor_dokumen,
                    `${item.jumlah_kantong} kantong`,
                    `${formatAngka(item.total_volume)} ml`,
                    formatRupiah(item.total_biaya),
                    formatRupiah(item.total_dibayarkan),
                    formatRupiah(item.sisa_tagihan),
                    item.petugas_penerima
                ];

                // =============================================
                // KOLOM DATA
                // =============================================

                kolom.forEach((nilai) => {
                    const td = document.createElement("td");
                    td.textContent = nilai ?? "-";
                    tr.appendChild(td);
                });

                // =============================================
                // STATUS PEMBAYARAN
                // MENGIKUTI INVENTORY
                // =============================================

                const tdStatus = document.createElement("td");
                tdStatus.className = "text-center";

                const status = item.status_pembayaran || "Belum Dibayar";

                let statusClass = "belum-dibayar";

                if (status === "Lunas") {
                    statusClass = "lunas";
                } else if (status === "Belum Lunas") {
                    statusClass = "sebagian";
                }

                const badge = document.createElement("span");

                badge.className = `inv-status ${statusClass}`;
                badge.textContent = status;

                tdStatus.appendChild(badge);
                tr.appendChild(tdStatus);

                // =============================================
                // AKSI BERDASARKAN HAK AKSES DAN STATUS
                // =============================================

                const id = Number(item.id);
                let aksi = "";

                // DETAIL - can_view
                if (permissions.can_view) {
                    aksi += `
                        <img src="/static/icons/resep.png"
                             class="aksi-icon"
                             title="Detail Penerimaan Darah"
                             onclick="lihatDetailPenerimaanDarah(${id})">
                    `;
                }

                // PEMBAYARAN - can_add
                if (
                    permissions.can_add &&
                    (status === "Belum Dibayar" || status === "Belum Lunas")
                ) {
                    aksi += `
                        <span class="aksi-icon-wrapper"
                              title="Pembayaran Supplier"
                              onclick="bukaPembayaranSupplierDarah(${id})">
                            <i class="fas fa-money-bill-wave aksi-icon-payment"></i>
                        </span>
                    `;
                }

                // RETUR - can_add
                if (
                    permissions.can_add &&
                    status === "Lunas"
                ) {
                    aksi += `
                        <img src="/static/icons/mutasi_obat.png"
                             class="aksi-icon"
                             title="Retur Penerimaan Darah"
                             onclick="returPenerimaanDarah(${id})">
                    `;
                }

                // HAPUS - can_delete
                if (
                    permissions.can_delete &&
                    status === "Belum Dibayar"
                ) {
                    aksi += `
                        <img src="/static/icons/hapus.png"
                             class="aksi-icon"
                             title="Hapus Penerimaan"
                             onclick="hapusPenerimaanDarah(${id})">
                    `;
                }

                if (!aksi) {
                    aksi = `<span class="text-muted">-</span>`;
                }

                const tdAksi = document.createElement("td");

                tdAksi.innerHTML = `
                    <div class="aksi-container">
                        ${aksi}
                    </div>
                `;

                tr.appendChild(tdAksi);

                // =============================================
                // MASUKKAN BARIS KE TABEL
                // =============================================

                tbody.appendChild(tr);

            });

        } catch (error) {

            console.error(
                "ERROR LOAD DAFTAR PENERIMAAN:",
                error
            );

            tbody.innerHTML = `
                <tr>
                    <td colspan="13" class="text-center">
                        Gagal memuat daftar penerimaan darah.
                    </td>
                </tr>
            `;

            if (emptyState) {
                emptyState.style.display = "none";
            }

            Swal.fire({
                icon: "error",
                title: "Gagal Memuat Data",
                text: error.message
            });
        }
    }
    /* =====================================================
    VERIFIKASI HAPUS PENERIMAAN DARAH
    ===================================================== */

    window.hapusPenerimaanDarah = async function(penerimaanId) {

        const permissions = window.PERMISSIONS_BANK_DARAH || {};

        if (!permissions.can_delete) {
            Swal.fire({
                icon: "warning",
                title: "Akses Ditolak",
                text: "Anda tidak memiliki hak akses untuk menghapus penerimaan darah."
            });
            return;
        }

        Swal.fire({
            title: "Memeriksa Stok...",
            text: "Mohon tunggu, sedang memeriksa stok kantong darah dan pembayaran.",
            allowOutsideClick: false,
            allowEscapeKey: false,
            showConfirmButton: false,
            didOpen: () => Swal.showLoading()
        });

        try {

            const response = await fetch(
                `/api/bank-darah/penerimaan/${penerimaanId}/verifikasi-hapus`,
                {
                    method: "GET",
                    headers: {
                        "Accept": "application/json"
                    }
                }
            );

            const result = await response.json();

            if (!response.ok || result.status !== "success") {
                throw new Error(
                    result.message || "Gagal melakukan verifikasi penerimaan darah."
                );
            }

            Swal.close();

            tampilkanPopupVerifikasiStokDarah(result);

        } catch (error) {

            Swal.close();

            console.error("ERROR VERIFIKASI HAPUS DARAH:", error);

            Swal.fire({
                icon: "error",
                title: "Verifikasi Gagal",
                text: error.message || "Terjadi kesalahan saat memeriksa stok darah."
            });
        }
    };
    /* =====================================================
       POPUP HASIL VERIFIKASI STOK PENERIMAAN DARAH
    ===================================================== */
    
    function tampilkanPopupVerifikasiStokDarah(data) {
    
        const detail = data.detail || [];
        const bolehHapus = data.boleh_hapus === true;
    
        const escapeHTML = (value) => {
            return String(value ?? "-").replace(/[&<>"']/g, char => ({
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#039;"
            })[char]);
        };
    
        const formatAngka = (value) => {
            return Number(value || 0).toLocaleString("id-ID", {
                maximumFractionDigits: 2
            });
        };
    
        const formatRupiah = (value) => {
            return "Rp " + Number(value || 0).toLocaleString("id-ID", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
            });
        };
    
        // =============================================
        // BARIS DETAIL KANTONG DARAH
        // =============================================
    
        const rows = detail.map((item, index) => {
        
            const statusText = item.stok_sesuai
                ? "SESUAI"
                : "STOK TIDAK SESUAI";
        
            const statusClass = item.stok_sesuai
                ? "success"
                : "danger";
        
            return `
                <tr>
                    <td>${index + 1}</td>
        
                    <td>
                        <strong>
                            ${escapeHTML(item.nomor_kantong)}
                        </strong>
                    </td>
        
                    <td>
                        ${formatAngka(item.volume_ml)} ml
                    </td>
        
                    <td>
                        ${formatAngka(item.volume_masuk_ml)} ml
                    </td>
        
                    <td>
                        ${formatAngka(item.volume_sisa_ml)} ml
                    </td>
        
                    <td>
                        <span class="verifikasi-status ${statusClass}">
                            ${statusText}
                        </span>
                    </td>
                </tr>
            `;
        
        }).join("");
    
        // =============================================
        // STATUS PEMBAYARAN
        // =============================================
    
        const pembayaranHTML = data.pembayaran_sesuai
            ? ""
            : `
                <div class="verifikasi-summary danger">
                    <strong>Penerimaan Sudah Memiliki Pembayaran</strong>
                    <p>
                        Total pembayaran:
                        <strong>${formatRupiah(data.total_dibayarkan)}</strong>.
                        Penerimaan tidak dapat dihapus.
                    </p>
                </div>
            `;
    
        // =============================================
        // POPUP VERIFIKASI
        // =============================================
    
        Swal.fire({
        
            title: "Verifikasi Penerimaan Darah",
        
            icon: bolehHapus ? "success" : "warning",
        
            width: "1100px",
        
            customClass: {
                popup: "swal-verifikasi-stok"
            },
        
            html: `
        
                <div class="verifikasi-header">
        
                    <div class="verifikasi-info">
                        <small>No. Penerimaan</small>
                        <strong>
                            ${escapeHTML(data.nomor_penerimaan)}
                        </strong>
                    </div>
        
                    <div class="verifikasi-info">
                        <small>Asal Darah</small>
                        <strong>PMI / UTD</strong>
                    </div>
        
                    <div class="verifikasi-info">
                        <small>Tanggal Terima</small>
                        <strong>
                            ${escapeHTML(data.tanggal_terima)}
                        </strong>
                    </div>
        
                </div>
        
                <div class="verifikasi-summary-count">
        
                    <span>
                        Total Kantong:
                        <strong>${data.total_detail || 0}</strong>
                    </span>
        
                    <span>
                        Sesuai:
                        <strong class="text-success">
                            ${data.total_sesuai || 0}
                        </strong>
                    </span>
        
                    <span>
                        Tidak Sesuai:
                        <strong class="text-danger">
                            ${data.total_tidak_sesuai || 0}
                        </strong>
                    </span>
        
                </div>
        
                <div class="verifikasi-table-wrapper">
        
                    <table class="verifikasi-table">
        
                        <thead>
                            <tr>
                                <th>No</th>
                                <th>Nomor Kantong</th>
                                <th>Volume Detail</th>
                                <th>Volume Masuk</th>
                                <th>Volume Sisa</th>
                                <th>Status</th>
                            </tr>
                        </thead>
        
                        <tbody>
                            ${rows}
                        </tbody>
        
                    </table>
        
                </div>
        
                ${pembayaranHTML}
        
                <div class="verifikasi-summary ${bolehHapus ? "success" : "danger"}">
        
                    <strong>
                        ${
                            bolehHapus
                                ? "Penerimaan Dapat Dihapus"
                                : "Penerimaan Tidak Dapat Dihapus"
                        }
                    </strong>
                    
                    <p>
                        ${
                            bolehHapus
                                ? "Seluruh stok kantong darah masih utuh dan belum terdapat pembayaran. Penerimaan dapat dilanjutkan untuk dihapus."
                                : "Terdapat stok kantong yang sudah digunakan, jumlah stok tidak sesuai, atau penerimaan sudah memiliki pembayaran. Penerimaan tidak boleh dihapus."
                        }
                    </p>
                    
                </div>
                    
            `,
                    
            showCancelButton: true,
                    
            showConfirmButton: bolehHapus,
                    
            confirmButtonText: "Hapus Penerimaan",
                    
            cancelButtonText: "Tutup",
                    
            confirmButtonColor: "#084772",
                    
            cancelButtonColor: "#64748b",
                    
            reverseButtons: false,
                    
            focusCancel: true
                    
            }).then(async result => {

                console.log("HASIL KONFIRMASI HAPUS DARAH:", result);

                if (result.isConfirmed && bolehHapus) {
                
                    const id = Number(data.bd_penerimaan_darah_id);
                
                    console.log("ID PENERIMAAN YANG AKAN DIHAPUS:", id);
                
                    if (!id) {
                        Swal.fire(
                            "Gagal",
                            "ID penerimaan darah tidak ditemukan.",
                            "error"
                        );
                        return;
                    }
                
                    await prosesHapusPenerimaanDarah(id);
                }
            
            });
    }
    /* =====================================================
    PROSES DELETE PENERIMAAN DARAH
    ===================================================== */

    window.prosesHapusPenerimaanDarah = async function(penerimaanId) {

        const permissions = window.PERMISSIONS_BANK_DARAH || {};

        if (!permissions.can_delete) {
            Swal.fire({
                icon: "warning",
                title: "Akses Ditolak",
                text: "Anda tidak memiliki hak akses untuk menghapus penerimaan darah."
            });
            return;
        }

        console.log("MULAI DELETE PENERIMAAN DARAH:", penerimaanId);

        Swal.fire({
            title: "Menghapus Penerimaan...",
            text: "Sedang menghapus data penerimaan dan batch stok darah.",
            allowOutsideClick: false,
            allowEscapeKey: false,
            showConfirmButton: false,
            didOpen: () => Swal.showLoading()
        });

        try {

            const response = await fetch(
                `/api/bank-darah/penerimaan/${penerimaanId}/hapus`,
                {
                    method: "DELETE",
                    headers: {
                        "Accept": "application/json"
                    }
                }
            );

            const result = await response.json();

            console.log("RESPONS DELETE PENERIMAAN DARAH:", result);

            if (!response.ok || result.status !== "success") {
                throw new Error(
                    result.message || "Gagal menghapus penerimaan darah."
                );
            }

            await Swal.fire({
                icon: "success",
                title: "Berhasil Dihapus",
                text: result.message || "Penerimaan darah berhasil dihapus.",
                confirmButtonText: "OK",
                confirmButtonColor: "#084772"
            });

            await loadDaftarPenerimaanDarah();

        } catch (error) {

            console.error("ERROR DELETE PENERIMAAN DARAH:", error);

            Swal.fire({
                icon: "error",
                title: "Gagal Menghapus",
                text: error.message || "Terjadi kesalahan saat menghapus penerimaan darah."
            });
        }
    };

    // Load data penerimaan saat halaman dibuka
    loadDaftarPenerimaanDarah();

    /* =====================================================
       DETAIL PENERIMAAN DARAH
    ===================================================== */

    window.lihatDetailPenerimaanDarah = async function(id) {

        Swal.fire({
            title: "Memuat Detail Penerimaan...",
            allowOutsideClick: false,
            didOpen: () => Swal.showLoading()
        });

        try {

            const response = await fetch(
                `/api/bank-darah/penerimaan/detail/${id}`
            );

            const result = await response.json();

            if (!response.ok || result.status !== "success") {
                throw new Error(
                    result.message || "Gagal mengambil detail penerimaan darah."
                );
            }

            const header = result.header || {};
            const summary = result.summary || {};
            const detail = result.data || [];
            const lampiran = result.lampiran || [];

            const escapeHTML = (value) =>
                String(value ?? "-").replace(/[&<>"']/g, char => ({
                    "&": "&amp;",
                    "<": "&lt;",
                    ">": "&gt;",
                    '"': "&quot;",
                    "'": "&#039;"
                })[char]);

            const rupiah = (value) =>
                "Rp " + Number(value || 0).toLocaleString("id-ID", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2
                });

            const angka = (value) =>
                Number(value || 0).toLocaleString("id-ID");

            // =============================================
            // INFORMASI HEADER
            // =============================================

            const headerHTML = `
                <div class="detail-darah-header">
                    <div class="detail-darah-info">

                        <div class="detail-darah-item">
                            <label>No. Penerimaan</label>
                            <strong>${escapeHTML(header.nomor_penerimaan)}</strong>
                        </div>

                        <div class="detail-darah-item">
                            <label>Tanggal Terima</label>
                            <strong>${escapeHTML(header.tanggal_terima)}</strong>
                        </div>

                        <div class="detail-darah-item">
                            <label>PMI / UTD</label>
                            <strong>${escapeHTML(header.supplier)}</strong>
                        </div>

                        <div class="detail-darah-item">
                            <label>No. Dokumen</label>
                            <strong>${escapeHTML(header.nomor_dokumen)}</strong>
                        </div>

                        <div class="detail-darah-item">
                            <label>Petugas Pengirim</label>
                            <strong>${escapeHTML(header.petugas_pengirim)}</strong>
                        </div>

                        <div class="detail-darah-item">
                            <label>Petugas Penerima</label>
                            <strong>${escapeHTML(header.user)}</strong>
                        </div>

                        <div class="detail-darah-item">
                            <label>Ruangan ID</label>
                            <strong>${escapeHTML(header.ruangan)}</strong>
                        </div>

                        <div class="detail-darah-item detail-darah-full">
                            <label>Keterangan</label>
                            <strong>${escapeHTML(header.keterangan)}</strong>
                        </div>

                    </div>
                </div>
            `;

            // =============================================
            // RINGKASAN PENERIMAAN
            // =============================================

            const summaryHTML = `
                <div class="detail-darah-summary">

                    <div class="detail-summary-card">
                        <label>Jumlah Kantong</label>
                        <strong>${angka(summary.jumlah_kantong)} Kantong</strong>
                    </div>

                    <div class="detail-summary-card">
                        <label>Total Volume</label>
                        <strong>${angka(summary.total_volume)} ml</strong>
                    </div>

                    <div class="detail-summary-card highlight">
                        <label>Total Biaya</label>
                        <strong>${rupiah(summary.total_biaya)}</strong>
                    </div>

                </div>
            `;

            // =============================================
            // TABEL DETAIL KANTONG
            // =============================================

            let detailHTML = "";

            if (detail.length) {

                detailHTML = detail.map((item, index) => `
                    <tr>
                        <td class="text-center">${index + 1}</td>
                        <td>${escapeHTML(item.nomor_kantong)}</td>
                        <td>${escapeHTML(item.komponen_darah_id)}</td>
                        <td>${escapeHTML(item.golongan_darah)}</td>
                        <td>${escapeHTML(item.rhesus)}</td>
                        <td class="text-end">${angka(item.volume_ml)} ml</td>
                        <td>${escapeHTML(item.tanggal_koleksi)}</td>
                        <td>${escapeHTML(item.tanggal_kedaluwarsa)}</td>
                        <td>${escapeHTML(item.kondisi_kantong_id)}</td>
                        <td class="text-end">${rupiah(item.harga_per_kantong)}</td>
                        <td>${escapeHTML(item.hasil_verifikasi)}</td>
                        <td>${escapeHTML(item.status_kantong)}</td>
                    </tr>
                `).join("");

            } else {

                detailHTML = `
                    <tr>
                        <td colspan="12" class="text-center">
                            Tidak ada detail kantong darah.
                        </td>
                    </tr>
                `;
            }

            const tableHTML = `
                <div class="detail-darah-table-wrapper">
                    <table class="detail-darah-table">

                        <thead>
                            <tr>
                                <th>No.</th>
                                <th>Nomor Kantong</th>
                                <th>Komponen ID</th>
                                <th>Golongan Darah</th>
                                <th>Rhesus</th>
                                <th>Volume</th>
                                <th>Tanggal Koleksi</th>
                                <th>Kedaluwarsa</th>
                                <th>Kondisi ID</th>
                                <th>Harga</th>
                                <th>Hasil Verifikasi</th>
                                <th>Status Kantong</th>
                            </tr>
                        </thead>

                        <tbody>
                            ${detailHTML}
                        </tbody>

                    </table>
                </div>
            `;

            // =============================================
            // LAMPIRAN
            // =============================================

            let lampiranHTML = "";

            if (lampiran.length) {

                lampiranHTML = lampiran.map(file => `
                    <div class="detail-lampiran-item">
                        <i class="fas fa-paperclip"></i>
                        <a href="/static/${encodeURI(file.path_file)}"
                           target="_blank"
                           rel="noopener">
                            ${escapeHTML(file.nama_file)}
                        </a>
                    </div>
                `).join("");

            } else {

                lampiranHTML = `
                    <div class="text-muted">
                        Tidak ada lampiran.
                    </div>
                `;
            }

            // =============================================
            // TAMPILKAN POPUP
            // =============================================

            Swal.fire({
                title: "Detail Penerimaan Darah",

                html: `
                    <div class="detail-darah-popup">

                        ${headerHTML}

                        <div class="detail-darah-section-title">
                            Ringkasan Penerimaan
                        </div>

                        ${summaryHTML}

                        <div class="detail-darah-section-title">
                            Rincian Kantong Darah
                        </div>

                        ${tableHTML}

                        <div class="detail-darah-section-title">
                            Lampiran Dokumen
                        </div>

                        <div class="detail-lampiran-list">
                            ${lampiranHTML}
                        </div>

                    </div>
                `,

                width: "95%",
                confirmButtonText: "Tutup",
                confirmButtonColor: "#0D5B78",

                customClass: {
                    popup: "popup-detail-penerimaan-darah"
                }
            });

        } catch (error) {

            console.error(
                "ERROR DETAIL PENERIMAAN DARAH:",
                error
            );

            Swal.fire({
                icon: "error",
                title: "Gagal",
                text: error.message ||
                    "Terjadi kesalahan saat mengambil detail penerimaan darah.",
                confirmButtonText: "Tutup"
            });
        }
    }


    // Event filter tanggal
    el("bd_filterStart")?.addEventListener("change", loadDaftarPenerimaanDarah);
    el("bd_filterEnd")?.addEventListener("change", loadDaftarPenerimaanDarah);

    // Event pencarian
    let timerPencarianPenerimaan;

    el("bd_filterSearch")?.addEventListener("input", function () {
        clearTimeout(timerPencarianPenerimaan);

        timerPencarianPenerimaan = setTimeout(() => {
            loadDaftarPenerimaanDarah();
        }, 350);
    });

    // =====================================================
    // SIMPAN PENERIMAAN DARAH KE API
    // =====================================================

    let sedangMenyimpan = false;

    async function simpanPenerimaanDarah() {

        if (sedangMenyimpan) return;

        // Validasi data
        if (!validasiPenerimaanDarah()) return;

        // Ambil ruangan default dari template
        const ruanganId = el("default_ruangan_id")?.value;

        if (!ruanganId) {
            Swal.fire({
                icon: "error",
                title: "Ruangan Tidak Ditemukan",
                text: "Ruangan Bank Darah belum dikonfigurasi."
            });
            return;
        }

        // Ambil seluruh detail kantong
        const rows = detailBody.querySelectorAll(".bd-detail-row");

        const detail = [];

        rows.forEach((row) => {
            detail.push({
                nomor_kantong: row.querySelector(".bd-nomor-kantong").value.trim(),

                bd_komponen_darah_id: Number(
                    row.querySelector(".bd-komponen").value
                ),

                golongan_darah:
                    row.querySelector(".bd-golongan-darah").value,

                rhesus:
                    row.querySelector(".bd-rhesus").value,

                volume_ml: Number(
                    row.querySelector(".bd-volume").value
                ),

                tanggal_koleksi:
                    row.querySelector(".bd-tanggal-koleksi").value,

                tanggal_kedaluwarsa:
                    row.querySelector(".bd-tanggal-kedaluwarsa").value,

                bd_kondisi_kantong_id: Number(
                    row.querySelector(".bd-kondisi").value
                ),

                harga_per_kantong: parseRupiahDesimal(
                    row.querySelector(".bd-harga").value
                ),

                hasil_verifikasi:
                    row.querySelector(".bd-hasil-verifikasi").value,

                status_kantong:
                    row.querySelector(".bd-status-kantong").value
            });
        });

        // Payload header penerimaan
        const payload = {
            supplier_id: Number(el("bd_pmi_id").value),

            nomor_dokumen:
                el("bd_nomor_dokumen").value.trim(),

            tanggal_terima:
                el("bd_tanggal_terima").value,

            petugas_pengirim:
                el("bd_petugas_pengirim").value.trim() || null,

            keterangan:
                el("bd_keterangan").value.trim() || null,

            ruangan_id: Number(ruanganId),

            detail: detail
        };

        // FormData untuk JSON dan lampiran
        const formData = new FormData();

        formData.append("payload", JSON.stringify(payload));

        daftarLampiran.forEach((item) => {
            formData.append("lampiran", item.file);
        });

        try {

            sedangMenyimpan = true;

            btnSimpan.disabled = true;

            btnSimpan.textContent = "Menyimpan...";

            // Notifikasi proses
            Swal.fire({
                title: "Menyimpan Penerimaan",
                text: "Mohon tunggu, data sedang diproses.",
                allowOutsideClick: false,
                allowEscapeKey: false,
                didOpen: () => {
                    Swal.showLoading();
                }
            });

            const response = await fetch(
                "/api/bank-darah/penerimaan/simpan",
                {
                    method: "POST",
                    body: formData
                }
            );

            const result = await response.json();

            if (!response.ok || result.status !== "success") {
                throw new Error(
                    result.message || "Gagal menyimpan penerimaan darah."
                );
            }

            const nomorPenerimaan =
                result.data?.nomor_penerimaan || "-";

            const jumlahKantong =
                result.data?.jumlah_kantong || detail.length;

            // Notifikasi berhasil
            await Swal.fire({
                icon: "success",
                title: "Penerimaan Berhasil",
                html: `
                    <div style="text-align:left;">
                        <p>Data penerimaan darah berhasil disimpan.</p>
                        <hr>
                        <p>
                            <strong>Nomor Penerimaan:</strong><br>
                            ${nomorPenerimaan}
                        </p>
                        <p>
                            <strong>Jumlah Kantong:</strong><br>
                            ${jumlahKantong} kantong
                        </p>
                    </div>
                `,
                confirmButtonText: "OK"
            });

            // Reset form dan tutup modal
            resetFormPenerimaanDarah();
            closeModalPenerimaanDarah();
            await loadDaftarPenerimaanDarah();

        } catch (error) {

            console.error(
                "ERROR SIMPAN PENERIMAAN DARAH:",
                error
            );

            Swal.fire({
                icon: "error",
                title: "Gagal Menyimpan",
                text: error.message || "Terjadi kesalahan saat menyimpan penerimaan darah."
            });

        } finally {

            sedangMenyimpan = false;

            btnSimpan.disabled = false;

            btnSimpan.innerHTML = "💾 Simpan Penerimaan";
        }
    }

    btnSimpan?.addEventListener("click", simpanPenerimaanDarah);

    modal.addEventListener("click", function (event) {
        if (event.target === modal) {
            closeModalPenerimaanDarah();
        }
    });

    document.addEventListener("keydown", function (event) {
        if (event.key === "Escape" && modal.style.display !== "none") {
            closeModalPenerimaanDarah();
        }
    });

    window.openModalPenerimaanDarah = openModalPenerimaanDarah;
    window.closeModalPenerimaanDarah = closeModalPenerimaanDarah;
    window.tambahBarisKantongDarah = tambahBarisKantongDarah;

    hitungRingkasanPenerimaan();
});
