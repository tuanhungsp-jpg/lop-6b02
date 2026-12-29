/* App theo dõi chấm IMEI — giao diện */
(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const app = $('#app');
  const cfg = window.IMEI_CONFIG || {};
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  };

  /* ---------- ngày tháng ---------- */
  const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const fmtDate = s => { const [y, m, d] = s.split('-'); return `${d}/${m}/${y}`; };
  const wd = s => WD[new Date(s + 'T00:00:00').getDay()];
  const dayDiff = s => Math.round((new Date(s + 'T00:00:00') - new Date(Api.today() + 'T00:00:00')) / 864e5);
  const rel = s => { const d = dayDiff(s); return d === 0 ? 'Hôm nay' : d === -1 ? 'Hôm qua' : d === 1 ? 'Ngày mai' : d < 0 ? `Quá hạn ${-d} ngày` : `${d} ngày nữa`; };
  const status = t => t.done ? 'done' : (d => d < 0 ? 'late' : d === 0 ? 'today' : 'next')(dayDiff(t.date));
  const STATUS_TXT = { late: 'Quá hạn', today: 'Hôm nay', next: 'Sắp tới', done: 'Đã chấm' };
  const fmtTime = iso => { if (!iso) return ''; const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`; };
  const monthStart = () => Api.today().slice(0, 8) + '01';
  const monthEnd = () => { const d = new Date(Api.today() + 'T00:00:00'); return Api.ymd(new Date(d.getFullYear(), d.getMonth() + 1, 0)); };
  function counts(list) { const c = { late: 0, today: 0, next: 0, done: 0, total: list.length }; for (const t of list) c[status(t)]++; return c; }
  const grp = t => t.shop || t.channel || '(Chưa ghi shop)';
  /* Hạn chấm theo ngày active: chấm trong DL ngày kể từ ngày tiếp theo → hạn = active + DL */
  const DL = +cfg.deadlineDays || 6;
  /* Giới hạn: 1 sale không chấm quá MAXCH máy của cùng 1 kênh trong cùng 1 ngày */
  const MAXCH = +cfg.maxPerChannel || 4;
  const chKey = t => String(t.channel || t.shop || '').trim().toLowerCase();
  const chLabel = t => t.channel || t.shop || '(chưa ghi kênh)';
  // Bỏ qua nhóm đã chấm xong hết (không cần rời ngày nữa)
  function overloads(list) {
    const m = new Map();
    for (const t of list) { const k = t.sale + '|' + chKey(t) + '|' + t.date; if (!m.has(k)) m.set(k, []); m.get(k).push(t); }
    return [...m.values()].filter(r => r.length > MAXCH && r.some(t => !t.done)).map(rows => ({ sale: rows[0].sale, ck: chKey(rows[0]), ch: chLabel(rows[0]), date: rows[0].date, rows }))
      .sort((a, b) => a.date.localeCompare(b.date) || a.sale.localeCompare(b.sale) || a.ck.localeCompare(b.ck));
  }
  const overLine = g => `👤 <b>${esc(userName(g.sale))}</b> · ${esc(g.ch)} · ${fmtDate(g.date)}: <b>${g.rows.length} máy</b> <span style="color:var(--danger)">(dư ${g.rows.length - MAXCH})</span>`;
  // Xem trước khi giao: gộp với IMEI đang có (tháng đang xem) để báo trước nhóm sẽ bị quá tải
  function overloadNote(out) {
    const imeis = new Set(out.map(r => r.imei));
    const all = (S.all || []).filter(t => !imeis.has(t.imei)).concat(out.map((r, i) => Object.assign({}, r, { id: -1 - i })));
    const ov = overloads(all).filter(g => g.rows.some(t => t.id < 0));
    return ov.length ? `<div class="alert bad"><span>🚦</span><div><b>${ov.length} nhóm sẽ vượt ${MAXCH} máy/kênh/ngày</b> (1 sale chấm quá ${MAXCH} máy cùng kênh trong 1 ngày):
      <div class="small" style="margin-top:4px">${ov.map(overLine).join('<br>')}</div>
      <div class="small muted" style="margin-top:4px">Nên sửa ngày chấm trước khi giao. Nếu vẫn giao, sau đó vào <b>Danh sách IMEI</b> bấm <b>📅 Rời ngày</b>.</div></div></div>` : '';
  }
  function dlInfo(t) {
    if (!t.active_date || t.done) return null;
    const d = Api.addDays(t.active_date, DL), n = dayDiff(d);
    return { d, n, soon: n <= 2, cls: n <= 1 ? 'late' : n <= 2 ? 'today' : 'next',
      txt: n < 0 ? `Quá hạn chấm ${-n} ngày` : n === 0 ? 'Hôm nay là hạn chót' : `Còn ${n} ngày (hạn ${fmtDate(d).slice(0, 5)})` };
  }
  const dlPill = t => { const d = dlInfo(t); return d ? `<span class="pill ${d.cls}">⏰ ${esc(d.txt)}</span>` : ''; };
  const soonCount = list => list.filter(t => { const d = dlInfo(t); return d && d.soon; }).length;
  const pct = (a, b) => b ? Math.round(a * 100 / b) : 0;
  const progHtml = (a, b) => `<div class="bar"><div class="prog"><i style="width:${pct(a, b)}%"></i></div><span class="small muted">${pct(a, b)}%</span></div>`;

  /* ---------- toast / modal ---------- */
  function toast(msg, o = {}) {
    const el = document.createElement('div');
    el.className = 't' + (o.error ? ' error' : '');
    el.innerHTML = `<span>${esc(msg)}</span>`;
    if (o.action) { const b = document.createElement('button'); b.textContent = o.action; b.onclick = () => { el.remove(); o.onAction(); }; el.appendChild(b); }
    $('#toast').appendChild(el);
    while ($('#toast').children.length > 2) $('#toast').firstElementChild.remove();
    setTimeout(() => el.remove(), o.ms || (o.action ? 5000 : 3000));
  }
  const fail = e => toast(e && e.message ? e.message : String(e), { error: true, ms: 5000 });
  /* Nút "📋 Copy ảnh" trên mỗi bảng: chụp cả bảng (kể cả phần phải cuộn) → chép ảnh vào bộ nhớ tạm để dán vào Zalo */
  let h2cP = null;
  const loadH2C = () => h2cP || (h2cP = new Promise((ok, no) => {
    if (window.html2canvas) return ok(window.html2canvas);
    const sc = document.createElement('script'); sc.src = 'vendor/html2canvas.min.js';
    sc.onload = () => ok(window.html2canvas); sc.onerror = () => { h2cP = null; no(new Error('Không tải được công cụ chụp ảnh')); };
    document.head.appendChild(sc);
  }));
  async function shotCard(card, btn) {
    const old = btn.textContent; btn.disabled = true; btn.textContent = 'Đang chụp…';
    try {
      const h2c = await loadH2C();
      const id = 'shot' + Date.now(); card.dataset.shot = id;
      const bg = getComputedStyle(card).backgroundColor || '#fff';
      const make = async () => {
        const cv = await h2c(card, { scale: 2, backgroundColor: bg, logging: false, windowWidth: Math.max(document.documentElement.clientWidth, card.scrollWidth + 80, ...[...card.querySelectorAll('table')].map(t => t.scrollWidth + 80)),
          onclone: doc => {
            const c = doc.querySelector(`[data-shot="${id}"]`); if (!c) return;
            c.style.width = 'max-content'; c.style.maxWidth = 'none'; c.style.margin = '0';
            c.querySelectorAll('.tbl-wrap').forEach(w => { w.style.overflow = 'visible'; w.style.maxHeight = 'none'; });
            c.querySelectorAll('.shotbtn, input[type=file]').forEach(x => x.remove());
          } });
        return new Promise(ok => cv.toBlob(ok, 'image/png'));
      };
      let done = false;
      if (navigator.clipboard && window.ClipboardItem) {
        try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': make() })]); done = true; } catch (e) { /* trình duyệt không cho chép ảnh → hiện ảnh để bấm giữ */ }
      }
      if (done) toast('📋 Đã copy ảnh bảng — mở Zalo và dán (giữ ô chat → Dán / Ctrl+V)', { ms: 5000 });
      else {
        const url = URL.createObjectURL(await make());
        modal(`<h3>Ảnh bảng</h3><p class="muted small">Máy này không cho copy tự động: <b>bấm giữ vào ảnh → Sao chép ảnh</b> (máy tính: chuột phải → Sao chép hình ảnh).</p><div style="max-height:65vh;overflow:auto"><img src="${url}" style="max-width:100%;display:block"></div><div class="acts"><button class="btn" data-x>Đóng</button></div>`,
          (m, close) => { m.querySelector('[data-x]').onclick = () => { URL.revokeObjectURL(url); close(); }; });
      }
      delete card.dataset.shot;
    } catch (e) { fail(e); }
    btn.disabled = false; btn.textContent = old;
  }
  /* Bấm tiêu đề cột để sắp xếp (A→Z / lớn→bé), bấm lần nữa đảo chiều. Dòng tổng (.sl-tot) luôn ở cuối,
     dòng phụ (.sub-r, vd dòng IoT dưới dòng Phone) đi kèm dòng chính phía trên. Nhớ cách sắp theo tên bảng. */
  const tSort = {};
  function sortVal(td) {
    if (!td) return null;
    const t = td.textContent.replace(/\s+/g, ' ').trim();
    if (!t || t === '—' || t === '–' || t === '·') return null;
    const m = t.match(/^(-?[\d.]+(?:,\d+)?)\s*%?/);
    if (m && !/[A-Za-zÀ-ỹĐđ]/.test(t)) return +m[1].replace(/\./g, '').replace(',', '.');
    if (t === '✔') return -0.5;
    return t.toLocaleLowerCase('vi');
  }
  function sortTables(root) {
    if (!root) return;
    root.querySelectorAll('.card').forEach(card => {
      const h = card.querySelector('h3'); const key = h ? h.textContent.split(' · ')[0].trim() : '';
      card.querySelectorAll('table').forEach((tb, ti) => {
        const ths = [...tb.querySelectorAll('thead th')], body = tb.tBodies[0]; if (!ths.length || !body) return;
        const k = key + '#' + ti;
        const apply = () => {
          const st = tSort[k]; ths.forEach((th, i) => { th.dataset.arrow = st && st.i === i ? (st.d > 0 ? ' ▲' : ' ▼') : ''; th.querySelector('.sarr') && th.querySelector('.sarr').remove(); if (th.dataset.arrow) th.insertAdjacentHTML('beforeend', `<span class="sarr">${th.dataset.arrow}</span>`); });
          if (!st) return;
          const rows = [...body.rows], tot = rows.filter(r => r.classList.contains('sl-tot')), groups = [];
          for (const r of rows) { if (r.classList.contains('sl-tot')) continue; if (r.classList.contains('sub-r') && groups.length) groups[groups.length - 1].push(r); else groups.push([r]); }
          groups.sort((a, b) => {
            const x = sortVal(a[0].cells[st.i]), y = sortVal(b[0].cells[st.i]);
            if (x === null && y === null) return 0; if (x === null) return 1; if (y === null) return -1;
            return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'vi')) * st.d;
          });
          groups.flat().concat(tot).forEach(r => body.appendChild(r));
        };
        ths.forEach((th, i) => {
          th.style.cursor = 'pointer'; th.title = 'Bấm để sắp xếp';
          th.onclick = () => { const st = tSort[k]; const num = [...body.rows].some(r => typeof sortVal(r.cells[i]) === 'number');
            tSort[k] = st && st.i === i ? { i, d: -st.d } : { i, d: num ? -1 : 1 }; apply(); };
        });
        apply();
      });
    });
  }
  function shotBtns(root) {
    if (!root) return;
    root.querySelectorAll('.card').forEach(card => {
      const h = card.querySelector(':scope > h3, :scope > .sl-top > h3'); if (!h || !card.querySelector('table') || card.querySelector(':scope .shotbtn')) return;
      const b = document.createElement('button'); b.type = 'button'; b.className = 'btn shotbtn'; b.textContent = '📋 Copy ảnh';
      b.style.cssText = 'float:right;padding:4px 10px;font-size:13px;margin:-4px 0 4px 8px';
      b.onclick = e => { e.stopPropagation(); shotCard(card, b); };
      card.insertBefore(b, card.firstChild);
    });
  }
  function modal(html, onMount) {
    const bg = document.createElement('div');
    bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`;
    document.body.appendChild(bg);
    const close = () => bg.remove();
    bg.addEventListener('click', e => { if (e.target === bg) close(); });
    if (onMount) onMount(bg.firstElementChild, close);
    return close;
  }
  const confirmBox = (title, text, ok = 'Đồng ý', danger) => new Promise(res => {
    modal(`<h3>${esc(title)}</h3><p class="muted">${esc(text)}</p><div class="acts"><button class="btn" data-x>Huỷ</button><button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(ok)}</button></div>`,
      (m, close) => { m.querySelector('[data-x]').onclick = () => { close(); res(false); }; m.querySelector('[data-ok]').onclick = () => { close(); res(true); }; });
  });
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); }
    catch (e) { const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); } catch (x) {} t.remove(); }
    toast(text.length > 40 ? 'Đã sao chép — mở Zalo và dán (Ctrl+V) để gửi' : 'Đã sao chép ' + text);
  }

  /* ---------- trạng thái ---------- */
  const ICON_MWG = '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="20" fill="#FFD400"/><text x="20" y="24.5" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="12.5" fill="#111">MWG</text></svg>';
  const ICON_IMEI = '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="20" fill="#0a7d55"/><rect x="14" y="9" width="12" height="22" rx="2.5" fill="none" stroke="#fff" stroke-width="2.2"/><path d="M16.6 20.2l2.4 2.4 4.4-4.8" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const ICON_SL = '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="20" fill="#1d4ed8"/><rect x="11" y="21" width="4.5" height="9" rx="1.2" fill="#fff"/><rect x="17.75" y="15" width="4.5" height="15" rx="1.2" fill="#fff"/><rect x="24.5" y="10" width="4.5" height="20" rx="1.2" fill="#fff"/></svg>';
  // Tab đang tạm ẩn (đưa lại: xoá tên khỏi danh sách hidden)
  const HIDDEN_MODS = [];
  // Tab con của MWG đang tạm ẩn (đưa lại: xoá tên khỏi danh sách)
  const HIDDEN_MWG = [];
  const MODS = [['sl', ICON_SL, 'Số liệu'], ['mwg', ICON_MWG, 'MWG'], ['imei', ICON_IMEI, 'Chấm IMEI']].filter(([k]) => !HIDDEN_MODS.includes(k));
  const S = {
    user: null, tasks: [], view: 'todo', q: '', zalo: null, mod: MODS.some(([k]) => k === ls.get('app_mod')) ? ls.get('app_mod') : 'sl', mwgTab: 'thi-phan',
    tab: 'overview', f: { from: monthStart(), to: monthEnd(), sale: '', st: '', q: '' },
    all: [], users: [], showN: 200, sel: new Set(), imp: null,
  };

  /* ================= ĐĂNG NHẬP ================= */
  function renderLogin(msg) {
    app.innerHTML = `
      ${Api.online ? '' : '<div class="demo-bar">Chế độ DÙNG THỬ — thử với <b>admin / admin123</b> hoặc <b>sale01 / 123456</b></div>'}
      <div class="login"><div class="card">
        <div class="logo" style="margin-bottom:14px"><i>BL</i><span>OPPO BN-LS</span></div>
        <h1>Đăng nhập</h1><p class="muted small" style="margin-top:0">Chấm IMEI · Số liệu & PMH MWG</p>
        <form id="lf" autocomplete="on">
          <label class="f" for="lu">Tài khoản</label><input type="text" id="lu" autocomplete="username" autocapitalize="none" required>
          <label class="f" for="lp">Mật khẩu</label><input type="password" id="lp" autocomplete="current-password" required>
          <div class="err" id="le">${esc(msg || '')}</div>
          <button class="btn primary" style="width:100%;margin-top:6px" id="lb">Đăng nhập</button>
        </form>
      </div></div>`;
    $('#lf').onsubmit = async e => {
      e.preventDefault();
      const b = $('#lb'); b.disabled = true; b.textContent = 'Đang đăng nhập…'; $('#le').textContent = '';
      try { S.user = await Api.login($('#lu').value, $('#lp').value); ls.set('imei_last_user', S.user.username); enter(); }
      catch (err) { $('#le').textContent = err.message; b.disabled = false; b.textContent = 'Đăng nhập'; }
    };
    const last = ls.get('imei_last_user');
    if (last) { $('#lu').value = last; $('#lp').focus(); } else $('#lu').focus();
  }

  /* ================= KHUNG CHUNG ================= */
  function shell() {
    const isAdmin = S.user.role === 'admin';
    app.innerHTML = `
      ${Api.online ? '' : '<div class="demo-bar">Chế độ DÙNG THỬ — dữ liệu chỉ lưu trên trình duyệt này. Điền config.js để dùng thật.</div>'}
      <header class="top"><div class="wrap">
        <div class="logo"><i>BL</i><span>OPPO BN-LS</span></div>
        <div class="who"><b>${esc(S.user.full_name || S.user.username)}</b><span class="muted small">${isAdmin ? 'Quản lý' : 'Sale'} · ${esc(S.user.username)}</span></div>
        <button class="btn ghost" id="mb" aria-label="Menu" aria-haspopup="true">☰</button>
      </div>
      <nav class="mods"><div class="wrap"><div class="seg" role="tablist">${MODS.map(([k, ic, t]) => `<button class="mod${S.mod === k ? ' on' : ''}" data-mod="${k}" role="tab" aria-selected="${S.mod === k}"><span class="mi">${ic}</span><span>${t}</span></button>`).join('')}</div></div></nav></header>
      <main class="wrap" id="main"><div class="boot">Đang tải…</div></main>`;
    $('#mb').onclick = e => { e.stopPropagation(); openMenu(); };
    $$('.mods [data-mod]').forEach(b => b.onclick = () => {
      if (S.mod === b.dataset.mod) return;
      S.mod = b.dataset.mod; ls.set('app_mod', S.mod);
      $$('.mods [data-mod]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); });
      $('#main').innerHTML = '<div class="boot">Đang tải…</div>'; load();
    });
  }
  function openMenu() {
    if ($('.menu')) { $('.menu').remove(); return; }
    const items = [['refresh', 'Làm mới dữ liệu']];
    if (S.user.role === 'admin') items.push(['group', 'Nhắc trên nhóm Zalo']);
    items.push(['zalo', 'Nhận nhắc qua Zalo (riêng)']);
    if (S.user.role === 'sale' && 'Notification' in window) items.push(['notify', 'Bật thông báo trên máy']);
    items.push(['pw', 'Đổi mật khẩu']);
    if (!Api.online && S.user.role === 'admin') items.push(['reset', 'Xoá dữ liệu dùng thử']);
    items.push(['out', 'Đăng xuất']);
    const m = document.createElement('div');
    m.className = 'menu';
    m.innerHTML = items.map(([k, t]) => `<button data-k="${k}">${t}</button>`).join('');
    $('.top').appendChild(m);
    const off = () => { m.remove(); document.removeEventListener('click', off); };
    setTimeout(() => document.addEventListener('click', off));
    m.onclick = async e => {
      const k = e.target.dataset.k; if (!k) return; off();
      if (k === 'refresh') load();
      if (k === 'notify') enableNotify(true);
      if (k === 'zalo') zaloModal();
      if (k === 'group') groupModal();
      if (k === 'pw') changePw();
      if (k === 'out') { await Api.logout(); S.user = null; renderLogin(); }
      if (k === 'reset' && await confirmBox('Xoá dữ liệu dùng thử?', 'Toàn bộ dữ liệu trên trình duyệt này sẽ về mẫu ban đầu.', 'Xoá', true)) { Api.resetDemo(); await Api.logout(); renderLogin('Đã đặt lại dữ liệu mẫu.'); }
    };
  }
  function changePw() {
    modal(`<h3>Đổi mật khẩu</h3>
      <label class="f">Mật khẩu hiện tại</label><input type="password" id="p0" autocomplete="current-password">
      <label class="f">Mật khẩu mới (tối thiểu 6 ký tự)</label><input type="password" id="p1" autocomplete="new-password">
      <label class="f">Nhập lại mật khẩu mới</label><input type="password" id="p2" autocomplete="new-password">
      <div class="err" id="pe"></div>
      <div class="acts"><button class="btn" data-x>Huỷ</button><button class="btn primary" data-ok>Lưu</button></div>`, (m, close) => {
      m.querySelector('[data-x]').onclick = close;
      m.querySelector('[data-ok]').onclick = async () => {
        const p1 = $('#p1', m).value;
        if (p1 !== $('#p2', m).value) { $('#pe', m).textContent = 'Hai mật khẩu mới không khớp'; return; }
        try { await Api.changePassword($('#p0', m).value, p1); close(); toast('Đã đổi mật khẩu'); }
        catch (e) { $('#pe', m).textContent = e.message; }
      };
    });
  }

  /* ---------- Liên kết Zalo ---------- */
  function zaloModal() {
    const link = cfg.zaloBotLink;
    modal('<div id="zb"><div class="boot">Đang tải…</div></div>', async (m, close) => {
      let timer = null;
      const stop = () => { clearInterval(timer); timer = null; };
      const obs = new MutationObserver(() => { if (!document.body.contains(m)) { stop(); obs.disconnect(); } });
      obs.observe(document.body, { childList: true });
      const box = $('#zb', m);
      const linked = st => {
        stop();
        box.innerHTML = `<h3>Nhắc qua Zalo ✅</h3><p>Đã liên kết với Zalo <b>${esc(st.zalo_name || '')}</b>.</p>
          <p class="muted small">${S.user.role === 'admin' ? 'Bot gửi báo cáo tiến độ cả đội lúc 9h sáng hằng ngày.' : 'Bot nhắc lúc 9h sáng hằng ngày nếu còn IMEI chưa chấm. Nhắn “imei” cho bot để xem danh sách bất cứ lúc nào.'}</p>
          <div class="acts"><button class="btn danger" data-un>Huỷ liên kết</button><button class="btn primary" data-x>Đóng</button></div>`;
        $('[data-x]', box).onclick = close;
        $('[data-un]', box).onclick = async () => { try { await Api.zaloUnlink(); S.zalo = { linked: false }; close(); toast('Đã huỷ liên kết Zalo'); refreshZaloHint(); } catch (e) { fail(e); } };
      };
      try {
        const st = await Api.zaloStatus();
        if (st.linked) return linked(st);
        const r = await Api.zaloCode();
        box.innerHTML = `<h3>Nhận nhắc qua Zalo</h3>
          <p>1. Mở bot Zalo${link ? '' : ' (hỏi quản lý tên bot)'} ${link ? `<br><a class="btn primary" style="margin-top:8px" href="${esc(link)}" target="_blank" rel="noopener">Mở bot trên Zalo</a>` : ''}</p>
          <p>2. Gửi cho bot mã sau:</p>
          <div style="display:flex;gap:10px;align-items:center"><b class="mono" style="font-size:32px;letter-spacing:.15em">${esc(r.code)}</b><button class="btn sm" data-cp>Sao chép</button></div>
          <p class="muted small">Mã có hiệu lực 30 phút. Bot trả lời “Đã liên kết” là xong — màn hình này tự cập nhật.</p>
          <div class="acts"><button class="btn" data-x>Đóng</button></div>`;
        $('[data-cp]', box).onclick = () => copy(r.code);
        $('[data-x]', box).onclick = close;
        timer = setInterval(async () => {
          try { const s2 = await Api.zaloStatus(); if (s2.linked) { S.zalo = s2; linked(s2); toast('Đã liên kết Zalo'); refreshZaloHint(); } } catch (e) {}
        }, 4000);
      } catch (e) {
        box.innerHTML = `<h3>Nhận nhắc qua Zalo</h3><p class="err">${esc(e.message)}</p><div class="acts"><button class="btn" data-x>Đóng</button></div>`;
        $('[data-x]', box).onclick = close;
      }
    });
  }
  /* ---------- Nhắc trên nhóm Zalo (quản lý) ---------- */
  function groupModal() {
    modal('<div id="gb"><div class="boot">Đang tải…</div></div>', (m, close) => {
      let timer = null;
      const obs = new MutationObserver(() => { if (!document.body.contains(m)) { clearInterval(timer); obs.disconnect(); } });
      obs.observe(document.body, { childList: true });
      const box = $('#gb', m);
      const show = async () => {
        clearInterval(timer);
        let st;
        try { st = await Api.zaloGroup('status'); }
        catch (e) { box.innerHTML = `<h3>Nhắc trên nhóm Zalo</h3><p class="err">${esc(e.message)}</p><div class="acts"><button class="btn" data-x>Đóng</button></div>`; $('[data-x]', box).onclick = close; return; }
        S.group = st;
        if (st.demo) { box.innerHTML = '<h3>Nhắc trên nhóm Zalo</h3><p class="err">Cần kết nối Supabase (bản dùng thật).</p><div class="acts"><button class="btn" data-x>Đóng</button></div>'; $('[data-x]', box).onclick = close; return; }
        if (st.set) {
          box.innerHTML = `<h3>Nhắc trên nhóm Zalo ✅</h3>
            <p>Bot đang đăng nhắc vào nhóm đã chọn${st.by ? ` <span class="muted small">(đặt bởi ${esc(st.by)})</span>` : ''}.</p>
            <p class="muted small">Mỗi sáng 9h bot đăng lên nhóm: ai còn bao nhiêu IMEI chưa chấm, quá hạn, sắp hết hạn active, ai đã chấm đủ. Bot không nhắn riêng từng người nữa. Nút 🔔 Nhắc ở Tổng quan cũng đăng lên nhóm.</p>
            <div class="acts"><button class="btn danger" data-un>Bỏ nhóm</button><button class="btn" data-test>Gửi thử lên nhóm</button><button class="btn primary" data-x>Đóng</button></div>`;
          $('[data-x]', box).onclick = close;
          $('[data-test]', box).onclick = async () => { try { await Api.zaloGroup('test'); toast('Đã gửi tin thử lên nhóm'); } catch (e) { fail(e); } };
          $('[data-un]', box).onclick = async () => {
            if (!await confirmBox('Bỏ nhóm Zalo?', 'Bot sẽ quay lại nhắn riêng cho từng người đã liên kết Zalo.', 'Bỏ nhóm', true)) return;
            try { await Api.zaloGroup('unset'); toast('Đã bỏ nhóm'); show(); } catch (e) { fail(e); }
          };
          return;
        }
        let r;
        try { r = await Api.zaloCode(); } catch (e) { box.innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
        box.innerHTML = `<h3>Nhắc trên nhóm Zalo</h3>
          <p><b>1.</b> Thêm bot vào nhóm sale: Zalo Bot Manager → <b>Thông tin</b> → <b>Chia sẻ</b> → <b>Link mời vào nhóm</b> → mở link → chọn nhóm (anh cần là trưởng/phó nhóm).</p>
          <p><b>2.</b> Trong nhóm, gõ <b>@</b> rồi chọn tên bot, sau đó gõ mã và gửi:</p>
          <div style="display:flex;gap:10px;align-items:center"><b class="mono" style="font-size:32px;letter-spacing:.15em">${esc(r.code)}</b><button class="btn sm" data-cp>Sao chép mã</button></div>
          <p class="muted small">Ví dụ: “@Bot TRẦN TUẤN HƯNG ${esc(r.code)}”. Mã có hiệu lực 30 phút. Bot trả lời “✅ Đã chọn nhóm này” là xong — màn hình này tự cập nhật.</p>
          <div class="acts"><button class="btn" data-x>Đóng</button></div>`;
        $('[data-cp]', box).onclick = () => copy(r.code);
        $('[data-x]', box).onclick = close;
        timer = setInterval(async () => { try { const s = await Api.zaloGroup('status'); if (s.set) { toast('Đã chọn nhóm nhắc'); show(); } } catch (e) {} }, 4000);
      };
      show();
    });
  }

  async function refreshZaloHint() {
    try { S.zalo = await Api.zaloStatus(); } catch (e) { S.zalo = null; }
    const el = $('#zhint'); if (!el) return;
    el.innerHTML = S.zalo && !S.zalo.linked && !S.zalo.demo
      ? `<div class="alert mid"><span>💬</span><div>Nhận nhắc chấm IMEI qua <b>Zalo</b> lúc 9h sáng</div><button class="btn sm" id="zgo">Liên kết</button></div>` : '';
    if ($('#zgo')) $('#zgo').onclick = zaloModal;
  }

  /* Nhắc quản lý chạy lại supabase.sql khi cơ sở dữ liệu cũ hơn bản web */
  const SCHEMA = '2026-12-19-a';
  async function checkSchema() {
    if (!S.user || S.user.role !== 'admin') return;
    const v = await Api.schemaVersion();
    if (v === SCHEMA || $('#schemaWarn')) return;
    const el = document.createElement('div');
    el.id = 'schemaWarn'; el.className = 'schema-warn';
    el.innerHTML = `⚠️ <b>Cơ sở dữ liệu chưa cập nhật bản mới</b> — một số chức năng sẽ chạy sai. Chạy lại <b>supabase.sql</b> trong Supabase SQL Editor:
      <a href="https://github.com/tuanhungsp-jpg/lop-6b02/blob/main/imei-app/supabase.sql" target="_blank" rel="noopener">mở file</a> → Copy raw file → Ctrl+A → Ctrl+V → Run, rồi bấm Ctrl+F5.
      <span class="small">(bản hiện tại: ${esc(v || 'cũ')} · cần: ${SCHEMA})</span>`;
    const top = $('.top'); if (top) top.after(el);
  }
  /* Sale: mỗi lần mở app, nếu có IMEI còn ≤ 2 ngày đến hạn chấm (theo ngày active) → hộp cảnh báo riêng */
  async function deadlineAlert() {
    if (!S.user || S.user.role !== 'sale' || S.dlShown) return;
    let tasks;
    try { tasks = S.tasks && S.tasks.length ? S.tasks : await Api.saleTasks(); } catch (e) { return; }
    if (!S.tasks || !S.tasks.length) S.tasks = tasks;
    const list = tasks.filter(t => { const d = dlInfo(t); return d && d.soon; }).sort((a, b) => dlInfo(a).n - dlInfo(b).n);
    if (!list.length || S.dlShown) return;
    S.dlShown = true;
    const late = list.filter(t => dlInfo(t).n < 0).length;
    modal(`<h3>⏰ Cảnh báo hạn chấm IMEI</h3>
      <p>Bạn có <b>${list.length}</b> IMEI ${late ? `(<b style="color:var(--danger)">${late} đã quá hạn</b>) ` : ''}còn <b>≤ 2 ngày</b> đến hạn chấm (hạn = ${DL} ngày kể từ ngày sau ngày active):</p>
      <div class="dl-list">${list.slice(0, 15).map(t => `<div class="dl-row"><span class="mono">${esc(t.imei)}</span><span class="small muted">${esc([t.model, grp(t)].filter(Boolean).join(' · '))}</span>${dlPill(t)}</div>`).join('')}</div>
      ${list.length > 15 ? `<p class="muted small">… và ${list.length - 15} IMEI nữa</p>` : ''}
      <div class="acts"><button class="btn" data-x>Để sau</button><button class="btn primary" data-go>Chấm ngay</button></div>`, (m, close) => {
      m.querySelector('[data-x]').onclick = close;
      m.querySelector('[data-go]').onclick = () => {
        close(); S.view = 'dl'; S.q = '';
        if (S.mod !== 'imei') { S.mod = 'imei'; ls.set('app_mod', 'imei'); $$('.mods [data-mod]').forEach(x => { x.classList.toggle('on', x.dataset.mod === 'imei'); x.setAttribute('aria-selected', x.dataset.mod === 'imei'); }); $('#main').innerHTML = '<div class="boot">Đang tải…</div>'; load(); }
        else if ($('#list')) { renderSummary(); renderTabs(); renderList(); }
      };
    });
    // thông báo trên máy (nếu sale đã bật)
    try {
      if ('Notification' in window && Notification.permission === 'granted') {
        const opts = { body: `${list.length} IMEI còn ≤ 2 ngày đến hạn chấm${late ? `, ${late} đã quá hạn` : ''} — chấm ngay!`, icon: 'icon.svg', tag: 'imei-deadline' };
        const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
        if (reg) reg.showNotification('⏰ Sắp hết hạn chấm IMEI', opts); else new Notification('⏰ Sắp hết hạn chấm IMEI', opts);
      }
    } catch (e) {}
  }
  function enter() { S.dlShown = false; S.tasks = []; shell(); load(); checkSchema(); deadlineAlert(); }
  function load() {
    if (S.mod === 'sl') return renderSL();
    if (S.mod === 'mwg') return renderMWG();
    return S.user.role === 'admin' ? loadAdmin() : loadSale();
  }

  /* ================= MWG ================= */
  const MWG_KINDS = { 'so-lieu': { kind: 'solieu', icon: '📊', title: 'Số liệu' }, pmh: { kind: 'pmh', icon: '🎟️', title: 'PMH' } };
  const SALE_HEAD = ['sale', 'tensale', 'masale', 'nhanvien', 'tennhanvien', 'nv', 'tennv', 'manv', 'hoten', 'hovaten', 'nvban', 'nhanvienban',
    'salephutrach', 'phutrach', 'pg', 'tenpg', 'nvbaoso', 'username', 'taikhoan'];
  function renderMWG() {
    const T = [['thi-phan', '📈 Thị phần'], ['pmh', `${MWG_KINDS.pmh.icon} ${MWG_KINDS.pmh.title}`]].filter(([k]) => !HIDDEN_MWG.includes(k));
    if (!T.some(([k]) => k === S.mwgTab)) S.mwgTab = T[0][0];
    $('#main').innerHTML = `<div class="tabs" id="mt">${T.map(([k, t]) => `<button class="tab${S.mwgTab === k ? ' on' : ''}" data-t="${k}">${t}</button>`).join('')}</div><div id="mb2"><div class="boot">Đang tải…</div></div>`;
    $$('#mt .tab').forEach(b => b.onclick = () => { S.mwgTab = b.dataset.t; renderMWG(); });
    if (S.mwgTab === 'thi-phan') return thiPhan();
    if (S.mwgTab === 'pmh') return S.user.role === 'admin' ? pmhAdmin() : pmhSale();
    (S.user.role === 'admin' ? mwgAdmin : mwgSale)(MWG_KINDS[S.mwgTab]);
  }
  const mwgLive = K => S.mod === 'mwg' && MWG_KINDS[S.mwgTab] === K && !!$('#mb2');
  const mwgErr = e => { $('#mb2').innerHTML = `<div class="empty">${esc(e.message)}<br><br><button class="btn" id="mre">Thử lại</button></div>`; $('#mre').onclick = renderMWG; };

  /* ---- Thị phần: đọc thiphan/<ngày>.json; admin thấy hết, sale chỉ thấy dòng của mình ---- */
  const TP_BRANDS = ['OPPO', 'Apple', 'Samsung', 'Xiaomi', 'Vivo', 'Realme', 'Honor', 'Khác'];
  const TP_HEAD = ['#0A8F4E', '#D9D9D9', '#1F5BC6', '#F57C1F', '#8CCBF2', '#F7CB15', '#D7262E', '#FFFFFF'];
  const TP_HTXT = ['#fff', '#111', '#fff', '#fff', '#111', '#111', '#fff', '#111'];
  const TP_CELL = ['10,143,78', '120,120,120', '31,91,198', '245,124,31', '60,160,220', '230,180,0', '215,38,46', '140,140,150'];
  const tpLive = () => S.mod === 'mwg' && S.mwgTab === 'thi-phan' && !!$('#mb2');
  const tpGet = async f => { const r = await fetch(`thiphan/${f}?v=${Date.now()}`, { cache: 'no-store' }); if (!r.ok) throw new Error('Chưa có số liệu thị phần.'); return r.json(); };
  const tpPct = (v, t) => v === t ? '100%' : (v / t * 100).toFixed(1).replace('.', ',') + '%';
  const tpDay = d => { const [y, m, dd] = d.split('-'); return `${dd}/${m}/${y}`; };
  // Loại Apple: bỏ cột Apple, thị trường & thị phần tính trên phần còn lại (Android)
  const tpCols = () => TP_BRANDS.map((b, i) => i).filter(i => !(S.tpNoApple && TP_BRANDS[i] === 'Apple'));
  function tpTable(sec) {
    const K = tpCols();
    return `<div class="card tp-card"><h3>${esc(sec.title)}</h3><div class="tbl-wrap"><table class="tp"><thead><tr><th class="tp-n">${esc(sec.label || '')}</th><th class="num">Thị<br>trường${S.tpNoApple ? '<br><small>(trừ Apple)</small>' : ''}</th>
      ${K.map(i => `<th class="tp-b" style="background:${TP_HEAD[i]};color:${TP_HTXT[i]}">${TP_BRANDS[i]}</th>`).join('')}</tr></thead><tbody>
      ${sec.rows.map(r0 => {
        const r = Object.assign({}, r0, { c: K.map(i => r0.c[i]) }), cell = K;
        const t = r.c.reduce((a, b) => a + b, 0), mx = Math.max(...r.c), warn = r.kind === 'sub' && r.c[0] === 0 && t >= 5 && sec.label === 'Shop';
        return `<tr class="tp-${r.kind || 'row'}${warn ? ' tp-warn' : ''}"><td class="tp-n">${esc(r.name)}${r.pg ? `<div class="muted small">👤 ${esc(r.pg)}</div>` : ''}</td><td class="num"><b>${t}</b></td>
          ${r.c.map((v, j) => v > 0 ? `<td class="tp-c" style="background:rgba(${TP_CELL[cell[j]]},${(0.08 + v / t * 0.5).toFixed(2)})"><span class="${v === mx ? 'tp-top' : ''}">${v}</span><small>${tpPct(v, t)}</small></td>`
            : '<td class="tp-c tp-z">–</td>').join('')}</tr>`;
      }).join('')}</tbody></table></div></div>`;
  }
  // Chỉ shop có PG: bỏ shop "Không PG", cộng lại dòng tổng của sale & team từ các shop còn lại
  const tpHasPg = r => r.pg && !/^không\s*pg$/i.test(r.pg.trim());
  const tpSum = rows => rows.reduce((a, r) => a.map((v, i) => v + (r.c[i] || 0)), Array(TP_BRANDS.length).fill(0));
  function tpOnlyPg(secs) {
    const bySale = {};
    const out = secs.map(s => {
      if (s.label !== 'Shop') return s;
      const shops = s.rows.filter(r => r.kind === 'sub' && tpHasPg(r)), head = s.rows.find(r => r.kind === 'team');
      const sale = (head && head.sale) || (shops[0] && shops[0].sale), c = tpSum(shops);
      if (sale) bySale[norm(sale)] = { c, n: shops.length };
      return { ...s, rows: [...(head ? [{ ...head, name: `${sale} (${shops.length} shop có PG)`, c }] : []), ...shops] };
    });
    return out.map(s => {
      if (s.label === 'Shop') return s;
      const subs = s.rows.filter(r => r.kind === 'sub' && r.sale && bySale[norm(r.sale)]).map(r => ({ ...r, name: `${r.sale} (${bySale[norm(r.sale)].n} shop có PG)`, c: bySale[norm(r.sale)].c }));
      if (!subs.length) return s;
      const n = subs.reduce((a, r) => a + bySale[norm(r.sale)].n, 0);
      return { ...s, rows: s.rows.map(r => r.kind === 'team' ? { ...r, name: r.name.replace(/\(\d+ shop\)/, `(${n} shop có PG)`), c: tpSum(subs) } : r.kind === 'sub' && r.sale && bySale[norm(r.sale)] ? subs.find(x => x.sale === r.sale) : r) };
    });
  }
  async function thiPhan() {
    if (S.tpNoApple === undefined) S.tpNoApple = ls.get('tp_noapple') === '1';
    if (S.tpPg === undefined) S.tpPg = ls.get('tp_pg') === '1';
    let idx, d;
    try {
      idx = await tpGet('index.json');
      const days = (idx.days || []).slice().sort().reverse();
      if (!days.includes(S.tpDay)) S.tpDay = days[0];
      d = await tpGet(`${S.tpDay}.json`);
    } catch (e) { if (tpLive()) mwgErr(e); return; }
    if (!tpLive()) return;
    const days = idx.days.slice().sort().reverse(), admin = S.user.role === 'admin';
    const me = [norm(S.user.full_name), norm(S.user.username)].filter(Boolean);
    let secs = d.sections;
    const hasPg = secs.some(s => s.rows.some(r => r.pg));
    if (S.tpPg && hasPg) secs = tpOnlyPg(secs);
    if (!admin) secs = secs.map(s => ({ ...s, rows: s.rows.filter(r => r.sale && me.includes(norm(r.sale))) })).filter(s => s.rows.length);
    $('#mb2').innerHTML = `<div class="card"><div class="row" style="align-items:end">
        <div><label class="f" for="tpd">📈 Số máy & thị phần MWG</label><select id="tpd">${days.map(x => `<option value="${x}" ${x === S.tpDay ? 'selected' : ''}>${esc((idx.labels || {})[x] || 'Ngày ' + tpDay(x))}</option>`).join('')}</select></div></div>
        <label class="small" style="display:inline-flex;gap:6px;align-items:center;margin-top:8px"><input type="checkbox" class="chk" id="tpna" ${S.tpNoApple ? 'checked' : ''}> <b>Loại Apple</b> (tính thị phần trong nhóm Android)</label>
        ${hasPg ? `<label class="small" style="display:inline-flex;gap:6px;align-items:center;margin:8px 0 0 14px"><input type="checkbox" class="chk" id="tppg" ${S.tpPg ? 'checked' : ''}> <b>Chỉ shop có PG</b></label>` : ''}
        <p class="muted small" style="margin:8px 0 0">Số lớn = số máy, số nhỏ = thị phần trong dòng. Chữ đậm = hãng dẫn đầu.${admin ? ' Dòng tô hồng = shop từ 5 máy chưa bán OPPO.' : ''}</p></div>
      ${secs.length ? secs.map(tpTable).join('') : `<div class="card"><div class="empty">Ngày này chưa có số liệu của bạn.<br><span class="small">Tên tài khoản phải trùng tên sale trong bảng (hiện là “${esc(S.user.full_name || S.user.username)}”).</span></div></div>`}
      ${admin && d.note ? `<p class="muted small">${esc(d.note)}</p>` : ''}`;
    shotBtns($('#mb2')); sortTables($('#mb2'));
    $('#tpd').onchange = e => { S.tpDay = e.target.value; thiPhan(); };
    if ($('#tppg')) $('#tppg').onchange = e => { S.tpPg = e.target.checked; ls.set('tp_pg', S.tpPg ? '1' : '0'); thiPhan(); };
    $('#tpna').onchange = e => { S.tpNoApple = e.target.checked; ls.set('tp_noapple', S.tpNoApple ? '1' : '0'); thiPhan(); };
  }

  /* ---- Số liệu bán hàng & tiến độ target: đọc so-lieu/<YYYY-MM>.json (Claude cập nhật từ file anh gửi)
     { month, updated:'YYYY-MM-DD'|null, note, sales:[{name,area,target}],
       shops:[{sale,ch,name,code,store,pg,target,d:{'YYYY-MM-DD':n}}] }
     Admin thấy hết; sale chỉ thấy số của mình (khớp theo họ tên / tên đăng nhập). Tiến độ PG = tiến độ shop (target/PG = target shop ÷ số PG). ---- */
  const slLive = () => S.mod === 'sl' && !!$('#slb');
  const slGet = async f => { const r = await fetch(`so-lieu/${f}?v=${Date.now()}`, { cache: 'no-store' }); if (!r.ok) throw new Error('Chưa có số liệu bán hàng.'); return r.json(); };
  const slPct = (a, t) => t ? Math.round(a / t * 100) : 0;
  const slNum = n => (Math.round(n * 10) / 10).toLocaleString('vi-VN');
  const SL_CH = ['TGDĐ', 'ĐMX', 'Viettel', 'FPT', 'CellphoneS'];
  // Không phải điện thoại (đồng hồ, tai nghe, tablet…) → không cộng vào target máy
  const SL_NONPHONE = /watch|band|buds|enco|\bpad\b|tablet/i;
  function slBar(a, t, exp, has) {
    const p = t ? a / t : 0, cls = !t || !has ? '' : p >= exp ? 'ok' : p >= exp * 0.85 ? 'warn' : 'bad';
    return `<div class="tgbar ${cls}"><div class="prog tg"><i style="width:${Math.min(100, p * 100).toFixed(1)}%"></i>${t && has ? `<em style="left:${(exp * 100).toFixed(1)}%" title="Tiến độ chuẩn"></em>` : ''}</div><b>${t ? slPct(a, t) + '%' : '—'}</b></div>`;
  }
  /* Số bán: quản lý tải file S.O (.xlsx/.csv, có cột Date, Store ID, Store, PG, Sales, Channel, Sellout) lên máy chủ;
     mọi tài khoản đọc bản mới nhất của tháng. */
  const SL_CHMAP = { 'TGDĐ': 'TGDĐ', 'TGDD': 'TGDĐ', 'ĐMX': 'ĐMX', 'DMX': 'ĐMX', 'VIETTEL': 'Viettel', 'FPT': 'FPT', 'CELLPHONES': 'CellphoneS' };
  function slIso(v, month) {
    if (typeof v === 'number' && v > 20000 && v < 80000) return parseDate(v);
    if (v instanceof Date) return Api.ymd(v);
    const s = String(v == null ? '' : v).trim(); let m;
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
    if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/))) {   // d/m/y hoặc m/d/y: chọn cách đọc rơi vào đúng tháng
      const a = `${m[3]}-${pad(+m[2])}-${pad(+m[1])}`, b = `${m[3]}-${pad(+m[1])}-${pad(+m[2])}`;
      return !month || a.slice(0, 7) === month || b.slice(0, 7) !== month ? a : b;
    }
    if (/^\d{5}(\.\d+)?$/.test(s)) return parseDate(+s);
    return null;
  }
  // Đọc file S.O → { 'YYYY-MM': [[ngày, storeId, store, PG, sale, kênh, số bán], ...] } (gộp theo ngày + shop cho gọn)
  function slParse(aoa, month) {
    const hi = aoa.findIndex(r => r.some(c => norm(c) === 'storeid') && r.some(c => norm(c) === 'sellout'));
    if (hi < 0) throw new Error('Không thấy cột Store ID / Sellout trong file. File cần có các cột: Date, Store ID, Store, PG, Sales, Channel, Sellout.');
    const H = aoa[hi].map(norm), ix = k => H.indexOf(k);
    const c = { d: ix('date'), id: ix('storeid'), st: ix('store'), pg: ix('pg'), s: ix('sales'), ch: ix('channel'), so: ix('sellout'), mo: ix('model') };
    if (c.d < 0) throw new Error('Không thấy cột Date trong file');
    const by = {}, agg = new Map();
    for (const r of aoa.slice(hi + 1)) {
      const d = slIso(r[c.d], month), sid = String(parseInt(r[c.id], 10));
      if (!d || sid === 'NaN') continue;
      const so = +String(r[c.so]).replace(',', '.') || 0, mo = c.mo < 0 ? '' : String(r[c.mo] || '').trim(), k = d + '|' + sid + '|' + mo;
      let x = agg.get(k);
      if (!x) { x = [d, sid, String(r[c.st] || ''), [], String(r[c.s] || ''), String(r[c.ch] || ''), 0, mo]; agg.set(k, x); (by[d.slice(0, 7)] = by[d.slice(0, 7)] || []).push(x); }
      x[6] += so;
      for (const n of String(c.pg < 0 ? '' : r[c.pg] || '').split(',')) { const t = n.trim(); if (t && !x[3].includes(t)) x[3].push(t); }
    }
    for (const m in by) by[m].forEach(x => { x[3] = x[3].join(', '); x[6] = Math.round(x[6] * 100) / 100; });
    return by;
  }
  const slAddM = (m, k) => { const [y, mo] = m.split('-').map(Number), d = new Date(y, mo - 1 + k, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
  // Số bán điện thoại cả tháng theo Store ID (đã trừ dự án nếu bật) — để so sánh tháng trước
  // day: chỉ cộng từ ngày 1 đến ngày `day` của tháng đó (so sánh cùng kỳ)
  function slHist(lv, day) {
    const m = new Map(); if (!lv || !lv.rows || !lv.rows.length) return null;
    const rows = lv.proj && lv.proj.length && S.slProj ? slDeduct(lv.rows, lv.proj).rows : lv.rows;
    for (const r of rows) if (!SL_NONPHONE.test(r[7] || '') && (!day || +String(r[0]).slice(8, 10) <= day)) m.set(r[1], (m.get(r[1]) || 0) + (+r[6] || 0));
    return m;
  }
  async function slUploadFile(file, M0, months) {
    if (!window.XLSX) throw new Error('Thư viện Excel chưa tải xong, thử lại sau giây lát');
    const wb = await readFile(file);
    let by = null, err = null;
    for (const sh of wb.sheets) { try { by = slParse(sh.aoa, M0.month); if (Object.keys(by).length) break; } catch (e) { err = e; } }
    if (!by || !Object.keys(by).length) throw err || new Error('File không có dòng bán nào');
    const top = months.slice().sort().pop(), lo = slAddM(top, -6);
    const ok = Object.keys(by).filter(m => months.includes(m) || (m < top && m >= lo)).sort();
    if (!ok.length) throw new Error(`File là số tháng ${Object.keys(by).map(m => m.slice(5) + '/' + m.slice(0, 4)).join(', ')} — chưa có target tháng này. Anh gửi target vào chat để Claude thêm.`);
    const res = [];
    for (const m of ok) { await Api.slUpload(m, by[m], file.name); res.push([m, by[m].length]); S.slLive[m] = undefined; }
    return res;
  }
  /* Bỏ số dự án: file đối chiếu IMEI (báo cáo center) có shop báo số của từng IMEI. IMEI nào có trong Chấm IMEI = máy dự án
     → đếm theo ngày + shop + model, lưu lên máy chủ; tab Số liệu trừ đúng shop đó khỏi số S.O. */
  async function slSaveProject(rep, fileName) {
    const dates = rep.map(r => r.date).filter(Boolean).sort();
    if (!dates.length) throw new Error('File đối chiếu không đọc được ngày báo số');
    const tasks = await Api.adminTasks({ from: Api.addDays(dates[0], -90), to: Api.addDays(dates[dates.length - 1], 30) });
    const mine = new Set(tasks.map(t => t.imei)), seen = new Set(), by = {}, agg = new Map();
    let n = 0, other = 0;
    for (const r of rep) {
      if (!r.date || seen.has(r.imei)) continue; seen.add(r.imei);
      if (!mine.has(r.imei)) { other++; continue; }
      const k = [r.date, r.store, r.sid || '', r.model].join('|'); let x = agg.get(k);
      if (!x) { x = [r.date, r.store || '', r.sid || '', r.model || '', 0]; agg.set(k, x); (by[r.date.slice(0, 7)] = by[r.date.slice(0, 7)] || []).push(x); }
      x[4]++; n++;
    }
    const from = dates[0], to = dates[dates.length - 1];
    const months = [...new Set(dates.map(d => d.slice(0, 7)))].sort();
    for (const m of months) {
      let old = []; try { const x = await Api.slLive(m); old = (x && x.proj) || []; } catch (e) { /* chưa có */ }
      await Api.slProject(m, old.filter(r => r[0] < from || r[0] > to).concat(by[m] || []), fileName);
      if (S.slLive) S.slLive[m] = undefined;
    }
    return { n, other, months };
  }
  const slModel = m => norm(String(m || '').replace(/oppo/ig, '').replace(/\d+\s*(gb)?\s*[+/]\s*\d+\s*(gb|tb)?/ig, ''));
  function slDeduct(rows, proj) {
    const R = rows.map(r => r.slice());
    const keys = new Map();   // store id → các cách gọi tên shop
    for (const r of R) if (!keys.has(r[1])) {
      const p = String(r[2]).split(' - ').map(s => s.trim()), nm = p[p.length - 1] || '';
      keys.set(r[1], { full: norm(r[2]), code: p.length > 2 ? norm(p[1]) : '', name: norm(nm) });
    }
    const day = s => new Date(s + 'T00:00:00').getTime() / 864e5;
    const findStores = (store, sid) => {
      const id = String(parseInt(sid, 10)); if (id !== 'NaN' && keys.has(id)) return [id];
      const ns = norm(store); if (!ns) return [];
      const ids = String(store).match(/\d{4,6}/g) || []; for (const x of ids) if (keys.has(String(+x))) return [String(+x)];
      let hit = [...keys].filter(([, k]) => k.full === ns || (k.code && k.code === ns) || (k.name && k.name === ns)).map(([i]) => i);
      if (!hit.length) hit = [...keys].filter(([, k]) => (k.code && k.code.length >= 3 && ns.includes(k.code) && (ns.includes(k.name) || ns.length <= k.code.length + 3)) || (k.name.length >= 6 && (ns.includes(k.name) || k.full.includes(ns)))).map(([i]) => i);
      if (hit.length > 1) { const c = hit.filter(i => keys.get(i).code && ns.includes(keys.get(i).code)); if (c.length) hit = c; }
      return hit;
    };
    let cut = 0; const miss = new Map();
    for (const [d, store, sid, model, cnt] of proj) {
      const st = findStores(store, sid), mk = slModel(model);
      for (let i = 0; i < cnt; i++) {
        let best = null, bs = Infinity;
        for (const x of R) {
          if (!(x[6] > 0) || !st.includes(x[1]) || SL_NONPHONE.test(x[7] || '')) continue;
          const xm = slModel(x[7]), same = mk && xm && (xm === mk || xm.startsWith(mk) || mk.startsWith(xm));
          const s = Math.abs(day(x[0]) - day(d)) + (same ? 0 : 0.5);
          if (s < bs) { bs = s; best = x; }
        }
        if (best) { best[6] -= 1; cut++; } else miss.set(store || sid || '?', (miss.get(store || sid || '?') || 0) + 1);
      }
    }
    return { rows: R.filter(x => x[6] > 0), cut, miss: [...miss] };
  }
  // Ghép số bán (từng dòng) vào danh sách shop theo Store ID; shop chưa có trong bảng target → thêm, target 0
  function slApply(M, rows) {
    const shops = (M.shops || []).map(g => Object.assign({}, g, { d: {}, pgn: [], r: [] })), by = new Map(shops.map(g => [String(g.store), g]));
    const saleOf = n => (M.sales || []).find(x => norm(x.name) === norm(n));
    const cap = t => t.toLowerCase().replace(/(^|\s)\S/g, x => x.toUpperCase());
    for (const [d, sid, st, pg, sl, ch, so, mo] of rows) {
      if (SL_NONPHONE.test(mo || '')) continue;
      let g = by.get(sid);
      if (!g) {
        const p = String(st).split(' - '), x = saleOf(sl) || {};
        g = { sale: x.name || cap(String(sl)), u: x.username, ch: SL_CHMAP[String(ch).toUpperCase()] || ch, name: p.length > 1 ? p[p.length - 1].trim() : st,
              code: p.length > 2 ? p[1].trim() : '', store: sid, pg: 0, target: 0, d: {}, pgn: [], r: [], extra: true };
        shops.push(g); by.set(sid, g);
      }
      g.d[d] = (g.d[d] || 0) + so;
      if (so) g.r.push([d, mo || '(không rõ model)', so]);
      for (const n of String(pg).split(',')) { const t = n.trim(); if (t && !/^none$/i.test(t) && !(S.slHide || []).includes(norm(t)) && !g.pgn.includes(cap(t))) g.pgn.push(cap(t)); }
    }
    shops.forEach(g => { if (g.extra) g.pg = g.pgn.length; });
    return Object.assign({}, M, { shops, updated: rows.reduce((a, r) => r[0] > a ? r[0] : a, '') || M.updated });
  }
  /* Target sản phẩm riêng (vd OPPO Watch 5): so-lieu/watch5.json
     { title, match:'regex model', note, shops:[{ch,name,demo,target,store?,key?[],sale?,u?}] } — số bán đếm từ file S.O */
  const SPCH = { MWG: ['TGDĐ', 'ĐMX', 'TGDD', 'DMX', 'MWG'], FPT: ['FPT'], CellphoneS: ['CELLPHONES', 'CPS'], Viettel: ['VIETTEL', 'VTS'] };
  // Số bán IoT theo shop (đến hết ngày upd; upd rỗng = cả tháng); last = bán đúng ngày upd.
  // base = danh sách shop của team (đã ghép số S.O): lấy PG, sale; shop có bán mà không có target → thêm vào, target 1
  function spCalc(W, rows, upd, base) {
    const re = new RegExp(W.match || 'watch', 'i'), B = new Map((base || []).map(g => [String(g.store), g]));
    const hit = (g, r) => g.store ? String(g.store) === r[1] : (g.key || []).some(k => norm(r[2]).includes(k)) && (SPCH[g.ch] || [g.ch.toUpperCase()]).some(c => norm(r[5]).toUpperCase().includes(norm(c).toUpperCase()));
    const shops = W.shops.map(g => Object.assign({}, g, { sold: 0, last: 0, r: [] }));
    for (const r of rows || []) {
      if (!re.test(r[7] || '') || !(+r[6])) continue;
      let g = shops.find(x => hit(x, r));
      if (!g) {
        const b = B.get(r[1]); if (!b) continue;   // không thuộc team
        g = { ch: b.ch, name: `${b.ch} ${b.name}`, store: r[1], target: 1, sale: b.sale, u: b.u, sold: 0, last: 0, r: [], extra: true }; shops.push(g);
      }
      if (upd && r[0] > upd) continue;
      g.r.push([r[0], r[7], +r[6]]); g.sold += +r[6]; if (r[0] === upd) g.last += +r[6];
    }
    shops.forEach(g => { const b = g.store && B.get(String(g.store)); g.pgn = b && b.pgn ? b.pgn : []; if (b && !g.sale) { g.sale = b.sale; g.u = b.u; } });
    return shops;
  }
  const spWho = (g, admin) => `👤 ${g.pgn && g.pgn.length ? esc(g.pgn.join(', ')) : '<span class="muted">Không PG</span>'}${admin ? ` · <span class="muted">Sale ${esc(g.sale || '—')}</span>` : ''}`;
  const spTag = g => g.extra ? '<span style="color:var(--warn)">Ngoài target</span>' : g.add ? '' : g.demo ? '<span style="color:var(--ok)">Có demo</span>' : '<span style="color:var(--danger)">Không demo</span>';
  function spCard(W, all, month, admin, mine, has, sales) {
    let shops = all.slice();
    if (!admin) shops = shops.filter(g => mine(g.sale, g.u));
    if (!shops.length) return '';
    // Lọc riêng của bảng IoT: theo sale, theo tỉnh (tỉnh = khu vực của sale phụ trách)
    const area = g => ((sales || []).find(x => (x.username && g.u ? x.username === g.u : norm(x.name) === norm(g.sale))) || {}).area || '';
    const P = S.spF || (S.spF = { sale: '', tinh: '', load: '' });
    // Shop load hàng = shop trong bảng target gốc (có/không demo); shop bổ sung & phát sinh S.O = chưa load
    const isLoad = g => !g.add && !g.extra, LD = { load: ['Shop load hàng', isLoad], demo: ['Load hàng · có demo', g => isLoad(g) && g.demo], nodemo: ['Load hàng · không demo', g => isLoad(g) && !g.demo], noload: ['Shop chưa load hàng', g => !isLoad(g)] };
    const sl = [...new Set(shops.map(g => g.sale).filter(Boolean))].sort(), tl = [...new Set(shops.map(area).filter(Boolean))].sort();
    if (!sl.includes(P.sale)) P.sale = ''; if (!tl.includes(P.tinh)) P.tinh = '';
    const st = shops.filter(g => (!P.sale || g.sale === P.sale) && (!P.tinh || area(g) === P.tinh)), nOf = f => st.filter(f).length;
    const filt = admin || shops.length > 1 ? `<div class="row" style="align-items:end;margin-bottom:8px">
        <div><label class="f" for="spl">Hàng</label><select id="spl"><option value="">Tất cả shop (${st.length})</option>${Object.entries(LD).map(([k, [t, f]]) => `<option value="${k}" ${P.load === k ? 'selected' : ''}>${t} (${nOf(f)})</option>`).join('')}</select></div>
        ${admin && tl.length > 1 ? `<div><label class="f" for="spt">Tỉnh</label><select id="spt"><option value="">Tất cả tỉnh</option>${tl.map(t => `<option ${P.tinh === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>` : ''}
        ${admin && sl.length > 1 ? `<div><label class="f" for="sps">Sale</label><select id="sps"><option value="">Tất cả sale</option>${sl.map(t => `<option ${P.sale === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>` : ''}</div>` : '';
    if (P.load && !LD[P.load]) P.load = '';
    shops = shops.filter(g => (!P.sale || g.sale === P.sale) && (!P.tinh || area(g) === P.tinh) && (!P.load || LD[P.load][1](g)));
    shops.sort((a, b) => (!!a.extra - !!b.extra) || b.target - a.target || b.sold - a.sold);
    const T = shops.reduce((a, g) => a + g.target, 0), D = shops.reduce((a, g) => a + g.sold, 0), nx = shops.filter(g => g.extra).length;
    const bar = (a, t) => `<div class="tgbar ${!has ? '' : a >= t ? 'ok' : ''}"><div class="prog tg"><i style="width:${Math.min(100, t ? a / t * 100 : 0).toFixed(1)}%"></i></div><b>${t ? slPct(a, t) + '%' : '—'}</b></div>`;
    return `<div class="card"><h3>⌚ ${esc(W.title)}</h3>${filt}
      <p class="muted small" style="margin:0 0 8px">${P.sale || P.tinh || P.load ? `<b>${esc([P.load && LD[P.load][0], P.tinh, P.sale].filter(Boolean).join(' · '))}</b> · ` : ''}Target <b>${T}</b> máy · ${shops.length} shop${nx ? ` (${nx} shop ngoài target, tính target 1)` : ''} · đã bán <b>${has ? D : '—'}</b>${has ? ` (${slPct(D, T)}%)` : ''} · tháng ${month.slice(5)}/${month.slice(0, 4)}.${has ? '' : ' Chưa có file S.O nên chưa tính số bán.'}</p>
      <div class="tbl-wrap"><table><thead><tr><th>Shop</th><th class="num">Target</th><th class="num">Đã bán</th><th>%</th></tr></thead><tbody>
      ${shops.map(g => `<tr><td><b>${esc(g.name)}</b><div class="small">${spTag(g)}</div><div class="small" style="color:var(--info)">${spWho(g, admin)}</div></td><td class="num"><b>${g.target}</b></td><td class="num">${has ? g.sold : '—'}</td><td style="min-width:64px">${bar(g.sold, g.target)}</td></tr>`).join('')}
      <tr class="sl-tot"><td><b>Tổng ${shops.length} shop</b></td><td class="num"><b>${T}</b></td><td class="num"><b>${has ? D : '—'}</b></td><td>${bar(D, T)}</td></tr>
      </tbody></table></div>
      ${admin && W.note ? `<p class="muted small" style="margin-bottom:0">${esc(W.note)}</p>` : ''}</div>`;
  }
  // Bấm vào số bán → bảng model đã bán (kèm ngày)
  function slModels(x, upd) {
    const by = new Map();
    for (const [d, mo, n] of x.r || []) { const k = String(mo || '(không rõ model)'); const v = by.get(k) || { n: 0, d: {} }; v.n += n; v.d[d] = (v.d[d] || 0) + n; by.set(k, v); }
    const L = [...by].sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0])), tot = L.reduce((a, [, v]) => a + v.n, 0);
    modal(`<h3>${esc(x.name || 'Chi tiết')}</h3><p class="muted small" style="margin-top:-4px">Model đã bán${upd ? ` đến hết ngày ${fmtDate(upd)}` : ''} · tổng <b>${slNum(tot)}</b> máy</p>
      <div class="tbl-wrap" style="max-height:60vh;overflow:auto"><table><thead><tr><th>Model</th><th class="num">Số máy</th></tr></thead><tbody>
      ${L.map(([k, v]) => `<tr><td><b>${esc(k)}</b></td><td class="num"><b>${slNum(v.n)}</b></td></tr>`).join('') || '<tr><td colspan="2" class="muted">Chưa có số bán.</td></tr>'}
      <tr class="sl-tot"><td><b>Tổng</b></td><td class="num"><b>${slNum(tot)}</b></td></tr></tbody></table></div>
      <div class="acts"><button class="btn" data-x>Đóng</button></div>`, (m, close) => { m.querySelector('[data-x]').onclick = close; });
  }
  // Review phát sinh S.O Watch 5 ở shop có hàng = shop load hàng trong target gốc (có demo + không demo)
  function spReview(W, all, admin, mine, has, sales, upd) {
    const area = g => ((sales || []).find(x => (x.username && g.u ? x.username === g.u : norm(x.name) === norm(g.sale))) || {}).area || '';
    const P = S.spF || { sale: '', tinh: '' };
    let L = all.filter(g => !g.add && !g.extra && (admin || mine(g.sale, g.u)) && (!P.sale || g.sale === P.sale) && (!P.tinh || area(g) === P.tinh));
    if (!L.length) return '';
    const lastD = g => (g.r || []).reduce((a, x) => x[0] > a ? x[0] : a, '');
    const ago = d => { if (!d || !upd) return ''; const n = Math.round((new Date(upd + 'T00:00:00') - new Date(d + 'T00:00:00')) / 864e5); return n <= 0 ? 'hôm đó' : n + ' ngày trước'; };
    L = L.map(g => Object.assign({}, g, { ld: lastD(g) })).sort((a, b) => (!!b.sold - !!a.sold) * -1 || (a.sold / a.target) - (b.sold / b.target) || b.target - a.target);
    const ok = L.filter(g => g.sold > 0), T = L.reduce((a, g) => a + g.target, 0), D = L.reduce((a, g) => a + g.sold, 0);
    const grp = (n, X) => ({ n, shops: X.length, ok: X.filter(g => g.sold > 0).length, t: X.reduce((a, g) => a + g.target, 0), d: X.reduce((a, g) => a + g.sold, 0) });
    const bySale = [...new Set(L.map(g => g.sale))].map(n => grp(n, L.filter(g => g.sale === n)));
    const byDemo = [grp('Có demo', L.filter(g => g.demo)), grp('Không demo', L.filter(g => !g.demo))].filter(x => x.shops);
    const st = g => !has ? '—' : g.sold >= g.target ? '<span class="pill done">Đạt</span>' : g.sold > 0 ? '<span class="pill next">Đã phát sinh</span>' : '<span class="pill late">Chưa phát sinh</span>';
    return `<div class="card"><h3>⌚ Review phát sinh S.O Watch 5 · shop có hàng</h3>
      <p class="muted small" style="margin:0 0 8px">${P.sale || P.tinh ? `<b>${esc([P.tinh, P.sale].filter(Boolean).join(' · '))}</b> · ` : ''}${has ? `Đến hết ngày <b>${fmtDate(upd)}</b>: ` : ''}<b>${ok.length}/${L.length}</b> shop đã phát sinh S.O · bán <b>${has ? D : '—'}</b>/${T} máy target${has ? ` (${slPct(D, T)}%)` : ''}${has && L.length - ok.length ? ` · <span style="color:var(--danger)"><b>${L.length - ok.length}</b> shop chưa bán máy nào</span>` : ''}.</p>
      <div class="tbl-wrap"><table><thead><tr><th>Nhóm</th><th class="num">Shop phát sinh</th><th class="num">Bán/Target</th><th class="num">%</th></tr></thead><tbody>
        ${byDemo.map(x => `<tr><td><b style="color:var(--${x.n === 'Có demo' ? 'ok' : 'danger'})">${x.n}</b></td><td class="num">${x.ok}/${x.shops}</td><td class="num"><b>${x.d}</b>/${x.t}</td><td class="num">${slPct(x.d, x.t)}%</td></tr>`).join('')}
        ${admin && bySale.length > 1 ? bySale.map(x => `<tr><td><b>${esc(x.n)}</b></td><td class="num">${x.ok}/${x.shops}</td><td class="num"><b>${x.d}</b>/${x.t}</td><td class="num">${slPct(x.d, x.t)}%</td></tr>`).join('') : ''}
        <tr class="sl-tot"><td><b>Tổng</b></td><td class="num"><b>${ok.length}/${L.length}</b></td><td class="num"><b>${has ? D : '—'}</b>/${T}</td><td class="num"><b>${slPct(D, T)}%</b></td></tr></tbody></table></div>
      <div class="tbl-wrap"><table><thead><tr><th>Shop</th><th class="num">Target</th><th class="num">S.O</th><th class="num">Còn thiếu</th><th>Bán gần nhất</th><th>Tình trạng</th></tr></thead><tbody>
      ${L.map(g => `<tr><td><b>${esc(g.name)}</b><div class="small">${spTag(g)}</div><div class="small" style="color:var(--info)">${spWho(g, admin)}</div></td><td class="num">${g.target}</td><td class="num"><b>${has ? g.sold : '—'}</b></td><td class="num">${has ? Math.max(0, g.target - g.sold) || '✔' : ''}</td><td class="small">${g.ld ? `${fmtDate(g.ld).slice(0, 5)}<div class="muted">${ago(g.ld)}</div>` : '<span class="muted">—</span>'}</td><td>${st(g)}</td></tr>`).join('')}
      <tr class="sl-tot"><td><b>Tổng ${L.length} shop</b></td><td class="num"><b>${T}</b></td><td class="num"><b>${has ? D : '—'}</b></td><td class="num"><b>${has ? Math.max(0, T - D) : ''}</b></td><td></td><td class="small"><b>${ok.length}/${L.length}</b> phát sinh</td></tr>
      </tbody></table></div></div>`;
  }
  async function renderSL() {
    if (!$('#slb')) $('#main').innerHTML = '<div id="slb"><div class="boot">Đang tải…</div></div>';
    let idx, M;
    try {
      idx = await slGet('index.json');
      S.slHide = (idx.hidePg || []).map(norm);   // PG ảo: không hiển thị, không tính
      const months = (idx.months || []).slice().sort().reverse();
      if (!months.length) throw new Error('Chưa có số liệu bán hàng.');
      if (!months.includes(S.slMonth)) S.slMonth = months[0];
      M = await slGet(`${S.slMonth}.json`);
    } catch (e) {
      if (slLive()) $('#slb').innerHTML = `<div class="card"><div class="empty">📊 ${esc(e.message)}${S.user.role === 'admin' ? '<br><span class="small">Anh gửi file bán hàng + target vào chat để Claude cập nhật.</span>' : ''}<br><br><button class="btn" id="slr">Tải lại</button></div></div>`;
      if ($('#slr')) $('#slr').onclick = renderSL;
      return;
    }
    if (!slLive()) return;
    S.slLive = S.slLive || {};
    if (S.slLive[M.month] === undefined) { try { S.slLive[M.month] = await Api.slLive(M.month) || null; } catch (e) { S.slLive[M.month] = null; } if (!slLive()) return; }
    const M0 = M, live = S.slLive[M.month];
    const HM = [slAddM(M.month, -1), slAddM(M.month, -2)];
    for (const hm of HM) if (S.slLive[hm] === undefined) { try { S.slLive[hm] = await Api.slLive(hm) || null; } catch (e) { S.slLive[hm] = null; } if (!slLive()) return; }
    if (S.slW === undefined) { try { S.slW = await slGet('watch5.json'); } catch (e) { S.slW = null; } if (!slLive()) return; }
    // Bỏ số dự án (từ file đối chiếu IMEI) — mặc định bật, nhớ theo máy
    if (S.slProj === undefined) S.slProj = ls.get('sl_proj') !== '0';
    const proj = live && live.rows && live.rows.length && live.proj && live.proj.length && S.slProj ? slDeduct(live.rows, live.proj) : null;
    if (live && live.rows && live.rows.length) M = slApply(M0, proj ? proj.rows : live.rows);
    const admin = S.user.role === 'admin', months = idx.months.slice().sort().reverse();
    // Khớp sale theo tên đăng nhập (giống Chấm IMEI); file cũ chưa có tên đăng nhập thì khớp theo họ tên
    const me = [norm(S.user.full_name), norm(S.user.username)].filter(Boolean), mine = (n, u) => u ? u === S.user.username : me.includes(norm(n));
    const [y, mo] = M.month.split('-').map(Number), nDays = new Date(y, mo, 0).getDate();
    // Tiến độ đến ngày: mặc định ngày mới nhất có số; chọn ngày cũ hơn để xem (vd số MWG 1 tuần mới đổ 1 lần)
    const newest = M.updated, has = !!newest;
    const dayOpts = []; if (has) for (let i = +newest.slice(8, 10); i >= 1; i--) dayOpts.push(`${M.month}-${pad(i)}`);
    if (S.slDayFor !== M.month + '|' + newest || !dayOpts.includes(S.slDay)) { S.slDay = newest; S.slDayFor = M.month + '|' + newest; }
    const upd = has ? S.slDay : null;
    const ckDay = upd && upd.slice(0, 7) === M.month ? +upd.slice(8, 10) : 0;   // cùng kỳ: 01 → ngày đang xem
    const H = HM.map(hm => slHist(S.slLive[hm], ckDay));
    const el = !has ? 0 : upd.slice(0, 7) === M.month ? +upd.slice(8, 10) : nDays, exp = el / nDays, left = nDays - el;
    const days = []; for (let i = 1; i <= el; i++) days.push(`${M.month}-${pad(i)}`);
    let shops = (M.shops || []).map(g => {
      const en = Object.entries(g.d || {}).filter(([k, v]) => has && k <= upd && +v);
      return Object.assign({}, g, { h1: H[0] ? H[0].get(String(g.store)) || 0 : 0, h2: H[1] ? H[1].get(String(g.store)) || 0 : 0, r: (g.r || []).filter(x => has && x[0] <= upd), sold: en.reduce((a, [, v]) => a + (+v || 0), 0), last: has ? +(g.d || {})[upd] || 0 : 0, lastDay: en.map(([k]) => k).sort().pop() || '' });
    });
    const agg = (list, extra) => Object.assign({ target: list.reduce((a, g) => a + (+g.target || 0), 0), sold: list.reduce((a, g) => a + g.sold, 0), last: list.reduce((a, g) => a + g.last, 0),
      h1: list.reduce((a, g) => a + (g.h1 || 0), 0), h2: list.reduce((a, g) => a + (g.h2 || 0), 0),
      lastDay: list.reduce((a, g) => g.lastDay > a ? g.lastDay : a, ''),
      nShop: list.filter(g => g.target).length, pg: list.reduce((a, g) => a + (+g.pg || 0), 0), r: list.flatMap(g => g.r || []) }, extra);
    let sales = (M.sales || []).map(x => agg(shops.filter(g => x.username ? g.u === x.username : norm(g.sale) === norm(x.name)), { name: x.name, area: x.area, username: x.username }));
    if (!admin) { sales = sales.filter(x => mine(x.name, x.username)); shops = shops.filter(g => mine(g.sale, g.u)); }
    const F = S.slF || (S.slF = { sale: '', ch: '', pg: false });
    if (F.k === undefined) F.k = ls.get('sl_k') || '';   // '' = cả Phone + IoT · 'phone' · 'iot'
    const W = S.slW, iotAll = W ? spCalc(W, live && live.rows, has ? upd : '', (M.shops || []).map(g => g.pgn && g.pgn.length ? g : Object.assign({}, g, { pgn: ((M0.shops || []).find(x => String(x.store) === String(g.store)) || {}).pgn || [] }))) : [];
    const iotName = W ? (W.short || 'Watch 5') : '';
    if (W) HM.forEach((hm, i) => { const lv = S.slLive[hm]; if (!lv || !lv.rows) return; const C = spCalc(W, lv.rows.filter(r => !ckDay || +String(r[0]).slice(8, 10) <= ckDay), '', M.shops); iotAll.forEach(g => { const x = C.find(c => (c.store || c.name) === (g.store || g.name)); g['h' + (i + 1)] = x ? x.sold : 0; }); });
    const iotOf = x => { const L = iotAll.filter(g => g.sale && (x.username && g.u ? g.u === x.username : norm(g.sale) === norm(x.name))); return L.length ? { target: L.reduce((a, g) => a + g.target, 0), sold: L.reduce((a, g) => a + g.sold, 0), last: L.reduce((a, g) => a + g.last, 0), h1: L.reduce((a, g) => a + (g.h1 || 0), 0), h2: L.reduce((a, g) => a + (g.h2 || 0), 0), n: L.length, r: L.flatMap(g => g.r || []), name: x.name + ' · ' + iotName } : null; };
    const iotShop = g => iotAll.find(w => w.store && String(w.store) === String(g.store));
    const kSel = () => W ? `<select id="slk" aria-label="Loại hàng"><option value="">Phone + IoT</option><option value="phone" ${F.k === 'phone' ? 'selected' : ''}>Chỉ Phone</option><option value="iot" ${F.k === 'iot' ? 'selected' : ''}>Chỉ IoT (${esc(iotName)})</option></select>` : '';
    const kLbl = (t, ic) => `<div class="small" style="color:var(--${ic ? 'info' : 'muted'})">${t}</div>`;
    if (F.sale && !sales.some(x => x.name === F.sale)) F.sale = '';
    const scope = shops.filter(g => (!F.sale || g.sale === F.sale));
    // Lọc riêng bảng shop: tỉnh (= khu vực của sale phụ trách) và sale
    const saleArea = g => ((M.sales || []).find(x => (x.username && g.u ? x.username === g.u : norm(x.name) === norm(g.sale))) || {}).area || '';
    const tinhs = [...new Set(scope.map(saleArea).filter(Boolean))].sort();
    if (F.tinh && !tinhs.includes(F.tinh)) F.tinh = '';
    const ssales = [...new Set(scope.filter(g => !F.tinh || saleArea(g) === F.tinh).map(g => g.sale).filter(Boolean))].sort();
    if (F.ss && (F.sale || !ssales.includes(F.ss))) F.ss = '';
    const inSF = g => (!F.tinh || saleArea(g) === F.tinh) && (!F.ss || g.sale === F.ss);
    const view = scope.filter(g => inSF(g) && (!F.ch || g.ch === F.ch) && (!F.pg || g.pg > 0))
      .sort((a, b) => has ? (slPct(b.sold, b.target) - slPct(a.sold, a.target)) || b.target - a.target : b.target - a.target);
    const T = agg(scope, { name: F.sale || 'Cả team' });
    const chans = SL_CH.filter(c => scope.some(g => g.ch === c)).concat([...new Set(scope.map(g => g.ch))].filter(c => !SL_CH.includes(c)));
    const need = x => x.target > x.sold ? slNum((x.target - x.sold) / (left || 1)) : '✔';
    const dd = has ? fmtDate(upd).slice(0, 5) : '';
    const MO = [], moReg = x => MO.push(x) - 1;
    const cols = x => `<td style="min-width:130px">${slBar(x.sold, x.target, exp, has)}</td><td class="num"><b>${x.r && x.r.length ? `<a href="#" class="slmo" data-i="${moReg(x)}" title="Xem model đã bán">${x.sold}</a>` : x.sold}</b>/${x.target || '—'}</td><td class="num">${H[0] ? slNum(x.h1 || 0) : '—'}</td><td class="num">${H[1] ? slNum(x.h2 || 0) : '—'}</td>`;
    const head = `<th>% hoàn thành</th><th class="num">Bán/Target</th>${HM.map(hm => `<th class="num" title="Số bán cùng kỳ tháng ${+hm.slice(5)}${ckDay ? ` (01–${pad(ckDay)}/${hm.slice(5)})` : ''}">T${+hm.slice(5)}${ckDay ? `<br><small>01–${pad(ckDay)}</small>` : ''}</th>`).join('')}`;
    const at = live && live.at ? new Date(live.at) : null;
    $('#slb').innerHTML = `<div class="card"><div class="sl-top"><h3 style="margin:0">📊 Bán hàng & tiến độ target</h3>
        ${admin ? `<button class="btn primary" id="slu">📤 Cập nhật số</button><input type="file" id="slfi" accept=".xlsx,.xls,.csv" class="hide">` : ''}</div>
      <div class="row" style="align-items:end">
        ${has ? `<div><label class="f" for="sld">Tiến độ đến ngày</label><select id="sld">${dayOpts.map(d => `<option value="${d}" ${d === upd ? 'selected' : ''}>${fmtDate(d)}${d === newest ? ' (mới nhất)' : ''}</option>`).join('')}</select></div>` : ''}
        <div><label class="f" for="slm">Tháng</label><select id="slm">${months.map(m => `<option value="${m}" ${m === S.slMonth ? 'selected' : ''}>Tháng ${m.slice(5)}/${m.slice(0, 4)}</option>`).join('')}</select></div>
        ${W ? `<div><label class="f" for="slk">Loại hàng</label>${kSel()}</div>` : ''}
        ${admin && sales.length > 1 ? `<div><label class="f" for="sls">Sale</label><select id="sls"><option value="">Cả team (${sales.length} sale)</option>${sales.map(x => `<option value="${esc(x.name)}" ${F.sale === x.name ? 'selected' : ''}>${esc(x.name)}${x.area ? ' · ' + esc(x.area) : ''}</option>`).join('')}</select></div>` : ''}
      </div>
      <p class="muted small" style="margin:8px 0 0">${has ? `Tiến độ đến hết ngày <b>${fmtDate(upd)}</b> · Tiến độ chuẩn <b>${Math.round(exp * 100)}%</b> (${el}/${nDays} ngày) — vạch đen trên thanh. Còn ${left} ngày.
        ${upd !== newest ? `<br>Số mới nhất có đến ngày <b>${fmtDate(newest)}</b>.` : ''}${at ? `<br>Cập nhật lúc ${pad(at.getHours())}:${pad(at.getMinutes())} ${fmtDate(Api.ymd(at)).slice(0, 5)}${live.name ? ` từ file <b>${esc(live.name)}</b>` : ''}.` : ''}${live && live.rows && live.rows.length ? (live.proj && live.proj.length ? `<br><label style="display:inline-flex;gap:6px;align-items:center;margin-top:6px"><input type="checkbox" class="chk" id="slpj" ${S.slProj ? 'checked' : ''}> <b>Bỏ số dự án</b></label> (theo file Đối chiếu báo cáo ${live.proj_name ? `<b>${esc(live.proj_name)}</b> ` : ''}${live.proj_at ? fmtTime(live.proj_at) : ''})${proj ? ` — đã trừ <b>${proj.cut}</b> máy dự án${proj.miss.length ? ` · <span style="color:var(--warn)">${proj.miss.reduce((a, x) => a + x[1], 0)} máy chưa trừ được (không khớp shop hoặc shop không còn số bán): ${proj.miss.map(([s, c]) => `${esc(s)} (${c})`).join(', ')}</span>` : ''}` : ''}` : admin ? '<br>Chưa trừ số dự án — tải file ở <b>Chấm IMEI → Đối chiếu báo cáo</b>, web tự trừ.' : '') : ''}`
        : `<b>Chưa có số bán hàng tháng này</b> — mới có target.${admin ? ' Bấm <b>📤 Cập nhật số</b> để tải file S.O lên.' : ''}`}</p></div>
      ${S.slW && F.k !== 'phone' ? spCard(S.slW, iotAll, M.month, admin, mine, has, M.sales) + spReview(S.slW, iotAll, admin, mine, has, M.sales, upd) : ''}
      ${!scope.length ? `<div class="card"><div class="empty">Tháng này chưa có số liệu của bạn.<br><span class="small">Tài khoản đang đăng nhập: <b>${esc(S.user.username)}</b> — chưa có trong bảng target.</span></div></div>` : `
      <div class="stats">
        <div class="stat"><b>${T.target}</b><span>Target máy · ${T.nShop} shop · ${T.pg} PG</span></div>
        <div class="stat done"><b>${T.sold}</b><span>Đã bán · ${slPct(T.sold, T.target)}%</span></div>
        <div class="stat today"><b>${has ? T.last : '—'}</b><span>${has ? 'Bán ngày ' + dd : 'Bán trong ngày'}</span></div>
        <div class="stat ${has && T.sold / T.target < exp ? 'late' : 'next'}"><b>${need(T)}</b><span>Cần bán mỗi ngày${has ? ' còn lại' : ` (${nDays} ngày)`}</span></div>
      </div>
      <div class="card" style="margin-top:12px">${slBar(T.sold, T.target, exp, has)}</div>
      ${sales.length > 1 && !F.sale ? `<div class="card"><h3>Tiến độ theo Sale</h3><div class="tbl-wrap"><table><thead><tr><th>Sale</th>${head}<th class="num">Shop</th><th class="num">PG</th></tr></thead><tbody>
        ${sales.slice().sort((a, b) => (slPct(b.sold, b.target) - slPct(a.sold, a.target)) || b.target - a.target).map(x => { const io = W && F.k !== 'phone' ? iotOf(x) : null, sub = [x.username, x.area].filter(Boolean).map(esc).join(' · ');
          return (F.k !== 'iot' ? `<tr class="${admin ? 'click' : ''}" data-sale="${esc(x.name)}"><td><b>${esc(x.name)}</b>${W ? kLbl('📱 Phone') : ''}<div class="muted small">${sub}</div></td>${cols(x)}<td class="num">${x.nShop}</td><td class="num">${x.pg}</td></tr>` : '')
            + (io ? `<tr class="${admin ? 'click' : ''}${F.k !== 'iot' ? ' sub-r' : ''}" data-sale="${esc(x.name)}"><td>${F.k === 'iot' ? `<b>${esc(x.name)}</b>` : ''}${kLbl('⌚ IoT · ' + esc(iotName), 1)}</td>${cols(io)}<td class="num">${io.n}</td><td class="num"></td></tr>` : ''); }).join('')}
        ${F.k !== 'iot' ? `<tr class="sl-tot"><td><b>Cả team</b>${W ? kLbl('📱 Phone') : ''}</td>${cols(T)}<td class="num">${T.nShop}</td><td class="num">${T.pg}</td></tr>` : ''}
        ${(() => { if (!W || F.k === 'phone') return ''; const L = sales.map(iotOf).filter(Boolean); if (!L.length) return ''; const io = { target: L.reduce((a, v) => a + v.target, 0), sold: L.reduce((a, v) => a + v.sold, 0), last: L.reduce((a, v) => a + v.last, 0), n: L.reduce((a, v) => a + v.n, 0), h1: L.reduce((a, v) => a + v.h1, 0), h2: L.reduce((a, v) => a + v.h2, 0), r: L.flatMap(v => v.r), name: 'Cả team · ' + iotName };
          return `<tr class="sl-tot"><td>${F.k === 'iot' ? '<b>Cả team</b>' : ''}${kLbl('⌚ IoT · ' + esc(iotName), 1)}</td>${cols(io)}<td class="num">${io.n}</td><td class="num"></td></tr>`; })()}
      </tbody></table></div>${admin ? '<p class="muted small" style="margin-bottom:0">Bấm vào tên sale để xem shop của sale đó.</p>' : ''}</div>` : ''}
      <div class="card"><h3>Theo kênh${F.sale ? ` · ${esc(F.sale)}` : ''}</h3><div class="tbl-wrap"><table><thead><tr><th>Kênh</th>${head}${has ? '<th class="num">Số đến</th>' : ''}<th class="num">Shop</th><th class="num">PG</th></tr></thead><tbody>
        ${chans.map(c => { const x = agg(scope.filter(g => g.ch === c), { name: 'Kênh ' + c }); return `<tr class="click" data-ch="${esc(c)}"><td><b>${esc(c)}</b></td>${cols(x)}${has ? `<td class="num small${x.lastDay && x.lastDay < upd ? '" style="color:var(--warn)' : ''}">${x.lastDay ? fmtDate(x.lastDay).slice(0, 5) : '—'}</td>` : ''}<td class="num">${x.nShop}</td><td class="num">${x.pg}</td></tr>`; }).join('')}
      </tbody></table></div>${has ? '<p class="muted small" style="margin-bottom:0">Số đến = ngày cuối có số bán của kênh (chữ cam: chưa có số đến ngày đang xem, vd MWG đổ số theo tuần).</p>' : ''}</div>
      <div class="card"><h3>Tiến độ theo Shop · PG${F.tinh || F.ss ? ` · ${esc([F.tinh, F.ss].filter(Boolean).join(' · '))}` : ''}</h3>
        <div class="row" style="align-items:center;margin-bottom:6px">
          ${admin && tinhs.length > 1 ? `<div><select id="slt" aria-label="Tỉnh"><option value="">Tất cả tỉnh</option>${tinhs.map(t => `<option ${F.tinh === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>` : ''}
          ${admin && !F.sale && ssales.length > 1 ? `<div><select id="slss" aria-label="Sale"><option value="">Tất cả sale</option>${ssales.map(t => `<option ${F.ss === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>` : ''}
          <div><select id="slc" aria-label="Kênh"><option value="">Tất cả kênh</option>${chans.map(c => `<option ${F.ch === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
          <label class="small" style="display:flex;gap:6px;align-items:center"><input type="checkbox" class="chk" id="slp" ${F.pg ? 'checked' : ''}> Chỉ shop có PG</label>
          ${W ? kSel().replace('id="slk"', 'id="slk2"') : ''}<span class="muted small">${F.k === 'iot' ? '' : view.length + ' shop'}</span></div>
        <div class="tbl-wrap"><table><thead><tr><th>Shop</th>${head}${admin && !F.sale ? '<th>Sale</th>' : ''}</tr></thead><tbody>
        ${F.k === 'iot' ? iotAll.filter(w => (admin || mine(w.sale, w.u)) && (!F.sale || w.sale === F.sale) && inSF(w) && (!F.ch || (SPCH[w.ch] || [w.ch]).includes(F.ch.toUpperCase()) || w.ch === F.ch))
            .sort((a, b) => (slPct(b.sold, b.target) - slPct(a.sold, a.target)) || b.target - a.target)
            .map(w => `<tr><td><b>${esc(w.name)}</b>${kLbl('⌚ IoT · ' + esc(iotName), 1)}<div class="small">${spTag(w)}</div><div class="small" style="color:var(--info)">${spWho(w, false)}</div></td>${cols(w)}${admin && !F.sale ? `<td class="small">${esc(w.sale || 'Ngoài team')}</td>` : ''}</tr>`).join('') :
        view.map(g => { const io = W && !F.k ? iotShop(g) : null; return `<tr><td><b>${esc(g.name)}</b>${io ? kLbl('📱 Phone') : ''}<div class="muted small">${esc(g.ch)}${g.code ? ' ' + esc(g.code) : ''}${g.store ? ' · Store ' + esc(g.store) : ''}${g.extra ? ' · <span style="color:var(--warn)">chưa có target</span>' : ''}</div>${g.pgn && g.pgn.length ? `<div class="small" style="color:var(--info)">👤 ${g.pgn.map(esc).join(', ')}</div>` : ''}</td>${cols(g)}
          ${admin && !F.sale ? `<td class="small">${esc(g.sale)}</td>` : ''}</tr>`
          + (io ? `<tr class="sub-r"><td>${kLbl('⌚ IoT · ' + esc(iotName), 1)}<div class="small">${spTag(io)}</div></td>${cols(io)}${admin && !F.sale ? '<td></td>' : ''}</tr>` : ''); }).join('')}
        ${F.k !== 'iot' && view.length ? `<tr class="sl-tot"><td><b>Tổng ${view.length} shop</b></td>${cols(agg(view, { name: [F.tinh, F.ss, F.ch].filter(Boolean).join(' · ') || 'Các shop đang lọc' }))}${admin && !F.sale ? '<td></td>' : ''}</tr>` : ''}
        </tbody></table></div></div>
      ${has ? `<div class="card"><h3>Bán theo ngày</h3><div class="tbl-wrap"><table class="sl-days"><thead><tr><th>Shop</th>${days.map(d => `<th class="num">${+d.slice(8)}</th>`).join('')}<th class="num">Tổng</th></tr></thead><tbody>
        ${view.map(g => `<tr><td>${esc(g.name)}</td>${days.map(d => { const v = +(g.d || {})[d] || 0; return `<td class="num${v ? '' : ' muted'}">${v || '·'}</td>`; }).join('')}<td class="num"><b>${g.sold}</b></td></tr>`).join('')}
        <tr class="sl-tot"><td><b>Tổng</b></td>${days.map(d => `<td class="num"><b>${view.reduce((a, g) => a + (+(g.d || {})[d] || 0), 0)}</b></td>`).join('')}<td class="num"><b>${view.reduce((a, g) => a + g.sold, 0)}</b></td></tr>
      </tbody></table></div></div>` : ''}`}
      ${M.note ? `<p class="muted small">${esc(M.note)}</p>` : ''}`;
    shotBtns($('#slb')); sortTables($('#slb'));
    $('#slm').onchange = e => { S.slMonth = e.target.value; renderSL(); };
    if ($('#sld')) $('#sld').onchange = e => { S.slDay = e.target.value; renderSL(); };
    if ($('#slpj')) $('#slpj').onchange = e => { S.slProj = e.target.checked; ls.set('sl_proj', S.slProj ? '1' : '0'); renderSL(); };
    if ($('#slu')) {
      const fi = $('#slfi');
      $('#slu').onclick = () => fi.click();
      fi.onchange = async () => {
        const f = fi.files[0]; fi.value = ''; if (!f) return;
        const b = $('#slu'); b.disabled = true; b.textContent = 'Đang tải lên…';
        try {
          const r = await slUploadFile(f, M0, months);
          const rm = r.filter(([m]) => months.includes(m));
          if (rm.length && !rm.some(([m]) => m === S.slMonth)) S.slMonth = rm[rm.length - 1][0];
          S.slDay = null; S.slDayFor = '';
          toast(`Đã cập nhật số bán ${r.map(([m, n]) => `tháng ${m.slice(5)}/${m.slice(0, 4)} (${n} dòng)`).join(', ')}${rm.length ? '' : ' — số tháng cũ dùng để so sánh ở cột T' + +r[r.length - 1][0].slice(5)}`, { ms: 6000 });
          renderSL();
        } catch (e) { b.disabled = false; b.textContent = '📤 Cập nhật số'; fail(e); }
      };
    }
    if ($('#sls')) $('#sls').onchange = e => { F.sale = e.target.value; renderSL(); };
    if ($('#slt')) $('#slt').onchange = e => { F.tinh = e.target.value; renderSL(); };
    if ($('#slss')) $('#slss').onchange = e => { F.ss = e.target.value; renderSL(); };
    if ($('#slc')) $('#slc').onchange = e => { F.ch = e.target.value; renderSL(); };
    ['#slk', '#slk2'].forEach(id => { if ($(id)) $(id).onchange = e => { F.k = e.target.value; ls.set('sl_k', F.k); renderSL(); }; });
    if ($('#sps')) $('#sps').onchange = e => { S.spF.sale = e.target.value; renderSL(); };
    if ($('#spl')) $('#spl').onchange = e => { S.spF.load = e.target.value; renderSL(); };
    if ($('#spt')) $('#spt').onchange = e => { S.spF.tinh = e.target.value; renderSL(); };
    $$('#slb a.slmo').forEach(a => a.onclick = e => { e.preventDefault(); e.stopPropagation(); slModels(MO[+a.dataset.i], upd); });
    if ($('#slp')) $('#slp').onchange = e => { F.pg = e.target.checked; renderSL(); };
    if (admin) $$('#slb tr[data-sale]').forEach(r => r.onclick = () => { F.sale = r.dataset.sale; F.ch = ''; renderSL(); });
    $$('#slb tr[data-ch]').forEach(r => r.onclick = () => { F.ch = F.ch === r.dataset.ch ? '' : r.dataset.ch; renderSL(); setTimeout(() => $('#slc') && $('#slc').scrollIntoView({ behavior: 'smooth', block: 'center' }), 50); });
  }

  /* Bảng dữ liệu chung: headers + rows (mảng ô), có ô tìm kiếm */
  function mwgTable(el, headers, rows, opt = {}) {
    let q = '', shown = 300;
    const draw = () => {
      const qq = norm(q);
      const list = qq ? rows.filter(r => norm((opt.pre ? opt.pre(r) : '') + ' ' + (opt.cells(r)).join(' ')).includes(qq)) : rows;
      $('.mt-body', el).innerHTML = list.length ? `<div class="tbl-wrap"><table><thead><tr>${opt.preHead ? `<th>${esc(opt.preHead)}</th>` : ''}${headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>
        ${list.slice(0, shown).map(r => `<tr>${opt.pre ? `<td><b>${esc(opt.pre(r))}</b></td>` : ''}${headers.map((_, i) => `<td>${esc(opt.cells(r)[i] == null ? '' : opt.cells(r)[i])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
        ${list.length > shown ? `<div style="text-align:center;margin-top:10px"><button class="btn mt-more">Hiện thêm (${list.length - shown} dòng)</button></div>` : ''}`
        : '<div class="empty">Không có dòng phù hợp.</div>';
      $('.mt-count', el).textContent = `${list.length} dòng`;
      const more = $('.mt-more', el); if (more) more.onclick = () => { shown += 500; draw(); };
    };
    el.innerHTML = `<div class="row" style="align-items:center;margin-bottom:10px"><div><input type="search" class="mt-q" placeholder="Tìm trong bảng…"></div>
      <span class="muted small mt-count" style="flex:0 0 auto"></span></div><div class="mt-body"></div>`;
    $('.mt-q', el).oninput = e => { q = e.target.value; shown = 300; draw(); };
    draw();
  }

  /* ---- Sale: chỉ thấy dòng của mình ---- */
  async function mwgSale(K) {
    let list;
    try { list = await Api.mwgMy(K.kind); } catch (e) { return mwgLive(K) && mwgErr(e); }
    if (!mwgLive(K)) return;
    if (!list.length) { $('#mb2').innerHTML = `<div class="card"><div class="empty">Chưa có ${K.title} nào được phân công cho bạn.</div></div>`; return; }
    S.mwgSel = S.mwgSel || {};
    if (!list.some(b => b.id === S.mwgSel[K.kind])) S.mwgSel[K.kind] = list[0].id;
    const b = list.find(x => x.id === S.mwgSel[K.kind]);
    $('#mb2').innerHTML = `<div class="card"><div class="row" style="align-items:end">
        <div><label class="f" for="mbs">${K.icon} ${K.title} của bạn</label><select id="mbs">${list.map(x => `<option value="${x.id}" ${x.id === b.id ? 'selected' : ''}>${esc(x.name)} · ${fmtTime(x.created_at)}</option>`).join('')}</select></div>
      </div></div><div class="card" id="mtb"></div>`;
    $('#mbs').onchange = e => { S.mwgSel[K.kind] = +e.target.value; mwgSale(K); };
    mwgTable($('#mtb'), b.headers, b.rows, { cells: r => r });
  }

  /* ---- Quản lý: tải file, phân theo sale, xem / xoá ---- */
  async function mwgAdmin(K) {
    let batches;
    try { [batches, S.users] = await Promise.all([Api.mwgBatches(K.kind), Api.users()]); } catch (e) { return mwgLive(K) && mwgErr(e); }
    if (!mwgLive(K)) return;
    const up = S.mwgUp && S.mwgUp.kind === K.kind ? S.mwgUp : null;
    $('#mb2').innerHTML = `<div class="card"><h3>Tải ${K.title} lên</h3>
        <p class="muted small" style="margin-top:0">File Excel / CSV bất kỳ, có <b>một cột tên sale</b> (mã đăng nhập hoặc họ tên). App tự nhận cột sale và chia dòng — mỗi sale chỉ thấy dòng của mình, giữ nguyên các cột như trong file.</p>
        <div class="drop" id="mdrop" tabindex="0" role="button"><b>Bấm để chọn file</b> hoặc kéo thả vào đây<br><span class="muted small">.xlsx · .xls · .csv</span></div>
        <input type="file" id="mfi" accept=".xlsx,.xls,.csv" class="hide"></div>
      <div id="mup"></div>
      <div class="card"><h3>Đã tải lên (${batches.length})</h3>${batches.length ? `<div class="tbl-wrap"><table><thead><tr><th>Tên</th><th>Ngày tải</th><th class="num">Số dòng</th><th class="num">Số sale</th><th></th></tr></thead><tbody>
        ${batches.map(b => `<tr><td><b>${esc(b.name)}</b></td><td>${fmtTime(b.created_at)}</td><td class="num">${b.rows}</td><td class="num">${b.sales}</td>
          <td><button class="btn sm" data-view="${b.id}">Xem</button> <button class="btn sm danger" data-del="${b.id}">Xoá</button></td></tr>`).join('')}</tbody></table></div>`
        : '<div class="empty">Chưa có file nào.</div>'}</div>
      <div id="mview"></div>`;
    const fi = $('#mfi'), drop = $('#mdrop');
    drop.onclick = () => fi.click();
    drop.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fi.click(); } };
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) mwgPick(K, e.dataTransfer.files[0]); };
    fi.onchange = () => { if (fi.files[0]) mwgPick(K, fi.files[0]); fi.value = ''; };
    $$('[data-del]').forEach(x => x.onclick = async () => {
      const b = batches.find(y => y.id === +x.dataset.del);
      if (!await confirmBox(`Xoá “${b.name}”?`, `${b.rows} dòng sẽ bị xoá, sale không còn thấy nữa.`, 'Xoá', true)) return;
      try { await Api.mwgDelete(b.id); toast('Đã xoá'); mwgAdmin(K); } catch (e) { fail(e); }
    });
    $$('[data-view]').forEach(x => x.onclick = () => mwgView(K, batches.find(y => y.id === +x.dataset.view)));
    if (up) mwgPreview(K);
  }
  async function mwgPick(K, file) {
    if (!window.XLSX) { toast('Thư viện Excel chưa tải xong, thử lại sau giây lát', { error: true }); return; }
    try {
      const buf = await file.arrayBuffer(), isCsv = /\.(csv|txt)$/i.test(file.name);
      const wb = isCsv ? XLSX.read(new TextDecoder('utf-8').decode(buf), { type: 'string', raw: true }) : XLSX.read(buf, { type: 'array' });
      // raw:false → lấy đúng chữ/số như hiển thị trong Excel (ngày, tiền đã định dạng)
      const sheets = wb.SheetNames.map(n => ({ name: n, aoa: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '', raw: false, blankrows: false }) })).filter(s => s.aoa.length);
      if (!sheets.length) throw new Error('File không có dữ liệu');
      S.mwgUp = { kind: K.kind, file: file.name, name: file.name.replace(/\.[^.]+$/, ''), sheets, sheet: 0 };
      mwgSetSheet(0); mwgPreview(K);
    } catch (e) { fail(new Error('Không đọc được file: ' + e.message)); }
  }
  function mwgSetSheet(i) {
    const U = S.mwgUp, aoa = U.sheets[i].aoa; U.sheet = i;
    const filled = r => r.filter(c => String(c).trim() !== '').length;
    let hi = 0, best = 0; aoa.slice(0, 15).forEach((r, j) => { const f = filled(r); if (f > best) { best = f; hi = j; } });
    U.hi = hi; U.headers = aoa[hi].map((h, j) => String(h).trim() || `Cột ${j + 1}`);
    U.rows = aoa.slice(hi + 1).filter(r => filled(r));
    // Cột sale: ưu tiên cột có nhiều giá trị khớp tài khoản sale nhất, sau đó theo tên cột
    const score = U.headers.map((_, j) => U.rows.reduce((n, r) => n + (matchSale(r[j]) || aliasAll()[norm(r[j])] ? 1 : 0), 0));
    let sc = score.indexOf(Math.max(...score));
    if (!score[sc]) sc = U.headers.findIndex(h => SALE_HEAD.includes(norm(h)));
    U.saleCol = sc;
  }
  function mwgPreview(K) {
    const U = S.mwgUp, box = $('#mup'); if (!box) return;
    const matched = new Map(), unmatched = new Map(), map = new Map();
    for (const r of U.rows) {
      const raw = U.saleCol >= 0 ? String(r[U.saleCol]).trim() : '', res = resolveSale(raw);
      if (raw) addMap(map, raw, res);
      if (res.un && res.how !== 'new') matched.set(res.un, (matched.get(res.un) || 0) + 1); else unmatched.set(raw || '(trống)', (unmatched.get(raw || '(trống)') || 0) + 1);
    }
    const nOk = [...matched.values()].reduce((a, b) => a + b, 0), nBad = U.rows.length - nOk;
    box.innerHTML = `<div class="card"><h3>Kiểm tra — <span class="muted">${esc(U.file)}</span></h3>
      <div class="row">
        ${U.sheets.length > 1 ? `<div><label class="f">Trang tính</label><select id="msh">${U.sheets.map((s, i) => `<option value="${i}" ${i === U.sheet ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></div>` : ''}
        <div><label class="f">Cột tên sale</label><select id="msc"><option value="-1">— Chọn cột —</option>${U.headers.map((h, i) => `<option value="${i}" ${i === U.saleCol ? 'selected' : ''}>${esc(h)}</option>`).join('')}</select></div>
        <div><label class="f">Đặt tên (sale sẽ thấy)</label><input type="text" id="mname" value="${esc(U.name)}"></div>
      </div>
      <div class="stats">
        <div class="stat"><b>${U.rows.length}</b><span>Dòng dữ liệu</span></div>
        <div class="stat done"><b>${nOk}</b><span>Dòng chia được cho ${matched.size} sale</span></div>
        <div class="stat late"><b>${nBad}</b><span>Dòng không khớp sale (bỏ qua)</span></div>
        <div class="stat next"><b>${U.headers.length}</b><span>Cột</span></div>
      </div>
      ${matched.size ? `<p class="small" style="margin-bottom:4px">Chia cho:</p><div class="chips">${[...matched].map(([u, n]) => `<span class="chip">${esc(userName(u))} · ${n}</span>`).join('')}</div>` : ''}
      ${mapperHtml(map, false)}
      <div class="tbl-wrap" style="margin-top:10px"><table><thead><tr>${U.headers.map((h, i) => `<th${i === U.saleCol ? ' style="color:var(--brand)"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>
        ${U.rows.slice(0, 8).map(r => `<tr>${U.headers.map((_, i) => `<td>${esc(r[i])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      ${U.rows.length > 8 ? `<p class="muted small">… và ${U.rows.length - 8} dòng nữa</p>` : ''}
      <div class="row" style="margin-top:12px"><button class="btn primary" id="mgo" ${nOk ? '' : 'disabled'}>Tải lên ${nOk} dòng cho ${matched.size} sale</button><button class="btn" id="mcancel">Huỷ</button><span class="muted small" id="mprog" style="align-self:center"></span></div></div>`;
    if ($('#msh')) $('#msh').onchange = e => { mwgSetSheet(+e.target.value); mwgPreview(K); };
    $('#msc').onchange = e => { U.saleCol = +e.target.value; mwgPreview(K); };
    $('#mname').oninput = e => { U.name = e.target.value; };
    bindMapper(box, () => mwgPreview(K));
    $('#mcancel').onclick = () => { S.mwgUp = null; box.innerHTML = ''; };
    $('#mgo').onclick = async () => {
      const btn = $('#mgo'); btn.disabled = true;
      const rows = U.rows.map(r => { const x = resolveSale(r[U.saleCol]); return { sale: x.how === 'new' ? null : x.un, data: U.headers.map((_, i) => r[i] == null ? '' : String(r[i])) }; }).filter(r => r.sale);
      commitAliases(map);
      let id = null;
      try {
        for (let i = 0; i < rows.length; i += 500) {
          $('#mprog').textContent = `Đang tải ${Math.min(i + 500, rows.length)}/${rows.length}…`;
          id = await Api.mwgUpload(K.kind, U.name, U.headers, rows.slice(i, i + 500), id);
        }
        S.mwgUp = null; toast(`Đã tải ${rows.length} dòng`); mwgAdmin(K);
      } catch (e) { fail(e); btn.disabled = false; $('#mprog').textContent = ''; }
    };
  }
  async function mwgView(K, b) {
    const box = $('#mview'); box.innerHTML = '<div class="card"><div class="boot">Đang tải…</div></div>';
    let rows; try { rows = await Api.mwgRows(b.id); } catch (e) { box.innerHTML = ''; return fail(e); }
    if (!document.body.contains(box)) return;
    const sales = [...new Set(rows.map(r => r.sale))].sort();
    let sel = '';
    box.innerHTML = `<div class="card"><div class="row" style="align-items:end"><h3 style="margin:0">${K.icon} ${esc(b.name)}</h3>
        <div><label class="f">Sale</label><select id="mvs"><option value="">Tất cả sale</option>${sales.map(s => `<option value="${esc(s)}">${esc(userName(s))}</option>`).join('')}</select></div>
        <button class="btn primary" id="mvx">Xuất Excel</button></div><div id="mvt" style="margin-top:10px"></div></div>`;
    const draw = () => mwgTable($('#mvt'), b.headers, sel ? rows.filter(r => r.sale === sel) : rows, { cells: r => r.data, pre: r => userName(r.sale), preHead: 'Sale (app)' });
    $('#mvs').onchange = e => { sel = e.target.value; draw(); };
    $('#mvx').onclick = () => {
      const list = sel ? rows.filter(r => r.sale === sel) : rows;
      const ws = XLSX.utils.aoa_to_sheet([['Sale (app)', ...b.headers], ...list.map(r => [userName(r.sale), ...r.data])]);
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, K.title);
      XLSX.writeFile(wb, `${b.name.replace(/[\\/:*?"<>|]/g, '_')}.xlsx`);
    };
    draw(); box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ================= PMH (phiếu mua hàng) ================= */
  const pmhLive = () => S.mod === 'mwg' && S.mwgTab === 'pmh' && !!$('#mb2');
  const shopLabel = s => s.name;
  const cleanName = v => String(v == null ? '' : v).normalize('NFC').replace(/[\u00a0\u200b\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();
  const shopKey = v => cleanName(v).toLowerCase();
  const pmhShopOk = name => { const pl = S.pmhShopList || []; return !pl.length || pl.some(x => shopKey(x) === shopKey(name)); };
  /* Kênh PMH: MWG (TGD · ĐMX) và OTHER (shop ngoài MWG) — tách riêng, không lẫn nhau */
  const PMH_CH = [['mwg', 'MWG', 'TGD · ĐMX'], ['other', 'CPS', 'Shop ngoài MWG']];
  const chOf = x => (x && x.channel) === 'other' ? 'other' : 'mwg';
  const chName = c => c === 'other' ? 'CPS' : 'MWG';
  const isMwgShop = n => { const k = norm(n); return /^(tgdd?|dmx|dmm|topzone)/.test(k) || /thegioididong|dienmayxanh|topzone/.test(k); };
  const chShopOk = (s, c) => chOf(s) === c && (c === 'other' || pmhShopOk(s.name));
  if (!S.pmhCh) S.pmhCh = ls.get('pmh_ch') === 'other' ? 'other' : 'mwg';
  function chSeg(counts, onPick) {
    const el = $('#pch'); if (!el) return;
    el.innerHTML = `<div class="seg chseg" role="tablist">${PMH_CH.map(([k, t, sub]) => `<button class="mod${S.pmhCh === k ? ' on' : ''}" data-ch="${k}" role="tab" aria-selected="${S.pmhCh === k}">
      <span class="chb ${k}">${t}</span><span class="small muted"><span class="chsub">${sub}</span>${counts && counts[k] ? `<span class="chcnt"> · ${counts[k]}</span>` : ''}</span></button>`).join('')}</div>`;
    $$('#pch [data-ch]').forEach(b => b.onclick = () => { if (S.pmhCh === b.dataset.ch) return; S.pmhCh = b.dataset.ch; ls.set('pmh_ch', S.pmhCh); onPick(); });
  }

  /* ---- Sale: hạn mức PMH theo kênh (MWG · CPS) → Xuất PMH (chọn shop, xác nhận → trừ hạn mức, sao chép mã) ---- */
  const isSent = p => !!(p.pg_sent || p.used);
  const pmhText = p => [p.code, p.name, p.shop ? `Shop: ${p.shop}` : ''].filter(Boolean).join('\n');
  async function pmhSale() {
    let d;
    try { d = await Api.pmhMy(); } catch (e) { return pmhLive() && mwgErr(e); }
    if (!pmhLive()) return;
    S.pmhMine = d;
    pmhQuotaRender();
  }
  function pmhQuotaRender() {
    const d = S.pmhMine, box = $('#mb2'); if (!box) return;
    let h = '';
    for (const [ch, title, sub] of PMH_CH) {
      const L = d.pmh.filter(p => chOf(p) === ch);
      const shops = d.shops.filter(s => chOf(s) === ch);
      // hạn mức theo loại PMH (tên PMH)
      const types = new Map();
      for (const p of L) {
        const k = p.name || 'PMH';
        if (!types.has(k)) types.set(k, { name: p.name || '', left: 0, used: 0 });
        isSent(p) ? types.get(k).used++ : types.get(k).left++;
      }
      const left = [...types.values()].reduce((n, t) => n + t.left, 0);
      h += `<div class="card quota"><div class="quota-h"><span class="chb ${ch}">${title}</span><span class="muted small">${sub}</span>
          <span class="quota-total"><b>${left}</b> PMH còn lại</span></div>
        ${types.size ? [...types.values()].map(t => `<div class="quota-row">
            <div class="quota-name"><b>${esc(t.name || 'PMH')}</b><span class="small muted">Đã xuất ${t.used} / được cấp ${t.left + t.used}</span></div>
            <div class="quota-left${t.left ? '' : ' zero'}"><b>${t.left}</b><span class="small">còn lại</span></div>
            <button class="btn primary" data-export="${ch}" data-name="${esc(t.name)}" ${t.left && shops.length ? '' : 'disabled'}>📤 Xuất PMH</button>
          </div>`).join('') : `<div class="empty" style="padding:18px">Chưa được cấp hạn mức PMH ${title}.</div>`}
        ${types.size && !shops.length ? `<div class="alert bad"><span>⚠️</span><div>Bạn chưa được phân shop ${title} áp dụng PMH — liên hệ quản lý.</div></div>` : ''}
      </div>`;
    }
    // Lịch sử xuất gần đây
    const sent = d.pmh.filter(isSent).sort((a, b) => String(b.pg_at || b.used_at).localeCompare(String(a.pg_at || a.used_at)));
    h += `<div class="card"><h3>Đã xuất gần đây (${sent.length})</h3>${sent.length ? `<div class="tbl-wrap"><table><thead><tr><th>Kênh</th><th>Mã PMH</th><th>Loại</th><th>Shop</th><th>Lúc xuất</th><th></th></tr></thead><tbody>
      ${sent.slice(0, 50).map(p => `<tr><td><span class="chb ${chOf(p)}" style="height:22px;min-width:0;font-size:11px">${chName(chOf(p))}</span></td><td class="mono">${esc(p.code)}</td><td>${esc(p.name || '')}</td>
        <td>${esc(p.shop || '')}</td><td class="small muted">${fmtTime(p.pg_at || p.used_at)}</td><td><button class="btn sm" data-recopy="${p.id}">Sao chép</button></td></tr>`).join('')}
      </tbody></table></div>` : '<div class="empty" style="padding:18px">Chưa xuất PMH nào.</div>'}</div>`;
    box.innerHTML = h;
    $$('#mb2 [data-export]').forEach(b => b.onclick = () => pmhExport(b.dataset.export, b.dataset.name));
    $$('#mb2 [data-recopy]').forEach(b => b.onclick = () => { const p = S.pmhMine.pmh.find(x => x.id === +b.dataset.recopy); if (p) copy(pmhText(p)); });
  }
  function pmhExport(ch, name) {
    const d = S.pmhMine, shops = d.shops.filter(s => chOf(s) === ch);
    const left = d.pmh.filter(p => chOf(p) === ch && !isSent(p) && (p.name || '') === name).length;
    const last = ls.get('pmh_last_shop_' + ch) || '';
    modal(`<h3>Xuất PMH <span class="chb ${ch}">${chName(ch)}</span></h3>
      <p><b>${esc(name || 'PMH')}</b> · còn <b>${left}</b></p>
      <label class="f" for="xshop">Shop xuất PMH *</label>
      <select id="xshop"><option value="">— Chọn shop —</option>${shops.map(s => `<option value="${esc(s.name)}" ${s.name === last ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>
      <p class="muted small">Bấm <b>Xác nhận xuất</b>: hạn mức giảm 1, mã PMH được <b>tính là đã sử dụng</b> và sao chép (mã + loại PMH + shop) để gửi PG.</p>
      <div class="err" id="xerr"></div>
      <div class="acts"><button class="btn" data-x>Huỷ</button><button class="btn primary" data-ok>📤 Xác nhận xuất</button></div>`, (m, close) => {
      m.querySelector('[data-x]').onclick = close;
      m.querySelector('[data-ok]').onclick = async () => {
        const shop = $('#xshop', m).value;
        if (!shop) { $('#xerr', m).textContent = 'Chọn shop xuất PMH'; return; }
        const ok = m.querySelector('[data-ok]'); ok.disabled = true; ok.textContent = 'Đang xuất…';
        let p;
        try { p = await Api.pmhExport(ch, name, shop); }
        catch (e) { $('#xerr', m).textContent = e.message; ok.disabled = false; ok.textContent = '📤 Xác nhận xuất'; return; }
        ls.set('pmh_last_shop_' + ch, shop);
        close();
        // cập nhật hạn mức tại chỗ: thay 1 phiếu chưa dùng bằng phiếu vừa xuất
        const i = S.pmhMine.pmh.findIndex(x => x.id === p.id);
        if (i >= 0) S.pmhMine.pmh[i] = p; else S.pmhMine.pmh.push(p);
        const text = pmhText(p);
        await copy(text);
        modal(`<h3>✅ Đã xuất PMH</h3><p>Nội dung đã được sao chép — mở Zalo và dán (giữ ô chat → Dán) để gửi PG:</p>
          <pre class="copied">${esc(text)}</pre>
          <div class="acts"><button class="btn" data-cp>Sao chép lại</button><button class="btn primary" data-x>Xong</button></div>`, (m2, close2) => {
          m2.querySelector('[data-cp]').onclick = () => copy(text);
          m2.querySelector('[data-x]').onclick = close2;
        });
        pmhQuotaRender();
      };
    });
  }

  /* ---- Quản lý ---- */
  async function pmhAdmin() {
    try { [S.users, S.shopList, S.pmhShopList] = await Promise.all([Api.users(), Api.shops(), Api.pmhShops().catch(() => [])]); } catch (e) { return pmhLive() && mwgErr(e); }
    if (!pmhLive()) return;
    const T = [['ds', 'Danh sách PMH'], ['giao', 'Giao PMH'], ['shop', 'Shop theo sale']];
    if (!T.some(([k]) => k === S.pmhTab)) S.pmhTab = 'ds';
    $('#mb2').innerHTML = `<div id="pch"></div><div class="tabs subtabs" id="pat">${T.map(([k, t]) => `<button class="tab${S.pmhTab === k ? ' on' : ''}" data-t="${k}">${t} ${chName(S.pmhCh)}</button>`).join('')}</div><div id="pab"></div>`;
    $$('#pat .tab').forEach(b => b.onclick = () => { S.pmhTab = b.dataset.t; pmhAdmin(); });
    chSeg(null, () => { S.giao = null; S.shopTxt = ''; S.plPending = null; pmhAdmin(); });
    ({ ds: pmhListAdmin, giao: pmhGiao, shop: pmhShops })[S.pmhTab]();
  }

  /* Danh sách PMH theo tháng giao */
  async function pmhListAdmin() {
    S.pf = S.pf || { month: ym(Api.today()), sale: '', st: '', q: '' };
    const box = $('#pab'); box.innerHTML = '<div class="boot">Đang tải…</div>';
    let L; try { L = await Api.pmhList(monthRange(S.pf.month)); } catch (e) { return fail(e); }
    if (!document.body.contains(box)) return;
    L = L.filter(p => chOf(p) === S.pmhCh);
    S.pmhAll = L; S.pmhSel = new Set();
    const now = ym(Api.today()), opts = []; for (let n = -12; n <= 3; n++) opts.push(shiftMonth(now, n));
    if (!opts.includes(S.pf.month)) opts.push(S.pf.month); opts.sort().reverse();
    const sales = [...new Set(L.map(p => p.sale))].sort();
    const bySale = new Map(), byShop = new Map();
    if (!L.length) { box.innerHTML = `<div class="card"><div class="row" style="align-items:center"><button class="btn" data-pm="-1">‹</button><b style="flex:0 1 auto">Tháng ${S.pf.month.slice(5)}/${S.pf.month.slice(0, 4)}</b><button class="btn" data-pm="1">›</button></div></div>
      <div class="card"><div class="empty">Chưa giao PMH ${chName(S.pmhCh)} nào trong tháng này.<br><br><button class="btn primary" id="pgoGiao">Giao PMH ${chName(S.pmhCh)}</button></div></div>`;
      $$('[data-pm]').forEach(b => b.onclick = () => { S.pf.month = shiftMonth(S.pf.month, +b.dataset.pm); pmhListAdmin(); });
      $('#pgoGiao').onclick = () => { S.pmhTab = 'giao'; pmhAdmin(); }; return; }
    for (const p of L) {
      if (!bySale.has(p.sale)) bySale.set(p.sale, { n: 0, shop: 0, used: 0, pg: 0 });
      const a = bySale.get(p.sale); a.n++; if (p.shop) a.shop++; if (p.used) a.used++; if (p.pg_sent) a.pg++;
      if (p.shop) { const k = p.sale + '|' + p.shop; if (!byShop.has(k)) byShop.set(k, { sale: p.sale, shop: p.shop, n: 0, used: 0 }); const b = byShop.get(k); b.n++; if (p.used) b.used++; }
    }
    const tot = { n: L.length, shop: L.filter(p => p.shop).length, used: L.filter(p => p.used).length };
    box.innerHTML = `<div class="card"><div class="row" style="align-items:center">
        <button class="btn" data-pm="-1" aria-label="Tháng trước">‹</button>
        <div style="flex:0 1 220px"><select id="pfm" aria-label="Chọn tháng">${opts.map(m => `<option value="${m}" ${m === S.pf.month ? 'selected' : ''}>Tháng ${m.slice(5)}/${m.slice(0, 4)}${m === now ? ' (tháng này)' : ''}</option>`).join('')}</select></div>
        <button class="btn" data-pm="1" aria-label="Tháng sau">›</button></div></div>
      <div class="stats"><div class="stat"><b>${tot.n}</b><span>PMH đã giao</span></div>
        <div class="stat next"><b>${tot.shop}</b><span>Đã điền shop</span></div>
        <div class="stat today"><b>${tot.n - tot.used}</b><span>Chưa sử dụng</span></div>
        <div class="stat done"><b>${tot.used}</b><span>Đã sử dụng (${pct(tot.used, tot.n)}%)</span></div></div>
      ${bySale.size ? `<div class="card"><h3>Theo Sale</h3><div class="tbl-wrap"><table><thead><tr><th>Sale</th><th class="num">Giao</th><th class="num">Đã điền shop</th><th class="num">Chưa điền shop</th><th class="num">Giao PG</th><th class="num">Đã dùng</th><th>Tỉ lệ dùng</th><th class="num">Shop chọn được</th></tr></thead><tbody>
        ${[...bySale].map(([s, a]) => `<tr class="click" data-ps="${esc(s)}"><td><b>${esc(userName(s))}</b> <span class="muted small">${esc(s)}</span></td><td class="num">${a.n}</td><td class="num">${a.shop}</td><td class="num">${a.n - a.shop || ''}</td><td class="num">${a.pg}</td><td class="num">${a.used}</td><td>${progHtml(a.used, a.n)}</td><td class="num">${(n => n ? n : '<span class="pill late">0 — chưa phân shop</span>')((S.shopList || []).filter(x => x.sale === s && chShopOk(x, S.pmhCh)).length)}</td></tr>`).join('')}</tbody></table></div>
        ${[...bySale].some(([s]) => !(S.shopList || []).some(x => x.sale === s && chShopOk(x, S.pmhCh))) ? `<div class="alert bad"><span>⚠️</span><div><b>Có sale được giao PMH nhưng không có shop nào để chọn.</b> Vào tab <b>Shop theo sale</b>: kiểm tra shop đã lưu đúng <b>tài khoản</b> này (xem tên đăng nhập bên cạnh tên sale), và shop có nằm trong danh sách <b>Shop áp dụng PMH</b>.</div></div>` : ''}</div>` : ''}
      ${byShop.size ? `<details class="card"><summary style="cursor:pointer"><b>Theo Shop (${byShop.size} shop)</b></summary><div class="tbl-wrap" style="margin-top:10px"><table><thead><tr><th>Shop</th><th>Sale</th><th class="num">PMH gán</th><th class="num">Đã dùng</th></tr></thead><tbody>
        ${[...byShop.values()].sort((a, b) => b.used - a.used || b.n - a.n).map(b => `<tr><td>${esc(b.shop)}</td><td>${esc(userName(b.sale))}</td><td class="num">${b.n}</td><td class="num">${b.used}</td></tr>`).join('')}</tbody></table></div></details>` : ''}
      <div class="card"><div class="row">
          <div><label class="f">Sale</label><select id="pfs"><option value="">Tất cả sale</option>${sales.map(s => `<option value="${esc(s)}" ${S.pf.sale === s ? 'selected' : ''}>${esc(userName(s))}</option>`).join('')}</select></div>
          <div><label class="f">Trạng thái</label><select id="pfst">${[['', 'Tất cả'], ['future', 'Chưa đến ngày giao'], ['noshop', 'Chưa điền shop'], ['nopg', 'Chưa giao PG'], ['pg', 'Đã giao PG'], ['unused', 'Chưa sử dụng'], ['used', 'Đã sử dụng']].map(([v, t]) => `<option value="${v}" ${S.pf.st === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
          <div><label class="f">Tìm kiếm</label><input type="search" id="pfq" placeholder="Mã PMH, tên, shop" value="${esc(S.pf.q)}"></div></div>
        <div class="row" style="margin-top:12px"><button class="btn" id="popen">🔓 Mở sớm PMH đã chọn</button><button class="btn" id="pused">✔ Đánh dấu đã dùng (đã chọn)</button><button class="btn" id="preset">↩ Đặt lại chưa dùng (đã chọn)</button><button class="btn danger" id="pdel">Xoá PMH đã chọn</button><button class="btn primary" id="pexp">Xuất Excel</button><span class="muted small" id="pinfo" style="align-self:center"></span></div></div>
      <div class="card"><div class="tbl-wrap" id="ptbl"></div></div>`;
    $('#pfm').onchange = e => { S.pf.month = e.target.value; pmhListAdmin(); };
    $$('[data-pm]').forEach(b => b.onclick = () => { S.pf.month = shiftMonth(S.pf.month, +b.dataset.pm); pmhListAdmin(); });
    $$('[data-ps]').forEach(r => r.onclick = () => { S.pf.sale = r.dataset.ps; $('#pfs').value = S.pf.sale; pmhTableAdmin(); $('#ptbl').scrollIntoView({ behavior: 'smooth' }); });
    $('#pfs').onchange = e => { S.pf.sale = e.target.value; pmhTableAdmin(); };
    $('#pfst').onchange = e => { S.pf.st = e.target.value; pmhTableAdmin(); };
    $('#pfq').oninput = e => { S.pf.q = e.target.value; pmhTableAdmin(); };
    $('#pexp').onclick = () => {
      const rows = pmhFiltered().map((p, i) => ({ 'STT': i + 1, 'Mã PMH': p.code, 'Tên PMH': p.name || '', 'Sale': userName(p.sale), 'Ngày giao': fmtDate(p.date),
        'Shop': p.shop || '', 'Giao PG': p.pg_sent ? fmtTime(p.pg_at) : '', 'Trạng thái': p.used ? 'Đã sử dụng' : 'Chưa sử dụng', 'Thời gian dùng': fmtTime(p.used_at) }));
      if (!rows.length) return toast('Không có dữ liệu để xuất', { error: true });
      const ws = XLSX.utils.json_to_sheet(rows), wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'PMH');
      XLSX.writeFile(wb, `pmh_${chName(S.pmhCh)}_${S.pf.month}.xlsx`);
    };
    $('#pused').onclick = () => {
      const ids = S.pmhAll.filter(p => S.pmhSel.has(p.id) && !p.used && !p.pg_sent).map(p => p.id);
      if (!ids.length) return toast('Chọn các PMH chưa dùng (ô vuông đầu dòng)', { error: true });
      pmhUsedIds(ids);
    };
    $('#preset').onclick = () => {
      const ids = S.pmhAll.filter(p => S.pmhSel.has(p.id) && (p.used || p.pg_sent)).map(p => p.id);
      if (!ids.length) return toast('Chọn các PMH đã dùng / đã gửi PG (ô vuông đầu dòng)', { error: true });
      pmhResetIds(ids);
    };
    $('#popen').onclick = () => {
      const ids = S.pmhAll.filter(p => S.pmhSel.has(p.id) && dayDiff(p.date) > 0 && !p.open_early).map(p => p.id);
      if (!ids.length) return toast('Chọn các PMH chưa đến ngày giao (ô vuông đầu dòng)', { error: true });
      pmhOpenIds(ids, true);
    };
    $('#pdel').onclick = async () => {
      const ids = [...S.pmhSel]; if (!ids.length) return toast('Chọn ít nhất một PMH (ô vuông đầu dòng)', { error: true });
      if (!await confirmBox('Xoá PMH?', `Xoá vĩnh viễn ${ids.length} PMH đã chọn.`, 'Xoá', true)) return;
      try { await Api.pmhDelete(ids); toast(`Đã xoá ${ids.length} PMH`); pmhListAdmin(); } catch (e) { fail(e); }
    };
    pmhTableAdmin();
  }
  async function pmhUsedIds(ids) {
    if (!await confirmBox('Đánh dấu đã dùng?', `${ids.length} PMH sẽ được tính là ĐÃ DÙNG (trừ vào hạn mức của sale). Bấm nhầm thì dùng “↩ Đặt lại”.`, 'Đánh dấu đã dùng')) return;
    try { await Api.pmhUsed(ids); toast(`Đã đánh dấu ${ids.length} PMH đã dùng`); pmhListAdmin(); } catch (e) { fail(e); }
  }
  async function pmhResetIds(ids) {
    if (!await confirmBox('Đặt lại chưa dùng?', `${ids.length} PMH sẽ bỏ trạng thái đã gửi PG / đã dùng. Sale sẽ thấy lại nút Gửi PG (mã ẩn 4 ký tự cuối).`, 'Đặt lại')) return;
    try { await Api.pmhReset(ids); toast(`Đã đặt lại ${ids.length} PMH về chưa dùng`); pmhListAdmin(); } catch (e) { fail(e); }
  }
  async function pmhOpenIds(ids, open) {
    if (open && !await confirmBox('Mở sớm PMH?', `${ids.length} PMH chưa đến ngày giao sẽ hiện đủ mã cho sale ngay — sale sao chép, gửi PG và tích đã dùng được luôn.`, 'Mở sớm')) return;
    try { await Api.pmhOpen(ids, open); toast(open ? `Đã mở sớm ${ids.length} PMH` : `Đã khoá lại ${ids.length} PMH`); pmhListAdmin(); } catch (e) { fail(e); }
  }
  function pmhFiltered() {
    const q = norm(S.pf.q);
    return S.pmhAll.filter(p => (!S.pf.sale || p.sale === S.pf.sale)
      && (!S.pf.st || (S.pf.st === 'future' ? dayDiff(p.date) > 0 : S.pf.st === 'noshop' ? !p.shop : S.pf.st === 'pg' ? p.pg_sent : S.pf.st === 'nopg' ? !p.pg_sent : S.pf.st === 'used' ? p.used : !p.used))
      && (!q || norm(p.code + ' ' + (p.name || '') + ' ' + (p.shop || '')).includes(q)));
  }
  function pmhTableAdmin() {
    const list = pmhFiltered(), all = list.length && list.every(p => S.pmhSel.has(p.id));
    $('#ptbl').innerHTML = list.length ? `<table><thead><tr><th><input type="checkbox" class="chk" id="psa" ${all ? 'checked' : ''} aria-label="Chọn tất cả"></th><th>STT</th><th>Mã PMH</th><th>Tên PMH</th><th>Sale</th><th>Ngày giao</th><th>Shop</th><th>Giao PG</th><th>Trạng thái</th></tr></thead><tbody>
      ${list.slice(0, 500).map((p, i) => `<tr><td><input type="checkbox" class="chk" data-pid="${p.id}" ${S.pmhSel.has(p.id) ? 'checked' : ''} aria-label="Chọn"></td><td class="muted">${i + 1}</td>
        <td class="mono">${esc(p.code)}</td><td>${esc(p.name || '')}</td><td>${esc(userName(p.sale))}</td>
        <td>${fmtDate(p.date)}${dayDiff(p.date) > 0 ? (p.open_early ? ` <span class="pill done">🔓 Đã mở sớm</span> <button class="btn sm ghost" data-open="${p.id}" data-v="0">Khoá lại</button>`
          : ` <span class="pill next">🔒 Ẩn mã</span> <button class="btn sm" data-open="${p.id}" data-v="1">Mở sớm</button>`) : ''}</td>
        <td>${p.shop ? `${p.shop_admin ? '🔒 ' : ''}${esc(p.shop)}${p.shop_admin ? '' : ' <span class="small muted">(sale chọn)</span>'}` : '<span class="pill today">Chưa điền</span>'}</td>
        <td>${p.pg_sent ? `<span class="pill done">📤 ${fmtTime(p.pg_at)}</span>` : '<span class="muted small">—</span>'}</td>
        <td>${p.used || p.pg_sent ? `<span class="pill done">Đã dùng</span> <span class="small muted">${fmtTime(p.used_at || p.pg_at)}</span> <button class="btn sm ghost" data-reset="${p.id}" title="Đặt lại chưa dùng">↩ Đặt lại</button>` : `<span class="pill next">Chưa dùng</span> <button class="btn sm" data-markused="${p.id}" title="Đánh dấu đã dùng">✔ Đã dùng</button>`}</td></tr>`).join('')}
      </tbody></table>${list.length > 500 ? `<p class="muted small">Hiện 500/${list.length} dòng — xuất Excel để xem đủ.</p>` : ''}` : '<div class="empty">Không có PMH phù hợp.</div>';
    $('#pinfo').textContent = `${list.length} PMH · đã chọn ${S.pmhSel.size}`;
    if ($('#psa')) $('#psa').onchange = e => { list.forEach(p => e.target.checked ? S.pmhSel.add(p.id) : S.pmhSel.delete(p.id)); pmhTableAdmin(); };
    $$('#ptbl [data-open]').forEach(b => b.onclick = () => pmhOpenIds([+b.dataset.open], b.dataset.v === '1'));
    $$('#ptbl [data-reset]').forEach(b => b.onclick = () => pmhResetIds([+b.dataset.reset]));
    $$('#ptbl [data-markused]').forEach(b => b.onclick = () => pmhUsedIds([+b.dataset.markused]));
    $$('#ptbl [data-pid]').forEach(c => c.onchange = () => { c.checked ? S.pmhSel.add(+c.dataset.pid) : S.pmhSel.delete(+c.dataset.pid); $('#pinfo').textContent = `${list.length} PMH · đã chọn ${S.pmhSel.size}`; });
  }

  /* Giao PMH: dán theo cột (STT · Mã PMH · Tên PMH · Sale · Ngày giao) */
  const GCOLS = [['code', 'Mã PMH (List PMH) *'], ['name', 'Tên PMH'], ['sale', 'Sale'], ['date', 'Ngày giao (trống = hiện ngay)'], ['shop', 'Shop (trống = sale tự gán)']];
  const GHEAD = ['stt', 'listpmh', 'mapmh', 'pmh', 'code', 'tenpmh', 'ten', 'sale', 'phansale', 'tensale', 'nhanvien', 'ngaygiao', 'ngay', 'date',
    'shop', 'ganshop', 'tenshop', 'tenshopchuan', 'shopsudung'];
  const freshGiao = () => ({ code: '', name: '', sale: '', date: '', shop: '', defSale: '', defDate: Api.today(), createUsers: true, pw: '123456' });
  function giaoData() {
    const G = S.giao, cols = Object.fromEntries(GCOLS.map(([k]) => [k, splitLines(G[k])]));
    if (cols.code.some(l => l.includes('\t'))) {
      let parts = cols.code.map(l => l.split('\t'));
      // Bỏ cột STT nếu cột đầu toàn số thứ tự nhỏ
      const body = parts.filter(p => !GHEAD.includes(norm(p[0])));
      if (body.length && body.every(p => /^\d{1,4}$/.test(String(p[0]).trim()) && +p[0] <= body.length + 5) && parts.some(p => p.length > 1)) parts = parts.map(p => p.slice(1));
      GCOLS.forEach(([k], i) => { if (i === 0 || !cols[k].length) cols[k] = parts.map(p => p[i] || ''); });
    }
    for (const [k] of GCOLS) if (cols[k].length && GHEAD.includes(norm(cols[k][0]))) cols[k] = cols[k].slice(1);
    return cols;
  }
  function computeGiao() {
    const G = S.giao, c = giaoData(), out = [], errors = [], warn = [], seen = new Set(), newSales = new Map(), map = new Map(), badShop = new Set(), moved = {}; let dup = 0, unmapped = 0;
    const n = c.code.length, defSale = S.users.find(u => u.username === G.defSale);
    for (const [k, label] of GCOLS.slice(1)) if (c[k].length > n) warn.push(`Cột ${label} có ${c[k].length} dòng, nhiều hơn cột Mã PMH (${n}) — kiểm tra lệch dòng.`);
    for (let i = 0; i < n; i++) {
      const code = String(c.code[i] || '').trim().replace(/\s+/g, '');
      if (!code) continue;
      if (seen.has(code)) { dup++; continue; } seen.add(code);
      const rawSale = String(c.sale[i] || '').trim(); let sale, saleName;
      if (rawSale) {
        const res = resolveSale(rawSale); addMap(map, rawSale, res);
        if (res.how === 'none') { unmapped++; continue; }
        sale = res.un; saleName = res.how === 'new' ? rawSale : userName(sale);
        if (res.how === 'new') newSales.set(sale, rawSale);
      } else if (defSale) { sale = defSale.username; saleName = userName(sale); }
      if (!sale) { errors.push(`Dòng ${i + 1}: chưa có Sale (PMH ${code})`); continue; }
      // Ngày giao trống → ngày mặc định; không có mặc định → hôm nay (hiện đủ mã ngay)
      const rawD = String(c.date[i] || '').trim(), date = rawD ? parseDate(rawD) : (G.defDate || Api.today());
      if (!date) { errors.push(`Dòng ${i + 1}: ngày giao không đọc được “${rawD}”`); continue; }
      // Shop gán sẵn → phân luồng theo tên shop: TGD / ĐMX = MWG, còn lại (CPS…) = OTHER. Trống = kênh đang chọn
      let shop = cleanName(c.shop[i] || '').replace(/^\d{1,3}\s*[.)\-:]\s*/, ''), ch = S.pmhCh;
      if (shop) {
        ch = isMwgShop(shop) ? 'mwg' : 'other';
        if (ch !== S.pmhCh) moved[ch] = (moved[ch] || 0) + 1;
        const own = (S.shopList || []).filter(x => x.sale === sale && chOf(x) === ch);
        const hit = own.find(x => shopKey(x.name) === shopKey(shop)) || own.find(x => norm(x.name) === norm(shop));
        if (hit) { shop = hit.name; if (!chShopOk(hit, ch)) badShop.add(`${shop} (không thuộc Shop áp dụng PMH)`); }
        else badShop.add(`${shop} (không thuộc shop ${chName(ch)} của ${saleName})`);
      }
      out.push({ code, name: String(c.name[i] || '').trim(), sale, sale_name: saleName, date, shop, channel: ch });
    }
    for (const [k, n] of Object.entries(moved)) warn.push(`${n} PMH có shop ${k === 'other' ? 'ngoài MWG (CPS…)' : 'TGD / ĐMX'} → tự chuyển sang kênh ${chName(k)}.`);
    if (badShop.size) warn.push(`Shop gán sẵn không khớp danh sách: ${[...badShop].slice(0, 6).join(', ')}${badShop.size > 6 ? '…' : ''} — vẫn gán, kiểm tra lại tên shop.`);
    return { out, errors, warn, dup, newSales, map, unmapped, counts: Object.fromEntries(GCOLS.map(([k]) => [k, c[k].length])) };
  }
  function pmhGiao() {
    if (!S.giao) S.giao = freshGiao();
    const G = S.giao, sales = S.users.filter(u => u.role === 'sale' && u.active);
    $('#pab').innerHTML = `<div class="card"><h3>1. Dán PMH <span class="chb ${S.pmhCh}">${chName(S.pmhCh)}</span> theo từng cột</h3>
      <p class="muted small" style="margin-top:0">Copy từng cột trong Excel rồi dán vào ô tương ứng. Hoặc copy liền các cột <b>STT · List PMH · Tên PMH · Phân Sale · Ngày giao · Shop</b> và dán hết vào ô đầu tiên — app tự tách và bỏ cột STT. Cột <b>Shop</b> để trống thì sale tự chọn shop.</p>
      <div class="pgrid g5">${GCOLS.map(([k, label]) => `<div><label class="f" for="gc_${k}">${label} <span class="muted" data-gcnt="${k}"></span></label>
        <textarea id="gc_${k}" data-gcol="${k}" spellcheck="false">${esc(G[k])}</textarea></div>`).join('')}</div></div>
      <div class="card"><h3>2. Mặc định (khi cột Sale / Ngày giao để trống)</h3><div class="row">
        <div><label class="f">Sale mặc định</label><select id="gsale"><option value="">— Không chọn —</option>${sales.map(u => `<option value="${esc(u.username)}" ${G.defSale === u.username ? 'selected' : ''}>${esc(u.full_name || u.username)}</option>`).join('')}</select></div>
        <div><label class="f">Ngày giao mặc định</label><input type="date" id="gdate" value="${G.defDate}"></div></div>
        <p class="muted small" style="margin-bottom:0">Dòng không điền ngày giao sẽ lấy ngày này (mặc định hôm nay) — PMH <b>hiện đủ mã ngay</b> cho sale. Xoá trống ô này cũng tính là hôm nay.</p></div>
      <div class="card" id="gprev"></div>`;
    $$('[data-gcol]').forEach(t => t.oninput = () => { G[t.dataset.gcol] = t.value; giaoPreview(); });
    $('#gsale').onchange = e => { G.defSale = e.target.value; giaoPreview(); };
    $('#gdate').onchange = e => { G.defDate = e.target.value; giaoPreview(); };
    giaoPreview();
  }
  function giaoPreview() {
    const G = S.giao, r = computeGiao(), nNew = r.newSales.size, nSale = new Set(r.out.map(x => x.sale)).size;
    for (const [k] of GCOLS) { const el = $(`[data-gcnt="${k}"]`); if (el) el.textContent = r.counts[k] ? `(${r.counts[k]} dòng)` : ''; }
    $('#gprev').innerHTML = `<h3>3. Xem trước</h3>
      <div class="stats"><div class="stat done"><b>${r.out.length}</b><span>PMH hợp lệ</span></div><div class="stat next"><b>${nSale}</b><span>Sale</span></div>
        <div class="stat today"><b>${r.dup}</b><span>Trùng (bỏ qua)</span></div><div class="stat late"><b>${r.errors.length}</b><span>Dòng lỗi</span></div></div>
      ${r.warn.map(w => `<div class="alert mid">${esc(w)}</div>`).join('')}
      ${r.errors.length ? `<div class="alert bad">${r.errors.slice(0, 5).map(esc).join('<br>')}${r.errors.length > 5 ? '<br>…' : ''}</div>` : ''}
      ${mapperHtml(r.map, true)}
      ${nNew ? `<div class="alert mid"><div>Tạo <b>${nNew}</b> tài khoản sale mới, mật khẩu <input type="text" id="gpw" value="${esc(G.pw)}" style="width:120px;min-height:32px"></div></div>` : ''}
      ${r.out.length ? `<div class="tbl-wrap"><table><thead><tr><th>STT</th><th>Mã PMH</th><th>Tên PMH</th><th>Sale</th><th>Ngày giao</th><th>Shop</th><th>Kênh</th></tr></thead><tbody>
        ${r.out.slice(0, 10).map((x, i) => `<tr><td class="muted">${i + 1}</td><td class="mono">${esc(x.code)}</td><td>${esc(x.name)}</td><td>${esc(x.sale_name)}</td><td>${fmtDate(x.date)}${dayDiff(x.date) <= 0 ? ' <span class="pill done">Hiện ngay</span>' : ` <span class="pill next">Ẩn mã đến ${fmtDate(x.date).slice(0, 5)}</span>`}</td>
          <td>${x.shop ? `🔒 ${esc(x.shop)}` : '<span class="muted small">Sale tự gán</span>'}</td><td><span class="chb ${x.channel}" style="height:22px;min-width:0;font-size:11px">${chName(x.channel)}</span></td></tr>`).join('')}</tbody></table></div>
        ${r.out.length > 10 ? `<p class="muted small">… và ${r.out.length - 10} PMH nữa</p>` : ''}` : '<p class="muted">Dán mã PMH vào ô ở bước 1 để xem trước.</p>'}
      <div class="row" style="margin-top:12px"><button class="btn primary" id="ggo" ${r.out.length && !r.unmapped ? '' : 'disabled'}>${r.unmapped ? `Gán tài khoản cho ${r.unmapped} dòng ở trên trước` : `Giao ${r.out.length} PMH cho ${nSale} sale`}</button>
        <button class="btn" id="gclr">Xoá dữ liệu dán</button><span class="muted small" id="gprog" style="align-self:center"></span></div>
      <p class="muted small">Có điền <b>Shop</b> = quản lý gán sẵn 🔒, sale <b>không đổi được</b>; PMH tự vào kênh theo shop (TGD / ĐMX → MWG, còn lại như CPS → OTHER). Để trống Shop = sale tự chọn, vào kênh đang chọn. Mã PMH đã có: để trống Shop thì giữ shop cũ và trạng thái đã dùng.</p>`;
    if ($('#gpw')) $('#gpw').oninput = e => { G.pw = e.target.value; };
    bindMapper($('#gprev'), giaoPreview);
    $('#gclr').onclick = () => { S.giao = Object.assign(freshGiao(), { defSale: G.defSale, defDate: G.defDate }); pmhGiao(); };
    $('#ggo').onclick = async () => {
      if (nNew && (G.pw || '').length < 6) return toast('Mật khẩu cho sale mới tối thiểu 6 ký tự', { error: true });
      const btn = $('#ggo'); btn.disabled = true; const tot = { inserted: 0, updated: 0, users_created: 0 };
      try {
        for (let i = 0; i < r.out.length; i += 1000) {
          $('#gprog').textContent = `Đang giao ${Math.min(i + 1000, r.out.length)}/${r.out.length}…`;
          const x = await Api.pmhImport(r.out.slice(i, i + 1000), nNew ? G.pw : null);
          tot.inserted += x.inserted; tot.updated += x.updated; tot.users_created += x.users_created;
        }
        commitAliases(r.map);
        S.giao = Object.assign(freshGiao(), { defSale: G.defSale, defDate: G.defDate });
        S.pf = Object.assign(S.pf || { sale: '', st: '', q: '' }, { month: ym(r.out[0].date) }); S.pmhTab = 'ds';
        const nM = r.out.filter(x => x.channel === 'mwg').length, nO = r.out.length - nM;
        modal(`<h3>Đã giao PMH</h3><p>Thêm mới <b>${tot.inserted}</b>, cập nhật <b>${tot.updated}</b> PMH — <span class="chb mwg" style="height:22px;font-size:11px">MWG</span> ${nM} · <span class="chb other" style="height:22px;font-size:11px">OTHER</span> ${nO}.${tot.users_created ? `<br>Tạo <b>${tot.users_created}</b> tài khoản sale, mật khẩu <b class="mono">${esc(G.pw)}</b>.` : ''}</p>
          <div class="acts"><button class="btn primary" data-x>OK</button></div>`, (m, close) => m.querySelector('[data-x]').onclick = close);
        pmhAdmin();
      } catch (e) { fail(e); btn.disabled = false; $('#gprog').textContent = ''; }
    };
  }

  /* Shop theo sale */
  function parseShopText(txt) {
    const out = []; let cur = null;
    for (const raw of String(txt).split('\n')) {
      const line = raw.replace(/\t/g, ' ').trim(); if (!line) continue;
      const m = line.match(/^(\d{1,3})\s*[.)\-:]\s*(.+)$/);
      if (m && cur) {
        // bỏ số trong ngoặc ở cuối, ví dụ "TGD Nguyễn Du (10)" → "TGD Nguyễn Du"
        const name = cleanName(m[2]).replace(/\s*\(\s*\d+\s*(máy|may)?\s*\)\s*$/i, '').trim();
        cur.shops.push({ name, qty: null });
      } else if (!m) {
        cur = { saleName: cleanName(line).replace(/\([^)]*\)\s*$/, '').replace(/[:：\-]\s*$/, '').trim(), shops: [] }; out.push(cur);
      }
    }
    return out.filter(x => x.shops.length && x.saleName);
  }
  function pmhShops() {
    const isM = S.pmhCh === 'mwg', chList = S.shopList.filter(s => chOf(s) === S.pmhCh);
    const bySale = new Map(); for (const s of chList) { if (!bySale.has(s.sale)) bySale.set(s.sale, []); bySale.get(s.sale).push(s); }
    S.shopTxt = S.shopTxt || '';
    const pl = S.pmhShopList || [], inPl = pmhShopOk;
    $('#pab').innerHTML = `${isM ? '' : '<div class="alert mid"><span>ℹ️</span><div>Kênh <b>OTHER</b>: shop ngoài MWG (không phải TGD / ĐMX). Sale được chọn <b>toàn bộ</b> shop OTHER của mình khi điền PMH OTHER.</div></div>'}
      <div class="card${isM ? '' : ' hide'}"><h3>🎟️ Shop áp dụng PMH MWG (${pl.length || 'tất cả'})</h3>
      <p class="muted small" style="margin-top:0">Mỗi dòng 1 shop. Sale chỉ được chọn các shop <b>của mình</b> nằm trong danh sách này. Để trống = dùng toàn bộ shop của sale.</p>
      <textarea id="pls" class="big" style="min-height:160px" spellcheck="false" placeholder="1. TGD 320 Trần Hưng Đạo&#10;2. TGD Nam Sơn&#10;…">${esc(pl.join('\n'))}</textarea>
      <div id="plprev"></div>
      <div class="row" style="margin-top:10px"><button class="btn primary" id="plsave">Lưu shop áp dụng PMH</button></div></div>
      ${isM && pl.length && bySale.size ? `<div class="card"><h3>Sale nhìn thấy shop PMH MWG</h3><div class="tbl-wrap"><table><thead><tr><th>Sale</th><th class="num">Số shop PMH</th><th>Shop được chọn</th></tr></thead><tbody>
        ${[...bySale].map(([s, list]) => { const ok = list.filter(x => inPl(x.name)); return `<tr><td><b>${esc(userName(s))}</b></td><td class="num">${ok.length}</td><td class="small" style="white-space:normal;min-width:260px">${ok.map(x => esc(x.name)).join(' · ') || '<span class="pill late">Không có shop PMH</span>'}</td></tr>`; }).join('')}
      </tbody></table></div></div>` : ''}
      <div class="card"><h3>Nhập danh sách shop <span class="chb ${S.pmhCh}">${chName(S.pmhCh)}</span> theo sale</h3>
      <div class="drop" id="sfdrop" tabindex="0" role="button" style="padding:16px"><b>📄 Tải file Excel chia shop</b> (cột <b>Sale</b> + <b>Tên shop</b>; nếu có sheet <b>“Đối chiếu … shop”</b> thì lấy luôn làm Shop áp dụng PMH)<br><span class="muted small">.xlsx · .xls · .csv — hoặc dán chữ vào ô bên dưới</span></div>
      <input type="file" id="sfi" accept=".xlsx,.xls,.csv" class="hide">
      ${S.plPending ? `<div class="alert mid"><span>🎟️</span><div>Đã đọc <b>${S.plPending.length} shop áp dụng PMH</b> từ file — sẽ lưu cùng lúc khi bấm <b>Lưu shop</b>.</div></div>` : ''}
      <p class="muted small" style="margin-top:10px">Dán nguyên đoạn danh sách: dòng <b>tên sale</b>, bên dưới là các dòng <b>“1. Tên shop”</b> (số trong ngoặc ở cuối sẽ tự bỏ). Có thể dán nhiều sale cùng lúc. Lưu sẽ <b>thay thế</b> danh sách shop cũ của các sale đó.</p>
      <textarea id="stx" class="big" spellcheck="false" placeholder="Nguyễn Thế Anh (17 shop)&#10;&#10;1. TGD 33 Trần Đăng Ninh&#10;2. ĐMX Cao Lộc&#10;…&#10;&#10;Trần Thị Linh (11 shop, 38 máy)&#10;&#10;1. TGD Nguyễn Du (10)&#10;…">${esc(S.shopTxt)}</textarea>
      <div id="sprev"></div></div>
      <div class="card"><h3>Shop ${chName(S.pmhCh)} hiện tại (${bySale.size} sale · ${chList.length} shop)</h3>${bySale.size ? `<div class="tbl-wrap"><table><thead><tr><th>Sale</th><th class="num">Số shop</th><th>Shop</th><th></th></tr></thead><tbody>
        ${[...bySale].map(([s, list]) => `<tr><td><b>${esc(userName(s))}</b> <span class="muted small">${esc(s)}</span></td><td class="num">${list.length}</td>
          <td class="small" style="white-space:normal;min-width:260px">${list.map(x => esc(shopLabel(x))).join(' · ')}</td><td><button class="btn sm" data-sedit="${esc(s)}">Sửa</button></td></tr>`).join('')}</tbody></table></div>`
        : '<div class="empty">Chưa có danh sách shop nào.</div>'}</div>`;
    $('#stx').oninput = e => { S.shopTxt = e.target.value; shopPreview(); };
    const sfi = $('#sfi'), sfd = $('#sfdrop');
    sfd.onclick = () => sfi.click();
    sfd.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sfi.click(); } };
    sfd.ondragover = e => { e.preventDefault(); sfd.classList.add('over'); };
    sfd.ondragleave = () => sfd.classList.remove('over');
    sfd.ondrop = e => { e.preventDefault(); sfd.classList.remove('over'); if (e.dataTransfer.files[0]) shopFile(e.dataTransfer.files[0]); };
    sfi.onchange = () => { if (sfi.files[0]) shopFile(sfi.files[0]); sfi.value = ''; };
    const parsePl = () => {
      const all = S.shopList.filter(x => chOf(x) === 'mwg').map(x => x.name), seen = new Set(), out = [], unknown = [];
      for (const raw of splitLines($('#pls').value)) {
        const name = cleanName(raw).replace(/^\d{1,3}\s*[.)\-:]\s*/, '').replace(/\s*\(\s*\d+\s*(máy|may)?\s*\)\s*$/i, '').trim(); if (!name) continue;
        const canon = all.find(a => shopKey(a) === shopKey(name)) || all.find(a => norm(a) === norm(name)) || name;   // khớp đúng tên shop đã phân cho sale
        if (seen.has(canon)) continue; seen.add(canon); out.push(canon);
        if (!all.includes(canon)) unknown.push(canon);
      }
      return { out, unknown };
    };
    const plPrev = () => { const { out, unknown } = parsePl();
      $('#plprev').innerHTML = out.length ? `<p class="small muted">${out.length} shop${unknown.length ? '' : ' — đều đã có trong danh sách shop của sale'}.</p>${unknown.length ? `<div class="alert mid"><div><b>${unknown.length} shop chưa có trong danh sách shop của sale nào:</b> ${unknown.map(esc).join(', ')}<br><span class="small">Sale sẽ không chọn được các shop này cho tới khi được phân ở phần dưới.</span></div></div>` : ''}` : ''; };
    $('#pls').oninput = plPrev; plPrev();
    $('#plsave').onclick = async () => {
      const { out } = parsePl();
      try { await Api.pmhShops(out); toast(out.length ? `Đã lưu ${out.length} shop áp dụng PMH` : 'Đã bỏ giới hạn — dùng toàn bộ shop của sale'); pmhAdmin(); } catch (e) { fail(e); }
    };
    $$('[data-sedit]').forEach(b => b.onclick = () => {
      const s = b.dataset.sedit, list = bySale.get(s) || [];
      modal(`<h3>Shop của ${esc(userName(s))}</h3><p class="muted small">Mỗi dòng 1 shop.</p>
        <textarea id="sed" class="big" spellcheck="false">${esc(list.map(x => x.name).join('\n'))}</textarea>
        <div class="acts"><button class="btn" data-x>Huỷ</button><button class="btn primary" data-ok>Lưu</button></div>`, (m, close) => {
        m.querySelector('[data-x]').onclick = close;
        m.querySelector('[data-ok]').onclick = async () => {
          const shops = splitLines($('#sed', m).value).map(l => cleanName(l).replace(/^\d{1,3}\s*[.)\-:]\s*/, '').replace(/\s*\(\s*\d+\s*(máy|may)?\s*\)\s*$/i, '').trim()).filter(Boolean).map(name => ({ name, qty: null }));
          try { await Api.shopsSet(s, shops, S.pmhCh); close(); toast('Đã lưu danh sách shop'); pmhAdmin(); } catch (e) { fail(e); }
        };
      });
    });
    shopPreview();
  }
  /* Đọc file Excel chia shop: sheet có cột Sale + Tên shop; sheet "Đối chiếu" → shop áp dụng PMH */
  async function shopFile(file) {
    if (!window.XLSX) return toast('Thư viện Excel chưa tải xong, thử lại sau giây lát', { error: true });
    try {
      const buf = await file.arrayBuffer(), isCsv = /\.(csv|txt)$/i.test(file.name);
      const wb = isCsv ? XLSX.read(new TextDecoder('utf-8').decode(buf), { type: 'string', raw: true }) : XLSX.read(buf, { type: 'array' });
      const SHOP_H = ['tenshopchuan', 'tenshop', 'shop', 'cuahang', 'sieuthi', 'tencuahang'], SALE_H = ['sale', 'tensale', 'nhanvien', 'nv', 'salephutrach'];
      const read = name => {
        const aoa = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '', raw: false, blankrows: false });
        const hi = aoa.slice(0, 10).findIndex(r => r.some(c => SHOP_H.includes(norm(c))));
        if (hi < 0) return null;
        const h = aoa[hi].map(norm), pick = keys => { for (const k of keys) { const i = h.indexOf(k); if (i >= 0) return i; } return -1; };
        const rows = aoa.slice(hi + 1).map(r => ({ sale: cleanName(r[pick(SALE_H)] || ''), shop: cleanName(r[pick(SHOP_H)] || '') }))
          .filter(r => r.shop && !/^t[oổ]ng/i.test(r.shop));
        return { name, rows, hasOrig: h.includes('tengoc') || /doichieu|pmh/.test(norm(name)), hasSale: pick(SALE_H) >= 0 };
      };
      const sheets = wb.SheetNames.map(read).filter(Boolean);
      const pmhSheet = sheets.find(x => x.hasOrig);
      const main = sheets.filter(x => x !== pmhSheet && x.hasSale).sort((a, b) => b.rows.length - a.rows.length)[0];
      if (!main) throw new Error('Không tìm thấy sheet có cột Sale và Tên shop');
      const groups = new Map();
      for (const r of main.rows) { if (!r.sale) continue; if (!groups.has(r.sale)) groups.set(r.sale, []); const g = groups.get(r.sale); if (!g.includes(r.shop)) g.push(r.shop); }
      S.shopTxt = [...groups].map(([sale, shops]) => `${sale}\n${shops.map((x, i) => `${i + 1}. ${x}`).join('\n')}`).join('\n\n');
      S.plPending = pmhSheet && S.pmhCh === 'mwg' ? [...new Set(pmhSheet.rows.map(r => r.shop))] : null;
      toast(`Đã đọc ${main.rows.length} shop của ${groups.size} sale${S.plPending ? ` + ${S.plPending.length} shop PMH` : ''} — kiểm tra rồi bấm Lưu`);
      pmhShops();
      $('#sprev').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) { fail(new Error('Không đọc được file: ' + e.message)); }
  }

  function shopPreview() {
    const groups = parseShopText(S.shopTxt), box = $('#sprev');
    if (!groups.length) { box.innerHTML = ''; return; }
    S.shopPw = S.shopPw || '123456';
    const map = new Map();
    const rows = groups.map(g => { const res = resolveSale(g.saleName); addMap(map, g.saleName, res); return Object.assign(g, res); });
    const nNew = rows.filter(r => r.how === 'new').length, nNone = rows.filter(r => r.how === 'none').length;
    const other = S.pmhCh === 'mwg' ? 'other' : 'mwg';
    const moved = rows.flatMap(r => r.shops.filter(x => (isMwgShop(x.name) ? 'mwg' : 'other') === other).map(x => x.name));
    box.innerHTML = `${mapperHtml(map, true)}
      ${moved.length ? `<div class="alert mid"><span>🔀</span><div><b>${moved.length} shop ${other === 'other' ? 'ngoài MWG (CPS…)' : 'TGD / ĐMX'}</b> sẽ tự xếp vào kênh <b>${chName(other)}</b>: ${moved.slice(0, 8).map(esc).join(', ')}${moved.length > 8 ? '…' : ''}</div></div>` : ''}
      <div class="tbl-wrap" style="margin-top:12px"><table><thead><tr><th>Sale trong danh sách</th><th>Gán vào tài khoản</th><th class="num">Số shop</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td><b>${esc(r.saleName)}</b></td><td>${r.how === 'none' ? '<span class="pill late">Chưa gán</span>' : r.how === 'new' ? `<span class="pill today">Mới: ${esc(r.un)}</span>` : `${esc(userName(r.un))} <span class="mono small muted">${esc(r.un)}</span>`}</td><td class="num">${r.shops.length}</td></tr>`).join('')}</tbody></table></div>
      ${nNew ? `<div class="alert mid"><div>Tạo <b>${nNew}</b> tài khoản sale mới, mật khẩu <input type="text" id="spw" value="${esc(S.shopPw)}" style="width:120px;min-height:32px"></div></div>` : ''}
      <div class="row" style="margin-top:12px"><button class="btn primary" id="sgo" ${nNone ? 'disabled' : ''}>${nNone ? `Gán tài khoản cho ${nNone} sale ở trên trước` : `Lưu shop cho ${rows.length} sale${S.plPending ? ` + ${S.plPending.length} shop PMH` : ''}`}</button><span class="muted small" id="sprog" style="align-self:center"></span></div>`;
    bindMapper(box, shopPreview);
    if ($('#spw')) $('#spw').oninput = e => { S.shopPw = e.target.value; };
    $('#sgo').onclick = async () => {
      if (nNew && (S.shopPw || '').length < 6) return toast('Mật khẩu tối thiểu 6 ký tự', { error: true });
      $('#sgo').disabled = true;
      try {
        for (const r of rows) {
          $('#sprog').textContent = `Đang lưu ${r.saleName}…`;
          if (r.how === 'new') { await Api.saveUser({ username: r.un, full_name: r.saleName, role: 'sale', password: S.shopPw, active: true }); aliasSet(r.saleName, ''); }
          // tách shop theo kênh: TGD / ĐMX → MWG, còn lại → OTHER
          const byCh = { mwg: [], other: [] }; for (const x of r.shops) byCh[isMwgShop(x.name) ? 'mwg' : 'other'].push(x);
          if (byCh[S.pmhCh].length || !byCh[other].length) await Api.shopsSet(r.un, byCh[S.pmhCh], S.pmhCh);
          if (byCh[other].length) await Api.shopsSet(r.un, byCh[other], other);
        }
        commitAliases(map);
        let pmhMsg = '';
        if (S.plPending) { $('#sprog').textContent = 'Đang lưu shop áp dụng PMH…'; await Api.pmhShops(S.plPending); pmhMsg = ` + ${S.plPending.length} shop PMH`; S.plPending = null; }
        S.shopTxt = ''; toast(`Đã lưu shop cho ${rows.length} sale${moved.length ? ` (${moved.length} shop vào ${chName(other)})` : ''}${pmhMsg}`); pmhAdmin();
      } catch (e) { fail(e); $('#sgo').disabled = false; $('#sprog').textContent = ''; }
    };
  }

  /* ================= SALE ================= */
  async function loadSale() {
    try { S.tasks = await Api.saleTasks(); if (S.mod === 'imei') renderSale(); remind(); }
    catch (e) { if (S.mod !== 'imei') return; $('#main').innerHTML = `<div class="empty">${esc(e.message)}<br><br><button class="btn" id="rt">Thử lại</button></div>`; $('#rt').onclick = loadSale; }
  }
  function renderSale() {
    $('#main').innerHTML = `<div id="sum"></div><div id="zhint"></div>
      <div class="tabs" id="tabs"></div>
      <div style="margin-top:12px"><input type="search" id="q" placeholder="Tìm IMEI, shop, model…" value="${esc(S.q)}"></div>
      <div id="list"></div>`;
    $('#q').oninput = e => { S.q = e.target.value; renderList(); };
    renderSummary(); renderTabs(); renderList(); refreshZaloHint();
  }
  function renderSummary() {
    const c = counts(S.tasks);
    let alert;
    if (c.late) alert = `<div class="alert bad"><span>⚠️</span><div><b>Còn ${c.late} IMEI quá hạn chưa chấm</b>${c.today ? `<br>và ${c.today} IMEI cần chấm hôm nay` : ''}</div>${notifyBtn()}</div>`;
    else if (c.today) alert = `<div class="alert mid"><span>🔔</span><div><b>Hôm nay cần chấm ${c.today} IMEI</b></div>${notifyBtn()}</div>`;
    else alert = `<div class="alert good"><span>✅</span><div><b>Đã chấm đủ — không còn IMEI cần chấm</b>${c.next ? `<br>${c.next} IMEI lịch sắp tới` : ''}</div></div>`;
    const soon = soonCount(S.tasks);
    if (soon) alert = `<div class="alert bad"><span>⏰</span><div><b>${soon} IMEI sắp hết hạn chấm sau active</b> (còn ≤ 2 ngày) — chấm ngay!</div></div>` + alert;
    const st = (k, label) => `<button class="stat ${k}${S.view === k ? ' on' : ''}" data-v="${k}"><b>${c[k]}</b><span>${label}</span></button>`;
    $('#sum').innerHTML = alert + `<div class="stats">${st('late', 'Quá hạn')}${st('today', 'Hôm nay')}${st('next', 'Sắp tới')}${st('done', 'Đã chấm (30 ngày)')}</div>`;
    $$('#sum .stat').forEach(b => b.onclick = () => { S.view = b.dataset.v; renderSummary(); renderTabs(); renderList(); });
    const nb = $('#sum [data-notify]'); if (nb) nb.onclick = () => enableNotify(true);
    updateBadge(c.late + c.today);
  }
  const notifyBtn = () => ('Notification' in window && Notification.permission === 'default') ? '<button class="btn sm" data-notify>Bật nhắc</button>' : '';
  function renderTabs() {
    const T = [['todo', 'Cần chấm'], ['next', 'Sắp tới'], ['done', 'Đã chấm'], ['all', 'Tất cả']];
    const nSoon = soonCount(S.tasks); if (nSoon || S.view === 'dl') T.unshift(['dl', `⏰ Sắp hết hạn (${nSoon})`]);
    $('#tabs').innerHTML = T.map(([k, t]) => `<button class="tab${S.view === k ? ' on' : ''}" data-v="${k}">${t}</button>`).join('');
    $$('#tabs .tab').forEach(b => b.onclick = () => { S.view = b.dataset.v; renderSummary(); renderTabs(); renderList(); });
  }
  function viewFilter(t) {
    const s = status(t);
    if (S.view === 'dl') { const d = dlInfo(t); return !!(d && d.soon); }
    return S.view === 'all' || S.view === s || (S.view === 'todo' && (s === 'late' || s === 'today'));
  }
  function renderList() {
    const q = S.q.trim().toLowerCase();
    let list = S.tasks.filter(t => viewFilter(t) && (!q || (t.imei + ' ' + (t.shop || '') + ' ' + (t.model || '')).toLowerCase().includes(q)));
    if (S.view === 'done') list = list.slice().sort((a, b) => b.date.localeCompare(a.date));
    if (!list.length) {
      const msg = { todo: 'Không còn IMEI nào cần chấm. Tốt lắm!', next: 'Chưa có lịch chấm sắp tới.', done: 'Chưa có IMEI nào đã chấm trong 30 ngày.', late: 'Không có IMEI quá hạn.', today: 'Hôm nay không còn IMEI cần chấm.' }[S.view] || 'Không có dữ liệu.';
      $('#list').innerHTML = `<div class="empty">${q ? 'Không tìm thấy kết quả.' : msg}</div>`; return;
    }
    const days = new Map();
    for (const t of list) { if (!days.has(t.date)) days.set(t.date, new Map()); const sh = days.get(t.date); const k = grp(t); if (!sh.has(k)) sh.set(k, []); sh.get(k).push(t); }
    let h = '';
    for (const [date, shops] of days) {
      const dayAll = S.tasks.filter(t => t.date === date), dn = dayAll.filter(t => t.done).length;
      const st = dn === dayAll.length ? 'done' : (dayDiff(date) < 0 ? 'late' : dayDiff(date) === 0 ? 'today' : 'next');
      h += `<section class="day"><div class="day-h"><h2>${wd(date)}, ${fmtDate(date)}</h2><span class="pill ${st}">${st === 'done' ? 'Đã chấm xong' : rel(date)}</span><span class="muted small">${dn}/${dayAll.length} đã chấm</span></div>`;
      for (const [shop, items] of shops) {
        const key = date + '|' + shop;
        h += `<div class="shop" data-key="${esc(key)}"><div class="shop-h"><b>${esc(shop)}</b><span class="small muted" data-cnt></span>
          <button class="btn sm" data-all="${esc(key)}">Chấm cả shop</button></div>`;
        for (const t of items) {
          h += `<label class="item${t.done ? ' is-done' : ''}" data-id="${t.id}">
            <input type="checkbox" class="chk" data-id="${t.id}" ${t.done ? 'checked' : ''} ${t.locked ? 'disabled title="Chưa đến ngày chấm"' : ''} aria-label="Đánh dấu đã chấm IMEI ${esc(t.imei)}">
            <div class="info"><div class="mono">${esc(t.imei)}</div>
            <div class="muted small" data-sub>${subLine(t)}</div></div>
            ${t.locked ? '<span class="small muted">Chưa đến ngày</span>' : `<button type="button" class="btn sm ghost" data-copy="${esc(t.imei)}" aria-label="Sao chép IMEI">Sao chép</button>`}</label>`;
        }
        h += '</div>';
      }
      h += '</section>';
    }
    $('#list').innerHTML = h;
    $$('#list .shop').forEach(updateShop);
    $$('#list [data-copy]').forEach(b => b.onclick = e => { e.preventDefault(); copy(b.dataset.copy); });
    $$('#list .chk').forEach(c => c.onchange = () => toggle([+c.dataset.id], c.checked));
    $$('#list [data-all]').forEach(b => b.onclick = async () => {
      const [date, shop] = b.dataset.all.split('|');
      const ids = S.tasks.filter(t => t.date === date && grp(t) === shop && !t.done && !t.locked).map(t => t.id);
      if (!ids.length) return;
      if (await confirmBox('Chấm cả shop?', `Đánh dấu ${ids.length} IMEI của ${shop} ngày ${fmtDate(date)} là ĐÃ CHẤM.`, 'Đánh dấu')) toggle(ids, true);
    });
  }
  const subLine = t => [t.model, t.shop && t.channel ? t.channel : '', t.active_date ? 'Active ' + fmtDate(t.active_date) : '', t.note, t.done ? `Đã chấm ${fmtTime(t.done_at)}` : '']
    .filter(Boolean).map(esc).concat(dlPill(t) || []).join(' · ');
  function updateShop(el) {
    const [date, shop] = el.dataset.key.split('|');
    const all = S.tasks.filter(t => t.date === date && grp(t) === shop), dn = all.filter(t => t.done).length;
    $('[data-cnt]', el).textContent = `${dn}/${all.length}`;
    $('[data-all]', el).classList.toggle('hide', dn === all.length || all.every(t => t.done || t.locked));
  }
  async function toggle(ids, done) {
    const set = new Set(ids), prev = [];
    for (const t of S.tasks) if (set.has(t.id)) { prev.push([t, t.done, t.done_at]); t.done = done; t.done_at = done ? new Date().toISOString() : null; }
    paint(ids);
    try {
      await Api.setDone(ids, done);
      const label = ids.length === 1 ? `IMEI ${prev[0][0].imei}` : `${ids.length} IMEI`;
      toast(done ? `Đã chấm ${label}` : `Bỏ đánh dấu ${label}`, { action: 'Hoàn tác', onAction: () => toggle(ids, !done) });
    } catch (e) {
      for (const [t, d, a] of prev) { t.done = d; t.done_at = a; }
      paint(ids); fail(e);
    }
  }
  function paint(ids) {
    for (const id of ids) {
      const t = S.tasks.find(x => x.id === id), row = $(`#list .item[data-id="${id}"]`);
      if (!t || !row) continue;
      row.classList.toggle('is-done', t.done); $('.chk', row).checked = t.done; $('[data-sub]', row).innerHTML = subLine(t);
    }
    $$('#list .shop').forEach(updateShop);
    renderSummary(); remindTitle();
  }

  /* ---------- nhắc chấm ---------- */
  function pendingCount() { const c = counts(S.tasks); return c.late + c.today; }
  function updateBadge(n) {
    document.title = n ? `(${n}) OPPO BN-LS` : 'OPPO BN-LS';
    if ('setAppBadge' in navigator) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
  }
  function remindTitle() { updateBadge(pendingCount()); }
  async function enableNotify(fromUser) {
    if (!('Notification' in window)) { toast('Trình duyệt này không hỗ trợ thông báo', { error: true }); return; }
    const p = await Notification.requestPermission();
    if (p === 'granted') { toast('Đã bật thông báo nhắc chấm'); renderSummary(); remind(true); }
    else if (fromUser) toast('Thông báo đang bị chặn — mở cài đặt trình duyệt để cho phép', { error: true, ms: 6000 });
  }
  async function remind(force) {
    if (!S.user || S.user.role !== 'sale') return;
    const c = counts(S.tasks), n = c.late + c.today;
    updateBadge(n);
    if (!n || !('Notification' in window) || Notification.permission !== 'granted') return;
    const key = 'imei_last_remind_' + S.user.username, last = +ls.get(key) || 0;
    if (!force && Date.now() - last < (cfg.remindEveryMinutes || 120) * 60e3) return;
    ls.set(key, String(Date.now()));
    const body = c.late ? `${c.late} IMEI quá hạn${c.today ? `, ${c.today} IMEI cần chấm hôm nay` : ''} — chấm ngay nhé!` : `Hôm nay bạn cần chấm ${c.today} IMEI.`;
    const opts = { body, icon: 'icon.svg', badge: 'icon.svg', tag: 'imei-remind', renotify: true };
    try {
      const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
      if (reg) await reg.showNotification('Nhắc chấm IMEI', opts); else new Notification('Nhắc chấm IMEI', opts);
    } catch (e) {}
  }
  async function refreshSale() {
    if (!S.user || S.user.role !== 'sale') return;
    try {
      S.tasks = await Api.saleTasks();
      if ($('#list') && !document.querySelector('.modal-bg')) { renderSummary(); renderTabs(); renderList(); }
      remind();
    } catch (e) {}
  }
  setInterval(refreshSale, 15 * 60e3);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshSale(); });

  /* ================= QUẢN LÝ ================= */
  const userName = un => { const u = S.users.find(x => x.username === un); return u && u.full_name ? u.full_name : un; };
  async function loadAdmin() {
    try {
      [S.users, S.all, S.group, S.dupRows] = await Promise.all([Api.users(), Api.adminTasks(S.f), Api.zaloGroup('status').catch(() => null), Api.duplicateImeis().catch(() => [])]);
      S.dupN = new Map(); for (const t of S.dupRows) S.dupN.set(t.imei, (S.dupN.get(t.imei) || 0) + 1);
      if (S.mod !== 'imei') return;
      S.sel.clear(); renderAdmin();
    } catch (e) { if (S.mod !== 'imei') return; $('#main').innerHTML = `<div class="empty">${esc(e.message)}<br><br><button class="btn" id="rt">Thử lại</button></div>`; $('#rt').onclick = loadAdmin; }
  }
  function renderAdmin() {
    const T = [['overview', 'Tổng quan'], ['list', 'Danh sách IMEI'], ['import', 'Nhập file'], ['recon', 'Đối chiếu báo cáo'], ['users', 'Tài khoản']];
    $('#main').innerHTML = `<div class="tabs" id="at">${T.map(([k, t]) => `<button class="tab${S.tab === k ? ' on' : ''}" data-t="${k}">${t}</button>`).join('')}</div><div id="ab"></div>`;
    $$('#at .tab').forEach(b => b.onclick = () => { S.tab = b.dataset.t; renderAdmin(); });
    ({ overview: renderOverview, list: renderAList, import: renderImport, recon: renderRecon, users: renderUsers })[S.tab]();
  }
  /* Chọn theo tháng */
  const ym = d => d.slice(0, 7);
  const monthRange = m => { const [y, mo] = m.split('-').map(Number); return { from: `${m}-01`, to: Api.ymd(new Date(y, mo, 0)) }; };
  const shiftMonth = (m, n) => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
  function setMonth(m) { Object.assign(S.f, monthRange(m)); }
  function rangeBar() {
    const cur = ym(S.f.from), now = ym(Api.today());
    const opts = []; for (let n = -12; n <= 3; n++) opts.push(shiftMonth(now, n));
    if (!opts.includes(cur)) opts.push(cur);
    opts.sort().reverse();
    return `<div class="card"><div class="row" style="align-items:center">
      <button class="btn" data-mv="-1" aria-label="Tháng trước">‹</button>
      <div style="flex:0 1 220px"><select id="fm" aria-label="Chọn tháng">${opts.map(m => `<option value="${m}" ${m === cur ? 'selected' : ''}>Tháng ${m.slice(5)}/${m.slice(0, 4)}${m === now ? ' (tháng này)' : ''}</option>`).join('')}</select></div>
      <button class="btn" data-mv="1" aria-label="Tháng sau">›</button>
      ${cur !== now ? '<button class="btn" data-mv="0">Về tháng này</button>' : ''}
    </div></div>`;
  }
  function bindRange() {
    $('#fm').onchange = e => { setMonth(e.target.value); S.f.day = ''; loadAdmin(); };
    $$('[data-mv]').forEach(b => b.onclick = () => {
      const n = +b.dataset.mv;
      setMonth(n === 0 ? ym(Api.today()) : shiftMonth(ym(S.f.from), n)); S.f.day = ''; loadAdmin();
    });
  }

  /* ---------- Quản lý nhắc sale ---------- */
  const zaloOf = un => (S.users.find(u => u.username === un) || {}).zalo;
  function reminderText(un) {
    const td = Api.today(), list = S.all.filter(t => t.sale === un && !t.done && t.date <= td);
    if (!list.length) return '';
    const g = new Map();
    for (const t of list) { const k = t.date + '|' + grp(t); if (!g.has(k)) g.set(k, []); g.get(k).push(t); }
    let txt = `🔔 NHẮC CHẤM IMEI – ${fmtDate(td)}\nChào ${userName(un)}, bạn còn ${list.length} IMEI chưa chấm:\n`;
    for (const [k, items] of [...g].sort((a, b) => a[0].localeCompare(b[0]))) {
      const [d, shop] = k.split('|'), dl = items.map(dlInfo).filter(Boolean).sort((a, b) => a.n - b.n)[0];
      txt += `\n${d < td ? '⚠️ Quá hạn' : '📅 Hôm nay'} ${fmtDate(d).slice(0, 5)} · ${shop}: ${items.length} IMEI` + (dl ? `\n   ⏰ ${dl.txt}` : '');
      if (list.length <= 15) txt += '\n   ' + items.map(t => t.imei).join('\n   ');
    }
    return txt + `\n\n👉 Chấm xong nhớ tích "đã chấm" trong app: ${location.origin}${location.pathname}`;
  }
  async function remindSales(users) {
    if (!users.length) return;
    let res;
    try { res = await Api.remind(users); } catch (e) { return fail(e); }
    if (res.group) { toast(res.sent.length ? `Đã đăng nhắc lên nhóm Zalo (${res.sent.length} sale)` : 'Không có ai cần nhắc'); return; }
    const manual = res.not_linked || [];
    const parts = [];
    if (res.sent.length) parts.push(`✅ Bot đã gửi nhắc cho: <b>${res.sent.map(u => esc(userName(u))).join(', ')}</b>`);
    if ((res.nothing || []).length) parts.push(`👍 Đã chấm đủ, không cần nhắc: ${res.nothing.map(u => esc(userName(u))).join(', ')}`);
    if (!manual.length) { toast(res.sent.length ? `Đã gửi nhắc qua Zalo cho ${res.sent.length} sale` : 'Không có ai cần nhắc'); if (!res.sent.length && parts.length) toast(parts.join(' ').replace(/<[^>]+>/g, '')); return; }
    modal(`<h3>Nhắc chấm IMEI</h3>${parts.map(p => `<p>${p}</p>`).join('')}
      <p>⚠️ <b>${manual.length} sale chưa liên kết Zalo với bot</b> — anh sao chép tin dưới đây và gửi qua Zalo cá nhân:</p>
      ${manual.map(u => `<div class="card" style="margin-top:8px;padding:12px"><div class="row" style="align-items:center"><b>${esc(userName(u))}</b>
        <button class="btn sm primary" data-cp="${esc(u)}" style="flex:0 0 auto">Sao chép tin nhắc</button></div>
        <pre class="small" style="white-space:pre-wrap;margin:8px 0 0;max-height:160px;overflow:auto">${esc(reminderText(u))}</pre></div>`).join('')}
      <p class="muted small">Nhắc sale liên kết Zalo một lần (web → menu ☰ → Nhận nhắc qua Zalo) để lần sau bot tự nhắc.</p>
      <div class="acts"><button class="btn" data-x>Đóng</button></div>`, (m, close) => {
      m.querySelector('[data-x]').onclick = close;
      m.querySelectorAll('[data-cp]').forEach(b => b.onclick = () => copy(reminderText(b.dataset.cp)));
    });
  }

  function renderOverview() {
    const c = counts(S.all);
    const bySale = new Map(), byDate = new Map();
    for (const t of S.all) {
      const s = status(t);
      if (!bySale.has(t.sale)) bySale.set(t.sale, { total: 0, done: 0, today: 0, late: 0, next: 0, soon: 0 });
      if (!byDate.has(t.date)) byDate.set(t.date, { total: 0, done: 0 });
      const a = bySale.get(t.sale), b = byDate.get(t.date);
      a.total++; a[s === 'done' ? 'done' : s]++; b.total++; if (t.done) b.done++;
      const dl = dlInfo(t); if (dl && dl.soon) a.soon++;
    }
    const sales = [...bySale].sort((x, y) => (y[1].late - x[1].late) || (y[1].today - x[1].today) || x[0].localeCompare(y[0]));
    $('#ab').innerHTML = rangeBar() + `
      <div class="stats">
        <div class="stat"><b>${c.total}</b><span>Tổng IMEI giao</span></div>
        <div class="stat done"><b>${c.done}</b><span>Đã chấm (${pct(c.done, c.total)}%)</span></div>
        <div class="stat today"><b>${c.today}</b><span>Hôm nay chưa chấm</span></div>
        <div class="stat late"><b>${c.late}</b><span>Quá hạn chưa chấm</span></div>
      </div>
      ${soonCount(S.all) ? `<div class="alert bad"><span>⏰</span><div><b>${soonCount(S.all)} IMEI chưa chấm sắp hết / đã quá hạn chấm sau active</b> (hạn ${DL} ngày kể từ ngày sau active)</div><button class="btn sm" id="goSoon">Xem</button></div>` : ''}
      <div class="card"><div class="row" style="align-items:center;margin-bottom:6px"><h3 style="margin:0">Tiến độ theo Sale</h3>
        ${sales.some(([, a]) => a.late + a.today) ? '<button class="btn sm primary" id="remindAll" style="flex:0 0 auto">🔔 Nhắc tất cả sale chưa chấm</button>' : ''}</div>
        ${sales.length ? `<div class="tbl-wrap"><table>
        <thead><tr><th>Sale</th><th></th><th class="num">Tổng</th><th class="num">Đã chấm</th><th class="num">Hôm nay chưa chấm</th><th class="num">Quá hạn</th><th class="num">Sắp tới</th><th class="num">Sắp hết hạn active</th><th>Tiến độ</th></tr></thead>
        <tbody>${sales.map(([un, a]) => `<tr class="click${a.late ? ' bad-row' : ''}" data-sale="${esc(un)}"><td><b>${esc(userName(un))}</b> <span class="muted small">${esc(un)}</span></td>
          <td>${a.late + a.today ? `<button class="btn sm" data-remind="${esc(un)}" title="${S.group && S.group.set ? 'Đăng nhắc lên nhóm Zalo' : zaloOf(un) ? 'Gửi nhắc qua bot Zalo' : 'Chưa liên kết Zalo — soạn sẵn tin để anh tự gửi'}">🔔 Nhắc${S.group && S.group.set || zaloOf(un) ? '' : ' (chưa Zalo)'}</button>` : ''}</td>
          <td class="num">${a.total}</td><td class="num">${a.done}</td><td class="num">${a.today}</td><td class="num">${a.late}</td><td class="num">${a.next}</td><td class="num">${a.soon || ''}</td><td>${progHtml(a.done, a.total)}</td></tr>`).join('')}</tbody>
      </table></div><p class="muted small">Bấm vào một Sale để xem chi tiết IMEI.</p>` : '<div class="empty">Chưa có IMEI trong khoảng ngày này. Vào tab “Nhập file” để tải lên.</div>'}</div>
      ${byDate.size ? `<div class="card"><h3>Tiến độ theo ngày</h3><div class="tbl-wrap"><table>
        <thead><tr><th>Ngày</th><th class="num">Tổng</th><th class="num">Đã chấm</th><th class="num">Chưa chấm</th><th>Tiến độ</th></tr></thead>
        <tbody>${[...byDate].sort((a, b) => a[0].localeCompare(b[0])).map(([d, b]) => `<tr class="click" data-date="${d}"><td>${wd(d)}, ${fmtDate(d)} <span class="muted small">${rel(d)}</span></td>
          <td class="num">${b.total}</td><td class="num">${b.done}</td><td class="num">${b.total - b.done}</td><td>${progHtml(b.done, b.total)}</td></tr>`).join('')}</tbody>
      </table></div></div>` : ''}`;
    bindRange();
    if ($('#goSoon')) $('#goSoon').onclick = () => { S.f.sale = ''; S.f.st = 'dl'; S.f.q = ''; S.f.day = ''; S.tab = 'list'; renderAdmin(); };
    $$('#ab [data-remind]').forEach(b => b.onclick = e => { e.stopPropagation(); remindSales([b.dataset.remind]); });
    if ($('#remindAll')) $('#remindAll').onclick = () => remindSales(sales.filter(([, a]) => a.late + a.today).map(([un]) => un));
    $$('#ab tr[data-sale]').forEach(r => r.onclick = () => { S.f.sale = r.dataset.sale; S.f.st = ''; S.f.q = ''; S.f.day = ''; S.tab = 'list'; renderAdmin(); });
    $$('#ab tr[data-date]').forEach(r => r.onclick = () => { S.f.q = ''; S.f.sale = ''; S.f.st = ''; S.f.day = r.dataset.date; S.tab = 'list'; renderAdmin(); });
  }

  /* Xoá IMEI dư: mỗi IMEI giữ 1 dòng — có dòng đã chấm thì giữ dòng đã chấm (xoá các dòng chưa chấm);
     chưa dòng nào chấm thì giữ dòng ngày chấm sớm nhất. Không bao giờ xoá dòng đã chấm. */
  function planDuplicates() {
    const groups = new Map();
    for (const t of S.dupRows || []) { if (!groups.has(t.imei)) groups.set(t.imei, []); groups.get(t.imei).push(t); }
    const plan = [];
    for (const [imei, rows] of groups) {
      const sorted = rows.slice().sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
      const done = sorted.filter(t => t.done);
      const keep = done.length ? done : [sorted[0]];
      const del = sorted.filter(t => !t.done && !keep.includes(t));
      if (del.length) plan.push({ imei, keep, del });
    }
    return plan;
  }
  function cleanDuplicates() {
    const plan = planDuplicates(), nDel = plan.reduce((n, g) => n + g.del.length, 0);
    if (!nDel) { toast('Không có dòng dư chưa chấm để xoá'); return; }
    const cell = t => `${fmtDate(t.date)}${t.done ? ' <span class="pill done">Đã chấm</span>' : ''}`;
    modal(`<h3>🧹 Xoá IMEI dư</h3>
      <p>Giữ <b>${plan.reduce((n, g) => n + g.keep.length, 0)}</b> dòng, xoá <b style="color:var(--danger)">${nDel}</b> dòng dư <b>chưa chấm</b> của ${plan.length} IMEI. Dòng đã chấm không bị xoá.</p>
      <div class="tbl-wrap" style="max-height:45vh;overflow:auto;margin:0"><table><thead><tr><th>IMEI</th><th>Sale</th><th>Giữ</th><th>Xoá</th></tr></thead><tbody>
        ${plan.map(g => `<tr><td class="mono">${esc(g.imei)}</td><td>${esc(userName(g.keep[0].sale))}</td><td>${g.keep.map(cell).join('<br>')}</td><td style="color:var(--danger)">${g.del.map(cell).join('<br>')}</td></tr>`).join('')}
      </tbody></table></div>
      <div class="acts"><button class="btn" data-x>Huỷ</button><button class="btn danger" data-ok>Xoá ${nDel} dòng dư</button></div>`, (m, close) => {
      m.querySelector('[data-x]').onclick = close;
      m.querySelector('[data-ok]').onclick = async () => {
        const ok = m.querySelector('[data-ok]'); ok.disabled = true; ok.textContent = 'Đang xoá…';
        try { const n = await Api.deleteTasks(plan.flatMap(g => g.del.map(t => t.id))); close(); toast(`Đã xoá ${n} dòng IMEI dư`); S.sel.clear(); loadAdmin(); }
        catch (e) { close(); fail(e); }
      };
    });
  }
  function filtered() {
    const q = S.f.q.trim().toLowerCase();
    if (S.f.st === 'over') {
      const rows = overloads(S.all).flatMap(g => g.rows);
      return rows.filter(t => (!S.f.sale || t.sale === S.f.sale) && (!q || (t.imei + ' ' + (t.shop || '') + ' ' + (t.model || '')).toLowerCase().includes(q)));
    }
    if (S.f.st === 'dup') return (S.dupRows || []).filter(t => (!S.f.sale || t.sale === S.f.sale)
      && (!q || (t.imei + ' ' + (t.shop || '') + ' ' + (t.model || '')).toLowerCase().includes(q)));
    return S.all.filter(t => (!S.f.sale || t.sale === S.f.sale) && (!S.f.day || t.date === S.f.day)
      && (!S.f.st || (S.f.st === 'pending' ? !t.done : S.f.st === 'dl' ? (d => !!(d && d.soon))(dlInfo(t)) : status(t) === S.f.st))
      && (!q || (t.imei + ' ' + (t.shop || '') + ' ' + (t.model || '')).toLowerCase().includes(q)));
  }
  function renderAList() {
    const ov = overloads(S.all);
    const sales = [...new Set(S.all.map(t => t.sale))].sort();
    if (S.f.sale && !sales.includes(S.f.sale)) sales.unshift(S.f.sale);
    $('#ab').innerHTML = rangeBar() + `<div class="card"><div class="row">
        <div><label class="f">Sale</label><select id="fs"><option value="">Tất cả sale</option>${sales.map(s => `<option value="${esc(s)}" ${S.f.sale === s ? 'selected' : ''}>${esc(userName(s))} (${esc(s)})</option>`).join('')}</select></div>
        <div><label class="f">Trạng thái</label><select id="fst">${[['', 'Tất cả'], ['pending', 'Chưa chấm'], ['late', 'Quá hạn'], ['today', 'Hôm nay chưa chấm'], ['next', 'Sắp tới'], ['dl', 'Sắp hết hạn active (≤2 ngày)'], ['done', 'Đã chấm'], ['dup', '⚠️ IMEI trùng (mọi tháng)'], ['over', `🚦 Quá ${MAXCH} máy/kênh/ngày`]].map(([v, t]) => `<option value="${v}" ${S.f.st === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
        <div><label class="f">Tìm kiếm</label><input type="search" id="fq" placeholder="IMEI, shop, model" value="${esc(S.f.q)}"></div>
      </div>${S.f.day ? `<div style="margin-top:10px" class="chips"><span class="chip">Ngày ${fmtDate(S.f.day)} <button class="btn sm ghost" id="clrDay" aria-label="Bỏ lọc ngày">✕</button></span></div>` : ''}
      <div class="row" style="margin-top:12px">
        <button class="btn" id="bDate">📅 Đổi ngày chấm</button><button class="btn" id="bSale">👤 Đổi sale</button><button class="btn" id="bDone">Đánh dấu đã chấm</button><button class="btn" id="bUndo">Bỏ đánh dấu</button>
        <button class="btn danger" id="bDel">Xoá</button><button class="btn primary" id="bExp">Xuất Excel</button>
        <span class="muted small" id="selInfo" style="align-self:center"></span>
      </div></div>
      ${S.dupN && S.dupN.size ? `<div class="alert bad"><span>⚠️</span><div><b>Có ${S.dupN.size} IMEI bị trùng</b> (${S.dupRows.length} dòng) — các dòng tô đỏ. Bấm <b>🧹 Xoá IMEI dư</b> để giữ 1 dòng đúng cho mỗi IMEI (dòng đã chấm được giữ nguyên).</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-left:auto">${S.f.st === 'dup' ? '' : '<button class="btn sm" id="goDup">Lọc IMEI trùng</button>'}<button class="btn sm danger" id="cleanDup">🧹 Xoá IMEI dư</button></div></div>` : ''}
      ${ov.length ? `<div class="alert bad"><span>🚦</span><div style="flex:1"><b>${ov.length} nhóm vượt ${MAXCH} máy/kênh/ngày</b> — 1 sale không chấm quá ${MAXCH} máy cùng kênh trong 1 ngày. Bấm <b>📅 Rời ngày</b> để chuyển máy dư sang ngày khác.
        <div class="over-list">${ov.map((g, i) => `<div>${overLine(g)} <button class="btn sm" data-ovm="${i}">📅 Rời ngày</button></div>`).join('')}</div></div>
        ${S.f.st === 'over' ? '' : '<div style="margin-left:auto"><button class="btn sm" id="goOver">Lọc dòng quá tải</button></div>'}</div>` : ''}
      <div class="card"><div class="tbl-wrap" id="ltbl"></div></div>`;
    if ($('#goOver')) $('#goOver').onclick = () => { S.f.st = 'over'; S.f.day = ''; S.sel.clear(); renderAList(); };
    $$('[data-ovm]').forEach(b => b.onclick = () => moveOverload(ov[+b.dataset.ovm]));
    if ($('#goDup')) $('#goDup').onclick = () => { S.f.st = 'dup'; S.f.day = ''; S.sel.clear(); renderAList(); };
    if ($('#cleanDup')) $('#cleanDup').onclick = cleanDuplicates;
    bindRange();
    $('#fs').onchange = e => { S.f.sale = e.target.value; S.showN = 200; S.sel.clear(); renderATable(); };
    $('#fst').onchange = e => { S.f.st = e.target.value; S.showN = 200; S.sel.clear(); renderATable(); };
    $('#fq').oninput = e => { S.f.q = e.target.value; S.showN = 200; renderATable(); };
    if ($('#clrDay')) $('#clrDay').onclick = () => { S.f.day = ''; renderAList(); };
    const act = async (fn) => { const ids = [...S.sel]; if (!ids.length) { toast('Chọn ít nhất một IMEI (ô vuông đầu dòng)', { error: true }); return; } await fn(ids); };
    $('#bDate').onclick = () => act(ids => editTaskDate(ids));
    $('#bSale').onclick = () => act(ids => editTaskSale(ids));
    $('#bDone').onclick = () => act(async ids => { try { await Api.setDone(ids, true); toast(`Đã đánh dấu ${ids.length} IMEI`); loadAdmin(); } catch (e) { fail(e); } });
    $('#bUndo').onclick = () => act(async ids => { try { await Api.setDone(ids, false); toast(`Đã bỏ đánh dấu ${ids.length} IMEI`); loadAdmin(); } catch (e) { fail(e); } });
    $('#bDel').onclick = () => act(async ids => {
      if (!await confirmBox('Xoá IMEI?', `Xoá vĩnh viễn ${ids.length} IMEI đã chọn khỏi danh sách phân công.`, 'Xoá', true)) return;
      try { await Api.deleteTasks(ids); toast(`Đã xoá ${ids.length} IMEI`); loadAdmin(); } catch (e) { fail(e); }
    });
    $('#bExp').onclick = exportExcel;
    renderATable();
  }
  function moveOverload(g) {
    const need = g.rows.length - MAXCH;
    const pick = g.rows.filter(t => !t.done).sort((a, b) => b.id - a.id).slice(0, need);
    if (!pick.length) { toast('Các máy trong nhóm này đều đã chấm — không cần rời ngày'); return; }
    const lim = pick.map(t => t.active_date ? Api.addDays(t.active_date, DL) : null).filter(Boolean).sort()[0] || Api.addDays(g.date, 14);
    const cnt = d => S.all.filter(t => t.sale === g.sale && chKey(t) === g.ck && t.date === d).length;
    let best = null;
    for (let d = Api.addDays(g.date, 1); d <= lim; d = Api.addDays(d, 1)) if (d >= Api.today() && cnt(d) + pick.length <= MAXCH) { best = d; break; }
    if (!best) for (let d = Api.addDays(g.date, -1); d >= Api.today(); d = Api.addDays(d, -1)) if (cnt(d) + pick.length <= MAXCH) { best = d; break; }
    editTaskDate(pick.map(t => t.id), {
      date: best || Api.addDays(g.date, 1), max: lim,
      info: `<p>${overLine(g)}</p><p>Chuyển <b>${pick.length}</b> máy chưa chấm sang ngày khác:<br><span class="mono small">${pick.map(t => esc(t.imei)).join('<br>')}</span></p>
        ${pick.length < need ? `<p class="small" style="color:var(--warn)">Chỉ còn ${pick.length} máy chưa chấm để chuyển.</p>` : ''}
        ${best ? `<p class="small muted">Gợi ý ngày ${fmtDate(best)}: sale còn chỗ (≤ ${MAXCH} máy kênh này) và trong hạn chấm.</p>` : `<p class="small" style="color:var(--warn)">Không tìm được ngày trống trong hạn — anh chọn ngày khác hoặc giao bớt cho sale khác.</p>`}`
    });
  }
  // Quản lý giao lại IMEI cho sale khác (khi giao nhầm)
  function editTaskSale(ids) {
    const first = S.all.find(t => t.id === ids[0]), sales = S.users.filter(u => u.role === 'sale' && u.active);
    modal(`<h3>👤 Đổi sale</h3>
      <p>${ids.length === 1 ? `IMEI <b class="mono">${esc(first.imei)}</b> · ${esc([first.shop, first.channel].filter(Boolean).join(' · '))} · ngày ${fmtDate(first.date)} · đang giao cho <b>${esc(userName(first.sale))}</b>` : `<b>${ids.length}</b> IMEI đã chọn`}</p>
      <label class="f" for="nsl">Giao lại cho</label><select id="nsl">${sales.map(u => `<option value="${esc(u.username)}" ${first && u.username === first.sale ? 'selected' : ''}>${esc(u.full_name || u.username)} (${esc(u.username)})</option>`).join('')}</select>
      <p class="muted small" id="nsw"></p><div class="err" id="nse"></div>
      <div class="acts"><button class="btn" data-x>Huỷ</button><button class="btn primary" data-ok>Lưu</button></div>`, (m, close) => {
      const warn = () => {
        const un = $('#nsl', m).value, mv = ids.map(id => S.all.find(t => t.id === id)).filter(t => t && t.sale !== un), cnt = new Map();
        for (const t of mv) { const k = chKey(t) + '|' + t.date; cnt.set(k, (cnt.get(k) || 0) + 1); }
        const bad = [...cnt].map(([k, n]) => { const [ck, d] = k.split('|'); return [ck, d, n + S.all.filter(t => t.sale === un && chKey(t) === ck && t.date === d).length]; }).filter(x => x[2] > MAXCH);
        $('#nsw', m).innerHTML = bad.length ? `<span style="color:var(--bad)">⚠️ Sau khi đổi sẽ vượt ${MAXCH} máy/kênh/ngày: ${bad.map(([ck, d, n]) => `${esc(ck.toUpperCase())} ${fmtDate(d)} (${n} máy)`).join(', ')} — lưu xong dùng 📅 Rời ngày.</span>` : '';
      };
      $('#nsl', m).onchange = warn; warn();
      m.querySelector('[data-x]').onclick = close;
      m.querySelector('[data-ok]').onclick = async () => {
        const un = $('#nsl', m).value; if (!un) { $('#nse', m).textContent = 'Chọn sale'; return; }
        try { const r = await Api.setTaskSale(ids, un); close(); toast(`Đã giao lại ${r.updated} IMEI cho ${userName(un)}`, { ms: 5000 }); loadAdmin(); }
        catch (e) { $('#nse', m).textContent = e.message; }
      };
    });
  }
  // Quản lý sửa ngày chấm (opt: { date, max, info } khi rời ngày)
  function editTaskDate(ids, opt) {
    opt = opt || {};
    const first = S.all.find(t => t.id === ids[0]);
    modal(`<h3>${opt.info ? '📅 Rời ngày chấm' : 'Sửa ngày chấm'}</h3>
      ${opt.info ? opt.info : `<p>${ids.length === 1 ? `IMEI <b class="mono">${esc(first.imei)}</b> · ${esc(userName(first.sale))} · đang chấm ngày <b>${fmtDate(first.date)}</b>` : `<b>${ids.length}</b> IMEI đã chọn`}</p>`}
      <label class="f" for="nd">Ngày chấm mới</label><input type="date" id="nd" value="${opt.date || (first ? first.date : Api.today())}" ${opt.max ? `max="${opt.max}"` : ids.length === 1 && first && first.active_date ? `max="${Api.addDays(first.active_date, DL)}"` : ''}>
      ${ids.length === 1 && first && first.active_date ? `<p class="muted small">Active ${fmtDate(first.active_date)} → ngày chấm muộn nhất: <b>${fmtDate(Api.addDays(first.active_date, DL))}</b></p>` : `<p class="muted small">Ngày chấm không được sau ngày active + ${DL} ngày.</p>`}
      <div class="err" id="nde"></div>
      <div class="acts"><button class="btn" data-x>Huỷ</button><button class="btn primary" data-ok>Lưu ngày mới</button></div>`, (m, close) => {
      m.querySelector('[data-x]').onclick = close;
      m.querySelector('[data-ok]').onclick = async () => {
        const d = $('#nd', m).value; if (!d) { $('#nde', m).textContent = 'Chọn ngày chấm mới'; return; }
        const over = ids.map(id => S.all.find(t => t.id === id)).filter(t => t && t.active_date && d > Api.addDays(t.active_date, DL));
        if (over.length === ids.length) { $('#nde', m).textContent = `Ngày chấm không được sau hạn: ngày active + ${DL} ngày${over.length === 1 ? ` (hạn chót ${fmtDate(Api.addDays(over[0].active_date, DL))})` : ''}.`; return; }
        try {
          const r = await Api.setTaskDate(ids, d); close();
          toast(`Đã đổi ngày chấm ${r.updated} IMEI sang ${fmtDate(d)}${r.skipped ? ` · bỏ qua ${r.skipped} IMEI đã có lịch ngày đó` : ''}${r.over ? ` · bỏ qua ${r.over} IMEI vượt hạn active + ${DL}` : ''}`, { ms: 6000 });
          if (d < S.f.from || d > S.f.to) setMonth(ym(d));
          loadAdmin();
        } catch (e) { $('#nde', m).textContent = e.message; }
      };
    });
  }
  function renderATable() {
    const list = filtered(), shown = list.slice(0, S.showN);
    const allSel = list.length && list.every(t => S.sel.has(t.id));
    $('#ltbl').innerHTML = list.length ? `<table><thead><tr><th><input type="checkbox" class="chk" id="sa" ${allSel ? 'checked' : ''} aria-label="Chọn tất cả"></th>
      <th>Ngày chấm</th><th>Sale</th><th>Shop / Kênh</th><th>IMEI</th><th>Model</th><th>Ngày active</th><th>Hạn chấm</th><th>Trạng thái</th><th>Ngày giao</th><th>Chấm lúc</th></tr></thead><tbody>
      ${shown.map(t => { const s = status(t), dn = S.dupN ? S.dupN.get(t.imei) : 0; return `<tr${dn ? ' class="dup-row"' : ''}><td><input type="checkbox" class="chk" data-id="${t.id}" ${S.sel.has(t.id) ? 'checked' : ''} aria-label="Chọn"></td>
        <td>${fmtDate(t.date)} <button class="btn sm ghost" data-edate="${t.id}" title="Sửa ngày chấm" aria-label="Sửa ngày chấm">✎</button></td><td>${esc(userName(t.sale))} <button class="btn sm ghost" data-esale="${t.id}" title="Đổi sale" aria-label="Đổi sale">✎</button></td><td>${esc([t.shop, t.channel].filter(Boolean).join(' · '))}</td><td class="mono">${esc(t.imei)}${dn ? ` <span class="pill late">Trùng ×${dn}</span>` : ''}</td><td>${esc(t.model || '')}</td><td>${t.active_date ? fmtDate(t.active_date) : ''}</td><td>${dlPill(t)}</td>
        <td><span class="pill ${s}">${STATUS_TXT[s]}</span></td><td class="small">${t.created_at ? fmtTime(t.created_at) : ''}</td><td class="small muted">${fmtTime(t.done_at)}</td></tr>`; }).join('')}
      </tbody></table>${list.length > shown.length ? `<div style="text-align:center;margin-top:12px"><button class="btn" id="more">Hiện thêm (${list.length - shown.length} dòng nữa)</button></div>` : ''}`
      : '<div class="empty">Không có IMEI phù hợp bộ lọc.</div>';
    $('#selInfo').textContent = `${list.length} dòng · đã chọn ${S.sel.size}`;
    if ($('#sa')) $('#sa').onchange = e => { list.forEach(t => e.target.checked ? S.sel.add(t.id) : S.sel.delete(t.id)); renderATable(); };
    $$('#ltbl tbody .chk').forEach(c => c.onchange = () => { c.checked ? S.sel.add(+c.dataset.id) : S.sel.delete(+c.dataset.id); $('#selInfo').textContent = `${list.length} dòng · đã chọn ${S.sel.size}`; });
    if ($('#more')) $('#more').onclick = () => { S.showN += 500; renderATable(); };
    $$('#ltbl [data-edate]').forEach(b => b.onclick = () => editTaskDate([+b.dataset.edate]));
    $$('#ltbl [data-esale]').forEach(b => b.onclick = () => editTaskSale([+b.dataset.esale]));
  }
  function exportExcel() {
    if (!window.XLSX) { toast('Thư viện Excel chưa tải xong, thử lại sau giây lát', { error: true }); return; }
    const rows = filtered().map(t => ({ 'Ngày chấm': fmtDate(t.date), 'Mã sale': t.sale, 'Tên sale': userName(t.sale), 'Shop': t.shop || '', 'Kênh': t.channel || '', 'IMEI': t.imei,
      'Model': t.model || '', 'Ngày active': t.active_date ? fmtDate(t.active_date) : '', 'Hạn chấm': t.active_date ? fmtDate(Api.addDays(t.active_date, DL)) : '',
      'Còn (ngày)': (d => d ? d.n : '')(dlInfo(t)), 'Ghi chú': t.note || '', 'Trạng thái': STATUS_TXT[status(t)], 'Ngày giao': t.created_at ? fmtTime(t.created_at) : '', 'Thời gian chấm': fmtTime(t.done_at) }));
    if (!rows.length) { toast('Không có dữ liệu để xuất', { error: true }); return; }
    const ws = XLSX.utils.json_to_sheet(rows); ws['!cols'] = [{ wch: 11 }, { wch: 14 }, { wch: 22 }, { wch: 26 }, { wch: 16 }, { wch: 18 }, { wch: 16 }, { wch: 12 }, { wch: 16 }, { wch: 11 }, { wch: 14 }];
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Cham IMEI');
    XLSX.writeFile(wb, `cham-imei_${S.f.from}_${S.f.to}.xlsx`);
  }

  /* ---------- Nhập file ---------- */
  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/[^a-z0-9]/g, '');
  const slug = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().trim().replace(/\s+/g, '.').replace(/[^a-z0-9._-]/g, '');
  const FIELDS = [
    { k: 'imei', label: 'Cột IMEI *', keys: ['imei', 'imei1', 'soimei', 'serial', 'sn', 'imeiserial'] },
    { k: 'code', label: 'Cột Mã sale / tài khoản', keys: ['masale', 'manv', 'manhanvien', 'msnv', 'taikhoan', 'tendangnhap', 'username', 'user', 'idsale', 'codesale', 'salecode'] },
    { k: 'name', label: 'Cột Tên sale', keys: ['sale', 'tensale', 'nhanvien', 'tennhanvien', 'nguoicham', 'hoten', 'hovaten', 'salename', 'nv', 'nvsale'] },
    { k: 'date', label: 'Cột Ngày chấm', keys: ['ngaycham', 'ngay', 'date', 'ngayphancong', 'ngaychamcong', 'ngaychamimei', 'thoigian'] },
    { k: 'shop', label: 'Cột Shop', keys: ['shop', 'tenshop', 'cuahang', 'tencuahang', 'diemban', 'store', 'sieuthi', 'shopcham'] },
    { k: 'channel', label: 'Cột Kênh', keys: ['kenh', 'kenhban', 'channel', 'kenhphanphoi', 'hethong'] },
    { k: 'active', label: 'Cột Ngày active', keys: ['ngayactive', 'active', 'activedate', 'ngaykichhoat', 'kichhoat', 'ngayact'] },
    { k: 'model', label: 'Cột Model', keys: ['model', 'sanpham', 'tensanpham', 'tenmay', 'may', 'product', 'dongmay'] },
    { k: 'note', label: 'Cột Ghi chú', keys: ['ghichu', 'note', 'notes'] },
  ];
  function parseDate(v) {
    const mk = (y, m, d) => { y = +y; m = +m; d = +d; if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null; const dt = new Date(y, m - 1, d); return dt.getMonth() === m - 1 ? `${y}-${pad(m)}-${pad(d)}` : null; };
    if (v == null || v === '') return null;
    if (typeof v === 'number') { if (v > 30000 && v < 80000) { const p = XLSX.SSF.parse_date_code(v); return mk(p.y, p.m, p.d); } return null; }
    const s = String(v).trim(); let m;
    if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) return mk(m[1], m[2], m[3]);
    if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})\b/))) return mk(m[3].length === 2 ? '20' + m[3] : m[3], m[2], m[1]);
    if (/^\d{5}(\.\d+)?$/.test(s)) return parseDate(+s);
    return null;
  }
  const cleanImei = v => (typeof v === 'number' ? v.toFixed(0) : String(v == null ? '' : v)).replace(/[\s'"`]/g, '').replace(/\.0+$/, '');

  async function readFile(file) {
    const buf = await file.arrayBuffer();
    const isCsv = /\.(csv|txt)$/i.test(file.name);
    const wb = isCsv ? XLSX.read(new TextDecoder('utf-8').decode(buf), { type: 'string', raw: true }) : XLSX.read(buf, { type: 'array' });
    const sheets = wb.SheetNames.map(n => ({ name: n, aoa: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '', raw: true, blankrows: false }) })).filter(s => s.aoa.length);
    if (!sheets.length) throw new Error('File không có dữ liệu');
    return { file: file.name, sheets };
  }
  function buildSheet(sheet) {
    const aoa = sheet.aoa;
    const allKeys = FIELDS.flatMap(f => f.keys);
    const score = r => r.filter(c => { const n = norm(c); return n && n.length < 40 && (allKeys.includes(n) || allKeys.some(k => k.length >= 4 && n.includes(k))); }).length;
    let hi = 0, best = 0;
    aoa.slice(0, 20).forEach((r, i) => { const sc = score(r); if (sc > best) { best = sc; hi = i; } });
    const headers = aoa[hi].map((h, i) => String(h).trim() || `Cột ${i + 1}`);
    const rows = aoa.slice(hi + 1).filter(r => r.some(c => String(c).trim() !== ''));
    const map = {}, used = new Set(), nh = headers.map(norm);
    const order = ['imei', 'code', 'name', 'active', 'channel', 'date', 'shop', 'model', 'note'];
    for (const f of order.map(k => FIELDS.find(x => x.k === k))) {
      let i = nh.findIndex((h, j) => !used.has(j) && f.keys.includes(h));
      if (i < 0) i = nh.findIndex((h, j) => !used.has(j) && f.keys.some(k => k.length >= 4 && h.includes(k)));
      map[f.k] = i; if (i >= 0) used.add(i);
    }
    return { headers, rows, map, hi };
  }
  function computeImport() {
    const I = S.imp, { rows, map } = I.data, out = [], errors = [], seen = new Set(), smap = new Map(), newSales = new Map();
    let dup = 0, odd = 0, unmapped = 0;
    rows.forEach((r, i) => {
      const line = i + 2 + I.data.hi;
      const imei = map.imei >= 0 ? cleanImei(r[map.imei]) : '';
      const code = map.code >= 0 ? String(r[map.code]).trim() : '';
      const name = map.name >= 0 ? String(r[map.name]).trim() : '';
      // Gán vào tài khoản có sẵn: khớp đúng → đã nhớ → gợi ý; chỉ tạo mới khi anh chọn "+ Tạo tài khoản mới"
      const rawS = code || name, rs = resolveSale(rawS);
      if (imei && rawS) addMap(smap, rawS, rs);
      const date = map.date >= 0 ? (parseDate(r[map.date]) || (String(r[map.date]).trim() ? null : I.defDate)) : I.defDate;
      if (!imei) return errors.push(`Dòng ${line}: thiếu IMEI`);
      if (!rawS) return errors.push(`Dòng ${line}: thiếu Sale (IMEI ${imei})`);
      if (rs.how === 'none') { unmapped++; return; }
      const sale = rs.un;
      if (rs.how === 'new') newSales.set(sale, name || code);
      if (!date) return errors.push(`Dòng ${line}: ngày không hợp lệ “${map.date >= 0 ? r[map.date] : ''}”`);
      const act = map.active >= 0 ? parseDate(r[map.active]) : null;
      if (act && date > Api.addDays(act, DL)) return errors.push(`Dòng ${line}: IMEI ${imei} ngày chấm ${fmtDate(date)} vượt hạn (active ${fmtDate(act)} + ${DL} ngày = ${fmtDate(Api.addDays(act, DL))})`);
      const key = imei;   // mỗi IMEI chỉ 1 dòng
      if (seen.has(key)) { dup++; return; }
      seen.add(key);
      if (!/^\d{15}$/.test(imei)) odd++;
      const col = k => map[k] >= 0 ? String(r[map[k]]).trim() : '';
      out.push({ imei, sale, sale_name: rs.how === 'new' ? (name || code) : userName(sale), date, shop: col('shop'), model: col('model'), note: col('note'), channel: col('channel'),
        active_date: act });
    });
    return { out, errors, dup, odd, map: smap, unmapped, newSales };
  }
  function renderImport() {
    const mode = S.impMode || 'paste';
    $('#ab').innerHTML = `<div class="tabs" id="im">
        <button class="tab${mode === 'paste' ? ' on' : ''}" data-m="paste">Dán nhanh từ Excel</button>
        <button class="tab${mode === 'file' ? ' on' : ''}" data-m="file">Tải file Excel / CSV</button></div><div id="imBody"></div>`;
    $$('#im .tab').forEach(b => b.onclick = () => { S.impMode = b.dataset.m; renderImport(); });
    mode === 'paste' ? renderPaste() : renderFileImport();
  }

  /* --- Dán nhanh theo cột --- */
  const PCOLS = [['imei', 'IMEI *'], ['model', 'Model'], ['channel', 'Kênh'], ['sale', 'Sale'], ['date', 'Ngày chấm'], ['active', 'Ngày active']];
  const HEAD_WORDS = ['imei', 'soimei', 'model', 'sanpham', 'kenh', 'kenhban', 'channel', 'sale', 'tensale', 'masale', 'nhanvien', 'nv',
    'ngaycham', 'ngay', 'date', 'ngayactive', 'active', 'ngaykichhoat'];
  const freshPaste = () => ({ imei: '', model: '', channel: '', sale: '', date: '', active: '', defSale: '', defDate: Api.today(), createUsers: true, pw: '123456' });
  function splitLines(t) { const a = String(t || '').replace(/\r/g, '').split('\n'); while (a.length && a[a.length - 1].trim() === '') a.pop(); return a; }
  function pasteData() {
    const P = S.paste;
    const cols = Object.fromEntries(PCOLS.map(([k]) => [k, splitLines(P[k])]));
    // Dán nhiều cột liền nhau vào ô IMEI → tự tách theo thứ tự IMEI, Model, Kênh, Sale, Ngày chấm, Ngày active
    // Tách theo Tab (copy từ Excel) hoặc dấu | (bảng Claude gửi trong chat)
    if (cols.imei.some(l => l.includes('\t') || l.includes('|'))) {
      const parts = cols.imei.map(l => l.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split(/\t|\|/).map(x => x.trim()));
      PCOLS.forEach(([k], i) => { if (i === 0 || !cols[k].length) cols[k] = parts.map(p => (p[i] || '')); });
    }
    for (const [k] of PCOLS) if (cols[k].length && HEAD_WORDS.includes(norm(cols[k][0]))) cols[k] = cols[k].slice(1);
    return cols;
  }
  function matchSale(v) {
    const n = norm(v); if (!n) return null;
    const u = S.users.find(x => norm(x.username) === n || norm(x.full_name) === n);
    return u ? u.username : null;
  }
  /* Gán tên sale trong file → tài khoản có sẵn: khớp đúng → đã nhớ → gợi ý gần đúng */
  const words = v => String(v == null ? '' : v).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const aliasAll = () => { if (!S.alias) { try { S.alias = JSON.parse(ls.get('sale_alias') || '{}'); } catch (e) { S.alias = {}; } } return S.alias; };
  function aliasSet(raw, un) { const a = aliasAll(), k = norm(raw); if (!k) return; if (un) a[k] = un; else delete a[k]; ls.set('sale_alias', JSON.stringify(a)); }
  function suggestSale(raw) {
    const w = words(raw); if (!w.length) return null;
    const last = w[w.length - 1];
    let best = null, bestScore = 0, tie = false;
    for (const u of S.users.filter(x => x.role === 'sale' && x.active)) {
      const uw = words(u.full_name).concat(words(u.username));
      const common = w.filter(x => uw.includes(x)).length;
      // Tên riêng (chữ cuối) phải trùng thì mới gợi ý — tránh nhầm "Trần Thị Linh" với "Trần Thị Bình"
      const lastHit = words(u.full_name).slice(-1)[0] === last || words(u.username).includes(last);
      if (!lastHit) continue;
      const score = 2 + common;
      if (score > bestScore) { best = u.username; bestScore = score; tie = false; } else if (score === bestScore && score) tie = true;
    }
    return bestScore >= 2 && !tie ? best : null;
  }
  // how: exact | alias | suggest | new | none
  function resolveSale(raw, allowSuggest = true) {
    raw = String(raw == null ? '' : raw).trim(); if (!raw) return { un: null, how: 'none' };
    const ex = matchSale(raw); if (ex) return { un: ex, how: 'exact' };
    const al = aliasAll()[norm(raw)];
    if (al === '__new__') return { un: slug(raw), how: 'new' };
    if (al && S.users.some(u => u.username === al)) return { un: al, how: 'alias' };
    const sg = allowSuggest ? suggestSale(raw) : null;
    return sg ? { un: sg, how: 'suggest' } : { un: null, how: 'none' };
  }
  // Bảng gán tên → tài khoản (chỉ hiện tên không khớp tuyệt đối)
  function mapperHtml(map, allowNew) {
    const list = [...map.values()].filter(m => m.how !== 'exact'); if (!list.length) return '';
    const sales = S.users.filter(u => u.role === 'sale' && u.active).sort((a, b) => (a.full_name || a.username).localeCompare(b.full_name || b.username));
    const need = list.filter(m => m.how === 'none').length;
    return `<div class="card" style="margin-top:12px;border-color:${need ? 'var(--warn)' : 'var(--line)'}"><h3 style="margin-bottom:4px">Gán tên sale → tài khoản có sẵn</h3>
      <p class="muted small" style="margin-top:0">Tên trong dữ liệu khác họ tên tài khoản. Chọn đúng tài khoản sale — app sẽ ghi nhớ cho lần sau.${need ? ` <b style="color:var(--warn)">Còn ${need} tên chưa gán.</b>` : ''}</p>
      <div class="tbl-wrap"><table><thead><tr><th>Tên trong dữ liệu</th><th>Tài khoản</th><th></th></tr></thead><tbody>
      ${list.map(m => `<tr><td><b>${esc(m.raw)}</b>${m.count > 1 ? ` <span class="muted small">(${m.count} dòng)</span>` : ''}</td>
        <td style="min-width:240px"><select data-alias="${esc(m.raw)}">
          <option value="">— Chọn tài khoản —</option>
          ${sales.map(u => `<option value="${esc(u.username)}" ${m.un === u.username && m.how !== 'new' ? 'selected' : ''}>${esc(u.full_name || u.username)} (${esc(u.username)})</option>`).join('')}
          ${allowNew ? `<option value="__new__" ${m.how === 'new' ? 'selected' : ''}>+ Tạo tài khoản mới: ${esc(slug(m.raw))}</option>` : ''}
        </select></td>
        <td>${m.how === 'suggest' ? '<span class="pill next">Gợi ý</span>' : m.how === 'alias' ? '<span class="pill done">Đã nhớ</span>' : m.how === 'new' ? '<span class="pill today">Tạo mới</span>' : '<span class="pill late">Chưa gán</span>'}</td></tr>`).join('')}
      </tbody></table></div></div>`;
  }
  function bindMapper(box, rerender) { $$('[data-alias]', box).forEach(sel => sel.onchange = () => { aliasSet(sel.dataset.alias, sel.value); rerender(); }); }
  // Khi lưu thành công: ghi nhớ cả các gợi ý đã dùng
  function commitAliases(map) { for (const m of map.values()) if (m.how === 'suggest') aliasSet(m.raw, m.un); }
  function addMap(map, raw, res) { const k = String(raw).trim(); const m = map.get(k) || Object.assign({ raw: k, count: 0 }, res); m.count++; map.set(k, m); }
  function computePaste() {
    const P = S.paste, c = pasteData(), out = [], errors = [], seen = new Set(), warn = [], newSales = new Map();
    let dup = 0, odd = 0, badAct = 0;
    const n = c.imei.length;
    for (const [k, label] of PCOLS.slice(1)) {
      if (c[k].length > n) warn.push(`Cột ${label} có ${c[k].length} dòng, nhiều hơn cột IMEI (${n} dòng) — kiểm tra lại có bị lệch dòng không.`);
      else if (c[k].length && c[k].length < n) warn.push(`Cột ${label}: ${n - c[k].length} dòng cuối để trống.`);
    }
    const defSale = S.users.find(u => u.username === P.defSale);
    for (let i = 0; i < n; i++) {
      const line = i + 1, imei = cleanImei(c.imei[i]);
      if (!imei) { if (PCOLS.slice(1).some(([k]) => (c[k][i] || '').trim())) errors.push(`Dòng ${line}: thiếu IMEI`); continue; }
      // Sale: lấy theo cột dán, trống thì dùng sale mặc định
      const rawSale = (c.sale[i] || '').trim();
      let sale, saleName;
      if (rawSale) {
        sale = matchSale(rawSale);
        if (sale) saleName = (S.users.find(u => u.username === sale) || {}).full_name || sale;
        else { sale = slug(rawSale); saleName = rawSale; if (sale) newSales.set(sale, rawSale); }
      } else if (defSale) { sale = defSale.username; saleName = defSale.full_name || sale; }
      if (!sale) { errors.push(`Dòng ${line}: chưa có Sale (IMEI ${imei})`); continue; }
      // Ngày chấm: lấy theo cột dán, trống thì dùng ngày mặc định
      const rawDate = (c.date[i] || '').trim(), date = rawDate ? parseDate(rawDate) : P.defDate;
      if (!date) { errors.push(`Dòng ${line}: ngày chấm không đọc được “${rawDate}”`); continue; }
      const actRaw = (c.active[i] || '').trim(), act = actRaw ? parseDate(actRaw) : null;
      if (actRaw && !act) badAct++;
      if (act && date > Api.addDays(act, DL)) { errors.push(`Dòng ${line}: IMEI ${imei} ngày chấm ${fmtDate(date)} vượt hạn (active ${fmtDate(act)} + ${DL} ngày = ${fmtDate(Api.addDays(act, DL))})`); continue; }
      const key = imei;   // mỗi IMEI chỉ 1 dòng
      if (seen.has(key)) { dup++; continue; }
      seen.add(key);
      if (!/^\d{15}$/.test(imei)) odd++;
      out.push({ imei, sale, sale_name: saleName, date, shop: '', model: (c.model[i] || '').trim(), channel: (c.channel[i] || '').trim(), note: '', active_date: act });
    }
    if (badAct) warn.push(`${badAct} ngày active không đọc được (cần dạng 02/12/2026) — sẽ để trống.`);
    return { out, errors, dup, odd, warn, newSales, counts: Object.fromEntries(PCOLS.map(([k]) => [k, c[k].length])) };
  }
  function renderPaste() {
    if (!S.paste) S.paste = freshPaste();
    const P = S.paste, sales = S.users.filter(u => u.role === 'sale' && u.active);
    const ph = { imei: '861234567890123\n861234567890131\n…', sale: 'sale01 hoặc\nNguyễn Văn An\n…', date: '02/12/2026\n…', active: '01/12/2026\n…' };
    const cols = P.mode === 'cols';
    $('#imBody').innerHTML = `<div class="card"><h3 style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">1. Dán bảng IMEI
        <button class="btn sm" id="pmode" type="button">${cols ? '↩ Dán cả bảng 1 lần' : 'Dán từng cột'}</button></h3>
      ${cols ? `<p class="muted small" style="margin-top:0">Trong Excel bôi đen cả cột (Ctrl+Shift+↓) → Ctrl+C → bấm vào ô tương ứng → Ctrl+V. Mỗi dòng là 1 máy, các cột phải cùng thứ tự dòng.
      Cột Sale nhận <b>tên đăng nhập</b> hoặc <b>họ tên</b> của sale.</p>
      <div class="pgrid">${PCOLS.map(([k, label]) => `<div><label class="f" for="pc_${k}">${label} <span class="muted" data-cnt="${k}"></span></label>
        <textarea id="pc_${k}" data-col="${k}" spellcheck="false" placeholder="${ph[k] || ''}">${esc(P[k])}</textarea></div>`).join('')}</div>`
      : `<p class="muted small" style="margin-top:0">Copy cả bảng (bảng Claude gửi, hoặc bôi đen các cột trong Excel) rồi dán <b>1 lần</b> vào ô dưới — app tự tách cột theo thứ tự
      <b>IMEI · Model · Kênh · Sale · Ngày chấm · Ngày active</b>. Cột Sale nhận tên đăng nhập hoặc họ tên.</p>
      <label class="f" for="pc_imei">Bảng IMEI <span class="muted" data-cnt="imei"></span></label>
      <textarea id="pc_imei" data-col="imei" spellcheck="false" style="width:100%;min-height:220px;font-family:ui-monospace,monospace;font-size:13px"
        placeholder="861234567890123 | A6 Pro | MWG | linh.tran | 06/12/2026 | 04/12/2026&#10;861234567890131 | Reno14 F | VTS | tung | 06/12/2026 | 04/12/2026">${esc(P.imei)}</textarea>`}
    </div>
    <div class="card"><h3>2. Giá trị mặc định (dùng khi cột Sale / Ngày chấm để trống)</h3>
      <div class="row">
        <div><label class="f" for="psale">Sale mặc định</label><select id="psale"><option value="">— Không chọn —</option>
          ${sales.map(u => `<option value="${esc(u.username)}" ${P.defSale === u.username ? 'selected' : ''}>${esc(u.full_name || u.username)} (${esc(u.username)})</option>`).join('')}</select></div>
        <div><label class="f" for="pdate">Ngày chấm mặc định</label><input type="date" id="pdate" value="${P.defDate}"></div>
        <button class="btn" id="paddsale" type="button">+ Thêm sale mới</button>
      </div>
      <p class="muted small" style="margin-bottom:0">Hạn chấm = ${DL} ngày kể từ ngày sau ngày active (đổi số ngày trong config.js → deadlineDays).</p>
    </div>
    <div class="card" id="pprev"></div>`;
    $$('#imBody [data-col]').forEach(t => t.oninput = () => { P[t.dataset.col] = t.value; renderPastePreview(); });
    $('#pmode').onclick = () => {
      if (cols) { for (const [k] of PCOLS.slice(1)) P[k] = ''; P.mode = 'one'; }   // về dán 1 lần: bỏ dữ liệu các cột riêng
      else P.mode = 'cols';
      renderPaste();
    };
    $('#psale').onchange = e => { P.defSale = e.target.value; renderPastePreview(); };
    $('#pdate').onchange = e => { P.defDate = e.target.value; renderPastePreview(); };
    $('#paddsale').onclick = () => editUser(null, async (un) => { S.users = await Api.users(); P.defSale = un; renderPaste(); });
    renderPastePreview();
  }
  function renderPastePreview() {
    const P = S.paste, res = computePaste();
    const ex = existingSplit(res.out, () => { if ($('#pprev')) renderPastePreview(); }); res.out = ex.fresh;
    for (const [k] of PCOLS) { const el = $(`[data-cnt="${k}"]`); if (el) el.textContent = res.counts[k] ? `(${res.counts[k]} dòng)` : ''; }
    const saleCount = new Set(res.out.map(r => r.sale)).size, dates = [...new Set(res.out.map(r => r.date))].sort();
    const nNew = res.newSales.size, ready = res.out.length && (!nNew || P.createUsers) && !ex.checking;
    const preview = res.out.slice(0, 10).map(r => Object.assign({ done: false }, r));
    $('#pprev').innerHTML = `<h3>3. Xem trước</h3>
      <div class="stats">
        <div class="stat done"><b>${res.out.length}</b><span>IMEI mới sẽ giao</span></div>
        <div class="stat next"><b>${saleCount}</b><span>Sale · ${dates.length} ngày chấm</span></div>
        <div class="stat today"><b>${res.dup + ex.existed}</b><span>Trùng: ${res.dup} trong ô dán · ${ex.existed} đã có trên hệ thống</span></div>
        <div class="stat late"><b>${res.errors.length}</b><span>Dòng lỗi (bỏ qua)</span></div>
      </div>
      ${overloadNote(res.out)}
      ${ex.checking ? '<p class="small muted">⏳ Đang kiểm tra IMEI đã có trên hệ thống…</p>' : ex.existed ? `<div class="alert mid">Bỏ qua <b>${ex.existed}</b> IMEI đã có trên hệ thống — chỉ giao <b>${res.out.length}</b> IMEI mới.</div>` : ''}
      ${res.warn.map(w => `<div class="alert mid">${esc(w)}</div>`).join('')}
      ${res.odd ? `<div class="alert mid">${res.odd} IMEI không đủ 15 chữ số — vẫn nhập, anh kiểm tra lại nếu cần.</div>` : ''}
      ${res.errors.length ? `<div class="alert bad">${res.errors.slice(0, 5).map(esc).join('<br>')}${res.errors.length > 5 ? `<br>… và ${res.errors.length - 5} dòng nữa` : ''}</div>` : ''}
      ${nNew ? `<div class="alert mid"><div><b>${nNew} sale chưa có tài khoản:</b> ${[...res.newSales].map(([u, nm]) => `${esc(nm)} → <span class="mono">${esc(u)}</span>`).join(', ')}
        <label style="display:flex;gap:8px;align-items:center;margin-top:8px"><input type="checkbox" class="chk" id="pcu" ${P.createUsers ? 'checked' : ''}> Tự tạo tài khoản, mật khẩu
        <input type="text" id="ppw" value="${esc(P.pw)}" style="width:120px;min-height:32px"></label></div></div>` : ''}
      ${res.out.length ? `<div class="tbl-wrap" style="margin-top:10px"><table><thead><tr><th>#</th><th>IMEI</th><th>Model</th><th>Kênh</th><th>Sale</th><th>Ngày chấm</th><th>Ngày active</th><th>Hạn chấm</th></tr></thead><tbody>
        ${preview.map((r, i) => `<tr><td class="muted">${i + 1}</td><td class="mono">${esc(r.imei)}</td><td>${esc(r.model)}</td><td>${esc(r.channel)}</td><td>${esc(r.sale_name)}</td>
          <td>${fmtDate(r.date)}</td><td>${r.active_date ? fmtDate(r.active_date) : ''}</td><td>${dlPill(r)}</td></tr>`).join('')}
      </tbody></table></div>${res.out.length > 10 ? `<p class="muted small">… và ${res.out.length - 10} IMEI nữa</p>` : ''}` : '<p class="muted">Dán IMEI vào ô ở bước 1 để xem trước.</p>'}
      <div class="row" style="margin-top:14px"><button class="btn primary" id="pgo" ${ready ? '' : 'disabled'}>Giao ${res.out.length} IMEI cho ${saleCount} sale</button>
        <button class="btn" id="pclr">Xoá dữ liệu dán</button><span class="muted small" id="prog" style="align-self:center"></span></div>
      <p class="muted small">IMEI đã có cùng ngày chấm sẽ được cập nhật, giữ nguyên trạng thái đã chấm.</p>`;
    if ($('#pcu')) $('#pcu').onchange = e => { P.createUsers = e.target.checked; renderPastePreview(); };
    if ($('#ppw')) $('#ppw').oninput = e => { P.pw = e.target.value; };
    $('#pclr').onclick = () => { S.paste = Object.assign(freshPaste(), { defSale: P.defSale, defDate: P.defDate }); renderPaste(); };
    $('#pgo').onclick = () => {
      if (nNew && (P.pw || '').length < 6) { toast('Mật khẩu cho sale mới tối thiểu 6 ký tự', { error: true }); return; }
      runImport(res.out, nNew ? P.pw : null, 'Dán nhanh · ' + new Date().toLocaleString('vi-VN'), $('#pgo'),
        () => { S.paste = Object.assign(freshPaste(), { defSale: P.defSale, defDate: P.defDate }); });
    };
  }

  /* --- Gửi dữ liệu lên (dùng chung cho dán nhanh và file) --- */
  /* IMEI đã có trên hệ thống: tra máy chủ, nhớ tạm để xem trước */
  const EXIST = new Map();   // imei → true/false
  let existTimer = null;
  function existingSplit(out, rerender) {
    const need = [...new Set(out.map(r => r.imei))].filter(x => !EXIST.has(x));
    if (need.length) {
      clearTimeout(existTimer);
      existTimer = setTimeout(async () => {
        try {
          for (let i = 0; i < need.length; i += 2000) {
            const part = need.slice(i, i + 2000), have = new Set(await Api.existingImeis(part));
            part.forEach(x => EXIST.set(x, have.has(x)));
          }
          rerender();
        } catch (e) {}
      }, 350);
    }
    const fresh = out.filter(r => EXIST.get(r.imei) !== true), existed = out.length - fresh.length;
    return { fresh, existed, checking: need.length > 0 };
  }
  async function runImport(rows, pw, batch, btn, onDone) {
    btn.disabled = true;
    const tot = { inserted: 0, updated: 0, users_created: 0 }, dates = [...new Set(rows.map(r => r.date))].sort();
    try {
      for (let i = 0; i < rows.length; i += 1000) {
        $('#prog').textContent = `Đang nhập ${Math.min(i + 1000, rows.length)}/${rows.length}…`;
        const r = await Api.importRows(rows.slice(i, i + 1000), pw, batch);
        tot.inserted += r.inserted; tot.updated += r.updated; tot.users_created += r.users_created; tot.over = (tot.over || 0) + (r.over || 0); tot.existed = (tot.existed || 0) + (r.existed || 0);
      }
      onDone && onDone();
      rows.forEach(r => EXIST.set(r.imei, true));
      $('#prog').textContent = 'Đang báo Zalo cho sale…';
      const zn = await Api.importNotify(batch).catch(e => ({ error: e.message }));
      const zMsg = !zn ? '' : zn.error ? `⚠️ Chưa báo được Zalo: ${esc(zn.error)}` : zn.skipped ? `ℹ️ Không báo Zalo: ${esc(zn.skipped)}`
        : zn.group ? `📣 Đã đăng thông báo giao IMEI lên nhóm Zalo (${zn.sent.length} sale).`
        : `📣 Đã nhắn Zalo cho ${zn.sent.length} sale.${zn.not_linked.length ? ` <span style="color:var(--warn)">${zn.not_linked.length} sale chưa liên kết Zalo: ${zn.not_linked.map(u => esc(userName(u))).join(', ')}</span>` : ''}`;
      if (!dates.some(d => d >= S.f.from && d <= S.f.to)) setMonth(ym(dates[0]));
      await loadAdmin();
      const sal = new Set(rows.map(r => r.sale)), ovr = overloads(S.all).filter(g => sal.has(g.sale) && dates.includes(g.date));
      modal(`<h3>Nhập xong</h3><p>Thêm mới <b>${tot.inserted}</b> IMEI.${tot.existed ? ` Bỏ qua <b>${tot.existed}</b> IMEI đã có trên hệ thống.` : ''}${tot.users_created ? `<br>Tạo mới <b>${tot.users_created}</b> tài khoản sale, mật khẩu: <b class="mono">${esc(pw)}</b>` : ''}</p>
        ${tot.over ? `<p class="small" style="color:var(--danger)">⛔ Bỏ qua ${tot.over} IMEI có ngày chấm vượt hạn (ngày active + ${DL}).</p>` : ''}
        ${zMsg ? `<p class="small">${zMsg}</p>` : ''}
        ${ovr.length ? `<div class="alert bad"><span>🚦</span><div><b>${ovr.length} nhóm vượt ${MAXCH} máy/kênh/ngày</b> — cần rời ngày:<div class="small" style="margin-top:4px">${ovr.map(overLine).join('<br>')}</div></div></div>` : ''}
        ${tot.users_created ? '<p class="muted small">Gửi tên đăng nhập + mật khẩu cho từng sale (xem tab Tài khoản) và nhắc họ đổi mật khẩu.</p>' : ''}
        <div class="acts">${ovr.length ? '<button class="btn primary" data-ov>📅 Xem & rời ngày</button><button class="btn" data-x>Để sau</button>' : '<button class="btn primary" data-x>OK</button>'}</div>`, (m, close) => {
        m.querySelector('[data-x]').onclick = close;
        if (m.querySelector('[data-ov]')) m.querySelector('[data-ov]').onclick = () => { close(); S.tab = 'list'; S.f.st = 'over'; S.f.day = ''; S.f.sale = ''; S.sel.clear(); renderAdmin(); };
      });
    } catch (e) { fail(e); btn.disabled = false; $('#prog').textContent = tot.inserted + tot.updated ? `Đã nhập được ${tot.inserted + tot.updated} dòng trước khi lỗi` : ''; }
  }

  /* --- Tải file --- */
  function renderFileImport() {
    $('#imBody').innerHTML = `<div class="card"><h3>1. Chọn file Excel / CSV phân công</h3>
      <p class="muted small" style="margin-top:0">File cần có các cột: <b>IMEI</b>, <b>Sale</b> (mã hoặc tên), <b>Ngày chấm</b>. Có thể thêm Shop, Kênh, Model, Ngày active, Ghi chú. Tên cột tiếng Việt có dấu hay không dấu đều nhận.</p>
      <div class="drop" id="drop" tabindex="0" role="button"><b>Bấm để chọn file</b> hoặc kéo thả vào đây<br><span class="muted small">.xlsx · .xls · .csv</span></div>
      <input type="file" id="fi" accept=".xlsx,.xls,.csv" class="hide">
      <div style="margin-top:10px"><button class="btn sm" id="tpl">Tải file mẫu</button></div></div>
      <div class="card"><h3>Hoặc cập nhật từ link Google Sheet</h3>
        <p class="muted small" style="margin-top:0">Sheet cần chia sẻ <b>“Bất kỳ ai có đường liên kết → Người xem”</b>. App nhớ link — lần sau chỉ cần bấm <b>Cập nhật</b>. Lấy đúng trang tính đang mở trong link (theo <span class="mono">gid</span>).</p>
        <div class="row" style="align-items:center"><div style="flex:3 1 300px"><input type="text" id="gsurl" placeholder="https://docs.google.com/spreadsheets/d/…" value="${esc(ls.get('gsheet_url') || '')}"></div>
          <button class="btn primary" id="gsgo">🔄 Cập nhật từ Google Sheet</button></div></div>
      <div id="impBody"></div>`;
    $('#gsgo').onclick = () => pickSheet($('#gsurl').value.trim());
    const fi = $('#fi'), drop = $('#drop');
    drop.onclick = () => fi.click();
    drop.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fi.click(); } };
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) pick(e.dataTransfer.files[0]); };
    fi.onchange = () => { if (fi.files[0]) pick(fi.files[0]); fi.value = ''; };
    $('#tpl').onclick = template;
    if (S.imp) renderImpBody();
  }
  // Đọc dữ liệu từ link Google Sheet (CSV), dùng chung bước kiểm tra / gán sale / nhập như file
  async function pickSheet(url) {
    if (!window.XLSX) { toast('Thư viện Excel chưa tải xong, thử lại sau giây lát', { error: true }); return; }
    const m = url.match(/\/spreadsheets\/d\/(?:e\/)?([a-zA-Z0-9_-]+)/);
    if (!m) { toast('Link không đúng dạng Google Sheet (https://docs.google.com/spreadsheets/d/…)', { error: true }); return; }
    const id = m[1], gid = (url.match(/[#&?]gid=(\d+)/) || [])[1];
    const tries = /\/d\/e\//.test(url) || /output=csv/.test(url) ? [url.replace(/output=\w+/, 'output=csv')]
      : [`https://docs.google.com/spreadsheets/d/${id}/export?format=csv${gid ? `&gid=${gid}` : ''}`,
         `https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv&headers=1${gid ? `&gid=${gid}` : ''}`];
    const btn = $('#gsgo'); btn.disabled = true; btn.textContent = 'Đang lấy dữ liệu…';
    let text = null, lastErr = '';
    for (const u of tries) {
      try {
        const r = await fetch(u, { redirect: 'follow' });
        const t = await r.text();
        if (!r.ok) { lastErr = `Google trả lỗi ${r.status}`; continue; }
        if (/^\s*<!doctype html|<html/i.test(t)) { lastErr = 'Sheet chưa chia sẻ công khai'; continue; }
        text = t; break;
      } catch (e) { lastErr = 'Không tải được (sheet chưa chia sẻ công khai hoặc mất mạng)'; }
    }
    btn.disabled = false; btn.textContent = '🔄 Cập nhật từ Google Sheet';
    if (text == null) { fail(new Error(`${lastErr}. Mở Google Sheet → Chia sẻ → “Bất kỳ ai có đường liên kết” → Người xem, rồi thử lại.`)); return; }
    ls.set('gsheet_url', url);
    const wb = XLSX.read(text.replace(/^\ufeff/, ''), { type: 'string', raw: true });
    const sheets = wb.SheetNames.map(n => ({ name: n, aoa: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '', raw: true, blankrows: false }) })).filter(x => x.aoa.length);
    if (!sheets.length) { fail(new Error('Google Sheet không có dữ liệu')); return; }
    S.imp = { wb: { file: 'Google Sheet', sheets }, sheet: 0, defDate: Api.today(), pw: '123456', createUsers: false };
    selectSheet(0); renderImpBody();
    toast(`Đã lấy ${S.imp.data.rows.length} dòng từ Google Sheet — kiểm tra rồi bấm Nhập`);
    $('#impBody').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  async function pick(file) {
    if (!window.XLSX) { toast('Thư viện Excel chưa tải xong, thử lại sau giây lát', { error: true }); return; }
    try {
      const wbData = await readFile(file);
      S.imp = { wb: wbData, sheet: 0, defDate: Api.today(), pw: '123456', createUsers: true };
      selectSheet(0); renderImpBody();
    } catch (e) { fail(new Error('Không đọc được file: ' + e.message)); }
  }
  function selectSheet(i) {
    const I = S.imp; I.sheet = i; I.data = buildSheet(I.wb.sheets[i]);
  }
  function renderImpBody() {
    const I = S.imp, { headers, map, rows } = I.data, res = computeImport();
    const ex = existingSplit(res.out, renderImpBody); res.all = res.out; res.out = ex.fresh;
    const sales = [...new Set(res.out.map(r => r.sale))], nNew = res.newSales.size, dates = [...new Set(res.out.map(r => r.date))].sort();
    const opt = (k) => `<option value="-1">— Không có —</option>` + headers.map((h, i) => `<option value="${i}" ${map[k] === i ? 'selected' : ''}>${esc(h)}</option>`).join('');
    const noSale = map.code < 0 && map.name < 0;
    $('#impBody').innerHTML = `<div class="card"><h3>2. Kiểm tra cột — <span class="muted">${esc(I.wb.file)}</span></h3>
      ${I.wb.sheets.length > 1 ? `<label class="f">Trang tính (sheet)</label><select id="sh">${I.wb.sheets.map((s, i) => `<option value="${i}" ${i === I.sheet ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>` : ''}
      <div class="row">${FIELDS.map(f => `<div><label class="f">${f.label}</label><select data-map="${f.k}">${opt(f.k)}</select></div>`).join('')}</div>
      <div class="row">
        <div><label class="f">Ngày chấm mặc định (khi file không có cột ngày)</label><input type="date" id="dd" value="${I.defDate}"></div>
      </div>
      ${map.imei < 0 ? '<div class="alert bad">Chưa chọn cột IMEI.</div>' : ''}${noSale ? '<div class="alert bad">Chưa chọn cột Mã sale hoặc Tên sale.</div>' : ''}
    </div>
    <div class="card"><h3>3. Xem trước</h3>
      <div class="stats">
        <div class="stat done"><b>${res.out.length}</b><span>IMEI mới sẽ nhập</span></div>
        <div class="stat late"><b>${res.errors.length}</b><span>Dòng lỗi (bỏ qua)</span></div>
        <div class="stat next"><b>${sales.length}</b><span>Sale · ${dates.length} ngày</span></div>
        <div class="stat today"><b>${res.dup + ex.existed}</b><span>Trùng: ${res.dup} trong file · ${ex.existed} đã có trên hệ thống</span></div>
      </div>
      ${overloadNote(res.out)}
      ${ex.checking ? '<p class="small muted">⏳ Đang kiểm tra IMEI đã có trên hệ thống…</p>' : ex.existed ? `<div class="alert mid">Bỏ qua <b>${ex.existed}</b> IMEI đã có trên hệ thống — chỉ nhập <b>${res.out.length}</b> IMEI mới.</div>` : ''}
      ${res.odd ? `<div class="alert mid">${res.odd} IMEI không đủ 15 chữ số — vẫn nhập, anh kiểm tra lại nếu cần.</div>` : ''}
      ${res.errors.length ? `<details style="margin-top:10px"><summary class="small">Xem dòng lỗi</summary><div class="small muted">${res.errors.slice(0, 50).map(esc).join('<br>')}${res.errors.length > 50 ? '<br>…' : ''}</div></details>` : ''}
      ${mapperHtml(res.map, true)}
      ${nNew ? `<div class="alert mid"><div>Tạo <b>${nNew}</b> tài khoản sale mới, mật khẩu <input type="text" id="dpw" value="${esc(I.pw)}" style="width:120px;min-height:32px"></div></div>` : ''}
      ${sales.length ? `<p class="small" style="margin-bottom:4px">Giao cho:</p><div class="chips">${sales.map(s => `<span class="chip">${esc(userName(s))} · ${res.out.filter(r => r.sale === s).length}</span>`).join('')}</div>` : ''}
      ${dates.length ? `<p class="small muted">Ngày chấm: ${dates.slice(0, 10).map(fmtDate).join(', ')}${dates.length > 10 ? '…' : ''}</p>` : ''}
      ${res.out.length ? `<div class="tbl-wrap"><table><thead><tr><th>Ngày</th><th>Sale</th><th>Shop</th><th>IMEI</th><th>Model</th></tr></thead><tbody>
        ${res.out.slice(0, 15).map(r => `<tr><td>${fmtDate(r.date)}</td><td>${esc(r.sale_name)} <span class="muted small">${esc(r.sale)}</span></td><td>${esc(r.shop)}</td><td class="mono">${esc(r.imei)}</td><td>${esc(r.model)}</td></tr>`).join('')}
      </tbody></table></div>${res.out.length > 15 ? `<p class="muted small">… và ${res.out.length - 15} dòng nữa</p>` : ''}` : ''}
      <div class="row" style="margin-top:14px"><button class="btn primary" id="go" ${res.out.length && !res.unmapped && !ex.checking ? '' : 'disabled'}>${res.unmapped ? `Gán tài khoản cho ${res.unmapped} dòng ở trên trước` : ex.checking ? 'Đang kiểm tra trùng…' : res.out.length ? `Nhập ${res.out.length} IMEI mới` : 'Không có IMEI mới'}</button><button class="btn" id="cancel">Huỷ</button><span class="muted small" id="prog" style="align-self:center"></span></div>
      <p class="muted small">IMEI đã có trên hệ thống (bất kỳ ngày chấm nào) sẽ được bỏ qua — chỉ thêm IMEI mới. Muốn đổi ngày chấm IMEI cũ, dùng ✎ ở Danh sách IMEI.</p>
    </div>`;
    if ($('#sh')) $('#sh').onchange = e => { selectSheet(+e.target.value); renderImpBody(); };
    $$('[data-map]').forEach(s => s.onchange = () => { I.data.map[s.dataset.map] = +s.value; renderImpBody(); });
    $('#dd').onchange = e => { I.defDate = e.target.value; renderImpBody(); };
    if ($('#dpw')) $('#dpw').oninput = e => { I.pw = e.target.value; };
    bindMapper($('#impBody'), renderImpBody);
    $('#cancel').onclick = () => { S.imp = null; renderFileImport(); };
    $('#go').onclick = () => {
      if (nNew && (I.pw || '').length < 6) { toast('Mật khẩu cho sale mới tối thiểu 6 ký tự', { error: true }); return; }
      runImport(res.out, nNew ? I.pw : null, I.wb.file + ' · ' + new Date().toLocaleString('vi-VN'), $('#go'), () => { commitAliases(res.map); S.imp = null; });
    };
  }
  function template() {
    if (!window.XLSX) return;
    const t = Api.today(), t1 = Api.addDays(t, 1);
    const rows = [
      ['Ngày chấm', 'Mã sale', 'Tên sale', 'Shop', 'IMEI', 'Model', 'Kênh', 'Ngày active', 'Ghi chú'],
      [fmtDate(t), 'sale01', 'Nguyễn Văn An', 'TGDĐ Lạng Sơn', '861234567890123', 'OPPO A3', 'TGDĐ', fmtDate(t), ''],
      [fmtDate(t), 'sale01', 'Nguyễn Văn An', 'TGDĐ Lạng Sơn', '861234567890131', 'OPPO A3', 'TGDĐ', fmtDate(t), ''],
      [fmtDate(t1), 'sale02', 'Trần Thị Bình', 'FPT Shop Bắc Ninh', '861234567890149', 'OPPO Reno12 F', 'FPT', '', 'Máy trưng bày'],
    ];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    for (let r = 1; r < rows.length; r++) { const c = ws[XLSX.utils.encode_cell({ r, c: 4 })]; if (c) { c.t = 's'; c.z = '@'; } }
    ws['!cols'] = [{ wch: 12 }, { wch: 12 }, { wch: 20 }, { wch: 22 }, { wch: 18 }, { wch: 16 }, { wch: 16 }];
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Phan cong');
    XLSX.writeFile(wb, 'mau-phan-cong-cham-imei.xlsx');
  }

  /* ---------- Đối chiếu báo cáo center ---------- */
  const RC_COLS = {
    imei: ['imei', 'soimei'], name: ['nvbaoso', 'nhanvienbaoso', 'tennvbaoso', 'nhanvien'], code: ['codenvbaoso', 'manvbaoso', 'codenv', 'manv'],
    date: ['timingdate', 'ngaybaoso', 'ngaycham', 'timing'], active: ['activationdate', 'ngayactive', 'activedate', 'ngaykichhoat'],
    store: ['store', 'shop', 'cuahang', 'tenshop', 'storename'], sid: ['storeid', 'mashop', 'macuahang', 'storecode'], model: ['model'],
  };
  function parseReport(aoa) {
    const hi = aoa.slice(0, 15).findIndex(r => r.some(c => norm(c).includes('imei')));
    if (hi < 0) throw new Error('Không tìm thấy cột IMEI trong file báo cáo');
    const nh = aoa[hi].map(norm), col = {};
    for (const [k, keys] of Object.entries(RC_COLS)) {
      let i = nh.findIndex(h => keys.includes(h));
      if (i < 0) i = nh.findIndex(h => keys.some(x => x.length >= 5 && h.includes(x)));
      col[k] = i;
    }
    if (col.date < 0) throw new Error('Không tìm thấy cột ngày báo số (Timing Date)');
    const v = (r, k) => col[k] >= 0 ? String(r[col[k]]).trim() : '';
    const rows = [];
    for (const r of aoa.slice(hi + 1)) {
      const imei = cleanImei(r[col.imei]); if (!imei) continue;
      rows.push({ imei, name: v(r, 'name'), code: v(r, 'code'), date: parseDate(r[col.date]), active: col.active >= 0 ? parseDate(r[col.active]) : null,
        store: v(r, 'store'), sid: v(r, 'sid'), model: v(r, 'model') });
    }
    return rows;
  }
  const dDiff = (a, b) => Math.round((new Date(a + 'T00:00:00') - new Date(b + 'T00:00:00')) / 864e5);
  const localDay = iso => iso ? Api.ymd(new Date(iso)) : '';
  async function computeRecon() {
    const R = S.recon, rep = R.rep;
    const dates = rep.map(r => r.date).filter(Boolean).sort();
    if (!dates.length) throw new Error('Cột ngày báo số không đọc được ngày nào');
    R.from = dates[0]; R.to = dates[dates.length - 1];
    const [tasks, users] = await Promise.all([Api.adminTasks({ from: Api.addDays(R.from, -60), to: Api.addDays(R.to, 30) }), Api.users()]);
    S.users = users;
    const byImei = new Map();
    for (const t of tasks) { if (!byImei.has(t.imei)) byImei.set(t.imei, []); byImei.get(t.imei).push(t); }
    const inRep = new Set(rep.map(r => r.imei));
    const out = { miss: [], wrong: [], untick: [], outside: [], ok: [], dupRep: rep.length - inRep.size };
    for (const r of rep) {
      const c = byImei.get(r.imei);
      if (!c) { out.outside.push({ r }); continue; }
      const t = r.date ? c.slice().sort((a, b) => Math.abs(dDiff(a.date, r.date)) - Math.abs(dDiff(b.date, r.date)))[0] : c[0];
      const wrong = r.date && t.date !== r.date;
      if (wrong) out.wrong.push({ t, r });
      if (!t.done) out.untick.push({ t, r });
      if (!wrong && t.done) out.ok.push({ t, r });
    }
    for (const t of tasks) {
      if (!t.done || inRep.has(t.imei)) continue;
      const dd = localDay(t.done_at);
      if ((t.date >= R.from && t.date <= R.to) || (dd >= R.from && dd <= R.to)) out.miss.push({ t });
    }
    R.res = out;
  }
  function renderRecon() {
    $('#ab').innerHTML = `<div class="card"><h3>Đối chiếu báo cáo center</h3>
      <p class="muted small" style="margin-top:0">Tải file báo cáo IMEI báo số từ hệ thống center (.xlsx/.csv, có cột <b>Imei</b>, <b>NV báo số</b>, <b>Timing Date</b>, <b>Store</b>…).
      App so với IMEI đã phân công / đã tích chấm và cảnh báo chỗ lệch.</p>
      <div class="drop" id="rdrop" tabindex="0" role="button"><b>Bấm để chọn file báo cáo</b> hoặc kéo thả vào đây<br><span class="muted small">.xlsx · .xls · .csv</span></div>
      <input type="file" id="rfi" accept=".xlsx,.xls,.csv" class="hide"></div><div id="rbody"></div>`;
    const fi = $('#rfi'), drop = $('#rdrop');
    drop.onclick = () => fi.click();
    drop.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fi.click(); } };
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) loadReport(e.dataTransfer.files[0]); };
    fi.onchange = () => { if (fi.files[0]) loadReport(fi.files[0]); fi.value = ''; };
    if (S.recon && S.recon.res) renderReconBody();
    else if (!S.reconTried) {   // mở lại: lấy dữ liệu đối chiếu đã lưu trên máy chủ
      S.reconTried = true;
      $('#rbody').innerHTML = '<div class="boot">Đang tải dữ liệu đối chiếu đã lưu…</div>';
      Api.reconGet().then(async x => {
        if (!$('#rbody')) return;
        if (!x || !x.rows || !x.rows.length) { $('#rbody').innerHTML = ''; return; }
        S.recon = { files: x.files || [], rep: x.rows, at: x.at };
        await computeRecon(); if ($('#rbody')) renderReconBody();
      }).catch(() => { if ($('#rbody')) $('#rbody').innerHTML = ''; });
    }
  }
  async function loadReport(file) {
    if (!window.XLSX) { toast('Thư viện Excel chưa tải xong, thử lại sau giây lát', { error: true }); return; }
    $('#rbody').innerHTML = '<div class="boot">Đang đối chiếu…</div>';
    try {
      const wb = await readFile(file), neu = parseReport(wb.sheets[0].aoa);
      const nd = neu.map(r => r.date).filter(Boolean).sort();
      if (!nd.length) throw new Error('Cột ngày báo số không đọc được ngày nào');
      // Gộp với dữ liệu đã lưu: file mới thay các ngày nó có, giữ các ngày cũ ngoài khoảng đó
      let old = null; try { old = await Api.reconGet(); } catch (e) { old = null; }
      const from = nd[0], to = nd[nd.length - 1], inNew = new Set(neu.map(r => r.imei));
      const keep = ((old && old.rows) || []).filter(r => !inNew.has(r.imei) && (!r.date || r.date < from || r.date > to));
      const rows = keep.concat(neu).map(r => { const o = {}; for (const k in r) if (r[k] != null && r[k] !== '') o[k] = r[k]; return o; });
      const files = ((old && old.files) || []).concat([{ name: file.name, from, to, n: neu.length, at: new Date().toISOString() }]).slice(-30);
      let saved = true; try { await Api.reconSave(rows, files); } catch (e) { saved = false; toast('Chưa lưu được dữ liệu đối chiếu trên máy chủ: ' + e.message, { error: true, ms: 8000 }); }
      S.recon = { files, rep: rows, at: saved ? new Date().toISOString() : null };
      slSaveProject(neu, file.name).then(r => toast(`Số liệu: đã lưu ${r.n} máy dự án từ file này — tab Số liệu tự trừ khỏi số bán`, { ms: 6000 }))
        .catch(e => toast('Chưa lưu được số dự án cho tab Số liệu: ' + e.message, { error: true, ms: 8000 }));
      await computeRecon(); renderReconBody();
    } catch (e) { $('#rbody').innerHTML = ''; fail(new Error('Không đối chiếu được: ' + e.message)); }
  }
  function reconTable(items, kind) {
    if (!items.length) return '<p class="muted">Không có.</p>';
    const head = { miss: ['IMEI', 'Sale (app)', 'Shop / Kênh', 'Ngày phân công', 'Tích chấm lúc'],
      wrong: ['IMEI', 'Sale (app)', 'NV báo số', 'Ngày phân công', 'Ngày báo số', 'Lệch', 'App'],
      untick: ['IMEI', 'Sale (app)', 'NV báo số', 'Ngày phân công', 'Ngày báo số', 'Store'],
      outside: ['IMEI', 'NV báo số', 'Model', 'Ngày báo số', 'Store'] }[kind];
    const row = ({ t, r }) => {
      const sale = t ? esc(userName(t.sale)) : '', shop = t ? esc([t.shop, t.channel].filter(Boolean).join(' · ')) : '';
      const nv = r ? `${esc(r.name)}${r.code ? ` <span class="muted small">${esc(r.code)}</span>` : ''}` : '';
      if (kind === 'miss') return [esc(t.imei), sale, shop, fmtDate(t.date), fmtTime(t.done_at)];
      if (kind === 'wrong') { const n = dDiff(r.date, t.date); return [esc(r.imei), sale, nv, fmtDate(t.date), fmtDate(r.date),
        `<span class="pill ${n < 0 ? 'today' : 'late'}">${n < 0 ? `Sớm ${-n} ngày` : `Muộn ${n} ngày`}</span>`, t.done ? 'Đã tích' : '<span class="pill today">Chưa tích</span>']; }
      if (kind === 'untick') return [esc(r.imei), sale, nv, fmtDate(t.date), r.date ? fmtDate(r.date) : '', esc(r.store)];
      return [esc(r.imei), nv, esc(r.model), r.date ? fmtDate(r.date) : '', esc(r.store)];
    };
    return `<div class="tbl-wrap"><table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>
      ${items.slice(0, 300).map(it => `<tr>${row(it).map((c, i) => `<td${i === 0 ? ' class="mono"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      ${items.length > 300 ? `<p class="muted small">Hiện 300/${items.length} dòng — xuất Excel để xem đủ.</p>` : ''}`;
  }
  function renderReconBody() {
    const R = S.recon, x = R.res;
    const sec = (kind, cls, icon, title, desc, items, open, action) => `<details class="card" ${open ? 'open' : ''}>
      <summary style="cursor:pointer"><b>${icon} ${title}</b> <span class="pill ${items.length ? cls : 'done'}">${items.length}</span></summary>
      <p class="muted small">${desc}</p>${items.length && action ? `<div style="margin:8px 0">${action}</div>` : ''}${reconTable(items, kind)}</details>`;
    const lf = (R.files || [])[R.files ? R.files.length - 1 : 0];
    $('#rbody').innerHTML = `<div class="card"><h3>Kết quả đối chiếu — <span style="color:var(--ok)">đã cập nhật đến ngày ${fmtDate(R.to)}</span></h3>
      <p class="small muted" style="margin-top:0">${R.rep.length} IMEI báo số · từ ${fmtDate(R.from)} đến <b>${fmtDate(R.to)}</b>${x.dupRep ? ` · ${x.dupRep} IMEI lặp trong báo cáo` : ''}
        ${lf ? `<br>Lần tải gần nhất: <b>${esc(lf.name)}</b> (${fmtDate(lf.from)} → ${fmtDate(lf.to)}) lúc ${fmtTime(lf.at)}` : ''}${R.files && R.files.length > 1 ? ` · đã gộp ${R.files.length} file` : ''}
        <br>Dữ liệu được lưu lại — lần sau mở không cần tải lại. Tải file mới thì web gộp thêm (file mới thay các ngày trùng).</p>
      <div class="stats">
        <div class="stat late"><b>${x.miss.length}</b><span>🔴 Tích nhưng báo cáo không có</span></div>
        <div class="stat today"><b>${x.wrong.length}</b><span>🟠 Báo số sai ngày phân công</span></div>
        <div class="stat next"><b>${x.untick.length}</b><span>🟡 Có báo cáo, app chưa tích</span></div>
        <div class="stat done"><b>${x.ok.length}</b><span>✅ Khớp</span></div>
      </div>
      ${x.miss.length ? `<div class="alert bad"><span>🚨</span><div><b>${x.miss.length} IMEI đã tích "đã chấm" trên app nhưng KHÔNG có trong báo cáo center</b> — có thể sale tích nhầm hoặc chấm chưa thành công. Kiểm tra ngay!</div></div>` : ''}
      <div class="row" style="margin-top:12px"><button class="btn primary" id="rexp">Xuất Excel kết quả</button><button class="btn" id="rre">Đối chiếu lại</button><button class="btn danger" id="rclr">Xoá dữ liệu đã lưu</button></div></div>
      ${sec('miss', 'late', '🔴', 'Đã tích chấm trên app nhưng báo cáo KHÔNG có', `IMEI đã tích, ngày phân công hoặc ngày tích nằm trong khoảng ${fmtDate(R.from)} → ${fmtDate(R.to)}, nhưng không có trong file báo cáo. Bỏ tích để IMEI quay lại danh sách cần chấm của sale (bot sẽ nhắc).`, x.miss, true, '<button class="btn danger" id="runmark">Bỏ tích các IMEI này (để sale chấm lại)</button>')}
      ${sec('wrong', 'today', '🟠', 'Báo số không đúng ngày phân công', 'Ngày báo số (Timing Date) trong báo cáo khác ngày chấm được phân công trên app.', x.wrong, true)}
      ${sec('untick', 'next', '🟡', 'Có trong báo cáo nhưng app chưa tích', 'Sale đã báo số nhưng quên tích "đã chấm" trên app.', x.untick, false, '<button class="btn" id="rmark">Đánh dấu đã chấm các IMEI này</button>')}
      ${sec('outside', 'next', '⚪', 'Có trong báo cáo nhưng không được phân công trên app', 'IMEI không có trong danh sách phân công (60 ngày trước → 30 ngày sau khoảng báo cáo).', x.outside, false)}`;
    $('#rre').onclick = async () => { try { await computeRecon(); renderReconBody(); toast('Đã đối chiếu lại'); } catch (e) { fail(e); } };
    $('#rexp').onclick = exportRecon;
    $('#rclr').onclick = async () => {
      if (!await confirmBox('Xoá dữ liệu đối chiếu?', 'Xoá toàn bộ dữ liệu báo cáo center đã lưu. Lần sau phải tải lại file.', 'Xoá', true)) return;
      try { await Api.reconSave([], []); S.recon = null; renderRecon(); toast('Đã xoá dữ liệu đối chiếu'); } catch (e) { fail(e); }
    };
    if ($('#runmark')) $('#runmark').onclick = async () => {
      if (!await confirmBox('Bỏ tích đã chấm?', `${x.miss.length} IMEI sẽ chuyển về "chưa chấm" để sale chấm lại.`, 'Bỏ tích', true)) return;
      try { await Api.setDone(x.miss.map(i => i.t.id), false); await computeRecon(); renderReconBody(); toast('Đã bỏ tích'); } catch (e) { fail(e); }
    };
    if ($('#rmark')) $('#rmark').onclick = async () => {
      if (!await confirmBox('Đánh dấu đã chấm?', `${x.untick.length} IMEI có trong báo cáo sẽ được đánh dấu "đã chấm".`, 'Đánh dấu')) return;
      try { await Api.setDone(x.untick.map(i => i.t.id), true); await computeRecon(); renderReconBody(); toast('Đã đánh dấu'); } catch (e) { fail(e); }
    };
  }
  function exportRecon() {
    const R = S.recon, x = R.res, wb = XLSX.utils.book_new();
    const base = ({ t, r }) => ({ 'IMEI': (t || r).imei, 'Sale (app)': t ? userName(t.sale) : '', 'Shop / Kênh': t ? [t.shop, t.channel].filter(Boolean).join(' · ') : '',
      'Ngày phân công': t ? fmtDate(t.date) : '', 'Tích chấm lúc': t ? fmtTime(t.done_at) : '', 'NV báo số': r ? r.name : '', 'Code NV': r ? r.code : '',
      'Ngày báo số': r && r.date ? fmtDate(r.date) : '', 'Store': r ? r.store : '', 'Model': r ? r.model : (t && t.model) || '' });
    const add = (name, items) => { const ws = XLSX.utils.json_to_sheet(items.length ? items.map(base) : [{ 'IMEI': 'Không có' }]); ws['!cols'] = Array(10).fill({ wch: 18 }); XLSX.utils.book_append_sheet(wb, ws, name); };
    add('Tich nhung BC khong co', x.miss); add('Sai ngay phan cong', x.wrong); add('BC co - app chua tich', x.untick); add('Ngoai phan cong', x.outside); add('Khop', x.ok);
    XLSX.writeFile(wb, `doi-chieu-imei_${R.from}_${R.to}.xlsx`);
  }

  /* ---------- Tài khoản ---------- */
  function renderUsers() {
    $('#ab').innerHTML = `<div class="card"><div class="row" style="align-items:center"><h3 style="margin:0">Tài khoản (${S.users.length})</h3><button class="btn primary" id="add">+ Thêm tài khoản</button></div>
      <div class="tbl-wrap" style="margin-top:10px"><table><thead><tr><th>Tên đăng nhập</th><th>Họ tên</th><th>Vai trò</th><th>Trạng thái</th><th>Zalo</th><th></th></tr></thead><tbody>
      ${S.users.map(u => `<tr><td class="mono">${esc(u.username)}</td><td>${esc(u.full_name || '')}</td><td>${u.role === 'admin' ? 'Quản lý' : 'Sale'}</td>
        <td>${u.active ? '<span class="pill done">Hoạt động</span>' : '<span class="pill late">Đã khoá</span>'}</td>
        <td>${u.zalo ? `<span class="pill done">${esc(u.zalo)}</span>` : '<span class="muted small">Chưa liên kết</span>'}</td>
        <td><button class="btn sm" data-edit="${esc(u.username)}">Sửa / đặt lại mật khẩu</button></td></tr>`).join('')}
      </tbody></table></div></div>`;
    $('#add').onclick = () => editUser(null);
    $$('[data-edit]').forEach(b => b.onclick = () => editUser(S.users.find(u => u.username === b.dataset.edit)));
  }
  function editUser(u, onSaved) {
    const isNew = !u; u = u || { username: '', full_name: '', role: 'sale', active: true };
    modal(`<h3>${isNew ? 'Thêm tài khoản' : 'Sửa tài khoản'}</h3>
      <label class="f">Tên đăng nhập (không dấu, không cách)</label><input type="text" id="uu" value="${esc(u.username)}" ${isNew ? '' : 'disabled'} autocapitalize="none">
      <label class="f">Họ tên</label><input type="text" id="un" value="${esc(u.full_name || '')}">
      <label class="f">Vai trò</label><select id="ur"><option value="sale" ${u.role === 'sale' ? 'selected' : ''}>Sale</option><option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Quản lý</option></select>
      <label class="f">${isNew ? 'Mật khẩu' : 'Mật khẩu mới (để trống = giữ nguyên)'}</label><input type="text" id="up" autocomplete="new-password">
      <label style="display:flex;gap:8px;align-items:center;margin-top:12px"><input type="checkbox" class="chk" id="ua" ${u.active ? 'checked' : ''}> Cho phép đăng nhập</label>
      <div class="err" id="ue"></div>
      <div class="acts"><button class="btn" data-x>Huỷ</button><button class="btn primary" data-ok>Lưu</button></div>`, (m, close) => {
      if (isNew) $('#un', m).oninput = e => { if (!$('#uu', m).dataset.touched) $('#uu', m).value = slug(e.target.value); };
      $('#uu', m).oninput = e => { e.target.dataset.touched = 1; };
      m.querySelector('[data-x]').onclick = close;
      m.querySelector('[data-ok]').onclick = async () => {
        try {
          const un = slug($('#uu', m).value);
          await Api.saveUser({ username: un, full_name: $('#un', m).value.trim(), role: $('#ur', m).value, password: $('#up', m).value, active: $('#ua', m).checked });
          close(); toast('Đã lưu tài khoản');
          if (onSaved) return onSaved(un);
          S.users = await Api.users(); renderUsers();
        } catch (e) { $('#ue', m).textContent = e.message; }
      };
    });
  }

  /* ================= KHỞI ĐỘNG ================= */
  window.addEventListener('imei:logout', () => { S.user = null; renderLogin('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.'); });
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
  (async function boot() {
    if (Api.hasToken()) {
      try { S.user = await Api.me(); return enter(); }
      catch (e) { if (!e.auth) return renderLogin(e.message); }
    }
    renderLogin();
  })();
})();
