'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAppState } from '@/lib/store';
import { khnShopStatus, khnToday } from '@/lib/ke-hoach-ngay';
import { KHN_FROM, useKhnNotes } from './KhnExplain';

// Thanh nhắc nhân viên trên mọi trang: ngày hụt số chưa giải trình, việc khắc phục quá hạn.
export default function KhnAlert() {
  const pathname = usePathname();
  const { currentUser, shops, reports, monthlyPlans, monthlyKPIs, getUserShops } = useAppState();
  const isStaff = currentUser?.role === 'employee';
  const { notes } = useKhnNotes(isStaff);

  const count = useMemo(function() {
    if (!currentUser || !isStaff || !notes) return { owe: 0, late: 0 };
    const today = khnToday();
    const mine = getUserShops(currentUser.id);
    const data = { shops: shops, reports: reports, plans: monthlyPlans, kpis: monthlyKPIs };
    const owe = mine.reduce(function(a, s) { return a + khnShopStatus(s, data, notes, today, KHN_FROM).needs.length; }, 0);
    const late = notes.filter(function(n) { return !n.doneAt && n.due < today && mine.some(function(s) { return s.id === n.shopId; }); }).length;
    return { owe: owe, late: late };
  }, [currentUser, isStaff, notes, shops, reports, monthlyPlans, monthlyKPIs, getUserShops]);

  if (pathname === '/ke-hoach' || !(count.owe || count.late)) return null;
  const parts: string[] = [];
  if (count.owe) parts.push(count.owe + ' ngày hụt số chưa giải trình');
  if (count.late) parts.push(count.late + ' việc khắc phục quá hạn');
  return (
    <div role="alert" className="mx-3 md:mx-6 mt-3 rounded-xl px-4 py-2.5 text-sm flex flex-wrap items-center gap-x-3 gap-y-1 border bg-red-600/20 border-red-500 text-red-200">
      <span>🎯 {parts.join(' · ')}</span>
      <Link href="/ke-hoach" className="font-semibold underline">Làm ngay</Link>
    </div>
  );
}
