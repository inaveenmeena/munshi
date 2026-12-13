const ISSUE_TEXT = {
  amount_missing: { hi: 'कितने रुपये? रकम साफ़ सुनाई नहीं दी।', hinglish: 'Kitne rupaye? Amount saaf sunai nahi diya.', en: 'How much? I did not catch the amount.' },
  amount_ambiguous: { hi: 'एक से ज़्यादा रकम सुनाई दी — कौन सी सही है?', hinglish: 'Ek se zyada amount sunai diye — kaunsa sahi hai?', en: 'I heard more than one amount — which one is right?' },
  customer_missing: { hi: 'किस ग्राहक का? नाम बताइए।', hinglish: 'Kis customer ka? Naam bataiye.', en: 'Which customer? Please say the name.' },
  customer_ambiguous: { hi: 'इस नाम के एक से ज़्यादा ग्राहक हैं — कौन से?', hinglish: 'Is naam ke ek se zyada customer hain — kaun se?', en: 'More than one customer has this name — which one?' },
  customer_new: { hi: 'यह नया ग्राहक है — खाता नया खुलेगा।', hinglish: 'Yeh naya customer hai — naya khata khulega.', en: 'New customer — a new khata will be opened.' },
  customer_fuzzy: { hi: 'नाम मिलता-जुलता लगा — एक बार देख लीजिए।', hinglish: 'Naam milta-julta laga — ek baar check kar lijiye.', en: 'Name was a close match — please check.' },
  type_assumed: { hi: 'उधार दिया या पैसे वापस आए?', hinglish: 'Udhaar diya ya paise wapas aaye?', en: 'Credit sale or repayment?', ta: 'கடனா அல்லது பணம் திரும்ப வந்ததா?' },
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

export function issue(field, code, blocking, extra = {}) {
  return { field, code, blocking, message: ISSUE_TEXT[code], ...extra };
}
