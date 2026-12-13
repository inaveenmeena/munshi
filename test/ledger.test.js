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

test('₹1 with no count ("1 sabun" misheard) does not teach a price; a counted sale does', () => {
  const { db } = fresh();
  const sabun = L.createProduct(db, { name: 'Sabun', unit: 'piece', quantity: 20 });
  add(db, { type: 'cash_sale', payment_mode: 'cash', amount: 1, items: [{ product_id: sabun.id, amount: 1 }] });
  add(db, { type: 'cash_sale', payment_mode: 'cash', amount: 1, product_id: sabun.id });
  assert.equal(L.listProducts(db).find((p) => p.id === sabun.id).price, null, '"1 sabun" saved as ₹1 must not set the price');
  add(db, { type: 'cash_sale', payment_mode: 'cash', amount: 90, items: [{ product_id: sabun.id, quantity: 3, amount: 90 }] });
  assert.equal(L.listProducts(db).find((p) => p.id === sabun.id).price, 30);
});

test('stock nobody counted is marked, and a count clears it', () => {
  const { db } = fresh();
  const n = L.createProduct(db, { name: 'Jeera', unit: 'kg' });
  const p = L.createProduct(db, { name: 'Cheeni', unit: 'kg', quantity: 1 });
  const un = () => new Set(L.listProducts(db).filter((x) => x.uncounted).map((x) => x.name));
  assert.deepEqual(un(), new Set(['Jeera']), 'a new item at zero is not counted; a stocked one is');
  add(db, { type: 'cash_sale', amount: 90, product_id: p.id, quantity: 2 });
  assert.ok(un().has('Cheeni'), 'sold more than the shelf had: the zero is a guess');
  L.adjustStock(db, { product_id: p.id, kind: 'set', quantity: 10 });
  assert.ok(!un().has('Cheeni'), 'a count makes it right again');
});

test('WhatsApp numbers: suppliers and customers keep a clean 91 number, bad ones are refused', () => {
  const { db } = fresh();
  assert.equal(L.cleanPhone('098765 43210'), '919876543210');
  assert.equal(L.cleanPhone('+91 98765-43210'), '919876543210');
  assert.throws(() => L.cleanPhone('12345'), /10-digit/);
  const s = L.saveSupplier(db, { name: 'sharma traders', phone: '9876543210' });
  assert.equal(s.name, 'Sharma Traders');
  L.saveSupplier(db, { name: 'Sharma Traders', phone: '9123456789' });
  assert.equal(L.listSuppliers(db).length, 1, 'same name updates the number');
  assert.equal(L.listSuppliers(db)[0].phone, '919123456789');
  const c = L.createCustomer(db, { name: 'Raghav' });
  assert.equal(L.setCustomerPhone(db, c.id, '9988776655').phone, '919988776655');
  assert.throws(() => L.createCustomer(db, { name: 'Mahesh', phone: 'abc' }), /10-digit/);
});

test('supplier ledger: bills raise what is owed, payments lower it and count as stock spending', () => {
  const { db } = fresh();
  const s = L.saveSupplier(db, { name: 'Sharma Traders', phone: '9876543210' });
  L.addSupplierEntry(db, s.id, { request_id: 'rq-order-1', kind: 'order', text: '• Atta: 10 kg' });
  L.addSupplierEntry(db, s.id, { request_id: 'rq-bill-01', kind: 'bill', amount: 3000 });
  const paid = L.addSupplierEntry(db, s.id, { request_id: 'rq-paid-01', kind: 'paid', amount: 1200 });
  L.addSupplierEntry(db, s.id, { request_id: 'rq-paid-01', kind: 'paid', amount: 1200 }); // retry: no double payment
  const today = L.listSuppliers(db)[0];
  assert.equal(today.owed_paise, 180000);
  assert.ok(today.last_order);
  const day = paid.entry.business_date;
  assert.equal(L.summary(db, day).stock_purchases, 120000, 'payment is cash out');
  // cash bought on the spot under the same name shows in history but does not change what is owed
  L.createTransaction(db, { request_id: 'rq-cash-buy', type: 'stock_purchase', amount: 500, supplier: 'sharma traders' });
  const full = L.getSupplier(db, s.id);
  assert.deepEqual(full.history.map((h) => h.kind).sort(), ['bill', 'bought', 'order', 'paid']);
  assert.equal(full.owed_paise, 180000);
  // taking the payment back reverses its cash row too
  L.removeSupplierEntry(db, s.id, paid.entry.id, { request_id: 'rq-undo-pay' });
  assert.equal(L.getSupplier(db, s.id).owed_paise, 300000);
  assert.equal(L.summary(db, day).stock_purchases, 50000);
  assert.throws(() => L.addSupplierEntry(db, s.id, { request_id: 'rq-bad-0001', kind: 'bill', amount: 0 }), /more than/);
  assert.throws(() => L.addSupplierEntry(db, s.id, { request_id: 'rq-bad-0002', kind: 'order', text: '' }), /empty/);
  assert.throws(() => L.deleteSupplier(db, s.id), /Settle/, 'cannot remove while money is owed');
  L.addSupplierEntry(db, s.id, { request_id: 'rq-settle-01', kind: 'paid', amount: 3000, payment_mode: 'cash' });
  L.deleteSupplier(db, s.id);
  assert.equal(L.listSuppliers(db).length, 0);
});

test('a settled customer can be removed; their entries stay, they leave the khata', () => {
  const { db } = fresh();
  const c = L.createCustomer(db, { name: 'Sohan' });
  L.createTransaction(db, { request_id: 'rq-sohan-udh', type: 'credit_sale', amount: 100, customer_id: c.id });
  assert.throws(() => L.removeCustomer(db, c.id), /Settle/);
  L.createTransaction(db, { request_id: 'rq-sohan-col', type: 'collection', amount: 100, customer_id: c.id, payment_mode: 'cash' });
  L.removeCustomer(db, c.id);
  assert.ok(!L.listCustomers(db).some((x) => x.id === c.id));
  assert.equal(db.prepare('SELECT COUNT(*) n FROM transactions WHERE customer_id=?').get(c.id).n, 2);
});

test('editing: a renamed customer keeps the old name as an alias; a renamed supplier keeps its purchases', () => {
  const { db } = fresh();
  const c = L.createCustomer(db, { name: 'Raghav' });
  const e = L.updateCustomer(db, c.id, { name: 'raghav kumar', note: 'kirana ke saamne', phone: '9876543210' });
  assert.equal(e.name, 'Raghav Kumar');
  assert.deepEqual(e.aliases, ['Raghav']);
  assert.equal(e.phone, '919876543210');
  assert.equal(L.updateCustomer(db, c.id, { phone: null }).phone, null, 'number can be cleared');
  assert.throws(() => L.updateCustomer(db, c.id, { name: 'R' }), /2–60/);
  const s = L.saveSupplier(db, { name: 'Sharma', phone: '9876543210' });
  L.saveSupplier(db, { name: 'Gupta', phone: '9876543211' });
  L.createTransaction(db, { request_id: 'rq-buy-sharma', type: 'stock_purchase', amount: 400, supplier: 'Sharma' });
  const r = L.updateSupplier(db, s.id, { name: 'Sharma Traders', phone: '9123456789' });
  assert.equal(r.name, 'Sharma Traders');
  assert.equal(r.phone, '919123456789');
  assert.equal(r.history.filter((h) => h.kind === 'bought').length, 1, 'purchase follows the new name');
  assert.throws(() => L.updateSupplier(db, s.id, { name: 'gupta' }), /already/);
});

test('a removed customer takes no new entries, and a failed supplier payment leaves no cash row', () => {
  const db = openDb(':memory:', { seed: false });
  const c = L.createCustomer(db, { name: 'Gone Guy' });
  L.removeCustomer(db, c.id);
  assert.throws(() => L.createTransaction(db, { request_id: 'rq-gone-0001', type: 'credit_sale', amount: 100, customer_id: c.id }), /not found/);
  const s = L.saveSupplier(db, { name: 'Tx Test', phone: '9000000011' });
  const before = db.prepare('SELECT COUNT(*) AS n FROM transactions').get().n;
  db.exec('CREATE TRIGGER boom BEFORE INSERT ON supplier_entries BEGIN SELECT RAISE(ABORT, \'boom\'); END');
  assert.throws(() => L.addSupplierEntry(db, s.id, { request_id: 'rq-txfail-01', kind: 'paid', amount: 500, payment_mode: 'cash' }), /boom/);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM transactions').get().n, before);
});

test('money to collect ignores advances, and the udhaar clock restarts on a payment', () => {
  const db = openDb(':memory:', { seed: false });
  const a = L.createCustomer(db, { name: 'Asha' }).id;
  const b = L.createCustomer(db, { name: 'Bina' }).id;
  const today = '2026-12-12';
  const add = (id, date, input) => L.createTransaction(db, { request_id: `txn-own-${id}`, business_date: date, ...input }, { today });
  add(1, '2026-12-01', { type: 'credit_sale', amount: 500, customer_id: a });
  add(2, '2026-12-05', { type: 'credit_sale', amount: 200, customer_id: a });
  add(3, '2026-12-02', { type: 'credit_sale', amount: 100, customer_id: b });
  add(4, '2026-12-03', { type: 'collection', amount: 300, customer_id: b, payment_mode: 'cash', confirmedAdvance: JSON.stringify([b, 30000, 10000]) });
  assert.equal(L.totalOutstanding(db), 70000); // Bina's ₹200 advance does not lower Asha's ₹700
  const list = L.listCustomers(db);
  assert.equal(list.find((c) => c.id === a).owed_since, '2026-12-01'); // never paid: since the first udhaar
  assert.equal(list.find((c) => c.id === b).owed_since, null);
  add(5, '2026-12-08', { type: 'collection', amount: 100, customer_id: a, payment_mode: 'upi' });
  assert.equal(L.listCustomers(db).find((c) => c.id === a).owed_since, '2026-12-01'); // a part payment clears the oldest udhaar first
  add(6, '2026-12-09', { type: 'collection', amount: 450, customer_id: a, payment_mode: 'cash' });
  assert.equal(L.listCustomers(db).find((c) => c.id === a).owed_since, '2026-12-05'); // 1 Dec paid off: the 5 Dec udhaar is now oldest
  add(7, '2026-12-10', { type: 'credit_sale', amount: 150, customer_id: b });
  assert.equal(L.listCustomers(db).find((c) => c.id === b).owed_since, null); // the advance covers it
});

test('fix-12: one khata per name, amount types, skipped stock, day close, supplier without phone', () => {
  const db = openDb(':memory:', { seed: false });
  const today = '2026-12-12';
  const r1 = L.createTransaction(db, { request_id: 'fix12-aaaa-1', type: 'credit_sale', amount: 100, new_customer_name: 'Ramesh Kumar' }, { today });
  const r2 = L.createTransaction(db, { request_id: 'fix12-aaaa-2', type: 'credit_sale', amount: 50, new_customer_name: 'ramesh  kumar' }, { today });
  assert.equal(r1.transaction.customer_id, r2.transaction.customer_id);
  assert.equal(L.getCustomer(db, r1.transaction.customer_id).balance_paise, 15000);
  assert.throws(() => L.createCustomer(db, { name: 'RAMESH KUMAR' }), /already on the khata/);
  assert.throws(() => L.createTransaction(db, { request_id: 'fix12-aaaa-3', type: 'cash_sale', amount: [5] }, { today }), /more than/);
  assert.equal(L.createTransaction(db, { request_id: 'fix12-aaaa-4', type: 'cash_sale', amount: '5' }, { today }).transaction.amount_paise, 500);
  const p = L.createProduct(db, { name: 'Cheeni', unit: 'kg', quantity: 5 });
  const s = L.createTransaction(db, { request_id: 'fix12-aaaa-5', type: 'cash_sale', amount: 50, product_id: p.id, quantity: 2, unit: 'packet' }, { today });
  assert.equal(s.stock_skipped[0].name, 'Cheeni');
  assert.equal(L.listTransactions(db, { limit: -5 }).length, 1);
  L.saveDayClose(db, { business_date: '2026-12-11', expected_paise: 412100, counted_paise: 410000, opening_paise: 200000 }, today);
  L.saveDayClose(db, { business_date: '2026-12-11', expected_paise: 412100, counted_paise: 412100 }, today);
  assert.deepEqual(L.listDayCloses(db).map((c) => [c.business_date, c.counted_paise]), [['2026-12-11', 412100]]);
  assert.throws(() => L.saveDayClose(db, { business_date: '2026-12-13', expected_paise: 1, counted_paise: 1 }, today), /Date/);
  assert.equal(L.saveSupplier(db, { name: 'Amul Dairy' }).phone, '');
});

test('a name the shopkeeper corrected on a voice slip is learned as an alias', async () => {
  const { findCustomer, normalize } = await import('../server/nlu/parse.js');
  const db = openDb(':memory:', { seed: false });
  const raju = L.createCustomer(db, { name: 'Raju' });
  add(db, { type: 'credit_sale', amount: 100, customer_id: raju.id, heard_name: 'Bajju', source: 'voice' });
  add(db, { type: 'credit_sale', amount: 100, customer_id: raju.id, heard_name: 'bajju', source: 'voice' });
  const c = L.listCustomers(db).find((x) => x.id === raju.id);
  assert.deepEqual(c.aliases, ['Bajju']); // once, case ignored
  assert.equal(findCustomer(normalize('bajju ne 50 diye').tokens, L.listCustomers(db)).name, 'Raju');
});

test('check customer outliers using active history for this account only', async () => {
  const { unusualAmount } = await import('../server/understand.js');
  const { db, ramesh, mohan } = fresh();
  const check = (amount) => unusualAmount(db, { type: 'credit_sale', amount, customer: { status: 'matched', id: ramesh.id } });
  for (let i = 0; i < 6; i++) add(db, { type: 'credit_sale', amount: 900, customer_id: mohan.id });
  assert.equal(check(9000), null);
  for (let i = 0; i < 5; i++) add(db, { type: 'credit_sale', amount: 900, customer_id: ramesh.id });
  assert.equal(check(900), null);
  assert.equal(check(9000)?.blocking, true);
  assert.equal(check(90)?.blocking, true);
});

test('a repayment above the balance asks once with exact extra paise', async () => {
  const { enrich } = await import('../server/understand.js');
  const { db, ramesh } = fresh();
  add(db, { type: 'credit_sale', amount: 300.50, customer_id: ramesh.id });
  const check = amount => enrich(db, { type: 'collection', customer: { status: 'matched', id: ramesh.id }, amount });
  assert.equal(check(300.50).issues.length, 0);
  const issues = check(500).issues;
  assert.equal(issues.length, 1);
  assert.equal(issues[0].blocking, true);
  assert.match(issues[0].message.en, /₹199.5/);
});

test('advance requires the current balance, survives retry and rolls back an unconfirmed correction', () => {
  const { db, ramesh } = fresh();
  const post = (id, amount, confirmedAdvance) => L.createTransaction(db, {
    type: 'collection', customer_id: ramesh.id, amount, request_id: 'repayment-' + id, confirmedAdvance,
  });
  add(db, { type: 'credit_sale', customer_id: ramesh.id, amount: 500 });
  const first = post(1, 300);
  const stale = JSON.stringify([ramesh.id, 30000, 50000]);
  let key;
  assert.throws(() => post(2, 300, stale), e => {
    key = e.advance.key;
    return e.code === 'collection_exceeds' && e.advance.message.hinglish.includes('₹100 advance');
  });
  assert.equal(L.customerBalance(db, ramesh.id), 20000);
  assert.throws(() => L.correctTransaction(db, first.transaction.id, { amount: 600 }, { request_id: 'edit-payment' }), /advance/);
  assert.equal(L.customerBalance(db, ramesh.id), 20000);
  assert.equal(post(2, 300, key).customer.balance_paise, -10000);
  assert.equal(post(2, 300).duplicate, true);
  assert.equal(L.customerBalance(db, ramesh.id), -10000);
  db.close();
});

test('sales answers split physical cash from UPI, including reversals and collections', async () => {
  const { answerQuery } = await import('../server/answers.js');
  const { db, ramesh } = fresh();
  const answer = intent => answerQuery(db, { intent }, TODAY).text.hinglish;
  const upi = add(db, { type: 'cash_sale', amount: 887, payment_mode: 'upi' });
  assert.match(answer('sales'), /cash ₹0, UPI ₹887/);
  add(db, { type: 'cash_sale', amount: 696, payment_mode: 'cash' });
  add(db, { type: 'credit_sale', amount: 399, customer_id: ramesh.id });
  add(db, { type: 'collection', amount: 200, payment_mode: 'upi', customer_id: ramesh.id });
  add(db, { type: 'collection', amount: 10, payment_mode: 'cash', customer_id: ramesh.id });
  for (const intent of ['sales', 'daily_summary']) assert.match(answer(intent), /₹1,982.*cash ₹696, UPI ₹887, udhaar ₹399/);
  assert.match(answer('cash_in'), /cash aaya ₹706/);
  L.reverseTransaction(db, upi.transaction.id, { request_id: req() });
  assert.match(answer('sales'), /cash ₹696, UPI ₹0/);
  db.close();
});
