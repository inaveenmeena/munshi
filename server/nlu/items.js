import { transliterate, skeleton } from './translit.js';
import { findNumbers, MONEY_AFTER, UNITS } from './numbers.js';
import { similar, NOT_NAMES, GOODS, qualified, STOP_AFTER_NAME, COUNT_WORDS } from './matching.js';
import { findCustomer } from './entities.js';
import { COUNT, MODE_WORD } from './patterns.js';

export const RATE_LINK = new Set(['rupaye', 'rupay', 'rupe', 'rupye', 'rupis', 'rupiya', 'rupaya', 'rupya', 'rs', 'ka', 'ke', 'ki', 'per', 'prati', 'pr', 'vala', 'vale', 'vali', 'bhav']);

/** "45 rupaye kilo", "45 ka kilo", "₹45 per kg": a price per unit, not a total. */
export function rateSpans(tokens, spans) {
  const out = [];
  for (const sp of spans) {
    let j = sp.end;
    let linked = 0;
    while (j < tokens.length && RATE_LINK.has(tokens[j]) && linked < 3) { j++; linked++; }
    if (tokens[j] === 'ek' || tokens[j] === '1') j++;
    if (linked && tokens[j] in UNITS) out.push({ ...sp, unit: UNITS[tokens[j]], end: j + 1 });
  }
  return out;
}

export const ITEM_STOP = new Set(['aur', 'hue', 'hua', 'hui', 'hote', 'hota', 'lagenge', 'lage', 'bane', 'bana', 'and', 'ka', 'ke', 'ki', 'ne', 'ko', 'se', 'me', 'mein', 'mai', 'li', 'liya', 'liye', 'diya', 'diye', 'de', 'di',
  'udhar', 'cash', 'nakad', 'upi', 'online', 'baki', 'khate', 'khata', 'likh', 'do', 'dena', 'dega', 'degi', 'bika', 'biki', 'bike', 'becha', 'bechi',
  'aya', 'ayi', 'aye', 'mila', 'kharida', 'kharidi', 'mal', 'saman', 'sauda', 'rs', 'rupaye', 'rupay', 'rupye', 'rupis', 'for', 'tha', 'thi', 'the', 'hai', 'he', 'ho', 'gaya', 'gayi', '.']);

function aliasEnd(p, tokens, i) {
  let best = -1;
  for (const k of [p.name, ...(p.aliases || [])].map((a) => skeleton(transliterate(a)).trim())) {
    if (!k) continue;
    const parts = k.split(/\s+/);
    if (parts.length === 1 && qualified(tokens, i, parts[0])) continue;
    if (parts.every((w, n) => tokens[i + n] === w || (parts.length === 1 && w.length >= 5 && !GOODS.has(tokens[i + n]) && similar(tokens[i + n] || '', w)))) best = Math.max(best, i + parts.length);
  }
  return best;
}

/** The item named at tokens[i], taking every word of it: "sarson tel" and "arhar dal" are one item. */
export function productAt(tokens, i, products) {
  for (const p of products) {
    let end = aliasEnd(p, tokens, i);
    if (end < 0) continue;
    for (let more = aliasEnd(p, tokens, end); more > end; more = aliasEnd(p, tokens, end)) end = more;
    return { product: { id: p.id, name: p.name, unit: p.unit }, end, start: i };
  }
  return null;
}

/** Where the first named item sits in the sentence. */
export function productSpan(tokens, products) {
  for (let i = 0; i < tokens.length; i++) {
    const hit = productAt(tokens, i, products);
    if (hit) return hit;
  }
  return null;
}

/**
 * Bill lines in one sentence: "2 kilo cheeni 90 ka aur 1 packet chai patti 60" or
 * "atta 4 kilo 180, besan 2 kilo 120". Each line needs a price (an amount, or a rate
 * with a quantity), otherwise null and the sentence is read the old way.
 */
export function findItems(tokens, products, customers = []) {
  const spans = findNumbers(tokens);
  const qty = spans.filter((sp) => tokens[sp.end] in UNITS).map((sp) => ({ ...sp, unit: UNITS[tokens[sp.end]], end: sp.end + 1 }));
  const rates = rateSpans(tokens, spans.filter((sp) => !qty.some((q) => q.start === sp.start)));
  const used = new Set([...qty, ...rates].map((x) => x.start));
  const prices = spans.filter((sp) => !used.has(sp.start) && !COUNT_WORDS.has(tokens[sp.end]));

  // anchors: a known product, or an unknown word right after a quantity ("5 kilo besan"), or an
  // item not in the list yet that opens a line with its count or its price ("ek parle g",
  // "parle g 10") — these only count when the bill also has a known item or a count
  const SEP = new Set(['aur', 'and', 'tatha', 'phir', 'fir', '.']); // '.' is a spoken comma
  const word = (t) => /^[a-z]{3,}$/.test(t || '') && !ITEM_STOP.has(t) && (!NOT_NAMES.has(t) || GOODS.has(t)) && !(t in UNITS) && !(t in COUNT)
    && !MONEY_AFTER.has(t) && !MODE_WORD.test(t) && !findNumbers([t]).length;
  const num = (t) => t in COUNT || /^\d+(\.\d+)?$/.test(t || '');
  const lines = [];
  for (let i = 0; i < tokens.length; i++) {
    const hit = productAt(tokens, i, products);
    if (hit) { lines.push({ start: i, end: hit.end, product: hit.product, name: hit.product.name }); i = hit.end - 1; continue; }
    const q = qty.find((x) => x.end === i);
    if (q && /^[a-z]{3,}$/.test(tokens[i]) && !ITEM_STOP.has(tokens[i]) && (!NOT_NAMES.has(tokens[i]) || GOODS.has(tokens[i])) && !(tokens[i] in UNITS)) {
      lines.push({ start: i, end: i + 1, product: null, name: tokens[i].charAt(0).toUpperCase() + tokens[i].slice(1) });
      continue;
    }
    if (!word(tokens[i])) continue;
    const counted = i > 0 && num(tokens[i - 1]) && (i === 1 || SEP.has(tokens[i - 2]));
    const opens = i === 0 || SEP.has(tokens[i - 1]);
    let end = i + 1;
    if (/^[a-z]$/.test(tokens[end] || '') || (word(tokens[end]) && !productAt(tokens, end, products))) end++; // "parle g", "surf excel"
    // "parle g 10": the number is its price only when the line ends there ("purchased 6 salt",
    // "dekho 2.5 kg rice": the number belongs to what follows)
    const after = tokens[end + 1];
    const priced = opens && /^\d/.test(tokens[end] || '') && !qty.some((x) => x.start === end)
      && (after == null || SEP.has(after) || MONEY_AFTER.has(after) || MODE_WORD.test(after));
    // "aur jeera paav bhar": a new item followed by its quantity
    // (and the quantity ends the line: in "bought 10 packets parle g" it belongs to what follows)
    const sq = qty.find((x) => x.start === end);
    const sized = opens && sq && (sq.end >= tokens.length || SEP.has(tokens[sq.end]));
    if (!counted && !priced && !sized) continue;
    const ws = tokens.slice(i, end);
    // a customer ("Ramesh 200") or a person word before ne/ko/se is not an item
    if (STOP_AFTER_NAME.has(tokens[end]) || findCustomer(ws, customers).status === 'matched') { i = end - 1; continue; }
    lines.push({ start: i, end, product: null, name: ws.map((t) => t.charAt(0).toUpperCase() + t.slice(1)).join(' '), loose: !sized }); // a kilo/gram says goods, not a person
    i = end - 1;
  }
  // an unknown word just before a known item describes it ("mustard oil"): not a line of its own
  for (let n = lines.length - 2; n >= 0; n--) {
    if (!lines[n].product && lines[n + 1].product && lines[n].end === lines[n + 1].start) {
      lines[n + 1].start = lines[n].start;
      lines.splice(n, 1);
    }
  }
  if (lines.length < 2) return null;
  // "Ramesh 200, Mohan 300" is not a bill: loose names need a known item or a count beside them
  if (lines.every((L) => L.loose) && !lines.every((L) => L.start > 0 && num(tokens[L.start - 1]))) return null;
  // "aur 1 Maggi": a bare number that opens a line is how many, not a price
  for (const [n, L] of lines.entries()) {
    // "2 kilo cheeni 1 maggi" (no comma, as speech comes): a small whole number between an item
    // that already has its quantity and the next item is that item's count, not a price
    const P = lines[n - 1];
    const sized = P && (P.count != null || qty.some((x) => x.end <= P.start && P.start - x.end <= 1));
    const c = prices.find((sp) => sp.end === L.start && (sp.start === 0 || SEP.has(tokens[sp.start - 1])
      || (sized && sp.start === P.end && Number.isInteger(sp.value) && sp.value >= 1 && sp.value <= 12)));
    if (c && !qty.some((x) => x.end === L.start)) { L.count = c.value; prices.splice(prices.indexOf(c), 1); }
    // "do Maggi": a count word that is not read as a number on its own ("do" is also "give")
    else if (!c && L.start > 0 && tokens[L.start - 1] in COUNT && (L.start === 1 || SEP.has(tokens[L.start - 2]))) L.count = COUNT[tokens[L.start - 1]];
  }
  for (let n = 0; n < lines.length; n++) {
    const L = lines[n];
    const lo = n ? lines[n - 1].end : 0;
    const hi = n + 1 < lines.length ? lines[n + 1].start : tokens.length;
    const q = qty.find((x) => x.end <= L.start && x.start >= lo && L.start - x.end <= 1 && !SEP.has(tokens[x.end])) || qty.find((x) => x.start >= L.end && x.start - L.end <= 1 && x.end <= hi && !SEP.has(tokens[L.end])); // "maggi, 1 kilo dal": that kilo is the dal's
    if (q) { L.quantity = q.value; L.unit = q.unit; } else if (L.count != null) L.quantity = L.count;
    // the quantity of the next line belongs to it, so stop before it
    const nextQ = n + 1 < lines.length ? qty.find((x) => x.end <= lines[n + 1].start && lines[n + 1].start - x.end <= 1 && x.start >= L.end) : null;
    const stop = nextQ ? nextQ.start : hi;
    const r = rates.find((x) => x.start >= L.end && x.start < stop);
    const a = prices.find((x) => x.start >= L.end && x.start < stop && (!q || x.start !== q.start));
    if (a) { L.amount = a.value; L.amountSpan = a; }
    if (r) L.rate = r.value;
    if (L.amount == null && L.rate != null && L.quantity) L.amount = Math.round(L.rate * L.quantity * 100) / 100;
  }
  // "2 kilo cheeni aur 1 Maggi, 110 rupaye": one price after the last line is the bill total
  let total = null;
  // "2 kilo cheeni 1 maggi": items with no price said at all; their prices are filled or asked later
  const unpriced = lines.every((L) => L.amount == null && L.rate == null) && !prices.length;
  if (!unpriced && lines.some((L) => L.amount == null)) {
    const last = lines[lines.length - 1];
    const onlyLast = lines.every((L) => L === last || (L.amount == null && L.rate == null));
    // "..., 1 kilo toor dal 160": a measured item with its price right after it is that item's price
    const ownPrice = last.amountSpan && last.unit != null && !tokens.slice(last.end, last.amountSpan.start).some((t) => SEP.has(t));
    if (onlyLast && last.amountSpan && last.rate == null && prices[prices.length - 1] === last.amountSpan && !ownPrice) {
      total = last.amount;
      last.amount = null;
    } else {
      // some lines priced, some not ("2 kilo cheeni 1 maggi, 1 kilo toor dal 160"): each price
      // stays on its line and the rest are filled from usual prices or asked
      if (!prices.every((sp) => lines.some((L) => L.amountSpan === sp)) || !lines.some((L) => L.product)) return null;
    }
  }
  for (const L of lines) if (L.amount != null && L.rate == null && L.quantity) L.rate = Math.round((L.amount / L.quantity) * 100) / 100;
  const out = lines.map(({ product, name, quantity = null, unit = null, rate = null, amount = null }) => ({ product, name, quantity, unit, rate, amount }));
  out.total = total;
  return out;
}
