(async()=>{
if(!document.querySelector('link[href="kanit-font.css"]')){const font=document.createElement('link');font.rel='stylesheet';font.href='kanit-font.css';document.head.appendChild(font)}
const type=document.body.dataset.type,deposit=type==='deposit',title=deposit?'เติมเครดิต':'ถอนเครดิต';
let session;try{session=JSON.parse(sessionStorage.getItem('lekdee-session')||'null')}catch{}
if(!session?.access_token){location.replace('auth.html');return}
const base='https://dzbjqmclvgkmrzxkotib.supabase.co',headers={apikey:'sb_publishable_FwRB3uceWwMrsDvirFz5yg_wAUW99xO',Authorization:'Bearer '+session.access_token},el=id=>document.getElementById(id),money=n=>'฿ '+Number(n).toLocaleString('th-TH',{minimumFractionDigits:2});
const auth=await fetch(base+'/auth/v1/user',{headers});if(!auth.ok){location.replace('auth.html');return}const user=await auth.json();
el('title').textContent=title;document.title=title+' — เลขดี';el('submit').textContent='ส่งคำขอ'+title;el('depositFields').hidden=!deposit;
const slipTypes = {'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp'};
const maxSlipSize = 5 * 1024 * 1024;
if(deposit){
  const quickAmounts=document.createElement('div');quickAmounts.className='quick-amounts';quickAmounts.setAttribute('aria-label','เลือกจำนวนเครดิต');
  for(const value of [100,300,500,1000,3000]){const button=document.createElement('button');button.type='button';button.textContent=Number(value).toLocaleString('th-TH');button.addEventListener('click',()=>{el('amount').value=value;quickAmounts.querySelectorAll('button').forEach(item=>item.classList.toggle('active',item===button));el('amount').focus()});quickAmounts.appendChild(button)}
  el('amount').insertAdjacentElement('afterend',quickAmounts);

  const slip = el('slip');
  const preview = document.createElement('img');
  preview.alt = 'ตัวอย่างสลิปที่แนบ';
  preview.hidden = true;
  Object.assign(preview.style, {
    display: 'block',
    maxWidth: 'min(420px, 100%)',
    maxHeight: '640px',
    margin: '8px 0',
    borderRadius: '8px',
  });
  slip.after(preview);

  let previewUrl;
  const clearPreview = () => {
    preview.hidden = true;
    preview.removeAttribute('src');
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = undefined;
  };
  preview.addEventListener('load', () => { preview.hidden = false; });
  preview.addEventListener('error', clearPreview);
  slip.addEventListener('change', () => {
    clearPreview();
    const file = slip.files[0];
    if (!file || !slipTypes[file.type] || file.size > maxSlipSize) return;
    previewUrl = URL.createObjectURL(file);
    preview.src = previewUrl;
  });
  el('form').addEventListener('reset', clearPreview);
}
async function loadBankSettings(){if(!deposit)return;const response=await fetch(base+'/rest/v1/deposit_bank_settings?select=bank_name,account_name,account_number&id=eq.1&enabled=eq.true',{headers});if(!response.ok)throw new Error('โหลดบัญชีรับโอนไม่สำเร็จ');const settings=(await response.json())[0];if(!settings)return;el('depositBankName').textContent=settings.bank_name;el('depositAccountName').textContent=settings.account_name;el('depositAccountNumber').textContent=settings.account_number;el('bankSection').hidden=false;el('copyAccountButton').onclick=async()=>{try{await navigator.clipboard.writeText(settings.account_number);el('copyStatus').textContent='คัดลอกเลขบัญชีแล้ว'}catch{el('copyStatus').textContent='คัดลอกไม่สำเร็จ กรุณาเลือกเลขบัญชีด้านบน'}}}
let balance=0,busy=false;
async function load(){const [p,r]=await Promise.all([fetch(base+'/rest/v1/profiles?select=demo_balance&id=eq.'+user.id,{headers}),fetch(base+'/rest/v1/demo_credit_requests?select=amount,status,created_at&request_type=eq.'+type+'&order=created_at.desc&limit=50',{headers})]);if(!p.ok||!r.ok)throw new Error('โหลดข้อมูลไม่สำเร็จ');balance=Number((await p.json())[0]?.demo_balance||0);el('balance').textContent=money(balance);const rows=await r.json();el('history').replaceChildren();for(const item of rows){const row=document.createElement('tr');for(const value of [new Date(item.created_at).toLocaleString('th-TH'),money(item.amount),({pending:'รอแอดมินอนุมัติ',approved:'อนุมัติแล้ว',rejected:'ปฏิเสธ'})[item.status]||item.status]){const td=document.createElement('td');td.textContent=value;row.appendChild(td)}el('history').appendChild(row)}el('empty').hidden=rows.length>0}
el('form').onsubmit=async event=>{event.preventDefault();if(busy)return;el('message').textContent='';const amount=Number(el('amount').value);if(!Number.isFinite(amount)||amount<100||amount>100000){el('message').textContent='ระบุจำนวน 100–100,000 เครดิต';return}if(!deposit&&amount>balance){el('message').textContent='เครดิตคงเหลือไม่เพียงพอ';return}
busy=true;el('submit').disabled=true;
try{const payload={user_id:user.id,request_type:type,amount,status:'pending'};
if(deposit){const file=el('slip').files[0],time=el('time').value,ext=slipTypes[file?.type];if(!time||!file)throw new Error('กรุณาระบุเวลาโอนและแนบสลิป');if(!ext||file.size>maxSlipSize)throw new Error('ใช้รูป JPG, PNG หรือ WebP ขนาดไม่เกิน 5 MB');const path=user.id+'/'+crypto.randomUUID()+'.'+ext;const upload=await fetch(base+'/storage/v1/object/deposit-proofs/'+path,{method:'POST',headers:{...headers,'Content-Type':file.type,'x-upsert':'false'},body:file});if(!upload.ok)throw new Error('อัปโหลดสลิปไม่สำเร็จ กรุณาลองอีกครั้ง');payload.proof_path=path;payload.transfer_time=new Date(time).toISOString()}
const response=await fetch(base+'/rest/v1/demo_credit_requests',{method:'POST',headers:{...headers,'Content-Type':'application/json',Prefer:'return=minimal'},body:JSON.stringify(payload)});if(!response.ok){const data=await response.json();throw new Error(data.message||'ส่งคำขอไม่สำเร็จ')}
el('message').textContent='ส่งคำขอสำเร็จ รอแอดมินอนุมัติ';el('form').reset();await load();
}catch(error){el('message').textContent=error.message}finally{busy=false;el('submit').disabled=false}};
el('refresh').onclick=()=>load().catch(e=>el('message').textContent=e.message);await Promise.all([load(),loadBankSettings()]).catch(e=>el('message').textContent=e.message);
})();

