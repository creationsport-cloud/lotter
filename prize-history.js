(() => {
const admin=location.pathname.endsWith('/admin.html');
const host=admin?document.getElementById('adminApp'):document.querySelector('main')||document.body;
const panel=document.createElement('section');panel.id='prize-history';panel.style.cssText='margin:24px auto;padding:24px;border:1px solid #34445f;border-radius:16px;background:#121a2d;color:#f3f6ff;max-width:1400px';
panel.innerHTML='<h2>ยอดเงินรางวัลและประวัติการถูกรางวัล</h2><p>เครดิตรางวัลที่จ่ายเข้าบัญชีแล้ว</p><strong style="font-size:28px;color:#f6c75e" data-total>กำลังโหลด…</strong><p data-count></p><button type="button" data-refresh>รีเฟรชรางวัล</button><p role="status" data-message></p><div style="overflow:auto"><table style="width:100%;white-space:nowrap"><thead><tr>'+ (admin?'<th>สมาชิก</th>':'') +'<th>วันที่ได้รับรางวัล</th><th>หวย / งวด</th><th>เลข / ประเภท</th><th>ยอดแทง</th><th>เงินรางวัล</th><th>สถานะ</th></tr></thead><tbody></tbody></table></div><div style="display:flex;gap:16px;margin-top:16px"><button type="button" data-prev>ก่อนหน้า</button><span data-page></span><button type="button" data-next>ถัดไป</button></div>';
host.appendChild(panel);
let offset=0,busy=false;
const el=s=>panel.querySelector(s),money=n=>'฿ '+Number(n||0).toLocaleString('th-TH',{minimumFractionDigits:2,maximumFractionDigits:2});
async function load(){
if(busy)return;let session;try{session=JSON.parse(sessionStorage.getItem('lekdee-session')||'null')}catch{}if(!session?.access_token)return;
busy=true;el('[data-message]').textContent='';
try{
const response=await fetch('https://dzbjqmclvgkmrzxkotib.supabase.co/rest/v1/rpc/prize_history',{method:'POST',headers:{apikey:'sb_publishable_FwRB3uceWwMrsDvirFz5yg_wAUW99xO',Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:JSON.stringify({p_admin:admin,p_offset:offset})});
const data=await response.json();if(!response.ok)throw new Error(data.message||'โหลดประวัติรางวัลไม่สำเร็จ');
el('[data-total]').textContent=money(data.total);el('[data-count]').textContent='ถูกรางวัลทั้งหมด '+data.count+' รายการ';
el('tbody').replaceChildren();
for(const win of data.rows){const tr=document.createElement('tr');const values=[...(admin?[win.username||'สมาชิกที่ลบบัญชี']:[]),new Date(win.reviewed_at||win.created_at).toLocaleString('th-TH'),[win.market,win.draw_name,win.draw_date].filter(Boolean).join(' · '),[win.number,win.bet_type].filter(Boolean).join(' · '),money(win.amount),money(win.payout_amount),'เข้าบัญชีแล้ว'];for(const value of values){const td=document.createElement('td');td.style.padding='12px 8px';td.textContent=value;tr.appendChild(td)}el('tbody').appendChild(tr)}
if(!data.rows.length)el('[data-message]').textContent='ยังไม่มีประวัติการถูกรางวัล';
el('[data-prev]').disabled=offset===0;el('[data-next]').disabled=offset+50>=data.count;el('[data-page]').textContent='หน้า '+(offset/50+1);
}catch(error){el('[data-message]').textContent=error.message}finally{busy=false}
}
el('[data-refresh]').onclick=()=>load();el('[data-prev]').onclick=()=>{offset=Math.max(0,offset-50);load()};el('[data-next]').onclick=()=>{offset+=50;load()};load();setInterval(()=>{if(!document.hidden)load()},30000);
})();