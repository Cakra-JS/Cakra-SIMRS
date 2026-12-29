let _mkTimer = null;

function escMk(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

async function loadMasterKesadaran() {
    const tbody = document.getElementById("tbodyKesadaran");
    if (!tbody) return;
    const q = (document.getElementById("searchKesadaran")?.value || "").trim();
    tbody.innerHTML = `<tr><td colspan="4" class="mk-empty">Memuat data kesadaran...</td></tr>`;

    try {
        const res = await fetch(`/api/admin/master_kesadaran/list?q=${encodeURIComponent(q)}`);
        const json = await res.json();
        if (!json.success) {
            tbody.innerHTML = `<tr><td colspan="4" class="mk-empty">${escMk(json.message || "Gagal memuat data")}</td></tr>`;
            return;
        }
        const rows = json.data || [];
        if (!rows.length) {
            tbody.innerHTML = `<tr><td colspan="4" class="mk-empty">Belum ada data kesadaran.</td></tr>`;
            return;
        }
        tbody.innerHTML = rows.map((row, idx) => `
            <tr>
                <td style="text-align:center;">${idx + 1}</td>
                <td style="text-align:center;"><code>${row.id}</code></td>
                <td><strong>${escMk(row.nama)}</strong></td>
                <td style="text-align:center;">
                    ${CAN_EDIT ? `<button type="button" class="mk-btn-edit" onclick="openEditKesadaran(${row.id}, '${escMk(row.nama).replace(/'/g, "\\'")}')">Edit</button>` : ""}
                    ${CAN_DELETE ? `<button type="button" class="mk-btn-del" onclick="deleteKesadaran(${row.id}, '${escMk(row.nama).replace(/'/g, "\\'")}')">Hapus</button>` : ""}
                </td>
            </tr>
        `).join("");
    } catch (err) {
        console.error("loadMasterKesadaran error:", err);
        tbody.innerHTML = `<tr><td colspan="4" class="mk-empty">Terjadi kesalahan saat memuat data.</td></tr>`;
    }
}

function openTambahKesadaran() {
    document.getElementById("modalKesadaranTitle").textContent = "Tambah Kesadaran";
    document.getElementById("mk_id").value = "";
    document.getElementById("mk_nama").value = "";
    document.getElementById("modalKesadaran")?.classList.remove("hidden");
    setTimeout(() => document.getElementById("mk_nama")?.focus(), 50);
}

window.openEditKesadaran = function(id, nama) {
    document.getElementById("modalKesadaranTitle").textContent = "Edit Kesadaran";
    document.getElementById("mk_id").value = id;
    document.getElementById("mk_nama").value = nama;
    document.getElementById("modalKesadaran")?.classList.remove("hidden");
    setTimeout(() => document.getElementById("mk_nama")?.focus(), 50);
};

function closeModalKesadaran() {
    document.getElementById("modalKesadaran")?.classList.add("hidden");
}

async function saveKesadaran() {
    const id = document.getElementById("mk_id").value;
    const nama = (document.getElementById("mk_nama").value || "").trim();
    if (!nama) {
        alert("Nama kesadaran wajib diisi.");
        document.getElementById("mk_nama")?.focus();
        return;
    }

    const url = id ? `/api/admin/master_kesadaran/update/${id}` : "/api/admin/master_kesadaran/save";
    try {
        const res = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ nama })
        });
        const json = await res.json();
        if (!json.success) {
            alert(json.message || "Gagal menyimpan data kesadaran.");
            return;
        }
        closeModalKesadaran();
        await loadMasterKesadaran();
    } catch (err) {
        console.error("saveKesadaran error:", err);
        alert("Terjadi kesalahan saat menyimpan data.");
    }
}

window.deleteKesadaran = async function(id, nama) {
    if (!confirm(`Hapus master kesadaran "${nama}"?`)) return;
    try {
        const res = await fetch(`/api/admin/master_kesadaran/delete/${id}`, { method: "DELETE" });
        const json = await res.json();
        if (!json.success) {
            alert(json.message || "Gagal menghapus data kesadaran.");
            return;
        }
        await loadMasterKesadaran();
    } catch (err) {
        console.error("deleteKesadaran error:", err);
        alert("Terjadi kesalahan saat menghapus data.");
    }
};

document.addEventListener("DOMContentLoaded", () => {
    loadMasterKesadaran();
    document.getElementById("btnTambahKesadaran")?.addEventListener("click", openTambahKesadaran);
    document.getElementById("btnRefreshKesadaran")?.addEventListener("click", loadMasterKesadaran);
    document.getElementById("btnCloseModalKesadaran")?.addEventListener("click", closeModalKesadaran);
    document.getElementById("btnBatalKesadaran")?.addEventListener("click", closeModalKesadaran);
    document.getElementById("btnSimpanKesadaran")?.addEventListener("click", saveKesadaran);
    document.getElementById("modalKesadaran")?.addEventListener("click", (e) => {
        if (e.target.id === "modalKesadaran") closeModalKesadaran();
    });
    document.getElementById("mk_nama")?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
            e.preventDefault();
            saveKesadaran();
        }
    });
    document.getElementById("searchKesadaran")?.addEventListener("input", () => {
        clearTimeout(_mkTimer);
        _mkTimer = setTimeout(loadMasterKesadaran, 200);
    });
});
