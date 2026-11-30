// All business dates are Indian Standard Time calendar days, independent of the
// server's own timezone. A "business date" is the YYYY-MM-DD the shop lived it.

const TZ = 'Asia/Kolkata';

const fmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** YYYY-MM-DD in IST for a Date (default: now). */
export function istDate(d = new Date()) {
  return fmt.format(d);
}

/** Add whole days to a YYYY-MM-DD string. */
export function addDays(ymd, days) {
  const [y, m, d] = ymd.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return t.toISOString().slice(0, 10);
}

/** Monday-based start of the week containing ymd. */
export function weekStart(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  const back = (dow + 6) % 7;
  return addDays(ymd, -back);
}

export function isYmd(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
}

/** Human label for a business date relative to today. */
export function dateLabel(ymd, today = istDate()) {
  if (ymd === today) return { en: 'Today', hi: 'आज', hinglish: 'Aaj' };
  if (ymd === addDays(today, -1)) return { en: 'Yesterday', hi: 'कल', hinglish: 'Kal' };
  const [y, m, d] = ymd.split('-').map(Number);
  const label = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  return { en: label, hi: label, hinglish: label };
}
