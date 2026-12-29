/* ============================================================
   DSmartHealth - Jadwal & Presensi Pegawai
   File: static/js/hrd/master_jadwal/master_jadwal.js

   MODE: DATA DARI API FLASK
   - Tidak mengambil master saat halaman pertama dibuka.
   - Master dimuat saat popup pertama kali dibuka.
   - Hasil master disimpan di memori selama halaman aktif.
   - Klik Tampilkan digunakan untuk mengambil jadwal.
   ============================================================ */

(function () {
    "use strict";

    /* ========================================================
       1. STATE APLIKASI
       ======================================================== */

    let daftarRuangan = [];
    let daftarPegawai = [];
    let daftarShift = [];
    let daftarStatusPresensi = [];
    let daftarJadwal = [];

    let jadwalSedangDiedit = null;
    let tanggalAktif = null;
    let ruanganAktif = null;

    // Cache master: cukup mengambil data satu kali selama halaman aktif.
    let masterPopupDimuat = false;
    let promiseMuatMasterPopup = null;
    let pegawaiJadwalTerbatasId = null;

    const NAMA_HARI = [
        "Minggu", "Senin", "Selasa", "Rabu",
        "Kamis", "Jumat", "Sabtu"
    ];

    const NAMA_BULAN = [
        "Januari", "Februari", "Maret", "April",
        "Mei", "Juni", "Juli", "Agustus",
        "September", "Oktober", "November", "Desember"
    ];

    const $ = (id) => document.getElementById(id);

    const bolehLihat = () =>
        typeof CAN_VIEW !== "undefined" && CAN_VIEW === true;

    const bolehTambah = () =>
        typeof CAN_ADD !== "undefined" && CAN_ADD === true;

    const bolehEdit = () =>
        typeof CAN_EDIT !== "undefined" && CAN_EDIT === true;

    const bolehHapus = () =>
        typeof CAN_DELETE !== "undefined" && CAN_DELETE === true;


    /* ========================================================
       2. UTILITAS UMUM
       ======================================================== */

    function escapeHTML(value) {
        return String(value ?? "").replace(/[&<>"']/g, (char) => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        })[char]);
    }

    function tanggalISO(date) {
        const tahun = date.getFullYear();
        const bulan = String(date.getMonth() + 1).padStart(2, "0");
        const hari = String(date.getDate()).padStart(2, "0");

        return `${tahun}-${bulan}-${hari}`;
    }

    function tanggalDariISO(value) {
        if (!value) return null;

        const bagian = value.split("-").map(Number);

        if (bagian.length !== 3 || bagian.some(Number.isNaN)) {
            return null;
        }

        return new Date(bagian[0], bagian[1] - 1, bagian[2]);
    }

    function tambahHari(date, jumlah) {
        const hasil = new Date(date);
        hasil.setDate(hasil.getDate() + jumlah);
        return hasil;
    }

    function formatTanggal(value, sertakanHari = true) {
        const date = value instanceof Date
            ? value
            : tanggalDariISO(value);

        if (!date || Number.isNaN(date.getTime())) return "-";

        const teks =
            `${date.getDate()} ${NAMA_BULAN[date.getMonth()]} ${date.getFullYear()}`;

        return sertakanHari
            ? `${NAMA_HARI[date.getDay()]}, ${teks}`
            : teks;
    }

    function formatJam(value) {
        if (!value) return "-";
        return String(value).substring(0, 5).replace(":", ".");
    }

    function formatDurasi(detik) {
        const totalMenit = Math.floor(Math.max(0, detik) / 60);
        const jam = Math.floor(totalMenit / 60);
        const menit = totalMenit % 60;

        if (jam && menit) return `${jam} jam ${menit} menit`;
        if (jam) return `${jam} jam`;

        return `${menit} menit`;
    }

    function notifikasi(pesan, tipe = "info") {
        if (window.Swal && typeof window.Swal.fire === "function") {
            window.Swal.fire({
                icon: tipe,
                text: pesan,
                confirmButtonColor: "#084772"
            });
        } else {
            alert(pesan);
        }
    }

    function konfirmasi(pesan) {
        if (window.Swal && typeof window.Swal.fire === "function") {
            return window.Swal.fire({
                icon: "question",
                text: pesan,
                showCancelButton: true,
                confirmButtonText: "Ya",
                cancelButtonText: "Batal",
                confirmButtonColor: "#084772"
            }).then((hasil) => hasil.isConfirmed);
        }

        return Promise.resolve(window.confirm(pesan));
    }


    /* ========================================================
       3. INISIALISASI TANGGAL DEFAULT HARI INI
       ======================================================== */

    function inisialisasiTanggal() {
        const hariIni = tanggalISO(new Date());

        if ($("filterTanggalAwal")) {
            $("filterTanggalAwal").value = hariIni;
        }

        if ($("filterTanggalAkhir")) {
            $("filterTanggalAkhir").value = hariIni;
        }
    }


    /* ========================================================
       4. DROPDOWN
       ======================================================== */

    function isiDropdown(selectId, data, valueKey, labelFn, placeholder) {
        const select = $(selectId);
        if (!select) return;

        const nilaiLama = select.value;

        select.innerHTML = "";
        select.add(new Option(placeholder, ""));

        data.forEach((item) => {
            select.add(
                new Option(labelFn(item), String(item[valueKey]))
            );
        });

        if (Array.from(select.options).some(
            (option) => option.value === nilaiLama
        )) {
            select.value = nilaiLama;
        }
    }

    function isiDropdownRuangan() {
        const select = $("filterRuangan");
        if (!select) return;

        const nilaiLama = select.value;

        select.innerHTML = "";
        select.add(new Option("Semua Ruangan", ""));

        daftarRuangan.forEach((ruangan) => {
            select.add(
                new Option(
                    ruangan.nama || ruangan.ruangan_nama || "-",
                    String(ruangan.ruangan_id)
                )
            );
        });

        select.value = nilaiLama;
    }

function isiDropdownPegawai(pegawaiIdTerbatas = null) {
    let pegawaiTersedia = daftarPegawai;

    // Mode edit: hanya tampilkan pegawai berdasarkan pegawai_id
    if (pegawaiIdTerbatas !== null && pegawaiIdTerbatas !== undefined) {
        pegawaiTersedia = daftarPegawai.filter(
            pegawai =>
                String(pegawai.pegawai_id) === String(pegawaiIdTerbatas)
        );
    }

    const container = $("daftarPegawaiJadwal");

    if (container) {
        renderDaftarPegawaiJadwal(pegawaiIdTerbatas);
        return;
    }

    isiDropdown(
        "jadwalPegawai",
        pegawaiTersedia,
        "pegawai_id",
        pegawai =>
            pegawai.nama_lengkap ||
            pegawai.nama ||
            pegawai.pegawai_nama ||
            `Pegawai ${pegawai.pegawai_id}`,
        "-- Pilih Pegawai --"
    );
}


function renderDaftarPegawaiJadwal(
    pegawaiIdTerbatas = pegawaiJadwalTerbatasId ?? null
) {
    const container = $("daftarPegawaiJadwal");
    if (!container) return;

    const pilihanSebelumnya = new Map();

    container.querySelectorAll(".jadwal-multi-row").forEach((baris) => {
        const checkbox = baris.querySelector(".checkbox-pegawai-jadwal");
        const selectShift = baris.querySelector(".shift-pegawai-jadwal");
        const selectStatus = baris.querySelector(".status-pegawai-jadwal");
        const jamMasuk = baris.querySelector(".jam-masuk-pegawai-jadwal");
        const jamPulang = baris.querySelector(".jam-pulang-pegawai-jadwal");
        const keterangan = baris.querySelector(".keterangan-presensi-pegawai");

        if (checkbox) {
            pilihanSebelumnya.set(String(checkbox.value), {
                checked: checkbox.checked,
                shiftId: selectShift?.value || "",
                statusId: selectStatus?.value || "",
                jamMasuk: jamMasuk?.value || "",
                jamPulang: jamPulang?.value || "",
                keterangan: keterangan?.value || ""
            });
        }
    });

    const pencarian = (
        $("cariPegawaiJadwal")?.value || ""
    ).toLowerCase().trim();

    // Filter pegawai berdasarkan pegawai_id jika sedang mode edit
    // atau jika popup dibuka khusus untuk satu pegawai.
    const pegawaiTersedia = daftarPegawai.filter((pegawai) => {
        const sesuaiPegawai =
            pegawaiIdTerbatas === null ||
            pegawaiIdTerbatas === undefined ||
            String(pegawai.pegawai_id) === String(pegawaiIdTerbatas);

        const nama = pegawai.nama_lengkap ||
            pegawai.nama ||
            pegawai.pegawai_nama || "";

        const nip = pegawai.nip ||
            pegawai.pegawai_nip || "";

        return sesuaiPegawai && (
            nama.toLowerCase().includes(pencarian) ||
            String(nip).toLowerCase().includes(pencarian)
        );
    });

    if (pegawaiTersedia.length === 0) {
        container.innerHTML = `
            <div class="text-muted" style="padding:15px;text-align:center">
                Pegawai tidak ditemukan.
            </div>
        `;
        return;
    }

    const shiftOptions = `
        <option value="">-- Pilih Shift --</option>
        ${daftarShift.map((shift) => {
            const id = shift.hr_shift_id;
            const nama = shift.hr_shift_nama || shift.nama || "Shift";
            const mulai = shift.hr_shift_jam_mulai || shift.jam_mulai || "";
            const selesai = shift.hr_shift_jam_selesai || shift.jam_selesai || "";

            return `
                <option value="${escapeHTML(id)}">
                    ${escapeHTML(nama)}
                    (${escapeHTML(formatJam(mulai))}–${escapeHTML(formatJam(selesai))})
                </option>
            `;
        }).join("")}
    `;

    const statusOptions = `
        <option value="">-- Tidak Input Presensi --</option>
        ${daftarStatusPresensi.map((status) => {
            const id = status.hr_status_presensi_id;
            const nama = status.hr_status_presensi_nama ||
                status.nama ||
                "Status";

            const perluJam =
                status.hr_status_presensi_perlu_jam === true;

            return `
                <option
                    value="${escapeHTML(id)}"
                    data-perlu-jam="${perluJam}">
                    ${escapeHTML(nama)}
                </option>
            `;
        }).join("")}
    `;

    // Kelompokkan pegawai yang sudah lolos filter berdasarkan ruangan.
    const pegawaiPerRuangan = new Map();

    pegawaiTersedia.forEach((pegawai) => {
        const key = pegawai.ruangan_id == null
            ? ""
            : String(pegawai.ruangan_id);

        if (!pegawaiPerRuangan.has(key)) {
            pegawaiPerRuangan.set(key, []);
        }

        pegawaiPerRuangan.get(key).push(pegawai);
    });

    // Urutkan grup berdasarkan nama ruangan.
    const grupTerurut = Array.from(pegawaiPerRuangan.entries())
        .sort(([idA], [idB]) => {
            const ruanganA = daftarRuangan.find(
                (r) => String(r.ruangan_id) === idA
            );

            const ruanganB = daftarRuangan.find(
                (r) => String(r.ruangan_id) === idB
            );

            const namaA = ruanganA?.ruangan_nama ||
                ruanganA?.nama ||
                (idA ? `Ruangan ${idA}` : "Belum Ditentukan");

            const namaB = ruanganB?.ruangan_nama ||
                ruanganB?.nama ||
                (idB ? `Ruangan ${idB}` : "Belum Ditentukan");

            return namaA.localeCompare(namaB);
        });

    // Buat header ruangan dan daftar pegawainya.
    container.innerHTML = grupTerurut.map(([idRuangan, pegawaiGrup]) => {
        const ruangan = daftarRuangan.find(
            (r) => String(r.ruangan_id) === idRuangan
        );

        const namaRuangan = ruangan?.ruangan_nama ||
            ruangan?.nama ||
            (idRuangan ? `Ruangan ${idRuangan}` : "Belum Ditentukan");

        const headerRuangan = `
            <div class="jadwal-pegawai-group-title">
                <span class="jadwal-pegawai-group-name">
                    Ruangan ${escapeHTML(namaRuangan)}
                    - ${pegawaiGrup.length} Pegawai
                </span>
            </div>
        `;

        const barisPegawai = pegawaiGrup.map((pegawai) => {
            const idPegawai = String(pegawai.pegawai_id);

            const nama = pegawai.nama_lengkap ||
                pegawai.nama ||
                pegawai.pegawai_nama ||
                `Pegawai ${idPegawai}`;

            const nip = pegawai.nip ||
                pegawai.pegawai_nip ||
                "-";

            const pilihan = pilihanSebelumnya.get(idPegawai);

            return `
                <div class="jadwal-multi-row"
                     data-pegawai-id="${escapeHTML(idPegawai)}"
                     data-ruangan-id="${escapeHTML(idRuangan)}">

                    <div class="jadwal-multi-pegawai">
                        <label>
                            <input type="checkbox"
                                   class="checkbox-pegawai-jadwal"
                                   value="${escapeHTML(idPegawai)}"
                                   ${pilihan?.checked ? "checked" : ""}>

                            <span class="jadwal-pegawai-identitas">
                                <strong>${escapeHTML(nama)}</strong>
                                <small>NIP: ${escapeHTML(nip)}</small>
                            </span>
                        </label>
                    </div>

                    <div class="jadwal-multi-detail">

                        <div class="form-row form-row-inline">
                            <label>Shift Kerja</label>
                            <select class="shift-pegawai-jadwal">
                                ${shiftOptions}
                            </select>
                        </div>

                        <div class="form-row form-row-inline">
                            <label>Status Kehadiran</label>
                            <select class="status-pegawai-jadwal">
                                ${statusOptions}
                            </select>
                        </div>

                        <div class="jadwal-jam-fields" style="display:none">

                            <div class="form-row form-row-inline">
                                <label>Jam Masuk</label>
                                <input type="datetime-local"
                                       step="1"
                                       class="jam-masuk-pegawai-jadwal">
                            </div>

                            <div class="form-row form-row-inline">
                                <label>Jam Keluar</label>
                                <input type="datetime-local"
                                       step="1"
                                       class="jam-pulang-pegawai-jadwal">
                            </div>

                        </div>

                        <div class="form-row form-row-keterangan">
                            <label>Keterangan Presensi</label>
                            <textarea class="keterangan-presensi-pegawai"
                                      rows="3"
                                      placeholder="Opsional"></textarea>
                        </div>
                    </div>
                </div>
            `;
        }).join("");

        return headerRuangan + barisPegawai;
    }).join("");

    // Pertahankan pengaturan aktif/nonaktif dan event listener
    // yang sebelumnya digunakan pada setiap baris pegawai.
    container.querySelectorAll(".jadwal-multi-row").forEach((baris) => {
        const checkbox = baris.querySelector(".checkbox-pegawai-jadwal");
        const selectShift = baris.querySelector(".shift-pegawai-jadwal");
        const selectStatus = baris.querySelector(".status-pegawai-jadwal");
        const areaWaktu = baris.querySelector(".jadwal-jam-fields");
        const jamMasuk = baris.querySelector(".jam-masuk-pegawai-jadwal");
        const jamPulang = baris.querySelector(".jam-pulang-pegawai-jadwal");
        const keterangan = baris.querySelector(".keterangan-presensi-pegawai");

        const pilihan = pilihanSebelumnya.get(String(checkbox?.value));

        // Pulihkan pilihan ketika daftar dirender ulang.
        if (pilihan) {
            selectShift.value = pilihan.shiftId;
            selectStatus.value = pilihan.statusId;

            if (jamMasuk) jamMasuk.value = pilihan.jamMasuk;
            if (jamPulang) jamPulang.value = pilihan.jamPulang;
            if (keterangan) keterangan.value = pilihan.keterangan;
        }

        function aturAktifNonaktif() {
            const pegawaiDipilih = checkbox?.checked === true;
            const statusSudahDipilih = Boolean(selectStatus?.value);

            // Shift dan status aktif hanya jika checkbox pegawai dicentang.
            if (selectShift) {
                selectShift.disabled = !pegawaiDipilih;
            }

            if (selectStatus) {
                selectStatus.disabled = !pegawaiDipilih;
            }

            // Keterangan aktif jika pegawai dicentang dan status diisi.
            if (keterangan) {
                keterangan.disabled = !(
                    pegawaiDipilih && statusSudahDipilih
                );
            }

            // Jam aktif/tampil jika status terpilih membutuhkan jam.
            const optionTerpilih =
                selectStatus?.options[selectStatus.selectedIndex];

            const perluJam =
                optionTerpilih?.dataset.perluJam === "true";

            const jamAktif =
                pegawaiDipilih &&
                statusSudahDipilih &&
                perluJam;

            if (areaWaktu) {
                areaWaktu.style.display = jamAktif ? "grid" : "none";
            }

            if (jamMasuk) {
                jamMasuk.disabled = !jamAktif;
            }

            if (jamPulang) {
                jamPulang.disabled = !jamAktif;
            }

            // Kosongkan jam ketika pegawai/status tidak memerlukannya.
            if (!jamAktif) {
                if (jamMasuk) jamMasuk.value = "";
                if (jamPulang) jamPulang.value = "";
            }

            // Kosongkan keterangan jika pegawai tidak dicentang.
            if (!pegawaiDipilih && keterangan) {
                keterangan.value = "";
            }
        }

        checkbox?.addEventListener("change", aturAktifNonaktif);
        selectStatus?.addEventListener("change", aturAktifNonaktif);

        // Terapkan kondisi awal setelah memulihkan nilai.
        aturAktifNonaktif();
    });

    // Pertahankan fungsi pilih semua pegawai.
    const pilihSemua = $("pilihSemuaPegawai");

    if (pilihSemua) {
        const checkboxPegawai = container.querySelectorAll(
            ".checkbox-pegawai-jadwal"
        );

        pilihSemua.checked =
            checkboxPegawai.length > 0 &&
            Array.from(checkboxPegawai).every(
                (checkbox) => checkbox.checked
            );
    }
}


    function isiDropdownShift() {
        isiDropdown(
            "jadwalShift",
            daftarShift,
            "hr_shift_id",
            (shift) => {
                const nama = shift.hr_shift_nama || shift.nama || "-";
                const mulai = shift.hr_shift_jam_mulai || shift.jam_mulai || "";
                const selesai = shift.hr_shift_jam_selesai || shift.jam_selesai || "";

                return `${nama} (${formatJam(mulai)}–${formatJam(selesai)})`;
            },
            "-- Pilih Shift --"
        );
    }

    function isiDropdownStatusPresensi() {
        isiDropdown(
            "presensiStatus",
            daftarStatusPresensi,
            "hr_status_presensi_id",
            (status) =>
                status.hr_status_presensi_nama ||
                status.nama ||
                "-",
            "-- Pilih Status --"
        );
    }

        /* ========================================================
       5. FILTER PERIODE
       ======================================================== */

    function ambilFilter() {
        return {
            tanggalAwal: $("filterTanggalAwal")?.value || "",
            tanggalAkhir: $("filterTanggalAkhir")?.value || "",
            ruanganId: $("filterRuangan")?.value || ""
        };
    }

    function validasiFilter() {
        const filter = ambilFilter();

        if (!filter.tanggalAwal || !filter.tanggalAkhir) {
            notifikasi(
                "Tanggal awal dan tanggal akhir wajib diisi.",
                "warning"
            );
            return false;
        }

        if (filter.tanggalAwal > filter.tanggalAkhir) {
            notifikasi(
                "Tanggal awal tidak boleh melebihi tanggal akhir.",
                "warning"
            );
            return false;
        }

        const awal = tanggalDariISO(filter.tanggalAwal);
        const akhir = tanggalDariISO(filter.tanggalAkhir);

        if (!awal || !akhir) {
            notifikasi("Format tanggal tidak valid.", "warning");
            return false;
        }

        const jumlahHari =
            Math.floor((akhir - awal) / 86400000) + 1;

        if (jumlahHari > 93) {
            notifikasi(
                "Pilih periode maksimal 93 hari.",
                "warning"
            );
            return false;
        }

        return true;
    }

    function ambilJadwalTerfilter() {
        const filter = ambilFilter();

        return daftarJadwal.filter((item) => {
            if (
                item.tanggal < filter.tanggalAwal ||
                item.tanggal > filter.tanggalAkhir
            ) {
                return false;
            }

            if (
                filter.ruanganId &&
                String(item.ruangan_id) !== String(filter.ruanganId)
            ) {
                return false;
            }

            return true;
        });
    }


    /* ========================================================
       6. LABEL DAN RINGKASAN
       ======================================================== */

    function namaRuangan(ruanganId) {
        const ruangan = daftarRuangan.find(
            (item) =>
                String(item.ruangan_id) === String(ruanganId)
        );

        return ruangan
            ? ruangan.nama ||
              ruangan.ruangan_nama ||
              `Ruangan ${ruanganId}`
            : "Ruangan";
    }

    function namaPegawai(pegawaiId) {
        const pegawai = daftarPegawai.find(
            (item) =>
                String(item.pegawai_id) === String(pegawaiId)
        );

        return pegawai
            ? pegawai.nama_lengkap ||
              pegawai.nama ||
              pegawai.pegawai_nama ||
              "-"
            : "-";
    }

    function cariShift(shiftId) {
        return daftarShift.find(
            (item) =>
                String(item.hr_shift_id) === String(shiftId)
        );
    }

    function perbaruiLabelPeriode() {
        const label = $("labelPeriode");
        if (!label) return;

        const filter = ambilFilter();

        if (!filter.tanggalAwal || !filter.tanggalAkhir) {
            label.textContent = "Pilih periode untuk melihat jadwal.";
            return;
        }

        const namaFilter = filter.ruanganId
            ? namaRuangan(filter.ruanganId)
            : "Semua Ruangan";

        label.textContent =
            `${formatTanggal(filter.tanggalAwal, false)} s/d ` +
            `${formatTanggal(filter.tanggalAkhir, false)} · ${namaFilter}`;
    }

    function perbaruiRingkasan(data) {
        if ($("totalTerjadwal")) {
            $("totalTerjadwal").textContent = data.length;
        }

        if ($("totalMasuk")) {
            $("totalMasuk").textContent =
                data.filter((item) => Boolean(item.jam_masuk)).length;
        }

        if ($("totalPulang")) {
            $("totalPulang").textContent =
                data.filter((item) => Boolean(item.jam_pulang)).length;
        }

        if ($("totalBelumPresensi")) {
            $("totalBelumPresensi").textContent =
                data.filter((item) => !item.status_presensi_id).length;
        }
    }


    /* ========================================================
       7. KETERLAMBATAN DAN PULANG CEPAT
       ======================================================== */

    function parseDateTime(value) {
        if (!value) return null;

        const date = new Date(value);

        return Number.isNaN(date.getTime()) ? null : date;
    }

    function tanggalPulangJadwal(item) {
        const tanggal = tanggalDariISO(item.tanggal);
        if (!tanggal) return item.tanggal;

        const shift = cariShift(item.hr_shift_id);

        const lintasHari =
            item.hr_jadwal_lintas_hari ??
            item.lintas_hari ??
            shift?.hr_shift_lintas_hari ??
            false;

        if (lintasHari) {
            return tanggalISO(tambahHari(tanggal, 1));
        }

        return item.tanggal;
    }

    function buatWaktuJadwal(item, jenis) {
        const shift = cariShift(item.hr_shift_id);

        const mulai =
            item.jam_mulai ||
            item.hr_jadwal_jam_mulai ||
            shift?.hr_shift_jam_mulai ||
            "";

        const selesai =
            item.jam_selesai ||
            item.hr_jadwal_jam_selesai ||
            shift?.hr_shift_jam_selesai ||
            "";

        if (jenis === "masuk") {
            return parseDateTime(`${item.tanggal}T${mulai}`);
        }

        return parseDateTime(
            `${tanggalPulangJadwal(item)}T${selesai}`
        );
    }

    function hitungTerlambat(item) {
        if (!item.jam_masuk) return 0;

        const aktual = parseDateTime(item.jam_masuk);
        const jadwal = buatWaktuJadwal(item, "masuk");

        if (!aktual || !jadwal) return 0;

        return Math.max(
            0,
            Math.floor((aktual.getTime() - jadwal.getTime()) / 1000)
        );
    }

    function hitungPulangCepat(item) {
        if (!item.jam_pulang) return 0;

        const aktual = parseDateTime(item.jam_pulang);
        const jadwal = buatWaktuJadwal(item, "pulang");

        if (!aktual || !jadwal) return 0;

        return Math.max(
            0,
            Math.floor((jadwal.getTime() - aktual.getTime()) / 1000)
        );
    }


    /* ========================================================
       8. RENDER KALENDER
       ======================================================== */

    function tampilkanKalenderKosong(judul, keterangan) {
        const grid = $("calendarGrid");
        if (!grid) return;

        grid.innerHTML = `
            <div class="calendar-empty">
                <div class="calendar-empty-icon">▦</div>
                <h4>${escapeHTML(judul)}</h4>
                <p>${escapeHTML(keterangan)}</p>
            </div>
        `;
    }

function buatKartuPegawai(item) {
    const template = $("templatePegawaiJadwal");
    if (!template) return null;

    const fragment = template.content.cloneNode(true);
    const kartu = fragment.querySelector(".employee-schedule");
    if (!kartu) return null;

    const pegawai = daftarPegawai.find(
        (p) => String(p.pegawai_id) === String(item.pegawai_id)
    );

    const nama =
        item.nama_lengkap ||
        item.pegawai_nama ||
        pegawai?.nama_lengkap ||
        pegawai?.nama ||
        pegawai?.pegawai_nama ||
        namaPegawai(item.pegawai_id);

    kartu.dataset.jadwalId =
        item.hr_jadwal_id || item.jadwal_id || "";

    kartu.querySelector(".employee-avatar").textContent =
        (nama.charAt(0) || "-").toUpperCase();

    kartu.querySelector(".employee-name").textContent = nama;

    kartu.querySelector(".employee-nip").textContent =
        item.nip ||
        item.pegawai_nip ||
        pegawai?.nip ||
        pegawai?.pegawai_nip ||
        "-";

    const elemenShift = kartu.querySelector(".employee-shift");

    // =====================================================
    // PRESENSI TANPA JADWAL
    // =====================================================
    if (
        item.presensi_tanpa_jadwal === true ||
        item.jenis_data === "presensi_tanpa_jadwal"
    ) {
        elemenShift.textContent =
            item.keterangan || "Presensi tanpa jadwal";

        elemenShift.classList.remove(
            "shift-pagi",
            "shift-siang",
            "shift-malam"
        );

        // Tampilkan jam presensi yang sudah tercatat.
        kartu.querySelector(".employee-jam-masuk").textContent =
            item.jam_masuk
                ? formatJam(String(item.jam_masuk).substring(11, 16))
                : "-";

        kartu.querySelector(".employee-jam-pulang").textContent =
            item.jam_pulang
                ? formatJam(String(item.jam_pulang).substring(11, 16))
                : "-";

        const status = daftarStatusPresensi.find(
            (s) =>
                String(s.hr_status_presensi_id) ===
                String(item.status_presensi_id)
        );

        const badge = kartu.querySelector(".presensi-status");

        badge.textContent =
            item.hr_status_presensi_nama ||
            status?.hr_status_presensi_nama ||
            "Sudah Presensi";

        if (status?.hr_status_presensi_kode) {
            badge.classList.add(
                `status-${status.hr_status_presensi_kode.toLowerCase()}`
            );
        } else {
            badge.classList.add("status-belum");
        }

        // =================================================
        // PENSIL: EDIT JADWAL YANG ADA / BUAT JADWAL BARU
        // =================================================
        const tombolEdit = kartu.querySelector(".btn-edit-jadwal");

        if (tombolEdit) {
            if (!bolehTambah() && !bolehEdit()) {
                tombolEdit.remove();
            } else {
                tombolEdit.title = "Edit atau buat jadwal pegawai ini";
                tombolEdit.setAttribute(
                    "aria-label",
                    "Edit atau buat jadwal pegawai ini"
                );

                tombolEdit.addEventListener("click", () => {
                    const jadwalId =
                        item.hr_jadwal_id || item.jadwal_id;

                    // Jika jadwal sudah ada, edit jadwal tersebut.
                    if (jadwalId) {
                        if (!bolehEdit()) {
                            notifikasi(
                                "Anda tidak memiliki hak untuk mengedit jadwal.",
                                "warning"
                            );
                            return;
                        }

                        bukaPopupEditJadwal(jadwalId);
                        return;
                    }

                    // Belum ada jadwal: buat jadwal baru.
                    if (!bolehTambah()) {
                        notifikasi(
                            "Anda tidak memiliki hak untuk menambah jadwal.",
                            "warning"
                        );
                        return;
                    }

                    const kotakTanggal =
                        kartu.closest(".calendar-day");

                    const tanggal =
                        kotakTanggal?.dataset.tanggal ||
                        item.tanggal ||
                        item.tanggal_presensi;

                    if (!tanggal) {
                        notifikasi(
                            "Tanggal jadwal tidak ditemukan.",
                            "warning"
                        );
                        return;
                    }

                    // item ikut dikirim sebagai sumber data presensi
                    // (jam masuk/pulang) untuk popup tambah jadwal.
                    bukaPopupTambahJadwal(
                        tanggal,
                        item.ruangan_id
                            ? Number(item.ruangan_id)
                            : null,
                        item.pegawai_id,
                        item
                    );
                });
            }
        }

        // Presensi sudah ada; jangan tampilkan tombol presensi baru.
        const tombolPresensi = kartu.querySelector(".btn-presensi");
        if (tombolPresensi) tombolPresensi.remove();

        return kartu;
    }

    // =====================================================
    // KARTU JADWAL BIASA — LOGIKA LAMA TETAP DIPERTAHANKAN
    // =====================================================
    const shift = cariShift(item.hr_shift_id);

    const namaShift =
        item.shift_nama ||
        item.hr_shift_nama ||
        shift?.hr_shift_nama ||
        shift?.nama ||
        "-";

    const jamMulai =
        item.jam_mulai ||
        item.hr_jadwal_jam_mulai ||
        shift?.hr_shift_jam_mulai ||
        "";

    const jamSelesai =
        item.jam_selesai ||
        item.hr_jadwal_jam_selesai ||
        shift?.hr_shift_jam_selesai ||
        "";

    elemenShift.textContent =
        `${namaShift} · ${formatJam(jamMulai)}–${formatJam(jamSelesai)}`;

    const kodeShift = String(
        shift?.hr_shift_kode || namaShift
    ).toUpperCase();

    if (kodeShift.includes("PAGI")) {
        elemenShift.classList.add("shift-pagi");
    } else if (kodeShift.includes("SIANG")) {
        elemenShift.classList.add("shift-siang");
    } else if (kodeShift.includes("MALAM")) {
        elemenShift.classList.add("shift-malam");
    }

    kartu.querySelector(".employee-jam-masuk").textContent =
        item.jam_masuk
            ? formatJam(String(item.jam_masuk).substring(11, 16))
            : "-";

    kartu.querySelector(".employee-jam-pulang").textContent =
        item.jam_pulang
            ? formatJam(String(item.jam_pulang).substring(11, 16))
            : "-";

    const status = daftarStatusPresensi.find(
        (s) =>
            String(s.hr_status_presensi_id) ===
            String(item.status_presensi_id)
    );

    const badge = kartu.querySelector(".presensi-status");

    badge.textContent =
        item.hr_status_presensi_nama ||
        status?.hr_status_presensi_nama ||
        "Belum Ada Presensi";

    if (status?.hr_status_presensi_kode) {
        badge.classList.add(
            `status-${status.hr_status_presensi_kode.toLowerCase()}`
        );
    } else {
        badge.classList.add("status-belum");
    }

    const terlambat = hitungTerlambat(item);
    const pulangCepat = hitungPulangCepat(item);
    const tambahan = [];

    if (terlambat > 0) {
        tambahan.push(`Terlambat ${formatDurasi(terlambat)}`);
    }

    if (pulangCepat > 0) {
        tambahan.push(`Pulang cepat ${formatDurasi(pulangCepat)}`);
    }

    if (tambahan.length) {
        const indikator = document.createElement("div");
        indikator.className = "attendance-flags";

        tambahan.forEach((teks) => {
            const label = document.createElement("span");
            label.className = "attendance-flag flag-late";
            label.textContent = teks;
            indikator.appendChild(label);
        });

        kartu.querySelector(".employee-presensi").before(indikator);
    }

    const tombolEdit = kartu.querySelector(".btn-edit-jadwal");

    if (tombolEdit) {
        if (!bolehEdit()) {
            tombolEdit.remove();
        } else {
            tombolEdit.addEventListener("click", () => {
                bukaPopupEditJadwal(
                    item.hr_jadwal_id || item.jadwal_id
                );
            });
        }
    }

    const tombolPresensi = kartu.querySelector(".btn-presensi");

    if (tombolPresensi) {
        if (!bolehTambah() && !bolehEdit()) {
            tombolPresensi.remove();
        } else {
            tombolPresensi.addEventListener("click", () => {
                bukaPopupPresensi(
                    item.hr_jadwal_id || item.jadwal_id
                );
            });
        }
    }

    // =====================================================
    // TOMBOL HAPUS JADWAL
    // =====================================================
    const tombolHapus = kartu.querySelector(".btn-delete-jadwal");

    if (tombolHapus) {
        if (!bolehHapus()) {
            tombolHapus.remove();
        } else {
            tombolHapus.addEventListener("click", () => {
                const jadwalId =
                    item.hr_jadwal_id || item.jadwal_id;

                if (!jadwalId) {
                    notifikasi("ID jadwal tidak ditemukan.", "error");
                    return;
                }

                hapusJadwalPegawai(jadwalId);
            });
        }
    }

    return kartu;
}

    function buatKotakTanggal(date, dataTanggal) {
        const template = $("templateTanggal");
        if (!template) return null;

        const fragment = template.content.cloneNode(true);
        const kotak = fragment.querySelector(".calendar-day");
        const tanggal = tanggalISO(date);

        kotak.dataset.tanggal = tanggal;

        kotak.querySelector(".day-number").textContent = date.getDate();

        kotak.querySelector(".day-name").textContent =
            NAMA_HARI[date.getDay()];

        kotak.querySelector(".day-date").textContent =
            `${NAMA_BULAN[date.getMonth()]} ${date.getFullYear()}`;

        kotak.querySelector(".day-count").textContent =
            `${dataTanggal.length} pegawai`;

        const list = kotak.querySelector(".day-employee-list");
        const grupRuangan = new Map();

        dataTanggal.forEach((item) => {
            const key = String(item.ruangan_id ?? "");

            if (!grupRuangan.has(key)) {
                grupRuangan.set(key, []);
            }

            grupRuangan.get(key).push(item);
        });

        const grupTerurut = Array.from(grupRuangan.entries())
            .sort((a, b) =>
                namaRuangan(a[0]).localeCompare(namaRuangan(b[0]))
            );

        grupTerurut.forEach(([ruanganId, pegawaiJadwal]) => {
            const grup = document.createElement("div");
            grup.className = "room-schedule-group";

            const namaGrup =
                pegawaiJadwal[0]?.ruangan_nama ||
                pegawaiJadwal[0]?.nama_ruangan ||
                (ruanganId
                    ? namaRuangan(ruanganId)
                    : "Ruangan belum ditentukan");

            grup.innerHTML = `
                <div class="room-schedule-heading">
                    <span class="room-schedule-name">
                        ${escapeHTML(namaGrup)}
                    </span>
                    <span class="room-schedule-count">
                        ${pegawaiJadwal.length}
                    </span>
                </div>
                <div class="room-schedule-list"></div>
            `;

            const listPegawai = grup.querySelector(".room-schedule-list");

            pegawaiJadwal.forEach((item) => {
                const kartu = buatKartuPegawai(item);

                if (kartu) {
                    listPegawai.appendChild(kartu);
                }
            });

            

            list.appendChild(grup);
        });

        if (dataTanggal.length === 0) {
            const kosong = document.createElement("div");

            kosong.className = "day-no-schedule";
            kosong.textContent = "Belum ada jadwal";

            list.appendChild(kosong);
        }

        const tombolTambahUmum = kotak.querySelector(".btn-add-employee");

        if (tombolTambahUmum) {
            if (!bolehTambah()) {
                tombolTambahUmum.remove();
            } else {
                tombolTambahUmum.addEventListener("click", () => {
                    const filter = ambilFilter();

                    bukaPopupTambahJadwal(
                        tanggal,
                        filter.ruanganId
                            ? Number(filter.ruanganId)
                            : null
                    );
                });
            }
        }

        return kotak;
    }

    function renderKalender(data) {
        const grid = $("calendarGrid");
        if (!grid) return;

        grid.innerHTML = "";

        const filter = ambilFilter();
        const awal = tanggalDariISO(filter.tanggalAwal);
        const akhir = tanggalDariISO(filter.tanggalAkhir);

        if (!awal || !akhir) {
            tampilkanKalenderKosong(
                "Jadwal belum ditampilkan",
                "Pilih tanggal awal dan tanggal akhir, lalu klik Tampilkan."
            );
            return;
        }

        const offsetAwal = (awal.getDay() + 6) % 7;
        const awalGrid = tambahHari(awal, -offsetAwal);

        const offsetAkhir = (7 - akhir.getDay()) % 7;
        const akhirGrid = tambahHari(akhir, offsetAkhir);

        for (
            let berjalan = new Date(awalGrid);
            berjalan <= akhirGrid;
            berjalan = tambahHari(berjalan, 1)
        ) {
            const tanggal = tanggalISO(berjalan);

            if (
                tanggal < filter.tanggalAwal ||
                tanggal > filter.tanggalAkhir
            ) {
                const pengisi = document.createElement("div");
                pengisi.className =
                    "calendar-day calendar-day-outside";

                pengisi.innerHTML = `
                    <div class="calendar-day-header">
                        <div class="calendar-date-number">
                            <span>${berjalan.getDate()}</span>
                        </div>
                    </div>
                `;

                grid.appendChild(pengisi);
                continue;
            }

            const dataTanggal = data.filter(
                (item) => item.tanggal === tanggal
            );

            const kotak = buatKotakTanggal(
                new Date(berjalan),
                dataTanggal
            );

            if (kotak) grid.appendChild(kotak);
        }
    }

    /* ========================================================
       9. API MASTER DAN DATA JADWAL
       ======================================================== */

    async function muatMasterPopupAPI() {
        if (masterPopupDimuat) {
            return true;
        }

        // Jika request sedang berjalan, gunakan request yang sama.
        if (promiseMuatMasterPopup) {
            return promiseMuatMasterPopup;
        }

        promiseMuatMasterPopup = (async () => {
            const response = await fetch(
                "/api/hrd/jadwal_presensi/master",
                {
                    method: "GET",
                    headers: {
                        "Accept": "application/json"
                    },
                    credentials: "same-origin"
                }
            );

            const hasil = await response.json();

            if (!response.ok || !hasil.success) {
                throw new Error(
                    hasil.message || "Gagal mengambil master HRD."
                );
            }

            const data = hasil.data || {};

            daftarRuangan = Array.isArray(data.ruangan)
                ? data.ruangan
                : [];

            daftarPegawai = Array.isArray(data.pegawai)
                ? data.pegawai
                : [];

            daftarShift = Array.isArray(data.shift)
                ? data.shift
                : [];

            daftarStatusPresensi = Array.isArray(data.status_presensi)
                ? data.status_presensi
                : [];

            isiDropdownRuangan();
            isiDropdownShift();
            isiDropdownStatusPresensi();

            masterPopupDimuat = true;

            console.log("Master jadwal berhasil dimuat:", {
                ruangan: daftarRuangan.length,
                pegawai: daftarPegawai.length,
                shift: daftarShift.length,
                status_presensi: daftarStatusPresensi.length
            });

            return true;
        })();

        try {
            return await promiseMuatMasterPopup;
        } catch (error) {
            // Jika gagal, izinkan mencoba lagi saat popup dibuka berikutnya.
            masterPopupDimuat = false;

            console.error("Gagal memuat master HRD:", error);

            notifikasi(
                error.message ||
                "Gagal mengambil data ruangan dan master HRD.",
                "error"
            );

            return false;
        } finally {
            promiseMuatMasterPopup = null;
        }
    }

    async function muatDataJadwal() {
        if (!bolehLihat()) {
            tampilkanKalenderKosong(
                "Akses tidak tersedia",
                "Anda tidak memiliki izin melihat jadwal pegawai."
            );
            return;
        }

        if (!validasiFilter()) return;

        const filter = ambilFilter();

        const params = new URLSearchParams({
            tanggal_awal: filter.tanggalAwal,
            tanggal_akhir: filter.tanggalAkhir,
            ruangan_id: filter.ruanganId
        });

        try {
            const response = await fetch(
                `/api/hrd/jadwal_presensi/list?${params.toString()}`,
                {
                    method: "GET",
                    headers: {
                        "Accept": "application/json"
                    },
                    credentials: "same-origin"
                }
            );

            const hasil = await response.json();

            if (!response.ok || !hasil.success) {
                throw new Error(
                    hasil.message || "Gagal mengambil data jadwal."
                );
            }

            daftarJadwal = Array.isArray(hasil.data)
                ? hasil.data
                : [];

            const data = ambilJadwalTerfilter();

            perbaruiLabelPeriode();
            perbaruiRingkasan(data);
            renderKalender(data);

        } catch (error) {
            console.error("Gagal memuat jadwal:", error);

            tampilkanKalenderKosong(
                "Gagal mengambil jadwal",
                error.message || "Periksa koneksi API."
            );

            perbaruiRingkasan([]);

            notifikasi(
                error.message || "Gagal mengambil jadwal.",
                "error"
            );
        }
    }

async function muatMasterRuanganAwal() {
    const select = $("filterRuangan");
    if (!select) return;

    select.innerHTML = '<option value="">Memuat ruangan...</option>';
    select.disabled = true;

    try {
        const response = await fetch(
            "/api/hrd/jadwal_presensi/master",
            {
                method: "GET",
                headers: {
                    "Accept": "application/json"
                },
                credentials: "same-origin"
            }
        );

        const hasil = await response.json();

        if (!response.ok || !hasil.success) {
            throw new Error(
                hasil.message || "Gagal mengambil data ruangan."
            );
        }

        const data = hasil.data || {};

        daftarRuangan = Array.isArray(data.ruangan)
            ? data.ruangan
            : [];

        isiDropdownRuangan();

    } catch (error) {
        console.error("Gagal memuat ruangan:", error);

        select.innerHTML =
            '<option value="">Gagal memuat ruangan</option>';

        notifikasi(
            error.message || "Gagal mengambil data ruangan.",
            "error"
        );
    } finally {
        select.disabled = false;
    }
}
    /* ========================================================
   10. MODAL JADWAL
   ======================================================== */


async function bukaPopupTambahJadwal(
    tanggal,
    ruanganId = null,
    pegawaiIdTerbatas = null,
    dataPresensi = null
) {
    if (!bolehTambah()) {
        notifikasi(
            "Anda tidak memiliki hak menambah jadwal.",
            "warning"
        );
        return;
    }

    const berhasil = await muatMasterPopupAPI();
    if (!berhasil) return;

    jadwalSedangDiedit = null;
    tanggalAktif = tanggal;
    ruanganAktif = ruanganId;

    pegawaiJadwalTerbatasId = pegawaiIdTerbatas ?? null;

    const modeSatuPegawai =
        pegawaiJadwalTerbatasId !== null &&
        pegawaiJadwalTerbatasId !== undefined;

    $("judulPopupJadwal").textContent =
        modeSatuPegawai
            ? "Edit Jadwal Pegawai"
            : "Tambah Pegawai ke Jadwal";

    $("subjudulPopupJadwal").textContent =
        modeSatuPegawai
            ? "Edit shift dan presensi pegawai terpilih."
            : "Pilih pegawai dan tentukan shift kerja masing-masing.";

    $("jadwalTanggalAktif").value = tanggal;
    $("jadwalId").value = "";
    $("jadwalKeterangan").value = "";

    $("infoTanggalJadwal").textContent = formatTanggal(tanggal);

    $("infoRuanganJadwal").textContent = ruanganId
        ? namaRuangan(ruanganId)
        : "Semua Ruangan";

    if ($("cariPegawaiJadwal")) {
        $("cariPegawaiJadwal").value = "";
    }

    const pilihSemua = $("pilihSemuaPegawai");

    if (pilihSemua) {
        pilihSemua.checked = false;

        const wrapperPilihSemua =
            pilihSemua.closest("label") ||
            pilihSemua.parentElement;

        if (wrapperPilihSemua) {
            wrapperPilihSemua.style.display =
                modeSatuPegawai ? "none" : "";
        }
    }

    // Render daftar pegawai.
    isiDropdownPegawai(pegawaiJadwalTerbatasId);

    const container = $("daftarPegawaiJadwal");

    if (container) {
        container
            .querySelectorAll(".jadwal-multi-row")
            .forEach((baris) => {
                const checkbox = baris.querySelector(
                    ".checkbox-pegawai-jadwal"
                );

                if (!checkbox) return;

                if (modeSatuPegawai) {
                    checkbox.checked =
                        String(checkbox.value) ===
                        String(pegawaiJadwalTerbatasId);

                    checkbox.dispatchEvent(
                        new Event("change", { bubbles: true })
                    );

                    checkbox.style.display = "none";
                } else {
                    checkbox.checked = false;
                    checkbox.style.display = "";

                    checkbox.dispatchEvent(
                        new Event("change", { bubbles: true })
                    );
                }
            });
    }

    // =====================================================
    // ISI FORM DARI RECORD PRESENSI YANG SUDAH ADA
    // =====================================================
    if (dataPresensi && modeSatuPegawai && container) {
        const baris = container.querySelector(
            `.jadwal-multi-row[data-pegawai-id="${String(pegawaiIdTerbatas)}"]`
        );

        if (baris) {
            const checkbox = baris.querySelector(
                ".checkbox-pegawai-jadwal"
            );

            const selectStatus = baris.querySelector(
                ".status-pegawai-jadwal"
            );

            const jamMasuk = baris.querySelector(
                ".jam-masuk-pegawai-jadwal"
            );

            const jamPulang = baris.querySelector(
                ".jam-pulang-pegawai-jadwal"
            );

            const keterangan = baris.querySelector(
                ".keterangan-presensi-pegawai"
            );

            // Pastikan pegawai dipilih agar kontrol presensi aktif.
            if (checkbox) {
                checkbox.checked = true;
                checkbox.dispatchEvent(
                    new Event("change", { bubbles: true })
                );
            }

            // Pilih status presensi dari data yang ditampilkan di kartu.
            const statusId =
                dataPresensi.status_presensi_id ??
                dataPresensi.hr_status_presensi_id ??
                "";

            if (
                selectStatus &&
                statusId !== "" &&
                Array.from(selectStatus.options).some(
                    (option) => String(option.value) === String(statusId)
                )
            ) {
                selectStatus.value = String(statusId);

                // Ini mengaktifkan field jam bila status memerlukannya.
                selectStatus.dispatchEvent(
                    new Event("change", { bubbles: true })
                );
            }

            // Konversi nilai DB menjadi format input datetime-local.
            function keDatetimeLocal(nilai) {
                if (!nilai) return "";

                const teks = String(nilai).trim();

                // Jika sumber hanya berupa jam, gabungkan dengan tanggal jadwal.
                if (/^\d{2}:\d{2}(:\d{2})?$/.test(teks)) {
                    return `${tanggal}T${teks.substring(0, 5)}`;
                }

                // Terima timestamp "YYYY-MM-DD HH:mm:ss"
                // atau "YYYY-MM-DDTHH:mm:ss".
                if (/^\d{4}-\d{2}-\d{2}[ T]/.test(teks)) {
                    return teks.replace(" ", "T").substring(0, 16);
                }

                return "";
            }

            // Isi jam yang memang tersedia di record presensi.
            // Jam yang kosong tetap kosong.
            if (jamMasuk) {
                jamMasuk.value = keDatetimeLocal(
                    dataPresensi.jam_masuk
                );
            }

            if (jamPulang) {
                jamPulang.value = keDatetimeLocal(
                    dataPresensi.jam_pulang
                );
            }

            if (keterangan && dataPresensi.keterangan) {
                keterangan.value = dataPresensi.keterangan;
            }
        }
    }

    tampilkanPopup("popupJadwal");
}


async function bukaPopupEditJadwal(jadwalId) {
    if (!bolehEdit()) {
        notifikasi(
            "Anda tidak memiliki hak mengedit jadwal.",
            "warning"
        );
        return;
    }

    const item = daftarJadwal.find(
        (j) =>
            String(j.hr_jadwal_id || j.jadwal_id) ===
            String(jadwalId)
    );

    if (!item) {
        notifikasi("Jadwal tidak ditemukan.", "error");
        return;
    }

    console.log("DATA JADWAL TERPILIH:", item);
    console.log("ID PEGAWAI UNTUK FILTER:", item.pegawai_id);

    const pegawaiId = item.pegawai_id;

    if (
        pegawaiId === null ||
        pegawaiId === undefined ||
        String(pegawaiId).trim() === ""
    ) {
        notifikasi(
            "ID pegawai pada jadwal ini tidak ditemukan.",
            "error"
        );
        return;
    }

    const berhasil = await muatMasterPopupAPI();

    if (!berhasil) return;

    jadwalSedangDiedit = jadwalId;
    tanggalAktif = item.tanggal;
    ruanganAktif = item.ruangan_id;

    $("judulPopupJadwal").textContent =
        "Edit Jadwal Pegawai";

    $("subjudulPopupJadwal").textContent =
        "Perbarui pegawai dan shift kerja.";

    $("jadwalTanggalAktif").value = item.tanggal;
    $("jadwalId").value = jadwalId;
    $("jadwalKeterangan").value = item.keterangan || "";

    $("infoTanggalJadwal").textContent =
        formatTanggal(item.tanggal);

    $("infoRuanganJadwal").textContent =
        item.ruangan_nama ||
        item.nama_ruangan ||
        namaRuangan(item.ruangan_id);

    if ($("cariPegawaiJadwal")) {
        $("cariPegawaiJadwal").value = "";
    }

    if ($("pilihSemuaPegawai")) {
        $("pilihSemuaPegawai").checked = false;
    }

    // Mode EDIT: tampilkan hanya pegawai pada jadwal ini.
    // Mode EDIT: hanya tampilkan pegawai yang sedang diedit.
    pegawaiJadwalTerbatasId = pegawaiId;
    isiDropdownPegawai(pegawaiId);

    // Sembunyikan pilihan semua pegawai saat mode edit.
    const pilihSemua = $("pilihSemuaPegawai");

    if (pilihSemua) {
        pilihSemua.checked = false;

        // Sembunyikan checkbox beserta label/wadahnya.
        const wrapperPilihSemua =
            pilihSemua.closest("label") ||
            pilihSemua.parentElement;

        if (wrapperPilihSemua) {
            wrapperPilihSemua.style.display = "none";
        }
    }

    // Checkbox pegawai otomatis terpilih, tetapi tidak ditampilkan.
    const barisEdit = document.querySelector(
        `#daftarPegawaiJadwal .jadwal-multi-row[data-pegawai-id="${CSS.escape(String(pegawaiId))}"]`
    );

    const checkboxEdit = barisEdit?.querySelector(
        ".checkbox-pegawai-jadwal"
    );

    if (checkboxEdit) {
        checkboxEdit.checked = true;
        checkboxEdit.style.display = "none";
    }

    // Pilih pegawai yang sedang diedit.
    const checkbox = document.querySelector(
        `#daftarPegawaiJadwal .checkbox-pegawai-jadwal[value="${CSS.escape(String(pegawaiId))}"]`
    );

    if (checkbox) {
        checkbox.checked = true;

        const baris = checkbox.closest(".jadwal-multi-row");

        const selectShift = baris?.querySelector(
            ".shift-pegawai-jadwal"
        );

        const selectStatus = baris?.querySelector(
            ".status-pegawai-jadwal"
        );

        const shiftId = item.hr_shift_id ?? item.shift_id;

        if (selectShift) {
            selectShift.value = String(shiftId ?? "");
        }

        if (selectStatus) {
            selectStatus.value =
                String(item.status_presensi_id ?? "");

            selectStatus.dispatchEvent(
                new Event("change")
            );
        }

        const jamMasuk = baris?.querySelector(
            ".jam-masuk-pegawai-jadwal"
        );

        const jamPulang = baris?.querySelector(
            ".jam-pulang-pegawai-jadwal"
        );

        const keterangan = baris?.querySelector(
            ".keterangan-presensi-pegawai"
        );

        if (jamMasuk) {
            jamMasuk.value = item.jam_masuk || "";
        }

        if (jamPulang) {
            jamPulang.value = item.jam_pulang || "";
        }

        if (keterangan) {
            keterangan.value =
                item.presensi_keterangan ||
                item.keterangan ||
                "";
        }
    } else {
        console.warn(
            "Checkbox pegawai tidak ditemukan setelah dropdown dirender.",
            pegawaiId
        );
    }

    tampilkanPopup("popupJadwal");
}

    function perbaruiJamKerja() {
        const shift = cariShift($("jadwalShift")?.value);

        if (!$("jadwalJamKerja")) return;

        if (!shift) {
            $("jadwalJamKerja").value = "";
            return;
        }

        const mulai =
            shift.hr_shift_jam_mulai || shift.jam_mulai || "";

        const selesai =
            shift.hr_shift_jam_selesai || shift.jam_selesai || "";

        const lintasHari =
            shift.hr_shift_lintas_hari || false;

        $("jadwalJamKerja").value =
            `${formatJam(mulai)} - ${formatJam(selesai)}` +
            (lintasHari ? " (Lintas hari)" : "");
    }

async function simpanJadwal() {
    // 1. Validasi shift/status pada pegawai yang dipilih
    if (!validasiPegawaiJadwalSebelumSimpan()) {
        return;
    }

    // 2. Ambil tanggal jadwal dari popup
    const tanggal =
        document.getElementById("jadwalTanggalAktif")?.value?.trim() ||
        (typeof tanggalAktif !== "undefined" ? tanggalAktif : "");

    const keteranganJadwal =
        document.getElementById("jadwalKeterangan")?.value?.trim() || "";

    if (!tanggal) {
        notifikasi("Tanggal jadwal belum terbaca.", "warning");
        return;
    }

    // 3. Ambil pegawai yang dicentang
    const container = document.getElementById("daftarPegawaiJadwal");

    if (!container) {
        notifikasi("Daftar pegawai jadwal tidak ditemukan.", "error");
        return;
    }

    const pegawaiTerpilih = [
        ...container.querySelectorAll(".jadwal-multi-row")
    ].filter(baris => {
        return baris.querySelector(".checkbox-pegawai-jadwal")?.checked;
    });

    if (pegawaiTerpilih.length === 0) {
        notifikasi("Pilih minimal satu pegawai.", "warning");
        return;
    }

    // 4. Konfirmasi
    const konfirmasi = await Swal.fire({
        title: "Simpan jadwal?",
        text: `Jadwal akan disimpan untuk ${pegawaiTerpilih.length} pegawai.`,
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Ya, simpan",
        cancelButtonText: "Batal"
    });

    if (!konfirmasi.isConfirmed) {
        return;
    }

    // 5. Loading
    Swal.fire({
        title: "Menyimpan jadwal...",
        text: "Mohon tunggu.",
        allowOutsideClick: false,
        allowEscapeKey: false,
        didOpen: () => Swal.showLoading()
    });

    const hasil = [];
    const gagal = [];

    // ID jadwal aktif saat popup edit.
    // Null jika popup digunakan untuk menambah jadwal.
    const jadwalIdEdit =
        (typeof jadwalSedangDiedit !== "undefined" &&
         jadwalSedangDiedit !== null &&
         jadwalSedangDiedit !== "")
            ? Number(jadwalSedangDiedit)
            : null;

    // 6. Simpan jadwal per pegawai
    for (const baris of pegawaiTerpilih) {
        const pegawaiId = baris.dataset.pegawaiId;

        // ID ruangan diambil dari baris pegawai.
        // Fallback ke ruanganAktif jika popup memang dibuka
        // dengan ruangan tertentu.
        const ruanganId =
            baris.dataset.ruanganId ||
            (typeof ruanganAktif !== "undefined" ? ruanganAktif : "");

        const shiftId =
            baris.querySelector(".shift-pegawai-jadwal")?.value || "";

        const statusId =
            baris.querySelector(".status-pegawai-jadwal")?.value || "";

        const jamMasuk =
            baris.querySelector(".jam-masuk-pegawai-jadwal")?.value || "";

        const jamPulang =
            baris.querySelector(".jam-pulang-pegawai-jadwal")?.value || "";

        const keteranganPresensi =
            baris.querySelector(".keterangan-presensi-pegawai")
                ?.value?.trim() || "";

        if (!pegawaiId) {
            gagal.push({
                pegawaiId: "(tidak diketahui)",
                pesan: "ID pegawai tidak ditemukan pada baris."
            });
            continue;
        }

        if (!ruanganId) {
            gagal.push({
                pegawaiId,
                pesan: "ID ruangan pegawai tidak ditemukan."
            });
            continue;
        }

        if (!shiftId) {
            gagal.push({
                pegawaiId,
                pesan: "Shift wajib dipilih."
            });
            continue;
        }

        const payload = {
            // ID jadwal yang sedang diedit.
            // Untuk jadwal baru, nilainya null.
            hr_jadwal_id: jadwalIdEdit,

            pegawai_id: Number(pegawaiId),
            ruangan_id: Number(ruanganId),
            hr_shift_id: Number(shiftId),
            tanggal: tanggal,
            keterangan: keteranganJadwal,

            hr_status_presensi_id: statusId
                ? Number(statusId)
                : null,

            jam_masuk: statusId
                ? (jamMasuk || null)
                : null,

            jam_pulang: statusId
                ? (jamPulang || null)
                : null,

            keterangan_presensi: statusId
                ? (keteranganPresensi || null)
                : null
        };

        console.log("Payload simpan jadwal:", payload);

        try {
            const response = await fetch(
                "/api/hrd/jadwal_presensi/save",
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    credentials: "same-origin",
                    body: JSON.stringify(payload)
                }
            );

            let result = {};

            try {
                result = await response.json();
            } catch (errorJson) {
                console.warn("Response server bukan JSON:", errorJson);
            }

            if (!response.ok || result.success === false) {
                gagal.push({
                    pegawaiId,
                    pesan: result.message ||
                        `Gagal menyimpan (HTTP ${response.status}).`
                });
                continue;
            }

            hasil.push({
                pegawaiId,
                data: result
            });

        } catch (error) {
            console.error(
                `Error simpan jadwal pegawai ${pegawaiId}:`,
                error
            );

            gagal.push({
                pegawaiId,
                pesan: "Tidak dapat terhubung ke server."
            });
        }
    }

    // 7. Tutup loading
    Swal.close();

    // 8. Tampilkan hasil
    if (gagal.length === 0) {
        await Swal.fire({
            title: "Berhasil",
            text: `Jadwal berhasil disimpan untuk ${hasil.length} pegawai.`,
            icon: "success"
        });

        return;
    }

    const detailGagal = gagal
        .map(item => `Pegawai ID ${item.pegawaiId}: ${item.pesan}`)
        .join("\n");

    await Swal.fire({
        title: "Sebagian jadwal gagal disimpan",
        html: `
            <p>Berhasil: ${hasil.length}</p>
            <p>Gagal: ${gagal.length}</p>
            <pre id="detailGagalSimpanJadwal"
                 style="text-align:left;white-space:pre-wrap"></pre>
        `,
        icon: "warning",
        didOpen: () => {
            const detail = document.getElementById(
                "detailGagalSimpanJadwal"
            );

            if (detail) {
                detail.textContent = detailGagal;
            }
        }
    });
}

/* ========================================================
   11. MODAL PRESENSI
   ======================================================== */

async function bukaPopupPresensi(jadwalId) {
    // 1. Periksa hak akses
    if (!bolehTambah() && !bolehEdit()) {
        notifikasi(
            "Anda tidak memiliki hak menginput presensi.",
            "warning"
        );
        return;
    }

    // 2. Cari jadwal yang dipilih
    const item = daftarJadwal.find((j) => {
        return String(j.hr_jadwal_id || j.jadwal_id) ===
            String(jadwalId);
    });

    if (!item) {
        notifikasi("Jadwal tidak ditemukan.", "error");
        return;
    }

    // 3. Muat master untuk dropdown presensi
    const berhasil = await muatMasterPopupAPI();

    if (!berhasil) {
        return;
    }

    // 4. Isi informasi jadwal
    $("presensiJadwalId").value =
        item.hr_jadwal_id || item.jadwal_id;

    $("presensiNama").textContent =
        item.nama_lengkap ||
        item.pegawai_nama ||
        namaPegawai(item.pegawai_id);

    $("presensiTanggal").textContent =
        formatTanggal(item.tanggal);

    $("presensiRuangan").textContent =
        item.ruangan_nama ||
        item.nama_ruangan ||
        namaRuangan(item.ruangan_id);

    const shift = cariShift(
        item.hr_shift_id ?? item.shift_id
    );

    $("presensiShift").textContent = shift
        ? `${shift.hr_shift_nama || shift.nama} · ` +
          `${formatJam(
              shift.hr_shift_jam_mulai || shift.jam_mulai
          )}–` +
          `${formatJam(
              shift.hr_shift_jam_selesai || shift.jam_selesai
          )}`
        : (
            item.hr_shift_nama ||
            item.shift_nama ||
            "-"
        );

    // 5. Siapkan dropdown status presensi
    isiDropdownStatusPresensi();

    // 6. Isi status, jam, dan keterangan presensi
    // Gunakan fallback nama field agar kompatibel dengan
    // beberapa bentuk response API yang mungkin digunakan.
    const statusPresensiId =
        item.hr_status_presensi_id ??
        item.status_presensi_id ??
        item.presensi_status_id ??
        "";

    const jamMasuk =
        item.jam_masuk ??
        item.presensi_jam_masuk ??
        "";

    const jamPulang =
        item.jam_pulang ??
        item.presensi_jam_pulang ??
        "";

    const keteranganPresensi =
        item.keterangan_presensi ??
        item.presensi_keterangan ??
        item.keterangan ??
        "";

    $("presensiStatus").value =
        statusPresensiId !== null && statusPresensiId !== ""
            ? String(statusPresensiId)
            : "";

    $("presensiJamMasuk").value = jamMasuk || "";
    $("presensiJamPulang").value = jamPulang || "";
    $("presensiKeterangan").value = keteranganPresensi || "";

    // 7. Tampilkan popup
    tampilkanPopup("popupPresensi");
}

async function simpanPresensi() {
    const jadwalId = document.getElementById("presensiJadwalId")?.value;
    const statusId = document.getElementById("presensiStatus")?.value;
    const jamMasuk = document.getElementById("presensiJamMasuk")?.value || null;
    const jamPulang = document.getElementById("presensiJamPulang")?.value || null;
    const keterangan = document.getElementById("presensiKeterangan")?.value || "";

    if (!jadwalId) {
        notifikasi("ID jadwal tidak ditemukan.", "error");
        return;
    }

    if (!statusId) {
        notifikasi("Status presensi wajib dipilih.", "warning");
        return;
    }

    const url = `/api/hrd/jadwal_presensi/presensi/${jadwalId}`;

    async function kirimPresensi(payload) {
        const response = await fetch(url, {
            method: "PUT",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(payload)
        });

        const hasil = await response.json();

        if (!response.ok || hasil.success !== true) {
            throw new Error(hasil.message || "Presensi gagal disimpan.");
        }

        return hasil;
    }

    try {
        // Simpan presensi MASUK
        await kirimPresensi({
            hr_jenis_presensi_id: 1,
            hr_status_presensi_id: Number(statusId),
            jam_masuk: jamMasuk,
            keterangan: keterangan
        });

        // Simpan presensi PULANG
        await kirimPresensi({
            hr_jenis_presensi_id: 2,
            hr_status_presensi_id: Number(statusId),
            jam_pulang: jamPulang,
            keterangan: keterangan
        });

        notifikasi("Presensi masuk dan pulang berhasil disimpan.", "success");

    } catch (error) {
        console.error("Simpan presensi gagal:", error);
        notifikasi(error.message || "Terjadi kesalahan saat menyimpan presensi.", "error");
    }
}


    /* ========================================================
       12. POPUP
       ======================================================== */

    function tampilkanPopup(id) {
        const popup = $(id);
        if (!popup) return;

        popup.classList.remove("hidden");
        popup.style.display = "flex";
    }

    function sembunyikanPopup(id) {
        const popup = $(id);
        if (!popup) return;

        popup.classList.add("hidden");
        popup.style.display = "none";
    }

    function tutupPopupJadwal() {
        sembunyikanPopup("popupJadwal");

        jadwalSedangDiedit = null;
        tanggalAktif = null;
        ruanganAktif = null;
    }

    function tutupPopupPresensi() {
        sembunyikanPopup("popupPresensi");
    }


    /* ========================================================
       13. EVENT LISTENER
       ======================================================== */

    function pasangEventListener() {
        $("btnCari")?.addEventListener(
            "click",
            muatDataJadwal
        );

        $("jadwalShift")?.addEventListener(
            "change",
            perbaruiJamKerja
        );

        $("jadwalPegawai")?.addEventListener("change", () => {
            const pegawai = daftarPegawai.find(
                (p) =>
                    String(p.pegawai_id) ===
                    $("jadwalPegawai").value
            );

            if (pegawai && $("infoRuanganJadwal")) {
                $("infoRuanganJadwal").textContent =
                    namaRuangan(pegawai.ruangan_id);
            }
        });

        // Pencarian pegawai hanya memfilter data yang sudah ada di memori.
        $("cariPegawaiJadwal")?.addEventListener("input", () => {
            isiDropdownPegawai(pegawaiJadwalTerbatasId);
        });

        $("pilihSemuaPegawai")?.addEventListener("change", (event) => {
            const dicentang = event.target.checked;

            document.querySelectorAll(
                "#daftarPegawaiJadwal .checkbox-pegawai-jadwal"
            ).forEach((checkbox) => {
                checkbox.checked = dicentang;
            });
        });

        ["popupJadwal", "popupPresensi"].forEach((id) => {
            const popup = $(id);
            if (!popup) return;

            popup.addEventListener("click", (event) => {
                if (event.target !== popup) return;

                if (id === "popupJadwal") {
                    tutupPopupJadwal();
                } else {
                    tutupPopupPresensi();
                }
            });
        });

        document.addEventListener("keydown", (event) => {
            if (event.key !== "Escape") return;

            tutupPopupJadwal();
            tutupPopupPresensi();
        });
    }


    /* ========================================================
       14. RESET DATA
       ======================================================== */

    function resetData() {
        daftarRuangan = [];
        daftarPegawai = [];
        daftarShift = [];
        daftarStatusPresensi = [];
        daftarJadwal = [];

        // Cache master juga direset jika fungsi ini dipanggil.
        masterPopupDimuat = false;
        promiseMuatMasterPopup = null;

        isiDropdownRuangan();
        isiDropdownPegawai();
        isiDropdownShift();
        isiDropdownStatusPresensi();

        perbaruiLabelPeriode();
        perbaruiRingkasan([]);

        tampilkanKalenderKosong(
            "Jadwal belum ditampilkan",
            "Pilih tanggal awal dan tanggal akhir, lalu klik Tampilkan."
        );
    }


// ========================================================
// HAPUS JADWAL PEGAWAI
// ========================================================
async function hapusJadwalPegawai(jadwalId) {
    if (!bolehHapus()) {
        notifikasi(
            "Anda tidak memiliki hak untuk menghapus jadwal.",
            "warning"
        );
        return;
    }

    // Konfirmasi sebelum mengirim DELETE ke API.
    const konfirmasi = await window.Swal.fire({
        title: "Hapus jadwal pegawai?",
        text: "Jadwal ini akan dihapus jika belum memiliki presensi aktual.",
        icon: "warning",
        showCancelButton: true,
        confirmButtonText: "Ya, hapus",
        cancelButtonText: "Batal",
        reverseButtons: true
    });

    if (!konfirmasi.isConfirmed) return;

    try {
        window.Swal.fire({
            title: "Menghapus jadwal...",
            allowOutsideClick: false,
            allowEscapeKey: false,
            didOpen: () => window.Swal.showLoading()
        });

        const response = await fetch(
            `/api/hrd/jadwal_presensi/jadwal/${encodeURIComponent(jadwalId)}`,
            {
                method: "DELETE",
                credentials: "same-origin",
                headers: {
                    Accept: "application/json"
                }
            }
        );

        const hasil = await response.json().catch(() => ({}));

        // API bisa menolak, misalnya karena presensi sudah tercatat.
        if (!response.ok || hasil.success === false) {
            window.Swal.close();

            await window.Swal.fire({
                title: "Tidak dapat menghapus",
                text:
                    hasil.message ||
                    "Data tidak bisa dihapus karena sudah ada presensi. Harap hubungi admin.",
                icon: "warning"
            });

            return;
        }

        await window.Swal.fire({
            title: "Berhasil",
            text: hasil.message || "Jadwal pegawai berhasil dihapus.",
            icon: "success",
            timer: 1500,
            showConfirmButton: false
        });

        // Fungsi ini ada di file kamu; ambil ulang data dan render kalender.
        await muatDataJadwal();

    } catch (error) {
        console.error("Gagal menghapus jadwal:", error);

        window.Swal.close();

        await window.Swal.fire({
            title: "Error",
            text: "Tidak dapat terhubung ke API hapus jadwal.",
            icon: "error"
        });
    }
}


    /* ========================================================
       15. EKSPOR FUNGSI UNTUK HTML
       ======================================================== */

    

    window.muatDataJadwal = muatDataJadwal;
    window.bukaPopupTambahJadwal = bukaPopupTambahJadwal;
    window.bukaPopupEditJadwal = bukaPopupEditJadwal;
    window.bukaPopupPresensi = bukaPopupPresensi;

    window.simpanJadwal = simpanJadwal;
    window.simpanPresensi = simpanPresensi;

    window.tutupPopupJadwal = tutupPopupJadwal;
    window.tutupPopupPresensi = tutupPopupPresensi;

    window.resetDataJadwalHRD = resetData;

    // Dipertahankan untuk integrasi data dari luar modul.
    window.setDataJadwalHRD = function (data) {
        daftarJadwal = Array.isArray(data) ? data : [];

        const hasilFilter = ambilJadwalTerfilter();

        perbaruiLabelPeriode();
        perbaruiRingkasan(hasilFilter);
        renderKalender(hasilFilter);
    };

    window.setMasterJadwalHRD = function (data = {}) {
        daftarRuangan = Array.isArray(data.ruangan)
            ? data.ruangan
            : [];

        daftarPegawai = Array.isArray(data.pegawai)
            ? data.pegawai
            : [];

        daftarShift = Array.isArray(data.shift)
            ? data.shift
            : [];

        daftarStatusPresensi = Array.isArray(data.status_presensi)
            ? data.status_presensi
            : [];

        masterPopupDimuat = true;
        promiseMuatMasterPopup = null;

        isiDropdownRuangan();
        isiDropdownShift();
        isiDropdownStatusPresensi();

        const container = $("daftarPegawaiJadwal");

        if (container) {
            isiDropdownPegawai(pegawaiJadwalTerbatasId);
        } else {
            isiDropdownPegawai();
        }
    };


    /* ========================================================
       16. INISIALISASI
       ======================================================== */

function init() {
    inisialisasiTanggal();
    pasangEventListener();

    perbaruiLabelPeriode();
    perbaruiRingkasan([]);

    tampilkanKalenderKosong(
        "Jadwal belum ditampilkan",
        "Pilih tanggal awal dan tanggal akhir, lalu klik Tampilkan."
    );

    // Ambil data ruangan saat halaman pertama dibuka.
    muatMasterRuanganAwal();
}

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }

function validasiPegawaiJadwalSebelumSimpan() {
    const container = $("daftarPegawaiJadwal");
    if (!container) return true;

    const barisPegawai = container.querySelectorAll(".jadwal-multi-row");

    for (const baris of barisPegawai) {
        const checkbox = baris.querySelector(".checkbox-pegawai-jadwal");

        // Pegawai yang tidak diceklis dilewati
        if (!checkbox || !checkbox.checked) continue;

        const namaPegawai =
            baris.querySelector(".jadwal-multi-pegawai span")
                ?.textContent.trim() || "Pegawai";

        const selectShift = baris.querySelector(".shift-pegawai-jadwal");
        const selectStatus = baris.querySelector(".status-pegawai-jadwal");
        const areaJam = baris.querySelector(".jadwal-jam-fields");
        const jamMasuk = baris.querySelector(".jam-masuk-pegawai-jadwal");
        const jamPulang = baris.querySelector(".jam-pulang-pegawai-jadwal");
        const keterangan = baris.querySelector(".keterangan-presensi-pegawai");

        // 1. Shift wajib jika pegawai diceklis
        if (!selectShift?.value) {
            Swal.fire({
                icon: "warning",
                title: "Shift Kerja Belum Dipilih",
                text: `Pilih Shift Kerja untuk ${namaPegawai}.`
            }).then(() => {
                selectShift?.focus();
            });

            return false;
        }

        // 2. Status kehadiran boleh kosong
        if (!selectStatus?.value) continue;

        // Periksa apakah kolom jam sedang ditampilkan
        const jamDitampilkan =
            areaJam &&
            getComputedStyle(areaJam).display !== "none";

        // 3. Jika kolom jam tampil, Jam Masuk wajib
        if (jamDitampilkan && !jamMasuk?.value) {
            Swal.fire({
                icon: "warning",
                title: "Jam Masuk Belum Diisi",
                text: `Jam Masuk wajib diisi untuk ${namaPegawai}.`
            }).then(() => {
                jamMasuk?.focus();
            });

            return false;
        }

        // 4. Jika kolom jam tampil, Jam Keluar wajib
        if (jamDitampilkan && !jamPulang?.value) {
            Swal.fire({
                icon: "warning",
                title: "Jam Keluar Belum Diisi",
                text: `Jam Keluar wajib diisi untuk ${namaPegawai}.`
            }).then(() => {
                jamPulang?.focus();
            });

            return false;
        }

        // 5. Jika status kehadiran diisi, Keterangan wajib
        if (!keterangan?.value.trim()) {
            Swal.fire({
                icon: "warning",
                title: "Keterangan Presensi Belum Diisi",
                text: `Keterangan Presensi wajib diisi untuk ${namaPegawai}.`
            }).then(() => {
                keterangan?.focus();
            });

            return false;
        }
    }

    return true;
}

})();
