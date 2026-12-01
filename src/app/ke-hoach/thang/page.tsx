'use client';

import { useMemo, useState } from 'react';
import { useAppState } from '@/lib/store';
import { formatCurrency, getDayType, getTargetForDate } from '@/lib/utils';
import { khnMoney, khnShortDate, khnToday } from '@/lib/ke-hoach-ngay';
import { KHT_ADS_CAP, KHT_DOUBLE, KHT_FIXED, khtAdsFromPlan, khtBase, khtBuildPlan, khtDays, khtHistory, khtPlanTotals, khtShiftMonth, type KhtWeights } from '@/lib/ke-hoach-thang';
import Products from './Products';
import Breakdown from './Breakdown';

const card = 'bg-slate-900 border border-slate-700/50 rounded-xl';
const field = 'px-3 py-2 border border-slate-600 rounded-lg text-sm bg-slate-800 text-gray-100';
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
  const [open, setOpen] = useState('');
  const [split, setSplit] = useState('');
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

  const sample = rows.find(function(r) { return r.target > 0; });
  const preview = sample ? khtBuildPlan(sample.shop.id, month, sample.target, 0, weights) : null;
  const label = function(m: string) { return 'T' + Number(m.slice(5, 7)); };

  return (
    <div className="p-3 md:p-6 max-w-6xl mx-auto space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-100">Kế hoạch tháng {Number(month.slice(5, 7))}/{month.slice(0, 4)}</h1>
          <p className="text-sm text-gray-500 mt-1">Giao chỉ tiêu theo shop. Đã có kế hoạch: {planned}/{shops.length} shop.</p>
        </div>
        <label className="text-xs text-gray-400">Tháng
          <input type="month" className={field + ' ml-2'} value={month} onChange={function(e) { if (e.target.value && (!Object.keys(edits).length || window.confirm('Bỏ các số đang nhập chưa lưu?'))) setMonth(e.target.value); }} />
        </label>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div className={card + ' p-3'}><p className="text-xs text-gray-500">Tổng mục tiêu</p><p className="text-lg md:text-xl font-bold text-gray-100">{khnMoney(total)}</p>
          {totalBase > 0 && total > 0 && <p className="text-xs text-gray-500">{(total / totalBase - 1 >= 0 ? '+' : '') + ((total / totalBase - 1) * 100).toFixed(0)}% so sức bán {label(prev)}</p>}</div>
        <div className={card + ' p-3'}><p className="text-xs text-gray-500">Ngân sách MKT</p><p className="text-lg md:text-xl font-bold text-gray-100">{khnMoney(totalAds)}</p>
          {total > 0 && <p className={'text-xs ' + (totalAds / total * 100 > KHT_ADS_CAP ? 'text-red-400' : 'text-gray-500')}>{(totalAds / total * 100).toFixed(1)}% doanh số</p>}</div>
        <div className={card + ' p-3'}><p className="text-xs text-gray-500">Sức bán {label(prev)} quy đổi</p><p className="text-lg md:text-xl font-bold text-gray-100">{totalBase > 0 ? khnMoney(totalBase) : '—'}</p><p className="text-xs text-gray-500">chưa tính mùa vụ</p></div>
      </div>

      <section className={card + ' p-4 space-y-3'}>
        <h2 className="text-sm font-semibold text-gray-100">1. Cách chia ngày</h2>
        <div className="flex flex-wrap gap-3 items-end">
          <label className="text-xs text-gray-400">Ngày đôi {Number(month.slice(5, 7))}/{Number(month.slice(5, 7))} gấp<input className={field + ' ml-2 w-16 text-right'} inputMode="decimal" value={double} onChange={function(e) { setDouble(e.target.value); }} /></label>
          <label className="text-xs text-gray-400">Ngày 15, 25 gấp<input className={field + ' ml-2 w-16 text-right'} inputMode="decimal" value={fixed} onChange={function(e) { setFixed(e.target.value); }} /></label>
          <button className="text-sm text-blue-400 underline" onClick={function() { setSpecial(special.concat({ date: month + '-01', weight: '2' })); }}>+ Thêm ngày chiến dịch</button>
          {planned > 0 && <button className="text-sm text-blue-400 underline" onClick={resplit}>Chia lại ngày cho shop đã có kế hoạch</button>}
        </div>
        {special.map(function(s, i) {
          const set = function(patch: Partial<Special>) { setSpecial(special.map(function(x, j) { return j === i ? Object.assign({}, x, patch) : x; })); };
          return (
            <div key={i} className="flex flex-wrap items-center gap-2 text-xs text-gray-400">
              <input type="date" aria-label="Ngày chiến dịch" className={field} min={month + '-01'} max={khtDays(month).slice(-1)[0]} value={s.date} onChange={function(e) { set({ date: e.target.value }); }} />
              <span>gấp</span><input aria-label="Hệ số" className={field + ' w-16 text-right'} inputMode="decimal" value={s.weight} onChange={function(e) { set({ weight: e.target.value }); }} />
              <span>lần ngày thường</span>
              <button className="text-red-400 underline" onClick={function() { setSpecial(special.filter(function(_, j) { return j !== i; })); }}>Bỏ</button>
            </div>
          );
        })}
        {badWeight && <p className="text-xs text-red-400" role="alert">Hệ số phải là số từ 0 đến 20.</p>}
        {preview && sample && !badWeight && (
          <p className="text-xs text-gray-500">Ví dụ {sample.shop.name}: ngày thường {khnMoney(preview.regularDayTarget)}
            {khtDays(month).filter(function(d) { return getDayType(d) !== 'regular' || weights.special[d] !== undefined; }).map(function(d) { return ' · ' + khnShortDate(d) + ' ' + khnMoney(getTargetForDate(d, preview)); }).join('')}</p>
        )}
      </section>

      <section className={card + ' p-4 space-y-3'}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-gray-100">2. Chỉ tiêu từng shop</h2>
          <div className="flex items-center gap-2 text-xs text-gray-400">
            <label>Tăng so {label(prev)}<input className={field + ' ml-2 w-16 text-right'} inputMode="decimal" value={growth} onChange={function(e) { setGrowth(e.target.value); }} />%</label>
            <button onClick={fillSuggested} disabled={badWeight} className="px-3 py-2 border border-slate-600 rounded-lg text-sm text-gray-200 hover:bg-slate-800 disabled:opacity-40">Điền gợi ý cho shop trống</button>
          </div>
        </div>
        <ul className="divide-y divide-slate-700/50">
          {rows.map(function(r) {
            const change = r.base > 0 && r.target > 0 ? (r.target / r.base - 1) * 100 : null;
            return (
              <li key={r.shop.id} className="py-3 space-y-2">
                <div className="grid gap-2 md:grid-cols-[1fr_200px_110px_150px] md:items-center">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-gray-100">{r.shop.name} <span className="text-xs text-gray-500">{r.shop.channel}</span></p>
                    <p className="text-xs text-gray-500">{r.owners || <span className="text-red-400">Chưa có người giữ</span>} · {label(prev2)} {r.h2.days ? khnMoney(r.h2.revenue) : '—'} · {label(prev)} {r.h1.days ? khnMoney(r.h1.revenue) + ' (' + r.h1.days + ' ngày)' : 'chưa có số'}</p>
                  </div>
                  <label className="text-xs text-gray-500">Mục tiêu (đ)
                    <input className={field + ' w-full text-right mt-0.5'} inputMode="numeric" value={grouped(r.value.target)} placeholder={r.kpi ? 'KPI ' + formatCurrency(r.kpi.kpiAmount) : r.base ? 'Gợi ý ' + formatCurrency(r.base) : ''}
                      onChange={function(e) { setEdit(r.shop.id, r.value, { target: digits(e.target.value).slice(0, 13) }); }} />
                  </label>
                  <label className="text-xs text-gray-500">MKT chung %
                    <input className={field + ' w-full text-right mt-0.5 ' + (r.ads > KHT_ADS_CAP ? '!border-red-500' : '')} inputMode="decimal" value={r.value.ads} onChange={function(e) {
                      // Cả ba ô riêng đã điền thì ô chung không còn tác dụng: sửa ô chung nghĩa là áp một % cho mọi ngày
                      const all = r.value.adsRegular && r.value.adsDouble && r.value.adsFixed;
                      setEdit(r.shop.id, r.value, Object.assign({ ads: e.target.value.replace(/[^\d.,]/g, '').slice(0, 5) }, all ? { adsRegular: '', adsDouble: '', adsFixed: '' } : {}));
                    }} />
                  </label>
                  <div className="text-xs">
                    {r.error ? <p className="text-red-400">{r.error}</p> : r.edited ? <p className="text-amber-400">Chưa lưu</p> : r.plan ? <p className="text-emerald-400">✓ Đã có kế hoạch</p> : <p className="text-gray-500">Chưa lập</p>}
                    {change !== null && <p className="text-gray-500">{(change >= 0 ? '+' : '') + change.toFixed(0)}% so sức bán</p>}
                    {r.shown && <p className="text-gray-500">MKT {khnMoney(r.mkt)}</p>}
                    <button className="block text-blue-400 underline" aria-expanded={split === r.shop.id} onClick={function() { setSplit(split === r.shop.id ? '' : r.shop.id); }}>{split === r.shop.id ? 'Đóng phân bổ' : 'Phân bổ theo ngày'}</button>
                    <button className="text-blue-400 underline" onClick={function() { setOpen(open === r.shop.id ? '' : r.shop.id); }}>{open === r.shop.id ? 'Đóng sản phẩm' : 'Sản phẩm chủ lực'}</button>
                  </div>
                </div>
                {split !== r.shop.id && r.shown && (
                  <p className="text-xs text-gray-500">Mỗi ngày (doanh số / MKT): thường {khnMoney(r.shown.regularDayTarget)} / <span className="text-amber-300">{khnMoney(r.shown.regularDayMkt)}</span>
                    {' · '}sale đôi {khnMoney(r.shown.saleDoubleDayTarget)} / <span className="text-amber-300">{khnMoney(r.shown.saleDoubleDayMkt ?? r.shown.saleDayMkt)}</span>
                    {' · '}ngày 15 và 25: {khnMoney(r.shown.saleFixedDayTarget)} / <span className="text-amber-300">{khnMoney(r.shown.saleFixedDayMkt ?? r.shown.saleDayMkt)}</span></p>
                )}
                {split === r.shop.id && <Breakdown plan={r.shown} inputs={r.value} base={r.value.ads} onChange={function(patch) { setEdit(r.shop.id, r.value, patch); }} />}
                {open === r.shop.id && <Products shopId={r.shop.id} month={month} prevMonth={prev} growth={r.base > 0 && r.target > 0 ? r.target / r.base : 1} />}
              </li>
            );
          })}
        </ul>
      </section>

      <div className={card + ' p-4 space-y-2 sticky bottom-16 md:bottom-2 z-10 shadow-xl'}>
        <div className="flex flex-wrap items-center gap-3">
          <button onClick={save} disabled={!toSave.length || badWeight} className="px-5 py-2.5 bg-blue-600 text-white rounded-lg text-sm font-semibold hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed">Lưu kế hoạch {toSave.length} shop</button>
          {month <= today.slice(0, 7) && (
            <label className="flex items-center gap-2 text-xs text-gray-400"><input type="checkbox" checked={recalc} onChange={function(e) { setRecalc(e.target.checked); }} />Tính lại chỉ tiêu cho báo cáo đã nộp trong tháng này</label>
          )}
          {errors > 0 && <span className="text-xs text-red-400">{errors} shop còn thiếu số, chưa được lưu.</span>}
        </div>
        {message && <p className="text-sm text-emerald-400" role="status">{message}</p>}
      </div>
    </div>
  );
}
