'use client';

import { useEffect, useState } from 'react';
import { useAppState } from '@/lib/store';
import { dbGetKhTiktok } from '@/lib/db';
import { khBookingRef, khNewPlan, type KhPlan } from '@/lib/ke-hoach-tiktok';
import { khkActual, khkElapsed, khkMonthEnd, khkPace, khkTargets, type KhkPace } from '@/lib/ke-hoach-koc';
import { khnShortDate, khnToday } from '@/lib/ke-hoach-ngay';
import { useBooking, useCategoryOf } from './useBooking';
import Editor from './Editor';

const card = 'bg-slate-900 border border-slate-700/50 rounded-xl p-4';
const PACE: Record<KhkPace, { text: string; cls: string }> = {
  chua: { text: 'chưa đến hạn', cls: 'text-gray-500' }, dat: { text: 'đúng tiến độ', cls: 'text-emerald-400' },
  sat: { text: 'chậm nhẹ', cls: 'text-amber-400' }, cham: { text: 'CHẬM', cls: 'text-red-400' },
};

// actual = null: chưa đọc được số booking, không được coi là 0
function Meter({ label, actual, target, elapsed }: { label: string; actual: number | null; target: number; elapsed: number }) {
  if (actual === null) return <div><p className="text-xs text-gray-500">{label}</p><p className="text-lg font-bold text-gray-100">—<span className="text-sm font-normal text-gray-500"> / {target}</span></p></div>;
  const p = PACE[khkPace(actual, target, elapsed)];
  return (
    <div>
      <p className="text-xs text-gray-500">{label}</p>
      <p className="text-lg font-bold text-gray-100">{actual}<span className="text-sm font-normal text-gray-500"> / {target}</span></p>
      {target > 0 && <p className={'text-xs ' + p.cls}>{p.text}{elapsed > 0 && elapsed < 1 ? ' (đến nay cần ' + Math.floor(target * elapsed) + ')' : ''}</p>}
    </div>
  );
}

export default function KocPlanPage() {
  const { currentUser } = useAppState();
  const today = khnToday();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [loaded, setLoaded] = useState<{ month: string; plan: KhPlan | null; error: string } | null>(null);
  const [tab, setTab] = useState<'progress' | 'edit'>('progress');
  const [dirty, setDirty] = useState(false);
  const [retry, setRetry] = useState(0);
  const booking = useBooking();
  const catOf = useCategoryOf();

  useEffect(function() {
    let alive = true;
    dbGetKhTiktok(month).then(function(p) { if (alive) setLoaded({ month: month, plan: p, error: '' }); })
      .catch(function(e) { if (alive) setLoaded({ month: month, plan: null, error: e instanceof Error ? e.message : String(e) }); });
    return function() { alive = false; };
  }, [month, retry]);

  if (!currentUser) return null;
  const isAdmin = currentUser.role === 'admin';
  const ready = loaded && loaded.month === month ? loaded : null;
  const plan = ready?.plan || null;
  const from = month + '-01', to = khkMonthEnd(month);
  const elapsed = khkElapsed(month, today);
  const actual = booking.snap ? khkActual(booking.snap, from, to) : {};
  const byProduct = booking.snap ? khBookingRef(booking.snap, from, to, catOf).byCat : {};
  const targets = plan ? khkTargets(plan) : {};
  const mine = currentUser.name.trim().toLowerCase();
  const people = (plan?.staff || []).slice().sort(function(a, b) { return Number(b.trim().toLowerCase() === mine) - Number(a.trim().toLowerCase() === mine); });
  const total = (plan?.products || []).reduce(function(s, p) { return { koc: s.koc + p.koc, video: s.video + p.video }; }, { koc: 0, video: 0 });
  const done = people.reduce(function(s, n) { const a = actual[n]; return a ? { koc: s.koc + a.booked, video: s.video + a.video } : s; }, { koc: 0, video: 0 });

  const leave = function(fn: () => void) { if (!dirty || window.confirm('Kế hoạch KOC đang sửa chưa lưu. Bỏ thay đổi?')) { setDirty(false); fn(); } };

  return (
    <div className="p-3 md:p-6 max-w-5xl mx-auto space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-100">Kế hoạch KOC {Number(month.slice(5, 7))}/{month.slice(0, 4)}</h1>
          <p className="text-sm text-gray-500 mt-1">Số thực đạt lấy từ Báo cáo booking{booking.at ? ', cập nhật ' + new Date(booking.at).toLocaleString('vi-VN') : ''}.</p>
        </div>
        <input aria-label="Tháng" type="month" className="px-3 py-2 border border-slate-600 rounded-lg text-sm bg-slate-800 text-gray-100" value={month} onChange={function(e) { const v = e.target.value; if (v) leave(function() { setMonth(v); }); }} />
      </div>

      {isAdmin && (
        <div className="flex gap-2" role="group" aria-label="Chế độ">
          {([['progress', 'Tiến độ'], ['edit', 'Lập và giao việc']] as const).map(function(t) {
            return <button key={t[0]} aria-pressed={tab === t[0]} onClick={function() { if (tab !== t[0]) leave(function() { setTab(t[0]); }); }} className={'px-4 py-2 rounded-lg text-sm border ' + (tab === t[0] ? 'bg-blue-600 border-blue-600 text-white font-semibold' : 'border-slate-600 text-gray-300 hover:bg-slate-800')}>{t[1]}</button>;
          })}
        </div>
      )}

      {booking.state === 'error' && <p className="text-sm text-amber-400" role="alert">Chưa đọc được số liệu booking nên chưa có số thực đạt. Mở trang Báo cáo booking để đồng bộ lại.</p>}
      {booking.state === 'saved' && <p className="text-xs text-gray-500">Đang dùng bản lưu sẵn, chưa ghép được số mới nhất từ Lark.</p>}
      {!ready && <p className="text-sm text-gray-500">Đang tải...</p>}
      {ready?.error && <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 text-red-300 text-sm px-4 py-3">Không tải được kế hoạch: {ready.error}. <button className="underline font-semibold" onClick={function() { setLoaded(null); setRetry(retry + 1); }}>Thử lại</button></div>}

      {ready && !ready.error && isAdmin && tab === 'edit' && (
        <Editor key={month} month={month} initial={plan || khNewPlan(month)} snap={booking.snap} catOf={catOf} onDirty={setDirty}
          onSaved={function(p) { setLoaded({ month: month, plan: p, error: '' }); }} />
      )}

      {ready && !ready.error && (!isAdmin || tab === 'progress') && (
        !plan || !plan.products.length || !plan.staff.length ? (
          <div className={card + ' text-sm text-gray-400'}>Chưa có kế hoạch KOC tháng này.{isAdmin ? ' Chọn "Lập và giao việc" để tạo.' : ' Nhờ admin lập và giao việc.'}</div>
        ) : (
          <>
            <div className={card + ' grid grid-cols-2 gap-3'}>
              <Meter label="Cả đội: KOC đã chốt" actual={booking.snap ? done.koc : null} target={total.koc} elapsed={elapsed} />
              <Meter label="Cả đội: video đã lên" actual={booking.snap ? done.video : null} target={total.video} elapsed={elapsed} />
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {people.map(function(n) {
                const t = targets[n], a = actual[n] || { booked: 0, sent: 0, video: 0 };
                const me = n.trim().toLowerCase() === mine;
                return (
                  <article key={n} className={card + ' space-y-2 ' + (me ? '!border-blue-500' : '')}>
                    <h3 className="font-semibold text-gray-100">{n}{me && <span className="text-xs text-blue-400"> · bạn</span>}</h3>
                    <div className="grid grid-cols-2 gap-2">
                      <Meter label="KOC đã chốt" actual={booking.snap ? a.booked : null} target={t.koc} elapsed={elapsed} />
                      <Meter label="Video đã lên" actual={booking.snap ? a.video : null} target={t.video} elapsed={elapsed} />
                    </div>
                    <p className="text-xs text-gray-500">Đã gửi mẫu: {booking.snap ? a.sent : '—'}{t.byProduct.length ? ' · Được giao: ' + t.byProduct.map(function(p) { return p.name + ' ' + p.koc; }).join(', ') : ''}</p>
                    {booking.snap && !booking.snap.staff.includes(n) && <p className="text-xs text-amber-400">Tên này chưa thấy trong báo cáo booking.</p>}
                  </article>
                );
              })}
            </div>
            <section className={card}>
              <h2 className="text-sm font-semibold text-gray-100 mb-2">Theo sản phẩm (cả đội)</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="text-xs text-gray-500 border-b border-slate-700/50"><th className="text-left py-2">Sản phẩm</th><th className="text-right py-2 px-2">KOC chốt / cần</th><th className="text-right py-2">Video lên / cần</th></tr></thead>
                  <tbody>
                    {plan.products.map(function(p) {
                      const a = byProduct[p.name];
                      const cls = function(v: number, t: number) { return booking.snap ? PACE[khkPace(v, t, elapsed)].cls : 'text-gray-400'; };
                      return (
                        <tr key={p.name} className="border-b border-slate-800">
                          <td className="py-2 text-gray-100">{p.name}</td>
                          <td className={'py-2 px-2 text-right ' + cls(a?.confirmed || 0, p.koc)}>{booking.snap ? a?.confirmed || 0 : '—'} / {p.koc}</td>
                          <td className={'py-2 text-right ' + cls(a?.video || 0, p.video)}>{booking.snap ? a?.video || 0 : '—'} / {p.video}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-gray-500 mt-2">Số theo sản phẩm tính mọi người booking, gồm cả người không nằm trong kế hoạch. Tiến độ tính theo ngày làm việc đến hết hôm qua ({khnShortDate(today)} chưa tính).</p>
            </section>
          </>
        )
      )}
    </div>
  );
}
