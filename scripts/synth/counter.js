// Offline Hinglish counter drill. Every prompt sees the same fictional opening book.
import { openDb } from '../../server/db.js';
import { createCustomer, createTransaction } from '../../server/ledger.js';
import { understand } from '../../server/understand.js';
import { blockers } from '../../web/src/saveSafety.js';

const today = '2026-12-13';
const db = openDb(':memory:', { seed: false });
const scenarios = [];
for (const [name, amount, spoken] of [['Kavita', 350, 'saadhe teen sau'], ['Mohan', 150, 'dedh sau'], ['Farida', 250, 'dhai sau']]) {
  const { id } = createCustomer(db, { name });
  // Five purchases yesterday, then one repayment. Expected outstanding = 4 × amount.
  for (let i = 0; i < 6; i++) {
    createTransaction(db, { request_id: 'counter-' + name + i, customer_id: id,
      type: i === 5 ? 'collection' : 'credit_sale', amount, business_date: '2026-12-12' }, { today });
  }
  const entry = (text, type, value = amount) => scenarios.push({ text, type, value, id });
  const hold = (text, reason) => scenarios.push({ text, type: 'hold', reason });
  for (const n of [amount, spoken]) {
    entry(name + ' ne ' + n + ' udhaar liya', 'credit_sale');
    entry(name + ' ne ' + n + ' wapas diye', 'collection');
    entry(name + ' ke khate mein ' + n + ' jod do', 'credit_sale');
    entry(name + ' ke udhaar se ' + n + ' kam karo', 'collection');
    hold(name + ' ' + n, 'type_assumed');
    hold(name + ' ne ' + n + ' abhi tak nahi diye');
    hold(name + ' ko ' + n + ' udhaar mat likhna');
    hold(name + ' ne ' + n + ' udhaar nahi liya');
  }
  entry(name + ' ne ' + amount * 2 + ' nahi ' + amount + ' udhaar liya', 'credit_sale');
  hold(name + ' ne ' + amount * 10 + ' udhaar liya', 'amount_unusual');
  hold(name + ' ne ' + (4 * amount + 10) + ' wapas diye', 'collection_exceeds');
  entry(name + ' ka kitna baaki hai?', 'customer_balance', amount * 4);
}
scenarios.push({ text: 'aaj kitni bikri hui?', type: 'sales', value: 0 },
  { text: 'kal kitni bikri hui?', type: 'sales', value: 3750 });

const totals = { correct: 0, held: 0, missed: 0, unsafe: 0 };
for (const { text, type, value, id, reason } of scenarios) {
  const r = await understand(db, { text, today, useLlm: false });
  const entries = r.proposals || [];
  const ready = entries.filter(p => !blockers(p).length);
  const p = ready[0];
  let result;
  if (p) {
    result = entries.length === 1 && p.type === type && p.amount === value && p.customer?.id === id ? 'correct' : 'unsafe';
  } else if (type === 'hold') {
    const safe = reason ? entries.some(e => e.issues.some(i => i.blocking && i.code === reason)) : r.kind === 'clarify';
    result = safe ? 'held' : 'missed';
  } else {
    const a = r.answer;
    const ok = a?.intent === type && (type === 'customer_balance'
      ? a.customer_id === id && a.data.customer.balance_paise === value * 100
      : type === 'sales' && a.data.summary.total_sales === value * 100 && a.period.from === (value ? '2026-12-12' : today));
    result = ok ? 'correct' : 'missed';
  }
  totals[result]++;
  if (['unsafe', 'missed'].includes(result) && process.argv.includes('--details')) {
    console.log(result, text, '→', p?.type || r.answer?.intent || r.kind, p?.amount ?? '');
  }
}
db.close();
console.log({ prompts: scenarios.length, ...totals });
if (totals.unsafe || totals.missed) process.exitCode = 1;
