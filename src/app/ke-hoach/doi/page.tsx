'use client';

import { Fragment, useState } from 'react';
import { useAppState } from '@/lib/store';
import { KHN_THRESHOLD, khnMoney, khnShopStatus, khnShortDate, khnToday } from '@/lib/ke-hoach-ngay';
import { khwFind, khwLabel, khwMonday, khwOpenTasks, khwReviewOverdue, khwState } from '@/lib/ke-hoach-tuan';
import { KHN_FROM, useKhnNotes } from '@/components/KhnExplain';
import { khfFind } from '@/lib/ke-hoach-nhac';
import KhwWeek, { KHW_FROM, KHW_STATE_LABEL, useKhwPlans } from '@/components/KhwWeek';
import { useFocus } from '../Focus';
import { Bar, CellLabel, Chip, Segmented, Stat, card, toneOf, type Tone } from '../ui';

const COLS = 'lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1.4fr)_minmax(0,0.9fr)_minmax(0,1fr)_minmax(0,1fr)]';
const WEEK_TONE: Record<string, Tone> = { none: 'warn', late: 'bad', submitted: 'info', returned: 'bad', approved: 'good' };

// Bảng đội: một dòng mỗi shop để quản lý thấy ngay chỗ nào cần xử lý. Chỉ admin.
export default function TeamBoardPage() {
  const { currentUser, shops, users, reports, monthlyPlans, monthlyKPIs } = useAppState();
  const isAdmin = currentUser?.role === 'admin';
  const notes = useKhnNotes(isAdmin);
  const store = useKhwPlans(isAdmin);
  const [onlyAttention, setOnlyAttention] = useState(true);
  const [open, setOpen] = useState('');
  const focus = useFocus(isAdmin);
  if (!isAdmin) return <div className="p-6 text-red-400">Chỉ admin được xem bảng đội.</div>;

  const today = khnToday();
  const week = khwMonday(today);
  const now = new Date();
  const ready = !!notes.notes && !!store.plans;
  const staff = users.filter(function(u) { return u.role === 'employee' && shops.some(function(s) { return s.assignedTo.includes(u.id); }); });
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
    <div className="p-3 md:p-6 max-w-6xl mx-auto space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-bold text-white">Bảng đội · {khnShortDate(today)}</h1>
        <p className="text-sm text-slate-400">Tuần {khwLabel(week)}</p>
      </div>
      {(notes.error || store.error) && <div role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 text-red-200 text-sm px-4 py-3">Không tải được dữ liệu: {notes.error || store.error}. <button className="underline font-semibold" onClick={function() { notes.reload(); store.reload(); }}>Thử lại</button></div>}
      {!ready ? <p className="text-sm text-slate-400">Đang tải...</p> : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {cards.map(function(c) {
              return <Stat key={c.label} label={c.label} value={c.value} tone={c.value ? 'bad' : 'good'} hint={c.hint && c.value > 0 ? c.hint : undefined} />;
            })}
          </div>
          {focus.list && (
            <details className={card}>
              <summary className="cursor-pointer select-none px-4 py-3 text-sm text-slate-300"><span className="font-bold text-white">Việc quan trọng hôm nay</span> · {staff.filter(function(u) { return khfFind(focus.list || [], u.id, today); }).length}/{staff.length} người đã chọn, {staff.filter(function(u) { return khfFind(focus.list || [], u.id, today)?.doneAt; }).length} đã xong</summary>
              <ul className="divide-y divide-slate-800 border-t border-slate-800">
                {staff.map(function(u) {
                  const f = khfFind(focus.list || [], u.id, today);
                  return <li key={u.id} className="px-4 py-2 flex items-center gap-3 text-sm"><span className="w-28 shrink-0 font-semibold text-white">{u.name}</span><span className="flex-1 min-w-0 text-slate-300 break-words">{f ? f.text : '—'}</span><Chip tone={f?.doneAt ? 'good' : f ? 'info' : 'warn'}>{f?.doneAt ? 'Đã xong' : f ? 'Đang làm' : 'Chưa chọn'}</Chip></li>;
                })}
              </ul>
            </details>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Segmented label="Lọc shop" value={onlyAttention ? 'attention' : 'all'} onChange={function(v) { setOnlyAttention(v === 'attention'); }}
              options={[{ id: 'attention', text: 'Cần xử lý (' + count(function(r) { return r.score > 0; }) + ')' }, { id: 'all', text: 'Tất cả (' + rows.length + ')' }]} />
            <p className="text-sm text-slate-400">Bấm vào shop để xem kế hoạch tuần và duyệt</p>
          </div>
          {!shown.length && <p className="text-sm text-emerald-300">Không có shop nào cần xử lý.</p>}
          {shown.length > 0 && (
            <section className={card + ' overflow-hidden'}>
              <div className={'hidden lg:grid gap-3 px-4 py-2 text-xs font-semibold text-slate-400 bg-slate-800/60 ' + COLS}>
                <span>Shop</span><span>Tiến độ tháng</span><span className="text-right">Hôm qua</span><span>Kế hoạch tuần</span><span>Còn nợ</span>
              </div>
              <ul className="divide-y divide-slate-800">
                {shown.map(function(r) {
                  const expanded = open === r.shop.id;
                  return (
                    <Fragment key={r.shop.id}>
                      <li>
                        <button aria-expanded={expanded} onClick={function() { setOpen(expanded ? '' : r.shop.id); }}
                          className={'w-full text-left grid grid-cols-2 gap-3 px-4 py-3 items-center hover:bg-slate-800/50 ' + (expanded ? 'bg-slate-800/60 ' : '') + COLS}>
                          <span className="col-span-2 lg:col-span-1 min-w-0 block">
                            <span className="block text-[15px] font-semibold text-white truncate">{expanded ? '▾' : '▸'} {r.shop.name} <span className="text-xs font-normal text-slate-500">{r.shop.channel}</span></span>
                            <span className={'block text-xs truncate ' + (r.owners ? 'text-slate-400' : 'text-red-400')}>{r.owners || 'Chưa có người giữ'}</span>
                          </span>
                          <span className="block min-w-0"><CellLabel>Tiến độ tháng</CellLabel>
                            <span className="flex items-center gap-2"><span className="flex-1 block"><Bar ratio={r.pace} tone={toneOf(r.pace)} label={r.pace === null ? 'Chưa có tiến độ' : 'Đạt ' + Math.floor(r.pace * 100) + '%'} /></span><span className="text-sm font-bold text-white w-11 text-right">{r.pace === null ? '—' : Math.floor(r.pace * 100) + '%'}</span></span>
                          </span>
                          <span className="block lg:text-right"><CellLabel>Hôm qua</CellLabel>{r.s.yesterday.actual === null ? <Chip tone="warn">Chưa nộp</Chip> : <span className="text-sm text-slate-100">{khnMoney(r.s.yesterday.actual)}</span>}</span>
                          <span className="block"><CellLabel>Kế hoạch tuần</CellLabel><Chip tone={WEEK_TONE[r.state]}>{KHW_STATE_LABEL[r.state].text}</Chip>{r.plan?.late && <span className="block text-xs text-slate-500 mt-1">nộp trễ</span>}</span>
                          <span className="flex flex-wrap gap-1"><span className="w-full"><CellLabel>Còn nợ</CellLabel></span>
                            {r.s.needs.length > 0 && <Chip tone="bad">{r.s.needs.length} giải trình</Chip>}
                            {r.late.length > 0 && <Chip tone="bad">{r.late.length} việc trễ</Chip>}
                            {!r.s.needs.length && !r.late.length && <Chip tone="good">Không</Chip>}
                          </span>
                        </button>
                      </li>
                      {expanded && (
                        <li className="space-y-2 p-4 bg-slate-950/50">
                          {(r.s.needs.length > 0 || r.late.length > 0) && (
                            <div className="text-sm text-slate-300 border border-slate-800 rounded-xl p-3 space-y-1">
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
            </section>
          )}
        </>
      )}
    </div>
  );
}
