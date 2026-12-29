"""Shared room consumption: deployed FIFO trigger issues stock exactly once."""
def consume(cur, room, user, timestamp, items, note):
    cur.execute('''INSERT INTO obat_pemakaian_ruangan_trx(tanggal_pemakaian,ruangan_id,keterangan,users_id)
                   VALUES(%s,%s,%s,%s) RETURNING obat_pemakaian_ruangan_id''', (timestamp, room, note, user))
    header = cur.fetchone()['obat_pemakaian_ruangan_id']
    result = []
    for item in sorted(items, key=lambda i: int(i['obat_id'])):
        cur.execute('''INSERT INTO obat_pemakaian_ruangan_detail(obat_pemakaian_ruangan_id,obat_id,qty_keluar)
                       VALUES(%s,%s,%s) RETURNING pemakaian_ruangan_detail_id''', (header, item['obat_id'], item['qty']))
        result.append(dict(item, pemakaian_id=header, pemakaian_detail_id=cur.fetchone()['pemakaian_ruangan_detail_id']))
    return result


def reverse(cur, detail_id, user, reason):
    cur.execute('''SELECT b.* FROM obat_batch_pemakaian_ruangan b WHERE pemakaian_ruangan_detail_id=%s
                   ORDER BY obat_batch_id FOR UPDATE''', (detail_id,))
    for batch in cur.fetchall():
        cur.execute('''INSERT INTO farmasi_pemakaian_retur_trx(batch_pemakaian_id,qty,users_id,alasan)
                       VALUES(%s,%s,%s,%s) ON CONFLICT(batch_pemakaian_id) DO NOTHING RETURNING id''',
                    (batch['obat_batch_pemakaian_ruangan_id'], batch['qty_keluar'], user, reason))
        if cur.fetchone():
            cur.execute('UPDATE obat_batch_stok SET qty_sisa=qty_sisa+%s WHERE obat_batch_id=%s',
                        (batch['qty_keluar'], batch['obat_batch_id']))


def stock(cur, room):
    cur.execute('''SELECT o.obat_id,o.kode_obat,o.nama_obat,COALESCE(sum(b.qty_sisa),0) AS stok
                   FROM obat_mst o LEFT JOIN obat_batch_stok b ON b.obat_id=o.obat_id AND b.ruangan_id=%s AND b.status
                   WHERE o.status GROUP BY o.obat_id ORDER BY o.nama_obat''', (room,))
    return cur.fetchall()
