/* =========================================================
   MASTER ASUHAN KEPERAWATAN — RAWAT INAP
   9 Tabs: Diagnosa Keperawatan, Batas Karakteristik, Faktor Risiko,
   Faktor yang Berhubungan, Tujuan, Kriteria Dan Hasil, Tanda Gejala,
   Intervensi, Implementasi Keperawatan
   ========================================================= */
(function () {
    "use strict";

    const TAB_META = {
        diagnosa: {
            label: "Diagnosa Keperawatan",
            col1Label: "Kode Diagnosa",
            col2Label: "Diagnosa Keperawatan",
            col3Label: "Deskripsi",
            hasDiagFk: false,
            hasKode: true,
            kodeRequired: true,
            kodeLabel: "Kode Diagnosa",
            namaLabel: "Nama Diagnosa Keperawatan",
            deskripsiLabel: "Deskripsi",
        },
        batas_karakteristik: {
            label: "Batas Karakteristik",
            col1Label: "Diagnosa Keperawatan",
            col2Label: "Batas Karakteristik",
            col3Label: "Deskripsi / Keterangan",
            hasDiagFk: true,
            hasKode: false,
            namaLabel: "Nama Batas Karakteristik",
            deskripsiLabel: "Deskripsi / Keterangan",
        },
        faktor_risiko: {
            label: "Faktor Risiko",
            col1Label: "Diagnosa Keperawatan",
            col2Label: "Faktor Risiko",
            col3Label: "Deskripsi / Keterangan",
            hasDiagFk: true,
            hasKode: false,
            namaLabel: "Nama Faktor Risiko",
            deskripsiLabel: "Deskripsi / Keterangan",
        },
        faktor_berhubungan: {
            label: "Faktor yang Berhubungan",
            col1Label: "Diagnosa Keperawatan",
            col2Label: "Faktor yang Berhubungan",
            col3Label: "Deskripsi / Keterangan",
            hasDiagFk: true,
            hasKode: false,
            namaLabel: "Faktor yang Berhubungan",
            deskripsiLabel: "Deskripsi / Keterangan",
        },
        tujuan: {
            label: "Tujuan",
            col1Label: "Diagnosa Keperawatan",
            col2Label: "Tujuan / Luaran (SLKI/NOC)",
            col3Label: "Target / Ekspektasi",
            hasDiagFk: true,
            hasKode: true,
            kodeRequired: false,
            kodeLabel: "Kode Luaran (Opsional)",
            namaLabel: "Tujuan / Luaran Keperawatan",
            deskripsiLabel: "Target / Ekspektasi Capaian",
        },
        kriteria_hasil: {
            label: "Kriteria Dan Hasil",
            col1Label: "Diagnosa Keperawatan",
            col2Label: "Kriteria Dan Hasil",
            col3Label: "Tujuan • Skala / Indikator",
            hasDiagFk: true,
            parentType: "tujuan",
            parentLabel: "Tujuan Terkait (Opsional)",
            hasKode: false,
            namaLabel: "Kriteria Dan Hasil / Indikator",
            deskripsiLabel: "Skala / Target Indikator",
        },
        tanda_gejala: {
            label: "Tanda Gejala",
            col1Label: "Diagnosa Keperawatan",
            col2Label: "Tanda & Gejala",
            col3Label: "Kategori / Keterangan",
            hasDiagFk: true,
            hasKategori: true,
            hasKode: false,
            namaLabel: "Tanda & Gejala",
            deskripsiLabel: "Keterangan Tambahan",
        },
        intervensi: {
            label: "Intervensi",
            col1Label: "Diagnosa Keperawatan",
            col2Label: "Intervensi (SIKI/NIC)",
            col3Label: "Deskripsi / Panduan OTEC",
            hasDiagFk: true,
            hasKode: true,
            kodeRequired: false,
            kodeLabel: "Kode Intervensi (Opsional)",
            namaLabel: "Nama Intervensi Keperawatan",
            deskripsiLabel: "Tindakan (Observasi, Terapeutik, Edukasi, Kolaborasi)",
        },
        implementasi: {
            label: "Implementasi Keperawatan",
            col1Label: "Diagnosa Keperawatan",
            col2Label: "Implementasi Keperawatan",
            col3Label: "Intervensi • Panduan",
            hasDiagFk: true,
            parentType: "intervensi",
            parentLabel: "Intervensi Terkait (Opsional)",
            hasKode: false,
            namaLabel: "Implementasi Keperawatan",
            deskripsiLabel: "Panduan Pelaksanaan / Keterangan",
        },
    };

    const state = {
        tab: "diagnosa",
        page: 1,
        perPage: 10,
        total: 0,
        totalPages: 1,
        sort: "asc",
        options: {
            diagnosa_list: [],
            tujuan_list: [],
            intervensi_list: [],
            tab_counts: {},
        },
    };

    let filterDebounce = null;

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
        if (typeof Swal === "undefined") {
            alert(opts.text || opts.title || "");
            return Promise.resolve({ isConfirmed: true });
        }
        return Swal.fire({
            didOpen: () => {
                const c = document.querySelector(".swal2-container");
                if (c) c.style.zIndex = "99999";
            },
            ...opts,
        });
    }

    function buildFilterQuery(includePaging = true) {
        const params = new URLSearchParams();
        if (includePaging) {
            params.set("page", String(state.page));
            params.set("per_page", String(state.perPage));
        }
        const col1 = document.getElementById("filterCol1")?.value?.trim() || "";
        const col2 = document.getElementById("filterCol2")?.value?.trim() || "";
        const col3 = document.getElementById("filterCol3")?.value?.trim() || "";
        const aktif = document.getElementById("filterAktif")?.value || "";
        const diagId = document.getElementById("askepAdvDiagnosa")?.value || "";
        const q = document.getElementById("askepAdvKeyword")?.value?.trim() || "";
        const sort = document.getElementById("askepAdvSort")?.value || state.sort;

        if (col1) params.set("col1", col1);
        if (col2) params.set("col2", col2);
        if (col3) params.set("col3", col3);
        if (aktif !== "") params.set("aktif", aktif);
        if (diagId) params.set("diagnosa_id", diagId);
        if (q) params.set("q", q);
        if (sort) params.set("sort", sort);
        return params.toString();
    }

    async function loadOptions() {
        try {
            const res = await fetch("/api/rawat_inap/asuhan_keperawatan/options");
            const json = await res.json();
            if (!res.ok || !json.success) return;
            state.options = json;
            updateTabBadges(json.tab_counts || {});
            populateDiagnosaSelects();
        } catch (err) {
            console.error("Failed to load askep options:", err);
        }
    }

    function updateTabBadges(counts) {
        Object.keys(TAB_META).forEach((key) => {
            const el = document.getElementById(`badge-tab-${key}`);
            if (el) el.textContent = counts[key] ?? 0;
        });
    }

    function populateDiagnosaSelects() {
        const list = state.options.diagnosa_list || [];
        const optHtml = list
            .map((d) => `<option value="${d.id}">${escHtml(d.kode)} - ${escHtml(d.nama)}${d.aktif ? "" : " (Nonaktif)"}</option>`)
            .join("");

        const advSel = document.getElementById("askepAdvDiagnosa");
        if (advSel) {
            const prev = advSel.value;
            advSel.innerHTML = `<option value="">-- Semua Diagnosa --</option>${optHtml}`;
            if (prev) advSel.value = prev;
        }

        const formSel = document.getElementById("askepFieldDiagnosa");
        if (formSel) {
            const prev = formSel.value;
            formSel.innerHTML = `<option value="">-- Pilih Diagnosa Keperawatan --</option>${optHtml}`;
            if (prev) formSel.value = prev;
        }
    }

    function populateParentSelect(parentType, selectedDiagId, preselectParentId = null) {
        const sel = document.getElementById("askepFieldParent");
        if (!sel) return;
        const src = parentType === "tujuan"
            ? (state.options.tujuan_list || [])
            : (state.options.intervensi_list || []);
        const filtered = selectedDiagId
            ? src.filter((x) => !x.diagnosa_keperawatan_id || Number(x.diagnosa_keperawatan_id) === Number(selectedDiagId))
            : src;

        sel.innerHTML = `<option value="">-- Opsional --</option>` + filtered
            .map((x) => `<option value="${x.id}">${x.kode ? `[${escHtml(x.kode)}] ` : ""}${escHtml(x.nama)}</option>`)
            .join("");

        if (preselectParentId) {
            sel.value = String(preselectParentId);
        }
    }

    function syncTabChrome() {
        const meta = TAB_META[state.tab];
        if (!meta) return;

        document.querySelectorAll("#askepTabsBar .askep-tab").forEach((btn) => {
            btn.classList.toggle("active", btn.dataset.tab === state.tab);
        });

        document.getElementById("thCol1").textContent = meta.col1Label;
        document.getElementById("thCol2").textContent = meta.col2Label;
        document.getElementById("thCol3").textContent = meta.col3Label;

        const addBtn = document.getElementById("btnAskepAdd");
        if (addBtn) addBtn.textContent = `+ Tambah ${meta.label}`;

        const advDiagWrap = document.getElementById("askepAdvDiagWrap");
        if (advDiagWrap) {
            advDiagWrap.classList.toggle("hidden", state.tab === "diagnosa");
        }
    }

    async function loadTable() {
        const tbody = document.getElementById("askepTableBody");
        if (tbody) {
            tbody.innerHTML = `<tr><td colspan="7" class="askep-empty-row">Memuat data ${escHtml(TAB_META[state.tab]?.label || "")}...</td></tr>`;
        }

        try {
            const qs = buildFilterQuery(true);
            const res = await fetch(`/api/rawat_inap/asuhan_keperawatan/${state.tab}/list?${qs}`);
            const json = await res.json();
            if (!res.ok || !json.success) {
                throw new Error(json.msg || `HTTP ${res.status}`);
            }

            state.total = json.total || 0;
            state.page = json.page || 1;
            state.perPage = json.per_page || 10;
            state.totalPages = json.total_pages || 1;

            renderTableRows(json.items || []);
            renderMeta();
            renderPagination();
        } catch (err) {
            console.error("Error loading askep table:", err);
            if (tbody) {
                tbody.innerHTML = `<tr><td colspan="7" class="askep-empty-row">Gagal memuat data: ${escHtml(err.message)}</td></tr>`;
            }
        }
    }

    function renderTableRows(items) {
        const tbody = document.getElementById("askepTableBody");
        if (!tbody) return;

        if (!items.length) {
            tbody.innerHTML = `<tr><td colspan="7" class="askep-empty-row">Tidak ada data ${escHtml(TAB_META[state.tab]?.label || "")} yang sesuai filter.</td></tr>`;
            return;
        }

        const canEdit = typeof ASKEP_PERMISSIONS !== "undefined" && ASKEP_PERMISSIONS.can_edit;
        const canDelete = typeof ASKEP_PERMISSIONS !== "undefined" && ASKEP_PERMISSIONS.can_delete;

        tbody.innerHTML = items.map((row) => {
            const statusHtml = row.aktif
                ? `<span class="askep-status-pill is-aktif">Aktif</span>`
                : `<span class="askep-status-pill is-nonaktif">Tidak Aktif</span>`;

            const toggleIcon = row.aktif ? "✖" : "✔";
            const toggleTitle = row.aktif ? "Nonaktifkan data ini" : "Aktifkan kembali data ini";
            const toggleCls = row.aktif ? "is-toggle-off" : "is-toggle-on";

            return `
                <tr>
                    <td>${escHtml(row.col1)}</td>
                    <td><strong>${escHtml(row.col2)}</strong></td>
                    <td>${escHtml(row.col3)}</td>
                    <td>${statusHtml}</td>
                    <td class="askep-td-center">
                        <button type="button" class="askep-icon-btn" data-askep-view="${row.id}" title="Lihat detail">👁️</button>
                    </td>
                    <td class="askep-td-center">
                        ${canEdit ? `<button type="button" class="askep-icon-btn" data-askep-edit="${row.id}" title="Ubah data">✏️</button>` : "-"}
                    </td>
                    <td class="askep-td-center">
                        <div class="askep-del-pair">
                            ${canEdit ? `<button type="button" class="askep-icon-btn ${toggleCls}" data-askep-toggle="${row.id}" data-aktif="${row.aktif ? "1" : "0"}" title="${toggleTitle}">${toggleIcon}</button>` : ""}
                            ${canDelete ? `<button type="button" class="askep-icon-btn is-delete" data-askep-del="${row.id}" title="Hapus permanen">🗑️</button>` : ""}
                        </div>
                    </td>
                </tr>
            `;
        }).join("");
    }

    function renderMeta() {
        const rangeEl = document.getElementById("askepRangeInfo");
        const totalEl = document.getElementById("askepTotalInfo");
        if (totalEl) totalEl.textContent = state.total;
        if (!rangeEl) return;

        if (state.total === 0) {
            rangeEl.textContent = "0-0";
            return;
        }
        const start = (state.page - 1) * state.perPage + 1;
        const end = Math.min(state.total, start + state.perPage - 1);
        rangeEl.textContent = `${start}-${end}`;
    }

    function renderPagination() {
        const container = document.getElementById("askepPagination");
        if (!container) return;

        const totalPages = Math.max(1, state.totalPages);
        const cur = state.page;

        let html = `<button type="button" class="askep-page-btn" data-page="${cur - 1}" ${cur <= 1 ? "disabled" : ""}>← Sebelumnya</button>`;

        const maxVisible = 10;
        let start = Math.max(1, cur - 4);
        let end = Math.min(totalPages, start + maxVisible - 1);
        if (end - start < maxVisible - 1) {
            start = Math.max(1, end - maxVisible + 1);
        }

        for (let p = start; p <= end; p++) {
            html += `<button type="button" class="askep-page-btn ${p === cur ? "active" : ""}" data-page="${p}">${p}</button>`;
        }

        html += `<button type="button" class="askep-page-btn" data-page="${cur + 1}" ${cur >= totalPages ? "disabled" : ""}>Berikutnya →</button>`;
        container.innerHTML = html;
    }

    // =========================================================
    // MODALS (ADD / EDIT / VIEW / GUIDE)
    // =========================================================
    function openModal(id) {
        const el = document.getElementById(id);
        if (el) el.classList.remove("hidden");
    }

    function closeModal(id) {
        const el = document.getElementById(id);
        if (el) el.classList.add("hidden");
    }

    function configureFormFields(item = null) {
        const meta = TAB_META[state.tab];
        const isEdit = Boolean(item);

        document.getElementById("modalAskepFormTitle").textContent = `${isEdit ? "Ubah" : "Tambah"} ${meta.label}`;
        document.getElementById("askepFieldId").value = item ? String(item.id) : "";

        const grpDiag = document.getElementById("grpAskepDiagnosa");
        const grpParent = document.getElementById("grpAskepParent");
        const grpKat = document.getElementById("grpAskepKategori");
        const grpKode = document.getElementById("grpAskepKode");

        grpDiag.classList.toggle("hidden", !meta.hasDiagFk);
        grpParent.classList.toggle("hidden", !meta.parentType);
        grpKat.classList.toggle("hidden", !meta.hasKategori);
        grpKode.classList.toggle("hidden", !meta.hasKode);

        const kodeInput = document.getElementById("askepFieldKode");
        const reqKode = document.getElementById("reqAskepKode");
        if (meta.hasKode) {
            document.getElementById("lblAskepKode").firstChild.textContent = `${meta.kodeLabel || "Kode"} `;
            reqKode.style.display = meta.kodeRequired ? "inline" : "none";
            kodeInput.required = Boolean(meta.kodeRequired);
            kodeInput.value = item ? (item.kode || "") : "";
        } else {
            kodeInput.required = false;
            kodeInput.value = "";
        }

        document.getElementById("lblAskepNama").firstChild.textContent = `${meta.namaLabel} `;
        document.getElementById("lblAskepDeskripsi").textContent = meta.deskripsiLabel;

        const diagSel = document.getElementById("askepFieldDiagnosa");
        if (meta.hasDiagFk) {
            diagSel.value = item && item.diagnosa_keperawatan_id ? String(item.diagnosa_keperawatan_id) : "";
        }

        if (meta.parentType) {
            document.getElementById("lblAskepParent").textContent = meta.parentLabel;
            populateParentSelect(meta.parentType, diagSel.value, item ? item.parent_id : null);
        }

        if (meta.hasKategori) {
            document.getElementById("askepFieldKategori").value = (item && item.kategori) || "Mayor - Subjektif";
        }

        document.getElementById("askepFieldNama").value = item ? (item.nama || "") : "";
        document.getElementById("askepFieldDeskripsi").value = item ? (item.deskripsi || "") : "";
        document.getElementById("askepFieldAktif").checked = item ? Boolean(item.aktif) : true;

        openModal("modalAskepForm");
    }

    async function handleEdit(itemId) {
        try {
            const res = await fetch(`/api/rawat_inap/asuhan_keperawatan/${state.tab}/${itemId}`);
            const json = await res.json();
            if (!res.ok || !json.success) {
                return swalTop({ icon: "error", title: "Gagal", text: json.msg || "Data tidak ditemukan." });
            }
            configureFormFields(json.item);
        } catch (err) {
            swalTop({ icon: "error", title: "Error", text: err.message });
        }
    }

    async function handleView(itemId) {
        try {
            const res = await fetch(`/api/rawat_inap/asuhan_keperawatan/${state.tab}/${itemId}`);
            const json = await res.json();
            if (!res.ok || !json.success) {
                return swalTop({ icon: "error", title: "Gagal", text: json.msg || "Data tidak ditemukan." });
            }
            const meta = TAB_META[state.tab];
            const it = json.item;
            document.getElementById("modalAskepViewTitle").textContent = `Detail ${meta.label}`;
            const rows = [];
            if (meta.hasDiagFk) {
                rows.push(["Diagnosa Keperawatan", it.diagnosa_label || "-"]);
            }
            if (meta.hasKode) {
                rows.push([meta.kodeLabel || "Kode", it.kode || "-"]);
            }
            if (meta.hasKategori) {
                rows.push(["Kategori", it.kategori || "-"]);
            }
            rows.push([meta.namaLabel, it.nama || "-"]);
            rows.push([meta.deskripsiLabel, it.deskripsi || "-"]);
            rows.push(["Status", it.aktif ? "Aktif" : "Tidak Aktif"]);

            document.getElementById("modalAskepViewBody").innerHTML = `
                <table class="askep-detail-table">
                    ${rows.map(([k, v]) => `<tr><th>${escHtml(k)}</th><td>${escHtml(v)}</td></tr>`).join("")}
                </table>
            `;
            openModal("modalAskepView");
        } catch (err) {
            swalTop({ icon: "error", title: "Error", text: err.message });
        }
    }

    async function handleSubmitForm(e) {
        e.preventDefault();
        const meta = TAB_META[state.tab];
        const editId = document.getElementById("askepFieldId").value.trim();

        const payload = {
            diagnosa_keperawatan_id: meta.hasDiagFk ? (document.getElementById("askepFieldDiagnosa").value || null) : null,
            parent_id: meta.parentType ? (document.getElementById("askepFieldParent").value || null) : null,
            kategori: meta.hasKategori ? document.getElementById("askepFieldKategori").value : "",
            kode: meta.hasKode ? document.getElementById("askepFieldKode").value.trim() : "",
            nama: document.getElementById("askepFieldNama").value.trim(),
            deskripsi: document.getElementById("askepFieldDeskripsi").value.trim(),
            aktif: document.getElementById("askepFieldAktif").checked,
        };

        const btn = document.getElementById("btnAskepSubmit");
        if (btn) btn.disabled = true;
        try {
            const url = editId
                ? `/api/rawat_inap/asuhan_keperawatan/${state.tab}/${editId}`
                : `/api/rawat_inap/asuhan_keperawatan/${state.tab}/save`;
            const method = editId ? "PUT" : "POST";

            const res = await fetch(url, {
                method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                return swalTop({ icon: "error", title: "Gagal Simpan", text: json.msg || "Gagal menyimpan data." });
            }

            closeModal("modalAskepForm");
            await Promise.all([loadOptions(), loadTable()]);
            swalTop({
                icon: "success",
                title: "Berhasil",
                text: json.msg || "Data berhasil disimpan.",
                timer: 1400,
                showConfirmButton: false,
            });
        } catch (err) {
            swalTop({ icon: "error", title: "Error", text: err.message });
        } finally {
            if (btn) btn.disabled = false;
        }
    }

    async function handleToggle(itemId, currentlyAktif) {
        const actionText = currentlyAktif ? "Nonaktifkan" : "Aktifkan";
        const ask = await swalTop({
            icon: "question",
            title: `${actionText} Data Ini?`,
            text: currentlyAktif
                ? "Data tidak akan muncul pada pilihan aktif, namun riwayat tetap terjaga."
                : "Data akan diaktifkan kembali.",
            showCancelButton: true,
            confirmButtonText: actionText,
            cancelButtonText: "Batal",
            reverseButtons: true,
        });
        if (!ask.isConfirmed) return;

        try {
            const res = await fetch(`/api/rawat_inap/asuhan_keperawatan/${state.tab}/${itemId}/toggle`, {
                method: "PATCH",
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                return swalTop({ icon: "error", title: "Gagal", text: json.msg || "Gagal mengubah status." });
            }
            await Promise.all([loadOptions(), loadTable()]);
            swalTop({ icon: "success", title: "Diperbarui", text: json.msg, timer: 1200, showConfirmButton: false });
        } catch (err) {
            swalTop({ icon: "error", title: "Error", text: err.message });
        }
    }

    async function handleDelete(itemId) {
        const ask = await swalTop({
            icon: "warning",
            title: "Hapus Permanen Data Ini?",
            text: "Data akan dihapus permanen dari Master Asuhan Keperawatan.",
            showCancelButton: true,
            confirmButtonText: "Ya, Hapus",
            cancelButtonText: "Batal",
            reverseButtons: true,
        });
        if (!ask.isConfirmed) return;

        try {
            const res = await fetch(`/api/rawat_inap/asuhan_keperawatan/${state.tab}/${itemId}`, {
                method: "DELETE",
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                return swalTop({ icon: "error", title: "Gagal Hapus", text: json.msg || "Data gagal dihapus." });
            }
            await Promise.all([loadOptions(), loadTable()]);
            swalTop({ icon: "success", title: "Terhapus", text: json.msg, timer: 1300, showConfirmButton: false });
        } catch (err) {
            swalTop({ icon: "error", title: "Error", text: err.message });
        }
    }

    async function downloadBlob(url, fallbackFilename) {
        const res = await fetch(url);
        if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
        }
        const blob = await res.blob();
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = fallbackFilename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(link.href), 1500);
    }

    async function downloadExport(format) {
        const qs = buildFilterQuery(false);
        const url = `/api/rawat_inap/asuhan_keperawatan/${state.tab}/export/${format}?${qs}`;
        const ext = format === "excel" ? "xlsx" : "pdf";
        try {
            await downloadBlob(url, `master_askep_${state.tab}.${ext}`);
        } catch (err) {
            swalTop({ icon: "error", title: "Gagal Ekspor", text: `Tidak dapat mengunduh file ${format.toUpperCase()}: ${err.message}` });
        }
    }

    function openImportModal() {
        const meta = TAB_META[state.tab];
        const titleEl = document.getElementById("modalAskepImportTitle");
        if (titleEl) titleEl.textContent = `📥 Import Excel — ${meta?.label || ""}`;
        const fileEl = document.getElementById("askepImportFile");
        if (fileEl) fileEl.value = "";
        const resEl = document.getElementById("askepImportResult");
        if (resEl) {
            resEl.classList.add("hidden");
            resEl.innerHTML = "";
        }
        openModal("modalAskepImport");
    }

    async function downloadImportTemplate() {
        try {
            await downloadBlob(
                `/api/rawat_inap/asuhan_keperawatan/${state.tab}/import/template`,
                `template_import_askep_${state.tab}.xlsx`
            );
        } catch (err) {
            swalTop({ icon: "error", title: "Gagal Unduh Template", text: err.message });
        }
    }

    async function handleImportSubmit(e) {
        e.preventDefault();
        const fileInput = document.getElementById("askepImportFile");
        const file = fileInput?.files?.[0];
        if (!file) {
            return swalTop({ icon: "warning", title: "Pilih File", text: "Silakan pilih file .xlsx terlebih dahulu." });
        }

        const mode = document.getElementById("askepImportMode")?.value || "skip";
        const formData = new FormData();
        formData.append("file", file);
        formData.append("mode", mode);

        const btn = document.getElementById("btnAskepImportSubmit");
        const origText = btn ? btn.textContent : "";
        if (btn) {
            btn.disabled = true;
            btn.textContent = "⏳ Mengimpor...";
        }

        const resBox = document.getElementById("askepImportResult");
        try {
            const res = await fetch(`/api/rawat_inap/asuhan_keperawatan/${state.tab}/import`, {
                method: "POST",
                body: formData,
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                throw new Error(json.msg || `HTTP ${res.status}`);
            }

            if (resBox) {
                const errs = Array.isArray(json.errors) ? json.errors : [];
                const errHtml = errs.length
                    ? `<ul class="askep-import-errors">${errs.map((er) => `<li>Baris ${er.row}: ${escHtml(er.reason)}</li>`).join("")}</ul>`
                    : "";
                resBox.innerHTML = `
                    <strong>✅ ${escHtml(json.msg)}</strong>
                    <div style="margin-top:4px;font-size:12px;">
                        Total baris dibaca: <b>${json.total_rows || 0}</b> • Baru: <b>${json.inserted || 0}</b> • Diperbarui: <b>${json.updated || 0}</b> • Dilewati: <b>${json.skipped || 0}</b> • Gagal: <b>${errs.length}</b>
                    </div>
                    ${errHtml}
                `;
                resBox.classList.remove("hidden");
            }

            await Promise.all([loadOptions(), loadTable()]);
            swalTop({
                icon: "success",
                title: "Import Selesai",
                text: json.msg,
                timer: 2000,
                showConfirmButton: false,
            });
        } catch (err) {
            swalTop({ icon: "error", title: "Gagal Import", text: err.message });
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.textContent = origText || "🚀 Mulai Import";
            }
        }
    }

    function resetAllFilters() {
        ["filterCol1", "filterCol2", "filterCol3", "askepAdvKeyword"].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.value = "";
        });
        ["filterAktif", "askepAdvDiagnosa"].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.value = "";
        });
        const sortEl = document.getElementById("askepAdvSort");
        if (sortEl) sortEl.value = "asc";
        state.page = 1;
        state.sort = "asc";
    }

    function bindEvents() {
        document.getElementById("askepTabsBar")?.addEventListener("click", (e) => {
            const btn = e.target.closest(".askep-tab[data-tab]");
            if (!btn) return;
            const newTab = btn.dataset.tab;
            if (!newTab || newTab === state.tab) return;
            state.tab = newTab;
            resetAllFilters();
            syncTabChrome();
            loadTable();
        });

        document.getElementById("btnAskepAdvancedToggle")?.addEventListener("click", () => {
            document.getElementById("askepAdvancedBox")?.classList.toggle("hidden");
        });

        document.getElementById("btnAskepAdvApply")?.addEventListener("click", () => {
            state.page = 1;
            loadTable();
        });

        document.getElementById("btnAskepAdvReset")?.addEventListener("click", () => {
            resetAllFilters();
            loadTable();
        });

        ["filterCol1", "filterCol2", "filterCol3"].forEach((id) => {
            document.getElementById(id)?.addEventListener("input", () => {
                clearTimeout(filterDebounce);
                filterDebounce = setTimeout(() => {
                    state.page = 1;
                    loadTable();
                }, 260);
            });
        });

        document.getElementById("filterAktif")?.addEventListener("change", () => {
            state.page = 1;
            loadTable();
        });

        document.getElementById("askepPerPage")?.addEventListener("change", (e) => {
            state.perPage = Number(e.target.value) || 10;
            state.page = 1;
            loadTable();
        });

        document.getElementById("askepPagination")?.addEventListener("click", (e) => {
            const btn = e.target.closest(".askep-page-btn[data-page]");
            if (!btn || btn.disabled) return;
            const targetPage = Number(btn.dataset.page);
            if (!targetPage || targetPage === state.page) return;
            state.page = targetPage;
            loadTable();
        });

        document.getElementById("askepTableBody")?.addEventListener("click", (e) => {
            const viewBtn = e.target.closest("[data-askep-view]");
            if (viewBtn) return handleView(Number(viewBtn.dataset.askepView));

            const editBtn = e.target.closest("[data-askep-edit]");
            if (editBtn) return handleEdit(Number(editBtn.dataset.askepEdit));

            const toggleBtn = e.target.closest("[data-askep-toggle]");
            if (toggleBtn) return handleToggle(Number(toggleBtn.dataset.askepToggle), toggleBtn.dataset.aktif === "1");

            const delBtn = e.target.closest("[data-askep-del]");
            if (delBtn) return handleDelete(Number(delBtn.dataset.askepDel));
        });

        document.getElementById("btnAskepAdd")?.addEventListener("click", () => {
            configureFormFields(null);
        });

        document.getElementById("btnAskepImport")?.addEventListener("click", openImportModal);
        document.getElementById("btnAskepDownloadTemplate")?.addEventListener("click", downloadImportTemplate);
        document.getElementById("askepImportForm")?.addEventListener("submit", handleImportSubmit);

        document.getElementById("askepFieldDiagnosa")?.addEventListener("change", (e) => {
            const meta = TAB_META[state.tab];
            if (meta?.parentType) {
                populateParentSelect(meta.parentType, e.target.value, null);
            }
        });

        document.getElementById("askepFormEl")?.addEventListener("submit", handleSubmitForm);

        document.getElementById("btnAskepPdf")?.addEventListener("click", () => downloadExport("pdf"));
        document.getElementById("btnAskepExcel")?.addEventListener("click", () => downloadExport("excel"));
        document.getElementById("btnAskepPrint")?.addEventListener("click", () => window.print());
        document.getElementById("btnAskepGuide")?.addEventListener("click", () => openModal("modalAskepGuide"));

        document.addEventListener("click", (e) => {
            const closeTarget = e.target.closest("[data-close-modal]");
            if (closeTarget) {
                closeModal(closeTarget.dataset.closeModal);
                return;
            }
            if (e.target.classList.contains("askep-modal")) {
                e.target.classList.add("hidden");
            }
        });
    }

    document.addEventListener("DOMContentLoaded", async () => {
        bindEvents();
        syncTabChrome();
        await Promise.all([loadOptions(), loadTable()]);
    });
})();
