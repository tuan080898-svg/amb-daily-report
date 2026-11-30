-- =====================================================================
-- KẾ HOẠCH NGÀY: gửi tin vào nhóm Lark lúc 10h30 sáng (giờ Việt Nam) mỗi ngày.
-- Dùng chung khóa lịch với Integrity: chạy supabase-integrity-cron.sql trước (bảng amb_cron_token).
-- Trên Vercel phải đặt LARK_KEHOACH_WEBHOOK. Chạy lại nhiều lần được.
-- =====================================================================

select cron.schedule(
  'kehoach-ngay-sang',
  '30 3 * * *',
  $$
  select net.http_get(
    url := 'https://amb-daily-report-epj2.vercel.app/api/ke-hoach-ngay/remind',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select token from public.amb_cron_token where id = 1)),
    timeout_milliseconds := 30000
  );
  $$
);

-- KIỂM TRA (sau 10h30, chạy riêng): status_code 200 là đúng
-- select status_code, content, created from net._http_response order by created desc limit 5;

-- TẮT (chạy riêng khi không muốn gửi nữa):
-- select cron.unschedule('kehoach-ngay-sang');
