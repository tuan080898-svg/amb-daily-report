'use client';

import { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { useAppState } from '@/lib/store';
import { getSkuProducts, subscribeSkuMap } from '@/lib/sku';
import { Shop } from '@/lib/types';
import {
  computeTrends, monthsWithData, prevMonthOf, isDrop, isRise, changeLabel,
  loadThreshold, DEFAULT_THRESHOLD, ProductTrend,
} from '@/lib/biendong';

var TOP = 5;

// Cảnh báo trên Tổng quan: sản phẩm tăng / giảm của tháng mới nhất có dữ liệu so với tháng trước
export default function ProductTrendAlert({ shops }: { shops: Shop[] }) {
  const { skuImports } = useAppState();
  const [threshold, setThreshold] = useState(DEFAULT_THRESHOLD);
  useEffect(function() { setThreshold(loadThreshold()); }, []);
  const [skuVer, setSkuVer] = useState(0);
  useEffect(function() { return subscribeSkuMap(function() { setSkuVer(function(v) { return v + 1; }); }); }, []);

  const data = useMemo(function() {
    var ids = new Set(shops.map(function(s) { return s.id; }));
    var imports = skuImports.filter(function(i) { return ids.has(i.shopId); });
    var month = monthsWithData(imports)[0];
    if (!month) return null;
    return { month: month, result: computeTrends(imports, month, threshold, getSkuProducts) };
  }, [shops, skuImports, threshold, skuVer]);

  if (!data) return null;
  const drops = data.result.products.filter(isDrop);
  const rises = data.result.products.filter(isRise);
  const monthNo = Number(data.month.slice(5, 7));
  const prevNo = Number(prevMonthOf(data.month).slice(5, 7));
  const skipped = data.result.skipped.length;

  return (
    <div className="bg-slate-900 border border-slate-700/50 rounded-xl p-4 mb-4 md:mb-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h2 className="font-semibold text-gray-100 text-sm md:text-base">Sản phẩm tăng / giảm: tháng {monthNo} so tháng {prevNo}</h2>
          <p className="text-[11px] text-gray-500 mt-0.5">
            So cùng ngày {data.result.compared.length} shop
            {skipped > 0 && <span className="text-amber-400"> · {skipped} shop thiếu file, chưa so</span>}
          </p>
        </div>
        <Link href="/reports/analytics?tab=bien-dong" className="text-xs text-blue-400 hover:text-blue-300">Xem chi tiết →</Link>
      </div>
      {data.result.compared.length === 0 ? (
        <p className="text-sm text-gray-500">Chưa đủ dữ liệu hai tháng để so sánh.</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <TrendList title="Giảm" rows={drops} color="text-red-400" dot="bg-red-500" />
          <TrendList title="Tăng" rows={rises} color="text-emerald-400" dot="bg-emerald-500" />
        </div>
      )}
    </div>
  );
}

function TrendList({ title, rows, color, dot }: { title: string; rows: ProductTrend[]; color: string; dot: string }) {
  return (
    <div>
      <div className="flex items-center gap-2 mb-2">
        <div className={'w-2 h-2 rounded-full ' + dot} />
        <h3 className={'text-xs font-semibold uppercase tracking-wider ' + color}>{title} ({rows.length})</h3>
      </div>
      {rows.length === 0 && <p className="text-xs text-gray-500">Không có sản phẩm nào vượt ngưỡng</p>}
      <div className="space-y-2">
        {rows.slice(0, TOP).map(function(p) {
          return (
            <div key={p.product} className="flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <p className="text-xs text-gray-200 truncate" title={p.product}>{p.product}</p>
                <p className="text-[10px] text-gray-500">{p.prev.toLocaleString('vi-VN')} → {p.cur.toLocaleString('vi-VN')}</p>
              </div>
              <span className={'text-xs font-bold shrink-0 ' + color}>{changeLabel(p)}</span>
            </div>
          );
        })}
        {rows.length > TOP && <p className="text-[11px] text-gray-500">+{rows.length - TOP} sản phẩm khác</p>}
      </div>
    </div>
  );
}
