let currentPage = 1;
const limit = 10;

let selectedId = null;

// ===============================
// LOAD DATA
// ===============================
async function loadPegawai() {
    const search = document.getElementById("filterSearch").value;
    const status = document.getElementById("filterStatus").value;

    const res = await fetch(`/api/hrd/master_pegawai/list?page=${currentPage}&limit=${limit}&search=${search}&status=${status}`);
    const json = await res.json();

    const tbody = document.getElementById("tbodyPegawai");
    tbody.innerHTML = "";

    if (!json.data || json.data.length === 0) {
        tbody.innerHTML = `<tr><td colspan="9">Data tidak ditemukan</td></tr>`;
        return;
    }

    json.data.forEach((item, index) => {
        const tr = document.createElement("tr");

        const statusClass = item.status ? "status-active" : "status-nonaktif";
        const statusText = item.status ? "Aktif" : "Nonaktif";

        tr.innerHTML = `
            <td>${(currentPage - 1) * limit + index + 1}</td>
            <td>${item.nip || "-"}</td>
            <td>${item.nama}</td>
            <td>${item.jabatan || "-"}</td>
            <td>${item.departemen || "-"}</td>
            <td>${item.profesi || "-"}</td>
            <td>${item.no_hp || "-"}</td>
            <td><span class="${statusClass}">${statusText}</span></td>
            <td>
                ${CAN_EDIT ? `<img src="${ICON_EDIT}" class="action-icon" onclick="editPegawai(${item.pegawai_id})">` : ""}
                ${CAN_DELETE ? `<img src="${ICON_DELETE}" class="action-icon" onclick="deletePegawai(${item.pegawai_id})">` : ""}
            </td>
        `;

        tbody.appendChild(tr);
    });
}

// ===============================
// FILTER
// ===============================
document.getElementById("filterSearch").addEventListener("keyup", () => {
    currentPage = 1;
    loadPegawai();
});

document.getElementById("filterStatus").addEventListener("change", () => {
    currentPage = 1;
    loadPegawai();
});

// ===============================
// MODAL
// ===============================
async function openPegawaiModal() {
    selectedId = null;
    document.getElementById("popupPegawai").classList.remove("hidden");
    resetForm();

    await loadDropdown();
    await loadStatusPernikahan();
}

function closePegawaiModal() {
    document.getElementById("popupPegawai").classList.add("hidden");
}

function resetForm() {
    document.getElementById("nip").value = "";
    document.getElementById("nik").value = "";
    document.getElementById("nama_lengkap").value = "";

    document.getElementById("tempat_lahir").value = "";
    document.getElementById("tanggal_lahir").value = "";

    document.getElementById("jenis_kelamin").value = "";

    document.getElementById("alamat").value = "";
    document.getElementById("no_hp").value = "";
    document.getElementById("email").value = "";

    document.getElementById("tanggal_masuk").value = "";
    document.getElementById("status_pegawai").value = "";

    document.getElementById("jabatan_id").value = "";
    document.getElementById("departemen_id").value = "";
    document.getElementById("profesi_id").value = "";

    document.getElementById("status_pernikahan_id").value = "";

    document.getElementById("status").value = "true";
}
// ===============================
// DROPDOWN
// ===============================
async function loadDropdown() {

    // JABATAN
    const jabatanRes = await fetch("/api/hrd/master_pegawai/jabatan");
    const jabatanJson = await jabatanRes.json();

    const jabatanSelect = document.getElementById("jabatan_id");
    jabatanSelect.innerHTML = `<option value="">-- Pilih --</option>`;
    jabatanJson.data.forEach(j => {
        jabatanSelect.innerHTML += `<option value="${j.id}">${j.nama}</option>`;
    });

    // DEPARTEMEN
    const depRes = await fetch("/api/hrd/master_pegawai/departemen");
    const depJson = await depRes.json();

    const depSelect = document.getElementById("departemen_id");
    depSelect.innerHTML = `<option value="">-- Pilih --</option>`;
    depJson.data.forEach(d => {
        depSelect.innerHTML += `<option value="${d.id}">${d.nama}</option>`;
    });

    // PROFESI
    const profRes = await fetch("/api/hrd/master_pegawai/profesi");
    const profJson = await profRes.json();

    const profSelect = document.getElementById("profesi_id");
    profSelect.innerHTML = `<option value="">-- Pilih --</option>`;
    profJson.data.forEach(p => {
        profSelect.innerHTML += `<option value="${p.id}">${p.nama}</option>`;
    });
}

// ===============================
// EDIT
// ===============================
async function editPegawai(id) {
    selectedId = id;

    const res = await fetch(`/api/hrd/master_pegawai/get/${id}`);
    const json = await res.json();

    if (!json.success) {
        Swal.fire("Error", json.message, "error");
        return;
    }

    // buka modal manual
    document.getElementById("popupPegawai").classList.remove("hidden");

    resetForm();

    // ⬅️ INI WAJIB
    await loadDropdown();
    await loadStatusPernikahan();

    const d = json.data;

    document.getElementById("nip").value = d.nip || "";
    document.getElementById("nik").value = d.nik || "";
    document.getElementById("nama_lengkap").value = d.nama_lengkap || "";

    document.getElementById("tempat_lahir").value = d.tempat_lahir || "";
    document.getElementById("tanggal_lahir").value = d.tanggal_lahir || "";

    document.getElementById("jenis_kelamin").value = d.jenis_kelamin || "";

    document.getElementById("alamat").value = d.alamat || "";
    document.getElementById("no_hp").value = d.no_hp || "";
    document.getElementById("email").value = d.email || "";

    document.getElementById("tanggal_masuk").value = d.tanggal_masuk || "";
    document.getElementById("status_pegawai").value = d.status_pegawai || "";

    // ⬅️ INI BARU AMAN
    document.getElementById("jabatan_id").value = d.jabatan_id || "";
    document.getElementById("departemen_id").value = d.departemen_id || "";
    document.getElementById("profesi_id").value = d.profesi_id || "";

    document.getElementById("status_pernikahan_id").value = d.status_pernikahan_id || "";

    document.getElementById("status").value = d.status ? "true" : "false";
}

// ===============================
// SAVE
// ===============================
async function simpanPegawai() {

    const payload = {
        pegawai_id: selectedId,

        nip: document.getElementById("nip").value,
        nik: document.getElementById("nik").value,
        nama_lengkap: document.getElementById("nama_lengkap").value,

        tempat_lahir: document.getElementById("tempat_lahir").value,
        tanggal_lahir: document.getElementById("tanggal_lahir").value,

        jenis_kelamin: document.getElementById("jenis_kelamin").value,

        alamat: document.getElementById("alamat").value,
        no_hp: document.getElementById("no_hp").value,
        email: document.getElementById("email").value,

        tanggal_masuk: document.getElementById("tanggal_masuk").value,
        status_pegawai: document.getElementById("status_pegawai").value,

        jabatan_id: document.getElementById("jabatan_id").value || null,
        departemen_id: document.getElementById("departemen_id").value || null,
        profesi_id: document.getElementById("profesi_id").value || null,

        status_pernikahan_id: document.getElementById("status_pernikahan_id").value || null,

        status: document.getElementById("status").value === "true"
    };

    const res = await fetch("/api/hrd/master_pegawai/save", {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
    });

    const json = await res.json();

    if (!json.success) {
        Swal.fire("Error", json.message, "error");
        return;
    }

    Swal.fire("Sukses", json.message, "success");

    closePegawaiModal();
    loadPegawai();
}
// ===============================
// DELETE
// ===============================
async function deletePegawai(id) {

    const confirm = await Swal.fire({
        title: "Hapus data?",
        text: "Data tidak bisa dikembalikan",
        icon: "warning",
        showCancelButton: true
    });

    if (!confirm.isConfirmed) return;

    const res = await fetch(`/api/hrd/master_pegawai/delete/${id}`, {
        method: "DELETE"
    });

    const json = await res.json();

    if (json.success) {
        Swal.fire("Sukses", "Data berhasil dihapus", "success");
        loadPegawai();
    }
}

async function loadStatusPernikahan() {
    const res = await fetch("/api/hrd/master_pegawai/status_pernikahan");
    const json = await res.json();

    const select = document.getElementById("status_pernikahan_id");

    select.innerHTML = `<option value="">-- Pilih --</option>`;

    json.data.forEach(s => {
        select.innerHTML += `<option value="${s.id}">${s.nama}</option>`;
    });
}
// ===============================
// INIT
// ===============================
document.addEventListener("DOMContentLoaded", () => {
    loadPegawai();
    loadStatusPernikahan();
});