import { transliterate, skeleton } from './translit.js';
import { findNumbers, UNITS, wordValue } from './numbers.js';
import { lev, similar, similarName, consonants, NOT_NAMES, GOODS, qualified, STOP_AFTER_NAME } from './matching.js';
import { COUNT } from './patterns.js';

function customerKeys(c) {
  const parts = [c.name, ...(c.aliases || [])].map((a) => skeleton(transliterate(a)));
  return parts;
}

/**
 * Find customers mentioned in token list.
 * Returns {status:'matched'|'ambiguous'|'new'|'missing', ...}
 */
export function findCustomer(tokens, customers, { allowNew = true } = {}) {
  const text = ' ' + tokens.join(' ') + ' ';
  const scored = [];
  for (const c of customers) {
    let score = 0;
    const keys = customerKeys(c);
    const full = skeleton(transliterate(c.name));
    if (text.includes(' ' + full + ' ')) score = 3; // full name, e.g. "suresh yadav"
    else {
      const first = full.split(' ')[0];
      for (const k of keys) {
        const kt = k.split(' ');
        if (kt.length > 1 && text.includes(' ' + k + ' ')) { score = Math.max(score, 2.5); continue; }
        for (const tok of tokens) {
          if (tok === kt[0] || similarName(tok, kt[0])) score = Math.max(score, tok === kt[0] ? 2 : 1.5);
        }
      }
      if (!score) for (const tok of tokens) if (similarName(tok, first)) score = Math.max(score, 1.5);
    }
    // Distinguishing note words ("doodh wale") help pick between namesakes
    if (score && c.note) {
      const noteToks = skeleton(transliterate(c.note)).split(' ').filter((w) => w.length > 3);
      if (noteToks.some((w) => tokens.includes(w))) score += 1;
    }
    if (score) scored.push({ c, score });
  }
  if (scored.length) {
    scored.sort((a, b) => b.score - a.score);
    const top = scored.filter((s) => s.score === scored[0].score);
    if (top.length === 1) {
      return { status: 'matched', id: top[0].c.id, name: top[0].c.name, fuzzy: top[0].score < 2 };
    }
    return { status: 'ambiguous', candidates: top.map((s) => ({ id: s.c.id, name: s.c.name, note: s.c.note })) };
  }
  if (allowNew) {
    // Unknown person: word right before "ne/ko/se/ke/ka" that is not a keyword or number
    for (let i = 0; i < tokens.length - 1; i++) {
      const t = tokens[i];
      if (STOP_AFTER_NAME.has(tokens[i + 1]) && /^[a-z]{3,}$/.test(t) && !NOT_NAMES.has(t) && !(t in UNITS)) {
        if (findNumbers([t]).length) continue;
        // "ek bonvita ka dabba": a count before it or a pack after it makes it goods, not a person
        if (i > 0 && (tokens[i - 1] in COUNT || /^\d+$/.test(tokens[i - 1]))) continue;
        if (/^k[aei]$/.test(tokens[i + 1]) && tokens[i + 2] in UNITS) continue;
        return { status: 'new', name: t.charAt(0).toUpperCase() + t.slice(1) };
      }
    }
  }
  return { status: 'missing' };
}

/** `names`: words of a customer heard in the same sentence, never read as a misheard item. */
export function findProduct(tokens, products, names = null) {
  const text = ' ' + tokens.join(' ') + ' ';
  for (const p of products) {
    const keys = [p.name, ...(p.aliases || [])].map((a) => skeleton(transliterate(a)));
    for (const k of keys) {
      if (!k) continue;
      if (k.includes(' ') ? text.includes(' ' + k + ' ') : tokens.some((t, j) => !qualified(tokens, j, k) && (t === k || (k.length >= 5 && !GOODS.has(t) && similar(t, k))))) {
        return { id: p.id, name: p.name, unit: p.unit };
      }
    }
  }
  // Speech-to-text mangles brand names ("पालेगी", "पारिजी" for Parle-G): match the consonants,
  // long words only, and only when a single item fits
  const hits = new Map();
  for (const t of tokens) {
    if (t.length < 5 || GOODS.has(t) || NOT_NAMES.has(t) || names?.has(t) || t in UNITS || /\d/.test(t) || wordValue(t) != null) continue;
    const ct = consonants(t);
    if (ct.length < 3) continue;
    for (const p of products) {
      for (const a of [p.name, ...(p.aliases || [])]) {
        const ck = consonants(skeleton(transliterate(a)));
        if (ck.length >= 4 && ct[0] === ck[0] && lev(ct, ck) <= 1) hits.set(p.id, p);
      }
    }
  }
  if (hits.size === 1) { const p = [...hits.values()][0]; return { id: p.id, name: p.name, unit: p.unit, fuzzy: true }; }
  return null;
}

export const PRONOUN = /\b(uska|uske|unka|unke|iska|iske|usne|unhone|usi|use|unko|usko|isko)\b/;

export function resolvePerson(tokens, text, env, ctx, allowNew = true) {
  let c = findCustomer(tokens, env.customers, { allowNew });
  if (c.status === 'missing' && PRONOUN.test(text) && ctx.lastCustomerId) {
    const x = env.customers.find((k) => k.id === ctx.lastCustomerId);
    if (x) c = { status: 'matched', id: x.id, name: x.name, fromContext: true };
  }
  return c;
}
