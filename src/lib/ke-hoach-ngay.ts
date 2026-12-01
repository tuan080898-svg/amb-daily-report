// Kế hoạch ngày: chỉ tiêu từng ngày, ngày nào phải giải trình, tiến độ tháng và tin Lark buổi sáng.
// Phần tính toán thuần (không phụ thuộc giao diện) dùng chung cho trang web và máy chủ.

import type { DailyReport, MonthlyKPI, MonthlyPlan, Shop } from './types';
import { getDailyTarget, getDayType, getDaysInMonth, getMktForDate, getTargetForDate } from './utils';

export const KHN_THRESHOLD = 0.9; // đạt dưới 90% chỉ tiêu ngày thì phải giải trình
export const KHN_WINDOW = 7; // chỉ đòi giải trình trong 7 ngày gần nhất, không dồn nợ cũ
export const KHN_START = '2026-12-01'; // bản thật: bắt đầu tính từ ngày này
export const KHN_MIN_TEXT = 10; // số ký tự tối thiểu của việc khắc phục

export const KHN_REASONS: Array<{ id: string; label: string }> = [
  { id: 'traffic', label: 'Ít khách vào (traffic giảm)' },
  { id: 'conversion', label: 'Khách vào nhưng ít mua (chuyển đổi giảm)' },
  { id: 'ads', label: 'Quảng cáo kém hoặc bị cắt ngân sách' },
  { id: 'stock', label: 'Hết hàng hoặc thiếu hàng' },
  { id: 'price', label: 'Giá, mã giảm giá kém hơn đối thủ' },
  { id: 'content', label: 'Thiếu video, livestream, KOC' },
  { id: 'platform', label: 'Sàn lỗi, vi phạm, bị khóa sản phẩm' },
  { id: 'other', label: 'Lý do khác (ghi rõ)' },
];

export interface KhnNote {
  shopId: string;
  date: string; // ngày bị hụt số
  target: number;
  actual: number;
  reason: string;
  detail: string;
  action: string; // việc khắc phục
  due: string; // hạn làm xong (YYYY-MM-DD)
  byId: string;
  byName: string;
  at: string;
  doneAt?: string;
}

export interface KhnData {
  shops: Shop[];
  reports: DailyReport[];
  plans: MonthlyPlan[];
  kpis: MonthlyKPI[];
}

export function khnReasonLabel(id: string): string {
  const r = KHN_REASONS.find(function(x) { return x.id === id; });
  return r ? r.label : id;
}

export const khnIsDate = function(d: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const t = new Date(d + 'T00:00:00Z');
  return !isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d;
};

export function khnAddDays(date: string, n: number): string {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Ngày hôm nay theo giờ Việt Nam (máy chủ chạy giờ UTC)
export function khnToday(now: Date = new Date()): string {
  return new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 10);
}

export function khnShortDate(d: string): string {
  return d.slice(8, 10) + '/' + d.slice(5, 7);
}

export function khnMoney(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e9) return (n / 1e9).toFixed(2).replace('.', ',') + ' tỷ';
  if (a >= 1e6) return (n / 1e6).toFixed(1).replace('.', ',') + ' tr';
  return new Intl.NumberFormat('vi-VN').format(Math.round(n)) + 'đ';
}

// Chỉ tiêu một ngày của shop: theo kế hoạch tháng; chưa có kế hoạch thì chia đều KPI tháng, ngày sale đôi x3, ngày 15 và 25 x2
export function khnTarget(date: string, shop: Shop, plans: MonthlyPlan[], kpis: MonthlyKPI[]): number {
  const month = date.slice(0, 7);
  const plan = plans.find(function(p) { return p.shopId === shop.id && p.month === month; });
  if (plan) return getTargetForDate(date, plan);
  const kpi = kpis.find(function(k) { return k.shopId === shop.id && k.month === month; });
  const base = getDailyTarget(kpi ? kpi.kpiAmount : shop.defaultMonthlyTarget, Number(month.slice(0, 4)), Number(month.slice(5, 7)));
  const type = getDayType(date);
  return type === 'sale_double' ? base * 3 : type === 'sale_fixed' ? base * 2 : base;
}

export function khnIsShort(actual: number, target: number): boolean {
  return target > 0 && actual < target * KHN_THRESHOLD;
}

// Ngày có phải giải trình không (chưa xét đã có giải trình hay chưa). Ngày hôm nay chưa trọn nên không tính.
export function khnInWindow(date: string, today: string, start: string): boolean {
  return date < today && date >= khnAddDays(today, -KHN_WINDOW) && date >= start;
}

export interface KhnNeed { shopId: string; date: string; target: number; actual: number }

export function khnNeeds(rows: KhnNeed[], notes: KhnNote[], today: string, start: string): KhnNeed[] {
  const done: Record<string, boolean> = {};
  notes.forEach(function(n) { done[n.shopId + '|' + n.date] = true; });
  return rows
    .filter(function(r) { return khnInWindow(r.date, today, start) && khnIsShort(r.actual, r.target) && !done[r.shopId + '|' + r.date]; })
    .sort(function(a, b) { return a.date.localeCompare(b.date) || a.shopId.localeCompare(b.shopId); });
}

// Chỉ tiêu và thực đạt của một báo cáo đã nộp
export function khnReportRow(r: DailyReport, shop: Shop, data: KhnData): KhnNeed {
  return { shopId: r.shopId, date: r.date, actual: r.actualRevenue, target: r.targetRevenue > 0 ? r.targetRevenue : khnTarget(r.date, shop, data.plans, data.kpis) };
}

export interface KhnShopStatus {
  shop: Shop;
  todayTarget: number;
  todayMkt: number | null; // ngân sách MKT hôm nay; null = shop chưa có kế hoạch tháng
  yesterday: { date: string; target: number; actual: number | null };
  monthTarget: number;
  monthActual: number;
  planToDate: number; // chỉ tiêu cộng dồn từ đầu tháng đến hôm qua
  missingDays: string[]; // ngày trong tháng đã qua mà chưa có báo cáo
  perDayNeeded: number; // mỗi ngày còn lại (tính cả hôm nay) cần đạt
  needs: KhnNeed[]; // ngày hụt số chưa giải trình
}

export function khnShopStatus(shop: Shop, data: KhnData, notes: KhnNote[], today: string, start: string): KhnShopStatus {
  const month = today.slice(0, 7);
  const days = getDaysInMonth(Number(month.slice(0, 4)), Number(month.slice(5, 7)));
  const byDate: Record<string, DailyReport> = {};
  data.reports.forEach(function(r) { if (r.shopId === shop.id) byDate[r.date] = r; });

  let monthTarget = 0, monthActual = 0, planToDate = 0;
  const missingDays: string[] = [];
  for (let i = 1; i <= days; i++) {
    const d = month + '-' + String(i).padStart(2, '0');
    const t = khnTarget(d, shop, data.plans, data.kpis);
    monthTarget += t;
    if (d < today) {
      planToDate += t;
      if (byDate[d]) monthActual += byDate[d].actualRevenue;
      else missingDays.push(d);
    }
  }
  const monthPlan = data.plans.find(function(p) { return p.shopId === shop.id && p.month === month; });
  // Chưa có kế hoạch ngày: chỉ tiêu tháng là KPI tháng, không phải tổng các ngày đã nhân hệ số
  if (!monthPlan) {
    const kpi = data.kpis.find(function(k) { return k.shopId === shop.id && k.month === month; });
    const total = kpi ? kpi.kpiAmount : shop.defaultMonthlyTarget;
    planToDate = monthTarget > 0 ? Math.round(planToDate * total / monthTarget) : 0;
    monthTarget = total;
  }

  const y = khnAddDays(today, -1);
  const yr = byDate[y];
  const rows = data.reports.filter(function(r) { return r.shopId === shop.id; }).map(function(r) { return khnReportRow(r, shop, data); });
  const left = days - Number(today.slice(8, 10)) + 1;
  return {
    shop: shop,
    todayTarget: khnTarget(today, shop, data.plans, data.kpis),
    todayMkt: monthPlan ? getMktForDate(today, monthPlan) : null,
    yesterday: { date: y, target: yr ? khnReportRow(yr, shop, data).target : khnTarget(y, shop, data.plans, data.kpis), actual: yr ? yr.actualRevenue : null },
    monthTarget: monthTarget,
    monthActual: monthActual,
    planToDate: planToDate,
    missingDays: missingDays,
    perDayNeeded: Math.max(0, Math.round((monthTarget - monthActual) / left)),
    needs: khnNeeds(rows, notes, today, start),
  };
}

// Kiểm tra một bản giải trình trước khi lưu. Trả chuỗi lỗi, rỗng là hợp lệ.
export function khnCheck(n: { reason: string; detail: string; action: string; due: string }, today: string): string {
  if (!KHN_REASONS.some(function(r) { return r.id === n.reason; })) return 'Chưa chọn nguyên nhân';
  if (n.reason === 'other' && n.detail.trim().length < KHN_MIN_TEXT) return 'Chọn "Lý do khác" thì phải ghi rõ (ít nhất ' + KHN_MIN_TEXT + ' ký tự)';
  if (n.action.trim().length < KHN_MIN_TEXT) return 'Ghi việc khắc phục cụ thể (ít nhất ' + KHN_MIN_TEXT + ' ký tự)';
  if (!khnIsDate(n.due)) return 'Chưa chọn hạn làm xong';
  if (n.due < today) return 'Hạn làm xong không được trước hôm nay';
  if (n.due > khnAddDays(today, 14)) return 'Hạn làm xong tối đa 14 ngày';
  return '';
}

// Tin Lark buổi sáng. nameOf trả tên (hoặc thẻ nhắc) của những người giữ shop.
export function khnMessage(data: KhnData, notes: KhnNote[], today: string, start: string, nameOf: (shop: Shop) => string, link: string, extra: string[] = []): string {
  const stats = data.shops.map(function(s) { return khnShopStatus(s, data, notes, today, start); })
    .filter(function(s) { return s.monthTarget > 0; })
    .sort(function(a, b) { return a.shop.name.localeCompare(b.shop.name); });
  if (!stats.length) return '';
  const y = khnAddDays(today, -1);
  const label = function(s: KhnShopStatus) { return s.shop.name + ' (' + s.shop.channel + ')'; };
  const lines: string[] = ['📊 KẾ HOẠCH NGÀY ' + khnShortDate(today) + ' - số hôm qua ' + khnShortDate(y)];

  const hit: string[] = [], short: string[] = [], missing: string[] = [];
  stats.forEach(function(s) {
    if (s.yesterday.actual === null) { missing.push('• ' + label(s) + ' - ' + nameOf(s.shop)); return; }
    if (s.yesterday.target <= 0) return;
    const line = '• ' + label(s) + ': ' + khnMoney(s.yesterday.actual) + ' / ' + khnMoney(s.yesterday.target) + ' (' + Math.floor(s.yesterday.actual / s.yesterday.target * 100) + '%)';
    if (khnIsShort(s.yesterday.actual, s.yesterday.target)) short.push(line + ' - ' + nameOf(s.shop)); else hit.push(line);
  });
  if (short.length) lines.push('', '🔴 Hụt số:', ...short);
  if (hit.length) lines.push('', '🟢 Đạt từ ' + KHN_THRESHOLD * 100 + '%:', ...hit);
  if (missing.length) lines.push('', '⚪ Chưa nộp báo cáo:', ...missing);

  const owe = stats.filter(function(s) { return s.needs.length; }).map(function(s) {
    return '• ' + label(s) + ': ngày ' + s.needs.map(function(n) { return khnShortDate(n.date); }).join(', ') + ' - ' + nameOf(s.shop);
  });
  if (owe.length) lines.push('', '✍️ Còn nợ giải trình:', ...owe);

  const late = notes.filter(function(n) { return !n.doneAt && n.due < today; }).sort(function(a, b) { return a.due.localeCompare(b.due); });
  if (late.length) {
    lines.push('', '⏰ Việc khắc phục quá hạn:');
    late.slice(0, 15).forEach(function(n) {
      const s = data.shops.find(function(x) { return x.id === n.shopId; });
      if (s) lines.push('• ' + s.name + ': ' + n.action.replace(/\s+/g, ' ').replace(/</g, '‹').slice(0, 80) + ' (hạn ' + khnShortDate(n.due) + ') - ' + nameOf(s));
    });
    if (late.length > 15) lines.push('• và ' + (late.length - 15) + ' việc khác');
  }
  lines.push(...extra);
  lines.push('', 'Làm tại: ' + link);
  return lines.join('\n');
}
