// Small shared helpers: money, dates, ids, storage, API with offline queue.

export const inr = (paise) => {
  const r = (paise || 0) / 100;
  return (r < 0 ? '−₹' : '₹') + Math.abs(r).toLocaleString('en-IN', { maximumFractionDigits: r % 1 ? 2 : 0 });
};
export const inrR = (rupees) => inr(Math.round((rupees || 0) * 100));
export const rid = () => 'req_' + (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '') : Date.now().toString(36) + Math.random().toString(36).slice(2));
export const istToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
export const addDays = (ymd, d) => { const [y, m, dd] = ymd.split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd + d)).toISOString().slice(0, 10); };
// Dates follow the chosen UI language (Hindi month names in हिंदी, Tamil in தமிழ்), Latin digits always.
const LOCALE = { hi: 'hi-IN', ta: 'ta-IN', en: 'en-IN', hinglish: 'en-IN' };
const uiLocale = () => LOCALE[store.get('lang', 'hi')] || 'en-IN';
export const shortDate = (ymd, month = 'short') => { const [y, m, d] = ymd.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(uiLocale(), { day: 'numeric', month, timeZone: 'UTC', numberingSystem: 'latn' }); };
export const timeOf = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
export const initials = (n = '') => n.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

export const store = {
  get(k, d) { try { const v = localStorage.getItem('munshi.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('munshi.' + k, JSON.stringify(v)); } catch { /* private mode */ } },
};

export class ApiError extends Error {
  constructor(message, { code, network = false, status } = {}) { super(message); this.code = code; this.network = network; this.status = status; }
}

export async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw new ApiError('No connection', { network: true });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data?.error?.message || `Error ${res.status}`, { code: data?.error?.code, status: res.status });
  return data;
}

// ---- Offline queue -------------------------------------------------------
// A confirmed entry that could not reach the server is kept on this phone and
// sent again when the connection returns. The same request_id makes the retry
// safe: the server saves it once. Queued entries are never shown as saved.

const QKEY = 'queue';
export const queued = () => store.get(QKEY, []);
export function enqueue(item) { store.set(QKEY, [...queued().filter((q) => q.body.request_id !== item.body.request_id), item]); }

/** Try every queued entry. Returns { saved: [...], failed: [...] }. */
export async function flushQueue() {
  const items = queued();
  const saved = []; const failed = []; const keep = [];
  for (const it of items) {
    try {
      const res = await api(it.path, { method: 'POST', body: it.body });
      saved.push({ ...it, res });
    } catch (e) {
      if (e.network) keep.push(it);
      else failed.push({ ...it, error: e.message });
    }
  }
  store.set(QKEY, keep);
  return { saved, failed, pending: keep.length };
}
