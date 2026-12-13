// Small shared helpers: money, dates, ids, storage, API with offline queue.

export const inr = (paise) => {
  const r = (paise || 0) / 100;
  return (r < 0 ? '−₹' : '₹') + Math.abs(r).toLocaleString('en-IN', { maximumFractionDigits: r % 1 ? 2 : 0 });
};
export const balanceText = (t, paise) => t(paise < 0 ? 'advance' : 'owes') + ' ' + inr(Math.abs(paise));
export const inrR = (rupees) => inr(Math.round((rupees || 0) * 100));
export const rid = () => 'req_' + (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '') : Date.now().toString(36) + Math.random().toString(36).slice(2));
export const istToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
export const addDays = (ymd, d) => { const [y, m, dd] = ymd.split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd + d)).toISOString().slice(0, 10); };
// Dates follow the chosen UI language (Hindi month names in हिंदी, Tamil in தமிழ்), Latin digits always.
const LOCALE = { hi: 'hi-IN', ta: 'ta-IN', en: 'en-IN', hinglish: 'en-IN' };
const uiLocale = () => LOCALE[store.get('lang', 'en')] || 'en-IN';
export const shortDate = (ymd, month = 'short') => { const [y, m, d] = ymd.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(uiLocale(), { day: 'numeric', month, timeZone: 'UTC', numberingSystem: 'latn' }); };
export const timeOf = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
export const initials = (n = '') => n.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

/** What this phone is called in the book ("Counter phone"); set in Settings, else guessed from the device. */
export const deviceName = () => {
  const own = store.get('device', '');
  if (own) return own;
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  return /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android phone' : 'Computer';
};
export const billNo = (n) => (n == null ? '' : '#' + String(n).padStart(4, '0'));
/** "2 kg Cheeni, 1 packet Chai Patti" */
export const itemsLine = (items = [], max = 2) => {
  const nm = (i) => (i.name || i.product_name || '').split(' (')[0];
  const one = (i) => [i.quantity != null ? `${+Number(i.quantity).toFixed(2)} ${i.unit || ''}`.trim() : '', nm(i)].filter(Boolean).join(' ');
  const head = items.slice(0, max).map(one).join(', ');
  return items.length > max ? `${head} +${items.length - max}` : head;
};

export const store = {
  get(k, d) { try { const v = localStorage.getItem('munshi.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('munshi.' + k, JSON.stringify(v)); return true; } catch { return false; } },
};

export class ApiError extends Error {
  constructor(message, { code, network = false, status } = {}) { super(message); this.code = code; this.network = network; this.status = status; }
}

/** Settings → Live demo: while `id` is set every request goes to the server's private sample shop,
 *  and `say` is what the scripted microphone "hears" next. */
export const tour = { id: null, say: null };

export async function api(path, { method = 'GET', body, confirmAdvance } = {}) {
  let res;
  const headers = { ...(body ? { 'content-type': 'application/json' } : {}), ...(tour.id ? { 'x-munshi-tour': tour.id } : {}) };
  try {
    res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw new ApiError('No connection', { network: true });
  }
  const data = await res.json().catch(() => ({}));
  const advance = data?.error?.advance;
  if (res.status === 409 && advance && confirmAdvance && await confirmAdvance(advance)) {
    return api(path, { method, body: { ...body, confirmedAdvance: advance.key } });
  }
  if (!res.ok) throw new ApiError(data?.error?.message || `Error ${res.status}`, { code: data?.error?.code, status: res.status });
  return data;
}

// ---- Offline queue -------------------------------------------------------
// A confirmed entry that could not reach the server is kept on this phone and
// sent again when the connection returns. The same request_id makes the retry
// safe: the server saves it once. Queued entries are never shown as saved.

const QKEY = 'queue';
export const queued = () => store.get(QKEY, []);
export function enqueue(item) {
  if (tour.id) return false; // a demo entry must never wait to reach the real book
  try {
    const items = JSON.parse(localStorage.getItem('munshi.' + QKEY) ?? '[]');
    return store.set(QKEY, [...items.filter(q => q.body.request_id !== item.body.request_id), item]);
  } catch { return false; }
}

// Transient failures retry automatically. Keep refusals for an explicit retry.
export async function flushQueue({ retry = false, confirmAdvance } = {}) {
  const saved = [], failed = [];
  if (tour.id) return { saved, failed, pending: queued().length }; // queued entries belong to the real book
  for (const it of queued()) {
    if (it.rejected && !retry) continue;
    try {
      const res = await api(it.path, { method: 'POST', body: it.body, confirmAdvance: retry ? confirmAdvance : undefined });
      saved.push({ ...it, res });
    } catch (e) {
      if (e.network || e.status >= 500 || [408, 429].includes(e.status)) break;
      failed.push({ ...it, error: e.message });
    }
  }
  const done = new Set(saved.map(it => it.body.request_id));
  const refused = new Set(failed.map(it => it.body.request_id));
  // Re-read after await so new entries survive.
  const left = queued().filter(q => !done.has(q.body.request_id))
    .map(q => refused.has(q.body.request_id) ? { ...q, rejected: true } : q);
  if (done.size || refused.size) store.set(QKEY, left);
  return { saved, failed, pending: queued().length };
}

/** Short vibration on Android (ignored elsewhere): confirms actions in a noisy shop. */
export const buzz = (pattern) => { try { navigator.vibrate?.(pattern); } catch { /* not supported */ } };

/** What the edit form needs to open on a saved entry without changing anything by itself. */
export const editPayload = (x) => ({ type: x.type, amount: x.amount_paise / 100, mode: x.payment_mode, supplier: x.supplier || '', customerId: x.customer_id || '', category: x.category, date: x.business_date, corrects: x.id });
