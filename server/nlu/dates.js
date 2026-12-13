import { findNumbers } from './numbers.js';
import { addDays } from '../time.js';

const FUTURE_KAL = /\b(kal|parso)\b(\s+\w+){0,3}?\s+(dega|degi|denge|dengi|dunga|dungi|ayega|ayegi|ayenge|karega|karegi|karenge|lega|legi|lenge|chukaega|dena)\b/g;

export function findDate(text, today) {
  text = text.replace(FUTURE_KAL, ' ');
  if (/\bparso\b/.test(text)) return { date: addDays(today, -2), explicit: true };
  // "kal" in a past-tense statement means yesterday. We never record future dates.
  if (/\b(kal|yesterday)\b/.test(text) && !/\b(aj|today)\b/.test(text)) return { date: addDays(today, -1), explicit: true };
  return { date: today, explicit: /\b(aj|today)\b/.test(text) };
}

const WEEKDAYS = [
  /\b(ravivar|itvar|etvar|sunday)\b/, /\b(somvar|monday)\b/, /\b(mangalvar|mangal|tuesday)\b/, /\b(budhvar|budh|wednesday)\b/,
  /\b(guruvar|brihaspativar|thursday)\b/, /\b(shukravar|sukravar|friday)\b/, /\b(shanivar|sanivar|saturday)\b/,
];

const WILL_PAY = /\b(dega|degi|denge|dengi|dunga|dungi|chukaega|chukayega|chukaegi|chukaenge|lauta\w*|jama kar\w*|ayega|ayegi|dena|pay)\b/;

/**
 * When udhaar will be paid back, from "kal dega", "agle hafte", "10 din mein", "15 tarikh ko",
 * "somvar ko", "mahine ke end tak". Returns IST YYYY-MM-DD or null. Never before tomorrow.
 */
export function findDueDate(tokens, today) {
  const text = tokens.join(' ');
  if (!WILL_PAY.test(text) && !/\b(tak|tk|by|till|until|ko)\b/.test(text)) return null;
  const [y, m, d] = today.split('-').map(Number);
  if (/\bkal\b/.test(text) && WILL_PAY.test(text)) return addDays(today, 1);
  if (/\bparso\b/.test(text) && WILL_PAY.test(text)) return addDays(today, 2);
  if (/\b(agle|next) (hafte|hafta|week|saptah)\b/.test(text)) return addDays(today, 7);
  if (/\b(mahine|month)\b[\w\s]{0,6}\b(end|akhir|akhiri|ant)\b/.test(text)) {
    return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  }
  if (/\b(agle|next) (mahine|mahina|month)\b/.test(text)) return addDays(today, 30);
  for (const sp of findNumbers(tokens)) {
    const next = tokens[sp.end];
    const after = tokens[sp.end + 1] || '';
    if (next === 'din' && /^(me|mein|mai|bad|baad|ke|tak|andar)$/.test(after) && sp.value >= 1 && sp.value <= 365) return addDays(today, sp.value);
    if (/^(hafte|hafta|saptah)$/.test(next) && /^(me|mein|mai|bad|baad|ke|tak)$/.test(after) && sp.value >= 1 && sp.value <= 52) return addDays(today, sp.value * 7);
    if (/^(tarikh|tarik|tarkh|date)$/.test(next) && Number.isInteger(sp.value) && sp.value >= 1 && sp.value <= 31) {
      const dim = (yy, mm) => new Date(Date.UTC(yy, mm, 0)).getUTCDate();
      let yy = y, mm = sp.value > d ? m : m + 1;
      if (mm > 12) { mm = 1; yy += 1; }
      const day = Math.min(sp.value, dim(yy, mm));
      return `${yy}-${String(mm).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  const wd = WEEKDAYS.findIndex((re) => re.test(text));
  if (wd >= 0) {
    const now = new Date(`${today}T12:00:00Z`).getUTCDay();
    return addDays(today, ((wd - now + 7) % 7) || 7);
  }
  return null;
}
