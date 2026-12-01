'use client';

import { useMemo, useState } from 'react';
import { useAppState } from '@/lib/store';
import { formatCurrency, getTargetForDate } from '@/lib/utils';
import { khnMoney, khnToday } from '@/lib/ke-hoach-ngay';
import { KHT_ADS_CAP, KHT_DOUBLE, KHT_FIXED, khtAdsFromPlan, khtBase, khtBuildPlan, khtDays, khtHistory, khtPlanTotals, khtShiftMonth, type KhtWeights } from '@/lib/ke-hoach-thang';
import Products from './Products';
import Breakdown from './Breakdown';
import Goods from './Goods';
import { CellLabel, ChannelHead, Chip, Segmented, Stat, btn, card, input, primary } from '../ui';

const COLS = 'lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_170px_90px_minmax(0,0.9fr)_150px]';
const digits = function(s: string) { return s.replace(/\D/g, ''); };
const grouped = function(s: string) { return s ? formatCurrency(Number(s)) : ''; };

// ads = % MKT chung; ba ô riêng để trống thì dùng % chung
interface Edit { target: string; ads: string; adsRegular: string; adsDouble: string; adsFixed: string }
interface Special { date: string; weight: string }

export default function MonthPlanPage() {
  const { currentUser } = useAppState();
  const today = khnToday();
  // Từ ngày 20 trở đi thường lập cho tháng sau
  const [month, setMonth] = useState(Number(today.slice(8, 10)) >= 20 ? khtShiftMonth(today.slice(0, 7), 1) : today.slice(0, 7));
  if (!currentUser || currentUser.role !== 'admin') return <div className="p-6 text-red-400">Chỉ admin được lập kế hoạch tháng.</div>;
  // Đổi tháng thì bỏ toàn bộ số đang nhập dở của tháng cũ
  return <MonthForm key={month} month={month} setMonth={setMonth} />;
}

function MonthForm({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  const { shops, users, reports, monthlyPlans, monthlyKPIs, updatePlan, updateKPI, updateReport } = useAppState();
  const today = khnToday();
  const prev = khtShiftMonth(month, -1);
  const prev2 = khtShiftMonth(month, -2);

  const [double, setDouble] = useState(String(KHT_DOUBLE));
  const [fixed, setFixed] = useState(String(KHT_FIXED));
  const [special, setSpecial] = useState<Special[]>([]);
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [growth, setGrowth] = useState('10');
  const [recalc, setRecalc] = useState(false);
  // Mỗi lúc mở chi tiết một shop, xem phân bổ ngày hoặc sản phẩm
  const [open, setOpen] = useState<{ id: string; tab: 'days' | 'products' } | null>(null);
  const [view, setView] = useState<'shops' | 'company'>('shops');
  const [channel, setChannel] = useState<'all' | 'Shopee' | 'TikTok'>('all');
  const [message, setMessage] = useState('');

  const num = function(s: string) { const n = Number(s.replace(',', '.')); return isFinite(n) ? n : NaN; };
  const badWeight = [double, fixed].concat(special.map(function(s) { return s.weight; })).some(function(v) { return v.trim() === '' || !(num(v) >= 0 && num(v) <= 20); });
  const weights: KhtWeights = useMemo(function() {
    const sp: Record<string, number> = {};
    special.forEach(function(s) { if (s.date.startsWith(month) && s.weight.trim() !== '') sp[s.date] = Number(s.weight.replace(',', '.')) || 0; });
    return { double: Number(double.replace(',', '.')) || 0, fixed: Number(fixed.replace(',', '.')) || 0, special: sp };
  }, [double, fixed, special, month]);

  const rows = shops.map(function(shop) {
    const plan = monthlyPlans.find(function(p) { return p.shopId === shop.id && p.month === month; });
    const kpi = monthlyKPIs.find(function(k) { return k.shopId === shop.id && k.month === month; });
    const h1 = khtHistory(reports, shop.id, prev);
    const h2 = khtHistory(reports, shop.id, prev2);
    const saved = plan ? khtPlanTotals(plan) : null;
    const prevAds = h1.revenue > 0 && h1.ads > 0 ? (h1.ads / h1.revenue * 100).toFixed(1) : '';
    const none = { adsRegular: '', adsDouble: '', adsFixed: '' };
    let initial: Edit = Object.assign({ target: '', ads: prevAds }, none);
    if (plan && saved) {
      const t = khtAdsFromPlan(plan);
      const overall = saved.target > 0 ? Math.round(saved.ads / saved.target * 1000) / 10 : 0;
      // Ba loại ngày cùng một % thì hiện ở ô chung, khác nhau thì điền sẵn ba ô riêng
      const same = Math.abs(t.regular - t.double) <= 0.15 && Math.abs(t.regular - t.fixed) <= 0.15;
      initial = Object.assign({ target: String(saved.target), ads: saved.target > 0 ? String(same ? t.regular : overall) : '' },
        same ? none : { adsRegular: String(t.regular), adsDouble: String(t.double), adsFixed: String(t.fixed) });
    }
    const edit = edits[shop.id];
    const value = edit || initial;
    const target = Number(value.target) || 0;
    const ads = value.ads.trim() === '' ? NaN : num(value.ads);
    const one = function(s: string) { return s.trim() === '' ? ads : num(s); };
    const types = { regular: one(value.adsRegular), double: one(value.adsDouble), fixed: one(value.adsFixed) };
    const valid = [types.regular, types.double, types.fixed].every(function(v) { return v >= 0 && v <= 100; });
    const base = khtBase(h1, month, weights);
    const owners = shop.assignedTo.map(function(id) { return users.find(function(u) { return u.id === id; })?.name; }).filter(Boolean).join(', ');
    const error = !edit ? '' : target <= 0 ? 'Chưa có mục tiêu' : !valid ? 'Nhập % MKT từ 0 đến 100 (0 nếu không chạy)' : '';
    // Bảng phân bổ: shop đã lưu và chưa sửa thì là đúng bản đang lưu, còn lại tính theo số đang nhập
    const shown = !edit && plan ? plan : target > 0 && valid && !badWeight ? khtBuildPlan(shop.id, month, target, types, weights) : null;
    const mkt = shown ? khtPlanTotals(shown).ads : 0;
    return { shop: shop, plan: plan, kpi: kpi, h1: h1, h2: h2, value: value, edited: !!edit, target: target, ads: ads, types: types, shown: shown, mkt: mkt, base: base, owners: owners, error: error };
  }).sort(function(a, b) { return a.shop.channel.localeCompare(b.shop.channel) || b.h1.revenue - a.h1.revenue || a.shop.name.localeCompare(b.shop.name); });

  const toSave = rows.filter(function(r) { return r.edited && !r.error; });
  const errors = rows.filter(function(r) { return r.error; }).length;
  const total = rows.reduce(function(s, r) { return s + r.target; }, 0);
  const totalAds = rows.reduce(function(s, r) { return s + r.mkt; }, 0);
  const totalBase = rows.reduce(function(s, r) { return s + r.base; }, 0);
  const planned = rows.filter(function(r) { return r.plan; }).length;

  const setEdit = function(id: string, current: Edit, patch: Partial<Edit>) {
    setMessage('');
    setEdits(function(old) { return Object.assign({}, old, { [id]: Object.assign({}, old[id] || current, patch) }); });
  };

  function fillSuggested() {
    const g = num(growth);
    if (!(g > -100 && g <= 500)) { setMessage('Mức tăng phải từ -99 đến 500%.'); return; }
    const next = Object.assign({}, edits);
    let n = 0;
    rows.forEach(function(r) {
      if (r.plan || r.value.target || r.base <= 0) return; // không đè số đã có
      next[r.shop.id] = Object.assign({}, r.value, { target: String(Math.round(r.base * (1 + g / 100) / 100000) * 100000) });
      n++;
    });
    setEdits(next);
    setMessage(n ? 'Đã điền gợi ý cho ' + n + ' shop, chưa lưu. Xem lại rồi bấm Lưu.' : 'Không có shop nào trống mà đủ dữ liệu tháng trước để gợi ý.');
  }

  // Đổi cách chia ngày: đưa các shop đã có kế hoạch vào danh sách lưu lại
  function resplit() {
    const next = Object.assign({}, edits);
    rows.forEach(function(r) { if (r.plan && !next[r.shop.id]) next[r.shop.id] = r.value; });
    setEdits(next);
    setMessage('Đã đánh dấu các shop có kế hoạch để chia lại ngày. Bấm Lưu để áp dụng.');
  }

  function save() {
    const overwrite = toSave.filter(function(r) { return r.plan; }).length;
    if (overwrite && !window.confirm(overwrite + ' shop đã có kế hoạch tháng này. Lưu sẽ thay chỉ tiêu từng ngày cũ (kể cả ngày đã chỉnh riêng). Tiếp tục?')) return;
    let recalculated = 0;
    toSave.forEach(function(r) {
      const plan = khtBuildPlan(r.shop.id, month, r.target, r.types, weights);
      updatePlan(plan);
      updateKPI({ shopId: r.shop.id, month: month, kpiAmount: r.target });
      if (recalc) {
        reports.forEach(function(rep) {
          if (rep.shopId !== r.shop.id || !rep.date.startsWith(month)) return;
          const t = getTargetForDate(rep.date, plan);
          if (t !== rep.targetRevenue) { updateReport(Object.assign({}, rep, { targetRevenue: t })); recalculated++; }
        });
      }
    });
    setEdits({});
    setMessage('Đã lưu kế hoạch ' + toSave.length + ' shop' + (recalculated ? ', tính lại chỉ tiêu ' + recalculated + ' báo cáo' : '') + '. Nếu hiện thông báo lỗi lưu, số của shop đó được hoàn lại.');
  }

  const label = function(m: string) { return 'T' + Number(m.slice(5, 7)); };
  const channels = (['Shopee', 'TikTok'] as const).filter(function(c) { return (channel === 'all' || channel === c) && rows.some(function(r) { return r.shop.channel === c; }); });
  const growthPct = totalBase > 0 && total > 0 ? (total / totalBase - 1) * 100 : null;
  const mktPct = total > 0 ? totalAds / total * 100 : 0;
  const dayLabel = month ? Number(month.slice(5, 7)) + '/' + Number(month.slice(5, 7)) : '';

  return (
    <div className="p-3 md:p-6 max-w-6xl mx-auto space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-white">Kế hoạch tháng {Number(month.slice(5, 7))}/{month.slice(0, 4)}</h1>
        <input type="month" aria-label="Chọn tháng" className={input} value={month} onChange={function(e) { if (e.target.value && (!Object.keys(edits).length || window.confirm('Bỏ các số đang nhập chưa lưu?'))) setMonth(e.target.value); }} />
      </div>

      <div className="max-w-full overflow-x-auto"><Segmented label="Chế độ xem" value={view} onChange={setView} options={[{ id: 'shops', text: 'Chỉ tiêu từng shop' }, { id: 'company', text: 'Công ty & nhập hàng' }]} /></div>
      {view === 'company' && <Goods month={month} />}

      {/* Giữ phần giao chỉ tiêu khi chuyển chế độ để không mất số đang nhập */}
      <div className={view === 'shops' ? 'space-y-4' : 'hidden'}>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Tổng mục tiêu" value={khnMoney(total)} hint={growthPct !== null ? (growthPct >= 0 ? '+' : '') + growthPct.toFixed(0) + '% so sức bán ' + label(prev) : undefined} />
        <Stat label="Ngân sách MKT" value={khnMoney(totalAds)} tone={mktPct > KHT_ADS_CAP ? 'bad' : 'warn'} hint={total > 0 ? mktPct.toFixed(1) + '% doanh số' + (mktPct > KHT_ADS_CAP ? ' · vượt ' + KHT_ADS_CAP + '%' : '') : undefined} />
        <Stat label={'Sức bán ' + label(prev) + ' quy đổi'} value={totalBase > 0 ? khnMoney(totalBase) : '—'} hint="chưa tính mùa vụ" />
        <Stat label="Shop đã có kế hoạch" value={planned + '/' + shops.length} tone={planned === shops.length ? 'good' : 'warn'} />
      </div>

      <details className={card + ' group'}>
        <summary className="cursor-pointer select-none px-4 py-3 text-sm text-slate-300">
          <span className="font-bold text-white">Cách chia ngày</span> · sale đôi {dayLabel} gấp {double}, ngày 15 và 25 gấp {fixed}{special.length ? ', ' + special.length + ' ngày chiến dịch' : ''} <span className="text-blue-300 underline ml-1">Sửa</span>
        </summary>
        <div className="px-4 pb-4 space-y-3 border-t border-slate-800 pt-3">
          <div className="flex flex-wrap gap-3 items-center">
            <label className="text-sm text-slate-300">Sale đôi gấp<input className={input + ' ml-2 w-16 text-right'} inputMode="decimal" value={double} onChange={function(e) { setDouble(e.target.value); }} /></label>
            <label className="text-sm text-slate-300">Ngày 15, 25 gấp<input className={input + ' ml-2 w-16 text-right'} inputMode="decimal" value={fixed} onChange={function(e) { setFixed(e.target.value); }} /></label>
            <button className={btn} onClick={function() { setSpecial(special.concat({ date: month + '-01', weight: '2' })); }}>+ Thêm ngày chiến dịch</button>
            {planned > 0 && <button className={btn} onClick={resplit}>Chia lại ngày cho shop đã có kế hoạch</button>}
          </div>
          {special.map(function(s, i) {
            const set = function(patch: Partial<Special>) { setSpecial(special.map(function(x, j) { return j === i ? Object.assign({}, x, patch) : x; })); };
            return (
              <div key={i} className="flex flex-wrap items-center gap-2 text-sm text-slate-300">
                <input type="date" aria-label="Ngày chiến dịch" className={input} min={month + '-01'} max={khtDays(month).slice(-1)[0]} value={s.date} onChange={function(e) { set({ date: e.target.value }); }} />
                <span>gấp</span><input aria-label="Hệ số" className={input + ' w-16 text-right'} inputMode="decimal" value={s.weight} onChange={function(e) { set({ weight: e.target.value }); }} />
                <span>lần ngày thường</span>
                <button className="text-red-400 underline" onClick={function() { setSpecial(special.filter(function(_, j) { return j !== i; })); }}>Bỏ</button>
              </div>
            );
          })}
          <p className="text-xs text-slate-400">Hệ số 2 nghĩa là doanh số ngày đó gấp đôi ngày thường.</p>
        </div>
      </details>
      {badWeight && <p className="text-sm text-red-400" role="alert">Hệ số chia ngày phải là số từ 0 đến 20.</p>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented label="Lọc theo sàn" value={channel} onChange={setChannel} options={[{ id: 'all', text: 'Tất cả' }, { id: 'Shopee', text: 'Shopee' }, { id: 'TikTok', text: 'TikTok' }]} />
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-300">
          <label>Tăng so {label(prev)}<input className={input + ' ml-2 w-16 text-right'} inputMode="decimal" value={growth} onChange={function(e) { setGrowth(e.target.value); }} /> %</label>
          <button onClick={fillSuggested} disabled={badWeight} className={btn}>Điền gợi ý cho shop trống</button>
        </div>
      </div>

      <section className={card + ' overflow-hidden'}>
        <div className={'hidden lg:grid gap-3 px-4 py-2 text-xs font-semibold text-slate-400 ' + COLS}>
          <span>Shop</span><span className="text-right">Đã bán {label(prev)}</span><span className="text-right">Mục tiêu (đ)</span><span className="text-right">MKT %</span><span className="text-right">Chi phí MKT</span><span>Trạng thái</span>
        </div>
        {channels.map(function(c) {
          const list = rows.filter(function(r) { return r.shop.channel === c; });
          return (
            <div key={c}>
              <ChannelHead name={c} count={list.length}>Mục tiêu <b className="text-white">{khnMoney(list.reduce(function(s, r) { return s + r.target; }, 0))}</b> · MKT <b className="text-amber-300">{khnMoney(list.reduce(function(s, r) { return s + r.mkt; }, 0))}</b></ChannelHead>
              <ul className="divide-y divide-slate-800">
                {list.map(function(r) {
                  const change = r.base > 0 && r.target > 0 ? (r.target / r.base - 1) * 100 : null;
                  const expanded = open?.id === r.shop.id;
                  const show = function(tab: 'days' | 'products') { setOpen(expanded && open?.tab === tab ? null : { id: r.shop.id, tab: tab }); };
                  return (
                    <li key={r.shop.id} className={expanded ? 'bg-slate-950/60' : ''}>
                      <div className={'grid grid-cols-2 gap-3 px-4 py-3 items-center ' + COLS}>
                        <div className="col-span-2 lg:col-span-1 min-w-0">
                          <p className="text-[15px] font-semibold text-white truncate">{r.shop.name}</p>
                          <p className={'text-xs truncate ' + (r.owners ? 'text-slate-400' : 'text-red-400')}>{r.owners || 'Chưa có người giữ'}</p>
                        </div>
                        <div className="col-span-2 lg:col-span-1 lg:text-right" title={label(prev2) + ': ' + (r.h2.days ? khnMoney(r.h2.revenue) : 'chưa có số')}>
                          <CellLabel>Đã bán {label(prev)}</CellLabel>
                          <p className="text-sm text-slate-100">{r.h1.days ? khnMoney(r.h1.revenue) : '—'}</p>
                          {r.h1.days > 0 && <p className="text-xs text-slate-500">{r.h1.days} ngày có số</p>}
                        </div>
                        <label className="block"><CellLabel>Mục tiêu (đ)</CellLabel>
                          <input aria-label={'Mục tiêu ' + r.shop.name} className={input + ' w-full text-right text-[15px] font-semibold'} inputMode="numeric" value={grouped(r.value.target)} placeholder={r.base ? 'Gợi ý ' + formatCurrency(r.base) : r.kpi ? 'KPI ' + formatCurrency(r.kpi.kpiAmount) : '0'}
                            onChange={function(e) { setEdit(r.shop.id, r.value, { target: digits(e.target.value).slice(0, 13) }); }} />
                        </label>
                        <label className="block"><CellLabel>MKT %</CellLabel>
                          <input aria-label={'MKT phần trăm ' + r.shop.name} className={input + ' w-full text-right ' + (r.ads > KHT_ADS_CAP ? '!border-red-500' : '')} inputMode="decimal" value={r.value.ads} onChange={function(e) {
                            // Cả ba ô riêng đã điền thì ô chung không còn tác dụng: sửa ô chung nghĩa là áp một % cho mọi ngày
                            const all = r.value.adsRegular && r.value.adsDouble && r.value.adsFixed;
                            setEdit(r.shop.id, r.value, Object.assign({ ads: e.target.value.replace(/[^\d.,]/g, '').slice(0, 5) }, all ? { adsRegular: '', adsDouble: '', adsFixed: '' } : {}));
                          }} />
                        </label>
                        <div className="lg:text-right"><CellLabel>Chi phí MKT</CellLabel><p className="text-[15px] font-semibold text-amber-300">{r.shown ? khnMoney(r.mkt) : '—'}</p></div>
                        <div><CellLabel>Trạng thái</CellLabel>
                          {r.error ? <Chip tone="bad">{r.error}</Chip> : r.edited ? <Chip tone="warn">Chưa lưu</Chip> : r.plan ? <Chip tone="good">Đã lưu</Chip> : <Chip tone="muted">Chưa lập</Chip>}
                          {change !== null && <p className="text-xs text-slate-400 mt-1">{(change >= 0 ? '+' : '') + change.toFixed(0)}% so sức bán</p>}
                        </div>
                        <div className="col-span-2 lg:col-span-6 flex gap-4 text-sm">
                          <button className={'underline-offset-4 hover:underline ' + (expanded && open?.tab === 'days' ? 'text-white font-semibold underline' : 'text-blue-300')} aria-expanded={expanded && open?.tab === 'days'} onClick={function() { show('days'); }}>{expanded && open?.tab === 'days' ? '▾' : '▸'} Phân bổ theo ngày</button>
                          <button className={'underline-offset-4 hover:underline ' + (expanded && open?.tab === 'products' ? 'text-white font-semibold underline' : 'text-blue-300')} aria-expanded={expanded && open?.tab === 'products'} onClick={function() { show('products'); }}>{expanded && open?.tab === 'products' ? '▾' : '▸'} Sản phẩm chủ lực</button>
                        </div>
                      </div>
                      {expanded && (
                        <div className="px-4 pb-4">
                          {open?.tab === 'days'
                            ? <Breakdown plan={r.shown} inputs={r.value} base={r.value.ads} onChange={function(patch) { setEdit(r.shop.id, r.value, patch); }} />
                            : <Products shopId={r.shop.id} month={month} prevMonth={prev} growth={r.base > 0 && r.target > 0 ? r.target / r.base : 1} />}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </section>

      </div>

      {/* Thanh lưu chỉ hiện khi có việc cần lưu hoặc vừa có thông báo */}
      {(toSave.length > 0 || errors > 0 || message) && (
        <div className="bg-slate-800 border border-blue-500/50 rounded-2xl p-4 space-y-2 sticky bottom-16 md:bottom-3 z-10 shadow-2xl">
          <div className="flex flex-wrap items-center gap-3">
            {toSave.length > 0 && <button onClick={save} disabled={badWeight} className={primary}>Lưu kế hoạch {toSave.length} shop</button>}
            {toSave.length > 0 && month <= today.slice(0, 7) && (
              <label className="flex items-center gap-2 text-sm text-slate-300"><input type="checkbox" checked={recalc} onChange={function(e) { setRecalc(e.target.checked); }} />Tính lại chỉ tiêu cho báo cáo đã nộp trong tháng này</label>
            )}
            {errors > 0 && <span className="text-sm text-red-300">{errors} shop còn thiếu số, chưa được lưu.</span>}
          </div>
          {message && <p className="text-sm text-emerald-300" role="status">{message}</p>}
        </div>
      )}
    </div>
  );
}
