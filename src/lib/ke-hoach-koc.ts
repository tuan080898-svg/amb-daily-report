// Kế hoạch KOC theo tháng: đo thực đạt của từng người booking từ báo cáo booking và so với tiến độ.
// Phần tính toán thuần. Kế hoạch dùng chung cấu trúc KhPlan đã có.

import { STAGE, isBooked, type BookingSnapshot } from './booking';
import type { KhPlan } from './ke-hoach-tiktok';

export const KHK_THRESHOLD = 0.9; // dưới 90% tiến độ là chậm

export interface KhkCount { booked: number; sent: number; video: number }

const zero = function(): KhkCount { return { booked: 0, sent: 0, video: 0 }; };

// Thực đạt từng người trong khoảng ngày. KOC đếm một lần cho mỗi người dù có nhiều dòng; video đếm theo dòng đã lên.
export function khkActual(snap: BookingSnapshot, from: string, to: string): Record<string, KhkCount> {
  const out: Record<string, KhkCount> = {};
  const get = function(i: number): KhkCount { const n = snap.staff[i] || ''; return out[n] || (out[n] = zero()); };
  const booked = new Set<string>(), sent = new Set<string>();
  snap.contacts.forEach(function(r) {
    if (r[0] < from || r[0] > to || !isBooked(r[2])) return;
    const key = r[1] + '|' + r[3];
    if (!booked.has(key)) { booked.add(key); get(r[1]).booked++; }
    if (r[2] >= STAGE.SENT && !sent.has(key)) { sent.add(key); get(r[1]).sent++; }
  });
  snap.schedules.forEach(function(r) { if (r[0] >= from && r[0] <= to && r[2] === 1) get(r[1]).video++; });
  return out;
}

export function khkMonthEnd(month: string): string {
  return new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
}

// Phần tháng đã qua tính theo ngày làm việc (bỏ Chủ nhật), đến hết hôm qua
export function khkElapsed(month: string, today: string): number {
  const end = Number(khkMonthEnd(month).slice(8, 10));
  let total = 0, past = 0;
  for (let d = 1; d <= end; d++) {
    const date = month + '-' + String(d).padStart(2, '0');
    if (new Date(date + 'T00:00:00Z').getUTCDay() === 0) continue;
    total++;
    if (date < today) past++;
  }
  return total ? past / total : 0;
}

// Chỉ tiêu KOC và video của từng người: số KOC được giao theo sản phẩm, video theo tỷ lệ video/KOC của sản phẩm đó
export function khkTargets(plan: Pick<KhPlan, 'products' | 'staff'>): Record<string, { koc: number; video: number; byProduct: Array<{ name: string; koc: number }> }> {
  const out: Record<string, { koc: number; video: number; byProduct: Array<{ name: string; koc: number }> }> = {};
  plan.staff.forEach(function(s) { out[s] = { koc: 0, video: 0, byProduct: [] }; });
  plan.products.forEach(function(p) {
    // Video chia theo phần KOC đã giao, phần lẻ dồn để tổng không lệch
    const given = plan.staff.map(function(s) { return Math.max(0, Math.round(Number(p.alloc[s]) || 0)); });
    const all = Math.max(Math.round(p.koc), given.reduce(function(a, b) { return a + b; }, 0));
    let cum = 0, used = 0;
    plan.staff.forEach(function(s, i) {
      cum += given[i];
      const upto = all > 0 ? Math.round(p.video * cum / all) : 0;
      if (given[i] > 0) { out[s].koc += given[i]; out[s].video += upto - used; out[s].byProduct.push({ name: p.name, koc: given[i] }); }
      used = upto;
    });
  });
  return out;
}

export type KhkPace = 'chua' | 'dat' | 'sat' | 'cham';

export function khkPace(actual: number, target: number, elapsed: number): KhkPace {
  const due = Math.floor(target * elapsed); // cùng con số hiện cho người dùng ("đến nay cần ...")
  if (due < 1) return 'chua';
  return actual >= due ? 'dat' : actual >= due * KHK_THRESHOLD ? 'sat' : 'cham';
}

// Bỏ mọi số tiền và giá vốn trước khi đưa cho nhân viên
export function khkPublic(p: KhPlan): KhPlan {
  return {
    month: p.month, totalRevenue: 0, capPct: 0, shipFee: 0, saleWeight: p.saleWeight, shopRevenue: {}, staff: p.staff,
    products: p.products.map(function(x) { return { name: x.name, revenue: 0, koc: x.koc, video: x.video, kocCost: 0, alloc: x.alloc }; }),
    updatedBy: p.updatedBy, updatedAt: p.updatedAt,
  };
}
