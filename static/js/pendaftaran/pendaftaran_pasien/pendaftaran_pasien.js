let CURRENT_ANTRIAN_ID = null;
function showLoading() {
    const loader = document.getElementById("loadingOverlay");
    if (loader) loader.style.display = "flex";
}

function hideLoading() {
    const loader = document.getElementById("loadingOverlay");
    if (loader) loader.style.display = "none";
}


function formatRupiah(angka) {
    return "Rp. " + Number(angka).toLocaleString("id-ID");
}

/* ============================================================
   HITUNG UMUR
============================================================ */
function hitungUmur(tglLahir) {
    if (!tglLahir) return "";
    
    const lahir = new Date(tglLahir);
    const now = new Date();

    let y = now.getFullYear() - lahir.getFullYear();
    let m = now.getMonth() - lahir.getMonth();
    let d = now.getDate() - lahir.getDate();

    if (d < 0) {
        m -= 1;
        d += new Date(now.getFullYear(), now.getMonth(), 0).getDate();
    }
    if (m < 0) {
        y -= 1;
        m += 12;
    }

    return `${y} tahun ${m} bulan ${d} hari`;
}


/* ============================================================
   DOCUMENT READY
============================================================ */
document.addEventListener("DOMContentLoaded", () => {

    /* ============================================================
   PANEL ANTRIAN PENDAFTARAN
============================================================ */

const loketSelect = document.getElementById("loket_select");
const antrianBox  = document.getElementById("antrian_sekarang");
const btnPanggil  = document.getElementById("btnPanggil");
const btnNext   = document.getElementById("btnNext");

/* =========================
   LOAD MASTER LOKET
========================= */
async function loadLoket(){

    try{

        const res = await fetch("/api/pendaftaran/pasien/loket");
        const data = await res.json();

        loketSelect.innerHTML = `<option value="">-- Pilih Loket --</option>`;

        data.forEach(l => {

            const opt = document.createElement("option");
            opt.value = l.loket_id;
            opt.textContent = l.nama_loket;

            loketSelect.appendChild(opt);

        });

    }catch(err){
        console.error("ERROR loadLoket:",err);
    }

}

/* =========================
   LOAD ANTRIAN
========================= */
async function loadAntrian(){

    try{

        const res = await fetch("/api/pendaftaran/pasien/antrian/menunggu");
        const data = await res.json();

        if(!data || data.length === 0){
            antrianBox.innerText = "--";
            return;
        }

        // hanya set jika kosong
        if(antrianBox.innerText === "--"){
            antrianBox.innerText = data[0].kode_antrian;

            CURRENT_ANTRIAN_ID = data[0].antrian_id; // 🔥 TAMBAH
            console.log("LOAD ID:", CURRENT_ANTRIAN_ID);
        }

    }catch(err){

        console.error("ERROR loadAntrian:",err);

    }

}

/* =========================
   PANGGIL ANTRIAN
========================= */
btnPanggil?.addEventListener("click", async () => {

    

    const loket = loketSelect.value;

    if (!loket) {
        Swal.fire("Loket belum dipilih!");
        return;
    }

    const nomorSekarang = antrianBox.innerText;

    if (nomorSekarang === "--") {
        Swal.fire("Tidak ada antrian untuk dipanggil");
        return;
    }

    try {

        const res = await fetch("/api/pendaftaran/pasien/antrian/panggil", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                loket_id: loket,
                kode_antrian: nomorSekarang,
                antrian_id: CURRENT_ANTRIAN_ID // ⬅️ TAMBAHAN
            })
        });

        const data = await res.json();

        if (!data.success) {
            Swal.fire(data.message || "Gagal memanggil antrian");
            return;
        }

        // ❌ JANGAN UBAH NOMOR ANTRIAN
        // antrianBox.innerText = data.kode_antrian;
        CURRENT_ANTRIAN_ID = data.antrian_id;
        console.log("SET ANTRIAN ID:", CURRENT_ANTRIAN_ID);

        // ✅ Tetap nomor lama (panggil ulang)
        antrianBox.innerText = nomorSekarang;

    } catch (err) {

        console.error("ERROR panggil antrian:", err);

        Swal.fire({
            icon: "error",
            title: "Error",
            text: "Gagal memanggil antrian"
        });

    }

});

/* =========================
   NEXT ANTRIAN
========================= */
btnNext?.addEventListener("click", async () => {

    const loket = loketSelect.value;

    if (!loket) {
        Swal.fire("Loket belum dipilih!");
        return;
    }

    try {

        const res = await fetch("/api/pendaftaran/pasien/antrian/next", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                loket_id: loket
            })
        });

        const data = await res.json();

        if (!data.success) {
            antrianBox.innerText = "--";
            Swal.fire("Tidak ada antrian berikutnya");
            return;
        }

        // tampilkan nomor baru
        antrianBox.innerText = data.kode_antrian;
        CURRENT_ANTRIAN_ID = data.antrian_id;
        console.log("NEXT ID:", CURRENT_ANTRIAN_ID);

    } catch (err) {

        console.error("ERROR NEXT ANTRIAN:", err);

        Swal.fire({
            icon: "error",
            title: "Error",
            text: "Gagal mengambil antrian berikutnya"
        });

    }

});

/* =========================
   LOAD SAAT PAGE READY
========================= */

loadLoket();
loadAntrian();
loketSelect.addEventListener("change", loadAntrian);
    /* ============================================================
       DOKTER DINAMIS BERDASARKAN RUANGAN
    ============================================================ */
    const ruangan   = document.querySelector("select[name='ruangan_id']");
    const dokter    = document.querySelector("select[name='dokter_id']");
    const caraBayar = document.querySelector("select[name='cara_bayar_id']");

    if (ruangan && dokter) {
        ruangan.addEventListener("change", () => {
            dokter.innerHTML = "<option value=''>-- Pilih Dokter --</option>";
            if (!ruangan.value) return;

            console.log("Fetch dokter untuk ruangan:", ruangan.value);

            fetch(`/api/pendaftaran/pasien/dokter?ruangan_id=${ruangan.value}`)
                .then(r => r.json())
                .then(list => {
                    console.log("List dokter:", list);

                    list.forEach(item => {
                        dokter.innerHTML += `<option value="${item.dokter_id}">${item.nama_dokter}</option>`;
                    });

                    if (list.length === 1) {
                        dokter.value = list[0].dokter_id;
                        caraBayar?.focus();
                    }
                })
                .catch(err => console.error("ERROR API dokter:", err));
        });
    }


    /* ============================================================
       UMUR REALTIME
    ============================================================ */
    const lahir      = document.getElementById("tanggal_lahir");
    const umurLabel  = document.getElementById("umur_label");
    const umurHidden = document.getElementById("umur_value");

    if (lahir && umurLabel && umurHidden) {
        const updateUmur = () => {
            const u = hitungUmur(lahir.value);
            console.log("Update umur:", u);
            umurLabel.textContent = u;
            umurHidden.value      = u;
        };
        lahir.addEventListener("input",  updateUmur);
        lahir.addEventListener("change", updateUmur);
        updateUmur();
    }


    /* ============================================================
       TGL KUNJUNGAN DEFAULT
    ============================================================ */
    const tgl = document.getElementById("tanggal_kunjungan");
    if (tgl) {
        const t   = new Date();
        const pad = v => String(v).padStart(2, "0");
        tgl.value = `${t.getFullYear()}-${pad(t.getMonth()+1)}-${pad(t.getDate())}T${pad(t.getHours())}:${pad(t.getMinutes())}`;
    }


    /* ============================================================
       NUMBER ONLY
    ============================================================ */
    document.querySelectorAll("input[data-number]").forEach(f => {
        f.addEventListener("input", () => {
            f.value = f.value.replace(/\D/g, "");
        });
    });


    /* ============================================================
       LOAD COMBOBOX OPTIONS
    ============================================================ */
    fetch("/api/pendaftaran/pasien/options")
        .then(res => res.json())
        .then(data => {
            console.log("Options loaded:", data);

            const fill = (name, list, key, label) => {
                const sel = document.querySelector(`select[name='${name}']`);
                if (!sel) return;

                sel.innerHTML = "<option value=''>-- Pilih --</option>";
                list?.forEach(item => {
                    sel.innerHTML += `<option value="${item[key]}">${item[label]}</option>`;
                });
            };

            fill("identitas_id",        data.identitas,        "identitas_id",        "nama_identitas");
            fill("pendidikan_id",       data.pendidikan,       "pendidikan_id",       "nama_pendidikan");
            fill("pekerjaan_id",        data.pekerjaan,        "pekerjaan_id",        "nama_pekerjaan");
            fill("statusperkawinan_id", data.statusperkawinan, "statusperkawinan_id", "nama_status");
            fill("agama_id",            data.agama,            "agama_id",            "nama_agama");
            fill("ruangan_id",          data.ruangan,          "ruangan_id",          "ruangan_nama");
            fill("dokter_id",           data.dokter,           "dokter_id",           "nama_dokter");
            fill("cara_bayar_id",       data.carabayar,        "cara_bayar_id",       "cara_bayar_nama");
            fill("kasuspenyakit_id",    data.kasuspenyakit,    "kasuspenyakit_id",    "kasuspenyakit_nama");
        })
        .catch(err => console.error("ERROR options:", err));


    /* ============================================================
       PENJAMIN DINAMIS BERDASARKAN CARA BAYAR
    ============================================================ */
    const penjamin     = document.querySelector("select[name='penjamin_id']");
    const kasusPenyakit = document.querySelector("select[name='kasuspenyakit_id']");

    if (caraBayar && penjamin) {
        caraBayar.addEventListener("change", () => {
            penjamin.innerHTML = "<option value=''>-- Pilih Penjamin --</option>";
            if (!caraBayar.value) return;

            console.log("Fetch penjamin untuk cara bayar:", caraBayar.value);

            fetch(`/api/pendaftaran/pasien/penjamin?cara_bayar_id=${caraBayar.value}`)
                .then(r => r.json())
                .then(list => {
                    console.log("List penjamin:", list);

                    list.forEach(item => {
                        penjamin.innerHTML += `<option value="${item.penjamin_id}">${item.penjamin_nama}</option>`;
                    });

                    if (list.length === 1) {
                        penjamin.value = list[0].penjamin_id;
                        kasusPenyakit?.focus();
                    }
                })
                .catch(err => console.error("ERROR API penjamin:", err));
        });
    }
async function loadAutoCharge() {
    const r = ruangan.value;
    const c = caraBayar.value;

    if (!r || !c) return;

    const res = await fetch(`/api/pendaftaran/pasien/auto_charge?ruangan_id=${r}&cara_bayar_id=${c}`);
    const data = await res.json();

    window._AUTO_CHARGE_LIST = data;

    const listBox = document.getElementById("ac_list");
    const totalBox = document.querySelector(".ac-total");

    listBox.innerHTML = "";

    let total = 0;

    data.forEach(t => {
        total += Number(t.harga);

        listBox.innerHTML += `
            <div class="ac-item">
                • <b>${t.nama}</b> — ${formatRupiah(t.harga)}
            </div>
        `;
    });

    totalBox.textContent = `Total: ${formatRupiah(total)}`;
}


ruangan.addEventListener("change", loadAutoCharge);
caraBayar.addEventListener("change", loadAutoCharge);


    /* ============================================================
       AUTOCOMPLETE NOMOR IDENTITAS
    ============================================================ */
    const nikInput = document.getElementById("input_nik");
    const nikBox   = document.getElementById("suggest_nik");

    if (nikInput && nikBox) {
        nikInput.addEventListener("input", () => {
            const s = nikInput.value.trim();
            console.log("Input NIK:", s);

            if (s.length < 3) {
                nikBox.style.display = "none";
                return;
            }

            console.log("Fetch autocomplete NIK...");

            const identitasSelect = document.querySelector("select[name='identitas_id']");
            const id = identitasSelect?.value || "";

            fetch(`/api/pendaftaran/pasien/search_pasien?search=${encodeURIComponent(s)}&identitas_id=${id}`)
                .then(r => r.json())
                .then(list => {
                    console.log("Search result:", list);

                    nikBox.innerHTML = "";
                    if (!list.length) {
                        nikBox.style.display = "none";
                        return;
                    }

                    list.forEach(item => {
                        const div = document.createElement("div");
                        div.textContent = item.label;
                        div.onclick = () => {
                            console.log("Selected pasien:", item);
                            nikInput.value = item.nomor_identitas;
                            document.getElementById("pasien_id").value = item.pasien_id;
                            nikBox.style.display = "none";
                            isiDataPasienLama(item.pasien_id);
                        };
                        nikBox.appendChild(div);
                    });

                    nikBox.style.display = "block";
                })
                .catch(err => {
                    console.error("ERROR search_pasien:", err);
                });
        });

        document.addEventListener("click", e => {
            if (!nikInput.contains(e.target) && !nikBox.contains(e.target)) {
                nikBox.style.display = "none";
            }
        });
        
    }

    /* ============================================================
   ENTER NIK → NAMA LENGKAP
============================================================ */
const namaLengkap = document.querySelector("textarea[name='nama_lengkap']");

if (nikInput && namaLengkap) {
    nikInput.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;

        e.preventDefault();      // ⛔ jangan submit
        e.stopPropagation();    // ⛔ jangan naik ke form

        setTimeout(() => {
            namaLengkap.focus();
        }, 20);
    });
}

/* ============================================================
   ENTER NAMA LENGKAP → JENIS KELAMIN (KEYBOARD READY)
============================================================ */
const jenisKelamin = document.querySelector("select[name='jenis_kelamin']");

if (namaLengkap && jenisKelamin) {
    namaLengkap.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;

        e.preventDefault();
        e.stopPropagation();

        setTimeout(() => {
            jenisKelamin.focus();
            // ⬇️ biar user langsung tau bisa pakai keyboard
            jenisKelamin.classList.add("focus-highlight");
        }, 20);
    });
}

/* ============================================================
   ENTER JENIS KELAMIN → TEMPAT LAHIR
============================================================ */
const tempatLahir = document.querySelector("input[name='tempat_lahir']");

if (jenisKelamin && tempatLahir) {
    jenisKelamin.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;

        e.preventDefault();      // ⛔ jangan submit form
        e.stopPropagation();    // ⛔ stop bubbling

        setTimeout(() => {
            tempatLahir.focus();
            tempatLahir.select(); // opsional: langsung siap ketik
        }, 20);
    });
}

/* ============================================================
   ENTER TEMPAT LAHIR → TANGGAL LAHIR
============================================================ */
const tanggalLahir = document.getElementById("tanggal_lahir");

if (tempatLahir && tanggalLahir) {
    tempatLahir.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;

        e.preventDefault();      // ⛔ jangan submit
        e.stopPropagation();

        setTimeout(() => {
            tanggalLahir.focus();

            // opsional: langsung buka picker (kalau browser support)
            if (typeof tanggalLahir.showPicker === "function") {
                tanggalLahir.showPicker();
            }
        }, 20);
    });
}

/* ============================================================
   ENTER TANGGAL LAHIR → ALAMAT
============================================================ */
const alamat = document.querySelector("textarea[name='alamat']");

if (tanggalLahir && alamat) {
    tanggalLahir.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;

        e.preventDefault();      // ⛔ jangan submit form
        e.stopPropagation();

        setTimeout(() => {
            alamat.focus();
        }, 20);
    });
}

/* ============================================================
   ENTER ALAMAT → KELURAHAN
============================================================ */
const kelurahanInput = document.getElementById("kelurahan_input");

if (alamat && kelurahanInput) {
    alamat.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;

        e.preventDefault();      // ⛔ jangan newline
        e.stopPropagation();

        setTimeout(() => {
            kelurahanInput.focus();
            kelurahanInput.select(); // opsional
        }, 20);
    });
}

/* ============================================================
   AUTOCOMPLETE KELURAHAN (KEYBOARD READY)
============================================================ */
const kelHidden = document.getElementById("kelurahan_id");
const kelInput  = document.getElementById("kelurahan_input");
const kelBox    = document.getElementById("kelurahan_suggestions");
let kelIndex    = -1;

if (kelInput && kelBox) {

    // ===== FETCH & RENDER =====
    kelInput.addEventListener("input", () => {
        const s = kelInput.value.trim();
        kelIndex = -1;

        if (!s) {
            kelBox.style.display = "none";
            return;
        }

        fetch(`/api/pendaftaran/pasien/kelurahan?search=${encodeURIComponent(s)}`)
            .then(r => r.json())
            .then(list => {

                kelBox.innerHTML = "";
                if (!list.length) {
                    kelBox.style.display = "none";
                    return;
                }

                list.forEach((item, idx) => {
                    const div = document.createElement("div");
                    div.textContent = item.label;

                    div.addEventListener("mouseenter", () => {
                        setKelActive(idx);
                    });

                    div.addEventListener("click", () => {
                        selectKelurahan(item);
                    });

                    kelBox.appendChild(div);
                });

                kelBox.style.display = "block";
            });
    });

    // ===== KEYBOARD NAVIGATION =====
    kelInput.addEventListener("keydown", (e) => {
        if (kelBox.style.display !== "block") return;

        const items = kelBox.querySelectorAll("div");
        if (!items.length) return;

        if (e.key === "ArrowDown") {
            e.preventDefault();
            kelIndex = (kelIndex + 1) % items.length;
            setKelActive(kelIndex);
        }

        if (e.key === "ArrowUp") {
            e.preventDefault();
            kelIndex = (kelIndex - 1 + items.length) % items.length;
            setKelActive(kelIndex);
        }

        if (e.key === "Enter") {
            e.preventDefault();
            if (kelIndex >= 0) {
                items[kelIndex].click();
            }
        }

        if (e.key === "Escape") {
            kelBox.style.display = "none";
            kelIndex = -1;
        }
    });

    // ===== CLICK OUTSIDE =====
    document.addEventListener("click", (e) => {
        if (!kelInput.contains(e.target) && !kelBox.contains(e.target)) {
            kelBox.style.display = "none";
            kelIndex = -1;
        }
    });

    // ===== HELPERS =====
    function setKelActive(idx) {
        const items = kelBox.querySelectorAll("div");
        items.forEach((el, i) => {
            el.classList.toggle("active", i === idx);
        });
    }

    function selectKelurahan(item) {
        kelInput.value  = item.label;
        kelHidden.value = item.kelurahan_id;
        kelBox.style.display = "none";
        kelIndex = -1;

        // ⬇️ LANJUT KE PENDIDIKAN
        setTimeout(() => {
            const pendidikan = document.querySelector("select[name='pendidikan_id']");
            pendidikan?.focus();
            pendidikan?.dispatchEvent(
                new MouseEvent("mousedown", { bubbles: true })
            );
        }, 50);
    }
}
/* ============================================================
   ENTER FLOW KOLOM KANAN (STOP DI RUANGAN)
============================================================ */
(function () {

    const flow = [
        'select[name="pendidikan_id"]',
        'select[name="pekerjaan_id"]',
        'select[name="statusperkawinan_id"]',
        'select[name="agama_id"]',
        'select[name="golongan_darah"]',
        'input[name="no_telepon"]',
        'input[name="email"]',
        'input[name="nama_ibu"]',
        'input[name="nama_penanggung_jawab"]',
        'input[name="hp_penanggung_jawab"]',
        'select[name="ruangan_id"]'
    ];

    const elements = flow
        .map(sel => document.querySelector(sel))
        .filter(Boolean);

    elements.forEach((el, idx) => {
        el.addEventListener("keydown", (e) => {
            if (e.key !== "Enter") return;

            e.preventDefault();
            e.stopPropagation();

            // ⛔ STOP di Ruangan / Poli
            if (idx === elements.length - 1) {
                el.blur();
                return;
            }

            const next = elements[idx + 1];

            setTimeout(() => {
                next.focus();

                // auto open kalau SELECT
                if (next.tagName === "SELECT") {
                    next.dispatchEvent(
                        new MouseEvent("mousedown", { bubbles: true })
                    );
                }
            }, 30);
        });
    });

})();



    /* ============================================================
       AUTO UPPERCASE
    ============================================================ */
    document.querySelectorAll("input, textarea").forEach(field => {
        const type = field.type;
        if (
            type === "email" || type === "password" ||
            type === "date"  || type === "datetime-local" ||
            field.hasAttribute("data-number")
        ) return;

        field.addEventListener("input", () => {
            const pos = field.selectionStart;
            field.value = field.value.toUpperCase();
            field.setSelectionRange(pos, pos);
        });
    });


    /* ============================================================
       VALIDASI REQUIRED FIELD
    ============================================================ */
    function showTooltip(field, msg) {
        document.querySelectorAll(".tooltip-error").forEach(t => t.remove());

        const tooltip = document.createElement("div");
        tooltip.className = "tooltip-error";
        tooltip.innerHTML = `<span class="icon">⚠</span> ${msg}`;

        const rect = field.getBoundingClientRect();
        tooltip.style.top  = `${rect.bottom + window.scrollY + 6}px`;
        tooltip.style.left = `${rect.left   + window.scrollX}px`;

        document.body.appendChild(tooltip);
    }

    function validateRequiredFields() {
        const fields = document.querySelectorAll("[data-required]");
        let firstInvalid = null;

        fields.forEach(f => f.classList.remove("invalid-field"));
        fields.forEach(f => {
            if (!f.value.trim() && !firstInvalid) {
                firstInvalid = f;
                f.classList.add("invalid-field");
            }
        });

        if (firstInvalid) {
            showTooltip(firstInvalid, "Harap isi field ini!");
            firstInvalid.scrollIntoView({ behavior: "smooth", block: "center" });
            firstInvalid.focus();
            return false;
        }
        return true;
    }

    document.querySelectorAll("[data-required]").forEach(field => {
        field.addEventListener("input", () => {
            field.classList.remove("invalid-field");
            document.querySelectorAll(".tooltip-error").forEach(t => t.remove());
        });
    });


    /* ============================================================
       CEK DUPLIKAT PASIEN
    ============================================================ */
    async function cekDuplikatPasien(fd) {
        const data = {
            nama_lengkap:   fd.get("nama_lengkap"),
            tanggal_lahir:  fd.get("tanggal_lahir"),
            nama_ibu:       fd.get("nama_ibu"),
            jenis_kelamin:  fd.get("jenis_kelamin"),
        };

        const resp = await fetch("/api/pendaftaran/pasien/cek_duplikat", {
            method:  "POST",
            headers: { "Content-Type": "application/json" },
            body:    JSON.stringify(data)
        });

        return await resp.json();
    }


/* ============================================================
   SUBMIT FORM — PASIEN + KUNJUNGAN (FINAL FIX)
============================================================ */
const formPasien    = document.getElementById("formAddPasien");
const formKunjungan = document.getElementById("formAddKunjungan");

if (formKunjungan && formPasien) {

    formKunjungan.addEventListener("submit", async function (e) {
        e.preventDefault();

        showLoading(); // ⬅️ tampilkan loading

        // ❗ VALIDASI — kalau gagal, loading harus hilang
        if (!validateRequiredFields()) {
            hideLoading();
            return;
        }

        const fd  = new FormData(formPasien);
        const fdK = new FormData(formKunjungan);

        for (const [k, v] of fdK.entries()) fd.set(k, v);

        // 🔥 TAMBAHKAN DI SINI
        if (CURRENT_ANTRIAN_ID) {
            fd.set("antrian_id", CURRENT_ANTRIAN_ID);
            console.log("✅ antrian_id dikirim:", CURRENT_ANTRIAN_ID);
        } else {
            console.warn("⚠️ antrian_id kosong");

        console.log("FINAL ANTRIAN:", fd.get("antrian_id"));
}

        const umurHidden = document.getElementById("umur_value");
        if (umurHidden) fd.set("umur", umurHidden.value);

        const pasienID = fd.get("pasien_id");

        /* ============================================================
           CEK DUPLIKAT PASIEN
        ============================================================ */
        if (!pasienID) {
            const duplikat = await cekDuplikatPasien(fd);

            if (duplikat.found) {
                hideLoading(); // ✅ WAJIB: matikan overlay sebelum Swal
                
                const result = await Swal.fire({
                    title: "<b>DATA PASIEN SUDAH ADA!</b>",
                    html: `
                        <div style="text-align:left;font-size:15px">
                            <strong>No RM:</strong> ${duplikat.no_rm}<br>
                            <strong>Nama:</strong> ${duplikat.nama_lengkap}<br>
                            <strong>Alamat:</strong> ${duplikat.alamat}<br><br>
                            Apakah pasien ini dicatat sebagai 
                            <b>PASIEN LAMA</b>?<br><br>
                            Jika <b>YA</b> → langsung simpan kunjungan.<br>
                            Jika <b>BATAL</b> → kembali ke form.
                        </div>
                    `,
                    icon: "warning",
                    confirmButtonText: "Ya, pasien lama",
                    cancelButtonText:  "Batal",
                    reverseButtons:     true,
                    showCancelButton:   true,
                    width: 480
                });

                // ❗ Jika user BATAL → loading dimatikan
                if (!result.isConfirmed) {
                    hideLoading();
                    return;
                }
                 showLoading(); // ✅ hidupkan lagi SETELAH user klik YA

                // User pilih YA → set pasien lama
                fd.set("pasien_id", duplikat.pasien_id);
                document.getElementById("input_nik").disabled          = true;
                document.querySelector("input[name='no_rm']").readOnly = true;
            }
        }

        console.log("📌 Simpan data...");

        /* ============================================================
           REQUEST KE BACKEND
        ============================================================ */
        fetch("/api/pendaftaran/pasien/kunjungan/save", {
            method: "POST",
            body: fd
        })
        .then(async (resp) => {
            const res = await resp.json();

            hideLoading(); // ⬅️ loading hilang setelah selesai
            if (res.status === "blocked") {
                const tgl = new Date(res.tanggal_kunjungan).toLocaleString("id-ID", {
                    day: "2-digit",
                    month: "long",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit"
                });
                const d = res.data || {};

                await Swal.fire({
                    icon: "warning",
                    title: "Kunjungan Masih Aktif",
                    html: `
                    <div style="text-align:left;font-size:15px">
                        <p><b>Nomor Kunjungan</b><br>${d.nomor_kunjungan ?? "-"}</p>
                        <p><b>Tanggal Kunjungan</b><br>${d.tanggal_kunjungan ?? "-"}</p>
                        <p><b>Ruangan / Poli</b><br>${d.ruangan_nama ?? "-"}</p>
                        <hr>
                        <p style="margin:0">
                            Pasien masih memiliki kunjungan aktif.<br>
                            <b>Harap selesaikan kunjungan tersebut terlebih dahulu.</b>
                        </p>
                    </div>
                    `,
                    confirmButtonText: "OK"
                });
                return;
            }

            if (!resp.ok) throw new Error(res.message);

            const isRK = res.is_rencana_kontrol;

            await Swal.fire({
                icon: "success",
                title: isRK ? "Pasien Rencana Kontrol ✔" : "Pendaftaran Berhasil ✔",
                html: `
                    <strong>No. RM:</strong> ${res.nomor_rm}<br>
                    <strong>No. Kunjungan:</strong> ${res.nomor_kunjungan}<br>
                    <strong>No. Antrian:</strong> ${res.nomor_antrian ?? "-"}<br>
                    ${isRK ? "<br><b>📅 Menggunakan Rencana Kontrol</b>" : ""}
                `,
                confirmButtonText: "OK"
            });

            document.getElementById("pasien_id").value = res.pasien_id;
            document.getElementById("kunjungan_id").value = res.kunjungan_id;

            document.querySelector("input[name='no_rm']").value   = res.nomor_rm;
            document.querySelector("input[name='no_rm']").readOnly = true;

            /* ============================================================
               AUTO SIMPAN TINDAKAN AUTO CHARGE
            ============================================================ */
            if (window._AUTO_CHARGE_LIST?.length) {
            
                const tglKunjungan = document.querySelector("input[name='tanggal_kunjungan']").value;
                const tglTindakan  = tglKunjungan.replace("T", " ") + ":00";
            
                // 1️⃣ Simpan tindakan (AUTO CHARGE)
                const respTindakan = await fetch("/api/klinik/tindakan/save", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        kunjungan_id: res.kunjungan_id,
                        tindakan: window._AUTO_CHARGE_LIST.map(t => ({
                            id: t.id,
                            kelas_pelayanan_id: t.kelas_pelayanan_id,
                            cara_bayar_id: caraBayar.value,
                            penjamin_id: document.querySelector("select[name='penjamin_id']").value || null,
                            ruangan_id: ruangan.value,
                            instalasi_id: 1,
                            dokter_id: document.querySelector("select[name='dokter_id']").value,
                            qty: 1,
                            tanggal: tglTindakan
                        }))
                    })
                });
            
                const resTindakan = await respTindakan.json();
            
                // 2️⃣ Buat jurnal piutang (SIDE EFFECT, TIDAK BLOK FLOW)
                if (resTindakan?.success && Array.isArray(resTindakan.kunjungan_detail_ids)) {
                    for (const kdId of resTindakan.kunjungan_detail_ids) {
                        fetch("/api/akuntansi/jurnal/piutang", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                                source_table: "kunjungan_detail",
                                source_id: kdId,
                                created_by: window.current_user || "SYSTEM"
                            })
                        }).catch(err =>
                            console.warn("⚠️ Gagal create jurnal piutang:", err)
                        );
                    }
                }
            }


            /* ============================================================
               CETAK KARTU
            ============================================================ */
            window.open(
                `/api/pendaftaran/pasien/print/kartu_kunjungan?pasien_id=${res.pasien_id}&kunjungan_id=${res.kunjungan_id}`,
                "_blank"
            );

            /* ============================================================
               Kunci semua field
            ============================================================ */
            document.querySelectorAll("input, textarea, select").forEach(el => {
                el.setAttribute("data-locked", "true");
                el.readOnly = true;
            });

            const submitBtn = document.querySelector("#formAddKunjungan button[type='submit']");
            if (submitBtn) submitBtn.disabled = true;

            document.getElementById("btnPrintKunjungan").disabled = false;
            document.getElementById("btnPrintPasien").disabled    = false;

            console.log("📌 Form berhasil dikunci setelah penyimpanan");
        })
        .catch(err => {
            hideLoading(); // ⬅️ LOADING HILANG MESKI ERROR
            console.error("❌ ERROR SAVE:", err);
            Swal.fire("Error!", err.message, "error");
        });
    });
}


   /* ============================================================
   AUTOCOMPLETE NO RM (KEYBOARD READY)
============================================================ */
const rmInput = document.querySelector("input[name='no_rm']");
let rmBox     = document.createElement("div");
let rmIndex   = -1;

if (rmInput) {

    rmBox.className = "suggest-box";
    rmInput.parentNode.appendChild(rmBox);

    // ===== FETCH & RENDER LIST =====
    rmInput.addEventListener("input", () => {
        const s = rmInput.value.trim();
        rmIndex = -1;

        if (s.length < 3) {
            rmBox.style.display = "none";
            return;
        }

        fetch(`/api/pendaftaran/pasien/search_rm?search=${encodeURIComponent(s)}`)
            .then(r => r.json())
            .then(list => {

                rmBox.innerHTML = "";

                if (!list.length) {
                    rmBox.style.display = "none";
                    return;
                }

                list.forEach((item, idx) => {
                    const div = document.createElement("div");
                    div.textContent = item.label;

                    div.addEventListener("mouseenter", () => {
                        setActive(idx);
                    });

                    div.addEventListener("click", () => {
                        selectItem(item);
                    });

                    rmBox.appendChild(div);
                });

                rmBox.style.display = "block";
            });
    });

    // ===== KEYBOARD NAVIGATION =====
    rmInput.addEventListener("keydown", (e) => {
        if (rmBox.style.display !== "block") return;

        const items = rmBox.querySelectorAll("div");
        if (!items.length) return;

        if (e.key === "ArrowDown") {
            e.preventDefault();
            rmIndex = (rmIndex + 1) % items.length;
            setActive(rmIndex);
        }

        if (e.key === "ArrowUp") {
            e.preventDefault();
            rmIndex = (rmIndex - 1 + items.length) % items.length;
            setActive(rmIndex);
        }

        if (e.key === "Enter") {
            e.preventDefault();
            if (rmIndex >= 0) {
                items[rmIndex].click();
            }
        }

        if (e.key === "Escape") {
            rmBox.style.display = "none";
            rmIndex = -1;
        }
    });

    // ===== CLICK OUTSIDE =====
    document.addEventListener("click", (e) => {
        if (!rmInput.contains(e.target) && !rmBox.contains(e.target)) {
            rmBox.style.display = "none";
            rmIndex = -1;
        }
    });

    // ===== HELPERS =====
    function setActive(idx) {
        const items = rmBox.querySelectorAll("div");
        items.forEach((el, i) => {
            el.classList.toggle("active", i === idx);
        });
    }

    function selectItem(item) {
    rmInput.value = item.no_rm;
    document.getElementById("pasien_id").value = item.pasien_id;
    rmBox.style.display = "none";
    rmIndex = -1;

    isiDataPasienLama(item.pasien_id);

    // ⬇️ PINDAH FOKUS KE NOMOR IDENTITAS
    setTimeout(() => {
        const nik = document.getElementById("input_nik");
        nik?.focus();
        nik?.select(); // opsional: langsung seleksi teks
    }, 50);
}
}




    /* ============================================================
       LOAD DATA PASIEN LAMA
    ============================================================ */
    function isiDataPasienLama(id) {
        console.log("Load detail pasien:", id);

        fetch(`/api/pendaftaran/pasien/cari_pasien?pasien_id=${id}`)
            .then(r => r.json())
            .then(p => {
                console.log("Detail pasien:", p);
                if (!p.found) return;

                const noRM        = document.querySelector("input[name='no_rm']");
                const identitasSel= document.querySelector("select[name='identitas_id']");
                const nik         = document.getElementById("input_nik");

                noRM.value   = p.no_rm;
                noRM.disabled= true;

                identitasSel.value = p.identitas_id;

                nik.value = p.nomor_identitas;
                nik.readOnly = false;        // ✅ BOLEH DIKETIK
                nik.disabled = false;        // ✅ PASTIKAN IKUT SUBMIT


                document.querySelector("textarea[name='nama_lengkap']").value           = p.nama_lengkap;
                document.querySelector("select[name='jenis_kelamin']").value            = p.jenis_kelamin;
                document.querySelector("input[name='tempat_lahir']").value              = p.tempat_lahir;
                document.querySelector("input[name='tanggal_lahir']").value             = p.tanggal_lahir;
                document.querySelector("textarea[name='alamat']").value                 = p.alamat;
                document.querySelector("select[name='pendidikan_id']").value            = p.pendidikan_id;
                document.querySelector("select[name='pekerjaan_id']").value             = p.pekerjaan_id;
                document.querySelector("select[name='statusperkawinan_id']").value      = p.statusperkawinan_id;
                document.querySelector("select[name='agama_id']").value                 = p.agama_id;
                document.querySelector("select[name='golongan_darah']").value           = p.golongan_darah;
                document.querySelector("input[name='no_telepon']").value                = p.no_telepon;
                document.querySelector("input[name='nama_ibu']").value                  = p.nama_ibu;

                kelHidden.value = p.kelurahan_id   || "";
                kelInput.value  = p.kelurahan_label|| "";

                lahir.dispatchEvent(new Event("input"));

                // ===============================
                // 🔥 AUTO CEK RENCANA KONTROL + AUTO FILL (FINAL STABLE)
                // ===============================
                const tglInput = document.getElementById("tanggal_kunjungan");
                            
                // 🔥 ambil tanggal ISO langsung dari input (lebih aman)
                function getTanggalISO(val) {
                    if (!val) return null;
                
                    try {
                        // kalau format datetime-local → langsung ambil date
                        if (val.includes("T")) {
                            return val.split("T")[0]; // ✅ YYYY-MM-DD
                        }
                    
                        // fallback lama (MM/DD/YYYY)
                        const [mm, dd, yyyy] = val.split(" ")[0].split("/");
                        return `${yyyy}-${mm}-${dd}`;
                    } catch (e) {
                        console.error("Format tanggal error:", val);
                        return null;
                    }
                }
                
                const tanggalISO = getTanggalISO(tglInput ? tglInput.value : null);
                
                fetch("/api/pendaftaran/pasien/cek_rk_by_pasien", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        pasien_id: id,
                        tanggal_kunjungan: tanggalISO
                    })
                })
                .then(r => r.json())
                .then(async (res) => {
                
                    console.log("DEBUG RK:", res);
                
                    if (!res.has_rk) {
                        console.log("❌ RK tidak ada di tanggal ini");
                        return;
                    }
                
                    // ===============================
                    // 🔔 NOTIF
                    // ===============================
                    Swal.fire({
                        icon: "info",
                        title: "Menggunakan Rencana Kontrol",
                        html: `
                            🧾 No RK: <b>${res.nomor_rk ?? "-"}</b><br>
                            📅 ${res.tanggal_kontrol}
                        `,
                        timer: 2000,
                        showConfirmButton: false
                    });
                
                    // ===============================
                    // 🏥 SET RUANGAN → WAIT DOKTER LOAD
                    // ===============================
                    const ruangan = document.querySelector("select[name='ruangan_id']");
                    const dokter  = document.querySelector("select[name='dokter_id']");
                
                    if (ruangan && res.ruangan_id) {
                        ruangan.value = res.ruangan_id;
                    
                        // 🔥 tunggu event selesai, bukan timeout
                        await new Promise(resolve => {
                            ruangan.addEventListener("change", resolve, { once: true });
                            ruangan.dispatchEvent(new Event("change"));
                        });
                    
                        if (dokter && res.dokter_id) {
                            dokter.value = res.dokter_id;
                        }
                    }
                
                    // ===============================
                    // 💳 SET CARA BAYAR → WAIT PENJAMIN LOAD
                    // ===============================
                    const cb = document.querySelector("select[name='cara_bayar_id']");
                    const penjamin = document.querySelector("select[name='penjamin_id']");
                
                    if (cb && res.cara_bayar_id) {
                        cb.value = res.cara_bayar_id;
                    
                        await new Promise(resolve => {
                            cb.addEventListener("change", resolve, { once: true });
                            cb.dispatchEvent(new Event("change"));
                        });
                    
                        if (penjamin && res.penjamin_id) {
                            penjamin.value = res.penjamin_id;
                        }
                    }
                
                    console.log("✅ RK FOUND & APPLIED");
                
                })
                .catch(err => {
                    console.error("ERROR CEK RK:", err);
                });
             });
    }

// === PRINT KARTU KUNJUNGAN ===
document.getElementById("btnPrintKunjungan").addEventListener("click", () => {
    const pasienID = document.getElementById("pasien_id").value;
    const kunjunganID = document.getElementById("kunjungan_id").value;

    if (!pasienID || !kunjunganID) {
        Swal.fire("Oops!", "Data belum lengkap untuk cetak kartu!", "warning");
        return;
    }

    window.open(
        `/api/pendaftaran/pasien/print/kartu_kunjungan?pasien_id=${pasienID}&kunjungan_id=${kunjunganID}`,
        "_blank"
    );
});

// === PRINT KARTU PASIEN ===
document.getElementById("btnPrintPasien").addEventListener("click", () => {
    const pasienID = document.getElementById("pasien_id").value;

    if (!pasienID) {
        Swal.fire("Oops!", "Data pasien belum tersedia!", "warning");
        return;
    }

    window.open(
        `/api/pendaftaran/pasien/print/kartu_pasien?pasien_id=${pasienID}`,
        "_blank"
    );
});

// === TOMBOL BATAL RESET TOTAL ===
const btnReset = document.querySelector("button[type='reset']");

btnReset.addEventListener("click", async (e) => {
    e.preventDefault();

    const r = await Swal.fire({
        title: "Reset FORM?",
        text: "Semua data yang sudah diisi akan hilang!",
        icon: "warning",
        showCancelButton: true,
        confirmButtonText: "Ya, Reset!",
        cancelButtonText: "Tidak",
    });

    if (r.isConfirmed) {
        window.location.reload();
    }
});

//==================================================
// FORM BRIDGING BPJS
//==================================================

const caraBayarSelect = document.querySelector("select[name='cara_bayar_id']");
const bpjsBox = document.getElementById("bpjs_bridging_box");

// =============================
// Kelas Rawat
// =============================
const naikKelasSelect = document.querySelector("select[name='kelas_rawat_naik']");
const pembiayaanRow = document.querySelector("select[name='pembiayaan']")?.closest(".form-row");
const penanggungJawabRow = document.querySelector("input[name='penanggung_jawab']")?.closest(".form-row");

// =============================
// Kecelakaan
// =============================
const lakaLantasSelect = document.querySelector("select[name='laka_lantas']");
const noLPRow = document.querySelector("input[name='no_lp']")?.closest(".form-row");

const panelLakaLantas = document.getElementById("panel_lakalantas");

const suplesiSelect = document.querySelector("select[name='suplesi']");
const panelSuplesi = document.getElementById("panel_suplesi");

// =============================
// Tujuan Kunjungan
// =============================
const tujuanKunjunganSelect = document.querySelector("select[name='tujuan_kunjungan']");
const flagProcedureRow = document.querySelector("select[name='flag_procedure']")?.closest(".form-row");
const penunjangRow = document.querySelector("select[name='kd_penunjang']")?.closest(".form-row");
const assessmentRow = document.querySelector("select[name='assessment_pelayanan']")?.closest(".form-row");


// =============================
// Eksekutif
// =============================

const jenisPelayananSelect = document.querySelector("select[name='jenis_pelayanan']");
const poliEksekutifSelect = document.querySelector("select[name='poli_eksekutif']");

//==================================================
// TAMPIL / SEMBUNYI FORM BPJS
//==================================================
function toggleBPJSForm() {

    if (!caraBayarSelect || !bpjsBox) return;

    bpjsBox.style.display =
        caraBayarSelect.value === "3"
            ? "block"
            : "none";
}

//==================================================
// NAIK KELAS
//==================================================
function toggleNaikKelas() {

    const tampil = naikKelasSelect && naikKelasSelect.value !== "";

    if (pembiayaanRow)
        pembiayaanRow.style.display = tampil ? "" : "none";

    if (penanggungJawabRow)
        penanggungJawabRow.style.display = tampil ? "" : "none";
}

//==================================================
// KECELAKAAN
//==================================================
function toggleLakaLantas() {

    const tampil = lakaLantasSelect && lakaLantasSelect.value !== "0";

    if (noLPRow)
        noLPRow.style.display = tampil ? "" : "none";

    if (panelLakaLantas)
        panelLakaLantas.style.display = tampil ? "block" : "none";
}

//==================================================
// SUPLESI
//==================================================
function toggleSuplesi() {

    if (!suplesiSelect || !panelSuplesi) return;

    panelSuplesi.style.display =
        suplesiSelect.value === "1"
            ? "block"
            : "none";
}

//==================================================
// TUJUAN KUNJUNGAN
//==================================================
function toggleTujuanKunjungan() {

    if (!tujuanKunjunganSelect) return;

    const tujuan = tujuanKunjunganSelect.value;

    if (flagProcedureRow)
        flagProcedureRow.style.display = tujuan === "1" ? "" : "none";

    if (penunjangRow)
        penunjangRow.style.display = tujuan === "1" ? "" : "none";

    if (assessmentRow)
        assessmentRow.style.display = tujuan === "2" ? "" : "none";
}

function togglePoliEksekutif() {

    if (!jenisPelayananSelect || !poliEksekutifSelect) return;

    if (jenisPelayananSelect.value === "1") { // Rawat Inap
        poliEksekutifSelect.value = "0";
        poliEksekutifSelect.disabled = true;
    } else {
        poliEksekutifSelect.disabled = false;
    }
}




//==================================================
// EVENT
//==================================================
caraBayarSelect?.addEventListener("change", toggleBPJSForm);

naikKelasSelect?.addEventListener("change", toggleNaikKelas);

lakaLantasSelect?.addEventListener("change", toggleLakaLantas);

suplesiSelect?.addEventListener("change", toggleSuplesi);

tujuanKunjunganSelect?.addEventListener("change", toggleTujuanKunjungan);

jenisPelayananSelect?.addEventListener("change", togglePoliEksekutif);

//==================================================
// LOAD PERTAMA
//==================================================
toggleBPJSForm();
toggleNaikKelas();
toggleLakaLantas();
toggleSuplesi();
toggleTujuanKunjungan();
togglePoliEksekutif();

//==================================================
// CARI RUJUKAN BPJS
//==================================================

const jenisRujukanSelect = document.querySelector("select[name='jenis_rujukan']");
const noKartuBPJSInput = document.querySelector("input[name='no_kartu_bpjs']");

async function cariRujukanBPJS() {

    const noKartu = noKartuBPJSInput.value.trim();

    if (!noKartu) return;

    let url = "";

    if (jenisRujukanSelect.value === "1") {
        // PCare
        url = `/api/bpjs/vclaim/rujukan/peserta/${noKartu}`;
    } else {
        // Rumah Sakit
        url = `/api/bpjs/vclaim/rujukan/rs/peserta/${noKartu}`;
    }

    try {

        Swal.fire({
            title: "Menghubungi BPJS...",
            text: "Sedang mencari data rujukan...",
            allowOutsideClick: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });

        const response = await fetch(url);
        const result = await response.json();

        // tampilkan JSON lengkap
        console.log("========== RESPONSE BPJS ==========");
        console.log(JSON.stringify(result, null, 2));

        Swal.close();

        // ==================================================
        // Bridging OFF
        // ==================================================
        if (result.success === false) {

            Swal.fire({
                icon: "warning",
                title: "Informasi",
                text: result.message,
                confirmButtonText: "OK"
            });

            return;
        }

        // ==================================================
        // Response tidak valid
        // ==================================================
        if (!result.metaData) {

            Swal.fire({
                icon: "error",
                title: "Gagal",
                text: "Response BPJS tidak valid.",
                confirmButtonText: "OK"
            });

            return;
        }

        // ==================================================
        // BPJS Error
        // ==================================================
        if (result.metaData.code !== "200") {

            Swal.fire({
                icon: "warning",
                title: "Informasi BPJS",
                text: result.metaData.message,
                confirmButtonText: "OK"
            });

            return;
        }

        // ==================================================
        // Mapping sementara
        // ==================================================
        const r = result.response?.rujukan;

        if (r) {

            document.querySelector("input[name='nama_peserta']").value =
                r.peserta?.nama || "";

            document.querySelector("input[name='status_peserta']").value =
                r.peserta?.statusPeserta?.keterangan || "";
            
            document.querySelector("input[name='jenis_peserta']").value =
                r.peserta?.jenisPeserta?.keterangan || "";

            document.querySelector("input[name='hak_kelas']").value =
                r.peserta?.hakKelas?.keterangan || "";

            document.querySelector("select[name='kelas_rawat_hak']").value =
                r.peserta?.hakKelas?.kode || "3";

            document.querySelector("input[name='diagnosa']").value =
                `${r.diagnosa?.kode || ""} - ${r.diagnosa?.nama || ""}`;

            document.querySelector("input[name='faskes_perujuk']").value =
                r.provPerujuk?.nama || "";

            document.querySelector("input[name='tanggal_rujukan']").value =
                r.tglKunjungan || "";

            document.querySelector("input[name='poli_rujukan']").value =
                r.poliRujukan?.nama || "";

            document.getElementById("kode_poli_rujukan").value =
                r.poliRujukan?.kode || "";

            document.querySelector("select[name='jenis_pelayanan']").value =
                r.pelayanan?.kode || "2";

            document.querySelector("select[name='jenis_pelayanan']")
               .dispatchEvent(new Event("change"));

            document.querySelector("input[name='no_rujukan']").value =
                r.noKunjungan || "";

            document.querySelector("input[name='bpjs_no_telp']").value =
               r.peserta?.mr?.noTelepon || "";
        }

        Swal.fire({
            icon: "success",
            title: "Berhasil",
            text: result.metaData.message,
            confirmButtonText: "OK"
        });

    } catch (err) {

        Swal.close();

        console.error(err);

        Swal.fire({
            icon: "error",
            title: "Error",
            text: err.message,
            confirmButtonText: "OK"
        });

    }

}

noKartuBPJSInput?.addEventListener("keydown", function (e) {

    if (e.key !== "Enter") return;

    e.preventDefault();

    cariRujukanBPJS();

});

const popup = document.getElementById("popupRujukanBPJS");

document.getElementById("btnCariRujukan")
.addEventListener("click", () => {

    resetPopupRujukan();

    document.getElementById("popup_no_kartu").value =
        document.querySelector("input[name='no_kartu_bpjs']").value;

    document.getElementById("popup_jenis_rujukan").value =
        document.querySelector("select[name='jenis_rujukan']").value;

    popup.style.display = "flex";

    // Lock halaman belakang
    document.body.style.overflow = "hidden";

});

document.getElementById("btnClosePopupRujukan")
.addEventListener("click", () => {

    popup.style.display = "none";
    document.body.style.removeProperty("overflow");

});

const btnCariPopup = document.getElementById("btnCariPopup");
const popupNoKartu = document.getElementById("popup_no_kartu");
const popupJenisRujukan = document.getElementById("popup_jenis_rujukan");

popupNoKartu?.addEventListener("keydown", (e) => {

    if (e.key !== "Enter") return;

    e.preventDefault();
    e.stopPropagation();

    cariRujukanPopup();

});

popupJenisRujukan?.addEventListener("keydown", (e) => {

    if (e.key !== "Enter") return;

    e.preventDefault();
    e.stopPropagation();

    cariRujukanPopup();

});

btnCariPopup?.addEventListener("click", () => {

    cariRujukanPopup();

});

let daftarRujukanBPJS = [];

async function cariRujukanPopup() {

    const noKartu = popupNoKartu.value.trim();

    if (!noKartu) {
        Swal.fire({
            icon: "warning",
            title: "Informasi",
            text: "Nomor Kartu BPJS belum diisi"
        });
        return;
    }

    let url = "";

    if (popupJenisRujukan.value === "1") {
        url = `/api/bpjs/vclaim/rujukan/list/peserta/${noKartu}`;
    } else {
        url = `/api/bpjs/vclaim/rujukan/rs/list/peserta/${noKartu}`;
    }

    try {

        Swal.fire({
            title: "Menghubungi BPJS...",
            text: "Sedang mengambil daftar rujukan...",
            allowOutsideClick: false,
            customClass: {
                container: "swal-top"
            },
            didOpen: () => {
                Swal.showLoading();
            }
        });

        const response = await fetch(url);
        const result = await response.json();

        Swal.close();

        console.log("========== RESPONSE LIST RUJUKAN ==========");
        console.log(result);

        // ==================================================
        // Bridging OFF
        // ==================================================
        if (result.success === false) {

            Swal.fire({
                icon: "warning",
                title: "Informasi",
                text: result.message,
                confirmButtonText: "OK"
            });

            return;
        }

        // ==================================================
        // Response tidak valid
        // ==================================================
        if (!result.metaData) {

            Swal.fire({
                icon: "error",
                title: "Gagal",
                text: "Response BPJS tidak valid.",
                confirmButtonText: "OK"
            });

            return;
        }

        // ==================================================
        // BPJS Error
        // ==================================================
        if (result.metaData.code !== "200") {

            Swal.fire({
                icon: "warning",
                title: "Informasi BPJS",
                text: result.metaData.message,
                confirmButtonText: "OK"
            });

            return;
        }

        const list = result.response?.rujukan || [];

        // ==================================================
        // SIMPAN HASIL RUJUKAN
        // ==================================================
        daftarRujukanBPJS = list;

        const tbody = document.getElementById("popupRujukanBody");

        tbody.innerHTML = "";

        if (list.length === 0) {

            tbody.innerHTML = `
                <tr>
                    <td colspan="5" style="text-align:center;">
                        Tidak ada data rujukan
                    </td>
                </tr>
            `;

            return;
        }

        list.forEach((r, index) => {

            tbody.innerHTML += `
                <tr>
                    <td>${r.noKunjungan}</td>
                    <td>${r.tglKunjungan}</td>
                    <td>${r.poliRujukan?.nama || "-"}</td>
                    <td>${r.provPerujuk?.nama || "-"}</td>
                    <td style="text-align:center;">
                        <button
                            type="button"
                            class="btn-primary btnPilihRujukan"
                            data-index="${index}">
                            Pilih
                        </button>
                    </td>
                </tr>
            `;

        });

    } catch (err) {

        Swal.close();

        console.error(err);

        Swal.fire({
            icon: "error",
            title: "Error",
            text: err.message,
            confirmButtonText: "OK"
        });

    }

}

document.addEventListener("click", function (e) {

    if (!e.target.classList.contains("btnPilihRujukan")) {
        return;
    }

    const index = Number(e.target.dataset.index);

    const r = daftarRujukanBPJS[index];

    console.log("========== RUJUKAN DIPILIH ==========");
    console.log(r);

    // ============================
    // Isi Form Bridging BPJS
    // ============================

    document.querySelector("input[name='no_kartu_bpjs']").value =
        r.peserta?.noKartu || "";

    document.querySelector("input[name='no_rujukan']").value =
        r.noKunjungan || "";

    document.querySelector("input[name='faskes_perujuk']").value =
        r.provPerujuk?.nama || "";

    document.querySelector("input[name='tanggal_rujukan']").value =
        r.tglKunjungan || "";

    document.querySelector("input[name='poli_rujukan']").value =
        r.poliRujukan?.nama || "";

    document.getElementById("kode_poli_rujukan").value =
        r.poliRujukan?.kode || "";

    document.querySelector("input[name='diagnosa']").value =
        `${r.diagnosa?.kode || ""} - ${r.diagnosa?.nama || ""}`;

    document.querySelector("input[name='nama_peserta']").value =
        r.peserta?.nama || "";

    document.querySelector("input[name='status_peserta']").value =
        r.peserta?.statusPeserta?.keterangan || "";

    document.querySelector("input[name='jenis_peserta']").value =
        r.peserta?.jenisPeserta?.keterangan || "";

    document.querySelector("input[name='hak_kelas']").value =
        r.peserta?.hakKelas?.keterangan || "";

    document.querySelector("select[name='kelas_rawat_hak']").value =
        r.peserta?.hakKelas?.kode || "3";

    document.querySelector("select[name='jenis_pelayanan']").value =
        r.pelayanan?.kode || "2";

    document.querySelector("select[name='jenis_pelayanan']")
        .dispatchEvent(new Event("change"));

    document.querySelector("input[name='bpjs_no_telp']").value =
        r.peserta?.mr?.noTelepon || "";

    // Sinkronkan jenis rujukan
    document.querySelector("select[name='jenis_rujukan']").value =
        popupJenisRujukan.value;

    // Tutup popup
    popup.style.display = "none";
    document.body.style.removeProperty("overflow");

    resetPopupRujukan();

});

function resetPopupRujukan() {

    document.getElementById("popup_filter").value = "";

    document.getElementById("popupRujukanBody").innerHTML = `
        <tr>
            <td colspan="5" style="text-align:center;">
                Belum ada data
            </td>
        </tr>
    `;

}


// ======================================================
// POPUP DPJP
// ======================================================

const btnCariDPJP = document.getElementById("btnCariDPJP");
const popupDPJP = document.getElementById("popupDPJP");
const popupDPJPBody = document.getElementById("popupDPJPBody");
const popupFilterDPJP = document.getElementById("popup_filter_dpjp");

let daftarDPJP = [];

// =====================================
// Enter = Cari ulang ke BPJS
// =====================================
popupFilterDPJP?.addEventListener("keydown", function (e) {

    if (e.key !== "Enter") return;

    e.preventDefault();

    cariDPJPBySpesialis(this.value.trim().toUpperCase());

});

// =====================================
// Klik icon cari
// =====================================
btnCariDPJP?.addEventListener("click", bukaPopupDPJP);

async function bukaPopupDPJP() {

    const kodeSpesialis =
        document.querySelector("input[name='kode_poli_rujukan']").value;

    if (!kodeSpesialis) {

        Swal.fire({
            icon: "warning",
            title: "Informasi",
            text: "Silakan pilih rujukan terlebih dahulu."
        });

        return;

    }

    popupFilterDPJP.value = kodeSpesialis;

    popupDPJP.style.display = "flex";
    document.body.style.overflow = "hidden";

    popupFilterDPJP.focus();
    popupFilterDPJP.select();

    await cariDPJPBySpesialis(kodeSpesialis);

}

// =====================================
// Cari dokter berdasarkan kode spesialis
// =====================================
async function cariDPJPBySpesialis(kodeSpesialis) {

    const jenisPelayanan =
        document.querySelector("select[name='jenis_pelayanan']").value;

    const tanggalPelayanan =
        document.querySelector("input[name='tanggal_sep']").value;

    const url =
        `/api/bpjs/vclaim/referensi/dokter/pelayanan/${jenisPelayanan}` +
        `/tglPelayanan/${tanggalPelayanan}` +
        `/spesialis/${kodeSpesialis}`;

    console.log("URL DPJP :", url);

    try {

        Swal.fire({
            title: "Menghubungi BPJS...",
            text: "Sedang mengambil daftar dokter...",
            allowOutsideClick: false,
            customClass: {
                container: "swal-top"
            },
            didOpen: () => Swal.showLoading()
        });

        const response = await fetch(url);
        const result = await response.json();

        Swal.close();

        console.log("========== RESPONSE DPJP ==========");
        console.log(result);

        if (!result.metaData || result.metaData.code !== "200") {

            daftarDPJP = [];

        } else {

            daftarDPJP = result.response?.list || [];

        }

        renderDPJPTable();

    } catch (err) {

        Swal.close();

        console.error(err);

        Swal.fire({
            icon: "error",
            title: "Error",
            text: err.message
        });

    }

}

// =====================================
// Render tabel
// =====================================
function renderDPJPTable() {

    popupDPJPBody.innerHTML = "";

    if (daftarDPJP.length === 0) {

        popupDPJPBody.innerHTML = `
            <tr>
                <td colspan="3" style="text-align:center">
                    Data dokter tidak ditemukan
                </td>
            </tr>
        `;

        return;

    }

    daftarDPJP.forEach((d, index) => {

        popupDPJPBody.innerHTML += `
            <tr>
                <td>${d.kode}</td>
                <td>${d.nama}</td>
                <td style="text-align:center">
                    <button
                        type="button"
                        class="btn-primary btnPilihDPJP"
                        data-index="${index}">
                        Pilih
                    </button>
                </td>
            </tr>
        `;

    });

}

// =====================================
// Pilih dokter
// =====================================
document.addEventListener("click", function (e) {

    if (!e.target.classList.contains("btnPilihDPJP")) return;

    const dpjp = daftarDPJP[e.target.dataset.index];

    document.getElementById("dpjp_kode").value = dpjp.kode;
    document.getElementById("dpjp_layanan").value = dpjp.nama;

    popupDPJP.style.display = "none";
    document.body.style.removeProperty("overflow");

});

// =====================================
// Close popup
// =====================================
document
.getElementById("btnClosePopupDPJP")
.addEventListener("click", function () {

    popupDPJP.style.display = "none";
    document.body.style.removeProperty("overflow");

});
}); // END DOMContentLoaded


document.addEventListener("DOMContentLoaded", function () {
    
    // Ambil elemen input tanggal
    const tglSEP = document.querySelector("input[name='tanggal_sep']");
    if (tglSEP) {

        // Waktu lokal Indonesia (WIB)
        const today = new Date().toLocaleDateString("en-CA", {
            timeZone: "Asia/Jakarta"
        });

        tglSEP.value = today; // Set default
    }

});

