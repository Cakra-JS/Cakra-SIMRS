/* =====================================================================
   MONITORING WEB SERVICE MJKN / BPJS ANTROL — FRONTEND CONTROLLER
   ===================================================================== */
(function () {
    "use strict";

    const API_BASE = "/api/pendaftaran/monitoring_mjkn";

    const state = {
        config: {},
        latestDetails: []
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
        const toast = el("mjknToast");
        if (!toast) return;
        toast.textContent = msg;
        toast.className = "mjkn-toast" + (isError ? " is-error" : "");
        toast.style.display = "block";
        clearTimeout(toast._timer);
        toast._timer = setTimeout(() => {
            toast.style.display = "none";
        }, 3600);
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
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.success === false) {
            throw new Error(data.message || data.msg || ("HTTP " + res.status));
        }
        return data;
    }

    function statusToneClass(st) {
        const s = String(st || "").toUpperCase();
        if (s === "OK") return "tone-ok";
        if (s === "WARNING") return "tone-warn";
        if (s === "FAILED" || s === "TIMEOUT") return "tone-fail";
        return "tone-muted";
    }

    function renderStatusBadge(st) {
        const s = String(st || "-").toUpperCase();
        return '<span class="mjkn-badge ' + statusToneClass(s) + '">' + esc(s) + "</span>";
    }

    function populateConfigModal(cfg) {
        if (!cfg) return;
        if (el("cfgRsBaseUrl")) el("cfgRsBaseUrl").value = cfg.rs_base_url || "";
        if (el("cfgHfisBaseUrl")) el("cfgHfisBaseUrl").value = cfg.hfis_base_url || "";
        if (el("cfgWsUsername")) el("cfgWsUsername").value = cfg.ws_username || "";
        if (el("cfgWsPassword")) el("cfgWsPassword").value = cfg.ws_password || "";
        if (el("cfgTokenMethod")) el("cfgTokenMethod").value = cfg.token_method || "GET";
        if (el("cfgSslMinDays")) el("cfgSslMinDays").value = cfg.ssl_min_days || 14;

        if (el("cfgEpToken")) el("cfgEpToken").value = cfg.ep_get_token || "/auth/token";
        if (el("cfgEpStatus")) el("cfgEpStatus").value = cfg.ep_get_status || "/antrean/status";
        if (el("cfgEpSisa")) el("cfgEpSisa").value = cfg.ep_get_sisa || "/antrean/sisa";
        if (el("cfgEpPost")) el("cfgEpPost").value = cfg.ep_post_antrean || "/antrean/ambil";
        if (el("cfgEpBatal")) el("cfgEpBatal").value = cfg.ep_batal || "/antrean/batal";
        if (el("cfgEpPasienBaru")) el("cfgEpPasienBaru").value = cfg.ep_pasien_baru || "/pasien/baru";
        if (el("cfgEpCheckin")) el("cfgEpCheckin").value = cfg.ep_checkin || "/antrean/checkin";
        if (el("cfgTestPoli")) el("cfgTestPoli").value = cfg.test_kode_poli || "INT";
        if (el("cfgTestBooking")) el("cfgTestBooking").value = cfg.test_kode_booking || "HC-TEST-MJKN";
        if (el("cfgUseHealthHeader")) el("cfgUseHealthHeader").checked = Boolean(cfg.use_health_check_header);

        if (el("cfgAutoEnabled")) el("cfgAutoEnabled").checked = Boolean(cfg.auto_enabled);
        if (el("cfgIntervalMin")) el("cfgIntervalMin").value = String(cfg.interval_minutes || 5);
        if (el("cfgTelegramEnabled")) el("cfgTelegramEnabled").checked = Boolean(cfg.telegram_enabled);
        if (el("cfgTelegramToken")) el("cfgTelegramToken").value = cfg.telegram_bot_token || "";
        if (el("cfgTelegramChatId")) el("cfgTelegramChatId").value = cfg.telegram_chat_id || "";
    }

    function renderAll(data) {
        state.config = data.config || state.config;
        const kpi = data.kpi || {};
        const run = data.latest_run || null;
        const cfg = state.config || {};

        if (el("mjknActiveBaseUrl")) el("mjknActiveBaseUrl").textContent = cfg.rs_base_url || "(Belum diatur)";
        if (el("mjknActiveHfisUrl")) el("mjknActiveHfisUrl").textContent = cfg.hfis_base_url || "(Belum diatur)";
        if (el("mjknLastCheckedAt")) el("mjknLastCheckedAt").textContent = run ? run.checked_at : "-";

        if (el("kpiMjknUptime")) {
            el("kpiMjknUptime").textContent = kpi.uptime_24h !== null && kpi.uptime_24h !== undefined ? (kpi.uptime_24h + "%") : "-";
        }
        if (el("kpiMjknChecks")) {
            el("kpiMjknChecks").textContent = (kpi.checks_24h || 0) + " kali pengecekan dalam 24 jam";
        }

        if (el("kpiMjknSsl")) {
            el("kpiMjknSsl").textContent = kpi.ssl_days_left !== null && kpi.ssl_days_left !== undefined
                ? (kpi.ssl_days_left + " Hari")
                : "-";
        }
        if (el("kpiMjknSslHint")) {
            const minDays = cfg.ssl_min_days || 14;
            el("kpiMjknSslHint").textContent = "Ambang warning: <= " + minDays + " hari aktif";
        }

        if (el("kpiMjknToken")) {
            el("kpiMjknToken").textContent = kpi.token_ok === true ? "OK / Valid" : (kpi.token_ok === false ? "Gagal" : "-");
        }
        if (el("kpiMjknAvgMs")) {
            el("kpiMjknAvgMs").textContent = (kpi.avg_response_ms || 0) + " ms";
        }
        if (el("kpiMjknSchedulerHint")) {
            el("kpiMjknSchedulerHint").textContent = cfg.auto_enabled
                ? ("Auto-Monitor: Aktif (tiap " + (cfg.interval_minutes || 5) + " mnt)")
                : "Auto-Monitor: Nonaktif";
        }

        const pill = el("mjknOverallPill");
        if (pill) {
            const st = run ? run.overall_status : "BELUM DIUJI";
            pill.textContent = st;
            pill.className = "mjkn-overall-pill " + statusToneClass(st);
        }
        if (el("mjknSummaryPill")) {
            el("mjknSummaryPill").textContent = run ? run.summary_text : "Menunggu pengecekan...";
        }

        renderDetails(run ? run.details : []);
        renderHistory(data.history || []);
    }

    function renderDetails(details) {
        state.latestDetails = Array.isArray(details) ? details : [];
        const tbody = el("mjknDetailBody");
        if (!tbody) return;

        if (!state.latestDetails.length) {
            tbody.innerHTML = '<tr><td colspan="8" class="mjkn-empty-cell">Klik <strong>▶ Jalankan Pengecekan Sekarang</strong> untuk menguji seluruh 9 komponen Mobile JKN.</td></tr>';
            return;
        }

        tbody.innerHTML = state.latestDetails.map((d, idx) => {
            const limitTxt = d.timeout_limit_ms ? (d.timeout_limit_ms + " ms") : "-";
            const respTxt = d.response_ms !== null && d.response_ms !== undefined ? (d.response_ms + " ms") : "-";
            const codeTxt = (d.http_status || "-") + (d.bpjs_code ? (" / " + d.bpjs_code) : "");

            return (
                "<tr>" +
                    "<td>" + (idx + 1) + "</td>" +
                    "<td><strong>" + esc(d.component_name) + '</strong><div style="font-size:11px;color:#64748b;">' + esc(d.component_code) + "</div></td>" +
                    "<td>" +
                        '<div class="mjkn-url-line">' + esc(d.target_url || "-") + "</div>" +
                        '<div class="mjkn-msg-line">' + esc(d.message || "-") + "</div>" +
                    "</td>" +
                    '<td class="num">' + esc(limitTxt) + "</td>" +
                    '<td class="num"><strong>' + esc(respTxt) + "</strong></td>" +
                    '<td class="center">' + esc(codeTxt) + "</td>" +
                    '<td class="center">' + renderStatusBadge(d.status) + "</td>" +
                    '<td class="center no-print">' +
                        '<button type="button" class="mjkn-btn-xs" data-snippet-idx="' + idx + '">Lihat</button>' +
                    "</td>" +
                "</tr>"
            );
        }).join("");
    }

    function renderHistory(history) {
        const tbody = el("mjknHistoryBody");
        if (el("mjknHistoryCount")) el("mjknHistoryCount").textContent = history.length + " riwayat";
        if (!tbody) return;

        if (!history.length) {
            tbody.innerHTML = '<tr><td colspan="9" class="mjkn-empty-cell">Belum ada riwayat pengecekan.</td></tr>';
            return;
        }

        tbody.innerHTML = history.map((h) => (
            "<tr>" +
                "<td>#" + h.run_id + "</td>" +
                "<td>" + esc(h.checked_at) + "</td>" +
                "<td><strong>" + esc(h.trigger_mode) + "</strong></td>" +
                "<td>" + esc(h.triggered_by) + "</td>" +
                '<td class="center">' + renderStatusBadge(h.overall_status) + "</td>" +
                '<td class="num">' + (h.ssl_days_left !== null && h.ssl_days_left !== undefined ? (h.ssl_days_left + " hr") : "-") + "</td>" +
                '<td class="center">' + (h.token_ok ? "✓ OK" : "✕ Gagal") + "</td>" +
                '<td class="num">' + (h.avg_response_ms || 0) + " ms</td>" +
                "<td>" + esc(h.summary_text) + "</td>" +
            "</tr>"
        )).join("");
    }

    async function loadInit() {
        const data = await apiFetch(API_BASE + "/init");
        renderAll(data);
        return data;
    }

    async function runCheckNow() {
        const btn = el("btnMjknRunNow");
        if (btn) {
            btn.disabled = true;
            btn.textContent = "⏳ Menguji 9 Komponen...";
        }
        try {
            const res = await apiFetch(API_BASE + "/run", { method: "POST" });
            showToast(res.msg || "Pengecekan selesai.");
            await loadInit();
        } catch (err) {
            showToast("Gagal menjalankan pengecekan: " + err.message, true);
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.textContent = "▶ Jalankan Pengecekan Sekarang";
            }
        }
    }

    async function saveConfig() {
        const btn = el("btnMjknSaveConfig");
        if (btn) btn.disabled = true;
        try {
            const payload = {
                rs_base_url: el("cfgRsBaseUrl").value.trim(),
                hfis_base_url: el("cfgHfisBaseUrl").value.trim(),
                ws_username: el("cfgWsUsername").value.trim(),
                ws_password: el("cfgWsPassword").value,
                token_method: el("cfgTokenMethod").value,
                ssl_min_days: Number(el("cfgSslMinDays").value || 14),
                ep_get_token: el("cfgEpToken").value.trim(),
                ep_get_status: el("cfgEpStatus").value.trim(),
                ep_get_sisa: el("cfgEpSisa").value.trim(),
                ep_post_antrean: el("cfgEpPost").value.trim(),
                ep_batal: el("cfgEpBatal").value.trim(),
                ep_pasien_baru: el("cfgEpPasienBaru").value.trim(),
                ep_checkin: el("cfgEpCheckin").value.trim(),
                test_kode_poli: el("cfgTestPoli").value.trim(),
                test_kode_booking: el("cfgTestBooking").value.trim(),
                use_health_check_header: el("cfgUseHealthHeader").checked,
                auto_enabled: el("cfgAutoEnabled").checked,
                interval_minutes: Number(el("cfgIntervalMin").value || 5),
                telegram_enabled: el("cfgTelegramEnabled").checked,
                telegram_bot_token: el("cfgTelegramToken").value.trim(),
                telegram_chat_id: el("cfgTelegramChatId").value.trim()
            };
            const res = await apiFetch(API_BASE + "/config", {
                method: "POST",
                body: JSON.stringify(payload)
            });
            el("modalMjknConfig").style.display = "none";
            showToast(res.msg || "Konfigurasi disimpan.");
            await loadInit();
        } catch (err) {
            showToast("Gagal menyimpan konfigurasi: " + err.message, true);
        } finally {
            if (btn) btn.disabled = false;
        }
    }

    async function exportEvidence() {
        try {
            const headers = { "X-DSH-REQUEST": "1" };
            if (window.DSH_CSRF_TOKEN) headers["X-CSRF-Token"] = window.DSH_CSRF_TOKEN;
            const res = await fetch(API_BASE + "/export", { headers });
            if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                throw new Error(err.msg || ("HTTP " + res.status));
            }
            const blob = await res.blob();
            const urlObj = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = urlObj;
            a.download = "Bukti_HealthCheck_MJKN.txt";
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(urlObj);
        } catch (err) {
            showToast("Gagal mengekspor bukti: " + err.message, true);
        }
    }

    function bindEvents() {
        if (el("btnMjknRunNow")) el("btnMjknRunNow").addEventListener("click", runCheckNow);
        if (el("btnMjknPrint")) el("btnMjknPrint").addEventListener("click", () => window.print());
        if (el("btnMjknExport")) el("btnMjknExport").addEventListener("click", exportEvidence);

        if (el("btnMjknConfig")) {
            el("btnMjknConfig").addEventListener("click", function () {
                populateConfigModal(state.config);
                el("modalMjknConfig").style.display = "flex";
            });
        }
        if (el("btnMjknSaveConfig")) el("btnMjknSaveConfig").addEventListener("click", saveConfig);

        const detailBody = el("mjknDetailBody");
        if (detailBody) {
            detailBody.addEventListener("click", function (e) {
                const btn = e.target.closest("button[data-snippet-idx]");
                if (!btn) return;
                const d = state.latestDetails[Number(btn.getAttribute("data-snippet-idx"))];
                if (!d) return;
                if (el("mjknSnippetTitle")) el("mjknSnippetTitle").textContent = "Respons: " + d.component_name;
                if (el("mjknSnippetPre")) el("mjknSnippetPre").textContent = d.response_snippet || d.message || "(Kosong)";
                el("modalMjknSnippet").style.display = "flex";
            });
        }

        document.querySelectorAll("[data-close-modal]").forEach((btn) => {
            btn.addEventListener("click", function () {
                const m = el(btn.getAttribute("data-close-modal"));
                if (m) m.style.display = "none";
            });
        });
    }

    document.addEventListener("DOMContentLoaded", async function () {
        bindEvents();
        try {
            await loadInit();
        } catch (err) {
            showToast("Gagal inisialisasi monitor MJKN: " + err.message, true);
        }
    });
})();
