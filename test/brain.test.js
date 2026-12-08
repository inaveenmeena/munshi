// The checker that sits between Claude Haiku and the ledger. Pure functions,
// so these run without an API key.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, seedSample } from '../server/db.js';
import * as L from '../server/ledger.js';
import { checkEntry, heardAmounts, answerGrounded, cleanTexts } from '../server/brain.js';

const TODAY = '2026-11-30';
const db = openDb(':memory:', { seed: false });
seedSample(db, TODAY);
const customers = L.listCustomers(db);
const products = L.listProducts(db);
const id = (name) => customers.find((c) => c.name === name).id;
const base = { customer_id: null, new_customer_name: null, product_id: null, quantity: null, unit: null, expense_category: null, payment_mode: 'cash', date: TODAY };
const check = (e, text, rulesTypes = null) => checkEntry({ ...base, ...e }, { text, today: TODAY, customers, products, rulesTypes });
const blocking = (p) => p.issues.filter((i) => i.blocking).map((i) => i.code);

test('amount must be heard: an invented amount is removed and the slip asks', () => {
  const p = check({ type: 'credit_sale', amount_rupees: 800, customer_id: id('Ramesh'), payment_mode: 'credit' }, 'Ramesh ne paanch sau ka udhaar liya');
  assert.equal(p.amount, null);
  assert.deepEqual(blocking(p), ['amount_missing']);
});

test('heard amount passes, in words or digits or Devanagari', () => {
  for (const text of ['Ramesh ne paanch sau ka udhaar liya', 'Ramesh ne ₹500 udhaar liya', 'रमेश ने पांच सौ उधार लिया']) {
    const p = check({ type: 'credit_sale', amount_rupees: 500, customer_id: id('Ramesh'), payment_mode: 'credit' }, text);
    assert.equal(p.amount, 500, text);
    assert.equal(p.customer.status, 'matched');
    assert.deepEqual(blocking(p), []);
  }
});

test('partial payment: the derived balance (500 - 200) is allowed and labelled', () => {
  const p = check({ type: 'credit_sale', amount_rupees: 300, customer_id: id('Ramesh'), payment_mode: 'credit' }, 'Ramesh ne 500 ka samaan liya, 200 diye baaki udhaar');
  assert.equal(p.amount, 300);
  assert.ok(p.issues.some((i) => i.code === 'derived' && !i.blocking));
});

test('"hisaab clear" with no number: only the real balance is accepted', () => {
  const gopal = customers.find((c) => c.name === 'Gopal');
  const ok = check({ type: 'collection', amount_rupees: gopal.balance_paise / 100, customer_id: gopal.id }, 'Gopal ne pura hisaab clear kar diya');
  assert.equal(ok.amount, gopal.balance_paise / 100);
  const bad = check({ type: 'collection', amount_rupees: 999, customer_id: gopal.id }, 'Gopal ne pura hisaab clear kar diya');
  assert.equal(bad.amount, null);
});

test('unknown customer id is never trusted; a spoken new name opens a new khata', () => {
  const fake = check({ type: 'credit_sale', amount_rupees: 250, customer_id: 'cus_made_up', payment_mode: 'credit' }, 'Deepak ne 250 udhaar liya');
  assert.equal(fake.customer.status, 'missing');
  const spoken = check({ type: 'credit_sale', amount_rupees: 250, new_customer_name: 'Deepak', payment_mode: 'credit' }, 'Deepak ne 250 udhaar liya');
  assert.equal(spoken.customer.status, 'new');
  const unspoken = check({ type: 'credit_sale', amount_rupees: 250, new_customer_name: 'Rahul', payment_mode: 'credit' }, 'Deepak ne 250 udhaar liya');
  assert.equal(unspoken.customer.status, 'missing');
});

test('rules and AI disagreeing on direction is flagged on the slip', () => {
  const p = check({ type: 'credit_sale', amount_rupees: 250, customer_id: id('Imran Khan'), payment_mode: 'credit' }, 'Imran ka udhaar 250 kam kar do', ['collection']);
  assert.ok(p.issues.some((i) => i.code === 'ai_rules_disagree'));
});

test('future dates and junk dates fall back to today', () => {
  assert.equal(check({ type: 'cash_sale', amount_rupees: 100, date: '2026-12-25' }, '100 ki sale').business_date, TODAY);
  assert.equal(check({ type: 'cash_sale', amount_rupees: 100, date: 'kal' }, '100 ki sale').business_date, TODAY);
});

test('answers: every rupee figure must come from data the model was given', () => {
  const seen = new Set([120000, 85000, 3355000]);
  assert.equal(answerGrounded({ hinglish: 'Mohan par ₹1,200 baaki hai', hi: 'x', en: 'x' }, seen), true);
  assert.equal(answerGrounded({ hinglish: 'Mohan par ₹1,250 baaki hai', hi: 'x', en: 'x' }, seen), false);
  assert.equal(answerGrounded({ hinglish: 'Mohan ka ₹350 zyada hai', hi: 'x', en: 'x' }, seen), true, 'differences of known figures are fine');
});

test('heardAmounts finds digits, words and sums/differences', () => {
  const h = heardAmounts('500 ka samaan, do sau diye');
  assert.ok(h.heard.has(50000) && h.heard.has(20000));
  assert.ok(h.derived.has(30000) && h.derived.has(70000));
});

test('leaked tool markup in answer text is split back into the right languages', () => {
  const t = cleanTexts({
    hi: 'Mohan ke baad Suresh Patel par ₹750 baaki hai.</hi>\n<parameter name="hinglish">Mohan ji ke baad Suresh Patel ₹750.</hinglish>\n<parameter name="en">After Mohan, Suresh Patel owes ₹750.</en>',
    hinglish: '', en: '',
  });
  assert.equal(t.hi, 'Mohan ke baad Suresh Patel par ₹750 baaki hai.');
  assert.equal(t.hinglish, 'Mohan ji ke baad Suresh Patel ₹750.');
  assert.equal(t.en, 'After Mohan, Suresh Patel owes ₹750.');
  assert.ok(!/[<>]/.test(Object.values(t).join('')));
});

test('bill lines from the model: prices must be heard; the total is their sum', () => {
  const cheeni = products.find((p) => p.name.startsWith('Cheeni')).id;
  const chai = products.find((p) => p.name.startsWith('Chai')).id;
  const text = 'Ramesh ne 2 kilo cheeni 90 ka, ek packet chai patti 60 ka aur 1 sabun 35 ka liya, udhaar';
  const p = check({ type: 'credit_sale', amount_rupees: null, customer_id: id('Ramesh'), payment_mode: 'credit', items: [
    { product_id: cheeni, name: 'cheeni', quantity: 2, unit: 'kg', rate_rupees: null, amount_rupees: 90 },
    { product_id: chai, name: 'chai patti', quantity: 1, unit: 'packet', rate_rupees: null, amount_rupees: 60 },
    { product_id: null, name: 'sabun', quantity: 1, unit: 'piece', rate_rupees: null, amount_rupees: 35 },
  ] }, text);
  assert.equal(p.amount, 185);
  assert.deepEqual(blocking(p), []);
  assert.equal(p.items[0].rate, 45);
  const bad = check({ type: 'cash_sale', amount_rupees: null, items: [{ product_id: null, name: 'atta', quantity: 2, unit: 'kg', rate_rupees: null, amount_rupees: 999 }, { product_id: null, name: 'dal', quantity: 1, unit: 'kg', rate_rupees: null, amount_rupees: 120 }] }, 'atta 2 kilo 80 aur dal 1 kilo 120 becha');
  assert.equal(bad.amount, null, 'an unheard line price never becomes a total');
  assert.deepEqual(blocking(bad), ['amount_missing']);
});

test('pay-by date and supplier from the model are checked', () => {
  const a = check({ type: 'credit_sale', amount_rupees: 500, customer_id: id('Ramesh'), payment_mode: 'credit', due_date: '2026-12-07' }, 'Ramesh ne 500 udhaar liya agle hafte dega');
  assert.equal(a.due_date, '2026-12-07');
  const b = check({ type: 'credit_sale', amount_rupees: 500, customer_id: id('Ramesh'), payment_mode: 'credit', due_date: '2026-11-01' }, 'Ramesh ne 500 udhaar liya');
  assert.equal(b.due_date, undefined, 'a past pay-by date is dropped');
  const c = check({ type: 'stock_purchase', amount_rupees: 900, supplier_name: 'agarwal traders' }, 'Agarwal traders se 900 ka maal aaya');
  assert.equal(c.supplier, 'Agarwal Traders');
  const d = check({ type: 'stock_purchase', amount_rupees: 900, supplier_name: 'Bansal Agency' }, 'Agarwal traders se 900 ka maal aaya');
  assert.equal(d.supplier, undefined, 'a supplier that was not said is dropped');
});
