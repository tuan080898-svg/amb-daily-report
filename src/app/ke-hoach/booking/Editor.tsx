'use client';

import { useState } from 'react';
import { dbSaveKhBooking } from '@/lib/db';
import { useAppState } from '@/lib/store';
import { bkNewPerson, bkSame, bkSeed, bkTeam, type BkPerson, type BkPlan, type BkTask } from '@/lib/ke-hoach-booking';
import { khnMoney } from '@/lib/ke-hoach-ngay';
import { btn, card, input, primary, Chip } from '../ui';
import Num from './Num';

// Admin đặt mục tiêu công ty, mục tiêu và đầu việc từng người. Phần người booking đã báo được giữ nguyên khi lưu.
export default function Editor({ initial, staff, onSaved, onDirty }: { initial: BkPlan; staff: string[]; onSaved: (p: BkPlan) => void; onDirty: (d: boolean) => void }) {
  const { currentUser } = useAppState();
  const [plan, setPlan] = useState<BkPlan>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  const change = function(next: BkPlan) { setPlan(next); setSaved(false); onDirty(true); };
  const setPerson = function(i: number, patch: Partial<BkPerson>) { change(Object.assign({}, plan, { people: plan.people.map(function(p, k) { return k === i ? Object.assign({}, p, patch) : p; }) })); };
  const setTask = function(i: number, j: number, patch: Partial<BkTask>) { setPerson(i, { tasks: plan.people[i].tasks.map(function(t, k) { return k === j ? Object.assign({}, t, patch) : t; }) }); };
  const team = bkTeam(plan);
  const dup = plan.people.some(function(p, i) { return !p.name.trim() || plan.people.some(function(o, k) { return k !== i && bkSame(o.name, p.name); }); });

  const save = async function() {
    setSaving(true); setError('');
    try {
      const p = await dbSaveKhBooking(Object.assign({}, plan, { updatedBy: currentUser ? currentUser.name : '' }));
      setPlan(p); setSaved(true); onDirty(false); onSaved(p);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    setSaving(false);
  };

  const seed = function() {
    if (plan.people.length && !window.confirm('Nạp kế hoạch tháng 12 sẽ thay phần đang lập (số đã báo của người booking vẫn được giữ nếu trùng tên). Tiếp tục?')) return;
    change(bkSeed(plan.month));
  };

  return (
    <div className="space-y-4">
      <section className={card + ' p-4 space-y-3'}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <label className="text-sm text-slate-300">Mục tiêu công ty giao cho đội booking (đ)
            <div className="mt-1"><Num label="Mục tiêu công ty" value={plan.companyTarget} width="w-48" onChange={function(n) { change(Object.assign({}, plan, { companyTarget: n })); }} /></div>
          </label>
          <button className={btn} onClick={seed}>Nạp kế hoạch tháng 12 (Trinh, Chi, Trang)</button>
        </div>
        <p className="text-sm text-slate-300">Đội đã đặt {khnMoney(team.set)} · {team.gap > 0 ? <Chip tone="bad">{'Thiếu ' + khnMoney(team.gap)}</Chip> : <Chip tone="good">Đã đủ</Chip>}
          {team.growthNeeded !== null && <span className="text-slate-400"> · cần tăng {(team.growthNeeded * 100).toFixed(0)}% so với tháng trước</span>}</p>
      </section>

      {plan.people.map(function(p, i) {
        const groups = Array.from(new Set(p.tasks.map(function(t) { return t.group; })));
        return (
          <section key={i} className={card + ' p-4 space-y-3'}>
            <div className="flex flex-wrap items-center gap-2">
              <input aria-label="Tên người booking" list="bk-staff" className={input + ' w-56 font-semibold'} value={p.name} placeholder="Tên đúng như báo cáo booking"
                onChange={function(e) { setPerson(i, { name: e.target.value }); }} />
              <button className={btn + ' ml-auto'} onClick={function() { if (window.confirm('Xóa ' + (p.name || 'người này') + ' khỏi kế hoạch?')) change(Object.assign({}, plan, { people: plan.people.filter(function(_, k) { return k !== i; }) })); }}>Xóa người</button>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 text-xs text-slate-400">
              {([['Doanh số tháng trước', 'revenueLast', 'w-full'], ['Mục tiêu doanh số', 'revenueTarget', 'w-full'], ['KOC cần chốt', 'kocTarget', 'w-full'], ['Video cần lên', 'videoTarget', 'w-full'], ['Mẫu cần gửi (0 = không theo dõi)', 'sampleTarget', 'w-full'], ['Trần chi phí booking (đ)', 'budgetCap', 'w-full']] as const).map(function(f) {
                return <label key={f[1]}>{f[0]}<div className="mt-1"><Num label={f[0] + ' ' + p.name} width={f[2]} value={p[f[1]]} onChange={function(n) { setPerson(i, { [f[1]]: n } as Partial<BkPerson>); }} /></div></label>;
              })}
            </div>
            {p.revenueLast > 0 && p.revenueTarget > 0 && <p className="text-xs text-slate-400">Mục tiêu bằng {(p.revenueTarget / p.revenueLast * 100 - 100).toFixed(1)}% so với tháng trước{p.budgetCap > 0 ? ' · trần chi phí = ' + (p.budgetCap / p.revenueTarget * 100).toFixed(1) + '% doanh số' : ''}.</p>}

            <h3 className="text-sm font-semibold text-white pt-1">Đầu việc ({p.tasks.length})</h3>
            {groups.map(function(g) {
              return (
                <div key={g || '-'} className="space-y-1.5">
                  <p className="text-xs font-semibold text-blue-300">{g || 'Chưa có nhóm'}</p>
                  {p.tasks.map(function(t, j) {
                    if (t.group !== g) return null;
                    return (
                      <div key={t.id} className="flex flex-wrap items-center gap-2">
                        <input aria-label="Nội dung đầu việc" className={input + ' flex-1 min-w-[16rem]'} value={t.text} onChange={function(e) { setTask(i, j, { text: e.target.value }); }} />
                        <span className="text-xs text-slate-500">Số lượng</span>
                        <Num label="Số lượng cần làm (0 = tick xong)" width="w-20" value={t.target} onChange={function(n) { setTask(i, j, { target: n }); }} />
                        <input aria-label="Hạn" type="date" className={input} value={t.due} onChange={function(e) { setTask(i, j, { due: e.target.value }); }} />
                        <button className={btn} aria-label="Xóa việc" onClick={function() { setPerson(i, { tasks: p.tasks.filter(function(_, k) { return k !== j; }) }); }}>✕</button>
                      </div>
                    );
                  })}
                </div>
              );
            })}
            <AddTask onAdd={function(group, text) { setPerson(i, { tasks: p.tasks.concat({ id: 'n' + Date.now().toString(36) + p.tasks.length, group: group, text: text, target: 0, count: 0, due: '', done: false, note: '' }) }); }} groups={groups} />
          </section>
        );
      })}

      <datalist id="bk-staff">{staff.map(function(s) { return <option key={s} value={s} />; })}</datalist>
      <div className="flex flex-wrap items-center gap-3">
        <button className={btn} onClick={function() { change(Object.assign({}, plan, { people: plan.people.concat(bkNewPerson('')) })); }}>+ Thêm người booking</button>
        <button className={primary} disabled={saving || dup} onClick={save}>{saving ? 'Đang lưu...' : 'Lưu mục tiêu và đầu việc'}</button>
        {dup && <span className="text-xs text-amber-300">Tên không được để trống hoặc trùng nhau.</span>}
        {saved && <span className="text-sm text-emerald-400">Đã lưu.</span>}
        {error && <span role="alert" className="text-sm text-red-400">{error}</span>}
      </div>
    </div>
  );
}

function AddTask({ onAdd, groups }: { onAdd: (group: string, text: string) => void; groups: string[] }) {
  const [group, setGroup] = useState('');
  const [text, setText] = useState('');
  return (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      <input aria-label="Nhóm việc" list="bk-groups" className={input + ' w-48'} placeholder="Nhóm việc" value={group} onChange={function(e) { setGroup(e.target.value); }} />
      <datalist id="bk-groups">{groups.map(function(g) { return <option key={g} value={g} />; })}</datalist>
      <input aria-label="Việc mới" className={input + ' flex-1 min-w-[16rem]'} placeholder="Thêm đầu việc mới" value={text} onChange={function(e) { setText(e.target.value); }} />
      <button className={btn} disabled={text.trim().length < 5} onClick={function() { onAdd(group.trim(), text.trim()); setText(''); }}>+ Thêm việc</button>
    </div>
  );
}
