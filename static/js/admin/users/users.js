
/* ============================================================
   DSMARTHEALTH - USER MANAGEMENT & ROLE ACCESS
   API: /api/admin/users
============================================================ */

const USERS_API = "/api/admin/users";

let ROLE_DATA = [];
let MODULE_DATA = [];
let CLINIC_DATA = [];

let SELECTED_ROLE_ID = null;

let ROLE_ACCESS = {
    modul_ids: [],
    menu_access: [],
    ruangan_ids: []
};

// Menyimpan seluruh menu dari semua modul
let ALL_MENU_DATA = [];

// Menyimpan menu yang sudah dimuat
let MENU_LOADED = false;


/* ============================================================
   HELPER API
============================================================ */

async function apiRequest(url, options = {}) {

    const response = await fetch(url, {
        credentials: "same-origin",
        ...options,
        headers: {
            ...(options.body instanceof FormData
                ? {}
                : { "Content-Type": "application/json" }),
            ...options.headers
        }
    });

    let result;

    try {
        result = await response.json();
    } catch {
        throw new Error("Response server bukan JSON yang valid");
    }

    if (!response.ok || result.success === false) {
        throw new Error(
            result.message || `HTTP Error ${response.status}`
        );
    }

    return result;
}


function showMessage(message, type = "success") {

    if (type === "error") {
        alert("Gagal: " + message);
    } else {
        alert(message);
    }
}


function getElement(id) {
    return document.getElementById(id);
}


function getCheckedValues(containerId, selector, attribute) {

    const container = getElement(containerId);

    if (!container) return [];

    return [...container.querySelectorAll(selector + ":checked")]
        .map(el => Number(el.dataset[attribute]))
        .filter(id => Number.isInteger(id) && id > 0);
}


/* ============================================================
   TAB
============================================================ */

function activateUserTab() {
    getElement("tabUser").checked = true;
}

function activateRoleTab() {
    getElement("tabRole").checked = true;
}


/* ============================================================
   MANAJEMEN USER - MODAL
============================================================ */

function openAddUser() {
    const modal = getElement("modalAdd");

    if (modal) modal.style.display = "flex";
}

function closeAddUser() {
    const modal = getElement("modalAdd");

    if (modal) modal.style.display = "none";
}

function closeEditUser() {
    const modal = getElement("modalEdit");

    if (modal) modal.style.display = "none";
}


/* ============================================================
   MANAJEMEN USER - OPEN EDIT
============================================================ */

async function openEditUser(id) {

    try {

        const response = await fetch(`/admin/users/get/${id}`, {
            credentials: "same-origin"
        });

        const data = await response.json();

        if (!response.ok || data.success === false) {
            throw new Error(data.message || "Gagal mengambil data user");
        }

        getElement("edit_id").value = data.users_id;
        getElement("edit_username").value = data.username;
        getElement("edit_pegawai_id").value = data.pegawai_id;
        getElement("edit_role_id").value = data.role_id;
        getElement("edit_status").value = data.status ? "true" : "false";
        getElement("edit_password").value = "";

        getElement("modalEdit").style.display = "flex";

    } catch (error) {

        showMessage(error.message, "error");

    }
}


/* ============================================================
   MANAJEMEN USER - TAMBAH
============================================================ */

getElement("formAddUser")?.addEventListener("submit", async function(e) {

    e.preventDefault();

    const form = this;
    const fd = new FormData(form);

    // Konfirmasi
    const confirm = await Swal.fire({
        icon: "question",
        title: "Tambah User?",
        text: "Pastikan data user yang dimasukkan sudah benar.",
        showCancelButton: true,
        confirmButtonText: "Ya, Simpan",
        cancelButtonText: "Batal",
        reverseButtons: true,
        confirmButtonColor: "#0EA5E9",
        cancelButtonColor: "#64748b"
    });

    if (!confirm.isConfirmed) return;

    try {

        // Loading
        Swal.fire({
            title: "Menyimpan User",
            text: "Mohon tunggu...",
            allowOutsideClick: false,
            allowEscapeKey: false,
            showConfirmButton: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });

        const response = await fetch("/admin/users/add", {
            method: "POST",
            body: fd,
            credentials: "same-origin"
        });

        const result = await response.json();

        if (!response.ok || result.success === false) {
            throw new Error(
                result.message || "Gagal menambahkan user"
            );
        }

        // Sukses
        await Swal.fire({
            icon: "success",
            title: "Berhasil!",
            text: result.message || "User berhasil ditambahkan.",
            confirmButtonText: "OK",
            confirmButtonColor: "#0EA5E9"
        });

        location.reload();

    } catch (error) {

        Swal.fire({
            icon: "error",
            title: "Gagal Menambahkan User",
            text: error.message,
            confirmButtonText: "Tutup",
            confirmButtonColor: "#ef4444"
        });

    }

});



/* ============================================================
   MANAJEMEN USER - EDIT
============================================================ */

getElement("formEditUser")?.addEventListener("submit", async function(e) {

    e.preventDefault();

    const fd = new FormData(this);

    try {

        const response = await fetch("/admin/users/edit", {
            method: "POST",
            body: fd,
            credentials: "same-origin"
        });

        const result = await response.json();

        if (!response.ok || result.success === false) {
            throw new Error(result.message || "Gagal memperbarui user");
        }

        showMessage(result.message || "User berhasil diperbarui");

        location.reload();

    } catch (error) {

        showMessage(error.message, "error");

    }

});


/* ============================================================
   MANAJEMEN USER - DELETE
============================================================ */

async function deleteUser(id) {

    // Konfirmasi hapus
    const confirm = await Swal.fire({
        icon: "warning",
        title: "Hapus User?",
        text: "User yang dihapus tidak dapat digunakan untuk login kembali.",
        showCancelButton: true,
        confirmButtonText: "Ya, Hapus",
        cancelButtonText: "Batal",
        reverseButtons: true,
        confirmButtonColor: "#ef4444",
        cancelButtonColor: "#64748b"
    });

    if (!confirm.isConfirmed) return;

    try {

        // Loading
        Swal.fire({
            title: "Menghapus User",
            text: "Mohon tunggu...",
            allowOutsideClick: false,
            allowEscapeKey: false,
            showConfirmButton: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });

        const response = await fetch(`/admin/users/delete/${id}`, {
            method: "POST",
            credentials: "same-origin"
        });

        const result = await response.json();

        if (!response.ok || result.success === false) {
            throw new Error(
                result.message || "Gagal menghapus user"
            );
        }

        // Hapus baris tabel
        const row = getElement(`row-${id}`);

        if (row) {
            row.remove();
        }

        // Notifikasi sukses
        await Swal.fire({
            icon: "success",
            title: "Berhasil!",
            text: result.message || "User berhasil dihapus.",
            confirmButtonText: "OK",
            confirmButtonColor: "#0EA5E9"
        });

    } catch (error) {

        Swal.fire({
            icon: "error",
            title: "Gagal Menghapus User",
            text: error.message,
            confirmButtonText: "Tutup",
            confirmButtonColor: "#ef4444"
        });

    }

}



/* ============================================================
   MANAJEMEN USER - FILTER
============================================================ */

function filterUser() {

    const usernameInput = getElement("searchUsername");
    const namaInput = getElement("searchNama");

    if (!usernameInput || !namaInput) return;

    const username = usernameInput.value.toLowerCase();
    const nama = namaInput.value.toLowerCase();

    document.querySelectorAll("#userTableBody tr").forEach(row => {

        const user = row.cells[0]?.innerText.toLowerCase() || "";
        const pegawai = row.cells[1]?.innerText.toLowerCase() || "";

        row.style.display =
            user.includes(username) && pegawai.includes(nama)
                ? ""
                : "none";

    });

}


/* ============================================================
   ROLE - LOAD LIST
============================================================ */

async function loadRoles(selectedId = null) {

    try {

        const result = await apiRequest(`${USERS_API}/roles/list`);

        ROLE_DATA = result.data || [];

        renderRoleList();

        updateRoleCount();

        if (ROLE_DATA.length === 0) {

            SELECTED_ROLE_ID = null;

            clearRoleDetail();

            return;
        }

        const targetId = selectedId || SELECTED_ROLE_ID;

        const selectedRole = ROLE_DATA.find(
            role => Number(role.role_id) === Number(targetId)
        );

        const activeRole = selectedRole || ROLE_DATA[0];

        await selectRole(activeRole.role_id);

    } catch (error) {

        console.error("Load roles:", error);

        showMessage(error.message, "error");

    }

}


/* ============================================================
   ROLE - RENDER LIST
============================================================ */

function renderRoleList() {

    const container = getElement("roleList");

    if (!container) return;

    container.innerHTML = "";

    if (ROLE_DATA.length === 0) {

        container.innerHTML = `
            <div class="role-empty">
                Belum ada data role.
            </div>
        `;

        return;
    }

    ROLE_DATA.forEach(role => {

        const item = document.createElement("div");

        item.className =
            "role-item" +
            (Number(role.role_id) === Number(SELECTED_ROLE_ID)
                ? " active"
                : "");

        item.id = `role-item-${role.role_id}`;

        item.dataset.roleId = role.role_id;
        item.dataset.roleName = role.role_nama;

        const avatar = document.createElement("div");

        avatar.className = "role-avatar";
        avatar.textContent = (role.role_nama || "R").charAt(0).toUpperCase();

        const info = document.createElement("div");

        info.className = "role-info";

        const name = document.createElement("strong");
        name.textContent = role.role_nama;

        const description = document.createElement("small");
        description.textContent = "Role Pengguna";

        info.append(name, description);

        const actions = document.createElement("div");

        actions.className = "role-item-actions";

        const editButton = document.createElement("button");

        editButton.type = "button";
        editButton.className = "btn-role-edit";
        editButton.title = "Edit Role";
        editButton.textContent = "✎";

        editButton.addEventListener("click", function(e) {
            e.stopPropagation();
            openEditRole(role.role_id);
        });

        const deleteButton = document.createElement("button");

        deleteButton.type = "button";
        deleteButton.className = "btn-role-delete";
        deleteButton.title = "Hapus Role";
        deleteButton.textContent = "×";

        deleteButton.addEventListener("click", function(e) {
            e.stopPropagation();
            deleteRole(role.role_id);
        });

        actions.append(editButton, deleteButton);

        const status = document.createElement("span");

        status.className = "role-status";
        status.textContent = role.status ? "Aktif" : "Nonaktif";

        if (!role.status) {
            status.style.color = "#dc2626";
        }

        item.append(avatar, info, status, actions);

        item.addEventListener("click", function() {
            selectRole(role.role_id);
        });

        container.appendChild(item);

    });

    filterRole();

}


function updateRoleCount() {

    const count = getElement("roleCount");

    if (count) {
        count.textContent = `${ROLE_DATA.length} Role`;
    }

}


/* ============================================================
   ROLE - FILTER
============================================================ */

function filterRole() {

    const input = getElement("searchRole");

    if (!input) return;

    const keyword = input.value.toLowerCase();

    document.querySelectorAll(".role-item").forEach(item => {

        const name = item.dataset.roleName.toLowerCase();

        item.classList.toggle(
            "hidden",
            !name.includes(keyword)
        );

    });

}


/* ============================================================
   ROLE - CLEAR DETAIL
============================================================ */

function clearRoleDetail() {

    getElement("selectedRoleId").value = "";
    getElement("selectedRoleName").textContent = "Pilih Role";
    getElement("selectedRoleCode").textContent = "Role ID: -";

    getElement("moduleAccessGrid").innerHTML = `
        <div class="access-loading">
            Pilih role terlebih dahulu.
        </div>
    `;

    getElement("menuAccessBody").innerHTML = `
        <tr>
            <td colspan="5" class="menu-empty">
                Pilih role terlebih dahulu.
            </td>
        </tr>
    `;

    getElement("clinicAccessGrid").innerHTML = `
        <div class="access-loading">
            Pilih role terlebih dahulu.
        </div>
    `;

}


/* ============================================================
   ROLE - SELECT
============================================================ */
async function selectRole(roleId) {

    SELECTED_ROLE_ID = Number(roleId);

    const role = ROLE_DATA.find(
        r => Number(r.role_id) === SELECTED_ROLE_ID
    );

    if (!role) return;

    getElement("selectedRoleId").value = role.role_id;
    getElement("selectedRoleName").textContent = role.role_nama;
    getElement("selectedRoleCode").textContent =
        `Role ID: ${role.role_id}`;

    renderRoleList();

    try {

        // 1. Load master modul terlebih dahulu
        await loadModules();

        // 2. Load data klinik dan seluruh menu
        await Promise.all([
            loadClinics(),
            loadAllMenus()
        ]);

        // 3. Ambil mapping hak akses role dari database
        const result = await apiRequest(
            `${USERS_API}/roles/access/${roleId}`
        );

        ROLE_ACCESS = {
            modul_ids: (result.modul_ids || []).map(Number),
            menu_access: result.menu_access || [],
            ruangan_ids: (result.ruangan_ids || []).map(Number)
        };

        // 4. Render hak akses modul
        renderModuleAccess();

        // 5. Render hak akses ruangan
        renderClinicAccess();

        // 6. Isi combo box hanya dengan modul yang dicentang
        loadRoleMenus();

        // 7. Update informasi hak akses
        updateRoleSaveInfo();

    } catch (error) {

        console.error("Select role:", error);

        showMessage(error.message, "error");

    }

}


/* ============================================================
   ROLE - ADD MODAL
============================================================ */

function openAddRole() {

    getElement("formAddRole")?.reset();

    getElement("modalAddRole").style.display = "flex";

}

function closeAddRole() {

    getElement("modalAddRole").style.display = "none";

}


/* ============================================================
   ROLE - ADD
============================================================ */
getElement("formAddRole")?.addEventListener("submit", async function(e) {

    e.preventDefault();

    const formData = new FormData(this);

    const payload = {
        role_nama: formData.get("role_nama"),
        status: formData.get("status") === "true"
    };

    const confirm = await Swal.fire({
        icon: "question",
        title: "Tambah Role Baru?",
        text: `Role "${payload.role_nama}" akan ditambahkan.`,
        showCancelButton: true,
        confirmButtonText: "Ya, Tambahkan",
        cancelButtonText: "Batal",
        reverseButtons: true,
        confirmButtonColor: "#0EA5E9",
        cancelButtonColor: "#64748b"
    });

    if (!confirm.isConfirmed) return;

    try {

        Swal.fire({
            title: "Menyimpan Role",
            text: "Sedang menambahkan role baru...",
            allowOutsideClick: false,
            allowEscapeKey: false,
            showConfirmButton: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });

        const result = await apiRequest(`${USERS_API}/roles/add`, {
            method: "POST",
            body: JSON.stringify(payload)
        });

        closeAddRole();

        this.reset();

        await loadRoles(result.role_id);

        await Swal.fire({
            icon: "success",
            title: "Role Berhasil Ditambahkan!",
            text: result.message || "Role baru berhasil ditambahkan.",
            confirmButtonText: "OK",
            confirmButtonColor: "#0EA5E9"
        });

    } catch (error) {

        console.error("Tambah Role:", error);

        await Swal.fire({
            icon: "error",
            title: "Gagal Menambahkan Role",
            text: error.message || "Terjadi kesalahan saat menyimpan role.",
            confirmButtonText: "Tutup",
            confirmButtonColor: "#ef4444"
        });

    }

});

/* ============================================================
   ROLE - EDIT MODAL
============================================================ */

function openEditRole(roleId) {

    const role = ROLE_DATA.find(
        r => Number(r.role_id) === Number(roleId)
    );

    if (!role) return;

    getElement("edit_role_id_master").value = role.role_id;
    getElement("edit_role_nama").value = role.role_nama;
    getElement("edit_role_status").value =
        role.status ? "true" : "false";

    getElement("modalEditRole").style.display = "flex";

}

function closeEditRole() {

    getElement("modalEditRole").style.display = "none";

}


/* ============================================================
   ROLE - EDIT
============================================================ */

getElement("formEditRole")?.addEventListener("submit", async function(e) {

    e.preventDefault();

    const formData = new FormData(this);

    const payload = {
        role_id: Number(formData.get("role_id")),
        role_nama: formData.get("role_nama"),
        status: formData.get("status") === "true"
    };

    try {

        const result = await apiRequest(`${USERS_API}/roles/edit`, {
            method: "POST",
            body: JSON.stringify(payload)
        });

        closeEditRole();

        showMessage(result.message || "Role berhasil diperbarui");

        await loadRoles(payload.role_id);

    } catch (error) {

        showMessage(error.message, "error");

    }

});


/* ============================================================
   ROLE - DELETE
============================================================ */


async function deleteRole(roleId) {

    const role = ROLE_DATA.find(
        r => Number(r.role_id) === Number(roleId)
    );

    if (!role) return;

    // Konfirmasi hapus
    const confirm = await Swal.fire({
        icon: "warning",
        title: "Hapus Role?",
        html: `
            <div style="font-size:13px; color:#64748b;">
                Apakah kamu yakin ingin menghapus role
                <strong style="color:#084772;">
                    ${role.role_nama}
                </strong>?
                <br><br>
                Seluruh mapping hak akses role ini juga akan dihapus.
                <br>
                <strong style="color:#dc2626;">
                    Tindakan ini tidak dapat dibatalkan.
                </strong>
            </div>
        `,
        showCancelButton: true,
        confirmButtonText: "Ya, Hapus",
        cancelButtonText: "Batal",
        reverseButtons: true,
        confirmButtonColor: "#ef4444",
        cancelButtonColor: "#64748b"
    });

    if (!confirm.isConfirmed) return;

    try {

        // Loading
        Swal.fire({
            title: "Menghapus Role",
            text: "Mohon tunggu, sedang menghapus data dan mapping hak akses...",
            allowOutsideClick: false,
            allowEscapeKey: false,
            showConfirmButton: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });

        const result = await apiRequest(
            `${USERS_API}/roles/delete/${roleId}`,
            {
                method: "POST"
            }
        );

        // Reset role terpilih
        if (Number(SELECTED_ROLE_ID) === Number(roleId)) {
            SELECTED_ROLE_ID = null;

            ROLE_ACCESS = {
                modul_ids: [],
                menu_access: [],
                ruangan_ids: []
            };
        }

        // Refresh daftar role
        await loadRoles();

        // Notifikasi berhasil
        await Swal.fire({
            icon: "success",
            title: "Role Berhasil Dihapus!",
            text: result.message || "Role berhasil dihapus.",
            confirmButtonText: "OK",
            confirmButtonColor: "#0EA5E9"
        });

    } catch (error) {

        console.error("Delete role:", error);

        Swal.fire({
            icon: "error",
            title: "Gagal Menghapus Role",
            text: error.message,
            confirmButtonText: "Tutup",
            confirmButtonColor: "#ef4444"
        });

    }

}



/* ============================================================
   LOAD MASTER MODULE
============================================================ */

async function loadModules() {

    if (MODULE_DATA.length > 0) return;

    const result = await apiRequest(`${USERS_API}/modules`);

    MODULE_DATA = result.data || [];

    const count = getElement("moduleCount");

    if (count) {
        count.textContent = `${MODULE_DATA.length} Modul`;
    }

}


/* ============================================================
   RENDER MODULE ACCESS
============================================================ */
function renderModuleAccess() {

    const container = getElement("moduleAccessGrid");

    if (!container) return;

    container.innerHTML = "";

    MODULE_DATA.forEach(module => {

        const label = document.createElement("label");

        label.className = "module-access-item";

        const checkbox = document.createElement("input");

        checkbox.type = "checkbox";
        checkbox.dataset.moduleId = module.modul_id;

        checkbox.checked = ROLE_ACCESS.modul_ids.includes(
            Number(module.modul_id)
        );

        const span = document.createElement("span");

        span.textContent = module.modul_nama;

        checkbox.addEventListener("change", function() {

            const id = Number(module.modul_id);

            if (this.checked) {

                if (!ROLE_ACCESS.modul_ids.includes(id)) {
                    ROLE_ACCESS.modul_ids.push(id);
                }

            } else {

                ROLE_ACCESS.modul_ids =
                    ROLE_ACCESS.modul_ids.filter(x => Number(x) !== id);

            }

            // Update combo box langsung dari data di memori
            loadRoleMenus();

            updateModuleCount();

            updateRoleSaveInfo();

        });

        label.append(checkbox, span);

        container.appendChild(label);

    });

    updateModuleCount();

}

function updateModuleCount() {

    const count = getElement("moduleCount");

    if (!count) return;

    const total = MODULE_DATA.length;
    const selected = ROLE_ACCESS.modul_ids.length;

    count.textContent = `${selected}/${total} Modul`;

}


/* ============================================================
   MODULE FILTER
============================================================ */

function filterModule() {

    const input = getElement("searchModule");

    if (!input) return;

    const keyword = input.value.toLowerCase();

    document.querySelectorAll(".module-access-item").forEach(item => {

        const name = item.innerText.toLowerCase();

        item.style.display =
            name.includes(keyword) ? "" : "none";

    });

}


/* ============================================================
   MODULE SELECT ALL
============================================================ */

function toggleAllModules(checked) {

    const checkboxes = document.querySelectorAll(
        "#moduleAccessGrid input[type='checkbox']"
    );

    ROLE_ACCESS.modul_ids = [];

    checkboxes.forEach(checkbox => {

        checkbox.checked = checked;

        if (checked) {
            ROLE_ACCESS.modul_ids.push(
                Number(checkbox.dataset.moduleId)
            );
        }

    });

    // Perbarui combo box tanpa membaca database
    loadRoleMenus();

    updateModuleCount();

    updateRoleSaveInfo();

}


/* ============================================================
   LOAD ALL MENU DARI SEMUA MODUL
============================================================ */
async function loadAllMenus() {

    if (MENU_LOADED && ALL_MENU_DATA.length > 0) {
        return;
    }

    // Pastikan master modul sudah tersedia
    await loadModules();

    ALL_MENU_DATA = [];

    for (const module of MODULE_DATA) {

        const result = await apiRequest(
            `${USERS_API}/menus/${module.modul_id}`
        );

        const menus = result.data || [];

        menus.forEach(menu => {

            ALL_MENU_DATA.push({
                ...menu,
                modul_id: Number(menu.modul_id || module.modul_id)
            });

        });

    }

    MENU_LOADED = true;

    console.log("TOTAL MODUL:", MODULE_DATA.length);
    console.log("TOTAL MENU:", ALL_MENU_DATA.length);
    console.table(ALL_MENU_DATA);

}


/* ============================================================
   MODULE FILTER DROPDOWN
============================================================ */

function populateModuleFilter() {

    const select = getElement("filterMenuModule");

    if (!select) return;

    const previousValue = select.value;

    select.innerHTML = `<option value="">Pilih Modul</option>`;

    MODULE_DATA.forEach(module => {

        const option = document.createElement("option");

        option.value = module.modul_id;
        option.textContent = module.modul_nama;

        select.appendChild(option);

    });

    select.value = previousValue;

}


/* ============================================================
   MENU ACCESS - GET PERMISSION
============================================================ */

function getMenuPermission(menuId) {

    return ROLE_ACCESS.menu_access.find(
        item => Number(item.menu_id) === Number(menuId)
    );

}

function ensureMenuPermission(menuId) {

    let permission = getMenuPermission(menuId);

    if (!permission) {

        permission = {
            menu_id: Number(menuId),

            // Permission CRUD
            can_view: false,
            can_add: false,
            can_edit: false,
            can_delete: false,

            // Permission khusus Bank Darah
            can_plan: false,
            can_verify: false,
            can_crossmatch: false,
            can_distribute: false,
            can_receive: false
        };

        ROLE_ACCESS.menu_access.push(permission);

    } else {

        // Pastikan permission baru tersedia
        permission.can_plan = Boolean(permission.can_plan);
        permission.can_verify = Boolean(permission.can_verify);
        permission.can_crossmatch = Boolean(permission.can_crossmatch);
        permission.can_distribute = Boolean(permission.can_distribute);
        permission.can_receive = Boolean(permission.can_receive);

    }

    return permission;

}
function renderMenuAccessHeader(isBankDarah) {

    const thead = document.getElementById("menuAccessHead");

    if (!thead) return;

    // Permission CRUD
    const columns = [
        { field: "can_view", label: "Lihat", id: "View" },
        { field: "can_add", label: "Tambah", id: "Add" },
        { field: "can_edit", label: "Edit", id: "Edit" },
        { field: "can_delete", label: "Hapus", id: "Delete" }
    ];

    // Permission khusus Bank Darah
    if (isBankDarah) {

        columns.push(
            { field: "can_plan", label: "Perencanaan", id: "Plan" },
            { field: "can_verify", label: "Verifikasi", id: "Verify" },
            { field: "can_crossmatch", label: "Crossmatch", id: "Crossmatch" },
            { field: "can_distribute", label: "Distribusi", id: "Distribute" },
            { field: "can_receive", label: "Penerimaan", id: "Receive" }
        );

    }

    thead.innerHTML = `
        <tr>
            <th>Nama Menu</th>

            ${columns.map(col => `
                <th>
                    <label>
                        <input
                            type="checkbox"
                            id="checkAll${col.id}"
                            data-header-permission="${col.field}"
                            onchange="toggleAllMenuPermission(
                                '${col.field}',
                                this.checked
                            )"
                        >
                        ${col.label}
                    </label>
                </th>
            `).join("")}

        </tr>
    `;

}
/* ============================================================
   MENU ACCESS - RENDER
============================================================ */

function renderRoleMenus() {

    const tbody = getElement("menuAccessBody");

    if (!tbody) return;

    const selectedModule = getElement("filterMenuModule");

    const selectedModuleId = Number(
        selectedModule?.value || 0
    );

    // Deteksi nama modul yang dipilih
    const selectedModuleName = (
        selectedModule?.selectedOptions?.[0]?.textContent || ""
    ).trim().toUpperCase();

    const isBankDarah = selectedModuleName === "BANK DARAH";

    // Jumlah kolom termasuk Nama Menu
    const totalColumns = isBankDarah ? 10 : 5;

    // Render header sesuai modul
    renderMenuAccessHeader(isBankDarah);

    tbody.innerHTML = "";

    // Jika belum ada modul yang dipilih
    if (!selectedModuleId) {

        tbody.innerHTML = `
            <tr>
                <td colspan="5" class="menu-empty">
                    Pilih modul untuk melihat daftar menu.
                </td>
            </tr>
        `;

        updateMenuHeaderCheckboxes();

        return;
    }

    // Modul harus memiliki akses
    if (!ROLE_ACCESS.modul_ids.includes(selectedModuleId)) {

        tbody.innerHTML = `
            <tr>
                <td colspan="${totalColumns}" class="menu-empty">
                    Modul ini belum diberikan akses.
                    Silakan aktifkan akses modul terlebih dahulu.
                </td>
            </tr>
        `;

        updateMenuHeaderCheckboxes();

        return;
    }

    const menus = ALL_MENU_DATA.filter(
        menu => Number(menu.modul_id) === selectedModuleId
    );

    if (menus.length === 0) {

        tbody.innerHTML = `
            <tr>
                <td colspan="${totalColumns}" class="menu-empty">
                    Tidak ada menu pada modul ini.
                </td>
            </tr>
        `;

        updateMenuHeaderCheckboxes();

        return;
    }

    // Permission CRUD
    const permissionFields = [
        "can_view",
        "can_add",
        "can_edit",
        "can_delete"
    ];

    // Permission tambahan khusus Bank Darah
    if (isBankDarah) {

        permissionFields.push(
            "can_plan",
            "can_verify",
            "can_crossmatch",
            "can_distribute",
            "can_receive"
        );

    }

    menus.forEach(menu => {

        const permission = ensureMenuPermission(menu.menu_id);

        const tr = document.createElement("tr");

        tr.dataset.menuId = menu.menu_id;

        const nameCell = document.createElement("td");

        nameCell.textContent = menu.menu_nama;

        tr.appendChild(nameCell);

        permissionFields.forEach(field => {

            const td = document.createElement("td");

            const checkbox = document.createElement("input");

            checkbox.type = "checkbox";

            checkbox.checked = Boolean(permission[field]);

            checkbox.dataset.menuId = menu.menu_id;
            checkbox.dataset.permission = field;

            checkbox.addEventListener("change", function() {

                permission[field] = this.checked;

                updateMenuHeaderCheckboxes();

                updateRoleSaveInfo();

            });

            td.appendChild(checkbox);

            tr.appendChild(td);

        });

        tbody.appendChild(tr);

    });

    filterRoleMenu();

    updateMenuHeaderCheckboxes();

}


/* ============================================================
   MENU ACCESS - FILTER
============================================================ */


function loadRoleMenus() {

    const select = getElement("filterMenuModule");

    if (!select) return;

    // Simpan pilihan modul sebelumnya
    const previousValue = Number(select.value || 0);

    // Ambil hanya modul yang diberikan akses
    const allowedModules = MODULE_DATA.filter(module =>
        ROLE_ACCESS.modul_ids.includes(Number(module.modul_id))
    );

    // Kosongkan combo box
    select.innerHTML = "";

    // Placeholder
    const placeholder = document.createElement("option");
    placeholder.value = "0";
    placeholder.textContent = allowedModules.length
        ? "Pilih Modul"
        : "Belum ada modul yang diberikan akses";

    select.appendChild(placeholder);

    // Isi combo box berdasarkan hak akses modul
    allowedModules.forEach(module => {

        const option = document.createElement("option");

        option.value = module.modul_id;
        option.textContent = module.modul_nama;

        select.appendChild(option);

    });

    // Pertahankan pilihan sebelumnya jika masih memiliki akses
    const stillAllowed = allowedModules.some(
        module => Number(module.modul_id) === previousValue
    );

    if (stillAllowed) {
        select.value = String(previousValue);
    } else if (allowedModules.length > 0) {
        select.value = String(allowedModules[0].modul_id);
    } else {
        select.value = "0";
    }

    // Render daftar menu
    renderRoleMenus();

}


function filterRoleMenu() {

    const input = getElement("searchMenu");

    if (!input) return;

    const keyword = input.value.toLowerCase();

    document.querySelectorAll("#menuAccessBody tr").forEach(row => {

        const menuName = row.cells[0]?.innerText.toLowerCase() || "";

        row.style.display =
            menuName.includes(keyword) ? "" : "none";

    });

}


/* ============================================================
   MENU ACCESS - SELECT ALL CRUD
============================================================ */

function toggleAllMenuPermission(field, checked) {

    const checkboxes = document.querySelectorAll(
        `#menuAccessBody input[data-permission="${field}"]`
    );

    checkboxes.forEach(checkbox => {

        checkbox.checked = checked;

        const menuId = Number(checkbox.dataset.menuId);

        const permission = ensureMenuPermission(menuId);

        permission[field] = checked;

    });

    updateMenuHeaderCheckboxes();

    updateRoleSaveInfo();

}


/* ============================================================
   MENU ACCESS - UPDATE HEADER CHECKBOX
============================================================ */

function updateMenuHeaderCheckboxes() {

    const fields = [
        "can_view",
        "can_add",
        "can_edit",
        "can_delete",
        "can_plan",
        "can_verify",
        "can_crossmatch",
        "can_distribute",
        "can_receive"
    ];

    fields.forEach(field => {

        const permissionName = field.replace("can_", "");

        const headerId = "checkAll" +
            permissionName.charAt(0).toUpperCase() +
            permissionName.slice(1);

        const header = getElement(headerId);

        if (!header) return;

        const checkboxes = [
            ...document.querySelectorAll(
                `#menuAccessBody input[data-permission="${field}"]`
            )
        ];

        header.checked =
            checkboxes.length > 0 &&
            checkboxes.every(cb => cb.checked);

        header.indeterminate =
            checkboxes.some(cb => cb.checked) &&
            !checkboxes.every(cb => cb.checked);

    });

}


/* ============================================================
   LOAD MASTER KLINIK
============================================================ */

async function loadClinics() {

    if (CLINIC_DATA.length > 0) return;

    const result = await apiRequest(`${USERS_API}/clinics`);

    CLINIC_DATA = result.data || [];

    const count = getElement("clinicCount");

    if (count) {
        count.textContent = `${CLINIC_DATA.length} Ruangan`;
    }

}


/* ============================================================
   CLINIC ACCESS - RENDER
============================================================ */

function renderClinicAccess() {

    const container = getElement("clinicAccessGrid");

    if (!container) return;

    container.innerHTML = "";

    CLINIC_DATA.forEach(clinic => {

        const label = document.createElement("label");

        label.className = "clinic-access-item";

        const checkbox = document.createElement("input");

        checkbox.type = "checkbox";

        checkbox.dataset.clinicId = clinic.ruangan_id;

        checkbox.checked = ROLE_ACCESS.ruangan_ids.includes(
            Number(clinic.ruangan_id)
        );

        const span = document.createElement("span");

        span.textContent = clinic.ruangan_nama;

        checkbox.addEventListener("change", function() {

            const id = Number(clinic.ruangan_id);

            if (this.checked) {

                if (!ROLE_ACCESS.ruangan_ids.includes(id)) {
                    ROLE_ACCESS.ruangan_ids.push(id);
                }

            } else {

                ROLE_ACCESS.ruangan_ids =
                    ROLE_ACCESS.ruangan_ids.filter(x => x !== id);

            }

            updateClinicCount();

            updateRoleSaveInfo();

        });

        label.append(checkbox, span);

        container.appendChild(label);

    });

    updateClinicCount();

}


/* ============================================================
   CLINIC ACCESS - FILTER
============================================================ */

function filterClinic() {

    const input = getElement("searchClinic");

    if (!input) return;

    const keyword = input.value.toLowerCase();

    document.querySelectorAll(".clinic-access-item").forEach(item => {

        item.style.display =
            item.innerText.toLowerCase().includes(keyword)
                ? ""
                : "none";

    });

}


/* ============================================================
   CLINIC ACCESS - SELECT ALL
============================================================ */

function toggleAllClinics(checked) {

    ROLE_ACCESS.ruangan_ids = [];

    document.querySelectorAll(
        "#clinicAccessGrid input[type='checkbox']"
    ).forEach(checkbox => {

        checkbox.checked = checked;

        if (checked) {

            ROLE_ACCESS.ruangan_ids.push(
                Number(checkbox.dataset.clinicId)
            );

        }

    });

    updateClinicCount();

    updateRoleSaveInfo();

}


/* ============================================================
   UPDATE CLINIC COUNT
============================================================ */

function updateClinicCount() {

    const count = getElement("clinicCount");

    if (!count) return;

    count.textContent =
        `${ROLE_ACCESS.ruangan_ids.length}/${CLINIC_DATA.length} Ruangan`;

}


/* ============================================================
   UPDATE SAVE INFO
============================================================ */
function updateRoleSaveInfo(showToast = false) {

    const info = getElement("roleSaveInfo");

    const message =
        `${ROLE_ACCESS.modul_ids.length} modul dipilih | ` +
        `${ROLE_ACCESS.ruangan_ids.length} ruangan dipilih | ` +
        `Hak akses siap disimpan`;

    if (info) {
        info.textContent = message;
    }

    // Toast hanya muncul jika diminta
    if (showToast && typeof Swal !== "undefined") {

        Swal.fire({
            toast: true,
            position: "top-end",
            icon: "info",
            title: "Ringkasan Hak Akses",
            text: message,
            showConfirmButton: false,
            timer: 2500,
            timerProgressBar: true
        });

    }

}


/* ============================================================
   SIMPAN HAK AKSES ROLE
============================================================ */

async function saveRoleAccess() {

    if (!SELECTED_ROLE_ID) {
        Swal.fire({
            icon: "warning",
            title: "Perhatian",
            text: "Silakan pilih role terlebih dahulu"
        });
        return;
    }

    const confirm = await Swal.fire({
        icon: "question",
        title: "Simpan Hak Akses?",
        text: "Seluruh perubahan hak akses role ini akan disimpan.",
        showCancelButton: true,
        confirmButtonText: "Ya, Simpan",
        cancelButtonText: "Batal",
        reverseButtons: true,
        confirmButtonColor: "#0EA5E9",
        cancelButtonColor: "#64748b"
    });

    if (!confirm.isConfirmed) return;

    const button = document.querySelector(".btn-save-role");
    const originalText = button?.innerHTML;

    try {

        if (button) {
            button.disabled = true;
            button.innerHTML = "Menyimpan...";
        }

        Swal.fire({
            title: "Menyimpan Hak Akses",
            text: "Mohon tunggu, sedang memproses data...",
            allowOutsideClick: false,
            allowEscapeKey: false,
            showConfirmButton: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });

        // Pastikan seluruh master tersedia
        await loadModules();
        await loadAllMenus();

        // Siapkan seluruh hak akses menu
        const completeMenuAccess = ALL_MENU_DATA
            .filter(menu =>
                ROLE_ACCESS.modul_ids.includes(
                    Number(menu.modul_id)
                )
            )
            .map(menu => {

                const permission = ensureMenuPermission(
                    menu.menu_id
                );

                return {
                    menu_id: Number(menu.menu_id),

                    // Hak akses umum
                    can_view: Boolean(permission.can_view),
                    can_add: Boolean(permission.can_add),
                    can_edit: Boolean(permission.can_edit),
                    can_delete: Boolean(permission.can_delete),

                    // Hak akses khusus Bank Darah
                    can_plan: Boolean(permission.can_plan),
                    can_verify: Boolean(permission.can_verify),
                    can_crossmatch: Boolean(permission.can_crossmatch),
                    can_distribute: Boolean(permission.can_distribute),
                    can_receive: Boolean(permission.can_receive)
                };

            })
            .filter(item =>
                item.can_view ||
                item.can_add ||
                item.can_edit ||
                item.can_delete ||
                item.can_plan ||
                item.can_verify ||
                item.can_crossmatch ||
                item.can_distribute ||
                item.can_receive
            );

        // Payload
        const payload = {
            role_id: Number(SELECTED_ROLE_ID),

            modul_ids: [...new Set(
                ROLE_ACCESS.modul_ids.map(Number)
            )],

            menu_access: completeMenuAccess,

            ruangan_ids: [...new Set(
                ROLE_ACCESS.ruangan_ids.map(Number)
            )]
        };

        console.log("PAYLOAD ROLE ACCESS:", payload);

        // Kirim ke API
        const result = await apiRequest(
            `${USERS_API}/roles/access/save`,
            {
                method: "POST",
                body: JSON.stringify(payload)
            }
        );

        Swal.close();

        await Swal.fire({
            icon: "success",
            title: "Berhasil!",
            text: result.message || "Hak akses berhasil disimpan.",
            confirmButtonText: "OK",
            confirmButtonColor: "#0EA5E9"
        });

        // Refresh mapping dari database
        await selectRole(SELECTED_ROLE_ID);

    } catch (error) {

        console.error("Save role access:", error);

        Swal.close();

        Swal.fire({
            icon: "error",
            title: "Gagal Menyimpan",
            text: error.message || "Terjadi kesalahan saat menyimpan hak akses.",
            confirmButtonText: "Tutup",
            confirmButtonColor: "#ef4444"
        });

    } finally {

        if (button) {
            button.disabled = false;
            button.innerHTML = originalText;
        }

    }

}


/* ============================================================
   INITIALIZATION
============================================================ */

document.addEventListener("DOMContentLoaded", async function() {

    console.log("DSmartHealth User Management initialized");

    try {

        /*
         * Muat daftar role dari PostgreSQL.
         * Setelah role ditemukan, selectRole akan memuat
         * master modul, menu, klinik dan mapping role.
         */
        await loadRoles();

    } catch (error) {

        console.error("Initialization error:", error);

        showMessage(
            "Gagal memuat data awal: " + error.message,
            "error"
        );

    }

});



/* ============================================================
   MASTER MODUL & MASTER MENU
   CRUD API: /api/admin/users
   Tidak menghapus fungsi User Management dan Role Access
============================================================ */

let MASTER_MODUL_DATA = [];
let MASTER_MENU_DATA = [];


/* ============================================================
   HELPER SWEETALERT
============================================================ */

async function masterConfirm(title, text, confirmText = "Ya, Lanjutkan") {

    const result = await Swal.fire({
        icon: "question",
        title,
        text,
        showCancelButton: true,
        confirmButtonText: confirmText,
        cancelButtonText: "Batal",
        reverseButtons: true,
        confirmButtonColor: "#0EA5E9",
        cancelButtonColor: "#64748b"
    });

    return result.isConfirmed;
}


function masterLoading(title, text = "Mohon tunggu...") {

    Swal.fire({
        title,
        text,
        allowOutsideClick: false,
        allowEscapeKey: false,
        showConfirmButton: false,
        didOpen: () => Swal.showLoading()
    });

}


async function masterSuccess(message) {

    await Swal.fire({
        icon: "success",
        title: "Berhasil!",
        text: message,
        confirmButtonText: "OK",
        confirmButtonColor: "#0EA5E9"
    });

}


function masterError(error, title = "Terjadi Kesalahan") {

    console.error(title, error);

    Swal.fire({
        icon: "error",
        title,
        text: error.message || "Terjadi kesalahan pada server.",
        confirmButtonText: "Tutup",
        confirmButtonColor: "#ef4444"
    });

}


/* ============================================================
   MASTER MODUL - LOAD DATA
============================================================ */

async function loadMasterModuls() {

    const tbody = getElement("masterModulTableBody");

    if (tbody) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="menu-empty">
                    Memuat data modul...
                </td>
            </tr>
        `;
    }

    try {

        const result = await apiRequest(
            `${USERS_API}/modules/master`
        );

        MASTER_MODUL_DATA = result.data || [];
        await loadMasterModulGroups();

        renderMasterModuls();

        // Sinkronkan master modul untuk dropdown Role Akses
        MODULE_DATA = MASTER_MODUL_DATA.map(item => ({
            modul_id: item.modul_id,
            modul_nama: item.modul_nama,
            icon: item.icon,
            modul_group_id: item.modul_group_id
        }));

        const moduleCount = getElement("moduleCount");

        if (moduleCount) {
            moduleCount.textContent = `${MODULE_DATA.length} Modul`;
        }

        populateModuleFilter();

        // Dropdown modul pada form Master Menu
        populateMasterMenuModuleFilter();

    } catch (error) {

        if (tbody) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="6" class="menu-empty">
                        Gagal memuat data modul.
                    </td>
                </tr>
            `;
        }

        masterError(error, "Gagal Memuat Modul");

    }

}


/* ============================================================
   MASTER MODUL - RENDER
============================================================ */


function renderMasterModuls() {

    const tbody = getElement("masterModulTableBody");

    if (!tbody) return;

    const table = tbody.closest("table");

    if (table) {
        const thead = table.querySelector("thead");

        if (thead) {
            thead.innerHTML = `
                <tr>
                    <th width="70">ID</th>
                    <th>Nama Modul</th>
                    <th>Gambar</th>
                    <th>Modul Group</th>
                    <th width="120">Aksi</th>
                </tr>
            `;
        }
    }

    tbody.innerHTML = "";

    if (!MASTER_MODUL_DATA.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="5" class="menu-empty">
                    Belum ada data modul.
                </td>
            </tr>
        `;
        return;
    }

    MASTER_MODUL_DATA.forEach(modul => {

        const tr = document.createElement("tr");

        tr.dataset.modulNama = modul.modul_nama || "";

        tr.innerHTML = `
            <td>${modul.modul_id}</td>
            <td class="master-name"></td>
            <td class="master-icon"></td>
            <td class="master-group"></td>
            <td>
                <button type="button"
                        class="btn-action edit"
                        title="Edit Modul"
                        onclick="openEditModul(${modul.modul_id})">
                    ✎
                </button>

                <button type="button"
                        class="btn-action delete"
                        title="Hapus Modul"
                        onclick="deleteMasterModul(${modul.modul_id})">
                    ×
                </button>
            </td>
        `;

        // Nama modul
        tr.querySelector(".master-name").textContent =
            modul.modul_nama || "-";

        // Tampilkan gambar icon
        const iconCell = tr.querySelector(".master-icon");

        if (modul.icon) {

            const filename = modul.icon
                .split("/")
                .pop()
                .trim();

            const img = document.createElement("img");

            img.src = `/static/icons/${encodeURIComponent(filename)}`;
            img.alt = modul.modul_nama || "Icon Modul";
            img.title = modul.modul_nama || "";
            img.style.cssText = `
                width:42px;
                height:42px;
                object-fit:contain;
                display:block;
                margin:auto;
            `;

            img.onerror = function() {
                this.style.display = "none";
                iconCell.textContent = filename;
            };

            iconCell.appendChild(img);

        } else {
            iconCell.textContent = "-";
        }

        // Cari nama Modul Group berdasarkan ID
        const group = MASTER_MODUL_GROUP_DATA.find(
            item =>
                Number(item.modul_group_id) ===
                Number(modul.modul_group_id)
        );

        tr.querySelector(".master-group").textContent =
            group
                ? group.modul_group_nama
                : "-";

        tbody.appendChild(tr);

    });

    filterMasterModul();
}



/* ============================================================
   MASTER MODUL - FILTER
============================================================ */

function filterMasterModul() {

    const input = getElement("searchMasterModul");

    if (!input) return;

    const keyword = input.value.toLowerCase();

    document.querySelectorAll(
        "#masterModulTableBody tr"
    ).forEach(row => {

        const text = row.innerText.toLowerCase();

        row.style.display = text.includes(keyword) ? "" : "none";

    });

}


/* ============================================================
   MASTER MODUL - MODAL
============================================================ */

function ensureModulModal() {

    if (getElement("modalMasterModul")) return;

    const modal = document.createElement("div");

    modal.id = "modalMasterModul";
    modal.className = "modal";

    modal.innerHTML = `
        <div class="modal-box">

            <h3 id="masterModulModalTitle">Tambah Modul</h3>

            <form id="formMasterModul" class="form-grid">

                <input type="hidden" name="modul_id">

                <div class="form-row">
                    <label>Nama Modul</label>

                    <input
                        type="text"
                        name="modul_nama"
                        placeholder="Masukkan nama modul"
                        required
                    >
                </div>

                <div class="form-row">
                    <label>Icon</label>

                    <div class="menu-icon-picker-row">

                        <input
                            type="text"
                            name="icon"
                            id="masterModulIcon"
                            placeholder="Pilih icon dari folder static/icons"
                            readonly
                        >

                        <button
                            type="button"
                            class="btn-save"
                            onclick="openIconPicker('modul')"
                        >
                            <i class="fas fa-images"></i> Pilih Icon
                        </button>

                    </div>

                    <div
                        id="masterModulIconPreview"
                        class="menu-icon-preview"
                    >
                        <img
                            id="masterModulIconImage"
                            src=""
                            alt="Preview Icon"
                        >

                        <span
                            id="masterModulIconName"
                            style="font-size:12px;color:#64748b;"
                        ></span>
                    </div>
                </div>

                <div class="form-row">
                    <label>Modul Group</label>

                    <select name="modul_group_id" required>
                        <option value="">Pilih Modul Group</option>
                    </select>
                </div>

                <div class="modal-actions-full">

                    <button type="submit" class="btn-save">
                        Simpan
                    </button>

                    <button
                        type="button"
                        class="btn-cancel"
                        onclick="closeModulModal()"
                    >
                        Batal
                    </button>

                </div>

            </form>

        </div>
    `;

    document.body.appendChild(modal);

    getElement("formMasterModul").addEventListener(
        "submit",
        submitMasterModul
    );

}

async function openAddModul() {

    ensureModulModal();

    const form = getElement("formMasterModul");

    form.reset();

    const preview = getElement("masterModulIconPreview");
    const image = getElement("masterModulIconImage");
    const name = getElement("masterModulIconName");

    if (preview) preview.style.display = "none";
    if (image) image.src = "";
    if (name) name.textContent = "";

    form.elements.modul_id.value = "";

    // Load dropdown Modul Group
    await loadModulGroups();

    getElement("masterModulModalTitle").textContent =
        "Tambah Modul";

    getElement("modalMasterModul").style.display = "flex";
}

async function openEditModul(modulId) {

    const modul = MASTER_MODUL_DATA.find(
        item => Number(item.modul_id) === Number(modulId)
    );

    if (!modul) return;

    ensureModulModal();

    const form = getElement("formMasterModul");

    // Load dropdown dan pilih grup sesuai data modul
    await loadModulGroups(modul.modul_group_id);

    form.elements.modul_id.value = modul.modul_id;
    form.elements.modul_nama.value = modul.modul_nama || "";
    form.elements.icon.value = modul.icon || "";

    const preview = getElement("masterModulIconPreview");
    const image = getElement("masterModulIconImage");
    const name = getElement("masterModulIconName");

    if (modul.icon) {

        const filename = modul.icon.split("/").pop();

        image.src = `/static/icons/${encodeURIComponent(filename)}`;
        name.textContent = filename;
        preview.style.display = "flex";

    } else {

        image.src = "";
        name.textContent = "";
        preview.style.display = "none";

    }

    getElement("masterModulModalTitle").textContent =
        "Edit Modul";

    getElement("modalMasterModul").style.display = "flex";
}

function closeModulModal() {

    const modal = getElement("modalMasterModul");

    if (modal) {
        modal.style.display = "none";
    }

}


/* ============================================================
   MASTER MODUL - SIMPAN TAMBAH / EDIT
============================================================ */

async function submitMasterModul(e) {

    e.preventDefault();

    const form = e.currentTarget;

    const formData = new FormData(form);

    const modulId = formData.get("modul_id");

    const payload = {
        modul_nama: formData.get("modul_nama").trim(),
        icon: formData.get("icon").trim(),
        modul_group_id: formData.get("modul_group_id") || null
    };

    const isEdit = Boolean(modulId);

    if (!payload.modul_nama) {

        Swal.fire({
            icon: "warning",
            title: "Perhatian",
            text: "Nama modul wajib diisi."
        });

        return;
    }

    const confirmed = await masterConfirm(
        isEdit ? "Update Modul?" : "Tambah Modul?",
        isEdit
            ? "Perubahan data modul akan disimpan."
            : `Modul "${payload.modul_nama}" akan ditambahkan.`,
        isEdit ? "Ya, Update" : "Ya, Simpan"
    );

    if (!confirmed) return;

    try {

        masterLoading(
            isEdit ? "Memperbarui Modul" : "Menambahkan Modul"
        );

        const url = isEdit
            ? `${USERS_API}/modules/edit`
            : `${USERS_API}/modules/add`;

        if (isEdit) {
            payload.modul_id = Number(modulId);
        }

        const result = await apiRequest(url, {
            method: "POST",
            body: JSON.stringify(payload)
        });

        closeModulModal();

        await loadMasterModuls();

        // Refresh daftar menu agar nama modul tetap sinkron
        if (MASTER_MENU_DATA.length) {
            await loadMasterMenus();
        }

        Swal.close();

        await masterSuccess(
            result.message || "Data modul berhasil disimpan."
        );

    } catch (error) {

        Swal.close();

        masterError(error, "Gagal Menyimpan Modul");

    }

}


/* ============================================================
   MASTER MODUL - DELETE
============================================================ */

async function deleteMasterModul(modulId) {

    const modul = MASTER_MODUL_DATA.find(
        item => Number(item.modul_id) === Number(modulId)
    );

    if (!modul) return;

    const confirmed = await masterConfirm(
        "Hapus Modul?",
        `Modul "${modul.modul_nama}" akan dihapus. Pastikan modul tidak memiliki menu atau mapping role.`,
        "Ya, Hapus"
    );

    if (!confirmed) return;

    try {

        masterLoading("Menghapus Modul");

        const result = await apiRequest(
            `${USERS_API}/modules/delete/${modulId}`,
            {
                method: "POST"
            }
        );

        await loadMasterModuls();

        Swal.close();

        await masterSuccess(
            result.message || "Modul berhasil dihapus."
        );

    } catch (error) {

        Swal.close();

        masterError(error, "Gagal Menghapus Modul");

    }

}


/* ============================================================
   MASTER MENU - LOAD DATA
============================================================ */

async function loadMasterMenus() {

    const tbody = getElement("masterMenuTableBody");

    if (tbody) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="menu-empty">
                    Memuat data menu...
                </td>
            </tr>
        `;
    }

    try {

        const modulId = getElement(
            "filterMasterMenuModule"
        )?.value || "";

        const url = modulId
            ? `${USERS_API}/menus/master?modul_id=${encodeURIComponent(modulId)}`
            : `${USERS_API}/menus/master`;

        const result = await apiRequest(url);

        MASTER_MENU_DATA = result.data || [];

        renderMasterMenus();

    } catch (error) {

        if (tbody) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="7" class="menu-empty">
                        Gagal memuat data menu.
                    </td>
                </tr>
            `;
        }

        masterError(error, "Gagal Memuat Menu");

    }

}


/* ============================================================
   MASTER MENU - RENDER
============================================================ */

function renderMasterMenus() {

    const tbody = getElement("masterMenuTableBody");

    if (!tbody) return;

    // Update header tabel
    const table = tbody.closest("table");

    if (table) {
        const thead = table.querySelector("thead");

        if (thead) {
            thead.innerHTML = `
                <tr>
                    <th>No</th>
                    <th>Nama Menu</th>
                    <th>Icon</th>
                    <th>Modul</th>
                    <th>Route</th>
                    <th>Grup Menu</th>
                    <th>Urutan</th>
                    <th>Aksi</th>
                </tr>
            `;
        }
    }

    tbody.innerHTML = "";

    if (!MASTER_MENU_DATA.length) {

        tbody.innerHTML = `
            <tr>
                <td colspan="8" class="menu-empty">
                    Belum ada data menu.
                </td>
            </tr>
        `;

        return;
    }

    MASTER_MENU_DATA.forEach((menu, index) => {

        const tr = document.createElement("tr");

        tr.dataset.menuNama = menu.menu_nama || "";

        tr.innerHTML = `
            <td>${index + 1}</td>
            <td class="menu-name"></td>
            <td class="menu-icon"></td>
            <td class="menu-module"></td>
            <td class="menu-route"></td>
            <td class="menu-group"></td>
            <td>${menu.urut ?? "-"}</td>
            <td>
                <button type="button"
                        class="btn-action edit"
                        title="Edit Menu"
                        onclick="openEditMasterMenu(${menu.menu_id})">
                    ✎
                </button>

                <button type="button"
                        class="btn-action delete"
                        title="Hapus Menu"
                        onclick="deleteMasterMenu(${menu.menu_id})">
                    ×
                </button>
            </td>
        `;

        // Nama Menu
        tr.querySelector(".menu-name").textContent =
            menu.menu_nama || "-";

        // Gambar Icon Menu
        const iconCell = tr.querySelector(".menu-icon");

        if (menu.icon) {

            const filename = menu.icon.split("/").pop().trim();

            const img = document.createElement("img");

            img.src = `/static/icons/${encodeURIComponent(filename)}`;
            img.alt = menu.menu_nama || "Icon Menu";
            img.title = menu.menu_nama || "";

            img.style.cssText = `
                width: 42px;
                height: 42px;
                object-fit: contain;
                display: block;
                margin: auto;
            `;

            img.onerror = function () {
                this.style.display = "none";
                iconCell.textContent = filename;
            };

            iconCell.appendChild(img);

        } else {

            iconCell.textContent = "-";

        }

        // Modul
        tr.querySelector(".menu-module").textContent =
            menu.modul_nama || "-";

        // Route
        tr.querySelector(".menu-route").textContent =
            menu.route || "-";

        // Grup Menu
        tr.querySelector(".menu-group").textContent =
            menu.menu_group || "-";

        tbody.appendChild(tr);

    });

    filterMasterMenu();

}


/* ============================================================
   MASTER MENU - FILTER PENCARIAN
============================================================ */

function filterMasterMenu() {

    const input = getElement("searchMasterMenu");

    if (!input) return;

    const keyword = input.value.toLowerCase();

    document.querySelectorAll(
        "#masterMenuTableBody tr"
    ).forEach(row => {

        const text = row.innerText.toLowerCase();

        row.style.display = text.includes(keyword) ? "" : "none";

    });

}


/* ============================================================
   MASTER MENU - DROPDOWN MODUL
============================================================ */

function populateMasterMenuModuleFilter() {

    const select = getElement("filterMasterMenuModule");

    if (!select) return;

    const previousValue = select.value;

    select.innerHTML = `
        <option value="">Semua Modul</option>
    `;

    MASTER_MODUL_DATA.forEach(modul => {

        const option = document.createElement("option");

        option.value = modul.modul_id;
        option.textContent = modul.modul_nama;

        select.appendChild(option);

    });

    const exists = [...select.options].some(
        option => option.value === previousValue
    );

    select.value = exists ? previousValue : "";

}


/* ============================================================
   MASTER MENU - MODAL
============================================================ */

function ensureMenuModal() {

    if (getElement("modalMasterMenu")) return;

    const modal = document.createElement("div");

    modal.id = "modalMasterMenu";
    modal.className = "modal";

    modal.innerHTML = `
        <div class="modal-box">

            <h3 id="masterMenuModalTitle">Tambah Menu</h3>

            <form id="formMasterMenu" class="form-grid">

                <input type="hidden" name="menu_id">

                <div class="form-row">
                    <label>Modul Induk</label>

                    <select name="modul_id" required>
                        <option value="">Pilih Modul</option>
                    </select>
                </div>

                <div class="form-row">
                    <label>Nama Menu</label>

                    <input type="text"
                           name="menu_nama"
                           placeholder="Masukkan nama menu"
                           required>
                </div>

                <div class="form-row">
                    <label>Route</label>

                    <input type="text"
                           name="route"
                           placeholder="Contoh: admin.users">
                </div>

                <div class="form-row">
                    <label>Icon</label>

                    <div style="display:flex; gap:8px; align-items:center;">
                        <input
                            type="text"
                            name="icon"
                            id="masterMenuIcon"
                            placeholder="Pilih icon dari folder static/icons"
                            readonly
                            style="flex:1;"
                        >

                        <button
                            type="button"
                            class="btn-save"
                            onclick="openIconPicker()"
                            style="white-space:nowrap;"
                        >
                            <i class="fas fa-images"></i> Pilih Icon
                        </button>
                    </div>

                    <div id="masterMenuIconPreview"
                         style="margin-top:10px; display:none; align-items:center; gap:10px;">
                        <img
                            id="masterMenuIconImage"
                            src=""
                            style="width:45px;height:45px;object-fit:contain;border:1px solid #ddd;border-radius:8px;padding:4px;"
                        >
                        <span id="masterMenuIconName" style="font-size:12px;color:#64748b;"></span>
                    </div>
                </div>

                <div class="form-row">
                    <label>Grup Menu</label>

                    <select name="menu_group" required>
                        <option value="">Pilih Grup Menu</option>
                        <option value="TRANSAKSI">TRANSAKSI</option>
                        <option value="KONFIGURASI">KONFIGURASI</option>
                        <option value="INFORMASI">INFORMASI</option>
                        <option value="LAPORAN">LAPORAN</option>
                        <option value="MASTER">MASTER</option>
                    </select>
                </div>

                <div class="form-row">
                    <label>Urutan</label>

                    <input type="number"
                           name="urut"
                           value="0">
                </div>

                <div class="modal-actions-full">

                    <button type="submit" class="btn-save">
                        Simpan
                    </button>

                    <button type="button"
                            class="btn-cancel"
                            onclick="closeMasterMenuModal()">
                        Batal
                    </button>

                </div>

            </form>

        </div>
    `;

    document.body.appendChild(modal);

    getElement("formMasterMenu").addEventListener(
        "submit",
        submitMasterMenu
    );

    populateMenuModalModules();

}


function populateMenuModalModules(selectedId = "") {

    const select = getElement(
        "formMasterMenu"
    )?.elements.modul_id;

    if (!select) return;

    select.innerHTML = `
        <option value="">Pilih Modul</option>
    `;

    MASTER_MODUL_DATA.forEach(modul => {

        const option = document.createElement("option");

        option.value = modul.modul_id;
        option.textContent = modul.modul_nama;

        select.appendChild(option);

    });

    select.value = selectedId ? String(selectedId) : "";

}


function openAddMenu() {

    if (!MASTER_MODUL_DATA.length) {

        Swal.fire({
            icon: "warning",
            title: "Modul Belum Tersedia",
            text: "Tambahkan modul terlebih dahulu sebelum membuat menu."
        });

        return;
    }

    ensureMenuModal();

    const form = getElement("formMasterMenu");

    form.reset();

    form.elements.menu_id.value = "";

    setMenuIconPreview("");

    populateMenuModalModules();

    getElement("masterMenuModalTitle").textContent =
        "Tambah Menu";

    getElement("modalMasterMenu").style.display = "flex";

}


function openEditMasterMenu(menuId) {

    const menu = MASTER_MENU_DATA.find(
        item => Number(item.menu_id) === Number(menuId)
    );

    if (!menu) return;

    ensureMenuModal();

    const form = getElement("formMasterMenu");

    form.reset();

    form.elements.menu_id.value = menu.menu_id;
    form.elements.menu_nama.value = menu.menu_nama || "";
    form.elements.route.value = menu.route || "";
    setMenuIconPreview(menu.icon || "");
    form.elements.menu_group.value = menu.menu_group || "";
    form.elements.urut.value = menu.urut ?? 0;

    populateMenuModalModules(menu.modul_id);

    getElement("masterMenuModalTitle").textContent =
        "Edit Menu";

    getElement("modalMasterMenu").style.display = "flex";

}


function closeMasterMenuModal() {

    const modal = getElement("modalMasterMenu");

    if (modal) {
        modal.style.display = "none";
    }

}


/* ============================================================
   MASTER MENU - SIMPAN TAMBAH / EDIT
============================================================ */

async function submitMasterMenu(e) {

    e.preventDefault();

    const form = e.currentTarget;

    const formData = new FormData(form);

    const menuId = formData.get("menu_id");

    const payload = {
        modul_id: Number(formData.get("modul_id")),
        menu_nama: formData.get("menu_nama").trim(),
        route: formData.get("route").trim(),
        icon: formData.get("icon").trim(),
        menu_group: formData.get("menu_group").trim(),
        urut: formData.get("urut") || 0
    };

    const isEdit = Boolean(menuId);

    if (!payload.modul_id || !payload.menu_nama) {

        Swal.fire({
            icon: "warning",
            title: "Perhatian",
            text: "Modul dan nama menu wajib diisi."
        });

        return;
    }

    const confirmed = await masterConfirm(
        isEdit ? "Update Menu?" : "Tambah Menu?",
        isEdit
            ? "Perubahan data menu akan disimpan."
            : `Menu "${payload.menu_nama}" akan ditambahkan.`,
        isEdit ? "Ya, Update" : "Ya, Simpan"
    );

    if (!confirmed) return;

    try {

        masterLoading(
            isEdit ? "Memperbarui Menu" : "Menambahkan Menu"
        );

        const url = isEdit
            ? `${USERS_API}/menus/edit`
            : `${USERS_API}/menus/add`;

        if (isEdit) {
            payload.menu_id = Number(menuId);
        }

        const result = await apiRequest(url, {
            method: "POST",
            body: JSON.stringify(payload)
        });

        closeMasterMenuModal();

        await loadMasterMenus();

        // Refresh daftar menu Role Akses
        ALL_MENU_DATA = [];
        MENU_LOADED = false;

        Swal.close();

        await masterSuccess(
            result.message || "Data menu berhasil disimpan."
        );

    } catch (error) {

        Swal.close();

        masterError(error, "Gagal Menyimpan Menu");

    }

}


/* ============================================================
   MASTER MENU - DELETE
============================================================ */

async function deleteMasterMenu(menuId) {

    const menu = MASTER_MENU_DATA.find(
        item => Number(item.menu_id) === Number(menuId)
    );

    if (!menu) return;

    const confirmed = await masterConfirm(
        "Hapus Menu?",
        `Menu "${menu.menu_nama}" akan dihapus. Pastikan menu tidak sedang digunakan mapping role.`,
        "Ya, Hapus"
    );

    if (!confirmed) return;

    try {

        masterLoading("Menghapus Menu");

        const result = await apiRequest(
            `${USERS_API}/menus/delete/${menuId}`,
            {
                method: "POST"
            }
        );

        await loadMasterMenus();

        // Refresh cache menu Role Akses
        ALL_MENU_DATA = [];
        MENU_LOADED = false;

        Swal.close();

        await masterSuccess(
            result.message || "Menu berhasil dihapus."
        );

    } catch (error) {

        Swal.close();

        masterError(error, "Gagal Menghapus Menu");

    }

}


/* ============================================================
   MASTER MODUL & MENU - INITIALIZATION
============================================================ */

document.addEventListener("DOMContentLoaded", function() {

    // Muat master modul ketika tab Modul dibuka
    getElement("tabModul")?.addEventListener("change", function() {

        if (this.checked) {
            loadMasterModuls();
        }

    });

    // Muat master menu ketika tab Menu dibuka
    getElement("tabMenu")?.addEventListener("change", async function() {

        if (this.checked) {

            await loadMasterModuls();

            await loadMasterMenus();

        }

    });

});

/* ============================================================
   MASTER MENU - ICON PICKER
============================================================ */

let MASTER_ICON_DATA = [];
let ACTIVE_ICON_TARGET = "menu";

async function openIconPicker(target = "menu") {

    ACTIVE_ICON_TARGET = target;

    if (!document.getElementById("modalIconPicker")) {
        createIconPickerModal();
    }

    const picker = document.getElementById("modalIconPicker");

    const title = document.getElementById("iconPickerTitle");

    if (title) {
        title.textContent = target === "modul"
            ? "Pilih Icon Modul"
            : "Pilih Icon Menu";
    }

    picker.style.display = "flex";

    await loadIconPicker();
}


function createIconPickerModal() {

    if (document.getElementById("modalIconPicker")) return;

    const modal = document.createElement("div");

    modal.id = "modalIconPicker";

    modal.style.cssText = `
        display:none;
        position:fixed;
        inset:0;
        z-index:100000;
        background:rgba(15,23,42,.65);
        align-items:center;
        justify-content:center;
        padding:20px;
    `;

    modal.innerHTML = `
        <div style="
            background:white;
            width:100%;
            max-width:850px;
            max-height:85vh;
            border-radius:14px;
            display:flex;
            flex-direction:column;
            overflow:hidden;
            box-shadow:0 20px 60px rgba(0,0,0,.25);
        ">

            <div style="
                padding:18px 22px;
                border-bottom:1px solid #e5e7eb;
                display:flex;
                justify-content:space-between;
                align-items:center;
            ">
                <div>
                    <h3 id="iconPickerTitle" style="margin:0;color:#084772;">
                        Pilih Icon
                    </h3>
                    <small style="color:#64748b;">
                        Pilih icon dari folder static/icons
                    </small>
                </div>

                <button type="button"
                    onclick="closeIconPicker()"
                    style="border:0;background:none;font-size:24px;cursor:pointer;">
                    &times;
                </button>
            </div>

            <div style="padding:15px 20px;">
                <input
                    type="text"
                    id="searchIconPicker"
                    placeholder="Cari nama icon..."
                    oninput="filterIconPicker()"
                    style="width:100%;padding:11px 14px;border:1px solid #ddd;border-radius:8px;"
                >
            </div>

            <div id="iconPickerGrid" style="
                padding:0 20px 20px;
                display:grid;
                grid-template-columns:repeat(auto-fill,minmax(110px,1fr));
                gap:12px;
                overflow-y:auto;
                min-height:200px;
            ">
                <div style="grid-column:1/-1;text-align:center;padding:40px;">
                    Memuat icon...
                </div>
            </div>

        </div>
    `;

    document.body.appendChild(modal);
}


async function loadIconPicker() {

    const grid = document.getElementById("iconPickerGrid");

    grid.innerHTML = `
        <div style="grid-column:1/-1;text-align:center;padding:40px;">
            Memuat daftar icon...
        </div>
    `;

    try {

        const result = await apiRequest(
            `${USERS_API}/icons/list`
        );

        MASTER_ICON_DATA = result.data || [];

        renderIconPicker(MASTER_ICON_DATA);

    } catch (error) {

        grid.innerHTML = `
            <div style="grid-column:1/-1;text-align:center;color:#dc2626;padding:30px;">
                Gagal memuat icon: ${escapeIconText(error.message)}
            </div>
        `;

    }
}


function renderIconPicker(data) {

    const grid = document.getElementById("iconPickerGrid");

    grid.innerHTML = "";

    if (!data.length) {
        grid.innerHTML = `
            <div style="grid-column:1/-1;text-align:center;padding:40px;color:#64748b;">
                Tidak ada icon ditemukan di folder static/icons.
            </div>
        `;
        return;
    }

    data.forEach(icon => {

        const item = document.createElement("button");

        item.type = "button";

        item.style.cssText = `
            border:1px solid #e2e8f0;
            background:white;
            border-radius:10px;
            padding:12px 6px;
            cursor:pointer;
            display:flex;
            flex-direction:column;
            align-items:center;
            gap:8px;
            transition:.2s;
        `;

        const img = document.createElement("img");

        img.src = icon.url;
        img.alt = icon.name;

        img.style.cssText = `
            width:55px;
            height:55px;
            object-fit:contain;
        `;

        const name = document.createElement("span");

        name.textContent = icon.name;

        name.style.cssText = `
            font-size:11px;
            color:#475569;
            text-align:center;
            word-break:break-word;
        `;

        item.appendChild(img);
        item.appendChild(name);

        item.onmouseenter = () => {
            item.style.borderColor = "#0EA5E9";
            item.style.background = "#f0f9ff";
        };

        item.onmouseleave = () => {
            item.style.borderColor = "#e2e8f0";
            item.style.background = "white";
        };

        item.onclick = () => selectMenuIcon(icon);

        grid.appendChild(item);

    });
}


function filterIconPicker() {

    const keyword = (
        document.getElementById("searchIconPicker").value || ""
    ).toLowerCase();

    const filtered = MASTER_ICON_DATA.filter(icon =>
        icon.name.toLowerCase().includes(keyword)
    );

    renderIconPicker(filtered);
}


function selectMenuIcon(icon) {

    if (ACTIVE_ICON_TARGET === "modul") {

        const input = document.getElementById("masterModulIcon");
        const preview = document.getElementById("masterModulIconPreview");
        const image = document.getElementById("masterModulIconImage");
        const name = document.getElementById("masterModulIconName");

        if (!input) return;

        input.value = icon.value;

        image.src = icon.url;
        name.textContent = icon.name;
        preview.style.display = "flex";

    } else {

        const input = document.getElementById("masterMenuIcon");
        const preview = document.getElementById("masterMenuIconPreview");
        const image = document.getElementById("masterMenuIconImage");
        const name = document.getElementById("masterMenuIconName");

        if (!input) return;

        input.value = icon.value;

        image.src = icon.url;
        name.textContent = icon.name;
        preview.style.display = "flex";

    }

    closeIconPicker();
}


function closeIconPicker() {

    const modal = document.getElementById("modalIconPicker");

    if (modal) {
        modal.style.display = "none";
    }
}


function escapeIconText(value) {

    const div = document.createElement("div");

    div.textContent = value || "";

    return div.innerHTML;
}

function setMenuIconPreview(iconValue) {

    const input = document.getElementById("masterMenuIcon");
    const preview = document.getElementById("masterMenuIconPreview");
    const image = document.getElementById("masterMenuIconImage");
    const name = document.getElementById("masterMenuIconName");

    if (!input || !preview || !image || !name) return;

    input.value = iconValue || "";

    if (!iconValue) {
        preview.style.display = "none";
        image.src = "";
        name.textContent = "";
        return;
    }

    const filename = iconValue.split("/").pop();

    image.src = `/static/icons/${encodeURIComponent(filename)}`;
    name.textContent = filename;
    preview.style.display = "flex";
}


async function loadModulGroups(selectedId = "") {
    const form = document.getElementById("formMasterModul");
    if (!form) return;

    const select = form.elements.modul_group_id;
    if (!select) return;

    select.innerHTML = '<option value="">Pilih Modul Group</option>';

    try {
        const response = await apiRequest(
            `${USERS_API}/module-groups`
        );

        if (!response.success) {
            throw new Error(response.message || "Gagal mengambil data grup");
        }

        response.data.forEach(group => {
            const option = document.createElement("option");

            option.value = group.modul_group_id;
            option.textContent = group.modul_group_nama;

            select.appendChild(option);
        });

        select.value = selectedId ?? "";

    } catch (error) {
        console.error("Gagal load modul group:", error);
        alert("Gagal mengambil data Modul Group");
    }
}

let MASTER_MODUL_GROUP_DATA = [];

async function loadMasterModulGroups() {
    try {
        const result = await apiRequest(
            `${USERS_API}/module-groups`
        );

        MASTER_MODUL_GROUP_DATA = result.data || [];

    } catch (error) {
        console.error("Gagal memuat Modul Group:", error);
        MASTER_MODUL_GROUP_DATA = [];
    }
}