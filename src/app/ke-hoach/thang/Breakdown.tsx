'use client';

import { useState } from 'react';
import { formatCurrency, getDayType, getMktForDate, getTargetForDate } from '@/lib/utils';
import { khtBreakdown, khtDays, type KhtGroup } from '@/lib/ke-hoach-thang';
import { khnMoney } from '@/lib/ke-hoach-ngay';
import type { MonthlyPlan } from '@/lib/types';
import { input } from '../ui';

export interface AdsInputs { adsRegular: string; adsDouble: string; adsFixed: string }

const WEEKDAY = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

// Phân bổ của một shop: mỗi loại ngày một thẻ gồm doanh số một ngày, chi phí MKT một ngày và ô % MKT.
export default function Breakdown({ plan, inputs, base, onChange }: { plan: MonthlyPlan | null; inputs: AdsInputs; base: string; onChange: (patch: Partial<AdsInputs>) => void }) {
  const [all, setAll] = useState(false);
  const groups = plan ? khtBreakdown(plan) : [];
  const total = groups.reduce(function(s, g) { return { target: s.target + g.target, mkt: s.mkt + g.mkt }; }, { target: 0, mkt: 0 });
  const month = plan ? Number(plan.month.slice(5, 7)) : 0;
  const pick = function(test: (g: KhtGroup) => boolean) { return groups.filter(test); };
  const cards: Array<{ key: keyof AdsInputs; title: string; groups: KhtGroup[] }> = [
    { key: 'adsRegular', title: 'Ngày thường', groups: pick(function(g) { return g.label === 'Ngày thường'; }) },
    { key: 'adsDouble', title: month ? 'Sale đôi ' + month + '/' + month : 'Sale đôi', groups: pick(function(g) { return g.label.startsWith('Sale đôi'); }) },
    { key: 'adsFixed', title: 'Sale ngày 15 và 25', groups: pick(function(g) { return /^Sale \d/.test(g.label); }) },
  ];
  const campaigns = pick(function(g) { return g.label.startsWith('Chiến dịch'); });

  return (
    <div className="space-y-3">
      <div className="grid gap-3 md:grid-cols-3">
        {cards.map(function(c) {
          const first = c.groups[0];
          const days = c.groups.reduce(function(s, g) { return s + g.dates.length; }, 0);
          const mkt = c.groups.reduce(function(s, g) { return s + g.mkt; }, 0);
          return (
            <div key={c.key} className="rounded-xl border border-slate-700 bg-slate-900 p-4">
              <div className="flex items-baseline justify-between gap-2">
                <h4 className="text-sm font-bold text-white">{c.title}</h4>
                <span className="text-xs text-slate-400">{days} ngày</span>
              </div>
              {first ? (
                <dl className="mt-3 space-y-2">
                  <div><dt className="text-xs text-slate-400">Doanh số mỗi ngày</dt><dd className="text-xl font-bold text-white">{formatCurrency(first.perDayTarget)}</dd></div>
                  <div><dt className="text-xs text-slate-400">Chi phí MKT mỗi ngày</dt><dd className="text-xl font-bold text-amber-300">{formatCurrency(first.perDayMkt)}</dd></div>
                </dl>
              ) : <p className="mt-3 text-sm text-slate-500">Chưa có số.</p>}
              <label className="mt-3 flex items-center justify-between gap-2 border-t border-slate-800 pt-3 text-sm text-slate-300">
                % MKT
                <input className={input + ' w-24 text-right'} inputMode="decimal" placeholder={base || '0'} value={inputs[c.key]}
                  onChange={function(e) { onChange({ [c.key]: e.target.value.replace(/[^\d.,]/g, '').slice(0, 5) }); }} />
              </label>
              {first && <p className="mt-2 text-xs text-slate-400">Cả tháng loại ngày này: MKT {khnMoney(mkt)}</p>}
            </div>
          );
        })}
      </div>

      <p className="text-xs text-slate-400">Ô % MKT để trống thì dùng % chung của shop ({base || '0'}%). Sửa “MKT %” ở dòng shop khi cả ba ô đã điền sẽ áp một % cho mọi ngày.</p>

      {!plan ? <p className="text-sm text-amber-300">Nhập mục tiêu doanh số của shop để xem phân bổ.</p> : (
        <>
          {campaigns.length > 0 && (
            <ul className="rounded-xl border border-slate-700 divide-y divide-slate-800">
              {campaigns.map(function(g) {
                return <li key={g.label} className="flex flex-wrap justify-between gap-2 px-4 py-2 text-sm"><span className="font-semibold text-white">{g.label}</span><span className="text-slate-300">Doanh số {formatCurrency(g.perDayTarget)} · MKT <span className="text-amber-300">{formatCurrency(g.perDayMkt)}</span></span></li>;
              })}
            </ul>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-800/60 px-4 py-3 text-sm">
            <span className="text-white font-semibold">Cả tháng: doanh số {formatCurrency(total.target)} · MKT <span className="text-amber-300">{formatCurrency(total.mkt)}</span> ({total.target > 0 ? (total.mkt / total.target * 100).toFixed(1).replace('.', ',') : 0}%)</span>
            <button className="text-blue-300 underline" aria-expanded={all} onClick={function() { setAll(!all); }}>{all ? 'Ẩn từng ngày' : 'Xem từng ngày trong tháng'}</button>
          </div>
          {all && (
            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full text-sm">
                <thead><tr className="text-xs text-slate-400 bg-slate-800/60"><th className="text-left px-4 py-2">Ngày</th><th className="text-right px-3">Doanh số</th><th className="text-right px-4">Chi phí MKT</th></tr></thead>
                <tbody>
                  {khtDays(plan.month).map(function(d) {
                    const sale = getDayType(d) !== 'regular';
                    return (
                      <tr key={d} className={'border-t border-slate-800 ' + (sale ? 'bg-amber-500/10' : 'odd:bg-slate-950/40')}>
                        <td className="px-4 py-2 text-slate-200 whitespace-nowrap">{WEEKDAY[new Date(d + 'T00:00:00Z').getUTCDay()]} {d.slice(8, 10)}/{d.slice(5, 7)}{sale && <span className="ml-2 text-xs text-amber-300">Sale</span>}</td>
                        <td className="text-right px-3 text-white">{formatCurrency(getTargetForDate(d, plan))}</td>
                        <td className="text-right px-4 text-amber-300">{formatCurrency(getMktForDate(d, plan))}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
