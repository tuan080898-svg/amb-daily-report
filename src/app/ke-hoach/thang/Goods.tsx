'use client';

import { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { useAppState } from '@/lib/store';
import { dbGetCanhBao } from '@/lib/db';
import { getAllSkuCodes, getSkuProducts, subscribeSkuMap } from '@/lib/sku';
import type { CbReport } from '@/lib/canhbao';
import { khhBuild, khhKnownBuy, khhPrevMonth, KHH_KHO, type KhhMap, type KhhRow, type KhhStatus, type KhhStock } from '@/lib/ke-hoach-hang';
import { khtPlanTotals } from '@/lib/ke-hoach-thang';
import { khnMoney, khnShortDate, khnToday } from '@/lib/ke-hoach-ngay';
import { CellLabel, Chip, Segmented, Stat, btn, card, input, type Tone } from '../ui';

const COLS = 'lg:grid-cols-[minmax(0,1.6fr)_repeat(2,minmax(0,0.9fr))_78px_repeat(4,minmax(0,0.85fr))_104px]';
const STATUS: Record<KhhStatus, { text: string; tone: Tone }> = {
  'gap': { text: 'Nhập gấp', tone: 'bad' }, 'nhap': { text: 'Cần nhập', tone: 'warn' }, 'chua-ton': { text: 'Chưa có tồn', tone: 'info' }, 'du': { text: 'Đủ hàng', tone: 'good' },
};
const KHO_NAME = { HN: 'Kho Hà Nội', HCM: 'Kho HCM' };
const num = function(n: number | null) { return n === null ? '—' : Math.round(n).toLocaleString('vi-VN'); };
const parsePct = function(s: string): number | null { const n = Number(s.replace(',', '.')); return s.trim() !== '' && isFinite(n) && n >= -100 && n <= 500 ? n : null; };

// Tổng công ty: bán tháng trước theo sản phẩm, dự báo theo % tăng trưởng, tồn cần có và số cần nhập.
export default function Goods({ month }: { month: string }) {
  const { shops, reports, monthlyPlans, skuImports, pnlImports, pnlImportsLoaded, ensurePnlImports } = useAppState();
  const today = khnToday();
  const prev = khhPrevMonth(month);
  const [stockData, setStockData] = useState<CbReport | null>(null);
  const [stockError, setStockError] = useState('');
  const [ver, setVer] = useState(0);
  const [growthText, setGrowthText] = useState<string | null>(null);
  const [own, setOwn] = useState<Record<string, string>>({});
  const [safety, setSafety] = useState('7');
  const [filter, setFilter] = useState<'all' | 'buy' | 'gap' | 'chua-ton'>('all');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(30);
  const [open, setOpen] = useState('');

  useEffect(function() { ensurePnlImports(); }, [ensurePnlImports]);
  useEffect(function() { return subscribeSkuMap(function() { setVer(function(v) { return v + 1; }); }); }, []);
  useEffect(function() {
    let alive = true;
    dbGetCanhBao().then(function(r) { if (alive) setStockData(r); }).catch(function(e) { if (alive) setStockError(e instanceof Error ? e.message : String(e)); });
    return function() { alive = false; };
  }, []);

  // Mã trên file đơn -> sản phẩm gốc; bỏ dấu chấm thừa cuối mã và không phân biệt hoa thường
  const mapping: KhhMap = useMemo(function() {
    const upper = new Map<string, string>();
    if (ver >= 0) getAllSkuCodes().forEach(function(c) { upper.set(c.trim().toUpperCase(), c); });
    return function(raw: string) {
      const clean = raw.trim().replace(/\.+$/, '').trim();
      const real = upper.get(raw.trim().toUpperCase()) || upper.get(clean.toUpperCase());
      return real ? getSkuProducts(real) : [];
    };
  }, [ver]);

  // Doanh số cả công ty tháng trước (báo cáo ngày) và mục tiêu tháng kế hoạch
  const prevRevenue = reports.filter(function(r) { return r.date.startsWith(prev); }).reduce(function(s, r) { return s + r.actualRevenue; }, 0);
  const target = monthlyPlans.filter(function(p) { return p.month === month; }).reduce(function(s, p) { return s + khtPlanTotals(p).target; }, 0);
  const suggested = prevRevenue > 0 && target > 0 ? Math.round((target / prevRevenue - 1) * 100) : null;
  const growthValue = growthText !== null ? growthText : String(suggested ?? 10);
  const growth = parsePct(growthValue);
  const safetyDays = /^\d{1,3}$/.test(safety) ? Number(safety) : null;

  const stock: KhhStock[] = useMemo(function() {
    if (!stockData) return [];
    const end = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
    return stockData.rows.map(function(r) {
      // Chỉ tính lô hàng về trước hết tháng kế hoạch
      const incoming = stockData.incoming.filter(function(i) { return i.product === r.product && i.kho === r.kho && i.eta <= end; }).reduce(function(s, i) { return s + i.qty; }, 0);
      return { product: r.product, kho: r.kho, stock: r.stock, incoming: incoming, leadDays: r.leadDays };
    });
  }, [stockData, month]);

  const growthBy: Record<string, number> = {};
  Object.keys(own).forEach(function(p) { const v = parsePct(own[p]); if (v !== null) growthBy[p] = v; });
  const ready = !!stockData && growth !== null && safetyDays !== null;
  const result = ready ? khhBuild({
    month: month, today: today, shops: shops, skuImports: skuImports, pnlImports: pnlImports, mapping: mapping, stock: stock,
    growth: growth, growthBy: growthBy, safetyDays: safetyDays, leadDays: stockData.settings.leadDays,
  }) : null;

  const label = function(m: string) { return 'T' + Number(m.slice(5, 7)); };
  const rows = result?.rows || [];
  const needBuy = rows.filter(function(r) { return khhKnownBuy(r) > 0; });
  const urgent = rows.filter(function(r) { return r.status === 'gap'; });
  const unknown = rows.filter(function(r) { return KHH_KHO.some(function(w) { return r.kho[w].buy === null; }); });
  const q = search.trim().toLowerCase();
  const shown = rows.filter(function(r) {
    if (q && !r.product.toLowerCase().includes(q)) return false;
    if (filter === 'buy') return khhKnownBuy(r) > 0;
    if (filter === 'gap') return r.status === 'gap';
    if (filter === 'chua-ton') return unknown.includes(r);
    return true;
  });
  const sum = function(f: (r: KhhRow) => number) { return rows.reduce(function(s, r) { return s + f(r); }, 0); };

  function exportExcel() {
    if (!result) return;
    const head = ['Sản phẩm', 'Kho', 'Đã bán ' + label(prev), 'Doanh số ' + label(prev) + ' (đ)', '% tăng', 'Dự báo bán ' + label(month), 'Tồn cần có', 'Tồn hiện có', 'Đang về', 'Cần nhập', 'Trạng thái'];
    const total: Array<Array<string | number>> = [head];
    const byKho: Array<Array<string | number>> = [head];
    result.rows.forEach(function(r) {
      total.push([r.product, 'Cả công ty', r.sold, r.revenue ?? '', r.growth, r.forecast, r.need, r.stock ?? 'chưa có', r.incoming, r.buy ?? 'chưa tính được (đã biết ' + khhKnownBuy(r) + ')', STATUS[r.status].text]);
      KHH_KHO.forEach(function(w) {
        const p = r.kho[w];
        byKho.push([r.product, KHO_NAME[w], p.sold, '', r.growth, p.forecast, p.need, p.stock ?? 'chưa có', p.incoming, p.buy ?? 'chưa tính được', '']);
      });
    });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(total), 'Tong cong ty');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(byKho), 'Theo kho');
    XLSX.writeFile(wb, 'ke-hoach-hang-' + month + '.xlsx');
  }

  const warn = 'rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-100 text-sm px-4 py-3';

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label={'Doanh số cả công ty ' + label(prev)} value={prevRevenue > 0 ? khnMoney(prevRevenue) : '—'} hint="theo báo cáo ngày" />
        <Stat label={'Dự kiến ' + label(month) + ' theo % tăng'} value={prevRevenue > 0 && growth !== null ? khnMoney(prevRevenue * (1 + growth / 100)) : '—'} hint={target > 0 ? 'Mục tiêu đã giao: ' + khnMoney(target) : 'chưa giao mục tiêu tháng'} />
        <Stat label="Sản phẩm cần nhập" value={ready ? needBuy.length : '…'} tone={needBuy.length ? 'warn' : 'good'} hint={ready ? num(sum(khhKnownBuy)) + ' đơn vị hàng' : undefined} />
        <Stat label="Cần nhập gấp" value={ready ? urgent.length : '…'} tone={urgent.length ? 'bad' : 'good'} hint="hết trước khi hàng mới về" />
      </div>

      <div className={card + ' p-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-300'}>
        <label className="font-semibold text-white">% tăng trưởng so {label(prev)}
          <input className={input + ' ml-2 w-20 text-right'} inputMode="decimal" value={growthValue} onChange={function(e) { setGrowthText(e.target.value.replace(/[^\d.,-]/g, '').slice(0, 6)); }} /> %
        </label>
        <label>Tồn dự phòng<input className={input + ' ml-2 w-16 text-right'} inputMode="numeric" value={safety} onChange={function(e) { setSafety(e.target.value.replace(/\D/g, '').slice(0, 3)); }} /> ngày</label>
        {suggested !== null && <span className="text-xs text-slate-400">Theo mục tiêu đã giao: {suggested >= 0 ? '+' : ''}{suggested}%{growthText !== null && growthText !== String(suggested) && <button className="ml-2 text-blue-300 underline" onClick={function() { setGrowthText(null); }}>Dùng số này</button>}</span>}
      </div>
      {growth === null && <p className="text-sm text-red-400" role="alert">% tăng trưởng phải là số từ -100 đến 500.</p>}
      {safetyDays === null && <p className="text-sm text-red-400" role="alert">Nhập số ngày dự phòng.</p>}

      {stockError && <div role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 text-red-200 text-sm px-4 py-3">Không đọc được số tồn kho: {stockError}</div>}
      {!stockData && !stockError && <p className="text-sm text-slate-400">Đang đọc tồn kho...</p>}
      {stockData && stockData.stockStale && <div className={warn}>Số tồn {stockData.stockAt ? 'đồng bộ từ Sapo lần cuối ngày ' + khnShortDate(stockData.stockAt) : 'chưa từng đồng bộ từ Sapo'}. Đồng bộ lại trước khi đặt hàng.</div>}
      {result && (result.shopsMissing.length > 0 || result.shopsPartial.length > 0) && (
        <div className={warn}>
          {result.shopsMissing.length > 0 && <p><b>{result.shopsMissing.length} shop không có file bán hàng {label(prev)}</b> nên dự báo đang thấp hơn thực tế: {result.shopsMissing.join(', ')}.</p>}
          {result.shopsPartial.length > 0 && <p>Shop thiếu ngày (đã bù theo mức bình quân): {result.shopsPartial.map(function(s) { return s.name + ' (' + s.days + ' ngày)'; }).join(', ')}.</p>}
        </div>
      )}
      {result && result.unmapped.length > 0 && (
        <details className={warn}>
          <summary className="cursor-pointer">{result.unmapped.length} mã chưa có trong bảng quy đổi SKU ({num(result.unmapped.reduce(function(s, u) { return s + u.qty; }, 0))} lượt bán chưa được tính). Bấm để xem</summary>
          <p className="mt-2 break-words">{result.unmapped.slice(0, 60).map(function(u) { return u.code + ' (' + u.qty + ')'; }).join(', ')}</p>
        </details>
      )}

      {result && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="max-w-full overflow-x-auto"><Segmented label="Lọc sản phẩm" value={filter} onChange={function(v) { setFilter(v); setLimit(30); }} options={[
              { id: 'all', text: 'Tất cả (' + rows.length + ')' }, { id: 'buy', text: 'Cần nhập (' + needBuy.length + ')' }, { id: 'gap', text: 'Gấp (' + urgent.length + ')' }, { id: 'chua-ton', text: 'Chưa có tồn (' + unknown.length + ')' }]} /></div>
            <div className="flex gap-2">
              <input aria-label="Tìm sản phẩm" className={input + ' w-48'} placeholder="Tìm sản phẩm" value={search} onChange={function(e) { setSearch(e.target.value); }} />
              <button className={btn} onClick={exportExcel}>Tải Excel</button>
            </div>
          </div>

          {!rows.length ? <div className={card + ' p-5 text-sm text-slate-300'}>Chưa có dữ liệu bán hàng {label(prev)}. Tải file đơn của các shop ở trang Nhập báo cáo.</div> : (
            <section className={card + ' overflow-hidden'}>
              <div className={'hidden lg:grid gap-3 px-4 py-2 text-xs font-semibold text-slate-400 bg-slate-800/60 ' + COLS}>
                <span>Sản phẩm</span><span className="text-right">Đã bán {label(prev)}</span><span className="text-right">Doanh số {label(prev)}</span><span className="text-right">% tăng</span>
                <span className="text-right">Dự báo {label(month)}</span><span className="text-right">Tồn cần có</span><span className="text-right">Tồn + đang về</span><span className="text-right">Cần nhập</span><span>Trạng thái</span>
              </div>
              <ul className="divide-y divide-slate-800">
                {shown.slice(0, limit).map(function(r) {
                  const expanded = open === r.product;
                  return (
                    <li key={r.product} className={expanded ? 'bg-slate-950/60' : ''}>
                      <div className={'grid grid-cols-2 gap-3 px-4 py-3 items-center ' + COLS}>
                        <button className="col-span-2 lg:col-span-1 min-w-0 text-left text-[15px] font-semibold text-white hover:text-blue-300 break-words" aria-expanded={expanded} onClick={function() { setOpen(expanded ? '' : r.product); }}>{expanded ? '▾' : '▸'} {r.product}</button>
                        <span className="lg:text-right text-sm text-slate-100"><CellLabel>Đã bán {label(prev)}</CellLabel>{num(r.sold)}</span>
                        <span className="lg:text-right text-sm text-slate-100"><CellLabel>Doanh số {label(prev)}</CellLabel>{r.revenue === null ? (pnlImportsLoaded ? '—' : '…') : khnMoney(r.revenue)}</span>
                        <span><CellLabel>% tăng</CellLabel><input aria-label={'% tăng ' + r.product} className={input + ' w-full text-right !px-2'} inputMode="decimal" placeholder={growthValue} value={own[r.product] ?? ''} onChange={function(e) { const v = e.target.value.replace(/[^\d.,-]/g, '').slice(0, 6); setOwn(function(o) { return Object.assign({}, o, { [r.product]: v }); }); }} /></span>
                        <span className="lg:text-right text-sm text-slate-100"><CellLabel>Dự báo {label(month)}</CellLabel>{num(r.forecast)}</span>
                        <span className="lg:text-right text-[15px] font-semibold text-white"><CellLabel>Tồn cần có</CellLabel>{num(r.need)}</span>
                        <span className="lg:text-right text-sm text-slate-100"><CellLabel>Tồn + đang về</CellLabel>{r.stock === null ? '—' : num(r.stock + r.incoming)}</span>
                        <span className="lg:text-right text-lg font-bold text-amber-300"><CellLabel>Cần nhập</CellLabel>{r.buy !== null ? num(r.buy) : khhKnownBuy(r) > 0 ? '≥ ' + num(khhKnownBuy(r)) : '?'}</span>
                        <span><CellLabel>Trạng thái</CellLabel><Chip tone={STATUS[r.status].tone}>{STATUS[r.status].text}</Chip></span>
                      </div>
                      {expanded && (
                        <div className="px-4 pb-4 grid gap-3 md:grid-cols-2">
                          {KHH_KHO.map(function(w) {
                            const p = r.kho[w];
                            const items: Array<[string, string]> = [['Đã bán ' + label(prev), num(p.sold)], ['Dự báo ' + label(month), num(p.forecast)], ['Tồn cần có', num(p.need)], ['Tồn hiện có', p.stock === null ? 'chưa có số' : num(p.stock)], ['Đang về', num(p.incoming)], ['Còn đủ bán', p.daysLeft === null ? '—' : num(p.daysLeft) + ' ngày']];
                            return (
                              <div key={w} className="rounded-xl border border-slate-700 bg-slate-900 p-4">
                                <div className="flex items-baseline justify-between"><h4 className="text-sm font-bold text-white">{KHO_NAME[w]}</h4><p className="text-sm text-slate-300">Cần nhập <b className="text-lg text-amber-300">{p.buy === null ? '?' : num(p.buy)}</b></p></div>
                                <dl className="mt-2 grid grid-cols-3 gap-2">{items.map(function(i) { return <div key={i[0]}><dt className="text-xs text-slate-400">{i[0]}</dt><dd className="text-sm text-white">{i[1]}</dd></div>; })}</dl>
                              </div>
                            );
                          })}
                          <p className="text-xs text-slate-400 md:col-span-2">Hàng về sau khoảng {r.leadDays} ngày kể từ khi đặt.</p>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
              {!shown.length && <p className="px-4 py-4 text-sm text-slate-400">Không có sản phẩm nào khớp bộ lọc.</p>}
              {shown.length > limit && <button className="w-full py-2 text-sm text-blue-300 underline border-t border-slate-800" onClick={function() { setLimit(limit + 50); }}>Xem thêm {shown.length - limit} sản phẩm</button>}
            </section>
          )}

          <p className="text-xs text-slate-400">
            Tồn cần có = số dự báo bán trong {result.periodDays} ngày còn lại của tháng {month > today.slice(0, 7) ? '(cộng phần bán từ nay đến đầu tháng) ' : ''}+ {safetyDays} ngày dự phòng. Cần nhập = tồn cần có − tồn hiện có − hàng đang về, tính riêng từng kho.
            Số đếm theo sản phẩm gốc (mã combo đã tách ra). Dự báo chưa tính mùa vụ. Ô % tăng ở từng dòng và các ô phía trên không được lưu khi tải lại trang.
          </p>
        </>
      )}
    </div>
  );
}
