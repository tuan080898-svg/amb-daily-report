import { NextRequest, NextResponse } from 'next/server';
import { sessionUser, type SessionUser } from '@/lib/server-security';
import { khnShops, khnUsers, khwMonths, khwMutate, khwPlansOf, khwServerTarget } from '@/lib/ke-hoach-ngay-server';
import { khnIsDate, khnToday } from '@/lib/ke-hoach-ngay';
import { KHW_MAX_TASKS, khwApply, khwMonday, type KhwAction } from '@/lib/ke-hoach-tuan';
import type { Shop } from '@/lib/types';

// Kế hoạch tuần. Nhân viên nộp và tick việc cho shop mình giữ; chỉ admin duyệt hoặc trả lại.
export const dynamic = 'force-dynamic';

function reply(status: number, body: unknown) {
  return NextResponse.json(body, { status: status, headers: { 'Cache-Control': 'no-store' } });
}

async function access(req: NextRequest): Promise<{ user: SessionUser; shops: Shop[] } | Response> {
  const user = await sessionUser(req);
  if (!user) return reply(401, { error: 'Chưa đăng nhập hoặc phiên đã hết hạn' });
  if (user.role !== 'admin' && user.role !== 'employee') return reply(403, { error: 'Tài khoản này không dùng kế hoạch tuần' });
  const all = await khnShops();
  return { user: user, shops: user.role === 'admin' ? all : all.filter(function(s) { return s.assignedTo.includes(user.id); }) };
}

async function list(shops: Shop[]) {
  return { weeks: await khwPlansOf(shops.map(function(s) { return s.id; }), khwMonths(khnToday())) };
}

const text = function(x: unknown, max: number): string { return typeof x === 'string' ? x.trim().slice(0, max) : ''; };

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
    const p = (body && body.payload) || {};
    const type = String((body && body.action) || '');
    const shopId = text(p.shopId, 80), weekStart = text(p.weekStart, 10);
    const shop = a.shops.find(function(s) { return s.id === shopId; });
    if (!shop) return reply(403, { error: 'Shop này không được giao cho bạn' });
    if (!khnIsDate(weekStart) || khwMonday(weekStart) !== weekStart) return reply(400, { error: 'Tuần không hợp lệ' });

    let action: KhwAction;
    if (type === 'submit') {
      const tasks = Array.isArray(p.draft?.tasks) ? p.draft.tasks.slice(0, KHW_MAX_TASKS + 1) : [];
      action = {
        type: 'submit', shopId: shopId, weekStart: weekStart, planTarget: await khwServerTarget(shop, weekStart),
        draft: {
          target: Number(p.draft?.target) || 0, note: text(p.draft?.note, 500),
          tasks: tasks.map(function(t: { title?: unknown; due?: unknown }) { return { title: text(t?.title, 200), due: text(t?.due, 10) }; }),
        },
      };
    } else if (type === 'review') {
      action = { type: 'review', shopId: shopId, weekStart: weekStart, approve: p.approve === true, feedback: text(p.feedback, 500), submittedAt: text(p.submittedAt, 40) };
    } else if (type === 'task') {
      action = { type: 'task', shopId: shopId, weekStart: weekStart, taskId: text(p.taskId, 40), done: p.done === true };
    } else return reply(400, { error: 'Yêu cầu không hợp lệ' });

    const me = (await khnUsers()).find(function(u) { return u.id === a.user.id; });
    const actor = { id: a.user.id, name: me ? me.name : a.user.id, admin: a.user.role === 'admin' };
    let rule = '';
    await khwMutate(shopId, weekStart, function(old) {
      try { return khwApply(old, action, actor, new Date()); }
      catch (e) { rule = e instanceof Error ? e.message : 'Không hợp lệ'; throw e; }
    }).catch(function(e) { if (!rule) throw e; });
    if (rule) return reply(400, { error: rule });
    return reply(200, await list(a.shops));
  } catch (e) {
    return reply(500, { error: e instanceof Error ? e.message : 'Lỗi hệ thống' });
  }
}
