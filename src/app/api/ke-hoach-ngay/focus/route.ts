import { NextRequest, NextResponse } from 'next/server';
import { sessionUser } from '@/lib/server-security';
import { khfMutate, khfOf, khnUsers } from '@/lib/ke-hoach-ngay-server';
import { khnAddDays, khnToday } from '@/lib/ke-hoach-ngay';
import type { KhfAction } from '@/lib/ke-hoach-nhac';

// Việc quan trọng nhất hôm nay. Mỗi người chỉ chọn và báo xong việc của chính mình; admin xem được của mọi người.
export const dynamic = 'force-dynamic';

function reply(status: number, body: unknown) {
  return NextResponse.json(body, { status: status, headers: { 'Cache-Control': 'no-store' } });
}

async function list(userId: string, admin: boolean) {
  const today = khnToday();
  const months = Array.from(new Set([khnAddDays(today, -7).slice(0, 7), today.slice(0, 7)]));
  const ids = admin ? (await khnUsers()).filter(function(u) { return u.role === 'employee'; }).map(function(u) { return u.id; }) : [userId];
  return { focus: await khfOf(ids, months) };
}

export async function GET(req: NextRequest) {
  try {
    const u = await sessionUser(req);
    if (!u) return reply(401, { error: 'Chưa đăng nhập hoặc phiên đã hết hạn' });
    if (u.role !== 'admin' && u.role !== 'employee') return reply(403, { error: 'Tài khoản này không dùng mục này' });
    return reply(200, await list(u.id, u.role === 'admin'));
  } catch (e) {
    return reply(500, { error: e instanceof Error ? e.message : 'Lỗi hệ thống' });
  }
}

export async function POST(req: NextRequest) {
  try {
    const u = await sessionUser(req);
    if (!u) return reply(401, { error: 'Chưa đăng nhập hoặc phiên đã hết hạn' });
    if (u.role !== 'employee') return reply(403, { error: 'Chỉ nhân viên chọn việc của mình' });
    const body = await req.json().catch(function() { return null; });
    const p = (body && body.payload) || {};
    const date = String(p.date || '');
    const action: KhfAction | null = body?.action === 'set' ? { type: 'set', date: date, text: String(p.text || '') }
      : body?.action === 'done' ? { type: 'done', date: date, done: p.done === true } : null;
    if (!action) return reply(400, { error: 'Yêu cầu không hợp lệ' });
    const rule = await khfMutate(u.id, action);
    if (rule) return reply(400, { error: rule });
    return reply(200, await list(u.id, false));
  } catch (e) {
    return reply(500, { error: e instanceof Error ? e.message : 'Lỗi hệ thống' });
  }
}
