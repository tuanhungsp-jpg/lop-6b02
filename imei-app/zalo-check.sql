-- =====================================================================
--  KIỂM TRA NHẮC ZALO — dán vào Supabase SQL Editor, bấm Run, chụp bảng kết quả.
--  Chỉ đọc, không thay đổi gì. Không hiện token / mật khẩu.
-- =====================================================================
select 1 as stt, 'Phiên bản cơ sở dữ liệu' as muc,
       coalesce((select value from public.app_settings where key = 'schema_version'), 'CŨ — cần chạy lại supabase.sql') as ket_qua
union all
select 2, 'Token bot Zalo',
       case when exists (select 1 from vault.secrets where name = 'zalo_bot_token') then 'Đã lưu' else 'CHƯA LƯU — chạy zalo-setup.sql' end
union all
select 3, 'Secret webhook',
       case when exists (select 1 from vault.secrets where name = 'zalo_webhook_secret') then 'Đã lưu' else 'CHƯA LƯU — chạy zalo-setup.sql' end
union all
select 4, 'Lịch nhắc tự động',
       coalesce((select string_agg(jobname || ' · ' || schedule || ' (giờ UTC)' || case when active then ' · đang bật' else ' · ĐANG TẮT' end, '; ')
                   from cron.job where command ilike '%zalo_send_reminders%'), 'CHƯA ĐẶT LỊCH — chạy zalo-setup.sql')
union all
select 5, 'Lần chạy nhắc gần nhất',
       coalesce((select to_char(d.start_time at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM/YYYY') || ' · ' || d.status
                        || coalesce(' · ' || left(d.return_message, 120), '')
                   from cron.job_run_details d join cron.job j on j.jobid = d.jobid
                  where j.command ilike '%zalo_send_reminders%' order by d.start_time desc limit 1), 'Chưa chạy lần nào')
union all
select 6, 'Nhắc qua',
       case when exists (select 1 from public.app_settings where key = 'zalo_group_chat')
            then 'NHÓM Zalo (chọn bởi ' || coalesce((select value from public.app_settings where key = 'zalo_group_by'), '?') || ')'
            else 'Nhắn riêng từng người đã liên kết' end
union all
select 7, 'Tài khoản đã liên kết Zalo',
       (select count(*) filter (where zalo_chat_id is not null) || ' / ' || count(*) || ' tài khoản: '
               || coalesce(string_agg(username, ', ') filter (where zalo_chat_id is not null), '(chưa ai)')
          from public.app_users where active)
union all
select 8, 'Zalo trả lời 5 lần gửi gần nhất',
       coalesce((select string_agg(to_char(r.created at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM') || ' → '
                                   || coalesce(r.status_code::text, 'không gửi được')
                                   || case when r.status_code is distinct from 200 or coalesce(r.content, '') not like '%"ok":true%'
                                           then ' «' || left(coalesce(r.error_msg, r.content, ''), 100) || '»' else ' OK' end,
                                   ' | ' order by r.id desc)
                   from (select * from net._http_response order by id desc limit 5) r), 'Chưa gửi tin nào')
union all
select 9, 'Hôm nay còn IMEI chưa chấm',
       (select count(*) || ' IMEI (quá hạn + hôm nay)' from public.imei_tasks where not done and task_date <= public._vn_today())
order by 1;

-- Muốn gửi thử ngay (không đợi 9h): bôi đen dòng dưới rồi Run, đợi 5 giây rồi chạy lại bảng kiểm tra ở trên (xem dòng 8)
-- select public.zalo_send_reminders();
