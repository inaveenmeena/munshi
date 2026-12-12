import { test } from 'node:test';
import assert from 'node:assert/strict';
import { billEdit } from '../server/nlu/billEdit.js';

const products = [
  { id: 'p1', name: 'Cheeni (Sugar)', aliases: ['cheeni', 'chini', 'चीनी'] },
  { id: 'p2', name: 'Maggi', aliases: ['maggi', 'मैगी'] },
  { id: 'p3', name: 'Namak (Salt)', aliases: ['namak', 'नमक'] },
];
const lines = [{ id: 'a', name: 'Cheeni', product_id: 'p1' }, { id: 'b', name: 'Maggi', product_id: 'p2' }, { id: 'c', name: 'Namak', product_id: 'p3' }];
const ed = (t) => billEdit(t, lines, products);

test('billEdit: removing a line by voice, in Hinglish and Hindi', () => {
  for (const t of ['Maggi hatao', 'मैगी हटाओ', 'Maggi nahi chahiye']) assert.deepEqual(ed(t).edits, [{ id: 'b', op: 'remove' }], t);
  assert.deepEqual(ed('cheeni nikal do').edits, [{ id: 'a', op: 'remove' }]);
});

test('billEdit: count, rate and price changes', () => {
  assert.deepEqual(ed('cheeni teen kilo kar do').edits, [{ id: 'a', op: 'set', quantity: 3, unit: 'kg' }]);
  assert.deepEqual(ed('Maggi 2 kar do').edits, [{ id: 'b', op: 'set', quantity: 2 }]);
  assert.deepEqual(ed('मैगी दो कर दो').edits, [{ id: 'b', op: 'set', quantity: 2 }]);
  assert.deepEqual(ed('cheeni 50 rupaye kilo').edits, [{ id: 'a', op: 'set', rate: 50 }]);
  assert.deepEqual(ed('चीनी का भाव 45').edits, [{ id: 'a', op: 'set', rate: 45 }]);
  assert.deepEqual(ed('namak 20').edits, [{ id: 'c', op: 'set', amount: 20 }]);
  assert.deepEqual(ed('cheeni 3 kilo nahi 2 kilo').edits, [{ id: 'a', op: 'set', quantity: 2, unit: 'kg' }]);
});

test('billEdit: "more" and new items are not edits; mixed sentences split', () => {
  assert.equal(ed('ek aur Maggi'), null);
  assert.equal(ed('2 packet parle g'), null);
  assert.equal(ed('UPI se'), null);
  assert.equal(billEdit('Maggi hatao', [], products), null);
  const r = ed('Maggi hatao aur ek packet parle g');
  assert.deepEqual(r.edits, [{ id: 'b', op: 'remove' }]);
  assert.equal(r.rest, 'ek packet parle g');
});
