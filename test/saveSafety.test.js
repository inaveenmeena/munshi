import test from 'node:test';
import assert from 'node:assert/strict';
import { blockers, billReady, chooseType } from '../web/src/saveSafety.js';

test('direction and identity must both be resolved, with a valid payment mode', () => {
  const p = { type: 'credit_sale', amount: 500, payment_mode: 'credit', customer: {status: 'matched'},
    issues: ['type', 'customer'].map(field => ({ field, blocking: true })) };
  assert.deepEqual(blockers(p), ['type', 'customer']);
  chooseType(p, 'collection');
  assert.equal(p.payment_mode, 'cash');
  assert.deepEqual(blockers(p), ['customer']);
  p.issues = [];
  assert.deepEqual(blockers(p), []);
});

test('a flagged bill price must be checked even with a positive amount', () => {
  const bill = { lines: [{ amount: 9000, check: true }] };
  assert.equal(billReady(bill), false);
  bill.lines[0].check = false;
  assert.equal(billReady(bill), true);
});

test('switching to repayment checks the advance again only if details change', async () => {
  const { reviewAdvance } = await import('../server/advance.js');
  const p = { type: 'credit_sale', amount: 500, customer: {status: 'matched', name: 'Ramesh', balance_paise: 30000}, issues: [] };
  chooseType(p, 'collection');
  reviewAdvance(p);
  assert.match(p.issues[0].message.en, /₹200 /);
  p.confirmedAdvance = p.issues[0].key;
  reviewAdvance(p);
  assert.deepEqual(blockers(p), []);
  p.amount = 600;
  reviewAdvance(p);
  assert.deepEqual(blockers(p), ['amount']);
});

test('a prepaid balance is labelled as an advance with a positive amount', async () => {
  const { balanceText } = await import('../web/src/lib.js');
  assert.equal(balanceText(k => k, -47000), 'advance ₹470');
  assert.equal(balanceText(k => k, 3000), 'owes ₹30');
});

test('Ravi 300 → wapas → nahi 200 → cancel never releases a write', async () => {
  const { openDb } = await import('../server/db.js');
  const L = await import('../server/ledger.js');
  const { understand } = await import('../server/understand.js');
  const { applyReply, answerAmount } = await import('../web/src/saveSafety.js');
  const db = openDb(':memory:', { seed: false });
  try {
    const customer = L.createCustomer(db, { name: 'Ravi' });
    L.createTransaction(db, { request_id: 'opening-credit', type: 'credit_sale', customer_id: customer.id, amount: 500 });
    const hear = (text, pending) => understand(db, { text, context: { pending }, useLlm: false });
    const [p] = (await hear('Ravi 300')).proposals;
    assert.deepEqual(blockers(p), ['type']);
    for (const text of ['wapas', 'nahi 200']) {
      const reply = await hear(text, p);
      assert.equal(reply.kind, 'fill');
      applyReply(p, reply.fill, []);
      assert.equal(p.type, 'collection');
      assert.equal(p.customer.id, customer.id);
      assert.deepEqual(blockers(p), ['amount']);
    }
    assert.equal(p.amount, 200);
    assert.equal((await hear('cancel', p)).command, 'cancel');
    assert.equal(L.customerBalance(db, customer.id), 50000);
    const confirmed = structuredClone(p);
    assert.equal((await hear('haan', confirmed)).command, 'confirm');
    answerAmount(confirmed, confirmed.amount);
    assert.deepEqual(blockers(confirmed), []);
    const body = { request_id: 'counter-payment', type: confirmed.type, customer_id: confirmed.customer.id, amount: confirmed.amount };
    const { transaction } = L.createTransaction(db, body);
    L.createTransaction(db, body);
    assert.equal(L.customerBalance(db, customer.id), 30000);
    L.reverseTransaction(db, transaction.id, { request_id: 'undo-payment' });
    assert.equal(L.customerBalance(db, customer.id), 50000);
  } finally { db.close(); }
});

test('separate khatas and explicit payment modes cannot merge into one bill', async () => {
  const { billConflict } = await import('../web/src/saveSafety.js');
  const credit = id => ({ type: 'credit_sale', customer: { id }, payment_mode: 'credit' });
  const cash = { type: 'cash_sale', payment_mode: 'cash' };
  const usual = { ...cash, issues: [{ code: 'mode_assumed' }] };
  assert.equal(billConflict(null, [credit('a'), credit('b')]), true);
  assert.equal(billConflict({ customer: { id: 'a' }, mode: 'udhaar', modeSaid: true }, [credit('b')]), true);
  assert.equal(billConflict(null, [cash, { ...cash, payment_mode: 'upi' }]), true);
  assert.equal(billConflict(null, [usual, credit('a')]), false);
  assert.equal(billConflict(null, [credit('a'), credit('a')]), false);
});
