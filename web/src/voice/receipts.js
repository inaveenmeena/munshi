import { TYPE } from '../i18n.js';
import { inr, inrR } from '../lib.js';

export function savedLine(c) {
  const p = c.p;
  const name = c.customerName || p.customer?.name;
  if (p.type === 'credit_sale' || p.type === 'collection') {
    const b = inr(Math.abs(c.afterBalance ?? 0));
    if (c.afterBalance < 0) return {
      hi: name + ' का एडवांस अब ' + b + '।', hinglish: name + ' ka advance ab ' + b + '.',
      en: name + ' now has ' + b + ' in advance.', ta: name + ' முன்பணம் ' + b + '.',
    };
    return { hi: `हो गया। ${name} का बाकी अब ${b}।`, hinglish: `Ho gaya. ${name} ka baaki ab ${b}.`, en: `Done. ${name} now owes ${b}.` };
  }
  if (p.type === 'reverse') return { hi: 'एंट्री वापस ले ली। रिकॉर्ड में दर्ज है।', hinglish: 'Entry wapas le li. Record mein darj hai.', en: 'Entry reversed. The record is kept.' };
  if (p.type === 'stock_set' || p.type === 'stock_add') {
    const nm = p.product.name.split(' (')[0];
    return { hi: `हो गया। ${nm} अब ${c.stockAfter} ${p.unit || p.product.unit}।`, hinglish: `Ho gaya. ${nm} ab ${c.stockAfter} ${p.unit || p.product.unit}.`, en: `Done. ${nm} is now ${c.stockAfter} ${p.unit || p.product.unit}.` };
  }
  // a sale paid by UPI is not "nakad": say how it was paid
  const what = p.type === 'cash_sale' && p.payment_mode === 'upi' ? { hi: 'UPI बिक्री', hinglish: 'UPI bikri', en: 'UPI sale', ta: 'UPI விற்பனை' } : TYPE[p.type] || {};
  return { hi: `लिख लिया: ${what.hi || ''} ${inrR(p.amount)}।`, hinglish: `Likh liya: ${what.hinglish || ''} ${inrR(p.amount)}.`, en: `Saved: ${(what.en || '').toLowerCase()} of ${inrR(p.amount)}.`, ta: `பதிவு: ${what.ta || ''} ${inrR(p.amount)}.` };
}
