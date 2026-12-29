let _bpManagersLoaded = false;

async function loadBPManagers() {
    if (_bpManagersLoaded) return;
    const sel = document.getElementById("bp_approver_pegawai_id");
    if (!sel) return;
    try {
        const res = await fetch("/api/klinik/batal-periksa/managers");
        const json = await res.json();
        if (json.success) {
            sel.innerHTML = `<option value="">-- Pilih Atasan (Manager) --</option>` +
                (json.data || []).map(m => `<option value="${m.pegawai_id}">${m.nama_lengkap} (${m.nama_jabatan})</option>`).join("");
            _bpManagersLoaded = true;
        }
    } catch (err) {
        console.error("loadBPManagers error:", err);
    }
}

window.openBatalPeriksaModal = async function (kunjunganId) {
    const modal = document.getElementById("modalBatalPeriksa");
    if (!modal) return;

    const alertEl = document.getElementById("bpBlockedAlert");
    const formWrap = document.getElementById("bpFormWrap");
    const submitBtn = document.getElementById("btnSubmitBatalPeriksa");

    document.getElementById("bp_kunjungan_id").value = kunjunganId;
    document.getElementById("bp_alasan").value = "";
    alertEl?.classList.add("hidden");
    if (alertEl) alertEl.innerHTML = "";
    if (formWrap) formWrap.style.display = "block";
    if (submitBtn) submitBtn.disabled = false;

    await loadBPManagers();

    try {
        const res = await fetch(`/api/klinik/batal-periksa/cek/${kunjunganId}`);
        const json = await res.json();
        if (!json.success) {
            Swal?.fire("Gagal", json.message || "Gagal memeriksa status kunjungan", "error");
            return;
        }

        document.getElementById("bp_no_rm").textContent = json.no_rm || "-";
        document.getElementById("bp_nama").textContent = json.nama_lengkap || "-";
        document.getElementById("bp_kunjungan").textContent = json.nomor_kunjungan || "-";

        if (!json.allowed) {
            alertEl.innerHTML = `<strong>Tidak dapat melakukan pembatalan:</strong><ul style="margin:6px 0 0 18px;">${(json.blocked_reasons || []).map(r => `<li>${r}</li>`).join("")}</ul>`;
            alertEl.classList.remove("hidden");
            if (formWrap) formWrap.style.display = "none";
            if (submitBtn) submitBtn.disabled = true;
        }

        modal.classList.remove("hidden");
        document.body.classList.add("ic-no-scroll");
    } catch (err) {
        console.error("openBatalPeriksaModal error:", err);
        Swal?.fire("Error", "Gagal memuat data pembatalan", "error");
    }
};

function closeBatalPeriksaModal() {
    document.getElementById("modalBatalPeriksa")?.classList.add("hidden");
    document.body.classList.remove("ic-no-scroll");
}

document.addEventListener("DOMContentLoaded", () => {
    document.addEventListener("click", (e) => {
        const btn = e.target.closest(".btn-batal-periksa");
        if (btn && btn.dataset.kunjunganid) {
            window.openBatalPeriksaModal(btn.dataset.kunjunganid);
        }
    });

    document.getElementById("btnCloseBPModal")?.addEventListener("click", closeBatalPeriksaModal);
    document.getElementById("btnCancelBPModal")?.addEventListener("click", closeBatalPeriksaModal);
    document.getElementById("modalBatalPeriksa")?.addEventListener("click", (e) => {
        if (e.target.id === "modalBatalPeriksa") closeBatalPeriksaModal();
    });

    document.getElementById("btnSubmitBatalPeriksa")?.addEventListener("click", async () => {
        const kunjungan_id = Number(document.getElementById("bp_kunjungan_id").value);
        const approver_pegawai_id = document.getElementById("bp_approver_pegawai_id").value;
        const alasan = document.getElementById("bp_alasan").value.trim();

        if (!approver_pegawai_id) {
            Swal?.fire({ icon: "warning", title: "Approval Wajib", text: "Pilih atasan (Manager) terlebih dahulu.", didOpen: () => { const c = document.querySelector(".swal2-container"); if (c) c.style.zIndex = "99999"; } });
            return;
        }
        if (!alasan) {
            Swal?.fire({ icon: "warning", title: "Alasan Wajib", text: "Tuliskan alasan pembatalan.", didOpen: () => { const c = document.querySelector(".swal2-container"); if (c) c.style.zIndex = "99999"; } });
            return;
        }

        const btn = document.getElementById("btnSubmitBatalPeriksa");
        btn.disabled = true;
        btn.textContent = "Memproses...";

        try {
            const res = await fetch("/api/klinik/batal-periksa/submit", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ kunjungan_id, approver_pegawai_id, alasan }),
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                Swal?.fire({ icon: "error", title: "Ditolak", text: json.message || "Gagal membatalkan rawat inap", didOpen: () => { const c = document.querySelector(".swal2-container"); if (c) c.style.zIndex = "99999"; } });
                return;
            }

            closeBatalPeriksaModal();
            if (typeof window.loadPasien === "function") window.loadPasien();
            Swal?.fire({
                icon: "success",
                title: "Berhasil",
                text: "Rawat Inap pasien telah dibatalkan & bed dilepaskan.",
                timer: 1800,
                showConfirmButton: false
            });
        } catch (err) {
            console.error("submit batal rawat inap error:", err);
            Swal?.fire("Error", "Terjadi kesalahan jaringan", "error");
        } finally {
            btn.disabled = false;
            btn.textContent = "🚫 Konfirmasi Pembatalan";
        }
    });
});
