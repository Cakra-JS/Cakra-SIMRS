"""Read-only browser QA. Requires playwright and installed Microsoft Edge.

Uses a temporary signed session for the existing admin; no credentials or cookies
are written to disk. Run against the local app on port 7000.
"""
from pathlib import Path
import sys

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from playwright.sync_api import sync_playwright
from cakra import app
from extensions.db import get_db


def main():
    conn=get_db()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT u.users_id,u.role_id FROM users_mst u JOIN role_mst r USING(role_id) WHERE lower(r.role_nama)='admin' AND u.status LIMIT 1")
            user,role=cur.fetchone()
    finally:
        conn.close()
    cookie=app.session_interface.get_signing_serializer(app).dumps(dict(users_id=user,role_id=role,menu_mode='MULTIPLE'))
    target=Path(__file__).resolve().parents[1]/'docs'/'screenshots'
    target.mkdir(parents=True,exist_ok=True)
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        context=browser.new_context(viewport=dict(width=1440,height=1000))
        context.add_cookies([dict(name='session',value=cookie,url='http://127.0.0.1:7000',httpOnly=True,sameSite='Lax')])
        page=context.new_page()
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        for slug in ['','barang','referensi','penerimaan','pesanan','mutasi','pemakaian','retur','inventarisasi','stok','kartu_stok','laporan_stok','fast_slow','konfigurasi']:
            page.goto('http://127.0.0.1:7000/gudang_umum/'+slug)
            page.wait_for_function("document.querySelector('#gu-room')?.options.length > 1")
            page.wait_for_function("!document.querySelector('#gu-workspace')?.textContent.includes('Memuat data')")
            if page.locator('#gu-message.gu-error:visible').count():
                raise AssertionError(slug+': '+page.locator('#gu-message').inner_text())
            if slug in ('barang','referensi','penerimaan','pesanan','mutasi','pemakaian','retur','inventarisasi'):
                page.locator('#gu-new').click()
                page.wait_for_selector('#gu-dialog[open]')
                if slug=='penerimaan':
                    page.screenshot(path=str(target/'gudang_umum_penerimaan.png'),full_page=True)
                page.locator('.gu-dialog-header .gu-close').click()
            if slug=='':
                page.screenshot(path=str(target/'gudang_umum_dashboard.png'),full_page=True)
            print('PASS /gudang_umum/'+slug)
        page.set_viewport_size(dict(width=390,height=844))
        page.goto('http://127.0.0.1:7000/gudang_umum/')
        page.wait_for_selector('.gu-stats')
        page.screenshot(path=str(target/'gudang_umum_mobile.png'),full_page=True)
        browser.close()
        if errors:
            raise AssertionError(errors)
        print('No JavaScript page errors.')


if __name__=='__main__':
    main()
