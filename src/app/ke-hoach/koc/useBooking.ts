'use client';

import { useEffect, useMemo, useState } from 'react';
import { mergeLive, canonicalProduct, OTHER_PRODUCT, type BookingLive, type BookingSnapshot } from '@/lib/booking';
import { getAllSkuCodes, getSkuProducts, subscribeSkuMap } from '@/lib/sku';

// Số liệu booking: bản tổng hợp đã lưu, ghép thêm phần mới đọc trực tiếp từ Lark nếu lấy được.
export function useBooking() {
  const [snap, setSnap] = useState<BookingSnapshot | null>(null);
  const [state, setState] = useState<'loading' | 'live' | 'saved' | 'error'>('loading');
  const [at, setAt] = useState('');
  useEffect(function() {
    let alive = true;
    (async function() {
      try {
        const res = await fetch('/api/lark-booking', { cache: 'no-store' });
        const base = res.ok ? await res.json() as BookingSnapshot : null;
        if (!base || base.version !== 2) throw new Error('no-snapshot');
        if (!alive) return;
        setSnap(base); setAt(base.generatedAt); setState('saved');
        const lr = await fetch('/api/lark-booking/live?base=' + encodeURIComponent(base.generatedAt), { cache: 'no-store' });
        const live = lr.ok ? await lr.json() as BookingLive : null;
        if (alive && live && live.contacts && live.baseGeneratedAt === base.generatedAt) { setSnap(mergeLive(base, live)); setAt(live.generatedAt); setState('live'); }
      } catch {
        if (alive) setState(function(s) { return s === 'loading' ? 'error' : s; });
      }
    })();
    return function() { alive = false; };
  }, []);
  return { snap: snap, state: state, at: at };
}

// Mã SKU -> loại hàng (cùng cách quy đổi với trang Kế hoạch TikTok cũ)
export function useCategoryOf(): (code: string) => string | null {
  const [ver, setVer] = useState(0);
  useEffect(function() { return subscribeSkuMap(function() { setVer(function(v) { return v + 1; }); }); }, []);
  return useMemo(function() {
    const index = new Map<string, string>();
    if (ver >= 0) getAllSkuCodes().forEach(function(c) { index.set(c.trim().toUpperCase(), c); });
    return function(code: string): string | null {
      const real = index.get(code.trim().toUpperCase());
      if (!real) return null;
      const items = getSkuProducts(real);
      for (const item of items) { const c = canonicalProduct(item.product); if (c && c !== OTHER_PRODUCT) return c; }
      return items.length ? items[0].product : null;
    };
  }, [ver]);
}
