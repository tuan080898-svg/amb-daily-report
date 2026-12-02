import { NextRequest, NextResponse } from 'next/server';
import { adminClient, sessionUser } from '@/lib/server-security';
import { bkGetPlan, bkIsMonth, bkSavePlan } from '@/lib/ke-hoach-booking-server';
import { bkApply, bkClean, bkMerge, type BkAction } from '@/lib/ke-hoach-booking';
import { khnToday } from '@/lib/ke-hoach-ngay';

// Bám mục tiêu đội booking. Admin lập mục tiêu và đầu việc; mỗi người booking chỉ báo phần của chính mình (doanh số, chi phí, việc xong).
export const dynamic = 'force-dynamic';

function reply(status: number, body: unknown) {
  return NextResponse.json(body, { status: status, headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(req: NextRequest) {
  try {
    const u = await sessionUser(req);
    if (!u) return reply(401, { error: 'Chưa đăng nhập hoặc phiên đã hết hạn' });
    if (u.role !== 'admin' && u.role !== 'employee') return reply(403, { error: 'Tài khoản này không xem được mục tiêu booking' });
    const month = new URL(req.url).searchParams.get('month') || '';
    if (!bkIsMonth(month)) return reply(400, { error: 'Tháng không hợp lệ' });
    return reply(200, { plan: await bkGetPlan(month) });
  } catch (e) {
    return reply(500, { error: e instanceof Error ? e.message : 'Lỗi hệ thống' });
  }
}

export async function POST(req: NextRequest) {
  try {
    const u = await sessionUser(req);
    if (!u) return reply(401, { error: 'Chưa đăng nhập hoặc phiên đã hết hạn' });
    if (u.role !== 'admin' && u.role !== 'employee') return reply(403, { error: 'Tài khoản này không báo cáo được mục này' });
    const body = await req.json().catch(function() { return null; });
    const action = String((body && body.action) || '');
    const payload = body && body.payload;
    const { data: me } = await adminClient().from('users').select('name').eq('id', u.id).maybeSingle();
    const myName = me ? String(me.name) : '';

    if (action === 'save') {
      if (u.role !== 'admin') return reply(403, { error: 'Chỉ admin được lập mục tiêu và đầu việc' });
      const plan = bkClean(payload, myName);
      if (!plan) return reply(400, { error: 'Kế hoạch không hợp lệ (kiểm tra tên trùng, số liệu và ngày)' });
      const merged = bkMerge(await bkGetPlan(plan.month), plan);
      await bkSavePlan(merged);
      return reply(200, { plan: merged });
    }
    if (action === 'act') {
      const a = payload as Partial<BkAction> & { month?: string };
      const month = String((a && a.month) || '');
      if (!bkIsMonth(month) || !a || !['task', 'log', 'delLog'].includes(String(a.type))) return reply(400, { error: 'Yêu cầu không hợp lệ' });
      const plan = await bkGetPlan(month);
      if (!plan) return reply(400, { error: 'Tháng này chưa có kế hoạch' });
      let next;
      try { next = bkApply(plan, a as BkAction, { admin: u.role === 'admin', name: myName }, khnToday(), new Date().toISOString()); }
      catch (e) { return reply(400, { error: e instanceof Error ? e.message : 'Không áp dụng được' }); }
      await bkSavePlan(next);
      return reply(200, { plan: next });
    }
    return reply(400, { error: 'Yêu cầu không hợp lệ' });
  } catch (e) {
    return reply(500, { error: e instanceof Error ? e.message : 'Lỗi hệ thống' });
  }
}
