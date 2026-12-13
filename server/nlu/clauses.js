import { findNumbers, MONEY_AFTER, UNITS, wordValue } from './numbers.js';
import { COUNT_WORDS } from './matching.js';
import { UPI_RE, CASH_RE, RE } from './patterns.js';
import { findProduct } from './entities.js';

export function classifyNumbers(tokens) {
  const spans = findNumbers(tokens);
  const money = [];
  const qty = [];
  const loose = [];
  for (const sp of spans) {
    const next = tokens[sp.end] || '';
    const prev = tokens[sp.start - 1] || '';
    if (COUNT_WORDS.has(next)) continue; // a head-count, not money
    if ((next === 'mein' || next === 'me' || next === 'mai') && tokens[sp.end + 1] === 'se') continue; // "1200 mein se 500": the 1200 is a reference
    // "ek dozen ande" is 12 eggs
    if (next in UNITS) qty.push(UNITS[next] === 'dozen' ? { ...sp, value: sp.value * 12, unit: 'piece' } : { ...sp, unit: UNITS[next] });
    // "5 ₹600" reads "5 rs 600": that rs belongs to the 600
    // ...and "haldi teen ₹nabbe" reads "teen rs nabbe": that rs belongs to the nabbe
    else if (prev === 'rs' || (MONEY_AFTER.has(next) && !(next === 'rs' && spans.some((s) => s.start === sp.end + 1)))) money.push(sp);
    else loose.push(sp);
  }
  // "saath" can mean "with". Between a measured quantity and payment mode it is a price.
  if (qty.length === 1 && !money.length && !loose.length) {
    const i = qty[0].end + 1;
    if (tokens[i] === 'sath' && RE.cashWord.test(tokens[i + 1] || '')) {
      money.push({ start: i, end: i + 1, value: wordValue(tokens[i]) });
    }
  }
  return { money, qty, loose };
}

export function splitClauses(tokens, products = null) {
  const clauses = [];
  let cur = [];
  for (const t of tokens) {
    if (t === 'aur' || t === 'and' || t === 'phir' || t === 'fir' || t === '.' || t === 'tatha') {
      if (cur.length) clauses.push(cur);
      cur = [];
    } else cur.push(t);
  }
  if (cur.length) clauses.push(cur);
  // Merge fragments that carry no number into the previous clause
  // ("Ramesh aur Mohan" style splits are rare; "500 ka maal aur 200 ka" are not)
  // "cheeni do kilo tol do, 90 hue", "kali mirch 50 gram, 60 online": the tail only says the price (and how)
  const TAIL = new Set(['hue', 'hua', 'huye', 'hui', 'le', 'lo', 'lelo', 'de', 'do', 'dena', 'dedo', 'diye', 'ka', 'ke', 'ki', 'total', 'bas', 'kul', 'mila', 'mile', 'lagega', 'lage', 'bane', 'bana', 'se', 'me', 'mein', 'pe', 'par']);
  for (let n = clauses.length - 1; n > 0; n--) {
    const c = clauses[n];
    const nums = findNumbers(c);
    const covered = new Set(nums.flatMap((sp) => Array.from({ length: sp.end - sp.start }, (_, k) => sp.start + k)));
    if (nums.length === 1 && c.every((t, k) => covered.has(k) || TAIL.has(t) || MONEY_AFTER.has(t) || UPI_RE.test(t) || CASH_RE.test(t) || t === '.')) {
      clauses[n - 1] = clauses[n - 1].concat(c);
      clauses.splice(n, 1);
    }
  }
  // "5, मैगी गए ₹70": a clause that is only a count belongs to the item after it
  for (let n = clauses.length - 2; n >= 0; n--) {
    const c = clauses[n].filter((t) => t !== '.');
    const nums = findNumbers(c);
    if (nums.length === 1 && nums[0].start === 0 && nums[0].end === c.length && products && findProduct(clauses[n + 1].slice(0, 3), products) && !findNumbers(clauses[n + 1]).some((sp) => sp.start === 0)) {
      clauses[n + 1] = clauses[n].concat(clauses[n + 1]);
      clauses.splice(n, 1);
    }
  }
  const merged = [];
  for (const c of clauses) {
    const hasNum = findNumbers(c).length > 0;
    if (!hasNum && merged.length) merged[merged.length - 1] = merged[merged.length - 1].concat(c);
    else merged.push(c);
  }
  // A leading clause with no number gets merged forward ("Ramesh aur 500 udhar...")
  if (merged.length > 1 && findNumbers(merged[0]).length === 0) {
    merged[1] = merged[0].concat(merged[1]);
    merged.shift();
  }
  return merged;
}

export function pickAmount(money, loose) {
  if (money.length === 1) return { value: money[0].value };
  if (money.length > 1) {
    // "500 ka samaan, 500 rupaye" -> same value twice is fine
    const vals = [...new Set(money.map((m) => m.value))];
    if (vals.length === 1) return { value: vals[0] };
    return { value: null, ambiguous: true, options: vals };
  }
  if (loose.length === 1) return { value: loose[0].value };
  if (loose.length > 1) return { value: null, ambiguous: true, options: [...new Set(loose.map((l) => l.value))] };
  return { value: null };
}
