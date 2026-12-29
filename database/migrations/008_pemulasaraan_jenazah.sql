BEGIN;
SELECT pg_advisory_xact_lock(729006);
CREATE TABLE unit_farmasi_permintaan_trx(id bigserial PRIMARY KEY,ruangan_id integer NOT NULL REFERENCES ruangan_mst,
 status text NOT NULL DEFAULT 'DIAJUKAN' CHECK(status IN ('DIAJUKAN','DIPENUHI','DIBATALKAN')),
 keterangan text NOT NULL DEFAULT '',users_id integer NOT NULL REFERENCES users_mst,
 mutasi_id integer REFERENCES obat_mutasi_trx, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE unit_farmasi_permintaan_detail(id bigserial PRIMARY KEY,permintaan_id bigint NOT NULL REFERENCES unit_farmasi_permintaan_trx,
 obat_id integer NOT NULL REFERENCES obat_mst,qty integer NOT NULL CHECK(qty>0),UNIQUE(permintaan_id,obat_id));
-- The deployed transfer trigger used unlocked reads and integer intermediates.
-- Keep its ledger/table contract while serializing allocation of each source batch.
CREATE OR REPLACE FUNCTION trg_fifo_mutasi() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE h obat_mutasi_trx; b record; sisa numeric; ambil numeric;
BEGIN
 IF TG_OP<>'INSERT' THEN RETURN NEW; END IF;
 IF EXISTS(SELECT 1 FROM obat_batch_mutasi WHERE mutasi_detail_id=NEW.mutasi_detail_id) THEN RETURN NEW; END IF;
 IF NEW.qty_mutasi IS NULL OR NEW.qty_mutasi<=0 THEN RETURN NEW; END IF;
 SELECT * INTO h FROM obat_mutasi_trx WHERE mutasi_id=NEW.mutasi_id;
 IF h.ruangan_asal_id IS NULL OR h.ruangan_tujuan_id IS NULL OR h.ruangan_asal_id=h.ruangan_tujuan_id THEN
 RAISE EXCEPTION 'Header mutasi tidak valid'; END IF;
 sisa:=NEW.qty_mutasi;
 FOR b IN SELECT * FROM obat_batch_stok WHERE obat_id=NEW.obat_id AND ruangan_id=h.ruangan_asal_id AND qty_sisa>0 AND status
 ORDER BY exp_date ASC NULLS LAST,tanggal_masuk,obat_batch_id FOR UPDATE LOOP
 EXIT WHEN sisa<=0; ambil:=least(b.qty_sisa,sisa);
 INSERT INTO obat_batch_mutasi(mutasi_detail_id,obat_batch_id,ruangan_asal_id,ruangan_tujuan_id,qty_mutasi,harga_beli,users_id)
 VALUES(NEW.mutasi_detail_id,b.obat_batch_id,h.ruangan_asal_id,h.ruangan_tujuan_id,ambil,b.harga_beli,h.users_id);
 UPDATE obat_batch_stok SET qty_sisa=qty_sisa-ambil WHERE obat_batch_id=b.obat_batch_id;
 INSERT INTO obat_batch_stok(obat_id,nomor_batch,harga_beli,ppn_rp,harga_beli_netto,qty_masuk,qty_sisa,tanggal_masuk,exp_date,ruangan_id,users_id,status)
 VALUES(b.obat_id,b.nomor_batch,b.harga_beli,b.ppn_rp,b.harga_beli_netto,ambil,ambil,now(),b.exp_date,h.ruangan_tujuan_id,h.users_id,true);
 sisa:=sisa-ambil;
 END LOOP;
 IF sisa>0 THEN RAISE EXCEPTION 'Stok mutasi tidak cukup (obat_id=% sisa=%)',NEW.obat_id,sisa; END IF;
 RETURN NEW;
END $$;
INSERT INTO pj_migrasi_log(versi) VALUES('008');
COMMIT;
