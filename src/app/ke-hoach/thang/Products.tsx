'use client';

import { useMemo, useState } from 'react';
import { useAppState } from '@/lib/store';
import { aggregateProducts } from '@/lib/sku';
import type { MonthlyPlanNote } from '@/lib/types';

const MAX_PICK = 5;

// Sản phẩm chủ lực của một shop trong tháng: chọn tối đa 5 từ danh sách bán nhiều tháng trước.
export default function Products({ shopId, month, prevMonth, growth }: { shopId: string; month: string; prevMonth: string; growth: number }) {
  const { currentUser, skuImports, monthlyPlanNotes, saveMonthlyPlanNote } = useAppState();
  const note = monthlyPlanNotes.find(function(n) { return n.shopId === shopId && n.month === month; });

  const sold = useMemo(function() {
    // Các lần nhập có thể chồng ngày: mỗi ngày chỉ lấy bản nhập mới nhất
    const byDate: Record<string, { at: string; codes: string[] }> = {};
    skuImports.forEach(function(imp) {
      if (imp.shopId !== shopId) return;
      Object.keys(imp.dailySku).forEach(function(d) {
        if (d.startsWith(prevMonth) && (!byDate[d] || imp.importedAt > byDate[d].at)) byDate[d] = { at: imp.importedAt, codes: imp.dailySku[d] };
      });
    });
    return aggregateProducts(Object.values(byDate).reduce(function(a, x) { return a.concat(x.codes); }, [] as string[])).slice(0, 12);
  }, [skuImports, shopId, prevMonth]);

  const [picks, setPicks] = useState<Record<string, string>>(function() {
    const o: Record<string, string> = {};
    (note?.productTargets || []).forEach(function(p) { if (p.targetQty > 0) o[p.product] = String(p.targetQty); });
    return o;
  });
  const [saved, setSaved] = useState(false);

  const names = Array.from(new Set(Object.keys(picks).concat(sold.map(function(p) { return p.product; }))));
  const count = Object.keys(picks).length;
  const qtyOf = function(name: string) { return sold.find(function(p) { return p.product === name; })?.totalQuantity || 0; };
  const invalid = Object.values(picks).some(function(v) { return !(Number(v) > 0); });

  if (!names.length) return <p className="text-xs text-amber-400">Chưa có dữ liệu sản phẩm tháng trước của shop này (cần nộp file đơn ở trang Nhập báo cáo).</p>;

  function toggle(name: string) {
    setSaved(false);
    setPicks(function(old) {
      const next = Object.assign({}, old);
      if (next[name] !== undefined) delete next[name];
      else next[name] = String(Math.max(1, Math.round(qtyOf(name) * growth)));
      return next;
    });
  }

  function save() {
    if (!currentUser) return;
    const full: MonthlyPlanNote = {
      id: note?.id || ('mpn-' + shopId + '-' + month), shopId: shopId, month: month,
      strategy: note?.strategy || '', productFocus: note?.productFocus || '', promoPlan: note?.promoPlan || '',
      productTargets: Object.keys(picks).map(function(name) {
        const old = note?.productTargets.find(function(p) { return p.product === name; });
        return { product: name, prevQty: qtyOf(name) || old?.prevQty || 0, prevRevenue: old?.prevRevenue || 0, targetQty: Math.round(Number(picks[name])), targetRevenue: old?.targetRevenue || 0 };
      }),
      createdBy: note?.createdBy || currentUser.id, createdAt: note?.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString(),
    };
    saveMonthlyPlanNote(full);
    setSaved(true);
  }

  return (
    <div className="space-y-2">
      <p className="text-xs text-gray-500">Chọn tối đa {MAX_PICK} sản phẩm chủ lực và số lượng cần bán trong tháng ({count}/{MAX_PICK}).</p>
      <ul className="grid gap-1 md:grid-cols-2">
        {names.map(function(name) {
          const on = picks[name] !== undefined;
          return (
            <li key={name} className="flex items-center gap-2 text-sm">
              <label className="flex items-center gap-2 min-w-0 flex-1">
                <input type="checkbox" checked={on} disabled={!on && count >= MAX_PICK} onChange={function() { toggle(name); }} />
                <span className="truncate text-gray-200" title={name}>{name}</span>
              </label>
              <span className="text-xs text-gray-500 shrink-0">tháng trước {qtyOf(name)}</span>
              {on && <input aria-label={'Số lượng cần bán ' + name} inputMode="numeric" value={picks[name]} onChange={function(e) { const v = e.target.value.replace(/\D/g, ''); setSaved(false); setPicks(function(o) { return Object.assign({}, o, { [name]: v }); }); }}
                className="w-24 px-2 py-1 border border-slate-600 rounded text-right text-sm bg-slate-800 text-gray-100" />}
            </li>
          );
        })}
      </ul>
      <button onClick={save} disabled={invalid} className="px-4 py-1.5 border border-slate-600 rounded-lg text-xs font-semibold text-gray-200 hover:bg-slate-800 disabled:opacity-40">{saved ? '✓ Đã lưu sản phẩm' : 'Lưu sản phẩm chủ lực'}</button>
    </div>
  );
}
