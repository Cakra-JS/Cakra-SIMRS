/* ============================================================
   ODONTOGRAM INTERAKTIF KLINIK GIGI (FDI)
============================================================ */
(function () {
    const ARCH_CONFIG = {
        DEWASA: {
            upperLeft: ["18", "17", "16", "15", "14", "13", "12", "11"],
            upperRight: ["21", "22", "23", "24", "25", "26", "27", "28"],
            lowerLeft: ["48", "47", "46", "45", "44", "43", "42", "41"],
            lowerRight: ["31", "32", "33", "34", "35", "36", "37", "38"],
        },
        ANAK: {
            upperLeft: ["55", "54", "53", "52", "51"],
            upperRight: ["61", "62", "63", "64", "65"],
            lowerLeft: ["85", "84", "83", "82", "81"],
            lowerRight: ["71", "72", "73", "74", "75"],
        },
        CAMPURAN: {
            upperLeft: ["16", "55", "54", "53", "12", "11"],
            upperRight: ["21", "22", "63", "64", "65", "26"],
            lowerLeft: ["46", "85", "84", "83", "42", "41"],
            lowerRight: ["31", "32", "73", "74", "75", "36"],
        },
    };

    const DENTAL_CODES = [
        { kode: "sou", nama: "Normal / Baik", kat: "Kondisi & Kelainan", icd10: "", icd10Nama: "", icd9: "", icd9Nama: "" },
        { kode: "car", nama: "Karies", kat: "Kondisi & Kelainan", icd10: "K02.9", icd10Nama: "Dental caries, unspecified", icd9: "", icd9Nama: "" },
        { kode: "rrx", nama: "Sisa Akar", kat: "Kondisi & Kelainan", icd10: "K08.3", icd10Nama: "Retained dental root", icd9: "", icd9Nama: "" },
        { kode: "mis", nama: "Gigi Hilang", kat: "Kondisi & Kelainan", icd10: "K08.1", icd10Nama: "Loss of teeth", icd9: "", icd9Nama: "" },
        { kode: "cfr", nama: "Fraktur Mahkota", kat: "Kondisi & Kelainan", icd10: "S02.5", icd10Nama: "Fracture of tooth", icd9: "", icd9Nama: "" },
        { kode: "nvt", nama: "Gigi Non-Vital / Nekrosis", kat: "Kondisi & Kelainan", icd10: "K04.1", icd10Nama: "Necrosis of pulp", icd9: "", icd9Nama: "" },
        { kode: "abs", nama: "Abses Periapikal", kat: "Kondisi & Kelainan", icd10: "K04.7", icd10Nama: "Periapical abscess", icd9: "", icd9Nama: "" },
        { kode: "une", nama: "Belum Erupsi", kat: "Kondisi & Kelainan", icd10: "K00.6", icd10Nama: "Disturbances in tooth eruption", icd9: "", icd9Nama: "" },
        { kode: "pre", nama: "Erupsi Sebagian", kat: "Kondisi & Kelainan", icd10: "K00.6", icd10Nama: "Partial tooth eruption", icd9: "", icd9Nama: "" },
        { kode: "imo", nama: "Gigi Impaksi", kat: "Kondisi & Kelainan", icd10: "K01.1", icd10Nama: "Impacted teeth", icd9: "", icd9Nama: "" },
        { kode: "amf", nama: "Tambalan Amalgam", kat: "Restorasi", icd10: "K02.9", icd10Nama: "Karies / Restorasi", icd9: "23.2", icd9Nama: "Restoration of tooth by filling" },
        { kode: "ccf", nama: "Tambalan Komposit", kat: "Restorasi", icd10: "K02.9", icd10Nama: "Karies / Restorasi", icd9: "23.2", icd9Nama: "Restoration of tooth by filling" },
        { kode: "gif", nama: "Tambalan Glass Ionomer (GIC)", kat: "Restorasi", icd10: "K02.9", icd10Nama: "Karies / Restorasi", icd9: "23.2", icd9Nama: "Restoration of tooth by filling" },
        { kode: "fis", nama: "Pit & Fissure Sealant", kat: "Restorasi", icd10: "Z29.8", icd10Nama: "Preventive dental care", icd9: "23.2", icd9Nama: "Sealant / Restorasi" },
        { kode: "inl", nama: "Inlay / Onlay", kat: "Restorasi", icd10: "K02.9", icd10Nama: "Restorasi Inlay", icd9: "23.3", icd9Nama: "Restoration of tooth by inlay" },
        { kode: "fmc", nama: "Mahkota Penuh (Crown)", kat: "Prostetik", icd10: "K08.1", icd10Nama: "Prostetik mahkota", icd9: "23.41", icd9Nama: "Application of crown" },
        { kode: "poc", nama: "Mahkota Porselen / Bridge", kat: "Prostetik", icd10: "K08.1", icd10Nama: "Prostetik jembatan", icd9: "23.42", icd9Nama: "Insertion of fixed bridge" },
        { kode: "prd", nama: "Gigi Tiruan Sebagian (GTSL)", kat: "Prostetik", icd10: "K08.1", icd10Nama: "Kehilangan gigi sebagian", icd9: "23.49", icd9Nama: "Other dental restoration" },
        { kode: "ext", nama: "Pencabutan Gigi", kat: "Tindakan", icd10: "K08.3", icd10Nama: "Indikasi ekstraksi", icd9: "23.09", icd9Nama: "Pencabutan gigi lainnya" },
        { kode: "rct", nama: "Perawatan Saluran Akar (PSA)", kat: "Tindakan", icd10: "K04.1", icd10Nama: "Nekrosis pulpa / Pulpitis", icd9: "23.70", icd9Nama: "Root canal, not otherwise specified" },
        { kode: "sca", nama: "Scaling / Karang Gigi", kat: "Tindakan", icd10: "K05.1", icd10Nama: "Chronic gingivitis", icd9: "96.54", icd9Nama: "Dental scaling, polishing" },
        { kode: "inc", nama: "Insisi & Drainase Abses", kat: "Tindakan", icd10: "K04.7", icd10Nama: "Abses periapikal", icd9: "24.0", icd9Nama: "Incision of gum or alveolar bone" },
    ];

    const state = {
        kunjunganId: null,
        pasienId: null,
        mode: "DEWASA",
        activeStatus: "KONDISI AWAL",
        activeCat: "SEMUA",
        searchQuery: "",
        trxFilter: "SEMUA",
        selected: new Map(), // key: gigiNo -> Set(surfaces or "-")
        entries: [],
        logs: [],
        isLocked: false,
        previousVisit: null,
        initializedEvents: false,
    };

    function statusClassSuffix(st) {
        if (st === "RENCANA") return "rencana";
        if (st === "SELESAI") return "selesai";
        return "awal";
    }

    function updateSelectedLabel() {
        const el = document.getElementById("odontoSelectedLabel");
        if (!el) return;
        if (state.selected.size === 0) {
            el.textContent = "Belum ada gigi dipilih";
            return;
        }
        const parts = [];
        state.selected.forEach((surfs, gigi) => {
            if (surfs.has("-")) {
                parts.push(gigi);
            } else {
                parts.push(`${gigi}(${Array.from(surfs).join(",")})`);
            }
        });
        el.textContent = parts.join(", ");
    }

    function toggleToothSelection(gigiNo, surface) {
        if (state.isLocked) {
            Swal.fire("Terkunci", "Odontogram sudah dikunci. Klik Buka Kunci untuk mengubah.", "info");
            return;
        }
        const surf = surface || "-";
        let set = state.selected.get(gigiNo);
        if (!set) {
            set = new Set([surf]);
            state.selected.set(gigiNo, set);
        } else if (surf === "-") {
            if (set.has("-") && set.size === 1) {
                state.selected.delete(gigiNo);
            } else {
                state.selected.set(gigiNo, new Set(["-"]));
            }
        } else {
            set.delete("-");
            if (set.has(surf)) {
                set.delete(surf);
                if (set.size === 0) state.selected.delete(gigiNo);
            } else {
                set.add(surf);
            }
        }
        updateSelectedLabel();
        renderChart();
    }

    function renderToothCell(gigiNo) {
        const toothEntries = state.entries.filter(e => String(e.gigi_no) === String(gigiNo));
        const selectedSurfs = state.selected.get(gigiNo);
        const isCellSelected = Boolean(selectedSurfs);

        // Determine highest priority status for crown outline
        let crownClass = "";
        if (toothEntries.some(e => e.status_transaksi === "RENCANA")) crownClass = "st-rencana";
        else if (toothEntries.some(e => e.status_transaksi === "SELESAI")) crownClass = "st-selesai";
        else if (toothEntries.length > 0) crownClass = "st-awal";

        // Surface status lookup
        const surfStatus = {};
        ["V", "M", "O", "D", "L"].forEach(s => {
            const match = toothEntries.find(e => e.permukaan === "-" || e.permukaan.split(",").includes(s));
            if (match) surfStatus[s] = `surf-${statusClassSuffix(match.status_transaksi)}`;
        });

        const surfCls = (s) => {
            const sel = selectedSurfs && (selectedSurfs.has("-") || selectedSurfs.has(s)) ? "surf-selected" : "";
            return `odonto-surf-seg ${surfStatus[s] || ""} ${sel}`.trim();
        };

        const codesText = toothEntries.slice(0, 2).map(e => e.kode).join(" ") + (toothEntries.length > 2 ? ` +${toothEntries.length - 2}` : "");

        return `
            <div class="odonto-tooth-cell ${isCellSelected ? "selected" : ""}" data-gigi="${gigiNo}">
                <div class="odonto-tooth-crown ${crownClass}" data-gigi="${gigiNo}" title="Klik untuk pilih seluruh gigi ${gigiNo}">
                    ${gigiNo}
                </div>
                <svg class="odonto-surface-svg" viewBox="0 0 40 40">
                    <polygon class="${surfCls("V")}" data-gigi="${gigiNo}" data-surf="V" points="4,4 36,4 28,12 12,12"><title>Vestibular/Bukal (V)</title></polygon>
                    <polygon class="${surfCls("D")}" data-gigi="${gigiNo}" data-surf="D" points="36,4 36,36 28,28 28,12"><title>Distal (D)</title></polygon>
                    <polygon class="${surfCls("L")}" data-gigi="${gigiNo}" data-surf="L" points="36,36 4,36 12,28 28,28"><title>Lingual/Palatal (L)</title></polygon>
                    <polygon class="${surfCls("M")}" data-gigi="${gigiNo}" data-surf="M" points="4,36 4,4 12,12 12,28"><title>Mesial (M)</title></polygon>
                    <rect class="${surfCls("O")}" data-gigi="${gigiNo}" data-surf="O" x="12" y="12" width="16" height="16"><title>Oklusal/Insisal (O)</title></rect>
                </svg>
                <div class="odonto-tooth-codes" title="${toothEntries.map(e => `${e.kode} (${e.status_transaksi})`).join(", ")}">${codesText || ""}</div>
            </div>
        `;
    }

    function renderChart() {
        const area = document.getElementById("odontoChartArea");
        if (!area) return;
        const cfg = ARCH_CONFIG[state.mode] || ARCH_CONFIG.DEWASA;
        const upperHtml = `
            <div class="odonto-arch-row">
                ${cfg.upperLeft.map(renderToothCell).join("")}
                <div class="odonto-quadrant-divider"></div>
                ${cfg.upperRight.map(renderToothCell).join("")}
            </div>
        `;
        const lowerHtml = `
            <div class="odonto-arch-row">
                ${cfg.lowerLeft.map(renderToothCell).join("")}
                <div class="odonto-quadrant-divider"></div>
                ${cfg.lowerRight.map(renderToothCell).join("")}
            </div>
        `;
        area.innerHTML = upperHtml + lowerHtml;
    }

    function renderCodeGrid() {
        const grid = document.getElementById("odontoCodeGrid");
        if (!grid) return;
        const q = state.searchQuery.trim().toLowerCase();
        const list = DENTAL_CODES.filter(c => {
            if (state.activeCat !== "SEMUA" && c.kat !== state.activeCat) return false;
            if (q) {
                const hay = `${c.kode} ${c.nama} ${c.icd10} ${c.icd9} ${c.kat}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });

        grid.innerHTML = list.map(c => `
            <button type="button" class="odonto-code-item" data-kode="${c.kode}">
                <strong>${c.kode.toUpperCase()} ${c.icd10 ? `· ${c.icd10}` : ""}</strong>
                <span>${c.nama}</span>
            </button>
        `).join("") || `<div style="grid-column:1/-1; color:#64748B; font-size:12px; padding:12px;">Kode tidak ditemukan</div>`;
    }

    function renderTrxTable() {
        const tbody = document.getElementById("odontoTrxBody");
        if (!tbody) return;

        const cntAll = state.entries.length;
        const cntAwal = state.entries.filter(e => e.status_transaksi === "KONDISI AWAL").length;
        const cntRencana = state.entries.filter(e => e.status_transaksi === "RENCANA").length;
        const cntSelesai = state.entries.filter(e => e.status_transaksi === "SELESAI").length;

        const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
        setTxt("odontoCntAll", cntAll);
        setTxt("odontoCntAwal", cntAwal);
        setTxt("odontoCntRencana", cntRencana);
        setTxt("odontoCntSelesai", cntSelesai);

        const badge = document.getElementById("badgeOdontogram");
        if (badge) {
            badge.textContent = cntAll;
            badge.classList.toggle("hidden", cntAll === 0);
        }

        const filtered = state.trxFilter === "SEMUA"
            ? state.entries
            : state.entries.filter(e => e.status_transaksi === state.trxFilter);

        if (!filtered.length) {
            tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; color:#64748B; padding:18px;">Belum ada transaksi odontogram</td></tr>`;
            return;
        }

        tbody.innerHTML = filtered.map(e => {
            const stCls = e.status_transaksi === "RENCANA" ? "status-batal"
                : e.status_transaksi === "SELESAI" ? "status-selesai"
                : "status-antrian";
            const icd10 = e.icd10_kode ? `<strong>${e.icd10_kode}</strong> ${e.icd10_nama}` : "-";
            const icd9 = e.icd9_kode ? `<strong>${e.icd9_kode}</strong> ${e.icd9_nama}` : "-";
            return `
                <tr>
                    <td><strong>${e.gigi_no}</strong></td>
                    <td>${e.permukaan || "-"}</td>
                    <td><strong>${e.kode}</strong> ${e.kondisi_nama}</td>
                    <td>${icd10}</td>
                    <td>${icd9}</td>
                    <td>
                        <select class="odonto-row-status status-badge ${stCls}" data-id="${e.id}" ${state.isLocked ? "disabled" : ""} style="border:none; cursor:pointer;">
                            <option value="KONDISI AWAL" ${e.status_transaksi === "KONDISI AWAL" ? "selected" : ""}>Kondisi Awal</option>
                            <option value="RENCANA" ${e.status_transaksi === "RENCANA" ? "selected" : ""}>Rencana</option>
                            <option value="SELESAI" ${e.status_transaksi === "SELESAI" ? "selected" : ""}>Selesai</option>
                        </select>
                    </td>
                    <td>${e.catatan || "-"}</td>
                    <td>
                        ${state.isLocked ? "-" : `<button type="button" class="odonto-del-btn" data-id="${e.id}" title="Hapus entri" style="border:none; background:#FEE2E2; color:#B91C1C; border-radius:6px; padding:3px 8px; cursor:pointer;">🗑</button>`}
                    </td>
                </tr>
            `;
        }).join("");
    }

    function renderLogs() {
        const list = document.getElementById("odontoLogList");
        if (!list) return;
        if (!state.logs.length) {
            list.innerHTML = `<div style="color:#64748B; font-size:12px;">Belum ada aktivitas tercatat</div>`;
            return;
        }
        list.innerHTML = state.logs.map(l => `
            <div class="odonto-log-item">
                <strong>${l.aksi}</strong>
                <div>${l.detail || "-"}</div>
                <span>${l.actor_nama || "Petugas"} · ${l.waktu}</span>
            </div>
        `).join("");
    }

    function renderLockState() {
        const banner = document.getElementById("odontoLockBanner");
        const btnLock = document.getElementById("btnOdontoLock");
        if (banner) banner.classList.toggle("hidden", !state.isLocked);
        if (btnLock) {
            btnLock.textContent = state.isLocked ? "🔓 Buka Kunci" : "🔒 Kunci";
        }
        const btnCopy = document.getElementById("btnOdontoCopyPrev");
        if (btnCopy) {
            btnCopy.disabled = !state.previousVisit || state.isLocked;
            btnCopy.title = state.previousVisit
                ? `Salin dari ${state.previousVisit.nomor_kunjungan} (${state.previousVisit.tanggal})`
                : "Belum ada odontogram kunjungan sebelumnya";
        }
    }

    async function loadOdontogram() {
        if (!state.kunjunganId) return;
        try {
            const res = await fetch(`/api/klinik/odontogram/${state.kunjunganId}`);
            const json = await res.json();
            if (!res.ok || !json.success) return;
            state.entries = json.entries || [];
            state.logs = json.logs || [];
            state.isLocked = Boolean(json.is_locked);
            state.previousVisit = json.previous_visit || null;
            renderLockState();
            renderChart();
            renderTrxTable();
            renderLogs();
        } catch (err) {
            console.error("loadOdontogram error:", err);
        }
    }

    async function applyCodeToSelected(kode) {
        if (state.isLocked) {
            Swal.fire("Terkunci", "Odontogram sudah dikunci. Buka kunci terlebih dahulu.", "info");
            return;
        }
        if (state.selected.size === 0) {
            Swal.fire("Pilih Gigi", "Klik gigi atau permukaan pada diagram terlebih dahulu.", "warning");
            return;
        }
        const itemDef = DENTAL_CODES.find(c => c.kode === kode);
        if (!itemDef) return;

        const items = [];
        state.selected.forEach((surfs, gigiNo) => {
            if (surfs.has("-")) {
                items.push({ gigi_no: gigiNo, permukaan: "-" });
            } else {
                items.push({ gigi_no: gigiNo, permukaan: Array.from(surfs).join(",") });
            }
        });

        const catatan = (document.getElementById("odontoCatatanInput")?.value || "").trim();

        try {
            const res = await fetch("/api/klinik/odontogram/add", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    kunjungan_id: state.kunjunganId,
                    items,
                    kode: itemDef.kode,
                    kondisi_nama: itemDef.nama,
                    kategori: itemDef.kat,
                    icd10_kode: itemDef.icd10,
                    icd10_nama: itemDef.icd10Nama,
                    icd9_kode: itemDef.icd9,
                    icd9_nama: itemDef.icd9Nama,
                    status_transaksi: state.activeStatus,
                    catatan,
                }),
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                Swal.fire("Gagal", json.message || "Gagal menyimpan odontogram", "error");
                return;
            }
            state.selected.clear();
            if (document.getElementById("odontoCatatanInput")) {
                document.getElementById("odontoCatatanInput").value = "";
            }
            updateSelectedLabel();
            await loadOdontogram();
        } catch (err) {
            console.error("applyCode error:", err);
            Swal.fire("Error", "Terjadi kesalahan jaringan", "error");
        }
    }

    function bindEventsOnce() {
        if (state.initializedEvents) return;
        state.initializedEvents = true;

        document.querySelectorAll(".odonto-mode-btn").forEach(btn => {
            btn.addEventListener("click", () => {
                document.querySelectorAll(".odonto-mode-btn").forEach(b => b.classList.remove("active"));
                btn.classList.add("active");
                state.mode = btn.dataset.mode;
                renderChart();
            });
        });

        document.querySelectorAll(".odonto-qbtn[data-select]").forEach(btn => {
            btn.addEventListener("click", () => {
                if (state.isLocked) return;
                const cfg = ARCH_CONFIG[state.mode] || ARCH_CONFIG.DEWASA;
                const sel = btn.dataset.select;
                let teeth = [];
                if (sel === "ALL") teeth = [...cfg.upperLeft, ...cfg.upperRight, ...cfg.lowerLeft, ...cfg.lowerRight];
                else if (sel === "UPPER") teeth = [...cfg.upperLeft, ...cfg.upperRight];
                else if (sel === "LOWER") teeth = [...cfg.lowerLeft, ...cfg.lowerRight];
                else if (sel === "K1") teeth = [...cfg.upperLeft];
                else if (sel === "K2") teeth = [...cfg.upperRight];
                else if (sel === "K3") teeth = [...cfg.lowerRight];
                else if (sel === "K4") teeth = [...cfg.lowerLeft];
                teeth.forEach(g => state.selected.set(g, new Set(["-"])));
                updateSelectedLabel();
                renderChart();
            });
        });

        document.getElementById("btnOdontoClearSel")?.addEventListener("click", () => {
            state.selected.clear();
            updateSelectedLabel();
            renderChart();
        });

        document.getElementById("odontoChartArea")?.addEventListener("click", (e) => {
            const surfEl = e.target.closest("[data-surf]");
            if (surfEl) {
                toggleToothSelection(surfEl.dataset.gigi, surfEl.dataset.surf);
                return;
            }
            const crownEl = e.target.closest(".odonto-tooth-crown, .odonto-tooth-num");
            if (crownEl) {
                toggleToothSelection(crownEl.dataset.gigi, "-");
            }
        });

        document.querySelectorAll(".odonto-st-btn").forEach(btn => {
            btn.addEventListener("click", () => {
                document.querySelectorAll(".odonto-st-btn").forEach(b => b.classList.remove("active"));
                btn.classList.add("active");
                state.activeStatus = btn.dataset.status;
            });
        });

        document.getElementById("odontoCodeSearch")?.addEventListener("input", (e) => {
            state.searchQuery = e.target.value || "";
            renderCodeGrid();
        });

        document.querySelectorAll(".odonto-cat-btn").forEach(btn => {
            btn.addEventListener("click", () => {
                document.querySelectorAll(".odonto-cat-btn").forEach(b => b.classList.remove("active"));
                btn.classList.add("active");
                state.activeCat = btn.dataset.cat;
                renderCodeGrid();
            });
        });

        document.getElementById("odontoCodeGrid")?.addEventListener("click", (e) => {
            const item = e.target.closest(".odonto-code-item");
            if (item) applyCodeToSelected(item.dataset.kode);
        });

        document.querySelectorAll(".odonto-tf-btn").forEach(btn => {
            btn.addEventListener("click", () => {
                document.querySelectorAll(".odonto-tf-btn").forEach(b => b.classList.remove("active"));
                btn.classList.add("active");
                state.trxFilter = btn.dataset.filter;
                renderTrxTable();
            });
        });

        document.getElementById("odontoTrxBody")?.addEventListener("change", async (e) => {
            const sel = e.target.closest(".odonto-row-status");
            if (!sel) return;
            const res = await fetch("/api/klinik/odontogram/status", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id: sel.dataset.id, status_transaksi: sel.value }),
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                Swal.fire("Gagal", json.message || "Gagal ubah status", "error");
            }
            loadOdontogram();
        });

        document.getElementById("odontoTrxBody")?.addEventListener("click", async (e) => {
            const del = e.target.closest(".odonto-del-btn");
            if (!del) return;
            const res = await fetch(`/api/klinik/odontogram/delete/${del.dataset.id}`, { method: "POST" });
            const json = await res.json();
            if (!res.ok || !json.success) {
                Swal.fire("Gagal", json.message || "Gagal hapus entri", "error");
                return;
            }
            loadOdontogram();
        });

        document.getElementById("btnOdontoCopyPrev")?.addEventListener("click", async () => {
            if (!state.kunjunganId) return;
            const res = await fetch(`/api/klinik/odontogram/copy-previous/${state.kunjunganId}`, { method: "POST" });
            const json = await res.json();
            if (!res.ok || !json.success) {
                Swal.fire("Info", json.message || "Tidak ada data untuk disalin", "info");
                return;
            }
            Swal.fire({ icon: "success", title: "Disalin", text: `${json.copied_count} entri disalin dari ${json.from_kunjungan}`, timer: 1600, showConfirmButton: false });
            loadOdontogram();
        });

        document.getElementById("btnOdontoLock")?.addEventListener("click", async () => {
            if (!state.kunjunganId) return;
            const res = await fetch("/api/klinik/odontogram/lock", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ kunjungan_id: state.kunjunganId, locked: !state.isLocked }),
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                Swal.fire("Gagal", json.message || "Gagal mengubah kunci", "error");
                return;
            }
            loadOdontogram();
        });

        document.getElementById("btnOdontoSyncSoap")?.addEventListener("click", async () => {
            if (!state.kunjunganId) return;
            const res = await fetch(`/api/klinik/odontogram/sync-summary/${state.kunjunganId}`, { method: "POST" });
            const json = await res.json();
            if (!res.ok || !json.success) {
                Swal.fire("Info", json.message || "Belum ada data odontogram", "info");
                return;
            }

            // Pindah ke tab Catatan Terintegrasi & buka popupSOAP jika belum terbuka
            document.querySelector('.tab-btn[data-tab="tabCatatan"]')?.click();
            const soapModal = document.getElementById("popupSOAP");
            const addBtn = document.getElementById("btnAddSOAP");
            if (soapModal && soapModal.classList.contains("hidden") && addBtn && typeof addBtn.onclick === "function") {
                await addBtn.onclick();
            }

            // Query ulang #inputCatatanFisik setelah popupSOAPBody.innerHTML di-render ulang
            const targetEl = document.getElementById("inputCatatanFisik");
            if (targetEl) {
                if (!targetEl.value.includes("RINGKASAN ODONTOGRAM:")) {
                    targetEl.value = targetEl.value
                        ? `${targetEl.value.trim()}\n\n${json.summary_text}`
                        : json.summary_text;
                }
                targetEl.dispatchEvent(new Event("input", { bubbles: true }));
                targetEl.scrollIntoView({ behavior: "smooth", block: "center" });

                Swal.fire({
                    icon: "success",
                    title: "Tersalin ke SOAP",
                    text: "Ringkasan odontogram disalin ke Keterangan Fisik (O) pada Form SOAP.",
                    timer: 1800,
                    showConfirmButton: false,
                });
            } else {
                Swal.fire("Ringkasan Odontogram", `<pre style="text-align:left; font-size:12px;">${json.summary_text}</pre>`, "info");
            }
        });
    }

    window.initOdontogramForVisit = function (kunjunganId, pasienId, ruanganNama) {
        const isGigi = (ruanganNama || "").toUpperCase().includes("GIGI");
        const tabBtn = document.getElementById("tabBtnOdontogram");
        if (tabBtn) tabBtn.classList.toggle("hidden", !isGigi);
        if (!isGigi) return;

        state.kunjunganId = kunjunganId;
        state.pasienId = pasienId;
        state.selected.clear();
        updateSelectedLabel();
        bindEventsOnce();
        renderCodeGrid();
        renderChart();
        loadOdontogram();
    };
})();
