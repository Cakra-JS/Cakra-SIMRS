# Modul Pemulasaraan Jenazah

Implementasi Flask/PostgreSQL untuk transaksi baru. URL utama: `/pemulasaraan_jenazah/`.
Tidak melakukan impor riwayat Yii dan tidak mengirim data kematian ke SATUSEHAT.

## Struktur kode

- `routes/pemulasaraan_jenazah_route.py`: halaman web dan cetakan.
  RBAC mengikuti pola Klinik/Rawat Inap: `Permission(can_add, can_edit, can_delete)`,
  `load_permissions(role_id, menu_route)`, dan `load_menu(role_id, modul_id)`.
- `routes/api/pemulasaraan_jenazah/pemulasaraan_jenazah.py`: endpoint API JSON dan guard API.
- `routes/api/pemulasaraan_jenazah/_common.py`: helper transaksi database dan permission bersama.
  Guard halaman/API memeriksa hak lihat dan akses modul; hak operasi diambil melalui
  `load_permissions()` yang sama dengan halaman web. Menu hanya memuat `can_view=true`.
- `services/pemulasaraan_jenazah.py` dan `services/pemulasaraan_jenazah_queries.py`:
  aturan bisnis dan query data. Blueprint web dan API diimpor terpisah di `cakra.py`.

## Menjalankan dan konfigurasi awal

Jalankan dari direktori `smart_klinik`:

```powershell
.venv/Scripts/python.exe -m pip install -r requirements.txt
.venv/Scripts/python.exe scripts/migrate_pemulasaraan_jenazah.py
.venv/Scripts/python.exe cakra.py
```

Migrasi 006–009 sudah diterapkan pada database lokal yang ditunjuk `Config`. Runner
memakai advisory lock dan ledger `pj_migrasi_log`; menjalankannya kembali tidak
mengulang migrasi. Migrasi lain seperti Gudang Umum tetap memakai runner masing-masing.

1. Admin membuka **Master Ruangan**, membuat/memilih ruangan jenazah dengan instalasi
   dan kelas pelayanan yang sesuai. Tidak ada ruangan, tarif, dokter, atau data pasien
   fiktif yang dibuat untuk pemakaian operasional.
2. Aktifkan ruangan melalui **Pemulasaraan Jenazah → Konfigurasi dan Paket BMHP → Ruangan**.
3. Di **Master Tarif**, petakan tindakan ke ruangan tersebut, isi tarif sesuai kelas dan
   cara bayar, serta komponen tarif. Untuk bahan yang ditagihkan terpisah, isi
   **Tarif BMHP** dengan tindakan tarif untuk satu satuan bahan.
4. Bila diperlukan, atur **Paket BMHP** per tindakan. Jumlah paket dikalikan jumlah
   tindakan; bahan termasuk harga paket harus memakai `ditagihkan=false`.
5. Isi kendaraan untuk ambulans dan petakan pegawai ruangan. Master pegawai tetap
   `pegawai_mst`; pemetaan dari halaman Pegawai dan Lembur memperbarui master yang sama.
6. Migrasi memberi akses awal hanya kepada role bernama **Admin**. Untuk petugas,
   berikan `role_modul_map`, permission menu pada `role_menu_map`, dan akses ruangan
   pada `role_klinik_map`. Ruangan asal RD/RI dan ruangan jenazah harus termasuk
   hak petugas yang melakukan penerimaan internal. Login ulang untuk menyegarkan menu.

Default ini sengaja tidak memilih ruang klinik/RI yang sudah ada sebagai kamar jenazah.

## Alur operasional

- **Internal:** cari kunjungan RD/RI, catat atau gunakan catatan meninggal yang ada,
  kemudian terima pada ruangan jenazah. Waktu meninggal dan penerimaan terpisah.
  Kunjungan dan ruangan asal tetap dipertahankan. Catatan meninggal membuat transaksi
  pulang MENINGGAL dan menutup kamar/bed RI yang masih aktif.
- **Eksternal:** cari RM dahulu atau isi pasien baru; kunjungan dibuat melalui service
  pendaftaran bersama. Dokter boleh kosong. Penanggung jawab, rujukan, cara bayar,
  penjamin, dan waktu dicatat. Pasien dengan kunjungan aktif diarahkan ke penerimaan internal.
- **Pelayanan:** tindakan memakai tarif aktif dari server, bukan harga dari browser.
  Tindakan, komponen, bahan paket/tambahan, FIFO, dan audit disimpan dalam satu transaksi.
- **Pengambilan:** identitas pengambil, hubungan, alamat, waktu, dan barang pasien
  disimpan atomik. Barang boleh kosong. Status tagihan terlihat, tetapi **tidak wajib lunas**.
  Episode boleh langsung diserahkan dari DITERIMA tanpa tindakan.
- **Surat:** nomor urut unik dibuat server; snapshot pasien, dokter, dan rumah sakit
  disimpan. Cetak ulang menggunakan dokumen yang sama; surat batal diberi penanda arsip.
- **Ambulans:** DIPESAN → BERANGKAT → SELESAI. Biaya dan bahan dicatat ketika berangkat,
  terhubung ke kunjungan episode. Pemesanan boleh dibatalkan sebelum berangkat.
  Kendaraan dan pengemudi yang sedang berangkat tidak boleh dipakai perjalanan lain.
  Pengantaran dapat berlangsung setelah serah terima; status pengambilan tidak berubah.
- **Logistik:** permintaan farmasi dapat dipenuhi menjadi `obat_mutasi_trx` melalui
  service unit bersama dan trigger FIFO yang sama. Pemenuhan memerlukan permission
  tambah mutasi farmasi serta akses kedua ruangan. Barang umum memakai pesanan,
  mutasi, pemakaian, stok, dan kartu stok Gudang Umum yang sudah ada.
- **Linen/lembur:** tabel dan service unit bersama mendukung pengajuan/proses/selesai
  linen serta rencana/realisasi lembur. Pegawai ruangan dan jadwal/presensi terhubung ke HRD.

Status pelayanan: DITERIMA → DALAM_PELAYANAN → DISERAHKAN; cabang DIBATALKAN.
Status tersebut independen dari pembayaran dan catatan kematian. Semua waktu formulir
adalah WIB. Timestamp klinis disimpan sebagai waktu lokal Jakarta sesuai skema lama;
timestamp audit menyimpan `timestamptz`.

## Integritas, pembatalan, dan integrasi

- Semua POST memerlukan session aktif, permission operasi, CSRF, serta UUID `request_key`.
  Advisory lock dan fingerprint mencegah kiriman ulang menghasilkan transaksi ganda.
  Payload berubah dengan kunci sama ditolak. Episode dikunci saat diproses.
- Unique index melindungi kematian aktif per pasien/kunjungan, episode per kematian,
  pengambilan aktif, dan surat aktif. Permission ruangan diperiksa pada server.
- Tagihan menggunakan `kunjungan_detail` dan `kunjungan_detail_komponen`; pembayaran
  tetap `pembayaran_kunjungan_trx`. Bahan ditagihkan sebagai tindakan tarif bahan
  dengan jumlah invoice satu dan harga tarif × kuantitas bahan, sehingga kuantitas
  bahan pecahan tetap didukung tanpa mengubah kolom jumlah tindakan yang integer.
- Kunjungan/tindakan/komponen mengizinkan dokter kosong. Query kasir memakai LEFT JOIN
  dokter dan penjamin agar kunjungan eksternal tetap muncul. Nomor antrean eksternal
  bernilai 0 untuk melewati generator antrean dokter; nomor kunjungan tetap dari generator lama.
- Pembatalan item yang sudah terhubung pembayaran ditolak, termasuk pembayaran sebagian.
  Koreksi pembayaran dilakukan oleh kasir terlebih dahulu. Pembatalan pelayanan
  menetralkan nilai item kasir, menyimpan snapshot tarif/komponen, dan tidak menghapus riwayat.
- Pembatalan bahan membuat retur kompensasi per batch ke stok asal. Log FIFO tidak
  dihapus; view kartu stok menambahkan retur. Item paket dibatalkan bersama tindakan asal.
- Koreksi pengambilan membuka kembali pelayanan dan menandai bukti lama sebagai batal.
  Surat dibatalkan terpisah. Koreksi meninggal baru dapat dilakukan setelah dependensi
  aktif dikoreksi; transaksi pulang dibatalkan secara logis dan tanggal meninggal/status
  sebelumnya dipulihkan. Pemulihan bed ditolak bila bed sudah digunakan lagi.
- Notifikasi ke unit asal ditulis setelah commit serah terima. Kegagalan dicatat di log;
  pembacaan notifikasi RD/RI mencoba kembali notifikasi yang belum terbentuk. Tidak ada
  pengiriman pesan ke layanan eksternal. Daftar RD/RI menampilkan informasi tersebut.
- Trigger melindungi invoice/bahan PJ dari penghapusan langsung melalui endpoint lama.
  Trigger mutasi farmasi diperbaiki untuk mengunci batch ketika alokasi, mempertahankan
  kontrak log mutasi dan stok yang digunakan modul farmasi.

## API utama

Prefix `/api/pemulasaraan_jenazah`; GET mengembalikan JSON, nilai uang/kuantitas berupa
string desimal. Kesalahan bisnis 400, session 401, permission/CSRF 403, konflik constraint 409.

| Area | Endpoint |
|---|---|
| Referensi | `GET /options`, `/search?q=...`, `/patients?q=...` |
| Kematian | `GET/POST /deaths`, `POST /deaths/{id}/correct` |
| Penerimaan | `POST /receive`, `/external` |
| Episode | `GET /episodes`, `/episodes/{id}`, `POST /episodes/{id}/cancel` |
| Pelayanan | `POST /episodes/{id}/actions`, `/materials`, `/actions/{item}/cancel`, `/materials/{item}/cancel` |
| Pengambilan | `POST /episodes/{id}/pickup`, `/pickup/cancel` |
| Surat | `POST /episodes/{id}/certificates`, `/certificates/{surat}/cancel` |
| Ambulans | `POST /episodes/{id}/ambulance`, `/ambulance/{pemesanan}` |
| Logistik | `GET /stock`, `/stock-card`, `GET/POST /supply`, `POST /supply/{id}` |
| Pendukung | `GET/POST /support/linen`, `/support/pegawai`, `POST /support/{jenis}/{id}`, `/support/pegawai/map` |
| Konfigurasi | `GET /configuration`, `POST /configuration/{ruangan,kendaraan,paket,tarif_bmhp,hapus_paket}` |
| Informasi | `GET /dashboard`, `/reports/{jenis}`, `/notifications` |

Daftar episode menerima `start_date`, `end_date`, `q`, `status`, `ruangan_id`, `page`,
dan `limit` maksimal 100. `context` menentukan permission halaman daftar/detail
(`pelayanan`, `pengambilan`, `surat`, `ambulans`). Cetakan tersedia di
`/pemulasaraan_jenazah/cetak/{surat|pengambilan}/{id}` dan tetap memeriksa permission.

## Laporan dan rekonsiliasi

Register, sensus harian, kunjungan, cara masuk, sepuluh besar penyakit dari diagnosis
utama, bahan, jasa/komponen per pelaksana, biaya, pendapatan ruangan, dan penerimaan
kunjungan tersedia di halaman Laporan. Mendukung cetak dan CSV yang menetralkan formula.

Filter periode laporan mengikuti **tanggal penerimaan episode**. Sensus menghitung
saldo awal, masuk, diambil, dan saldo akhir pada tanggal harian. Episode batal tidak
dihitung. Laporan biaya/pendapatan memakai nilai tagihan PJ; nilai item yang terhubung
pembayaran **bukan** bukti bahwa seluruh nominal item sudah diterima tunai. Laporan
**Penerimaan Kunjungan Terkait** menampilkan pembayaran nyata seluruh kunjungan
(termasuk unit asal), dihitung sekali per pembayaran dan tidak dilabeli sebagai kas
khusus ruang jenazah. Jangan menjumlahkannya dengan nilai tagihan sebagai pendapatan baru.

## Verifikasi dan rilis

```powershell
.venv/Scripts/python.exe -m unittest discover -s tests -v
.venv/Scripts/python.exe scripts/check_pemulasaraan_jenazah_ui.py
node --check static/js/pemulasaraan_jenazah.js
```

Tes integrasi memakai PostgreSQL lokal dan rollback seluruh fixture klinis. Tes
browser memerlukan paket pengembangan `playwright` dan Microsoft Edge terpasang.
Tes
konkurensi menyimpan lalu membersihkan metadata request sementara saja. Browser QA
menjalankan server sementara dengan fixture yang di-rollback, memeriksa 13 halaman,
tindakan+bahan, surat, pengambilan dengan barang tanpa lunas, cetak, dan layar mobile.
Screenshot tersimpan di `docs/screenshots/pemulasaraan_jenazah_*.png`.

Untuk lingkungan lain: terapkan migrasi di staging, lengkapi master, berikan permission
ke unit pengguna awal, lalu lakukan UAT RD/RI, kasir, farmasi, dan serah terima. Perluasan
permission dilakukan setelah rekonsiliasi stok/tagihan dan UAT. Monitor log
`Pemulasaraan Jenazah database error`, `PJ handover notification pending`, audit,
duplikasi, serta retur. Menonaktifkan akses modul tidak menghapus transaksi atau
membalik migrasi. Belum dilakukan deployment ke staging/produksi pada pekerjaan ini.
