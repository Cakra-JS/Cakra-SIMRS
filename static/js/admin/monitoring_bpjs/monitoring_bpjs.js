(function () {
    let chartHourly = null;
    let chartService = null;
    let currentInspectId = null;

    function setDefaultDates() {
        const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
        const sEl = document.getElementById("bpjsStartDate");
        const eEl = document.getElementById("bpjsEndDate");
        if (sEl && !sEl.value) sEl.value = today;
        if (eEl && !eEl.value) eEl.value = today;
    }

    async function loadSummary() {
        const params = new URLSearchParams({
            start_date: document.getElementById("bpjsStartDate")?.value || "",
            end_date: document.getElementById("bpjsEndDate")?.value || "",
            status: document.getElementById("bpjsFilterStatus")?.value || "",
            layanan: document.getElementById("bpjsFilterLayanan")?.value || "",
            search: document.getElementById("bpjsFilterSearch")?.value || "",
        });

        try {
            const res = await fetch(`/api/admin/monitoring_bpjs/summary?${params}`);
            const json = await res.json();
            if (!json.success) return;

            const k = json.kpi || {};
            document.getElementById("kpiBpjsTotal").textContent = k.total || 0;
            document.getElementById("kpiBpjsSukses").textContent = k.sukses || 0;
            document.getElementById("kpiBpjsGagal").textContent = k.gagal || 0;
            document.getElementById("kpiBpjsTimeout").textContent = k.timeout || 0;
            document.getElementById("kpiBpjsAvgMs").textContent = `${k.avg_ms || 0} ms`;

            const banner = document.getElementById("bpjsAlertBanner");
            const alertText = document.getElementById("bpjsAlertText");
            if (banner && alertText) {
                const ab = json.alert_banner || {};
                banner.classList.toggle("hidden", !ab.active);
                alertText.textContent = ab.message || "";
            }

            renderCharts(json.trend_by_hour || [], json.trend_by_service || []);
            renderLogs(json.logs || []);
        } catch (err) {
            console.error("loadSummary error:", err);
        }
    }

    function renderCharts(hourly, service) {
        if (typeof Chart === "undefined") return;

        const ctxH = document.getElementById("chartBpjsHourly")?.getContext("2d");
        if (ctxH) {
            if (chartHourly) chartHourly.destroy();
            chartHourly = new Chart(ctxH, {
                type: "bar",
                data: {
                    labels: hourly.length ? hourly.map(h => h.jam) : ["-"],
                    datasets: [
                        { label: "Sukses", data: hourly.length ? hourly.map(h => h.sukses) : [0], backgroundColor: "#16A34A", borderRadius: 4 },
                        { label: "Gagal / Timeout", data: hourly.length ? hourly.map(h => h.error) : [0], backgroundColor: "#DC2626", borderRadius: 4 },
                    ],
                },
                options: { responsive: true, maintainAspectRatio: false, scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true } } },
            });
        }

        const ctxS = document.getElementById("chartBpjsService")?.getContext("2d");
        if (ctxS) {
            if (chartService) chartService.destroy();
            chartService = new Chart(ctxS, {
                type: "bar",
                data: {
                    labels: service.length ? service.map(s => s.layanan) : ["-"],
                    datasets: [
                        { label: "Sukses", data: service.length ? service.map(s => s.sukses) : [0], backgroundColor: "#0284C7", borderRadius: 4 },
                        { label: "Gagal / Timeout", data: service.length ? service.map(s => s.error) : [0], backgroundColor: "#F97316", borderRadius: 4 },
                    ],
                },
                options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true } } },
            });
        }
    }

    function renderLogs(logs) {
        const tbody = document.getElementById("tbodyBpjsLogs");
        const cntLabel = document.getElementById("bpjsLogCountLabel");
        if (cntLabel) cntLabel.textContent = `${logs.length} baris`;
        if (!tbody) return;

        if (!logs.length) {
            tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:24px; color:#64748B;">Belum ada log transaksi bridging BPJS pada periode / filter ini.</td></tr>`;
            return;
        }

        tbody.innerHTML = logs.map(l => {
            const stCls = l.status_hasil === "SUKSES" ? "bpjs-st-sukses"
                : l.status_hasil === "TIMEOUT" ? "bpjs-st-timeout"
                : "bpjs-st-gagal";
            const canRetry = l.status_hasil === "GAGAL" || l.status_hasil === "TIMEOUT";
            const identitas = [
                l.nama_pasien ? `<strong>${l.nama_pasien}</strong>` : "",
                l.no_rm ? `RM: ${l.no_rm}` : "",
                l.no_kunjungan ? l.no_kunjungan : "",
                l.no_sep ? `SEP: ${l.no_sep}` : "",
                l.no_kartu ? `Kartu: ${l.no_kartu}` : "",
            ].filter(Boolean).join(" • ") || "-";

            return `
                <tr>
                    <td style="white-space:nowrap;">${l.waktu}</td>
                    <td><strong>${l.layanan}</strong><div style="font-size:11px; color:#64748B;">${l.method} ${l.endpoint}</div></td>
                    <td>${identitas}</td>
                    <td>
                        <span class="bpjs-badge ${stCls}">${l.status_hasil} (${l.bpjs_code || l.http_status || "-"})</span>
                        <div style="font-size:10.5px; color:#64748B; margin-top:2px;">${l.response_ms || 0} ms</div>
                    </td>
                    <td>${l.pesan_singkat || "-"}</td>
                    <td style="text-align:center;">${l.retry_count || 0}x</td>
                    <td style="white-space:nowrap;">
                        <button type="button" class="btn-bpjs-inspect" onclick="inspectBpjsLog(${l.log_id})">🔍 Detail</button>
                        ${canRetry ? `<button type="button" class="btn-bpjs-retry" onclick="retryBpjsLog(${l.log_id})">🔁 Retry</button>` : ""}
                    </td>
                </tr>
            `;
        }).join("");
    }

    window.inspectBpjsLog = async (logId) => {
        currentInspectId = logId;
        const res = await fetch(`/api/admin/monitoring_bpjs/detail/${logId}`);
        const json = await res.json();
        if (!json.success) return;
        const d = json.data;

        document.getElementById("inspectSummaryBox").innerHTML = `
            <div><strong>Layanan:</strong> ${d.layanan} (${d.method} ${d.endpoint}) • <strong>Status:</strong> ${d.status_hasil} (${d.bpjs_code || d.http_status}) • <strong>Waktu:</strong> ${d.waktu} (${d.response_ms} ms)</div>
            <div style="margin-top:4px;"><strong>Pasien:</strong> ${d.nama_pasien || "-"} | <strong>No. RM:</strong> ${d.no_rm || "-"} | <strong>No. SEP:</strong> ${d.no_sep || "-"}</div>
            <div style="margin-top:4px; color:#B91C1C;"><strong>Ringkasan:</strong> ${d.pesan_singkat || "-"}</div>
        `;
        document.getElementById("inspectReqPayload").textContent = d.request_payload || "-";
        document.getElementById("inspectResPayload").textContent = d.response_payload || "-";

        const retryBtn = document.getElementById("btnInspectRetry");
        if (retryBtn) {
            const showRetry = d.status_hasil === "GAGAL" || d.status_hasil === "TIMEOUT";
            retryBtn.classList.toggle("hidden", !showRetry);
        }
        document.getElementById("modalInspectBpjs")?.classList.remove("hidden");
    };

    window.retryBpjsLog = async (logId) => {
        const res = await fetch(`/api/admin/monitoring_bpjs/retry/${logId}`, { method: "POST" });
        const json = await res.json();
        if (!res.ok || !json.success) {
            Swal.fire("Gagal", json.message || "Gagal kirim ulang", "error");
            return;
        }
        Swal.fire({ icon: "success", title: "Berhasil", text: json.message, timer: 1600, showConfirmButton: false });
        document.getElementById("modalInspectBpjs")?.classList.add("hidden");
        loadSummary();
    };

    document.addEventListener("DOMContentLoaded", () => {
        setDefaultDates();
        loadSummary();

        ["bpjsStartDate", "bpjsEndDate", "bpjsFilterStatus", "bpjsFilterLayanan"].forEach(id => {
            document.getElementById(id)?.addEventListener("change", loadSummary);
        });
        let srchTimer = null;
        document.getElementById("bpjsFilterSearch")?.addEventListener("input", () => {
            clearTimeout(srchTimer);
            srchTimer = setTimeout(loadSummary, 250);
        });
        document.getElementById("btnRefreshBpjs")?.addEventListener("click", loadSummary);

        document.getElementById("btnTestPingBpjs")?.addEventListener("click", async () => {
            const res = await fetch("/api/admin/monitoring_bpjs/test-ping", { method: "POST" });
            const json = await res.json();
            if (json.success) {
                Swal.fire({ icon: "success", title: "Ping OK", text: json.message, timer: 1400, showConfirmButton: false });
                loadSummary();
            }
        });

        const closeInspect = () => document.getElementById("modalInspectBpjs")?.classList.add("hidden");
        document.getElementById("btnCloseInspectBpjs")?.addEventListener("click", closeInspect);
        document.getElementById("btnCancelInspectBpjs")?.addEventListener("click", closeInspect);
        document.getElementById("btnInspectRetry")?.addEventListener("click", () => {
            if (currentInspectId) window.retryBpjsLog(currentInspectId);
        });
    });
})();


// ============================================================
// LIVE HEALTH CHECK SERVER BPJS (5 ENDPOINT + SPARKLINE 12 CEK)
// ============================================================
(function initBpjsHealthCards() {
    function buildSparklineSvg(history) {
        if (!history || !history.length) {
            return `<svg class="bpjs-hc-spark-svg" viewBox="0 0 180 44"><line x1="0" y1="36" x2="180" y2="36" stroke="#334155" stroke-dasharray="3 3"/></svg>`;
        }
        const vals = history.map(h => Number(h.latency || 0));
        const maxV = Math.max(0.5, ...vals);
        const w = 180;
        const h = 40;
        const step = vals.length > 1 ? w / (vals.length - 1) : w;
        const pts = vals.map((v, i) => {
            const x = vals.length > 1 ? i * step : w / 2;
            const y = h - Math.max(3, (v / maxV) * (h - 6));
            return `${x.toFixed(1)},${y.toFixed(1)}`;
        });
        const circles = vals.map((v, i) => {
            const x = vals.length > 1 ? i * step : w / 2;
            const y = h - Math.max(3, (v / maxV) * (h - 6));
            return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2" fill="#34D399"/>`;
        }).join("");
        return `
            <svg class="bpjs-hc-spark-svg" viewBox="0 0 180 44">
                <polyline fill="none" stroke="#10B981" stroke-width="1.6" points="${pts.join(" ")}"/>
                ${circles}
            </svg>
        `;
    }

    function renderHealthCards(cards) {
        const grid = document.getElementById("bpjsHealthCardsGrid");
        if (!grid) return;
        grid.innerHTML = (cards || []).map(c => {
            const pillCls = c.status_label === "LANCAR" ? ""
                : c.status_label === "LAMBAT" ? "lambat"
                : c.status_label === "GANGGUAN" ? "gangguan"
                : "idle";
            const maxLat = c.history && c.history.length
                ? Math.max(...c.history.map(h => h.latency)).toFixed(3)
                : "0.000";
            return `
                <div class="bpjs-health-card">
                    <div class="bpjs-hc-top">
                        <div class="bpjs-hc-icon">🖥</div>
                        <div>
                            <div class="bpjs-hc-name">${c.name}</div>
                            <div class="bpjs-hc-url">${c.url}</div>
                        </div>
                    </div>
                    <div class="bpjs-hc-latency">${Number(c.latency_sec || 0).toFixed(3)} detik</div>
                    <div class="bpjs-hc-msg">${c.pesan || "-"}</div>
                    <div class="bpjs-hc-status-row">
                        <span class="bpjs-hc-pill ${pillCls}">● ${c.status_label}</span>
                        <span class="bpjs-hc-http">HTTP ${c.http_status || "-"}</span>
                    </div>
                    <div class="bpjs-hc-spark-head">
                        <span>RIWAYAT LATENSI URL INI</span>
                        <span>${(c.history || []).length} / 12 CEK</span>
                    </div>
                    ${buildSparklineSvg(c.history)}
                    <div class="bpjs-hc-spark-foot">
                        <span>WAKTU DALAM DETIK</span>
                        <span>MAKS: ${maxLat} DETIK</span>
                    </div>
                </div>
            `;
        }).join("");
    }

    async function loadHealthCards() {
        try {
            const res = await fetch("/api/admin/monitoring_bpjs/health");
            const json = await res.json();
            if (json.success) renderHealthCards(json.cards);
        } catch (err) {
            console.error("loadHealthCards error:", err);
        }
    }

    async function runHealthCheck() {
        const btn = document.getElementById("btnRunHealthCheck");
        if (btn) { btn.disabled = true; btn.textContent = "⏳ Mengecek 5 server..."; }
        try {
            const res = await fetch("/api/admin/monitoring_bpjs/health-check", { method: "POST" });
            const json = await res.json();
            if (json.success) renderHealthCards(json.cards);
        } catch (err) {
            console.error("runHealthCheck error:", err);
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = "⚡ Cek Semua Server BPJS"; }
        }
    }

    document.addEventListener("DOMContentLoaded", () => {
        loadHealthCards();
        document.getElementById("btnRunHealthCheck")?.addEventListener("click", runHealthCheck);
    });
})();
