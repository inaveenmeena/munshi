// Turns a parsed question into an answer computed from the ledger.
// Every number in every answer comes from a SQL query in ledger.js.

import * as L from './ledger.js';
import { istDate, addDays, dateLabel } from './time.js';
import { CATEGORY_LABEL } from './nlu/patterns.js';

export function inr(paise) {
  const r = paise / 100;
  const s = Math.abs(r).toLocaleString('en-IN', { maximumFractionDigits: r % 1 ? 2 : 0 });
  return (r < 0 ? '-₹' : '₹') + s;
}

const PERIOD = {
  today: { hi: 'आज', hinglish: 'Aaj', en: 'Today' },
  yesterday: { hi: 'कल', hinglish: 'Kal', en: 'Yesterday' },
  week: { hi: 'पिछले 7 दिन में', hinglish: 'Pichhle 7 din mein', en: 'In the last 7 days' },
  month: { hi: 'पिछले 30 दिन में', hinglish: 'Pichhle 30 din mein', en: 'In the last 30 days' },
  this_month: { hi: 'इस महीने', hinglish: 'Is mahine', en: 'This month' },
  day: { hi: 'उस दिन', hinglish: 'Us din', en: 'That day' },
};

const t = (hi, hinglish, en) => ({ hi, hinglish, en });

// Questions MUNSHI can always answer without AI — shown as tappable chips.
const SUGGEST = [
  'Aaj ki kul bikri kitni hui?',
  'Sabse zyada udhaar kiska hai?',
  'Kin customers se paise lene hain?',
  'Kaun sa samaan khatam hone wala hai?',
  'Aaj ka hisaab batao',
];

export function answerQuery(db, q, today = istDate()) {
  const p = q.period || { key: 'today', from: today, to: today };
  const P = PERIOD[p.key] || PERIOD.today;

  switch (q.intent) {
    case 'sales': {
      const s = L.summary(db, p.from, p.to);
      const modes = L.salesByMode(db, p.from, p.to);
      if (q.mode) {
        const m = modes[q.mode] || 0;
        const lab = q.mode === 'upi' ? { hi: 'UPI से', hinglish: 'UPI se', en: 'by UPI' } : { hi: 'नकद में', hinglish: 'nakad mein', en: 'in cash' };
        return {
          intent: q.intent, period: p, data: { summary: s, mode: q.mode, amount: m },
          text: t(`${P.hi} ${lab.hi} ${inr(m)} की बिक्री हुई (कुल बिक्री ${inr(s.total_sales)})।`, `${P.hinglish} ${lab.hinglish} ${inr(m)} ki sale hui (kul sale ${inr(s.total_sales)}).`, `${P.en} sales ${lab.en}: ${inr(m)} (total sales ${inr(s.total_sales)}).`),
        };
      }
      return {
        intent: q.intent, period: p, data: { summary: s },
        text: t(
          `${P.hi} कुल बिक्री ${inr(s.total_sales)} हुई — नकद ${inr(modes.cash || 0)}, UPI ${inr(modes.upi || 0)}, उधार ${inr(s.credit_sales)}। ध्यान दें: बिक्री मुनाफ़ा नहीं है।`,
          `${P.hinglish} total sale ${inr(s.total_sales)} hui — cash ${inr(modes.cash || 0)}, UPI ${inr(modes.upi || 0)}, udhaar ${inr(s.credit_sales)}. Dhyaan dein: sale munafa nahi hai.`,
          `${P.en} total sales: ${inr(s.total_sales)} — cash ${inr(modes.cash || 0)}, UPI ${inr(modes.upi || 0)}, credit ${inr(s.credit_sales)}. Note: sales are not profit.`,
        ),
      };
    }
    case 'customer_activity': {
      const c = L.getCustomer(db, q.customer.id);
      if (!c) return notFound(q.intent);
      const a = L.customerActivity(db, c.id, p.from, p.to);
      const credit = q.kind === 'credit';
      const v = inr(credit ? a.credit : a.collections);
      return {
        intent: q.intent, period: p, data: { customer: c, activity: a }, customer_id: c.id,
        text: credit
          ? t(`${P.hi} ${c.name} ने ${v} का उधार लिया। अभी कुल बाकी ${inr(c.balance_paise)}।`, `${P.hinglish} ${c.name} ne ${v} ka udhaar liya. Abhi kul baaki ${inr(c.balance_paise)}.`, `${P.en} ${c.name} took ${v} on credit. Now owes ${inr(c.balance_paise)} in total.`)
          : t(`${P.hi} ${c.name} ने ${v} लौटाए। अभी कुल बाकी ${inr(c.balance_paise)}।`, `${P.hinglish} ${c.name} ne ${v} lautaye. Abhi kul baaki ${inr(c.balance_paise)}.`, `${P.en} ${c.name} paid back ${v}. Now owes ${inr(c.balance_paise)} in total.`),
      };
    }
    case 'best_day': {
      const b = L.bestSalesDay(db, p.from, p.to);
      if (!b) return { intent: q.intent, period: p, data: { best: null }, text: t(`${P.hi} कोई बिक्री दर्ज नहीं हुई।`, `${P.hinglish} koi bikri darj nahi hui.`, `${P.en} no sales were recorded.`) };
      const [y, m, d] = b.business_date.split('-').map(Number);
      const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      const day = { hi: ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'][wd], hinglish: ['Ravivar', 'Somvar', 'Mangalvar', 'Budhvar', 'Guruvar', 'Shukravar', 'Shanivar'][wd], en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][wd] };
      const on = dateLabel(b.business_date, today);
      return {
        intent: q.intent, period: p, data: { best: b },
        text: t(`${P.hi} सबसे ज़्यादा बिक्री ${day.hi} (${on.hi}) को हुई: ${inr(b.total_sales)}।`, `${P.hinglish} sabse zyada bikri ${day.hinglish} (${on.hinglish}) ko hui: ${inr(b.total_sales)}.`, `${P.en} the best day was ${day.en} (${on.en}): ${inr(b.total_sales)} in sales.`),
      };
    }
    case 'not_tracked':
      return {
        intent: q.intent,
        text: t(
          'हर सामान की अलग बिक्री अभी दर्ज नहीं होती, इसलिए यह नहीं बता सकता कि सबसे ज़्यादा क्या बिका। कुल बिक्री पूछ सकते हैं।',
          'Har samaan ki alag bikri abhi darj nahi hoti, isliye yeh nahi bata sakta ki sabse zyada kya bika. Kul bikri pooch sakte hain.',
          'Item-wise sales are not recorded yet, so I cannot tell what sold most. You can ask for total sales.',
        ),
        suggestions: SUGGEST.slice(0, 3),
      };
    case 'customer_last': {
      const c = L.getCustomer(db, q.customer.id);
      if (!c) return notFound(q.intent);
      const want = q.kind === 'credit' ? 'credit_sale' : 'collection';
      const last = L.customerHistory(db, c.id).find((x) => x.type === want && !x.reversed_by_id);
      if (!last) {
        return {
          intent: q.intent, customer_id: c.id, data: { customer: c },
          text: q.kind === 'credit'
            ? t(`${c.name} ने अब तक कोई उधार नहीं लिया।`, `${c.name} ne ab tak koi udhaar nahi liya.`, `${c.name} has not taken any credit yet.`)
            : t(`${c.name} ने अब तक कोई पैसा नहीं लौटाया। अभी बाकी ${inr(c.balance_paise)}।`, `${c.name} ne ab tak koi paisa nahi lautaya. Abhi baaki ${inr(c.balance_paise)}.`, `${c.name} has not paid anything back yet. Owes ${inr(c.balance_paise)}.`),
        };
      }
      const d = dateLabel(last.business_date, today);
      return {
        intent: q.intent, customer_id: c.id, data: { customer: c, entry: last },
        text: q.kind === 'credit'
          ? t(`${c.name} ने आख़िरी उधार ${d.hi} लिया था, ${inr(last.amount_paise)}। अभी बाकी ${inr(c.balance_paise)}।`, `${c.name} ne aakhri udhaar ${d.hinglish} liya tha, ${inr(last.amount_paise)}. Abhi baaki ${inr(c.balance_paise)}.`, `${c.name} last took credit ${d.en}: ${inr(last.amount_paise)}. Owes ${inr(c.balance_paise)} now.`)
          : t(`${c.name} ने आख़िरी बार ${d.hi} ${inr(last.amount_paise)} लौटाए थे। अभी बाकी ${inr(c.balance_paise)}।`, `${c.name} ne aakhri baar ${d.hinglish} ${inr(last.amount_paise)} lautaye the. Abhi baaki ${inr(c.balance_paise)}.`, `${c.name} last paid ${inr(last.amount_paise)} ${d.en}. Owes ${inr(c.balance_paise)} now.`),
      };
    }
    case 'stock_bought': {
      const s = L.summary(db, p.from, p.to);
      return {
        intent: q.intent, period: p, data: { summary: s },
        text: t(`${P.hi} ${inr(s.stock_purchases)} का माल ख़रीदा गया।`, `${P.hinglish} ${inr(s.stock_purchases)} ka maal kharida gaya.`, `${P.en} you bought stock worth ${inr(s.stock_purchases)}.`),
      };
    }
    case 'unknown_question':
      return {
        intent: q.intent,
        text: t('यह सवाल अभी समझ नहीं आया। आप यह पूछ सकते हैं:', 'Yeh sawaal abhi samajh nahi aaya. Aap yeh pooch sakte hain:', "I didn't understand that question yet. You can ask:"),
        suggestions: SUGGEST,
      };
    case 'compare_yesterday': {
      const a = L.summary(db, today);
      const b = L.summary(db, addDays(today, -1));
      const diff = a.total_sales - b.total_sales;
      const more = diff >= 0;
      return {
        intent: q.intent, data: { today: a, yesterday: b, diff },
        text: t(
          `आज की बिक्री ${inr(a.total_sales)}, कल ${inr(b.total_sales)}। आज ${inr(Math.abs(diff))} ${more ? 'ज़्यादा' : 'कम'}।`,
          `Aaj ki sale ${inr(a.total_sales)}, kal ${inr(b.total_sales)}. Aaj ${inr(Math.abs(diff))} ${more ? 'zyada' : 'kam'}.`,
          `Today's sales ${inr(a.total_sales)} vs yesterday ${inr(b.total_sales)} — ${inr(Math.abs(diff))} ${more ? 'more' : 'less'} today.`,
        ),
      };
    }
    case 'customer_balance': {
      if (q.customer?.status === 'ambiguous') {
        const names = q.customer.candidates.map((c) => `${c.name}${c.note ? ' (' + c.note + ')' : ''}`).join(', ');
        return {
          intent: q.intent, needs: 'customer', data: { candidates: q.customer.candidates },
          text: t(`इस नाम के कई ग्राहक हैं: ${names}। कौन से?`, `Is naam ke kai customer hain: ${names}. Kaun se?`, `Several customers have this name: ${names}. Which one?`),
        };
      }
      const c = L.getCustomer(db, q.customer.id);
      if (!c) return notFound(q.intent);
      const b = c.balance_paise;
      return {
        intent: q.intent, data: { customer: c }, customer_id: c.id,
        text: b > 0
          ? t(`${c.name} के ऊपर ${inr(b)} उधार बाकी है।`, `${c.name} ke upar ${inr(b)} udhaar baaki hai.`, `${c.name} owes ${inr(b)}.`)
          : b < 0
            ? t(`${c.name} का ${inr(-b)} एडवांस जमा है।`, `${c.name} ka ${inr(-b)} advance jama hai.`, `${c.name} has ${inr(-b)} paid in advance.`)
            : t(`${c.name} का कोई उधार बाकी नहीं है।`, `${c.name} ka koi udhaar baaki nahi hai.`, `${c.name} owes nothing.`),
      };
    }
    case 'top_debtor': {
      const d = L.debtors(db);
      if (!d.length) return { intent: q.intent, data: { debtors: [] }, text: t('किसी का उधार बाकी नहीं है।', 'Kisi ka udhaar baaki nahi hai.', 'Nobody owes you money.') };
      const c = d[0];
      return {
        intent: q.intent, data: { debtors: d.slice(0, 5) }, customer_id: c.id,
        text: t(`सबसे ज़्यादा उधार ${c.name} का है — ${inr(c.balance_paise)}।`, `Sabse zyada udhaar ${c.name} ka hai — ${inr(c.balance_paise)}.`, `${c.name} owes the most — ${inr(c.balance_paise)}.`),
      };
    }
    case 'debtors_list': {
      const d = L.debtors(db);
      const total = d.reduce((s, c) => s + c.balance_paise, 0);
      const top = d.slice(0, 4).map((c) => `${c.name} ${inr(c.balance_paise)}`).join(', ');
      return {
        intent: q.intent, data: { debtors: d, total },
        text: d.length
          ? t(`${d.length} ग्राहकों से कुल ${inr(total)} लेने हैं: ${top}${d.length > 4 ? '…' : ''}`, `${d.length} customers se total ${inr(total)} lene hain: ${top}${d.length > 4 ? '…' : ''}`, `${d.length} customers owe ${inr(total)} in total: ${top}${d.length > 4 ? '…' : ''}`)
          : t('किसी से पैसे लेने बाकी नहीं हैं।', 'Kisi se paise lene baaki nahi hain.', 'No one owes you money.'),
      };
    }
    case 'total_outstanding': {
      const o = L.totalOutstanding(db);
      const n = L.debtors(db).length;
      return {
        intent: q.intent, data: { outstanding: o, count: n },
        text: t(`कुल ${inr(o)} उधार बाकी है, ${n} ग्राहकों पर।`, `Total ${inr(o)} udhaar baaki hai, ${n} customers par.`, `Total outstanding credit: ${inr(o)} across ${n} customers.`),
      };
    }
    case 'collections': {
      const s = L.summary(db, p.from, p.to);
      return {
        intent: q.intent, period: p, data: { summary: s },
        text: t(`${P.hi} ${inr(s.collections)} पुराना उधार वसूल हुआ।`, `${P.hinglish} ${inr(s.collections)} purana udhaar collect hua.`, `${P.en} you collected ${inr(s.collections)} of old credit.`),
      };
    }
    case 'cash_in': {
      const s = L.cashSummary(db, p.from, p.to);
      return {
        intent: q.intent, period: p, data: { summary: s },
        text: t(
          `${P.hi} नकद आया ${inr(s.cash_in)} (बिक्री ${inr(s.cash_sales)} + वसूली ${inr(s.collections)}), गया ${inr(s.cash_out)}।`,
          `${P.hinglish} cash aaya ${inr(s.cash_in)} (sale ${inr(s.cash_sales)} + vasooli ${inr(s.collections)}), gaya ${inr(s.cash_out)}.`,
          `${P.en} cash in ${inr(s.cash_in)} (sales ${inr(s.cash_sales)} + collections ${inr(s.collections)}), cash out ${inr(s.cash_out)}.`,
        ),
      };
    }
    case 'expenses': {
      const s = L.summary(db, p.from, p.to);
      return {
        intent: q.intent, period: p, data: { summary: s },
        text: t(
          `${P.hi} खर्चा ${inr(s.expenses)} और माल ख़रीद ${inr(s.stock_purchases)}।`,
          `${P.hinglish} kharcha ${inr(s.expenses)} aur maal kharid ${inr(s.stock_purchases)}.`,
          `${P.en} expenses ${inr(s.expenses)} and stock purchases ${inr(s.stock_purchases)}.`,
        ),
      };
    }
    case 'top_expense': {
      const rows = L.expensesByCategory(db, p.from, p.to);
      if (!rows.length) return { intent: q.intent, period: p, data: { rows }, text: t(`${P.hi} कोई खर्चा दर्ज नहीं है।`, `${P.hinglish} koi kharcha darj nahi hai.`, `${P.en} no expenses recorded.`) };
      const top = rows[0];
      const lab = CATEGORY_LABEL[top.category] || CATEGORY_LABEL.other;
      return {
        intent: q.intent, period: p, data: { rows },
        text: t(`${P.hi} सबसे ज़्यादा खर्चा ${lab.hi} पर हुआ — ${inr(top.amount_paise)}।`, `${P.hinglish} sabse zyada kharcha ${lab.hinglish} par hua — ${inr(top.amount_paise)}.`, `${P.en} the biggest spend was ${lab.en} — ${inr(top.amount_paise)}.`),
      };
    }
    case 'low_stock': {
      const low = L.lowStock(db);
      const list = low.slice(0, 5).map((x) => `${x.name.split(' (')[0]} ${fmtQty(x.quantity)} ${x.unit}`).join(', ');
      return {
        intent: q.intent, data: { low },
        text: low.length
          ? t(`ये सामान कम है: ${list}।`, `Yeh samaan kam hai: ${list}.`, `Running low: ${list}.`)
          : t('अभी कोई सामान कम नहीं है।', 'Abhi koi samaan kam nahi hai.', 'Nothing is running low.'),
      };
    }
    case 'product_stock': {
      const prod = L.listProducts(db).find((x) => x.id === q.product.id);
      if (!prod) return notFound(q.intent);
      const nm = prod.name.split(' (')[0];
      return {
        intent: q.intent, data: { product: prod },
        text: t(`${nm} ${fmtQty(prod.quantity)} ${prod.unit} बचा है${prod.is_low ? ' — कम है, मंगवा लीजिए' : ''}।`, `${nm} ${fmtQty(prod.quantity)} ${prod.unit} bacha hai${prod.is_low ? ' — kam hai, mangwa lijiye' : ''}.`, `${nm}: ${fmtQty(prod.quantity)} ${prod.unit} left${prod.is_low ? ' — running low' : ''}.`),
      };
    }
    case 'daily_summary':
    default: {
      const modes = L.salesByMode(db, p.from, p.to);
      const s = L.summary(db, p.from, p.to);
      const low = L.lowStock(db);
      return {
        intent: 'daily_summary', period: p, data: { summary: s, low },
        text: t(
          `${P.hi} का हिसाब: बिक्री ${inr(s.total_sales)} (नकद ${inr(modes.cash || 0)}, UPI ${inr(modes.upi || 0)}, उधार ${inr(s.credit_sales)}), वसूली ${inr(s.collections)}, खर्चा ${inr(s.expenses)}, माल ख़रीद ${inr(s.stock_purchases)}। कुल उधार बाकी ${inr(s.outstanding)}।${low.length ? ` ${low.length} सामान कम हैं।` : ''}`,
          `${P.hinglish} ka hisaab: sale ${inr(s.total_sales)} (cash ${inr(modes.cash || 0)}, UPI ${inr(modes.upi || 0)}, udhaar ${inr(s.credit_sales)}), vasooli ${inr(s.collections)}, kharcha ${inr(s.expenses)}, maal kharid ${inr(s.stock_purchases)}. Total udhaar baaki ${inr(s.outstanding)}.${low.length ? ` ${low.length} samaan kam hain.` : ''}`,
          `${P.en}: sales ${inr(s.total_sales)} (cash ${inr(modes.cash || 0)}, UPI ${inr(modes.upi || 0)}, credit ${inr(s.credit_sales)}), collections ${inr(s.collections)}, expenses ${inr(s.expenses)}, stock bought ${inr(s.stock_purchases)}. Outstanding credit ${inr(s.outstanding)}.${low.length ? ` ${low.length} items low.` : ''}`,
        ),
      };
    }
  }
}

function fmtQty(q) {
  return Number.isInteger(q) ? q : Math.round(q * 100) / 100;
}

function notFound(intent) {
  return { intent, text: t('यह रिकॉर्ड नहीं मिला।', 'Yeh record nahi mila.', 'Record not found.') };
}
