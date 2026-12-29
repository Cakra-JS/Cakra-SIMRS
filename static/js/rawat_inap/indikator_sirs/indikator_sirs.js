/* =====================================================================
   DASHBOARD INDIKATOR RAWAT INAP (SIRS) — FRONTEND CONTROLLER
   ===================================================================== */
(function () {
    "use strict";

    const API_BASE = "/api/rawat_inap/indikator_sirs";

    const state = {
        rsInfo: { nama_rs: "DSmartHealth Hospital", kode_rs: "-" },
        rooms: [],
        patients: [],
        trendChart: null,
        roomsChart: null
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
        const toast = el("sirsToast");
        if (!toast) return;
        toast.textContent = msg;
        toast.className = "sirs-toast" + (isError ? " is-error" : "");
        toast.style.display = "block";
        clearTimeout(toast._timer);
        toast._timer = setTimeout(() => {
            toast.style.display = "none";
        }, 3400);
    }

    async function apiFetch(url) {
        const headers = { "X-DSH-REQUEST": "1" };
        if (window.DSH_CSRF_TOKEN) {
            headers["X-CSRF-Token"] = window.DSH_CSRF_TOKEN;
        }
        const res = await fetch(url, { headers });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.success === false) {
            throw new Error(data.message || data.msg || ("HTTP " + res.status));
        }
        return data;
    }

    function fmtNum(val, decimals) {
        const num = Number(val || 0);
        if (typeof decimals === "number") {
            return num.toFixed(decimals);
        }
        return num.toLocaleString("id-ID");
    }

    function toIsoDate(d) {
        const yr = d.getFullYear();
        const mo = String(d.getMonth() + 1).padStart(2, "0");
        const dy = String(d.getDate()).padStart(2, "0");
        return yr + "-" + mo + "-" + dy;
    }

    function applyPreset(presetKey) {
        const now = new Date();
        let start = new Date(now.getFullYear(), now.getMonth(), 1);
        let end = new Date(now.getFullYear(), now.getMonth(), now.getDate());

        if (presetKey === "last_month") {
            start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
            end = new Date(now.getFullYear(), now.getMonth(), 0);
        } else if (presetKey === "quarter") {
            start = new Date(now.getFullYear(), now.getMonth() - 2, 1);
        } else if (presetKey === "this_year") {
            start = new Date(now.getFullYear(), 0, 1);
        }

        if (el("sirsStartDate")) el("sirsStartDate").value = toIsoDate(start);
        if (el("sirsEndDate")) el("sirsEndDate").value = toIsoDate(end);

        document.querySelectorAll(".sirs-preset-btn").forEach((btn) => {
            btn.classList.toggle("is-active", btn.getAttribute("data-preset") === presetKey);
        });
    }

    function setBadge(id, stObj) {
        const badge = el(id);
        if (!badge) return;
        const info = stObj || { badge: "-", tone: "muted" };
        badge.textContent = info.badge || "-";
        badge.className = "sirs-status-badge tone-" + (info.tone || "muted");
    }

    function renderSummary(s) {
        if (!s) return;
        if (el("censusBeds")) el("censusBeds").textContent = fmtNum(s.beds);
        if (el("censusDays")) el("censusDays").textContent = fmtNum(s.period_days) + " hr";
        if (el("censusHP")) el("censusHP").textContent = fmtNum(s.hari_perawatan);
        if (el("censusMasuk")) el("censusMasuk").textContent = fmtNum(s.pasien_masuk);
        if (el("censusKeluar")) el("censusKeluar").textContent = fmtNum(s.pasien_keluar);
        if (el("censusAktif")) el("censusAktif").textContent = fmtNum(s.pasien_masih_dirawat);
        if (el("censusMatiLt48")) el("censusMatiLt48").textContent = fmtNum(s.mati_kurang_48);
        if (el("censusMatiGe48")) el("censusMatiGe48").textContent = fmtNum(s.mati_lebih_48);

        if (el("valBOR")) el("valBOR").textContent = fmtNum(s.bor, 2);
        if (el("valALOS")) el("valALOS").textContent = fmtNum(s.alos, 2);
        if (el("valTOI")) el("valTOI").textContent = fmtNum(s.toi, 2);
        if (el("valBTO")) el("valBTO").textContent = fmtNum(s.bto, 2);
        if (el("valNDR")) el("valNDR").textContent = fmtNum(s.ndr, 2);
        if (el("valGDR")) el("valGDR").textContent = fmtNum(s.gdr, 2);

        if (el("metaBOR")) el("metaBOR").textContent = "HP: " + fmtNum(s.hari_perawatan) + " | TT×Hr: " + fmtNum(s.tt_hari);
        if (el("metaALOS")) el("metaALOS").textContent = "LD: " + fmtNum(s.lama_dirawat) + " hr | Keluar: " + fmtNum(s.pasien_keluar);
        if (el("metaTOI")) el("metaTOI").textContent = "Sisa TT-Hr: " + fmtNum((s.tt_hari || 0) - (s.hari_perawatan || 0)) + " | Keluar: " + fmtNum(s.pasien_keluar);
        if (el("metaBTO")) el("metaBTO").textContent = "Proyeksi Tahunan: ~" + fmtNum(s.bto_tahunan, 1) + "x/thn";
        if (el("metaNDR")) el("metaNDR").textContent = "Mati >=48j: " + fmtNum(s.mati_lebih_48) + " | Keluar: " + fmtNum(s.pasien_keluar);
        if (el("metaGDR")) el("metaGDR").textContent = "Total Mati: " + fmtNum(s.mati_total) + " | Keluar: " + fmtNum(s.pasien_keluar);

        const st = s.statuses || {};
        setBadge("badgeBOR", st.BOR);
        setBadge("badgeALOS", st.ALOS);
        setBadge("badgeTOI", st.TOI);
        setBadge("badgeBTO", st.BTO);
        setBadge("badgeNDR", st.NDR);
        setBadge("badgeGDR", st.GDR);

        if (el("sirsPrintHospital")) {
            el("sirsPrintHospital").textContent =
                (state.rsInfo.nama_rs || "DSmartHealth") + " (Kode RS: " + (state.rsInfo.kode_rs || "-") + ")";
        }
        if (el("sirsPrintPeriode")) {
            el("sirsPrintPeriode").textContent =
                "Periode Laporan: " + (s.start_date || "-") + " s/d " + (s.end_date || "-") + " (" + (s.period_days || 0) + " hari)";
        }
    }

    function renderCharts(trend, rooms) {
        if (typeof Chart === "undefined") return;

        // 1. Trend Chart (BOR, ALOS, TOI)
        const ctxTrend = el("chartSirsTrend");
        if (ctxTrend) {
            if (state.trendChart) state.trendChart.destroy();
            const labels = (trend || []).map((t) => t.label || t.bulan);
            state.trendChart = new Chart(ctxTrend, {
                type: "line",
                data: {
                    labels,
                    datasets: [
                        {
                            label: "BOR (%)",
                            data: (trend || []).map((t) => Number(t.bor || 0)),
                            borderColor: "#0e5a51",
                            backgroundColor: "rgba(14, 90, 81, 0.14)",
                            tension: 0.3,
                            fill: true,
                            yAxisID: "yBor"
                        },
                        {
                            label: "ALOS (hari)",
                            data: (trend || []).map((t) => Number(t.alos || 0)),
                            borderColor: "#2563eb",
                            backgroundColor: "#2563eb",
                            tension: 0.25,
                            fill: false,
                            yAxisID: "yDays"
                        },
                        {
                            label: "TOI (hari)",
                            data: (trend || []).map((t) => Number(t.toi || 0)),
                            borderColor: "#d97706",
                            backgroundColor: "#d97706",
                            borderDash: [5, 4],
                            tension: 0.25,
                            fill: false,
                            yAxisID: "yDays"
                        }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    interaction: { mode: "index", intersect: false },
                    scales: {
                        yBor: {
                            type: "linear",
                            position: "left",
                            beginAtZero: true,
                            suggestedMax: 100,
                            title: { display: true, text: "BOR (%)" }
                        },
                        yDays: {
                            type: "linear",
                            position: "right",
                            beginAtZero: true,
                            grid: { drawOnChartArea: false },
                            title: { display: true, text: "Hari (ALOS / TOI)" }
                        }
                    }
                }
            });
        }

        // 2. Per-Room Comparison Bar Chart
        const ctxRooms = el("chartSirsRooms");
        if (ctxRooms) {
            if (state.roomsChart) state.roomsChart.destroy();
            const roomLabels = (rooms || []).map((r) => r.ruangan_nama);
            const borData = (rooms || []).map((r) => Number(r.bor || 0));
            const outData = (rooms || []).map((r) => Number(r.pasien_keluar || 0));

            state.roomsChart = new Chart(ctxRooms, {
                type: "bar",
                data: {
                    labels: roomLabels,
                    datasets: [
                        {
                            label: "BOR (%)",
                            data: borData,
                            backgroundColor: borData.map((v) =>
                                v > 85 ? "#dc2626" : v >= 60 ? "#147a6e" : "#f59e0b"
                            ),
                            borderRadius: 6
                        },
                        {
                            label: "Pasien Keluar (D)",
                            data: outData,
                            backgroundColor: "#3b82f6",
                            borderRadius: 6
                        }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    scales: {
                        y: { beginAtZero: true }
                    }
                }
            });
        }
    }

    function renderRoomsTable(rooms, summary) {
        const tbody = el("sirsRoomBody");
        const tfoot = el("sirsRoomFoot");
        const pill = el("sirsRoomCountPill");
        if (pill) pill.textContent = (rooms ? rooms.length : 0) + " ruangan";
        if (!tbody) return;

        if (!rooms || !rooms.length) {
            tbody.innerHTML = '<tr><td colspan="15" class="sirs-empty-cell">Tidak ada ruangan rawat inap pada filter ini.</td></tr>';
            if (tfoot) tfoot.innerHTML = "";
            return;
        }

        tbody.innerHTML = rooms.map((r, idx) => {
            const borTone = r.bor > 85 ? "danger" : (r.bor >= 60 ? "good" : "warn");
            return (
                "<tr>" +
                    "<td>" + (idx + 1) + "</td>" +
                    "<td><strong>" + esc(r.ruangan_nama) + "</strong></td>" +
                    "<td>" + esc(r.kelas_nama) + "</td>" +
                    '<td class="num">' + fmtNum(r.beds) + "</td>" +
                    '<td class="num">' + fmtNum(r.hari_perawatan) + "</td>" +
                    '<td class="num">' + fmtNum(r.pasien_keluar) + "</td>" +
                    '<td class="num">' + fmtNum(r.lama_dirawat) + "</td>" +
                    '<td class="num">' + fmtNum(r.mati_kurang_48) + "</td>" +
                    '<td class="num">' + fmtNum(r.mati_lebih_48) + "</td>" +
                    '<td class="num"><span class="sirs-chip sirs-chip-' + borTone + '">' + fmtNum(r.bor, 2) + "%</span></td>" +
                    '<td class="num">' + fmtNum(r.alos, 2) + "</td>" +
                    '<td class="num">' + fmtNum(r.toi, 2) + "</td>" +
                    '<td class="num">' + fmtNum(r.bto, 2) + "</td>" +
                    '<td class="num">' + fmtNum(r.ndr, 2) + "</td>" +
                    '<td class="num">' + fmtNum(r.gdr, 2) + "</td>" +
                "</tr>"
            );
        }).join("");

        if (tfoot && summary) {
            tfoot.innerHTML =
                "<tr>" +
                    '<td colspan="3">TOTAL / RATA-RATA RUMAH SAKIT</td>' +
                    '<td class="num">' + fmtNum(summary.beds) + "</td>" +
                    '<td class="num">' + fmtNum(summary.hari_perawatan) + "</td>" +
                    '<td class="num">' + fmtNum(summary.pasien_keluar) + "</td>" +
                    '<td class="num">' + fmtNum(summary.lama_dirawat) + "</td>" +
                    '<td class="num">' + fmtNum(summary.mati_kurang_48) + "</td>" +
                    '<td class="num">' + fmtNum(summary.mati_lebih_48) + "</td>" +
                    '<td class="num">' + fmtNum(summary.bor, 2) + "%</td>" +
                    '<td class="num">' + fmtNum(summary.alos, 2) + "</td>" +
                    '<td class="num">' + fmtNum(summary.toi, 2) + "</td>" +
                    '<td class="num">' + fmtNum(summary.bto, 2) + "</td>" +
                    '<td class="num">' + fmtNum(summary.ndr, 2) + "</td>" +
                    '<td class="num">' + fmtNum(summary.gdr, 2) + "</td>" +
                "</tr>";
        }
    }

    function renderPatientsTable() {
        const tbody = el("sirsPatientBody");
        const pill = el("sirsPatientCountPill");
        const mode = el("sirsDetailFilter") ? el("sirsDetailFilter").value : "ALL";

        let list = state.patients || [];
        if (mode === "DEAD") {
            list = list.filter((p) => p.kategori === "MATI_LT_48" || p.kategori === "MATI_GE_48");
        } else if (mode === "LONG") {
            list = list.filter((p) => Number(p.lama_dirawat || 0) >= 10);
        }

        if (pill) pill.textContent = list.length + " pasien";
        if (!tbody) return;

        if (!list.length) {
            tbody.innerHTML = '<tr><td colspan="8" class="sirs-empty-cell">Tidak ada pasien keluar pada kriteria ini.</td></tr>';
            return;
        }

        tbody.innerHTML = list.map((p, idx) => {
            let catChip = '<span class="sirs-chip sirs-chip-hidup">Keluar Hidup</span>';
            if (p.kategori === "MATI_GE_48") {
                catChip = '<span class="sirs-chip sirs-chip-danger">Mati &ge; 48 Jam (NDR &amp; GDR)</span>';
            } else if (p.kategori === "MATI_LT_48") {
                catChip = '<span class="sirs-chip sirs-chip-warn">Mati &lt; 48 Jam (GDR)</span>';
            }
            return (
                "<tr>" +
                    "<td>" + (idx + 1) + "</td>" +
                    "<td><strong>" + esc(p.no_rm) + "</strong><div style=\"font-size:11px;color:#64748b;\">" + esc(p.nomor_kunjungan) + "</div></td>" +
                    "<td><strong>" + esc(p.nama_pasien) + "</strong></td>" +
                    "<td>" + esc(p.ruangan) + "<div style=\"font-size:11px;color:#64748b;\">" + esc(p.dpjp) + "</div></td>" +
                    "<td>" + esc(p.tanggal_masuk) + "<div style=\"font-size:11px;color:#64748b;\">&rarr; " + esc(p.tanggal_keluar) + "</div></td>" +
                    '<td class="num"><strong>' + fmtNum(p.lama_dirawat) + " hr</strong></td>" +
                    "<td>" + esc(p.cara_kondisi_keluar) + "</td>" +
                    "<td>" + catChip + "</td>" +
                "</tr>"
            );
        }).join("");
    }

    function buildQueryParams() {
        const params = new URLSearchParams();
        if (el("sirsStartDate") && el("sirsStartDate").value) params.set("start_date", el("sirsStartDate").value);
        if (el("sirsEndDate") && el("sirsEndDate").value) params.set("end_date", el("sirsEndDate").value);
        if (el("sirsFilterRuangan") && el("sirsFilterRuangan").value) params.set("ruangan_id", el("sirsFilterRuangan").value);
        if (el("sirsFilterKelas") && el("sirsFilterKelas").value) params.set("kelas_id", el("sirsFilterKelas").value);
        if (el("sirsTrendMonths") && el("sirsTrendMonths").value) params.set("trend_months", el("sirsTrendMonths").value);
        return params.toString();
    }

    async function loadRekap() {
        const tbody = el("sirsRoomBody");
        if (tbody) {
            tbody.innerHTML = '<tr><td colspan="15" class="sirs-empty-cell">Menghitung indikator SIRS...</td></tr>';
        }
        try {
            const data = await apiFetch(API_BASE + "/rekap?" + buildQueryParams());
            state.rooms = data.rooms || [];
            state.patients = data.discharged_patients || [];
            renderSummary(data.summary);
            renderCharts(data.trend || [], state.rooms);
            renderRoomsTable(state.rooms, data.summary);
            renderPatientsTable();
        } catch (err) {
            showToast("Gagal menghitung indikator SIRS: " + err.message, true);
        }
    }

    function bindEvents() {
        document.querySelectorAll(".sirs-preset-btn").forEach((btn) => {
            btn.addEventListener("click", function () {
                applyPreset(btn.getAttribute("data-preset"));
                loadRekap();
            });
        });

        const form = el("sirsFilterForm");
        if (form) {
            form.addEventListener("submit", function (e) {
                e.preventDefault();
                loadRekap();
            });
        }

        const detailFilter = el("sirsDetailFilter");
        if (detailFilter) {
            detailFilter.addEventListener("change", renderPatientsTable);
        }

        const btnPrint = el("btnSirsPrint");
        if (btnPrint) {
            btnPrint.addEventListener("click", function () {
                window.print();
            });
        }

        const btnExcel = el("btnSirsExcel");
        if (btnExcel) {
            btnExcel.addEventListener("click", async function () {
                btnExcel.disabled = true;
                try {
                    const headers = { "X-DSH-REQUEST": "1" };
                    if (window.DSH_CSRF_TOKEN) {
                        headers["X-CSRF-Token"] = window.DSH_CSRF_TOKEN;
                    }
                    const res = await fetch(API_BASE + "/export_excel?" + buildQueryParams(), { headers });
                    if (!res.ok) {
                        const errJson = await res.json().catch(() => ({}));
                        throw new Error(errJson.message || errJson.msg || ("HTTP " + res.status));
                    }
                    const blob = await res.blob();
                    const urlObj = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    const sDate = el("sirsStartDate") ? el("sirsStartDate").value : "rekap";
                    const eDate = el("sirsEndDate") ? el("sirsEndDate").value : "sirs";
                    a.href = urlObj;
                    a.download = "Laporan_SIRS_Rawat_Inap_" + sDate + "_sd_" + eDate + ".xlsx";
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    URL.revokeObjectURL(urlObj);
                } catch (err) {
                    showToast("Gagal export Excel: " + err.message, true);
                } finally {
                    btnExcel.disabled = false;
                }
            });
        }
    }

    async function init() {
        bindEvents();
        try {
            const data = await apiFetch(API_BASE + "/init");
            state.rsInfo = data.rs_info || state.rsInfo;
            if (el("sirsHospitalSubtitle") && state.rsInfo.nama_rs) {
                el("sirsHospitalSubtitle").textContent =
                    state.rsInfo.nama_rs + " — Pelaporan Kemenkes SIRS RL 1.2 (BOR, ALOS, TOI, BTO, NDR, GDR).";
            }

            if (el("sirsStartDate") && !el("sirsStartDate").value) {
                el("sirsStartDate").value = data.default_start || "";
            }
            if (el("sirsEndDate") && !el("sirsEndDate").value) {
                el("sirsEndDate").value = data.default_end || "";
            }

            const rSelect = el("sirsFilterRuangan");
            if (rSelect && Array.isArray(data.ruangan_list)) {
                data.ruangan_list.forEach((r) => {
                    const opt = document.createElement("option");
                    opt.value = String(r.id);
                    opt.textContent = r.nama || ("Ruangan #" + r.id);
                    rSelect.appendChild(opt);
                });
            }

            const kSelect = el("sirsFilterKelas");
            if (kSelect && Array.isArray(data.kelas_list)) {
                data.kelas_list.forEach((k) => {
                    const opt = document.createElement("option");
                    opt.value = String(k.id);
                    opt.textContent = k.nama || ("Kelas #" + k.id);
                    kSelect.appendChild(opt);
                });
            }

            await loadRekap();
        } catch (err) {
            showToast("Gagal memuat inisialisasi SIRS: " + err.message, true);
        }
    }

    document.addEventListener("DOMContentLoaded", init);
})();
