import { transliterate, skeleton, hasDevanagari } from './translit.js';
import { devanagariNumbers } from './numbers.js';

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
  sel: 'sale', parchej: 'purchase', tuvards: 'towards', tovards: 'towards', dyuj: 'dues', dyus: 'dues', mor: 'more', bil: 'bill', onlain: 'online', stak: 'stock', stok: 'stock', paket: 'packet',
}).map(([k, v]) => [k, skeleton(v)]));
