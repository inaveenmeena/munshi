// Rough Devanagari -> Roman transliteration, good enough to match shopkeeper
// vocabulary and names spoken in Hindi script ("रमेश ने पांच सौ उधार लिया").
// It is not a linguistic transliterator; it only needs to land near the
// Hinglish spellings people type, which skeleton() then normalises further.

const VOWELS = {
  'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo', 'ऋ': 'ri',
  'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऑ': 'o',
};
const MATRAS = {
  'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'ृ': 'ri',
  'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'o',
};
const CONSONANTS = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n',
  'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
  'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
  'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h',
  'क़': 'q', 'ख़': 'kh', 'ग़': 'g', 'ज़': 'z', 'ड़': 'd', 'ढ़': 'dh', 'फ़': 'f', 'य़': 'y',
};
const NUKTA_BASE = { 'क': 'क़', 'ख': 'ख़', 'ग': 'ग़', 'ज': 'ज़', 'ड': 'ड़', 'ढ': 'ढ़', 'फ': 'फ़', 'य': 'य़' };
const DIGITS = { '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9' };
const VIRAMA = '्';
const NUKTA = '़';
const ANUSVARA = 'ं';
const CHANDRABINDU = 'ँ';
const VISARGA = 'ः';

export function hasDevanagari(s) {
  return /[ऀ-ॿ]/.test(s);
}

// Build syllable units, then apply Hindi schwa deletion:
//   • the inherent "a" of the last consonant is silent   (रमेश -> ramesh)
//   • a medial inherent "a" between two voiced syllables is silent
//                                                           (किसका -> kiskaa, मंगवाया -> mangvaayaa)
function translitWord(word) {
  const chars = [...word.normalize('NFC')];
  const units = []; // { c: consonant text, v: vowel text, inherent: bool, tail: '' }
  for (let i = 0; i < chars.length; i++) {
    let c = chars[i];
    if (chars[i + 1] === NUKTA && NUKTA_BASE[c]) { c = NUKTA_BASE[c]; i++; }
    if (CONSONANTS[c]) {
      const u = { c: CONSONANTS[c], v: '', inherent: false, tail: '' };
      const next = chars[i + 1];
      if (next === VIRAMA) { i++; }
      else if (MATRAS[next]) { u.v = MATRAS[next]; i++; }
      else { u.v = 'a'; u.inherent = true; }
      units.push(u);
      continue;
    }
    if (VOWELS[c]) { units.push({ c: '', v: VOWELS[c], inherent: false, tail: '' }); continue; }
    const last = units[units.length - 1];
    const extra = c === ANUSVARA || c === CHANDRABINDU ? 'n' : c === VISARGA ? 'h' : DIGITS[c] ?? c;
    if (last && (c === ANUSVARA || c === CHANDRABINDU || c === VISARGA)) { last.tail += extra; last.inherent = false; }
    else units.push({ c: extra, v: '', inherent: false, tail: '' });
  }
  const voiced = (u) => u && u.v !== '';
  // word-final schwa
  const lastU = units[units.length - 1];
  if (units.length > 1 && lastU.inherent && !lastU.tail) lastU.v = '';
  // medial schwa: C(a) between a voiced syllable and a following consonant+vowel
  for (let i = 1; i < units.length - 1; i++) {
    const u = units[i];
    if (u.inherent && !u.tail && voiced(units[i - 1]) && units[i + 1].c && voiced(units[i + 1]) && units[i + 1].v !== '') {
      u.v = '';
      i++; // never drop two schwas in a row
    }
  }
  return units.map((u) => u.c + u.v + u.tail).join('');
}

export function transliterate(text) {
  if (!hasDevanagari(text)) return text;
  return text.replace(/[ऀ-ॿ]+/g, (w) => translitWord(w)).replace(/।/g, '.');
}

/**
 * Skeleton form for fuzzy matching: collapses the many ways the same Hindi
 * word is spelled in Roman script (udhaar/udhar, hazaar/hajar, wapas/vapas).
 */
export function skeleton(s) {
  return String(s)
    .toLowerCase()
    .replace(/aa+/g, 'a')
    .replace(/ee+/g, 'i')
    .replace(/oo+/g, 'u')
    .replace(/z/g, 'j')
    .replace(/w/g, 'v')
    .replace(/ph/g, 'f')
    .replace(/q/g, 'k')
    .replace(/([bcdfghjklmnpqrstvxyz])\1+/g, '$1')
    .replace(/[^a-z0-9.₹?\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
