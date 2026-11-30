(() => {
  const adminHost = document.getElementById('adminPrizeHistory');
  const admin = Boolean(adminHost);
  const host = adminHost || document.getElementById('memberPrizeHistory');
  if (!host) return;
  const gate = document.getElementById('prizeGate');
  const gateText = document.getElementById('prizeGateText');
  const endpoint = 'https://dzbjqmclvgkmrzxkotib.supabase.co/rest/v1/rpc/prize_history';
  const publicKey = 'sb_publishable_FwRB3uceWwMrsDvirFz5yg_wAUW99xO';
  const pageSize = 50;
  const money = value => '฿ ' + Number(value || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const panel = document.createElement('section');
  panel.id = 'prize-history';
  panel.className = 'panel prize-panel';
  panel.setAttribute('aria-labelledby', 'prizeHistoryTitle');
  panel.innerHTML = `
    <h1 id="prizeHistoryTitle">ยอดเงินรางวัลและประวัติการถูกรางวัล</h1>
    <p>เครดิตรางวัลที่จ่ายเข้าบัญชีแล้ว</p>
    <strong style="font-size:28px;color:#f6c75e" data-total>กำลังโหลด…</strong>
    <p data-count></p>
    <button type="button" class="control" data-refresh>↻ รีเฟรชรางวัล</button>
    <p role="status" class="prize-message" data-message></p>
    <div style="overflow:auto" role="region" aria-label="ตารางประวัติการถูกรางวัล" tabindex="0">
      <table style="width:100%;white-space:nowrap">
        <thead><tr>
          ${admin ? '<th scope="col">สมาชิก</th>' : ''}
          <th scope="col">วันที่ได้รับรางวัล</th><th scope="col">หวย / งวด</th>
          <th scope="col">เลข / ประเภท</th><th scope="col">ยอดแทง</th>
          <th scope="col">เงินรางวัล</th><th scope="col">สถานะ</th>
        </tr></thead>
        <tbody></tbody>
      </table>
    </div>
    <div style="display:flex;align-items:center;flex-wrap:wrap;gap:16px;margin-top:16px">
      <button type="button" class="control" data-prev disabled>ก่อนหน้า</button>
      <span data-page aria-live="polite"></span>
      <button type="button" class="control" data-next disabled>ถัดไป</button>
    </div>
  `;
  host.appendChild(panel);

  const find = selector => panel.querySelector(selector);
  const totalEl = find('[data-total]');
  const countEl = find('[data-count]');
  const messageEl = find('[data-message]');
  const pageEl = find('[data-page]');
  const refresh = find('[data-refresh]');
  const previous = find('[data-prev]');
  const next = find('[data-next]');
  const tbody = find('tbody');
  let offset = 0;
  let count = 0;
  let busy = false;

  function showGate(message) {
    host.hidden = true;
    gate.hidden = false;
    gateText.textContent = message;
    totalEl.textContent = 'กำลังโหลด…';
    countEl.textContent = '';
    pageEl.textContent = '';
    tbody.replaceChildren();
    offset = 0;
    count = 0;
  }

  function render(data) {
    const fragment = document.createDocumentFragment();
    for (const win of data.rows) {
      const row = document.createElement('tr');
      const values = [
        ...(admin ? [win.username || 'สมาชิกที่ลบบัญชี'] : []),
        new Date(win.reviewed_at || win.created_at).toLocaleString('th-TH'),
        [win.market, win.draw_name, win.draw_date].filter(Boolean).join(' · '),
        [win.number, win.bet_type].filter(Boolean).join(' · '),
        money(win.amount),
        money(win.payout_amount),
        'เข้าบัญชีแล้ว',
      ];
      for (const value of values) {
        const cell = row.insertCell();
        cell.style.padding = '12px 8px';
        cell.textContent = value;
      }
      fragment.append(row);
    }
    tbody.replaceChildren(fragment);
    totalEl.textContent = money(data.total);
    countEl.textContent = 'ถูกรางวัลทั้งหมด ' + count + ' รายการ';
    pageEl.textContent = 'หน้า ' + (offset / pageSize + 1);
    if (!data.rows.length) messageEl.textContent = 'ยังไม่มีประวัติการถูกรางวัล';
  }

  async function load(requestedOffset = offset) {
    if (busy) return;
    let session;
    try { session = JSON.parse(sessionStorage.getItem('lekdee-session') || 'null'); } catch {}
    if (!session?.access_token) {
      showGate(admin ? 'กรุณาเข้าสู่ระบบด้วยบัญชีที่ได้รับสิทธิ์ผู้ดูแล' : 'กรุณาเข้าสู่ระบบเพื่อดูประวัติรางวัลของคุณ');
      return;
    }
    busy = true;
    refresh.disabled = previous.disabled = next.disabled = true;
    messageEl.textContent = '';
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { apikey: publicKey, Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_admin: admin, p_offset: requestedOffset }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const error = data.message || 'โหลดประวัติรางวัลไม่สำเร็จ';
        if (response.status === 401 || response.status === 403 ||
          error === 'ไม่มีสิทธิ์ผู้ดูแล' || error === 'กรุณาเข้าสู่ระบบ') {
          showGate(error);
          return;
        }
        throw new Error(error);
      }
      offset = requestedOffset;
      count = data.count;
      render(data);
      gate.hidden = true;
      host.hidden = false;
    } catch (error) {
      if (host.hidden) showGate(error.message);
      else messageEl.textContent = error.message;
    } finally {
      busy = false;
      refresh.disabled = false;
      previous.disabled = offset === 0;
      next.disabled = offset + pageSize >= count;
    }
  }

  refresh.addEventListener('click', () => load());
  previous.addEventListener('click', () => load(Math.max(0, offset - pageSize)));
  next.addEventListener('click', () => load(offset + pageSize));
  load();
  setInterval(() => { if (!document.hidden) load(); }, 30000);
})();
