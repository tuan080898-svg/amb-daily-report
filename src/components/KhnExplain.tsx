'use client';

import { useCallback, useEffect, useState } from 'react';
import { dbGetKhnNotes } from '@/lib/db';
import { IS_SUPABASE_CONFIGURED } from '@/lib/supabase';
import { KHN_REASONS, KHN_START, khnAddDays, khnCheck, khnMoney, khnShortDate, type KhnNeed, type KhnNote } from '@/lib/ke-hoach-ngay';

export const KHN_CHANGED = 'amb-khn-changed';
// Chạy thử bằng dữ liệu mẫu thì tính luôn, không đợi ngày áp dụng
export const KHN_FROM = IS_SUPABASE_CONFIGURED ? KHN_START : '2000-01-01';

// Giải trình đã nộp. notes = null khi đang tải; error khi không đọc được (không được coi là "chưa ai giải trình").
export function useKhnNotes(enabled: boolean) {
  const [notes, setNotes] = useState<KhnNote[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(function() {
    if (!enabled) return;
    dbGetKhnNotes().then(function(n) { setNotes(n); setError(''); }).catch(function(e) { setError(e instanceof Error ? e.message : String(e)); });
  }, [enabled]);
  useEffect(function() {
    load();
    window.addEventListener(KHN_CHANGED, load);
    return function() { window.removeEventListener(KHN_CHANGED, load); };
  }, [load]);
  return { notes: notes, setNotes: setNotes, error: error, reload: load };
}

export interface KhnDraft { reason: string; detail: string; action: string; due: string }
export const khnKey = function(n: { shopId: string; date: string }): string { return n.shopId + '|' + n.date; };
export const khnEmptyDraft = function(today: string): KhnDraft { return { reason: '', detail: '', action: '', due: khnAddDays(today, 1) }; };

export function khnToNote(need: KhnNeed, d: KhnDraft, user: { id: string; name: string }): KhnNote {
  return { shopId: need.shopId, date: need.date, target: need.target, actual: need.actual, reason: d.reason, detail: d.detail.trim(), action: d.action.trim(), due: d.due, byId: user.id, byName: user.name, at: new Date().toISOString() };
}

const field = 'w-full px-3 py-2 border border-slate-600 rounded-lg text-sm bg-slate-800 text-gray-200 placeholder-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-500';

export function KhnForm({ need, shopName, draft, today, onChange }: { need: KhnNeed; shopName: string; draft: KhnDraft; today: string; onChange: (d: KhnDraft) => void }) {
  const set = function(patch: Partial<KhnDraft>) { onChange(Object.assign({}, draft, patch)); };
  const problem = khnCheck(draft, today);
  const id = 'khn-' + need.shopId + '-' + need.date;
  return (
    <fieldset className="rounded-lg border border-red-500/30 bg-red-500/5 p-3 space-y-2">
      <legend className="px-1 text-sm font-semibold text-gray-100">
        {shopName} · ngày {khnShortDate(need.date)}: {khnMoney(need.actual)} / {khnMoney(need.target)}
        <span className="text-red-400"> ({Math.floor(need.actual / need.target * 100)}%)</span>
      </legend>
      <div className="grid gap-2 md:grid-cols-2">
        <label className="text-xs text-gray-400" htmlFor={id + '-r'}>Nguyên nhân chính
          <select id={id + '-r'} className={field + ' mt-1'} value={draft.reason} onChange={function(e) { set({ reason: e.target.value }); }}>
            <option value="">Chọn nguyên nhân</option>
            {KHN_REASONS.map(function(r) { return <option key={r.id} value={r.id}>{r.label}</option>; })}
          </select>
        </label>
        <label className="text-xs text-gray-400" htmlFor={id + '-d'}>Chi tiết, số liệu {draft.reason === 'other' ? '(bắt buộc)' : '(nếu có)'}
          <input id={id + '-d'} className={field + ' mt-1'} maxLength={500} value={draft.detail} onChange={function(e) { set({ detail: e.target.value }); }} placeholder="Ví dụ: lượt xem giảm từ 5.000 còn 3.200" />
        </label>
      </div>
      <div className="grid gap-2 md:grid-cols-[1fr_170px]">
        <label className="text-xs text-gray-400" htmlFor={id + '-a'}>Việc khắc phục bạn sẽ làm
          <input id={id + '-a'} className={field + ' mt-1'} maxLength={500} value={draft.action} onChange={function(e) { set({ action: e.target.value }); }} placeholder="Ví dụ: tăng voucher shop cho 3 mã chủ lực" />
        </label>
        <label className="text-xs text-gray-400" htmlFor={id + '-h'}>Hạn làm xong
          <input id={id + '-h'} type="date" className={field + ' mt-1'} min={today} max={khnAddDays(today, 14)} value={draft.due} onChange={function(e) { set({ due: e.target.value }); }} />
        </label>
      </div>
      <p className={'text-xs ' + (problem ? 'text-amber-400' : 'text-emerald-400')} role="status">{problem || '✓ Đã đủ'}</p>
    </fieldset>
  );
}
