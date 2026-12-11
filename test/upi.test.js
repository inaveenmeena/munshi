import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isVpa, upiUri, payPageUrl } from '../web/src/upi.js';

test('upi: a UPI ID must look like name@bank', () => {
  for (const ok of ['ramesh.store@okaxis', '9876543210@ybl', 'a_b-c@paytm']) assert.ok(isVpa(ok), ok);
  for (const bad of ['', 'ramesh', '@okaxis', 'ram esh@ybl', 'x@1bank', 'a@b', 'r@ybl?am=1', 'r@ybl&pa=evil@ybl']) assert.ok(!isVpa(bad), bad);
});

test('upi: deep link and pay page carry the ID, shop and amount, safely encoded', () => {
  const u = new URL(upiUri({ vpa: 'shop@okaxis', name: 'Sharma & Sons', amount: 1250.5, note: 'Ramesh udhaar' }));
  assert.equal(u.protocol, 'upi:');
  assert.equal(u.searchParams.get('pa'), 'shop@okaxis');
  assert.equal(u.searchParams.get('pn'), 'Sharma & Sons');
  assert.equal(u.searchParams.get('am'), '1250.50');
  assert.equal(u.searchParams.get('cu'), 'INR');
  const p = new URL(payPageUrl('https://munshi.example', { vpa: 'shop@okaxis', name: 'Sharma', amount: 300 }));
  assert.equal(p.pathname, '/pay.html');
  assert.equal(p.searchParams.get('am'), '300.00');
  assert.equal(payPageUrl('https://x', { vpa: 'nope', amount: 5 }), null, 'no link without a real UPI ID');
  assert.equal(new URL(upiUri({ vpa: 'a1@ybl', amount: 0 })).searchParams.get('am'), null, 'no amount when there is nothing owed');
  assert.equal(new URL(upiUri({ vpa: 'a1@ybl', amount: 500000 })).searchParams.get('am'), null, 'over ₹1 lakh: customer types the amount');
});

test('upi: spaces are %20 in the deep link', () => {
  assert.match(upiUri({ vpa: 'a1@ybl', name: 'Sharma Kirana' }), /pn=Sharma%20Kirana/);
});
