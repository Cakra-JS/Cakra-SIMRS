/* =========================================================
   RAWAT INAP - TAB ORDER PENUNJANG & RESEP + TARIK DATA CPPT
   ========================================================= */
(function () {
    "use strict";

    let cachedOrders = { eresep: [], lab: [], pa: [], radiologi: [] };
    let loadedKunjunganId = null;

    let draftResep = [];
    let draftLab = [];
    let draftPa = [];
    let draftRad = [];

    function escHtml(v) {
        return String(v ?? "").replace(/[&<>"']/g, (ch) => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;",
        }[ch]));
    }

    function swalTop(opts) {
        return Swal.fire({
            didOpen: () => {
                const c = document.querySelector(".swal2-container");
                if (c) c.style.zIndex = "99999";
            },
            ...opts,
        });
    }

    function getCtxIds() {
        return {
            kunjunganId: typeof currentKunjunganID !== "undefined" ? currentKunjunganID : null,
            kunjunganInapId: typeof currentKunjunganInapID !== "undefined" ? currentKunjunganInapID : null,
        };
    }

    function statusBadgeHtml(statusAntrian, sudahProses, extraLabel) {
        if (sudahProses) {
            const label = extraLabel ? `✔ Diproses (${escHtml(extraLabel)})` : `✔ ${escHtml(statusAntrian || "SELESAI")}`;
            return `<span class="ord-status-pill ord-status-done">${label}</span>`;
        }
        return `<span class="ord-status-pill ord-status-wait">⏳ ${escHtml(statusAntrian || "ANTRIAN")}</span>`;
    }

    function tautanBadgeHtml(soapId, soapTanggal) {
        if (soapId) {
            const tgl = soapTanggal ? `<div style="font-size:11px;color:#64748b;margin-top:2px;">${escHtml(soapTanggal)}</div>` : "";
            return `<span class="ord-link-pill ord-link-linked">🔗 CPPT #${soapId}</span>${tgl}`;
        }
        return `<span class="ord-link-pill ord-link-unlinked">Belum ditautkan CPPT</span>`;
    }

    function updateOrderBadges() {
        const eresepCount = (cachedOrders.eresep || []).length;
        const labCount = (cachedOrders.lab || []).length + (cachedOrders.pa || []).length;
        const radCount = (cachedOrders.radiologi || []).length;
        const total = eresepCount + labCount + radCount;

        const bResep = document.getElementById("ordSubBadgeResep");
        const bLab = document.getElementById("ordSubBadgeLab");
        const bRad = document.getElementById("ordSubBadgeRad");
        const bTab = document.getElementById("tabBadgeOrders");

        if (bResep) bResep.textContent = eresepCount;
        if (bLab) bLab.textContent = labCount;
        if (bRad) bRad.textContent = radCount;
        if (bTab) {
            bTab.textContent = total;
            bTab.classList.toggle("tab-badge-empty", total === 0);
        }
    }

    // =========================================================
    // LOAD & RENDER RIWAYAT ORDER KUNJUNGAN
    // =========================================================
    async function loadOrders(kunjunganId) {
        const kid = kunjunganId || getCtxIds().kunjunganId;
        if (!kid) {
            cachedOrders = { eresep: [], lab: [], pa: [], radiologi: [] };
            renderAllHistory();
            updateOrderBadges();
            return cachedOrders;
        }

        if (loadedKunjunganId !== kid) {
            loadedKunjunganId = kid;
            draftResep = [];
            draftLab = [];
            draftPa = [];
            draftRad = [];
            renderDraftResep();
            renderDraftLab();
            renderDraftRad();
        }

        try {
            const res = await fetch(`/api/rawat_inap/orders/${kid}`);
            const json = await res.json();
            if (!res.ok || !json.success) {
                throw new Error(json.msg || "Gagal memuat order penunjang & resep");
            }
            cachedOrders = {
                eresep: Array.isArray(json.eresep) ? json.eresep : [],
                lab: Array.isArray(json.lab) ? json.lab : [],
                pa: Array.isArray(json.pa) ? json.pa : [],
                radiologi: Array.isArray(json.radiologi) ? json.radiologi : [],
            };
        } catch (err) {
            console.error("RIOrders loadOrders error:", err);
            cachedOrders = { eresep: [], lab: [], pa: [], radiologi: [] };
        }

        renderAllHistory();
        updateOrderBadges();
        return cachedOrders;
    }

    function renderAllHistory() {
        renderHistoryResep();
        renderHistoryLab();
        renderHistoryRad();
    }

    function renderHistoryResep() {
        const tbody = document.getElementById("ordHistoryResepBody");
        if (!tbody) return;
        const rows = cachedOrders.eresep || [];
        if (!rows.length) {
            tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:#64748b;">Belum ada order E-Resep pada kunjungan ini.</td></tr>`;
            return;
        }

        tbody.innerHTML = rows.map((ord) => {
            const itemsHtml = (ord.items || []).map((it) => {
                if (!it.is_racikan) {
                    return `<li><b>${escHtml(it.nama)}</b> (${escHtml(it.qty)}) — <span style="color:#475569;">${escHtml(it.signa || "-")}</span></li>`;
                }
                const sub = (it.items || []).map((s) => `${escHtml(s.nama)} (${escHtml(s.qty)})`).join(", ");
                return `<li><b>${escHtml(it.nama)}</b> [Racikan ${escHtml(it.qty)}] — <span style="color:#475569;">${escHtml(it.signa || "-")}</span><div style="font-size:11.5px;color:#64748b;">Komposisi: ${sub || "-"}</div></li>`;
            }).join("");

            const canDel = !ord.sudah_proses && ord.is_standalone;
            const delTitle = ord.sudah_proses
                ? "Sudah diproses Farmasi"
                : (!ord.is_standalone ? "Dibuat langsung dari CPPT lama" : "Hapus order E-Resep");

            return `
                <tr>
                    <td>
                        <strong>${escHtml(ord.nomor_eresep)}</strong>
                        <div style="font-size:11.5px;color:#64748b;">${escHtml(ord.tanggal || "-")}</div>
                    </td>
                    <td><ul class="ord-items-list">${itemsHtml || "<li>-</li>"}</ul></td>
                    <td>${statusBadgeHtml(ord.status_antrian, ord.sudah_proses, ord.no_penjualan)}</td>
                    <td>${tautanBadgeHtml(ord.soap_id, ord.soap_tanggal)}</td>
                    <td style="text-align:center;">
                        <button type="button" class="ord-del-btn" data-del-kind="resep" data-del-id="${ord.eresep_id}" ${canDel ? "" : "disabled"} title="${escHtml(delTitle)}">
                            🗑️ Hapus
                        </button>
                    </td>
                </tr>
            `;
        }).join("");
    }

    function renderHistoryLab() {
        const tbody = document.getElementById("ordHistoryLabBody");
        if (!tbody) return;
        const labRows = cachedOrders.lab || [];
        const paRows = cachedOrders.pa || [];
        if (!labRows.length && !paRows.length) {
            tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:#64748b;">Belum ada order Laboratorium / PA pada kunjungan ini.</td></tr>`;
            return;
        }

        const htmlLab = labRows.map((ord) => {
            const itemsHtml = (ord.items || []).map((it) => (
                `<li><span style="color:#475569;">[${escHtml(it.kelompok || "-")}]</span> <b>${escHtml(it.nama)}</b></li>`
            )).join("");
            const canDel = !ord.sudah_proses && ord.is_standalone;
            const delTitle = ord.sudah_proses
                ? "Sudah diproses Lab"
                : (!ord.is_standalone ? "Dibuat langsung dari CPPT lama" : "Hapus order Lab");

            return `
                <tr>
                    <td>
                        <strong>${escHtml(ord.nomor_order_lab)}</strong>
                        <div style="font-size:11.5px;color:#64748b;">Lab Klinik • ${escHtml(ord.tanggal || "-")}</div>
                    </td>
                    <td><ul class="ord-items-list">${itemsHtml || "<li>-</li>"}</ul></td>
                    <td>${statusBadgeHtml(ord.status_antrian, ord.sudah_proses)}</td>
                    <td>${tautanBadgeHtml(ord.soap_id, ord.soap_tanggal)}</td>
                    <td style="text-align:center;">
                        <button type="button" class="ord-del-btn" data-del-kind="lab" data-del-id="${ord.lab_order_id}" ${canDel ? "" : "disabled"} title="${escHtml(delTitle)}">
                            🗑️ Hapus
                        </button>
                    </td>
                </tr>
            `;
        }).join("");

        const htmlPa = paRows.map((pa) => {
            const canDel = !pa.sudah_proses && pa.is_standalone;
            const delTitle = pa.sudah_proses
                ? "Sudah diproses PA"
                : (!pa.is_standalone ? "Dibuat langsung dari CPPT lama" : "Hapus order PA");
            return `
                <tr>
                    <td>
                        <strong>${escHtml(pa.nomor_order_pa || `PA-${pa.pa_order_id}`)}</strong>
                        <div style="font-size:11.5px;color:#7e22ce;font-weight:600;">Patologi Anatomi • ${escHtml(pa.tanggal || "-")}</div>
                    </td>
                    <td>
                        <div><b>${escHtml(pa.jenis_pemeriksaan || "-")}</b></div>
                        <div style="font-size:11.5px;color:#475569;">
                            Lokasi: ${escHtml(pa.lokasi_jaringan || "-")} | Cara: ${escHtml(pa.cara_pengambilan || "-")} | Fiksasi: ${escHtml(pa.cairan_fiksasi || "-")}
                        </div>
                        ${pa.diagnosis_klinis ? `<div style="font-size:11.5px;color:#64748b;">Diag: ${escHtml(pa.diagnosis_klinis)}</div>` : ""}
                    </td>
                    <td>${statusBadgeHtml(pa.status_antrian, pa.sudah_proses)}</td>
                    <td>${tautanBadgeHtml(pa.soap_id, pa.soap_tanggal)}</td>
                    <td style="text-align:center;">
                        <button type="button" class="ord-del-btn" data-del-kind="pa" data-del-id="${pa.pa_order_id}" ${canDel ? "" : "disabled"} title="${escHtml(delTitle)}">
                            🗑️ Hapus
                        </button>
                    </td>
                </tr>
            `;
        }).join("");

        tbody.innerHTML = htmlLab + htmlPa;
    }

    function renderHistoryRad() {
        const tbody = document.getElementById("ordHistoryRadBody");
        if (!tbody) return;
        const rows = cachedOrders.radiologi || [];
        if (!rows.length) {
            tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:#64748b;">Belum ada order Radiologi pada kunjungan ini.</td></tr>`;
            return;
        }

        tbody.innerHTML = rows.map((ord) => {
            const itemsHtml = (ord.items || []).map((it) => (
                `<li><b>${escHtml(it.nama)}</b>${it.modalitas ? ` <span style="color:#475569;">(${escHtml(it.modalitas)})</span>` : ""}</li>`
            )).join("");
            const canDel = !ord.sudah_proses && ord.is_standalone;
            const delTitle = ord.sudah_proses
                ? "Sudah diproses Radiologi"
                : (!ord.is_standalone ? "Dibuat langsung dari CPPT lama" : "Hapus order Radiologi");

            return `
                <tr>
                    <td>
                        <strong>${escHtml(ord.nomor_order_radiologi)}</strong>
                        <div style="font-size:11.5px;color:#64748b;">${escHtml(ord.tanggal || "-")}</div>
                    </td>
                    <td><ul class="ord-items-list">${itemsHtml || "<li>-</li>"}</ul></td>
                    <td>${statusBadgeHtml(ord.status_antrian, ord.sudah_proses)}</td>
                    <td>${tautanBadgeHtml(ord.soap_id, ord.soap_tanggal)}</td>
                    <td style="text-align:center;">
                        <button type="button" class="ord-del-btn" data-del-kind="radiologi" data-del-id="${ord.radiologi_order_id}" ${canDel ? "" : "disabled"} title="${escHtml(delTitle)}">
                            🗑️ Hapus
                        </button>
                    </td>
                </tr>
            `;
        }).join("");
    }

    // =========================================================
    // DRAFT E-RESEP (NON-RACIKAN & RACIKAN)
    // =========================================================
    function renderDraftResep() {
        const tbody = document.getElementById("ordTableDraftResepBody");
        if (!tbody) return;
        if (!draftResep.length) {
            tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:#64748b;">Belum ada draft obat. Tambahkan obat lalu klik Kirim Order ke Farmasi.</td></tr>`;
            return;
        }

        const displayGroups = [];
        const racikIdxMap = {};

        draftResep.forEach((item, rawIdx) => {
            if (!item.is_racikan) {
                displayGroups.push({ isRacik: false, rawIdx, item });
            } else {
                const gid = item.racikan_group_id || `rac_${rawIdx}`;
                if (!(gid in racikIdxMap)) {
                    racikIdxMap[gid] = displayGroups.length;
                    displayGroups.push({
                        isRacik: true,
                        gid,
                        nama: item.nama_racikan || "RACIKAN",
                        qty: item.qty_racikan || item.qty,
                        signa: item.signa,
                        items: [],
                    });
                }
                displayGroups[racikIdxMap[gid]].items.push(item);
            }
        });

        tbody.innerHTML = displayGroups.map((g, idx) => {
            if (!g.isRacik) {
                return `
                    <tr>
                        <td>${idx + 1}</td>
                        <td>${escHtml(g.item.nama)}</td>
                        <td>${escHtml(g.item.qty)}</td>
                        <td>${escHtml(g.item.signa)}</td>
                        <td style="text-align:center;">
                            <button type="button" class="btn-hapus-row ord-rm-draft-resep" data-idx="${g.rawIdx}">🗑</button>
                        </td>
                    </tr>
                `;
            }
            const sub = g.items.map((x) => `<div>- ${escHtml(x.nama)} (${escHtml(x.qty)})</div>`).join("");
            return `
                <tr>
                    <td>${idx + 1}</td>
                    <td>
                        <strong>${escHtml(g.nama)}</strong> <span class="badge-pa-order" style="background:#dbeafe;color:#1d4ed8;">Racikan</span>
                        <div style="font-size:11.5px;color:#475569;margin-top:2px;">${sub}</div>
                    </td>
                    <td>${escHtml(g.qty)}</td>
                    <td>${escHtml(g.signa)}</td>
                    <td style="text-align:center;">
                        <button type="button" class="btn-hapus-row ord-rm-draft-racik" data-gid="${escHtml(g.gid)}">🗑</button>
                    </td>
                </tr>
            `;
        }).join("");
    }

    function addOrdRacikanRow() {
        const listEl = document.getElementById("ordRacikanKomposisiList");
        if (!listEl) return;
        const row = document.createElement("div");
        row.className = "tindakan-row-inline racikan-row ord-racikan-row";
        row.style.marginTop = "6px";
        row.innerHTML = `
            <label>Nama Obat</label>
            <div class="diagnosa-input-wrapper" style="flex:2; position:relative;">
                <input type="text" class="inputRacikanObat" placeholder="Cari nama obat..." autocomplete="off">
                <div class="autocomplete-dropdown"></div>
            </div>
            <input type="text" class="inputRacikanKekuatan" placeholder="Kekuatan" style="flex:0.7;" disabled>
            <input type="number" class="inputRacikanQty" placeholder="Qty" min="0.01" step="0.01" style="flex:0.6;">
            <input type="text" class="inputRacikanTotalKekuatan" placeholder="Total" style="flex:0.8;" disabled>
            <button type="button" class="btn-del-row ord-del-racik-row">🗑</button>
        `;

        const inputObat = row.querySelector(".inputRacikanObat");
        const inputQty = row.querySelector(".inputRacikanQty");
        const dropdown = row.querySelector(".autocomplete-dropdown");
        const inputKek = row.querySelector(".inputRacikanKekuatan");
        const inputTotal = row.querySelector(".inputRacikanTotalKekuatan");
        let timer = null;

        row.querySelector(".ord-del-racik-row")?.addEventListener("click", () => {
            row.remove();
        });

        function recalc() {
            const k = parseFloat(inputObat.dataset.kekuatan || "0");
            const q = parseFloat(String(inputQty.value || "").replace(",", "."));
            const sat = inputObat.dataset.satuan || "";
            if (k > 0 && q > 0) {
                inputTotal.value = `${Number((k * q).toFixed(2))} ${sat}`.trim();
            } else {
                inputTotal.value = "";
            }
        }

        inputQty.addEventListener("input", recalc);

        inputObat.addEventListener("input", () => {
            delete inputObat.dataset.obatId;
            clearTimeout(timer);
            const q = inputObat.value.trim();
            if (q.length < 2) {
                dropdown.innerHTML = "";
                dropdown.style.display = "none";
                return;
            }
            timer = setTimeout(async () => {
                try {
                    const res = await fetch(`/api/obat/search?q=${encodeURIComponent(q)}`);
                    const rows = await res.json();
                    if (!Array.isArray(rows) || !rows.length) {
                        dropdown.innerHTML = `<div class="dropdown-item muted">Obat tidak ditemukan</div>`;
                        dropdown.style.display = "block";
                        return;
                    }
                    dropdown.innerHTML = "";
                    rows.forEach((ob) => {
                        const div = document.createElement("div");
                        div.className = "dropdown-item";
                        div.textContent = `${ob.nama} (Stok: ${ob.stok ?? "-"})`;
                        div.onclick = () => {
                            inputObat.value = ob.nama;
                            inputObat.dataset.obatId = ob.id;
                            const kekVal = ob.kekuatan || ob.dosis || "";
                            const satVal = ob.satuan_kekuatan || ob.satuan || "";
                            inputObat.dataset.kekuatan = kekVal;
                            inputObat.dataset.satuan = satVal;
                            inputKek.value = kekVal ? `${kekVal} ${satVal}`.trim() : "";
                            dropdown.style.display = "none";
                            recalc();
                            inputQty.focus();
                        };
                        dropdown.appendChild(div);
                    });
                    dropdown.style.display = "block";
                } catch (e) {
                    console.error(e);
                }
            }, 220);
        });

        document.addEventListener("click", (e) => {
            if (!row.contains(e.target)) dropdown.style.display = "none";
        });

        listEl.appendChild(row);
    }

    function initOrdResepForm() {
        document.querySelectorAll('input[name="ord_jenis_obat"]').forEach((r) => {
            r.addEventListener("change", () => {
                const isRacik = r.value === "racikan" && r.checked;
                document.getElementById("ordFormNonRacikan")?.classList.toggle("hidden", isRacik);
                document.getElementById("ordFormRacikan")?.classList.toggle("hidden", !isRacik);
                if (isRacik) {
                    const listEl = document.getElementById("ordRacikanKomposisiList");
                    if (listEl && listEl.children.length === 0) addOrdRacikanRow();
                }
            });
        });

        const inpObat = document.getElementById("ordInputNamaObat");
        const ddObat = document.getElementById("ordDropdownObat");
        const inpQty = document.getElementById("ordInputJumlahObat");
        const inpSigna = document.getElementById("ordInputDosis");
        let obatTimer = null;

        if (inpObat && ddObat) {
            inpObat.addEventListener("input", () => {
                delete inpObat.dataset.obatId;
                clearTimeout(obatTimer);
                const q = inpObat.value.trim();
                if (q.length < 2) {
                    ddObat.innerHTML = "";
                    ddObat.style.display = "none";
                    return;
                }
                obatTimer = setTimeout(async () => {
                    try {
                        const res = await fetch(`/api/obat/search?q=${encodeURIComponent(q)}`);
                        const rows = await res.json();
                        if (!Array.isArray(rows) || !rows.length) {
                            ddObat.innerHTML = `<div class="dropdown-item muted">Obat tidak ditemukan</div>`;
                            ddObat.style.display = "block";
                            return;
                        }
                        ddObat.innerHTML = "";
                        rows.forEach((ob) => {
                            const div = document.createElement("div");
                            div.className = "dropdown-item";
                            div.textContent = `${ob.nama}${ob.stok != null ? ` (Stok: ${ob.stok})` : ""}`;
                            div.onclick = () => {
                                inpObat.value = ob.nama;
                                inpObat.dataset.obatId = ob.id;
                                inpObat.dataset.obatNama = ob.nama;
                                ddObat.style.display = "none";
                                inpQty?.focus();
                            };
                            ddObat.appendChild(div);
                        });
                        ddObat.style.display = "block";
                    } catch (err) {
                        console.error(err);
                    }
                }, 220);
            });

            document.addEventListener("click", (e) => {
                if (!e.target.closest("#ordFormNonRacikan")) ddObat.style.display = "none";
            });
        }

        document.getElementById("ordBtnOpenObatModal")?.addEventListener("click", () => {
            if (typeof openObatPickerModal !== "function") return;
            openObatPickerModal((chosen) => {
                if (!inpObat || !chosen) return;
                inpObat.value = chosen.nama;
                inpObat.dataset.obatId = chosen.id;
                inpObat.dataset.obatNama = chosen.nama;
                inpQty?.focus();
            });
        });

        document.getElementById("ordBtnTambahObatNonRacik")?.addEventListener("click", () => {
            const obatId = inpObat?.dataset.obatId;
            const nama = (inpObat?.dataset.obatNama || inpObat?.value || "").trim();
            const qty = Number(inpQty?.value || 0);
            const signa = (inpSigna?.value || "").trim().toUpperCase();

            if (!obatId || !nama) {
                return swalTop({ icon: "warning", title: "Pilih Obat", text: "Silakan pilih obat dari pencarian atau Daftar Obat." });
            }
            if (!qty || qty <= 0) {
                return swalTop({ icon: "warning", title: "Qty Tidak Valid", text: "Jumlah obat harus lebih dari 0." });
            }
            if (!signa) {
                return swalTop({ icon: "warning", title: "Signa Kosong", text: "Isi aturan pakai / signa terlebih dahulu." });
            }

            draftResep.push({
                id: Number(obatId),
                nama,
                qty,
                signa,
                is_racikan: false,
            });
            inpObat.value = "";
            delete inpObat.dataset.obatId;
            delete inpObat.dataset.obatNama;
            if (inpQty) inpQty.value = "";
            if (inpSigna) inpSigna.value = "";
            renderDraftResep();
        });

        document.getElementById("ordBtnTambahKomposisi")?.addEventListener("click", addOrdRacikanRow);

        document.getElementById("ordBtnSimpanRacikan")?.addEventListener("click", () => {
            const namaRacikan = (document.getElementById("ordInputNamaRacikan")?.value || "").trim().toUpperCase();
            const qtyRacikan = Number(document.getElementById("ordInputJumlahRacikan")?.value || 0);
            const signa = (document.getElementById("ordInputSignaRacikan")?.value || "").trim().toUpperCase();
            if (!namaRacikan || !qtyRacikan || qtyRacikan <= 0 || !signa) {
                return swalTop({ icon: "warning", title: "Data Racikan Belum Lengkap", text: "Lengkapi Nama Racikan, Jumlah, dan Signa." });
            }

            const rows = document.querySelectorAll("#ordRacikanKomposisiList .ord-racikan-row");
            const komposisi = [];
            rows.forEach((row) => {
                const io = row.querySelector(".inputRacikanObat");
                const iq = row.querySelector(".inputRacikanQty");
                const it = row.querySelector(".inputRacikanTotalKekuatan");
                const obatId = io?.dataset.obatId;
                const qty = Number(parseFloat(String(iq?.value || "").replace(",", ".")));
                if (!obatId || !qty || qty <= 0) return;
                const totalNum = it?.value ? parseFloat(String(it.value).replace(",", ".")) : null;
                komposisi.push({
                    obatId: Number(obatId),
                    nama: io.value,
                    qty,
                    kekuatan_total: Number.isFinite(totalNum) ? Number(totalNum.toFixed(2)) : null,
                    satuan_kekuatan: io.dataset.satuan || null,
                });
            });

            if (!komposisi.length) {
                return swalTop({ icon: "warning", title: "Komposisi Kosong", text: "Tambahkan minimal 1 obat pada komposisi racikan." });
            }

            const groupId = `ORD-RAC-${Date.now()}`;
            komposisi.forEach((k) => {
                draftResep.push({
                    id: k.obatId,
                    nama: k.nama,
                    qty: k.qty,
                    qty_racikan: qtyRacikan,
                    signa,
                    is_racikan: true,
                    racikan_group_id: groupId,
                    nama_racikan: namaRacikan,
                    kekuatan_total: k.kekuatan_total,
                    satuan_kekuatan: k.satuan_kekuatan,
                });
            });

            document.getElementById("ordInputNamaRacikan").value = "";
            document.getElementById("ordInputJumlahRacikan").value = "";
            document.getElementById("ordInputSignaRacikan").value = "";
            const listEl = document.getElementById("ordRacikanKomposisiList");
            if (listEl) {
                listEl.innerHTML = "";
                addOrdRacikanRow();
            }
            renderDraftResep();
        });

        document.getElementById("ordTableDraftResepBody")?.addEventListener("click", (e) => {
            const btnIdx = e.target.closest(".ord-rm-draft-resep");
            if (btnIdx) {
                draftResep.splice(Number(btnIdx.dataset.idx), 1);
                renderDraftResep();
                return;
            }
            const btnGid = e.target.closest(".ord-rm-draft-racik");
            if (btnGid) {
                const gid = btnGid.dataset.gid;
                draftResep = draftResep.filter((x) => x.racikan_group_id !== gid);
                renderDraftResep();
            }
        });

        document.getElementById("ordBtnKirimResep")?.addEventListener("click", async () => {
            const { kunjunganId, kunjunganInapId } = getCtxIds();
            if (!kunjunganId) return;
            if (!draftResep.length) {
                return swalTop({ icon: "warning", title: "Draft Kosong", text: "Tambahkan minimal 1 obat ke draft sebelum mengirim order E-Resep." });
            }

            const btn = document.getElementById("ordBtnKirimResep");
            btn.disabled = true;
            const origText = btn.textContent;
            btn.textContent = "Mengirim...";
            try {
                const res = await fetch("/api/rawat_inap/orders/resep/save", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        kunjungan_id: kunjunganId,
                        kunjungan_inap_id: kunjunganInapId,
                        resep: draftResep,
                    }),
                });
                const json = await res.json();
                if (!res.ok || !json.success) {
                    return swalTop({ icon: "error", title: "Gagal Kirim E-Resep", text: json.msg || "Terjadi kesalahan." });
                }
                draftResep = [];
                renderDraftResep();
                await loadOrders(kunjunganId);
                await swalTop({
                    icon: "success",
                    title: "E-Resep Terkirim",
                    html: `Order E-Resep berhasil dikirim ke Farmasi.<br><small>Nomor: <b>${escHtml(json.nomor_eresep)}</b></small>`,
                });
            } catch (err) {
                console.error(err);
                swalTop({ icon: "error", title: "Error", text: "Gagal mengirim order E-Resep." });
            } finally {
                btn.disabled = false;
                btn.textContent = origText;
            }
        });
    }

    // =========================================================
    // DRAFT LAB & PA
    // =========================================================
    function renderDraftLab() {
        const tbody = document.getElementById("ordTableDraftLabBody");
        if (!tbody) return;
        if (!draftLab.length && !draftPa.length) {
            tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:#64748b;">Belum ada draft order lab / PA.</td></tr>`;
            return;
        }

        let no = 1;
        const rowsLab = draftLab.map((l) => `
            <tr>
                <td>${no++}</td>
                <td>${escHtml(l.kelompok || "-")}</td>
                <td>${escHtml(l.nama)}</td>
                <td style="text-align:center;">
                    <button type="button" class="btn-hapus-row ord-rm-draft-lab" data-id="${l.pemeriksaan_lab_id}">🗑</button>
                </td>
            </tr>
        `).join("");

        const rowsPa = draftPa.map((pa) => `
            <tr>
                <td>${no++}</td>
                <td><span class="badge-pa-order">PA</span> Patologi Anatomi</td>
                <td>
                    <strong>${escHtml(pa.jenis_pemeriksaan)}</strong>
                    <div style="font-size:11.5px;color:#475569;margin-top:2px;">
                        Lokasi: ${escHtml(pa.lokasi_jaringan)} | Cara: ${escHtml(pa.cara_pengambilan)} | Fiksasi: ${escHtml(pa.cairan_fiksasi)}
                    </div>
                </td>
                <td style="text-align:center;">
                    <button type="button" class="btn-hapus-row ord-rm-draft-pa" data-uid="${escHtml(pa.uid)}">🗑</button>
                </td>
            </tr>
        `).join("");

        tbody.innerHTML = rowsLab + rowsPa;
    }

    async function openLabModalForStandalone(openTab) {
        const { kunjunganId } = getCtxIds();
        const modal = document.getElementById("modalLabList");
        const container = document.getElementById("labListContainer");
        if (!modal || !container || !kunjunganId) return;

        window._riLabModalTarget = "standalone";
        modal.classList.remove("hidden");
        modal.querySelectorAll(".lab-modal-tab-btn").forEach((b) => b.classList.remove("active"));
        modal.querySelectorAll(".lab-tab-pane").forEach((p) => p.classList.add("hidden"));

        if (openTab === "labTabPA") {
            modal.querySelector('.lab-modal-tab-btn[data-labtab="labTabPA"]')?.classList.add("active");
            document.getElementById("labTabPA")?.classList.remove("hidden");
            const wEl = document.getElementById("paWaktuPengambilan");
            if (wEl && !wEl.value) {
                const now = new Date();
                now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
                wEl.value = now.toISOString().slice(0, 16);
            }
            return;
        }

        modal.querySelector('.lab-modal-tab-btn[data-labtab="labTabKlinik"]')?.classList.add("active");
        document.getElementById("labTabKlinik")?.classList.remove("hidden");
        container.innerHTML = "Loading...";

        try {
            const res = await fetch(`/api/klinik/tarif/lab?kunjungan_id=${kunjunganId}&q=`);
            const data = await res.json();
            const groups = {};
            (data || []).forEach((item) => {
                const g = item.kelompok_lab || "Lainnya";
                if (!groups[g]) groups[g] = [];
                groups[g].push(item);
            });
            container.innerHTML = "";
            Object.entries(groups).forEach(([groupName, items]) => {
                const groupDiv = document.createElement("div");
                groupDiv.className = "lab-group";
                groupDiv.innerHTML = `<h4>${escHtml(groupName)}</h4>`;
                items.forEach((item) => {
                    const row = document.createElement("label");
                    row.className = "lab-item";
                    row.innerHTML = `
                        <input type="checkbox" class="lab-checkbox"
                            data-id="${item.pemeriksaan_lab_id}"
                            data-kode="${escHtml(item.kode)}"
                            data-nama="${escHtml(item.nama)}"
                            data-kelompok="${escHtml(item.kelompok_lab)}"
                            data-tindakan-id="${item.tindakan_id}"
                            data-tarif="${item.tarif}"
                            data-tarif-tindakan-id="${item.tarif_tindakan_id}"
                            data-komponen='${JSON.stringify(item.komponen || [])}' />
                        <span class="lab-text">${escHtml(item.kode)} - ${escHtml(item.nama)}</span>
                        <span class="lab-tarif">Rp ${Number(item.tarif || 0).toLocaleString("id-ID")}</span>
                    `;
                    groupDiv.appendChild(row);
                });
                container.appendChild(groupDiv);
            });

            container.querySelectorAll(".lab-checkbox").forEach((chk) => {
                chk.checked = draftLab.some((l) => String(l.pemeriksaan_lab_id) === String(chk.dataset.id));
            });
        } catch (err) {
            console.error(err);
            container.innerHTML = `<div style="padding:16px;color:#b91c1c;">Gagal memuat daftar pemeriksaan lab.</div>`;
        }
    }

    function initOrdLabForm() {
        const inpLab = document.getElementById("ordInputLab");
        const ddLab = document.getElementById("ordDropdownLab");
        let labTimer = null;

        if (inpLab && ddLab) {
            inpLab.addEventListener("input", () => {
                clearTimeout(labTimer);
                const q = inpLab.value.trim();
                const { kunjunganId } = getCtxIds();
                if (q.length < 2 || !kunjunganId) {
                    ddLab.innerHTML = "";
                    ddLab.style.display = "none";
                    return;
                }
                labTimer = setTimeout(async () => {
                    try {
                        const res = await fetch(`/api/klinik/tarif/lab?kunjungan_id=${kunjunganId}&q=${encodeURIComponent(q)}`);
                        const rows = await res.json();
                        if (!Array.isArray(rows) || !rows.length) {
                            ddLab.innerHTML = `<div class="dropdown-item muted">Pemeriksaan tidak ditemukan</div>`;
                            ddLab.style.display = "block";
                            return;
                        }
                        ddLab.innerHTML = "";
                        rows.forEach((item) => {
                            const div = document.createElement("div");
                            div.className = "dropdown-item";
                            div.textContent = `[${item.kelompok_lab || "-"}] ${item.nama}`;
                            div.onclick = () => {
                                if (!draftLab.some((x) => Number(x.pemeriksaan_lab_id) === Number(item.pemeriksaan_lab_id))) {
                                    draftLab.push({
                                        pemeriksaan_lab_id: Number(item.pemeriksaan_lab_id),
                                        kelompok: item.kelompok_lab || "-",
                                        nama: item.nama,
                                        tarif: Number(item.tarif || 0),
                                        qty: 1,
                                        catatan: "",
                                    });
                                    renderDraftLab();
                                }
                                inpLab.value = "";
                                ddLab.style.display = "none";
                            };
                            ddLab.appendChild(div);
                        });
                        ddLab.style.display = "block";
                    } catch (err) {
                        console.error(err);
                    }
                }, 220);
            });

            document.addEventListener("click", (e) => {
                if (!e.target.closest("#ordSubLab")) ddLab.style.display = "none";
            });
        }

        document.getElementById("ordBtnOpenLabList")?.addEventListener("click", () => {
            openLabModalForStandalone("labTabKlinik");
        });
        document.getElementById("ordBtnOpenPAList")?.addEventListener("click", () => {
            openLabModalForStandalone("labTabPA");
        });

        document.getElementById("ordTableDraftLabBody")?.addEventListener("click", (e) => {
            const btnLab = e.target.closest(".ord-rm-draft-lab");
            if (btnLab) {
                const pid = String(btnLab.dataset.id);
                draftLab = draftLab.filter((l) => String(l.pemeriksaan_lab_id) !== pid);
                renderDraftLab();
                return;
            }
            const btnPa = e.target.closest(".ord-rm-draft-pa");
            if (btnPa) {
                const uid = btnPa.dataset.uid;
                draftPa = draftPa.filter((p) => p.uid !== uid);
                renderDraftLab();
            }
        });

        document.getElementById("ordBtnKirimLab")?.addEventListener("click", async () => {
            const { kunjunganId, kunjunganInapId } = getCtxIds();
            if (!kunjunganId) return;
            if (!draftLab.length && !draftPa.length) {
                return swalTop({ icon: "warning", title: "Draft Kosong", text: "Pilih minimal 1 pemeriksaan Lab atau Patologi Anatomi." });
            }

            const btn = document.getElementById("ordBtnKirimLab");
            btn.disabled = true;
            const origText = btn.textContent;
            btn.textContent = "Mengirim...";
            try {
                const res = await fetch("/api/rawat_inap/orders/lab/save", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        kunjungan_id: kunjunganId,
                        kunjungan_inap_id: kunjunganInapId,
                        orderLabList: draftLab,
                        orderPaList: draftPa,
                    }),
                });
                const json = await res.json();
                if (!res.ok || !json.success) {
                    return swalTop({ icon: "error", title: "Gagal Kirim Order Lab", text: json.msg || "Terjadi kesalahan." });
                }
                draftLab = [];
                draftPa = [];
                renderDraftLab();
                await loadOrders(kunjunganId);
                await swalTop({
                    icon: "success",
                    title: "Order Lab / PA Terkirim",
                    html: `Order berhasil dikirim ke unit Laboratorium.${json.nomor_order_lab ? `<br><small>Nomor Lab: <b>${escHtml(json.nomor_order_lab)}</b></small>` : ""}`,
                });
            } catch (err) {
                console.error(err);
                swalTop({ icon: "error", title: "Error", text: "Gagal mengirim order Lab / PA." });
            } finally {
                btn.disabled = false;
                btn.textContent = origText;
            }
        });
    }

    // =========================================================
    // DRAFT RADIOLOGI
    // =========================================================
    function addDraftRad(item) {
        if (!item || !item.radiologi_tindakan_id) return;
        const exists = draftRad.some((r) => String(r.radiologi_tindakan_id) === String(item.radiologi_tindakan_id));
        if (exists) return;
        draftRad.push({
            radiologi_tindakan_id: Number(item.radiologi_tindakan_id),
            tindakan_id: Number(item.tindakan_id),
            tarif_tindakan_id: Number(item.tarif_tindakan_id),
            nama: item.nama,
            modalitas: item.radiologi_modalitas_nama || item.modalitas || "",
            qty: 1,
            catatan: "",
        });
        renderDraftRad();
    }

    function renderDraftRad() {
        const tbody = document.getElementById("ordTableDraftRadBody");
        if (!tbody) return;
        if (!draftRad.length) {
            tbody.innerHTML = `<tr><td colspan="3" style="text-align:center;color:#64748b;">Belum ada draft order radiologi.</td></tr>`;
            return;
        }
        tbody.innerHTML = draftRad.map((r, idx) => `
            <tr>
                <td>${idx + 1}</td>
                <td>${escHtml(r.nama)}${r.modalitas ? ` <span style="color:#64748b;font-size:12px;">(${escHtml(r.modalitas)})</span>` : ""}</td>
                <td style="text-align:center;">
                    <button type="button" class="btn-hapus-row ord-rm-draft-rad" data-idx="${idx}">🗑</button>
                </td>
            </tr>
        `).join("");
    }

    function initOrdRadForm() {
        const inpRad = document.getElementById("ordInputRad");
        const ddRad = document.getElementById("ordDropdownRad");
        let radTimer = null;

        if (inpRad && ddRad) {
            inpRad.addEventListener("input", () => {
                clearTimeout(radTimer);
                const q = inpRad.value.trim();
                if (q.length < 2) {
                    ddRad.innerHTML = "";
                    ddRad.style.display = "none";
                    return;
                }
                radTimer = setTimeout(async () => {
                    try {
                        const res = await fetch(`/api/soap/radiologi?q=${encodeURIComponent(q)}`);
                        const rows = await res.json();
                        if (!Array.isArray(rows) || !rows.length) {
                            ddRad.innerHTML = `<div class="dropdown-item muted">Pemeriksaan tidak ditemukan</div>`;
                            ddRad.style.display = "block";
                            return;
                        }
                        ddRad.innerHTML = "";
                        rows.forEach((item) => {
                            const div = document.createElement("div");
                            div.className = "dropdown-item";
                            div.textContent = item.nama;
                            div.onclick = () => {
                                addDraftRad(item);
                                inpRad.value = "";
                                ddRad.style.display = "none";
                            };
                            ddRad.appendChild(div);
                        });
                        ddRad.style.display = "block";
                    } catch (err) {
                        console.error(err);
                    }
                }, 220);
            });

            document.addEventListener("click", (e) => {
                if (!e.target.closest("#ordSubRad")) ddRad.style.display = "none";
            });
        }

        document.getElementById("ordBtnOpenRadModal")?.addEventListener("click", () => {
            if (typeof openRadiologiPickerModal !== "function") return;
            openRadiologiPickerModal(
                (chosen) => addDraftRad(chosen),
                draftRad,
                document.getElementById("ordInputRad")?.value?.trim() || ""
            );
        });

        document.getElementById("ordTableDraftRadBody")?.addEventListener("click", (e) => {
            const btn = e.target.closest(".ord-rm-draft-rad");
            if (!btn) return;
            draftRad.splice(Number(btn.dataset.idx), 1);
            renderDraftRad();
        });

        document.getElementById("ordBtnKirimRad")?.addEventListener("click", async () => {
            const { kunjunganId, kunjunganInapId } = getCtxIds();
            if (!kunjunganId) return;
            if (!draftRad.length) {
                return swalTop({ icon: "warning", title: "Draft Kosong", text: "Pilih minimal 1 pemeriksaan radiologi." });
            }

            const btn = document.getElementById("ordBtnKirimRad");
            btn.disabled = true;
            const origText = btn.textContent;
            btn.textContent = "Mengirim...";
            try {
                const res = await fetch("/api/rawat_inap/orders/radiologi/save", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        kunjungan_id: kunjunganId,
                        kunjungan_inap_id: kunjunganInapId,
                        orderRadiologiList: draftRad,
                    }),
                });
                const json = await res.json();
                if (!res.ok || !json.success) {
                    return swalTop({ icon: "error", title: "Gagal Kirim Radiologi", text: json.msg || "Terjadi kesalahan." });
                }
                draftRad = [];
                renderDraftRad();
                await loadOrders(kunjunganId);
                await swalTop({
                    icon: "success",
                    title: "Order Radiologi Terkirim",
                    html: `Order radiologi berhasil dikirim.<br><small>Nomor: <b>${escHtml(json.nomor_order_radiologi)}</b></small>`,
                });
            } catch (err) {
                console.error(err);
                swalTop({ icon: "error", title: "Error", text: "Gagal mengirim order Radiologi." });
            } finally {
                btn.disabled = false;
                btn.textContent = origText;
            }
        });
    }

    // =========================================================
    // CPPT PULL ORDERS PANEL (TARIK DATA KE CPPT)
    // =========================================================
    function summarizeOrderLine(kind, ord) {
        if (kind === "resep") {
            const desc = (ord.items || []).map((i) => `${i.nama} ${i.qty} (${i.signa || "-"})`).join("; ");
            return `[E-Resep ${ord.nomor_eresep}] ${desc}`;
        }
        if (kind === "lab") {
            const desc = (ord.items || []).map((i) => i.nama).join(", ");
            return `[Lab ${ord.nomor_order_lab}] ${desc}`;
        }
        if (kind === "pa") {
            return `[PA ${ord.nomor_order_pa || `PA-${ord.pa_order_id}`}] ${ord.jenis_pemeriksaan} (${ord.lokasi_jaringan})`;
        }
        if (kind === "radiologi") {
            const desc = (ord.items || []).map((i) => i.nama).join(", ");
            return `[Radiologi ${ord.nomor_order_radiologi}] ${desc}`;
        }
        return "";
    }

    function renderPullPanel(editingSoapId) {
        const container = document.getElementById("cpptPullOrdersList");
        if (!container) return;

        const allGroups = [
            { kind: "resep", title: "💊 E-Resep", idField: "eresep_id", rows: cachedOrders.eresep || [] },
            { kind: "lab", title: "🧪 Laboratorium Klinik", idField: "lab_order_id", rows: cachedOrders.lab || [] },
            { kind: "pa", title: "🔬 Patologi Anatomi (PA)", idField: "pa_order_id", rows: cachedOrders.pa || [] },
            { kind: "radiologi", title: "🩻 Radiologi", idField: "radiologi_order_id", rows: cachedOrders.radiologi || [] },
        ];

        const availableSections = [];
        const otherSections = [];

        allGroups.forEach((grp) => {
            const avail = [];
            const other = [];
            grp.rows.forEach((o) => {
                const sid = o.soap_id;
                const isOwn = editingSoapId && sid !== null && Number(sid) === Number(editingSoapId);
                if (sid === null || sid === undefined || isOwn) {
                    avail.push({ ord: o, isOwn });
                } else {
                    other.push(o);
                }
            });
            if (avail.length) availableSections.push({ ...grp, items: avail });
            if (other.length) otherSections.push({ ...grp, items: other });
        });

        let html = "";

        if (!availableSections.length) {
            html += `
                <div class="cppt-pull-empty">
                    Belum ada order E-Resep / Lab / Radiologi yang belum tertaut ke CPPT pada kunjungan ini.<br>
                    Klik <b>➕ Buat Order Baru</b> untuk menginput order di tab <b>Order Penunjang &amp; Resep</b>.
                </div>
            `;
        } else {
            html += `
                <div style="display:flex;justify-content:flex-end;gap:8px;">
                    <button type="button" class="cppt-copy-instruksi-btn" id="btnCpptSelectAllPull">✓ Pilih Semua Order Baru</button>
                    <button type="button" class="cppt-copy-instruksi-btn" id="btnCpptUnselectAllPull" style="background:#f8fafc;color:#475569;border-color:#cbd5e1;">Reset Centang</button>
                </div>
            `;
            availableSections.forEach((sec) => {
                html += `<div class="cppt-pull-group"><div class="cppt-pull-group-title">${sec.title}</div>`;
                sec.items.forEach(({ ord, isOwn }) => {
                    const oid = ord[sec.idField];
                    const lockedLegacy = isOwn && !ord.is_standalone;
                    let noLabel = ord.nomor_eresep || ord.nomor_order_lab || ord.nomor_order_pa || ord.nomor_order_radiologi || `#${oid}`;
                    let itemsHtml = "";
                    if (sec.kind === "resep") {
                        itemsHtml = (ord.items || []).map((it) => `${escHtml(it.nama)} (${escHtml(it.qty)} | ${escHtml(it.signa || "-")})`).join(" • ");
                    } else if (sec.kind === "pa") {
                        itemsHtml = `<b>${escHtml(ord.jenis_pemeriksaan)}</b> — Lokasi: ${escHtml(ord.lokasi_jaringan || "-")}`;
                    } else {
                        itemsHtml = (ord.items || []).map((it) => escHtml(it.nama)).join(" • ");
                    }

                    html += `
                        <label class="cppt-pull-row">
                            <input type="checkbox"
                                class="cppt-pull-chk"
                                data-kind="${sec.kind}"
                                data-id="${oid}"
                                data-was-linked="${isOwn ? "1" : "0"}"
                                data-standalone="${ord.is_standalone ? "1" : "0"}"
                                ${isOwn ? "checked" : ""}
                                ${lockedLegacy ? "disabled" : ""} />
                            <div class="cppt-pull-main">
                                <div class="cppt-pull-meta">
                                    <span class="cppt-pull-no">${escHtml(noLabel)}</span>
                                    <span class="cppt-pull-date">${escHtml(ord.tanggal || "")}</span>
                                    ${statusBadgeHtml(ord.status_antrian, ord.sudah_proses, ord.no_penjualan)}
                                    ${isOwn ? `<span class="ord-link-pill ord-link-linked">${lockedLegacy ? "Bawaan CPPT Ini" : "Tertaut di CPPT Ini"}</span>` : ""}
                                </div>
                                <div class="cppt-pull-items">${itemsHtml || "-"}</div>
                            </div>
                        </label>
                    `;
                });
                html += `</div>`;
            });
        }

        if (otherSections.length) {
            html += `<div class="cppt-pull-group"><div class="cppt-pull-group-title" style="color:#475569;">🔗 Sudah Tertaut di CPPT Lain (Salin Ringkasan ke Instruksi Jika Perlu)</div>`;
            otherSections.forEach((sec) => {
                sec.items.forEach((ord) => {
                    const oid = ord[sec.idField];
                    const noLabel = ord.nomor_eresep || ord.nomor_order_lab || ord.nomor_order_pa || ord.nomor_order_radiologi || `#${oid}`;
                    const summaryText = summarizeOrderLine(sec.kind, ord);
                    let itemsHtml = "";
                    if (sec.kind === "resep") {
                        itemsHtml = (ord.items || []).map((it) => `${escHtml(it.nama)} (${escHtml(it.qty)})`).join(" • ");
                    } else if (sec.kind === "pa") {
                        itemsHtml = `${escHtml(ord.jenis_pemeriksaan)} — ${escHtml(ord.lokasi_jaringan || "-")}`;
                    } else {
                        itemsHtml = (ord.items || []).map((it) => escHtml(it.nama)).join(" • ");
                    }
                    html += `
                        <div class="cppt-pull-row is-other-cppt">
                            <div class="cppt-pull-main">
                                <div class="cppt-pull-meta">
                                    <span class="cppt-pull-no">${escHtml(noLabel)}</span>
                                    <span class="ord-link-pill ord-link-linked">Tertaut CPPT #${ord.soap_id}</span>
                                    ${statusBadgeHtml(ord.status_antrian, ord.sudah_proses, ord.no_penjualan)}
                                </div>
                                <div class="cppt-pull-items">${itemsHtml || "-"}</div>
                            </div>
                            <button type="button" class="cppt-copy-instruksi-btn" data-copy-summary="${escHtml(summaryText)}">
                                📋 Salin ke Instruksi
                            </button>
                        </div>
                    `;
                });
            });
            html += `</div>`;
        }

        container.innerHTML = html;
        if (typeof updateSOAPSectionBadges === "function") updateSOAPSectionBadges();
    }

    function getSelectedLinkPayload() {
        const res = { resep_ids: [], lab_ids: [], pa_ids: [], radiologi_ids: [] };
        document.querySelectorAll("#cpptPullOrdersList .cppt-pull-chk:checked").forEach((chk) => {
            if (chk.disabled) return;
            const kind = chk.dataset.kind;
            const id = Number(chk.dataset.id);
            if (!id) return;
            if (kind === "resep") res.resep_ids.push(id);
            else if (kind === "lab") res.lab_ids.push(id);
            else if (kind === "pa") res.pa_ids.push(id);
            else if (kind === "radiologi") res.radiologi_ids.push(id);
        });
        return res;
    }

    function getUnlinkPayload(editingSoapId) {
        const res = { resep_ids: [], lab_ids: [], pa_ids: [], radiologi_ids: [] };
        if (!editingSoapId) return res;
        document.querySelectorAll("#cpptPullOrdersList .cppt-pull-chk").forEach((chk) => {
            if (chk.checked) return;
            if (chk.dataset.wasLinked !== "1" || chk.dataset.standalone !== "1") return;
            const kind = chk.dataset.kind;
            const id = Number(chk.dataset.id);
            if (!id) return;
            if (kind === "resep") res.resep_ids.push(id);
            else if (kind === "lab") res.lab_ids.push(id);
            else if (kind === "pa") res.pa_ids.push(id);
            else if (kind === "radiologi") res.radiologi_ids.push(id);
        });
        return res;
    }

    function hasPullSelection() {
        return document.querySelectorAll("#cpptPullOrdersList .cppt-pull-chk:checked").length > 0;
    }

    // =========================================================
    // GLOBAL DELEGATED EVENTS (SUB-TABS, DELETE, PULL PANEL)
    // =========================================================
    function initGlobalHandlers() {
        document.getElementById("ordSubtabsBar")?.addEventListener("click", (e) => {
            const btn = e.target.closest(".ord-subtab-btn[data-ordsubtab]");
            if (!btn) return;
            document.querySelectorAll("#ordSubtabsBar .ord-subtab-btn").forEach((b) => b.classList.remove("active"));
            document.querySelectorAll("#tabOrderPenunjang .ord-subpane").forEach((p) => p.classList.add("hidden"));
            btn.classList.add("active");
            document.getElementById(btn.dataset.ordsubtab)?.classList.remove("hidden");
        });

        document.getElementById("btnRefreshRIOrders")?.addEventListener("click", () => {
            loadOrders();
        });

        document.getElementById("tabOrderPenunjang")?.addEventListener("click", async (e) => {
            const delBtn = e.target.closest(".ord-del-btn");
            if (!delBtn || delBtn.disabled) return;
            const kind = delBtn.dataset.delKind;
            const id = delBtn.dataset.delId;
            if (!kind || !id) return;

            const ask = await swalTop({
                icon: "warning",
                title: "Hapus Order Ini?",
                text: "Order akan dihapus dari kunjungan dan antrian unit tujuan.",
                showCancelButton: true,
                confirmButtonText: "Hapus",
                cancelButtonText: "Batal",
                reverseButtons: true,
            });
            if (!ask.isConfirmed) return;

            try {
                const res = await fetch(`/api/rawat_inap/orders/${kind}/${id}`, { method: "DELETE" });
                const json = await res.json();
                if (!res.ok || !json.success) {
                    return swalTop({ icon: "error", title: "Gagal Hapus", text: json.msg || "Order tidak dapat dihapus." });
                }
                await loadOrders();
                swalTop({ icon: "success", title: "Terhapus", text: "Order berhasil dihapus." });
            } catch (err) {
                console.error(err);
                swalTop({ icon: "error", title: "Error", text: "Gagal menghapus order." });
            }
        });

        document.addEventListener("click", (e) => {
            if (e.target.closest("#btnRefreshPullOrders")) {
                const editId = typeof editingSoapId !== "undefined" ? editingSoapId : null;
                loadOrders().then(() => renderPullPanel(editId));
                return;
            }

            if (e.target.closest("#btnJumpToOrderTab")) {
                const popup = document.getElementById("popupSOAP");
                if (popup) {
                    popup.classList.add("hidden");
                    popup.style.display = "none";
                    document.body.style.overflow = "auto";
                }
                document.querySelector('.tab-btn[data-tab="tabOrderPenunjang"]')?.click();
                return;
            }

            if (e.target.id === "btnCpptSelectAllPull") {
                document.querySelectorAll("#cpptPullOrdersList .cppt-pull-chk:not(:disabled)").forEach((chk) => {
                    if (chk.dataset.wasLinked !== "1") chk.checked = true;
                });
                if (typeof updateSOAPSectionBadges === "function") updateSOAPSectionBadges();
                return;
            }

            if (e.target.id === "btnCpptUnselectAllPull") {
                document.querySelectorAll("#cpptPullOrdersList .cppt-pull-chk:not(:disabled)").forEach((chk) => {
                    chk.checked = chk.dataset.wasLinked === "1";
                });
                if (typeof updateSOAPSectionBadges === "function") updateSOAPSectionBadges();
                return;
            }

            const copySummaryBtn = e.target.closest("[data-copy-summary]");
            if (copySummaryBtn) {
                const txt = copySummaryBtn.dataset.copySummary || "";
                const ta = document.getElementById("inputInstruksiEdukasi");
                if (ta && txt) {
                    ta.value = ta.value.trim() ? `${ta.value.trim()}\n${txt}` : txt;
                    if (typeof updateSOAPSectionBadges === "function") updateSOAPSectionBadges();
                }
            }
        });
    }

    document.addEventListener("DOMContentLoaded", () => {
        initOrdResepForm();
        initOrdLabForm();
        initOrdRadForm();
        initGlobalHandlers();
    });

    window.RIOrders = {
        loadOrders,
        getCachedOrders: () => cachedOrders,
        renderPullPanel,
        getSelectedLinkPayload,
        getUnlinkPayload,
        hasPullSelection,
        handleLabCheckboxChange(chk, data) {
            if (chk.checked) {
                if (!draftLab.some((l) => String(l.pemeriksaan_lab_id) === String(data.pemeriksaan_lab_id))) {
                    draftLab.push({
                        pemeriksaan_lab_id: Number(data.pemeriksaan_lab_id),
                        kelompok: data.kelompok || "-",
                        nama: data.nama,
                        tarif: Number(data.tarif || 0),
                        qty: 1,
                        catatan: "",
                    });
                }
            } else {
                draftLab = draftLab.filter((l) => String(l.pemeriksaan_lab_id) !== String(data.pemeriksaan_lab_id));
            }
            renderDraftLab();
        },
        handlePAAddFromModal(paItems) {
            (paItems || []).forEach((pa) => draftPa.push(pa));
            renderDraftLab();
        },
    };
})();
