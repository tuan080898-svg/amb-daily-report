// Kế hoạch tuần theo shop: người giữ shop đăng ký mục tiêu và việc, admin duyệt hoặc trả lại.
// Quy tắc thuần, dùng chung cho máy chủ (route /api/ke-hoach-ngay/week) và chế độ dữ liệu mẫu.

import { khnAddDays, khnIsDate, khnShortDate, khnTarget, KHN_MIN_TEXT, type KhnData } from './ke-hoach-ngay';
import type { Shop } from './types';

export const KHW_START = '2026-12-07'; // bản thật: tuần đầu tiên bắt buộc (thứ Hai)
export const KHW_MAX_TASKS = 5;
export const KHW_SUBMIT_HOUR = 10; // nộp trước 10h thứ Hai
export const KHW_REVIEW_HOUR = 12; // duyệt trước 12h thứ Hai

export interface KhwTask { id: string; title: string; due: string; doneAt?: string }

export interface KhwPlan {
  shopId: string;
  weekStart: string; // thứ Hai
  planTarget: number; // chỉ tiêu tuần theo kế hoạch tháng lúc nộp
  target: number; // mức người giữ shop đăng ký
  note: string; // bắt buộc khi đăng ký thấp hơn chỉ tiêu
  tasks: KhwTask[];
  status: 'submitted' | 'approved' | 'returned';
  submittedBy: string;
  submittedByName: string;
  submittedAt: string;
  late: boolean; // lần nộp đầu tiên sau hạn
  reviewedByName?: string;
  reviewedAt?: string;
  feedback?: string;
}

export interface KhwDraft { target: number; note: string; tasks: Array<{ title: string; due: string }> }

export interface KhwActor { id: string; name: string; admin: boolean }

export type KhwAction =
  | { type: 'submit'; shopId: string; weekStart: string; draft: KhwDraft; planTarget: number }
  | { type: 'review'; shopId: string; weekStart: string; approve: boolean; feedback: string; submittedAt: string }
  | { type: 'task'; shopId: string; weekStart: string; taskId: string; done: boolean };

export type KhwState = 'none' | 'late' | 'submitted' | 'returned' | 'approved';

export function khwMonday(date: string): string {
  const day = new Date(date + 'T00:00:00Z').getUTCDay();
  return khnAddDays(date, -((day + 6) % 7));
}

export function khwDays(weekStart: string): string[] {
  return Array.from({ length: 7 }, function(_, i) { return khnAddDays(weekStart, i); });
}

export function khwLabel(weekStart: string): string {
  return khnShortDate(weekStart) + ' - ' + khnShortDate(khnAddDays(weekStart, 6));
}

// Mốc giờ Việt Nam ngày thứ Hai của tuần
function mondayAt(weekStart: string, hour: number): number {
  return new Date(weekStart + 'T00:00:00Z').getTime() + (hour - 7) * 3600000;
}

export function khwIsLate(weekStart: string, now: Date): boolean {
  return now.getTime() > mondayAt(weekStart, KHW_SUBMIT_HOUR);
}

export function khwReviewOverdue(weekStart: string, now: Date): boolean {
  return now.getTime() > mondayAt(weekStart, KHW_REVIEW_HOUR);
}

export function khwState(plan: KhwPlan | undefined, weekStart: string, now: Date): KhwState {
  if (plan) return plan.status;
  return khwIsLate(weekStart, now) ? 'late' : 'none';
}

export function khwFind(plans: KhwPlan[], shopId: string, weekStart: string): KhwPlan | undefined {
  return plans.find(function(p) { return p.shopId === shopId && p.weekStart === weekStart; });
}

export function khwPlanTarget(shop: Shop, weekStart: string, data: Pick<KhnData, 'plans' | 'kpis'>): number {
  return khwDays(weekStart).reduce(function(s, d) { return s + khnTarget(d, shop, data.plans, data.kpis); }, 0);
}

export function khwActual(shopId: string, weekStart: string, data: Pick<KhnData, 'reports'>): { revenue: number; days: number } {
  const end = khnAddDays(weekStart, 6);
  const list = data.reports.filter(function(r) { return r.shopId === shopId && r.date >= weekStart && r.date <= end; });
  return { revenue: list.reduce(function(s, r) { return s + r.actualRevenue; }, 0), days: new Set(list.map(function(r) { return r.date; })).size };
}

export function khwCheck(d: KhwDraft, weekStart: string, planTarget: number): string {
  if (!(d.target > 0 && d.target <= 1e13)) return 'Chưa nhập doanh số đăng ký';
  if (planTarget > 0 && d.target < planTarget && d.note.trim().length < KHN_MIN_TEXT) return 'Đăng ký thấp hơn chỉ tiêu thì phải ghi lý do (ít nhất ' + KHN_MIN_TEXT + ' ký tự)';
  if (!d.tasks.length) return 'Cần ít nhất 1 việc';
  if (d.tasks.length > KHW_MAX_TASKS) return 'Tối đa ' + KHW_MAX_TASKS + ' việc';
  const end = khnAddDays(weekStart, 6);
  for (let i = 0; i < d.tasks.length; i++) {
    const t = d.tasks[i];
    if (t.title.trim().length < KHN_MIN_TEXT) return 'Việc ' + (i + 1) + ': ghi cụ thể hơn (ít nhất ' + KHN_MIN_TEXT + ' ký tự)';
    if (!khnIsDate(t.due) || t.due < weekStart || t.due > end) return 'Việc ' + (i + 1) + ': hạn phải nằm trong tuần';
  }
  return '';
}

// Được đăng ký tuần này và tuần sau
export function khwCanSubmitWeek(weekStart: string, today: string): boolean {
  const now = khwMonday(today);
  return weekStart === now || weekStart === khnAddDays(now, 7);
}

// Áp một thao tác lên danh sách kế hoạch của một shop. Ném lỗi khi sai quy tắc.
export function khwApply(list: KhwPlan[], a: KhwAction, actor: KhwActor, now: Date): KhwPlan[] {
  const old = khwFind(list, a.shopId, a.weekStart);
  const at = now.toISOString();
  const today = new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 10);
  let next: KhwPlan;
  if (a.type === 'submit') {
    if (!khnIsDate(a.weekStart) || khwMonday(a.weekStart) !== a.weekStart || !khwCanSubmitWeek(a.weekStart, today)) throw new Error('Chỉ đăng ký được tuần này hoặc tuần sau');
    if (old && old.status === 'approved') throw new Error('Kế hoạch đã duyệt, không sửa được. Nhờ admin trả lại nếu cần đổi.');
    const bad = khwCheck(a.draft, a.weekStart, a.planTarget);
    if (bad) throw new Error(bad);
    next = {
      shopId: a.shopId, weekStart: a.weekStart, planTarget: a.planTarget, target: Math.round(a.draft.target), note: a.draft.note.trim(),
      tasks: a.draft.tasks.map(function(t, i) {
        const title = t.title.trim();
        // Việc giữ nguyên nội dung thì giữ trạng thái đã xong
        const same = old && old.tasks.find(function(o) { return o.title === title; });
        return { id: 't' + now.getTime() + '-' + i, title: title, due: t.due, doneAt: same ? same.doneAt : undefined };
      }),
      status: 'submitted', submittedBy: actor.id, submittedByName: actor.name, submittedAt: at,
      late: old ? old.late : khwIsLate(a.weekStart, now),
    };
  } else {
    if (!old) throw new Error('Shop chưa nộp kế hoạch tuần này');
    if (a.type === 'review') {
      if (!actor.admin) throw new Error('Chỉ admin được duyệt');
      if (old.submittedAt !== a.submittedAt) throw new Error('Kế hoạch vừa được nộp lại, hãy xem bản mới rồi duyệt');
      if (a.approve && old.status !== 'submitted') throw new Error('Kế hoạch này không ở trạng thái chờ duyệt');
      if (!a.approve && a.feedback.trim().length < KHN_MIN_TEXT) throw new Error('Trả lại thì phải ghi rõ cần sửa gì (ít nhất ' + KHN_MIN_TEXT + ' ký tự)');
      next = Object.assign({}, old, { status: a.approve ? 'approved' as const : 'returned' as const, feedback: a.feedback.trim(), reviewedByName: actor.name, reviewedAt: at });
    } else {
      if (!old.tasks.some(function(t) { return t.id === a.taskId; })) throw new Error('Không tìm thấy việc này, hãy tải lại trang');
      next = Object.assign({}, old, { tasks: old.tasks.map(function(t) { return t.id === a.taskId ? Object.assign({}, t, { doneAt: a.done ? at : undefined }) : t; }) });
    }
  }
  return list.filter(function(p) { return !(p.shopId === a.shopId && p.weekStart === a.weekStart); }).concat(next);
}

export interface KhwOpenTask { shopId: string; weekStart: string; task: KhwTask }

// Việc tuần chưa xong, hạn cũ nhất trước. Kế hoạch bị trả lại thì chờ nộp lại, chưa tính.
export function khwOpenTasks(plans: KhwPlan[]): KhwOpenTask[] {
  const out: KhwOpenTask[] = [];
  plans.forEach(function(p) {
    if (p.status === 'returned') return;
    p.tasks.forEach(function(t) { if (!t.doneAt) out.push({ shopId: p.shopId, weekStart: p.weekStart, task: t }); });
  });
  return out.sort(function(a, b) { return a.task.due.localeCompare(b.task.due); });
}

// Phần kế hoạch tuần trong tin Lark buổi sáng
export function khwMessageLines(shops: Shop[], plans: KhwPlan[], today: string, start: string, now: Date, nameOf: (s: Shop) => string): string[] {
  const week = khwMonday(today);
  const lines: string[] = [];
  const label = function(s: Shop) { return s.name + ' (' + s.channel + ')'; };
  if (week >= start) {
    const sorted = shops.slice().sort(function(a, b) { return a.name.localeCompare(b.name); });
    const missing = sorted.filter(function(s) { return khwState(khwFind(plans, s.id, week), week, now) === 'late'; });
    const returned = sorted.filter(function(s) { return khwFind(plans, s.id, week)?.status === 'returned'; });
    const waiting = sorted.filter(function(s) { return khwFind(plans, s.id, week)?.status === 'submitted'; });
    if (missing.length) lines.push('', '🗓️ Chưa nộp kế hoạch tuần ' + khwLabel(week) + ':', ...missing.map(function(s) { return '• ' + label(s) + ' - ' + nameOf(s); }));
    if (returned.length) lines.push('', '↩️ Kế hoạch tuần bị trả lại, chờ nộp lại:', ...returned.map(function(s) { return '• ' + label(s) + ' - ' + nameOf(s); }));
    if (waiting.length) lines.push('', '🕙 Chờ admin duyệt: ' + waiting.map(function(s) { return s.name; }).join(', '));
  }
  const late = khwOpenTasks(plans).filter(function(x) { return x.task.due < today && x.weekStart >= khnAddDays(week, -7); });
  if (late.length) {
    lines.push('', '📌 Việc tuần quá hạn:');
    late.slice(0, 15).forEach(function(x) {
      const s = shops.find(function(v) { return v.id === x.shopId; });
      if (s) lines.push('• ' + s.name + ': ' + x.task.title.replace(/\s+/g, ' ').replace(/</g, '‹').slice(0, 80) + ' (hạn ' + khnShortDate(x.task.due) + ') - ' + nameOf(s));
    });
    if (late.length > 15) lines.push('• và ' + (late.length - 15) + ' việc khác');
  }
  return lines;
}
