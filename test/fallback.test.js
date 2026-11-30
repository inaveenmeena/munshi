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
  const r = await understand(db, { text: 'Ramesh ne 500 ka samaan udhaar liya' });
  assert.equal(r.engine, 'rules');
  assert.equal(r.kind, 'proposals');
  assert.equal(r.proposals[0].type, 'credit_sale');
  assert.equal(r.proposals[0].amount, 500);
  assert.match(r.llm_error, /AI unavailable/);
});
