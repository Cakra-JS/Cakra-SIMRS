"""Mortuary episodes; all writes use the caller's transaction and dictionary cursor."""
from datetime import datetime, date
from decimal import Decimal
from hashlib import sha256
import json
from uuid import UUID
from zoneinfo import ZoneInfo

from psycopg2.extras import Json
from services.gudang_umum import BusinessError, number, identifier
from services import pendaftaran_shared, farmasi_pemakaian, unit_support

ZONE = ZoneInfo('Asia/Jakarta')
PAGES = dict(dashboard='Dashboard Pemulasaraan Jenazah', pasien_meninggal='Pasien Meninggal',
             penerimaan='Penerimaan Internal', eksternal='Pendaftaran Eksternal', pelayanan='Daftar Pelayanan',
             pengambilan='Pengambilan Jenazah', surat='Surat Kematian', ambulans='Ambulans',
             logistik='Logistik Unit', linen='Perawatan Linen', pegawai='Pegawai dan Lembur',
             laporan='Laporan', konfigurasi='Konfigurasi dan Paket BMHP')


def clean(value):
    if isinstance(value, dict):
        return {k: clean(v) for k,v in value.items()}
    if isinstance(value, (list,tuple)):
        return [clean(v) for v in value]
    if isinstance(value, (datetime,date)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return str(value)
    return value


def text(data, key, required=True, maximum=2000):
    value = data.get(key, '')
    if not isinstance(value,str) or len(value.strip()) > maximum or (required and not value.strip()):
        raise BusinessError(f'{key.replace("_", " ").capitalize()} tidak valid atau belum diisi.')
    return value.strip()


def moment(value, label='Waktu', future=False):
    try:
        result = datetime.fromisoformat(str(value))
        if result.tzinfo:
            result = result.astimezone(ZONE).replace(tzinfo=None)
    except (TypeError,ValueError):
        raise BusinessError(f'{label} tidak valid.')
    if not future and result > now():
        raise BusinessError(f'{label} tidak boleh di masa depan.')
    return result


def now():
    return datetime.now(ZONE).replace(tzinfo=None)


def boolean(data, key, default=False):
    value=data.get(key,default)
    if not isinstance(value,bool):
        raise BusinessError(f'{key} harus boolean.')
    return value


def audit(cur, user, action, data, episode=None):
    cur.execute('INSERT INTO pj_audit_log(episode_id,users_id,aksi,data) VALUES(%s,%s,%s,%s)',
                (episode,user,action,Json(clean(data))))


def request_start(cur, user, operation, data):
    try:
        key=str(UUID(str(data.get('request_key'))))
    except (ValueError,TypeError):
        raise BusinessError('request_key UUID wajib diisi.')
    fingerprint=sha256(json.dumps(data,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    cur.execute('SELECT pg_advisory_xact_lock(hashtextextended(%s,729006))', (key,))
    cur.execute('SELECT * FROM pj_request_log WHERE request_key=%s', (key,))
    row=cur.fetchone()
    if row:
        if row['users_id'] != user or row['operasi'] != operation or row['fingerprint'] != fingerprint:
            raise BusinessError('Kunci transaksi sudah dipakai untuk permintaan berbeda.')
        return key,row['hasil']
    cur.execute('INSERT INTO pj_request_log(request_key,users_id,operasi,fingerprint) VALUES(%s,%s,%s,%s)',
                (key,user,operation,fingerprint))
    return key,None


def request_finish(cur,key,value):
    cur.execute('UPDATE pj_request_log SET hasil=%s WHERE request_key=%s', (Json(clean(value)),key))
    return value


def admin(cur, user, role):
    cur.execute('''SELECT 1 FROM users_mst u JOIN role_mst r USING(role_id)
                   WHERE u.users_id=%s AND u.role_id=%s AND u.status AND lower(r.role_nama)='admin' ''', (user,role))
    return bool(cur.fetchone())


def rooms(cur, user, role, source=False):
    cur.execute('''SELECT r.* FROM ruangan_mst r WHERE r.status AND
                   (%s OR EXISTS(SELECT 1 FROM role_klinik_map a WHERE a.role_id=%s AND a.ruangan_id=r.ruangan_id))
                   AND (%s OR EXISTS(SELECT 1 FROM pj_ruangan_map p WHERE p.ruangan_id=r.ruangan_id AND p.aktif))
                   ORDER BY r.ruangan_nama''', (admin(cur,user,role),role,source))
    return cur.fetchall()


def room(cur, value, user, role, source=False):
    rid=identifier(value)
    found=next((r for r in rooms(cur,user,role,source) if r['ruangan_id']==rid),None)
    if not found:
        raise BusinessError('Ruangan tidak aktif, belum dikonfigurasi, atau di luar hak akses.')
    return found


def episode(cur, value, user, role, editable=False):
    cur.execute('SELECT * FROM pj_episode_trx WHERE episode_id=%s FOR UPDATE', (identifier(value),))
    row=cur.fetchone()
    if not row:
        raise BusinessError('Episode tidak ditemukan.')
    room(cur,row['ruangan_id'],user,role)
    if editable and row['status'] in ('DISERAHKAN','DIBATALKAN'):
        raise BusinessError('Episode sudah ditutup.')
    return row


def reference(cur, table, column, value, active='status'):
    # Identifiers are constants supplied by application code only.
    value=identifier(value)
    cur.execute(f'SELECT * FROM {table} WHERE {column}=%s'+(f' AND {active}=true' if active else ''),(value,))
    row=cur.fetchone()
    if not row:
        raise BusinessError(f'Data {table} tidak aktif atau tidak ditemukan.')
    return row


def record_death(cur,data,user,role,external=False):
    cur.execute('SELECT * FROM kunjungan_trx WHERE kunjungan_id=%s FOR UPDATE', (identifier(data.get('kunjungan_id')),))
    visit=cur.fetchone()
    if not visit:
        raise BusinessError('Kunjungan tidak ditemukan.')
    cur.execute('SELECT * FROM pasien_mst WHERE pasien_id=%s FOR UPDATE', (visit['pasien_id'],))
    patient=cur.fetchone()
    cur.execute('SELECT * FROM kunjungan_inap_trx WHERE kunjungan_inap_id=%s FOR UPDATE',(visit['kunjungan_inap_id'],))
    inpatient=cur.fetchone()
    origin=(inpatient or {}).get('ruangan_id') or visit['ruangan_id']
    room(cur,origin,user,role,source=True)
    cur.execute('SELECT * FROM pj_kematian_trx WHERE pasien_id=%s AND aktif FOR UPDATE', (visit['pasien_id'],))
    previous=cur.fetchone()
    if previous:
        if previous['kunjungan_id'] != visit['kunjungan_id']:
            raise BusinessError('Pasien sudah memiliki catatan kematian pada kunjungan lain.')
        if data.get('waktu_meninggal') and moment(data['waktu_meninggal']) != previous['waktu_meninggal']:
            raise BusinessError('Waktu meninggal berbeda. Gunakan proses koreksi catatan kematian.')
        return previous
    when=moment(data.get('waktu_meninggal'),'Waktu meninggal')
    if patient['tanggal_lahir'] and when.date()<patient['tanggal_lahir']:
        raise BusinessError('Waktu meninggal sebelum tanggal lahir pasien.')
    if not external and when < visit['tanggal_kunjungan']:
        # DOA is a supported explicit exception.
        if not boolean(data,'doa'):
            raise BusinessError('Meninggal sebelum kunjungan hanya diperbolehkan untuk DOA.')
    doctor=identifier(data['dokter_id']) if data.get('dokter_id') else None
    if doctor:
        reference(cur,'dokter_mst','dokter_id',doctor)
    cur.execute('SELECT * FROM kunjungan_pulang_trx WHERE kunjungan_id=%s AND NOT dibatalkan ORDER BY kunjungan_pulang_id DESC LIMIT 1 FOR UPDATE',(visit['kunjungan_id'],))
    discharged=cur.fetchone()
    cur.execute("SELECT * FROM cara_pulang_mst WHERE cara_pulang_kode='MENINGGAL' AND is_active")
    death_type=cur.fetchone()
    if not death_type:
        raise BusinessError('Master cara pulang MENINGGAL belum tersedia.')
    if discharged and discharged['cara_pulang_id'] != death_type['cara_pulang_id']:
        raise BusinessError('Kunjungan sudah dipulangkan dengan cara lain.')
    snapshot=dict(tanggal_meninggal=patient['tanggal_meninggal'],status_antrian=visit['status_antrian'],
                  tanggal_pulang=(inpatient or {}).get('tanggal_pulang'),kunjungan_inap_id=visit['kunjungan_inap_id'],
                  pulang_dibuat=not bool(discharged),kamar=[])
    if inpatient and not discharged:
        cur.execute('''SELECT k.*,b.status_bed FROM kunjungan_inap_kamar_trx k JOIN bed_mst b USING(bed_id)
                       WHERE k.kunjungan_inap_id=%s AND k.tanggal_keluar IS NULL ORDER BY k.bed_id FOR UPDATE OF k,b''',
                    (inpatient['kunjungan_inap_id'],))
        snapshot['kamar']=cur.fetchall()
        for stay in snapshot['kamar']:
            if when<stay['tanggal_masuk']:
                raise BusinessError('Waktu meninggal sebelum masuk kamar terakhir.')
            cur.execute('UPDATE kunjungan_inap_kamar_trx SET tanggal_keluar=%s WHERE kunjungan_kamar_id=%s',(when,stay['kunjungan_kamar_id']))
            cur.execute("UPDATE bed_mst SET status_bed='TERSEDIA',updated_at=now() WHERE bed_id=%s",(stay['bed_id'],))
    cur.execute('''INSERT INTO pj_kematian_trx(pasien_id,kunjungan_id,ruangan_asal_id,waktu_meninggal,penyebab,dokter_id,users_id,data_sebelum)
                   VALUES(%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *''',
                (visit['pasien_id'],visit['kunjungan_id'],origin,when,text(data,'penyebab',False),doctor,user,Json(clean(snapshot))))
    death=cur.fetchone()
    if not discharged:
        cur.execute('''INSERT INTO kunjungan_pulang_trx(kunjungan_id,kunjungan_nginap_id,cara_pulang_id,keterangan,users_id,tanggal_pulang)
                       VALUES(%s,%s,%s,%s,%s,%s) RETURNING *''',
                    (visit['kunjungan_id'],visit['kunjungan_inap_id'],death_type['cara_pulang_id'],'Pemulasaraan Jenazah',user,when))
        discharged=cur.fetchone()
    cur.execute('UPDATE pj_kematian_trx SET kunjungan_pulang_id=%s WHERE kematian_id=%s', (discharged['kunjungan_pulang_id'],death['kematian_id']))
    cur.execute('UPDATE pasien_mst SET tanggal_meninggal=%s WHERE pasien_id=%s',(when,visit['pasien_id']))
    cur.execute("UPDATE kunjungan_trx SET status_antrian='SUDAH PULANG' WHERE kunjungan_id=%s",(visit['kunjungan_id'],))
    if inpatient:
        cur.execute('UPDATE kunjungan_inap_trx SET tanggal_pulang=%s WHERE kunjungan_inap_id=%s',(when,inpatient['kunjungan_inap_id']))
    audit(cur,user,'CATAT_KEMATIAN',death)
    return death


def receive(cur,data,user,role,external=False):
    dest=room(cur,data.get('ruangan_id'),user,role)
    when=moment(data.get('waktu_terima'),'Waktu penerimaan')
    if not dest['instalasi_id'] or not dest['kelas_pelayanan_id']:
        raise BusinessError('Lengkapi instalasi dan kelas pelayanan ruangan jenazah.')
    if external:
        reference(cur,'cara_bayar_mst','cara_bayar_id',data.get('cara_bayar_id'))
        if data.get('penjamin_id'):
            reference(cur,'penjamin_mst','penjamin_id',data['penjamin_id'])
        if data.get('pasien_id'):
            patient=reference(cur,'pasien_mst','pasien_id',data['pasien_id'])
        else:
            name=text(data,'nama_lengkap',maximum=150)
            sex=text(data,'jenis_kelamin')
            if sex not in ('L','P','Laki-laki','Perempuan'):
                raise BusinessError('Jenis kelamin tidak valid.')
            sex={'L':'Laki-laki','P':'Perempuan'}.get(sex,sex)
            if data.get('tanggal_lahir'):
                try:
                    born=date.fromisoformat(data['tanggal_lahir'])
                except ValueError:
                    raise BusinessError('Tanggal lahir tidak valid.')
                if born>moment(data.get('waktu_meninggal')).date():
                    raise BusinessError('Tanggal lahir setelah tanggal meninggal.')
            patient=pendaftaran_shared.create_patient(cur,dict(data,nama_lengkap=name,jenis_kelamin=sex))
        cur.execute('SELECT pasien_id FROM pasien_mst WHERE pasien_id=%s FOR UPDATE',(patient['pasien_id'],))
        cur.execute('SELECT 1 FROM pj_kematian_trx WHERE pasien_id=%s AND aktif',(patient['pasien_id'],))
        if cur.fetchone():
            raise BusinessError('Pasien sudah tercatat meninggal. Gunakan penerimaan internal dari kunjungan yang tercatat.')
        cur.execute("SELECT 1 FROM kunjungan_trx WHERE pasien_id=%s AND status_antrian NOT IN ('SUDAH PULANG','BATAL','LUNAS') AND status_kunjungan<>'BATAL'",(patient['pasien_id'],))
        if cur.fetchone():
            raise BusinessError('Pasien memiliki kunjungan aktif. Gunakan penerimaan internal.')
        if data.get('dokter_id'):
            reference(cur,'dokter_mst','dokter_id',data['dokter_id'])
        visit=pendaftaran_shared.create_visit(cur,patient['pasien_id'],dest['ruangan_id'],dict(data,tanggal_kunjungan=when),user,mortuary=True)
        data=dict(data,kunjungan_id=visit['kunjungan_id'])
    death=record_death(cur,data,user,role,external)
    if when<death['waktu_meninggal']:
        raise BusinessError('Waktu penerimaan sebelum waktu meninggal.')
    cur.execute('SELECT 1 FROM pj_episode_trx WHERE kematian_id=%s AND status<>%s',(death['kematian_id'],'DIBATALKAN'))
    if cur.fetchone():
        raise BusinessError('Episode aktif untuk kematian ini sudah ada.')
    cur.execute('''INSERT INTO pj_episode_trx(kematian_id,pasien_id,kunjungan_id,ruangan_id,asal,waktu_terima,
                   penanggung_jawab,telepon_pj,rujukan,keterangan,users_id)
                   VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *''',
                (death['kematian_id'],death['pasien_id'],death['kunjungan_id'],dest['ruangan_id'],
                 'EKSTERNAL' if external else 'INTERNAL',when,text(data,'penanggung_jawab',maximum=150),
                 text(data,'telepon_pj',False,50),text(data,'rujukan',False),text(data,'keterangan',False),user))
    row=cur.fetchone()
    audit(cur,user,'TERIMA_JENAZAH',row,row['episode_id'])
    return row


def correct_death(cur, death_id, data, user, role):
    cur.execute('SELECT * FROM pj_kematian_trx WHERE kematian_id=%s',(identifier(death_id),))
    death=cur.fetchone()
    if not death or not death['aktif']:
        raise BusinessError('Catatan kematian tidak aktif.')
    # Match receive's lock order so corrections cannot race with a new episode.
    cur.execute('SELECT kunjungan_id FROM kunjungan_trx WHERE kunjungan_id=%s FOR UPDATE',(death['kunjungan_id'],))
    cur.execute('SELECT pasien_id FROM pasien_mst WHERE pasien_id=%s FOR UPDATE',(death['pasien_id'],))
    cur.execute('SELECT * FROM pj_kematian_trx WHERE kematian_id=%s FOR UPDATE',(death['kematian_id'],))
    death=cur.fetchone()
    if not death['aktif']:
        raise BusinessError('Catatan kematian sudah dikoreksi.')
    room(cur,death['ruangan_asal_id'],user,role,source=True)
    reason=text(data,'alasan')
    cur.execute('''SELECT 1 FROM pj_episode_trx e WHERE e.kematian_id=%s AND (e.status<>'DIBATALKAN'
                   OR EXISTS(SELECT 1 FROM pj_surat_trx s WHERE s.episode_id=e.episode_id AND s.aktif)
                   OR EXISTS(SELECT 1 FROM pj_pengambilan_trx p WHERE p.episode_id=e.episode_id AND p.aktif))''',(death['kematian_id'],))
    if cur.fetchone():
        raise BusinessError('Koreksi dependensi episode, surat, atau pengambilan dahulu.')
    previous=death['data_sebelum']
    for stay in previous.get('kamar',[]):
        cur.execute('SELECT * FROM bed_mst WHERE bed_id=%s FOR UPDATE',(stay['bed_id'],))
        bed=cur.fetchone()
        cur.execute('SELECT 1 FROM kunjungan_inap_kamar_trx WHERE bed_id=%s AND tanggal_keluar IS NULL AND kunjungan_kamar_id<>%s',
                    (stay['bed_id'],stay['kunjungan_kamar_id']))
        if cur.fetchone() or bed['status_bed']!='TERSEDIA':
            raise BusinessError('Bed lama sudah digunakan. Selesaikan penempatan pasien sebelum koreksi meninggal.')
        cur.execute('UPDATE kunjungan_inap_kamar_trx SET tanggal_keluar=%s WHERE kunjungan_kamar_id=%s',(stay['tanggal_keluar'],stay['kunjungan_kamar_id']))
        cur.execute('UPDATE bed_mst SET status_bed=%s,updated_at=now() WHERE bed_id=%s',(stay['status_bed'],stay['bed_id']))
    cur.execute('UPDATE pj_kematian_trx SET aktif=false,alasan_koreksi=%s WHERE kematian_id=%s',(reason,death['kematian_id']))
    cur.execute('UPDATE pasien_mst SET tanggal_meninggal=%s WHERE pasien_id=%s',(previous.get('tanggal_meninggal'),death['pasien_id']))
    cur.execute('UPDATE kunjungan_trx SET status_antrian=%s WHERE kunjungan_id=%s',(previous.get('status_antrian'),death['kunjungan_id']))
    cur.execute('UPDATE kunjungan_inap_trx SET tanggal_pulang=%s WHERE kunjungan_inap_id=%s',(previous.get('tanggal_pulang'),previous.get('kunjungan_inap_id')))
    if previous.get('pulang_dibuat'):
        # Retain the discharge record for audit, mark the correction explicitly.
        cur.execute("UPDATE kunjungan_pulang_trx SET dibatalkan=true,keterangan=COALESCE(keterangan,'')||%s,updated_at=now() WHERE kunjungan_pulang_id=%s",(' | DIBATALKAN: '+reason,death['kunjungan_pulang_id']))
    audit(cur,user,'KOREKSI_KEMATIAN',dict(kematian_id=death_id,alasan=reason))
    return dict(kematian_id=death_id,aktif=False)


def charge(cur,e,action_id,qty,when,user,doctor=None,kind='TINDAKAN',price_factor=Decimal(1)):
    qty=number(qty,minimum=Decimal(1),maximum=Decimal(100000))
    if qty!=int(qty):
        raise BusinessError('Jumlah tindakan harus bilangan bulat.')
    cur.execute('SELECT * FROM kunjungan_trx WHERE kunjungan_id=%s',(e['kunjungan_id'],))
    visit=cur.fetchone()
    cur.execute('SELECT * FROM ruangan_mst WHERE ruangan_id=%s',(e['ruangan_id'],))
    dest=cur.fetchone()
    reference(cur,'tindakan_mst','tindakan_id',action_id)
    cur.execute('''SELECT 1 FROM tindakan_ruangan_map WHERE ruangan_id=%s AND tindakan_id=%s AND status''',(e['ruangan_id'],action_id))
    if not cur.fetchone():
        raise BusinessError('Tindakan belum dipetakan ke ruangan jenazah.')
    cur.execute('''SELECT * FROM tarif_tindakan_mst WHERE tindakan_id=%s AND kelas_pelayanan_id=%s
                   AND cara_bayar_id=%s AND status ORDER BY tarif_tindakan_id DESC LIMIT 1''',
                (action_id,dest['kelas_pelayanan_id'],visit['cara_bayar_id']))
    tariff=cur.fetchone()
    if not tariff:
        raise BusinessError('Tarif aktif untuk kelas dan cara bayar tidak ditemukan.')
    if doctor:
        reference(cur,'dokter_mst','dokter_id',doctor)
    price=tariff['tarif_total']*price_factor
    if not price.is_finite() or price<0:
        raise BusinessError('Tarif tidak boleh negatif.')
    cur.execute('''INSERT INTO kunjungan_detail(kunjungan_id,tindakan_id,ruangan_id,instalasi_id,dokter_id,users_id,
                   cara_bayar_id,penjamin_id,kelas_pelayanan_id,tanggal_tindakan,jumlah,harga,source_modul,kunjungan_inap_id)
                   VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'PEMULASARAAN_JENAZAH',%s) RETURNING *''',
                (e['kunjungan_id'],action_id,e['ruangan_id'],dest['instalasi_id'],doctor,user,visit['cara_bayar_id'],
                 visit['penjamin_id'],dest['kelas_pelayanan_id'],when,int(qty),price,visit['kunjungan_inap_id']))
    detail=cur.fetchone()
    cur.execute('''INSERT INTO kunjungan_detail_komponen(kunjungan_detail_id,tarif_detail_id,komponen_tarif_id,dokter_id,harga,jumlah,subtotal)
                   SELECT %s,tarif_detail_id,komponen_tarif_id,%s,jumlah*%s,%s,jumlah*%s*%s
                   FROM tarif_tindakan_komponen WHERE tarif_tindakan_id=%s''',
                (detail['kunjungan_detail_id'],doctor,price_factor,int(qty),price_factor,int(qty),tariff['tarif_tindakan_id']))
    cur.execute('''INSERT INTO pj_tindakan_trx(episode_id,kunjungan_detail_id,jenis,snapshot)
                   VALUES(%s,%s,%s,%s) RETURNING *''',(e['episode_id'],detail['kunjungan_detail_id'],kind,Json(clean(detail))))
    result=cur.fetchone()
    cur.execute("UPDATE pj_episode_trx SET status='DALAM_PELAYANAN' WHERE episode_id=%s AND status='DITERIMA'",(e['episode_id'],))
    return result


def add_materials(cur,e,items,when,user,parent=None):
    if not isinstance(items,list) or len(items)>100:
        raise BusinessError('Daftar bahan tidak valid (maksimal 100 baris).')
    if not items:
        return []
    normalized=[]
    for item in items:
        if not isinstance(item,dict):
            raise BusinessError('Baris bahan tidak valid.')
        drug=reference(cur,'obat_mst','obat_id',item.get('obat_id'))
        normalized.append(dict(obat_id=drug['obat_id'],qty=number(item.get('qty'),minimum=Decimal('.0001'),maximum=Decimal(100000)),
                               ditagihkan=boolean(item,'ditagihkan')))
    consumed=farmasi_pemakaian.consume(cur,e['ruangan_id'],user,when,normalized,f"PJ episode {e['episode_id']}")
    result=[]
    for item in consumed:
        bill=None
        if item['ditagihkan']:
            cur.execute('SELECT tindakan_id FROM pj_bmhp_tarif_map WHERE obat_id=%s',(item['obat_id'],))
            mapping=cur.fetchone()
            if not mapping:
                raise BusinessError('Pemetaan tarif BMHP belum tersedia.')
            bill=charge(cur,e,mapping['tindakan_id'],1,when,user,kind='BMHP',price_factor=item['qty'])['id']
        cur.execute('''INSERT INTO pj_bahan_trx(episode_id,tindakan_pj_id,biaya_pj_id,pemakaian_id,pemakaian_detail_id,obat_id,qty,ditagihkan)
                       VALUES(%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *''',
                    (e['episode_id'],parent,bill,item['pemakaian_id'],item['pemakaian_detail_id'],item['obat_id'],item['qty'],item['ditagihkan']))
        result.append(cur.fetchone())
    cur.execute("UPDATE pj_episode_trx SET status='DALAM_PELAYANAN' WHERE episode_id=%s AND status='DITERIMA'",(e['episode_id'],))
    return result


def add_action(cur,e,data,user):
    when=moment(data.get('waktu_tindakan'),'Waktu tindakan')
    if when<e['waktu_terima']:
        raise BusinessError('Tindakan sebelum penerimaan.')
    row=charge(cur,e,identifier(data.get('tindakan_id')),data.get('qty',1),when,user,identifier(data['dokter_id']) if data.get('dokter_id') else None)
    cur.execute('SELECT * FROM pj_paket_bmhp WHERE tindakan_id=%s ORDER BY obat_id',(data['tindakan_id'],))
    paket=[dict(x,qty=x['qty']*number(data.get('qty',1))) for x in cur.fetchall()]
    items=data.get('bahan',[])
    if not isinstance(items,list):
        raise BusinessError('Bahan harus berupa daftar.')
    add_materials(cur,e,paket+items,when,user,row['id'])
    audit(cur,user,'TAMBAH_TINDAKAN',row,e['episode_id'])
    return row


def cancel_charge(cur, row, reason):
    if not row['aktif']:
        return
    cur.execute('SELECT * FROM kunjungan_detail WHERE kunjungan_detail_id=%s FOR UPDATE',(row['kunjungan_detail_id'],))
    detail=cur.fetchone()
    if detail['pembayaran_kunjungan_id']:
        raise BusinessError('Item sudah dibayar. Lakukan koreksi melalui kasir dahulu.')
    cur.execute('UPDATE pj_tindakan_trx SET aktif=false,alasan_batal=%s WHERE id=%s',(reason,row['id']))
    # Keep the item and tariff snapshot for audit; neutralize it for legacy cashiers.
    cur.execute('UPDATE kunjungan_detail SET jumlah=0,harga=0 WHERE kunjungan_detail_id=%s',(row['kunjungan_detail_id'],))
    cur.execute('UPDATE kunjungan_detail_komponen SET jumlah=0,harga=0,subtotal=0 WHERE kunjungan_detail_id=%s',(row['kunjungan_detail_id'],))


def reverse_material(cur,b,user,reason):
    if b['biaya_pj_id']:
        cur.execute('SELECT * FROM pj_tindakan_trx WHERE id=%s FOR UPDATE',(b['biaya_pj_id'],))
        cancel_charge(cur,cur.fetchone(),reason)
    farmasi_pemakaian.reverse(cur,b['pemakaian_detail_id'],user,reason)
    cur.execute('UPDATE pj_bahan_trx SET aktif=false WHERE id=%s',(b['id'],))


def cancel_item(cur,e,item_id,data,user):
    reason=text(data,'alasan')
    cur.execute('SELECT * FROM pj_tindakan_trx WHERE id=%s AND episode_id=%s FOR UPDATE',(identifier(item_id),e['episode_id']))
    row=cur.fetchone()
    if not row or not row['aktif'] or row['jenis']!='TINDAKAN':
        raise BusinessError('Item tindakan tidak aktif. Bahan dan ambulans dibatalkan melalui proses asalnya.')
    cur.execute('SELECT * FROM pj_bahan_trx WHERE tindakan_pj_id=%s AND aktif ORDER BY id FOR UPDATE',(row['id'],))
    for material in cur.fetchall():
        reverse_material(cur,material,user,reason)
    cancel_charge(cur,row,reason)
    audit(cur,user,'BATAL_TINDAKAN',dict(id=item_id,alasan=reason),e['episode_id'])
    return dict(id=item_id,aktif=False)


def cancel_episode(cur,e,data,user):
    reason=text(data,'alasan')
    cur.execute("SELECT 1 FROM pj_ambulans_trx WHERE episode_id=%s AND status IN ('DIPESAN','BERANGKAT')",(e['episode_id'],))
    if cur.fetchone():
        raise BusinessError('Selesaikan atau batalkan pemesanan ambulans dahulu.')
    cur.execute('SELECT * FROM pj_bahan_trx WHERE episode_id=%s AND aktif ORDER BY id FOR UPDATE',(e['episode_id'],))
    for material in cur.fetchall():
        reverse_material(cur,material,user,reason)
    cur.execute('SELECT * FROM pj_tindakan_trx WHERE episode_id=%s AND aktif ORDER BY id FOR UPDATE',(e['episode_id'],))
    for row in cur.fetchall():
        cancel_charge(cur,row,reason)
    cur.execute("UPDATE pj_episode_trx SET status='DIBATALKAN' WHERE episode_id=%s",(e['episode_id'],))
    audit(cur,user,'BATAL_EPISODE',dict(alasan=reason),e['episode_id'])
    return dict(episode_id=e['episode_id'],status='DIBATALKAN')


def pickup(cur,e,data,user):
    when=moment(data.get('waktu_ambil'),'Waktu pengambilan')
    if when<e['waktu_terima']:
        raise BusinessError('Pengambilan sebelum penerimaan.')
    cur.execute('SELECT max(k.tanggal_tindakan) t FROM pj_tindakan_trx p JOIN kunjungan_detail k USING(kunjungan_detail_id) WHERE p.episode_id=%s AND p.aktif',(e['episode_id'],))
    last=cur.fetchone()['t']
    if last and when<last:
        raise BusinessError('Pengambilan sebelum tindakan terakhir.')
    # Transport may be planned at handover; it does not block release.
    cur.execute('''INSERT INTO pj_pengambilan_trx(episode_id,waktu_ambil,nama,hubungan,identitas,alamat,telepon,keterangan,users_id)
                   VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *''',
                (e['episode_id'],when,text(data,'nama',maximum=150),text(data,'hubungan',maximum=100),text(data,'identitas',False,100),
                 text(data,'alamat'),text(data,'telepon',False,50),text(data,'keterangan',False),user))
    row=cur.fetchone()
    items=data.get('barang',[])
    if not isinstance(items,list) or len(items)>100:
        raise BusinessError('Daftar barang tidak valid.')
    for item in items:
        if not isinstance(item,dict):
            raise BusinessError('Baris barang tidak valid.')
        cur.execute('INSERT INTO pj_barang_serah_detail(pengambilan_id,nama,qty,keterangan) VALUES(%s,%s,%s,%s)',
                    (row['id'],text(item,'nama',maximum=150),number(item.get('qty'),minimum=Decimal('.0001')),text(item,'keterangan',False)))
    cur.execute("UPDATE pj_episode_trx SET status='DISERAHKAN' WHERE episode_id=%s",(e['episode_id'],))
    audit(cur,user,'SERAH_TERIMA',row,e['episode_id'])
    return row


def notify_pickup(cur, episode_id):
    cur.execute('''INSERT INTO pj_notifikasi_trx(episode_id,ruangan_id,pesan)
                   SELECT e.episode_id,k.ruangan_asal_id,'Jenazah telah diserahkan: '||p.nama_lengkap
                   FROM pj_episode_trx e JOIN pj_kematian_trx k USING(kematian_id) JOIN pasien_mst p ON p.pasien_id=e.pasien_id
                   WHERE e.episode_id=%s AND e.status='DISERAHKAN' ON CONFLICT(episode_id) DO NOTHING''',(episode_id,))


def certificate(cur,e,data,user):
    cur.execute('SELECT * FROM pj_surat_trx WHERE episode_id=%s AND aktif',(e['episode_id'],))
    if cur.fetchone():
        raise BusinessError('Surat aktif sudah ada. Cetak ulang atau batalkan surat tersebut.')
    doctor=reference(cur,'dokter_mst','dokter_id',data.get('dokter_id'))
    when=moment(data.get('tanggal'),'Tanggal surat')
    cur.execute('SELECT * FROM pasien_mst WHERE pasien_id=%s',(e['pasien_id'],))
    patient=cur.fetchone()
    cur.execute('SELECT * FROM pj_kematian_trx WHERE kematian_id=%s',(e['kematian_id'],))
    death=cur.fetchone()
    if when<death['waktu_meninggal']:
        raise BusinessError('Tanggal surat sebelum waktu meninggal.')
    cur.execute('SELECT * FROM profil_rs WHERE status ORDER BY profil_rs_id LIMIT 1')
    hospital=cur.fetchone() or {}
    cur.execute("SELECT nextval('pj_nomor_surat_seq') n")
    nomor=f"SKK/{when.year}/{cur.fetchone()['n']:06d}"
    snapshot=clean(dict(pasien=patient,kematian=death,dokter=doctor,rumah_sakit=hospital))
    cur.execute('''INSERT INTO pj_surat_trx(episode_id,nomor,tanggal,dokter_id,penyebab,snapshot,users_id)
                   VALUES(%s,%s,%s,%s,%s,%s,%s) RETURNING *''',
                (e['episode_id'],nomor,when,doctor['dokter_id'],text(data,'penyebab'),Json(snapshot),user))
    row=cur.fetchone()
    audit(cur,user,'BUAT_SURAT',dict(id=row['id'],nomor=nomor),e['episode_id'])
    return row


def ambulance_book(cur,e,data,user):
    reference(cur,'pj_kendaraan_mst','id',data.get('kendaraan_id'),'aktif')
    reference(cur,'pegawai_mst','pegawai_id',data.get('pengemudi_id'),None)
    if data.get('pelaksana_id'):
        reference(cur,'pegawai_mst','pegawai_id',data['pelaksana_id'],None)
    reference(cur,'tindakan_mst','tindakan_id',data.get('tindakan_id'))
    cur.execute('''INSERT INTO pj_ambulans_trx(episode_id,kendaraan_id,pengemudi_id,pelaksana_id,tujuan,waktu_rencana,tindakan_id,keterangan)
                   VALUES(%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *''',
                (e['episode_id'],data['kendaraan_id'],data['pengemudi_id'],data.get('pelaksana_id') or None,text(data,'tujuan'),
                 moment(data.get('waktu_rencana'),'Rencana berangkat',future=True),data['tindakan_id'],text(data,'keterangan',False)))
    row=cur.fetchone()
    audit(cur,user,'PESAN_AMBULANS',row,e['episode_id'])
    return row


def ambulance_update(cur,e,aid,data,user):
    cur.execute('SELECT * FROM pj_ambulans_trx WHERE id=%s AND episode_id=%s FOR UPDATE',(identifier(aid),e['episode_id']))
    row=cur.fetchone()
    if not row:
        raise BusinessError('Pemesanan tidak ditemukan.')
    status=text(data,'status')
    allowed={'DIPESAN':('BERANGKAT','DIBATALKAN'),'BERANGKAT':('SELESAI',)}
    if status not in allowed.get(row['status'],()):
        raise BusinessError('Perubahan status ambulans tidak valid.')
    when=moment(data.get('waktu'),'Waktu realisasi')
    if when<e['waktu_terima'] or (row['waktu_berangkat'] and when<row['waktu_berangkat']):
        raise BusinessError('Urutan waktu ambulans tidak valid.')
    if status=='BERANGKAT':
        reference(cur,'pj_kendaraan_mst','id',row['kendaraan_id'],'aktif')
        cur.execute('SELECT id FROM pj_kendaraan_mst WHERE id=%s FOR UPDATE',(row['kendaraan_id'],))
        cur.execute('SELECT pegawai_id FROM pegawai_mst WHERE pegawai_id=%s FOR UPDATE',(row['pengemudi_id'],))
        bill=charge(cur,e,row['tindakan_id'],1,when,user,kind='AMBULANS')
        add_materials(cur,e,data.get('bahan',[]),when,user,bill['id'])
        cur.execute("UPDATE pj_ambulans_trx SET status=%s,waktu_berangkat=%s,biaya_pj_id=%s WHERE id=%s",(status,when,bill['id'],row['id']))
    elif status=='SELESAI':
        cur.execute('UPDATE pj_ambulans_trx SET status=%s,waktu_selesai=%s WHERE id=%s',(status,when,row['id']))
    else:
        text(data,'alasan')
        cur.execute('UPDATE pj_ambulans_trx SET status=%s,keterangan=keterangan||%s WHERE id=%s',(status,' | '+data['alasan'],row['id']))
    audit(cur,user,'STATUS_AMBULANS',dict(id=aid,status=status),e['episode_id'])
    return dict(id=aid,status=status)
