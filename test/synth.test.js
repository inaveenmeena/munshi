// The synthetic data must be right before any score or model built on it means anything.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HI_NUM, DEV_NUM, spell, spellings, PRODUCTS } from '../scripts/synth/lexicon.js';
import { generate, templates, customerPools, priceOf } from '../scripts/synth/generate.js';
import { buildEnv, predicted, compare } from '../scripts/synth/score.js';
import { parseUtterance } from '../server/nlu/parse.js';

// An independent reader for the generator's number words: if spell() or spellings() ever
// writes a phrase that means a different number, this catches it.
const VAL = Object.fromEntries([...HI_NUM, ...DEV_NUM].map((w, i) => [w, i % 100]).filter(([w]) => w));
const SAY = { डेढ़: 'dedh', ढाई: 'dhaai', साढ़े: 'saade', सवा: 'savaa', पौने: 'paune', सौ: 'sau', हज़ार: 'hazaar' };
function decode(phrase) {
  let total = 0, cur = 0, frac = 0;
  for (const word of phrase.split(' ')) {
    const w = SAY[word] || word;
    if (w in VAL) cur += VAL[w];
    else if (w === 'dedh') cur = 1.5;
    else if (w === 'dhaai') cur = 2.5;
    else if (w === 'saade') frac = 0.5;
    else if (w === 'savaa') frac = 0.25;
    else if (w === 'paune') frac = -0.25;
    else if (w === 'sau' || w === 'hazaar') { total += (cur + frac) * (w === 'sau' ? 100 : 1000); cur = 0; frac = 0; }
    else throw new Error(`unknown word ${w} in "${phrase}"`);
  }
  return total + cur;
}

test('synth: Hindi number words are complete and unique', () => {
  assert.equal(HI_NUM.length, 100);
  assert.equal(DEV_NUM.length, 100);
  assert.equal(new Set(HI_NUM.slice(1)).size, 99);
  assert.equal(new Set(DEV_NUM.slice(1)).size, 99);
  assert.equal(spell(45), 'paintaalees');
  assert.equal(spell(45, 'dev'), 'पैंतालीस');
  assert.equal(spell(320), 'teen sau bees');
  assert.equal(spell(1050), 'ek hazaar pachaas');
  assert.equal(spell(4750), 'chaar hazaar saat sau pachaas');
  assert.ok(spellings(150).includes('dedh sau'));
  assert.ok(spellings(175).includes('paune do sau'));
  assert.ok(spellings(225).includes('savaa do sau'));
  assert.ok(spellings(1250).includes('saade baarah sau'));
  assert.ok(spellings(1750).includes('paune do hazaar'));
  assert.ok(spellings(2500).includes('dhaai hazaar'));
  assert.ok(spellings(1200).includes('baarah sau'));
});

test('synth: every way a number is said means that number', () => {
  const ns = [];
  for (let n = 1; n <= 10000; n++) ns.push(n);
  for (let n = 10000; n <= 99999; n += 37) ns.push(n);
  for (const n of ns) {
    for (const s of spellings(n)) assert.equal(decode(s), n, `"${s}" should be ${n}`);
    for (const s of spellings(n, 'dev')) assert.equal(decode(s), n, `"${s}" should be ${n}`);
  }
  assert.throws(() => spell(0));
  assert.throws(() => spell(2.5));
});

test('synth: the same seed gives the same data, another seed does not', () => {
  const a = generate({ n: 400, seed: 3 });
  assert.deepEqual(a, generate({ n: 400, seed: 3 }));
  assert.notDeepEqual(a.map((x) => x.text), generate({ n: 400, seed: 4 }).map((x) => x.text));
});

const rows = generate({ n: 4000, seed: 11 });
const norm = (s) => s.toLowerCase().replace(/[.,।!?]/g, '').replace(/\s+/g, ' ').trim();

test('synth: splits do not leak templates, names or sentences', () => {
  const tpl = templates();
  const splitOf = Object.fromEntries(tpl.map((t) => [t.id, t.split]));
  assert.equal(new Set(tpl.map((t) => t.id)).size, tpl.length, 'template ids are unique');
  for (const x of rows) assert.equal(splitOf[x.meta.template], x.split, `${x.id} uses a ${splitOf[x.meta.template]} template`);
  for (const s of ['dev', 'test']) assert.ok(rows.some((x) => x.split === s), `${s} split is not empty`);
  const trainText = new Set(rows.filter((x) => x.split === 'train').map((x) => norm(x.text)));
  for (const x of rows.filter((r) => r.split !== 'train')) assert.ok(!trainText.has(norm(x.text)), `"${x.text}" is in train too`);
  const trainNames = new Set(customerPools().train.map((c) => c.name));
  for (const x of rows.filter((r) => r.split !== 'train')) {
    for (const e of x.label.entries) assert.ok(!e.customer || !trainNames.has(e.customer), `${e.customer} is a train name`);
  }
  assert.equal(new Set(rows.map((x) => x.id)).size, rows.length, 'ids are unique');
});

test('synth: every label is complete and consistent with its sentence', () => {
  const MONEY = new Set(['cash_sale', 'credit_sale', 'collection', 'expense', 'stock_purchase']);
  const byName = Object.fromEntries(PRODUCTS.map((p) => [p.name, p]));
  for (const x of rows) {
    assert.ok(x.text && !/[{}]/.test(x.text), `${x.id}: slot left in "${x.text}"`);
    const dev = /[ऀ-ॿ]/.test(x.text);
    assert.equal(dev, x.meta.style === 'dev', `${x.id}: script does not match style in "${x.text}"`);
    if (x.label.kind === 'query') { assert.deepEqual(x.label.entries, []); continue; }
    assert.equal(x.label.entries.length, 1);
    const e = x.label.entries[0];
    if (MONEY.has(e.type)) assert.ok(Number.isInteger(e.amount) && e.amount > 0, `${x.id}: amount ${e.amount}`);
    else assert.equal(e.amount, null);
    if (e.type === 'cash_sale' || e.type === 'collection') assert.ok(['cash', 'upi'].includes(e.payment_mode), x.id);
    if (e.type === 'credit_sale') assert.equal(e.payment_mode, 'credit');
    if (e.type === 'credit_sale' || e.type === 'collection') assert.ok(e.customer, `${x.id}: no customer`);
    if (e.type === 'expense') assert.ok(e.category, x.id); else assert.equal(e.category, null);
    if (e.type === 'stock_set' || e.type === 'stock_add') assert.ok(e.product && e.quantity >= 0, x.id);
    if (e.type === 'stock_set' && x.meta.intent === 'stock_set') assert.deepEqual(x.context, { stock: true });
    if (e.product && e.amount != null) assert.equal(e.amount, priceOf(byName[e.product], e.quantity, x.meta.intent), `${x.id}: price`);
    if (e.product) assert.equal(e.unit, byName[e.product].unit);
    if (x.meta.policy) assert.ok(['no_pay_word_is_cash', 'name_amount_is_udhaar'].includes(x.meta.policy));
  }
});

test('synth: digits in a sentence match the label', () => {
  for (const x of rows) {
    const e = x.label.entries[0];
    if (!e?.amount || e.product) continue;
    const nums = (x.text.match(/\d+(?:\.\d+)?/g) || []).map(Number);
    // when the amount is written in digits, it must be the number in the sentence
    if (nums.length) assert.ok(nums.includes(e.amount), `${x.id}: "${x.text}" vs ${e.amount}`);
  }
});

test('synth: the scorer marks a right answer right and a wrong one wrong', () => {
  const env = buildEnv();
  const gold = { kind: 'entry', entries: [{ type: 'credit_sale', amount: 500, payment_mode: 'credit', customer: 'Ramesh', product: null, quantity: null, unit: null, category: null }] };
  const ok = compare(gold, predicted(parseUtterance('Ramesh ne 500 ka udhaar liya', env())));
  assert.deepEqual(ok, { exact: true, autosave: true, silent: false, wrong: [] });
  const bad = compare(gold, predicted(parseUtterance('Ramesh ne 400 ka udhaar liya', env())));
  assert.equal(bad.exact, false);
  assert.equal(bad.silent, true); // wrong and saved without a question
  assert.deepEqual(bad.wrong, ['amount']);
  assert.equal(compare({ kind: 'query', entries: [] }, predicted(parseUtterance('aaj kitna bika', env()))).exact, true);
});

test('synth: the parser reads every Hindi number word the generator can say', async () => {
  const { normalize } = await import('../server/nlu/parse.js');
  const { findNumbers } = await import('../server/nlu/numbers.js');
  for (let n = 1; n < 100; n++) {
    for (const s of [`${HI_NUM[n]} rupaye`, `${DEV_NUM[n]} रुपये`]) {
      const got = findNumbers(normalize(s).tokens).map((x) => x.value);
      assert.deepEqual(got, [n], `"${s}"`);
    }
  }
});

test('Samajh: hand-written sentences in fresh wording (not from the generator) stay read right', async () => {
  const { readFileSync } = await import('node:fs');
  const { score } = await import('../scripts/synth/score.js');
  const rows = readFileSync(new URL('./fixtures/samajh-fresh.jsonl', import.meta.url), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const s = score(rows);
  // 2 known misses are full English sentences we chose not to support ("paid 1000 towards his dues")
  assert.ok(s.failures.length <= 2, `fresh set misses: ${s.failures.map((f) => f.text).join(" | ")}`);
});

test('Samajh: meaning-preserving rewrites do not change the reading', async () => {
  const { stress } = await import('../scripts/synth/stress.js');
  const rows = generate({ n: 800, seed: 5 }).filter((r) => r.split === 'train');
  const res = stress(rows);
  for (const k of ['lead_filler', 'trail_filler', 'stutter', 'rupee_formats', 'loanwords_devanagari', 'other_amount', 'other_customer']) {
    assert.equal(res[k].ok, res[k].n, `${k}: ${res[k].ok}/${res[k].n}`);
  }
  assert.ok(res.digits_to_words.rate > 0.95, 'digits spoken as words');
});

test('samajh: voice slips from the round trip are read right', () => {
  const env = buildEnv();
  const one = (text) => predicted(parseUtterance(text, env())).entries[0];
  // "paid ... towards dues" is money back, also when speech-to-text writes it in Devanagari
  for (const t of ['Raju paid 1000 towards his dues', 'राजू पेड 1000 टू वर्सेस ड्यूस।', 'Raju पेड़ 1000 towards his dues.']) {
    assert.deepEqual([one(t).type, one(t).amount, one(t).customer], ['collection', 1000, 'Raju'], t);
  }
  // the last vowel of a name swapped (राजो for राजू) still finds the khata
  assert.equal(one('राजो पेड ₹1000 टुवर्ड्स ड्यूज़।').customer, 'Raju');
  // "no more eggs left": the shelf is empty
  for (const t of ['No more eggs left.', 'नो मोर एग्स लेफ्ट।']) assert.deepEqual([one(t).type, one(t).quantity], ['stock_set', 0], t);
  // a mangled brand name ("पालेगी" for Parle-G) matches by its consonants
  assert.equal(one('बॉट 10 पैकेट्स पालेगी फॉर 90।').product, 'Parle-G');
  // ...but a number word or a common word never becomes an item
  assert.equal(one('Do sau sattar ki bikri').product, null);
  assert.equal(one('bijli ka bill 1850 bhara').product, null);
});

test('a question on one entry cannot hide an unblocked wrong sibling', () => {
  const row = { type: 'credit_sale', amount: 500, customer: 'Ramesh', product: null };
  const gold = { kind: 'entry', entries: [row, row] };
  const held = { ...row, blocking: true };
  const wrong = { ...row, amount: 50, blocking: false };
  assert.equal(compare(gold, { kind: 'entry', entries: [held, wrong] }).silent, true);
  assert.equal(compare(gold, { kind: 'entry', entries: [row, { ...wrong, blocking: true }] }).silent, false);
});
