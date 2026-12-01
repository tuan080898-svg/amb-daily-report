// Dữ liệu kế hoạch ngày phía máy chủ (chỉ dùng trong route /api/ke-hoach-ngay).
// Giải trình lưu ở sku-data/kehoach-ngay/<mã shop>/<YYYY-MM>.json: mỗi shop một file để các shop không ghi đè nhau.

import { readJson, writeJson } from './storage-server';
import { adminClient } from './server-security';
import { khnAddDays, khnToday, type KhnData, type KhnNote } from './ke-hoach-ngay';
import { khwDays, khwMonday, khwPlanTarget, type KhwPlan } from './ke-hoach-tuan';
import { khfApply, type KhFocus, type KhfAction } from './ke-hoach-nhac';
import type { Shop } from './types';

const path = function(shopId: string, month: string): string { return 'kehoach-ngay/' + encodeURIComponent(shopId) + '/' + month + '.json'; };

// Tháng chứa các ngày cần xem: tháng này và các tháng của 45 ngày trước (đủ cho việc khắc phục còn dở)
export function khnMonths(today: string): string[] {
  return Array.from(new Set([khnAddDays(today, -45), khnAddDays(today, -20), today].map(function(d) { return d.slice(0, 7); })));
}

async function readNotes(shopId: string, month: string): Promise<KhnNote[]> {
  const j = await readJson<{ notes?: KhnNote[] }>(path(shopId, month));
  return (j && j.notes) || [];
}

export async function khnNotesOf(shopIds: string[], months: string[]): Promise<KhnNote[]> {
  const jobs: Array<Promise<KhnNote[]>> = [];
  shopIds.forEach(function(s) { months.forEach(function(m) { jobs.push(readNotes(s, m)); }); });
  return (await Promise.all(jobs)).reduce(function(a, l) { return a.concat(l); }, [] as KhnNote[]);
}

// Đọc bản mới nhất -> áp thay đổi -> ghi lại
export async function khnMutate(shopId: string, month: string, fn: (notes: KhnNote[]) => KhnNote[]): Promise<void> {
  const next = fn(await readNotes(shopId, month));
  await writeJson(path(shopId, month), { notes: next });
}

export interface KhnUser { id: string; name: string; role: string }

export async function khnUsers(): Promise<KhnUser[]> {
  const { data, error } = await adminClient().from('users').select('id, name, role');
  if (error) throw new Error('Đọc danh sách người dùng thất bại: ' + error.message);
  return (data || []).map(function(u) { return { id: String(u.id), name: String(u.name), role: String(u.role) }; });
}

export async function khnShops(): Promise<Shop[]> {
  const { data, error } = await adminClient().from('shops').select('*');
  if (error) throw new Error('Đọc danh sách shop thất bại: ' + error.message);
  return (data || []).map(function(r) {
    return { id: r.id, name: r.name, channel: r.channel, region: r.region, assignedTo: r.assigned_to || [], defaultMonthlyTarget: r.default_monthly_target || 0 };
  });
}

// Báo cáo, kế hoạch, KPI đủ để soạn tin: từ đầu tháng của ngày xa nhất trong cửa sổ đến hôm nay
export async function khnLoadData(today: string): Promise<KhnData> {
  const from = khnAddDays(today, -8).slice(0, 7) + '-01';
  const months = khnMonths(today);
  const db = adminClient();
  const shops = await khnShops();
  const reports: KhnData['reports'] = [];
  // Cơ sở dữ liệu trả tối đa 1000 dòng mỗi lần nên đọc theo trang
  for (let at = 0; ; at += 1000) {
    const { data, error } = await db.from('daily_reports').select('id, date, shop_id, target_revenue, actual_revenue')
      .gte('date', from).order('date').order('id').range(at, at + 999);
    if (error) throw new Error('Đọc báo cáo ngày thất bại: ' + error.message);
    (data || []).forEach(function(r) {
      reports.push({ id: r.id, date: r.date, shopId: r.shop_id, targetRevenue: r.target_revenue || 0, actualRevenue: r.actual_revenue || 0, adSpend: 0, totalOrders: 0, cancelledOrders: 0, returnedOrders: 0, note: '', createdBy: '', createdAt: '' });
    });
    if (!data || data.length < 1000) break;
  }
  const targets = await khnLoadTargets(months);
  return { shops: shops, reports: reports, plans: targets.plans, kpis: targets.kpis };
}

// Kế hoạch tháng và KPI của các tháng cần xem
async function khnLoadTargets(months: string[]): Promise<Pick<KhnData, 'plans' | 'kpis'>> {
  const db = adminClient();
  const plans = await db.from('monthly_plans').select('*').in('month', months);
  if (plans.error) throw new Error('Đọc kế hoạch tháng thất bại: ' + plans.error.message);
  const kpis = await db.from('monthly_kpis').select('*').in('month', months);
  if (kpis.error) throw new Error('Đọc KPI tháng thất bại: ' + kpis.error.message);
  return {
    plans: (plans.data || []).map(function(r) {
      const { mkt_sale_double: saleDoubleDayMkt, mkt_sale_fixed: saleFixedDayMkt, ...overrides } = (r.daily_overrides || {}) as Record<string, number>;
      return { shopId: r.shop_id, month: r.month, regularDayTarget: r.regular_day_target || 0, saleDoubleDayTarget: r.sale_double_day_target || 0, saleFixedDayTarget: r.sale_fixed_day_target || 0, totalMktBudget: r.total_mkt_budget || 0, regularDayMkt: r.regular_day_mkt || 0, saleDayMkt: r.sale_day_mkt || 0, saleDoubleDayMkt: saleDoubleDayMkt, saleFixedDayMkt: saleFixedDayMkt, dailyOverrides: overrides };
    }),
    kpis: (kpis.data || []).map(function(r) { return { shopId: r.shop_id, month: r.month, kpiAmount: r.kpi_amount || 0 }; }),
  };
}

// ----- Kế hoạch tuần: sku-data/kehoach-ngay/<mã shop>/tuan-<YYYY-MM của thứ Hai>.json -----

const weekPath = function(shopId: string, month: string): string { return 'kehoach-ngay/' + encodeURIComponent(shopId) + '/tuan-' + month + '.json'; };

// Tháng chứa thứ Hai của tuần sau, tuần này và các tuần trong 45 ngày trước
export function khwMonths(today: string): string[] {
  const week = khwMonday(today);
  return Array.from(new Set([-42, -21, 0, 7].map(function(n) { return khnAddDays(week, n).slice(0, 7); })));
}

async function readWeeks(shopId: string, month: string): Promise<KhwPlan[]> {
  const j = await readJson<{ weeks?: KhwPlan[] }>(weekPath(shopId, month));
  return (j && j.weeks) || [];
}

export async function khwPlansOf(shopIds: string[], months: string[]): Promise<KhwPlan[]> {
  const jobs: Array<Promise<KhwPlan[]>> = [];
  shopIds.forEach(function(s) { months.forEach(function(m) { jobs.push(readWeeks(s, m)); }); });
  return (await Promise.all(jobs)).reduce(function(a, l) { return a.concat(l); }, [] as KhwPlan[]);
}

// Đọc bản mới nhất -> áp thay đổi -> ghi lại. Hàm fn ném lỗi thì không ghi gì.
export async function khwMutate(shopId: string, weekStart: string, fn: (list: KhwPlan[]) => KhwPlan[]): Promise<void> {
  const month = weekStart.slice(0, 7);
  const next = fn(await readWeeks(shopId, month));
  await writeJson(weekPath(shopId, month), { weeks: next });
}

// Chỉ tiêu tuần theo kế hoạch tháng, máy chủ tự tính để người nộp không sửa được
export async function khwServerTarget(shop: Shop, weekStart: string): Promise<number> {
  const months = Array.from(new Set(khwDays(weekStart).map(function(d) { return d.slice(0, 7); })));
  return khwPlanTarget(shop, weekStart, await khnLoadTargets(months));
}

// ----- Việc quan trọng hôm nay: sku-data/kehoach-ngay/_viec/<mã người>/<YYYY-MM>.json -----

const focusPath = function(userId: string, month: string): string { return 'kehoach-ngay/_viec/' + encodeURIComponent(userId) + '/' + month + '.json'; };

async function readFocus(userId: string, month: string): Promise<KhFocus[]> {
  const j = await readJson<{ focus?: KhFocus[] }>(focusPath(userId, month));
  return (j && j.focus) || [];
}

export async function khfOf(userIds: string[], months: string[]): Promise<KhFocus[]> {
  const jobs: Array<Promise<KhFocus[]>> = [];
  userIds.forEach(function(u) { months.forEach(function(m) { jobs.push(readFocus(u, m)); }); });
  return (await Promise.all(jobs)).reduce(function(a, l) { return a.concat(l); }, [] as KhFocus[]);
}

// Ghi việc của một người. Trả chuỗi lý do khi sai quy tắc (không ghi gì), rỗng khi đã ghi.
export async function khfMutate(userId: string, action: KhfAction): Promise<string> {
  const today = khnToday();
  const month = today.slice(0, 7);
  const old = await readFocus(userId, month);
  let next: KhFocus[];
  try { next = khfApply(old, action, userId, today, new Date()); }
  catch (e) { return e instanceof Error ? e.message : 'Không hợp lệ'; }
  await writeJson(focusPath(userId, month), { focus: next });
  return '';
}
