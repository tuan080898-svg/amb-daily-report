// Bám mục tiêu của đội booking theo tháng: doanh số, KOC, video, mẫu, chi phí và đầu việc của từng người.
// Phần thuần (không đọc/ghi) dùng chung cho máy chủ, trang web và kiểm thử.
// Số KOC chốt, video lên, mẫu gửi lấy tự động từ báo cáo booking (khkActual); doanh số, chi phí và việc do người booking tự báo hằng ngày.

import { khkElapsed, khkPace, type KhkPace } from './ke-hoach-koc';

export interface BkTask {
  id: string;
  group: string; // nhóm việc, VD "Mở rộng KOC mới"
  text: string;
  target: number; // 0 = việc tick xong; > 0 = việc đếm số lượng
  count: number; // số đã làm (chỉ dùng khi target > 0)
  due: string; // YYYY-MM-DD, rỗng = cuối tháng
  done: boolean;
  doneAt?: string;
  note: string;
}

export interface BkLog { date: string; revenue: number; spend: number; note: string; at: string }

export interface BkPerson {
  name: string; // trùng tên trong báo cáo booking để lấy số tự động
  revenueLast: number; // doanh số tháng trước
  revenueTarget: number;
  kocTarget: number;
  videoTarget: number;
  sampleTarget: number; // số mẫu cần gửi, 0 = không theo dõi
  budgetCap: number; // trần chi phí booking (đ), 0 = chưa đặt
  tasks: BkTask[];
  logs: BkLog[];
}

export interface BkPlan { month: string; companyTarget: number; people: BkPerson[]; updatedBy: string; updatedAt: string }

export type BkAction =
  | { type: 'task'; name: string; id: string; done: boolean; count: number; note: string }
  | { type: 'log'; name: string; date: string; revenue: number; spend: number; note: string }
  | { type: 'delLog'; name: string; date: string };

export const bkSame = function(a: string, b: string): boolean { return a.trim().toLowerCase() === b.trim().toLowerCase(); };

export function bkNewPlan(month: string): BkPlan { return { month: month, companyTarget: 0, people: [], updatedBy: '', updatedAt: '' }; }

export function bkNewPerson(name: string): BkPerson {
  return { name: name, revenueLast: 0, revenueTarget: 0, kocTarget: 0, videoTarget: 0, sampleTarget: 0, budgetCap: 0, tasks: [], logs: [] };
}

export function bkDue(t: BkTask, month: string): string {
  return t.due || new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
}

export const bkIsOverdue = function(t: BkTask, month: string, today: string): boolean { return !bkTaskDone(t) && bkDue(t, month) < today; };

export const bkTaskDone = function(t: BkTask): boolean { return t.target > 0 ? t.count >= t.target : t.done; };

// ----- Làm sạch dữ liệu admin gửi lên -----
const num = function(x: unknown, max: number): number | null { const n = Number(x); return isFinite(n) && n >= 0 && n <= max ? n : null; };
const txt = function(x: unknown, max: number): string { return typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, max) : ''; };
const isDate = function(s: unknown): s is string { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)); };

export function bkClean(x: unknown, by: string): BkPlan | null {
  if (!x || typeof x !== 'object') return null;
  const p = x as Partial<BkPlan>;
  if (typeof p.month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(p.month)) return null;
  const companyTarget = num(p.companyTarget, 1e13);
  if (companyTarget === null || !Array.isArray(p.people) || p.people.length > 20) return null;
  const people: BkPerson[] = [];
  for (const q of p.people as unknown[]) {
    const r = q as Partial<BkPerson>;
    if (!r || typeof r.name !== 'string') return null;
    const name = txt(r.name, 60);
    if (!name || people.some(function(o) { return bkSame(o.name, name); })) return null;
    const f = [num(r.revenueLast, 1e13), num(r.revenueTarget, 1e13), num(r.kocTarget, 1e5), num(r.videoTarget, 1e5), num(r.sampleTarget, 1e5), num(r.budgetCap, 1e11)];
    if (f.some(function(v) { return v === null; }) || !Array.isArray(r.tasks) || r.tasks.length > 60) return null;
    const tasks: BkTask[] = [];
    for (const t of r.tasks as unknown[]) {
      const u = t as Partial<BkTask>;
      const target = num(u && u.target, 1e6), count = num(u && u.count, 1e6);
      const id = txt(u && u.id, 40), text = txt(u && u.text, 300);
      if (!u || target === null || !id || !text || tasks.some(function(o) { return o.id === id; })) return null;
      const due = u.due ? (isDate(u.due) ? u.due : null) : '';
      if (due === null) return null;
      tasks.push({ id: id, group: txt(u.group, 60), text: text, target: Math.round(target), count: Math.round(count || 0), due: due, done: u.done === true, doneAt: typeof u.doneAt === 'string' ? u.doneAt.slice(0, 30) : undefined, note: txt(u.note, 300) });
    }
    const logs: BkLog[] = [];
    for (const l of (Array.isArray(r.logs) ? r.logs : []).slice(0, 400) as unknown[]) {
      const g = l as Partial<BkLog>;
      const revenue = num(g && g.revenue, 1e13), spend = num(g && g.spend, 1e11);
      if (g && isDate(g.date) && revenue !== null && spend !== null) logs.push({ date: g.date, revenue: Math.round(revenue), spend: Math.round(spend), note: txt(g.note, 300), at: txt(g.at, 30) });
    }
    people.push({ name: name, revenueLast: Math.round(f[0] as number), revenueTarget: Math.round(f[1] as number), kocTarget: Math.round(f[2] as number), videoTarget: Math.round(f[3] as number), sampleTarget: Math.round(f[4] as number), budgetCap: Math.round(f[5] as number), tasks: tasks, logs: logs });
  }
  return { month: p.month, companyTarget: Math.round(companyTarget), people: people, updatedBy: by.slice(0, 60), updatedAt: new Date().toISOString() };
}

// Admin lưu cấu trúc và chỉ tiêu; phần người booking đã báo (log, việc xong, số đếm, ghi chú) giữ theo bản đã lưu để không bị ghi đè.
export function bkMerge(saved: BkPlan | null, incoming: BkPlan): BkPlan {
  if (!saved) return incoming;
  return Object.assign({}, incoming, {
    people: incoming.people.map(function(p) {
      const old = saved.people.find(function(o) { return bkSame(o.name, p.name); });
      if (!old) return Object.assign({}, p, { logs: [] as BkLog[], tasks: p.tasks.map(function(t) { return Object.assign({}, t, { done: false, count: 0, doneAt: undefined, note: '' }); }) });
      return Object.assign({}, p, {
        logs: old.logs,
        tasks: p.tasks.map(function(t) {
          const o = old.tasks.find(function(x) { return x.id === t.id; });
          return o ? Object.assign({}, t, { done: o.done, count: Math.min(o.count, 1e6), doneAt: o.doneAt, note: o.note }) : Object.assign({}, t, { done: false, count: 0, doneAt: undefined, note: '' });
        }),
      });
    }),
  });
}

// Áp một thao tác báo cáo. Người booking chỉ thao tác trên tên của chính mình; admin sửa được mọi người.
export function bkApply(plan: BkPlan, a: BkAction, actor: { admin: boolean; name: string }, today: string, nowIso: string): BkPlan {
  if (!actor.admin && !bkSame(actor.name, a.name)) throw new Error('Chỉ báo cáo được phần của chính bạn');
  const i = plan.people.findIndex(function(p) { return bkSame(p.name, a.name); });
  if (i < 0) throw new Error('Không thấy ' + a.name + ' trong kế hoạch tháng ' + plan.month);
  const p = plan.people[i];
  let next: BkPerson;
  if (a.type === 'task') {
    const t = p.tasks.find(function(x) { return x.id === a.id; });
    if (!t) throw new Error('Không thấy đầu việc này');
    const count = t.target > 0 ? Math.max(0, Math.min(1e6, Math.round(Number(a.count) || 0))) : 0;
    const done = t.target > 0 ? count >= t.target : a.done === true;
    next = Object.assign({}, p, { tasks: p.tasks.map(function(x) {
      return x.id !== a.id ? x : Object.assign({}, x, { count: count, done: done, doneAt: done ? x.doneAt || nowIso : undefined, note: txt(a.note, 300) });
    }) });
  } else if (a.type === 'log') {
    if (!isDate(a.date) || a.date.slice(0, 7) !== plan.month) throw new Error('Ngày báo cáo phải nằm trong tháng ' + plan.month);
    if (a.date > today) throw new Error('Chưa báo trước cho ngày chưa tới');
    if (!actor.admin && a.date < addDays(today, -7)) throw new Error('Chỉ báo bù được trong 7 ngày gần nhất, ngày cũ hơn nhờ admin');
    const revenue = num(a.revenue, 1e13), spend = num(a.spend, 1e11);
    if (revenue === null || spend === null) throw new Error('Số tiền không hợp lệ');
    const log: BkLog = { date: a.date, revenue: Math.round(revenue), spend: Math.round(spend), note: txt(a.note, 300), at: nowIso };
    next = Object.assign({}, p, { logs: p.logs.filter(function(l) { return l.date !== a.date; }).concat(log).sort(function(x, y) { return x.date < y.date ? -1 : 1; }) });
  } else {
    if (!actor.admin && a.date < addDays(today, -7)) throw new Error('Chỉ xóa được báo cáo trong 7 ngày gần nhất');
    next = Object.assign({}, p, { logs: p.logs.filter(function(l) { return l.date !== a.date; }) });
  }
  return Object.assign({}, plan, { people: plan.people.map(function(x, k) { return k === i ? next : x; }) });
}

function addDays(date: string, n: number): string {
  return new Date(new Date(date + 'T00:00:00Z').getTime() + n * 86400000).toISOString().slice(0, 10);
}

// ----- Tính tiến độ -----
export interface BkAuto { booked: number; sent: number; video: number }
export interface BkStats {
  revenue: number; spend: number; lastLog: string;
  revenuePace: KhkPace; kocPace: KhkPace; videoPace: KhkPace; samplePace: KhkPace;
  tasksDone: number; tasksTotal: number; overdue: number; spendPct: number | null; behind: number;
}

export function bkStats(p: BkPerson, plan: BkPlan, today: string, auto: BkAuto | null): BkStats {
  const elapsed = khkElapsed(plan.month, today);
  const revenue = p.logs.reduce(function(s, l) { return s + l.revenue; }, 0);
  const spend = p.logs.reduce(function(s, l) { return s + l.spend; }, 0);
  const revenuePace = p.revenueTarget > 0 ? khkPace(revenue, p.revenueTarget, elapsed) : 'chua';
  const kocPace = auto && p.kocTarget > 0 ? khkPace(auto.booked, p.kocTarget, elapsed) : 'chua';
  const videoPace = auto && p.videoTarget > 0 ? khkPace(auto.video, p.videoTarget, elapsed) : 'chua';
  const samplePace = auto && p.sampleTarget > 0 ? khkPace(auto.sent, p.sampleTarget, elapsed) : 'chua';
  const overdue = p.tasks.filter(function(t) { return bkIsOverdue(t, plan.month, today); }).length;
  const paces = [revenuePace, kocPace, videoPace, samplePace];
  const behind = paces.filter(function(x) { return x === 'cham'; }).length + (overdue > 0 ? 1 : 0);
  return {
    revenue: revenue, spend: spend, lastLog: p.logs.length ? p.logs[p.logs.length - 1].date : '',
    revenuePace: revenuePace, kocPace: kocPace, videoPace: videoPace, samplePace: samplePace,
    tasksDone: p.tasks.filter(bkTaskDone).length, tasksTotal: p.tasks.length, overdue: overdue,
    spendPct: revenue > 0 ? spend / revenue : null, behind: behind,
  };
}

// Tổng đội: mục tiêu đã đặt so với mục tiêu công ty giao
export function bkTeam(plan: BkPlan) {
  const set = plan.people.reduce(function(s, p) { return s + p.revenueTarget; }, 0);
  const last = plan.people.reduce(function(s, p) { return s + p.revenueLast; }, 0);
  const done = plan.people.reduce(function(s, p) { return s + p.logs.reduce(function(a, l) { return a + l.revenue; }, 0); }, 0);
  return { set: set, last: last, done: done, gap: Math.max(0, plan.companyTarget - set), growthNeeded: last > 0 ? plan.companyTarget / last - 1 : null };
}

// ----- Kế hoạch tháng 12/2026: nạp từ 3 bản kế hoạch của Trinh, Chi, Trang -----
let seq = 0;
const T = function(prefix: string, group: string, text: string, target = 0, due = ''): BkTask {
  seq++;
  return { id: prefix + seq, group: group, text: text, target: target, count: 0, due: due, done: false, note: '' };
};

export function bkSeed(month: string): BkPlan {
  seq = 0;
  const d = month + '-';
  const trinh: BkPerson = Object.assign(bkNewPerson('Ngọc Trinh'), {
    revenueLast: 697241955, revenueTarget: 840000000, kocTarget: 235, videoTarget: 670, budgetCap: 0,
    tasks: [
      T('a', 'Mở rộng KOC mới', 'Tìm KOC chuyên review đồ gia dụng, mẹo vặt, dọn dẹp nhà cửa'),
      T('a', 'Mở rộng KOC mới', 'Booking thêm KOC oneshoot', 0),
      T('a', 'Mở rộng KOC mới', 'Ưu tiên KOC đã có video bán hàng và lịch sử phát sinh đơn'),
      T('a', 'Mở rộng KOC mới', 'Tìm thêm KOC quy mô nhỏ, nội dung chân thực, tương tác tốt'),
      T('a', 'Tăng video từ KOC cũ', 'KOC đã có đơn: đề xuất đăng thêm 2-3 video'),
      T('a', 'Tăng video từ KOC cũ', 'KOC có lượt xem tốt chưa có đơn: thử đổi cách triển khai nội dung'),
      T('a', 'Tăng video từ KOC cũ', 'KOC có video chuyển đổi tốt: đề xuất booking thêm video oneshoot'),
      T('a', 'Tăng video từ KOC cũ', 'KOC chưa đăng video: theo sát lịch đăng và hỗ trợ ý tưởng'),
      T('a', 'Tối ưu nội dung', 'Video test sản phẩm thực tế, giải quyết nỗi đau, review trải nghiệm, oneshoot'),
      T('a', 'Tối ưu nội dung', 'Gửi KOC video cảnh test sản phẩm để lồng ghép vào video'),
      T('a', 'Tối ưu chi phí booking', 'Ưu tiên job Free Cast, gửi mẫu đổi video'),
      T('a', 'Tối ưu chi phí booking', 'KOC đòi cast: thương lượng chuyển một phần sang hoa hồng; chỉ cast KOC đã có dữ liệu chuyển đổi'),
      T('a', 'Tối ưu chi phí booking', 'Đề xuất trần chi phí booking với Sếp (chưa có trong kế hoạch)', 0, d + '05'),
      T('a', 'Tối ưu chi phí booking', 'Tách doanh số mục tiêu keo vá tường và sofa (chưa có trong kế hoạch)', 0, d + '05'),
    ],
  });
  const chi: BkPerson = Object.assign(bkNewPerson('Chi'), {
    revenueLast: 533439368, revenueTarget: 640127242, kocTarget: 232, videoTarget: 624, sampleTarget: 244, budgetCap: 19203817,
    tasks: [
      T('b', 'Phễu booking', 'Xử lý tin nhắn KOC', 2004),
      T('b', 'Phễu booking', 'Liên hệ KOC trên TikTok', 935),
      T('b', 'Gửi mẫu', 'Gửi mẫu Bột thông cống', 72),
      T('b', 'Gửi mẫu', 'Gửi mẫu Gel thông cống', 77),
      T('b', 'Gửi mẫu', 'Gửi mẫu Nước tẩy lồng', 95),
      T('b', 'Gửi mẫu', 'Lên kế hoạch gửi mẫu cho Sơn phủ tường, Hút ẩm (đang để trống)', 0, d + '05'),
      T('b', 'Content', 'Nhân rộng content Gel thông cống dạng review (KOC đạt 41,15tr)'),
      T('b', 'Content', 'Nhân rộng content Bột thông cống dạng oneshot dùng trực tiếp (KOC đạt 89,77tr)'),
      T('b', 'Content', 'Nhân rộng content Nước tẩy lồng dạng oneshot (KOC đạt 60,31tr)'),
      T('b', 'Content', 'Tìm content tốt cho Hút ẩm, Sơn (đang để trống)', 0, d + '10'),
      T('b', 'Hàng hóa', 'Đối chiếu tồn kho thực với sản lượng cần bán: Gel 2.124, Bột 5.671, Nước tẩy lồng 2.268', 0, d + '03'),
      T('b', 'Chi phí', 'Giữ chi phí booking trong trần 3% doanh số (19,2tr)'),
    ],
  });
  const trang: BkPerson = Object.assign(bkNewPerson('Nguyễn Thị Trang'), {
    revenueLast: 636100000, revenueTarget: 766240000, kocTarget: 150, videoTarget: 120, budgetCap: 35000000,
    tasks: [
      T('c', 'Viên diệt gián (476,5tr)', 'Duy trì content gián trong nhà, vị trí trú ẩn, cách dùng, phòng ngừa; đề xuất nhập thêm hàng'),
      T('c', 'Khử mùi tủ lạnh (63,7tr)', 'Content tủ lạnh có mùi, vệ sinh tủ lạnh, trải nghiệm cam-chanh (ưu tiên cao)'),
      T('c', 'Túi sưởi chân (144,5tr)', 'Chuẩn bị KOC và bổ sung hàng các mẫu, tăng tốc khi có đợt rét'),
      T('c', 'Túi sưởi tay (75,9tr)', 'Chuẩn bị KOC; ưu tiên hàng GH14, GH15, GH16; content tay lạnh khi học và làm việc'),
      T('c', 'Vệ sinh điều hòa (5,5tr)', 'Duy trì chọn lọc: hướng dẫn vệ sinh, trải nghiệm sản phẩm'),
      T('c', 'Booking', '30 KOC chất lượng có phát sinh đơn và tiềm năng tái booking', 30),
      T('c', 'Chưa rõ trong kế hoạch', 'Thống nhất số lượt booking: bảng ghi 308, mục tiêu ghi 150, tháng 11 là 345', 0, d + '05'),
      T('c', 'Chưa rõ trong kế hoạch', 'Sửa đầu trang kế hoạch (đang ghi tháng 11 là 2 tỷ, KPI 2,5 tỷ) theo bảng 636,1tr lên 766,24tr', 0, d + '05'),
    ],
  });
  return { month: month, companyTarget: 2500000000, people: [trinh, chi, trang], updatedBy: '', updatedAt: '' };
}

export const bkElapsed = khkElapsed;
