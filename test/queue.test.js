// The phone's offline queue: an entry saved while the queue is being sent must not be lost.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) };

const { enqueue, queued, flushQueue } = await import('../web/src/lib.js');

test('entries queued during a flush survive it', async () => {
  enqueue({ path: '/api/transactions', body: { request_id: 'req_q_first' } });
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    // While the first entry is on its way, the shopkeeper saves another one offline.
    enqueue({ path: '/api/transactions', body: { request_id: 'req_q_second' } });
    return { ok: true, json: async () => ({ transaction: { id: 'txn_1' } }) };
  };
  try {
    const r = await flushQueue();
    assert.equal(r.saved.length, 1);
    assert.deepEqual(queued().map((q) => q.body.request_id), ['req_q_second']);
    assert.equal(r.pending, 1);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('storage failure cannot be mistaken for a queued save', () => {
  const write = localStorage.setItem;
  localStorage.setItem = () => { throw Error('quota'); };
  try { assert.equal(enqueue({ body: { request_id: 'quota-test' } }), false); }
  finally { localStorage.setItem = write; }
});

test('503 retries automatically, rejected entries wait for manual retry with the same ID', async () => {
  mem.clear();
  const body = { request_id: 'retry-test' };
  enqueue({ path: '/api/transactions', body });
  const original = globalThis.fetch;
  const calls = [];
  let status = 503;
  globalThis.fetch = async (_, options) => {
    calls.push(JSON.parse(options.body).request_id);
    return { ok: status === 200, status, json: async () => ({}) };
  };
  try {
    assert.equal((await flushQueue()).pending, 1);
    status = 400;
    assert.equal((await flushQueue()).failed.length, 1);
    assert.equal(queued()[0].rejected, true);
    status = 200;
    await flushQueue();
    assert.equal(calls.length, 2);
    assert.equal((await flushQueue({ retry: true })).pending, 0);
    assert.deepEqual(calls, Array(3).fill(body.request_id));
  } finally { globalThis.fetch = original; }
});

test('a changed advance waits for explicit retry and preserves the request ID on cancellation and confirmation', async () => {
  const original = globalThis.fetch;
  const advance = { key: 'fresh-balance' };
  const body = { type: 'collection', amount: 300, request_id: 'offline-advance-1' };
  enqueue({ path: '/api/transactions', body });
  globalThis.fetch = async (_, options) => {
    const sent = JSON.parse(options.body);
    assert.equal(sent.request_id, body.request_id);
    return sent.confirmedAdvance === advance.key ? Response.json({}) : Response.json({ error: { advance } }, { status: 409 });
  };
  try {
    await flushQueue({ confirmAdvance: () => assert.fail('automatic retry asked') });
    assert.equal(queued()[0].rejected, true);
    await flushQueue({ retry: true, confirmAdvance: () => false });
    assert.deepEqual(queued()[0].body, body);
    await flushQueue({ retry: true, confirmAdvance: prompt => prompt.key === advance.key });
    assert.equal(queued().length, 0);
  } finally { globalThis.fetch = original; }
});
