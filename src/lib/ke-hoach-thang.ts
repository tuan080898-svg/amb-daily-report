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

// Chia mục tiêu tháng. Tổng các ngày đúng bằng mục tiêu: phần lẻ làm tròn dồn vào ngày thường cuối cùng.
export function khtBuildPlan(shopId: string, month: string, target: number, adsPct: number, w: KhtWeights): MonthlyPlan {
  const days = khtDays(month);
  const total = Math.max(0, Math.round(target));
  const sumW = days.reduce(function(s, d) { return s + khtWeight(d, w); }, 0);
  const unit = sumW > 0 ? total / sumW : 0;
  const floor = function(x: number) { return Math.floor(x / 1000) * 1000; };
  const regular = floor(unit), double = floor(unit * w.double), fixed = floor(unit * w.fixed);
  const overrides: Record<string, number> = {};
  days.forEach(function(d) { if (w.special[d] !== undefined) overrides[d] = floor(unit * w.special[d]); });
  const ads = adsPct / 100;
  const adsRegular = Math.round(regular * ads), adsDouble = Math.round(double * ads), adsFixed = Math.round(fixed * ads);
  const saleDays = days.filter(function(d) { return getDayType(d) !== 'regular'; });
  const plan: MonthlyPlan = {
    shopId: shopId, month: month,
    regularDayTarget: regular, saleDoubleDayTarget: double, saleFixedDayTarget: fixed,
    totalMktBudget: Math.round(total * ads),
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
  return plan;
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
