// Localisation. Every interface string lives here, in four registers:
// hi (Devanagari Hindi), hinglish (Roman Hindi), en, ta (Tamil).
// Server answers arrive as { hi, hinglish, en }; Tamil falls back to English.

// Order = how often a kirana owner picks it. `sample` shows each register in its own script.
export const LANGS = [
  { id: 'hinglish', label: 'Hinglish', speech: 'hi-IN', sample: 'Aaj ki bikri ₹1,250 · Ramesh ka udhaar ₹300' },
  { id: 'hi', label: 'हिंदी', speech: 'hi-IN', sample: 'आज की बिक्री ₹1,250 · रमेश का उधार ₹300' },
  { id: 'en', label: 'English', speech: 'en-IN', sample: "Today's sales ₹1,250 · Ramesh owes ₹300" },
  { id: 'ta', label: 'தமிழ்', speech: 'ta-IN', sample: 'இன்றைய விற்பனை ₹1,250' },
];

/**
 * First-run language, before the shopkeeper picks one. A phone set to Hindi or Tamil reads
 * that script. Most Indian phones are set to English (India) while the owner speaks and texts
 * Hinglish, so everyone else gets Hinglish (a laptop too: the shop's own words come first).
 */
export function defaultLang(nav = typeof navigator === 'undefined' ? {} : navigator) {
  const tags = (nav.languages?.length ? nav.languages : [nav.language || '']).map((x) => String(x).toLowerCase());
  const first = tags[0] || '';
  if (first.startsWith('hi')) return 'hi';
  if (first.startsWith('ta')) return 'ta';
  return 'hinglish'; // how shopkeepers talk and type, on a phone or a laptop
}

/**
 * How the shopkeeper talks, separate from what they read. An English screen does not mean
 * English speech: most owners who read English still talk Hinglish, and an en-IN recogniser
 * turns "do sau ka saman becha" into nonsense. So speech defaults to Hindi/Hinglish unless
 * the screen is Tamil, and can be changed on its own in Settings.
 */
export const SPEECH = [
  { id: 'hi-IN', label: { en: 'Hindi', hi: 'हिंदी', hinglish: 'Hindi', ta: 'Hindi' } }, // also hears Hinglish
  { id: 'en-IN', label: { en: 'English', hi: 'English', hinglish: 'English', ta: 'English' } },
  { id: 'ta-IN', label: { en: 'Tamil', hi: 'तमिल', hinglish: 'Tamil', ta: 'தமிழ்' } },
];
export const defaultSpeech = (lang) => (lang === 'ta' ? 'ta-IN' : 'hi-IN');

const s = (hi, hinglish, en, ta) => ({ hi, hinglish, en, ta });

export const STR = {
  greet: s('नमस्ते! बताइए, आज दुकान में क्या हुआ?', 'Namaste! Bataiye, aaj dukaan mein kya hua?', 'Namaste! Tell me what happened in the shop today.', 'வணக்கம்! இன்று கடையில் என்ன நடந்தது?'),
  greetDone1: s('आज 1 एंट्री दर्ज हुई। और क्या हुआ?', 'Aaj 1 entry darj hui. Aur kya hua?', '1 entry recorded today. What else happened?', 'இன்று 1 பதிவு. வேறு என்ன?'),
  greetDone: s('आज {n} एंट्री दर्ज हुईं। और क्या हुआ?', 'Aaj {n} entries darj huin. Aur kya hua?', '{n} entries recorded today. What else happened?', 'இன்று {n} பதிவுகள். வேறு என்ன?'),
  tapToSpeak: s('दबाकर बोलिए', 'Dabakar boliye', 'Tap and speak', 'தட்டி பேசுங்கள்'),
  listening: s('सुन रहा हूँ…', 'Sun raha hoon…', 'Listening…', 'கேட்கிறேன்…'),
  thinking: s('समझ रहा हूँ…', 'Samajh raha hoon…', 'Working it out…', 'புரிந்துகொள்கிறேன்…'),
  stopHint: s('बोलकर रुकिए, या दोबारा दबाइए', 'Bolkar rukiye, ya dobara dabaiye', 'Pause when done, or tap again', 'பேசி முடித்ததும் நிறுத்துங்கள்'),
  typeInstead: s('लिखकर बताइए', 'Likhkar bataiye', 'Type instead', 'தட்டச்சு செய்யுங்கள்'),
  send: s('भेजें', 'Bhejein', 'Send', 'அனுப்பு'),
  trySaying: s('ऐसे बोलकर देखिए', 'Aise bolkar dekhiye', 'Try saying', 'இப்படிச் சொல்லுங்கள்'),
  today: s('आज', 'Aaj', 'Today', 'இன்று'),
  sales: s('आज की बिक्री', 'Aaj ki bikri', "Today's sales", 'இன்றைய விற்பனை'),
  cashIn: s('नकद आया', 'Nakad aaya', 'Cash in', 'பணம் வந்தது'),
  creditGiven: s('उधार दिया', 'Udhaar diya', 'Given on credit', 'கடன் கொடுத்தது'),
  collected: s('वसूली', 'Vasooli', 'Collected', 'வசூல்'),
  spent: s('खर्चा + माल', 'Kharcha + maal', 'Spent + stock', 'செலவு + சரக்கு'),
  owed: s('बाकी उधार', 'Baaki udhaar', 'Udhaar pending', 'நிலுவைக் கடன்'),
  owedFrom: s('{n} ग्राहकों से लेने हैं', '{n} customers se lene hain', '{n} customers owe you', '{n} வாடிக்கையாளர்கள்'),
  notProfit: s('यह बिक्री है, मुनाफ़ा नहीं', 'Yeh bikri hai, munafa nahi', 'This is sales, not profit', 'விற்பனை லாபம் அல்ல'),
  quick: s('जल्दी करें', 'Jaldi karein', 'Quick actions', 'விரைவு செயல்கள்'),
  qSale: s('बिक्री', 'Bikri', 'Sale', 'விற்பனை'),
  qCredit: s('उधार लिखें', 'Udhaar likhein', 'Add udhaar', 'கடன் எழுது'),
  qPayment: s('पैसे आए', 'Paise aaye', 'Payment in', 'பணம் வந்தது'),
  qExpense: s('खर्चा', 'Kharcha', 'Expense', 'செலவு'),
  attention: s('ध्यान दें', 'Dhyaan dein', 'Needs attention', 'கவனிக்கவும்'),
  lowStock: s('{n} सामान कम हैं', '{n} samaan kam hain', '{n} items running low', '{n} பொருட்கள் குறைவு'),
  goalTitle: s('आज का लक्ष्य', 'Aaj ka target', 'Today’s goal', 'இன்றைய இலக்கு'),
  goalEdit: s('बदलें', 'Badlein', 'Change', 'மாற்று'),
  goalLeft: s('{amt} और बिक्री, फिर लक्ष्य पूरा।', '{amt} aur bikri, phir target poora.', '{amt} more in sales to reach it.', 'இலக்குக்கு இன்னும் {amt}.'),
  goalDone: s('लक्ष्य पूरा! बहुत बढ़िया दिन।', 'Target poora! Bahut badhiya din.', 'Goal reached. A great day.', 'இலக்கை அடைந்தீர்கள்!'),
  goalSheetS: s('रोज़ कितनी बिक्री हो तो अच्छा दिन? मुंशी उसी से गिनेगा।', 'Roz kitni bikri ho to achha din? Munshi usi se ginega.', 'How much in sales makes a good day? Munshi measures each day against it.', 'நல்ல நாளுக்கான விற்பனை எவ்வளவு?'),
  goalAuto: s('अपने-आप', 'Apne-aap', 'Automatic', 'தானாக'),
  streakTitle: s('हिसाब बंद किया', 'Hisaab band kiya', 'Hisaab closed', 'கணக்கு முடித்தது'),
  streakN: s('लगातार {n} दिन', 'Lagataar {n} din', '{n} days in a row', 'தொடர்ந்து {n} நாட்கள்'),
  streak1: s('पहला दिन पूरा', 'Pehla din poora', 'First day done', 'முதல் நாள் முடிந்தது'),
  streakNone: s('आज से शुरू कीजिए', 'Aaj se shuru kijiye', 'Start today', 'இன்று தொடங்குங்கள்'),
  saysStreak: s('आज का हिसाब बंद कीजिए, {n} दिन का सिलसिला बना रहेगा।', 'Aaj ka hisaab band kijiye, {n} din ka silsila bana rahega.', 'Close today’s hisaab to keep your {n}-day streak.', 'தொடர்ச்சியைக் காக்க இன்றைய கணக்கை முடியுங்கள்.'),
  saysClose: s('दिन खत्म? गल्ला गिनकर हिसाब बंद कीजिए।', 'Din khatam? Galla gin kar hisaab band kijiye.', 'Done for the day? Count the drawer and close the hisaab.', 'நாள் முடிந்ததா? கணக்கை முடியுங்கள்.'),
  saysLow: s('{item} बस {qty} {unit} बचा है। सप्लायर को मंगवाएँ?', '{item} bas {qty} {unit} bacha hai. Supplier ko mangwayein?', 'Only {qty} {unit} of {item} left. Order more from your supplier?', '{item} {qty} {unit} மட்டுமே.'),
  saysStuck: s('{name} ने {n} दिन से {amt} नहीं दिए। याद दिलाएँ?', '{name} ne {n} din se {amt} nahi diye. Yaad dilayein?', '{name} hasn’t paid {amt} in {n} days. Send a reminder?', '{name} {n} நாட்களாக {amt} தரவில்லை.'),
  stuckTitle: s('पुराने उधार में फँसा पैसा', 'Purane udhaar mein phansa paisa', 'Money stuck in old udhaar', 'பழைய கடனில் சிக்கிய பணம்'),
  stuckS: s('{n}+ दिन से न लेन, न देन', '{n}+ din se na len, na den', 'No payment or entry for {n}+ days', '{n}+ நாட்களாக எதுவும் இல்லை'),
  stuckDays: s('{n} दिन से कुछ नहीं', '{n} din se kuch nahi', 'Nothing for {n} days', '{n} நாட்கள்'),
  stuckNever: s('कभी कुछ नहीं आया', 'Kabhi kuch nahi aaya', 'Never paid', 'செலுத்தவில்லை'),
  stuckMore: s('और {n} लोग खाते में', 'Aur {n} log khate mein', '{n} more in Khata', 'மேலும் {n}'),
  listenToday: s('आज का हिसाब सुनिए', 'Aaj ka hisaab suniye', 'Hear today’s summary', 'இன்றைய கணக்கைக் கேளுங்கள்'),
  otherPhone: s('दूसरे फ़ोन पर चलाएँ', 'Doosre phone par chalayein', 'Use on another phone', 'இன்னொரு ஃபோனில்'),
  otherPhoneS: s('बेटा, बहू या स्टाफ़ यही बही अपने फ़ोन पर खोल सकते हैं। सब एक ही खाते में लिखा जाता है।', 'Beta, bahu ya staff yahi bahi apne phone par khol sakte hain. Sab ek hi khate mein likha jata hai.', 'Family or staff can open this same book on their phone. Everything goes into one book.', 'குடும்பத்தினர் இதே கணக்கைத் திறக்கலாம்.'),
  otherPhoneHow: s('उसी Wi‑Fi पर यह लिंक खोलिए:', 'Usi Wi‑Fi par yeh link kholiye:', 'On the same Wi‑Fi, open this link:', 'அதே Wi‑Fi-ல் இந்த இணைப்பைத் திறக்கவும்:'),
  sendLink: s('लिंक भेजें', 'Link bhejein', 'Send the link', 'இணைப்பை அனுப்பு'),
  copied: s('लिंक कॉपी हो गया', 'Link copy ho gaya', 'Link copied', 'நகலெடுக்கப்பட்டது'),
  topOwes: s('{name} पर सबसे ज़्यादा {amt} बाकी', '{name} par sabse zyada {amt} baaki', '{name} owes the most: {amt}', '{name} அதிகம்: {amt}'),
  entriesToday: s('आज की एंट्री', 'Aaj ki entries', "Today's entries", 'இன்றைய பதிவுகள்'),
  seeAll: s('सब देखें', 'Sab dekhein', 'See all', 'அனைத்தும்'),
  noEntries: s('आज अभी कोई एंट्री नहीं। माइक दबाकर बोलिए।', 'Aaj abhi koi entry nahi. Mic dabakar boliye.', 'No entries yet today. Tap the mic and speak.', 'இன்று பதிவுகள் இல்லை.'),
  navToday: s('आज', 'Aaj', 'Today', 'இன்று'),
  navKhata: s('खाता', 'Khata', 'Khata', 'கணக்கு'),
  navHisaab: s('हिसाब', 'Hisaab', 'Report', 'அறிக்கை'),
  navStock: s('माल', 'Maal', 'Stock', 'சரக்கு'),
  speak: s('बोलिए', 'Boliye', 'Speak', 'பேசு'),
  confirm: s('सही है', 'Sahi hai', 'Confirm', 'சரி'),
  edit: s('बदलें', 'Badlein', 'Edit', 'மாற்று'),
  cancel: s('रद्द करें', 'Cancel', 'Cancel', 'ரத்து'),
  close: s('बंद करें', 'Band karein', 'Close', 'மூடு'),
  saving: s('सेव हो रहा है…', 'Save ho raha hai…', 'Saving…', 'சேமிக்கிறது…'),
  saved: s('दर्ज हो गया', 'Darj ho gaya', 'Saved', 'சேமிக்கப்பட்டது'),
  queuedNote: s('इंटरनेट नहीं — फ़ोन में रखा है, कनेक्शन आते ही सेव होगा। अभी हिसाब में नहीं जुड़ा।', 'Internet nahi — phone mein rakha hai, connection aate hi save hoga. Abhi hisaab mein nahi juda.', 'No internet — kept on this phone, will save when back online. Not in your totals yet.', 'இணையம் இல்லை — இணைந்ததும் சேமிக்கப்படும்.'),
  failed: s('सेव नहीं हुआ', 'Save nahi hua', 'Not saved', 'சேமிக்கவில்லை'),
  retry: s('फिर कोशिश करें', 'Phir koshish karein', 'Try again', 'மீண்டும்'),
  reverse: s('गलत है? वापस लें', 'Galat hai? Wapas lein', 'Wrong? Reverse', 'தவறா? திரும்பு'),
  cancelled: s('रद्द किया — सेव नहीं हुआ', 'Cancel kiya — save nahi hua', 'Cancelled — not saved', 'ரத்து — சேமிக்கவில்லை'),
  saveAll: s('सब सही है ({n})', 'Sab sahi hai ({n})', 'All correct ({n})', 'அனைத்தும் சரி ({n})'),
  online: s('ऑनलाइन', 'Online', 'Online', 'இணைப்பில்'),
  offline: s('ऑफ़लाइन', 'Offline', 'Offline', 'இணைப்பில்லை'),
  storageFailed: s('फ़ोन में सेव नहीं हुआ। जगह जाँचें और फिर कोशिश करें।', 'Phone mein save nahi hua. Storage check karke phir koshish karein.', 'Could not save on this phone. Check storage and retry.', 'பதிவு சேமிக்கப்படவில்லை. இடத்தைச் சரிபார்த்து மீண்டும் முயலவும்.'),
  syncRejected: s('कुछ एंट्री बही में नहीं गईं। फ़ोन में हैं।', 'Kuch entries bahi mein nahi gayi. Phone mein hain.', 'Some entries are still on this phone only.', 'சில பதிவுகள் இந்தப் போனில் மட்டுமே உள்ளன.'),
  pendingSync: s('{n} सेव बाकी', '{n} save baaki', '{n} to sync', '{n} நிலுவை'),
  syncedToast: s('{n} एंट्री सेव हो गईं', '{n} entries save ho gayin', '{n} entries synced', '{n} பதிவுகள் சேமிக்கப்பட்டன'),
  offlineBanner: s('इंटरनेट नहीं है। आप एंट्री कर सकते हैं — वे फ़ोन में रहेंगी और कनेक्शन आते ही सेव होंगी।', 'Internet nahi hai. Aap entry kar sakte hain — woh phone mein rahengi aur connection aate hi save hongi.', 'You are offline. Entries you confirm stay on this phone and save when you are back online.', 'இணையம் இல்லை. இணைந்ததும் பதிவுகள் சேமிக்கப்படும்.'),
  myShop: s('मेरी दुकान', 'Meri Dukaan', 'My Shop', 'என் கடை'),
  boardSub: s('मुंशी · रोज़ का हिसाब', 'MUNSHI · ROZ KA HISAAB', 'MUNSHI · DAILY ACCOUNTS', 'முன்ஷி · தினசரி கணக்கு'),
  shopName: s('दुकान का नाम', 'Dukaan ka naam', 'Shop name', 'கடையின் பெயர்'),
  todayHisaab: s('आज का हिसाब', 'Aaj ka hisaab', "Today's accounts", 'இன்றைய கணக்கு'),
  khataTitle: s('खाता', 'Khata', 'Customer khata', 'வாடிக்கையாளர் கணக்கு'),
  search: s('नाम खोजें', 'Naam khojein', 'Search name', 'பெயர் தேடு'),
  addCustomer: s('नया ग्राहक', 'Naya grahak', 'New customer', 'புதிய வாடிக்கையாளர்'),
  owes: s('बाकी', 'Baaki', 'Owes', 'நிலுவை'),
  advance: s('एडवांस', 'Advance', 'Advance', 'முன்பணம்'),
  fullLedger: s('पूरा खाता — कुछ भी मिटाया नहीं जाता', 'Poora khata — kuch bhi mitaya nahi jaata', 'Full ledger — nothing is ever deleted', 'முழு கணக்கு'),
  hisaabTitle: s('हिसाब', 'Hisaab', 'Report', 'அறிக்கை'),
  yesterday: s('कल', 'Kal', 'Yesterday', 'நேற்று'),
  week: s('7 दिन', '7 din', '7 days', '7 நாள்'),
  readAloud: s('हिसाब सुनाओ', 'Hisaab sunao', 'Read aloud', 'படித்துக் காட்டு'),
  allEntries: s('सारी एंट्री', 'Saari entries', 'All entries', 'அனைத்து பதிவுகள்'),
  stockTitle: s('माल', 'Maal', 'Stock', 'சரக்கு'),
  stockNote: s('बिक्री में माल और मात्रा बोलें (“2 किलो चीनी 90 की”) तो माल अपने-आप घटता है।', 'Bikri mein maal aur matra bolein (“2 kilo cheeni 90 ki”) to maal apne-aap ghatta hai.', 'Say the item and quantity in a sale (“2 kg cheeni for 90”) and stock goes down by itself.', 'பொருளும் அளவும் சொன்னால் இருப்பு தானாகக் குறையும்.'),
  low: s('कम है', 'Kam hai', 'Low', 'குறைவு'),
  settings: s('सेटिंग्स', 'Settings', 'Settings', 'அமைப்புகள்'),
  language: s('भाषा', 'Bhasha', 'Language', 'மொழி'),
  sound: s('आवाज़ में जवाब', 'Awaaz mein jawab', 'Spoken replies', 'குரல் பதில்'),
  whatsLive: s('क्या चालू है', 'Kya chaalu hai', "What's live", 'என்ன இயங்குகிறது'),
  demo: s('डेमो वाक्य', 'Demo vaakya', 'Demo phrases', 'டெமோ'),
  demoNoWhatsapp: s('डेमो में WhatsApp नहीं खुलता', 'Demo mein WhatsApp nahi khulta', 'WhatsApp stays closed in the demo', 'டெமோவில் WhatsApp திறக்காது'),
  demoNote: s('ये नमूना वाक्य हैं, असली आवाज़ नहीं। हर एंट्री तुरंत लिखी जाती है, Undo एक टैप दूर।', 'Yeh sample sentences hain, asli awaaz nahi. Har entry turant likhi jaati hai, Undo ek tap door.', 'Sample sentences instead of live speech. Each entry saves at once, with Undo one tap away.', 'இவை மாதிரி வாக்கியங்கள்.'),
  amount: s('रकम (₹)', 'Rakam (₹)', 'Amount (₹)', 'தொகை (₹)'),
  customer: s('ग्राहक', 'Grahak', 'Customer', 'வாடிக்கையாளர்'),
  newName: s('नए ग्राहक का नाम', 'Naye grahak ka naam', 'New customer name', 'புதிய பெயர்'),
  date: s('तारीख़', 'Taareekh', 'Date', 'தேதி'),
  category: s('खर्चा किस पर', 'Kharcha kis par', 'Spent on', 'எதற்கு'),
  save: s('सेव करें', 'Save karein', 'Save', 'சேமி'),
  sample: s('नमूना', 'Namoona', 'Sample', 'மாதிரி'),
  fromRecords: s('आपके रिकॉर्ड से गिना गया', 'Aapke record se gina gaya', 'From your saved records', 'உங்கள் பதிவுகளிலிருந்து'),
  ai: s('AI ने समझा — एक बार देख लीजिए', 'AI ne samjha — ek baar dekh lijiye', 'Read by AI — please check once', 'AI புரிந்தது — சரிபார்க்கவும்'),
  heard: s('आपने कहा', 'Aapne kaha', 'You said', 'நீங்கள் சொன்னது'),
  typedLabel: s('लिखा गया', 'Likha gaya', 'Typed', 'தட்டச்சு'),
  demoLabel: s('डेमो — असली आवाज़ नहीं', 'Demo — asli awaaz nahi', 'Demo — not live speech', 'டெமோ'),
  micBlocked: s('माइक की इजाज़त नहीं मिली। ब्राउज़र सेटिंग में माइक चालू करें, या लिखकर बताइए।', 'Mic ki ijaazat nahi mili. Browser setting mein mic chaalu karein, ya likhkar bataiye.', 'Microphone permission was denied. Allow it in browser settings, or type instead.', 'மைக் அனுமதி இல்லை.'),
  noSpeech: s('इस ब्राउज़र में बोलकर लिखना उपलब्ध नहीं। लिखकर बताइए।', 'Is browser mein bolkar likhna available nahi. Likhkar bataiye.', 'Speech is not available in this browser. Please type.', 'இந்த உலாவியில் பேச்சு இல்லை.'),
  notUnderstood: s('माफ़ कीजिए, समझ नहीं आया। फिर से बोलिए, जैसे "मोहन ने 300 वापस दिए"।', 'Maaf kijiye, samajh nahi aaya. Phir se boliye, jaise "Mohan ne 300 wapas diye".', 'Sorry, I did not understand. Try again, e.g. "Mohan ne 300 wapas diye".', 'மன்னிக்கவும், புரியவில்லை.'),
  nothingPending: s('अभी कोई एंट्री पुष्टि के लिए नहीं है।', 'Abhi koi entry pushti ke liye nahi hai.', 'Nothing is waiting for confirmation.', 'உறுதிப்படுத்த எதுவும் இல்லை.'),
  cancelledAll: s('ठीक है, रद्द कर दिया। कुछ सेव नहीं हुआ।', 'Theek hai, cancel kar diya. Kuch save nahi hua.', 'Okay, cancelled. Nothing was saved.', 'சரி, ரத்து செய்தேன்.'),
  // ---- v6: voice/touch, greetings, trust, close the day, sharing
  goodMorning: s('सुप्रभात', 'Suprabhat', 'Good morning', 'காலை வணக்கம்'),
  goodAfternoon: s('नमस्ते', 'Namaste', 'Good afternoon', 'மதிய வணக்கம்'),
  goodEvening: s('शुभ संध्या', 'Shubh sandhya', 'Good evening', 'மாலை வணக்கம்'),
  voiceMode: s('आवाज़', 'Awaaz', 'Voice', 'குரல்'),
  touchMode: s('टच', 'Touch', 'Touch', 'தொடு'),
  modeQ: s('एंट्री कैसे करें?', 'Entry kaise karein?', 'How do you add entries?', 'பதிவு எப்படி?'),
  modeHint: s('टच: जब दुकान में भीड़ या शोर हो', 'Touch: jab dukaan mein bheed ya shor ho', 'Touch: for when the shop is busy or loud', 'தொடு: கடை கூட்டமாக இருக்கும்போது'),
  ready: s('मुंशी तैयार है', 'Munshi taiyaar hai', 'Munshi is ready', 'முன்ஷி தயார்'),
  tellMe: s('बताइए, आज क्या बेचा?', 'Bataiye, aaj kya becha?', 'Tell me what you sold.', 'இன்று என்ன விற்றீர்கள்?'),
  example: s('“रमेश ने 500 का सामान उधार लिया”', '“Ramesh ne 500 ka samaan udhaar liya”', '“Ramesh ne 500 ka samaan udhaar liya”', '“Ramesh ne 500 ka samaan udhaar liya”'),
  sayHint: s('नीचे माइक दबाकर बोलिए', 'Neeche mic dabakar boliye', 'Tap the mic below and say it', 'கீழே உள்ள மைக்கைத் தட்டுங்கள்'),
  tapBill: s('दबाकर लिखिए', 'Dabakar likhiye', 'Tap to write', 'தட்டி எழுதுங்கள்'),
  tapBillS: s('क्या हुआ चुनिए, फिर रकम', 'Kya hua chuniye, phir rakam', 'Pick what happened, then the amount', 'என்ன நடந்தது, பின் தொகை'),
  newBill: s('नई एंट्री', 'Nayi entry', 'New entry', 'புதிய பதிவு'),
  todaysSales: s('आज की बिक्री', 'Aaj ki bikri', "Today's sales", 'இன்றைய விற்பனை'),
  vsYesterday: s('कल से', 'kal se', 'vs yesterday', 'நேற்றை விட'),
  entries: s('एंट्री', 'Entries', 'Entries', 'பதிவுகள்'),
  expenses: s('खर्चे', 'Kharche', 'Expenses', 'செலவுகள்'),
  stop: s('रोकें', 'Rokein', 'Stop', 'நிறுத்து'),
  writing: s('लिख रहा हूँ…', 'Likh raha hoon…', 'Writing it down…', 'எழுதுகிறேன்…'),
  bill: s('बिल', 'Bill', 'Bill', 'பில்'),
  supplier: s('किससे लिया', 'Kisse liya', 'Supplier', 'விநியோகஸ்தர்'),
  payBy: s('कब तक देगा', 'Kab tak dega', 'Pay by', 'செலுத்தும் நாள்'),
  recorded: s('कैसे लिखा', 'Kaise likha', 'Recorded', 'பதிவு'),
  onPhone: s('किस फ़ोन पर', 'Kis phone par', 'On', 'சாதனம்'),
  checkThis: s('Munshi ने अंदाज़ा लगाया — एक बार देख लें', 'Munshi ne andaaza lagaya — ek baar dekh lein', 'Munshi worked this out — check once', 'ஒரு முறை சரிபாருங்கள்'),
  hearIt: s('सुनें', 'Sunein', 'Hear it', 'கேளுங்கள்'),
  deviceName: s('इस फ़ोन का नाम', 'Is phone ka naam', 'Name of this phone', 'இந்த ஃபோனின் பெயர்'),
  deviceHint: s('हर एंट्री पर लिखा जाता है, जैसे "काउंटर फ़ोन"।', 'Har entry par likha jaata hai, jaise "Counter phone".', 'Written on every entry, e.g. "Counter phone".', 'ஒவ்வொரு பதிவிலும் எழுதப்படும்.'),
  item: s('सामान', 'Samaan', 'Item', 'பொருள்'),
  qty: s('मात्रा', 'Qty', 'Qty', 'அளவு'),
  rate: s('भाव', 'Bhav', 'Rate', 'விலை'),
  total: s('कुल', 'Kul', 'Total', 'மொத்தம்'),
  undo: s('वापस लें', 'Wapas lein', 'Undo', 'திரும்பு'),
  restored: s('एंट्री फिर से जोड़ दी', 'Entry phir se jod di', 'Entry added back', 'பதிவு மீண்டும் சேர்க்கப்பட்டது'),
  trust: s('न विज्ञापन, न लोन, न कॉल। आपकी बही आपकी है।', 'Na ads, na loan, na calls. Aapki bahi aapki hai.', 'No ads. No loans. No sales calls. Your book stays yours.', 'விளம்பரம் இல்லை. கடன் அழைப்பு இல்லை.'),
  yourData: s('आपका डेटा', 'Aapka data', 'Your data', 'உங்கள் தரவு'),
  dataS: s('बिना इंटरनेट के भी चलता है, बाद में सिंक होता है।', 'Bina internet ke bhi chalta hai, baad mein sync hota hai.', 'Works without internet and syncs later.', 'இணையம் இல்லாமலும் வேலை செய்யும்.'),
  exportBook: s('बैकअप डाउनलोड करें', 'Backup download karein', 'Download a backup', 'காப்பு பதிவிறக்கம்'),
  exportS: s('CSV फ़ाइल, Excel में खुलती है', 'CSV file, Excel mein khulti hai', 'A CSV file you can open in Excel', 'Excel-இல் திறக்கும் CSV'),
  share: s('भेजें', 'Bhejein', 'Share', 'பகிர்'),
  shareWA: s('WhatsApp पर भेजें', 'WhatsApp par bhejein', 'Share on WhatsApp', 'WhatsApp-இல் பகிர்'),
  reorder: s('मंगाएँ', 'Mangayein', 'Reorder', 'மீண்டும் ஆர்டர்'),
  reorderMsg: s('नमस्ते जी, कृपया {item} {qty} भेज दीजिए। धन्यवाद, {shop}', 'Namaste ji, kripya {item} {qty} bhej dijiye. Dhanyavaad, {shop}', 'Hello, please send {qty} of {item}. Thank you, {shop}', 'வணக்கம், {item} {qty} அனுப்பவும். நன்றி, {shop}'),
  closeDay: s('आज का हिसाब बंद करें', 'Aaj ka hisaab band karein', 'Close the day', 'இன்றைய கணக்கை முடி'),
  closeDayS: s('गल्ले का कैश गिनिए। मुंशी बही से मिलाएगा।', 'Galle ka cash giniye. Munshi bahi se milayega.', 'Count the cash drawer. Munshi checks it against the book.', 'பணப்பெட்டியை எண்ணுங்கள்.'),
  openingCash: s('सुबह का कैश', 'Subah ka cash', 'Opening cash', 'தொடக்கப் பணம்'),
  cashOut: s('कैश गया', 'Cash gaya', 'Cash out', 'பணம் வெளியே'),
  bookSays: s('बही के हिसाब से', 'Bahi ke hisaab se', 'The book says', 'கணக்குப்படி'),
  drawerCash: s('गल्ले में कैश', 'Galle mein cash', 'Cash in the drawer', 'பெட்டியில் பணம்'),
  checkCash: s('मिलाएँ', 'Milayein', 'Check', 'சரிபார்'),
  matches: s('कैश बही से मिल गया', 'Cash bahi se mil gaya', 'Cash matches the book', 'பணம் சரியாக உள்ளது'),
  shortBy: s('{amt} कम', '{amt} kam', '{amt} short', '{amt} குறைவு'),
  extraBy: s('{amt} ज़्यादा', '{amt} zyada', '{amt} extra', '{amt} அதிகம்'),
  shortS: s('कोई छूटा खर्चा, उधार या छुट्टा देखिए।', 'Koi chhoota kharcha, udhaar ya chhutta dekhiye.', 'Look for a missed expense, udhaar or change given.', 'விடுபட்ட செலவைப் பாருங்கள்.'),
  extraS: s('शायद कोई बिक्री लिखी नहीं गई।', 'Shayad koi bikri likhi nahi gayi.', 'Maybe a sale was not written down.', 'ஒரு விற்பனை எழுதப்படாமல் இருக்கலாம்.'),
  counted: s('गिना', 'Gina', 'Counted', 'எண்ணியது'),
  dayClosed: s('आज का हिसाब बंद', 'Aaj ka hisaab band', 'Day closed', 'நாள் முடிந்தது'),
  done: s('हो गया', 'Ho gaya', 'Done', 'முடிந்தது'),
  editOpening: s('बदलें', 'Badlein', 'Change', 'மாற்று'),

};

export const TYPE = {
  cash_sale: s('नकद बिक्री', 'Nakad bikri', 'Cash sale', 'பண விற்பனை'),
  credit_sale: s('उधार', 'Udhaar', 'Udhaar (credit)', 'கடன்'),
  collection: s('वसूली', 'Vasooli', 'Payment received', 'வசூல்'),
  expense: s('खर्चा', 'Kharcha', 'Expense', 'செலவு'),
  stock_purchase: s('माल ख़रीद', 'Maal kharid', 'Stock bought', 'சரக்கு வாங்கியது'),
  stock_add: s('माल आया', 'Maal aaya', 'Stock arrived', 'சரக்கு வந்தது'),
  stock_set: s('माल गिनती', 'Maal ginti', 'Stock count', 'சரக்கு எண்ணிக்கை'),
  reversal: s('गलत एंट्री हटाई', 'Galat entry hataayi', 'Wrong entry removed', 'தவறான பதிவு நீக்கப்பட்டது'),
  reverse: s('एंट्री वापस लें', 'Entry wapas lein', 'Reverse entry', 'பதிவை திருப்பு'),
  null: s('किस तरह की एंट्री?', 'Kis tarah ki entry?', 'Which kind of entry?', 'எந்த வகை?'),
};

export const CATEGORY = {
  rent: s('किराया', 'Kiraya', 'Rent', 'வாடகை'), electricity: s('बिजली', 'Bijli', 'Electricity', 'மின்சாரம்'),
  salary: s('तनख्वाह', 'Tankhwah', 'Salary', 'சம்பளம்'), transport: s('भाड़ा', 'Bhada', 'Transport', 'போக்குவரத்து'),
  'chai-nashta': s('चाय-नाश्ता', 'Chai-nashta', 'Tea & snacks', 'டீ'), repair: s('मरम्मत', 'Marammat', 'Repair', 'பழுது'),
  packaging: s('थैली', 'Thaili', 'Packaging', 'பை'), 'phone-internet': s('रिचार्ज', 'Recharge', 'Phone', 'போன்'),
  stock: s('माल ख़रीद', 'Maal kharid', 'Stock', 'சரக்கு'), other: s('अन्य', 'Anya', 'Other', 'மற்றவை'),
};

/** Pick a string for the language; fill {vars}. Accepts STR entries or server text objects. */
export function tr(obj, lang, vars) {
  if (!obj) return '';
  if (typeof obj === 'string') return obj;
  let out = obj[lang] ?? (lang === 'ta' ? obj.en : undefined) ?? obj.hinglish ?? obj.en ?? '';
  if (vars) for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{${k}}`, v);
  return out;
}
