/* =====================================================================
   STOK RUANGAN & BHP (FLOOR STOCK) — UI PREVIEW CONTROLLER
   ===================================================================== */
(function () {
    "use strict";

    const DEFAULT_ITEMS_ANGGREK = [
        { kode: "BHP-001", nama: "Handscoon Non-Steril (M)", kategori: "APD", satuan: "Box", stok: 3, min: 5 },
        { kode: "BHP-002", nama: "Handscoon Steril (7.5)", kategori: "APD", satuan: "Pasang", stok: 24, min: 15 },
        { kode: "BHP-003", nama: "Nurse Cap", kategori: "APD", satuan: "Box", stok: 1, min: 3 },
        { kode: "BHP-004", nama: "Masker Bedah 3-Ply", kategori: "APD", satuan: "Box", stok: 8, min: 4 },
        { kode: "BHP-005", nama: "Handrub Antiseptik 500ml", kategori: "Umum", satuan: "Botol", stok: 6, min: 4 },
        { kode: "BHP-006", nama: "Alcohol Swab", kategori: "Injeksi & Infus", satuan: "Box", stok: 10, min: 5 },
        { kode: "BHP-007", nama: "Spuit 3cc", kategori: "Injeksi & Infus", satuan: "Pcs", stok: 45, min: 25 },
        { kode: "BHP-008", nama: "Spuit 5cc", kategori: "Injeksi & Infus", satuan: "Pcs", stok: 30, min: 20 },
        { kode: "BHP-009", nama: "Kasa Steril", kategori: "Perawatan Luka", satuan: "Pouch", stok: 25, min: 15 },
        { kode: "BHP-010", nama: "Infus Set Macro", kategori: "Injeksi & Infus", satuan: "Pcs", stok: 18, min: 10 },
        { kode: "BHP-011", nama: "IV Catheter 22G", kategori: "Injeksi & Infus", satuan: "Pcs", stok: 16, min: 12 },
        { kode: "BHP-012", nama: "Plester Hypafix", kategori: "Perawatan Luka", satuan: "Roll", stok: 5, min: 3 }
    ];

    const ROOM_STOCKS = {
        Anggrek: JSON.parse(JSON.stringify(DEFAULT_ITEMS_ANGGREK)),
        Melati: [
            { kode: "BHP-001", nama: "Handscoon Non-Steril (M)", kategori: "APD", satuan: "Box", stok: 7, min: 5 },
            { kode: "BHP-004", nama: "Masker Bedah 3-Ply", kategori: "APD", satuan: "Box", stok: 2, min: 4 },
            { kode: "BHP-007", nama: "Spuit 3cc", kategori: "Injeksi & Infus", satuan: "Pcs", stok: 38, min: 20 },
            { kode: "BHP-009", nama: "Kasa Steril", kategori: "Perawatan Luka", satuan: "Pouch", stok: 19, min: 10 }
        ],
        Mawar: [
            { kode: "BHP-001", nama: "Handscoon Non-Steril (M)", kategori: "APD", satuan: "Box", stok: 6, min: 5 },
            { kode: "BHP-005", nama: "Handrub Antiseptik 500ml", kategori: "Umum", satuan: "Botol", stok: 8, min: 4 },
            { kode: "BHP-010", nama: "Infus Set Macro", kategori: "Injeksi & Infus", satuan: "Pcs", stok: 14, min: 10 }
        ],
        ICU: [
            { kode: "BHP-002", nama: "Handscoon Steril (7.5)", kategori: "APD", satuan: "Pasang", stok: 12, min: 15 },
            { kode: "BHP-007", nama: "Spuit 3cc", kategori: "Injeksi & Infus", satuan: "Pcs", stok: 60, min: 30 },
            { kode: "BHP-011", nama: "IV Catheter 22G", kategori: "Injeksi & Infus", satuan: "Pcs", stok: 22, min: 12 }
        ]
    };

    const state = {
        ruangan: "Anggrek",
        pemakaianLogs: [
            {
                waktu: "29 Des 2026 08:15",
                shift: "Shift Pagi",
                no: "USE-261229-01",
                nama: "Handscoon Non-Steril (M)",
                qty: "2 Box",
                petugas: "Ns. Sari Dewi",
                ket: "Pemakaian rutin visite & tindakan keperawatan pagi"
            },
            {
                waktu: "29 Des 2026 09:40",
                shift: "Shift Pagi",
                no: "USE-261229-02",
                nama: "Spuit 3cc",
                qty: "5 Pcs",
                petugas: "Ns. Budi",
                ket: "Pemberian terapi injeksi pasien kamar 1 & 2"
            }
        ],
        amprahLogs: [
            {
                no: "AMP-261228-001",
                tanggal: "28 Des 2026 15:20",
                ruangan: "Anggrek",
                items: "Handscoon Non-Steril (M) (5 Box), Nurse Cap (4 Box)",
                prioritas: "Urgent",
                status: "Menunggu Gudang"
            },
            {
                no: "AMP-261227-004",
                tanggal: "27 Des 2026 10:05",
                ruangan: "Anggrek",
                items: "Alcohol Swab (6 Box), Infus Set Macro (20 Pcs)",
                prioritas: "Rutin",
                status: "Disiapkan Farmasi"
            }
        ]
    };

    function el(id) {
        return document.getElementById(id);
    }

    function esc(str) {
        if (str === null || str === undefined) return "";
        return String(str)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function showToast(msg, isError) {
        const toast = el("srToast");
        if (!toast) return;
        toast.textContent = msg;
        toast.className = "sr-toast" + (isError ? " is-error" : "");
        toast.style.display = "block";
        clearTimeout(toast._timer);
        toast._timer = setTimeout(() => {
            toast.style.display = "none";
        }, 3200);
    }

    function getCurrentStockList() {
        return ROOM_STOCKS[state.ruangan] || [];
    }

    function getItemStatus(item) {
        if (item.stok <= 0) return "HABIS";
        if (item.stok < item.min) return "MENIPIS";
        return "AMAN";
    }

    function renderSummary() {
        const items = getCurrentStockList();
        const amanList = items.filter((x) => getItemStatus(x) === "AMAN");
        const lowList = items.filter((x) => getItemStatus(x) !== "AMAN");

        if (el("srKpiTotal")) el("srKpiTotal").textContent = items.length + " Item";
        if (el("srKpiAman")) el("srKpiAman").textContent = String(amanList.length);
        if (el("srKpiMenipis")) el("srKpiMenipis").textContent = String(lowList.length);
        if (el("srKpiAmprah")) el("srKpiAmprah").textContent = String(state.amprahLogs.length);

        if (el("badgeTabStok")) el("badgeTabStok").textContent = String(items.length);
        if (el("badgeTabPemakaian")) el("badgeTabPemakaian").textContent = String(state.pemakaianLogs.length);
        if (el("badgeTabAmprah")) el("badgeTabAmprah").textContent = String(state.amprahLogs.length);

        const banner = el("srAlertBanner");
        const alertText = el("srAlertText");
        if (banner && alertText) {
            if (lowList.length) {
                const names = lowList.map((x) => esc(x.nama)).join(" &amp; ");
                alertText.innerHTML =
                    "<strong>Peringatan Stok Minimum:</strong> " +
                    lowList.length + " item di Ruangan " + esc(state.ruangan) +
                    " berada di bawah stok minimum: " + names + ".";
                banner.style.display = "flex";
            } else {
                banner.style.display = "none";
            }
        }
    }

    function renderStokTable() {
        const tbody = el("srStokBody");
        if (!tbody) return;

        const q = (el("srSearchInput") ? el("srSearchInput").value : "").trim().toLowerCase();
        const kat = el("srFilterKategori") ? el("srFilterKategori").value : "";
        const stFilter = el("srFilterStatus") ? el("srFilterStatus").value : "";

        const filtered = getCurrentStockList().filter((item) => {
            const st = getItemStatus(item);
            if (q && !(item.kode.toLowerCase().includes(q) || item.nama.toLowerCase().includes(q))) {
                return false;
            }
            if (kat && item.kategori !== kat) {
                return false;
            }
            if (stFilter) {
                if (stFilter === "MENIPIS" && st === "AMAN") return false;
                if (stFilter === "AMAN" && st !== "AMAN") return false;
                if (stFilter === "HABIS" && st !== "HABIS") return false;
            }
            return true;
        });

        if (!filtered.length) {
            tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:24px;color:#64748b;">Tidak ada item BHP yang sesuai filter.</td></tr>';
            return;
        }

        tbody.innerHTML = filtered.map((item) => {
            const st = getItemStatus(item);
            const numCls = st === "HABIS" ? "is-empty" : (st === "MENIPIS" ? "is-low" : "");
            const pillCls = st === "HABIS" ? "sr-pill-habis" : (st === "MENIPIS" ? "sr-pill-menipis" : "sr-pill-aman");
            const pillLabel = st === "HABIS" ? "Habis" : (st === "MENIPIS" ? "Menipis" : "Aman");

            return (
                "<tr>" +
                    '<td><span class="sr-code">' + esc(item.kode) + "</span></td>" +
                    '<td><span class="sr-item-name">' + esc(item.nama) + "</span></td>" +
                    "<td>" + esc(item.kategori) + "</td>" +
                    "<td>" + esc(item.satuan) + "</td>" +
                    '<td class="center"><span class="sr-stock-num ' + numCls + '">' + item.stok + "</span></td>" +
                    '<td class="center">' + item.min + "</td>" +
                    '<td class="center"><span class="sr-status-pill ' + pillCls + '">' + pillLabel + "</span></td>" +
                    '<td class="center">' +
                        '<div class="sr-aksi-row">' +
                            '<button type="button" class="sr-btn-xs sr-btn-emerald-outline" data-action="pakai" data-kode="' + esc(item.kode) + '">Pakai</button>' +
                            '<button type="button" class="sr-btn-xs sr-btn-blue-outline" data-action="amprah" data-kode="' + esc(item.kode) + '">Amprah</button>' +
                        "</div>" +
                    "</td>" +
                "</tr>"
            );
        }).join("");
    }

    function renderPemakaianTable() {
        const tbody = el("srPemakaianBody");
        if (!tbody) return;
        tbody.innerHTML = state.pemakaianLogs.map((log) => (
            "<tr>" +
                "<td><strong>" + esc(log.waktu) + '</strong><div style="font-size:11px;color:#64748b;">' + esc(log.shift) + "</div></td>" +
                '<td><span class="sr-code">' + esc(log.no) + "</span></td>" +
                '<td><span class="sr-item-name">' + esc(log.nama) + "</span></td>" +
                '<td class="center"><strong>' + esc(log.qty) + "</strong></td>" +
                "<td>" + esc(log.petugas) + "</td>" +
                "<td>" + esc(log.ket) + "</td>" +
            "</tr>"
        )).join("");
    }

    function renderAmprahTable() {
        const tbody = el("srAmprahBody");
        if (!tbody) return;
        tbody.innerHTML = state.amprahLogs.map((log) => {
            const prioCls = log.prioritas === "Urgent" ? "sr-pill-menipis" : "sr-pill-aman";
            return (
                "<tr>" +
                    '<td><span class="sr-code">' + esc(log.no) + "</span></td>" +
                    "<td>" + esc(log.tanggal) + "</td>" +
                    "<td><strong>" + esc(log.ruangan) + "</strong></td>" +
                    "<td>" + esc(log.items) + "</td>" +
                    '<td class="center"><span class="sr-status-pill ' + prioCls + '">' + esc(log.prioritas) + "</span></td>" +
                    '<td class="center"><span class="sr-status-pill sr-pill-blue">' + esc(log.status) + "</span></td>" +
                "</tr>"
            );
        }).join("");
    }

    function switchTab(tabId) {
        document.querySelectorAll(".sr-tab-btn").forEach((b) => {
            b.classList.toggle("is-active", b.getAttribute("data-tab") === tabId);
        });
        document.querySelectorAll(".sr-tab-pane").forEach((p) => {
            p.classList.toggle("is-active", p.id === tabId);
        });
    }

    function openPemakaianModal(preKode) {
        const items = getCurrentStockList();
        const select = el("mdlPemakaianItem");
        if (el("mdlPemakaianRuangan")) el("mdlPemakaianRuangan").textContent = state.ruangan;
        if (select) {
            select.innerHTML = items.map((x) => (
                '<option value="' + esc(x.kode) + '">' + esc(x.kode + " - " + x.nama + " (Sisa: " + x.stok + " " + x.satuan + ")") + "</option>"
            )).join("");
            if (preKode) select.value = preKode;
        }
        syncPemakaianStockInfo();
        if (el("mdlPemakaianQty")) el("mdlPemakaianQty").value = "1";
        if (el("mdlPemakaianKet")) el("mdlPemakaianKet").value = "";
        el("modalSrPemakaian").style.display = "flex";
    }

    function syncPemakaianStockInfo() {
        const select = el("mdlPemakaianItem");
        const info = el("mdlPemakaianStokInfo");
        if (!select || !info) return;
        const found = getCurrentStockList().find((x) => x.kode === select.value);
        info.value = found ? (found.stok + " " + found.satuan) : "-";
    }

    function addAmprahRow(preKode, preQty) {
        const wrap = el("mdlAmprahRows");
        if (!wrap) return;
        const items = getCurrentStockList();
        const row = document.createElement("div");
        row.className = "sr-amprah-row";
        const options = items.map((x) => (
            '<option value="' + esc(x.kode) + '"' + (preKode === x.kode ? " selected" : "") + ">" +
            esc(x.nama + " (Stok: " + x.stok + " / Min: " + x.min + " " + x.satuan + ")") +
            "</option>"
        )).join("");

        row.innerHTML =
            '<select class="sr-control sr-amprah-item">' + options + "</select>" +
            '<input type="number" class="sr-control sr-amprah-qty" min="1" value="' + (preQty || 5) + '">' +
            '<button type="button" class="sr-btn-xs sr-btn-ghost sr-amprah-del" title="Hapus baris">✕</button>';

        row.querySelector(".sr-amprah-del").addEventListener("click", function () {
            if (wrap.children.length > 1) row.remove();
        });
        wrap.appendChild(row);
    }

    function openAmprahModal(modeOrKode) {
        if (el("mdlAmprahRuangan")) el("mdlAmprahRuangan").value = state.ruangan;
        if (el("mdlAmprahCatatan")) el("mdlAmprahCatatan").value = "";
        const wrap = el("mdlAmprahRows");
        if (wrap) wrap.innerHTML = "";

        if (modeOrKode === "LOW_STOCK") {
            const lows = getCurrentStockList().filter((x) => getItemStatus(x) !== "AMAN");
            if (lows.length) {
                lows.forEach((x) => addAmprahRow(x.kode, Math.max(2, x.min * 2 - x.stok)));
                if (el("mdlAmprahPrioritas")) el("mdlAmprahPrioritas").value = "Urgent";
            } else {
                addAmprahRow(null, 5);
            }
        } else if (modeOrKode) {
            const found = getCurrentStockList().find((x) => x.kode === modeOrKode);
            const qty = found ? Math.max(2, found.min * 2 - found.stok) : 5;
            addAmprahRow(modeOrKode, qty);
        } else {
            addAmprahRow(null, 5);
        }

        el("modalSrAmprah").style.display = "flex";
    }

    function renderAll() {
        renderSummary();
        renderStokTable();
        renderPemakaianTable();
        renderAmprahTable();
    }

    function bindEvents() {
        const roomSel = el("srRuanganSelect");
        if (roomSel) {
            roomSel.addEventListener("change", function () {
                state.ruangan = roomSel.value || "Anggrek";
                renderAll();
            });
        }

        document.querySelectorAll(".sr-tab-btn").forEach((btn) => {
            btn.addEventListener("click", function () {
                switchTab(btn.getAttribute("data-tab"));
            });
        });

        document.querySelectorAll(".sr-kpi-card[data-filter-status]").forEach((card) => {
            card.addEventListener("click", function () {
                switchTab("tabStok");
                if (el("srFilterStatus")) {
                    el("srFilterStatus").value = card.getAttribute("data-filter-status") || "";
                }
                renderStokTable();
            });
        });

        const amprahKpiCard = el("srKpiAmprahCard");
        if (amprahKpiCard) {
            amprahKpiCard.addEventListener("click", function () {
                switchTab("tabAmprah");
            });
        }

        if (el("srSearchInput")) el("srSearchInput").addEventListener("input", renderStokTable);
        if (el("srFilterKategori")) el("srFilterKategori").addEventListener("change", renderStokTable);
        if (el("srFilterStatus")) el("srFilterStatus").addEventListener("change", renderStokTable);

        const stokBody = el("srStokBody");
        if (stokBody) {
            stokBody.addEventListener("click", function (e) {
                const btn = e.target.closest("button[data-action]");
                if (!btn) return;
                const action = btn.getAttribute("data-action");
                const kode = btn.getAttribute("data-kode");
                if (action === "pakai") openPemakaianModal(kode);
                if (action === "amprah") openAmprahModal(kode);
            });
        }

        if (el("btnSrOpenPemakaian")) el("btnSrOpenPemakaian").addEventListener("click", () => openPemakaianModal(null));
        if (el("btnSrOpenAmprah")) el("btnSrOpenAmprah").addEventListener("click", () => openAmprahModal(null));
        if (el("btnSrAmprahLow")) el("btnSrAmprahLow").addEventListener("click", () => openAmprahModal("LOW_STOCK"));
        if (el("mdlPemakaianItem")) el("mdlPemakaianItem").addEventListener("change", syncPemakaianStockInfo);
        if (el("btnMdlAddAmprahRow")) el("btnMdlAddAmprahRow").addEventListener("click", () => addAmprahRow(null, 5));

        if (el("btnMdlPemakaianSubmit")) {
            el("btnMdlPemakaianSubmit").addEventListener("click", function () {
                const kode = el("mdlPemakaianItem").value;
                const qty = Math.max(1, Number(el("mdlPemakaianQty").value || 1));
                const item = getCurrentStockList().find((x) => x.kode === kode);
                if (!item) return;
                if (qty > item.stok) {
                    showToast("Jumlah pemakaian melebihi stok tersedia.", true);
                    return;
                }
                item.stok -= qty;
                const now = new Date();
                const jam = String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
                state.pemakaianLogs.unshift({
                    waktu: "Hari Ini " + jam,
                    shift: el("mdlPemakaianShift").value,
                    no: "USE-261229-0" + (state.pemakaianLogs.length + 1),
                    nama: item.nama,
                    qty: qty + " " + item.satuan,
                    petugas: el("mdlPemakaianPetugas").value || "Perawat",
                    ket: el("mdlPemakaianKet").value.trim() || "Pemakaian shift ruangan"
                });
                el("modalSrPemakaian").style.display = "none";
                renderAll();
                showToast("Pemakaian " + item.nama + " (" + qty + " " + item.satuan + ") dicatat (UI Preview).");
            });
        }

        if (el("btnMdlAmprahSubmit")) {
            el("btnMdlAmprahSubmit").addEventListener("click", function () {
                const rows = Array.from(document.querySelectorAll("#mdlAmprahRows .sr-amprah-row"));
                const summary = [];
                rows.forEach((r) => {
                    const kode = r.querySelector(".sr-amprah-item").value;
                    const qty = Math.max(1, Number(r.querySelector(".sr-amprah-qty").value || 1));
                    const found = getCurrentStockList().find((x) => x.kode === kode);
                    if (found) summary.push(found.nama + " (" + qty + " " + found.satuan + ")");
                });
                if (!summary.length) return;
                const now = new Date();
                const jam = String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
                state.amprahLogs.unshift({
                    no: "AMP-261229-00" + (state.amprahLogs.length + 1),
                    tanggal: "Hari Ini " + jam,
                    ruangan: state.ruangan,
                    items: summary.join(", "),
                    prioritas: el("mdlAmprahPrioritas").value || "Rutin",
                    status: "Menunggu Gudang"
                });
                el("modalSrAmprah").style.display = "none";
                renderAll();
                switchTab("tabAmprah");
                showToast("Permintaan Amprah berhasil dibuat (UI Preview).");
            });
        }

        document.querySelectorAll("[data-close-modal]").forEach((btn) => {
            btn.addEventListener("click", function () {
                const target = el(btn.getAttribute("data-close-modal"));
                if (target) target.style.display = "none";
            });
        });
    }

    document.addEventListener("DOMContentLoaded", function () {
        bindEvents();
        renderAll();
    });
})();
