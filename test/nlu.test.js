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
// ctx: conversation context, plus payDefault (the shop's usual mode) and prices (learned, by item name)
const parse = (s, ctx = {}) => {
  const { payDefault, prices, ...context } = ctx;
  const e = env(context);
  if (prices) e.products = e.products.map((p) => ({ ...p, price: prices[p.name] ?? p.price }));
  if (payDefault) e.payDefault = payDefault;
  return parseUtterance(s, e);
};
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

test('goods to a named customer with no payment word requires a direction check', () => {
  const [p] = parse('Imran ne 150 ka saman liya').proposals;
  assert.equal(p.type, 'credit_sale');
  assert.ok(p.issues.some((i) => i.code === 'type_assumed' && i.blocking));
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

test('bill: "aur 1 Maggi" is a count, and one price after the items is the bill total', () => {
  const r = parse('2 kilo cheeni aur 1 Maggi, 110 rupaye UPI');
  assert.equal(r.proposals.length, 1);
  const [p] = r.proposals;
  assert.equal(p.amount, 110, 'the 1 is how many Maggi, not ₹1 of cheeni');
  assert.equal(p.payment_mode, 'upi');
  assert.deepEqual(p.items.map((i) => [i.product?.name, i.quantity, i.amount]), [['Cheeni (Sugar)', 2, null], ['Maggi', 1, null]]);
});

test('bill: items and a price with no payment word is a cash sale saved without asking', () => {
  const [p, ...rest] = parse('2 kilo cheeni aur 1 Maggi, 110 rupaye').proposals;
  assert.equal(rest.length, 0);
  assert.equal(p.type, 'cash_sale');
  assert.equal(p.amount, 110);
  assert.equal(p.payment_mode, 'cash');
  assert.deepEqual(p.issues.filter((i) => i.blocking), []);
  assert.ok(p.issues.some((i) => i.code === 'mode_assumed'));
});

test('a plain sale with no word about paying uses the usual mode; one that says it is not marked', () => {
  const ask = parse('do sau ka saman becha').proposals[0];
  assert.equal(ask.payment_mode, 'cash');
  assert.ok(ask.issues.some((i) => i.code === 'mode_assumed' && !i.blocking));
  assert.equal(parse('do sau ka saman becha', { payDefault: 'upi' }).proposals[0].payment_mode, 'upi');
  const cash = parse('do sau ka saman becha, cash').proposals[0];
  assert.equal(cash.payment_mode, 'cash');
  assert.ok(!cash.issues.some((i) => i.field === 'mode'));
});

test('a bare amount at the counter is a sale, saved without a question', () => {
  const [p] = parse('500').proposals;
  assert.equal(p.type, 'cash_sale');
  assert.equal(p.amount, 500);
  assert.deepEqual(p.issues.filter((i) => i.blocking), []);
  const q = parse('200 diye').proposals[0];
  assert.equal(q.type, null, '"diye" could be paying a supplier: not guessed');
});

test('a person and an amount with no verb asks udhaar or repayment', () => {
  const [p] = parse('Ramesh 300').proposals;
  assert.equal(p.type, 'credit_sale');
  assert.equal(p.customer.name, 'Ramesh');
  const sw = p.issues.find((i) => i.code === 'type_assumed');
  assert.equal(sw.blocking, true);
  assert.deepEqual(sw.options, ['credit_sale', 'collection']);
});

test('counter bugs: phonepe is UPI, chai patti is sold, items that arrived are stock, khatam is zero', () => {
  assert.equal(parse('teen sau bees phonepe').proposals[0].payment_mode, 'upi');
  assert.equal(parse('chai patti 50 ka').proposals[0].type, 'cash_sale');
  assert.equal(parse('chai 40 diye').proposals[0].type, 'expense');
  const a = parse('20 Maggi aaye').proposals[0];
  assert.equal(a.type, 'stock_add');
  assert.equal(a.quantity, 20);
  const k = parse('Maggi khatam').proposals[0];
  assert.equal(k.type, 'stock_set');
  assert.equal(k.quantity, 0);
  assert.equal(parse('aaj subah se 12 customer aaye, sab mila ke 3400 ka dhanda hua').proposals.length, 1);
});

test('items with counts and no rupees are a sale priced from earlier sales', () => {
  const prices = { Maggi: 14 };
  const [p] = parse('do Maggi', { prices }).proposals;
  assert.equal(p.type, 'cash_sale');
  assert.equal(p.quantity, 2);
  assert.equal(p.amount, 28);
  assert.ok(p.issues.some((i) => i.code === 'price_learned'));
  const [n] = parse('ek doodh').proposals;
  assert.equal(n.type, 'cash_sale');
  assert.deepEqual(n.issues.filter((i) => i.blocking).map((i) => i.code), ['item_price_missing'], 'never sold before: only the price is asked');
  assert.equal(n.items[0].name, 'Dudh', 'and the item keeps its name');
  assert.equal(parse('Ramesh').kind, 'unknown');
});

test('paav and aadha are quarter and half kilos, and the item comes along', () => {
  const [p] = parse('ek paav cheeni 15').proposals;
  assert.equal(p.type, 'cash_sale');
  assert.equal(p.quantity, 0.25);
  assert.equal(p.unit, 'kg');
  assert.equal(p.product.name, 'Cheeni (Sugar)');
  assert.equal(parse('aadha kilo cheeni 25').proposals[0].quantity, 0.5);
  assert.equal(parse('do paav cheeni 30 cash').proposals[0].quantity, 0.5);
});

test('the onboarding example phrase gives one ₹110 bill', () => {
  const [p, ...rest] = parse('2 kilo cheeni, 1 Maggi, 110 rupaye, UPI').proposals;
  assert.equal(rest.length, 0);
  assert.equal(p.amount, 110);
  assert.equal(p.payment_mode, 'upi');
});

test('on the Maal page a number next to an item is a stock count, never rupees', () => {
  const [m] = parse('Maggi 20', { stock: true }).proposals;
  assert.equal(m.type, 'stock_set');
  assert.equal(m.quantity, 20);
  assert.equal(parse('cheeni 15 kilo aur atta 30 kilo', { stock: true }).proposals.length, 2);
  assert.equal(parse('20 Maggi aaye', { stock: true }).proposals[0].type, 'stock_add');
  assert.equal(parse('500 ka maal aaya', { stock: true }).proposals[0].type, 'stock_purchase', 'rupees are still a purchase');
  assert.equal(parse('Maggi 20').proposals[0].type, 'cash_sale', 'off the Maal page it is a sale');
});

// Gaps found by the synthetic test set (scripts/synth); each line was a real miss.
test('numbers: every Hindi number word, Latin and Devanagari, and how they join', () => {
  assert.deepEqual(num('paintalis rupaye'), [45]);
  assert.deepEqual(num('teen sau nabbe'), [390]);
  assert.deepEqual(num('chhabbees sau pachaas'), [2650]);
  assert.deepEqual(num('तेईस'), [23], 'तेईस must not become तीस');
  assert.deepEqual(num('तीस'), [30]);
  assert.deepEqual(num('साठ रुपये'), [60], 'साठ is 60; साथ is "with"');
  assert.deepEqual(num('3 sau 50'), [350]);
  assert.deepEqual(num('500 300'), [500, 300], 'two bare amounts stay two');
  assert.deepEqual(num('6 dedh sau'), [6, 150]);
  assert.deepEqual(num('41.'), [41], 'a full stop is not part of the number');
});

test('synthetic-set fixes: payment words, counts next to items, multi-word items', () => {
  const one = (s, ctx) => { const r = parse(s, ctx); assert.equal(r.kind, 'proposals', s); assert.equal(r.proposals.length, 1, s); return r.proposals[0]; };
  let p = one('तीन सौ पचास का सामान बेचा, पेटीएम');
  assert.equal(p.amount, 350); assert.equal(p.payment_mode, 'upi');
  assert.equal(one('185 google pay').payment_mode, 'upi');
  p = one('4 sabun becha 140 ka');
  assert.equal(p.product.name, 'Sabun (Soap)'); assert.equal(p.quantity, 4); assert.equal(p.amount, 140);
  p = one('do sabun becha 70 ka');
  assert.equal(p.quantity, 2); assert.equal(p.amount, 70);
  p = one('Maggi 1 diya chaudah mein UPI');
  assert.equal(p.quantity, 1); assert.equal(p.amount, 14); assert.equal(p.payment_mode, 'upi');
  p = one('चाय पत्ती पाँच ₹600 रुपये');
  assert.equal(p.quantity, 5); assert.equal(p.amount, 600);
  p = one('हाँ नमक 6 डेढ़ सौ रुपये');
  assert.equal(p.quantity, 6); assert.equal(p.amount, 150);
  p = one('ek liter sarson tel 170 rupaye cash');
  assert.equal(p.product.name, 'Sarson Tel (Oil)'); assert.equal(p.quantity, 1); assert.equal(p.amount, 170);
  p = one('teen sau nabbe nakad');
  assert.equal(p.amount, 390); assert.equal(p.product ?? null, null, 'a spoken amount is not an item');
  assert.equal(one('Maggi 14').amount, 14, 'alone, the number by an item is still the price');
});

test('synthetic-set fixes: arrivals, wholesale, money sent, expenses, questions', () => {
  const one = (s, ctx) => { const r = parse(s, ctx); assert.equal(r.kind, 'proposals', s); return r.proposals[0]; };
  let p = one('पाँच किलो आटा आए');
  assert.equal(p.type, 'stock_add'); assert.equal(p.product.name, 'Atta'); assert.equal(p.quantity, 5);
  assert.equal(one('20 kg gud arrived').type, 'stock_add');
  p = one('thok se 4600 ka saamaan liya');
  assert.equal(p.type, 'stock_purchase'); assert.equal(p.customer?.status ?? 'none', 'none');
  p = one('Ramesh ne 1750 UPI se bheje');
  assert.equal(p.type, 'collection'); assert.equal(p.payment_mode, 'upi');
  assert.equal(one('Ramesh cleared 1150 of credit').type, 'collection');
  assert.equal(one('मोहन से 470 रुपये मिल गए').type, 'collection');
  p = one('light bill 430 rupaye');
  assert.equal(p.type, 'expense'); assert.equal(p.category, 'electricity');
  assert.equal(one('हेल्पर की तनख्वाह, 4500 रुपये दिए').category, 'salary');
  p = one('चाय नाश्ता, 280 रुपये दिए');
  assert.equal(p.type, 'expense'); assert.equal(p.category, 'chai-nashta'); assert.equal(p.product, null);
  assert.equal(one('maggi finished').quantity, 0);
  assert.equal(one('tel saath bache hain', { stock: true }).quantity, 60);
  assert.equal(one('नमक आठ।', { stock: true }).quantity, 8);
  const q = parse('how much does Ramesh owe');
  assert.equal(q.kind, 'query'); assert.equal(q.query.intent, 'customer_balance');
});

test('synthetic-set fixes: "got X back from Y", word-after-word numbers, English tens', () => {
  const one = (s) => { const r = parse(s); assert.equal(r.kind, 'proposals', s); return r.proposals[0]; };
  assert.equal(one('got 190 back from Ramesh').type, 'collection');
  let p = one('maggi baarah ek sau sattar ka');
  assert.equal(p.quantity, 12); assert.equal(p.amount, 170);
  p = one('cheeni aath do sau painsath ka');
  assert.equal(p.quantity, 8); assert.equal(p.amount, 265);
  assert.deepEqual(num('twenty five rupees'), [25]);
  assert.deepEqual(num('ek sau ek'), [101]);
  assert.equal(one('two packet maggi').quantity, 2);
});

test('Hinglish loanwords: plural units, dozen, wholesaler', () => {
  const one = (s) => { const r = parse(s); assert.equal(r.kind, 'proposals', s); return r.proposals[0]; };
  let p = one('2 litres tel 340 cash');
  assert.equal(p.quantity, 2); assert.equal(p.amount, 340);
  p = one('10 packets maggi kharide 120 ke');
  assert.equal(p.quantity, 10); assert.equal(p.amount, 120);
  assert.equal(one('दो दर्जन अंडे 168').quantity, 24);
  p = one('wholesaler ko 15000 diye saman ke');
  assert.equal(p.type, 'stock_purchase'); assert.equal(p.customer?.status ?? 'none', 'none');
});

// Real Sarvam transcripts from the audio round trip (scripts/synth/roundtrip.js)
test('Samajh reads speech-to-text output: English in Devanagari, Gujarati script, split tails', () => {
  const one = (s) => { const r = parse(s); assert.equal(r.kind, 'proposals', s); assert.equal(r.proposals.length, 1, s); return r.proposals[0]; };
  let p = one('एक कस्टमर ने 480 का सामान लिया और पेटीएम कर दिया।');
  assert.equal(p.amount, 480); assert.equal(p.payment_mode, 'upi'); assert.ok(!['matched', 'new'].includes(p.customer?.status), 'a "customer" is nobody by name');
  assert.equal(one('सोल्ड गुड्स वर्थ 1200 पेड बाय यू पी आई।').payment_mode, 'upi');
  assert.equal(one('होलसेलर को 15000 दिए सामान के।').type, 'stock_purchase');
  p = one('1 કિલો સુજી 45 નગાડ.');
  assert.equal(p.amount, 45); assert.equal(p.payment_mode, 'cash');
  p = one('काली मिर्च 50 ग्राम, 60 ऑनलाइन।');
  assert.equal(p.amount, 60); assert.equal(p.payment_mode, 'upi');
  assert.equal(one('आज का किराया 300 दिया ऑटो का।').category, 'transport');
  p = one('2 किलो चावल दिए, ₹120 फोनपे से।');
  assert.equal(p.amount, 120); assert.equal(p.payment_mode, 'upi'); assert.equal(p.quantity, 2);
  p = one('मैगी, 10, 140 रुपये।');
  assert.equal(p.quantity, 10); assert.equal(p.amount, 140);
  assert.equal(one('फिनाइल की बोतल 85 रुपये').type, 'cash_sale');
  // commas the recogniser adds between a count and its item
  p = one('5, मैगी गए ₹70।');
  assert.equal(p.quantity, 5); assert.equal(p.amount, 70);
  p = one('20 किलो चीनी खरीदी, 900 में।');
  assert.equal(p.type, 'stock_purchase'); assert.equal(p.amount, 900);
  const st = parse('मैगी, 18।', { stock: true });
  assert.equal(st.proposals.length, 1); assert.equal(st.proposals[0].quantity, 18);
});

test('with a bill open, "ho gaya" / "bas" / "likh do" lodge it; without one they are nothing', () => {
  const env = (bill) => ({ customers: [], products: [], context: bill ? { bill: true } : {} });
  for (const t of ['ho gaya', 'bas', 'likh do', 'हो गया', 'बस']) {
    const r = parseUtterance(t, env(true));
    assert.equal(r.kind, 'command', t);
    assert.equal(r.command, 'confirm', t);
  }
  assert.equal(parseUtterance('ho gaya', env(false)).kind, 'empty');
  // an item said while the bill is open is still an item
  assert.equal(parseUtterance('Maggi 14', env(true)).kind, 'proposals');
});

test('a bill said without commas, as speech comes: "2 kilo cheeni 1 maggi" is two items, not cheeni for ₹1', () => {
  for (const s of ['2 kilo cheeni 1 maggi', '2 kilo cheeni ek maggi']) {
    const p = parse(s).proposals[0];
    assert.deepEqual(p.items.map((i) => [i.product?.name.split(' (')[0], i.quantity]), [['Cheeni', 2], ['Maggi', 1]], s);
    assert.notEqual(p.amount, 1, s);
  }
  // a price said between items is still a price
  const q = parse('cheeni 45 maggi 14').proposals[0];
  assert.deepEqual(q.items.map((i) => i.amount), [45, 14]);
  // a long bill where only some items have prices: each price stays on its own item
  const r = parse('2 kilo cheeni 1 maggi, 1 kilo toor dal 160, 2 parle g 10, 1 litre doodh 60').proposals;
  assert.equal(r.length, 1);
  assert.deepEqual(r[0].items.map((i) => [String(i.product?.name || i.name).split(/[ (-]/)[0], i.amount ?? null]).slice(2), [['Toor', 160], ['Parle', 10], ['Dudh', 60]]); // a new item keeps its sound-alike spelling
});

test('a new loose item with only its quantity becomes a named bill line, in any order', () => {
  const items = (t) => (parse(t).proposals[0].items || []).map((i) => [i.name, i.quantity, i.unit]);
  assert.deepEqual(items('jeera paav bhar'), [['Jira', 0.25, 'kg']], '"bhar" is not an item');
  assert.deepEqual(items('ek kilo jeera'), [['Jira', 1, 'kg']]);
  assert.deepEqual(items('jeera paav bhar aur haldi 100 gram'), [['Jira', 0.25, 'kg'], ['Haldi', 100, 'g']], 'each line keeps its own quantity');
  assert.equal(parse('Ramesh 200 aur Mohan 300').proposals[0].items, undefined, 'people with amounts are not goods');
});

test('Maal page modes: "Maal aaya" adds every count, "Ginti" sets it unless the words say it came in', () => {
  assert.equal(parse('Maggi 20', { stock: 'add' }).proposals[0].type, 'stock_add');
  assert.equal(parse('Maggi 20', { stock: 'count' }).proposals[0].type, 'stock_set');
  assert.equal(parse('20 Maggi aaye', { stock: 'count' }).proposals[0].type, 'stock_add');
  assert.equal(parse('Maggi 20', {}).proposals[0].type, 'cash_sale', 'off the Maal page it is still a sale');
});

test('voice resolves direction without inventing another transaction', () => {
  const pending = parse('Ramesh 500').proposals[0];
  assert.equal(pending.issues.find(i => i.field === 'type')?.blocking, true);
  for (const [text, type] of [['wapas', 'collection'], ['paise aaye', 'collection'], ['udhaar', 'credit_sale']]) {
    assert.equal(parse(text, { pending }).fill?.type, type);
  }
  assert.ok(parse('Deepak ne 250 udhaar liya').proposals[0].issues.some(i => i.field === 'customer' && i.blocking));
});

test('stock dictation is all or nothing when an item or count is missing', () => {
  for (const text of ['Besan mara aur Maggi 7', 'Maggi 5 aur zorko 9', 'एंड ए 30 और आ गए।', 'Maggi 20 aur atta']) {
    assert.equal(parse(text, { stock: 'count' }).kind, 'clarify', text);
  }
  assert.equal(parse('Maggi 20 aur aa gaye', { stock: 'count' }).proposals[0].type, 'stock_add');
});

test('payment corrections change one bill and never invent a sale', () => {
  for (const [text, mode] of [['cash nahi, UPI tha', 'upi'], ['UPI nahi cash tha', 'cash'], ['कैश नहीं यूपीआई था', 'upi']]) {
    assert.equal(parse(text, { bill: true }).mode, mode);
    assert.equal(parse(text).kind, 'clarify');
    const r = parse('350 ' + text);
    assert.equal(r.proposals.length, 1);
    assert.equal(r.proposals[0].payment_mode, mode);
    assert.equal(r.proposals[0].amount, 350);
  }
});

test('a correction cannot become a new transaction or absorb another customer', () => {
  assert.equal(parse('nahi 200').kind, 'clarify');
  const pending = { type: 'collection', amount: 300, issues: [] };
  assert.equal(parse('nahi do sau', { pending }).fill.amount, 200);
  assert.equal(parse('cancel', { pending }).command, 'cancel');
  pending.issues.push({ field: 'amount', blocking: true });
  assert.notEqual(parse('Mohan ne 100 diye', { pending }).kind, 'fill');
  assert.equal(parse('Ravi ne 200 diye, Sita ne nahi diye').kind, 'clarify');
});

test('a pause before correcting money cannot release the original amount', () => {
  for (const text of ['Ramesh ne 500 udhaar liya, nahi 200', 'Ramesh ne 500 udhaar liya, sorry, 200', 'Ramesh ne 500 udhaar liya, nahi do sau']) {
    const r = parse(text);
    assert.equal(r.proposals.length, 1, text);
    assert.equal(r.proposals[0].amount, 200);
    assert.equal(r.proposals[0].type, 'credit_sale');
  }
  assert.equal(parse('Ramesh 300 udhaar nahi cash tha').kind, 'clarify');
});

test('a price after weighed goods stays money when spoken in words', () => {
  for (const [text, amount, quantity] of [
    ['ek kilo suji paintaalees nakad', 45, 1],
    ['kali mirch 50 gram saath online', 60, 50],
    ['2 kilo dal pachaas cash', 50, 2],
    ['laung 25 gram sattar UPI', 70, 25],
  ]) {
    const p = parse(text).proposals[0];
    assert.equal(p.amount, amount, text);
    assert.equal(p.quantity, quantity, text);
  }
  assert.deepEqual(num('uske saath online'), []);
});

import { buildEnv } from '../scripts/synth/score.js';
test('number words after ₹, "for" and a count are prices, never the count', () => {
  const shop = buildEnv(); // has Haldi, Parle-G, eggs and Usha
  const read = (t) => { const p = parseUtterance(t, shop()).proposals?.[0]; return [p?.amount ?? null, p?.quantity ?? p?.items?.[0]?.quantity ?? null]; };
  assert.deepEqual(read('haldi teen ₹nabbe ka'), [90, 3]);
  assert.deepEqual(read('haldi 8 ₹do sau chaalees ka'), [240, 8]);
  assert.deepEqual(read('parle g 6 ₹saath ka'), [60, 6]);
  assert.deepEqual(read('ande 1 saat ka'), [7, 1]); // was ₹1, saved without asking
  assert.deepEqual(read('Usha bought 1 eggs for saat on credit'), [7, 1]);
  assert.equal(parseUtterance('uske saath ka kaam', shop()).proposals?.length ?? 0, 0); // "with him"
});

test('"bhi" is never an item name or a price; a khata named on an open bill moves the bill there', () => {
  const shop = buildEnv();
  const p = parseUtterance('aur ek Parle-G bhi', { ...shop(), context: { bill: true } }).proposals?.[0];
  assert.notEqual(p?.amount, 1); // was ₹1, saved on the bill without asking
  assert.equal(p?.quantity ?? p?.items?.[0]?.quantity, 1);
  const r = parseUtterance('Usha ke khate mein likh do', { ...shop(), context: { bill: true } });
  assert.equal(r.kind, 'bill_mode');
  assert.equal(r.mode, 'udhaar');
  assert.match(r.customer.name, /Usha/);
  // with no bill open it is still an udhaar entry that asks for the amount
  assert.equal(parseUtterance('Usha ke khate mein likh do', shop()).kind, 'proposals');
});

import { fillDemo } from '../server/demoData.js';
test('a customer named in the sentence is never read as a misheard item', () => {
  const db = openDb(':memory:', { seed: false });
  fillDemo(db); // has Suresh Patel and Sarson Tel
  const env = { customers: L.listCustomers(db), products: L.listProducts(db) };
  const p = parseUtterance('Suresh ne udhaar liya', env).proposals[0];
  assert.equal(p.customer.name, 'Suresh Patel');
  assert.equal(p.amount, null); // was ₹168 of Sarson Tel, saved without asking
  assert.ok(p.issues.some((i) => i.code === 'amount_missing' && i.blocking));
  assert.equal(parseUtterance('Suresh ne 200 ka sarson tel udhaar liya', env).proposals[0].product?.name, 'Sarson Tel (Oil)');
  db.close();
});

import { answerQuery } from '../server/answers.js';
test('"which day sold most last week" names the best day from the ledger', () => {
  const db = openDb(':memory:', { seed: false });
  const env = { customers: [], products: [] };
  const today = '2026-12-13';
  L.createTransaction(db, { request_id: 'req_bestday_1', type: 'cash_sale', amount: 500, business_date: '2026-12-10', source: 'voice' }, { today });
  L.createTransaction(db, { request_id: 'req_bestday_2', type: 'cash_sale', amount: 300, business_date: '2026-12-11', source: 'voice' }, { today });
  L.createTransaction(db, { request_id: 'req_bestday_3', type: 'cash_sale', amount: 400, business_date: '2026-12-11', source: 'voice' }, { today });
  const r = parseUtterance('Pichle hafte sabse zyada bikri kis din hui?', { ...env, today });
  assert.equal(r.query.intent, 'best_day');
  const a = answerQuery(db, r.query, today);
  assert.equal(a.data.best.business_date, '2026-12-11');
  assert.equal(a.data.best.total_sales, 70000); // ₹700 in paise
  assert.match(a.text.hinglish, /Shukravar/);
  assert.equal(parseUtterance('sabse zyada kya bika', { ...env, today }).query.intent, 'not_tracked');
  db.close();
});

import { hindiNumberWords, devanagariNumbers } from '../server/nlu/numbers.js';
import { spellNumbers } from '../server/speech.js';
test('Munshi says every number in standard Hindi, and Samajh reads it back', () => {
  for (let n = 1; n <= 999; n++) {
    const said = hindiNumberWords(n);
    const heard = findNumbers(normalize(devanagariNumbers(said) + ' रुपये').tokens)[0]?.value;
    assert.equal(heard, n, `${n} said as "${said}" was read as ${heard}`);
  }
  assert.equal(hindiNumberWords(144), 'एक सौ चवालीस'); // not "chauntalees"
  assert.equal(hindiNumberWords(34), 'चौंतीस');
  assert.equal(hindiNumberWords(250000), 'दो लाख पचास हज़ार');
  assert.equal(spellNumbers('Nakad bikri 144 रुपये. UPI 1,204.', 'hi-IN'), 'Nakad bikri एक सौ चवालीस रुपये. UPI एक हज़ार दो सौ चार.');
  assert.equal(spellNumbers('3:26 pm, 12.50, 9876543210', 'hi-IN'), '3:26 pm, 12.50, 9876543210');
  assert.equal(spellNumbers('Sales 144', 'en-IN'), 'Sales 144');
  for (const [w, v] of [['ek sau chammalees', 144], ['chamaalees', 44], ['chheyaasi', 86], ['chauntees', 34], ['chavaalees', 44]]) {
    assert.equal(findNumbers(normalize(w + ' rupaye').tokens)[0]?.value, v, w);
  }
});
