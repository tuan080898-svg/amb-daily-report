'use client';

import { useEffect, useState } from 'react';
import { useAppState } from '@/lib/store';
import { dbGetCostBasic, dbSaveKhTiktok } from '@/lib/db';
import { PRODUCT_CATEGORIES, type BookingSnapshot } from '@/lib/booking';
import { KH_DEFAULT_CAP, khAllocGap, khAutoAlloc, khBookingRef, khBookingStaff, khCalc, khNewProduct, khTopSku, type KhPlan, type KhProduct } from '@/lib/ke-hoach-tiktok';
import { khtPlanTotals, khtShiftMonth } from '@/lib/ke-hoach-thang';
import { khkMonthEnd } from '@/lib/ke-hoach-koc';
import { khnMoney } from '@/lib/ke-hoach-ngay';

const card = 'bg-slate-900 border border-slate-700/50 rounded-xl p-4';
const field = 'px-3 py-2 border border-slate-600 rounded-lg text-sm bg-slate-800 text-gray-100';
const btn = 'px-4 py-2 border border-slate-600 rounded-lg text-sm text-gray-200 hover:bg-slate-800 disabled:opacity-40';

function Num({ value, onChange, label, width, decimals }: { value: number; onChange: (n: number) => void; label: string; width?: string; decimals?: boolean }) {
  const [typing, setTyping] = useState<string | null>(null);
  const shown = typing !== null ? typing : value ? new Intl.NumberFormat('vi-VN').format(value) : '';
  return <input aria-label={label} inputMode={decimals ? 'decimal' : 'numeric'} className={field + ' text-right ' + (width || 'w-24')} value={shown} placeholder="0"
    onBlur={function() { setTyping(null); }}
    onChange={function(e) {
      if (decimals) { const t = e.target.value.replace(/[^\d.,]/g, '').slice(0, 5); setTyping(t); onChange(Number(t.replace(',', '.')) || 0); }
      else onChange(Number(e.target.value.replace(/\D/g, '').slice(0, 12)) || 0);
    }} />;
}

// Admin đặt số KOC, video cần lên theo sản phẩm và giao cho từng người.
export default function Editor({ month, initial, snap, catOf, onSaved, onDirty }: {
  month: string; initial: KhPlan; snap: BookingSnapshot | null; catOf: (code: string) => string | null; onSaved: (p: KhPlan) => void; onDirty: (d: boolean) => void;
}) {
  const { currentUser, shops, monthlyPlans } = useAppState();
  const [plan, setPlan] = useState<KhPlan>(initial);
  const [cogs, setCogs] = useState<Record<string, number>>({});
  const [add, setAdd] = useState('');
  const [typedStaff, setTypedStaff] = useState('');
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(function() {
    let alive = true;
    dbGetCostBasic().then(function(c) {
      if (!alive) return;
      const m: Record<string, number> = {};
      c.cogs.forEach(function(e) { m[String(e.sku).trim().toUpperCase()] = Number(e.cost) || 0; });
      setCogs(m);
    }).catch(function() { /* không đọc được giá vốn: nhập tay */ });
    return function() { alive = false; };
  }, []);

  const prev = khtShiftMonth(month, -1);
  const ref = snap ? khBookingRef(snap, prev + '-01', khkMonthEnd(prev), catOf) : null;
  // Doanh số TikTok lấy từ kế hoạch tháng; chưa lập thì giữ số cũ trong kế hoạch KOC
  const shopRevenue: Record<string, number> = {};
  shops.filter(function(s) { return s.channel === 'TikTok'; }).forEach(function(s) {
    const mp = monthlyPlans.find(function(p) { return p.shopId === s.id && p.month === month; });
    if (mp) shopRevenue[s.id] = khtPlanTotals(mp).target;
  });
  const monthTarget = Object.values(shopRevenue).reduce(function(a, b) { return a + b; }, 0);
  const full: KhPlan = monthTarget > 0 ? Object.assign({}, plan, { totalRevenue: monthTarget, shopRevenue: shopRevenue }) : plan;
  const calc = khCalc(full);
  const names = Array.from(new Set((snap ? khBookingStaff(snap) : []).concat(plan.staff)));
  const options = Array.from(new Set(PRODUCT_CATEGORIES.concat(ref ? Object.keys(ref.byCat) : []))).filter(function(n) { return !plan.products.some(function(p) { return p.name === n; }); }).sort(function(a, b) { return a.localeCompare(b, 'vi'); });
  const gaps = plan.products.filter(function(p) { return plan.staff.length > 0 && khAllocGap(plan, p) !== 0; });

  function edit(fn: (p: KhPlan) => KhPlan) { setPlan(fn); setDirty(true); onDirty(true); setMsg(null); }
  function setProd(i: number, patch: Partial<KhProduct>) { edit(function(p) { return Object.assign({}, p, { products: p.products.map(function(x, j) { return j === i ? Object.assign({}, x, patch) : x; }) }); }); }
  function newProduct(name: string): KhProduct {
    const sku = ref ? khTopSku(ref, name) : null;
    return khNewProduct(name, sku ? cogs[sku.toUpperCase()] || 0 : 0);
  }
  function addLast() {
    if (!ref) return;
    const list = Object.keys(ref.byCat).filter(function(n) { return (ref.byCat[n].confirmed > 0 || ref.byCat[n].video > 0) && !plan.products.some(function(p) { return p.name === n; }); })
      .sort(function(a, b) { return ref.byCat[b].confirmed - ref.byCat[a].confirmed; });
    edit(function(p) { return Object.assign({}, p, { products: p.products.concat(list.map(function(n) { return Object.assign(newProduct(n), { koc: ref.byCat[n].confirmed, video: ref.byCat[n].video }); })) }); });
  }
  function toggle(n: string) {
    edit(function(p) {
      const on = p.staff.includes(n);
      return Object.assign({}, p, {
        staff: on ? p.staff.filter(function(x) { return x !== n; }) : p.staff.concat(n),
        // Bỏ người thì bỏ luôn phần đã giao cho người đó
        products: p.products.map(function(x) { const alloc = Object.assign({}, x.alloc); if (on) delete alloc[n]; return Object.assign({}, x, { alloc: alloc }); }),
      });
    });
  }
  async function save() {
    setBusy(true); setMsg(null);
    try {
      const saved = await dbSaveKhTiktok(Object.assign({}, full, { month: month, updatedBy: currentUser?.name || '', updatedAt: new Date().toISOString() }));
      setPlan(saved); setDirty(false); onDirty(false); onSaved(saved);
      setMsg({ ok: true, text: 'Đã lưu kế hoạch KOC.' });
    } catch (e) { setMsg({ ok: false, text: 'Lưu không thành công: ' + (e instanceof Error ? e.message : String(e)) }); }
    setBusy(false);
  }

  return (
    <div className="space-y-3">
      <section className={card + ' space-y-3'}>
        <h2 className="text-sm font-semibold text-gray-100">1. Người booking tham gia</h2>
        <div className="flex flex-wrap gap-2">
          {names.map(function(n) { const on = plan.staff.includes(n); return <button key={n} aria-pressed={on} onClick={function() { toggle(n); }} className={'px-4 py-1.5 rounded-full text-sm border ' + (on ? 'bg-blue-600 border-blue-600 text-white' : 'border-slate-600 text-gray-400 hover:bg-slate-800')}>{on ? '✓ ' : ''}{n}</button>; })}
        </div>
        <div className="flex gap-2">
          <input aria-label="Tên người booking" className={field + ' w-56'} maxLength={60} placeholder="Thêm tên (đúng như trên Lark)" value={typedStaff} onChange={function(e) { setTypedStaff(e.target.value); }} />
          <button className={btn} disabled={!typedStaff.trim() || plan.staff.includes(typedStaff.trim())} onClick={function() { toggle(typedStaff.trim()); setTypedStaff(''); }}>Thêm</button>
        </div>
      </section>

      <section className={card + ' space-y-3'}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-gray-100">2. Sản phẩm, số KOC, video và giao cho từng người</h2>
          <button className={btn} disabled={!plan.staff.length || !plan.products.length} onClick={function() { edit(function(p) { return Object.assign({}, p, { products: khAutoAlloc(p) }); }); }}>Chia đều KOC</button>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={btn} disabled={!ref} onClick={addLast}>+ Lấy sản phẩm và số của tháng trước</button>
          <select aria-label="Chọn sản phẩm" className={field} value={add} onChange={function(e) { setAdd(e.target.value); }}>
            <option value="">Hoặc chọn sản phẩm</option>
            {options.map(function(n) { return <option key={n} value={n}>{n}</option>; })}
          </select>
          <button className={btn} disabled={!add} onClick={function() { const n = add; edit(function(p) { return Object.assign({}, p, { products: p.products.concat(newProduct(n)) }); }); setAdd(''); }}>Thêm</button>
        </div>
        {!plan.products.length && <p className="text-sm text-gray-500">Chưa có sản phẩm.</p>}
        {plan.products.map(function(x, i) {
          const r = ref?.byCat[x.name];
          const gap = plan.staff.length ? khAllocGap(plan, x) : 0;
          return (
            <div key={x.name} className="rounded-lg border border-slate-700/50 bg-slate-800/40 p-3 space-y-2">
              <div className="flex justify-between gap-2">
                <p className="text-sm font-semibold text-gray-100">{x.name} {r && <span className="text-xs font-normal text-gray-500">tháng trước {r.confirmed} KOC chốt, {r.video} video</span>}</p>
                <button className="text-xs text-red-400 underline" onClick={function() { edit(function(p) { return Object.assign({}, p, { products: p.products.filter(function(_, j) { return j !== i; }) }); }); }}>Bỏ</button>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-gray-400">
                <span>KOC cần book <Num label={'KOC ' + x.name} value={x.koc} onChange={function(n) { setProd(i, { koc: n }); }} /></span>
                <span>Video cần lên <Num label={'Video ' + x.name} value={x.video} onChange={function(n) { setProd(i, { video: n }); }} /></span>
                <span>Giá vốn gói gửi (đ) <Num label={'Giá vốn ' + x.name} width="w-28" value={x.kocCost} onChange={function(n) { setProd(i, { kocCost: n }); }} /></span>
                {x.koc > 0 && !x.kocCost && <span className="text-amber-400">chưa có giá vốn, chi phí đang chỉ tính ship</span>}
              </div>
              {plan.staff.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-gray-400 border-t border-slate-700/50 pt-2">
                  {plan.staff.map(function(s) { return <span key={s}>{s} <Num label={s + ' ' + x.name} width="w-16" value={x.alloc[s] || 0} onChange={function(n) { setProd(i, { alloc: Object.assign({}, x.alloc, { [s]: n }) }); }} /></span>; })}
                  {gap !== 0 && <span className="text-amber-400">{gap > 0 ? 'còn ' + gap + ' KOC chưa giao' : 'giao thừa ' + (-gap)}</span>}
                </div>
              )}
            </div>
          );
        })}
      </section>

      <section className={card + ' space-y-3'}>
        <h2 className="text-sm font-semibold text-gray-100">3. Chi phí</h2>
        <div className="flex flex-wrap gap-4 text-xs text-gray-400">
          <span>Phí ship mỗi gói (đ) <Num label="Phí ship" value={plan.shipFee} onChange={function(n) { edit(function(p) { return Object.assign({}, p, { shipFee: n }); }); }} /></span>
          <span>Trần quảng cáo + KOC (% doanh số) <Num decimals label="Trần chi phí" width="w-16" value={plan.capPct} onChange={function(n) { edit(function(p) { return Object.assign({}, p, { capPct: Math.min(100, n) }); }); }} /></span>
          {!plan.capPct && <button className="text-blue-400 underline" onClick={function() { edit(function(p) { return Object.assign({}, p, { capPct: KH_DEFAULT_CAP }); }); }}>Dùng {KH_DEFAULT_CAP}%</button>}
        </div>
        <dl className="grid grid-cols-2 md:grid-cols-4 gap-2 text-sm">
          <div><dt className="text-xs text-gray-500">Doanh số TikTok tháng</dt><dd className="text-gray-100 font-semibold">{full.totalRevenue > 0 ? khnMoney(full.totalRevenue) : '—'}</dd></div>
          <div><dt className="text-xs text-gray-500">Trần quảng cáo + KOC</dt><dd className="text-gray-100 font-semibold">{full.totalRevenue > 0 ? khnMoney(calc.mktCap) : '—'}</dd></div>
          <div><dt className="text-xs text-gray-500">Hàng và ship gửi {calc.kocTotal} KOC</dt><dd className="text-amber-300 font-semibold">{khnMoney(calc.kocSpend)}</dd></div>
          <div><dt className="text-xs text-gray-500">Còn lại cho quảng cáo</dt><dd className={'font-semibold ' + (calc.overCap && full.totalRevenue > 0 ? 'text-red-400' : 'text-emerald-300')}>{full.totalRevenue > 0 ? khnMoney(calc.adsTotal) : '—'}</dd></div>
        </dl>
        {!monthTarget && <p className="text-xs text-amber-400">Shop TikTok chưa có kế hoạch tháng này (mục Tháng), doanh số đang lấy theo số đã lưu trước đó.</p>}
      </section>

      <div className={card + ' flex flex-wrap items-center gap-3 sticky bottom-16 md:bottom-2 z-10 shadow-xl'}>
        <button className="px-5 py-2.5 bg-blue-600 text-white rounded-lg text-sm font-semibold hover:bg-blue-500 disabled:opacity-40" disabled={busy || !dirty} onClick={save}>{busy ? 'Đang lưu...' : dirty ? 'Lưu kế hoạch KOC' : 'Đã lưu'}</button>
        {gaps.length > 0 && <span className="text-xs text-amber-400">{gaps.length} sản phẩm giao chưa khớp số KOC.</span>}
        {msg && <span className={'text-sm ' + (msg.ok ? 'text-emerald-400' : 'text-red-400')} role="status">{msg.text}</span>}
      </div>
    </div>
  );
}
