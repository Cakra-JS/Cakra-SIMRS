// ============================================
// GLOBAL
// ============================================
let currentRows = 0
let CONFIG_FARMASI = {
    ppn: 0
}
let activeIndex = {}
// ============================================
// INIT
// ============================================

document.addEventListener("DOMContentLoaded", async () => {

    await loadConfigFarmasi()

    loadPenjualan()

    const search = document.getElementById("filterSearch")
    if (search) {
        search.addEventListener("input", debounce(loadPenjualan, 500))
    }

})


// ============================================
// LOAD LIST
// ============================================

async function loadPenjualan(){

    const search = document.getElementById("filterSearch")?.value || ""

    const res = await fetch(`/api/apotek/penjualan-resep-bebas/list?search=${search}`,{
        credentials:"include"
    })
    const json = await res.json()

    if(!json.success){
        console.error("API ERROR:", json.message)
        return
    }
    
    const tbody = document.getElementById("tbodyPenjualanBebas")
    tbody.innerHTML = ""
    
    if(!json.data || json.data.length === 0){

        tbody.innerHTML = `
        <tr>
            <td colspan="7" style="text-align:center">Data kosong</td>
        </tr>`

        return
    }

    json.data.forEach((row,i)=>{

        tbody.innerHTML += `
        <tr>

        <td>${i+1}</td>
        <td>${row.tanggal}</td>
        <td>${row.no_penjualan}</td>
        <td>${row.pasien}</td>
        <td>${formatRupiah(row.total)}</td>
        <td>${row.user || '-'}</td>

        <td>

            <img src="${ICON_EDIT}" class="action-icon"
            onclick="editPenjualan(${row.id})">

            <img src="${ICON_DELETE}" class="action-icon"
            onclick="hapusPenjualan(${row.id})">

        </td>

        </tr>
        `

    })

}



// ============================================
// POPUP
// ============================================

function openPopupPenjualan(){

    const popup = document.getElementById("popupPenjualan")

    popup.classList.remove("hidden")

    document.getElementById("tbodyPenjualan").innerHTML = ""

    tambahBarisKosong()

    // set tanggal otomatis
    const tglInput = document.getElementById("tglPenjualan")
    if(tglInput){
        tglInput.value = getTanggalIndonesia()
    }

}


document.addEventListener("click", (e)=>{

    if(e.target.classList.contains("close-btn")){

        document.getElementById("popupPenjualan").classList.add("hidden")

    }

})

function handleObatEnter(e,id){

    if(e.key === "Enter"){

        e.preventDefault()

        const qtyInput = document.getElementById(`qty_${id}`)

        if(qtyInput){
            qtyInput.focus()
            qtyInput.select()
        }

    }

}
// ============================================
// TAMBAH BARIS
// ============================================

function tambahBarisKosong(){

    const tbody = document.getElementById("tbodyPenjualan")

    const id = ++currentRows

    const row = `
    <tr id="row_${id}">

    <td>
        <input type="text"
        class="obat-search"
        placeholder="Cari obat..."
        oninput="searchObat(this,${id})"
        onkeydown="handleAutocompleteKey(event,${id})">

        <div class="autocomplete-list" id="list_${id}"></div>
    </td>

    <td>
        <input type="number"
        value="1"
        onchange="hitungBaris(${id})"
        onkeydown="handleQtyEnter(event,${id})"
        id="qty_${id}">
    </td>

    <td id="stok_${id}">0</td>

    <td id="harga_satuan_${id}">0</td>

    <td id="harga_${id}">0</td>

    <td>
        <input type="number"
        value="0"
        id="diskon_persen_${id}"
        onchange="hitungBaris(${id})"
        onkeydown="handleDiskonEnter(event,${id})">
    </td>

    <td id="diskon_rp_${id}">0</td>

    <td>
        <input type="number"
        value="${CONFIG_FARMASI.ppn}"
        id="ppn_persen_${id}"
        onchange="hitungBaris(${id})"
        disabled>
    </td>

    <td id="ppn_rp_${id}">0</td>

    <td id="subtotal_${id}">0</td>

    <td>
        <button onclick="hapusBaris(${id})">X</button>
    </td>

    </tr>
    `

    tbody.insertAdjacentHTML("beforeend",row)

}
function handleDiskonEnter(e,id){

    if(e.key === "Enter"){

        e.preventDefault()

        tambahBarisKosong()

        const nextId = currentRows

        setTimeout(()=>{

            const input = document.querySelector(`#row_${nextId} .obat-search`)

            if(input){
                input.focus()
            }

        },50)

    }

}
function handleQtyEnter(e,id){

    if(e.key === "Enter"){

        e.preventDefault()
        e.stopPropagation()

        const qtyInput = document.getElementById(`qty_${id}`)
        const stok = parseFloat(document.getElementById(`stok_${id}`).innerText) || 0
        const qty = parseFloat(qtyInput.value) || 0

        if(qty > stok){

            Swal.fire({
                icon: "warning",
                title: "Stok tidak cukup",
                text: `Stok tersedia hanya ${stok}`,
                confirmButtonText: "OK",
                allowOutsideClick:false,
                allowEnterKey:true,
                didOpen: () => {
                    const btn = Swal.getConfirmButton()
                    if(btn){
                        btn.focus()
                    }
                }
            }).then(()=>{
            
                qtyInput.value = stok
                qtyInput.focus()
                qtyInput.select()
            
                hitungBaris(id)
            })
            return
        }

        // jika stok aman → lanjut ke diskon
        const diskonInput = document.getElementById(`diskon_persen_${id}`)

        if(diskonInput){
            diskonInput.focus()
            diskonInput.select()
        }

    }

}

// ============================================
// HAPUS BARIS
// ============================================

function hapusBaris(id){

    document.getElementById(`row_${id}`).remove()

    hitungGrandTotal()

}


// ============================================
// SEARCH OBAT
// ============================================

async function searchObat(input,id){

    const keyword = input.value.trim()

    if(keyword.length < 2){
        document.getElementById(`list_${id}`).innerHTML = ""
        return
    }

    const res = await fetch(
    `/api/apotek/penjualan-resep-bebas/obat/search?q=${encodeURIComponent(keyword)}`,{
        credentials:"include"
    })

    const data = await res.json()

    const list = document.getElementById(`list_${id}`)
    list.innerHTML = ""

    activeIndex[id] = -1

    data.forEach((obat,index)=>{

        const div = document.createElement("div")

        div.className = "autocomplete-item"

        div.innerText = `${obat.nama} (stok:${obat.stok})`

        div.dataset.index = index

        div.onclick = ()=> pilihObatDanFokusQty(id,obat)

        list.appendChild(div)

    })

}

function pilihObatDanFokusQty(rowId,obat){

    const duplicateRow = cekObatDuplikat(obat.id, rowId)

    if(duplicateRow){

        Swal.fire({
            icon:"warning",
            title:"Obat sudah ada",
            text:"Obat ini sudah diinput pada baris lain",
            confirmButtonText:"OK",
            allowOutsideClick:false,
            didOpen:()=>{
                Swal.getConfirmButton().focus()
            }
        }).then(()=>{

            const input = document.querySelector(`#row_${rowId} .obat-search`)
            input.value = ""
            input.focus()

        })

        return
    }

    // lanjut normal jika tidak duplikat
    document.querySelector(`#row_${rowId} .obat-search`).value = obat.nama

    document.getElementById(`stok_${rowId}`).innerText = obat.stok

    document.getElementById(`row_${rowId}`).dataset.obatId = obat.id

    document.getElementById(`list_${rowId}`).innerHTML = ""

    const qtyInput = document.getElementById(`qty_${rowId}`)

    if(qtyInput){
        qtyInput.focus()
        qtyInput.select()
    }

    hitungBaris(rowId)
}
// ============================================
// HITUNG BARIS
// ============================================

async function hitungBaris(id){

    const row = document.getElementById(`row_${id}`)

    const obat_id = row.dataset.obatId
    if(!obat_id) return

    const qtyInput = document.getElementById(`qty_${id}`)
    let qty = parseFloat(qtyInput.value) || 0
    const stok = parseFloat(document.getElementById(`stok_${id}`).innerText) || 0

    if(qty > stok){

        Swal.fire({
            icon: "warning",
            title: "Stok tidak cukup",
            text: `Stok tersedia hanya ${stok}`,
            confirmButtonText: "OK"
        }).then(()=>{

            qtyInput.value = stok
            qtyInput.focus()
            qtyInput.select()

            hitungBaris(id)
        })

        return
    }

    if(qty <= 0) return

    const diskonPersen = parseFloat(document.getElementById(`diskon_persen_${id}`).value) || 0
    const ppnPersen = parseFloat(document.getElementById(`ppn_persen_${id}`).value) || 0


    // ==========================
    // HITUNG FIFO KE API
    // ==========================
    const res = await fetch(`/api/apotek/eresep/hitung-harga`,{
        method:"POST",
        credentials:"include",
        headers:{ "Content-Type":"application/json" },
        body:JSON.stringify({
            obat_id,
            ruangan_id:4,
            qty
        })
    })

    const json = await res.json()

    if(!json.success) return


    // ==========================
    // DATA DARI API
    // ==========================
    const hargaTotal = parseFloat(json.harga) || 0
    document.getElementById(`ppn_persen_${id}`).value = json.ppn_persen || CONFIG_FARMASI.ppn
    const hargaSatuan = qty > 0 ? hargaTotal / qty : 0


    // ==========================
    // HITUNG DISKON
    // ==========================
    const diskonRp = hargaTotal * (diskonPersen / 100)

    const dpp = hargaTotal - diskonRp


    // ==========================
    // HITUNG PPN (pakai dari API seperti eResep)
    // ==========================
    const ppnRp = parseFloat(json.ppn_rp) || 0

    // ==========================
    // SUBTOTAL
    // ==========================
    const subtotal = parseFloat(json.subtotal) || 0


    // ==========================
    // UPDATE UI
    // ==========================
    document.getElementById(`harga_satuan_${id}`).innerText = formatRupiah(hargaSatuan)

    document.getElementById(`harga_${id}`).innerText = formatRupiah(hargaTotal)

    document.getElementById(`diskon_rp_${id}`).innerText = formatRupiah(diskonRp)

    document.getElementById(`ppn_rp_${id}`).innerText = formatRupiah(ppnRp)

    document.getElementById(`subtotal_${id}`).innerText = formatRupiah(subtotal)


    // ==========================
    // SIMPAN KE DATASET
    // ==========================
    row.dataset.harga_satuan = hargaSatuan
    row.dataset.harga = hargaTotal
    row.dataset.diskon_rp = diskonRp
    row.dataset.ppn_rp = ppnRp
    row.dataset.subtotal = subtotal


    // ==========================
    // UPDATE GRAND TOTAL
    // ==========================
    hitungGrandTotal()
}


// ============================================
// GRAND TOTAL
// ============================================

function hitungGrandTotal(){

    let totalHarga = 0
    let totalDiskon = 0
    let totalPPN = 0
    let grandTotal = 0

    document.querySelectorAll("#tbodyPenjualan tr").forEach(row=>{

        const harga = parseFloat(row.dataset.harga || 0)
        const diskon = parseFloat(row.dataset.diskon_rp || 0)
        const ppn = parseFloat(row.dataset.ppn_rp || 0)
        const subtotal = parseFloat(row.dataset.subtotal || 0)

        totalHarga += harga
        totalDiskon += diskon
        totalPPN += ppn
        grandTotal += subtotal

    })


    document.getElementById("totalSubtotal").innerText = formatRupiah(totalHarga)

    document.getElementById("totalDiskon").innerText = formatRupiah(totalDiskon)

    document.getElementById("totalPPN").innerText = formatRupiah(totalPPN)

    document.getElementById("grandTotal").innerText = formatRupiah(grandTotal)

}


// ============================================
// SIMPAN
// ============================================

async function handleSimpan(){

    try{

        const items = []

        document.querySelectorAll("#tbodyPenjualan tr").forEach(r=>{

            if(!r.dataset.obatId) return

            items.push({

                obat_id: parseInt(r.dataset.obatId),

                qty: parseFloat(
                    document.getElementById(`qty_${r.id.split("_")[1]}`).value
                ) || 0,

                harga_satuan: parseFloat(r.dataset.harga_satuan) || 0,
                harga: parseFloat(r.dataset.harga) || 0,

                diskon_persen: parseFloat(
                    document.getElementById(`diskon_persen_${r.id.split("_")[1]}`).value
                ) || 0,

                diskon_rp: parseFloat(r.dataset.diskon_rp) || 0,

                ppn_persen: parseFloat(
                    document.getElementById(`ppn_persen_${r.id.split("_")[1]}`).value
                ) || 0,

                ppn_rp: parseFloat(r.dataset.ppn_rp) || 0,

                subtotal: parseFloat(r.dataset.subtotal) || 0

            })

        })

        if(items.length === 0){
            Swal.fire("Error","Belum ada obat dipilih","warning")
            return
        }

        const payload = {

            tanggal_penjualan: document.getElementById("tglPenjualan").value,
            pasien_nama: document.getElementById("pj_pasien_nama").value,
            keterangan: document.getElementById("pj_keterangan").value,
            detail: items

        }

        const res = await fetch(`/api/apotek/penjualan-resep-bebas/simpan`,{
            method:"POST",
            credentials:"include",
            headers:{ "Content-Type":"application/json" },
            body:JSON.stringify(payload)
        })

        if(!res.ok){
            throw new Error("Server error " + res.status)
        }

        const json = await res.json()

        if(json.success){

            Swal.fire("Berhasil","Penjualan disimpan","success")

            document.getElementById("popupPenjualan").classList.add("hidden")

            loadPenjualan()

        }else{

            Swal.fire("Error",json.message || "Gagal simpan","error")

        }

    }catch(err){

        console.error(err)

        Swal.fire("Error","Terjadi kesalahan saat menyimpan","error")

    }

}


// ============================================
// DELETE
// ============================================

function hapusPenjualan(id){

    Swal.fire({
        title:"Hapus transaksi?",
        icon:"warning",
        showCancelButton:true
    }).then(async result=>{

        if(!result.isConfirmed) return

        await fetch(`/api/apotek/penjualan-resep-bebas/delete/${id}`,{
            method:"DELETE",
            credentials:"include"
        })

        loadPenjualan()

    })

}



// ============================================
// UTIL
// ============================================

function formatRupiah(num){

    return new Intl.NumberFormat('id-ID',{
        style:'currency',
        currency:'IDR'
    }).format(num)

}

function debounce(func,wait){

    let timeout

    return function(...args){

        clearTimeout(timeout)

        timeout = setTimeout(()=>func.apply(this,args),wait)

    }

}

async function loadConfigFarmasi(){

    const res = await fetch("/api/apotek/penjualan-resep-bebas/config",{
        credentials:"include"
    })
    const json = await res.json()

    if(json.success){
        CONFIG_FARMASI.ppn = json.ppn_persen
    }

}

function handleAutocompleteKey(e,id){

    const list = document.getElementById(`list_${id}`)
    const items = list.querySelectorAll(".autocomplete-item")

    if(!items.length) return

    if(e.key === "ArrowDown"){

        e.preventDefault()

        activeIndex[id]++

        if(activeIndex[id] >= items.length){
            activeIndex[id] = 0
        }

        updateActive(items,id)

    }

    if(e.key === "ArrowUp"){

        e.preventDefault()

        activeIndex[id]--

        if(activeIndex[id] < 0){
            activeIndex[id] = items.length-1
        }

        updateActive(items,id)

    }

    if(e.key === "Enter"){

        e.preventDefault()

        const index = activeIndex[id]

        if(index >= 0){

            const text = items[index].innerText
            items[index].click()

        }

    }

}

function updateActive(items,id){

    items.forEach(i=>i.classList.remove("active"))

    const item = items[activeIndex[id]]

    if(item){
        item.classList.add("active")
        item.scrollIntoView({block:"nearest"})
    }

}

function cekObatDuplikat(obatId, currentRowId){

    const rows = document.querySelectorAll("#tbodyPenjualan tr")

    for(const row of rows){

        const rowId = parseInt(row.id.replace("row_",""))

        if(rowId === currentRowId) continue

        if(row.dataset.obatId == obatId){

            // highlight baris lama
            row.style.outline = "3px solid #22c55e"
            row.style.background = "#ecfdf5"

            setTimeout(()=>{
                row.style.outline = ""
                row.style.background = ""
            },3000)

            return rowId
        }
    }

    return null
}

function getTanggalIndonesia(){

    const now = new Date()

    // paksa timezone Indonesia
    const jakarta = new Date(
        now.toLocaleString("en-US",{ timeZone:"Asia/Jakarta" })
    )

    const year = jakarta.getFullYear()
    const month = String(jakarta.getMonth()+1).padStart(2,'0')
    const day = String(jakarta.getDate()).padStart(2,'0')
    const hour = String(jakarta.getHours()).padStart(2,'0')
    const minute = String(jakarta.getMinutes()).padStart(2,'0')

    return `${year}-${month}-${day}T${hour}:${minute}`
}