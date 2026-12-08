// MUNSHI HTTP server — zero-framework Node. Serves the mobile web app from
// /public and a small JSON API. All secrets stay server-side.

import './env.js';
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { openDb, seedSample } from './db.js';
import * as L from './ledger.js';
import { understand } from './understand.js';
import { answerQuery } from './answers.js';
import { transcribe, speakStream, sarvamConfigured, SpeechError } from './speech.js';
import { llmConfigured } from './brain.js';
import { istDate, addDays } from './time.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.resolve(here, '../dist'); // built by `npm run build` (vite)
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const ALLOW_RESET = process.env.MUNSHI_ALLOW_RESET !== 'false';

export const db = openDb(process.env.MUNSHI_DB_PATH || path.resolve(here, '../data/munshi.db'), {
  seed: process.env.MUNSHI_SEED_SAMPLE !== 'false',
});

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
  let p = decodeURIComponent(pathname);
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
  business_date: istDate(),
}));

route('GET', '/api/snapshot', ({ url }) => snapshot(url.searchParams.get('date') || istDate()));

route('POST', '/api/understand', async ({ req }) => {
  const body = await json(req);
  const text = String(body.text || '').trim();
  if (!text) throw new HttpError(400, 'empty', 'Nothing to understand');
  if (text.length > 800) throw new HttpError(400, 'too_long', 'Please say one or two entries at a time');
  return understand(db, { text, context: body.context || {} });
});

route('POST', '/api/ask', async ({ req }) => {
  const body = await json(req);
  return answerQuery(db, body.query || { intent: 'daily_summary' });
});

route('GET', '/api/transactions', ({ url }) => L.listTransactions(db, {
  limit: url.searchParams.get('limit') || 100,
  date: url.searchParams.get('date') || undefined,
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

route('GET', '/api/products', () => L.listProducts(db));
route('POST', '/api/products', async ({ req }) => [201, L.createProduct(db, await json(req))]);
route('POST', '/api/stock', async ({ req }) => L.adjustStock(db, await json(req)));

route('POST', '/api/stt', async ({ req, url }) => {
  const audio = await readBody(req, 12_000_000);
  if (audio.length < 1000) throw new HttpError(400, 'no_audio', 'No audio received — please speak again');
  const names = L.listCustomers(db).map((c) => c.name);
  return transcribe(audio, req.headers['content-type'] || 'audio/wav', url.searchParams.get('lang') || 'unknown', [...names, 'udhaar', 'baaki', 'jama', 'galla']);
});

route('POST', '/api/tts', async ({ req }) => {
  const body = await json(req);
  if (!body.text) throw new HttpError(400, 'empty', 'Nothing to speak');
  return speakStream(body.text, body.language || 'hi-IN');
});

route('POST', '/api/demo/reset', async ({ req }) => {
  if (!ALLOW_RESET) throw new HttpError(403, 'disabled', 'Reset is disabled');
  const body = await json(req);
  db.exec('DELETE FROM inventory_events; DELETE FROM transaction_items; UPDATE transactions SET reversed_by_id = NULL; DELETE FROM transactions; DELETE FROM products; DELETE FROM customers;');
  if (body.sample !== false) seedSample(db);
  return { ok: true, sample: body.sample !== false };
});

// ------------------------------------------------------------------ server

// Paid routes (Claude, Sarvam) are rate-limited per client so a public link
// cannot drain the API credit. shortcut: in-memory, per process — fine for one
// small server; use a shared store if this ever runs on several instances.
const PAID = new Set(['/api/understand', '/api/stt', '/api/tts']);
const LIMIT = Number(process.env.MUNSHI_RATE_LIMIT_PER_MIN || 30);
const hits = new Map();
function rateLimited(req, pathname) {
  if (!PAID.has(pathname) || req.method !== 'POST') return false;
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > LIMIT;
}

export const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (!url.pathname.startsWith('/api/')) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
    return serveStatic(req, res, url.pathname);
  }
  if (rateLimited(req, url.pathname)) {
    return send(res, 429, { error: { code: 'rate_limited', message: 'Bahut tez — ek minute baad phir boliye. (Too many requests, try again in a minute.)' } });
  }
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
      if (e instanceof L.LedgerError) return send(res, 400, { error: { code: e.code, message: e.message, field: e.field } });
      if (e instanceof HttpError || e instanceof SpeechError) return send(res, e.status, { error: { code: e.code, message: e.message } });
      console.error('[munshi] unexpected error', e);
      return send(res, 500, { error: { code: 'server_error', message: 'Something went wrong — nothing was saved' } });
    }
  }
  send(res, 404, { error: { code: 'not_found', message: 'No such API route' } });
});

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  server.listen(PORT, HOST, () => {
    console.log(`MUNSHI running at http://localhost:${PORT}`);
    console.log(`  Sarvam speech: ${sarvamConfigured() ? 'configured' : 'key not set (browser speech / typed input)'}`);
    console.log(`  Claude Haiku: ${llmConfigured() ? 'configured' : 'key not set (rules only)'}`);
  });
}
