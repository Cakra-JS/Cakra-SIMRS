document.addEventListener("DOMContentLoaded", () => {

    const btnTampilkan = document.getElementById("btnTampilkan");
    const inputSearch = document.getElementById("filterSearch");

    btnTampilkan.addEventListener("click", loadHargaObat);

    inputSearch.addEventListener("keyup", (e) => {
        if (e.key === "Enter") {
            loadHargaObat();
        }
    });

});


/* =========================
   LOAD DATA HARGA OBAT
========================= */
async function loadHargaObat() {

    const search = document.getElementById("filterSearch").value.trim();
    const ruanganId = document.getElementById("filterRuangan").value;

    const tbody = document.getElementById("listHargaObat");
    const emptyState = document.getElementById("emptyState");

    tbody.innerHTML = "";
    emptyState.style.display = "none";


    const params = new URLSearchParams();

    if (ruanganId) {
        params.append("ruangan_id", ruanganId);
    }

    if (search) {
        params.append("search", search);
    }

    const url = "/api/laporan/persediaan/batch?" + params.toString();

    try {

        const response = await fetch(url);

        if (!response.ok) {
            throw new Error("Gagal memuat laporan harga obat");
        }

        const data = await response.json();

        if (!Array.isArray(data) || data.length === 0) {
            emptyState.style.display = "block";
            return;
        }

        data.forEach((row, index) => {

            const tr = document.createElement("tr");

            tr.innerHTML = `
                <td>${row.no ?? index + 1}</td>
                <td>${row.ruangan_nama ?? "-"}</td>
                <td>${row.kode_obat_alkes ?? "-"}</td>
                <td>${row.nama_obat_alkes ?? "-"}</td>
                <td>${row.nomor_batch ?? "-"}</td>
                <td>${formatDate(row.exp_date)}</td>

                <td style="text-align:right">${formatNumber(row.qty_sisa)}</td>
                <td style="text-align:right">${formatNumber(row.harga_beli)}</td>
                <td style="text-align:right">${row.margin ?? 0}%</td>
                <td style="text-align:right">${row.ppn ?? 0}%</td>
                <td style="text-align:right">${formatNumber(row.harga_jual)}</td>
                <td style="text-align:right">${formatNumber(row.nilai_batch)}</td>
                
            `;

            tbody.appendChild(tr);

        });

    } catch (error) {

        console.error("ERROR LOAD HARGA OBAT:", error);
        alert("Terjadi kesalahan saat memuat laporan harga obat");

    }

}


/* =========================
   FORMAT NUMBER
========================= */
function formatNumber(value) {

    const num = Number(value || 0);
    return num.toLocaleString("id-ID");

}


/* =========================
   FORMAT DATE
========================= */
function formatDate(dateString) {

    if (!dateString) return "-";

    const date = new Date(dateString);

    return date.toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric"
    });

}


/* =========================
   LOAD RUANGAN
========================= */
function loadRuangan() {

    fetch("/api/gudang_farmasi/mutasi_obat/ruangan")
        .then(res => res.json())
        .then(data => {

            const select = document.getElementById("filterRuangan");

            select.innerHTML = `<option value="">-- Semua Ruangan --</option>`;

            data.forEach(r => {

                const opt = document.createElement("option");

                opt.value = r.id;
                opt.textContent = r.text;

                select.appendChild(opt);

            });

        })
        .catch(err => {
            console.error("Gagal load ruangan:", err);
        });

}


/* =========================
   INIT PAGE
========================= */
document.addEventListener("DOMContentLoaded", () => {

    document.getElementById("emptyState").style.display = "block";

    loadRuangan();

});



document.addEventListener("DOMContentLoaded", () => {

    const btnPdf = document.getElementById("btnPdf");
    const btnExcel = document.getElementById("btnExcel");

    if (btnPdf) {
        btnPdf.addEventListener("click", () => {
            exportBatch("pdf");
        });
    }

    if (btnExcel) {
        btnExcel.addEventListener("click", () => {
            exportBatch("excel");
        });
    }

});


function exportBatch(type) {

    const search = document.getElementById("filterSearch").value.trim();
    const ruanganId = document.getElementById("filterRuangan").value;

    const params = new URLSearchParams();

    if (search) params.append("search", search);
    if (ruanganId) params.append("ruangan_id", ruanganId);

    const url = `/api/laporan/persediaan/batch/export/${type}?${params.toString()}`;

    window.open(url, "_blank");

}