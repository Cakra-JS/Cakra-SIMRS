let blockEnter=false

document.addEventListener("DOMContentLoaded",()=>{

    setFilterTanggalHariIni()

    loadRuangan()
    loadTransaksi()

    document
    .getElementById("btnTambahObat")
    .addEventListener("click",openModal)

    document
    .getElementById("btnLoad")
    .addEventListener("click",loadTransaksi)

    document
    .getElementById("btnSimpan")
    .addEventListener("click",simpan)

})

function openModal(){

    const modal   = document.getElementById("modalPemakaian")
    const ruangan = document.getElementById("ruanganId")
    const tbody   = document.getElementById("tableObatModal")

    modal.classList.add("show")

    ruangan.disabled = false

    setTanggalSekarang()

    tbody.innerHTML = ""

    tambahBarisObat()

}

function closeModal(){

document.getElementById("modalPemakaian").classList.remove("show")

}



async function loadRuangan(){

const res=await fetch("/api/gudang_farmasi/mutasi_obat/ruangan")

const data=await res.json()

const selectFilter=document.getElementById("filterRuangan")
const selectModal=document.getElementById("ruanganId")

selectFilter.innerHTML=`<option value="">Semua Ruangan</option>`
selectModal.innerHTML=`<option value="">Pilih Ruangan</option>`

data.forEach(r=>{

const opt1=document.createElement("option")
opt1.value=r.id
opt1.textContent=r.text

const opt2=document.createElement("option")
opt2.value=r.id
opt2.textContent=r.text

if(r.id==DEFAULT_RUANGAN_ID){
opt2.selected=true
}

selectFilter.appendChild(opt1)
selectModal.appendChild(opt2)

})

}



async function loadTransaksi(){

const tbody=document.getElementById("tablePemakaian")

tbody.innerHTML=""

const res=await fetch("/api/gudang_farmasi/pemusnahan_obat")

const data=await res.json()

if(data.length===0){

tbody.innerHTML=`
<tr>
<td colspan="6" style="text-align:center">
Tidak ada data
</td>
</tr>
`

return

}

data.forEach((row,i)=>{

const tr=document.createElement("tr")

tr.innerHTML=`
<td>${i+1}</td>
<td>${row.tanggal_pemusnahan}</td>
<td>${row.nomor_pemusnahan}</td>
<td>${row.ruangan_nama}</td>
<td>${row.username}</td>
<td style="text-align:center">
<button onclick="lihatDetail(${row.obat_pemusnahan_id})">
🔍
</button>
</td>
`

tbody.appendChild(tr)

})

}


function tambahBarisObat(){

const tbody=document.getElementById("tableObatModal")

const tr=document.createElement("tr")

tr.innerHTML=`

<td>
<input type="text" class="kode_obat">
</td>

<td style="position:relative">
<input type="text"
class="nama_obat"
autocomplete="off">

<div class="autocomplete-list"></div>
</td>

<td>
<input type="text"
class="batch"
placeholder="No Batch"
readonly>
</td>

<td>
<input type="text"
class="exp_date"
readonly>
</td>

<td>
<input type="text"
class="stok"
readonly>
</td>

<td>
<input type="number"
class="qty"
min="1">
</td>

<td>
<input type="number"
class="selisih"
readonly>
</td>

<td>
<input type="text"
class="alasan"
placeholder="Alasan pemusnahan">
</td>

<td style="text-align:center">
<button onclick="hapusBaris(this)">X</button>
</td>

`

tbody.appendChild(tr)

setupAutocomplete(tr)
setupQtyValidation(tr)
}

function setupQtyValidation(tr){

    const qtyInput    = tr.querySelector(".qty")
    const stokInput   = tr.querySelector(".stok")
    const fisikInput  = tr.querySelector(".selisih")
    const alasanInput = tr.querySelector(".alasan")

    qtyInput.addEventListener("input", function(){

        const stok = parseFloat(stokInput.value) || 0
        let qty    = parseFloat(this.value) || 0

        if(qty > stok){

            Swal.fire({
                icon:"warning",
                title:"Qty melebihi stok",
                text:"Qty pemusnahan tidak boleh lebih besar dari stok sistem."
            })

            qty = stok
            this.value = stok
        }

        const stokFisik = stok - qty
        fisikInput.value = stokFisik

    })


    // ENTER di QTY → pindah ke ALASAN
    qtyInput.addEventListener("keydown", function(e){

        if(e.key === "Enter"){

            e.preventDefault()

            alasanInput.focus()

        }

    })


    // ENTER di ALASAN → tambah baris baru
    alasanInput.addEventListener("keydown", function(e){

        if(e.key === "Enter"){

            e.preventDefault()

            tambahBarisObat()

            const rows = document.querySelectorAll("#tableObatModal tr")
            const lastRow = rows[rows.length - 1]

            const namaInput = lastRow.querySelector(".nama_obat")

            namaInput.focus()

        }

    })

}

function hapusBaris(btn){

btn.closest("tr").remove()

}

function setupAutocomplete(tr) {

    const namaInput  = tr.querySelector(".nama_obat");
    const kodeInput  = tr.querySelector(".kode_obat");
    const batchInput = tr.querySelector(".batch");
    const expInput   = tr.querySelector(".exp_date");
    const stokInput  = tr.querySelector(".stok");
    const qtyInput   = tr.querySelector(".qty");

    const list = tr.querySelector(".autocomplete-list");

    let currentIndex = -1;

    namaInput.addEventListener("input", async function () {

        const q = this.value;
        const ruanganId = document.getElementById("ruanganId").value;

        if (q.length < 2) {
            list.innerHTML = "";
            return;
        }

        if (!ruanganId) {
            alert("Pilih ruangan terlebih dahulu");
            return;
        }

        const res = await fetch(
            `/api/gudang_farmasi/pemusnahan_obat/search_obat?q=${q}&ruangan_id=${ruanganId}`
        );

        const data = await res.json();

        list.innerHTML = "";
        currentIndex = -1;

        data.forEach((o, index) => {

            const item = document.createElement("div");
            item.className = "autocomplete-item";

            item.innerHTML = `
                <div style="font-weight:600">
                    ${o.kode} - ${o.nama}
                </div>
                <div style="font-size:12px;color:#666">
                    Batch: ${o.nomor_batch} |
                    Exp: ${formatTanggalIndonesia(o.exp_date)} |
                    Stok: ${o.stok}
                </div>
            `;

            item.onclick = () => {

                if (batchSudahAda(o.batch_id)) {

                    Swal.fire({
                        icon: "warning",
                        title: "Batch sudah dipilih",
                        text: "Obat dengan nomor batch ini sudah ada di daftar pemusnahan.",
                        confirmButtonText: "OK",
                        customClass: {
                            popup: "swal-top"
                        }
                    });

                    highlightBatchRow(o.batch_id);
                
                    return;
                }
            
                namaInput.value = o.nama;
                kodeInput.value = o.kode;
            
                kodeInput.dataset.id = o.id;
                kodeInput.dataset.batch_id = o.batch_id;
            
                batchInput.value = o.nomor_batch;
                expInput.value   = formatTanggalIndonesia(o.exp_date);
                stokInput.value  = o.stok;
            
                list.innerHTML = "";
                currentIndex = -1;
            
                qtyInput.focus();
            };

            list.appendChild(item);

        });

    });

    // ===== KEYBOARD NAVIGATION =====

    namaInput.addEventListener("keydown", function (e) {

        const items = list.querySelectorAll(".autocomplete-item");

        if (items.length === 0) return;

        // Arrow Down
        if (e.key === "ArrowDown") {

            e.preventDefault();
            currentIndex++;

            if (currentIndex >= items.length) {
                currentIndex = 0;
            }

            highlightItem(items);
        }

        // Arrow Up
        else if (e.key === "ArrowUp") {

            e.preventDefault();
            currentIndex--;

            if (currentIndex < 0) {
                currentIndex = items.length - 1;
            }

            highlightItem(items);
        }

        // Enter
        else if (e.key === "Enter") {

            if (currentIndex > -1) {
                e.preventDefault();
                items[currentIndex].click();
            }

        }

    });

function highlightItem(items) {

        items.forEach(i => i.classList.remove("active"));

        if (items[currentIndex]) {
            items[currentIndex].classList.add("active");
        }

    }

}

async function simpan(){

    const tanggal   = document.getElementById("tanggalPemusnahan").value
    const ruanganId = document.getElementById("ruanganId").value
    const alasan    = document.getElementById("alasanPemusnahan").value

    const rows = document.querySelectorAll("#tableObatModal tr")
    const detail = []

    rows.forEach(row => {

        const kodeInput   = row.querySelector(".kode_obat")
        const qtyInput    = row.querySelector(".qty")
        const stokInput   = row.querySelector(".stok")
        const sisaInput   = row.querySelector(".selisih")
        const alasanInput = row.querySelector(".alasan")

        if(!kodeInput || !kodeInput.dataset.id) return

        const obatId  = kodeInput.dataset.id
        const batchId = kodeInput.dataset.batch_id
        const qty          = parseFloat(qtyInput.value) || 0
        const stokSebelum  = parseFloat(stokInput.value) || 0
        const stokSesudah  = parseFloat(sisaInput.value) || 0
        const alasanDetail = alasanInput.value || ""

        if(qty <= 0) return

        detail.push({
            obat_id: obatId,
            batch_id: batchId,
            qty: qty,
            stok_sebelum: stokSebelum,
            stok_sesudah: stokSesudah,
            alasan_detail: alasanDetail
        })

    })

    if(detail.length === 0){

        Swal.fire({
            icon: "warning",
            title: "Data obat belum diisi"
        })

        return
    }

    const payload = {

        tanggal_pemusnahan: tanggal,
        ruangan_id: ruanganId,
        users_id: USER_ID,
        alasan_pemusnahan: alasan,
        detail: detail

    }

    try{

        const res = await fetch("/api/gudang_farmasi/pemusnahan_obat/save",{

            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify(payload)

        })

        const result = await res.json()

        if(result.success){

            await Swal.fire({
                icon: "success",
                title: "Berhasil disimpan"
            })

            closeModal()
            loadTransaksi()

        }else{

            Swal.fire({
                icon: "error",
                title: "Gagal menyimpan",
                text: result.message || "Terjadi kesalahan"
            })

        }

    }catch(err){

        Swal.fire({
            icon: "error",
            title: "Error",
            text: err.message
        })

    }

}



async function lihatDetail(id){

const res=await fetch(`/api/gudang_farmasi/pemusnahan_obat/detail/${id}`)

const data=await res.json()

let html=`<table style="width:100%">`

data.forEach(d=>{

html+=`
<tr>
<td>${d.kode_obat}</td>
<td>${d.nama_obat}</td>
<td>${d.qty_musnah}</td>
</tr>
`

})

html+=`</table>`

Swal.fire({

title:"Detail Pemusnahan",

html:html,

width:800

})

}

function formatTanggalIndonesia(dateString){

    if(!dateString) return ""

    const date = new Date(dateString)

    const options = {
        day: "2-digit",
        month: "long",
        year: "numeric"
    }

    return date.toLocaleDateString("id-ID", options)
}

function batchSudahAda(batchId) {

    const rows = document.querySelectorAll("#tableObatModal tr");

    for (const r of rows) {

        const kodeInput = r.querySelector(".kode_obat");

        if (!kodeInput) continue;

        const existingBatch = kodeInput.dataset.batch_id;

        if (existingBatch && existingBatch == batchId) {
            return true;
        }

    }

    return false;

}

function highlightBatchRow(batchId) {

    const rows = document.querySelectorAll("#tableObatModal tr");

    rows.forEach(row => {

        const kodeInput = row.querySelector(".kode_obat");

        if (!kodeInput) return;

        if (kodeInput.dataset.batch_id == batchId) {

            row.classList.add("row-highlight");

            setTimeout(() => {
                row.classList.remove("row-highlight");
            }, 2000);

            row.scrollIntoView({
                behavior: "smooth",
                block: "center"
            });

        }

    });

}


function setTanggalSekarang(){

    const now = new Date()

    // tanggal
    const year  = now.getFullYear()
    const month = String(now.getMonth() + 1).padStart(2, '0')
    const day   = String(now.getDate()).padStart(2, '0')

    // waktu
    const hour = String(now.getHours()).padStart(2, '0')
    const min  = String(now.getMinutes()).padStart(2, '0')

    const datetime =
        year + "-" +
        month + "-" +
        day + "T" +
        hour + ":" +
        min

    document.getElementById("tanggalPemusnahan").value = datetime

}

function setFilterTanggalHariIni(){

    const today = new Date()

    const year  = today.getFullYear()
    const month = String(today.getMonth() + 1).padStart(2,'0')
    const day   = String(today.getDate()).padStart(2,'0')

    const tanggal = `${year}-${month}-${day}`

    document.getElementById("filterStart").value = tanggal
    document.getElementById("filterEnd").value   = tanggal

}