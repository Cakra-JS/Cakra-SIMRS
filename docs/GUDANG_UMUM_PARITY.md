# Pemetaan Alur Gudang Umum Lama ke Flask

Sumber PHP: `REVAMP/develope-rspmc/protected/`. Sumber fungsi database: backup lokal `Databases/dbsmarthelthNew.sql`, dibaca melalui `pg_restore --schema-only`; backup tersebut tidak diimpor ke database aplikasi baru.

## Aturan operasional yang diimplementasikan

| Perilaku | Sumber lama | Implementasi baru / verifikasi |
|---|---|---|
| Master dan klasifikasi barang | `modules/gudangUmum/controllers/*MGUController.php`, master global | `public.gu_barang_mst`, `public.gu_barang_referensi_mst`, form klasifikasi dan barang |
| Supplier, ruangan, pengguna | Master lintas modul | Memakai master Flask bersama, tanpa menduplikasi identitas |
| Dokumen rencana/penawaran/permintaan/pembelian tidak menambah stok | Controller induk Pengadaan/Gudang Farmasi | Dokumen dan referensi tersimpan; stok berubah saat penerimaan |
| Pesanan unit dan sisa permintaan | `PesanbarangTController`, `MutasibrgTController::actionIndex` | Referensi detail dan validasi akumulasi mutasi; diuji pemenuhan sebagian |
| Penerimaan membuat inventaris masuk | `TerimapersediaanTController::actionIndex` | Satu inventaris sumber untuk setiap detail penerimaan |
| Satu pembelian ditandai penerimaan | Kondisi `terimapersediaan_id is null` | Penerimaan kedua dari pembelian sama ditolak; diuji |
| Mutasi langsung mengubah stok sebelum persetujuan | `MutasibrgTController::actionIndex`, `actionPenyetujuanMutasi` | Dua sisi perpindahan atomik; persetujuan hanya mencatat aktor/riwayat; diuji |
| Urutan pengeluaran berdasarkan ID inventaris masuk | `InventarisasiruanganT::cekStokInRuanganAktif` | Alokasi berdasarkan `public.gu_stok_trx.id ASC`, bukan kedaluwarsa; diuji lintas harga |
| Pemakaian mengurangi stok ruangan | `InventarisasiruanganT::simpanStokPemakaian` | Catatan keluar bertaut ke sumber; diuji |
| Retur terkait inventaris penerimaan asal | `ReturpenerimaanTController::actionIndex` | Pemilihan sumber penerimaan wajib dan pengurangan terbatas sumber tersebut |
| Satu penandaan retur per detail | Penyaringan `retpendetail_id is null` | Retur kedua untuk detail sama ditolak; diuji |
| Pembatalan mutasi menggunakan sisa stok tujuan | `InventarisasiruanganT::batalStokMutasi` | Dokumen kompensasi dan pengembalian asal; diuji setelah sebagian barang digunakan |
| Satu proses pembatalan mutasi | Pemeriksaan jumlah `BatalmutasibrgT` pada halaman lama | Pembatalan kedua ditolak |
| Form inventarisasi tidak mengubah saldo | `FormInventarisasiBarangController` | Form tersimpan tanpa pergerakan stok; diuji |
| Jenis Stok Awal dan Penyesuaian | `InventarisasiBarangController` | Kondisi Baik memakai selisih; Rusak/Dalam Perbaikan mengeluarkan jumlah fisik; diuji |
| Jurnal mutasi/pemakaian memakai HPP master | `saveJurnalDetail` pada controller mutasi/pemakaian | `public.gu_barang_mst.hpp * qty`, terpisah dari harga riwayat inventaris |
| Penerimaan berfaktur memicu jurnal saat aktif | `set_afterterimapersediaan_fix` | Memerlukan nomor dan tanggal faktur, mapping jenis barang, serta jurnal otomatis aktif |
| PPh retur dijumlahkan, bukan dikurangkan | `ReturpenerimaanTController::saveJurnalDetailFaktur` | Total netto + PPN + PPh; debit total dan kredit masing-masing komponen |
| Fast/slow menggunakan seluruh stok keluar | `GUInventarisasiruanganT::searchLaporanFastMoving/SlowMoving` | Total keluar periode; slow hanya jumlah positif dan urutan naik |

## Batas kesetaraan yang masih harus ditutup

Implementasi ini **belum boleh dinyatakan 100% identik dengan seluruh modul lama**. Area berikut belum memiliki bukti kesetaraan lengkap:

1. **Controller warisan lintas modul.** Permintaan penawaran/pembelian GU lama mewarisi proses obat/alkes dari Gudang Farmasi, sedangkan rencana dan pembelian barang mewarisi Pengadaan. Form baru menggunakan barang umum. Konversi kemasan, perhitungan rencana bulanan, rincian otorisasi per sumber dana, serta seluruh variasi bidang pada form induk lama belum dipindahkan satu per satu.
2. **Akuntansi penuh.** Jurnal baru masuk ke tabel akuntansi Flask dan dapat diperiksa total debit/kreditnya. Struktur lama memiliki periode rekening, closing, rekening bertingkat, konfigurasi penyesuaian, uang muka, hutang supplier, serta grouping jurnal yang berbeda. Penyamaan semua efek tersebut memerlukan pemetaan COA dan skenario penerimaan/retur/inventarisasi pada konfigurasi rumah sakit. Mapping GU baru belum diisi dengan rekening produksi.
3. **Fitur obat/alkes dalam GU.** Controller GU lama untuk pemesanan, mutasi, pemakaian, dan laporan obat/alkes mewarisi Gudang Farmasi/Apotek. Implementasi farmasi aplikasi baru tetap tersedia, tetapi belum dibuktikan identik dengan semua pintasan GU lama.
4. **Fitur pendamping lintas modul.** Pengajuan bahan makanan, cuti, lembur, informasi gaji, dan administrasi pegawai bukan salinan baru di GU. Belum dipetakan seluruh route dan perilaku warisannya.
5. **Notifikasi eksternal dan cetakan.** Notifikasi internal disimpan secara atomik. Pengiriman SMS dan format cetakan rumah sakit lama belum direplikasi. Cetak dokumen saat ini memakai browser; laporan menyediakan CSV.
6. **Data operasional.** Master barang, saldo, referensi, mapping, dan dokumen lama tidak dimigrasikan oleh penambahan modul ini. Data Gudang Umum baru dimulai kosong.

## Perbedaan integritas yang dibuat eksplisit

- Pengeluaran stok tidak dibiarkan berhasil sebagian ketika sumber stok kurang. Helper pemakaian lama dapat selesai tanpa memeriksa sisa alokasi. Implementasi baru me-rollback seluruh transaksi pada kondisi tersebut.
- Flag `krngistokumum` dan `isstokumumminus` disimpan untuk pemetaan konfigurasi lama, tetapi tidak mengizinkan pengeluaran tanpa sumber stok yang cukup. Keduanya belum mereplikasi semua cabang lama.
- Stok Awal dengan kondisi rusak/perbaikan tidak diizinkan menghasilkan stok masuk negatif. Kondisi tersebut diproses melalui Penyesuaian.
- Transaksi stok tersimpan tidak diedit atau dihapus langsung melalui CRUD generik. Koreksi memakai retur, pembatalan mutasi, atau inventarisasi; beberapa action CRUD lama memungkinkan perubahan yang tidak membalik stok.
- Nomor dokumen menggunakan sequence baru yang aman terhadap transaksi bersamaan, bukan format `MyGenerator` lama.
- Otorisasi server dan CSRF diterapkan. Bypass pemeriksaan akses pada controller lama tidak disalin.

Semua perbedaan di atas harus diperhitungkan dalam penerimaan hasil revamp. Pengujian yang lulus membuktikan skenario yang dicakup, bukan kesetaraan total semua controller dan konfigurasi lama.
