'use client';

import { useCallback, useEffect, useState } from 'react';
import { dbGetKhFocus, dbKhFocusAction } from '@/lib/db';
import { khnToday } from '@/lib/ke-hoach-ngay';
import { KHF_MAX, KHF_MIN, khfClean, khfFind, type KhFocus, type KhfAction } from '@/lib/ke-hoach-nhac';
import { btn, card, input, primary } from './ui';

const KHF_CHANGED = 'amb-khf-changed';

// list = null khi đang tải; lỗi tải không được coi là "chưa chọn"
export function useFocus(enabled: boolean) {
  const [list, setList] = useState<KhFocus[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(function() {
    if (!enabled) return;
    dbGetKhFocus().then(function(l) { setList(l); setError(''); }).catch(function(e) { setError(e instanceof Error ? e.message : String(e)); });
  }, [enabled]);
  useEffect(function() {
    load();
    window.addEventListener(KHF_CHANGED, load);
    return function() { window.removeEventListener(KHF_CHANGED, load); };
  }, [load]);
  return { list: list, setList: setList, error: error, reload: load };
}

// Ô chọn một việc quan trọng nhất trong ngày và báo xong.
export default function Focus({ userId, suggestions }: { userId: string; suggestions: string[] }) {
  const today = khnToday();
  const { list, setList, error, reload } = useFocus(true);
  const [text, setText] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');

  if (error) return <div role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 text-red-200 text-sm px-4 py-3">Không tải được việc hôm nay: {error}. <button className="underline font-semibold" onClick={reload}>Thử lại</button></div>;
  if (!list) return null;
  const focus = khfFind(list, userId, today);

  async function run(action: KhfAction) {
    setBusy(true); setFailed('');
    try {
      setList(await dbKhFocusAction(action, userId, today));
      setText(''); setEditing(false);
      window.dispatchEvent(new Event(KHF_CHANGED));
    } catch (e) { setFailed(e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  }

  return (
    <section className={card + ' p-4 space-y-3 ' + (focus?.doneAt ? '!border-emerald-500/50' : '!border-blue-500/50')}>
      {focus && !editing ? (
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-[220px]">
            <p className={'text-xs font-semibold ' + (focus.doneAt ? 'text-emerald-300' : 'text-blue-300')}>{focus.doneAt ? '👏 Đã xong việc quan trọng hôm nay' : '🎯 Việc quan trọng nhất hôm nay'}</p>
            <p className="text-lg font-semibold text-white break-words">{focus.text}</p>
          </div>
          {focus.doneAt
            ? <button className={btn} disabled={busy} onClick={function() { run({ type: 'done', date: today, done: false }); }}>Chưa xong, bỏ đánh dấu</button>
            : <><button className={primary} disabled={busy} onClick={function() { run({ type: 'done', date: today, done: true }); }}>✓ Tôi đã làm xong</button>
              <button className={btn} disabled={busy} onClick={function() { setText(focus.text); setEditing(true); }}>Đổi việc</button></>}
        </div>
      ) : (
        <>
          <h2 className="text-base font-bold text-white">🎯 Hôm nay bạn chọn làm việc gì trước? <span className="font-normal text-sm text-slate-400">Chỉ một việc.</span></h2>
          {suggestions.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {suggestions.map(function(s) { return <button key={s} className={btn + ' text-left'} disabled={busy} onClick={function() { run({ type: 'set', date: today, text: s }); }}>{s}</button>; })}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <input aria-label="Việc quan trọng hôm nay" className={input + ' flex-1 min-w-[220px]'} maxLength={KHF_MAX} placeholder="Ví dụ: đăng ký flash sale cho 3 mã chủ lực" value={text} onChange={function(e) { setText(e.target.value); }} />
            <button className={primary} disabled={busy || khfClean(text).length < KHF_MIN} onClick={function() { run({ type: 'set', date: today, text: text }); }}>Chọn việc này</button>
            {editing && <button className={btn} onClick={function() { setEditing(false); setText(''); }}>Hủy</button>}
          </div>
        </>
      )}
      {failed && <p className="text-sm text-red-300" role="alert">{failed}</p>}
    </section>
  );
}
