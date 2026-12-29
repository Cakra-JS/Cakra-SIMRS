/* =====================================================================
   DASHBOARD KENDALI BIAYA CASEMIX CONTROLLER
   ===================================================================== */
(function () {
    "use strict";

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

    let ruanganPopulated = false;

    async function loadDashboard() {
        const params = new URLSearchParams();
        if (el("kbdScope")) params.set("scope", el("kbdScope").value);
        if (el("kbdRuangan") && el("kbdRuangan").value) params.set("ruangan_id", el("kbdRuangan").value);
        const stVal = el("kbdStatus") ? el("kbdStatus").value : "";
        if (stVal) params.set("status", stVal);
        if (el("kbdSearch") && el("kbdSearch").value.trim()) params.set("q", el("kbdSearch").value.trim());

        document.querySelectorAll(".kbd-kpi-card").forEach((c) => {
            c.classList.toggle("is-active", (c.getAttribute("data-kb-status") || "") === stVal);
        });

        const tbody = el("kbdTableBody");
        if (tbody) tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:24px;color:#64748b;">Menghitung kendali biaya...</td></tr>';

        try {
            const res = await window.KendaliBiayaUI.apiFetch("/api/casemix/kendali-biaya/dashboard?" + params.toString());
            const kpi = res.kpi || {};
            if (el("kbdKpiTotal")) el("kbdKpiTotal").textContent = String(kpi.total || 0);
            if (el("kbdKpiAman")) el("kbdKpiAman").textContent = String(kpi.aman || 0);
            if (el("kbdKpiWaspada")) el("kbdKpiWaspada").textContent = String(kpi.waspada || 0);
            if (el("kbdKpiOver")) el("kbdKpiOver").textContent = String(kpi.over_limit || 0);
            if (el("kbdKpiDefisit")) el("kbdKpiDefisit").textContent = window.KendaliBiayaUI.fmtRp(kpi.total_defisit || 0);

            if (!ruanganPopulated && el("kbdRuangan") && Array.isArray(res.ruangan_list)) {
                res.ruangan_list.forEach((r) => {
                    const opt = document.createElement("option");
                    opt.value = String(r.id);
                    opt.textContent = r.nama;
                    el("kbdRuangan").appendChild(opt);
                });
                ruanganPopulated = true;
            }

            const items = Array.isArray(res.items) ? res.items : [];
            if (el("kbdCountPill")) el("kbdCountPill").textContent = items.length + " pasien";
            if (!items.length) {
                tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:26px;color:#64748b;">Tidak ada pasien BPJS pada filter ini.</td></tr>';
                return;
            }

            tbody.innerHTML = items.map((d, idx) => {
                const pct = Number(d.persentase || 0);
                const w = Math.min(100, Math.max(0, pct));
                const tone = (d.status && d.status.tone) || "muted";
                const diagTxt = (d.icd10 && d.icd10.length) ? (d.icd10[0].kode + " - " + d.icd10[0].nama) : "Belum ada ICD-10";
                const marginColor = d.selisih < 0 ? "#b91c1c" : "#15803d";
                const isPulang = d.tanggal_pulang && d.tanggal_pulang !== "-";
                const rawatPill = isPulang
                    ? '<span class="kb-pill tone-muted">Sudah Pulang</span>'
                    : '<span class="kb-pill tone-good">Sedang Dirawat</span>';

                return (
                    "<tr>" +
                        "<td>" + (idx + 1) + "</td>" +
                        "<td><strong>" + esc(d.nama_pasien) + "</strong> " + rawatPill +
                            '<div style="font-size:11px;color:#64748b;">RM: ' + esc(d.no_rm) + " | " + esc(d.ruangan) + " (Kls " + esc(d.kelas_rawat) + ")</div>" +
                            '<div style="font-size:11px;color:#0e5a51;">' + esc(d.no_sep ? ("SEP: " + d.no_sep) : d.nomor_kunjungan) + "</div>" +
                        "</td>" +
                        "<td><div>" + esc(d.dpjp) + '</div><div style="font-size:11px;color:#64748b;">' + esc(diagTxt) + "</div></td>" +
                        '<td class="num"><strong>' + window.KendaliBiayaUI.fmtRp(d.total_billing) + "</strong></td>" +
                        '<td class="num"><strong>' + window.KendaliBiayaUI.fmtRp(d.tarif_inacbg) + '</strong><div style="font-size:11px;color:#64748b;">' + esc(d.kode_cbg) + "</div></td>" +
                        "<td>" +
                            '<div style="display:flex;justify-content:space-between;font-size:11px;margin-bottom:4px;">' +
                                '<span class="kb-pill tone-' + esc(tone) + '">' + esc(d.status.label) + "</span>" +
                                "<strong>" + pct.toFixed(1) + "%</strong>" +
                            "</div>" +
                            '<div class="kb-progress-track" style="height:8px;"><div class="kb-progress-fill tone-' + esc(tone) + '" style="width:' + w + '%;"></div></div>' +
                        "</td>" +
                        '<td class="num"><strong style="color:' + marginColor + ';">' + window.KendaliBiayaUI.fmtRp(d.selisih) + "</strong></td>" +
                        '<td><button type="button" class="kb-btn-xs" data-kb-open-detail="' + d.kunjungan_id + '">📊 Rincian</button></td>' +
                    "</tr>"
                );
            }).join("");
        } catch (err) {
            tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:#b91c1c;padding:24px;">' + esc(err.message) + "</td></tr>";
        }
    }

    document.addEventListener("DOMContentLoaded", function () {
        if (el("kbdFilterForm")) {
            el("kbdFilterForm").addEventListener("submit", function (e) {
                e.preventDefault();
                loadDashboard();
            });
        }
        if (el("btnKbdRefresh")) el("btnKbdRefresh").addEventListener("click", loadDashboard);

        document.querySelectorAll(".kbd-kpi-card").forEach((c) => {
            c.addEventListener("click", function () {
                if (el("kbdStatus")) el("kbdStatus").value = c.getAttribute("data-kb-status") || "";
                loadDashboard();
            });
        });

        document.addEventListener("click", function (e) {
            const btn = e.target.closest("button[data-kb-open-detail]");
            if (!btn) return;
            window.KendaliBiayaUI.openDetailModal(Number(btn.getAttribute("data-kb-open-detail")), loadDashboard);
        });

        loadDashboard();
    });
})();
