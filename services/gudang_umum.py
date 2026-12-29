"""Gudang Umum: transactions, stock provenance and accounting in one DB transaction.

Legacy references and deliberate integrity corrections are recorded in
docs/GUDANG_UMUM_PARITY.md. Quantities and money never pass through floats.
"""
from datetime import datetime
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from uuid import UUID

from psycopg2.extras import Json


TRANSACTIONS = {
    'rencana': 'Rencana Kebutuhan', 'penawaran': 'Permintaan Penawaran',
    'permintaan_pembelian': 'Permintaan Pembelian', 'pembelian': 'Pembelian Barang',
    'penerimaan': 'Penerimaan Persediaan', 'pesanan': 'Pesanan Barang Unit',
    'mutasi': 'Mutasi Barang', 'pemakaian': 'Pemakaian Barang', 'retur': 'Retur Penerimaan',
    'form_inventarisasi': 'Form Inventarisasi', 'inventarisasi': 'Inventarisasi Barang',
}
REFERENCES = {
    'rencana': [], 'penawaran': ['rencana'], 'permintaan_pembelian': ['rencana', 'penawaran'],
    'pembelian': ['rencana', 'permintaan_pembelian'], 'penerimaan': ['pembelian'],
    'pesanan': [], 'mutasi': ['pesanan'], 'pemakaian': [], 'retur': ['penerimaan'],
    'form_inventarisasi': [], 'inventarisasi': ['form_inventarisasi'],
}
REFERENCE_TYPES = ['bidang', 'golongan', 'kelompok', 'subkelompok', 'subsubkelompok',
                   'jenis_barang', 'satuan', 'pemilik', 'sumber_dana']
Q = Decimal('0.0001')


class BusinessError(ValueError):
    pass


def number(value, label='Jumlah', minimum=Decimal(0), maximum=None):
    try:
        val = Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError):
        raise BusinessError(f'{label} harus berupa angka.')
    if not val.is_finite() or val < minimum or (maximum is not None and val > maximum):
        raise BusinessError(f'{label} di luar batas yang diizinkan.')
    if val > Decimal('9999999999999999') or val != val.quantize(Q):
        raise BusinessError(f'{label} maksimal 16 digit dan 4 angka desimal.')
    return val


def identifier(value, label='ID'):
    if isinstance(value, bool):
        raise BusinessError(f'{label} tidak valid.')
    try:
        result = int(str(value))
    except (ValueError, TypeError):
        raise BusinessError(f'{label} tidak valid.')
    if result <= 0:
        raise BusinessError(f'{label} tidak valid.')
    return result


def date_value(value, label='Tanggal'):
    try:
        result = datetime.fromisoformat(str(value))
        if result.tzinfo is not None:
            raise ValueError()
        return result
    except (ValueError, TypeError):
        raise BusinessError(f'{label} harus berupa tanggal/waktu lokal yang valid.')


def audit(cur, user, action, doc=None, data=None):
    cur.execute('INSERT INTO public.gu_audit_log(dokumen_id,users_id,aksi,data) VALUES(%s,%s,%s,%s)',
                (doc, user, action, Json(data or {})))


def config(cur):
    cur.execute('SELECT * FROM public.gu_config WHERE id=1')
    return cur.fetchone()


def is_admin(cur, role):
    cur.execute("SELECT 1 FROM role_mst WHERE role_id=%s AND status=true AND lower(role_nama) IN ('admin','administrator')", (role,))
    return bool(cur.fetchone())


def allowed_rooms(cur, user, role):
    if is_admin(cur, role):
        cur.execute('SELECT ruangan_id,ruangan_nama FROM ruangan_mst WHERE status=true ORDER BY ruangan_nama')
    else:
        cur.execute('''SELECT r.ruangan_id,r.ruangan_nama FROM ruangan_mst r
                       JOIN public.gu_users_ruangan_map a USING(ruangan_id) WHERE a.users_id=%s AND r.status=true
                       ORDER BY r.ruangan_nama''', (user,))
    return cur.fetchall()


def check_room(cur, room, user, role):
    room = identifier(room, 'Ruangan')
    if room not in {r['ruangan_id'] for r in allowed_rooms(cur, user, role)}:
        raise BusinessError('Anda tidak memiliki akses ke ruangan tersebut.')
    return room


def active_room(cur, room):
    cur.execute('SELECT 1 FROM ruangan_mst WHERE ruangan_id=%s AND status=true', (room,))
    if not cur.fetchone():
        raise BusinessError('Ruangan tujuan tidak aktif atau tidak ditemukan.')


def document(cur, doc_id, lock=False):
    cur.execute('SELECT * FROM public.gu_dokumen_trx WHERE id=%s' + (' FOR UPDATE' if lock else ''), (identifier(doc_id),))
    doc = cur.fetchone()
    if not doc:
        raise BusinessError('Dokumen tidak ditemukan.')
    return doc


def stock_lots(cur, room, barang, lot_id=None):
    # Legacy cekStokInRuanganAktif uses inventarisasi_id ASC, not expiry dates.
    cur.execute('''SELECT i.*, i.qty_in-i.qty_out-COALESCE((
          SELECT sum(o.qty_out-o.qty_in) FROM public.gu_stok_trx o WHERE o.asal_id=i.id),0) AS sisa
          FROM public.gu_stok_trx i WHERE i.ruangan_id=%s AND i.barang_id=%s
          AND i.qty_in>0 AND i.asal_id IS NULL AND (%s::bigint IS NULL OR i.id=%s)
          ORDER BY i.id FOR UPDATE OF i''', (room, barang, lot_id, lot_id))
    return [row for row in cur.fetchall() if row['sisa'] > 0]


def stock(cur, room, barang):
    cur.execute('SELECT COALESCE(sum(qty_in-qty_out),0) AS qty FROM public.gu_stok_trx WHERE ruangan_id=%s AND barang_id=%s', (room, barang))
    return cur.fetchone()['qty']


def movement(cur, doc, detail, room, qty_in, qty_out, harga, source=None, kondisi='Baik'):
    if qty_in == 0 and qty_out == 0:
        return None
    cur.execute('''INSERT INTO public.gu_stok_trx(barang_id,ruangan_id,detail_id,asal_id,tanggal,qty_in,qty_out,harga,kondisi)
                   VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING id''',
                (detail['barang_id'], room, detail['id'], source, doc['tanggal'], qty_in, qty_out, harga, kondisi))
    return cur.fetchone()['id']


def issue(cur, doc, detail, room, qty, target=None, lot_id=None):
    lots = stock_lots(cur, room, detail['barang_id'], lot_id)
    if sum((r['sisa'] for r in lots), Decimal(0)) < qty:
        raise BusinessError(f"Stok barang {detail['barang_id']} tidak mencukupi pada ruangan {room}.")
    cost = Decimal(0)
    for lot in lots:
        take = min(qty, lot['sisa'])
        if take <= 0:
            break
        movement(cur, doc, detail, room, 0, take, lot['harga'], lot['id'], lot['kondisi'])
        if target:
            movement(cur, doc, detail, target, take, 0, lot['harga'], kondisi=lot['kondisi'])
        cost += take * lot['harga']
        qty -= take
    return cost


def details(cur, doc_id):
    cur.execute('''SELECT d.*,b.kode,b.nama,s.nama AS satuan,
        COALESCE((SELECT sum(cd.qty) FROM public.gu_dokumen_detail cd JOIN public.gu_dokumen_trx ch ON ch.id=cd.dokumen_id
          WHERE cd.referensi_detail_id=d.id AND ch.status<>'BATAL' AND ch.jenis<>'batal_mutasi'),0) AS diproses
        FROM public.gu_dokumen_detail d JOIN public.gu_barang_mst b ON b.id=d.barang_id LEFT JOIN public.gu_barang_referensi_mst s ON s.id=b.satuan_id
        WHERE d.dokumen_id=%s ORDER BY d.id''', (doc_id,))
    return cur.fetchall()


def validate_details(cur, kind, rows):
    if not isinstance(rows, list) or not rows or len(rows) > 500:
        raise BusinessError('Isi 1 sampai 500 detail barang.')
    result = []
    seen = set()
    for row in rows:
        if not isinstance(row, dict):
            raise BusinessError('Detail barang tidak valid.')
        item = identifier(row.get('barang_id'), 'Barang')
        lot = identifier(row['inventaris_id'], 'Inventaris') if row.get('inventaris_id') else None
        key = (item, lot)
        if key in seen:
            raise BusinessError('Barang/inventaris yang sama tidak boleh diulang dalam satu dokumen.')
        seen.add(key)
        cur.execute('SELECT * FROM public.gu_barang_mst WHERE id=%s AND aktif=true', (item,))
        barang = cur.fetchone()
        if not barang:
            raise BusinessError('Barang tidak ditemukan atau sudah nonaktif.')
        qty = number(row.get('qty'), 'Jumlah')
        if qty == 0 and kind not in ('inventarisasi', 'form_inventarisasi'):
            raise BusinessError('Jumlah transaksi harus lebih dari nol.')
        price = number(row.get('harga', barang['harga']), 'Harga')
        discount = number(row.get('diskon_persen', 0), 'Diskon', maximum=Decimal(100))
        ppn_rate = number(row.get('ppn_persen', 0), 'PPN', maximum=Decimal(100))
        pph_rate = number(row.get('pph_persen', 0), 'PPh', maximum=Decimal(100))
        netto = (qty * price * (1-discount/100)).quantize(Q, rounding=ROUND_HALF_UP)
        ppn = (netto*ppn_rate/100).quantize(Q, rounding=ROUND_HALF_UP)
        pph = (netto*pph_rate/100).quantize(Q, rounding=ROUND_HALF_UP)
        condition = row.get('kondisi', 'Baik')
        if condition not in ('Baik', 'Dalam Perbaikan', 'Rusak'):
            raise BusinessError('Kondisi barang tidak valid.')
        result.append(dict(barang_id=item, inventaris_id=lot, qty=qty, harga=price,
                           diskon_persen=discount, ppn_persen=ppn_rate, pph_persen=pph_rate,
                           netto=netto, ppn=ppn, pph=pph, subtotal=netto+ppn+pph,
                           kondisi=condition, keterangan=str(row.get('keterangan', ''))[:2000],
                           tanggal_periksa=date_value(row['tanggal_periksa']).date() if row.get('tanggal_periksa') else None,
                           referensi_detail_id=identifier(row['referensi_detail_id']) if row.get('referensi_detail_id') else None,
                           jenis_id=barang['jenis_id'],hpp=barang['hpp']))
    return result


def new_header(cur, kind, payload, user, role):
    room = check_room(cur, payload.get('ruangan_id'), user, role)
    target = identifier(payload['tujuan_id']) if payload.get('tujuan_id') else None
    cfg = config(cur)
    if kind == 'pesanan' and target is None:
        target = cfg['gudang_id']
    if target:
        active_room(cur, target)
    if kind in ('pesanan', 'mutasi') and (not target or target == room):
        raise BusinessError('Pilih ruangan tujuan yang berbeda dari ruangan asal.')
    ref = document(cur, payload['referensi_id'], lock=True) if payload.get('referensi_id') else None
    if ref:
        if ref['jenis'] not in REFERENCES[kind] or ref['status'] == 'BATAL':
            raise BusinessError('Jenis atau status dokumen referensi tidak sesuai.')
        if kind == 'mutasi':
            if ref['tujuan_id'] != room or ref['ruangan_id'] != target:
                raise BusinessError('Pesanan harus ditujukan ke ruangan asal mutasi dan pemesan menjadi tujuan.')
        elif ref['ruangan_id'] != room:
            raise BusinessError('Ruangan dokumen referensi berbeda.')
        if kind in ('penerimaan', 'inventarisasi'):
            cur.execute("SELECT 1 FROM public.gu_dokumen_trx WHERE referensi_id=%s AND jenis=%s AND status<>'BATAL'", (ref['id'], kind))
            if cur.fetchone():
                raise BusinessError('Dokumen referensi ini sudah diproses.')
    if kind == 'retur' and not ref:
        raise BusinessError('Retur wajib mengacu pada penerimaan asal.')
    inv_kind = payload.get('jenis_inventarisasi', 'Penyesuaian') if kind == 'inventarisasi' else None
    if inv_kind not in (None, 'Stok Awal', 'Penyesuaian'):
        raise BusinessError('Jenis inventarisasi tidak valid.')
    supplier = identifier(payload['supplier_id']) if payload.get('supplier_id') else (ref['supplier_id'] if ref else None)
    if supplier:
        cur.execute('SELECT 1 FROM supplier_mst WHERE supplier_id=%s AND status=true', (supplier,))
        if not cur.fetchone():
            raise BusinessError('Supplier tidak aktif atau tidak ditemukan.')
    fund = identifier(payload['sumber_dana_id']) if payload.get('sumber_dana_id') else (ref['sumber_dana_id'] if ref else None)
    if fund:
        cur.execute("SELECT 1 FROM public.gu_barang_referensi_mst WHERE id=%s AND jenis='sumber_dana' AND aktif=true", (fund,))
        if not cur.fetchone():
            raise BusinessError('Sumber dana tidak valid.')
    key = payload.get('request_key')
    try:
        key = str(UUID(key))
    except (ValueError, TypeError, AttributeError):
        raise BusinessError('Kunci transaksi tidak valid. Muat ulang formulir.')
    cur.execute("SELECT nextval(pg_get_serial_sequence('public.gu_dokumen_trx','id')) AS id")
    doc_id = cur.fetchone()['id']
    dt = date_value(payload.get('tanggal'))
    no = f"GU-{kind.upper().replace('_', '')[:8]}-{dt:%Y%m%d}-{doc_id:06d}"
    cur.execute('''INSERT INTO public.gu_dokumen_trx(id,nomor,jenis,tanggal,ruangan_id,tujuan_id,supplier_id,sumber_dana_id,
       referensi_id,jenis_inventarisasi,no_faktur,tanggal_faktur,no_surat_jalan,tanggal_surat_jalan,jatuh_tempo,
       alamat_pengiriman,uang_muka,biaya_administrasi,keterangan,dibuat_oleh,request_key)
       VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *''',
        (doc_id,no,kind,dt,room,target,supplier,fund,ref['id'] if ref else None,inv_kind,
         payload.get('no_faktur') or None,date_value(payload['tanggal_faktur']).date() if payload.get('tanggal_faktur') else None,
         payload.get('no_surat_jalan') or None,date_value(payload['tanggal_surat_jalan']).date() if payload.get('tanggal_surat_jalan') else None,
         date_value(payload['jatuh_tempo']).date() if payload.get('jatuh_tempo') else None,
         payload.get('alamat_pengiriman'),number(payload.get('uang_muka',0),'Uang muka'),
         number(payload.get('biaya_administrasi',0),'Biaya administrasi'),str(payload.get('keterangan',''))[:4000],user,key))
    return cur.fetchone(), ref, cfg


def create_document(cur, kind, payload, user, role):
    if kind not in TRANSACTIONS:
        raise BusinessError('Jenis transaksi tidak dikenal.')
    if not isinstance(payload, dict):
        raise BusinessError('Data transaksi tidak valid.')
    # Serialize GU mutations: protects quantities, source balances and retries across rooms.
    cur.execute('SELECT pg_advisory_xact_lock(729002)')
    if payload.get('request_key'):
        try:
            UUID(payload['request_key'])
        except (ValueError, TypeError, AttributeError):
            raise BusinessError('Kunci transaksi tidak valid.')
        cur.execute('SELECT * FROM public.gu_dokumen_trx WHERE request_key=%s', (payload['request_key'],))
        previous = cur.fetchone()
        if previous:
            check_room(cur, previous['ruangan_id'], user, role)
            if previous['dibuat_oleh'] != user or previous['jenis'] != kind:
                raise BusinessError('Kunci transaksi telah digunakan.')
            return previous
    rows = validate_details(cur, kind, payload.get('detail'))
    doc, ref, cfg = new_header(cur, kind, payload, user, role)
    ref_rows = {d['id']: d for d in details(cur, ref['id'])} if ref else {}
    total = doc['biaya_administrasi']
    for row in rows:
        source = None
        if ref:
            source = ref_rows.get(row['referensi_detail_id'])
            if not source or source['barang_id'] != row['barang_id']:
                raise BusinessError('Detail harus sesuai barang pada dokumen referensi.')
            if kind in ('mutasi','penerimaan','retur','pembelian','permintaan_pembelian'):
                # Count only the same target transaction type; plans may feed different branches.
                cur.execute('''SELECT COALESCE(sum(d.qty),0) AS qty FROM public.gu_dokumen_detail d JOIN public.gu_dokumen_trx h ON h.id=d.dokumen_id
                               WHERE d.referensi_detail_id=%s AND h.jenis=%s AND h.status<>'BATAL' ''', (source['id'],kind))
                processed = cur.fetchone()['qty']
                if row['qty'] > source['qty'] - processed:
                    raise BusinessError('Jumlah melebihi sisa dokumen referensi.')
            if kind == 'retur':
                cur.execute("SELECT 1 FROM public.gu_dokumen_detail d JOIN public.gu_dokumen_trx h ON h.id=d.dokumen_id WHERE d.referensi_detail_id=%s AND h.jenis='retur'", (source['id'],))
                if cur.fetchone():
                    raise BusinessError('Detail penerimaan ini sudah diretur, sesuai penandaan retur pada aplikasi lama.')
        elif row['referensi_detail_id']:
            raise BusinessError('Detail referensi harus disertai dokumen referensi.')
        if kind == 'inventarisasi':
            if doc['jenis_inventarisasi'] == 'Penyesuaian':
                if not row['inventaris_id']:
                    raise BusinessError('Penyesuaian wajib memilih catatan inventaris asal.')
                cur.execute('''SELECT * FROM public.gu_stok_trx WHERE id=%s AND barang_id=%s AND ruangan_id=%s
                               AND qty_in>0 AND asal_id IS NULL FOR UPDATE''',
                            (row['inventaris_id'],row['barang_id'],doc['ruangan_id']))
                lot = cur.fetchone()
                if not lot:
                    raise BusinessError('Inventaris asal tidak sesuai barang atau ruangan.')
                lots = stock_lots(cur,doc['ruangan_id'],row['barang_id'],lot['id'])
                row['qty_sistem'] = lots[0]['sisa'] if lots else Decimal(0)
                row['harga'] = lot['harga']
            else:
                row['qty_sistem'] = stock(cur,doc['ruangan_id'],row['barang_id'])
                row['qty_sistem'] = Decimal(0)  # Legacy simpanInventarisasiDetail sets volume_sistem=0.
                if row['kondisi'] != 'Baik':
                    raise BusinessError('Stok Awal menggunakan kondisi Baik. Gunakan Penyesuaian untuk barang rusak atau dalam perbaikan.')
        else:
            row['qty_sistem'] = None
        fields = ['barang_id','referensi_detail_id','inventaris_id','qty','harga','diskon_persen','ppn_persen',
                  'pph_persen','netto','ppn','pph','subtotal','qty_sistem','kondisi','tanggal_periksa','keterangan']
        cur.execute('INSERT INTO public.gu_dokumen_detail(dokumen_id,'+','.join(fields)+') VALUES('+','.join(['%s']*(len(fields)+1))+') RETURNING id',
                    [doc['id']]+[row.get(f) for f in fields])
        row['id'] = cur.fetchone()['id']
        cost = row['subtotal']
        if kind == 'penerimaan':
            movement(cur,doc,row,doc['ruangan_id'],row['qty'],0,row['harga'],kondisi=row['kondisi'])
        elif kind in ('mutasi','pemakaian'):
            cost = issue(cur,doc,row,doc['ruangan_id'],row['qty'],doc['tujuan_id'] if kind=='mutasi' else None)
        elif kind == 'retur':
            cur.execute('SELECT id FROM public.gu_stok_trx WHERE detail_id=%s AND qty_in>0 AND asal_id IS NULL', (source['id'],))
            lot = cur.fetchone()
            if not lot:
                raise BusinessError('Inventaris penerimaan asal tidak ditemukan.')
            cost = issue(cur,doc,row,doc['ruangan_id'],row['qty'],lot_id=lot['id'])
        elif kind == 'inventarisasi':
            if doc['jenis_inventarisasi']=='Stok Awal':
                delta = row['qty']
                movement(cur,doc,row,doc['ruangan_id'],delta,0,row['harga'],kondisi=row['kondisi'])
            else:
                # Legacy simpanInventarisasiDetailPenyesuaian: non-good physical stock is removed.
                delta = row['qty']-row['qty_sistem'] if row['kondisi']=='Baik' else -row['qty']
                if delta > 0:
                    movement(cur,doc,row,doc['ruangan_id'],delta,0,row['harga'],row['inventaris_id'],row['kondisi'])
                elif delta < 0:
                    issue(cur,doc,row,doc['ruangan_id'],-delta,lot_id=row['inventaris_id'])
            cost = abs(delta)*row['harga']
            row['delta'] = delta
        total += row['subtotal']
        if cfg['isjurnalotomatis'] and kind in ('penerimaan','mutasi','pemakaian','retur','inventarisasi'):
            if kind!='penerimaan' or (doc['no_faktur'] and doc['tanggal_faktur']):
                # Legacy saveJurnalDetail values mutasi/pemakaian at master barang_hpp.
                journal_cost = row['hpp']*row['qty'] if kind in ('mutasi','pemakaian') else (row['subtotal'] if kind=='retur' else cost)
                post_journal(cur,doc,row,journal_cost,user)
    cur.execute('UPDATE public.gu_dokumen_trx SET total=%s WHERE id=%s RETURNING *', (total,doc['id']))
    doc = cur.fetchone()
    if doc['uang_muka'] > doc['total']:
        raise BusinessError('Uang muka tidak boleh melebihi total dokumen.')
    audit(cur,user,'SIMPAN_'+kind.upper(),doc['id'],{'nomor':doc['nomor']})
    cur.execute('INSERT INTO public.gu_notifikasi_trx(dokumen_id,ruangan_id,pesan) VALUES(%s,%s,%s)',
                (doc['id'],doc['tujuan_id'] or doc['ruangan_id'],f"{TRANSACTIONS[kind]} {doc['nomor']} tersimpan"))
    return doc


def post_journal(cur, doc, row, cost, user):
    kind = doc['jenis']
    if not cost:
        return
    transaction = kind
    if kind == 'inventarisasi':
        transaction = 'stok_awal' if doc['jenis_inventarisasi']=='Stok Awal' else ('penyesuaian_masuk' if row['delta']>0 else 'penyesuaian_keluar')
    cur.execute('SELECT * FROM public.gu_jurnal_map WHERE jenis_id=%s AND transaksi=%s', (row['jenis_id'],transaction))
    mapping = cur.fetchone()
    if not mapping:
        raise BusinessError(f'Mapping jurnal {transaction} untuk jenis barang belum lengkap. Lengkapi konfigurasi atau nonaktifkan jurnal otomatis.')
    cur.execute("SELECT jurnal_jenis_id FROM jurnal_jenis_mst WHERE jurnal_jenis_kode='PERSEDIAAN' AND status=true")
    category = cur.fetchone()
    if not category:
        raise BusinessError('Jenis jurnal PERSEDIAAN belum tersedia.')
    cur.execute('''INSERT INTO jurnal_rekening_trx(jurnal_jenis_id,source_table,source_id,
                  tanggal_jurnal,keterangan,status_jurnal,created_by) VALUES(%s,'gu_dokumen_detail',%s,%s,%s,'DRAFT_COMPLETE',%s)
                  RETURNING jurnal_rekening_trx_id''',
                (category['jurnal_jenis_id'],row['id'],doc['tanggal_faktur'] if kind=='penerimaan' else doc['tanggal'],doc['nomor'],str(user)))
    journal_id = cur.fetchone()['jurnal_rekening_trx_id']
    lines = []
    if kind == 'retur':
        tax = row['ppn']
        withholding = row['pph']
        base = row['netto']
        if tax and not mapping['ppn_id']:
            raise BusinessError('Rekening PPN belum dipetakan.')
        if withholding and not mapping['pph_id']:
            raise BusinessError('Rekening PPh belum dipetakan.')
        # ReturpenerimaanTController: debit totalNetto + PPN + PPh, credit each component.
        lines = [(mapping['debit_id'],cost,0),(mapping['kredit_id'],0,base)]
        if tax:
            lines.append((mapping['ppn_id'],0,tax))
        if withholding:
            lines.append((mapping['pph_id'],0,withholding))
    else:
        lines=[(mapping['debit_id'],cost,0),(mapping['kredit_id'],0,cost)]
    for n,(account,debit,credit) in enumerate(lines):
        cur.execute('''INSERT INTO jurnal_rekening_detail(jurnal_rekening_trx_id,jurnal_coa_id,
                       debit,kredit,urutan,created_by) VALUES(%s,%s,%s,%s,%s,%s)''',
                    (journal_id,account,debit,credit,n+1,str(user)))


def approve(cur, doc_id, action, user, role, room):
    cur.execute('SELECT pg_advisory_xact_lock(729002)')
    doc = document(cur,doc_id,True)
    check_room(cur,room,user,role)
    if doc['ruangan_id'] != room and doc['tujuan_id'] != room:
        raise BusinessError('Dokumen berada di luar ruangan aktif.')
    if doc['status']=='BATAL':
        raise BusinessError('Dokumen sudah dibatalkan.')
    actions={'mengetahui':'mengetahui_oleh','mengetahui_umum':'mengetahui_umum_oleh','menyetujui':'menyetujui_oleh'}
    if action not in actions or doc['jenis'] not in ('rencana','penawaran','permintaan_pembelian','pembelian','mutasi','pesanan'):
        raise BusinessError('Aksi persetujuan tidak berlaku untuk dokumen ini.')
    if doc[actions[action]]:
        raise BusinessError('Persetujuan sudah dicatat.')
    cur.execute('UPDATE public.gu_dokumen_trx SET '+actions[action]+'=%s,disetujui_pada=now() WHERE id=%s', (user,doc['id']))
    audit(cur,user,action.upper(),doc['id'])
    cur.execute('INSERT INTO public.gu_notifikasi_trx(dokumen_id,ruangan_id,pesan) VALUES(%s,%s,%s)',
                (doc['id'],doc['ruangan_id'],f"{doc['nomor']}: {action}"))


def cancel(cur, doc_id, payload, user, role, room):
    cur.execute('SELECT pg_advisory_xact_lock(729002)')
    original = document(cur,doc_id,True)
    check_room(cur,room,user,role)
    if original['ruangan_id'] != room:
        raise BusinessError('Pembatalan dilakukan dari ruangan asal.')
    reason = str(payload.get('alasan','')).strip()
    if not reason:
        raise BusinessError('Alasan pembatalan wajib diisi.')
    if original['status']=='BATAL':
        raise BusinessError('Dokumen sudah dibatalkan.')
    if original['jenis'] != 'mutasi':
        if original['jenis'] not in ('rencana','penawaran','permintaan_pembelian','pembelian','pesanan'):
            raise BusinessError('Transaksi stok harus dikoreksi melalui retur atau inventarisasi.')
        cur.execute("SELECT 1 FROM public.gu_dokumen_trx WHERE referensi_id=%s AND status<>'BATAL'", (original['id'],))
        if cur.fetchone():
            raise BusinessError('Dokumen telah digunakan transaksi lanjutan.')
        cur.execute("UPDATE public.gu_dokumen_trx SET status='BATAL' WHERE id=%s", (original['id'],))
        audit(cur,user,'BATAL',original['id'],{'alasan':reason})
        return original['id']
    cur.execute("SELECT 1 FROM public.gu_dokumen_trx WHERE referensi_id=%s AND jenis='batal_mutasi'", (original['id'],))
    if cur.fetchone():
        raise BusinessError('Mutasi ini sudah memiliki pembatalan.')
    original_rows={r['id']:r for r in details(cur,original['id'])}
    quantities=payload.get('detail')
    if not isinstance(quantities,list) or not quantities:
        raise BusinessError('Pilih detail mutasi dan jumlah pembatalan.')
    cur.execute("SELECT nextval(pg_get_serial_sequence('public.gu_dokumen_trx','id')) AS id")
    cid=cur.fetchone()['id']
    cur.execute('''INSERT INTO public.gu_dokumen_trx(id,nomor,jenis,tanggal,ruangan_id,tujuan_id,referensi_id,keterangan,dibuat_oleh)
                   VALUES(%s,%s,'batal_mutasi',%s,%s,%s,%s,%s,%s) RETURNING *''',
                (cid,f'GU-BATAL-{cid:06d}',date_value(payload.get('tanggal')),room,original['tujuan_id'],original['id'],reason,user))
    reversal=cur.fetchone()
    seen=set()
    for item in quantities:
        sid=identifier(item.get('referensi_detail_id'))
        source=original_rows.get(sid)
        if not source or sid in seen:
            raise BusinessError('Detail mutasi tidak valid atau berulang.')
        seen.add(sid)
        qty=number(item.get('qty'),'Jumlah pembatalan',maximum=source['qty'])
        if not qty:
            raise BusinessError('Jumlah pembatalan harus lebih dari nol.')
        cur.execute('INSERT INTO public.gu_dokumen_detail(dokumen_id,barang_id,qty,harga,referensi_detail_id) VALUES(%s,%s,%s,%s,%s) RETURNING id',
                    (cid,source['barang_id'],qty,source['harga'],sid))
        row={'id':cur.fetchone()['id'],'barang_id':source['barang_id']}
        cur.execute('SELECT id FROM public.gu_stok_trx WHERE detail_id=%s AND ruangan_id=%s AND qty_in>0 ORDER BY id', (sid,original['tujuan_id']))
        transferred=cur.fetchall()
        remaining=qty
        for lot in transferred:
            available=stock_lots(cur,original['tujuan_id'],source['barang_id'],lot['id'])
            take=min(remaining,available[0]['sisa'] if available else Decimal(0))
            if take:
                issue(cur,reversal,row,original['tujuan_id'],take,target=room,lot_id=lot['id'])
                remaining-=take
        if remaining:
            raise BusinessError('Stok dari mutasi ini sudah digunakan; jumlah pembatalan melebihi sisa stok tujuan.')
    cur.execute("UPDATE public.gu_dokumen_trx SET status='DIBATALKAN_SEBAGIAN' WHERE id=%s", (original['id'],))
    audit(cur,user,'BATAL_MUTASI',cid,{'asal':original['id'],'alasan':reason})
    return cid
