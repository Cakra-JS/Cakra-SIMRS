let _poSearchTimer = null;

function escPo(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

function getCurrentKunjunganIdPo() {
    return typeof currentKunjunganID !== "undefined" ? currentKunjunganID : null;
}

window.loadPemberianObat = async function (kunjunganId) {
    const kid = kunjunganId || getCurrentKunjunganIdPo();
    if (!kid) return;

    const container = document.getElementById("pemberianObatMatrixContainer");
    const badge = document.getElementById("badgePemberianObatCount");
    const alergiInp = document.getElementById("po_catatan_alergi");

    try {
        const res = await fetch(`/api/rawat_darurat/pemberian_obat/${kid}`);
        const data = await res.json();
        if (!data.success) return;

        const items = data.items || [];
        const dates = data.dates || [];
        const pasien = data.pasien || {};

        if (badge) {
            badge.textContent = items.length;
            badge.className = `ews-risk-badge ${items.length > 0 ? "ews-risk-low" : "ews-risk-none"}`;
        }
        if (alergiInp) {
            alergiInp.value = pasien.alergi_raw || "";
        }

        if (!container) return;
        if (!items.length) {
            container.innerHTML = `<div class="ews-empty">Belum ada daftar obat pada Catatan Pemberian Obat (RM. 023). Klik <strong>+ Tambah Obat</strong> atau <strong>📥 Tarik dari E-Resep</strong>.</div>`;
            return;
        }

        const displayDates = dates.length ? dates : [new Date().toISOString().slice(0, 10)];
        const groups = [
            { code: "INJEKSI", label: "Injeksi" },
            { code: "PO", label: "P/O (Per Oral)" },
            { code: "LAIN_LAIN", label: "Lain-lain" },
        ];

        const headerDatesHtml = displayDates.map(d => `<th style="min-width:135px;">Tgl: ${escPo(d)}</th>`).join("");
        let bodyHtml = "";

        groups.forEach((grp) => {
            const grpItems = items.filter((it) => it.kelompok_rute === grp.code);
            bodyHtml += `
                <tr style="background:#e2e8f0;">
                    <td colspan="${5 + displayDates.length}" style="font-weight:700; color:#0f172a; padding:6px 10px;">
                        ${escPo(grp.label)} (${grpItems.length})
                    </td>
                </tr>
            `;
            if (!grpItems.length) {
                bodyHtml += `
                    <tr>
                        <td colspan="${5 + displayDates.length}" style="text-align:center; color:#94a3b8; font-style:italic; padding:8px;">
                            Belum ada item ${escPo(grp.label)}
                        </td>
                    </tr>
                `;
                return;
            }

            grpItems.forEach((it, idx) => {
                const dateCells = displayDates.map((tgl) => {
                    const dayLogs = (it.logs || []).filter((l) => l.tanggal === tgl);
                    if (!dayLogs.length) {
                        return `<td style="text-align:center; color:#cbd5e1;">-</td>`;
                    }
                    const chips = dayLogs.map((l) => {
                        let bg = "#dcfce7", fg = "#166534", bd = "#86efac";
                        if (l.status_pemberian === "DITUNDA") { bg = "#fef3c7"; fg = "#92400e"; bd = "#fcd34d"; }
                        if (l.status_pemberian === "DITOLAK") { bg = "#fee2e2"; fg = "#991b1b"; bd = "#fca5a5"; }
                        const title = `${l.status_pemberian} oleh ${l.petugas}${l.catatan ? " — " + l.catatan : ""}`;
                        return `
                            <span title="${escPo(title)}" style="display:inline-flex; align-items:center; gap:4px; padding:2px 6px; margin:2px; border-radius:6px; background:${bg}; color:${fg}; border:1px solid ${bd}; font-size:11.5px;">
                                <strong>${escPo(l.jam)}</strong>
                                <span>(${escPo(l.paraf)})</span>
                                <button type="button" onclick="hapusLogPemberian(${l.log_id})" style="border:none; background:transparent; color:${fg}; cursor:pointer; font-weight:700; padding:0 2px;" title="Hapus log">&times;</button>
                            </span>
                        `;
                    }).join("");
                    return `<td style="vertical-align:top; padding:4px;">${chips}</td>`;
                }).join("");

                bodyHtml += `
                    <tr>
                        <td style="text-align:center;">${idx + 1}</td>
                        <td><strong>${escPo(it.nama_obat)}</strong></td>
                        <td>${escPo(it.dosis || "-")}</td>
                        ${dateCells}
                        <td style="font-size:12px; color:#475569;">${escPo(it.keterangan || "-")}</td>
                        <td style="text-align:center; white-space:nowrap;">
                            <button type="button" class="sk-btn-mini" onclick="openCatatLogPemberianModal(${it.jadwal_id}, '${escPo(it.nama_obat)}')">+ Jam</button>
                            <button type="button" class="sk-btn-mini" style="background:#fee2e2; color:#991b1b; border-color:#fca5a5;" onclick="hapusJadwalPemberian(${it.jadwal_id})" title="Hapus item obat">🗑</button>
                        </td>
                    </tr>
                `;
            });
        });

        container.innerHTML = `
            <div style="overflow-x:auto;">
                <table class="sk-table" style="font-size:12.5px;">
                    <thead>
                        <tr>
                            <th style="width:40px; text-align:center;">No</th>
                            <th style="min-width:170px;">Nama Obat</th>
                            <th style="min-width:100px;">Dosis</th>
                            ${headerDatesHtml}
                            <th style="min-width:110px;">Ket.</th>
                            <th style="width:110px; text-align:center;">Aksi</th>
                        </tr>
                    </thead>
                    <tbody>${bodyHtml}</tbody>
                </table>
            </div>
        `;
    } catch (err) {
        console.error("loadPemberianObat error:", err);
    }
};

window.openCatatLogPemberianModal = function (jadwalId, namaObat) {
    const modal = document.getElementById("modalCatatPemberianLog");
    if (!modal) return;
    const now = new Date();
    document.getElementById("po_log_jadwal_id").value = jadwalId;
    document.getElementById("po_log_obat_label").textContent = namaObat || "Obat";
    document.getElementById("po_log_tanggal").value = now.toISOString().slice(0, 10);
    document.getElementById("po_log_jam").value = now.toTimeString().slice(0, 5);
    document.getElementById("po_log_status").value = "DIBERIKAN";
    document.getElementById("po_log_catatan").value = "";
    modal.classList.remove("hidden");
};

window.hapusJadwalPemberian = async function (jadwalId) {
    if (!confirm("Hapus item obat beserta seluruh catatan jam pemberiannya?")) return;
    const res = await fetch(`/api/rawat_darurat/pemberian_obat/jadwal/${jadwalId}`, { method: "DELETE" });
    const data = await res.json();
    if (data.success) window.loadPemberianObat();
};

window.hapusLogPemberian = async function (logId) {
    if (!confirm("Hapus catatan jam pemberian ini?")) return;
    const res = await fetch(`/api/rawat_darurat/pemberian_obat/log/${logId}`, { method: "DELETE" });
    const data = await res.json();
    if (data.success) window.loadPemberianObat();
};

document.addEventListener("DOMContentLoaded", () => {
    document.getElementById("btnTogglePemberianObatSubtab")?.addEventListener("click", () => {
        const poBlock = document.getElementById("pemberianObatBlock");
        const ewsBlock = document.getElementById("ewsObservasiBlock");
        const soapPane = document.getElementById("cpptSoapPane");
        const btnPo = document.getElementById("btnTogglePemberianObatSubtab");
        const btnEws = document.getElementById("btnToggleEwsSubtab");
        if (!poBlock || !soapPane) return;

        const openingPo = poBlock.classList.contains("hidden");
        if (openingPo) {
            poBlock.classList.remove("hidden");
            ewsBlock?.classList.add("hidden");
            soapPane.classList.add("hidden");
            btnPo?.classList.remove("soap-action-outline");
            btnPo?.classList.add("soap-action-primary");
            btnEws?.classList.remove("soap-action-primary");
            btnEws?.classList.add("soap-action-outline");
            window.loadPemberianObat();
        } else {
            poBlock.classList.add("hidden");
            soapPane.classList.remove("hidden");
            btnPo?.classList.remove("soap-action-primary");
            btnPo?.classList.add("soap-action-outline");
        }
    });

    document.getElementById("btnSimpanAlergiPemberian")?.addEventListener("click", async () => {
        const kid = getCurrentKunjunganIdPo();
        if (!kid) return;
        const catatan_alergi = document.getElementById("po_catatan_alergi")?.value.trim() || "";
        const res = await fetch("/api/rawat_darurat/pemberian_obat/alergi", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ kunjungan_id: kid, catatan_alergi }),
        });
        const data = await res.json();
        if (data.success) {
            Swal?.fire("Tersimpan", "Catatan alergi pada lembar pemberian obat diperbarui.", "success");
        }
    });

    document.getElementById("btnTarikEresepPemberian")?.addEventListener("click", async () => {
        const kid = getCurrentKunjunganIdPo();
        if (!kid) return;
        const res = await fetch("/api/rawat_darurat/pemberian_obat/jadwal/tarik-eresep", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ kunjungan_id: kid }),
        });
        const data = await res.json();
        if (!data.success) {
            alert(data.message || "Gagal menarik E-Resep");
            return;
        }
        window.loadPemberianObat(kid);
    });

    document.getElementById("btnPemberianPrint")?.addEventListener("click", () => {
        const kid = getCurrentKunjunganIdPo();
        if (kid) window.open(`/klinik/print/pemberian-obat/${kid}`, "_blank");
    });

    // Modal Tambah Obat
    const modalObat = document.getElementById("modalTambahObatPemberian");
    document.getElementById("btnTambahObatPemberian")?.addEventListener("click", () => {
        document.getElementById("po_obat_id").value = "";
        document.getElementById("po_nama_obat").value = "";
        document.getElementById("po_kelompok_rute").value = "INJEKSI";
        document.getElementById("po_dosis").value = "";
        document.getElementById("po_keterangan").value = "";
        document.getElementById("po_obat_dropdown")?.classList.add("hidden");
        modalObat?.classList.remove("hidden");
    });
    document.getElementById("btnCloseModalObatPemberian")?.addEventListener("click", () => modalObat?.classList.add("hidden"));
    document.getElementById("btnBatalModalObatPemberian")?.addEventListener("click", () => modalObat?.classList.add("hidden"));

    const inpObat = document.getElementById("po_nama_obat");
    const ddObat = document.getElementById("po_obat_dropdown");
    inpObat?.addEventListener("input", () => {
        document.getElementById("po_obat_id").value = "";
        const q = inpObat.value.trim();
        clearTimeout(_poSearchTimer);
        if (q.length < 2) {
            ddObat?.classList.add("hidden");
            return;
        }
        _poSearchTimer = setTimeout(async () => {
            try {
                const res = await fetch(`/api/rawat_darurat/troli_emergency/obat/search?q=${encodeURIComponent(q)}`);
                const rows = await res.json();
                if (!Array.isArray(rows) || !rows.length) {
                    ddObat?.classList.add("hidden");
                    return;
                }
                ddObat.innerHTML = rows.slice(0, 12).map((o) => `
                    <div class="po-dd-item" data-id="${o.obat_id}" data-nama="${escPo(o.nama_obat)}" style="padding:8px 10px; cursor:pointer; border-bottom:1px solid #f1f5f9; font-size:12.5px;">
                        <strong>${escPo(o.nama_obat)}</strong>
                        <span style="color:#64748b; font-size:11px;">(${escPo(o.satuan || "Unit")})</span>
                    </div>
                `).join("");
                ddObat.querySelectorAll(".po-dd-item").forEach((el) => {
                    el.addEventListener("click", () => {
                        document.getElementById("po_obat_id").value = el.dataset.id;
                        inpObat.value = el.dataset.nama;
                        ddObat.classList.add("hidden");
                    });
                });
                ddObat.classList.remove("hidden");
            } catch (e) {
                console.error("po obat search error:", e);
            }
        }, 220);
    });

    document.getElementById("btnSimpanModalObatPemberian")?.addEventListener("click", async () => {
        const kid = getCurrentKunjunganIdPo();
        const obatId = document.getElementById("po_obat_id").value || null;
        const namaCustom = document.getElementById("po_nama_obat").value.trim();
        if (!kid || (!obatId && !namaCustom)) {
            alert("Nama obat wajib diisi.");
            return;
        }
        const res = await fetch("/api/rawat_darurat/pemberian_obat/jadwal/add", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                kunjungan_id: kid,
                obat_id: obatId ? Number(obatId) : null,
                nama_obat_custom: namaCustom,
                kelompok_rute: document.getElementById("po_kelompok_rute").value,
                dosis: document.getElementById("po_dosis").value.trim(),
                keterangan: document.getElementById("po_keterangan").value.trim(),
            }),
        });
        const data = await res.json();
        if (!data.success) {
            alert(data.message || "Gagal menambah item obat");
            return;
        }
        modalObat?.classList.add("hidden");
        window.loadPemberianObat(kid);
    });

    // Modal Catat Jam & Paraf
    const modalLog = document.getElementById("modalCatatPemberianLog");
    document.getElementById("btnCloseModalLogPemberian")?.addEventListener("click", () => modalLog?.classList.add("hidden"));
    document.getElementById("btnBatalModalLogPemberian")?.addEventListener("click", () => modalLog?.classList.add("hidden"));
    document.getElementById("btnSimpanModalLogPemberian")?.addEventListener("click", async () => {
        const jadwalId = Number(document.getElementById("po_log_jadwal_id").value);
        const jam = document.getElementById("po_log_jam").value;
        if (!jadwalId || !jam) {
            alert("Jam pemberian wajib diisi.");
            return;
        }
        const res = await fetch("/api/rawat_darurat/pemberian_obat/log/add", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                jadwal_id: jadwalId,
                tanggal_pemberian: document.getElementById("po_log_tanggal").value,
                jam_pemberian: jam,
                status_pemberian: document.getElementById("po_log_status").value,
                catatan: document.getElementById("po_log_catatan").value.trim(),
            }),
        });
        const data = await res.json();
        if (!data.success) {
            alert(data.message || "Gagal mencatat pemberian obat");
            return;
        }
        modalLog?.classList.add("hidden");
        window.loadPemberianObat();
    });
});
