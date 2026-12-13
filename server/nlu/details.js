import { transliterate, skeleton } from './translit.js';
import { findNumbers, MONEY_AFTER, UNITS, wordValue } from './numbers.js';
import { NOT_NAMES, GOODS, STOP_AFTER_NAME } from './matching.js';
import { CASH_RE, BILL_TYPES, COUNT, MODE_WORD, UPI_WORD } from './patterns.js';
import { findCustomer } from './entities.js';
import { findDueDate } from './dates.js';
import { rateSpans, ITEM_STOP } from './items.js';
import { issue } from './issues.js';

const SUPPLIER_WORD = /^(traders?|agency|agencies|distributors?|suppliers?|stores?|enterprises?|mart|bhandar|wholesale|wale|wala|vale|vala)$/i;

/** "Agarwal Traders se maal aaya", "doodh wale ko 1500 diye" -> "Agarwal Traders", "Doodh wale". Read from the spoken text. */
export function findSupplier(raw) {
  const words = String(raw || '').replace(/[।,.!?;:]/g, ' ').split(/\s+/).filter(Boolean);
  for (let i = 1; i < words.length; i++) {
    if (!SUPPLIER_WORD.test(words[i])) continue;
    const name = [];
    for (let j = i - 1; j >= 0 && name.length < 2; j--) {
      const w = words[j];
      const k = skeleton(transliterate(w.toLowerCase()));
      if (/\d/.test(w) || NOT_NAMES.has(k) || k in UNITS || MONEY_AFTER.has(k) || STOP_AFTER_NAME.has(k)) break;
      name.unshift(w);
    }
    if (!name.length) continue;
    const word = /^(vale|vala)$/i.test(words[i]) ? 'wale' : words[i].toLowerCase();
    const label = [...name, word].join(' ');
    return label.charAt(0).toUpperCase() + label.slice(1).replace(/\b(traders?|agency|agencies|distributors?|suppliers?|stores?|enterprises?|mart|bhandar|wholesale)\b/gi, (m) => m.charAt(0).toUpperCase() + m.slice(1));
  }
  return null;
}

/**
 * An item the shop has not listed yet, kept by name so the record says what was sold
 * ("ek bournvita ka dabba 100" -> Bournvita, 1). Only next to its count, never a person.
 */
function unknownItem(tokens, p, env) {
  const ok = (t) => /^[a-z]{3,}$/.test(t || '') && wordValue(t) == null && (!NOT_NAMES.has(t) || GOODS.has(t)) && !ITEM_STOP.has(t) && !MONEY_AFTER.has(t)
    && !(t in UNITS) && !(t in COUNT) && !findNumbers([t]).length && !MODE_WORD.test(t) && !CASH_RE.test(t) && !UPI_WORD.test(t);
  const cap = (ws) => ws.map((t) => t.charAt(0).toUpperCase() + t.slice(1)).join(' ');
  for (let k = 0; k < tokens.length; k++) {
    const n = COUNT[tokens[k]] ?? (/^\d+(\.\d+)?$/.test(tokens[k]) ? Number(tokens[k]) : null);
    // the count is the quantity already read, or, when none was, a count that is not the amount
    if (n == null || (p.quantity != null ? n !== p.quantity : n === p.amount || !(tokens[k] in COUNT || n <= 50))) continue;
    let j = k + 1;
    const unit = tokens[j] in UNITS ? UNITS[tokens[j++]] : null;
    const after = [];
    while (after.length < 2 && ok(tokens[j])) after.push(tokens[j++]);
    const before = [];
    for (let b = k - 1; b >= 0 && before.length < 2 && ok(tokens[b]); b--) before.unshift(tokens[b]);
    const words = after.length ? after : before;
    if (!words.length || findCustomer(words, env.customers || []).status === 'matched') continue;
    // "bonvita ka dabba": the pack word after "ka" is the unit
    const pack = /^k[aei]$/.test(tokens[j]) && tokens[j + 1] in UNITS ? UNITS[tokens[j + 1]] : null;
    return { name: cap(words), unit: unit || pack, quantity: n };
  }
  return null;
}

/** Rate, pay-by date and supplier, added to any proposal. */
export function extras(p, tokens, raw, today, env = {}) {
  const out = { ...p };
  // an unknown item with its price ("bournvita 100") or with its count ("jeera paav bhar": the price is asked on the bill)
  if ((out.type === 'cash_sale' || out.type === 'credit_sale') && !out.product && !out.items?.length && (out.amount != null || out.quantity != null) && (!out.customer || out.customer.status === 'none' || out.customer.status === 'missing')) {
    const u = unknownItem(tokens, out, env);
    if (u) {
      out.quantity = u.quantity;
      out.items = [{ product: null, name: u.name, quantity: u.quantity, unit: out.unit || u.unit, rate: null, amount: out.amount }];
    }
  }
  if (out.items == null && out.product && out.quantity && out.amount != null && BILL_TYPES.has(out.type)) {
    out.rate = Math.round((out.amount / out.quantity) * 100) / 100;
  }
  if (out.items == null && out.quantity && BILL_TYPES.has(out.type)) {
    // "cheeni 45 rupaye kilo, 2 kilo": the 45 is a rate, the amount is 2 × 45
    const r = rateSpans(tokens, findNumbers(tokens))[0];
    if (r && r.value !== out.quantity) {
      out.rate = r.value;
      const sum = Math.round(r.value * out.quantity * 100) / 100;
      if (out.amount == null || out.amount === r.value || (out.issues || []).some((i) => i.code === 'amount_ambiguous')) {
        out.amount = sum;
        out.issues = (out.issues || []).filter((i) => i.field !== 'amount');
        out.issues.push(issue('amount', 'rate_math', false, { qty: out.quantity, unit: out.unit, rate: r.value, sum }));
      }
    }
  }
  if (out.type === 'credit_sale') {
    const due = findDueDate(tokens, today);
    if (due && due > today) out.due_date = due;
  }
  if (out.type === 'stock_purchase' || out.type === 'expense') {
    const sup = findSupplier(raw);
    if (sup) out.supplier = sup;
  }
  return out;
}
