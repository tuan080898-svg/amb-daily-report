'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAppState } from '@/lib/store';
import { khnShopStatus, khnToday } from '@/lib/ke-hoach-ngay';
import { khwFind, khwMonday, khwOpenTasks, khwState } from '@/lib/ke-hoach-tuan';
import { KHN_FROM, useKhnNotes } from './KhnExplain';
import { KHW_FROM, useKhwPlans } from './KhwWeek';
import { useFocus } from '@/app/ke-hoach/Focus';
import { khfFind } from '@/lib/ke-hoach-nhac';

// Thanh nhắc trên mọi trang. Nhân viên: nợ giải trình, kế hoạch tuần, việc quá hạn. Admin: kế hoạch tuần chờ duyệt.
export default function KhnAlert() {
  const pathname = usePathname();
  const { currentUser, shops, reports, monthlyPlans, monthlyKPIs, getUserShops } = useAppState();
  const isStaff = currentUser?.role === 'employee';
  const isAdmin = currentUser?.role === 'admin';
  const { notes } = useKhnNotes(isStaff);
  const { plans } = useKhwPlans(isStaff || isAdmin);
  const focus = useFocus(isStaff);

  const items = useMemo(function() {
    const out: Array<{ text: string; href: string }> = [];
    if (!currentUser || !plans) return out;
    const today = khnToday();
    const week = khwMonday(today);
    if (isAdmin) {
      const waiting = plans.filter(function(p) { return p.status === 'submitted' && p.weekStart >= week; }).length;
      if (waiting) out.push({ text: waiting + ' kế hoạch tuần chờ bạn duyệt', href: '/ke-hoach/doi' });
      return out;
    }
    if (!isStaff || !notes) return out;
    const mine = getUserShops(currentUser.id);
    const has = function(id: string) { return mine.some(function(s) { return s.id === id; }); };
    const data = { shops: shops, reports: reports, plans: monthlyPlans, kpis: monthlyKPIs };
    if (mine.length && focus.list && !khfFind(focus.list, currentUser.id, today)) out.push({ text: 'Chọn 1 việc quan trọng hôm nay', href: '/ke-hoach' });
    const owe = mine.reduce(function(a, s) { return a + khnShopStatus(s, data, notes, today, KHN_FROM).needs.length; }, 0);
    if (owe) out.push({ text: owe + ' ngày hụt số chưa giải trình', href: '/ke-hoach' });
    if (week >= KHW_FROM) {
      const states = mine.map(function(s) { return khwState(khwFind(plans, s.id, week), week, new Date()); });
      const returned = states.filter(function(s) { return s === 'returned'; }).length;
      const missing = states.filter(function(s) { return s === 'late' || s === 'none'; }).length;
      if (returned) out.push({ text: returned + ' kế hoạch tuần bị trả lại', href: '/ke-hoach/tuan' });
      if (missing) out.push({ text: missing + ' shop chưa nộp kế hoạch tuần' + (states.includes('late') ? ' (quá hạn)' : ''), href: '/ke-hoach/tuan' });
    }
    const late = notes.filter(function(n) { return !n.doneAt && n.due < today && has(n.shopId); }).length
      + khwOpenTasks(plans).filter(function(t) { return t.task.due < today && has(t.shopId); }).length;
    if (late) out.push({ text: late + ' việc quá hạn', href: '/ke-hoach' });
    return out;
  }, [currentUser, isAdmin, isStaff, plans, notes, focus.list, shops, reports, monthlyPlans, monthlyKPIs, getUserShops]);

  // Không nhắc lại việc ngay trên trang đang xử lý nó
  const shown = items.filter(function(i) { return i.href !== pathname; });
  if (!shown.length) return null;
  return (
    <div role="alert" className="mx-3 md:mx-6 mt-3 rounded-xl px-4 py-2.5 text-sm flex flex-wrap items-center gap-x-3 gap-y-1 border bg-red-600/20 border-red-500 text-red-200">
      <span>🎯</span>
      {shown.map(function(i) { return <Link key={i.text} href={i.href} className="underline font-semibold">{i.text}</Link>; })}
    </div>
  );
}
