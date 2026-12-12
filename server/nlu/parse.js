// Samajh ("understanding"): Munshi's rules engine. Deterministic intent + entity extraction
// for shopkeeper speech; no model, no network, about a millisecond per sentence.
// Input: transcript text (Hindi in Devanagari, Hinglish, simple English).
// Output: structured *proposals*. Nothing here writes to the ledger; every
// proposal goes to a confirmation card and then through ledger.validateEntry.

import { transliterate, skeleton, hasDevanagari } from './translit.js';
import { findNumbers, MONEY_AFTER, UNITS, parseLoneNumber, devanagariNumbers, wordValue } from './numbers.js';
import { istDate, addDays, dateLabel } from '../time.js';

// ----------------------------------------------------------------- helpers

const FILLERS = /\b(umm+|hmm+|uh+|accha|achha|acha|arre|are|bhai sahab|bhaiya|ji haan|toh|to|na|yaar|matlab|basically|please|plij)\b/g;

export function normalize(text) {
  // Gujarati letters (speech-to-text sometimes switches script) sit 0x180 after their Devanagari twins
  let s = String(text || '').normalize('NFC').replace(/[\u0A80-\u0AFF]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x180));
  const devanagari = hasDevanagari(s);
  s = s.replace(/(\d),(?=\d)/g, '$1'); // 4,500 -> 4500
  s = s.replace(/₹\s*/g, ' rs ').replace(/\b(rs|inr)\.\s*/gi, ' rs ').replace(/(\d)\s*\/-/g, '$1 rs ').replace(/(\d)\s*(rs|rupees?|k)\b/gi, '$1 $2');
  s = s.replace(/(\d)(kg|kilo|g|gm|l|ltr)\b/gi, '$1 $2');
  if (devanagari) s = devanagariNumbers(s.replace(/[।॥]/g, ' . '));
  s = transliterate(s);
  // a full stop is a token of its own ("41." -> "41 ."), a decimal point is not ("4.5")
  s = skeleton(s.replace(/[।,!;:]/g, ' . ').replace(/\.(?!\d)/g, ' . '));
  s = s.replace(FILLERS, ' ').replace(/\s+/g, ' ').trim();
  s = s.replace(/\btol (do|dijiye|diya|diye)\b/g, 'diya'); // "tol do": weighed and given
  // "... bas", "... theek hai", "... ho gaya" at the end only close the sentence
  s = s.replace(/(\s|^)(bas( itna( hi)?)?|thik hai|ho gaya|bas itna)\s*$/, ' ').trim();
  // "ek kaam karo", "ek minute": a figure of speech, not the number one
  s = s.replace(/\bek (kam karo|kam kijiye|minat|minute|second|sekand)\b/g, ' ').replace(/\s+/g, ' ').trim();
  // speech-to-text repeats a word when the speaker stutters ("do do parle g", "10 10 packet")
  s = s.split(' ').filter((t, i, a) => t !== a[i - 1] || t === '.').join(' ');
  s = s.replace(/\byu pi ai\b/g, 'upi').replace(/\bji pe\b/g, 'gpay');
  s = s.split(' ').map((t) => VERB_FORM[t] || LOANS[t] || t).join(' ');
  s = quarterKilo(s);
  // "paav bhar", "kilo bhar": "bhar" only means "a full", the amount is already said
  s = s.replace(/\b(kilo|kg|gram|g|litre|litar|packet) bhar\b/g, '$1');
  return { text: s, tokens: s.split(' ').filter(Boolean), devanagari };
}

// "paav" is a quarter kilo: "ek paav cheeni" = 0.25 kg, "do paav" = 0.5 kg, "pav kilo" = 0.25 kg.
// Written as kilos so stock (kept in kg) and rates line up.
const PAAV_COUNT = { ek: 1, ak: 1, do: 2, tin: 3, char: 4, panch: 5, chhe: 6 };
function quarterKilo(s) {
  return s
    .replace(/\bpav kilo\b/g, '0.25 kilo')
    .replace(/\b(\d+(?:\.\d+)?|ek|ak|do|tin|char|panch|chhe) pav\b/g, (_, n) => `${(PAAV_COUNT[n] ?? Number(n)) * 0.25} kilo`)
    .replace(/\bpav\b(?= \w)/g, '0.25 kilo');
}

// Devanagari verb endings come out as "gae", "die": one spelling for the patterns below.
const VERB_FORM = { gae: 'gaye', gai: 'gayi', die: 'diye', lie: 'liye', kie: 'kiye', bheje: 'bheje', dene: 'dena', men: 'mein' }; // में -> men
// English words as speech-to-text writes them in Devanagari, after transliteration
// (कस्टमर -> kastamar, ऑटो -> oto, होलसेलर -> holselar): back to the English word
const LOANS = Object.fromEntries(Object.entries({
  kastamar: 'customer', litars: 'litres', litar: 'litre', oyal: 'oil', dajan: 'dozen', darjan: 'darjan', oto: 'auto',
  holselar: 'wholesaler', holseler: 'wholesaler', bot: 'bought', jipe: 'gpay', gugal: 'google', kyuar: 'qr', skain: 'scan',
  paikets: 'packets', paiket: 'packet', fenil: 'phenyl', finail: 'phenyl', fenail: 'phenyl', ilaychi: 'elaichi', panir: 'paneer', ped: 'paid', guds: 'goods', biskit: 'biscuit', bonvita: 'bournvita', bornvita: 'bournvita', bonvitta: 'bournvita', tuthpest: 'toothpaste',
  sel: 'sale', parchej: 'purchase', bil: 'bill', onlain: 'online', stak: 'stock', stok: 'stock', paket: 'packet',
}).map(([k, v]) => [k, skeleton(v)]));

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
chotu chhotu mandi dekho dekhiye suno suniye likho likhiye likh haan han ha accha acha theek thik arre are bhai bhaiya ok okay aj kal parso maine mene hamne humne main mai ham hum mera meri mere apna apne unhone usne isne inhone vo voh ye yeh
ek do tin char panch customer grahak kisi koi sab sabhi log dukan shop aur and ne ko se ka ki ke me mein par pe
rs rupaye rupay sale udhar udhari baki jama kharcha kharch stock mal saman samaan payment cash nakad upi paise paisa
uska uske unka unke iska iske total kitna kitni kitne kaun kis kya hua hui hai tha thi the din hafte mahine sir
bhaiya didi uncle aunty thok vholesaler vholsel supplier mohalle vale vala vali purana purane puraani naya nai subah sham shaam rat raat dopahar abhi
`.trim().split(/\s+/).map(skeleton));

// Everyday kirana goods (from a 110-item kirana list) that a shop may not have added yet.
// They are never customer names, and never a fuzzy match for a listed item ("achar" is not "arhar").
const GOODS = new Set(`
ghee ghi poha suji sooji rava maida rajma jeera jira dahi hing achar achaar papad kapoor kapur lobia dalia daliya
sabudana elaichi laung rai ajwain methi saunf besan vanaspati dalda chana moong masoor urad til
biscuit biskut bread makhan makkhan butter paneer cheese chips namkeen bhujia kurkure toffee chocolate jam rusk
toothpaste toothbrush brush manjan shampoo cream powder deo surf nirma detergent vim phenyl harpic agarbatti
diaper pad pads candle mombatti battery machis matchbox notebook pen kalam coffee bournvita horlicks juice frooti
pepsi coke thanda bisleri bottle dabba dibbi
`.trim().split(/\s+/).map((w) => skeleton(transliterate(w))));
for (const g of GOODS) NOT_NAMES.add(g);
for (const m of MONEY_AFTER) NOT_NAMES.add(m); // "30 रुपये का": rupye is not a person
// "chana dal", "til ka tel", "nariyal tel": a kind of the item, so not the shop's own dal or oil
const GENERIC_ITEM = new Set(['dal', 'tel', 'oil'].map(skeleton));
const QUALIFIER = new Set('chana moong mung masoor urad til nariyal coconut mungfali sunflower refined soyabean soybean kabuli kali lal kala'.split(' ').map(skeleton));
const qualified = (tokens, j, k) => GENERIC_ITEM.has(k) && QUALIFIER.has(tokens[j - 1]);

const STOP_AFTER_NAME = new Set(['ne', 'ko', 'se', 'ka', 'ki', 'ke', 'ji', 'bhai', 'bhaiya', 'didi', 'amma', 'chacha', 'sahab', 'uncle', 'aunty', 'ji.']);
// Numbers followed by these are counts, not rupees ("12 customer aaye")
const COUNT_WORDS = new Set(['customer', 'customers', 'grahak', 'log', 'logon', 'bar', 'din', 'ghante', 'ghanta', 'minute', 'admi', 'banda', 'bande',
  'tarikh', 'tarik', 'tarkh', 'date', 'hafte', 'hafta', 'mahine', 'mahina', 'saptah']);

// ----------------------------------------------------------- vocabularies

// How people say a payment mode, as skeleton() spells it (पेटीएम -> petim, यूपीआई -> yupiai).
const UPI_WORDS = 'upi|yupiai|paytm|petim|phonepe|fonepe|fonpe|fone pe|gpay|gugle pay|online|onlain|scan|qr';
const CASH_WORDS = 'cash|kaish|nakad|nakd|nagad|naqad';
const UPI_RE = new RegExp(`\\b(${UPI_WORDS})\\b`);
const CASH_RE = new RegExp(`\\b(${CASH_WORDS})\\b`);

const RE = {
  question: /(\bkitn[aie]\b|\bkaun\b|\bkis\b|\bkin\b|\bkisk[aie]\b|\bkisne\b|\bkisko\b|\bkise\b|\bkisse\b|\bkab\b|\bkaise\b|\bkaisa\b|\bkaisi\b|\bkyun\b|\bkya\s*\??$|\b(hai|hui|hua|tha|thi) kya\b|\bkamaya\b|\bkya bik\w*|\byad dila\w*|\bkya\b.*\b(hai|hua|hui|he)\b|\bbata(o|ye|iye|na|vo)?\b|\bdikha(o|iye)?\b|\bhov much\b|\bhov many\b|\bvho\b|\bvhich\b|\bvhat\b|\?|\bkitne\b|\bsummary\b|\breport\b|\bhisab (batao|do|dikhao)\b)/,
  udhar: /\b(udhar|udhari|udhaari|credit|khate me (likh|dal)|khata me|likh (do|lo|diya|liya)|baki me|bake me)\b/,
  collectStrong: /\b(vapas|lauta|lautay|lautaye|chuka|chukay|chukaya|chukaye|jama (kar|kiy|kiye|kiya|hu|ho|karva)|payment (aa|aya|aye|mila|mil|kiya|kar|de|di|diya)|paise (aa|aye|aya|mile|mila|diye|de diy|lauta)|mil gay[ae]?|received|paid back|got [\w ]{0,12}back|back from|repaid|returned|cleared|vasul|vasuli|clear kar)\w*/,
  purana: /\b(purana|purane|purani|pichla|pichle|baki ke|bakaya)\b/,
  giveVerb: /\b(diye|de diy\w*|de gay\w*|diya|de dia|bhej\w*|de di|di)\b/,
  takeVerb: /\b(liya|liye|li|le gay\w*|le liy\w*|lekar|le ke|kharida|kharidi|kharide)\b/,
  cashWord: new RegExp(`\\b(${CASH_WORDS}|${UPI_WORDS})\\b`),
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
  purchase: /\b(kharid\w*|mangva\w*|manga\w*|mangav\w*|purchase\w*|bought|bharva\w*|aya|a gaya|ayi|agaya|thok se|thok me|mandi se|vholesaler|vholsel)\b/,
  // "aaye" is also people arriving ("12 customer aaye"): stock only when an item is named
  arrivedItems: /\b(aye|ae|a gaye|arived|came in)\b/,
  finished: /\b(khatam|khatm|khtam|nahi bacha|nahin bacha|out of stock|sold out|finished|khali)\b/,
  expense: /\b(kharch\w*|expense\w*|spent|bil|bhara|chukaya bil)\b/,
  leftover: /\b(bach[aeiy]*|bachi|rah gay\w*|reh gay\w*|bacha hai|left|remaining|shelf par)\b/,
  confirm: /^(ha|han|haan|hanji|haji|ji ha|ji han|thik hai|thik he|tik hai|sahi hai|sahi he|bilkul|ok|okay|yes|confirm|save|save kar(o| do|iye)|kar do|likh do|darj kar(o| do)|done|ho gaya|haan save karo|ha save karo)\b/,
  cancel: /^(nahi|nahin|na|no|cancel|mat kar(o)?|rahne do|rehne do|chhodo|chodo|chod do|galat hai|galat|ruko|stop|band karo)\b/,
  undo: /\b(undo|last (vala|wala|entry) (hatao|cancel|galat)|pichla (hatao|cancel|galat)|abhi vala (hatao|galat)|galti ho gayi|galat entry)\b/,
};

const EXPENSE_CATS = [
  ['transport', /\b(bhada|bhade|transport|auto|riksha|rickshav|tempo|gadi|petrol|diesel|dijal|truck)\b/],
  ['rent', /\b(kiraya|kiraye|kiraa?ya|rent|bhada dukan)\b/],
  // patterns are matched against skeleton() text: "bill" is "bil", "staff" is "staf"
  ['electricity', /\b(bijli|light bil|electricity|curent bil)\b/],
  ['salary', /\b(salary|tankhah|tankhvah|tanakhvah|tanka|pagar|majduri|majdur|dihadi|dihari|ladke ko|helper|helpar|naukar|staf)\b/],
  ['chai-nashta', /\b(chai|nashta|nasta|khana|lunch|samosa|tea)\b/],
  ['repair', /\b(repair|maramat|mistri|thik karvaya)\b/],
  ['packaging', /\b(thaili|thaile|polythene|polithin|packing|cary bags?|kagaj|lifafa)\b/],
  ['phone-internet', /\b(recharge|richarj|internet|vifi|fone bil|mobile|mobail)\b/],
];
const EXPENSE_HINT = new RegExp(EXPENSE_CATS.map(([, r]) => r.source).join('|'));
// "chai nashta" is tea and snacks for the shop, not the tea packets on the shelf
const SNACKS = /\b(nashta|nasta|chai pani|snacks)\b/;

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
        // "ek bonvita ka dabba": a count before it or a pack after it makes it goods, not a person
        if (i > 0 && (tokens[i - 1] in COUNT || /^\d+$/.test(tokens[i - 1]))) continue;
        if (/^k[aei]$/.test(tokens[i + 1]) && tokens[i + 2] in UNITS) continue;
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
      if (k.includes(' ') ? text.includes(' ' + k + ' ') : tokens.some((t, j) => !qualified(tokens, j, k) && (t === k || (k.length >= 5 && !GOODS.has(t) && similar(t, k))))) {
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

// ------------------------------------------------------- pay-by date

const WEEKDAYS = [
  /\b(ravivar|itvar|etvar|sunday)\b/, /\b(somvar|monday)\b/, /\b(mangalvar|mangal|tuesday)\b/, /\b(budhvar|budh|wednesday)\b/,
  /\b(guruvar|brihaspativar|thursday)\b/, /\b(shukravar|sukravar|friday)\b/, /\b(shanivar|sanivar|saturday)\b/,
];
const WILL_PAY = /\b(dega|degi|denge|dengi|dunga|dungi|chukaega|chukayega|chukaegi|chukaenge|lauta\w*|jama kar\w*|ayega|ayegi|dena|pay)\b/;

/**
 * When udhaar will be paid back, from "kal dega", "agle hafte", "10 din mein", "15 tarikh ko",
 * "somvar ko", "mahine ke end tak". Returns IST YYYY-MM-DD or null. Never before tomorrow.
 */
export function findDueDate(tokens, today) {
  const text = tokens.join(' ');
  if (!WILL_PAY.test(text) && !/\b(tak|tk|by|till|until|ko)\b/.test(text)) return null;
  const [y, m, d] = today.split('-').map(Number);
  if (/\bkal\b/.test(text) && WILL_PAY.test(text)) return addDays(today, 1);
  if (/\bparso\b/.test(text) && WILL_PAY.test(text)) return addDays(today, 2);
  if (/\b(agle|next) (hafte|hafta|week|saptah)\b/.test(text)) return addDays(today, 7);
  if (/\b(mahine|month)\b[\w\s]{0,6}\b(end|akhir|akhiri|ant)\b/.test(text)) {
    return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  }
  if (/\b(agle|next) (mahine|mahina|month)\b/.test(text)) return addDays(today, 30);
  for (const sp of findNumbers(tokens)) {
    const next = tokens[sp.end];
    const after = tokens[sp.end + 1] || '';
    if (next === 'din' && /^(me|mein|mai|bad|baad|ke|tak|andar)$/.test(after) && sp.value >= 1 && sp.value <= 365) return addDays(today, sp.value);
    if (/^(hafte|hafta|saptah)$/.test(next) && /^(me|mein|mai|bad|baad|ke|tak)$/.test(after) && sp.value >= 1 && sp.value <= 52) return addDays(today, sp.value * 7);
    if (/^(tarikh|tarik|tarkh|date)$/.test(next) && Number.isInteger(sp.value) && sp.value >= 1 && sp.value <= 31) {
      const dim = (yy, mm) => new Date(Date.UTC(yy, mm, 0)).getUTCDate();
      let yy = y, mm = sp.value > d ? m : m + 1;
      if (mm > 12) { mm = 1; yy += 1; }
      const day = Math.min(sp.value, dim(yy, mm));
      return `${yy}-${String(mm).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  const wd = WEEKDAYS.findIndex((re) => re.test(text));
  if (wd >= 0) {
    const now = new Date(`${today}T12:00:00Z`).getUTCDay();
    return addDays(today, ((wd - now + 7) % 7) || 7);
  }
  return null;
}

// ---------------------------------------------------------- supplier

const SUPPLIER_WORD = /^(traders?|agency|agencies|distributors?|suppliers?|stores?|enterprises?|mart|bhandar|wholesale|wale|wala|vale|vala)$/i;

/** "Agarwal Traders se maal aaya", "doodh wale ko 1500 diye" -> "Agarwal Traders", "Doodh wale". Read from the spoken text. */
export function findSupplier(raw) {
  const words = String(raw || '').replace(/[।,.!?;:]/g, ' ').split(/\s+/).filter(Boolean);
  for (let i = 1; i < words.length; i++) {
    if (!SUPPLIER_WORD.test(words[i])) continue;
    const name = [];
    for (let j = i - 1; j >= 0 && name.length < 2; j--) {
      const w = words[j];
      const k = skeleton(transliterate(w.toLowerCase()));
      if (/\d/.test(w) || NOT_NAMES.has(k) || k in UNITS || MONEY_AFTER.has(k) || STOP_AFTER_NAME.has(k)) break;
      name.unshift(w);
    }
    if (!name.length) continue;
    const word = /^(vale|vala)$/i.test(words[i]) ? 'wale' : words[i].toLowerCase();
    const label = [...name, word].join(' ');
    return label.charAt(0).toUpperCase() + label.slice(1).replace(/\b(traders?|agency|agencies|distributors?|suppliers?|stores?|enterprises?|mart|bhandar|wholesale)\b/gi, (m) => m.charAt(0).toUpperCase() + m.slice(1));
  }
  return null;
}

// ---------------------------------------------------- rates and bills

const RATE_LINK = new Set(['rupaye', 'rupay', 'rupe', 'rupye', 'rupis', 'rupiya', 'rupaya', 'rupya', 'rs', 'ka', 'ke', 'ki', 'per', 'prati', 'pr', 'vala', 'vale', 'vali', 'bhav']);

/** "45 rupaye kilo", "45 ka kilo", "₹45 per kg": a price per unit, not a total. */
function rateSpans(tokens, spans) {
  const out = [];
  for (const sp of spans) {
    let j = sp.end;
    let linked = 0;
    while (j < tokens.length && RATE_LINK.has(tokens[j]) && linked < 3) { j++; linked++; }
    if (tokens[j] === 'ek' || tokens[j] === '1') j++;
    if (linked && tokens[j] in UNITS) out.push({ ...sp, unit: UNITS[tokens[j]], end: j + 1 });
  }
  return out;
}

const ITEM_STOP = new Set(['aur', 'hue', 'hua', 'hui', 'hote', 'hota', 'lagenge', 'lage', 'bane', 'bana', 'and', 'ka', 'ke', 'ki', 'ne', 'ko', 'se', 'me', 'mein', 'mai', 'li', 'liya', 'liye', 'diya', 'diye', 'de', 'di',
  'udhar', 'cash', 'nakad', 'upi', 'online', 'baki', 'khate', 'khata', 'likh', 'do', 'dena', 'dega', 'degi', 'bika', 'biki', 'bike', 'becha', 'bechi',
  'aya', 'ayi', 'aye', 'mila', 'kharida', 'kharidi', 'mal', 'saman', 'sauda', 'rs', 'rupaye', 'rupay', 'rupye', 'rupis', 'for', 'tha', 'thi', 'the', 'hai', 'he', 'ho', 'gaya', 'gayi', '.']);

function aliasEnd(p, tokens, i) {
  let best = -1;
  for (const k of [p.name, ...(p.aliases || [])].map((a) => skeleton(transliterate(a)).trim())) {
    if (!k) continue;
    const parts = k.split(/\s+/);
    if (parts.length === 1 && qualified(tokens, i, parts[0])) continue;
    if (parts.every((w, n) => tokens[i + n] === w || (parts.length === 1 && w.length >= 5 && !GOODS.has(tokens[i + n]) && similar(tokens[i + n] || '', w)))) best = Math.max(best, i + parts.length);
  }
  return best;
}

/** The item named at tokens[i], taking every word of it: "sarson tel" and "arhar dal" are one item. */
function productAt(tokens, i, products) {
  for (const p of products) {
    let end = aliasEnd(p, tokens, i);
    if (end < 0) continue;
    for (let more = aliasEnd(p, tokens, end); more > end; more = aliasEnd(p, tokens, end)) end = more;
    return { product: { id: p.id, name: p.name, unit: p.unit }, end, start: i };
  }
  return null;
}

/** Where the first named item sits in the sentence. */
function productSpan(tokens, products) {
  for (let i = 0; i < tokens.length; i++) {
    const hit = productAt(tokens, i, products);
    if (hit) return hit;
  }
  return null;
}

/**
 * Bill lines in one sentence: "2 kilo cheeni 90 ka aur 1 packet chai patti 60" or
 * "atta 4 kilo 180, besan 2 kilo 120". Each line needs a price (an amount, or a rate
 * with a quantity), otherwise null and the sentence is read the old way.
 */
export function findItems(tokens, products, customers = []) {
  const spans = findNumbers(tokens);
  const qty = spans.filter((sp) => tokens[sp.end] in UNITS).map((sp) => ({ ...sp, unit: UNITS[tokens[sp.end]], end: sp.end + 1 }));
  const rates = rateSpans(tokens, spans.filter((sp) => !qty.some((q) => q.start === sp.start)));
  const used = new Set([...qty, ...rates].map((x) => x.start));
  const prices = spans.filter((sp) => !used.has(sp.start) && !COUNT_WORDS.has(tokens[sp.end]));

  // anchors: a known product, or an unknown word right after a quantity ("5 kilo besan"), or an
  // item not in the list yet that opens a line with its count or its price ("ek parle g",
  // "parle g 10") — these only count when the bill also has a known item or a count
  const SEP = new Set(['aur', 'and', 'tatha', 'phir', 'fir', '.']); // '.' is a spoken comma
  const word = (t) => /^[a-z]{3,}$/.test(t || '') && !ITEM_STOP.has(t) && (!NOT_NAMES.has(t) || GOODS.has(t)) && !(t in UNITS) && !(t in COUNT)
    && !MONEY_AFTER.has(t) && !MODE_WORD.test(t) && !findNumbers([t]).length;
  const num = (t) => t in COUNT || /^\d+(\.\d+)?$/.test(t || '');
  const lines = [];
  for (let i = 0; i < tokens.length; i++) {
    const hit = productAt(tokens, i, products);
    if (hit) { lines.push({ start: i, end: hit.end, product: hit.product, name: hit.product.name }); i = hit.end - 1; continue; }
    const q = qty.find((x) => x.end === i);
    if (q && /^[a-z]{3,}$/.test(tokens[i]) && !ITEM_STOP.has(tokens[i]) && (!NOT_NAMES.has(tokens[i]) || GOODS.has(tokens[i])) && !(tokens[i] in UNITS)) {
      lines.push({ start: i, end: i + 1, product: null, name: tokens[i].charAt(0).toUpperCase() + tokens[i].slice(1) });
      continue;
    }
    if (!word(tokens[i])) continue;
    const counted = i > 0 && num(tokens[i - 1]) && (i === 1 || SEP.has(tokens[i - 2]));
    const opens = i === 0 || SEP.has(tokens[i - 1]);
    let end = i + 1;
    if (/^[a-z]$/.test(tokens[end] || '') || (word(tokens[end]) && !productAt(tokens, end, products))) end++; // "parle g", "surf excel"
    // "parle g 10": the number is its price only when the line ends there ("purchased 6 salt",
    // "dekho 2.5 kg rice": the number belongs to what follows)
    const after = tokens[end + 1];
    const priced = opens && /^\d/.test(tokens[end] || '') && !qty.some((x) => x.start === end)
      && (after == null || SEP.has(after) || MONEY_AFTER.has(after) || MODE_WORD.test(after));
    // "aur jeera paav bhar": a new item followed by its quantity
    // (and the quantity ends the line: in "bought 10 packets parle g" it belongs to what follows)
    const sq = qty.find((x) => x.start === end);
    const sized = opens && sq && (sq.end >= tokens.length || SEP.has(tokens[sq.end]));
    if (!counted && !priced && !sized) continue;
    const ws = tokens.slice(i, end);
    // a customer ("Ramesh 200") or a person word before ne/ko/se is not an item
    if (STOP_AFTER_NAME.has(tokens[end]) || findCustomer(ws, customers).status === 'matched') { i = end - 1; continue; }
    lines.push({ start: i, end, product: null, name: ws.map((t) => t.charAt(0).toUpperCase() + t.slice(1)).join(' '), loose: !sized }); // a kilo/gram says goods, not a person
    i = end - 1;
  }
  // an unknown word just before a known item describes it ("mustard oil"): not a line of its own
  for (let n = lines.length - 2; n >= 0; n--) {
    if (!lines[n].product && lines[n + 1].product && lines[n].end === lines[n + 1].start) {
      lines[n + 1].start = lines[n].start;
      lines.splice(n, 1);
    }
  }
  if (lines.length < 2) return null;
  // "Ramesh 200, Mohan 300" is not a bill: loose names need a known item or a count beside them
  if (lines.every((L) => L.loose) && !lines.every((L) => L.start > 0 && num(tokens[L.start - 1]))) return null;
  // "aur 1 Maggi": a bare number that opens a line is how many, not a price
  for (const [n, L] of lines.entries()) {
    // "2 kilo cheeni 1 maggi" (no comma, as speech comes): a small whole number between an item
    // that already has its quantity and the next item is that item's count, not a price
    const P = lines[n - 1];
    const sized = P && (P.count != null || qty.some((x) => x.end <= P.start && P.start - x.end <= 1));
    const c = prices.find((sp) => sp.end === L.start && (sp.start === 0 || SEP.has(tokens[sp.start - 1])
      || (sized && sp.start === P.end && Number.isInteger(sp.value) && sp.value >= 1 && sp.value <= 12)));
    if (c && !qty.some((x) => x.end === L.start)) { L.count = c.value; prices.splice(prices.indexOf(c), 1); }
    // "do Maggi": a count word that is not read as a number on its own ("do" is also "give")
    else if (!c && L.start > 0 && tokens[L.start - 1] in COUNT && (L.start === 1 || SEP.has(tokens[L.start - 2]))) L.count = COUNT[tokens[L.start - 1]];
  }
  for (let n = 0; n < lines.length; n++) {
    const L = lines[n];
    const lo = n ? lines[n - 1].end : 0;
    const hi = n + 1 < lines.length ? lines[n + 1].start : tokens.length;
    const q = qty.find((x) => x.end <= L.start && x.start >= lo && L.start - x.end <= 1 && !SEP.has(tokens[x.end])) || qty.find((x) => x.start >= L.end && x.start - L.end <= 1 && x.end <= hi && !SEP.has(tokens[L.end])); // "maggi, 1 kilo dal": that kilo is the dal's
    if (q) { L.quantity = q.value; L.unit = q.unit; } else if (L.count != null) L.quantity = L.count;
    // the quantity of the next line belongs to it, so stop before it
    const nextQ = n + 1 < lines.length ? qty.find((x) => x.end <= lines[n + 1].start && lines[n + 1].start - x.end <= 1 && x.start >= L.end) : null;
    const stop = nextQ ? nextQ.start : hi;
    const r = rates.find((x) => x.start >= L.end && x.start < stop);
    const a = prices.find((x) => x.start >= L.end && x.start < stop && (!q || x.start !== q.start));
    if (a) { L.amount = a.value; L.amountSpan = a; }
    if (r) L.rate = r.value;
    if (L.amount == null && L.rate != null && L.quantity) L.amount = Math.round(L.rate * L.quantity * 100) / 100;
  }
  // "2 kilo cheeni aur 1 Maggi, 110 rupaye": one price after the last line is the bill total
  let total = null;
  // "2 kilo cheeni 1 maggi": items with no price said at all; their prices are filled or asked later
  const unpriced = lines.every((L) => L.amount == null && L.rate == null) && !prices.length;
  if (!unpriced && lines.some((L) => L.amount == null)) {
    const last = lines[lines.length - 1];
    const onlyLast = lines.every((L) => L === last || (L.amount == null && L.rate == null));
    // "..., 1 kilo toor dal 160": a measured item with its price right after it is that item's price
    const ownPrice = last.amountSpan && last.unit != null && !tokens.slice(last.end, last.amountSpan.start).some((t) => SEP.has(t));
    if (onlyLast && last.amountSpan && last.rate == null && prices[prices.length - 1] === last.amountSpan && !ownPrice) {
      total = last.amount;
      last.amount = null;
    } else {
      // some lines priced, some not ("2 kilo cheeni 1 maggi, 1 kilo toor dal 160"): each price
      // stays on its line and the rest are filled from usual prices or asked
      if (!prices.every((sp) => lines.some((L) => L.amountSpan === sp)) || !lines.some((L) => L.product)) return null;
    }
  }
  for (const L of lines) if (L.amount != null && L.rate == null && L.quantity) L.rate = Math.round((L.amount / L.quantity) * 100) / 100;
  const out = lines.map(({ product, name, quantity = null, unit = null, rate = null, amount = null }) => ({ product, name, quantity, unit, rate, amount }));
  out.total = total;
  return out;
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
    // "ek dozen ande" is 12 eggs
    if (next in UNITS) qty.push(UNITS[next] === 'dozen' ? { ...sp, value: sp.value * 12, unit: 'piece' } : { ...sp, unit: UNITS[next] });
    // "5 ₹600" reads "5 rs 600": that rs belongs to the 600
    else if (prev === 'rs' || (MONEY_AFTER.has(next) && !(next === 'rs' && /^\d/.test(tokens[sp.end + 1] || '')))) money.push(sp);
    else loose.push(sp);
  }
  return { money, qty, loose };
}

// ------------------------------------------------------------ clauses

function splitClauses(tokens, products = null) {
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
  // "cheeni do kilo tol do, 90 hue", "kali mirch 50 gram, 60 online": the tail only says the price (and how)
  const TAIL = new Set(['hue', 'hua', 'huye', 'hui', 'le', 'lo', 'lelo', 'de', 'do', 'dena', 'dedo', 'diye', 'ka', 'ke', 'ki', 'total', 'bas', 'kul', 'mila', 'mile', 'lagega', 'lage', 'bane', 'bana', 'se', 'me', 'mein', 'pe', 'par']);
  for (let n = clauses.length - 1; n > 0; n--) {
    const c = clauses[n];
    const nums = findNumbers(c);
    const covered = new Set(nums.flatMap((sp) => Array.from({ length: sp.end - sp.start }, (_, k) => sp.start + k)));
    if (nums.length === 1 && c.every((t, k) => covered.has(k) || TAIL.has(t) || MONEY_AFTER.has(t) || UPI_RE.test(t) || CASH_RE.test(t) || t === '.')) {
      clauses[n - 1] = clauses[n - 1].concat(c);
      clauses.splice(n, 1);
    }
  }
  // "5, मैगी गए ₹70": a clause that is only a count belongs to the item after it
  for (let n = clauses.length - 2; n >= 0; n--) {
    const c = clauses[n].filter((t) => t !== '.');
    const nums = findNumbers(c);
    if (nums.length === 1 && nums[0].start === 0 && nums[0].end === c.length && products && findProduct(clauses[n + 1].slice(0, 3), products) && !findNumbers(clauses[n + 1]).some((sp) => sp.start === 0)) {
      clauses[n + 1] = clauses[n].concat(clauses[n + 1]);
      clauses.splice(n, 1);
    }
  }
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
  const ctx = env.context || {};
  // a bill is open on the counter screen: "ho gaya", "bas" (cleared as fillers) mean lodge it
  if (!tokens.length) return ctx.bill && rawText.trim() ? { ...base, kind: 'command', command: 'confirm' } : { ...base, kind: 'empty' };

  const asSale = () => { const q = parseClause(tokens, env, today, ctx, { forceType: 'cash_sale' }); return q && extras(q, tokens, rawText, today, env); };

  // 1. Short commands while a card is waiting
  if (tokens.length <= 5 && (ctx.pending || ctx.bill)) {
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

  // 3b. On the Maal page every sentence is about stock: "Maggi 20" is a count, not ₹20
  if (ctx.stock) {
    const st = stockTalk(tokens, env, today, text, ctx.stock);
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

const BILL_TYPES = new Set(['cash_sale', 'credit_sale', 'stock_purchase']);

const COUNT = { ek: 1, ak: 1, do: 2, tin: 3, char: 4, panch: 5, pach: 5, chhe: 6, che: 6, sat: 7, ath: 8, nau: 9, das: 10, one: 1, two: 2, three: 3, four: 4, five: 5 };
const MODE_WORD = new RegExp(`^(${CASH_WORDS}|${UPI_WORDS}|se|me|mein|diya|diye|ka|ki|ke|wala|vala|wali|vali|dena|dedo|de|do|dijiye|chahiye|dena)$`);
const UPI_WORD = new RegExp(`^(${UPI_WORDS})$`);

/**
 * Maal page: "Maggi 20, cheeni 15 kilo" sets counts; "20 Maggi aaye" / "Maggi 10 aur" adds;
 * "Maggi khatam" is zero. Rupees ("500 ka maal aaya") fall through to a purchase.
 */
function stockTalk(tokens, env, today, text, mode) {
  if (classifyNumbers(tokens).money.length) return null;
  // "Maal aaya" mode: every count came in; "Ginti" mode: a count is what is on the shelf, unless the words say it arrived
  const adds = mode === 'add' || RE.purchase.test(text) || RE.arrivedItems.test(text) || RE.addTo.test(text);
  const out = [];
  let cur = [];
  const segs = [];
  for (const t of tokens) { if (t === 'aur' || t === 'and' || t === '.' || t === 'tatha') { if (cur.length) segs.push(cur); cur = []; } else cur.push(t); }
  if (cur.length) segs.push(cur);
  // "साबुन, 18": a part that is only the count belongs to the item before it
  for (let n = segs.length - 1; n > 0; n--) {
    if (!findProduct(segs[n], env.products) && findProduct(segs[n - 1], env.products) && findNumbers(segs[n - 1]).length === 0 && findNumbers(segs[n]).length) {
      segs[n - 1] = segs[n - 1].concat(segs[n]);
      segs.splice(n, 1);
    }
  }
  for (const seg of segs) {
    const product = findProduct(seg, env.products);
    if (!product) continue;
    const sp = findNumbers(seg).filter((x) => !COUNT_WORDS.has(seg[x.end]));
    const n = sp.length ? sp[0].value : COUNT[seg.find((t) => t in COUNT)] ?? seg.map(wordValue).find((v) => v != null) ?? null;
    const segText = seg.join(' ');
    const gone = RE.finished.test(segText);
    if (n == null && !gone) continue;
    const unit = seg.find((t) => t in UNITS);
    out.push({
      type: gone ? 'stock_set' : adds ? 'stock_add' : 'stock_set', product, quantity: gone ? 0 : n,
      unit: unit ? UNITS[unit] : product.unit || null, business_date: today, date_label: dateLabel(today, today), issues: [], amount: null, text: segText,
    });
  }
  return out.length ? out : null;
}

/** "do Maggi", "1 kilo cheeni aur ek doodh, UPI": every part is [count] [unit] item. */
function itemSale(tokens, env, today, text) {
  if (RE.sale.test(text) && /\d/.test(text)) return null;
  if (RE.purchase.test(text) || RE.arrivedItems.test(text) || RE.stock.test(text) || RE.finished.test(text) || RE.leftover.test(text) || RE.expense.test(text) || RE.udhar.test(text)) return null;
  const segs = [];
  let cur = [];
  for (const t of tokens) { if (t === 'aur' || t === 'and' || t === '.' || t === 'tatha') { if (cur.length) segs.push(cur); cur = []; } else cur.push(t); }
  if (cur.length) segs.push(cur);
  let mode = null;
  const lines = [];
  for (let seg of segs) {
    seg = seg.join(' ').replace(/\b(gugle pay|fone pe)\b/g, 'upi').split(' '); // two-word payment names
    if (seg.some((t) => UPI_WORD.test(t))) mode = 'upi';
    else if (seg.some((t) => CASH_RE.test(t))) mode = mode || 'cash';
    let i = 0;
    let quantity = null;
    let unit = null;
    const n = COUNT[seg[0]] ?? (/^\d+(\.\d+)?$/.test(seg[0] || '') ? Number(seg[0]) : null);
    // "teen sau nabbe": the first word starts a spoken amount, so it is not a count
    if (findNumbers(seg).some((sp) => sp.end - sp.start > 1)) return null;
    if (n != null) { quantity = n; i = 1; if (seg[1] in UNITS) { unit = UNITS[seg[1]]; i = 2; } }
    const rest = seg.slice(i).filter((t) => !MODE_WORD.test(t));
    if (!rest.length) { if (n == null && seg.every((t) => MODE_WORD.test(t))) continue; return null; }
    if (rest.some((t) => /\d/.test(t) || t in COUNT)) return null; // a price or a second number: not this shape
    const hit = productAt(rest, 0, env.products);
    if (hit && hit.end === rest.length) { lines.push({ product: hit.product, name: hit.product.name, quantity, unit: unit || hit.product.unit || null }); continue; }
    // an item not in the list yet, only when a count says it is goods ("ek doodh")
    if (n == null || rest.length > 2 || !/^[a-z]{3,}$/.test(rest[0]) || rest.some((t) => (NOT_NAMES.has(t) && !GOODS.has(t)) || ITEM_STOP.has(t) || !/^[a-z]+$/.test(t))) return null;
    if (findCustomer(rest, env.customers).status === 'matched') return null;
    const name = rest.map((t) => t.charAt(0).toUpperCase() + t.slice(1)).join(' ');
    lines.push({ product: null, name, quantity, unit });
  }
  if (!lines.length) return null;
  const base = {
    type: 'cash_sale', amount: null, customer: { status: 'none' }, payment_mode: mode, category: null,
    business_date: today, date_label: dateLabel(today, today), text,
    issues: [issue('amount', 'amount_missing', true), ...(mode ? [] : [issue('mode', 'mode_unclear', false)])],
  };
  // one item not in the list keeps its name as a line ("ek kilo jeera"), not a nameless sale
  if (lines.length === 1 && lines[0].product) return { ...base, product: lines[0].product, quantity: lines[0].quantity ?? 1, unit: lines[0].unit };
  return { ...base, product: null, quantity: null, unit: null, items: lines.map((l) => ({ ...l, quantity: l.quantity ?? 1, rate: null, amount: null })) };
}

function parseBill(tokens, env, today, ctx) {
  const items = findItems(tokens, env.products, env.customers);
  if (!items) return null;
  let p = parseClause(tokens, env, today, ctx);
  // Items and a price with no sale or purchase word ("2 kilo cheeni aur 1 Maggi, 110"):
  // goods went out, so it is a sale; only how they paid is asked.
  if (p && p.type == null && (items.some((i) => i.product) || items.every((i) => i.quantity != null)) && (!p.customer || ['none', 'missing'].includes(p.customer.status))) {
    p = { ...p, type: 'cash_sale', payment_mode: null, customer: { status: 'none' }, issues: [...p.issues.filter((i) => i.field !== 'type'), issue('mode', 'mode_unclear', true)] };
  }
  if (!p || !BILL_TYPES.has(p.type)) return null;
  const amount = items.total ?? (items.some((i) => i.amount == null) ? null : Math.round(items.reduce((a, i) => a + i.amount, 0) * 100) / 100);
  return {
    ...p, amount, items, product: null, quantity: null, unit: null,
    issues: p.issues.filter((i) => i.field !== 'amount'),
  };
}

/**
 * An item the shop has not listed yet, kept by name so the record says what was sold
 * ("ek bournvita ka dabba 100" -> Bournvita, 1). Only next to its count, never a person.
 */
function unknownItem(tokens, p, env) {
  const ok = (t) => /^[a-z]{3,}$/.test(t || '') && (!NOT_NAMES.has(t) || GOODS.has(t)) && !ITEM_STOP.has(t) && !MONEY_AFTER.has(t)
    && !(t in UNITS) && !(t in COUNT) && !findNumbers([t]).length && !MODE_WORD.test(t) && !CASH_RE.test(t) && !UPI_WORD.test(t);
  const cap = (ws) => ws.map((t) => t.charAt(0).toUpperCase() + t.slice(1)).join(' ');
  for (let k = 0; k < tokens.length; k++) {
    const n = COUNT[tokens[k]] ?? (/^\d+(\.\d+)?$/.test(tokens[k]) ? Number(tokens[k]) : null);
    // the count is the quantity already read, or, when none was, a count that is not the amount
    if (n == null || (p.quantity != null ? n !== p.quantity : n === p.amount || !(tokens[k] in COUNT || n <= 50))) continue;
    let j = k + 1;
    const unit = tokens[j] in UNITS ? UNITS[tokens[j++]] : null;
    const after = [];
    while (after.length < 2 && ok(tokens[j])) after.push(tokens[j++]);
    const before = [];
    for (let b = k - 1; b >= 0 && before.length < 2 && ok(tokens[b]); b--) before.unshift(tokens[b]);
    const words = after.length ? after : before;
    if (!words.length || findCustomer(words, env.customers || []).status === 'matched') continue;
    // "bonvita ka dabba": the pack word after "ka" is the unit
    const pack = /^k[aei]$/.test(tokens[j]) && tokens[j + 1] in UNITS ? UNITS[tokens[j + 1]] : null;
    return { name: cap(words), unit: unit || pack, quantity: n };
  }
  return null;
}

/** Rate, pay-by date and supplier, added to any proposal. */
function extras(p, tokens, raw, today, env = {}) {
  const out = { ...p };
  // an unknown item with its price ("bournvita 100") or with its count ("jeera paav bhar": the price is asked on the bill)
  if ((out.type === 'cash_sale' || out.type === 'credit_sale') && !out.product && !out.items?.length && (out.amount != null || out.quantity != null) && (!out.customer || out.customer.status === 'none' || out.customer.status === 'missing')) {
    const u = unknownItem(tokens, out, env);
    if (u) {
      out.quantity = u.quantity;
      out.items = [{ product: null, name: u.name, quantity: u.quantity, unit: out.unit || u.unit, rate: null, amount: out.amount }];
    }
  }
  if (out.items == null && out.product && out.quantity && out.amount != null && BILL_TYPES.has(out.type)) {
    out.rate = Math.round((out.amount / out.quantity) * 100) / 100;
  }
  if (out.items == null && out.quantity && BILL_TYPES.has(out.type)) {
    // "cheeni 45 rupaye kilo, 2 kilo": the 45 is a rate, the amount is 2 × 45
    const r = rateSpans(tokens, findNumbers(tokens))[0];
    if (r && r.value !== out.quantity) {
      out.rate = r.value;
      const sum = Math.round(r.value * out.quantity * 100) / 100;
      if (out.amount == null || out.amount === r.value || (out.issues || []).some((i) => i.code === 'amount_ambiguous')) {
        out.amount = sum;
        out.issues = (out.issues || []).filter((i) => i.field !== 'amount');
        out.issues.push(issue('amount', 'rate_math', false, { qty: out.quantity, unit: out.unit, rate: r.value, sum }));
      }
    }
  }
  if (out.type === 'credit_sale') {
    const due = findDueDate(tokens, today);
    if (due && due > today) out.due_date = due;
  }
  if (out.type === 'stock_purchase' || out.type === 'expense') {
    const sup = findSupplier(raw);
    if (sup) out.supplier = sup;
  }
  return out;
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
  let product = findProduct(tokens, env.products);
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
  if (distinct.length > 1 && /\b(nahi|nahin|no|matlab|sorry|galat|not)\b/.test(text)) {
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
    if (customer.status === 'new') issues.push(issue('customer', 'customer_new', false));
    if (customer.status === 'matched' && customer.fuzzy) issues.push(issue('customer', 'customer_fuzzy', false));
  }
  if (date.explicit && date.date !== today) issues.push(issue('date', 'date_past', false));

  let category = null;
  if (type === 'expense') category = (EXPENSE_CATS.find(([, r]) => r.test(text)) || ['other'])[0];
  if (type === 'expense' && SNACKS.test(text)) product = null;
  if (type === 'stock_purchase') category = 'stock';

  return {
    type, amount: amt.value, customer, product, quantity: qty[0]?.value ?? null, unit: qty[0]?.unit ?? null,
    category, payment_mode: type === 'credit_sale' ? 'credit' : UPI_RE.test(text) ? 'upi' : modeUnclear ? null : 'cash',
    ...(fullSettle ? { fullSettle: true } : {}),
    business_date: date.date, date_label: dateLabel(date.date, today), issues, text,
  };
}

// Did the shopkeeper say how the customer paid?
const PAID_RE = new RegExp(`\\b(${CASH_WORDS}|${UPI_WORDS}|udhaar|udhar|udhari|khata|khate|diye|diya|de diya|de gaya|de gayi|de gaye|chuka|chukaya|paid|baaki|baki)\\b`);
export const paidSaid = (text) => PAID_RE.test(normalize(String(text || '')).text);

// Words that move money without saying which way: "200 diye" may be a supplier, not a sale.
const MOVE_WORDS = /\b(diye|diya|di|de|dena|liye|liya|li|le|lena|bheje|bheja|kharch\w*|jama)\b/;

const NAMED = new Set(['matched', 'new', 'ambiguous']);

/**
 * A counter is fast and nearly everything said there is a sale, so nothing is asked when a
 * sensible guess exists. The guess is saved at once and shown with a one-tap switch
 * (issues *_assumed, never blocking):
 *  - an amount with no person and no money verb ("500", "Maggi 14") is a sale;
 *  - a person and an amount ("Ramesh 300") is udhaar: naming someone at the counter means
 *    "write it in his khata". Money coming back almost always has a verb (diye, jama).
 *  - items with a known price and no amount ("do Maggi") are priced from earlier sales.
 */
function assume(proposals, text, asSale, env = {}) {
  let out = proposals;
  if (out.length === 1 && out[0].type == null) {
    const [p] = out;
    const rest = (p.issues || []).filter((i) => i.field !== 'type');
    const named = p.customer && NAMED.has(p.customer.status) && !(p.customer.status === 'new' && p.product);
    if (named && p.amount != null) {
      out = [{ ...p, type: 'credit_sale', payment_mode: 'credit', issues: [...rest, issue('type', 'type_assumed', false, { options: ['credit_sale', 'collection'] })] }];
    } else if (!named && !MOVE_WORDS.test(text)) {
      // read it again as a sale, so the item and quantity (for stock) come along
      const q = asSale?.();
      if (q && q.type === 'cash_sale' && (q.amount === p.amount || (p.amount == null && q.product))) out = [{ ...q, customer: { status: 'none' } }];
      else if (p.amount != null) out = [{ ...p, type: 'cash_sale', payment_mode: null, customer: { status: 'none' }, issues: rest }];
    }
  }
  return out.map((p) => priced(p, env.products || []));
}

/**
 * No amount said. Items with a price learned from earlier sales are priced; then the slip asks
 * the one question that finishes the bill:
 *  - every item priced: nothing to ask, the total is worked out;
 *  - one item has no price: "Atta (1 kg) ke kitne?", and the total is the sum;
 *  - two or more: "Poore bill ke kitne?", one number for the whole bill (how a counter works;
 *    nobody prices each line aloud). Any line can still be priced with a tap.
 */
function priced(p, products) {
  if (!['cash_sale', 'credit_sale'].includes(p.type) || p.amount != null) return p;
  const price = (prod) => products.find((x) => x.id === prod?.id)?.price;
  const drop = (issues) => (issues || []).filter((i) => i.field !== 'amount');
  const what = (l) => {
    const nm = String(l.name || l.product?.name || '').split(' (')[0];
    const q = l.quantity != null ? ` (${+Number(l.quantity).toFixed(2)}${l.unit ? ' ' + l.unit : ''})` : '';
    return nm + q;
  };
  if (p.items?.length) {
    const lines = p.items.map((i) => (i.amount != null ? i : price(i.product) ? { ...i, amount: round2((i.quantity ?? 1) * price(i.product)), rate: price(i.product), learned: true } : i));
    const open = lines.map((l, n) => (l.amount == null ? n : -1)).filter((n) => n >= 0);
    const learned = lines.some((l) => l.learned) ? [issue('amount', 'price_learned', false)] : [];
    if (!open.length) return { ...p, items: lines, amount: round2(lines.reduce((a, i) => a + i.amount, 0)), issues: [...drop(p.issues), ...learned] };
    if (open.length === 1) {
      const w = what(lines[open[0]]);
      return { ...p, items: lines, issues: [...drop(p.issues), ...learned, issue('amount', 'item_price_missing', true, { line: open[0], message: {
        hi: `${w} के कितने रुपये?`, hinglish: `${w} ke kitne rupaye?`, en: `How much for ${w}?` } })] };
    }
    return { ...p, items: lines, issues: [...drop(p.issues), ...learned, issue('amount', 'bill_total_missing', true, { message: {
      hi: `पूरे बिल के कितने रुपये? (${lines.length} चीज़ें)`, hinglish: `Poore bill ke kitne rupaye? (${lines.length} cheezein)`, en: `How much for the whole bill (${lines.length} items)?` } })] };
  }
  const r = price(p.product);
  if (!r && p.product) {
    const w = what({ ...p, unit: p.unit || p.product.unit });
    return { ...p, issues: [...drop(p.issues), issue('amount', 'item_price_missing', true, { message: {
      hi: `${w} के कितने रुपये?`, hinglish: `${w} ke kitne rupaye?`, en: `How much for ${w}?` } })] };
  }
  if (!r) return p;
  const q = p.quantity ?? 1;
  return { ...p, quantity: q, unit: p.unit || p.product.unit, rate: r, amount: round2(q * r), issues: [...drop(p.issues), issue('amount', 'price_learned', false)] };
}
const round2 = (n) => Math.round(n * 100) / 100;

/**
 * Nothing said about paying: a sale to a named person ("Ramesh ko 500 ka maal de diya") is
 * udhaar, anything else is the shop's usual mode (cash, or UPI where most sales are UPI).
 * Saved straight away, with a switch on the saved line.
 */
function settleMode(proposals, text, env = {}) {
  const said = paidSaid(text);
  return proposals.map((p) => {
    const unclear = (p.issues || []).some((i) => i.code === 'mode_unclear');
    if (p.type !== 'cash_sale' || (said && !unclear)) return p;
    const issues = (p.issues || []).filter((i) => i.code !== 'mode_unclear');
    if (p.customer && ['matched', 'new'].includes(p.customer.status)) {
      return { ...p, type: 'credit_sale', payment_mode: 'credit', issues: [...issues, issue('type', 'type_assumed', false, { options: ['credit_sale', 'cash_sale'] })] };
    }
    return { ...p, payment_mode: env.payDefault || 'cash', issues: [...issues, issue('mode', 'mode_assumed', false)] };
  });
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
  type_assumed: { hi: 'उधार में लिखा। पैसे आए थे तो बदलें।', hinglish: 'Udhaar mein likha. Paise aaye the to badlein.', en: 'Written as udhaar. Change it if they paid.' },
  mode_assumed: { hi: 'भुगतान नहीं बोला, सामान्य तरीका लगाया।', hinglish: 'Payment nahi bola, usual mode lagaya.', en: 'Payment not said, used the usual mode.' },
  price_learned: { hi: 'दाम पिछली बिक्री से।', hinglish: 'Daam pichhli sale se.', en: 'Price from earlier sales.' },
  mode_unclear: { hi: 'पैसे कैसे दिए — नकद, UPI या उधार?', hinglish: 'Paise kaise diye — cash, UPI ya udhaar?', en: 'How did they pay — cash, UPI or udhaar?' },
  type_unclear: { hi: 'यह बिक्री है, उधार, वसूली या खर्चा?', hinglish: 'Yeh sale hai, udhaar, vasooli ya kharcha?', en: 'Is this a sale, credit, collection or expense?' },
  date_past: { hi: 'तारीख़: पिछला दिन — देख लीजिए।', hinglish: 'Date pichla din hai — check kar lijiye.', en: 'This is for an earlier date — please check.' },
  split_partial: { hi: 'कुछ पैसे अभी दिए, बाकी उधार में लिखा।', hinglish: 'Kuch paise abhi diye, baaki udhaar mein likha.', en: 'Part paid now, the rest goes on credit.' },
  full_settle: { hi: 'पूरा बाकी चुकाया — पूरी रकम ली।', hinglish: 'Poora baaki chukaya — poori rakam li.', en: 'Full balance settled — using the whole amount owed.' },
  amount_corrected: { hi: 'आपने रकम सुधारी — आख़िरी बताई रकम ली है।', hinglish: 'Aapne amount sudhaara — aakhri bataya amount liya hai.', en: 'You corrected yourself — using the last amount you said.' },
  quantity_missing: { hi: 'कितनी मात्रा?', hinglish: 'Kitni quantity?', en: 'What quantity?' },
  rate_math: { hi: 'भाव × मात्रा से रकम निकाली है।', hinglish: 'Bhav × quantity se amount nikala hai.', en: 'Amount worked out from rate × quantity.' },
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
  const aboutCredit = /\b(udhar|udhari|baki|bakaya|dena|dene|lena|lene|hisab|khata|balance|outstanding|ove|oves)\b/.test(text);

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
  if (product && /\b(kitn\w*|bach\w*|stock|hai|left)\b/.test(text)) return { intent: 'product_stock', product };
  if (/\b(udhar|baki)\b/.test(text)) return { intent: 'total_outstanding' };
  if (/\b(cash|nakad|galle|haath me)\b/.test(text)) return { intent: 'cash_in', period };
  if (/\b(sale|sel|sold|bikri|bik|kamai|gala|gale|bech|dhanda|sales|vikri)\w*/.test(text)) {
    const mode = UPI_RE.test(text) ? 'upi' : CASH_RE.test(text) ? 'cash' : undefined;
    return { intent: 'sales', period, ...(mode ? { mode } : {}) };
  }
  if (/\b(hisab|summary|report|closing|din ka|band|pura)\b/.test(text)) return { intent: 'daily_summary', period };
  if (cust.status === 'matched') return { intent: 'customer_balance', customer: cust };
  // Honest fallback: do not dump a summary for a question we did not understand
  return { intent: 'unknown_question' };
}
