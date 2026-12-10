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
  const u = await call('/api/understand', { text: 'Ramesh ne ₹500 ka samaan udhaar liya' });
  const p = u.body.proposals[0];
  assert.equal(p.type, 'credit_sale');
  const before = (await call('/api/customers')).body.find((c) => c.id === p.customer.id).balance_paise;

  // nothing saved until confirm
  const tx0 = (await call('/api/transactions')).body.filter((t) => !t.is_sample).length;
  assert.equal(tx0, 0);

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
  const foreign = await fetch(base + '/api/demo/reset', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://evil.example' }, body: '{}' });
  assert.equal(foreign.status, 403);
  const own = await fetch(base + '/api/transactions', { method: 'POST', headers: { 'content-type': 'application/json', origin: base }, body: JSON.stringify({ request_id: 'req_csrf_own_0001', type: 'cash_sale', amount: 10 }) });
  assert.equal(own.status, 201);
});
