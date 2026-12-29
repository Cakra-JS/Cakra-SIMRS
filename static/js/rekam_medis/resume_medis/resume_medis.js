document.addEventListener("DOMContentLoaded", function () {

    const searchInput = document.getElementById("searchPasienRM");
    const pasienList = document.getElementById("rmPasienList");
    const detailContainer = document.getElementById("rmDetail");
    const kunjunganList = document.getElementById("rmKunjunganList");
    const modal = document.getElementById("rmResumeModal");
    const closeBtn = document.getElementById("rmCloseModal");

    let debounceTimer;

    document.addEventListener("click", function (e) {

    const icon = e.target.closest(".rm-resume-icon");

    if (icon) {

        const kunjunganId = icon.dataset.id;
        const pasienId = icon.dataset.pasien;
        const poli = icon.dataset.poli;
        const tanggal = icon.dataset.tanggal;
        const dokter = icon.dataset.dokter;
        const cara = icon.dataset.cara;
        const ttd = icon.dataset.ttd;

        modal.classList.remove("hidden");
        document.body.style.overflow = "hidden";

        document.getElementById("rmModalBody").innerHTML = `
        
            <div class="resume-paper">
            <div class="resume-kode-form">
                        RM. 004/FORM/RM/VI/2022
                    </div>

                <!-- HEADER -->
                <div class="resume-header">
                    <div class="resume-klinik">
                        <div class="resume-logo-wrapper">
                            <img id="rmLogoRS" class="resume-logo" />
                        </div>
                        
                        <div class="resume-klinik-text">
                            <div class="klinik-title" id="rmNamaKlinik"></div>
                            <div class="klinik-alamat" id="rmAlamatKlinik"></div>
                            <div class="klinik-kelurahan" id="rmKelurahanKlinik"></div>
                        </div>
                    </div>


                    <div class="resume-identitas">
                    
                        <table>
                            <tr><td>No. RM</td><td id="rmModalNoRM"></td></tr>
                            <tr><td>Nama</td><td id="rmModalNamaPasien"></td></tr>
                            <tr><td>Tgl Lahir / Umur</td><td id="rmModalTglLahir"></td></tr>
                            <tr><td>Jenis Kelamin</td><td id="rmModalJenisKelamin"></td></tr>
                            <tr><td>Alamat</td><td id="rmModalAlamatPasien"></td></tr>
                        </table>
                    </div>
                </div>


                <!-- INFO KUNJUNGAN -->
                <table class="resume-table">
                    <tr class="resume-main-title">
                        <th colspan="4">
                            RESUME RAWAT JALAN (BUKTI PEMERIKSAAN)
                        </th>
                    </tr>
                    <tr>
                        <td width="20%">Poliklinik</td>
                        <td id="rmPoli"></td>
                        <td width="20%">Tanggal Periksa</td>
                        <td id="rmTanggal"></td>
                    </tr>
                    <tr>
                        <td>DPJP</td>
                        <td id="rmDokter"></td>
                        <td>Cara Bayar</td>
                        <td id="rmCaraBayar"></td>
                    </tr>
                </table>

                <!-- ANAMNESIS -->
                <table class="resume-table section">
                    <tr><th>ANAMNESIS</th></tr>
                    <tr>
                        <td id="rmAnamnesis"></td>
                    </tr>
                </table>

                <!-- PEMERIKSAAN -->
                <table class="resume-table section">
                    <tr><th>PEMERIKSAAN FISIK</th></tr>
                    <tr>
                        <td id="rmPemeriksaan"></td>
                    </tr>
                </table>

                <!-- LABORATORIUM -->
                <table class="resume-table section">
                    <tr>
                        <th>PEMERIKSAAN PENUNJANG</th>
                    </tr>
                    <tr>
                        <td id="rmLaboratorium">-</td>
                    </tr>
                </table>

                <!-- DIAGNOSIS -->
                <table class="resume-table section">
                    <tr>
                        <th width="70%">DIAGNOSIS UTAMA</th>
                        <th>KODE ICD-10</th>
                    </tr>
                    <tr>
                        <td id="rmDiagnosis"></td>
                        <td id="rmICDUtama"></td>
                    </tr>

                    <tr>
                        <th>DIAGNOSIS SEKUNDER</th>
                        <th>KODE ICD-10</th>
                    </tr>
                    <tr>
                        <td id="rmDiagnosisSekunder"></td>
                        <td id="rmICDSekunder"></td>
                    </tr>
                </table>

                <!-- TINDAKAN -->
                <table class="resume-table section">
                    <tr>
                        <th width="70%">TINDAKAN / PROSEDUR</th>
                        <th>KODE ICD-9 CM</th>
                    </tr>
                    <tr>
                        <td id="rmTindakan"></td>
                        <td id="rmICD9"></td>
                    </tr>
                </table>
                

                <!-- TERAPI -->
                <table class="resume-table section">
                    <tr>
                        <th>TERAPI / OBAT</th>
                    </tr>
                    <tr>
                        <td id="rmTerapi"></td>
                    </tr>
                </table>

                <!-- TINDAK LANJUT -->
                <table class="resume-table section">
                    <tr>
                        <th>TINDAK LANJUT</th>
                    </tr>
                    <tr>
                        <td id="rmTindakLanjut"></td>
                    </tr>
                </table>
                <!-- ================= TANDA TANGAN ================= -->
                <div class="ttd-wrapper">

                    <div class="ttd-header">
                        <div>
                            <span id="rmTtdKota">........</span>, 
                            <span id="rmTtdTanggal">.........</span>
                        </div>
                        <div>Dokter Penanggung Jawab,</div>
                    </div>

                    <div class="ttd-box" id="rmTtdBox"></div>

                    <div class="ttd-nama" id="rmTtdNama">
                        dr. .............
                    </div>

                    <div class="resume-action">
                        <button id="btnSimpanResume" class="btn-resume-save">
                            💾 Simpan Resume
                        </button>
                        <button id="btnPrintResume"
                                class="btn-resume-save btn-print-mode"
                                style="display:none;">
                            🖨 Print
                        </button>
                    </div>

                </div>


            </div>
        `;
        // ==========================================
        // EVENT PRINT (PASANG SEKALI SAJA)
        // ==========================================
        setTimeout(() => {
            const btnPrint = document.getElementById("btnPrintResume");
            if (btnPrint) {
                btnPrint.onclick = function () {
                    window.print();
                };
            }
        }, 0);

        
        // =====================================
        // FETCH PROFIL RS
        // =====================================
        fetch("/api/admin/profil_rs/get")
            .then(res => res.json())
            .then(response => {
                if (response.success && response.data) {
                    const rs = response.data;
        
                    document.getElementById("rmNamaKlinik").innerText = rs.nama_rs || "";
                    document.getElementById("rmAlamatKlinik").innerText = rs.alamat || "";
                    document.getElementById("rmKelurahanKlinik").innerText = rs.kelurahan_label || "";
                    if (rs.kelurahan_label) {
                        const parts = rs.kelurahan_label.split(",");
                        if (parts.length >= 3) {
                            document.getElementById("rmTtdKota").innerText = parts[2].trim();
                        }
                    }
        
                    if (rs.logo_icon) {
                        document.getElementById("rmLogoRS").src = rs.logo_icon;
                    }
                }
            })
            .catch(err => console.error("Gagal ambil profil RS:", err));
        
        
        // =====================================
        // FETCH DATA PASIEN / KUNJUNGAN
        // =====================================
        fetch(`/api/rekam_medis/pasien/${pasienId}/detail`)
        .then(res => res.json())
        .then(data => {

            document.getElementById("rmModalNoRM").innerText = data.no_rm || "-";
            document.getElementById("rmModalNamaPasien").innerText = data.nama || "-";
            document.getElementById("rmModalAlamatPasien").innerText = data.alamat || "-";
            document.getElementById("rmModalJenisKelamin").innerText = data.jk || "-";
            document.getElementById("rmPoli").innerText = poli || "-";
            if (tanggal) {

                const tgl = new Date(tanggal);
                        
                const hari = String(tgl.getDate()).padStart(2, '0');
                const bulan = String(tgl.getMonth() + 1).padStart(2, '0');
                const tahun = tgl.getFullYear();
                        
                const jam = String(tgl.getHours()).padStart(2, '0');
                const menit = String(tgl.getMinutes()).padStart(2, '0');
                        
                const formatTanggal = `${hari}-${bulan}-${tahun} ${jam}:${menit}`;
                        
                document.getElementById("rmTanggal").innerText = formatTanggal;
            } else {
                document.getElementById("rmTanggal").innerText = "-";
            }
            // ambil tanggal saja tanpa jam
            const tanggalAtas = document.getElementById("rmTanggal").innerText;
            const tanggalSaja = tanggalAtas.split(" ")[0];

            document.getElementById("rmTtdTanggal").innerText = tanggalSaja;
            document.getElementById("rmDokter").innerText = dokter || "-";
            document.getElementById("rmTtdNama").innerText = dokter || "-";
            document.getElementById("rmCaraBayar").innerText = cara || "-";
            const ttdBox = document.getElementById("rmTtdBox");

                if (ttd && ttd.trim() !== "") {

        ttdBox.innerHTML = `
            <img src="${ttd}" 
                 style="width:100%; height:100%; object-fit:contain;">
        `;

        } else {
        
            ttdBox.innerHTML = `
                <div style="position:relative; width:100%; height:100%;">
        
                    <div id="ttdPlaceholder" style="
                        position:absolute;
                        top:50%;
                        left:50%;
                        transform:translate(-50%, -50%);
                        text-align:center;
                        color:#888;
                        font-size:14px;
                        z-index:1;
                        pointer-events:none;
                    ">
                        <div><b>Belum ada Tanda Tangan</b></div>
                        <div>Silahkan Tanda Tangan Di Sini</div>
                    </div>
        
                    <canvas id="ttdCanvas"
                        style="
                            width:100%;
                            height:100%;
                            position:absolute;
                            top:0;
                            left:0;
                            z-index:2;
                        ">
                    </canvas>
        
                </div>
            `;
        
            const canvas = document.getElementById("ttdCanvas");
            const ctx = canvas.getContext("2d");
            const placeholder = document.getElementById("ttdPlaceholder");
        
            // === FIX SCALE supaya tidak offset ===
            const rectInit = canvas.getBoundingClientRect();
            canvas.width = rectInit.width;
            canvas.height = rectInit.height;
        
            ctx.lineWidth = 2.5;
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            ctx.strokeStyle = "#000";
        
            let drawing = false;
            let lastX = 0;
            let lastY = 0;
            let hasDrawn = false;
        
            function getPos(e) {
                const rect = canvas.getBoundingClientRect();
                const scaleX = canvas.width / rect.width;
                const scaleY = canvas.height / rect.height;
            
                return {
                    x: (e.clientX - rect.left) * scaleX,
                    y: (e.clientY - rect.top) * scaleY
                };
            }
        
            canvas.addEventListener("pointerdown", function(e) {
                e.preventDefault();
                drawing = true;
            
                if (!hasDrawn) {
                    placeholder.style.display = "none"; // 🔥 hilangkan tulisan saat mulai tanda tangan
                    hasDrawn = true;
                }
            
                const pos = getPos(e);
                lastX = pos.x;
                lastY = pos.y;
            
                ctx.beginPath();
                ctx.moveTo(lastX, lastY);
            });
        
            canvas.addEventListener("pointermove", function(e) {
                if (!drawing) return;
                e.preventDefault();
            
                const pos = getPos(e);
            
                const midX = (lastX + pos.x) / 2;
                const midY = (lastY + pos.y) / 2;
            
                ctx.quadraticCurveTo(lastX, lastY, midX, midY);
                ctx.stroke();
            
                lastX = pos.x;
                lastY = pos.y;
            });
        
            canvas.addEventListener("pointerup", function(e) {
                e.preventDefault();
                drawing = false;
                ctx.beginPath();
            });
        
            canvas.addEventListener("pointerleave", function() {
                drawing = false;
                ctx.beginPath();
            });
        
        }
            

            if (data.tgl_lahir) {

                const tgl = new Date(data.tgl_lahir);
                const today = new Date();

                let umur = today.getFullYear() - tgl.getFullYear();
                const m = today.getMonth() - tgl.getMonth();
                if (m < 0 || (m === 0 && today.getDate() < tgl.getDate())) {
                    umur--;
                }
            
                // 🔥 FORMAT DD-MM-YYYY
                const hari = String(tgl.getDate()).padStart(2, '0');
                const bulan = String(tgl.getMonth() + 1).padStart(2, '0');
                const tahun = tgl.getFullYear();
            
                const formatBaru = `${hari}-${bulan}-${tahun}`;
            
                document.getElementById("rmModalTglLahir").innerText =
                    formatBaru + " / " + umur + " Th";
            }
        })
        .catch(err => console.error("Gagal ambil detail pasien:", err));

       function loadResumeFromSOAP(kunjunganId) {

    fetch(`/api/klinik/soap/list/${kunjunganId}`)
        .then(res => res.json())
        .then(list => {

            if (!list || list.length === 0) {
                document.getElementById("rmAnamnesis").innerText = "-";
                document.getElementById("rmPemeriksaan").innerText = "-";
                document.getElementById("rmDiagnosis").innerText = "-";
                document.getElementById("rmICDUtama").innerText = "-";
                document.getElementById("rmDiagnosisSekunder").innerText = "-";
                document.getElementById("rmICDSekunder").innerText = "-";
                document.getElementById("rmTindakan").innerText = "-";
                document.getElementById("rmICD9").innerText = "-";
                document.getElementById("rmTerapi").innerText = "-";
                return;
            }

            // ======================
            // ANAMNESA
            // ======================

            const daftarAnamnesa = list.filter(s =>
                s.anamnesa && s.anamnesa.trim() !== ""
            );

            if (daftarAnamnesa.length === 0) {
                document.getElementById("rmAnamnesis").innerText = "-";
            }
            else if (daftarAnamnesa.length === 1) {
                document.getElementById("rmAnamnesis").innerText =
                    daftarAnamnesa[0].anamnesa;
            }
            else {
                document.getElementById("rmAnamnesis").innerHTML =
                    `<button id="btnPilihAnamnesa">Silakan pilih anamnesa</button>`;

                document.getElementById("btnPilihAnamnesa")
                    .addEventListener("click", function () {

                        const popupHtml = `
                            <div class="resume-popup-overlay">
                                <div class="resume-popup">
                                    <h3>Pilih Anamnesa</h3>
                                    <div class="resume-popup-list">
                                        ${daftarAnamnesa.map(soap => `
                                            <label class="resume-popup-item">
                                                <input type="checkbox" value="${soap.soap_id}">
                                                <b>${soap.tanggal_soap || "-"}</b><br>
                                                <small>${soap.anamnesa}</small>
                                            </label>
                                        `).join("")}
                                    </div>
                                    <div class="resume-popup-footer">
                                        <button id="btnGunakanAnamnesa">Gunakan</button>
                                        <button id="btnTutupPopup">Batal</button>
                                    </div>
                                </div>
                            </div>
                        `;

                        document.body.insertAdjacentHTML("beforeend", popupHtml);

                        document.getElementById("btnTutupPopup")
                            .onclick = () =>
                                document.querySelector(".resume-popup-overlay").remove();

                        document.getElementById("btnGunakanAnamnesa")
                            .onclick = () => {

                                const checked = document.querySelectorAll(
                                    ".resume-popup input[type=checkbox]:checked"
                                );

                                if (!checked.length) return;

                                let gabungan = [];

                                checked.forEach(c => {
                                    const soap = daftarAnamnesa.find(
                                        s => s.soap_id == c.value
                                    );
                                    if (soap) gabungan.push(soap.anamnesa);
                                });

                                document.getElementById("rmAnamnesis").innerHTML =
                                    gabungan.join("<br><br>");

                                document.querySelector(".resume-popup-overlay").remove();
                            };
                    });
            }

            // ======================
            // PEMERIKSAAN FISIK
            // ======================

            const daftarFisik = list.filter(s => {
                if (!s.fisik) return false;
                const f = s.fisik;
                        
                return f.td_sistolik || f.td_diastolik ||
                       f.nadi || f.rr || f.suhu || f.bb || f.tb ||
                       (f.catatan_fisik && f.catatan_fisik.trim() !== "");
            });

            if (daftarFisik.length === 0) {
                document.getElementById("rmPemeriksaan").innerText = "-";
            }
            else {
                const f = daftarFisik[daftarFisik.length - 1].fisik;

                let parts = [];

                if (f.td_sistolik || f.td_diastolik)
                parts.push(`TD ${f.td_sistolik || "-"} / ${f.td_diastolik || "-"}`);

                if (f.nadi) parts.push(`Nadi ${f.nadi}`);
                if (f.rr) parts.push(`RR ${f.rr}`);
                if (f.suhu)
                    parts.push(`Suhu ${Number(f.suhu).toFixed(2).replace(".", ",")}`);
                if (f.bb) parts.push(`BB ${f.bb}`);
                if (f.tb) parts.push(`TB ${f.tb}`);

                let html = parts.join(", ");

                if (f.catatan_fisik) {
                    html += `<br><br>${f.catatan_fisik.replace(/\n/g, "<br>")}`;
                }

                document.getElementById("rmPemeriksaan").innerHTML = html || "-";
            }

            // ======================
            // DIAGNOSA UTAMA
            // ======================

            const daftarUtama = list.flatMap(s =>
                (s.diagnosa10 || []).filter(d =>
                    d.kelompok?.toLowerCase() === "utama"
                )
            );

            if (daftarUtama.length) {
                const utama = daftarUtama[daftarUtama.length - 1];
                document.getElementById("rmDiagnosis").innerText = utama.nama || "-";
                document.getElementById("rmICDUtama").innerText = utama.kode || "-";
            } else {
                document.getElementById("rmDiagnosis").innerText = "-";
                document.getElementById("rmICDUtama").innerText = "-";
            }

            // ======================
            // DIAGNOSA SEKUNDER
            // ======================

            let sekunder = list.flatMap(s =>
                (s.diagnosa10 || []).filter(d =>
                    d.kelompok?.toLowerCase() === "sekunder"
                )
            );

            sekunder = sekunder.filter(
                (item, index, self) =>
                    index === self.findIndex(t => t.kode === item.kode)
            );

            document.getElementById("rmDiagnosisSekunder").innerHTML =
                sekunder.length
                    ? sekunder.map(d => `• ${d.nama}`).join("<br>")
                    : "-";

            document.getElementById("rmICDSekunder").innerHTML =
                sekunder.length
                    ? sekunder.map(d => d.kode).join("<br>")
                    : "-";

            // ======================
            // TINDAKAN (ICD 9)
            // ======================

            let tindakan = list.flatMap(s => s.diagnosa9 || []);

            tindakan = tindakan.filter(
                (item, index, self) =>
                    index === self.findIndex(t => t.kode === item.kode)
            );

            document.getElementById("rmTindakan").innerHTML =
                tindakan.length
                    ? tindakan.map(d => `• ${d.nama}`).join("<br>")
                    : "-";

            document.getElementById("rmICD9").innerHTML =
                tindakan.length
                    ? tindakan.map(d => d.kode).join("<br>")
                    : "-";

// ======================
// LABORATORIUM (FIXED)
// ======================

const labPromises = list.map(s =>
    fetch(`/api/klinik/soap/lab/${s.soap_id}`)
        .then(res => res.json())
        .then(lab => ({
            soap: s,
            lab: lab
        }))
        .catch(() => null)
);

Promise.all(labPromises).then(results => {

    const daftarLab = results.filter(r =>
        r && r.lab && r.lab.lab_sudah_proses && r.lab.groups?.length
    );

    // ❌ tidak ada lab
    if (daftarLab.length === 0) {
        document.getElementById("rmLaboratorium").innerText = "-";
        return;
    }

    // ✅ hanya 1 lab → langsung tampil detail
    if (daftarLab.length === 1) {

        const data = daftarLab[0].lab;

        let html = "";

        data.groups.forEach(group => {

            html += `<b>${group.nama_jenis}</b><br>`;

            group.pemeriksaan.forEach(p => {

                p.detail.forEach(d => {

                    html += `
                        • ${d.nama_detail} : 
                        ${d.nilai || ""} ${d.satuan || ""} 
                        (${d.nilai_normal || ""})
                        ${d.flag || ""}
                        <br>
                    `;
                });

            });

            html += "<br>";
        });

        document.getElementById("rmLaboratorium").innerHTML = html;
        return;
    }

    // 🔥 lebih dari 1 → tampil tombol pilih
    document.getElementById("rmLaboratorium").innerHTML =
        `<button id="btnPilihLab">Silakan pilih hasil lab</button>`;

    document.getElementById("btnPilihLab")
        .addEventListener("click", function () {

            const popupHtml = `
                <div class="resume-popup-overlay">
                    <div class="resume-popup">
                        <h3>Pilih Hasil Laboratorium</h3>

                        <div class="resume-popup-list">
                            ${daftarLab.map((r, i) => {

                            let preview = "";

                            r.lab.groups.forEach(group => {
                                group.pemeriksaan.forEach(p => {
                                    p.detail.forEach(d => {
                                        preview += `
                                            <div style="font-size:12px; margin-left:20px;">
                                                - ${d.nama_detail} :
                                                ${d.nilai || ""} ${d.satuan || ""}
                                                (${d.nilai_normal || ""})
                                                ${d.flag || ""}
                                            </div>
                                        `;
                                    });
                                });
                            });
                        
                            return `
                                <label class="resume-popup-item">
                                    <input type="checkbox" class="check-lab" value="${i}">
                                    <b>${r.soap.tanggal}</b><br>
                                    <small>${r.lab.nomor_order_lab || ""}</small>
                                    <div style="margin-top:6px;">
                                        ${preview}
                                    </div>
                                </label>
                            `;
                        }).join("")}
                        </div>

                        <div class="resume-popup-footer">
                            <button id="btnGunakanLab">Gunakan</button>
                            <button id="btnTutupPopup">Batal</button>
                        </div>
                    </div>
                </div>
            `;

            document.body.insertAdjacentHTML("beforeend", popupHtml);

            document.getElementById("btnTutupPopup")
                .onclick = () =>
                    document.querySelector(".resume-popup-overlay").remove();

            document.getElementById("btnGunakanLab")
    .onclick = () => {

        const selected = document.querySelectorAll(".check-lab:checked");

        if (!selected.length) return;

        let html = "";

        selected.forEach(cb => {

            const chosen = daftarLab[cb.value].lab;

            chosen.groups.forEach(group => {

                html += `<b>${group.nama_jenis}</b><br>`;

                group.pemeriksaan.forEach(p => {

                    p.detail.forEach(d => {

                        html += `
                            • ${d.nama_detail} :
                            ${d.nilai || ""} ${d.satuan || ""}
                            (${d.nilai_normal || ""})
                            ${d.flag || ""}
                            <br>
                        `;
                    });

                });

                html += "<br>";
            });

        });

        document.getElementById("rmLaboratorium").innerHTML = html;

        document.querySelector(".resume-popup-overlay").remove();
    };
        });

});

// ======================
// TERAPI / OBAT
// ======================

const daftarResep = list.filter(s => s.resep && s.resep.length > 0);

if (daftarResep.length === 0) {

    document.getElementById("rmTerapi").innerText = "-";

}
else if (daftarResep.length === 1) {

    const detail = daftarResep[0].resep;

    document.getElementById("rmTerapi").innerHTML =
        detail.map(r => {

            if (!r.is_racikan) {
                return `• ${r.nama} (${r.qty}) - ${r.signa}`;
            }

            return `
    • <b>${r.nama}</b> (${r.qty}) - ${r.signa}<br>
    ${r.items.map(i =>
        `&nbsp;&nbsp;&nbsp;&nbsp;- ${i.nama} (${i.qty})`
    ).join("<br>")}
`;

        }).join("<br>");

}
else {

    document.getElementById("rmTerapi").innerHTML =
        `<button id="btnPilihResep">Silakan pilih resep</button>`;

    // 🔥 EVENT BUTTON RESEP
    const btnResep = document.getElementById("btnPilihResep");

    if (btnResep) {
        btnResep.addEventListener("click", function () {

            const popupHtml = `
                <div class="resume-popup-overlay">
                    <div class="resume-popup">
                        <h3>Pilih Resep</h3>

                        <div class="resume-popup-list">
                            ${daftarResep.map((soap, i) => `
                                <div style="margin-bottom:15px;">
                                    <b>${soap.tanggal || "-"}</b><br><br>

                                    ${soap.resep.map((r, j) => {

    if (!r.is_racikan) {
        return `
            <label style="display:block;margin-bottom:6px;">
                <input type="checkbox"
                       class="check-obat"
                       data-parent="${i}"
                       data-obat="${j}">
                ${r.nama} (${r.qty}) - ${r.signa}
            </label>
        `;
    }

    // RACIKAN
    return `
        <div style="margin-bottom:10px;">
            <label style="font-weight:600;">
                <input type="checkbox"
                       class="check-obat"
                       data-parent="${i}"
                       data-obat="${j}">
                ${r.nama} (${r.qty}) - ${r.signa}
            </label>

            <div style="margin-left:20px;margin-top:4px;">
                ${r.items.map(item =>
                    `<div>- ${item.nama} (${item.qty})</div>`
                ).join("")}
            </div>
        </div>
    `;

}).join("")}
                                </div>
                            `).join("")}
                        </div>

                        <div class="resume-popup-footer">
                            <button id="btnGunakanResep">Gunakan</button>
                            <button id="btnTutupPopup">Batal</button>
                        </div>
                    </div>
                </div>
            `;

            document.body.insertAdjacentHTML("beforeend", popupHtml);

            // Tutup
            document.getElementById("btnTutupPopup")
                .addEventListener("click", function () {
                    document.querySelector(".resume-popup-overlay").remove();
                });

            // Gunakan

            document.getElementById("btnGunakanResep")
            .addEventListener("click", function () {
            
                let hasil = [];
            
                document.querySelectorAll(".check-obat:checked")
                    .forEach(cb => {
                    
                        const parent = cb.dataset.parent;
                        const indexObat = cb.dataset.obat;
                    
                        const soap = daftarResep[parent];
                        const obat = soap.resep[indexObat];
                    
                        // NON RACIKAN
                        if (!obat.is_racikan) {
                        
                            hasil.push(
                                `• ${obat.nama} (${obat.qty}) - ${obat.signa}`
                            );
                        
                        } 
                        // RACIKAN
                        else {
                        
                            let detailRacikan = `
                                • <b>${obat.nama}</b> (${obat.qty}) - ${obat.signa}
                                <div class="rm-terapi-detail">
                                    ${obat.items.map(i =>
                                        `- ${i.nama} (${i.qty})`
                                    ).join("<br>")}
                                </div>
                            `;
                                
                            hasil.push(detailRacikan);
                        }
                    
                    });
                
                if (!hasil.length) return;
                
                document.getElementById("rmTerapi").innerHTML =
                    hasil.join("<br>");
                
                document.querySelector(".resume-popup-overlay").remove();
            });

        });
    }

}

        })
        .catch(err => {
            console.error("Gagal ambil SOAP:", err);
        });
}
            // ==========================================
// SIMPAN RESUME
// ==========================================
setTimeout(() => {

    const btn = document.getElementById("btnSimpanResume");
    if (!btn) return;

    btn.addEventListener("click", function () {

        btn.disabled = true;

        // 🔥 Loading Swal
        Swal.fire({
            title: "Menyimpan Resume...",
            text: "Mohon tunggu sebentar",
            allowOutsideClick: false,
            allowEscapeKey: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });

        if (!icon.dataset.dokterid) {
    Swal.fire({
        icon: "error",
        title: "Error",
        text: "Dokter ID tidak ditemukan"
    });
    btn.disabled = false;
    return;
}

let ttdPath = "";

// kalau ada master ttd, kirim kosong saja
// backend yang akan ambil dari master
if (icon.dataset.ttd && icon.dataset.ttd.trim() !== "") {
    ttdPath = "";
}
// 🔥 kalau tidak ada dari master, cek canvas
const canvas = document.getElementById("ttdCanvas");
if (canvas) {
    const base64 = canvas.toDataURL("image/png");

    if (base64 && base64 !== "data:,") {
        ttdPath = base64;   // kirim base64 ke backend
    }
}

        const payload = {
            kunjungan_id: kunjunganId,
            pasien_id: pasienId,
            dokter_id: parseInt(icon.dataset.dokterid),
            ruangan_id: null,
            tanggal_resume: new Date().toISOString(),

            dokter_nama: document.getElementById("rmDokter")?.innerText,
            poli_nama: document.getElementById("rmPoli")?.innerText,
            cara_bayar_nama: document.getElementById("rmCaraBayar")?.innerText,

            anamnesis: document.getElementById("rmAnamnesis")?.innerHTML,
            pemeriksaan_fisik: document.getElementById("rmPemeriksaan")?.innerHTML,
            laboratorium: document.getElementById("rmLaboratorium")?.innerHTML,
            terapi: document.getElementById("rmTerapi")?.innerHTML,
            tindak_lanjut: document.getElementById("rmTindakLanjut")?.innerHTML,
            ttd_path: ttdPath,

            status: "final",
            users_id: 1,

            diagnosa: [],
            tindakan: []
        };

        // ======================
// DIAGNOSA UTAMA
// ======================
const diagUtamaEl = document.getElementById("rmDiagnosis");
const icdUtamaEl = document.getElementById("rmICDUtama");

if (diagUtamaEl && diagUtamaEl.innerText.trim() !== "-") {
    payload.diagnosa.push({
        jenis: "utama",
        nama_diagnosa: diagUtamaEl.innerText.trim(),
        kode_icd10: icdUtamaEl?.innerText.trim() || ""
    });
}

// ======================
// DIAGNOSA SEKUNDER
// ======================
const diagSekEl = document.getElementById("rmDiagnosisSekunder");
const icdSekEl = document.getElementById("rmICDSekunder");

if (diagSekEl && diagSekEl.innerText.trim() !== "-") {

    const namaList = diagSekEl.innerText.split("\n").filter(x => x.trim() !== "");
    const kodeList = icdSekEl.innerText.split("\n").filter(x => x.trim() !== "");

    namaList.forEach((n, i) => {
        payload.diagnosa.push({
            jenis: "sekunder",
            nama_diagnosa: n.replace("•", "").trim(),
            kode_icd10: kodeList[i]?.trim() || ""
        });
    });
}

// ======================
// TINDAKAN
// ======================
const tindakanEl = document.getElementById("rmTindakan");
const icd9El = document.getElementById("rmICD9");

if (tindakanEl && tindakanEl.innerText.trim() !== "-") {

    const namaList = tindakanEl.innerText.split("\n").filter(x => x.trim() !== "");
    const kodeList = icd9El.innerText.split("\n").filter(x => x.trim() !== "");

    namaList.forEach((n, i) => {
        payload.tindakan.push({
            nama_tindakan: n.replace("•", "").trim(),
            kode_icd9: kodeList[i]?.trim() || ""
        });
    });
}

console.log("PAYLOAD DIKIRIM:", payload);

        fetch("/api/rekam_medis/resume/save", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        })
        .then(res => res.json())
        .then(res => {

            Swal.close();

            if (res.success) {

    Swal.fire({
        icon: "success",
        title: "Berhasil",
        text: "Resume berhasil disimpan",
        timer: 1500,
        showConfirmButton: false
    });

    // 🔥 reload status dari DB supaya state sama seperti mode exists
    fetch(`/api/rekam_medis/resume/${kunjunganId}`)
        .then(r => r.json())
        .then(data => {

            if (data.exists) {

                loadResumeFromDB(data);

                const btnUpdate = document.getElementById("btnSimpanResume");
                if (btnUpdate) {
                    btnUpdate.innerHTML = "✏ Update Resume";
                    btnUpdate.classList.add("btn-update-mode");
                    btnUpdate.disabled = false;
                }

                const btnPrint = document.getElementById("btnPrintResume");
                if (btnPrint) {
                    btnPrint.style.display = "inline-block";
                }
                
            }
        });


            } else {

                Swal.fire({
                    icon: "error",
                    title: "Gagal",
                    text: "Gagal menyimpan resume"
                });

                btn.disabled = false;
            }

        })
        .catch(err => {

            Swal.close();
            console.error(err);

            Swal.fire({
                icon: "error",
                title: "Error",
                text: "Terjadi kesalahan sistem"
            });

            btn.disabled = false;
        });

    });

}, 0);

        
            // ======================
// CEK RESUME DULU
// ======================
fetch(`/api/rekam_medis/resume/${kunjunganId}`)
    .then(res => res.json())
    .then(data => {

       if (data.exists) {

    console.log("Load dari DB");
    loadResumeFromDB(data);

    // ====== tombol UPDATE ======
    const btnUpdate = document.getElementById("btnSimpanResume");
    if (btnUpdate) {
        btnUpdate.innerHTML = "✏ Update Resume";
        btnUpdate.style.display = "inline-block";
        btnUpdate.classList.add("btn-update-mode");
    }

    // ====== tombol PRINT ======
    const btnPrint = document.getElementById("btnPrintResume");
    if (btnPrint) {
        btnPrint.style.display = "inline-block";
    }



} else {

    console.log("Load dari SOAP");
    loadResumeFromSOAP(kunjunganId);

}

    });
                }
        });



        // Tutup modal
        closeBtn.addEventListener("click", function () {
            modal.classList.add("hidden");
            document.body.style.overflow = "auto";
        });

        // Klik luar modal untuk close
        modal.addEventListener("click", function (e) {
            if (e.target === modal) {
                modal.classList.add("hidden");
                document.body.style.overflow = "auto";
            }
        });
    // ==========================================
    // SEARCH PASIEN (AUTOCOMPLETE)
    // ==========================================
    searchInput.addEventListener("input", function () {
        const keyword = this.value.trim();

        clearTimeout(debounceTimer);

        if (keyword.length < 2) {
            pasienList.innerHTML = `<div class="rm-empty">Ketik minimal 2 huruf...</div>`;
            return;
        }

        debounceTimer = setTimeout(() => {
            fetch(`/api/rekam_medis/pasien/search?q=${keyword}`)
                .then(res => res.json())
                .then(data => renderPasienList(data))
                .catch(err => console.error(err));
        }, 400);
    });

    function renderPasienList(data) {
        pasienList.innerHTML = "";

        if (!data.length) {
            pasienList.innerHTML = `<div class="rm-empty">Pasien tidak ditemukan</div>`;
            return;
        }

        data.forEach(p => {
            const div = document.createElement("div");
            div.className = "rm-pasien-item";
            div.innerHTML = `
                <strong>${p.nama}</strong><br>
                <small>No RM: ${p.no_rm} | ${p.tgl_lahir || "-"} | ${p.jk}</small>
            `;
            div.onclick = () => loadPasienDetail(p.pasien_id);
            pasienList.appendChild(div);
        });
    }

    // ==========================================
    // LOAD DETAIL PASIEN
    // ==========================================
    function loadPasienDetail(pasien_id) {

        fetch(`/api/rekam_medis/pasien/${pasien_id}/detail`)
            .then(res => res.json())
            .then(data => {

                document.getElementById("rmNamaPasien").textContent = data.nama;
                document.getElementById("rmNoRM").textContent = data.no_rm;
                document.getElementById("rmTglLahir").textContent = data.tgl_lahir || "-";
                document.getElementById("rmJK").textContent = data.jk;

                detailContainer.classList.remove("hidden");

                loadRiwayatKunjungan(pasien_id);
            })
            .catch(err => console.error(err));
    }

    // ==========================================
    // LOAD RIWAYAT KUNJUNGAN
    // ==========================================
   function loadRiwayatKunjungan(pasien_id) {

    kunjunganList.innerHTML = `<div class="rm-empty">Loading...</div>`;

    fetch(`/api/rekam_medis/pasien/${pasien_id}/kunjungan`)
        .then(res => res.json())
        .then(data => {

            kunjunganList.innerHTML = "";

            if (!data.length) {
                kunjunganList.innerHTML = `<div class="rm-empty">Belum ada kunjungan</div>`;
                return;
            }

            data.forEach(k => {

                const card = document.createElement("div");
                card.className = "rm-kunjungan-card";

                card.innerHTML = `
                    <div class="rm-kunjungan-header">

                        <!-- LEFT -->
                        <div class="rm-kunjungan-left">
                            <div style="font-weight:700;">
                                ${k.nomor_kunjungan}
                            </div>
                            <div>
                                ${k.tanggal}
                            </div>
                            <div style="font-size:13px; color:#555;">
                                ${k.ruangan}
                            </div>
                        </div>

                        <!-- MIDDLE ICON -->
                        <div class="rm-kunjungan-middle">
                            <div 
                            class="rm-resume-icon"
                            data-id="${k.kunjungan_id}"
                            data-pasien="${k.pasien_id}"
                            data-poli="${k.ruangan}"
                            data-tanggal="${k.tanggal}"
                            data-dokter="${k.dokter}"
                            data-ttd="${k.tanda_tangan || ''}"
                            data-dokterid="${k.dokter_id}"
                            data-cara="${k.cara_bayar}"
                            data-umur="${k.umur}"
                            data-tooltip="Resume Medis Pasien">
                            🧾
                        </div>
                        </div>

                        <!-- RIGHT -->
                        <div class="rm-kunjungan-right">
                            ${k.dokter || "-"}
                        </div>

                    </div>

                    <div class="rm-soap-container" id="soap-${k.kunjungan_id}">
                        <div class="rm-empty">Loading SOAP...</div>
                    </div>
                `;

                kunjunganList.appendChild(card);

                loadSOAP(k.kunjungan_id);
            });
        })
        .catch(err => console.error(err));
}


    // ==========================================
    // LOAD SOAP (API KLINIK)
    // ==========================================
function loadSOAP(kunjungan_id) {

    fetch(`/api/klinik/soap/list/${kunjungan_id}`)
        .then(res => res.json())
        .then(data => {

            const container = document.getElementById(`soap-${kunjungan_id}`);
            container.innerHTML = "";

            if (!data.length) {
                container.innerHTML = `<div class="rm-empty">Tidak ada SOAP</div>`;
                return;
            }

            data.forEach(s => {

                const soapCard = document.createElement("div");
                soapCard.className = "rm-soap-card";

                soapCard.innerHTML = `
                    <div class="rm-soap-title">
                        SOAP - ${s.tanggal}
                    </div>

                    ${renderAlergi(s)}
                    ${renderAnamnesa(s)}
                    ${renderFisik(s.fisik)}
                    ${renderDiagnosa("Diagnosa ICD-10", s.diagnosa10)}
                    ${renderDiagnosa("Diagnosa ICD-9", s.diagnosa9)}
                    ${renderResep(s)}

                    <div class="rm-soap-section rm-soap-lab" data-soap-id="${s.soap_id}">
                        <div class="rm-empty">Loading Lab...</div>
                    </div>
                `;

                container.appendChild(soapCard);

                // 🔥 Load LAB per SOAP (SAMA SEPERTI KLINIK)
                loadLabBySOAP(
                    soapCard.querySelector(".rm-soap-lab"),
                    s.soap_id
                );
            });
        })
        .catch(err => console.error(err));
}


// ==========================================
// LOAD LAB PER SOAP (SAMA PERSIS KLINIK)
// ==========================================
async function loadLabBySOAP(container, soapId) {
    try {
        const res = await fetch(`/api/klinik/soap/lab/${soapId}`);
        const data = await res.json();

        if (!data) {
            container.innerHTML = "";
            return;
        }

        // ===============================
        // ✅ SUDAH VERIFIED (PAKAI groups)
        // ===============================
        if (data.lab_sudah_proses && data.groups && data.groups.length) {

            let html = `
                <div class="rm-soap-section">
                    <div class="rm-section-title">
                        <b>Laboratorium:</b>
                        <span class="badge-farmasi">
                            ✔ Sudah Di Verifikasi Laboratorium • ${data.nomor_order_lab}
                        </span>
                    </div>
            `;

            data.groups.forEach(group => {

                html += `<div style="margin-top:6px;"><b>${group.nama_jenis}</b></div>`;

                group.pemeriksaan.forEach(p => {

                    html += `
                        <div style="margin-top:4px; font-weight:600;">
                            ${p.nama_pemeriksaan}
                        </div>
                    `;

                    p.detail.forEach(d => {

                        let flagClass = "";
                        if (d.flag === "H") flagClass = "lab-high";
                        if (d.flag === "L") flagClass = "lab-low";
                        if (d.flag === "N") flagClass = "lab-normal";

                        html += `
                            <div class="lab-row ${flagClass}">
                                <div style="flex:2;">${d.nama_detail}</div>
                                <div style="flex:1; text-align:right;">
                                    ${d.nilai || ""} ${d.satuan || ""}
                                </div>
                                <div style="flex:1; text-align:right;">
                                    ${d.nilai_normal || ""}
                                </div>
                                <div style="width:25px; text-align:right;">
                                    ${d.flag || ""}
                                </div>
                            </div>
                        `;
                    });
                });
            });

            html += `</div>`;
            container.innerHTML = html;
            return;
        }

        // ===============================
        // ⏳ BELUM VERIFIED (PAKAI detail)
        // ===============================
        if (data.detail && data.detail.length) {

            container.innerHTML = `
                <div class="rm-soap-section">
                    <div class="rm-section-title">
                        <b>Laboratorium:</b>
                    </div>
                    <p>
                        ${data.detail.map(l =>
                            `• ${l.nama}`
                        ).join("<br>")}
                    </p>
                </div>
            `;
            return;
        }

        container.innerHTML = "";

    } catch (err) {
        console.error("LAB LOAD ERROR:", err);
        container.innerHTML = "";
    }
}




// ==========================================
// RENDER HELPERS
// ==========================================

function renderAlergi(s) {
    if (!s.alergi_makanan && !s.alergi_obat) return "";

    return `
        <div class="rm-soap-section">
            <b>Alergi:</b>
            <p>
                Obat: ${s.alergi_obat || "-"} <br>
                Makanan: ${s.alergi_makanan || "-"}
            </p>
        </div>
    `;
}

function renderAnamnesa(s) {
    if (!s.anamnesa) return "";

    return `
        <div class="rm-soap-section">
            <b>Anamnesa:</b>
            <p>${s.anamnesa}</p>
        </div>
    `;
}

function renderFisik(f) {
    if (!f) return "";

    const parts = [];

    if (f.td_sistolik || f.td_diastolik) {
        parts.push(`TD ${f.td_sistolik || "-"} / ${f.td_diastolik || "-"}`);
    }

    if (f.nadi) parts.push(`Nadi ${f.nadi}`);
    if (f.rr) parts.push(`RR ${f.rr}`);
    if (f.suhu) parts.push(`Suhu ${f.suhu}`);
    if (f.bb) parts.push(`BB ${f.bb}`);
    if (f.tb) parts.push(`TB ${f.tb}`);

    const vital = parts.join(", ");
    const catatan = f.catatan_fisik?.trim();

    if (!vital && !catatan) return "";

    return `
        <div class="rm-soap-section">
            <b>Pemeriksaan Fisik:</b>
            <p>
                ${vital ? vital : ""}
                ${catatan ? `<br><br>${catatan}` : ""}
            </p>
        </div>
    `;
}

function renderDiagnosa(title, list) {
    if (!list || !list.length) return "";

    return `
        <div class="rm-soap-section">
            <b>${title}:</b>
            <p>
                ${list.map(d => 
                    `• ${d.kode} - ${d.nama} (${d.kelompok})`
                ).join("<br>")}
            </p>
        </div>
    `;
}

function renderResep(s) {
    if (!s.resep || !s.resep.length) return "";

    return `
        <div class="rm-soap-section">
            <b>Resep:</b>
            ${
                s.resep_sudah_proses
                ? `<span class="badge-farmasi">
                        ✔ Sudah Di Verifikasi Farmasi • ${s.no_penjualan}
                   </span>`
                : ""
            }
            <div style="margin-top:6px;">
                ${s.resep.map(r => {

                    // NON RACIKAN
                    if (!r.is_racikan) {
                        return `<div>• ${r.nama} (${r.qty}) - ${r.signa}</div>`;
                    }

                    // RACIKAN
                    return `
                        <div>
                            • <b>${r.nama}</b> (${r.qty}) - ${r.signa}
                        </div>
                        <div class="rm-terapi-detail">
                            ${r.items.map(i =>
                                `<div>- ${i.nama} (${i.qty})</div>`
                            ).join("")}
                        </div>
                    `;

                }).join("")}
            </div>
        </div>
    `;
}

// ==========================================
// ISI RESUME DARI SOAP TERPILIH
// ==========================================
function isiResumeDariSoap(soap) {

    // =========================
    // ANAMNESIS
    // =========================
    document.getElementById("rmAnamnesis").innerText =
        soap.anamnesa || "-";

    // =========================
    // PEMERIKSAAN FISIK
    // =========================
    if (soap.fisik) {

        const f = soap.fisik;
        let parts = [];

        if (f.td_sistolik || f.td_diastolik)
            parts.push(`TD ${f.td_sistolik || "-"} / ${f.td_diastolik || "-"}`);

        if (f.nadi) parts.push(`Nadi ${f.nadi}`);
        if (f.rr) parts.push(`RR ${f.rr}`);
        if (f.suhu) parts.push(`Suhu ${f.suhu}`);
        if (f.bb) parts.push(`BB ${f.bb}`);
        if (f.tb) parts.push(`TB ${f.tb}`);

        document.getElementById("rmPemeriksaan").innerText =
            parts.length ? parts.join(", ") : "-";
    }


    // =========================
    // DIAGNOSA UTAMA
    // =========================
    if (soap.diagnosa10 && soap.diagnosa10.length > 0) {

        const utama = soap.diagnosa10.find(d =>
            d.kelompok && d.kelompok.toLowerCase() === "utama"
        );

        if (utama) {
            document.getElementById("rmDiagnosis").innerText =
                utama.nama || "-";

            document.getElementById("rmICDUtama").innerText =
                utama.kode || "-";
        } else {
            document.getElementById("rmDiagnosis").innerText = "-";
            document.getElementById("rmICDUtama").innerText = "-";
        }
        
    }
    }

});


// =============================
// LOAD RESUME DARI DATABASE
// =============================
function loadResumeFromDB(data) {

    const header = data.header;

    document.getElementById("rmDokter").innerText = header.dokter_nama;
    document.getElementById("rmPoli").innerText = header.poli_nama;
    document.getElementById("rmCaraBayar").innerText = header.cara_bayar_nama;

    document.getElementById("rmAnamnesis").innerHTML = header.anamnesis || "-";
    document.getElementById("rmPemeriksaan").innerHTML = header.pemeriksaan_fisik || "-";
    document.getElementById("rmLaboratorium").innerHTML = header.laboratorium || "-";
    document.getElementById("rmTerapi").innerHTML = header.terapi || "-";
    document.getElementById("rmTindakLanjut").innerHTML = header.tindak_lanjut || "-";

    // ===== Diagnosa =====
    const utama = data.diagnosa.find(d => d.jenis === "utama");
    const sekunder = data.diagnosa.filter(d => d.jenis === "sekunder");

    if (utama) {
        document.getElementById("rmDiagnosis").innerText = utama.nama_diagnosa;
        document.getElementById("rmICDUtama").innerText = utama.kode_icd10;
    } else {
        document.getElementById("rmDiagnosis").innerText = "-";
        document.getElementById("rmICDUtama").innerText = "-";
    }

    document.getElementById("rmDiagnosisSekunder").innerHTML =
        sekunder.length
            ? sekunder.map(d => `• ${d.nama_diagnosa}`).join("<br>")
            : "-";

    document.getElementById("rmICDSekunder").innerHTML =
        sekunder.length
            ? sekunder.map(d => d.kode_icd10).join("<br>")
            : "-";

    // ===== Tindakan =====
    document.getElementById("rmTindakan").innerHTML =
        data.tindakan.length
            ? data.tindakan.map(t => `• ${t.nama_tindakan}`).join("<br>")
            : "-";

    document.getElementById("rmICD9").innerHTML =
        data.tindakan.length
            ? data.tindakan.map(t => t.kode_icd9).join("<br>")
            : "-";

    // =====================================
    // 🔥 TANDA TANGAN DARI SNAPSHOT RESUME
    // =====================================
    const ttdBox = document.getElementById("rmTtdBox");

    if (header.ttd_path && header.ttd_path.trim() !== "") {

        ttdBox.innerHTML = `
            <img src="${header.ttd_path}" 
                 style="width:100%; height:100%; object-fit:contain;">
        `;

    } else {

        ttdBox.innerHTML = `
            <div style="text-align:center;color:#888;">
                Tidak ada tanda tangan
            </div>
        `;
    }
}