-- =====================================================================
--  APP THEO DÕI CHẤM IMEI — chạy toàn bộ file này trong Supabase SQL Editor
--  (chạy lại nhiều lần vẫn an toàn)
-- =====================================================================
create extension if not exists pgcrypto with schema extensions;

-- ---------- BẢNG ----------
create table if not exists public.app_users (
  id            bigint generated always as identity primary key,
  username      text not null unique,
  full_name     text,
  password_hash text not null,
  role          text not null default 'sale' check (role in ('admin','sale')),
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);

alter table public.app_users add column if not exists zalo_chat_id  text unique;
alter table public.app_users add column if not exists zalo_name     text;
alter table public.app_users add column if not exists zalo_code     text;
alter table public.app_users add column if not exists zalo_code_exp timestamptz;

create table if not exists public.app_sessions (
  token      text primary key,
  user_id    bigint not null references public.app_users(id) on delete cascade,
  expires_at timestamptz not null
);

create table if not exists public.imei_tasks (
  id            bigint generated always as identity primary key,
  imei          text not null,
  sale_username text not null,
  task_date     date not null,
  shop          text,
  model         text,
  note          text,
  batch         text,
  done          boolean not null default false,
  done_at       timestamptz,
  done_by       text,
  created_at    timestamptz not null default now(),
  unique (imei, task_date)
);
alter table public.imei_tasks add column if not exists channel     text;
alter table public.imei_tasks add column if not exists active_date date;
create index if not exists imei_tasks_sale_idx on public.imei_tasks (sale_username, task_date);
create index if not exists imei_tasks_date_idx on public.imei_tasks (task_date);

-- Khoá truy cập trực tiếp: mọi thao tác chỉ đi qua các hàm bên dưới
alter table public.app_users    enable row level security;
alter table public.app_sessions enable row level security;
alter table public.imei_tasks   enable row level security;
revoke all on public.app_users, public.app_sessions, public.imei_tasks from anon, authenticated;

-- ---------- HÀM NỘI BỘ ----------
create or replace function public._auth(p_token text) returns public.app_users
language plpgsql security definer set search_path = public as $$
declare u public.app_users;
begin
  select a.* into u from app_sessions s join app_users a on a.id = s.user_id
   where s.token = p_token and s.expires_at > now() and a.active;
  if u.id is null then
    raise exception 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại' using errcode = '28000';
  end if;
  -- Ghi nhớ đăng nhập: còn dùng thì tự gia hạn thêm 1 năm (cập nhật tối đa 1 lần/ngày)
  update app_sessions set expires_at = now() + interval '365 days'
   where token = p_token and expires_at < now() + interval '364 days';
  return u;
end $$;

create or replace function public._admin(p_token text) returns public.app_users
language plpgsql security definer set search_path = public as $$
declare u public.app_users;
begin
  u := _auth(p_token);
  if u.role <> 'admin' then raise exception 'Chỉ quản lý mới có quyền này' using errcode = '42501'; end if;
  return u;
end $$;

create or replace function public._task_json(t public.imei_tasks) returns jsonb
language sql immutable as $$
  select jsonb_build_object('id',t.id,'imei',t.imei,'sale',t.sale_username,'date',t.task_date,
    'shop',t.shop,'channel',t.channel,'active_date',t.active_date,'model',t.model,'note',t.note,'done',t.done,'done_at',t.done_at,'done_by',t.done_by,'created_at',t.created_at)
$$;

-- ---------- ĐĂNG NHẬP ----------
create or replace function public.app_login(p_username text, p_password text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare u public.app_users; t text;
begin
  select * into u from app_users where username = lower(trim(p_username)) and active;
  if u.id is null or u.password_hash <> crypt(p_password, u.password_hash) then
    perform pg_sleep(0.4);
    raise exception 'Sai tài khoản hoặc mật khẩu';
  end if;
  delete from app_sessions where expires_at < now();
  t := encode(gen_random_bytes(24), 'hex');
  insert into app_sessions(token, user_id, expires_at) values (t, u.id, now() + interval '365 days');
  return jsonb_build_object('token',t,'username',u.username,'full_name',u.full_name,'role',u.role);
end $$;

create or replace function public.app_logout(p_token text) returns void
language sql security definer set search_path = public as $$
  delete from app_sessions where token = p_token
$$;

create or replace function public.app_me(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u public.app_users;
begin
  u := _auth(p_token);
  return jsonb_build_object('username',u.username,'full_name',u.full_name,'role',u.role);
end $$;

create or replace function public.app_change_password(p_token text, p_old text, p_new text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare u public.app_users;
begin
  u := _auth(p_token);
  if u.password_hash <> crypt(p_old, u.password_hash) then raise exception 'Mật khẩu cũ không đúng'; end if;
  if length(coalesce(p_new,'')) < 6 then raise exception 'Mật khẩu mới tối thiểu 6 ký tự'; end if;
  update app_users set password_hash = crypt(p_new, gen_salt('bf')) where id = u.id;
end $$;

-- ---------- SALE ----------
-- Trả về: mọi IMEI chưa chấm + IMEI đã chấm trong p_done_days ngày gần đây
create or replace function public.sale_tasks(p_token text, p_done_days int default 30) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u public.app_users;
begin
  u := _auth(p_token);
  return coalesce((
    select jsonb_agg(case when t.task_date > _vn_today() and not t.done
                          then _task_json(t) || jsonb_build_object('locked', true,
                               'imei', left(t.imei, greatest(length(t.imei) - 5, 0)) || '*****')
                          else _task_json(t) end
                     order by t.task_date, t.shop, t.imei)
      from imei_tasks t
     where t.sale_username = u.username
       and (not t.done or t.task_date >= current_date - p_done_days)
  ), '[]'::jsonb);
end $$;

create or replace function public.sale_set_done(p_token text, p_ids bigint[], p_done boolean) returns int
language plpgsql security definer set search_path = public as $$
declare u public.app_users; n int;
begin
  u := _auth(p_token);
  update imei_tasks set done = p_done,
         done_at = case when p_done then now() end,
         done_by = case when p_done then u.username end
   where id = any(p_ids)
     and (u.role = 'admin' or (sale_username = u.username and (task_date <= _vn_today() or not p_done)));
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------- QUẢN LÝ ----------
create or replace function public.admin_tasks(p_token text, p_from date, p_to date, p_sale text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform _admin(p_token);
  return coalesce((
    select jsonb_agg(_task_json(t) order by t.task_date, t.sale_username, t.shop, t.imei)
      from imei_tasks t
     where t.task_date between p_from and p_to
       and (coalesce(p_sale,'') = '' or t.sale_username = p_sale)
  ), '[]'::jsonb);
end $$;

-- p_rows: [{imei, sale, sale_name, date:'YYYY-MM-DD', shop, model, note}, ...]
create or replace function public.admin_import(p_token text, p_rows jsonb, p_default_password text default null, p_batch text default null)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare n_users int := 0; n_ins int := 0; n_upd int := 0; n_over int := 0; n_exist int := 0;
begin
  perform _admin(p_token);
  -- Ngày chấm không được sau hạn: ngày active + _deadline_days()
  select count(*) into n_over from jsonb_array_elements(p_rows) r
   where nullif(r->>'active_date', '') is not null and (r->>'date')::date > (r->>'active_date')::date + _deadline_days();

  if coalesce(p_default_password,'') <> '' then
    insert into app_users(username, full_name, password_hash, role)
    select s.un, s.nm, crypt(p_default_password, gen_salt('bf')), 'sale'
      from (select lower(trim(r->>'sale')) un, max(nullif(trim(r->>'sale_name'),'')) nm
              from jsonb_array_elements(p_rows) r
             where coalesce(trim(r->>'sale'),'') <> ''
             group by 1) s
    on conflict (username) do nothing;
    get diagnostics n_users = row_count;
  end if;

  with src as (
    -- Lọc trùng: mỗi IMEI chỉ 1 dòng (ngày chấm sớm nhất); IMEI đã có trên hệ thống (bất kỳ ngày nào) → bỏ qua
    select distinct on (trim(r->>'imei'))
           trim(r->>'imei') imei, lower(trim(r->>'sale')) sale, (r->>'date')::date d,
           nullif(trim(r->>'shop'),'') shop, nullif(trim(r->>'model'),'') model, nullif(trim(r->>'note'),'') note,
           nullif(trim(r->>'channel'),'') channel, nullif(r->>'active_date','')::date active_date
      from jsonb_array_elements(p_rows) r
     where coalesce(trim(r->>'imei'),'') <> '' and coalesce(trim(r->>'sale'),'') <> ''
       and (nullif(r->>'active_date', '') is null or (r->>'date')::date <= (r->>'active_date')::date + _deadline_days())
       and not exists (select 1 from imei_tasks t where t.imei = trim(r->>'imei'))
     order by trim(r->>'imei'), (r->>'date')::date
  ), up as (
    insert into imei_tasks(imei, sale_username, task_date, shop, model, note, channel, active_date, batch)
    select imei, sale, d, shop, model, note, channel, active_date, p_batch from src
    on conflict (imei, task_date) do nothing
    returning id
  )
  select count(*) into n_ins from up;
  select count(distinct trim(r->>'imei')) into n_exist from jsonb_array_elements(p_rows) r
   where exists (select 1 from imei_tasks t where t.imei = trim(r->>'imei') and coalesce(t.batch, '') <> coalesce(p_batch, ''));

  return jsonb_build_object('inserted', n_ins, 'updated', 0, 'existed', n_exist, 'users_created', n_users, 'over', n_over);
end $$;

create or replace function public.admin_delete_tasks(p_token text, p_ids bigint[]) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform _admin(p_token);
  delete from imei_tasks where id = any(p_ids);
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.admin_users(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform _admin(p_token);
  return coalesce((select jsonb_agg(jsonb_build_object('username',username,'full_name',full_name,
           'role',role,'active',active,'created_at',created_at,'zalo',zalo_name) order by role, username) from app_users), '[]'::jsonb);
end $$;

-- p_password để trống = giữ nguyên mật khẩu (bắt buộc khi tạo mới)
create or replace function public.admin_save_user(p_token text, p_username text, p_full_name text,
  p_password text, p_role text, p_active boolean) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare me public.app_users; un text := lower(trim(p_username));
begin
  me := _admin(p_token);
  if un !~ '^[a-z0-9._-]{2,40}$' then raise exception 'Tên đăng nhập chỉ gồm chữ không dấu, số, . _ - (2–40 ký tự)'; end if;
  if un = me.username and (p_role <> 'admin' or not p_active) then
    raise exception 'Không thể tự hạ quyền hoặc khoá chính tài khoản đang dùng';
  end if;
  if coalesce(p_password,'') <> '' and length(p_password) < 6 then raise exception 'Mật khẩu tối thiểu 6 ký tự'; end if;
  if exists (select 1 from app_users where username = un) then
    update app_users set full_name = p_full_name, role = p_role, active = p_active,
           password_hash = case when coalesce(p_password,'') <> '' then crypt(p_password, gen_salt('bf')) else password_hash end
     where username = un;
    if not p_active then delete from app_sessions s using app_users a where a.id = s.user_id and a.username = un; end if;
  else
    if coalesce(p_password,'') = '' then raise exception 'Cần nhập mật khẩu cho tài khoản mới'; end if;
    insert into app_users(username, full_name, password_hash, role, active)
    values (un, p_full_name, crypt(p_password, gen_salt('bf')), p_role, p_active);
  end if;
end $$;

-- ---------- PHÂN QUYỀN GỌI HÀM ----------
revoke execute on function public._auth(text), public._admin(text), public._task_json(public.imei_tasks) from public, anon, authenticated;
grant execute on function
  public.app_login(text,text), public.app_logout(text), public.app_me(text),
  public.app_change_password(text,text,text),
  public.sale_tasks(text,int), public.sale_set_done(text,bigint[],boolean),
  public.admin_tasks(text,date,date,text), public.admin_import(text,jsonb,text,text),
  public.admin_delete_tasks(text,bigint[]), public.admin_users(text),
  public.admin_save_user(text,text,text,text,text,boolean)
to anon;

-- ---------- TÀI KHOẢN QUẢN LÝ ĐẦU TIÊN ----------
-- Đăng nhập: admin / admin123  → vào app đổi mật khẩu ngay
insert into public.app_users(username, full_name, password_hash, role)
values ('admin', 'Quản lý', extensions.crypt('admin123', extensions.gen_salt('bf')), 'admin')
on conflict (username) do nothing;

-- =====================================================================
--  NHẮC CHẤM QUA ZALO BOT
--  (cần thêm các bước trong file zalo-setup.sql sau khi chạy file này)
-- =====================================================================
create extension if not exists pg_net;
create extension if not exists pg_cron;

create table if not exists public.app_settings (key text primary key, value text);
alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, authenticated;
-- Số ngày được chấm sau ngày active (mặc định 6): ngày chấm ≤ ngày active + số ngày này
create or replace function public._deadline_days() returns int
language sql stable as $$ select coalesce((select value::int from public.app_settings where key = 'deadline_days'), 6) $$;

create or replace function public._vn_today() returns date language sql stable as $$
  select (now() at time zone 'Asia/Ho_Chi_Minh')::date
$$;

create or replace function public._secret(p_name text) returns text
language sql security definer set search_path = public as $$
  select decrypted_secret from vault.decrypted_secrets where name = p_name limit 1
$$;

-- Gửi 1 tin Zalo (bất đồng bộ qua pg_net). Kết quả xem ở bảng net._http_response
create or replace function public._zalo_send(p_chat_id text, p_text text) returns bigint
language plpgsql security definer set search_path = public as $$
declare tk text := _secret('zalo_bot_token');
begin
  if tk is null then raise exception 'Chưa lưu token Zalo Bot (xem zalo-setup.sql)'; end if;
  return net.http_post(
    url := 'https://bot-api.zaloplatforms.com/bot' || tk || '/sendMessage',
    body := jsonb_build_object('chat_id', p_chat_id, 'text', left(p_text, 1990)),
    headers := '{"Content-Type":"application/json"}'::jsonb);
end $$;

-- Nội dung nhắc cho 1 sale; trả về null nếu đã chấm đủ
create or replace function public._zalo_digest(p_username text) returns text
language plpgsql security definer set search_path = public as $$
declare
  u public.app_users; d date := _vn_today(); n_late int; n_today int; txt text; g record; url text;
  list_imei boolean;
begin
  select * into u from app_users where username = p_username;
  select count(*) filter (where task_date < d), count(*) filter (where task_date = d)
    into n_late, n_today from imei_tasks where sale_username = p_username and not done and task_date <= d;
  if n_late + n_today = 0 then return null; end if;
  list_imei := n_late + n_today <= 15;
  txt := '🔔 NHẮC CHẤM IMEI – ' || to_char(d, 'DD/MM/YYYY') || E'\n'
      || 'Chào ' || coalesce(u.full_name, u.username) || ', bạn còn ' || (n_late + n_today) || ' IMEI chưa chấm:' || E'\n';
  for g in
    select task_date, coalesce(shop, channel, '(chưa ghi shop)') shop, count(*) n, string_agg(imei, E'\n   ' order by imei) imeis,
           min(active_date) + coalesce((select value::int from app_settings where key = 'deadline_days'), 6) han
      from imei_tasks where sale_username = p_username and not done and task_date <= d
     group by 1, 2 order by 1, 2
  loop
    txt := txt || E'\n' || case when g.task_date < d then '⚠️ Quá hạn ' else '📅 Hôm nay ' end
        || to_char(g.task_date, 'DD/MM') || ' · ' || g.shop || ': ' || g.n || ' IMEI'
        || case when g.han is null then ''
                when g.han < d then E'\n   ⏰ ĐÃ QUÁ HẠN CHẤM sau active ' || (d - g.han) || ' ngày'
                when g.han = d then E'\n   ⏰ Hôm nay là hạn chót chấm'
                else E'\n   ⏰ Hạn chấm ' || to_char(g.han, 'DD/MM') || ' (còn ' || (g.han - d) || ' ngày)' end
        || case when list_imei then E'\n   ' || g.imeis else '' end;
  end loop;
  select value into url from app_settings where key = 'app_url';
  txt := txt || E'\n\n' || '👉 Chấm xong nhớ tích "đã chấm" trong app' || coalesce(': ' || url, '') || E'\n' || 'Nhắn "imei" để xem lại danh sách.';
  return txt;
end $$;

-- Báo cáo tiến độ cả đội cho quản lý
create or replace function public._zalo_team_digest() returns text
language plpgsql security definer set search_path = public as $$
declare d date := _vn_today(); txt text; r record; ok text; tl int; tt int;
begin
  select count(*) filter (where task_date < d and not done), count(*) filter (where task_date = d and not done)
    into tl, tt from imei_tasks where task_date <= d;
  txt := '📊 TIẾN ĐỘ CHẤM IMEI – ' || to_char(d, 'DD/MM/YYYY') || E'\n'
      || 'Hôm nay chưa chấm: ' || tt || ' · Quá hạn: ' || tl || E'\n';
  for r in
    select coalesce(a.full_name, t.sale_username) nm,
           count(*) filter (where t.task_date < d) l, count(*) filter (where t.task_date = d) h
      from imei_tasks t left join app_users a on a.username = t.sale_username
     where not t.done and t.task_date <= d
     group by 1 order by 2 desc, 3 desc, 1
  loop
    txt := txt || E'\n• ' || r.nm || ': ' || case when r.l > 0 then 'quá hạn ' || r.l || ', ' else '' end || 'hôm nay ' || r.h;
  end loop;
  select string_agg(distinct coalesce(a.full_name, t.sale_username), ', ') into ok
    from imei_tasks t left join app_users a on a.username = t.sale_username
   where t.task_date = d
     and not exists (select 1 from imei_tasks x where x.sale_username = t.sale_username and not x.done and x.task_date <= d);
  if ok is not null then txt := txt || E'\n\n✅ Đã chấm đủ: ' || ok; end if;
  if tl + tt = 0 then txt := txt || E'\n🎉 Cả đội đã chấm đủ!'; end if;
  return txt;
end $$;

-- Nhóm Zalo nhận nhắc (null = chưa đặt → nhắn riêng từng người)
create or replace function public._group_chat() returns text
language sql stable security definer set search_path = public as $$
  select value from app_settings where key = 'zalo_group_chat'
$$;

-- Gửi tin dài: tách thành nhiều tin ≤ 1900 ký tự theo dòng
create or replace function public._zalo_send_long(p_chat text, p_text text) returns void
language plpgsql security definer set search_path = public as $$
declare buf text := ''; line text;
begin
  foreach line in array string_to_array(p_text, E'\n') loop
    if buf <> '' and length(buf) + length(line) + 1 > 1900 then perform _zalo_send(p_chat, buf); buf := ''; end if;
    buf := case when buf = '' then line else buf || E'\n' || line end;
  end loop;
  if buf <> '' then perform _zalo_send(p_chat, buf); end if;
end $$;

-- Bản tin đăng lên nhóm: ai còn bao nhiêu IMEI chưa chấm (p_only = chỉ những sale này)
create or replace function public._zalo_group_digest(p_only text[] default null) returns text
language plpgsql security definer set search_path = public as $$
declare
  d date := _vn_today(); dl int := coalesce((select value::int from app_settings where key = 'deadline_days'), 6);
  txt text; r record; ok text; tl int; tt int; url text;
begin
  select count(*) filter (where task_date < d), count(*) filter (where task_date = d) into tl, tt
    from imei_tasks where not done and task_date <= d and (p_only is null or sale_username = any(p_only));
  if tl + tt = 0 then
    if p_only is not null or not exists (select 1 from imei_tasks where task_date = d) then return null; end if;
    return '🎉 ' || to_char(d, 'DD/MM') || ': cả đội đã chấm đủ IMEI. Cảm ơn mọi người!';
  end if;
  txt := case when p_only is null then '🔔 NHẮC CHẤM IMEI – ' else '📣 QUẢN LÝ NHẮC CHẤM IMEI – ' end || to_char(d, 'DD/MM/YYYY') || E'\n'
      || 'Còn ' || (tl + tt) || ' IMEI chưa chấm' || case when tl > 0 then ' (quá hạn ' || tl || ')' else '' end || ':' || E'\n';
  for r in
    select coalesce(a.full_name, t.sale_username) nm,
           count(*) filter (where t.task_date < d) l, count(*) filter (where t.task_date = d) h,
           count(*) filter (where t.active_date is not null and t.active_date + dl - d <= 2) s
      from imei_tasks t left join app_users a on a.username = t.sale_username
     where not t.done and t.task_date <= d and (p_only is null or t.sale_username = any(p_only))
     group by 1 order by 2 desc, 3 desc, 1
  loop
    txt := txt || E'\n• ' || r.nm || ': ' || (r.l + r.h) || ' máy'
        || case when r.l > 0 then ' (quá hạn ' || r.l || ')' else '' end
        || case when r.s > 0 then ' ⏰ ' || r.s || ' máy sắp/đã hết hạn active' else '' end;
  end loop;
  if p_only is null then
    select string_agg(distinct coalesce(a.full_name, t.sale_username), ', ') into ok
      from imei_tasks t left join app_users a on a.username = t.sale_username
     where t.task_date = d
       and not exists (select 1 from imei_tasks x where x.sale_username = t.sale_username and not x.done and x.task_date <= d);
    if ok is not null then txt := txt || E'\n\n✅ Đã chấm đủ: ' || ok; end if;
  end if;
  select value into url from app_settings where key = 'app_url';
  return txt || E'\n\n👉 Vào chấm và tích "đã chấm"' || coalesce(': ' || url, '');
end $$;

-- Nhắc quản lý tải file check báo hệ thống: cứ N ngày 1 lần (mặc định 3, tính từ 12/12/2026)
insert into public.app_settings(key, value) values ('upload_remind_start', '2026-12-12'), ('upload_remind_every', '3')
on conflict (key) do nothing;
create or replace function public._upload_remind() returns text
language plpgsql stable security definer set search_path = public as $$
declare d date := _vn_today(); s date; e int; url text;
begin
  s := coalesce((select value::date from app_settings where key = 'upload_remind_start'), date '2026-12-12');
  e := greatest(coalesce((select value::int from app_settings where key = 'upload_remind_every'), 3), 1);
  if d < s or (d - s) % e <> 0 then return null; end if;
  select value into url from app_settings where key = 'app_url';
  return '📎 NHẮC VIỆC – ' || to_char(d, 'DD/MM/YYYY') || E'\n'
      || 'Hôm nay tải file CHECK BÁO HỆ THỐNG lên 1 lần (' || e || ' ngày/lần).'
      || coalesce(E'\n👉 ' || url, '');
end $$;

-- Chạy hằng ngày lúc 9h (lịch đặt trong zalo-setup.sql)
create or replace function public.zalo_send_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare u record; msg text; n int := 0; g text := _group_chat(); up text := _upload_remind(); sent_up boolean := false;
begin
  -- Nhắc tải file: gửi riêng cho quản lý đã liên kết Zalo
  if up is not null then
    for u in select * from app_users where active and role = 'admin' and zalo_chat_id is not null loop
      perform _zalo_send(u.zalo_chat_id, up); sent_up := true;
    end loop;
  end if;
  if g is not null then
    msg := _zalo_group_digest(null);
    -- Quản lý chưa liên kết Zalo riêng → đăng nhắc tải file lên nhóm
    if up is not null and not sent_up then msg := coalesce(msg || E'\n\n', '') || up; end if;
    if msg is null then return 0; end if;
    perform _zalo_send_long(g, msg);
    return 1;
  end if;
  for u in select * from app_users where active and zalo_chat_id is not null loop
    msg := case when u.role = 'admin' then _zalo_team_digest() else _zalo_digest(u.username) end;
    if msg is not null then perform _zalo_send(u.zalo_chat_id, msg); n := n + 1; end if;
  end loop;
  return n;
end $$;

-- Sale lấy mã liên kết trong app
create or replace function public.zalo_link_code(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u public.app_users; c text;
begin
  u := _auth(p_token);
  c := lpad((floor(random() * 1000000))::int::text, 6, '0');
  update app_users set zalo_code = c, zalo_code_exp = now() + interval '30 minutes' where id = u.id;
  return jsonb_build_object('code', c, 'linked', u.zalo_chat_id is not null, 'zalo_name', u.zalo_name);
end $$;

create or replace function public.zalo_status(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u public.app_users;
begin
  u := _auth(p_token);
  return jsonb_build_object('linked', u.zalo_chat_id is not null, 'zalo_name', u.zalo_name);
end $$;

create or replace function public.zalo_unlink(p_token text) returns void
language plpgsql security definer set search_path = public as $$
declare u public.app_users;
begin
  u := _auth(p_token);
  update app_users set zalo_chat_id = null, zalo_name = null where id = u.id;
end $$;

-- Xử lý tin nhắn người dùng gửi tới bot (gọi từ Edge Function zalo-webhook)
create or replace function public.zalo_handle_update(p_secret text, p_body jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare
  ev jsonb := coalesce(p_body->'result', p_body);
  msg jsonb := ev->'message';
  chat text := coalesce(msg->'chat'->>'id', msg->'from'->>'id');
  who text := msg->'from'->>'display_name';
  txt text := lower(trim(coalesce(msg->>'text', '')));
  u public.app_users; reply text; code text;
begin
  if coalesce(p_secret, '') = '' or p_secret is distinct from _secret('zalo_webhook_secret') then
    raise exception 'Sai mã bí mật webhook' using errcode = '28000';
  end if;
  if chat is null then return 'bỏ qua'; end if;

  -- Tin nhắn trong NHÓM (bot chỉ nhận khi được tag @bot)
  if upper(coalesce(msg->'chat'->>'chat_type', '')) = 'GROUP' then
    code := substring(txt from '(\d{6})');
    if code is not null then
      select * into u from app_users where zalo_code = code and zalo_code_exp > now() and active and role = 'admin';
      if u.id is null then
        reply := '❌ Mã không đúng hoặc đã hết hạn. Quản lý lấy mã mới trên web: menu ☰ → "Nhắc trên nhóm Zalo".';
      else
        insert into app_settings(key, value) values ('zalo_group_chat', chat)
          on conflict (key) do update set value = excluded.value;
        insert into app_settings(key, value) values ('zalo_group_by',
          coalesce(u.full_name, u.username) || ' · ' || to_char(now() at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM/YYYY'))
          on conflict (key) do update set value = excluded.value;
        update app_users set zalo_code = null, zalo_code_exp = null where id = u.id;
        reply := '✅ Đã chọn nhóm này để nhắc chấm IMEI.' || E'
' || 'Mỗi sáng 9h bot sẽ đăng danh sách ai còn IMEI chưa chấm.'
              || E'
' || 'Tag bot kèm chữ "imei" để xem tiến độ bất cứ lúc nào.';
      end if;
    elsif txt like '%imei%' and chat = _group_chat() then
      reply := coalesce(_zalo_group_digest(null), '🎉 Hiện không còn IMEI nào cần chấm.');
    else
      return 'bỏ qua';
    end if;
    perform _zalo_send_long(chat, reply);
    return 'ok';
  end if;
  select * into u from app_users where zalo_chat_id = chat and active;

  if txt ~ '^\d{6}$' then
    select * into u from app_users where zalo_code = txt and zalo_code_exp > now() and active;
    if u.id is null then
      reply := '❌ Mã không đúng hoặc đã hết hạn (30 phút). Vào app → menu ☰ → "Nhận nhắc qua Zalo" để lấy mã mới.';
    else
      update app_users set zalo_chat_id = null, zalo_name = null where zalo_chat_id = chat and id <> u.id;
      update app_users set zalo_chat_id = chat, zalo_name = coalesce(who, 'Zalo'), zalo_code = null, zalo_code_exp = null where id = u.id;
      reply := '✅ Đã liên kết Zalo với tài khoản ' || u.username || ' (' || coalesce(u.full_name, '') || ').' || E'\n'
            || case when u.role = 'admin' then 'Bot sẽ gửi báo cáo tiến độ cả đội lúc 9h sáng hằng ngày.'
                    else 'Bot sẽ nhắc bạn lúc 9h sáng hằng ngày nếu còn IMEI chưa chấm.' end
            || E'\n' || 'Nhắn "imei" để xem ngay.';
    end if;
  elsif u.id is null then
    reply := '👋 Chào bạn! Để nhận nhắc chấm IMEI: mở app chấm IMEI → menu ☰ → "Nhận nhắc qua Zalo", rồi gửi mã 6 số vào đây.';
  elsif txt in ('imei', '/imei', 'kiểm tra', 'kiem tra', 'kt', 'xem') then
    reply := case when u.role = 'admin' then _zalo_team_digest()
                  else coalesce(_zalo_digest(u.username), '👍 Bạn đã chấm đủ, không còn IMEI cần chấm.') end;
  elsif txt in ('hủy', 'huỷ', 'huy', 'hủy liên kết', 'huy lien ket') then
    update app_users set zalo_chat_id = null, zalo_name = null where id = u.id;
    reply := 'Đã huỷ liên kết. Bạn sẽ không nhận nhắc qua Zalo nữa.';
  else
    reply := 'Bạn đang liên kết với tài khoản ' || u.username || '.' || E'\n'
          || '• Nhắn "imei" để xem IMEI cần chấm' || E'\n' || '• Nhắn "huỷ" để ngừng nhận nhắc';
  end if;

  perform _zalo_send(chat, reply);
  return 'ok';
end $$;

-- Quản lý bấm "Nhắc" cho 1 hoặc nhiều sale: gửi ngay qua Zalo
create or replace function public.admin_remind(p_token text, p_usernames text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u record; msg text; sent text[] := '{}'; not_linked text[] := '{}'; nothing text[] := '{}'; g text := _group_chat();
begin
  perform _admin(p_token);
  if g is not null then
    select coalesce(array_agg(distinct sale_username), '{}') into sent from imei_tasks
     where sale_username = any(p_usernames) and not done and task_date <= _vn_today();
    msg := _zalo_group_digest(sent);
    if msg is not null then perform _zalo_send_long(g, msg); end if;
    return jsonb_build_object('group', true, 'sent', to_jsonb(sent), 'not_linked', '[]'::jsonb, 'nothing',
      to_jsonb(array(select x from unnest(p_usernames) x where x <> all(sent))));
  end if;
  for u in select * from app_users where username = any(p_usernames) and active loop
    msg := _zalo_digest(u.username);
    if msg is null then nothing := nothing || u.username;
    elsif u.zalo_chat_id is null then not_linked := not_linked || u.username;
    else
      perform _zalo_send(u.zalo_chat_id, '📣 QUẢN LÝ NHẮC: bạn còn IMEI chưa chấm, chấm ngay nhé!' || E'\n\n' || msg);
      sent := sent || u.username;
    end if;
  end loop;
  return jsonb_build_object('sent', to_jsonb(sent), 'not_linked', to_jsonb(not_linked), 'nothing', to_jsonb(nothing));
end $$;
grant execute on function public.admin_remind(text, text[]) to anon;

create or replace function public.admin_zalo_group(p_token text, p_action text default 'status') returns jsonb
language plpgsql security definer set search_path = public as $$
declare g text; msg text;
begin
  perform _admin(p_token);
  g := _group_chat();
  if p_action = 'unset' then
    delete from app_settings where key in ('zalo_group_chat', 'zalo_group_by');
  elsif p_action = 'test' then
    if g is null then raise exception 'Chưa chọn nhóm Zalo'; end if;
    msg := _zalo_group_digest(null);
    perform _zalo_send_long(g, coalesce(msg, '✅ Bot nhắc chấm IMEI đang hoạt động trong nhóm. Hiện không có IMEI nào cần chấm hôm nay.'));
  end if;
  return jsonb_build_object('set', _group_chat() is not null, 'by', (select value from app_settings where key = 'zalo_group_by'));
end $$;
grant execute on function public.admin_zalo_group(text, text) to anon;
revoke execute on function public._group_chat(), public._zalo_send_long(text, text), public._zalo_group_digest(text[]), public._upload_remind() from public, anon, authenticated;

-- Đăng ký địa chỉ webhook với Zalo (gọi 1 lần trong zalo-setup.sql)
create or replace function public.zalo_set_webhook(p_url text) returns bigint
language plpgsql security definer set search_path = public as $$
begin
  return net.http_post(
    url := 'https://bot-api.zaloplatforms.com/bot' || _secret('zalo_bot_token') || '/setWebhook',
    body := jsonb_build_object('url', p_url, 'secret_token', _secret('zalo_webhook_secret')),
    headers := '{"Content-Type":"application/json"}'::jsonb);
end $$;

revoke execute on function public._secret(text), public._zalo_send(text,text), public._zalo_digest(text),
  public._zalo_team_digest(), public.zalo_send_reminders(), public.zalo_set_webhook(text) from public, anon, authenticated;
grant execute on function public.zalo_link_code(text), public.zalo_status(text), public.zalo_unlink(text),
  public.zalo_handle_update(text, jsonb) to anon;

-- =====================================================================
--  MWG: SỐ LIỆU & PMH — quản lý tải file, mỗi sale chỉ thấy dòng của mình
-- =====================================================================
create table if not exists public.mwg_batches (
  id         bigint generated always as identity primary key,
  kind       text not null check (kind in ('solieu', 'pmh')),
  name       text not null,
  headers    jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create table if not exists public.mwg_rows (
  id            bigint generated always as identity primary key,
  batch_id      bigint not null references public.mwg_batches(id) on delete cascade,
  sale_username text not null,
  data          jsonb not null
);
create index if not exists mwg_rows_batch_idx on public.mwg_rows (batch_id, sale_username);
create index if not exists mwg_rows_sale_idx on public.mwg_rows (sale_username);
alter table public.mwg_batches enable row level security;
alter table public.mwg_rows enable row level security;
revoke all on public.mwg_batches, public.mwg_rows from anon, authenticated;

-- Sale xem: 12 bộ số liệu gần nhất có dòng của mình (chỉ dòng của mình)
create or replace function public.mwg_my(p_token text, p_kind text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u public.app_users;
begin
  u := _auth(p_token);
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'created_at', b.created_at, 'headers', b.headers,
             'rows', (select coalesce(jsonb_agg(r.data order by r.id), '[]'::jsonb) from mwg_rows r
                       where r.batch_id = b.id and r.sale_username = u.username)) order by b.created_at desc)
      from (select * from mwg_batches b0 where b0.kind = p_kind
              and exists (select 1 from mwg_rows r where r.batch_id = b0.id and r.sale_username = u.username)
            order by b0.created_at desc limit 12) b
  ), '[]'::jsonb);
end $$;

-- Quản lý tải lên (gửi nhiều lần nếu file lớn: lần sau truyền p_batch_id)
-- p_rows: [{sale:'sale01', data:[ô1, ô2, ...]}, ...]
create or replace function public.admin_mwg_upload(p_token text, p_kind text, p_name text, p_headers jsonb,
  p_rows jsonb, p_batch_id bigint default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare bid bigint := p_batch_id;
begin
  perform _admin(p_token);
  if bid is null then
    insert into mwg_batches(kind, name, headers) values (p_kind, coalesce(nullif(trim(p_name), ''), 'Không tên'), coalesce(p_headers, '[]'::jsonb))
    returning id into bid;
  end if;
  insert into mwg_rows(batch_id, sale_username, data)
  select bid, lower(trim(r->>'sale')), r->'data' from jsonb_array_elements(p_rows) r
   where coalesce(trim(r->>'sale'), '') <> '';
  return bid;
end $$;

create or replace function public.admin_mwg_batches(p_token text, p_kind text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform _admin(p_token);
  return coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'created_at', b.created_at, 'headers', b.headers,
           'rows', (select count(*) from mwg_rows r where r.batch_id = b.id),
           'sales', (select count(distinct sale_username) from mwg_rows r where r.batch_id = b.id)) order by b.created_at desc)
    from mwg_batches b where b.kind = p_kind), '[]'::jsonb);
end $$;

create or replace function public.admin_mwg_rows(p_token text, p_batch_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform _admin(p_token);
  return coalesce((select jsonb_agg(jsonb_build_object('sale', sale_username, 'data', data) order by id)
    from mwg_rows where batch_id = p_batch_id), '[]'::jsonb);
end $$;

create or replace function public.admin_mwg_delete(p_token text, p_batch_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _admin(p_token);
  delete from mwg_batches where id = p_batch_id;
end $$;

grant execute on function public.mwg_my(text, text), public.admin_mwg_upload(text, text, text, jsonb, jsonb, bigint),
  public.admin_mwg_batches(text, text), public.admin_mwg_rows(text, bigint), public.admin_mwg_delete(text, bigint) to anon;

-- =====================================================================
--  MWG: SHOP THEO SALE + PMH (phiếu mua hàng)
-- =====================================================================
create table if not exists public.mwg_shops (
  id            bigint generated always as identity primary key,
  sale_username text not null,
  name          text not null,
  qty           int,
  ord           int not null default 0,
  unique (sale_username, name)
);
create table if not exists public.pmh (
  id            bigint generated always as identity primary key,
  code          text not null unique,
  name          text,
  sale_username text not null,
  assign_date   date not null,
  shop          text,
  shop_at       timestamptz,
  used          boolean not null default false,
  used_at       timestamptz,
  used_by       text,
  created_at    timestamptz not null default now()
);
create index if not exists pmh_sale_idx on public.pmh (sale_username, assign_date);
create index if not exists pmh_date_idx on public.pmh (assign_date);
alter table public.mwg_shops enable row level security;
alter table public.pmh enable row level security;
revoke all on public.mwg_shops, public.pmh from anon, authenticated;
-- Kênh: 'mwg' (TGD · ĐMX) hoặc 'other' (shop ngoài MWG)
alter table public.mwg_shops add column if not exists channel text not null default 'mwg';
alter table public.pmh       add column if not exists channel text not null default 'mwg';
-- Shop do quản lý gán sẵn khi giao → sale không được đổi
alter table public.pmh       add column if not exists shop_admin boolean not null default false;
-- Sale đã gửi mã PMH cho PG
alter table public.pmh       add column if not exists pg_sent boolean not null default false;
alter table public.pmh       add column if not exists pg_at   timestamptz;
-- Quản lý mở sớm PMH chưa đến ngày giao → sale thấy đủ mã, dùng được ngay
alter table public.pmh       add column if not exists open_early boolean not null default false;
-- Shop thuộc MWG? (TGD / TGDĐ / ĐMX / TopZone…) — còn lại (CPS, FPT, Viettel…) là OTHER
create or replace function public._is_mwg_shop(n text) returns boolean
language sql immutable as $$
  select coalesce(lower(normalize(trim(n), NFC)) ~ '^(tgd|đmx|dmx|đmm|dmm|topzone)'
               or lower(normalize(n, NFC)) ~ '(thế giới di động|thegioididong|điện máy xanh|dienmayxanh|topzone)', false)
$$;

create or replace function public._pmh_json(p public.pmh) returns jsonb language sql immutable as $$
  select jsonb_build_object('id', p.id, 'code', p.code, 'name', p.name, 'sale', p.sale_username, 'date', p.assign_date,
    'shop', p.shop, 'shop_at', p.shop_at, 'used', p.used, 'used_at', p.used_at, 'used_by', p.used_by, 'channel', p.channel, 'shop_admin', p.shop_admin, 'pg_sent', p.pg_sent, 'pg_at', p.pg_at, 'open_early', p.open_early)
$$;

-- Danh sách shop: quản lý xem tất cả
create or replace function public.admin_shops(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform _admin(p_token);
  return coalesce((select jsonb_agg(jsonb_build_object('sale', sale_username, 'name', name, 'qty', qty, 'channel', channel) order by sale_username, ord, id)
    from mwg_shops), '[]'::jsonb);
end $$;

-- Thay danh sách shop của 1 sale trong 1 kênh (mwg / other). p_shops: [{name, qty}]
drop function if exists public.admin_shops_set(text, text, jsonb);
create or replace function public.admin_shops_set(p_token text, p_sale text, p_shops jsonb, p_channel text default 'mwg') returns int
language plpgsql security definer set search_path = public as $$
declare n int; ch text := case when p_channel = 'other' then 'other' else 'mwg' end;
begin
  perform _admin(p_token);
  delete from mwg_shops where sale_username = lower(trim(p_sale)) and (channel = ch
    or name in (select trim(s->>'name') from jsonb_array_elements(p_shops) s));
  insert into mwg_shops(sale_username, name, qty, ord, channel)
  select distinct on (trim(s->>'name')) lower(trim(p_sale)), trim(s->>'name'), nullif(s->>'qty', '')::int, (o)::int, ch
    from jsonb_array_elements(p_shops) with ordinality as e(s, o)
   where coalesce(trim(s->>'name'), '') <> '';
  get diagnostics n = row_count;
  return n;
end $$;

-- Giao PMH (dán nhanh). p_rows: [{code, name, sale, sale_name, date}]
create or replace function public.admin_pmh_import(p_token text, p_rows jsonb, p_default_password text default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare n_users int := 0; n_ins int := 0; n_upd int := 0;
begin
  perform _admin(p_token);
  if coalesce(p_default_password, '') <> '' then
    insert into app_users(username, full_name, password_hash, role)
    select s.un, s.nm, crypt(p_default_password, gen_salt('bf')), 'sale'
      from (select lower(trim(r->>'sale')) un, max(nullif(trim(r->>'sale_name'), '')) nm
              from jsonb_array_elements(p_rows) r where coalesce(trim(r->>'sale'), '') <> '' group by 1) s
    on conflict (username) do nothing;
    get diagnostics n_users = row_count;
  end if;
  with src as (
    select distinct on (trim(r->>'code')) trim(r->>'code') code, nullif(trim(r->>'name'), '') nm,
           lower(trim(r->>'sale')) sale, (r->>'date')::date d, nullif(trim(r->>'shop'), '') shop,
           -- có shop → phân luồng theo tên shop; không có shop → theo kênh đang chọn
           case when nullif(trim(r->>'shop'), '') is not null then (case when _is_mwg_shop(r->>'shop') then 'mwg' else 'other' end)
                when r->>'channel' = 'other' then 'other' else 'mwg' end ch
      from jsonb_array_elements(p_rows) r
     where coalesce(trim(r->>'code'), '') <> '' and coalesce(trim(r->>'sale'), '') <> ''
  ), up as (
    -- Shop: có điền thì gán sẵn; để trống thì giữ shop sale đã chọn (nếu có)
    insert into pmh(code, name, sale_username, assign_date, shop, shop_at, channel, shop_admin)
    select code, nm, sale, d, shop, case when shop is not null then now() end, ch, shop is not null from src
    on conflict (code) do update set name = excluded.name, sale_username = excluded.sale_username, assign_date = excluded.assign_date,
      channel = excluded.channel,
      shop_admin = excluded.shop_admin or pmh.shop_admin,
      shop = coalesce(excluded.shop, pmh.shop),
      shop_at = case when excluded.shop is not null and excluded.shop is distinct from pmh.shop then now() else pmh.shop_at end
    returning (xmax = 0) as inserted
  )
  select count(*) filter (where inserted), count(*) filter (where not inserted) into n_ins, n_upd from up;
  return jsonb_build_object('inserted', n_ins, 'updated', n_upd, 'users_created', n_users);
end $$;

create or replace function public.admin_pmh_list(p_token text, p_from date, p_to date) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform _admin(p_token);
  return coalesce((select jsonb_agg(_pmh_json(p) order by p.assign_date, p.sale_username, p.id)
    from pmh p where p.assign_date between p_from and p_to), '[]'::jsonb);
end $$;

create or replace function public.admin_pmh_delete(p_token text, p_ids bigint[]) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform _admin(p_token);
  delete from pmh where id = any(p_ids);
  get diagnostics n = row_count;
  return n;
end $$;

-- Shop áp dụng PMH (rỗng = mọi shop của sale)
-- Khoá so sánh tên shop: bỏ dấu cách lạ / thừa, thống nhất kiểu mã hoá chữ có dấu, không phân biệt hoa thường
create or replace function public._shop_key(t text) returns text
language sql immutable as $$
  select lower(trim(regexp_replace(normalize(translate(coalesce(t, ''), chr(160) || chr(8203) || chr(65279), '   '), NFC), '\s+', ' ', 'g')))
$$;
create or replace function public._pmh_shop_ok(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_array_length(value::jsonb) = 0
                       or exists (select 1 from jsonb_array_elements_text(value::jsonb) x where _shop_key(x) = _shop_key(p_name))
                     from app_settings where key = 'pmh_shops'), true)
$$;
create or replace function public.admin_pmh_shops(p_token text, p_list jsonb default null) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform _admin(p_token);
  if p_list is not null then
    insert into app_settings(key, value) values ('pmh_shops', p_list::text)
      on conflict (key) do update set value = excluded.value;
  end if;
  return coalesce((select value::jsonb from app_settings where key = 'pmh_shops'), '[]'::jsonb);
end $$;
grant execute on function public.admin_pmh_shops(text, jsonb) to anon;
revoke execute on function public._pmh_shop_ok(text), public._shop_key(text) from public, anon, authenticated;

-- Phiếu PMH cho sale xem: chưa gửi PG → ẩn 4 ký tự cuối; đã gửi PG / đã dùng → hiện đủ mã
create or replace function public._pmh_sale_json(p public.pmh) returns jsonb
language sql stable as $$
  select case when p.pg_sent or p.used then _pmh_json(p)
              else _pmh_json(p) || jsonb_build_object('masked', true, 'code', left(p.code, greatest(length(p.code) - 4, 0)) || '****') end
$$;

-- Sale: PMH của mình đã đến ngày giao (hoặc được mở sớm); đã dùng chỉ lấy 60 ngày gần đây + danh sách shop của mình
create or replace function public.pmh_my(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u public.app_users;
begin
  u := _auth(p_token);
  return jsonb_build_object(
    'pmh', coalesce((select jsonb_agg(_pmh_sale_json(p) order by p.assign_date desc, p.id) from pmh p
             where p.sale_username = u.username
               and (p.assign_date <= _vn_today() or p.open_early)
               and (not p.used or p.used_at > now() - interval '60 days')), '[]'::jsonb),
    'shops', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'qty', qty, 'channel', channel) order by ord, id) from mwg_shops
             where sale_username = u.username and (channel = 'other' or _pmh_shop_ok(name))), '[]'::jsonb));
end $$;

-- Sale chọn shop (trước khi gửi PG). Quản lý sửa được mọi phiếu (kể cả đã dùng).
create or replace function public.pmh_update(p_token text, p_id bigint, p_shop text, p_used boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u public.app_users; p public.pmh; canon text; adm boolean;
begin
  u := _auth(p_token); adm := u.role = 'admin';
  select * into p from pmh where id = p_id and (sale_username = u.username or adm);
  if p.id is null then raise exception 'Không tìm thấy PMH'; end if;
  if not adm then
    if p.assign_date > _vn_today() and not p.open_early then raise exception 'Chưa đến ngày giao PMH'; end if;
    if p.pg_sent or p.used then raise exception 'PMH đã gửi PG — chỉ quản lý mới sửa được'; end if;
    if p_used then raise exception 'Bấm “Gửi PG” để sử dụng PMH'; end if;
  end if;
  if p.shop_admin and not adm then
    -- Shop quản lý đã gán: sale không đổi được
    if _shop_key(coalesce(p_shop, '')) <> _shop_key(coalesce(p.shop, '')) then
      raise exception 'Shop do quản lý gán sẵn, không đổi được. Liên hệ quản lý nếu cần đổi.';
    end if;
    p_shop := p.shop;
  elsif nullif(trim(p_shop), '') is not null then
    -- lấy đúng tên shop đã phân (so sánh mềm)
    select name into canon from mwg_shops where sale_username = p.sale_username and _shop_key(name) = _shop_key(p_shop)
       and channel = p.channel and (p.channel = 'other' or _pmh_shop_ok(name)) limit 1;
    if canon is null and not adm then
      raise exception 'Shop không nằm trong danh sách shop PMH được phân công cho bạn';
    end if;
    p_shop := coalesce(canon, trim(p_shop));
  end if;
  if not adm then p_used := p.used; end if;
  update pmh set
     shop = nullif(trim(p_shop), ''),
     shop_at = case when nullif(trim(p_shop), '') is distinct from shop then now() else shop_at end,
     used = p_used,
     used_at = case when p_used and not used then now() when not p_used then null else used_at end,
     used_by = case when p_used and not used then u.username when not p_used then null else used_by end
   where id = p_id returning * into p;
  return case when adm then _pmh_json(p) else _pmh_sale_json(p) end;
end $$;

revoke execute on function public._pmh_json(public.pmh), public._pmh_sale_json(public.pmh) from public, anon, authenticated;
grant execute on function public.admin_shops(text), public.admin_shops_set(text, text, jsonb, text), public.admin_pmh_import(text, jsonb, text),
  public.admin_pmh_list(text, date, date), public.admin_pmh_delete(text, bigint[]), public.pmh_my(text),
  public.pmh_update(text, bigint, text, boolean) to anon;

-- Gửi PG: sale xác nhận → phiếu được tính ĐÃ DÙNG, trả về mã đầy đủ để sao chép.
-- p_sent = false (đặt lại chưa dùng): chỉ quản lý.
create or replace function public.pmh_pg(p_token text, p_id bigint, p_sent boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u public.app_users; p public.pmh;
begin
  u := _auth(p_token);
  select * into p from pmh where id = p_id and (sale_username = u.username or u.role = 'admin');
  if p.id is null then raise exception 'Không tìm thấy PMH'; end if;
  if not p_sent then
    if u.role <> 'admin' then raise exception 'PMH đã gửi PG — chỉ quản lý mới đặt lại được'; end if;
    update pmh set pg_sent = false, pg_at = null, used = false, used_at = null, used_by = null where id = p_id returning * into p;
    return _pmh_json(p);
  end if;
  if u.role <> 'admin' then
    if p.assign_date > _vn_today() and not p.open_early then raise exception 'Chưa đến ngày giao PMH'; end if;
    if nullif(trim(p.shop), '') is null then raise exception 'Chọn shop trước khi gửi PG'; end if;
  end if;
  update pmh set pg_sent = true, pg_at = coalesce(pg_at, now()),
         used = true, used_at = coalesce(used_at, now()), used_by = coalesce(used_by, u.username)
   where id = p_id returning * into p;
  return _pmh_json(p);
end $$;
grant execute on function public.pmh_pg(text, bigint, boolean) to anon;

-- Quản lý đặt lại "chưa dùng" cho nhiều phiếu
create or replace function public.admin_pmh_reset(p_token text, p_ids bigint[]) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform _admin(p_token);
  update pmh set pg_sent = false, pg_at = null, used = false, used_at = null, used_by = null where id = any(p_ids);
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function public.admin_pmh_reset(text, bigint[]) to anon;

-- Quản lý đánh dấu ĐÃ DÙNG cho nhiều phiếu (trừ vào hạn mức của sale)
create or replace function public.admin_pmh_used(p_token text, p_ids bigint[]) returns int
language plpgsql security definer set search_path = public as $$
declare me public.app_users; n int;
begin
  me := _admin(p_token);
  update pmh set used = true, used_at = coalesce(used_at, now()), used_by = coalesce(used_by, me.username)
   where id = any(p_ids) and not used;
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function public.admin_pmh_used(text, bigint[]) to anon;

-- Sale xuất PMH theo hạn mức: chọn kênh + loại PMH + shop → máy chủ lấy 1 mã còn trống,
-- tính là đã sử dụng (giảm hạn mức) và trả về mã đầy đủ để sao chép
create or replace function public.pmh_export(p_token text, p_channel text, p_name text, p_shop text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u public.app_users; p public.pmh; ch text := case when p_channel = 'other' then 'other' else 'mwg' end; canon text;
begin
  u := _auth(p_token);
  select name into canon from mwg_shops where sale_username = u.username and channel = ch
     and _shop_key(name) = _shop_key(p_shop) and (ch = 'other' or _pmh_shop_ok(name)) limit 1;
  if canon is null then raise exception 'Shop không nằm trong danh sách shop PMH được phân công cho bạn'; end if;
  -- ưu tiên phiếu quản lý đã gán đúng shop này, sau đó phiếu chưa gán shop; ngày giao cũ trước
  select * into p from pmh
   where sale_username = u.username and channel = ch and not used and not pg_sent
     and (assign_date <= _vn_today() or open_early)
     and coalesce(name, '') = coalesce(p_name, '')
     and (not shop_admin or _shop_key(shop) = _shop_key(canon))
   order by (shop_admin and _shop_key(shop) = _shop_key(canon)) desc, assign_date, id
   limit 1 for update skip locked;
  if p.id is null then raise exception 'Hết hạn mức PMH này (hoặc các PMH còn lại đã được quản lý gán cho shop khác)'; end if;
  update pmh set shop = canon, shop_at = now(), pg_sent = true, pg_at = now(), used = true, used_at = now(), used_by = u.username
   where id = p.id returning * into p;
  return _pmh_json(p);
end $$;
grant execute on function public.pmh_export(text, text, text, text) to anon;

-- Quản lý mở sớm / khoá lại PMH chưa đến ngày giao
create or replace function public.admin_pmh_open(p_token text, p_ids bigint[], p_open boolean) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform _admin(p_token);
  update pmh set open_early = p_open where id = any(p_ids);
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function public.admin_pmh_open(text, bigint[], boolean) to anon;

-- Báo Zalo khi quản lý giao lô IMEI mới: mỗi sale được giao bao nhiêu máy, model gì, kênh nào, ngày chấm nào.
-- Có nhóm Zalo → 1 tin lên nhóm; chưa có nhóm → nhắn riêng sale đã liên kết Zalo.
create or replace function public.admin_import_notify(p_token text, p_batch text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  g text := _group_chat(); u record; r record; body text; gmsg text := ''; url text;
  sent text[] := '{}'; nl text[] := '{}'; head text := '📦 GIAO IMEI MỚI – ' || to_char(_vn_today(), 'DD/MM/YYYY');
begin
  perform _admin(p_token);
  if coalesce(_secret('zalo_bot_token'), '') = '' then return jsonb_build_object('skipped', 'Chưa cài Zalo bot'); end if;
  select value into url from app_settings where key = 'app_url';
  for u in
    select t.sale_username un, coalesce(a.full_name, t.sale_username) nm, a.zalo_chat_id chat, count(*) n
      from imei_tasks t left join app_users a on a.username = t.sale_username
     where t.batch = p_batch group by 1, 2, 3 order by 2
  loop
    body := '';
    for r in
      select coalesce(nullif(trim(channel), ''), nullif(trim(shop), ''), 'Chưa ghi kênh') k, coalesce(nullif(trim(model), ''), 'Chưa ghi model') m, count(*) n
        from imei_tasks where batch = p_batch and sale_username = u.un group by 1, 2 order by 1, 3 desc
    loop
      body := body || E'\n• ' || r.k || ' · ' || r.m || ': ' || r.n || ' máy';
    end loop;
    body := body || E'\n📅 Ngày chấm: ' || (select string_agg(to_char(d, 'DD/MM') || ' (' || n || ')', ', ' order by d)
                                              from (select task_date d, count(*) n from imei_tasks where batch = p_batch and sale_username = u.un group by 1) x);
    if g is not null then
      gmsg := gmsg || E'\n\n👤 ' || u.nm || ': ' || u.n || ' máy' || body;
      sent := sent || u.un;
    elsif u.chat is not null then
      perform _zalo_send_long(u.chat, head || E'\n' || 'Chào ' || u.nm || ', bạn được giao ' || u.n || ' máy:' || body
                                      || E'\n\n👉 Xem & chấm' || coalesce(': ' || url, ''));
      sent := sent || u.un;
    else
      nl := nl || u.un;
    end if;
  end loop;
  if g is not null and gmsg <> '' then
    perform _zalo_send_long(g, head || gmsg || E'\n\n👉 Xem & chấm' || coalesce(': ' || url, ''));
  end if;
  return jsonb_build_object('group', g is not null, 'sent', to_jsonb(sent), 'not_linked', to_jsonb(nl));
end $$;
grant execute on function public.admin_import_notify(text, text) to anon;

-- Quản lý đổi ngày chấm cho 1 hoặc nhiều IMEI (bỏ qua IMEI đã có đúng ngày đó → trùng)
create or replace function public.admin_set_task_date(p_token text, p_ids bigint[], p_date date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n int := 0; sk int := 0; ov int := 0; i bigint;
begin
  perform _admin(p_token);
  if p_date is null then raise exception 'Chọn ngày chấm mới'; end if;
  foreach i in array p_ids loop
    begin
      if exists (select 1 from imei_tasks where id = i and active_date is not null and p_date > active_date + _deadline_days()) then
        ov := ov + 1; continue;
      end if;
      update imei_tasks set task_date = p_date where id = i and task_date <> p_date;
      if found then n := n + 1; end if;
    exception when unique_violation then sk := sk + 1;
    end;
  end loop;
  return jsonb_build_object('updated', n, 'skipped', sk, 'over', ov);
end $$;
grant execute on function public.admin_set_task_date(text, bigint[], date) to anon;

-- Quản lý giao lại IMEI cho sale khác (khi giao nhầm)
create or replace function public.admin_set_task_sale(p_token text, p_ids bigint[], p_sale text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform _admin(p_token);
  if not exists (select 1 from app_users where username = lower(p_sale) and role = 'sale' and active) then
    raise exception 'Không tìm thấy tài khoản sale này'; end if;
  update imei_tasks set sale_username = lower(p_sale) where id = any(p_ids) and sale_username <> lower(p_sale);
  get diagnostics n = row_count;
  return jsonb_build_object('updated', n);
end $$;
grant execute on function public.admin_set_task_sale(text, bigint[], text) to anon;

-- Số bán hàng (S.O) quản lý tải file lên — mỗi tháng 1 bản, mọi tài khoản xem được
create table if not exists public.sl_sellout (
  month       text primary key,
  rows        jsonb not null,
  file_name   text,
  updated_by  text,
  updated_at  timestamptz not null default now()
);
alter table public.sl_sellout enable row level security;
alter table public.sl_sellout alter column rows set default '[]'::jsonb;
alter table public.sl_sellout add column if not exists proj      jsonb;
alter table public.sl_sellout add column if not exists proj_name text;
alter table public.sl_sellout add column if not exists proj_at   timestamptz;
create or replace function public.admin_sl_upload(p_token text, p_month text, p_rows jsonb, p_name text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u public.app_users;
begin
  u := _admin(p_token);
  if p_month !~ '^\d{4}-\d{2}$' then raise exception 'Tháng không hợp lệ'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'File không có dòng bán nào'; end if;
  insert into sl_sellout(month, rows, file_name, updated_by, updated_at) values (p_month, p_rows, p_name, u.username, now())
  on conflict (month) do update set rows = excluded.rows, file_name = excluded.file_name, updated_by = excluded.updated_by, updated_at = now();
  return jsonb_build_object('month', p_month, 'rows', jsonb_array_length(p_rows));
end $$;
grant execute on function public.admin_sl_upload(text, text, jsonb, text) to anon;
-- Số dự án để trừ: từ file đối chiếu IMEI (IMEI có trong Chấm IMEI) — [[ngày, shop, store id, model, số máy], ...]
create or replace function public.admin_sl_project(p_token text, p_month text, p_rows jsonb, p_name text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform _admin(p_token);
  if p_month !~ '^\d{4}-\d{2}$' then raise exception 'Tháng không hợp lệ'; end if;
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'Dữ liệu không hợp lệ'; end if;
  insert into sl_sellout(month, proj, proj_name, proj_at) values (p_month, p_rows, p_name, now())
  on conflict (month) do update set proj = excluded.proj, proj_name = excluded.proj_name, proj_at = now();
  return jsonb_build_object('month', p_month, 'rows', jsonb_array_length(p_rows));
end $$;
grant execute on function public.admin_sl_project(text, text, jsonb, text) to anon;
create or replace function public.sl_get(p_token text, p_month text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform _auth(p_token);
  return (select jsonb_build_object('rows', rows, 'name', file_name, 'at', updated_at, 'proj', proj, 'proj_name', proj_name, 'proj_at', proj_at) from sl_sellout where month = p_month);
end $$;
grant execute on function public.sl_get(text, text) to anon;

-- Đối chiếu báo cáo center: lưu dữ liệu đã tải (gộp các lần tải) để lần sau mở lại không phải tải lại
create table if not exists public.recon_data (
  id          int primary key default 1 check (id = 1),
  rows        jsonb not null default '[]'::jsonb,
  files       jsonb not null default '[]'::jsonb,
  updated_by  text,
  updated_at  timestamptz not null default now()
);
alter table public.recon_data enable row level security;
create or replace function public.admin_recon_save(p_token text, p_rows jsonb, p_files jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u public.app_users;
begin
  u := _admin(p_token);
  if jsonb_typeof(p_rows) <> 'array' or jsonb_typeof(p_files) <> 'array' then raise exception 'Dữ liệu không hợp lệ'; end if;
  insert into recon_data(id, rows, files, updated_by, updated_at) values (1, p_rows, p_files, u.username, now())
  on conflict (id) do update set rows = excluded.rows, files = excluded.files, updated_by = excluded.updated_by, updated_at = now();
  return jsonb_build_object('rows', jsonb_array_length(p_rows));
end $$;
grant execute on function public.admin_recon_save(text, jsonb, jsonb) to anon;
create or replace function public.admin_recon_get(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform _admin(p_token);
  return (select jsonb_build_object('rows', rows, 'files', files, 'at', updated_at) from recon_data where id = 1);
end $$;
grant execute on function public.admin_recon_get(text) to anon;

-- IMEI nào trong danh sách đã có trên hệ thống (để xem trước khi nhập)
create or replace function public.admin_existing_imeis(p_token text, p_imeis text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform _admin(p_token);
  return coalesce((select jsonb_agg(distinct imei) from imei_tasks where imei = any(p_imeis)), '[]'::jsonb);
end $$;
grant execute on function public.admin_existing_imeis(text, text[]) to anon;

-- Tất cả các dòng của IMEI bị trùng (1 IMEI có từ 2 dòng trở lên, mọi ngày chấm)
create or replace function public.admin_duplicate_imeis(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform _admin(p_token);
  return coalesce((select jsonb_agg(_task_json(t) order by t.imei, t.task_date, t.id) from imei_tasks t
                    where t.imei in (select imei from imei_tasks group by imei having count(*) > 1)), '[]'::jsonb);
end $$;
grant execute on function public.admin_duplicate_imeis(text) to anon;

-- =====================================================================
--  CLAUDE NẠP IMEI GIÚP QUẢN LÝ (chìa khoá riêng, không dùng mật khẩu admin)
--  Tạo chìa khoá: chạy  select public.bot_key_new();  trong SQL Editor → copy kết quả.
--  Chìa khoá được gửi trong header X-Import-Key; trên máy chủ chỉ lưu bản mã hoá (bcrypt).
--  Tắt: chạy  delete from app_settings where key = 'bot_key_hash';
-- =====================================================================
create or replace function public.bot_key_new() returns text
language plpgsql security definer set search_path = public, extensions as $$
declare k text := encode(gen_random_bytes(24), 'hex');
begin
  insert into app_settings(key, value) values ('bot_key_hash', crypt(k, gen_salt('bf')))
  on conflict (key) do update set value = excluded.value;
  return k;
end $$;
revoke execute on function public.bot_key_new() from public, anon, authenticated;

-- Đổi chìa khoá (header X-Import-Key) lấy phiên đăng nhập quản lý ngắn hạn; phiên cũ của bot bị xoá.
create or replace function public.bot_session() returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare h text; k text; u public.app_users; t text; old text;
begin
  select value into h from app_settings where key = 'bot_key_hash';
  k := coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-import-key', '');
  if h is null or k = '' or h <> crypt(k, h) then
    perform pg_sleep(0.5);
    raise exception 'Chìa khoá nạp IMEI không đúng' using errcode = '28000';
  end if;
  select * into u from app_users where role = 'admin' and active order by id limit 1;
  if u.id is null then raise exception 'Chưa có tài khoản quản lý'; end if;
  select value into old from app_settings where key = 'bot_last_token';
  if old is not null then delete from app_sessions where token = old; end if;
  t := encode(gen_random_bytes(24), 'hex');
  insert into app_sessions(token, user_id, expires_at) values (t, u.id, now() + interval '1 day');
  insert into app_settings(key, value) values ('bot_last_token', t)
  on conflict (key) do update set value = excluded.value;
  return jsonb_build_object('token', t, 'username', u.username);
end $$;
grant execute on function public.bot_session() to anon;

-- =====================================================================
--  SỬA DỮ LIỆU CŨ (chạy lại nhiều lần vẫn an toàn)
-- =====================================================================
-- PMH có shop được gán ngay lúc giao (shop_at ≈ lúc tạo) → khoá shop
update public.pmh set shop_admin = true
 where not shop_admin and shop is not null and shop_at is not null and shop_at <= created_at + interval '10 seconds';
-- Phân luồng theo tên shop
update public.pmh set channel = 'other' where channel = 'mwg' and shop is not null and not _is_mwg_shop(shop);
update public.pmh set channel = 'mwg'   where channel = 'other' and shop is not null and _is_mwg_shop(shop);
update public.mwg_shops s set channel = 'other' where channel = 'mwg' and not _is_mwg_shop(name)
   and not exists (select 1 from public.mwg_shops x where x.sale_username = s.sale_username and x.name = s.name and x.channel = 'other');
update public.mwg_shops s set channel = 'mwg' where channel = 'other' and _is_mwg_shop(name)
   and not exists (select 1 from public.mwg_shops x where x.sale_username = s.sale_username and x.name = s.name and x.channel = 'mwg');

-- =====================================================================
--  PHIÊN BẢN CƠ SỞ DỮ LIỆU — web so sánh để nhắc chạy lại file này
-- =====================================================================
create or replace function public.app_schema_version() returns text
language sql stable security definer set search_path = public as $$
  select value from app_settings where key = 'schema_version'
$$;
grant execute on function public.app_schema_version() to anon;
insert into public.app_settings(key, value) values ('schema_version', '2026-12-19-a')
on conflict (key) do update set value = excluded.value;
