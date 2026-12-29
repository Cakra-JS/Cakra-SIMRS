document.addEventListener("DOMContentLoaded", () => {
    const root = document.getElementById("pendaftaran-dashboard");
    if (!root) return;

    const charts = {};
    let activePeriod = "year";
    let activeLayanan = "ALL";
    let activeStatus = "ALL";

    const DEFAULT_EMPTY_HTML =
        `<tr><td colspan="11" class="pd-empty">Pilih filter lalu klik <strong>Tampilkan</strong> untuk memuat daftar pasien.</td></tr>`;

    const fmt = (v) => new Intl.NumberFormat("id-ID").format(Number(v || 0));

    function escapeHtml(text) {
        const div = document.createElement("div");
        div.textContent = text == null ? "" : String(text);
        return div.innerHTML;
    }

    function chartColors() {
        const dark = document.body.classList.contains("dark-mode");
        return {
            text: dark ? "#cbd5e1" : "#182848",
            muted: dark ? "#94a3b8" : "#64748b",
            grid: dark ? "rgba(148, 163, 184, 0.14)" : "rgba(148, 163, 184, 0.22)",
        };
    }

    function destroyChart(key) {
        if (charts[key]) {
            charts[key].destroy();
            delete charts[key];
        }
    }

    function renderTrendChart(trend) {
        const canvas = document.getElementById("pdChartTrend");
        if (!canvas || typeof Chart === "undefined") return;
        destroyChart("trend");

        const c = chartColors();
        const labels = trend.labels && trend.labels.length ? trend.labels : ["Tidak ada data"];

        charts.trend = new Chart(canvas, {
            type: "bar",
            data: {
                labels,
                datasets: [
                    {
                        label: "Rawat Jalan",
                        data: trend.rawat_jalan || [0],
                        backgroundColor: "#182848",
                        borderRadius: 5,
                        maxBarThickness: 26,
                    },
                    {
                        label: "Rawat Darurat",
                        data: trend.rawat_darurat || [0],
                        backgroundColor: "#f86000",
                        borderRadius: 5,
                        maxBarThickness: 26,
                    },
                    {
                        label: "Rawat Inap",
                        data: trend.rawat_inap || [0],
                        backgroundColor: "#0d9488",
                        borderRadius: 5,
                        maxBarThickness: 26,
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
                },
                scales: {
                    x: {
                        stacked: true,
                        ticks: { color: c.muted, font: { size: 11 } },
                        grid: { display: false },
                    },
                    y: {
                        stacked: true,
                        beginAtZero: true,
                        ticks: { color: c.muted, precision: 0 },
                        grid: { color: c.grid },
                    },
                },
            },
        });
    }

    function renderDoughnut(canvasId, key, labels, values, colors) {
        const canvas = document.getElementById(canvasId);
        if (!canvas || typeof Chart === "undefined") return;
        destroyChart(key);

        const c = chartColors();
        const hasData = values && values.some((v) => Number(v) > 0);
        charts[key] = new Chart(canvas, {
            type: "doughnut",
            data: {
                labels: hasData ? labels : ["Belum ada data"],
                datasets: [{
                    data: hasData ? values : [1],
                    backgroundColor: hasData ? colors : ["#cbd5e1"],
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

    function renderDaerahChart(daerah) {
        const canvas = document.getElementById("pdChartDaerah");
        if (!canvas || typeof Chart === "undefined") return;
        destroyChart("daerah");

        const c = chartColors();
        const hasData = daerah.values && daerah.values.length > 0;
        charts.daerah = new Chart(canvas, {
            type: "bar",
            data: {
                labels: hasData ? daerah.labels : ["Belum ada data"],
                datasets: [{
                    label: "Kunjungan",
                    data: hasData ? daerah.values : [0],
                    backgroundColor: "#182848",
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

    function resetTableToEmpty() {
        const tbody = document.getElementById("pdTableBody");
        if (tbody) tbody.innerHTML = DEFAULT_EMPTY_HTML;
    }

    function renderTable(rows) {
        const tbody = document.getElementById("pdTableBody");
        if (!tbody) return;

        if (!rows || !rows.length) {
            tbody.innerHTML = `<tr><td colspan="11" class="pd-empty">Tidak ada data pasien untuk filter yang dipilih.</td></tr>`;
            return;
        }

        tbody.innerHTML = rows.map((r, idx) => {
            const layananCls = r.kode_layanan === "RD"
                ? "pd-badge-rd"
                : (r.kode_layanan === "RI" ? "pd-badge-ri" : "pd-badge-rj");

            const isBaru = String(r.status_pengunjung || "").toUpperCase() === "PASIEN BARU";
            const statusCls = isBaru ? "pd-badge-baru" : "pd-badge-lama";

            return `
                <tr>
                    <td>${idx + 1}</td>
                    <td>${escapeHtml(r.tanggal)}</td>
                    <td><strong>${escapeHtml(r.nomor_kunjungan)}</strong></td>
                    <td>${escapeHtml(r.no_rm)}</td>
                    <td><strong>${escapeHtml(r.nama_pasien)}</strong></td>
                    <td><span class="pd-badge ${layananCls}">${escapeHtml(r.layanan_nama)}</span></td>
                    <td>${escapeHtml(r.ruangan_nama)}</td>
                    <td>${escapeHtml(r.nama_dokter)}</td>
                    <td><span class="pd-badge ${statusCls}">${escapeHtml(r.status_pengunjung)}</span></td>
                    <td>${escapeHtml(r.cara_bayar)}</td>
                    <td><span class="pd-badge pd-badge-status">${escapeHtml(r.status_layanan)}</span></td>
                </tr>
            `;
        }).join("");
    }

    function setRatioWidth(elId, baru, total) {
        const el = document.getElementById(elId);
        if (!el) return;
        const pct = total > 0 ? Math.round((baru / total) * 100) : 50;
        el.style.width = `${pct}%`;
    }

    function applyData(data) {
        const p = data.period || {};
        document.getElementById("pdPeriodBadge").textContent = p.label || "Periode Terpilih";
        if (p.start_date) document.getElementById("pdStartDate").value = p.start_date;
        if (p.end_date) document.getElementById("pdEndDate").value = p.end_date;

        const trendSub = document.getElementById("pdTrendSubtitle");
        if (trendSub) {
            trendSub.textContent = p.granularity === "month"
                ? "Agregasi bulanan pasien Rawat Jalan, Rawat Darurat, dan Rawat Inap"
                : "Agregasi harian pasien Rawat Jalan, Rawat Darurat, dan Rawat Inap";
        }

        const sum = data.summary || {};
        document.getElementById("pdTotalPendaftaran").textContent = fmt(sum.total_pendaftaran);
        document.getElementById("pdPasienBaru").textContent = fmt(sum.pasien_baru);
        document.getElementById("pdPasienLama").textContent = fmt(sum.pasien_lama);
        document.getElementById("pdPersenBaru").textContent = `${sum.persen_baru || 0}%`;
        document.getElementById("pdPersenLama").textContent = `${sum.persen_lama || 0}%`;
        document.getElementById("pdHariIni").textContent = fmt(sum.kunjungan_hari_ini);
        document.getElementById("pdAntrianAktif").textContent = fmt(sum.antrian_aktif);

        const lay = data.layanan || {};
        const rj = lay.rawat_jalan || {};
        const rd = lay.rawat_darurat || {};
        const ri = lay.rawat_inap || {};

        document.getElementById("pdInapAktifTop").textContent = fmt(ri.sedang_dirawat);

        // Rawat Jalan
        document.getElementById("rjTotal").textContent = fmt(rj.total);
        document.getElementById("rjBaru").textContent = fmt(rj.baru);
        document.getElementById("rjLama").textContent = fmt(rj.lama);
        document.getElementById("rjHariIni").textContent = fmt(rj.hari_ini);
        document.getElementById("rjAntrian").textContent = fmt(rj.antrian_aktif);
        setRatioWidth("rjRatioBaru", rj.baru || 0, rj.total || 0);

        // Rawat Darurat
        document.getElementById("rdTotal").textContent = fmt(rd.total);
        document.getElementById("rdBaru").textContent = fmt(rd.baru);
        document.getElementById("rdLama").textContent = fmt(rd.lama);
        document.getElementById("rdHariIni").textContent = fmt(rd.hari_ini);
        document.getElementById("rdAntrian").textContent = fmt(rd.antrian_aktif);
        setRatioWidth("rdRatioBaru", rd.baru || 0, rd.total || 0);

        // Rawat Inap
        document.getElementById("riTotal").textContent = fmt(ri.total);
        document.getElementById("riBaru").textContent = fmt(ri.baru);
        document.getElementById("riLama").textContent = fmt(ri.lama);
        document.getElementById("riDirawat").textContent = fmt(ri.sedang_dirawat);
        document.getElementById("riBedInfo").textContent = `${fmt(ri.bed_terisi)} / ${fmt(ri.bed_total)}`;
        setRatioWidth("riRatioBaru", ri.baru || 0, ri.total || 0);

        // Charts
        const ch = data.charts || {};
        renderTrendChart(ch.trend || {});

        renderDoughnut(
            "pdChartBaruLama",
            "baruLama",
            ["Pasien Baru", "Pasien Lama"],
            [sum.pasien_baru || 0, sum.pasien_lama || 0],
            ["#f86000", "#182848"]
        );

        renderDoughnut(
            "pdChartLayanan",
            "layanan",
            ["Rawat Jalan", "Rawat Darurat", "Rawat Inap"],
            [rj.total || 0, rd.total || 0, ri.total || 0],
            ["#182848", "#f86000", "#0d9488"]
        );

        renderDoughnut(
            "pdChartPenjamin",
            "penjamin",
            (ch.penjamin || {}).labels || [],
            (ch.penjamin || {}).values || [],
            ["#f86000", "#182848", "#334e86", "#0d9488", "#fb923c"]
        );

        renderDaerahChart(ch.daerah || {});
    }

    function buildPeriodParams() {
        const qs = new URLSearchParams();
        if (activePeriod === "custom") {
            const s = document.getElementById("pdStartDate").value;
            const e = document.getElementById("pdEndDate").value;
            if (s && e) {
                qs.set("start_date", s);
                qs.set("end_date", e);
            } else {
                qs.set("period", "year");
            }
        } else {
            qs.set("period", activePeriod);
        }
        return qs;
    }

    async function loadDashboard() {
        const alertEl = document.getElementById("pdAlert");
        if (alertEl) alertEl.hidden = true;

        const qs = buildPeriodParams();

        try {
            const res = await fetch(`/api/dashboard/pendaftaran/overview?${qs.toString()}`, {
                headers: { "X-Requested-With": "XMLHttpRequest" },
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                throw new Error(json.message || "Gagal memuat data dashboard pendaftaran");
            }
            window.__pdLastData = json;
            applyData(json);
        } catch (err) {
            if (alertEl) {
                alertEl.textContent = err.message || "Terjadi kesalahan saat mengambil data.";
                alertEl.hidden = false;
            }
        }
    }

    async function loadPasienList() {
        const alertEl = document.getElementById("pdAlert");
        if (alertEl) alertEl.hidden = true;

        const submitBtn = document.getElementById("pdSubmitListBtn");
        const tbody = document.getElementById("pdTableBody");

        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = "Memuat...";
        }
        if (tbody) {
            tbody.innerHTML = `<tr><td colspan="11" class="pd-empty">Memuat daftar pasien...</td></tr>`;
        }

        const qs = buildPeriodParams();
        qs.set("layanan", activeLayanan);
        qs.set("status", activeStatus);

        const qSearch = (document.getElementById("pdSearchInput")?.value || "").trim();
        if (qSearch) qs.set("search", qSearch);

        try {
            const res = await fetch(`/api/dashboard/pendaftaran/pasien_list?${qs.toString()}`, {
                headers: { "X-Requested-With": "XMLHttpRequest" },
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                throw new Error(json.message || "Gagal memuat daftar pasien");
            }
            renderTable(json.pasien_list || []);
        } catch (err) {
            resetTableToEmpty();
            if (alertEl) {
                alertEl.textContent = err.message || "Terjadi kesalahan saat memuat daftar pasien.";
                alertEl.hidden = false;
            }
        } finally {
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = "Tampilkan";
            }
        }
    }

    // Period pills (hanya memuat ringkasan & grafik; tabel tetap kosong sampai disubmit)
    document.querySelectorAll(".pd-pill").forEach((btn) => {
        btn.addEventListener("click", () => {
            document.querySelectorAll(".pd-pill").forEach((b) => b.classList.remove("active"));
            btn.classList.add("active");
            activePeriod = btn.dataset.period || "year";
            resetTableToEmpty();
            loadDashboard();
        });
    });

    // Custom date filter
    document.getElementById("pdApplyCustom")?.addEventListener("click", () => {
        const s = document.getElementById("pdStartDate").value;
        const e = document.getElementById("pdEndDate").value;
        if (!s || !e) return;
        document.querySelectorAll(".pd-pill").forEach((b) => b.classList.remove("active"));
        activePeriod = "custom";
        resetTableToEmpty();
        loadDashboard();
    });

    document.getElementById("pdRefreshBtn")?.addEventListener("click", () => {
        resetTableToEmpty();
        loadDashboard();
    });

    // Tab layanan (pilih saja, query dieksekusi saat submit)
    document.querySelectorAll(".pd-tab").forEach((tab) => {
        tab.addEventListener("click", () => {
            document.querySelectorAll(".pd-tab").forEach((t) => t.classList.remove("active"));
            tab.classList.add("active");
            activeLayanan = tab.dataset.layanan || "ALL";
        });
    });

    // Filter pasien baru/lama (pilih saja, query dieksekusi saat submit)
    document.getElementById("pdFilterStatus")?.addEventListener("change", (e) => {
        activeStatus = e.target.value || "ALL";
    });

    // Trigger load daftar pasien hanya saat form di-submit
    document.getElementById("pdListForm")?.addEventListener("submit", (e) => {
        e.preventDefault();
        loadPasienList();
    });

    // Kosongkan tabel & reset filter
    document.getElementById("pdClearListBtn")?.addEventListener("click", () => {
        activeLayanan = "ALL";
        activeStatus = "ALL";
        document.querySelectorAll(".pd-tab").forEach((t) => {
            t.classList.toggle("active", t.dataset.layanan === "ALL");
        });
        const statusSel = document.getElementById("pdFilterStatus");
        if (statusSel) statusSel.value = "ALL";
        const searchInp = document.getElementById("pdSearchInput");
        if (searchInp) searchInp.value = "";
        resetTableToEmpty();
    });

    // Re-render chart warna saat Dark Mode diubah
    document.getElementById("darkModeToggle")?.addEventListener("click", () => {
        setTimeout(() => {
            if (window.__pdLastData) applyData(window.__pdLastData);
        }, 30);
    });

    loadDashboard();
});
