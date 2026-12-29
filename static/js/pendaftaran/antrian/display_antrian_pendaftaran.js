/* display_antrian_pendaftaran.js — v2.0.0
   Smart Health Digital — Navy / Orange Theme
*/

let lastCallTime = sessionStorage.getItem("lastCallTime") || null
let audioUnlocked = false
let voiceQueue = []
let isPlaying = false
let lastKodeAntrian = null

// ---- Socket.IO ----
const socket = io()

socket.on("antrian_dipanggil", function(data){
    console.log("Realtime antrian:", data)
    updateAntrianSekarang(data.kode_antrian, data.loket || "-")
    playVoice(data.kode_antrian, data.loket || "loket")
    loadAntrianBerikutnya()
})

// ---- Audio unlock ----
function unlockAudio(){
    const audio = document.createElement("audio")
    audio.src = "/static/silence.mp3"
    audio.volume = 0
    audio.autoplay = true
    document.body.appendChild(audio)
}

window.addEventListener("load", unlockAudio)

document.addEventListener("click", () => {
    if (audioUnlocked) return
    const audio = new Audio()
    audio.play().catch(() => {})
    audioUnlocked = true
})

// ---- HELPERS ----
function flash(el){
    el.classList.remove("flash")
    void el.offsetWidth // reflow
    el.classList.add("flash")
}

function updateAntrianSekarang(kode, loket){
    const nomorEl  = document.getElementById("nomor_sekarang")
    const loketVal = document.getElementById("loket_nomor")
    const loketNm  = document.getElementById("loket_sekarang")
    const badge    = document.getElementById("loket_badge")

    if(nomorEl)  { nomorEl.innerText  = kode; flash(nomorEl) }
    if(loketVal) { loketVal.innerText = extractLoketNum(loket); flash(loketVal) }
    if(loketNm)  { loketNm.innerText  = loket }

    // badge L1, L2, ...
    if(badge){
        const num = extractLoketNum(loket)
        badge.innerText = "L" + (num !== "-" ? num : "?")
    }
}

function extractLoketNum(loket){
    const m = String(loket).match(/\d+/)
    return m ? m[0] : "-"
}

// ---- LOAD PROFIL RS ----
async function loadProfilRS(){
    try{
        const res  = await fetch("/api/pendaftaran/display_antrian/profil_rs")
        const data = await res.json()
        // Hanya update nama RS — logo sudah diset di HTML (shd.png)
        const namaEl = document.getElementById("nama_rs")
        if(namaEl && data.nama_rs) namaEl.innerText = data.nama_rs
    }catch(err){
        console.error("ERROR PROFIL RS", err)
    }
}

// ---- ANTRIAN SEKARANG ----
async function loadAntrianSekarang(){
    try{
        const res  = await fetch("/api/pendaftaran/display_antrian/sekarang")
        const data = await res.json()

        if(data.kode_antrian && data.kode_antrian !== "--"){
            updateAntrianSekarang(data.kode_antrian, data.loket || "-")

            if(lastCallTime !== data.waktu_panggil){
                playVoice(data.kode_antrian, data.loket || "loket")
                lastCallTime = data.waktu_panggil
                sessionStorage.setItem("lastCallTime", data.waktu_panggil)
            }
        }else{
            const nomorEl = document.getElementById("nomor_sekarang")
            if(nomorEl) nomorEl.innerText = "---"
            const loketEl = document.getElementById("loket_nomor")
            if(loketEl) loketEl.innerText = "-"
        }
    }catch(err){
        console.error("ERROR ANTRIAN SEKARANG", err)
    }
}

// ---- ANTRIAN BERIKUTNYA ----
async function loadAntrianBerikutnya(){
    try{
        const res  = await fetch("/api/pendaftaran/display_antrian/berikutnya")
        const data = await res.json()

        const container = document.getElementById("list_antrian")
        if(!container) return

        container.innerHTML = ""

        if(!data.length){
            container.innerHTML = '<div class="da-next-empty">Belum ada antrian</div>'
            return
        }

        data.forEach(item => {
            const div = document.createElement("div")
            div.className = "da-next-item"
            div.innerHTML = `
                <div class="da-next-nomor">${item.kode_antrian}</div>
                <div class="da-next-status">Menunggu</div>
            `
            container.appendChild(div)
        })
    }catch(err){
        console.error("ERROR ANTRIAN BERIKUTNYA", err)
    }
}

// ---- LOAD LOKET CARDS ----
async function loadLoketCards(){
    try{
        const res  = await fetch("/api/pendaftaran/display_antrian/sekarang")
        const data = await res.json()

        const row = document.getElementById("da-lokets-row")
        if(!row || row.dataset.loaded) return

        // Fallback: tampilkan minimal 1 loket card aktif
        const kode  = (data.kode_antrian && data.kode_antrian !== "--") ? data.kode_antrian : "---"
        const loket = data.loket || "Loket 1"
        const num   = extractLoketNum(loket)

        row.innerHTML = `
            <div class="da-loket-card aktif">
                <div class="da-loket-badge-aktif">AKTIF</div>
                <div class="da-loket-card-name">LOKET ${num}</div>
                <div class="da-loket-card-num">${kode}</div>
                <div class="da-loket-card-label">${loket}</div>
                <div class="da-loket-actions">
                    <span class="da-loket-status">Memanggil</span>
                </div>
            </div>
        `
        row.dataset.loaded = "1"
    }catch(err){
        console.error("ERROR LOAD LOKET CARDS", err)
    }
}

// ---- JAM REALTIME ----
function updateJam(){
    const now = new Date()
    const jam =
        String(now.getHours()).padStart(2,'0') + ":" +
        String(now.getMinutes()).padStart(2,'0') + ":" +
        String(now.getSeconds()).padStart(2,'0')
    const el = document.getElementById("jam_rs")
    if(el) el.innerText = jam
}

// ---- RECALL VOICE (button) ----
function recallVoice(){
    const nomor  = document.getElementById("nomor_sekarang")?.innerText || "--"
    const loket  = document.getElementById("loket_sekarang")?.innerText || "loket"
    if(nomor !== "---" && nomor !== "--") playVoice(nomor, loket)
}

// ---- TTS VOICE ----
async function playVoice(nomor, loket){
    try{
        const res  = await fetch("/api/pendaftaran/display_antrian/tts",{
            method:"POST",
            headers:{"Content-Type":"application/json"},
            body: JSON.stringify({ nomor, loket })
        })
        const data = await res.json()
        if(!data.success || !data.url) return
        voiceQueue.push(data.url)
        playNextVoice()
    }catch(err){
        console.error("TTS ERROR:", err)
    }
}

function playNextVoice(){
    if(isPlaying || voiceQueue.length === 0) return
    isPlaying = true
    const url   = voiceQueue.shift()
    const audio = document.createElement("audio")
    audio.src   = url
    audio.volume = 1
    audio.autoplay = true
    audio.onended = () => { isPlaying = false; playNextVoice() }
    document.body.appendChild(audio)
}

// ---- INIT ----
document.addEventListener("DOMContentLoaded", () => {
    loadProfilRS()
    loadAntrianSekarang()
    loadAntrianBerikutnya()
    loadLoketCards()
    updateJam()
    setInterval(updateJam, 1000)
})
