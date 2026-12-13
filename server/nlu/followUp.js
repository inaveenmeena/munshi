import { findNumbers, MONEY_AFTER } from './numbers.js';
import { NOT_NAMES } from './matching.js';
import { RE } from './patterns.js';
import { findCustomer } from './entities.js';

export function tryFill(tokens, text, pending, env) {
  const issues = new Set((pending.issues || []).filter((i) => i.blocking).map((i) => i.field));
  const fill = {};
  const direction = pending.issues?.find(i => i.blocking && i.code === 'type_assumed');
  if (direction) {
    if (direction.options?.includes('cash_sale') && /^(cash|nakad|cash sale)$/.test(text)) return { type: 'cash_sale' };
    if (/^(udhar|udhari|credit|credit sale|udhar diya)$/.test(text)) return { type: 'credit_sale' };
    if (direction.options?.includes('collection') && /^(vapas|vasuli|collection|repayment|paid back|paise (vapas )?(aye|ae|mile|vapas))$/.test(text)) return { type: 'collection' };
  }
  const spans = findNumbers(tokens);
  const n = spans[0];
  if (spans.length === 1 && (issues.has('amount') || /^(nahin?|no|galat)\b/.test(text))
      && tokens.every((t, i) => (i >= n.start && i < n.end) || MONEY_AFTER.has(t) || /^(nahin?|no|galat|rs|\.)$/.test(t))) {
    return { amount: n.value };
  }
  if (spans.length && pending.customer?.status !== 'ambiguous') return null;
  if (issues.has('customer') && pending.customer?.status === 'ambiguous') {
    const cands = pending.customer.candidates || [];
    const ord = /\b(pehla|pahla|pehle|pahle|first|ek)\b/.test(text) ? 0 : /\b(dusra|dusre|second|do)\b/.test(text) ? 1 : -1;
    if (ord >= 0 && cands[ord]) fill.customer = cands[ord];
    else {
      const f = findCustomer(tokens, env.customers.filter((c) => cands.some((k) => k.id === c.id)), { allowNew: false });
      if (f.status === 'matched') fill.customer = { id: f.id, name: f.name };
    }
  } else if (issues.has('customer')) {
    const f = findCustomer(tokens, env.customers);
    if (f.status === 'matched' || f.status === 'new') fill.customer = f.status === 'new' ? { new_name: f.name } : { id: f.id, name: f.name };
    else if (tokens.length <= 2 && /^[a-z]{3,}$/.test(tokens[0]) && !NOT_NAMES.has(tokens[0])) {
      fill.customer = { new_name: tokens[0].charAt(0).toUpperCase() + tokens[0].slice(1) };
    }
  }
  if (issues.has('mode')) {
    if (RE.udhar.test(text) || /\b(baki|udhar)\b/.test(text)) fill.type = 'credit_sale';
    else if (RE.cashWord.test(text)) fill.type = 'cash_sale';
  }
  return Object.keys(fill).length ? fill : null;
}
