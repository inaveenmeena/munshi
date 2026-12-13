// Frozen pre-fix cohort. Re-evaluate the same recordings even when the parser improves.
import { readFileSync } from 'node:fs';
import { buildEnv, compare, predicted } from './score.js';
import { openDb } from '../../server/db.js';
import { createTransaction, adjustStock } from '../../server/ledger.js';
import { understand } from '../../server/understand.js';
import { billLine, blockers, isStock } from '../../web/src/saveSafety.js';

const cohort = {
  'ab-old-hi': ['041', '089'], 'ab-shop-codemix': ['089'],
  'ab-shop-hi': ['041', '089'], 'ab-shop-unknown': ['041', '089'],
  'dev-ishita': ['028', '091'], vipul_hi_social: ['006', '009', '042', '053', '093'],
};
const samples = [];
for (const [voice, ids] of Object.entries(cohort)) {
  const path = 'data/synth/roundtrip/' + voice + '/test.jsonl';
  const rows = readFileSync(path, 'utf8').trim().split('\n').map(line => JSON.parse(line));
  for (const id of ids) {
    const row = rows.find(r => r.id === 'fresh-' + id);
    if (!row) throw Error('Missing replay ' + voice + '/' + id);
    samples.push({ ...row, voice });
  }
}

for (const history of [false, true]) {
  const db = openDb(':memory:', { seed: false });
  const { customers, products, today } = buildEnv(db)();
  let seq = 0;
  const write = input => createTransaction(db, { request_id: 'replay-' + ++seq, ...input }, { today });
  if (history) {
    const maggi = products.find(p => p.name === 'Maggi');
    write({ type: 'cash_sale', product_id: maggi.id, quantity: 1, unit: maggi.unit, amount: 14 });
    for (let i = 0; i < 5; i++) {
      write({ type: 'credit_sale', customer_id: customers.find(c => c.name === 'Dinesh').id, amount: 850 + 25 * i });
      write({ type: 'expense', category: 'phone-internet', amount: 300 });
    }
  }
  const totals = { unsafe: 0, blocked: 0, review: 0, correct: 0 };
  for (const { text, context, label, id, voice } of samples) {
    const r = await understand(db, { text, context: context || {}, today, useLlm: false });
    const ps = r.proposals || [];
    const bill = !context?.stock && ps.length && ps.every(billLine);
    const ready = ps.filter(p => !blockers(p).length);
    const exact = compare(label, predicted(r)).exact;
    const outcome = !ready.length ? 'blocked' : exact ? 'correct' : bill ? 'review' : 'unsafe';
    totals[outcome]++;
    const changes = [];
    db.exec('BEGIN');
    try {
      if (!bill) for (const p of ready) {
        if (isStock(p)) {
          const { product } = adjustStock(db, { request_id: 'replay-' + ++seq, product_id: p.product.id,
            kind: p.type === 'stock_set' ? 'set' : 'add', quantity: p.quantity });
          changes.push(product.name + '=' + product.quantity);
        } else {
          const { transaction } = write({ ...p, customer_id: p.customer?.id, product_id: p.product?.id });
          changes.push(p.type + ' ₹' + transaction.amount_paise / 100);
        }
      }
    } finally { db.exec('ROLLBACK'); }
    if (process.argv.includes('--details')) console.log(voice, id, outcome, changes.join(', ') || 'no immediate write');
  }
  db.close();
  console.log(history ? 'With history' : 'Cold start', totals);
  if (totals.unsafe) process.exitCode = 1;
}
