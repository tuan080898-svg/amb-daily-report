'use client';

import { useState } from 'react';
import { input } from '../ui';

// Ô nhập số nguyên có dấu chấm ngăn cách hàng nghìn
export default function Num({ value, onChange, label, width }: { value: number; onChange: (n: number) => void; label: string; width?: string }) {
  const [typing, setTyping] = useState<string | null>(null);
  const shown = typing !== null ? typing : value ? new Intl.NumberFormat('vi-VN').format(value) : '';
  return (
    <input aria-label={label} inputMode="numeric" placeholder="0" value={shown} className={input + ' text-right ' + (width || 'w-28')}
      onFocus={function() { setTyping(value ? String(value) : ''); }}
      onBlur={function() { setTyping(null); }}
      onChange={function(e) { const n = Number(e.target.value.replace(/\D/g, '').slice(0, 13)) || 0; setTyping(n ? String(n) : ''); onChange(n); }} />
  );
}
