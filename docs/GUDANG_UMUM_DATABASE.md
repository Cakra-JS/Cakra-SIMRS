# Penamaan Database Gudang Umum

Seluruh tabel Gudang Umum berada di schema `public` dengan prefix **`gu_`**. Migrasi **004** memindahkan schema, lalu migrasi **005** menambahkan prefix pada seluruh tabel, view, index, constraint, dan sequence milik modul. Akhiran tetap menunjukkan fungsi: `*_mst`, `*_trx`, `*_detail`, `*_map`, dan `*_log`; konfigurasi memakai `gu_config`.

| Nama sebelumnya | Nama sekarang |
|---|---|
| `gu.barang` | `public.gu_barang_mst` |
| `gu.referensi` | `public.gu_barang_referensi_mst` |
| `gu.dokumen` | `public.gu_dokumen_trx` |
| `gu.detail` | `public.gu_dokumen_detail` |
| `gu.inventaris` | `public.gu_stok_trx` |
| `gu.konfigurasi` | `public.gu_config` |
| `gu.akses_ruangan` | `public.gu_users_ruangan_map` |
| `gu.mapping_jurnal` | `public.gu_jurnal_map` |
| `gu.audit` | `public.gu_audit_log` |
| `gu.notifikasi` | `public.gu_notifikasi_trx` |
| `gu.migrasi` | `public.gu_migrasi_log` |
| `gu.stok` (view) | `public.gu_stok` (view) |

`gu_dokumen_trx` tetap menyimpan berbagai jenis dokumen melalui kolom `jenis`; pemindahan ini tidak memecah maupun menggabungkan data transaksi. `gu_stok_trx` menyimpan riwayat masuk/keluar, sementara view `gu_stok` menyajikan saldo agregat per barang dan ruangan.

## Pelaksanaan migrasi

Gunakan runner, baik untuk instalasi baru maupun database yang sudah terpasang:

```powershell
.\.venv\Scripts\python.exe scripts/migrate_gudang_umum.py
```

Migrasi 001–004 dipertahankan sebagai riwayat pemasangan sebelumnya. Migrasi 004 melakukan `ALTER TABLE ... SET SCHEMA`, kemudian migrasi 005 melakukan `RENAME`, termasuk penyesuaian nama constraint, index, dan sequence. Kolom, ID, kepemilikan sequence, foreign key, dan dependensi view dipertahankan.

Runner memeriksa ledger migrasi yang tersedia, termasuk lokasi lama sebelum migrasi 004. Migrasi yang sudah diterapkan dilewati. Menjalankan runner berulang tidak membuat kembali schema `gu`. Jangan menjalankan SQL 001 saja pada database yang sudah menerapkan 004.

Referensi `source_table='gu.detail'` pada jurnal yang sudah tersimpan diubah menjadi `source_table='gu_dokumen_detail'`. Query layanan, API, dan pengujian menggunakan nama baru. Kontrak API dan alur bisnis tetap sama.

Schema `gu` dihapus hanya ketika kosong; tidak ada `DROP ... CASCADE`. Migrasi menolak proses jika nama sumber dan tujuan keduanya sudah ada, sehingga tidak menggabungkan data secara diam-diam.

## Verifikasi

- Backup penuh database dibuat sebelum migrasi di `database/backups/`, yang dikecualikan dari Git.
- Jumlah baris, digest isi, dan OID seluruh tabel dibandingkan sebelum/sesudah migrasi. Tambahan entri migrasi 004/005 diperiksa terpisah.
- Pengujian integrasi memeriksa transaksi dan saldo menggunakan tabel di `public`.
- Pengujian browser pada database sementara juga menyiapkan fixture schema lama yang berisi data terkait, lalu memeriksa OID tabel, digest isi, sequence, dan referensi jurnal setelah pemindahan.

Dokumentasi operasional ada di [GUDANG_UMUM.md](GUDANG_UMUM.md). Batas kesetaraan terhadap aplikasi lama tetap tercatat di [GUDANG_UMUM_PARITY.md](GUDANG_UMUM_PARITY.md).
