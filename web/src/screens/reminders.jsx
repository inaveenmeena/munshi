import { payPageUrl } from '../upi.js';
import { inr, istToday, store } from '../lib.js';
import { daysSince, TONE } from './shared.jsx';

// m: the line under the name; tone + label: the pill (no tone = quiet grey words)
// how long the udhaar has waited: since they last paid, or since it began (server: owed_since)
export const owedDays = (c) => daysSince(c.balance_paise > 0 ? c.owed_since || c.last_activity : c.last_activity);

export const redAfter = () => Math.max(15, 2 * remindAfter());

export const ageStatus = (c, L) => {
  const d = owedDays(c);
  const since = d == null ? '' : d === 0 ? L({ en: 'Since today', hi: 'आज से', hinglish: 'Aaj se' }) : d === 1 ? L({ en: 'Since yesterday', hi: 'कल से', hinglish: 'Kal se' }) : L({ en: `For ${d} days`, hi: `${d} दिन से`, hinglish: `${d} din se` });
  if (c.balance_paise < 0) return { g: 'square', m: since, tone: TONE.green, label: L({ en: 'Advance', hi: 'एडवांस', hinglish: 'Advance' }) };
  if (c.balance_paise === 0) return { g: 'square', m: d == null ? '' : d === 0 ? L({ en: 'Came today', hi: 'आज आए', hinglish: 'Aaj aaye' }) : L({ en: `Last came ${d} days ago`, hi: `${d} दिन पहले आए`, hinglish: `${d} din pehle aaye` }), tone: TONE.green, label: L({ en: 'All square', hi: 'हिसाब बराबर', hinglish: 'Hisaab barabar' }) };
  if (d == null) return { g: 'new', m: L({ en: 'Owes', hi: 'बाकी', hinglish: 'Baaki' }) };
  if (d >= redAfter()) return { g: 'red', m: since, tone: TONE.red, label: L({ en: 'Ask now', hi: 'माँगिए', hinglish: 'Maangiye' }) };
  if (d >= remindAfter()) return { g: 'amber', m: since, tone: TONE.amber, label: L({ en: 'Remind', hi: 'याद दिलाएँ', hinglish: 'Yaad dilayein' }) };
  return { g: 'new', m: since, label: L({ en: 'New', hi: 'नया', hinglish: 'Naya' }) };
};

/** The udhaar reminder: amount, shop, and a UPI link when the shop's UPI ID is saved. */
// the shop's own wording, edited in Settings; {naam} {rakam} {dukaan} fill in per customer
export const REMIND_DEFAULT = {
  hi: 'नमस्ते {naam} जी, {dukaan} में आपका {rakam} बाकी है। सुविधा हो तो चुका दीजिए। धन्यवाद।',
  hinglish: 'Namaste {naam} ji, {dukaan} mein aapka {rakam} baaki hai. Suvidha ho to chuka dijiye. Dhanyavaad.',
  en: 'Hello {naam}, your balance at {dukaan} is {rakam}. Please clear it when convenient. Thank you.',
};

export const fillReminder = (tpl, { naam, rakam, dukaan }) => tpl.replace(/\{naam\}/g, naam).replace(/\{rakam\}/g, rakam).replace(/\{dukaan\}/g, dukaan);

export function reminderText(app, c, tpl = store.get('remindMsg', '')) {
  const { L } = app;
  const bal = c.balance_paise;
  const shop = app.shop || L({ en: 'our shop', hi: 'हमारी दुकान', hinglish: 'hamari dukaan' });
  const pay = payPageUrl(location.origin, { vpa: app.upi, name: app.shop || '', amount: bal / 100, note: `${c.name} udhaar` });
  return fillReminder(tpl.trim() || L(REMIND_DEFAULT), { naam: c.name, rakam: inr(bal), dukaan: shop })
    + (pay ? `\n\n${L({ en: 'Pay by UPI', hi: 'UPI से भुगतान करें', hinglish: 'UPI se pay karein' })}: ${pay}` : '');
}

/** Straight to their WhatsApp when the number is saved; otherwise ask for it once. */
/** The same reminder through the phone's share sheet, for any app. */
export function shareReminder(app, c) {
  app.share(reminderText(app, c));
  store.set(`reminded.${c.id}`, istToday());
}

export function sendReminder(app, c) {
  const text = reminderText(app, c);
  if (!c.phone) { app.openSheet('waNumber', { customer: c, text }); return; }
  app.whatsapp(c.phone, text);
  store.set(`reminded.${c.id}`, istToday());
}

// due a reminder: owes for 8+ days and was not reminded in the last 3
// both set in Settings: days of udhaar before a reminder shows, and days before the same customer shows again
export const remindAfter = () => store.get('remindAfter', 7);

export const remindGap = () => store.get('remindGap', 3);

export const dueReminder = (c) => c.balance_paise > 0 && (owedDays(c) ?? 0) >= remindAfter() && (daysSince(store.get(`reminded.${c.id}`, '')) ?? 99) >= remindGap();
