// If Claude is unreachable, MUNSHI must answer with the rules engine, not fail.
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.MUNSHI_SKIP_DOTENV = '1';
process.env.ANTHROPIC_API_KEY = 'sk-ant-test-not-a-real-key';
process.env.ANTHROPIC_BASE_URL = 'http://127.0.0.1:9'; // nothing listens here

const { openDb } = await import('../server/db.js');
const { understand } = await import('../server/understand.js');

test('known balances and sales use SQL without waiting for AI', async () => {
  const db = openDb(':memory:');
  const r = await understand(db, { text: 'Ramesh ka kitna baaki hai?' });
  assert.equal(r.engine, 'rules');
  assert.equal(r.kind, 'query');
  assert.equal(r.query.intent, 'customer_balance');
  assert.equal(r.llm_error, undefined);
  const sales = await understand(db, { text: 'Aaj kitni bikri hui?' });
  assert.equal(sales.answer.intent, 'sales');
  assert.equal(sales.llm_error, undefined);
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

test('negated payments and instructions stay read-only even with AI and an open bill', async () => {
  const db = openDb(':memory:');
  try {
    for (const text of ['Mohan ne 150 nahi diye', 'मोहन ने डेढ़ सौ अभी तक नहीं दिए', 'Kavita ne 350 udhaar nahi liya', 'Ramesh ka 500 mat likho', 'Maggi mat hatao', '500 wapas nahi aaye']) {
      const r = await understand(db, { text, context: { billLines: [{ id: 'a', name: 'Maggi' }] } });
      assert.equal(r.kind, 'clarify', text);
      assert.equal(r.edits, undefined);
      assert.equal(r.llm_error, undefined);
    }
  } finally { db.close(); }
});
