"""Registration primitives; the caller owns validation and the DB transaction."""


def create_patient(cur, data):
    # The deployed RM trigger uses MAX+1; serialize against all patient inserts.
    cur.execute('LOCK TABLE pasien_mst IN SHARE ROW EXCLUSIVE MODE')
    cur.execute('''INSERT INTO pasien_mst(nama_lengkap,jenis_kelamin,tanggal_lahir,alamat,
                   nomor_identitas,no_telepon,nama_penanggung_jawab,hp_penanggung_jawab)
                   VALUES(%s,%s,%s,%s,%s,%s,%s,%s) RETURNING pasien_id,no_rm''',
                (data['nama_lengkap'], data['jenis_kelamin'], data.get('tanggal_lahir') or None,
                 data.get('alamat'), data.get('nomor_identitas'), data.get('no_telepon'),
                 data.get('penanggung_jawab'), data.get('telepon_pj')))
    return cur.fetchone()


def create_visit(cur, patient, room, data, user, *, mortuary=False):
    # Protect legacy daily MAX+1 numbering, including concurrent legacy inserts.
    cur.execute('LOCK TABLE kunjungan_trx IN SHARE ROW EXCLUSIVE MODE')
    cur.execute('SELECT EXISTS(SELECT 1 FROM kunjungan_trx WHERE pasien_id=%s) AS lama', (patient,))
    lama = cur.fetchone()['lama']
    cur.execute('''INSERT INTO kunjungan_trx(pasien_id,tanggal_kunjungan,ruangan_id,dokter_id,
                   cara_bayar_id,penjamin_id,users_id,status_pengunjung,status_kunjungan,
                   status_antrian,nomor_antrian)
                   VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *''',
                (patient, data['tanggal_kunjungan'], room, data.get('dokter_id') or None,
                 data['cara_bayar_id'], data.get('penjamin_id') or None, user,
                 'PASIEN LAMA' if lama else 'PASIEN BARU',
                 'KUNJUNGAN LAMA' if lama else 'KUNJUNGAN BARU',
                 'PELAYANAN JENAZAH' if mortuary else 'ANTRIAN', 0 if mortuary else None))
    return cur.fetchone()
