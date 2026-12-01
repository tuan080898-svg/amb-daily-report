// Lập kế hoạch tháng theo shop: chia chỉ tiêu và quảng cáo ra từng ngày, gợi ý từ tháng trước.
// Phần tính toán thuần. Kết quả ghi vào đúng cấu trúc MonthlyPlan mà app đang dùng.

import type { DailyReport, MonthlyPlan } from './types';
import { getDayType, getDaysInMonth, getMktForDate, getTargetForDate } from './utils';

export const KHT_DOUBLE = 3; // ngày sale đôi nặng gấp mấy lần ngày thường (giống cách app đang chia)
export const KHT_FIXED = 2; // ngày 15 và 25
export const KHT_ADS_CAP = 15; // % doanh số: quá mức này thì cảnh báo

export interface KhtWeights {
  double: number;
  fixed: number;
  special: Record<string, number>; // ngày chiến dịch riêng: ngày -> hệ số
}

export function khtDays(month: string): string[] {
  const n = getDaysInMonth(Number(month.slice(0, 4)), Number(month.slice(5, 7)));
  return Array.from({ length: n }, function(_, i) { return month + '-' + String(i + 1).padStart(2, '0'); });
}

export function khtShiftMonth(month: string, delta: number): string {
  const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

export function khtWeight(date: string, w: KhtWeights): number {
  if (w.special[date] !== undefined) return w.special[date];
  const t = getDayType(date);
  return t === 'sale_double' ? w.double : t === 'sale_fixed' ? w.fixed : 1;
}

// % chi phí MKT trên doanh số của từng loại ngày
export interface KhtAds { regular: number; double: number; fixed: number }

// Chia mục tiêu tháng. Tổng các ngày đúng bằng mục tiêu: phần lẻ làm tròn dồn vào ngày thường cuối cùng.
// ads: một % chung cho mọi ngày, hoặc % riêng cho ngày thường, sale đôi, sale 15 và 25.
export function khtBuildPlan(shopId: string, month: string, target: number, ads: number | KhtAds, w: KhtWeights): MonthlyPlan {
  const days = khtDays(month);
  const total = Math.max(0, Math.round(target));
  const sumW = days.reduce(function(s, d) { return s + khtWeight(d, w); }, 0);
  const unit = sumW > 0 ? total / sumW : 0;
  const floor = function(x: number) { return Math.floor(x / 1000) * 1000; };
  const regular = floor(unit), double = floor(unit * w.double), fixed = floor(unit * w.fixed);
  const overrides: Record<string, number> = {};
  days.forEach(function(d) { if (w.special[d] !== undefined) overrides[d] = floor(unit * w.special[d]); });
  const pct: KhtAds = typeof ads === 'number' ? { regular: ads, double: ads, fixed: ads } : ads;
  const adsRegular = Math.round(regular * pct.regular / 100), adsDouble = Math.round(double * pct.double / 100), adsFixed = Math.round(fixed * pct.fixed / 100);
  const saleDays = days.filter(function(d) { return getDayType(d) !== 'regular'; });
  const plan: MonthlyPlan = {
    shopId: shopId, month: month,
    regularDayTarget: regular, saleDoubleDayTarget: double, saleFixedDayTarget: fixed,
    totalMktBudget: 0,
    regularDayMkt: adsRegular,
    saleDayMkt: saleDays.length ? Math.round(saleDays.reduce(function(s, d) { return s + (getDayType(d) === 'sale_double' ? adsDouble : adsFixed); }, 0) / saleDays.length) : 0,
    saleDoubleDayMkt: adsDouble, saleFixedDayMkt: adsFixed,
    dailyOverrides: overrides,
  };
  const rest = total - days.reduce(function(s, d) { return s + getTargetForDate(d, plan); }, 0);
  if (rest !== 0 && total > 0) {
    const free = days.filter(function(d) { return overrides[d] === undefined && getDayType(d) === 'regular'; });
    const last = free.length ? free[free.length - 1] : days[days.length - 1];
    overrides[last] = getTargetForDate(last, plan) + rest;
  }
  // Ngày chiến dịch: MKT theo doanh số của chính ngày đó, với % của loại ngày
  days.forEach(function(d) {
    if (w.special[d] === undefined) return;
    const t = getDayType(d);
    overrides['mkt:' + d] = Math.round(getTargetForDate(d, plan) * (t === 'sale_double' ? pct.double : t === 'sale_fixed' ? pct.fixed : pct.regular) / 100);
  });
  plan.totalMktBudget = days.reduce(function(s, d) { return s + getMktForDate(d, plan); }, 0);
  return plan;
}

// % MKT đang lưu của từng loại ngày
export function khtAdsFromPlan(plan: MonthlyPlan): KhtAds {
  const one = function(mkt: number, target: number) { return target > 0 ? Math.round(mkt / target * 1000) / 10 : 0; };
  return {
    regular: one(plan.regularDayMkt, plan.regularDayTarget),
    double: one(plan.saleDoubleDayMkt ?? plan.saleDayMkt, plan.saleDoubleDayTarget),
    fixed: one(plan.saleFixedDayMkt ?? plan.saleDayMkt, plan.saleFixedDayTarget),
  };
}

export interface KhtGroup { label: string; dates: string[]; perDayTarget: number; perDayMkt: number; target: number; mkt: number }

// Gom các ngày thành nhóm để xem: ngày thường, từng ngày sale, từng ngày chiến dịch (lệch hơn 2% so với mức của loại ngày)
export function khtBreakdown(plan: MonthlyPlan): KhtGroup[] {
  const groups: KhtGroup[] = [];
  const regular: KhtGroup = { label: 'Ngày thường', dates: [], perDayTarget: plan.regularDayTarget, perDayMkt: plan.regularDayMkt, target: 0, mkt: 0 };
  khtDays(plan.month).forEach(function(d) {
    const type = getDayType(d);
    const target = getTargetForDate(d, plan), mkt = getMktForDate(d, plan);
    const base = type === 'sale_double' ? plan.saleDoubleDayTarget : type === 'sale_fixed' ? plan.saleFixedDayTarget : plan.regularDayTarget;
    if (type === 'regular' && Math.abs(target - base) <= base * 0.02) {
      regular.dates.push(d); regular.target += target; regular.mkt += mkt;
      return;
    }
    const day = Number(d.slice(8, 10)) + '/' + Number(d.slice(5, 7));
    const label = type === 'sale_double' ? 'Sale đôi ' + day : type === 'sale_fixed' ? 'Sale ' + day : 'Chiến dịch ' + day;
    groups.push({ label: label, dates: [d], perDayTarget: target, perDayMkt: mkt, target: target, mkt: mkt });
  });
  return (regular.dates.length ? [regular] : []).concat(groups);
}

export function khtPlanTotals(plan: MonthlyPlan): { target: number; ads: number } {
  const days = khtDays(plan.month);
  return {
    target: days.reduce(function(s, d) { return s + getTargetForDate(d, plan); }, 0),
    ads: plan.totalMktBudget > 0 ? plan.totalMktBudget : days.reduce(function(s, d) { return s + getMktForDate(d, plan); }, 0),
  };
}

export interface KhtHistory {
  month: string;
  revenue: number;
  ads: number;
  days: number; // số ngày có báo cáo
  dates: string[];
}

export function khtHistory(reports: DailyReport[], shopId: string, month: string): KhtHistory {
  const list = reports.filter(function(r) { return r.shopId === shopId && r.date.startsWith(month); });
  const dates = Array.from(new Set(list.map(function(r) { return r.date; })));
  return {
    month: month,
    revenue: list.reduce(function(s, r) { return s + r.actualRevenue; }, 0),
    ads: list.reduce(function(s, r) { return s + r.adSpend; }, 0),
    days: dates.length,
    dates: dates,
  };
}

// Mức giữ nguyên sức bán: doanh số mỗi "đơn vị ngày" của tháng gốc nhân với số đơn vị của tháng kế hoạch.
// Nhờ vậy tháng gốc thiếu vài ngày báo cáo hoặc có số ngày sale khác vẫn so được. Chưa tính mùa vụ.
export function khtBase(h: KhtHistory, month: string, w: KhtWeights): number {
  const plain: KhtWeights = { double: w.double, fixed: w.fixed, special: {} };
  const got = h.dates.reduce(function(s, d) { return s + khtWeight(d, plain); }, 0);
  if (got <= 0) return 0;
  const all = khtDays(month).reduce(function(s, d) { return s + khtWeight(d, plain); }, 0);
  return Math.round(h.revenue / got * all / 100000) * 100000;
}
