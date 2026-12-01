// Kế hoạch hàng cho cả công ty: từ số bán tháng trước và % tăng trưởng -> dự báo bán, tồn cần có, số cần nhập
// theo sản phẩm gốc và từng kho. Phần tính toán thuần (không đọc/ghi dữ liệu).

import type { PnlImport, SkuImport, Shop } from './types';

export type KhhKho = 'HN' | 'HCM';
export const KHH_KHO: KhhKho[] = ['HN', 'HCM'];

export type KhhMap = (code: string) => Array<{ product: string; quantity: number }>;

export interface KhhStock { product: string; kho: KhhKho; stock: number | null; incoming: number; leadDays: number }

export interface KhhInput {
  month: string;      // tháng kế hoạch YYYY-MM
  today: string;      // YYYY-MM-DD
  shops: Shop[];
  skuImports: SkuImport[];
  pnlImports: PnlImport[];
  mapping: KhhMap;
  stock: KhhStock[];  // tồn hiện tại và hàng đang về (chỉ tính lô về trước hết tháng kế hoạch)
  growth: number;     // % tăng chung
  growthBy: Record<string, number>; // % tăng riêng theo sản phẩm
  safetyDays: number;
  leadDays: number;   // dùng cho sản phẩm không có số ngày hàng về riêng
}

export interface KhhPart {
  sold: number;       // số đã bán tháng trước
  forecast: number;   // dự báo bán cả tháng kế hoạch
  need: number;       // tồn cần có từ hôm nay đến hết tháng kế hoạch, gồm dự phòng
  stock: number | null;
  incoming: number;
  buy: number | null; // null = chưa có số tồn nên chưa tính được
  daysLeft: number | null;
}

export type KhhStatus = 'gap' | 'nhap' | 'chua-ton' | 'du';

export interface KhhRow extends KhhPart {
  product: string;
  growth: number;
  revenue: number | null; // doanh số tháng trước (từ dữ liệu lãi lỗ); null = chưa có
  leadDays: number;
  kho: Record<KhhKho, KhhPart>;
  status: KhhStatus;
}

export interface KhhResult {
  prevMonth: string;
  rows: KhhRow[];
  shopsMissing: string[];                         // shop không có file bán hàng tháng trước
  shopsPartial: Array<{ name: string; days: number }>; // shop có file nhưng thiếu ngày
  unmapped: Array<{ code: string; qty: number }>;
  revenueKnown: number;                           // tổng doanh số tháng trước đã gắn được vào sản phẩm
  periodDays: number;                             // số ngày còn phải bán trong tháng kế hoạch
}

export function khhPrevMonth(month: string): string {
  const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 2, 1));
  return d.toISOString().slice(0, 7);
}

const daysOf = function(month: string): number { return new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate(); };
const dayDiff = function(a: string, b: string): number { return Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 86400000); };

// Mỗi shop mỗi ngày chỉ lấy bản tải lên mới nhất
function latestByDay<T>(imports: Array<{ shopId: string; importedAt: string }>, daysIn: (i: number) => Array<[string, T]>): Map<string, { shopId: string; value: T; at: string }> {
  const best = new Map<string, { shopId: string; value: T; at: string }>();
  imports.forEach(function(imp, i) {
    daysIn(i).forEach(function(pair) {
      const key = imp.shopId + '|' + pair[0];
      const cur = best.get(key);
      if (!cur || cur.at < imp.importedAt) best.set(key, { shopId: imp.shopId, value: pair[1], at: imp.importedAt });
    });
  });
  return best;
}

export function khhBuild(input: KhhInput): KhhResult {
  const prev = khhPrevMonth(input.month);
  const prevDays = daysOf(prev);
  const days = daysOf(input.month);
  const start = input.month + '-01';
  const end = input.month + '-' + String(days).padStart(2, '0');
  // Tháng đang chạy: chỉ còn từ hôm nay đến cuối tháng. Tháng tới: cả tháng, cộng phần còn bán từ nay đến đầu tháng.
  const periodDays = input.today > end ? 0 : input.today >= start ? dayDiff(end, input.today) + 1 : days;
  const beforeDays = input.today < start ? dayDiff(start, input.today) : 0;

  const shop = new Map(input.shops.map(function(s) { return [s.id, s]; }));

  // Ngày mỗi shop được các file bao phủ trong tháng trước (kể cả ngày không có đơn nằm giữa khoảng)
  const covered = new Map<string, Set<string>>();
  input.skuImports.forEach(function(imp) {
    if (!shop.has(imp.shopId)) return;
    for (let d = 1; d <= prevDays; d++) {
      const date = prev + '-' + String(d).padStart(2, '0');
      if (date >= imp.dateFrom && date <= imp.dateTo) {
        const set = covered.get(imp.shopId) || new Set<string>();
        set.add(date);
        covered.set(imp.shopId, set);
      }
    }
  });

  const sold = new Map<string, number>();      // sản phẩm|kho
  const monthEq = new Map<string, number>();   // quy đổi đủ số ngày tháng trước (bù ngày thiếu file)
  const unmapped = new Map<string, number>();
  latestByDay<string[]>(input.skuImports, function(i) {
    return Object.keys(input.skuImports[i].dailySku).filter(function(d) { return d.startsWith(prev); }).map(function(d) { return [d, input.skuImports[i].dailySku[d]] as [string, string[]]; });
  }).forEach(function(v) {
    const s = shop.get(v.shopId);
    if (!s) return;
    const kho: KhhKho = s.region === 'HCM' ? 'HCM' : 'HN';
    const have = covered.get(v.shopId)?.size || prevDays;
    v.value.forEach(function(raw) {
      const items = input.mapping(raw);
      if (!items.length) { unmapped.set(raw.trim(), (unmapped.get(raw.trim()) || 0) + 1); return; }
      items.forEach(function(it) {
        const k = it.product + '|' + kho;
        sold.set(k, (sold.get(k) || 0) + it.quantity);
        monthEq.set(k, (monthEq.get(k) || 0) + it.quantity * prevDays / have);
      });
    });
  });

  // Doanh số theo sản phẩm: mã combo chia tiền theo số lượng từng thành phần
  const revenue = new Map<string, number>();
  let revenueKnown = 0;
  latestByDay<PnlImport['dailyData'][number]>(input.pnlImports, function(i) {
    return input.pnlImports[i].dailyData.filter(function(d) { return d.date.startsWith(prev); }).map(function(d) { return [d.date, d] as [string, PnlImport['dailyData'][number]]; });
  }).forEach(function(v) {
    v.value.skuDetails.forEach(function(x) {
      const items = input.mapping(x.sku);
      const total = items.reduce(function(a, b) { return a + b.quantity; }, 0);
      if (!total) return;
      revenueKnown += x.revenue;
      items.forEach(function(it) { revenue.set(it.product, (revenue.get(it.product) || 0) + x.revenue * it.quantity / total); });
    });
  });

  const stock = new Map(input.stock.map(function(s) { return [s.product + '|' + s.kho, s]; }));
  const products = Array.from(new Set(Array.from(sold.keys()).map(function(k) { return k.slice(0, k.lastIndexOf('|')); })));

  const rows: KhhRow[] = products.map(function(product) {
    const g = input.growthBy[product] !== undefined ? input.growthBy[product] : input.growth;
    const factor = Math.max(0, 1 + g / 100);
    let leadDays = 0;
    const kho = {} as Record<KhhKho, KhhPart>;
    KHH_KHO.forEach(function(w) {
      const k = product + '|' + w;
      const st = stock.get(k);
      const prevMonthQty = monthEq.get(k) || 0;
      const rate = prevMonthQty / prevDays;                 // mức bán/ngày hiện nay
      const forecast = prevMonthQty / prevDays * days * factor;
      const daily = forecast / days;
      const need = periodDays > 0 && forecast > 0 ? Math.ceil(daily * periodDays + rate * beforeDays + daily * input.safetyDays - 1e-9) : 0;
      const have = st && st.stock !== null ? st.stock : null;
      const incoming = st?.incoming || 0;
      if (st) leadDays = Math.max(leadDays, st.leadDays);
      const burn = beforeDays > 0 ? rate : daily;
      kho[w] = {
        sold: sold.get(k) || 0, forecast: Math.round(forecast), need: need, stock: have, incoming: incoming,
        buy: need === 0 ? 0 : have === null ? null : Math.max(0, Math.ceil(need - Math.max(0, have) - incoming)),
        daysLeft: have === null || burn <= 0 ? null : Math.floor(Math.max(0, have) / burn),
      };
    });
    const lead = leadDays || input.leadDays;
    const sum = function(f: (p: KhhPart) => number) { return f(kho.HN) + f(kho.HCM); };
    const unknown = KHH_KHO.some(function(w) { return kho[w].buy === null; });
    const buy = unknown ? null : sum(function(p) { return p.buy as number; });
    // Gấp: có kho cần nhập mà tồn hết trước khi lô hàng đặt hôm nay kịp về
    const urgent = KHH_KHO.some(function(w) { const p = kho[w]; return (p.buy || 0) > 0 && p.daysLeft !== null && p.daysLeft < lead; });
    const knownBuy = KHH_KHO.some(function(w) { return (kho[w].buy || 0) > 0; });
    const anyStock = KHH_KHO.some(function(w) { return kho[w].stock !== null; });
    const stockSum = anyStock ? sum(function(p) { return p.stock || 0; }) : null;
    const rev = revenue.get(product);
    return {
      product: product, growth: g, revenue: rev === undefined ? null : Math.round(rev), leadDays: lead, kho: kho,
      sold: sum(function(p) { return p.sold; }), forecast: sum(function(p) { return p.forecast; }), need: sum(function(p) { return p.need; }),
      stock: stockSum, incoming: sum(function(p) { return p.incoming; }), buy: buy,
      daysLeft: null,
      status: urgent ? 'gap' : knownBuy ? 'nhap' : unknown ? 'chua-ton' : 'du',
    };
  });
  const order: KhhStatus[] = ['gap', 'nhap', 'chua-ton', 'du'];
  rows.sort(function(a, b) { return order.indexOf(a.status) - order.indexOf(b.status) || b.forecast - a.forecast || a.product.localeCompare(b.product, 'vi'); });

  const selling = input.shops;
  return {
    prevMonth: prev,
    rows: rows,
    shopsMissing: selling.filter(function(s) { return !covered.has(s.id); }).map(function(s) { return s.name; }),
    shopsPartial: selling.filter(function(s) { const n = covered.get(s.id)?.size || 0; return n > 0 && n < prevDays; }).map(function(s) { return { name: s.name, days: covered.get(s.id)!.size }; }),
    unmapped: Array.from(unmapped.entries()).map(function(e) { return { code: e[0], qty: e[1] }; }).sort(function(a, b) { return b.qty - a.qty; }),
    revenueKnown: Math.round(revenueKnown),
    periodDays: periodDays,
  };
}

// Số nên nhập đã biết (cộng các kho tính được), kể cả khi còn kho chưa có số tồn
export function khhKnownBuy(r: KhhRow): number {
  return (r.kho.HN.buy || 0) + (r.kho.HCM.buy || 0);
}
