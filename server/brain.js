// MUNSHI's understanding layer when ANTHROPIC_API_KEY is set.
//
//   transcript ─► Claude Haiku (tool use, strict schemas)
//                   • read-only ledger tools for questions
//                   • one terminal tool: propose_entries | answer | clarify | command | fill
//              ─► deterministic CHECKER (this file) ─► confirmation slip ─► ledger
//
// The model never writes to the ledger and never invents numbers:
//   • every proposed amount must be heard in the transcript (or be derived from
//     heard amounts / the customer's real balance), otherwise the slip asks;
//   • every customer id must exist; a new name must actually have been spoken;
//   • if the rules engine read the sentence differently, the slip says so;
//   • every rupee figure in an answer must come from a tool result or the
//     snapshot, otherwise the rules engine's answer is used instead.
// Without a key, or on any API failure, MUNSHI falls back to the rules engine.

import Anthropic from '@anthropic-ai/sdk';
import * as L from './ledger.js';
import { normalize } from './nlu/normalize.js';
import { paidSaid } from './nlu/defaults.js';
import { findNumbers } from './nlu/numbers.js';
import { skeleton, transliterate } from './nlu/translit.js';
export { paidSaid };
import { istDate, addDays, dateLabel, isYmd } from './time.js';

const MODEL = process.env.MUNSHI_LLM_MODEL || 'claude-haiku-5-5';
const MAX_STEPS = 4;

export const llmConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY);

let client = null;
// Fail fast (no SDK retries): if the API is slow or rate-limited, the rules answer instead.
const getClient = () => (client ??= new Anthropic({ timeout: 12_000, maxRetries: 0 }));

const R = (paise) => Math.round(paise) / 100; // paise -> rupees for the model

// ------------------------------------------------------------------ prompt

const INSTRUCTIONS = `You are Munshi, the voice accountant of a small Indian kirana shop. The shopkeeper speaks Hindi, Hinglish or another Indian language; you receive a speech-to-text transcript (Devanagari or Roman, may contain recognition errors).

Your job: decide what the shopkeeper meant and call exactly ONE final tool:
- propose_entries: they told you about money or stock that moved. One entry per distinct transaction.
- answer: they asked a question about their shop. Use ONLY numbers from the snapshot or from tool results.
- clarify: something essential is missing or ambiguous (who, how much, or which kind). Ask one short question.
- command: "haan / sahi hai / save karo" = confirm, "nahi / rehne do / cancel" = cancel, "pichla hatao / galat entry" = undo_last.
- fill: the shopkeeper is answering the question on the pending slip (an amount, a name, cash-or-udhaar).
Before answering a question that the snapshot does not cover, call the read-only tools (get_summary, get_customer, list_debtors, find_entries, expenses_by_category, sales_by_mode, get_stock).

Bookkeeping meaning (be exact, this is money):
- cash_sale: goods sold and paid now (cash or UPI). "galla", "bikri", "sale hui".
- credit_sale (udhaar): goods given, customer pays later. "udhaar liya", "khate mein likh do", "baad mein dega", "X ko maal de diya ... baad mein dega", "jod do".
- collection (vasooli): customer paid back old udhaar. NOT a sale. "wapas diye", "jama kiye", "X ka 300 aa gaya", "udhaar 250 kam kar do", "hisaab clear".
- expense: shop costs (rent, bijli, salary, transport, chai-nashta, repair, packaging, phone) and paying suppliers ("doodh wale ko 1500 diye").
- stock_purchase: buying goods for the shop with a rupee amount. stock_add: goods arrived with quantity but no amount. stock_set: counting what is left.
- Partial payment "500 ka samaan liya, 200 diye, baaki udhaar" = cash_sale 200 + credit_sale 300 for the same customer.
- "kal" with past tense = yesterday; "kal dega/degi" = will pay tomorrow (the entry is today).
- A sale or purchase that names several items is ONE entry with items[] (each: product_id or a spoken name, quantity, unit, rate_rupees per unit, amount_rupees for the line). One item may also go in items[]. Only use prices that were said.
- Udhaar pay-by date: "kal dega" = tomorrow, "10 din mein" = today + 10, "agle hafte" = today + 7, "15 tarikh" = the next 15th. due_date null if not said.
- supplier_name: who was paid for a purchase or expense ("Agarwal Traders se maal aaya", "doodh wale ko"), null otherwise.
- Indian numbers: saade chaar hazaar = 4500, dedh sau = 150, dhai hazaar = 2500, paune do sau = 175.

Hard rules:
- NEVER guess an amount. If it is not clearly spoken, use clarify (or amount_rupees null).
- Goods sold with an amount but no word about payment: call propose_entries as cash_sale with payment_mode "cash". The app applies the shop's usual mode and shows a one-tap switch; do NOT clarify the payment mode.
- A customer's name and an amount with no verb ("Ramesh 300") is credit_sale (udhaar). Do NOT clarify it. Money received from a customer always has a verb (diye, jama, de gaya).
- Use customer_id from the customer list. If the person is not in the list, set customer_id null and new_customer_name to the spoken name. If two customers match, clarify which (mention their notes).
- Answers: short, spoken style, in all three versions (hi = Devanagari Hindi, hinglish = Roman Hindi, en = English). Say the period ("aaj", "pichhle 7 din"). Use ₹ with Indian digit grouping. Sales are not profit; never state profit.
- Mention a customer's note only to tell two people with the same name apart. Never invent dates or periods you did not look up.
- If something is not tracked (e.g. which item sold most — item-wise sales are not recorded), say so plainly instead of guessing.`;

function snapshotContext(db, today, context) {
  const customers = L.listCustomers(db).map((c) => ({
    id: c.id, name: c.name, note: c.note || undefined, aliases: (c.aliases || []).slice(0, 4), balance_rupees: R(c.balance_paise),
  }));
  const products = L.listProducts(db).map((p) => ({ id: p.id, name: p.name, unit: p.unit, quantity: p.quantity, low_at: p.low_threshold }));
  const fig = (s) => ({
    total_sales: R(s.total_sales), cash_sales: R(s.cash_sales), credit_sales: R(s.credit_sales), collections: R(s.collections),
    cash_in: R(s.cash_in), expenses: R(s.expenses), stock_purchases: R(s.stock_purchases), entries: s.entries,
  });
  const snap = {
    today, yesterday: addDays(today, -1),
    today_figures: fig(L.summary(db, today)),
    yesterday_figures: fig(L.summary(db, addDays(today, -1))),
    last_7_days_figures: fig(L.summary(db, addDays(today, -6), today)),
    total_outstanding_rupees: R(L.totalOutstanding(db)),
  };
  const recent = (context.recent || []).slice(-6).map((t) => `${t.role}: ${String(t.text).slice(0, 200)}`).join('\n');
  const pending = context.pending ? JSON.stringify(context.pending).slice(0, 800) : 'none';
  const last = context.lastCustomerId ? customers.find((c) => c.id === context.lastCustomerId)?.name : null;
  return { snap, customers, products, text: `Snapshot (from the ledger, rupees): ${JSON.stringify(snap)}
Customers (id, name, note, balance_rupees = what they owe now): ${JSON.stringify(customers)}
Products: ${JSON.stringify(products)}
Last customer talked about: ${last || 'none'}
Pending slip waiting for an answer: ${pending}
Recent conversation:
${recent || '(none)'}` };
}

// ------------------------------------------------------------------ tools

const DATE = { type: 'string', description: 'YYYY-MM-DD (IST)' };
const NULLABLE_STR = { type: ['string', 'null'] };
const NULLABLE_NUM = { type: ['number', 'null'] };
const strict = (name, description, properties, isStrict = true) => ({
  name, description, ...(isStrict && { strict: true }),
  input_schema: { type: 'object', additionalProperties: false, required: Object.keys(properties), properties },
});
// The API allows at most 16 nullable (union-typed) parameters across all strict tools in one
// request, and propose_entries needs 15 of them. find_entries and fill are therefore not strict:
// runTool and readFinal check their inputs by hand.
const loose = (name, description, properties) => strict(name, description, properties, false);
const TEXT3 = { hi: { type: 'string' }, hinglish: { type: 'string' }, en: { type: 'string' } };
const ENTRY_TYPES = ['cash_sale', 'credit_sale', 'collection', 'expense', 'stock_purchase', 'stock_add', 'stock_set'];
const CATS = ['rent', 'electricity', 'salary', 'transport', 'chai-nashta', 'repair', 'packaging', 'phone-internet', 'other'];

export const TOOLS = [
  strict('get_summary', 'Totals for an inclusive date range: sales (cash/credit), collections, cash in, expenses, stock purchases.', { from: DATE, to: DATE }),
  strict('get_customer', "One customer's current balance, credit taken and repayments in a date range, and recent entries.", { customer_id: { type: 'string' }, from: DATE, to: DATE }),
  strict('list_debtors', 'All customers who owe money, highest first.', {}),
  loose('find_entries', 'Saved entries in a date range, optionally filtered by type and customer. Newest first, max 30.', {
    from: DATE, to: DATE, type: { anyOf: [{ type: 'string', enum: ['cash_sale', 'credit_sale', 'collection', 'expense', 'stock_purchase'] }, { type: 'null' }] }, customer_id: NULLABLE_STR,
  }),
  strict('expenses_by_category', 'Spending by category (expense categories plus stock purchases) in a date range.', { from: DATE, to: DATE }),
  strict('sales_by_mode', 'Cash sales split by payment mode (cash vs upi) in a date range.', { from: DATE, to: DATE }),
  strict('get_stock', 'Current stock of every product with low-stock limits.', {}),
  // ---- final tools
  strict('propose_entries', 'FINAL. Propose ledger entries for the shopkeeper to confirm. Nothing is saved until they confirm.', {
    entries: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false,
        required: ['type', 'amount_rupees', 'customer_id', 'new_customer_name', 'product_id', 'quantity', 'unit', 'expense_category', 'payment_mode', 'date', 'items', 'due_date', 'supplier_name'],
        properties: {
          type: { type: 'string', enum: ENTRY_TYPES },
          amount_rupees: NULLABLE_NUM,
          customer_id: NULLABLE_STR,
          new_customer_name: NULLABLE_STR,
          product_id: NULLABLE_STR,
          quantity: NULLABLE_NUM,
          unit: NULLABLE_STR,
          expense_category: { anyOf: [{ type: 'string', enum: CATS }, { type: 'null' }] },
          payment_mode: { type: 'string', enum: ['cash', 'upi', 'credit'] },
          date: DATE,
          items: {
            anyOf: [{ type: 'null' }, {
              type: 'array',
              items: {
                type: 'object', additionalProperties: false,
                required: ['product_id', 'name', 'quantity', 'unit', 'rate_rupees', 'amount_rupees'],
                properties: { product_id: NULLABLE_STR, name: { type: 'string' }, quantity: NULLABLE_NUM, unit: NULLABLE_STR, rate_rupees: NULLABLE_NUM, amount_rupees: NULLABLE_NUM },
              },
            }],
          },
          due_date: { type: ['string', 'null'], description: 'Udhaar pay-by date YYYY-MM-DD, or null' },
          supplier_name: NULLABLE_STR,
        },
      },
    },
  }),
  strict('answer', 'FINAL. Spoken answer to a question, in three versions. Only use numbers from the snapshot or tool results.', TEXT3),
  strict('clarify', 'FINAL. Ask one short question when something essential is missing or ambiguous.', { ...TEXT3, field: { type: 'string', enum: ['amount', 'customer', 'type', 'other'] } }),
  strict('command', 'FINAL. A control word for the pending slip.', { command: { type: 'string', enum: ['confirm', 'cancel', 'undo_last'] } }),
  loose('fill', 'FINAL. The shopkeeper answered the pending slip\'s question.', {
    amount_rupees: NULLABLE_NUM, customer_id: NULLABLE_STR, new_customer_name: NULLABLE_STR,
    type: { anyOf: [{ type: 'string', enum: ['cash_sale', 'credit_sale'] }, { type: 'null' }] },
  }),
];
const FINAL = new Set(['propose_entries', 'answer', 'clarify', 'command', 'fill']);

function clampRange(from, to, today) {
  const f = isYmd(from) ? from : addDays(today, -6);
  const t = isYmd(to) && to <= today ? to : today;
  return f <= t ? [f, t] : [t, f];
}

function runTool(db, name, input, today) {
  switch (name) {
    case 'get_summary': {
      const [f, t] = clampRange(input.from, input.to, today);
      const s = L.summary(db, f, t);
      return { from: f, to: t, total_sales: R(s.total_sales), cash_sales: R(s.cash_sales), credit_sales: R(s.credit_sales), collections: R(s.collections), cash_in: R(s.cash_in), expenses: R(s.expenses), stock_purchases: R(s.stock_purchases), entries: s.entries, total_outstanding: R(s.outstanding) };
    }
    case 'get_customer': {
      const c = L.getCustomer(db, input.customer_id);
      if (!c) return { error: 'no such customer_id' };
      const [f, t] = clampRange(input.from, input.to, today);
      const a = L.customerActivity(db, c.id, f, t);
      const recent = L.customerHistory(db, c.id).slice(0, 10).map((x) => ({ date: x.business_date, type: x.type, amount: R(x.amount_paise), reversed: !!x.reversed_by_id }));
      return { id: c.id, name: c.name, note: c.note, balance_now: R(c.balance_paise), from: f, to: t, credit_taken: R(a.credit), repaid: R(a.collections), recent_entries: recent };
    }
    case 'list_debtors':
      return L.debtors(db).map((c) => ({ id: c.id, name: c.name, note: c.note, owes: R(c.balance_paise), last_activity: c.last_activity }));
    case 'find_entries': {
      const [f, t] = clampRange(input.from, input.to, today);
      return L.listTransactions(db, { from: f, to: t, customer_id: input.customer_id || undefined, limit: 200 })
        .filter((x) => x.type !== 'reversal' && !x.reversed_by_id && (typeof input.type !== 'string' || x.type === input.type))
        .slice(0, 30)
        .map((x) => ({ date: x.business_date, type: x.type, amount: R(x.amount_paise), customer: x.customer_name, category: x.category }));
    }
    case 'expenses_by_category': {
      const [f, t] = clampRange(input.from, input.to, today);
      return L.expensesByCategory(db, f, t).map((r) => ({ category: r.category, amount: R(r.amount_paise), count: r.n }));
    }
    case 'sales_by_mode': {
      const [f, t] = clampRange(input.from, input.to, today);
      const m = L.salesByMode(db, f, t);
      return { from: f, to: t, cash: R(m.cash || 0), upi: R(m.upi || 0) };
    }
    case 'get_stock':
      return L.listProducts(db).map((p) => ({ id: p.id, name: p.name, quantity: p.quantity, unit: p.unit, low_at: p.low_threshold, is_low: p.is_low }));
    default:
      return { error: 'unknown tool' };
  }
}

// ------------------------------------------------------------------ the loop

/**
 * @returns {Promise<object|null>} understand()-shaped result, or null to fall back to rules
 */
export async function brain(db, { text, context = {}, today = istDate(), rules }) {
  const ctx = snapshotContext(db, today, context);
  const seen = new Set();
  collectNumbers(ctx.snap, seen);
  collectNumbers(ctx.customers, seen);
  const toolData = {};

  const messages = [{ role: 'user', content: `${ctx.text}\n\nShopkeeper just said: """${String(text).slice(0, 600)}"""` }];
  for (let step = 0; step < MAX_STEPS; step++) {
    const res = await getClient().messages.create({
      model: MODEL,
      max_tokens: 2000,
      system: [{ type: 'text', text: INSTRUCTIONS, cache_control: { type: 'ephemeral' } }],
      tools: TOOLS,
      tool_choice: { type: 'auto' },
      output_config: { effort: 'low' },
      messages,
    });
    if (res.stop_reason === 'refusal') return null;
    const uses = res.content.filter((b) => b.type === 'tool_use');
    const final = uses.find((u) => FINAL.has(u.name));
    if (final) return finalize(db, final, { text, today, rules, seen, toolData, context, ctx });
    if (!uses.length) return null; // plain text without a tool: let the rules answer
    messages.push({ role: 'assistant', content: res.content });
    messages.push({
      role: 'user',
      content: uses.map((u) => {
        const out = runTool(db, u.name, u.input, today);
        collectNumbers(out, seen);
        toolData[u.name] = out;
        return { type: 'tool_result', tool_use_id: u.id, content: JSON.stringify(out) };
      }),
    });
  }
  return null;
}

function collectNumbers(v, set) {
  if (typeof v === 'number') set.add(Math.round(v * 100));
  else if (Array.isArray(v)) v.forEach((x) => collectNumbers(x, set));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => collectNumbers(x, set));
}

// ------------------------------------------------------------------ checker

const MSG = {
  mode_unclear: { hi: 'पैसे कैसे दिए — नकद, UPI या उधार?', hinglish: 'Paise kaise diye — cash, UPI ya udhaar?', en: 'How did they pay — cash, UPI or udhaar?' },
  amount_unheard: { hi: 'यह रकम आपकी बात में सुनाई नहीं दी — कितने रुपये?', hinglish: 'Yeh rakam aapki baat mein sunai nahi di — kitne rupaye?', en: 'I did not hear this amount in what you said — how much?' },
  customer_missing: { hi: 'किस ग्राहक का? नाम बताइए।', hinglish: 'Kis customer ka? Naam bataiye.', en: 'Which customer? Please say the name.' },
  customer_new: { hi: 'यह नया ग्राहक है — खाता नया खुलेगा।', hinglish: 'Yeh naya customer hai — naya khata khulega.', en: 'New customer — a new khata will be opened.' },
  full_settle: { hi: 'पूरा बाकी चुकाया — पूरी रकम ली।', hinglish: 'Poora baaki chukaya — poori rakam li.', en: 'Full balance settled — using the whole amount owed.' },
  derived: { hi: 'रकम आपकी बताई रकमों से निकाली गई है।', hinglish: 'Rakam aapki batayi rakamon se nikali gayi hai.', en: 'Amount worked out from the amounts you said.' },
  ai: { hi: 'AI ने समझा — एक बार देख लीजिए।', hinglish: 'AI ne samjha — ek baar dekh lijiye.', en: 'Understood by AI — please check once.' },
  date_past: { hi: 'तारीख़: पिछला दिन — देख लीजिए।', hinglish: 'Date pichla din hai — check kar lijiye.', en: 'This is for an earlier date — please check.' },
};
const LABEL = { cash_sale: 'nakad bikri', credit_sale: 'udhaar', collection: 'vasooli', expense: 'kharcha', stock_purchase: 'maal kharid', stock_add: 'stock aaya', stock_set: 'stock ginti' };
const iss = (field, code, blocking, message, extra = {}) => ({ field, code, blocking, message, ...extra });

/** Numbers actually heard in the transcript, plus sums/differences of pairs (for partial payments). */
export function heardAmounts(text) {
  const vals = findNumbers(normalize(text).tokens).map((n) => n.value);
  const heard = new Set(vals.map((v) => Math.round(v * 100)));
  const derived = new Set();
  for (const a of vals) for (const b of vals) {
    if (a > b) derived.add(Math.round((a - b) * 100));
    derived.add(Math.round((a + b) * 100));
  }
  return { heard, derived, any: vals.length > 0 };
}

function spokenName(name, text) {
  const t = ' ' + normalize(text).tokens.join(' ') + ' ';
  const first = skeleton(transliterate(String(name))).split(' ')[0];
  return first.length >= 2 && t.includes(' ' + first);
}

/** Turn one model-proposed entry into a checked slip proposal. Pure; exported for tests. */
export function checkEntry(e, { text, today, customers, products, rulesTypes }) {
  const issues = [iss('type', 'ai', false, MSG.ai)];
  const type = ENTRY_TYPES.includes(e.type) ? e.type : null;
  const date = isYmd(e.date) && e.date <= today && e.date >= addDays(today, -366) ? e.date : today;
  if (date !== today) issues.push(iss('date', 'date_past', false, MSG.date_past));

  // customer: must exist, or be a name that was actually spoken
  let customer = { status: 'none' };
  const needsCustomer = type === 'credit_sale' || type === 'collection';
  const c = e.customer_id && customers.find((x) => x.id === e.customer_id);
  if (c) customer = { status: 'matched', id: c.id, name: c.name, note: c.note, balance_paise: c.balance_paise };
  else if (e.new_customer_name && spokenName(e.new_customer_name, text)) {
    customer = { status: 'new', name: e.new_customer_name.trim().replace(/\b\w/g, (m) => m.toUpperCase()) };
    issues.push(iss('customer', 'customer_new', true, MSG.customer_new));
  } else if (needsCustomer) {
    customer = { status: 'missing' };
    issues.push(iss('customer', 'customer_missing', true, MSG.customer_missing));
  }

  // amount: heard, derived from heard amounts, or the customer's real balance ("hisaab clear")
  let amount = e.amount_rupees > 0 ? Math.round(e.amount_rupees * 100) / 100 : null;
  const isStockQty = type === 'stock_add' || type === 'stock_set';
  if (amount != null && !isStockQty) {
    const { heard, derived, any } = heardAmounts(text);
    const p = Math.round(amount * 100);
    if (heard.has(p)) { /* ok */ } else if (derived.has(p)) issues.push(iss('amount', 'derived', false, MSG.derived));
    else if (!any && customer.status === 'matched' && type === 'collection' && p === customer.balance_paise) issues.push(iss('amount', 'full_settle', false, MSG.full_settle));
    else { amount = null; }
  }
  if (amount == null && !isStockQty && type) issues.push(iss('amount', 'amount_missing', true, MSG.amount_unheard));

  const product = e.product_id ? products.find((x) => x.id === e.product_id) : null;
  if (rulesTypes && rulesTypes.length && type && !rulesTypes.includes(type)) {
    issues.push(iss('type', 'ai_rules_disagree', true, {
      hi: `दो मतलब निकले: AI — ${LABEL[type]}, नियम — ${rulesTypes.map((t) => LABEL[t]).join(', ')}। ध्यान से देखिए।`,
      hinglish: `Do matlab nikle: AI — ${LABEL[type]}, niyam — ${rulesTypes.map((t) => LABEL[t]).join(', ')}. Dhyaan se dekhiye.`,
      en: `Two readings: AI says ${LABEL[type]}, rules say ${rulesTypes.map((t) => LABEL[t]).join(', ')}. Please check.`,
    }));
  }

  // bill lines: every price must have been said (or be rate × quantity of said numbers)
  let items = null;
  let rate = null;
  const billType = ['cash_sale', 'credit_sale', 'stock_purchase'].includes(type);
  if (billType && Array.isArray(e.items) && e.items.length) {
    const { heard, derived } = heardAmounts(text);
    const said = (r) => r > 0 && heard.has(Math.round(r * 100));
    items = e.items.slice(0, 30).map((it) => {
      const prod = it.product_id ? products.find((x) => x.id === it.product_id) : null;
      const q = it.quantity > 0 ? it.quantity : null;
      let r = said(it.rate_rupees) ? it.rate_rupees : null;
      let a = said(it.amount_rupees) || (it.amount_rupees > 0 && derived.has(Math.round(it.amount_rupees * 100))) ? it.amount_rupees : null;
      if (a == null && r != null && q) a = Math.round(r * q * 100) / 100;
      if (r == null && a != null && q) r = Math.round((a / q) * 100) / 100;
      return { product: prod ? { id: prod.id, name: prod.name, unit: prod.unit } : null, name: prod?.name || String(it.name || '').trim().slice(0, 60) || 'Item', quantity: q, unit: it.unit || prod?.unit || null, rate: r, amount: a };
    });
    const sum = items.every((i) => i.amount != null) ? Math.round(items.reduce((x, i) => x + i.amount, 0) * 100) / 100 : null;
    if (sum != null && amount == null) {
      amount = sum;
      const i = issues.findIndex((x) => x.code === 'amount_missing');
      if (i >= 0) issues.splice(i, 1);
      if (!heardAmounts(text).heard.has(Math.round(sum * 100))) issues.push(iss('amount', 'derived', false, MSG.derived));
    } else if (sum != null && Math.abs(sum - amount) > 0.001) {
      items = items.map((i) => ({ ...i, rate: null, amount: null })); // lines that don't add up keep only what was bought
    }
    if (items.length === 1) {
      const [only] = items;
      if (only.amount == null && amount != null) only.amount = amount;
      if (only.rate == null && only.quantity && amount != null) only.rate = Math.round((amount / only.quantity) * 100) / 100;
      rate = only.rate;
    }
  } else if (billType && product && e.quantity > 0 && amount != null) {
    rate = Math.round((amount / e.quantity) * 100) / 100;
  }
  const due_date = type === 'credit_sale' && isYmd(e.due_date) && e.due_date > today && e.due_date <= addDays(today, 366) ? e.due_date : null;
  const supplier = (type === 'stock_purchase' || type === 'expense') && e.supplier_name && spokenName(e.supplier_name, text)
    ? e.supplier_name.trim().replace(/\b\w/g, (m) => m.toUpperCase()).slice(0, 80) : null;

  return {
    type, amount, customer,
    ...(items ? { items } : {}), ...(rate != null ? { rate } : {}), ...(due_date ? { due_date } : {}), ...(supplier ? { supplier } : {}),
    product: items && items.length > 1 ? null : product ? { id: product.id, name: product.name, unit: product.unit } : null,
    quantity: items && items.length > 1 ? null : e.quantity ?? null, unit: items && items.length > 1 ? null : e.unit || product?.unit || null,
    category: type === 'expense' ? (CATS.includes(e.expense_category) ? e.expense_category : 'other') : type === 'stock_purchase' ? 'stock' : null,
    payment_mode: type === 'credit_sale' ? 'credit' : e.payment_mode === 'upi' ? 'upi' : 'cash',
    business_date: date, date_label: dateLabel(date, today), issues, via: 'ai',
  };
}

/**
 * The model occasionally packs all three language versions into one field with
 * leftover tag markup (`...</hi> <parameter name="hinglish">...`). Split them
 * back out and strip any remaining tags so nothing technical reaches the screen.
 */
export function cleanTexts(t) {
  const out = { hi: String(t.hi || ''), hinglish: String(t.hinglish || ''), en: String(t.en || '') };
  for (const key of Object.keys(out)) {
    const v = out[key];
    if (!/<\/?(hi|hinglish|en)>|<parameter/i.test(v)) continue;
    const parts = v.split(/<parameter name="(hi|hinglish|en)">/i);
    out[key] = parts[0];
    for (let i = 1; i < parts.length; i += 2) {
      const k = parts[i].toLowerCase();
      if (!out[k] || /<parameter|<\/(hi|hinglish|en)>/i.test(out[k]) || k === key) out[k] = parts[i + 1] || '';
    }
  }
  for (const k of Object.keys(out)) out[k] = out[k].replace(/<\/?[a-z]+[^>]*>/gi, '').replace(/\s+/g, ' ').trim();
  if (!out.hinglish) out.hinglish = out.en || out.hi;
  if (!out.hi) out.hi = out.hinglish;
  if (!out.en) out.en = out.hinglish;
  return out;
}

/** Every rupee figure in an answer must be a number we actually gave the model. */
export function answerGrounded(texts, seen) {
  const nums = [];
  for (const s of Object.values(texts)) {
    for (const m of String(s).matchAll(/₹\s?([\d,]+(?:\.\d+)?)/g)) nums.push(Math.round(parseFloat(m[1].replace(/,/g, '')) * 100));
  }
  const vals = [...seen];
  return nums.every((n) => seen.has(n) || vals.some((a) => vals.some((b) => Math.abs(a - b) === n)));
}

function finalize(db, use, { text, today, rules, seen, toolData, context, ctx }) {
  const engine = `claude:${MODEL}`;
  const input = use.input || {};
  switch (use.name) {
    case 'command':
      return { kind: 'command', command: input.command, engine };
    case 'fill': {
      const fill = {};
      if (input.amount_rupees > 0) {
        const { heard } = heardAmounts(text);
        if (heard.has(Math.round(input.amount_rupees * 100))) fill.amount = input.amount_rupees;
      }
      const c = input.customer_id && ctx.customers.find((x) => x.id === input.customer_id);
      if (c) fill.customer = { id: c.id, name: c.name };
      else if (input.new_customer_name && spokenName(input.new_customer_name, text)) fill.customer = { new_name: input.new_customer_name };
      if (['cash_sale', 'credit_sale'].includes(input.type)) fill.type = input.type;
      return Object.keys(fill).length ? { kind: 'fill', fill, engine } : null;
    }
    case 'clarify':
      return { kind: 'clarify', text: cleanTexts(input), field: input.field, engine };
    case 'answer': {
      const texts = cleanTexts(input);
      if (!answerGrounded(texts, seen)) return null; // a number we cannot trace: use the rules answer
      const answer = { intent: 'ai_answer', text: texts, data: {} };
      if (toolData.list_debtors) { answer.intent = 'debtors_list'; answer.data.debtors = L.debtors(db); }
      if (toolData.get_customer?.id) answer.customer_id = toolData.get_customer.id;
      return { kind: 'query', answer, engine };
    }
    case 'propose_entries': {
      const customers = L.listCustomers(db);
      const products = L.listProducts(db);
      const rulesTypes = rules?.kind === 'proposals' ? rules.proposals.map((p) => p.type).filter(Boolean) : null;
      const rp = rules?.kind === 'proposals' ? rules.proposals : [];
      const proposals = (input.entries || []).slice(0, 6).map((e, i) => {
        const p = checkEntry(e, { text, today, customers, products, rulesTypes });
        // the rules engine reads dates and suppliers too: use them when the model left them out
        const r = rp.find((x) => x.type === p.type) || rp[i];
        if (r && r.type === p.type) {
          if (!p.due_date && r.due_date) p.due_date = r.due_date;
          if (!p.supplier && r.supplier) p.supplier = r.supplier;
          if (!p.items && r.items && p.amount === r.amount) p.items = r.items;
        }
        return p;
      });
      // nothing said about payment: the shop's usual mode, saved with a one-tap switch
      // (same rule as the rules engine's settleMode; a counter does not stop to ask)
      if (!paidSaid(text)) {
        for (const p of proposals) {
          if (p.type !== 'cash_sale') continue;
          p.payment_mode = L.usualPayMode(db);
          p.issues.push(iss('mode', 'mode_assumed', false, { hi: 'भुगतान नहीं बोला, सामान्य तरीका लगाया।', hinglish: 'Payment nahi bola, usual mode lagaya.', en: 'Payment not said, used the usual mode.' }));
        }
      }
      return proposals.length ? { kind: 'proposals', proposals, engine } : null;
    }
    default:
      return null;
  }
}
