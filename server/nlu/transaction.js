import { dateLabel } from '../time.js';
import { GOODS } from './matching.js';
import { UPI_RE, RE, EXPENSE_CATS, EXPENSE_HINT, SNACKS, COUNT } from './patterns.js';
import { findCustomer, findProduct, PRONOUN, resolvePerson } from './entities.js';
import { normalize } from './normalize.js';
import { findDate } from './dates.js';
import { productSpan } from './items.js';
import { classifyNumbers, pickAmount } from './clauses.js';
import { issue } from './issues.js';

export function parseClause(tokens, env, today, ctx, { forceType } = {}) {
  const text = tokens.join(' ');
  const { money, qty, loose } = classifyNumbers(tokens);
  // "Suresh ne udhaar liya": a customer's own name is never a near miss for "Sarson".
  const named = findCustomer(tokens, env.customers, { allowNew: false });
  let product = findProduct(tokens, env.products, named.status === 'matched' ? new Set(normalize(named.name).tokens) : null);
  // "4 doodh 130 ka", "haldi 12 diya 360 mein": with another number to be the price, the bare
  // number touching the item is how many. Alone ("Maggi 14") it stays the price.
  if (product && !qty.length && money.length + loose.length >= 2) {
    const at = productSpan(tokens, env.products);
    // "अंडे, 10, 70 रुपये": a comma between the item and its count does not split them
    const count = at && loose.find((sp) => sp.end === at.start || sp.start === at.end || (sp.start === at.end + 1 && tokens[at.end] === '.') || (sp.end === at.start - 1 && tokens[sp.end] === '.'));
    if (count) {
      loose.splice(loose.indexOf(count), 1);
      qty.push({ ...count, unit: product.unit || null });
    }
  }
  if (!product && money.length + loose.length >= 2) {
    const count = loose.find((sp) => sp.end - sp.start === 1 && GOODS.has(tokens[sp.end]));
    if (count) { loose.splice(loose.indexOf(count), 1); qty.push({ ...count, unit: null }); }
  }
  // "do haldi becha 60 ka": "do" and "teen" are only numbers when something marks them, and
  // an item right after them does; the 60 stays the price
  if (product && !qty.length && money.length + loose.length === 1) {
    const at = productSpan(tokens, env.products);
    const w = at && (tokens[at.start - 1] in COUNT ? at.start - 1 : tokens[at.end] in COUNT ? at.end : -1);
    if (w >= 0 && ![...money, ...loose].some((sp) => sp.start <= w && w < sp.end)) {
      qty.push({ value: COUNT[tokens[w]], start: w, end: w + 1, unit: product.unit || null });
    }
  }
  const date = findDate(text, today);

  const isUdhar = RE.udhar.test(text);
  const strongCollect = RE.collectStrong.test(text);
  const saysPurana = RE.purana.test(text);
  const hasNe = tokens.includes('ne');
  const hasKo = tokens.includes('ko');
  const gives = RE.giveVerb.test(text);
  const takes = RE.takeVerb.test(text);

  const person = resolvePerson(tokens, text, env, ctx, false);
  const knownPerson = person.status === 'matched' || person.status === 'ambiguous';
  const mentionsKhata = /\b(khate|khata|hisab)\b/.test(text);
  const goods = RE.goods.test(text) || !!product;
  const settle = RE.settle.test(text);

  let type = forceType || null;
  let modeUnclear = false;
  if (type) { /* decided by caller */ }
  // Direction words first: "udhaar 250 kam kar do" lowers the balance, "jod do" raises it
  else if (RE.reduce.test(text) && (isUdhar || knownPerson || mentionsKhata)) type = 'collection';
  else if (RE.addTo.test(text) && (isUdhar || knownPerson || mentionsKhata || PRONOUN.test(text))) type = 'credit_sale';
  else if (settle || strongCollect || (isUdhar && (saysPurana || (hasNe && (gives || /\bscan\b/.test(text)) && !hasKo)))) type = 'collection';
  else if (isUdhar) type = 'credit_sale';
  // "Mohan ka 300 aa gaya" -> money from a customer arrived
  else if (knownPerson && RE.arrived.test(text) && !goods && !RE.stock.test(text)) type = 'collection';
  // "doodh wale ko 1500 diye" -> paying a supplier
  else if (hasKo && gives && RE.supplier.test(text) && !knownPerson) type = 'expense';
  // "Ramesh ko 500 ka maal de diya" -> goods went out; ask cash or udhaar
  else if (hasKo && gives && goods && knownPerson) { type = 'cash_sale'; modeUnclear = true; }
  // "Dinesh ne 1750 UPI se bheje": a customer sending money is paying back, not buying
  else if (knownPerson && hasNe && gives && !goods && !takes) type = 'collection';
  else if (RE.finished.test(text) && product && !money.length) type = 'stock_set';
  else if (RE.leftover.test(text) && product && !money.length) type = 'stock_set';
  else if (RE.stock.test(text) || (RE.purchase.test(text) && (product || !EXPENSE_HINT.test(text)) && !RE.sale.test(text)) || (product && RE.arrivedItems.test(text) && !RE.sale.test(text))) type = 'stock_purchase';
  // "chai patti 50" is a shelf item being sold; "chai 50" with no item is tea for the shop
  else if (RE.expense.test(text) || (EXPENSE_HINT.test(text) && (!product || SNACKS.test(text)))) type = 'expense';
  else if (RE.sale.test(text) || RE.cashWord.test(text)) type = 'cash_sale';
  else if (hasNe && gives) type = 'collection';
  else if (takes && (hasNe || hasKo)) { type = 'cash_sale'; modeUnclear = true; }
  // "maggi 14 ka diya", "dahi 30 ka diya", "ek maggi dena": an item handed over with no one named is a sale
  else if ((goods || tokens.some((t) => GOODS.has(t))) && (gives || /\b(dena|dedo|de do|dijiye)\b/.test(text)) && !hasNe && !hasKo) type = 'cash_sale';

  // Customer is needed for udhaar/collections and optional for a cash sale
  let customer = { status: 'none' };
  if (type === 'credit_sale' || type === 'collection' || (type === 'cash_sale' && (hasNe || hasKo))) {
    customer = findCustomer(tokens, env.customers);
    if (customer.status === 'missing' && /\b(uska|uske|unka|unke|iska|iske|usne|unhone|usi)\b/.test(text) && ctx.lastCustomerId) {
      const c = env.customers.find((x) => x.id === ctx.lastCustomerId);
      if (c) customer = { status: 'matched', id: c.id, name: c.name, fromContext: true };
    }
  }

  if (!type) {
    // A clause with just a customer and an amount and nothing else is not
    // something we will guess at.
    if (!money.length && !loose.length && !qty.length) return null;
    return {
      type: null, amount: pickAmount(money, loose).value, product, business_date: date.date,
      date_label: dateLabel(date.date, today), customer: findCustomer(tokens, env.customers),
      issues: [issue('type', 'type_unclear', true)], text,
    };
  }

  if (type === 'stock_set') {
    const q = qty[0] || loose[0];
    const gone = RE.finished.test(text) && !q;
    return {
      type: 'stock_set', product, quantity: gone ? 0 : q?.value ?? null, unit: q?.unit || product?.unit || null,
      business_date: today, date_label: dateLabel(today, today),
      issues: q || gone ? [] : [issue('quantity', 'quantity_missing', true)], text,
    };
  }

  // Stock arrival with quantity but no rupee amount: inventory update, amount optional
  const looseMoney = loose.filter((l) => !qty.length || l.start !== qty[0].start);
  const issues = [];
  let amt;
  const allAmounts = [...money, ...looseMoney].sort((a, b) => a.start - b.start);
  const distinct = [...new Set(allAmounts.map((x) => x.value))];
  if (distinct.length > 1 && /\b(nahi|nahin|no|matlab|sorr?y|galat|not)\b/.test(text)) {
    // Self-correction: "500 nahi 600" -> 600, shown to the user as a correction
    amt = { value: allAmounts[allAmounts.length - 1].value };
    issues.push(issue('amount', 'amount_corrected', false, { from: allAmounts[0].value }));
  } else if (distinct.length > 1) {
    amt = { value: null, ambiguous: true, options: distinct };
  } else {
    amt = pickAmount(money, looseMoney);
  }
  if (type === 'stock_purchase' && product && !qty.length && !money.length && looseMoney.length === 1 && !RE.goods.test(text.replace(product.name.toLowerCase(), ''))) {
    return {
      type: 'stock_add', product, quantity: looseMoney[0].value, unit: product.unit || null, business_date: date.date,
      date_label: dateLabel(date.date, today), issues: [], amount: null, text,
    };
  }
  if (type === 'stock_purchase' && product && qty.length && amt.value == null) {
    return {
      type: 'stock_add', product, quantity: qty[0].value, unit: qty[0].unit, business_date: date.date,
      date_label: dateLabel(date.date, today), issues: [], amount: null, text,
      note: 'Amount not said — stock will be updated; you can add the bill amount.',
    };
  }

  const fullSettle = type === 'collection' && settle && amt.value == null;
  if (amt.value == null && !fullSettle) issues.push(issue('amount', 'amount_missing', true));
  if (amt.ambiguous) issues.push(issue('amount', 'amount_ambiguous', true, { options: amt.options }));
  if (modeUnclear) issues.push(issue('mode', 'mode_unclear', true));
  if (type === 'credit_sale' || type === 'collection') {
    if (customer.status === 'missing') issues.push(issue('customer', 'customer_missing', true));
    if (customer.status === 'ambiguous') issues.push(issue('customer', 'customer_ambiguous', true));
    if (customer.status === 'new') issues.push(issue('customer', 'customer_new', true));
    if (customer.status === 'matched' && customer.fuzzy) issues.push(issue('customer', 'customer_fuzzy', true));
  }
  if (date.explicit && date.date !== today) issues.push(issue('date', 'date_past', false));

  let category = null;
  if (type === 'expense') category = (EXPENSE_CATS.find(([, r]) => r.test(text)) || ['other'])[0];
  // An orphaned number word after a figure may be the lost tail of a spoken amount.
  if (type === 'expense' && amt.value >= 1000 && allAmounts.some(sp => tokens[sp.end] === 'do' && /^[a-z]+$/.test(tokens[sp.end + 1] || ''))) {
    issues.push(issue('amount', 'amount_unusual', true, { options: [amt.value], message: {
      hi: 'रकम साफ़ नहीं सुनी। कितने रुपये?', hinglish: 'Rakam saaf nahi suni. Kitne rupaye?', en: 'Please confirm the expense amount.',
    } }));
  }
  if (type === 'expense' && SNACKS.test(text)) product = null;
  if (type === 'stock_purchase') category = 'stock';

  return {
    type, amount: amt.value, customer, product, quantity: qty[0]?.value ?? null, unit: qty[0]?.unit ?? null,
    category, payment_mode: type === 'credit_sale' ? 'credit' : UPI_RE.test(text) ? 'upi' : modeUnclear ? null : 'cash',
    ...(fullSettle ? { fullSettle: true } : {}),
    business_date: date.date, date_label: dateLabel(date.date, today), issues, text,
  };
}
