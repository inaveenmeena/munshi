import { useMemo } from 'react';
import { istToday } from '../lib.js';
import { payOf, live } from '../ui.jsx';
import { useRecent, TONE } from './shared.jsx';

/** Units sold per day over the last week, per product, from the bill lines. */
export function useRates(app) {
  // the 7 full days before today: today is only part of a day and would make stock look safer
  const rows = useRecent(app, 8);
  return useMemo(() => {
    const sold = {};
    const today = istToday();
    for (const x of rows || []) {
      if (!live(x) || !payOf(x) || x.business_date >= today) continue;
      if (x.items?.length) for (const i of x.items) { if (i.product_id && i.quantity) sold[i.product_id] = (sold[i.product_id] || 0) + Number(i.quantity); }
      else if (x.product_id && x.quantity) sold[x.product_id] = (sold[x.product_id] || 0) + Number(x.quantity);
    }
    return rows ? Object.fromEntries(Object.entries(sold).map(([k, v]) => [k, v / 7])) : null;
  }, [rows]);
}

export function stockView(p, rates) {
  const rate = rates?.[p.id] || 0;
  const days = rate > 0 ? Math.floor(p.quantity / rate) : null;
  const crit = p.quantity <= 0 || (days != null ? days <= 3 : p.is_low);
  const warn = !crit && (days != null ? days <= 6 : p.quantity <= p.low_threshold * 1.5);
  const pct = days != null ? Math.min(100, (days / 14) * 100) : Math.min(100, (p.quantity / Math.max(1, p.low_threshold * 3)) * 100);
  return { ...p, rate, days, crit, warn, pct };
}

export const qtyFmt = (n) => +Number(n).toFixed(2);

export const stockTone = (i, L) => i.crit
  ? { ...TONE.red, label: i.quantity <= 0 ? L({ en: 'Out', hi: 'ख़त्म', hinglish: 'Khatam' }) : L({ en: 'Order now', hi: 'मँगाएँ', hinglish: 'Mangayein' }) }
  : i.warn
    ? { ...TONE.amber, label: L({ en: 'Low', hi: 'कम है', hinglish: 'Kam hai' }) }
    : { ...TONE.green, label: L({ en: 'Fine', hi: 'ठीक', hinglish: 'Theek' }) };
