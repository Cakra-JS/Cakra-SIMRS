let _troliList = [];
let _selectedTroliId = null;
let _teItemTimer = null;
let _aiObatTimer = null;

function escTe(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

function openTeModal(id) {
    document.getElementById(id)?.classList.remove("hidden");
}

function closeTeModal(id) {
    document.getElementById(id)?.classList.add("hidden");
}

async function loadTroliList() {
    const grid = document.getElementById("troliCardsGrid");
    if (!grid) return;

    try {
        const res = await fetch("/api/rawat_darurat/troli_emergency/troli");
        const json = await res.json();
        if (!json.success) return;
        _troliList = json.data || [];

        if (!_troliList.length) {
            document.getElementById("troliDetailPanel")?.classList.add("hidden");
            grid.innerHTML = `<div class="te-empty-card">Belum ada Troli Emergency. Klik <strong>+ Tambah Troli</strong> untuk membuat troli IGD pertama.</div>`;
            return;
        }

        if (!_selectedTroliId || !_troliList.some(t => t.troli_id === _selectedTroliId)) {
            _selectedTroliId = _troliList[0].troli_id;
        }

        grid.innerHTML = _troliList.map(t => {
            const segelCls = t.status_segel === "TERSEGEL" ? "te-badge-ok" : (t.status_segel === "TERBUKA" ? "te-badge-danger" : "te-badge-warn");
            return `
                <div class="te-troli-card ${t.troli_id === _selectedTroliId ? 'active' : ''}" onclick="selectTroli(${t.troli_id})">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                        <strong>${escTe(t.kode_troli)}</strong>
                        <span class="te-badge ${segelCls}">${escTe(t.status_segel)}</span>
                    </div>
                    <div style="font-size:13.5px; font-weight:700; color:#0f172a; margin-bottom:4px;">${escTe(t.nama_troli)}</div>
                    <div style="font-size:12px; color:#475569;">Segel: <code>${escTe(t.nomor_segel)}</code> | Item: <strong>${t.total_items}</strong></div>
                    <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:8px;">
                        ${t.expired_count > 0 ? `<span class="te-badge te-badge-danger">ED: ${t.expired_count}</span>` : ""}
                        ${t.near_ed_count > 0 ? `<span class="te-badge te-badge-warn">Hampir ED: ${t.near_ed_count}</span>` : ""}
                        ${t.low_stock_count > 0 ? `<span class="te-badge te-badge-danger">Stok Min: ${t.low_stock_count}</span>` : ""}
                    </div>
                </div>
            `;
        }).join("");

        renderSelectedTroliHeader();
        await loadTroliItems();
        await loadTroliLogs();
    } catch (err) {
        console.error("loadTroliList error:", err);
    }
}

window.selectTroli = async function(troliId) {
    _selectedTroliId = troliId;
    await loadTroliList();
};

function renderSelectedTroliHeader() {
    const t = _troliList.find(x => x.troli_id === _selectedTroliId);
    const panel = document.getElementById("troliDetailPanel");
    if (!t || !panel) return;
    panel.classList.remove("hidden");

    document.getElementById("teSelectedTitle").textContent = `${t.kode_troli} — ${t.nama_troli}`;
    document.getElementById("teSelectedNoSegel").textContent = t.nomor_segel || "-";
    document.getElementById("teSelectedLastCheck").textContent = t.tgl_cek_terakhir || "-";

    const badge = document.getElementById("teSelectedSegelBadge");
    badge.textContent = t.status_segel;
    badge.className = `te-badge ${t.status_segel === "TERSEGEL" ? "te-badge-ok" : (t.status_segel === "TERBUKA" ? "te-badge-danger" : "te-badge-warn")}`;
}

async function loadTroliItems() {
    if (!_selectedTroliId) return;
    const tbody = document.getElementById("tbodyTroliItems");
    if (!tbody) return;
    const q = (document.getElementById("teItemSearch")?.value || "").trim();

    try {
        const res = await fetch(`/api/rawat_darurat/troli_emergency/${_selectedTroliId}/items?q=${encodeURIComponent(q)}`);
        const json = await res.json();
        const rows = json.data || [];
        if (!rows.length) {
            tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; padding:20px; color:#64748b;">Belum ada item di troli ini.</td></tr>`;
            return;
        }
        tbody.innerHTML = rows.map((r, i) => {
            const isDanger = r.ed_status === "EXPIRED" || r.stock_status === "HABIS";
            const isWarn = !isDanger && (r.ed_status === "NEAR_ED" || r.stock_status === "MINIMAL");
            const rowCls = isDanger ? "te-row-danger" : (isWarn ? "te-row-warn" : "");

            let badges = "";
            if (r.ed_status === "EXPIRED") badges += `<span class="te-badge te-badge-danger">EXPIRED</span> `;
            else if (r.ed_status === "NEAR_ED") badges += `<span class="te-badge te-badge-warn">ED ${r.days_to_ed} hr</span> `;
            if (r.stock_status === "HABIS") badges += `<span class="te-badge te-badge-danger">HABIS</span>`;
            else if (r.stock_status === "MINIMAL") badges += `<span class="te-badge te-badge-warn">MINIMAL</span>`;
            if (!badges) badges = `<span class="te-badge te-badge-ok">AMAN</span>`;

            return `
                <tr class="${rowCls}">
                    <td style="text-align:center;">${i + 1}</td>
                    <td><code>${escTe(r.kode_obat)}</code></td>
                    <td><strong>${escTe(r.nama_obat)}</strong> <small style="color:#64748b;">(${escTe(r.satuan)})</small></td>
                    <td>${escTe(r.no_batch)}</td>
                    <td>${escTe(r.tgl_expired)}</td>
                    <td style="text-align:right;">${r.qty_standar}</td>
                    <td style="text-align:right;">${r.qty_min}</td>
                    <td style="text-align:right;"><strong>${r.qty_tersedia}</strong></td>
                    <td>${badges}</td>
                    <td style="text-align:center; white-space:nowrap;">
                        <button type="button" class="te-btn-sm-restock" onclick="openRestockModal(${r.troli_detail_id}, '${escTe(r.nama_obat).replace(/'/g, "\\'")}')">+ Restock</button>
                        <button type="button" class="te-btn-sm-del" onclick="deleteTroliItem(${r.troli_detail_id})">🗑️ Hapus</button>
                    </td>
                </tr>
            `;
        }).join("");
    } catch (err) {
        console.error("loadTroliItems error:", err);
    }
}

async function loadTroliLogs() {
    if (!_selectedTroliId) return;
    const tbody = document.getElementById("tbodyTroliLogs");
    if (!tbody) return;

    try {
        const res = await fetch(`/api/rawat_darurat/troli_emergency/${_selectedTroliId}/logs`);
        const json = await res.json();
        const rows = json.data || [];
        if (!rows.length) {
            tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:20px; color:#64748b;">Belum ada riwayat transaksi troli.</td></tr>`;
            return;
        }
        tbody.innerHTML = rows.map(l => {
            const cls = l.jenis_trx === "PEMAKAIAN" ? "te-badge-danger" : (l.jenis_trx === "RESTOCK" ? "te-badge-ok" : "te-badge-warn");
            return `
                <tr>
                    <td>${escTe(l.tanggal)}</td>
                    <td><span class="te-badge ${cls}">${escTe(l.jenis_trx)}</span></td>
                    <td>${escTe(l.nomor_kunjungan)}</td>
                    <td>${escTe(l.pasien)}</td>
                    <td>${escTe(l.items)}</td>
                    <td><code>${escTe(l.nomor_segel_baru)}</code></td>
                    <td>${escTe(l.petugas)}</td>
                    <td>${escTe(l.keterangan)}</td>
                </tr>
            `;
        }).join("");
    } catch (err) {
        console.error("loadTroliLogs error:", err);
    }
}

window.openRestockModal = function(detailId, namaObat) {
    document.getElementById("rs_troli_detail_id").value = detailId;
    document.getElementById("rs_nama_obat").textContent = namaObat;
    document.getElementById("rs_qty_tambah").value = 1;
    document.getElementById("rs_no_batch").value = "";
    document.getElementById("rs_tgl_expired").value = "";
    document.getElementById("rs_keterangan").value = "";
    openTeModal("modalRestockItem");
};

window.deleteTroliItem = async function(detailId) {
    if (!confirm("Hapus item ini dari daftar troli emergency?")) return;
    const res = await fetch(`/api/rawat_darurat/troli_emergency/item/${detailId}`, { method: "DELETE" });
    const json = await res.json();
    if (json.success) await loadTroliList();
};

document.addEventListener("DOMContentLoaded", () => {
    loadTroliList();

    document.querySelectorAll("[data-close-modal]").forEach(btn => {
        btn.addEventListener("click", () => closeTeModal(btn.dataset.closeModal));
    });

    document.querySelectorAll(".te-tab").forEach(tab => {
        tab.addEventListener("click", () => {
            document.querySelectorAll(".te-tab").forEach(t => t.classList.remove("active"));
            document.querySelectorAll(".te-pane").forEach(p => p.classList.add("hidden"));
            tab.classList.add("active");
            document.getElementById(tab.dataset.tetab)?.classList.remove("hidden");
        });
    });

    document.getElementById("btnRefreshTroli")?.addEventListener("click", loadTroliList);
    document.getElementById("teItemSearch")?.addEventListener("input", () => {
        clearTimeout(_teItemTimer);
        _teItemTimer = setTimeout(loadTroliItems, 200);
    });

    document.getElementById("btnTambahTroli")?.addEventListener("click", () => {
        document.getElementById("modalTroliTitle").textContent = "Tambah Troli Emergency";
        document.getElementById("tm_troli_id").value = "";
        document.getElementById("tm_kode").value = "";
        document.getElementById("tm_nama").value = "";
        document.getElementById("tm_segel").value = "";
        document.getElementById("tm_status_segel").value = "TERSEGEL";
        openTeModal("modalTroliMaster");
    });

    document.getElementById("btnEditTroli")?.addEventListener("click", () => {
        const t = _troliList.find(x => x.troli_id === _selectedTroliId);
        if (!t) return;
        document.getElementById("modalTroliTitle").textContent = "Edit Troli Emergency";
        document.getElementById("tm_troli_id").value = t.troli_id;
        document.getElementById("tm_kode").value = t.kode_troli;
        document.getElementById("tm_nama").value = t.nama_troli;
        document.getElementById("tm_segel").value = t.nomor_segel === "-" ? "" : t.nomor_segel;
        document.getElementById("tm_status_segel").value = t.status_segel;
        openTeModal("modalTroliMaster");
    });

    document.getElementById("btnSaveMasterTroli")?.addEventListener("click", async () => {
        const payload = {
            troli_id: document.getElementById("tm_troli_id").value || null,
            kode_troli: document.getElementById("tm_kode").value.trim(),
            nama_troli: document.getElementById("tm_nama").value.trim(),
            ruangan_id: 2,
            nomor_segel: document.getElementById("tm_segel").value.trim(),
            status_segel: document.getElementById("tm_status_segel").value
        };
        const res = await fetch("/api/rawat_darurat/troli_emergency/troli/save", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        const json = await res.json();
        if (!json.success) return alert(json.message || "Gagal menyimpan troli");
        _selectedTroliId = json.troli_id;
        closeTeModal("modalTroliMaster");
        await loadTroliList();
    });

    document.getElementById("btnCekSegel")?.addEventListener("click", () => {
        const t = _troliList.find(x => x.troli_id === _selectedTroliId);
        if (!t) return;
        document.getElementById("cek_status_segel").value = "TERSEGEL";
        document.getElementById("cek_nomor_segel").value = t.nomor_segel === "-" ? "" : t.nomor_segel;
        document.getElementById("cek_keterangan").value = "";
        openTeModal("modalCekSegel");
    });

    document.getElementById("btnSaveCekSegel")?.addEventListener("click", async () => {
        if (!_selectedTroliId) return;
        const payload = {
            status_segel: document.getElementById("cek_status_segel").value,
            nomor_segel_baru: document.getElementById("cek_nomor_segel").value.trim(),
            keterangan: document.getElementById("cek_keterangan").value.trim()
        };
        const res = await fetch(`/api/rawat_darurat/troli_emergency/troli/${_selectedTroliId}/cek`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        const json = await res.json();
        if (!json.success) return alert(json.message || "Gagal menyimpan cek segel");
        closeTeModal("modalCekSegel");
        await loadTroliList();
    });

    document.getElementById("btnAddItemTroli")?.addEventListener("click", () => {
        document.getElementById("ai_obat_id").value = "";
        document.getElementById("ai_batch_id").value = "";
        document.getElementById("ai_search_obat").value = "";
        document.getElementById("ai_no_batch").value = "";
        document.getElementById("ai_tgl_expired").value = "";
        document.getElementById("ai_obat_dropdown")?.classList.add("hidden");
        openTeModal("modalAddTroliItem");
    });

    document.getElementById("ai_search_obat")?.addEventListener("input", () => {
        clearTimeout(_aiObatTimer);
        const q = (document.getElementById("ai_search_obat")?.value || "").trim();
        const dd = document.getElementById("ai_obat_dropdown");
        if (q.length < 2) {
            dd?.classList.add("hidden");
            return;
        }
        _aiObatTimer = setTimeout(async () => {
            const res = await fetch(`/api/rawat_darurat/troli_emergency/obat/search?q=${encodeURIComponent(q)}`);
            const list = await res.json();
            if (!dd) return;
            dd.innerHTML = list.length
                ? list.map((it, idx) => `
                    <div class="te-dropdown-item" data-idx="${idx}">
                        <strong>${escTe(it.nama_obat)}</strong> <small>(${escTe(it.kode_obat)})</small><br>
                        <small style="color:#475569;">Batch: ${escTe(it.no_batch || '-')} | ED: ${escTe(it.tgl_expired || '-')} | Stok Batch: ${it.stok_batch}</small>
                    </div>`).join("")
                : `<div class="te-dropdown-item">Obat tidak ditemukan</div>`;
            dd.classList.remove("hidden");
            dd.querySelectorAll(".te-dropdown-item[data-idx]").forEach(el => {
                el.addEventListener("click", () => {
                    const it = list[Number(el.dataset.idx)];
                    if (!it) return;
                    document.getElementById("ai_obat_id").value = it.obat_id;
                    document.getElementById("ai_batch_id").value = it.batch_id || "";
                    document.getElementById("ai_search_obat").value = it.nama_obat;
                    document.getElementById("ai_no_batch").value = it.no_batch || "";
                    document.getElementById("ai_tgl_expired").value = it.tgl_expired || "";
                    dd.classList.add("hidden");
                });
            });
        }, 200);
    });

    document.getElementById("btnSaveAddItem")?.addEventListener("click", async () => {
        if (!_selectedTroliId) return;
        const obatId = document.getElementById("ai_obat_id").value;
        if (!obatId) return alert("Pilih obat/BMHP terlebih dahulu dari daftar pencarian.");
        const payload = {
            troli_id: _selectedTroliId,
            obat_id: Number(obatId),
            batch_id: document.getElementById("ai_batch_id").value || null,
            no_batch: document.getElementById("ai_no_batch").value.trim(),
            tgl_expired: document.getElementById("ai_tgl_expired").value || null,
            qty_standar: Number(document.getElementById("ai_qty_standar").value || 0),
            qty_min: Number(document.getElementById("ai_qty_min").value || 0),
            qty_tersedia: Number(document.getElementById("ai_qty_tersedia").value || 0)
        };
        const res = await fetch("/api/rawat_darurat/troli_emergency/item/add", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        const json = await res.json();
        if (!json.success) return alert(json.message || "Gagal menambah item");
        closeTeModal("modalAddTroliItem");
        await loadTroliList();
    });

    document.getElementById("btnSaveRestock")?.addEventListener("click", async () => {
        const detailId = document.getElementById("rs_troli_detail_id").value;
        if (!detailId) return;
        const payload = {
            qty_tambah: Number(document.getElementById("rs_qty_tambah").value || 0),
            no_batch: document.getElementById("rs_no_batch").value.trim(),
            tgl_expired: document.getElementById("rs_tgl_expired").value || null,
            keterangan: document.getElementById("rs_keterangan").value.trim()
        };
        const res = await fetch(`/api/rawat_darurat/troli_emergency/item/${detailId}/restock`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        const json = await res.json();
        if (!json.success) return alert(json.message || "Gagal restock");
        closeTeModal("modalRestockItem");
        await loadTroliList();
    });
});
