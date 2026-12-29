# Pemetaan kode lama → implementasi baru

Sumber Yii: `REVAMP/develope-rspmc/protected/modules/pemulasaranJenazah`.
Implementasi baru tidak bergantung pada controller/model radiologi lama.

| Fungsi lama | Implementasi baru |
|---|---|
| PasienRD/PasienRI, MasukPenunjangJenazah | Pencarian kunjungan, catatan meninggal, penerimaan internal, tautan daftar RD/RI |
| MasukKamarJenazah | Penerimaan memakai kematian aktif yang sama, tanpa membuat transaksi pulang kedua |
| PendaftaranPemulasaranJenazah | Pendaftaran eksternal memakai pasien/kunjungan bersama, penanggung jawab dan rujukan episode |
| DaftarPasien | Daftar/filter/pagination episode, detail riwayat, pembatalan dengan audit |
| TindakanPelayanan | Tarif/komponen dari master, pelaksana, bahan tambahan dan paket BMHP, FIFO serta retur |
| AmbilJenazah | Pengambilan per episode, barang pasien, bukti cetak, koreksi, notifikasi unit asal |
| SuratKeterangan | Surat bernomor unik, snapshot, cetak ulang dan penanda arsip batal |
| PasienMeninggal/BatalMeninggal | Daftar kematian aktif, koreksi dependensi, pemulihan pasien/pulang/inap/bed |
| PemesananAmbulansTPJ/PemakaianMobil | Kendaraan, pengemudi, pelaksana, pemesanan, realisasi, biaya/bahan pada kunjungan |
| PesanbarangTPJ/MutasibrgTPJ/PemakaianbarangTPJ | Modul Gudang Umum yang sama; tautan layanan dari Logistik Unit |
| PemesananObatAlkesPJ/MutasiObatAlkesPJ | Permintaan farmasi unit menjadi mutasi farmasi, tanpa ledger stok paralel |
| PemakaianObatPJ/InformasiStok/KartuStok | Pemakaian operasional farmasi bersama; stok/kartu stok ruangan pada Logistik |
| PengajuanPerawatanPJ | Service dan tabel linen unit bersama, status pengajuan/proses/selesai/batal |
| PegawaiM/RuanganpegawaiMPJ | Master HRD yang sama dan pemetaan ruangan pegawai |
| RencanaLemburTPJ/RealisasiLemburTPJ | Rencana/realisasi/batal lembur unit bersama; tautan presensi HRD |
| TindakanRuanganPJ/InformasiTarif | Master tarif dan pemetaan ruangan pada Admin; pilihan tindakan dibatasi hasil pemetaan |
| ModuleDashboardPJ | Jumlah diterima, belum/sudah diambil, internal/eksternal per periode |
| LaporanController/LaporanPelaksanaTindakanPJ | Register, sensus, kunjungan, cara masuk, penyakit, bahan, jasa/komponen, biaya, tagihan terhubung pembayaran, pembayaran kunjungan |
| LoginpemakaiK | Session dan pengaturan pengguna aplikasi baru |

Perbedaan yang disengaja:

- Tindakan awal/karcis eksternal dicatat sesudah penerimaan melalui halaman pelayanan,
  sehingga hanya ada satu jalur perhitungan tarif dan paket bahan. Karcis dapat
  dikonfigurasi sebagai tindakan pada master tarif.
- Cetakan baru memakai template aplikasi baru, bukan salinan tata letak Yii.
- Tidak memindahkan fitur dashboard generik seperti to-do/map atau SMS gateway Yii.
  Notifikasi pengambilan tetap tersedia di aplikasi pada unit asal.
- Jasa dilaporkan dari snapshot komponen tarif; kas kunjungan tidak diasumsikan dapat
  dialokasikan persis ke unit karena skema pembayaran lama tidak menyimpan alokasi kas per item.
- Tidak mengimpor riwayat lama. Tidak membuat dokter fiktif atau menambahkan syarat
  wajib lunas pada pengambilan.
