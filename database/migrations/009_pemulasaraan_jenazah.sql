BEGIN;
SELECT pg_advisory_xact_lock(729006);
CREATE FUNCTION pj_protect_consumption_header() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (TG_OP='DELETE' OR NEW.status IS DISTINCT FROM OLD.status) AND EXISTS(
 SELECT 1 FROM pj_bahan_trx WHERE pemakaian_id=OLD.obat_pemakaian_ruangan_id) THEN
 RAISE EXCEPTION 'Koreksi pemakaian PJ harus melalui episode agar stok dan biaya tetap sesuai'; END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER pj_protect_consumption_header BEFORE UPDATE OR DELETE ON obat_pemakaian_ruangan_trx
 FOR EACH ROW EXECUTE FUNCTION pj_protect_consumption_header();
CREATE FUNCTION pj_protect_discharge() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM pj_kematian_trx WHERE kunjungan_pulang_id=OLD.kunjungan_pulang_id AND aktif)
 AND (TG_OP='DELETE' OR NEW.cara_pulang_id IS DISTINCT FROM OLD.cara_pulang_id
 OR NEW.tanggal_pulang IS DISTINCT FROM OLD.tanggal_pulang OR NEW.dibatalkan IS DISTINCT FROM OLD.dibatalkan) THEN
 RAISE EXCEPTION 'Koreksi catatan kematian PJ dan dependensinya dahulu'; END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER pj_protect_discharge BEFORE UPDATE OR DELETE ON kunjungan_pulang_trx
 FOR EACH ROW EXECUTE FUNCTION pj_protect_discharge();
INSERT INTO pj_migrasi_log(versi) VALUES('009');
COMMIT;
