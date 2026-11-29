(() => {
const topbar=document.querySelector('.topbar'),actions=document.querySelector('.topbar .actions'),source=document.getElementById('sideBalance');
if(!topbar||!source)return;
const style=document.createElement('style');
style.textContent='.sidebar .side-card{display:none!important}.topbar-wallet{margin-left:auto;display:flex;align-items:center;gap:8px;white-space:nowrap}.topbar-wallet-balance{padding:6px 11px;border:1px solid var(--line);border-radius:999px;color:var(--gold);font-weight:700}.topbar-wallet a{display:inline-flex;align-items:center;justify-content:center;padding:7px 10px;border-radius:8px;text-decoration:none;background:#1b2942;color:#dce5f5;border:1px solid #34445f}.topbar-wallet a:hover{border-color:var(--gold);color:#fff}@media(max-width:1150px){.topbar-wallet a{font-size:0;padding:8px}.topbar-wallet a:before{font-size:15px}.topbar-wallet a.bet:before{content:"⌨"}.topbar-wallet a.deposit:before{content:"＋"}.topbar-wallet a.withdraw:before{content:"−"}}@media(max-width:760px){.topbar-wallet{width:100%;order:3;justify-content:flex-end;padding:6px 0}.topbar{height:auto;min-height:62px;flex-wrap:wrap}.topbar-wallet-balance{font-size:13px}}';
document.head.appendChild(style);
const wallet=document.createElement('div');wallet.className='topbar-wallet';wallet.setAttribute('aria-label','เมนูเครดิต');
wallet.innerHTML='<span class="topbar-wallet-balance"></span><a class="bet" href="bet.html">แทงหวย</a><a class="deposit" href="deposit.html">เติมเครดิต</a><a class="withdraw" href="withdraw.html">ถอนเครดิต</a>';
topbar.insertBefore(wallet,actions||null);
const target=wallet.querySelector('.topbar-wallet-balance'),sync=()=>{target.textContent='เครดิต '+source.textContent};
sync();new MutationObserver(sync).observe(source,{childList:true,characterData:true,subtree:true});
})();