// Vocabulary for the synthetic shop-talk generator (scripts/synth/generate.js).
// Everything here is invented: no real customers or shop data.
// Each entry carries the words a shopkeeper would say (Latin and Devanagari) and the
// canonical value the label must hold, so a label is always known when text is made.

// ------------------------------------------------------------------ numbers
// Hindi cardinals 1..99. They are irregular, so every one is listed (index = value).
export const HI_NUM = [null,
  'ek', 'do', 'teen', 'chaar', 'paanch', 'chhah', 'saat', 'aath', 'nau', 'das',
  'gyaarah', 'baarah', 'terah', 'chaudah', 'pandrah', 'solah', 'satrah', 'athaarah', 'unnees', 'bees',
  'ikkees', 'baaees', 'teyees', 'chaubees', 'pachchees', 'chhabbees', 'sattaaees', 'atthaaees', 'untees', 'tees',
  'ikattees', 'battees', 'taintees', 'chauntees', 'paintees', 'chhattees', 'saintees', 'adtees', 'untaalees', 'chaalees',
  'iktaalees', 'bayaalees', 'taintaalees', 'chavaalees', 'paintaalees', 'chhiyaalees', 'saintaalees', 'adtaalees', 'unchaas', 'pachaas',
  'ikyaavan', 'baavan', 'tirpan', 'chauvan', 'pachpan', 'chhappan', 'sattaavan', 'atthaavan', 'unsath', 'saath',
  'iksath', 'baasath', 'tirsath', 'chaunsath', 'painsath', 'chhiyaasath', 'sadsath', 'adsath', 'unhattar', 'sattar',
  'ikhattar', 'bahattar', 'tihattar', 'chauhattar', 'pachhattar', 'chhihattar', 'sathattar', 'athhattar', 'unaasi', 'assi',
  'ikyaasi', 'bayaasi', 'tiraasi', 'chauraasi', 'pachaasi', 'chhiyaasi', 'sattaasi', 'atthaasi', 'navaasi', 'nabbe',
  'ikyaanave', 'baanave', 'tiraanave', 'chauraanave', 'pachaanave', 'chhiyaanave', 'sattaanave', 'atthaanave', 'ninyaanave',
];
export const DEV_NUM = [null,
  'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ', 'दस',
  'ग्यारह', 'बारह', 'तेरह', 'चौदह', 'पंद्रह', 'सोलह', 'सत्रह', 'अठारह', 'उन्नीस', 'बीस',
  'इक्कीस', 'बाईस', 'तेईस', 'चौबीस', 'पच्चीस', 'छब्बीस', 'सत्ताईस', 'अट्ठाईस', 'उनतीस', 'तीस',
  'इकतीस', 'बत्तीस', 'तैंतीस', 'चौंतीस', 'पैंतीस', 'छत्तीस', 'सैंतीस', 'अड़तीस', 'उनतालीस', 'चालीस',
  'इकतालीस', 'बयालीस', 'तैंतालीस', 'चवालीस', 'पैंतालीस', 'छियालीस', 'सैंतालीस', 'अड़तालीस', 'उनचास', 'पचास',
  'इक्यावन', 'बावन', 'तिरपन', 'चौवन', 'पचपन', 'छप्पन', 'सत्तावन', 'अट्ठावन', 'उनसठ', 'साठ',
  'इकसठ', 'बासठ', 'तिरसठ', 'चौंसठ', 'पैंसठ', 'छियासठ', 'सड़सठ', 'अड़सठ', 'उनहत्तर', 'सत्तर',
  'इकहत्तर', 'बहत्तर', 'तिहत्तर', 'चौहत्तर', 'पचहत्तर', 'छिहत्तर', 'सतहत्तर', 'अठहत्तर', 'उन्यासी', 'अस्सी',
  'इक्यासी', 'बयासी', 'तिरासी', 'चौरासी', 'पचासी', 'छियासी', 'सत्तासी', 'अट्ठासी', 'नवासी', 'नब्बे',
  'इक्यानवे', 'बानवे', 'तिरानवे', 'चौरानवे', 'पचानवे', 'छियानवे', 'सत्तानवे', 'अट्ठानवे', 'निन्यानवे',
];
const W = {
  latin: { num: HI_NUM, sau: 'sau', hazaar: 'hazaar', dedh: 'dedh', dhaai: 'dhaai', saade: 'saade', savaa: 'savaa', paune: 'paune' },
  dev: { num: DEV_NUM, sau: 'सौ', hazaar: 'हज़ार', dedh: 'डेढ़', dhaai: 'ढाई', saade: 'साढ़े', savaa: 'सवा', paune: 'पौने' },
};

/** Plain spoken form of an integer 1..99999: 4750 -> "chaar hazaar saat sau pachaas". */
export function spell(n, script = 'latin') {
  if (!Number.isInteger(n) || n < 1 || n > 99999) throw new RangeError(`spell: ${n}`);
  const w = W[script];
  if (n < 100) return w.num[n];
  if (n < 1000) {
    const h = Math.floor(n / 100), r = n % 100;
    return `${w.num[h]} ${w.sau}${r ? ' ' + w.num[r] : ''}`;
  }
  const t = Math.floor(n / 1000), r = n % 1000;
  return `${w.num[t]} ${w.hazaar}${r ? ' ' + spell(r, script) : ''}`;
}

/**
 * Every way people commonly say n, each exact: plain, "baarah sau" for 1200,
 * and the fraction words (dedh 1.5, dhaai 2.5, saade +0.5, savaa +0.25, paune -0.25).
 */
export function spellings(n, script = 'latin') {
  const w = W[script];
  const out = [spell(n, script)];
  for (const [unit, size] of [[w.sau, 100], [w.hazaar, 1000]]) {
    if (n === 1.5 * size) out.push(`${w.dedh} ${unit}`);
    if (n === 2.5 * size) out.push(`${w.dhaai} ${unit}`);
    const whole = Math.floor(n / size), rest = n - whole * size;
    if (whole >= 3 && whole <= 99 && rest === size / 2) out.push(`${w.saade} ${w.num[whole]} ${unit}`);
    if (whole >= 2 && whole <= 99 && rest === size / 4) out.push(`${w.savaa} ${w.num[whole]} ${unit}`);
    if (whole >= 1 && whole <= 98 && rest === (3 * size) / 4) out.push(`${w.paune} ${w.num[whole + 1]} ${unit}`);
  }
  // 1100..9999 counted in hundreds: "baarah sau", "baarah sau pachaas"
  if (n >= 1100 && n < 10000 && Math.floor(n / 100) % 10 !== 0) {
    const h = Math.floor(n / 100), r = n % 100;
    out.push(`${w.num[h]} ${w.sau}${r ? ' ' + w.num[r] : ''}`);
  }
  return [...new Set(out)];
}

// Quantity words (value -> words); the unit is said after them.
export const QTY_WORDS = {
  latin: { 0.5: 'aadha', 1.5: 'dedh', 2.5: 'dhaai' },
  dev: { 0.5: 'आधा', 1.5: 'डेढ़', 2.5: 'ढाई' },
  en: { 0.5: 'half' },
};
// A quarter kilo is "ek paav" with no unit word after it.
export const PAAV = { latin: 'ek paav', dev: 'एक पाव' };
export const UNIT_WORDS = {
  kg: { latin: ['kilo', 'kg'], dev: ['किलो'], en: ['kg', 'kilo'] },
  litre: { latin: ['litre', 'liter'], dev: ['लीटर'], en: ['litre'] },
  packet: { latin: ['packet'], dev: ['पैकेट'], en: ['packet'] },
  piece: { latin: ['piece'], dev: ['पीस'], en: ['piece'] },
};

// ----------------------------------------------------------------- catalog
// price: a typical counter price per unit in rupees, so item amounts look real.
// aliases: what the shop's item list holds. say: unambiguous words for generated speech
// (bare "chai" is left out: it is also the tea-and-snacks expense).
export const PRODUCTS = [
  { name: 'Cheeni (Sugar)', price: 45, unit: 'kg', aliases: ['cheeni', 'chini', 'shakkar', 'sugar', 'चीनी', 'शक्कर'], say: { latin: ['cheeni', 'chini', 'shakkar'], dev: ['चीनी', 'शक्कर'], en: ['sugar'] } },
  { name: 'Chawal (Rice)', price: 60, unit: 'kg', aliases: ['chawal', 'rice', 'चावल'], say: { latin: ['chawal'], dev: ['चावल'], en: ['rice'] } },
  { name: 'Atta', price: 40, unit: 'kg', aliases: ['atta', 'aata', 'flour', 'आटा'], say: { latin: ['atta', 'aata'], dev: ['आटा'], en: ['flour', 'atta'] } },
  { name: 'Toor Dal', price: 140, unit: 'kg', aliases: ['dal', 'daal', 'toor', 'arhar', 'दाल'], say: { latin: ['dal', 'toor dal', 'arhar dal'], dev: ['दाल', 'अरहर दाल'], en: ['toor dal'] } },
  { name: 'Sarson Tel (Oil)', price: 170, unit: 'litre', aliases: ['tel', 'oil', 'sarson', 'तेल'], say: { latin: ['sarson tel', 'tel'], dev: ['सरसों तेल', 'तेल'], en: ['mustard oil', 'oil'] } },
  { name: 'Namak (Salt)', price: 25, unit: 'packet', aliases: ['namak', 'salt', 'नमक'], say: { latin: ['namak'], dev: ['नमक'], en: ['salt'] } },
  { name: 'Chai Patti (Tea)', price: 120, unit: 'packet', aliases: ['chai patti', 'chaipatti', 'patti', 'tea', 'चाय'], say: { latin: ['chai patti'], dev: ['चाय पत्ती'], en: ['tea leaves'] } },
  { name: 'Gud (Jaggery)', price: 60, unit: 'kg', aliases: ['gud', 'gur', 'jaggery', 'गुड़', 'गुड'], say: { latin: ['gud', 'gur'], dev: ['गुड़'], en: ['jaggery'] } },
  { name: 'Maggi', price: 14, unit: 'packet', aliases: ['maggi', 'noodles', 'मैगी'], say: { latin: ['maggi', 'magi'], dev: ['मैगी'], en: ['maggi'] } },
  { name: 'Sabun (Soap)', price: 35, unit: 'piece', aliases: ['sabun', 'soap', 'साबुन'], say: { latin: ['sabun'], dev: ['साबुन'], en: ['soap'] } },
  { name: 'Parle-G', price: 10, unit: 'packet', aliases: ['parle g', 'parle-g', 'parleji', 'पारले जी'], say: { latin: ['parle g', 'parle-g'], dev: ['पारले जी'], en: ['parle-g'] } },
  { name: 'Doodh (Milk)', price: 33, unit: 'packet', aliases: ['doodh', 'dudh', 'milk', 'दूध'], say: { latin: ['doodh', 'dudh'], dev: ['दूध'], en: ['milk'] } },
  { name: 'Anda (Egg)', price: 7, unit: 'piece', aliases: ['anda', 'ande', 'egg', 'eggs', 'अंडा', 'अंडे'], say: { latin: ['ande', 'anda'], dev: ['अंडे'], en: ['eggs'] } },
  { name: 'Besan', price: 90, unit: 'kg', aliases: ['besan', 'बेसन'], say: { latin: ['besan'], dev: ['बेसन'], en: ['besan'] } },
  { name: 'Haldi', price: 30, unit: 'packet', aliases: ['haldi', 'turmeric', 'हल्दी'], say: { latin: ['haldi'], dev: ['हल्दी'], en: ['turmeric'] } },
];

// --------------------------------------------------------------- customers
// Invented names; first names all differ (no namesakes); none is a shop word.
// g: grammatical gender for Hindi verb agreement ("le gaya" / "le gayi").
export const CUSTOMERS = [
  ['Ramesh', 'रमेश', 'm'], ['Mohan', 'मोहन', 'm'], ['Sunita', 'सुनीता', 'f'], ['Imran', 'इमरान', 'm'], ['Gopal', 'गोपाल', 'm'],
  ['Lakshmi', 'लक्ष्मी', 'f'], ['Arjun', 'अर्जुन', 'm'], ['Kavita', 'कविता', 'f'], ['Salim', 'सलीम', 'm'], ['Pooja', 'पूजा', 'f'],
  ['Rajesh', 'राजेश', 'm'], ['Meena', 'मीना', 'f'], ['Dinesh', 'दिनेश', 'm'], ['Anita', 'अनीता', 'f'], ['Farhan', 'फ़रहान', 'm'],
  ['Geeta', 'गीता', 'f'], ['Harish', 'हरीश', 'm'], ['Jyoti', 'ज्योति', 'f'], ['Kishore', 'किशोर', 'm'], ['Rekha', 'रेखा', 'f'],
  ['Manoj', 'मनोज', 'm'], ['Neha', 'नेहा', 'f'], ['Prakash', 'प्रकाश', 'm'], ['Shabnam', 'शबनम', 'f'], ['Sanjay', 'संजय', 'm'],
  ['Usha', 'उषा', 'f'], ['Vijay', 'विजय', 'm'], ['Yusuf', 'यूसुफ़', 'm'], ['Kamla', 'कमला', 'f'], ['Deepak', 'दीपक', 'm'],
  ['Ganesh', 'गणेश', 'm'], ['Naresh', 'नरेश', 'm'], ['Pappu', 'पप्पू', 'm'], ['Raju', 'राजू', 'm'], ['Vinod', 'विनोद', 'm'],
  ['Savita', 'सविता', 'f'], ['Bablu', 'बबलू', 'm'], ['Nasreen', 'नसरीन', 'f'], ['Hemant', 'हेमंत', 'm'], ['Asha', 'आशा', 'f'],
].map(([name, dev, g]) => ({ name, dev, g }));

// ------------------------------------------------------------ other words
export const PAY = {
  cash: { latin: ['cash', 'nakad', 'nagad'], dev: ['नकद', 'कैश'], en: ['cash'] },
  upi: { latin: ['upi', 'UPI', 'paytm', 'phonepe', 'phone pe', 'gpay', 'google pay', 'online'], dev: ['यूपीआई', 'ऑनलाइन', 'पेटीएम'], en: ['UPI', 'GPay', 'PhonePe', 'online'] },
};

export const EXPENSE = {
  rent: { latin: ['dukaan ka kiraya', 'kiraya'], dev: ['दुकान का किराया', 'किराया'], en: ['shop rent', 'rent'] },
  electricity: { latin: ['bijli ka bill', 'light bill'], dev: ['बिजली का बिल'], en: ['electricity bill'] },
  salary: { latin: ['helper ki tankhah', 'ladke ki salary'], dev: ['हेल्पर की तनख्वाह'], en: ["helper's salary"] },
  transport: { latin: ['auto ka bhada', 'tempo ka bhada'], dev: ['ऑटो का भाड़ा'], en: ['tempo fare'] },
  'chai-nashta': { latin: ['chai nashta', 'chai paani'], dev: ['चाय नाश्ता'], en: ['tea and snacks'] },
  repair: { latin: ['fridge ki marammat', 'mistri ka kaam'], dev: ['फ्रिज की मरम्मत'], en: ['fridge repair'] },
  packaging: { latin: ['thaili', 'polythene'], dev: ['थैली'], en: ['carry bags'] },
  'phone-internet': { latin: ['mobile recharge', 'wifi bill'], dev: ['मोबाइल रिचार्ज'], en: ['mobile recharge'] },
};

// Spoken filler a recogniser passes through; adds no meaning.
export const FILLERS = ['haan', 'accha', 'bhaiya', 'arre', 'suno'];
// Spelling drift a recogniser produces; every variant means the same word.
export const SPELLING = {
  udhaar: ['udhar', 'udhari'], rupaye: ['rupay', 'rupees'], khate: ['khaate'], saamaan: ['samaan', 'saman'], baad: ['bad'],
};
