(function () {
    let OPTIONS = { ruangan: [], cara_bayar: [], kelas: [], tindakan: [], obat_bmhp: [] };
    let PAKET_LIST = [];
    let draftTindakan = [];
    let draftBmhp = [];
    let draftObat = [];

    const fmtRp = (n) => "Rp " + Number(n || 0).toLocaleString("id-ID");

    async function loadOptions() {
        const res = await fetch("/api/admin/master_paket/options");
        const json = await res.json();
        if (!json.success) return;
        OPTIONS = json;

        const fill = (id, list, emptyLabel) => {
            const el = document.getElementById(id);
            if (!el) return;
            el.innerHTML = `<option value="">${emptyLabel}</option>` +
                list.map(x => `<option value="${x.id}">${x.nama}</option>`).join("");
        };

        fill("filterPaketRuangan", OPTIONS.ruangan, "Semua Ruangan");
        fill("paket_ruangan", OPTIONS.ruangan, "Semua Ruangan (Umum)");
        fill("paket_carabayar", OPTIONS.cara_bayar, "-- Pilih Cara Bayar --");
        fill("paket_kelas", OPTIONS.kelas, "-- Pilih Kelas --");
    }

    async function loadList() {
        const res = await fetch("/api/admin/master_paket/list");
        const json = await res.json();
        if (json.success) PAKET_LIST = json.data || [];
        renderTable();
    }

    function renderTable() {
        const tbody = document.getElementById("tbodyMasterPaket");
        if (!tbody) return;
        const rFilter = document.getElementById("filterPaketRuangan")?.value || "";
        const kw = (document.getElementById("searchPaketInput")?.value || "").trim().toLowerCase();

        const rows = PAKET_LIST.filter(p => {
            if (rFilter && String(p.ruangan_id || "") !== String(rFilter)) return false;
            if (kw && !`${p.kode_paket} ${p.nama_paket}`.toLowerCase().includes(kw)) return false;
            return true;
        });

        if (!rows.length) {
            tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; padding:20px; color:#64748B;">Belum ada paket pemeriksaan.</td></tr>`;
            return;
        }

        tbody.innerHTML = rows.map((p, i) => `
            <tr>
                <td>${i + 1}</td>
                <td><strong>${p.kode_paket}</strong></td>
                <td><strong>${p.nama_paket}</strong></td>
                <td>${p.ruangan_nama}</td>
                <td>${p.cara_bayar_nama} / ${p.kelas_nama}</td>
                <td>${p.mode_harga === "OTOMATIS_SUM" ? "Otomatis Sum" : "Harga Tetap"}</td>
                <td><strong>${fmtRp(p.harga_paket)}</strong></td>
                <td>
                    <span class="paket-pill">🩺 ${p.tindakan_items.length} Tindakan</span>
                    <span class="paket-pill">📦 ${p.bmhp_items.length} BMHP</span>
                    <span class="paket-pill">💊 ${p.obat_items.length} Obat</span>
                </td>
                <td><span class="paket-pill ${p.status ? "paket-status-ok" : "paket-status-off"}">${p.status ? "Aktif" : "Nonaktif"}</span></td>
                <td>
                    <button type="button" class="btn-paket-refresh" onclick="editPaket(${p.paket_id})" style="padding:4px 8px; font-size:11.5px;">✏️ Edit</button>
                    <button type="button" class="btn-paket-refresh" onclick="togglePaket(${p.paket_id})" style="padding:4px 8px; font-size:11.5px;">${p.status ? "⏸" : "▶"}</button>
                </td>
            </tr>
        `).join("");
    }

    function recalcHargaAuto() {
        const mode = document.getElementById("paket_mode_harga")?.value;
        const hargaEl = document.getElementById("paket_harga");
        if (!hargaEl) return;
        if (mode === "OTOMATIS_SUM") {
            const total = draftTindakan.reduce((s, t) => s + (Number(t.qty || 1) * Number(t.harga || 0)), 0);
            hargaEl.value = total;
            hargaEl.readOnly = true;
        } else {
            hargaEl.readOnly = false;
        }
    }

    function renderDrafts() {
        document.getElementById("cntPaketTindakan").textContent = draftTindakan.length;
        document.getElementById("cntPaketBmhp").textContent = draftBmhp.length;
        document.getElementById("cntPaketObat").textContent = draftObat.length;

        document.getElementById("tbodyPaketTindakan").innerHTML = draftTindakan.length
            ? draftTindakan.map((t, i) => `
                <tr>
                    <td>${t.nama}</td>
                    <td>${t.qty}</td>
                    <td>${fmtRp(t.harga)}</td>
                    <td><strong>${fmtRp(t.qty * t.harga)}</strong></td>
                    <td><button type="button" onclick="removeDraftItem('t', ${i})" style="border:none; background:#FEE2E2; color:#B91C1C; border-radius:5px; padding:3px 7px; cursor:pointer;">🗑</button></td>
                </tr>
            `).join("")
            : `<tr><td colspan="5" style="text-align:center; color:#64748B;">Belum ada tindakan</td></tr>`;

        document.getElementById("tbodyPaketBmhp").innerHTML = draftBmhp.length
            ? draftBmhp.map((b, i) => `
                <tr>
                    <td>${b.nama}</td>
                    <td>${b.qty}</td>
                    <td>${b.satuan}</td>
                    <td>${b.is_ditagihkan ? "Tagih Terpisah" : "Include di Tarif"}</td>
                    <td><button type="button" onclick="removeDraftItem('b', ${i})" style="border:none; background:#FEE2E2; color:#B91C1C; border-radius:5px; padding:3px 7px; cursor:pointer;">🗑</button></td>
                </tr>
            `).join("")
            : `<tr><td colspan="5" style="text-align:center; color:#64748B;">Belum ada BMHP</td></tr>`;

        document.getElementById("tbodyPaketObat").innerHTML = draftObat.length
            ? draftObat.map((o, i) => `
                <tr>
                    <td>${o.nama}</td>
                    <td>${o.qty}</td>
                    <td>${o.satuan}</td>
                    <td>${o.signa || "-"}</td>
                    <td><button type="button" onclick="removeDraftItem('o', ${i})" style="border:none; background:#FEE2E2; color:#B91C1C; border-radius:5px; padding:3px 7px; cursor:pointer;">🗑</button></td>
                </tr>
            `).join("")
            : `<tr><td colspan="5" style="text-align:center; color:#64748B;">Belum ada obat</td></tr>`;

        recalcHargaAuto();
    }

    window.removeDraftItem = (type, idx) => {
        if (type === "t") draftTindakan.splice(idx, 1);
        else if (type === "b") draftBmhp.splice(idx, 1);
        else draftObat.splice(idx, 1);
        renderDrafts();
    };

    window.editPaket = (paketId) => {
        const p = PAKET_LIST.find(x => x.paket_id === paketId);
        if (!p) return;
        document.getElementById("modalPaketTitle").textContent = "Edit Paket Pemeriksaan";
        document.getElementById("paket_id").value = p.paket_id;
        document.getElementById("paket_kode").value = p.kode_paket;
        document.getElementById("paket_nama").value = p.nama_paket;
        document.getElementById("paket_ruangan").value = p.ruangan_id || "";
        document.getElementById("paket_carabayar").value = p.cara_bayar_id || "";
        document.getElementById("paket_kelas").value = p.kelas_pelayanan_id || "";
        document.getElementById("paket_mode_harga").value = p.mode_harga || "OTOMATIS_SUM";
        document.getElementById("paket_harga").value = p.harga_paket || 0;
        document.getElementById("paket_status").checked = p.status !== false;

        draftTindakan = p.tindakan_items.map(x => ({ ...x }));
        draftBmhp = p.bmhp_items.map(x => ({ ...x }));
        draftObat = p.obat_items.map(x => ({ ...x }));
        renderDrafts();
        document.getElementById("modalMasterPaket").classList.remove("hidden");
    };

    window.togglePaket = async (paketId) => {
        await fetch(`/api/admin/master_paket/toggle-status/${paketId}`, { method: "POST" });
        loadList();
    };

    document.addEventListener("DOMContentLoaded", async () => {
        await loadOptions();
        await loadList();

        document.getElementById("filterPaketRuangan")?.addEventListener("change", renderTable);
        document.getElementById("searchPaketInput")?.addEventListener("input", renderTable);
        document.getElementById("btnRefreshPaket")?.addEventListener("click", loadList);
        document.getElementById("paket_mode_harga")?.addEventListener("change", recalcHargaAuto);

        document.getElementById("btnTambahPaket")?.addEventListener("click", () => {
            document.getElementById("modalPaketTitle").textContent = "+ Tambah Paket Pemeriksaan";
            document.getElementById("paket_id").value = "";
            document.getElementById("paket_kode").value = "";
            document.getElementById("paket_nama").value = "";
            document.getElementById("paket_ruangan").value = "";
            document.getElementById("paket_carabayar").value = "";
            document.getElementById("paket_kelas").value = "";
            document.getElementById("paket_mode_harga").value = "OTOMATIS_SUM";
            document.getElementById("paket_harga").value = 0;
            document.getElementById("paket_status").checked = true;
            draftTindakan = [];
            draftBmhp = [];
            draftObat = [];
            renderDrafts();
            document.getElementById("modalMasterPaket").classList.remove("hidden");
        });

        const closeModal = () => document.getElementById("modalMasterPaket")?.classList.add("hidden");
        document.getElementById("btnCloseModalPaket")?.addEventListener("click", closeModal);
        document.getElementById("btnCancelModalPaket")?.addEventListener("click", closeModal);

        document.querySelectorAll(".paket-tab-btn").forEach(btn => {
            btn.addEventListener("click", () => {
                document.querySelectorAll(".paket-tab-btn").forEach(b => b.classList.remove("active"));
                document.querySelectorAll(".paket-tab-panel").forEach(p => p.classList.remove("active"));
                btn.classList.add("active");
                document.getElementById(btn.dataset.ptab)?.classList.add("active");
            });
        });

        document.getElementById("btnAddPaketTindakan")?.addEventListener("click", () => {
            const tid = document.getElementById("addPaketTindakanId")?.value;
            const nama = document.getElementById("addPaketTindakanNama")?.value;
            if (!tid) return;
            const hargaCustom = document.getElementById("addPaketTindakanHarga")?.value;
            const tarifRef = Number(document.getElementById("addPaketTindakanTarifRef")?.value || 0);
            const harga = hargaCustom !== "" ? Number(hargaCustom) : tarifRef;
            draftTindakan.push({
                tindakan_id: Number(tid),
                nama,
                qty: Math.max(1, Number(document.getElementById("addPaketTindakanQty")?.value || 1)),
                harga,
                harga_satuan_paket: hargaCustom !== "" ? harga : null,
            });
            document.getElementById("addPaketTindakanId").value = "";
            document.getElementById("addPaketTindakanNama").value = "";
            document.getElementById("addPaketTindakanTarifRef").value = "";
            if (document.getElementById("addPaketTindakanHarga")) document.getElementById("addPaketTindakanHarga").value = "";
            renderDrafts();
        });

        document.getElementById("btnAddPaketBmhp")?.addEventListener("click", () => {
            const oid = document.getElementById("addPaketBmhpId")?.value;
            const nama = document.getElementById("addPaketBmhpNama")?.value;
            const satuan = document.getElementById("addPaketBmhpSatuan")?.value || "pcs";
            if (!oid) return;
            draftBmhp.push({
                obat_id: Number(oid),
                nama,
                qty: Math.max(1, Number(document.getElementById("addPaketBmhpQty")?.value || 1)),
                satuan,
                is_ditagihkan: document.getElementById("addPaketBmhpTagih")?.value === "1",
            });
            document.getElementById("addPaketBmhpId").value = "";
            document.getElementById("addPaketBmhpNama").value = "";
            document.getElementById("addPaketBmhpSatuan").value = "";
            renderDrafts();
        });

        document.getElementById("btnAddPaketObat")?.addEventListener("click", () => {
            const oid = document.getElementById("addPaketObatId")?.value;
            const nama = document.getElementById("addPaketObatNama")?.value;
            const satuan = document.getElementById("addPaketObatSatuan")?.value || "pcs";
            if (!oid) return;
            draftObat.push({
                obat_id: Number(oid),
                nama,
                qty: Math.max(1, Number(document.getElementById("addPaketObatQty")?.value || 1)),
                satuan,
                signa: (document.getElementById("addPaketObatSigna")?.value || "").trim(),
            });
            document.getElementById("addPaketObatId").value = "";
            document.getElementById("addPaketObatNama").value = "";
            document.getElementById("addPaketObatSatuan").value = "";
            if (document.getElementById("addPaketObatSigna")) document.getElementById("addPaketObatSigna").value = "";
            renderDrafts();
        });

        // ================= PICKER TABEL PER-KOLOM + PAGINATION =================
        let pickerMode = "TINDAKAN";
        let pickerPage = 1;
        let pickerFilterNama = "";
        let pickerFilterSatuan = "";

        window.openPaketPicker = (mode) => {
            pickerMode = mode;
            pickerPage = 1;
            pickerFilterNama = "";
            pickerFilterSatuan = "";
            const titleEl = document.getElementById("paketPickerTitle");
            if (titleEl) {
                titleEl.textContent = mode === "TINDAKAN" ? "Pilih Tindakan" : mode === "BMHP" ? "Pilih BHP / BMHP" : "Pilih Obat";
            }
            const thead = document.getElementById("paketPickerThead");
            if (thead) {
                if (mode === "TINDAKAN") {
                    thead.innerHTML = `
                        <tr>
                            <th style="width:58px; text-align:center;">Pilih</th>
                            <th>Nama Tindakan</th>
                            <th style="width:160px; text-align:right;">Tarif Referensi</th>
                        </tr>
                        <tr class="filter-row">
                            <th></th>
                            <th><input type="text" id="pickerColNama" class="paket-col-input" placeholder="Cari nama tindakan..."></th>
                            <th></th>
                        </tr>
                    `;
                } else {
                    const sats = [...new Set((OPTIONS.obat_bmhp || []).map(o => o.satuan).filter(Boolean))].sort();
                    thead.innerHTML = `
                        <tr>
                            <th style="width:58px; text-align:center;">Pilih</th>
                            <th>Nama Item</th>
                            <th style="width:150px;">Satuan Kecil</th>
                        </tr>
                        <tr class="filter-row">
                            <th></th>
                            <th><input type="text" id="pickerColNama" class="paket-col-input" placeholder="Cari nama / kode..."></th>
                            <th>
                                <select id="pickerColSatuan" class="paket-col-select">
                                    <option value="">- Pilih -</option>
                                    ${sats.map(s => `<option value="${s}">${s}</option>`).join("")}
                                </select>
                            </th>
                        </tr>
                    `;
                }
            }
            document.getElementById("pickerColNama")?.addEventListener("input", (e) => {
                pickerFilterNama = e.target.value || "";
                pickerPage = 1;
                renderPickerTable();
            });
            document.getElementById("pickerColSatuan")?.addEventListener("change", (e) => {
                pickerFilterSatuan = e.target.value || "";
                pickerPage = 1;
                renderPickerTable();
            });
            renderPickerTable();
            document.getElementById("modalPaketItemPicker")?.classList.remove("hidden");
            document.getElementById("pickerColNama")?.focus();
        };

        function renderPickerTable() {
            const tbody = document.getElementById("paketPickerTbody");
            const countInfo = document.getElementById("paketPickerCountInfo");
            const pagEl = document.getElementById("paketPickerPagination");
            if (!tbody) return;

            const kw = pickerFilterNama.trim().toLowerCase();
            const pageSize = Number(document.getElementById("paketPickerPageSize")?.value || 10);
            const source = pickerMode === "TINDAKAN" ? (OPTIONS.tindakan || []) : (OPTIONS.obat_bmhp || []);
            const filtered = source.filter(it => {
                if (kw && !`${it.nama || ""} ${it.kode || ""}`.toLowerCase().includes(kw)) return false;
                if (pickerMode !== "TINDAKAN" && pickerFilterSatuan && it.satuan !== pickerFilterSatuan) return false;
                return true;
            });

            const total = filtered.length;
            const totalPages = Math.max(1, Math.ceil(total / pageSize));
            if (pickerPage > totalPages) pickerPage = totalPages;
            const start = (pickerPage - 1) * pageSize;
            const slice = filtered.slice(start, start + pageSize);

            if (countInfo) {
                countInfo.textContent = total
                    ? `Menampilkan ${start + 1}-${Math.min(start + pageSize, total)} dari ${total} hasil.`
                    : `Menampilkan 0 hasil.`;
            }

            tbody.innerHTML = slice.length
                ? slice.map(it => {
                    if (pickerMode === "TINDAKAN") {
                        return `
                            <tr>
                                <td style="text-align:center;"><button type="button" class="paket-pick-check" data-id="${it.id}" data-nama="${(it.nama || "").replace(/"/g, "&quot;")}" data-harga="${it.tarif_ref || 0}">✔</button></td>
                                <td><strong>${it.nama}</strong></td>
                                <td style="text-align:right; font-weight:700;">${fmtRp(it.tarif_ref)}</td>
                            </tr>
                        `;
                    }
                    return `
                        <tr>
                            <td style="text-align:center;"><button type="button" class="paket-pick-check" data-id="${it.id}" data-nama="${(it.nama || "").replace(/"/g, "&quot;")}" data-satuan="${it.satuan || "pcs"}">✔</button></td>
                            <td><strong>${it.nama}</strong>${it.kode ? `<div style="font-size:11px; color:#64748B;">${it.kode}</div>` : ""}</td>
                            <td>${it.satuan || "-"}</td>
                        </tr>
                    `;
                }).join("")
                : `<tr><td colspan="3" style="text-align:center; padding:18px; color:#64748B;">Data tidak ditemukan.</td></tr>`;

            if (pagEl) {
                let pgHtml = `<button type="button" class="paket-pg-btn" data-pg="${pickerPage - 1}" ${pickerPage <= 1 ? "disabled" : ""}>‹</button>`;
                for (let p = 1; p <= Math.min(totalPages, 10); p++) {
                    pgHtml += `<button type="button" class="paket-pg-btn ${p === pickerPage ? "active" : ""}" data-pg="${p}">${p}</button>`;
                }
                pgHtml += `<button type="button" class="paket-pg-btn" data-pg="${pickerPage + 1}" ${pickerPage >= totalPages ? "disabled" : ""}>›</button>`;
                pagEl.innerHTML = pgHtml;
            }
        }

        document.getElementById("btnClosePaketPicker")?.addEventListener("click", () => {
            document.getElementById("modalPaketItemPicker")?.classList.add("hidden");
        });
        document.getElementById("paketPickerPageSize")?.addEventListener("change", () => { pickerPage = 1; renderPickerTable(); });
        document.getElementById("paketPickerPagination")?.addEventListener("click", (e) => {
            const btn = e.target.closest(".paket-pg-btn[data-pg]");
            if (!btn || btn.disabled) return;
            pickerPage = Number(btn.dataset.pg);
            renderPickerTable();
        });
        document.getElementById("paketPickerTbody")?.addEventListener("click", (e) => {
            const pick = e.target.closest(".paket-pick-check");
            if (!pick) return;
            if (pickerMode === "TINDAKAN") {
                document.getElementById("addPaketTindakanId").value = pick.dataset.id;
                document.getElementById("addPaketTindakanNama").value = pick.dataset.nama;
                document.getElementById("addPaketTindakanTarifRef").value = pick.dataset.harga || 0;
            } else if (pickerMode === "BMHP") {
                document.getElementById("addPaketBmhpId").value = pick.dataset.id;
                document.getElementById("addPaketBmhpNama").value = pick.dataset.nama;
                document.getElementById("addPaketBmhpSatuan").value = pick.dataset.satuan || "pcs";
            } else {
                document.getElementById("addPaketObatId").value = pick.dataset.id;
                document.getElementById("addPaketObatNama").value = pick.dataset.nama;
                document.getElementById("addPaketObatSatuan").value = pick.dataset.satuan || "pcs";
            }
            document.getElementById("modalPaketItemPicker")?.classList.add("hidden");
        });

        document.getElementById("btnSimpanMasterPaket")?.addEventListener("click", async () => {
            const payload = {
                paket_id: document.getElementById("paket_id").value || null,
                kode_paket: document.getElementById("paket_kode").value.trim(),
                nama_paket: document.getElementById("paket_nama").value.trim(),
                ruangan_id: document.getElementById("paket_ruangan").value || null,
                cara_bayar_id: document.getElementById("paket_carabayar").value || null,
                kelas_pelayanan_id: document.getElementById("paket_kelas").value || null,
                mode_harga: document.getElementById("paket_mode_harga").value,
                harga_paket: Number(document.getElementById("paket_harga").value || 0),
                status: document.getElementById("paket_status").checked,
                tindakan_items: draftTindakan,
                bmhp_items: draftBmhp,
                obat_items: draftObat,
            };
            const res = await fetch("/api/admin/master_paket/save", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                Swal.fire("Gagal", json.message || "Gagal menyimpan paket", "error");
                return;
            }
            closeModal();
            Swal.fire({ icon: "success", title: "Tersimpan", text: json.message, timer: 1400, showConfirmButton: false });
            loadList();
        });
    });
})();
