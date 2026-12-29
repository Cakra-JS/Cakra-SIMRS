/* ============================================================
   PERIODONTAL CHART (6 TITIK PER GIGI - KLINIK GIGI)
============================================================ */
(function () {
    const UPPER_TEETH = ["18", "17", "16", "15", "14", "13", "12", "11", "21", "22", "23", "24", "25", "26", "27", "28"];
    const LOWER_TEETH = ["48", "47", "46", "45", "44", "43", "42", "41", "31", "32", "33", "34", "35", "36", "37", "38"];

    const state = {
        kunjunganId: null,
        pasienId: null,
        isLocked: false,
        detailsMap: new Map(), // gigi_no -> detail object
        logs: [],
        previousVisit: null,
        eventsBound: false,
    };

    function computeLiveMetrics() {
        let gigi = 0;
        let totalPd = 0;
        let totalCal = 0;
        let bopHits = 0;
        let plakHits = 0;
        let pd4 = 0;
        let pd6 = 0;
        let calMax = 0;

        state.detailsMap.forEach((d) => {
            if (d.is_missing) return;
            gigi += 1;
            for (let i = 0; i < 6; i++) {
                const pd = Number(d.pd[i] || 0);
                const gm = Number(d.gm[i] || 0);
                const cal = pd + Math.max(0, gm);
                totalPd += pd;
                totalCal += cal;
                if (pd >= 4) pd4 += 1;
                if (pd >= 6) pd6 += 1;
                if (cal > calMax) calMax = cal;
                if (d.bop[i] === "1") bopHits += 1;
                if (d.plak[i] === "1") plakHits += 1;
            }
        });

        const sisi = gigi * 6;
        const plakPct = sisi ? ((plakHits / sisi) * 100).toFixed(1) : "0.0";
        const bopPct = sisi ? ((bopHits / sisi) * 100).toFixed(1) : "0.0";
        const avgPd = sisi ? (totalPd / sisi).toFixed(1) : "0.0";
        const avgCal = sisi ? (totalCal / sisi).toFixed(1) : "0.0";

        let diag = "Belum ada gigi terukur";
        if (sisi > 0) {
            if (calMax >= 5 || pd6 > 0) diag = "Periodontitis Stadium III/IV (Poket/CAL Berat)";
            else if (calMax >= 3 || pd4 > 0) diag = "Periodontitis Stadium I/II (Ringan–Sedang)";
            else if (parseFloat(bopPct) >= 10) diag = "Gingivitis (BOP ≥ 10%)";
            else diag = "Kesehatan Periodontal Baik";
        }

        const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
        setTxt("perioKpiGigi", gigi);
        setTxt("perioKpiSisi", sisi);
        setTxt("perioKpiPlak", `${plakPct}%`);
        setTxt("perioKpiBop", `${bopPct}%`);
        setTxt("perioKpiPd", `${avgPd} mm`);
        setTxt("perioKpiCal", `${avgCal} mm`);
        setTxt("perioKpiPd4", pd4);
        setTxt("perioKpiPd6", pd6);
        setTxt("perioKpiCalMax", `${calMax} mm`);
        setTxt("perioKpiDiag", diag);
    }

    function renderDotPair(gigi, field, bits) {
        const dotCls = field === "bop" ? "bop-on" : field === "plak" ? "plak-on" : "sup-on";
        const dis = state.isLocked ? "disabled" : "";
        const mkRow = (indices) =>
            `<div class="perio-dots-3">${indices.map(idx =>
                `<button type="button" class="perio-pt-dot ${bits[idx] === "1" ? dotCls : ""}" data-gigi="${gigi}" data-field="${field}" data-idx="${idx}" ${dis} title="Titik ${idx + 1}"></button>`
            ).join("")}</div>`;
        return `<div class="perio-dots-pair">${mkRow([0, 1, 2])}${mkRow([3, 4, 5])}</div>`;
    }

    function renderNumPair(gigi, field, vals) {
        const dis = state.isLocked ? "disabled" : "";
        const mkRow = (indices) =>
            `<div class="perio-nums-3">${indices.map(idx => {
                const v = Number(vals[idx] || 0);
                let cls = "perio-num-in";
                if (field === "pd") {
                    if (v >= 6) cls += " pd-danger";
                    else if (v >= 4) cls += " pd-warn";
                }
                return `<input type="number" min="-5" max="15" class="${cls}" data-gigi="${gigi}" data-field="${field}" data-idx="${idx}" value="${v}" ${dis}>`;
            }).join("")}</div>`;
        return `<div class="perio-dots-pair">${mkRow([0, 1, 2])}${mkRow([3, 4, 5])}</div>`;
    }

    function renderArchTable(title, teeth) {
        const dis = state.isLocked ? "disabled" : "";
        const headerCols = teeth.map(g => {
            const d = state.detailsMap.get(g);
            return `<th class="perio-tooth-hdr ${d?.is_missing ? "perio-col-missing" : ""}">${g}</th>`;
        }).join("");

        const buildRow = (label, fn) => {
            const cells = teeth.map(g => {
                const d = state.detailsMap.get(g);
                const misCls = d?.is_missing ? "perio-col-missing" : "";
                return `<td class="${misCls}">${fn(g, d)}</td>`;
            }).join("");
            return `<tr><td class="perio-row-label">${label}</td>${cells}</tr>`;
        };

        return `
            <div class="perio-arch-card">
                <div class="perio-arch-title">${title}</div>
                <table class="perio-grid-table">
                    <thead>
                        <tr>
                            <th class="perio-row-label">Gigi (FDI)</th>
                            ${headerCols}
                        </tr>
                    </thead>
                    <tbody>
                        ${buildRow("Status", (g, d) =>
                            `<button type="button" class="perio-status-btn ${d.is_missing ? "mis" : "ok"}" data-toggle-missing="${g}" ${dis}>${d.is_missing ? "Hilang" : "✓"}</button>`
                        )}
                        ${buildRow("Mobilitas", (g, d) => d.is_missing ? "-" : `
                            <select class="perio-sel-mini" data-gigi="${g}" data-meta="mobilitas" ${dis}>
                                ${["0", "1", "2", "3"].map(v => `<option value="${v}" ${d.mobilitas === v ? "selected" : ""}>${v}</option>`).join("")}
                            </select>
                        `)}
                        ${buildRow("Furkasi", (g, d) => d.is_missing ? "-" : `
                            <select class="perio-sel-mini" data-gigi="${g}" data-meta="furkasi" ${dis}>
                                ${["-", "I", "II", "III"].map(v => `<option value="${v}" ${d.furkasi === v ? "selected" : ""}>${v}</option>`).join("")}
                            </select>
                        `)}
                        ${buildRow("Perdarahan (BOP)", (g, d) => d.is_missing ? "-" : renderDotPair(g, "bop", d.bop))}
                        ${buildRow("Plak", (g, d) => d.is_missing ? "-" : renderDotPair(g, "plak", d.plak))}
                        ${buildRow("Supurasi", (g, d) => d.is_missing ? "-" : renderDotPair(g, "sup", d.sup))}
                        ${buildRow("Margin Gingiva (mm)", (g, d) => d.is_missing ? "-" : renderNumPair(g, "gm", d.gm))}
                        ${buildRow("Kedalaman Poket (mm)", (g, d) => d.is_missing ? "-" : renderNumPair(g, "pd", d.pd))}
                    </tbody>
                </table>
            </div>
        `;
    }

    function renderChart() {
        const container = document.getElementById("perioChartContainer");
        if (!container) return;
        container.innerHTML =
            renderArchTable("Rahang Atas — Bukal (MB, B, DB) / Palatal (ML, L, DL)", UPPER_TEETH) +
            renderArchTable("Rahang Bawah — Bukal (MB, B, DB) / Lingual (ML, L, DL)", LOWER_TEETH);
        computeLiveMetrics();
    }

    function renderLogs() {
        const list = document.getElementById("perioLogList");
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
        const banner = document.getElementById("perioLockBanner");
        if (banner) banner.classList.toggle("hidden", !state.isLocked);
        const btnLock = document.getElementById("btnPerioLock");
        if (btnLock) btnLock.textContent = state.isLocked ? "🔓 Buka Kunci" : "🔒 Kunci";
        const btnSave = document.getElementById("btnPerioSave");
        if (btnSave) btnSave.disabled = state.isLocked;
        const btnCopy = document.getElementById("btnPerioCopyPrev");
        if (btnCopy) {
            btnCopy.disabled = !state.previousVisit || state.isLocked;
            btnCopy.title = state.previousVisit
                ? `Salin dari ${state.previousVisit.nomor_kunjungan} (${state.previousVisit.tanggal})`
                : "Belum ada Periodontal Chart kunjungan sebelumnya";
        }
    }

    async function loadPeriodontal() {
        if (!state.kunjunganId) return;
        try {
            const res = await fetch(`/api/klinik/periodontal/${state.kunjunganId}`);
            const json = await res.json();
            if (!res.ok || !json.success) return;

            state.isLocked = Boolean(json.is_locked);
            state.previousVisit = json.previous_visit || null;
            state.logs = json.logs || [];
            state.detailsMap.clear();
            (json.details || []).forEach(d => {
                state.detailsMap.set(String(d.gigi_no), {
                    gigi_no: String(d.gigi_no),
                    is_missing: Boolean(d.is_missing),
                    mobilitas: d.mobilitas || "0",
                    furkasi: d.furkasi || "-",
                    pd: Array.isArray(d.pd) ? [...d.pd] : [2, 2, 2, 2, 2, 2],
                    gm: Array.isArray(d.gm) ? [...d.gm] : [0, 0, 0, 0, 0, 0],
                    bop: d.bop || "000000",
                    plak: d.plak || "000000",
                    sup: d.sup || "000000",
                });
            });

            const jpEl = document.getElementById("perioJenisPemeriksaan");
            if (jpEl && json.jenis_pemeriksaan) jpEl.value = json.jenis_pemeriksaan;
            const prEl = document.getElementById("perioJenisProbe");
            if (prEl && json.jenis_probe) prEl.value = json.jenis_probe;
            const catEl = document.getElementById("perioCatatanUmum");
            if (catEl) catEl.value = json.catatan_umum || "";

            renderLockState();
            renderChart();
            renderLogs();
        } catch (err) {
            console.error("loadPeriodontal error:", err);
        }
    }

    async function savePeriodontal() {
        if (!state.kunjunganId || state.isLocked) return;
        const btn = document.getElementById("btnPerioSave");
        if (btn) { btn.disabled = true; btn.textContent = "Menyimpan..."; }
        try {
            const details = Array.from(state.detailsMap.values());
            const res = await fetch("/api/klinik/periodontal/save", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    kunjungan_id: state.kunjunganId,
                    jenis_pemeriksaan: document.getElementById("perioJenisPemeriksaan")?.value || "Pemeriksaan Awal",
                    jenis_probe: document.getElementById("perioJenisProbe")?.value || "WHO / CPITN",
                    catatan_umum: document.getElementById("perioCatatanUmum")?.value || "",
                    details,
                }),
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                Swal.fire("Gagal", json.message || "Gagal menyimpan Periodontal Chart", "error");
                return;
            }
            Swal.fire({ icon: "success", title: "Tersimpan", text: "Periodontal Chart berhasil disimpan.", timer: 1400, showConfirmButton: false });
            await loadPeriodontal();
        } catch (err) {
            console.error("savePeriodontal error:", err);
            Swal.fire("Error", "Terjadi kesalahan jaringan", "error");
        } finally {
            if (btn) { btn.disabled = state.isLocked; btn.textContent = "💾 Simpan Chart"; }
        }
    }

    function bindEventsOnce() {
        if (state.eventsBound) return;
        state.eventsBound = true;

        const container = document.getElementById("perioChartContainer");
        if (container) {
            container.addEventListener("click", (e) => {
                if (state.isLocked) return;
                const misBtn = e.target.closest("[data-toggle-missing]");
                if (misBtn) {
                    const g = misBtn.dataset.toggleMissing;
                    const d = state.detailsMap.get(g);
                    if (d) {
                        d.is_missing = !d.is_missing;
                        renderChart();
                    }
                    return;
                }
                const dotBtn = e.target.closest(".perio-pt-dot");
                if (dotBtn) {
                    const { gigi, field, idx } = dotBtn.dataset;
                    const d = state.detailsMap.get(gigi);
                    if (!d) return;
                    const i = Number(idx);
                    const arr = d[field].split("");
                    arr[i] = arr[i] === "1" ? "0" : "1";
                    d[field] = arr.join("");
                    renderChart();
                }
            });

            container.addEventListener("change", (e) => {
                if (state.isLocked) return;
                const sel = e.target.closest("[data-meta]");
                if (sel) {
                    const d = state.detailsMap.get(sel.dataset.gigi);
                    if (d) d[sel.dataset.meta] = sel.value;
                    return;
                }
                const num = e.target.closest(".perio-num-in");
                if (num) {
                    const { gigi, field, idx } = num.dataset;
                    const d = state.detailsMap.get(gigi);
                    if (!d) return;
                    const v = Number(num.value || 0);
                    d[field][Number(idx)] = v;
                    if (field === "pd") {
                        num.classList.toggle("pd-danger", v >= 6);
                        num.classList.toggle("pd-warn", v >= 4 && v < 6);
                    }
                    computeLiveMetrics();
                }
            });
        }

        document.getElementById("btnPerioSave")?.addEventListener("click", savePeriodontal);

        document.getElementById("btnPerioSyncMissing")?.addEventListener("click", async () => {
            await loadPeriodontal();
            Swal.fire({ icon: "info", title: "Tersinkron", text: "Status gigi hilang (MIS) dari Odontogram telah disinkronkan.", timer: 1400, showConfirmButton: false });
        });

        document.getElementById("btnPerioCopyPrev")?.addEventListener("click", async () => {
            if (!state.kunjunganId) return;
            const res = await fetch(`/api/klinik/periodontal/copy-previous/${state.kunjunganId}`, { method: "POST" });
            const json = await res.json();
            if (!res.ok || !json.success) {
                Swal.fire("Info", json.message || "Belum ada data kunjungan sebelumnya", "info");
                return;
            }
            Swal.fire({ icon: "success", title: "Disalin", text: `${json.copied_count} gigi disalin dari ${json.from_kunjungan}`, timer: 1500, showConfirmButton: false });
            loadPeriodontal();
        });

        document.getElementById("btnPerioLock")?.addEventListener("click", async () => {
            if (!state.kunjunganId) return;
            const res = await fetch("/api/klinik/periodontal/lock", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ kunjungan_id: state.kunjunganId, locked: !state.isLocked }),
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                Swal.fire("Gagal", json.message || "Gagal mengubah kunci", "error");
                return;
            }
            loadPeriodontal();
        });

        document.getElementById("btnPerioSyncSoap")?.addEventListener("click", async () => {
            if (!state.kunjunganId) return;
            const res = await fetch(`/api/klinik/periodontal/sync-summary/${state.kunjunganId}`, { method: "POST" });
            const json = await res.json();
            if (!res.ok || !json.success) {
                Swal.fire("Info", json.message || "Simpan Periodontal Chart terlebih dahulu", "info");
                return;
            }

            document.querySelector('.tab-btn[data-tab="tabCatatan"]')?.click();
            const soapModal = document.getElementById("popupSOAP");
            const addBtn = document.getElementById("btnAddSOAP");
            if (soapModal && soapModal.classList.contains("hidden") && addBtn && typeof addBtn.onclick === "function") {
                await addBtn.onclick();
            }

            const targetEl = document.getElementById("inputCatatanFisik");
            if (targetEl) {
                if (!targetEl.value.includes("RINGKASAN PERIODONTAL CHART:")) {
                    targetEl.value = targetEl.value
                        ? `${targetEl.value.trim()}\n\n${json.summary_text}`
                        : json.summary_text;
                }
                targetEl.dispatchEvent(new Event("input", { bubbles: true }));
                targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
                Swal.fire({ icon: "success", title: "Tersalin ke SOAP", text: "Ringkasan Periodontal Chart disalin ke Keterangan Fisik (O).", timer: 1600, showConfirmButton: false });
            }
        });
    }

    window.initPeriodontalForVisit = function (kunjunganId, pasienId, ruanganNama) {
        const isGigi = (ruanganNama || "").toUpperCase().includes("GIGI");
        const tabBtn = document.getElementById("tabBtnPeriodontal");
        if (tabBtn) tabBtn.classList.toggle("hidden", !isGigi);
        if (!isGigi) return;

        state.kunjunganId = kunjunganId;
        state.pasienId = pasienId;
        bindEventsOnce();
        loadPeriodontal();
    };
})();
