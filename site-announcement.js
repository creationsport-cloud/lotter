(() => {
const API='https://dzbjqmclvgkmrzxkotib.supabase.co/rest/v1/site_announcements?select=message,enabled&id=eq.1&limit=1';
const KEY='sb_publishable_FwRB3uceWwMrsDvirFz5yg_wAUW99xO';
async function loadAnnouncement(){
  try{
    const response=await fetch(API,{headers:{apikey:KEY}});
    if(!response.ok)return;
    const item=(await response.json())[0];
    let banner=document.getElementById('siteAnnouncement');
    if(!item?.enabled||!String(item.message||'').trim()){banner?.remove();return}
    if(!banner){
      const style=document.createElement('style');
      style.textContent='@keyframes announcement-run{from{transform:translateX(0)}to{transform:translateX(-50%)}}#siteAnnouncement{height:48px;display:flex;align-items:center;overflow:hidden;background:#18233a;border-bottom:1px solid #34445f;color:#ffe28e;position:relative}#siteAnnouncement:before{content:"ประกาศ";position:absolute;left:0;z-index:2;height:100%;display:grid;place-items:center;padding:0 18px;background:#e8ad3d;color:#172032;font-weight:700}#siteAnnouncement .announcement-window{overflow:hidden;width:100%;margin-left:82px;white-space:nowrap}#siteAnnouncement .announcement-track{display:inline-flex;min-width:200%;width:max-content;animation:announcement-run 24s linear infinite}#siteAnnouncement .announcement-copy{display:inline-block;min-width:50%;padding:0 70px;font-weight:600}@media(max-width:700px){#siteAnnouncement{height:44px}#siteAnnouncement:before{padding:0 11px}#siteAnnouncement .announcement-window{margin-left:68px}#siteAnnouncement .announcement-copy{padding:0 35px}}@media(prefers-reduced-motion:reduce){#siteAnnouncement .announcement-track{animation-duration:60s}}';
      document.head.appendChild(style);
      banner=document.createElement('div');banner.id='siteAnnouncement';banner.setAttribute('role','status');banner.setAttribute('aria-label','ประกาศจากผู้ดูแล');
      banner.innerHTML='<div class="announcement-window"><div class="announcement-track"><span class="announcement-copy"></span><span class="announcement-copy" aria-hidden="true"></span></div></div>';
      const header=document.querySelector('.topbar');header?.after(banner);
    }
    banner.querySelectorAll('.announcement-copy').forEach(node=>node.textContent=item.message.trim());
  }catch{}
}
loadAnnouncement();setInterval(loadAnnouncement,60000);
})();