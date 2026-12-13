import { dateLabel } from '../time.js';
import { RE } from './patterns.js';
import { findDate } from './dates.js';
import { classifyNumbers } from './clauses.js';
import { resolvePerson } from './entities.js';
import { parseClause } from './transaction.js';
import { issue } from './issues.js';

function amountsInOrder(tokens) {
  const { money, qty, loose } = classifyNumbers(tokens);
  const qStarts = new Set(qty.map((q) => q.start));
  return [...money, ...loose.filter((l) => !qStarts.has(l.start))].sort((a, b) => a.start - b.start);
}

// Patterns that span commas/clauses: partial payment and "pay later".
export function parseWhole(tokens, env, today, ctx) {
  const text = tokens.join(' ');
  const amounts = amountsInOrder(tokens);
  const person = resolvePerson(tokens, text, env, ctx);
  const hasPerson = ['matched', 'ambiguous', 'new'].includes(person.status);
  if (!hasPerson) return null;

  // "500 ka samaan liya, 200 diye, baaki udhaar" -> cash 200 + credit 300
  const balanceOnCredit = /\bbaki\b[\w\s]{0,10}?\b(udhar|khate|likh\w*)\b|\bbaki ke\b[\w\s]{0,10}?\b(bad|dega|degi)\b/.test(text)
    || (RE.payLater.test(text) && RE.giveVerb.test(text));
  if (balanceOnCredit && amounts.length === 2 && RE.takeVerb.test(text) && amounts[1].value < amounts[0].value) {
    const total = amounts[0].value, paid = amounts[1].value;
    const common = { customer: person, product: null, quantity: null, unit: null, category: null, business_date: findDate(text, today).date, text };
    common.date_label = dateLabel(common.business_date, today);
    const note = issue('amount', 'split_partial', false, { total, paid });
    const custIssues = personIssues(person);
    return [
      { ...common, type: 'cash_sale', amount: paid, payment_mode: 'cash', issues: [note, ...custIssues] },
      { ...common, type: 'credit_sale', amount: Math.round((total - paid) * 100) / 100, payment_mode: 'credit', issues: [note, ...custIssues] },
    ];
  }

  // "...le gayi, 260 ka, paise kal dengi" -> one credit sale for the whole sentence
  if (RE.payLater.test(text) && !RE.collectStrong.test(text) && amounts.length >= 1) {
    const distinct = [...new Set(amounts.map((a) => a.value))];
    const p = parseClause(tokens, env, today, ctx, { forceType: 'credit_sale' });
    if (distinct.length > 1) {
      p.amount = null;
      p.issues = p.issues.filter((i) => i.field !== 'amount');
      p.issues.push(issue('amount', 'amount_ambiguous', true, { options: distinct }));
    }
    return [p];
  }
  return null;
}

function personIssues(customer) {
  const out = [];
  if (customer.status === 'missing') out.push(issue('customer', 'customer_missing', true));
  if (customer.status === 'ambiguous') out.push(issue('customer', 'customer_ambiguous', true));
  if (customer.status === 'new') out.push(issue('customer', 'customer_new', true));
  if (customer.status === 'matched' && customer.fuzzy) out.push(issue('customer', 'customer_fuzzy', true));
  return out;
}
