'use client';

import { useState } from 'react';
import { formatCurrency, getDayType, getMktForDate, getTargetForDate } from '@/lib/utils';
import { khtBreakdown, khtDays } from '@/lib/ke-hoach-thang';
import type { MonthlyPlan } from '@/lib/types';

export interface AdsInputs { adsRegular: string; adsDouble: string; adsFixed: string }

const WEEKDAY = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const pct = function(mkt: number, target: number) { return target > 0 ? (mkt / target * 100).toFixed(1).replace('.', ',') + '%' : '—'; };

// Phân bổ doanh số và chi phí MKT của một shop theo ngày thường, ngày sale đôi, ngày 15, ngày 25.
export default function Breakdown({ plan, inputs, base, onChange }: { plan: MonthlyPlan | null; inputs: AdsInputs; base: string; onChange: (patch: Partial<AdsInputs>) => void }) {
  const [all, setAll] = useState(false);
  const groups = plan ? khtBreakdown(plan) : [];
  const total = groups.reduce(function(s, g) { return { target: s.target + g.target, mkt: s.mkt + g.mkt }; }, { target: 0, mkt: 0 });
  const fields: Array<[keyof AdsInputs, string]> = [['adsRegular', 'Ngày thường'], ['adsDouble', 'Sale đôi'], ['adsFixed', 'Sale 15 và 25']];

  return (
    <div className="rounded-lg border border-slate-700/50 bg-slate-800/40 p-3 space-y-3">
      <div className="flex flex-wrap gap-3 items-end">
        <p className="text-xs text-gray-400 basis-full">% chi phí MKT trên doanh số cho từng loại ngày. Để trống thì dùng % chung của shop ({base || '0'}%). Sửa ô “MKT chung” khi cả ba ô đã điền sẽ áp một % cho mọi ngày.</p>
        {fields.map(function(f) {
          return (
            <label key={f[0]} className="text-xs text-gray-400">{f[1]} (%)
              <input className="block mt-1 w-24 px-3 py-2 border border-slate-600 rounded-lg text-sm text-right bg-slate-800 text-gray-100 placeholder-gray-600" inputMode="decimal" placeholder={base || '0'}
                value={inputs[f[0]]} onChange={function(e) { onChange({ [f[0]]: e.target.value.replace(/[^\d.,]/g, '').slice(0, 5) }); }} />
            </label>
          );
        })}
      </div>

      {!plan ? <p className="text-sm text-amber-400">Nhập mục tiêu doanh số của shop để xem phân bổ theo ngày.</p> : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-gray-500 border-b border-slate-700/50">
                  <th className="text-left py-2 pr-2">Loại ngày</th><th className="text-right px-2">Số ngày</th>
                  <th className="text-right px-2">Doanh số / ngày</th><th className="text-right px-2">MKT / ngày</th><th className="text-right px-2">% MKT</th>
                  <th className="text-right px-2">Tổng doanh số</th><th className="text-right pl-2">Tổng MKT</th>
                </tr>
              </thead>
              <tbody>
                {groups.map(function(g) {
                  return (
                    <tr key={g.label} className="border-b border-slate-800 text-gray-100 whitespace-nowrap">
                      <td className="py-2 pr-2 font-medium">{g.label}</td><td className="text-right px-2 text-gray-400">{g.dates.length}</td>
                      <td className="text-right px-2">{formatCurrency(g.perDayTarget)}</td><td className="text-right px-2 text-amber-300">{formatCurrency(g.perDayMkt)}</td>
                      <td className="text-right px-2 text-gray-400">{pct(g.perDayMkt, g.perDayTarget)}</td>
                      <td className="text-right px-2">{formatCurrency(g.target)}</td><td className="text-right pl-2 text-amber-300">{formatCurrency(g.mkt)}</td>
                    </tr>
                  );
                })}
                <tr className="font-bold text-white whitespace-nowrap">
                  <td className="py-2 pr-2">Cả tháng</td><td className="text-right px-2">{khtDays(plan.month).length}</td><td /><td />
                  <td className="text-right px-2">{pct(total.mkt, total.target)}</td>
                  <td className="text-right px-2">{formatCurrency(total.target)}</td><td className="text-right pl-2 text-amber-300">{formatCurrency(total.mkt)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <button className="text-sm text-blue-400 underline" aria-expanded={all} onClick={function() { setAll(!all); }}>{all ? 'Ẩn từng ngày' : 'Xem từng ngày trong tháng'}</button>
          {all && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-xs text-gray-500 border-b border-slate-700/50"><th className="text-left py-2">Ngày</th><th className="text-right px-2">Doanh số</th><th className="text-right pl-2">Chi phí MKT</th></tr></thead>
                <tbody>
                  {khtDays(plan.month).map(function(d) {
                    const sale = getDayType(d) !== 'regular';
                    return (
                      <tr key={d} className={'border-b border-slate-800 ' + (sale ? 'bg-amber-500/10' : '')}>
                        <td className="py-1.5 text-gray-200">{WEEKDAY[new Date(d + 'T00:00:00Z').getUTCDay()]} {d.slice(8, 10)}/{d.slice(5, 7)}{sale && <span className="ml-2 text-xs text-amber-300">Sale</span>}</td>
                        <td className="text-right px-2 text-gray-100">{formatCurrency(getTargetForDate(d, plan))}</td>
                        <td className="text-right pl-2 text-amber-300">{formatCurrency(getMktForDate(d, plan))}</td>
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
