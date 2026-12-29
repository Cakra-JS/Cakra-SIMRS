
/* ============================================================
   MASTER COA
   File: static/js/akuntansi/master_coa/master_coa.js

   API:
   GET    /api/akuntansi/master-coa/tree
   GET    /api/akuntansi/master-coa/detail/<id>
   POST   /api/akuntansi/master-coa/simpan
   PATCH  /api/akuntansi/master-coa/status/<id>

   DATABASE:
   jurnal_coa_mst
============================================================ */


/* ============================================================
   KONFIGURASI API
============================================================ */

const API_MASTER_COA = '/api/akuntansi/master-coa';

// MENYIMPAN ID FOLDER COA YANG SEDANG TERBUKA
const expandedCOAIds = new Set();
/* ============================================================
   PERMISSION
   Mengikuti permission yang dikirim dari HTML
============================================================ */

const COA_CAN_VIEW = (
    typeof CAN_VIEW_COA !== 'undefined'
        ? Boolean(CAN_VIEW_COA)
        : false
);

const COA_CAN_ADD = (
    typeof CAN_ADD_COA !== 'undefined'
        ? Boolean(CAN_ADD_COA)
        : false
);

const COA_CAN_EDIT = (
    typeof CAN_EDIT_COA !== 'undefined'
        ? Boolean(CAN_EDIT_COA)
        : false
);

const COA_CAN_DELETE = (
    typeof CAN_DELETE_COA !== 'undefined'
        ? Boolean(CAN_DELETE_COA)
        : false
);


/* ============================================================
   STATE
============================================================ */

let masterCOA = [];

let filteredCOA = [];

let selectedCOA = null;

let modeFormCOA = 'create';

let loadingCOA = false;


/* ============================================================
   ELEMENT HTML
============================================================ */

const btnTambahCoaRoot = document.getElementById(
    'btnTambahCoaRoot'
);

const searchCoa = document.getElementById(
    'searchCoa'
);

const btnClearSearchCoa = document.getElementById(
    'btnClearSearchCoa'
);

const filterStatusCoa = document.getElementById(
    'filterStatusCoa'
);

const coaTreeLoading = document.getElementById(
    'coaTreeLoading'
);

const coaTreeEmpty = document.getElementById(
    'coaTreeEmpty'
);

const coaTreeError = document.getElementById(
    'coaTreeError'
);

const coaTreeErrorMessage = document.getElementById(
    'coaTreeErrorMessage'
);

const btnReloadCoa = document.getElementById(
    'btnReloadCoa'
);

const coaTree = document.getElementById(
    'coaTree'
);

const coaTreeTotal = document.getElementById(
    'coaTreeTotal'
);

const coaTreeLevel = document.getElementById(
    'coaTreeLevel'
);


/* ============================================================
   FORM ELEMENT
============================================================ */

const coaFormPanel = document.getElementById(
    'coaFormPanel'
);

const coaFormHeader = document.getElementById(
    'coaFormHeader'
);

const coaFormIcon = document.getElementById(
    'coaFormIcon'
);

const coaFormTitle = document.getElementById(
    'coaFormTitle'
);

const btnCloseCoaForm = document.getElementById(
    'btnCloseCoaForm'
);

const formCoa = document.getElementById(
    'formCoa'
);

const coaId = document.getElementById(
    'coaId'
);

const coaParentId = document.getElementById(
    'coaParentId'
);

const coaFormMode = document.getElementById(
    'coaFormMode'
);

const coaKode = document.getElementById(
    'coaKode'
);

const coaNama = document.getElementById(
    'coaNama'
);

const coaSaldoNormal = document.getElementById(
    'coaSaldoNormal'
);

const coaLevelInfo = document.getElementById(
    'coaLevelInfo'
);

const coaLevelInfoText = document.getElementById(
    'coaLevelInfoText'
);

const btnSimpanCoa = document.getElementById(
    'btnSimpanCoa'
);

const btnBatalCoa = document.getElementById(
    'btnBatalCoa'
);

const coaFormPlaceholder = document.getElementById(
    'coaFormPlaceholder'
);


/* ============================================================
   FORMAT
============================================================ */

function escapeHtmlCOA(value) {

    return String(value ?? '').replace(
        /[&<>"']/g,
        function (char) {
            return {
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                '"': '&quot;',
                "'": '&#039;'
            }[char];
        }
    );

}


function formatNormalBalanceCOA(value) {

    if (value === 'K') {
        return 'Kredit';
    }

    return 'Debit';

}


function getStatusCOA(status) {

    return status
        ? 'Aktif'
        : 'Nonaktif';

}


/* ============================================================
   LOADING TREE
============================================================ */

function tampilkanLoadingCOA(status) {

    loadingCOA = status;

    if (coaTreeLoading) {
        coaTreeLoading.style.display = status
            ? 'flex'
            : 'none';
    }

    if (btnReloadCoa) {
        btnReloadCoa.disabled = status;
    }

}


/* ============================================================
   ERROR TREE
============================================================ */

function tampilkanErrorCOA(message) {

    if (coaTreeError) {
        coaTreeError.style.display = 'block';
    }

    if (coaTreeErrorMessage) {
        coaTreeErrorMessage.textContent = message;
    }

    if (coaTreeEmpty) {
        coaTreeEmpty.style.display = 'none';
    }

}


function sembunyikanErrorCOA() {

    if (coaTreeError) {
        coaTreeError.style.display = 'none';
    }

}


/* ============================================================
   RESET TREE
============================================================ */

function resetTreeCOA() {

    if (coaTree) {
        coaTree.innerHTML = '';
    }

    if (coaTreeEmpty) {
        coaTreeEmpty.style.display = 'none';
    }

}


/* ============================================================
   API LOAD MASTER COA
============================================================ */

async function loadMasterCOA() {
    if (!COA_CAN_VIEW) {
        tampilkanErrorCOA(
            'Anda tidak memiliki hak akses untuk melihat Master COA.'
        );
        return;
    }

    if (loadingCOA) {
        return;
    }

    tampilkanLoadingCOA(true);
    sembunyikanErrorCOA();
    resetTreeCOA();

    try {
        const response = await fetch(
            `${API_MASTER_COA}/tree`,
            {
                method: 'GET',
                headers: {
                    'Accept': 'application/json'
                },
                credentials: 'same-origin'
            }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || 'Gagal mengambil data COA.'
            );
        }

        masterCOA = result.data || [];
        filteredCOA = [...masterCOA];

        // RENDER ULANG DENGAN STATUS FOLDER SEBELUMNYA
        renderTreeCOA();

        updateSummaryCOA(result.summary || {});

    } catch (error) {
        console.error(
            'ERROR LOAD MASTER COA:',
            error
        );

        tampilkanErrorCOA(error.message);

    } finally {
        tampilkanLoadingCOA(false);
    }
}



/* ============================================================
   SUMMARY COA
============================================================ */

function updateSummaryCOA(summary = {}) {

    const total = summary.total ?? masterCOA.length;

    const aktif = summary.aktif ?? masterCOA.filter(
        item => item.status
    ).length;

    const nonaktif = summary.nonaktif ?? (
        total - aktif
    );

    if (coaTreeTotal) {
        coaTreeTotal.textContent = total;
    }

    if (coaTreeLevel) {

        const maxLevel = masterCOA.reduce(
            (max, item) => Math.max(
                max,
                Number(item.level || 0)
            ),
            0
        );

        coaTreeLevel.textContent = `${maxLevel}/5`;

    }

}


/* ============================================================
   FILTER MASTER COA
============================================================ */

function filterMasterCOA() {

    const keyword = (
        searchCoa?.value || ''
    ).trim().toLowerCase();

    const statusFilter = (
        filterStatusCoa?.value || 'all'
    );

    filteredCOA = masterCOA.filter(function (item) {

        const cocokKeyword = (
            !keyword ||
            String(item.jurnal_coa_code)
                .toLowerCase()
                .includes(keyword) ||
            String(item.jurnal_coa_nama)
                .toLowerCase()
                .includes(keyword)
        );

        let cocokStatus = true;

        if (statusFilter === 'aktif') {
            cocokStatus = item.status === true;
        }

        if (statusFilter === 'nonaktif') {
            cocokStatus = item.status === false;
        }

        return cocokKeyword && cocokStatus;

    });

    renderTreeCOA();

}


function resetFilterCOA() {

    if (searchCoa) {
        searchCoa.value = '';
    }

    if (filterStatusCoa) {
        filterStatusCoa.value = 'all';
    }

    filteredCOA = [...masterCOA];

    renderTreeCOA();

}


/* ============================================================
   MEMBENTUK STRUKTUR TREE
============================================================ */

function buildTreeCOA(data) {

    const map = new Map();

    const roots = [];

    data.forEach(function (item) {

        map.set(
            Number(item.jurnal_coa_id),
            {
                ...item,
                children: []
            }
        );

    });

    map.forEach(function (item) {

        if (item.parent_id !== null) {

            const parent = map.get(
                Number(item.parent_id)
            );

            if (parent) {
                parent.children.push(item);
            } else {
                roots.push(item);
            }

        } else {

            roots.push(item);

        }

    });

    function sortChildren(items) {

        items.sort(function (a, b) {

            return String(a.jurnal_coa_code).localeCompare(
                String(b.jurnal_coa_code),
                'id',
                {
                    numeric: true
                }
            );

        });

        items.forEach(function (item) {
            sortChildren(item.children);
        });

    }

    sortChildren(roots);

    return roots;

}


/* ============================================================
   RENDER TREE
============================================================ */

function renderTreeCOA() {

    if (!coaTree) {
        return;
    }

    coaTree.innerHTML = '';

    if (!filteredCOA.length) {

        if (coaTreeEmpty) {
            coaTreeEmpty.style.display = 'block';
        }

        return;

    }

    if (coaTreeEmpty) {
        coaTreeEmpty.style.display = 'none';
    }

    const treeData = buildTreeCOA(filteredCOA);

    const fragment = document.createDocumentFragment();

    treeData.forEach(function (item) {

        fragment.appendChild(
            renderTreeItemCOA(item)
        );

    });

    coaTree.appendChild(fragment);

}


/* ============================================================
   RENDER ITEM TREE
============================================================ */

function renderTreeItemCOA(item) {
    const wrapper = document.createElement('div');
    wrapper.className = 'coa-tree-node';

    const hasChildren = item.children.length > 0;
    const itemId = String(item.jurnal_coa_id);
    const isExpanded = expandedCOAIds.has(itemId);
    const itemElement = document.createElement('div');

    itemElement.className = [
        'coa-tree-item',
        item.status ? '' : 'is-inactive',
        Number(item.level) === 5 ? 'is-leaf' : 'is-parent'
    ].filter(Boolean).join(' ');

    itemElement.dataset.id = item.jurnal_coa_id;

    // TOGGLE TREE
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'coa-tree-toggle';
    toggle.title = hasChildren
        ? (isExpanded ? 'Tutup struktur akun' : 'Buka struktur akun')
        : '';

    toggle.innerHTML = hasChildren
        ? (isExpanded
            ? '<i class="fas fa-minus-square"></i>'
            : '<i class="fas fa-plus-square"></i>')
        : '<i class="fas fa-minus"></i>';

    if (!hasChildren) {
        toggle.style.visibility = 'hidden';
    }

    // ICON FOLDER
    const icon = document.createElement('span');
    icon.className = 'coa-tree-icon';
    icon.innerHTML = hasChildren
        ? `<img src="/static/icons/${isExpanded ? 'folder-open.png' : 'folder.png'}" alt="Folder">`
        : '<img src="/static/icons/file.png" alt="File">';

    // LABEL COA
    const label = document.createElement('div');
    label.className = 'coa-tree-label';

    label.innerHTML = `
        <div class="coa-tree-main">
            <span class="coa-tree-code">
                ${escapeHtmlCOA(item.jurnal_coa_code)}
            </span>
            <span class="coa-tree-name">
                ${escapeHtmlCOA(item.jurnal_coa_nama)}
            </span>
        </div>
        <div class="coa-tree-meta">
            <span class="coa-level-badge">
                Level ${Number(item.level)}
            </span>
            <span class="coa-tree-normal">
                ${formatNormalBalanceCOA(item.normal_balance)}
            </span>
            <span class="coa-tree-status ${item.status ? 'active' : 'inactive'}">
                ${getStatusCOA(item.status)}
            </span>
        </div>
    `;

    // ACTION BUTTONS
    const actions = document.createElement('div');
    actions.className = 'coa-tree-item-actions';

    // EDIT COA
    if (COA_CAN_EDIT) {
        const btnEdit = document.createElement('button');
        btnEdit.type = 'button';
        btnEdit.className = 'btn-coa-edit';
        btnEdit.title = 'Edit COA';
        btnEdit.innerHTML = `
            <img src="/static/icons/pencil.png" alt="Edit">
        `;

        btnEdit.addEventListener('click', function (event) {
            event.stopPropagation();
            bukaFormEditCOA(item.jurnal_coa_id);
        });

        actions.appendChild(btnEdit);
    }

    // TAMBAH SUB COA
    if (COA_CAN_ADD && Number(item.level) < 5) {
        const btnAdd = document.createElement('button');
        btnAdd.type = 'button';
        btnAdd.className = 'btn-coa-add';
        btnAdd.title = 'Tambah Sub COA';
        btnAdd.innerHTML = `
            <img src="/static/icons/tambah.png" alt="Tambah">
        `;

        btnAdd.addEventListener('click', function (event) {
            event.stopPropagation();
            bukaFormTambahCOA(item.jurnal_coa_id);
        });

        actions.appendChild(btnAdd);
    }

    // STATUS COA
    if (COA_CAN_EDIT) {
        const btnStatus = document.createElement('button');
        btnStatus.type = 'button';
        btnStatus.className = 'btn-coa-status';
        btnStatus.title = item.status
            ? 'Nonaktifkan COA'
            : 'Aktifkan COA';

        btnStatus.innerHTML = item.status
            ? '<img src="/static/icons/check.png" alt="Aktif">'
            : '<img src="/static/icons/warning.png" alt="Nonaktif">';

        btnStatus.addEventListener('click', function (event) {
            event.stopPropagation();
            ubahStatusCOA(item.jurnal_coa_id, !item.status);
        });

        actions.appendChild(btnStatus);
    }

    // SUSUN BARIS TREE
    itemElement.appendChild(toggle);
    itemElement.appendChild(icon);
    itemElement.appendChild(label);
    itemElement.appendChild(actions);

    // KLIK BARIS UNTUK EDIT
    itemElement.addEventListener('click', function (event) {
        if (
            event.target.closest('.coa-tree-item-actions') ||
            event.target.closest('.coa-tree-toggle') ||
            event.target.closest('.coa-tree-icon')
        ) {
            return;
        }

        if (COA_CAN_EDIT) {
            bukaFormEditCOA(item.jurnal_coa_id);
        }
    });

    wrapper.appendChild(itemElement);

    // CHILDREN TREE
    if (hasChildren) {
        const childrenContainer = document.createElement('div');
        childrenContainer.className = isExpanded
            ? 'coa-tree-children'
            : 'coa-tree-children collapsed';

        item.children.forEach(function (child) {
            childrenContainer.appendChild(renderTreeItemCOA(child));
        });

        // FUNGSI EXPAND / COLLAPSE
        function toggleChildren(event) {
            if (event) {
                event.stopPropagation();
            }

            const collapsed = childrenContainer.classList.toggle('collapsed');

            if (collapsed) {
                expandedCOAIds.delete(itemId);
                toggle.innerHTML = '<i class="fas fa-plus-square"></i>';
                icon.innerHTML = '<img src="/static/icons/folder.png" alt="Folder">';
                toggle.title = 'Buka struktur akun';
            } else {
                expandedCOAIds.add(itemId);
                toggle.innerHTML = '<i class="fas fa-minus-square"></i>';
                icon.innerHTML = '<img src="/static/icons/folder-open.png" alt="Folder Terbuka">';
                toggle.title = 'Tutup struktur akun';
            }
        }

        // KLIK TOMBOL PLUS / MINUS
        toggle.addEventListener('click', toggleChildren);

        // KLIK GAMBAR FOLDER
        icon.style.cursor = 'pointer';
        icon.addEventListener('click', toggleChildren);

        wrapper.appendChild(childrenContainer);
    }

    return wrapper;
}

/* ============================================================
   FORM PANEL
============================================================ */

function tampilkanFormCOA() {

    if (coaFormPanel) {
        coaFormPanel.style.display = 'block';
    }

    if (coaFormPlaceholder) {
        coaFormPlaceholder.style.display = 'none';
    }

}


function sembunyikanFormCOA() {

    if (coaFormPanel) {
        coaFormPanel.style.display = 'none';
    }

    if (coaFormPlaceholder) {
        coaFormPlaceholder.style.display = 'flex';
    }

    selectedCOA = null;

}


/* ============================================================
   RESET FORM
============================================================ */

function resetFormCOA() {

    if (formCoa) {
        formCoa.reset();
    }

    if (coaId) {
        coaId.value = '';
    }

    if (coaParentId) {
        coaParentId.value = '';
    }

    if (coaFormMode) {
        coaFormMode.value = 'create';
    }

    if (coaLevelInfo) {
        coaLevelInfo.style.display = 'none';
    }

}


/* ============================================================
   SET MODE FORM
============================================================ */

function setModeFormCOA(mode, title, icon) {

    modeFormCOA = mode;

    if (coaFormMode) {
        coaFormMode.value = mode;
    }

    if (coaFormTitle) {
        coaFormTitle.textContent = title;
    }

    if (coaFormIcon) {
        coaFormIcon.className = icon;
    }

    if (coaFormHeader) {
        coaFormHeader.dataset.mode = mode;
    }

}


function generateKodeCOAAuto(parent) {

    if (!parent) {
        return '';
    }

    const parentCode = String(parent.jurnal_coa_code).trim();

    const childLevel = Number(parent.level) + 1;

    // Level 4 menggunakan tambahan 2 digit.
    // Level lainnya menggunakan tambahan 1 digit.
    const suffixLength = childLevel === 4 ? 2 : 1;

    const children = masterCOA.filter(function (item) {

        return (
            Number(item.parent_id) === Number(parent.jurnal_coa_id)
        );

    });

    let maxNumber = 0;

    children.forEach(function (item) {

        const childCode = String(item.jurnal_coa_code).trim();

        if (
            childCode.startsWith(parentCode) &&
            childCode.length === parentCode.length + suffixLength
        ) {

            const suffix = childCode.substring(parentCode.length);

            if (/^\d+$/.test(suffix)) {

                maxNumber = Math.max(
                    maxNumber,
                    Number(suffix)
                );

            }

        }

    });

    const nextNumber = maxNumber + 1;

    if (nextNumber > Math.pow(10, suffixLength) - 1) {
        throw new Error(
            'Nomor kode COA untuk parent ini sudah mencapai batas.'
        );
    }

    return parentCode + String(nextNumber).padStart(
        suffixLength,
        '0'
    );

}

/* ============================================================
   FORM TAMBAH ROOT COA
============================================================ */

function bukaFormTambahRootCOA() {

    if (!COA_CAN_ADD) {

        Swal.fire(
            'Akses Ditolak',
            'Anda tidak memiliki hak untuk menambahkan COA.',
            'warning'
        );

        return;

    }

    resetFormCOA();

    selectedCOA = null;

    setModeFormCOA(
        'create',
        'Tambah COA Utama',
        'fas fa-plus-circle'
    );

    if (coaParentId) {
        coaParentId.value = '';
    }

    if (coaSaldoNormal) {
        coaSaldoNormal.value = 'D';
    }

    if (coaLevelInfo) {
        coaLevelInfo.style.display = 'flex';
    }

    if (coaLevelInfoText) {
        coaLevelInfoText.textContent =
            'COA ini akan dibuat sebagai Level 1.';
    }

    tampilkanFormCOA();

    if (coaKode) {
        coaKode.focus();
    }

}


/* ============================================================
   FORM TAMBAH SUB COA
============================================================ */

function bukaFormTambahCOA(parentId) {

    if (!COA_CAN_ADD) {

        Swal.fire(
            'Akses Ditolak',
            'Anda tidak memiliki hak untuk menambahkan COA.',
            'warning'
        );

        return;

    }

    const parent = masterCOA.find(function (item) {

        return Number(item.jurnal_coa_id) === Number(parentId);

    });

    if (!parent) {

        Swal.fire(
            'Peringatan',
            'Parent COA tidak ditemukan.',
            'warning'
        );

        return;

    }

    if (Number(parent.level) >= 5) {

        Swal.fire(
            'Peringatan',
            'COA Level 5 tidak dapat memiliki turunan.',
            'warning'
        );

        return;

    }

    if (!parent.status) {

        Swal.fire(
            'Peringatan',
            'Parent COA sedang nonaktif.',
            'warning'
        );

        return;

    }

    resetFormCOA();

    selectedCOA = parent;

    setModeFormCOA(
        'create',
        'Tambah Sub COA',
        'fas fa-folder-plus'
    );

    // PARENT
    if (coaParentId) {
        coaParentId.value = parent.jurnal_coa_id;
    }

    // KODE OTOMATIS
    try {

        if (coaKode) {

            coaKode.value = generateKodeCOAAuto(parent);

            coaKode.readOnly = true;

        }

    } catch (error) {

        Swal.fire(
            'Gagal Membuat Kode',
            error.message,
            'error'
        );

        return;

    }

    // NORMAL BALANCE
    if (coaSaldoNormal) {
        coaSaldoNormal.value = parent.normal_balance;
    }

    // STATUS DEFAULT AKTIF
    const statusAktif = document.querySelector(
        'input[name="status"][value="1"]'
    );

    if (statusAktif) {
        statusAktif.checked = true;
    }

    // INFORMASI LEVEL
    if (coaLevelInfo) {
        coaLevelInfo.style.display = 'flex';
    }

    if (coaLevelInfoText) {

        coaLevelInfoText.textContent =
            `Parent: ${parent.jurnal_coa_code} - ` +
            `${parent.jurnal_coa_nama}. ` +
            `Kode otomatis: ${coaKode ? coaKode.value : ''}. ` +
            `COA baru menjadi Level ${Number(parent.level) + 1}.`;

    }

    tampilkanFormCOA();

    // FOKUS KE NAMA AKUN
    if (coaNama) {
        coaNama.focus();
    }

}


async function bukaFormEditCOA(id) {

    if (!COA_CAN_EDIT) {

        Swal.fire(
            'Akses Ditolak',
            'Anda tidak memiliki hak untuk mengubah COA.',
            'warning'
        );

        return;

    }

    try {

        const response = await fetch(
            `${API_MASTER_COA}/detail/${id}`,
            {
                method: 'GET',
                headers: {
                    'Accept': 'application/json'
                },
                credentials: 'same-origin'
            }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {

            throw new Error(
                result.message || 'Gagal mengambil detail COA.'
            );

        }

        const item = result.data;

        selectedCOA = item;

        resetFormCOA();

        setModeFormCOA(
            'edit',
            'Edit Master COA',
            'fas fa-edit'
        );

        // ID COA
        if (coaId) {
            coaId.value = item.jurnal_coa_id;
        }

        // PARENT ID
        if (coaParentId) {
            coaParentId.value = item.parent_id ?? '';
        }

        // KODE AKUN
        if (coaKode) {

            coaKode.value = item.jurnal_coa_code;

            coaKode.readOnly = true;

        }

        // NAMA AKUN
        if (coaNama) {
            coaNama.value = item.jurnal_coa_nama || '';
        }

        // NORMAL BALANCE
        if (coaSaldoNormal) {
            coaSaldoNormal.value = item.normal_balance;
        }

        // STATUS
        const statusRadio = document.querySelector(
            `input[name="status"][value="${item.status ? '1' : '0'}"]`
        );

        if (statusRadio) {
            statusRadio.checked = true;
        }

        // INFORMASI LEVEL
        if (coaLevelInfo) {
            coaLevelInfo.style.display = 'flex';
        }

        if (coaLevelInfoText) {

            coaLevelInfoText.textContent =
                `Level ${item.level} | ` +
                `Parent ID: ${item.parent_id ?? 'Tidak ada'}`;

        }

        tampilkanFormCOA();

        if (coaNama) {
            coaNama.focus();
        }

    } catch (error) {

        console.error(
            'ERROR DETAIL COA:',
            error
        );

        Swal.fire(
            'Gagal',
            error.message,
            'error'
        );

    }

}



/* ============================================================
   AMBIL STATUS DARI FORM
============================================================ */

function getStatusFormCOA() {

    const selected = document.querySelector(
        'input[name="status"]:checked'
    );

    if (!selected) {
        return true;
    }

    return (
        selected.value === '1' ||
        selected.value === 'true'
    );

}


/* ============================================================
   SIMPAN COA
   CREATE / UPDATE
============================================================ */

async function simpanCOA(event) {
    if (event) {
        event.preventDefault();
    }

    const isEdit = (
        coaId &&
        coaId.value.trim() !== ''
    );

    if (isEdit && !COA_CAN_EDIT) {
        Swal.fire(
            'Akses Ditolak',
            'Anda tidak memiliki hak untuk mengubah COA.',
            'warning'
        );
        return;
    }

    if (!isEdit && !COA_CAN_ADD) {
        Swal.fire(
            'Akses Ditolak',
            'Anda tidak memiliki hak untuk menambahkan COA.',
            'warning'
        );
        return;
    }

    const kode = (coaKode?.value || '').trim();
    const nama = (coaNama?.value || '').trim();
    const normalBalance = (coaSaldoNormal?.value || '').trim();

    if (!kode) {
        Swal.fire(
            'Validasi',
            'Kode COA wajib diisi.',
            'warning'
        );
        coaKode?.focus();
        return;
    }

    if (!nama) {
        Swal.fire(
            'Validasi',
            'Nama COA wajib diisi.',
            'warning'
        );
        coaNama?.focus();
        return;
    }

    if (!['D', 'K'].includes(normalBalance)) {
        Swal.fire(
            'Validasi',
            'Normal balance wajib dipilih.',
            'warning'
        );
        coaSaldoNormal?.focus();
        return;
    }

    const parentId = coaParentId?.value || null;

    const payload = {
        jurnal_coa_code: kode,
        jurnal_coa_nama: nama,
        parent_id: parentId,
        normal_balance: normalBalance,
        status: getStatusFormCOA()
    };

    if (isEdit) {
        payload.jurnal_coa_id = Number(coaId.value);
    }

    try {
        if (btnSimpanCoa) {
            btnSimpanCoa.disabled = true;
            btnSimpanCoa.innerHTML =
                '<i class="fas fa-spinner fa-spin"></i> Menyimpan...';
        }

        const response = await fetch(
            `${API_MASTER_COA}/simpan`,
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json'
                },
                credentials: 'same-origin',
                body: JSON.stringify(payload)
            }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || 'Gagal menyimpan COA.'
            );
        }

        // PERTAHANKAN FOLDER YANG SEDANG TERBUKA
        // BUKA OTOMATIS PARENT AKUN SETELAH SIMPAN
        if (parentId) {
            expandedCOAIds.add(String(parentId));
        }

        await Swal.fire({
            icon: 'success',
            title: 'Berhasil',
            text: result.message,
            timer: 1500,
            showConfirmButton: false
        });

        sembunyikanFormCOA();

        await loadMasterCOA();

    } catch (error) {
        console.error(
            'ERROR SIMPAN COA:',
            error
        );

        Swal.fire(
            'Gagal Menyimpan',
            error.message,
            'error'
        );

    } finally {
        if (btnSimpanCoa) {
            btnSimpanCoa.disabled = false;
            btnSimpanCoa.innerHTML =
                '<i class="fas fa-save"></i> Simpan COA';
        }
    }
}



/* ============================================================
   UBAH STATUS COA
============================================================ */

async function ubahStatusCOA(id, statusBaru) {

    if (!COA_CAN_EDIT) {

        Swal.fire(
            'Akses Ditolak',
            'Anda tidak memiliki hak untuk mengubah status COA.',
            'warning'
        );

        return;

    }

    const item = masterCOA.find(function (coa) {

        return Number(coa.jurnal_coa_id) === Number(id);

    });

    if (!item) {
        return;
    }

    const konfirmasi = await Swal.fire({

        icon: 'warning',

        title: statusBaru
            ? 'Aktifkan COA?'
            : 'Nonaktifkan COA?',

        html: `
            <div style="text-align:left">
                <strong>${escapeHtmlCOA(item.jurnal_coa_code)}</strong>
                <br>
                ${escapeHtmlCOA(item.jurnal_coa_nama)}
                <br><br>
                ${
                    statusBaru
                        ? 'COA beserta turunannya akan diaktifkan.'
                        : 'COA beserta seluruh turunannya akan dinonaktifkan.'
                }
            </div>
        `,

        showCancelButton: true,

        confirmButtonText: statusBaru
            ? 'Ya, Aktifkan'
            : 'Ya, Nonaktifkan',

        cancelButtonText: 'Batal',

        reverseButtons: true

    });

    if (!konfirmasi.isConfirmed) {
        return;
    }

    try {

        const response = await fetch(
            `${API_MASTER_COA}/status/${id}`,
            {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json'
                },
                credentials: 'same-origin',
                body: JSON.stringify({
                    status: statusBaru
                })
            }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {

            throw new Error(
                result.message || 'Gagal mengubah status COA.'
            );

        }

        await Swal.fire({
            icon: 'success',
            title: 'Berhasil',
            text: result.message,
            timer: 1500,
            showConfirmButton: false
        });

        await loadMasterCOA();

    } catch (error) {

        console.error(
            'ERROR STATUS COA:',
            error
        );

        Swal.fire(
            'Gagal',
            error.message,
            'error'
        );

    }

}


/* ============================================================
   TUTUP FORM
============================================================ */

function tutupFormCOA() {

    sembunyikanFormCOA();

    resetFormCOA();

}


/* ============================================================
   EVENT LISTENER
============================================================ */

function initEventMasterCOA() {

    // TAMBAH ROOT
    if (btnTambahCoaRoot) {

        btnTambahCoaRoot.addEventListener(
            'click',
            bukaFormTambahRootCOA
        );

        btnTambahCoaRoot.style.display = COA_CAN_ADD
            ? ''
            : 'none';

    }

    // SEARCH
    if (searchCoa) {

        searchCoa.addEventListener(
            'input',
            filterMasterCOA
        );

    }

    // CLEAR SEARCH
    if (btnClearSearchCoa) {

        btnClearSearchCoa.addEventListener(
            'click',
            resetFilterCOA
        );

    }

    // FILTER STATUS
    if (filterStatusCoa) {

        filterStatusCoa.addEventListener(
            'change',
            filterMasterCOA
        );

    }

    // RELOAD
    if (btnReloadCoa) {

        btnReloadCoa.addEventListener(
            'click',
            loadMasterCOA
        );

    }

    // CLOSE FORM
    if (btnCloseCoaForm) {

        btnCloseCoaForm.addEventListener(
            'click',
            tutupFormCOA
        );

    }

    // BATAL
    if (btnBatalCoa) {

        btnBatalCoa.addEventListener(
            'click',
            tutupFormCOA
        );

    }

    // SUBMIT FORM
    if (formCoa) {

        formCoa.addEventListener(
            'submit',
            simpanCOA
        );

    }

}


/* ============================================================
   INIT MASTER COA
============================================================ */

document.addEventListener(
    'DOMContentLoaded',
    function () {

        initEventMasterCOA();

        sembunyikanFormCOA();

        if (COA_CAN_VIEW) {
            loadMasterCOA();
        } else {
            tampilkanErrorCOA(
                'Anda tidak memiliki hak akses untuk melihat Master COA.'
            );
        }

    }
);
