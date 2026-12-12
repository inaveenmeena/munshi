import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import * as L from '../server/ledger.js';
import { clearBook, fillDemo, hasDemo } from '../server/demoData.js';

test('demo data fills a consistent shop with its edge cases, and clearing empties the book', () => {
  const db = openDb(':memory:', { seed: false });
  const r = fillDemo(db);
  assert.ok(hasDemo(db));
  assert.ok(r.entries > 500 && r.sales > 300, `entries ${r.entries}, sales ${r.sales}`);
  const people = L.listCustomers(db);
  assert.ok(people.some((c) => c.balance_paise < 0), 'someone paid ahead');
  assert.ok(people.some((c) => c.balance_paise === 0), 'someone is settled');
  assert.ok(people.some((c) => c.balance_paise >= 1000000), 'one big udhaar');
  assert.ok(people.some((c) => /[ऀ-ॿ]/.test(c.name)), 'a name in Devanagari');
  assert.ok(people.some((c) => !c.phone), 'someone with no phone');
  const items = L.listProducts(db);
  assert.ok(items.every((p) => p.quantity >= 0), 'stock never goes negative');
  assert.ok(items.some((p) => p.quantity <= p.low_threshold), 'something to order');
  assert.equal(fillDemo(openDb(':memory:', { seed: false })).entries, r.entries, 'same seed, same shop');

  clearBook(db);
  assert.equal(hasDemo(db), false);
  for (const t of ['transactions', 'customers', 'products', 'suppliers', 'supplier_entries']) {
    assert.equal(db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n, 0, t);
  }
});
