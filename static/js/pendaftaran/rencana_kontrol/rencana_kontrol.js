let DATA = [];

async function loadData() {
    try {
        const start = document.getElementById("filterStart").value;
        const end   = document.getElementById("filterEnd").value;
        const search = document.getElementById("filterSearch").value;

        let url = "/api/pendaftaran/rencana_kontrol/list?";

        if (start && end) {
            url += `start_date=${start}&end_date=${end}&`;
        }

        if (search) {
            url += `search=${encodeURIComponent(search)}`;
        }

        const res = await fetch(url);
        const data = await res.json();

        DATA = data;
        renderTable(DATA);

    } catch (err) {
        console.error("ERROR LOAD DATA:", err);
    }
}


function renderTable(data) {
    const tbody = document.getElementById("tableKontrolBody");
    tbody.innerHTML = "";

    if (!data.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="13" style="text-align:center; color:#888;">
                    Tidak ada data
                </td>
            </tr>
        `;
        return;
    }

    data.forEach((item, i) => {

        const kd = item.kunjungan_dari || {};
        const ks = item.kunjungan_sekarang || {};

        const statusBadge = item.sudah_daftar
            ? `<span style="color:green; font-weight:600;">✔ SUDAH</span>`
            : `<span style="color:red; font-weight:600;">✖ BELUM</span>`;

        tbody.innerHTML += `
            <tr>
                <td>${i + 1}</td>
                <td>${item.nomor_kontrol}</td>
                <td>${item.no_rm}</td>
                <td>${item.nama_pasien}</td>
                <td>${item.tanggal_kontrol}</td>

                <td>${item.cara_bayar}</td>
                <td>${item.penjamin}</td>

                <td>
                    <div><b>${kd.nomor}</b></div>
                    <div style="font-size:12px;">${kd.tanggal}</div>
                    <div style="font-size:12px;">${kd.ruangan}</div>
                    <div style="font-size:12px;">${kd.dokter}</div>
                </td>

                <td>${kd.nomor}</td>

                <td>
                    ${ks.nomor !== "-" ? ks.nomor : statusBadge}
                </td>

                <td>${item.dokter}</td>
                <td>${item.ruangan}</td>
                <td>${item.nomor_antrian}</td>

            </tr>
        `;
    });
}


/* ============================
   FILTER EVENTS
============================ */

document.getElementById("filterStart").addEventListener("change", loadData);
document.getElementById("filterEnd").addEventListener("change", loadData);

document.getElementById("filterSearch").addEventListener("keyup", function (e) {
    if (e.key === "Enter") loadData();
});


/* ============================
   INIT
============================ */

document.addEventListener("DOMContentLoaded", () => {

    const today = new Date();

    // format YYYY-MM-DD (format input type="date")
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');

    const todayStr = `${yyyy}-${mm}-${dd}`;

    document.getElementById("filterStart").value = todayStr;
    document.getElementById("filterEnd").value = todayStr;

    loadData();
});