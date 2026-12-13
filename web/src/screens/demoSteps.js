import { inrR } from '../lib.js';

export const demoSteps = [
  { title: 'Cash bill', phrase: 'Do kilo cheeni nabbe rupaye cash', type: 'cash_sale', product: 'Cheeni', quantity: 2, amount: 90, mode: 'cash' },
  { title: 'Udhaar', phrase: 'Ramesh ko paanch sau udhaar diya', type: 'credit_sale', customer: 'Ramesh Sharma', amount: 500 },
  { title: 'Pehle poochhein', phrase: 'Ramesh paanch sau', issue: 'type_assumed', customer: 'Ramesh Sharma', amount: 500 },
  { title: 'Paise wapas', phrase: 'Ramesh ne do sau wapas diye', type: 'collection', customer: 'Ramesh Sharma', amount: 200 },
  { title: 'Maal', phrase: 'Maggi ke bees packet aaye', type: 'stock_add', product: 'Maggi', quantity: 20 },
  { title: 'Kharcha', phrase: 'Bijli ka bill baarah sau', type: 'expense', amount: 1200, category: 'electricity' },
  { title: 'Aaj ki bikri', phrase: 'Aaj kitni bikri hui?', intent: 'sales' },
  { title: 'Khata', phrase: 'Sabse zyada udhaar kiska hai?', intent: 'top_debtor' },
];

export function demoResult(step, result) {
  if (step.intent) {
    const a = result.answer;
    if (result.kind !== 'query' || a?.intent !== step.intent || (step.intent === 'sales' && a.period?.key !== 'today')) return null;
    return a.text?.hinglish || a.text?.en;
  }
  if (result.kind !== 'proposals' || result.proposals.length !== 1) return null;
  const p = result.proposals[0];
  if (['amount', 'quantity', 'category', 'type'].some(k => step[k] != null && step[k] !== p[k])) return null;
  if (step.mode && p.payment_mode !== step.mode) return null;
  if (step.product && p.product?.name?.split(' ')[0] !== step.product) return null;
  if (step.customer && p.customer?.name !== step.customer) return null;
  const question = p.issues?.find(i => i.blocking);
  if (step.issue || question) {
    if (question?.code !== (step.issue || 'collection_exceeds')) return null;
    return question.message?.hinglish;
  }
  return [step.title, p.customer?.name, p.product?.name, p.quantity && step.product && (p.quantity + ' ' + p.unit), p.amount && inrR(p.amount)].filter(Boolean).join(' · ');
}
