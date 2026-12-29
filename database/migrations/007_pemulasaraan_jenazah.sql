BEGIN;
SELECT pg_advisory_xact_lock(729006);
ALTER TABLE kunjungan_pulang_trx ADD COLUMN IF NOT EXISTS dibatalkan boolean NOT NULL DEFAULT false;
-- Backstops protect PJ invoices even through legacy clinical/cashier endpoints.
CREATE FUNCTION pj_protect_invoice() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p pj_tindakan_trx; e pj_episode_trx;
BEGIN
 SELECT * INTO p FROM pj_tindakan_trx WHERE kunjungan_detail_id=OLD.kunjungan_detail_id;
 IF NOT FOUND THEN RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END; END IF;
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Gunakan pembatalan tindakan pada modul Pemulasaraan Jenazah'; END IF;
 SELECT * INTO e FROM pj_episode_trx WHERE episode_id=p.episode_id;
 IF NEW.kunjungan_id IS DISTINCT FROM OLD.kunjungan_id OR NEW.tindakan_id IS DISTINCT FROM OLD.tindakan_id
 OR NEW.ruangan_id IS DISTINCT FROM OLD.ruangan_id THEN RAISE EXCEPTION 'Relasi tagihan PJ tidak dapat diubah'; END IF;
 IF NEW.pembayaran_kunjungan_id IS NOT NULL AND NOT p.aktif THEN RAISE EXCEPTION 'Item PJ sudah dibatalkan'; END IF;
 IF (NEW.harga IS DISTINCT FROM OLD.harga OR NEW.jumlah IS DISTINCT FROM OLD.jumlah)
 AND (p.aktif OR NEW.harga<>0 OR NEW.jumlah<>0 OR OLD.pembayaran_kunjungan_id IS NOT NULL) THEN
 RAISE EXCEPTION 'Gunakan pembatalan tindakan PJ; item terbayar harus dikoreksi melalui kasir'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER pj_protect_invoice BEFORE UPDATE OR DELETE ON kunjungan_detail FOR EACH ROW EXECUTE FUNCTION pj_protect_invoice();
CREATE FUNCTION pj_protect_material() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM pj_bahan_trx WHERE pemakaian_detail_id=OLD.pemakaian_ruangan_detail_id) THEN
 RAISE EXCEPTION 'Gunakan koreksi bahan pada episode PJ'; END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER pj_protect_material BEFORE UPDATE OR DELETE ON obat_pemakaian_ruangan_detail FOR EACH ROW EXECUTE FUNCTION pj_protect_material();
INSERT INTO pj_migrasi_log(versi) VALUES('007');
COMMIT;
