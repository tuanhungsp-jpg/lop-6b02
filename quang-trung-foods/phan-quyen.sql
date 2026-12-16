-- PHÂN QUYỀN THEO CỬA HÀNG (chạy 1 lần trong Supabase → SQL Editor, SAU khi đã chạy schema.sql)
-- qt = Quang Trung Foods, bt = Bảo Tín Foods
-- Chạy nguyên văn, KHÔNG cần sửa gì. Cấp quyền cho nhân viên làm trong web: nút "Quản trị tài khoản".
-- (Tài khoản quản trị = email đặt ở biến ADMIN_EMAILS trên Vercel, tự được vào cả 2 cửa hàng.)

-- 1. Bảng ghi ai được vào cửa hàng nào
create table if not exists public.store_access (
  user_id uuid not null references auth.users(id) on delete cascade,
  store   text not null check (store in ('qt', 'bt')),
  primary key (user_id, store)
);
alter table public.store_access enable row level security;
drop policy if exists "sa_select_own" on public.store_access;
create policy "sa_select_own" on public.store_access
  for select to authenticated using (user_id = auth.uid());
-- Nhân viên không tự sửa được quyền của mình (không có policy insert/update/delete).

-- 2. Mỗi dòng dữ liệu thuộc cửa hàng nào (dữ liệu Bảo Tín có tiền tố "bt:")
create or replace function public.kv_store(c text) returns text
  language sql immutable as $$ select case when c like 'bt:%' then 'bt' else 'qt' end $$;

create or replace function public.has_store(s text) returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.store_access where user_id = auth.uid() and store = s)
$$;

-- 3. Thay quyền cũ (ai đăng nhập cũng xem được) bằng quyền theo cửa hàng
drop policy if exists "kv_select" on public.kv;
drop policy if exists "kv_insert" on public.kv;
drop policy if exists "kv_update" on public.kv;
drop policy if exists "kv_delete" on public.kv;
create policy "kv_select" on public.kv for select to authenticated
  using (public.has_store(public.kv_store(col)));
create policy "kv_insert" on public.kv for insert to authenticated
  with check (public.has_store(public.kv_store(col)));
create policy "kv_update" on public.kv for update to authenticated
  using (public.has_store(public.kv_store(col)))
  with check (public.has_store(public.kv_store(col)));
create policy "kv_delete" on public.kv for delete to authenticated
  using (public.has_store(public.kv_store(col)));

-- 4. (Không bắt buộc) Cấp quyền bằng SQL thay vì trong web — sửa email rồi chạy. Mỗi dòng = 1 người, 1 cửa hàng.
--    Quản lý được vào cả 2 thì thêm 2 dòng (qt và bt).
-- insert into public.store_access (user_id, store) select id, 'qt' from auth.users where email = 'quanly@gmail.com' on conflict do nothing;
-- insert into public.store_access (user_id, store) select id, 'bt' from auth.users where email = 'quanly@gmail.com' on conflict do nothing;
-- insert into public.store_access (user_id, store) select id, 'qt' from auth.users where email = 'nhanvien.quangtrung@gmail.com' on conflict do nothing;
-- insert into public.store_access (user_id, store) select id, 'bt' from auth.users where email = 'nhanvien.baotin@gmail.com' on conflict do nothing;

-- Xem ai đang có quyền gì:
-- select u.email, a.store from public.store_access a join auth.users u on u.id = a.user_id order by 1;

-- Thu hồi quyền:
-- delete from public.store_access where store = 'bt' and user_id = (select id from auth.users where email = 'nhanvien.baotin@gmail.com');
