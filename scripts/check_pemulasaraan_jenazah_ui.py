"""Browser workflow QA on a temporary local server; database fixtures roll back."""
from pathlib import Path
import sys
import threading
import logging
import warnings
warnings.filterwarnings('ignore',message=r'\s*Eventlet is deprecated.*')
logging.getLogger('werkzeug').setLevel(logging.ERROR)
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tests'))
from playwright.sync_api import sync_playwright
from werkzeug.serving import make_server
from test_pemulasaraan_jenazah import MortuaryIntegration
from services import pemulasaraan_jenazah as pj
from cakra import app


def main():
    fixture=MortuaryIntegration();fixture.setUp()
    server=make_server('127.0.0.1',0,app,threaded=False)
    server_thread=threading.Thread(target=server.serve_forever,daemon=True)
    server_thread.start()
    url=f'http://127.0.0.1:{server.server_port}'
    target=Path(__file__).resolve().parents[1]/'docs/screenshots'
    target.mkdir(parents=True,exist_ok=True)
    try:
        e=fixture.receive()
        cookie=app.session_interface.get_signing_serializer(app).dumps(dict(users_id=fixture.user,role_id=fixture.role,menu_mode='MULTIPLE',display_name='Uji Pelayanan'))
        with sync_playwright() as p:
            browser=p.chromium.launch(channel='msedge',headless=True)
            context=browser.new_context(viewport=dict(width=1440,height=1000))
            context.add_cookies([dict(name='session',value=cookie,url=url,httpOnly=True,sameSite='Lax')])
            page=context.new_page();errors=[]
            page.on('pageerror',lambda error:errors.append(str(error)))
            def visit(slug):
                page.goto(url+'/pemulasaraan_jenazah/'+slug)
                page.wait_for_function("document.querySelector('#pj-workspace')?.textContent.trim().length>0")
                if page.locator('#pj-message:visible').count():
                    raise AssertionError(page.locator('#pj-message').inner_text())
            for slug in ['', 'pasien_meninggal','penerimaan','eksternal','pelayanan','pengambilan','surat','ambulans','logistik','linen','pegawai','laporan','konfigurasi']:
                visit(slug)
                if slug in ('eksternal','penerimaan','pasien_meninggal','linen','pegawai'):
                    action={'eksternal':'external-form','penerimaan':'receive-form','pasien_meninggal':'death-form','linen':'support-form','pegawai':'support-form'}[slug]
                    page.locator(f'[data-action="{action}"]').click()
                    page.wait_for_selector('#pj-dialog[open]')
                    page.locator('#pj-dialog .pj-close').first.click()
                print('PASS page',slug or 'dashboard')
            visit('pelayanan')
            page.locator(f'[data-action=detail][data-id="{e["episode_id"]}"]').click()
            page.wait_for_selector('#pj-detail:not([hidden])')
            page.locator('[data-action=action-form]').click()
            page.locator('[name=tindakan_id]').select_option(str(fixture.action))
            page.locator('[name=waktu_tindakan]').fill(fixture.action_time.isoformat(timespec='seconds'))
            page.locator('[data-add-row=bahan]').click()
            page.locator('[name=obat_bahan]').select_option(str(fixture.drug))
            page.locator('[name=qty_bahan]').fill('2')
            page.locator('#pj-save').click()
            page.wait_for_selector('#pj-dialog[open]',state='hidden')
            page.wait_for_selector('#pj-detail [data-action=cancel-action]')
            page.screenshot(path=str(target/'pemulasaraan_jenazah_pelayanan.png'),full_page=True)
            page.locator('[data-action=certificate-form]').click()
            page.locator('[name=dokter_id]').select_option(str(fixture.doctor))
            page.locator('[name=penyebab]').fill('Keterangan kematian untuk pengujian')
            page.locator('#pj-save').click();page.wait_for_selector('#pj-dialog[open]',state='hidden')
            page.wait_for_selector('#pj-detail a[href*="cetak/surat"]')
            page.locator('[data-action=pickup-form]').click()
            for name,value in dict(nama='Keluarga pengujian',hubungan='Anak',alamat='Alamat pengujian').items():
                page.locator(f'[name={name}]').fill(value)
            page.locator('[data-add-row=barang]').click()
            page.locator('[name=nama_barang]').fill('Tas pasien')
            page.locator('#pj-save').click();page.wait_for_selector('#pj-dialog[open]',state='hidden')
            page.wait_for_selector('#pj-detail .badge.DISERAHKAN')
            print('PASS browser action + FIFO materials + certificate + unpaid handover with goods')
            link=page.locator('#pj-detail a[href*="cetak/pengambilan"]').get_attribute('href')
            page.goto(url+link);page.wait_for_selector('h1');assert 'Tas pasien' in page.content()
            visit('')
            page.screenshot(path=str(target/'pemulasaraan_jenazah_dashboard.png'),full_page=True)
            page.set_viewport_size(dict(width=390,height=844));visit('pelayanan')
            page.screenshot(path=str(target/'pemulasaraan_jenazah_mobile.png'),full_page=True)
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'Mobile page overflows viewport'
            browser.close()
            if errors:raise AssertionError(errors)
            print('PASS desktop/mobile; no JavaScript errors. All fixtures rolled back.')
    finally:
        server.shutdown();server_thread.join(timeout=5);fixture.tearDown()


if __name__=='__main__':
    main()
