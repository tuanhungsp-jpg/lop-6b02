-- =====================================================================
--  CÀI ĐẶT ZALO BOT — chạy MỘT LẦN trong Supabase SQL Editor (sau khi đã chạy supabase.sql)
--  Sửa 2 chỗ viết HOA bên dưới rồi bấm Run.
-- =====================================================================

-- 1) Token của bot: Zalo Bot Manager → Thiết lập chung → Bot Token → copy.
--    Thay chữ DÁN_BOT_TOKEN_VÀO_ĐÂY (giữ nguyên 2 dấu nháy ').
select vault.create_secret('DÁN_BOT_TOKEN_VÀO_ĐÂY', 'zalo_bot_token');

-- 2) Secret Token: chuỗi bí mật anh tự đặt (8–256 ký tự, không dùng tên/ngày sinh),
--    PHẢI GIỐNG HỆT ô "Secret Token" trong Zalo Bot Manager → Thiết lập chung.
select vault.create_secret('DÁN_SECRET_TOKEN_VÀO_ĐÂY', 'zalo_webhook_secret');

-- 3) Địa chỉ web gắn vào tin nhắc (đã điền sẵn)
insert into public.app_settings(key, value) values ('app_url', 'https://oppobnls.vercel.app/')
on conflict (key) do update set value = excluded.value;

-- 4) Hẹn giờ nhắc 9h00 sáng hằng ngày (giờ Việt Nam = 02:00 giờ UTC)
select cron.schedule('nhac-cham-imei-9h', '0 2 * * *', 'select public.zalo_send_reminders()');

-- =====================================================================
--  SAU KHI CHẠY: vào Zalo Bot Manager → Thiết lập chung, điền
--    Webhook URL : https://srqnztfxeaidhjvlnrjh.supabase.co/functions/v1/zalo-webhook
--    Secret Token: giống chuỗi ở mục 2
--  rồi bấm "Lưu thay đổi".
-- =====================================================================

-- CÁC LỆNH DÙNG SAU NÀY (bôi đen 1 dòng rồi Run):
--   Gửi nhắc ngay, không đợi 9h:   select public.zalo_send_reminders();
--   Xem Zalo trả lời các lần gửi:  select id, status_code, content from net._http_response order by id desc limit 5;
--   Đổi giờ nhắc (vd 8h30 sáng):    select cron.schedule('nhac-cham-imei-9h', '30 1 * * *', 'select public.zalo_send_reminders()');
--   Đổi token bot:  select vault.update_secret((select id from vault.secrets where name='zalo_bot_token'), 'TOKEN_MỚI');
--   Đổi secret:     select vault.update_secret((select id from vault.secrets where name='zalo_webhook_secret'), 'SECRET_MỚI');
