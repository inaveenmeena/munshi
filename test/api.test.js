// End-to-end over HTTP: speak (text) -> understand -> confirm -> ask.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'munshi-'));
process.env.MUNSHI_DB_PATH = path.join(dir, 'test.db');
process.env.MUNSHI_SKIP_DOTENV = '1'; // simulate a clean checkout with no .env
process.env.MUNSHI_RATE_LIMIT_PER_MIN = '20';
delete process.env.SARVAM_API_KEY;
delete process.env.ANTHROPIC_API_KEY;

const { server } = await import('../server/index.js');
let base;
before(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const call = async (p, body) => {
  const res = await fetch(base + p, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
  return { status: res.status, body: await res.json() };
};

test('app starts with no API keys and says so', async () => {
  const { body } = await call('/api/config');
  assert.equal(body.speech.sarvam, false);
  assert.match(body.speech.sarvam_message, /not set/);
  assert.equal(body.llm.configured, false);
  const tts = await call('/api/tts', { text: 'namaste' });
  assert.equal(tts.status, 503);
  assert.equal(tts.body.error.code, 'key_not_set');
  const home = await fetch(base + '/');
  assert.equal(home.status, 200);
  assert.match(await home.text(), /Munshi/);
});

test('voice text -> proposal -> confirm -> balance and answer from ledger', async () => {
  const count = async () => (await call('/api/transactions?limit=20000')).body.length;
  const n0 = await count(); // a fresh book opens on the demo shop
  const u = await call('/api/understand', { text: 'Ramesh ne ₹500 ka samaan udhaar liya' });
  const p = u.body.proposals[0];
  assert.equal(p.type, 'credit_sale');
  const before = (await call('/api/customers')).body.find((c) => c.id === p.customer.id).balance_paise;

  // nothing saved until confirm
  assert.equal(await count(), n0);

  const body = { request_id: 'req_api_retry_0001', type: p.type, amount: p.amount, customer_id: p.customer.id, source: 'voice' };
  const first = await call('/api/transactions', body);
  const retry = await call('/api/transactions', body);
  assert.equal(first.status, 201);
  assert.equal(retry.status, 200);
  assert.equal(retry.body.duplicate, true);
  assert.equal(first.body.customer.balance_paise, before + 50000);

  const ask = await call('/api/understand', { text: 'Ramesh ke khate mein kitna baaki hai?' });
  assert.equal(ask.body.kind, 'query');
  assert.match(ask.body.answer.text.en, new RegExp(`₹${((before + 50000) / 100).toLocaleString('en-IN')}`));
});

test('validation errors return 400 and save nothing', async () => {
  const r = await call('/api/transactions', { request_id: 'req_api_bad_00001', type: 'credit_sale', amount: 100 });
  assert.equal(r.status, 400);
  assert.equal(r.body.error.code, 'customer_required');
});

test('static files cannot escape public/ via an encoded sibling-folder path', async () => {
  const res = await fetch(base + '/..%2Fpublic-x%2Fsecret.txt');
  assert.equal(res.status, 403);
});

test('a price is learned from one sale: "do Maggi" is then ₹28 with no question', async () => {
  const maggi = (await call('/api/products')).body.find((p) => p.name === 'Maggi');
  const made = await call('/api/transactions', { request_id: 'req_price_learn_01', type: 'cash_sale', amount: 14, product_id: maggi.id, payment_mode: 'cash', source: 'voice' });
  assert.equal(made.status, 201);
  assert.equal((await call('/api/products')).body.find((p) => p.name === 'Maggi').price, 14);
  const { body } = await call('/api/understand', { text: 'do Maggi' });
  assert.equal(body.kind, 'proposals', JSON.stringify(body));
  assert.equal(body.proposals[0].amount, 28);
  assert.deepEqual(body.proposals[0].issues.filter((i) => i.blocking), []);
});

test('paid routes are rate-limited per visitor', async () => {
  const codes = [];
  for (let i = 0; i < 25; i++) codes.push((await call('/api/tts', { text: 'namaste' })).status);
  assert.ok(codes.includes(429), 'some requests must be refused with 429');
  assert.equal((await call('/api/config')).status, 200, 'free routes are not limited');
});

test('a malformed URL gets 400 and the server keeps running', async () => {
  const res = await fetch(base + '/%E0%A4%A');
  assert.equal(res.status, 400);
  assert.equal((await call('/api/health')).status, 200);
});

test('a spoofed X-Forwarded-For does not reset the per-visitor limit', async () => {
  // MUNSHI_TRUSTED_PROXIES is 0 here, so the header must be ignored.
  const res = await fetch(base + '/api/tts', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.9' }, body: JSON.stringify({ text: 'namaste' }) });
  assert.equal(res.status, 429);
});

test('writes from another website are refused', async () => {
  const plain = await fetch(base + '/api/transactions', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ request_id: 'req_csrf_plain_01', type: 'cash_sale', amount: 10 }) });
  assert.equal(plain.status, 403);
  const foreign = await fetch(base + '/api/demo', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://evil.example' }, body: '{"on":false}' });
  assert.equal(foreign.status, 403);
  const own = await fetch(base + '/api/transactions', { method: 'POST', headers: { 'content-type': 'application/json', origin: base }, body: JSON.stringify({ request_id: 'req_csrf_own_0001', type: 'cash_sale', amount: 10 }) });
  assert.equal(own.status, 201);
});

// Live speech stream (server/stream.js). Both refusals happen before any call to Sarvam.
const streamReply = (headers) => new Promise(async (resolve, reject) => {
  const { default: WebSocket } = await import('ws');
  const ws = new WebSocket(base.replace('http', 'ws') + '/api/stt/stream?lang=hi-IN', { headers });
  ws.on('message', (d) => resolve(JSON.parse(d.toString())));
  ws.on('error', reject);
});

test('live speech stream says it is off when there is no Sarvam key', async () => {
  const m = await streamReply({ origin: base });
  assert.equal(m.type, 'error');
  assert.match(m.message, /off/);
});

test('live speech stream refuses another website', async () => {
  process.env.SARVAM_API_KEY = 'dummy-not-a-key'; // only so the origin check is reached
  try {
    const m = await streamReply({ origin: 'https://evil.example' });
    assert.equal(m.type, 'error');
    assert.match(m.message, /Munshi app/);
  } finally {
    delete process.env.SARVAM_API_KEY;
  }
});

test('a noise loop in live speech is kept once, real repeats are not touched', async () => {
  const { collapseRepeats } = await import('../server/stream.js');
  assert.equal(collapseRepeats('मैं सो दैट इज अ ग्रेट इमेज दैट इज अ ग्रेट इमेज दैट इज अ ग्रेट इमेज दैट इज'), 'मैं सो दैट इज अ ग्रेट इमेज दैट इज');
  assert.equal(collapseRepeats('do do kilo cheeni'), 'do do kilo cheeni');
  assert.equal(collapseRepeats('haan haan haan 500 cash'), 'haan 500 cash');
});

test('overpayment conflicts expose the current advance and accept one idempotent confirmation', async () => {
  const { body: customer } = await call('/api/customers', { name: 'Advance Test Customer' });
  const entry = { type: 'collection', customer_id: customer.id, amount: 300, request_id: 'test-overpayment' };
  const conflict = await call('/api/transactions', entry);
  assert.equal(conflict.status, 409);
  assert.equal(conflict.body.error.code, 'collection_exceeds');
  const approved = { ...entry, confirmedAdvance: conflict.body.error.advance.key };
  assert.equal((await call('/api/transactions', approved)).status, 201);
  assert.equal((await call('/api/transactions', entry)).body.duplicate, true);
});

test('live demo writes reach its own sample shop, never the book', async () => {
  const tour = async (p, body, id = 'tourtest0001') => {
    const res = await fetch(base + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-munshi-tour': id }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: await res.json() };
  };
  const count = async () => (await call('/api/transactions?limit=20000')).body.length;
  const n0 = await count();
  const ramesh = (await tour('/api/customers')).body.find((c) => c.name === 'Ramesh Sharma');
  const saved = await tour('/api/transactions', { request_id: 'req_tour_0001', type: 'credit_sale', amount: 150, customer_id: ramesh.id, source: 'voice' });
  assert.equal(saved.status, 201);
  assert.equal(saved.body.customer.balance_paise, ramesh.balance_paise + 15000);
  assert.equal(await count(), n0); // the book is untouched
  const again = (await tour('/api/customers')).body.find((c) => c.id === ramesh.id);
  assert.equal(again.balance_paise, ramesh.balance_paise + 15000); // the same tour keeps its entries
  const other = (await tour('/api/customers', null, 'tourtest0002')).body.find((c) => c.name === 'Ramesh Sharma');
  assert.equal(other.balance_paise, ramesh.balance_paise); // another tour starts clean
  assert.equal((await tour('/api/demo', { on: false })).status, 400); // cannot clear anything
  assert.equal((await tour('/api/customers', null, 'BAD id')).status, 400);
});
