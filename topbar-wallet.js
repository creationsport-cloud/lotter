(() => {
  const topbar = document.querySelector('.topbar');
  const actions = document.querySelector('.topbar .actions');
  const source = document.getElementById('sideBalance');
  if (!topbar || !source) return;

  const style = document.createElement('style');
  style.textContent = `
    .sidebar .side-card { display: none !important; }
    .topbar-wallet {
      margin-left: auto;
      display: flex;
      align-items: center;
      gap: 8px;
      white-space: nowrap;
    }
    .topbar-wallet-balance,
    .topbar-wallet a {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      min-height: 40px;
      padding: 6px 10px;
      font-weight: 700;
    }
    .topbar-wallet-balance {
      color: #ffdc8a;
      background: #332614;
      border: 1px solid #956b2c;
      border-radius: 999px;
    }
    .topbar-wallet a {
      position: relative;
      color: #fff;
      background: var(--wallet-button-bg);
      border: 1px solid var(--wallet-button-border);
      border-radius: 8px;
      text-decoration: none;
    }
    .topbar-wallet a:hover { background: var(--wallet-button-hover); }
    .topbar-wallet a:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
    .topbar-wallet .bet {
      --wallet-button-bg: #204f9e;
      --wallet-button-border: #5a8ee6;
      --wallet-button-hover: #2863bb;
    }
    .topbar-wallet .deposit {
      --wallet-button-bg: #146245;
      --wallet-button-border: #4aa984;
      --wallet-button-hover: #197554;
    }
    .topbar-wallet .withdraw {
      --wallet-button-bg: #963343;
      --wallet-button-border: #da6c7b;
      --wallet-button-hover: #ac3d50;
    }
    .topbar-wallet svg { width: 17px; height: 17px; flex: none; }
    @media (max-width: 1150px) and (min-width: 1021px), (max-width: 420px) {
      .topbar-wallet a { min-width: 40px; }
      .topbar-wallet-label {
        position: absolute;
        width: 1px;
        height: 1px;
        clip-path: inset(50%);
        overflow: hidden;
      }
    }
    @media (max-width: 1020px) {
      .topbar { height: auto; min-height: 62px; flex-wrap: wrap; }
      .topbar-wallet {
        width: 100%;
        order: 3;
        flex-wrap: wrap;
        justify-content: flex-end;
        padding: 6px 0;
        font-size: 13px;
      }
    }
  `;
  document.head.appendChild(style);

  const wallet = document.createElement('nav');
  wallet.className = 'topbar-wallet';
  wallet.setAttribute('aria-label', 'เมนูเครดิต');
  wallet.innerHTML = `
    <span class="topbar-wallet-balance">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M20 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h15a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6"/>
        <path d="M22 12h-5a2 2 0 0 0 0 4h5"/>
      </svg>
      <span class="topbar-wallet-amount"></span>
    </span>
    <a class="bet" href="bet.html">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4zM14 9v1m0 4v1"/>
      </svg>
      <span class="topbar-wallet-label">แทงหวย</span>
    </a>
    <a class="deposit" href="deposit.html">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9"/><path d="M8 12h8m-4-4v8"/>
      </svg>
      <span class="topbar-wallet-label">เติมเครดิต</span>
    </a>
    <a class="withdraw" href="withdraw.html">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>
      </svg>
      <span class="topbar-wallet-label">ถอนเครดิต</span>
    </a>
  `;
  topbar.insertBefore(wallet, actions);

  const target = wallet.querySelector('.topbar-wallet-amount');
  const sync = () => {
    target.textContent = 'เครดิต ' + source.textContent;
  };
  sync();
  new MutationObserver(sync).observe(source, { childList: true, characterData: true, subtree: true });
})();
