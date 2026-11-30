'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useAppState } from '@/lib/store';
import { dbKhnRemind, dbKhwAction, dbSaveKhnNotes, dbSetKhnDone } from '@/lib/db';
import { KHN_THRESHOLD, khnAddDays, khnCheck, khnIsShort, khnMoney, khnReasonLabel, khnShopStatus, khnShortDate, khnToday, type KhnData, type KhnNeed, type KhnShopStatus } from '@/lib/ke-hoach-ngay';
import { KHN_CHANGED, KHN_FROM, KhnForm, khnEmptyDraft, khnKey, khnToNote, useKhnNotes, type KhnDraft } from '@/components/KhnExplain';
import { KHW_CHANGED, KHW_FROM, useKhwPlans } from '@/components/KhwWeek';
import { khwFind, khwLabel, khwMonday, khwOpenTasks, khwState } from '@/lib/ke-hoach-tuan';

const card = 'bg-slate-900 border border-slate-700/50 rounded-xl';
const errText = function(e: unknown) { return e instanceof Error ? e.message : String(e); };

export default function TodayPlanPage() {
  const { currentUser, shops, reports, monthlyPlans, monthlyKPIs, users, weeklyActions, updateWeeklyAction, getUserShops } = useAppState();
  const { notes, setNotes, error, reload } = useKhnNotes(!!currentUser);
  const [drafts, setDrafts] = useState<Record<string, KhnDraft>>({});
  const [busy, setBusy] = useState('');
  const [failed, setFailed] = useState('');
  const [preview, setPreview] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const today = khnToday();
  const week = khwMonday(today);
  const weekStore = useKhwPlans(!!currentUser);

  const myShops = useMemo(function() { return currentUser ? getUserShops(currentUser.id) : []; }, [currentUser, getUserShops]);
  const data: KhnData = useMemo(function() { return { shops: shops, reports: reports, plans: monthlyPlans, kpis: monthlyKPIs }; }, [shops, reports, monthlyPlans, monthlyKPIs]);
  // Shop cần chú ý lên trước: nợ giải trình, rồi chậm tiến độ nhất
  const pace = function(x: KhnShopStatus) { return x.planToDate > 0 ? x.monthActual / x.planToDate : 1; };
  const stats = myShops.map(function(s) { return khnShopStatus(s, data, notes || [], today, KHN_FROM); })
    .sort(function(a, b) { return b.needs.length - a.needs.length || pace(a) - pace(b); });

  if (!currentUser) return null;
  const isAdmin = currentUser.role === 'admin';
  const noPlan = shops.filter(function(s) { return !monthlyPlans.some(function(p) { return p.shopId === s.id && p.month === today.slice(0, 7); }); }).length;
  const shopName = function(id: string) { const s = shops.find(function(x) { return x.id === id; }); return s ? s.name + ' (' + s.channel + ')' : id; };
  const owners = function(ids: string[]) { return ids.map(function(id) { return users.find(function(u) { return u.id === id; })?.name; }).filter(Boolean).join(', ') || 'chưa có người giữ'; };

  const needs: KhnNeed[] = notes ? stats.reduce(function(a, s) { return a.concat(s.needs); }, [] as KhnNeed[]) : [];
  const draftOf = function(n: KhnNeed) { return drafts[khnKey(n)] || khnEmptyDraft(today); };
  const ready = needs.filter(function(n) { return !khnCheck(draftOf(n), today); });
  const mineIds = myShops.map(function(s) { return s.id; });
  const openNotes = (notes || []).filter(function(n) { return !n.doneAt && mineIds.includes(n.shopId); }).sort(function(a, b) { return a.due.localeCompare(b.due); });
  const doneToday = (notes || []).filter(function(n) { return n.doneAt && khnToday(new Date(n.doneAt)) === today && mineIds.includes(n.shopId); });
  const tasks = weeklyActions.filter(function(a) { return a.status !== 'done' && a.deadline && a.deadline <= today && a.deadline >= today.slice(0, 8) + '01' && mineIds.includes(a.shopId); });

  // Việc đã đăng ký trong kế hoạch tuần: của tuần này và việc cũ chưa xong
  const dueWeek = khwOpenTasks(weekStore.plans || []).filter(function(t) { return t.task.due <= khnAddDays(week, 6) && mineIds.includes(t.shopId); });
  const toSubmit = !isAdmin && weekStore.plans && week >= KHW_FROM
    ? myShops.filter(function(s) { const st = khwState(khwFind(weekStore.plans || [], s.id, week), week, new Date()); return st === 'none' || st === 'late' || st === 'returned'; }) : [];
  const doneWeek = function(shopId: string, weekStart: string, taskId: string) {
    run(taskId, async function() {
      weekStore.setPlans(await dbKhwAction({ type: 'task', shopId: shopId, weekStart: weekStart, taskId: taskId, done: true }, { id: currentUser.id, name: currentUser.name, admin: isAdmin }));
      window.dispatchEvent(new Event(KHW_CHANGED));
    });
  };

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label); setFailed('');
    try { await fn(); } catch (e) { setFailed(errText(e)); } finally { setBusy(''); }
  }
  const submit = function() {
    run('save', async function() {
      const saved = await dbSaveKhnNotes(ready.map(function(n) { return khnToNote(n, draftOf(n), currentUser); }));
      setNotes(saved);
      window.dispatchEvent(new Event(KHN_CHANGED));
    });
  };
  const toggle = function(shopId: string, date: string, done: boolean) {
    run(shopId + date, async function() { setNotes(await dbSetKhnDone(shopId, date, done)); window.dispatchEvent(new Event(KHN_CHANGED)); });
  };

  const totalToday = stats.reduce(function(a, s) { return a + s.todayTarget; }, 0);
  const totalActual = stats.reduce(function(a, s) { return a + s.monthActual; }, 0);
  const totalPlan = stats.reduce(function(a, s) { return a + s.planToDate; }, 0);

  return (
    <div className="p-3 md:p-6 max-w-5xl mx-auto space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-gray-100">Hôm nay · {khnShortDate(today)}</h1>
        <p className="text-sm text-gray-500 mt-1">{isAdmin ? 'Toàn bộ shop' : 'Các shop bạn giữ'}. Ngày đạt dưới {KHN_THRESHOLD * 100}% chỉ tiêu phải giải trình.</p>
      </div>

      {error && <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 text-red-300 text-sm px-4 py-3">Không tải được giải trình: {error}. <button className="underline font-semibold" onClick={reload}>Thử lại</button></div>}
      {isAdmin && noPlan > 0 && <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-200 text-sm px-4 py-3">{noPlan} shop chưa có kế hoạch tháng {Number(today.slice(5, 7))}, đang tính tạm theo KPI. <Link href="/ke-hoach/thang" className="underline font-semibold">Lập kế hoạch</Link></div>}
      {failed && <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 text-red-300 text-sm px-4 py-3">{failed}</div>}
      {!myShops.length && <div className={card + ' p-5 text-sm text-gray-400'}>Bạn chưa được giao shop nào. Nhờ admin gán shop ở trang Quản trị &gt; Shop.</div>}

      {myShops.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          <div className={card + ' p-3'}><p className="text-xs text-gray-500">Cần bán hôm nay</p><p className="text-lg md:text-xl font-bold text-gray-100">{khnMoney(totalToday)}</p></div>
          <div className={card + ' p-3'}><p className="text-xs text-gray-500">Từ đầu tháng so kế hoạch</p><p className={'text-lg md:text-xl font-bold ' + (totalPlan && totalActual < totalPlan * KHN_THRESHOLD ? 'text-red-400' : 'text-emerald-400')}>{totalPlan > 0 ? Math.floor(totalActual / totalPlan * 100) + '%' : '—'}</p></div>
          <div className={card + ' p-3'}><p className="text-xs text-gray-500">Việc cần làm</p><p className={'text-lg md:text-xl font-bold ' + (needs.length ? 'text-red-400' : 'text-gray-100')}>{notes ? needs.length + openNotes.length + tasks.length + dueWeek.length + toSubmit.length : '…'}</p></div>
        </div>
      )}

      {weekStore.error && <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 text-red-300 text-sm px-4 py-3">Không tải được kế hoạch tuần: {weekStore.error}. <button className="underline font-semibold" onClick={weekStore.reload}>Thử lại</button></div>}
      {toSubmit.length > 0 && <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-200 text-sm px-4 py-3">Cần nộp kế hoạch tuần {khwLabel(week)}: {toSubmit.map(function(s) { return s.name; }).join(', ')}. <Link href="/ke-hoach/tuan" className="underline font-semibold">Nộp ngay</Link></div>}

      {isAdmin && needs.length > 0 && (
        <section className={card + ' p-4'}>
          <h2 className="text-base font-semibold text-red-400 mb-2">Còn nợ giải trình ({needs.length} ngày)</h2>
          <ul className="divide-y divide-slate-700/50">
            {stats.filter(function(s) { return s.needs.length > 0; }).map(function(s) {
              return (
                <li key={s.shop.id} className="py-2 text-sm">
                  <span className="text-gray-100 font-medium">{shopName(s.shop.id)}</span> <span className="text-gray-400">· {owners(s.shop.assignedTo)}</span>
                  <p className="text-xs text-gray-500">Ngày {s.needs.map(function(n) { return khnShortDate(n.date); }).join(', ')}</p>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {!isAdmin && needs.length > 0 && (
        <section className={card + ' p-4 space-y-3'}>
          <h2 className="text-base font-semibold text-red-400">1. Giải trình ngày hụt số ({needs.length})</h2>
          {needs.slice(0, showAll ? needs.length : 3).map(function(n) {
            return <KhnForm key={khnKey(n)} need={n} shopName={shopName(n.shopId)} today={today} draft={draftOf(n)}
              onChange={function(d) { setDrafts(function(old) { return Object.assign({}, old, { [khnKey(n)]: d }); }); }} />;
          })}
          <div className="flex flex-wrap items-center gap-3">
            <button onClick={submit} disabled={!ready.length || !!busy} className="px-5 py-2.5 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed">
              {busy === 'save' ? 'Đang lưu...' : 'Nộp ' + ready.length + ' giải trình đã đủ'}
            </button>
            {needs.length > 3 && <button onClick={function() { setShowAll(!showAll); }} className="text-sm text-blue-400 underline">{showAll ? 'Thu gọn' : 'Xem thêm ' + (needs.length - 3) + ' ngày'}</button>}
          </div>
        </section>
      )}

      {(openNotes.length > 0 || tasks.length > 0 || doneToday.length > 0 || dueWeek.length > 0) && (
        <section className={card + ' p-4'}>
          <h2 className="text-base font-semibold text-gray-100 mb-2">{!isAdmin && needs.length ? '2. ' : ''}Việc đang làm</h2>
          <ul className="divide-y divide-slate-700/50">
            {openNotes.concat(doneToday).map(function(n) {
              const late = !n.doneAt && n.due < today;
              return (
                <li key={khnKey(n)} className="py-2 flex items-start gap-3">
                  <button disabled={!!busy} onClick={function() { toggle(n.shopId, n.date, !n.doneAt); }}
                    className={'shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold border ' + (n.doneAt ? 'border-emerald-500/40 text-emerald-400' : 'border-slate-600 text-gray-200 hover:bg-slate-800')}>
                    {n.doneAt ? '✓ Xong' : 'Báo xong'}
                  </button>
                  <div className="min-w-0">
                    <p className={'text-sm break-words ' + (n.doneAt ? 'text-gray-500 line-through' : 'text-gray-100')}>{n.action}</p>
                    <p className="text-xs text-gray-500">{shopName(n.shopId)} · hụt ngày {khnShortDate(n.date)}: {khnReasonLabel(n.reason)} · <span className={late ? 'text-red-400 font-semibold' : ''}>{late ? 'quá hạn ' : 'hạn '}{khnShortDate(n.due)}</span>{isAdmin ? ' · ' + n.byName : ''}</p>
                  </div>
                </li>
              );
            })}
            {dueWeek.map(function(t) {
              return (
                <li key={t.task.id + t.shopId} className="py-2 flex items-start gap-3">
                  <button disabled={!!busy} onClick={function() { doneWeek(t.shopId, t.weekStart, t.task.id); }} className="shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-600 text-gray-200 hover:bg-slate-800 disabled:opacity-40">Báo xong</button>
                  <div className="min-w-0">
                    <p className="text-sm text-gray-100 break-words">{t.task.title}</p>
                    <p className="text-xs text-gray-500">{shopName(t.shopId)} · việc đăng ký tuần · <span className={t.task.due < today ? 'text-red-400 font-semibold' : ''}>{t.task.due < today ? 'quá hạn ' : 'hạn '}{khnShortDate(t.task.due)}</span></p>
                  </div>
                </li>
              );
            })}
            {tasks.map(function(a) {
              return (
                <li key={a.id} className="py-2 flex items-start gap-3">
                  <button onClick={function() { updateWeeklyAction(Object.assign({}, a, { status: 'done' as const })); }} className="shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-600 text-gray-200 hover:bg-slate-800">Báo xong</button>
                  <div className="min-w-0">
                    <p className="text-sm text-gray-100 break-words">{a.title}</p>
                    <p className="text-xs text-gray-500">{shopName(a.shopId)} · kế hoạch tuần · <span className={a.deadline < today ? 'text-red-400 font-semibold' : ''}>{a.deadline < today ? 'quá hạn ' : 'hạn '}{khnShortDate(a.deadline)}</span></p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="grid gap-3 md:grid-cols-2">
        {stats.map(function(s) {
          const pct = s.planToDate > 0 ? s.monthActual / s.planToDate : null;
          const y = s.yesterday;
          return (
            <article key={s.shop.id} className={card + ' p-4 space-y-2'}>
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-semibold text-gray-100 truncate">{s.shop.name} <span className="text-xs text-gray-500">{s.shop.channel}</span></h3>
                {pct !== null && <span className={'text-sm font-bold ' + (pct >= 1 ? 'text-emerald-400' : pct >= KHN_THRESHOLD ? 'text-amber-400' : 'text-red-400')}>{Math.floor(pct * 100)}%</span>}
              </div>
              {isAdmin && <p className="text-xs text-gray-500">Người giữ: {owners(s.shop.assignedTo)}</p>}
              {s.monthTarget <= 0 ? <p className="text-sm text-amber-400">Chưa có chỉ tiêu tháng này.</p> : (
                <dl className="text-sm space-y-1">
                  <div className="flex justify-between gap-2"><dt className="text-gray-400">Chỉ tiêu hôm nay</dt><dd className="font-bold text-gray-100">{khnMoney(s.todayTarget)}</dd></div>
                  <div className="flex justify-between gap-2"><dt className="text-gray-400">Hôm qua</dt>
                    <dd className={y.actual === null ? 'text-amber-400' : khnIsShort(y.actual, y.target) ? 'text-red-400' : 'text-emerald-400'}>{y.actual === null ? 'Chưa nộp báo cáo' : khnMoney(y.actual) + ' / ' + khnMoney(y.target)}</dd></div>
                  <div className="flex justify-between gap-2"><dt className="text-gray-400">Tháng này</dt><dd className="text-gray-200">{khnMoney(s.monthActual)} / {khnMoney(s.monthTarget)}</dd></div>
                  <div className="flex justify-between gap-2"><dt className="text-gray-400">Mỗi ngày còn lại cần</dt><dd className="text-gray-200">{khnMoney(s.perDayNeeded)}</dd></div>
                </dl>
              )}
              {s.missingDays.length > 0 && <p className="text-xs text-amber-400">Thiếu báo cáo {s.missingDays.length} ngày (gần nhất {khnShortDate(s.missingDays[s.missingDays.length - 1])}). <Link href="/reports" className="underline font-semibold">Nộp báo cáo</Link></p>}
            </article>
          );
        })}
      </section>

      {isAdmin && (
        <section className={card + ' p-4 space-y-2'}>
          <h2 className="text-sm font-semibold text-gray-100">Tin Lark buổi sáng (10h30)</h2>
          <div className="flex gap-2">
            <button disabled={!!busy} onClick={function() { run('preview', async function() { setPreview((await dbKhnRemind(false)).text || 'Chưa có shop nào có chỉ tiêu.'); }); }} className="px-4 py-2 border border-slate-600 rounded-lg text-sm text-gray-200 hover:bg-slate-800 disabled:opacity-40">Xem trước</button>
            <button disabled={!!busy || !preview} onClick={function() { if (window.confirm('Gửi tin này vào nhóm Lark ngay bây giờ?')) run('send', async function() { setPreview((await dbKhnRemind(true)).text); }); }} className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-500 disabled:opacity-40">Gửi ngay</button>
          </div>
          {preview && <pre className="whitespace-pre-wrap text-xs text-gray-300 bg-slate-950 border border-slate-700/50 rounded-lg p-3 max-h-96 overflow-auto">{preview}</pre>}
        </section>
      )}
    </div>
  );
}
