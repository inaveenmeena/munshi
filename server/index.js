// MUNSHI HTTP server — zero-framework Node. Serves the mobile web app from
// /public and a small JSON API. All secrets stay server-side.

import './env.js';
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { AsyncLocalStorage } from 'node:async_hooks';
import { openDb } from './db.js';
import { clearBook, fillDemo, hasDemo } from './demoData.js';
import * as L from './ledger.js';
import { understandBest } from './understand.js';
import { answerQuery } from './answers.js';
import { transcribe, speakStream, sarvamConfigured, shopKeyterms, SpeechError } from './speech.js';
import { llmConfigured } from './brain.js';
import { attachSpeechStream } from './stream.js';
import { istDate, addDays, isYmd } from './time.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.resolve(here, '../dist'); // built by `npm run build` (vite)
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const ALLOW_RESET = process.env.MUNSHI_ALLOW_RESET !== 'false';

const DB_FILE = process.env.MUNSHI_DB_PATH || path.resolve(here, '../data/munshi.db');
const freshBook = !fs.existsSync(DB_FILE);
const book = openDb(DB_FILE, { seed: false });
// A brand-new book opens on the full demo shop (six weeks, today up to now), so a fresh
// public link is ready to present. A book that already exists is never touched.
if (freshBook && process.env.MUNSHI_SEED_SAMPLE !== 'false') fillDemo(book);

// Settings → Live demo plays real entries. Its requests carry x-munshi-tour and reach a private
// sample shop kept in memory, never this book. At most four at once, each dropped after 20 idle minutes.
const scope = new AsyncLocalStorage();
export const db = new Proxy(book, {
  get(target, key) { const d = scope.getStore() || target; const v = d[key]; return typeof v === 'function' ? v.bind(d) : v; },
});
const tours = new Map();
function tourBook(id) {
  let t = tours.get(id);
  if (!t) {
    if (tours.size >= 4) { const [oldest] = [...tours].sort((a, b) => a[1].at - b[1].at)[0]; tours.get(oldest).db.close(); tours.delete(oldest); }
    const sample = openDb(':memory:', { seed: false });
    fillDemo(sample);
    t = { db: sample, at: 0 };
    tours.set(id, t);
  }
  t.at = Date.now();
  return t.db;
}
setInterval(() => { for (const [id, t] of tours) if (Date.now() - t.at > 20 * 60_000) { t.db.close(); tours.delete(id); } }, 60_000).unref();

// ------------------------------------------------------------------ helpers

class HttpError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

function send(res, status, body, headers = {}) {
  const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, {
    'content-type': typeof body === 'object' && !Buffer.isBuffer(body) ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
    'cache-control': 'no-store',
    ...headers,
  });
  res.end(data);
}

async function readBody(req, limit = 1_000_000) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new HttpError(413, 'too_large', 'Request too large');
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

async function json(req) {
  const buf = await readBody(req);
  if (!buf.length) return {};
  try { return JSON.parse(buf.toString('utf8')); } catch { throw new HttpError(400, 'bad_json', 'Invalid JSON'); }
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
};

function serveStatic(req, res, pathname) {
  let p;
  try { p = decodeURIComponent(pathname); } catch { return send(res, 400, 'Bad request'); } // e.g. /%E0%A4%A
  if (p === '/' || !path.extname(p)) p = '/index.html';
  const file = path.resolve(PUBLIC, '.' + p);
  if (file !== PUBLIC && !file.startsWith(PUBLIC + path.sep)) return send(res, 403, 'Forbidden');
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, 'Not found');
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(data);
  });
}

function snapshot(date = istDate()) {
  const weekFrom = addDays(date, -6);
  return {
    date,
    today: L.summary(db, date),
    yesterday: L.summary(db, addDays(date, -1)),
    week: L.summary(db, weekFrom, date),
    series: L.dailySeries(db, weekFrom, date),
    expense_categories: L.expensesByCategory(db, weekFrom, date),
    low_stock: L.lowStock(db),
    debtors: L.debtors(db).slice(0, 8),
    closes: L.listDayCloses(db),
  };
}

// ------------------------------------------------------------------ routes

const routes = [];
const route = (method, pattern, handler) => routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), handler });

route('GET', '/api/health', () => ({ ok: true, time: new Date().toISOString(), business_date: istDate() }));

// Wi-Fi addresses a second phone can open. Only told to a browser that is itself on this
// machine or the local network, never on a public link.
const LOCAL_HOST = /^(localhost|127\.|\[?::1\]?|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
function lanUrls(req) {
  if (!LOCAL_HOST.test(String(req.headers.host || ''))) return [];
  return Object.values(os.networkInterfaces()).flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => `http://${i.address}:${PORT}`);
}

route('GET', '/api/config', ({ req }) => ({
  lan_urls: lanUrls(req),
  speech: {
    sarvam: sarvamConfigured(),
    sarvam_message: sarvamConfigured() ? 'Sarvam speech is configured' : 'SARVAM_API_KEY not set — using browser speech or typed input',
  },
  llm: {
    configured: llmConfigured(),
    message: llmConfigured() ? 'Claude Haiku reads questions and unclear entries; rules check it' : 'ANTHROPIC_API_KEY not set — rules-based understanding only',
  },
  allow_reset: ALLOW_RESET,
  voice_lab: process.env.MUNSHI_VOICE_LAB === '1', // local test page, off by default
  demo: hasDemo(db),
  business_date: istDate(),
}));

route('GET', '/api/snapshot', ({ url }) => {
  const d = url.searchParams.get('date') || istDate();
  if (!isYmd(d)) throw new HttpError(400, 'invalid_date', 'Date should look like 2026-12-31');
  return snapshot(d);
});
route('POST', '/api/closes', async ({ req }) => [201, L.saveDayClose(db, await json(req))]);

// Other recogniser guesses for the same words (best first). At most 3, each capped.
const alts = (body) => (Array.isArray(body.alternatives) ? body.alternatives.slice(0, 3).filter((t) => typeof t === 'string').map((t) => t.slice(0, 800)) : []);

route('POST', '/api/understand', async ({ req }) => {
  const body = await json(req);
  const text = String(body.text || '').trim();
  if (!text) throw new HttpError(400, 'empty', 'Nothing to understand');
  if (text.length > 800) throw new HttpError(400, 'too_long', 'Please say one or two entries at a time');
  return understandBest(db, { text, alternatives: alts(body), context: body.context || {} });
});

// Live preview while the shopkeeper is still speaking: rules only (no AI call, no cost), so
// the bill on screen grows word by word. The final words still go through /api/understand.
route('POST', '/api/understand/preview', async ({ req }) => {
  const body = await json(req);
  const text = String(body.text || '').trim().slice(0, 800);
  if (!text) return { kind: 'empty' };
  return understandBest(db, { text, alternatives: alts(body), context: body.context || {}, useLlm: false });
});

route('POST', '/api/ask', async ({ req }) => {
  const body = await json(req);
  return answerQuery(db, body.query || { intent: 'daily_summary' });
});

route('GET', '/api/transactions', ({ url }) => L.listTransactions(db, {
  limit: url.searchParams.get('limit') || 100,
  date: url.searchParams.get('date') || undefined,
  from: url.searchParams.get('from') || undefined,
  to: url.searchParams.get('to') || undefined,
  customer_id: url.searchParams.get('customer_id') || undefined,
}));

route('POST', '/api/transactions', async ({ req }) => {
  const r = L.createTransaction(db, await json(req));
  return [r.duplicate ? 200 : 201, r];
});

route('POST', '/api/transactions/:id/reverse', async ({ req, params }) => {
  const body = await json(req);
  return L.reverseTransaction(db, params.id, body);
});

route('POST', '/api/transactions/:id/correct', async ({ req, params }) => {
  const body = await json(req);
  return L.correctTransaction(db, params.id, body.changes || {}, body);
});

route('GET', '/api/customers', () => L.listCustomers(db));
route('POST', '/api/customers', async ({ req }) => [201, L.createCustomer(db, await json(req))]);
route('GET', '/api/customers/:id', ({ params }) => {
  const c = L.getCustomer(db, params.id);
  if (!c) throw new HttpError(404, 'not_found', 'Customer not found');
  return { ...c, history: L.customerHistory(db, params.id) };
});

route('POST', '/api/customers/:id/phone', async ({ req, params }) => L.setCustomerPhone(db, params.id, (await json(req)).phone));
route('GET', '/api/suppliers', () => L.listSuppliers(db));
route('POST', '/api/suppliers', async ({ req }) => [201, L.saveSupplier(db, await json(req))]);
route('GET', '/api/suppliers/:id', ({ params }) => {
  try { return L.getSupplier(db, params.id); } catch (e) {
    if (e.code === 'unknown_supplier') throw new HttpError(404, 'not_found', 'Supplier not found');
    throw e;
  }
});
route('POST', '/api/suppliers/:id/edit', async ({ req, params }) => L.updateSupplier(db, params.id, await json(req)));
route('POST', '/api/customers/:id/remove', ({ params }) => L.removeCustomer(db, params.id));
route('POST', '/api/customers/:id/edit', async ({ req, params }) => L.updateCustomer(db, params.id, await json(req)));
route('POST', '/api/suppliers/:id/remove', ({ params }) => L.deleteSupplier(db, params.id));
route('POST', '/api/suppliers/:id/entries', async ({ req, params }) => [201, L.addSupplierEntry(db, params.id, await json(req))]);
route('POST', '/api/suppliers/:id/entries/:eid/remove', async ({ req, params }) => L.removeSupplierEntry(db, params.id, params.eid, await json(req)));

route('GET', '/api/products', () => L.listProducts(db));
route('POST', '/api/products', async ({ req }) => [201, L.createProduct(db, await json(req))]);
route('POST', '/api/stock', async ({ req }) => L.adjustStock(db, await json(req)));

route('POST', '/api/stt', async ({ req, url }) => {
  const audio = await readBody(req, 12_000_000);
  if (audio.length < 1000) throw new HttpError(400, 'no_audio', 'No audio received — please speak again');
  return transcribe(audio, req.headers['content-type'] || 'audio/wav', url.searchParams.get('lang') || 'unknown', shopKeyterms(L.listCustomers(db), L.listProducts(db)));
});

route('POST', '/api/tts', async ({ req }) => {
  const body = await json(req);
  if (!body.text) throw new HttpError(400, 'empty', 'Nothing to speak');
  return speakStream(body.text, body.language || 'hi-IN');
});

// Settings > Demo data. On: the book is cleared and the demo shop filled in. Off: the book is cleared.
// A copy of a book holding real (non-demo) entries is saved first, so switching never loses them.
route('POST', '/api/demo', async ({ req }) => {
  if (!ALLOW_RESET) throw new HttpError(403, 'disabled', 'Demo data is switched off on this server');
  const body = await json(req);
  const file = DB_FILE;
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM transactions').get();
  if (n > 0 && !hasDemo(db)) {
    // shortcut: one copy per switch of a real book, never pruned; fine while switching is rare
    const copy = `${file.replace(/\.db$/, '')}.before-demo-${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}.db`;
    db.exec(`VACUUM INTO '${copy.replaceAll("'", "''")}'`);
  }
  clearBook(db);
  const filled = body.on ? fillDemo(db) : null;
  return { ok: true, demo: !!body.on, filled };
});

// ------------------------------------------------------------------ server

// Paid routes (Claude, Sarvam) are rate-limited per client so a public link
// cannot drain the API credit, and capped per day for the whole server.
// shortcut: in-memory, per process — fine for one small server; use a shared
// store if this ever runs on several instances.
const PAID = new Set(['/api/understand', '/api/stt', '/api/tts']);
const LIMIT = Number(process.env.MUNSHI_RATE_LIMIT_PER_MIN || 30);
const DAILY_PAID = Number(process.env.MUNSHI_DAILY_PAID_CALLS || 3000);
// How many reverse proxies sit in front of us (Render: 1). Each appends the address it
// saw to X-Forwarded-For, so the trustworthy client address is that many hops from the
// right. With 0 the header is ignored: a client could write anything into it.
const TRUSTED_PROXIES = Number(process.env.MUNSHI_TRUSTED_PROXIES || 0);
const hits = new Map();
const daily = { date: '', count: 0 };

export function clientIp(req) {
  const xff = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (TRUSTED_PROXIES > 0 && xff.length >= TRUSTED_PROXIES) return xff[xff.length - TRUSTED_PROXIES];
  return req.socket.remoteAddress || '';
}

function rateLimited(req, pathname, paid = PAID.has(pathname) && req.method === 'POST') {
  if (!paid) return null;
  const now = Date.now();
  const today = istDate();
  if (daily.date !== today) { daily.date = today; daily.count = 0; }
  if (daily.count >= DAILY_PAID) return 'daily';
  const ip = clientIp(req);
  const recent = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  if (recent.length >= LIMIT) { hits.set(ip, recent); return 'minute'; }
  recent.push(now);
  hits.set(ip, recent);
  daily.count += 1;
  // Forget clients that have been quiet for a minute, so the map stays small
  // without wiping the counters of clients that are still active.
  if (hits.size > 5000) for (const [k, v] of hits) if (now - v[v.length - 1] >= 60_000) hits.delete(k);
  return null;
}

// Writes only from our own page: a JSON body (which a plain cross-site form or
// text/plain fetch cannot send without a CORS preflight we never answer), and no
// foreign Origin. Stops another website wiping or writing to a shop's local Munshi.
function crossSiteWrite(req, pathname) {
  if (req.method !== 'POST') return false;
  const origin = req.headers.origin;
  if (origin && origin !== 'null') {
    try { if (new URL(origin).host !== req.headers.host) return true; } catch { return true; }
  } else if (origin === 'null') return true;
  if (req.headers['sec-fetch-site'] === 'cross-site') return true;
  const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (pathname === '/api/stt') return !type.startsWith('audio/');
  return type !== 'application/json';
}

export const server = http.createServer(async (req, res) => {
  try {
    await handle(req, res);
  } catch (e) {
    // Backstop: one bad request must never take the whole shop's server down.
    console.error('[munshi] request failed', e);
    if (!res.headersSent) send(res, 500, { error: { code: 'server_error', message: 'Something went wrong — nothing was saved' } });
    else res.destroy();
  }
});

// Live speech stream (server/stream.js): a WebSocket, so the same-origin and rate-limit
// rules as /api/stt are applied here at the upgrade. Browsers always send Origin on one.
attachSpeechStream(server, {
  allow(req) {
    const origin = req.headers.origin;
    try { if (!origin || new URL(origin).host !== req.headers.host) return 'Live speech only from the Munshi app itself'; } catch { return 'Live speech only from the Munshi app itself'; }
    const limited = rateLimited(req, '/api/stt/stream', true);
    if (limited === 'minute') return 'Bahut tez — ek minute baad phir boliye. (Too many requests, try again in a minute.)';
    if (limited === 'daily') return 'Aaj ki awaaz ki limit poori. Type karke likhiye. (Daily voice limit reached — please type.)';
    return null;
  },
  keyterms: () => shopKeyterms(L.listCustomers(db), L.listProducts(db)),
});

async function handle(req, res) {
  let url;
  try { url = new URL(req.url, 'http://localhost'); } catch { return send(res, 400, 'Bad request'); }
  if (!url.pathname.startsWith('/api/')) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
    return serveStatic(req, res, url.pathname);
  }
  if (crossSiteWrite(req, url.pathname)) {
    return send(res, 403, { error: { code: 'cross_site', message: 'Writes are only accepted from the Munshi app itself' } });
  }
  const limited = rateLimited(req, url.pathname);
  if (limited === 'minute') {
    return send(res, 429, { error: { code: 'rate_limited', message: 'Bahut tez — ek minute baad phir boliye. (Too many requests, try again in a minute.)' } });
  }
  if (limited === 'daily') {
    return send(res, 429, { error: { code: 'daily_limit', message: 'Aaj ki awaaz ki limit poori. Type karke likhiye. (Daily voice limit reached — please type.)' } });
  }
  const tour = req.headers['x-munshi-tour'];
  if (tour) {
    if (!/^[a-z0-9]{8,40}$/.test(tour) || ['/api/demo', '/api/stt'].includes(url.pathname)) {
      return send(res, 400, { error: { code: 'tour', message: 'Not available in the live demo' } });
    }
    return scope.run(tourBook(tour), () => dispatch(req, res, url));
  }
  return dispatch(req, res, url);
}

async function dispatch(req, res, url) {
  for (const r of routes) {
    if (r.method !== req.method) continue;
    const m = r.re.exec(url.pathname);
    if (!m) continue;
    try {
      const out = await r.handler({ req, url, params: m.groups || {} });
      if (Array.isArray(out) && typeof out[0] === 'number') return send(res, out[0], out[1]);
      if (out?.stream) {
        res.writeHead(200, { 'content-type': out.type, 'cache-control': 'no-store' });
        Readable.fromWeb(out.stream).on('error', () => res.destroy()).pipe(res);
        return;
      }
      return send(res, 200, out);
    } catch (e) {
      if (e instanceof L.LedgerError) return send(res, e.advance ? 409 : 400, { error: { code: e.code, message: e.message, field: e.field, advance: e.advance } });
      if (e instanceof HttpError || e instanceof SpeechError) return send(res, e.status, { error: { code: e.code, message: e.message } });
      console.error('[munshi] unexpected error', e);
      return send(res, 500, { error: { code: 'server_error', message: 'Something went wrong — nothing was saved' } });
    }
  }
  send(res, 404, { error: { code: 'not_found', message: 'No such API route' } });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  server.listen(PORT, HOST, () => {
    console.log(`MUNSHI running at http://localhost:${PORT}`);
    console.log(`  Sarvam speech: ${sarvamConfigured() ? 'configured' : 'key not set (browser speech / typed input)'}`);
    console.log(`  Claude Haiku: ${llmConfigured() ? 'configured' : 'key not set (rules only)'}`);
  });
}
