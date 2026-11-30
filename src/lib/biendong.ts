import type { SkuImport } from './types';
import type { SkuItem } from './sku';

// So số lượng bán từng sản phẩm giữa một tháng và tháng liền trước.
// So cùng kỳ theo từng shop: chỉ tính những ngày (1..31) shop đó có dữ liệu ở CẢ hai tháng,
// để shop chưa nhập đủ file không bị báo giảm oan.

export type TrendStatus = 'down' | 'stopped' | 'up' | 'new' | 'flat';

export interface TrendThreshold {
  pct: number;    // % thay đổi tối thiểu để cảnh báo (20 = 20%)
  minQty: number; // chênh lệch số lượng tối thiểu để cảnh báo
}

export var DEFAULT_THRESHOLD: TrendThreshold = { pct: 20, minQty: 10 };

export interface ShopQty {
  shopId: string;
  cur: number;
  prev: number;
}

export interface ProductTrend {
  product: string;
  cur: number;
  prev: number;
  delta: number;
  pct: number | null; // null khi tháng trước không bán
  status: TrendStatus;
  shops: ShopQty[];   // xếp theo mức chênh lệch lớn nhất
}

export interface ShopCoverage {
  shopId: string;
  days: number[];     // các ngày được đem so
  curDays: number;
  prevDays: number;
}

export interface TrendResult {
  products: ProductTrend[];
  compared: ShopCoverage[];
  skipped: ShopCoverage[]; // có dữ liệu một trong hai tháng nhưng không có ngày chung
}

export function prevMonthOf(month: string): string {
  var y = Number(month.slice(0, 4));
  var m = Number(month.slice(5, 7)) - 1;
  if (m === 0) { m = 12; y -= 1; }
  return y + '-' + String(m).padStart(2, '0');
}

function daysInMonth(month: string): number {
  return new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
}

// Các tháng có dữ liệu, mới nhất trước
export function monthsWithData(imports: SkuImport[]): string[] {
  var set = new Set<string>();
  imports.forEach(function(imp) {
    Object.keys(imp.dailySku).forEach(function(d) { set.add(d.slice(0, 7)); });
  });
  return Array.from(set).sort().reverse();
}

// Ngày trong tháng mà các file đã nhập của shop bao phủ (kể cả ngày không có đơn nằm giữa khoảng)
function coveredDays(imports: SkuImport[], month: string): Set<number> {
  var out = new Set<number>();
  var last = daysInMonth(month);
  imports.forEach(function(imp) {
    for (var d = 1; d <= last; d++) {
      var date = month + '-' + String(d).padStart(2, '0');
      if (date >= imp.dateFrom && date <= imp.dateTo) out.add(d);
    }
  });
  return out;
}

function classify(cur: number, prev: number, t: TrendThreshold): TrendStatus {
  var delta = cur - prev;
  if (delta === 0 || Math.abs(delta) < t.minQty) return 'flat';
  if (prev === 0) return 'new';
  if (cur === 0) return 'stopped';
  if (Math.abs(delta) / prev * 100 < t.pct) return 'flat';
  return delta > 0 ? 'up' : 'down';
}

export function computeTrends(
  imports: SkuImport[],
  month: string,
  threshold: TrendThreshold,
  productsOf: (code: string) => SkuItem[],
): TrendResult {
  var prevMonth = prevMonthOf(month);
  var byShop: Record<string, SkuImport[]> = {};
  imports.forEach(function(imp) {
    if (!byShop[imp.shopId]) byShop[imp.shopId] = [];
    byShop[imp.shopId].push(imp);
  });

  var compared: ShopCoverage[] = [];
  var skipped: ShopCoverage[] = [];
  var table: Record<string, Record<string, { cur: number; prev: number }>> = {};

  Object.keys(byShop).forEach(function(shopId) {
    var list = byShop[shopId];
    var curDays = coveredDays(list, month);
    var prevDays = coveredDays(list, prevMonth);
    if (curDays.size === 0 && prevDays.size === 0) return;
    var common = Array.from(curDays).filter(function(d) { return prevDays.has(d); }).sort(function(a, b) { return a - b; });
    var coverage = { shopId: shopId, days: common, curDays: curDays.size, prevDays: prevDays.size };
    if (common.length === 0) { skipped.push(coverage); return; }
    compared.push(coverage);

    var commonSet = new Set(common);
    list.forEach(function(imp) {
      Object.keys(imp.dailySku).forEach(function(date) {
        var m = date.slice(0, 7);
        var side: 'cur' | 'prev' | null = m === month ? 'cur' : m === prevMonth ? 'prev' : null;
        if (!side || !commonSet.has(Number(date.slice(8, 10)))) return;
        imp.dailySku[date].forEach(function(code) {
          productsOf(code).forEach(function(item) {
            if (!table[item.product]) table[item.product] = {};
            if (!table[item.product][shopId]) table[item.product][shopId] = { cur: 0, prev: 0 };
            table[item.product][shopId][side!] += item.quantity;
          });
        });
      });
    });
  });

  var products = Object.keys(table).map(function(product): ProductTrend {
    var shops = Object.keys(table[product]).map(function(shopId) {
      return { shopId: shopId, cur: table[product][shopId].cur, prev: table[product][shopId].prev };
    }).sort(function(a, b) { return Math.abs(b.cur - b.prev) - Math.abs(a.cur - a.prev); });
    var cur = shops.reduce(function(s, x) { return s + x.cur; }, 0);
    var prev = shops.reduce(function(s, x) { return s + x.prev; }, 0);
    return {
      product: product, cur: cur, prev: prev, delta: cur - prev,
      pct: prev > 0 ? (cur - prev) / prev * 100 : null,
      status: classify(cur, prev, threshold),
      shops: shops,
    };
  }).sort(function(a, b) { return Math.abs(b.delta) - Math.abs(a.delta); });

  return { products: products, compared: compared, skipped: skipped };
}

export function isDrop(p: ProductTrend): boolean {
  return p.status === 'down' || p.status === 'stopped';
}

export function isRise(p: ProductTrend): boolean {
  return p.status === 'up' || p.status === 'new';
}

export function changeLabel(p: ProductTrend): string {
  if (p.status === 'new') return 'Mới bán';
  if (p.status === 'stopped') return 'Ngừng bán';
  if (p.pct === null) return '—';
  return (p.pct > 0 ? '+' : '') + p.pct.toFixed(0) + '%';
}

// "1–29" hoặc "1–10, 15–29"
export function dayRanges(days: number[]): string {
  var parts: string[] = [];
  for (var i = 0; i < days.length; i++) {
    var start = days[i];
    while (i + 1 < days.length && days[i + 1] === days[i] + 1) i++;
    parts.push(start === days[i] ? String(start) : start + '–' + days[i]);
  }
  return parts.join(', ');
}

// Ngưỡng cảnh báo do người dùng chỉnh, nhớ trên máy
var STORAGE_KEY = 'amb_biendong_threshold';

export function loadThreshold(): TrendThreshold {
  if (typeof window === 'undefined') return DEFAULT_THRESHOLD;
  try {
    var raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_THRESHOLD;
    var t = JSON.parse(raw) as Partial<TrendThreshold>;
    return {
      pct: typeof t.pct === 'number' && t.pct >= 0 ? t.pct : DEFAULT_THRESHOLD.pct,
      minQty: typeof t.minQty === 'number' && t.minQty >= 0 ? t.minQty : DEFAULT_THRESHOLD.minQty,
    };
  } catch {
    return DEFAULT_THRESHOLD;
  }
}

export function saveThreshold(t: TrendThreshold): void {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(t)); } catch {}
}
