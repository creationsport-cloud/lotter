(() => {
const BASE='https://dzbjqmclvgkmrzxkotib.supabase.co/rest/v1/site_announcements';
const KEY='sb_publishable_FwRB3uceWwMrsDvirFz5yg_wAUW99xO';
const app=document.getElementById('adminApp');if(!app)return;
const section=document.createElement('section');section.className='card';section.id='announcementAdmin';
section.innerHTML='<div class="card-head"><div><h2>ประกาศข้อความวิ่ง</h2><div class="foot">ข้อความนี้จะแสดงด้านบนหน้าสมาชิก</div></div><span class="tag" id="announcementState">ปิดอยู่</span></div><form id="announcementForm"><label class="field">ข้อความประกาศ<textarea id="announcementMessage" class="input" rows="3" maxlength="500" placeholder="พิมพ์ข้อความที่ต้องการประกาศ"></textarea></label><div style="display:flex;align-items:center;gap:10px;margin-top:12px"><input id="announcementEnabled" type="checkbox"><label for="announcementEnabled">เปิดแสดงประกาศ</label></div><div style="display:flex;gap:10px;align-items:center;margin-top:14px"><button class="primary" id="announcementSave" type="submit">บันทึกประกาศ</button><span class="foot" id="announcementNotice" role="status"></span></div></form>';
document.getElementById('overview')?.after(section);
const message=document.getElementById('announcementMessage'),enabled=document.getElementById('announcementEnabled'),notice=document.getElementById('announcementNotice'),state=document.getElementById('announcementState'),save=document.getElementById('announcementSave');
function session(){try{return JSON.parse(sessionStorage.getItem('lekdee-session')||'null')}catch{return null}}
function headers(extra={}){const s=session();return{apikey:KEY,Authorization:'Bearer '+(s?.access_token||''),...extra}}
function syncState(){state.textContent=enabled.checked?'กำลังแสดง':'ปิดอยู่';state.className='tag '+(enabled.checked?'open':'closed')}
async function load(){
  const response=await fetch(BASE+'?select=message,enabled&id=eq.1&limit=1',{headers:headers()});if(!response.ok)return;
  const item=(await response.json())[0];message.value=item?.message||'';enabled.checked=Boolean(item?.enabled);syncState();
}
enabled.addEventListener('change',syncState);
document.getElementById('announcementForm').addEventListener('submit',async event=>{
  event.preventDefault();const text=message.value.trim();notice.textContent='';
  if(enabled.checked&&!text){notice.textContent='กรุณาใส่ข้อความก่อนเปิดประกาศ';return}
  save.disabled=true;
  try{
    const response=await fetch(BASE+'?on_conflict=id',{method:'POST',headers:headers({'Content-Type':'application/json',Prefer:'resolution=merge-duplicates,return=minimal'}),body:JSON.stringify({id:1,message:text,enabled:enabled.checked,updated_at:new Date().toISOString(),updated_by:session()?.user?.id})});
    if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(data.message||'บันทึกประกาศไม่สำเร็จ')}
    notice.textContent='บันทึกประกาศแล้ว';syncState();
  }catch(error){notice.textContent=error.message}finally{save.disabled=false}
});
load().catch(()=>{notice.textContent='โหลดประกาศไม่สำเร็จ'});
})();