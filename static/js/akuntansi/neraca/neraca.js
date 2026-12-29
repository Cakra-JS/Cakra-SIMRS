
/* =====================================================
   LAPORAN NERACA
   DSMARThealth
===================================================== */

document.addEventListener("DOMContentLoaded", function () {

    // =================================================
    // 1. KONFIGURASI
    // =================================================

    const API_NERACA = "/api/akuntansi/neraca/list";

    const el = id => document.getElementById(id);

    const filterTanggal = el("filterTanggalNeraca");
    const filterSearch = el("filterSearchNeraca");

    const btnTampilkan = el("btnFilterNeraca");
    const btnReset = el("btnResetNeraca");

    const btnBukaSemua = el("btnBukaSemuaNeraca");
    const btnTutupSemua = el("btnTutupSemuaNeraca");

    const btnCetak = el("btnCetakNeraca");
    const btnExport = el("btnExportNeraca");

    const loading = el("loadingNeraca");
    const empty = el("emptyNeraca");
    const list = el("listNeraca");

    const tbody = el("tbodyNeraca");

    let dataNeraca = [];
    let summaryNeraca = {};
    let tanggalAktif = null;

    let nomorBaris = 0;


    // =================================================
    // 2. FORMAT RUPIAH
    // =================================================

    function formatRupiah(value) {

        const angka = Number(value || 0);

        return angka.toLocaleString("id-ID", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });

    }


    // =================================================
    // 3. FORMAT TANGGAL
    // =================================================

    function formatTanggal(tanggal) {

        if (!tanggal) return "-";

        const parts = String(tanggal).split("-");

        if (parts.length !== 3) return tanggal;

        return `${parts[2]}/${parts[1]}/${parts[0]}`;

    }


    // =================================================
    // 4. TANGGAL HARI INI
    // =================================================

    function tanggalHariIni() {

        const sekarang = new Date();

        const tahun = sekarang.getFullYear();

        const bulan = String(
            sekarang.getMonth() + 1
        ).padStart(2, "0");

        const hari = String(
            sekarang.getDate()
        ).padStart(2, "0");

        return `${tahun}-${bulan}-${hari}`;

    }


    // =================================================
    // 5. TAMPILKAN LOADING
    // =================================================

    function tampilkanLoading() {

        if (loading) loading.style.display = "flex";

        if (empty) empty.style.display = "none";

        if (list) list.style.display = "none";

    }


    // =================================================
    // 6. SEMBUNYIKAN LOADING
    // =================================================

    function sembunyikanLoading() {

        if (loading) loading.style.display = "none";

    }


    // =================================================
    // 7. TAMPILKAN EMPTY
    // =================================================

    function tampilkanEmpty(pesan) {

        sembunyikanLoading();

        if (list) list.style.display = "none";

        if (empty) {

            empty.style.display = "flex";

            empty.innerHTML = `
                <i class="fas fa-balance-scale"></i>
                <p>${escapeHTML(pesan)}</p>
            `;

        }

    }


    // =================================================
    // 8. ESCAPE HTML
    // =================================================

    function escapeHTML(value) {

        return String(value ?? "").replace(
            /[&<>"']/g,
            function (char) {

                const map = {
                    "&": "&amp;",
                    "<": "&lt;",
                    ">": "&gt;",
                    '"': "&quot;",
                    "'": "&#039;"
                };

                return map[char];

            }
        );

    }


    // =================================================
    // 9. UPDATE INFORMASI PERIODE
    // =================================================

    function updateInformasi(data) {

        const tanggal = data.tanggal || tanggalAktif || "-";

        if (el("infoTanggalNeraca")) {

            el("infoTanggalNeraca").textContent =
                formatTanggal(tanggal);

        }

        const jumlah = Number(
            data.total_rekening || 0
        );

        if (el("infoJumlahRekeningNeraca")) {

            el("infoJumlahRekeningNeraca").textContent =
                jumlah.toLocaleString("id-ID");

        }

        if (el("footerJumlahRekeningNeraca")) {

            el("footerJumlahRekeningNeraca").textContent =
                jumlah.toLocaleString("id-ID");

        }

    }


    // =================================================
    // 10. UPDATE SUMMARY
    // =================================================

    function updateSummary(summary) {

        summaryNeraca = summary || {};

        const totalAset = Number(
            summary.total_aset || 0
        );

        const totalKewajiban = Number(
            summary.total_kewajiban || 0
        );

        const totalEkuitas = Number(
            summary.total_ekuitas || 0
        );

        const totalKewajibanEkuitas = Number(
            summary.total_kewajiban_ekuitas || 0
        );

        const selisih = Number(
            summary.selisih || 0
        );


        if (el("totalAsetNeraca")) {

            el("totalAsetNeraca").textContent =
                formatRupiah(totalAset);

        }

        if (el("totalKewajibanNeraca")) {

            el("totalKewajibanNeraca").textContent =
                formatRupiah(totalKewajiban);

        }

        if (el("totalEkuitasNeraca")) {

            el("totalEkuitasNeraca").textContent =
                formatRupiah(totalEkuitas);

        }

        if (el("totalKewajibanEkuitasNeraca")) {

            el("totalKewajibanEkuitasNeraca").textContent =
                formatRupiah(totalKewajibanEkuitas);

        }

        if (el("selisihNeraca")) {

            el("selisihNeraca").textContent =
                formatRupiah(Math.abs(selisih));

        }


        // =============================================
        // STATUS NERACA
        // =============================================

        const status = String(
            summary.status || "-"
        ).toUpperCase();

        const statusElement = el("statusNeraca");

        const highlight = document.querySelector(
            ".neraca-summary-highlight"
        );

        if (statusElement) {

            statusElement.textContent = status;

        }

        if (highlight) {

            highlight.classList.remove(
                "status-seimbang",
                "status-tidak-seimbang"
            );

            if (status === "SEIMBANG") {

                highlight.classList.add(
                    "status-seimbang"
                );

            } else if (status === "TIDAK SEIMBANG") {

                highlight.classList.add(
                    "status-tidak-seimbang"
                );

            }

        }

    }


    // =================================================
    // 11. GENERATE ID NODE
    // =================================================

    function buatNodeId(node) {

        return `coa-${String(node.jurnal_coa_id)}`;

    }


    // =================================================
    // 12. RENDER TOMBOL TREE
    // =================================================

    function renderToggle(node) {

        const children = Array.isArray(node.children)
            ? node.children
            : [];

        if (children.length === 0) {

            return `
                <span class="coa-tree-space"></span>
            `;

        }

        const nodeId = buatNodeId(node);

        return `
            <button
                type="button"
                class="btn-toggle-coa"
                data-toggle-coa="${escapeHTML(nodeId)}"
                aria-expanded="true"
                title="Tutup rincian"
            >
                <i class="fas fa-minus"></i>
            </button>
        `;

    }


    // =================================================
    // 13. RENDER NODE COA
    // =================================================

    function renderNode(node, depth = 0, parentId = "") {

        const children = Array.isArray(node.children)
            ? node.children
            : [];

        const nodeId = buatNodeId(node);

        const hasChildren = children.length > 0;

        const isLeaf = !hasChildren;

        const kode = escapeHTML(node.kode_coa || "");

        const nama = escapeHTML(node.nama_coa || "");

        const saldo = Number(node.saldo || 0);

        const level = Number(node.level || 1);

        const nomor = isLeaf ? ++nomorBaris : "";


        let indent = "";

        for (let i = 0; i < depth; i++) {

            indent += `
                <span class="coa-tree-space"></span>
            `;

        }


        const rowClass = hasChildren
            ? "row-coa-parent"
            : "row-coa-detail";


        const parentAttribute = parentId
            ? `data-parent-coa="${escapeHTML(parentId)}"`
            : "";


        let html = `

            <tr
                class="row-coa ${rowClass}"
                data-coa-id="${escapeHTML(nodeId)}"
                ${parentAttribute}
                data-level="${level}"
            >

                <td>
                    ${nomor}
                </td>

                <td class="kode-coa-cell">

                    <div class="coa-tree-content">

                        ${indent}

                        ${renderToggle(node)}

                        <span class="coa-kode">
                            ${kode}
                        </span>

                    </div>

                </td>

                <td class="nama-coa-cell">

                    ${nama}

                </td>

                <td class="text-end">

                    ${formatRupiah(saldo)}

                </td>

            </tr>

        `;


        // =============================================
        // RENDER ANAK
        // =============================================

        children.forEach(child => {

            html += renderNode(
                child,
                depth + 1,
                nodeId
            );

        });

        return html;

    }


    // =================================================
    // 14. RENDER KELOMPOK
    // =================================================

    function renderKelompok(kelompok) {

        const namaKelompok = escapeHTML(
            kelompok.nama_kelompok || ""
        );

        const children = Array.isArray(kelompok.data)
            ? kelompok.data
            : [];

        let html = `

            <tr class="row-kategori">

                <td colspan="4">

                    ${namaKelompok}

                </td>

            </tr>

        `;


        children.forEach(node => {

            html += renderNode(
                node,
                0,
                ""
            );

        });


        // =============================================
        // TOTAL KELOMPOK
        // =============================================

        html += `

            <tr class="row-subtotal">

                <td colspan="3" class="text-end">

                    TOTAL ${namaKelompok}

                </td>

                <td class="text-end">

                    ${formatRupiah(kelompok.total || 0)}

                </td>

            </tr>

        `;

        return html;

    }


    // =================================================
    // 15. RENDER SELURUH TABEL
    // =================================================

    function renderTabel(data) {

        if (!tbody) return;

        tbody.innerHTML = "";

        nomorBaris = 0;

        if (!Array.isArray(data) || data.length === 0) {

            tampilkanEmpty(
                "Tidak ada data Neraca untuk tanggal dan pencarian tersebut."
            );

            return;

        }


        let html = "";

        data.forEach(kelompok => {

            html += renderKelompok(kelompok);

        });

        tbody.innerHTML = html;


        // =============================================
        // TOTAL ASET DITAMPILKAN PADA FOOTER
        // =============================================

        if (el("totalNeraca")) {

            el("totalNeraca").textContent =
                formatRupiah(
                    summaryNeraca.total_aset || 0
                );

        }


        sembunyikanLoading();

        if (empty) empty.style.display = "none";

        if (list) list.style.display = "block";

    }


    // =================================================
    // 16. LOAD DATA API
    // =================================================

    async function loadNeraca() {

        const tanggal = filterTanggal?.value;

        const pencarian = filterSearch?.value.trim() || "";


        if (!tanggal) {

            alert("Silakan pilih tanggal Neraca terlebih dahulu.");

            filterTanggal?.focus();

            return;

        }


        tanggalAktif = tanggal;

        tampilkanLoading();


        try {

            const params = new URLSearchParams({

                tanggal: tanggal,

                pencarian: pencarian

            });


            const response = await fetch(
                `${API_NERACA}?${params.toString()}`,
                {
                    method: "GET",
                    headers: {
                        "Accept": "application/json"
                    },
                    credentials: "same-origin"
                }
            );


            let result;

            try {

                result = await response.json();

            } catch (error) {

                throw new Error(
                    "Server tidak mengembalikan JSON yang valid."
                );

            }


            if (!response.ok || !result.success) {

                throw new Error(
                    result.message || "Gagal mengambil data Neraca."
                );

            }


            // =========================================
            // SIMPAN DATA
            // =========================================

            dataNeraca = Array.isArray(result.data)
                ? result.data
                : [];

            summaryNeraca = result.summary || {};


            // =========================================
            // UPDATE INFORMASI
            // =========================================

            updateInformasi(result);

            updateSummary(summaryNeraca);


            // =========================================
            // RENDER TABEL
            // =========================================

            renderTabel(dataNeraca);


        } catch (error) {

            console.error(
                "Error Neraca:",
                error
            );

            tampilkanEmpty(
                error.message || "Terjadi kesalahan saat mengambil data."
            );

            if (typeof Swal !== "undefined") {

                Swal.fire({
                    icon: "error",
                    title: "Gagal Memuat Neraca",
                    text: error.message
                });

            } else {

                alert(error.message);

            }

        }

    }


    // =================================================
    // 17. TOGGLE NODE
    // =================================================

    function toggleNode(nodeId, buka = null) {

        const tombol = document.querySelector(
            `[data-toggle-coa="${CSS.escape(nodeId)}"]`
        );

        if (!tombol) return;


        const sedangBuka =
            tombol.getAttribute("aria-expanded") === "true";

        const bukaSekarang = buka === null
            ? !sedangBuka
            : buka;


        tombol.setAttribute(
            "aria-expanded",
            String(bukaSekarang)
        );

        tombol.title = bukaSekarang
            ? "Tutup rincian"
            : "Buka rincian";


        const icon = tombol.querySelector("i");

        if (icon) {

            icon.className = bukaSekarang
                ? "fas fa-minus"
                : "fas fa-plus";

        }


        // =============================================
        // SEMBUNYIKAN / TAMPILKAN TURUNAN
        // =============================================

        function aturTurunan(parentId, tampilkan) {

            const anak = tbody.querySelectorAll(
                `[data-parent-coa="${CSS.escape(parentId)}"]`
            );

            anak.forEach(row => {

                row.style.display = tampilkan ? "" : "none";

                if (!tampilkan) {

                    const childId = row.getAttribute(
                        "data-coa-id"
                    );

                    const childButton = tbody.querySelector(
                        `[data-toggle-coa="${CSS.escape(childId)}"]`
                    );

                    if (childButton) {

                        childButton.setAttribute(
                            "aria-expanded",
                            "false"
                        );

                        childButton.title = "Buka rincian";

                        const childIcon = childButton.querySelector("i");

                        if (childIcon) {

                            childIcon.className = "fas fa-plus";

                        }

                    }

                    aturTurunan(childId, false);

                }

            });

        }


        aturTurunan(nodeId, bukaSekarang);

    }


    // =================================================
    // 18. EVENT TOGGLE
    // =================================================

    if (tbody) {

        tbody.addEventListener("click", function (event) {

            const tombol = event.target.closest(
                "[data-toggle-coa]"
            );

            if (!tombol) return;

            const nodeId = tombol.getAttribute(
                "data-toggle-coa"
            );

            toggleNode(nodeId);

        });

    }


    // =================================================
    // 19. BUKA SEMUA
    // =================================================

    function bukaSemua() {

        if (!tbody) return;

        const tombol = tbody.querySelectorAll(
            "[data-toggle-coa]"
        );

        tombol.forEach(button => {

            const nodeId = button.getAttribute(
                "data-toggle-coa"
            );

            toggleNode(nodeId, true);

        });

    }


    // =================================================
    // 20. TUTUP SEMUA
    // =================================================

    function tutupSemua() {

        if (!tbody) return;

        const tombol = tbody.querySelectorAll(
            "[data-toggle-coa]"
        );

        tombol.forEach(button => {

            const nodeId = button.getAttribute(
                "data-toggle-coa"
            );

            toggleNode(nodeId, false);

        });

    }


    // =================================================
    // 21. RESET
    // =================================================

    function resetNeraca() {

        if (filterTanggal) {

            filterTanggal.value = tanggalHariIni();

        }

        if (filterSearch) {

            filterSearch.value = "";

        }


        dataNeraca = [];

        summaryNeraca = {};

        tanggalAktif = null;


        if (tbody) {

            tbody.innerHTML = "";

        }


        if (el("infoTanggalNeraca")) {

            el("infoTanggalNeraca").textContent = "-";

        }

        if (el("infoJumlahRekeningNeraca")) {

            el("infoJumlahRekeningNeraca").textContent = "0";

        }

        if (el("footerJumlahRekeningNeraca")) {

            el("footerJumlahRekeningNeraca").textContent = "0";

        }


        updateSummary({});


        if (el("totalNeraca")) {

            el("totalNeraca").textContent = "0,00";

        }


        if (empty) {

            empty.style.display = "flex";

            empty.innerHTML = `
                <i class="fas fa-balance-scale"></i>
                <p>
                    Silakan pilih tanggal laporan,
                    kemudian klik Tampilkan.
                </p>
            `;

        }

        if (list) list.style.display = "none";

        sembunyikanLoading();

    }


    // =================================================
    // 22. CETAK
    // =================================================

    function cetakNeraca() {

        if (!dataNeraca.length) {

            alert("Tidak ada data Neraca untuk dicetak.");

            return;

        }


        // Buka semua hierarki agar seluruh rekening tercetak
        bukaSemua();

        window.print();

    }


    // =================================================
    // 23. EXPORT CSV
    // =================================================

    function exportNeraca() {

        if (!dataNeraca.length) {

            alert("Tidak ada data Neraca untuk diexport.");

            return;

        }


        const rows = [];

        rows.push([
            "LAPORAN NERACA"
        ]);

        rows.push([
            "Tanggal",
            formatTanggal(tanggalAktif)
        ]);

        rows.push([]);

        rows.push([
            "No",
            "Kode Rekening",
            "Nama Rekening",
            "Saldo"
        ]);


        let no = 0;


        function tambahNode(node, depth = 0) {

            const indent = " ".repeat(depth * 4);

            const isLeaf = !(
                Array.isArray(node.children) &&
                node.children.length
            );

            rows.push([

                isLeaf ? ++no : "",

                node.kode_coa || "",

                indent + (node.nama_coa || ""),

                Number(node.saldo || 0)

            ]);


            if (Array.isArray(node.children)) {

                node.children.forEach(child => {

                    tambahNode(
                        child,
                        depth + 1
                    );

                });

            }

        }


        dataNeraca.forEach(kelompok => {

            rows.push([]);

            rows.push([
                kelompok.nama_kelompok
            ]);

            (kelompok.data || []).forEach(node => {

                tambahNode(node);

            });

            rows.push([

                "",

                "",

                `TOTAL ${kelompok.nama_kelompok}`,

                Number(kelompok.total || 0)

            ]);

        });


        rows.push([]);

        rows.push([
            "RINGKASAN NERACA"
        ]);

        rows.push([
            "Total Aset",
            Number(summaryNeraca.total_aset || 0)
        ]);

        rows.push([
            "Total Kewajiban",
            Number(summaryNeraca.total_kewajiban || 0)
        ]);

        rows.push([
            "Total Ekuitas",
            Number(summaryNeraca.total_ekuitas || 0)
        ]);

        rows.push([
            "Total Kewajiban + Ekuitas",
            Number(summaryNeraca.total_kewajiban_ekuitas || 0)
        ]);

        rows.push([
            "Selisih Neraca",
            Number(summaryNeraca.selisih || 0)
        ]);

        rows.push([
            "Status",
            summaryNeraca.status || "-"
        ]);


        // =============================================
        // BUAT CSV
        // =============================================

        const csv = rows.map(row => {

            return row.map(value => {

                const text = String(value ?? "");

                return `"${text.replace(/"/g, '""')}"`;

            }).join(";");

        }).join("\r\n");


        const blob = new Blob(
            ["\uFEFF" + csv],
            {
                type: "text/csv;charset=utf-8;"
            }
        );


        const url = URL.createObjectURL(blob);

        const link = document.createElement("a");

        link.href = url;

        link.download =
            `Laporan_Neraca_${tanggalAktif || "data"}.csv`;

        document.body.appendChild(link);

        link.click();

        document.body.removeChild(link);

        URL.revokeObjectURL(url);

    }


    // =================================================
    // 24. EVENT BUTTON
    // =================================================

    if (btnTampilkan) {

        btnTampilkan.addEventListener(
            "click",
            loadNeraca
        );

    }


    if (btnReset) {

        btnReset.addEventListener(
            "click",
            resetNeraca
        );

    }


    if (btnBukaSemua) {

        btnBukaSemua.addEventListener(
            "click",
            bukaSemua
        );

    }


    if (btnTutupSemua) {

        btnTutupSemua.addEventListener(
            "click",
            tutupSemua
        );

    }


    if (btnCetak) {

        btnCetak.addEventListener(
            "click",
            cetakNeraca
        );

    }


    if (btnExport) {

        btnExport.addEventListener(
            "click",
            exportNeraca
        );

    }


    // =================================================
    // 25. ENTER PADA PENCARIAN
    // =================================================

    if (filterSearch) {

        filterSearch.addEventListener(
            "keydown",
            function (event) {

                if (event.key === "Enter") {

                    event.preventDefault();

                    loadNeraca();

                }

            }
        );

    }


    // =================================================
    // 26. DEFAULT TANGGAL
    //
    // Tidak otomatis memanggil API.
    // Data hanya muncul setelah klik Tampilkan.
    // =================================================

    if (filterTanggal && !filterTanggal.value) {

        filterTanggal.value = tanggalHariIni();

    }


    // =================================================
    // 27. KONDISI AWAL
    // =================================================

    resetNeraca();

    if (filterTanggal) {

        filterTanggal.value = tanggalHariIni();

    }

});
