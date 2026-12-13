import { findNumbers, UNITS, wordValue } from './numbers.js';
import { dateLabel } from '../time.js';
import { COUNT_WORDS } from './matching.js';
import { RE, COUNT } from './patterns.js';
import { findProduct } from './entities.js';
import { classifyNumbers } from './clauses.js';

/**
 * Maal page: "Maggi 20, cheeni 15 kilo" sets counts; "20 Maggi aaye" / "Maggi 10 aur" adds;
 * "Maggi khatam" is zero. Rupees ("500 ka maal aaya") fall through to a purchase.
 */
export function stockTalk(tokens, env, today, text, mode) {
  if (classifyNumbers(tokens).money.length) return null;
  // "Maal aaya" mode: every count came in; "Ginti" mode: a count is what is on the shelf, unless the words say it arrived
  const adds = mode === 'add' || RE.purchase.test(text) || RE.arrivedItems.test(text) || RE.addTo.test(text);
  const out = [];
  let cur = [];
  const segs = [];
  for (const t of tokens) { if (t === 'aur' || t === 'and' || t === '.' || t === 'tatha') { if (cur.length) segs.push(cur); cur = []; } else cur.push(t); }
  if (cur.length) segs.push(cur);
  // "साबुन, 18": a part that is only the count belongs to the item before it
  for (let n = segs.length - 1; n > 0; n--) {
    if (!findProduct(segs[n], env.products) && findProduct(segs[n - 1], env.products) && findNumbers(segs[n - 1]).length === 0 && findNumbers(segs[n]).length) {
      segs[n - 1] = segs[n - 1].concat(segs[n]);
      segs.splice(n, 1);
    }
  }
  for (const seg of segs) {
    const product = findProduct(seg, env.products);
    if (!product) {
      if (/^(a (gaye|gaya)|aye|ae|came in|arrived|bache hain)$/.test(seg.join(' '))) continue;
      return [];
    }
    const sp = findNumbers(seg).filter((x) => !COUNT_WORDS.has(seg[x.end]));
    const n = sp.length ? sp[0].value : COUNT[seg.find((t) => t in COUNT)] ?? seg.map(wordValue).find((v) => v != null) ?? null;
    const segText = seg.join(' ');
    const gone = RE.finished.test(segText);
    if (!gone && (n == null || sp.length > 1)) return [];
    const unit = seg.find((t) => t in UNITS);
    out.push({
      type: gone ? 'stock_set' : adds ? 'stock_add' : 'stock_set', product, quantity: gone ? 0 : n,
      unit: unit ? UNITS[unit] : product.unit || null, business_date: today, date_label: dateLabel(today, today), issues: [], amount: null, text: segText,
    });
  }
  return out;
}
