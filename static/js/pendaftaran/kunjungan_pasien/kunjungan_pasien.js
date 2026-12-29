document.addEventListener("DOMContentLoaded", () => {

    const tableBody = document.getElementById("kunjunganTableBody");
    const filterStart = document.getElementById("filterStart");
    const filterEnd = document.getElementById("filterEnd");
    const filterSearch = document.getElementById("filterSearch");

    const filterInstalasi = document.getElementById("filterInstalasi");
    const filterRuangan = document.getElementById("filterRuangan");
    const filterDokter = document.getElementById("filterDokter");
    const filterPenjamin = document.getElementById("filterPenjamin");

    const permissions = window.KUNJUNGAN_PERMISSIONS;
    const today = new Date().toISOString().slice(0, 10);
    filterStart.value = today;
    filterEnd.value = today;
    loadFilters();



    function updateSelect(el, data, label) {
        el.innerHTML = `<option value="">${label}</option>`;
        data.forEach(i => {
            el.innerHTML += `<option value="${i.id}">${i.nama}</option>`;
        });
    }

    // LOAD FILTERS
    function loadFilters() {
        fetch("/api/pendaftaran/kunjungan_pasien/filters")
            .then(r => r.json())
            .then(res => {
                updateSelect(filterInstalasi, res.instalasi, "Semua Instalasi");
                updateSelect(filterRuangan, res.ruangan, "Semua Ruangan");
                updateSelect(filterDokter, res.dokter, "Semua Dokter");
                updateSelect(filterPenjamin, res.penjamin, "Semua Penjamin");
            })
            .catch(err => console.error("Error Load Filters:", err));
    }

    // LOAD DATA
    window.loadData = function() {
        tableBody.innerHTML = `<tr><td colspan="13" style="text-align:center">Loading...</td></tr>`;

        const params = new URLSearchParams({
            start_date: filterStart.value,
            end_date: filterEnd.value,
            search: filterSearch.value.trim(),
            instalasi: filterInstalasi.value,
            ruangan: filterRuangan.value,
            dokter: filterDokter.value,
            penjamin: filterPenjamin.value
        });

        fetch(`/api/pendaftaran/kunjungan_pasien/list?${params}`)
            .then(res => res.json())
            .then(data => renderTable(data))
            .catch(err => {
                console.error("ERR:", err);
                tableBody.innerHTML =
                    `<tr><td colspan="9" style="text-align:center;color:red;">Error load data</td></tr>`;
            });
    }

    function renderTable(data) {

        tableBody.innerHTML = "";

        if (!data.length) {
            tableBody.innerHTML =
                `<tr><td colspan="13" style="text-align:center;">Tidak ada data</td></tr>`;
            return;
        }

        let no = 1;

        data.forEach(item => {

            const statusBadge = item.status_kunjungan === "DIBATALKAN"
                ? `<span class="badge-status badge-cancel">Dibatalkan</span>`
                : `<span class="badge-status badge-new">${item.status_kunjungan}</span>`;

            let actions = `
                ${permissions.can_delete ? `
                    <button class="btn-action"
                            onclick="hapusKunjungan(${item.kunjungan_id})"
                            title="Batalkan">❌</button>
                ` : ""}

                <button class="btn-action"
                        title="Cetak Bukti Kunjungan"
                        onclick="printKunjungan(${item.kunjungan_id}, ${item.pasien_id})">🧾</button>

                <button class="btn-action"
                        title="Cetak Kartu Pasien"
                        onclick="printPasien(${item.pasien_id})">🆔</button>
            `;

            const tr = document.createElement("tr");

            tr.innerHTML = `
                <td>${no++}</td>

                <td>${item.nomor_kunjungan || '-'}</td>

                <td>
                    <a href="#"
                       class="link-rm"
                       data-id="${item.pasien_id}"
                       style="color:#0d6efd;font-weight:600;text-decoration:none;cursor:pointer;">
                       ${item.no_rm}
                    </a>
                </td>

                <td>${item.nama_pasien}</td>

                <td>${item.ruangan}</td>

                <td>${item.dokter}</td>

                <td>${item.cara_bayar}</td>

                <td>${item.penjamin}</td>

                <td>${item.tanggal_kunjungan}</td>

                <td>${item.status_pengunjung}</td>

                <td>${item.status_antrian}</td>

                <td class="actions-cell">
                    ${actions}
                </td>

                <td>${item.users_name}</td>
            `;

            tableBody.appendChild(tr);
        });
    }

    document.addEventListener("click", function(e){

        const link = e.target.closest(".link-rm");
        if(!link) return;

        e.preventDefault();

        const pasienId = link.dataset.id;

        openEditPasien(pasienId);

    });

    // DELETE
    window.hapusKunjungan = (id) => {
        Swal.fire({
            icon: 'warning',
            title: 'Batalkan kunjungan?',
            showCancelButton: true,
            confirmButtonText: 'Ya!',
        }).then(result => {
            if (!result.isConfirmed) return;

            fetch(`/api/pendaftaran/kunjungan_pasien/batal`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ kunjungan_id: id })
            })
                .then(r => r.json())
                .then(res => {
                    Swal.fire("Sukses", "", "success");
                    window.loadData();
                });
        });
    };

    window.printKunjungan = (kid, pid) =>
        window.open(`/api/pendaftaran/pasien/print/kartu_kunjungan?pasien_id=${pid}&kunjungan_id=${kid}`, "_blank");

    window.printPasien = (pid) =>
        window.open(`/api/pendaftaran/pasien/print/kartu_pasien?pasien_id=${pid}`, "_blank");

    // EVENT LISTENERS
    [filterStart, filterEnd, filterSearch, filterInstalasi, filterRuangan, filterDokter, filterPenjamin]
        .forEach(el => {
            el.addEventListener("change", loadData);
            el.addEventListener("keyup", loadData);
        });

    loadFilters();
    window.loadData();
});

// EXPORT EXCEL
document.getElementById("btnExportExcel")
    .addEventListener("click", () => {

        const params = new URLSearchParams({
            start_date: filterStart.value,
            end_date: filterEnd.value,
            search: filterSearch.value.trim(),
            instalasi: filterInstalasi.value,
            ruangan: filterRuangan.value,
            dokter: filterDokter.value,
            penjamin: filterPenjamin.value
        });

        window.open(
            `/api/pendaftaran/kunjungan_pasien/export_excel?${params}`,
            "_blank"
        );
    });

   function openEditPasien(pasienId){

        Swal.fire({
            title: "Loading data pasien...",
            text: "Mohon tunggu sebentar",
            allowOutsideClick: false,
            allowEscapeKey: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });

        fetch(`/api/pendaftaran/kunjungan_pasien/pasien/${pasienId}`)
        .then(res => {

            // cek status HTTP
            if (!res.ok) {
                throw new Error(`API Error ${res.status}`);
            }

            return res.json();
        })
        .then(data => {

            console.log("DATA PASIEN:", data);

            Swal.close();

            // validasi data
            if(!data || !data.pasien_id){
                throw new Error("Data pasien tidak ditemukan");
            }

            showEditPasienModal(data);

        })
        .catch(err => {

            console.error("LOAD PASIEN ERROR:", err);

            Swal.fire({
                icon: "error",
                title: "Error",
                text: err.message || "Gagal load data pasien"
            });

        });

    }


function showEditPasienModal(data){

const html = `
<div class="grid-container">

<div class="grid-col">

<div class="form-row">
<label>No RM</label>
<input value="${data.no_rm}" disabled>
</div>

<div class="form-row">
<label>Identitas</label>
<select id="edit_identitas"></select>
</div>

<div class="form-row">
<label>No Identitas</label>
<input id="edit_nik" value="${data.nomor_identitas || ''}">
</div>

<div class="form-row">
<label>Nama Lengkap</label>
<textarea id="edit_nama">${data.nama_lengkap || ''}</textarea>
</div>

<div class="form-row">
<label>Jenis Kelamin</label>
<select id="edit_jk">
<option value="">-- Pilih --</option>
<option value="Laki-laki">Laki-laki</option>
<option value="Perempuan">Perempuan</option>
</select>
</div>

<div class="form-row">
<label>Tempat Lahir</label>
<input id="edit_tempat_lahir" value="${data.tempat_lahir || ''}">
</div>

<div class="form-row">
<label>Tanggal Lahir</label>
<input type="date" id="edit_tgl_lahir" value="${data.tanggal_lahir || ''}">
</div>

<div class="form-row">
<label>Alamat</label>
<textarea id="edit_alamat">${data.alamat || ''}</textarea>
</div>

<div class="form-row kelurahan-row">
<label>Kelurahan</label>

<textarea id="edit_kelurahan_input"
rows="2"
autocomplete="off">${data.kelurahan_label || ''}</textarea>

<input type="hidden"
id="edit_kelurahan_id"
value="${data.kelurahan_id || ''}">

<div id="edit_kelurahan_suggest" class="suggest-box"></div>

</div>

</div>


<div class="grid-col">

<div class="form-row">
<label>Pendidikan</label>
<select id="edit_pendidikan"></select>
</div>

<div class="form-row">
<label>Pekerjaan</label>
<select id="edit_pekerjaan"></select>
</div>

<div class="form-row">
<label>Status Kawin</label>
<select id="edit_status"></select>
</div>

<div class="form-row">
<label>Agama</label>
<select id="edit_agama"></select>
</div>

<div class="form-row">
<label>Gol Darah</label>
<select id="edit_goldar">
<option value="">-- Pilih Golongan --</option>
<option value="-">-</option>
<option value="A">A</option>
<option value="B">B</option>
<option value="AB">AB</option>
<option value="O">O</option>
</select>
</div>

<div class="form-row">
<label>No Telepon</label>
<input id="edit_hp" value="${data.no_telepon || ''}">
</div>

<div class="form-row">
<label>Email</label>
<input id="edit_email" value="${data.email || ''}">
</div>

<div class="form-row">
<label>Nama Ibu</label>
<input id="edit_nama_ibu" value="${data.nama_ibu || ''}">
</div>

</div>

</div>
`;

Swal.fire({

title:`Edit Pasien - RM ${data.no_rm}`,
html:html,
width:"1100px",
showCancelButton:true,
confirmButtonText:"Simpan",
cancelButtonText:"Batal",

didOpen:()=>{

loadComboOptions(data);
initKelurahanAutocomplete();

},

preConfirm:()=>{

const payload={};

function cek(field,value){
if((data[field] ?? "") != (value ?? "")){
payload[field]=value;
}
}

cek("identitas_id",document.getElementById("edit_identitas").value);
cek("nomor_identitas",document.getElementById("edit_nik").value);
cek(
"nama_lengkap",
document.getElementById("edit_nama").value.toUpperCase()
);
cek("jenis_kelamin",document.getElementById("edit_jk").value);
cek("tempat_lahir",document.getElementById("edit_tempat_lahir").value);
cek("tanggal_lahir",document.getElementById("edit_tgl_lahir").value);
cek("alamat",document.getElementById("edit_alamat").value);
cek("kelurahan_id",document.getElementById("edit_kelurahan_id").value);
cek("pendidikan_id",document.getElementById("edit_pendidikan").value);
cek("pekerjaan_id",document.getElementById("edit_pekerjaan").value);
cek("statusperkawinan_id",document.getElementById("edit_status").value);
cek("agama_id",document.getElementById("edit_agama").value);
cek("golongan_darah",document.getElementById("edit_goldar").value);
cek("no_telepon",document.getElementById("edit_hp").value);
cek("email",document.getElementById("edit_email").value);
cek("nama_ibu",document.getElementById("edit_nama_ibu").value);

return payload;

}

}).then(result=>{

if(!result.isConfirmed) return;

const changes=result.value;

if(Object.keys(changes).length===0){

Swal.fire("Info","Tidak ada perubahan data","info");
return;

}

fetch(`/api/pendaftaran/kunjungan_pasien/update_pasien/${data.pasien_id}`,{

method:"POST",
headers:{
"Content-Type":"application/json"
},
body:JSON.stringify(changes)

})
.then(r=>r.json())
.then(res=>{

if(res.status==="success"){

Swal.fire("Berhasil","Data pasien berhasil diupdate","success")
.then(()=>{
    if(window.loadData) window.loadData();
});

}else{

Swal.fire("Error",res.message || "Update gagal","error");

}

})
.catch(err=>{

Swal.fire("Error","Gagal update pasien","error");

});

});

}

function fillSelect(id,list,valueKey,labelKey,selected){

const el=document.getElementById(id);

el.innerHTML=`<option value="">-- Pilih --</option>`;

list.forEach(item=>{

const opt=document.createElement("option");

opt.value=item[valueKey];
opt.textContent=item[labelKey];

if(item[valueKey]==selected){
opt.selected=true;
}

el.appendChild(opt);

});

}


/* =========================================================
   LOAD COMBO OPTIONS
========================================================= */
function loadComboOptions(data) {

    /* =========================
       SET VALUE FIELD DASAR
    ========================= */

    document.getElementById("edit_identitas").value  = data.identitas_id || "";
    document.getElementById("edit_pendidikan").value = data.pendidikan_id || "";
    document.getElementById("edit_pekerjaan").value  = data.pekerjaan_id || "";
    document.getElementById("edit_status").value     = data.statusperkawinan_id || "";
    document.getElementById("edit_agama").value      = data.agama_id || "";
    document.getElementById("edit_goldar").value     = data.golongan_darah || "";

    /* =========================
       JENIS KELAMIN
    ========================= */

    document.getElementById("edit_jk").value = data.jenis_kelamin || "";

    /* =========================
       LOAD OPTION DARI API
    ========================= */

    fetch("/api/pendaftaran/pasien/options")
    .then(res => res.json())
    .then(opt => {

        fillSelect(
            "edit_identitas",
            opt.identitas,
            "identitas_id",
            "nama_identitas",
            data.identitas_id
        );

        fillSelect(
            "edit_pendidikan",
            opt.pendidikan,
            "pendidikan_id",
            "nama_pendidikan",
            data.pendidikan_id
        );

        fillSelect(
            "edit_pekerjaan",
            opt.pekerjaan,
            "pekerjaan_id",
            "nama_pekerjaan",
            data.pekerjaan_id
        );

        fillSelect(
            "edit_status",
            opt.statusperkawinan,
            "statusperkawinan_id",
            "nama_status",
            data.statusperkawinan_id
        );

        fillSelect(
            "edit_agama",
            opt.agama,
            "agama_id",
            "nama_agama",
            data.agama_id
        );

    })
    .catch(err => {
        console.error("Load options error:", err);
    });

}

function initKelurahanAutocomplete(){

const input = document.getElementById("edit_kelurahan_input");
const hidden = document.getElementById("edit_kelurahan_id");
const box = document.getElementById("edit_kelurahan_suggest");

if(!input || !box) return;

let currentIndex = -1;

input.addEventListener("input", () => {

    const s = input.value.trim();

    currentIndex = -1;

    if(s.length < 2){
        box.style.display="none";
        return;
    }

    fetch(`/api/pendaftaran/pasien/kelurahan?search=${encodeURIComponent(s)}`)
    .then(r=>r.json())
    .then(list=>{

        box.innerHTML="";

        if(!list.length){
            box.style.display="none";
            return;
        }

        list.forEach((item,i)=>{

            const div=document.createElement("div");
            div.className="suggest-item";
            div.textContent=item.label;

            div.onclick=()=>{
                selectItem(item);
            };

            box.appendChild(div);

        });

        const rect=input.getBoundingClientRect();

        box.style.top=(rect.bottom+4)+"px";
        box.style.left=rect.left+"px";
        box.style.width="600px";
        box.style.display="block";

    });

});


/* =========================
   KEYBOARD NAVIGATION
========================= */

input.addEventListener("keydown",(e)=>{

const items = box.querySelectorAll(".suggest-item");

if(!items.length) return;

if(e.key==="ArrowDown"){

    e.preventDefault();

    currentIndex++;

    if(currentIndex >= items.length){
        currentIndex = 0;
    }

    highlight(items);

}

else if(e.key==="ArrowUp"){

    e.preventDefault();

    currentIndex--;

    if(currentIndex < 0){
        currentIndex = items.length-1;
    }

    highlight(items);

}

else if(e.key==="Enter"){

    if(currentIndex >= 0){

        e.preventDefault();

        items[currentIndex].click();

    }

}

});


function highlight(items){

items.forEach(i=>i.classList.remove("active"));

if(items[currentIndex]){

items[currentIndex].classList.add("active");

items[currentIndex].scrollIntoView({
block:"nearest"
});

}

}

function selectItem(item){

input.value=item.label;
hidden.value=item.kelurahan_id;
box.style.display="none";

}

/* klik luar → tutup */
document.addEventListener("click",(e)=>{

if(!input.contains(e.target) && !box.contains(e.target)){
box.style.display="none";
}

});

}