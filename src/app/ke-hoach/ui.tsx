'use client';

// Thành phần giao diện dùng chung cho các trang kế hoạch: ô số liệu, thanh tiến độ, nhãn trạng thái, bộ lọc kênh.

export const card = 'bg-slate-900 border border-slate-800 rounded-2xl';
export const input = 'px-3 py-2 border border-slate-600 rounded-lg text-sm bg-slate-950 text-white placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-500';
export const btn = 'px-3.5 py-2 border border-slate-600 rounded-lg text-sm text-slate-100 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed';
export const primary = 'px-5 py-2.5 bg-blue-600 text-white rounded-lg text-sm font-semibold hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed';

export type Tone = 'good' | 'warn' | 'bad' | 'info' | 'muted';
const TEXT: Record<Tone, string> = { good: 'text-emerald-400', warn: 'text-amber-300', bad: 'text-red-400', info: 'text-blue-300', muted: 'text-slate-400' };
const CHIP: Record<Tone, string> = { good: 'bg-emerald-500/15 text-emerald-300', warn: 'bg-amber-500/15 text-amber-300', bad: 'bg-red-500/15 text-red-300', info: 'bg-blue-500/15 text-blue-300', muted: 'bg-slate-700/40 text-slate-300' };
const FILL: Record<Tone, string> = { good: 'bg-emerald-500', warn: 'bg-amber-400', bad: 'bg-red-500', info: 'bg-blue-500', muted: 'bg-slate-500' };

// Màu theo tỷ lệ đạt: từ 100% xanh, từ ngưỡng đến dưới 100% vàng, dưới ngưỡng đỏ
export function toneOf(ratio: number | null, threshold = 0.9): Tone {
  return ratio === null ? 'muted' : ratio >= 1 ? 'good' : ratio >= threshold ? 'warn' : 'bad';
}

export function Stat({ label, value, hint, tone }: { label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: Tone }) {
  return (
    <div className={card + ' px-4 py-3'}>
      <p className="text-xs font-medium text-slate-400">{label}</p>
      <p className={'text-2xl font-bold leading-tight mt-1 ' + (tone ? TEXT[tone] : 'text-white')}>{value}</p>
      {hint && <div className="text-xs text-slate-400 mt-1">{hint}</div>}
    </div>
  );
}

export function Chip({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return <span className={'inline-block px-2 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ' + CHIP[tone]}>{children}</span>;
}

export function Bar({ ratio, tone, label }: { ratio: number | null; tone: Tone; label: string }) {
  const width = ratio === null ? 0 : Math.max(0, Math.min(1, ratio)) * 100;
  return (
    <div className="h-2 rounded-full bg-slate-800 overflow-hidden" role="img" aria-label={label}>
      <div className={'h-full rounded-full ' + FILL[tone]} style={{ width: width + '%' }} />
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: Array<{ id: T; text: string }>; onChange: (v: T) => void; label: string }) {
  return (
    <div className="inline-flex rounded-lg border border-slate-700 bg-slate-900 p-0.5" role="group" aria-label={label}>
      {options.map(function(o) {
        return <button key={o.id} aria-pressed={value === o.id} onClick={function() { onChange(o.id); }}
          className={'px-3 py-1.5 rounded-md text-sm whitespace-nowrap ' + (value === o.id ? 'bg-blue-600 text-white font-semibold' : 'text-slate-300 hover:bg-slate-800')}>{o.text}</button>;
      })}
    </div>
  );
}

// Nhãn cột chỉ hiện trên màn hẹp (màn rộng đã có hàng tiêu đề)
export function CellLabel({ children }: { children: React.ReactNode }) {
  return <span className="lg:hidden block text-xs text-slate-500 mb-0.5">{children}</span>;
}

export function ChannelHead({ name, count, children }: { name: string; count: number; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 bg-slate-800/60 border-y border-slate-800">
      <h3 className="text-sm font-bold text-white">{name} <span className="font-normal text-slate-400">· {count} shop</span></h3>
      <p className="text-xs text-slate-300">{children}</p>
    </div>
  );
}
