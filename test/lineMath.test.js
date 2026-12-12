import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readNum, startLine, change, stepQty, changeUnit, finish } from '../web/src/lineMath.js';

test('lineMath: typed numbers and simple sums read like a calculator', () => {
  assert.equal(readNum('45'), 45);
  assert.equal(readNum('₹1,250'), 1250);
  assert.equal(readNum('45*2'), 90);
  assert.equal(readNum('45 x 2'), 90);
  assert.equal(readNum('90+14'), 104);
  assert.equal(readNum('2.5'), 2.5);
  assert.equal(readNum(''), null);
  assert.equal(readNum('abc'), null);
  assert.equal(readNum('alert(1)'), null);
  assert.equal(readNum('2*'), null);
});

test('lineMath: any two of qty, rate and amount fill the third', () => {
  let s = startLine({ quantity: 2, unit: 'kg', amount: 90 });
  assert.equal(s.rate, '45');
  s = change(s, 'qty', '3');
  assert.equal(s.amount, '135'); // the rate stays, the amount moves
  assert.equal(s.auto, 'amount');
  s = change(s, 'amount', '150');
  assert.equal(s.rate, '50');
  assert.equal(s.auto, 'rate');
  s = change(s, 'rate', '40');
  assert.equal(s.amount, '120');
});

test('lineMath: the known price of a product fills an unpriced line', () => {
  const s = startLine({ quantity: 3, unit: 'packet', amount: null }, { price: 14, unit: 'packet' });
  assert.equal(s.rate, '14');
  assert.equal(s.amount, '42');
  assert.equal(s.auto, 'amount');
});

test('lineMath: −/+ steps by the unit and never drops below one step', () => {
  let s = startLine({ quantity: 1, unit: 'kg', amount: 45 });
  s = stepQty(s, 1); assert.equal(s.qty, '1.5'); assert.equal(s.amount, '67.5');
  s = stepQty(s, -1); s = stepQty(s, -1); s = stepQty(s, -1);
  assert.equal(s.qty, '0.5');
  const p = stepQty(startLine({ quantity: 1, unit: 'packet', amount: 14 }), 1);
  assert.equal(p.qty, '2'); assert.equal(p.amount, '28');
});

test('lineMath: kg to g converts quantity and rate, the amount stays', () => {
  const s = changeUnit(startLine({ quantity: 0.5, unit: 'kg', amount: 30 }), 'g');
  assert.equal(s.qty, '500');
  assert.equal(s.rate, '0.06');
  assert.equal(s.amount, '30');
});

test('lineMath: a line is done only with a positive amount and a sane quantity', () => {
  assert.equal(finish({ qty: '', unit: '', rate: '', amount: '' }), null);
  assert.deepEqual(finish({ qty: '', unit: '', rate: '', amount: '20' }), { quantity: null, unit: null, amount: 20 });
  assert.equal(finish({ qty: '0', unit: 'kg', rate: '45', amount: '90' }), null);
  assert.deepEqual(finish({ qty: '2', unit: 'kg', rate: '45', amount: '90' }), { quantity: 2, unit: 'kg', amount: 90 });
});
