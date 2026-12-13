import { normalize } from './normalize.js';
import { UPI_WORDS, CASH_WORDS } from './patterns.js';
import { issue } from './issues.js';

// Did the shopkeeper say how the customer paid?
const PAID_RE = new RegExp(`\\b(${CASH_WORDS}|${UPI_WORDS}|udhaar|udhar|udhari|khata|khate|diye|diya|de diya|de gaya|de gayi|de gaye|chuka|chukaya|paid|baaki|baki)\\b`);

export const paidSaid = (text) => PAID_RE.test(normalize(String(text || '')).text);

// Words that move money without saying which way: "200 diye" may be a supplier, not a sale.
const MOVE_WORDS = /\b(diye|diya|di|de|dena|liye|liya|li|le|lena|bheje|bheja|kharch\w*|jama)\b/;

const NAMED = new Set(['matched', 'new', 'ambiguous']);

/**
 * Keep the usual counter defaults for sales. A name and amount require direction.
 */
export function assume(proposals, text, asSale, env = {}) {
  let out = proposals;
  if (out.length === 1 && out[0].type == null) {
    const [p] = out;
    const rest = (p.issues || []).filter((i) => i.field !== 'type');
    const named = p.customer && NAMED.has(p.customer.status) && !(p.customer.status === 'new' && p.product);
    if (named && p.amount != null) {
      out = [{ ...p, type: 'credit_sale', payment_mode: 'credit', issues: [...rest, issue('type', 'type_assumed', true, { options: ['credit_sale', 'collection'] })] }];
    } else if (!named && !MOVE_WORDS.test(text)) {
      // read it again as a sale, so the item and quantity (for stock) come along
      const q = asSale?.();
      if (q && q.type === 'cash_sale' && (q.amount === p.amount || (p.amount == null && q.product))) out = [{ ...q, customer: { status: 'none' } }];
      else if (p.amount != null) out = [{ ...p, type: 'cash_sale', payment_mode: null, customer: { status: 'none' }, issues: rest }];
    }
  }
  return out.map((p) => priced(p, env.products || []));
}

/**
 * No amount said. Items with a price learned from earlier sales are priced; then the slip asks
 * the one question that finishes the bill:
 *  - every item priced: nothing to ask, the total is worked out;
 *  - one item has no price: "Atta (1 kg) ke kitne?", and the total is the sum;
 *  - two or more: "Poore bill ke kitne?", one number for the whole bill (how a counter works;
 *    nobody prices each line aloud). Any line can still be priced with a tap.
 */
function priced(p, products) {
  if (!['cash_sale', 'credit_sale'].includes(p.type) || p.amount != null) return p;
  const price = (prod) => products.find((x) => x.id === prod?.id)?.price;
  const drop = (issues) => (issues || []).filter((i) => i.field !== 'amount');
  const what = (l) => {
    const nm = String(l.name || l.product?.name || '').split(' (')[0];
    const q = l.quantity != null ? ` (${+Number(l.quantity).toFixed(2)}${l.unit ? ' ' + l.unit : ''})` : '';
    return nm + q;
  };
  if (p.items?.length) {
    const lines = p.items.map((i) => (i.amount != null ? i : price(i.product) ? { ...i, amount: round2((i.quantity ?? 1) * price(i.product)), rate: price(i.product), learned: true } : i));
    const open = lines.map((l, n) => (l.amount == null ? n : -1)).filter((n) => n >= 0);
    const learned = lines.some((l) => l.learned) ? [issue('amount', 'price_learned', false)] : [];
    if (!open.length) return { ...p, items: lines, amount: round2(lines.reduce((a, i) => a + i.amount, 0)), issues: [...drop(p.issues), ...learned] };
    if (open.length === 1) {
      const w = what(lines[open[0]]);
      return { ...p, items: lines, issues: [...drop(p.issues), ...learned, issue('amount', 'item_price_missing', true, { line: open[0], message: {
        hi: `${w} के कितने रुपये?`, hinglish: `${w} ke kitne rupaye?`, en: `How much for ${w}?` } })] };
    }
    return { ...p, items: lines, issues: [...drop(p.issues), ...learned, issue('amount', 'bill_total_missing', true, { message: {
      hi: `पूरे बिल के कितने रुपये? (${lines.length} चीज़ें)`, hinglish: `Poore bill ke kitne rupaye? (${lines.length} cheezein)`, en: `How much for the whole bill (${lines.length} items)?` } })] };
  }
  const r = price(p.product);
  if (!r && p.product) {
    const w = what({ ...p, unit: p.unit || p.product.unit });
    return { ...p, issues: [...drop(p.issues), issue('amount', 'item_price_missing', true, { message: {
      hi: `${w} के कितने रुपये?`, hinglish: `${w} ke kitne rupaye?`, en: `How much for ${w}?` } })] };
  }
  if (!r) return p;
  const q = p.quantity ?? 1;
  return { ...p, quantity: q, unit: p.unit || p.product.unit, rate: r, amount: round2(q * r), issues: [...drop(p.issues), issue('amount', 'price_learned', false)] };
}

const round2 = (n) => Math.round(n * 100) / 100;

/**
 * Nothing said about paying: a sale to a named person ("Ramesh ko 500 ka maal de diya") is
 * udhaar, anything else is the shop's usual mode (cash, or UPI where most sales are UPI).
 * Ask before posting to a named account.
 */
export function settleMode(proposals, text, env = {}) {
  const said = paidSaid(text);
  return proposals.map((p) => {
    const unclear = (p.issues || []).some((i) => i.code === 'mode_unclear');
    if (p.type !== 'cash_sale' || (said && !unclear)) return p;
    const issues = (p.issues || []).filter((i) => i.code !== 'mode_unclear');
    if (p.customer && ['matched', 'new'].includes(p.customer.status)) {
      return { ...p, type: 'credit_sale', payment_mode: 'credit', issues: [...issues, issue('type', 'type_assumed', true, { options: ['credit_sale', 'cash_sale'], message: { hi: 'उधार या नकद बिक्री?', hinglish: 'Udhaar ya cash sale?', en: 'Credit or cash sale?', ta: 'கடனா அல்லது ரொக்கமா?' } })] };
    }
    return { ...p, payment_mode: env.payDefault || 'cash', issues: [...issues, issue('mode', 'mode_assumed', false)] };
  });
}
