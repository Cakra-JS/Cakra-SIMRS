
/* =========================================================
   DSMARTHEALTH - UI MODUL
   LAZY LOADING SINGLE MODE
   =========================================================

   FUNGSI DIPERTAHANKAN:
   - Desktop compact sidebar
   - Android compact sidebar
   - Dark mode
   - Tooltip desktop
   - Tooltip touch/mobile
   - Hover auto-open
   - Mobile overlay
   - Responsive
   - Escape untuk menutup mobile sidebar

   SINGLE MODE:
   - Login pertama semua modul CLOSED
   - Klik modul -> OPEN
   - Klik lagi -> CLOSED
   - Menu diambil saat modul pertama kali dibuka
   - Menu yang sudah dimuat tidak diminta ulang
   - Klik menu -> modul tetap OPEN
   - Pindah halaman -> modul aktif tetap OPEN
   - Urutan modul tidak berubah
   - Posisi scroll sidebar dipertahankan
========================================================= */


/* =========================================================
   FEATURE DETECTION
========================================================= */

const isTouchDevice =
    ('ontouchstart' in window) ||
    navigator.maxTouchPoints > 0;

const isAndroid =
    /Android/i.test(navigator.userAgent);


/* =========================================================
   ELEMENT
========================================================= */

const sidebar = document.getElementById('sidebar');
const main = document.getElementById('main');
const hoverArea = document.getElementById('hover-area');
const tooltip = document.getElementById('tooltip');

const compactBtn = document.getElementById('compactBtn');
const darkModeToggle = document.getElementById('darkModeToggle');
const mobileMenuBtn = document.getElementById('mobileMenuBtn');


/* =========================================================
   MOBILE OVERLAY
========================================================= */

let mobileOverlay =
    document.getElementById('mobileOverlay');

if (!mobileOverlay) {

    mobileOverlay = document.createElement('div');

    mobileOverlay.id = 'mobileOverlay';
    mobileOverlay.className = 'mobile-overlay';

    document.body.appendChild(mobileOverlay);
}


/* =========================================================
   SAFE EVENT
========================================================= */

function safeAddEvent(el, ev, fn) {

    if (!el) return;

    el.addEventListener(ev, fn);

}


/* =========================================================
   DARK MODE
========================================================= */

safeAddEvent(
    darkModeToggle,
    'click',
    () => {

        document.body.classList.toggle('dark-mode');

        try {

            localStorage.setItem(
                'darkMode',
                document.body.classList.contains('dark-mode')
            );

        } catch (e) {
            /* ignore storage error */
        }

    }
);


try {

    if (localStorage.getItem('darkMode') === 'true') {
        document.body.classList.add('dark-mode');
    }

} catch (e) {
    /* ignore */
}


/* =========================================================
   COMPACT SIDEBAR
========================================================= */

if (!isAndroid) {

    safeAddEvent(
        compactBtn,
        'click',
        () => {

            if (!sidebar || !main) return;

            sidebar.classList.toggle('compact');
            main.classList.toggle('compact-main');

        }
    );

} else {

    if (sidebar) {
        sidebar.classList.add('compact');
    }

    if (main) {
        main.classList.add('compact-main');
    }

}


/* =========================================================
   TOOLTIP
========================================================= */

function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
}


function setupTooltip(el) {

    if (!el || el.dataset.tooltipInitialized === 'true') {
        return;
    }

    el.dataset.tooltipInitialized = 'true';

    safeAddEvent(el, 'mousemove', e => {

        if (isTouchDevice || !tooltip) return;

        tooltip.style.opacity = '1';
        tooltip.textContent = el.dataset.tooltip || '';

        const left = clamp(
            e.pageX + 8,
            8,
            window.innerWidth - 220
        );

        const top = clamp(
            e.pageY + 18,
            8,
            window.innerHeight - 40
        );

        tooltip.style.left = left + 'px';
        tooltip.style.top = top + 'px';

    });


    safeAddEvent(el, 'mouseleave', () => {

        if (tooltip) {
            tooltip.style.opacity = '0';
        }

    });


    safeAddEvent(el, 'touchstart', ev => {

        if (!tooltip) return;

        tooltip.style.opacity = '1';
        tooltip.textContent = el.dataset.tooltip || '';

        const touch = ev.touches && ev.touches[0];

        const left = clamp(
            (touch ? touch.pageX : window.innerWidth / 2) + 6,
            8,
            window.innerWidth - 220
        );

        const top = clamp(
            (touch ? touch.pageY : window.innerHeight / 2) + 18,
            8,
            window.innerHeight - 40
        );

        tooltip.style.left = left + 'px';
        tooltip.style.top = top + 'px';

        setTimeout(() => {

            if (tooltip) {
                tooltip.style.opacity = '0';
            }

        }, 1400);

    });

}


function initializeTooltips(root = document) {

    root.querySelectorAll('[data-tooltip]').forEach(el => {
        setupTooltip(el);
    });

}

initializeTooltips();


/* =========================================================
   DESKTOP HOVER AUTO OPEN
========================================================= */

if (!isAndroid && hoverArea && sidebar) {

    safeAddEvent(
        hoverArea,
        'mouseenter',
        () => {

            if (sidebar.classList.contains('compact')) {
                sidebar.classList.add('show-temp');
            }

        }
    );


    safeAddEvent(
        sidebar,
        'mouseleave',
        () => {

            sidebar.classList.remove('show-temp');

        }
    );

}


/* =========================================================
   MOBILE SIDEBAR
========================================================= */

function openMobileSidebar() {

    if (!sidebar) return;

    sidebar.classList.add('mobile-open');

    if (mobileOverlay) {
        mobileOverlay.classList.add('visible');
    }

    document.body.classList.add('no-scroll');

}


function closeMobileSidebar() {

    if (!sidebar) return;

    sidebar.classList.remove('mobile-open');

    if (mobileOverlay) {
        mobileOverlay.classList.remove('visible');
    }

    document.body.classList.remove('no-scroll');

}


safeAddEvent(mobileOverlay, 'click', closeMobileSidebar);


safeAddEvent(document, 'keydown', e => {

    if (e.key === 'Escape') {
        closeMobileSidebar();
    }

});


if (mobileMenuBtn) {

    safeAddEvent(
        mobileMenuBtn,
        'click',
        () => {

            if (!sidebar) return;

            if (sidebar.classList.contains('mobile-open')) {
                closeMobileSidebar();
            } else {
                openMobileSidebar();
            }

        }
    );

}


/* =========================================================
   RESPONSIVE
========================================================= */

function applyResponsiveFixes() {

    const w = window.innerWidth;
    const h = window.innerHeight;

    const isLandscape = w > h;

    if (!sidebar) return;

    if (w <= 900 || (isAndroid && isLandscape)) {

        sidebar.classList.add('mobile-mode');
        sidebar.classList.add('compact');

    } else {

        sidebar.classList.remove('mobile-mode');
        sidebar.classList.remove('mobile-open');

        if (mobileOverlay) {
            mobileOverlay.classList.remove('visible');
        }

        document.body.classList.remove('no-scroll');

    }

}


applyResponsiveFixes();

safeAddEvent(window, 'resize', applyResponsiveFixes);

safeAddEvent(window, 'orientationchange', () => {

    setTimeout(applyResponsiveFixes, 120);

});


/* =========================================================
   TOUCH DEVICE
========================================================= */

if ('ontouchstart' in window) {
    document.documentElement.classList.add('touch-device');
}


/* =========================================================
   SINGLE MODE
========================================================= */

const SINGLE_MODULE_KEY = 'single_open_module';
const SINGLE_SCROLL_KEY = 'single_sidebar_scroll';


function isSingleMode() {

    return document.querySelector('.sidebar-modules') !== null;

}


/* =========================================================
   API URL
========================================================= */

function getModuleMenuApi(moduleId) {

    return `/api/single/menu/${encodeURIComponent(moduleId)}`;

}


/* =========================================================
   SIMPAN SCROLL
========================================================= */

function saveSidebarScroll() {

    if (!sidebar) return;

    try {

        sessionStorage.setItem(
            SINGLE_SCROLL_KEY,
            String(sidebar.scrollTop)
        );

    } catch (e) {
        /* ignore */
    }

}


/* =========================================================
   RESTORE SCROLL
========================================================= */

function restoreSidebarScroll() {

    if (!sidebar) return;

    try {

        const saved = sessionStorage.getItem(SINGLE_SCROLL_KEY);

        if (saved !== null && saved !== '') {

            const position = parseInt(saved, 10);

            if (!Number.isNaN(position)) {
                sidebar.scrollTop = position;
            }

        }

    } catch (e) {
        /* ignore */
    }

}


/* =========================================================
   SIMPAN MODUL AKTIF
========================================================= */

function saveOpenModule(moduleId) {

    if (!moduleId) return;

    try {

        sessionStorage.setItem(
            SINGLE_MODULE_KEY,
            String(moduleId)
        );

    } catch (e) {
        /* ignore */
    }

}


/* =========================================================
   AMBIL MODUL AKTIF
========================================================= */

function getSavedOpenModule() {

    try {

        return sessionStorage.getItem(SINGLE_MODULE_KEY);

    } catch (e) {

        return null;

    }

}


/* =========================================================
   RENDER MENU
========================================================= */

function renderModuleMenus(moduleSection, groups) {

    const container =
        moduleSection.querySelector('.module-menu-container');

    if (!container) return;

    container.innerHTML = '';

    (groups || []).forEach(groupData => {

        const groupElement = document.createElement('div');
        groupElement.className = 'menu-group';

        const heading = document.createElement('h3');
        heading.textContent = groupData.group_name || 'LAINNYA';

        groupElement.appendChild(heading);

        (groupData.menus || []).forEach(menu => {

            const link = document.createElement('a');

            link.href = menu.url || '#';
            link.className = 'menu-item';
            link.dataset.route = menu.route || '';
            link.dataset.tooltip = menu.menu_nama || '';

            if (menu.icon) {

                const img = document.createElement('img');

                img.src = `/static/icons/${menu.icon.replace(/^\/+/, '')}`;
                img.alt = menu.menu_nama || '';

                link.appendChild(img);
            }

            const span = document.createElement('span');
            span.textContent = menu.menu_nama || '';

            link.appendChild(span);

            safeAddEvent(link, 'click', () => {
                saveOpenModule(moduleSection.dataset.moduleId);
                saveSidebarScroll();
            });

            groupElement.appendChild(link);

        });

        container.appendChild(groupElement);

    });

    initializeTooltips(container);

    container.dataset.loaded = 'true';

}


/* =========================================================
   CACHE MENU SINGLE
========================================================= */

const MENU_CACHE_VERSION = 'v3';
const MENU_CACHE_TTL = 30 * 60 * 1000; // 30 menit


// KEY CACHE BERDASARKAN ROLE DAN MODUL
function getMenuCacheKey(moduleId) {

    const sidebarModules =
        document.querySelector('.sidebar-modules');

    const roleId =
        sidebarModules?.dataset.roleId || 'default';

    return [
        'dsmarthealth',
        MENU_CACHE_VERSION,
        'role',
        roleId,
        'modul',
        moduleId
    ].join('_');

}


// AMBIL CACHE MENU
function getCachedModuleMenus(moduleId) {

    try {

        const key = getMenuCacheKey(moduleId);
        const raw = sessionStorage.getItem(key);

        if (!raw) return null;

        const cached = JSON.parse(raw);

        if (
            !cached ||
            !cached.timestamp ||
            !Array.isArray(cached.groups)
        ) {
            sessionStorage.removeItem(key);
            return null;
        }

        if (Date.now() - cached.timestamp > MENU_CACHE_TTL) {

            sessionStorage.removeItem(key);
            return null;

        }

        return cached.groups;

    } catch (error) {

        console.warn('Gagal membaca cache menu:', error);
        return null;

    }

}


// SIMPAN CACHE MENU
function saveCachedModuleMenus(moduleId, groups) {

    try {

        const key = getMenuCacheKey(moduleId);

        sessionStorage.setItem(
            key,
            JSON.stringify({
                timestamp: Date.now(),
                groups: groups
            })
        );

    } catch (error) {

        console.warn('Gagal menyimpan cache menu:', error);

    }

}


/* =========================================================
   LOAD MENU DARI API
========================================================= */
async function loadModuleMenus(moduleSection) {

    if (!moduleSection) return false;

    const container =
        moduleSection.querySelector('.module-menu-container');

    if (!container) return false;

    // Jika sudah dirender, tidak perlu load ulang
    if (container.dataset.loaded === 'true') {
        return true;
    }

    // Jika sedang loading, gunakan proses yang sama
    if (container.dataset.loading === 'true') {
        return container._loadPromise || false;
    }

    const moduleId = moduleSection.dataset.moduleId;

    container.dataset.loading = 'true';

    const loadPromise = (async () => {

        try {

            // =================================================
            // 1. TAMPILKAN LOADING
            // =================================================

            container.innerHTML = '';

            const loading = document.createElement('div');

            loading.className = 'menu-loading';
            loading.textContent = 'Memuat menu...';

            container.appendChild(loading);


            // =================================================
            // 2. PANGGIL API LANGSUNG
            // =================================================

            const response = await fetch(
                getModuleMenuApi(moduleId),
                {
                    method: 'GET',
                    credentials: 'same-origin',
                    cache: 'no-store',
                    headers: {
                        'Accept': 'application/json'
                    }
                }
            );


            // =================================================
            // 3. CEK SESSION
            // =================================================

            if (response.status === 401) {
                window.location.href = '/login';
                return false;
            }

            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }


            // =================================================
            // 4. BACA RESPONSE JSON
            // =================================================

            const result = await response.json();

            if (!result.success) {
                throw new Error(
                    result.message || 'Gagal mengambil menu'
                );
            }


            // =================================================
            // 5. AMBIL DATA MENU
            // =================================================

            const groups = result.groups || [];


            // =================================================
            // 6. RENDER MENU
            // =================================================

            renderModuleMenus(
                moduleSection,
                groups
            );

            console.log(
                `Menu modul ${moduleId} berhasil diambil dari API`,
                result
            );

            return true;

        } catch (error) {

            // =================================================
            // 7. PENANGANAN ERROR
            // =================================================

            console.error(
                'Gagal memuat menu modul:',
                error
            );

            container.innerHTML = '';

            const errorElement =
                document.createElement('div');

            errorElement.className = 'menu-error';

            errorElement.textContent =
                'Gagal memuat menu. Klik modul untuk mencoba lagi.';

            container.appendChild(errorElement);

            return false;

        } finally {

            // =================================================
            // 8. RESET STATUS LOADING
            // =================================================

            container.dataset.loading = 'false';
            container._loadPromise = null;

        }

    })();

    container._loadPromise = loadPromise;

    return await loadPromise;

}



/* =========================================================
   TUTUP SEMUA MODUL
========================================================= */

function closeAllModules() {

    document.querySelectorAll('.module-section').forEach(moduleSection => {

        moduleSection.classList.remove('module-open');

        moduleSection
            .querySelectorAll('.menu-group')
            .forEach(group => {
                group.style.display = 'none';
            });

    });

}


/* =========================================================
   BUKA SATU MODUL
========================================================= */

async function openModule(moduleSection) {

    if (!moduleSection) return;

    moduleSection.classList.add('module-open');

    const loaded = await loadModuleMenus(moduleSection);

    if (!loaded) return;

    moduleSection
        .querySelectorAll('.menu-group')
        .forEach(group => {
            group.style.display = '';
        });

    markActiveMenu(moduleSection);

}


/* =========================================================
   TANDAI MENU AKTIF
========================================================= */

function markActiveMenu(moduleSection) {

    if (!moduleSection) return;

    const currentEndpoint =
        document.querySelector('.sidebar-modules')?.dataset.currentEndpoint || '';

    moduleSection
        .querySelectorAll('.menu-item')
        .forEach(item => {

            item.classList.remove('active');

            const menuRoute = item.dataset.route;

            if (menuRoute && menuRoute === currentEndpoint) {
                item.classList.add('active');
            }

        });

}


/* =========================================================
   RESTORE SINGLE STATE
========================================================= */

async function restoreSingleModuleState() {

    if (!isSingleMode()) return;

    closeAllModules();

    const currentPath = window.location.pathname;

    const isBaseModul =
        currentPath === '/base_modul' ||
        currentPath === '/base_modul/';


    if (isBaseModul) {

        try {
            sessionStorage.removeItem(SINGLE_MODULE_KEY);
        } catch (e) {
            /* ignore */
        }

        restoreSidebarScroll();
        return;

    }


    const savedModule = getSavedOpenModule();

    if (savedModule) {

        const moduleSection = document.querySelector(
            `.module-section[data-module-id="${CSS.escape(savedModule)}"]`
        );

        if (moduleSection) {
            await openModule(moduleSection);
        }

    }

    restoreSidebarScroll();

}


/* =========================================================
   EVENT KLIK NAMA MODUL
========================================================= */

function setupModuleEvents() {

    if (!isSingleMode()) return;

    document.querySelectorAll('.module-section').forEach(moduleSection => {

        const moduleTitle =
            moduleSection.querySelector('.module-title');

        if (!moduleTitle || moduleTitle.dataset.eventInitialized === 'true') {
            return;
        }

        moduleTitle.dataset.eventInitialized = 'true';


        safeAddEvent(moduleTitle, 'click', async event => {

            event.preventDefault();
            event.stopPropagation();

            const isOpen =
                moduleSection.classList.contains('module-open');


            if (isOpen) {

                moduleSection.classList.remove('module-open');

                moduleSection
                    .querySelectorAll('.menu-group')
                    .forEach(group => {
                        group.style.display = 'none';
                    });

                try {
                    sessionStorage.removeItem(SINGLE_MODULE_KEY);
                } catch (e) {
                    /* ignore */
                }

            } else {

                moduleSection.classList.add('module-open');

                saveOpenModule(moduleSection.dataset.moduleId);

                await openModule(moduleSection);

            }

        });

    });

}


/* =========================================================
   SIDEBAR SCROLL EVENT
========================================================= */

if (sidebar) {

    safeAddEvent(sidebar, 'scroll', () => {

        if (isSingleMode()) {
            saveSidebarScroll();
        }

    });

}


/* =========================================================
   INITIALIZE SINGLE SIDEBAR
========================================================= */

async function initializeSingleSidebar() {

    if (!isSingleMode()) return;

    setupModuleEvents();

    await restoreSingleModuleState();

}


/* =========================================================
   DOM READY
========================================================= */

function initializeUI() {

    initializeTooltips();

    if (isSingleMode()) {
        initializeSingleSidebar();
    }

}


if (document.readyState === 'loading') {

    safeAddEvent(
        document,
        'DOMContentLoaded',
        initializeUI
    );

} else {

    initializeUI();

}


/* =========================================================
   PAGE SHOW
   Tidak melakukan reset scroll
========================================================= */

safeAddEvent(window, 'pageshow', () => {

    if (!isSingleMode()) return;

    setTimeout(() => {

        restoreSingleModuleState();

    }, 0);

});
