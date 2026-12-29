/* =====================================================
   GLOBAL STATE
===================================================== */

let DATA_TARIF = []
let DATA_KOMPONEN = []
let DATA_TINDAKAN = []
let EDIT_ID = null


/* =====================================================
   INIT
===================================================== */
document.addEventListener("DOMContentLoaded", () => {

    initPermission()

    // =====================================
    // LOAD MASTER DATA
    // =====================================
    loadTarif()
    loadKomponen()
    loadKelasPelayanan()
    loadCaraBayar()
    loadKategoriTindakan()
    loadKelompokBpjs()
    loadKelompokKeuangan()
    


    // =====================================
    // EVENT KELAS PELAYANAN
    // =====================================
    const kelasSelect =
        document.getElementById("kelas_pelayanan_id")

    if (kelasSelect) {

        kelasSelect.addEventListener("change", async function() {

            const tindakanId =
                document.getElementById("tindakan_id").value

            const kelasId = this.value

            if (!kelasId) {
                document.getElementById("ruanganList").innerHTML = ""
                return
            }

            // Load ruangan sesuai kelas
            await loadRuanganByTindakan(tindakanId || null, kelasId)

            // Load komponen berdasarkan kombinasi tarif
            if (tindakanId) {
                await isiDataTindakan()
            }

        })

    }


    // =====================================
    // EVENT CARA BAYAR
    // =====================================
    const caraBayarSelect =
        document.getElementById("cara_bayar_id")

    if (caraBayarSelect) {

        caraBayarSelect.addEventListener("change", function() {

            const tindakanId =
                document.getElementById("tindakan_id").value

            const kelasId =
                document.getElementById("kelas_pelayanan_id").value

            if (tindakanId && kelasId && this.value) {
                isiDataTindakan()
            }

        })

    }


    // =====================================
    // AUTOCOMPLETE TINDAKAN
    // =====================================
    const tindakanSearch =
        document.getElementById("tindakan_search")

    if (tindakanSearch) {

        tindakanSearch.addEventListener(
            "input",
            debounce(searchTindakanAutocomplete, 300)
        )

        tindakanSearch.addEventListener(
            "keydown",
            navigasiAutocomplete
        )

        tindakanSearch.addEventListener("focus", function() {

            if (this.value.trim().length >= 2) {
                searchTindakanAutocomplete()
            }

        })

    }


    // =====================================
    // TUTUP AUTOCOMPLETE JIKA KLIK LUAR
    // =====================================
    document.addEventListener("click", function(e) {

        if (!e.target.closest(".autocomplete-wrapper")) {
            tutupAutocomplete()
        }

    })


    // =====================================
    // FILTER TARIF
    // =====================================
    const search =
        document.getElementById("filterSearch")

    if (search) {
        search.addEventListener("keyup", debounce(loadTarif, 400))
    }

    const statusFilter =
        document.getElementById("filterStatus")

    if (statusFilter) {
        statusFilter.addEventListener("change", loadTarif)
    }

})

/* =====================================================
   PERMISSION
===================================================== */

function initPermission(){

    const btn = document.getElementById("btnTambahTarif")

    if(btn && !CAN_ADD){
        btn.style.display = "none"
    }

}


/* =====================================================
   LOAD LIST TARIF
===================================================== */
function loadTarif(){

    const keyword =
        document.getElementById("filterSearch")?.value || ""

    const status =
        document.getElementById("filterStatus")?.value || ""

    // tampilkan loading
    Swal.fire({
        title: "Memuat data...",
        allowOutsideClick: false,
        didOpen: () => {
            Swal.showLoading()
        }
    })

    const url =
        `/api/admin/master_tarif/list?search=${encodeURIComponent(keyword)}&status=${status}`

    fetch(url)

    .then(r => {

        if(!r.ok){
            throw new Error("HTTP error")
        }

        return r.json()

    })

    .then(res => {

        Swal.close() // tutup loading

        if(!res.success){

            console.error("Load tarif gagal")

            Swal.fire(
                "Error",
                "Gagal memuat data tarif",
                "error"
            )

            return
        }

        DATA_TARIF = res.data || []

        renderTarif()

    })

    .catch(err => {

        Swal.close()

        console.error("Error load tarif:", err)

        Swal.fire(
            "Error",
            "Terjadi kesalahan saat mengambil data",
            "error"
        )

    })

}




/* =====================================================
   RENDER TABLE
===================================================== */

function renderTarif(){

    const tbody = document.getElementById("tbodyTarif")

    if(!tbody) return

    if(!DATA_TARIF.length){

        tbody.innerHTML = `
        <tr>
            <td colspan="7" style="text-align:center">
                Tidak ada data
            </td>
        </tr>`

        return
    }

    let html = ""

    DATA_TARIF.forEach((row,i)=>{

        let aksi = ""

        if(CAN_EDIT){
            aksi += `
            <img src="${ICON_EDIT}"
                 class="action-icon"
                 onclick="editTarif(${row.tarif_tindakan_id})">
            `
        }

        if(CAN_DELETE){
            aksi += `
            <img src="${ICON_DELETE}"
                 class="action-icon"
                 onclick="deleteTarif(${row.tarif_tindakan_id})">
            `
        }

        html += `
        <tr>

            <td>${i+1}</td>

            <td>${row.tindakan}</td>

            <td>${row.kelas}</td>

            <td>${row.cara_bayar}</td>

            <td>${formatRupiah(row.total)}</td>

            <td>
                ${
                    row.status
                    ? `<span class="status-active">Aktif</span>`
                    : `<span class="status-nonaktif">Nonaktif</span>`
                }
            </td>

            <td>${aksi}</td>

        </tr>
        `
    })

    tbody.innerHTML = html

}


/* =====================================================
   LOAD MASTER DATA
===================================================== */

function loadKomponen(){

    fetch("/api/admin/master_tarif/komponen")
    .then(r=>r.json())
    .then(res=>{

        if(res.success){
            DATA_KOMPONEN = res.data || []
        }

    })

}


/* =====================================================
   AUTOCOMPLETE TINDAKAN
===================================================== */

let autocompleteItems = []
let autocompleteIndex = -1
let autocompleteTimer = null

async function searchTindakanAutocomplete(){

    const input = document.getElementById("tindakan_search")
    const hidden = document.getElementById("tindakan_id")
    const dropdown = document.getElementById("tindakan_suggestions")

    if(!input || !dropdown) return

    const keyword = input.value.trim()

    // Jika kurang dari 2 karakter
    if(keyword.length < 2){
        dropdown.innerHTML = ""
        dropdown.classList.add("hidden")
        hidden.value = ""
        return
    }

    // Hapus ID pilihan lama jika input berubah
    hidden.value = ""
    autocompleteIndex = -1

    dropdown.classList.remove("hidden")
    dropdown.innerHTML = `
        <div class="autocomplete-empty">
            Mencari tindakan...
        </div>
    `

    try{

        const res = await fetch(
            `/api/admin/master_tarif/tindakan?q=${encodeURIComponent(keyword)}`
        )

        const result = await res.json()

        if(!result.success){
            throw new Error(result.message || "Pencarian gagal")
        }

        autocompleteItems = result.data || []

        renderAutocompleteTindakan()

    }
    catch(err){

        console.error("Autocomplete tindakan:", err)

        dropdown.innerHTML = `
            <div class="autocomplete-empty">
                Gagal mencari tindakan
            </div>
        `

    }
}


/* =====================================================
   RENDER HASIL AUTOCOMPLETE
===================================================== */

function renderAutocompleteTindakan(){

    const dropdown = document.getElementById("tindakan_suggestions")

    if(!autocompleteItems.length){

        dropdown.innerHTML = `
            <div class="autocomplete-empty">
                Tindakan tidak ditemukan
            </div>
        `

        return
    }

    dropdown.innerHTML = autocompleteItems.map((item, index)=>{

        return `
            <div
                class="autocomplete-item"
                data-index="${index}"
                onmousedown="pilihTindakanAutocomplete(${index})"
            >
                <strong>${escapeHTML(item.tindakan_nama)}</strong>
                <small>ID Tindakan: ${item.tindakan_id}</small>
            </div>
        `

    }).join("")

}


/* =====================================================
   PILIH TINDAKAN
===================================================== */

async function pilihTindakanAutocomplete(index){

    const item = autocompleteItems[index]

    if(!item) return

    const input = document.getElementById("tindakan_search")
    const hidden = document.getElementById("tindakan_id")

    // Simpan ID sebenarnya
    hidden.value = item.tindakan_id

    // Tampilkan nama tindakan
    input.value = item.tindakan_nama

    tutupAutocomplete()

    // Isi kategori, kelompok BPJS, keuangan,
    // ruangan dan komponen sesuai master tindakan
    await isiDataTindakan()

    const kelasId = document.getElementById("kelas_pelayanan_id").value;

    if (kelasId) {
        await loadRuanganByTindakan(item.tindakan_id, kelasId);
    }

}


/* =====================================================
   NAVIGASI KEYBOARD
===================================================== */

function navigasiAutocomplete(e){

    const dropdown = document.getElementById("tindakan_suggestions")

    if(dropdown.classList.contains("hidden")) return

    const items = dropdown.querySelectorAll(".autocomplete-item")

    if(!items.length) return

    if(e.key === "ArrowDown"){

        e.preventDefault()

        autocompleteIndex++

        if(autocompleteIndex >= items.length){
            autocompleteIndex = 0
        }

    }
    else if(e.key === "ArrowUp"){

        e.preventDefault()

        autocompleteIndex--

        if(autocompleteIndex < 0){
            autocompleteIndex = items.length - 1
        }

    }
    else if(e.key === "Enter"){

        if(autocompleteIndex >= 0){
            e.preventDefault()
            pilihTindakanAutocomplete(autocompleteIndex)
        }

        return

    }
    else if(e.key === "Escape"){

        tutupAutocomplete()
        return

    }

    items.forEach((item, index)=>{

        item.classList.toggle(
            "active",
            index === autocompleteIndex
        )

    })

}


/* =====================================================
   TUTUP AUTOCOMPLETE
===================================================== */

function tutupAutocomplete(){

    const dropdown = document.getElementById("tindakan_suggestions")

    if(dropdown){
        dropdown.classList.add("hidden")
    }

    autocompleteIndex = -1

}


/* =====================================================
   ESCAPE HTML
===================================================== */

function escapeHTML(value){

    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char])

}


/* =====================================================
   MODAL TAMBAH TARIF
===================================================== */

function openTarifModal(){

    EDIT_ID = null

    // reset semua field
    resetForm()

    // aktifkan dropdown tindakan
    const tindakan = document.getElementById("tindakan_id")
    const tindakanSearch = document.getElementById("tindakan_search")
    
    if(tindakan){
        tindakan.disabled = false
        tindakan.value = ""
    }
    
    if(tindakanSearch){
        tindakanSearch.disabled = false
        tindakanSearch.value = ""
    }
    
    tutupAutocomplete()

    // tampilkan tombol + tambah tindakan
    const btnTambahTindakan =
        document.querySelector(".btn-add-tindakan")

    if(btnTambahTindakan){
        btnTambahTindakan.style.display = "inline-flex"
    }

    // reset ruangan checkbox
    document
        .querySelectorAll(".ruangan_check")
        .forEach(cb => cb.checked = false)

    // reset komponen tarif
    const tbody = document.getElementById("tbodyKomponen")

    if(tbody){
        tbody.innerHTML = ""
        tambahKomponen()
    }

    // reset total tarif
    const total = document.getElementById("totalTarif")
    if(total){
        total.innerText = "0"
    }

    // tampilkan popup
    document
        .getElementById("popupTarif")
        .classList.remove("hidden")

}

function resetForm(){

    EDIT_ID = null;
    window.TARIF_TINDAKAN_ID = null;
    const tindakan = document.getElementById("tindakan_id")
    const kelas = document.getElementById("kelas_pelayanan_id")
    const cara = document.getElementById("cara_bayar_id")
    const kategori = document.getElementById("kategori_tindakan_id")
    const bpjs = document.getElementById("kelompok_bpjs_id")
    const keuangan = document.getElementById("kelompok_keuangan_id")
    const autoCharge = document.getElementById("auto_charge");
    if (autoCharge) {
        autoCharge.checked = false;
    }
    
    if(tindakan) tindakan.value = ""
    const tindakanSearch = document.getElementById("tindakan_search")

    if(tindakanSearch){
        tindakanSearch.value = ""
        tindakanSearch.disabled = false
    }
    
    tutupAutocomplete()
    if(kelas) kelas.value = ""
    if(cara) cara.value = ""
    if(kategori) kategori.value = ""
    if(bpjs) bpjs.value = ""
    if(keuangan) keuangan.value = ""

    const tbody = document.getElementById("tbodyKomponen")

    if(!tbody) return

    tbody.innerHTML = ""

    tambahKomponen()

}

function closeTarifModal(){

    document.getElementById("popupTarif")
        .classList.add("hidden")

}


/* =====================================================
   TAMBAH BARIS KOMPONEN
===================================================== */
function tambahKomponen(){

    const tbody = document.getElementById("tbodyKomponen")
    if(!tbody) return

    let opt = `<option value="">-- Pilih Komponen --</option>`

    DATA_KOMPONEN.forEach(k=>{
        opt += `
        <option value="${k.komponen_id}">
            ${k.nama}
        </option>`
    })

    const tr = document.createElement("tr")

    tr.innerHTML = `
        <td>
            <select class="komponen_id">
                ${opt}
            </select>
        </td>

        <td>
            <input
                type="text"
                class="input-jumlah"
                value="0">
        </td>

        <td style="text-align:center">
            <button
                type="button"
                class="btn-delete-row"
                onclick="hapusKomponen(this)">
                ✖
            </button>
        </td>
    `

    tbody.appendChild(tr)

    const selectKomponen = tr.querySelector(".komponen_id")
    const inputJumlah = tr.querySelector(".input-jumlah")

    /* =============================
       FORMAT RUPIAH SAAT INPUT
    ============================= */

    inputJumlah.addEventListener("input", function(){

        let value = this.value.replace(/\D/g,"")

        if(value === ""){
            this.value = ""
            hitungTotal()
            return
        }

        this.value = new Intl.NumberFormat("id-ID").format(value)

        hitungTotal()

    })

    /* =============================
       VALIDASI DUPLICATE
    ============================= */

    selectKomponen.addEventListener("change", validasiKomponen)

}


/* =====================================================
   HAPUS KOMPONEN
===================================================== */

function hapusKomponen(btn){

    const tr = btn.closest("tr")

    if(tr) tr.remove()

    hitungTotal()

}


/* =====================================================
   HITUNG TOTAL
===================================================== */

function hitungTotal(){

    let total = 0

    document
    .querySelectorAll(".input-jumlah")
    .forEach(i=>{

        total += Number(i.value.replace(/\./g,"")) || 0

    })

    const el = document.getElementById("totalTarif")

    if(el) el.innerText = formatRupiah(total)

}

/* =====================================================
   EDIT TARIF
===================================================== */
async function editTarif(id){

    try{

        // loading
        Swal.fire({
            title: "Memuat data...",
            allowOutsideClick: false,
            didOpen: () => {
                Swal.showLoading()
            }
        })

        const res = await fetch(`/api/admin/master_tarif/get/${id}`)
        const result = await res.json()

        if(!result.success){

            Swal.close()

            Swal.fire(
                "Error",
                "Data tidak ditemukan",
                "error"
            )

            return
        }

        const d = result.data

        EDIT_ID = d.tarif_tindakan_id

        const modal =
            document.getElementById("popupTarif")

        modal.classList.remove("hidden")


        /* =============================
           LOAD MASTER DATA DULU
        ============================= */

        await Promise.all([
            loadKelasPelayanan(),
            loadCaraBayar(),
            loadRuangan(),
            loadKategoriTindakan(),
            loadKelompokBpjs(),
            loadKelompokKeuangan()
        ])


        /* =============================
           TINDAKAN (HANYA YANG DIEDIT)
        ============================= */

        const tindakanSelect =
            document.getElementById("tindakan_id")

        const tindakanSearch =
            document.getElementById("tindakan_search")

        tindakanSelect.value = d.tindakan_id

        tindakanSearch.value = d.tindakan_nama || "Tindakan"

        tindakanSelect.disabled = true
        tindakanSearch.disabled = true

        tutupAutocomplete()


        /* =============================
           SEMBUNYIKAN TOMBOL + TINDAKAN
        ============================= */

        const btnTambahTindakan =
            document.querySelector(".btn-add-tindakan")

        if(btnTambahTindakan){
            btnTambahTindakan.style.display = "none"
        }


        /* =============================
           FIELD LAIN
        ============================= */

        document.getElementById("kelas_pelayanan_id").value =
            d.kelas_pelayanan_id

        document.getElementById("cara_bayar_id").value =
            d.cara_bayar_id

        document.getElementById("kategori_tindakan_id").value =
            d.kategori_tindakan_id || ""

        document.getElementById("kelompok_bpjs_id").value =
            d.kelompok_bpjs_id || ""

        document.getElementById("kelompok_keuangan_id").value =
            d.kelompok_keuangan_id || ""

        document.getElementById("status_tarif").value =
            String(d.status)

        document.getElementById("auto_charge").checked =
            Boolean(d.auto_charge);


        /* =============================
           LOAD RUANGAN YANG AKTIF
        ============================= */

        await loadRuanganByTindakan(
            d.tindakan_id,
            d.kelas_pelayanan_id
        )


        /* =============================
           LOAD KOMPONEN
        ============================= */

        const tbody =
            document.getElementById("tbodyKomponen")

        tbody.innerHTML = ""

        if(!d.komponen || d.komponen.length === 0){

            tambahKomponen()

        }else{

            d.komponen.forEach(k => {

                tambahKomponen()

                const last = tbody.lastElementChild

                last.querySelector(".komponen_id").value =
                    k.komponen_id

                last.querySelector(".input-jumlah").value =
                    new Intl.NumberFormat("id-ID").format(k.jumlah)

            })

        }

        hitungTotal()

        Swal.close()

    }
    catch(err){

        Swal.close()

        console.error("Edit tarif error:", err)

        Swal.fire(
            "Error",
            "Gagal memuat data",
            "error"
        )

    }

}

/* =====================================================
   DELETE TARIF
===================================================== */

function deleteTarif(id){

    Swal.fire({
        title:"Hapus tarif?",
        icon:"warning",
        showCancelButton:true,
        confirmButtonText:"Hapus"
    }).then((res)=>{

        if(!res.isConfirmed) return

        fetch(`/api/admin/master_tarif/delete/${id}`,{
            method:"DELETE"
        })
        .then(r=>r.json())
        .then(res=>{

            if(res.success){

                Swal.fire(
                    "Berhasil",
                    "Data dihapus",
                    "success"
                )

                loadTarif()

            }

        })

    })

}


/* =====================================================
   SAVE TARIF
===================================================== */

function simpanTarif(){

    const tindakan_id =
        document.getElementById("tindakan_id").value

    const kelas_id =
        document.getElementById("kelas_pelayanan_id").value

    const cara_bayar_id =
        document.getElementById("cara_bayar_id").value

    const status =
        document.getElementById("status_tarif")?.value === "true"


    // =====================================
    // VALIDASI TINDAKAN
    // =====================================

    if(!tindakan_id){

        Swal.fire(
            "Validasi",
            "Tindakan wajib diisi",
            "warning"
        )

        return
    }

    if(!kelas_id){

        Swal.fire(
            "Validasi",
            "Kelas pelayanan wajib dipilih",
            "warning"
        )

        return
    }

    if(!cara_bayar_id){

        Swal.fire(
            "Validasi",
            "Cara bayar wajib dipilih",
            "warning"
        )

        return
    }


    // =====================================
    // AMBIL RUANGAN YANG DIPILIH
    // =====================================

    const ruangan = []

    document
        .querySelectorAll(".ruangan_check:checked")
        .forEach(cb => {

            ruangan.push(parseInt(cb.value))

        })


    if(ruangan.length === 0){

        Swal.fire(
            "Validasi",
            "Minimal pilih 1 ruangan",
            "warning"
        )

        return
    }


    // =====================================
    // AMBIL KOMPONEN TARIF
    // =====================================

    const komponen = []

    document
        .querySelectorAll("#tbodyKomponen tr")
        .forEach(tr => {

            const komponen_id =
                tr.querySelector(".komponen_id")?.value

            const jumlahRaw =
                tr.querySelector(".input-jumlah")?.value || "0"

            const jumlah =
                parseFloat(
                    jumlahRaw.replace(/\./g, "").replace(",", ".")
                ) || 0

            if(komponen_id){

                komponen.push({
                    komponen_id: parseInt(komponen_id),
                    jumlah: jumlah
                })

            }

        })


    if(komponen.length === 0){

        Swal.fire(
            "Validasi",
            "Minimal 1 komponen tarif",
            "warning"
        )

        return
    }


    // =====================================
    // CEK DUPLIKASI KOMPONEN
    // =====================================

    const komponenIds =
        komponen.map(k => k.komponen_id)

    if(new Set(komponenIds).size !== komponenIds.length){

        Swal.fire(
            "Validasi",
            "Komponen tarif tidak boleh dipilih lebih dari satu kali",
            "warning"
        )

        return
    }


    // =====================================
    // PAYLOAD
    // =====================================

    const payload = {

        tarif_tindakan_id:
            EDIT_ID || window.TARIF_TINDAKAN_ID || null,

        tindakan_id: tindakan_id,

        kelas_pelayanan_id: kelas_id,

        cara_bayar_id: cara_bayar_id,

        kategori_tindakan_id:
            document.getElementById("kategori_tindakan_id")?.value || null,

        kelompok_bpjs_id:
            document.getElementById("kelompok_bpjs_id")?.value || null,

        kelompok_keuangan_id:
            document.getElementById("kelompok_keuangan_id")?.value || null,
        
        auto_charge:
            document.getElementById("auto_charge").checked,

        status: status,

        ruangan: ruangan,

        komponen: komponen

    }


    // =====================================
    // LOADING
    // =====================================

    Swal.fire({
        title: "Menyimpan tarif...",
        text: "Mohon tunggu, data sedang diproses",
        allowOutsideClick: false,
        allowEscapeKey: false,
        didOpen: () => {
            Swal.showLoading()
        }
    })


    // =====================================
    // SAVE API
    // =====================================

    fetch("/api/admin/master_tarif/save", {

        method: "POST",

        headers: {
            "Content-Type": "application/json"
        },

        body: JSON.stringify(payload)

    })

    .then(async r => {

        const res = await r.json()

        if(!r.ok){
            throw new Error(res.message || "Gagal menyimpan tarif")
        }

        return res

    })

    .then(res => {

        if(res.success){

            // Simpan ID tarif hasil INSERT / UPDATE
            if(res.tarif_tindakan_id){

                window.TARIF_TINDAKAN_ID =
                    res.tarif_tindakan_id

                EDIT_ID = res.tarif_tindakan_id

            }

            // Tampilkan notifikasi berhasil terlebih dahulu
            Swal.fire({
                title: "Berhasil!",
                text: res.message || "Tarif berhasil disimpan",
                icon: "success",
                confirmButtonText: "OK",
                allowOutsideClick: false,
                allowEscapeKey: false
            }).then((result) => {
            
                if (result.isConfirmed) {
                    loadTarif()
                }
            
            })

        }else{

            Swal.fire(
                "Gagal",
                res.message || "Gagal menyimpan tarif",
                "error"
            )

        }

    })

    .catch(err => {

        console.error("Save tarif error:", err)

        Swal.fire(
            "Error",
            err.message || "Terjadi kesalahan saat menyimpan data",
            "error"
        )

    })

}



/* =====================================================
   UTIL
===================================================== */

function formatRupiah(n){

    return new Intl.NumberFormat("id-ID")
        .format(n)

}

function debounce(func,delay){

    let timer

    return function(){

        clearTimeout(timer)

        timer=setTimeout(()=>{
            func()
        },delay)

    }

}

function loadKelasPelayanan(){

    fetch("/api/admin/master_tarif/kelas_pelayanan")
    .then(r=>r.json())
    .then(res=>{

        if(!res.success) return

        const select =
            document.getElementById("kelas_pelayanan_id")

        if(!select) return

        let opt = `<option value="">-- Pilih Kelas --</option>`

        res.data.forEach(k=>{
            opt += `
            <option value="${k.kelas_pelayanan_id}">
                ${k.kelas_pelayanan_nama}
            </option>`
        })

        select.innerHTML = opt

    })

}
async function loadCaraBayar(){

    try{

        const res = await fetch("/api/admin/master_tarif/cara_bayar")
        const data = await res.json()

        if(!data.success) return

        const select =
            document.getElementById("cara_bayar_id")

        if(!select) return

        let opt = `<option value="">-- Pilih Cara Bayar --</option>`

        data.data.forEach(c=>{
            opt += `
            <option value="${c.cara_bayar_id}">
                ${c.cara_bayar_nama}
            </option>`
        })

        select.innerHTML = opt

    }
    catch(err){

        console.error("Load cara bayar error:", err)

    }

}
/* =====================================================
   LOAD RUANGAN
===================================================== */

async function loadRuangan(){

    try{

        const res = await fetch("/api/admin/master_tarif/ruangan")
        const data = await res.json()

        if(!data.success){
            console.error("Gagal load ruangan")
            return
        }

        const container = document.getElementById("ruanganList")

        if(!container) return

        let html = ""
        let group = {}

        data.data.forEach(r => {

            if(!group[r.instalasi_nama]){
                group[r.instalasi_nama] = []
            }

            group[r.instalasi_nama].push(r)

        })

        for(const instalasi in group){

            html += `<div class="ruangan-group">
                        <div class="ruangan-title">${instalasi}</div>`

            group[instalasi].forEach(r=>{

                html += `
                <label class="ruangan-item">
                    <input 
                        type="checkbox"
                        class="ruangan_check"
                        value="${r.ruangan_id}">
                    ${r.ruangan_nama}
                </label>
                `

            })

            html += `</div>`
        }

        container.innerHTML = html

    }catch(err){

        console.error("Error load ruangan:", err)

    }

}

/* =====================================================
   LOAD RUANGAN BY TINDAKAN
===================================================== */
async function loadRuanganByTindakan(tindakan_id, kelas_pelayanan_id){

    const container = document.getElementById("ruanganList");

    if (!container || !kelas_pelayanan_id) return;

    try {

        // Ambil daftar ruangan berdasarkan kelas
        const resRuangan = await fetch(
            `/api/admin/master_tarif/ruangan?kelas_pelayanan_id=${kelas_pelayanan_id}`
        );

        const jsonRuangan = await resRuangan.json();

        if (!jsonRuangan.success) {
            throw new Error(jsonRuangan.message || "Gagal mengambil ruangan");
        }

        // Mapping ruangan berdasarkan tindakan
        let mappingAktif = [];

        if (tindakan_id) {

            const resMapping = await fetch(
                `/api/admin/master_tarif/ruangan_by_tindakan/${tindakan_id}`
            );

            const jsonMapping = await resMapping.json();

            if (!jsonMapping.success) {
                throw new Error(jsonMapping.message || "Gagal mengambil mapping");
            }

            mappingAktif = jsonMapping.data.map(Number);
        }

        container.innerHTML = "";

        const group = {};

        jsonRuangan.data.forEach(r => {

            if (!group[r.instalasi_nama]) {
                group[r.instalasi_nama] = [];
            }

            group[r.instalasi_nama].push(r);

        });

        for (const instalasi in group) {

            let html = `
                <div class="ruangan-group">
                    <div class="ruangan-title">
                        ${escapeHTML(instalasi)}
                    </div>
            `;

            group[instalasi].forEach(r => {

                const checked = mappingAktif.includes(Number(r.ruangan_id));

                html += `
                    <label class="ruangan-item">
                        <input
                            type="checkbox"
                            class="ruangan_check"
                            value="${r.ruangan_id}"
                            ${checked ? "checked" : ""}
                        >
                        <span>${escapeHTML(r.ruangan_nama)}</span>
                    </label>
                `;

            });

            html += `</div>`;

            container.innerHTML += html;
        }

        if (!jsonRuangan.data.length) {
            container.innerHTML = "Tidak ada ruangan untuk kelas ini.";
        }

    } catch(err) {

        console.error("Load ruangan error:", err);

    }
}

function validasiKomponen(e){

    const current = e.target
    const value = current.value

    if(!value) return

    let duplicate = false

    document
    .querySelectorAll(".komponen_id")
    .forEach(select => {

        if(select === current) return

        if(select.value === value){
            duplicate = true
        }

    })

    if(duplicate){

        Swal.fire({
            title:"Validasi",
            text:"Komponen tarif sudah dipilih",
            icon:"warning"
        }).then(()=>{

            current.value = ""

            setTimeout(()=>{

                current.focus()

                const event = new KeyboardEvent("keydown", {
                    key: "ArrowDown",
                    bubbles: true
                })

                current.dispatchEvent(event)

            },150)

        })

    }

}

async function loadKategoriTindakan(){

    const res = await fetch("/api/admin/master_tarif/kategori_tindakan")
    const data = await res.json()

    if(!data.success) return

    const select = document.getElementById("kategori_tindakan_id")

    let opt = `<option value="">-- Pilih Kategori --</option>`

    data.data.forEach(k=>{
        opt += `
        <option value="${k.kategori_tindakan_id}">
            ${k.kategori_tindakan_nama}
        </option>`
    })

    select.innerHTML = opt
}

async function loadKelompokBpjs(){

    const res = await fetch("/api/admin/master_tarif/kelompok_bpjs")
    const data = await res.json()

    if(!data.success) return

    const select = document.getElementById("kelompok_bpjs_id")

    let opt = `<option value="">-- Pilih Kelompok BPJS --</option>`

    data.data.forEach(k=>{
        opt += `
        <option value="${k.kelompok_bpjs_id}">
            ${k.kelompok_bpjs_nama}
        </option>`
    })

    select.innerHTML = opt
}

async function loadKelompokKeuangan(){

    const res = await fetch("/api/admin/master_tarif/kelompok_keuangan")
    const data = await res.json()

    if(!data.success) return

    const select = document.getElementById("kelompok_keuangan_id")

    let opt = `<option value="">-- Pilih Kelompok Keuangan --</option>`

    data.data.forEach(k=>{
        opt += `
        <option value="${k.kelompok_keuangan_id}">
            ${k.kelompok_keuangan_nama}
        </option>`
    })

    select.innerHTML = opt
}

async function openTambahTindakan(){

    // reset field
    document.getElementById("tindakan_nama").value = ""

    const kategori = document.getElementById("tindakan_kategori")
    const bpjs = document.getElementById("tindakan_bpjs")
    const keuangan = document.getElementById("tindakan_keuangan")

    if(kategori) kategori.value = ""
    if(bpjs) bpjs.value = ""
    if(keuangan) keuangan.value = ""

    // tampilkan popup
    document
        .getElementById("popupTambahTindakan")
        .classList.remove("hidden")

    // load dropdown
    await loadKategoriTindakanPopup()
    await loadKelompokBpjsPopup()
    await loadKelompokKeuanganPopup()

    // fokus ke input nama
    document.getElementById("tindakan_nama").focus()
}

function closeTambahTindakan(){

    document
    .getElementById("popupTambahTindakan")
    .classList.add("hidden")

}

async function simpanTindakanBaru(){

    const nama = document.getElementById("tindakan_nama").value

    const kategori =
        document.getElementById("tindakan_kategori").value

    const bpjs =
        document.getElementById("tindakan_bpjs").value

    const keuangan =
        document.getElementById("tindakan_keuangan").value

    if(!nama){
        Swal.fire("Validasi","Nama tindakan wajib diisi","warning")
        return
    }

    fetch("/api/admin/master_tarif/tindakan/save",{

        method:"POST",

        headers:{
            "Content-Type":"application/json"
        },

        body:JSON.stringify({
            tindakan_nama:nama,
            kategori_tindakan_id:kategori,
            kelompok_bpjs_id:bpjs,
            kelompok_keuangan_id:keuangan
        })

    })
    .then(r=>r.json())
    .then(async res=>{

        if(res.success){

            closeTambahTindakan()

            // Ambil ID tindakan baru
            const tindakanId = res.tindakan_id

            // Simpan ID tindakan ke hidden input
            document.getElementById("tindakan_id").value = tindakanId

            // Tampilkan nama tindakan di input autocomplete
            document.getElementById("tindakan_search").value = nama

            // Isi otomatis kategori dan kelompok
            document.getElementById("kategori_tindakan_id").value =
                kategori || ""

            document.getElementById("kelompok_bpjs_id").value =
                bpjs || ""

            document.getElementById("kelompok_keuangan_id").value =
                keuangan || ""

            document.getElementById("auto_charge").checked =
                Boolean(d.auto_charge);

            // Tutup dropdown autocomplete
            tutupAutocomplete()

            // Load data ruangan dan komponen tindakan
            await isiDataTindakan()

            Swal.fire(
                "Berhasil",
                "Tindakan baru berhasil ditambahkan",
                "success"
            )
        
        }else{
        
            Swal.fire(
                "Gagal",
                res.message || "Gagal menambahkan tindakan",
                "error"
            )
        
        }

    })

}

async function loadKategoriTindakanPopup(){

    const res = await fetch("/api/admin/master_tarif/kategori_tindakan")
    const data = await res.json()

    if(!data.success) return

    const select = document.getElementById("tindakan_kategori")

    let opt = `<option value="">-- Pilih Kategori --</option>`

    data.data.forEach(k=>{
        opt += `
        <option value="${k.kategori_tindakan_id}">
            ${k.kategori_tindakan_nama}
        </option>`
    })

    select.innerHTML = opt
}

async function loadKelompokBpjsPopup(){

    const res = await fetch("/api/admin/master_tarif/kelompok_bpjs")
    const data = await res.json()

    if(!data.success) return

    const select = document.getElementById("tindakan_bpjs")

    let opt = `<option value="">-- Pilih Kelompok BPJS --</option>`

    data.data.forEach(k=>{
        opt += `
        <option value="${k.kelompok_bpjs_id}">
            ${k.kelompok_bpjs_nama}
        </option>`
    })

    select.innerHTML = opt
}

async function loadKelompokKeuanganPopup(){

    const res = await fetch("/api/admin/master_tarif/kelompok_keuangan")
    const data = await res.json()

    if(!data.success) return

    const select = document.getElementById("tindakan_keuangan")

    let opt = `<option value="">-- Pilih Kelompok Keuangan --</option>`

    data.data.forEach(k=>{
        opt += `
        <option value="${k.kelompok_keuangan_id}">
            ${k.kelompok_keuangan_nama}
        </option>`
    })

    select.innerHTML = opt
}


async function isiDataTindakan(){

    const tindakan_id =
        document.getElementById("tindakan_id").value

    const kelas_id =
        document.getElementById("kelas_pelayanan_id").value

    const cara_bayar_id =
        document.getElementById("cara_bayar_id").value

    const tbody =
        document.getElementById("tbodyKomponen")

    if(!tindakan_id) return

    // =====================================
    // VALIDASI KELAS DAN CARA BAYAR
    // =====================================

    if(!kelas_id || !cara_bayar_id){

        tbody.innerHTML = ""
        tambahKomponen()
        hitungTotal()

        return
    }

    try{

        // =====================================
        // AMBIL TARIF BERDASARKAN 3 PARAMETER
        // =====================================

        const url =
            `/api/admin/master_tarif/get_by_tindakan/${tindakan_id}` +
            `?kelas_pelayanan_id=${kelas_id}` +
            `&cara_bayar_id=${cara_bayar_id}`

        const res = await fetch(url)
        const json = await res.json()

        if(!json.success){
            throw new Error(json.message || "Gagal mengambil tarif")
        }

        const d = json.data

        // =====================================
        // SIMPAN ID TARIF
        // =====================================

        window.TARIF_TINDAKAN_ID =
            d.tarif_tindakan_id || null

        // =====================================
        // ISI MASTER TINDAKAN
        // =====================================

        document.getElementById("kategori_tindakan_id").value =
            d.kategori_tindakan_id || ""

        document.getElementById("kelompok_bpjs_id").value =
            d.kelompok_bpjs_id || ""

        document.getElementById("kelompok_keuangan_id").value =
            d.kelompok_keuangan_id || ""

        // =====================================
        // RESET KOMPONEN SAJA
        // RUANGAN TIDAK BOLEH DIRESET DI SINI
        // =====================================

        tbody.innerHTML = ""

        // =====================================
        // LOAD KOMPONEN TARIF
        // =====================================

        if(d.komponen && d.komponen.length){

            d.komponen.forEach(k => {

                tambahKomponen()

                const last = tbody.lastElementChild

                last.querySelector(".komponen_id").value =
                    k.komponen_id

                last.querySelector(".input-jumlah").value =
                    new Intl.NumberFormat("id-ID").format(k.jumlah)

            })

        }else{

            // Kombinasi tarif belum ada
            tambahKomponen()

        }

        // =====================================
        // HITUNG TOTAL
        // =====================================

        hitungTotal()

        console.log("Data tarif berhasil dimuat:", d)

    }
    catch(err){

        console.error("Load tarif gagal:", err)

        Swal.fire(
            "Gagal",
            err.message || "Gagal mengambil data tarif",
            "error"
        )

    }

}


function tambahKomponenRow(komponen_id = "", jumlah = 0){

    const container =
        document.getElementById("komponen_tarif_container")

    const row = document.createElement("div")

    row.className = "komponen-row"

    row.innerHTML = `
        <select class="komponen_id">
            ${generateKomponenOptions(komponen_id)}
        </select>

        <input
            type="number"
            class="jumlah"
            value="${jumlah}"
            oninput="hitungTotalTarif()"
        >

        <button onclick="this.parentElement.remove(); hitungTotalTarif()">
            ✕
        </button>
    `

    container.appendChild(row)
}