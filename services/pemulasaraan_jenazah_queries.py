"""Read models and reconciled reports. All room lists come from access checks."""
from datetime import date
from services import pemulasaraan_jenazah as pj
from services.gudang_umum import BusinessError, identifier


def period(args):
    try:
        start=date.fromisoformat(args.get('start_date') or pj.now().date().replace(day=1).isoformat())
        end=date.fromisoformat(args.get('end_date') or pj.now().date().isoformat())
    except ValueError:
        raise BusinessError('Rentang tanggal tidak valid.')
    if end<start or (end-start).days>3660:
        raise BusinessError('Rentang tanggal harus berurutan dan maksimal 10 tahun.')
    return start,end


def pagination(args):
    try:
        page=max(1,int(args.get('page',1)))
        limit=min(100,max(1,int(args.get('limit',25))))
    except (ValueError,TypeError):
        raise BusinessError('Pagination tidak valid.')
    return page,limit


def options(cur,user,role):
    result=dict(ruangan=pj.rooms(cur,user,role),ruangan_asal=pj.rooms(cur,user,role,source=True))
    for key,sql in {
        'dokter':'SELECT dokter_id,nama_dokter FROM dokter_mst WHERE status ORDER BY nama_dokter',
        'pegawai':'SELECT pegawai_id,nama_lengkap,nip,ruangan_id FROM pegawai_mst ORDER BY nama_lengkap',
        'cara_bayar':'SELECT cara_bayar_id,cara_bayar_nama FROM cara_bayar_mst WHERE status ORDER BY cara_bayar_nama',
        'penjamin':'SELECT penjamin_id,penjamin_nama FROM penjamin_mst WHERE status ORDER BY penjamin_nama',
        'kendaraan':'SELECT * FROM pj_kendaraan_mst WHERE aktif ORDER BY nomor_polisi',
        'tindakan':'''SELECT DISTINCT t.tindakan_id,t.tindakan_nama,m.ruangan_id FROM tindakan_mst t
                      JOIN tindakan_ruangan_map m USING(tindakan_id) WHERE t.status AND m.status ORDER BY t.tindakan_nama''',
        'obat':'SELECT obat_id,kode_obat,nama_obat FROM obat_mst WHERE status ORDER BY nama_obat',
    }.items():
        cur.execute(sql); result[key]=cur.fetchall()
    return result


def search(cur,args,user,role,patients=False):
    query=(args.get('q') or '').strip()
    if len(query)<2 and not args.get('kunjungan_id'):
        return []
    if patients:
        cur.execute('''SELECT pasien_id,no_rm,nama_lengkap,jenis_kelamin,tanggal_lahir,alamat FROM pasien_mst
                       WHERE status AND (no_rm ILIKE %s OR nama_lengkap ILIKE %s OR nomor_identitas ILIKE %s)
                       ORDER BY nama_lengkap LIMIT 20''',('%'+query+'%',)*3)
    else:
        sources=[r['ruangan_id'] for r in pj.rooms(cur,user,role,source=True)]
        cur.execute('''SELECT k.kunjungan_id,k.nomor_kunjungan,k.pasien_id,p.no_rm,p.nama_lengkap,
                       k.tanggal_kunjungan,k.status_antrian,COALESCE(i.ruangan_id,k.ruangan_id) ruangan_asal_id,
                       r.ruangan_nama,d.kematian_id,d.waktu_meninggal
                       FROM kunjungan_trx k JOIN pasien_mst p USING(pasien_id)
                       LEFT JOIN kunjungan_inap_trx i USING(kunjungan_inap_id)
                       JOIN ruangan_mst r ON r.ruangan_id=COALESCE(i.ruangan_id,k.ruangan_id)
                       LEFT JOIN pj_kematian_trx d ON d.kunjungan_id=k.kunjungan_id AND d.aktif
                       WHERE r.ruangan_id=ANY(%s) AND k.batal_periksa_id IS NULL AND k.status_kunjungan<>'BATAL'
                       AND (p.no_rm ILIKE %s OR p.nama_lengkap ILIKE %s OR k.nomor_kunjungan ILIKE %s OR k.kunjungan_id=%s)
                       ORDER BY k.tanggal_kunjungan DESC LIMIT 20''',
                    (sources,'%'+query+'%','%'+query+'%','%'+query+'%',identifier(args['kunjungan_id']) if args.get('kunjungan_id') else None))
    return cur.fetchall()


def episodes(cur,args,user,role):
    start,end=period(args); page,limit=pagination(args)
    rooms=[r['ruangan_id'] for r in pj.rooms(cur,user,role)]
    selected=args.get('ruangan_id')
    if selected:
        rooms=[pj.room(cur,selected,user,role)['ruangan_id']]
    status=args.get('status') or None
    if status and status not in ('DITERIMA','DALAM_PELAYANAN','DISERAHKAN','DIBATALKAN'):
        raise BusinessError('Status tidak valid.')
    query='%'+(args.get('q') or '').strip()+'%'
    cur.execute('''SELECT e.*,p.no_rm,p.nama_lengkap,r.ruangan_nama,k.waktu_meninggal,k.ruangan_asal_id,
                   v.nomor_kunjungan,COUNT(*) OVER() AS total,
                   COALESCE((SELECT sum(d.subtotal) FROM pj_tindakan_trx t JOIN kunjungan_detail d USING(kunjungan_detail_id)
                     WHERE t.episode_id=e.episode_id AND t.aktif),0) tagihan_episode,
                   (SELECT id FROM pj_pengambilan_trx a WHERE a.episode_id=e.episode_id AND a.aktif) pengambilan_id
                   FROM pj_episode_trx e JOIN pasien_mst p ON p.pasien_id=e.pasien_id
                   JOIN ruangan_mst r ON r.ruangan_id=e.ruangan_id JOIN pj_kematian_trx k USING(kematian_id)
                   JOIN kunjungan_trx v ON v.kunjungan_id=e.kunjungan_id
                   WHERE e.ruangan_id=ANY(%s) AND e.waktu_terima::date BETWEEN %s AND %s
                   AND (%s::text IS NULL OR e.status=%s) AND (p.no_rm ILIKE %s OR p.nama_lengkap ILIKE %s OR v.nomor_kunjungan ILIKE %s)
                   ORDER BY e.waktu_terima DESC,e.episode_id DESC LIMIT %s OFFSET %s''',
                (rooms,start,end,status,status,query,query,query,limit,(page-1)*limit))
    rows=cur.fetchall()
    return dict(items=rows,total=rows[0]['total'] if rows else 0,page=page,limit=limit)


def deaths(cur,args,user,role):
    start,end=period(args);page,limit=pagination(args)
    sources=[r['ruangan_id'] for r in pj.rooms(cur,user,role,source=True)]
    cur.execute('''SELECT d.*,p.no_rm,p.nama_lengkap,r.ruangan_nama,k.nomor_kunjungan,COUNT(*) OVER() total,
                   (SELECT episode_id FROM pj_episode_trx e WHERE e.kematian_id=d.kematian_id AND e.status<>'DIBATALKAN') episode_id
                   FROM pj_kematian_trx d JOIN pasien_mst p USING(pasien_id) JOIN kunjungan_trx k ON k.kunjungan_id=d.kunjungan_id
                   JOIN ruangan_mst r ON r.ruangan_id=d.ruangan_asal_id WHERE d.ruangan_asal_id=ANY(%s) AND d.aktif
                   AND d.waktu_meninggal::date BETWEEN %s AND %s AND (p.nama_lengkap ILIKE %s OR p.no_rm ILIKE %s)
                   ORDER BY d.waktu_meninggal DESC LIMIT %s OFFSET %s''',
                (sources,start,end,'%'+args.get('q','')+'%','%'+args.get('q','')+'%',limit,(page-1)*limit))
    rows=cur.fetchall()
    return dict(items=rows,total=rows[0]['total'] if rows else 0,page=page,limit=limit)


def detail(cur,e):
    cur.execute('''SELECT e.*,p.no_rm,p.nama_lengkap,r.ruangan_nama,k.waktu_meninggal,k.penyebab,v.nomor_kunjungan
                   FROM pj_episode_trx e JOIN pasien_mst p ON p.pasien_id=e.pasien_id
                   JOIN ruangan_mst r ON r.ruangan_id=e.ruangan_id JOIN pj_kematian_trx k USING(kematian_id)
                   JOIN kunjungan_trx v ON v.kunjungan_id=e.kunjungan_id WHERE e.episode_id=%s''',(e['episode_id'],))
    result=cur.fetchone()
    for key,sql in {
        'tindakan':'''SELECT t.*,m.tindakan_nama,d.jumlah,d.harga,d.subtotal,d.tanggal_tindakan,d.pembayaran_kunjungan_id
                      FROM pj_tindakan_trx t JOIN kunjungan_detail d USING(kunjungan_detail_id) JOIN tindakan_mst m USING(tindakan_id)
                      WHERE t.episode_id=%s ORDER BY t.id''',
        'bahan':'''SELECT b.*,o.nama_obat FROM pj_bahan_trx b JOIN obat_mst o USING(obat_id) WHERE b.episode_id=%s ORDER BY b.id''',
        'surat':'SELECT id,nomor,tanggal,aktif FROM pj_surat_trx WHERE episode_id=%s ORDER BY id DESC',
        'pengambilan':'SELECT * FROM pj_pengambilan_trx WHERE episode_id=%s ORDER BY id DESC',
        'ambulans':'''SELECT a.*,k.nomor_polisi,p.nama_lengkap pengemudi FROM pj_ambulans_trx a JOIN pj_kendaraan_mst k ON k.id=a.kendaraan_id
                      JOIN pegawai_mst p ON p.pegawai_id=a.pengemudi_id WHERE a.episode_id=%s ORDER BY a.id DESC''',
        'audit':'SELECT a.*,u.username FROM pj_audit_log a JOIN users_mst u USING(users_id) WHERE episode_id=%s ORDER BY a.id DESC LIMIT 100',
    }.items():
        cur.execute(sql,(e['episode_id'],));result[key]=cur.fetchall()
    cur.execute('''SELECT COALESCE((SELECT sum(subtotal) FROM kunjungan_detail WHERE kunjungan_id=%s),0)
                   + COALESCE((SELECT sum(o.grand_total) FROM obat_penjualan_trx o JOIN eresep_trx r ON r.obat_penjualan_id=o.obat_penjualan_id WHERE r.kunjungan_id=%s),0) AS tagihan,
                   COALESCE(sum(total_dibayar),0) dibayar,COALESCE(sum(diskon_pelayanan),0) diskon,
                   COALESCE(sum(pembulatan),0) pembulatan FROM pembayaran_kunjungan_trx WHERE kunjungan_id=%s''',(e['kunjungan_id'],)*3)
    result['keuangan_kunjungan']=cur.fetchone()
    f=result['keuangan_kunjungan']
    f['sisa']=max(0,f['tagihan']+f['pembulatan']-f['diskon']-f['dibayar'])
    return result


REPORTS = dict(register='Buku Register',sensus='Sensus Harian',kunjungan='Kunjungan',cara_masuk='Cara Masuk',
               penyakit='Sepuluh Besar Penyakit',bahan='Pemakaian Bahan',jasa='Jasa Instalasi / Pelaksana',
               biaya='Biaya Pelayanan',pendapatan='Pendapatan Ruangan',pembayaran='Penerimaan Kunjungan Terkait')


def report(cur,kind,args,user,role):
    if kind not in REPORTS:
        raise BusinessError('Laporan tidak tersedia.')
    start,end=period(args)
    rooms=[r['ruangan_id'] for r in pj.rooms(cur,user,role)]
    if args.get('ruangan_id'):
        rooms=[pj.room(cur,args['ruangan_id'],user,role)['ruangan_id']]
    # Sensus is a stock/flow measure; opening balances must include earlier dates.
    if kind=='sensus':
        cur.execute('''SELECT day::date tanggal,
                       count(e.episode_id) FILTER(WHERE e.waktu_terima::date<day::date AND (a.waktu_ambil IS NULL OR a.waktu_ambil::date>=day::date)) awal,
                       count(e.episode_id) FILTER(WHERE e.waktu_terima::date=day::date) masuk,
                       count(e.episode_id) FILTER(WHERE a.waktu_ambil::date=day::date) diambil,
                       count(e.episode_id) FILTER(WHERE e.waktu_terima::date<=day::date AND (a.waktu_ambil IS NULL OR a.waktu_ambil::date>day::date)) akhir
                       FROM generate_series(%s::date,%s::date,'1 day') day
                       LEFT JOIN pj_episode_trx e ON e.ruangan_id=ANY(%s) AND e.status<>'DIBATALKAN'
                       LEFT JOIN pj_pengambilan_trx a ON a.episode_id=e.episode_id AND a.aktif GROUP BY day ORDER BY day''',(start,end,rooms))
        return cur.fetchall()
    cte='''WITH e AS (SELECT * FROM pj_episode_trx WHERE ruangan_id=ANY(%s) AND waktu_terima::date BETWEEN %s AND %s AND status<>'DIBATALKAN') '''
    queries={
        'register':'''SELECT e.episode_id,p.no_rm,p.nama_lengkap,e.asal,e.waktu_terima,d.waktu_meninggal,e.status,a.waktu_ambil,a.nama pengambil
                      FROM e JOIN pasien_mst p USING(pasien_id) JOIN pj_kematian_trx d USING(kematian_id)
                      LEFT JOIN pj_pengambilan_trx a ON a.episode_id=e.episode_id AND a.aktif ORDER BY e.waktu_terima''',
        'kunjungan':'''SELECT e.waktu_terima::date tanggal,r.ruangan_nama,count(*) jumlah,count(*) FILTER(WHERE e.status='DISERAHKAN') diserahkan
                       FROM e JOIN ruangan_mst r USING(ruangan_id) GROUP BY 1,2 ORDER BY 1,2''',
        'cara_masuk':'SELECT asal,count(*) jumlah FROM e GROUP BY asal ORDER BY asal',
        'penyakit':'''SELECT d.diagnosa_x_kode,d.diagnosa_x_nama,count(DISTINCT e.episode_id) jumlah FROM e
                      JOIN soap_trx s USING(kunjungan_id) JOIN soap_diagnosa_icd10_trx sd USING(soap_id)
                      JOIN diagnosa_x_mst d USING(diagnosa_x_id) WHERE sd.diagnosa_utama GROUP BY 1,2 ORDER BY 3 DESC,1 LIMIT 10''',
        'bahan':'''SELECT o.kode_obat,o.nama_obat,b.ditagihkan,sum(b.qty) qty FROM e JOIN pj_bahan_trx b USING(episode_id)
                   JOIN obat_mst o USING(obat_id) WHERE b.aktif GROUP BY 1,2,3 ORDER BY 2''',
        'jasa':'''SELECT r.ruangan_nama,COALESCE(dm.nama_dokter,'Tanpa dokter') pelaksana,k.komponen_tarif_id,
                  sum(k.harga*k.jumlah) nilai FROM e JOIN pj_tindakan_trx t USING(episode_id)
                  JOIN kunjungan_detail_komponen k USING(kunjungan_detail_id) LEFT JOIN dokter_mst dm ON dm.dokter_id=k.dokter_id
                  JOIN ruangan_mst r ON r.ruangan_id=e.ruangan_id WHERE t.aktif GROUP BY 1,2,3 ORDER BY 1,2''',
        'biaya':'''SELECT e.episode_id,p.no_rm,p.nama_lengkap,t.jenis,m.tindakan_nama,d.jumlah,d.harga,d.subtotal
                   FROM e JOIN pasien_mst p USING(pasien_id) JOIN pj_tindakan_trx t USING(episode_id)
                   JOIN kunjungan_detail d USING(kunjungan_detail_id) JOIN tindakan_mst m USING(tindakan_id) WHERE t.aktif ORDER BY e.episode_id,t.id''',
        'pendapatan':'''SELECT r.ruangan_nama,sum(d.subtotal) nilai_tagihan,
                        COALESCE(sum(d.subtotal) FILTER(WHERE d.pembayaran_kunjungan_id IS NOT NULL),0) tagihan_terhubung_pembayaran
                        FROM e JOIN pj_tindakan_trx t USING(episode_id) JOIN kunjungan_detail d USING(kunjungan_detail_id)
                        JOIN ruangan_mst r ON r.ruangan_id=e.ruangan_id WHERE t.aktif GROUP BY 1 ORDER BY 1''',
        'pembayaran':'''SELECT b.no_pembayaran,b.tanggal_pembayaran,b.kunjungan_id,b.total_dibayar penerimaan_kunjungan,
                        b.diskon_pelayanan,b.pembulatan FROM pembayaran_kunjungan_trx b
                        WHERE EXISTS(SELECT 1 FROM e WHERE e.kunjungan_id=b.kunjungan_id) ORDER BY b.tanggal_pembayaran''',
    }
    cur.execute(cte+queries[kind],(rooms,start,end))
    return cur.fetchall()


def dashboard(cur,args,user,role):
    rows=report(cur,'register',args,user,role)
    return dict(jumlah=len(rows),belum_diambil=sum(r['status']!='DISERAHKAN' for r in rows),
                diambil=sum(r['status']=='DISERAHKAN' for r in rows),internal=sum(r['asal']=='INTERNAL' for r in rows),
                eksternal=sum(r['asal']=='EKSTERNAL' for r in rows))
