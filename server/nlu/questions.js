import { addDays } from '../time.js';
import { UPI_RE, CASH_RE } from './patterns.js';
import { findCustomer, findProduct } from './entities.js';

function periodOf(text, today) {
  if (/\b(is hafte|hafte|hafta|week|saptah|7 din)\b/.test(text)) return { key: 'week', from: addDays(today, -6), to: today };
  if (/\b(is mahine|mahine|mahina|month)\b/.test(text)) return { key: 'month', from: addDays(today, -29), to: today };
  if (/\b(kal|yesterday)\b/.test(text) && !/\b(aj|today)\b/.test(text)) {
    const y = addDays(today, -1);
    return { key: 'yesterday', from: y, to: y };
  }
  return { key: 'today', from: today, to: today };
}

export function parseQuery(tokens, text, env, today) {
  const period = periodOf(text, today);
  const ctx = env.context || {};
  const cust = findCustomer(tokens, env.customers, { allowNew: false });
  const pron = /\b(uska|uske|unka|unke|iska|iske|inka)\b/.test(text);
  const product = findProduct(tokens, env.products);
  const aboutCredit = /\b(udhar|udhari|baki|bakaya|dena|dene|lena|lene|hisab|khata|balance|outstanding|ove|oves)\b/.test(text);

  if (/\b(kal)\b/.test(text) && /\b(aj)\b/.test(text) || /\b(compar\w*|mukabl\w*|tulna|banam|vs)\b/.test(text) || /\bkal se (jyada|jada|kam|kitn\w*|behtar|acha)\b/.test(text)) {
    return { intent: 'compare_yesterday', period };
  }
  if (/\b(kis|kaun sa|kaunsa|konsa|kaun se) din\b/.test(text) && /\b(sale|sel|bik|bikri|bech|kamai|dhanda|sales)\w*/.test(text)) {
    return { intent: 'best_day', period: period.key === 'today' ? periodOf('hafte', today) : period };
  }
  // Item-wise sales are not recorded: say so instead of guessing
  if (/\b(kya|kaun sa|kaunsa|konsa|kis chij|kaun si)\b[\w\s]{0,12}?\b(bik\w*|bech\w*|chal\w*)\b/.test(text) || /\bsab\w* (jyada|jada)\b[\w\s]{0,8}?\b(bik\w*)\b/.test(text)) {
    return { intent: 'not_tracked', what: 'item_sales' };
  }
  const activity = /\b(liya|liye|li|le gay\w*|diya|diye|di|lauta\w*|jama|vapas)\b/.test(text) && !/\bbaki\b/.test(text);
  if ((cust.status === 'matched' || (pron && ctx.lastCustomerId)) && /\bkab\b/.test(text)) {
    const id = cust.status === 'matched' ? cust.id : ctx.lastCustomerId;
    const kind = /\b(liya|liye|li|le gay\w*|udhar)\b/.test(text) && !/\b(diya|diye|lauta\w*|jama|vapas|paise)\b/.test(text) ? 'credit' : 'collection';
    return { intent: 'customer_last', customer: { status: 'matched', id }, kind };
  }
  if ((cust.status === 'matched' || (pron && ctx.lastCustomerId)) && activity && /\bkitn/.test(text)) {
    const id = cust.status === 'matched' ? cust.id : ctx.lastCustomerId;
    const kind = /\b(diya|diye|di|lauta\w*|jama|vapas)\b/.test(text) ? 'collection' : 'credit';
    const explicitPeriod = /\b(aj|kal|hafte|hafta|week|mahine|mahina|month|saptah)\b/.test(text);
    return { intent: 'customer_activity', customer: { status: 'matched', id }, kind, period: explicitPeriod ? period : { key: 'month', from: addDays(today, -29), to: today } };
  }
  if ((cust.status === 'matched' || cust.status === 'ambiguous' || (pron && ctx.lastCustomerId)) && (aboutCredit || /\bkitn/.test(text))) {
    if (cust.status === 'ambiguous') return { intent: 'customer_balance', customer: cust };
    const id = cust.status === 'matched' ? cust.id : ctx.lastCustomerId;
    return { intent: 'customer_balance', customer: { status: 'matched', id } };
  }
  if (/\bsab\w* (jyada|jada|bada|adhik)\b/.test(text) && /\b(udhar|baki|dena|deta|dete|deti|paise)\b/.test(text)) return { intent: 'top_debtor' };
  if (/\b(kin|kis kis|kaun kaun|kaun se|list|sab)\b/.test(text) && /\b(paise|udhar|baki|lene|dena|dene)\b/.test(text)) return { intent: 'debtors_list' };
  if (/\b(yad dila\w*|remind\w*|tagada|tagaja|vasul\w* kar\w*)\b/.test(text) || /\bkis(se|ko|e)\b[\w\s]{0,10}?\b(paise|udhar)\b/.test(text)) return { intent: 'debtors_list' };
  if (/\b(kaisa|kaisi) (raha|rahi|gaya|gayi|hua|hui|chala)\b|\bkamaya\b|\bkitna bana\b|\bdin kaisa\b/.test(text)) return { intent: 'daily_summary', period };
  if (/\b(collect\w*|vasul\w*|payment|jama|vapas|recovery)\b/.test(text)) return { intent: 'collections', period };
  if (/\bsab\w* (jyada|jada|adhik)\b/.test(text) && /\bkharch/.test(text)) {
    return { intent: 'top_expense', period: period.key === 'today' && !/\baj\b/.test(text) ? periodOf('hafte', today) : period };
  }
  if (/\b(mal|stock|stok|saman)\b/.test(text) && /\b(kharid\w*|mangva\w*|purchase)\b/.test(text)) return { intent: 'stock_bought', period: /\b(aj|kal|hafte|hafta|week|mahine|mahina|month)\b/.test(text) ? period : periodOf('hafte', today) };
  if (/\bkharch|expense/.test(text)) return { intent: 'expenses', period };
  if (/\b(khatam|khatm|khtam|kam ho|kam hai|kam he|low|mangvana|mangana|order|bharna|shortage)\b/.test(text)) return { intent: 'low_stock' };
  if (product && /\b(kitn\w*|bach\w*|stock|hai|left)\b/.test(text)) return { intent: 'product_stock', product };
  if (/\b(udhar|baki)\b/.test(text)) return { intent: 'total_outstanding' };
  if (/\b(sale|sel|sold|bikri|bik|kamai|gala|gale|bech|dhanda|sales|vikri)\w*/.test(text)) {
    const mode = UPI_RE.test(text) ? 'upi' : CASH_RE.test(text) ? 'cash' : undefined;
    return { intent: 'sales', period, ...(mode ? { mode } : {}) };
  }
  if (/\b(cash|nakad|galle|haath me)\b/.test(text)) return { intent: 'cash_in', period };
  if (/\b(hisab|summary|report|closing|din ka|band|pura)\b/.test(text)) return { intent: 'daily_summary', period };
  if (cust.status === 'matched') return { intent: 'customer_balance', customer: cust };
  // Honest fallback: do not dump a summary for a question we did not understand
  return { intent: 'unknown_question' };
}
