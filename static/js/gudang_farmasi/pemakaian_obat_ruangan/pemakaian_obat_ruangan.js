let blockEnter = false;
function setDefaultTanggal(){

    const input = document.getElementById("tanggalPemakaian");

    const now = new Date();

    // ubah ke WIB (UTC+7)
    const wib = new Date(now.getTime() + (7 * 60 * 60 * 1000));

    const year = wib.getUTCFullYear();
    const month = String(wib.getUTCMonth() + 1).padStart(2,'0');
    const day = String(wib.getUTCDate()).padStart(2,'0');

    const hour = String(wib.getUTCHours()).padStart(2,'0');
    const minute = String(wib.getUTCMinutes()).padStart(2,'0');

    input.value = `${year}-${month}-${day}T${hour}:${minute}`;

}

document.addEventListener("DOMContentLoaded", () => {

    setDefaultFilterTanggal();   // ⭐ default filter hari ini

    loadRuangan();
    loadTransaksi();
    setDefaultTanggal();

    document
        .getElementById("btnTambahObat")
        .addEventListener("click", openModal);

    document
        .getElementById("btnSimpan")
        .addEventListener("click", simpanTransaksi);

    document
        .getElementById("btnLoad")
        .addEventListener("click", loadTransaksi);

});


/* =====================================
MODAL
===================================== */
function openModal() {

    document.getElementById("modalPemakaian").classList.add("show");

    // aktifkan kembali ruangan
    document.getElementById("ruanganId").disabled = false;

    const tbody = document.getElementById("tableObatModal");
    tbody.innerHTML = "";

    tambahBarisObat();
}

function closeModal() {

    document.getElementById("modalPemakaian").classList.remove("show");

}


/* =====================================
LOAD RUANGAN
===================================== */

function loadRuangan() {

    fetch("/api/gudang_farmasi/mutasi_obat/ruangan")
        .then(res => res.json())
        .then(data => {

            const selectFilter = document.getElementById("filterRuangan");
            const selectModal = document.getElementById("ruanganId");

            selectFilter.innerHTML = `<option value="">Semua Ruangan</option>`;
            selectModal.innerHTML = `<option value="">Pilih Ruangan</option>`;

            data.forEach(r => {

                const opt1 = document.createElement("option");
                opt1.value = r.id;
                opt1.textContent = r.text;

                const opt2 = document.createElement("option");
                opt2.value = r.id;
                opt2.textContent = r.text;

                // ⭐ set default ruangan dari backend
                if (r.id == DEFAULT_RUANGAN_ID) {
                    opt2.selected = true;
                }

                selectFilter.appendChild(opt1);
                selectModal.appendChild(opt2);

            });

        });

}


/* =====================================
LOAD LIST TRANSAKSI
===================================== */

async function loadTransaksi() {

    const startDate = document.getElementById("filterStart").value;
    const endDate = document.getElementById("filterEnd").value;
    const ruanganId = document.getElementById("filterRuangan").value;

    const tbody = document.getElementById("tablePemakaian");
    tbody.innerHTML = "";

    const params = new URLSearchParams({
        start_date: startDate,
        end_date: endDate,
        ruangan_id: ruanganId
    });

    const url = "/api/gudang_farmasi/pemakaian_obat_ruangan?" + params;

    try {

        const res = await fetch(url);
        const data = await res.json();

        if (data.length === 0) {

            tbody.innerHTML = `
                <tr>
                    <td colspan="6" style="text-align:center">
                        Tidak ada data
                    </td>
                </tr>
            `;
            return;
        }

        data.forEach((row, i) => {

            const tr = document.createElement("tr");

            tr.innerHTML = `
                <td>${i + 1}</td>
                <td>${formatTanggal(row.tanggal_pemakaian)}</td>
                <td>${row.ruangan_nama}</td>
                <td>${row.keterangan}</td>
                <td>${row.username}</td>
                <td style="text-align:center">
                    <button onclick="lihatDetail(${row.obat_pemakaian_ruangan_id})">
                        🔍
                    </button>
                </td>
                `;
            tbody.appendChild(tr);

        });

    } catch (err) {

        console.error(err);

    }

}

function formatTanggal(datetime){

    const d = new Date(datetime);

    const bulan = [
        "Jan","Feb","Mar","Apr","Mei","Jun",
        "Jul","Agu","Sep","Okt","Nov","Des"
    ];

    const day = String(d.getDate()).padStart(2,'0');
    const month = bulan[d.getMonth()];
    const year = d.getFullYear();

    const hour = String(d.getHours()).padStart(2,'0');
    const minute = String(d.getMinutes()).padStart(2,'0');

    return `${day} ${month} ${year} ${hour}:${minute}`;

}

function cekObatDuplikat(obatId){

    const rows = document.querySelectorAll("#tableObatModal tr");

    for(let r of rows){

        const kodeInput = r.querySelector(".kode_obat");

        if(kodeInput.dataset.id == obatId){
            return r;
        }

    }

    return null;
}

function setupAutocomplete(tr) {

    const namaInput = tr.querySelector(".nama_obat");
    const kodeInput = tr.querySelector(".kode_obat");
    const list = tr.querySelector(".autocomplete-list");
    const stokInput = tr.querySelector(".stok");
    const qtyInput = tr.querySelector(".qty");

    let selectedIndex = -1;
    let items = [];

    namaInput.addEventListener("input", async function () {

        const q = this.value;

        if (q.length < 2) {
            list.innerHTML = "";
            return;
        }

        const res = await fetch(
            "/api/gudang_farmasi/pemakaian_obat_ruangan/search_obat?q=" + q
        );

        const data = await res.json();

        list.innerHTML = "";
        items = [];
        selectedIndex = -1;

        data.forEach((o, i) => {

            const item = document.createElement("div");
            item.className = "autocomplete-item";
            item.textContent = `${o.kode} - ${o.nama}`;

            item.onclick = () => pilihObat(o);

            list.appendChild(item);
            items.push(item);

        });

    });

    namaInput.addEventListener("keydown", function(e){

        if(items.length === 0) return;

        if(e.key === "ArrowDown"){
            e.preventDefault();
            selectedIndex++;
            if(selectedIndex >= items.length) selectedIndex = 0;
            highlight();
        }

        if(e.key === "ArrowUp"){
            e.preventDefault();
            selectedIndex--;
            if(selectedIndex < 0) selectedIndex = items.length-1;
            highlight();
        }

        if(e.key === "Enter"){
            e.preventDefault();
            e.stopPropagation();

            if(selectedIndex >= 0){
                items[selectedIndex].click();
            }
        
            return false;
        }

    });

    function highlight(){

        items.forEach(i=>i.style.background="");

        if(selectedIndex >= 0){

            const item = items[selectedIndex];

            item.style.background = "#e8f2ff";

            // auto scroll supaya item terlihat
            item.scrollIntoView({
                block: "nearest"
            });

        }

    }

    async function pilihObat(o){

        // cek apakah obat sudah ada
        const existingRow = cekObatDuplikat(o.id);

        if(existingRow){
            blockEnter = true;

            await Swal.fire({
                icon: "warning",
                title: "Obat Sudah Dipilih",
                text: "Obat ini sudah ada di daftar",
                confirmButtonText: "OK"
            });

            blockEnter = false;

            // highlight baris obat
            existingRow.style.background = "#d4edda";

            setTimeout(()=>{
                existingRow.style.background = "";
            },2000);

            // fokus ke qty obat yg sudah ada
            const qtyExist = existingRow.querySelector(".qty");

            if(qtyExist){
                qtyExist.focus();
                qtyExist.select();
            }

            list.innerHTML = "";
            namaInput.value = "";

            return;
        }

        // isi data obat
        namaInput.value = o.nama;
        kodeInput.value = o.kode;
        kodeInput.dataset.id = o.id;

        list.innerHTML = "";

        const ruanganSelect = document.getElementById("ruanganId");
        const ruanganId = ruanganSelect.value;

        const stokRes = await fetch(
            `/api/gudang_farmasi/pemakaian_obat_ruangan/stok?obat_id=${o.id}&ruangan_id=${ruanganId}`
        );

        const stokData = await stokRes.json();

        stokInput.value = stokData.stok;

        // disable ruangan
        ruanganSelect.disabled = true;

        // fokus ke qty
        qtyInput.focus();
        qtyInput.select();
    }

    qtyInput.addEventListener("change", function(){

        const stok = parseFloat(stokInput.value) || 0;
        let qty = parseFloat(qtyInput.value) || 0;
        
        if(qty > stok){

            e.stopImmediatePropagation();
            blockEnter = true;

            Swal.fire({
                icon: "warning",
                title: "Qty Melebihi Stok",
                text: "Qty tidak boleh melebihi stok (" + stok + ")",
                confirmButtonText: "OK"
            }).then(() => {
            
                qtyInput.value = stok;
                qtyInput.focus();
                qtyInput.select();
            
                blockEnter = false;
            
            });
        
            return;
        }
    
    });

    qtyInput.addEventListener("keyup", function(e){
        if(blockEnter){
            e.preventDefault();
            e.stopImmediatePropagation();
            return;
        }

        if(e.key === "Enter"){

            e.preventDefault();

            const stok = parseFloat(stokInput.value) || 0;
            let qty = parseFloat(qtyInput.value) || 0;

            // validasi langsung sebelum tambah baris
            if(qty > stok){

                blockEnter = true;

                Swal.fire({
                    icon: "warning",
                    title: "Qty Melebihi Stok",
                    text: "Qty tidak boleh melebihi stok (" + stok + ")",
                    confirmButtonText: "OK"
                }).then(() => {
                
                    qtyInput.value = stok;
                    qtyInput.focus();
                    qtyInput.select();
                
                    blockEnter = false;
                
                });
            
                return false;
            }

            if(qty <= 0){
                qtyInput.focus();
                return;
            }

            // valid → tambah baris
            tambahBarisObat();

            const rows = document.querySelectorAll("#tableObatModal tr");
            const lastRow = rows[rows.length - 1];

            const namaInputBaru = lastRow.querySelector(".nama_obat");

            if(namaInputBaru){
                namaInputBaru.focus();
            }
            

        }

    });

}
/* =====================================
TAMBAH BARIS OBAT
===================================== */
function tambahBarisObat() {

    const tbody = document.getElementById("tableObatModal");

    // cek baris terakhir sebelum tambah
    const lastRow = tbody.lastElementChild;

    if(lastRow){
        const kode = lastRow.querySelector(".kode_obat")?.dataset?.id;

        if(!kode){
            lastRow.querySelector(".nama_obat").focus();
            return;
        }
    }

    const tr = document.createElement("tr");

    tr.innerHTML = `
        <td>
            <input type="text"
                   class="kode_obat"
                   placeholder="Kode">
        </td>

        <td style="position:relative">
            <input type="text"
                   class="nama_obat"
                   placeholder="Nama Obat"
                   autocomplete="off">

            <div class="autocomplete-list"></div>
        </td>

        <td>
            <input type="text"
                   class="stok"
                   readonly>
        </td>

        <td>
            <input type="number"
                   class="qty"
                   value="1"
                   min="1">
        </td>

        <td style="text-align:center">
            <button onclick="hapusBaris(this)">Hapus</button>
        </td>
    `;

    tbody.appendChild(tr);

    setupAutocomplete(tr);
}


/* =====================================
HAPUS BARIS
===================================== */

function hapusBaris(btn) {

    const tr = btn.closest("tr");
    tr.remove();

}


/* =====================================
SIMPAN TRANSAKSI
===================================== */

async function simpanTransaksi() {

    const tanggal = document.getElementById("tanggalPemakaian").value;
    const ruanganId = document.getElementById("ruanganId").value;
    const keterangan = document.getElementById("keterangan").value;

    const rows = document.querySelectorAll("#tableObatModal tr");

    const detail = [];

    rows.forEach(r => {

        const kodeInput = r.querySelector(".kode_obat");
        const namaInput = r.querySelector(".nama_obat");
        const qtyInput = r.querySelector(".qty");

        const obatId = kodeInput.dataset.id;
        const qty = parseInt(qtyInput.value);

        if (obatId && qty > 0) {

            detail.push({
                obat_id: obatId,
                qty: qty
            });

        }

    });

    if (detail.length === 0) {

        alert("Obat belum diisi");
        return;

    }

    const payload = {

        tanggal_pemakaian: tanggal,
        ruangan_id: ruanganId,
        users_id: USER_ID,
        keterangan: keterangan,
        detail: detail

    };

    try {

        const res = await fetch(
            "/api/gudang_farmasi/pemakaian_obat_ruangan/save",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(payload)
            }
        );

        const result = await res.json();

        if (result.success) {

            Swal.fire({
                icon: "success",
                title: "Berhasil",
                text: "Data berhasil disimpan"
            });

            closeModal();
            loadTransaksi();
            setDefaultTanggal();

        } else {

            alert(result.message);

        }

    } catch (err) {

        console.error(err);

    }

}

async function lihatDetail(id){

    const res = await fetch(
        "/api/gudang_farmasi/pemakaian_obat_ruangan/detail/" + id
    );

    const data = await res.json();

    let html = `
        <table style="width:100%;border-collapse:collapse">
        <tr>
            <th>Kode</th>
            <th>Nama Obat</th>
            <th>Qty</th>
        </tr>
    `;

    data.forEach(d=>{
        html += `
        <tr>
            <td>${d.kode_obat}</td>
            <td>${d.nama_obat}</td>
            <td style="text-align:right">${d.qty_keluar}</td>
        </tr>
        `;
    });

    html += `</table>`;

    Swal.fire({
        title: "Detail Pemakaian",
        html: html,
        width: 900,
        confirmButtonText: "OK"

    });

}

function setDefaultFilterTanggal(){

    const start = document.getElementById("filterStart");
    const end = document.getElementById("filterEnd");

    const today = new Date();

    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2,'0');
    const day = String(today.getDate()).padStart(2,'0');

    const tanggal = `${year}-${month}-${day}`;

    start.value = tanggal;
    end.value = tanggal;

}