"""Database transaction and access helpers shared by mortuary web/API routes."""
from contextlib import contextmanager

from flask import abort, session
from psycopg2.extras import RealDictCursor
from extensions.db import get_db
from services import pemulasaraan_jenazah as pj


@contextmanager
def database():
    conn=get_db()
    try:
        with conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute("SET LOCAL TIME ZONE 'Asia/Jakarta'")
                yield cur
    finally:
        conn.close()


def permission(cur,page,action='can_view'):
    from routes.pemulasaraan_jenazah_route import load_permissions

    if page not in pj.PAGES or action not in ('can_view','can_add','can_edit','can_delete'):
        abort(403)
    cur.execute('''SELECT p.can_view FROM role_menu_map p
                   JOIN menu_mst m USING(menu_id) JOIN role_modul_map rm ON rm.modul_id=m.modul_id AND rm.role_id=p.role_id
                   JOIN users_mst u ON u.role_id=p.role_id WHERE u.users_id=%s AND u.role_id=%s AND u.status AND m.route=%s''',
                (session.get('users_id'),session.get('role_id'),'pemulasaraan_jenazah.'+page))
    row=cur.fetchone()
    if not row or not row['can_view']:
        abort(403)
    permissions=load_permissions(session['role_id'], 'pemulasaraan_jenazah.'+page)
    if action!='can_view' and not getattr(permissions,action):
        abort(403)
    return permissions


def current_episode(cur,eid,editable=True):
    return pj.episode(cur,eid,session['users_id'],session['role_id'],editable)
