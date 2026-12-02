-- =====================================================================
--  CÀI ĐẶT ZALO BOT — chạy trong Supabase SQL Editor (sau khi đã chạy supabase.sql)
--  Chỉ sửa 2 dòng có chữ DÁN_... bên dưới (giữ nguyên 2 dấu nháy ') rồi bấm Run.
--  Chạy lại nhiều lần vẫn được (lần sau sẽ ghi đè giá trị cũ).
-- =====================================================================
do $$
declare
  -- Bot Token: Zalo Bot Manager → Thiết lập chung → ô "Bot Token" (chuỗi DÀI do Zalo cấp)
  tk text := 'DÁN_BOT_TOKEN_VÀO_ĐÂY';
  -- Secret Token: chuỗi bí mật anh tự đặt, PHẢI GIỐNG HỆT ô "Secret Token" trong Zalo
  sc text := 'DÁN_SECRET_TOKEN_VÀO_ĐÂY';
begin
  tk := trim(tk); sc := trim(sc);
  if tk like 'DÁN_%' or length(tk) < 20 then
    raise exception 'Bot Token chưa đúng: hãy copy ô "Bot Token" trong Zalo Bot Manager (chuỗi dài do Zalo cấp, không phải mật khẩu tự đặt)';
  end if;
  if sc like 'DÁN_%' or length(sc) < 8 then
    raise exception 'Secret Token phải từ 8 ký tự trở lên và giống ô "Secret Token" trong Zalo';
  end if;

  if exists (select 1 from vault.secrets where name = 'zalo_bot_token') then
    perform vault.update_secret((select id from vault.secrets where name = 'zalo_bot_token'), tk);
  else
    perform vault.create_secret(tk, 'zalo_bot_token');
  end if;
  if exists (select 1 from vault.secrets where name = 'zalo_webhook_secret') then
    perform vault.update_secret((select id from vault.secrets where name = 'zalo_webhook_secret'), sc);
  else
    perform vault.create_secret(sc, 'zalo_webhook_secret');
  end if;

  -- Địa chỉ web gắn vào tin nhắc
  insert into public.app_settings(key, value) values ('app_url', 'https://oppobnls.vercel.app/')
  on conflict (key) do update set value = excluded.value;

  -- Nhắc 9h00 sáng hằng ngày (giờ Việt Nam = 02:00 giờ UTC)
  perform cron.schedule('nhac-cham-imei-9h', '0 2 * * *', 'select public.zalo_send_reminders()');

  raise notice 'Đã lưu Zalo Bot. Giờ vào Zalo Bot Manager điền Webhook URL + Secret Token rồi bấm Lưu thay đổi.';
end $$;

-- =====================================================================
--  SAU KHI CHẠY: vào Zalo Bot Manager → Thiết lập chung, điền
--    Webhook URL : https://srqnztfxeaidhjvlnrjh.supabase.co/functions/v1/zalo-webhook
--    Secret Token: giống chuỗi sc ở trên
--  rồi bấm "Lưu thay đổi".
--
--  LỆNH DÙNG SAU NÀY (bôi đen 1 dòng rồi Run):
--   Gửi nhắc ngay, không đợi 9h:   select public.zalo_send_reminders();
--   Xem Zalo trả lời các lần gửi:  select id, status_code, content from net._http_response order by id desc limit 5;
--   Đổi giờ nhắc (vd 8h30 sáng):    select cron.schedule('nhac-cham-imei-9h', '30 1 * * *', 'select public.zalo_send_reminders()');
-- =====================================================================
