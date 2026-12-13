// Scores the rules parser (server/nlu/parse.js) on the synthetic set.
//
//   node scripts/synth/score.js [--split test] [--dir data/synth]
//
// Metrics, per example:
//   exact     every field the label sets matches (type, amount, customer, item,
//             quantity, and payment mode or expense category where they apply)
//   autosave  exact, and the parser did not hold the entry back with a question:
//             parser only, before history checks and bill review
//   silent    a wrong proposal without a parser question. No transactions are saved.
//             The costly failure; asking more is fine, this should be ~0
// Broken down by intent, style, policy rows and noise, plus each field on its own.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { openDb, newId } from '../../server/db.js';
import * as L from '../../server/ledger.js';
import { parseUtterance } from '../../server/nlu/parse.js';
import { PRODUCTS, CUSTOMERS } from './lexicon.js';

const TODAY = '2026-11-30';

/** A fresh in-memory shop holding the generator's items and customers. */
export function buildEnv(db = openDb(':memory:', { seed: false })) {
  const now = new Date().toISOString();
  const insC = db.prepare('INSERT INTO customers (id,name,aliases,note,is_sample,created_at) VALUES (?,?,?,?,0,?)');
  for (const c of CUSTOMERS) insC.run(newId('cus'), c.name, JSON.stringify([c.dev]), null, now);
  const insP = db.prepare('INSERT INTO products (id,name,aliases,unit,quantity,low_threshold,is_sample,created_at,updated_at) VALUES (?,?,?,?,?,?,0,?,?)');
  for (const p of PRODUCTS) insP.run(newId('prd'), p.name, JSON.stringify(p.aliases), p.unit, 50, 5, now, now);
  const base = { customers: L.listCustomers(db), products: L.listProducts(db), today: TODAY, payDefault: 'cash' };
  return (context) => ({ ...base, context: context || {} });
}

function customerOf(c) {
  if (!c || c.status === 'none' || c.status === 'missing') return null;
  if (c.status === 'ambiguous') return '(ambiguous)';
  return c.name ?? null;
}

/** The parser's answer in the label's shape. */
export function predicted(r) {
  if (r.kind === 'query') return { kind: 'query', entries: [] };
  if (r.kind !== 'proposals') return { kind: r.kind, entries: [] };
  return {
    kind: 'entry',
    entries: r.proposals.map((p) => {
      const one = p.items?.length === 1 ? p.items[0] : null;
      const blocking = (p.issues || []).some((i) => i.blocking);
      return {
        type: p.type,
        amount: p.amount ?? null,
        payment_mode: p.payment_mode ?? null,
        customer: customerOf(p.customer),
        product: p.product?.name ?? one?.product?.name ?? null,
        quantity: p.quantity ?? one?.quantity ?? null,
        category: p.category ?? null,
        blocking,
      };
    }),
  };
}

const same = (a, b) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-9 : a === b);

const held = (pred) => pred.kind !== 'entry' || pred.entries.every((e) => e.blocking);

/** Field-by-field comparison. Returns {exact, autosave, silent, wrong: [field...]} */
export function compare(gold, pred) {
  if (gold.kind === 'query') {
    const ok = pred.kind === 'query';
    return { exact: ok, autosave: ok, silent: !ok && !held(pred), wrong: ok ? [] : ['kind'] };
  }
  if (pred.kind !== 'entry') return { exact: false, autosave: false, silent: false, wrong: ['kind'] };
  if (pred.entries.length !== gold.entries.length) return { exact: false, autosave: false, silent: !held(pred), wrong: ['count'] };
  const wrong = [];
  let blocking = false, silent = false;
  gold.entries.forEach((g, i) => {
    const p = pred.entries[i];
    blocking ||= p.blocking;
    const fields = ['type', 'amount', 'customer', 'product'];
    if (g.product) fields.push('quantity');
    if (g.type === 'cash_sale' || g.type === 'collection') fields.push('payment_mode');
    if (g.type === 'expense') fields.push('category');
    for (const f of fields) if (!same(g[f], p[f])) {
      wrong.push(f);
      if (!p.blocking) silent = true;
    }
  });
  const exact = wrong.length === 0;
  return { exact, autosave: exact && !blocking, silent, wrong };
}

/** Score examples; returns a report object. */
export function score(examples) {
  const envFor = buildEnv();
  const groups = {};
  const fields = {};
  const failures = [];
  const bump = (dim, k, res) => {
    const g = ((groups[dim] ||= {})[k] ||= { n: 0, exact: 0, autosave: 0, silent: 0 });
    g.n++; g.exact += res.exact; g.autosave += res.autosave; g.silent += res.silent;
  };
  for (const ex of examples) {
    const res = compare(ex.label, predicted(parseUtterance(ex.text, envFor(ex.context))));
    bump('all', 'all', res);
    bump('intent', ex.meta.intent, res);
    bump('style', ex.meta.style, res);
    bump('policy', ex.meta.policy || 'none', res);
    bump('noise', ex.meta.noise.length ? 'noisy' : 'clean', res);
    bump('template', ex.meta.template, res);
    for (const f of res.wrong) fields[f] = (fields[f] || 0) + 1;
    if (!res.exact) failures.push({ id: ex.id, template: ex.meta.template, text: ex.text, gold: ex.label, wrong: res.wrong, silent: res.silent });
  }
  return { n: examples.length, groups, wrongFields: fields, failures };
}

function pct(a, n) { return n ? `${((100 * a) / n).toFixed(1)}%` : '-'; }

function print(rep) {
  const line = (k, g) => console.log(`  ${k.padEnd(32)} ${String(g.n).padStart(6)}   exact ${pct(g.exact, g.n).padStart(6)}   autosave ${pct(g.autosave, g.n).padStart(6)}   silent-wrong ${String(g.silent).padStart(3)}`);
  for (const dim of ['all', 'intent', 'style', 'policy', 'noise']) {
    console.log(dim);
    Object.entries(rep.groups[dim]).sort((a, b) => b[1].n - a[1].n).forEach(([k, g]) => line(k, g));
  }
  console.log('wrong field counts', rep.wrongFields);
  console.log('weakest templates');
  Object.entries(rep.groups.template).sort((a, b) => a[1].exact / a[1].n - b[1].exact / b[1].n).slice(0, 12).forEach(([k, g]) => line(k, g));
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const get = (name, d) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : d; };
  const split = get('split', 'test');
  const dir = get('dir', 'data/synth');
  const file = join(dir, `${split}.jsonl`);
  if (!existsSync(file)) throw new Error(`${file} not found: run "npm run synth" first`);
  const rows = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const rep = score(rows);
  print(rep);
  const out = join(dir, `report-${split}.json`);
  writeFileSync(out, JSON.stringify({ ...rep, failures: rep.failures.slice(0, 500) }, null, 2) + '\n');
  console.log(`\n${rep.failures.length} failures; report written to ${out}`);
}
