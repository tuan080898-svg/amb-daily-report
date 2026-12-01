-- =====================================================================
-- KẾ HOẠCH NGÀY: ba lượt tin Lark mỗi ngày (giờ Việt Nam)
--   08h30  thẻ riêng cho từng nhân viên (chỉ tiêu hôm nay, chọn việc quan trọng)
--   10h30  tin khen vào nhóm
--   17h00  thẻ riêng nhắc ai còn việc chưa xong
-- Dùng chung khóa lịch với Integrity: chạy supabase-integrity-cron.sql trước (bảng amb_cron_token).
-- Trên Vercel cần: LARK_KEHOACH_WEBHOOK (bot nhóm, cho tin khen) và LARK_APP_ID, LARK_APP_SECRET,
-- LARK_VERIFY_TOKEN (ứng dụng Lark, cho tin riêng và nút bấm). Chạy lại nhiều lần được.
-- =====================================================================

select cron.schedule(job.name, job.at, format(
  $f$
  select net.http_get(
    url := 'https://amb-daily-report-epj2.vercel.app/api/ke-hoach-ngay/remind?kind=%s',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select token from public.amb_cron_token where id = 1)),
    timeout_milliseconds := 55000
  );
  $f$, job.kind))
from (values
  ('kehoach-sang-rieng', '30 1 * * *', 'morning'),
  ('kehoach-ngay-sang',  '30 3 * * *', 'group'),
  ('kehoach-chieu-rieng', '0 10 * * *', 'evening')
) as job(name, at, kind);

-- KIỂM TRA (sau giờ gửi, chạy riêng): status_code 200 là đúng
-- select status_code, content, created from net._http_response order by created desc limit 5;

-- TẮT (chạy riêng khi không muốn gửi nữa):
-- select cron.unschedule('kehoach-sang-rieng');
-- select cron.unschedule('kehoach-ngay-sang');
-- select cron.unschedule('kehoach-chieu-rieng');
