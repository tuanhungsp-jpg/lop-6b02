// Hàm máy chủ (Vercel) cho trang Quản trị tài khoản.
// Biến môi trường cần đặt trên Vercel (Settings → Environment Variables):
//   SUPABASE_SECRET_KEY : khoá secret (sb_secret_...) hoặc service_role của Supabase — KHÔNG để trong code
//   ADMIN_EMAILS        : email quản trị, nhiều email cách nhau dấu phẩy
//   SUPABASE_URL        : (tuỳ chọn) địa chỉ dự án Supabase
const BASE = (process.env.SUPABASE_URL || 'https://mwfukhhqagjpwqgsrevd.supabase.co').replace(/\/$/, '');
const KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const ADMINS = (process.env.ADMIN_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
const STORES = ['qt', 'bt'];
const UUID = /^[0-9a-f-]{36}$/i;

async function sb(path, opt = {}) {
  const r = await fetch(BASE + path, {
    ...opt,
    headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json', ...(opt.headers || {}) }
  });
  const t = await r.text();
  let j = null;
  try { j = t ? JSON.parse(t) : null } catch (e) { j = t }
  if (!r.ok) {
    const m = (j && (j.msg || j.message || j.error_description || j.error)) || ('HTTP ' + r.status);
    throw new Error(/already been registered|already exists/i.test(m) ? 'Email này đã có tài khoản' : m);
  }
  return j;
}
const cleanStores = a => [...new Set((Array.isArray(a) ? a : []).filter(s => STORES.includes(s)))];
async function grant(uid, stores) {
  if (!stores.length) return;
  await sb('/rest/v1/store_access?on_conflict=user_id,store', {
    method: 'POST',
    headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
    body: JSON.stringify(stores.map(s => ({ user_id: uid, store: s })))
  });
}
async function setStores(uid, stores) {
  await sb('/rest/v1/store_access?user_id=eq.' + encodeURIComponent(uid), { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
  await grant(uid, stores);
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Chỉ nhận POST' });
    if (!KEY) return res.status(500).json({ error: 'Chưa đặt SUPABASE_SECRET_KEY trên Vercel' });
    const tok = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!tok) return res.status(401).json({ error: 'Chưa đăng nhập' });
    const ur = await fetch(BASE + '/auth/v1/user', { headers: { apikey: KEY, Authorization: 'Bearer ' + tok } });
    if (!ur.ok) return res.status(401).json({ error: 'Phiên đăng nhập đã hết hạn, hãy đăng nhập lại' });
    const me = await ur.json();
    const isAdmin = ADMINS.includes(String(me.email || '').toLowerCase());
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});

    if (b.action === 'me') {
      if (isAdmin) await grant(me.id, STORES);
      return res.json({ admin: isAdmin });
    }
    if (!isAdmin) return res.status(403).json({ error: 'Chỉ tài khoản quản trị mới làm được việc này' });

    if (b.action === 'list') {
      const u = await sb('/auth/v1/admin/users?per_page=1000');
      const acc = await sb('/rest/v1/store_access?select=user_id,store');
      const users = (u.users || []).map(x => ({
        id: x.id, email: x.email || '', last_sign_in_at: x.last_sign_in_at || null,
        stores: acc.filter(a => a.user_id === x.id).map(a => a.store),
        admin: ADMINS.includes(String(x.email || '').toLowerCase()), self: x.id === me.id
      }));
      return res.json({ users });
    }
    if (b.action === 'create') {
      const email = String(b.email || '').trim().toLowerCase(), password = String(b.password || '');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: 'Email không hợp lệ' });
      if (password.length < 6) return res.status(400).json({ error: 'Mật khẩu cần ít nhất 6 ký tự' });
      const nu = await sb('/auth/v1/admin/users', { method: 'POST', body: JSON.stringify({ email, password, email_confirm: true }) });
      await grant(nu.id || (nu.user && nu.user.id), cleanStores(b.stores));
      return res.json({ ok: true });
    }
    if (!UUID.test(String(b.user_id || ''))) return res.status(400).json({ error: 'Thiếu tài khoản' });
    if (b.action === 'setStores') { await setStores(b.user_id, cleanStores(b.stores)); return res.json({ ok: true }) }
    if (b.action === 'password') {
      if (String(b.password || '').length < 6) return res.status(400).json({ error: 'Mật khẩu cần ít nhất 6 ký tự' });
      await sb('/auth/v1/admin/users/' + b.user_id, { method: 'PUT', body: JSON.stringify({ password: String(b.password) }) });
      return res.json({ ok: true });
    }
    if (b.action === 'delete') {
      if (b.user_id === me.id) return res.status(400).json({ error: 'Không thể tự xoá tài khoản của mình' });
      await sb('/auth/v1/admin/users/' + b.user_id, { method: 'DELETE' });
      return res.json({ ok: true });
    }
    return res.status(400).json({ error: 'Thao tác không hợp lệ' });
  } catch (e) {
    return res.status(500).json({ error: e.message || 'Lỗi máy chủ' });
  }
};
