import { findNumbers, UNITS } from './numbers.js';
import { dateLabel } from '../time.js';
import { NOT_NAMES, GOODS } from './matching.js';
import { CASH_RE, RE, BILL_TYPES, COUNT, MODE_WORD, UPI_WORD } from './patterns.js';
import { findCustomer } from './entities.js';
import { ITEM_STOP, productAt, findItems } from './items.js';
import { parseClause } from './transaction.js';
import { issue } from './issues.js';

/** "do Maggi", "1 kilo cheeni aur ek doodh, UPI": every part is [count] [unit] item. */
export function itemSale(tokens, env, today, text) {
  if (RE.sale.test(text) && /\d/.test(text)) return null;
  if (RE.purchase.test(text) || RE.arrivedItems.test(text) || RE.stock.test(text) || RE.finished.test(text) || RE.leftover.test(text) || RE.expense.test(text) || RE.udhar.test(text)) return null;
  const segs = [];
  let cur = [];
  for (const t of tokens) { if (t === 'aur' || t === 'and' || t === '.' || t === 'tatha') { if (cur.length) segs.push(cur); cur = []; } else cur.push(t); }
  if (cur.length) segs.push(cur);
  let mode = null;
  const lines = [];
  for (let seg of segs) {
    seg = seg.join(' ').replace(/\b(gugle pay|fone pe)\b/g, 'upi').split(' '); // two-word payment names
    if (seg.some((t) => UPI_WORD.test(t))) mode = 'upi';
    else if (seg.some((t) => CASH_RE.test(t))) mode = mode || 'cash';
    let i = 0;
    let quantity = null;
    let unit = null;
    const n = COUNT[seg[0]] ?? (/^\d+(\.\d+)?$/.test(seg[0] || '') ? Number(seg[0]) : null);
    // "teen sau nabbe": the first word starts a spoken amount, so it is not a count
    if (findNumbers(seg).some(sp => sp.end - sp.start > 1 || sp.start > 0)) return null;
    if (n != null) { quantity = n; i = 1; if (seg[1] in UNITS) { unit = UNITS[seg[1]]; i = 2; } }
    const rest = seg.slice(i).filter((t) => !MODE_WORD.test(t));
    if (!rest.length) { if (n == null && seg.every((t) => MODE_WORD.test(t))) continue; return null; }
    if (rest.some((t) => /\d/.test(t) || t in COUNT)) return null; // a price or a second number: not this shape
    const hit = productAt(rest, 0, env.products);
    if (hit && hit.end === rest.length) { lines.push({ product: hit.product, name: hit.product.name, quantity, unit: unit || hit.product.unit || null }); continue; }
    // an item not in the list yet, only when a count says it is goods ("ek doodh")
    if (n == null || rest.length > 2 || !/^[a-z]{3,}$/.test(rest[0]) || rest.some((t) => (NOT_NAMES.has(t) && !GOODS.has(t)) || ITEM_STOP.has(t) || !/^[a-z]+$/.test(t))) return null;
    if (findCustomer(rest, env.customers).status === 'matched') return null;
    const name = rest.map((t) => t.charAt(0).toUpperCase() + t.slice(1)).join(' ');
    lines.push({ product: null, name, quantity, unit });
  }
  if (!lines.length) return null;
  const base = {
    type: 'cash_sale', amount: null, customer: { status: 'none' }, payment_mode: mode, category: null,
    business_date: today, date_label: dateLabel(today, today), text,
    issues: [issue('amount', 'amount_missing', true), ...(mode ? [] : [issue('mode', 'mode_unclear', false)])],
  };
  // one item not in the list keeps its name as a line ("ek kilo jeera"), not a nameless sale
  if (lines.length === 1 && lines[0].product) return { ...base, product: lines[0].product, quantity: lines[0].quantity ?? 1, unit: lines[0].unit };
  return { ...base, product: null, quantity: null, unit: null, items: lines.map((l) => ({ ...l, quantity: l.quantity ?? 1, rate: null, amount: null })) };
}

export function parseBill(tokens, env, today, ctx) {
  const items = findItems(tokens, env.products, env.customers);
  if (!items) return null;
  let p = parseClause(tokens, env, today, ctx);
  // Items and a price with no sale or purchase word ("2 kilo cheeni aur 1 Maggi, 110"):
  // goods went out, so it is a sale; only how they paid is asked.
  if (p && p.type == null && (items.some((i) => i.product) || items.every((i) => i.quantity != null)) && (!p.customer || ['none', 'missing'].includes(p.customer.status))) {
    p = { ...p, type: 'cash_sale', payment_mode: null, customer: { status: 'none' }, issues: [...p.issues.filter((i) => i.field !== 'type'), issue('mode', 'mode_unclear', true)] };
  }
  if (!p || !BILL_TYPES.has(p.type)) return null;
  const amount = items.total ?? (items.some((i) => i.amount == null) ? null : Math.round(items.reduce((a, i) => a + i.amount, 0) * 100) / 100);
  return {
    ...p, amount, items, product: null, quantity: null, unit: null,
    issues: p.issues.filter((i) => i.field !== 'amount'),
  };
}
