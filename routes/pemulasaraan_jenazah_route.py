"""Web pages and printable documents for Pemulasaraan Jenazah."""
import secrets

from flask import Blueprint, abort, redirect, render_template, session, url_for
from services import pemulasaraan_jenazah as pj, pemulasaraan_jenazah_queries as queries
from routes.api.pemulasaraan_jenazah import _common
from routes.api.pemulasaraan_jenazah._common import permission, current_episode


class Permission:
    def __init__(self, can_add=False, can_edit=False, can_delete=False):
        self.can_add = can_add
        self.can_edit = can_edit
        self.can_delete = can_delete


pemulasaraan_jenazah_bp=Blueprint('pemulasaraan_jenazah',__name__,url_prefix='/pemulasaraan_jenazah')


def load_permissions(role_id, menu_route):
    with _common.database() as cur:
        cur.execute('''
            SELECT rmm.can_add, rmm.can_edit, rmm.can_delete
            FROM role_menu_map rmm
            JOIN menu_mst m ON m.menu_id = rmm.menu_id
            WHERE rmm.role_id = %s AND m.route = %s
        ''', (role_id, menu_route))
        row = cur.fetchone()
    if row:
        return Permission(row['can_add'], row['can_edit'], row['can_delete'])
    return Permission(False, False, False)


def load_menu(role_id, modul_id):
    with _common.database() as cur:
        cur.execute('''
            SELECT m.menu_id, m.menu_nama, m.route, m.icon,
                   COALESCE(m.menu_group, 'Tanpa Grup') AS menu_group,
                   rmm.can_add, rmm.can_edit, rmm.can_delete
            FROM menu_mst m
            JOIN role_menu_map rmm ON rmm.menu_id = m.menu_id
            WHERE m.modul_id = %s AND rmm.role_id = %s AND rmm.can_view = TRUE
            ORDER BY m.urut
        ''', (modul_id, role_id))
        rows = cur.fetchall()
    return [dict(row) for row in rows]


def page_view(page):
    def view():
        if not session.get('users_id') or not session.get('role_id'):
            return redirect(url_for('auth.login'))
        with _common.database() as cur:
            permission(cur,page)
            cur.execute("SELECT modul_id FROM modul_mst WHERE modul_nama = 'Pemulasaraan Jenazah'")
            modul_id=cur.fetchone()['modul_id']
        role_id=session['role_id']
        permissions=load_permissions(role_id, 'pemulasaraan_jenazah.'+page) or Permission(False, False, False)
        menu_modul=load_menu(role_id, modul_id)
        session.setdefault('pj_csrf',secrets.token_urlsafe(32))
        return render_template('pemulasaraan_jenazah/modul.html',page=page,title=pj.PAGES[page],permissions=permissions,
                               modul_nama='Pemulasaraan Jenazah',modul_icon='jenazah.png',menu_modul=menu_modul,
                               csrf=session['pj_csrf'],reports=queries.REPORTS)
    return view


for slug in pj.PAGES:
    pemulasaraan_jenazah_bp.add_url_rule('/' if slug=='dashboard' else '/'+slug,endpoint=slug,view_func=page_view(slug))


@pemulasaraan_jenazah_bp.get('/cetak/<kind>/<int:document_id>')
def print_document(kind,document_id):
    if kind not in ('surat','pengambilan'):
        abort(404)
    if not session.get('users_id'):
        return redirect(url_for('auth.login'))
    with _common.database() as cur:
        permission(cur,kind)
        table='pj_surat_trx' if kind=='surat' else 'pj_pengambilan_trx'
        cur.execute(f'SELECT * FROM {table} WHERE id=%s',(document_id,))
        document=cur.fetchone()
        if not document:
            abort(404)
        e=current_episode(cur,document['episode_id'],False)
        details=queries.detail(cur,e)
        cur.execute('SELECT * FROM pj_barang_serah_detail WHERE pengambilan_id=%s ORDER BY id',(document_id if kind=='pengambilan' else None,))
        goods=cur.fetchall()
        pj.audit(cur,session['users_id'],'CETAK_'+kind.upper(),dict(id=document_id),e['episode_id'])
    return render_template('pemulasaraan_jenazah/cetak.html',kind=kind,doc=document,episode=details,barang=goods)
