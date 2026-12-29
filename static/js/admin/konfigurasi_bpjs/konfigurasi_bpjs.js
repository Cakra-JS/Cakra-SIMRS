document.addEventListener("DOMContentLoaded", function () {

    const form = document.getElementById("formKonfigurasiBPJS");
    const barcodeMjkn = document.getElementById("barcode_mjkn");
    const previewBarcodeMjkn = document.getElementById("previewBarcodeMjkn");
    const loadingOverlay = document.getElementById("loadingOverlay");
    // =====================================================
    // ANJUNGAN
    // =====================================================
    const tbodyAnjungan = document.getElementById("tbodyAnjungan");
    let dataAnjungan = [];
    // =====================================================
    // MODAL ANJUNGAN
    // =====================================================
    const modalAnjungan = document.getElementById("modalAnjungan");
    const formAnjungan = document.getElementById("formAnjungan");
    const btnTambahAnjungan = document.getElementById("btnTambahAnjungan");
    const btnCloseModal = document.getElementById("btnCloseModal");
    const btnBatal = document.getElementById("btnBatal");
    // =====================================================
    // LOAD DATA
    // =====================================================
    fetch("/api/admin/konfigurasi_bpjs/get")
        .then(res => res.json())
        .then(res => {

            if (!res.success || !res.data) return;

            const data = res.data;

            // =========================
            // VCLAIM
            // =========================
            form.vclaim_aktif.checked = data.vclaim_aktif;
            form.vclaim_cons_id.value = data.vclaim_cons_id ?? "";
            form.vclaim_secret_key.value = data.vclaim_secret_key ?? "";
            form.vclaim_user_key.value = data.vclaim_user_key ?? "";
            form.vclaim_base_url.value = data.vclaim_base_url ?? "";

            // =========================
            // ANTREAN ONLINE
            // =========================
            form.antrean_aktif.checked = data.antrean_aktif;
            form.antrean_cons_id.value = data.antrean_cons_id ?? "";
            form.antrean_secret_key.value = data.antrean_secret_key ?? "";
            form.antrean_user_key.value = data.antrean_user_key ?? "";
            form.antrean_base_url.value = data.antrean_base_url ?? "";

            // =========================
            // MOBILE JKN
            // =========================
            form.mjkn_aktif.checked = data.mjkn_aktif;
            form.mjkn_cons_id.value = data.mjkn_cons_id ?? "";
            form.mjkn_secret_key.value = data.mjkn_secret_key ?? "";
            form.mjkn_user_key.value = data.mjkn_user_key ?? "";
            form.mjkn_base_url.value = data.mjkn_base_url ?? "";

            // =========================
            // APLICARES
            // =========================
            form.aplicares_aktif.checked = data.aplicares_aktif;
            form.aplicares_cons_id.value = data.aplicares_cons_id ?? "";
            form.aplicares_secret_key.value = data.aplicares_secret_key ?? "";
            form.aplicares_user_key.value = data.aplicares_user_key ?? "";
            form.aplicares_base_url.value = data.aplicares_base_url ?? "";
            if (data.barcode_mjkn) {

                previewBarcodeMjkn.src = data.barcode_mjkn;

            }

        })
        .catch(err => {

            console.error(err);

            Swal.fire({
                icon: "error",
                title: "Error",
                text: "Gagal memuat konfigurasi BPJS."
            });

        });

        loadAnjungan();

        // =====================================================
        // EVENT MODAL
        // =====================================================

        btnTambahAnjungan.addEventListener("click", openTambahAnjungan);

        btnCloseModal.addEventListener("click", closeModalAnjungan);

        btnBatal.addEventListener("click", closeModalAnjungan);
        formAnjungan.addEventListener("submit", saveAnjungan);
        barcodeMjkn.addEventListener("change", previewBarcodeMJKN);

        window.addEventListener("click", function(e){
        
            if(e.target === modalAnjungan){
            
                closeModalAnjungan();
            
            }
        
    });


    // =====================================================
    // SUBMIT
    // =====================================================
    form.addEventListener("submit", function (e) {

        e.preventDefault();

        const formData = new FormData();

        // =========================
        // VCLAIM
        // =========================
        formData.append("vclaim_aktif", form.vclaim_aktif.checked);
        formData.append("vclaim_cons_id", form.vclaim_cons_id.value);
        formData.append("vclaim_secret_key", form.vclaim_secret_key.value);
        formData.append("vclaim_user_key", form.vclaim_user_key.value);
        formData.append("vclaim_base_url", form.vclaim_base_url.value);

        // =========================
        // ANTREAN ONLINE
        // =========================
        formData.append("antrean_aktif", form.antrean_aktif.checked);
        formData.append("antrean_cons_id", form.antrean_cons_id.value);
        formData.append("antrean_secret_key", form.antrean_secret_key.value);
        formData.append("antrean_user_key", form.antrean_user_key.value);
        formData.append("antrean_base_url", form.antrean_base_url.value);

        // =========================
        // MOBILE JKN
        // =========================
        formData.append("mjkn_aktif", form.mjkn_aktif.checked);
        formData.append("mjkn_cons_id", form.mjkn_cons_id.value);
        formData.append("mjkn_secret_key", form.mjkn_secret_key.value);
        formData.append("mjkn_user_key", form.mjkn_user_key.value);
        formData.append("mjkn_base_url", form.mjkn_base_url.value);
        if (barcodeMjkn.files.length > 0) {

            formData.append(
                "barcode_mjkn",
                barcodeMjkn.files[0]
            );
        
        }

        // =========================
        // APLICARES
        // =========================
        formData.append("aplicares_aktif", form.aplicares_aktif.checked);
        formData.append("aplicares_cons_id", form.aplicares_cons_id.value);
        formData.append("aplicares_secret_key", form.aplicares_secret_key.value);
        formData.append("aplicares_user_key", form.aplicares_user_key.value);
        formData.append("aplicares_base_url", form.aplicares_base_url.value);

        loadingOverlay.style.display = "flex";

        fetch("/api/admin/konfigurasi_bpjs/update", {
            method: "POST",
            body: formData
        })
        .then(res => res.json())
        .then(res => {

            loadingOverlay.style.display = "none";

            if (res.success) {

                Swal.fire({
                    icon: "success",
                    title: "Berhasil",
                    text: res.message
                });

            } else {

                Swal.fire({
                    icon: "error",
                    title: "Gagal",
                    text: res.message || "Terjadi kesalahan."
                });

            }

        })
        .catch(err => {

            loadingOverlay.style.display = "none";

            console.error(err);

            Swal.fire({
                icon: "error",
                title: "Error",
                text: "Tidak dapat terhubung ke server."
            });

        });

    });

});

// =====================================================
// LOAD ANJUNGAN
// =====================================================

function loadAnjungan(){

    fetch("/api/admin/konfigurasi_bpjs/anjungan/get")
    .then(res => res.json())
    .then(res => {

        if(!res.success) return;
        dataAnjungan = res.data;

        tbodyAnjungan.innerHTML = "";

        res.data.forEach(item => {

            tbodyAnjungan.innerHTML += `
                <tr>

                    <td>${item.anjungan_id}</td>
                    <td>${item.anjungan_kode}</td>
                    <td>${item.anjungan_nama}</td>
                    <td>${item.ip_address}</td>
                    <td>${item.port}</td>
                    <td>${item.lokasi}</td>

                    <td>
                        ${
                            item.is_aktif
                            ? '<span class="badge-status badge-active">Aktif</span>'
                            : '<span class="badge-status badge-inactive">Nonaktif</span>'
                        }
                    </td>

                    <td class="col-action">

                        <button
                            class="btn-action edit"
                            onclick="editAnjungan(${item.anjungan_id})">

                            <img src="/static/icons/pencil.png" alt="Edit">

                        </button>

                        <button
                            class="btn-action delete"
                            onclick="deleteAnjungan(${item.anjungan_id})">

                            <img src="/static/icons/hapus.png" alt="Hapus">

                        </button>

                    </td>

                </tr>
            `;

        });

    })
    .catch(err => {

        console.error(err);

    });

}

// =====================================================
// BUKA MODAL TAMBAH
// =====================================================

function openTambahAnjungan(){

    formAnjungan.reset();

    document.getElementById("modalTitle").innerHTML = "Tambah Anjungan";

    document.getElementById("anjungan_id").value = "";

    document.getElementById("port").value = 8787;

    document.getElementById("is_aktif").checked = true;

    modalAnjungan.style.display = "flex";

}

// =====================================================
// TUTUP MODAL
// =====================================================

function closeModalAnjungan(){

    modalAnjungan.style.display = "none";

}

// =====================================================
// SIMPAN ANJUNGAN
// =====================================================

function saveAnjungan(e){

    e.preventDefault();

    const formData = new FormData(formAnjungan);

    formData.set(
        "is_aktif",
        document.getElementById("is_aktif").checked
    );

    fetch("/api/admin/konfigurasi_bpjs/anjungan/save",{

        method:"POST",
        body:formData

    })
    .then(res=>res.json())
    .then(res=>{

        if(res.success){

            Swal.fire({

                icon:"success",
                title:"Berhasil",
                text:res.message,
                timer:1500,
                showConfirmButton:false

            });

            closeModalAnjungan();

            loadAnjungan();

        }else{

            Swal.fire({

                icon:"error",
                title:"Gagal",
                text:res.message

            });

        }

    })
    .catch(err=>{

        console.error(err);

        Swal.fire({

            icon:"error",
            title:"Error",
            text:"Tidak dapat terhubung ke server."

        });

    });

}

// =====================================================
// EDIT ANJUNGAN
// =====================================================

function editAnjungan(id){

    const item = dataAnjungan.find(x => x.anjungan_id == id);

    if(!item) return;

    document.getElementById("modalTitle").innerHTML = "Edit Anjungan";

    document.getElementById("anjungan_id").value = item.anjungan_id;

    document.getElementById("anjungan_kode").value = item.anjungan_kode;

    document.getElementById("anjungan_nama").value = item.anjungan_nama;

    document.getElementById("ip_address").value = item.ip_address;

    document.getElementById("port").value = item.port;

    document.getElementById("lokasi").value = item.lokasi;

    document.getElementById("is_aktif").checked = item.is_aktif;

    modalAnjungan.style.display = "flex";

}

// =====================================================
// DELETE ANJUNGAN
// =====================================================

function deleteAnjungan(id){

    Swal.fire({

        icon: "warning",
        title: "Hapus Data",
        text: "Yakin ingin menghapus anjungan ini?",
        showCancelButton: true,
        confirmButtonText: "Ya, Hapus",
        cancelButtonText: "Batal",
        confirmButtonColor: "#d33",
        cancelButtonColor: "#6c757d"

    }).then((result)=>{

        if(!result.isConfirmed) return;

        const formData = new FormData();

        formData.append("anjungan_id", id);

        fetch("/api/admin/konfigurasi_bpjs/anjungan/delete",{

            method:"POST",
            body:formData

        })
        .then(res=>res.json())
        .then(res=>{

            if(res.success){

                Swal.fire({

                    icon:"success",
                    title:"Berhasil",
                    text:res.message,
                    timer:1500,
                    showConfirmButton:false

                });

                loadAnjungan();

            }else{

                Swal.fire({

                    icon:"error",
                    title:"Gagal",
                    text:res.message

                });

            }

        })
        .catch(err=>{

            console.error(err);

            Swal.fire({

                icon:"error",
                title:"Error",
                text:"Tidak dapat terhubung ke server."

            });

        });

    });

}


// =====================================================
// PREVIEW BARCODE MJKN
// =====================================================

function previewBarcodeMJKN(){

    const barcodeMjkn = document.getElementById("barcode_mjkn");
    const previewBarcodeMjkn = document.getElementById("previewBarcodeMjkn");

    const file = barcodeMjkn.files[0];

    if (!file) return;

    const reader = new FileReader();

    reader.onload = function(e){

        previewBarcodeMjkn.src = e.target.result;

    };

    reader.readAsDataURL(file);

}