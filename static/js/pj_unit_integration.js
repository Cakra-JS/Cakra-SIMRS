/* Context links and post-commit handover notifications on RD/RI patient lists. */
(() => {
  const target=document.querySelector('[data-pj-source]');if(!target)return;
  let allowed=false;
  const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const decorate=()=>{
    if(!allowed)return;
    document.querySelectorAll('[data-pj-kunjungan],button[data-kunjunganid]').forEach(b=>{
      const cell=b.closest('td');if(!cell||cell.querySelector('.pj-unit-link'))return;
      const a=document.createElement('a');a.className='pj-unit-link';a.textContent='Terima jenazah';
      a.href='/pemulasaraan_jenazah/penerimaan?kunjungan_id='+encodeURIComponent(b.dataset.pjKunjungan||b.dataset.kunjunganid);
      a.style.cssText='display:inline-block;margin:4px;padding:6px;color:#155e70;font-size:12px';cell.append(a);
    });
  };
  fetch('/api/pemulasaraan_jenazah/options').then(r=>r.ok?r.json():null).then(o=>{allowed=Boolean(o?.permissions?.penerimaan?.can_add);decorate();}).catch(()=>{});
  new MutationObserver(decorate).observe(document.body,{childList:true,subtree:true});
  async function notifications(){
    try{const r=await fetch('/api/pemulasaraan_jenazah/notifications');if(!r.ok)return;const rows=await r.json();
      target.innerHTML=rows.length?'<details style="padding:12px;background:#edf5f8;border-radius:8px"><summary>Informasi pengambilan jenazah ('+rows.length+')</summary>'+rows.map(n=>'<p>'+escape(n.pesan)+' · '+escape(n.created_at)+'</p>').join('')+'</details>':'';
    }catch{/* The patient list remains available if notification delivery is delayed. */}
  }
  notifications();setInterval(notifications,60000);
})();
