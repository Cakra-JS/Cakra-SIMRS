"""Browser write tests in a disposable database; never writes into the app database.

Requires PostgreSQL 17 client tools and Playwright with Microsoft Edge.
"""
from pathlib import Path
from threading import Thread
from uuid import uuid4
import os
import subprocess
import sys

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import bcrypt
import psycopg2
from psycopg2 import sql
from playwright.sync_api import sync_playwright
from werkzeug.serving import make_server
from configs import Config

GU_TABLES={
    'migrasi':'gu_migrasi_log','referensi':'gu_barang_referensi_mst','barang':'gu_barang_mst',
    'konfigurasi':'gu_config','akses_ruangan':'gu_users_ruangan_map',
    'dokumen':'gu_dokumen_trx','detail':'gu_dokumen_detail','inventaris':'gu_stok_trx',
    'audit':'gu_audit_log','notifikasi':'gu_notifikasi_trx','mapping_jurnal':'gu_jurnal_map',
}


def legacy_fixture(get_db):
    """Reproduce an installed 001-003 database containing real linked GU rows."""
    conn=get_db()
    conn.autocommit=True
    snapshot={}
    try:
        with conn.cursor() as cur:
            for path in sorted((Path(__file__).resolve().parents[1]/'database'/'migrations').glob('*_gudang_umum*.sql')):
                if path.name.split('_',1)[0]<'004':
                    cur.execute(path.read_text(encoding='utf-8-sig'))
            cur.execute("""
                BEGIN;
                INSERT INTO ruangan_mst(ruangan_nama,status) VALUES('Legacy E2E',true);
                INSERT INTO jurnal_coa_mst(jurnal_coa_id,jurnal_coa_code,jurnal_coa_nama,level,normal_balance)
                  OVERRIDING SYSTEM VALUE VALUES(101,'E2E-D','Debit',1,'D'),(102,'E2E-K','Kredit',1,'K');
                INSERT INTO jurnal_jenis_mst(jurnal_jenis_id,jurnal_jenis_kode,jurnal_jenis_nama)
                  OVERRIDING SYSTEM VALUE VALUES(101,'PERSEDIAAN','Persediaan');
                INSERT INTO gu.referensi(jenis,kode,nama) VALUES('jenis_barang','LEGACY','Jenis migrasi');
                INSERT INTO gu.barang(kode,nama,jenis_id,harga,hpp) VALUES('LEGACY','Barang migrasi',1,100,100);
                INSERT INTO gu.akses_ruangan(users_id,ruangan_id)
                  SELECT 1,ruangan_id FROM ruangan_mst WHERE ruangan_nama='Legacy E2E';
                INSERT INTO gu.dokumen(nomor,jenis,tanggal,ruangan_id,dibuat_oleh,total)
                  SELECT 'LEGACY-001','penerimaan',now(),ruangan_id,1,500 FROM ruangan_mst WHERE ruangan_nama='Legacy E2E';
                INSERT INTO gu.detail(dokumen_id,barang_id,qty,harga,netto,subtotal) VALUES(1,1,5,100,500,500);
                INSERT INTO gu.inventaris(barang_id,ruangan_id,detail_id,tanggal,qty_in,harga)
                  SELECT 1,ruangan_id,1,now(),5,100 FROM ruangan_mst WHERE ruangan_nama='Legacy E2E';
                INSERT INTO gu.audit(dokumen_id,users_id,aksi) VALUES(1,1,'MIGRATION_FIXTURE');
                INSERT INTO gu.notifikasi(dokumen_id,ruangan_id,pesan)
                  SELECT 1,ruangan_id,'Fixture migrasi' FROM ruangan_mst WHERE ruangan_nama='Legacy E2E';
                INSERT INTO gu.mapping_jurnal(jenis_id,transaksi,debit_id,kredit_id) VALUES(1,'penerimaan',101,102);
                INSERT INTO jurnal_rekening_trx(jurnal_jenis_id,source_table,source_id,tanggal_jurnal,status_jurnal)
                  VALUES(101,'gu.detail',1,now(),'DRAFT_COMPLETE');
                COMMIT;
            """)
            for old in GU_TABLES:
                cur.execute(sql.SQL("SELECT count(*),md5(COALESCE(string_agg(to_jsonb(t)::text,'' ORDER BY to_jsonb(t)::text),'')) FROM {} t").format(sql.Identifier('gu',old)))
                count,digest=cur.fetchone()
                cur.execute('SELECT %s::regclass::oid',('gu.'+old,))
                snapshot[old]=(count,digest,cur.fetchone()[0])
    finally:
        conn.close()
    return snapshot


def verify_migration(get_db,snapshot):
    conn=get_db()
    try:
        with conn.cursor() as cur:
            for old,new in GU_TABLES.items():
                condition=sql.SQL(" WHERE versi NOT IN ('004','005')") if old=='migrasi' else sql.SQL('')
                cur.execute(sql.SQL("SELECT count(*),md5(COALESCE(string_agg(to_jsonb(t)::text,'' ORDER BY to_jsonb(t)::text),'')) FROM {} t{}").format(sql.Identifier('public',new),condition))
                count,digest=cur.fetchone()
                cur.execute('SELECT %s::regclass::oid',('public.'+new,))
                assert (count,digest,cur.fetchone()[0])==snapshot[old],old
            cur.execute("SELECT source_table FROM jurnal_rekening_trx WHERE source_id=1")
            assert cur.fetchone()[0]=='gu_dokumen_detail'
            cur.execute("SELECT nextval(pg_get_serial_sequence('public.gu_barang_mst','id'))")
            assert cur.fetchone()[0]>1
            cur.execute("SELECT count(*) FROM pg_namespace WHERE nspname='gu'")
            assert cur.fetchone()[0]==0
            print('PASS migration: 11 nonempty tables preserve OIDs, rows and digests; journal discriminator and identity sequence work.')
    finally:
        conn.rollback()
        conn.close()


def main():
    original_db=Config.DB_NAME
    test_db='gu_e2e_'+uuid4().hex[:12]
    clients=Path(r'C:\Program Files\PostgreSQL\17\bin')
    env={**os.environ,'PGPASSWORD':Config.DB_PASS}
    args=['-h',Config.DB_HOST,'-p',str(Config.DB_PORT),'-U',Config.DB_USER]
    admin=psycopg2.connect(host=Config.DB_HOST,port=Config.DB_PORT,user=Config.DB_USER,password=Config.DB_PASS,dbname='postgres')
    admin.autocommit=True
    server=None
    try:
        with admin.cursor() as cur:
            cur.execute(sql.SQL('CREATE DATABASE {} TEMPLATE template0').format(sql.Identifier(test_db)))
        excludes=['--exclude-schema=gu']+['--exclude-table=public.'+name for name in [*GU_TABLES.values(),'gu_stok']]
        schema=subprocess.run([str(clients/'pg_dump.exe'),*args,'-d',original_db,'--schema-only','--no-owner','--no-privileges',*excludes],env=env,check=True,capture_output=True).stdout
        subprocess.run([str(clients/'psql.exe'),*args,'-d',test_db,'-v','ON_ERROR_STOP=1'],input=schema,env=env,check=True,capture_output=True)
        Config.DB_NAME=test_db
        from extensions.db import get_db
        conn=get_db()
        try:
            with conn:
                with conn.cursor() as cur:
                    cur.execute("INSERT INTO role_mst(role_id,role_nama,status) VALUES(1,'Admin',true)")
                    cur.execute("INSERT INTO users_mst(users_id,username,password,role_id,status,menu_mode) VALUES(1,'gu_e2e',%s,1,true,'MULTIPLE')",(bcrypt.hashpw(b'e2e-not-for-login',bcrypt.gensalt()).decode(),))
                    cur.execute("INSERT INTO ruangan_mst(ruangan_nama,status) VALUES('Unit E2E',true)")
        finally:
            conn.close()
        snapshot=legacy_fixture(get_db)
        from scripts.migrate_gudang_umum import main as migrate
        migrate()
        verify_migration(get_db,snapshot)
        migrate()  # Re-running must skip 001-005 and must not recreate schema gu.
        from cakra import app
        server=make_server('127.0.0.1',0,app,threaded=True)
        thread=Thread(target=server.serve_forever,daemon=True)
        thread.start()
        base=f'http://127.0.0.1:{server.server_port}'
        token=app.session_interface.get_signing_serializer(app).dumps(dict(users_id=1,role_id=1,menu_mode='MULTIPLE',display_name='Uji Gudang Umum'))
        with sync_playwright() as p:
            browser=p.chromium.launch(channel='msedge',headless=True)
            context=browser.new_context(viewport=dict(width=1440,height=1000))
            context.add_cookies([dict(name='session',value=token,url=base,httpOnly=True,sameSite='Lax')])
            page=context.new_page()
            errors=[]
            page.on('pageerror',lambda e:errors.append(str(e)))

            def goto(slug):
                page.goto(base+'/gudang_umum/'+slug)
                page.wait_for_function("document.querySelector('#gu-room')?.options.length > 1")
                page.wait_for_function("!document.querySelector('#gu-workspace')?.textContent.includes('Memuat data')")

            def save():
                with page.expect_response(lambda r:r.request.method=='GET' and ('/api/gudang_umum/master/' in r.url or '/api/gudang_umum/dokumen/' in r.url)):
                    page.locator('#gu-save').click()
                page.wait_for_function("!document.querySelector('#gu-dialog').open || !document.querySelector('#gu-form-error').hidden")
                if page.locator('#gu-form-error:visible').count():
                    raise AssertionError(page.locator('#gu-form-error').inner_text())
                page.wait_for_function("!document.querySelector('#gu-workspace')?.textContent.includes('Memuat data')")

            goto('barang')
            page.locator('#gu-new').click()
            page.locator('[name=kode]').fill('KERTAS-E2E')
            page.locator('[name=nama]').fill('Kertas untuk Uji')
            page.locator('[name=harga]').fill('100')
            page.locator('[name=hpp]').fill('100')
            save()
            assert page.locator('#gu-workspace').get_by_text('Kertas untuk Uji',exact=True).count()==1

            goto('penerimaan')
            page.locator('#gu-new').click()
            page.locator('[data-field=barang_id]').select_option(label='Kertas untuk Uji')
            page.locator('[data-field=qty]').fill('20')
            save()
            goto('stok')
            assert '20' in page.locator('#gu-workspace tbody tr').filter(has_text='Kertas untuk Uji').inner_text()

            goto('pesanan')
            page.locator('#gu-room').select_option(label='Unit E2E')
            page.wait_for_timeout(250)
            page.locator('#gu-new').click()
            page.locator('[data-field=barang_id]').select_option(label='Kertas untuk Uji')
            page.locator('[data-field=qty]').fill('12')
            save()
            goto('mutasi')
            page.locator('#gu-room').select_option(label='Gudang Umum')
            page.wait_for_timeout(250)
            page.locator('#gu-new').click()
            ref=page.locator('[name=referensi_id] option').nth(1).get_attribute('value')
            page.locator('[name=referensi_id]').select_option(ref)
            page.wait_for_function("document.querySelector('[data-field=qty]')?.value === '12.0000'")
            page.locator('[data-field=qty]').fill('7')
            save()
            page.locator('[data-doc]').first.click()
            page.locator('[data-approve=menyetujui]').click()
            page.wait_for_function("!document.querySelector('[data-approve=menyetujui]')")
            page.locator('.gu-dialog-header .gu-close').click()

            goto('pemakaian')
            page.locator('#gu-room').select_option(label='Unit E2E')
            page.wait_for_timeout(250)
            page.locator('#gu-new').click()
            page.locator('[data-field=barang_id]').select_option(label='Kertas untuk Uji')
            page.locator('[data-field=qty]').fill('2')
            save()
            goto('stok')
            assert page.locator('#gu-workspace tbody tr').filter(has_text='Kertas untuk Uji').locator('td').nth(3).inner_text()=='5'
            conn=get_db()
            try:
                with conn.cursor() as cur:
                    cur.execute("SELECT sum(qty_in-qty_out) FROM public.gu_stok_trx WHERE barang_id=(SELECT id FROM public.gu_barang_mst WHERE kode='KERTAS-E2E')")
                    assert cur.fetchone()[0]==18
                    cur.execute("SELECT count(*) FROM public.gu_dokumen_trx WHERE jenis='mutasi' AND menyetujui_oleh=1")
                    assert cur.fetchone()[0]==1
            finally:
                conn.close()
            assert not errors,errors
            browser.close()
            print('PASS browser: master -> penerimaan -> pesanan unit -> mutasi sebagian -> persetujuan -> pemakaian -> stok')
    finally:
        if server:
            server.shutdown()
        Config.DB_NAME=original_db
        with admin.cursor() as cur:
            cur.execute('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=%s AND pid<>pg_backend_pid()',(test_db,))
            cur.execute(sql.SQL('DROP DATABASE IF EXISTS {}').format(sql.Identifier(test_db)))
        admin.close()
        print('Disposable database removed; application database unchanged.')


if __name__=='__main__':
    main()
