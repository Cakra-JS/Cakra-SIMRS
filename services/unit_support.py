"""Shared linen and overtime state machines. Caller checks room and menu access."""
from services.gudang_umum import BusinessError


def linen_create(cur, room, user, name, qty, note):
    cur.execute('''INSERT INTO unit_linen_trx(ruangan_id,users_id,nama,qty,keterangan)
                   VALUES(%s,%s,%s,%s,%s) RETURNING *''', (room,user,name,qty,note))
    return cur.fetchone()


def linen_transition(cur, row, status):
    allowed = {'DIAJUKAN': ('DIPROSES','DIBATALKAN'), 'DIPROSES': ('SELESAI','DIBATALKAN')}
    if status not in allowed.get(row['status'], ()):
        raise BusinessError('Perubahan status linen tidak valid.')
    cur.execute('UPDATE unit_linen_trx SET status=%s,updated_at=now() WHERE id=%s RETURNING *', (status,row['id']))
    return cur.fetchone()


def overtime_create(cur, room, user, employee, start, end, note):
    if end <= start:
        raise BusinessError('Selesai lembur harus setelah mulai.')
    cur.execute('SELECT pg_advisory_xact_lock(729007,%s)', (employee,))
    cur.execute('''SELECT 1 FROM unit_lembur_trx WHERE pegawai_id=%s AND status<>'DIBATALKAN'
                   AND mulai<%s AND selesai>%s''', (employee,end,start))
    if cur.fetchone():
        raise BusinessError('Jadwal lembur pegawai bertumpang tindih.')
    cur.execute('''INSERT INTO unit_lembur_trx(ruangan_id,pegawai_id,mulai,selesai,keterangan,users_id)
                   VALUES(%s,%s,%s,%s,%s,%s) RETURNING *''', (room,employee,start,end,note,user))
    return cur.fetchone()


def pharmacy_request(cur,room,user,items,note):
    cur.execute('INSERT INTO unit_farmasi_permintaan_trx(ruangan_id,users_id,keterangan) VALUES(%s,%s,%s) RETURNING *',(room,user,note))
    row=cur.fetchone()
    for item in sorted(items,key=lambda i:i['obat_id']):
        cur.execute('INSERT INTO unit_farmasi_permintaan_detail(permintaan_id,obat_id,qty) VALUES(%s,%s,%s)',(row['id'],item['obat_id'],item['qty']))
    return row


def pharmacy_fulfill(cur,row,source,user,when):
    if row['status']!='DIAJUKAN' or row['ruangan_id']==source:
        raise BusinessError('Permintaan tidak aktif atau ruangan asal sama dengan tujuan.')
    cur.execute('''INSERT INTO obat_mutasi_trx(tanggal_mutasi,ruangan_asal_id,ruangan_tujuan_id,users_id,keterangan,status)
                   VALUES(%s,%s,%s,%s,%s,true) RETURNING mutasi_id''',
                (when,source,row['ruangan_id'],user,f"Permintaan unit #{row['id']}"))
    transfer=cur.fetchone()['mutasi_id']
    cur.execute('SELECT * FROM unit_farmasi_permintaan_detail WHERE permintaan_id=%s ORDER BY obat_id',(row['id'],))
    for item in cur.fetchall():
        cur.execute('INSERT INTO obat_mutasi_detail(mutasi_id,obat_id,qty_mutasi,status) VALUES(%s,%s,%s,true)',(transfer,item['obat_id'],item['qty']))
    cur.execute("UPDATE unit_farmasi_permintaan_trx SET status='DIPENUHI',mutasi_id=%s WHERE id=%s RETURNING *",(transfer,row['id']))
    return cur.fetchone()
