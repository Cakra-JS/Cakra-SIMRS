/* =====================================================
   LEMBAR OBSERVASI EWS (RM. 051/FORM/RM/VI/2022)
   ===================================================== */
function calcEwsClientScores() {
    const rrVal = document.getElementById("ews_rr")?.value;
    const spo2Val = document.getElementById("ews_spo2")?.value;
    const o2Val = document.getElementById("ews_o2")?.value === "1";
    const tdVal = document.getElementById("ews_td")?.value;
    const nadiVal = document.getElementById("ews_nadi")?.value;
    const kesVal = document.getElementById("ews_kesadaran")?.value || "A";
    const suhuVal = document.getElementById("ews_suhu")?.value;

    let sRr = 0;
    if (rrVal !== "" && rrVal !== undefined) {
        const rr = Number(rrVal);
        if (rr >= 25) sRr = 3;
        else if (rr >= 21) sRr = 2;
        else if (rr >= 12) sRr = 0;
        else if (rr >= 9) sRr = 1;
        else sRr = 3;
    }

    let sSpo2 = 0;
    if (spo2Val !== "" && spo2Val !== undefined) {
        const sp = Number(spo2Val);
        if (sp >= 96) sSpo2 = 0;
        else if (sp >= 94) sSpo2 = 1;
        else if (sp >= 92) sSpo2 = 2;
        else sSpo2 = 3;
    }

    const sO2 = o2Val ? 2 : 0;

    let sTd = 0;
    if (tdVal !== "" && tdVal !== undefined) {
        const td = Number(tdVal);
        if (td >= 220) sTd = 3;
        else if (td >= 111) sTd = 0;
        else if (td >= 101) sTd = 1;
        else if (td >= 91) sTd = 2;
        else sTd = 3;
    }

    let sNadi = 0;
    if (nadiVal !== "" && nadiVal !== undefined) {
        const nd = Number(nadiVal);
        if (nd >= 131) sNadi = 3;
        else if (nd >= 111) sNadi = 2;
        else if (nd >= 91) sNadi = 1;
        else if (nd >= 51) sNadi = 0;
        else if (nd >= 41) sNadi = 1;
        else sNadi = 3;
    }

    const sKes = kesVal === "A" ? 0 : 3;

    let sSuhu = 0;
    if (suhuVal !== "" && suhuVal !== undefined) {
        const sh = Number(suhuVal);
        if (sh >= 39.1) sSuhu = 2;
        else if (sh >= 38.1) sSuhu = 1;
        else if (sh >= 36.1) sSuhu = 0;
        else if (sh >= 35.1) sSuhu = 1;
        else sSuhu = 3;
    }

    const setBadge = (id, sc) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.textContent = sc;
        el.className = `ews-mini-sc ews-sc-${sc}`;
    };
    setBadge("ewsScRr", sRr);
    setBadge("ewsScSpo2", sSpo2);
    setBadge("ewsScO2", sO2);
    setBadge("ewsScTd", sTd);
    setBadge("ewsScNadi", sNadi);
    setBadge("ewsScKes", sKes);
    setBadge("ewsScSuhu", sSuhu);

    const total = sRr + sSpo2 + sO2 + sTd + sNadi + sKes + sSuhu;
    const totEl = document.getElementById("ewsPreviewTotal");
    if (totEl) {
        totEl.textContent = total;
        const cls = total >= 7 ? "ews-sc-3" : (total >= 5 ? "ews-sc-2" : (total >= 1 ? "ews-sc-1" : "ews-sc-0"));
        totEl.className = `ews-score-pill ${cls}`;
    }
}

async function loadEwsObservasi(kunjunganId) {
    const wrap = document.getElementById("ewsMatrixContainer");
    const riskBadge = document.getElementById("ewsRiskBadge");
    const alertStrip = document.getElementById("ewsAlertStrip");
    const alertText = document.getElementById("ewsAlertText");
    if (!wrap || !kunjunganId) return;

    try {
        const res = await fetch(`/api/rawat_darurat/ews/${kunjunganId}`);
        const json = await res.json();
        if (!json.success) return;

        const details = json.details || [];
        const badgeCount = document.getElementById("badgeEwsCount");
        if (badgeCount) {
            badgeCount.textContent = details.length;
            if (!details.length) {
                badgeCount.className = "ews-risk-badge ews-risk-none";
            } else {
                const last = details[details.length - 1];
                const has3 = [
                    last.skor_pernapasan, last.skor_saturasi, last.skor_oksigen,
                    last.skor_td_sistolik, last.skor_nadi, last.skor_kesadaran, last.skor_suhu
                ].some(s => Number(s) === 3);
                badgeCount.className = `ews-risk-badge ${(last.total_score >= 7 || has3) ? "ews-risk-high" : (last.total_score >= 1 ? "ews-risk-med" : "ews-risk-low")}`;
            }
        }
        if (!details.length) {
            if (riskBadge) {
                riskBadge.className = "ews-risk-badge ews-risk-none";
                riskBadge.textContent = "Belum Ada Observasi";
            }
            alertStrip?.classList.add("hidden");
            wrap.innerHTML = `<div class="ews-empty">Belum ada data observasi EWS pada kunjungan ini. Klik <strong>+ Tambah Observasi</strong> untuk mulai memantau.</div>`;
            return;
        }

        const latest = details[details.length - 1];
        const hasScore3 = [
            latest.skor_pernapasan, latest.skor_saturasi, latest.skor_oksigen,
            latest.skor_td_sistolik, latest.skor_nadi, latest.skor_kesadaran, latest.skor_suhu
        ].some(s => Number(s) === 3);

        if (riskBadge) {
            if (latest.total_score >= 7 || hasScore3) {
                riskBadge.className = "ews-risk-badge ews-risk-high";
                riskBadge.textContent = `Skor Terakhir: ${latest.total_score} (Risiko Tinggi${hasScore3 ? " • Ada Skor 3" : ""})`;
            } else if (latest.total_score >= 5) {
                riskBadge.className = "ews-risk-badge ews-risk-med";
                riskBadge.textContent = `Skor Terakhir: ${latest.total_score} (Risiko Sedang)`;
            } else if (latest.total_score >= 1) {
                riskBadge.className = "ews-risk-badge ews-risk-med";
                riskBadge.textContent = `Skor Terakhir: ${latest.total_score} (Risiko Rendah)`;
            } else {
                riskBadge.className = "ews-risk-badge ews-risk-low";
                riskBadge.textContent = `Skor Terakhir: 0 (Normal / Stabil)`;
            }
        }

        if (alertStrip && alertText) {
            if (latest.total_score >= 5 || hasScore3) {
                alertText.innerHTML = `<strong>⚠ Peringatan Klinis EWS:</strong> Observasi terakhir (${escRwy(latest.waktu_observasi)}) mencatat <strong>Total Score ${latest.total_score}</strong>${hasScore3 ? " dengan parameter skor 3" : ""}. Pertimbangkan eskalasi ke dokter DPJP / ICU.`;
                alertStrip.classList.remove("hidden");
            } else {
                alertStrip.classList.add("hidden");
            }
        }

        const scPill = (val, sc) => {
            const c = Number(sc) >= 3 ? "ews-sc-3" : (Number(sc) === 2 ? "ews-sc-2" : (Number(sc) === 1 ? "ews-sc-1" : "ews-sc-0"));
            return `${escRwy(val)} <span class="ews-score-pill ${c}">${sc}</span>`;
        };

        const headers = details.map(d =>
            `<th>${d.is_pengkajian_awal ? '<span style="background:#f59e0b; color:#fff; padding:1px 5px; border-radius:4px; font-size:10px;">Awal</span><br>' : ''}${escRwy(d.tgl_short)} ${escRwy(d.jam_short)}</th>`
        ).join("");

        const buildRow = (label, fn) => `<tr><td>${label}</td>${details.map(d => `<td>${fn(d)}</td>`).join("")}</tr>`;

        wrap.innerHTML = `
            <table class="ews-ui-table">
                <thead>
                    <tr>
                        <th style="min-width:155px;">Parameter EWS</th>
                        ${headers}
                    </tr>
                </thead>
                <tbody>
                    ${buildRow("Pernapasan (x/mnt)", d => scPill(d.pernapasan ?? "-", d.skor_pernapasan))}
                    ${buildRow("Saturasi Oksigen (%)", d => scPill(d.saturasi_oksigen ?? "-", d.skor_saturasi))}
                    ${buildRow("Pemberian Oksigen", d => scPill(d.pemberian_oksigen ? "Ya" : "Tidak", d.skor_oksigen))}
                    ${buildRow("TD Sistolik (mmHg)", d => scPill(d.td_sistolik ?? "-", d.skor_td_sistolik))}
                    ${buildRow("Nadi (x/mnt)", d => scPill(d.nadi ?? "-", d.skor_nadi))}
                    ${buildRow("Kesadaran (AVPU)", d => scPill(d.kesadaran_kode || "A", d.skor_kesadaran))}
                    ${buildRow("Suhu (°C)", d => scPill(d.suhu ?? "-", d.skor_suhu))}
                    <tr style="background:#f8fafc; font-weight:700;">
                        <td>TOTAL SCORE</td>
                        ${details.map(d => {
                            const c = d.total_score >= 7 ? "ews-sc-3" : (d.total_score >= 5 ? "ews-sc-2" : (d.total_score >= 1 ? "ews-sc-1" : "ews-sc-0"));
                            return `<td><span class="ews-score-pill ${c}" style="font-size:12.5px;">${d.total_score}</span></td>`;
                        }).join("")}
                    </tr>
                    <tr>
                        <td>Aksi</td>
                        ${details.map(d => `<td><button type="button" class="btn-hapus-row" title="Hapus observasi ini" onclick="hapusEwsDetail(${d.ews_detail_id})">🗑️ Hapus</button></td>`).join("")}
                    </tr>
                </tbody>
            </table>
        `;
    } catch (err) {
        console.error("loadEwsObservasi error:", err);
    }
}

window.hapusEwsDetail = async function(detailId) {
    if (!confirm("Hapus kolom observasi EWS ini?")) return;
    try {
        const res = await fetch(`/api/rawat_darurat/ews/detail/${detailId}`, { method: "DELETE" });
        const json = await res.json();
        if (json.success && currentKunjunganID) {
            await loadEwsObservasi(currentKunjunganID);
        }
    } catch (err) {
        console.error("hapusEwsDetail error:", err);
    }
};

document.getElementById("btnEwsToggleForm")?.addEventListener("click", () => {
    const card = document.getElementById("ewsInputCard");
    if (!card) return;
    card.classList.toggle("hidden");
    if (!card.classList.contains("hidden")) {
        const wEl = document.getElementById("ews_waktu");
        if (wEl && !wEl.value) {
            const now = new Date();
            now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
            wEl.value = now.toISOString().slice(0, 16);
        }
        calcEwsClientScores();
    }
});

document.getElementById("btnEwsCancel")?.addEventListener("click", () => {
    document.getElementById("ewsInputCard")?.classList.add("hidden");
});

document.getElementById("btnEwsTarikTTV")?.addEventListener("click", async () => {
    if (!currentKunjunganID) return;
    try {
        const res = await fetch(`/api/rawat_darurat/ews/${currentKunjunganID}/latest-ttv`);
        const json = await res.json();
        if (!json.success) {
            alert(json.message || "Belum ada data TTV untuk ditarik.");
            return;
        }
        const t = json.ttv || {};
        document.getElementById("ewsInputCard")?.classList.remove("hidden");
        const wEl = document.getElementById("ews_waktu");
        if (wEl && !wEl.value) {
            const now = new Date();
            now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
            wEl.value = now.toISOString().slice(0, 16);
        }
        if (t.pernapasan !== "") document.getElementById("ews_rr").value = t.pernapasan;
        if (t.saturasi_oksigen !== "") document.getElementById("ews_spo2").value = t.saturasi_oksigen;
        if (t.td_sistolik !== "") document.getElementById("ews_td").value = t.td_sistolik;
        if (t.nadi !== "") document.getElementById("ews_nadi").value = t.nadi;
        if (t.suhu !== "") document.getElementById("ews_suhu").value = t.suhu;
        if (t.kesadaran_kode) document.getElementById("ews_kesadaran").value = t.kesadaran_kode;
        calcEwsClientScores();
        if (typeof Swal !== "undefined") {
            Swal.fire({
                icon: "info",
                title: "TTV Ditarik",
                text: `Data tanda vital diambil dari ${json.sumber}.`,
                timer: 1400,
                showConfirmButton: false
            });
        }
    } catch (err) {
        console.error("btnEwsTarikTTV error:", err);
    }
});

["ews_rr", "ews_spo2", "ews_o2", "ews_td", "ews_nadi", "ews_kesadaran", "ews_suhu"].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
        el.addEventListener("input", calcEwsClientScores);
        el.addEventListener("change", calcEwsClientScores);
    }
});

document.getElementById("btnEwsSave")?.addEventListener("click", async () => {
    if (!currentKunjunganID) return;
    const payload = {
        kunjungan_id: currentKunjunganID,
        waktu_observasi: (document.getElementById("ews_waktu")?.value || "").replace("T", " "),
        is_pengkajian_awal: document.getElementById("ews_is_awal")?.checked || false,
        pernapasan: document.getElementById("ews_rr")?.value,
        saturasi_oksigen: document.getElementById("ews_spo2")?.value,
        pemberian_oksigen: document.getElementById("ews_o2")?.value === "1",
        td_sistolik: document.getElementById("ews_td")?.value,
        nadi: document.getElementById("ews_nadi")?.value,
        kesadaran_kode: document.getElementById("ews_kesadaran")?.value || "A",
        suhu: document.getElementById("ews_suhu")?.value
    };

    const btn = document.getElementById("btnEwsSave");
    if (btn) {
        btn.disabled = true;
        btn.textContent = "Menyimpan...";
    }
    try {
        const res = await fetch("/api/rawat_darurat/ews/add", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        const json = await res.json();
        if (!json.success) {
            alert(json.message || "Gagal menyimpan observasi EWS.");
            return;
        }
        document.getElementById("ewsInputCard")?.classList.add("hidden");
        document.getElementById("ews_is_awal").checked = false;
        await loadEwsObservasi(currentKunjunganID);
    } catch (err) {
        console.error("saveEws error:", err);
        alert("Terjadi kesalahan saat menyimpan EWS.");
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.textContent = "💾 Simpan Observasi EWS";
        }
    }
});

document.getElementById("btnEwsPrint")?.addEventListener("click", () => {
    if (!currentKunjunganID) return;
    window.open(`/klinik/print/ews/${currentKunjunganID}`, "_blank");
});

document.getElementById("btnEwsQuickSoap")?.addEventListener("click", () => {
    document.getElementById("btnAddSOAP")?.click();
});

document.getElementById("btnToggleEwsSubtab")?.addEventListener("click", () => {
    const ewsBlock = document.getElementById("ewsObservasiBlock");
    const poBlock = document.getElementById("pemberianObatBlock");
    const soapPane = document.getElementById("cpptSoapPane");
    const btn = document.getElementById("btnToggleEwsSubtab");
    const btnPo = document.getElementById("btnTogglePemberianObatSubtab");
    if (!ewsBlock || !soapPane) return;
    const openingEws = ewsBlock.classList.contains("hidden");
    if (openingEws) {
        ewsBlock.classList.remove("hidden");
        poBlock?.classList.add("hidden");
        soapPane.classList.add("hidden");
        btn?.classList.remove("soap-action-outline");
        btn?.classList.add("soap-action-primary");
        btnPo?.classList.remove("soap-action-primary");
        btnPo?.classList.add("soap-action-outline");
    } else {
        ewsBlock.classList.add("hidden");
        soapPane.classList.remove("hidden");
        btn?.classList.remove("soap-action-primary");
        btn?.classList.add("soap-action-outline");
    }
});

window.loadEwsObservasi = loadEwsObservasi;
