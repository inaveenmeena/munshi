// If Claude is unreachable, MUNSHI must answer with the rules engine, not fail.
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.MUNSHI_SKIP_DOTENV = '1';
process.env.ANTHROPIC_API_KEY = 'sk-ant-test-not-a-real-key';
process.env.ANTHROPIC_BASE_URL = 'http://127.0.0.1:9'; // nothing listens here

const { openDb } = await import('../server/db.js');
const { understand } = await import('../server/understand.js');

test('AI unreachable: rules answer, with the error noted', async () => {
  const db = openDb(':memory:');
  const r = await understand(db, { text: 'Ramesh ka kitna baaki hai?' }); // questions always go to the AI first
  assert.equal(r.engine, 'rules');
  assert.equal(r.kind, 'query');
  assert.equal(r.query.intent, 'customer_balance');
  assert.match(r.llm_error, /AI unavailable/);
});

test('a plain entry the rules are certain of skips the AI call', async () => {
  const db = openDb(':memory:');
  const r = await understand(db, { text: 'Ramesh ne 500 ka samaan udhaar liya' });
  assert.equal(r.engine, 'rules');
  assert.equal(r.llm_error, undefined); // the AI was never called
  assert.equal(r.proposals[0].type, 'credit_sale');
  assert.equal(r.proposals[0].amount, 500);
});

test('an unclear entry still goes to the AI (falls back to rules when unreachable)', async () => {
  const db = openDb(':memory:');
  const r = await understand(db, { text: 'Suresh ne 400 ka udhaar liya' }); // two Sureshes
  assert.match(r.llm_error, /AI unavailable/);
  assert.ok(r.proposals[0].issues.some((i) => i.code === 'customer_ambiguous'));
});
