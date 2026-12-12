// App shell + the voice loop.
// speech/typed text -> /api/understand -> slips -> saved at once when nothing is unclear
// (Undo and Edit stay one tap away); Munshi asks only when something is missing or ambiguous.
// /api/transactions uses an idempotent request_id; entries queue on this phone when offline.

import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { House, BookOpenText, Package, ChartBar, Plus, WifiSlash, ArrowsClockwise } from '@phosphor-icons/react';
import { STR, TYPE, LANGS, tr, defaultLang, defaultSpeech } from './i18n.js';
import { api, enqueue, flushQueue, queued, inr, inrR, rid, istToday, store, buzz, deviceName, billNo, editPayload } from './lib.js';
import { pickEngine, listen, say, stopSpeaking, tick } from './voice.js';
import { Home, Khata, Customer, Stock, StockEdit, Supplier, SupplierEntry, OrderList, Stats, Sales, CloseDay, DayClosed, Settings } from './Screens.jsx';
import { Talk, launchFromMic } from './Talk.jsx';
import { Sheets } from './Sheets.jsx';
import { Onboarding } from './Onboarding.jsx';
import { useToast, Bars, Logo, cx, initials } from './ui.jsx';
import { UNITS } from './lineMath.js';

const MONEY = new Set(['cash_sale', 'credit_sale', 'collection', 'expense', 'stock_purchase']);

export const isStock = (p) => p.type === 'stock_set' || p.type === 'stock_add';

export function blockers(p) {
  const b = [];
  if (p.type === 'reverse') return b;
  if (!p.type) b.push('type');
  if (MONEY.has(p.type) && (!(p.amount > 0) || (p.issues || []).some((i) => i.blocking && i.field === 'amount'))) b.push('amount'); // missing, or an unusual amount to confirm
  if ((p.type === 'credit_sale' || p.type === 'collection') && !['matched', 'new'].includes(p.customer?.status)) b.push('customer');
  if ((p.issues || []).some((i) => i.blocking && i.field === 'mode')) b.push('mode');
  if ((p.type === 'stock_set' || p.type === 'stock_add') && (p.quantity == null || !(p.quantity >= 0))) b.push('quantity');
  if ((p.type === 'stock_set' || p.type === 'stock_add') && !p.product) b.push('product');
  return b;
}
const r2 = (n) => Math.round(n * 100) / 100;
const lineName = (l) => String(l.name || l.product?.name || '').split(' (')[0];

/**
 * Price one line of a bill. When every line has a price the total is their sum; when one line
 * is left the slip asks for that line; with more left it still asks for the bill total.
 */
export function priceLine(p, n, x) {
  p.items = p.items.map((l, k) => (k === n ? { ...l, amount: x, rate: l.quantity ? r2(x / l.quantity) : null } : l));
  const open = p.items.map((l, k) => (l.amount == null && l.amount_paise == null ? k : -1)).filter((k) => k >= 0);
  if (open.length === 0) { p.amount = r2(p.items.reduce((a, l) => a + (l.amount ?? l.amount_paise / 100), 0)); dropIssues(p, 'amount'); return; }
  if (open.length === 1 && p.amount == null) {
    const l = p.items[open[0]];
    const w = `${lineName(l)}${l.quantity != null ? ` (${+Number(l.quantity).toFixed(2)}${l.unit ? ' ' + l.unit : ''})` : ''}`;
    dropIssues(p, 'amount');
    p.issues.push({ field: 'amount', code: 'item_price_missing', blocking: true, line: open[0], message: { hi: `${w} के कितने रुपये?`, hinglish: `${w} ke kitne rupaye?`, en: `How much for ${w}?` } });
  }
}

/** The answer to the slip's amount question: one line's price if it asked for a line, else the total. */
export function answerAmount(p, x) {
  const ask = (p.issues || []).find((i) => i.blocking && i.field === 'amount' && i.line != null);
  if (ask && p.items?.[ask.line]) priceLine(p, ask.line, x);
  else { p.amount = x; dropIssues(p, 'amount'); }
}

export function dropIssues(p, field) {
  p.issues = (p.issues || []).filter((i) => !(i.field === field && (i.blocking || i.code === 'customer_fuzzy' || i.code === 'collection_exceeds')));
}

// Screens reachable from the bottom bar, and the parent tab of each pushed screen.
const TABS = ['home', 'khata', 'stock', 'stats'];
const PARENT = { sales: 'home', customer: 'khata', order: 'stock', closeDay: 'home', closed: 'home', settings: 'home' };

export function App() {
  // remembered choice, else a guess from the device (stored so dates and numbers follow it too)
  const [lang, setLangState] = useState(() => { const saved = store.get('lang', null); if (saved && store.get('langChosen', false)) return saved; const d = defaultLang(); store.set('lang', d); return d; });
  const [muted, setMuted] = useState(() => store.get('muted', false));
  const [bigText, setBigText] = useState(() => store.get('bigText', false));
  // Larger text for older eyes: every font size is in rem, so the root size scales all text.
  useEffect(() => { document.documentElement.style.fontSize = bigText ? '125%' : ''; }, [bigText]);
  const [shop, setShopState] = useState(() => store.get('shop', ''));
  // The shop's UPI ID, for the pay link in udhaar reminders. Kept on this phone only.
  const [upi, setUpiState] = useState(() => store.get('upi', ''));
  // Where the shopkeeper is: a bottom-bar tab, or a screen pushed on top of one.
  const [screen, setRoute] = useState({ name: 'home' });
  const go = (name, params = {}) => setRoute({ name: name === 'entries' ? 'sales' : name === 'hisaab' ? 'stats' : name, ...params });
  const setTab = (name) => go(name);
  const tab = TABS.includes(screen.name) ? screen.name : PARENT[screen.name];
  // Voice or Touch: how the shopkeeper adds entries. Touch is for a loud or busy shop.
  const [mode, setModeState] = useState(() => store.get('mode', 'voice'));
  const setMode = (m) => { setModeState(m); store.set('mode', m); };
  useEffect(() => { window.scrollTo(0, 0); }, [screen.name, screen.id]); // a new screen opens at its top
  const [onboarded, setOnboarded] = useState(() => !new URLSearchParams(location.search).has('welcome') && store.get('onboarded', false));
  const [config, setConfig] = useState(null);
  const [engine, setEngine] = useState('none');
  const [data, setData] = useState({ snapshot: null, customers: [], products: [], todayTx: [] });
  const dataRef = useRef(data); dataRef.current = data; // read by the first-load retry timer
  const [loadFailed, setLoadFailed] = useState(false); // the first load could not reach the server
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [pendingSync, setPendingSync] = useState(queued().length);
  const [mic, setMic] = useState('idle');
  const [live, setLive] = useState('');
  const [sheet, setSheet] = useState(null);
  const [, bump] = useReducer((x) => x + 1, 0);

  // conversation lives in refs: async handlers always see the latest version
  const talk = useRef({ open: false, feed: [], line: null });
  const ctx = useRef({ lastCustomerId: null, turns: [], saved: [] });
  const listener = useRef(null);
  const closeTimer = useRef(null);
  // Bumped when Talk is closed: words heard or understood after that are dropped, never saved.
  const turnGen = useRef(0);
  // Counter mode: after a save the mic opens again by itself, a tick replaces the spoken
  // readback, and the saved entries stay listed with one-tap fixes. hold: the shopkeeper
  // paused it (orb tap) or closed the screen. misses: turns with nothing heard in a row.
  const [counterOn, setCounterState] = useState(() => store.get('counter', true));
  const setCounter = (v) => { setCounterState(v); store.set('counter', v); };
  // Tap to start, tap again when done (default). Off: Munshi ends the turn on a pause.
  const [tapStop, setTapStopState] = useState(() => store.get('tapStop', true));
  const setTapStop = (v) => { setTapStopState(v); store.set('tapStop', v); };
  const counter = useRef({ log: [], hold: false, misses: 0 });
  // Only the newest refresh() may write data, so a slow older one cannot hide a new entry.
  const refreshSeq = useRef(0);

  const t = (k, vars) => tr(STR[k], lang, vars);
  const L = (obj, vars) => tr(obj, lang, vars);
  // only a language the shopkeeper picked sticks; one we guessed follows the default
  const setLang = (l) => { setLangState(l); store.set('lang', l); store.set('langChosen', true); };
  // speech language: the shopkeeper's own choice, else it follows the screen (see SPEECH)
  const [speechPick, setSpeechPick] = useState(() => store.get('speech', null));
  const speechLang = speechPick || defaultSpeech(lang);
  const setSpeechLang = (v) => { setSpeechPick(v); store.set('speech', v); };

  const toast = useToast();
  const showToast = (msg, error = false) => toast({ text: msg, error });
  /** Saved-entry toast: what happened, its bill number, and Undo / Edit one tap away. */
  const toastAdd = ({ title, description, timeout, onUndo, onEdit }) => toast({ text: title, sub: description, timeout, undo: onUndo, edit: onEdit });
  const showToastUndo = (msg, onUndo) => toastAdd({ title: msg, onUndo });

  async function refresh() {
    const seq = ++refreshSeq.current;
    try {
      // The whole day, not a page of it: Close the day and the Home split add these up.
      const [snapshot, customers, products, todayTx] = await Promise.all([
        api('/api/snapshot'), api('/api/customers'), api('/api/products'), api(`/api/transactions?date=${istToday()}&limit=5000`),
      ]);
      if (seq !== refreshSeq.current) return;
      setData({ snapshot, customers, products, todayTx });
      setOnline(true);
      setLoadFailed(false);
    } catch (e) {
      if (e.network) setOnline(false);
      setLoadFailed(true);
    }
  }

  async function sync() {
    if (!queued().length) return;
    const r = await flushQueue();
    setPendingSync(r.pending);
    for (const it of r.saved) {
      const card = findCard(it.cardId);
      if (card) { card.state = 'saved'; card.saved = it.res.transaction; card.afterBalance = it.res.customer?.balance_paise; }
    }
    for (const it of r.failed) {
      const card = findCard(it.cardId);
      if (card) { card.state = 'failed'; card.error = it.error; }
    }
    if (r.saved.length) { showToast(t('syncedToast', { n: r.saved.length })); await refresh(); }
    bump();
  }

  useEffect(() => {
    (async () => {
      try { setConfig(await api('/api/config')); } catch { setConfig({ speech: { sarvam: false }, llm: { configured: false }, allow_reset: false }); }
      await refresh();
      sync();
    })();
    const on = () => { setOnline(true); sync(); refresh(); };
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    const iv = setInterval(() => { if (queued().length) sync(); }, 20000);
    // until the first load lands, keep trying quietly so the app opens as soon as the server is back
    const first = setInterval(() => { if (!dataRef.current.snapshot) refresh(); }, 5000);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); clearInterval(iv); clearInterval(first); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (config) setEngine(pickEngine(config)); }, [config]);
  useEffect(() => { document.documentElement.lang = lang === 'ta' ? 'ta' : lang === 'en' ? 'en' : 'hi'; }, [lang]);

  // ---------------------------------------------------------------- speaking
  function speak(textObj, { force = false } = {}) {
    talk.current.line = textObj;
    bump();
    if (muted && !force) return; // a tap on "Hear it" is an explicit ask, so it speaks even when replies are muted
    const text = typeof textObj === 'string' ? textObj : (lang === 'en' || lang === 'ta' ? textObj.en : textObj.hi || textObj.hinglish);
    if (text) say(text, { lang: lang === 'en' || lang === 'ta' ? 'en-IN' : 'hi-IN', useSarvam: !!config?.speech?.sarvam });
  }

  // ---------------------------------------------------------------- conversation helpers
  const feed = () => talk.current.feed;
  function findCard(id) { return feed().find((f) => f.kind === 'card' && f.id === id); }
  const cards = () => feed().filter((f) => f.kind === 'card');
  const unresolved = () => cards().filter((c) => ['pending', 'failed', 'saving'].includes(c.state));
  const pending = () => unresolved().filter((c) => c.state !== 'saving');

  function openTalk() { talk.current.open = true; bump(); }
  /**
   * A ready-made bill on the listening screen, for trying the bill without speaking:
   * Settings > "Demo bill", or open the app with ?demo=bill. Nothing is saved until it is lodged.
   */
  function demoBill() {
    const find = (n) => data.products.find((p) => p.name.toLowerCase().startsWith(n));
    const line = (n, name, quantity, unit, rate, said) => {
      const product = find(n) || null;
      const r = rate ?? product?.price ?? null;
      return { id: lineId(), name: product?.name || name, product, quantity, unit: unit || product?.unit || null, amount: r != null ? Math.round(quantity * r * 100) / 100 : null, said };
    };
    talk.current.bill = {
      lines: [
        line('cheeni', 'Cheeni', 2, 'kg', 45),
        line('atta', 'Atta', 5, 'kg', 42),
        line('toor', 'Toor Dal', 1, 'kg', 160),
        line('maggi', 'Maggi', 4, 'packet', 14),
        line('sarson', 'Sarson Tel', 1, 'litre', 185),
        line('namak', 'Namak', 1, 'packet', null, 'ek packet namak'), // no price yet: Munshi asks for it
        line('parle', 'Parle G', 3, 'packet', 10, 'Parle-G teen'), // the newest: shows as just heard
      ],
      mode: 'cash', modeSaid: false, customer: null, texts: ['demo bill'],
    };
    openTalk();
  }
  const demoAsked = useRef(new URLSearchParams(location.search).get('demo') === 'bill');
  useEffect(() => {
    if (demoAsked.current && data.snapshot) { demoAsked.current = false; demoBill(); }
  }, [data.snapshot]); // eslint-disable-line react-hooks/exhaustive-deps
  function beginTurn() {
    clearTimeout(closeTimer.current);
    if (!talk.current.open) talk.current.stockMode = false;
    if (!unresolved().length) { talk.current.feed = []; talk.current.line = null; }
    openTalk();
  }
  function closeTalk() {
    clearTimeout(closeTimer.current);
    turnGen.current += 1;
    if (listener.current) { listener.current.abort(); listener.current = null; }
    setMic('idle');
    const p = pending();
    p.forEach((c) => { c.state = 'cancelled'; });
    const dropped = !!talk.current.bill?.lines.length;
    talk.current = { open: false, feed: [], line: null };
    counter.current = { log: [], hold: false, misses: 0 };
    bump();
    if (p.length || dropped) showToast(t('cancelled'));
  }
  function remember(textObj) {
    const s = typeof textObj === 'string' ? textObj : textObj?.hinglish || textObj?.en;
    if (s) ctx.current.turns.push({ role: 'munshi', text: s });
    ctx.current.turns = ctx.current.turns.slice(-12);
  }
  function addBot(textObj, extra = {}) { feed().push({ kind: 'bot', id: rid(), text: textObj, ...extra }); bump(); }

  async function handleUtterance(text, source, label, english) {
    beginTurn();
    if (!text || text.trim().length < 2) { addBot(STR.notUnderstood, { error: true }); speak(STR.notUnderstood); setMic('idle'); return; }
    feed().push({ kind: 'user', id: rid(), text, source, label });
    bump();
    setMic('processing');
    const p = pending().find((c) => blockers(c.p).length) || pending()[0];
    const context = {
      stock: talk.current.stockMode || undefined,
      bill: talk.current.bill?.lines.length ? true : undefined,
      // the open bill's lines, so "Maggi hatao" or "cheeni 3 kilo kar do" can change one
      billLines: talk.current.bill?.lines.length ? talk.current.bill.lines.map((l) => ({ id: l.id, name: l.name, product_id: l.product?.id })) : undefined,
      lastCustomerId: ctx.current.lastCustomerId,
      pending: p ? { issues: (p.p.issues || []).filter((i) => i.blocking).map((i) => ({ field: i.field, code: i.code, blocking: true })).concat(blockers(p.p).map((f) => ({ field: f, blocking: true }))), customer: p.p.customer, type: p.p.type, amount: p.p.amount } : null,
      recent: ctx.current.turns.slice(-6),
    };
    ctx.current.turns.push({ role: 'shopkeeper', text });
    const gen = turnGen.current;
    let r;
    try {
      const useEnglish = english && !/[ऀ-ॿ]/.test(text) && !/[a-z]/i.test(text);
      r = await api('/api/understand', { method: 'POST', body: { text: useEnglish ? english : text, context } });
      if (r.kind === 'unknown' && english && english !== text) r = await api('/api/understand', { method: 'POST', body: { text: english, context } });
    } catch (e) {
      if (gen !== turnGen.current) return;
      setMic('idle');
      clearPreview();
      const msg = e.network ? STR.offlineBanner : { hi: e.message, hinglish: e.message, en: e.message };
      addBot(msg, { error: true, retry: { text, source } });
      speak(msg);
      return;
    }
    if (gen !== turnGen.current) return; // closed while Munshi was reading it
    setMic('idle');
    // the real lines replace the ones shown while speaking, in the same render
    preview.current.lines = []; preview.current.held = false; preview.current.text = '';
    route(r, text, source);
    bump();
  }

  function route(r, text, source) {
    if (r.edits?.length) applyEdits(r.edits, text);
    if (r.kind === 'bill_edit') { if (!muted) tick(); bump(); return; }
    if (r.kind === 'command') return command(r.command);
    if (r.kind === 'fill') return fill(r.fill);
    if (r.kind === 'clarify') { addBot(r.text, { ask: true }); remember(r.text); speak(r.text); return; }
    if (r.kind === 'query') {
      const a = r.answer;
      if (a?.customer_id) ctx.current.lastCustomerId = a.customer_id;
      feed().push({ kind: 'answer', id: rid(), answer: a, engine: r.engine });
      remember(a.text);
      speak(a.text);
      return;
    }
    if (r.kind === 'proposals') {
      // On the listening screen a sale is noted on the open bill, not saved: the bill grows as
      // they speak, prices can be fixed with a tap, and "Lodge bill" writes it once.
      if (billing(source) && r.proposals.length && r.proposals.every(billLine)) {
        r.proposals.forEach((p) => addToBill(p, text));
        if (!muted) tick();
        bump();
        return;
      }
      const added = r.proposals.map((p) => {
        const c = { kind: 'card', id: rid(), p, state: 'pending', request_id: rid(), source, transcript: text, engine: r.engine };
        if (p.customer?.status === 'matched') ctx.current.lastCustomerId = p.customer.id;
        feed().push(c);
        return c;
      });
      remember(r.proposals.map((p) => `proposed ${p.type || '?'} ₹${p.amount ?? '?'} ${p.customer?.name || ''}`).join('; '));
      // Clear entries are written at once (no confirm step); unclear ones get one question.
      const unclear = added.filter((c) => blockers(c.p).length);
      added.filter((c) => !blockers(c.p).length).forEach((c) => save(c.id));
      // Stock lives on the Maal page: a stock change said anywhere is saved and shown there
      if (added.length && added.every((c) => isStock(c.p)) && !unclear.length && screen.name !== 'stock') {
        counter.current.hold = true;
        go('stock', { highlight: added[0].p.product?.id });
      }
      if (unclear.length) askFor(unclear[0].p);
      return;
    }
    addBot(STR.notUnderstood, { error: true });
    speak(STR.notUnderstood);
  }

  // ---------------------------------------------------------------- the open bill
  const billing = (source) => talk.current.open && !talk.current.stockMode && (source === 'voice' || source === 'typed');
  const PRICE_ASK = new Set(['amount_missing', 'item_price_missing', 'bill_total_missing', 'amount_unusual', 'amount_ambiguous']);
  /** A sale the bill can take: goods or an amount, nothing to ask but a price. */
  function billLine(p) {
    const explicitUdhaar = p.type === 'credit_sale' && ['matched', 'new'].includes(p.customer?.status) && !(p.issues || []).some((i) => i.code === 'type_assumed');
    if (p.type !== 'cash_sale' && !explicitUdhaar) return false;
    if ((p.issues || []).some((i) => i.blocking && !PRICE_ASK.has(i.code) && i.field !== 'mode')) return false;
    return p.amount != null || !!p.items?.length || !!p.product;
  }
  const lineId = () => rid();
  /** The bill lines one sale proposal stands for. */
  function linesOf(p) {
    const check = (p.issues || []).some((i) => i.code === 'amount_unusual' || i.code === 'amount_ambiguous');
    const amt = (p.issues || []).some((i) => i.code === 'amount_ambiguous') ? null : p.amount;
    let add;
    if (p.items?.length && amt != null && p.items.some((i) => i.amount == null)) {
      // "2 kilo cheeni aur 1 Maggi, 110": one price for the lot
      add = [{ id: lineId(), name: p.items.map((i) => `${i.quantity ?? ''} ${String(i.name || i.product?.name || '').split(' (')[0]}`.trim()).join(', '), items: p.items, amount: amt, check }];
    } else if (p.items?.length) {
      add = p.items.map((i) => ({ id: lineId(), name: i.name || i.product?.name, product: i.product || null, quantity: i.quantity ?? null, unit: i.unit || i.product?.unit || null, amount: i.amount ?? null, learned: !!i.learned, check }));
    } else if (p.product) {
      add = [{ id: lineId(), name: p.product.name, product: p.product, quantity: p.quantity ?? null, unit: p.unit || p.product.unit || null, amount: amt, learned: (p.issues || []).some((i) => i.code === 'price_learned'), check }];
    } else {
      add = [{ id: lineId(), name: tr({ hi: 'सामान', hinglish: 'Saamaan', en: 'Goods', ta: 'Goods' }, lang), amount: amt, check }];
    }
    return add;
  }
  function addToBill(p, text) {
    const b = talk.current.bill || (talk.current.bill = { lines: [], mode: null, modeSaid: false, customer: null, texts: [] });
    b.texts.push(text);
    for (const l of linesOf(p)) {
      // "atta 45" after "1 kilo atta": the price of the line already there, not a second line
      const same = l.product && l.amount != null && b.lines.find((x) => x.product?.id === l.product.id && x.amount == null && (l.quantity == null || x.quantity == null || x.quantity === l.quantity));
      // each line keeps the words it came from, so the bill can show what was heard
      if (same) { same.amount = l.amount; same.said = text; } else b.lines.push({ ...l, said: text });
    }
    const said = p.payment_mode && !(p.issues || []).some((i) => i.code === 'mode_assumed' || i.code === 'mode_unclear');
    if (p.type === 'credit_sale') { b.mode = 'udhaar'; b.modeSaid = true; b.customer = p.customer; }
    else if (said) { b.mode = p.payment_mode === 'credit' ? 'udhaar' : p.payment_mode; b.modeSaid = true; }
    else if (!b.mode) b.mode = p.payment_mode === 'upi' ? 'upi' : 'cash';
  }
  /** Spoken corrections to lines already on the bill: remove one, or set its count, rate or price. */
  function applyEdits(edits, text) {
    const r2 = (n) => Math.round(n * 100) / 100;
    editBill((b) => {
      for (const e of edits) {
        const l = b.lines.find((x) => x.id === e.id);
        if (!l) continue;
        if (e.op === 'remove') { b.lines = b.lines.filter((x) => x !== l); continue; }
        const known = data.products.find((p) => p.id === l.product?.id)?.price ?? null;
        let rate = l.quantity > 0 && l.amount != null ? l.amount / l.quantity : known;
        if (e.quantity != null) {
          // "500 gram" on a line counted in kilos: the rate moves to the new unit
          const from = UNITS[l.unit]; const to = e.unit && e.unit !== l.unit ? UNITS[e.unit] : null;
          if (rate != null && from && to && from.base === e.unit) rate = rate / from.factor;
          else if (rate != null && from && to && to.base === l.unit) rate = rate * to.factor;
          l.quantity = e.quantity; if (e.unit) l.unit = e.unit;
          delete l.items;
        }
        if (e.rate != null) l.amount = r2(e.rate * (l.quantity > 0 ? l.quantity : 1));
        else if (e.amount != null) l.amount = e.amount;
        else if (e.quantity != null && rate != null) l.amount = r2(rate * l.quantity);
        l.check = false; l.said = text; l.fixed = Date.now();
      }
    });
  }
  const billTotal = (b) => Math.round((b?.lines || []).reduce((a, l) => a + (l.amount || 0), 0) * 100) / 100;
  const billReady = (b) => !!b?.lines.length && b.lines.every((l) => l.amount > 0) && (b.mode !== 'udhaar' || ['matched', 'new'].includes(b.customer?.status));
  /** Change the open bill; `create` starts one when there is none (an item added by hand). */
  function editBill(fn, create = false) {
    if (!talk.current.bill && create) talk.current.bill = { lines: [], mode: 'cash', modeSaid: false, customer: null, texts: [] };
    const b = talk.current.bill; if (!b) return; fn(b); if (!b.lines.length) talk.current.bill = null; bump();
  }
  /** Write the whole bill as one sale with one way of paying. */
  function lodgeBill() {
    const b = talk.current.bill;
    if (!billReady(b)) return;
    if (listener.current) { listener.current.abort(); listener.current = null; setMic('idle'); }
    counter.current.hold = false;
    const items = b.lines.flatMap((l) => (l.items ? l.items.map((i) => ({ ...i, amount: null, rate: null })) : [{ product: l.product, name: l.name, quantity: l.quantity, unit: l.unit, amount: l.amount, rate: l.quantity ? Math.round((l.amount / l.quantity) * 100) / 100 : null }]));
    const udhaar = b.mode === 'udhaar';
    const p = {
      type: udhaar ? 'credit_sale' : 'cash_sale', payment_mode: udhaar ? 'credit' : b.mode, amount: billTotal(b), items,
      customer: udhaar ? b.customer : { status: 'none' }, business_date: undefined, issues: b.lines.some((l) => l.check || l.learned) ? [{ code: 'checked_on_bill', field: 'amount', blocking: false }] : [],
    };
    const c = { kind: 'card', id: rid(), p, state: 'pending', request_id: rid(), source: 'voice', transcript: b.texts.join(' · '), engine: 'bill' };
    talk.current.bill = null;
    feed().push(c);
    save(c.id);
  }

  /** Munshi asks only when unsure: speak the one missing or ambiguous detail. */
  function askFor(p) {
    const blk = blockers(p);
    const iss = (p.issues || []).find((i) => i.blocking && blk.includes(i.field));
    speak(iss ? iss.message : { hi: 'कुछ जानकारी बाकी है।', hinglish: 'Kuch jaankari baaki hai.', en: 'Some details are missing.' });
  }
  /** Called after the shopkeeper answers Munshi's question on a slip: save as soon as nothing is missing. */
  function resolved(card) {
    if (card.state === 'pending' && !blockers(card.p).length) save(card.id);
    else if (card.state === 'pending') askFor(card.p);
  }

  function command(cmd) {
    if (cmd === 'confirm' && talk.current.bill?.lines.length) { if (billReady(talk.current.bill)) lodgeBill(); else speak({ hi: 'पहले सबका दाम डालिए।', hinglish: 'Pehle sabka daam daaliye.', en: 'Add every price first.' }); return; }
    if (cmd === 'cancel' && talk.current.bill?.lines.length) { talk.current.bill = null; addBot(STR.cancelledAll); speak(STR.cancelledAll); return; }
    if (cmd === 'confirm') {
      const ready = pending().filter((c) => !blockers(c.p).length);
      if (!ready.length) { addBot(STR.nothingPending); return; }
      ready.forEach((c) => save(c.id));
      return;
    }
    if (cmd === 'cancel') {
      const pc = pending();
      if (!pc.length) { addBot(STR.nothingPending); return; }
      pc.forEach((c) => { c.state = 'cancelled'; });
      addBot(STR.cancelledAll);
      speak(STR.cancelledAll);
      return;
    }
    if (cmd === 'undo_last') {
      const last = [...ctx.current.saved].reverse().find((x) => !x.reversed);
      if (!last) { addBot({ hi: 'इस बार कोई सेव की गई एंट्री नहीं है। "सारी एंट्री" में जाकर वापस लें।', hinglish: 'Is baar koi saved entry nahi hai. "Saari entries" mein jaakar wapas lein.', en: 'Nothing saved in this session. Use All entries to reverse older ones.' }); return; }
      queueReverse(last);
    }
  }

  function queueReverse(target) {
    beginTurn();
    const c = { kind: 'card', id: rid(), p: { type: 'reverse', target, amount: target.amount, issues: [] }, state: 'pending', request_id: rid(), source: 'manual' };
    feed().push(c);
    save(c.id); // no confirm: the original stays in the record and can be entered again
  }

  function fill(f) {
    const card = pending().find((c) => blockers(c.p).length) || pending()[0];
    if (!card) { addBot(STR.notUnderstood, { error: true }); return; }
    const p = card.p;
    if (f.amount != null) answerAmount(p, f.amount);
    if (f.customer) {
      p.customer = f.customer.new_name ? { status: 'new', name: f.customer.new_name } : { status: 'matched', id: f.customer.id, name: f.customer.name };
      dropIssues(p, 'customer');
      const c = f.customer.id && data.customers.find((x) => x.id === f.customer.id);
      if (c) { p.customer.balance_paise = c.balance_paise; p.customer.note = c.note; ctx.current.lastCustomerId = c.id; }
    }
    if (f.type) { p.type = f.type; p.payment_mode = f.type === 'credit_sale' ? 'credit' : 'cash'; dropIssues(p, 'mode'); }
    bump();
    resolved(card);
  }

  async function save(id) {
    const c = findCard(id);
    if (!c || c.state === 'saving' || c.state === 'saved' || c.state === 'queued' || blockers(c.p).length) return;
    c.state = 'saving'; c.error = null; bump();
    const p = c.p;
    let path; let body;
    if (p.type === 'reverse') {
      path = `/api/transactions/${p.target.id}/reverse`; body = { request_id: c.request_id, reason: 'Voice undo' };
    } else if (p.type === 'stock_set' || p.type === 'stock_add') {
      path = '/api/stock'; body = { request_id: c.request_id, product_id: p.product.id, kind: p.type === 'stock_set' ? 'set' : 'add', quantity: p.quantity };
    } else {
      path = '/api/transactions';
      body = {
        request_id: c.request_id, type: p.type, amount: p.amount, business_date: p.business_date, category: p.category, payment_mode: p.payment_mode,
        product_id: p.product?.id, quantity: p.quantity, unit: p.unit, rate: p.rate ?? undefined, transcript: c.transcript, source: c.source, note: p.note,
        items: p.items?.length ? p.items.map((i) => ({ product_id: i.product?.id || null, name: i.name, quantity: i.quantity, unit: i.unit, rate: i.rate, amount: i.amount })) : undefined,
        due_date: p.due_date, supplier: p.supplier, device: deviceName(), language: lang,
        // "check" marks entries Munshi had to work out or guess at, so they can be looked at again
        confidence: (p.issues || []).some((i) => !['customer_new', 'split_partial'].includes(i.code)) ? 'check' : 'sure',
      };
      if (p.customer?.status === 'matched') body.customer_id = p.customer.id;
      if (p.customer?.status === 'new') body.new_customer_name = p.customer.name;
    }
    try {
      const res = await api(path, { method: 'POST', body });
      c.state = 'saved';
      if (p.type === 'reverse') { p.target.reversed = true; c.afterBalance = res.customer?.balance_paise; }
      else if (path === '/api/stock') c.stockAfter = res.product.quantity;
      else {
        c.saved = res.transaction; c.afterBalance = res.customer?.balance_paise; c.customerName = res.customer?.name; c.stockLeft = res.stock; c.stockSkipped = res.stock_skipped;
        ctx.current.saved.push(Object.assign(res.transaction, { customer_name: res.customer?.name }));
        if (res.customer) ctx.current.lastCustomerId = res.customer.id;
      }
      bump();
      buzz([20, 60, 20]);
      await refresh();
      // a stock count said by voice: say it, then close (the Maal page shows the new count)
      if (isStock(p) && talk.current.open && (c.source === 'voice' || c.source === 'typed')) { speak(savedLine(c)); closeAfterStock(); return; }
      // a lodged bill is done: back to Home, where the day's total has moved, with Undo on a toast
      if (c.engine === 'bill' && talk.current.open) { closeTalk(); go('home'); }
      speak(savedLine(c));
      // Undo stays available for 6 s even after the sheet closes (reversal, never a delete).
      if (c.saved && !talk.current.open) {
        const x = c.saved;
        toastAdd({
          title: tr(savedLine(c), lang), description: [c.stockLeft && stockLine(c.stockLeft), skipLine(c.stockSkipped), x.bill_no ? `${t('bill')} ${billNo(x.bill_no)}` : null].filter(Boolean).join(' · '),
          onUndo: () => undoSave(c),
          onEdit: () => setSheet({ kind: 'entry', payload: editPayload(x) }),
        });
      }
    } catch (e) {
      if (e.network && p.type !== 'reverse') {
        enqueue({ path, body, cardId: c.id });
        c.state = 'queued';
        setPendingSync(queued().length);
        setOnline(false);
        bump();
        speak(STR.queuedNote);
        return;
      }
      c.state = 'failed'; c.error = e.message; bump();
      buzz(250);
      speak({ hi: 'सेव नहीं हुआ। ' + e.message, hinglish: 'Save nahi hua. ' + e.message, en: 'Not saved. ' + e.message });
    }
  }

  function closeAfterStock() {
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => { if (!unresolved().length) closeTalk(); }, 1400);
  }

  /** One-tap fix on a saved line: cash <-> UPI, or udhaar -> paise aaye. A correction (the
   *  original stays in the record), never an edit in place. */
  async function switchSaved(c, changes) {
    const x = c.saved;
    if (!x || x.reversed) return;
    try {
      const res = await api(`/api/transactions/${x.id}/correct`, { method: 'POST', body: { request_id: rid(), reason: 'Counter switch', changes } });
      c.saved = res.transaction;
      c.p = { ...c.p, type: res.transaction.type, payment_mode: res.transaction.payment_mode, issues: (c.p.issues || []).filter((i) => !/_assumed$/.test(i.code)) };
      c.afterBalance = res.customer?.balance_paise ?? c.afterBalance;
      buzz(20); bump(); await refresh();
    } catch (e) { showToast(e.message); }
  }

  /** A saved line changed from its detail sheet (price, how they paid, removed): show the new one. */
  function replaceSaved(c, tx) {
    c.saved = tx;
    if (!tx.reversed) c.p = { ...c.p, type: tx.type, payment_mode: tx.payment_mode, amount: tx.amount_paise / 100, items: tx.items?.length > 1 ? tx.items : c.p.items, issues: (c.p.issues || []).filter((i) => !/_assumed$/.test(i.code)) };
    bump();
  }

  /** "Cheeni (Sugar): 10 kg left" after a sale took it out of stock. */
  function stockLine(p) {
    const nm = p.name.split(' (')[0];
    const q = +Number(p.quantity).toFixed(2);
    return tr({ hi: `${nm}: ${q} ${p.unit} बचा${p.is_low ? ' · कम है' : ''}`, hinglish: `${nm}: ${q} ${p.unit} bacha${p.is_low ? ' · kam hai' : ''}`, en: `${nm}: ${q} ${p.unit} left${p.is_low ? ' · running low' : ''}`, ta: `${nm}: ${q} ${p.unit}` }, lang);
  }

  /** Save from a form, Touch mode or a khata button. Offline, the entry waits on this phone
   *  and is sent with the same request_id later. Returns the server reply, or null if queued. */
  async function post(path, body) {
    try { return await api(path, { method: 'POST', body }); } catch (e) {
      if (!e.network) throw e;
      enqueue({ path, body });
      setPendingSync(queued().length);
      setOnline(false);
      buzz([20, 60, 20]);
      showToast(tr(STR.queuedNote, lang));
      return null;
    }
  }

  /** WhatsApp (or the phone's share sheet) with ready text. */
  async function share(text) {
    try {
      // the phone's own share sheet: WhatsApp, SMS, Telegram, anything. Without one, copy to paste anywhere.
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); showToast(L({ en: 'Copied. Paste it in any app', hi: 'कॉपी हो गया, किसी भी ऐप में पेस्ट करें', hinglish: 'Copy ho gaya, kisi bhi app mein paste karein' })); }
    } catch (e) { if (e?.name !== 'AbortError') showToast(L({ en: 'Could not share', hi: 'शेयर नहीं हो पाया', hinglish: 'Share nahi ho paya' }), true); }
  }
  /** WhatsApp straight to a saved number (91XXXXXXXXXX); with none, the phone's share sheet. */
  function whatsapp(phone, text) {
    if (!phone) return share(text);
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  }
  /** Toast for an entry saved from a form or Touch mode: Undo (a reversal) and Edit (a correction). */
  // a sale in a unit the item is not counted in ("2 packet" of a kg item) leaves stock alone: say so
  function skipLine(sk) {
    if (!sk?.length) return null;
    const names = sk.map((i) => `${i.name} (${i.unit})`).join(', ');
    return tr({ en: `Stock not changed: ${names}`, hi: `स्टॉक नहीं बदला: ${names}`, hinglish: `Stock nahi badla: ${names}` }, lang);
  }
  function announce(res) {
    const x = res.transaction;
    buzz([20, 60, 20]);
    const who = res.customer?.name ? ` · ${res.customer.name}` : '';
    toastAdd({
      title: `${t('saved')}: ${tr(TYPE[x.type], lang)} ${inr(x.amount_paise)}${who}`, description: [skipLine(res.stock_skipped), x.bill_no ? `${t('bill')} ${billNo(x.bill_no)}` : null].filter(Boolean).join(' · ') || null,
      onUndo: () => (res.original ? undoEdit(x, res.original) : undoSave({ saved: x })),
      onEdit: () => setSheet({ kind: 'entry', payload: editPayload(x) }),
    });
  }

  // Undo of an edit puts the original values back (as one more correction), so nothing is lost.
  // The amount is sent only if the edit changed it: sending it clears the bill's line prices.
  async function undoEdit(x, o) {
    const changes = { type: o.type, customer_id: o.customer_id || null, category: o.category || null, business_date: o.business_date, payment_mode: o.payment_mode || undefined, supplier: o.supplier || undefined, due_date: o.due_date || undefined };
    if (o.amount_paise !== x.amount_paise) changes.amount = o.amount_paise / 100;
    try {
      await api(`/api/transactions/${x.id}/correct`, { method: 'POST', body: { request_id: rid(), reason: 'Undo edit', changes } });
      buzz(30); showToast(t('restored')); await refresh();
    } catch (e) { showToast(e.message); }
  }

  async function undoSave(c) {
    if (!c.saved || c.saved.reversed) return;
    c.saved.reversed = true; bump();
    try {
      await api(`/api/transactions/${c.saved.id}/reverse`, { method: 'POST', body: { request_id: rid(), reason: 'Undo after save' } });
      buzz(30);
      showToast(tr({ hi: 'वापस ले लिया — रिकॉर्ड में दर्ज है', hinglish: 'Wapas le liya — record mein darj hai', en: 'Undone — kept in the record', ta: 'திரும்பப் பெறப்பட்டது' }, lang));
      await refresh();
    } catch (e) { c.saved.reversed = false; bump(); showToast(e.message); }
  }

  function savedLine(c) {
    const p = c.p;
    const name = c.customerName || p.customer?.name;
    if (p.type === 'credit_sale' || p.type === 'collection') {
      const b = inr(c.afterBalance ?? 0);
      return { hi: `हो गया। ${name} का बाकी अब ${b}।`, hinglish: `Ho gaya. ${name} ka baaki ab ${b}.`, en: `Done. ${name} now owes ${b}.` };
    }
    if (p.type === 'reverse') return { hi: 'एंट्री वापस ले ली। रिकॉर्ड में दर्ज है।', hinglish: 'Entry wapas le li. Record mein darj hai.', en: 'Entry reversed. The record is kept.' };
    if (p.type === 'stock_set' || p.type === 'stock_add') {
      const nm = p.product.name.split(' (')[0];
      return { hi: `हो गया। ${nm} अब ${c.stockAfter} ${p.unit || p.product.unit}।`, hinglish: `Ho gaya. ${nm} ab ${c.stockAfter} ${p.unit || p.product.unit}.`, en: `Done. ${nm} is now ${c.stockAfter} ${p.unit || p.product.unit}.` };
    }
    // a sale paid by UPI is not "nakad": say how it was paid
    const what = p.type === 'cash_sale' && p.payment_mode === 'upi' ? { hi: 'UPI बिक्री', hinglish: 'UPI bikri', en: 'UPI sale', ta: 'UPI விற்பனை' } : TYPE[p.type] || {};
    return { hi: `लिख लिया: ${what.hi || ''} ${inrR(p.amount)}।`, hinglish: `Likh liya: ${what.hinglish || ''} ${inrR(p.amount)}.`, en: `Saved: ${(what.en || '').toLowerCase()} of ${inrR(p.amount)}.`, ta: `பதிவு: ${what.ta || ''} ${inrR(p.amount)}.` };
  }

  // ---------------------------------------------------------------- mic
  function onMic() {
    if (mic === 'listening') { listener.current?.stop(); return; }
    if (mic === 'processing') return;
    counter.current.hold = false;
    counter.current.misses = 0;
    startListening();
  }
  /** The Maal page's mics: 'add' ("20 kilo cheeni aaya") or 'count' ("Maggi 20", "cheeni khatam"). */
  function onStockMic(kind = 'count') {
    if (!talk.current.open) { talk.current.feed = []; openTalk(); }
    talk.current.stockMode = kind === 'add' ? 'add' : 'count';
    onMic();
  }
  /** Orb tap in counter mode: pause listening without closing; tap again to go on.
   *  With tap-to-stop, the tap while listening means "done": write it, then listen for the next. */
  function pauseCounter() {
    if (mic === 'listening' && tapStop) { listener.current?.stop(); return; }
    if (mic === 'listening') { counter.current.hold = true; listener.current?.abort(); listener.current = null; setMic('idle'); bump(); return; }
    onMic();
  }
  // ---------------------------------------------------------------- live bill while speaking
  // The words heard so far are read by the rules (free, ~ms) and shown as lines on the bill
  // as they are spoken. Nothing is kept from this: the final words make the real lines.
  const preview = useRef({ seq: 0, timer: null, lines: [], text: '' });
  function clearPreview() { clearTimeout(preview.current.timer); preview.current.seq++; preview.current.held = false; if (preview.current.lines.length) { preview.current.lines = []; bump(); } preview.current.text = ''; }
  /** The last words are final and being read properly: keep what is on the bill until that reading lands. */
  function holdPreview() { clearTimeout(preview.current.timer); preview.current.seq++; preview.current.held = true; }
  function hearLive(txt, gen) {
    const words = String(txt || '').replace(/…/g, '').trim();
    if (!billing('voice') || preview.current.held || words.length < 3 || words === preview.current.text) return;
    clearTimeout(preview.current.timer);
    preview.current.timer = setTimeout(async () => {
      const seq = ++preview.current.seq;
      preview.current.text = words;
      try {
        const r = await api('/api/understand/preview', { method: 'POST', body: { text: words, context: { bill: talk.current.bill?.lines.length ? true : undefined, lastCustomerId: ctx.current.lastCustomerId } } });
        if (seq !== preview.current.seq || gen !== turnGen.current || !listener.current) return;
        const next = r.kind === 'proposals' ? r.proposals.filter(billLine).flatMap(linesOf).map((l) => ({ ...l, hearing: true })) : [];
        // a half-said word ("... aur e") reads as nothing: keep what was already heard, or the bill blinks out
        if (!next.length) return;
        preview.current.lines = next;
        bump();
      } catch { /* the preview is a nicety; the final words still count */ }
    }, 250);
  }

  function startListening() {
    stopSpeaking();
    if (engine === 'none') { beginTurn(); addBot(STR.noSpeech, { error: true }); speak(STR.noSpeech); return; }
    beginTurn();
    setMic('listening');
    buzz(30);
    setLive('');
    const gen = turnGen.current;
    const ctl = listen(engine, speechLang, {
      onInterim: (txt) => { setLive(txt); hearLive(txt, gen); },
      onFinal: (r) => { counter.current.misses = 0; holdPreview(); if (gen === turnGen.current) handleUtterance(r.text, 'voice', r.engine === 'sarvam' ? `Sarvam · ${r.language || ''}` : r.language, r.english); },
      onError: (msg) => {
        const denied = /permission|ijaazat|allow/i.test(msg);
        addBot(denied ? STR.micBlocked : { hi: msg, hinglish: msg, en: msg }, { error: true });
        speak(denied ? STR.micBlocked : { hi: msg, hinglish: msg, en: msg });
      },
      onEnd: () => {
        if (listener.current === ctl) listener.current = null;
        if (!preview.current.held) clearPreview();
        setMic((m) => (m === 'listening' ? 'idle' : m));
      },
    }, { manual: tapStop });
    listener.current = ctl;
  }

  // ---------------------------------------------------------------- mood of Munshi
  const mood = useMemo(() => {
    if (mic === 'listening') return 'listening';
    if (mic === 'processing') return 'thinking';
    const cs = cards();
    if (cs.some((c) => c.state === 'saving')) return 'thinking';
    if (cs.some((c) => c.state === 'failed' || (c.state === 'pending' && blockers(c.p).length)) || feed().some((f) => f.kind === 'bot' && f.error)) return 'concerned';
    if (cs.length && cs.some((c) => c.state === 'saved') && cs.every((c) => ['saved', 'cancelled', 'queued'].includes(c.state))) return 'happy';
    if (feed().some((f) => f.kind === 'bot' && f.ask)) return 'listening'; // waiting for the shopkeeper's answer
    if (feed().some((f) => f.kind === 'answer' || f.kind === 'bot')) return 'speaking';
    return 'default';
  }); // eslint-disable-line react-hooks/exhaustive-deps


  const app = {
    shop, setShop: (v) => { setShopState(v); store.set('shop', v); },
    upi, setUpi: (v) => { setUpiState(v); store.set('upi', v); },
    lang, setLang, speechLang, setSpeechLang, t, L, data, config, engine, mic, live, mood, muted, online, pendingSync,
    onMic, onStockMic, demoBill, replaceSaved, bill: talk.current.bill, hearing: preview.current.lines, billTotal, billReady, editBill, lodgeBill, stockMode: talk.current.stockMode || null, screen, pauseCounter, counterOn, setCounter, tapStop, setTapStop, counterLog: counter.current.log, switchSaved, handleUtterance, save, post, resolved, announce, undoSave, share, whatsapp, queueReverse, closeTalk, refresh, speak, showToast, showToastUndo, toastAdd, mode, setMode,
    openSheet: (kind, payload) => setSheet({ kind, payload }), closeSheet: () => setSheet(null),
    // the app's own sheet instead of the browser's grey confirm box
    confirm: (text, yes) => new Promise((res) => setSheet({ kind: 'confirm', payload: { text, yes, res } })),
    setTab, go, route: screen, talk: talk.current, bump, ctx: ctx.current, beginTurn,
    bigText, setBigText: (v) => { setBigText(v); store.set('bigText', v); },
    toggleMute: () => { setMuted((m) => { store.set('muted', !m); if (!m) stopSpeaking(); return !m; }); },
  };

  if (!onboarded) return <Onboarding lang={lang} setLang={setLang} shop={shop} setShop={app.setShop} onDone={() => { store.set('onboarded', true); setOnboarded(true); }} />;

  const SCREENS = { home: Home, khata: Khata, customer: Customer, stock: Stock, stockEdit: StockEdit, supplier: Supplier, supplierEntry: SupplierEntry, order: OrderList, stats: Stats, sales: Sales, closeDay: CloseDay, closed: DayClosed, settings: Settings };
  const Screen = SCREENS[screen.name] || Home;
  const showNav = TABS.includes(screen.name);
  // visible words under the icons, the same words as the page titles
  const nav = [['home', House, L({ en: 'Home', hi: 'घर', hinglish: 'Ghar', ta: 'முகப்பு' })], ['khata', BookOpenText, L({ en: 'Khata', hi: 'खाता', hinglish: 'Khata', ta: 'கணக்கு' })], null, ['stock', Package, L({ en: 'Stock', hi: 'माल', hinglish: 'Maal', ta: 'சரக்கு' })], ['stats', ChartBar, L({ en: 'Stats', hi: 'हिसाब', hinglish: 'Hisaab', ta: 'கணக்கீடு' })]];
  const ni = nav.findIndex((n) => n && n[0] === tab);
  const touchMode = mode === 'touch';
  const micAction = touchMode ? () => app.openSheet('touch', {}) : onMic;
  const micLabel = touchMode ? L({ en: 'New sale', hi: 'नई बिक्री', hinglish: 'Nayi sale', ta: 'புதிய விற்பனை' }) : mic === 'listening' ? t('stop') : t('tapToSpeak');
  const skip = L({ hi: 'मुख्य भाग पर जाएँ', hinglish: 'Main content par jaayein', en: 'Skip to content', ta: 'உள்ளடக்கத்திற்கு செல்' });

  return (
    <div className="relative mx-auto min-h-dvh max-w-[480px] bg-paper text-ink">
      <a href="#main" className="sr-only z-50 rounded-full bg-forest px-4 py-2 text-lime focus:not-sr-only focus:fixed focus:top-2 focus:left-2">{skip}</a>
      {(!online || pendingSync > 0) && (
        <div role="status" className="sticky top-0 z-30 flex items-center justify-center gap-2 bg-ink px-4 py-2 pt-[max(8px,env(safe-area-inset-top))] text-meta font-semibold text-white">
          {!online ? <WifiSlash weight="bold" /> : <ArrowsClockwise weight="bold" />}
          {!online ? t('offlineBanner') : t('pendingSync', { n: pendingSync })}
        </div>
      )}
      <main id="main" className={cx('min-h-dvh pt-[max(12px,env(safe-area-inset-top))]', showNav ? 'pb-[calc(124px+env(safe-area-inset-bottom))]' : 'pb-10')}>
        {data.snapshot ? <Screen app={app} key={screen.name + (screen.id || '')} /> : <Loading app={app} failed={loadFailed} onRetry={refresh} />}
      </main>

      {showNav && (
        // Floating dark bar: four tabs around the lime mic (or + in Touch mode).
        <nav aria-label={L({ en: 'Sections', hi: 'हिस्से', hinglish: 'Sections' })} className="fixed inset-x-0 bottom-[max(20px,env(safe-area-inset-bottom))] z-20 mx-auto max-w-[480px] px-5">
          <div className="relative grid h-[72px] grid-cols-5 items-center rounded-full bg-[rgba(15,31,23,.94)] shadow-nav backdrop-blur-[16px]">
            {ni >= 0 && <span aria-hidden="true" className="absolute top-[9px] h-[54px] w-[62px] rounded-[22px] bg-lime/16 transition-[left] duration-[400ms] ease-[cubic-bezier(.16,1,.3,1)]" style={{ left: `calc(${ni} * 20% + 10% - 31px)` }} />}
            {nav.map((n) => n ? (() => {
              const [key, I, label] = n; const on = tab === key;
              return (
                <button key={key} type="button" aria-current={on ? 'page' : undefined} onClick={() => setTab(key)}
                  className={cx('relative flex h-[72px] flex-col items-center justify-center gap-0.5 border-0 bg-transparent transition-colors duration-300', on ? 'text-lime' : 'text-white/70')}>
                  <I weight={on ? 'fill' : 'regular'} className="text-title" aria-hidden="true" />
                  <span className="max-w-full overflow-hidden px-0.5 text-micro leading-none font-semibold text-ellipsis whitespace-nowrap">{label}</span>
                </button>
              );
            })() : (
              <button key="mic" type="button" aria-label={micLabel} onClick={(e) => { if (!touchMode) launchFromMic(e.currentTarget.querySelector('.mic-ball')); micAction(); }} data-state={mic}
                className="relative grid h-[72px] place-items-center border-0 bg-transparent">
                <span className="mic-ball grid size-[58px] place-items-center rounded-full text-title text-forest">
                  {touchMode ? <Plus weight="bold" /> : <Bars live={mic === 'listening'} heights={[9, 17, 24, 14, 8]} />}
                </span>
              </button>
            ))}
          </div>
        </nav>
      )}

      {talk.current.open && <Talk app={app} />}
      {sheet && <Sheets app={app} sheet={sheet} />}
    </div>
  );
}

/**
 * First load: the home screen's own shape, so nothing jumps when the numbers land.
 * If the server cannot be reached, it says so plainly and offers a retry (it also retries by itself).
 */
function Loading({ app, failed, onRetry }) {
  const { t, L } = app;
  const [trying, setTrying] = useState(false);
  const retry = async () => { setTrying(true); await onRetry(); setTrying(false); };
  return (
    <div className="pb-32" role="status" aria-busy={!failed}>
      <span className="sr-only">{failed ? '' : L({ en: 'Opening your khata', hi: 'आपका खाता खुल रहा है', hinglish: 'Aapka khata khul raha hai', ta: 'உங்கள் கணக்கு திறக்கிறது' })}</span>
      <div className="flex items-center justify-between px-5 pt-1.5">
        <Logo />
        <span className="skel size-11 rounded-full" />
      </div>
      <span className="skel mx-6 mt-6 mb-3.5 block h-4 w-40 rounded-full" />
      <section className="hero-quiet relative mx-4 rounded-[24px] px-6 pt-6 pb-5">
        <span className="hero-dots" />
        {failed ? (
          <div className="relative flex flex-col items-start gap-3 py-2" role="alert">
            <span className="grid size-11 place-items-center rounded-full bg-white/10 text-[1.375rem] text-lime"><WifiSlash weight="bold" /></span>
            <p className="m-0 text-title leading-snug font-semibold">{L({ en: 'Can’t reach Munshi right now', hi: 'मुंशी से जुड़ नहीं पा रहे', hinglish: 'Munshi se jud nahi pa rahe', ta: 'முன்ஷியை அடைய முடியவில்லை' })}</p>
            <p className="m-0 text-body text-white/80">{L({ en: 'Check the internet or the shop computer. We keep trying on our own.', hi: 'इंटरनेट या दुकान का कंप्यूटर देखिए। हम खुद भी कोशिश करते रहेंगे।', hinglish: 'Internet ya dukaan ka computer dekhiye. Hum khud bhi koshish karte rahenge.', ta: 'இணையத்தைச் சரிபார்க்கவும். நாங்களும் முயற்சிக்கிறோம்.' })}</p>
            <button type="button" onClick={retry} disabled={trying} className="press mt-1 flex h-12 items-center gap-2 rounded-full border-0 bg-lime px-5 text-row font-semibold text-forest disabled:opacity-60">
              <ArrowsClockwise weight="bold" className={trying ? 'animate-spin' : ''} />{t('retry')}
            </button>
          </div>
        ) : (
          <div className="relative flex flex-col gap-3" aria-hidden="true">
            <span className="skel-dark block h-4 w-24 rounded-full" />
            <span className="skel-dark block h-12 w-40 rounded-2xl" />
            <span className="skel-dark block h-4 w-28 rounded-full" />
            <span className="mt-3 block h-px bg-white/12" />
            <span className="skel-dark block h-2 rounded-full" />
            <div className="grid grid-cols-3 gap-3">{[0, 1, 2].map((i) => <span key={i} className="skel-dark block h-9 rounded-xl" />)}</div>
          </div>
        )}
      </section>
      <div className="mx-4 mt-3 grid grid-cols-2 gap-3" aria-hidden="true">
        {[0, 1].map((i) => (
          <div key={i} className="flex flex-col gap-2.5 rounded-[24px] bg-white px-3.5 pt-3 pb-3.5 shadow-card">
            <span className="flex items-center gap-2"><span className="skel size-8 rounded-xl" /><span className="skel h-3.5 w-20 rounded-full" /></span>
            <span className="skel h-7 w-24 rounded-lg" />
            <span className="skel h-3.5 w-16 rounded-full" />
          </div>
        ))}
      </div>
      <div className="mx-4 mt-3 flex items-center gap-3 rounded-[24px] bg-white px-4 py-3.5 shadow-card" aria-hidden="true">
        <span className="skel size-10 rounded-xl" /><span className="flex flex-1 flex-col gap-2"><span className="skel h-4 w-44 rounded-full" /><span className="skel h-3 w-32 rounded-full" /></span>
      </div>
    </div>
  );
}
