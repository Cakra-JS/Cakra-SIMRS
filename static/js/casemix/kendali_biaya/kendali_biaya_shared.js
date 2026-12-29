/* =====================================================================
   KENDALI BIAYA SHARED WIDGET & MODAL (RAWAT INAP + CASEMIX)
   ===================================================================== */
(function () {
    "use strict";

    function esc(str) {
        if (str === null || str === undefined) return "";
        return String(str)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function fmtRp(val) {
        const num = Math.round(Number(val || 0));
        const sign = num < 0 ? "-" : "";
        return sign + "Rp " + Math.abs(num).toLocaleString("id-ID");
    }

    async function apiFetch(url, options) {
        const headers = { ...(options && options.headers ? options.headers : {}) };
        if (options && options.body && !headers["Content-Type"]) {
            headers["Content-Type"] = "application/json";
        }
        headers["X-DSH-REQUEST"] = "1";
        if (window.DSH_CSRF_TOKEN) headers["X-CSRF-Token"] = window.DSH_CSRF_TOKEN;
        const res = await fetch(url, { ...(options || {}), headers });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.success === false) {
            throw new Error(data.message || data.msg || ("HTTP " + res.status));
        }
        return data;
    }

    function ensureModalDom() {
        if (document.getElementById("kbSharedModal")) return;
        const html =
            '<div class="kb-modal-backdrop" id="kbSharedModal" style="display:none;">' +
                '<div class="kb-modal">' +
                    '<div class="kb-modal-head">' +
                        '<h3>Kendali Biaya: Billing Berjalan vs. Estimasi INA-CBGs</h3>' +
                        '<button type="button" class="kb-modal-close" id="kbSharedModalClose">&times;</button>' +
                    "</div>" +
                    '<div class="kb-modal-body" id="kbSharedModalBody">Memuat...</div>' +
                    '<div class="kb-modal-foot">' +
                        '<button type="button" class="kb-btn-xs" id="kbSharedModalCloseBtn" style="padding:7px 14px;">Tutup</button>' +
                    "</div>" +
                "</div>" +
            "</div>";
        document.body.insertAdjacentHTML("beforeend", html);

        const close = () => {
            const m = document.getElementById("kbSharedModal");
            if (m) m.style.display = "none";
        };
        document.getElementById("kbSharedModalClose").addEventListener("click", close);
        document.getElementById("kbSharedModalCloseBtn").addEventListener("click", close);
    }

    function renderStripContent(d, showDetailBtn) {
        const st = d.status || { tone: "muted", label: "-" };
        const tone = st.tone || "muted";
        const pct = Number(d.persentase || 0);
        const barWidth = Math.min(100, Math.max(0, pct));

        let summaryHtml = "";
        if (d.tarif_inacbg > 0) {
            const selisihTxt = d.selisih >= 0
                ? ("Sisa Plafon: <strong>" + fmtRp(d.selisih) + "</strong>")
                : ("<strong style='color:#b91c1c;'>Defisit / Over: " + fmtRp(Math.abs(d.selisih)) + "</strong>");

            summaryHtml =
                "<span>Billing: <strong>" + fmtRp(d.total_billing) + "</strong></span>" +
                "<span>/</span>" +
                "<span>Est. INA-CBGs (<strong>" + esc(d.kode_cbg) + "</strong>): <strong>" + fmtRp(d.tarif_inacbg) + "</strong></span>" +
                "<span>(" + pct.toFixed(1) + "%)</span>" +
                "<span>&bull;</span>" +
                selisihTxt;
        } else {
            summaryHtml =
                "<span>Billing Berjalan: <strong>" + fmtRp(d.total_billing) + "</strong></span>" +
                "<span>&bull;</span>" +
                "<span>Estimasi INA-CBGs menunggu input Diagnosa Primer (ICD-10)</span>";
        }

        const btnHtml = showDetailBtn
            ? '<button type="button" class="kb-btn-xs" data-kb-open-detail="' + d.kunjungan_id + '">📊 Rincian &amp; Simulasi CBG</button>'
            : "";

        return (
            '<div class="kb-strip-top">' +
                '<div class="kb-strip-title">' +
                    "<span>🛡 Kendali Biaya BPJS (Early Warning)</span>" +
                    '<span class="kb-pill tone-' + esc(tone) + '">' + esc(st.label) + "</span>" +
                    (d.no_sep ? '<span style="font-size:11px;color:#64748b;">SEP: ' + esc(d.no_sep) + "</span>" : "") +
                "</div>" +
                '<div class="kb-strip-nums">' + summaryHtml + " " + btnHtml + "</div>" +
            "</div>" +
            '<div class="kb-progress-track">' +
                '<div class="kb-progress-fill tone-' + esc(tone) + '" style="width:' + barWidth + '%;"></div>' +
            "</div>" +
            '<div class="kb-strip-foot">' +
                "<span>" + esc((d.saran && d.saran[0]) || d.deskripsi_cbg) + "</span>" +
                "<span>Hak Rawat: Kelas " + esc(d.kelas_rawat) + " | Lama Rawat: " + esc(d.lama_hari) + " hari</span>" +
            "</div>"
        );
    }

    function renderCompactCardHtml(d) {
        const st = d.status || { tone: "muted", label: "-" };
        const tone = st.tone || "muted";
        const pct = Number(d.persentase || 0);
        const barWidth = Math.min(100, Math.max(0, pct));

        return (
            '<div class="kb-card-box tone-' + esc(tone) + '">' +
                '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:5px;">' +
                    '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
                        '<strong style="font-size:11.5px;color:#0f172a;">Kendali Biaya BPJS:</strong>' +
                        '<span class="kb-pill tone-' + esc(tone) + '">' + esc(st.label) + " (" + pct.toFixed(1) + "%)</span>" +
                    "</div>" +
                    '<button type="button" class="kb-btn-xs" data-kb-open-detail="' + d.kunjungan_id + '">📊 Rincian CBG</button>' +
                "</div>" +
                '<div class="kb-progress-track" style="height:8px;margin-bottom:5px;">' +
                    '<div class="kb-progress-fill tone-' + esc(tone) + '" style="width:' + barWidth + '%;"></div>' +
                "</div>" +
                '<div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:11.5px;color:#334155;">' +
                    "<span>Billing: <strong>" + fmtRp(d.total_billing) + "</strong></span>" +
                    "<span>Est. CBG (" + esc(d.kode_cbg) + "): <strong>" + fmtRp(d.tarif_inacbg) + "</strong></span>" +
                "</div>" +
            "</div>"
        );
    }

    async function openDetailModal(kunjunganId, onUpdated) {
        ensureModalDom();
        const modal = document.getElementById("kbSharedModal");
        const body = document.getElementById("kbSharedModalBody");
        modal.style.display = "flex";
        body.innerHTML = "Menghitung rincian billing berjalan dan estimasi INA-CBGs...";

        try {
            const res = await apiFetch("/api/casemix/kendali-biaya/pasien/" + kunjunganId);
            const d = res.data;
            const br = d.breakdown || {};
            const icd10Html = (d.icd10 && d.icd10.length)
                ? d.icd10.map((x) => "<li><strong>" + esc(x.kode) + "</strong> - " + esc(x.nama) + " <em>(" + esc(x.kelompok) + ")</em></li>").join("")
                : "<li><em>Belum ada ICD-10 di tab Diagnosa</em></li>";
            const icd9Html = (d.icd9 && d.icd9.length)
                ? d.icd9.map((x) => "<li><strong>" + esc(x.kode) + "</strong> - " + esc(x.nama) + "</li>").join("")
                : "<li><em>Tidak ada prosedur ICD-9</em></li>";

            body.innerHTML =
                '<div class="kb-strip tone-' + esc(d.status.tone) + '" style="margin:0 0 12px;">' +
                    renderStripContent(d, false) +
                "</div>" +
                '<div class="kb-grid-2">' +
                    '<div class="kb-box">' +
                        "<h4>Rincian Pos Billing Berjalan</h4>" +
                        '<div class="kb-pos-row"><span>Kamar / Akomodasi' + (br.kamar_is_estimasi ? " (Est. berjalan)" : "") + "</span><strong>" + fmtRp(br.kamar) + "</strong></div>" +
                        '<div class="kb-pos-row"><span>Tindakan, Visite &amp; Konsultasi</span><strong>' + fmtRp(br.tindakan) + "</strong></div>" +
                        '<div class="kb-pos-row"><span>Obat Farmasi (E-Resep)</span><strong>' + fmtRp(br.obat) + "</strong></div>" +
                        '<div class="kb-pos-row"><span>Laboratorium</span><strong>' + fmtRp(br.laboratorium) + "</strong></div>" +
                        '<div class="kb-pos-row"><span>Radiologi</span><strong>' + fmtRp(br.radiologi) + "</strong></div>" +
                        '<div class="kb-pos-row"><span>BHP / BMHP</span><strong>' + fmtRp(br.bhp) + "</strong></div>" +
                        '<div class="kb-pos-row" style="border-top:2px solid #cbe3db;margin-top:4px;padding-top:6px;"><strong>TOTAL BILLING</strong><strong>' + fmtRp(d.total_billing) + "</strong></div>" +
                    "</div>" +
                    '<div class="kb-box">' +
                        "<h4>Koding Diagnosa &amp; Estimasi INA-CBGs</h4>" +
                        "<div><strong>Kode CBG:</strong> " + esc(d.kode_cbg) + " (" + esc(d.sumber_tarif) + ")</div>" +
                        '<div style="font-size:11.5px;color:#475569;margin-bottom:6px;">' + esc(d.deskripsi_cbg) + "</div>" +
                        "<div><strong>ICD-10:</strong></div><ul style='margin:4px 0 8px;padding-left:18px;'>" + icd10Html + "</ul>" +
                        "<div><strong>ICD-9 Prosedur:</strong></div><ul style='margin:4px 0 0;padding-left:18px;'>" + icd9Html + "</ul>" +
                    "</div>" +
                "</div>" +
                '<div class="kb-box" style="margin-top:12px;">' +
                    "<h4>Simulasi / Override Tarif INA-CBGs (Casemix)</h4>" +
                    '<div style="display:grid;grid-template-columns:140px 1fr 180px;gap:8px;">' +
                        '<input type="text" id="kbEditKode" class="kbd-control" placeholder="Kode CBG" value="' + esc(d.kode_cbg === "-" ? "" : d.kode_cbg) + '">' +
                        '<input type="text" id="kbEditDesc" class="kbd-control" placeholder="Deskripsi CBG" value="' + esc(d.deskripsi_cbg) + '">' +
                        '<input type="number" id="kbEditTarif" class="kbd-control" placeholder="Tarif CBG (Rp)" value="' + Math.round(d.tarif_inacbg || 0) + '">' +
                    "</div>" +
                    '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:8px;flex-wrap:wrap;">' +
                        '<input type="text" id="kbEditNote" class="kbd-control" style="flex:1;" placeholder="Catatan Casemix / DPJP..." value="' + esc(d.catatan_kendali || "") + '">' +
                        '<button type="button" class="kb-btn-xs" id="kbBtnResetAuto">↺ Otomatis ICD</button>' +
                        '<button type="button" class="kbd-btn kbd-btn-primary" id="kbBtnSaveTarif" style="padding:6px 12px;">💾 Simpan Estimasi</button>' +
                    "</div>" +
                "</div>";

            document.getElementById("kbBtnSaveTarif").addEventListener("click", async () => {
                await apiFetch("/api/casemix/kendali-biaya/pasien/" + kunjunganId + "/set-tarif", {
                    method: "POST",
                    body: JSON.stringify({
                        kode_cbg: document.getElementById("kbEditKode").value.trim(),
                        deskripsi_cbg: document.getElementById("kbEditDesc").value.trim(),
                        tarif_inacbg: Number(document.getElementById("kbEditTarif").value || 0),
                        kelas_rawat: d.kelas_rawat,
                        catatan_kendali: document.getElementById("kbEditNote").value.trim()
                    })
                });
                if (typeof onUpdated === "function") onUpdated();
                await openDetailModal(kunjunganId, onUpdated);
            });

            document.getElementById("kbBtnResetAuto").addEventListener("click", async () => {
                await apiFetch("/api/casemix/kendali-biaya/pasien/" + kunjunganId + "/set-tarif", {
                    method: "POST",
                    body: JSON.stringify({ reset_auto: true })
                });
                if (typeof onUpdated === "function") onUpdated();
                await openDetailModal(kunjunganId, onUpdated);
            });
        } catch (err) {
            body.innerHTML = '<div style="color:#b91c1c;">Gagal memuat rincian kendali biaya: ' + esc(err.message) + "</div>";
        }
    }

    window.KendaliBiayaUI = {
        fmtRp,
        apiFetch,
        renderStripContent,
        renderCompactCardHtml,
        openDetailModal
    };
})();
