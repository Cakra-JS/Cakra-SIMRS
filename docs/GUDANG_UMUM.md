# Modul Gudang Umum

Implementasi Flask di `smart_klinik`, menggunakan database `smart_klinik_revamp` pada PostgreSQL lokal port 5434. Tabel modul berada dalam schema `public`; pengguna, role, ruangan, supplier, menu, dan jurnal memakai tabel aplikasi yang sudah ada.

## Menjalankan

Jalankan dari folder `REVAMP_SIDIK/smart_klinik` di PowerShell:

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe scripts/migrate_gudang_umum.py
.\.venv\Scripts\python.exe cakra.py
```

Buka `http://localhost:7000/login`, kemudian pilih **Gudang Umum**. Halaman awal modul berada di `/gudang_umum/`. Untuk instalasi lokal ini, virtual environment dan migrasi sudah disiapkan.

Migrasi bersifat aditif dan dapat dijalankan kembali. Migrasi menambahkan tabel Gudang Umum di schema `public`, menu, akses untuk role Admin/Administrator, dan ruangan Gudang Umum. Migrasi tidak menyalin data pasien maupun menambahkan stok contoh.

## Pengaturan awal

Pemetaan nama tabel dan prosedur upgrade tersedia di [GUDANG_UMUM_DATABASE.md](GUDANG_UMUM_DATABASE.md).

1. Periksa ruangan Gudang Umum pada menu **Konfigurasi dan Jurnal**.
2. Buat klasifikasi yang diperlukan: bidang, golongan, kelompok, subkelompok, subsubkelompok, jenis barang, satuan, pemilik, dan sumber dana.
3. Isi Master Barang, termasuk harga, HPP jurnal, satuan, jenis, dan stok minimum. Supplier menggunakan master bersama aplikasi.
4. Atur izin modul/menu melalui administrasi pengguna yang sudah ada. Pengguna selain administrator juga perlu diberi akses ruangan pada konfigurasi modul.
5. Jika memakai jurnal otomatis, isi mapping per jenis barang dan transaksi terlebih dahulu. Penerimaan berfaktur dan transaksi lain yang membutuhkan mapping ditolak secara utuh bila mapping belum lengkap.
6. Catat persediaan melalui penerimaan atau inventarisasi **Stok Awal**. Saldo awal bukan data contoh dan harus diisi sesuai kondisi sebenarnya.

## Alur operasional

### Pengadaan dan penerimaan

Rencana kebutuhan dapat dijadikan referensi penawaran, permintaan pembelian, atau pembelian sesuai pilihan formulir. Referensi tidak dipaksakan sebagai rantai wajib untuk seluruh transaksi. Dokumen perencanaan tidak menambah stok.

Penerimaan dapat dibuat langsung atau mengacu pembelian. Detail referensi harus sesuai barang dan jumlah sisanya. Pembelian hanya dapat ditautkan satu kali ke penerimaan, mengikuti penandaan `terimapersediaan_id` pada aplikasi lama. Penerimaan menyimpan catatan inventaris baru per barang pada ruangan aktif.

### Pesanan dan distribusi

Unit memilih ruangannya, membuat pesanan, dan memilih gudang tujuan. Gudang membuka menu mutasi dari ruangan gudang, memilih pesanan, kemudian menentukan jumlah yang dipenuhi. Jumlah mutasi dapat lebih kecil dari jumlah pesanan; sisa permintaan dapat dipenuhi pada mutasi berikutnya.

Mutasi langsung mencatat stok keluar dari asal dan stok masuk pada tujuan saat disimpan. Aksi mengetahui/menyetujui dicatat terpisah dan tidak mengulang perpindahan stok. Mutasi tanpa referensi pesanan juga tersedia.

### Pemakaian

Unit memilih ruangan aktif dan mencatat jumlah pemakaian. Pengeluaran mengalokasikan persediaan berdasarkan ID inventaris masuk menaik. Setiap pengeluaran menyimpan referensi inventaris asal beserta harga sumber.

### Retur penerimaan

Pilih penerimaan asal dan detail yang dikembalikan. Stok dikurangi dari inventaris penerimaan tersebut, bukan dari penerimaan lain. Satu detail penerimaan hanya dapat ditandai retur satu kali, sebagaimana `retpendetail_id` pada alur lama. Jumlah dapat lebih kecil daripada jumlah penerimaan.

### Pembatalan

Dokumen perencanaan/pesanan/pembelian dapat dibatalkan selama belum digunakan transaksi lanjutan. Pembatalan mutasi menggunakan dokumen kompensasi: stok tujuan dari mutasi yang sama dikurangi dan stok asal dikembalikan. Pembatalan ditolak bila stok tujuan yang terkait tidak cukup. Sesuai alur halaman lama, satu mutasi hanya memiliki satu proses pembatalan. Riwayat tidak dihapus.

### Inventarisasi

Form inventarisasi menyimpan daftar pemeriksaan tanpa memengaruhi stok. Inventarisasi dapat merujuk formulir tersebut.

- **Stok Awal:** membentuk persediaan masuk dengan kondisi Baik.
- **Penyesuaian, kondisi Baik:** selisih fisik lebih besar menambah persediaan; selisih lebih kecil mengurangi persediaan sumber.
- **Penyesuaian, kondisi Rusak/Dalam Perbaikan:** jumlah fisik dikeluarkan dari stok sumber, mengikuti rumus pada controller lama.

Hasil pemeriksaan dicatat terhadap inventaris asal, bukan hanya saldo agregat per barang.

## Laporan

- Informasi stok dan nilai saat ini, serta stok minimum per ruangan.
- Kartu stok dengan sumber transaksi, masuk, keluar, dan saldo berjalan. Saldo tetap memperhitungkan transaksi sebelum tanggal awal filter.
- Laporan persediaan periode: saldo awal, masuk, keluar, saldo akhir, dan nilai akhir.
- Laporan transaksi per periode dan jenis, termasuk pembatalan mutasi.
- Fast moving: seluruh jumlah stok keluar, diurutkan terbesar. Slow moving: jumlah keluar positif, diurutkan terkecil. Tersedia filter tipe barang.
- CSV pada laporan serta cetak rincian dokumen melalui browser.

## Integritas dan izin

Semua perubahan header, detail, stok, jurnal, audit, dan notifikasi dilakukan dalam transaksi database yang sama. Mutasi modul diserialkan dengan advisory lock untuk menjaga saldo dan sisa referensi. Kunci permintaan mencegah pengiriman ulang formulir menggandakan stok.

Izin view/add/edit/delete diperiksa pada server. Perubahan data membutuhkan token CSRF. Semua angka transaksi menggunakan Decimal. Data referensi, ruangan, jumlah, status, dan sumber inventaris diperiksa sebelum proses diselesaikan.

## Verifikasi

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
node --check static/js/gudang_umum.js
```

Pengujian integrasi menggunakan transaksi yang di-rollback agar data uji tidak tersimpan pada database aplikasi. ID sequence tetap dapat maju.

Pemeriksaan browser tambahan memerlukan `pip install playwright` dan Microsoft Edge:

```powershell
# Aplikasi lokal harus berjalan pada port 7000; pemeriksaan halaman bersifat read-only.
.\.venv\Scripts\python.exe scripts/check_gudang_umum_ui.py

# Membuat database sementara untuk menguji transaksi dari browser, lalu menghapus database uji.
.\.venv\Scripts\python.exe scripts/test_gudang_umum_e2e.py
```

Lihat [GUDANG_UMUM_PARITY.md](GUDANG_UMUM_PARITY.md) untuk pemetaan sumber lama dan batas kesetaraan. Tersedianya menu bukan bukti bahwa seluruh perilaku aplikasi lama sudah identik.
