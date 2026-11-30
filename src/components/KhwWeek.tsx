'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAppState } from '@/lib/store';
import { dbGetKhwPlans, dbKhwAction } from '@/lib/db';
import { IS_SUPABASE_CONFIGURED } from '@/lib/supabase';
import { KHN_MIN_TEXT, khnAddDays, khnMoney, khnShortDate, khnToday } from '@/lib/ke-hoach-ngay';
import { KHW_MAX_TASKS, KHW_START, khwActual, khwCanSubmitWeek, khwCheck, khwFind, khwLabel, khwPlanTarget, khwState, type KhwAction, type KhwPlan, type KhwState } from '@/lib/ke-hoach-tuan';
import type { Shop } from '@/lib/types';

export const KHW_CHANGED = 'amb-khw-changed';
// Chạy thử bằng dữ liệu mẫu thì bắt buộc ngay, không đợi tuần áp dụng
export const KHW_FROM = IS_SUPABASE_CONFIGURED ? KHW_START : '2000-01-03';

// Kế hoạch tuần đã nộp. plans = null khi đang tải; lỗi tải không được coi là "chưa nộp".
export function useKhwPlans(enabled: boolean) {
  const [plans, setPlans] = useState<KhwPlan[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(function() {
    if (!enabled) return;
    dbGetKhwPlans().then(function(p) { setPlans(p); setError(''); }).catch(function(e) { setError(e instanceof Error ? e.message : String(e)); });
  }, [enabled]);
  useEffect(function() {
    load();
    window.addEventListener(KHW_CHANGED, load);
    return function() { window.removeEventListener(KHW_CHANGED, load); };
  }, [load]);
  return { plans: plans, setPlans: setPlans, error: error, reload: load };
}

export const KHW_STATE_LABEL: Record<KhwState, { text: string; cls: string }> = {
  none: { text: 'Chưa nộp', cls: 'text-amber-400' },
  late: { text: 'Quá hạn nộp', cls: 'text-red-400' },
  submitted: { text: 'Chờ duyệt', cls: 'text-blue-400' },
  returned: { text: 'Bị trả lại', cls: 'text-red-400' },
  approved: { text: '✓ Đã duyệt', cls: 'text-emerald-400' },
};

const field = 'w-full px-3 py-2 border border-slate-600 rounded-lg text-sm bg-slate-800 text-gray-100 placeholder-gray-600';
const btn = 'px-4 py-2 border border-slate-600 rounded-lg text-sm text-gray-200 hover:bg-slate-800 disabled:opacity-40';
const primary = 'px-5 py-2.5 bg-blue-600 text-white rounded-lg text-sm font-semibold hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed';

type Store = ReturnType<typeof useKhwPlans>;

// Một shop trong một tuần: nhập kế hoạch, xem kế hoạch đã nộp, tick việc, duyệt.
export default function KhwWeek({ shop, weekStart, store }: { shop: Shop; weekStart: string; store: Store }) {
  const { currentUser, reports, monthlyPlans, monthlyKPIs } = useAppState();
  const today = khnToday();
  const plans = store.plans || [];
  const plan = khwFind(plans, shop.id, weekStart);
  const planTarget = khwPlanTarget(shop, weekStart, { plans: monthlyPlans, kpis: monthlyKPIs });
  const isAdmin = currentUser?.role === 'admin';

  const [editing, setEditing] = useState(false);
  const [target, setTarget] = useState('');
  const [note, setNote] = useState('');
  const [tasks, setTasks] = useState<Array<{ title: string; due: string }>>([]);
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!currentUser || !store.plans) return null;
  const canSubmit = khwCanSubmitWeek(weekStart, today) && plan?.status !== 'approved';
  const showForm = canSubmit && (editing || (!plan && !isAdmin) || (plan?.status === 'returned' && !isAdmin));
  // Chưa sửa gì thì lấy từ bản đã nộp (nếu có), chưa có thì để một việc trống
  const end = khnAddDays(weekStart, 6);
  const draft = {
    target: Number(target !== '' ? target : plan?.target || planTarget) || 0,
    note: editing || note ? note : plan?.note || '',
    tasks: tasks.length ? tasks : plan ? plan.tasks.map(function(t) { return { title: t.title, due: t.due }; }) : [{ title: '', due: end }],
  };
  const problem = khwCheck(draft, weekStart, planTarget);
  const prevStart = khnAddDays(weekStart, -7);
  const prev = khwFind(plans, shop.id, prevStart);
  const prevDone = khwActual(shop.id, prevStart, { reports: reports });
  const actual = khwActual(shop.id, weekStart, { reports: reports });
  const state = khwState(plan, weekStart, new Date());
  const label = state === 'late' && weekStart < KHW_FROM ? KHW_STATE_LABEL.none : KHW_STATE_LABEL[state];

  async function run(action: KhwAction) {
    if (!currentUser) return;
    setBusy(true); setError('');
    try {
      store.setPlans(await dbKhwAction(action, { id: currentUser.id, name: currentUser.name, admin: isAdmin }));
      setEditing(false); setTarget(''); setNote(''); setTasks([]); setFeedback('');
      window.dispatchEvent(new Event(KHW_CHANGED));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      store.reload();
    } finally { setBusy(false); }
  }
  const startEdit = function() {
    setEditing(true);
    setTarget(String(draft.target)); setNote(draft.note); setTasks(draft.tasks);
  };
  const setTask = function(i: number, patch: Partial<{ title: string; due: string }>) {
    setTasks(draft.tasks.map(function(t, j) { return j === i ? Object.assign({}, t, patch) : t; }));
  };

  return (
    <article className="bg-slate-900 border border-slate-700/50 rounded-xl p-4 space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="font-semibold text-gray-100">{shop.name} <span className="text-xs text-gray-500">{shop.channel}</span></h3>
        <span className={'text-sm font-semibold shrink-0 ' + label.cls}>{label.text}{plan?.late ? ' · nộp trễ' : ''}</span>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        <div><dt className="text-xs text-gray-500">Chỉ tiêu tuần theo tháng</dt><dd className="text-gray-100">{khnMoney(planTarget)}</dd></div>
        <div><dt className="text-xs text-gray-500">Đã đạt tuần này</dt><dd className="text-gray-100">{actual.days ? khnMoney(actual.revenue) + ' (' + actual.days + ' ngày)' : 'chưa có số'}</dd></div>
        {prev && <div className="col-span-2 text-xs text-gray-500">Tuần trước đăng ký {khnMoney(prev.target)}, đạt {khnMoney(prevDone.revenue)}{prev.target > 0 ? ' (' + Math.floor(prevDone.revenue / prev.target * 100) + '%)' : ''}, xong {prev.tasks.filter(function(t) { return t.doneAt; }).length}/{prev.tasks.length} việc.</div>}
      </dl>

      {plan?.status === 'returned' && <p className="text-sm text-red-300 border border-red-500/30 bg-red-500/10 rounded-lg px-3 py-2">{plan.reviewedByName} yêu cầu sửa: {plan.feedback}</p>}

      {plan && !showForm && (
        <div className="space-y-2">
          <p className="text-sm text-gray-200">Đăng ký <b>{khnMoney(plan.target)}</b>{plan.planTarget > 0 && plan.target < plan.planTarget ? <span className="text-amber-400"> (thấp hơn chỉ tiêu: {plan.note})</span> : plan.note ? ' · ' + plan.note : ''}</p>
          <ul className="space-y-1">
            {plan.tasks.map(function(t) {
              const late = !t.doneAt && t.due < today;
              return (
                <li key={t.id} className="flex items-start gap-2">
                  <button disabled={busy || plan.status === 'returned'} onClick={function() { run({ type: 'task', shopId: shop.id, weekStart: weekStart, taskId: t.id, done: !t.doneAt }); }}
                    className={'shrink-0 px-3 py-1 rounded-lg text-xs font-semibold border disabled:opacity-40 ' + (t.doneAt ? 'border-emerald-500/40 text-emerald-400' : 'border-slate-600 text-gray-200 hover:bg-slate-800')}>{t.doneAt ? '✓ Xong' : 'Báo xong'}</button>
                  <p className={'text-sm min-w-0 break-words ' + (t.doneAt ? 'text-gray-500 line-through' : 'text-gray-100')}>{t.title} <span className={'text-xs ' + (late ? 'text-red-400 font-semibold' : 'text-gray-500')}>{late ? 'quá hạn ' : 'hạn '}{khnShortDate(t.due)}</span></p>
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-gray-500">{plan.submittedByName} nộp {khnShortDate(khnToday(new Date(plan.submittedAt)))}{plan.status === 'approved' ? ' · ' + plan.reviewedByName + ' đã duyệt' + (plan.feedback ? ': ' + plan.feedback : '') : ''}</p>
          {canSubmit && <button className={btn} onClick={startEdit}>Sửa và nộp lại</button>}
        </div>
      )}

      {showForm && (
        <div className="space-y-2">
          <label className="block text-xs text-gray-400">Doanh số tôi đăng ký (đ)
            <input className={field + ' mt-1'} inputMode="numeric" value={draft.target ? new Intl.NumberFormat('vi-VN').format(draft.target) : ''} onChange={function(e) { setTarget(e.target.value.replace(/\D/g, '').slice(0, 13) || '0'); }} />
          </label>
          <label className="block text-xs text-gray-400">{draft.target < planTarget ? 'Lý do đăng ký thấp hơn chỉ tiêu (bắt buộc)' : 'Ghi chú (nếu có)'}
            <input className={field + ' mt-1'} maxLength={500} value={draft.note} onChange={function(e) { setEditing(true); setTarget(String(draft.target)); setTasks(draft.tasks); setNote(e.target.value); }} />
          </label>
          <p className="text-xs text-gray-400">Việc sẽ làm trong tuần (1 đến {KHW_MAX_TASKS} việc)</p>
          {draft.tasks.map(function(t, i) {
            return (
              <div key={i} className="flex flex-wrap gap-2">
                <input aria-label={'Việc ' + (i + 1)} className={field + ' flex-1 min-w-[200px]'} maxLength={200} placeholder="Ví dụ: đăng ký flash sale cho 3 mã chủ lực" value={t.title} onChange={function(e) { setTask(i, { title: e.target.value }); }} />
                <input aria-label={'Hạn việc ' + (i + 1)} type="date" className={field + ' !w-40'} min={weekStart} max={end} value={t.due} onChange={function(e) { setTask(i, { due: e.target.value }); }} />
                {draft.tasks.length > 1 && <button className="text-xs text-red-400 underline" onClick={function() { setTasks(draft.tasks.filter(function(_, j) { return j !== i; })); }}>Bỏ</button>}
              </div>
            );
          })}
          {draft.tasks.length < KHW_MAX_TASKS && <button className="text-sm text-blue-400 underline" onClick={function() { setTasks(draft.tasks.concat({ title: '', due: end })); }}>+ Thêm việc</button>}
          <div className="flex flex-wrap items-center gap-3">
            <button className={primary} disabled={busy || !!problem} onClick={function() { run({ type: 'submit', shopId: shop.id, weekStart: weekStart, draft: draft, planTarget: planTarget }); }}>{busy ? 'Đang nộp...' : 'Nộp kế hoạch tuần'}</button>
            {editing && plan && plan.status !== 'returned' && <button className={btn} onClick={function() { setEditing(false); setTarget(''); setNote(''); setTasks([]); }}>Hủy</button>}
            <span className={'text-xs ' + (problem ? 'text-amber-400' : 'text-emerald-400')} role="status">{problem || '✓ Đã đủ'}</span>
          </div>
        </div>
      )}

      {!plan && !showForm && (
        <p className="text-sm text-gray-500">{!canSubmit ? 'Không có kế hoạch cho tuần ' + khwLabel(weekStart) + '.' : 'Người giữ shop chưa nộp.'}
          {canSubmit && isAdmin && <button className="ml-2 text-blue-400 underline" onClick={startEdit}>Nhập thay</button>}</p>
      )}

      {isAdmin && plan && !editing && (
        <div className="border-t border-slate-700/50 pt-3 flex flex-wrap items-center gap-2">
          <input aria-label="Nhận xét khi duyệt" className={field + ' flex-1 min-w-[200px]'} maxLength={500} placeholder="Nhận xét (bắt buộc khi trả lại)" value={feedback} onChange={function(e) { setFeedback(e.target.value); }} />
          {plan.status === 'submitted' && <button className={primary} disabled={busy} onClick={function() { run({ type: 'review', shopId: shop.id, weekStart: weekStart, approve: true, feedback: feedback, submittedAt: plan.submittedAt }); }}>Duyệt</button>}
          {plan.status !== 'returned' && <button className={btn} disabled={busy || feedback.trim().length < KHN_MIN_TEXT} onClick={function() { run({ type: 'review', shopId: shop.id, weekStart: weekStart, approve: false, feedback: feedback, submittedAt: plan.submittedAt }); }}>Trả lại</button>}
        </div>
      )}
      {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
    </article>
  );
}
