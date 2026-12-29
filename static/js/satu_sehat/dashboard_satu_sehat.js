document.addEventListener("DOMContentLoaded", function () {
    const today = new Date().toLocaleDateString("en-CA");

    const startInput = document.getElementById("filterStart");
    const endInput = document.getElementById("filterEnd");

    startInput.value = today;
    endInput.value = today;

    loadData();
});

// ================================
// LOAD DATA
// ================================
async function loadData() {
    try {
        const start = document.getElementById("filterStart").value;
        const end = document.getElementById("filterEnd").value;
        const search = document.getElementById("filterSearch").value;
        const status = document.getElementById("filterStatus").value;

        const url = `/api/satusehat/dashboard?start=${start}&end=${end}&search=${search}&status=${status}`;

        showLoading();

        const res = await fetch(url);
        const data = await res.json();

        renderTable(data);

    } catch (err) {
        console.error(err);
        Swal.fire("Error", "Gagal load data", "error");
    } finally {
        hideLoading();
    }
}


// ================================
// RENDER TABLE (WITH GROUPING)
// ================================
function renderTable(data) {
    const tbody = document.getElementById("satusehatTableBody");
    const emptyState = document.getElementById("emptyState");

    tbody.innerHTML = "";

    if (!data || data.length === 0) {
        emptyState.style.display = "block";
        return;
    }

    emptyState.style.display = "none";

    // ================================
    // 🔥 GROUP BY KUNJUNGAN
    // ================================
    const map = {};

    data.forEach(item => {
        const key = item.kunjungan_id;

        if (!map[key]) {
            map[key] = { ...item };
        } else {
            // 🔥 merge status (success menang)
            Object.keys(item).forEach(k => {
                if (item[k] === "success") {
                    map[key][k] = "success";
                }
            });
        }
    });

    const groupedData = Object.values(map);

    // ================================
    // 🔥 RENDER
    // ================================
    groupedData.forEach((item, index) => {
        const row = `
            <tr>
                <td>${index + 1}</td>
                <td>${item.nomor_kunjungan || '-'}</td>
                <td>${item.no_rm || '-'}</td>
                <td>${item.nama_pasien || '-'}</td>

                <td>${renderStatus(item.encounter, item.kunjungan_id, 'encounter')}</td>
                <td>${renderStatus(item.condition, item.kunjungan_id, 'condition')}</td>
                <td>${renderStatus(item.allergy_obat, item.kunjungan_id, 'allergy_obat')}</td>
                <td>${renderStatus(item.allergy_makanan, item.kunjungan_id, 'allergy_makanan')}</td>    
                <td>${renderStatus(item.diagnosis, item.kunjungan_id, 'diagnosis')}</td>
                <td>${renderStatus(item.procedure, item.kunjungan_id, 'procedure')}</td>
                <td>${renderStatus(item.observation, item.kunjungan_id, 'observation')}</td>
                <td>${renderStatus(item.eresep, item.kunjungan_id, 'eresep')}</td>
                <td>${renderStatus(item.dispense, item.kunjungan_id, 'dispense')}</td>
                <td>${renderStatus(item.service_request, item.kunjungan_id, 'service_request')}</td>
                <td>${renderStatus(item.specimen, item.kunjungan_id, 'specimen')}</td>
                <td>${renderStatus(item.observation_lab, item.kunjungan_id, 'observation_lab')}</td>
                <td>${renderStatus(item.diagnostic_report, item.kunjungan_id, 'diagnostic_report')}</td>

                <td class="actions-cell">
                    <button class="btn-action" onclick="retry('${item.kunjungan_id}')">🔁</button>
                    <button class="btn-action" onclick="showDetail(${index})">📄</button>
                </td>
            </tr>
        `;
        tbody.innerHTML += row;
    });

    // 🔥 simpan data hasil grouping (biar detail sesuai)
    window.SATUSEHAT_DATA = groupedData;
}


// ================================
// STATUS BADGE
// ================================
function renderStatus(status, kunjunganId, type) {
    if (status === "success") {
        return `<span class="badge-status badge-success">SUCCESS</span>`;
    }

    if (status === "failed") {
        return `<span class="badge-status badge-failed">FAILED</span>`;
    }

    // 🔥 encounter klik
    if (type === "encounter") {
        return `
            <span class="badge-status badge-pending"
                style="cursor:pointer"
                onclick="sendEncounter('${kunjunganId}')">
                PENDING
            </span>
        `;
    }

    // 🔥 TAMBAH INI (condition klik)
    if (type === "condition") {
        return `
            <span class="badge-status badge-pending"
                style="cursor:pointer"
                onclick="sendCondition('${kunjunganId}')">
                PENDING
            </span>
        `;
    }

    if (type === "allergy_obat") {
        return `
            <span class="badge-status badge-pending"
                style="cursor:pointer"
                onclick="sendAllergyObat('${kunjunganId}')">
                PENDING
            </span>
        `;
    }
    
    if (type === "allergy_makanan") {
        return `
            <span class="badge-status badge-pending"
                style="cursor:pointer"
                onclick="sendAllergyMakanan('${kunjunganId}')">
                PENDING
            </span>
        `;
    }

    if (type === "diagnosis") {
        return `
            <span class="badge-status badge-pending"
                style="cursor:pointer"
                onclick="sendDiagnosis('${kunjunganId}')">
                PENDING
            </span>
        `;
    }

    if (type === "procedure") {
        return `
            <span class="badge-status badge-pending"
                style="cursor:pointer"
                onclick="sendProcedure('${kunjunganId}')">
                PENDING
            </span>
        `;
    }

    if (type === "observation") {
        return `
            <span class="badge-status badge-pending"
                style="cursor:pointer"
                onclick="sendObservation('${kunjunganId}')">
                PENDING
            </span>
        `;
    }

    if (type === "eresep") {
        return `
            <span class="badge-status badge-pending"
                style="cursor:pointer"
                onclick="sendEresep('${kunjunganId}')">
                PENDING
            </span>
        `;
    }

    if (type === "dispense") {
        return `
            <span class="badge-status badge-pending"
                style="cursor:pointer"
                onclick="sendDispense('${kunjunganId}')">
                PENDING
            </span>
        `;
    }

    if (type === "service_request") {
        return `
            <span class="badge-status badge-pending"
                style="cursor:pointer"
                onclick="sendServiceRequest('${kunjunganId}')">
                PENDING
            </span>
        `;
    }

    if (type === "specimen") {
        return `
            <span class="badge-status badge-pending"
                style="cursor:pointer"
                onclick="sendSpecimen('${kunjunganId}')">
                PENDING
            </span>
        `;
    }

    if (type === "observation_lab") {
        return `
            <span class="badge-status badge-pending"
                style="cursor:pointer"
                onclick="sendObservationLab('${kunjunganId}')">
                PENDING
            </span>
        `;
    }

    if (type === "diagnostic_report") {
        return `
            <span class="badge-status badge-pending"
                style="cursor:pointer"
                onclick="sendDiagnosticReport('${kunjunganId}')">
                PENDING
            </span>
        `;
    }

    return `<span class="badge-status badge-pending">PENDING</span>`;
}

// ================================
// RETRY
// ================================
async function retry(kunjunganId) {
    const confirm = await Swal.fire({
        title: "Kirim ulang?",
        text: "Data akan dikirim ulang ke SATUSEHAT",
        icon: "warning",
        showCancelButton: true,
        confirmButtonText: "Ya, kirim ulang"
    });

    if (!confirm.isConfirmed) return;

    try {
        showLoading("Mengirim ulang...");

        await fetch("/api/satusehat/retry", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ kunjungan_id: kunjunganId })
        });

        Swal.fire("Berhasil", "Data berhasil dikirim ulang", "success");

        loadData();

    } catch (err) {
        console.error(err);
        Swal.fire("Error", "Gagal kirim ulang", "error");
    } finally {
        hideLoading();
    }
}


// ================================
// DETAIL (MODAL)
// ================================
function showDetail(index) {
    const data = window.SATUSEHAT_DATA[index];

    const html = `
        <div style="text-align:left">
            <b>No Kunjungan:</b> ${data.nomor_kunjungan}<br><br>

            <b>Encounter:</b> ${data.encounter}<br>
            <b>Condition:</b> ${data.condition}<br>
            <b>Alergy Makanan:</b> ${data.allergy_makanan}<br>
            <b>Alergy Obat:</b> ${data.allergy_obat}<br>
            <b>Diagnosis:</b> ${data.diagnosis}<br>
            <b>Observation:</b> ${data.observation}<br>
            <b>E-Resep:</b> ${data.eresep}<br>
            <b>MedicationDispense:</b> ${data.dispense}<br>
        </div>
    `;

    Swal.fire({
        title: "Detail SATUSEHAT",
        html: html,
        icon: "info"
    });
}


// ================================
// LOADING
// ================================
function showLoading(text = "Loading...") {
    Swal.fire({
        title: text,
        allowOutsideClick: false,
        didOpen: () => {
            Swal.showLoading();
        }
    });
}

function hideLoading() {
    Swal.close();
}


// ================================
// EVENT LISTENER
// ================================
document.getElementById("btnReload").addEventListener("click", loadData);

document.getElementById("filterSearch").addEventListener("keyup", function () {
    debounceLoad();
});

document.getElementById("filterStatus").addEventListener("change", loadData);
document.getElementById("filterStart").addEventListener("change", loadData);
document.getElementById("filterEnd").addEventListener("change", loadData);


// ================================
// DEBOUNCE SEARCH
// ================================
let debounceTimer;
function debounceLoad() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
        loadData();
    }, 500);
}

// ================================
// KIRIM ENCOUNTER MANUAL
// ================================
async function sendEncounter(kunjunganId) {
    const confirm = await Swal.fire({
        title: "Kirim Encounter?",
        text: "Data akan dikirim ke SATUSEHAT",
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Kirim"
    });

    if (!confirm.isConfirmed) return;

    try {
        // 🔥 tampilkan loading
        Swal.fire({
            title: "Mengirim Encounter...",
            allowOutsideClick: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });

        const res = await fetch("/api/satusehat/encounter/send", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ kunjungan_id: kunjunganId })
        });

        const result = await res.json();

        // 🔥 close loading manual
        Swal.close();

        if (!res.ok) {
            throw new Error(
                typeof result === "object"
                    ? JSON.stringify(result, null, 2)
                    : result
            );
        }

        await Swal.fire({
            title: "Berhasil",
            text: result.message,
            icon: "success"
        });

        loadData();

    } catch (err) {
        console.error(err);

        // 🔥 pastikan loading ditutup dulu
        Swal.close();

        Swal.fire({
            title: "Gagal Kirim",
            html: `<pre style="text-align:left;white-space:pre-wrap">${err.message}</pre>`,
            icon: "error"
        });
    }
}


async function sendCondition(kunjungan_id) {

    const confirm = await Swal.fire({
        title: "Kirim Condition?",
        text: "Data akan dikirim ke SATUSEHAT",
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Kirim"
    });

    if (!confirm.isConfirmed) return;

    try {
        // 🔥 loading
        Swal.fire({
            title: "Mengirim Condition...",
            allowOutsideClick: false,
            didOpen: () => Swal.showLoading()
        });

        const res = await fetch("/api/satusehat/condition/send", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ kunjungan_id })
        });

        const json = await res.json();

        // 🔥 pastikan loading ditutup
        Swal.close();

        if (!res.ok) {
            throw new Error(json.detail || json.error || "Gagal kirim");
        }

        await Swal.fire({
            title: "Berhasil",
            text: json.message || "Condition berhasil dikirim",
            icon: "success"
        });

        loadData();

    } catch (e) {
        console.error(e);

        Swal.close();

        Swal.fire({
            title: "Gagal Kirim",
            html: `<div style="text-align:left">${e.message}</div>`,
            icon: "error"
        });
    }
}


async function sendDiagnosis(kunjunganId) {
    const confirm = await Swal.fire({
        title: "Kirim Diagnosis?",
        text: "Data akan dikirim ke SATUSEHAT",
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Kirim"
    });

    if (!confirm.isConfirmed) return;

    try {
        // 🔥 tampilkan loading (SAMA PERSIS)
        Swal.fire({
            title: "Mengirim Diagnosis...",
            allowOutsideClick: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });

        const res = await fetch("/api/satusehat/diagnosis/send", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ kunjungan_id: kunjunganId })
        });

        const result = await res.json();

        // 🔥 close loading manual
        Swal.close();

        if (!res.ok) {
            throw new Error(result.detail || result.error || "Gagal kirim");
        }

        await Swal.fire({
            title: "Berhasil",
            text: result.message,
            icon: "success"
        });

        loadData();

    } catch (err) {
        console.error(err);

        // 🔥 pastikan loading ditutup dulu
        Swal.close();

        Swal.fire({
            title: "Gagal Kirim",
            html: `<pre style="text-align:left;white-space:pre-wrap">${err.message}</pre>`,
            icon: "error"
        });
    }
}

async function sendProcedure(kunjunganId) {
    const confirm = await Swal.fire({
        title: "Kirim Procedure?",
        text: "Data ICD-9 akan dikirim ke SATUSEHAT",
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Kirim"
    });

    if (!confirm.isConfirmed) return;

    try {
        Swal.fire({
            title: "Mengirim Procedure...",
            allowOutsideClick: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });

        const res = await fetch("/api/satusehat/procedure/send", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ kunjungan_id: kunjunganId })
        });

        const result = await res.json();

        Swal.close();

        if (!res.ok) {
            throw new Error(result.detail || result.error || "Gagal kirim");
        }

        await Swal.fire({
            title: "Berhasil",
            text: result.message,
            icon: "success"
        });

        loadData();

    } catch (err) {
        console.error(err);
        Swal.close();

        Swal.fire({
            title: "Gagal Kirim",
            html: `<pre style="text-align:left;white-space:pre-wrap">${err.message}</pre>`,
            icon: "error"
        });
    }
}

async function sendObservation(kunjunganId) {
    const confirm = await Swal.fire({
        title: "Kirim Pemeriksaan Fisik?",
        text: "Data akan dikirim ke SATUSEHAT",
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Kirim"
    });

    if (!confirm.isConfirmed) return;

    try {
        // 🔥 loading (SAMA PERSIS)
        Swal.fire({
            title: "Mengirim Observation...",
            allowOutsideClick: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });

        const res = await fetch("/api/satusehat/observation/send", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ kunjungan_id: kunjunganId })
        });

        const result = await res.json();

        Swal.close();

        if (!res.ok) {
            throw new Error(
                typeof result.detail === "object"
                    ? JSON.stringify(result.detail, null, 2)
                    : (result.detail || result.error || "Gagal kirim")
            );
        }

        await Swal.fire({
            title: "Berhasil",
            text: result.message,
            icon: "success"
        });

        loadData();

    } catch (err) {
        console.error(err);

        Swal.close();

        Swal.fire({
            title: "Gagal Kirim",
            html: `<pre style="text-align:left;white-space:pre-wrap">${err.message}</pre>`,
            icon: "error"
        });
    }
}

async function sendEresep(kunjunganId) {
    const confirm = await Swal.fire({
        title: "Kirim E-Resep?",
        text: "Data akan dikirim ke SATUSEHAT",
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Kirim"
    });

    if (!confirm.isConfirmed) return;

    try {
        // 🔥 loading (SAMA PERSIS SEMUA)
        Swal.fire({
            title: "Mengirim E-Resep...",
            allowOutsideClick: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });

        const res = await fetch("/api/satusehat/eresep/send", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ kunjungan_id: kunjunganId })
        });

        const result = await res.json();

        // 🔥 close loading
        Swal.close();

        if (!res.ok) {
            throw new Error(result.detail || result.error || "Gagal kirim");
        }

        await Swal.fire({
            title: "Berhasil",
            text: result.message,
            icon: "success"
        });

        loadData();

    } catch (err) {
        console.error(err);

        Swal.close();

        Swal.fire({
            title: "Gagal Kirim",
            html: `<pre style="text-align:left;white-space:pre-wrap">${err.message}</pre>`,
            icon: "error"
        });
    }
}

async function sendAllergyObat(kunjunganId) {
    const confirm = await Swal.fire({
        title: "Kirim Alergi Obat?",
        text: "Data akan dikirim ke SATUSEHAT",
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Kirim"
    });

    if (!confirm.isConfirmed) return;

    try {
        // 🔥 loading (SAMA PERSIS)
        Swal.fire({
            title: "Mengirim Alergi Obat...",
            allowOutsideClick: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });

        const res = await fetch("/api/satusehat/allergy-obat/send", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ kunjungan_id: kunjunganId })
        });

        const result = await res.json();

        // 🔥 close loading
        Swal.close();

        if (!res.ok) {
            throw new Error(result.detail || result.error || "Gagal kirim");
        }

        await Swal.fire({
            title: "Berhasil",
            text: result.message || "Alergi obat berhasil dikirim",
            icon: "success"
        });

        loadData();

    } catch (err) {
        console.error(err);

        Swal.close();

        Swal.fire({
            title: "Gagal Kirim",
            html: `<pre style="text-align:left;white-space:pre-wrap">${err.message}</pre>`,
            icon: "error"
        });
    }
}

async function sendAllergyMakanan(kunjunganId) {
    const confirm = await Swal.fire({
        title: "Kirim Alergi Makanan?",
        text: "Data akan dikirim ke SATUSEHAT",
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Kirim"
    });

    if (!confirm.isConfirmed) return;

    try {
        // 🔥 loading (SAMA PERSIS)
        Swal.fire({
            title: "Mengirim Alergi Makanan...",
            allowOutsideClick: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });

        const res = await fetch("/api/satusehat/allergy-makanan/send", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ kunjungan_id: kunjunganId })
        });

        const result = await res.json();

        // 🔥 close loading
        Swal.close();

        if (!res.ok) {
            throw new Error(result.detail || result.error || "Gagal kirim");
        }

        await Swal.fire({
            title: "Berhasil",
            text: result.message || "Alergi makanan berhasil dikirim",
            icon: "success"
        });

        loadData();

    } catch (err) {
        console.error(err);

        Swal.close();

        Swal.fire({
            title: "Gagal Kirim",
            html: `<pre style="text-align:left;white-space:pre-wrap">${err.message}</pre>`,
            icon: "error"
        });
    }
}


async function sendDispense(kunjunganId) {
    const confirm = await Swal.fire({
        title: "Kirim Dispense?",
        text: "Data pemberian obat akan dikirim ke SATUSEHAT",
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Kirim"
    });

    if (!confirm.isConfirmed) return;

    try {
        // 🔥 loading (SAMA PERSIS)
        Swal.fire({
            title: "Mengirim Dispense...",
            allowOutsideClick: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });

        const res = await fetch("/api/satusehat/dispense/send", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ kunjungan_id: kunjunganId })
        });

        const result = await res.json();

        // 🔥 close loading
        Swal.close();

        if (!res.ok) {
            throw new Error(result.detail || result.error || "Gagal kirim");
        }

        await Swal.fire({
            title: "Berhasil",
            text: result.message || "Dispense berhasil dikirim",
            icon: "success"
        });

        loadData();

    } catch (err) {
        console.error(err);

        Swal.close();

        Swal.fire({
            title: "Gagal Kirim",
            html: `<pre style="text-align:left;white-space:pre-wrap">${err.message}</pre>`,
            icon: "error"
        });
    }
}

async function sendServiceRequest(kunjunganId) {
    const confirm = await Swal.fire({
        title: "Kirim Service Request?",
        text: "Order lab akan dikirim ke SATUSEHAT",
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Kirim"
    });

    if (!confirm.isConfirmed) return;

    try {
        // 🔥 loading (SAMA PERSIS)
        Swal.fire({
            title: "Mengirim Service Request...",
            allowOutsideClick: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });

        const res = await fetch("/api/satusehat/service-request/send", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ kunjungan_id: kunjunganId })
        });

        const result = await res.json();

        // 🔥 close loading
        Swal.close();

        if (!res.ok) {
            throw new Error(result.detail || result.error || "Gagal kirim");
        }

        await Swal.fire({
            title: "Berhasil",
            text: result.message || "Service Request berhasil dikirim",
            icon: "success"
        });

        loadData();

    } catch (err) {
        console.error(err);

        Swal.close();

        Swal.fire({
            title: "Gagal Kirim",
            html: `<pre style="text-align:left;white-space:pre-wrap">${err.message}</pre>`,
            icon: "error"
        });
    }
}

async function sendSpecimen(kunjunganId) {
    const confirm = await Swal.fire({
        title: "Kirim Specimen?",
        text: "Specimen akan dikirim ke SATUSEHAT",
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Kirim"
    });

    if (!confirm.isConfirmed) return;

    try {
        Swal.fire({
            title: "Mengirim Specimen...",
            allowOutsideClick: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });

        const res = await fetch("/api/satusehat/specimen/send", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ kunjungan_id: kunjunganId })
        });

        const result = await res.json();

        Swal.close();

        if (!res.ok) {
            throw new Error(result.detail || result.error || "Gagal kirim");
        }

        await Swal.fire({
            title: "Berhasil",
            text: result.message || "Specimen berhasil dikirim",
            icon: "success"
        });

        loadData();

    } catch (err) {
        console.error(err);

        Swal.close();

        Swal.fire({
            title: "Gagal Kirim",
            html: `<pre style="text-align:left;white-space:pre-wrap">${err.message}</pre>`,
            icon: "error"
        });
    }
}

function groupByKunjungan(data) {
    const map = {};

    data.forEach(item => {
        const key = item.kunjungan_id;

        if (!map[key]) {
            map[key] = { ...item };
        } else {
            // 🔥 merge status (kalau ada yang success → jadi success)
            Object.keys(item).forEach(k => {
                if (item[k] === "success") {
                    map[key][k] = "success";
                }
            });
        }
    });

    return Object.values(map);
}


async function sendObservationLab(kunjunganId) {
    const confirm = await Swal.fire({
        title: "Kirim Observation?",
        text: "Hasil lab akan dikirim ke SATUSEHAT",
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Kirim"
    });

    if (!confirm.isConfirmed) return;

    try {
        Swal.fire({
            title: "Mengirim Observation...",
            allowOutsideClick: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });

        const res = await fetch("/api/satusehat/observation-lab/send", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ kunjungan_id: kunjunganId })
        });

        const result = await res.json();

        Swal.close();

        if (!res.ok) {
            throw new Error(result.detail || result.error || "Gagal kirim");
        }

        await Swal.fire({
            title: "Berhasil",
            text: result.message || "Observation lab berhasil dikirim",
            icon: "success"
        });

        loadData();

    } catch (err) {
        console.error(err);

        Swal.close();

        Swal.fire({
            title: "Gagal Kirim",
            html: `<pre style="text-align:left;white-space:pre-wrap">${err.message}</pre>`,
            icon: "error"
        });
    }
}

async function sendDiagnosticReport(kunjunganId) {
    const confirm = await Swal.fire({
        title: "Kirim Diagnostic Report?",
        text: "Diagnostic report akan dikirim ke SATUSEHAT",
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Kirim"
    });

    if (!confirm.isConfirmed) return;

    try {
        // 🔥 loading (SAMA PERSIS)
        Swal.fire({
            title: "Mengirim Diagnostic Report...",
            allowOutsideClick: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });

        const res = await fetch("/api/satusehat/diagnostic-report/send", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ kunjungan_id: kunjunganId })
        });

        const result = await res.json();

        // 🔥 close loading
        Swal.close();

        if (!res.ok) {
            throw new Error(result.detail || result.error || "Gagal kirim");
        }

        await Swal.fire({
            title: "Berhasil",
            text: result.message || "Diagnostic report berhasil dikirim",
            icon: "success"
        });

        loadData();

    } catch (err) {
        console.error(err);

        Swal.close();

        Swal.fire({
            title: "Gagal Kirim",
            html: `<pre style="text-align:left;white-space:pre-wrap">${err.message}</pre>`,
            icon: "error"
        });
    }
}