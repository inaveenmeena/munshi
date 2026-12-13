import { reviewAdvance } from './advance.js';
// Glue between speech text and the ledger.
//   Key set:  Claude Haiku reads the sentence (server/brain.js), the rules check it.
//   No key / API down: Samajh, the rules engine, alone (server/nlu/parse.js).
// Either way the result is a proposal or an answer; nothing is written here.

import * as L from './ledger.js';
import { parseUtterance, negatedAction, normalize } from './nlu/parse.js';
import { billEdit } from './nlu/billEdit.js';
import { issue } from './nlu/issues.js';
import { answerQuery } from './answers.js';
import { brain, llmConfigured } from './brain.js';
import { istDate } from './time.js';

// What the rules settle on their own, without waiting 2-3 s for Haiku: an entry whose only
// open point is one the slip asks with a tap or a number pad (a sale's amount when the item
// has no price yet), or a stock change with an item and a count.
const ASK_ONLY = new Set(['mode_unclear']);
const PRICE_ASK = new Set(['amount_missing', 'item_price_missing', 'bill_total_missing']);
const settled = (p) => {
  if (p.type === 'stock_add' || p.type === 'stock_set') return !!p.product && p.quantity != null;
  if (!p.type) return false;
  const priceAsk = p.type === 'cash_sale' && (p.product || p.items?.length);
  if (p.amount == null && !priceAsk) return false;
  return (p.issues || []).every((i) => !i.blocking || ASK_ONLY.has(i.code) || (priceAsk && PRICE_ASK.has(i.code)));
};

export async function understand(db, { text, context = {}, today = istDate(), useLlm = true }) {
  // With a bill open, "Maggi hatao" or "cheeni 3 kilo kar do" changes a line already on it.
  // What is left of the sentence ("... aur ek namak") is read as new items, as usual.
  const lines = Array.isArray(context.billLines) ? context.billLines.slice(0, 80).map((l) => ({ id: String(l?.id || '').slice(0, 64), name: String(l?.name || '').slice(0, 80), product_id: l?.product_id ? String(l.product_id).slice(0, 64) : undefined })).filter((l) => l.id && l.name) : [];
  if (lines.length) {
    const stop = negatedAction(normalize(text).text);
    if (stop) return { raw: text, ...stop, engine: 'rules' };
  }
  const fix = lines.length ? billEdit(text, lines, L.listProducts(db)) : null;
  if (fix) {
    if (!fix.rest) return { raw: text, kind: 'bill_edit', edits: fix.edits, engine: 'rules' };
    const { billLines, ...ctx } = context;
    const more = await understand(db, { text: fix.rest, context: ctx, today, useLlm });
    return { ...more, raw: text, edits: fix.edits };
  }
  const env = { customers: L.listCustomers(db), products: L.listProducts(db), context, today, payDefault: L.usualPayMode(db) };
  const rules = parseUtterance(text, env);

  // Short control words and slip answers are handled instantly by the rules (no API cost).
  const quick = rules.kind === 'bill_mode' || rules.kind === 'clarify' || rules.kind === 'command' || rules.kind === 'fill' || rules.kind === 'empty';
  // Fast path: a plain entry the rules are certain about (amount heard, known or no customer,
  // no ambiguity) is shown at once; Haiku agreed on all such phrases in our eval and only adds
  // Known balances and sales totals have a direct SQL answer.
  const directQuery = rules.kind === 'query' && (rules.query.intent === 'sales' ||
    (rules.query.intent === 'customer_balance' && rules.query.customer?.status === 'matched'));
  const certain = rules.kind === 'proposals' && rules.proposals.length > 0 && rules.proposals.every(
    (p) => settled(p) && (!p.customer || ['matched', 'none'].includes(p.customer.status)),
  );
  // An AI guess must never override a question about identity or payment direction.
  const needsOwner = rules.proposals?.some(p => p.issues?.some(i =>
    ['customer_new', 'customer_fuzzy', 'type_assumed', 'amount_unusual'].includes(i.code)));
  if (!needsOwner && !quick && !certain && !directQuery && useLlm && llmConfigured()) {
    const t0 = Date.now();
    try {
      const ai = await brain(db, { text, context, today, rules });
      // A clarify is a spoken question with no buttons. When the rules already hold a full
      // slip (type and amount known), show that instead: the slip asks with one tap.
      const slipReady = rules.kind === 'proposals' && rules.proposals.length > 0 && rules.proposals.every(settled);
      if (ai && !(ai.kind === 'clarify' && slipReady)) {
        if (ai.kind === 'proposals') ai.proposals = ai.proposals.map((p) => enrich(db, p));
        return { raw: text, ...ai, ms: Date.now() - t0 };
      }
    } catch (e) {
      rules.llm_error = 'AI unavailable, used rules: ' + (e?.message || 'error').slice(0, 120);
    }
  }

  const r = rules;
  if (r.kind === 'proposals') r.proposals = r.proposals.map((p) => enrich(db, p));
  if (r.kind === 'query') r.answer = answerQuery(db, r.query, today);
  return { ...r, engine: 'rules' };
}

export function enrich(db, p) {
  const out = { ...p, issues: [...(p.issues || [])] };
  if (p.customer?.status === 'matched') {
    const c = L.getCustomer(db, p.customer.id);
    if (c) {
      out.customer = { ...p.customer, balance_paise: c.balance_paise, note: c.note };
      // "pura hisaab clear" -> the amount is the balance from the ledger, shown for confirmation
      if (p.fullSettle) {
        if (c.balance_paise > 0) {
          out.amount = c.balance_paise / 100;
          out.issues.push({ field: 'amount', code: 'full_settle', blocking: false, message: {
            hi: `${c.name} का पूरा बाकी ${(c.balance_paise / 100).toLocaleString('en-IN')} रुपये।`,
            hinglish: `${c.name} ka poora baaki ₹${(c.balance_paise / 100).toLocaleString('en-IN')}.`,
            en: `${c.name}'s full balance: ₹${(c.balance_paise / 100).toLocaleString('en-IN')}.` } });
        } else {
          out.issues.push({ field: 'amount', code: 'amount_missing', blocking: true, message: {
            hi: `${c.name} का कोई बाकी नहीं है। कितने रुपये?`, hinglish: `${c.name} ka koi baaki nahi hai. Kitne rupaye?`, en: `${c.name} owes nothing. How much?` } });
        }
      }

    }
  }
  if (p.fullSettle && p.customer?.status !== 'matched') {
    out.issues.push({ field: 'amount', code: 'amount_missing', blocking: true, message: {
      hi: 'कितने रुपये?', hinglish: 'Kitne rupaye?', en: 'How much?' } });
  }
  if (p.product) {
    const prod = L.listProducts(db).find((x) => x.id === p.product.id);
    if (prod) out.product = { ...p.product, quantity_now: prod.quantity };
  }
  reviewAdvance(out);
  const odd = unusualAmount(db, out);
  if (odd) out.issues.push(odd);
  return out;
}

const inr = (n) => '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const SALES = new Set(['cash_sale', 'credit_sale']);

/**
 * A wrong amount is the costliest mistake, and speech-to-text makes them ("सत्तर" heard as ₹17,
 * "900" as 9000). Before saving, compare the amount with what this shop knows:
 *  1. an item with a learned price: 5 Maggi at ₹14 is about ₹70, so ₹17 is asked about;
 *  2. otherwise the usual size of this kind of entry: ₹8,299 for an expense that is usually ₹300.
 * The card then asks, with the amount heard and the likely one as one-tap answers.
 */
export function unusualAmount(db, p) {
  if (!(p.amount > 0) || p.fullSettle || p.issues?.some(i => i.field === 'amount' && i.blocking)) return null;
  if (['credit_sale', 'collection'].includes(p.type) && p.customer?.status === 'matched') {
    const usual = L.typicalAmount(db, p.type, null, 5, p.customer.id);
    const fullPayment = p.type === 'collection' && Math.round(p.amount * 100) === p.customer.balance_paise;
    if (!fullPayment && usual && Math.abs(p.amount - usual) >= 50 &&
        (p.amount >= usual * 5 || p.amount <= usual / 4)) {
      const name = p.customer.name || L.getCustomer(db, p.customer.id)?.name;
      const amount = inr(p.amount);
      return { field: 'amount', code: 'amount_unusual', blocking: true, options: [p.amount], message: {
        hi: name + ' के लिए ' + amount + ' सही है? आम रकम ' + inr(usual) + ' है।',
        hinglish: name + ' ke liye ' + amount + ' sahi hai? Aam rakam ' + inr(usual) + ' hai.',
        en: 'Confirm ' + amount + ' for ' + name + '? Usually around ' + inr(usual) + '.',
        ta: name + ' வழக்கமாக ' + inr(usual) + '. ' + amount + ' சரியா?',
      } };
    }
  }
  const ask = (likely, why) => ({
    field: 'amount', code: 'amount_unusual', blocking: true,
    options: [p.amount, ...(likely != null && Math.round(likely) !== Math.round(p.amount) ? [Math.round(likely)] : [])],
    message: why,
  });
  // 1. against the item's learned price
  if (SALES.has(p.type) && p.product?.id && !p.items?.length) {
    const prod = L.listProducts(db).find((x) => x.id === p.product.id);
    const q = p.quantity ?? 1;
    if (prod?.price && q > 0) {
      const expected = prod.price * q;
      const ratio = p.amount / expected;
      if ((ratio < 0.4 || ratio > 2.5) && Math.abs(p.amount - expected) >= 20) {
        const name = String(prod.name).split(' (')[0];
        return ask(expected, {
          hi: `${q} ${name} के ${inr(p.amount)}? आम तौर पर लगभग ${inr(expected)} (${inr(prod.price)} एक)। सही रकम बताइए।`,
          hinglish: `${q} ${name} ke ${inr(p.amount)}? Aam taur par lagbhag ${inr(expected)} (${inr(prod.price)} ek). Sahi amount bataiye.`,
          en: `${inr(p.amount)} for ${q} ${name}? Usually about ${inr(expected)} (${inr(prod.price)} each). Which is right?`,
        });
      }
    }
    return null;
  }
  // 2. against the usual size of this kind of entry
  if (p.product || p.items?.length || p.type === 'collection') return null; // collections are checked against the balance
  if (!['cash_sale', 'credit_sale', 'expense', 'stock_purchase'].includes(p.type) || p.amount < 2000) return null;
  // an expense with a category is compared only with its own kind: monthly bills (rent, bijli)
  // count after three of them, and the first rent is never held against a month of chai
  const usual = p.type === 'expense' && p.category && p.category !== 'other'
    ? L.typicalAmount(db, p.type, p.category, 3) : L.typicalAmount(db, p.type);
  if (!usual && p.type === 'expense' && ['phone-internet', 'chai-nashta'].includes(p.category)) {
    return ask(null, {
      hi: 'खर्च ' + inr(p.amount) + ' सही है?', hinglish: 'Kharcha ' + inr(p.amount) + ' sahi hai?',
      en: 'Confirm an expense of ' + inr(p.amount) + '?',
    });
  }
  if (!usual || p.amount <= usual * 10) return null;
  // a likely slip: one zero too many (900 -> 9000) or a stray first digit (299 -> 8299)
  const near = (v) => v >= usual / 4 && v <= usual * 4;
  const extraZero = p.amount % 10 === 0 ? [p.amount / 10] : [];
  const slips = [...extraZero, Number(String(Math.round(p.amount)).slice(1))].filter((v) => v > 0 && near(v));
  return ask(slips[0] ?? null, {
    hi: `${inr(p.amount)}? यह आम से बहुत ज़्यादा है (आम तौर पर ${inr(usual)})। सही रकम बताइए।`,
    hinglish: `${inr(p.amount)}? Ye aam se bahut zyada hai (aam taur par ${inr(usual)}). Sahi amount bataiye.`,
    en: `${inr(p.amount)}? That is far more than usual (about ${inr(usual)}). Which is right?`,
  });
}

// Alternate transcripts can flag a conflict, never turn a cancellation or a question into a write.
function actionKey(p) {
  return JSON.stringify([p.type, p.customer?.id || p.customer?.name, p.payment_mode, p.product?.id,
    p.quantity, p.unit, p.business_date, p.category, p.items?.map(i => [i.product?.id || i.name, i.quantity, i.unit, i.amount])]);
}

export async function understandBest(db, { text, alternatives = [], context = {}, today = istDate(), useLlm = true }) {
  const guesses = [...new Set([text, ...alternatives].map(t => String(t || '').trim().slice(0, 800)).filter(Boolean))].slice(0, 4);
  const out = await understand(db, { text, context, today, useLlm });
  if (guesses.length < 2 || !text?.trim()) return out;
  out.heard_choice = { picked: 0, guesses };
  if (out.kind !== 'proposals' || out.proposals.some(p => p.issues?.some(i => i.code === 'type_assumed'))) return out;

  const env = { customers: L.listCustomers(db), products: L.listProducts(db), context, today, payDefault: L.usualPayMode(db) };
  for (const guess of guesses.slice(1)) {
    const alt = parseUtterance(guess, env);
    if (alt.kind === 'unknown' || alt.kind === 'empty') continue;
    if (alt.kind !== 'proposals' || alt.proposals.length !== out.proposals.length ||
        alt.proposals.some((p, i) => actionKey(p) !== actionKey(out.proposals[i]))) {
      return { kind: 'clarify', raw: text, engine: 'rules', heard_choice: out.heard_choice, text: {
        hinglish: 'Do alag baatein sunai di. Entry phir se boliye.',
        hi: 'दो अलग बातें सुनाई दीं। एंट्री फिर से बोलिए।',
        en: 'I heard conflicting instructions. Please repeat the entry.',
      } };
    }
    for (const [i, p] of out.proposals.entries()) {
      const other = alt.proposals[i].amount;
      if (other == null || p.amount == null || other === p.amount) continue;
      const options = new Set([...(p.issues?.find(x => x.code === 'amount_ambiguous')?.options || []), other, p.amount]);
      p.issues = [...(p.issues || []).filter(x => x.code !== 'amount_ambiguous'), issue('amount', 'amount_ambiguous', true, { options: [...options] })];
    }
  }
  return out;
}
