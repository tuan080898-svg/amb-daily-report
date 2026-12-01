import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { adminClient, sessionUser } from '@/lib/server-security';
import { readJson, writeJson } from '@/lib/storage-server';
import { igAppReady } from '@/lib/integrity-lark-app';
import { khlPersonal, khlPraiseText } from '@/lib/ke-hoach-lark';
import { KHN_START, khnToday } from '@/lib/ke-hoach-ngay';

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

type Kind = 'morning' | 'group' | 'evening';
const kindOf = function(x: unknown): Kind { return x === 'morning' || x === 'evening' ? x : 'group'; };

// Mỗi loại tin tự động chỉ gửi một lần mỗi ngày (lịch gọi lại thì bỏ qua)
async function once(kind: Kind): Promise<boolean> {
  const path = 'kehoach-ngay/_gui/' + khnToday() + '.json';
  const log = (await readJson<{ sent?: string[] }>(path))?.sent || [];
  if (log.includes(kind)) return false;
  await writeJson(path, { sent: log.concat(kind) });
  return true;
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

//  GET ?kind=morning : thẻ riêng 8h30 · ?kind=group (mặc định): tin khen vào nhóm 10h30 · ?kind=evening : thẻ riêng 17h
export async function GET(req: NextRequest) {
  try {
    if (!(await cronAllowed(req))) return reply(401, { error: 'Không có quyền' });
    if (khnToday() < KHN_START) return reply(200, { status: 'chua-bat-dau' });
    const kind = kindOf(req.nextUrl.searchParams.get('kind'));
    if (kind === 'group') {
      const text = await khlPraiseText(req.nextUrl.origin);
      if (!text) return reply(200, { status: 'nothing' });
      if (!larkReady()) return reply(500, { error: 'Chưa cài LARK_KEHOACH_WEBHOOK' });
      if (!(await once(kind))) return reply(200, { status: 'da-gui' });
      await send(text);
      return reply(200, { status: 'sent' });
    }
    if (!igAppReady()) return reply(500, { error: 'Chưa cấu hình ứng dụng Lark để gửi tin riêng' });
    if (!(await once(kind))) return reply(200, { status: 'da-gui' });
    const r = await khlPersonal(kind, req.nextUrl.origin, true);
    return reply(200, { status: 'sent', sent: r.sent.length, skipped: r.skipped.length, failed: r.failed.length });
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
    const wantSend = body?.payload?.send === true;
    const kind = kindOf(body?.payload?.kind);
    if (kind === 'group') {
      const text = await khlPraiseText(req.nextUrl.origin);
      if (wantSend && text) await send(text);
      return reply(200, { text: text || 'Hôm qua chưa có điều gì để khen (hoặc chưa nộp báo cáo).', sent: wantSend && !!text });
    }
    if (wantSend && !igAppReady()) return reply(400, { error: 'Chưa cấu hình ứng dụng Lark để gửi tin riêng' });
    const r = await khlPersonal(kind, req.nextUrl.origin, wantSend);
    const note = wantSend ? 'Đã gửi ' + r.sent.length + ' người' + (r.skipped.length ? ', chưa liên kết Lark: ' + r.skipped.join(', ') : '') + (r.failed.length ? '. Lỗi: ' + r.failed.join('; ') : '') + '\n\n' : '';
    return reply(200, { text: note + r.preview, sent: wantSend });
  } catch (e) {
    return reply(500, { error: e instanceof Error ? e.message : 'Lỗi hệ thống' });
  }
}
