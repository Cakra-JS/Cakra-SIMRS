/* =========================================================
   TRANSAKSI ASUHAN PERAWAT — INTEGRASI EMR TANPA DUPLIKASI
   ========================================================= */
(function () {
    "use strict";

    const state = {
        kunjunganId: null,
        editingAskepId: null,
        historyItems: [],
        masterInit: {
            pegawai_list: [],
            mengetahui_list: [],
            diagnosa_list: [],
            default_pegawai_id: null,
            current_user_nama: "-",
            can_batal_verifikasi: false,
            preview_no_verifikasi: "",
        },
        bundle: null,
        searchTimer: null,
    };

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
        if (typeof Swal === "undefined") {
            alert(opts.text || opts.title || "");
            return Promise.resolve({ isConfirmed: true });
        }
        return Swal.fire({
            didOpen: () => {
                const c = document.querySelector(".swal2-container");
                if (c) c.style.zIndex = "99999";
            },
            ...opts,
        });
    }

    function localDateTimeNow() {
        const d = new Date();
        const pad = (n) => String(n).padStart(2, "0");
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }

    function setVal(id, v) {
        const el = document.getElementById(id);
        if (el) el.value = v ?? "";
    }

    // =========================================================
    // 1. MASTER INIT & CASCADE BUNDLE
    // =========================================================
    async function loadMasterInit() {
        try {
            const res = await fetch("/api/rawat_inap/transaksi_askep/master/init");
            const json = await res.json();
            if (!res.ok || !json.success) return;
            state.masterInit = json;

            const pegSel = document.getElementById("taxPegawaiId");
            if (pegSel) {
                pegSel.innerHTML = `<option value="">-- Pilih Perawat / PPA --</option>` + (json.pegawai_list || [])
                    .map((p) => `<option value="${p.pegawai_id}">${escHtml(p.nama_lengkap)}${p.profesi ? ` (${escHtml(p.profesi)})` : ""}</option>`)
                    .join("");
                if (json.default_pegawai_id) {
                    pegSel.value = String(json.default_pegawai_id);
                }
            }

            const diagSel = document.getElementById("taxDiagnosaSelect");
            if (diagSel) {
                diagSel.innerHTML = `<option value="">-- Pilih Diagnosa Keperawatan --</option>` + (json.diagnosa_list || [])
                    .map((d) => `<option value="${d.id}">${escHtml(d.kode)} - ${escHtml(d.nama)}</option>`)
                    .join("");
            }

            const mengSel = document.getElementById("taxVerifMengetahui");
            if (mengSel) {
                const list = json.mengetahui_list && json.mengetahui_list.length ? json.mengetahui_list : (json.pegawai_list || []);
                mengSel.innerHTML = `<option value="">-- Pilih Kepala Ruang / Katim / DPJP --</option>` + list
                    .map((p) => `<option value="${p.pegawai_id}">${escHtml(p.nama_lengkap)}${p.profesi ? ` (${escHtml(p.profesi)})` : ""}</option>`)
                    .join("");
            }
        } catch (err) {
            console.error("Failed loading Askep master init:", err);
        }
    }

    function renderChecklist(containerId, items, kategori, selectedIds = [], formatter = null) {
        const el = document.getElementById(containerId);
        if (!el) return;
        const selectedSet = new Set((selectedIds || []).map((x) => Number(x)));
        if (!items || !items.length) {
            el.innerHTML = `<div style="font-size:12px;color:#64748b;font-style:italic;">Belum ada item master terkait.</div>`;
            return;
        }
        el.innerHTML = items.map((it) => {
            const checked = selectedSet.has(Number(it.id)) ? "checked" : "";
            const labelHtml = formatter ? formatter(it) : `<strong>${escHtml(it.nama)}</strong>${it.deskripsi ? `<small>${escHtml(it.deskripsi)}</small>` : ""}`;
            return `
                <label class="tax-check-item">
                    <input type="checkbox" class="tax-master-chk" data-kategori="${kategori}" value="${it.id}" ${checked}>
                    <div>${labelHtml}</div>
                </label>
            `;
        }).join("");
    }

    async function loadMasterBundle(diagId, preselect = {}) {
        const container = document.getElementById("taxMasterCascadeContainer");
        if (!diagId) {
            state.bundle = null;
            if (container) container.classList.add("hidden");
            return;
        }

        try {
            const res = await fetch(`/api/rawat_inap/transaksi_askep/master/bundle/${diagId}`);
            const json = await res.json();
            if (!res.ok || !json.success) return;
            state.bundle = json;
            if (container) container.classList.remove("hidden");

            const details = preselect.details || {};
            renderChecklist("taxListBatasKarakteristik", json.batas_karakteristik, "batas_karakteristik", details.batas_karakteristik);
            renderChecklist("taxListFaktorRisiko", json.faktor_risiko, "faktor_risiko", details.faktor_risiko);
            renderChecklist("taxListFaktorBerhubungan", json.faktor_berhubungan, "faktor_berhubungan", details.faktor_berhubungan);
            renderChecklist(
                "taxListTandaGejala",
                json.tanda_gejala,
                "tanda_gejala",
                details.tanda_gejala,
                (it) => `<span class="tax-src-pill">${escHtml(it.kategori || "-")}</span> <strong>${escHtml(it.nama)}</strong>${it.deskripsi ? `<small>${escHtml(it.deskripsi)}</small>` : ""}`
            );

            const tujuanSel = document.getElementById("taxTujuanSelect");
            if (tujuanSel) {
                tujuanSel.innerHTML = `<option value="">-- Pilih Tujuan / Luaran --</option>` + (json.tujuan || [])
                    .map((t) => `<option value="${t.id}">${t.kode ? `[${escHtml(t.kode)}] ` : ""}${escHtml(t.nama)}</option>`)
                    .join("");
                if (preselect.tujuan_id) tujuanSel.value = String(preselect.tujuan_id);
            }

            const intervSel = document.getElementById("taxIntervensiSelect");
            if (intervSel) {
                intervSel.innerHTML = `<option value="">-- Pilih Intervensi --</option>` + (json.intervensi || [])
                    .map((iv) => `<option value="${iv.id}">${iv.kode ? `[${escHtml(iv.kode)}] ` : ""}${escHtml(iv.nama)}</option>`)
                    .join("");
                if (preselect.intervensi_id) intervSel.value = String(preselect.intervensi_id);
            }

            renderFilteredChildLists(details);
        } catch (err) {
            console.error("Failed loading Askep master bundle:", err);
        }
    }

    function renderFilteredChildLists(existingDetails = null) {
        if (!state.bundle) return;
        const selectedKrit = existingDetails?.kriteria_hasil || getCheckedIds("kriteria_hasil");
        const selectedImp = existingDetails?.implementasi || getCheckedIds("implementasi");

        const tjId = Number(document.getElementById("taxTujuanSelect")?.value || 0);
        const krList = (state.bundle.kriteria_hasil || []).filter(
            (k) => !tjId || !k.tujuan_id || Number(k.tujuan_id) === tjId
        );
        renderChecklist("taxListKriteriaHasil", krList, "kriteria_hasil", selectedKrit);

        const ivId = Number(document.getElementById("taxIntervensiSelect")?.value || 0);
        const impList = (state.bundle.implementasi || []).filter(
            (im) => !ivId || !im.intervensi_id || Number(im.intervensi_id) === ivId
        );
        renderChecklist("taxListImplementasi", impList, "implementasi", selectedImp);
    }

    function getCheckedIds(kategori) {
        return Array.from(document.querySelectorAll(`.tax-master-chk[data-kategori="${kategori}"]:checked`))
            .map((chk) => Number(chk.value))
            .filter(Boolean);
    }

    // =========================================================
    // 2. PATIENT LOOKUP & LIVE EMR CONTEXT HYDRATION
    // =========================================================
    async function searchVisits(q) {
        const res = await fetch(`/api/rawat_inap/transaksi_askep/pasien/search?q=${encodeURIComponent(q || "")}`);
        const json = await res.json();
        return json.success ? (json.items || []) : [];
    }

    async function openLookupModal(initialQuery = "") {
        const modal = document.getElementById("modalTaxLookupPasien");
        const inp = document.getElementById("taxModalSearchInput");
        if (inp) inp.value = initialQuery;
        if (modal) modal.classList.remove("hidden");
        await refreshLookupModalTable(initialQuery);
    }

    async function refreshLookupModalTable(q) {
        const tbody = document.getElementById("taxLookupModalBody");
        if (tbody) tbody.innerHTML = `<tr><td colspan="6" class="tax-empty-cell">Mencari pasien rawat inap...</td></tr>`;
        try {
            const items = await searchVisits(q);
            if (!items.length) {
                tbody.innerHTML = `<tr><td colspan="6" class="tax-empty-cell">Tidak ada kunjungan rawat inap yang cocok.</td></tr>`;
                return;
            }
            tbody.innerHTML = items.map((it) => `
                <tr>
                    <td><code>${escHtml(it.nomor_kunjungan)}</code></td>
                    <td>${escHtml(it.tanggal_kunjungan)}</td>
                    <td><code>${escHtml(it.no_rm)}</code></td>
                    <td><strong>${escHtml(it.nama_lengkap)}</strong></td>
                    <td>${escHtml(it.ruangan)}</td>
                    <td style="text-align:center;">
                        <button type="button" class="tax-btn-xs tax-btn-emerald" data-pick-kunjungan="${it.kunjungan_id}">Pilih</button>
                    </td>
                </tr>
            `).join("");
        } catch (err) {
            tbody.innerHTML = `<tr><td colspan="6" class="tax-empty-cell">Gagal memuat data pasien.</td></tr>`;
        }
    }

    async function loadPatientContext(kunjunganId, preserveRefs = null) {
        if (!kunjunganId) return;
        state.kunjunganId = Number(kunjunganId);
        setVal("taxKunjunganId", kunjunganId);

        try {
            const res = await fetch(`/api/rawat_inap/transaksi_askep/pasien/context/${kunjunganId}`);
            const json = await res.json();
            if (!res.ok || !json.success) {
                return swalTop({ icon: "error", title: "Gagal", text: json.msg || "Data pasien tidak ditemukan." });
            }

            const idt = json.identitas || {};
            setVal("taxSearchNoPendaftaran", idt.no_pendaftaran);
            setVal("taxTglPendaftaran", idt.tgl_pendaftaran);
            setVal("taxNoRM", idt.no_rm);
            setVal("taxNamaPasien", idt.nama_pasien);
            setVal("taxUmur", idt.umur);
            setVal("taxJenisKelamin", idt.jenis_kelamin);
            setVal("taxRuangan", idt.ruangan);
            setVal("taxAgama", idt.agama);
            setVal("taxAlamatPasien", idt.alamat_pasien);
            setVal("taxStatusKawin", idt.status_perkawinan);

            const pj = json.penanggung_jawab || {};
            setVal("taxPjNama", pj.nama);
            setVal("taxPjIdentitas", pj.no_identitas);
            setVal("taxPjJk", pj.jenis_kelamin);
            setVal("taxPjHubungan", pj.hubungan_keluarga);
            setVal("taxPjTglLahir", pj.tanggal_lahir);
            setVal("taxPjTelp", pj.no_telepon);
            setVal("taxPjMobile", pj.no_mobile);
            setVal("taxPjAlamat", pj.alamat);

            renderAnamnesaTable(json.riwayat_anamnesa || [], preserveRefs?.anamnesa || null);
            renderFisikTable(json.riwayat_fisik || [], preserveRefs?.fisik || null);
            renderPenunjangTable(json.data_penunjang || []);

            await loadTrxHistory(kunjunganId);
        } catch (err) {
            swalTop({ icon: "error", title: "Error", text: err.message });
        }
    }

    function renderAnamnesaTable(rows, preselectRef = null) {
        document.getElementById("taxCountAnamnesa").textContent = rows.length;
        const tbody = document.getElementById("taxAnamnesaBody");
        if (!tbody) return;
        if (!rows.length) {
            tbody.innerHTML = `<tr><td colspan="9" class="tax-empty-cell">Belum ada data Anamnesa pada Asesmen Awal / SOAP pasien ini.</td></tr>`;
            return;
        }
        tbody.innerHTML = rows.map((r, idx) => {
            const val = `${r.source}:${r.ref_id}`;
            const isSel = preselectRef ? preselectRef === val : idx === 0;
            const pillCls = r.source === "soap" ? "is-soap" : "";
            return `
                <tr class="${isSel ? "is-selected-ref" : ""}">
                    <td style="text-align:center;">
                        <input type="radio" name="taxRefAnamnesa" value="${escHtml(val)}" ${isSel ? "checked" : ""}>
                    </td>
                    <td>
                        <span class="tax-src-pill ${pillCls}">${escHtml(r.sumber_label)}</span>
                        <div>${escHtml(r.tanggal)}</div>
                    </td>
                    <td><strong>${escHtml(r.keluhan_utama)}</strong></td>
                    <td>${escHtml(r.keluhan_tambahan)}</td>
                    <td>${escHtml(r.riwayat_terdahulu)}</td>
                    <td>${escHtml(r.riwayat_keluarga)}</td>
                    <td>${escHtml(r.riwayat_imunisasi)}</td>
                    <td>${escHtml(r.alergi_obat)}</td>
                    <td>${escHtml(r.alergi_makanan)}</td>
                </tr>
            `;
        }).join("");
    }

    function renderFisikTable(rows, preselectRef = null) {
        document.getElementById("taxCountFisik").textContent = rows.length;
        const tbody = document.getElementById("taxFisikBody");
        if (!tbody) return;
        if (!rows.length) {
            tbody.innerHTML = `<tr><td colspan="11" class="tax-empty-cell">Belum ada data Pemeriksaan Fisik pada Asesmen Awal / SOAP pasien ini.</td></tr>`;
            return;
        }
        tbody.innerHTML = rows.map((r, idx) => {
            const val = `${r.source}:${r.ref_id}`;
            const isSel = preselectRef ? preselectRef === val : idx === 0;
            const pillCls = r.source === "soap" ? "is-soap" : "";
            return `
                <tr class="${isSel ? "is-selected-ref" : ""}">
                    <td style="text-align:center;">
                        <input type="radio" name="taxRefFisik" value="${escHtml(val)}" ${isSel ? "checked" : ""}>
                    </td>
                    <td>
                        <span class="tax-src-pill ${pillCls}">${escHtml(r.sumber_label)}</span>
                        <div>${escHtml(r.tanggal)}</div>
                    </td>
                    <td>${escHtml(r.keadaan_umum)}</td>
                    <td>${escHtml(r.bb)}</td>
                    <td>${escHtml(r.tb)}</td>
                    <td>${escHtml(r.tekanan_darah)}</td>
                    <td>${escHtml(r.nadi)}</td>
                    <td>${escHtml(r.suhu)}</td>
                    <td>${escHtml(r.pernapasan)}</td>
                    <td>${escHtml(r.kesadaran_gcs)}</td>
                    <td>${escHtml(r.kelainan_tubuh)}</td>
                </tr>
            `;
        }).join("");
    }

    function renderPenunjangTable(rows) {
        document.getElementById("taxCountPenunjang").textContent = rows.length;
        const tbody = document.getElementById("taxPenunjangBody");
        if (!tbody) return;
        if (!rows.length) {
            tbody.innerHTML = `<tr><td colspan="3" class="tax-empty-cell">Belum ada data penunjang (Lab / Radiologi) untuk kunjungan ini.</td></tr>`;
            return;
        }
        tbody.innerHTML = rows.map((r) => `
            <tr>
                <td>${escHtml(r.tanggal)}</td>
                <td><span class="tax-src-pill">${escHtml(r.jenis)}</span></td>
                <td>${escHtml(r.uraian)}</td>
            </tr>
        `).join("");
    }

    // =========================================================
    // 3. TRANSAKSI ASKEP CRUD & HISTORY
    // =========================================================
    async function loadTrxHistory(kunjunganId) {
        const tbody = document.getElementById("taxHistoryBody");
        if (!kunjunganId || !tbody) return;

        try {
            const res = await fetch(`/api/rawat_inap/transaksi_askep/list/${kunjunganId}`);
            const json = await res.json();
            const items = json.success ? (json.items || []) : [];
            document.getElementById("taxCountHistory").textContent = items.length;

            if (!items.length) {
                tbody.innerHTML = `<tr><td colspan="8" class="tax-empty-cell">Belum ada transaksi Asuhan Perawat pada kunjungan ini.</td></tr>`;
                return;
            }

            const canEdit = typeof TRANSAKSI_ASKEP_PERMISSIONS !== "undefined" && TRANSAKSI_ASKEP_PERMISSIONS.can_edit;
            const canDel = typeof TRANSAKSI_ASKEP_PERMISSIONS !== "undefined" && TRANSAKSI_ASKEP_PERMISSIONS.can_delete;
            const canBatal = Boolean(state.masterInit?.can_batal_verifikasi);
            state.historyItems = items;

            tbody.innerHTML = items.map((it) => {
                const stCls = it.status_askep === "TERATASI" ? "is-teratasi" : it.status_askep === "SEBAGIAN" ? "is-sebagian" : "is-aktif";
                const refTags = [
                    it.ref_anamnesa_id ? `Anamnesa: ${it.ref_anamnesa_source.toUpperCase()} #${it.ref_anamnesa_id}` : "",
                    it.ref_fisik_id ? `Fisik: ${it.ref_fisik_source.toUpperCase()} #${it.ref_fisik_id}` : "",
                ].filter(Boolean).join("<br>") || "-";

                const vst = it.status_verifikasi || "DRAFT";
                const isLocked = vst === "TERVERIFIKASI";
                const verifBadge = vst === "TERVERIFIKASI"
                    ? `<span class="tax-verif-pill tax-verif-done">✔ Telah Di Verifikasi</span>`
                    : vst === "MENUNGGU_MENGETAHUI"
                        ? `<span class="tax-verif-pill tax-verif-wait">⏳ Menunggu Mengetahui</span>`
                        : `<span class="tax-verif-pill tax-verif-draft">🕒 Belum Diverifikasi</span>`;

                const verifMeta = it.no_verifikasi
                    ? `<div class="tax-verif-meta">
                            <div><code>${escHtml(it.no_verifikasi)}</code></div>
                            ${it.petugas_verifikasi_nama ? `<div>Verif: <b>${escHtml(it.petugas_verifikasi_nama)}</b></div>` : ""}
                            ${it.mengetahui_nama ? `<div>Mengetahui: <b>${escHtml(it.mengetahui_nama)}</b></div>` : ""}
                            ${it.keterangan_verifikasi ? `<div>Ket: ${escHtml(it.keterangan_verifikasi)}</div>` : ""}
                       </div>`
                    : "";

                const lockReason = "Terkunci karena Telah Di Verifikasi";
                const verifActionHtml = !isLocked
                    ? `<button type="button" class="tax-btn-xs tax-btn-verif" data-trx-verif="${it.askep_id}" title="Verifikasi transaksi asuhan keperawatan">✓ Verifikasi</button>`
                    : (canBatal
                        ? `<button type="button" class="tax-btn-xs tax-btn-warn" data-trx-batal-verif="${it.askep_id}" title="Batal Verifikasi (Kepala Ruang / Admin)">↺ Batal Verif</button>`
                        : `<span class="tax-lock-tag" title="${lockReason}">🔒 Terkunci</span>`);

                return `
                    <tr>
                        <td><code>${escHtml(it.no_pengkajian)}</code></td>
                        <td>${escHtml(it.tanggal_pengkajian)}</td>
                        <td>${escHtml(it.perawat)}</td>
                        <td><strong>${escHtml(it.diagnosa_label)}</strong></td>
                        <td>
                            <div><b>Tujuan:</b> ${escHtml(it.tujuan_label)}</div>
                            <div><b>Intervensi:</b> ${escHtml(it.intervensi_label)}</div>
                        </td>
                        <td style="font-size:11.5px;">${refTags}</td>
                        <td>
                            <div>${verifBadge}</div>
                            ${verifMeta}
                            <div><span class="tax-status-pill ${stCls}">${escHtml(it.status_askep)}</span></div>
                        </td>
                        <td style="text-align:center;white-space:nowrap;">
                            <div style="display:inline-flex;gap:4px;flex-wrap:wrap;justify-content:center;">
                                ${verifActionHtml}
                                ${canEdit ? `<button type="button" class="tax-btn-xs tax-btn-emerald-outline ${isLocked ? "tax-btn-locked" : ""}" data-trx-edit="${it.askep_id}" ${isLocked ? `disabled title="${lockReason}"` : 'title="Ubah data"'}>✏️ Ubah</button>` : ""}
                                <button type="button" class="tax-btn-xs tax-btn-dark" data-trx-print="${it.askep_id}" title="Cetak ringkasan Askep">🖨️</button>
                                ${canDel ? `<button type="button" class="tax-btn-xs tax-btn-danger ${isLocked ? "tax-btn-locked" : ""}" data-trx-del="${it.askep_id}" ${isLocked ? `disabled title="${lockReason}"` : 'title="Hapus data"'}>🗑️</button>` : ""}
                            </div>
                        </td>
                    </tr>
                `;
            }).join("");
        } catch (err) {
            console.error("Failed loading askep history:", err);
        }
    }

    function parseSelectedRef(radioName) {
        const checked = document.querySelector(`input[name="${radioName}"]:checked`);
        if (!checked || !checked.value || !checked.value.includes(":")) {
            return { source: null, id: null };
        }
        const [source, rawId] = checked.value.split(":");
        return { source, id: Number(rawId) || null };
    }

    async function handleSave() {
        const kunjunganId = state.kunjunganId || Number(document.getElementById("taxKunjunganId")?.value || 0);
        const pegawaiId = document.getElementById("taxPegawaiId")?.value;
        const diagId = document.getElementById("taxDiagnosaSelect")?.value;

        if (!kunjunganId) {
            return swalTop({ icon: "warning", title: "Pilih Pasien", text: "Silakan cari & pilih pasien terlebih dahulu." });
        }
        if (!pegawaiId) {
            return swalTop({ icon: "warning", title: "Pegawai Kosong", text: "Silakan pilih Nama Pegawai (Perawat)." });
        }
        if (!diagId) {
            return swalTop({ icon: "warning", title: "Diagnosa Kosong", text: "Silakan pilih Diagnosa Keperawatan dari Master Askep." });
        }

        const refAnam = parseSelectedRef("taxRefAnamnesa");
        const refFisik = parseSelectedRef("taxRefFisik");
        const details = {};
        ["batas_karakteristik", "faktor_risiko", "faktor_berhubungan", "tanda_gejala", "kriteria_hasil", "implementasi"].forEach((k) => {
            details[k] = getCheckedIds(k);
        });

        const payload = {
            kunjungan_id: kunjunganId,
            tanggal_pengkajian: document.getElementById("taxTglPengkajian")?.value || "",
            pegawai_id: Number(pegawaiId),
            status_askep: document.getElementById("taxStatusAskep")?.value || "AKTIF",
            ref_anamnesa_source: refAnam.source,
            ref_anamnesa_id: refAnam.id,
            ref_fisik_source: refFisik.source,
            ref_fisik_id: refFisik.id,
            diagnosa_keperawatan_id: Number(diagId),
            tujuan_id: Number(document.getElementById("taxTujuanSelect")?.value || 0) || null,
            intervensi_id: Number(document.getElementById("taxIntervensiSelect")?.value || 0) || null,
            catatan_pengkajian: document.getElementById("taxCatatanPengkajian")?.value?.trim() || "",
            evaluasi_soap: document.getElementById("taxEvaluasiSoap")?.value?.trim() || "",
            details,
        };

        const btn = document.getElementById("btnTaxSave");
        if (btn) btn.disabled = true;
        try {
            const url = state.editingAskepId
                ? `/api/rawat_inap/transaksi_askep/${state.editingAskepId}`
                : "/api/rawat_inap/transaksi_askep/save";
            const method = state.editingAskepId ? "PUT" : "POST";

            const res = await fetch(url, {
                method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });
            const json = await res.json();

            if (res.status === 409 && json.duplicate && json.existing_askep_id) {
                const ask = await swalTop({
                    icon: "info",
                    title: "Data Sudah Ada (Cegah Duplikasi)",
                    text: json.msg,
                    showCancelButton: true,
                    confirmButtonText: "Buka & Ubah Data Yang Ada",
                    cancelButtonText: "Tutup",
                });
                if (ask.isConfirmed) {
                    await editTrx(json.existing_askep_id);
                }
                return;
            }

            if (!res.ok || !json.success) {
                return swalTop({ icon: "error", title: "Gagal Simpan", text: json.msg || "Gagal menyimpan transaksi." });
            }

            swalTop({
                icon: "success",
                title: "Tersimpan",
                text: json.msg,
                timer: 1600,
                showConfirmButton: false,
            });
            resetCarePlanForm();
            await loadTrxHistory(kunjunganId);
        } catch (err) {
            swalTop({ icon: "error", title: "Error", text: err.message });
        } finally {
            if (btn) btn.disabled = false;
        }
    }

    async function editTrx(askepId) {
        try {
            const res = await fetch(`/api/rawat_inap/transaksi_askep/${askepId}`);
            const json = await res.json();
            if (!res.ok || !json.success) {
                return swalTop({ icon: "error", title: "Gagal", text: json.msg || "Transaksi tidak ditemukan." });
            }
            const it = json.item;
            state.editingAskepId = it.askep_id;
            setVal("taxAskepId", it.askep_id);
            setVal("taxNoPengkajian", it.no_pengkajian);
            setVal("taxTglPengkajian", it.tanggal_pengkajian || localDateTimeNow());
            setVal("taxPegawaiId", it.pegawai_id || "");
            setVal("taxStatusAskep", it.status_askep || "AKTIF");
            setVal("taxCatatanPengkajian", it.catatan_pengkajian || "");
            setVal("taxEvaluasiSoap", it.evaluasi_soap || "");

            document.getElementById("taxEditModeTag")?.classList.remove("hidden");
            const saveBtn = document.getElementById("btnTaxSave");
            if (saveBtn) saveBtn.textContent = "✔ Perbarui";

            if (it.kunjungan_id && Number(it.kunjungan_id) !== Number(state.kunjunganId)) {
                await loadPatientContext(it.kunjungan_id, {
                    anamnesa: it.ref_anamnesa_id ? `${it.ref_anamnesa_source}:${it.ref_anamnesa_id}` : null,
                    fisik: it.ref_fisik_id ? `${it.ref_fisik_source}:${it.ref_fisik_id}` : null,
                });
            } else {
                if (it.ref_anamnesa_id) {
                    const r = document.querySelector(`input[name="taxRefAnamnesa"][value="${it.ref_anamnesa_source}:${it.ref_anamnesa_id}"]`);
                    if (r) r.checked = true;
                }
                if (it.ref_fisik_id) {
                    const r = document.querySelector(`input[name="taxRefFisik"][value="${it.ref_fisik_source}:${it.ref_fisik_id}"]`);
                    if (r) r.checked = true;
                }
            }

            setVal("taxDiagnosaSelect", it.diagnosa_keperawatan_id || "");
            await loadMasterBundle(it.diagnosa_keperawatan_id, {
                tujuan_id: it.tujuan_id,
                intervensi_id: it.intervensi_id,
                details: it.details || {},
            });

            document.getElementById("taxDiagnosaSelect")?.scrollIntoView({ behavior: "smooth", block: "center" });
        } catch (err) {
            swalTop({ icon: "error", title: "Error", text: err.message });
        }
    }

    async function deleteTrx(askepId) {
        const ask = await swalTop({
            icon: "warning",
            title: "Hapus Transaksi Askep Ini?",
            text: "Hanya transaksi Asuhan Perawat ini yang dihapus; data rekam medis pasien (Asesmen/SOAP/Penunjang) tetap aman.",
            showCancelButton: true,
            confirmButtonText: "Ya, Hapus",
            cancelButtonText: "Batal",
            reverseButtons: true,
        });
        if (!ask.isConfirmed) return;

        try {
            const res = await fetch(`/api/rawat_inap/transaksi_askep/${askepId}`, { method: "DELETE" });
            const json = await res.json();
            if (!res.ok || !json.success) {
                return swalTop({ icon: "error", title: "Gagal Hapus", text: json.msg || "Gagal menghapus." });
            }
            if (Number(state.editingAskepId) === Number(askepId)) {
                resetCarePlanForm();
            }
            if (state.kunjunganId) await loadTrxHistory(state.kunjunganId);
            swalTop({ icon: "success", title: "Terhapus", text: json.msg, timer: 1300, showConfirmButton: false });
        } catch (err) {
            swalTop({ icon: "error", title: "Error", text: err.message });
        }
    }

    async function openVerifModal(askepId) {
        const it = (state.historyItems || []).find((x) => Number(x.askep_id) === Number(askepId));
        setVal("taxVerifAskepId", askepId);
        const ctxEl = document.getElementById("taxVerifContextInfo");
        if (ctxEl && it) {
            ctxEl.innerHTML = `<b>${escHtml(it.no_pengkajian)}</b> &mdash; ${escHtml(it.diagnosa_label)}<br><small>Perawat Pengkaji: ${escHtml(it.perawat)} (${escHtml(it.tanggal_pengkajian)})</small>`;
        }

        setVal("taxVerifNo", (it && it.no_verifikasi) || state.masterInit?.preview_no_verifikasi || "VERIFASKEP...");
        setVal("taxVerifPetugas", state.masterInit?.current_user_nama || "-");
        setVal("taxVerifTahap", "TERVERIFIKASI");
        setVal("taxVerifMengetahui", (it && it.mengetahui_pegawai_id) ? String(it.mengetahui_pegawai_id) : "");
        setVal("taxVerifKeterangan", (it && it.keterangan_verifikasi) || "");

        document.getElementById("modalTaxVerifikasi")?.classList.remove("hidden");

        try {
            const res = await fetch("/api/rawat_inap/transaksi_askep/verifikasi/preview");
            const json = await res.json();
            if (res.ok && json.success) {
                if (!(it && it.no_verifikasi)) {
                    setVal("taxVerifNo", json.no_verifikasi);
                }
                if (json.petugas_verifikasi_nama) {
                    setVal("taxVerifPetugas", json.petugas_verifikasi_nama);
                }
            }
        } catch (_) {}
    }

    function closeVerifModal() {
        document.getElementById("modalTaxVerifikasi")?.classList.add("hidden");
    }

    async function handleVerifSubmit(e) {
        e.preventDefault();
        const askepId = Number(document.getElementById("taxVerifAskepId")?.value || 0);
        const mengetahuiId = document.getElementById("taxVerifMengetahui")?.value;
        const tahap = document.getElementById("taxVerifTahap")?.value || "TERVERIFIKASI";
        const keterangan = document.getElementById("taxVerifKeterangan")?.value?.trim() || "";

        if (!askepId) return;
        if (!mengetahuiId) {
            return swalTop({ icon: "warning", title: "Mengetahui Wajib Diisi", text: "Pilih Kepala Ruang / Katim / DPJP Keperawatan." });
        }

        const btn = document.getElementById("btnSubmitTaxVerif");
        if (btn) btn.disabled = true;
        try {
            const res = await fetch(`/api/rawat_inap/transaksi_askep/${askepId}/verifikasi`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    mengetahui_pegawai_id: Number(mengetahuiId),
                    tahap,
                    keterangan,
                }),
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                return swalTop({ icon: "error", title: "Gagal Verifikasi", text: json.msg || "Gagal menyimpan verifikasi." });
            }

            closeVerifModal();
            if (Number(state.editingAskepId) === askepId && json.status_verifikasi === "TERVERIFIKASI") {
                resetCarePlanForm();
            }
            if (state.kunjunganId) await loadTrxHistory(state.kunjunganId);
            swalTop({ icon: "success", title: "Terverifikasi", text: json.msg, timer: 1800, showConfirmButton: false });
        } catch (err) {
            swalTop({ icon: "error", title: "Error", text: err.message });
        } finally {
            if (btn) btn.disabled = false;
        }
    }

    async function handleBatalVerif(askepId) {
        const ask = await swalTop({
            icon: "warning",
            title: "Batalkan Verifikasi?",
            text: "Status akan kembali ke Belum Diverifikasi sehingga data dapat diubah atau dihapus kembali.",
            showCancelButton: true,
            confirmButtonText: "Ya, Batal Verifikasi",
            cancelButtonText: "Tutup",
            reverseButtons: true,
        });
        if (!ask.isConfirmed) return;

        try {
            const res = await fetch(`/api/rawat_inap/transaksi_askep/${askepId}/batal_verifikasi`, {
                method: "POST",
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                return swalTop({ icon: "error", title: "Ditolak", text: json.msg || "Gagal membatalkan verifikasi." });
            }
            if (state.kunjunganId) await loadTrxHistory(state.kunjunganId);
            swalTop({ icon: "success", title: "Verifikasi Dibatalkan", text: json.msg, timer: 1600, showConfirmButton: false });
        } catch (err) {
            swalTop({ icon: "error", title: "Error", text: err.message });
        }
    }

    function printRowAskep(askepId) {
        const it = (state.historyItems || []).find((x) => Number(x.askep_id) === Number(askepId));
        if (!it) return window.print();
        const pasienNama = document.getElementById("taxNamaPasien")?.value || "-";
        const noRm = document.getElementById("taxNoRM")?.value || "-";
        const noDaftar = document.getElementById("taxSearchNoPendaftaran")?.value || "-";
        const ruangan = document.getElementById("taxRuangan")?.value || "-";
        const vstLabel = it.status_verifikasi === "TERVERIFIKASI"
            ? "Telah Di Verifikasi"
            : it.status_verifikasi === "MENUNGGU_MENGETAHUI"
                ? "Menunggu Mengetahui"
                : "Belum Diverifikasi";

        const win = window.open("", "_blank", "width=820,height=700");
        if (!win) return window.print();
        win.document.write(`
            <html><head><title>Cetak Askep - ${escHtml(it.no_pengkajian)}</title>
            <style>
                body { font-family: Arial, sans-serif; padding: 24px; color: #111; font-size: 13px; }
                h2 { color: #0e5a51; margin: 0 0 6px; border-bottom: 2px solid #0e5a51; padding-bottom: 6px; }
                table { width: 100%; border-collapse: collapse; margin-top: 12px; }
                th, td { border: 1px solid #cbd5e1; padding: 8px; text-align: left; vertical-align: top; }
                th { background: #e3f4ee; color: #0e5a51; width: 28%; }
            </style></head><body>
                <h2>Lembar Transaksi Asuhan Keperawatan</h2>
                <table>
                    <tr><th>Pasien / No. RM</th><td>${escHtml(pasienNama)} (${escHtml(noRm)})</td></tr>
                    <tr><th>No. Pendaftaran / Ruangan</th><td>${escHtml(noDaftar)} / ${escHtml(ruangan)}</td></tr>
                    <tr><th>No. &amp; Tgl Pengkajian</th><td>${escHtml(it.no_pengkajian)} (${escHtml(it.tanggal_pengkajian)})</td></tr>
                    <tr><th>Perawat Pengkaji</th><td>${escHtml(it.perawat)}</td></tr>
                    <tr><th>Diagnosa Keperawatan</th><td>${escHtml(it.diagnosa_label)}</td></tr>
                    <tr><th>Tujuan (SLKI/NOC)</th><td>${escHtml(it.tujuan_label)}</td></tr>
                    <tr><th>Intervensi (SIKI/NIC)</th><td>${escHtml(it.intervensi_label)}</td></tr>
                    <tr><th>Catatan Pengkajian</th><td>${escHtml(it.catatan_pengkajian || "-")}</td></tr>
                    <tr><th>Evaluasi (SOAP)</th><td>${escHtml(it.evaluasi_soap || "-")}</td></tr>
                    <tr><th>Status Verifikasi</th><td>${escHtml(vstLabel)} ${it.no_verifikasi ? `(${escHtml(it.no_verifikasi)})` : ""}</td></tr>
                    <tr><th>Petugas Verifikasi</th><td>${escHtml(it.petugas_verifikasi_nama || "-")} (${escHtml(it.tanggal_verifikasi || "-")})</td></tr>
                    <tr><th>Mengetahui</th><td>${escHtml(it.mengetahui_nama || "-")}</td></tr>
                    <tr><th>Keterangan Verifikasi</th><td>${escHtml(it.keterangan_verifikasi || "-")}</td></tr>
                </table>
                <script>window.onload = function() { window.print(); };<\/script>
            </body></html>
        `);
        win.document.close();
    }

    function resetCarePlanForm() {
        state.editingAskepId = null;
        setVal("taxAskepId", "");
        setVal("taxNoPengkajian", "- Otomatis -");
        setVal("taxTglPengkajian", localDateTimeNow());
        setVal("taxStatusAskep", "AKTIF");
        setVal("taxDiagnosaSelect", "");
        setVal("taxCatatanPengkajian", "");
        setVal("taxEvaluasiSoap", "");
        if (state.masterInit.default_pegawai_id) {
            setVal("taxPegawaiId", String(state.masterInit.default_pegawai_id));
        }
        document.getElementById("taxMasterCascadeContainer")?.classList.add("hidden");
        document.getElementById("taxEditModeTag")?.classList.add("hidden");
        const saveBtn = document.getElementById("btnTaxSave");
        if (saveBtn) saveBtn.textContent = "✔ Simpan";
    }

    function resetAllForm() {
        state.kunjunganId = null;
        state.editingAskepId = null;
        state.historyItems = [];
        [
            "taxKunjunganId", "taxSearchNoPendaftaran", "taxTglPendaftaran", "taxNoRM",
            "taxNamaPasien", "taxJenisKelamin", "taxAgama", "taxAlamatPasien",
            "taxPjNama", "taxPjIdentitas", "taxPjJk", "taxPjHubungan",
            "taxPjTglLahir", "taxPjTelp", "taxPjMobile", "taxPjAlamat"
        ].forEach((id) => setVal(id, ""));
        ["taxUmur", "taxRuangan", "taxStatusKawin"].forEach((id) => setVal(id, "-"));

        renderAnamnesaTable([]);
        renderFisikTable([]);
        renderPenunjangTable([]);
        document.getElementById("taxCountHistory").textContent = "0";
        document.getElementById("taxHistoryBody").innerHTML = `<tr><td colspan="8" class="tax-empty-cell">Pilih pasien untuk melihat riwayat pengkajian asuhan perawat.</td></tr>`;
        resetCarePlanForm();
    }

    // =========================================================
    // 4. EVENT BINDINGS
    // =========================================================
    function bindEvents() {
        // Collapsible accordions
        document.querySelectorAll(".tax-acc-toggle").forEach((hdr) => {
            hdr.addEventListener("click", () => {
                hdr.closest(".tax-card")?.classList.toggle("is-collapsed");
            });
        });

        // Autocomplete on No. Pendaftaran
        const searchInp = document.getElementById("taxSearchNoPendaftaran");
        const acDrop = document.getElementById("taxDropdownLookup");
        if (searchInp && acDrop) {
            searchInp.addEventListener("input", () => {
                clearTimeout(state.searchTimer);
                const q = searchInp.value.trim();
                if (q.length < 2) {
                    acDrop.classList.add("hidden");
                    return;
                }
                state.searchTimer = setTimeout(async () => {
                    const items = await searchVisits(q);
                    if (!items.length) {
                        acDrop.classList.add("hidden");
                        return;
                    }
                    acDrop.innerHTML = items.map((it) => `
                        <div class="tax-ac-item" data-pick-kunjungan="${it.kunjungan_id}">
                            <strong>${escHtml(it.nomor_kunjungan)}</strong> • RM ${escHtml(it.no_rm)} — ${escHtml(it.nama_lengkap)}
                            <div style="font-size:11px;color:#64748b;">${escHtml(it.ruangan)} (${escHtml(it.tanggal_kunjungan)})</div>
                        </div>
                    `).join("");
                    acDrop.classList.remove("hidden");
                }, 220);
            });

            document.addEventListener("click", (e) => {
                const picked = e.target.closest("#taxDropdownLookup [data-pick-kunjungan]");
                if (picked) {
                    acDrop.classList.add("hidden");
                    loadPatientContext(Number(picked.dataset.pickKunjungan));
                    return;
                }
                if (!searchInp.contains(e.target) && !acDrop.contains(e.target)) {
                    acDrop.classList.add("hidden");
                }
            });
        }

        // Open modal lookup from any search button
        document.getElementById("btnTaxOpenLookup")?.addEventListener("click", () => openLookupModal(""));
        document.querySelectorAll(".tax-lookup-btn").forEach((btn) => {
            btn.addEventListener("click", () => {
                const kind = btn.dataset.openLookup;
                const initQ = kind === "no_rm"
                    ? document.getElementById("taxNoRM")?.value
                    : kind === "nama"
                        ? document.getElementById("taxNamaPasien")?.value
                        : document.getElementById("taxSearchNoPendaftaran")?.value;
                openLookupModal((initQ || "").trim());
            });
        });

        document.getElementById("btnCloseTaxLookup")?.addEventListener("click", () => {
            document.getElementById("modalTaxLookupPasien")?.classList.add("hidden");
        });
        document.getElementById("btnTaxModalSearch")?.addEventListener("click", () => {
            refreshLookupModalTable(document.getElementById("taxModalSearchInput")?.value || "");
        });
        document.getElementById("taxModalSearchInput")?.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
                e.preventDefault();
                refreshLookupModalTable(e.target.value || "");
            }
        });
        document.getElementById("taxLookupModalBody")?.addEventListener("click", (e) => {
            const btn = e.target.closest("[data-pick-kunjungan]");
            if (!btn) return;
            document.getElementById("modalTaxLookupPasien")?.classList.add("hidden");
            loadPatientContext(Number(btn.dataset.pickKunjungan));
        });

        // Master Askep cascade
        document.getElementById("taxDiagnosaSelect")?.addEventListener("change", (e) => {
            loadMasterBundle(Number(e.target.value || 0));
        });
        document.getElementById("taxTujuanSelect")?.addEventListener("change", () => renderFilteredChildLists());
        document.getElementById("taxIntervensiSelect")?.addEventListener("change", () => renderFilteredChildLists());

        // Highlight selected Anamnesa / Fisik row
        document.addEventListener("change", (e) => {
            if (e.target.name === "taxRefAnamnesa" || e.target.name === "taxRefFisik") {
                const tbody = e.target.closest("tbody");
                tbody?.querySelectorAll("tr").forEach((tr) => tr.classList.remove("is-selected-ref"));
                e.target.closest("tr")?.classList.add("is-selected-ref");
            }
        });

        // History row actions
        document.getElementById("taxHistoryBody")?.addEventListener("click", (e) => {
            const editBtn = e.target.closest("[data-trx-edit]");
            if (editBtn && !editBtn.disabled) return editTrx(Number(editBtn.dataset.trxEdit));

            const verifBtn = e.target.closest("[data-trx-verif]");
            if (verifBtn) return openVerifModal(Number(verifBtn.dataset.trxVerif));

            const batalBtn = e.target.closest("[data-trx-batal-verif]");
            if (batalBtn) return handleBatalVerif(Number(batalBtn.dataset.trxBatalVerif));

            const printRowBtn = e.target.closest("[data-trx-print]");
            if (printRowBtn) return printRowAskep(Number(printRowBtn.dataset.trxPrint));

            const delBtn = e.target.closest("[data-trx-del]");
            if (delBtn && !delBtn.disabled) return deleteTrx(Number(delBtn.dataset.trxDel));
        });

        document.getElementById("btnCloseTaxVerif")?.addEventListener("click", closeVerifModal);
        document.getElementById("btnCancelTaxVerif")?.addEventListener("click", closeVerifModal);
        document.getElementById("taxVerifForm")?.addEventListener("submit", handleVerifSubmit);

        // Save / Print / Reset
        document.getElementById("btnTaxSave")?.addEventListener("click", handleSave);
        document.getElementById("btnTaxPrint")?.addEventListener("click", () => window.print());
        document.getElementById("btnTaxReset")?.addEventListener("click", () => {
            if (state.editingAskepId) {
                resetCarePlanForm();
            } else {
                resetAllForm();
            }
        });
    }

    document.addEventListener("DOMContentLoaded", async () => {
        setVal("taxTglPengkajian", localDateTimeNow());
        bindEvents();
        await loadMasterInit();

        const qs = new URLSearchParams(window.location.search);
        const initKunjungan = qs.get("kunjungan_id");
        if (initKunjungan) {
            await loadPatientContext(Number(initKunjungan));
        }
    });
})();
