import { istToday, addDays } from '../lib.js';

/** The saved cash count that closed a day, or null. */
export const closeOf = (app, d) => (app.data.snapshot?.closes || []).find((c) => c.business_date === d) || null;

/** Close the day: how many days in a row were closed. */
export function streak(app) {
  const days = new Set((app.data.snapshot?.closes || []).map((c) => c.business_date));
  let d = days.has(istToday()) ? istToday() : addDays(istToday(), -1); let n = 0;
  while (days.has(d)) { n += 1; d = addDays(d, -1); }
  return n;
}
