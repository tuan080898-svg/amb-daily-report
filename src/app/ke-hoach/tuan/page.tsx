'use client';

import { useState } from 'react';
import { useAppState } from '@/lib/store';
import { khnAddDays, khnToday } from '@/lib/ke-hoach-ngay';
import { KHW_REVIEW_HOUR, KHW_SUBMIT_HOUR, khwLabel, khwMonday } from '@/lib/ke-hoach-tuan';
import KhwWeek, { useKhwPlans } from '@/components/KhwWeek';

export default function WeekPlanPage() {
  const { currentUser, getUserShops } = useAppState();
  const thisWeek = khwMonday(khnToday());
  const [week, setWeek] = useState(thisWeek);
  const store = useKhwPlans(!!currentUser);
  if (!currentUser) return null;
  // Thứ tự cố định theo tên: nộp hay duyệt xong thẻ không nhảy sang chỗ khác
  const shops = getUserShops(currentUser.id).slice().sort(function(a, b) { return a.name.localeCompare(b.name); });
  const tabs = [{ w: khnAddDays(thisWeek, -7), name: 'Tuần trước' }, { w: thisWeek, name: 'Tuần này' }, { w: khnAddDays(thisWeek, 7), name: 'Tuần sau' }];

  return (
    <div className="p-3 md:p-6 max-w-4xl mx-auto space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-gray-100">Kế hoạch tuần {khwLabel(week)}</h1>
        <p className="text-sm text-gray-500 mt-1">Nộp trước {KHW_SUBMIT_HOUR}h thứ Hai, duyệt trước {KHW_REVIEW_HOUR}h cùng ngày.</p>
      </div>
      <div className="flex gap-2" role="group" aria-label="Chọn tuần">
        {tabs.map(function(t) {
          return <button key={t.w} aria-pressed={week === t.w} onClick={function() { setWeek(t.w); }} className={'px-4 py-2 rounded-lg text-sm border ' + (week === t.w ? 'bg-blue-600 border-blue-600 text-white font-semibold' : 'border-slate-600 text-gray-300 hover:bg-slate-800')}>{t.name}</button>;
        })}
      </div>
      {store.error && <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 text-red-300 text-sm px-4 py-3">Không tải được kế hoạch tuần: {store.error}. <button className="underline font-semibold" onClick={store.reload}>Thử lại</button></div>}
      {!store.plans && !store.error && <p className="text-sm text-gray-500">Đang tải...</p>}
      {!shops.length && <p className="text-sm text-gray-400">Bạn chưa được giao shop nào.</p>}
      {shops.map(function(s) { return <KhwWeek key={s.id + week} shop={s} weekStart={week} store={store} />; })}
    </div>
  );
}
