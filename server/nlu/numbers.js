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
  // English
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60,
  seventy: 70, eighty: 80, ninety: 90,
};

const MULTIPLIERS = {
  sau: 100, so: 100, hundred: 100,
  hajar: 1000, hajaar: 1000, hazar: 1000, thousand: 1000, k: 1000,
  lakh: 100000, lac: 100000, lakhs: 100000,
  karod: 10000000, crore: 10000000,
};

const MODIFIERS = { sade: 0.5, sadhe: 0.5, sava: 0.25, savva: 0.25, paune: -0.25, pone: -0.25 };
const FIXED = { dedh: 1.5, derh: 1.5, dhai: 2.5, dhaai: 2.5, adhai: 2.5 };

// Words that are numbers only when another number word or a unit follows.
// "do" also means "give", "sat" can be noise, "che" etc.
const WEAK = new Set(['do', 'sat', 'che', 'ak', 'so', 'tin', 'sath', 'nao', 'pach', 'k']);

export const MONEY_AFTER = new Set(['rupaye', 'rupay', 'rupe', 'rupiya', 'rupee', 'rupees', 'rs', 'rs.', 'inr', 'ka', 'ki', 'ke', 'rupaya', 'taka', 'bucks']);
export const UNITS = {
  kilo: 'kg', kg: 'kg', kilogram: 'kg', gram: 'g', gm: 'g', g: 'g',
  litre: 'litre', liter: 'litre', ltr: 'litre', l: 'litre',
  packet: 'packet', paket: 'packet', pack: 'packet', pkt: 'packet',
  bori: 'bori', bora: 'bori', bag: 'bori', dabba: 'dabba', dibba: 'dabba', box: 'dabba',
  piece: 'piece', pis: 'piece', pc: 'piece', nag: 'piece', darjan: 'dozen', dozen: 'dozen',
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
  for (; i < tokens.length; i++) {
    const t = tokens[i];
    if (t in MODIFIERS) {
      if (!isNumberish(tokens[i + 1] || '')) break;
      pending = MODIFIERS[t];
      continue;
    }
    if (t in FIXED) { current += FIXED[t]; any = true; lastWasDigit = false; continue; }
    const dv = digitValue(t);
    const wv = WORDS[t];
    if (dv != null || wv != null) {
      if (wv != null && WEAK.has(t) && !any) {
        const nx = tokens[i + 1] || '';
        const strongNext = nx in MULTIPLIERS || nx in UNITS || nx in WORDS || ['rupaye', 'rupay', 'rs', 'rupees'].includes(nx);
        if (!strongNext) break;
      }
      // Two bare values in a row ("500 300") are two numbers, not one.
      if (any && current !== 0 && (lastWasDigit || dv != null)) break;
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
