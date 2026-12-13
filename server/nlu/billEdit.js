// Spoken corrections to the open bill: "Maggi hatao", "cheeni 3 kilo kar do",
// "cheeni 50 rupaye kilo", "namak 20". Rules only (instant, free, offline).
//
// A clause is an edit when it names a line already on the bill and either removes it or gives
// it a number, and nothing in it says "more" ("ek aur Maggi" is a new line, not an edit).
// Clauses that are not edits come back as `rest`, to be read as new items the usual way.

import { normalize } from './normalize.js';
import { findProduct } from './entities.js';
import { findNumbers, MONEY_AFTER, UNITS, wordValue } from './numbers.js';

const REMOVE = /\b(hatao|hata|hatana|hataiye|nikalo|nikal|nikaliye|cancel|remove|delete|kato|kat|katiye|galat|mat)\b|\bnahi (chahiye|lena|liya|diya)\b/;
const MORE = /\b(aur|or|bhi|extra|zyada|jyada|plus)\b/;
const RATE = /\b(rate|bhav|dam|daam|price|per|prati|wala|vala|hisab)\b/;
const MONEY = new Set([...MONEY_AFTER].filter((t) => !['ka', 'ki', 'ke'].includes(t)));

/** Split "Maggi hatao aur cheeni 3 kilo" into clauses; "ek aur Maggi" stays whole. */
function clauses(tokens) {
  const out = [[]];
  tokens.forEach((t, i) => {
    const prev = tokens[i - 1] || '';
    const split = t === '.' || (t === 'aur' && i > 0 && !findNumbers([prev]).length && !/^\d/.test(prev));
    if (split) { if (out.at(-1).length) out.push([]); } else out.at(-1).push(t);
  });
  return out.filter((c) => c.length);
}

/**
 * @param {string} text what was said
 * @param {{id:string,name:string,product_id?:string}[]} lines the open bill
 * @param {{id:string,name:string,aliases?:string[]}[]} products the shop's items (for aliases)
 * @returns {{edits:object[], rest:string}|null} null when nothing said is an edit
 */
export function billEdit(text, lines, products = []) {
  if (!Array.isArray(lines) || !lines.length) return null;
  // the lines as "products", so the usual name matching (aliases, spelling slips) finds them
  const byId = new Map(products.map((p) => [p.id, p]));
  const named = lines.map((l) => {
    const p = l.product_id && byId.get(l.product_id);
    const base = String(l.name || '').split(' (')[0];
    return { id: l.id, name: base, aliases: p ? [p.name.split(' (')[0], ...(p.aliases || [])] : [] };
  });
  const { tokens } = normalize(text);
  const edits = [];
  const rest = [];
  for (const c of clauses(tokens)) {
    const e = edit(c, named);
    if (e) edits.push(e); else rest.push(c.join(' '));
  }
  if (!edits.length) return null;
  return { edits, rest: rest.join(' . ') };
}

function edit(c, named) {
  const s = ' ' + c.join(' ') + ' ';
  if (MORE.test(s)) return null;
  const line = findProduct(c, named);
  if (!line) return null;
  if (REMOVE.test(s)) return { id: line.id, op: 'remove' };
  const nums = findNumbers(c);
  // "Maggi do kar do": "do" alone is too common a word for the number reader, but before "kar" it is two
  const k = c.findIndex((t, i) => /^kar/.test(c[i + 1] || '') && wordValue(t) != null);
  if (!nums.length && k >= 0) nums.push({ value: wordValue(c[k]), start: k, end: k + 1 });
  if (!nums.length) return null;
  const out = { id: line.id, op: 'set' };
  // "3 kilo nahi 2 kilo": the last word wins, so walk the numbers in order and let later ones overwrite
  for (const n of nums) {
    const next = c[n.end] || '';
    const after = c[n.end + 1] || '';
    const before = c.slice(Math.max(0, n.start - 3), n.start).join(' ');
    if (next in UNITS && !MONEY.has(c[n.start - 1] || '')) { out.quantity = n.value; out.unit = UNITS[next]; continue; }
    // "50 rupaye kilo", "50 ka kilo", "rate 45", "bhav 45": a price per unit
    if ((MONEY.has(next) || ['ka', 'ke', 'ki'].includes(next)) && (after in UNITS || RATE.test(' ' + after + ' '))) { out.rate = n.value; delete out.amount; continue; }
    if (RATE.test(' ' + before + ' ') && !MONEY.has(next)) { out.rate = n.value; delete out.amount; continue; }
    // "Maggi 2 kar do": a bare count said as a change is how many
    if (/^kar/.test(next) && !MONEY.has(c[n.start - 1] || '')) { out.quantity = n.value; continue; }
    out.amount = n.value; delete out.rate;
  }
  return out;
}
