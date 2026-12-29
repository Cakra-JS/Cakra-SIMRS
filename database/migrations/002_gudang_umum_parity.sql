BEGIN;
SELECT pg_advisory_xact_lock(729001);
ALTER TABLE gu.barang ADD COLUMN IF NOT EXISTS hpp numeric(20,4) NOT NULL DEFAULT 0 CHECK(hpp>=0);
ALTER TABLE gu.barang ADD COLUMN IF NOT EXISTS tipe text NOT NULL DEFAULT 'Persediaan';
ALTER TABLE gu.dokumen DROP CONSTRAINT IF EXISTS dokumen_jenis_inventarisasi_check;
UPDATE gu.dokumen SET jenis_inventarisasi='Stok Awal' WHERE jenis_inventarisasi='Awal';
ALTER TABLE gu.dokumen ADD CONSTRAINT dokumen_jenis_inventarisasi_check CHECK(jenis_inventarisasi IN ('Stok Awal','Penyesuaian'));
INSERT INTO gu.migrasi(versi) VALUES('002') ON CONFLICT DO NOTHING;
COMMIT;
