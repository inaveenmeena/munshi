// UPI payment links for udhaar reminders.
// WhatsApp does not make upi:// links tappable, so the reminder carries an https link to
// /pay.html on this app, which opens the customer's UPI app with the shop's ID and the amount.

/** A UPI ID looks like name@bank: "ramesh.store@okaxis", "9876543210@ybl". */
export const VPA_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,255}@[a-zA-Z][a-zA-Z0-9.-]{1,63}$/;

export const isVpa = (v) => VPA_RE.test(String(v || '').trim());

/** Rupees as UPI wants them: two decimals, positive, no more than ₹1 lakh per payment. */
function upiAmount(n) {
  const v = Math.round(Number(n) * 100) / 100;
  return v > 0 && v <= 100000 ? v.toFixed(2) : null;
}

function params({ vpa, name, amount, note }) {
  const q = new URLSearchParams({ pa: vpa.trim(), pn: String(name || '').slice(0, 50) });
  const am = upiAmount(amount);
  if (am) q.set('am', am);
  if (note) q.set('tn', String(note).slice(0, 50));
  return q;
}

/** upi://pay deep link (NPCI linking spec): pa = payee ID, pn = payee name, am, cu, tn = note. */
export function upiUri(p) {
  if (!isVpa(p.vpa)) return null;
  const q = params(p);
  q.set('cu', 'INR');
  // %20, not +: some UPI apps show a + as it is ("Sharma+Kirana")
  return `upi://pay?${q.toString().replace(/\+/g, '%20')}`;
}

/** https link to this app's pay page; null without a valid UPI ID. */
export function payPageUrl(origin, p) {
  if (!isVpa(p.vpa)) return null;
  return `${origin}/pay.html?${params(p).toString()}`;
}
