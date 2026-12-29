let skActivePasien = null;

function escSk(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

function formatJenisKejadianLabel(kode) {
    const map = {
        KLL_TUNGGAL: "KLL Tunggal",
        KLL_GANDA: "KLL Ganda",
        KECELAKAAN_KERJA: "Kecelakaan Kerja",
        RUMAH_TANGGA: "Kecelakaan Rumah Tangga",
        GIGITAN_KERACUNAN_PENGANIAYAAN: "Gigitan / Keracunan / Penganiayaan",
        LAINNYA: "Lainnya",
    };
    return map[kode] || kode || "-";
}

function toggleJenisSubBoxes() {
    const selected = document.querySelector('input[name="sk_jenis_kejadian"]:checked')?.value || "";
    const boxKll = document.getElementById("skBoxKllPolisi");
    const boxDetail = document.getElementById("skBoxDetailJenis");
    const selKerja = document.getElementById("sk_jenis_kejadian_detail_select");
    const inpDetail = document.getElementById("sk_jenis_kejadian_detail");
    const lblDetail = document.getElementById("skDetailJenisLabel");

    boxKll?.classList.add("hidden");
    boxDetail?.classList.add("hidden");
    selKerja?.classList.add("hidden");

    if (selected === "KLL_TUNGGAL" || selected === "KLL_GANDA") {
        boxKll?.classList.remove("hidden");
    } else if (selected === "KECELAKAAN_KERJA") {
        boxDetail?.classList.remove("hidden");
        selKerja?.classList.remove("hidden");
        if (lblDetail) lblDetail.textContent = "Detail Kecelakaan Kerja (Dalam / Luar Jam & Rute Kerja)";
        if (inpDetail && !inpDetail.value) {
            inpDetail.value = selKerja?.value || "Di dalam jam dan rute kerja";
        }
    } else if (selected === "GIGITAN_KERACUNAN_PENGANIAYAAN" || selected === "LAINNYA") {
        boxDetail?.classList.remove("hidden");
        if (lblDetail) {
            lblDetail.textContent = selected === "GIGITAN_KERACUNAN_PENGANIAYAAN"
                ? "Sebutkan Jenisnya (Gigitan Hewan / Keracunan / Penganiayaan)"
                : "Sebutkan Jenis Kejadian Lainnya";
        }
    }
}

async function loadSuratKronologiList() {
    const tbody = document.getElementById("tbodySuratKronologi");
    if (!tbody) return;
    tbody.innerHTML = `<tr><td colspan="9" class="sk-empty">Memuat data kunjungan...</td></tr>`;

    const params = new URLSearchParams({
        tanggal_dari: document.getElementById("skStartDate")?.value || "",
        tanggal_sampai: document.getElementById("skEndDate")?.value || "",
        q: document.getElementById("skSearchInput")?.value.trim() || "",
        status: document.getElementById("skStatusFilter")?.value || "all",
        limit: document.getElementById("skLimit")?.value || "20",
    });

    try {
        const res = await fetch(`/api/rawat_darurat/surat_kronologi/list?${params.toString()}`);
        const data = await res.json();
        if (!data.success) {
            tbody.innerHTML = `<tr><td colspan="9" class="sk-empty">Gagal memuat data.</td></tr>`;
            return;
        }
        const rows = data.data || [];
        if (!rows.length) {
            tbody.innerHTML = `<tr><td colspan="9" class="sk-empty">Tidak ada data kunjungan pada filter ini.</td></tr>`;
            return;
        }

        tbody.innerHTML = rows.map((r, idx) => {
            let statusBadge = `<span class="sk-badge sk-badge-none">Belum Diisi</span>`;
            if (r.sudah_diisi) {
                statusBadge = `<span class="sk-badge sk-badge-ok">✓ Tersimpan</span>`;
            } else if (r.butuh_kronologi) {
                statusBadge = `<span class="sk-badge sk-badge-wajib">⚠️ Wajib BPJS</span>`;
            }

            const bpjsInfo = `
                <div><strong>${escSk(r.cara_bayar)}</strong></div>
                ${r.no_kartu ? `<div style="font-size:11.5px; color:#475569;">BPJS: ${escSk(r.no_kartu)}</div>` : ""}
                ${r.no_sep ? `<div style="font-size:11.5px; color:#0f766e;">SEP: ${escSk(r.no_sep)}</div>` : ""}
            `;

            const kejadianInfo = r.sudah_diisi
                ? `<div><strong>${escSk(formatJenisKejadianLabel(r.jenis_kejadian))}</strong></div>
                   <div style="font-size:11.5px; color:#475569;">${escSk(r.tanggal_kejadian || "-")} ${escSk(r.jam_kejadian || "")}</div>
                   <div style="font-size:11.5px; color:#64748b;">${escSk(r.lokasi_kejadian || "")}</div>`
                : `<span style="color:#94a3b8;">-</span>`;

            return `
                <tr>
                    <td style="text-align:center;">${idx + 1}</td>
                    <td><strong>${escSk(r.nomor_kunjungan)}</strong></td>
                    <td>${escSk(r.tanggal_kunjungan)}</td>
                    <td>${escSk(r.no_rm)}</td>
                    <td><strong>${escSk(r.nama_lengkap)}</strong></td>
                    <td>${bpjsInfo}</td>
                    <td>${kejadianInfo}</td>
                    <td>${statusBadge}</td>
                    <td>
                        <div class="sk-actions-cell">
                            <button type="button" class="sk-btn-primary" onclick="openSuratKronologiModal(${r.kunjungan_id})">
                                📝 ${r.sudah_diisi ? "Edit" : "Buat"}
                            </button>
                            ${r.sudah_diisi ? `<a href="/klinik/print/surat-kronologi/${r.kunjungan_id}" target="_blank" class="sk-btn-print">🖨️ Cetak</a>` : ""}
                        </div>
                    </td>
                </tr>
            `;
        }).join("");
    } catch (err) {
        console.error("loadSuratKronologiList error:", err);
        tbody.innerHTML = `<tr><td colspan="9" class="sk-empty">Terjadi kesalahan saat memuat data.</td></tr>`;
    }
}

window.openSuratKronologiModal = async function (kunjunganId) {
    const modal = document.getElementById("modalSuratKronologi");
    if (!modal || !kunjunganId) return;

    try {
        const res = await fetch(`/api/rawat_darurat/surat_kronologi/${kunjunganId}`);
        const data = await res.json();
        if (!data.success) {
            alert(data.message || "Gagal mengambil data kunjungan");
            return;
        }

        const p = data.pasien || {};
        const k = data.kronologi || {};
        skActivePasien = p;

        document.getElementById("sk_kunjungan_id").value = kunjunganId;
        document.getElementById("sk_p_norm").textContent = p.no_rm || "-";
        document.getElementById("sk_p_nama").textContent = p.nama_lengkap || "-";
        document.getElementById("sk_p_nokunj").textContent = p.nomor_kunjungan || "-";
        document.getElementById("sk_p_bayar").textContent = `${p.cara_bayar || "-"} / ${p.penjamin || "-"}`;

        document.getElementById("sk_no_kartu_bpjs").value = k.no_kartu_bpjs || "";
        document.getElementById("sk_no_sep").value = k.no_sep || "";

        document.getElementById("sk_pembuat_nama").value = k.pembuat_nama || "";
        document.getElementById("sk_pembuat_nik").value = k.pembuat_nik || "";
        document.getElementById("sk_pembuat_no_bpjs").value = k.pembuat_no_bpjs || "";
        document.getElementById("sk_pembuat_tgl_lahir").value = k.pembuat_tgl_lahir || "";
        document.getElementById("sk_pembuat_umur").value = k.pembuat_umur || "";
        document.getElementById("sk_pembuat_no_telp").value = k.pembuat_no_telp || "";
        document.getElementById("sk_pembuat_hubungan").value = k.pembuat_hubungan || "Pasien Sendiri";
        document.getElementById("sk_pembuat_alamat").value = k.pembuat_alamat || "";

        document.querySelectorAll('input[name="sk_jenis_kejadian"]').forEach((rb) => {
            rb.checked = rb.value === (k.jenis_kejadian || "");
        });
        document.getElementById("sk_ada_laporan_polisi").value = k.ada_laporan_polisi || "BELUM";
        document.getElementById("sk_nomor_laporan_polisi").value = k.nomor_laporan_polisi || "";
        document.getElementById("sk_jenis_kejadian_detail").value = k.jenis_kejadian_detail || "";
        document.getElementById("sk_tanggal_kejadian").value = k.tanggal_kejadian || "";
        document.getElementById("sk_jam_kejadian").value = k.jam_kejadian || "";
        document.getElementById("sk_lokasi_kejadian").value = k.lokasi_kejadian || "";
        document.getElementById("sk_uraian_kronologi").value = k.uraian_kronologi || "";

        document.getElementById("sk_kota_surat").value = k.kota_surat || "CILACAP";
        document.getElementById("sk_tanggal_surat").value = k.tanggal_surat || new Date().toISOString().slice(0, 10);
        document.getElementById("sk_nama_petugas").value = k.nama_petugas || "";

        toggleJenisSubBoxes();
        modal.classList.remove("hidden");
    } catch (err) {
        console.error("openSuratKronologiModal error:", err);
        alert("Gagal memuat form Surat Kronologi Kejadian");
    }
};

function closeSuratKronologiModal() {
    document.getElementById("modalSuratKronologi")?.classList.add("hidden");
}

async function saveSuratKronologi(andPrint = false) {
    const kunjunganId = Number(document.getElementById("sk_kunjungan_id").value);
    const jenis = document.querySelector('input[name="sk_jenis_kejadian"]:checked')?.value || "";
    const uraian = document.getElementById("sk_uraian_kronologi").value.trim();

    if (!jenis) {
        alert("Pilih jenis kejadian terlebih dahulu.");
        return;
    }
    if (!uraian) {
        alert("Uraian kronologi kejadian wajib diisi.");
        return;
    }

    const payload = {
        kunjungan_id: kunjunganId,
        no_kartu_bpjs: document.getElementById("sk_no_kartu_bpjs").value.trim(),
        no_sep: document.getElementById("sk_no_sep").value.trim(),
        pembuat_nama: document.getElementById("sk_pembuat_nama").value.trim(),
        pembuat_nik: document.getElementById("sk_pembuat_nik").value.trim(),
        pembuat_no_bpjs: document.getElementById("sk_pembuat_no_bpjs").value.trim(),
        pembuat_tgl_lahir: document.getElementById("sk_pembuat_tgl_lahir").value,
        pembuat_umur: document.getElementById("sk_pembuat_umur").value.trim(),
        pembuat_no_telp: document.getElementById("sk_pembuat_no_telp").value.trim(),
        pembuat_hubungan: document.getElementById("sk_pembuat_hubungan").value,
        pembuat_alamat: document.getElementById("sk_pembuat_alamat").value.trim(),
        jenis_kejadian: jenis,
        jenis_kejadian_detail: document.getElementById("sk_jenis_kejadian_detail").value.trim(),
        ada_laporan_polisi: document.getElementById("sk_ada_laporan_polisi").value,
        nomor_laporan_polisi: document.getElementById("sk_nomor_laporan_polisi").value.trim(),
        tanggal_kejadian: document.getElementById("sk_tanggal_kejadian").value,
        jam_kejadian: document.getElementById("sk_jam_kejadian").value,
        lokasi_kejadian: document.getElementById("sk_lokasi_kejadian").value.trim(),
        uraian_kronologi: uraian,
        kota_surat: document.getElementById("sk_kota_surat").value.trim(),
        tanggal_surat: document.getElementById("sk_tanggal_surat").value,
        nama_petugas: document.getElementById("sk_nama_petugas").value.trim(),
    };

    try {
        const res = await fetch("/api/rawat_darurat/surat_kronologi/save", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!data.success) {
            alert(data.message || "Gagal menyimpan Surat Kronologi");
            return;
        }
        closeSuratKronologiModal();
        loadSuratKronologiList();
        if (typeof window.evaluateSuratKronologiTrigger === "function") {
            window.evaluateSuratKronologiTrigger();
        }
        if (andPrint) {
            window.open(`/klinik/print/surat-kronologi/${kunjunganId}`, "_blank");
        }
    } catch (err) {
        console.error("saveSuratKronologi error:", err);
        alert("Terjadi kesalahan saat menyimpan Surat Kronologi.");
    }
}

document.addEventListener("DOMContentLoaded", () => {
    const today = new Date().toISOString().slice(0, 10);
    const startEl = document.getElementById("skStartDate");
    const endEl = document.getElementById("skEndDate");
    if (startEl && !startEl.value) startEl.value = today;
    if (endEl && !endEl.value) endEl.value = today;

    document.getElementById("btnRefreshSkList")?.addEventListener("click", loadSuratKronologiList);
    document.getElementById("skStatusFilter")?.addEventListener("change", loadSuratKronologiList);
    document.getElementById("skLimit")?.addEventListener("change", loadSuratKronologiList);
    document.getElementById("skSearchInput")?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") loadSuratKronologiList();
    });

    document.querySelectorAll('input[name="sk_jenis_kejadian"]').forEach((rb) => {
        rb.addEventListener("change", toggleJenisSubBoxes);
    });
    document.getElementById("sk_jenis_kejadian_detail_select")?.addEventListener("change", (e) => {
        const inp = document.getElementById("sk_jenis_kejadian_detail");
        if (inp) inp.value = e.target.value;
    });

    document.getElementById("btnSkCopyPasien")?.addEventListener("click", () => {
        if (!skActivePasien) return;
        document.getElementById("sk_pembuat_nama").value = skActivePasien.nama_lengkap || "";
        document.getElementById("sk_pembuat_nik").value = skActivePasien.nik || "";
        document.getElementById("sk_pembuat_no_bpjs").value = skActivePasien.no_kartu_bpjs || "";
        document.getElementById("sk_pembuat_tgl_lahir").value = skActivePasien.tanggal_lahir || "";
        document.getElementById("sk_pembuat_umur").value = skActivePasien.umur || "";
        document.getElementById("sk_pembuat_no_telp").value = skActivePasien.no_telepon || "";
        document.getElementById("sk_pembuat_alamat").value = skActivePasien.alamat || "";
        document.getElementById("sk_pembuat_hubungan").value = "Pasien Sendiri";
    });

    document.getElementById("btnCloseSkModal")?.addEventListener("click", closeSuratKronologiModal);
    document.getElementById("btnBatalSk")?.addEventListener("click", closeSuratKronologiModal);
    document.getElementById("btnSimpanSk")?.addEventListener("click", () => saveSuratKronologi(false));
    document.getElementById("btnSimpanCetakSk")?.addEventListener("click", () => saveSuratKronologi(true));

    loadSuratKronologiList();
});
