import { redirect } from 'next/navigation';

// Trang Kế hoạch tuần cũ đã gỡ. Địa chỉ cũ (dấu trang, liên kết đã lưu) chuyển sang trang mới.
export default function OldWeeklyPage() {
  redirect('/ke-hoach/tuan');
}
