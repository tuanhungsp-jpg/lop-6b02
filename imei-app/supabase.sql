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
    'shop',t.shop,'model',t.model,'note',t.note,'done',t.done,'done_at',t.done_at,'done_by',t.done_by)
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
  insert into app_sessions(token, user_id, expires_at) values (t, u.id, now() + interval '30 days');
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
    select jsonb_agg(_task_json(t) order by t.task_date, t.shop, t.imei)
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
   where id = any(p_ids) and (sale_username = u.username or u.role = 'admin');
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
declare n_users int := 0; n_ins int := 0; n_upd int := 0;
begin
  perform _admin(p_token);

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
    select distinct on (trim(r->>'imei'), (r->>'date')::date)
           trim(r->>'imei') imei, lower(trim(r->>'sale')) sale, (r->>'date')::date d,
           nullif(trim(r->>'shop'),'') shop, nullif(trim(r->>'model'),'') model, nullif(trim(r->>'note'),'') note
      from jsonb_array_elements(p_rows) r
     where coalesce(trim(r->>'imei'),'') <> '' and coalesce(trim(r->>'sale'),'') <> ''
  ), up as (
    insert into imei_tasks(imei, sale_username, task_date, shop, model, note, batch)
    select imei, sale, d, shop, model, note, p_batch from src
    on conflict (imei, task_date) do update
      set sale_username = excluded.sale_username, shop = excluded.shop,
          model = excluded.model, note = excluded.note, batch = excluded.batch
    returning (xmax = 0) as inserted
  )
  select count(*) filter (where inserted), count(*) filter (where not inserted) into n_ins, n_upd from up;

  return jsonb_build_object('inserted', n_ins, 'updated', n_upd, 'users_created', n_users);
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
           'role',role,'active',active,'created_at',created_at) order by role, username) from app_users), '[]'::jsonb);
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
