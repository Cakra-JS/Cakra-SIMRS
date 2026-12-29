let currentTab = "tindakan";

// ======================================================
// INIT
// ======================================================

document.addEventListener("DOMContentLoaded", () => {

    loadMappingTindakan();
    loadMappingPersediaan();
    loadMasterJurnalJenis();

    // Sembunyikan tombol tambah hanya untuk Mapping Tindakan
    const btnTindakan =
        document.getElementById("btnTambahTindakan");

    if (btnTindakan) {
        btnTindakan.style.display = "none";
    }

});

// ======================================================
// TAB SWITCH
// ======================================================

const tabButtons = document.querySelectorAll(".tab-btn");
const tabContents = document.querySelectorAll(".tab-content");

tabButtons.forEach(btn => {

    btn.addEventListener("click", () => {

        const target = btn.dataset.tab;

        currentTab = target;

        tabButtons.forEach(b =>
            b.classList.remove("active")
        );

        tabContents.forEach(c =>
            c.classList.remove("active")
        );

        btn.classList.add("active");

        document
            .getElementById(`tab-${target}`)
            .classList.add("active");

    });

});

// ======================================================
// MODAL TINDAKAN
// ======================================================

function openTindakanModal() {

    if (typeof CAN_ADD !== "undefined" && !CAN_ADD) {
        return;
    }

    document
        .getElementById("popupTindakan")
        ?.classList.remove("hidden");

}

function closeTindakanModal() {

    document
        .getElementById("popupTindakan")
        ?.classList.add("hidden");

}

// ======================================================
// MODAL PERSEDIAAN
// ======================================================

function openPersediaanModal() {

    if (typeof CAN_ADD !== "undefined" && !CAN_ADD) {
        return;
    }

    document
        .getElementById("popupPersediaan")
        ?.classList.remove("hidden");

}

function closePersediaanModal() {

    document
        .getElementById("popupPersediaan")
        ?.classList.add("hidden");

}

// ======================================================
// LOAD MAPPING TINDAKAN
// ======================================================

async function loadMappingTindakan() {

    const tbody =
        document.getElementById("tbodyTindakan");

    if (!tbody) return;

    try {

        tbody.innerHTML = `
            <tr>
                <td colspan="7">
                    Memuat data...
                </td>
            </tr>
        `;

        const response = await fetch(
            "/api/akuntansi/mapping_jurnal/tindakan"
        );

        const result = await response.json();

        if (!result.success) {

            tbody.innerHTML = `
                <tr>
                    <td colspan="7">
                        Data tidak ditemukan
                    </td>
                </tr>
            `;

            return;
        }

        tbody.innerHTML = "";

        result.data.forEach((row, index) => {

            let aksiHtml = "";

            if (
                typeof CAN_EDIT !== "undefined" &&
                CAN_EDIT
            ) {
                aksiHtml += `
                    <img
                        src="${ICON_PENCIL}"
                        class="action-icon"
                        title="Edit"
                        onclick="editMappingTindakan(${row.id})"
                    >
                `;
            }

            if (
                typeof CAN_DELETE !== "undefined" &&
                CAN_DELETE
            ) {
                aksiHtml += `
                    <img
                        src="${ICON_HAPUS}"
                        class="action-icon danger"
                        title="Hapus"
                        onclick="deleteMappingTindakan(${row.id})"
                    >
                `;
            }

            tbody.innerHTML += `
                <tr>

                    <td>${index + 1}</td>

                    <td>${row.ruangan_nama || "-"}</td>

                    <td>${row.tindakan_nama || "-"}</td>

                    <td>${row.coa_debit || "-"}</td>

                    <td>${row.coa_kredit || "-"}</td>

                    <td>
                        <span class="${
                            row.status
                                ? "status-active"
                                : "status-nonaktif"
                        }">
                            ${
                                row.status
                                    ? "Aktif"
                                    : "Nonaktif"
                            }
                        </span>
                    </td>

                    <td>
                        ${aksiHtml}
                    </td>

                </tr>
            `;

        });

    }
    catch (err) {

        console.error(err);

        tbody.innerHTML = `
            <tr>
                <td colspan="7">
                    Gagal memuat data
                </td>
            </tr>
        `;

    }

}

// ======================================================
// LOAD MAPPING PERSEDIAAN
// ======================================================

async function loadMappingPersediaan() {

    const tbody =
        document.getElementById("tbodyPersediaan");

    if (!tbody) return;

    try {

        tbody.innerHTML = `
            <tr>
                <td colspan="8">
                    Memuat data...
                </td>
            </tr>
        `;

        const response = await fetch(
            "/api/akuntansi/mapping_jurnal/persediaan"
        );

        const result = await response.json();

        if (!result.success) {

            tbody.innerHTML = `
                <tr>
                    <td colspan="8">
                        Data tidak ditemukan
                    </td>
                </tr>
            `;

            return;
        }

        tbody.innerHTML = "";

        result.data.forEach((row, index) => {

            let aksiHtml = "";

            if (
                typeof CAN_EDIT !== "undefined" &&
                CAN_EDIT
            ) {
                aksiHtml += `
                    <img
                        src="${ICON_PENCIL}"
                        class="action-icon"
                        title="Edit"
                        onclick="editMappingPersediaan(${row.id})"
                    >
                `;
            }

            if (
                typeof CAN_DELETE !== "undefined" &&
                CAN_DELETE
            ) {
                aksiHtml += `
                    <img
                        src="${ICON_HAPUS}"
                        class="action-icon danger"
                        title="Hapus"
                        onclick="deleteMappingPersediaan(${row.id})"
                    >
                `;
            }

            tbody.innerHTML += `
                <tr>

                    <td>${index + 1}</td>

                    <td>${row.transaksi_nama || "-"}</td>

                    <td>${row.ruangan_nama || "-"}</td>

                    <td>${row.kategori_obat || "-"}</td>

                    <td>${row.coa_debit || "-"}</td>

                    <td>${row.coa_kredit || "-"}</td>

                    <td>
                        <span class="${
                            row.status
                                ? "status-active"
                                : "status-nonaktif"
                        }">
                            ${
                                row.status
                                    ? "Aktif"
                                    : "Nonaktif"
                            }
                        </span>
                    </td>

                    <td>
                        ${aksiHtml}
                    </td>

                </tr>
            `;

        });

    }
    catch (err) {

        console.error(err);

        tbody.innerHTML = `
            <tr>
                <td colspan="8">
                    Gagal memuat data
                </td>
            </tr>
        `;

    }

}

// ======================================================
// EDIT
// ======================================================
async function editMappingTindakan(id) {

    if (!CAN_EDIT) return;

    // =====================================
    // RESET FORM
    // =====================================
    document.getElementById(
        "mapping_tindakan_id"
    ).value = "";

    document.getElementById(
        "mapping_ruangan"
    ).value = "";

    document.getElementById(
        "mapping_kode_tindakan"
    ).value = "";

    document.getElementById(
        "mapping_nama_tindakan"
    ).value = "";

    document.getElementById(
        "mapping_jurnal_jenis_id"
    ).value = "";

    document.getElementById(
        "mapping_coa_debit"
    ).value = "";

    document.getElementById(
        "mapping_coa_kredit"
    ).value = "";

    document.getElementById(
        "coa_debit_input"
    ).value = "";

    document.getElementById(
        "coa_kredit_input"
    ).value = "";

    // =====================================
    // SET ID
    // =====================================
    document.getElementById(
        "mapping_tindakan_id"
    ).value = id;

    try {

        const response = await fetch(
            `/api/akuntansi/mapping_jurnal/tindakan/${id}`
        );

        const result = await response.json();

        if (result.success) {

            document.getElementById(
                "mapping_ruangan"
            ).value =
                result.data.ruangan_nama || "";

            document.getElementById(
                "mapping_kode_tindakan"
            ).value =
                result.data.tindakan_kode || "";

            document.getElementById(
                "mapping_nama_tindakan"
            ).value =
                result.data.tindakan_nama || "";

            document.getElementById(
                "mapping_jurnal_jenis_id"
            ).value =
                result.data.jurnal_jenis_id || "";

            document.getElementById(
                "mapping_coa_debit"
            ).value =
                result.data.jurnal_coa_debit_id || "";

            document.getElementById(
                "mapping_coa_kredit"
            ).value =
                result.data.jurnal_coa_kredit_id || "";

            // kalau backend sudah kirim label COA
            if (result.data.coa_debit_label) {

                document.getElementById(
                    "coa_debit_input"
                ).value =
                    result.data.coa_debit_label;

            }

            if (result.data.coa_kredit_label) {

                document.getElementById(
                    "coa_kredit_input"
                ).value =
                    result.data.coa_kredit_label;

            }

        }

        document
            .getElementById(
                "popupCoaTindakan"
            )
            .classList.remove("hidden");

    }
    catch (err) {

        console.error(err);

        alert(
            "Gagal mengambil data mapping"
        );

    }

}
async function saveMappingCoaTindakan() {

    const payload = {

        tindakan_ruangan_map_id:
            Number(
                document.getElementById(
                    "mapping_tindakan_id"
                ).value
            ),

        jurnal_jenis_id:
            Number(
                document.getElementById(
                    "mapping_jurnal_jenis_id"
                ).value
            ),

        jurnal_coa_debit_id:
            Number(
                document.getElementById(
                    "mapping_coa_debit"
                ).value
            ),

        jurnal_coa_kredit_id:
            Number(
                document.getElementById(
                    "mapping_coa_kredit"
                ).value
            )

    };

    if (
        !payload.jurnal_coa_debit_id ||
        !payload.jurnal_coa_kredit_id
    ) {

        alert(
            "COA Debit dan COA Kredit wajib dipilih"
        );

        return;
    }

    try {

        const response = await fetch(
            "/api/akuntansi/mapping_jurnal/tindakan/save",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(payload)
            }
        );

        const result = await response.json();

        alert(
            result.message ||
            "Data berhasil disimpan"
        );

        if (result.success) {

            closeMappingCoaTindakan();

            loadMappingTindakan();

        }

    }
    catch (err) {

        console.error(err);

        alert(
            "Terjadi kesalahan saat menyimpan data"
        );

    }

}

function editMappingPersediaan(id) {

    if (!CAN_EDIT) return;

    console.log("Edit persediaan:", id);

}

// ======================================================
// DELETE
// ======================================================

function deleteMappingTindakan(id) {

    if (!CAN_DELETE) return;

    console.log("Delete tindakan:", id);

}

function deleteMappingPersediaan(id) {

    if (!CAN_DELETE) return;

    console.log("Delete persediaan:", id);

}

// ======================================================
// SAVE
// ======================================================

function saveMappingTindakan() {

    if (!CAN_ADD && !CAN_EDIT) return;

    console.log("Save tindakan");

}

function saveMappingPersediaan() {

    if (!CAN_ADD && !CAN_EDIT) return;

    console.log("Save persediaan");

}


function closeMappingCoaTindakan() {

    document
        .getElementById("popupCoaTindakan")
        ?.classList.add("hidden");

}


// ======================================================
// AUTOCOMPLETE COA DEBIT
// ======================================================

const coaDebitInput =
    document.getElementById("coa_debit_input");

const coaDebitHidden =
    document.getElementById("mapping_coa_debit");

const coaDebitBox =
    document.getElementById("coa_debit_suggestions");

if (coaDebitInput) {

    coaDebitInput.addEventListener("input", async () => {

        const search =
            coaDebitInput.value.trim();

        if (!search) {

            coaDebitBox.innerHTML = "";
            coaDebitBox.style.display = "none";

            return;
        }

        const response = await fetch(
            `/api/akuntansi/mapping_jurnal/coa/search?search=${encodeURIComponent(search)}`
        );

        const data = await response.json();

        coaDebitBox.innerHTML = "";

        data.forEach(item => {

            const div =
                document.createElement("div");

            div.className =
                "suggestion-item";

            div.innerText =
                item.label;

            div.onclick = () => {

                coaDebitInput.value =
                    item.label;

                coaDebitHidden.value =
                    item.id;

                coaDebitBox.innerHTML = "";
                coaDebitBox.style.display = "none";
            };

            coaDebitBox.appendChild(div);

        });

        coaDebitBox.style.display =
            data.length ? "block" : "none";

    });

}

// ======================================================
// AUTOCOMPLETE COA KREDIT
// ======================================================

const coaKreditInput =
    document.getElementById("coa_kredit_input");

const coaKreditHidden =
    document.getElementById("mapping_coa_kredit");

const coaKreditBox =
    document.getElementById("coa_kredit_suggestions");

if (coaKreditInput) {

    coaKreditInput.addEventListener("input", async () => {

        const search =
            coaKreditInput.value.trim();

        if (!search) {

            coaKreditBox.innerHTML = "";
            coaKreditBox.style.display = "none";

            return;
        }

        const response = await fetch(
            `/api/akuntansi/mapping_jurnal/coa/search?search=${encodeURIComponent(search)}`
        );

        const data = await response.json();

        coaKreditBox.innerHTML = "";

        data.forEach(item => {

            const div =
                document.createElement("div");

            div.className =
                "suggestion-item";

            div.innerText =
                item.label;

            div.onclick = () => {

                coaKreditInput.value =
                    item.label;

                coaKreditHidden.value =
                    item.id;

                coaKreditBox.innerHTML = "";
                coaKreditBox.style.display = "none";
            };

            coaKreditBox.appendChild(div);

        });

        coaKreditBox.style.display =
            data.length ? "block" : "none";

    });

}

async function loadMasterJurnalJenis() {

    const select =
        document.getElementById(
            "mapping_jurnal_jenis_id"
        );

    if (!select) return;

    try {

        const response = await fetch(
            "/api/akuntansi/mapping_jurnal/master/jurnal_jenis"
        );

        const result = await response.json();

        select.innerHTML =
            '<option value="">Pilih Jenis Jurnal</option>';

        result.data.forEach(item => {

            select.innerHTML += `
                <option value="${item.id}">
                    ${item.nama}
                </option>
            `;

        });

    }
    catch (err) {

        console.error(err);

    }

}