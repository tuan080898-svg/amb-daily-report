// Nhịp mỗi ngày: việc quan trọng nhất hôm nay, thẻ nhắc riêng sáng và chiều trong Lark, tin khen vào nhóm.
// Nguyên tắc: khen công khai, nhắc riêng. Tin vào nhóm không nêu tên ai đang hụt số hay còn nợ.
// Phần thuần (không đọc/ghi), dùng chung cho máy chủ, trang web và kiểm thử.

import { khnAddDays, khnIsShort, khnMoney, khnReportRow, khnShopStatus, khnShortDate, KHN_THRESHOLD, type KhnData, type KhnNote, type KhnShopStatus } from './ke-hoach-ngay';
import { khwFind, khwMonday, khwOpenTasks, khwState, type KhwPlan } from './ke-hoach-tuan';
import type { Shop } from './types';

export const KHF_MIN = 10;
export const KHF_MAX = 200;

export interface KhFocus { userId: string; date: string; text: string; setAt: string; doneAt?: string }
export type KhfAction = { type: 'set'; date: string; text: string } | { type: 'done'; date: string; done: boolean };

export function khfFind(list: KhFocus[], userId: string, date: string): KhFocus | undefined {
  return list.find(function(f) { return f.userId === userId && f.date === date; });
}

export function khfClean(text: string): string {
  return String(text || '').replace(/\s+/g, ' ').trim().slice(0, KHF_MAX);
}

// Áp thao tác lên danh sách việc của một người. Chỉ chọn và báo xong cho đúng ngày hôm nay.
export function khfApply(list: KhFocus[], a: KhfAction, userId: string, today: string, now: Date): KhFocus[] {
  if (a.date !== today) throw new Error('Thẻ này của ngày ' + khnShortDate(a.date) + ', chỉ thao tác được trong ngày');
  const old = khfFind(list, userId, today);
  let next: KhFocus;
  if (a.type === 'set') {
    const text = khfClean(a.text);
    if (text.length < KHF_MIN) throw new Error('Ghi việc cụ thể hơn (ít nhất ' + KHF_MIN + ' ký tự)');
    if (old && old.doneAt) throw new Error('Việc hôm nay đã báo xong, không đổi được');
    next = { userId: userId, date: today, text: text, setAt: now.toISOString() };
  } else {
    if (!old) throw new Error('Hôm nay bạn chưa chọn việc nào');
    next = Object.assign({}, old, { doneAt: a.done ? old.doneAt || now.toISOString() : undefined });
  }
  return list.filter(function(f) { return !(f.userId === userId && f.date === today); }).concat(next);
}

// Số ngày liên tiếp đạt chỉ tiêu (theo ngưỡng), tính lùi từ ngày cho trước. Thiếu báo cáo là đứt chuỗi.
export function khfStreak(shop: Shop, data: KhnData, from: string): number {
  let n = 0;
  for (let d = from; n < 60; d = khnAddDays(d, -1)) {
    const r = data.reports.find(function(x) { return x.shopId === shop.id && x.date === d; });
    if (!r) break;
    const row = khnReportRow(r, shop, data);
    if (!(row.target > 0) || r.actualRevenue < row.target) break;
    n++;
  }
  return n;
}

export interface KhfPerson {
  userId: string;
  name: string;
  today: string;
  stats: KhnShopStatus[];
  focus?: KhFocus;
  suggestions: string[]; // việc đang dở, gợi ý để chọn làm việc quan trọng hôm nay
  wins: string[];
  pending: string[]; // việc còn thiếu, chỉ nói riêng với người này
}

export interface KhfInput { data: KhnData; notes: KhnNote[]; weeks: KhwPlan[]; focus: KhFocus[]; today: string; start: string; now: Date }

export function khfPerson(user: { id: string; name: string }, input: KhfInput): KhfPerson {
  const today = input.today;
  const yesterday = khnAddDays(today, -1);
  const mine = input.data.shops.filter(function(s) { return s.assignedTo.includes(user.id); });
  const stats = mine.map(function(s) { return khnShopStatus(s, input.data, input.notes, today, input.start); }).filter(function(s) { return s.monthTarget > 0; });
  const ids = stats.map(function(s) { return s.shop.id; });
  const nameOf = function(id: string) { return stats.find(function(s) { return s.shop.id === id; })?.shop.name || ''; };
  const openNotes = input.notes.filter(function(n) { return !n.doneAt && ids.includes(n.shopId); }).sort(function(a, b) { return a.due.localeCompare(b.due); });
  const week = khwMonday(today);
  const openWeek = khwOpenTasks(input.weeks).filter(function(t) { return ids.includes(t.shopId) && t.task.due <= khnAddDays(week, 6); });

  const wins: string[] = [];
  const pending: string[] = [];
  stats.forEach(function(s) {
    const y = s.yesterday;
    if (y.actual !== null && y.target > 0 && !khnIsShort(y.actual, y.target)) {
      const streak = khfStreak(s.shop, input.data, yesterday);
      wins.push(s.shop.name + ' đạt ' + Math.floor(y.actual / y.target * 100) + '% hôm qua' + (streak >= 3 ? ', ' + streak + ' ngày liên tiếp đủ chỉ tiêu' : ''));
    }
    if (y.actual === null) pending.push(s.shop.name + ': chưa nộp báo cáo ngày ' + khnShortDate(y.date));
    if (s.needs.length) pending.push(s.shop.name + ': giải trình ngày ' + s.needs.map(function(n) { return khnShortDate(n.date); }).join(', '));
    if (week >= input.start) {
      const st = khwState(khwFind(input.weeks, s.shop.id, week), week, input.now);
      if (st === 'late' || st === 'none') pending.push(s.shop.name + ': chưa nộp kế hoạch tuần');
      if (st === 'returned') pending.push(s.shop.name + ': kế hoạch tuần bị trả lại, cần sửa');
    }
  });
  const before = khfFind(input.focus, user.id, yesterday);
  if (before && before.doneAt) wins.unshift('Bạn đã làm xong việc quan trọng hôm qua');
  openNotes.filter(function(n) { return n.due < today; }).forEach(function(n) { pending.push(nameOf(n.shopId) + ': việc quá hạn - ' + n.action); });
  openWeek.filter(function(t) { return t.task.due < today; }).forEach(function(t) { pending.push(nameOf(t.shopId) + ': việc tuần quá hạn - ' + t.task.title); });

  const suggestions = Array.from(new Set(
    openNotes.map(function(n) { return { due: n.due, text: nameOf(n.shopId) + ': ' + n.action }; })
      .concat(openWeek.map(function(t) { return { due: t.task.due, text: nameOf(t.shopId) + ': ' + t.task.title }; }))
      .sort(function(a, b) { return a.due.localeCompare(b.due); })
      .map(function(x) { return khfClean(x.text); })
  )).filter(function(t) { return t.length >= KHF_MIN; }).slice(0, 3);

  return { userId: user.id, name: user.name, today: today, stats: stats, focus: khfFind(input.focus, user.id, today), suggestions: suggestions, wins: wins, pending: pending };
}

// ==================== Thẻ Lark (JSON 2.0) ====================

// Giá trị gắn trong nút. k = 'khn' để phân biệt với nút của Integrity (dùng chung một địa chỉ nhận)
export interface KhfButton { k: 'khn'; a: 'pick' | 'own' | 'done'; d: string; t?: string }
export type KhfKind = 'morning' | 'evening';

type El = Record<string, unknown>;
const safe = function(s: string) { return String(s).replace(/</g, '‹').replace(/>/g, '›'); };
const md = function(content: string): El { return { tag: 'markdown', content: content }; };
const plain = function(content: string) { return { tag: 'plain_text', content: content }; };

function button(text: string, type: string, value: KhfButton, formName?: string): El {
  const b: El = { tag: 'button', type: type, text: plain(text), behaviors: [{ type: 'callback', value: value }] };
  if (formName) { b.name = formName; b.form_action_type = 'submit'; }
  return b;
}

function focusBlock(p: KhfPerson): El[] {
  const val = function(a: KhfButton['a'], t?: string): KhfButton { return t ? { k: 'khn', a: a, d: p.today, t: t } : { k: 'khn', a: a, d: p.today }; };
  if (p.focus && p.focus.doneAt) return [md('✅ **Đã xong việc quan trọng hôm nay:** ' + safe(p.focus.text))];
  if (p.focus) return [md('🎯 **Việc quan trọng hôm nay:** ' + safe(p.focus.text)), button('✅ Tôi đã làm xong', 'primary_filled', val('done'))];
  const out: El[] = [md('🎯 **Hôm nay bạn chọn làm việc gì trước?** Chỉ một việc.')];
  p.suggestions.forEach(function(t) { out.push(button(t.length > 70 ? t.slice(0, 67) + '...' : t, 'default', val('pick', t))); });
  out.push({ tag: 'form', name: 'f_focus', elements: [
    { tag: 'input', name: 'focus', label: plain(p.suggestions.length ? 'Hoặc việc khác' : 'Việc của bạn'), label_position: 'top', required: true, max_length: KHF_MAX, placeholder: plain('VD: Đăng ký flash sale cho 3 mã chủ lực') },
    button('Chọn việc này', 'primary_filled', val('own'), 'b_focus'),
  ] });
  return out;
}

const list = function(items: string[], max: number) {
  return items.slice(0, max).map(function(t) { return '• ' + safe(t.length > 140 ? t.slice(0, 137) + '...' : t); }).join('\n') + (items.length > max ? '\n• và ' + (items.length - max) + ' việc khác' : '');
};

// Trả null khi không có gì đáng gửi (buổi chiều đã xong hết; hoặc người không giữ shop nào có chỉ tiêu)
export function khfCard(p: KhfPerson, kind: KhfKind, link: string): Record<string, unknown> | null {
  if (!p.stats.length) return null;
  const done = !!(p.focus && p.focus.doneAt);
  if (kind === 'evening' && done && !p.pending.length) return null;
  const els: El[] = [];
  if (kind === 'morning') {
    if (p.wins.length) els.push(md('👏 ' + p.wins.map(safe).join('\n👏 ')));
    els.push(md(p.stats.map(function(s) {
      const pace = s.planToDate > 0 ? ' · tháng đạt ' + Math.floor(s.monthActual / s.planToDate * 100) + '% tiến độ' : '';
      return '**' + safe(s.shop.name) + '** (' + s.shop.channel + ')\nCần bán **' + khnMoney(s.todayTarget) + '**' + (s.todayMkt === null ? '' : ' · MKT ' + khnMoney(s.todayMkt)) + pace;
    }).join('\n\n')));
  }
  els.push(...focusBlock(p));
  if (p.pending.length) els.push(md('**' + (kind === 'morning' ? 'Còn dở' : 'Trước khi nghỉ, còn') + ':**\n' + list(p.pending, 8)));
  els.push(md('[Mở trong app](' + link + ')'));
  return {
    schema: '2.0', config: { update_multi: true },
    header: { title: plain(kind === 'morning' ? '☀️ Chào ' + p.name + ', hôm nay ' + khnShortDate(p.today) : '🌇 Chốt ngày ' + khnShortDate(p.today)), template: kind === 'morning' ? 'blue' : p.pending.length ? 'orange' : 'turquoise' },
    body: { elements: els },
  };
}

// ==================== Tin khen vào nhóm ====================

// Chỉ nêu điều làm tốt. Phần còn thiếu đã nhắn riêng nên không nhắc tên ai ở đây.
export function khfPraise(input: KhfInput, nameOf: (userId: string) => string, link: string): string {
  const today = input.today;
  const y = khnAddDays(today, -1);
  const names = function(s: Shop) { return s.assignedTo.map(nameOf).filter(Boolean).join(', '); };
  const hits: Array<{ ratio: number; line: string }> = [];
  const streaks: string[] = [];
  const better: Array<{ gain: number; line: string }> = [];
  input.data.shops.forEach(function(s) {
    const r = input.data.reports.find(function(x) { return x.shopId === s.id && x.date === y; });
    if (!r) return;
    const row = khnReportRow(r, s, input.data);
    if (row.target <= 0) return;
    const ratio = r.actualRevenue / row.target;
    const who = names(s) ? ' - ' + names(s) : '';
    if (ratio >= 1) hits.push({ ratio: ratio, line: '• ' + s.name + ': ' + khnMoney(r.actualRevenue) + ' (' + Math.floor(ratio * 100) + '%)' + who });
    const n = khfStreak(s, input.data, y);
    if (n >= 3) streaks.push('• ' + s.name + ': ' + n + ' ngày liên tiếp' + who);
    // Tiến bộ: so tỷ lệ đạt hôm qua với bình quân 7 ngày trước đó của chính shop (ít nhất 4 ngày có số)
    const past: number[] = [];
    for (let i = 1; i <= 7; i++) {
      const d = khnAddDays(y, -i);
      const p = input.data.reports.find(function(x) { return x.shopId === s.id && x.date === d; });
      if (!p) continue;
      const t = khnReportRow(p, s, input.data).target;
      if (t > 0) past.push(p.actualRevenue / t);
    }
    if (past.length >= 4) {
      const gain = ratio - past.reduce(function(a, b) { return a + b; }, 0) / past.length;
      if (gain >= 0.15 && ratio >= KHN_THRESHOLD * 0.8) better.push({ gain: gain, line: '• ' + s.name + ': hơn chính mình ' + Math.round(gain * 100) + ' điểm %' + who });
    }
  });
  const done = input.focus.filter(function(f) { return f.date === y && f.doneAt && nameOf(f.userId); });

  const lines = ['🌟 GHI NHẬN NGÀY ' + khnShortDate(y)];
  if (hits.length) lines.push('', '🎉 Đạt chỉ tiêu:', ...hits.sort(function(a, b) { return b.ratio - a.ratio; }).map(function(h) { return h.line; }));
  if (streaks.length) lines.push('', '🔥 Giữ phong độ:', ...streaks);
  if (better.length) lines.push('', '📈 Tiến bộ nhất:', ...better.sort(function(a, b) { return b.gain - a.gain; }).slice(0, 3).map(function(b) { return b.line; }));
  if (done.length) lines.push('', '✅ Làm xong việc đã chọn:', ...done.map(function(f) { return '• ' + nameOf(f.userId) + ': ' + f.text.replace(/</g, '‹').slice(0, 100); }));
  if (lines.length === 1) return ''; // không có gì để khen thì không gửi
  lines.push('', 'Chúc cả nhà một ngày bán tốt! ' + link);
  return lines.join('\n');
}
