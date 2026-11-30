// Deterministic intent + entity extraction for shopkeeper speech.
// Input: transcript text (Hindi in Devanagari, Hinglish, simple English).
// Output: structured *proposals*. Nothing here writes to the ledger; every
// proposal goes to a confirmation card and then through ledger.validateEntry.

import { transliterate, skeleton, hasDevanagari } from './translit.js';
import { findNumbers, MONEY_AFTER, UNITS, parseLoneNumber } from './numbers.js';
import { istDate, addDays, dateLabel } from '../time.js';

// ----------------------------------------------------------------- helpers

const FILLERS = /\b(umm+|hmm+|uh+|accha|achha|acha|arre|are|bhai sahab|bhaiya|ji haan|toh|to|na|yaar|matlab|basically|please|plij)\b/g;

export function normalize(text) {
  let s = String(text || '').normalize('NFC');
  const devanagari = hasDevanagari(s);
  s = s.replace(/(\d),(?=\d)/g, '$1'); // 4,500 -> 4500
  s = s.replace(/₹\s*/g, ' rs ').replace(/(\d)\s*(rs|rupees?|k)\b/gi, '$1 $2');
  s = s.replace(/(\d)(kg|kilo|g|gm|l|ltr)\b/gi, '$1 $2');
  s = transliterate(s);
  s = skeleton(s.replace(/[।,!;:]/g, ' . '));
  s = s.replace(FILLERS, ' ').replace(/\s+/g, ' ').trim();
  return { text: s, tokens: s.split(' ').filter(Boolean), devanagari };
}

function has(s, re) { return re.test(s); }

function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (Math.abs(m - n) > 2) return 3;
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return d[m][n];
}

function similar(a, b) {
  if (a === b) return true;
  if (a.length >= 5 && b.length >= 5) return lev(a, b) <= 1;
  return false;
}

// Words that can never be a person's name.
const NOT_NAMES = new Set(`
aj kal parso maine mene hamne humne main mai ham hum mera meri mere apna apne unhone usne isne inhone vo voh ye yeh
ek do tin char panch customer grahak kisi koi sab sabhi log dukan shop aur and ne ko se ka ki ke me mein par pe
rs rupaye rupay sale udhar udhari baki jama kharcha kharch stock mal saman samaan payment cash nakad upi paise paisa
uska uske unka unke iska iske total kitna kitni kitne kaun kis kya hua hui hai tha thi the din hafte mahine sir
bhaiya didi uncle aunty mohalle vale vala vali purana purane puraani naya nai subah sham shaam rat raat dopahar abhi
`.trim().split(/\s+/).map(skeleton));

const STOP_AFTER_NAME = new Set(['ne', 'ko', 'se', 'ka', 'ki', 'ke', 'ji', 'bhai', 'bhaiya', 'didi', 'amma', 'chacha', 'sahab', 'uncle', 'aunty', 'ji.']);
// Numbers followed by these are counts, not rupees ("12 customer aaye")
const COUNT_WORDS = new Set(['customer', 'customers', 'grahak', 'log', 'logon', 'bar', 'din', 'ghante', 'ghanta', 'minute', 'admi', 'banda', 'bande']);

// ----------------------------------------------------------- vocabularies

const RE = {
  question: /(\bkitn[aie]\b|\bkaun\b|\bkis\b|\bkin\b|\bkisk[aie]\b|\bkisne\b|\bkisko\b|\bkise\b|\bkisse\b|\bkab\b|\bkaise\b|\bkaisa\b|\bkaisi\b|\bkyun\b|\bkya\s*\??$|\b(hai|hui|hua|tha|thi) kya\b|\bkamaya\b|\bkya bik\w*|\byad dila\w*|\bkya\b.*\b(hai|hua|hui|he)\b|\bbata(o|ye|iye|na|vo)?\b|\bdikha(o|iye)?\b|\bhow much\b|\bwho\b|\bwhich\b|\bwhat\b|\?|\bkitne\b|\bsummary\b|\breport\b|\bhisab (batao|do|dikhao)\b)/,
  udhar: /\b(udhar|udhari|udhaari|credit|khate me (likh|dal)|khata me|likh (do|lo|diya|liya)|baki me|bake me)\b/,
  collectStrong: /\b(vapas|lauta|lautay|lautaye|chuka|chukay|chukaya|chukaye|jama (kar|kiy|kiye|kiya|hu|ho|karva)|payment (aa|aya|aye|mila|mil|kiya|kar|de|di|diya)|paise (aa|aye|aya|mile|mila|diye|de diy|lauta)|mil gay[ae]?|received|paid back|repaid|returned|vasul|vasuli|clear kar)\w*/,
  purana: /\b(purana|purane|purani|pichla|pichle|baki ke|bakaya)\b/,
  giveVerb: /\b(diye|de diy\w*|de gay\w*|diya|de dia|bhej\w*|de di|di)\b/,
  takeVerb: /\b(liya|liye|li|le gay\w*|le liy\w*|lekar|le ke|kharida|kharidi|kharide)\b/,
  cashWord: /\b(cash|nakad|nagad|upi|paytm|phonepe|gpay|online)\b/,
  sale: /\b(sale|sel|sales|bikri|bekri|bik|bika|biki|bike|becha|bechi|beche|bech|gala|gale|galla|dhanda|kamai|sold|vikri)\b/,
  // direction words: these flip who owes whom, so they are checked first
  reduce: /\b(kam kar\w*|kam ho|ghata\w*|ghatt?a do|kat do|kaat do|kato|minus|less kar\w*)\b/,
  addTo: /\b(jod\w*|add kar\w*|badha\w*|aur likh\w*)\b/,
  arrived: /\b(a gay\w*|agaya|aya|aye|ai|mila|mile|mil gay\w*|pahunch gay\w*)\b/,
  payLater: /\b(bad me\w*|baad me\w*|bad mai|phir|fir|agle|kal|parso)\b[\w\s]{0,24}?\b(dega|degi|denge|dengi|dunga|dungi|de dega|de degi|chukaega|chukayega|chukaegi)\b|\b(dega|degi|denge|dengi)\b|\bpaise\b[\w\s]{0,12}?\b(agle|bad|baad|kal|parso|phir|fir)\b/,
  goods: /\b(mal|saman|sauda|sauda|cheej|chij)\b/,
  supplier: /\b(vale|vala|vali|valo|supplier|dukandar|thok|distributor|agency)\b/,
  settle: /\b(pura|pure|pora|sara|sab|pura ka pura)\b[\w\s]{0,20}?\b(hisab|udhar|baki|paisa|paise|khata)\b[\w\s]{0,16}?\b(clear|saf|chukta|chuka\w*|de diy\w*|jama|vapas|lauta\w*)\b|\bhisab (clear|saf|chukta|barabar)\b/,
  stock: /\b(stock|stok|mal|maal|inventory)\b/,
  purchase: /\b(kharid\w*|mangva\w*|manga\w*|mangav\w*|purchase\w*|bought|bharva\w*|aya|aaya|aa gaya|a gaya|aai|ayi|aagaya)\b/,
  expense: /\b(kharch\w*|expense\w*|spent|bill|bhara|chukaya bill)\b/,
  leftover: /\b(bach[aeiy]*|bachi|rah gay\w*|reh gay\w*|bacha hai|left|remaining|shelf par)\b/,
  confirm: /^(ha|han|haan|hanji|haji|ji ha|ji han|thik hai|thik he|tik hai|sahi hai|sahi he|bilkul|ok|okay|yes|confirm|save|save kar(o| do|iye)|kar do|likh do|darj kar(o| do)|done|ho gaya|haan save karo|ha save karo)\b/,
  cancel: /^(nahi|nahin|na|no|cancel|mat kar(o)?|rahne do|rehne do|chhodo|chodo|chod do|galat hai|galat|ruko|stop|band karo)\b/,
  undo: /\b(undo|last (vala|wala|entry) (hatao|cancel|galat)|pichla (hatao|cancel|galat)|abhi vala (hatao|galat)|galti ho gayi|galat entry)\b/,
};

const EXPENSE_CATS = [
  ['rent', /\b(kiraya|kiraye|kiraa?ya|rent|bhada dukan)\b/],
  ['electricity', /\b(bijli|light bill|electricity|current bill)\b/],
  ['salary', /\b(salary|tankhah|tankhvah|tanka|pagar|majduri|ladke ko|helper|naukar|staff)\b/],
  ['transport', /\b(bhada|bhade|transport|auto|riksha|rickshaw|tempo|gadi|petrol|diesel|dijal|truck)\b/],
  ['chai-nashta', /\b(chai|nashta|nasta|khana|lunch|samosa|tea)\b/],
  ['repair', /\b(repair|marammat|mistri|thik karvaya)\b/],
  ['packaging', /\b(thaili|thaile|polythene|packing|carry bag|kagaj|lifafa)\b/],
  ['phone-internet', /\b(recharge|internet|vifi|wifi|phone bill|mobile)\b/],
];
const EXPENSE_HINT = new RegExp(EXPENSE_CATS.map(([, r]) => r.source).join('|'));

const CATEGORY_LABEL = {
  rent: { hi: 'किराया', hinglish: 'Kiraya', en: 'Rent' },
  electricity: { hi: 'बिजली', hinglish: 'Bijli', en: 'Electricity' },
  salary: { hi: 'तनख्वाह', hinglish: 'Tankhwah', en: 'Salary/wages' },
  transport: { hi: 'भाड़ा', hinglish: 'Bhada/transport', en: 'Transport' },
  'chai-nashta': { hi: 'चाय-नाश्ता', hinglish: 'Chai-nashta', en: 'Tea & snacks' },
  repair: { hi: 'मरम्मत', hinglish: 'Marammat', en: 'Repair' },
  packaging: { hi: 'थैली/पैकिंग', hinglish: 'Thaili/packing', en: 'Packaging' },
  'phone-internet': { hi: 'फोन/रिचार्ज', hinglish: 'Phone/recharge', en: 'Phone/internet' },
  stock: { hi: 'माल खरीद', hinglish: 'Maal kharid', en: 'Stock purchase' },
  other: { hi: 'अन्य खर्चा', hinglish: 'Anya kharcha', en: 'Other expense' },
};
export { CATEGORY_LABEL };

// ----------------------------------------------------------- entity finders

function customerKeys(c) {
  const parts = [c.name, ...(c.aliases || [])].map((a) => skeleton(transliterate(a)));
  return parts;
}

/**
 * Find customers mentioned in token list.
 * Returns {status:'matched'|'ambiguous'|'new'|'missing', ...}
 */
export function findCustomer(tokens, customers, { allowNew = true } = {}) {
  const text = ' ' + tokens.join(' ') + ' ';
  const scored = [];
  for (const c of customers) {
    let score = 0;
    const keys = customerKeys(c);
    const full = skeleton(transliterate(c.name));
    if (text.includes(' ' + full + ' ')) score = 3; // full name, e.g. "suresh yadav"
    else {
      const first = full.split(' ')[0];
      for (const k of keys) {
        const kt = k.split(' ');
        if (kt.length > 1 && text.includes(' ' + k + ' ')) { score = Math.max(score, 2.5); continue; }
        for (const tok of tokens) {
          if (tok === kt[0] || similar(tok, kt[0])) score = Math.max(score, tok === kt[0] ? 2 : 1.5);
        }
      }
      if (!score) for (const tok of tokens) if (similar(tok, first)) score = Math.max(score, 1.5);
    }
    // Distinguishing note words ("doodh wale") help pick between namesakes
    if (score && c.note) {
      const noteToks = skeleton(transliterate(c.note)).split(' ').filter((w) => w.length > 3);
      if (noteToks.some((w) => tokens.includes(w))) score += 1;
    }
    if (score) scored.push({ c, score });
  }
  if (scored.length) {
    scored.sort((a, b) => b.score - a.score);
    const top = scored.filter((s) => s.score === scored[0].score);
    if (top.length === 1) {
      return { status: 'matched', id: top[0].c.id, name: top[0].c.name, fuzzy: top[0].score < 2 };
    }
    return { status: 'ambiguous', candidates: top.map((s) => ({ id: s.c.id, name: s.c.name, note: s.c.note })) };
  }
  if (allowNew) {
    // Unknown person: word right before "ne/ko/se/ke/ka" that is not a keyword or number
    for (let i = 0; i < tokens.length - 1; i++) {
      const t = tokens[i];
      if (STOP_AFTER_NAME.has(tokens[i + 1]) && /^[a-z]{3,}$/.test(t) && !NOT_NAMES.has(t) && !(t in UNITS)) {
        if (findNumbers([t]).length) continue;
        return { status: 'new', name: t.charAt(0).toUpperCase() + t.slice(1) };
      }
    }
  }
  return { status: 'missing' };
}

export function findProduct(tokens, products) {
  const text = ' ' + tokens.join(' ') + ' ';
  for (const p of products) {
    const keys = [p.name, ...(p.aliases || [])].map((a) => skeleton(transliterate(a)));
    for (const k of keys) {
      if (!k) continue;
      if (k.includes(' ') ? text.includes(' ' + k + ' ') : tokens.some((t) => t === k || (k.length >= 5 && similar(t, k)))) {
        return { id: p.id, name: p.name, unit: p.unit };
      }
    }
  }
  return null;
}

const FUTURE_KAL = /\b(kal|parso)\b(\s+\w+){0,3}?\s+(dega|degi|denge|dengi|dunga|dungi|ayega|ayegi|ayenge|karega|karegi|karenge|lega|legi|lenge|chukaega|dena)\b/g;

function findDate(text, today) {
  text = text.replace(FUTURE_KAL, ' ');
  if (/\bparso\b/.test(text)) return { date: addDays(today, -2), explicit: true };
  // "kal" in a past-tense statement means yesterday. We never record future dates.
  if (/\b(kal|yesterday)\b/.test(text) && !/\b(aj|today)\b/.test(text)) return { date: addDays(today, -1), explicit: true };
  return { date: today, explicit: /\b(aj|today)\b/.test(text) };
}

function classifyNumbers(tokens) {
  const spans = findNumbers(tokens);
  const money = [];
  const qty = [];
  const loose = [];
  for (const sp of spans) {
    const next = tokens[sp.end] || '';
    const prev = tokens[sp.start - 1] || '';
    if (COUNT_WORDS.has(next)) continue; // a head-count, not money
    if ((next === 'mein' || next === 'me' || next === 'mai') && tokens[sp.end + 1] === 'se') continue; // "1200 mein se 500": the 1200 is a reference
    if (next in UNITS) qty.push({ ...sp, unit: UNITS[next] });
    else if (prev === 'rs' || MONEY_AFTER.has(next)) money.push(sp);
    else loose.push(sp);
  }
  return { money, qty, loose };
}

// ------------------------------------------------------------ clauses

function splitClauses(tokens) {
  const clauses = [];
  let cur = [];
  for (const t of tokens) {
    if (t === 'aur' || t === 'and' || t === 'phir' || t === 'fir' || t === '.' || t === 'tatha') {
      if (cur.length) clauses.push(cur);
      cur = [];
    } else cur.push(t);
  }
  if (cur.length) clauses.push(cur);
  // Merge fragments that carry no number into the previous clause
  // ("Ramesh aur Mohan" style splits are rare; "500 ka maal aur 200 ka" are not)
  const merged = [];
  for (const c of clauses) {
    const hasNum = findNumbers(c).length > 0;
    if (!hasNum && merged.length) merged[merged.length - 1] = merged[merged.length - 1].concat(c);
    else merged.push(c);
  }
  // A leading clause with no number gets merged forward ("Ramesh aur 500 udhar...")
  if (merged.length > 1 && findNumbers(merged[0]).length === 0) {
    merged[1] = merged[0].concat(merged[1]);
    merged.shift();
  }
  return merged;
}

// ------------------------------------------------------------ main entry

/**
 * @param {string} rawText transcript
 * @param {{customers:any[], products:any[], context?:{pending?:any,lastCustomerId?:string}, today?:string}} env
 */
export function parseUtterance(rawText, env) {
  const today = env.today || istDate();
  const { text, tokens, devanagari } = normalize(rawText);
  const base = { raw: rawText, normalized: text, script: devanagari ? 'devanagari' : 'latin' };
  if (!tokens.length) return { ...base, kind: 'empty' };

  const ctx = env.context || {};

  // 1. Short commands while a card is waiting
  if (tokens.length <= 5 && ctx.pending) {
    if (RE.cancel.test(text) && !findNumbers(tokens).length) return { ...base, kind: 'command', command: 'cancel' };
    if (RE.confirm.test(text) && !findNumbers(tokens).length) return { ...base, kind: 'command', command: 'confirm' };
  }
  if (RE.undo.test(text)) return { ...base, kind: 'command', command: 'undo_last' };

  // 2. Filling in a missing field on the pending card
  if (ctx.pending && tokens.length <= 6 && !RE.question.test(text)) {
    const fill = tryFill(tokens, text, ctx.pending, env);
    if (fill) return { ...base, kind: 'fill', fill };
  }

  // 3. Questions about the shop
  if (RE.question.test(text)) {
    return { ...base, kind: 'query', query: parseQuery(tokens, text, env, today) };
  }

  // 4a. Whole-utterance patterns that clause splitting would break apart
  const whole = parseWhole(tokens, env, today, ctx);
  if (whole) return { ...base, kind: 'proposals', proposals: whole };

  // 4b. Transactions (possibly several in one breath)
  const proposals = [];
  for (const clause of splitClauses(tokens)) {
    const p = parseClause(clause, env, today, ctx);
    if (p) proposals.push(p);
  }
  if (proposals.length) return { ...base, kind: 'proposals', proposals };
  return { ...base, kind: 'unknown' };
}

const PRONOUN = /\b(uska|uske|unka|unke|iska|iske|usne|unhone|usi|use|unko|usko|isko)\b/;

function resolvePerson(tokens, text, env, ctx, allowNew = true) {
  let c = findCustomer(tokens, env.customers, { allowNew });
  if (c.status === 'missing' && PRONOUN.test(text) && ctx.lastCustomerId) {
    const x = env.customers.find((k) => k.id === ctx.lastCustomerId);
    if (x) c = { status: 'matched', id: x.id, name: x.name, fromContext: true };
  }
  return c;
}

function amountsInOrder(tokens) {
  const { money, qty, loose } = classifyNumbers(tokens);
  const qStarts = new Set(qty.map((q) => q.start));
  return [...money, ...loose.filter((l) => !qStarts.has(l.start))].sort((a, b) => a.start - b.start);
}

// Patterns that span commas/clauses: partial payment and "pay later".
function parseWhole(tokens, env, today, ctx) {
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
  if (customer.status === 'new') out.push(issue('customer', 'customer_new', false));
  if (customer.status === 'matched' && customer.fuzzy) out.push(issue('customer', 'customer_fuzzy', false));
  return out;
}

function tryFill(tokens, text, pending, env) {
  const issues = new Set((pending.issues || []).filter((i) => i.blocking).map((i) => i.field));
  const fill = {};
  const n = parseLoneNumber(tokens);
  if (n != null && (issues.has('amount') || /^(nahi|nahin|no|galat)\b/.test(text))) fill.amount = n;
  if (issues.has('customer') && pending.customer?.status === 'ambiguous') {
    const cands = pending.customer.candidates || [];
    const ord = /\b(pehla|pahla|pehle|pahle|first|ek)\b/.test(text) ? 0 : /\b(dusra|dusre|second|do)\b/.test(text) ? 1 : -1;
    if (ord >= 0 && cands[ord]) fill.customer = cands[ord];
    else {
      const f = findCustomer(tokens, env.customers.filter((c) => cands.some((k) => k.id === c.id)), { allowNew: false });
      if (f.status === 'matched') fill.customer = { id: f.id, name: f.name };
    }
  } else if (issues.has('customer')) {
    const f = findCustomer(tokens, env.customers);
    if (f.status === 'matched' || f.status === 'new') fill.customer = f.status === 'new' ? { new_name: f.name } : { id: f.id, name: f.name };
    else if (tokens.length <= 2 && /^[a-z]{3,}$/.test(tokens[0]) && !NOT_NAMES.has(tokens[0])) {
      fill.customer = { new_name: tokens[0].charAt(0).toUpperCase() + tokens[0].slice(1) };
    }
  }
  if (issues.has('mode')) {
    if (RE.udhar.test(text) || /\b(baki|udhar)\b/.test(text)) fill.type = 'credit_sale';
    else if (RE.cashWord.test(text)) fill.type = 'cash_sale';
  }
  return Object.keys(fill).length ? fill : null;
}

function parseClause(tokens, env, today, ctx, { forceType } = {}) {
  const text = tokens.join(' ');
  const { money, qty, loose } = classifyNumbers(tokens);
  const product = findProduct(tokens, env.products);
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
  else if (settle || strongCollect || (isUdhar && (saysPurana || (hasNe && gives && !hasKo)))) type = 'collection';
  else if (isUdhar) type = 'credit_sale';
  // "Mohan ka 300 aa gaya" -> money from a customer arrived
  else if (knownPerson && RE.arrived.test(text) && !goods && !RE.stock.test(text)) type = 'collection';
  // "doodh wale ko 1500 diye" -> paying a supplier
  else if (hasKo && gives && RE.supplier.test(text) && !knownPerson) type = 'expense';
  // "Ramesh ko 500 ka maal de diya" -> goods went out; ask cash or udhaar
  else if (hasKo && gives && goods && knownPerson) { type = 'cash_sale'; modeUnclear = true; }
  else if (RE.leftover.test(text) && product && !money.length) type = 'stock_set';
  else if (RE.stock.test(text) || (RE.purchase.test(text) && (product || !EXPENSE_HINT.test(text)) && !RE.sale.test(text))) type = 'stock_purchase';
  else if (RE.expense.test(text) || EXPENSE_HINT.test(text)) type = 'expense';
  else if (RE.sale.test(text) || RE.cashWord.test(text)) type = 'cash_sale';
  else if (hasNe && gives) type = 'collection';
  else if (takes && (hasNe || hasKo)) { type = 'cash_sale'; modeUnclear = true; }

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
      type: null, amount: pickAmount(money, loose).value, business_date: date.date,
      date_label: dateLabel(date.date, today), customer: findCustomer(tokens, env.customers),
      issues: [issue('type', 'type_unclear', true)], text,
    };
  }

  if (type === 'stock_set') {
    const q = qty[0] || loose[0];
    return {
      type: 'stock_set', product, quantity: q?.value ?? null, unit: q?.unit || product?.unit || null,
      business_date: today, date_label: dateLabel(today, today),
      issues: q ? [] : [issue('quantity', 'quantity_missing', true)], text,
    };
  }

  // Stock arrival with quantity but no rupee amount: inventory update, amount optional
  const looseMoney = loose.filter((l) => !qty.length || l.start !== qty[0].start);
  const issues = [];
  let amt;
  const allAmounts = [...money, ...looseMoney].sort((a, b) => a.start - b.start);
  const distinct = [...new Set(allAmounts.map((x) => x.value))];
  if (distinct.length > 1 && /\b(nahi|nahin|no|matlab|sorry|galat|not)\b/.test(text)) {
    // Self-correction: "500 nahi 600" -> 600, shown to the user as a correction
    amt = { value: allAmounts[allAmounts.length - 1].value };
    issues.push(issue('amount', 'amount_corrected', false, { from: allAmounts[0].value }));
  } else if (distinct.length > 1) {
    amt = { value: null, ambiguous: true, options: distinct };
  } else {
    amt = pickAmount(money, looseMoney);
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
    if (customer.status === 'new') issues.push(issue('customer', 'customer_new', false));
    if (customer.status === 'matched' && customer.fuzzy) issues.push(issue('customer', 'customer_fuzzy', false));
  }
  if (date.explicit && date.date !== today) issues.push(issue('date', 'date_past', false));

  let category = null;
  if (type === 'expense') category = (EXPENSE_CATS.find(([, r]) => r.test(text)) || ['other'])[0];
  if (type === 'stock_purchase') category = 'stock';

  return {
    type, amount: amt.value, customer, product, quantity: qty[0]?.value ?? null, unit: qty[0]?.unit ?? null,
    category, payment_mode: type === 'credit_sale' ? 'credit' : (/\b(upi|paytm|phonepe|gpay|online)\b/.test(text) ? 'upi' : 'cash'),
    ...(fullSettle ? { fullSettle: true } : {}),
    business_date: date.date, date_label: dateLabel(date.date, today), issues, text,
  };
}

function pickAmount(money, loose) {
  if (money.length === 1) return { value: money[0].value };
  if (money.length > 1) {
    // "500 ka samaan, 500 rupaye" -> same value twice is fine
    const vals = [...new Set(money.map((m) => m.value))];
    if (vals.length === 1) return { value: vals[0] };
    return { value: null, ambiguous: true, options: vals };
  }
  if (loose.length === 1) return { value: loose[0].value };
  if (loose.length > 1) return { value: null, ambiguous: true, options: [...new Set(loose.map((l) => l.value))] };
  return { value: null };
}

const ISSUE_TEXT = {
  amount_missing: { hi: 'कितने रुपये? रकम साफ़ सुनाई नहीं दी।', hinglish: 'Kitne rupaye? Amount saaf sunai nahi diya.', en: 'How much? I did not catch the amount.' },
  amount_ambiguous: { hi: 'एक से ज़्यादा रकम सुनाई दी — कौन सी सही है?', hinglish: 'Ek se zyada amount sunai diye — kaunsa sahi hai?', en: 'I heard more than one amount — which one is right?' },
  customer_missing: { hi: 'किस ग्राहक का? नाम बताइए।', hinglish: 'Kis customer ka? Naam bataiye.', en: 'Which customer? Please say the name.' },
  customer_ambiguous: { hi: 'इस नाम के एक से ज़्यादा ग्राहक हैं — कौन से?', hinglish: 'Is naam ke ek se zyada customer hain — kaun se?', en: 'More than one customer has this name — which one?' },
  customer_new: { hi: 'यह नया ग्राहक है — खाता नया खुलेगा।', hinglish: 'Yeh naya customer hai — naya khata khulega.', en: 'New customer — a new khata will be opened.' },
  customer_fuzzy: { hi: 'नाम मिलता-जुलता लगा — एक बार देख लीजिए।', hinglish: 'Naam milta-julta laga — ek baar check kar lijiye.', en: 'Name was a close match — please check.' },
  mode_unclear: { hi: 'नकद दिया या उधार?', hinglish: 'Cash mein ya udhaar?', en: 'Was it cash or credit (udhaar)?' },
  type_unclear: { hi: 'यह बिक्री है, उधार, वसूली या खर्चा?', hinglish: 'Yeh sale hai, udhaar, vasooli ya kharcha?', en: 'Is this a sale, credit, collection or expense?' },
  date_past: { hi: 'तारीख़: पिछला दिन — देख लीजिए।', hinglish: 'Date pichla din hai — check kar lijiye.', en: 'This is for an earlier date — please check.' },
  split_partial: { hi: 'कुछ पैसे अभी दिए, बाकी उधार में लिखा।', hinglish: 'Kuch paise abhi diye, baaki udhaar mein likha.', en: 'Part paid now, the rest goes on credit.' },
  full_settle: { hi: 'पूरा बाकी चुकाया — पूरी रकम ली।', hinglish: 'Poora baaki chukaya — poori rakam li.', en: 'Full balance settled — using the whole amount owed.' },
  amount_corrected: { hi: 'आपने रकम सुधारी — आख़िरी बताई रकम ली है।', hinglish: 'Aapne amount sudhaara — aakhri bataya amount liya hai.', en: 'You corrected yourself — using the last amount you said.' },
  quantity_missing: { hi: 'कितनी मात्रा?', hinglish: 'Kitni quantity?', en: 'What quantity?' },
};

function issue(field, code, blocking, extra = {}) {
  return { field, code, blocking, message: ISSUE_TEXT[code], ...extra };
}

// ------------------------------------------------------------ queries

function periodOf(text, today) {
  if (/\b(is hafte|hafte|hafta|week|saptah|7 din)\b/.test(text)) return { key: 'week', from: addDays(today, -6), to: today };
  if (/\b(is mahine|mahine|mahina|month)\b/.test(text)) return { key: 'month', from: addDays(today, -29), to: today };
  if (/\b(kal|yesterday)\b/.test(text) && !/\b(aj|today)\b/.test(text)) {
    const y = addDays(today, -1);
    return { key: 'yesterday', from: y, to: y };
  }
  return { key: 'today', from: today, to: today };
}

function parseQuery(tokens, text, env, today) {
  const period = periodOf(text, today);
  const ctx = env.context || {};
  const cust = findCustomer(tokens, env.customers, { allowNew: false });
  const pron = /\b(uska|uske|unka|unke|iska|iske|inka)\b/.test(text);
  const product = findProduct(tokens, env.products);
  const aboutCredit = /\b(udhar|udhari|baki|bakaya|dena|dene|lena|lene|hisab|khata|balance|outstanding|owe)\b/.test(text);

  if (/\b(kal)\b/.test(text) && /\b(aj)\b/.test(text) || /\b(compar\w*|mukabl\w*|tulna|banam|vs)\b/.test(text) || /\bkal se (jyada|jada|kam|kitn\w*|behtar|acha)\b/.test(text)) {
    return { intent: 'compare_yesterday', period };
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
  if (product && /\b(kitn\w*|bach\w*|stock|hai)\b/.test(text)) return { intent: 'product_stock', product };
  if (/\b(udhar|baki)\b/.test(text)) return { intent: 'total_outstanding' };
  if (/\b(cash|nakad|galle|haath me)\b/.test(text)) return { intent: 'cash_in', period };
  if (/\b(sale|bikri|bik|kamai|gala|gale|bech|dhanda|sales|vikri)\w*/.test(text)) {
    const mode = /\b(upi|paytm|phonepe|gpay|online)\b/.test(text) ? 'upi' : /\b(cash|nakad|nagad)\b/.test(text) ? 'cash' : undefined;
    return { intent: 'sales', period, ...(mode ? { mode } : {}) };
  }
  if (/\b(hisab|summary|report|closing|din ka|band|pura)\b/.test(text)) return { intent: 'daily_summary', period };
  if (cust.status === 'matched') return { intent: 'customer_balance', customer: cust };
  // Honest fallback: do not dump a summary for a question we did not understand
  return { intent: 'unknown_question' };
}
