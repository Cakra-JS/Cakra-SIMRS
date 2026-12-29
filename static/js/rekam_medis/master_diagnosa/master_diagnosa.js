document.addEventListener("DOMContentLoaded", () => {
    let currentJenis = "icd10";
    let currentPage = 1;
    let searchTimer = null;

    const searchInput = document.getElementById("mdSearchInput");
    const prefixSelect = document.getElementById("mdFilterPrefix");
    const statusSelect = document.getElementById("mdFilterStatus");
    const pageSizeSelect = document.getElementById("mdPageSize");
    const tbody = document.getElementById("mdTableBody");
    const countInfo = document.getElementById("mdCountInfo");
    const paginationEl = document.getElementById("mdPagination");
    const modal = document.getElementById("modalMasterDiagnosa");

    const escapeHtml = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
    }[c]));

    function buildPrefixOptions() {
        if (!prefixSelect) return;
        const chars = currentJenis === "icd10"
            ? "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("")
            : "0123456789".split("");
        const labelAll = currentJenis === "icd10" ? "Semua Blok (A–Z)" : "Semua Blok (0–9)";
        prefixSelect.innerHTML = `<option value="">${labelAll}</option>` +
            chars.map((ch) => `<option value="${ch}">Awalan ${ch}</option>`).join("");
    }

    async function loadDiagnosa() {
        if (!tbody) return;
        const limit = Number(pageSizeSelect?.value || 25);
        const params = new URLSearchParams({
            jenis: currentJenis,
            search: searchInput?.value.trim() || "",
            status: statusSelect?.value || "all",
            prefix: prefixSelect?.value || "",
            page: currentPage,
            limit,
        });

        tbody.innerHTML = `<tr><td colspan="5" class="md-empty">Memuat data...</td></tr>`;

        try {
            const res = await fetch(`/api/rekam_medis/master-diagnosa/list?${params.toString()}`);
            const json = await res.json();
            if (!res.ok || !json.success) {
                tbody.innerHTML = `<tr><td colspan="5" class="md-empty" style="color:#dc2626;">${escapeHtml(json.message || "Gagal memuat data")}</td></tr>`;
                return;
            }

            const stats = json.stats || {};
            document.getElementById("kpiTotalLabel").textContent = currentJenis === "icd10" ? "Total ICD-10" : "Total ICD-9";
            document.getElementById("kpiTotalAll").textContent = Number(stats.total_all || 0).toLocaleString("id-ID");
            document.getElementById("kpiTotalAktif").textContent = Number(stats.total_aktif || 0).toLocaleString("id-ID");
            document.getElementById("kpiTotalNonaktif").textContent = Number(stats.total_nonaktif || 0).toLocaleString("id-ID");

            const rows = json.data || [];
            const total = Number(json.total || 0);
            const startIdx = (json.page - 1) * json.limit;

            if (!rows.length) {
                tbody.innerHTML = `<tr><td colspan="5" class="md-empty">Tidak ada diagnosa yang sesuai filter.</td></tr>`;
            } else {
                tbody.innerHTML = rows.map((r, i) => `
                    <tr>
                        <td>${(startIdx + i + 1).toLocaleString("id-ID")}</td>
                        <td><span class="md-kode-pill">${escapeHtml(r.kode)}</span></td>
                        <td>${escapeHtml(r.nama)}</td>
                        <td>
                            <span class="md-status-pill ${r.status ? "on" : "off"}">
                                ${r.status ? "Aktif" : "Nonaktif"}
                            </span>
                        </td>
                        <td style="text-align:center; white-space:nowrap;">
                            <button type="button" class="md-act-btn btn-edit-diag"
                                data-id="${r.id}"
                                data-kode="${escapeHtml(r.kode)}"
                                data-nama="${escapeHtml(r.nama)}"
                                data-status="${r.status}">
                                ✏ Edit
                            </button>
                            <button type="button" class="md-act-btn btn-toggle-diag ${r.status ? "toggle-off" : "toggle-on"}"
                                data-id="${r.id}"
                                data-kode="${escapeHtml(r.kode)}"
                                data-status="${r.status}">
                                ${r.status ? "Nonaktifkan" : "Aktifkan"}
                            </button>
                        </td>
                    </tr>
                `).join("");
            }

            if (countInfo) {
                countInfo.textContent = total
                    ? `Menampilkan ${startIdx + 1}–${Math.min(startIdx + rows.length, total)} dari ${total.toLocaleString("id-ID")} data`
                    : "Menampilkan 0 hasil.";
            }

            renderPagination(json.page, json.total_pages);
        } catch (err) {
            console.error("loadDiagnosa error:", err);
            tbody.innerHTML = `<tr><td colspan="5" class="md-empty" style="color:#dc2626;">Gagal terhubung ke server.</td></tr>`;
        }
    }

    function renderPagination(page, totalPages) {
        if (!paginationEl) return;
        const pages = [];
        const maxButtons = 5;
        let start = Math.max(1, page - 2);
        let end = Math.min(totalPages, start + maxButtons - 1);
        if (end - start < maxButtons - 1) start = Math.max(1, end - maxButtons + 1);

        let html = `<button type="button" class="md-pg-btn" data-pg="1" ${page <= 1 ? "disabled" : ""}>«</button>`;
        html += `<button type="button" class="md-pg-btn" data-pg="${page - 1}" ${page <= 1 ? "disabled" : ""}>‹</button>`;
        for (let p = start; p <= end; p++) {
            html += `<button type="button" class="md-pg-btn ${p === page ? "active" : ""}" data-pg="${p}">${p}</button>`;
        }
        html += `<button type="button" class="md-pg-btn" data-pg="${page + 1}" ${page >= totalPages ? "disabled" : ""}>›</button>`;
        html += `<button type="button" class="md-pg-btn" data-pg="${totalPages}" ${page >= totalPages ? "disabled" : ""}>»</button>`;
        paginationEl.innerHTML = html;
    }

    document.querySelectorAll(".md-tab-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            document.querySelectorAll(".md-tab-btn").forEach((b) => b.classList.remove("active"));
            btn.classList.add("active");
            currentJenis = btn.dataset.jenis || "icd10";
            currentPage = 1;
            buildPrefixOptions();
            loadDiagnosa();
        });
    });

    searchInput?.addEventListener("input", () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => {
            currentPage = 1;
            loadDiagnosa();
        }, 280);
    });

    [prefixSelect, statusSelect, pageSizeSelect].forEach((el) => {
        el?.addEventListener("change", () => {
            currentPage = 1;
            loadDiagnosa();
        });
    });

    paginationEl?.addEventListener("click", (e) => {
        const btn = e.target.closest(".md-pg-btn[data-pg]");
        if (!btn || btn.disabled) return;
        currentPage = Number(btn.dataset.pg);
        loadDiagnosa();
    });

    function openModal(item = null) {
        document.getElementById("md_id").value = item ? item.id : "";
        document.getElementById("md_jenis").value = currentJenis;
        document.getElementById("md_kode").value = item ? item.kode : "";
        document.getElementById("md_nama").value = item ? item.nama : "";
        document.getElementById("md_status").value = item ? String(item.status) : "true";
        document.getElementById("mdModalTitle").textContent = item ? "Edit Diagnosa" : "Tambah Diagnosa";
        document.getElementById("mdModalSub").textContent = currentJenis === "icd10" ? "ICD-10 (Penyakit)" : "ICD-9 (Tindakan / Prosedur)";
        modal?.classList.remove("hidden");
        document.getElementById("md_kode")?.focus();
    }

    function closeModal() {
        modal?.classList.add("hidden");
    }

    document.getElementById("btnTambahDiagnosa")?.addEventListener("click", () => openModal(null));
    document.getElementById("btnCloseMdModal")?.addEventListener("click", closeModal);
    document.getElementById("btnCancelMdModal")?.addEventListener("click", closeModal);
    modal?.addEventListener("click", (e) => {
        if (e.target === modal) closeModal();
    });

    tbody?.addEventListener("click", async (e) => {
        const editBtn = e.target.closest(".btn-edit-diag");
        if (editBtn) {
            openModal({
                id: editBtn.dataset.id,
                kode: editBtn.dataset.kode,
                nama: editBtn.dataset.nama,
                status: editBtn.dataset.status === "true",
            });
            return;
        }

        const toggleBtn = e.target.closest(".btn-toggle-diag");
        if (toggleBtn) {
            const isAktif = toggleBtn.dataset.status === "true";
            const konf = await Swal.fire({
                title: isAktif ? "Nonaktifkan Diagnosa?" : "Aktifkan Diagnosa?",
                text: `Kode ${toggleBtn.dataset.kode} akan ${isAktif ? "dinonaktifkan (riwayat klinis tetap aman)" : "diaktifkan kembali"}.`,
                icon: "question",
                showCancelButton: true,
                confirmButtonText: isAktif ? "Ya, Nonaktifkan" : "Ya, Aktifkan",
                cancelButtonText: "Batal",
            });
            if (!konf.isConfirmed) return;

            try {
                const res = await fetch("/api/rekam_medis/master-diagnosa/toggle-status", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ jenis: currentJenis, id: Number(toggleBtn.dataset.id) }),
                });
                const json = await res.json();
                if (!res.ok || !json.success) {
                    Swal.fire("Gagal", json.message || "Gagal mengubah status", "error");
                    return;
                }
                loadDiagnosa();
                Swal.fire({ icon: "success", title: "Berhasil", text: json.message, timer: 1400, showConfirmButton: false });
            } catch (err) {
                Swal.fire("Error", "Terjadi kesalahan jaringan", "error");
            }
        }
    });

    document.getElementById("btnSimpanDiagnosa")?.addEventListener("click", async () => {
        const id = document.getElementById("md_id").value || null;
        const kode = document.getElementById("md_kode").value.trim().toUpperCase();
        const nama = document.getElementById("md_nama").value.trim();
        const status = document.getElementById("md_status").value === "true";

        if (!kode || !nama) {
            Swal.fire("Validasi", "Kode dan Nama Diagnosa wajib diisi.", "warning");
            return;
        }

        const btn = document.getElementById("btnSimpanDiagnosa");
        btn.disabled = true;
        btn.textContent = "Menyimpan...";
        try {
            const res = await fetch("/api/rekam_medis/master-diagnosa/save", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ jenis: currentJenis, id, kode, nama, status }),
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                Swal.fire("Gagal", json.message || "Gagal menyimpan diagnosa", "error");
                return;
            }
            closeModal();
            loadDiagnosa();
            Swal.fire({ icon: "success", title: "Tersimpan", text: json.message, timer: 1500, showConfirmButton: false });
        } catch (err) {
            Swal.fire("Error", "Terjadi kesalahan jaringan", "error");
        } finally {
            btn.disabled = false;
            btn.textContent = "💾 Simpan";
        }
    });

    buildPrefixOptions();
    loadDiagnosa();
});
