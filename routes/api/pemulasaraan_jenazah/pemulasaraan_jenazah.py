"""Permission checked JSON APIs for Pemulasaraan Jenazah."""
import csv
from functools import wraps
import io
import secrets

from flask import Blueprint, abort, current_app, jsonify, request, session, Response
from psycopg2 import Error as DatabaseError, IntegrityError
from services import pemulasaraan_jenazah as pj, pemulasaraan_jenazah_queries as queries
from services import farmasi_pemakaian, unit_support
from . import _common
from ._common import permission, current_episode
from routes.pemulasaraan_jenazah_route import load_permissions

pemulasaraan_jenazah_api=Blueprint('pemulasaraan_jenazah_api',__name__,url_prefix='/api/pemulasaraan_jenazah')


def response(value):
    return jsonify(pj.clean(value))


def module_access(cur):
    cur.execute('''SELECT 1 FROM users_mst u JOIN role_modul_map rm USING(role_id) JOIN modul_mst m USING(modul_id)
                   WHERE u.users_id=%s AND u.role_id=%s AND u.status AND m.modul_nama='Pemulasaraan Jenazah' ''',
                (session.get('users_id'),session.get('role_id')))
    if not cur.fetchone():
        abort(403)


@pemulasaraan_jenazah_api.before_request
def guard():
    if not session.get('users_id') or not session.get('role_id'):
        return jsonify(error='Silakan login terlebih dahulu.'),401
    if request.method not in ('GET','HEAD','OPTIONS'):
        token=session.get('pj_csrf')
        if not token or not secrets.compare_digest(token,request.headers.get('X-CSRF-Token','')):
            return jsonify(error='Sesi formulir tidak valid. Muat ulang halaman.'),403


@pemulasaraan_jenazah_api.errorhandler(pj.BusinessError)
def business_error(error):
    return jsonify(error=str(error)),400


@pemulasaraan_jenazah_api.errorhandler(DatabaseError)
def database_error(error):
    current_app.logger.exception('Pemulasaraan Jenazah database error')
    if isinstance(error,IntegrityError):
        return jsonify(error='Data duplikat, masih digunakan, atau status transaksi bertentangan. Muat ulang data.'),409
    return jsonify(error='Transaksi gagal. Periksa stok, relasi data, dan konfigurasi.'),400


def body():
    data=request.get_json(silent=True)
    if not isinstance(data,dict):
        raise pj.BusinessError('Data formulir harus berupa objek JSON.')
    return data


def mutate(page,action='can_add'):
    def decorate(fn):
        @wraps(fn)
        def view(**kwargs):
            data=body()
            operation=request.path
            with _common.database() as cur:
                permission(cur,page,action)
                key,cached=pj.request_start(cur,session['users_id'],operation,data)
                if cached is not None:
                    result=cached
                else:
                    result=fn(cur,data,**kwargs)
                    pj.request_finish(cur,key,result)
            # Notifications are a separate committed unit; failure never rolls back handover.
            if fn.__name__=='pickup' and result:
                try:
                    with _common.database() as cur:
                        pj.notify_pickup(cur,kwargs['eid'])
                except Exception:
                    current_app.logger.exception('PJ handover notification pending: episode %s',kwargs['eid'])
            return response(result)
        return view
    return decorate


@pemulasaraan_jenazah_api.get('/options')
def options():
    with _common.database() as cur:
        module_access(cur)
        result=queries.options(cur,session['users_id'],session['role_id'])
        cur.execute('''SELECT m.route,p.can_view,p.can_add,p.can_edit,p.can_delete FROM menu_mst m JOIN role_menu_map p USING(menu_id)
                       WHERE p.role_id=%s AND m.route LIKE 'pemulasaraan_jenazah.%%' ''',(session['role_id'],))
        permission_rows=cur.fetchall()
        result['permissions']={
            row['route'].split('.')[1]: dict(route=row['route'],can_view=row['can_view'],
                                           **vars(load_permissions(session['role_id'],row['route'])))
            for row in permission_rows
        }
        cur.execute("SELECT 1 FROM role_menu_map p JOIN menu_mst m USING(menu_id) WHERE p.role_id=%s AND m.route='gudang_farmasi.mutasi_obat' AND p.can_view AND p.can_add",(session['role_id'],))
        result['can_fulfill_supply']=bool(cur.fetchone())
    return response(result)


@pemulasaraan_jenazah_api.get('/search')
def search():
    with _common.database() as cur:
        page=request.args.get('context','penerimaan')
        if page not in ('penerimaan','pasien_meninggal'):
            abort(403)
        permission(cur,page)
        result=queries.search(cur,request.args,session['users_id'],session['role_id'])
    return response(result)


@pemulasaraan_jenazah_api.get('/patients')
def patients():
    with _common.database() as cur:
        permission(cur,'eksternal')
        result=queries.search(cur,request.args,session['users_id'],session['role_id'],patients=True)
    return response(result)


@pemulasaraan_jenazah_api.get('/episodes')
def list_episodes():
    page=request.args.get('context','pelayanan')
    if page not in ('pelayanan','pengambilan','surat','ambulans','dashboard'):
        abort(403)
    with _common.database() as cur:
        permission(cur,page)
        result=queries.episodes(cur,request.args,session['users_id'],session['role_id'])
    return response(result)


@pemulasaraan_jenazah_api.get('/episodes/<int:eid>')
def episode_detail(eid):
    with _common.database() as cur:
        page=request.args.get('context','pelayanan')
        if page not in ('pelayanan','pengambilan','surat','ambulans'):
            abort(403)
        permission(cur,page)
        e=current_episode(cur,eid,False)
        result=queries.detail(cur,e)
    return response(result)


@pemulasaraan_jenazah_api.get('/deaths')
def list_deaths():
    with _common.database() as cur:
        permission(cur,'pasien_meninggal')
        result=queries.deaths(cur,request.args,session['users_id'],session['role_id'])
    return response(result)


@pemulasaraan_jenazah_api.post('/deaths')
@mutate('pasien_meninggal')
def death_create(cur,data):
    return pj.record_death(cur,data,session['users_id'],session['role_id'])


@pemulasaraan_jenazah_api.post('/deaths/<int:did>/correct')
@mutate('pasien_meninggal','can_delete')
def death_correct(cur,data,did):
    return pj.correct_death(cur,did,data,session['users_id'],session['role_id'])


@pemulasaraan_jenazah_api.post('/receive')
@mutate('penerimaan')
def receive(cur,data):
    # Creating the clinical death record also requires its own menu permission.
    cur.execute('SELECT 1 FROM pj_kematian_trx WHERE kunjungan_id=%s AND aktif',(pj.identifier(data.get('kunjungan_id')),))
    if not cur.fetchone():
        permission(cur,'pasien_meninggal','can_add')
    return pj.receive(cur,data,session['users_id'],session['role_id'])


@pemulasaraan_jenazah_api.post('/external')
@mutate('eksternal')
def external(cur,data):
    return pj.receive(cur,data,session['users_id'],session['role_id'],external=True)


@pemulasaraan_jenazah_api.post('/episodes/<int:eid>/actions')
@mutate('pelayanan')
def action_create(cur,data,eid):
    return pj.add_action(cur,current_episode(cur,eid),data,session['users_id'])


@pemulasaraan_jenazah_api.post('/episodes/<int:eid>/materials')
@mutate('pelayanan')
def material_create(cur,data,eid):
    e=current_episode(cur,eid)
    when=pj.moment(data.get('waktu_tindakan'))
    if when<e['waktu_terima']:
        raise pj.BusinessError('Pemakaian sebelum penerimaan.')
    result=pj.add_materials(cur,e,data.get('bahan',[]),when,session['users_id'])
    pj.audit(cur,session['users_id'],'TAMBAH_BAHAN',result,eid)
    return result


@pemulasaraan_jenazah_api.post('/episodes/<int:eid>/actions/<int:item>/cancel')
@mutate('pelayanan','can_delete')
def action_cancel(cur,data,eid,item):
    return pj.cancel_item(cur,current_episode(cur,eid),item,data,session['users_id'])


@pemulasaraan_jenazah_api.post('/episodes/<int:eid>/materials/<int:item>/cancel')
@mutate('pelayanan','can_delete')
def material_cancel(cur,data,eid,item):
    current_episode(cur,eid)
    reason=pj.text(data,'alasan')
    cur.execute('SELECT * FROM pj_bahan_trx WHERE id=%s AND episode_id=%s AND aktif FOR UPDATE',(item,eid))
    row=cur.fetchone()
    if not row:
        raise pj.BusinessError('Pemakaian tidak ditemukan atau sudah batal.')
    if row['tindakan_pj_id']:
        raise pj.BusinessError('Bahan paket dibatalkan bersama tindakan asalnya.')
    pj.reverse_material(cur,row,session['users_id'],reason)
    pj.audit(cur,session['users_id'],'BATAL_BAHAN',dict(id=item,alasan=reason),eid)
    return dict(id=item,aktif=False)


@pemulasaraan_jenazah_api.post('/episodes/<int:eid>/cancel')
@mutate('pelayanan','can_delete')
def episode_cancel(cur,data,eid):
    return pj.cancel_episode(cur,current_episode(cur,eid),data,session['users_id'])


@pemulasaraan_jenazah_api.post('/episodes/<int:eid>/pickup')
@mutate('pengambilan')
def pickup(cur,data,eid):
    return pj.pickup(cur,current_episode(cur,eid),data,session['users_id'])


@pemulasaraan_jenazah_api.post('/episodes/<int:eid>/pickup/cancel')
@mutate('pengambilan','can_delete')
def pickup_cancel(cur,data,eid):
    e=current_episode(cur,eid,False)
    reason=pj.text(data,'alasan')
    if e['status']!='DISERAHKAN':
        raise pj.BusinessError('Episode belum diserahkan.')
    cur.execute('UPDATE pj_pengambilan_trx SET aktif=false WHERE episode_id=%s AND aktif',(eid,))
    cur.execute("UPDATE pj_episode_trx SET status='DALAM_PELAYANAN' WHERE episode_id=%s",(eid,))
    cur.execute('DELETE FROM pj_notifikasi_trx WHERE episode_id=%s',(eid,))
    pj.audit(cur,session['users_id'],'KOREKSI_PENGAMBILAN',dict(alasan=reason),eid)
    return dict(episode_id=eid,status='DALAM_PELAYANAN')


@pemulasaraan_jenazah_api.post('/episodes/<int:eid>/certificates')
@mutate('surat')
def certificate_create(cur,data,eid):
    e=current_episode(cur,eid,False)
    if e['status']=='DIBATALKAN':
        raise pj.BusinessError('Episode sudah dibatalkan.')
    return pj.certificate(cur,e,data,session['users_id'])


@pemulasaraan_jenazah_api.post('/episodes/<int:eid>/certificates/<int:sid>/cancel')
@mutate('surat','can_delete')
def certificate_cancel(cur,data,eid,sid):
    current_episode(cur,eid,False)
    reason=pj.text(data,'alasan')
    cur.execute('UPDATE pj_surat_trx SET aktif=false WHERE id=%s AND episode_id=%s AND aktif RETURNING id',(sid,eid))
    if not cur.fetchone():
        raise pj.BusinessError('Surat aktif tidak ditemukan.')
    pj.audit(cur,session['users_id'],'BATAL_SURAT',dict(id=sid,alasan=reason),eid)
    return dict(id=sid,aktif=False)


@pemulasaraan_jenazah_api.post('/episodes/<int:eid>/ambulance')
@mutate('ambulans')
def ambulance_book(cur,data,eid):
    e=current_episode(cur,eid,False)
    if e['status']=='DIBATALKAN':
        raise pj.BusinessError('Episode sudah batal.')
    return pj.ambulance_book(cur,e,data,session['users_id'])


@pemulasaraan_jenazah_api.post('/episodes/<int:eid>/ambulance/<int:aid>')
@mutate('ambulans','can_edit')
def ambulance_update(cur,data,eid,aid):
    e=current_episode(cur,eid,False)
    if e['status']=='DIBATALKAN':
        raise pj.BusinessError('Episode sudah batal.')
    return pj.ambulance_update(cur,e,aid,data,session['users_id'])


@pemulasaraan_jenazah_api.get('/dashboard')
def dashboard():
    with _common.database() as cur:
        permission(cur,'dashboard')
        result=queries.dashboard(cur,request.args,session['users_id'],session['role_id'])
    return response(result)


@pemulasaraan_jenazah_api.get('/reports/<kind>')
def reports(kind):
    with _common.database() as cur:
        permission(cur,'laporan')
        rows=queries.report(cur,kind,request.args,session['users_id'],session['role_id'])
    if request.args.get('format')=='csv':
        out=io.StringIO(); keys=list(rows[0]) if rows else ['Tidak ada data']
        writer=csv.writer(out);writer.writerow(keys)
        for row in pj.clean(rows):
            writer.writerow([("'"+str(row[k])) if isinstance(row[k],str) and row[k].startswith(('=','+','-','@','\t','\r')) else row[k] for k in keys])
        return Response('\ufeff'+out.getvalue(),mimetype='text/csv',headers={'Content-Disposition':f'attachment; filename="pj_{kind}.csv"'})
    return response(rows)


@pemulasaraan_jenazah_api.get('/stock')
def stock():
    with _common.database() as cur:
        permission(cur,'logistik')
        room=pj.room(cur,request.args.get('ruangan_id'),session['users_id'],session['role_id'])
        result=farmasi_pemakaian.stock(cur,room['ruangan_id'])
    return response(result)


@pemulasaraan_jenazah_api.get('/supply')
def supply_list():
    with _common.database() as cur:
        permission(cur,'logistik')
        room=pj.room(cur,request.args.get('ruangan_id'),session['users_id'],session['role_id'])
        cur.execute('''SELECT h.*,COALESCE((SELECT string_agg(o.nama_obat||' × '||d.qty,', ')
                       FROM unit_farmasi_permintaan_detail d JOIN obat_mst o USING(obat_id) WHERE d.permintaan_id=h.id),'') bahan
                       FROM unit_farmasi_permintaan_trx h WHERE ruangan_id=%s ORDER BY id DESC LIMIT 200''',(room['ruangan_id'],))
        result=cur.fetchall()
    return response(result)


@pemulasaraan_jenazah_api.post('/supply')
@mutate('logistik')
def supply_create(cur,data):
    room=pj.room(cur,data.get('ruangan_id'),session['users_id'],session['role_id'])
    items=data.get('detail')
    if not isinstance(items,list) or not 1<=len(items)<=100:
        raise pj.BusinessError('Permintaan harus berisi 1–100 baris bahan.')
    normalized=[]
    for item in items:
        if not isinstance(item,dict):
            raise pj.BusinessError('Baris permintaan tidak valid.')
        drug=pj.reference(cur,'obat_mst','obat_id',item.get('obat_id'))
        qty=pj.number(item.get('qty'),minimum=pj.Decimal(1),maximum=pj.Decimal(100000))
        if qty!=int(qty):
            raise pj.BusinessError('Jumlah permintaan harus bilangan bulat.')
        normalized.append(dict(obat_id=drug['obat_id'],qty=int(qty)))
    if len({i['obat_id'] for i in normalized})!=len(normalized):
        raise pj.BusinessError('Bahan tidak boleh berulang dalam permintaan.')
    row=unit_support.pharmacy_request(cur,room['ruangan_id'],session['users_id'],normalized,pj.text(data,'keterangan',False))
    pj.audit(cur,session['users_id'],'PERMINTAAN_FARMASI',dict(row,detail=normalized))
    return row


@pemulasaraan_jenazah_api.post('/supply/<int:item>')
@mutate('logistik','can_edit')
def supply_update(cur,data,item):
    cur.execute('SELECT * FROM unit_farmasi_permintaan_trx WHERE id=%s FOR UPDATE',(item,))
    row=cur.fetchone()
    if not row or row['status']!='DIAJUKAN':
        raise pj.BusinessError('Permintaan tidak ditemukan atau sudah diproses.')
    pj.room(cur,row['ruangan_id'],session['users_id'],session['role_id'])
    status=pj.text(data,'status')
    if status=='DIPENUHI':
        source=pj.room(cur,data.get('ruangan_asal_id'),session['users_id'],session['role_id'],source=True)
        cur.execute('''SELECT 1 FROM role_menu_map p JOIN menu_mst m USING(menu_id)
                       WHERE p.role_id=%s AND m.route='gudang_farmasi.mutasi_obat' AND p.can_view AND p.can_add''',(session['role_id'],))
        if not cur.fetchone():
            abort(403)
        row=unit_support.pharmacy_fulfill(cur,row,source['ruangan_id'],session['users_id'],pj.moment(data.get('tanggal_mutasi')))
    elif status=='DIBATALKAN':
        permission(cur,'logistik','can_delete')
        pj.text(data,'alasan')
        cur.execute('UPDATE unit_farmasi_permintaan_trx SET status=%s WHERE id=%s RETURNING *',(status,item))
        row=cur.fetchone()
    else:
        raise pj.BusinessError('Status permintaan tidak valid.')
    pj.audit(cur,session['users_id'],'STATUS_PERMINTAAN_FARMASI',dict(row,alasan=data.get('alasan')))
    return row


@pemulasaraan_jenazah_api.post('/support/pegawai/map')
@mutate('pegawai','can_edit')
def employee_map(cur,data):
    room=pj.room(cur,data.get('ruangan_id'),session['users_id'],session['role_id'])
    employee=pj.reference(cur,'pegawai_mst','pegawai_id',data.get('pegawai_id'),None)
    if employee['ruangan_id']:
        pj.room(cur,employee['ruangan_id'],session['users_id'],session['role_id'],source=True)
    cur.execute('UPDATE pegawai_mst SET ruangan_id=%s WHERE pegawai_id=%s RETURNING pegawai_id,nama_lengkap,ruangan_id',(room['ruangan_id'],employee['pegawai_id']))
    result=cur.fetchone()
    pj.audit(cur,session['users_id'],'PEMETAAN_PEGAWAI',dict(sebelum=employee['ruangan_id'],sesudah=result))
    return result


@pemulasaraan_jenazah_api.get('/stock-card')
def stock_card():
    with _common.database() as cur:
        permission(cur,'logistik')
        room=pj.room(cur,request.args.get('ruangan_id'),session['users_id'],session['role_id'])
        start,end=queries.period(request.args)
        cur.execute('''SELECT * FROM kartu_stok_detail WHERE ruangan_id=%s AND obat_id=%s AND tanggal::date BETWEEN %s AND %s ORDER BY tanggal''',
                    (room['ruangan_id'],pj.identifier(request.args.get('obat_id')),start,end))
        result=cur.fetchall()
    return response(result)


@pemulasaraan_jenazah_api.get('/support/<kind>')
def support_list(kind):
    if kind not in ('linen','pegawai'):
        abort(404)
    with _common.database() as cur:
        permission(cur,kind)
        room=pj.room(cur,request.args.get('ruangan_id'),session['users_id'],session['role_id'])
        table='unit_linen_trx' if kind=='linen' else 'unit_lembur_trx'
        cur.execute(f'SELECT * FROM {table} WHERE ruangan_id=%s ORDER BY id DESC LIMIT 200',(room['ruangan_id'],))
        result=cur.fetchall()
    return response(result)


@pemulasaraan_jenazah_api.post('/support/<kind>')
def support_create(kind):
    if kind not in ('linen','pegawai'):
        abort(404)
    @mutate(kind)
    def operation(cur,data):
        room=pj.room(cur,data.get('ruangan_id'),session['users_id'],session['role_id'])
        note=pj.text(data,'keterangan',False)
        if kind=='linen':
            row=unit_support.linen_create(cur,room['ruangan_id'],session['users_id'],pj.text(data,'nama'),pj.number(data.get('qty'),minimum=pj.Decimal('.0001')),note)
        else:
            employee=pj.reference(cur,'pegawai_mst','pegawai_id',data.get('pegawai_id'),None)
            if employee['ruangan_id']!=room['ruangan_id']:
                raise pj.BusinessError('Pegawai belum dipetakan ke ruangan ini melalui HRD.')
            row=unit_support.overtime_create(cur,room['ruangan_id'],session['users_id'],employee['pegawai_id'],pj.moment(data.get('mulai'),future=True),pj.moment(data.get('selesai'),future=True),note)
        pj.audit(cur,session['users_id'],'BUAT_'+kind.upper(),row)
        return row
    return operation()


@pemulasaraan_jenazah_api.post('/support/<kind>/<int:item>')
def support_update(kind,item):
    if kind not in ('linen','pegawai'):
        abort(404)
    @mutate(kind,'can_edit')
    def operation(cur,data):
        table='unit_linen_trx' if kind=='linen' else 'unit_lembur_trx'
        cur.execute(f'SELECT * FROM {table} WHERE id=%s FOR UPDATE',(item,))
        row=cur.fetchone()
        if not row:
            raise pj.BusinessError('Data tidak ditemukan.')
        pj.room(cur,row['ruangan_id'],session['users_id'],session['role_id'])
        status=pj.text(data,'status')
        if kind=='linen':
            if status=='DIBATALKAN':
                pj.text(data,'alasan')
            row=unit_support.linen_transition(cur,row,status)
        else:
            if row['status']!='RENCANA' or status not in ('REALISASI','DIBATALKAN'):
                raise pj.BusinessError('Perubahan status lembur tidak valid.')
            start=pj.moment(data.get('realisasi_mulai')) if status=='REALISASI' else None
            end=pj.moment(data.get('realisasi_selesai')) if status=='REALISASI' else None
            if start and end<=start:
                raise pj.BusinessError('Urutan waktu realisasi tidak valid.')
            if status=='DIBATALKAN':
                pj.text(data,'alasan')
            cur.execute('UPDATE unit_lembur_trx SET status=%s,realisasi_mulai=%s,realisasi_selesai=%s WHERE id=%s RETURNING *',(status,start,end,item))
            row=cur.fetchone()
        pj.audit(cur,session['users_id'],'STATUS_'+kind.upper(),dict(row,alasan=data.get('alasan')))
        return row
    return operation()


@pemulasaraan_jenazah_api.get('/configuration')
def configuration():
    with _common.database() as cur:
        permission(cur,'konfigurasi')
        result={}
        for key,sql in {
            'ruangan':'SELECT p.*,r.ruangan_nama FROM pj_ruangan_map p JOIN ruangan_mst r USING(ruangan_id)',
            'paket':'''SELECT p.*,t.tindakan_nama,o.nama_obat FROM pj_paket_bmhp p JOIN tindakan_mst t USING(tindakan_id) JOIN obat_mst o USING(obat_id) ORDER BY p.id''',
            'tarif_bmhp':'''SELECT m.*,o.nama_obat,t.tindakan_nama FROM pj_bmhp_tarif_map m JOIN obat_mst o USING(obat_id) JOIN tindakan_mst t USING(tindakan_id)''',
            'kendaraan':'SELECT * FROM pj_kendaraan_mst ORDER BY id',
            'tindakan_master':'SELECT tindakan_id,tindakan_nama FROM tindakan_mst WHERE status ORDER BY tindakan_nama',
        }.items():
            cur.execute(sql); result[key]=cur.fetchall()
    return response(result)


@pemulasaraan_jenazah_api.post('/configuration/<kind>')
@mutate('konfigurasi','can_edit')
def configuration_save(cur,data,kind):
    if kind=='ruangan':
        if not pj.admin(cur,session['users_id'],session['role_id']):
            abort(403)
        row=pj.reference(cur,'ruangan_mst','ruangan_id',data.get('ruangan_id'))
        if not row['instalasi_id'] or not row['kelas_pelayanan_id']:
            raise pj.BusinessError('Lengkapi instalasi dan kelas ruangan di master ruangan dahulu.')
        active=pj.boolean(data,'aktif',True)
        if not active:
            cur.execute("SELECT 1 FROM pj_episode_trx WHERE ruangan_id=%s AND status IN ('DITERIMA','DALAM_PELAYANAN')",(row['ruangan_id'],))
            if cur.fetchone():
                raise pj.BusinessError('Ruangan masih memiliki episode aktif.')
        cur.execute('INSERT INTO pj_ruangan_map(ruangan_id,aktif) VALUES(%s,%s) ON CONFLICT(ruangan_id) DO UPDATE SET aktif=excluded.aktif RETURNING *',(row['ruangan_id'],active))
    elif kind=='kendaraan':
        cur.execute('''INSERT INTO pj_kendaraan_mst(nomor_polisi,nama,aktif) VALUES(%s,%s,%s)
                       ON CONFLICT(nomor_polisi) DO UPDATE SET nama=excluded.nama,aktif=excluded.aktif RETURNING *''',
                    (pj.text(data,'nomor_polisi',maximum=30).upper(),pj.text(data,'nama',maximum=100),pj.boolean(data,'aktif',True)))
    elif kind in ('paket','tarif_bmhp'):
        pj.reference(cur,'obat_mst','obat_id',data.get('obat_id'))
        pj.reference(cur,'tindakan_mst','tindakan_id',data.get('tindakan_id'))
        if kind=='paket':
            cur.execute('''INSERT INTO pj_paket_bmhp(tindakan_id,obat_id,qty,ditagihkan) VALUES(%s,%s,%s,%s)
                           ON CONFLICT(tindakan_id,obat_id) DO UPDATE SET qty=excluded.qty,ditagihkan=excluded.ditagihkan RETURNING *''',
                        (data['tindakan_id'],data['obat_id'],pj.number(data.get('qty'),minimum=pj.Decimal('.0001')),pj.boolean(data,'ditagihkan')))
        else:
            cur.execute('''INSERT INTO pj_bmhp_tarif_map(obat_id,tindakan_id) VALUES(%s,%s)
                           ON CONFLICT(obat_id) DO UPDATE SET tindakan_id=excluded.tindakan_id RETURNING *''',(data['obat_id'],data['tindakan_id']))
    elif kind=='hapus_paket':
        cur.execute('DELETE FROM pj_paket_bmhp WHERE id=%s RETURNING *',(pj.identifier(data.get('id')),))
    else:
        abort(404)
    result=cur.fetchone()
    pj.audit(cur,session['users_id'],'KONFIGURASI_'+kind.upper(),result)
    return result or dict(success=True)


@pemulasaraan_jenazah_api.get('/notifications')
def notifications():
    with _common.database() as cur:
        # The original unit may have no mortuary module: scope by its existing RD/RI rights.
        if not (pj.admin(cur,session['users_id'],session['role_id'])):
            cur.execute('''SELECT 1 FROM role_menu_map p JOIN menu_mst m USING(menu_id) JOIN users_mst u ON u.role_id=p.role_id
                           WHERE u.users_id=%s AND u.role_id=%s AND u.status AND p.can_view
                           AND (m.route LIKE 'rawat_inap.%%' OR m.route LIKE 'rawat_darurat.%%') LIMIT 1''',(session['users_id'],session['role_id']))
            if not cur.fetchone():
                abort(403)
        sources=[r['ruangan_id'] for r in pj.rooms(cur,session['users_id'],session['role_id'],source=True)]
        # Retry missing post-commit notifications without changing the handover transaction.
        cur.execute('''SELECT e.episode_id FROM pj_episode_trx e JOIN pj_kematian_trx k USING(kematian_id)
                       WHERE e.status='DISERAHKAN' AND k.ruangan_asal_id=ANY(%s)
                       AND NOT EXISTS(SELECT 1 FROM pj_notifikasi_trx n WHERE n.episode_id=e.episode_id) LIMIT 100''',(sources,))
        for row in cur.fetchall():
            pj.notify_pickup(cur,row['episode_id'])
        cur.execute('SELECT * FROM pj_notifikasi_trx WHERE ruangan_id=ANY(%s) ORDER BY id DESC LIMIT 20',(sources,))
        result=cur.fetchall()
    return response(result)
