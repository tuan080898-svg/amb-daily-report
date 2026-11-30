-- =====================================================================
-- KHÓA DỮ LIỆU GIẢI TRÌNH KẾ HOẠCH NGÀY (nên chạy, sau khi đã chạy file khóa dữ liệu nhạy cảm trước đó)
-- Giải trình ngày hụt số nằm trong kho lưu trữ sku-data, thư mục kehoach-ngay/.
-- Sau khi chạy: chỉ máy chủ của app (có khóa x-db-key) đọc/ghi được thư mục này.
-- Cần hàm public.amb_key_check(). Chạy trong Supabase -> SQL Editor.
-- =====================================================================

drop policy if exists kehoach_ngay_server_only on storage.objects;
create policy kehoach_ngay_server_only on storage.objects
  as restrictive
  for all
  using (bucket_id <> 'sku-data' or name not like 'kehoach-ngay/%' or public.amb_key_check())
  with check (bucket_id <> 'sku-data' or name not like 'kehoach-ngay/%' or public.amb_key_check());

-- HOÀN TÁC (chạy riêng nếu trang Hôm nay báo lỗi lưu/đọc sau khi khóa):
-- drop policy if exists kehoach_ngay_server_only on storage.objects;
