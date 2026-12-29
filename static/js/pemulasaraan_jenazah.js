/* Mortuary workspace. User data enters HTML only through esc(). */
(() => {
  'use strict';
  const root=document.querySelector('#pj-app'); if(!root)return;
  const $=s=>root.querySelector(s), page=root.dataset.page, base='/api/pemulasaraan_jenazah';
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const label=v=>String(v).replaceAll('_',' '), money=v=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:2}).format(v||0);
  const stamp=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(v)?`${v.slice(8,10)}/${v.slice(5,7)}/${v.slice(0,4)} ${v.slice(11,16)}`:v;
  const localNow=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}).format(new Date()).replace(' ','T');
  let opts={}, config={}, current=null, currentPage=1, reportKind='register', submitFn=null, requestKey=null, formSent=false;
  const can=(p,a='can_add')=>Boolean(opts.permissions?.[p]?.can_view&&opts.permissions[p][a]);
  async function api(path,data){
    const res=await fetch(base+path,{credentials:'same-origin',method:data?'POST':'GET',headers:data?{'Content-Type':'application/json','X-CSRF-Token':root.dataset.csrf}:{},body:data?JSON.stringify(data):undefined});
    let result;try{result=await res.json();}catch{throw new Error('Respons tidak valid. Periksa koneksi dan muat ulang halaman.');}
    if(!res.ok)throw new Error(result.error||result.message||`Permintaan gagal (${res.status}).`);
    return result;
  }
  function message(text,success=false){$('#pj-message').textContent=text;$('#pj-message').className=success?'success':'';$('#pj-message').hidden=false;}
  function button(title,action,id='',style='secondary'){return `<button type="button" class="${style}" data-action="${action}" data-id="${esc(id)}">${esc(title)}</button>`;}
  function link(title,path){return `<a class="pj-button secondary" href="${esc(path)}">${esc(title)}</a>`;}
  function field(name,title,type='text',value='',required=true,extra=''){
    return `<label>${esc(title)}${type==='textarea'?`<textarea name="${name}" ${required?'required':''} ${extra}>${esc(value)}</textarea>`:`<input name="${name}" type="${type}" value="${esc(value)}" ${required?'required':''} ${extra}>`}</label>`;
  }
  function select(name,title,rows,idKey,nameKey,value='',required=true){
    return `<label>${esc(title)}<select name="${name}" ${required?'required':''}><option value="">— Pilih —</option>${rows.map(r=>`<option value="${esc(r[idKey])}" ${String(r[idKey])===String(value)?'selected':''}>${esc(typeof nameKey==='function'?nameKey(r):r[nameKey])}</option>`).join('')}</select></label>`;
  }
  const doctor=(required=false)=>select('dokter_id','Dokter',opts.dokter||[],'dokter_id','nama_dokter','',required);
  const time=(name,title,value=localNow())=>field(name,title,'datetime-local',value,true,'step="any"');
  function table(rows,columns,actions){
    if(!rows.length)return '<div class="pj-empty">Tidak ada data untuk pilihan ini.</div>';
    return `<div class="pj-table-wrap"><table><thead><tr>${columns.map(c=>`<th>${esc(c[1])}</th>`).join('')}${actions?'<th>Aksi</th>':''}</tr></thead><tbody>${rows.map(r=>`<tr>${columns.map(c=>`<td>${c[2]?c[2](r):esc(stamp(r[c[0]]??'—'))}</td>`).join('')}${actions?`<td>${actions(r)}</td>`:''}</tr>`).join('')}</tbody></table></div>`;
  }
  function generic(rows){return table(rows,rows.length?Object.keys(rows[0]).filter(k=>!['snapshot','data_sebelum','users_id','total','created_at'].includes(k)).map(k=>[k,label(k)]):[]);}
  function params(extra={}){return new URLSearchParams({start_date:$('#pj-start').value,end_date:$('#pj-end').value,q:$('#pj-search').value,ruangan_id:$('#pj-room').value,status:$('#pj-status').value,page:currentPage,...extra}).toString();}
  function openForm(title,html,fn){
    $('#pj-form-title').textContent=title;$('#pj-fields').innerHTML=html;$('#pj-form-error').hidden=true;
    submitFn=fn;requestKey=crypto.randomUUID();formSent=false;$('#pj-dialog').showModal();
  }
  function formData(){const f=new FormData($('#pj-form'));return Object.fromEntries(f.entries());}
  function reason(title,path){openForm(title,field('alasan','Alasan','textarea'),d=>api(path,d));}
  function repeats(kind){
    const title=kind==='barang'?'Barang pasien':kind==='permintaan'?'Bahan yang diminta':'Bahan / BMHP tambahan';
    const note=kind==='barang'?'Boleh kosong bila tidak ada barang.':kind==='permintaan'?'Isi jumlah dalam satuan kecil, berupa bilangan bulat.':'Paket dari master ditambahkan otomatis untuk tindakan. Centang ditagihkan hanya untuk bahan di luar harga paket.';
    return `<section class="full pj-repeat" data-repeat="${kind}"><h3>${title}</h3><p>${note}</p><div class="pj-repeat-items"></div><button type="button" class="secondary" data-add-row="${kind}">Tambah baris</button></section>`;
  }
  function addRepeat(kind){
    const target=$(`[data-repeat="${kind}"] .pj-repeat-items`);if(!target)return;
    const row=document.createElement('div');row.className='pj-repeat-row';
    row.innerHTML=kind==='barang'?field('nama_barang','Nama barang')+field('qty_barang','Jumlah','number','1',true,'min="0.0001" step="0.0001"')+field('ket_barang','Keterangan','text','',false):
      select('obat_bahan','Bahan',opts.obat,'obat_id','nama_obat')+field('qty_bahan','Jumlah','number','1',true,kind==='permintaan'?'min="1" step="1"':'min="0.0001" step="0.0001"')+(kind==='permintaan'?'':'<label>Ditagihkan<input type="checkbox" name="bill_bahan"></label>');
    row.innerHTML+=`<button type="button" class="danger" data-remove-row>Hapus</button>`;target.append(row);
  }
  function collectRows(kind){return [...root.querySelectorAll(`[data-repeat="${kind}"] .pj-repeat-row`)].map(r=>kind==='barang'?{
    nama:r.querySelector('[name=nama_barang]').value,qty:r.querySelector('[name=qty_barang]').value,keterangan:r.querySelector('[name=ket_barang]').value
  }:{obat_id:r.querySelector('[name=obat_bahan]').value,qty:r.querySelector('[name=qty_bahan]').value,ditagihkan:Boolean(r.querySelector('[name=bill_bahan]')?.checked)});}
  function actionsForRoom(){return (opts.tindakan||[]).filter(t=>String(t.ruangan_id)===String(current?.ruangan_id||$('#pj-room').value));}
  const actionSelect=()=>select('tindakan_id','Tindakan / tarif',actionsForRoom(),'tindakan_id','tindakan_nama');
  async function receiving(deathOnly=false,visitId=null){
    let choices=[];
    openForm(deathOnly?'Catat pasien meninggal':'Penerimaan jenazah internal',
      '<div class="full pj-note">Pilih kunjungan asal pasien. Ruangan dan tagihan kunjungan asal tetap terhubung.</div>'+field('cari','Cari kunjungan (nama / RM)','search','',false)+
      '<button type="button" class="secondary" id="pj-find-visit">Cari kunjungan</button><div class="full" id="pj-visit-choices"></div>'+
      (deathOnly?'':select('ruangan_id','Ruangan penerima',opts.ruangan,'ruangan_id','ruangan_nama',$('#pj-room').value))+
      time('waktu_meninggal','Waktu meninggal (WIB)')+(deathOnly?'':time('waktu_terima','Waktu diterima (WIB)'))+doctor()+
      field('penyebab','Penyebab / keterangan meninggal','textarea','',false)+'<label>Death on arrival (DOA)<input type="checkbox" name="doa"></label>'+
      (deathOnly?'':field('penanggung_jawab','Penanggung jawab')+field('telepon_pj','Telepon penanggung jawab','tel','',false)+field('keterangan','Catatan penerimaan','textarea','',false)),
      d=>{d.doa=Boolean($('#pj-form [name=doa]').checked);return api(deathOnly?'/deaths':'/receive',d);});
    async function find(id){
      const q=$('#pj-form [name=cari]').value;
      choices=await api('/search?'+new URLSearchParams({...(id?{kunjungan_id:id}:{q}),context:deathOnly?'pasien_meninggal':'penerimaan'}));
      $('#pj-visit-choices').innerHTML=select('kunjungan_id','Kunjungan asal',choices,'kunjungan_id',r=>`${r.nomor_kunjungan} · ${r.no_rm} · ${r.nama_lengkap} · ${r.ruangan_nama}`,id||'');
      const sel=$('#pj-visit-choices select');
      const update=()=>{const r=choices.find(c=>String(c.kunjungan_id)===sel.value);if(r?.waktu_meninggal)$('#pj-form [name=waktu_meninggal]').value=r.waktu_meninggal;};
      sel.addEventListener('change',update);update();
    }
    $('#pj-find-visit').onclick=()=>find().catch(e=>formError(e));
    if(visitId)await find(visitId);
  }
  function external(){
    openForm('Pendaftaran jenazah dari luar',
      '<div class="full pj-note">Cari RM lebih dahulu untuk pasien yang sudah terdaftar. Kosongkan pilihan RM untuk pasien baru.</div>'+field('cari','Cari pasien lama','search','',false)+
      '<button type="button" class="secondary" id="pj-find-patient">Cari pasien</button><div class="full" id="pj-patient-choices"></div>'+
      '<div class="full pj-grid" id="pj-new-patient">'+field('nama_lengkap','Nama lengkap')+select('jenis_kelamin','Jenis kelamin',[{id:'Laki-laki',name:'Laki-laki'},{id:'Perempuan',name:'Perempuan'}],'id','name')+
      field('tanggal_lahir','Tanggal lahir','date','',false)+field('nomor_identitas','Nomor identitas','text','',false)+field('alamat','Alamat','textarea','',false)+'</div>'+
      select('ruangan_id','Ruangan penerima',opts.ruangan,'ruangan_id','ruangan_nama',$('#pj-room').value)+select('cara_bayar_id','Cara bayar',opts.cara_bayar,'cara_bayar_id','cara_bayar_nama')+
      select('penjamin_id','Penjamin',opts.penjamin,'penjamin_id','penjamin_nama','',false)+doctor()+time('waktu_meninggal','Waktu meninggal (WIB)')+time('waktu_terima','Waktu diterima (WIB)')+
      field('penanggung_jawab','Penanggung jawab')+field('telepon_pj','Telepon penanggung jawab','tel','',false)+field('rujukan','Asal rujukan','text','',false)+field('penyebab','Penyebab / keterangan','textarea','',false),d=>api('/external',d));
    $('#pj-find-patient').onclick=async()=>{try{
      const rows=await api('/patients?q='+encodeURIComponent($('#pj-form [name=cari]').value));
      $('#pj-patient-choices').innerHTML=select('pasien_id','Gunakan pasien lama (opsional)',rows,'pasien_id',r=>`${r.no_rm} · ${r.nama_lengkap}`,'',false);
      $('#pj-patient-choices select').onchange=e=>{const existing=Boolean(e.target.value);$('#pj-new-patient').hidden=existing;$('#pj-new-patient').querySelectorAll('input,select,textarea').forEach(n=>n.disabled=existing);};
    }catch(e){formError(e);}};
  }
  async function showDetail(id){
    current=await api(`/episodes/${id}?context=${page==='dashboard'?'pelayanan':page}`);
    const e=current, open=!['DISERAHKAN','DIBATALKAN'].includes(e.status), f=e.keuangan_kunjungan;
    let toolbar=button('Tutup detail','close-detail');
    if(open&&can('pelayanan'))toolbar+=button('Tambah tindakan','action-form')+button('Pemakaian bahan','material-form');
    if(open&&can('pengambilan'))toolbar+=button('Serahkan jenazah','pickup-form','','');
    if(e.status!=='DIBATALKAN'&&can('surat'))toolbar+=button('Buat surat kematian','certificate-form');
    if(e.status!=='DIBATALKAN'&&can('ambulans'))toolbar+=button('Pesan ambulans','ambulance-form');
    if(open&&can('pelayanan','can_delete'))toolbar+=button('Batalkan episode','cancel-episode','','danger');
    if(e.status==='DISERAHKAN'&&can('pengambilan','can_delete'))toolbar+=button('Koreksi pengambilan','cancel-pickup','','danger');
    $('#pj-detail').hidden=false;
    $('#pj-detail').innerHTML=`<div class="pj-actions">${toolbar}</div><h2>${esc(e.nama_lengkap)} <span class="badge ${esc(e.status)}">${esc(label(e.status))}</span></h2><p>RM ${esc(e.no_rm)} · ${esc(e.nomor_kunjungan)} · Episode #${e.episode_id} · ${esc(e.ruangan_nama)}</p><div class="pj-note">Meninggal: ${esc(e.waktu_meninggal)} WIB · Diterima: ${esc(e.waktu_terima)} WIB<br>Tagihan seluruh kunjungan: <strong>${money(f.tagihan)}</strong> · Pembayaran: ${money(f.dibayar)} · Sisa: <strong>${money(f.sisa)}</strong><br>Serah terima dapat dicatat tanpa pelunasan.</div>
      <h3>Tindakan dan biaya</h3>${table(e.tindakan,[['id','ID'],['jenis','Jenis'],['tindakan_nama','Tindakan'],['jumlah','Jumlah'],['subtotal','Nilai',r=>money(r.aktif?r.subtotal:r.snapshot.subtotal)],['aktif','Status',r=>r.aktif?'Aktif':'Dibatalkan'],['pembayaran_kunjungan_id','Pembayaran']],r=>open&&r.aktif&&r.jenis==='TINDAKAN'&&can('pelayanan','can_delete')?button('Batal','cancel-action',r.id,'danger'):'')}
      <h3>Bahan</h3>${table(e.bahan,[['nama_obat','Bahan'],['qty','Jumlah'],['ditagihkan','Biaya',r=>r.ditagihkan?'Ditagihkan':'Operasional / termasuk paket'],['aktif','Status',r=>r.aktif?'Aktif':'Dibatalkan']],r=>open&&r.aktif&&!r.tindakan_pj_id&&can('pelayanan','can_delete')?button('Batal','cancel-material',r.id,'danger'):'')}
      <h3>Surat kematian</h3>${table(e.surat,[['nomor','Nomor surat'],['tanggal','Tanggal'],['aktif','Status',r=>r.aktif?'Aktif':'Dibatalkan']],r=>link('Cetak',`/pemulasaraan_jenazah/cetak/surat/${r.id}`)+(r.aktif&&can('surat','can_delete')?button('Batalkan','cancel-certificate',r.id,'danger'):''))}
      <h3>Pengambilan</h3>${table(e.pengambilan,[['waktu_ambil','Waktu pengambilan'],['nama','Pengambil'],['hubungan','Hubungan'],['aktif','Status',r=>r.aktif?'Aktif':'Dibatalkan']],r=>link('Cetak bukti',`/pemulasaraan_jenazah/cetak/pengambilan/${r.id}`))}
      <h3>Ambulans</h3>${table(e.ambulans,[['nomor_polisi','Kendaraan'],['pengemudi','Pengemudi'],['tujuan','Tujuan'],['waktu_rencana','Rencana'],['status','Status']],r=>can('ambulans','can_edit')?(r.status==='DIPESAN'?button('Berangkat','ambulance-depart',r.id)+button('Batal','ambulance-cancel',r.id,'danger'):r.status==='BERANGKAT'?button('Selesai','ambulance-finish',r.id):''):'')}
      <details><summary>Riwayat perubahan</summary>${table(e.audit,[['created_at','Waktu'],['username','Petugas'],['aksi','Aktivitas']])}</details>`;
    $('#pj-detail').scrollIntoView({behavior:'smooth',block:'start'});
  }
  function formError(e){$('#pj-form-error').textContent=e.message;$('#pj-form-error').hidden=false;}
  function setupTools(){
    let html=button('Muat ulang','refresh');
    if(page==='pasien_meninggal'&&can(page))html+=button('Catat meninggal','death-form','','');
    if(page==='penerimaan'&&can(page))html+=button('Terima jenazah internal','receive-form','','');
    if(page==='eksternal'&&can(page))html+=button('Daftarkan jenazah','external-form','','');
    if(['linen','pegawai'].includes(page)&&can(page))html+=button(page==='linen'?'Ajukan perawatan linen':'Rencanakan lembur','support-form','','');
    if(page==='pegawai'&&can(page,'can_edit'))html+=button('Atur pegawai ruangan','employee-map');
    if(page==='logistik'&&can(page))html+=button('Minta bahan ke farmasi','supply-form','','');
    if(page==='konfigurasi'&&can(page,'can_edit'))html+=button('Ruangan','config-room')+button('Kendaraan','config-vehicle')+button('Tarif BMHP','config-tariff')+button('Paket BMHP','config-package');
    if(page==='laporan')html+=button('Unduh CSV','export')+button('Cetak laporan','print');
    $('#pj-tools').innerHTML=html;
    $('#pj-status-label').hidden=!['pelayanan','pengambilan','surat','ambulans'].includes(page);
    $('#pj-search-label').hidden=['konfigurasi','linen','pegawai','logistik','laporan','dashboard'].includes(page);
  }
  async function load(){
    const space=$('#pj-workspace');
    if(page==='konfigurasi'){
      config=await api('/configuration');
      space.innerHTML='<div class="pj-note">Aktifkan ruangan yang sudah memiliki instalasi dan kelas. Hak ruangan petugas mengikuti pemetaan role klinik. Harga mengikuti master tarif; paket BMHP dicatat otomatis saat tindakan.</div><div class="pj-actions">'+link('Master ruangan','/admin/master_ruangan')+link('Master tarif dan tindakan','/admin/master_tarif')+'</div><h2>Ruangan pelayanan</h2>'+generic(config.ruangan)+'<h2>Kendaraan</h2>'+generic(config.kendaraan)+'<h2>Pemetaan tarif bahan</h2>'+generic(config.tarif_bmhp)+'<h2>Paket bahan tindakan</h2>'+table(config.paket,[['tindakan_nama','Tindakan'],['nama_obat','Bahan'],['qty','Jumlah per tindakan'],['ditagihkan','Ditagihkan',r=>r.ditagihkan?'Ya':'Termasuk paket']],r=>can(page,'can_edit')?button('Hapus paket','delete-package',r.id,'danger'):'');return;
    }
    if(!opts.ruangan.length&&page!=='pasien_meninggal'){
      space.innerHTML='<div class="pj-empty">Belum ada ruangan pelayanan yang dikonfigurasi atau dapat diakses.</div>'+(can('konfigurasi','can_view')?link('Konfigurasi ruangan','/pemulasaraan_jenazah/konfigurasi'):'');return;
    }
    if(page==='dashboard'){
      const d=await api('/dashboard?'+params());
      space.innerHTML='<div class="pj-cards">'+[['jumlah','Total diterima'],['belum_diambil','Belum diambil'],['diambil','Sudah diambil'],['internal','Dari internal'],['eksternal','Dari luar']].map(([k,l])=>`<article class="pj-card">${l}<strong>${d[k]}</strong></article>`).join('')+'</div><div class="pj-note">Ringkasan berdasarkan tanggal penerimaan. Lihat laporan sensus untuk saldo awal dan akhir harian.</div>';return;
    }
    if(['penerimaan','eksternal'].includes(page)){
      space.innerHTML='<div class="pj-note">'+(page==='penerimaan'?'Cari kunjungan asal, pastikan waktu meninggal, lalu catat penerimaan di ruangan jenazah.':'Gunakan pasien lama bila RM sudah ada. Pendaftaran membuat kunjungan dan tagihan baru untuk pelayanan jenazah dari luar.')+'</div>';return;
    }
    if(page==='laporan'){
      const reports=JSON.parse(document.querySelector('#pj-reports').textContent), rows=await api(`/reports/${reportKind}?`+params());
      space.innerHTML=select('report','Jenis laporan',Object.entries(reports).map(([id,name])=>({id,name})),'id','name',reportKind)+`<h2>${esc(reports[reportKind])}</h2>`+(reportKind==='pembayaran'?'<div class="pj-note">Penerimaan seluruh kunjungan terkait, termasuk layanan unit asal. Nilai ini bukan alokasi kas khusus ruang jenazah. Pemilihan periode mengikuti penerimaan episode.</div>':'')+generic(rows);
      space.querySelector('[name=report]').onchange=e=>{reportKind=e.target.value;load().catch(e=>message(e.message));};return;
    }
    if(page==='logistik'){
      const [stock,supply]=await Promise.all([api('/stock?'+params()),api('/supply?'+params())]);
      space.innerHTML='<div class="pj-note">Transaksi barang umum dan distribusi farmasi dilanjutkan pada modul pemilik stok. Pemakaian bahan pasien dicatat dari detail episode agar biaya terhubung ke kasir.</div><div class="pj-actions">'+link('Pesan barang','/gudang_umum/pesanan')+link('Mutasi barang','/gudang_umum/mutasi')+link('Pemakaian barang','/gudang_umum/pemakaian')+link('Stok barang','/gudang_umum/stok')+link('Mutasi farmasi','/gudang_farmasi/mutasi_obat')+link('Pemakaian operasional farmasi','/gudang_farmasi/pemakaian_obat_ruangan')+'</div><h2>Permintaan bahan farmasi</h2>'+table(supply,[['id','Nomor'],['bahan','Bahan'],['status','Status'],['mutasi_id','Referensi mutasi']],r=>r.status==='DIAJUKAN'?(can(page,'can_edit')&&opts.can_fulfill_supply?button('Penuhi','supply-fulfill',r.id):'')+(can(page,'can_delete')?button('Batal','supply-cancel',r.id,'danger'):''):'')+'<h2>Stok bahan di ruangan</h2>'+table(stock,[['kode_obat','Kode'],['nama_obat','Bahan'],['stok','Stok']],r=>button('Kartu stok','stock-card',r.obat_id));return;
    }
    if(['linen','pegawai'].includes(page)){
      const rows=await api('/support/'+page+'?'+params());
      space.innerHTML=(page==='pegawai'?'<div class="pj-actions">'+link('Master pegawai / pemetaan ruangan','/hrd/master_pegawai')+link('Jadwal dan presensi','/hrd/jadwal_pegawai')+'</div><h2>Pegawai ruangan</h2>'+table(opts.pegawai.filter(p=>String(p.ruangan_id)===$('#pj-room').value),[['nip','NIP'],['nama_lengkap','Nama']])+'<h2>Lembur</h2>':'')+
        table(rows,page==='linen'?[['nama','Linen'],['qty','Jumlah'],['status','Status'],['keterangan','Keterangan']]:[['pegawai_id','Pegawai',r=>esc(opts.pegawai.find(p=>p.pegawai_id===r.pegawai_id)?.nama_lengkap)],['mulai','Rencana mulai'],['selesai','Rencana selesai'],['realisasi_mulai','Realisasi mulai'],['realisasi_selesai','Realisasi selesai'],['status','Status']],r=>{
          if(!can(page,'can_edit'))return '';
          return page==='linen'?(r.status==='DIAJUKAN'?button('Proses','linen-process',r.id)+button('Batal','linen-cancel',r.id,'danger'):r.status==='DIPROSES'?button('Selesai','linen-finish',r.id)+button('Batal','linen-cancel',r.id,'danger'):''):
            r.status==='RENCANA'?button('Realisasi','overtime-realize',r.id)+button('Batal','overtime-cancel',r.id,'danger'):'';
        });return;
    }
    const deaths=page==='pasien_meninggal',result=await api(deaths?'/deaths?'+params():'/episodes?'+params({context:page}));
    space.innerHTML=table(result.items,deaths?[['no_rm','RM'],['nama_lengkap','Nama'],['ruangan_nama','Ruangan asal'],['waktu_meninggal','Meninggal (WIB)'],['episode_id','Episode']]:
      [['episode_id','Episode'],['no_rm','RM'],['nama_lengkap','Nama'],['asal','Asal'],['waktu_terima','Diterima (WIB)'],['status','Status',r=>`<span class="badge ${esc(r.status)}">${esc(label(r.status))}</span>`],['tagihan_episode','Biaya episode',r=>money(r.tagihan_episode)]],
      r=>deaths?(!r.episode_id&&can('penerimaan')?button('Terima','receive-visit',r.kunjungan_id):'')+(can(page,'can_delete')?button('Koreksi','correct-death',r.kematian_id,'danger'):''):button('Detail','detail',r.episode_id))+
      `<div class="pj-pager">${button('Sebelumnya','prev')}<span>Halaman ${currentPage} · ${result.total} data</span>${button('Berikutnya','next')}</div>`;
    const prev=space.querySelector('[data-action=prev]'),next=space.querySelector('[data-action=next]');if(prev)prev.disabled=currentPage<=1;if(next)next.disabled=currentPage*result.limit>=result.total;
  }
  async function run(action,id){
    const e=current,ep=e?`/episodes/${e.episode_id}`:'';
    switch(action){
      case 'refresh':return load();
      case 'prev':currentPage=Math.max(1,currentPage-1);return load();
      case 'next':currentPage++;return load();
      case 'detail':return showDetail(id);
      case 'close-detail':$('#pj-detail').hidden=true;current=null;return;
      case 'death-form':return receiving(true);
      case 'receive-form':return receiving();
      case 'receive-visit':return receiving(false,id);
      case 'external-form':return external();
      case 'correct-death':return reason('Batalkan catatan meninggal',`/deaths/${id}/correct`);
      case 'cancel-episode':return reason('Batalkan episode pelayanan',ep+'/cancel');
      case 'cancel-pickup':return reason('Koreksi pengambilan',ep+'/pickup/cancel');
      case 'cancel-action':return reason('Batalkan tindakan dan bahan paket',ep+`/actions/${id}/cancel`);
      case 'cancel-material':return reason('Batalkan pemakaian bahan',ep+`/materials/${id}/cancel`);
      case 'cancel-certificate':return reason('Batalkan surat kematian',ep+`/certificates/${id}/cancel`);
      case 'action-form':return openForm('Tambah tindakan',actionSelect()+field('qty','Jumlah','number','1',true,'min="1" step="1"')+doctor()+time('waktu_tindakan','Waktu tindakan (WIB)')+repeats('bahan'),d=>api(ep+'/actions',{...d,bahan:collectRows('bahan')}));
      case 'material-form':return openForm('Pemakaian bahan',time('waktu_tindakan','Waktu pemakaian (WIB)')+repeats('bahan'),d=>api(ep+'/materials',{...d,bahan:collectRows('bahan')}));
      case 'pickup-form':return openForm('Serah terima jenazah','<p class="full pj-note">Sisa tagihan kunjungan: '+money(e.keuangan_kunjungan.sisa)+'. Pengambilan tidak mensyaratkan lunas.</p>'+time('waktu_ambil','Waktu pengambilan (WIB)')+field('nama','Nama pengambil')+field('hubungan','Hubungan keluarga')+field('identitas','Nomor identitas','text','',false)+field('alamat','Alamat pengambil','textarea')+field('telepon','Telepon','tel','',false)+field('keterangan','Keterangan','textarea','',false)+repeats('barang'),d=>api(ep+'/pickup',{...d,barang:collectRows('barang')}));
      case 'certificate-form':return openForm('Surat keterangan kematian',doctor(true)+time('tanggal','Tanggal surat (WIB)')+field('penyebab','Penyebab kematian','textarea',e.penyebab||''),d=>api(ep+'/certificates',d));
      case 'ambulance-form':return openForm('Pemesanan ambulans',select('kendaraan_id','Kendaraan',opts.kendaraan,'id',r=>`${r.nomor_polisi} · ${r.nama}`)+select('pengemudi_id','Pengemudi',opts.pegawai,'pegawai_id','nama_lengkap')+select('pelaksana_id','Pelaksana',opts.pegawai,'pegawai_id','nama_lengkap','',false)+actionSelect()+field('tujuan','Tujuan')+time('waktu_rencana','Rencana berangkat (WIB)')+field('keterangan','Catatan','textarea','',false),d=>api(ep+'/ambulance',d));
      case 'ambulance-depart':return openForm('Realisasi berangkat',time('waktu','Waktu berangkat (WIB)')+repeats('bahan'),d=>api(ep+`/ambulance/${id}`,{...d,status:'BERANGKAT',bahan:collectRows('bahan')}));
      case 'ambulance-finish':return openForm('Selesaikan perjalanan',time('waktu','Waktu selesai (WIB)'),d=>api(ep+`/ambulance/${id}`,{...d,status:'SELESAI'}));
      case 'ambulance-cancel':return openForm('Batalkan pemesanan',time('waktu','Waktu pembatalan (WIB)')+field('alasan','Alasan','textarea'),d=>api(ep+`/ambulance/${id}`,{...d,status:'DIBATALKAN'}));
      case 'support-form':return page==='linen'?openForm('Ajukan perawatan linen',field('nama','Nama linen')+field('qty','Jumlah','number','1',true,'min="0.0001" step="0.0001"')+field('keterangan','Catatan','textarea','',false),d=>api('/support/linen',{...d,ruangan_id:$('#pj-room').value})):
        openForm('Rencana lembur',select('pegawai_id','Pegawai ruangan',opts.pegawai.filter(p=>String(p.ruangan_id)===$('#pj-room').value),'pegawai_id','nama_lengkap')+time('mulai','Mulai (WIB)')+time('selesai','Selesai (WIB)')+field('keterangan','Keterangan','textarea','',false),d=>api('/support/pegawai',{...d,ruangan_id:$('#pj-room').value}));
      case 'employee-map':return openForm('Pemetaan pegawai ke ruangan',select('pegawai_id','Pegawai',opts.pegawai,'pegawai_id','nama_lengkap')+select('ruangan_id','Ruangan',opts.ruangan,'ruangan_id','ruangan_nama',$('#pj-room').value),d=>api('/support/pegawai/map',d));
      case 'supply-form':return openForm('Permintaan bahan farmasi',field('keterangan','Keterangan','textarea','',false)+repeats('permintaan'),d=>api('/supply',{...d,ruangan_id:$('#pj-room').value,detail:collectRows('permintaan').map(({obat_id,qty})=>({obat_id,qty}))}));
      case 'supply-fulfill':return openForm('Penuhi permintaan dari stok farmasi',select('ruangan_asal_id','Ruangan stok asal',opts.ruangan_asal.filter(r=>String(r.ruangan_id)!==$('#pj-room').value),'ruangan_id','ruangan_nama')+time('tanggal_mutasi','Waktu mutasi (WIB)'),d=>api('/supply/'+id,{...d,status:'DIPENUHI'}));
      case 'supply-cancel':return openForm('Batalkan permintaan',field('alasan','Alasan','textarea'),d=>api('/supply/'+id,{...d,status:'DIBATALKAN'}));
      case 'linen-process':case 'linen-finish':case 'linen-cancel':return openForm('Perubahan status linen',field('alasan','Keterangan','textarea','',action==='linen-cancel'),d=>api('/support/linen/'+id,{...d,status:{'linen-process':'DIPROSES','linen-finish':'SELESAI','linen-cancel':'DIBATALKAN'}[action]}));
      case 'overtime-realize':return openForm('Realisasi lembur',time('realisasi_mulai','Mulai aktual (WIB)')+time('realisasi_selesai','Selesai aktual (WIB)'),d=>api('/support/pegawai/'+id,{...d,status:'REALISASI'}));
      case 'overtime-cancel':return openForm('Batalkan lembur',field('alasan','Alasan','textarea'),d=>api('/support/pegawai/'+id,{...d,status:'DIBATALKAN'}));
      case 'config-room':return openForm('Aktifkan / nonaktifkan ruangan',select('ruangan_id','Ruangan',opts.ruangan_asal,'ruangan_id',r=>`${r.ruangan_nama}${!r.instalasi_id||!r.kelas_pelayanan_id?' (lengkapi master)':''}`)+select('aktif','Status',[{id:'true',name:'Aktif'},{id:'false',name:'Nonaktif'}],'id','name','true'),d=>api('/configuration/ruangan',{...d,aktif:d.aktif==='true'}));
      case 'config-vehicle':return openForm('Simpan kendaraan',field('nomor_polisi','Nomor polisi')+field('nama','Nama kendaraan')+select('aktif','Status',[{id:'true',name:'Aktif'},{id:'false',name:'Nonaktif'}],'id','name','true'),d=>api('/configuration/kendaraan',{...d,aktif:d.aktif==='true'}));
      case 'config-tariff':case 'config-package':return openForm(action==='config-package'?'Paket BMHP per tindakan':'Pemetaan tarif BMHP',select('tindakan_id',action==='config-package'?'Tindakan paket':'Tindakan tarif bahan',config.tindakan_master,'tindakan_id','tindakan_nama')+select('obat_id','Bahan',opts.obat,'obat_id','nama_obat')+(action==='config-package'?field('qty','Jumlah per tindakan','number','1',true,'min="0.0001" step="0.0001"')+select('ditagihkan','Penagihan',[{id:'false',name:'Termasuk harga paket / operasional'},{id:'true',name:'Ditagihkan terpisah'}],'id','name','false'):''),d=>api('/configuration/'+(action==='config-package'?'paket':'tarif_bmhp'),{...d,ditagihkan:d.ditagihkan==='true'}));
      case 'delete-package':return openForm('Hapus paket BMHP','<p class="full">Hapus pemetaan paket ini? Riwayat pemakaian yang sudah disimpan tetap tersedia.</p>',d=>api('/configuration/hapus_paket',{...d,id}));
      case 'stock-card':{
        const rows=await api('/stock-card?'+params({obat_id:id}));openForm('Kartu stok bahan',`<div class="full">${generic(rows)}</div>`,null);$('#pj-save').hidden=true;return;
      }
      case 'export':window.location.href=base+`/reports/${reportKind}?`+params({format:'csv'});return;
      case 'print':window.print();return;
    }
  }
  $('#pj-form').addEventListener('submit',async event=>{
    event.preventDefault();if(!submitFn)return;
    $('#pj-save').disabled=true;$('#pj-form-error').hidden=true;formSent=true;
    try{
      await submitFn({...formData(),request_key:requestKey});$('#pj-dialog').close();message('Data berhasil disimpan.',true);
      opts=await api('/options');refreshRooms();await load();if(current&&!['penerimaan','eksternal','pasien_meninggal'].includes(page))await showDetail(current.episode_id);
    }catch(e){formError(e);}finally{$('#pj-save').disabled=false;}
  });
  $('#pj-form').addEventListener('input',()=>{if(formSent){requestKey=crypto.randomUUID();formSent=false;}});
  root.addEventListener('click',event=>{
    const close=event.target.closest('.pj-close');if(close){$('#pj-dialog').close();return;}
    const remove=event.target.closest('[data-remove-row]');if(remove){if(formSent){requestKey=crypto.randomUUID();formSent=false;}remove.closest('.pj-repeat-row').remove();return;}
    const add=event.target.closest('[data-add-row]');if(add){if(formSent){requestKey=crypto.randomUUID();formSent=false;}addRepeat(add.dataset.addRow);return;}
    const b=event.target.closest('[data-action]');if(b){$('#pj-save').hidden=false;run(b.dataset.action,b.dataset.id).catch(e=>message(e.message));}
  });
  for(const sel of ['#pj-start','#pj-end','#pj-room','#pj-status'])$(sel).addEventListener('change',()=>{currentPage=1;current=null;$('#pj-detail').hidden=true;load().catch(e=>message(e.message));});
  let debounce;$('#pj-search').addEventListener('input',()=>{clearTimeout(debounce);debounce=setTimeout(()=>{currentPage=1;load().catch(e=>message(e.message));},300);});
  function refreshRooms(){const old=$('#pj-room').value;$('#pj-room').innerHTML=opts.ruangan.map(r=>`<option value="${r.ruangan_id}">${esc(r.ruangan_nama)}</option>`).join('');if(opts.ruangan.some(r=>String(r.ruangan_id)===old))$('#pj-room').value=old;}
  async function init(){
    const today=localNow().slice(0,10);$('#pj-end').value=today;$('#pj-start').value=today.slice(0,8)+'01';
    opts=await api('/options');refreshRooms();setupTools();await load();
    const visit=new URLSearchParams(location.search).get('kunjungan_id');if(visit&&page==='penerimaan'&&can(page))await receiving(false,visit);
  }
  init().catch(e=>message(e.message));
})();
