/* Gudang Umum: no external UI dependencies; all write permissions are checked by the API. */
(() => {
  'use strict';
  const app = document.getElementById('gu-app');
  if (!app) return;
  const page = app.dataset.page, permissions = JSON.parse(app.dataset.permissions);
  const transactions = JSON.parse(document.getElementById('gu-transactions').textContent);
  const references = JSON.parse(document.getElementById('gu-references').textContent);
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const display = value => typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value ?? '—');
  const num = value => new Intl.NumberFormat('id-ID', {maximumFractionDigits:4}).format(Number(value || 0));
  const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset()*60000).toISOString().slice(0,16); };
  let options, dataset = [], formMode, editing = null, sourceRows = [], activeDoc = null, requestKey, saveBusy = false;
  const master = ['barang','referensi','supplier'].includes(page);
  const transaction = Object.hasOwn(transactions, page);
  const reportKind = {laporan:'transaksi'}[page] || page;
  const dialog = $('gu-dialog');

  async function api(path, data) {
    const response = await fetch('/api/gudang_umum' + path, data === undefined ? {credentials:'same-origin'} : {
      method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-CSRF-Token':app.dataset.csrf},body:JSON.stringify(data)
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || (response.status===403 ? 'Anda tidak memiliki izin untuk aksi ini.' : 'Permintaan gagal diproses.'));
    return body;
  }
  function message(text, error=false) { $('gu-message').hidden=false; $('gu-message').className=error?'gu-error':''; $('gu-message').textContent=text; }
  function selectOptions(rows, id, name, value='', blank='Pilih…') {
    return `<option value="">${esc(blank)}</option>` + rows.map(r=>`<option value="${esc(r[id])}" ${String(r[id])===String(value)?'selected':''}>${esc(r[name])}</option>`).join('');
  }
  function field(name,label,value='',type='text',extra='') {
    return `<label>${esc(label)}<input name="${esc(name)}" type="${type}" value="${esc(value)}" ${type==='number'?'min="0" step="0.0001"':''} ${extra}></label>`;
  }
  function select(name,label,rows,id,key,value='',extra='') {
    return `<label>${esc(label)}<select name="${esc(name)}" ${extra}>${selectOptions(rows,id,key,value)}</select></label>`;
  }
  function refSelect(name,label,type,value='') {
    return select(name,label,options.referensi.filter(r=>r.jenis===type),'id','nama',value);
  }
  function table(rows, columns, actions=null) {
    if (!rows.length) return '<div class="gu-empty">Belum ada data untuk ruangan dan periode ini.</div>';
    return `<div class="gu-table-wrap"><table><thead><tr>${columns.map(c=>`<th>${esc(c[1])}</th>`).join('')}${actions?'<th>Aksi</th>':''}</tr></thead><tbody>${rows.map((row,i)=>`<tr>${columns.map(c=>`<td>${esc(c[2] ? num(row[c[0]]) : display(row[c[0]]))}</td>`).join('')}${actions?`<td>${actions(row,i)}</td>`:''}</tr>`).join('')}</tbody></table></div>`;
  }
  function query() { const q=new URLSearchParams({ruangan_id:$('gu-room').value,mulai:$('gu-start').value,akhir:$('gu-end').value});if($('gu-moving-order'))q.set('urutan',$('gu-moving-order').value);if($('gu-moving-type'))q.set('tipe',$('gu-moving-type').value);if($('gu-transaction-filter'))q.set('jenis',$('gu-transaction-filter').value);return q; }
  function openForm(title,html,mode,showSave=true) {
    formMode=mode; $('gu-form').reset(); $('gu-form-title').textContent=title;
    $('gu-form-fields').innerHTML=html; $('gu-form-error').hidden=true; $('gu-save').hidden=!showSave;
    if (!dialog.open) dialog.showModal();
  }
  function errorForm(error) { $('gu-form-error').textContent=error.message; $('gu-form-error').hidden=false; }
  async function loadOptions() {
    options=await api('/options');
    $('gu-room').innerHTML=selectOptions(options.ruangan,'ruangan_id','ruangan_nama',options.aktif);
    if (!options.aktif) throw new Error('Belum ada akses ruangan. Administrator perlu menambahkan akses pada Konfigurasi Gudang Umum.');
  }
  async function load() {
    $('gu-workspace').innerHTML='<div class="gu-empty">Memuat data…</div>';
    $('gu-export').hidden=true; $('gu-new').hidden=!(permissions.can_add && (master || transaction));
    $('gu-filters').hidden=master || ['konfigurasi','stok','stok_minimum'].includes(page);
    try {
      if (master) {
        dataset=await api('/master/'+page);
        const cols=page==='supplier'?[['id','ID'],['nama','Supplier'],['aktif','Aktif']]:page==='referensi'?[['jenis','Jenis'],['kode','Kode'],['nama','Nama'],['induk_id','Induk'],['aktif','Aktif']]:[['kode','Kode'],['nama','Nama Barang'],['harga','Harga',true],['stok_minimum','Minimum',true],['aktif','Aktif']];
        $('gu-workspace').innerHTML=table(dataset,cols,permissions.can_edit ? (_,i)=>`<button type="button" class="gu-link" data-edit="${i}">Edit</button>` : null);
      } else if (transaction) {
        dataset=await api('/dokumen/'+page+'?'+query());
        $('gu-workspace').innerHTML=(page==='mutasi'?'<p class="gu-note">Stok berpindah saat mutasi disimpan. Persetujuan dicatat melalui aksi terpisah.</p>':'') + table(dataset,[['nomor','Nomor'],['tanggal','Tanggal'],['ruangan_nama','Ruangan'],['tujuan_nama','Tujuan'],['total','Total',true],['status','Status']],(_,i)=>`<button type="button" class="gu-link" data-doc="${i}">Detail</button>`);
      } else if (page==='dashboard') {
        const rows=await api('/laporan/dashboard?'+query()), r=rows[0];
        $('gu-workspace').innerHTML=`<div class="gu-stats">${[['barang','Barang aktif'],['nilai_persediaan','Nilai persediaan'],['pesanan','Pesanan masuk'],['mutasi_belum_disetujui','Mutasi belum disetujui']].map(([k,label])=>`<div class="gu-card gu-stat"><span>${esc(label)}</span><strong>${num(r[k])}</strong></div>`).join('')}</div>
          <div class="gu-card"><h3>Operasional Gudang Umum</h3><p>Pilih ruangan aktif sebelum mencatat transaksi. Riwayat stok dipisahkan per barang dan ruangan.</p><div class="gu-toplinks">${['penerimaan','pesanan','mutasi','pemakaian','inventarisasi'].map(k=>`<a href="/gudang_umum/${k}">${esc(transactions[k])}</a>`).join('')}</div></div>`;
        const notifications=await api('/laporan/notifikasi?'+query());
        $('gu-workspace').innerHTML+='<h3>Aktivitas terbaru</h3>'+table(notifications,[['waktu','Waktu'],['pesan','Aktivitas']]);
      } else if (page==='konfigurasi') await renderSettings();
      else await loadReport();
    } catch(error) { $('gu-workspace').innerHTML='<div class="gu-empty">Data belum dapat dimuat.</div>';message(error.message,true); }
  }
  async function loadReport() {
    let selector='';
    if (page==='kartu_stok') {
      let selected=$('gu-report-item')?.value || options.barang[0]?.id || '';
      selector=`<div class="gu-card"><label>Barang<select id="gu-report-item">${selectOptions(options.barang,'id','nama',selected)}</select></label></div>`;
      if (!selected) { $('gu-workspace').innerHTML=selector+'<div class="gu-empty">Tambahkan master barang terlebih dahulu.</div>';return; }
      const q=query();q.set('barang_id',selected);dataset=await api('/laporan/kartu_stok?'+q);
    } else dataset=await api('/laporan/'+reportKind+'?'+query());
    const colmap={stok:[['kode','Kode'],['nama','Barang'],['satuan','Satuan'],['stok','Stok',true],['stok_minimum','Minimum',true],['nilai','Nilai',true]],
      stok_minimum:[['kode','Kode'],['nama','Barang'],['stok','Stok',true],['stok_minimum','Minimum',true]],
      kartu_stok:[['tanggal','Tanggal'],['nomor','Dokumen'],['jenis','Transaksi'],['qty_in','Masuk',true],['qty_out','Keluar',true],['saldo','Saldo',true],['harga','Harga',true]],
      fast_slow:[['kode','Kode'],['nama','Barang'],['tipe','Tipe'],['jumlah_keluar','Jumlah keluar',true],['stok_akhir','Stok akhir',true]],
      laporan_stok:[['kode','Kode'],['nama','Barang'],['saldo_awal','Saldo awal',true],['masuk','Masuk',true],['keluar','Keluar',true],['saldo_akhir','Saldo akhir',true],['nilai_akhir','Nilai akhir',true]],
      laporan:[['nomor','Nomor'],['tanggal','Tanggal'],['jenis','Transaksi'],['ruangan_nama','Asal'],['tujuan','Tujuan'],['status','Status'],['total','Total',true]]};
    $('gu-workspace').innerHTML=selector+table(dataset,colmap[page]);$('gu-export').hidden=false;
    $('gu-report-item')?.addEventListener('change',()=>loadReport().catch(e=>message(e.message,true)));
  }
  function masterForm(row={}) {
    editing=row.id || null;
    let html='<div class="gu-grid">';
    if(page!=='supplier') html+=field('kode','Kode',row.kode,'text','required maxlength="100"');
    html+=field('nama','Nama',row.nama,'text','required maxlength="200"');
    if(page==='referensi') {
      html+=select('jenis','Jenis', ['bidang','golongan','kelompok','subkelompok','subsubkelompok','jenis_barang','satuan','pemilik','sumber_dana'].map(x=>({id:x,nama:x.replaceAll('_',' ')})),'id','nama',row.jenis,'required');
      html+=select('induk_id','Induk klasifikasi',options.referensi,'id','nama',row.induk_id);
    }
    if(page==='barang') {
      html+=field('harga','Harga satuan',row.harga||0,'number')+field('hpp','HPP untuk jurnal',row.hpp||0,'number')+field('tipe','Tipe barang',row.tipe||'Persediaan')+field('stok_minimum','Stok minimum',row.stok_minimum||0,'number');
      for(const [name,label,type] of [['jenis_id','Jenis barang','jenis_barang'],['bidang_id','Bidang','bidang'],['golongan_id','Golongan','golongan'],['kelompok_id','Kelompok','kelompok'],['subkelompok_id','Subkelompok','subkelompok'],['subsubkelompok_id','Subsubkelompok','subsubkelompok'],['satuan_id','Satuan','satuan'],['pemilik_id','Pemilik','pemilik']]) html+=refSelect(name,label,type,row[name]);
      html+=field('spesifikasi','Spesifikasi',row.spesifikasi);
    }
    html+=`<label class="gu-check"><input type="checkbox" name="aktif" ${row.aktif!==false?'checked':''}> Aktif</label></div>`;
    openForm((editing?'Edit ':'Tambah ')+(page==='barang'?'Barang':page==='supplier'?'Supplier':'Klasifikasi'),html,'master');
  }
  async function transactionForm() {
    editing=null;sourceRows=[];requestKey=crypto.randomUUID();
    const refs=await api('/referensi_dokumen/'+page+'?'+query());
    let html='<div class="gu-grid">'+field('tanggal','Tanggal transaksi',today(),'datetime-local','required');
    if (references[page]?.length) html+=select('referensi_id','Dokumen referensi',refs,'id','nomor','',page==='retur'?'required':'');
    if(['pesanan','mutasi'].includes(page)) html+=select('tujuan_id','Ruangan tujuan',options.tujuan,'ruangan_id','ruangan_nama',page==='pesanan'?options.konfigurasi.gudang_id:'','required');
    if(['penawaran','permintaan_pembelian','pembelian','penerimaan'].includes(page)) html+=select('supplier_id','Supplier',options.supplier,'supplier_id','supplier_nama');
    if(['rencana','penawaran','permintaan_pembelian','pembelian','penerimaan'].includes(page)) html+=refSelect('sumber_dana_id','Sumber dana','sumber_dana');
    if(page==='inventarisasi') html+=select('jenis_inventarisasi','Jenis inventarisasi',[{id:'Penyesuaian',nama:'Penyesuaian'},{id:'Stok Awal',nama:'Stok Awal'}],'id','nama','Penyesuaian');
    if(page==='penerimaan') html+=field('no_faktur','Nomor faktur')+field('tanggal_faktur','Tanggal faktur','','date')+field('no_surat_jalan','Nomor surat jalan')+field('tanggal_surat_jalan','Tanggal surat jalan','','date')+field('jatuh_tempo','Jatuh tempo','','date');
    if(page==='pembelian'||page==='permintaan_pembelian') html+=field('uang_muka','Uang muka',0,'number')+field('alamat_pengiriman','Alamat pengiriman');
    if(['penerimaan','pembelian'].includes(page)) html+=field('biaya_administrasi','Biaya administrasi',0,'number');
    html+=field('keterangan','Keterangan')+'</div><h3>Detail barang</h3><div id="gu-detail-container"></div><button type="button" id="gu-add-row" class="gu-secondary">+ Tambah barang</button><p class="gu-number"><strong>Total dokumen: <span id="gu-total">0</span></strong></p>';
    if(page==='inventarisasi') html+='<p class="gu-note">Penyesuaian memilih inventaris asal. Kondisi Baik memakai selisih fisik terhadap sistem; Rusak / Dalam Perbaikan mengeluarkan jumlah fisik dari stok, mengikuti aplikasi lama.</p>';
    openForm('Tambah '+transactions[page],html,'transaction');
    setupDetailTable();
    if(page!=='inventarisasi') addRow();else await inventoryRows();
    $('gu-add-row').onclick=()=>addRow();
    $('gu-form').elements.referensi_id?.addEventListener('change',async event=>{
      try {
        if(!event.target.value){sourceRows=[];setupDetailTable();addRow();return;}
        const result=await api('/referensi_detail/'+page+'/'+event.target.value+'?'+query());
        sourceRows=result.detail;setupDetailTable();
        if(page==='mutasi') $('gu-form').elements.tujuan_id.value=result.dokumen.ruangan_id;
        for(const key of ['supplier_id','sumber_dana_id']) if($('gu-form').elements[key]) $('gu-form').elements[key].value=result.dokumen[key]||'';
        if(page==='inventarisasi') await inventoryRows();
        else sourceRows.forEach(r=>{ if(Number(r.sisa)>0) addRow({...r,referensi_detail_id:r.id,qty:r.sisa??r.qty}); });
      } catch(error){errorForm(error);}
    });
    $('gu-form').elements.jenis_inventarisasi?.addEventListener('change',()=>inventoryRows().catch(errorForm));
  }
  function setupDetailTable() {
    const inventory=page==='inventarisasi';
    $('gu-detail-container').innerHTML=`<div class="gu-table-wrap gu-detail"><table><thead><tr><th>Barang</th>${inventory?'<th>Inventaris asal / sisa</th>':''}<th>${inventory?'Jumlah fisik':'Jumlah'}</th><th>Harga satuan</th><th>Diskon %</th><th>PPN %</th><th>PPh %</th>${inventory?'<th>Kondisi</th>':''}<th></th></tr></thead><tbody id="gu-detail-rows"></tbody></table></div>`;
  }
  function addRow(row={}) {
    const tr=document.createElement('tr');
    tr.dataset.source=row.referensi_detail_id||'';
    tr.dataset.lot=row.inventaris_id||'';
    tr.innerHTML=`<td><select data-field="barang_id" required>${selectOptions(options.barang,'id','nama',row.barang_id)}</select></td>`+
      (page==='inventarisasi'?`<td>${esc(row.inventaris_id||'Baru')} / ${esc(row.sisa??'—')}</td>`:'')+
      ['qty','harga','diskon_persen','ppn_persen','pph_persen'].map(k=>`<td><input data-field="${k}" type="number" min="0" step="0.0001" ${k.endsWith('persen')?'max="100"':''} value="${esc(row[k]??(k==='qty'?1:0))}" required></td>`).join('')+
      (page==='inventarisasi'?`<td><select data-field="kondisi">${['Baik','Dalam Perbaikan','Rusak'].map(c=>`<option ${row.kondisi===c?'selected':''}>${esc(c)}</option>`).join('')}</select></td>`:'')+
      '<td><button type="button" class="gu-link" data-remove-row aria-label="Hapus baris">×</button></td>';
    tr.querySelector('[data-remove-row]').onclick=()=>{tr.remove();updateTotal();};
    tr.querySelector('[data-field=barang_id]').onchange=event=>{
      const b=options.barang.find(b=>String(b.id)===event.target.value);
      tr.querySelector('[data-field=harga]').value=b?.harga||0;
      updateTotal();
    };
    if(row.referensi_detail_id||row.inventaris_id) tr.querySelector('[data-field=barang_id]').disabled=true;
    $('gu-detail-rows').append(tr);
    updateTotal();
  }
  function updateTotal() {
    if(!$('gu-total')||!$('gu-detail-rows'))return;
    let total=Number($('gu-form').elements.biaya_administrasi?.value||0);
    for(const row of collectRows()) {
      const base=Number(row.qty||0)*Number(row.harga||0)*(1-Number(row.diskon_persen||0)/100);
      total+=base*(1+(Number(row.ppn_persen||0)+Number(row.pph_persen||0))/100);
    }
    $('gu-total').textContent=num(total);
  }
  async function inventoryRows() {
    setupDetailTable();
    const adjustment=$('gu-form').elements.jenis_inventarisasi.value==='Penyesuaian';
    $('gu-add-row').hidden=adjustment;
    if(adjustment) {
      const lots=await api('/laporan/inventaris?'+query());
      lots.filter(l=>Number(l.sisa)>0 && (!sourceRows.length||sourceRows.some(s=>s.barang_id===l.barang_id))).forEach(l=>addRow({barang_id:l.barang_id,inventaris_id:l.id,sisa:l.sisa,qty:l.sisa,harga:l.harga,kondisi:l.kondisi,referensi_detail_id:sourceRows.find(s=>s.barang_id===l.barang_id)?.id}));
      if(!lots.some(l=>Number(l.sisa)>0)) $('gu-detail-container').insertAdjacentHTML('beforeend','<p class="gu-note">Belum ada inventaris yang dapat disesuaikan. Gunakan inventarisasi Awal atau penerimaan.</p>');
    } else if(sourceRows.length) sourceRows.forEach(s=>addRow({...s,referensi_detail_id:s.id}));
    else addRow();
  }
  function collectRows() {
    return [...$('gu-detail-rows').children].map(tr=>{
      const row={referensi_detail_id:tr.dataset.source||null,inventaris_id:tr.dataset.lot||null};
      tr.querySelectorAll('[data-field]').forEach(input=>row[input.dataset.field]=input.value);
      return row;
    });
  }
  async function showDocument(doc) {
    const result=await api('/dokumen/detail/'+doc.id+'?'+query());activeDoc=result;
    const d=result.dokumen;
    let html='<div class="gu-keyvalue">'+Object.entries({Nomor:d.nomor,Tanggal:d.tanggal,Jenis:d.jenis,Status:d.status,'Nomor faktur':d.no_faktur,'Tanggal faktur':d.tanggal_faktur,Total:num(d.total),'Mengetahui (user)':d.mengetahui_oleh,'Mengetahui umum (user)':d.mengetahui_umum_oleh,'Menyetujui (user)':d.menyetujui_oleh,Keterangan:d.keterangan}).map(([k,v])=>`<p><small>${esc(k)}</small>${esc(display(v))}</p>`).join('')+'</div><h3>Barang</h3>';
    html+=table(result.detail,[['id','ID detail'],['kode','Kode'],['nama','Barang'],['qty','Jumlah',true],['harga','Harga',true],['subtotal','Subtotal',true],['kondisi','Kondisi']]);
    html+='<h3>Riwayat</h3>'+table(result.audit,[['waktu','Waktu'],['users_id','User'],['aksi','Aksi']]);
    if(result.pembatalan.length) html+='<h3>Pembatalan mutasi</h3>'+table(result.pembatalan,[['nomor','Nomor'],['tanggal','Tanggal'],['keterangan','Alasan']]);
    html+='<div class="gu-actions" style="margin-top:18px"><button type="button" data-print class="gu-secondary">Cetak</button>';
    if(permissions.can_edit&&d.status!=='BATAL'&&['rencana','penawaran','permintaan_pembelian','pembelian','mutasi','pesanan'].includes(d.jenis)) {
      for(const [action,label,col] of [['mengetahui','Mengetahui','mengetahui_oleh'],['mengetahui_umum','Mengetahui Umum','mengetahui_umum_oleh'],['menyetujui','Menyetujui','menyetujui_oleh']])
        if(!d[col]) html+=`<button type="button" data-approve="${action}">${label}</button>`;
    }
    if(permissions.can_delete&&d.status!=='BATAL'&&['rencana','penawaran','permintaan_pembelian','pembelian','pesanan','mutasi'].includes(d.jenis)) html+='<button type="button" data-cancel class="gu-danger">Pembatalan</button>';
    html+='</div>';
    openForm(d.nomor,html,'detail',false);
    $('gu-form-fields').querySelector('[data-print]').onclick=()=>window.print();
    $('gu-form-fields').querySelectorAll('[data-approve]').forEach(button=>button.onclick=async()=>{
      button.disabled=true;
      try {await api(`/dokumen/${d.id}/${button.dataset.approve}`,{ruangan_id:$('gu-room').value});await showDocument(d);await load();}catch(e){errorForm(e);}finally{button.disabled=false;}
    });
    $('gu-form-fields').querySelector('[data-cancel]')?.addEventListener('click',()=>cancelForm());
  }
  function cancelForm() {
    const d=activeDoc.dokumen;
    let html='<p class="gu-note">Pembatalan mutasi mengembalikan stok ke asal dan mengurangi stok dari mutasi yang sama pada tujuan. Barang yang sudah digunakan tidak dapat dibatalkan melebihi sisa.</p><div class="gu-grid">'+field('tanggal','Tanggal pembatalan',today(),'datetime-local','required')+field('alasan','Alasan pembatalan','','text','required')+'</div>';
    if(d.jenis==='mutasi') html+='<h3>Pilih jumlah pembatalan</h3><div class="gu-table-wrap"><table><thead><tr><th>Barang</th><th>Jumlah mutasi</th><th>Jumlah batal</th></tr></thead><tbody>'+activeDoc.detail.map(r=>`<tr><td>${esc(r.nama)}</td><td>${esc(r.qty)}</td><td><input type="number" min="0" max="${esc(r.qty)}" step="0.0001" data-cancel-detail="${r.id}" value="0"></td></tr>`).join('')+'</tbody></table></div>';
    openForm('Pembatalan '+d.nomor,html,'cancel');
  }
  async function renderSettings() {
    const data=await api('/konfigurasi');const c=data.konfigurasi;
    let html='<div class="gu-card gu-settings"><h3>Pengaturan gudang</h3><div class="gu-grid" id="gu-config-fields">'+select('gudang_id','Ruangan Gudang Umum',options.tujuan,'ruangan_id','ruangan_nama',c.gudang_id);
    for(const [key,label] of [['krngistokumum','Validasi pengurangan stok'],['isstokumumminus','Konfigurasi stok minus dari sistem lama'],['isjurnalotomatis','Jurnal otomatis']]) html+=`<label class="gu-check"><input type="checkbox" name="${key}" ${c[key]?'checked':''}>${label}</label>`;
    html+='</div><p class="gu-note">Pengeluaran tetap ditolak jika stok asal tidak mencukupi agar transaksi tidak tercatat sebagian. Jurnal otomatis memerlukan mapping rekening yang lengkap.</p>'+(permissions.can_edit?'<button type="button" id="gu-save-config">Simpan pengaturan</button>':'')+'</div>';
    html+='<div class="gu-card"><h3>Mapping jurnal per jenis barang</h3>'+table(data.mapping,[['jenis_id','Jenis barang ID'],['transaksi','Transaksi'],['debit_id','Debit'],['kredit_id','Kredit'],['ppn_id','PPN'],['pph_id','PPh']]);
    if(permissions.can_edit) html+='<div class="gu-grid" id="gu-map-fields">'+refSelect('jenis_id','Jenis barang','jenis_barang')+select('transaksi','Transaksi',['penerimaan','mutasi','pemakaian','retur','stok_awal','penyesuaian_masuk','penyesuaian_keluar'].map(x=>({id:x,nama:x})),'id','nama')+['debit','kredit','ppn','pph'].map(k=>select(k+'_id','Rekening '+k,data.akun.map(a=>({...a,label:a.jurnal_coa_code+' — '+a.jurnal_coa_nama})),'jurnal_coa_id','label')).join('')+'</div><p><button type="button" id="gu-save-map">Simpan mapping</button></p>';
    html+='</div><div class="gu-card"><h3>Akses ruangan pengguna</h3><p>Administrator dapat memilih seluruh ruangan aktif. Pengguna lain mengikuti daftar akses berikut.</p>'+table(data.akses,[['username','Pengguna'],['ruangan_nama','Ruangan']],permissions.can_edit?r=>`<button type="button" class="gu-link" data-revoke="${r.users_id}:${r.ruangan_id}">Cabut akses</button>`:null);
    if(permissions.can_edit) html+='<div class="gu-grid" id="gu-access-fields">'+select('users_id','Pengguna',data.users,'users_id','username')+select('ruangan_id','Ruangan',options.tujuan,'ruangan_id','ruangan_nama')+'</div><p><button type="button" id="gu-save-access">Tambahkan akses</button></p>';
    $('gu-workspace').innerHTML=html+'</div>';
    const read=id=>Object.fromEntries([...$(id).querySelectorAll('input,select')].map(el=>[el.name,el.type==='checkbox'?el.checked:el.value]));
    for(const [button,fields,action] of [['gu-save-config','gu-config-fields','pengaturan'],['gu-save-map','gu-map-fields','mapping'],['gu-save-access','gu-access-fields','akses']]) $(button)?.addEventListener('click',async()=>{
      $(button).disabled=true;try{await api('/konfigurasi',{aksi:action,...read(fields)});message('Konfigurasi tersimpan.');await loadOptions();await load();}catch(e){message(e.message,true);}finally{if($(button)) $(button).disabled=false;}
    });
    $('gu-workspace').querySelectorAll('[data-revoke]').forEach(button=>button.onclick=async()=>{
      const [user,room]=button.dataset.revoke.split(':');try{await api('/konfigurasi',{aksi:'akses',users_id:user,ruangan_id:room,hapus:true});await load();}catch(e){message(e.message,true);}
    });
  }
  $('gu-form').addEventListener('submit',async event=>{
    event.preventDefault();if(saveBusy)return;saveBusy=true;$('gu-save').disabled=true;
    try {
      const data=Object.fromEntries(new FormData(event.target));
      if(formMode==='master'){data.id=editing;data.aktif=event.target.elements.aktif.checked;await api('/master/'+page,data);}
      else if(formMode==='transaction') {data.ruangan_id=$('gu-room').value;data.request_key=requestKey;data.detail=collectRows();await api('/dokumen/'+page,data);}
      else if(formMode==='cancel') {data.ruangan_id=$('gu-room').value;data.detail=[...event.target.querySelectorAll('[data-cancel-detail]')].filter(i=>Number(i.value)>0).map(i=>({referensi_detail_id:i.dataset.cancelDetail,qty:i.value}));await api('/dokumen/'+activeDoc.dokumen.id+'/batal',data);}
      else return;
      dialog.close();message('Data berhasil disimpan.');await loadOptions();await load();
    }catch(error){errorForm(error);}finally{saveBusy=false;$('gu-save').disabled=false;}
  });
  $('gu-form').addEventListener('input',updateTotal);
  $('gu-workspace').addEventListener('click',event=>{
    const button=event.target.closest('button');if(!button)return;
    if(button.dataset.edit!==undefined) masterForm(dataset[Number(button.dataset.edit)]);
    if(button.dataset.doc!==undefined) showDocument(dataset[Number(button.dataset.doc)]).catch(e=>message(e.message,true));
  });
  document.querySelectorAll('.gu-close').forEach(button=>button.onclick=()=>{if(!saveBusy)dialog.close();});
  $('gu-new').onclick=()=>master?masterForm():transactionForm().catch(e=>message(e.message,true));
  $('gu-refresh').onclick=()=>load();
  $('gu-room').onchange=async()=>{try{await api('/ruangan',{ruangan_id:$('gu-room').value});await load();}catch(e){message(e.message,true);}};
  $('gu-export').onclick=()=>{const q=query();q.set('format','csv');if(page==='kartu_stok')q.set('barang_id',$('gu-report-item').value);window.location.href='/api/gudang_umum/laporan/'+reportKind+'?'+q;};
  $('gu-start').value=today().slice(0,8)+'01';$('gu-end').value=today().slice(0,10);
  if(page==='fast_slow') $('gu-filters').insertAdjacentHTML('beforeend','<label>Urutan<select id="gu-moving-order"><option value="fast">Fast moving</option><option value="slow">Slow moving</option></select></label><label>Tipe barang<input id="gu-moving-type" placeholder="Semua tipe"></label>');
  if(page==='laporan') $('gu-filters').insertAdjacentHTML('beforeend',`<label>Jenis transaksi<select id="gu-transaction-filter"><option value="">Semua transaksi</option>${Object.entries(transactions).map(([id,name])=>`<option value="${esc(id)}">${esc(name)}</option>`).join('')}<option value="batal_mutasi">Pembatalan mutasi</option></select></label>`);
  if(['stok','stok_minimum'].includes(page)) $('gu-description').textContent='Saldo persediaan saat ini untuk ruangan aktif.';
  loadOptions().then(load).catch(e=>message(e.message,true));
})();
