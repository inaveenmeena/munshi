import { findNumbers, UNITS } from './numbers.js';
import { istDate } from '../time.js';
import { normalize } from './normalize.js';
import { UPI_WORDS, CASH_WORDS, UPI_RE, RE, BILL_TYPES } from './patterns.js';
import { RATE_LINK, rateSpans } from './items.js';
import { findCustomer } from './entities.js';
import { splitClauses } from './clauses.js';
import { stockTalk } from './stock.js';
import { itemSale, parseBill } from './bill.js';
import { extras } from './details.js';
import { parseWhole } from './splitPayments.js';
import { tryFill } from './followUp.js';
import { parseClause } from './transaction.js';
import { assume, settleMode } from './defaults.js';
import { parseQuery } from './questions.js';

// Match the negated action, leaving amount corrections like "500 nahi 600" intact.
export function negatedAction(text) {
  const words = text.replace(/\s*\.\s*/g, ' ').trim();
  const prohibited = /\bmat (?:likh|jod|dal|kar|save|hata|ghata|kat|darj|record|add)\w*\b/.test(words);
  const denied = /\bnahin? (?:diya|diye|di|dia|liye|liya|li|mile|mila|aye|ae|aya|aaya|chukaya|kiya|hua|hui|likhna)\b/.test(words)
    || /\b(?:diya|diye|liya|liye|mile|mila|aye|ae) nahin?$/.test(words);
  if (!prohibited && (!denied || RE.question.test(text))) return null;
  return { kind: 'clarify', text: {
    hi: 'कुछ नहीं बदला। एंट्री करनी है तो फिर से बताइए।',
    hinglish: 'Kuch nahi badla. Entry karni hai toh phir se bataiye.',
    en: 'Nothing changed. Say the entry again if you want to record it.',
  } };
}

const paymentFix = new RegExp(String.raw`\b(?:${CASH_WORDS}|${UPI_WORDS}) nahin? (?:\. )?(${CASH_WORDS}|${UPI_WORDS})\b`);

const repeatEntry = { kind: 'clarify', text: {
  hi: 'कौन सी एंट्री बदलनी है? नाम और रकम फिर बोलिए।',
  hinglish: 'Kaunsi entry badalni hai? Naam aur rakam phir boliye.',
  en: 'Which entry should change? Repeat the name and amount.',
} };

/**
 * @param {string} rawText transcript
 * @param {{customers:any[], products:any[], context?:{pending?:any,lastCustomerId?:string}, today?:string}} env
 */
export function parseUtterance(rawText, env) {
  const today = env.today || istDate();
  let { text, tokens, devanagari } = normalize(rawText);
  // "ek Parle-G bhi": "bhi" (also) is not part of an item name. Bill edits read it before this.
  if (tokens.includes('bhi')) { tokens = tokens.filter((t) => t !== 'bhi'); text = tokens.join(' '); }
  const base = { raw: rawText, normalized: text, script: devanagari ? 'devanagari' : 'latin' };
  const stop = negatedAction(text);
  if (stop) return { ...base, ...stop };
  const ctx = env.context || {};
  // A pause before "nahi 200" belongs to the correction, not a second entry.
  if (/\. (nahin?|sorr?y|galat) /.test(text)) {
    text = text.replace(/\. (nahin?|sorr?y|galat) (?:\. )?/g, '$1 ');
    tokens = text.split(' ');
  }
  if (/\budhar nahin?\b/.test(text) && RE.cashWord.test(text)) return { ...base, ...repeatEntry };
  const correction = text.match(paymentFix);
  if (correction) {
    const mode = UPI_RE.test(correction[1]) ? 'upi' : 'cash';
    if (!findNumbers(tokens).length) {
      if (ctx.pending && ['collection', 'cash_sale'].includes(ctx.pending.type)) return { ...base, kind: 'fill', fill: { mode } };
      if (ctx.bill && !ctx.pending) return { ...base, kind: 'bill_mode', mode };
      return { ...base, ...repeatEntry };
    }
    text = text.replace(paymentFix, mode);
    tokens = text.split(' ');
  }
  // An open bill and "Ramesh ke khate mein likh do", no amount: the whole bill goes on that khata.
  if (ctx.bill && !ctx.pending && RE.udhar.test(text) && !findNumbers(tokens).length) {
    const customer = findCustomer(tokens, env.customers, { allowNew: false });
    if (customer.status === 'matched' && !customer.fuzzy) return { ...base, kind: 'bill_mode', mode: 'udhaar', customer };
  }
  // a bill is open on the counter screen: "ho gaya", "bas" (cleared as fillers) mean lodge it
  if (!tokens.length) return ctx.bill && rawText.trim() ? { ...base, kind: 'command', command: 'confirm' } : { ...base, kind: 'empty' };

  const asSale = () => { const q = parseClause(tokens, env, today, ctx, { forceType: 'cash_sale' }); return q && extras(q, tokens, rawText, today, env); };

  // 1. Short commands while a card is waiting
  if (tokens.length <= 5 && (ctx.pending || ctx.bill || tokens.length === 1)) {
    if (RE.cancel.test(text) && !findNumbers(tokens).length) return { ...base, kind: 'command', command: 'cancel' };
    if ((ctx.pending || ctx.bill) && RE.confirm.test(text) && !findNumbers(tokens).length) return { ...base, kind: 'command', command: 'confirm' };
  }
  if (RE.undo.test(text)) return { ...base, kind: 'command', command: 'undo_last' };

  // 2. Filling in a missing field on the pending card
  if (ctx.pending && tokens.length <= 6 && !RE.question.test(text)) {
    const fill = tryFill(tokens, text, ctx.pending, env);
    if (fill) return { ...base, kind: 'fill', fill };
  }

  if (/^(nahin?|galat|no) /.test(text) && findNumbers(tokens).length === 1) return { ...base, ...repeatEntry };

  // 3. Questions about the shop
  if (RE.question.test(text)) {
    return { ...base, kind: 'query', query: parseQuery(tokens, text, env, today) };
  }

  // 3b. On the Maal page every sentence is about stock: "Maggi 20" is a count, not ₹20
  if (ctx.stock) {
    const st = stockTalk(tokens, env, today, text, ctx.stock);
    if (st?.length === 0) return { ...base, kind: 'clarify', text: {
      hi: 'स्टॉक नहीं बदला। हर सामान का नाम और गिनती फिर बोलिए।',
      hinglish: 'Stock nahi badla. Har samaan ka naam aur ginti phir boliye.',
      en: 'Stock unchanged. Repeat each item and its count.',
    } };
    if (st) return { ...base, kind: 'proposals', proposals: st };
  }

  // 4. Items with counts and no rupees ("do Maggi", "ek Parle-G aur ek doodh"): a sale, priced
  //    from earlier sales; only an item never sold before asks "kitne ka?"
  const only = itemSale(tokens, env, today, text);
  if (only) return { ...base, kind: 'proposals', proposals: settleMode(assume([only], text, null, env), text, env) };

  // 4a. A bill with several lines ("2 kilo cheeni 90 aur chai patti 60, udhaar")
  const bill = parseBill(tokens, env, today, ctx);
  if (bill) return { ...base, kind: 'proposals', proposals: settleMode(assume([extras(bill, tokens, rawText, today, env)], text, asSale, env), text, env) };

  // 4b. Whole-utterance patterns that clause splitting would break apart
  const whole = parseWhole(tokens, env, today, ctx);
  if (whole) return { ...base, kind: 'proposals', proposals: settleMode(assume(whole.map((p) => extras(p, tokens, rawText, today, env)), text, asSale, env), text, env) };

  // 4c. One item with a price per unit ("cheeni 45 rupaye kilo, 2 kilo becha") is one entry
  const spans = findNumbers(tokens);
  if (rateSpans(tokens, spans).length === 1 && spans.some((sp) => tokens[sp.end] in UNITS && !RATE_LINK.has(tokens[sp.start - 1]))) {
    const p = parseClause(tokens, env, today, ctx);
    if (p && BILL_TYPES.has(p.type)) return { ...base, kind: 'proposals', proposals: settleMode(assume([extras(p, tokens, rawText, today, env)], text, asSale, env), text, env) };
  }

  // 4d. Transactions (possibly several in one breath)
  const proposals = [];
  for (const clause of splitClauses(tokens, env.products)) {
    const p = parseClause(clause, env, today, ctx);
    if (p) proposals.push(extras(p, clause, rawText, today, env));
  }
  if (proposals.length) return { ...base, kind: 'proposals', proposals: settleMode(assume(proposals, text, asSale, env), text, env) };
  return { ...base, kind: 'unknown' };
}
export { normalize } from './normalize.js';
export { CATEGORY_LABEL } from './patterns.js';
export { findCustomer, findProduct } from './entities.js';
export { findDueDate } from './dates.js';
export { findSupplier } from './details.js';
export { findItems } from './items.js';
export { paidSaid } from './defaults.js';
