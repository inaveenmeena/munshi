import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import * as L from '../server/ledger.js';
import { parseUtterance, normalize } from '../server/nlu/parse.js';
import { findNumbers } from '../server/nlu/numbers.js';

const TODAY = '2026-11-30';
const db = openDb(':memory:', { seed: false });
const { seedSample } = await import('../server/db.js');
seedSample(db, TODAY);
const env = (context = {}) => ({ customers: L.listCustomers(db), products: L.listProducts(db), context, today: TODAY });
const parse = (s, ctx) => parseUtterance(s, env(ctx));
const num = (s) => findNumbers(normalize(s).tokens).map((x) => x.value);

test('Indian number words', () => {
  assert.deepEqual(num('saade chaar hazaar'), [4500]);
  assert.deepEqual(num('paanch sau'), [500]);
  assert.deepEqual(num('dedh sau'), [150]);
  assert.deepEqual(num('dhai hazaar'), [2500]);
  assert.deepEqual(num('do hazaar paanch sau'), [2500]);
  assert.deepEqual(num('paune do sau'), [175]);
  assert.deepEqual(num('₹4,500'), [4500]);
  assert.deepEqual(num('4.5k'), [4500]);
  assert.deepEqual(num('डेढ़ हज़ार'), [1500]);
  assert.deepEqual(num('साढ़े तीन सौ'), [350]);
  assert.deepEqual(num('pehle de do'), [], '"do" alone means give, not 2');
});

test('credit sale: "Ramesh ne ₹500 ka samaan udhaar liya"', () => {
  const r = parse('Ramesh ne ₹500 ka samaan udhaar liya.');
  assert.equal(r.kind, 'proposals');
  const [p] = r.proposals;
  assert.equal(p.type, 'credit_sale');
  assert.equal(p.amount, 500);
  assert.equal(p.customer.status, 'matched');
  assert.equal(p.customer.name, 'Ramesh');
  assert.equal(p.business_date, TODAY);
  assert.equal(p.issues.filter((i) => i.blocking).length, 0);
});

test('collection: "Mohan ne teen sau rupaye purane udhaar ke de diye"', () => {
  const [p] = parse('Mohan ne teen sau rupaye purane udhaar ke de diye.').proposals;
  assert.equal(p.type, 'collection');
  assert.equal(p.amount, 300);
  assert.equal(p.customer.name, 'Mohan');
});

test('two entries in one sentence stay separate', () => {
  const r = parse('Aaj saade chaar hazaar ki sale hui aur ₹800 ka stock kharida.');
  assert.equal(r.proposals.length, 2);
  assert.equal(r.proposals[0].type, 'cash_sale');
  assert.equal(r.proposals[0].amount, 4500);
  assert.equal(r.proposals[1].type, 'stock_purchase');
  assert.equal(r.proposals[1].amount, 800);
});

test('Devanagari Hindi works', () => {
  const [p] = parse('रमेश ने पांच सौ रुपये का सामान उधार लिया').proposals;
  assert.equal(p.type, 'credit_sale');
  assert.equal(p.amount, 500);
  assert.equal(p.customer.name, 'Ramesh');
});

test('ambiguous customer name asks which one', () => {
  const [p] = parse('Suresh ne 200 ka udhaar liya').proposals;
  assert.equal(p.customer.status, 'ambiguous');
  assert.equal(p.customer.candidates.length, 2);
  assert.ok(p.issues.some((i) => i.code === 'customer_ambiguous' && i.blocking));
});

test('missing amount asks instead of guessing', () => {
  const [p] = parse('Ramesh ne udhaar liya').proposals;
  assert.equal(p.amount, null);
  assert.ok(p.issues.some((i) => i.code === 'amount_missing' && i.blocking));
});

test('two different amounts in one clause is flagged ambiguous', () => {
  const [p] = parse('Ramesh ne 500 600 rupaye udhaar liya').proposals;
  assert.equal(p.amount, null);
  assert.ok(p.issues.some((i) => i.code === 'amount_ambiguous'));
});

test('spoken self-correction uses the last amount and says so', () => {
  const [p] = parse('Ramesh ne 500 nahi 600 rupaye udhaar liya').proposals;
  assert.equal(p.amount, 600);
  assert.ok(p.issues.some((i) => i.code === 'amount_corrected' && !i.blocking));
});

test('cash or credit unclear asks', () => {
  const [p] = parse('Imran ne 150 ka saman liya').proposals;
  assert.ok(p.issues.some((i) => i.code === 'mode_unclear'));
});

test('unknown customer is proposed as a new khata (not silently created)', () => {
  const [p] = parse('Deepak ne 250 udhaar liya').proposals;
  assert.equal(p.customer.status, 'new');
  assert.equal(p.customer.name, 'Dipak');
  assert.ok(p.issues.some((i) => i.code === 'customer_new'));
});

test('expense categories and stock commands', () => {
  assert.equal(parse('Bijli ka bill 1200 bhara').proposals[0].category, 'electricity');
  const set = parse('Cheeni ke 5 packet bache hain').proposals[0];
  assert.equal(set.type, 'stock_set');
  assert.equal(set.quantity, 5);
  const addp = parse('Aaj 20 kilo chawal mangwaya').proposals[0];
  assert.equal(addp.type, 'stock_add');
  assert.equal(addp.quantity, 20);
});

test('questions are routed to ledger queries', () => {
  const q = (s) => parse(s).query.intent;
  assert.equal(q('Aaj meri total sale kitni hui?'), 'sales');
  assert.equal(q('Kal ke comparison mein aaj kitni sale hui?'), 'compare_yesterday');
  assert.equal(q('Is hafte sabse zyada kharcha kis cheez par hua?'), 'top_expense');
  assert.equal(q('Kitna udhaar baaki hai?'), 'total_outstanding');
  assert.equal(q('Kaun sa samaan khatam hone wala hai?'), 'low_stock');
  assert.equal(q('Sabse zyada udhaar kis customer ka hai?'), 'top_debtor');
  assert.equal(q('Aaj kitna payment collect hua?'), 'collections');
  assert.equal(q('Kin customers se paise lene hain?'), 'debtors_list');
  assert.equal(q('Mohan ke upar kitna udhaar baaki hai?'), 'customer_balance');
});

test('follow-ups: confirm, cancel and filling a missing field', () => {
  const pending = { issues: [{ field: 'amount', blocking: true }], customer: { status: 'matched' } };
  assert.equal(parse('haan save karo', { pending }).command, 'confirm');
  assert.equal(parse('rehne do', { pending }).command, 'cancel');
  assert.equal(parse('chhe sau', { pending }).fill.amount, 600);
});

// ---- Real-world phrasings from the audit (AUDIT.md §2) ----

test('audit: "kam kar do" reduces udhaar (collection, not credit)', () => {
  const [p] = parse('Imran ka udhaar 250 kam kar do').proposals;
  assert.equal(p.type, 'collection');
  assert.equal(p.amount, 250);
  assert.equal(p.customer.name, 'Imran Khan');
});

test('audit: "X ko maal de diya, baad mein dega" is a credit sale to X', () => {
  const [p, extra] = parse('Ramesh ko 500 ka maal de diya, baad mein dega').proposals;
  assert.equal(extra, undefined);
  assert.equal(p.type, 'credit_sale');
  assert.equal(p.amount, 500);
  assert.equal(p.customer.name, 'Ramesh');
});

test('audit: "Mohan ka 300 aa gaya" is a collection', () => {
  const [p] = parse('Mohan ka 300 aa gaya').proposals;
  assert.equal(p.type, 'collection');
  assert.equal(p.amount, 300);
  assert.equal(p.customer.name, 'Mohan');
});

test('audit: items taken, "paise kal dengi" is one credit sale dated today', () => {
  const r = parse('Sunita didi 2 kilo cheeni aur 1 litre tel le gayi, 260 ka, paise kal dengi');
  assert.equal(r.proposals.length, 1);
  const [p] = r.proposals;
  assert.equal(p.type, 'credit_sale');
  assert.equal(p.amount, 260);
  assert.equal(p.customer.name, 'Sunita Devi');
  assert.equal(p.business_date, TODAY, '"kal dengi" is the future, not yesterday');
});

test('audit: partial payment splits into cash + udhaar for the same customer', () => {
  const r = parse('Ramesh ne 500 ka samaan liya, 200 diye baaki udhaar');
  assert.equal(r.proposals.length, 2);
  const cash = r.proposals.find((p) => p.type === 'cash_sale');
  const credit = r.proposals.find((p) => p.type === 'credit_sale');
  assert.equal(cash.amount, 200);
  assert.equal(credit.amount, 300);
  assert.equal(cash.customer.name, 'Ramesh');
  assert.equal(credit.customer.name, 'Ramesh');
});

test('audit: "galla" means cash sale', () => {
  const [p] = parse('aaj galla 6200 ka hua').proposals;
  assert.equal(p.type, 'cash_sale');
  assert.equal(p.amount, 6200);
});

test('audit: paying a supplier is an expense', () => {
  const [p] = parse('doodh wale ko 1500 diye').proposals;
  assert.equal(p.type, 'expense');
  assert.equal(p.amount, 1500);
});

test('audit: "uske khate mein 100 aur jod do" uses the last customer', () => {
  const ramesh = L.listCustomers(db).find((c) => c.name === 'Ramesh');
  const [p] = parse('uske khate mein 100 aur jod do', { lastCustomerId: ramesh.id }).proposals;
  assert.equal(p.type, 'credit_sale');
  assert.equal(p.amount, 100);
  assert.equal(p.customer.id, ramesh.id);
});

test('audit: "pura hisaab clear" is a full-balance collection', () => {
  const [p] = parse('Gopal ne pura hisaab clear kar diya').proposals;
  assert.equal(p.type, 'collection');
  assert.equal(p.fullSettle, true);
  assert.ok(!p.issues.some((i) => i.field === 'amount' && i.blocking));
});

test('audit: "kal" in the past still means yesterday', () => {
  const [p] = parse('kal Ramesh ne 300 udhaar liya').proposals;
  assert.equal(p.business_date, '2026-11-29');
});

test('audit: questions keep the customer AND the period', () => {
  const q1 = parse('Ramesh ne is mahine kitna udhaar liya?').query;
  assert.equal(q1.intent, 'customer_activity');
  assert.equal(q1.kind, 'credit');
  assert.equal(q1.period.key, 'month');
  const q2 = parse('Mohan ne pichhle hafte kitna diya?').query;
  assert.equal(q2.intent, 'customer_activity');
  assert.equal(q2.kind, 'collection');
  assert.equal(q2.period.key, 'week');
  assert.equal(parse('Mohan ke upar kitna udhaar baaki hai?').query.intent, 'customer_balance');
});

test('audit: UPI filter on sales question', () => {
  const q = parse('Kitne ki sale hui aaj UPI mein?').query;
  assert.equal(q.intent, 'sales');
  assert.equal(q.mode, 'upi');
});

// ---- No-key path: questions people actually ask, spoken (Devanagari) or typed ----
import { transliterate } from '../server/nlu/translit.js';

test('Devanagari: medial schwa is dropped like spoken Hindi', () => {
  assert.equal(transliterate('किसका'), 'kiskaa');
  assert.equal(transliterate('मंगवाया'), 'mangvaayaa');
  assert.equal(transliterate('रमेश'), 'ramesh');
  assert.equal(transliterate('उधार'), 'udhaar');
  assert.equal(transliterate('हज़ार'), 'hazaar');
});

test('no-key: questions are never turned into entries', () => {
  for (const q of ['kisne sabse jyada udhaar liya', 'Ramesh ne aakhri baar kab paise diye', 'kal se zyada sale hui kya', 'sabse zyada kya bika', 'सबसे ज़्यादा उधार किसका है']) {
    assert.equal(parse(q).kind, 'query', q);
  }
});

test('no-key: common question phrasings map to the right answer', () => {
  const q = (s) => parse(s).query;
  assert.equal(q('सबसे ज़्यादा उधार किसका है').intent, 'top_debtor');
  assert.equal(q('kisne sabse jyada udhaar liya').intent, 'top_debtor');
  assert.equal(q('kisko yaad dilana hai paise ke liye').intent, 'debtors_list');
  assert.equal(q('aaj ka kaisa raha').intent, 'daily_summary');
  assert.equal(q('aaj ka kaisa raha').guessed, undefined);
  assert.equal(q('kitna kamaya aaj').intent, 'daily_summary');
  assert.equal(q('kal se zyada sale hui kya').intent, 'compare_yesterday');
  assert.equal(q('sabse zyada kya bika').intent, 'not_tracked');
  assert.equal(q('Ramesh ne aakhri baar kab paise diye').intent, 'customer_last');
  assert.equal(q('kitna maal kharida is hafte').intent, 'stock_bought');
  assert.equal(q('kitna maal kharida is hafte').period.key, 'week');
  assert.equal(q('कौन सा सामान खत्म होने वाला है').intent, 'low_stock');
  assert.equal(q('किन लोगों से पैसे लेने हैं').intent, 'debtors_list');
  assert.equal(q('मोहन पर कितना बाकी है').intent, 'customer_balance');
});

test('no-key: an unknown question is admitted, not answered with a dump', () => {
  const q = parse('mere dukaan ka GST kitna banega?').query;
  assert.equal(q.intent, 'unknown_question');
});

test('no-key: counts are not money, "X mein se Y" picks Y, "paise agle hafte" is udhaar', () => {
  const r = parse('aaj subah se 12 customer aaye, sab mila ke 3400 ka dhanda hua');
  assert.equal(r.proposals.length, 1);
  assert.equal(r.proposals[0].type, 'cash_sale');
  assert.equal(r.proposals[0].amount, 3400);
  const [m] = parse('Mohan ne 1200 mein se 500 lauta diye').proposals;
  assert.equal(m.type, 'collection');
  assert.equal(m.amount, 500);
  const [d] = parse('Deepak bhaiya ne teen sau ka saaman liya, paise agle hafte').proposals;
  assert.equal(d.type, 'credit_sale');
  assert.equal(d.amount, 300);
});

test('bill: several items in one sentence become one entry with lines', () => {
  const [p] = parse('Ramesh ne 2 kilo cheeni 90 ka aur 1 packet chai patti 60 ka liya, udhaar mein').proposals;
  assert.equal(p.type, 'credit_sale');
  assert.equal(p.customer.name, 'Ramesh');
  assert.equal(p.amount, 150);
  assert.deepEqual(p.items.map((i) => [i.product?.name, i.quantity, i.unit, i.rate, i.amount]),
    [['Cheeni (Sugar)', 2, 'kg', 45, 90], ['Chai Patti (Tea)', 1, 'packet', 60, 60]]);
  const [q] = parse('atta 4 kilo 180, 2 kilo besan 120 cash mein becha').proposals;
  assert.equal(q.type, 'cash_sale');
  assert.equal(q.amount, 300);
  assert.equal(q.items[1].name, 'Besan', 'an item not in stock still gets a line');
  assert.equal(q.items[1].product, null);
});

test('rate: worked out from amount and quantity, or amount from a spoken rate', () => {
  const [a] = parse('2 kilo cheeni 90 ka bika').proposals;
  assert.equal(a.rate, 45);
  const [b] = parse('cheeni 45 rupaye kilo, 2 kilo becha').proposals;
  assert.equal(b.amount, 90);
  assert.equal(b.rate, 45);
  assert.ok(b.issues.some((i) => i.code === 'rate_math' && !i.blocking));
});

test('pay-by date for udhaar: kal, N din mein, agle hafte, tarikh, weekday', () => {
  const due = (s) => parse(s).proposals[0].due_date;
  assert.equal(due('Ramesh ne 500 udhaar liya, kal dega'), '2026-12-01');
  assert.equal(due('Mohan ne 500 udhaar liya, 10 din mein dega'), '2026-12-10');
  assert.equal(due('Sunita 300 ka saman le gayi, paise agle hafte degi'), '2026-12-07');
  assert.equal(due('Imran ne 200 udhaar liya, 15 tarikh ko dega'), '2026-12-15');
  assert.equal(due('Gopal ne 450 udhaar liya, shukravar ko dega'), '2026-12-04');
  assert.equal(due('Ramesh ne 500 udhaar liya'), undefined);
  assert.equal(parse('Imran ne 200 udhaar liya, 15 tarikh ko dega').proposals[0].amount, 200, 'the date is not an amount');
});

test('supplier on purchases and expenses', () => {
  const [a] = parse('Agarwal traders se 20 kilo cheeni 900 ki aayi').proposals;
  assert.equal(a.type, 'stock_purchase');
  assert.equal(a.supplier, 'Agarwal Traders');
  assert.equal(a.rate, 45);
  assert.equal(parse('doodh wale ko 1500 diye').proposals[0].supplier, 'Doodh wale');
});
