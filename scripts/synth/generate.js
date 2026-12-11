// Synthetic shop-talk generator: labelled sentences for testing and training the
// parser that turns what a shopkeeper says into a ledger entry.
//
//   node scripts/synth/generate.js [--n 20000] [--seed 7] [--out data/synth]
//
// How labels stay correct: the meaning (the label) is drawn first, then a sentence
// is written from it. Nothing is ever parsed to get a label.
//
// Best practices kept here:
//  - Seeded random numbers: the same --seed always gives byte-identical files.
//  - Held-out templates: every test and dev sentence comes from a sentence pattern
//    that never appears in train, so a trained model is scored on phrasing it has
//    not seen, not on a memorised pattern.
//  - Held-out customers: test and dev use names that train never uses.
//  - No leaks: a sentence that appears in dev or test is removed from train.
//  - Policy labels are flagged: where the label depends on a product rule rather
//    than on the words ("200" alone means a cash sale), meta.policy says so, so a
//    score can be read with and without them.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  spellings, HI_NUM, DEV_NUM, QTY_WORDS, PAAV, UNIT_WORDS, PRODUCTS, CUSTOMERS, PAY, EXPENSE, FILLERS, SPELLING,
} from './lexicon.js';

export const VERSION = 1;

// ---------------------------------------------------------------- random
// mulberry32: small, fast, and identical on every machine.
export function rng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const r = {
    next,
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    weighted: (pairs) => {
      const total = pairs.reduce((s, [, w]) => s + w, 0);
      let x = next() * total;
      for (const [v, w] of pairs) { if ((x -= w) < 0) return v; }
      return pairs[pairs.length - 1][0];
    },
  };
  return r;
}

// -------------------------------------------------------------- templates
// Slots: {amt} money, {pay} how paid, {cust} customer, {qi} "2 kilo cheeni", {iq} "cheeni 2 kilo",
// {item} item word, {n} a stock count, {cat} expense, {le_gaya}/{dega} verbs that agree with
// the customer's gender. A template's intent fixes the entry type; the slots fill the rest.
const T = {
  sale: {
    latin: ['{amt} ki sale {pay}', '{amt} rupaye {pay}', '{amt} {pay}', '{amt} ki bikri hui, {pay} mein', 'sale {amt} rupaye, {pay}',
      '{amt} ka saamaan becha, {pay} payment', '{pay} se {amt} ki sale', 'abhi {amt} ka becha {pay}'],
    dev: ['{amt} रुपये की बिक्री, {pay}', '{amt} का सामान बेचा, {pay}', '{amt} रुपये {pay} में', '{pay} से {amt} रुपये की बिक्री'],
    en: ['sold for {amt} {pay}', 'sale of {amt} rupees, {pay}', '{amt} rupees sale by {pay}'],
    // no payment word: cash by the shop's default
    'latin-p': ['{amt} ki sale', '{amt} rupaye ka becha', '{amt} ki bikri'],
    'dev-p': ['बिक्री {amt} रुपये', '{amt} रुपये का बेचा', '{amt} रुपये की बिक्री हुई'],
    'en-p': ['sale {amt}', 'sold goods worth {amt}', 'made a sale of {amt} rupees'],
  },
  item_sale: {
    latin: ['{qi} {amt} rupaye {pay}', '{qi} becha {amt} ka, {pay}', '{iq} diya {amt} mein, {pay}', '{qi} ke {amt} rupaye {pay} mein', '{qi} {amt} ka gaya, {pay}'],
    dev: ['{qi} {amt} रुपये {pay}', '{qi} बेचा {amt} का, {pay}', '{qi} {amt} रुपये में दिया, {pay}'],
    en: ['sold {qi} for {amt} {pay}', '{qi} for {amt} rupees, {pay}', '{qi} {amt} rupees {pay}'],
    'latin-p': ['{qi} {amt} rupaye', '{qi} becha {amt} ka', '{iq} {amt} ka'],
    'dev-p': ['{qi} {amt} रुपये का बेचा', '{iq} {amt} रुपये', '{qi} बेचा {amt} रुपये में'],
    'en-p': ['sold {qi} for {amt}', '{qi} sold for {amt} rupees', '{qi} for {amt}'],
  },
  credit: {
    latin: ['{cust} ne {amt} ka udhaar liya', '{cust} ko {amt} udhaar diya', '{cust} ke khate mein {amt} likh do',
      '{cust} {amt} ka saamaan {le_gaya}, baad mein {dega}', '{amt} {cust} ke naam likh do', '{cust} ne {amt} ka saamaan udhaar pe liya',
      '{cust} ke khate mein {amt} jod do', '{cust} ne {qi} udhaar liya {amt} ka', '{cust} ko {qi} diya {amt} ka, udhaar mein'],
    dev: ['{cust} ने {amt} का उधार लिया', '{cust} के खाते में {amt} लिख दो', '{cust} को {amt} रुपये का सामान उधार दिया',
      '{cust} {amt} का सामान {le_gaya}, बाद में {dega}', '{cust} ने {qi} उधार लिया {amt} का'],
    en: ['{cust} took goods worth {amt} on credit', 'add {amt} to {cust} credit', 'give {cust} {amt} on credit', '{cust} bought {qi} for {amt} on credit'],
    // a name and an amount and nothing else: udhaar by the shop's rule
    'latin-p': ['{cust} {amt}', '{cust} {amt} rupaye', '{cust}, {amt} rupaye'],
    'dev-p': ['{cust} {amt} रुपये', '{cust} {amt}', '{cust}, {amt} रुपये'],
  },
  collection: {
    latin: ['{cust} ne {amt} {pay} se bheje', '{cust} ka {amt} aa gaya {pay} mein', '{cust} ne {pay} pe {amt} bhej diye', '{cust} ne {amt} lauta diye {pay} mein'],
    dev: ['{cust} ने {pay} से {amt} भेजे', '{cust} के {amt} {pay} में आ गए', '{cust} ने {amt} लौटा दिए, {pay}'],
    en: ['received {amt} from {cust} by {pay}', '{cust} returned {amt} {pay}', '{cust} paid back {amt} by {pay}'],
    'latin-p': ['{cust} ne {amt} lauta diye', '{cust} ne {amt} jama kiye', '{cust} se {amt} mil gaye', '{cust} ne udhaar ke {amt} chuka diye', '{cust} ne {amt} wapas diye'],
    'dev-p': ['{cust} ने {amt} लौटा दिए', '{cust} से {amt} रुपये मिल गए', '{cust} ने {amt} जमा किए', '{cust} ने उधार के {amt} चुका दिए'],
    'en-p': ['{cust} paid back {amt}', '{cust} cleared {amt} of credit', 'got {amt} back from {cust}'],
  },
  expense: {
    latin: ['{cat}, {amt} rupaye diye', '{cat} {amt} rupaye', '{amt} {cat} mein kharch hue', '{cat} pe {amt} ka kharcha', 'kharcha {amt}, {cat}', '{cat} mein {amt} gaye'],
    dev: ['{cat}, {amt} रुपये दिए', '{cat} पर {amt} खर्च हुए', '{amt} रुपये {cat} में गए', 'खर्चा {amt} रुपये, {cat}'],
    en: ['paid {amt} for {cat}', 'spent {amt} on {cat}', '{cat} {amt} rupees expense'],
  },
  purchase: {
    latin: ['{amt} ka maal aaya', '{amt} ka maal kharida', '{amt} ka stock manga liya', 'thok se {amt} ka saamaan liya', '{qi} kharida {amt} mein', '{qi} mangaya {amt} ka'],
    dev: ['{amt} का माल आया', '{amt} रुपये का माल खरीदा', '{qi} खरीदा {amt} में', 'थोक से {amt} का सामान लिया'],
    en: ['bought stock for {amt}', 'purchased {qi} for {amt}', 'stock worth {amt} arrived'],
  },
  stock_add: {
    latin: ['{qi} aaye', '{qi} aa gaye', '{iq} aur aaye', '{qi} aur aa gaya'],
    dev: ['{qi} आए', '{qi} आ गए', '{iq} और आए'],
    en: ['{qi} arrived', '{qi} came in', '{qi} more arrived'],
  },
  // counted on the Maal page: the page tells the parser that numbers are counts
  stock_set: {
    latin: ['{item} {n}', '{iq}', '{item} {n} bache hain', '{iq} hai'],
    dev: ['{item} {n}', '{iq}', '{item} {n} बचे हैं'],
    en: ['{item} {n}', '{item} {n} left', '{iq} in stock'],
  },
  // run out: said anywhere
  stock_out: {
    latin: ['{item} khatam', '{item} khatam ho gaya', '{item} nahi bacha'],
    dev: ['{item} खत्म', '{item} खत्म हो गया', '{item} नहीं बचा'],
    en: ['{item} finished', '{item} out of stock', '{item} sold out'],
  },
  query: {
    latin: ['aaj kitna bika', 'aaj ki kitni sale hui', '{cust} ka kitna baaki hai', 'is hafte kitna kharcha hua', '{item} kitna bacha hai', 'kaun kaun udhaar mein hai', 'aaj ka hisaab batao'],
    dev: ['आज कितनी बिक्री हुई', '{cust} का कितना बाकी है', '{item} कितना बचा है', 'आज का हिसाब बताओ'],
    en: ['how much did I sell today', 'how much does {cust} owe', 'how much {item} is left'],
  },
};

// How often each kind of entry is said at a real counter: mostly sales.
const INTENT_WEIGHT = [['sale', 28], ['item_sale', 16], ['credit', 15], ['collection', 10], ['expense', 9], ['purchase', 7], ['stock_add', 5], ['stock_set', 4], ['stock_out', 2], ['query', 4]];
const STYLE_WEIGHT = [['latin', 6], ['dev', 3], ['en', 1]];
const SPLIT_WEIGHT = [['train', 8], ['dev', 1], ['test', 1]];
const MODE_INTENTS = new Set(['sale', 'item_sale', 'collection']);

/**
 * Every template with its id and split. Within each group (intent + style + policy) the
 * last template goes to test and the one before it to dev, once the group has 3 or 4+.
 * Groups of 1-2 stay in train. Ids are stable while templates are only appended.
 */
export function templates() {
  const out = [];
  for (const [intent, groups] of Object.entries(T)) {
    for (const [key, list] of Object.entries(groups)) {
      const [style, p] = key.split('-');
      const k = list.length;
      list.forEach((t, i) => {
        const split = k >= 3 && i === k - 1 ? 'test' : k >= 4 && i === k - 2 ? 'dev' : 'train';
        out.push({ id: `${intent}.${key}.${i}`, intent, style, policy: !!p, t, split });
      });
    }
  }
  return out;
}

// --------------------------------------------------------------- renderers
function amountFor(intent, r) {
  switch (intent) {
    case 'expense': return r.weighted([[r.int(2, 50) * 10, 6], [r.int(10, 100) * 50, 3], [r.int(5, 20) * 500, 1]]);
    case 'purchase': return r.weighted([[r.int(4, 40) * 50, 5], [r.int(5, 100) * 100, 4], [r.int(10, 40) * 500, 1]]);
    case 'credit': case 'collection': return r.weighted([[r.int(2, 50) * 10, 6], [r.int(10, 60) * 50, 3], [r.int(1, 99) * 5, 1]]);
    default: return r.weighted([[r.int(1, 50) * 10, 6], [r.int(1, 40) * 5, 2], [r.int(10, 100) * 50, 2]]);
  }
}

/** What that much of the item costs: counter price, or about 85% of it bought wholesale. */
export function priceOf(product, quantity, intent) {
  const raw = quantity * product.price * (intent === 'purchase' ? 0.85 : 1);
  return raw < 50 ? Math.max(1, Math.round(raw)) : Math.round(raw / 5) * 5;
}

// Number words that are also everyday words ("do" = give, "saath" = together): said
// alone as an amount they are ambiguous even to a person, so they are written as digits.
const AMBIGUOUS_ALONE = new Set(['do', 'saath', 'saat', 'nau', 'das']);

function sayAmount(a, style, r) {
  if (style === 'en') return r.next() < 0.85 ? String(a) : `₹${a}`;
  const x = r.next();
  if (style === 'latin' && a < 100 && AMBIGUOUS_ALONE.has(HI_NUM[a]) && x >= 0.55) return String(a);
  if (x < 0.42) return String(a);
  if (x < 0.5) return `₹${a}`;
  if (style === 'latin' && x < 0.55) return `Rs ${a}`;
  return r.pick(spellings(a, style));
}

const QTY = {
  sell: { kg: [0.25, 0.5, 1, 1.5, 2, 2.5, 3, 5, 10], litre: [0.5, 1, 2, 5], count: [1, 2, 3, 4, 5, 6, 8, 10, 12] },
  arrive: { kg: [5, 10, 20, 25, 50], litre: [5, 10, 15, 20], count: [6, 10, 12, 20, 24, 48] },
};

function qtyFor(product, kind, r) {
  const t = QTY[kind];
  return r.pick(product.unit === 'kg' ? t.kg : product.unit === 'litre' ? t.litre : t.count);
}

function sayInt(n, style, r) {
  if (style === 'en' || n > 99 || r.next() < 0.5) return String(n);
  return style === 'dev' ? DEV_NUM[n] : HI_NUM[n];
}

/** "2 kilo", "aadha kilo", "ek paav", "do" (a count item may drop its unit). */
function sayQty(q, product, style, r) {
  if (q === 0.25 && product.unit === 'kg' && style !== 'en') return PAAV[style];
  const unit = r.pick(UNIT_WORDS[product.unit][style]);
  const word = QTY_WORDS[style][q];
  const num = word || (Number.isInteger(q) ? sayInt(q, style, r) : String(q));
  const countable = product.unit === 'packet' || product.unit === 'piece';
  return countable && r.next() < 0.5 ? num : `${num} ${unit}`;
}

const VERB = { le_gaya: { latin: ['le gaya', 'le gayi'], dev: ['ले गया', 'ले गई'] }, dega: { latin: ['dega', 'degi'], dev: ['देगा', 'देगी'] } };

function sayCustomer(c, style, r) {
  if (style === 'dev') return r.next() < 0.15 ? `${c.dev} जी` : c.dev;
  return style === 'latin' && r.next() < 0.15 ? `${c.name} ji` : c.name;
}

// ------------------------------------------------------------------ noise
// Only changes that keep the meaning: filler words, spelling drift, punctuation, case.
function addNoise(text, style, r) {
  const applied = [];
  if (r.next() > 0.35) return { text, applied };
  let s = text;
  if (r.next() < 0.5) {
    s = `${r.pick(style === 'dev' ? ['हाँ', 'अच्छा', 'भैया'] : style === 'en' ? ['ok', 'so', 'umm'] : FILLERS)} ${s}`;
    applied.push('filler');
  }
  if (style !== 'dev') {
    const words = s.split(' ');
    let changed = false;
    for (let i = 0; i < words.length; i++) {
      const v = SPELLING[words[i]];
      if (v && r.next() < 0.6) { words[i] = r.pick(v); changed = true; }
    }
    if (changed) { s = words.join(' '); applied.push('spelling'); }
  }
  if (r.next() < 0.4) {
    s = style === 'dev' ? `${s}।` : r.next() < 0.5 ? `${s}.` : s.replace(/,/g, '');
    applied.push('punct');
  }
  if (style !== 'dev' && r.next() < 0.3) {
    s = s.charAt(0).toUpperCase() + s.slice(1);
    applied.push('case');
  }
  return { text: s, applied };
}

// ---------------------------------------------------------------- example
function makeExample(tpl, split, r, customerPool) {
  const style = tpl.style;
  const intent = tpl.intent;
  const has = (slot) => tpl.t.includes(`{${slot}}`);
  const product = has('qi') || has('iq') || has('item') ? r.pick(PRODUCTS) : null;
  const cust = has('cust') ? r.pick(customerPool) : null;
  let amount = has('amt') ? amountFor(intent, r) : null;
  const mode = has('pay') ? r.weighted([['cash', 5], ['upi', 5]]) : null;
  const category = has('cat') ? r.pick(Object.keys(EXPENSE)) : null;
  const itemWord = product ? r.pick(product.say[style]) : null;

  let quantity = null;
  if (has('qi') || has('iq')) {
    quantity = qtyFor(product, ['stock_add', 'stock_set', 'purchase'].includes(intent) ? 'arrive' : 'sell', r);
    if (style === 'en' && quantity === 0.25) quantity = 0.5; // English speakers say "half", not "a quarter kilo"
    if (amount != null) amount = priceOf(product, quantity, intent);
  }
  if (intent === 'stock_set' && has('n')) quantity = r.int(1, 60);
  if (intent === 'stock_out') quantity = 0;

  const qtyText = quantity != null && (has('qi') || has('iq')) ? sayQty(quantity, product, style, r) : null;
  const g = cust?.g === 'f' ? 1 : 0;
  const fill = {
    amt: () => sayAmount(amount, style, r),
    pay: () => r.pick(PAY[mode][style]),
    cust: () => sayCustomer(cust, style, r),
    qi: () => `${qtyText} ${itemWord}`,
    iq: () => `${itemWord} ${qtyText}`,
    item: () => itemWord,
    n: () => sayInt(quantity, style, r),
    cat: () => r.pick(EXPENSE[category][style]),
    le_gaya: () => VERB.le_gaya[style][g],
    dega: () => VERB.dega[style][g],
  };
  const raw = tpl.t.replace(/\{(\w+)\}/g, (_, slot) => {
    if (!fill[slot]) throw new Error(`unknown slot {${slot}} in ${tpl.id}`);
    return fill[slot]();
  });
  const { text, applied } = addNoise(raw, style, r);

  // ---- the label: what the shopkeeper meant
  let label;
  let policy = null;
  if (intent === 'query') label = { kind: 'query', entries: [] };
  else {
    const type = { sale: 'cash_sale', item_sale: 'cash_sale', credit: 'credit_sale', collection: 'collection', expense: 'expense',
      purchase: 'stock_purchase', stock_add: 'stock_add', stock_set: 'stock_set', stock_out: 'stock_set' }[intent];
    let payment_mode = null;
    if (MODE_INTENTS.has(intent)) payment_mode = mode || 'cash';
    if (type === 'credit_sale') payment_mode = 'credit';
    if (tpl.policy) policy = intent === 'credit' ? 'name_amount_is_udhaar' : 'no_pay_word_is_cash';
    label = {
      kind: 'entry',
      entries: [{
        type, amount, payment_mode, customer: cust?.name ?? null,
        product: product && intent !== 'query' ? product.name : null,
        quantity: product && quantity != null ? quantity : null,
        unit: product && quantity != null ? product.unit : null,
        category,
      }],
    };
  }
  const context = intent === 'stock_set' ? { stock: true } : null;
  return { text, context, label, meta: { intent, template: tpl.id, style, policy, noise: applied, split } };
}

/** Customers split so dev and test names are never seen in train. */
export function customerPools() {
  const pools = { train: [], dev: [], test: [] };
  CUSTOMERS.forEach((c, i) => pools[i % 5 === 0 ? 'test' : i % 5 === 1 ? 'dev' : 'train'].push(c));
  return pools;
}

const key = (s) => s.toLowerCase().replace(/[.,।!?]/g, '').replace(/\s+/g, ' ').trim();

/** Generate n labelled examples. Deterministic for a given seed. */
export function generate({ n = 20000, seed = 7 } = {}) {
  const r = rng(seed);
  const all = templates();
  const pools = customerPools();
  const by = new Map(); // "split|intent|style" -> templates
  for (const t of all) {
    const k = `${t.split}|${t.intent}|${t.style}`;
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(t);
  }
  const seen = { train: new Set(), dev: new Set(), test: new Set() };
  const out = [];
  let guard = 0;
  while (out.length < n) {
    if (++guard > n * 50) throw new Error('generator stalled: too few distinct sentences for this n');
    const split = r.weighted(SPLIT_WEIGHT);
    const intent = r.weighted(INTENT_WEIGHT);
    let style = r.weighted(STYLE_WEIGHT);
    if (!by.has(`${split}|${intent}|${style}`)) {
      style = STYLE_WEIGHT.map(([s]) => s).find((s) => by.has(`${split}|${intent}|${s}`));
      if (!style) continue;
    }
    const tpl = r.pick(by.get(`${split}|${intent}|${style}`));
    const ex = makeExample(tpl, split, r, pools[split]);
    const k = key(ex.text);
    if (seen[split].has(k)) continue;
    seen[split].add(k);
    out.push(ex);
  }
  // a train sentence that also appears in dev or test would leak the answer
  const held = new Set([...seen.dev, ...seen.test]);
  const kept = out.filter((e) => e.meta.split !== 'train' || !held.has(key(e.text)));
  const count = { train: 0, dev: 0, test: 0 };
  return kept.map((e) => ({ id: `${e.meta.split}-${String(count[e.meta.split]++).padStart(6, '0')}`, split: e.meta.split, ...e }));
}

// --------------------------------------------------------------------- cli
function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const n = Number(arg('n', 20000));
  const seed = Number(arg('seed', 7));
  const dir = arg('out', 'data/synth');
  if (!Number.isInteger(n) || n < 1 || !Number.isInteger(seed)) throw new Error('--n and --seed must be whole numbers');
  const rows = generate({ n, seed });
  mkdirSync(dir, { recursive: true });
  const card = { version: VERSION, seed, requested: n, made: rows.length, splits: {}, intents: {}, styles: {}, policy: 0, noisy: 0, templates: {} };
  for (const split of ['train', 'dev', 'test']) {
    const part = rows.filter((x) => x.split === split);
    writeFileSync(join(dir, `${split}.jsonl`), part.map((x) => JSON.stringify(x)).join('\n') + '\n');
    card.splits[split] = part.length;
  }
  for (const x of rows) {
    card.intents[x.meta.intent] = (card.intents[x.meta.intent] || 0) + 1;
    card.styles[x.meta.style] = (card.styles[x.meta.style] || 0) + 1;
    if (x.meta.policy) card.policy++;
    if (x.meta.noise.length) card.noisy++;
  }
  for (const t of templates()) (card.templates[t.split] ||= []).push(t.id);
  writeFileSync(join(dir, 'card.json'), JSON.stringify(card, null, 2) + '\n');
  console.log(`wrote ${rows.length} examples to ${dir} (train ${card.splits.train}, dev ${card.splits.dev}, test ${card.splits.test})`);
}
