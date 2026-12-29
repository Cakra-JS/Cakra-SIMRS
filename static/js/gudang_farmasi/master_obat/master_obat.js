const tbodyObat = document.getElementById("tbodyObat");
const filterSearch = document.getElementById("filterSearch");
const filterStatus = document.getElementById("filterStatus");

// ===============================
// LOAD DATA
// ===============================
function loadMasterObat() {
    const search = filterSearch.value || "";
    const status = filterStatus.value || "";

    let url = `/api/farmasi/master_obat/list?search=${encodeURIComponent(search)}`;
    if (status !== "") {
        url += `&status=${status}`;
    }

    tbodyObat.innerHTML = `
        <tr>
            <td colspan="7" style="text-align:center;">Memuat data...</td>
        </tr>
    `;

    fetch(url)
        .then(res => res.json())
        .then(data => renderTable(data))
        .catch(err => {
            console.error(err);
            tbodyObat.innerHTML = `
                <tr>
                    <td colspan="7" style="text-align:center;color:red;">
                        Gagal memuat data
                    </td>
                </tr>
            `;
        });
}

// ===============================
// RENDER TABLE
// ===============================
function renderTable(data) {
    if (!data || data.length === 0) {
        tbodyObat.innerHTML = `
            <tr>
                <td colspan="7" style="text-align:center;">
                    Data tidak ditemukan
                </td>
            </tr>
        `;
        return;
    }

    let html = "";
    data.forEach((o, i) => {
        html += `
            <tr>
                <td>${i + 1}</td>
                <td>${o.kode_obat}</td>
                <td>${o.nama_obat}</td>
                <td>${o.jenis || "-"}</td>
                <td>${o.kategori || "-"}</td>
                <td>
                    ${
                        o.status
                        ? `<span class="status-aktif">Aktif</span>`
                        : `<span class="status-nonaktif">Non Aktif</span>`
                    }
                </td>
                <td class="aksi-cell">
                    ${CAN_EDIT ? `
                        <img
                            src="${ICON_EDIT}"
                            class="action-icon"
                            title="Edit"
                            onclick="editObat(${o.obat_id})">
                    ` : ``}
                    
                    ${CAN_DELETE ? `
                        <img
                            src="${ICON_DELETE}"
                            class="action-icon"
                            title="Hapus">
                    ` : ``}
                    
                    ${(!CAN_EDIT && !CAN_DELETE) ? `-` : ``}
                </td>

            </tr>
        `;
    });

    tbodyObat.innerHTML = html;
}

// ===============================
// EVENT
// ===============================
filterSearch.addEventListener("keyup", debounce(loadMasterObat, 400));
filterStatus.addEventListener("change", loadMasterObat);

// ===============================
// DEBOUNCE
// ===============================
function debounce(fn, delay) {
    let t;
    return function () {
        clearTimeout(t);
        t = setTimeout(() => fn(), delay);
    };
}

// ===============================
// INIT
// ===============================
document.addEventListener("DOMContentLoaded", loadMasterObat);


// ===============================
// POPUP TAMBAH OBAT
// ===============================

function closeFormObat() {
    document.getElementById("popupObat").classList.add("hidden");
}

// ===============================
// RESET FORM
// ===============================
function resetFormObat() {
    const form = document.querySelector("#popupObat");

    if (!form) return;

    // reset semua input & select
    form.querySelectorAll("input, select, textarea").forEach(el => {
        if (el.type === "checkbox" || el.type === "radio") {
            el.checked = false;
        } else {
            el.value = "";
        }
    });

    // default status aktif (kalau ada)
    const status = document.getElementById("status");
    if (status) status.value = "true";
}

function loadSelect(url, selectId, placeholder, selectedValue = null) {
    const select = document.getElementById(selectId);
    if (!select) return;

    // reset option
    select.innerHTML = `<option value="">${placeholder}</option>`;

    fetch(url)
        .then(res => res.json())
        .then(data => {
            // support 2 kemungkinan response
            const items = Array.isArray(data) ? data : data.data;

            items.forEach(item => {
                const opt = document.createElement("option");
                opt.value = item.id;
                opt.textContent = item.nama;
                select.appendChild(opt);
            });

            // 🔥 KUNCI EDIT FORM
            if (selectedValue !== null && selectedValue !== undefined) {
                select.value = selectedValue;
            }
        })
        .catch(err => {
            console.error("Gagal load select:", selectId, err);
        });
}

function simpanObat() {
    const obatId = document.getElementById("obat_id").value || null;

    const payload = {
        obat_id: obatId,
        nama_obat: document.getElementById("nama_obat").value,

        // ID master: kalau kosong kirim null, bukan ""
        obat_jenis_id: document.getElementById("obat_jenis_id").value || null,
        obat_golongan_id: document.getElementById("obat_golongan_id").value || null,
        obat_kategori_id: document.getElementById("obat_kategori_id").value || null,

        kekuatan: document.getElementById("kekuatan").value || null,
        satuan_kekuatan: document.getElementById("satuan_kekuatan").value || null,

        // ID satuan: kalau kosong kirim null
        satuan_besar_id: document.getElementById("satuan_besar_id").value || null,
        satuan_kecil_id: document.getElementById("satuan_kecil_id").value || null,

        konversi_satuan: document.getElementById("konversi_satuan").value || 1,
        status: document.getElementById("status").value === "true",
        margin: parseFloat(document.getElementById("margin").value) || 0,
    };

    // validasi minimal
    if (!payload.nama_obat ||
        !payload.obat_jenis_id ||
        !payload.obat_golongan_id ||
        !payload.obat_kategori_id) {

        Swal.fire("Validasi", "Lengkapi data wajib", "warning");
        return;
    }

    const url = obatId
        ? "/api/farmasi/master_obat/update"
        : "/api/farmasi/master_obat/create";

    fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
    })
    .then(res => res.json())
    .then(res => {
        if (!res.success) {
            Swal.fire(
                "Gagal",
                res.message || "Gagal menyimpan data",
                "error"
            );
            return;
        }

        Swal.fire(
            "Berhasil",
            res.message || "Data berhasil disimpan",
            "success"
        );

        closeFormObat();
        loadMasterObat();
    })
    .catch(err => {
        console.error(err);
        Swal.fire(
            "Error",
            "Terjadi kesalahan server",
            "error"
        );
    });
}


function openFormObat(obatId = null) {

    // reset form dulu
    resetFormObat();

    // load dropdown (dipakai dua-duanya)
    loadSelect("/api/farmasi/master_obat/jenis", "obat_jenis_id", "-- Pilih Jenis --");
    loadSelect("/api/farmasi/master_obat/golongan", "obat_golongan_id", "-- Pilih Golongan --");
    loadSelect("/api/farmasi/master_obat/kategori", "obat_kategori_id", "-- Pilih Kategori --");
    loadSelect("/api/farmasi/master_obat/satuan", "satuan_besar_id", "-- Pilih Satuan --");
    loadSelect("/api/farmasi/master_obat/satuan", "satuan_kecil_id", "-- Pilih Satuan --");

    // ===== MODE TAMBAH =====
    if (!obatId) {
        document.getElementById("popupTitle").innerText = "Tambah Obat";
    }

    // ===== MODE EDIT =====
    if (obatId) {
        document.getElementById("popupTitle").innerText = "Edit Obat";

        fetch(`/api/farmasi/master_obat/${obatId}`)
            .then(res => {
                if (!res.ok) throw new Error("API tidak ditemukan");
                return res.json();
            })
            .then(res => {
                if (!res.success) {
                    Swal.fire("Error", res.message, "error");
                    return;
                }

                const d = res.data;

                document.getElementById("kode_obat").value = d.kode_obat;
                document.getElementById("nama_obat").value = d.nama_obat;
                document.getElementById("kekuatan").value = d.kekuatan || "";
                document.getElementById("satuan_kekuatan").value = d.satuan_kekuatan || "";
                document.getElementById("konversi_satuan").value = d.konversi_satuan || 1;
                document.getElementById("status").value = d.status ? "true" : "false";
                document.getElementById("margin").value = d.margin || "";

                // set select value (nanti akan kita rapikan)
                loadSelect(
    "/api/farmasi/master_obat/jenis",
    "obat_jenis_id",
    "-- Pilih Jenis --",
    d.obat_jenis_id
);

loadSelect(
    "/api/farmasi/master_obat/golongan",
    "obat_golongan_id",
    "-- Pilih Golongan --",
    d.obat_golongan_id
);

loadSelect(
    "/api/farmasi/master_obat/kategori",
    "obat_kategori_id",
    "-- Pilih Kategori --",
    d.obat_kategori_id
);

loadSelect(
    "/api/farmasi/master_obat/satuan",
    "satuan_besar_id",
    "-- Pilih Satuan --",
    d.satuan_besar_id
);

loadSelect(
    "/api/farmasi/master_obat/satuan",
    "satuan_kecil_id",
    "-- Pilih Satuan --",
    d.satuan_kecil_id
);

            })
            .catch(err => {
                console.error(err);
                Swal.fire("Error", "Gagal mengambil data obat", "error");
            });
    }

    // tampilkan popup
    document.getElementById("popupObat").classList.remove("hidden");
}


function editObat(obat_id) {
    MODE_FORM = "EDIT";

    // set title
    document.getElementById("popupTitle").innerText = "Edit Obat";

    // simpan id (kalau dipakai saat update)
    const hiddenId = document.getElementById("obat_id");
    if (hiddenId) hiddenId.value = obat_id;

    // buka popup dulu (UX lebih enak)
    document.getElementById("popupObat").classList.remove("hidden");

    // optional: disable kode obat (biar ga keubah)
    document.getElementById("kode_obat").disabled = true;

    fetch(`/api/farmasi/master_obat/${obat_id}`)
        .then(res => res.json())
        .then(res => {
            if (!res.success) {
                Swal.fire("Gagal", res.message || "Data tidak ditemukan", "error");
                return;
            }

            const d = res.data;

            // ===== isi input =====
            document.getElementById("kode_obat").value = d.kode_obat || "";
            document.getElementById("nama_obat").value = d.nama_obat || "";
            document.getElementById("kekuatan").value = d.kekuatan || "";
            document.getElementById("satuan_kekuatan").value = d.satuan_kekuatan || "";
            document.getElementById("konversi_satuan").value = d.konversi_satuan || 1;
            document.getElementById("status").value = d.status ? "true" : "false";
            document.getElementById("margin").value = d.margin || "";

            // field disabled
            if (document.getElementById("kfa_code"))
                document.getElementById("kfa_code").value = d.kfa_code || "";

            if (document.getElementById("satusehat_id"))
                document.getElementById("satusehat_id").value = d.satusehat_id || "";

            // ===== load select + set selected =====
            loadSelect(
                "/api/farmasi/master_obat/jenis",
                "obat_jenis_id",
                "-- Pilih Jenis --",
                d.obat_jenis_id
            );

            loadSelect(
                "/api/farmasi/master_obat/golongan",
                "obat_golongan_id",
                "-- Pilih Golongan --",
                d.obat_golongan_id
            );

            loadSelect(
                "/api/farmasi/master_obat/kategori",
                "obat_kategori_id",
                "-- Pilih Kategori --",
                d.obat_kategori_id
            );

            loadSelect(
                "/api/farmasi/master_obat/satuan",
                "satuan_besar_id",
                "-- Pilih Satuan --",
                d.satuan_besar_id
            );

            loadSelect(
                "/api/farmasi/master_obat/satuan",
                "satuan_kecil_id",
                "-- Pilih Satuan --",
                d.satuan_kecil_id
            );
        })
        .catch(err => {
            console.error("Edit obat error:", err);
            Swal.fire("Error", "Gagal mengambil data obat", "error");
        });
}


function openTambahSatuan() {
    document.getElementById("nama_satuan").value = "";
    document.getElementById("popupSatuan").classList.remove("hidden");
}

function closePopupSatuan() {
    document.getElementById("popupSatuan").classList.add("hidden");
}

function simpanSatuan() {

    const nama = document.getElementById("nama_satuan").value.trim();

    if (!nama) {
        Swal.fire("Validasi", "Nama satuan wajib diisi", "warning");
        return;
    }

    fetch("/api/farmasi/master_obat/satuan/create", {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            nama_satuan: nama
        })
    })
    .then(res => res.json())
    .then(res => {

        if (!res.success) {
            Swal.fire("Gagal", res.message || "Gagal menyimpan", "error");
            return;
        }

        Swal.fire("Berhasil", "Satuan berhasil ditambahkan", "success");

        closePopupSatuan();

        // reload dropdown satuan
        loadSelect("/api/farmasi/master_obat/satuan", "satuan_besar_id", "-- Pilih Satuan --", res.id);
        loadSelect("/api/farmasi/master_obat/satuan", "satuan_kecil_id", "-- Pilih Satuan --");
    })
    .catch(err => {
        console.error(err);
        Swal.fire("Error", "Terjadi kesalahan server", "error");
    });
}