// ============================================================
// ASESMEN AWAL KEPERAWATAN & MEDIS IGD (TERINTEGRASI TRIASE)
// ============================================================
let _aaContext = null;
const _aaPadState = {};

function initAASignaturePads() {
    ["aaPadPerawat", "aaPadDokter", "aaPadLokasiNyeri"].forEach((canvasId) => {
        const canvas = document.getElementById(canvasId);
        if (!canvas || canvas.dataset.aaInit) return;
        canvas.dataset.aaInit = "1";

        const ctx = canvas.getContext("2d");
        const isBodyMap = canvasId === "aaPadLokasiNyeri";
        ctx.lineWidth = isBodyMap ? 6 : 2;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.strokeStyle = isBodyMap ? "rgba(220, 38, 38, 0.55)" : "#182848";

        let drawing = false;
        _aaPadState[canvasId] = false;

        const getPos = (e) => {
            const rect = canvas.getBoundingClientRect();
            const cx = e.touches ? e.touches[0].clientX : e.clientX;
            const cy = e.touches ? e.touches[0].clientY : e.clientY;
            return {
                x: (cx - rect.left) * (canvas.width / rect.width),
                y: (cy - rect.top) * (canvas.height / rect.height),
            };
        };

        const start = (e) => {
            drawing = true;
            _aaPadState[canvasId] = true;
            const p = getPos(e);
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            if (e.cancelable) e.preventDefault();
        };

        const move = (e) => {
            if (!drawing) return;
            const p = getPos(e);
            ctx.lineTo(p.x, p.y);
            ctx.stroke();
            if (e.cancelable) e.preventDefault();
        };

        const end = () => { drawing = false; };

        canvas.addEventListener("mousedown", start);
        canvas.addEventListener("mousemove", move);
        window.addEventListener("mouseup", end);
        canvas.addEventListener("touchstart", start, { passive: false });
        canvas.addEventListener("touchmove", move, { passive: false });
        canvas.addEventListener("touchend", end);
    });
}

function clearAAPad(canvasId) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
    _aaPadState[canvasId] = false;
}

function loadAAPadImage(canvasId, dataUrl) {
    clearAAPad(canvasId);
    if (!dataUrl) return;
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const img = new Image();
    img.onload = () => {
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        _aaPadState[canvasId] = true;
    };
    img.src = dataUrl;
}

function getAAPadDataUrl(canvasId) {
    if (!_aaPadState[canvasId]) return "";
    const canvas = document.getElementById(canvasId);
    return canvas ? canvas.toDataURL("image/png") : "";
}

function updateAsesmenAwalBadge(exists) {
    const badge = document.getElementById("badgeAsesmenAwal");
    if (!badge) return;
    badge.classList.remove("hidden", "tab-badge-empty", "tab-badge-ok");
    if (exists) {
        badge.textContent = "Sudah Diisi";
        badge.classList.add("tab-badge-ok");
    } else {
        badge.textContent = "Belum Diisi";
        badge.classList.add("tab-badge-empty");
    }
}

async function loadAsesmenAwalTab(kunjunganId) {
    if (!kunjunganId) return;
    const emptyEl = document.getElementById("asesmenEmptyState");
    const cardEl = document.getElementById("asesmenSummaryCard");
    const btnCetak = document.getElementById("btnCetakAsesmen");
    const btnIsi = document.getElementById("btnIsiAsesmen");

    try {
        const res = await fetch(`/api/klinik/asesmen-awal/${kunjunganId}`);
        const json = await res.json();
        if (!json.success) return;

        _aaContext = json;
        updateAsesmenAwalBadge(json.exists);

        if (!json.exists || !json.asesmen) {
            emptyEl?.classList.remove("hidden");
            cardEl?.classList.add("hidden");
            btnCetak?.classList.add("hidden");
            if (btnIsi) btnIsi.textContent = "+ Isi Asesmen Awal";
            return;
        }

        const a = json.asesmen;
        const p = json.pasien;
        emptyEl?.classList.add("hidden");
        cardEl?.classList.remove("hidden");
        btnCetak?.classList.remove("hidden");
        if (btnIsi) btnIsi.textContent = "✎ Edit Asesmen Awal";

        const setTxt = (id, val) => {
            const el = document.getElementById(id);
            if (el) el.textContent = val || "-";
        };

        setTxt("aaSumPoli", p.ruangan_nama);
        setTxt("aaSumPPA", `Perawat: ${a.perawat_nama || "-"} | Dokter: ${a.dokter_nama || p.nama_dokter || "-"}`);
        setTxt("aaSumTanggal", a.tanggal_asesmen || "-");
        setTxt("aaSumKeluhan", a.keluhan_utama);
        setTxt("aaSumAlergi", a.riwayat_alergi === "Ya" && a.detail_alergi ? `Ya (${a.detail_alergi})` : (a.riwayat_alergi || "Tidak"));
        setTxt("aaSumRPS", a.riwayat_penyakit_sekarang);
        setTxt("aaSumRPD", [a.riwayat_penyakit_dahulu, a.riwayat_penyakit_keluarga ? `Keluarga: ${a.riwayat_penyakit_keluarga}` : ""].filter(Boolean).join(" | "));
        setTxt("aaSumObat", a.riwayat_pengobatan);

        const ttvParts = [];
        if (a.kesadaran) ttvParts.push(`Kesadaran: ${a.kesadaran}`);
        if (a.gcs) ttvParts.push(`GCS: ${a.gcs}`);
        if (a.td_sistolik || a.td_diastolik) ttvParts.push(`TD: ${a.td_sistolik || "-"}/${a.td_diastolik || "-"} mmHg`);
        if (a.nadi) ttvParts.push(`Nadi: ${a.nadi} x/m`);
        if (a.rr) ttvParts.push(`RR: ${a.rr} x/m`);
        if (a.suhu) ttvParts.push(`Suhu: ${a.suhu}°C`);
        if (a.spo2) ttvParts.push(`SpO2: ${a.spo2}%`);
        if (a.bb || a.tb) ttvParts.push(`BB/TB: ${a.bb || "-"} kg / ${a.tb || "-"} cm`);
        if (a.imt) ttvParts.push(`IMT: ${a.imt}`);
        setTxt("aaSumTTV", ttvParts.join(" • "));

        const nyeriInfo = a.ada_keluhan_nyeri === "Ya"
            ? `Ya — ${a.metode_nyeri || "NRS"} (Skala ${a.skala_nyeri ?? 0}/10${a.kategori_nyeri ? ", " + a.kategori_nyeri : ""}${a.flacc_kategori ? ", FLACC: " + a.flacc_kategori : ""})`
            + (a.lokasi_nyeri ? ` | Lokasi: ${a.lokasi_nyeri}` : "")
            + (a.karakteristik_nyeri ? ` | Karakteristik: ${a.karakteristik_nyeri}` : "")
            + (a.keterangan_nyeri ? ` | Ket: ${a.keterangan_nyeri}` : "")
            : "Tidak ada keluhan nyeri (Skala 0/10)";
        setTxt("aaSumNyeri", nyeriInfo);
        setTxt("aaSumSkrining", `Jatuh: ${a.risiko_jatuh || "-"} | Fungsional: ${a.status_fungsional || "-"} | Gizi: ${a.skrining_gizi || "-"} | Psikososial: ${a.status_psikososial || "-"}`);
        setTxt("aaSumFisikMedis", a.pemeriksaan_fisik_medis);
        setTxt("aaSumDiagnosis", [a.diagnosis_kerja, a.diagnosis_banding ? `DD: ${a.diagnosis_banding}` : ""].filter(Boolean).join(" | "));
        setTxt("aaSumRencana", [a.rencana_terapi, a.rencana_penunjang ? `Penunjang: ${a.rencana_penunjang}` : ""].filter(Boolean).join(" | "));
        setTxt("aaSumEdukasi", a.edukasi_dokter);

        renderAAKhususSummary(a.jenis_asesmen || [], a.data_khusus || {});
    } catch (err) {
        console.error("loadAsesmenAwalTab error:", err);
    }
}

const AA_KHUSUS_SECTIONS = {
    NEONATUS: "aaSecNeonatus",
    ANAK: "aaSecAnak",
    MATERNITAS: "aaSecMaternitas",
    GERIATRI: "aaSecGeriatri",
    PENYAKIT_MENULAR: "aaSecMenular",
    TERMINAL: "aaSecTerminal",
};

function syncAAKhususVisibility() {
    const selected = Array.from(document.querySelectorAll(".aa-jenis-cb:checked")).map(cb => cb.value);
    Object.entries(AA_KHUSUS_SECTIONS).forEach(([key, secId]) => {
        document.getElementById(secId)?.classList.toggle("hidden", !selected.includes(key));
    });
}

function detectAAJenisFromContext(pasien) {
    const detected = [];
    const hintParts = [];

    if (pasien?.tanggal_lahir && pasien.tanggal_lahir !== "-") {
        const dob = new Date(pasien.tanggal_lahir);
        if (!isNaN(dob.getTime())) {
            const now = new Date();
            const diffDays = Math.floor((now - dob) / (1000 * 60 * 60 * 24));
            const ageYears = diffDays / 365.25;
            if (diffDays <= 28) {
                detected.push("NEONATUS");
                hintParts.push(`Neonatus (${diffDays} hari)`);
            } else if (ageYears < 18) {
                detected.push("ANAK");
                hintParts.push(`Anak (${Math.floor(ageYears)} thn)`);
            } else if (ageYears >= 60) {
                detected.push("GERIATRI");
                hintParts.push(`Geriatri (${Math.floor(ageYears)} thn)`);
            }
        }
    }

    if (window._currentTriaseData?.jenis_kasus === "Obsgyn") {
        detected.push("MATERNITAS");
        hintParts.push("Triase: Obsgyn");
    }

    const hintEl = document.getElementById("aaAutoDetectHint");
    if (hintEl) {
        if (hintParts.length) {
            hintEl.textContent = `Auto-deteksi: ${hintParts.join(" • ")}`;
            hintEl.classList.remove("hidden");
        } else {
            hintEl.textContent = "";
            hintEl.classList.add("hidden");
        }
    }
    return detected;
}

function populateAAKhususFields(jenisList = [], dataKhusus = {}) {
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v ?? ""; };
    const jenisSet = new Set(Array.isArray(jenisList) ? jenisList : []);
    document.querySelectorAll(".aa-jenis-cb").forEach(cb => {
        cb.checked = jenisSet.has(cb.value);
    });

    const neo = dataKhusus.neonatus || {};
    set("aa_neo_gestasi", neo.gestasi);
    set("aa_neo_cara_lahir", neo.cara_lahir);
    set("aa_neo_apgar", neo.apgar);
    set("aa_neo_bb_lahir", neo.bb_lahir);
    set("aa_neo_ketuban", neo.ketuban);
    set("aa_neo_refleks", neo.refleks);
    set("aa_neo_tali_pusat", neo.tali_pusat);
    set("aa_neo_ikterus", neo.ikterus);

    const anak = dataKhusus.anak || {};
    set("aa_anak_imunisasi", anak.imunisasi);
    set("aa_anak_wali", anak.wali);
    set("aa_anak_tumbang", anak.tumbang);
    set("aa_anak_gizi", anak.gizi);

    const mat = dataKhusus.maternitas || {};
    set("aa_mat_gpa", mat.gpa);
    set("aa_mat_hpht", mat.hpht);
    set("aa_mat_uk", mat.uk);
    set("aa_mat_tfu_djj", mat.tfu_djj);
    set("aa_mat_his", mat.his);
    set("aa_mat_ketuban", mat.ketuban);
    set("aa_mat_vt", mat.vt);

    const ger = dataKhusus.geriatri || {};
    set("aa_ger_adl", ger.adl);
    set("aa_ger_kognitif", ger.kognitif);
    set("aa_ger_polifarmasi", ger.polifarmasi);
    set("aa_ger_caregiver", ger.caregiver);

    const men = dataKhusus.menular || {};
    set("aa_men_gejala", men.gejala);
    set("aa_men_kontak", men.kontak);
    set("aa_men_isolasi", men.isolasi);
    set("aa_men_ruang", men.ruang);

    const term = dataKhusus.terminal || {};
    set("aa_term_gejala", term.gejala);
    set("aa_term_dnr", term.dnr);
    set("aa_term_spiritual", term.spiritual);
    set("aa_term_keluarga", term.keluarga);

    syncAAKhususVisibility();
}

function collectAAKhususPayload() {
    const val = (id) => document.getElementById(id)?.value?.trim() || "";
    const jenis_asesmen = Array.from(document.querySelectorAll(".aa-jenis-cb:checked")).map(cb => cb.value);
    const data_khusus = {};

    if (jenis_asesmen.includes("NEONATUS")) {
        data_khusus.neonatus = {
            gestasi: val("aa_neo_gestasi"), cara_lahir: val("aa_neo_cara_lahir"), apgar: val("aa_neo_apgar"),
            bb_lahir: val("aa_neo_bb_lahir"), ketuban: val("aa_neo_ketuban"), refleks: val("aa_neo_refleks"),
            tali_pusat: val("aa_neo_tali_pusat"), ikterus: val("aa_neo_ikterus"),
        };
    }
    if (jenis_asesmen.includes("ANAK")) {
        data_khusus.anak = {
            imunisasi: val("aa_anak_imunisasi"), wali: val("aa_anak_wali"),
            tumbang: val("aa_anak_tumbang"), gizi: val("aa_anak_gizi"),
        };
    }
    if (jenis_asesmen.includes("MATERNITAS")) {
        data_khusus.maternitas = {
            gpa: val("aa_mat_gpa"), hpht: val("aa_mat_hpht"), uk: val("aa_mat_uk"),
            tfu_djj: val("aa_mat_tfu_djj"), his: val("aa_mat_his"), ketuban: val("aa_mat_ketuban"), vt: val("aa_mat_vt"),
        };
    }
    if (jenis_asesmen.includes("GERIATRI")) {
        data_khusus.geriatri = {
            adl: val("aa_ger_adl"), kognitif: val("aa_ger_kognitif"),
            polifarmasi: val("aa_ger_polifarmasi"), caregiver: val("aa_ger_caregiver"),
        };
    }
    if (jenis_asesmen.includes("PENYAKIT_MENULAR")) {
        data_khusus.menular = {
            gejala: val("aa_men_gejala"), kontak: val("aa_men_kontak"),
            isolasi: val("aa_men_isolasi"), ruang: val("aa_men_ruang"),
        };
    }
    if (jenis_asesmen.includes("TERMINAL")) {
        data_khusus.terminal = {
            gejala: val("aa_term_gejala"), dnr: val("aa_term_dnr"),
            spiritual: val("aa_term_spiritual"), keluarga: val("aa_term_keluarga"),
        };
    }
    return { jenis_asesmen, data_khusus };
}

function renderAAKhususSummary(jenisList = [], dataKhusus = {}) {
    const wrap = document.getElementById("aaSumKhususWrap");
    const grid = document.getElementById("aaSumKhususGrid");
    if (!wrap || !grid) return;

    const jenis = Array.isArray(jenisList) ? jenisList : [];
    if (!jenis.length) {
        wrap.classList.add("hidden");
        grid.innerHTML = "";
        return;
    }

    const blocks = [];
    if (jenis.includes("NEONATUS") && dataKhusus.neonatus) {
        const d = dataKhusus.neonatus;
        blocks.push({ title: "Neonatus (0–28 Hari)", text: `Gestasi: ${d.gestasi || "-"} mgg | Lahir: ${d.cara_lahir || "-"} | APGAR: ${d.apgar || "-"} | BB Lahir: ${d.bb_lahir || "-"} gr | Refleks: ${d.refleks || "-"} | Ikterus: ${d.ikterus || "-"}` });
    }
    if (jenis.includes("ANAK") && dataKhusus.anak) {
        const d = dataKhusus.anak;
        blocks.push({ title: "Anak (< 18 Tahun)", text: `Imunisasi: ${d.imunisasi || "-"} | Wali: ${d.wali || "-"} | Tumbuh Kembang: ${d.tumbang || "-"} | Gizi: ${d.gizi || "-"}` });
    }
    if (jenis.includes("MATERNITAS") && dataKhusus.maternitas) {
        const d = dataKhusus.maternitas;
        blocks.push({ title: "Maternitas / Obstetri", text: `${d.gpa || "-"} | UK: ${d.uk || "-"} mgg | ${d.tfu_djj || "-"} | His: ${d.his || "-"} | Ketuban: ${d.ketuban || "-"} | VT: ${d.vt || "-"}` });
    }
    if (jenis.includes("GERIATRI") && dataKhusus.geriatri) {
        const d = dataKhusus.geriatri;
        blocks.push({ title: "Geriatri (≥ 60 Tahun)", text: `ADL: ${d.adl || "-"} | Kognitif: ${d.kognitif || "-"} | Polifarmasi: ${d.polifarmasi || "-"} | Caregiver: ${d.caregiver || "-"}` });
    }
    if (jenis.includes("PENYAKIT_MENULAR") && dataKhusus.menular) {
        const d = dataKhusus.menular;
        blocks.push({ title: "Penyakit Menular", text: `Gejala: ${d.gejala || "-"} | Kontak: ${d.kontak || "-"} | Isolasi: ${d.isolasi || "-"} | Ruang: ${d.ruang || "-"}` });
    }
    if (jenis.includes("TERMINAL") && dataKhusus.terminal) {
        const d = dataKhusus.terminal;
        blocks.push({ title: "Pasien Terminal", text: `Gejala: ${d.gejala || "-"} | DNR: ${d.dnr || "-"} | Spiritual: ${d.spiritual || "-"} | Keluarga: ${d.keluarga || "-"}` });
    }

    if (!blocks.length) {
        wrap.classList.add("hidden");
        grid.innerHTML = "";
        return;
    }

    grid.innerHTML = blocks.map(b => `
        <div class="resume-field">
            <label>${b.title}</label>
            <div class="resume-text-content">${b.text}</div>
        </div>
    `).join("");
    wrap.classList.remove("hidden");
}

document.addEventListener("change", (e) => {
    if (e.target.classList.contains("aa-jenis-cb")) {
        syncAAKhususVisibility();
    }
});

function calcAAIMT() {
    const bb = parseFloat(document.getElementById("aa_bb")?.value);
    const tb = parseFloat(document.getElementById("aa_tb")?.value);
    const imtEl = document.getElementById("aa_imt");
    if (!imtEl) return;
    if (bb > 0 && tb > 0) {
        const m = tb / 100;
        imtEl.value = (bb / (m * m)).toFixed(1);
    } else {
        imtEl.value = "";
    }
}

function setNyeriScore(score, autoSetYa = true) {
    const s = Math.max(0, Math.min(10, parseInt(score, 10) || 0));
    const hidden = document.getElementById("aa_skala_nyeri");
    if (hidden) hidden.value = s;

    document.querySelectorAll("#aaScaleNums .nyeri-num-btn").forEach((btn) => {
        btn.classList.toggle("active", Number(btn.dataset.score) === s);
    });

    const faceTarget = s === 0 ? 0 : s <= 2 ? 2 : s <= 4 ? 4 : s <= 6 ? 6 : s <= 8 ? 8 : 10;
    document.querySelectorAll("#aaFacesRow .nyeri-face-card").forEach((card) => {
        card.classList.toggle("active", Number(card.dataset.score) === faceTarget);
    });

    const catVal = s >= 7 ? "Nyeri Berat (7-10)" : s >= 4 ? "Nyeri Sedang (4-6)" : s >= 1 ? "Nyeri Ringan (1-3)" : "";
    document.querySelectorAll('input[name="aa_kategori_nyeri"]').forEach((r) => {
        r.checked = (r.value === catVal);
    });

    if (autoSetYa && s > 0) {
        const yaRadio = document.querySelector('input[name="aa_ada_nyeri"][value="Ya"]');
        if (yaRadio) yaRadio.checked = true;
        toggleAdaNyeriUI();
    }
}

function toggleAdaNyeriUI() {
    const val = document.querySelector('input[name="aa_ada_nyeri"]:checked')?.value || "Tidak";
    const wrap = document.getElementById("aaNyeriDetailWrap");
    if (!wrap) return;
    wrap.classList.toggle("is-disabled", val === "Tidak");
    if (val === "Tidak") {
        setNyeriScore(0, false);
    }
}

function applyTriaseToAsesmenModal({ forceOverwrite = false } = {}) {
    const tr = window._currentTriaseData;
    if (!tr) return false;

    const setIf = (id, v) => {
        const el = document.getElementById(id);
        if (!el || v === null || v === undefined || String(v).trim() === "") return;
        if (forceOverwrite || !String(el.value || "").trim()) {
            el.value = v;
        }
    };

    setIf("aa_keluhan_utama", tr.keluhan_utama);
    if (tr.riwayat_alergi) {
        const alSel = document.getElementById("aa_riwayat_alergi");
        if (alSel && (forceOverwrite || alSel.value === "Tidak")) alSel.value = "Ya";
        setIf("aa_detail_alergi", tr.riwayat_alergi);
    }

    const rpsParts = [];
    if (tr.cara_datang) rpsParts.push(`Cara datang: ${tr.cara_datang}`);
    if (tr.jenis_kasus) rpsParts.push(`Jenis kasus: ${tr.jenis_kasus}`);
    if (tr.kondisi_masuk) rpsParts.push(`Kondisi masuk: ${tr.kondisi_masuk}`);
    if (tr.is_trauma) {
        const traumaInfo = [tr.jenis_kecelakaan, tr.lokasi_kejadian, tr.mekanisme_trauma].filter(Boolean).join(" — ");
        if (traumaInfo) rpsParts.push(`Trauma: ${traumaInfo}`);
    }
    if (rpsParts.length) setIf("aa_rps", rpsParts.join(". "));

    setIf("aa_kesadaran", tr.kesadaran_nama);
    if (tr.gcs_e || tr.gcs_v || tr.gcs_m) {
        const gcsStr = `E${tr.gcs_e || "-"} V${tr.gcs_v || "-"} M${tr.gcs_m || "-"}`;
        setIf("aa_gcs", gcsStr);
    }
    setIf("aa_td_sistolik", tr.td_sistolik);
    setIf("aa_td_diastolik", tr.td_diastolik);
    setIf("aa_nadi", tr.nadi);
    setIf("aa_rr", tr.rr);
    setIf("aa_suhu", tr.suhu);
    setIf("aa_spo2", tr.spo2);

    if (tr.skala_nyeri !== null && tr.skala_nyeri !== undefined && tr.skala_nyeri !== "") {
        const s = Number(tr.skala_nyeri) || 0;
        if (s > 0 && (forceOverwrite || Number(document.getElementById("aa_skala_nyeri")?.value || 0) === 0)) {
            setNyeriScore(s, true);
        }
    }

    if (tr.risiko_jatuh === "Ya") {
        const rjEl = document.getElementById("aa_risiko_jatuh");
        if (rjEl && (forceOverwrite || rjEl.value === "Tidak Berisiko")) {
            rjEl.value = "Risiko Tinggi";
        }
    }
    return true;
}

let _aaPpaLoaded = false;

async function ensureAAPpaDropdowns(defaultPerawat = "", defaultDokter = "") {
    const selPerawat = document.getElementById("aa_perawat_nama");
    const selDokter = document.getElementById("aa_dokter_nama");
    if (!selPerawat || !selDokter) return;

    if (!_aaPpaLoaded) {
        try {
            const res = await fetch("/api/soap/master/ppa");
            const list = await res.json();
            if (Array.isArray(list)) {
                const perawatList = list.filter(x => /perawat|bidan/i.test(x.profesi || ""));
                const dokterList = list.filter(x => /dokter/i.test(x.profesi || ""));

                selPerawat.innerHTML = `<option value="">-- Pilih Perawat --</option>` +
                    perawatList.map(x => `<option value="${escRwy(x.nama_lengkap)}">${escRwy(x.nama_lengkap)}</option>`).join("");
                selDokter.innerHTML = `<option value="">-- Pilih Dokter DPJP --</option>` +
                    dokterList.map(x => `<option value="${escRwy(x.nama_lengkap)}">${escRwy(x.nama_lengkap)}</option>`).join("");
                _aaPpaLoaded = true;
            }
        } catch (e) {
            console.error("Gagal memuat master PPA:", e);
        }
    }

    const matchSelectVal = (sel, targetVal) => {
        const valTrim = (targetVal || "").trim();
        if (!valTrim) {
            sel.value = "";
            return;
        }
        const norm = (s) => s.toLowerCase().replace(/^dr\.?\s+/i, "").trim();
        const tNorm = norm(valTrim);
        const found = Array.from(sel.options).find(opt =>
            opt.value && (opt.value.toLowerCase() === valTrim.toLowerCase() || norm(opt.value) === tNorm)
        );
        if (found) {
            sel.value = found.value;
        } else {
            const opt = document.createElement("option");
            opt.value = valTrim;
            opt.textContent = valTrim;
            sel.appendChild(opt);
            sel.value = valTrim;
        }
    };

    matchSelectVal(selPerawat, defaultPerawat);
    matchSelectVal(selDokter, defaultDokter);
}

async function openAsesmenAwalModal() {
    initAASignaturePads();
    if (!_aaContext) return;
    const p = _aaContext.pasien;
    const a = _aaContext.asesmen || {};

    document.getElementById("aa_kunjungan_id").value = p.kunjungan_id;
    document.getElementById("aa_pasien_id").value = p.pasien_id;
    document.getElementById("aa_no_rm").textContent = p.no_rm || "-";
    document.getElementById("aa_nama").textContent = p.nama_lengkap || "-";
    document.getElementById("aa_tgl_lahir").textContent = p.tanggal_lahir || "-";
    document.getElementById("aa_jk").textContent = p.jenis_kelamin || "-";
    document.getElementById("aa_poli_dokter").textContent = `${p.ruangan_nama || "-"} / ${p.nama_dokter || "-"}`;

    const setVal = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.value = val ?? "";
    };

    const nowLocal = new Date();
    nowLocal.setMinutes(nowLocal.getMinutes() - nowLocal.getTimezoneOffset());
    const defaultDt = nowLocal.toISOString().slice(0, 16);

    setVal("aa_tanggal_asesmen", a.tanggal_asesmen ? a.tanggal_asesmen.replace(" ", "T").slice(0, 16) : defaultDt);
    await ensureAAPpaDropdowns(a.perawat_nama || "", a.dokter_nama || p.nama_dokter || "");
    setVal("aa_keluhan_utama", a.keluhan_utama);
    setVal("aa_rps", a.riwayat_penyakit_sekarang);
    setVal("aa_rpd", a.riwayat_penyakit_dahulu);
    setVal("aa_rpk", a.riwayat_penyakit_keluarga);
    setVal("aa_riwayat_alergi", a.riwayat_alergi || "Tidak");
    setVal("aa_detail_alergi", a.detail_alergi);
    setVal("aa_riwayat_pengobatan", a.riwayat_pengobatan);
    setVal("aa_kesadaran", a.kesadaran);
    setVal("aa_gcs", a.gcs);
    setVal("aa_td_sistolik", a.td_sistolik);
    setVal("aa_td_diastolik", a.td_diastolik);
    setVal("aa_nadi", a.nadi);
    setVal("aa_rr", a.rr);
    setVal("aa_suhu", a.suhu);
    setVal("aa_spo2", a.spo2);
    setVal("aa_bb", a.bb);
    setVal("aa_tb", a.tb);
    setVal("aa_imt", a.imt);
    setVal("aa_skala_nyeri", a.skala_nyeri ?? 0);
    setVal("aa_lokasi_nyeri", a.lokasi_nyeri);
    setVal("aa_karakteristik_nyeri", a.karakteristik_nyeri);
    setVal("aa_keterangan_nyeri", a.keterangan_nyeri);

    const adaNyeri = a.ada_keluhan_nyeri || ((a.skala_nyeri ?? 0) > 0 ? "Ya" : "Tidak");
    const rAda = document.querySelector(`input[name="aa_ada_nyeri"][value="${adaNyeri}"]`);
    if (rAda) rAda.checked = true;
    const metodeNyeri = a.metode_nyeri || "NRS / VAS / Wong-Baker FACES";
    const rMet = document.querySelector(`input[name="aa_metode_nyeri"][value="${metodeNyeri}"]`);
    if (rMet) rMet.checked = true;

    document.querySelectorAll('input[name="aa_kategori_nyeri"]').forEach(r => { r.checked = (r.value === (a.kategori_nyeri || "")); });
    document.querySelectorAll('input[name="aa_flacc_kategori"]').forEach(r => { r.checked = (r.value === (a.flacc_kategori || "")); });
    document.querySelectorAll('input[name="aa_nyeri_berpindah"]').forEach(r => { r.checked = (r.value === (a.nyeri_berpindah || "")); });
    document.querySelectorAll('input[name="aa_durasi_nyeri"]').forEach(r => { r.checked = (r.value === (a.durasi_nyeri || "")); });
    document.querySelectorAll('input[name="aa_frekuensi_nyeri"]').forEach(r => { r.checked = (r.value === (a.frekuensi_nyeri || "")); });
    document.querySelectorAll('input[name="aa_sering_nyeri"]').forEach(r => { r.checked = (r.value === (a.sering_nyeri || "")); });
    document.querySelectorAll('input[name="aa_lama_nyeri"]').forEach(r => { r.checked = (r.value === (a.lama_nyeri || "")); });

    const rasaSet = new Set((a.rasa_nyeri || "").split(",").map(s => s.trim()).filter(Boolean));
    document.querySelectorAll('input[name="aa_rasa_nyeri"]').forEach(c => { c.checked = rasaSet.has(c.value); });
    const faktorSet = new Set((a.faktor_nyeri || "").split(",").map(s => s.trim()).filter(Boolean));
    document.querySelectorAll('input[name="aa_faktor_nyeri"]').forEach(c => { c.checked = faktorSet.has(c.value); });

    loadAAPadImage("aaPadLokasiNyeri", a.lokasi_nyeri_img || "");
    setNyeriScore(a.skala_nyeri ?? 0, false);
    toggleAdaNyeriUI();
    setVal("aa_risiko_jatuh", a.risiko_jatuh || "Tidak Berisiko");
    setVal("aa_status_fungsional", a.status_fungsional || "Mandiri");
    setVal("aa_skrining_gizi", a.skrining_gizi || "Normal");
    setVal("aa_status_psikososial", a.status_psikososial || "Tenang");
    setVal("aa_edukasi_kebutuhan", a.edukasi_kebutuhan);
    setVal("aa_pemeriksaan_fisik_medis", a.pemeriksaan_fisik_medis);
    setVal("aa_diagnosis_kerja", a.diagnosis_kerja);
    setVal("aa_diagnosis_banding", a.diagnosis_banding);
    setVal("aa_rencana_terapi", a.rencana_terapi);
    setVal("aa_rencana_penunjang", a.rencana_penunjang);
    setVal("aa_edukasi_dokter", a.edukasi_dokter);

    loadAAPadImage("aaPadPerawat", a.ttd_perawat || "");
    loadAAPadImage("aaPadDokter", a.ttd_dokter || (!_aaContext.exists ? (p.dokter_ttd_master || "") : ""));

    if (!_aaContext.exists) {
        const autoJenis = detectAAJenisFromContext(p);
        populateAAKhususFields(autoJenis, {});
        applyTriaseToAsesmenModal({ forceOverwrite: false });
    } else {
        detectAAJenisFromContext(p);
        populateAAKhususFields(a.jenis_asesmen || [], a.data_khusus || {});
    }

    document.getElementById("modalAsesmenAwal").classList.remove("hidden");
    document.body.classList.add("ic-no-scroll");
}

function closeAsesmenAwalModal() {
    document.getElementById("modalAsesmenAwal")?.classList.add("hidden");
    document.body.classList.remove("ic-no-scroll");
}

async function saveAsesmenAwal() {
    const val = (id) => document.getElementById(id)?.value ?? "";
    const payload = {
        kunjungan_id: Number(val("aa_kunjungan_id")),
        pasien_id: Number(val("aa_pasien_id")),
        tanggal_asesmen: val("aa_tanggal_asesmen"),
        perawat_nama: val("aa_perawat_nama").trim(),
        dokter_nama: val("aa_dokter_nama").trim(),
        keluhan_utama: val("aa_keluhan_utama").trim(),
        riwayat_penyakit_sekarang: val("aa_rps").trim(),
        riwayat_penyakit_dahulu: val("aa_rpd").trim(),
        riwayat_penyakit_keluarga: val("aa_rpk").trim(),
        riwayat_alergi: val("aa_riwayat_alergi"),
        detail_alergi: val("aa_detail_alergi").trim(),
        riwayat_pengobatan: val("aa_riwayat_pengobatan").trim(),
        kesadaran: val("aa_kesadaran").trim(),
        gcs: val("aa_gcs").trim(),
        td_sistolik: val("aa_td_sistolik"),
        td_diastolik: val("aa_td_diastolik"),
        nadi: val("aa_nadi"),
        rr: val("aa_rr"),
        suhu: val("aa_suhu"),
        spo2: val("aa_spo2"),
        bb: val("aa_bb"),
        tb: val("aa_tb"),
        imt: val("aa_imt"),
        skala_nyeri: val("aa_skala_nyeri"),
        ada_keluhan_nyeri: document.querySelector('input[name="aa_ada_nyeri"]:checked')?.value || "Tidak",
        metode_nyeri: document.querySelector('input[name="aa_metode_nyeri"]:checked')?.value || "NRS / VAS / Wong-Baker FACES",
        kategori_nyeri: document.querySelector('input[name="aa_kategori_nyeri"]:checked')?.value || "",
        flacc_kategori: document.querySelector('input[name="aa_flacc_kategori"]:checked')?.value || "",
        keterangan_nyeri: val("aa_keterangan_nyeri").trim(),
        lokasi_nyeri: val("aa_lokasi_nyeri").trim(),
        lokasi_nyeri_img: getAAPadDataUrl("aaPadLokasiNyeri"),
        nyeri_berpindah: document.querySelector('input[name="aa_nyeri_berpindah"]:checked')?.value || "",
        durasi_nyeri: document.querySelector('input[name="aa_durasi_nyeri"]:checked')?.value || "",
        rasa_nyeri: Array.from(document.querySelectorAll('input[name="aa_rasa_nyeri"]:checked')).map(c => c.value).join(", "),
        frekuensi_nyeri: document.querySelector('input[name="aa_frekuensi_nyeri"]:checked')?.value || "",
        sering_nyeri: document.querySelector('input[name="aa_sering_nyeri"]:checked')?.value || "",
        lama_nyeri: document.querySelector('input[name="aa_lama_nyeri"]:checked')?.value || "",
        faktor_nyeri: Array.from(document.querySelectorAll('input[name="aa_faktor_nyeri"]:checked')).map(c => c.value).join(", "),
        karakteristik_nyeri: val("aa_karakteristik_nyeri").trim(),
        risiko_jatuh: val("aa_risiko_jatuh"),
        status_fungsional: val("aa_status_fungsional"),
        skrining_gizi: val("aa_skrining_gizi"),
        status_psikososial: val("aa_status_psikososial"),
        edukasi_kebutuhan: val("aa_edukasi_kebutuhan").trim(),
        pemeriksaan_fisik_medis: val("aa_pemeriksaan_fisik_medis").trim(),
        diagnosis_kerja: val("aa_diagnosis_kerja").trim(),
        diagnosis_banding: val("aa_diagnosis_banding").trim(),
        rencana_terapi: val("aa_rencana_terapi").trim(),
        rencana_penunjang: val("aa_rencana_penunjang").trim(),
        edukasi_dokter: val("aa_edukasi_dokter").trim(),
        ttd_perawat: getAAPadDataUrl("aaPadPerawat"),
        ttd_dokter: getAAPadDataUrl("aaPadDokter"),
        ...collectAAKhususPayload(),
    };

    const btn = document.getElementById("btnSimpanAA");
    btn.disabled = true;
    btn.textContent = "Menyimpan...";

    try {
        const res = await fetch("/api/klinik/asesmen-awal/upsert", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        });
        const json = await res.json();
        if (!json.success) {
            alert(json.message || "Gagal menyimpan Asesmen Awal");
            return false;
        }
        await loadAsesmenAwalTab(payload.kunjungan_id);
        closeAsesmenAwalModal();
        Swal.fire({
            icon: "success",
            title: "Berhasil Disimpan",
            text: "Asesmen Awal Rawat Darurat berhasil disimpan.",
            timer: 1800,
            showConfirmButton: false,
            didOpen: () => { const c = document.querySelector(".swal2-container"); if (c) c.style.zIndex = "99999"; }
        });
        return true;
    } catch (err) {
        console.error("saveAsesmenAwal error:", err);
        Swal.fire({
            icon: "error",
            title: "Gagal Menyimpan",
            text: "Terjadi kesalahan saat menyimpan Asesmen Awal.",
            didOpen: () => { const c = document.querySelector(".swal2-container"); if (c) c.style.zIndex = "99999"; }
        });
        return false;
    } finally {
        btn.disabled = false;
        btn.textContent = "💾 Simpan Asesmen Awal";
    }
}

document.getElementById("btnIsiAsesmen")?.addEventListener("click", openAsesmenAwalModal);
document.getElementById("btnCloseAAModal")?.addEventListener("click", closeAsesmenAwalModal);
document.getElementById("btnBatalAA")?.addEventListener("click", closeAsesmenAwalModal);
document.getElementById("modalAsesmenAwal")?.addEventListener("click", (e) => {
    if (e.target.id === "modalAsesmenAwal") closeAsesmenAwalModal();
});
document.getElementById("aa_bb")?.addEventListener("input", calcAAIMT);
document.getElementById("aa_tb")?.addEventListener("input", calcAAIMT);
document.getElementById("btnSimpanAA")?.addEventListener("click", saveAsesmenAwal);

document.getElementById("btnCetakAsesmen")?.addEventListener("click", () => {
    const kid = _aaContext?.pasien?.kunjungan_id;
    if (kid) window.open(`/klinik/print/asesmen-awal/${kid}`, "_blank");
});

document.getElementById("btnPrintAA")?.addEventListener("click", async () => {
    const kid = document.getElementById("aa_kunjungan_id")?.value;
    if (!kid) return;
    const saved = await saveAsesmenAwal();
    if (saved) window.open(`/klinik/print/asesmen-awal/${kid}`, "_blank");
});

document.getElementById("btnTarikTriaseAsesmen")?.addEventListener("click", () => {
    if (!window._currentTriaseData) {
        Swal.fire({ icon: "info", title: "Belum Ada Triase", text: "Silakan isi dan simpan Triase terlebih dahulu.", didOpen: () => { const c = document.querySelector(".swal2-container"); if (c) c.style.zIndex = "99999"; } });
        return;
    }
    applyTriaseToAsesmenModal({ forceOverwrite: true });
    Swal.fire({ icon: "success", title: "Data Triase Ditarik", text: "Keluhan, tanda vital, nyeri, alergi, dan risiko jatuh dari Triase telah diisikan.", timer: 1400, showConfirmButton: false, didOpen: () => { const c = document.querySelector(".swal2-container"); if (c) c.style.zIndex = "99999"; } });
});

document.getElementById("btnTarikSOAPAsesmen")?.addEventListener("click", async () => {
    const kid = document.getElementById("aa_kunjungan_id")?.value;
    if (!kid) return;
    try {
        const res = await fetch(`/api/klinik/asesmen-awal/tarik-soap/${kid}`);
        const json = await res.json();
        if (!json.success) {
            alert(json.message || "Belum ada data SOAP");
            return;
        }
        const d = json.data;
        const setIf = (id, v) => {
            const el = document.getElementById(id);
            if (el && v !== null && v !== undefined && String(v) !== "") el.value = v;
        };
        setIf("aa_keluhan_utama", d.keluhan_utama);
        setIf("aa_riwayat_alergi", d.riwayat_alergi);
        setIf("aa_detail_alergi", d.detail_alergi);
        setIf("aa_kesadaran", d.kesadaran);
        setIf("aa_gcs", d.gcs);
        setIf("aa_td_sistolik", d.td_sistolik);
        setIf("aa_td_diastolik", d.td_diastolik);
        setIf("aa_nadi", d.nadi);
        setIf("aa_rr", d.rr);
        setIf("aa_suhu", d.suhu);
        setIf("aa_spo2", d.spo2);
        setIf("aa_bb", d.bb);
        setIf("aa_tb", d.tb);
        setIf("aa_imt", d.imt);
        setIf("aa_skala_nyeri", d.skala_nyeri);
        setIf("aa_pemeriksaan_fisik_medis", d.pemeriksaan_fisik_medis);
        setIf("aa_diagnosis_kerja", d.diagnosis_kerja);
        setIf("aa_edukasi_dokter", d.edukasi_dokter);
        calcAAIMT();
    } catch (err) {
        console.error("tarikSOAPAsesmen error:", err);
    }
});

document.addEventListener("click", (e) => {
    const clr = e.target.closest("[data-clear-pad]");
    if (clr && (clr.dataset.clearPad === "aaPadPerawat" || clr.dataset.clearPad === "aaPadDokter")) {
        clearAAPad(clr.dataset.clearPad);
    }
    const numBtn = e.target.closest("#aaScaleNums .nyeri-num-btn");
    if (numBtn) {
        setNyeriScore(numBtn.dataset.score, true);
        return;
    }
    const faceCard = e.target.closest("#aaFacesRow .nyeri-face-card");
    if (faceCard) {
        setNyeriScore(faceCard.dataset.score, true);
    }
});

document.querySelectorAll('input[name="aa_ada_nyeri"]').forEach((r) => {
    r.addEventListener("change", toggleAdaNyeriUI);
});

document.getElementById("btnClearBodyMap")?.addEventListener("click", () => {
    clearAAPad("aaPadLokasiNyeri");
});

// ============================================================
// CPPT / TAMBAH SOAP MODAL ENHANCEMENTS (STANDAR RAWAT JALAN)
// ============================================================
function populateSOAPContextBar() {
    const txt = (id) => document.getElementById(id)?.textContent?.trim() || "-";
    const set = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val || "-";
    };

    set("soapCtxNama", txt("panelPasienNama"));
    const rm = txt("panelPasienRM");
    const kunj = txt("panelPasienKunjungan");
    set("soapCtxRM", kunj && kunj !== "-" ? `${rm} / ${kunj}` : rm);
    set("soapCtxUmur", txt("panelPasienUmur"));
    set("soapCtxRuangan", txt("panelPasienRuangan"));
    set("soapCtxDokter", txt("panelPasienDokter"));

    const cb = txt("panelPasienCaraBayar");
    const pen = txt("panelPasienPenjamin");
    set("soapCtxBayar", pen && pen !== "-" && pen !== cb ? `${cb} (${pen})` : cb);
}

function buildCombinedAnamnesa() {
    const utama = document.getElementById("inputAnamnesa")?.value.trim() || "";
    const rPenyakit = document.getElementById("inputRiwayatPenyakit")?.value.trim() || "";
    const rObat = document.getElementById("inputRiwayatPengobatan")?.value.trim() || "";

    const parts = [];
    if (utama) parts.push(utama);
    if (rPenyakit && !utama.includes(rPenyakit)) parts.push(`Riwayat Penyakit: ${rPenyakit}`);
    if (rObat && !utama.includes(rObat)) parts.push(`Riwayat Pengobatan: ${rObat}`);
    return parts.join("\n");
}

if (!window.__riSoapHandlersBound) {
function setSOAPBadge(badgeId, isFilled, emptyLabel = "Opsional") {
    const el = document.getElementById(badgeId);
    if (!el) return;
    el.classList.remove("badge-filled", "badge-empty", "badge-optional");
    if (isFilled) {
        el.textContent = "Terisi";
        el.classList.add("badge-filled");
    } else if (emptyLabel === "Kosong") {
        el.textContent = "Kosong";
        el.classList.add("badge-empty");
    } else {
        el.textContent = "Opsional";
        el.classList.add("badge-optional");
    }
}

function updateSOAPSectionBadges() {
    const val = (id) => document.getElementById(id)?.value?.trim() || "";

    const sFilled = !!(
        val("inputAnamnesa") ||
        val("inputRiwayatPenyakit") ||
        val("inputRiwayatPengobatan") ||
        val("inputAlergiObat") ||
        val("inputAlergiMakanan")
    );
    setSOAPBadge("badgeSecS", sFilled, "Kosong");

    const oIds = [
        "inputKesadaran", "inputGCS_E", "inputGCS_V", "inputGCS_M",
        "inputTD_Sistolik", "inputTD_Diastolik", "inputNadi", "inputRR",
        "inputSuhu", "inputBB", "inputTB", "inputSaturasi", "inputSkalaNyeri",
        "inputCatatanFisik"
    ];
    setSOAPBadge("badgeSecO", oIds.some((id) => val(id) !== ""), "Opsional");

    const aFilled = (
        (typeof diagnosa10List !== "undefined" && diagnosa10List.length > 0) ||
        (typeof diagnosa9List !== "undefined" && diagnosa9List.length > 0)
    );
    setSOAPBadge("badgeSecA", aFilled, "Opsional");

    const pFilled = (
        val("inputInstruksiEdukasi") !== "" ||
        (typeof resepList !== "undefined" && resepList.length > 0) ||
        (typeof orderLabList !== "undefined" && orderLabList.length > 0) ||
        (typeof orderPaList !== "undefined" && orderPaList.length > 0) ||
        (typeof orderRadList !== "undefined" && orderRadList.length > 0)
    );
    setSOAPBadge("badgeSecP", pFilled, "Opsional");
}

function syncSOAPVerifStyles() {
    const chkD = document.getElementById("chkVerifDokter");
    const lblD = document.getElementById("lblVerifDokter");
    const chkP = document.getElementById("chkVerifPerawat");
    const lblP = document.getElementById("lblVerifPerawat");
    if (lblD && chkD) lblD.classList.toggle("is-checked", chkD.checked);
    if (lblP && chkP) lblP.classList.toggle("is-checked", chkP.checked);
}

document.getElementById("popupSOAPBody")?.addEventListener("input", updateSOAPSectionBadges);
document.getElementById("popupSOAPBody")?.addEventListener("change", updateSOAPSectionBadges);
document.getElementById("chkVerifDokter")?.addEventListener("change", syncSOAPVerifStyles);
document.getElementById("chkVerifPerawat")?.addEventListener("change", syncSOAPVerifStyles);

document.addEventListener("click", (e) => {
    const toggle = e.target.closest("#popupSOAP .toggle-section");
    if (toggle) {
        const sec = toggle.closest(".form-section.collapsible");
        if (sec) sec.classList.toggle("active");
        return;
    }

    const pill = e.target.closest(".soap-nav-pill[data-jump-sec]");
    if (pill) {
        const sec = document.getElementById(pill.dataset.jumpSec);
        if (sec) {
            sec.classList.add("active");
            sec.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        return;
    }

    if (e.target.id === "btnSoapModalExpandAll") {
        document.querySelectorAll("#popupSOAP .form-section.collapsible").forEach((s) => s.classList.add("active"));
        return;
    }

    if (e.target.id === "btnSoapModalCollapseAll") {
        document.querySelectorAll("#popupSOAP .form-section.collapsible").forEach((s) => s.classList.remove("active"));
        return;
    }

    if (e.target.closest("#btnCopyPrevSOAP")) {
        (async () => {
            const kid = typeof currentKunjunganID !== "undefined" ? currentKunjunganID : null;
            if (!kid) return;
            const btn = document.getElementById("btnCopyPrevSOAP");
            btn.disabled = true;
            btn.textContent = "Memuat...";
            try {
                const res = await fetch(`/api/soap/list/${kid}`);
                const list = await res.json();
                if (!Array.isArray(list) || list.length === 0) {
                    Swal.fire({ icon: "info", title: "Kosong", text: "Belum ada catatan SOAP sebelumnya pada kunjungan ini.", didOpen: () => { const c = document.querySelector(".swal2-container"); if (c) c.style.zIndex = "99999"; } });
                    return;
                }
                const prev = list[0];
                if (prev.anamnesa) document.getElementById("inputAnamnesa").value = prev.anamnesa;
                const applyAllergy = (radioName, inputId, val) => {
                    const clean = (val || "").trim();
                    const targetVal = clean ? "ya" : "tidak";
                    const radio = document.querySelector(`input[name="${radioName}"][value="${targetVal}"]`);
                    if (radio) {
                        radio.checked = true;
                        radio.dispatchEvent(new Event("change", { bubbles: true }));
                    }
                    const inp = document.getElementById(inputId);
                    if (inp) {
                        inp.value = clean;
                        inp.classList.toggle("hidden", !clean);
                    }
                };
                applyAllergy("alergiObat", "inputAlergiObat", prev.alergi_obat);
                applyAllergy("alergiMakanan", "inputAlergiMakanan", prev.alergi_makanan);
                updateSOAPSectionBadges();
            } catch (err) {
                console.error("Copy prev SOAP error:", err);
            } finally {
                btn.disabled = false;
                btn.textContent = "📋 Salin dari SOAP Sebelumnya";
            }
        })();
        return;
    }

    if (e.target.closest("#btnTarikAsesmenKeSOAP")) {
        (async () => {
            const kid = typeof currentKunjunganID !== "undefined" ? currentKunjunganID : null;
            if (!kid) return;
            const btn = document.getElementById("btnTarikAsesmenKeSOAP");
            btn.disabled = true;
            btn.textContent = "Memuat...";
            try {
                const res = await fetch(`/api/klinik/asesmen-awal/${kid}`);
                const json = await res.json();
                if (!json.success || !json.exists || !json.asesmen) {
                    Swal.fire({ icon: "info", title: "Belum Ada Asesmen", text: "Asesmen Awal belum diisi pada kunjungan ini.", didOpen: () => { const c = document.querySelector(".swal2-container"); if (c) c.style.zIndex = "99999"; } });
                    return;
                }
                const a = json.asesmen;
                const setVal = (id, v) => {
                    const el = document.getElementById(id);
                    if (el && v !== null && v !== undefined && String(v) !== "") el.value = v;
                };
                setVal("inputAnamnesa", a.keluhan_utama);
                setVal("inputRiwayatPenyakit", [a.riwayat_penyakit_sekarang, a.riwayat_penyakit_dahulu].filter(Boolean).join(" | "));
                setVal("inputRiwayatPengobatan", a.riwayat_pengobatan);
                setVal("inputTD_Sistolik", a.td_sistolik);
                setVal("inputTD_Diastolik", a.td_diastolik);
                setVal("inputNadi", a.nadi);
                setVal("inputRR", a.rr);
                setVal("inputSuhu", a.suhu);
                setVal("inputSaturasi", a.spo2);
                setVal("inputBB", a.bb);
                setVal("inputTB", a.tb);
                setVal("inputSkalaNyeri", a.skala_nyeri);
                setVal("inputCatatanFisik", a.pemeriksaan_fisik_medis);
                setVal("inputInstruksiEdukasi", a.edukasi_dokter);
                if (a.riwayat_alergi === "Ya" && a.detail_alergi) {
                    const radioYa = document.querySelector('input[name="alergiObat"][value="ya"]');
                    const txt = document.getElementById("inputAlergiObat");
                    if (radioYa && txt) {
                        radioYa.checked = true;
                        txt.classList.remove("hidden");
                        txt.value = a.detail_alergi;
                    }
                }
                updateSOAPSectionBadges();
                Swal.fire({ icon: "success", title: "Berhasil", text: "Data Asesmen Awal ditarik ke CPPT.", timer: 1400, showConfirmButton: false, didOpen: () => { const c = document.querySelector(".swal2-container"); if (c) c.style.zIndex = "99999"; } });
            } catch (err) {
                console.error("tarikAsesmenKeSOAP error:", err);
            } finally {
                btn.disabled = false;
                btn.textContent = "⬇ Tarik Asesmen";
            }
        })();
    }
});
} // end !window.__riSoapHandlersBound


window.loadAsesmenAwalTab = loadAsesmenAwalTab;
