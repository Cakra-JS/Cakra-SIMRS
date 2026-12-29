document.addEventListener("DOMContentLoaded", function () {

    loadProfilRS();
    setupLogoPreview();
    setupKelurahanAutocomplete();
    setupGenerateOrg(); // 👈 pindahin ke function

    const form = document.getElementById("formProfilRS");
    if (form) {
        form.addEventListener("submit", function (e) {
            e.preventDefault();
            saveProfilRS();
        });
    }

});

// ==========================================
// LOAD DATA PROFIL RS
// ==========================================
function loadProfilRS() {
    fetch("/api/admin/profil_rs/get")
        .then(res => res.json())
        .then(response => {
            if (!response.success || !response.data) return;

            const data = response.data;

            document.getElementById("nama_rs").value = data.nama_rs || "";
            document.getElementById("kode_rs").value = data.kode_rs || "";
            document.getElementById("satusehat_organization_id").value = data.satusehat_organization_id || "";
            document.getElementById("satusehat_version_id").value = data.satusehat_version_id || "";
            document.getElementById("alamat").value = data.alamat || "";
            document.getElementById("latitude").value = data.latitude || "";
            document.getElementById("longitude").value = data.longitude || "";
            document.getElementById("no_telp").value = data.no_telp || "";
            document.getElementById("email").value = data.email || "";

            document.getElementById("kelurahan_id").value =
                data.kelurahan_id || "";

            document.getElementById("kelurahan_input").value =
                data.kelurahan_label || "";

            // 🔥 TAMBAHAN BARU
            document.getElementById("kode_pos").value = data.kode_pos || "";
            document.getElementById("kode_provinsi").value = data.kode_provinsi || "";
            document.getElementById("kode_kota").value = data.kode_kota || "";
            document.getElementById("kode_kecamatan").value = data.kode_kecamatan || "";
            document.getElementById("kode_kelurahan").value = data.kode_kelurahan || "";

            // ====== Logo Preview dari database ======
            if (data.logo_icon) {
                showImage("logo_icon_preview", data.logo_icon);
            }

            if (data.logo_full) {
                showImage("logo_full_preview", data.logo_full);
            }

        })
        .catch(err => console.error("Error load profil RS:", err));
}

// ==========================================
// PREVIEW SAAT PILIH FILE
// ==========================================
function setupLogoPreview() {

    const logoIconInput = document.getElementById("logo_icon");
    const logoFullInput = document.getElementById("logo_full");

    if (logoIconInput) {
        logoIconInput.addEventListener("change", function (e) {
            previewImage(e.target, "logo_icon_preview");
        });
    }

    if (logoFullInput) {
        logoFullInput.addEventListener("change", function (e) {
            previewImage(e.target, "logo_full_preview");
        });
    }
}


// ==========================================
// FUNCTION PREVIEW IMAGE
// ==========================================
function previewImage(input, previewId) {

    const file = input.files[0];
    if (!file) return;

    const reader = new FileReader();

    reader.onload = function (e) {
        showImage(previewId, e.target.result);
    };

    reader.readAsDataURL(file);
}


// ==========================================
// TAMPILKAN IMAGE
// ==========================================
function showImage(previewId, src) {
    const img = document.getElementById(previewId);
    if (!img) return;

    img.src = src;
    img.style.display = "block";

    // tambahkan class ke parent
    const previewBox = img.closest(".logo-preview");
    if (previewBox) {
        previewBox.classList.add("has-image");
    }
}



function saveProfilRS() {
    if (!document.getElementById("kelurahan_id").value) {
        alert("Silakan pilih kelurahan dari daftar");
        return;
    }

    const formData = new FormData();

    formData.append("nama_rs", document.getElementById("nama_rs").value);
    formData.append("kode_rs", document.getElementById("kode_rs").value);
    formData.append("satusehat_organization_id", document.getElementById("satusehat_organization_id").value);
    formData.append("satusehat_version_id", document.getElementById("satusehat_version_id").value);
    formData.append("alamat", document.getElementById("alamat").value);
    formData.append("no_telp", document.getElementById("no_telp").value);
    formData.append("email", document.getElementById("email").value);
    formData.append("latitude", document.getElementById("latitude").value);
    formData.append("longitude", document.getElementById("longitude").value);

    formData.append(
        "kelurahan_id",
        document.getElementById("kelurahan_id").value
    );

    

    const logoIcon = document.getElementById("logo_icon").files[0];
    const logoFull = document.getElementById("logo_full").files[0];

    if (logoIcon) formData.append("logo_icon", logoIcon);
    if (logoFull) formData.append("logo_full", logoFull);

    fetch("/api/admin/profil_rs/update", {
        method: "POST",
        body: formData
    })
    .then(res => res.json())
    .then(response => {

        if (response.success) {
            alert("Profil berhasil disimpan");
            loadProfilRS();
        } else {
            alert("Gagal menyimpan data");
        }

    })
    .catch(err => {
        console.error("Error save profil RS:", err);
        alert("Terjadi kesalahan server");
    });
}

function setupKelurahanAutocomplete() {

    const kelHidden = document.getElementById("kelurahan_id");
    const kelInput  = document.getElementById("kelurahan_input");
    const kelBox    = document.getElementById("kelurahan_suggestions");

    let kelIndex = -1;

    if (!kelInput || !kelBox) return;

    kelInput.addEventListener("input", () => {
        kelHidden.value = "";   // 🔥 reset kalau user ketik manual
        const s = kelInput.value.trim();
        kelIndex = -1;

        if (!s) {
            kelBox.style.display = "none";
            return;
        }

        fetch(`/api/pendaftaran/pasien/kelurahan?search=${encodeURIComponent(s)}`)
            .then(r => r.json())
            .then(list => {
                console.log("Kelurahan result:", list);

                kelBox.innerHTML = "";

                if (!list.length) {
                    kelBox.style.display = "none";
                    return;
                }

                list.forEach((item, idx) => {

                    const div = document.createElement("div");
                    div.textContent = item.label;

                    div.addEventListener("mouseenter", () => {
                        setActive(idx);
                    });

                    div.addEventListener("click", () => {
                        kelInput.value  = item.label;
                        kelHidden.value = item.kelurahan_id;
                        kelBox.style.display = "none";
                        kelIndex = -1;
                    });

                    kelBox.appendChild(div);
                });

                kelBox.style.display = "block";
            });
    });

    kelInput.addEventListener("keydown", (e) => {

        if (kelBox.style.display !== "block") return;

        const items = kelBox.querySelectorAll("div");
        if (!items.length) return;

        if (e.key === "ArrowDown") {
            e.preventDefault();
            kelIndex = (kelIndex + 1) % items.length;
            setActive(kelIndex);
        }

        if (e.key === "ArrowUp") {
            e.preventDefault();
            kelIndex = (kelIndex - 1 + items.length) % items.length;
            setActive(kelIndex);
        }

        if (e.key === "Enter") {
            e.preventDefault();
            if (kelIndex >= 0) items[kelIndex].click();
        }

        if (e.key === "Escape") {
            kelBox.style.display = "none";
            kelIndex = -1;
        }
    });

    document.addEventListener("click", (e) => {
        if (!kelInput.contains(e.target) && !kelBox.contains(e.target)) {
            kelBox.style.display = "none";
            kelIndex = -1;
        }
    });

    function setActive(idx) {
        const items = kelBox.querySelectorAll("div");
        items.forEach((el, i) => {
            el.classList.toggle("active", i === idx);
        });
    }
}

function setupGenerateOrg() {

    const btn = document.getElementById("btnGenerateOrg");

    if (!btn) {
        console.error("btnGenerateOrg tidak ditemukan");
        return;
    }

    btn.addEventListener("click", function () {

        btn.disabled = true;

        Swal.fire({
            title: "Generate Organization...",
            text: "Sedang mengirim ke SATUSEHAT",
            allowOutsideClick: false,
            didOpen: () => Swal.showLoading()
        });

        fetch("/api/satu-sehat/organization/create", {
            method: "POST"
        })
        .then(res => res.text())
        .then(text => {

            let res;

            try {
                res = JSON.parse(text);
            } catch (e) {
                Swal.close();

                console.error("RAW RESPONSE:", text);

                Swal.fire("Error", "Response bukan JSON dari server", "error");

                btn.disabled = false;
                return;
            }

            Swal.close();

            if (res.success) {

                document.getElementById("satusehat_organization_id").value =
                    res.data.organization_id || "";

                document.getElementById("satusehat_version_id").value =
                    res.data.version_id || "";

                Swal.fire(
                    "Berhasil",
                    "Organization berhasil dibuat di SATUSEHAT",
                    "success"
                );

            } else {
                Swal.fire(
                    "Gagal",
                    res.message || "Terjadi kesalahan",
                    "error"
                );
            }

            btn.disabled = false;
        })
        .catch(err => {

            Swal.close();

            console.error("FETCH ERROR:", err);

            Swal.fire("Error", err.toString(), "error");

            btn.disabled = false;
        });

    });
}