// Indian spoken-number parser. Works on skeleton() tokens.
//   "saade chaar hazaar" -> 4500     "dedh sau" -> 150     "do hazaar paanch sau" -> 2500
//   "4,500" / "4500" / "4.5k" / "₹500" / "1.5 lakh" / "paune do sau" -> 175
// Returns spans so the caller can see what word follows a number
// (rupaye / ka => money, kilo / packet => quantity).

const WORDS = {
  // Hindi / Hinglish (skeleton spellings)
  ek: 1, ak: 1, do: 2, tin: 3, char: 4, panch: 5, pach: 5, chhe: 6, chhah: 6, chah: 6, che: 6, chhai: 6,
  sat: 7, ath: 8, nau: 9, nao: 9, das: 10, gyarah: 11, gyara: 11, barah: 12, bara: 12, terah: 13, tera: 13,
  chaudah: 14, chauda: 14, pandrah: 15, pandra: 15, solah: 16, sola: 16, satrah: 17, satra: 17,
  atharah: 18, athara: 18, unis: 19, bis: 20, ikis: 21, bais: 22, teis: 23, chaubis: 24, pachis: 25,
  chhabis: 26, satais: 27, athais: 28, untis: 29, tis: 30, chalis: 40, pachas: 50, sath: 60, satar: 70,
  asi: 80, nabe: 90,
  // 23-99 as skeleton() spells them: Hindi numbers are irregular, every one is listed
  teyis: 23, pachchis: 25, chabis: 26, ikatis: 31, iktis: 31, batis: 32, taintis: 33, tentis: 33, chauntis: 34, chautis: 34,
  paintis: 35, pentis: 35, chatis: 36, saintis: 37, sentis: 37, adtis: 38, artis: 38, untalis: 39,
  iktalis: 41, bayalis: 42, beyalis: 42, taintalis: 43, tentalis: 43, chavalis: 44, chauvalis: 44,
  paintalis: 45, pentalis: 45, chiyalis: 46, saintalis: 47, sentalis: 47, adtalis: 48, artalis: 48, unchas: 49,
  ikyavan: 51, ikavan: 51, bavan: 52, tirpan: 53, chauvan: 54, pachpan: 55, chapan: 56, satavan: 57, athavan: 58, unsath: 59,
  iksath: 61, basath: 62, tirsath: 63, chaunsath: 64, chausath: 64, painsath: 65, chiyasath: 66, sadsath: 67, sarsath: 67,
  adsath: 68, arsath: 68, unhatar: 69, ikhatar: 71, bahatar: 72, tihatar: 73, chauhatar: 74, pachatar: 75,
  chihatar: 76, sathatar: 77, satatar: 77, athatar: 78, unasi: 79, unyasi: 79, ikyasi: 81, bayasi: 82, tirasi: 83,
  chaurasi: 84, pachasi: 85, chiyasi: 86, satasi: 87, athasi: 88, navasi: 89,
  ikyanave: 91, ikyanve: 91, banave: 92, banve: 92, tiranave: 93, tiranve: 93, chauranave: 94, chauranve: 94,
  pachanave: 95, pachanve: 95, chiyanave: 96, chiyanve: 96, satanave: 97, satanve: 97, athanave: 98, athanve: 98,
  ninyanave: 99, ninyanve: 99,
  // colloquial forms: "chammalees" for 44, "chhe-" for chhiya- (46, 66, 86, 96)
  chamalis: 44, chammalis: 44, cheyalis: 46, cheyasath: 66, cheyasi: 86, cheyanave: 96, cheyanve: 96,
  // English
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60,
  seventy: 70, eighty: 80, ninety: 90,
  // as skeleton() spells them (w -> v, ee -> i)
  tvo: 2, thri: 3, tvelve: 12, thirtin: 13, fourtin: 14, fiftin: 15, sixtin: 16, seventin: 17, eightin: 18, nintin: 19, tventy: 20,
};

const MULTIPLIERS = {
  sau: 100, so: 100, hundred: 100,
  hajar: 1000, hajaar: 1000, hazar: 1000, thousand: 1000, k: 1000,
  lakh: 100000, lac: 100000, lakhs: 100000,
  karod: 10000000, crore: 10000000,
};

const MODIFIERS = { sade: 0.5, sadhe: 0.5, sava: 0.25, savva: 0.25, paune: -0.25, pone: -0.25 };
const FIXED = { dedh: 1.5, derh: 1.5, dhai: 2.5, dhaai: 2.5, adhai: 2.5, adha: 0.5, adhi: 0.5, half: 0.5 };

// Words that are numbers only when another number word or a unit follows.
// "do" also means "give", "sat" can be noise, "che" etc.
const WEAK = new Set(['do', 'sat', 'che', 'ak', 'so', 'tin', 'sath', 'nao', 'pach', 'k', 'adha', 'adhi', 'half']); // adha: "aadha kilo", not "aadha ghanta"

// Devanagari number words, read before transliteration: some collide once written in
// Roman letters (तेईस 23 and तीस 30 both become "tis"; साठ 60 becomes "sath", which is also
// "with"). दो is left alone: it also means "give". Index = value; "|" separates spellings.
// एक and दो stay words: "एक कस्टमर" is "a customer" and दो is also "give"; the word reader handles both
const DEV = [null, '', '', 'तीन', 'चार', 'पाँच|पांच', 'छह|छः|छे', 'सात', 'आठ', 'नौ', 'दस',
  'ग्यारह', 'बारह', 'तेरह', 'चौदह', 'पंद्रह|पन्द्रह', 'सोलह', 'सत्रह', 'अठारह', 'उन्नीस', 'बीस',
  'इक्कीस', 'बाईस', 'तेईस|तेइस', 'चौबीस', 'पच्चीस', 'छब्बीस', 'सत्ताईस', 'अट्ठाईस|अठाईस', 'उनतीस', 'तीस',
  'इकतीस', 'बत्तीस', 'तैंतीस|तैतीस', 'चौंतीस|चौतीस', 'पैंतीस|पैतीस', 'छत्तीस', 'सैंतीस|सैतीस', 'अड़तीस', 'उनतालीस|उन्तालीस', 'चालीस',
  'इकतालीस', 'बयालीस', 'तैंतालीस|तैतालीस', 'चवालीस|चौवालीस|चम्मालीस', 'पैंतालीस|पैतालीस', 'छियालीस|छियालिस', 'सैंतालीस|सैतालीस', 'अड़तालीस', 'उनचास', 'पचास',
  'इक्यावन', 'बावन', 'तिरपन', 'चौवन', 'पचपन', 'छप्पन', 'सत्तावन', 'अट्ठावन', 'उनसठ', 'साठ',
  'इकसठ', 'बासठ', 'तिरसठ', 'चौंसठ|चौसठ', 'पैंसठ|पैसठ', 'छियासठ', 'सड़सठ', 'अड़सठ', 'उनहत्तर', 'सत्तर',
  'इकहत्तर', 'बहत्तर', 'तिहत्तर', 'चौहत्तर', 'पचहत्तर', 'छिहत्तर', 'सतहत्तर', 'अठहत्तर', 'उन्यासी|उनासी', 'अस्सी',
  'इक्यासी', 'बयासी', 'तिरासी', 'चौरासी', 'पचासी', 'छियासी', 'सत्तासी', 'अट्ठासी', 'नवासी', 'नब्बे',
  'इक्यानवे|इक्यानबे', 'बानवे|बानबे', 'तिरानवे|तिरानबे', 'चौरानवे|चौरानबे', 'पचानवे|पचानबे', 'छियानवे|छियानबे', 'सत्तानवे|सत्तानबे', 'अट्ठानवे|अट्ठानबे', 'निन्यानवे|निन्यानबे'];
const DEV_VALUE = new Map(DEV.flatMap((w, n) => (w ? w.split('|').map((x) => [x.normalize('NFC'), n]) : [])));

/**
 * 144 -> "एक सौ चवालीस": the standard Hindi word for every number, so Munshi's voice never
 * guesses ("chauntalees" is not a number). Indian grouping: करोड़, लाख, हज़ार, सौ.
 */
export function hindiNumberWords(n) {
  const word = (k) => (k === 1 ? 'एक' : k === 2 ? 'दो' : DEV[k].split('|')[0]);
  if (!Number.isInteger(n) || n < 0) return String(n);
  if (n === 0) return 'शून्य';
  const out = [];
  for (const [size, name] of [[10000000, 'करोड़'], [100000, 'लाख'], [1000, 'हज़ार'], [100, 'सौ']]) {
    const k = Math.floor(n / size);
    if (k) { out.push(size === 10000000 && k > 99 ? hindiNumberWords(k) : word(k), name); n %= size; }
  }
  if (n) out.push(word(n));
  return out.join(' ');
}

/** "तीन सौ पचास" -> "3 सौ 50": Devanagari number words to digits, other words untouched. */
export function devanagariNumbers(text) {
  return String(text).normalize('NFC').replace(/[\u0900-\u0963\u0966-\u097F]+/g, (w) => (DEV_VALUE.has(w) ? String(DEV_VALUE.get(w)) : w));
}

// skeleton() spellings too: रुपये -> rupye, rupees -> rupis
/** The value of a single number word, even one that is weak alone ("sath" = 60). */
export const wordValue = (t) => WORDS[t] ?? null;

export const MONEY_AFTER = new Set(['rupaye', 'rupay', 'rupe', 'rupye', 'rupiye', 'rupis', 'rupi', 'rupiya', 'rupee', 'rupees', 'rs', 'rs.', 'inr', 'ka', 'ki', 'ke', 'rupaya', 'rupya', 'taka', 'bucks']);
export const UNITS = {
  kilo: 'kg', kilos: 'kg', kgs: 'kg', kg: 'kg', grams: 'g', kilogram: 'kg', gram: 'g', gm: 'g', g: 'g',
  // Devanagari units as transliterated: पैकेट -> paiket, लीटर -> litar
  litre: 'litre', liter: 'litre', litres: 'litre', liters: 'litre', litar: 'litre', ltr: 'litre', l: 'litre',
  packet: 'packet', packets: 'packet', paket: 'packet', pakets: 'packet', paiket: 'packet', pack: 'packet', pkt: 'packet',
  bori: 'bori', bora: 'bori', bag: 'bori', dabba: 'dabba', dibba: 'dabba', box: 'dabba',
  piece: 'piece', pieces: 'piece', daba: 'piece', dabe: 'piece', dibi: 'piece', botal: 'piece', botle: 'piece', bottle: 'piece', pis: 'piece', pc: 'piece', nag: 'piece', darjan: 'dozen', dozen: 'dozen', dojen: 'dozen', // dojen: skeleton of dozen
  peti: 'peti', bottle: 'bottle', botal: 'bottle', bundle: 'bundle',
};

function digitValue(tok) {
  const m = /^(\d+(?:\.\d+)?)(k|l)?$/.exec(tok);
  if (!m) return null;
  let v = parseFloat(m[1]);
  if (m[2] === 'k') v *= 1000;
  return v;
}

function isNumberish(tok) {
  return tok in WORDS || tok in MULTIPLIERS || tok in MODIFIERS || tok in FIXED || digitValue(tok) != null;
}

/**
 * Find every number phrase in the token list.
 * @returns {{value:number,start:number,end:number,text:string}[]} end is exclusive
 */
export function findNumbers(tokens) {
  const spans = [];
  let i = 0;
  while (i < tokens.length) {
    const span = readNumber(tokens, i);
    if (span) { spans.push(span); i = span.end; } else i++;
  }
  return spans;
}

function readNumber(tokens, start) {
  let total = 0;
  let current = 0;
  let pending = 0;
  let any = false;
  let i = start;
  let lastWasDigit = false;
  let afterHundred = false; // "3 sau 50" is 350, though "500 300" is two numbers
  for (; i < tokens.length; i++) {
    const t = tokens[i];
    if (t in MODIFIERS) {
      if (!isNumberish(tokens[i + 1] || '')) break;
      if (any && current !== 0) break; // "6 saade teen sau": a new number starts
      pending = MODIFIERS[t];
      continue;
    }
    if (t in FIXED) {
      if (any && current !== 0) break; // "6 dedh sau" is 6 and 150, not 750
      current += FIXED[t]; any = true; lastWasDigit = false; continue;
    }
    const dv = digitValue(t);
    const wv = WORDS[t];
    if (dv != null || wv != null) {
      if (wv != null && WEAK.has(t) && !any) {
        const nx = tokens[i + 1] || '';
        const strongNext = nx in MULTIPLIERS || nx in UNITS || nx in WORDS || ['rupaye', 'rupay', 'rupye', 'rupis', 'rs', 'rupees'].includes(nx);
        // "udhaar liya saath ka" is ₹60; "uske saath ka" is "with him"
        const prev = tokens[i - 1] || '';
        // "Rs saath", "for saat": after a price word it can only be money
        if (prev === 'rs' || prev === 'for') { /* a number */ } else {
        const sixtyOf = ((t === 'sath' || t === 'sat') && ['ka', 'ki'].includes(nx) && !/^(ke|uske|unke|iske|inke|mere|tere|apne|hamare|tumhare)$/.test(prev))
          // "anda diya saat ka": a price right after the verb
          || (['ka', 'ki'].includes(nx) && /^(diya|diye|di|liya|liye|li|becha|bechi|beche|kharida|kharide)$/.test(prev));
        if (!strongNext && !sixtyOf) break;
        }
      }
      // Two bare values in a row ("500 300") are two numbers, not one.
      if (any && current !== 0 && (lastWasDigit || dv != null) && !(afterHundred && dv != null && dv < 100 && !lastWasDigit)) break;
      // "baarah ek sau": Hindi words 1-99 are whole, so word after word starts a new number.
      // Only English tens take a unit after them ("twenty five").
      if (any && current !== 0 && wv != null && !afterHundred && !(current >= 20 && current < 100 && current % 10 === 0 && wv < 10 && /^[a-z]+ty$/.test(tokens[i - 1]))) break;
      afterHundred = false;
      let v = dv != null ? dv : wv;
      if (pending) { v += pending; pending = 0; }
      current += v;
      any = true;
      lastWasDigit = dv != null;
      continue;
    }
    if (t in MULTIPLIERS) {
      // "k" only counts right after a digit: "4.5 k"
      if (t === 'k' && !any) break;
      if (t === 'so' && !any) break;
      const m = MULTIPLIERS[t];
      if (current === 0) current = 1;
      if (pending) { current += pending; pending = 0; }
      if (m === 100) current *= 100;
      else { total += current * m; current = 0; }
      any = true;
      lastWasDigit = false;
      afterHundred = m === 100;
      continue;
    }
    break;
  }
  if (!any) return null;
  const value = Math.round((total + current) * 100) / 100;
  if (!(value > 0)) return null;
  return { value, start, end: i, text: tokens.slice(start, i).join(' ') };
}

/** Parse a whole short utterance as a single number, e.g. "chhe sau" -> 600. */
export function parseLoneNumber(tokens) {
  const spans = findNumbers(tokens);
  return spans.length === 1 ? spans[0].value : null;
}
