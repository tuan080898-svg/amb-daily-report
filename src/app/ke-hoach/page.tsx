'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useAppState } from '@/lib/store';
import { dbKhnRemind, dbKhwAction, dbSaveKhnNotes, dbSetKhnDone } from '@/lib/db';
import { KHN_THRESHOLD, khnAddDays, khnCheck, khnIsShort, khnMoney, khnReasonLabel, khnShopStatus, khnShortDate, khnToday, type KhnData, type KhnNeed, type KhnShopStatus } from '@/lib/ke-hoach-ngay';
import { KHN_CHANGED, KHN_FROM, KhnForm, khnEmptyDraft, khnKey, khnToNote, useKhnNotes, type KhnDraft } from '@/components/KhnExplain';
import { KHW_CHANGED, KHW_FROM, useKhwPlans } from '@/components/KhwWeek';
import { khwFind, khwLabel, khwMonday, khwOpenTasks, khwState } from '@/lib/ke-hoach-tuan';
import Focus from './Focus';
import { Bar, CellLabel, ChannelHead, Chip, Segmented, Stat, btn, card, primary, toneOf } from './ui';

const COLS = 'lg:grid-cols-[minmax(0,1.5fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_minmax(0,1.1fr)_minmax(0,1.5fr)_110px]';
const errText = function(e: unknown) { return e instanceof Error ? e.message : String(e); };

export default function TodayPlanPage() {
  const { currentUser, shops, reports, monthlyPlans, monthlyKPIs, users, getUserShops } = useAppState();
  const { notes, setNotes, error, reload } = useKhnNotes(!!currentUser);
  const [drafts, setDrafts] = useState<Record<string, KhnDraft>>({});
  const [busy, setBusy] = useState('');
  const [failed, setFailed] = useState('');
  const [preview, setPreview] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [channel, setChannel] = useState<'all' | 'Shopee' | 'TikTok'>('all');
  const [open, setOpen] = useState('');
  const [allTasks, setAllTasks] = useState(false);
  const [kind, setKind] = useState<'morning' | 'group' | 'evening'>('morning');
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

  const totalMkt = stats.reduce(function(a, s) { return a + (s.todayMkt || 0); }, 0);
  const ratio = totalPlan > 0 ? totalActual / totalPlan : null;
  const todo = needs.length + openNotes.length + dueWeek.length + toSubmit.length;
  const channels = (['Shopee', 'TikTok'] as const).filter(function(c) { return (channel === 'all' || channel === c) && stats.some(function(s) { return s.shop.channel === c; }); });

  // Việc đang làm: giải trình và kế hoạch tuần gộp một danh sách, mặc định chỉ hiện 5 việc đầu
  const tasks = openNotes.concat(doneToday).map(function(n) {
    return { key: khnKey(n), done: !!n.doneAt, title: n.action, meta: shopName(n.shopId) + ' · ' + khnReasonLabel(n.reason) + (isAdmin ? ' · ' + n.byName : ''), due: n.due, click: function() { toggle(n.shopId, n.date, !n.doneAt); } };
  }).concat(dueWeek.map(function(t) {
    return { key: t.task.id + t.shopId, done: false, title: t.task.title, meta: shopName(t.shopId) + ' · việc đăng ký tuần', due: t.task.due, click: function() { doneWeek(t.shopId, t.weekStart, t.task.id); } };
  })).sort(function(a, b) { return Number(a.done) - Number(b.done) || a.due.localeCompare(b.due); });
  const warn = 'rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-100 text-sm px-4 py-3';
  const bad = 'rounded-xl border border-red-500/40 bg-red-500/10 text-red-200 text-sm px-4 py-3';

  return (
    <div className="p-3 md:p-6 max-w-6xl mx-auto space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-bold text-white">Hôm nay · {khnShortDate(today)}</h1>
        <p className="text-sm text-slate-400">{isAdmin ? 'Toàn bộ shop' : 'Các shop bạn giữ'}</p>
      </div>

      {error && <div role="alert" className={bad}>Không tải được giải trình: {error}. <button className="underline font-semibold" onClick={reload}>Thử lại</button></div>}
      {weekStore.error && <div role="alert" className={bad}>Không tải được kế hoạch tuần: {weekStore.error}. <button className="underline font-semibold" onClick={weekStore.reload}>Thử lại</button></div>}
      {failed && <div role="alert" className={bad}>{failed}</div>}
      {!myShops.length && <div className={card + ' p-5 text-sm text-slate-300'}>Bạn chưa được giao shop nào. Nhờ admin gán shop ở trang Quản trị &gt; Shop.</div>}

      {myShops.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Stat label="Cần bán hôm nay" value={khnMoney(totalToday)} />
          <Stat label="Chi phí MKT hôm nay" value={totalMkt ? khnMoney(totalMkt) : '—'} tone="warn" hint={totalMkt && totalToday ? (totalMkt / totalToday * 100).toFixed(1) + '% chỉ tiêu ngày' : 'chưa có kế hoạch tháng'} />
          <Stat label="Tiến độ tháng" value={ratio === null ? '—' : Math.floor(ratio * 100) + '%'} tone={toneOf(ratio)}
            hint={ratio === null ? 'tính từ ngày 2' : <Bar ratio={ratio} tone={toneOf(ratio)} label={'Đạt ' + Math.floor(ratio * 100) + '% kế hoạch đến hôm qua'} />} />
          <Stat label={isAdmin ? 'Ngày nợ giải trình' : 'Việc cần làm'} value={notes ? (isAdmin ? needs.length : todo) : '…'} tone={(isAdmin ? needs.length : todo) ? 'bad' : 'good'}
            hint={isAdmin ? <Link href="/ke-hoach/doi" className="text-blue-300 underline">Xem ở Bảng đội</Link> : undefined} />
        </div>
      )}

      {isAdmin && noPlan > 0 && <div className={warn}>{noPlan} shop chưa có kế hoạch tháng {Number(today.slice(5, 7))}, đang tính tạm theo KPI. <Link href="/ke-hoach/thang" className="underline font-semibold">Lập kế hoạch</Link></div>}
      {toSubmit.length > 0 && <div className={warn}>Cần nộp kế hoạch tuần {khwLabel(week)}: {toSubmit.map(function(s) { return s.name; }).join(', ')}. <Link href="/ke-hoach/tuan" className="underline font-semibold">Nộp ngay</Link></div>}

      {!isAdmin && myShops.length > 0 && <Focus userId={currentUser.id} suggestions={openNotes.map(function(n) { return shopName(n.shopId) + ': ' + n.action; }).concat(dueWeek.map(function(t) { return shopName(t.shopId) + ': ' + t.task.title; })).slice(0, 3)} />}

      {!isAdmin && needs.length > 0 && (
        <section className={card + ' p-4 space-y-3 !border-red-500/50'}>
          <h2 className="text-base font-bold text-red-300">Cần giải trình {needs.length} ngày hụt số <span className="font-normal text-sm text-slate-400">(đạt dưới {KHN_THRESHOLD * 100}%)</span></h2>
          {needs.slice(0, showAll ? needs.length : 2).map(function(n) {
            return <KhnForm key={khnKey(n)} need={n} shopName={shopName(n.shopId)} today={today} draft={draftOf(n)}
              onChange={function(d) { setDrafts(function(old) { return Object.assign({}, old, { [khnKey(n)]: d }); }); }} />;
          })}
          <div className="flex flex-wrap items-center gap-3">
            <button onClick={submit} disabled={!ready.length || !!busy} className={primary}>{busy === 'save' ? 'Đang lưu...' : 'Nộp ' + ready.length + ' giải trình đã đủ'}</button>
            {needs.length > 2 && <button onClick={function() { setShowAll(!showAll); }} className="text-sm text-blue-300 underline">{showAll ? 'Thu gọn' : 'Xem thêm ' + (needs.length - 2) + ' ngày'}</button>}
          </div>
        </section>
      )}

      {tasks.length > 0 && (
        <section className={card + ' overflow-hidden'}>
          <h2 className="px-4 py-3 text-base font-bold text-white border-b border-slate-800">Việc đang làm <span className="font-normal text-sm text-slate-400">({tasks.filter(function(t) { return !t.done; }).length} chưa xong)</span></h2>
          <ul className="divide-y divide-slate-800">
            {tasks.slice(0, allTasks ? tasks.length : 5).map(function(t) {
              const late = !t.done && t.due < today;
              return (
                <li key={t.key} className="px-4 py-2.5 flex items-center gap-3">
                  <button disabled={!!busy} onClick={t.click} className={'shrink-0 w-24 py-1.5 rounded-lg text-sm font-semibold border ' + (t.done ? 'border-emerald-500/40 text-emerald-300' : 'border-slate-600 text-white hover:bg-slate-800')}>{t.done ? '✓ Xong' : 'Báo xong'}</button>
                  <div className="min-w-0 flex-1">
                    <p className={'text-sm break-words ' + (t.done ? 'text-slate-500 line-through' : 'text-white')}>{t.title}</p>
                    <p className="text-xs text-slate-400 truncate">{t.meta}</p>
                  </div>
                  <Chip tone={t.done ? 'muted' : late ? 'bad' : 'info'}>{late ? 'Quá hạn ' : 'Hạn '}{khnShortDate(t.due)}</Chip>
                </li>
              );
            })}
          </ul>
          {tasks.length > 5 && <button onClick={function() { setAllTasks(!allTasks); }} className="w-full py-2 text-sm text-blue-300 underline border-t border-slate-800">{allTasks ? 'Thu gọn' : 'Xem thêm ' + (tasks.length - 5) + ' việc'}</button>}
        </section>
      )}

      {myShops.length > 0 && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-white">Theo dõi từng shop</h2>
            {new Set(myShops.map(function(s) { return s.channel; })).size > 1 && <Segmented label="Lọc theo sàn" value={channel} onChange={setChannel} options={[{ id: 'all', text: 'Tất cả' }, { id: 'Shopee', text: 'Shopee' }, { id: 'TikTok', text: 'TikTok' }]} />}
          </div>
          <section className={card + ' overflow-hidden'}>
            <div className={'hidden lg:grid gap-3 px-4 py-2 text-xs font-semibold text-slate-400 ' + COLS}>
              <span>Shop</span><span className="text-right">Cần bán hôm nay</span><span className="text-right">MKT hôm nay</span><span className="text-right">Hôm qua</span><span>Tiến độ tháng</span><span>Cần xử lý</span>
            </div>
            {channels.map(function(c) {
              const list = stats.filter(function(s) { return s.shop.channel === c; });
              return (
                <div key={c}>
                  <ChannelHead name={c} count={list.length}>Hôm nay <b className="text-white">{khnMoney(list.reduce(function(a, s) { return a + s.todayTarget; }, 0))}</b> · MKT <b className="text-amber-300">{khnMoney(list.reduce(function(a, s) { return a + (s.todayMkt || 0); }, 0))}</b></ChannelHead>
                  <ul className="divide-y divide-slate-800">
                    {list.map(function(s) {
                      const pct = s.planToDate > 0 ? s.monthActual / s.planToDate : null;
                      const y = s.yesterday;
                      const yRatio = y.actual !== null && y.target > 0 ? y.actual / y.target : null;
                      const expanded = open === s.shop.id;
                      return (
                        <li key={s.shop.id}>
                          <button aria-expanded={expanded} onClick={function() { setOpen(expanded ? '' : s.shop.id); }} className={'w-full text-left grid grid-cols-2 gap-3 px-4 py-3 items-center hover:bg-slate-800/50 ' + COLS}>
                            <span className="col-span-2 lg:col-span-1 min-w-0 block">
                              <span className="block text-[15px] font-semibold text-white truncate">{expanded ? '▾' : '▸'} {s.shop.name}</span>
                              {isAdmin && <span className="block text-xs text-slate-400 truncate">{owners(s.shop.assignedTo)}</span>}
                            </span>
                            <span className="block lg:text-right"><CellLabel>Cần bán hôm nay</CellLabel><span className="text-[15px] font-semibold text-white">{s.monthTarget > 0 ? khnMoney(s.todayTarget) : '—'}</span></span>
                            <span className="block lg:text-right"><CellLabel>MKT hôm nay</CellLabel><span className="text-[15px] font-semibold text-amber-300">{s.todayMkt === null ? '—' : khnMoney(s.todayMkt)}</span></span>
                            <span className="block lg:text-right"><CellLabel>Hôm qua</CellLabel>
                              {y.actual === null ? <Chip tone="warn">Chưa nộp</Chip> : <><span className="block text-sm text-slate-100">{khnMoney(y.actual)}</span>{yRatio !== null && <Chip tone={khnIsShort(y.actual, y.target) ? 'bad' : toneOf(yRatio)}>{Math.floor(yRatio * 100)}%</Chip>}</>}
                            </span>
                            <span className="block min-w-0"><CellLabel>Tiến độ tháng</CellLabel>
                              <span className="flex items-center gap-2"><span className="flex-1 block"><Bar ratio={pct} tone={toneOf(pct)} label={pct === null ? 'Chưa có tiến độ' : 'Đạt ' + Math.floor(pct * 100) + '%'} /></span><span className="text-sm font-bold text-white w-11 text-right">{pct === null ? '—' : Math.floor(pct * 100) + '%'}</span></span>
                              <span className="block text-xs text-slate-400 mt-1">{khnMoney(s.monthActual)} / {khnMoney(s.monthTarget)}</span>
                            </span>
                            <span className="block space-y-1"><CellLabel>Cần xử lý</CellLabel>
                              {s.monthTarget <= 0 ? <Chip tone="warn">Chưa có chỉ tiêu</Chip> : s.needs.length ? <Chip tone="bad">Nợ {s.needs.length} ngày</Chip> : s.missingDays.length ? <Chip tone="warn">Thiếu {s.missingDays.length} BC</Chip> : <Chip tone="good">Ổn</Chip>}
                            </span>
                          </button>
                          {expanded && (
                            <div className="px-4 pb-3 grid gap-2 sm:grid-cols-3 text-sm bg-slate-950/50">
                              <p className="pt-3 text-slate-400">Mỗi ngày còn lại cần<br /><b className="text-white">{khnMoney(s.perDayNeeded)}</b></p>
                              <p className="pt-3 text-slate-400">Ngày chưa giải trình<br /><b className="text-white">{s.needs.length ? s.needs.map(function(n) { return khnShortDate(n.date); }).join(', ') : 'không có'}</b></p>
                              <p className="pt-3 text-slate-400">Ngày thiếu báo cáo<br /><b className="text-white">{s.missingDays.length ? s.missingDays.length + ' ngày, gần nhất ' + khnShortDate(s.missingDays[s.missingDays.length - 1]) : 'không có'}</b>{s.missingDays.length > 0 && <> <Link href="/reports" className="text-blue-300 underline">Nộp báo cáo</Link></>}</p>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </section>
        </>
      )}

      {isAdmin && (
        <details className={card}>
          <summary className="cursor-pointer select-none px-4 py-3 text-sm font-bold text-white">Tin Lark mỗi ngày</summary>
          <div className="px-4 pb-4 space-y-2 border-t border-slate-800 pt-3">
            <Segmented label="Loại tin" value={kind} onChange={function(v) { setKind(v); setPreview(null); }}
              options={[{ id: 'morning', text: '8h30 · riêng' }, { id: 'group', text: '10h30 · khen nhóm' }, { id: 'evening', text: '17h · riêng' }]} />
            <p className="text-xs text-slate-400">{kind === 'group' ? 'Chỉ nêu điều làm tốt, gửi vào nhóm Lark.' : kind === 'morning' ? 'Mỗi nhân viên nhận thẻ riêng: chỉ tiêu hôm nay, chọn việc quan trọng, việc còn dở.' : 'Chỉ gửi cho ai còn việc chưa xong.'}</p>
            <div className="flex gap-2">
              <button disabled={!!busy} onClick={function() { run('preview', async function() { setPreview((await dbKhnRemind(false, kind)).text); }); }} className={btn}>Xem trước</button>
              <button disabled={!!busy || !preview} onClick={function() { if (window.confirm(kind === 'group' ? 'Gửi tin khen vào nhóm Lark ngay bây giờ?' : 'Gửi thẻ riêng cho nhân viên ngay bây giờ?')) run('send', async function() { setPreview((await dbKhnRemind(true, kind)).text); }); }} className={primary}>Gửi ngay</button>
            </div>
            {preview && <pre className="whitespace-pre-wrap text-xs text-slate-300 bg-slate-950 border border-slate-800 rounded-lg p-3 max-h-96 overflow-auto">{preview}</pre>}
          </div>
        </details>
      )}
    </div>
  );
}
