-- =====================================================================
--  CÀI ĐẶT ZALO BOT — chạy trong Supabase SQL Editor SAU KHI đã chạy supabase.sql
--  Chạy LẦN LƯỢT từng bước (bôi đen đoạn của bước đó rồi bấm Run)
-- =====================================================================

-- BƯỚC 1: Lưu token của bot (lấy trong Zalo Bot Manager). Thay chữ DÁN_TOKEN_VÀO_ĐÂY.
--         Token được mã hoá trong Supabase Vault. KHÔNG gửi token cho ai khác.
select vault.create_secret('DÁN_TOKEN_VÀO_ĐÂY', 'zalo_bot_token');
--   (Nếu sau này đổi token:  select vault.update_secret((select id from vault.secrets where name='zalo_bot_token'), 'TOKEN_MỚI');)

-- BƯỚC 2: Tạo mã bí mật cho webhook (tự sinh, không cần sửa)
select vault.create_secret(encode(extensions.gen_random_bytes(24), 'hex'), 'zalo_webhook_secret');

-- BƯỚC 3: Địa chỉ app để gắn vào tin nhắc. Sửa thành link thật của anh.
insert into public.app_settings(key, value) values ('app_url', 'https://TEN-MIEN-CUA-ANH/imei-app/')
on conflict (key) do update set value = excluded.value;

-- BƯỚC 4: (sau khi đã tạo Edge Function zalo-webhook theo HUONG-DAN.md)
--         Thay XXXX bằng mã project Supabase của anh.
select public.zalo_set_webhook('https://XXXX.supabase.co/functions/v1/zalo-webhook');
--   Xem Zalo trả lời gì (đợi vài giây rồi chạy):
select id, status_code, content from net._http_response order by id desc limit 3;

-- BƯỚC 5: Hẹn giờ nhắc 9h00 sáng hằng ngày (giờ Việt Nam = 02:00 giờ UTC)
select cron.schedule('nhac-cham-imei-9h', '0 2 * * *', 'select public.zalo_send_reminders()');
--   Đổi giờ: chạy lại lệnh trên với giờ khác, ví dụ 8h30 sáng = '30 1 * * *'
--   Tắt nhắc: select cron.unschedule('nhac-cham-imei-9h');

-- THỬ NGAY (không cần đợi 9h): gửi nhắc cho mọi người đã liên kết
-- select public.zalo_send_reminders();
