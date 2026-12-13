import { reviewAdvance } from '../../server/advance.js';
import { inrR } from './lib.js';

const MONEY = new Set(['cash_sale', 'credit_sale', 'collection', 'expense', 'stock_purchase']);

export const isStock = (p) => p.type === 'stock_set' || p.type === 'stock_add';

export function blockers(p) {
  const b = [];
  if (p.type === 'reverse') return b;
  if (!p.type) b.push('type');
  if (MONEY.has(p.type) && (!(p.amount > 0) || (p.issues || []).some((i) => i.blocking && i.field === 'amount'))) b.push('amount'); // missing, or an unusual amount to confirm
  if ((p.type === 'credit_sale' || p.type === 'collection') && !['matched', 'new'].includes(p.customer?.status)) b.push('customer');
  if ((p.issues || []).some((i) => i.blocking && i.field === 'mode')) b.push('mode');
  if ((p.type === 'stock_set' || p.type === 'stock_add') && (p.quantity == null || !(p.quantity >= 0))) b.push('quantity');
  if ((p.type === 'stock_set' || p.type === 'stock_add') && !p.product) b.push('product');
  for (const issue of p.issues || []) {
    if (issue.blocking && !b.includes(issue.field)) b.push(issue.field);
  }
  return b;
}
export function chooseType(p, type) {
  p.type = type;
  p.issues = (p.issues || []).filter(i => !['type', 'mode'].includes(i.field));
  p.payment_mode = type === 'credit_sale' ? 'credit' : p.payment_mode === 'upi' ? 'upi' : 'cash';
  if (type === 'credit_sale' || type === 'collection') {
    if (!p.customer || p.customer.status === 'none') p.customer = { status: 'missing' };
  } else {
    p.customer = { status: 'none' };
    p.issues = p.issues.filter(i => i.field !== 'customer');
  }
}

export const billReady = (b) => !!b?.lines.length && b.lines.every(l => l.amount > 0 && !l.check)
  && (b.mode !== 'udhaar' || ['matched', 'new'].includes(b.customer?.status));

const PRICE_ASK = new Set(['amount_missing', 'item_price_missing', 'bill_total_missing', 'amount_unusual', 'amount_ambiguous']);
/** A sale the bill can take: goods or an amount, nothing to ask but a price. */
export function billLine(p) {
  const explicitUdhaar = p.type === 'credit_sale' && ['matched', 'new'].includes(p.customer?.status) && !(p.issues || []).some((i) => i.code === 'type_assumed');
  if (p.type !== 'cash_sale' && !explicitUdhaar) return false;
  if ((p.issues || []).some((i) => i.blocking && !PRICE_ASK.has(i.code) && i.field !== 'mode')) return false;
  return p.amount != null || !!p.items?.length || !!p.product;
}

const r2 = (n) => Math.round(n * 100) / 100;
const lineName = (l) => String(l.name || l.product?.name || '').split(' (')[0];

/**
 * Price one line of a bill. When every line has a price the total is their sum; when one line
 * is left the slip asks for that line; with more left it still asks for the bill total.
 */
export function priceLine(p, n, x) {
  p.items = p.items.map((l, k) => (k === n ? { ...l, amount: x, rate: l.quantity ? r2(x / l.quantity) : null } : l));
  const open = p.items.map((l, k) => (l.amount == null && l.amount_paise == null ? k : -1)).filter((k) => k >= 0);
  if (open.length === 0) { p.amount = r2(p.items.reduce((a, l) => a + (l.amount ?? l.amount_paise / 100), 0)); dropIssues(p, 'amount'); return; }
  if (open.length === 1 && p.amount == null) {
    const l = p.items[open[0]];
    const w = `${lineName(l)}${l.quantity != null ? ` (${+Number(l.quantity).toFixed(2)}${l.unit ? ' ' + l.unit : ''})` : ''}`;
    dropIssues(p, 'amount');
    p.issues.push({ field: 'amount', code: 'item_price_missing', blocking: true, line: open[0], message: { hi: `${w} के कितने रुपये?`, hinglish: `${w} ke kitne rupaye?`, en: `How much for ${w}?` } });
  }
}

/** The answer to the slip's amount question: one line's price if it asked for a line, else the total. */
export function answerAmount(p, x) {
  const advance = p.issues?.find(i => i.code === 'collection_exceeds');
  if (advance && x === p.amount) p.confirmedAdvance = advance.key;
  const ask = (p.issues || []).find((i) => i.blocking && i.field === 'amount' && i.line != null);
  if (ask && p.items?.[ask.line]) priceLine(p, ask.line, x);
  else { p.amount = x; dropIssues(p, 'amount'); }
}

export function dropIssues(p, field) {
  p.issues = (p.issues || []).filter((i) => !(i.field === field && (i.blocking || i.code === 'customer_fuzzy' || i.code === 'collection_exceeds')));
}

// Spoken direction changes need a readback. The owner can still correct or cancel.
export function applyReply(p, f, customers) {
  const review = f.type || f.mode || (f.amount != null && p.amount != null && p.amount !== f.amount);
  if (f.amount != null) answerAmount(p, f.amount);
  if (f.customer) {
    const c = customers.find(x => x.id === f.customer.id);
    p.customer = f.customer.new_name ? { status: 'new', name: f.customer.new_name }
      : { status: 'matched', id: f.customer.id, name: f.customer.name, balance_paise: c?.balance_paise, note: c?.note };
    dropIssues(p, 'customer');
  }
  if (f.type) chooseType(p, f.type);
  if (f.mode) {
    p.payment_mode = f.mode;
    dropIssues(p, 'mode');
    p.issues = p.issues.filter(i => i.code !== 'reply_review');
  }
  reviewAdvance(p);
  if (!review || blockers(p).length || !p.amount) return;
  const name = p.customer?.name || '';
  const amount = inrR(p.amount);
  const mode = p.payment_mode === 'upi' ? 'UPI' : 'cash';
  const action = p.type === 'credit_sale' ? 'udhaar' : p.type === 'collection' ? mode + ' wapas' : mode;
  p.issues.push({ field: 'amount', code: 'reply_review', blocking: true, options: [p.amount], message: {
    hi: name + ' ' + amount + (p.type === 'credit_sale' ? ' उधार' : ' ' + mode + (p.type === 'collection' ? ' वापस' : '')) + ' लिखें?',
    hinglish: name + ' ' + amount + ' ' + action + ' likhein?',
    en: 'Save ' + amount + ' for ' + name + ' as ' + (p.type === 'credit_sale' ? 'credit' : mode + (p.type === 'collection' ? ' repayment' : '')) + '?',
  } });
}

// One bill has exactly one account and payment mode. Defaults are not explicit choices.
export function billConflict(bill, proposals) {
  const modes = new Set();
  const accounts = new Set();
  if (bill?.modeSaid) modes.add(bill.mode === 'udhaar' ? 'credit' : bill.mode);
  if (bill?.mode === 'udhaar' && bill.customer?.id) accounts.add(bill.customer.id);
  for (const p of proposals) {
    if (p.type === 'credit_sale') accounts.add(p.customer?.id);
    if (p.payment_mode && !p.issues?.some(i => ['mode_assumed', 'mode_unclear'].includes(i.code))) modes.add(p.payment_mode);
  }
  return accounts.size > 1 || modes.size > 1;
}
