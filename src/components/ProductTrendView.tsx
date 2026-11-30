'use client';

import { useState, useMemo, useEffect, Fragment } from 'react';
import { useAppState } from '@/lib/store';
import { getSkuProducts, subscribeSkuMap } from '@/lib/sku';
import { Channel } from '@/lib/types';
import {
  computeTrends, monthsWithData, prevMonthOf, isDrop, isRise, changeLabel, dayRanges,
  loadThreshold, saveThreshold, DEFAULT_THRESHOLD, ProductTrend,
} from '@/lib/biendong';

function monthLabel(m: string): string {
  return 'Tháng ' + Number(m.slice(5, 7)) + '/' + m.slice(0, 4);
}

var SELECT_CLASS = 'px-3 py-2 border border-slate-600 rounded-lg text-sm bg-slate-800 text-gray-200';

export default function ProductTrendView() {
  const { currentUser, shops, skuImports, getUserShops } = useAppState();
  const userShops = useMemo(function() {
    return currentUser ? getUserShops(currentUser.id) : [];
  }, [currentUser, getUserShops]);

  const [region, setRegion] = useState<'all' | 'HN' | 'HCM'>('all');
  const [channel, setChannel] = useState<Channel | 'all'>('all');
  const [shopId, setShopId] = useState('all');
  const [pickedMonth, setPickedMonth] = useState('');
  const [threshold, setThreshold] = useState(DEFAULT_THRESHOLD);
  const [showAll, setShowAll] = useState(false);

  useEffect(function() { setThreshold(loadThreshold()); }, []);

  const [skuVer, setSkuVer] = useState(0);
  useEffect(function() { return subscribeSkuMap(function() { setSkuVer(function(v) { return v + 1; }); }); }, []);

  const areaShops = useMemo(function() {
    return userShops.filter(function(s) {
      return (region === 'all' || s.region === region) && (channel === 'all' || s.channel === channel);
    });
  }, [userShops, region, channel]);

  const imports = useMemo(function() {
    var ids = new Set(areaShops.filter(function(s) { return shopId === 'all' || s.id === shopId; }).map(function(s) { return s.id; }));
    return skuImports.filter(function(i) { return ids.has(i.shopId); });
  }, [skuImports, areaShops, shopId]);

  const months = useMemo(function() { return monthsWithData(imports); }, [imports]);
  const month = months.indexOf(pickedMonth) >= 0 ? pickedMonth : (months[0] || '');

  const result = useMemo(function() {
    return month ? computeTrends(imports, month, threshold, getSkuProducts) : null;
  }, [imports, month, threshold, skuVer]);

  function shopName(id: string): string {
    return shops.find(function(s) { return s.id === id; })?.name || id;
  }

  function updateThreshold(key: 'pct' | 'minQty', value: string) {
    var next = { ...threshold, [key]: Math.max(0, Number(value) || 0) };
    setThreshold(next);
    saveThreshold(next);
  }

  const drops = result ? result.products.filter(isDrop) : [];
  const rises = result ? result.products.filter(isRise) : [];
  const prevMonth = month ? prevMonthOf(month) : '';
  const hasCompare = !!result && result.compared.length > 0;
  // Các shop so cùng một dải ngày thì ghi gọn một dòng
  const sharedDays = hasCompare && result!.compared.every(function(c) { return dayRanges(c.days) === dayRanges(result!.compared[0].days); })
    ? dayRanges(result!.compared[0].days)
    : null;

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <div className="mb-4">
        <h1 className="text-2xl font-bold text-gray-100">Biến động sản phẩm</h1>
        <p className="text-sm text-gray-500 mt-1">
          {month ? monthLabel(month) + ' so với ' + monthLabel(prevMonth).toLowerCase() + ', tính theo số lượng bán' : 'So số lượng bán tháng này với tháng trước'}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-4">
        {months.length > 0 && (
          <select value={month} onChange={function(e) { setPickedMonth(e.target.value); }} className={SELECT_CLASS}>
            {months.map(function(m) { return <option key={m} value={m}>{monthLabel(m)}</option>; })}
          </select>
        )}
        <select value={region} onChange={function(e) { setRegion(e.target.value as 'all' | 'HN' | 'HCM'); setShopId('all'); }} className={SELECT_CLASS}>
          <option value="all">Tất cả khu vực</option>
          <option value="HCM">Khu vực HCM</option>
          <option value="HN">Khu vực HN</option>
        </select>
        <select value={channel} onChange={function(e) { setChannel(e.target.value as Channel | 'all'); setShopId('all'); }} className={SELECT_CLASS}>
          <option value="all">Tất cả kênh</option>
          <option value="Shopee">Shopee</option>
          <option value="TikTok">TikTok</option>
        </select>
        <select value={shopId} onChange={function(e) { setShopId(e.target.value); }} className={SELECT_CLASS}>
          <option value="all">Tất cả shop</option>
          {areaShops.map(function(s) { return <option key={s.id} value={s.id}>{s.name}</option>; })}
        </select>
        <label className="flex items-center gap-2 text-xs text-gray-400">
          Báo khi lệch từ
          <input type="number" min={0} value={threshold.pct} onChange={function(e) { updateThreshold('pct', e.target.value); }}
            className="w-16 px-2 py-1.5 border border-slate-600 rounded-lg text-sm bg-slate-800 text-gray-200" />
          % và
          <input type="number" min={0} value={threshold.minQty} onChange={function(e) { updateThreshold('minQty', e.target.value); }}
            className="w-16 px-2 py-1.5 border border-slate-600 rounded-lg text-sm bg-slate-800 text-gray-200" />
          sản phẩm
        </label>
      </div>

      {!result && (
        <p className="text-center py-12 text-gray-500 text-sm">Chưa có dữ liệu SKU. Dữ liệu xuất hiện khi nhập file đơn hàng ở trang Nhập báo cáo.</p>
      )}

      {result && !hasCompare && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4 text-sm text-amber-300">
          Chưa so được: không shop nào có dữ liệu cùng ngày ở cả {monthLabel(prevMonth).toLowerCase()} và {monthLabel(month).toLowerCase()}. Hãy nhập thêm file đơn hàng của tháng còn thiếu.
        </div>
      )}

      {result && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-700/50 rounded-xl p-4 text-xs text-gray-400 space-y-1">
            {hasCompare && (
              <p>
                So cùng kỳ {result.compared.length} shop
                {sharedDays ? ', ngày ' + sharedDays + ' của mỗi tháng.' : ', mỗi shop chỉ tính những ngày có dữ liệu ở cả hai tháng.'}
              </p>
            )}
            {hasCompare && !sharedDays && (
              <details>
                <summary className="cursor-pointer text-blue-400">Xem ngày được so của từng shop</summary>
                <ul className="mt-1 space-y-0.5">
                  {result.compared.map(function(c) { return <li key={c.shopId}>{shopName(c.shopId)}: ngày {dayRanges(c.days)}</li>; })}
                </ul>
              </details>
            )}
            {result.skipped.length > 0 && (
              <p className="text-amber-400">
                Không đem so {result.skipped.length} shop do thiếu file: {result.skipped.map(function(c) {
                  return shopName(c.shopId) + ' (' + (c.curDays === 0 ? 'thiếu ' + monthLabel(month).toLowerCase() : c.prevDays === 0 ? 'thiếu ' + monthLabel(prevMonth).toLowerCase() : 'hai tháng không trùng ngày') + ')';
                }).join(', ')}
              </p>
            )}
          </div>

          {hasCompare && (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <TrendTable title="Sản phẩm giảm" tone="down" rows={drops} shopName={shopName} />
                <TrendTable title="Sản phẩm tăng" tone="up" rows={rises} shopName={shopName} />
              </div>
              <button onClick={function() { setShowAll(!showAll); }} className="text-sm text-blue-400 hover:text-blue-300">
                {showAll ? 'Ẩn bảng tất cả sản phẩm' : 'Xem tất cả ' + result.products.length + ' sản phẩm'}
              </button>
              {showAll && <TrendTable title="Tất cả sản phẩm" tone="all" rows={result.products} shopName={shopName} />}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function TrendTable({ title, tone, rows, shopName }: {
  title: string;
  tone: 'down' | 'up' | 'all';
  rows: ProductTrend[];
  shopName: (id: string) => string;
}) {
  const [open, setOpen] = useState('');
  const border = tone === 'down' ? 'border-red-500/30' : tone === 'up' ? 'border-emerald-500/30' : 'border-slate-700/50';
  const heading = tone === 'down' ? 'text-red-400' : tone === 'up' ? 'text-emerald-400' : 'text-gray-100';

  return (
    <div className={'bg-slate-900 border rounded-xl overflow-hidden self-start ' + border}>
      <div className="px-4 py-3 border-b border-slate-700/50">
        <h2 className={'font-semibold text-sm ' + heading}>{title} ({rows.length})</h2>
        {rows.length > 0 && <p className="text-[11px] text-gray-500 mt-0.5">Bấm vào sản phẩm để xem shop nào làm thay đổi</p>}
      </div>
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-gray-500">Không có sản phẩm nào vượt ngưỡng</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-800/80 text-xs text-gray-400">
                <th className="text-left px-4 py-2 font-medium">Sản phẩm</th>
                <th className="text-right px-2 py-2 font-medium">Tháng trước</th>
                <th className="text-right px-2 py-2 font-medium">Tháng này</th>
                <th className="text-right px-4 py-2 font-medium">Thay đổi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {rows.map(function(p) {
                const color = p.delta < 0 ? 'text-red-400' : p.delta > 0 ? 'text-emerald-400' : 'text-gray-400';
                return (
                  <Fragment key={p.product}>
                    <tr className="hover:bg-slate-800/50 cursor-pointer" onClick={function() { setOpen(open === p.product ? '' : p.product); }}>
                      <td className="px-4 py-2.5">
                        <button type="button" aria-expanded={open === p.product} className="text-left text-gray-200">{p.product}</button>
                      </td>
                      <td className="px-2 py-2.5 text-right text-gray-400">{p.prev.toLocaleString('vi-VN')}</td>
                      <td className="px-2 py-2.5 text-right text-gray-200">{p.cur.toLocaleString('vi-VN')}</td>
                      <td className={'px-4 py-2.5 text-right whitespace-nowrap ' + color}>
                        <span className="font-semibold">{changeLabel(p)}</span>
                        <span className="block text-[11px]">{(p.delta > 0 ? '+' : '') + p.delta.toLocaleString('vi-VN')}</span>
                      </td>
                    </tr>
                    {open === p.product && p.shops.map(function(s) {
                      const d = s.cur - s.prev;
                      return (
                        <tr key={s.shopId} className="bg-slate-950/60 text-xs">
                          <td className="pl-8 pr-4 py-1.5 text-gray-400">{shopName(s.shopId)}</td>
                          <td className="px-2 py-1.5 text-right text-gray-500">{s.prev.toLocaleString('vi-VN')}</td>
                          <td className="px-2 py-1.5 text-right text-gray-400">{s.cur.toLocaleString('vi-VN')}</td>
                          <td className={'px-4 py-1.5 text-right ' + (d < 0 ? 'text-red-400' : d > 0 ? 'text-emerald-400' : 'text-gray-500')}>{(d > 0 ? '+' : '') + d.toLocaleString('vi-VN')}</td>
                        </tr>
                      );
                    })}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
