/* ======================================
   INIT
====================================== */
document.addEventListener("DOMContentLoaded", () => {

    const today = new Date().toLocaleDateString("en-CA", {
        timeZone: "Asia/Jakarta"
    });

    const start = document.getElementById("filterStart");
    const end = document.getElementById("filterEnd");

    if (start) start.value = today;
    if (end) end.value = today;

    loadData();

    document.getElementById("filterStart").addEventListener("change", loadData);
    document.getElementById("filterEnd").addEventListener("change", loadData);
    document.getElementById("filterSearch").addEventListener("keyup", debounce(loadData, 500));
});


/* ======================================
   LOAD DATA
====================================== */
function loadData(){

    const params = new URLSearchParams({

        start_date : document.getElementById("filterStart")?.value || "",
        end_date   : document.getElementById("filterEnd")?.value || "",
        search     : document.getElementById("filterSearch")?.value || "",
        instalasi  : document.getElementById("filterInstalasi")?.value || "",
        ruangan    : document.getElementById("filterRuangan")?.value || "",
        dokter     : document.getElementById("filterDokter")?.value || ""

    });

    fetch(`/api/kasir/pendapatan_pasien/list?${params.toString()}`)
    .then(res => res.json())
    .then(data => {

        renderTable(data);
        renderSummary(data);

    })
    .catch(err => {

        console.error("LOAD ERROR", err);

    });

}


/* ======================================
   RENDER TABLE
====================================== */
function renderTable(rows){

    const tbody = document.getElementById("pendapatanTableBody");
    const emptyState = document.getElementById("emptyState");

    tbody.innerHTML = "";

    if(!rows || rows.length === 0){

        if(emptyState) emptyState.style.display = "block";
        return;

    }

    if(emptyState) emptyState.style.display = "none";

    rows.forEach((row,index)=>{

        const tr = document.createElement("tr");

        tr.innerHTML = `
            <td>${index+1}</td>
            <td>${formatTanggal(row.tanggal)}</td>
            <td>${row.no_pembayaran}</td>
            <td>${row.no_rm}</td>
            <td>${row.nama_pasien}</td>
            <td>${row.instalasi}</td>
            <td>${row.ruangan}</td>
            <td>${row.dokter}</td>

            <td class="nominal">${formatRupiah(row.total_tindakan)}</td>
            <td class="nominal">${formatRupiah(row.total_obat)}</td>
            <td class="nominal">${formatRupiah(row.total_pelayanan)}</td>
            <td class="nominal minus">${formatRupiah(row.diskon)}</td>
            <td class="nominal">${formatRupiah(row.pembulatan)}</td>

            <td class="nominal plus">${formatRupiah(row.tunai)}</td>
            <td class="nominal plus">${formatRupiah(row.transfer)}</td>
            <td class="nominal plus">${formatRupiah(row.qris)}</td>

            <td class="nominal">${formatRupiah(row.klaim_bpjs)}</td>
            <td class="nominal">${formatRupiah(row.klaim_asuransi)}</td>

            <td class="nominal plus">${formatRupiah(row.total)}</td>

            <td>${row.users}</td>
        `;

        tbody.appendChild(tr);

    });

}


/* ======================================
   SUMMARY TOTAL
====================================== */
function renderSummary(rows){

    let totalTindakan = 0;
    let totalObat = 0;
    let totalPelayanan = 0;
    let totalDiskon = 0;
    let totalPembulatan = 0;

    let totalTunai = 0;
    let totalTransfer = 0;
    let totalQris = 0;

    let totalBPJS = 0;
    let totalAsuransi = 0;

    let totalPendapatan = 0;


    rows.forEach(r=>{

        totalTindakan += Number(r.total_tindakan || 0);
        totalObat += Number(r.total_obat || 0);
        totalPelayanan += Number(r.total_pelayanan || 0);
        totalDiskon += Number(r.diskon || 0);
        totalPembulatan += Number(r.pembulatan || 0);

        totalTunai += Number(r.tunai || 0);
        totalTransfer += Number(r.transfer || 0);
        totalQris += Number(r.qris || 0);

        totalBPJS += Number(r.klaim_bpjs || 0);
        totalAsuransi += Number(r.klaim_asuransi || 0);

        totalPendapatan += Number(r.total || 0);

    });


    setText("sumTindakan", totalTindakan);
    setText("sumObat", totalObat);
    setText("sumPelayanan", totalPelayanan);
    setText("sumDiskon", totalDiskon);
    setText("sumPembulatan", totalPembulatan);

    setText("sumTunai", totalTunai);
    setText("sumTransfer", totalTransfer);
    setText("sumQris", totalQris);

    setText("sumBPJS", totalBPJS);
    setText("sumAsuransi", totalAsuransi);

    setText("sumTotal", totalPendapatan);

}


/* ======================================
   HELPER
====================================== */
function setText(id,val){

    const el = document.getElementById(id);
    if(el) el.innerText = formatRupiah(val);

}

function formatRupiah(v){

    return new Intl.NumberFormat("id-ID",{
        style:"currency",
        currency:"IDR"
    }).format(Number(v || 0));

}

function formatTanggal(v){

    if(!v) return "-";

    return v.replace("T"," ").substring(0,16);

}

function debounce(fn,delay){

    let t;

    return (...args)=>{

        clearTimeout(t);

        t = setTimeout(()=>fn.apply(this,args),delay);

    }

}

function exportPDF(){

    const params = new URLSearchParams({

        start_date : document.getElementById("filterStart")?.value || "",
        end_date   : document.getElementById("filterEnd")?.value || "",
        search     : document.getElementById("filterSearch")?.value || "",
        instalasi  : document.getElementById("filterInstalasi")?.value || "",
        ruangan    : document.getElementById("filterRuangan")?.value || "",
        dokter     : document.getElementById("filterDokter")?.value || "",
        cara_bayar : document.getElementById("filterCaraBayar")?.value || ""

    });

    const url = `/api/kasir/pendapatan_pasien/export_pdf?${params.toString()}`;

    window.open(url,"_blank");

}