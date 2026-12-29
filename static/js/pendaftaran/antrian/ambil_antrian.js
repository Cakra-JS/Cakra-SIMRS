/* ambil_antrian.js — v2.0.0
   Smart Health Digital — Navy / Orange Kiosk
*/

document.addEventListener("DOMContentLoaded", function () {

    const btnAmbil   = document.getElementById("btnAmbilAntrian")
    const numEl      = document.getElementById("last_antrian")
    const overlay    = document.getElementById("modalOverlay")
    const modalNum   = document.getElementById("modalNum")
    const btnClose   = document.getElementById("btnModalClose")
    const totalEl    = document.getElementById("kios-total")
    const menungguEl = document.getElementById("kios-menunggu")

    // ---- Muat profil RS ----
    loadProfilRS()

    // ---- Muat nomor antrian terakhir ----
    loadLastAntrian()

    // ---- Jam realtime ----
    updateJam()
    setInterval(updateJam, 1000)

    // ---- Tombol ambil antrian ----
    if (btnAmbil) {
        btnAmbil.addEventListener("click", ambilAntrian)
    }

    // ---- Tutup modal ----
    if (btnClose) {
        btnClose.addEventListener("click", () => {
            overlay.classList.remove("show")
        })
    }

    if (overlay) {
        overlay.addEventListener("click", (e) => {
            if (e.target === overlay) overlay.classList.remove("show")
        })
    }

    // ==========================================
    // FUNGSI: Load Profil RS
    // ==========================================
    async function loadProfilRS() {
        try {
            const res  = await fetch("/api/pendaftaran/ambil_antrian/profil_rs")
            const data = await res.json()

            const namaEl = document.getElementById("nama_rs")
            if (namaEl && data.nama_rs) namaEl.textContent = data.nama_rs

            const footerEl = document.getElementById("footer_rs")
            if (footerEl && data.nama_rs) {
                footerEl.textContent = data.nama_rs + " — Silakan ambil nomor antrian dan tunggu giliran dipanggil • Terima kasih atas kepercayaan Anda"
            }
        } catch (err) {
            console.error("Gagal load profil RS:", err)
        }
    }

    // ==========================================
    // FUNGSI: Load Nomor Antrian Terakhir
    // ==========================================
    async function loadLastAntrian() {
        try {
            const res  = await fetch("/api/pendaftaran/ambil_antrian/last")
            const data = await res.json()

            if (data && data.kode_antrian) {
                const nomor = parseInt(data.kode_antrian.split("-")[1]) || 0
                const next  = nomor + 1
                const kode  = "P-" + String(next).padStart(3, "0")
                setNumber(numEl, kode)

                // stats sementara — estimasi dari nomor terakhir
                if (totalEl)    totalEl.textContent   = nomor
                if (menungguEl) menungguEl.textContent = Math.max(0, nomor - 1)
            }
        } catch (err) {
            console.error("Gagal load antrian:", err)
        }
    }

    // ==========================================
    // FUNGSI: Ambil Antrian
    // ==========================================
    async function ambilAntrian() {
        const btnText  = btnAmbil.querySelector(".kios-btn-text")
        const btnArrow = btnAmbil.querySelector(".kios-btn-arrow")

        btnAmbil.disabled = true
        if (btnText)  btnText.textContent  = "Memproses..."
        if (btnArrow) btnArrow.textContent  = "⏳"

        try {
            const res  = await fetch("/api/pendaftaran/ambil_antrian/ambil", { method: "POST" })
            const data = await res.json()

            if (data.success) {
                // Update nomor di kiri
                setNumber(numEl, data.kode_antrian)

                // Tampilkan modal
                if (modalNum) modalNum.textContent = data.kode_antrian
                if (overlay)  overlay.classList.add("show")

                // Refresh stats
                await loadLastAntrian()
            } else {
                showToast("Gagal mengambil antrian. Coba lagi.", "error")
            }
        } catch (err) {
            console.error(err)
            showToast("Terjadi kesalahan server.", "error")
        }

        btnAmbil.disabled = false
        if (btnText)  btnText.textContent  = "Ambil Antrian"
        if (btnArrow) btnArrow.textContent  = "→"
    }

    // ==========================================
    // HELPERS
    // ==========================================
    function setNumber(el, val) {
        if (!el) return
        el.classList.remove("pop")
        void el.offsetWidth // reflow
        el.textContent = val
        el.classList.add("pop")
    }

    function showToast(msg, type) {
        // Fallback alert jika tidak ada toast library
        alert(msg)
    }

    function updateJam() {
        const now = new Date()
        const jam =
            String(now.getHours()).padStart(2, "0") + ":" +
            String(now.getMinutes()).padStart(2, "0") + ":" +
            String(now.getSeconds()).padStart(2, "0")
        const el = document.getElementById("jam_rs")
        if (el) el.textContent = jam
    }
})
