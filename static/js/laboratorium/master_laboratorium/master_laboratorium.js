let editId = null

/* =========================================
   TAB SWITCH
========================================= */

function switchTab(tab) {

    document.querySelectorAll(".lab-tab").forEach(btn => {
        btn.classList.remove("active")
    })

    document.querySelectorAll(".lab-tab-content").forEach(content => {
        content.classList.remove("active")
    })

    if (tab === "pemeriksaan") {
        document.querySelectorAll(".lab-tab")[0].classList.add("active")
        document.getElementById("tab-pemeriksaan").classList.add("active")
        loadPemeriksaan()
    }

    if (tab === "rujukan") {
        document.querySelectorAll(".lab-tab")[1].classList.add("active")
        document.getElementById("tab-rujukan").classList.add("active")
        loadPemeriksaanDropdown()
    }

    if (tab === "usia") {
        document.querySelectorAll(".lab-tab")[2].classList.add("active")
        document.getElementById("tab-usia").classList.add("active")
        loadUsia()
    }

}


/* =========================================
   LOAD PEMERIKSAAN
========================================= */

async function loadPemeriksaan() {

    const tbody = document.getElementById("tbodyPemeriksaanLab")
    const search = document.getElementById("searchPemeriksaan").value || ""

    tbody.innerHTML = `
        <tr>
            <td colspan="6" style="text-align:center">
                Memuat data...
            </td>
        </tr>
    `

    const res = await fetch(`/api/laboratorium/master/pemeriksaan/list?search=${search}`)
    const json = await res.json()

    tbody.innerHTML = ""

    if (!json.data.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" style="text-align:center">
                    Tidak ada data
                </td>
            </tr>`
        return
    }

    json.data.forEach((row, i) => {

        const statusBadge = row.status
            ? `<span class="status-active">Aktif</span>`
            : `<span class="status-nonaktif">Nonaktif</span>`

        tbody.innerHTML += `
        <tr>

            <td>${i + 1}</td>
            <td>${row.jenis}</td>
            <td>${row.nama}</td>
            <td>${row.tindakan || '-'}</td>
            <td>${statusBadge}</td>

            <td class="aksi-cell">

                <img
                    src="/static/icons/pencil.png"
                    class="action-icon"
                    onclick="editPemeriksaan(${row.lab_pemeriksaan_id})">

                <img
                    src="/static/icons/hapus.png"
                    class="action-icon"
                    onclick="deletePemeriksaan(${row.lab_pemeriksaan_id})">

            </td>

        </tr>
        `
    })

}


/* =========================================
   SEARCH
========================================= */

document.getElementById("searchPemeriksaan")
.addEventListener("keyup", function(){

    loadPemeriksaan()

})


/* =========================================
   MODAL PEMERIKSAAN
========================================= */
async function openAddPemeriksaan(reset = true){

    if(reset){
        editId = null
    }

    document.getElementById("modalPemeriksaan")
        .classList.remove("hidden")

    document.getElementById("jenis_pemeriksaan").value = ""
    document.getElementById("nama_pemeriksaan").value = ""
    document.getElementById("tindakan_id").value = ""
    document.getElementById("status").value = "true"

    const row = document.querySelector("#detailContainer tr")

    row.querySelector('input[placeholder="Kode"]').value = ""
    row.querySelector('input[placeholder="Nama Detail"]').value = ""
    row.querySelector("select").value = ""

    document.getElementById("usia_container").innerHTML = ""

    await loadTindakanLab()
    await loadJenisPemeriksaan()
    await loadSatuanHasil()
}

function closeModalPemeriksaan(){

    document.getElementById("modalPemeriksaan")
        .classList.add("hidden")

}


/* =========================================
   SIMPAN PEMERIKSAAN
========================================= */

async function simpanPemeriksaan(){

    const data = {

        lab_jenis_pemeriksaan_id:
            document.getElementById("jenis_pemeriksaan").value,

        nama_pemeriksaan:
            document.getElementById("nama_pemeriksaan").value.trim(),

        tindakan_id:
            document.getElementById("tindakan_id").value,

        status:
            document.getElementById("status").value === "true"
    }

    if(!data.lab_jenis_pemeriksaan_id){
        Swal.fire("Validasi","Jenis pemeriksaan wajib dipilih","warning")
        return
    }

    if(!data.nama_pemeriksaan){
        Swal.fire("Validasi","Nama pemeriksaan wajib diisi","warning")
        return
    }

    if(!data.tindakan_id){
        Swal.fire("Validasi","Tindakan wajib dipilih","warning")
        return
    }

    // =============================
    // AMBIL DETAIL PARAMETER
    // =============================
    const details = []

    try{

        document.querySelectorAll(".detail-usia-box").forEach(box => {

            const detailId = box.dataset.detailId || null

            const kode = box.querySelector(".edit-kode").value.trim()
            const nama = box.querySelector(".edit-nama").value.trim()
            const satuan = box.querySelector(".edit-satuan").value

            if(!kode || !nama){
                return
            }

            const rujukan = []

            box.querySelectorAll(".usia-card").forEach(card => {

                const checkbox = card.querySelector(".usia-check")
                if(!checkbox.checked) return

                const labUsiaId = parseInt(card.dataset.usiaId)

                const genderLines = card.querySelectorAll(".gender-line")

                const lakiInputs = genderLines[0].querySelectorAll(".nilai-input")
                const perempuanInputs = genderLines[1].querySelectorAll(".nilai-input")

                const minL = lakiInputs[0].value.trim()
                const maxL = lakiInputs[1].value.trim()

                const minP = perempuanInputs[0].value.trim()
                const maxP = perempuanInputs[1].value.trim()

                // =============================
                // VALIDASI RANGE LAKI
                // =============================
                if(minL !== "" || maxL !== ""){

                    if(Number(minL) > Number(maxL)){
                        throw new Error("Nilai Min tidak boleh lebih besar dari Max")
                    }

                    rujukan.push({
                        lab_usia_id: labUsiaId,
                        jenis_kelamin: "Laki-laki",
                        nilai_min: minL || null,
                        nilai_max: maxL || null
                    })
                }

                // =============================
                // VALIDASI RANGE PEREMPUAN
                // =============================
                if(minP !== "" || maxP !== ""){

                    if(Number(minP) > Number(maxP)){
                        throw new Error("Nilai Min tidak boleh lebih besar dari Max")
                    }

                    rujukan.push({
                        lab_usia_id: labUsiaId,
                        jenis_kelamin: "Perempuan",
                        nilai_min: minP || null,
                        nilai_max: maxP || null
                    })
                }

            })

            details.push({
                lab_pemeriksaan_detail_id: detailId,
                kode: kode,
                nama_detail: nama,
                lab_satuan_hasil_id: satuan,
                rujukan: rujukan
            })

        })

    }catch(err){

        Swal.fire("Error", err.message, "error")
        return

    }

    if(details.length === 0){
        Swal.fire("Validasi","Minimal 1 parameter pemeriksaan harus ada","warning")
        return
    }

    data.detail = details

    const url = editId
        ? "/api/laboratorium/master/pemeriksaan/update"
        : "/api/laboratorium/master/pemeriksaan/create"

    if(editId){
        data.lab_pemeriksaan_id = editId
    }

    // =============================
    // LOADING INDICATOR
    // =============================
    Swal.fire({
        title: "Menyimpan...",
        text: "Mohon tunggu",
        allowOutsideClick: false,
        allowEscapeKey: false,
        showConfirmButton: false,
        didOpen: () => {
            Swal.showLoading()
        }
    })

    try{

        const res = await fetch(url,{
            method:"POST",
            headers:{
                "Content-Type":"application/json"
            },
            body:JSON.stringify(data)
        })

        Swal.close()

        if(!res.ok){
            Swal.fire("Error","Server error","error")
            return
        }

        const json = await res.json()

        if(json.success){

            Swal.fire({
                icon:"success",
                title:"Berhasil",
                text:"Pemeriksaan berhasil disimpan",
                timer:1500,
                showConfirmButton:false
            })

            closeModalPemeriksaan()
            loadPemeriksaan()

        }else{

            Swal.fire("Gagal", json.message || "Gagal menyimpan","error")

        }

    }catch(err){

        Swal.close()

        Swal.fire("Error","Tidak dapat terhubung ke server","error")

    }

}


/* =========================================
   DELETE PEMERIKSAAN
========================================= */

async function deletePemeriksaan(id){

    if (!confirm("Hapus pemeriksaan ini?")) return

    await fetch(
        `/api/laboratorium/master/pemeriksaan/delete/${id}`,
        { method:"DELETE" }
    )

    loadPemeriksaan()

}


/* =========================================
   LOAD USIA LAB
========================================= */

async function loadUsia(){

    const tbody = document.getElementById("tbodyUsiaLab")

    tbody.innerHTML = `
        <tr>
            <td colspan="7" style="text-align:center">
                Memuat...
            </td>
        </tr>
    `

    const res = await fetch("/api/laboratorium/master/usia/list")
    const json = await res.json()

    tbody.innerHTML = ""

    json.data.forEach((row,i)=>{

        const statusBadge = row.status
            ? `<span class="status-active">Aktif</span>`
            : `<span class="status-nonaktif">Nonaktif</span>`

        tbody.innerHTML += `
        <tr>

        <td>${i+1}</td>
        <td>${row.nama}</td>
        <td>${row.satuan}</td>
        <td>${row.umur_min}</td>
        <td>${row.umur_max}</td>
        <td>${statusBadge}</td>

        <td class="aksi-cell">

            <img
            src="/static/icons/hapus.png"
            class="action-icon"
            onclick="deleteUsia(${row.lab_usia_id})">

        </td>

        </tr>
        `
    })

}


/* =========================================
   MODAL USIA
========================================= */

function openAddUsia(){

    document.getElementById("modalUsia")
        .classList.remove("hidden")

}

function closeModalUsia(){

    document.getElementById("modalUsia")
        .classList.add("hidden")

}


/* =========================================
   SIMPAN USIA
========================================= */

async function simpanUsia(){

    const data = {

        nama_usia:
            document.getElementById("nama_usia").value,

        satuan_umur:
            document.getElementById("satuan_umur").value,

        umur_min:
            document.getElementById("umur_min").value,

        umur_max:
            document.getElementById("umur_max").value,

        status:
            document.getElementById("status_usia").value === "true"

    }

    const res = await fetch(
        "/api/laboratorium/master/usia/create",
        {
            method:"POST",
            headers:{ "Content-Type":"application/json" },
            body:JSON.stringify(data)
        }
    )

    const json = await res.json()

    if (json.success){

        closeModalUsia()
        loadUsia()

    }

}


/* =========================================
   DELETE USIA
========================================= */

async function deleteUsia(id){

    if (!confirm("Hapus usia ini?")) return

    await fetch(
        `/api/laboratorium/master/usia/delete/${id}`,
        { method:"DELETE" }
    )

    loadUsia()

}


/* =========================================
   MODAL RUJUKAN
========================================= */

function openAddRujukan(){

    document.getElementById("modalRujukan")
        .classList.remove("hidden")

}

function closeModalRujukan(){

    document.getElementById("modalRujukan")
        .classList.add("hidden")

}


/* =========================================
   SIMPAN NILAI RUJUKAN
========================================= */

async function simpanRujukan(){

    const data = {

        lab_pemeriksaan_detail_id:
            document.getElementById("lab_pemeriksaan_detail_id").value,

        jenis_kelamin:
            document.getElementById("jenis_kelamin").value,

        lab_usia_id:
            document.getElementById("lab_usia_id").value,

        nilai_min:
            document.getElementById("nilai_min").value,

        nilai_max:
            document.getElementById("nilai_max").value

    }

    const res = await fetch(
        "/api/laboratorium/master/rujukan/create",
        {
            method:"POST",
            headers:{ "Content-Type":"application/json" },
            body:JSON.stringify(data)
        }
    )

    const json = await res.json()

    if (json.success){

        closeModalRujukan()

        alert("Nilai rujukan tersimpan")

    }

}


/* =========================================
   INIT
========================================= */

document.addEventListener("DOMContentLoaded", () => {

    loadPemeriksaan()

})

async function loadPemeriksaanDropdown(){

    const select = document.getElementById("filterPemeriksaan")

    const res = await fetch("/api/laboratorium/master/pemeriksaan/list")
    const json = await res.json()

    select.innerHTML = `<option value="">-- Pilih Pemeriksaan --</option>`

    json.data.forEach(row=>{
        select.innerHTML += `
        <option value="${row.lab_pemeriksaan_id}">
            ${row.nama}
        </option>`
    })

}

document.addEventListener("DOMContentLoaded", () => {

    loadPemeriksaan()

    document.getElementById("filterPemeriksaan")
    .addEventListener("change", async function(){

        const pemeriksaan_id = this.value
        const select = document.getElementById("filterDetail")

        if(!pemeriksaan_id) return

        const res = await fetch(`/api/laboratorium/master/parameter/${pemeriksaan_id}`)
        const json = await res.json()

        select.innerHTML = `<option value="">-- Pilih Parameter --</option>`

        json.data.forEach(row=>{
            select.innerHTML += `
            <option value="${row.lab_pemeriksaan_detail_id}">
                ${row.nama_detail}
            </option>`
        })

    })

    document.getElementById("filterDetail")
    .addEventListener("change", loadRujukan)

})

document.getElementById("filterDetail")
.addEventListener("change", loadRujukan)

async function loadRujukan(){

    const detail_id = document.getElementById("filterDetail").value
    const tbody = document.getElementById("tbodyNilaiRujukan")

    if(!detail_id) return

    tbody.innerHTML = `
    <tr>
        <td colspan="7" style="text-align:center">
            Memuat...
        </td>
    </tr>
    `

    const res = await fetch(`/api/laboratorium/master/rujukan/${detail_id}`)
    const json = await res.json()

    tbody.innerHTML = ""

    if(!json.data.length){
        tbody.innerHTML = `
        <tr>
            <td colspan="7" style="text-align:center">
                Belum ada nilai rujukan
            </td>
        </tr>`
        return
    }

    json.data.forEach((row,i)=>{

        tbody.innerHTML += `
        <tr>

            <td>${i+1}</td>
            <td>${document.getElementById("filterDetail").selectedOptions[0].text}</td>
            <td>${row.jenis_kelamin}</td>
            <td>${row.usia}</td>
            <td>${row.nilai_min}</td>
            <td>${row.nilai_max}</td>

            <td class="aksi-cell">
                <img src="/static/icons/hapus.png"
                     class="action-icon">
            </td>

        </tr>
        `
    })

}
async function loadTindakanLab(){

    const select = document.getElementById("tindakan_id")

    const res = await fetch(
        `/api/laboratorium/master/tindakan-lab?pemeriksaan_id=${editId || ""}`
    )

    const json = await res.json()

    select.innerHTML = `<option value="">-- Pilih Tindakan --</option>`

    json.data.forEach(row => {

        select.innerHTML += `
        <option value="${row.tindakan_id}">
            ${row.tindakan_nama}
        </option>`

    })


    // =========================================
    // EVENT CHANGE TINDAKAN (UNTUK CREATE)
    // =========================================
    select.onchange = async function(){

        const tindakan_id = this.value

        // jika edit mode jangan generate ulang
        if(editId) return

        if(!tindakan_id) return

        // reset container parameter
        document.getElementById("usia_container").innerHTML = ""

        try{

            const res = await fetch(
                `/api/laboratorium/master/tindakan-parameter/${tindakan_id}`
            )

            const json = await res.json()

            if(!json.success) return

            json.data.forEach(p => {

                const box = document.createElement("div")
                box.className = "detail-usia-box"

                // parameter baru belum punya id
                box.dataset.detailId = ""

                box.innerHTML = `
                    <div class="detail-usia-title">
                        ${p.kode} - ${p.nama} (${p.satuan})
                    </div>

                    <div class="detail-edit">
                        <input type="text" value="${p.kode}" class="edit-kode">
                        <input type="text" value="${p.nama}" class="edit-nama">
                        <select class="edit-satuan">
                            <option value="${p.satuan_id}">
                                ${p.satuan}
                            </option>
                        </select>
                    </div>

                    <div class="usia-checkbox"></div>
                `

                document
                    .getElementById("usia_container")
                    .appendChild(box)

                const usiaBox = box.querySelector(".usia-checkbox")

                // load checkbox usia
                loadUsiaCheckbox(usiaBox)

            })

        }catch(err){

            console.error("Gagal load parameter tindakan", err)

        }

    }

}

async function loadJenisPemeriksaan(){

    const select = document.getElementById("jenis_pemeriksaan")

    const res = await fetch("/api/laboratorium/master/jenis-pemeriksaan")
    const json = await res.json()

    select.innerHTML = `<option value="">-- Pilih Jenis Pemeriksaan --</option>`

    json.data.forEach(row => {

        select.innerHTML += `
        <option value="${row.lab_jenis_pemeriksaan_id}">
            ${row.nama_jenis}
        </option>
        `
    })

}

function toggleUsia(checkbox){

    const card = checkbox.closest(".usia-card")

    const inputs = card.querySelectorAll(".nilai-input")

    inputs.forEach(input=>{
        input.disabled = !checkbox.checked
    })

}
async function loadUsiaCheckbox(container){

    const res = await fetch("/api/laboratorium/master/usia/list")
    const json = await res.json()

    container.innerHTML = ""

    json.data.forEach(row => {

        if(!row.status) return

        container.innerHTML += `
        <div class="usia-card" data-usia-id="${row.lab_usia_id}">

            <label class="usia-title">
                <input type="checkbox"
                       class="usia-check"
                       onchange="toggleUsia(this)">
                ${row.nama}
            </label>

            <div class="gender-row">

                <div class="gender-header">
                    <span class="gender-label"></span>
                    <span class="header-col">Min</span>
                    <span class="header-col">Max</span>
                </div>

                <div class="gender-line">
                    <span class="gender-label">Laki-laki</span>

                    <input type="number"
                        placeholder="Min"
                        class="nilai-input"
                        disabled>

                    <input type="number"
                        placeholder="Max"
                        class="nilai-input"
                        disabled>

                </div>

                <div class="gender-line">
                    <span class="gender-label">Perempuan</span>

                    <input type="number"
                        placeholder="Min"
                        class="nilai-input"
                        disabled>

                    <input type="number"
                        placeholder="Max"
                        class="nilai-input"
                        disabled>

                </div>

            </div>

        </div>
        `
    })
}
function tambahDetail(){

    const kode = document.querySelector('input[placeholder="Kode"]').value.trim()
    const nama = document.querySelector('input[placeholder="Nama Detail"]').value.trim()

    const satuanSelect = document.querySelector('#detailContainer select')

    const satuan = satuanSelect.value
    const satuanText = satuanSelect.options[satuanSelect.selectedIndex].text

    if(!kode || !nama){
        alert("Kode dan Nama Detail wajib diisi")
        return
    }

    if(!satuan){
        alert("Satuan wajib dipilih")
        return
    }

    const box = document.createElement("div")
    box.className = "detail-usia-box"

    // parameter baru belum punya id
    box.dataset.detailId = ""

    box.innerHTML = `
        <div class="detail-usia-title">
            ${kode} - ${nama} (${satuanText})
        </div>

        <div class="detail-edit">
            <input type="text" value="${kode}" class="edit-kode">
            <input type="text" value="${nama}" class="edit-nama">
            <select class="edit-satuan">
                ${satuanSelect.innerHTML}
            </select>
        </div>

        <div class="usia-checkbox"></div>
    `

    const select = box.querySelector(".edit-satuan")
    select.value = satuan

    document
        .getElementById("usia_container")
        .appendChild(box)

    const usiaBox = box.querySelector(".usia-checkbox")

    loadUsiaCheckbox(usiaBox)

    // reset input form tambah
    document.querySelector('input[placeholder="Kode"]').value = ""
    document.querySelector('input[placeholder="Nama Detail"]').value = ""
    document.querySelector('input[placeholder="Kode"]').focus()
    satuanSelect.value = ""
}


async function loadSatuanHasil(){

    const select = document.querySelector('#detailContainer select')

    const res = await fetch("/api/laboratorium/master/satuan-hasil")
    const json = await res.json()

    select.innerHTML = `<option value="">-- Pilih Satuan --</option>`

    json.data.forEach(row => {

        select.innerHTML += `
        <option value="${row.lab_satuan_hasil_id}">
            ${row.simbol}
        </option>
        `

    })
}
async function editPemeriksaan(id){

    editId = id

    await openAddPemeriksaan(false)

    const res = await fetch(`/api/laboratorium/master/pemeriksaan/${id}`)
    const json = await res.json()

    if(!json.success){
        alert("Data tidak ditemukan")
        return
    }

    const data = json.data

    // =============================
    // HEADER PEMERIKSAAN
    // =============================
    document.getElementById("jenis_pemeriksaan").value =
        data.lab_jenis_pemeriksaan_id

    document.getElementById("nama_pemeriksaan").value =
        data.nama_pemeriksaan

    document.getElementById("tindakan_id").value =
        data.tindakan_id

    document.getElementById("status").value =
        data.status ? "true" : "false"

    // reset container
    document.getElementById("usia_container").innerHTML = ""

    // =============================
    // DETAIL PARAMETER
    // =============================
    for (const d of data.detail){

        const box = document.createElement("div")
        box.className = "detail-usia-box"
        box.dataset.detailId = d.lab_pemeriksaan_detail_id

        box.innerHTML = `
        <div class="detail-usia-title">
            ${d.kode} - ${d.nama_detail} (${d.satuan || ''})
        </div>

        <div class="detail-edit">
            <input type="text" value="${d.kode}" class="edit-kode">
            <input type="text" value="${d.nama_detail}" class="edit-nama">
            <select class="edit-satuan"></select>
        </div>

        <div class="usia-checkbox"></div>
        `

        document
            .getElementById("usia_container")
            .appendChild(box)

        // =============================
        // LOAD MASTER SATUAN
        // =============================
        const satuanSelect = box.querySelector(".edit-satuan")

        const resSatuan = await fetch("/api/laboratorium/master/satuan-hasil")
        const jsonSatuan = await resSatuan.json()

        satuanSelect.innerHTML = `<option value="">-- Pilih Satuan --</option>`

        jsonSatuan.data.forEach(s => {

            const selected = s.simbol === d.satuan ? "selected" : ""

            satuanSelect.innerHTML += `
                <option value="${s.lab_satuan_hasil_id}" ${selected}>
                    ${s.simbol}
                </option>
            `
        })

        // =============================
        // LOAD USIA
        // =============================
        const usiaBox = box.querySelector(".usia-checkbox")

        loadUsiaCheckbox(usiaBox).then(()=>{

            // =============================
            // ISI NILAI RUJUKAN
            // =============================
            d.rujukan.forEach(r => {

                const cards = usiaBox.querySelectorAll(".usia-card")

                cards.forEach(card => {

                    const title = card.querySelector(".usia-title").textContent.trim()

                    if(title.includes(r.nama_usia)){

                        const checkbox = card.querySelector(".usia-check")
                        checkbox.checked = true

                        toggleUsia(checkbox)

                        const genderLines = card.querySelectorAll(".gender-line")

                        const line =
                            r.jenis_kelamin === "Laki-laki"
                            ? genderLines[0]
                            : genderLines[1]

                        const inputs = line.querySelectorAll(".nilai-input")

                        inputs[0].value = r.nilai_min
                        inputs[1].value = r.nilai_max

                    }

                })

            })

        })

    }

}


function editDetail(btn){

    const box = btn.closest(".detail-usia-box")

    const label = box.querySelector(".detail-label")
    const edit = box.querySelector(".detail-edit")

    label.classList.toggle("hidden")
    edit.classList.toggle("hidden")

}