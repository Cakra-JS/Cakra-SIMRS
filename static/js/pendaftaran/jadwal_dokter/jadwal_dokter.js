// ===============================
// STATE
// ===============================
let jadwalData = []
let editId = null

// ===============================
// INIT
// ===============================
document.addEventListener("DOMContentLoaded", () => {
    loadDropdown()
    loadJadwal()

    if (!CAN_ADD) {
        document.getElementById("btnTambah").style.display = "none"
    }

    // filter events
    document.getElementById("filterHari").addEventListener("change", loadJadwal)
    document.getElementById("filterRuangan").addEventListener("change", loadJadwal)
    document.getElementById("filterDokter").addEventListener("change", loadJadwal)
    document.getElementById("filterSearch").addEventListener("input", debounce(loadJadwal, 400))
    document.getElementById("btnTambah").addEventListener("click", openModal)
    document.getElementById("btnCancel").addEventListener("click", closeModal)
    document.getElementById("btnSave").addEventListener("click", saveJadwal)
})

document.getElementById("modalJadwal").addEventListener("click", (e) => {
    if (e.target.id === "modalJadwal") {
        closeModal()
    }
})
// ===============================
// LOAD DATA
// ===============================
async function loadJadwal() {
    try {
        const hari = document.getElementById("filterHari").value
        const dokter = document.getElementById("filterDokter").value
        const ruangan = document.getElementById("filterRuangan").value
        const search = document.getElementById("filterSearch").value

        let url = `/api/pendaftaran/jadwal_dokter/list?`

        if (hari) url += `hari=${hari}&`
        if (dokter) url += `dokter_id=${dokter}&`
        if (ruangan) url += `ruangan_id=${ruangan}&`
        if (search) url += `search=${search}&`

        const res = await fetch(url)
        const data = await res.json()

        jadwalData = data
        renderTable()

    } catch (err) {
        console.error("❌ Error load jadwal:", err)
    }
}

// ===============================
// RENDER TABLE
// ===============================
function renderTable() {
    const tbody = document.getElementById("jadwalTableBody")
    tbody.innerHTML = ""

    if (!jadwalData.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="empty-row">
                    Belum ada data jadwal dokter
                </td>
            </tr>
        `
        return
    }

    jadwalData.forEach((item, index) => {

        let aksiBtn = ""

        if (CAN_EDIT) {
            aksiBtn += `
                <button class="btn-action" data-id="${item.jadwal_id}" data-action="edit">✏️</button>
            `
        }

        if (CAN_DELETE) {
            aksiBtn += `
                <button class="btn-action" data-id="${item.jadwal_id}" data-action="delete">🗑</button>
            `
        }

        // kalau ga punya akses sama sekali
        if (!aksiBtn) {
            aksiBtn = `<span style="color:#aaa;">-</span>`
        }

        tbody.innerHTML += `
            <tr>
                <td>${index + 1}</td>
                <td>${item.dokter.nama}</td>
                <td>${item.ruangan.nama}</td>
                <td>${item.hari}</td>
                <td>${formatJam(item.jam_mulai)}</td>
                <td>${formatJam(item.jam_selesai)}</td>
                <td style="text-align:center;">
                    ${aksiBtn}
                </td>
            </tr>
        `
    })
}

// ===============================
// FORMAT JAM
// ===============================
function formatJam(jam) {
    if (!jam) return "-"
    return jam.slice(0, 5) // HH:mm
}

// ===============================
// DEBOUNCE SEARCH
// ===============================
function debounce(func, delay = 300) {
    let timer
    return (...args) => {
        clearTimeout(timer)
        timer = setTimeout(() => func.apply(this, args), delay)
    }
}

// ===============================
// EVENT DELEGATION (AKSI)
// ===============================
document.addEventListener("click", async (e) => {
    const btn = e.target.closest(".btn-action")
    if (!btn) return

    const id = btn.dataset.id
    const action = btn.dataset.action

    if (action === "edit") {
        const data = jadwalData.find(j => j.jadwal_id == id)
        if (!data) return

        editId = id

        document.getElementById("modalTitle").innerText = "Edit Jadwal Dokter"

        document.getElementById("inputDokter").value = data.dokter.id
        document.getElementById("inputRuangan").value = data.ruangan.id
        document.getElementById("inputHari").value = data.hari
        document.getElementById("inputJamMulai").value = formatJam(data.jam_mulai)
        document.getElementById("inputJamSelesai").value = formatJam(data.jam_selesai)

        openModal()
    }

    if (action === "delete") {

    const confirm = await Swal.fire({
        title: "Yakin hapus?",
        text: "Data jadwal akan di-nonaktifkan",
        icon: "warning",
        showCancelButton: true,
        confirmButtonText: "Ya, hapus",
        cancelButtonText: "Batal"
    });

    if (!confirm.isConfirmed) return;

    try {
        Swal.fire({
            title: "Menghapus...",
            allowOutsideClick: false,
            showConfirmButton: false,
            didOpen: () => Swal.showLoading()
        });

        const res = await fetch(`/api/pendaftaran/jadwal_dokter/delete/${id}`, {
            method: "DELETE"
        });

        const data = await res.json();

        Swal.close();

        if (!res.ok) {
            throw new Error(data.message || "Gagal hapus");
        }

        await Swal.fire({
            icon: "success",
            title: "Berhasil",
            text: data.message,
            timer: 1500,
            showConfirmButton: false
        });

        loadJadwal(); // 🔥 ini penting

    } catch (err) {
        console.error(err);

        Swal.fire({
            icon: "error",
            title: "Error",
            text: err.message
        });
    }
}
})


async function loadDropdown() {
    try {
        const [dokterRes, ruanganRes] = await Promise.all([
            fetch("/api/pendaftaran/jadwal_dokter/dropdown/dokter"),
            fetch("/api/pendaftaran/jadwal_dokter/dropdown/ruangan")
        ])

        const dokterData = await dokterRes.json()
        const ruanganData = await ruanganRes.json()

        renderDropdown("filterDokter", dokterData, "Semua Dokter")
        renderDropdown("inputDokter", dokterData, "-- Pilih Dokter --")

        renderDropdown("filterRuangan", ruanganData, "Semua Ruangan")
        renderDropdown("inputRuangan", ruanganData, "-- Pilih Ruangan --")

    } catch (err) {
        console.error("❌ Error load dropdown:", err)
    }
}

function renderDropdown(elementId, data, defaultText) {
    const el = document.getElementById(elementId)

    el.innerHTML = `<option value="">${defaultText}</option>`

    data.forEach(item => {
        el.innerHTML += `
            <option value="${item.id}">
                ${item.nama}
            </option>
        `
    })
}

function openModal() {
    document.getElementById("modalJadwal").classList.remove("hidden")

    if (!editId) {
        document.getElementById("modalTitle").innerText = "Tambah Jadwal Dokter"

        document.getElementById("inputDokter").value = ""
        document.getElementById("inputRuangan").value = ""
        document.getElementById("inputHari").value = "Senin"
        document.getElementById("inputJamMulai").value = ""
        document.getElementById("inputJamSelesai").value = ""
    }
}

function closeModal() {
    document.getElementById("modalJadwal").classList.add("hidden")
    editId = null
}

async function saveJadwal() {
    const btn = document.getElementById("btnSave")
    btn.disabled = true

    try {
        const dokter_id   = document.getElementById("inputDokter").value
        const ruangan_id  = document.getElementById("inputRuangan").value
        const hari        = document.getElementById("inputHari").value
        const jam_mulai   = document.getElementById("inputJamMulai").value
        const jam_selesai = document.getElementById("inputJamSelesai").value

        // ================= VALIDASI =================
        if (!dokter_id || !ruangan_id || !hari || !jam_mulai || !jam_selesai) {
            Swal.fire({
                icon: "warning",
                title: "Oops...",
                text: "Semua field wajib diisi",
                customClass: { popup: 'swal-zindex' }
            })
            btn.disabled = false
            return
        }

        if (jam_mulai >= jam_selesai) {
            Swal.fire({
                icon: "warning",
                title: "Oops...",
                text: "Jam mulai harus lebih kecil dari jam selesai",
                customClass: { popup: 'swal-zindex' }
            })
            btn.disabled = false
            return
        }

        // ================= LOADING =================
        Swal.fire({
            title: "Menyimpan...",
            text: "Mohon tunggu",
            allowOutsideClick: false,
            allowEscapeKey: false,
            showConfirmButton: false,
            customClass: { popup: 'swal-zindex' },
            didOpen: () => {
                Swal.showLoading()
            }
        })

        // ================= API =================
        const url = editId
            ? `/api/pendaftaran/jadwal_dokter/update/${editId}`
            : "/api/pendaftaran/jadwal_dokter/create"

        const res = await fetch(url, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                dokter_id,
                ruangan_id,
                hari,
                jam_mulai,
                jam_selesai
            })
        })

        let result = {}

        try {
            result = await res.json()
        } catch (e) {
            result = {}
        }

        // ================= TUTUP LOADING =================
        Swal.close()

        // ================= ERROR =================
        if (!res.ok) {
            Swal.fire({
                icon: "error",
                title: "Gagal",
                text: result.message || "Jadwal bentrok atau tidak valid",
                customClass: { popup: 'swal-zindex' }
            })
            btn.disabled = false
            return
        }

        // ================= SUCCESS =================
        Swal.fire({
            icon: "success",
            title: "Berhasil",
            text: "Jadwal berhasil ditambahkan",
            timer: 1500,
            showConfirmButton: false,
            customClass: { popup: 'swal-zindex' }
        })

        closeModal()
        loadJadwal()

    } catch (err) {
        console.error("❌ Error save jadwal:", err)

        Swal.close()

        Swal.fire({
            icon: "error",
            title: "Error",
            text: "Terjadi kesalahan sistem",
            customClass: { popup: 'swal-zindex' }
        })
    }

    btn.disabled = false
}
