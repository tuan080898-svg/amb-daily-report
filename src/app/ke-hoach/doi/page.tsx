'use client';

import { Fragment, useState } from 'react';
import { useAppState } from '@/lib/store';
import { KHN_THRESHOLD, khnMoney, khnShopStatus, khnShortDate, khnToday } from '@/lib/ke-hoach-ngay';
import { khwFind, khwLabel, khwMonday, khwOpenTasks, khwReviewOverdue, khwState } from '@/lib/ke-hoach-tuan';
import { KHN_FROM, useKhnNotes } from '@/components/KhnExplain';
import KhwWeek, { KHW_FROM, KHW_STATE_LABEL, useKhwPlans } from '@/components/KhwWeek';

// Bảng đội: một dòng mỗi shop để quản lý thấy ngay chỗ nào cần xử lý. Chỉ admin.
export default function TeamBoardPage() {
  const { currentUser, shops, users, reports, monthlyPlans, monthlyKPIs } = useAppState();
  const isAdmin = currentUser?.role === 'admin';
  const notes = useKhnNotes(isAdmin);
  const store = useKhwPlans(isAdmin);
  const [onlyAttention, setOnlyAttention] = useState(true);
  const [open, setOpen] = useState('');
  if (!isAdmin) return <div className="p-6 text-red-400">Chỉ admin được xem bảng đội.</div>;

  const today = khnToday();
  const week = khwMonday(today);
  const now = new Date();
  const ready = !!notes.notes && !!store.plans;
  const data = { shops: shops, reports: reports, plans: monthlyPlans, kpis: monthlyKPIs };
  const openTasks = khwOpenTasks(store.plans || []);

  const rows = shops.map(function(shop) {
    const s = khnShopStatus(shop, data, notes.notes || [], today, KHN_FROM);
    const plan = khwFind(store.plans || [], shop.id, week);
    let state = khwState(plan, week, now);
    if (state === 'late' && week < KHW_FROM) state = 'none';
    const late = (notes.notes || []).filter(function(n) { return n.shopId === shop.id && !n.doneAt && n.due < today; }).map(function(n) { return { title: n.action, due: n.due }; })
      .concat(openTasks.filter(function(t) { return t.shopId === shop.id && t.task.due < today; }).map(function(t) { return t.task; }));
    const pace = s.planToDate > 0 ? s.monthActual / s.planToDate : null;
    const noReport = s.yesterday.actual === null;
    const owners = shop.assignedTo.map(function(id) { return users.find(function(u) { return u.id === id; })?.name; }).filter(Boolean).join(', ');
    // Điểm cần chú ý: càng cao càng đứng trước
    // Chờ duyệt luôn đứng đầu vì chỉ bạn xử lý được
    const score = (state === 'submitted' ? 1000 : 0) + (state === 'late' || state === 'returned' ? 6 : 0) + s.needs.length * 2 + late.length * 2 + (pace !== null && pace < KHN_THRESHOLD ? 3 : 0) + (noReport ? 2 : 0) + (owners ? 0 : 1);
    return { shop: shop, s: s, state: state, plan: plan, late: late, pace: pace, noReport: noReport, owners: owners, score: score };
  }).sort(function(a, b) { return b.score - a.score || a.shop.name.localeCompare(b.shop.name); });

  const shown = onlyAttention ? rows.filter(function(r) { return r.score > 0 || r.shop.id === open; }) : rows;
  const count = function(f: (r: typeof rows[number]) => boolean) { return rows.filter(f).length; };
  const cards = [
    { label: 'Chờ duyệt', value: count(function(r) { return r.state === 'submitted'; }), hint: khwReviewOverdue(week, now) ? 'đã quá 12h thứ Hai' : '' },
    { label: 'Chưa nộp tuần / bị trả', value: count(function(r) { return r.state === 'late' || r.state === 'returned' || r.state === 'none'; }), hint: '' },
    { label: 'Ngày nợ giải trình', value: rows.reduce(function(a, r) { return a + r.s.needs.length; }, 0), hint: '' },
    { label: 'Việc quá hạn', value: rows.reduce(function(a, r) { return a + r.late.length; }, 0), hint: '' },
  ];

  return (
    <div className="p-3 md:p-6 max-w-5xl mx-auto space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-gray-100">Bảng đội · {khnShortDate(today)}</h1>
        <p className="text-sm text-gray-500 mt-1">Tuần {khwLabel(week)}. Bấm vào shop để xem kế hoạch tuần và duyệt.</p>
      </div>
      {(notes.error || store.error) && <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 text-red-300 text-sm px-4 py-3">Không tải được dữ liệu: {notes.error || store.error}. <button className="underline font-semibold" onClick={function() { notes.reload(); store.reload(); }}>Thử lại</button></div>}
      {!ready ? <p className="text-sm text-gray-500">Đang tải...</p> : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            {cards.map(function(c) {
              return <div key={c.label} className="bg-slate-900 border border-slate-700/50 rounded-xl p-3"><p className="text-xs text-gray-500">{c.label}</p><p className={'text-xl font-bold ' + (c.value ? 'text-red-400' : 'text-emerald-400')}>{c.value}</p>{c.hint && c.value > 0 && <p className="text-xs text-amber-400">{c.hint}</p>}</div>;
            })}
          </div>
          <label className="flex items-center gap-2 text-sm text-gray-400"><input type="checkbox" checked={onlyAttention} onChange={function(e) { setOnlyAttention(e.target.checked); }} />Chỉ hiện shop cần xử lý ({count(function(r) { return r.score > 0; })}/{rows.length})</label>
          {!shown.length && <p className="text-sm text-emerald-400">Không có shop nào cần xử lý.</p>}
          <ul className="space-y-2">
            {shown.map(function(r) {
              const expanded = open === r.shop.id;
              const label = KHW_STATE_LABEL[r.state];
              return (
                <Fragment key={r.shop.id}>
                  <li>
                    <button aria-expanded={expanded} onClick={function() { setOpen(expanded ? '' : r.shop.id); }}
                      className={'w-full text-left bg-slate-900 border rounded-xl p-3 grid gap-2 md:grid-cols-[1.4fr_1fr_1fr_1fr] hover:bg-slate-800 ' + (expanded ? 'border-blue-500' : 'border-slate-700/50')}>
                      <span className="min-w-0"><span className="block text-sm font-semibold text-gray-100">{r.shop.name} <span className="text-xs text-gray-500">{r.shop.channel}</span></span>
                        <span className={'block text-xs ' + (r.owners ? 'text-gray-500' : 'text-red-400')}>{r.owners || 'Chưa có người giữ'}</span></span>
                      <span className="text-xs text-gray-500">Tháng so kế hoạch
                        <span className={'block text-sm font-semibold ' + (r.pace === null ? 'text-gray-400' : r.pace < KHN_THRESHOLD ? 'text-red-400' : r.pace < 1 ? 'text-amber-400' : 'text-emerald-400')}>{r.pace === null ? '—' : Math.floor(r.pace * 100) + '%'}</span>
                        <span className={r.noReport ? 'text-amber-400' : ''}>Hôm qua: {r.s.yesterday.actual === null ? 'chưa nộp' : khnMoney(r.s.yesterday.actual)}</span></span>
                      <span className="text-xs text-gray-500">Kế hoạch tuần
                        <span className={'block text-sm font-semibold ' + label.cls}>{label.text}</span>{r.plan?.late ? 'nộp trễ' : ''}</span>
                      <span className="text-xs text-gray-500">Còn nợ
                        <span className={'block text-sm ' + (r.s.needs.length ? 'text-red-400' : 'text-gray-400')}>{r.s.needs.length} ngày giải trình</span>
                        <span className={r.late.length ? 'text-red-400' : ''}>{r.late.length} việc quá hạn</span></span>
                    </button>
                  </li>
                  {expanded && (
                    <li className="space-y-2 md:pl-6">
                      {(r.s.needs.length > 0 || r.late.length > 0) && (
                        <div className="text-xs text-gray-400 bg-slate-900 border border-slate-700/50 rounded-xl p-3 space-y-1">
                          {r.s.needs.length > 0 && <p>Chưa giải trình: {r.s.needs.map(function(n) { return khnShortDate(n.date); }).join(', ')}</p>}
                          {r.late.map(function(t, i) { return <p key={i}>Quá hạn {khnShortDate(t.due)}: {t.title}</p>; })}
                        </div>
                      )}
                      <KhwWeek shop={r.shop} weekStart={week} store={store} />
                    </li>
                  )}
                </Fragment>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
