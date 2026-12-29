/* =========================================================
   RAWAT INAP - TAB DIAGNOSA (ICD-10 & ICD-9) + TARIK KE CPPT
   ========================================================= */
(function () {
    "use strict";

    let cachedDiagnosa = { icd10: [], icd9: [] };
    let loadedKunjunganId = null;

    let draftIcd10 = [];
    let draftIcd9 = [];

    function escHtml(v) {
        return String(v ?? "").replace(/[&<>"']/g, (ch) => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;",
        }[ch]));
    }

    function swalTop(opts) {
        return Swal.fire({
            didOpen: () => {
                const c = document.querySelector(".swal2-container");
                if (c) c.style.zIndex = "99999";
            },
            ...opts,
        });
    }

    function getCtxIds() {
        return {
            kunjunganId: typeof currentKunjunganID !== "undefined" ? currentKunjunganID : null,
            kunjunganInapId: typeof currentKunjunganInapID !== "undefined" ? currentKunjunganInapID : null,
        };
    }

    function kelompokLabel(k) {
        const val = String(k || "sekunder").toLowerCase();
        if (val === "utama" || val === "primer") return "Primer / Utama";
        if (val === "komplikasi") return "Komplikasi";
        return "Sekunder";
    }

    function kelompokPillHtml(k) {
        const val = String(k || "sekunder").toLowerCase();
        const cls =
            val === "utama" || val === "primer"
                ? "diag-kel-utama"
                : val === "komplikasi"
                    ? "diag-kel-komplikasi"
                    : "diag-kel-sekunder";
        return `<span class="diag-kel-pill ${cls}">${escHtml(kelompokLabel(val))}</span>`;
    }

    function tautanBadgeHtml(soapId, soapTanggal, soapLinks) {
        const links = Array.isArray(soapLinks) && soapLinks.length
            ? soapLinks
            : (soapId ? [{ soap_id: soapId, tanggal: soapTanggal || "" }] : []);
        if (!links.length) {
            return `<span class="ord-link-pill ord-link-unlinked">Belum ditautkan CPPT</span>`;
        }
        return `<div style="display:flex;flex-wrap:wrap;gap:4px;">` + links.map((l) => {
            const tglTitle = l.tanggal ? ` title="${escHtml(l.tanggal)}"` : "";
            return `<span class="ord-link-pill ord-link-linked"${tglTitle}>🔗 CPPT #${l.soap_id}</span>`;
        }).join("") + `</div>`;
    }

    function hasUtamaInVisit(kind) {
        const hist = cachedDiagnosa[kind] || [];
        const draft = kind === "icd10" ? draftIcd10 : draftIcd9;
        return (
            hist.some((d) => String(d.kelompok || "").toLowerCase() === "utama") ||
            draft.some((d) => String(d.kelompok || "").toLowerCase() === "utama")
        );
    }

    function syncDefaultKelompokSelect(kind) {
        const sel = document.getElementById(kind === "icd10" ? "diagKelompokIcd10" : "diagKelompokIcd9");
        if (!sel) return;
        sel.value = hasUtamaInVisit(kind) ? "sekunder" : "utama";
    }

    function updateDiagnosaBadges() {
        const c10 = (cachedDiagnosa.icd10 || []).length;
        const c9 = (cachedDiagnosa.icd9 || []).length;
        const total = c10 + c9;

        const b10 = document.getElementById("diagSubBadgeIcd10");
        const b9 = document.getElementById("diagSubBadgeIcd9");
        const bTab = document.getElementById("tabBadgeDiagnosa");

        if (b10) b10.textContent = c10;
        if (b9) b9.textContent = c9;
        if (bTab) {
            bTab.textContent = total;
            bTab.classList.toggle("tab-badge-empty", total === 0);
        }
    }

    // =========================================================
    // LOAD & RENDER RIWAYAT DIAGNOSA
    // =========================================================
    async function loadDiagnosa(kunjunganId) {
        const kid = kunjunganId || getCtxIds().kunjunganId;
        if (!kid) {
            cachedDiagnosa = { icd10: [], icd9: [] };
            renderAllHistory();
            updateDiagnosaBadges();
            return cachedDiagnosa;
        }

        if (loadedKunjunganId !== kid) {
            loadedKunjunganId = kid;
            draftIcd10 = [];
            draftIcd9 = [];
            renderDraft("icd10");
            renderDraft("icd9");
        }

        try {
            const res = await fetch(`/api/rawat_inap/diagnosa/${kid}`);
            const rawText = await res.text();
            let json = null;
            try { json = JSON.parse(rawText); } catch (_) {}
            if (!res.ok || !json || !json.success) {
                throw new Error((json && json.msg) || `HTTP ${res.status}`);
            }
            cachedDiagnosa = {
                icd10: Array.isArray(json.icd10) ? json.icd10 : [],
                icd9: Array.isArray(json.icd9) ? json.icd9 : [],
            };
        } catch (err) {
            console.error("RIDiagnosa loadDiagnosa error:", err);
            cachedDiagnosa = { icd10: [], icd9: [] };
        }

        renderAllHistory();
        updateDiagnosaBadges();
        syncDefaultKelompokSelect("icd10");
        syncDefaultKelompokSelect("icd9");
        if (typeof window.refreshKendaliBiayaInap === "function") {
            window.refreshKendaliBiayaInap(kid);
        }
        return cachedDiagnosa;
    }

    function renderAllHistory() {
        renderHistoryTable("icd10");
        renderHistoryTable("icd9");
    }

    function renderHistoryTable(kind) {
        const tbody = document.getElementById(kind === "icd10" ? "diagHistoryIcd10Body" : "diagHistoryIcd9Body");
        if (!tbody) return;

        const rows = cachedDiagnosa[kind] || [];
        if (!rows.length) {
            const label = kind === "icd10" ? "diagnosa ICD-10" : "prosedur ICD-9";
            tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:#64748b;">Belum ada ${label} pada kunjungan ini.</td></tr>`;
            return;
        }

        tbody.innerHTML = rows.map((row, idx) => {
            const isUtama = String(row.kelompok || "").toLowerCase() === "utama";
            const linkedIds = Array.isArray(row.soap_ids) && row.soap_ids.length
                ? row.soap_ids
                : (row.soap_id !== null && row.soap_id !== undefined ? [row.soap_id] : []);
            const canDelete = row.is_standalone && linkedIds.length === 0 && !row.satusehat_id;
            const delReason = row.satusehat_id
                ? "Sudah terkirim ke SatuSehat"
                : linkedIds.length > 0
                    ? `Masih tertaut pada CPPT ${linkedIds.map((sid) => `#${sid}`).join(", ")}`
                    : !row.is_standalone
                        ? "Dibuat dari CPPT lama"
                        : "Hapus diagnosa";

            return `
                <tr>
                    <td>${idx + 1}</td>
                    <td><code>${escHtml(row.kode)}</code></td>
                    <td><strong>${escHtml(row.nama)}</strong></td>
                    <td>${kelompokPillHtml(row.kelompok)}</td>
                    <td>
                        <div style="font-size:12px;font-weight:600;color:#0f2f2b;">${escHtml(row.penginput || "-")}</div>
                        <div style="font-size:11px;color:#64748b;">${escHtml(row.tanggal || "-")}</div>
                    </td>
                    <td>${tautanBadgeHtml(row.soap_id, row.soap_tanggal, row.soap_links)}</td>
                    <td>
                        <div class="diag-act-group">
                            ${!isUtama ? `
                                <button type="button" class="diag-primer-btn" data-diag-set-utama="${kind}" data-trx-id="${row.trx_id}" title="Jadikan sebagai Primer / Utama">
                                    ⭐ Jadikan Utama
                                </button>
                            ` : ""}
                            <button type="button" class="ord-del-btn diag-del-btn" data-diag-del="${kind}" data-trx-id="${row.trx_id}" ${canDelete ? "" : "disabled"} title="${escHtml(delReason)}">
                                🗑️ Hapus
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        }).join("");
    }

    // =========================================================
    // DRAFT BUILDER & AUTOCOMPLETE (ICD-10 & ICD-9)
    // =========================================================
    function renderDraft(kind) {
        const is10 = kind === "icd10";
        const tbody = document.getElementById(is10 ? "diagTableDraftIcd10Body" : "diagTableDraftIcd9Body");
        if (!tbody) return;

        const list = is10 ? draftIcd10 : draftIcd9;
        if (!list.length) {
            const label = is10 ? "ICD-10" : "ICD-9";
            tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:#64748b;">Belum ada draft ${label}. Cari lalu pilih kode dari kolom di atas.</td></tr>`;
            return;
        }

        tbody.innerHTML = list.map((item, idx) => `
            <tr>
                <td>${idx + 1}</td>
                <td><code>${escHtml(item.kode)}</code></td>
                <td>${escHtml(item.nama)}</td>
                <td>
                    <select class="diag-draft-kel-select diag-kelompok-select" data-kind="${kind}" data-idx="${idx}">
                        <option value="utama" ${item.kelompok === "utama" ? "selected" : ""}>Primer / Utama</option>
                        <option value="sekunder" ${item.kelompok === "sekunder" ? "selected" : ""}>Sekunder</option>
                        <option value="komplikasi" ${item.kelompok === "komplikasi" ? "selected" : ""}>Komplikasi</option>
                    </select>
                </td>
                <td style="text-align:center;">
                    <button type="button" class="btn-hapus-row diag-rm-draft" data-kind="${kind}" data-idx="${idx}">🗑</button>
                </td>
            </tr>
        `).join("");
    }

    function addToDraft(kind, item) {
        if (!item || !item.id) return;
        const draft = kind === "icd10" ? draftIcd10 : draftIcd9;
        const hist = cachedDiagnosa[kind] || [];

        if (draft.some((d) => Number(d.id) === Number(item.id)) || hist.some((d) => Number(d.id) === Number(item.id))) {
            swalTop({
                icon: "warning",
                title: "Sudah Ada",
                text: `${item.kode} - ${item.nama} sudah terdaftar atau berada di draft kunjungan ini.`,
            });
            return;
        }

        const sel = document.getElementById(kind === "icd10" ? "diagKelompokIcd10" : "diagKelompokIcd9");
        let kel = (sel?.value || "sekunder").toLowerCase();
        if (kel === "utama" && hasUtamaInVisit(kind)) {
            kel = "sekunder";
            swalTop({
                icon: "info",
                title: "Dialihkan ke Sekunder",
                text: "Kunjungan ini sudah memiliki Diagnosa Primer / Utama. Item dimasukkan sebagai Sekunder.",
                timer: 2000,
                showConfirmButton: false,
            });
        }

        draft.push({
            id: Number(item.id),
            kode: item.kode,
            nama: item.nama,
            kelompok: kel,
        });
        renderDraft(kind);
        syncDefaultKelompokSelect(kind);
    }

    function setupDraftAutocomplete(kind) {
        const is10 = kind === "icd10";
        const input = document.getElementById(is10 ? "diagInputIcd10" : "diagInputIcd9");
        const dropdown = document.getElementById(is10 ? "diagDropdownIcd10" : "diagDropdownIcd9");
        const apiUrl = is10 ? "/api/diagnosa_x/search" : "/api/diagnosa_ix/search";
        if (!input || !dropdown) return;

        let controller = null;
        let items = [];
        let currentIndex = -1;
        let debounceTimer = null;

        async function search() {
            const keyword = input.value.trim();
            if (keyword.length < 2) {
                dropdown.style.display = "none";
                dropdown.innerHTML = "";
                items = [];
                currentIndex = -1;
                return;
            }
            if (controller) controller.abort();
            controller = new AbortController();
            try {
                const res = await fetch(`${apiUrl}?q=${encodeURIComponent(keyword)}`, {
                    signal: controller.signal,
                });
                if (!res.ok) return;
                items = await res.json();
                dropdown.innerHTML = "";
                currentIndex = -1;
                if (!Array.isArray(items) || !items.length) {
                    dropdown.style.display = "none";
                    return;
                }
                items.forEach((it, idx) => {
                    const div = document.createElement("div");
                    div.className = "diag-item";
                    div.textContent = `${it.kode} - ${it.nama}`;
                    div.onclick = () => pick(idx);
                    dropdown.appendChild(div);
                });
                dropdown.style.display = "block";
            } catch (err) {
                if (err.name !== "AbortError") console.error(err);
            }
        }

        function pick(idx) {
            if (!items[idx]) return;
            addToDraft(kind, items[idx]);
            input.value = "";
            dropdown.style.display = "none";
            dropdown.innerHTML = "";
            items = [];
            currentIndex = -1;
        }

        function highlight() {
            const opts = dropdown.querySelectorAll(".diag-item");
            opts.forEach((o) => o.classList.remove("active"));
            if (opts[currentIndex]) {
                opts[currentIndex].classList.add("active");
                opts[currentIndex].scrollIntoView({ block: "nearest" });
            }
        }

        input.addEventListener("input", () => {
            clearTimeout(debounceTimer);
            debounceTimer = setTimeout(search, 180);
        });

        input.addEventListener("keydown", (e) => {
            if (dropdown.style.display !== "block") return;
            if (e.key === "ArrowDown") {
                currentIndex = Math.min(currentIndex + 1, items.length - 1);
                highlight();
                e.preventDefault();
            } else if (e.key === "ArrowUp") {
                currentIndex = Math.max(currentIndex - 1, 0);
                highlight();
                e.preventDefault();
            } else if (e.key === "Enter") {
                if (currentIndex >= 0) pick(currentIndex);
                else if (items.length) pick(0);
                e.preventDefault();
            }
        });

        document.addEventListener("click", (e) => {
            if (!input.contains(e.target) && !dropdown.contains(e.target)) {
                dropdown.style.display = "none";
            }
        });
    }

    async function saveDraft(kind) {
        const { kunjunganId, kunjunganInapId } = getCtxIds();
        if (!kunjunganId) return;

        const is10 = kind === "icd10";
        const draft = is10 ? draftIcd10 : draftIcd9;
        const label = is10 ? "ICD-10" : "ICD-9";

        if (!draft.length) {
            return swalTop({
                icon: "warning",
                title: "Draft Kosong",
                text: `Cari dan pilih minimal 1 ${label} sebelum menyimpan.`,
            });
        }

        const btn = document.getElementById(is10 ? "diagBtnSaveIcd10" : "diagBtnSaveIcd9");
        if (btn) {
            btn.disabled = true;
            btn.dataset.origText = btn.textContent;
            btn.textContent = "Menyimpan...";
        }

        try {
            const res = await fetch("/api/rawat_inap/diagnosa/save", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    kunjungan_id: kunjunganId,
                    kunjungan_inap_id: kunjunganInapId,
                    jenis: kind,
                    items: draft.map((d) => ({ id: d.id, kelompok: d.kelompok })),
                }),
            });
            const rawText = await res.text();
            let json = null;
            try { json = JSON.parse(rawText); } catch (_) {}

            if (!res.ok || !json || !json.success) {
                const errMsg = (json && json.msg)
                    || (res.status === 404
                        ? "Endpoint API diagnosa belum aktif (404). Silakan restart server Python (cakra.py) terlebih dahulu."
                        : `Gagal menyimpan ${label} (HTTP ${res.status}).`);
                return swalTop({
                    icon: "error",
                    title: `Gagal Simpan ${label}`,
                    text: errMsg,
                });
            }

            if (is10) draftIcd10 = [];
            else draftIcd9 = [];
            renderDraft(kind);

            await loadDiagnosa(kunjunganId);
            await swalTop({
                icon: "success",
                title: "Tersimpan",
                text: json.msg || `${label} berhasil disimpan.`,
                timer: 1500,
                showConfirmButton: false,
            });
        } catch (err) {
            console.error(err);
            swalTop({ icon: "error", title: "Error", text: `Koneksi gagal saat menyimpan ${label}: ${err.message || err}` });
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.textContent = btn.dataset.origText || `💾 Simpan ${label}`;
            }
        }
    }

    // =========================================================
    // CPPT PULL DIAGNOSA PANEL (TARIK DATA KE CPPT)
    // =========================================================
    function renderPullPanel(editingSoapId) {
        const container = document.getElementById("cpptPullDiagnosaList");
        if (!container) return;

        const allGroups = [
            { kind: "icd10", title: "🩺 ICD-10 (Penyakit)", rows: cachedDiagnosa.icd10 || [] },
            { kind: "icd9", title: "🛠️ ICD-9 (Tindakan / Prosedur)", rows: cachedDiagnosa.icd9 || [] },
        ];

        const groupsWithRows = allGroups.filter((grp) => grp.rows.length > 0);
        if (!groupsWithRows.length) {
            container.innerHTML = `
                <div class="cppt-pull-empty">
                    Belum ada diagnosa pada kunjungan ini.<br>
                    Klik <b>➕ Tambah Diagnosa Baru</b> untuk menginput ICD-10 / ICD-9.
                </div>
            `;
            if (typeof updateSOAPSectionBadges === "function") updateSOAPSectionBadges();
            return;
        }

        let html = `
            <div style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;">
                <button type="button" class="cppt-copy-instruksi-btn" id="btnCpptSelectAllDiag">✓ Pilih Semua Diagnosa</button>
                <button type="button" class="cppt-copy-instruksi-btn" id="btnCpptUnselectAllDiag" style="background:#f8fafc;color:#475569;border-color:#cbd5e1;">Reset Centang</button>
            </div>
        `;

        groupsWithRows.forEach((sec) => {
            html += `<div class="cppt-pull-group"><div class="cppt-pull-group-title">${sec.title}</div>`;
            sec.rows.forEach((diag) => {
                const linkedIds = Array.isArray(diag.soap_ids) && diag.soap_ids.length
                    ? diag.soap_ids
                    : (diag.soap_id !== null && diag.soap_id !== undefined ? [diag.soap_id] : []);
                const isOwn = Boolean(
                    editingSoapId && linkedIds.some((sid) => Number(sid) === Number(editingSoapId))
                );
                const otherIds = linkedIds.filter(
                    (sid) => !editingSoapId || Number(sid) !== Number(editingSoapId)
                );
                const lockedLegacy = isOwn && !diag.is_standalone;
                const prefix = sec.kind === "icd10" ? "ICD-10" : "ICD-9";
                const summaryText = `[${prefix} ${diag.kode}] ${diag.nama} (${kelompokLabel(diag.kelompok)})`;
                const otherBadges = otherIds
                    .map((sid) => `<span class="ord-link-pill ord-link-linked" title="Diagnosa ini juga dirujuk pada CPPT #${sid}">Tertaut CPPT #${sid}</span>`)
                    .join("");

                html += `
                    <div class="cppt-pull-row">
                        <label style="display:flex;align-items:flex-start;gap:10px;flex:1;cursor:pointer;margin:0;min-width:0;">
                            <input type="checkbox"
                                class="cppt-pull-diag-chk cppt-pull-chk"
                                data-kind="${sec.kind}"
                                data-trx-id="${diag.trx_id}"
                                data-was-linked="${isOwn ? "1" : "0"}"
                                data-standalone="${diag.is_standalone ? "1" : "0"}"
                                ${isOwn ? "checked" : ""}
                                ${lockedLegacy ? "disabled" : ""} />
                            <div class="cppt-pull-main">
                                <div class="cppt-pull-meta">
                                    <span class="cppt-pull-no">${escHtml(diag.kode)}</span>
                                    ${kelompokPillHtml(diag.kelompok)}
                                    <span class="cppt-pull-date">${escHtml(diag.tanggal || "")} • ${escHtml(diag.penginput || "-")}</span>
                                    ${isOwn ? `<span class="ord-link-pill ord-link-linked">${lockedLegacy ? "Bawaan CPPT Ini" : "Tertaut di CPPT Ini"}</span>` : ""}
                                    ${otherBadges}
                                </div>
                                <div class="cppt-pull-items">${escHtml(diag.nama)}</div>
                            </div>
                        </label>
                        <button type="button" class="cppt-copy-instruksi-btn" data-copy-assessment="${escHtml(summaryText)}" title="Salin teks diagnosa ke Catatan Assessment (A)">
                            📋 Salin ke Catatan Assessment
                        </button>
                    </div>
                `;
            });
            html += `</div>`;
        });

        container.innerHTML = html;
        if (typeof updateSOAPSectionBadges === "function") updateSOAPSectionBadges();
    }

    function getSelectedLinkPayload() {
        const res = { icd10_ids: [], icd9_ids: [] };
        document.querySelectorAll("#cpptPullDiagnosaList .cppt-pull-diag-chk:checked").forEach((chk) => {
            if (chk.disabled) return;
            const kind = chk.dataset.kind;
            const id = Number(chk.dataset.trxId);
            if (!id) return;
            if (kind === "icd10") res.icd10_ids.push(id);
            else if (kind === "icd9") res.icd9_ids.push(id);
        });
        return res;
    }

    function getUnlinkPayload(editingSoapId) {
        const res = { icd10_ids: [], icd9_ids: [] };
        if (!editingSoapId) return res;
        document.querySelectorAll("#cpptPullDiagnosaList .cppt-pull-diag-chk").forEach((chk) => {
            if (chk.checked) return;
            if (chk.dataset.wasLinked !== "1" || chk.dataset.standalone !== "1") return;
            const kind = chk.dataset.kind;
            const id = Number(chk.dataset.trxId);
            if (!id) return;
            if (kind === "icd10") res.icd10_ids.push(id);
            else if (kind === "icd9") res.icd9_ids.push(id);
        });
        return res;
    }

    function hasPullSelection() {
        return document.querySelectorAll("#cpptPullDiagnosaList .cppt-pull-diag-chk:checked").length > 0;
    }

    // =========================================================
    // EVENTS
    // =========================================================
    function initGlobalHandlers() {
        document.getElementById("diagSubtabsBar")?.addEventListener("click", (e) => {
            const btn = e.target.closest(".ord-subtab-btn[data-diagsubtab]");
            if (!btn) return;
            document.querySelectorAll("#diagSubtabsBar .ord-subtab-btn").forEach((b) => b.classList.remove("active"));
            document.querySelectorAll("#tabDiagnosa .diag-subpane").forEach((p) => p.classList.add("hidden"));
            btn.classList.add("active");
            document.getElementById(btn.dataset.diagsubtab)?.classList.remove("hidden");
        });

        document.getElementById("btnRefreshRIDiagnosa")?.addEventListener("click", () => {
            loadDiagnosa();
        });

        document.getElementById("diagBtnSaveIcd10")?.addEventListener("click", () => saveDraft("icd10"));
        document.getElementById("diagBtnSaveIcd9")?.addEventListener("click", () => saveDraft("icd9"));

        document.getElementById("tabDiagnosa")?.addEventListener("change", (e) => {
            const sel = e.target.closest(".diag-draft-kel-select");
            if (!sel) return;
            const kind = sel.dataset.kind;
            const idx = Number(sel.dataset.idx);
            const draft = kind === "icd10" ? draftIcd10 : draftIcd9;
            const newVal = sel.value;
            if (!draft[idx]) return;

            if (newVal === "utama") {
                const histHasUtama = (cachedDiagnosa[kind] || []).some(
                    (d) => String(d.kelompok || "").toLowerCase() === "utama"
                );
                const otherDraftUtama = draft.some((d, i) => i !== idx && d.kelompok === "utama");
                if (histHasUtama || otherDraftUtama) {
                    swalTop({
                        icon: "warning",
                        title: "Maksimal 1 Primer / Utama",
                        text: "Sudah ada Diagnosa Primer / Utama pada kunjungan atau draft ini.",
                    });
                    sel.value = draft[idx].kelompok;
                    return;
                }
            }
            draft[idx].kelompok = newVal;
        });

        document.getElementById("tabDiagnosa")?.addEventListener("click", async (e) => {
            const rmBtn = e.target.closest(".diag-rm-draft");
            if (rmBtn) {
                const kind = rmBtn.dataset.kind;
                const idx = Number(rmBtn.dataset.idx);
                if (kind === "icd10") draftIcd10.splice(idx, 1);
                else draftIcd9.splice(idx, 1);
                renderDraft(kind);
                syncDefaultKelompokSelect(kind);
                return;
            }

            const setUtamaBtn = e.target.closest("[data-diag-set-utama]");
            if (setUtamaBtn) {
                const kind = setUtamaBtn.dataset.diagSetUtama;
                const trxId = setUtamaBtn.dataset.trxId;
                try {
                    const res = await fetch(`/api/rawat_inap/diagnosa/${kind}/${trxId}/kelompok`, {
                        method: "PUT",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ kelompok: "utama" }),
                    });
                    const json = await res.json();
                    if (!res.ok || !json.success) {
                        return swalTop({ icon: "error", title: "Gagal", text: json.msg || "Gagal mengubah kelompok." });
                    }
                    await loadDiagnosa();
                    swalTop({
                        icon: "success",
                        title: "Diperbarui",
                        text: "Diagnosa ditetapkan sebagai Primer / Utama.",
                        timer: 1400,
                        showConfirmButton: false,
                    });
                } catch (err) {
                    console.error(err);
                    swalTop({ icon: "error", title: "Error", text: "Gagal mengubah kelompok diagnosa." });
                }
                return;
            }

            const delBtn = e.target.closest("[data-diag-del]");
            if (delBtn && !delBtn.disabled) {
                const kind = delBtn.dataset.diagDel;
                const trxId = delBtn.dataset.trxId;
                const ask = await swalTop({
                    icon: "warning",
                    title: "Hapus Diagnosa Ini?",
                    text: "Data diagnosa akan dihapus permanen dari kunjungan ini.",
                    showCancelButton: true,
                    confirmButtonText: "Hapus",
                    cancelButtonText: "Batal",
                    reverseButtons: true,
                });
                if (!ask.isConfirmed) return;

                try {
                    const res = await fetch(`/api/rawat_inap/diagnosa/${kind}/${trxId}`, { method: "DELETE" });
                    const json = await res.json();
                    if (!res.ok || !json.success) {
                        return swalTop({ icon: "error", title: "Gagal Hapus", text: json.msg || "Diagnosa tidak dapat dihapus." });
                    }
                    await loadDiagnosa();
                    swalTop({
                        icon: "success",
                        title: "Terhapus",
                        text: "Diagnosa berhasil dihapus.",
                        timer: 1400,
                        showConfirmButton: false,
                    });
                } catch (err) {
                    console.error(err);
                    swalTop({ icon: "error", title: "Error", text: "Gagal menghapus diagnosa." });
                }
            }
        });

        document.addEventListener("click", (e) => {
            if (e.target.closest("#btnRefreshPullDiagnosa")) {
                const editId = typeof editingSoapId !== "undefined" ? editingSoapId : null;
                loadDiagnosa().then(() => renderPullPanel(editId));
                return;
            }

            if (e.target.closest("#btnJumpToDiagnosaTab")) {
                const popup = document.getElementById("popupSOAP");
                if (popup) {
                    popup.classList.add("hidden");
                    popup.style.display = "none";
                    document.body.style.overflow = "auto";
                }
                document.querySelector('.tab-btn[data-tab="tabDiagnosa"]')?.click();
                return;
            }

            const copyAssessmentBtn = e.target.closest("[data-copy-assessment]");
            if (copyAssessmentBtn) {
                e.preventDefault();
                e.stopPropagation();
                const text = copyAssessmentBtn.dataset.copyAssessment || "";
                const ta = document.getElementById("inputCatatanAssessment");
                if (ta && text) {
                    const curVal = ta.value.trim();
                    ta.value = curVal ? `${curVal}\n${text}` : text;
                    ta.dispatchEvent(new Event("input", { bubbles: true }));
                    if (typeof updateSOAPSectionBadges === "function") updateSOAPSectionBadges();
                    swalTop({
                        icon: "success",
                        title: "Disalin",
                        text: "Diagnosa disalin ke Catatan Assessment (A).",
                        timer: 1300,
                        showConfirmButton: false,
                    });
                }
                return;
            }

            if (e.target.id === "btnCpptSelectAllDiag") {
                document.querySelectorAll("#cpptPullDiagnosaList .cppt-pull-diag-chk:not(:disabled)").forEach((chk) => {
                    chk.checked = true;
                });
                if (typeof updateSOAPSectionBadges === "function") updateSOAPSectionBadges();
                return;
            }

            if (e.target.id === "btnCpptUnselectAllDiag") {
                document.querySelectorAll("#cpptPullDiagnosaList .cppt-pull-diag-chk:not(:disabled)").forEach((chk) => {
                    chk.checked = chk.dataset.wasLinked === "1";
                });
                if (typeof updateSOAPSectionBadges === "function") updateSOAPSectionBadges();
            }
        });
    }

    document.addEventListener("DOMContentLoaded", () => {
        setupDraftAutocomplete("icd10");
        setupDraftAutocomplete("icd9");
        initGlobalHandlers();
    });

    window.RIDiagnosa = {
        loadDiagnosa,
        getCachedDiagnosa: () => cachedDiagnosa,
        renderPullPanel,
        getSelectedLinkPayload,
        getUnlinkPayload,
        hasPullSelection,
    };
})();
