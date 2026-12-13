import { transliterate, skeleton } from './translit.js';
import { MONEY_AFTER } from './numbers.js';

function has(s, re) { return re.test(s); }

export function lev(a, b) {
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

export function similar(a, b) {
  if (a === b) return true;
  if (a.length >= 5 && b.length >= 5) return lev(a, b) <= 1;
  return false;
}

// Names: also "rajo" for "raju", "sunila" for "sunita" is not (only the last vowel may differ)
export function similarName(a, b) {
  if (similar(a, b)) return true;
  return a.length >= 4 && a.length === b.length && a.slice(0, -1) === b.slice(0, -1) && /[aeiou]$/.test(a) && /[aeiou]$/.test(b);
}

// Consonants only: "palegi" and "parle g" both read as one item ("plg" vs "prlg")
export const consonants = (s) => s.replace(/[^a-z]/g, '').replace(/[aeiouy]/g, '');

// Words that can never be a person's name.
export const NOT_NAMES = new Set(`
chotu chhotu mandi dekho dekhiye suno suniye likho likhiye likh haan han ha accha acha theek thik arre are bhai bhaiya ok okay aj kal parso maine mene hamne humne main mai ham hum mera meri mere apna apne unhone usne isne inhone vo voh ye yeh
ek do tin char panch customer grahak kisi koi sab sabhi log dukan shop aur and ne ko se ka ki ke me mein par pe
rs rupaye rupay sale udhar udhari baki jama kharcha kharch stock mal saman samaan payment cash nakad upi paise paisa
uska uske unka unke iska iske total kitna kitni kitne kaun kis kya hua hui hai tha thi the din hafte mahine sir
bhaiya didi uncle aunty thok vholesaler vholsel supplier mohalle vale vala vali purana purane puraani naya nai subah sham shaam rat raat dopahar abhi
`.trim().split(/\s+/).map(skeleton));

// Everyday kirana goods (from a 110-item kirana list) that a shop may not have added yet.
// They are never customer names, and never a fuzzy match for a listed item ("achar" is not "arhar").
export const GOODS = new Set(`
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

export const qualified = (tokens, j, k) => GENERIC_ITEM.has(k) && QUALIFIER.has(tokens[j - 1]);

export const STOP_AFTER_NAME = new Set(['ne', 'ko', 'se', 'ka', 'ki', 'ke', 'ji', 'bhai', 'bhaiya', 'didi', 'amma', 'chacha', 'sahab', 'uncle', 'aunty', 'ji.']);

// Numbers followed by these are counts, not rupees ("12 customer aaye")
export const COUNT_WORDS = new Set(['customer', 'customers', 'grahak', 'log', 'logon', 'bar', 'din', 'ghante', 'ghanta', 'minute', 'admi', 'banda', 'bande',
  'tarikh', 'tarik', 'tarkh', 'date', 'hafte', 'hafta', 'mahine', 'mahina', 'saptah']);
