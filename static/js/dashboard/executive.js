document.addEventListener("DOMContentLoaded", () => {
    const root = document.getElementById("exec-dashboard");
    if (!root) return;

    const chartInstances = {};
    let activePeriod = "year";

    const fmtNumber = (val) => new Intl.NumberFormat("id-ID").format(Number(val || 0));
    const fmtCurrency = (val) => "Rp " + new Intl.NumberFormat("id-ID").format(Math.round(Number(val || 0)));

    function escapeHtml(text) {
        const div = document.createElement("div");
        div.textContent = text == null ? "" : String(text);
        return div.innerHTML;
    }

    function isDarkMode() {
        return document.body.classList.contains("dark-mode");
    }

    function chartColors() {
        const dark = isDarkMode();
        return {
            text: dark ? "#cbd5e1" : "#334155",
            muted: dark ? "#94a3b8" : "#64748b",
            grid: dark ? "rgba(148, 163, 184, 0.14)" : "rgba(148, 163, 184, 0.22)",
        };
    }

    function updateClock() {
        const clockEl = document.getElementById("execLiveClock");
        if (!clockEl) return;
        const now = new Date();
        clockEl.textContent = now.toLocaleString("id-ID", {
            weekday: "long",
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
        });
    }

    function setDeltaBadge(el, pct) {
        if (!el) return;
        const num = Number(pct || 0);
        el.classList.remove("up", "down");
        if (num > 0) {
            el.classList.add("up");
            el.textContent = `▲ +${num}%`;
        } else if (num < 0) {
            el.classList.add("down");
            el.textContent = `▼ ${num}%`;
        } else {
            el.textContent = "0%";
        }
    }

    function destroyChart(key) {
        if (chartInstances[key]) {
            chartInstances[key].destroy();
            delete chartInstances[key];
        }
    }

    function renderTrendChart(trend) {
        const canvas = document.getElementById("execChartTrend");
        if (!canvas || typeof Chart === "undefined") return;
        destroyChart("trend");

        const c = chartColors();
        const labels = trend.labels && trend.labels.length ? trend.labels : ["Tidak ada data"];
        const kunj = trend.kunjungan && trend.kunjungan.length ? trend.kunjungan : [0];
        const pend = trend.pendapatan && trend.pendapatan.length ? trend.pendapatan : [0];

        chartInstances.trend = new Chart(canvas, {
            type: "bar",
            data: {
                labels,
                datasets: [
                    {
                        type: "line",
                        label: "Pendapatan (Rp)",
                        data: pend,
                        yAxisID: "yRev",
                        borderColor: "#d97706",
                        backgroundColor: "rgba(234, 179, 8, 0.14)",
                        borderWidth: 2.5,
                        tension: 0.35,
                        fill: true,
                        pointRadius: 3,
                        order: 1,
                    },
                    {
                        type: "bar",
                        label: "Kunjungan",
                        data: kunj,
                        yAxisID: "yVisit",
                        backgroundColor: "rgba(20, 122, 110, 0.85)",
                        borderRadius: 6,
                        maxBarThickness: 28,
                        order: 2,
                    },
                ],
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: "index", intersect: false },
                plugins: {
                    legend: {
                        position: "top",
                        labels: { color: c.text, boxWidth: 12, font: { size: 12 } },
                    },
                    tooltip: {
                        callbacks: {
                            label(ctx) {
                                if (ctx.dataset.yAxisID === "yRev") {
                                    return ` ${ctx.dataset.label}: ${fmtCurrency(ctx.parsed.y)}`;
                                }
                                return ` ${ctx.dataset.label}: ${fmtNumber(ctx.parsed.y)}`;
                            },
                        },
                    },
                },
                scales: {
                    x: {
                        ticks: { color: c.muted, maxRotation: 40, font: { size: 11 } },
                        grid: { display: false },
                    },
                    yVisit: {
                        type: "linear",
                        position: "left",
                        beginAtZero: true,
                        ticks: { color: c.muted, precision: 0 },
                        grid: { color: c.grid },
                        title: { display: true, text: "Kunjungan", color: c.muted, font: { size: 11 } },
                    },
                    yRev: {
                        type: "linear",
                        position: "right",
                        beginAtZero: true,
                        ticks: {
                            color: c.muted,
                            callback: (val) => (val >= 1000000 ? `${(val / 1000000).toFixed(1)} jt` : fmtNumber(val)),
                        },
                        grid: { drawOnChartArea: false },
                        title: { display: true, text: "Pendapatan", color: c.muted, font: { size: 11 } },
                    },
                },
            },
        });
    }

    function renderDoughnut(canvasId, key, labels, values, palette) {
        const canvas = document.getElementById(canvasId);
        if (!canvas || typeof Chart === "undefined") return;
        destroyChart(key);

        const c = chartColors();
        const hasData = values && values.some((v) => Number(v) > 0);
        chartInstances[key] = new Chart(canvas, {
            type: "doughnut",
            data: {
                labels: hasData ? labels : ["Belum ada data"],
                datasets: [{
                    data: hasData ? values : [1],
                    backgroundColor: hasData ? palette : ["#cbd5e1"],
                    borderWidth: 0,
                }],
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: "62%",
                plugins: {
                    legend: {
                        position: "bottom",
                        labels: { color: c.text, boxWidth: 11, padding: 12, font: { size: 11.5 } },
                    },
                },
            },
        });
    }

    function renderMetodeChart(metode) {
        const canvas = document.getElementById("execChartMetodeBayar");
        if (!canvas || typeof Chart === "undefined") return;
        destroyChart("metode");

        const c = chartColors();
        chartInstances.metode = new Chart(canvas, {
            type: "bar",
            data: {
                labels: metode.labels || [],
                datasets: [{
                    label: "Nominal (Rp)",
                    data: metode.values || [],
                    backgroundColor: ["#147a6e", "#eab308", "#10b981", "#0e5a51", "#64748b"],
                    borderRadius: 6,
                    maxBarThickness: 36,
                }],
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        callbacks: {
                            label: (ctx) => ` ${fmtCurrency(ctx.parsed.y)}`,
                        },
                    },
                },
                scales: {
                    x: {
                        ticks: { color: c.muted, font: { size: 11 } },
                        grid: { display: false },
                    },
                    y: {
                        beginAtZero: true,
                        ticks: {
                            color: c.muted,
                            callback: (val) => (val >= 1000000 ? `${(val / 1000000).toFixed(1)} jt` : fmtNumber(val)),
                        },
                        grid: { color: c.grid },
                    },
                },
            },
        });
    }

    function renderDiagnosaChart(items) {
        const canvas = document.getElementById("execChartDiagnosa");
        if (!canvas || typeof Chart === "undefined") return;
        destroyChart("diagnosa");

        const c = chartColors();
        const hasData = items && items.length > 0;
        const labels = hasData
            ? items.map((d) => `${d.kode} - ${d.nama.length > 26 ? d.nama.slice(0, 26) + "…" : d.nama}`)
            : ["Belum ada diagnosa"];
        const values = hasData ? items.map((d) => d.total) : [0];

        chartInstances.diagnosa = new Chart(canvas, {
            type: "bar",
            data: {
                labels,
                datasets: [{
                    label: "Jumlah Kasus",
                    data: values,
                    backgroundColor: "#147a6e",
                    borderRadius: 5,
                    maxBarThickness: 18,
                }],
            },
            options: {
                indexAxis: "y",
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: {
                    x: {
                        beginAtZero: true,
                        ticks: { color: c.muted, precision: 0 },
                        grid: { color: c.grid },
                    },
                    y: {
                        ticks: { color: c.text, font: { size: 11 } },
                        grid: { display: false },
                    },
                },
            },
        });
    }

    function renderTables(tables) {
        const ruanganBody = document.getElementById("tblTopRuangan");
        if (ruanganBody) {
            const rows = tables.top_ruangan || [];
            ruanganBody.innerHTML = rows.length
                ? rows.map((r) => `
                    <tr>
                        <td><strong>${escapeHtml(r.ruangan_nama)}</strong></td>
                        <td><span class="exec-badge exec-badge-info">${escapeHtml(r.instalasi_nama)}</span></td>
                        <td class="num">${fmtNumber(r.kunjungan)}</td>
                        <td class="num">${fmtCurrency(r.pendapatan)}</td>
                    </tr>
                `).join("")
                : `<tr><td colspan="4" class="exec-empty">Belum ada kunjungan pada periode ini.</td></tr>`;
        }

        const dokterBody = document.getElementById("tblTopDokter");
        if (dokterBody) {
            const rows = tables.top_dokter || [];
            dokterBody.innerHTML = rows.length
                ? rows.map((d) => `
                    <tr>
                        <td><strong>${escapeHtml(d.nama_dokter)}</strong></td>
                        <td class="num">${fmtNumber(d.kunjungan)}</td>
                        <td class="num">${fmtCurrency(d.pendapatan)}</td>
                    </tr>
                `).join("")
                : `<tr><td colspan="3" class="exec-empty">Belum ada data dokter pada periode ini.</td></tr>`;
        }

        const bedBody = document.getElementById("tblBedRooms");
        if (bedBody) {
            const rows = tables.bed_rooms || [];
            bedBody.innerHTML = rows.length
                ? rows.map((b) => `
                    <tr>
                        <td><strong>${escapeHtml(b.ruangan_nama)}</strong></td>
                        <td>Kamar ${escapeHtml(b.kamar_kode)}</td>
                        <td class="num">${fmtNumber(b.terisi)} / ${fmtNumber(b.total)}</td>
                        <td>
                            <div class="exec-bed-bar">
                                <div class="exec-bed-track">
                                    <div class="exec-bed-fill ${b.bor_pct >= 80 ? "high" : ""}" style="width: ${Math.min(b.bor_pct, 100)}%;"></div>
                                </div>
                                <span>${b.bor_pct}%</span>
                            </div>
                        </td>
                    </tr>
                `).join("")
                : `<tr><td colspan="4" class="exec-empty">Data kamar/bed belum dikonfigurasi.</td></tr>`;
        }

        const obatBody = document.getElementById("tblExpiringObat");
        if (obatBody) {
            const rows = tables.expiring_obat || [];
            obatBody.innerHTML = rows.length
                ? rows.map((o) => {
                    let badgeCls = "exec-badge-warn";
                    let expLabel = `${o.exp_date} (${o.days_left} hr)`;
                    if (o.days_left < 0) {
                        badgeCls = "exec-badge-danger";
                        expLabel = `${o.exp_date} (ED)`;
                    } else if (o.days_left <= 30) {
                        badgeCls = "exec-badge-danger";
                    }
                    return `
                        <tr>
                            <td><strong>${escapeHtml(o.nama_obat)}</strong></td>
                            <td>${escapeHtml(o.nomor_batch)} <small style="opacity:.7">(${escapeHtml(o.ruangan)})</small></td>
                            <td class="num">${fmtNumber(o.qty_sisa)}</td>
                            <td><span class="exec-badge ${badgeCls}">${escapeHtml(expLabel)}</span></td>
                        </tr>
                    `;
                }).join("")
                : `<tr><td colspan="4" class="exec-empty">Tidak ada stok obat mendekati kedaluwarsa (&le; 90 hari).</td></tr>`;
        }
    }

    function applyDashboardData(data) {
        // Header & Hospital
        const h = data.hospital || {};
        document.getElementById("execHospitalName").textContent = h.nama_rs || "DSmartHealth";
        document.getElementById("execHospitalCode").textContent = `Kode Faskes: ${h.kode_rs || "-"}`;
        document.getElementById("execUserName").textContent = h.display_name || "Admin";
        document.getElementById("execUserRole").textContent = h.role_nama || "Eksekutif";

        // Period
        const p = data.period || {};
        document.getElementById("execPeriodLabel").textContent = p.label || "Periode Terpilih";
        if (p.start_date) document.getElementById("execStartDate").value = p.start_date;
        if (p.end_date) document.getElementById("execEndDate").value = p.end_date;

        const trendSub = document.getElementById("chartTrendSubtitle");
        if (trendSub) {
            trendSub.textContent = p.granularity === "month"
                ? "Agregasi bulanan volume kunjungan dan pendapatan kasir"
                : "Agregasi harian volume kunjungan dan pendapatan kasir";
        }

        // Live Strip
        const live = data.live || {};
        document.getElementById("liveBorPct").textContent = `${live.bor_pct || 0}%`;
        document.getElementById("liveBedCount").textContent = `${fmtNumber(live.bed_terisi)} / ${fmtNumber(live.bed_total)} Bed Terisi`;
        document.getElementById("liveBorBar").style.width = `${Math.min(Number(live.bor_pct || 0), 100)}%`;

        document.getElementById("liveInapAktif").textContent = fmtNumber(live.rawat_inap_aktif);
        document.getElementById("liveBedTersedia").textContent = `${fmtNumber(live.bed_tersedia)} Bed Tersedia`;

        document.getElementById("liveKunjunganToday").textContent = fmtNumber(live.kunjungan_hari_ini);
        document.getElementById("liveAntrianPoli").textContent = `${fmtNumber(live.antrian_pelayanan)} Antrian Aktif`;

        document.getElementById("liveEresepAntrian").textContent = fmtNumber(live.eresep_antrian);
        document.getElementById("liveEresepProses").textContent = `${fmtNumber(live.eresep_diproses)} Sedang Diproses`;

        const waitPenunjang = Number(live.lab_menunggu || 0) + Number(live.rad_menunggu || 0);
        document.getElementById("livePenunjangWait").textContent = fmtNumber(waitPenunjang);
        document.getElementById("livePenunjangDetail").textContent =
            `Lab: ${fmtNumber(live.lab_menunggu)} • Rad: ${fmtNumber(live.rad_menunggu)}`;

        const totalObatWarn = Number(live.obat_expiring_90d || 0) + Number(live.obat_expired || 0);
        document.getElementById("liveObatExpiring").textContent = fmtNumber(totalObatWarn);
        document.getElementById("liveObatExpired").textContent =
            `${fmtNumber(live.obat_expired)} ED • ${fmtNumber(live.obat_expiring_90d)} Akan ED`;

        const patSum = document.getElementById("execPatientSummary");
        if (patSum) {
            patSum.textContent = `Pasien Terdaftar: ${fmtNumber(live.pasien_terdaftar)}`;
        }

        // KPI Cards
        const kpi = data.kpi || {};
        document.getElementById("kpiTotalKunjungan").textContent = fmtNumber(kpi.total_kunjungan);
        document.getElementById("kpiPasienBaru").textContent = fmtNumber(kpi.pasien_baru);
        document.getElementById("kpiPasienLama").textContent = fmtNumber(kpi.pasien_lama);
        setDeltaBadge(document.getElementById("kpiKunjunganDelta"), kpi.kunjungan_delta_pct);

        document.getElementById("kpiTotalPendapatan").textContent = fmtCurrency(kpi.total_pendapatan);
        document.getElementById("kpiRevTindakan").textContent = fmtCurrency(kpi.pendapatan_tindakan);
        document.getElementById("kpiRevObat").textContent = fmtCurrency(kpi.pendapatan_obat);
        setDeltaBadge(document.getElementById("kpiPendapatanDelta"), kpi.pendapatan_delta_pct);

        document.getElementById("kpiAvgTrx").textContent = fmtCurrency(kpi.rata_rata_transaksi);
        document.getElementById("kpiTotalTrx").textContent = `${fmtNumber(kpi.total_transaksi_kasir)} Transaksi`;
        document.getElementById("kpiKlaimBpjs").textContent = fmtCurrency(kpi.klaim_bpjs);
        document.getElementById("kpiKlaimAsuransi").textContent = fmtCurrency(kpi.klaim_asuransi);

        const totalOrders = Number(kpi.total_eresep || 0) + Number(kpi.total_lab || 0) + Number(kpi.total_rad || 0);
        document.getElementById("kpiTotalPenunjang").textContent = fmtNumber(totalOrders);
        document.getElementById("kpiTotalResep").textContent = fmtNumber(kpi.total_eresep);
        document.getElementById("kpiTotalLab").textContent = fmtNumber(kpi.total_lab);
        document.getElementById("kpiTotalRad").textContent = fmtNumber(kpi.total_rad);
        document.getElementById("kpiMasterSdm").textContent =
            `${fmtNumber(live.dokter_aktif)} Dokter • ${fmtNumber(live.pegawai_aktif)} Pegawai`;

        // Charts
        const charts = data.charts || {};
        renderTrendChart(charts.trend || {});
        renderDoughnut(
            "execChartInstalasi",
            "instalasi",
            (charts.instalasi || {}).labels || [],
            (charts.instalasi || {}).values || [],
            ["#147a6e", "#10b981", "#eab308", "#0e5a51", "#2dd4bf", "#64748b"]
        );
        renderDoughnut(
            "execChartCaraBayar",
            "caraBayar",
            (charts.cara_bayar || {}).labels || [],
            (charts.cara_bayar || {}).values || [],
            ["#10b981", "#147a6e", "#eab308", "#0e5a51", "#2dd4bf"]
        );
        renderMetodeChart(charts.metode_pembayaran || {});
        renderDiagnosaChart(charts.top_diagnosa || []);

        // Tables
        renderTables(data.tables || {});
    }

    async function loadDashboard(params = {}) {
        const alertEl = document.getElementById("execAlert");
        if (alertEl) alertEl.hidden = true;

        const qs = new URLSearchParams();
        if (params.start_date && params.end_date) {
            qs.set("start_date", params.start_date);
            qs.set("end_date", params.end_date);
        } else {
            qs.set("period", params.period || activePeriod);
        }

        try {
            const res = await fetch(`/api/dashboard/executive/overview?${qs.toString()}`, {
                headers: { "X-Requested-With": "XMLHttpRequest" },
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                throw new Error(json.message || "Gagal mengambil data dashboard eksekutif");
            }
            window.__execLastData = json;
            applyDashboardData(json);
        } catch (err) {
            if (alertEl) {
                alertEl.textContent = err.message || "Terjadi kesalahan saat memuat dashboard.";
                alertEl.hidden = false;
            }
        }
    }

    // Period pills
    document.querySelectorAll(".exec-pill").forEach((btn) => {
        btn.addEventListener("click", () => {
            document.querySelectorAll(".exec-pill").forEach((b) => b.classList.remove("active"));
            btn.classList.add("active");
            activePeriod = btn.dataset.period || "year";
            loadDashboard({ period: activePeriod });
        });
    });

    // Custom date filter
    const applyCustomBtn = document.getElementById("execApplyCustom");
    if (applyCustomBtn) {
        applyCustomBtn.addEventListener("click", () => {
            const start = document.getElementById("execStartDate").value;
            const end = document.getElementById("execEndDate").value;
            if (!start || !end) return;
            document.querySelectorAll(".exec-pill").forEach((b) => b.classList.remove("active"));
            activePeriod = "custom";
            loadDashboard({ start_date: start, end_date: end });
        });
    }

    // Refresh button
    const refreshBtn = document.getElementById("execRefreshBtn");
    if (refreshBtn) {
        refreshBtn.addEventListener("click", () => {
            if (activePeriod === "custom") {
                loadDashboard({
                    start_date: document.getElementById("execStartDate").value,
                    end_date: document.getElementById("execEndDate").value,
                });
            } else {
                loadDashboard({ period: activePeriod });
            }
        });
    }

    // Quick module chips -> buka modul di sidebar kiri
    document.querySelectorAll(".exec-module-chip").forEach((chip) => {
        chip.addEventListener("click", () => {
            const modId = chip.dataset.quickModuleId;
            if (!modId) return;
            const section = document.querySelector(`.module-section[data-module-id="${CSS.escape(modId)}"]`);
            if (!section) return;
            const title = section.querySelector(".module-title");
            if (title) {
                title.click();
                section.scrollIntoView({ behavior: "smooth", block: "center" });
            }
        });
    });

    // Re-render charts on dark mode toggle so label/grid colors stay legible
    const darkToggle = document.getElementById("darkModeToggle");
    if (darkToggle) {
        darkToggle.addEventListener("click", () => {
            setTimeout(() => {
                if (window.__execLastData) {
                    applyDashboardData(window.__execLastData);
                }
            }, 30);
        });
    }

    updateClock();
    setInterval(updateClock, 30000);
    loadDashboard({ period: activePeriod });
});
