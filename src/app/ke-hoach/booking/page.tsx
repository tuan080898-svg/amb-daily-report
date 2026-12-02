'use client';

import { useEffect, useState } from 'react';
import { useAppState } from '@/lib/store';
import { dbGetKhBooking } from '@/lib/db';
import { bkNewPlan, bkSame, bkStats, bkTeam, type BkPlan } from '@/lib/ke-hoach-booking';
import { khkActual, khkElapsed, khkMonthEnd } from '@/lib/ke-hoach-koc';
import { khnMoney, khnToday } from '@/lib/ke-hoach-ngay';
import { useBooking } from '../koc/useBooking';
import { card, Chip, input, Segmented, Stat } from '../ui';
import Editor from './Editor';
import PersonCard from './PersonCard';

export default function BookingGoalPage() {
  const { currentUser } = useAppState();
  const today = khnToday();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [loaded, setLoaded] = useState<{ month: string; plan: BkPlan | null; error: string } | null>(null);
  const [tab, setTab] = useState<'track' | 'edit'>('track');
  const [dirty, setDirty] = useState(false);
  const [retry, setRetry] = useState(0);
  const booking = useBooking();

  useEffect(function() {
    let alive = true;
    dbGetKhBooking(month).then(function(p) { if (alive) setLoaded({ month: month, plan: p, error: '' }); })
      .catch(function(e) { if (alive) setLoaded({ month: month, plan: null, error: e instanceof Error ? e.message : String(e) }); });
    return function() { alive = false; };
  }, [month, retry]);

  if (!currentUser) return null;
  const isAdmin = currentUser.role === 'admin';
  const ready = loaded && loaded.month === month ? loaded : null;
  const plan = ready?.plan || null;
  const actual = booking.snap ? khkActual(booking.snap, month + '-01', khkMonthEnd(month)) : null;
  const autoOf = function(name: string) {
    if (!actual) return null;
    const key = Object.keys(actual).find(function(k) { return bkSame(k, name); });
    return key ? actual[key] : { booked: 0, sent: 0, video: 0 };
  };
  const team = plan ? bkTeam(plan) : null;
  const elapsed = khkElapsed(month, today);
  const people = plan ? plan.people.slice().sort(function(a, b) { return Number(bkSame(b.name, currentUser.name)) - Number(bkSame(a.name, currentUser.name)); }) : [];
  const behindPeople = plan ? plan.people.filter(function(p) { return bkStats(p, plan, today, autoOf(p.name)).behind > 0; }).length : 0;
  const leave = function(fn: () => void) { if (!dirty || window.confirm('Đang sửa chưa lưu. Bỏ thay đổi?')) { setDirty(false); fn(); } };
  const monthLabel = Number(month.slice(5, 7)) + '/' + month.slice(0, 4);

  return (
    <div className="p-3 md:p-6 max-w-6xl mx-auto space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Mục tiêu booking {monthLabel}</h1>
          <p className="text-sm text-slate-400 mt-1">KOC, video, mẫu tự lấy từ Báo cáo booking{booking.at ? ' (cập nhật ' + new Date(booking.at).toLocaleString('vi-VN') + ')' : ''}. Doanh số, chi phí và đầu việc do từng người báo mỗi ngày.</p>
        </div>
        <input aria-label="Tháng" type="month" className={input} value={month} onChange={function(e) { const v = e.target.value; if (v) leave(function() { setMonth(v); }); }} />
      </div>

      {isAdmin && <Segmented label="Chế độ" value={tab} options={[{ id: 'track', text: 'Theo dõi' }, { id: 'edit', text: 'Lập mục tiêu và đầu việc' }]} onChange={function(v) { if (v !== tab) leave(function() { setTab(v); }); }} />}

      {booking.state === 'error' && <p className="text-sm text-amber-300" role="alert">Chưa đọc được số liệu booking nên chưa có số KOC, video, mẫu. Mở trang Báo cáo booking để đồng bộ lại.</p>}
      {!ready && <p className="text-sm text-slate-400">Đang tải...</p>}
      {ready?.error && <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 text-red-300 text-sm px-4 py-3">Không tải được: {ready.error}. <button className="underline font-semibold" onClick={function() { setLoaded(null); setRetry(retry + 1); }}>Thử lại</button></div>}

      {ready && !ready.error && isAdmin && tab === 'edit' && (
        <Editor key={month} initial={plan || bkNewPlan(month)} staff={booking.snap ? booking.snap.staff.filter(Boolean) : []} onDirty={setDirty}
          onSaved={function(p) { setLoaded({ month: month, plan: p, error: '' }); }} />
      )}

      {ready && !ready.error && (!isAdmin || tab === 'track') && (
        !plan || !plan.people.length ? (
          <div className={card + ' p-4 text-sm text-slate-300'}>Chưa có mục tiêu booking tháng này.{isAdmin ? ' Chọn mục Lập mục tiêu và đầu việc để tạo, hoặc nạp nhanh kế hoạch tháng 12.' : ' Nhờ admin lập mục tiêu.'}</div>
        ) : (
          <>
            {isAdmin && team && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <Stat label="Mục tiêu công ty giao" value={khnMoney(plan.companyTarget)} />
                <Stat label="Đội đã đặt" value={khnMoney(team.set)} tone={team.gap > 0 ? 'bad' : 'good'} hint={team.gap > 0 ? 'Còn thiếu ' + khnMoney(team.gap) : 'Đã đủ mục tiêu công ty'} />
                <Stat label="Doanh số đã báo" value={khnMoney(team.done)} hint={plan.companyTarget > 0 ? (team.done / plan.companyTarget * 100).toFixed(1) + '% mục tiêu công ty · tháng đã qua ' + Math.round(elapsed * 100) + '%' : undefined} />
                <Stat label="Người đang chậm" value={behindPeople + ' / ' + plan.people.length} tone={behindPeople ? 'bad' : 'good'} hint="Chậm doanh số, KOC, video, mẫu hoặc quá hạn việc" />
              </div>
            )}
            {isAdmin && team && team.gap > 0 && <p className="text-sm text-amber-300">Tổng mục tiêu các bạn đặt chưa đạt mục tiêu công ty. Vào mục Lập mục tiêu và đầu việc để nâng mục tiêu.</p>}
            <div className="space-y-3">
              {people.map(function(p) {
                const mine = bkSame(p.name, currentUser.name);
                return <PersonCard key={p.name} person={p} plan={plan} today={today} auto={autoOf(p.name)} mine={mine} canEdit={isAdmin || mine}
                  onPlan={function(np) { setLoaded({ month: month, plan: np, error: '' }); }} />;
              })}
            </div>
            <p className="text-xs text-slate-500">Tiến độ tính theo ngày làm việc đến hết hôm qua (bỏ Chủ nhật). Doanh số là số người booking tự báo, chưa đối chiếu với báo cáo bán hàng. {isAdmin ? <Chip tone="muted">Admin sửa được mọi người</Chip> : 'Bạn chỉ sửa được phần của chính mình.'}</p>
          </>
        )
      )}
    </div>
  );
}
