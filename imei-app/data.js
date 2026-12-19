/* Lớp dữ liệu: Supabase (khi đã điền config.js) hoặc chế độ dùng thử lưu trên trình duyệt */
(function () {
  const cfg = window.IMEI_CONFIG || {};
  const ONLINE = !!(cfg.supabaseUrl && cfg.supabaseAnonKey);
  const TOKEN_KEY = 'imei_token';

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} },
  };

  const pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const addDays = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return ymd(d); };
  const today = () => ymd(new Date());

  /* ---------------- Supabase ---------------- */
  async function rpc(fn, args) {
    const url = cfg.supabaseUrl.replace(/\/$/, '') + '/rest/v1/rpc/' + fn;
    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: Object.assign({ apikey: cfg.supabaseAnonKey, 'Content-Type': 'application/json' },
          /^eyJ/.test(cfg.supabaseAnonKey) ? { Authorization: 'Bearer ' + cfg.supabaseAnonKey } : {}),
        body: JSON.stringify(args || {}),
      });
    } catch (e) { throw new Error('Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.'); }
    const text = await res.text();
    let data = null; try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
    if (!res.ok) {
      const err = new Error((data && data.message) || 'Lỗi máy chủ (' + res.status + ')');
      if (data && data.code === '28000') err.auth = true;
      throw err;
    }
    return data;
  }

  const Online = {
    login: (u, p) => rpc('app_login', { p_username: u, p_password: p }),
    me: t => rpc('app_me', { p_token: t }),
    logout: t => rpc('app_logout', { p_token: t }),
    changePassword: (t, o, n) => rpc('app_change_password', { p_token: t, p_old: o, p_new: n }),
    saleTasks: t => rpc('sale_tasks', { p_token: t, p_done_days: 30 }),
    setDone: (t, ids, done) => rpc('sale_set_done', { p_token: t, p_ids: ids, p_done: done }),
    adminTasks: (t, f) => rpc('admin_tasks', { p_token: t, p_from: f.from, p_to: f.to, p_sale: f.sale || null }),
    importRows: (t, rows, pw, batch) => rpc('admin_import', { p_token: t, p_rows: rows, p_default_password: pw || null, p_batch: batch }),
    importNotify: (t, batch) => rpc('admin_import_notify', { p_token: t, p_batch: batch }),
    existingImeis: (t, imeis) => rpc('admin_existing_imeis', { p_token: t, p_imeis: imeis }),
    duplicateImeis: t => rpc('admin_duplicate_imeis', { p_token: t }),
    deleteTasks: (t, ids) => rpc('admin_delete_tasks', { p_token: t, p_ids: ids }),
    setTaskDate: (t, ids, date) => rpc('admin_set_task_date', { p_token: t, p_ids: ids, p_date: date }),
    setTaskSale: (t, ids, sale) => rpc('admin_set_task_sale', { p_token: t, p_ids: ids, p_sale: sale }),
    users: t => rpc('admin_users', { p_token: t }),
    saveUser: (t, u) => rpc('admin_save_user', { p_token: t, p_username: u.username, p_full_name: u.full_name,
      p_password: u.password || null, p_role: u.role, p_active: u.active }),
    zaloCode: t => rpc('zalo_link_code', { p_token: t }),
    zaloStatus: t => rpc('zalo_status', { p_token: t }),
    zaloUnlink: t => rpc('zalo_unlink', { p_token: t }),
    remind: (t, users) => rpc('admin_remind', { p_token: t, p_usernames: users }),
    zaloGroup: (t, action) => rpc('admin_zalo_group', { p_token: t, p_action: action || 'status' }),
    mwgMy: (t, kind) => rpc('mwg_my', { p_token: t, p_kind: kind }),
    mwgUpload: (t, kind, name, headers, rows, batchId) => rpc('admin_mwg_upload', { p_token: t, p_kind: kind, p_name: name, p_headers: headers, p_rows: rows, p_batch_id: batchId || null }),
    mwgBatches: (t, kind) => rpc('admin_mwg_batches', { p_token: t, p_kind: kind }),
    mwgRows: (t, id) => rpc('admin_mwg_rows', { p_token: t, p_batch_id: id }),
    mwgDelete: (t, id) => rpc('admin_mwg_delete', { p_token: t, p_batch_id: id }),
    shops: t => rpc('admin_shops', { p_token: t }),
    shopsSet: (t, sale, shops, ch) => rpc('admin_shops_set', { p_token: t, p_sale: sale, p_shops: shops, p_channel: ch || 'mwg' }),
    pmhImport: (t, rows, pw) => rpc('admin_pmh_import', { p_token: t, p_rows: rows, p_default_password: pw || null }),
    pmhList: (t, f) => rpc('admin_pmh_list', { p_token: t, p_from: f.from, p_to: f.to }),
    pmhDelete: (t, ids) => rpc('admin_pmh_delete', { p_token: t, p_ids: ids }),
    pmhMy: t => rpc('pmh_my', { p_token: t }),
    pmhShops: (t, list) => rpc('admin_pmh_shops', { p_token: t, p_list: list || null }),
    schemaVersion: () => rpc('app_schema_version', {}),
    slUpload: (t, month, rows, name) => rpc('admin_sl_upload', { p_token: t, p_month: month, p_rows: rows, p_name: name || null }),
    slLive: (t, month) => rpc('sl_get', { p_token: t, p_month: month }),
    reconSave: (t, rows, files) => rpc('admin_recon_save', { p_token: t, p_rows: rows, p_files: files }),
    reconGet: t => rpc('admin_recon_get', { p_token: t }),
    slProject: (t, month, rows, name) => rpc('admin_sl_project', { p_token: t, p_month: month, p_rows: rows, p_name: name || null }),
    pmhUpdate: (t, id, shop, used) => rpc('pmh_update', { p_token: t, p_id: id, p_shop: shop || null, p_used: !!used }),
    pmhPg: (t, id, sent) => rpc('pmh_pg', { p_token: t, p_id: id, p_sent: !!sent }),
    pmhOpen: (t, ids, open) => rpc('admin_pmh_open', { p_token: t, p_ids: ids, p_open: !!open }),
    pmhReset: (t, ids) => rpc('admin_pmh_reset', { p_token: t, p_ids: ids }),
    pmhUsed: (t, ids) => rpc('admin_pmh_used', { p_token: t, p_ids: ids }),
    pmhExport: (t, ch, name, shop) => rpc('pmh_export', { p_token: t, p_channel: ch, p_name: name || '', p_shop: shop }),
  };

  /* ---------------- Dùng thử (localStorage) ---------------- */
  const DB_KEY = 'imei_demo_db_v1';
  function hash(s) { // băm đơn giản chỉ dùng cho bản dùng thử
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16) + (h1 >>> 0).toString(16);
  }
  function seed() {
    const t = today();
    const db = { seq: 1, users: [
      { username: 'admin', full_name: 'Quản lý', role: 'admin', active: true, pw: hash('admin123'), created_at: new Date().toISOString() },
      { username: 'sale01', full_name: 'Nguyễn Văn An', role: 'sale', active: true, pw: hash('123456'), created_at: new Date().toISOString() },
      { username: 'sale02', full_name: 'Trần Thị Bình', role: 'sale', active: true, pw: hash('123456'), created_at: new Date().toISOString() },
    ], sessions: {}, tasks: [] };
    const shops = { sale01: ['TGDĐ Lạng Sơn', 'Viettel Store Cao Lộc'], sale02: ['FPT Shop Bắc Ninh', 'CellphoneS Từ Sơn'] };
    const models = ['OPPO Reno12 F', 'OPPO A3', 'OPPO Find X8', 'OPPO A79'];
    let k = 0;
    for (const sale of ['sale01', 'sale02']) for (const off of [-2, -1, 0, 1, 2]) for (const shop of shops[sale]) for (let i = 0; i < 3; i++) {
      k++;
      const imei = '86' + String(1000000000000 + k * 7919).slice(-13);
      const done = off < 0 && i > 0;
      db.tasks.push({ id: db.seq++, imei, sale, date: addDays(t, off), shop, model: models[k % 4], note: '',
        done, done_at: done ? new Date().toISOString() : null, done_by: done ? sale : null, created_at: new Date().toISOString() });
    }
    return db;
  }
  let db = null;
  function load() {
    if (db) return db;
    try { db = JSON.parse(store.get(DB_KEY) || 'null'); } catch (e) { db = null; }
    if (!db) { db = seed(); save(); }
    return db;
  }
  function save() {
    try { localStorage.setItem(DB_KEY, JSON.stringify(db)); }
    catch (e) { throw new Error('Bộ nhớ trình duyệt đầy — bản dùng thử chỉ phù hợp dữ liệu nhỏ. Hãy kết nối Supabase.'); }
  }
  const delay = v => new Promise(r => setTimeout(() => r(v), 120));
  function auth(t) {
    const d = load(), un = d.sessions[t], u = d.users.find(x => x.username === un && x.active);
    if (!u) { const e = new Error('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại'); e.auth = true; throw e; }
    return u;
  }
  function admin(t) { const u = auth(t); if (u.role !== 'admin') throw new Error('Chỉ quản lý mới có quyền này'); return u; }
  const pub = u => ({ username: u.username, full_name: u.full_name, role: u.role });
  const clone = x => JSON.parse(JSON.stringify(x));
  const sortTasks = a => a.sort((x, y) => (x.date + x.sale + (x.shop || '') + x.imei).localeCompare(y.date + y.sale + (y.shop || '') + y.imei));

  const shopKey = v => String(v == null ? '' : v).normalize('NFC').replace(/[\u00a0\u200b\ufeff]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  const pmhOk = (d, name) => !(d.pmhShops && d.pmhShops.length) || d.pmhShops.some(x => shopKey(x) === shopKey(name));
  // Sale xem PMH: chưa gửi PG → ẩn 4 ký tự cuối
  const saleView = p => p.pg_sent || p.used ? p : Object.assign(p, { masked: true, code: p.code.slice(0, -4) + '****' });
  const DLD = +cfg.deadlineDays || 6;   // ngày chấm ≤ ngày active + DLD
  const Local = {
    async login(u, p) {
      const d = load(), usr = d.users.find(x => x.username === String(u).trim().toLowerCase() && x.active);
      if (!usr || usr.pw !== hash(p)) throw new Error('Sai tài khoản hoặc mật khẩu');
      const t = 'demo_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
      d.sessions[t] = usr.username; save();
      return delay(Object.assign({ token: t }, pub(usr)));
    },
    async me(t) { return delay(pub(auth(t))); },
    async logout(t) { const d = load(); delete d.sessions[t]; save(); },
    async changePassword(t, o, n) {
      const u = auth(t);
      if (u.pw !== hash(o)) throw new Error('Mật khẩu cũ không đúng');
      if (!n || n.length < 6) throw new Error('Mật khẩu mới tối thiểu 6 ký tự');
      u.pw = hash(n); save();
    },
    async saleTasks(t) {
      const u = auth(t), lim = addDays(today(), -30);
      const td = today();
      return delay(clone(sortTasks(load().tasks.filter(x => x.sale === u.username && (!x.done || x.date >= lim))))
        .map(x => x.date > td && !x.done ? Object.assign(x, { locked: true, imei: x.imei.slice(0, -5) + '*****' }) : x));
    },
    async setDone(t, ids, done) {
      const u = auth(t), set = new Set(ids); let n = 0;
      for (const x of load().tasks) if (set.has(x.id) && (u.role === 'admin' || (x.sale === u.username && (x.date <= today() || !done)))) {
        x.done = done; x.done_at = done ? new Date().toISOString() : null; x.done_by = done ? u.username : null; n++;
      }
      save(); return delay(n);
    },
    async adminTasks(t, f) {
      admin(t);
      return delay(clone(sortTasks(load().tasks.filter(x => x.date >= f.from && x.date <= f.to && (!f.sale || x.sale === f.sale)))));
    },
    async importNotify(t) { admin(t); return delay({ skipped: 'Bản dùng thử không gửi Zalo' }); },
    async duplicateImeis(t) {
      admin(t); const d = load(), n = new Map(); for (const x of d.tasks) n.set(x.imei, (n.get(x.imei) || 0) + 1);
      return delay(clone(sortTasks(d.tasks.filter(x => n.get(x.imei) > 1))).sort((a, b) => a.imei.localeCompare(b.imei) || a.date.localeCompare(b.date)));
    },
    async existingImeis(t, imeis) { admin(t); const s = new Set(imeis); return delay([...new Set(load().tasks.filter(x => s.has(x.imei)).map(x => x.imei))]); },
    async importRows(t, rows, pw, batch) {
      const over = rows.filter(r => r.active_date && r.date > addDays(r.active_date, DLD)).length;
      rows = rows.filter(r => !(r.active_date && r.date > addDays(r.active_date, DLD)));
      admin(t); const d = load(); let users_created = 0, inserted = 0, updated = 0;
      if (pw) for (const r of rows) {
        const un = r.sale.toLowerCase();
        if (!d.users.some(x => x.username === un)) {
          d.users.push({ username: un, full_name: r.sale_name || un, role: 'sale', active: true, pw: hash(pw), created_at: new Date().toISOString() });
          users_created++;
        }
      }
      // Lọc trùng: IMEI đã có trên hệ thống (bất kỳ ngày nào) → bỏ qua; trong file mỗi IMEI lấy ngày chấm sớm nhất
      const have = new Set(d.tasks.map(x => x.imei)), existed = new Set();
      for (const r of rows.slice().sort((a, b) => a.date.localeCompare(b.date))) {
        if (have.has(r.imei)) { if (!d.tasks.some(x => x.imei === r.imei && x.batch === batch)) existed.add(r.imei); continue; }
        have.add(r.imei);
        d.tasks.push({ id: d.seq++, imei: r.imei, date: r.date, done: false, done_at: null, done_by: null, batch, created_at: new Date().toISOString(),
          sale: r.sale.toLowerCase(), shop: r.shop || null, model: r.model || null, note: r.note || null, channel: r.channel || null, active_date: r.active_date || null });
        inserted++;
      }
      save(); return delay({ inserted, updated, existed: existed.size, users_created, over });
    },
    async setTaskDate(t, ids, date) {
      admin(t); if (!date) throw new Error('Chọn ngày chấm mới');
      const d = load(), s = new Set(ids); let updated = 0, skipped = 0, over = 0;
      for (const x of d.tasks) if (s.has(x.id) && x.date !== date) {
        if (x.active_date && date > addDays(x.active_date, DLD)) { over++; continue; }
        if (d.tasks.some(y => y !== x && y.imei === x.imei && y.date === date)) { skipped++; continue; }
        x.date = date; updated++;
      }
      save(); return delay({ updated, skipped, over });
    },
    async setTaskSale(t, ids, sale) {
      admin(t); const d = load(), s = new Set(ids), un = String(sale || '').toLowerCase();
      if (!d.users.some(u => u.username === un && u.role === 'sale' && u.active)) throw new Error('Không tìm thấy tài khoản sale này');
      let updated = 0;
      for (const x of d.tasks) if (s.has(x.id) && x.sale !== un) { x.sale = un; updated++; }
      save(); return delay({ updated });
    },
    async deleteTasks(t, ids) {
      admin(t); const d = load(), set = new Set(ids), before = d.tasks.length;
      d.tasks = d.tasks.filter(x => !set.has(x.id)); save(); return delay(before - d.tasks.length);
    },
    async users(t) {
      admin(t);
      return delay(load().users.map(u => ({ username: u.username, full_name: u.full_name, role: u.role, active: u.active, created_at: u.created_at }))
        .sort((a, b) => (a.role + a.username).localeCompare(b.role + b.username)));
    },
    async saveUser(t, u) {
      const me = admin(t), d = load(), un = String(u.username || '').trim().toLowerCase();
      if (!/^[a-z0-9._-]{2,40}$/.test(un)) throw new Error('Tên đăng nhập chỉ gồm chữ không dấu, số, . _ - (2–40 ký tự)');
      if (un === me.username && (u.role !== 'admin' || !u.active)) throw new Error('Không thể tự hạ quyền hoặc khoá chính tài khoản đang dùng');
      if (u.password && u.password.length < 6) throw new Error('Mật khẩu tối thiểu 6 ký tự');
      const ex = d.users.find(x => x.username === un);
      if (ex) { Object.assign(ex, { full_name: u.full_name, role: u.role, active: u.active }); if (u.password) ex.pw = hash(u.password); }
      else {
        if (!u.password) throw new Error('Cần nhập mật khẩu cho tài khoản mới');
        d.users.push({ username: un, full_name: u.full_name, role: u.role, active: u.active, pw: hash(u.password), created_at: new Date().toISOString() });
      }
      save();
    },
    async zaloStatus(t) { auth(t); return { linked: false, demo: true }; },
    async zaloCode() { throw new Error('Liên kết Zalo cần kết nối Supabase (bản dùng thật).'); },
    async zaloUnlink() {},
    async zaloGroup(t) { admin(t); return { demo: true, set: false }; },
    async mwgMy(t, kind) {
      const u = auth(t), d = load(), m = d.mwg || { batches: [], rows: [] };
      return delay(clone(m.batches.filter(b => b.kind === kind && m.rows.some(r => r.batch_id === b.id && r.sale === u.username))
        .sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 12)
        .map(b => Object.assign({}, b, { rows: m.rows.filter(r => r.batch_id === b.id && r.sale === u.username).map(r => r.data) }))));
    },
    async mwgUpload(t, kind, name, headers, rows, batchId) {
      admin(t); const d = load(); d.mwg = d.mwg || { batches: [], rows: [] };
      let id = batchId;
      if (!id) { id = d.seq++; d.mwg.batches.push({ id, kind, name: name || 'Không tên', headers, created_at: new Date().toISOString() }); }
      for (const r of rows) if (r.sale) d.mwg.rows.push({ batch_id: id, sale: r.sale.toLowerCase(), data: r.data });
      save(); return delay(id);
    },
    async mwgBatches(t, kind) {
      admin(t); const m = load().mwg || { batches: [], rows: [] };
      return delay(clone(m.batches.filter(b => b.kind === kind).sort((a, b) => b.created_at.localeCompare(a.created_at)).map(b => {
        const rs = m.rows.filter(r => r.batch_id === b.id);
        return Object.assign({}, b, { rows: rs.length, sales: new Set(rs.map(r => r.sale)).size });
      })));
    },
    async mwgRows(t, id) { admin(t); const m = load().mwg || { rows: [] }; return delay(clone(m.rows.filter(r => r.batch_id === id).map(r => ({ sale: r.sale, data: r.data })))); },
    async shops(t) { admin(t); return delay(clone(load().shops || [])); },
    async shopsSet(t, sale, shops, ch) {
      admin(t); ch = ch === 'other' ? 'other' : 'mwg';
      const d = load(), un = sale.toLowerCase(), seen = new Set(), names = new Set(shops.map(s => String(s.name || '').trim()));
      d.shops = (d.shops || []).filter(s => !(s.sale === un && ((s.channel || 'mwg') === ch || names.has(s.name))));
      for (const s of shops) { const n = String(s.name || '').trim(); if (n && !seen.has(n)) { seen.add(n); d.shops.push({ sale: un, name: n, qty: s.qty ? +s.qty : null, channel: ch }); } }
      save(); return delay(seen.size);
    },
    async pmhImport(t, rows, pw) {
      admin(t); const d = load(); d.pmh = d.pmh || []; let users_created = 0, inserted = 0, updated = 0;
      if (pw) for (const r of rows) { const un = r.sale.toLowerCase(); if (!d.users.some(x => x.username === un)) { d.users.push({ username: un, full_name: r.sale_name || un, role: 'sale', active: true, pw: hash(pw), created_at: new Date().toISOString() }); users_created++; } }
      for (const r of rows) {
        const ex = d.pmh.find(p => p.code === r.code), v = { name: r.name || null, sale: r.sale.toLowerCase(), date: r.date, channel: r.channel === 'other' ? 'other' : 'mwg' };
        if (r.shop) { v.shop = r.shop; v.shop_admin = true; if (!ex || ex.shop !== r.shop) v.shop_at = new Date().toISOString(); }
        if (ex) { Object.assign(ex, v); updated++; } else { d.pmh.push(Object.assign({ id: d.seq++, code: r.code, shop: null, shop_at: null, used: false, used_at: null, used_by: null }, v)); inserted++; }
      }
      save(); return delay({ inserted, updated, users_created });
    },
    async pmhList(t, f) { admin(t); return delay(clone((load().pmh || []).filter(p => p.date >= f.from && p.date <= f.to))); },
    async pmhDelete(t, ids) { admin(t); const d = load(), s = new Set(ids), n = (d.pmh || []).length; d.pmh = (d.pmh || []).filter(p => !s.has(p.id)); save(); return delay(n - d.pmh.length); },
    async schemaVersion() { return '2026-12-19-a'; },
    async reconSave(t, rows, files) { admin(t); const d = load(); d.recon = { rows, files, at: new Date().toISOString() }; save(); return delay({ rows: rows.length }); },
    async reconGet(t) { admin(t); const x = load().recon; return delay(x ? clone(x) : null); },
    async slUpload(t, month, rows, name) {
      const u = admin(t); if (!rows || !rows.length) throw new Error('File không có dòng bán nào');
      const d = load(); d.sl = d.sl || {}; d.sl[month] = Object.assign(d.sl[month] || {}, { rows, name: name || null, at: new Date().toISOString(), by: u.username }); save();
      return delay({ month, rows: rows.length });
    },
    async slLive(t, month) { auth(t); const x = (load().sl || {})[month]; return delay(x ? clone({ rows: x.rows || [], name: x.name, at: x.at, proj: x.proj || null, proj_name: x.proj_name, proj_at: x.proj_at }) : null); },
    async slProject(t, month, rows, name) {
      admin(t); const d = load(); d.sl = d.sl || {}; d.sl[month] = Object.assign(d.sl[month] || { rows: [] }, { proj: rows, proj_name: name || null, proj_at: new Date().toISOString() }); save();
      return delay({ month, rows: rows.length });
    },
    async pmhShops(t, list) { admin(t); const d = load(); if (list) { d.pmhShops = list; save(); } return delay(clone(d.pmhShops || [])); },
    async pmhMy(t) {
      const u = auth(t), d = load(), lim = Date.now() - 60 * 864e5, td = today();
      return delay(clone({ pmh: clone((d.pmh || []).filter(p => p.sale === u.username && (p.date <= td || p.open_early) && (!p.used || new Date(p.used_at) > lim))
          .sort((a, b) => b.date.localeCompare(a.date) || a.id - b.id)).map(saleView),
        shops: (d.shops || []).filter(s => s.sale === u.username && ((s.channel || 'mwg') === 'other' || pmhOk(d, s.name))).map(s => ({ name: s.name, qty: s.qty, channel: s.channel || 'mwg' })) }));
    },
    async pmhOpen(t, ids, open) { admin(t); const d = load(), s = new Set(ids); let n = 0; for (const p of d.pmh || []) if (s.has(p.id)) { p.open_early = !!open; n++; } save(); return delay(n); },
    async pmhExport(t, ch, name, shop) {
      const u = auth(t), d = load(), td = today(); ch = ch === 'other' ? 'other' : 'mwg';
      const c = (d.shops || []).find(s => s.sale === u.username && (s.channel || 'mwg') === ch && shopKey(s.name) === shopKey(shop) && (ch === 'other' || pmhOk(d, s.name)));
      if (!c) throw new Error('Shop không nằm trong danh sách shop PMH được phân công cho bạn');
      const cand = (d.pmh || []).filter(p => p.sale === u.username && (p.channel || 'mwg') === ch && !p.used && !p.pg_sent && (p.date <= td || p.open_early)
        && (p.name || '') === (name || '') && (!p.shop_admin || shopKey(p.shop) === shopKey(c.name)))
        .sort((a, b) => (+!!(b.shop_admin && shopKey(b.shop) === shopKey(c.name)) - +!!(a.shop_admin && shopKey(a.shop) === shopKey(c.name))) || a.date.localeCompare(b.date) || a.id - b.id);
      const p = cand[0];
      if (!p) throw new Error('Hết hạn mức PMH này (hoặc các PMH còn lại đã được quản lý gán cho shop khác)');
      const now = new Date().toISOString();
      Object.assign(p, { shop: c.name, shop_at: now, pg_sent: true, pg_at: now, used: true, used_at: now, used_by: u.username }); save();
      return delay(clone(p));
    },
    async pmhUsed(t, ids) { const me = admin(t), d = load(), s = new Set(ids), now = new Date().toISOString(); let n = 0; for (const p of d.pmh || []) if (s.has(p.id) && !p.used) { Object.assign(p, { used: true, used_at: p.used_at || now, used_by: p.used_by || me.username }); n++; } save(); return delay(n); },
    async pmhReset(t, ids) { admin(t); const d = load(), s = new Set(ids); let n = 0; for (const p of d.pmh || []) if (s.has(p.id)) { Object.assign(p, { pg_sent: false, pg_at: null, used: false, used_at: null, used_by: null }); n++; } save(); return delay(n); },
    async pmhPg(t, id, sent) {
      const u = auth(t), d = load(), p = (d.pmh || []).find(x => x.id === id && (x.sale === u.username || u.role === 'admin'));
      if (!p) throw new Error('Không tìm thấy PMH');
      if (!sent) {
        if (u.role !== 'admin') throw new Error('PMH đã gửi PG — chỉ quản lý mới đặt lại được');
        Object.assign(p, { pg_sent: false, pg_at: null, used: false, used_at: null, used_by: null }); save(); return delay(clone(p));
      }
      if (u.role !== 'admin') {
        if (p.date > today() && !p.open_early) throw new Error('Chưa đến ngày giao PMH');
        if (!p.shop) throw new Error('Chọn shop trước khi gửi PG');
      }
      const now = new Date().toISOString();
      Object.assign(p, { pg_sent: true, pg_at: p.pg_at || now, used: true, used_at: p.used_at || now, used_by: p.used_by || u.username }); save();
      return delay(clone(p));
    },
    async pmhUpdate(t, id, shop, used) {
      const u = auth(t), d = load(), adm = u.role === 'admin', p = (d.pmh || []).find(x => x.id === id && (x.sale === u.username || adm));
      if (!p) throw new Error('Không tìm thấy PMH');
      if (!adm) {
        if (p.date > today() && !p.open_early) throw new Error('Chưa đến ngày giao PMH');
        if (p.pg_sent || p.used) throw new Error('PMH đã gửi PG — chỉ quản lý mới sửa được');
        if (used) throw new Error('Bấm “Gửi PG” để sử dụng PMH');
      }
      shop = (shop || '').trim() || null;
      if (p.shop_admin && !adm) {
        if (shopKey(shop || '') !== shopKey(p.shop || '')) throw new Error('Shop do quản lý gán sẵn, không đổi được. Liên hệ quản lý nếu cần đổi.');
        shop = p.shop;
      } else if (shop) { const pc = p.channel || 'mwg', c = (d.shops || []).find(s => s.sale === p.sale && shopKey(s.name) === shopKey(shop) && (s.channel || 'mwg') === pc && (pc === 'other' || pmhOk(d, s.name))); if (!c && !adm) throw new Error('Shop không nằm trong danh sách shop PMH được phân công cho bạn'); if (c) shop = c.name; }
      if (!adm) used = p.used;
      const now = new Date().toISOString();
      if (shop !== p.shop) p.shop_at = now;
      p.shop = shop;
      if (used && !p.used) { p.used_at = now; p.used_by = u.username; } if (!used) { p.used_at = null; p.used_by = null; }
      p.used = !!used; save();
      return delay(adm ? clone(p) : saleView(clone(p)));
    },
    async mwgDelete(t, id) { admin(t); const d = load(); if (d.mwg) { d.mwg.batches = d.mwg.batches.filter(b => b.id !== id); d.mwg.rows = d.mwg.rows.filter(r => r.batch_id !== id); } save(); },
    async remind(t, users) { admin(t); return delay({ sent: [], not_linked: users, nothing: [] }); },
    resetDemo() { store.del(DB_KEY); db = null; load(); },
  };

  const B = ONLINE ? Online : Local;
  const token = () => store.get(TOKEN_KEY);

  async function call(fn, ...args) {
    try { return await B[fn](token(), ...args); }
    catch (e) { if (e.auth) { store.del(TOKEN_KEY); window.dispatchEvent(new Event('imei:logout')); } throw e; }
  }

  window.Api = {
    online: ONLINE,
    today, addDays, ymd,
    hasToken: () => !!token(),
    async login(u, p) { const r = await B.login(u, p); store.set(TOKEN_KEY, r.token); return r; },
    async logout() { const t = token(); store.del(TOKEN_KEY); if (t) try { await B.logout(t); } catch (e) {} },
    me: () => call('me'),
    changePassword: (o, n) => call('changePassword', o, n),
    saleTasks: () => call('saleTasks'),
    setDone: (ids, done) => call('setDone', ids, done),
    adminTasks: f => call('adminTasks', f),
    importRows: (rows, pw, batch) => call('importRows', rows, pw, batch),
    importNotify: batch => call('importNotify', batch),
    existingImeis: imeis => call('existingImeis', imeis),
    duplicateImeis: () => call('duplicateImeis'),
    deleteTasks: ids => call('deleteTasks', ids),
    setTaskDate: (ids, date) => call('setTaskDate', ids, date),
    setTaskSale: (ids, sale) => call('setTaskSale', ids, sale),
    users: () => call('users'),
    saveUser: u => call('saveUser', u),
    zaloCode: () => call('zaloCode'),
    zaloStatus: () => call('zaloStatus'),
    zaloUnlink: () => call('zaloUnlink'),
    remind: users => call('remind', users),
    zaloGroup: action => call('zaloGroup', action),
    mwgMy: kind => call('mwgMy', kind),
    mwgUpload: (kind, name, headers, rows, batchId) => call('mwgUpload', kind, name, headers, rows, batchId),
    mwgBatches: kind => call('mwgBatches', kind),
    mwgRows: id => call('mwgRows', id),
    mwgDelete: id => call('mwgDelete', id),
    shops: () => call('shops'),
    shopsSet: (sale, shops, ch) => call('shopsSet', sale, shops, ch),
    pmhImport: (rows, pw) => call('pmhImport', rows, pw),
    pmhList: f => call('pmhList', f),
    pmhDelete: ids => call('pmhDelete', ids),
    pmhMy: () => call('pmhMy'),
    pmhShops: list => call('pmhShops', list),
    schemaVersion: () => B.schemaVersion().catch(() => null),
    slUpload: (month, rows, name) => call('slUpload', month, rows, name),
    slLive: month => call('slLive', month),
    reconSave: (rows, files) => call('reconSave', rows, files),
    reconGet: () => call('reconGet'),
    slProject: (month, rows, name) => call('slProject', month, rows, name),
    pmhUpdate: (id, shop, used) => call('pmhUpdate', id, shop, used),
    pmhPg: (id, sent) => call('pmhPg', id, sent),
    pmhOpen: (ids, open) => call('pmhOpen', ids, open),
    pmhReset: ids => call('pmhReset', ids),
    pmhUsed: ids => call('pmhUsed', ids),
    pmhExport: (ch, name, shop) => call('pmhExport', ch, name, shop),
    resetDemo: () => Local.resetDemo(),
  };
})();
