/* =====================================================================
   INFORMASI VERIFIKASI KEPERAWATAN — FRONTEND CONTROLLER
   ===================================================================== */
(function () {
    "use strict";

    const API_BASE = "/api/rawat_inap/verifikasi_askep";

    const state = {
        rbac: {
            is_admin: false,
            can_verify: false,
            can_batal: false,
            lock_ruangan: false,
            default_ruangan_id: null,
            allowed_ruangan_ids: []
        },
        currentUserNama: "",
        ruanganList: [],
        mengetahuiList: [],
        items: [],
        defaults: {
            start_date: "",
            end_date: ""
        }
    };

    function el(id) {
        return document.getElementById(id);
    }

    function esc(str) {
        if (str === null || str === undefined) return "";
        return String(str)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function showToast(msg, isError) {
        const toast = el("vaToast");
        if (!toast) return;
        toast.textContent = msg;
        toast.className = "va-toast" + (isError ? " is-error" : "");
        toast.style.display = "block";
        clearTimeout(toast._timer);
        toast._timer = setTimeout(() => {
            toast.style.display = "none";
        }, 3400);
    }

    async function apiFetch(url, options) {
        const headers = { ...(options && options.headers ? options.headers : {}) };
        if (options && options.body && !headers["Content-Type"]) {
            headers["Content-Type"] = "application/json";
        }
        headers["X-DSH-REQUEST"] = "1";
        if (window.DSH_CSRF_TOKEN) {
            headers["X-CSRF-Token"] = window.DSH_CSRF_TOKEN;
        }
        const res = await fetch(url, { ...(options || {}), headers });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.success === false) {
            throw new Error(data.message || data.msg || ("HTTP " + res.status));
        }
        return data;
    }

    function formatDateTime(val) {
        if (!val) return "-";
        const clean = String(val).replace("T", " ").slice(0, 16);
        return clean;
    }

    function renderStatusBadge(status) {
        const norm = String(status || "DRAFT").toUpperCase();
        if (norm === "TERVERIFIKASI") {
            return '<span class="va-badge va-badge-verified">✓ Telah Di Verifikasi</span>';
        }
        if (norm === "MENUNGGU_MENGETAHUI") {
            return '<span class="va-badge va-badge-waiting">⏳ Menunggu Mengetahui</span>';
        }
        return '<span class="va-badge va-badge-draft">📝 Belum Diverifikasi</span>';
    }

    function updateActiveKpiCard(statusValue) {
        const norm = String(statusValue || "").toUpperCase();
        const cards = document.querySelectorAll(".va-kpi-card");
        cards.forEach((card) => {
            const target = String(card.getAttribute("data-kpi-status") || "").toUpperCase();
            card.classList.toggle("is-active", target === norm);
        });
    }

    function applyRbacBanner() {
        const badge = el("vaRbacBadge");
        if (!badge) return;
        const canVerify = Boolean(state.rbac && state.rbac.can_verify);
        if (canVerify) {
            badge.classList.remove("is-readonly");
            badge.innerHTML = '<span class="va-dot"></span> Mode Kepala Ruang / Katim (Dapat Verifikasi)';
        } else {
            badge.classList.add("is-readonly");
            badge.innerHTML = '<span class="va-dot"></span> Mode Perawat Pelaksana (Lihat Saja)';
        }
    }

    function populateFilters() {
        const ruanganSelect = el("vaFilterRuangan");
        if (ruanganSelect) {
            ruanganSelect.innerHTML = '<option value="">-- Semua Ruangan --</option>';
            state.ruanganList.forEach((r) => {
                const opt = document.createElement("option");
                opt.value = String(r.id);
                opt.textContent = r.nama || ("Ruangan #" + r.id);
                ruanganSelect.appendChild(opt);
            });

            if (state.rbac.default_ruangan_id) {
                ruanganSelect.value = String(state.rbac.default_ruangan_id);
            }
            if (state.rbac.lock_ruangan) {
                ruanganSelect.disabled = true;
                const lockTag = el("vaRuanganLockTag");
                if (lockTag) lockTag.style.display = "inline-block";
            } else {
                ruanganSelect.disabled = false;
                const lockTag = el("vaRuanganLockTag");
                if (lockTag) lockTag.style.display = "none";
            }
        }

        const mengetahuiSelect = el("vaVerifyMengetahui");
        if (mengetahuiSelect) {
            mengetahuiSelect.innerHTML = '<option value="">-- Pilih Pejabat Mengetahui --</option>';
            state.mengetahuiList.forEach((p) => {
                const opt = document.createElement("option");
                opt.value = String(p.pegawai_id);
                const prof = p.profesi ? " (" + p.profesi + ")" : "";
                opt.textContent = (p.nama_lengkap || "-") + prof;
                mengetahuiSelect.appendChild(opt);
            });
        }

        if (el("vaFilterStart") && !el("vaFilterStart").value) {
            el("vaFilterStart").value = state.defaults.start_date || "";
        }
        if (el("vaFilterEnd") && !el("vaFilterEnd").value) {
            el("vaFilterEnd").value = state.defaults.end_date || "";
        }
    }

    async function loadList() {
        const tbody = el("vaTableBody");
        if (tbody) {
            tbody.innerHTML = '<tr><td colspan="6" class="va-empty-cell">Memuat data verifikasi keperawatan...</td></tr>';
        }

        const params = new URLSearchParams();
        const startDate = el("vaFilterStart") ? el("vaFilterStart").value : "";
        const endDate = el("vaFilterEnd") ? el("vaFilterEnd").value : "";
        const ruanganId = el("vaFilterRuangan") ? el("vaFilterRuangan").value : "";
        const statusVal = el("vaFilterStatus") ? el("vaFilterStatus").value : "";
        const searchVal = el("vaFilterSearch") ? el("vaFilterSearch").value.trim() : "";

        if (startDate) params.set("start_date", startDate);
        if (endDate) params.set("end_date", endDate);
        if (ruanganId) params.set("ruangan_id", ruanganId);
        if (statusVal) params.set("status", statusVal);
        if (searchVal) params.set("q", searchVal);

        updateActiveKpiCard(statusVal);

        try {
            const data = await apiFetch(API_BASE + "/list?" + params.toString());
            if (data.rbac) {
                state.rbac = data.rbac;
                applyRbacBanner();
            }
            const kpi = data.kpi || {};
            if (el("kpiTotalVal")) el("kpiTotalVal").textContent = String(kpi.total || 0);
            if (el("kpiPendingVal")) el("kpiPendingVal").textContent = String(kpi.menunggu || 0);
            if (el("kpiVerifiedVal")) el("kpiVerifiedVal").textContent = String(kpi.terverifikasi || 0);

            state.items = Array.isArray(data.items) ? data.items : [];
            renderTable(state.items);
        } catch (err) {
            if (tbody) {
                tbody.innerHTML = '<tr><td colspan="6" class="va-empty-cell">Gagal memuat data: ' + esc(err.message) + "</td></tr>";
            }
            showToast(err.message, true);
        }
    }

    function renderTable(items) {
        const tbody = el("vaTableBody");
        const pill = el("vaTableCountPill");
        if (pill) {
            pill.textContent = items.length + " data";
        }
        if (!tbody) return;

        if (!items.length) {
            tbody.innerHTML = '<tr><td colspan="6" class="va-empty-cell">Tidak ada pengkajian keperawatan pada filter yang dipilih.</td></tr>';
            return;
        }

        const canVerify = Boolean(state.rbac && state.rbac.can_verify);
        const canBatal = Boolean(state.rbac && state.rbac.can_batal);

        tbody.innerHTML = items.map((item, idx) => {
            const st = String(item.status_verifikasi || "DRAFT").toUpperCase();
            const isVerified = st === "TERVERIFIKASI";
            const isWaiting = st === "MENUNGGU_MENGETAHUI";

            const verifMetaParts = [];
            if (item.no_verifikasi) {
                verifMetaParts.push('<div>No. Verif: <span class="va-mono">' + esc(item.no_verifikasi) + "</span></div>");
            }
            if (item.petugas_verifikasi_nama) {
                verifMetaParts.push("<div>Verifikator: " + esc(item.petugas_verifikasi_nama) + "</div>");
            }
            if (item.mengetahui_nama) {
                verifMetaParts.push("<div>Mengetahui: " + esc(item.mengetahui_nama) + "</div>");
            }
            if (item.tanggal_verifikasi) {
                verifMetaParts.push("<div>Waktu: " + esc(formatDateTime(item.tanggal_verifikasi)) + "</div>");
            }

            const supervisiHtml = item.catatan_supervisi
                ? '<div class="va-supervisi-note"><strong>Supervisi:</strong> ' + esc(item.catatan_supervisi) + "</div>"
                : "";

            const actionButtons = [];
            actionButtons.push(
                '<button type="button" class="va-btn va-btn-sm va-btn-outline" data-action="detail" data-id="' + item.askep_id + '">👁 Detail</button>'
            );

            if (canVerify) {
                if (!isVerified) {
                    actionButtons.push(
                        '<button type="button" class="va-btn va-btn-sm va-btn-success" data-action="verify" data-id="' + item.askep_id + '">✓ Verifikasi</button>'
                    );
                }
                if ((isVerified || isWaiting) && canBatal) {
                    actionButtons.push(
                        '<button type="button" class="va-btn va-btn-sm va-btn-warn-outline" data-action="cancel" data-id="' + item.askep_id + '">↺ Batal</button>'
                    );
                }
            } else {
                actionButtons.push(
                    '<span class="va-readonly-pill">🔒 Verif oleh Karu/Katim</span>'
                );
            }

            return (
                "<tr>" +
                    "<td>" + (idx + 1) + "</td>" +
                    "<td>" +
                        '<div class="va-mono">' + esc(item.no_pengkajian || "-") + "</div>" +
                        '<div class="va-subtext">' + esc(formatDateTime(item.tanggal_pengkajian)) + "</div>" +
                        '<div class="va-subtext">Status Askep: <strong>' + esc(item.status_askep || "SELESAI") + "</strong></div>" +
                    "</td>" +
                    "<td>" +
                        '<div class="va-patient-name">' + esc(item.nama_pasien || "-") + "</div>" +
                        '<div class="va-subtext">RM: ' + esc(item.no_rm || "-") + " | " + esc(item.nomor_kunjungan || "-") + "</div>" +
                        '<span class="va-room-pill">' + esc(item.ruangan || "-") + "</span>" +
                    "</td>" +
                    "<td>" +
                        '<div class="va-askep-snippet">' +
                            "<div><strong>Perawat:</strong> " + esc(item.perawat || "-") + "</div>" +
                            "<div><strong>Diagnosa:</strong> " + esc(item.diagnosa_label || "-") + "</div>" +
                            "<div><strong>Tujuan:</strong> " + esc(item.tujuan_label || "-") + "</div>" +
                            "<div><strong>Intervensi:</strong> " + esc(item.intervensi_label || "-") + "</div>" +
                        "</div>" +
                    "</td>" +
                    "<td>" +
                        renderStatusBadge(st) +
                        '<div class="va-verif-meta">' + verifMetaParts.join("") + "</div>" +
                        supervisiHtml +
                    "</td>" +
                    "<td>" +
                        '<div class="va-action-stack">' +
                            '<div class="va-action-row">' + actionButtons.join("") + "</div>" +
                            '<a class="va-btn va-btn-sm va-btn-secondary" href="/rawat_inap/transaksi_askep?kunjungan_id=' + encodeURIComponent(item.kunjungan_id || "") + '">📄 Transaksi</a>' +
                        "</div>" +
                    "</td>" +
                "</tr>"
            );
        }).join("");
    }

    function openModal(modalId) {
        const m = el(modalId);
        if (m) m.style.display = "flex";
    }

    function closeModal(modalId) {
        const m = el(modalId);
        if (m) m.style.display = "none";
    }

    function findItemById(askepId) {
        return state.items.find((x) => Number(x.askep_id) === Number(askepId)) || null;
    }

    function openDetailModal(askepId) {
        const item = findItemById(askepId);
        if (!item) return;

        const body = el("vaDetailBody");
        if (body) {
            body.innerHTML =
                '<div class="va-detail-grid">' +
                    '<div class="va-detail-section">' +
                        "<h4>Identitas Pasien &amp; Kunjungan</h4>" +
                        '<div class="va-kv">' +
                            '<div class="va-kv-label">Nama Pasien</div><div><strong>' + esc(item.nama_pasien || "-") + "</strong></div>" +
                            '<div class="va-kv-label">No. RM</div><div>' + esc(item.no_rm || "-") + "</div>" +
                            '<div class="va-kv-label">No. Kunjungan</div><div>' + esc(item.nomor_kunjungan || "-") + "</div>" +
                            '<div class="va-kv-label">Ruangan</div><div>' + esc(item.ruangan || "-") + "</div>" +
                            '<div class="va-kv-label">Perawat Pengisi</div><div>' + esc(item.perawat || "-") + "</div>" +
                        "</div>" +
                    "</div>" +
                    '<div class="va-detail-section">' +
                        "<h4>Status Verifikasi &amp; Supervisi</h4>" +
                        '<div class="va-kv">' +
                            '<div class="va-kv-label">No. Pengkajian</div><div class="va-mono">' + esc(item.no_pengkajian || "-") + "</div>" +
                            '<div class="va-kv-label">Tgl Pengkajian</div><div>' + esc(formatDateTime(item.tanggal_pengkajian)) + "</div>" +
                            '<div class="va-kv-label">Status</div><div>' + renderStatusBadge(item.status_verifikasi) + "</div>" +
                            '<div class="va-kv-label">No. Verifikasi</div><div class="va-mono">' + esc(item.no_verifikasi || "-") + "</div>" +
                            '<div class="va-kv-label">Verifikator</div><div>' + esc(item.petugas_verifikasi_nama || "-") + "</div>" +
                            '<div class="va-kv-label">Mengetahui</div><div>' + esc(item.mengetahui_nama || "-") + "</div>" +
                        "</div>" +
                    "</div>" +
                    '<div class="va-detail-section va-detail-section-full">' +
                        "<h4>Rencana Asuhan Keperawatan (SDKI - SLKI - SIKI)</h4>" +
                        '<div class="va-kv">' +
                            '<div class="va-kv-label">Diagnosa</div><div>' + esc(item.diagnosa_label || "-") + "</div>" +
                            '<div class="va-kv-label">Tujuan</div><div>' + esc(item.tujuan_label || "-") + "</div>" +
                            '<div class="va-kv-label">Intervensi</div><div>' + esc(item.intervensi_label || "-") + "</div>" +
                            '<div class="va-kv-label">Catatan Pengkajian</div><div>' + esc(item.catatan_pengkajian || "-") + "</div>" +
                            '<div class="va-kv-label">Evaluasi / SOAP</div><div>' + esc(item.evaluasi_soap || "-") + "</div>" +
                        "</div>" +
                    "</div>" +
                    '<div class="va-detail-section va-detail-section-full">' +
                        "<h4>Catatan Supervisi Kepala Ruang / Katim</h4>" +
                        "<div>" + esc(item.catatan_supervisi || "Belum ada catatan supervisi.") + "</div>" +
                        (item.keterangan_verifikasi
                            ? '<div class="va-subtext" style="margin-top:6px;"><strong>Keterangan:</strong> ' + esc(item.keterangan_verifikasi) + "</div>"
                            : "") +
                    "</div>" +
                "</div>";
        }

        const link = el("btnDetailOpenTransaksi");
        if (link) {
            link.href = "/rawat_inap/transaksi_askep?kunjungan_id=" + encodeURIComponent(item.kunjungan_id || "");
        }

        openModal("modalVaDetail");
    }

    async function openVerifyModal(askepId) {
        if (!state.rbac.can_verify) {
            showToast("Anda tidak memiliki hak akses untuk melakukan verifikasi.", true);
            return;
        }
        const item = findItemById(askepId);
        if (!item) return;

        el("vaVerifyAskepId").value = String(item.askep_id);
        el("vaVerifyPatientSummary").innerHTML =
            "<strong>" + esc(item.nama_pasien || "-") + "</strong> (RM: " + esc(item.no_rm || "-") + ") &mdash; " +
            "Ruangan: <strong>" + esc(item.ruangan || "-") + "</strong><br>" +
            "No. Pengkajian: <span class=\"va-mono\">" + esc(item.no_pengkajian || "-") + "</span> | Perawat: " + esc(item.perawat || "-");

        el("vaVerifyNo").value = item.no_verifikasi || "Menghasilkan nomor...";
        el("vaVerifyPetugas").value = state.currentUserNama || "-";
        el("vaVerifyTahap").value = "TERVERIFIKASI";
        el("vaVerifyMengetahui").value = item.mengetahui_pegawai_id ? String(item.mengetahui_pegawai_id) : "";
        el("vaVerifySupervisi").value = item.catatan_supervisi || "";
        el("vaVerifyKeterangan").value = item.keterangan_verifikasi || "";

        openModal("modalVaVerify");

        if (!item.no_verifikasi) {
            try {
                const preview = await apiFetch("/api/rawat_inap/transaksi_askep/verifikasi/preview");
                if (preview.no_verifikasi) {
                    el("vaVerifyNo").value = preview.no_verifikasi;
                }
                if (preview.petugas_verifikasi_nama) {
                    el("vaVerifyPetugas").value = preview.petugas_verifikasi_nama;
                }
            } catch (_err) {
                el("vaVerifyNo").value = "Otomatis saat simpan";
            }
        }
    }

    async function submitVerify() {
        const askepId = el("vaVerifyAskepId").value;
        if (!askepId) return;

        const btn = el("btnVaVerifySubmit");
        if (btn) btn.disabled = true;

        try {
            const payload = {
                tahap: el("vaVerifyTahap").value || "TERVERIFIKASI",
                mengetahui_pegawai_id: el("vaVerifyMengetahui").value || null,
                catatan_supervisi: el("vaVerifySupervisi").value.trim(),
                keterangan: el("vaVerifyKeterangan").value.trim()
            };
            const data = await apiFetch(API_BASE + "/" + askepId + "/verify", {
                method: "POST",
                body: JSON.stringify(payload)
            });
            closeModal("modalVaVerify");
            showToast(data.msg || data.message || "Verifikasi Askep berhasil disimpan.");
            await loadList();
        } catch (err) {
            showToast(err.message, true);
        } finally {
            if (btn) btn.disabled = false;
        }
    }

    function openCancelModal(askepId) {
        if (!state.rbac.can_batal) {
            showToast("Hanya Kepala Ruang / Katim / Admin yang dapat membatalkan verifikasi.", true);
            return;
        }
        const item = findItemById(askepId);
        if (!item) return;

        el("vaCancelAskepId").value = String(item.askep_id);
        el("vaCancelSummary").innerHTML =
            "<strong>" + esc(item.nama_pasien || "-") + "</strong> &mdash; " +
            '<span class="va-mono">' + esc(item.no_pengkajian || "-") + "</span> (" + esc(item.no_verifikasi || "-") + ")";
        el("vaCancelReason").value = "";

        openModal("modalVaCancel");
    }

    async function submitCancel() {
        const askepId = el("vaCancelAskepId").value;
        if (!askepId) return;

        const reason = el("vaCancelReason").value.trim();
        if (!reason) {
            showToast("Alasan pembatalan wajib diisi.", true);
            return;
        }

        const btn = el("btnVaCancelSubmit");
        if (btn) btn.disabled = true;

        try {
            const data = await apiFetch(API_BASE + "/" + askepId + "/cancel", {
                method: "POST",
                body: JSON.stringify({ alasan: reason })
            });
            closeModal("modalVaCancel");
            showToast(data.msg || data.message || "Verifikasi berhasil dibatalkan.");
            await loadList();
        } catch (err) {
            showToast(err.message, true);
        } finally {
            if (btn) btn.disabled = false;
        }
    }

    function bindEvents() {
        const form = el("vaFilterForm");
        if (form) {
            form.addEventListener("submit", function (e) {
                e.preventDefault();
                loadList();
            });
        }

        const btnReset = el("btnVaReset");
        if (btnReset) {
            btnReset.addEventListener("click", function () {
                if (el("vaFilterStart")) el("vaFilterStart").value = state.defaults.start_date || "";
                if (el("vaFilterEnd")) el("vaFilterEnd").value = state.defaults.end_date || "";
                if (el("vaFilterRuangan") && !state.rbac.lock_ruangan) {
                    el("vaFilterRuangan").value = state.rbac.default_ruangan_id ? String(state.rbac.default_ruangan_id) : "";
                }
                if (el("vaFilterStatus")) el("vaFilterStatus").value = "";
                if (el("vaFilterSearch")) el("vaFilterSearch").value = "";
                loadList();
            });
        }

        document.querySelectorAll(".va-kpi-card").forEach((card) => {
            card.addEventListener("click", function () {
                const targetStatus = card.getAttribute("data-kpi-status") || "";
                if (el("vaFilterStatus")) {
                    el("vaFilterStatus").value = targetStatus;
                }
                loadList();
            });
        });

        const tbody = el("vaTableBody");
        if (tbody) {
            tbody.addEventListener("click", function (e) {
                const btn = e.target.closest("button[data-action]");
                if (!btn) return;
                const action = btn.getAttribute("data-action");
                const askepId = btn.getAttribute("data-id");
                if (action === "detail") openDetailModal(askepId);
                if (action === "verify") openVerifyModal(askepId);
                if (action === "cancel") openCancelModal(askepId);
            });
        }

        document.querySelectorAll("[data-close-modal]").forEach((btn) => {
            btn.addEventListener("click", function () {
                closeModal(btn.getAttribute("data-close-modal"));
            });
        });

        document.querySelectorAll(".va-modal-backdrop").forEach((backdrop) => {
            backdrop.addEventListener("click", function (e) {
                if (e.target === backdrop) {
                    backdrop.style.display = "none";
                }
            });
        });

        const btnVerifySubmit = el("btnVaVerifySubmit");
        if (btnVerifySubmit) {
            btnVerifySubmit.addEventListener("click", submitVerify);
        }

        const btnCancelSubmit = el("btnVaCancelSubmit");
        if (btnCancelSubmit) {
            btnCancelSubmit.addEventListener("click", submitCancel);
        }
    }

    async function init() {
        bindEvents();
        try {
            const data = await apiFetch(API_BASE + "/init");
            state.rbac = data.rbac || state.rbac;
            state.currentUserNama = data.current_user_nama || "";
            state.ruanganList = Array.isArray(data.ruangan_list) ? data.ruangan_list : [];
            state.mengetahuiList = Array.isArray(data.mengetahui_list) ? data.mengetahui_list : [];
            state.defaults.start_date = data.default_start || "";
            state.defaults.end_date = data.default_end || "";

            applyRbacBanner();
            populateFilters();
            await loadList();
        } catch (err) {
            showToast("Gagal inisialisasi halaman: " + err.message, true);
        }
    }

    document.addEventListener("DOMContentLoaded", init);
})();
