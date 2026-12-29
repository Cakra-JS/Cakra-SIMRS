/**
 * Display Antrian Poliklinik — Multi-Room TV Dashboard
 * v2.0.0
 * - Polling setiap 3 detik
 * - Card grid per poliklinik
 * - TTS panggilan pasien
 * - Auto-detect jumlah kolom
 */

// ====== STATE ======
let _prevData = null;
let _callKeys = {};     // {ruangan_id: "lastCallKey"} — deteksi panggilan baru
let _firstLoad = true;

// ====== CLOCK ======
function updateClock() {
    const now = new Date();
    const h = String(now.getHours()).padStart(2, '0');
    const m = String(now.getMinutes()).padStart(2, '0');
    const s = String(now.getSeconds()).padStart(2, '0');
    document.getElementById('daClock').textContent = `${h}:${m}:${s}`;

    const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
    const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
                    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    const dayName = days[now.getDay()];
    const dateStr = `${dayName}, ${now.getDate()} ${months[now.getMonth()]} ${now.getFullYear()}`;
    document.getElementById('daDate').textContent = dateStr;
}
setInterval(updateClock, 1000);
updateClock();

// ====== ESCAPE HTML ======
function esc(str) {
    if (!str) return '-';
    const d = document.createElement('div');
    d.textContent = str;
    return d.innerHTML;
}

// ====== TTS ======
async function playCallSound(item) {
    try {
        const res = await fetch("/api/klinik/display/tts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                nomor: item.nomor_antrian,
                nama: item.nama,
                ruangan: item.ruangan_nama || '',
            }),
        });
        const data = await res.json();
        if (!data?.success || !data?.url) return;

        const audio = new Audio(data.url);
        audio.volume = 1.0;
        audio.play().catch(err => console.warn("Audio blocked:", err));
    } catch (err) {
        console.error("TTS ERROR:", err);
    }
}

// ====== BUILD CARD HTML ======
function buildCard(room) {
    const hasDipanggil = room.dipanggil != null;
    const cardClass = hasDipanggil ? 'da-card has-call' : 'da-card';
    const dokterStr = room.dokter_list && room.dokter_list.length > 0
        ? room.dokter_list.join(', ')
        : '-';

    // Calling section
    let callingHTML = '';
    if (hasDipanggil) {
        const dp = room.dipanggil;
        callingHTML = `
            <div class="da-calling-label active">SEDANG DIPANGGIL</div>
            <div class="da-calling-number">${esc(String(dp.nomor_antrian))}</div>
            <div class="da-calling-nama">${esc(dp.nama)}</div>
            <div class="da-calling-rm">${esc(dp.no_rm)}</div>
        `;
    } else {
        callingHTML = `
            <div class="da-no-call">
                <div class="da-no-call-icon">🕐</div>
                <div>Belum ada panggilan</div>
            </div>
        `;
    }

    // Waiting list
    let waitingHTML = '';
    const wList = room.waiting_list || [];
    // Filter out the currently called patient from waiting list display
    const displayList = wList.filter(w => w.status !== 'SELESAI');

    if (displayList.length > 0) {
        waitingHTML = displayList.map(w => {
            const statusLower = (w.status || '').toLowerCase();
            const statusClass = statusLower === 'menunggu' ? 'st-menunggu'
                : statusLower === 'dipanggil' ? 'st-dipanggil'
                : statusLower === 'dilayani' ? 'st-dilayani'
                : '';
            const itemClass = statusLower === 'menunggu' ? 'status-menunggu'
                : statusLower === 'dipanggil' ? 'status-dipanggil'
                : statusLower === 'dilayani' ? 'status-dilayani'
                : '';

            return `
                <div class="da-waiting-item ${itemClass}">
                    <span class="da-w-no">${esc(String(w.nomor_antrian))}</span>
                    <span class="da-w-nama">${esc(w.nama)}</span>
                    <span class="da-w-status ${statusClass}">${esc(w.status)}</span>
                </div>
            `;
        }).join('');
    } else {
        waitingHTML = '<div class="da-no-waiting">Tidak ada antrian</div>';
    }

    return `
        <div class="${cardClass}" data-ruangan="${room.ruangan_id}">
            <div class="da-card-header">
                <div class="da-card-title-wrap">
                    <div class="da-card-ruangan">${esc(room.ruangan_nama)}</div>
                    <div class="da-card-dokter">🩺 ${esc(dokterStr)}</div>
                </div>
                <div class="da-card-stats">
                    <span class="da-badge da-badge-menunggu">⏳ ${room.menunggu}</span>
                    <span class="da-badge da-badge-selesai">✅ ${room.selesai}</span>
                    <span class="da-badge da-badge-total">📊 ${room.total}</span>
                </div>
            </div>
            <div class="da-card-calling">
                ${callingHTML}
            </div>
            <div class="da-card-waiting">
                <div class="da-waiting-title">📋 Daftar Antrian</div>
                <div class="da-waiting-list">
                    ${waitingHTML}
                </div>
            </div>
        </div>
    `;
}

// ====== UPDATE GLOBAL STATS ======
function updateStats(data) {
    let totalPasien = 0, totalMenunggu = 0, totalDilayani = 0, totalSelesai = 0;

    data.forEach(room => {
        totalPasien += room.total || 0;
        totalMenunggu += room.menunggu || 0;
        totalDilayani += (room.dilayani || 0) + (room.dipanggil_count || 0);
        totalSelesai += room.selesai || 0;
    });

    document.getElementById('statPoliklinik').textContent = data.length;
    document.getElementById('statTotal').textContent = totalPasien;
    document.getElementById('statMenunggu').textContent = totalMenunggu;
    document.getElementById('statDilayani').textContent = totalDilayani;
    document.getElementById('statSelesai').textContent = totalSelesai;
}

// ====== AUTO GRID COLUMNS ======
function adjustGridColumns(count) {
    const grid = document.getElementById('daGrid');
    if (!grid) return;
    // For 7+ rooms, use 4 columns on wide screens
    if (count >= 7) {
        grid.classList.add('grid-4col');
    } else {
        grid.classList.remove('grid-4col');
    }
}

// ====== MAIN LOAD ======
async function loadDashboard() {
    try {
        const res = await fetch('/api/klinik/display/antrian/dashboard');
        const json = await res.json();
        if (!json.success) return;

        const data = json.data;
        const grid = document.getElementById('daGrid');
        const empty = document.getElementById('daEmpty');

        if (!data || data.length === 0) {
            if (empty) empty.style.display = '';
            return;
        }

        // Update stats
        updateStats(data);

        // Auto columns
        adjustGridColumns(data.length);

        // Check for new calls (TTS trigger)
        data.forEach(room => {
            if (room.dipanggil) {
                const callKey = room.dipanggil.last_call_at || 
                    `${room.dipanggil.nomor_antrian}-${room.dipanggil.status}`;
                const prevKey = _callKeys[room.ruangan_id];

                if (!_firstLoad && prevKey !== callKey) {
                    // New call detected → TTS
                    playCallSound({
                        nomor_antrian: room.dipanggil.nomor_antrian,
                        nama: room.dipanggil.nama,
                        ruangan_nama: room.ruangan_nama
                    });
                }
                _callKeys[room.ruangan_id] = callKey;
            } else {
                delete _callKeys[room.ruangan_id];
            }
        });

        _firstLoad = false;

        // Check if data changed (avoid unnecessary DOM rebuild)
        const dataStr = JSON.stringify(data);
        if (dataStr === _prevData) return;
        _prevData = dataStr;

        // Build all cards
        const html = data.map(room => buildCard(room)).join('');
        grid.innerHTML = html;

    } catch (err) {
        console.error('Dashboard load error:', err);
    }
}

// ====== POLLING ======
setInterval(loadDashboard, 3000);
loadDashboard();
