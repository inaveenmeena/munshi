import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import * as L from '../server/ledger.js';
import { addDays } from '../server/time.js';

const TODAY = '2026-11-30';
let n = 0;
const req = () => `req_test_${++n}_${Math.random().toString(36).slice(2)}`;

function fresh() {
  const db = openDb(':memory:', { seed: false });
  const ramesh = L.createCustomer(db, { name: 'Ramesh' });
  const mohan = L.createCustomer(db, { name: 'Mohan' });
  return { db, ramesh, mohan };
}
const add = (db, o) => L.createTransaction(db, { request_id: req(), business_date: TODAY, ...o }, { today: TODAY });

test('credit sale increases customer balance and sales, not cash', () => {
  const { db, ramesh } = fresh();
  const r = add(db, { type: 'credit_sale', amount: 500, customer_id: ramesh.id });
  assert.equal(r.customer.balance_paise, 50000);
  const s = L.summary(db, TODAY);
  assert.equal(s.total_sales, 50000);
  assert.equal(s.credit_sales, 50000);
  assert.equal(s.cash_in, 0, 'credit sale must not increase cash received');
  assert.equal(s.outstanding, 50000);
});

test('cash sale increases sales and cash received', () => {
  const { db } = fresh();
  add(db, { type: 'cash_sale', amount: 4500 });
  const s = L.summary(db, TODAY);
  assert.equal(s.cash_sales, 450000);
  assert.equal(s.cash_in, 450000);
  assert.equal(s.outstanding, 0);
});

test('partial and multiple repayments reduce balance; collections are not sales', () => {
  const { db, mohan } = fresh();
  add(db, { type: 'credit_sale', amount: 1200, customer_id: mohan.id });
  add(db, { type: 'collection', amount: 300, customer_id: mohan.id });
  const r = add(db, { type: 'collection', amount: 200, customer_id: mohan.id });
  assert.equal(r.customer.balance_paise, 70000);
  const s = L.summary(db, TODAY);
  assert.equal(s.total_sales, 120000, 'collections must not be counted as sales');
  assert.equal(s.collections, 50000);
  assert.equal(s.cash_in, 50000);
  const hist = L.customerHistory(db, mohan.id);
  assert.equal(hist.length, 3, 'original credit-sale history is preserved');
});

test('sale and stock purchase stay separate; expenses separate from sales', () => {
  const { db } = fresh();
  add(db, { type: 'cash_sale', amount: 4500 });
  add(db, { type: 'stock_purchase', amount: 800 });
  add(db, { type: 'expense', amount: 1200, category: 'electricity' });
  const s = L.summary(db, TODAY);
  assert.equal(s.total_sales, 450000);
  assert.equal(s.stock_purchases, 80000);
  assert.equal(s.expenses, 120000);
  assert.equal(s.cash_out, 200000);
  assert.equal(s.entries, 3);
});

test('expense totals by category', () => {
  const { db } = fresh();
  add(db, { type: 'expense', amount: 100, category: 'chai-nashta' });
  add(db, { type: 'expense', amount: 50, category: 'chai-nashta' });
  add(db, { type: 'expense', amount: 2500, category: 'rent' });
  add(db, { type: 'expense', amount: 10, category: 'made-up' });
  const cats = Object.fromEntries(L.expensesByCategory(db, TODAY, TODAY).map((r) => [r.category, r.amount_paise]));
  assert.deepEqual(cats, { rent: 250000, 'chai-nashta': 15000, other: 1000 });
});

test('reversal keeps an audit trail and removes the entry from totals', () => {
  const { db, ramesh } = fresh();
  const { transaction: t } = add(db, { type: 'credit_sale', amount: 500, customer_id: ramesh.id });
  const r = L.reverseTransaction(db, t.id, { request_id: req(), reason: 'misheard' });
  assert.equal(r.original.reversed_by_id, r.reversal.id);
  assert.equal(r.reversal.reverses_id, t.id);
  assert.equal(r.customer.balance_paise, 0);
  assert.equal(L.summary(db, TODAY).total_sales, 0);
  assert.equal(L.listTransactions(db).length, 2, 'nothing is deleted');
  assert.throws(() => L.reverseTransaction(db, t.id, { request_id: req() }), /already reversed/);
});

test('correction reverses original and links a new entry', () => {
  const { db, ramesh } = fresh();
  const { transaction: t } = add(db, { type: 'credit_sale', amount: 5000, customer_id: ramesh.id });
  const r = L.correctTransaction(db, t.id, { amount: 500 }, { request_id: req(), reason: 'extra zero' });
  assert.equal(r.transaction.correction_of_id, t.id);
  assert.equal(r.transaction.amount_paise, 50000);
  assert.ok(r.original.reversed_by_id);
  assert.equal(L.customerBalance(db, ramesh.id), 50000);
  assert.equal(L.listTransactions(db).length, 3, 'original + reversal + corrected entry');
});

test('duplicate submission with the same request_id creates one entry', () => {
  const { db, ramesh } = fresh();
  const body = { request_id: 'req_same_retry_123', type: 'credit_sale', amount: 500, customer_id: ramesh.id, business_date: TODAY };
  const a = L.createTransaction(db, body, { today: TODAY });
  const b = L.createTransaction(db, body, { today: TODAY });
  assert.equal(a.duplicate, false);
  assert.equal(b.duplicate, true);
  assert.equal(a.transaction.id, b.transaction.id);
  assert.equal(L.customerBalance(db, ramesh.id), 50000);
  // reversal retries are idempotent too
  const r1 = L.reverseTransaction(db, a.transaction.id, { request_id: 'req_rev_same_1' });
  const r2 = L.reverseTransaction(db, a.transaction.id, { request_id: 'req_rev_same_1' });
  assert.equal(r1.reversal.id, r2.reversal.id);
});

test('daily summary respects IST date boundaries', () => {
  const { db } = fresh();
  add(db, { type: 'cash_sale', amount: 100, business_date: addDays(TODAY, -1) });
  add(db, { type: 'cash_sale', amount: 200, business_date: TODAY });
  assert.equal(L.summary(db, TODAY).total_sales, 20000);
  assert.equal(L.summary(db, addDays(TODAY, -1)).total_sales, 10000);
  assert.equal(L.summary(db, addDays(TODAY, -1), TODAY).total_sales, 30000);
});

test('validation: no amount, no customer, future date, unknown type are rejected', () => {
  const { db } = fresh();
  assert.throws(() => add(db, { type: 'cash_sale', amount: 0 }), /more than/);
  assert.throws(() => add(db, { type: 'credit_sale', amount: 100 }), /Which customer/);
  assert.throws(() => add(db, { type: 'cash_sale', amount: 100, business_date: addDays(TODAY, 1) }), /future/);
  assert.throws(() => add(db, { type: 'profit', amount: 100 }), /Unknown/);
  assert.throws(() => L.createTransaction(db, { type: 'cash_sale', amount: 1 }), /request_id/);
  assert.equal(L.listTransactions(db).length, 0, 'nothing saved on validation failure');
});

test('new customer can be created inside a credit sale', () => {
  const { db } = fresh();
  const r = add(db, { type: 'credit_sale', amount: 250, new_customer_name: 'deepak' });
  assert.equal(r.customer.name, 'Deepak');
  assert.equal(r.customer.balance_paise, 25000);
});

test('stock: set, add via purchase, reversal removes it; low stock flag', () => {
  const { db } = fresh();
  const p = L.createProduct(db, { name: 'Cheeni', unit: 'kg', quantity: 3, low_threshold: 5 });
  assert.equal(L.lowStock(db).length, 1);
  const { transaction } = add(db, { type: 'stock_purchase', amount: 900, product_id: p.id, quantity: 20 });
  assert.equal(L.listProducts(db)[0].quantity, 23);
  assert.equal(L.lowStock(db).length, 0);
  L.reverseTransaction(db, transaction.id, { request_id: req() });
  assert.equal(L.listProducts(db)[0].quantity, 3);
  L.adjustStock(db, { request_id: 'req_stock_1', product_id: p.id, kind: 'set', quantity: 5 });
  L.adjustStock(db, { request_id: 'req_stock_1', product_id: p.id, kind: 'set', quantity: 5 });
  assert.equal(L.listProducts(db)[0].quantity, 5);
});

test('stock: a sale with an item and quantity takes it out; reversal and correction put it back', () => {
  const { db } = fresh();
  const p = L.createProduct(db, { name: 'Cheeni', unit: 'kg', quantity: 12, low_threshold: 10 });
  const r = add(db, { type: 'cash_sale', amount: 90, product_id: p.id, quantity: 2, unit: 'kg' });
  assert.equal(r.stock.quantity, 10);
  add(db, { type: 'credit_sale', amount: 45, product_id: p.id, quantity: 500, unit: 'g', customer_id: L.createCustomer(db, { name: 'Gita' }).id });
  assert.equal(L.listProducts(db).find((x) => x.id === p.id).quantity, 9.5, '500 g of a kg item is 0.5 kg');
  const odd = add(db, { type: 'cash_sale', amount: 20, product_id: p.id, quantity: 2, unit: 'packet' });
  assert.equal(odd.stock, undefined, 'units that do not convert leave stock alone');
  L.reverseTransaction(db, r.transaction.id, { request_id: req() });
  assert.equal(L.listProducts(db).find((x) => x.id === p.id).quantity, 11.5);
  const s = add(db, { type: 'cash_sale', amount: 90, product_id: p.id, quantity: 2, unit: 'kg' });
  L.correctTransaction(db, s.transaction.id, { quantity: 3 }, { request_id: req() });
  assert.equal(L.listProducts(db).find((x) => x.id === p.id).quantity, 8.5);
});

test('stock: a sale never pushes stock below zero, and its reversal puts back only what it took', () => {
  const { db } = fresh();
  const p = L.createProduct(db, { name: 'Namak', unit: 'packet', quantity: 1 });
  const r = add(db, { type: 'cash_sale', amount: 60, product_id: p.id, quantity: 3, unit: 'packet' });
  assert.equal(r.stock.quantity, 0);
  L.reverseTransaction(db, r.transaction.id, { request_id: req() });
  assert.equal(L.listProducts(db).find((x) => x.id === p.id).quantity, 1);
});

test('bill: several lines add up to the total, each line takes its own stock, and gets a bill number', () => {
  const { db, ramesh } = fresh();
  const cheeni = L.createProduct(db, { name: 'Cheeni', unit: 'kg', quantity: 12 });
  const chai = L.createProduct(db, { name: 'Chai Patti', unit: 'packet', quantity: 5 });
  const first = add(db, { type: 'cash_sale', amount: 50 });
  const r = add(db, {
    type: 'credit_sale', customer_id: ramesh.id, due_date: addDays(TODAY, 7), device: 'Counter phone', language: 'hinglish', confidence: 'sure',
    items: [{ product_id: cheeni.id, quantity: 2, unit: 'kg', amount: 90 }, { product_id: chai.id, quantity: 1, rate: 60 }],
  });
  const t = r.transaction;
  assert.equal(t.amount_paise, 15000, 'no total said: the lines add up to it');
  assert.equal(t.bill_no, first.transaction.bill_no + 1);
  assert.equal(t.items.length, 2);
  assert.deepEqual(t.items.map((i) => [i.name, i.quantity, i.rate, i.amount]), [['Cheeni', 2, 45, 90], ['Chai Patti', 1, 60, 60]]);
  assert.equal(t.due_date, addDays(TODAY, 7));
  assert.equal(t.device, 'Counter phone');
  assert.equal(t.confidence, 'sure');
  assert.equal(r.stocks.length, 2);
  assert.equal(L.listProducts(db).find((p) => p.id === cheeni.id).quantity, 10);
  assert.equal(L.listProducts(db).find((p) => p.id === chai.id).quantity, 4);
  assert.equal(r.customer.balance_paise, 15000);
  L.reverseTransaction(db, t.id, { request_id: req() });
  assert.equal(L.listProducts(db).find((p) => p.id === cheeni.id).quantity, 12);
  assert.equal(L.listProducts(db).find((p) => p.id === chai.id).quantity, 5);
});

test('bill: lines that disagree with the total are refused; bad pay-by dates are refused', () => {
  const { db, ramesh } = fresh();
  assert.throws(() => add(db, { type: 'cash_sale', amount: 100, items: [{ name: 'Doodh', amount: 60 }, { name: 'Bread', amount: 30 }] }), { code: 'items_mismatch' });
  assert.throws(() => add(db, { type: 'cash_sale', items: [{ name: 'Doodh', quantity: 2 }, { name: 'Bread' }] }), { code: 'invalid_amount' });
  assert.throws(() => add(db, { type: 'credit_sale', amount: 100, customer_id: ramesh.id, due_date: addDays(TODAY, -1) }), { code: 'invalid_due_date' });
  const cash = add(db, { type: 'cash_sale', amount: 100, due_date: addDays(TODAY, 3) });
  assert.equal(cash.transaction.due_date, null, 'only udhaar has a pay-by date');
});

test('rate: worked out from amount and quantity; a rate and a quantity give the amount', () => {
  const { db } = fresh();
  const p = L.createProduct(db, { name: 'Atta', unit: 'kg', quantity: 50 });
  const a = add(db, { type: 'cash_sale', amount: 180, product_id: p.id, quantity: 4 });
  assert.equal(a.transaction.rate_paise, 4500);
  assert.equal(a.transaction.items[0].name, 'Atta');
  const b = add(db, { type: 'cash_sale', items: [{ product_id: p.id, quantity: 3, rate: 42 }] });
  assert.equal(b.transaction.amount_paise, 12600);
  assert.equal(b.transaction.product_id, p.id, 'a one-line bill keeps the item on the entry too');
});

test('correction keeps the bill number and lines; a new total drops the old prices', () => {
  const { db } = fresh();
  const p = L.createProduct(db, { name: 'Dal', unit: 'kg', quantity: 20 });
  const s = add(db, { type: 'stock_purchase', supplier: 'Agarwal Traders', items: [{ product_id: p.id, quantity: 10, rate: 110 }, { name: 'Besan', quantity: 5, amount: 400 }] });
  assert.equal(s.transaction.amount_paise, 150000);
  assert.equal(s.transaction.supplier, 'Agarwal Traders');
  assert.equal(L.listProducts(db)[0].quantity, 30);
  const c = L.correctTransaction(db, s.transaction.id, { amount: 1450 }, { request_id: req() });
  assert.equal(c.transaction.bill_no, s.transaction.bill_no);
  assert.equal(c.transaction.amount_paise, 145000);
  assert.equal(c.transaction.items.length, 2);
  assert.equal(c.transaction.items[0].amount, null);
  assert.equal(c.transaction.supplier, 'Agarwal Traders');
  assert.equal(L.listProducts(db)[0].quantity, 30, 'stock taken back and added again');
});
