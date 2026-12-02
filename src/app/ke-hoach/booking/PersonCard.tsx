'use client';

import { useState } from 'react';
import { dbActKhBooking } from '@/lib/db';
import { bkDue, bkIsOverdue, bkStats, bkTaskDone, type BkAuto, type BkPerson, type BkPlan, type BkTask } from '@/lib/ke-hoach-booking';
import type { KhkPace } from '@/lib/ke-hoach-koc';
import { khnMoney, khnShortDate } from '@/lib/ke-hoach-ngay';
import { Bar, btn, card, Chip, input, primary, toneOf, type Tone } from '../ui';
import Num from './Num';

const PACE: Record<KhkPace, { text: string; tone: Tone }> = {
  chua: { text: 'Chưa đến hạn', tone: 'muted' }, dat: { text: 'Đúng tiến độ', tone: 'good' }, sat: { text: 'Chậm nhẹ', tone: 'warn' }, cham: { text: 'CHẬM', tone: 'bad' },
};
const PACE_RATIO: Record<KhkPace, number> = { chua: 1, dat: 1, sat: 0.95, cham: 0.5 };

function Meter({ label, actual, target, pace, money }: { label: string; actual: number | null; target: number; pace: KhkPace; money?: boolean }) {
  const fmt = function(n: number) { return money ? khnMoney(n) : String(n); };
  return (
    <div>
      <p className="text-xs text-slate-400">{label}</p>
      <p className="text-base font-bold text-white">{actual === null ? '—' : fmt(actual)}<span className="text-xs font-normal text-slate-500"> / {fmt(target)}</span></p>
      <Bar ratio={actual === null || target <= 0 ? null : actual / target} tone={target > 0 && actual !== null ? toneOf(PACE_RATIO[pace]) : 'muted'} label={label} />
      {target > 0 && actual !== null && <p className="mt-1"><Chip tone={PACE[pace].tone}>{PACE[pace].text}</Chip></p>}
    </div>
  );
}

export default function PersonCard({ person, plan, today, auto, canEdit, mine, onPlan }: {
  person: BkPerson; plan: BkPlan; today: string; auto: BkAuto | null; canEdit: boolean; mine: boolean; onPlan: (p: BkPlan) => void;
}) {
  const [open, setOpen] = useState(mine);
  const s = bkStats(person, plan, today, auto);
  const over = person.budgetCap > 0 && s.spend > person.budgetCap;
  const groups = Array.from(new Set(person.tasks.map(function(t) { return t.group; })));

  return (
    <article className={card + ' p-4 space-y-3 ' + (mine ? '!border-blue-500' : '')}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-bold text-white">{person.name}{mine && <span className="text-xs font-normal text-blue-300"> · bạn</span>}</h3>
        {s.behind > 0 ? <Chip tone="bad">{s.behind} mục đang chậm</Chip> : <Chip tone="good">Không mục nào chậm</Chip>}
        {s.overdue > 0 && <Chip tone="bad">{s.overdue} việc quá hạn</Chip>}
        <button className={btn + ' ml-auto'} aria-expanded={open} onClick={function() { setOpen(!open); }}>{open ? 'Thu gọn' : 'Xem việc và báo cáo'}</button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Meter label="Doanh số (người booking báo)" actual={s.revenue} target={person.revenueTarget} pace={s.revenuePace} money />
        <Meter label="KOC đã chốt" actual={auto ? auto.booked : null} target={person.kocTarget} pace={s.kocPace} />
        <Meter label="Video đã lên" actual={auto ? auto.video : null} target={person.videoTarget} pace={s.videoPace} />
        {person.sampleTarget > 0 ? <Meter label="Mẫu đã gửi" actual={auto ? auto.sent : null} target={person.sampleTarget} pace={s.samplePace} /> : (
          <div><p className="text-xs text-slate-400">Mẫu đã gửi</p><p className="text-base font-bold text-white">{auto ? auto.sent : '—'}</p><p className="text-xs text-slate-500">chưa đặt chỉ tiêu</p></div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-4 text-sm">
        <div>
          <p className="text-xs text-slate-400">Chi phí booking</p>
          <p className={'font-semibold ' + (over ? 'text-red-400' : 'text-white')}>{khnMoney(s.spend)}{person.budgetCap > 0 && <span className="text-xs font-normal text-slate-500"> / trần {khnMoney(person.budgetCap)}</span>}</p>
          {person.budgetCap <= 0 && <p className="text-xs text-amber-300">Chưa đặt trần chi phí</p>}
          {over && <p className="text-xs text-red-400">Vượt trần</p>}
          {!over && s.spendPct !== null && <p className="text-xs text-slate-400">= {(s.spendPct * 100).toFixed(1)}% doanh số đã báo</p>}
        </div>
        <div>
          <p className="text-xs text-slate-400">Đầu việc</p>
          <p className="font-semibold text-white">{s.tasksDone}<span className="text-xs font-normal text-slate-500"> / {s.tasksTotal} xong</span></p>
          <Bar ratio={s.tasksTotal ? s.tasksDone / s.tasksTotal : null} tone={s.overdue ? 'bad' : 'info'} label="Tiến độ đầu việc" />
        </div>
      </div>
      <p className="text-xs text-slate-500">{s.lastLog ? 'Báo cáo gần nhất: ' + khnShortDate(s.lastLog) + (s.lastLog < today ? '' : ' (hôm nay)') : 'Chưa có báo cáo doanh số nào trong tháng.'}</p>

      {open && (
        <div className="space-y-4 border-t border-slate-800 pt-3">
          {canEdit && <LogForm person={person} plan={plan} today={today} onPlan={onPlan} />}
          <div className="space-y-3">
            {groups.map(function(g) {
              return (
                <div key={g || '-'} className="space-y-1.5">
                  <p className="text-xs font-semibold text-blue-300">{g || 'Việc khác'}</p>
                  {person.tasks.filter(function(t) { return t.group === g; }).map(function(t) {
                    return <TaskRow key={t.id} task={t} person={person} plan={plan} today={today} canEdit={canEdit} onPlan={onPlan} />;
                  })}
                </div>
              );
            })}
          </div>
          {person.logs.length > 0 && (
            <div className="overflow-x-auto">
              <p className="text-xs font-semibold text-slate-300 mb-1">Các ngày đã báo</p>
              <table className="w-full text-sm">
                <thead><tr className="text-xs text-slate-500 border-b border-slate-800"><th className="text-left py-1">Ngày</th><th className="text-right px-2">Doanh số</th><th className="text-right px-2">Chi phí</th><th className="text-left px-2">Ghi chú</th></tr></thead>
                <tbody>
                  {person.logs.slice().reverse().slice(0, 14).map(function(l) {
                    return <tr key={l.date} className="border-b border-slate-800/60 text-slate-200"><td className="py-1">{khnShortDate(l.date)}</td><td className="text-right px-2">{khnMoney(l.revenue)}</td><td className="text-right px-2">{khnMoney(l.spend)}</td><td className="px-2 text-slate-400">{l.note}</td></tr>;
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

function LogForm({ person, plan, today, onPlan }: { person: BkPerson; plan: BkPlan; today: string; onPlan: (p: BkPlan) => void }) {
  const [date, setDate] = useState(today.slice(0, 7) === plan.month ? today : plan.month + '-01');
  const exist = person.logs.find(function(l) { return l.date === date; });
  const [revenue, setRevenue] = useState<number | null>(null);
  const [spend, setSpend] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const rev = revenue !== null ? revenue : exist ? exist.revenue : 0;
  const sp = spend !== null ? spend : exist ? exist.spend : 0;
  const nt = note !== null ? note : exist ? exist.note : '';

  const submit = async function() {
    setBusy(true); setError('');
    try {
      onPlan(await dbActKhBooking(plan.month, { type: 'log', name: person.name, date: date, revenue: rev, spend: sp, note: nt }, person.name, today));
      setRevenue(null); setSpend(null); setNote(null);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  };

  return (
    <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-3 space-y-2">
      <p className="text-sm font-semibold text-white">Báo cáo doanh số và chi phí trong ngày</p>
      <div className="flex flex-wrap items-end gap-3 text-xs text-slate-400">
        <label>Ngày<div className="mt-1"><input type="date" className={input} value={date} min={plan.month + '-01'} max={today} onChange={function(e) { setDate(e.target.value); setRevenue(null); setSpend(null); setNote(null); }} /></div></label>
        <label>Doanh số trong ngày (đ)<div className="mt-1"><Num label="Doanh số trong ngày" value={rev} width="w-40" onChange={setRevenue} /></div></label>
        <label>Chi phí booking trong ngày (đ)<div className="mt-1"><Num label="Chi phí booking trong ngày" value={sp} width="w-40" onChange={setSpend} /></div></label>
        <label className="flex-1 min-w-[12rem]">Ghi chú (vướng mắc, KOC nổi bật)<div className="mt-1"><input className={input + ' w-full'} value={nt} onChange={function(e) { setNote(e.target.value); }} /></div></label>
        <button className={primary} disabled={busy || !date} onClick={submit}>{busy ? 'Đang lưu...' : exist ? 'Cập nhật ngày này' : 'Gửi báo cáo'}</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
    </div>
  );
}

function TaskRow({ task, person, plan, today, canEdit, onPlan }: { task: BkTask; person: BkPerson; plan: BkPlan; today: string; canEdit: boolean; onPlan: (p: BkPlan) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [count, setCount] = useState(task.count);
  const done = bkTaskDone(task);
  const late = bkIsOverdue(task, plan.month, today);

  const send = async function(d: boolean, c: number) {
    setBusy(true); setError('');
    try { onPlan(await dbActKhBooking(plan.month, { type: 'task', name: person.name, id: task.id, done: d, count: c, note: task.note }, person.name, today)); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  };

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {task.target > 0 ? (
        <span className="text-xs text-slate-400 w-24 shrink-0">{task.count} / {task.target}</span>
      ) : (
        <input type="checkbox" aria-label={'Đã xong: ' + task.text} className="h-4 w-4 accent-emerald-500" checked={done} disabled={!canEdit || busy} onChange={function(e) { send(e.target.checked, 0); }} />
      )}
      <span className={'flex-1 min-w-[14rem] ' + (done ? 'text-slate-500 line-through' : 'text-slate-100')}>{task.text}</span>
      {task.target > 0 && canEdit && (
        <>
          <Num label={'Số đã làm: ' + task.text} width="w-20" value={count} onChange={setCount} />
          <button className={btn} disabled={busy || count === task.count} onClick={function() { send(false, count); }}>Cập nhật</button>
        </>
      )}
      <span className="text-xs text-slate-500">hạn {khnShortDate(bkDue(task, plan.month))}</span>
      {late && <Chip tone="bad">Quá hạn</Chip>}
      {done && <Chip tone="good">Xong</Chip>}
      {error && <span role="alert" className="w-full text-xs text-red-400">{error}</span>}
    </div>
  );
}
