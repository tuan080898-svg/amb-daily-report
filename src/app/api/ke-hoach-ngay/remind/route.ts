import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { adminClient, sessionUser } from '@/lib/server-security';
import { igLarkIds } from '@/lib/integrity-server';
import { khnLoadData, khnMonths, khnNotesOf, khnUsers, khwMonths, khwPlansOf } from '@/lib/ke-hoach-ngay-server';
import { KHW_START, khwMessageLines } from '@/lib/ke-hoach-tuan';
import { KHN_START, khnMessage, khnShopStatus, khnToday } from '@/lib/ke-hoach-ngay';
import type { Shop } from '@/lib/types';

// Tin Lark kế hoạch ngày mỗi sáng.
//  GET  : lịch tự động (xem supabase-kehoach-cron.sql), header "Authorization: Bearer <khóa lịch hoặc CRON_SECRET>".
//  POST : admin xem trước hoặc bấm gửi ngay trên trang.
// Biến môi trường trên Vercel: LARK_KEHOACH_WEBHOOK (địa chỉ bot của nhóm Lark nhận tin), tùy chọn LARK_KEHOACH_SIGN.
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function reply(status: number, body: unknown) {
  return NextResponse.json(body, { status: status, headers: { 'Cache-Control': 'no-store' } });
}

function same(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

async function cronAllowed(req: NextRequest): Promise<boolean> {
  const auth = req.headers.get('authorization') || '';
  const given = auth.indexOf('Bearer ') === 0 ? auth.slice(7) : '';
  if (!given) return false;
  const secret = process.env.CRON_SECRET || '';
  if (secret && same(given, secret)) return true;
  const { data, error } = await adminClient().from('amb_cron_token').select('token').eq('id', 1).maybeSingle();
  const token = !error && data ? String(data.token || '') : '';
  return token.length >= 32 && same(given, token);
}

// tagged: gắn thẻ nhắc Lark cho người đã khai mã ở trang Integrity; xem trước thì chỉ dùng tên
async function compose(origin: string, tagged: boolean): Promise<string> {
  const today = khnToday();
  const data = await khnLoadData(today);
  const users = await khnUsers();
  const ids: Record<string, string> = tagged ? await igLarkIds().catch(function() { return {}; }) : {};
  const notes = await khnNotesOf(data.shops.map(function(s) { return s.id; }), khnMonths(today));
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const link = (host ? 'https://' + host : origin) + '/ke-hoach';
  const weeks = await khwPlansOf(data.shops.map(function(s) { return s.id; }), khwMonths(today));
  const nameOf = function(shop: Shop) {
    const names = shop.assignedTo.map(function(id) {
      const u = users.find(function(x) { return x.id === id; });
      if (!u) return '';
      const name = u.name.replace(/[<>]/g, '');
      return ids[id] ? '<at user_id="' + ids[id].replace(/[^\w-]/g, '') + '">' + name + '</at>' : name;
    }).filter(Boolean);
    return names.length ? names.join(', ') : 'CHƯA CÓ NGƯỜI GIỮ';
  };
  // Chỉ nhắc kế hoạch tuần cho shop đang có chỉ tiêu
  const active = data.shops.filter(function(s) { return khnShopStatus(s, data, notes, today, KHN_START).monthTarget > 0; });
  return khnMessage(data, notes, today, KHN_START, nameOf, link, khwMessageLines(active, weeks, today, KHW_START, new Date(), nameOf));
}

function larkReady(): boolean {
  return /^https:\/\/open\.(larksuite\.com|feishu\.cn)\/open-apis\/bot\//.test(process.env.LARK_KEHOACH_WEBHOOK || '');
}

async function send(text: string): Promise<void> {
  if (!larkReady()) throw new Error('Chưa cài LARK_KEHOACH_WEBHOOK (địa chỉ bot của nhóm Lark) trên Vercel');
  const body: Record<string, unknown> = { msg_type: 'text', content: { text: text } };
  const secret = process.env.LARK_KEHOACH_SIGN || '';
  if (secret) {
    const ts = String(Math.floor(Date.now() / 1000));
    body.timestamp = ts;
    body.sign = crypto.createHmac('sha256', ts + '\n' + secret).update('').digest('base64');
  }
  const res = await fetch(process.env.LARK_KEHOACH_WEBHOOK!, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' });
  const j = await res.json().catch(function() { return null; });
  const code = j ? (j.code ?? j.StatusCode) : null;
  if (!res.ok || code !== 0) throw new Error('Lark từ chối tin: ' + (j && (j.msg || j.StatusMessage) || 'HTTP ' + res.status));
}

export async function GET(req: NextRequest) {
  try {
    if (!(await cronAllowed(req))) return reply(401, { error: 'Không có quyền' });
    if (khnToday() < KHN_START) return reply(200, { status: 'chua-bat-dau' });
    const text = await compose(req.nextUrl.origin, true);
    if (!text) return reply(200, { status: 'nothing' });
    await send(text);
    return reply(200, { status: 'sent' });
  } catch (e) {
    return reply(500, { error: e instanceof Error ? e.message : 'Lỗi hệ thống' });
  }
}

export async function POST(req: NextRequest) {
  try {
    const u = await sessionUser(req);
    if (!u) return reply(401, { error: 'Chưa đăng nhập hoặc phiên đã hết hạn' });
    if (u.role !== 'admin') return reply(403, { error: 'Chỉ admin được gửi tin' });
    const body = await req.json().catch(function() { return null; });
    const wantSend = !!(body && body.payload && body.payload.send === true);
    if (wantSend) {
      const text = await compose(req.nextUrl.origin, true);
      if (text) await send(text);
      return reply(200, { text: await compose(req.nextUrl.origin, false), sent: !!text });
    }
    return reply(200, { text: await compose(req.nextUrl.origin, false), sent: false });
  } catch (e) {
    return reply(500, { error: e instanceof Error ? e.message : 'Lỗi hệ thống' });
  }
}
