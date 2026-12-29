// ===============================
// STATE
// ===============================
let currentEditId = null;

// ===============================
// INIT
// ===============================
document.addEventListener("DOMContentLoaded", () => {
    loadDokter();

    // open popup
    document.getElementById("btnOpenDokter").onclick = () => {
        resetForm();
        currentEditId = null;
        loadRuangan();
        document.getElementById("popupDokter").classList.remove("hidden");
    };

    // close popup
    document.getElementById("btnCloseDokter").onclick = () => {
        document.getElementById("popupDokter").classList.add("hidden");
    };

    // simpan
    document.getElementById("btnSimpanDokter").onclick = simpanDokter;
});

// ===============================
// LOAD DATA
// ===============================
async function loadDokter() {
    try {
        const res = await fetch("/api/admin/master_dokter/list");
        const data = await res.json();

        renderTable(data.data || []);
    } catch (err) {
        console.error(err);
        Swal.fire("Error", "Gagal load data dokter", "error");
    }
}

// ===============================
// RENDER TABLE
// ===============================
function renderTable(list) {
    const tbody = document.getElementById("dokterTableBody");

    if (!list.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="8" style="text-align:center;">
                    Belum ada data dokter
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = "";

    list.forEach((d, i) => {
        const tr = document.createElement("tr");

        const gelar = `${d.gelar_depan || ""} ${d.nama_dokter} ${d.gelar_belakang || ""}`;

        const statusBadge = d.status
            ? `<span class="badge-aktif">Aktif</span>`
            : `<span class="badge-nonaktif">Nonaktif</span>`;

        const ttd = d.tanda_tangan
            ? `<img src="${d.tanda_tangan}" class="ttd-preview">`
            : "-";

        tr.innerHTML = `
            <td>${i + 1}</td>
            <td>${d.nama_dokter}</td>
            <td>${d.nik || "-"}</td>
            <td>${gelar}</td>
            <td>${d.satusehat_id || "-"}</td>
            <td>${statusBadge}</td>
            <td>${ttd}</td>
            <td>
                <button class="btn-edit" data-id="${d.dokter_id}">✏</button>
                <button class="btn-hapus" data-id="${d.dokter_id}">🗑</button>
            </td>
        `;

        tbody.appendChild(tr);
    });
}

// ===============================
// SIMPAN DOKTER
// ===============================
async function simpanDokter() {
    const formData = new FormData();

    formData.append("nama_dokter", document.getElementById("inputNamaDokter").value);
    formData.append("nik", document.getElementById("inputNIK").value);
    formData.append("gelar_depan", document.getElementById("inputGelarDepan").value);
    formData.append("gelar_belakang", document.getElementById("inputGelarBelakang").value);
    formData.append("satusehat_id", document.getElementById("inputSatuSehat").value);
    formData.append("status", document.getElementById("inputStatus").value);

    // 🔥 ambil ruangan
    const selectedRuangan = Array.from(
        document.querySelectorAll(".checkbox-ruangan:checked")
    ).map(el => el.value);

    formData.append("ruangan_ids", JSON.stringify(selectedRuangan));

    const file = document.getElementById("inputTandaTangan").files[0];
    if (file) {
        formData.append("tanda_tangan", file);
    }

    if (currentEditId) {
        formData.append("dokter_id", currentEditId);
    }

    try {
        Swal.fire({
            title: "Menyimpan...",
            allowOutsideClick: false,
            didOpen: () => Swal.showLoading()
        });

        const url = currentEditId
            ? "/api/admin/master_dokter/update"
            : "/api/admin/master_dokter/create";

        const res = await fetch(url, {
            method: "POST",
            body: formData
        });

        const data = await res.json();

        Swal.close();

        if (data.success) {
            Swal.fire("Berhasil", data.msg, "success");
            document.getElementById("popupDokter").classList.add("hidden");
            loadDokter();
        } else {
            Swal.fire("Gagal", data.msg, "error");
        }

    } catch (err) {
        console.error(err);
        Swal.fire("Error", "Terjadi kesalahan", "error");
    }
}

// ===============================
// DELETE (SOFT DELETE)
// ===============================
document.addEventListener("click", async (e) => {
    const btn = e.target.closest(".btn-hapus");
    if (!btn) return;

    const id = btn.dataset.id;

    const confirm = await Swal.fire({
        title: "Nonaktifkan dokter?",
        icon: "warning",
        showCancelButton: true
    });

    if (!confirm.isConfirmed) return;

    try {
        const res = await fetch(`/api/admin/master_dokter/delete/${id}`, {
            method: "DELETE"
        });

        const data = await res.json();

        if (data.success) {
            Swal.fire("Berhasil", data.msg, "success");
            loadDokter();
        } else {
            Swal.fire("Gagal", data.msg, "error");
        }

    } catch (err) {
        console.error(err);
        Swal.fire("Error", "Terjadi kesalahan", "error");
    }
});

// ===============================
// EDIT DOKTER
// ===============================
document.addEventListener("click", (e) => {
    const btn = e.target.closest(".btn-edit");
    if (!btn) return;

    const id = btn.dataset.id;

    editDokter(id);
});

async function editDokter(id) {
    try {
        await loadRuangan();

        const res = await fetch(`/api/admin/master_dokter/get/${id}`);
        const result = await res.json();

        const d = result.data;

        currentEditId = d.dokter_id;

        document.getElementById("inputNamaDokter").value = d.nama_dokter || "";
        document.getElementById("inputNIK").value = d.nik || "";
        document.getElementById("inputGelarDepan").value = d.gelar_depan || "";
        document.getElementById("inputGelarBelakang").value = d.gelar_belakang || "";
        document.getElementById("inputSatuSehat").value = d.satusehat_id || "";
        document.getElementById("inputStatus").value = d.status ? "true" : "false";

        // 🔥 AUTO CHECK RUANGAN
        setTimeout(() => {
            document.querySelectorAll(".checkbox-ruangan").forEach(cb => {
                cb.checked = d.ruangan_ids.includes(parseInt(cb.value));
            });
        }, 200);

        document.getElementById("popupDokter").classList.remove("hidden");

    } catch (err) {
        console.error(err);
        Swal.fire("Error", "Gagal load data dokter", "error");
    }
}

// ===============================
// RESET FORM
// ===============================
function resetForm() {
    document.getElementById("inputNamaDokter").value = "";
    document.getElementById("inputNIK").value = "";
    document.getElementById("inputGelarDepan").value = "";
    document.getElementById("inputGelarBelakang").value = "";
    document.getElementById("inputSatuSehat").value = "";
    document.getElementById("inputStatus").value = "true";
    document.getElementById("inputTandaTangan").value = "";
}

// ===============================
// LOAD RUANGAN
// ===============================
async function loadRuangan() {
    try {
        const res = await fetch("/api/admin/master_ruangan/list");
        const data = await res.json();

        renderRuangan(data.data || []);
    } catch (err) {
        console.error(err);
    }
}

// ===============================
// RENDER RUANGAN
// ===============================
function renderRuangan(list) {
    const container = document.getElementById("ruanganContainer");

    if (!list.length) {
        container.innerHTML = "Tidak ada ruangan";
        return;
    }

    const grouped = {};

    list.forEach(r => {
        if (!grouped[r.instalasi_nama]) {
            grouped[r.instalasi_nama] = [];
        }
        grouped[r.instalasi_nama].push(r);
    });

    container.innerHTML = "";

    Object.keys(grouped).forEach(instalasi => {

        const groupDiv = document.createElement("div");
        groupDiv.className = "ruangan-group";

        let html = `
            <div class="ruangan-title">${instalasi}</div>
            <div class="ruangan-list">
        `;

        grouped[instalasi].forEach(r => {
            html += `
                <label class="ruangan-item">
                    <input type="checkbox" value="${r.ruangan_id}" class="checkbox-ruangan">
                    ${r.ruangan_nama}
                </label>
            `;
        });

        html += `</div>`;
        groupDiv.innerHTML = html;
        container.appendChild(groupDiv);
    });
}