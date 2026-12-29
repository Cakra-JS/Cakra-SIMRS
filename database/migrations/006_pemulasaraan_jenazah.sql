BEGIN;
SELECT pg_advisory_xact_lock(729006);
CREATE TABLE IF NOT EXISTS pj_migrasi_log(versi text PRIMARY KEY, diterapkan timestamptz NOT NULL DEFAULT now());
ALTER TABLE pasien_mst ADD COLUMN IF NOT EXISTS tanggal_meninggal timestamp;
ALTER TABLE kunjungan_trx ALTER COLUMN dokter_id DROP NOT NULL;
ALTER TABLE kunjungan_detail ALTER COLUMN dokter_id DROP NOT NULL;
ALTER TABLE kunjungan_detail_komponen ALTER COLUMN dokter_id DROP NOT NULL;
CREATE TABLE pj_ruangan_map(ruangan_id integer PRIMARY KEY REFERENCES ruangan_mst, aktif boolean NOT NULL DEFAULT true);
CREATE TABLE pj_kematian_trx(
 kematian_id bigserial PRIMARY KEY, pasien_id integer NOT NULL REFERENCES pasien_mst,
 kunjungan_id bigint NOT NULL REFERENCES kunjungan_trx, ruangan_asal_id integer NOT NULL REFERENCES ruangan_mst,
 waktu_meninggal timestamp NOT NULL, penyebab text NOT NULL DEFAULT '', dokter_id integer REFERENCES dokter_mst,
 aktif boolean NOT NULL DEFAULT true, data_sebelum jsonb NOT NULL DEFAULT '{}',
 kunjungan_pulang_id bigint REFERENCES kunjungan_pulang_trx,
 users_id integer NOT NULL REFERENCES users_mst, created_at timestamptz NOT NULL DEFAULT now(), alasan_koreksi text);
CREATE UNIQUE INDEX pj_kematian_kunjungan_aktif ON pj_kematian_trx(kunjungan_id) WHERE aktif;
CREATE UNIQUE INDEX pj_kematian_pasien_aktif ON pj_kematian_trx(pasien_id) WHERE aktif;
CREATE TABLE pj_episode_trx(
 episode_id bigserial PRIMARY KEY, kematian_id bigint NOT NULL REFERENCES pj_kematian_trx,
 pasien_id integer NOT NULL REFERENCES pasien_mst, kunjungan_id bigint NOT NULL REFERENCES kunjungan_trx,
 ruangan_id integer NOT NULL REFERENCES ruangan_mst, asal text NOT NULL CHECK(asal IN ('INTERNAL','EKSTERNAL')),
 waktu_terima timestamp NOT NULL, status text NOT NULL DEFAULT 'DITERIMA'
 CHECK(status IN ('DITERIMA','DALAM_PELAYANAN','DISERAHKAN','DIBATALKAN')),
 penanggung_jawab text NOT NULL, telepon_pj text NOT NULL DEFAULT '', rujukan text NOT NULL DEFAULT '',
 keterangan text NOT NULL DEFAULT '', users_id integer NOT NULL REFERENCES users_mst, created_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX pj_episode_kematian_aktif ON pj_episode_trx(kematian_id) WHERE status<>'DIBATALKAN';
CREATE INDEX pj_episode_daftar ON pj_episode_trx(ruangan_id,waktu_terima DESC);
CREATE TABLE pj_audit_log(id bigserial PRIMARY KEY, episode_id bigint REFERENCES pj_episode_trx,
 users_id integer NOT NULL REFERENCES users_mst, aksi text NOT NULL, data jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE pj_request_log(request_key uuid PRIMARY KEY, users_id integer NOT NULL REFERENCES users_mst,
 operasi text NOT NULL, fingerprint text NOT NULL, hasil jsonb, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE pj_tindakan_trx(id bigserial PRIMARY KEY, episode_id bigint NOT NULL REFERENCES pj_episode_trx,
 kunjungan_detail_id bigint NOT NULL UNIQUE REFERENCES kunjungan_detail,
 jenis text NOT NULL CHECK(jenis IN ('TINDAKAN','BMHP','AMBULANS')), aktif boolean NOT NULL DEFAULT true,
 snapshot jsonb NOT NULL, alasan_batal text, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE pj_bmhp_tarif_map(obat_id integer PRIMARY KEY REFERENCES obat_mst, tindakan_id bigint NOT NULL REFERENCES tindakan_mst);
CREATE TABLE pj_paket_bmhp(id bigserial PRIMARY KEY, tindakan_id bigint NOT NULL REFERENCES tindakan_mst,
 obat_id integer NOT NULL REFERENCES obat_mst, qty numeric(18,4) NOT NULL CHECK(qty>0),
 ditagihkan boolean NOT NULL DEFAULT false, UNIQUE(tindakan_id,obat_id));
CREATE TABLE pj_bahan_trx(id bigserial PRIMARY KEY, episode_id bigint NOT NULL REFERENCES pj_episode_trx,
 tindakan_pj_id bigint REFERENCES pj_tindakan_trx, biaya_pj_id bigint REFERENCES pj_tindakan_trx,
 pemakaian_id bigint NOT NULL REFERENCES obat_pemakaian_ruangan_trx,
 pemakaian_detail_id bigint NOT NULL UNIQUE REFERENCES obat_pemakaian_ruangan_detail,
 obat_id integer NOT NULL REFERENCES obat_mst, qty numeric(18,4) NOT NULL CHECK(qty>0),
 ditagihkan boolean NOT NULL, aktif boolean NOT NULL DEFAULT true);
CREATE TABLE farmasi_pemakaian_retur_trx(id bigserial PRIMARY KEY,
 batch_pemakaian_id bigint NOT NULL UNIQUE REFERENCES obat_batch_pemakaian_ruangan,
 qty numeric NOT NULL CHECK(qty>0), users_id integer NOT NULL REFERENCES users_mst,
 alasan text NOT NULL, created_at timestamp NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Jakarta'));
-- Preserve the existing card, adding compensating entries without erasing FIFO provenance.
ALTER VIEW kartu_stok_detail RENAME TO kartu_stok_detail_sebelum_retur;
CREATE VIEW kartu_stok_detail AS
 SELECT tanggal,obat_id,kode_obat,nama_obat,ruangan_id,ruangan_nama,nomor_batch,exp_date,qty_masuk,qty_keluar,
 sum(qty_masuk-qty_keluar) OVER(PARTITION BY obat_id,ruangan_id,nomor_batch ORDER BY tanggal,urutan ROWS UNBOUNDED PRECEDING) AS saldo_berjalan,keterangan
 FROM (
 SELECT tanggal,obat_id,kode_obat,nama_obat,ruangan_id,ruangan_nama,nomor_batch,exp_date,qty_masuk,qty_keluar,keterangan,0::bigint urutan FROM kartu_stok_detail_sebelum_retur
 UNION ALL
 SELECT r.created_at,b.obat_id,o.kode_obat,o.nama_obat,b.ruangan_id,rm.ruangan_nama,b.nomor_batch,b.exp_date,r.qty,0::numeric,
 'Retur pemakaian | '||r.alasan,r.id FROM farmasi_pemakaian_retur_trx r
 JOIN obat_batch_pemakaian_ruangan p ON p.obat_batch_pemakaian_ruangan_id=r.batch_pemakaian_id
 JOIN obat_batch_stok b USING(obat_batch_id) JOIN obat_mst o ON o.obat_id=b.obat_id LEFT JOIN ruangan_mst rm ON rm.ruangan_id=b.ruangan_id
 ) trx;
CREATE TABLE pj_pengambilan_trx(id bigserial PRIMARY KEY, episode_id bigint NOT NULL REFERENCES pj_episode_trx,
 waktu_ambil timestamp NOT NULL, nama text NOT NULL, hubungan text NOT NULL, identitas text NOT NULL DEFAULT '',
 alamat text NOT NULL, telepon text NOT NULL DEFAULT '', keterangan text NOT NULL DEFAULT '', aktif boolean NOT NULL DEFAULT true,
 users_id integer NOT NULL REFERENCES users_mst, created_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX pj_pengambilan_aktif ON pj_pengambilan_trx(episode_id) WHERE aktif;
CREATE TABLE pj_barang_serah_detail(id bigserial PRIMARY KEY, pengambilan_id bigint NOT NULL REFERENCES pj_pengambilan_trx,
 nama text NOT NULL, qty numeric(18,4) NOT NULL CHECK(qty>0), keterangan text NOT NULL DEFAULT '');
CREATE SEQUENCE pj_nomor_surat_seq;
CREATE TABLE pj_surat_trx(id bigserial PRIMARY KEY, episode_id bigint NOT NULL REFERENCES pj_episode_trx,
 nomor text NOT NULL UNIQUE, tanggal timestamp NOT NULL, dokter_id integer NOT NULL REFERENCES dokter_mst,
 penyebab text NOT NULL, snapshot jsonb NOT NULL, aktif boolean NOT NULL DEFAULT true,
 users_id integer NOT NULL REFERENCES users_mst, created_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX pj_surat_aktif ON pj_surat_trx(episode_id) WHERE aktif;
CREATE TABLE pj_notifikasi_trx(id bigserial PRIMARY KEY, episode_id bigint NOT NULL UNIQUE REFERENCES pj_episode_trx,
 ruangan_id integer NOT NULL REFERENCES ruangan_mst, pesan text NOT NULL, dibaca_pada timestamptz,
 created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE pj_kendaraan_mst(id bigserial PRIMARY KEY, nomor_polisi text NOT NULL UNIQUE, nama text NOT NULL, aktif boolean NOT NULL DEFAULT true);
CREATE TABLE pj_ambulans_trx(id bigserial PRIMARY KEY, episode_id bigint NOT NULL REFERENCES pj_episode_trx,
 kendaraan_id bigint NOT NULL REFERENCES pj_kendaraan_mst, pengemudi_id integer NOT NULL REFERENCES pegawai_mst,
 pelaksana_id integer REFERENCES pegawai_mst, tujuan text NOT NULL, waktu_rencana timestamp NOT NULL,
 waktu_berangkat timestamp, waktu_selesai timestamp, status text NOT NULL DEFAULT 'DIPESAN'
 CHECK(status IN ('DIPESAN','BERANGKAT','SELESAI','DIBATALKAN')), tindakan_id bigint NOT NULL REFERENCES tindakan_mst,
 biaya_pj_id bigint REFERENCES pj_tindakan_trx, keterangan text NOT NULL DEFAULT '');
CREATE UNIQUE INDEX pj_kendaraan_berangkat ON pj_ambulans_trx(kendaraan_id) WHERE status='BERANGKAT';
CREATE UNIQUE INDEX pj_pengemudi_berangkat ON pj_ambulans_trx(pengemudi_id) WHERE status='BERANGKAT';
-- Shared unit support, usable by units other than the mortuary.
CREATE TABLE unit_linen_trx(id bigserial PRIMARY KEY, ruangan_id integer NOT NULL REFERENCES ruangan_mst,
 nama text NOT NULL, qty numeric(18,4) NOT NULL CHECK(qty>0), status text NOT NULL DEFAULT 'DIAJUKAN'
 CHECK(status IN ('DIAJUKAN','DIPROSES','SELESAI','DIBATALKAN')), keterangan text NOT NULL DEFAULT '',
 users_id integer NOT NULL REFERENCES users_mst, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE unit_lembur_trx(id bigserial PRIMARY KEY, ruangan_id integer NOT NULL REFERENCES ruangan_mst,
 pegawai_id integer NOT NULL REFERENCES pegawai_mst, mulai timestamp NOT NULL, selesai timestamp NOT NULL CHECK(selesai>mulai),
 realisasi_mulai timestamp, realisasi_selesai timestamp, status text NOT NULL DEFAULT 'RENCANA'
 CHECK(status IN ('RENCANA','REALISASI','DIBATALKAN')), keterangan text NOT NULL DEFAULT '',
 users_id integer NOT NULL REFERENCES users_mst, created_at timestamptz NOT NULL DEFAULT now());
INSERT INTO modul_mst(modul_nama,icon,modul_group_id)
 SELECT 'Pemulasaraan Jenazah','jenazah.png',modul_group_id FROM modul_mst WHERE modul_nama='Rawat Inap'
 AND NOT EXISTS(SELECT 1 FROM modul_mst WHERE modul_nama='Pemulasaraan Jenazah');
INSERT INTO menu_mst(modul_id,menu_nama,route,icon,menu_group,urut)
 SELECT m.modul_id,p.nama,'pemulasaraan_jenazah.'||p.slug,p.icon,p.grup,p.urut FROM modul_mst m CROSS JOIN
 (VALUES ('dashboard','Dashboard','home.png','Pelayanan',1),('pasien_meninggal','Pasien Meninggal','jenazah.png','Pelayanan',2),
 ('penerimaan','Penerimaan Internal','pendaftaran.png','Pelayanan',3),('eksternal','Pendaftaran Eksternal','pendaftaran.png','Pelayanan',4),
 ('pelayanan','Daftar Pelayanan','klinik.png','Pelayanan',5),('pengambilan','Pengambilan Jenazah','jenazah.png','Pelayanan',6),
 ('surat','Surat Kematian','surat_sehat.png','Pelayanan',7),('ambulans','Ambulans','rawat_darurat.png','Pendukung',8),
 ('logistik','Logistik Unit','persediaan_obat.png','Pendukung',9),('linen','Perawatan Linen','menu.png','Pendukung',10),
 ('pegawai','Pegawai dan Lembur','user.png','Pendukung',11),('laporan','Laporan','laporan.png','Informasi',12),
 ('konfigurasi','Konfigurasi dan Paket BMHP','admin.png','Pengaturan',13)) p(slug,nama,icon,grup,urut)
 WHERE m.modul_nama='Pemulasaraan Jenazah';
INSERT INTO role_modul_map(role_id,modul_id) SELECT r.role_id,m.modul_id FROM role_mst r CROSS JOIN modul_mst m
 WHERE lower(r.role_nama)='admin' AND m.modul_nama='Pemulasaraan Jenazah' ON CONFLICT DO NOTHING;
INSERT INTO role_menu_map(role_id,menu_id,can_view,can_add,can_edit,can_delete)
 SELECT r.role_id,m.menu_id,true,true,true,true FROM role_mst r CROSS JOIN menu_mst m
 WHERE lower(r.role_nama)='admin' AND m.route LIKE 'pemulasaraan_jenazah.%' ON CONFLICT DO NOTHING;
INSERT INTO pj_migrasi_log(versi) VALUES('006');
COMMIT;
