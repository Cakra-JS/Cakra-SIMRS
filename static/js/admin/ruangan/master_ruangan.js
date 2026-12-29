let DATA = [];
let INSTALASI = [];
let KELAS = [];
let DOKTER = [];
let CURRENT_ID = null;

/* ================= INIT ================= */
document.addEventListener("DOMContentLoaded", function () {
    document.getElementById("filterInstalasi")?.addEventListener("change", render);
    document.getElementById("searchRuangan")?.addEventListener("input", render);
    init();
});

async function init() {
    showLoading();

    await Promise.all([
        loadRuangan(),
        loadInstalasi(),
        loadKelas(),
        loadDokter()
    ]);

    populateFilterInstalasi();
    render();
}

/* ================= LOADING ================= */
function showLoading() {
    Swal.fire({
        title: "Memuat data...",
        allowOutsideClick: false,
        didOpen: function () {
            Swal.showLoading();
        }
    });
}

/* ================= LOAD DATA ================= */
async function loadRuangan() {
    try {
        const res = await fetch("/api/admin/master_ruangan/list");
        const json = await res.json();
        if (json.success) {
            DATA = json.data;
        }
    } catch (e) {
        console.error("Load ruangan error:", e);
    }
}

async function loadInstalasi() {
    try {
        const res = await fetch("/api/admin/master_ruangan/instalasi");
        const json = await res.json();
        if (json.success) {
            INSTALASI = json.data;
        }
    } catch (e) {
        console.error("Load instalasi error:", e);
    }
}

async function loadKelas() {
    try {
        const res = await fetch("/api/admin/master_ruangan/kelas");
        const json = await res.json();
        if (json.success) {
            KELAS = json.data;
        }
    } catch (e) {
        console.error("Load kelas error:", e);
    }
}

async function loadDokter() {
    try {
        const res = await fetch("/api/admin/master_ruangan/dokter");
        const json = await res.json();
        if (json.success) {
            DOKTER = json.data;
        }
    } catch (e) {
        console.error("Load dokter error:", e);
    }
}

function populateFilterInstalasi() {
    const sel = document.getElementById("filterInstalasi");
    if (!sel) return;
    const prev = sel.value;
    let html = '<option value="">Semua Instalasi</option>';
    for (let i = 0; i < INSTALASI.length; i++) {
        html += `<option value="${INSTALASI[i].instalasi_id}">${INSTALASI[i].instalasi_nama}</option>`;
    }
    sel.innerHTML = html;
    if (prev) sel.value = prev;
}

/* ================= RENDER ================= */
function render() {
    const tbody = document.getElementById("tbodyRuangan");
    if (!tbody) return;

    const filterInst = document.getElementById("filterInstalasi")?.value || "";
    const keyword = (document.getElementById("searchRuangan")?.value || "").trim().toLowerCase();

    const filtered = DATA.filter(r => {
        if (filterInst && String(r.instalasi_id) !== String(filterInst)) return false;
        if (keyword) {
            const hay = `${r.ruangan_nama || ""} ${r.instalasi_nama || ""} ${r.kelas_pelayanan_nama || ""}`.toLowerCase();
            if (!hay.includes(keyword)) return false;
        }
        return true;
    });

    if (!filtered.length) {
        tbody.innerHTML = '<tr><td colspan="7">Tidak ada data</td></tr>';
        Swal.close();
        return;
    }

    let html = "";

    for (let i = 0; i < filtered.length; i++) {
        const r = filtered[i];

        const invalid =
            !r.instalasi_id ||
            !r.kelas_pelayanan_id ||
            !r.satusehat_id;

        const inactiveClass = r.status === false ? " row-inactive" : "";

        html += '<tr class="' + (invalid ? 'row-invalid' : '') + inactiveClass + '">';
        html += '<td>' + (i + 1) + '</td>';
        html += '<td>' + r.ruangan_nama + (r.status === false ? '<span class="badge-nonaktif">Nonaktif</span>' : '') + '</td>';
        html += '<td>' + (r.instalasi_nama || '-') + '</td>';
        html += '<td>' + (r.kelas_pelayanan_nama || '-') + '</td>';
        html += '<td>' + (r.satusehat_id || '-') + '</td>';

        html += '<td>';
        if (invalid) {
            html += '<span class="status-invalid">Belum Lengkap</span>';
        } else {
            html += '<span class="status-valid">Siap</span>';
        }
        html += '</td>';

        html += '<td>';
        html += '<img src="' + ICON_EDIT + '" class="action-icon" title="Edit Ruangan" onclick="openEdit(' + r.ruangan_id + ')">';
        html += '</td>';

        html += '</tr>';
    }

    tbody.innerHTML = html;
    Swal.close();
}
/* ================= OPEN EDIT ================= */
function openEdit(id) {
    const data = DATA.find(d => d.ruangan_id == id);
    if (!data) return;

    CURRENT_ID = id;

    document.getElementById("edit_ruangan_nama").value = data.ruangan_nama;
    document.getElementById("edit_satusehat").value = data.satusehat_id || "";

    toggleGenerateRuangan(
        data.instalasi_id || "",
        data.satusehat_id || ""
    );

    // =========================
    // INSTALASI
    // =========================
    let optInst = '<option value="">-- pilih --</option>';

    for (let i = 0; i < INSTALASI.length; i++) {
        const inst = INSTALASI[i];

        optInst += '<option value="' + inst.instalasi_id + '" ' +
            (inst.instalasi_id == data.instalasi_id ? 'selected' : '') +
            '>' + inst.instalasi_nama + '</option>';
    }

    const elInst = document.getElementById("edit_instalasi");
    elInst.innerHTML = optInst;

    // onchange instalasi
    elInst.onchange = function () {

        // 🔥 penting: isi LOCATION bukan ORGANIZATION
        setOrgId(this.value);

        toggleGenerateRuangan(
            this.value,
            document.getElementById("edit_satusehat").value || ""
        );
    };

    // =========================
    // SET AWAL LOCATION INSTALASI
    // =========================
    setOrgId(data.instalasi_id);

    // =========================
    // KELAS
    // =========================
    let optKelas = '<option value="">-- pilih --</option>';

    for (let i = 0; i < KELAS.length; i++) {
        const k = KELAS[i];

        optKelas += '<option value="' + k.kelas_pelayanan_id + '" ' +
            (k.kelas_pelayanan_id == data.kelas_pelayanan_id ? 'selected' : '') +
            '>' + k.kelas_pelayanan_nama + '</option>';
    }

    document.getElementById("edit_kelas").innerHTML = optKelas;

    const editStatusEl = document.getElementById("edit_status");
    if (editStatusEl) editStatusEl.checked = data.status !== false;
    renderDokterCheckboxes("editDokterList", data.dokter_ids || []);

    // =========================
    // SHOW POPUP
    // =========================
    document.getElementById("popupRuangan").classList.remove("hidden");
}
/* ================= SET ORG ID ================= */
function setOrgId(instalasi_id) {

    const inst = INSTALASI.find(function (i) {
        return i.instalasi_id == instalasi_id;
    });

    // 🔥 pakai LOCATION bukan ORGANIZATION
    const locId = inst ? inst.satusehat_location_id || "" : "";

    document.getElementById("edit_org_id").value = locId;

    toggleGenerateButton(locId);
}


/* ================= TOGGLE BUTTON ================= */
function toggleGenerateButton(org_id) {
    const btn = document.getElementById("btn_generate_org");

    if (!btn) return;

    if (!org_id) {
        btn.classList.remove("hidden");
    } else {
        btn.classList.add("hidden");
    }
}


/* ================= GENERATE ORG ID ================= */
function generateOrgId() {

    const instalasi_id = document.getElementById("edit_instalasi").value;

    if (!instalasi_id) {
        Swal.fire("Error", "Pilih instalasi dulu", "error");
        return;
    }

    Swal.fire({
        title: "Generate Organization ID?",
        text: "Akan generate dari SATUSEHAT",
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Generate"
    }).then((res) => {

        if (res.isConfirmed) {
            generateOrgInstalasi(instalasi_id);
        }

    });
}

async function saveEdit() {
    const ruangan_nama = (document.getElementById("edit_ruangan_nama").value || "").trim();
    const instalasi = document.getElementById("edit_instalasi").value;
    const kelas = document.getElementById("edit_kelas").value;
    const ss = (document.getElementById("edit_satusehat").value || "").trim();
    const status = document.getElementById("edit_status")?.checked ?? true;
    const dokter_ids = getCheckedDokterIds("editDokterList");

    if (!ruangan_nama) {
        Swal.fire("Error", "Nama ruangan wajib diisi", "error");
        return;
    }
    if (!instalasi) {
        Swal.fire("Error", "Instalasi wajib dipilih", "error");
        return;
    }
    if (!kelas) {
        Swal.fire("Error", "Kelas pelayanan wajib dipilih", "error");
        return;
    }

    try {
        const res = await fetch("/api/admin/master_ruangan/update", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                ruangan_id: CURRENT_ID,
                ruangan_nama,
                instalasi_id: instalasi,
                kelas_pelayanan_id: kelas,
                satusehat_id: ss,
                status,
                dokter_ids
            })
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
            Swal.fire("Error", json.message || "Gagal memperbarui data", "error");
            return;
        }
        Swal.fire("Berhasil", "Data ruangan berhasil diperbarui", "success");
        closePopup();
        init();
    } catch (e) {
        console.error("saveEdit error:", e);
        Swal.fire("Error", "Terjadi kesalahan jaringan", "error");
    }
}
async function updateField(field, value) {
    try {
        const res = await fetch("/api/admin/master_ruangan/update-field", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                ruangan_id: CURRENT_ID,
                field: field,
                value: value
            })
        });

        const json = await res.json();

        if (!json.success) {
            throw new Error(json.message || "Gagal update field");
        }

    } catch (e) {
        console.error("Update error:", e);

        Swal.fire("Error", e.toString(), "error");

        throw e; // 🔥 penting biar saveEdit bisa stop
    }
}
/* ================= VALIDASI ================= */
async function validasiData() {
    try {
        const res = await fetch("/api/admin/master_ruangan/validate");
        const json = await res.json();

        if (!json.success) return;

        const belum = json.data.filter(function (r) {
            return !r.valid;
        });

        if (belum.length === 0) {
            Swal.fire("Mantap!", "Semua ruangan siap 🚀", "success");
        } else {
            Swal.fire("Perhatian", belum.length + " ruangan belum lengkap", "warning");
        }
    } catch (e) {
        console.error("Validasi error:", e);
    }
}

/* ================= CLOSE ================= */
function closePopup() {
    document.getElementById("popupRuangan").classList.add("hidden");
}

function generateOrgInstalasi(instalasi_id) {

    Swal.fire({
        title: "Generate Location...",
        text: "Sedang kirim ke SATUSEHAT",
        allowOutsideClick: false,
        didOpen: () => Swal.showLoading()
    });

    fetch(`/api/satu-sehat/location-instalasi/create/${instalasi_id}`, {
        method: "POST"
    })
    .then(res => res.json())
    .then(res => {

        Swal.close();

        if (res.success) {

            const locId = res.data.location_id;

            // 🔥 ISI KE INPUT
            document.getElementById("edit_org_id").value = locId;

            // 🔥 SEMBUNYIKAN BUTTON
            const btn = document.getElementById("btn_generate_org");
            if (btn) btn.style.display = "none";

            Swal.fire(
                "Berhasil",
                res.data.message || "Location instalasi berhasil dibuat",
                "success"
            );

        } else {
            Swal.fire("Gagal", res.message, "error");
        }
    })
    .catch(err => {
        Swal.close();
        Swal.fire("Error", err.toString(), "error");
    });
}


function generateOrgRuangan() {

    if (!CURRENT_ID) {
        Swal.fire("Error", "Ruangan tidak valid", "error");
        return;
    }

    Swal.fire({
        title: "Generate Organization Ruangan?",
        text: "Akan dikirim ke SATUSEHAT",
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Generate"
    }).then(async (res) => {

        if (!res.isConfirmed) return;

        Swal.fire({
            title: "Generate Ruangan...",
            allowOutsideClick: false,
            didOpen: () => Swal.showLoading()
        });

        try {
            const r = await fetch(`/api/satu-sehat/organization-ruangan/create/${CURRENT_ID}`, {
                method: "POST"
            });

            const json = await r.json();

            Swal.close();

            if (!json.success) {
                Swal.fire("Gagal", json.message, "error");
                return;
            }

            const orgId = json.data.location_id;

            // 🔥 isi otomatis ke input
            document.getElementById("edit_satusehat").value = orgId;

            // 🔥 update ke DATA biar konsisten tanpa reload
            const data = DATA.find(d => d.ruangan_id == CURRENT_ID);
            if (data) data.satusehat_id = orgId;

            // 🔥 hide tombol
            toggleGenerateRuangan(
                document.getElementById("edit_instalasi").value,
                orgId
            );

            Swal.fire("Berhasil", "Organization Ruangan berhasil dibuat", "success");

        } catch (e) {
            Swal.close();
            Swal.fire("Error", e.toString(), "error");
        }
    });
}

function toggleGenerateRuangan(instalasi_id, ruangan_ss_id) {

    const inst = INSTALASI.find(i => i.instalasi_id == instalasi_id);
    const instOrgId = inst ? inst.satusehat_organization_id : null;

    const btn = document.getElementById("btnGenerateRuangan");
    if (!btn) return;

    if (instOrgId && !ruangan_ss_id) {
        btn.style.display = "inline-block";
    } else {
        btn.style.display = "none";
    }
}


/* ================= DOKTER CHECKBOX & TAMBAH RUANGAN ================= */
function renderDokterCheckboxes(containerId, selectedIds) {
    const container = document.getElementById(containerId);
    if (!container) return;
    if (!DOKTER.length) {
        container.innerHTML = '<span style="font-size:12px; color:#64748b;">Belum ada data dokter aktif</span>';
        return;
    }
    const selectedSet = new Set((selectedIds || []).map(id => String(id)));
    let html = "";
    for (let i = 0; i < DOKTER.length; i++) {
        const d = DOKTER[i];
        const checked = selectedSet.has(String(d.dokter_id)) ? "checked" : "";
        html += `<label class="dokter-check-item">
            <input type="checkbox" value="${d.dokter_id}" ${checked}>
            <span>${d.nama_dokter}</span>
        </label>`;
    }
    container.innerHTML = html;
}

function getCheckedDokterIds(containerId) {
    const container = document.getElementById(containerId);
    if (!container) return [];
    return Array.from(container.querySelectorAll('input[type="checkbox"]:checked')).map(cb => Number(cb.value));
}

function openTambahModal() {
    document.getElementById("add_ruangan_nama").value = "";
    document.getElementById("add_satusehat").value = "";
    document.getElementById("add_status").checked = true;

    let optInst = '<option value="">-- Pilih Instalasi --</option>';
    for (let i = 0; i < INSTALASI.length; i++) {
        optInst += `<option value="${INSTALASI[i].instalasi_id}">${INSTALASI[i].instalasi_nama}</option>`;
    }
    document.getElementById("add_instalasi").innerHTML = optInst;

    let optKelas = '<option value="">-- Pilih Kelas Pelayanan --</option>';
    for (let i = 0; i < KELAS.length; i++) {
        optKelas += `<option value="${KELAS[i].kelas_pelayanan_id}">${KELAS[i].kelas_pelayanan_nama}</option>`;
    }
    document.getElementById("add_kelas").innerHTML = optKelas;

    renderDokterCheckboxes("addDokterList", []);
    document.getElementById("modalTambahRuangan").classList.remove("hidden");
}

function closeTambahModal() {
    document.getElementById("modalTambahRuangan").classList.add("hidden");
}

async function saveTambahRuangan() {
    const ruangan_nama = (document.getElementById("add_ruangan_nama").value || "").trim();
    const instalasi_id = document.getElementById("add_instalasi").value;
    const kelas_pelayanan_id = document.getElementById("add_kelas").value;
    const satusehat_id = (document.getElementById("add_satusehat").value || "").trim();
    const status = document.getElementById("add_status").checked;
    const dokter_ids = getCheckedDokterIds("addDokterList");

    if (!ruangan_nama) {
        Swal.fire("Perhatian", "Nama ruangan wajib diisi", "warning");
        return;
    }
    if (!instalasi_id) {
        Swal.fire("Perhatian", "Instalasi wajib dipilih", "warning");
        return;
    }
    if (!kelas_pelayanan_id) {
        Swal.fire("Perhatian", "Kelas pelayanan wajib dipilih", "warning");
        return;
    }

    const btn = document.getElementById("btnSimpanTambahRuangan");
    btn.disabled = true;
    btn.textContent = "Menyimpan...";

    try {
        const res = await fetch("/api/admin/master_ruangan/create", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                ruangan_nama,
                instalasi_id,
                kelas_pelayanan_id,
                satusehat_id,
                status,
                dokter_ids
            })
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
            Swal.fire("Gagal", json.message || "Gagal menambahkan ruangan", "error");
            return;
        }
        closeTambahModal();
        Swal.fire({
            icon: "success",
            title: "Berhasil",
            text: "Ruangan baru berhasil ditambahkan.",
            timer: 1500,
            showConfirmButton: false
        });
        init();
    } catch (e) {
        console.error("saveTambahRuangan error:", e);
        Swal.fire("Error", "Terjadi kesalahan jaringan", "error");
    } finally {
        btn.disabled = false;
        btn.textContent = "💾 Simpan Ruangan";
    }
}
