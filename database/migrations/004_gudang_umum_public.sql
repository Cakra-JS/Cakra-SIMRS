-- Relocate existing relations; do not copy/recreate tables or renumber records.
-- Historical migrations 001-003 remain unchanged. Use migrate_gudang_umum.py
-- to apply only migrations missing from the ledger.
BEGIN;
SELECT pg_advisory_xact_lock(729001);
SELECT pg_advisory_xact_lock(729002);

DO $$
DECLARE item record; obj record; relation_oid oid; new_name text;
BEGIN
    -- Preflight every destination before changing any object.
    FOR item IN SELECT * FROM (VALUES
        ('migrasi','gudang_umum_migrasi_log'),
        ('referensi','barang_referensi_mst'),
        ('barang','barang_mst'),
        ('konfigurasi','config_gudang_umum'),
        ('akses_ruangan','gudang_umum_users_ruangan_map'),
        ('dokumen','barang_dokumen_trx'),
        ('detail','barang_dokumen_detail'),
        ('inventaris','barang_stok_trx'),
        ('audit','gudang_umum_audit_log'),
        ('notifikasi','gudang_umum_notifikasi_trx'),
        ('mapping_jurnal','jurnal_barang_map')
    ) AS mapping(old_name,new_name) LOOP
        IF to_regclass(format('gu.%I',item.old_name)) IS NOT NULL
           AND to_regclass(format('public.%I',item.new_name)) IS NOT NULL THEN
            RAISE EXCEPTION 'Both gu.% and public.% exist; migration refused to merge unrelated data',item.old_name,item.new_name;
        END IF;
        IF to_regclass(format('gu.%I',item.old_name)) IS NULL
           AND to_regclass(format('public.%I',item.new_name)) IS NULL THEN
            RAISE EXCEPTION 'Missing source gu.% and destination public.%',item.old_name,item.new_name;
        END IF;
    END LOOP;
    IF to_regclass('gu.stok') IS NOT NULL AND to_regclass('public.barang_stok') IS NOT NULL THEN
        RAISE EXCEPTION 'Destination public.barang_stok already exists';
    END IF;

    FOR item IN SELECT * FROM (VALUES
        ('migrasi','gudang_umum_migrasi_log'),
        ('referensi','barang_referensi_mst'),
        ('barang','barang_mst'),
        ('konfigurasi','config_gudang_umum'),
        ('akses_ruangan','gudang_umum_users_ruangan_map'),
        ('dokumen','barang_dokumen_trx'),
        ('detail','barang_dokumen_detail'),
        ('inventaris','barang_stok_trx'),
        ('audit','gudang_umum_audit_log'),
        ('notifikasi','gudang_umum_notifikasi_trx'),
        ('mapping_jurnal','jurnal_barang_map')
    ) AS mapping(old_name,new_name) LOOP
        IF to_regclass(format('gu.%I',item.old_name)) IS NULL THEN
            CONTINUE;
        END IF;
        EXECUTE format('ALTER TABLE gu.%I SET SCHEMA public',item.old_name);
        EXECUTE format('ALTER TABLE public.%I RENAME TO %I',item.old_name,item.new_name);
        relation_oid:=to_regclass(format('public.%I',item.new_name));

        -- PostgreSQL keeps FK targets, identity ownership, defaults and view
        -- dependencies by OID. Rename owned objects for a consistent catalog.
        FOR obj IN SELECT conname FROM pg_constraint WHERE conrelid=relation_oid LOOP
            IF left(obj.conname,length(item.old_name)+1)=item.old_name||'_' THEN
                new_name:=item.new_name||substring(obj.conname FROM length(item.old_name)+1);
                EXECUTE format('ALTER TABLE public.%I RENAME CONSTRAINT %I TO %I',item.new_name,obj.conname,new_name);
            END IF;
        END LOOP;
        FOR obj IN
            SELECT s.relname,a.attname FROM pg_class s
            JOIN pg_depend d ON d.objid=s.oid AND d.classid='pg_class'::regclass
            JOIN pg_attribute a ON a.attrelid=d.refobjid AND a.attnum=d.refobjsubid
            WHERE s.relkind='S' AND d.refobjid=relation_oid AND d.deptype IN ('a','i')
        LOOP
            EXECUTE format('ALTER SEQUENCE public.%I RENAME TO %I',obj.relname,item.new_name||'_'||obj.attname||'_seq');
        END LOOP;
    END LOOP;
    IF to_regclass('gu.stok') IS NOT NULL THEN
        ALTER VIEW gu.stok SET SCHEMA public;
        ALTER VIEW public.stok RENAME TO barang_stok;
    END IF;
END $$;

ALTER INDEX IF EXISTS public.gu_inventaris_stok RENAME TO barang_stok_trx_ruangan_barang_idx;
ALTER INDEX IF EXISTS public.gu_inventaris_asal RENAME TO barang_stok_trx_asal_idx;
ALTER INDEX IF EXISTS public.gu_detail_referensi RENAME TO barang_dokumen_detail_referensi_idx;
ALTER INDEX IF EXISTS public.gu_dokumen_filter RENAME TO barang_dokumen_trx_filter_idx;

-- source_table is a logical accounting discriminator, not an FK. Existing
-- accounting records must follow the renamed detail table as well.
UPDATE public.jurnal_rekening_trx SET source_table='barang_dokumen_detail'
WHERE source_table IN ('gu.detail','public.barang_dokumen_detail');

INSERT INTO public.gudang_umum_migrasi_log(versi) VALUES('004') ON CONFLICT DO NOTHING;

-- No CASCADE: preserve any unrelated objects if the namespace was extended.
DO $$
BEGIN
    IF EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='gu')
       AND NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='gu')
       AND NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='gu')
       AND NOT EXISTS(SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname='gu') THEN
        DROP SCHEMA gu;
    END IF;
END $$;
COMMIT;
