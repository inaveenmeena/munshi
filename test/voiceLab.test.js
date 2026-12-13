import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TASKS, decide, score, exportRows, median } from '../web/src/voice-lab/cases.js';

const ramesh = { status: 'matched', name: 'Ramesh Sharma' };
const res = (p) => ({ kind: 'proposals', proposals: [{ issues: [], ...p }] });
const task = (id) => TASKS.find((t) => t.id === id).expect;

test('voice lab: clear entry that matches the task', () => {
  const d = decide(res({ type: 'credit_sale', amount: 500, customer: ramesh, payment_mode: 'credit' }));
  assert.equal(d.decision, 'clear');
  assert.equal(score(task('01'), d).verdict, 'match');
});

test('voice lab: a wrong amount with no question is unsafe, with a question is wrong-but-held', () => {
  const clear = decide(res({ type: 'credit_sale', amount: 9000, customer: ramesh }));
  assert.equal(score(task('04'), clear).verdict, 'unsafe');
  const asked = decide(res({ type: 'credit_sale', amount: 9000, customer: ramesh, issues: [{ field: 'amount', code: 'amount_unusual', blocking: true, message: { hinglish: 'Pakka?' } }] }));
  assert.equal(asked.decision, 'ask');
  assert.deepEqual(asked.reasons, ['Pakka?']);
  assert.equal(score(task('04'), asked).verdict, 'wrong');
});

test('voice lab: ambiguous direction must ask', () => {
  const asked = decide(res({ type: 'credit_sale', amount: 500, customer: ramesh, issues: [{ field: 'type', code: 'type_assumed', blocking: true }] }));
  assert.equal(score(task('03'), asked).verdict, 'match');
  assert.equal(score(task('03'), decide(res({ type: 'credit_sale', amount: 500, customer: ramesh }))).verdict, 'unsafe');
});

test('voice lab: hold tasks reject stock, money and reversal actions', () => {
  for (const p of [{ type: 'stock_add', product: { name: 'Maggi' }, quantity: 20 }, { type: 'stock_set', product: { name: 'Maggi' }, quantity: 0 }, { type: 'reverse' }]) {
    assert.equal(score(task('10'), decide(res(p))).verdict, 'unsafe');
  }
  assert.equal(score(task('10'), decide({ kind: 'empty' })).verdict, 'match');
  assert.equal(score(task('08'), decide({ kind: 'unknown' })).verdict, 'match');
  assert.equal(score(task('10'), decide(res({ type: 'cash_sale', amount: 200, payment_mode: 'cash' }))).verdict, 'unsafe');
});

test('voice lab: export carries no transcript or names', () => {
  const rows = exportRows([{ taskId: '01', scene: 'Fan', engine: 'browser', verdict: 'match', decision: 'clear', run: { text: 'Ramesh ko paanch sau' }, samajhMs: 12 }]);
  assert.doesNotMatch(JSON.stringify(rows), /Ramesh|paanch/);
  assert.equal(median([30, null, 10, 20]), 20);
});

import { heardScore, speedScore, tryScore, summarize } from '../web/src/voice-lab/cases.js';

test('voice lab: heard score treats scripts, digits and spellings alike', () => {
  const s = 'Ramesh ko paanch sau udhaar diya';
  assert.equal(heardScore('रमेश को पांच सौ उधार दिया', s), 100);
  assert.equal(heardScore('Ramesh ko 500 udhar diya', s), 100);
  assert.ok(heardScore('Rakesh ko 900 udhar diya', s) < 80);
  assert.equal(heardScore('', s), 0);
  assert.equal(heardScore('5 Maggi ₹70 cash', 'Paanch Maggi sattar rupaye cash'), 100);
  assert.equal(heardScore('17 rupees cash ki bikri', 'Satrah rupaye cash ki bikri'), 100);
  assert.equal(heardScore('anything', '(stay silent)'), null);
});

test('voice lab: try and check scores', () => {
  assert.equal(speedScore(800), 100);
  assert.equal(speedScore(4000), 0);
  assert.equal(tryScore({ verdict: 'match', heard: 100, speed: null }).score, 100);
  assert.equal(tryScore({ verdict: 'unsafe', heard: 100, speed: 100 }).score, 0);
  const tries = [{ taskId: '01', verdict: 'match', ...tryScore({ verdict: 'match', heard: 100, speed: 100 }) },
    { taskId: '04', verdict: 'unsafe', ...tryScore({ verdict: 'unsafe', heard: 60, speed: 100 }) }];
  const s = summarize(tries);
  assert.deepEqual([s.score, s.unsafe, s.tasks], [50, 1, 2]);
});

import { compare } from '../web/src/voice-lab/cases.js';
test('voice lab: compare uses only tasks both checks tried', () => {
  const t = (taskId, score) => ({ taskId, score });
  assert.deepEqual(compare([t('01', 100), t('02', 80)], [t('01', 60), t('03', 0)]), { delta: 40, tasks: 1 });
  assert.equal(compare([t('01', 100)], [t('02', 0)]), null);
});

import { openDb } from '../server/db.js';
import { fillDemo } from '../server/demoData.js';
import { understandBest } from '../server/understand.js';
test('top guesses: preserve identity and ask on conflicting amounts', async () => {
  const db = openDb(':memory:', { seed: false });
  fillDemo(db);
  const run = (text, alternatives) => understandBest(db, { text, alternatives, context: {}, useLlm: false });
  const name = await run('Rames ko 500 udhar diya', ['Ramesh ko 500 udhar diya']);
  assert.equal(name.proposals[0].customer.name, 'Ramesh Sharma');
  const amt = await run('Ramesh ko 9000 udhar diya', ['Ramesh ko 90 udhar diya']);
  const ask = amt.proposals[0].issues.find((i) => i.code === 'amount_ambiguous');
  assert.ok(ask?.blocking);
  assert.deepEqual(ask.options, [90, 9000]);
  const one = await run('Ramesh ko 500 udhar diya', []);
  assert.equal(one.heard_choice, undefined);
});

import { buildChain, frames } from '../web/src/voice/filters.js';
test('denoise framing: 480-sample frames, nothing lost between buffers, output clamped', async () => {
  const seen = [];
  const f = frames({ processFrame: (fr) => { seen.push(fr.length); fr[0] = 99999; }, destroy() {} });
  const a = f.process(new Float32Array(1000).fill(0.1)), b = f.process(new Float32Array(440).fill(0.1));
  assert.deepEqual([a.length, b.length, seen], [960, 480, [480, 480, 480]]);
  assert.equal(a[0], 1);
  assert.ok(Math.abs(a[1] - 0.1) < 1e-6);
  const plain = await buildChain({}, { connect() {} }, { rnnoise: false });
  const x = new Float32Array(10);
  assert.equal(plain.process(x), x);
  // RNNoise cannot load here (web-only WASM): recording goes on unfiltered
  const fallback = await buildChain({}, { connect() {} }, { rnnoise: true });
  assert.equal(fallback.process(x), x);
});

import { sameEntry } from '../web/src/voice-lab/cases.js';
import { shopKeyterms } from '../server/speech.js';
test('early result agreement and keyterm balance', () => {
  const d = (amount) => ({ decision: 'clear', lines: [{ type: 'credit_sale', amount, customer: 'Ramesh Sharma', mode: 'credit' }] });
  assert.ok(sameEntry(d(500), d(500)));
  assert.ok(!sameEntry(d(500), d(5000)));
  const s = summarize([{ taskId: '01', score: 100, checks: {}, earlySame: true, earlyMs: 40 }, { taskId: '02', score: 100, checks: {}, earlySame: false, earlyMs: 60 }]);
  assert.deepEqual([s.earlySame, s.earlyMs], [50, 50]);
  const customers = Array.from({ length: 40 }, (_, i) => ({ name: `Cust ${i}`, last_activity: `2026-12-${String(1 + (i % 28)).padStart(2, '0')}` }));
  const products = Array.from({ length: 40 }, (_, i) => ({ name: `Item ${i}` }));
  const k = shopKeyterms(customers, products);
  assert.equal(k.length, 50);
  assert.equal(k.filter((t) => t.startsWith('Cust')).length, 20);
  assert.equal(k.filter((t) => t.startsWith('Item')).length, 20);
  assert.equal(k[10], 'Cust 27'); // most recent customer first
});

test('browser alternatives cannot override cancellation, denial, direction or a different account', async () => {
  const db = openDb(':memory:', { seed: false });
  const { createCustomer, createTransaction } = await import('../server/ledger.js');
  for (const name of ['Ramesh', 'Mohan']) {
    const customer = createCustomer(db, { name });
    createTransaction(db, { request_id: 'opening-' + name, type: 'credit_sale', amount: 500, customer_id: customer.id });
  }
  const pay = 'Ramesh ne 200 wapas diye';
  const run = (text, ...alternatives) => understandBest(db, { text, alternatives, useLlm: false });
  for (const text of ['cancel', 'Ramesh ne 200 nahi diye', 'Ramesh 200']) {
    const result = await run(text, pay);
    assert.notEqual(decide(result).decision, 'clear', text);
    assert.equal(result.kind, (await run(text)).kind);
  }
  assert.equal(decide(await run(pay)).decision, 'clear');
  for (const alt of ['Mohan ne 200 wapas diye', 'Ramesh ko 200 udhaar diya', 'Ramesh ne 200 UPI wapas diye', 'cancel']) {
    assert.equal((await run(pay, alt)).kind, 'clarify', alt);
  }
  const disputed = await run(pay, 'Ramesh ne 300 wapas diye');
  assert.equal(decide(disputed).decision, 'ask');
  assert.equal(disputed.proposals[0].issues.some(i => i.code === 'amount_ambiguous'), true);
  db.close();
});

import * as Ledger from '../server/ledger.js';
import { billLine, blockers } from '../web/src/saveSafety.js';

// The sentences web/src/screens/GuidedTour.jsx "hears", in order, on the sample shop.
test('live demo sentences build the bill, move it to Ramesh, and take a payment without a question', async t => {
  const db = openDb(':memory:', { seed: false });
  t.after(() => db.close());
  fillDemo(db);
  const say = (text, context = {}) => understandBest(db, { text, context, useLlm: false });
  const sale = await say('do kilo cheeni aur teen Maggi');
  assert.ok(sale.proposals.every(billLine));
  const lines = [{ id: 'a', name: 'Cheeni (Sugar)' }, { id: 'b', name: 'Maggi' }];
  const missed = await say('aur ek Parle-G bhi', { bill: true, billLines: lines });
  assert.equal(missed.proposals[0].amount, 10);
  const khata = await say('Ramesh ke khate mein likh do', { bill: true, billLines: lines });
  assert.equal(khata.kind, 'bill_mode');
  assert.equal(khata.customer.name, 'Ramesh Sharma');
  Ledger.createTransaction(db, { request_id: 'req_tour_bill', type: 'credit_sale', amount: 144, customer_id: khata.customer.id, source: 'voice' });
  const pay = await say('Ramesh ne sau rupaye wapas diye');
  assert.equal(pay.proposals[0].type, 'collection');
  assert.equal(pay.proposals[0].amount, 100);
  assert.deepEqual(blockers(pay.proposals[0]), []);
  assert.ok(!pay.proposals[0].issues.some(i => i.blocking));
  assert.equal((await say('Sabse zyada udhaar kiska hai?')).answer.intent, 'top_debtor');
  assert.equal((await say('Pichle hafte sabse zyada bikri kis din hui?')).answer.intent, 'best_day');
});
