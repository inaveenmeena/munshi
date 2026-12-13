// How people say a payment mode, as skeleton() spells it (पेटीएम -> petim, यूपीआई -> yupiai).
export const UPI_WORDS = 'upi|yupiai|paytm|petim|phonepe|fonepe|fonpe|fone pe|gpay|gugle pay|online|onlain|scan|qr';

export const CASH_WORDS = 'cash|kaish|nakad|nakd|nagad|naqad';

export const UPI_RE = new RegExp(`\\b(${UPI_WORDS})\\b`);

export const CASH_RE = new RegExp(`\\b(${CASH_WORDS})\\b`);

export const RE = {
  question: /(\bkitn[aie]\b|\bkaun\b|\bkis\b|\bkin\b|\bkisk[aie]\b|\bkisne\b|\bkisko\b|\bkise\b|\bkisse\b|\bkab\b|\bkaise\b|\bkaisa\b|\bkaisi\b|\bkyun\b|\bkya\s*\??$|\b(hai|hui|hua|tha|thi) kya\b|\bkamaya\b|\bkya bik\w*|\byad dila\w*|\bkya\b.*\b(hai|hua|hui|he)\b|\bbata(o|ye|iye|na|vo)?\b|\bdikha(o|iye)?\b|\bhov much\b|\bhov many\b|\bvho\b|\bvhich\b|\bvhat\b|\?|\bkitne\b|\bsummary\b|\breport\b|\bhisab (batao|do|dikhao)\b)/,
  udhar: /\b(udhar|udhari|udhaari|credit|khate me (likh|dal)|khata me|likh (do|lo|diya|liya)|baki me|bake me)\b/,
  collectStrong: /\b(vapas|lauta|lautay|lautaye|chuka|chukay|chukaya|chukaye|jama (kar|kiy|kiye|kiya|hu|ho|karva)|payment (aa|aya|aye|mila|mil|kiya|kar|de|di|diya)|paise (aa|aye|aya|mile|mila|diye|de diy|lauta)|mil gay[ae]?|received|paid back|got [\w ]{0,12}back|back from|repaid|returned|cleared|vasul|vasuli|clear kar|dues|tovards)\w*/,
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
  finished: /\b(no more|khatam|khatm|khtam|nahi bacha|nahin bacha|out of stock|sold out|finished|khali)\b/,
  expense: /\b(kharch\w*|expense\w*|spent|bil|bhara|chukaya bil)\b/,
  leftover: /\b(bach[aeiy]*|bachi|rah gay\w*|reh gay\w*|bacha hai|left|remaining|shelf par)\b/,
  confirm: /^(ha|han|haan|hanji|haji|ji ha|ji han|thik hai|thik he|tik hai|sahi hai|sahi he|bilkul|ok|okay|yes|confirm|save|save kar(o| do|iye)|kar do|likh do|darj kar(o| do)|done|ho gaya|haan save karo|ha save karo)\b/,
  cancel: /^(nahi|nahin|na|no|cancel|mat kar(o)?|rahne do|rehne do|chhodo|chodo|chod do|galat hai|galat|ruko|stop|band karo)\b/,
  undo: /\b(undo|last (vala|wala|entry) (hatao|cancel|galat)|pichla (hatao|cancel|galat)|abhi vala (hatao|galat)|galti ho gayi|galat entry)\b/,
};

export const EXPENSE_CATS = [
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

export const EXPENSE_HINT = new RegExp(EXPENSE_CATS.map(([, r]) => r.source).join('|'));

// "chai nashta" is tea and snacks for the shop, not the tea packets on the shelf
export const SNACKS = /\b(nashta|nasta|chai pani|snacks)\b/;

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

export const BILL_TYPES = new Set(['cash_sale', 'credit_sale', 'stock_purchase']);

export const COUNT = { ek: 1, ak: 1, do: 2, tin: 3, char: 4, panch: 5, pach: 5, chhe: 6, che: 6, sat: 7, ath: 8, nau: 9, das: 10, one: 1, two: 2, three: 3, four: 4, five: 5 };

export const MODE_WORD = new RegExp(`^(${CASH_WORDS}|${UPI_WORDS}|se|me|mein|diya|diye|ka|ki|ke|wala|vala|wali|vali|dena|dedo|de|do|dijiye|chahiye|dena)$`);

export const UPI_WORD = new RegExp(`^(${UPI_WORDS})$`);
