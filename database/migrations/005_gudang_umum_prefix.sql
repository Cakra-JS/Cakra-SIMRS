-- Gudang Umum objects remain in public; every module-owned name starts gu_.
BEGIN;
SELECT pg_advisory_xact_lock(729001);
SELECT pg_advisory_xact_lock(729002);
DO $$
DECLARE item record; obj record; relation_oid oid;
BEGIN
    FOR item IN SELECT * FROM (VALUES
        ('barang_mst','gu_barang_mst'),
        ('barang_referensi_mst','gu_barang_referensi_mst'),
        ('barang_dokumen_trx','gu_dokumen_trx'),
        ('barang_dokumen_detail','gu_dokumen_detail'),
        ('barang_stok_trx','gu_stok_trx'),
        ('config_gudang_umum','gu_config'),
        ('gudang_umum_users_ruangan_map','gu_users_ruangan_map'),
        ('jurnal_barang_map','gu_jurnal_map'),
        ('gudang_umum_audit_log','gu_audit_log'),
        ('gudang_umum_notifikasi_trx','gu_notifikasi_trx'),
        ('gudang_umum_migrasi_log','gu_migrasi_log'),
        ('barang_stok','gu_stok')
    ) AS mapping(old_name,new_name) LOOP
        IF to_regclass(format('public.%I',item.old_name)) IS NOT NULL
           AND to_regclass(format('public.%I',item.new_name)) IS NOT NULL THEN
            RAISE EXCEPTION 'Both public.% and public.% exist; rename refused',item.old_name,item.new_name;
        END IF;
        IF to_regclass(format('public.%I',item.old_name)) IS NULL
           AND to_regclass(format('public.%I',item.new_name)) IS NULL THEN
            RAISE EXCEPTION 'Missing public.% and public.%',item.old_name,item.new_name;
        END IF;
    END LOOP;
    FOR item IN SELECT * FROM (VALUES
        ('barang_mst','gu_barang_mst'),
        ('barang_referensi_mst','gu_barang_referensi_mst'),
        ('barang_dokumen_trx','gu_dokumen_trx'),
        ('barang_dokumen_detail','gu_dokumen_detail'),
        ('barang_stok_trx','gu_stok_trx'),
        ('config_gudang_umum','gu_config'),
        ('gudang_umum_users_ruangan_map','gu_users_ruangan_map'),
        ('jurnal_barang_map','gu_jurnal_map'),
        ('gudang_umum_audit_log','gu_audit_log'),
        ('gudang_umum_notifikasi_trx','gu_notifikasi_trx'),
        ('gudang_umum_migrasi_log','gu_migrasi_log')
    ) AS mapping(old_name,new_name) LOOP
        IF to_regclass(format('public.%I',item.old_name)) IS NULL THEN CONTINUE; END IF;
        EXECUTE format('ALTER TABLE public.%I RENAME TO %I',item.old_name,item.new_name);
        relation_oid:=to_regclass(format('public.%I',item.new_name));
        FOR obj IN SELECT conname FROM pg_constraint WHERE conrelid=relation_oid LOOP
            IF left(obj.conname,length(item.old_name)+1)=item.old_name||'_' THEN
                EXECUTE format('ALTER TABLE public.%I RENAME CONSTRAINT %I TO %I',item.new_name,obj.conname,
                    item.new_name||substring(obj.conname FROM length(item.old_name)+1));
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
    IF to_regclass('public.barang_stok') IS NOT NULL THEN
        ALTER VIEW public.barang_stok RENAME TO gu_stok;
    END IF;
END $$;
ALTER INDEX IF EXISTS public.barang_stok_trx_ruangan_barang_idx RENAME TO gu_stok_trx_ruangan_barang_idx;
ALTER INDEX IF EXISTS public.barang_stok_trx_asal_idx RENAME TO gu_stok_trx_asal_idx;
ALTER INDEX IF EXISTS public.barang_dokumen_detail_referensi_idx RENAME TO gu_dokumen_detail_referensi_idx;
ALTER INDEX IF EXISTS public.barang_dokumen_trx_filter_idx RENAME TO gu_dokumen_trx_filter_idx;
UPDATE public.jurnal_rekening_trx SET source_table='gu_dokumen_detail'
WHERE source_table IN ('gu.detail','barang_dokumen_detail','public.barang_dokumen_detail');
INSERT INTO public.gu_migrasi_log(versi) VALUES('005') ON CONFLICT DO NOTHING;
COMMIT;
