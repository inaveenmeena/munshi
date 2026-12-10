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
