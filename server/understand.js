// Glue between speech text and the ledger.
//   Key set:  Claude Haiku reads the sentence (server/brain.js), the rules check it.
//   No key / API down: the rules engine alone (server/nlu/parse.js).
// Either way the result is a proposal or an answer; nothing is written here.

import * as L from './ledger.js';
import { parseUtterance } from './nlu/parse.js';
import { answerQuery } from './answers.js';
import { brain, llmConfigured } from './brain.js';
import { istDate } from './time.js';

export async function understand(db, { text, context = {}, today = istDate(), useLlm = true }) {
  const env = { customers: L.listCustomers(db), products: L.listProducts(db), context, today };
  const rules = parseUtterance(text, env);

  // Short control words and slip answers are handled instantly by the rules (no API cost).
  const quick = rules.kind === 'command' || rules.kind === 'fill' || rules.kind === 'empty';
  // Fast path: a plain entry the rules are certain about (amount heard, known or no customer,
  // no ambiguity) is shown at once; Haiku agreed on all such phrases in our eval and only adds
  // ~2-3 s. Anything unclear, and every question, still goes to Haiku.
  const certain = rules.kind === 'proposals' && rules.proposals.length > 0 && rules.proposals.every(
    (p) => p.amount != null && !(p.issues || []).length && (!p.customer || ['matched', 'none'].includes(p.customer.status)),
  );
  if (!quick && !certain && useLlm && llmConfigured()) {
    const t0 = Date.now();
    try {
      const ai = await brain(db, { text, context, today, rules });
      if (ai) {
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
      if (p.type === 'collection' && p.amount != null && Math.round(p.amount * 100) > c.balance_paise) {
        out.issues.push({
          field: 'amount', code: 'collection_exceeds', blocking: false,
          message: {
            hi: `${c.name} का बाकी सिर्फ़ ₹${(c.balance_paise / 100).toLocaleString('en-IN')} है — बाकी रकम एडवांस मानी जाएगी।`,
            hinglish: `${c.name} ka baaki sirf ₹${(c.balance_paise / 100).toLocaleString('en-IN')} hai — extra amount advance maana jayega.`,
            en: `${c.name} only owes ₹${(c.balance_paise / 100).toLocaleString('en-IN')} — the extra will count as advance.`,
          },
        });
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
  return out;
}
