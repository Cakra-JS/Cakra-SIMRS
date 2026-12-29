/* =====================================================================
   MONITORING PASIEN PULANG & RENCANA PULANG — FRONTEND CONTROLLER
   ===================================================================== */
(function () {
    "use strict";

    const API_BASE = "/api/rawat_inap/monitoring_pulang";

    const state = {
        defaults: { start_date: "", end_date: "" },
        items: [],
        refreshTimer: null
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
        const toast = el("mpToast");
        if (!toast) return;
        toast.textContent = msg;
        toast.className = "mp-toast" + (isError ? " is-error" : "");
        toast.style.display = "block";
        clearTimeout(toast._timer);
        toast._timer = setTimeout(() => {
            toast.style.display = "none";
        }, 3400);
    }

    async function apiFetch(url, options) {
        const headers = { ...(options && options.headers ? options.headers : {}) };
        if (options && options.body && !headers["Content-Type"]) {
            headers["Content-Type"] = "application/json";
        }
        headers["X-DSH-REQUEST"] = "1";
        if (window.DSH_CSRF_TOKEN) {
            headers["X-CSRF-Token"] = window.DSH_CSRF_TOKEN;
        }
        const res = await fetch(url, { ...(options || {}), headers });
        const rawText = await res.text();
        let data = {};
        try {
            data = rawText ? JSON.parse(rawText) : {};
        } catch (_err) {
            data = {};
        }
        if (!res.ok || data.success === false) {
            throw new Error(data.message || data.msg || ("HTTP " + res.status));
        }
        return data;
    }

    function updateActiveKpi(stageVal) {
        const norm = String(stageVal || "").toUpperCase();
        document.querySelectorAll(".mp-kpi-card").forEach((card) => {
            const target = String(card.getAttribute("data-stage") || "").toUpperCase();
            card.classList.toggle("is-active", target === norm);
        });
    }

    function renderKpi(kpi) {
        if (!kpi) return;
        if (el("mpKpiTotal")) el("mpKpiTotal").textContent = String(kpi.total || 0);
        if (el("mpKpiFarmasi")) el("mpKpiFarmasi").textContent = String(kpi.menunggu_farmasi || 0);
        if (el("mpKpiKasir")) el("mpKpiKasir").textContent = String(kpi.menunggu_kasir || 0);
        if (el("mpKpiBed")) el("mpKpiBed").textContent = String(kpi.proses_bed || 0);
        if (el("mpKpiTat")) el("mpKpiTat").textContent = kpi.avg_tat_label || "-";
        if (el("mpKpiSelesai")) el("mpKpiSelesai").textContent = String(kpi.selesai || 0);
    }

    function stepClass(stateType) {
        if (stateType === "SELESAI" || stateType === "LUNAS" || stateType === "SIAP") {
            return "is-done";
        }
        if (stateType === "CLEANING") {
            return "is-cleaning";
        }
        if (stateType === "PROSES" || stateType === "MENUNGGU" || stateType === "TERISI") {
            return "is-wait";
        }
        return "";
    }

    function renderTable(items) {
        const tbody = el("mpTableBody");
        const pill = el("mpTableCountPill");
        if (pill) pill.textContent = (items ? items.length : 0) + " pasien";
        if (!tbody) return;

        if (!items || !items.length) {
            tbody.innerHTML = '<tr><td colspan="6" class="mp-empty-cell">Belum ada pasien dengan rencana / ACC pulang pada filter ini.</td></tr>';
            return;
        }

        tbody.innerHTML = items.map((item, idx) => {
            const farmCls = stepClass(item.farmasi_state);
            const kasirCls = stepClass(item.kasir_state);
            const bedCls = stepClass(item.bed_state);

            const tatCls = item.overall_stage === "SELESAI"
                ? "is-done"
                : (item.tat_sla_warn ? "is-warn" : "");

            const btns = [];
            if (item.kasir_state !== "LUNAS") {
                btns.push(
                    '<button type="button" class="mp-btn mp-btn-sm mp-btn-outline" data-action="kasir-clearance" data-id="' + item.kunjungan_inap_id + '">💳 Clearance Kasir</button>'
                );
            }
            if (item.bed_state === "TERISI") {
                btns.push(
                    '<button type="button" class="mp-btn mp-btn-sm mp-btn-amber" data-action="bed-cleaning" data-id="' + item.kunjungan_inap_id + '">🧹 Kosongkan &amp; Cleaning Bed</button>'
                );
            } else if (item.bed_state === "CLEANING") {
                btns.push(
                    '<button type="button" class="mp-btn mp-btn-sm mp-btn-success" data-action="bed-ready" data-id="' + item.kunjungan_inap_id + '">✓ Bed Siap Pakai</button>'
                );
            } else {
                btns.push('<span class="mp-sub" style="color:#15803d;font-weight:700;">✓ Alur Pulang Selesai</span>');
            }

            return (
                "<tr>" +
                    "<td>" + (idx + 1) + "</td>" +
                    "<td>" +
                        "<strong>" + esc(item.nama_pasien) + "</strong>" +
                        '<div class="mp-sub">RM: ' + esc(item.no_rm) + " | " + esc(item.nomor_kunjungan) + "</div>" +
                        '<span class="mp-room-pill">' + esc(item.ruangan) + " &bull; " + esc(item.kamar_kode) + " / Bed " + esc(item.no_bed) + "</span>" +
                        '<div class="mp-sub">Penjamin: ' + esc(item.penjamin) + "</div>" +
                    "</td>" +
                    "<td>" +
                        "<div><strong>DPJP:</strong> " + esc(item.dpjp) + "</div>" +
                        '<div class="mp-sub">ACC/Rencana: <strong>' + esc(item.acc_pulang_at) + "</strong></div>" +
                        '<div class="mp-sub">Cara Pulang: ' + esc(item.cara_kondisi_pulang) + "</div>" +
                        (item.catatan_pulang ? '<div class="mp-sub">Catatan: ' + esc(item.catatan_pulang) + "</div>" : "") +
                    "</td>" +
                    "<td>" +
                        '<div class="mp-pipeline">' +
                            '<div class="mp-step-row ' + farmCls + '"><span class="mp-step-title">💊 Farmasi</span><span>' + esc(item.farmasi_label) + "</span></div>" +
                            '<div class="mp-step-row ' + kasirCls + '"><span class="mp-step-title">💳 Kasir</span><span>' + esc(item.kasir_label) + "</span></div>" +
                            '<div class="mp-step-row ' + bedCls + '"><span class="mp-step-title">🛏️ Bed (' + esc(item.status_bed) + ')</span><span>' + esc(item.bed_label) + "</span></div>" +
                        "</div>" +
                    "</td>" +
                    "<td>" +
                        '<span class="mp-tat-badge ' + tatCls + '">' + esc(item.tat_label || "-") + "</span>" +
                        '<div class="mp-sub">' + (item.overall_stage === "SELESAI" ? "TAT Selesai" : "Berjalan") + "</div>" +
                    "</td>" +
                    "<td>" +
                        '<div class="mp-actions-col">' + btns.join("") + "</div>" +
                    "</td>" +
                "</tr>"
            );
        }).join("");
    }

    async function loadList() {
        const params = new URLSearchParams();
        if (el("mpFilterStart") && el("mpFilterStart").value) params.set("start_date", el("mpFilterStart").value);
        if (el("mpFilterEnd") && el("mpFilterEnd").value) params.set("end_date", el("mpFilterEnd").value);
        if (el("mpFilterRuangan") && el("mpFilterRuangan").value) params.set("ruangan_id", el("mpFilterRuangan").value);
        const stageVal = el("mpFilterStage") ? el("mpFilterStage").value : "";
        if (stageVal) params.set("stage", stageVal);
        if (el("mpFilterSearch") && el("mpFilterSearch").value.trim()) params.set("q", el("mpFilterSearch").value.trim());

        updateActiveKpi(stageVal);

        try {
            const data = await apiFetch(API_BASE + "/list?" + params.toString());
            state.items = Array.isArray(data.items) ? data.items : [];
            renderKpi(data.kpi);
            renderTable(state.items);
        } catch (err) {
            showToast("Gagal memuat monitoring pulang: " + err.message, true);
        }
    }

    async function loadActivePatientsForAcc(q) {
        const select = el("mpAccSelectPasien");
        if (!select) return;
        select.innerHTML = '<option value="">-- Memuat pasien aktif... --</option>';
        try {
            const data = await apiFetch(API_BASE + "/pasien-aktif?q=" + encodeURIComponent(q || ""));
            const list = Array.isArray(data.items) ? data.items : [];
            if (!list.length) {
                select.innerHTML = '<option value="">Tidak ada pasien rawat inap aktif ditemukan</option>';
                return;
            }
            select.innerHTML = '<option value="">-- Pilih Pasien Rawat Inap --</option>';
            list.forEach((p) => {
                const opt = document.createElement("option");
                opt.value = String(p.kunjungan_inap_id);
                opt.textContent = p.no_rm + " - " + p.nama_pasien + " (" + p.ruangan + " | " + p.kamar_bed + ")";
                select.appendChild(opt);
            });
        } catch (err) {
            select.innerHTML = '<option value="">-- Gagal memuat pasien aktif (klik Cari untuk coba lagi) --</option>';
            showToast("Gagal memuat daftar pasien aktif: " + err.message, true);
        }
    }

    async function submitAccPulang() {
        const inapId = el("mpAccSelectPasien") ? el("mpAccSelectPasien").value : "";
        if (!inapId) {
            showToast("Pilih pasien rawat inap terlebih dahulu.", true);
            return;
        }
        const btn = el("btnMpAccSubmit");
        if (btn) btn.disabled = true;
        try {
            const data = await apiFetch(API_BASE + "/acc-pulang", {
                method: "POST",
                body: JSON.stringify({
                    kunjungan_inap_id: Number(inapId),
                    perlu_obat_pulang: el("mpAccPerluObat") ? el("mpAccPerluObat").checked : true,
                    catatan_pulang: el("mpAccCatatan") ? el("mpAccCatatan").value.trim() : ""
                })
            });
            el("modalMpAcc").style.display = "none";
            showToast(data.msg || "ACC Pulang DPJP berhasil disimpan.");
            await loadList();
        } catch (err) {
            showToast(err.message, true);
        } finally {
            if (btn) btn.disabled = false;
        }
    }

    async function triggerAction(action, inapId) {
        try {
            const data = await apiFetch(API_BASE + "/" + inapId + "/" + action, { method: "POST" });
            showToast(data.msg || "Status berhasil diperbarui.");
            await loadList();
        } catch (err) {
            showToast(err.message, true);
        }
    }

    function setupAutoRefresh() {
        clearInterval(state.refreshTimer);
        const chk = el("mpAutoRefreshChk");
        if (chk && chk.checked) {
            state.refreshTimer = setInterval(loadList, 30000);
        }
    }

    function bindEvents() {
        const form = el("mpFilterForm");
        if (form) {
            form.addEventListener("submit", function (e) {
                e.preventDefault();
                loadList();
            });
        }

        const btnReset = el("btnMpReset");
        if (btnReset) {
            btnReset.addEventListener("click", function () {
                if (el("mpFilterStart")) el("mpFilterStart").value = state.defaults.start_date || "";
                if (el("mpFilterEnd")) el("mpFilterEnd").value = state.defaults.end_date || "";
                if (el("mpFilterRuangan")) el("mpFilterRuangan").value = "";
                if (el("mpFilterStage")) el("mpFilterStage").value = "";
                if (el("mpFilterSearch")) el("mpFilterSearch").value = "";
                loadList();
            });
        }

        document.querySelectorAll(".mp-kpi-card").forEach((card) => {
            card.addEventListener("click", function () {
                const targetStage = card.getAttribute("data-stage") || "";
                if (el("mpFilterStage")) el("mpFilterStage").value = targetStage;
                loadList();
            });
        });

        const tbody = el("mpTableBody");
        if (tbody) {
            tbody.addEventListener("click", function (e) {
                const btn = e.target.closest("button[data-action]");
                if (!btn) return;
                triggerAction(btn.getAttribute("data-action"), btn.getAttribute("data-id"));
            });
        }

        const btnOpenAcc = el("btnMpOpenAcc");
        if (btnOpenAcc) {
            btnOpenAcc.addEventListener("click", function () {
                if (el("mpAccCatatan")) el("mpAccCatatan").value = "";
                el("modalMpAcc").style.display = "flex";
                loadActivePatientsForAcc("");
            });
        }

        const btnAccCari = el("btnMpAccCari");
        if (btnAccCari) {
            btnAccCari.addEventListener("click", function () {
                loadActivePatientsForAcc(el("mpAccSearchPasien") ? el("mpAccSearchPasien").value.trim() : "");
            });
        }

        const btnAccSubmit = el("btnMpAccSubmit");
        if (btnAccSubmit) {
            btnAccSubmit.addEventListener("click", submitAccPulang);
        }

        document.querySelectorAll("[data-close-modal]").forEach((btn) => {
            btn.addEventListener("click", function () {
                const target = el(btn.getAttribute("data-close-modal"));
                if (target) target.style.display = "none";
            });
        });

        const autoChk = el("mpAutoRefreshChk");
        if (autoChk) {
            autoChk.addEventListener("change", setupAutoRefresh);
        }
    }

    async function init() {
        bindEvents();
        try {
            const data = await apiFetch(API_BASE + "/init");
            state.defaults.start_date = data.default_start || "";
            state.defaults.end_date = data.default_end || "";
            if (el("mpFilterStart") && !el("mpFilterStart").value) el("mpFilterStart").value = state.defaults.start_date;
            if (el("mpFilterEnd") && !el("mpFilterEnd").value) el("mpFilterEnd").value = state.defaults.end_date;

            const rSelect = el("mpFilterRuangan");
            if (rSelect && Array.isArray(data.ruangan_list)) {
                data.ruangan_list.forEach((r) => {
                    const opt = document.createElement("option");
                    opt.value = String(r.id);
                    opt.textContent = r.nama || ("Ruangan #" + r.id);
                    rSelect.appendChild(opt);
                });
            }

            setupAutoRefresh();
            await loadList();
        } catch (err) {
            showToast("Gagal inisialisasi halaman: " + err.message, true);
        }
    }

    document.addEventListener("DOMContentLoaded", init);
})();
