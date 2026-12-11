// Stress tests for Samajh without real recordings.
//
// Takes labelled sentences (data/synth/<split>.jsonl) and rewrites each one in ways whose
// effect on the meaning is known in advance, then checks Samajh's reading follows:
//   - meaning kept: fillers, a stutter, digits spoken as words, ₹ and comma formats,
//     English words written in Devanagari (as speech-to-text often does), case, no punctuation
//   - meaning moved: a different amount or a different customer must change only that field
// This is metamorphic testing: no new labels are needed, so it scales to any amount of data.
//
//   node scripts/synth/stress.js [--split test] [--dir data/synth] [--show 3]

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseUtterance } from '../../server/nlu/parse.js';
import { buildEnv, predicted, compare } from './score.js';
import { spell, CUSTOMERS } from './lexicon.js';
import { rng } from './generate.js';

const DEVANAGARI_LOANS = [
  [/\bcash\b/gi, 'कैश'], [/\bupi\b/gi, 'यूपीआई'], [/\bpaytm\b/gi, 'पेटीएम'], [/\bonline\b/gi, 'ऑनलाइन'],
  [/\bphone ?pe\b/gi, 'फोनपे'], [/\bkilo\b/gi, 'किलो'], [/\bpacket\b/gi, 'पैकेट'], [/\budhaa?r\b/gi, 'उधार'],
  [/\brupa?ye\b/gi, 'रुपये'], [/\bbill\b/gi, 'बिल'], [/\bstock\b/gi, 'स्टॉक'],
];

const indian = (n) => n.toLocaleString('en-IN');
const one = (r, xs) => xs[Math.floor(r() * xs.length)];
const amountRe = (a) => new RegExp(`(^|[^\\d])${a}(?![\\d])`);
const amountDigits = (ex) => {
  const a = ex.label.entries.length === 1 ? ex.label.entries[0].amount : null;
  return a != null && Number.isInteger(a) && amountRe(a).test(ex.text) ? a : null;
};

/** Each transform: (example, rand) => { text, label } | null when it does not apply. */
export const TRANSFORMS = {
  lead_filler: (ex, r) => ({ text: `${one(r, ['dekho', 'suno bhai', 'haan ji', 'ek kaam karo', 'likho'])} ${ex.text}`, label: ex.label }),
  trail_filler: (ex, r) => ({ text: `${ex.text} ${one(r, ['bas', 'theek hai', 'bas itna hi', 'ho gaya'])}`, label: ex.label }),
  stutter: (ex) => { const w = ex.text.split(' '); return w.length > 2 ? { text: [w[0], ...w].join(' '), label: ex.label } : null; },
  digits_to_words: (ex) => {
    const a = amountDigits(ex);
    if (a == null || a > 99999 || /[ऀ-ॿ]/.test(ex.text)) return null;
    return { text: ex.text.replace(amountRe(a), `$1${spell(a)}`), label: ex.label };
  },
  rupee_formats: (ex, r) => {
    const a = amountDigits(ex);
    if (a == null || a < 1000) return null;
    const f = one(r, [`₹${indian(a)}`, `Rs. ${a}`, `${indian(a)}/-`, `₹ ${a}`]);
    return { text: ex.text.replace(amountRe(a), `$1${f}`).replace(/(\/-)\s*(rupa?ye|rupees|रुपये)/i, '$1'), label: ex.label };
  },
  loanwords_devanagari: (ex) => {
    let t = ex.text;
    for (const [re, d] of DEVANAGARI_LOANS) t = t.replace(re, d);
    return t === ex.text ? null : { text: t, label: ex.label };
  },
  shout_no_punct: (ex) => ({ text: ex.text.toUpperCase().replace(/[,!?।]|\.(?!\d)/g, ''), label: ex.label }),
  other_amount: (ex, r) => {
    const a = amountDigits(ex);
    if (a == null || ex.label.entries[0].product) return null; // with an item the price may set a rate
    const b = a + 7 + Math.floor(r() * 50) * 10;
    return { text: ex.text.replace(amountRe(a), `$1${b}`), label: { ...ex.label, entries: [{ ...ex.label.entries[0], amount: b }] } };
  },
  other_customer: (ex, r) => {
    const g = ex.label.entries[0];
    if (ex.label.entries.length !== 1 || !g.customer) return null;
    const from = CUSTOMERS.find((c) => c.name === g.customer);
    const src = from && (ex.text.includes(from.name) ? from.name : ex.text.includes(from.dev) ? from.dev : null);
    if (!src) return null;
    const to = one(r, CUSTOMERS.filter((c) => c !== from && !c.name.includes(' ')));
    return { text: ex.text.replace(src, src === from.name ? to.name : to.dev), label: { ...ex.label, entries: [{ ...g, customer: to.name }] } };
  },
};

export function stress(examples, { seed = 11, show = 0 } = {}) {
  const env = buildEnv();
  const r = rng(seed).next;
  const out = {};
  // Only rewrite sentences Samajh reads right, so a failure is caused by the rewrite
  const base = examples.filter((ex) => compare(ex.label, predicted(parseUtterance(ex.text, env(ex.context)))).exact);
  for (const [name, fn] of Object.entries(TRANSFORMS)) {
    let n = 0, ok = 0;
    const fails = [];
    for (const ex of base) {
      const t = fn(ex, r);
      if (!t) continue;
      n++;
      const c = compare(t.label, predicted(parseUtterance(t.text, env(ex.context))));
      if (c.exact) ok++;
      else if (fails.length < show) fails.push({ to: t.text, wrong: c.wrong });
    }
    out[name] = { n, ok, rate: n ? ok / n : null, fails };
  }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const get = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
  const rows = readFileSync(join(get('dir', 'data/synth'), `${get('split', 'test')}.jsonl`), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const res = stress(rows, { show: Number(get('show', 3)) });
  for (const [k, v] of Object.entries(res)) {
    console.log(`${k.padEnd(22)} ${String(v.ok).padStart(5)} / ${String(v.n).padEnd(5)} ${v.rate == null ? '-' : (100 * v.rate).toFixed(1) + '%'}`);
    for (const f of v.fails) console.log(`    ${JSON.stringify(f.to)}  [${f.wrong}]`);
  }
}
