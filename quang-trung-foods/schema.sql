-- Quang Trung Foods - Quản lý đặt hàng
-- Chạy toàn bộ file này 1 lần trong Supabase: SQL Editor → New query → dán vào → Run.

create table if not exists public.kv (
  col        text        not null,               -- loại dữ liệu: suppliers, routes, staff, dayindex, shipweeks, days, config
  id         text        not null,
  data       jsonb       not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid        default auth.uid(),
  primary key (col, id)
);

alter table public.kv enable row level security;

-- Chỉ người đã đăng nhập mới được xem / sửa dữ liệu.
drop policy if exists "kv_select" on public.kv;
drop policy if exists "kv_insert" on public.kv;
drop policy if exists "kv_update" on public.kv;
drop policy if exists "kv_delete" on public.kv;
create policy "kv_select" on public.kv for select to authenticated using (true);
create policy "kv_insert" on public.kv for insert to authenticated with check (true);
create policy "kv_update" on public.kv for update to authenticated using (true) with check (true);
create policy "kv_delete" on public.kv for delete to authenticated using (true);

-- Tự ghi người sửa cuối cùng.
create or replace function public.kv_touch() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;
drop trigger if exists kv_touch on public.kv;
create trigger kv_touch before insert or update on public.kv
  for each row execute function public.kv_touch();

-- Bật cập nhật trực tiếp (nhiều máy cùng mở thấy thay đổi ngay).
do $$
begin
  alter publication supabase_realtime add table public.kv;
exception when duplicate_object then null;
end $$;
