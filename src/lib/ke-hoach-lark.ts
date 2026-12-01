// Gửi và nhận tin kế hoạch qua Lark. Chỉ chạy trên máy chủ.
import { igLarkIds } from './integrity-server';
import { igAppReady, igSendCard } from './integrity-lark-app';
import { khfMutate, khfOf, khnLoadData, khnMonths, khnNotesOf, khnUsers, khwMonths, khwPlansOf } from './ke-hoach-ngay-server';
import { khnAddDays, khnToday, KHN_START } from './ke-hoach-ngay';
import { KHW_START } from './ke-hoach-tuan';
import { khfCard, khfPerson, khfPraise, type KhfButton, type KhfInput, type KhfKind, type KhfPerson } from './ke-hoach-nhac';

export function khlLink(origin: string): string {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return (host ? 'https://' + host : origin) + '/ke-hoach';
}

async function load(): Promise<{ input: KhfInput; users: Awaited<ReturnType<typeof khnUsers>> }> {
  const today = khnToday();
  const data = await khnLoadData(today);
  const users = await khnUsers();
  const shopIds = data.shops.map(function(s) { return s.id; });
  const staff = users.filter(function(u) { return u.role === 'employee'; }).map(function(u) { return u.id; });
  const [notes, weeks, focus] = await Promise.all([
    khnNotesOf(shopIds, khnMonths(today)),
    khwPlansOf(shopIds, khwMonths(today)),
    khfOf(staff, Array.from(new Set([khnAddDays(today, -1).slice(0, 7), today.slice(0, 7)]))),
  ]);
  // Ngày hụt số tính từ KHN_START; kế hoạch tuần chỉ đòi từ KHW_START (lọc ở personOf)
  return { input: { data: data, notes: notes, weeks: weeks, focus: focus, today: today, start: KHN_START, now: new Date() }, users: users };
}

function personOf(user: { id: string; name: string }, input: KhfInput): KhfPerson {
  const p = khfPerson(user, input);
  if (input.today < KHW_START) p.pending = p.pending.filter(function(t) { return !t.includes('kế hoạch tuần'); });
  return p;
}

export interface KhlResult { sent: string[]; skipped: string[]; failed: string[]; preview: string }

// Thẻ riêng cho từng nhân viên đang giữ shop. send = false chỉ trả bản xem trước.
export async function khlPersonal(kind: KhfKind, origin: string, send: boolean): Promise<KhlResult> {
  const { input, users } = await load();
  const ids: Record<string, string> = await igLarkIds().catch(function() { return {}; });
  const link = khlLink(origin);
  const out: KhlResult = { sent: [], skipped: [], failed: [], preview: '' };
  const preview: string[] = [];
  if (!igAppReady()) preview.push('⚠️ Chưa cấu hình ứng dụng Lark (LARK_APP_ID, LARK_APP_SECRET, LARK_VERIFY_TOKEN) nên chưa gửi được tin riêng.', '');
  for (const u of users.filter(function(x) { return x.role === 'employee'; })) {
    const p = personOf(u, input);
    const card = khfCard(p, kind, link);
    if (!card) continue;
    preview.push('👤 ' + u.name + (ids[u.id] ? '' : '  (CHƯA liên kết Lark, sẽ không nhận được)'));
    p.stats.forEach(function(s) { if (kind === 'morning') preview.push('   ' + s.shop.name + ': cần bán ' + Math.round(s.todayTarget).toLocaleString('vi-VN') + 'đ'); });
    preview.push('   Việc hôm nay: ' + (p.focus ? p.focus.text + (p.focus.doneAt ? ' (đã xong)' : '') : 'chưa chọn'));
    p.pending.slice(0, 6).forEach(function(t) { preview.push('   - ' + t); });
    preview.push('');
    if (!ids[u.id]) { out.skipped.push(u.name); continue; }
    if (!send || !igAppReady()) continue;
    try { await igSendCard(ids[u.id], card); out.sent.push(u.name); }
    catch (e) { out.failed.push(u.name + ': ' + (e instanceof Error ? e.message : 'lỗi')); }
  }
  out.preview = preview.join('\n').trim() || 'Không có ai cần nhận tin lúc này.';
  return out;
}

export async function khlPraiseText(origin: string): Promise<string> {
  const { input, users } = await load();
  return khfPraise(input, function(id) { return (users.find(function(u) { return u.id === id; })?.name || '').replace(/[<>]/g, ''); }, khlLink(origin));
}

// Nút bấm trên thẻ (đi qua chung địa chỉ nhận của Integrity). Trả thẻ mới để Lark cập nhật tại chỗ.
export async function khlAction(userId: string, value: Partial<KhfButton>, form: Record<string, unknown>, origin: string): Promise<{ ok: boolean; message: string; card?: unknown }> {
  const date = String(value.d || '');
  const action = value.a === 'done' ? { type: 'done' as const, date: date, done: true }
    : value.a === 'pick' ? { type: 'set' as const, date: date, text: String(value.t || '') }
    : value.a === 'own' ? { type: 'set' as const, date: date, text: String(form.focus || '') } : null;
  if (!action) return { ok: false, message: 'Nút này không còn dùng được' };
  const rule = await khfMutate(userId, action);
  if (rule) return { ok: false, message: rule };
  const { input, users } = await load();
  const me = users.find(function(u) { return u.id === userId; });
  const card = me ? khfCard(personOf(me, input), 'morning', khlLink(origin)) : null;
  return { ok: true, message: value.a === 'done' ? 'Tuyệt! Đã ghi nhận bạn làm xong' : 'Đã chọn việc hôm nay', card: card || undefined };
}
