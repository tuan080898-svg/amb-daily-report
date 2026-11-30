import { NextRequest, NextResponse } from 'next/server';
import { sessionUser, type SessionUser } from '@/lib/server-security';
import { khnMonths, khnMutate, khnNotesOf, khnShops, khnUsers } from '@/lib/ke-hoach-ngay-server';
import { khnCheck, khnIsDate, khnToday, type KhnNote } from '@/lib/ke-hoach-ngay';
import type { Shop } from '@/lib/types';

// Giải trình ngày hụt số và việc khắc phục. Admin thấy mọi shop; nhân viên chỉ shop mình được giao.
export const dynamic = 'force-dynamic';

function reply(status: number, body: unknown) {
  return NextResponse.json(body, { status: status, headers: { 'Cache-Control': 'no-store' } });
}

async function access(req: NextRequest): Promise<{ user: SessionUser; shops: Shop[] } | Response> {
  const user = await sessionUser(req);
  if (!user) return reply(401, { error: 'Chưa đăng nhập hoặc phiên đã hết hạn' });
  if (user.role !== 'admin' && user.role !== 'employee') return reply(403, { error: 'Tài khoản này không dùng trang kế hoạch ngày' });
  const all = await khnShops();
  return { user: user, shops: user.role === 'admin' ? all : all.filter(function(s) { return s.assignedTo.includes(user.id); }) };
}

async function list(shops: Shop[]) {
  return { notes: await khnNotesOf(shops.map(function(s) { return s.id; }), khnMonths(khnToday())) };
}

const text = function(x: unknown, max: number): string { return typeof x === 'string' ? x.trim().slice(0, max) : ''; };
const money = function(x: unknown): number { const n = Number(x); return isFinite(n) && n >= 0 && n <= 1e13 ? Math.round(n) : -1; };

export async function GET(req: NextRequest) {
  try {
    const a = await access(req);
    if (a instanceof Response) return a;
    return reply(200, await list(a.shops));
  } catch (e) {
    return reply(500, { error: e instanceof Error ? e.message : 'Lỗi hệ thống' });
  }
}

export async function POST(req: NextRequest) {
  try {
    const a = await access(req);
    if (a instanceof Response) return a;
    const body = await req.json().catch(function() { return null; });
    const action = String((body && body.action) || '');
    const payload = body && body.payload;
    const mine = function(id: string) { return a.shops.some(function(s) { return s.id === id; }); };
    const today = khnToday();

    if (action === 'explain') {
      if (!Array.isArray(payload) || !payload.length || payload.length > 100) return reply(400, { error: 'Yêu cầu không hợp lệ' });
      const me = (await khnUsers()).find(function(u) { return u.id === a.user.id; });
      const notes: KhnNote[] = [];
      for (const raw of payload as Array<Record<string, unknown>>) {
        const n: KhnNote = {
          shopId: text(raw.shopId, 80), date: text(raw.date, 10), target: money(raw.target), actual: money(raw.actual),
          reason: text(raw.reason, 30), detail: text(raw.detail, 500), action: text(raw.action, 500), due: text(raw.due, 10),
          byId: a.user.id, byName: me ? me.name : a.user.id, at: new Date().toISOString(),
        };
        if (!mine(n.shopId)) return reply(403, { error: 'Shop này không được giao cho bạn' });
        if (!khnIsDate(n.date) || n.date >= today || n.target < 0 || n.actual < 0) return reply(400, { error: 'Ngày hoặc số liệu không hợp lệ' });
        const bad = khnCheck(n, today);
        if (bad) return reply(400, { error: bad });
        notes.push(n);
      }
      // Gom theo file (shop + tháng) rồi ghi lần lượt
      const groups: Record<string, KhnNote[]> = {};
      notes.forEach(function(n) { const k = n.shopId + '|' + n.date.slice(0, 7); (groups[k] = groups[k] || []).push(n); });
      for (const k of Object.keys(groups)) {
        const g = groups[k];
        await khnMutate(g[0].shopId, g[0].date.slice(0, 7), function(old) {
          return old.filter(function(o) { return !g.some(function(n) { return n.date === o.date; }); }).concat(g);
        });
      }
      return reply(200, await list(a.shops));
    }

    if (action === 'done') {
      const shopId = text(payload && payload.shopId, 80), date = text(payload && payload.date, 10);
      if (!mine(shopId)) return reply(403, { error: 'Shop này không được giao cho bạn' });
      if (!khnIsDate(date)) return reply(400, { error: 'Ngày không hợp lệ' });
      let found = false;
      await khnMutate(shopId, date.slice(0, 7), function(old) {
        old.forEach(function(n) { if (n.date === date) { found = true; n.doneAt = payload.done === false ? undefined : new Date().toISOString(); } });
        return old;
      });
      if (!found) return reply(404, { error: 'Không tìm thấy việc này' });
      return reply(200, await list(a.shops));
    }

    return reply(400, { error: 'Yêu cầu không hợp lệ' });
  } catch (e) {
    return reply(500, { error: e instanceof Error ? e.message : 'Lỗi hệ thống' });
  }
}
